import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import colyseus from "colyseus";
const { matchMaker } = colyseus;
import { z } from "zod";
import {
  eq,
  gameCatalogue,
  gameTutorials,
  getDb,
  getDbStatus,
  pingDb,
  playerReports,
  privateCafes,
} from "@tablefolk/db";
import {
  AvatarConfigSchema,
  COZY_CAFE_MAP,
  FriendRequestCreatePayloadSchema,
  ProfileUpdateAvatarPayloadSchema,
  ProfileUpdatePayloadSchema,
  validateDisplayName,
  validateSafeText,
  type CafeInstanceSummaryDTO,
  type GameCatalogueItemDTO,
  type GameTutorialDTO,
  type TvSessionDTO,
} from "@tablefolk/shared";
import {
  AuthValidationError,
  changeAccountPassword,
  completePasswordReset,
  createGuestAccount,
  deleteUserAccount,
  getAuthProvidersConfig,
  getUserProfile,
  loginAccount,
  registerAccount,
  requestPasswordReset,
  revokeAllSessions,
  signInWithGoogle,
  signTvDisplayToken,
  updateUserProfileAndAvatar,
  upgradeGuestToAccount,
  upgradeGuestWithGoogle,
  verifyAuthToken,
} from "../services/auth.js";
import {
  getActiveGameForUser,
  lookupPrivateCafeRoom,
} from "../services/roomRegistry.js";
import { getPersonalRoomByCode } from "../services/personalRooms.js";
import { cafeCapacityQueue } from "../services/capacityQueue.js";
import { resolveVoiceIceServers } from "../services/voiceIce.js";
import {
  SocialServiceError,
  acceptFriendRequest,
  declineFriendRequest,
  getFriendsOverview,
  getLeaderboard,
  getPlayerProfileStats,
  removeFriend,
  searchRegisteredUsers,
  sendFriendRequest,
} from "../services/social.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const passwordAuthLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message: "Too many sign-in attempts. Please wait a few minutes.",
});

const partyAuthLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 120,
  message: "Too many sign-ins from this network right now. Please wait a moment.",
});

const profileReadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 180,
  message: "Too many profile requests. Please wait a moment.",
});

const queueLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 240,
  message: "Too many waiting list pings. Please wait a few seconds.",
});

const passwordResetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  message: "Too many password reset requests. Please wait a few minutes.",
});

const privateCafeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: "Too many private cafés created recently. Please wait a moment.",
});

const privateCodeResolveLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message: "Too many access code lookups. Please wait a few minutes.",
});

const profileWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 45,
  message: "Too many profile updates recently. Please wait a moment.",
});

const reportLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
});

const socialWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  message: "Too many friend actions recently. Please wait a moment.",
});

const tvSessionLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message: "Too many TV session requests recently. Please wait a moment.",
});

const voiceIceLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 120,
  message: "Too many voice connection refreshes. Please wait a moment.",
});

const TV_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateReadableRoomCode(len = 6): string {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += TV_CODE_ALPHABET[bytes[i]! % TV_CODE_ALPHABET.length]!;
  }
  return out;
}

const TvCreateSchema = z.object({
  cafeName: z.string().trim().min(2).max(40).optional(),
  tableId: z.string().trim().min(1).max(64).optional(),
});

const TvAttachSchema = z.object({
  accessCode: z.string().trim().min(3).max(16).optional(),
  roomId: z.string().trim().min(1).max(64).optional(),
  tableId: z.string().trim().min(1).max(64).optional(),
});

const GuestAuthSchema = z.object({
  displayName: z.string().trim().min(2).max(24),
  avatarConfig: AvatarConfigSchema.optional(),
});

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(100),
  displayName: z.string().trim().min(2).max(24),
  avatarConfig: AvatarConfigSchema.optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const UpgradeSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(100),
});

const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

const ResetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  newPassword: z.string().min(6).max(100),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(100).optional(),
  newPassword: z.string().min(6).max(100),
});

const DeleteAccountSchema = z.object({
  confirmText: z.string().trim().min(1).max(20),
  password: z.string().min(1).max(100).optional(),
});

