import crypto from "node:crypto";
import {
  executeRawQuery,
  withRawTransaction,
  type RawQueryFn,
} from "@tablefolk/db";
import {
  AdminCreatePromoPayloadSchema,
  AdminGiftPayloadSchema,
  COSMETIC_BY_ID,
  type AdminAuditLogDTO,
  type AdminCreatePromoPayload,
  type AdminGiftPayload,
  type AdminUserInspectDTO,
  type AdminUserSummaryDTO,
  type CosmeticSource,
  type GiftDTO,
  type PromoCodeDTO,
  type WalletDTO,
} from "@tablefolk/shared";
import {
  buildGuestWalletDTO,
  ensureWalletTx,
  getOrInitWallet,
  getUserEquippedCosmetics,
  getUserGifts,
  getUserOwnedCosmeticIds,
  mapGiftRow,
  mapWalletRow,
  parseJsonObject,
  parseJsonStringArray,
  todayUtcDateString,
  type RawGiftRow,
  type RawWalletRow,
} from "./economy.js";
import { getPersonalRoomByUserId } from "./personalRooms.js";

export class AdminServiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AdminServiceError";
    this.status = status;
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.length > 0) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function parseEnvList(raw: string | undefined, lowercase = false): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => (lowercase ? s.trim().toLowerCase() : s.trim()))
      .filter(Boolean)
  );
}

const PROMO_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateReadablePromoCode(prefix = "TF"): string {
  const bytes = crypto.randomBytes(6);
  let body = "";
  for (let i = 0; i < 6; i++) {
    body += PROMO_ALPHABET[bytes[i]! % PROMO_ALPHABET.length]!;
  }
  return `${prefix}-${body}`;
}

interface RawAdminCheckRow extends Record<string, unknown> {
  id: string;
  email: string | null;
  is_guest: boolean;
  is_admin: boolean;
}

/**
 * Authoritative server-side admin check.
 * Never trusts client-supplied flags or headers.
 * Checks DB `users.is_admin === true`, `ADMIN_USER_IDS`, and `ADMIN_EMAILS`
 * against the user's authoritative database record (and rejects guests).
 */
