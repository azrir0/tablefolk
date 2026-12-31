import type {
  AdminAuditLogDTO,
  AdminCreatePromoPayload,
  AdminGiftPayload,
  AdminUserInspectDTO,
  AdminUserSummaryDTO,
  AuthProvidersDTO,
  AvatarConfig,
  AvatarCosmeticSlot,
  BeanLedgerEntryDTO,
  CafeInstanceSummaryDTO,
  CafeQueueStatusDTO,
  CosmeticItemDTO,
  EconomySummaryDTO,
  EquippedCosmeticsDTO,
  FriendItemDTO,
  FriendsOverviewDTO,
  GameCatalogueItemDTO,
  GameTutorialDTO,
  GiftDTO,
  LeaderboardResponseDTO,
  PersonalRoomDTO,
  PersonalRoomUpdatePayload,
  PlayerAchievementsSummaryDTO,
  PlayerProfileStatsDTO,
  PlayerSearchResultDTO,
  PromoCodeDTO,
  TvSessionDTO,
  UserProfileDTO,
  WalletDTO,
} from "@tablefolk/shared";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:2567"
)
  .trim()
  .replace(/\/+$/, "");

export const WS_BASE_URL = (
  process.env.NEXT_PUBLIC_WS_URL || API_BASE_URL.replace(/^http/, "ws")
)
  .trim()
  .replace(/\/+$/, "");

const TOKEN_KEY = "tablefolk_auth_token";
const TV_TOKEN_KEY = "tablefolk_tv_display_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  // Isolate Big-Screen TV tabs from localStorage player sessions so casting on the
  // same laptop/browser can NEVER leak a seated player's private hand onto the TV.
  if (window.location.pathname.startsWith("/tv")) {
    return window.sessionStorage.getItem(TV_TOKEN_KEY);
  }
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setTvDisplayToken(token: string): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(TV_TOKEN_KEY, token);
}

export function clearTvDisplayToken(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(TV_TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let warmUpPromise: Promise<void> | null = null;

/**
 * Fire-and-forget pre-warm ping on page mount so Render's free tier
 * starts waking up while the visitor types their nickname or credentials.
 */
export function warmUpGameServer(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!warmUpPromise) {
    warmUpPromise = fetch(`${API_BASE_URL}/api/health`, {
      method: "GET",
      cache: "no-store",
    })
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        // Allow re-warming again after 60s
        setTimeout(() => {
          warmUpPromise = null;
        }, 60_000);
      });
  }
  return warmUpPromise;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  requireAuth = false
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (requireAuth) {
    throw new ApiError("Please sign in first.", 401);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      `Cannot reach game server (${API_BASE_URL}). If hosted on Render free tier, wait 30–50s for it to wake up and try again.`
    );
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export async function loginAsGuest(
  displayName: string,
  avatarConfig?: AvatarConfig
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/guest",
    {
      method: "POST",
      body: JSON.stringify({ displayName, avatarConfig }),
    }
  );
  setStoredToken(res.token);
  return res;
}

export async function registerAccount(
  email: string,
  password: string,
  displayName: string,
  avatarConfig?: AvatarConfig
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/register",
    {
      method: "POST",
      body: JSON.stringify({ email, password, displayName, avatarConfig }),
    }
  );
  setStoredToken(res.token);
  return res;
}

export async function loginAccount(
  email: string,
  password: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }
  );
  setStoredToken(res.token);
  return res;
}

export async function upgradeGuestAccount(
  email: string,
  password: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/upgrade",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    },
    true
  );
  setStoredToken(res.token);
  return res;
}

let cachedAuthProviders: AuthProvidersDTO | null = null;

export async function fetchAuthProviders(): Promise<AuthProvidersDTO> {
  if (cachedAuthProviders) return cachedAuthProviders;
  try {
    const res = await apiFetch<AuthProvidersDTO>("/api/auth/providers");
    cachedAuthProviders = res;
    return res;
  } catch {
    const fallbackClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || null;
    return {
      google: {
        enabled: Boolean(fallbackClientId),
        clientId: fallbackClientId,
      },
      passwordReset: {
        emailDeliveryEnabled: false,
      },
    };
  }
}

