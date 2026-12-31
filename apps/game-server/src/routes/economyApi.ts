import { Router, type Request, type Response } from "express";
import colyseus from "colyseus";
const { matchMaker } = colyseus;
import { executeRawQuery } from "@tablefolk/db";
import {
  AdminCreatePromoPayloadSchema,
  AdminGiftPayloadSchema,
  COSMETIC_CATALOG,
  DEFAULT_EQUIPPED_COSMETICS,
  EquipCosmeticPayloadSchema,
  PersonalRoomUpdatePayloadSchema,
  RedeemPromoPayloadSchema,
  ShopBuyPayloadSchema,
  type CosmeticItemDTO,
  type EconomySummaryDTO,
} from "@tablefolk/shared";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { AuthValidationError, verifyAuthToken } from "../services/auth.js";
import {
  AdminServiceError,
  adminCreatePromoCode,
  adminDeactivatePromoCode,
  adminInspectUser,
  adminListAuditLogs,
  adminListPromoCodes,
  adminSearchUsers,
  adminSendGift,
  isAdminUser,
  redeemPromoCode,
} from "../services/admin.js";
import { getPlayerAchievements } from "../services/achievements.js";
import {
  EconomyServiceError,
  claimDailyBeanBonus,
  claimGift,
  equipCosmetic,
  getBeanLedger,
  getOrInitWallet,
  getShopCatalogForUser,
  getUnclaimedGiftCount,
  getUserEquippedCosmetics,
  getUserGifts,
  getUserOwnedCosmeticIds,
  purchaseCosmetic,
} from "../services/economy.js";
import {
  PersonalRoomError,
  canUserEnterPersonalRoom,
  getActivePersonalRoomColyseusId,
  getOrCreatePersonalRoom,
  getPersonalRoomByCode,
  incrementPersonalRoomVisits,
  registerActivePersonalRoom,
  unregisterActivePersonalRoom,
  updatePersonalRoom,
} from "../services/personalRooms.js";

const economyReadLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 240,
  message: "Too many economy requests. Please wait a moment.",
});

const economyWriteLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 60,
  message: "Too many boutique or wardrobe actions. Please slow down slightly.",
});

const promoRedeemLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: "Too many promo code attempts. Please wait a few minutes.",
});

const personalRoomWriteLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 45,
  message: "Too many Personal Room updates. Please wait a moment.",
});

const personalRoomJoinLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 60,
  message: "Too many room join attempts. Please wait a moment.",
});

const adminApiLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 120,
  message: "Too many admin API requests. Please wait a moment.",
});

const DB_UNAVAILABLE_MSG =
  "The café database is temporarily unavailable. Please try again in a moment.";

// Prevents duplicate Colyseus rooms when multiple players join the same Personal Room simultaneously
const pendingPersonalRoomSpawns = new Map<string, Promise<string>>();

async function requireAuth(req: Request, res: Response): Promise<string | null> {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Missing Authorization Bearer token." });
    return null;
  }
  try {
    const payload = await verifyAuthToken(token);
    return payload.sub;
  } catch {
    res.status(401).json({ error: "Invalid or expired session token." });
    return null;
  }
}

async function getOptionalAuth(req: Request): Promise<string | null> {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  try {
    const payload = await verifyAuthToken(token);
    return payload.sub;
  } catch {
    return null;
  }
}

function isDbConnectivityError(err: unknown): boolean {
  const e = err as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  } | null;
  const code = e?.code || e?.cause?.code || "";
  const msg = `${e?.message || ""} ${e?.cause?.message || ""}`.toLowerCase();
  if (
    /^(econnrefused|econnreset|etimedout|enotfound|ehostunreach|57p01|57p02|57p03|08000|08001|08003|08006)$/.test(
      code.toLowerCase()
    )
  ) {
    return true;
  }
  return (
    msg.includes("timeout") ||
    msg.includes("connection terminated") ||
    msg.includes("connect econn") ||
    msg.includes("the database system is starting up") ||
    msg.includes("remaining connection slots")
  );
}

function sendEconomyError(res: Response, err: unknown, fallbackStatus = 500): void {
  if (
    err instanceof EconomyServiceError ||
    err instanceof PersonalRoomError ||
    err instanceof AdminServiceError ||
    err instanceof AuthValidationError
  ) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (isDbConnectivityError(err)) {
    res.status(503).json({ error: DB_UNAVAILABLE_MSG });
    return;
  }
  console.error("[TableFolk Economy API] Unexpected error:", err);
  res.status(fallbackStatus).json({
    error: "Something went wrong while processing your request. Please try again.",
  });
}

