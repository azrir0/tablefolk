import crypto from "node:crypto";
import { executeRawQuery } from "@tablefolk/db";
import {
  DEFAULT_PERSONAL_ROOM_CONFIG,
  PersonalRoomConfigSchema,
  PersonalRoomUpdatePayloadSchema,
  getCosmeticById,
  isStarterCosmetic,
  validateSafeText,
  type PersonalRoomAccessMode,
  type PersonalRoomConfig,
  type PersonalRoomDTO,
  type PersonalRoomUpdatePayload,
} from "@tablefolk/shared";
import { getUserOwnedCosmeticIds, parseJsonObject } from "./economy.js";

export class PersonalRoomError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PersonalRoomError";
    this.status = status;
  }
}

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generatePersonalRoomCode(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length]!;
  }
  return out;
}

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.length > 0) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

function parsePersonalRoomConfig(raw: unknown): PersonalRoomConfig {
  const obj = parseJsonObject(raw);
  const parsed = PersonalRoomConfigSchema.safeParse(obj);
  return parsed.success ? parsed.data : { ...DEFAULT_PERSONAL_ROOM_CONFIG };
}

function normalizeAccessMode(raw: string | null | undefined): PersonalRoomAccessMode {
  if (raw === "open" || raw === "friends" || raw === "locked") {
    return raw;
  }
  return "locked";
}

// --- Active Live Colyseus Personal Room Mapping ---

const activeRoomIdByCode = new Map<string, string>();
const activeCodeByRoomId = new Map<string, string>();

export function registerActivePersonalRoom(roomCode: string, colyseusRoomId: string): void {
  const normalized = roomCode.trim().toUpperCase();
  if (!normalized || !colyseusRoomId) return;
  const previous = activeRoomIdByCode.get(normalized);
  if (previous && previous !== colyseusRoomId) {
    activeCodeByRoomId.delete(previous);
  }
  activeRoomIdByCode.set(normalized, colyseusRoomId);
  activeCodeByRoomId.set(colyseusRoomId, normalized);
}

export function unregisterActivePersonalRoom(
  roomCodeOrRoomId: string,
  colyseusRoomId?: string
): void {
  const normalized = roomCodeOrRoomId.trim().toUpperCase();
  const mappedRoomId = activeRoomIdByCode.get(normalized);
  if (mappedRoomId && (!colyseusRoomId || mappedRoomId === colyseusRoomId)) {
    activeRoomIdByCode.delete(normalized);
    activeCodeByRoomId.delete(mappedRoomId);
    return;
  }
  const byRoomId = activeCodeByRoomId.get(roomCodeOrRoomId);
  if (byRoomId) {
    activeCodeByRoomId.delete(roomCodeOrRoomId);
    if (activeRoomIdByCode.get(byRoomId) === roomCodeOrRoomId) {
      activeRoomIdByCode.delete(byRoomId);
    }
  }
}

export function getActivePersonalRoomColyseusId(roomCode: string): string | null {
  return activeRoomIdByCode.get(roomCode.trim().toUpperCase()) ?? null;
}

interface RawPersonalRoomRow extends Record<string, unknown> {
  user_id: string;
  room_code: string;
  name: string;
  access_mode: string;
  config_json: unknown;
  visits_count: number | string;
  created_at: Date | string;
  updated_at: Date | string;
  owner_display_name?: string | null;
}

interface RawUserProfileRow extends Record<string, unknown> {
  id: string;
  is_guest: boolean;
  display_name: string | null;
}

export async function canUserEnterPersonalRoom(
  room: { userId: string; accessMode: string },
  viewerUserId?: string | null
): Promise<{ allowed: boolean; reason?: string }> {
  if (viewerUserId && viewerUserId === room.userId) {
    return { allowed: true };
  }

  const mode = normalizeAccessMode(room.accessMode);
  if (mode === "open") {
    return { allowed: true };
  }

  if (mode === "locked") {
    return {
      allowed: false,
      reason: "This Personal Room is currently locked by its host.",
    };
  }

  if (mode === "friends") {
    if (!viewerUserId) {
      return {
        allowed: false,
        reason: "Sign in to visit a Friends-Only Personal Room.",
      };
    }
    const rows = await executeRawQuery<{ id: string }>(
      `
      SELECT id
      FROM friendships
      WHERE status = 'ACCEPTED'
        AND (
          (requester_id = $1 AND addressee_id = $2)
          OR (requester_id = $2 AND addressee_id = $1)
        )
      LIMIT 1
      `,
      [room.userId, viewerUserId]
    );
    if (rows.length > 0) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: "This Personal Room is set to Friends Only.",
    };
  }

  return { allowed: false, reason: "Room access denied." };
}