const GoogleAuthSchema = z.object({
  credential: z.string().trim().min(20).max(4096),
  avatarConfig: AvatarConfigSchema.optional(),
});

const PrivateCafeCreateSchema = z.object({
  name: z.string().trim().min(2).max(40).default("My Private Café"),
  maxPlayers: z.number().int().min(4).max(30).default(12),
});

const ReportSchema = z.object({
  targetUserId: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(3).max(300),
  context: z.record(z.unknown()).optional(),
});

async function requireAuth(req: Request, res: Response): Promise<string | null> {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Missing Authorization Bearer token." });
    return null;
  }
  try {
    const payload = await verifyAuthToken(token);
    if (payload.isTvDisplay) {
      res.status(403).json({
        error: "TV display tokens are read-only room spectators and cannot access player endpoints.",
      });
      return null;
    }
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
    if (payload.isTvDisplay) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

const DB_UNAVAILABLE_MSG =
  "The café database is temporarily unavailable (it may be waking up or paused). Please try again in a moment.";

function isDbConnectivityError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } } | null;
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
    msg.includes("tenant or user not found") ||
    msg.includes("the database system is starting up") ||
    msg.includes("remaining connection slots")
  );
}

function sendRouteError(res: Response, err: unknown, fallbackStatus = 400): void {
  if (err instanceof SocialServiceError || err instanceof AuthValidationError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (isDbConnectivityError(err)) {
    res.status(503).json({ error: DB_UNAVAILABLE_MSG });
    return;
  }
  console.error("[TableFolk API] Unexpected error:", err);
  res.status(fallbackStatus).json({
    error: fallbackStatus >= 500 ? "Internal server error." : "Request failed.",
  });
}

export function createApiRouter(): Router {
  const router = Router();

  router.get("/health", async (req, res) => {
    const checkDb = req.query.db === "1" || req.query.db === "true";
    if (checkDb) {
      const ping = await pingDb();
      if (!ping.ok) {
        res.status(503).json({
          ok: false,
          service: "tablefolk-game-server",
          db: "error",
          dbLatencyMs: ping.latencyMs,
          error: DB_UNAVAILABLE_MSG,
          timestamp: Date.now(),
        });
        return;
      }
      res.json({
        ok: true,
        service: "tablefolk-game-server",
        db: "ready",
        dbLatencyMs: ping.latencyMs,
        timestamp: Date.now(),
      });
      return;
    }

    const dbState = getDbStatus();
    const capacity = cafeCapacityQueue.getSnapshot();
    res.json({
      ok: true,
      service: "tablefolk-game-server",
      db: dbState.status,
      capacity,
      timestamp: Date.now(),
    });
  });

  // --- Café Capacity & FIFO Waiting List Queue ---

  router.get("/queue/capacity", (_req, res) => {
    res.json(cafeCapacityQueue.getSnapshot());
  });

  router.post("/queue/enter", queueLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const hasActiveMatch = Boolean(getActiveGameForUser(userId));
    const status = cafeCapacityQueue.requestEntry(userId, {
      hasActiveMatch,
    });
    res.json(status);
  });

  router.post("/queue/leave", queueLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    cafeCapacityQueue.leaveQueue(userId);
    res.json({ ok: true });
  });

  // --- Authentication ---

  // Public provider capabilities (placed before auth limiters so page loads don't consume login quota)
  router.get("/auth/providers", (_req, res) => {
    res.json(getAuthProvidersConfig());
  });

  // Split auth rate limiters so 30–50+ friends on shared event Wi-Fi can enter as Guests
  // or Google Sign-In cleanly while keeping strict brute-force protection on passwords.
  router.use("/auth", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.use("/auth/login", passwordAuthLimiter);
  router.use("/auth/register", passwordAuthLimiter);
  router.use("/auth/upgrade", passwordAuthLimiter);
  router.use("/auth/password", passwordAuthLimiter);
  router.use("/auth/reset-password", passwordAuthLimiter);
  router.use("/auth/change-password", passwordAuthLimiter);
  router.use("/auth/revoke-sessions", passwordAuthLimiter);
  router.use("/auth/account", passwordAuthLimiter);
  router.use("/auth/guest", partyAuthLimiter);
  router.use("/auth/google", partyAuthLimiter);
  router.use("/auth/me", profileReadLimiter);
  router.use("/cafes/private", privateCafeLimiter);
  router.use("/cafes/resolve-code", privateCodeResolveLimiter);
  router.use("/reports", reportLimiter);

  router.post("/auth/guest", async (req, res) => {
    const parsed = GuestAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please enter a nickname (2–24 characters)." });
      return;
    }
    const nameCheck = validateDisplayName(parsed.data.displayName);
    if (!nameCheck.ok) {
      res.status(400).json({ error: nameCheck.reason || "Please choose a family-friendly nickname." });
      return;
    }
    try {
      const result = await createGuestAccount(nameCheck.cleaned, parsed.data.avatarConfig);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/auth/register", async (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid email, password (6+ chars), and nickname." });
      return;
    }
    const nameCheck = validateDisplayName(parsed.data.displayName);
    if (!nameCheck.ok) {
      res.status(400).json({ error: nameCheck.reason || "Please choose a family-friendly nickname." });
      return;
    }
    try {
      const result = await registerAccount(
        parsed.data.email,
        parsed.data.password,
        nameCheck.cleaned,
        parsed.data.avatarConfig
      );
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/auth/login", async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide email and password." });
      return;
    }
    try {
      const result = await loginAccount(parsed.data.email, parsed.data.password);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 401);
    }
  });

  router.post("/auth/upgrade", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = UpgradeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide valid email and 6+ character password." });
      return;
    }
    try {
      const result = await upgradeGuestToAccount(
        userId,
        parsed.data.email,
        parsed.data.password
      );
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/auth/google", async (req, res) => {
    const parsed = GoogleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Missing Google sign-in credential." });
      return;
    }
    try {
      const result = await signInWithGoogle(
        parsed.data.credential,
        parsed.data.avatarConfig
      );
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 401);
    }
  });

  router.post("/auth/upgrade/google", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = GoogleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Missing Google sign-in credential." });
      return;
    }
    try {
      const result = await upgradeGuestWithGoogle(userId, parsed.data.credential);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/auth/forgot-password", passwordResetLimiter, async (req, res) => {
    const parsed = ForgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }
    try {
      const result = await requestPasswordReset(parsed.data.email);
      res.json({
        ok: true,
        emailDeliveryEnabled: result.emailDeliveryEnabled,
        message: result.emailDeliveryEnabled
          ? "If an account matches that email, a password reset link is on its way (valid for 30 minutes)."
          : "Reset request recorded. Email delivery is not enabled on this server yet.",
        ...(result.devResetUrl ? { devResetUrl: result.devResetUrl } : {}),
      });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.post("/auth/reset-password", async (req, res) => {
    const parsed = ResetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Provide a valid reset token and a new password (6+ characters).",
      });
      return;
    }
    try {
      const result = await completePasswordReset(
        parsed.data.token,
        parsed.data.newPassword
      );
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/auth/change-password", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = ChangePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "New password must be at least 6 characters." });
      return;
    }
    try {
      const result = await changeAccountPassword(
        userId,
        parsed.data.newPassword,
        parsed.data.currentPassword
      );
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/auth/revoke-sessions", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    try {
      const result = await revokeAllSessions(userId);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.delete("/auth/account", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = DeleteAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Type "DELETE" to confirm account deletion.' });
      return;
    }
    try {
      await deleteUserAccount(userId, parsed.data.confirmText, parsed.data.password);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  // --- Profile, Stats & Avatar ---

  router.get("/me", profileReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;
    try {
      const profile = await getUserProfile(userId);
      if (!profile) {
        res.status(404).json({ error: "Profile not found." });
        return;
      }
      res.json({ profile });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.get("/me/active-game", profileReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;
    res.json({ activeGame: getActiveGameForUser(userId) });
  });

  const handleAvatarUpdate = async (req: Request, res: Response) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = ProfileUpdateAvatarPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid avatar configuration." });
      return;
    }
    if (parsed.data.displayName !== undefined) {
      const nameCheck = validateDisplayName(parsed.data.displayName);
      if (!nameCheck.ok) {
        res.status(400).json({
          error: nameCheck.reason || "Please choose a family-friendly display name.",
        });
        return;
      }
    }
    try {
      const profile = await updateUserProfileAndAvatar(userId, parsed.data);
      res.json({ profile });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  };

  router.patch("/me/avatar", profileWriteLimiter, handleAvatarUpdate);
  router.patch("/profile/avatar", profileWriteLimiter, handleAvatarUpdate);

  router.patch("/profile", profileWriteLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = ProfileUpdatePayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid profile update. Display name must be 2–24 chars and bio up to 180 chars.",
      });
      return;
    }
    if (parsed.data.displayName !== undefined) {
      const nameCheck = validateDisplayName(parsed.data.displayName);
      if (!nameCheck.ok) {
        res.status(400).json({
          error: nameCheck.reason || "Please choose a family-friendly display name.",
        });
        return;
      }
    }
    if (parsed.data.bio !== undefined && parsed.data.bio.trim().length > 0) {
      const bioCheck = validateSafeText(parsed.data.bio, "Bio");
      if (!bioCheck.ok) {
        res.status(400).json({
          error: bioCheck.reason || "Please keep your bio family-friendly.",
        });
        return;
      }
    }
    try {
      const profile = await updateUserProfileAndAvatar(userId, parsed.data);
      res.json({ profile });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.get("/profile/:userId", profileReadLimiter, async (req, res) => {
    const targetUserId = String(req.params.userId || "").trim();
    if (!targetUserId) {
      res.status(400).json({ error: "User ID required." });
      return;
    }
    const viewerUserId = await getOptionalAuth(req);
    try {
      const profile = await getPlayerProfileStats(targetUserId, viewerUserId);
      res.json({ profile });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // --- Friendlist & Player Search ---

  router.get("/friends", profileReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;
    try {
      const overview = await getFriendsOverview(userId);
      res.json(overview);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.get("/users/search", profileReadLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const q = typeof req.query.q === "string" ? req.query.q : "";
    try {
      const usersList = await searchRegisteredUsers(userId, q);
      res.json({ users: usersList });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.post("/friends/request", socialWriteLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = FriendRequestCreatePayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Please provide a valid targetUserId." });
      return;
    }
    try {
      const result = await sendFriendRequest(userId, parsed.data.targetUserId);
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/friends/:id/accept", socialWriteLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const friendshipId = String(req.params.id || "").trim();
    try {
      const friendship = await acceptFriendRequest(userId, friendshipId);
      res.json({ friendship });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.post("/friends/:id/decline", socialWriteLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const friendshipId = String(req.params.id || "").trim();
    try {
      await declineFriendRequest(userId, friendshipId);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  router.delete("/friends/:id", socialWriteLimiter, async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const friendshipId = String(req.params.id || "").trim();
    try {
      await removeFriend(userId, friendshipId);
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 400);
    }
  });

  // --- Leaderboard (STRICTLY REGISTERED USERS ONLY) ---

  router.get("/leaderboard", profileReadLimiter, async (req, res) => {
    const game = typeof req.query.game === "string" ? req.query.game : "all";
    const limitParam =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 50;
    const limit = Number.isFinite(limitParam) ? limitParam : 50;
    const viewerUserId = await getOptionalAuth(req);
    try {
      const leaderboard = await getLeaderboard({
        gameSlug: game,
        limit,
        viewerUserId,
      });
      res.json(leaderboard);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // --- Game Catalogue & DB-Driven Tutorials ---

  router.get("/games", async (_req, res) => {
    try {
      const db = await getDb();
      const rows = await db.select().from(gameCatalogue);
      const items: GameCatalogueItemDTO[] = rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        tagline: r.tagline,
        description: r.description,
        category: r.category,
        minPlayers: r.minPlayers,
        maxPlayers: r.maxPlayers,
        estimatedMinutes: r.estimatedMinutes,
        difficulty: r.difficulty as "Easy" | "Medium" | "Strategic",
        coverTheme: r.coverTheme,
        isAvailable: r.isAvailable,
        tutorialAvailable: r.tutorialAvailable,
      }));
      res.json({ games: items });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.get("/games/:slug/tutorial", async (req, res) => {
    try {
      const db = await getDb();
      const slug = req.params.slug;
      const [game] = await db
        .select()
        .from(gameCatalogue)
        .where(eq(gameCatalogue.slug, slug))
        .limit(1);
      const [tut] = await db
        .select()
        .from(gameTutorials)
        .where(eq(gameTutorials.gameSlug, slug))
        .limit(1);

      if (!game || !tut) {
        res.status(404).json({ error: "Tutorial not found." });
        return;
      }

      const dto: GameTutorialDTO = {
        gameSlug: game.slug,
        title: game.title,
        summary: tut.summary,
        rulesMarkdown: tut.rulesMarkdown,
        cardReference: tut.cardReferenceJson,
        faq: tut.faqJson,
        videoUrl: tut.videoUrl ?? null,
      };
      res.json({ tutorial: dto });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // --- Public & Private Cafés ---

  router.get("/cafes", async (_req, res) => {
    const rooms = await matchMaker.query({ name: "cafe", private: false });
    const cafes: CafeInstanceSummaryDTO[] = rooms.map((r) => ({
      roomId: r.roomId,
      name: (r.metadata?.cafeName as string) || "Sunlit Oak Café",
      instanceLabel: (r.metadata?.instanceLabel as string) || "Public",
      isPrivate: false,
      playerCount: r.clients,
      maxPlayers: r.maxClients,
    }));
    res.json({ cafes });
  });

  router.post("/cafes/private", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;

    const parsed = PrivateCafeCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid private café settings." });
      return;
    }

    const cafeNameCheck = validateSafeText(parsed.data.name, "Café name");
    if (!cafeNameCheck.ok) {
      res.status(400).json({
        error: cafeNameCheck.reason || "Please choose a family-friendly café name.",
      });
      return;
    }
    const cleanCafeName = cafeNameCheck.cleaned.slice(0, 40) || "My Private Café";

    try {
      const accessCode = crypto.randomBytes(3).toString("hex").toUpperCase();
      const room = await matchMaker.createRoom("cafe", {
        isPrivate: true,
        cafeName: cleanCafeName,
        accessCode,
        ownerUserId: userId,
        maxPlayers: parsed.data.maxPlayers,
      });

      const db = await getDb();
      await db.insert(privateCafes).values({
        id: room.roomId,
        ownerUserId: userId,
        name: cleanCafeName,
        accessCode,
        maxPlayers: parsed.data.maxPlayers,
        status: "ACTIVE",
      });

      res.json({
        roomId: room.roomId,
        name: cleanCafeName,
        accessCode,
      });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.post("/cafes/resolve-code", (req, res) => {
    const code = String(req.body?.accessCode || "")
      .trim()
      .toUpperCase();
    if (!code) {
      res.status(400).json({ error: "Enter an access code." });
      return;
    }
    const roomId = lookupPrivateCafeRoom(code);
    if (!roomId) {
      res.status(404).json({ error: "No active private café found with that code." });
      return;
    }
    res.json({ roomId, accessCode: code });
  });

  // --- Shared TV / Big Screen Mode + QR Join ---

  router.post("/tv/create", tvSessionLimiter, async (req, res) => {
    const parsed = TvCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid TV lobby settings." });
      return;
    }

    const rawName = parsed.data.cafeName?.trim() || "Living Room TV";
    const nameCheck = validateSafeText(rawName, "TV room name");
    if (!nameCheck.ok) {
      res.status(400).json({
        error: nameCheck.reason || "Please choose a family-friendly TV room name.",
      });
      return;
    }
    const cleanCafeName = nameCheck.cleaned.slice(0, 40) || "Living Room TV";

    const requestedTableId = parsed.data.tableId || "table_large_1";
    const tableDef =
      COZY_CAFE_MAP.tables.find((t) => t.id === requestedTableId) ??
      COZY_CAFE_MAP.tables.find((t) => t.id === "table_large_1")!;

    try {
      const accessCode = generateReadableRoomCode(6);
      const { token: tvToken, tvUserId } = await signTvDisplayToken();
      const room = await matchMaker.createRoom("cafe", {
        isPrivate: true,
        cafeName: cleanCafeName,
        accessCode,
        ownerUserId: tvUserId,
        maxPlayers: 24,
      });
      // Re-sign scoped to the created roomId for clean private access verification
      const scoped = await signTvDisplayToken(room.roomId);

      const dto: TvSessionDTO = {
        tvToken: scoped.token || tvToken,
        roomId: room.roomId,
        accessCode,
        cafeName: cleanCafeName,
        tableId: tableDef.id,
        tableName: tableDef.name,
        isPrivate: true,
      };
      res.json(dto);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  router.post("/tv/attach", tvSessionLimiter, async (req, res) => {
    const parsed = TvAttachSchema.safeParse(req.body ?? {});
    if (!parsed.success || (!parsed.data.accessCode && !parsed.data.roomId)) {
      res.status(400).json({ error: "Provide an access code or café room ID to cast to TV." });
      return;
    }

    const requestedTableId = parsed.data.tableId || "table_large_1";
    const tableDef =
      COZY_CAFE_MAP.tables.find((t) => t.id === requestedTableId) ??
      COZY_CAFE_MAP.tables.find((t) => t.id === "table_large_1")!;

    try {
      let roomId = parsed.data.roomId || "";
      const code = parsed.data.accessCode?.trim().toUpperCase() || null;
      if (code) {
        const resolved = lookupPrivateCafeRoom(code);
        if (!resolved) {
          res.status(404).json({ error: "No active private café found with that code." });
          return;
        }
        roomId = resolved;
      }

      const matches = await matchMaker.query({ roomId });
      const roomInfo = matches[0];
      if (!roomInfo) {
        res.status(404).json({ error: "That café room is no longer active." });
        return;
      }

      const isPersonalRoom = Boolean(roomInfo.metadata?.isPersonalRoom);
      const isPrivate = Boolean(
        roomInfo.private || roomInfo.metadata?.isPrivate || isPersonalRoom || code
      );
      if (isPrivate && !code) {
        res.status(403).json({
          error: "Private cafés require the room access code to cast to TV.",
        });
        return;
      }

      if (isPersonalRoom) {
        const personalCode =
          typeof roomInfo.metadata?.personalRoomCode === "string"
            ? roomInfo.metadata.personalRoomCode.trim().toUpperCase()
            : "";
        if (!personalCode || !code || code !== personalCode) {
          res.status(403).json({
            error: "TV display cannot attach to this Personal Room without a matching open room code.",
          });
          return;
        }
        const livePersonalRoom = await getPersonalRoomByCode(personalCode, null);
        if (!livePersonalRoom || livePersonalRoom.accessMode !== "open") {
          res.status(403).json({
            error: "TV display cannot attach to a locked or friends-only Personal Room.",
          });
          return;
        }
      }

      const { token: tvToken } = await signTvDisplayToken(roomInfo.roomId);
      const dto: TvSessionDTO = {
        tvToken,
        roomId: roomInfo.roomId,
        accessCode: code,
        cafeName: (roomInfo.metadata?.cafeName as string) || "Sunlit Oak Café",
        tableId: tableDef.id,
        tableName: tableDef.name,
        isPrivate,
      };
      res.json(dto);
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  // --- Built-In Table & Café Voice Chat ICE/STUN (+ Optional Cloudflare/Metered/Static TURN) Config ---

  router.get("/voice/ice-servers", voiceIceLimiter, async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const config = await resolveVoiceIceServers();
    res.json(config);
  });

  // --- Social Moderation (MOD-01) ---

  router.post("/reports", async (req, res) => {
    const userId = await requireAuth(req, res);
    if (!userId) return;
    const parsed = ReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide target and reason." });
      return;
    }
    if (parsed.data.targetUserId === userId) {
      res.status(400).json({ error: "You cannot submit a report against yourself." });
      return;
    }
    const safeContext = parsed.data.context ?? {};
    if (JSON.stringify(safeContext).length > 4096) {
      res.status(400).json({ error: "Report context payload is too large." });
      return;
    }
    try {
      const db = await getDb();
      await db.insert(playerReports).values({
        id: `rep_${crypto.randomUUID().slice(0, 12)}`,
        reporterId: userId,
        targetId: parsed.data.targetUserId,
        reason: parsed.data.reason,
        contextJson: safeContext,
      });
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 500);
    }
  });

  return router;
}
