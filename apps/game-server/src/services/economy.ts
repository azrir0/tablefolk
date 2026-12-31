import crypto from "node:crypto";
import {
  executeRawQuery,
  withRawTransaction,
  type RawQueryFn,
} from "@tablefolk/db";
import {
  AvatarConfigSchema,
  COSMETIC_BY_ID,
  COSMETIC_CATALOG,
  DAILY_LOGIN_BONUS_BEANS,
  DAILY_MATCH_BEANS_CAP,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_EQUIPPED_COSMETICS,
  MATCH_BASE_BEANS,
  MATCH_WINNER_BONUS_BEANS,
  MIN_MATCH_DURATION_FOR_BEANS_SEC,
  STARTER_COSMETIC_IDS,
  STARTING_CAFE_BEANS,
  getCosmeticById,
  isStarterCosmetic,
  type AvatarConfig,
  type AvatarCosmeticSlot,
  type BeanLedgerEntryDTO,
  type BeansAwardResultDTO,
  type CosmeticItemDTO,
  type CosmeticSource,
  type EquippedCosmeticsDTO,
  type GiftDTO,
  type WalletDTO,
} from "@tablefolk/shared";

export class EconomyServiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "EconomyServiceError";
    this.status = status;
  }
}

export function todayUtcDateString(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.length > 0) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

export function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export function parseJsonStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === "string");
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((v): v is string => typeof v === "string");
      }
    } catch {
      return [];
    }
  }
  return [];
}

interface RawUserRow extends Record<string, unknown> {
  id: string;
  is_guest: boolean;
}

export interface RawWalletRow extends Record<string, unknown> {
  user_id: string;
  beans: number | string;
  lifetime_earned: number | string;
  daily_earned_date: string | null;
  daily_earned_beans: number | string;
  last_daily_bonus_date: string | null;
  updated_at: Date | string;
}

interface RawLedgerRow extends Record<string, unknown> {
  id: string;
  delta: number | string;
  balance_after: number | string;
  reason: string;
  meta_json: unknown;
  created_at: Date | string;
}

interface RawOwnedCosmeticRow extends Record<string, unknown> {
  item_id: string;
  source: string;
  acquired_at: Date | string;
}

interface RawEquippedRow extends Record<string, unknown> {
  hat: string | null;
  aura: string | null;
  frame: string | null;
  title: string | null;
}

export interface RawGiftRow extends Record<string, unknown> {
  id: string;
  recipient_user_id: string;
  sender_label: string;
  gift_type: string;
  beans_amount: number | string;
  item_ids_json: unknown;
  note: string;
  claimed_at: Date | string | null;
  created_at: Date | string;
}

interface RawAvatarRow extends Record<string, unknown> {
  id: string;
  config_json: unknown;
}

export function mapWalletRow(
  row: RawWalletRow,
  today = todayUtcDateString()
): WalletDTO {
  const dailyEarnedBeans =
    row.daily_earned_date === today ? Number(row.daily_earned_beans) || 0 : 0;
  return {
    userId: row.user_id,
    beans: Number(row.beans) || 0,
    lifetimeEarned: Number(row.lifetime_earned) || 0,
    dailyEarnedDate: row.daily_earned_date ?? null,
    dailyEarnedBeans,
    dailyMatchBeansCap: DAILY_MATCH_BEANS_CAP,
    lastDailyBonusDate: row.last_daily_bonus_date ?? null,
    canClaimDailyBonus: row.last_daily_bonus_date !== today,
    updatedAt: toIsoString(row.updated_at),
  };
}

export function buildGuestWalletDTO(userId: string): WalletDTO {
  return {
    userId,
    beans: 0,
    lifetimeEarned: 0,
    dailyEarnedDate: null,
    dailyEarnedBeans: 0,
    dailyMatchBeansCap: DAILY_MATCH_BEANS_CAP,
    lastDailyBonusDate: null,
    canClaimDailyBonus: false,
    updatedAt: new Date().toISOString(),
  };
}