export async function signInWithGoogle(
  credential: string,
  avatarConfig?: AvatarConfig
): Promise<{ token: string; profile: UserProfileDTO; isNewUser: boolean }> {
  const res = await apiFetch<{
    token: string;
    profile: UserProfileDTO;
    isNewUser: boolean;
  }>("/api/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential, avatarConfig }),
  });
  setStoredToken(res.token);
  return res;
}

export async function upgradeGuestWithGoogle(
  credential: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/upgrade/google",
    {
      method: "POST",
      body: JSON.stringify({ credential }),
    },
    true
  );
  setStoredToken(res.token);
  return res;
}

export async function requestPasswordReset(email: string): Promise<{
  ok: boolean;
  emailDeliveryEnabled: boolean;
  message: string;
  devResetUrl?: string;
}> {
  return apiFetch("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function completePasswordReset(
  token: string,
  newPassword: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/reset-password",
    {
      method: "POST",
      body: JSON.stringify({ token, newPassword }),
    }
  );
  setStoredToken(res.token);
  return res;
}

export async function changeAccountPassword(
  newPassword: string,
  currentPassword?: string
): Promise<{ token: string; profile: UserProfileDTO }> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/change-password",
    {
      method: "POST",
      body: JSON.stringify({
        newPassword,
        ...(currentPassword ? { currentPassword } : {}),
      }),
    },
    true
  );
  setStoredToken(res.token);
  return res;
}

export async function revokeAllSessions(): Promise<{
  token: string;
  profile: UserProfileDTO;
}> {
  const res = await apiFetch<{ token: string; profile: UserProfileDTO }>(
    "/api/auth/revoke-sessions",
    {
      method: "POST",
    },
    true
  );
  setStoredToken(res.token);
  return res;
}

export async function deleteMyAccount(
  confirmText: string,
  password?: string
): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    "/api/auth/account",
    {
      method: "DELETE",
      body: JSON.stringify({
        confirmText,
        ...(password ? { password } : {}),
      }),
    },
    true
  );
  clearStoredToken();
}

export async function fetchMyProfile(): Promise<UserProfileDTO> {
  const res = await apiFetch<{ profile: UserProfileDTO }>("/api/me", {}, true);
  return res.profile;
}

export async function saveMyAvatar(
  avatarConfig: AvatarConfig,
  displayName?: string
): Promise<UserProfileDTO> {
  const res = await apiFetch<{ profile: UserProfileDTO }>(
    "/api/me/avatar",
    {
      method: "PATCH",
      body: JSON.stringify({ avatarConfig, displayName }),
    },
    true
  );
  return res.profile;
}

export async function updateMyProfile(payload: {
  displayName?: string;
  bio?: string;
  avatarConfig?: AvatarConfig;
}): Promise<UserProfileDTO> {
  const res = await apiFetch<{ profile: UserProfileDTO }>(
    "/api/profile",
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    true
  );
  return res.profile;
}

export async function fetchFriends(): Promise<FriendsOverviewDTO> {
  return apiFetch<FriendsOverviewDTO>("/api/friends", {}, true);
}

export async function searchPlayers(q: string): Promise<PlayerSearchResultDTO[]> {
  const res = await apiFetch<{ users: PlayerSearchResultDTO[] }>(
    `/api/users/search?q=${encodeURIComponent(q)}`,
    {},
    true
  );
  return res.users;
}

export async function sendFriendRequest(
  targetUserId: string
): Promise<{ friendship: FriendItemDTO; autoAccepted: boolean }> {
  return apiFetch<{ friendship: FriendItemDTO; autoAccepted: boolean }>(
    "/api/friends/request",
    {
      method: "POST",
      body: JSON.stringify({ targetUserId }),
    },
    true
  );
}

export async function acceptFriendRequest(id: string): Promise<FriendItemDTO> {
  const res = await apiFetch<{ friendship: FriendItemDTO }>(
    `/api/friends/${encodeURIComponent(id)}/accept`,
    { method: "POST" },
    true
  );
  return res.friendship;
}

