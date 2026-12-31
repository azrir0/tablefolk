import crypto from "node:crypto";
import { promisify } from "node:util";
import { SignJWT, createRemoteJWKSet, jwtVerify } from "jose";
import {
  avatarConfigs,
  eq,
  executeRawQuery,
  gamePlayers,
  getDb,
  passwordResetTokens,
  playerProfiles,
  users,
} from "@tablefolk/db";
import {
  DEFAULT_AVATAR_CONFIG,
  generateRandomAvatarConfig,
  getCosmeticById,
  validateDisplayName,
  validateSafeText,
  type AuthProvidersDTO,
  type AvatarConfig,
  type AvatarCosmeticSlot,
  type UserProfileDTO,
} from "@tablefolk/shared";
import { sanitizeAvatarConfigForUser } from "./economy.js";
import {
  getPublicWebOrigin,
  isEmailDeliveryConfigured,
  sendPasswordResetEmail,
} from "./mailer.js";
import {
  clearActiveGameForUser,
  clearUserCafePresence,
} from "./roomRegistry.js";

const scryptAsync = promisify(crypto.scrypt);

const DEV_FALLBACK_SECRET = "tablefolk-local-dev-jwt-secret-change-me";
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const TOKEN_VERSION_CACHE_TTL_MS = 15_000;
const TOKEN_VERSION_CACHE_MAX_SIZE = 10_000;
// Pre-shaped scrypt hash used for constant-time dummy verification on login misses
const DUMMY_PASSWORD_HASH =
  "00112233445566778899aabbccddeeff:" + "00".repeat(64);

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs")
);

const tokenVersionCache = new Map<
  string,
  { version: number; cachedAt: number }
>();

const AVATAR_COSMETIC_SLOTS: readonly AvatarCosmeticSlot[] = [
  "hat",
  "aura",
  "frame",
  "title",
];

/**
 * Strips non-starter cosmetic slots when creating a brand-new guest or registered user
 * so clients cannot bootstrap an account with unowned paid/exclusive cosmetics.
 */
function sanitizeNewUserAvatarConfig(avatarConfig: AvatarConfig): AvatarConfig {
  const sanitized: AvatarConfig = { ...avatarConfig };
  for (const slot of AVATAR_COSMETIC_SLOTS) {
    const itemId = sanitized[slot];
    if (!itemId) {
      delete sanitized[slot];
      continue;
    }
    const item = getCosmeticById(itemId);
    if (!item || item.category !== slot || !item.isStarter) {
      delete sanitized[slot];
    }
  }
  return sanitized;
}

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

export function getGoogleClientId(): string | null {
  return process.env.GOOGLE_CLIENT_ID?.trim() || null;
}

export function getAuthProvidersConfig(): AuthProvidersDTO {
  const googleClientId = getGoogleClientId();
  return {
    google: {
      enabled: Boolean(googleClientId),
      clientId: googleClientId,
    },
    passwordReset: {
      emailDeliveryEnabled: isEmailDeliveryConfigured(),
    },
  };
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
  ver?: number;
  isTvDisplay?: boolean;
  tvRoomId?: string;
}