async function resolveOrSpawnPersonalColyseusRoom(room: {
  userId: string;
  roomCode: string;
  name: string;
  accessMode: string;
  config: Record<string, unknown>;
}): Promise<string> {
  const code = room.roomCode.toUpperCase();

  const findLiveRoom = async (): Promise<string | null> => {
    const candidateId = getActivePersonalRoomColyseusId(code);
    if (candidateId) {
      const found = await matchMaker.query({ roomId: candidateId });
      if (found.length > 0) {
        registerActivePersonalRoom(code, found[0]!.roomId);
        return found[0]!.roomId;
      }
      unregisterActivePersonalRoom(code, candidateId);
    }

    const allCafes = await matchMaker.query({ name: "cafe" });
    const byMeta = allCafes.find(
      (r) =>
        typeof r.metadata?.personalRoomCode === "string" &&
        r.metadata.personalRoomCode.toUpperCase() === code
    );
    if (byMeta) {
      registerActivePersonalRoom(code, byMeta.roomId);
      return byMeta.roomId;
    }
    return null;
  };

  const existingId = await findLiveRoom();
  if (existingId) return existingId;

  const inflight = pendingPersonalRoomSpawns.get(code);
  if (inflight) return inflight;

  const spawnPromise = (async () => {
    const recheck = await findLiveRoom();
    if (recheck) return recheck;

    const created = await matchMaker.createRoom("cafe", {
      isPrivate: true,
      isPersonalRoom: true,
      personalRoomCode: code,
      roomCode: code,
      accessCode: code,
      cafeName: room.name,
      ownerUserId: room.userId,
      roomAccessMode: room.accessMode,
      roomConfig: room.config,
      maxPlayers: 20,
    });
    registerActivePersonalRoom(code, created.roomId);
    return created.roomId;
  })().finally(() => {
    pendingPersonalRoomSpawns.delete(code);
  });

  pendingPersonalRoomSpawns.set(code, spawnPromise);
  return spawnPromise;
}