export async function isAdminUser(
  userId: string,
  _email?: string | null
): Promise<boolean> {
  if (!userId || userId.startsWith("tv_") || userId.startsWith("bot_")) {
    return false;
  }

  const rows = await executeRawQuery<RawAdminCheckRow>(
    `SELECT id, email, is_guest, is_admin FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const row = rows[0];
  if (!row || row.is_guest) {
    return false;
  }

  if (row.is_admin === true) {
    return true;
  }

  const adminUserIds = parseEnvList(process.env.ADMIN_USER_IDS, false);
  if (adminUserIds.has(row.id)) {
    return true;
  }

  const dbEmail = row.email?.trim().toLowerCase() ?? null;
  if (dbEmail) {
    const adminEmails = parseEnvList(process.env.ADMIN_EMAILS, true);
    if (adminEmails.has(dbEmail)) {
      return true;
    }
  }

  return false;
}

export async function assertAdminUser(
  userId: string
): Promise<{ adminUserId: string }> {
  const ok = await isAdminUser(userId);
  if (!ok) {
    throw new AdminServiceError("Admin access required.", 403);
  }
  return { adminUserId: userId };
}

async function writeAuditLog(
  query: RawQueryFn,
  entry: {
    adminUserId: string;
    action: string;
    targetUserId?: string | null;
    details: Record<string, unknown>;
  }
): Promise<void> {
  const id = `aud_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await query(
    `
    INSERT INTO admin_audit_logs (id, admin_user_id, action, target_user_id, details_json, created_at)
    VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
    `,
    [
      id,
      entry.adminUserId,
      entry.action,
      entry.targetUserId ?? null,
      JSON.stringify(entry.details),
    ]
  );
}

interface RawAdminUserSearchRow extends Record<string, unknown> {
  user_id: string;
  display_name: string | null;
  email: string | null;
  is_guest: boolean;
  is_admin: boolean;
  beans: number | string | null;
  owned_count: number | string | null;
  room_code: string | null;
  created_at: Date | string;
}

export async function adminSearchUsers(
  adminUserId: string,
  rawQuery = ""
): Promise<AdminUserSummaryDTO[]> {
  await assertAdminUser(adminUserId);

  const q = rawQuery.trim();
  const escaped = escapeIlikePattern(q);
  const pattern = `%${escaped}%`;

  const rows = await executeRawQuery<RawAdminUserSearchRow>(
    q.length > 0
      ? `
        SELECT
          u.id AS user_id,
          COALESCE(pp.display_name, 'Explorer') AS display_name,
          u.email,
          u.is_guest,
          u.is_admin,
          COALESCE(uw.beans, 0)::int AS beans,
          (SELECT COUNT(*)::int FROM user_cosmetics uc WHERE uc.user_id = u.id) AS owned_count,
          pr.room_code,
          u.created_at
        FROM users u
        LEFT JOIN player_profiles pp ON pp.user_id = u.id
        LEFT JOIN user_wallets uw ON uw.user_id = u.id
        LEFT JOIN personal_rooms pr ON pr.user_id = u.id
        WHERE u.id ILIKE $1 ESCAPE '\\'
           OR COALESCE(pp.display_name, '') ILIKE $1 ESCAPE '\\'
           OR COALESCE(u.email, '') ILIKE $1 ESCAPE '\\'
           OR COALESCE(pr.room_code, '') ILIKE $1 ESCAPE '\\'
        ORDER BY u.is_guest ASC, u.created_at DESC
        LIMIT 25
        `
      : `
        SELECT
          u.id AS user_id,
          COALESCE(pp.display_name, 'Explorer') AS display_name,
          u.email,
          u.is_guest,
          u.is_admin,
          COALESCE(uw.beans, 0)::int AS beans,
          (SELECT COUNT(*)::int FROM user_cosmetics uc WHERE uc.user_id = u.id) AS owned_count,
          pr.room_code,
          u.created_at
        FROM users u
        LEFT JOIN player_profiles pp ON pp.user_id = u.id
        LEFT JOIN user_wallets uw ON uw.user_id = u.id
        LEFT JOIN personal_rooms pr ON pr.user_id = u.id
        WHERE u.is_guest = FALSE
        ORDER BY u.created_at DESC
        LIMIT 25
        `,
    q.length > 0 ? [pattern] : []
  );

  return rows.map((row) => ({
    userId: row.user_id,
    displayName: row.display_name || "Explorer",
    email: row.email ?? null,
    isGuest: Boolean(row.is_guest),
    isAdmin: Boolean(row.is_admin),
    beans: Number(row.beans) || 0,
    ownedCount: Number(row.owned_count) || 0,
    roomCode: row.room_code ?? null,
    createdAt: toIsoString(row.created_at),
  }));
}

interface RawInspectUserRow extends Record<string, unknown> {
  user_id: string;
  display_name: string | null;
  bio: string | null;
  email: string | null;
  is_guest: boolean;
  is_admin: boolean;
  created_at: Date | string;
}

interface RawOwnedRow extends Record<string, unknown> {
  item_id: string;
  source: string;
  acquired_at: Date | string;
}

export async function adminInspectUser(
  adminUserId: string,
  targetUserId: string
): Promise<AdminUserInspectDTO> {
  await assertAdminUser(adminUserId);

  const userRows = await executeRawQuery<RawInspectUserRow>(
    `
    SELECT
      u.id AS user_id,
      COALESCE(pp.display_name, 'Explorer') AS display_name,
      COALESCE(pp.bio, '') AS bio,
      u.email,
      u.is_guest,
      u.is_admin,
      u.created_at
    FROM users u
    LEFT JOIN player_profiles pp ON pp.user_id = u.id
    WHERE u.id = $1
    LIMIT 1
    `,
    [targetUserId]
  );

  const user = userRows[0];
  if (!user) {
    throw new AdminServiceError("User not found.", 404);
  }

  const [wallet, equipped, ownedRows, personalRoom, recentGifts] = await Promise.all([
    user.is_guest
      ? Promise.resolve(buildGuestWalletDTO(user.user_id))
      : getOrInitWallet(user.user_id),
    getUserEquippedCosmetics(user.user_id),
    executeRawQuery<RawOwnedRow>(
      `
      SELECT item_id, source, acquired_at
      FROM user_cosmetics
      WHERE user_id = $1
      ORDER BY acquired_at DESC
      `,
      [user.user_id]
    ),
    getPersonalRoomByUserId(user.user_id, adminUserId),
    getUserGifts(user.user_id),
  ]);

  const ownedCosmetics = ownedRows
    .filter((r) => COSMETIC_BY_ID.has(r.item_id))
    .map((r) => ({
      itemId: r.item_id,
      source: (
        r.source === "starter" ||
        r.source === "shop" ||
        r.source === "gift" ||
        r.source === "promo"
          ? r.source
          : "shop"
      ) as CosmeticSource,
      acquiredAt: toIsoString(r.acquired_at),
    }));

  return {
    userId: user.user_id,
    displayName: user.display_name || "Explorer",
    email: user.email ?? null,
    bio: user.bio ?? "",
    isGuest: Boolean(user.is_guest),
    isAdmin: Boolean(user.is_admin),
    createdAt: toIsoString(user.created_at),
    wallet,
    equipped,
    ownedCosmetics,
    personalRoom,
    recentGifts: recentGifts.slice(0, 20),
  };
}

export async function adminSendGift(
  adminUserId: string,
  rawPayload: AdminGiftPayload
): Promise<GiftDTO> {
  await assertAdminUser(adminUserId);

  const parsed = AdminGiftPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new AdminServiceError(
      parsed.error.issues[0]?.message || "Invalid gift payload.",
      400
    );
  }

  const { recipientUserId, beansAmount, note } = parsed.data;
  const senderLabel = parsed.data.senderLabel?.trim() || "TableFolk Admin";
  const uniqueItemIds = Array.from(new Set(parsed.data.itemIds));

  for (const itemId of uniqueItemIds) {
    if (!COSMETIC_BY_ID.has(itemId)) {
      throw new AdminServiceError(`Unknown cosmetic item ID: ${itemId}`, 400);
    }
  }

  const giftType: "beans" | "cosmetic" | "bundle" =
    beansAmount > 0 && uniqueItemIds.length > 0
      ? "bundle"
      : uniqueItemIds.length > 0
        ? "cosmetic"
        : "beans";

  const giftRow = await withRawTransaction(async (query) => {
    const recipientRows = await query<{ id: string; is_guest: boolean }>(
      `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
      [recipientUserId]
    );
    const recipient = recipientRows[0];
    if (!recipient) {
      throw new AdminServiceError("Recipient account not found.", 404);
    }
    if (recipient.is_guest) {
      throw new AdminServiceError(
        "Gifts can only be sent to registered accounts (guest accounts cannot claim permanent gifts).",
        400
      );
    }

    const giftId = `gift_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const inserted = await query<RawGiftRow>(
      `
      INSERT INTO user_gifts (
        id, recipient_user_id, sender_label, gift_type, beans_amount, item_ids_json, note, claimed_at, created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, NULL, NOW())
      RETURNING *
      `,
      [
        giftId,
        recipientUserId,
        senderLabel,
        giftType,
        beansAmount,
        JSON.stringify(uniqueItemIds),
        note,
      ]
    );

    await writeAuditLog(query, {
      adminUserId,
      action: "SEND_GIFT",
      targetUserId: recipientUserId,
      details: {
        giftId,
        giftType,
        senderLabel,
        beansAmount,
        itemIds: uniqueItemIds,
        note,
      },
    });

    return inserted[0]!;
  });

  return mapGiftRow(giftRow);
}

interface RawPromoRow extends Record<string, unknown> {
  code: string;
  label: string;
  beans_amount: number | string;
  item_ids_json: unknown;
  max_uses: number | string;
  uses_count: number | string;
  expires_at: Date | string | null;
  is_active: boolean;
  created_by_user_id: string;
  created_at: Date | string;
}

function mapPromoRow(row: RawPromoRow): PromoCodeDTO {
  return {
    code: row.code,
    label: row.label,
    beansAmount: Number(row.beans_amount) || 0,
    itemIds: parseJsonStringArray(row.item_ids_json),
    maxUses: Number(row.max_uses) || 1,
    usesCount: Number(row.uses_count) || 0,
    expiresAt: row.expires_at ? toIsoString(row.expires_at) : null,
    isActive: Boolean(row.is_active),
    createdByUserId: row.created_by_user_id,
    createdAt: toIsoString(row.created_at),
  };
}

export async function adminCreatePromoCode(
  adminUserId: string,
  rawPayload: AdminCreatePromoPayload
): Promise<PromoCodeDTO> {
  await assertAdminUser(adminUserId);

  const parsed = AdminCreatePromoPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new AdminServiceError(
      parsed.error.issues[0]?.message || "Invalid promo code settings.",
      400
    );
  }

  const uniqueItemIds = Array.from(new Set(parsed.data.itemIds));
  for (const itemId of uniqueItemIds) {
    if (!COSMETIC_BY_ID.has(itemId)) {
      throw new AdminServiceError(`Unknown cosmetic item ID: ${itemId}`, 400);
    }
  }

  const expiresDate = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;
  if (expiresDate && Number.isNaN(expiresDate.getTime())) {
    throw new AdminServiceError("Invalid expiration timestamp.", 400);
  }

  const code = (parsed.data.code || generateReadablePromoCode("TF")).trim().toUpperCase();

  try {
    const row = await withRawTransaction(async (query) => {
      const inserted = await query<RawPromoRow>(
        `
        INSERT INTO promo_codes (
          code, label, beans_amount, item_ids_json, max_uses, uses_count, expires_at, is_active, created_by_user_id, created_at
        )
        VALUES ($1, $2, $3, $4::jsonb, $5, 0, $6, TRUE, $7, NOW())
        RETURNING *
        `,
        [
          code,
          parsed.data.label,
          parsed.data.beansAmount,
          JSON.stringify(uniqueItemIds),
          parsed.data.maxUses,
          expiresDate,
          adminUserId,
        ]
      );

      await writeAuditLog(query, {
        adminUserId,
        action: "CREATE_PROMO",
        targetUserId: null,
        details: {
          code,
          label: parsed.data.label,
          beansAmount: parsed.data.beansAmount,
          itemIds: uniqueItemIds,
          maxUses: parsed.data.maxUses,
          expiresAt: expiresDate ? expiresDate.toISOString() : null,
        },
      });

      return inserted[0]!;
    });

    return mapPromoRow(row);
  } catch (err) {
    const pgCode = (err as { code?: string } | null)?.code;
    if (pgCode === "23505") {
      throw new AdminServiceError(`Promo code "${code}" already exists.`, 409);
    }
    throw err;
  }
}