async function hydratePersonalRoomDTO(
  row: RawPersonalRoomRow,
  viewerUserId?: string | null
): Promise<PersonalRoomDTO> {
  const accessMode = normalizeAccessMode(row.access_mode);
  const access = await canUserEnterPersonalRoom(
    { userId: row.user_id, accessMode },
    viewerUserId
  );

  return {
    userId: row.user_id,
    ownerDisplayName: row.owner_display_name || "Café Host",
    roomCode: row.room_code,
    name: row.name,
    accessMode,
    config: parsePersonalRoomConfig(row.config_json),
    visitsCount: Number(row.visits_count) || 0,
    isOwner: Boolean(viewerUserId && viewerUserId === row.user_id),
    canEnter: access.allowed,
    activeColyseusRoomId: access.allowed
      ? getActivePersonalRoomColyseusId(row.room_code)
      : null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export async function getPersonalRoomByUserId(
  userId: string,
  viewerUserId?: string | null
): Promise<PersonalRoomDTO | null> {
  const rows = await executeRawQuery<RawPersonalRoomRow>(
    `
    SELECT
      pr.user_id,
      pr.room_code,
      pr.name,
      pr.access_mode,
      pr.config_json,
      pr.visits_count,
      pr.created_at,
      pr.updated_at,
      COALESCE(pp.display_name, 'Café Host') AS owner_display_name
    FROM personal_rooms pr
    LEFT JOIN player_profiles pp ON pp.user_id = pr.user_id
    WHERE pr.user_id = $1
    LIMIT 1
    `,
    [userId]
  );
  if (!rows[0]) return null;
  return hydratePersonalRoomDTO(rows[0], viewerUserId ?? userId);
}

export async function getOrCreatePersonalRoom(userId: string): Promise<PersonalRoomDTO> {
  const userRows = await executeRawQuery<RawUserProfileRow>(
    `
    SELECT u.id, u.is_guest, pp.display_name
    FROM users u
    LEFT JOIN player_profiles pp ON pp.user_id = u.id
    WHERE u.id = $1
    LIMIT 1
    `,
    [userId]
  );
  const user = userRows[0];
  if (!user) {
    throw new PersonalRoomError("Account not found.", 404);
  }
  if (user.is_guest) {
    throw new PersonalRoomError(
      "Create a free account to open and customize your own Personal Room!",
      403
    );
  }

  const existing = await getPersonalRoomByUserId(userId, userId);
  if (existing) return existing;

  const baseOwnerName = (user.display_name || "Cozy Host").trim();
  const defaultName = `${baseOwnerName.slice(0, 32)}'s Café`;
  const configJson = JSON.stringify(DEFAULT_PERSONAL_ROOM_CONFIG);

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidateCode = generatePersonalRoomCode(6);
    try {
      await executeRawQuery(
        `
        INSERT INTO personal_rooms (user_id, room_code, name, access_mode, config_json, visits_count, created_at, updated_at)
        VALUES ($1, $2, $3, 'open', $4::jsonb, 0, NOW(), NOW())
        ON CONFLICT (user_id) DO NOTHING
        `,
        [userId, candidateCode, defaultName, configJson]
      );
      const created = await getPersonalRoomByUserId(userId, userId);
      if (created) return created;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      // 23505 unique_violation on room_code -> retry with a fresh code
      if (code === "23505") {
        const raced = await getPersonalRoomByUserId(userId, userId);
        if (raced) return raced;
        continue;
      }
      throw err;
    }
  }

  throw new PersonalRoomError("Could not allocate a unique room code. Please try again.", 500);
}

export async function getPersonalRoomByCode(
  code: string,
  viewerUserId?: string | null
): Promise<PersonalRoomDTO | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized.length > 16) return null;

  const rows = await executeRawQuery<RawPersonalRoomRow>(
    `
    SELECT
      pr.user_id,
      pr.room_code,
      pr.name,
      pr.access_mode,
      pr.config_json,
      pr.visits_count,
      pr.created_at,
      pr.updated_at,
      COALESCE(pp.display_name, 'Café Host') AS owner_display_name
    FROM personal_rooms pr
    LEFT JOIN player_profiles pp ON pp.user_id = pr.user_id
    WHERE pr.room_code = $1
    LIMIT 1
    `,
    [normalized]
  );

  if (!rows[0]) return null;
  return hydratePersonalRoomDTO(rows[0], viewerUserId);
}