export async function declineFriendRequest(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/friends/${encodeURIComponent(id)}/decline`,
    { method: "POST" },
    true
  );
}

export async function removeFriend(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/friends/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    true
  );
}

export async function fetchLeaderboard(
  gameSlug = "all",
  limit = 50
): Promise<LeaderboardResponseDTO> {
  return apiFetch<LeaderboardResponseDTO>(
    `/api/leaderboard?game=${encodeURIComponent(gameSlug)}&limit=${encodeURIComponent(
      String(limit)
    )}`
  );
}

export async function fetchPlayerProfileStats(
  userId: string
): Promise<PlayerProfileStatsDTO> {
  const res = await apiFetch<{ profile: PlayerProfileStatsDTO }>(
    `/api/profile/${encodeURIComponent(userId)}`
  );
  return res.profile;
}

export async function fetchGameCatalogue(): Promise<GameCatalogueItemDTO[]> {
  const res = await apiFetch<{ games: GameCatalogueItemDTO[] }>("/api/games");
  return res.games;
}

export async function fetchGameTutorial(slug: string): Promise<GameTutorialDTO> {
  const res = await apiFetch<{ tutorial: GameTutorialDTO }>(
    `/api/games/${encodeURIComponent(slug)}/tutorial`
  );
  return res.tutorial;
}

export async function fetchPublicCafes(): Promise<CafeInstanceSummaryDTO[]> {
  const res = await apiFetch<{ cafes: CafeInstanceSummaryDTO[] }>("/api/cafes");
  return res.cafes;
}

export async function createPrivateCafe(
  name: string,
  maxPlayers = 12
): Promise<{ roomId: string; name: string; accessCode: string }> {
  return apiFetch(
    "/api/cafes/private",
    {
      method: "POST",
      body: JSON.stringify({ name, maxPlayers }),
    },
    true
  );
}

export async function resolvePrivateCafeCode(
  accessCode: string
): Promise<{ roomId: string; accessCode: string }> {
  return apiFetch("/api/cafes/resolve-code", {
    method: "POST",
    body: JSON.stringify({ accessCode }),
  });
}

export async function createTvSession(opts?: {
  cafeName?: string;
  tableId?: string;
}): Promise<TvSessionDTO> {
  return apiFetch<TvSessionDTO>("/api/tv/create", {
    method: "POST",
    body: JSON.stringify(opts ?? {}),
  });
}

export async function attachTvSession(opts: {
  accessCode?: string;
  roomId?: string;
  tableId?: string;
}): Promise<TvSessionDTO> {
  return apiFetch<TvSessionDTO>("/api/tv/attach", {
    method: "POST",
    body: JSON.stringify(opts),
  });
}

export async function submitPlayerReport(
  targetUserId: string,
  reason: string,
  context?: Record<string, unknown>
): Promise<void> {
  await apiFetch(
    "/api/reports",
    {
      method: "POST",
      body: JSON.stringify({ targetUserId, reason, context }),
    },
    true
  );
}

export interface ActiveGameRef {
  gameRoomId: string;
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  startedAt: number;
}

export async function fetchMyActiveGame(): Promise<ActiveGameRef | null> {
  const res = await apiFetch<{ activeGame: ActiveGameRef | null }>(
    "/api/me/active-game",
    {},
    true
  );
  return res.activeGame ?? null;
}

export type VoiceTurnProvider = "cloudflare" | "metered" | "static" | "stun-only";

export interface VoiceIceConfigDTO {
  iceServers: RTCIceServer[];
  hasTurn: boolean;
  provider?: VoiceTurnProvider;
}

const DEFAULT_PUBLIC_STUN: RTCIceServer[] = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
      "stun:stun.cloudflare.com:3478",
    ],
  },
];

export async function fetchVoiceIceServers(): Promise<VoiceIceConfigDTO> {
  try {
    const res = await apiFetch<VoiceIceConfigDTO>("/api/voice/ice-servers", {
      cache: "no-store",
    });
    if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
      return res;
    }
  } catch {
    // Fall back gracefully to free public STUN servers
  }
  return { iceServers: DEFAULT_PUBLIC_STUN, hasTurn: false, provider: "stun-only" };
}

export async function enterCafeQueue(): Promise<CafeQueueStatusDTO> {
  return apiFetch<CafeQueueStatusDTO>("/api/queue/enter", { method: "POST" }, true);
}

export async function leaveCafeQueue(): Promise<void> {
  try {
    await apiFetch<{ ok: boolean }>("/api/queue/leave", { method: "POST" }, true);
  } catch {
    // Non-fatal cleanup
  }
}

export async function fetchCafeCapacity(): Promise<{
  activePlayers: number;
  maxPlayers: number;
  queueLength: number;
}> {
  return apiFetch("/api/queue/capacity");
}

// ============================================================================
// Café Beans Economy, Boutique Shop, Wardrobe, Gifts, Personal Rooms & Admin
// ============================================================================

export async function fetchEconomySummary(): Promise<EconomySummaryDTO> {
  return apiFetch<EconomySummaryDTO>("/api/economy/me", { cache: "no-store" }, true);
}

export async function fetchMyAchievements(): Promise<PlayerAchievementsSummaryDTO> {
  return apiFetch<PlayerAchievementsSummaryDTO>(
    "/api/achievements/me",
    { cache: "no-store" },
    true
  );
}

export async function fetchPlayerAchievements(
  userId: string
): Promise<PlayerAchievementsSummaryDTO> {
  return apiFetch<PlayerAchievementsSummaryDTO>(
    `/api/achievements/user/${encodeURIComponent(userId)}`,
    { cache: "no-store" }
  );
}

export async function claimDailyBonus(): Promise<{
  awarded: number;
  wallet: WalletDTO;
}> {
  return apiFetch<{ awarded: number; wallet: WalletDTO }>(
    "/api/economy/daily-bonus",
    { method: "POST" },
    true
  );
}

export async function fetchBeanLedger(limit = 40): Promise<BeanLedgerEntryDTO[]> {
  const res = await apiFetch<{ entries: BeanLedgerEntryDTO[] }>(
    `/api/economy/ledger?limit=${encodeURIComponent(String(limit))}`,
    { cache: "no-store" },
    true
  );
  return res.entries;
}

export interface ShopCatalogResponseDTO {
  wallet: WalletDTO | null;
  equipped: EquippedCosmeticsDTO;
  items: CosmeticItemDTO[];
}

export async function fetchShopCatalog(): Promise<ShopCatalogResponseDTO> {
  return apiFetch<ShopCatalogResponseDTO>("/api/shop/catalog", {
    cache: "no-store",
  });
}

export async function buyCosmetic(itemId: string): Promise<{
  item: CosmeticItemDTO;
  wallet: WalletDTO;
  ownedItemIds: string[];
}> {
  return apiFetch<{
    item: CosmeticItemDTO;
    wallet: WalletDTO;
    ownedItemIds: string[];
  }>(
    "/api/shop/buy",
    {
      method: "POST",
      body: JSON.stringify({ itemId }),
    },
    true
  );
}

export async function equipCosmeticItem(
  slot: AvatarCosmeticSlot,
  itemId: string | null
): Promise<{
  equipped: EquippedCosmeticsDTO;
  avatarConfig: AvatarConfig;
}> {
  return apiFetch<{
    equipped: EquippedCosmeticsDTO;
    avatarConfig: AvatarConfig;
  }>(
    "/api/cosmetics/equip",
    {
      method: "POST",
      body: JSON.stringify({ slot, itemId }),
    },
    true
  );
}

export async function fetchMyGifts(): Promise<GiftDTO[]> {
  const res = await apiFetch<{ gifts: GiftDTO[] }>(
    "/api/gifts",
    { cache: "no-store" },
    true
  );
  return res.gifts;
}

export async function claimMyGift(giftId: string): Promise<{
  gift: GiftDTO;
  wallet: WalletDTO;
  unlockedItemIds: string[];
  ownedItemIds: string[];
}> {
  return apiFetch<{
    gift: GiftDTO;
    wallet: WalletDTO;
    unlockedItemIds: string[];
    ownedItemIds: string[];
  }>(
    `/api/gifts/${encodeURIComponent(giftId)}/claim`,
    { method: "POST" },
    true
  );
}

export interface RedeemPromoResponseDTO {
  code: string;
  label: string;
  beansAwarded: number;
  unlockedItemIds: string[];
  wallet: WalletDTO;
  ownedItemIds: string[];
}

export async function redeemPromoCodeApi(
  code: string
): Promise<RedeemPromoResponseDTO> {
  return apiFetch<RedeemPromoResponseDTO>(
    "/api/economy/redeem",
    {
      method: "POST",
      body: JSON.stringify({ code }),
    },
    true
  );
}

export async function fetchMyPersonalRoom(): Promise<PersonalRoomDTO> {
  const res = await apiFetch<{ room: PersonalRoomDTO }>(
    "/api/rooms/personal/me",
    { cache: "no-store" },
    true
  );
  return res.room;
}

export async function updateMyPersonalRoom(
  patch: PersonalRoomUpdatePayload
): Promise<PersonalRoomDTO> {
  const res = await apiFetch<{ room: PersonalRoomDTO }>(
    "/api/rooms/personal/me",
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
    true
  );
  return res.room;
}

export async function fetchPersonalRoomByCode(
  code: string
): Promise<PersonalRoomDTO> {
  const res = await apiFetch<{ room: PersonalRoomDTO }>(
    `/api/rooms/personal/${encodeURIComponent(code.trim().toUpperCase())}`,
    { cache: "no-store" }
  );
  return res.room;
}

export interface JoinPersonalRoomResponseDTO {
  roomId: string;
  roomCode: string;
  accessCode: string;
  room: PersonalRoomDTO;
}

export async function joinPersonalRoomByCode(
  code: string
): Promise<JoinPersonalRoomResponseDTO> {
  return apiFetch<JoinPersonalRoomResponseDTO>(
    `/api/rooms/personal/${encodeURIComponent(code.trim().toUpperCase())}/join`,
    { method: "POST" },
    true
  );
}

export async function adminSearchUsersApi(
  q = ""
): Promise<AdminUserSummaryDTO[]> {
  const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  const res = await apiFetch<{ users: AdminUserSummaryDTO[] }>(
    `/api/admin/users${qs}`,
    { cache: "no-store" },
    true
  );
  return res.users;
}

export async function adminInspectUserApi(
  userId: string
): Promise<AdminUserInspectDTO> {
  const res = await apiFetch<{ user: AdminUserInspectDTO }>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    { cache: "no-store" },
    true
  );
  return res.user;
}

export async function adminSendGiftApi(
  payload: AdminGiftPayload
): Promise<GiftDTO> {
  const res = await apiFetch<{ gift: GiftDTO }>(
    "/api/admin/gifts",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    true
  );
  return res.gift;
}

export async function adminListPromosApi(): Promise<PromoCodeDTO[]> {
  const res = await apiFetch<{ promos: PromoCodeDTO[] }>(
    "/api/admin/promos",
    { cache: "no-store" },
    true
  );
  return res.promos;
}

export async function adminCreatePromoApi(
  payload: AdminCreatePromoPayload
): Promise<PromoCodeDTO> {
  const res = await apiFetch<{ promo: PromoCodeDTO }>(
    "/api/admin/promos",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    true
  );
  return res.promo;
}

export async function adminDeactivatePromoApi(
  code: string
): Promise<PromoCodeDTO> {
  const res = await apiFetch<{ promo: PromoCodeDTO }>(
    `/api/admin/promos/${encodeURIComponent(code.trim().toUpperCase())}/deactivate`,
    { method: "PATCH" },
    true
  );
  return res.promo;
}

export async function adminListAuditLogsApi(
  limit = 60
): Promise<AdminAuditLogDTO[]> {
  const res = await apiFetch<{ logs: AdminAuditLogDTO[] }>(
    `/api/admin/audit-logs?limit=${encodeURIComponent(String(limit))}`,
    { cache: "no-store" },
    true
  );
  return res.logs;
}