export async function adminListPromoCodes(
  adminUserId: string
): Promise<PromoCodeDTO[]> {
  await assertAdminUser(adminUserId);
  const rows = await executeRawQuery<RawPromoRow>(
    `
    SELECT code, label, beans_amount, item_ids_json, max_uses, uses_count, expires_at, is_active, created_by_user_id, created_at
    FROM promo_codes
    ORDER BY is_active DESC, created_at DESC
    LIMIT 100
    `
  );
  return rows.map(mapPromoRow);
}

export async function adminDeactivatePromoCode(
  adminUserId: string,
  rawCode: string
): Promise<PromoCodeDTO> {
  await assertAdminUser(adminUserId);
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    throw new AdminServiceError("Promo code is required.", 400);
  }

  const row = await withRawTransaction(async (query) => {
    const updated = await query<RawPromoRow>(
      `
      UPDATE promo_codes
      SET is_active = FALSE
      WHERE code = $1
      RETURNING *
      `,
      [code]
    );
    if (!updated[0]) {
      throw new AdminServiceError("Promo code not found.", 404);
    }

    await writeAuditLog(query, {
      adminUserId,
      action: "DEACTIVATE_PROMO",
      targetUserId: null,
      details: { code },
    });

    return updated[0];
  });

  return mapPromoRow(row);
}

