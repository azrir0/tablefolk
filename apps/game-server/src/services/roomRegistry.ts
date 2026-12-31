import {
  createOfflinePresence,
  getGameDisplayName,
  type FriendPresenceDTO,
  type MatchRewardsSummaryDTO,
} from "@tablefolk/shared";

/**
 * Lightweight in-process registry linking active CafeRooms, spawned GameRooms,
 * private café access codes, live user online presence, and active human match
 * memberships so players can seamlessly rejoin and friends see live status.
 */
type TableFinishedHandler = (tableId: string) => void;
type TableRestartedHandler = (tableId: string, gameRoomId: string) => void;
type UserRewardsHandler = (userId: string, payload: MatchRewardsSummaryDTO) => void;
type GameAbortHandler = () => void;

export interface ActiveUserGameRef {
  gameRoomId: string;
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  startedAt?: number;
}

export interface CafeRoomMeta {
  cafeName: string;
  isPrivateCafe: boolean;
  accessCode: string | null;
}

export interface ActiveUserCafeRef extends CafeRoomMeta {
  cafeRoomId: string;
  updatedAt: number;
}

const cafeHandlers = new Map<
  string,
  {
    onFinished: TableFinishedHandler;
    onRestarted?: TableRestartedHandler;
    onUserRewards?: UserRewardsHandler;
  }
>();
const cafeMetaByRoomId = new Map<string, CafeRoomMeta>();
const gameAbortHandlers = new Map<string, GameAbortHandler>();
const privateCodeToRoomId = new Map<string, string>();
const voiceTeams = new Map<string, (userId: string) => string | null>();
const activeUserGames = new Map<string, ActiveUserGameRef>();
const activeUserCafes = new Map<string, ActiveUserCafeRef>();

export function registerCafeRoom(
  roomId: string,
  onTableFinished: TableFinishedHandler,
  onTableRestarted?: TableRestartedHandler,
  meta?: CafeRoomMeta,
  onUserRewards?: UserRewardsHandler
): void {
  cafeHandlers.set(roomId, {
    onFinished: onTableFinished,
    onRestarted: onTableRestarted,
    onUserRewards,
  });
  if (meta) {
    cafeMetaByRoomId.set(roomId, meta);
  }
}

export function unregisterCafeRoom(roomId: string, accessCode?: string): void {
  cafeHandlers.delete(roomId);
  cafeMetaByRoomId.delete(roomId);
  if (accessCode) {
    privateCodeToRoomId.delete(accessCode.toUpperCase());
  }
  for (const [uid, ref] of activeUserCafes.entries()) {
    if (ref.cafeRoomId === roomId) {
      activeUserCafes.delete(uid);
    }
  }
}

export function notifyCafeTableFinished(cafeRoomId: string, tableId: string): void {
  cafeHandlers.get(cafeRoomId)?.onFinished(tableId);
}

export function notifyCafeTableRestarted(
  cafeRoomId: string,
  tableId: string,
  gameRoomId: string
): void {
  cafeHandlers.get(cafeRoomId)?.onRestarted?.(tableId, gameRoomId);
}

export function notifyCafeUserRewards(
  cafeRoomId: string | undefined,
  userId: string,
  payload: MatchRewardsSummaryDTO
): void {
  if (cafeRoomId) {
    const handler = cafeHandlers.get(cafeRoomId)?.onUserRewards;
    if (handler) {
      handler(userId, payload);
      return;
    }
  }
  const activeCafe = activeUserCafes.get(userId);
  if (activeCafe) {
    cafeHandlers.get(activeCafe.cafeRoomId)?.onUserRewards?.(userId, payload);
  }
}

export function registerGameRoom(
  gameRoomId: string,
  onAbort: GameAbortHandler,
  humanUserIds: string[],
  meta: Omit<ActiveUserGameRef, "gameRoomId">,
  getTeam?: (userId: string) => string | null
): void {
  gameAbortHandlers.set(gameRoomId, onAbort);
  if (getTeam) voiceTeams.set(gameRoomId, getTeam);
  const startedAt = meta.startedAt ?? Date.now();
  for (const uid of humanUserIds) {
    activeUserGames.set(uid, { gameRoomId, ...meta, startedAt });
  }
}