export function mapGiftRow(row: RawGiftRow): GiftDTO {
  const itemIds = parseJsonStringArray(row.item_ids_json);
  const items = itemIds
    .map((id) => getCosmeticById(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const giftType =
    row.gift_type === "beans" || row.gift_type === "cosmetic" || row.gift_type === "bundle"
      ? row.gift_type
      : Number(row.beans_amount) > 0 && itemIds.length > 0
        ? "bundle"
        : itemIds.length > 0
          ? "cosmetic"
          : "beans";
  return {
    id: row.id,
    recipientUserId: row.recipient_user_id,
    senderLabel: row.sender_label || "TableFolk Admin",
    giftType,
    beansAmount: Number(row.beans_amount) || 0,
    itemIds,
    items,
    note: row.note ?? "",
    claimedAt: row.claimed_at ? toIsoString(row.claimed_at) : null,
    createdAt: toIsoString(row.created_at),
  };
}

async function getUserOrThrow(
  userId: string,
  query: RawQueryFn = executeRawQuery
): Promise<RawUserRow> {
  const rows = await query<RawUserRow>(
    `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const user = rows[0];
  if (!user) {
    throw new EconomyServiceError("Account not found.", 404);
  }
  return user;
}

async function assertRegisteredUser(
  userId: string,
  message = "Create a free account to earn Café Beans and save cosmetics.",
  query: RawQueryFn = executeRawQuery
): Promise<RawUserRow> {
  const user = await getUserOrThrow(userId, query);
  if (user.is_guest) {
    throw new EconomyServiceError(message, 403);
  }
  return user;
}

/**
 * Ensures a registered user has an initialized wallet, starter cosmetics,
 * and default equipped cosmetics row inside an active transaction or query.
 */
export async function ensureWalletTx(
  query: RawQueryFn,
  userId: string
): Promise<RawWalletRow> {
  const inserted = await query<RawWalletRow>(
    `
    INSERT INTO user_wallets (user_id, beans, lifetime_earned, daily_earned_beans, updated_at)
    VALUES ($1, $2, $2, 0, NOW())
    ON CONFLICT (user_id) DO NOTHING
    RETURNING *
    `,
    [userId, STARTING_CAFE_BEANS]
  );

  if (inserted.length > 0) {
    const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await query(
      `
      INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
      VALUES ($1, $2, $3, $3, 'welcome_starter', $4::jsonb, NOW())
      `,
      [ledgerId, userId, STARTING_CAFE_BEANS, JSON.stringify({ note: "Welcome Café Beans" })]
    );

    for (const starterId of STARTER_COSMETIC_IDS) {
      const ucId = `uc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      await query(
        `
        INSERT INTO user_cosmetics (id, user_id, item_id, source, acquired_at)
        VALUES ($1, $2, $3, 'starter', NOW())
        ON CONFLICT (user_id, item_id) DO NOTHING
        `,
        [ucId, userId, starterId]
      );
    }

    await query(
      `
      INSERT INTO user_equipped_cosmetics (user_id, hat, aura, frame, title, updated_at)
      VALUES ($1, NULL, NULL, NULL, $2, NOW())
      ON CONFLICT (user_id) DO NOTHING
      `,
      [userId, DEFAULT_EQUIPPED_COSMETICS.title]
    );

    return inserted[0]!;
  }

  const existing = await query<RawWalletRow>(
    `SELECT * FROM user_wallets WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  if (!existing[0]) {
    throw new EconomyServiceError("Failed to initialize Café Beans wallet.", 500);
  }
  return existing[0];
}

export async function getOrInitWallet(userId: string): Promise<WalletDTO> {
  const user = await getUserOrThrow(userId);
  if (user.is_guest) {
    return buildGuestWalletDTO(userId);
  }
  const row = await withRawTransaction((query) => ensureWalletTx(query, userId));
  return mapWalletRow(row);
}

export async function getUserOwnedCosmeticSources(
  userId: string
): Promise<Map<string, CosmeticSource>> {
  const map = new Map<string, CosmeticSource>();
  for (const id of STARTER_COSMETIC_IDS) {
    map.set(id, "starter");
  }
  const rows = await executeRawQuery<RawOwnedCosmeticRow>(
    `SELECT item_id, source, acquired_at FROM user_cosmetics WHERE user_id = $1`,
    [userId]
  );
  for (const row of rows) {
    if (!COSMETIC_BY_ID.has(row.item_id)) continue;
    const src =
      row.source === "starter" ||
      row.source === "shop" ||
      row.source === "gift" ||
      row.source === "promo" ||
      row.source === "achievement"
        ? row.source
        : "shop";
    map.set(row.item_id, src);
  }
  return map;
}

export async function getUserOwnedCosmeticIds(userId: string): Promise<Set<string>> {
  const sources = await getUserOwnedCosmeticSources(userId);
  return new Set(sources.keys());
}

export async function getUserEquippedCosmetics(
  userId: string
): Promise<EquippedCosmeticsDTO> {
  const rows = await executeRawQuery<RawEquippedRow>(
    `SELECT hat, aura, frame, title FROM user_equipped_cosmetics WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  const row = rows[0];
  if (!row) {
    return { ...DEFAULT_EQUIPPED_COSMETICS };
  }
  return {
    hat: row.hat && COSMETIC_BY_ID.get(row.hat)?.category === "hat" ? row.hat : null,
    aura: row.aura && COSMETIC_BY_ID.get(row.aura)?.category === "aura" ? row.aura : null,
    frame: row.frame && COSMETIC_BY_ID.get(row.frame)?.category === "frame" ? row.frame : null,
    title: row.title && COSMETIC_BY_ID.get(row.title)?.category === "title" ? row.title : null,
  };
}

/**
 * Validates optional cosmetic slots (`hat`, `aura`, `frame`, `title`) on an AvatarConfig
 * against the server catalog and the user's owned cosmetics. Strips any unowned or
 * category-mismatched cosmetic values so clients can NEVER spoof cosmetics via avatar updates.
 */
export async function validateAvatarCosmeticsOwnership(
  userId: string,
  avatarConfig: AvatarConfig
): Promise<{
  ok: boolean;
  sanitized: AvatarConfig;
  rejectedSlots: AvatarCosmeticSlot[];
}> {
  const slots: AvatarCosmeticSlot[] = ["hat", "aura", "frame", "title"];
  const hasAnyCosmetic = slots.some((slot) => Boolean(avatarConfig[slot]));
  if (!hasAnyCosmetic) {
    return { ok: true, sanitized: { ...avatarConfig }, rejectedSlots: [] };
  }

  const owned = await getUserOwnedCosmeticIds(userId);
  const sanitized: AvatarConfig = { ...avatarConfig };
  const rejectedSlots: AvatarCosmeticSlot[] = [];

  for (const slot of slots) {
    const itemId = avatarConfig[slot];
    if (!itemId) {
      delete sanitized[slot];
      continue;
    }
    const item = getCosmeticById(itemId);
    if (!item || item.category !== slot || (!item.isStarter && !owned.has(itemId))) {
      rejectedSlots.push(slot);
      delete sanitized[slot];
    }
  }

  return {
    ok: rejectedSlots.length === 0,
    sanitized,
    rejectedSlots,
  };
}

export async function sanitizeAvatarConfigForUser(
  userId: string,
  avatarConfig: AvatarConfig
): Promise<AvatarConfig> {
  const result = await validateAvatarCosmeticsOwnership(userId, avatarConfig);
  return result.sanitized;
}

export async function claimDailyBeanBonus(
  userId: string
): Promise<{ awarded: number; wallet: WalletDTO }> {
  const today = todayUtcDateString();
  const updatedWallet = await withRawTransaction(async (query) => {
    await assertRegisteredUser(
      userId,
      "Create a free account to claim your daily Café Beans bonus!",
      query
    );
    await ensureWalletTx(query, userId);

    const updated = await query<RawWalletRow>(
      `
      UPDATE user_wallets
      SET
        beans = beans + $1,
        lifetime_earned = lifetime_earned + $1,
        last_daily_bonus_date = $2,
        updated_at = NOW()
      WHERE user_id = $3
        AND (last_daily_bonus_date IS NULL OR last_daily_bonus_date <> $2)
      RETURNING *
      `,
      [DAILY_LOGIN_BONUS_BEANS, today, userId]
    );

    if (updated.length === 0) {
      throw new EconomyServiceError(
        "You've already claimed today's Café Beans bonus! Come back tomorrow.",
        409
      );
    }

    const row = updated[0]!;
    const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await query(
      `
      INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
      VALUES ($1, $2, $3, $4, 'daily_bonus', $5::jsonb, NOW())
      `,
      [
        ledgerId,
        userId,
        DAILY_LOGIN_BONUS_BEANS,
        Number(row.beans),
        JSON.stringify({ date: today }),
      ]
    );

    return row;
  });

  return {
    awarded: DAILY_LOGIN_BONUS_BEANS,
    wallet: mapWalletRow(updatedWallet, today),
  };
}

export interface AwardMatchBeansParams {
  userId: string;
  gameSlug: string;
  isWinner: boolean;
  isTutorial?: boolean;
  durationSec: number;
  playerCount: number;
  sessionId?: string;
}

/**
 * Awards free earnable Café Beans for a completed non-tutorial match.
 * Enforces strict anti-farm guards:
 * - 0 beans for bots, TV displays, guests, tutorial matches, <25s matches, or <2 players
 * - Daily match earnings capped at DAILY_MATCH_BEANS_CAP (300/day)
 * - Atomic row lock + ledger insert (with optional sessionId idempotency)
 */
export async function awardMatchBeans(
  params: AwardMatchBeansParams
): Promise<BeansAwardResultDTO> {
  const { userId, gameSlug, isWinner, isTutorial, durationSec, playerCount, sessionId } =
    params;

  if (!userId || userId.startsWith("bot_") || userId.startsWith("tv_")) {
    return {
      beansEarned: 0,
      newBalance: 0,
      dailyEarnedBeans: 0,
      dailyCap: DAILY_MATCH_BEANS_CAP,
      reason: "not_eligible",
    };
  }
  if (isTutorial) {
    return {
      beansEarned: 0,
      newBalance: 0,
      dailyEarnedBeans: 0,
      dailyCap: DAILY_MATCH_BEANS_CAP,
      reason: "tutorial",
    };
  }
  if (!Number.isFinite(durationSec) || durationSec < MIN_MATCH_DURATION_FOR_BEANS_SEC) {
    return {
      beansEarned: 0,
      newBalance: 0,
      dailyEarnedBeans: 0,
      dailyCap: DAILY_MATCH_BEANS_CAP,
      reason: "match_too_short",
    };
  }
  if (!Number.isFinite(playerCount) || playerCount < 2) {
    return {
      beansEarned: 0,
      newBalance: 0,
      dailyEarnedBeans: 0,
      dailyCap: DAILY_MATCH_BEANS_CAP,
      reason: "insufficient_players",
    };
  }

  const today = todayUtcDateString();
  const baseReward = MATCH_BASE_BEANS + (isWinner ? MATCH_WINNER_BONUS_BEANS : 0);

  return withRawTransaction(async (query) => {
    const userRows = await query<RawUserRow>(
      `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    const user = userRows[0];
    if (!user || user.is_guest) {
      return {
        beansEarned: 0,
        newBalance: 0,
        dailyEarnedBeans: 0,
        dailyCap: DAILY_MATCH_BEANS_CAP,
        reason: "guest_account",
      };
    }

    await ensureWalletTx(query, userId);

    const lockedRows = await query<RawWalletRow>(
      `SELECT * FROM user_wallets WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );
    const wallet = lockedRows[0];
    if (!wallet) {
      return {
        beansEarned: 0,
        newBalance: 0,
        dailyEarnedBeans: 0,
        dailyCap: DAILY_MATCH_BEANS_CAP,
        reason: "wallet_unavailable",
      };
    }

    const currentBeans = Number(wallet.beans) || 0;
    const alreadyToday =
      wallet.daily_earned_date === today ? Number(wallet.daily_earned_beans) || 0 : 0;

    if (sessionId) {
      const dup = await query<{ id: string }>(
        `
        SELECT id FROM bean_ledger
        WHERE user_id = $1
          AND reason IN ('match_win', 'match_complete')
          AND meta_json->>'sessionId' = $2
        LIMIT 1
        `,
        [userId, sessionId]
      );
      if (dup.length > 0) {
        return {
          beansEarned: 0,
          newBalance: currentBeans,
          dailyEarnedBeans: alreadyToday,
          dailyCap: DAILY_MATCH_BEANS_CAP,
          reason: "already_awarded",
        };
      }
    }

    const remainingCap = Math.max(0, DAILY_MATCH_BEANS_CAP - alreadyToday);
    const beansEarned = Math.min(baseReward, remainingCap);
    if (beansEarned <= 0) {
      return {
        beansEarned: 0,
        newBalance: currentBeans,
        dailyEarnedBeans: alreadyToday,
        dailyCap: DAILY_MATCH_BEANS_CAP,
        reason: "daily_cap_reached",
      };
    }

    const nextDailyEarned = alreadyToday + beansEarned;
    const updatedRows = await query<RawWalletRow>(
      `
      UPDATE user_wallets
      SET
        beans = beans + $1,
        lifetime_earned = lifetime_earned + $1,
        daily_earned_date = $2,
        daily_earned_beans = $3,
        updated_at = NOW()
      WHERE user_id = $4
      RETURNING *
      `,
      [beansEarned, today, nextDailyEarned, userId]
    );

    const newBalance = Number(updatedRows[0]?.beans ?? currentBeans + beansEarned);
    const reason = isWinner ? "match_win" : "match_complete";
    const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await query(
      `
      INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
      `,
      [
        ledgerId,
        userId,
        beansEarned,
        newBalance,
        reason,
        JSON.stringify({
          gameSlug,
          isWinner,
          durationSec: Math.floor(durationSec),
          playerCount: Math.floor(playerCount),
          ...(sessionId ? { sessionId } : {}),
        }),
      ]
    );

    return {
      beansEarned,
      newBalance,
      dailyEarnedBeans: nextDailyEarned,
      dailyCap: DAILY_MATCH_BEANS_CAP,
      reason,
    };
  });
}

export async function getShopCatalogForUser(userId: string): Promise<{
  wallet: WalletDTO;
  equipped: EquippedCosmeticsDTO;
  items: CosmeticItemDTO[];
}> {
  const [wallet, ownedSources, equipped] = await Promise.all([
    getOrInitWallet(userId),
    getUserOwnedCosmeticSources(userId),
    getUserEquippedCosmetics(userId),
  ]);

  const equippedIds = new Set<string>(
    [equipped.hat, equipped.aura, equipped.frame, equipped.title].filter(
      (v): v is string => Boolean(v)
    )
  );

  const items: CosmeticItemDTO[] = COSMETIC_CATALOG.map((item) => {
    const source = ownedSources.get(item.id) ?? null;
    const owned = item.isStarter || source !== null;
    return {
      ...item,
      owned,
      equipped: equippedIds.has(item.id),
      source: owned ? source ?? "starter" : null,
    };
  });

  return { wallet, equipped, items };
}

export async function purchaseCosmetic(
  userId: string,
  itemId: string
): Promise<{
  item: CosmeticItemDTO;
  wallet: WalletDTO;
  ownedItemIds: string[];
}> {
  const catalogItem = getCosmeticById(itemId);
  if (!catalogItem) {
    throw new EconomyServiceError("Cosmetic item not found in catalog.", 404);
  }
  if (catalogItem.isStarter || catalogItem.priceBeans <= 0) {
    throw new EconomyServiceError("Starter items are already free and unlocked!", 400);
  }
  if (!Number.isInteger(catalogItem.priceBeans) || catalogItem.priceBeans < 1) {
    throw new EconomyServiceError("Invalid item price configuration.", 500);
  }

  const price = catalogItem.priceBeans;
  const today = todayUtcDateString();

  const updatedWallet = await withRawTransaction(async (query) => {
    await assertRegisteredUser(
      userId,
      "Create a free account to buy and save Café Boutique cosmetics!",
      query
    );
    await ensureWalletTx(query, userId);

    // Prevent duplicate purchase before debiting
    const alreadyOwned = await query<{ id: string }>(
      `SELECT id FROM user_cosmetics WHERE user_id = $1 AND item_id = $2 LIMIT 1`,
      [userId, itemId]
    );
    if (alreadyOwned.length > 0) {
      throw new EconomyServiceError("You already own this item!", 409);
    }

    // Atomic conditional balance debit — prevents negative balance and concurrent double-spend
    const debited = await query<RawWalletRow>(
      `
      UPDATE user_wallets
      SET beans = beans - $1, updated_at = NOW()
      WHERE user_id = $2 AND beans >= $1
      RETURNING *
      `,
      [price, userId]
    );

    if (debited.length === 0) {
      throw new EconomyServiceError(
        `You need ${price} Café Beans for ${catalogItem.name}. Play matches or claim your daily bonus to earn more!`,
        400
      );
    }

    const ucId = `uc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const granted = await query<{ id: string }>(
      `
      INSERT INTO user_cosmetics (id, user_id, item_id, source, acquired_at)
      VALUES ($1, $2, $3, 'shop', NOW())
      ON CONFLICT (user_id, item_id) DO NOTHING
      RETURNING id
      `,
      [ucId, userId, itemId]
    );
    if (granted.length === 0) {
      // Concurrent purchase race -> throwing rolls back the debit cleanly!
      throw new EconomyServiceError("You already own this item!", 409);
    }

    const walletRow = debited[0]!;
    const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await query(
      `
      INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
      VALUES ($1, $2, $3, $4, 'shop_purchase', $5::jsonb, NOW())
      `,
      [
        ledgerId,
        userId,
        -price,
        Number(walletRow.beans),
        JSON.stringify({
          itemId: catalogItem.id,
          itemName: catalogItem.name,
          category: catalogItem.category,
        }),
      ]
    );

    return walletRow;
  });

  const [ownedIds, equipped] = await Promise.all([
    getUserOwnedCosmeticIds(userId),
    getUserEquippedCosmetics(userId),
  ]);

  const equippedIds = new Set(
    [equipped.hat, equipped.aura, equipped.frame, equipped.title].filter(
      (v): v is string => Boolean(v)
    )
  );

  return {
    item: {
      ...catalogItem,
      owned: true,
      equipped: equippedIds.has(catalogItem.id),
      source: "shop",
    },
    wallet: mapWalletRow(updatedWallet, today),
    ownedItemIds: Array.from(ownedIds),
  };
}

export async function equipCosmetic(
  userId: string,
  slot: AvatarCosmeticSlot,
  itemId: string | null
): Promise<{ equipped: EquippedCosmeticsDTO; avatarConfig: AvatarConfig }> {
  if (itemId !== null) {
    const item = getCosmeticById(itemId);
    if (!item) {
      throw new EconomyServiceError("Cosmetic item not found.", 404);
    }
    if (item.category !== slot) {
      throw new EconomyServiceError(
        `${item.name} cannot be equipped in the ${slot} slot.`,
        400
      );
    }
  }

  return withRawTransaction(async (query) => {
    await assertRegisteredUser(
      userId,
      "Create a free account to customize and save avatar cosmetics!",
      query
    );

    if (itemId !== null && !isStarterCosmetic(itemId)) {
      const owned = await query<{ id: string }>(
        `SELECT id FROM user_cosmetics WHERE user_id = $1 AND item_id = $2 LIMIT 1`,
        [userId, itemId]
      );
      if (owned.length === 0) {
        throw new EconomyServiceError("You do not own this cosmetic item.", 403);
      }
    }

    await query(
      `
      INSERT INTO user_equipped_cosmetics (user_id, hat, aura, frame, title, updated_at)
      VALUES ($1, NULL, NULL, NULL, $2, NOW())
      ON CONFLICT (user_id) DO NOTHING
      `,
      [userId, DEFAULT_EQUIPPED_COSMETICS.title]
    );

    // Explicit whitelisted column mapping — never interpolate raw strings into SQL
    const slotSql: Record<AvatarCosmeticSlot, string> = {
      hat: `UPDATE user_equipped_cosmetics SET hat = $1, updated_at = NOW() WHERE user_id = $2 RETURNING hat, aura, frame, title`,
      aura: `UPDATE user_equipped_cosmetics SET aura = $1, updated_at = NOW() WHERE user_id = $2 RETURNING hat, aura, frame, title`,
      frame: `UPDATE user_equipped_cosmetics SET frame = $1, updated_at = NOW() WHERE user_id = $2 RETURNING hat, aura, frame, title`,
      title: `UPDATE user_equipped_cosmetics SET title = $1, updated_at = NOW() WHERE user_id = $2 RETURNING hat, aura, frame, title`,
    };

    const updatedRows = await query<RawEquippedRow>(slotSql[slot], [itemId, userId]);
    const eqRow = updatedRows[0] ?? {
      hat: null,
      aura: null,
      frame: null,
      title: DEFAULT_EQUIPPED_COSMETICS.title,
    };

    const equipped: EquippedCosmeticsDTO = {
      hat: eqRow.hat ?? null,
      aura: eqRow.aura ?? null,
      frame: eqRow.frame ?? null,
      title: eqRow.title ?? null,
    };

    // Keep avatar_configs synchronized so CafeRoom, profiles, and AvatarSvg render equipped items
    const avatarRows = await query<RawAvatarRow>(
      `
      SELECT id, config_json
      FROM avatar_configs
      WHERE user_id = $1
      ORDER BY is_active DESC, updated_at DESC
      LIMIT 1
      `,
      [userId]
    );

    let baseAvatar: AvatarConfig = { ...DEFAULT_AVATAR_CONFIG };
    if (avatarRows[0]) {
      const parsed = AvatarConfigSchema.safeParse(parseJsonObject(avatarRows[0].config_json));
      if (parsed.success) {
        baseAvatar = { ...parsed.data };
      }
    }

    const nextAvatar: AvatarConfig = { ...baseAvatar };
    if (equipped.hat) nextAvatar.hat = equipped.hat;
    else delete nextAvatar.hat;
    if (equipped.aura) nextAvatar.aura = equipped.aura;
    else delete nextAvatar.aura;
    if (equipped.frame) nextAvatar.frame = equipped.frame;
    else delete nextAvatar.frame;
    if (equipped.title) nextAvatar.title = equipped.title;
    else delete nextAvatar.title;

    if (avatarRows[0]) {
      await query(
        `UPDATE avatar_configs SET config_json = $1::jsonb, updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(nextAvatar), avatarRows[0].id]
      );
    } else {
      const avId = `av_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      await query(
        `
        INSERT INTO avatar_configs (id, user_id, config_json, is_active, updated_at)
        VALUES ($1, $2, $3::jsonb, TRUE, NOW())
        `,
        [avId, userId, JSON.stringify(nextAvatar)]
      );
    }

    return { equipped, avatarConfig: nextAvatar };
  });
}

export async function getBeanLedger(
  userId: string,
  limit = 40
): Promise<BeanLedgerEntryDTO[]> {
  const safeLimit = Math.min(Math.max(Math.floor(limit) || 40, 1), 100);
  const rows = await executeRawQuery<RawLedgerRow>(
    `
    SELECT id, delta, balance_after, reason, meta_json, created_at
    FROM bean_ledger
    WHERE user_id = $1
    ORDER BY created_at DESC, id DESC
    LIMIT $2
    `,
    [userId, safeLimit]
  );

  return rows.map((row) => ({
    id: row.id,
    delta: Number(row.delta) || 0,
    balanceAfter: Number(row.balance_after) || 0,
    reason: row.reason,
    meta: parseJsonObject(row.meta_json),
    createdAt: toIsoString(row.created_at),
  }));
}

export async function getUserGifts(userId: string): Promise<GiftDTO[]> {
  const rows = await executeRawQuery<RawGiftRow>(
    `
    SELECT id, recipient_user_id, sender_label, gift_type, beans_amount, item_ids_json, note, claimed_at, created_at
    FROM user_gifts
    WHERE recipient_user_id = $1
    ORDER BY (claimed_at IS NOT NULL) ASC, created_at DESC
    LIMIT 60
    `,
    [userId]
  );
  return rows.map(mapGiftRow);
}

export async function getUnclaimedGiftCount(userId: string): Promise<number> {
  const rows = await executeRawQuery<{ count: number | string }>(
    `
    SELECT COUNT(*)::int AS count
    FROM user_gifts
    WHERE recipient_user_id = $1 AND claimed_at IS NULL
    `,
    [userId]
  );
  return Number(rows[0]?.count) || 0;
}

export async function claimGift(
  userId: string,
  giftId: string
): Promise<{
  gift: GiftDTO;
  wallet: WalletDTO;
  unlockedItemIds: string[];
  ownedItemIds: string[];
}> {
  const today = todayUtcDateString();

  const txResult = await withRawTransaction(async (query) => {
    await assertRegisteredUser(
      userId,
      "Create a free account to claim gifts in your Gift Inbox!",
      query
    );

    // Atomic single-claim update — eliminates double-claim race conditions
    const claimedRows = await query<RawGiftRow>(
      `
      UPDATE user_gifts
      SET claimed_at = NOW()
      WHERE id = $1 AND recipient_user_id = $2 AND claimed_at IS NULL
      RETURNING *
      `,
      [giftId, userId]
    );

    if (claimedRows.length === 0) {
      const existing = await query<{ claimed_at: Date | string | null }>(
        `SELECT claimed_at FROM user_gifts WHERE id = $1 AND recipient_user_id = $2 LIMIT 1`,
        [giftId, userId]
      );
      if (existing.length > 0) {
        throw new EconomyServiceError("This gift has already been claimed!", 409);
      }
      throw new EconomyServiceError("Gift not found.", 404);
    }

    const giftRow = claimedRows[0]!;
    let walletRow = await ensureWalletTx(query, userId);

    const beansAmount = Math.max(0, Number(giftRow.beans_amount) || 0);
    if (beansAmount > 0) {
      const credited = await query<RawWalletRow>(
        `
        UPDATE user_wallets
        SET
          beans = beans + $1,
          lifetime_earned = lifetime_earned + $1,
          updated_at = NOW()
        WHERE user_id = $2
        RETURNING *
        `,
        [beansAmount, userId]
      );
      if (credited[0]) {
        walletRow = credited[0];
      }
      const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      await query(
        `
        INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
        VALUES ($1, $2, $3, $4, 'admin_gift', $5::jsonb, NOW())
        `,
        [
          ledgerId,
          userId,
          beansAmount,
          Number(walletRow.beans),
          JSON.stringify({
            giftId: giftRow.id,
            senderLabel: giftRow.sender_label,
          }),
        ]
      );
    }

    const rawItemIds = parseJsonStringArray(giftRow.item_ids_json);
    const unlockedItemIds: string[] = [];
    for (const itemId of rawItemIds) {
      if (!COSMETIC_BY_ID.has(itemId)) continue;
      const ucId = `uc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const inserted = await query<{ item_id: string }>(
        `
        INSERT INTO user_cosmetics (id, user_id, item_id, source, acquired_at)
        VALUES ($1, $2, $3, 'gift', NOW())
        ON CONFLICT (user_id, item_id) DO NOTHING
        RETURNING item_id
        `,
        [ucId, userId, itemId]
      );
      if (inserted.length > 0) {
        unlockedItemIds.push(itemId);
      }
    }

    return {
      gift: mapGiftRow(giftRow),
      wallet: mapWalletRow(walletRow, today),
      unlockedItemIds,
    };
  });

  const ownedIds = await getUserOwnedCosmeticIds(userId);
  return {
    ...txResult,
    ownedItemIds: Array.from(ownedIds),
  };
}
