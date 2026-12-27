import crypto from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, jwtVerify } from "jose";
import {
  avatarConfigs,
  eq,
  getDb,
  playerProfiles,
  users,
} from "@tablefolk/db";
import {
  DEFAULT_AVATAR_CONFIG,
  generateRandomAvatarConfig,
  validateDisplayName,
  validateSafeText,
  type AvatarConfig,
  type UserProfileDTO,
} from "@tablefolk/shared";

const scryptAsync = promisify(crypto.scrypt);

const DEV_FALLBACK_SECRET = "tablefolk-local-dev-jwt-secret-change-me";

export class AuthValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AuthValidationError";
    this.status = status;
  }
}

export function assertProductionAuthConfig(): void {
  const configured =
    process.env.SUPABASE_JWT_SECRET?.trim() ||
    process.env.TABLEFOLK_JWT_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!configured || configured === DEV_FALLBACK_SECRET || configured.length < 24) {
      throw new Error(
        "[TableFolk Security] In production, you must set TABLEFOLK_JWT_SECRET (or SUPABASE_JWT_SECRET) to a strong random string (24+ chars)."
      );
    }
  }
}

function getJwtSecretBytes(): Uint8Array {
  const secret =
    process.env.SUPABASE_JWT_SECRET?.trim() ||
    process.env.TABLEFOLK_JWT_SECRET?.trim() ||
    DEV_FALLBACK_SECRET;
  return new TextEncoder().encode(secret);
}

export interface AuthTokenPayload {
  sub: string;
  isGuest: boolean;
  displayName: string;
}

export async function signAuthToken(payload: AuthTokenPayload): Promise<string> {
  return new SignJWT({
    isGuest: payload.isGuest,
    displayName: payload.displayName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecretBytes());
}

export async function verifyAuthToken(token: string): Promise<AuthTokenPayload> {
  const { payload } = await jwtVerify(token, getJwtSecretBytes());
  const sub = payload.sub;
  if (!sub) {
    throw new Error("Token missing subject");
  }
  return {
    sub,
    isGuest: Boolean(payload.isGuest),
    displayName:
      typeof payload.displayName === "string"
        ? payload.displayName
        : typeof payload.email === "string"
          ? payload.email.split("@")[0]!
          : "Explorer",
  };
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  const keyBuf = Buffer.from(keyHex, "hex");
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function toIsoDate(value: Date | string | null | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.length > 0) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

export async function getUserProfile(userId: string): Promise<UserProfileDTO | null> {
  const db = await getDb();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) return null;

  const [profileRow] = await db
    .select()
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1);

  const [avatarRow] = await db
    .select()
    .from(avatarConfigs)
    .where(eq(avatarConfigs.userId, userId))
    .limit(1);

  return {
    userId: userRow.id,
    displayName: profileRow?.displayName ?? "Explorer",
    email: userRow.email ?? null,
    isGuest: userRow.isGuest,
    avatarConfig: avatarRow?.configJson ?? DEFAULT_AVATAR_CONFIG,
    bio: profileRow?.bio ?? "",
    createdAt: toIsoDate(userRow.createdAt),
  };
}

export async function createGuestAccount(
  displayName: string,
  avatarConfig?: AvatarConfig
): Promise<{ token: string; profile: UserProfileDTO }> {
  const nameCheck = validateDisplayName(displayName);
  if (!nameCheck.ok) {
    throw new AuthValidationError(
      nameCheck.reason || "Please choose a family-friendly nickname.",
      400
    );
  }

  const db = await getDb();
  const userId = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const cleanName = nameCheck.cleaned.slice(0, 24) || "Cozy Guest";
  const finalAvatar = avatarConfig ?? generateRandomAvatarConfig();
  const createdAt = new Date();

  await db.insert(users).values({
    id: userId,
    isGuest: true,
    createdAt,
  });

  await db.insert(playerProfiles).values({
    userId,
    displayName: cleanName,
    bio: "",
  });

  await db.insert(avatarConfigs).values({
    id: `av_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    userId,
    configJson: finalAvatar,
    isActive: true,
  });

  const token = await signAuthToken({
    sub: userId,
    isGuest: true,
    displayName: cleanName,
  });

  return {
    token,
    profile: {
      userId,
      displayName: cleanName,
      email: null,
      isGuest: true,
      avatarConfig: finalAvatar,
      bio: "",
      createdAt: createdAt.toISOString(),
    },
  };
}

export async function registerAccount(
  email: string,
  password: string,
  displayName: string,
  avatarConfig?: AvatarConfig
): Promise<{ token: string; profile: UserProfileDTO }> {
  const nameCheck = validateDisplayName(displayName);
  if (!nameCheck.ok) {
    throw new AuthValidationError(
      nameCheck.reason || "Please choose a family-friendly nickname.",
      400
    );
  }

  const db = await getDb();
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (existing.length > 0) {
    throw new AuthValidationError("An account with this email already exists.", 400);
  }

  const userId = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const cleanName = nameCheck.cleaned.slice(0, 24) || normalizedEmail.split("@")[0]!;
  const passwordHash = await hashPassword(password);
  const finalAvatar = avatarConfig ?? generateRandomAvatarConfig();
  const createdAt = new Date();

  await db.insert(users).values({
    id: userId,
    email: normalizedEmail,
    passwordHash,
    isGuest: false,
    createdAt,
  });

  await db.insert(playerProfiles).values({
    userId,
    displayName: cleanName,
    bio: "",
  });

  await db.insert(avatarConfigs).values({
    id: `av_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    userId,
    configJson: finalAvatar,
    isActive: true,
  });

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: cleanName,
  });

  return {
    token,
    profile: {
      userId,
      displayName: cleanName,
      email: normalizedEmail,
      isGuest: false,
      avatarConfig: finalAvatar,
      bio: "",
      createdAt: createdAt.toISOString(),
    },
  };
}