/**
 * Atomically redeems a promo code for a registered user:
 * - Single use per (code, userId) enforced via unique constraint + ON CONFLICT DO NOTHING
 * - Row-locked promo code checking active flag, expiry, and maxUses atomically
 * - Credits Café Beans + unlocks cosmetics + records bean_ledger entry in one transaction
 */
export async function redeemPromoCode(
  userId: string,
  rawCode: string
): Promise<{
  code: string;
  label: string;
  beansAwarded: number;
  unlockedItemIds: string[];
  wallet: WalletDTO;
  ownedItemIds: string[];
}> {
  const code = rawCode.trim().toUpperCase();
  if (code.length < 3 || code.length > 32) {
    throw new AdminServiceError("Please enter a valid promo code.", 400);
  }

  const today = todayUtcDateString();

  const txResult = await withRawTransaction(async (query) => {
    const userRows = await query<{ id: string; is_guest: boolean }>(
      `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    const user = userRows[0];
    if (!user) {
      throw new AdminServiceError("Account not found.", 404);
    }
    if (user.is_guest) {
      throw new AdminServiceError(
        "Create a free account to redeem promo codes and save rewards!",
        403
      );
    }

    const promoRows = await query<RawPromoRow>(
      `SELECT * FROM promo_codes WHERE code = $1 FOR UPDATE`,
      [code]
    );
    const promo = promoRows[0];
    if (!promo || !promo.is_active) {
      throw new AdminServiceError("That promo code is invalid or no longer active.", 404);
    }

    if (promo.expires_at) {
      const expiresMs = new Date(promo.expires_at).getTime();
      if (!Number.isNaN(expiresMs) && expiresMs < Date.now()) {
        throw new AdminServiceError("This promo code has expired.", 400);
      }
    }

    const maxUses = Number(promo.max_uses) || 0;
    const usesCount = Number(promo.uses_count) || 0;
    if (usesCount >= maxUses) {
      throw new AdminServiceError("This promo code has reached its redemption limit.", 400);
    }

    const redemptionId = `pred_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const insertedRedemption = await query<{ id: string }>(
      `
      INSERT INTO promo_redemptions (id, code, user_id, redeemed_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (code, user_id) DO NOTHING
      RETURNING id
      `,
      [redemptionId, code, userId]
    );
    if (insertedRedemption.length === 0) {
      throw new AdminServiceError("You have already redeemed this promo code!", 409);
    }

    const incremented = await query<RawPromoRow>(
      `
      UPDATE promo_codes
      SET uses_count = uses_count + 1
      WHERE code = $1 AND uses_count < max_uses
      RETURNING *
      `,
      [code]
    );
    if (incremented.length === 0) {
      throw new AdminServiceError("This promo code has reached its redemption limit.", 400);
    }

    let walletRow = await ensureWalletTx(query, userId);
    const beansAwarded = Math.max(0, Number(promo.beans_amount) || 0);

    if (beansAwarded > 0) {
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
        [beansAwarded, userId]
      );
      if (credited[0]) {
        walletRow = credited[0];
      }
      const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      await query(
        `
        INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
        VALUES ($1, $2, $3, $4, 'promo_redeem', $5::jsonb, NOW())
        `,
        [
          ledgerId,
          userId,
          beansAwarded,
          Number(walletRow.beans),
          JSON.stringify({ code, label: promo.label }),
        ]
      );
    }

    const itemIds = parseJsonStringArray(promo.item_ids_json);
    const unlockedItemIds: string[] = [];
    for (const itemId of itemIds) {
      if (!COSMETIC_BY_ID.has(itemId)) continue;
      const ucId = `uc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const granted = await query<{ item_id: string }>(
        `
        INSERT INTO user_cosmetics (id, user_id, item_id, source, acquired_at)
        VALUES ($1, $2, $3, 'promo', NOW())
        ON CONFLICT (user_id, item_id) DO NOTHING
        RETURNING item_id
        `,
        [ucId, userId, itemId]
      );
      if (granted.length > 0) {
        unlockedItemIds.push(itemId);
      }
    }

    return {
      code,
      label: promo.label,
      beansAwarded,
      unlockedItemIds,
      wallet: mapWalletRow(walletRow, today),
    };
  });

  const ownedIds = await getUserOwnedCosmeticIds(userId);
  return {
    ...txResult,
    ownedItemIds: Array.from(ownedIds),
  };
}

interface RawAuditLogRow extends Record<string, unknown> {
  id: string;
  admin_user_id: string;
  admin_display_name: string | null;
  action: string;
  target_user_id: string | null;
  details_json: unknown;
  created_at: Date | string;
}

export async function adminListAuditLogs(
  adminUserId: string,
  limit = 60
): Promise<AdminAuditLogDTO[]> {
  await assertAdminUser(adminUserId);
  const safeLimit = Math.min(Math.max(Math.floor(limit) || 60, 1), 200);

  const rows = await executeRawQuery<RawAuditLogRow>(
    `
    SELECT
      al.id,
      al.admin_user_id,
      pp.display_name AS admin_display_name,
      al.action,
      al.target_user_id,
      al.details_json,
      al.created_at
    FROM admin_audit_logs al
    LEFT JOIN player_profiles pp ON pp.user_id = al.admin_user_id
    ORDER BY al.created_at DESC, al.id DESC
    LIMIT $1
    `,
    [safeLimit]
  );

  return rows.map((row) => ({
    id: row.id,
    adminUserId: row.admin_user_id,
    ...(row.admin_display_name ? { adminDisplayName: row.admin_display_name } : {}),
    action: row.action,
    targetUserId: row.target_user_id ?? null,
    details: parseJsonObject(row.details_json),
    createdAt: toIsoString(row.created_at),
  }));
}