export function createEconomyRouter(): Router {
  const router = Router();

  // --- Wallet, Daily Bonus, Ledger ---

  router.get("/economy/me", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    try {
      const userRows = await executeRawQuery<{ id: string; is_guest: boolean }>(
        `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
        [userId]
      );
      const user = userRows[0];
      if (!user) {
        res.status(404).json({ error: "Account not found." });
        return;
      }

      const [wallet, equipped, ownedIds, unclaimedGiftCount, isAdmin] =
        await Promise.all([
          getOrInitWallet(userId),
          getUserEquippedCosmetics(userId),
          getUserOwnedCosmeticIds(userId),
          getUnclaimedGiftCount(userId),
          isAdminUser(userId),
        ]);

      const dto: EconomySummaryDTO = {
        isGuest: Boolean(user.is_guest),
        isAdmin,
        wallet,
        equipped,
        ownedItemIds: Array.from(ownedIds),
        unclaimedGiftCount,
      };
      res.json(dto);
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  router.post("/economy/daily-bonus", economyWriteLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    try {
      const result = await claimDailyBeanBonus(userId);
      res.json(result);
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.get("/economy/ledger", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const rawLimit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 40;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 40;

    try {
      const entries = await getBeanLedger(userId, limit);
      res.json({ entries });
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  // --- Achievements & Trophy Case (All 14 Games + Café Milestones) ---

  router.get("/achievements/me", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    try {
      const summary = await getPlayerAchievements(userId, { syncRetroactive: true });
      res.json(summary);
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  router.get("/achievements/user/:userId", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const targetUserId = String(req.params.userId || "").trim();
    if (!targetUserId || targetUserId.length > 64) {
      res.status(400).json({ error: "Invalid player ID." });
      return;
    }

    try {
      const viewerId = await getOptionalAuth(req);
      const summary = await getPlayerAchievements(targetUserId, {
        syncRetroactive: Boolean(viewerId && viewerId === targetUserId),
      });
      res.json(summary);
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  // --- Café Boutique Shop & Cosmetics Wardrobe ---

  router.get("/shop/catalog", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await getOptionalAuth(req);
    try {
      if (!userId) {
        const items: CosmeticItemDTO[] = COSMETIC_CATALOG.map((item) => ({
          ...item,
          owned: item.isStarter,
          equipped: item.id === DEFAULT_EQUIPPED_COSMETICS.title,
          source: item.isStarter ? "starter" : null,
        }));
        res.json({
          wallet: null,
          equipped: { ...DEFAULT_EQUIPPED_COSMETICS },
          items,
        });
        return;
      }

      const catalog = await getShopCatalogForUser(userId);
      res.json(catalog);
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  router.post("/shop/buy", economyWriteLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const parsed = ShopBuyPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Please provide a valid cosmetic itemId." });
      return;
    }

    try {
      const result = await purchaseCosmetic(userId, parsed.data.itemId);
      res.json(result);
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.post("/cosmetics/equip", economyWriteLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const parsed = EquipCosmeticPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid cosmetic slot and itemId (or null)." });
      return;
    }

    try {
      const result = await equipCosmetic(userId, parsed.data.slot, parsed.data.itemId);
      res.json(result);
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  // --- Gift Inbox & Promo Code Redemption ---

  router.get("/gifts", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    try {
      const gifts = await getUserGifts(userId);
      res.json({ gifts });
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  router.post("/gifts/:giftId/claim", economyWriteLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const giftId = String(req.params.giftId || "").trim();
    if (!giftId || giftId.length > 64) {
      res.status(400).json({ error: "Invalid gift ID." });
      return;
    }

    try {
      const result = await claimGift(userId, giftId);
      res.json(result);
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.post("/economy/redeem", promoRedeemLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const parsed = RedeemPromoPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Please enter a valid promo code.",
      });
      return;
    }

    try {
      const result = await redeemPromoCode(userId, parsed.data.code);
      res.json(result);
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  // --- Personal Rooms (Persistent Private Customizable Café Servers) ---

  router.get("/rooms/personal/me", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    try {
      const room = await getOrCreatePersonalRoom(userId);
      res.json({ room });
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.patch("/rooms/personal/me", personalRoomWriteLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const parsed = PersonalRoomUpdatePayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid Personal Room settings.",
      });
      return;
    }

    try {
      const room = await updatePersonalRoom(userId, parsed.data);
      res.json({ room });
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.get("/rooms/personal/:code", economyReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const code = String(req.params.code || "").trim().toUpperCase();
    if (!code || code.length > 16) {
      res.status(400).json({ error: "Enter a valid Personal Room code." });
      return;
    }

    const viewerUserId = await getOptionalAuth(req);
    try {
      const room = await getPersonalRoomByCode(code, viewerUserId);
      if (!room) {
        res.status(404).json({ error: "No Personal Room found with that code." });
        return;
      }
      res.json({ room });
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  router.post("/rooms/personal/:code/join", personalRoomJoinLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const code = String(req.params.code || "").trim().toUpperCase();
    if (!code || code.length > 16) {
      res.status(400).json({ error: "Enter a valid Personal Room code." });
      return;
    }

    try {
      const room = await getPersonalRoomByCode(code, userId);
      if (!room) {
        res.status(404).json({ error: "No Personal Room found with that code." });
        return;
      }

      const access = await canUserEnterPersonalRoom(
        { userId: room.userId, accessMode: room.accessMode },
        userId
      );
      if (!access.allowed) {
        res.status(403).json({
          error: access.reason || "You cannot enter this Personal Room right now.",
        });
        return;
      }

      const liveRoomId = await resolveOrSpawnPersonalColyseusRoom({
        userId: room.userId,
        roomCode: room.roomCode,
        name: room.name,
        accessMode: room.accessMode,
        config: room.config,
      });

      if (userId !== room.userId) {
        void incrementPersonalRoomVisits(room.roomCode).catch(() => {});
      }

      res.json({
        roomId: liveRoomId,
        roomCode: room.roomCode,
        accessCode: room.roomCode,
        room: {
          ...room,
          activeColyseusRoomId: liveRoomId,
        },
      });
    } catch (err) {
      sendEconomyError(res, err, 500);
    }
  });

  // --- Admin Gifting & Promo Code Studio (Strictly Server-Side Admin Gated) ---

  router.get("/admin/users", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    const q = typeof req.query.q === "string" ? req.query.q : "";
    try {
      const users = await adminSearchUsers(adminUserId, q);
      res.json({ users });
    } catch (err) {
      sendEconomyError(res, err, 403);
    }
  });

  router.get("/admin/users/:userId", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    const targetUserId = String(req.params.userId || "").trim();
    if (!targetUserId || targetUserId.length > 64) {
      res.status(400).json({ error: "Valid userId required." });
      return;
    }

    try {
      const user = await adminInspectUser(adminUserId, targetUserId);
      res.json({ user });
    } catch (err) {
      sendEconomyError(res, err, 403);
    }
  });

  router.post("/admin/gifts", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    const parsed = AdminGiftPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid gift payload.",
      });
      return;
    }

    try {
      const gift = await adminSendGift(adminUserId, parsed.data);
      res.status(201).json({ gift });
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.get("/admin/promos", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    try {
      const promos = await adminListPromoCodes(adminUserId);
      res.json({ promos });
    } catch (err) {
      sendEconomyError(res, err, 403);
    }
  });

  router.post("/admin/promos", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    const parsed = AdminCreatePromoPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid promo code payload.",
      });
      return;
    }

    try {
      const promo = await adminCreatePromoCode(adminUserId, parsed.data);
      res.status(201).json({ promo });
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.patch("/admin/promos/:code/deactivate", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    const code = String(req.params.code || "").trim();
    if (!code || code.length > 32) {
      res.status(400).json({ error: "Valid promo code required." });
      return;
    }

    try {
      const promo = await adminDeactivatePromoCode(adminUserId, code);
      res.json({ promo });
    } catch (err) {
      sendEconomyError(res, err, 400);
    }
  });

  router.get("/admin/audit-logs", adminApiLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const adminUserId = await requireAuth(req, res);
    if (!adminUserId) return;

    const rawLimit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 60;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 60;

    try {
      const logs = await adminListAuditLogs(adminUserId, limit);
      res.json({ logs });
    } catch (err) {
      sendEconomyError(res, err, 403);
    }
  });

  return router;
}