function assertOwnedRoomDecorSlot(
  itemId: string,
  expectedCategory: "room_theme" | "room_floor" | "room_rug" | "room_lighting" | "room_decor",
  ownedIds: Set<string>
): void {
  const item = getCosmeticById(itemId);
  if (!item) {
    throw new PersonalRoomError(`Unknown room decor item: ${itemId}.`, 400);
  }
  if (item.category !== expectedCategory) {
    throw new PersonalRoomError(
      `${item.name} does not belong in the ${expectedCategory.replace("room_", "")} slot.`,
      400
    );
  }
  if (!item.isStarter && !isStarterCosmetic(item.id) && !ownedIds.has(item.id)) {
    throw new PersonalRoomError(
      `You do not own "${item.name}". Unlock it in the Café Boutique first!`,
      403
    );
  }
}

export async function updatePersonalRoom(
  userId: string,
  rawPatch: PersonalRoomUpdatePayload
): Promise<PersonalRoomDTO> {
  const parsed = PersonalRoomUpdatePayloadSchema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new PersonalRoomError(
      parsed.error.issues[0]?.message || "Invalid Personal Room update payload.",
      400
    );
  }

  const current = await getOrCreatePersonalRoom(userId);
  const patch = parsed.data;

  let nextName = current.name;
  if (patch.name !== undefined) {
    const check = validateSafeText(patch.name, "Room name");
    if (!check.ok) {
      throw new PersonalRoomError(
        check.reason || "Please choose a family-friendly Personal Room name.",
        400
      );
    }
    const cleaned = check.cleaned.trim().slice(0, 40);
    if (cleaned.length < 2) {
      throw new PersonalRoomError("Room name must be at least 2 characters.", 400);
    }
    nextName = cleaned;
  }

  const nextAccessMode: PersonalRoomAccessMode = patch.accessMode ?? current.accessMode;

  let nextConfig: PersonalRoomConfig = { ...current.config };
  if (patch.config) {
    const merged: PersonalRoomConfig = {
      theme: patch.config.theme ?? current.config.theme,
      floor: patch.config.floor ?? current.config.floor,
      rug: patch.config.rug ?? current.config.rug,
      lighting: patch.config.lighting ?? current.config.lighting,
      decor: patch.config.decor ?? current.config.decor,
      ...(patch.config.decorExtras !== undefined
        ? { decorExtras: Array.from(new Set(patch.config.decorExtras)).slice(0, 3) }
        : current.config.decorExtras
          ? { decorExtras: current.config.decorExtras }
          : {}),
    };

    const ownedIds = await getUserOwnedCosmeticIds(userId);
    assertOwnedRoomDecorSlot(merged.theme, "room_theme", ownedIds);
    assertOwnedRoomDecorSlot(merged.floor, "room_floor", ownedIds);
    assertOwnedRoomDecorSlot(merged.rug, "room_rug", ownedIds);
    assertOwnedRoomDecorSlot(merged.lighting, "room_lighting", ownedIds);
    assertOwnedRoomDecorSlot(merged.decor, "room_decor", ownedIds);
    if (merged.decorExtras) {
      for (const extraId of merged.decorExtras) {
        assertOwnedRoomDecorSlot(extraId, "room_decor", ownedIds);
      }
    }
    nextConfig = merged;
  }

  await executeRawQuery(
    `
    UPDATE personal_rooms
    SET
      name = $1,
      access_mode = $2,
      config_json = $3::jsonb,
      updated_at = NOW()
    WHERE user_id = $4
    `,
    [nextName, nextAccessMode, JSON.stringify(nextConfig), userId]
  );

  const updated = await getPersonalRoomByUserId(userId, userId);
  if (!updated) {
    throw new PersonalRoomError("Failed to reload updated Personal Room.", 500);
  }
  return updated;
}

export async function incrementPersonalRoomVisits(roomCode: string): Promise<void> {
  const normalized = roomCode.trim().toUpperCase();
  if (!normalized) return;
  await executeRawQuery(
    `UPDATE personal_rooms SET visits_count = visits_count + 1 WHERE room_code = $1`,
    [normalized]
  );
}