export async function loginAccount(
  email: string,
  password: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const db = await getDb();
  const normalizedEmail = email.trim().toLowerCase();

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (!userRow || !userRow.passwordHash) {
    throw new AuthValidationError("Invalid email or password.", 401);
  }

  const ok = await verifyPassword(password, userRow.passwordHash);
  if (!ok) {
    throw new AuthValidationError("Invalid email or password.", 401);
  }

  const profile = await getUserProfile(userRow.id);
  if (!profile) {
    throw new AuthValidationError("Profile not found.", 404);
  }

  const token = await signAuthToken({
    sub: userRow.id,
    isGuest: false,
    displayName: profile.displayName,
  });

  return { token, profile };
}

export async function upgradeGuestToAccount(
  userId: string,
  email: string,
  password: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const db = await getDb();
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (existing.length > 0) {
    throw new AuthValidationError("That email is already registered.", 400);
  }

  const passwordHash = await hashPassword(password);
  await db
    .update(users)
    .set({ email: normalizedEmail, passwordHash, isGuest: false })
    .where(eq(users.id, userId));

  const profile = await getUserProfile(userId);
  if (!profile) throw new AuthValidationError("User not found.", 404);

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: profile.displayName,
  });

  return { token, profile };
}

export async function updateUserProfileAndAvatar(
  userId: string,
  updates: { displayName?: string; bio?: string; avatarConfig?: AvatarConfig }
): Promise<UserProfileDTO> {
  const profileSet: { displayName?: string; bio?: string; updatedAt?: Date } = {};

  if (updates.displayName !== undefined) {
    const nameCheck = validateDisplayName(updates.displayName);
    if (!nameCheck.ok) {
      throw new AuthValidationError(
        nameCheck.reason || "Please choose a family-friendly display name.",
        400
      );
    }
    profileSet.displayName = nameCheck.cleaned.slice(0, 24);
  }

  if (updates.bio !== undefined) {
    const trimmedBio = updates.bio.trim();
    if (trimmedBio.length > 180) {
      throw new AuthValidationError("Bio must be 180 characters or fewer.", 400);
    }
    if (trimmedBio.length > 0) {
      const bioCheck = validateSafeText(trimmedBio, "Bio");
      if (!bioCheck.ok) {
        throw new AuthValidationError(
          bioCheck.reason || "Please keep your bio family-friendly.",
          400
        );
      }
      profileSet.bio = bioCheck.cleaned.slice(0, 180);
    } else {
      profileSet.bio = "";
    }
  }

  const db = await getDb();
  if (profileSet.displayName !== undefined || profileSet.bio !== undefined) {
    profileSet.updatedAt = new Date();
    await db
      .update(playerProfiles)
      .set(profileSet)
      .where(eq(playerProfiles.userId, userId));
  }

  if (updates.avatarConfig) {
    const existing = await db
      .select()
      .from(avatarConfigs)
      .where(eq(avatarConfigs.userId, userId))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(avatarConfigs)
        .set({ configJson: updates.avatarConfig, updatedAt: new Date() })
        .where(eq(avatarConfigs.id, existing[0]!.id));
    } else {
      await db.insert(avatarConfigs).values({
        id: `av_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
        userId,
        configJson: updates.avatarConfig,
        isActive: true,
      });
    }
  }

  const profile = await getUserProfile(userId);
  if (!profile) throw new AuthValidationError("Profile not found.", 404);
  return profile;
}