export async function signAuthToken(payload: AuthTokenPayload): Promise<string> {
  return new SignJWT({
    isGuest: payload.isGuest,
    displayName: payload.displayName,
    ver: payload.ver ?? 1,
    ...(payload.isTvDisplay ? { isTvDisplay: true } : {}),
    ...(payload.tvRoomId ? { tvRoomId: payload.tvRoomId } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(payload.isTvDisplay ? "12h" : "7d")
    .sign(getJwtSecretBytes());
}

/**
 * Mints a read-only Big Screen / TV Display spectator JWT.
 * Uses a `tv_*` subject that is never enrolled as a seated player in any
 * game room, guaranteeing zero private hand / secret role leakage across all 13 games.
 */
export async function signTvDisplayToken(
  tvRoomId?: string
): Promise<{ token: string; tvUserId: string }> {
  const tvUserId = `tv_${crypto.randomBytes(6).toString("hex")}`;
  const token = await signAuthToken({
    sub: tvUserId,
    isGuest: true,
    displayName: "Living Room TV",
    isTvDisplay: true,
    tvRoomId,
  });
  return { token, tvUserId };
}

async function getActiveTokenVersion(userId: string): Promise<number | null> {
  const cached = tokenVersionCache.get(userId);
  if (cached && Date.now() - cached.cachedAt < TOKEN_VERSION_CACHE_TTL_MS) {
    return cached.version;
  }
  const db = await getDb();
  const [row] = await db
    .select({ tokenVersion: users.tokenVersion })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) {
    tokenVersionCache.delete(userId);
    return null;
  }
  const version = row.tokenVersion ?? 1;
  setCachedTokenVersion(userId, version);
  return version;
}

function setCachedTokenVersion(userId: string, version: number): void {
  const now = Date.now();
  if (!tokenVersionCache.has(userId) && tokenVersionCache.size >= TOKEN_VERSION_CACHE_MAX_SIZE) {
    for (const [key, entry] of tokenVersionCache.entries()) {
      if (now - entry.cachedAt >= TOKEN_VERSION_CACHE_TTL_MS) {
        tokenVersionCache.delete(key);
      }
    }
    while (tokenVersionCache.size >= TOKEN_VERSION_CACHE_MAX_SIZE) {
      const oldestKey = tokenVersionCache.keys().next().value;
      if (oldestKey === undefined) break;
      tokenVersionCache.delete(oldestKey);
    }
  }
  tokenVersionCache.set(userId, { version, cachedAt: now });
}

function evictCachedTokenVersion(userId: string): void {
  tokenVersionCache.delete(userId);
}

export async function verifyAuthToken(token: string): Promise<AuthTokenPayload> {
  const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
    algorithms: ["HS256"],
  });
  const sub = payload.sub;
  if (!sub) {
    throw new Error("Token missing subject");
  }
  if (Boolean(payload.isTvDisplay) && sub.startsWith("tv_")) {
    return {
      sub,
      isGuest: true,
      displayName: "Living Room TV",
      isTvDisplay: true,
      tvRoomId: typeof payload.tvRoomId === "string" ? payload.tvRoomId : undefined,
    };
  }
  const tokenVer = typeof payload.ver === "number" ? payload.ver : 1;
  const activeVersion = await getActiveTokenVersion(sub);
  if (activeVersion === null) {
    throw new Error("Account no longer exists");
  }
  if (activeVersion !== tokenVer) {
    throw new Error("Session has been revoked");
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
    ver: tokenVer,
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

function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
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
    hasPassword: Boolean(userRow.passwordHash),
    hasGoogle: Boolean(userRow.googleSub),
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
  const finalAvatar = avatarConfig
    ? sanitizeNewUserAvatarConfig(avatarConfig)
    : generateRandomAvatarConfig();
  const createdAt = new Date();

  await db.insert(users).values({
    id: userId,
    isGuest: true,
    tokenVersion: 1,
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

  setCachedTokenVersion(userId, 1);

  const token = await signAuthToken({
    sub: userId,
    isGuest: true,
    displayName: cleanName,
    ver: 1,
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
      hasPassword: false,
      hasGoogle: false,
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
  const finalAvatar = avatarConfig
    ? sanitizeNewUserAvatarConfig(avatarConfig)
    : generateRandomAvatarConfig();
  const createdAt = new Date();

  await db.insert(users).values({
    id: userId,
    email: normalizedEmail,
    passwordHash,
    isGuest: false,
    tokenVersion: 1,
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

  setCachedTokenVersion(userId, 1);

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: cleanName,
    ver: 1,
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
      hasPassword: true,
      hasGoogle: false,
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
  if (!userRow) {
    // Perform dummy scrypt check to prevent timing-based account email enumeration
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    throw new AuthValidationError("Invalid email or password.", 401);
  }
  if (!userRow.passwordHash) {
    if (userRow.googleSub) {
      throw new AuthValidationError(
        "This account signs in with Google. Use 'Continue with Google' or reset your password to add one.",
        401
      );
    }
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

  const version = userRow.tokenVersion ?? 1;
  setCachedTokenVersion(userRow.id, version);

  const token = await signAuthToken({
    sub: userRow.id,
    isGuest: false,
    displayName: profile.displayName,
    ver: version,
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

  const [currentUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!currentUser) {
    throw new AuthValidationError("User not found.", 404);
  }
  if (!currentUser.isGuest) {
    throw new AuthValidationError("This account is already registered.", 400);
  }

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (existing.length > 0 && existing[0]!.id !== userId) {
    throw new AuthValidationError("That email is already registered.", 400);
  }

  const passwordHash = await hashPassword(password);
  const nextVersion = (currentUser.tokenVersion ?? 1) + 1;
  await db
    .update(users)
    .set({
      email: normalizedEmail,
      passwordHash,
      isGuest: false,
      tokenVersion: nextVersion,
    })
    .where(eq(users.id, userId));

  setCachedTokenVersion(userId, nextVersion);

  const profile = await getUserProfile(userId);
  if (!profile) throw new AuthValidationError("User not found.", 404);

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: profile.displayName,
    ver: nextVersion,
  });

  return { token, profile };
}

// --- Password Reset, Password Change, Session Revocation & Account Deletion ---

export async function requestPasswordReset(email: string): Promise<{
  ok: true;
  delivered: boolean;
  emailDeliveryEnabled: boolean;
  devResetUrl?: string;
}> {
  const normalizedEmail = email.trim().toLowerCase();
  const emailDeliveryEnabled = isEmailDeliveryConfigured();
  const db = await getDb();

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  // Never reveal whether an email exists (anti-enumeration)
  if (!userRow || userRow.isGuest) {
    return { ok: true, delivered: false, emailDeliveryEnabled };
  }

  const [profileRow] = await db
    .select({ displayName: playerProfiles.displayName })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userRow.id))
    .limit(1);

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  // Invalidate any previous unused reset tokens for this user
  await db
    .delete(passwordResetTokens)
    .where(eq(passwordResetTokens.userId, userRow.id));

  await db.insert(passwordResetTokens).values({
    id: `prt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
    userId: userRow.id,
    tokenHash,
    expiresAt,
  });

  const resetUrl = `${getPublicWebOrigin()}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const delivery = await sendPasswordResetEmail({
    to: normalizedEmail,
    displayName: profileRow?.displayName ?? "Café Regular",
    resetUrl,
  });

  return {
    ok: true,
    delivered: delivery.delivered,
    emailDeliveryEnabled,
    ...(process.env.NODE_ENV !== "production" ? { devResetUrl: resetUrl } : {}),
  };
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  if (!rawToken || rawToken.trim().length < 16) {
    throw new AuthValidationError("This password reset link is invalid or expired.", 400);
  }
  if (newPassword.length < 6 || newPassword.length > 100) {
    throw new AuthValidationError("Password must be between 6 and 100 characters.", 400);
  }

  const db = await getDb();
  const tokenHash = hashResetToken(rawToken.trim());

  // Atomically claim the reset token first to prevent concurrent replay/TOCTOU races
  const claimedRows = await executeRawQuery<{
    id: string;
    user_id: string;
    expires_at: Date | string;
  }>(
    `
    UPDATE password_reset_tokens
    SET used_at = NOW()
    WHERE token_hash = $1 AND used_at IS NULL
    RETURNING id, user_id, expires_at
    `,
    [tokenHash]
  );

  const tokenRow = claimedRows[0];
  if (!tokenRow) {
    throw new AuthValidationError("This password reset link is invalid or already used.", 400);
  }

  const expiresAtMs = new Date(tokenRow.expires_at).getTime();
  if (Number.isNaN(expiresAtMs) || expiresAtMs < Date.now()) {
    throw new AuthValidationError(
      "This password reset link has expired. Please request a new one.",
      400
    );
  }

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, tokenRow.user_id))
    .limit(1);
  if (!userRow) {
    throw new AuthValidationError("Account not found.", 404);
  }

  const passwordHash = await hashPassword(newPassword);
  const nextVersion = (userRow.tokenVersion ?? 1) + 1;

  await db
    .update(users)
    .set({
      passwordHash,
      isGuest: false,
      tokenVersion: nextVersion,
    })
    .where(eq(users.id, userRow.id));

  setCachedTokenVersion(userRow.id, nextVersion);

  const profile = await getUserProfile(userRow.id);
  if (!profile) {
    throw new AuthValidationError("Profile not found.", 404);
  }

  const token = await signAuthToken({
    sub: userRow.id,
    isGuest: false,
    displayName: profile.displayName,
    ver: nextVersion,
  });

  return { token, profile };
}

export async function changeAccountPassword(
  userId: string,
  newPassword: string,
  currentPassword?: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  if (newPassword.length < 6 || newPassword.length > 100) {
    throw new AuthValidationError("New password must be between 6 and 100 characters.", 400);
  }

  const db = await getDb();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) {
    throw new AuthValidationError("Account not found.", 404);
  }
  if (userRow.isGuest) {
    throw new AuthValidationError(
      "Guest accounts do not have passwords. Save your account first.",
      403
    );
  }

  if (userRow.passwordHash) {
    if (!currentPassword) {
      throw new AuthValidationError("Please enter your current password.", 400);
    }
    const ok = await verifyPassword(currentPassword, userRow.passwordHash);
    if (!ok) {
      throw new AuthValidationError("Current password is incorrect.", 401);
    }
  }

  const passwordHash = await hashPassword(newPassword);
  const nextVersion = (userRow.tokenVersion ?? 1) + 1;

  await db
    .update(users)
    .set({ passwordHash, tokenVersion: nextVersion })
    .where(eq(users.id, userId));

  setCachedTokenVersion(userId, nextVersion);

  const profile = await getUserProfile(userId);
  if (!profile) {
    throw new AuthValidationError("Profile not found.", 404);
  }

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: profile.displayName,
    ver: nextVersion,
  });

  return { token, profile };
}

export async function revokeAllSessions(
  userId: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const db = await getDb();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) {
    throw new AuthValidationError("Account not found.", 404);
  }

  const nextVersion = (userRow.tokenVersion ?? 1) + 1;
  await db
    .update(users)
    .set({ tokenVersion: nextVersion })
    .where(eq(users.id, userId));

  setCachedTokenVersion(userId, nextVersion);

  const profile = await getUserProfile(userId);
  if (!profile) {
    throw new AuthValidationError("Profile not found.", 404);
  }

  const token = await signAuthToken({
    sub: userId,
    isGuest: userRow.isGuest,
    displayName: profile.displayName,
    ver: nextVersion,
  });

  return { token, profile };
}

export async function deleteUserAccount(
  userId: string,
  confirmText: string,
  password?: string
): Promise<void> {
  if (confirmText.trim().toUpperCase() !== "DELETE") {
    throw new AuthValidationError('Please type "DELETE" to confirm account deletion.', 400);
  }

  const db = await getDb();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) {
    throw new AuthValidationError("Account not found.", 404);
  }

  if (!userRow.isGuest && userRow.passwordHash) {
    if (!password) {
      throw new AuthValidationError("Please enter your password to delete your account.", 400);
    }
    const ok = await verifyPassword(password, userRow.passwordHash);
    if (!ok) {
      throw new AuthValidationError("Password is incorrect.", 401);
    }
  }

  // Anonymize historical match entries so past matches stay intact without personal identity
  const anonymizedUserId = `deleted_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await db
    .update(gamePlayers)
    .set({ userId: anonymizedUserId, displayName: "Deleted Player" })
    .where(eq(gamePlayers.userId, userId));

  // Clear live presence before removing user record
  clearUserCafePresence(userId);
  clearActiveGameForUser(userId);
  evictCachedTokenVersion(userId);

  // Cascades to player_profiles, avatar_configs, private_cafes, friendships, password_reset_tokens
  await db.delete(users).where(eq(users.id, userId));
}

// --- Google OAuth (Google Identity Services ID Token Verification via JWKS) ---

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string;
}

type GoogleTokenVerifier = (
  credential: string,
  clientId: string
) => Promise<VerifiedGoogleIdentity>;

async function defaultVerifyGoogleIdToken(
  credential: string,
  clientId: string
): Promise<VerifiedGoogleIdentity> {
  try {
    const { payload } = await jwtVerify(credential, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
    });
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const email =
      typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    const emailVerified = Boolean(payload.email_verified);
    const name =
      typeof payload.name === "string" && payload.name.trim()
        ? payload.name.trim()
        : typeof payload.given_name === "string" && payload.given_name.trim()
          ? payload.given_name.trim()
          : email.split("@")[0] || "Café Player";

    if (!sub || !email || !emailVerified) {
      throw new AuthValidationError(
        "Your Google account must have a verified email address.",
        401
      );
    }
    return { sub, email, name };
  } catch (err) {
    if (err instanceof AuthValidationError) throw err;
    throw new AuthValidationError(
      "Could not verify Google sign-in token. Please try again.",
      401
    );
  }
}

let activeGoogleTokenVerifier: GoogleTokenVerifier = defaultVerifyGoogleIdToken;

/** Test-only hook allowing unit/integration tests to verify Google auth without live network calls. */
export function setGoogleTokenVerifierForTests(verifier: GoogleTokenVerifier | null): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("setGoogleTokenVerifierForTests cannot be used in production.");
  }
  activeGoogleTokenVerifier = verifier ?? defaultVerifyGoogleIdToken;
}

function sanitizeGoogleDisplayName(rawName: string): string {
  const collapsed = rawName.replace(/\s+/g, " ").trim().slice(0, 24);
  if (collapsed.length >= 2) {
    const check = validateDisplayName(collapsed);
    if (check.ok) return check.cleaned.slice(0, 24);
  }
  const firstWord = collapsed.split(" ")[0] || "";
  if (firstWord.length >= 2) {
    const check = validateDisplayName(firstWord);
    if (check.ok) return check.cleaned.slice(0, 24);
  }
  const suffix = crypto.randomInt(100, 999);
  return `Cafe Regular ${suffix}`;
}

export async function signInWithGoogle(
  credential: string,
  avatarConfig?: AvatarConfig
): Promise<{ token: string; profile: UserProfileDTO; isNewUser: boolean }> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new AuthValidationError(
      "Google Sign-In is not configured on this server yet.",
      503
    );
  }

  const googleUser = await activeGoogleTokenVerifier(credential, clientId);
  const db = await getDb();

  // 1. Existing account linked to this Google sub
  const [byGoogle] = await db
    .select()
    .from(users)
    .where(eq(users.googleSub, googleUser.sub))
    .limit(1);

  if (byGoogle) {
    const profile = await getUserProfile(byGoogle.id);
    if (!profile) throw new AuthValidationError("Profile not found.", 404);
    const version = byGoogle.tokenVersion ?? 1;
    setCachedTokenVersion(byGoogle.id, version);
    const token = await signAuthToken({
      sub: byGoogle.id,
      isGuest: false,
      displayName: profile.displayName,
      ver: version,
    });
    return { token, profile, isNewUser: false };
  }

  // 2. Existing registered account with matching verified email -> link Google cleanly
  const [byEmail] = await db
    .select()
    .from(users)
    .where(eq(users.email, googleUser.email))
    .limit(1);

  if (byEmail) {
    await db
      .update(users)
      .set({ googleSub: googleUser.sub, isGuest: false })
      .where(eq(users.id, byEmail.id));
    const profile = await getUserProfile(byEmail.id);
    if (!profile) throw new AuthValidationError("Profile not found.", 404);
    const version = byEmail.tokenVersion ?? 1;
    setCachedTokenVersion(byEmail.id, version);
    const token = await signAuthToken({
      sub: byEmail.id,
      isGuest: false,
      displayName: profile.displayName,
      ver: version,
    });
    return { token, profile, isNewUser: false };
  }

  // 3. Brand-new Google registration
  const userId = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const cleanName = sanitizeGoogleDisplayName(googleUser.name);
  const finalAvatar = avatarConfig
    ? sanitizeNewUserAvatarConfig(avatarConfig)
    : generateRandomAvatarConfig();
  const createdAt = new Date();

  await db.insert(users).values({
    id: userId,
    email: googleUser.email,
    googleSub: googleUser.sub,
    passwordHash: null,
    isGuest: false,
    tokenVersion: 1,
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

  setCachedTokenVersion(userId, 1);

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: cleanName,
    ver: 1,
  });

  return {
    token,
    profile: {
      userId,
      displayName: cleanName,
      email: googleUser.email,
      isGuest: false,
      avatarConfig: finalAvatar,
      bio: "",
      createdAt: createdAt.toISOString(),
      hasPassword: false,
      hasGoogle: true,
    },
    isNewUser: true,
  };
}

export async function upgradeGuestWithGoogle(
  userId: string,
  credential: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new AuthValidationError(
      "Google Sign-In is not configured on this server yet.",
      503
    );
  }

  const db = await getDb();
  const [currentUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!currentUser) {
    throw new AuthValidationError("User not found.", 404);
  }
  if (!currentUser.isGuest) {
    throw new AuthValidationError("This account is already registered.", 400);
  }

  const googleUser = await activeGoogleTokenVerifier(credential, clientId);

  const [existingBySub] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.googleSub, googleUser.sub))
    .limit(1);
  if (existingBySub && existingBySub.id !== userId) {
    throw new AuthValidationError(
      "That Google account is already linked to another TableFolk profile. Sign in with Google instead.",
      409
    );
  }

  const [existingByEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, googleUser.email))
    .limit(1);
  if (existingByEmail && existingByEmail.id !== userId) {
    throw new AuthValidationError(
      "That email is already registered on TableFolk. Sign in instead.",
      409
    );
  }

  const nextVersion = (currentUser.tokenVersion ?? 1) + 1;
  await db
    .update(users)
    .set({
      email: googleUser.email,
      googleSub: googleUser.sub,
      isGuest: false,
      tokenVersion: nextVersion,
    })
    .where(eq(users.id, userId));

  setCachedTokenVersion(userId, nextVersion);

  const profile = await getUserProfile(userId);
  if (!profile) throw new AuthValidationError("User not found.", 404);

  const token = await signAuthToken({
    sub: userId,
    isGuest: false,
    displayName: profile.displayName,
    ver: nextVersion,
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
    const safeAvatarConfig = await sanitizeAvatarConfigForUser(userId, updates.avatarConfig);
    const existing = await db
      .select()
      .from(avatarConfigs)
      .where(eq(avatarConfigs.userId, userId))
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(avatarConfigs)
        .set({ configJson: safeAvatarConfig, updatedAt: new Date() })
        .where(eq(avatarConfigs.id, existing[0]!.id));
    } else {
      await db.insert(avatarConfigs).values({
        id: `av_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
        userId,
        configJson: safeAvatarConfig,
        isActive: true,
      });
    }
  }

  const profile = await getUserProfile(userId);
  if (!profile) throw new AuthValidationError("Profile not found.", 404);
  return profile;
}