export function unregisterGameRoom(gameRoomId: string): void {
  gameAbortHandlers.delete(gameRoomId);
  voiceTeams.delete(gameRoomId);
  for (const [uid, ref] of activeUserGames.entries()) {
    if (ref.gameRoomId === gameRoomId) {
      activeUserGames.delete(uid);
    }
  }
}

export function clearActiveGameForUser(userId: string, gameRoomId?: string): void {
  const current = activeUserGames.get(userId);
  if (!current) return;
  if (!gameRoomId || current.gameRoomId === gameRoomId) {
    activeUserGames.delete(userId);
  }
}

export function getActiveGameForUser(userId: string): ActiveUserGameRef | null {
  return activeUserGames.get(userId) ?? null;
}

export function getTeamVoiceChannel(userId: string, cafeRoomId: string): string | null {
  const game = activeUserGames.get(userId);
  if (!game || game.cafeRoomId !== cafeRoomId) return null;
  const team = voiceTeams.get(game.gameRoomId)?.(userId);
  return team ? `game:${game.gameRoomId}:${team}` : null;
}

export function abortGameRoom(gameRoomId: string): void {
  const handler = gameAbortHandlers.get(gameRoomId);
  if (handler) {
    handler();
  }
}

export function registerPrivateCafeCode(accessCode: string, roomId: string): void {
  privateCodeToRoomId.set(accessCode.toUpperCase(), roomId);
}

export function lookupPrivateCafeRoom(accessCode: string): string | undefined {
  return privateCodeToRoomId.get(accessCode.toUpperCase());
}

// --- Live Online Presence (Friends & Public Profile) ---

export function setUserCafePresence(
  userId: string,
  info: {
    cafeRoomId: string;
    cafeName: string;
    isPrivateCafe: boolean;
    accessCode: string | null;
  }
): void {
  activeUserCafes.set(userId, {
    ...info,
    updatedAt: Date.now(),
  });
}

export function clearUserCafePresence(userId: string, cafeRoomId?: string): void {
  const current = activeUserCafes.get(userId);
  if (!current) return;
  if (!cafeRoomId || current.cafeRoomId === cafeRoomId) {
    activeUserCafes.delete(userId);
  }
}

export function getUserPresence(userId: string): FriendPresenceDTO {
  const game = activeUserGames.get(userId);
  const cafe = activeUserCafes.get(userId);

  if (game) {
    const cafeMeta = cafe ?? cafeMetaByRoomId.get(game.cafeRoomId);
    const gameTitle = getGameDisplayName(game.gameSlug);
    return {
      status: "in-game",
      cafeRoomId: cafe?.cafeRoomId ?? (game.cafeRoomId || null),
      cafeName: cafeMeta?.cafeName ?? "Sunlit Oak Café",
      isPrivateCafe: cafeMeta?.isPrivateCafe ?? false,
      accessCode: cafeMeta?.accessCode ?? null,
      gameSlug: game.gameSlug,
      gameTitle,
      label: `Playing ${gameTitle}`,
      updatedAt: game.startedAt ?? cafe?.updatedAt ?? Date.now(),
    };
  }

  if (cafe) {
    return {
      status: "in-cafe",
      cafeRoomId: cafe.cafeRoomId,
      cafeName: cafe.cafeName,
      isPrivateCafe: cafe.isPrivateCafe,
      accessCode: cafe.accessCode,
      gameSlug: null,
      gameTitle: null,
      label: `Online in ${cafe.cafeName}`,
      updatedAt: cafe.updatedAt,
    };
  }

  return createOfflinePresence();
}

export function getUsersPresenceMap(userIds: string[]): Map<string, FriendPresenceDTO> {
  const map = new Map<string, FriendPresenceDTO>();
  for (const uid of userIds) {
    map.set(uid, getUserPresence(uid));
  }
  return map;
}
