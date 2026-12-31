import crypto from "node:crypto";
import { eq, executeRawQuery, friendships, getDb, users } from "@tablefolk/db";
import {
  AvatarConfigSchema,
  DEFAULT_AVATAR_CONFIG,
  createOfflinePresence,
  getGameDisplayName,
  type AvatarConfig,
  type FriendItemDTO,
  type FriendPresenceDTO,
  type FriendsOverviewDTO,
  type FriendshipStatus,
  type LeaderboardEntryDTO,
  type LeaderboardResponseDTO,
  type PerGameStatDTO,
  type PlayerProfileStatsDTO,
  type PlayerSearchResultDTO,
  type RecentMatchDTO,
  type RelationshipStatus,
} from "@tablefolk/shared";
import { getUserPresence } from "./roomRegistry.js";

export class SocialServiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "SocialServiceError";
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

function parseAvatar(raw: unknown): AvatarConfig {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return DEFAULT_AVATAR_CONFIG;
    }
  }
  const parsed = AvatarConfigSchema.safeParse(obj);
  return parsed.success ? parsed.data : DEFAULT_AVATAR_CONFIG;
}

function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Redacts private café room IDs and access codes for non-friends / pending / blocked / unauthenticated viewers
 * so strangers can never scrape private room codes from profiles, search, or pending friend requests.
 */
function sanitizePresenceForRelationship(
  presence: FriendPresenceDTO,
  relationship: RelationshipStatus
): FriendPresenceDTO {
  if (relationship === "blocked") {
    return createOfflinePresence(presence.updatedAt);
  }
  if (relationship !== "friends" && relationship !== "self" && presence.isPrivateCafe) {
    return {
      ...presence,
      cafeRoomId: null,
      cafeName: "Private Café",
      accessCode: null,
      label:
        presence.status === "in-game"
          ? presence.gameTitle
            ? `Playing ${presence.gameTitle}`
            : "In a Match"
          : "In a Private Café",
    };
  }
  return presence;
}

async function assertRegisteredUser(userId: string): Promise<{ id: string; isGuest: boolean }> {
  const db = await getDb();
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!row) {
    throw new SocialServiceError("Account not found.", 404);
  }
  if (row.isGuest) {
    throw new SocialServiceError("Create a free account to add friends.", 403);
  }
  return { id: row.id, isGuest: row.isGuest };
}

interface RawFriendshipJoinRow extends Record<string, unknown> {
  friendship_id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
  other_user_id: string;
  other_is_guest: boolean;
  other_display_name: string;
  other_avatar_config: unknown;
}

function mapFriendshipRow(viewerUserId: string, row: RawFriendshipJoinRow): FriendItemDTO {
  const status = (
    row.status === "ACCEPTED" || row.status === "BLOCKED" ? row.status : "PENDING"
  ) as FriendshipStatus;
  const direction: "friend" | "incoming" | "outgoing" =
    status === "ACCEPTED"
      ? "friend"
      : row.addressee_id === viewerUserId
        ? "incoming"
        : "outgoing";

  const relationship: RelationshipStatus =
    status === "ACCEPTED"
      ? "friends"
      : status === "BLOCKED"
        ? "blocked"
        : direction === "incoming"
          ? "incoming"
          : "outgoing";

  return {
    friendshipId: row.friendship_id,
    userId: row.other_user_id,
    displayName: row.other_display_name || "Explorer",
    isGuest: Boolean(row.other_is_guest),
    avatarConfig: parseAvatar(row.other_avatar_config),
    status,
    direction,
    presence: sanitizePresenceForRelationship(getUserPresence(row.other_user_id), relationship),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

async function getHydratedFriendship(
  viewerUserId: string,
  friendshipId: string
): Promise<FriendItemDTO | null> {
  const rows = await executeRawQuery<RawFriendshipJoinRow>(
    `
    SELECT
      f.id AS friendship_id,
      f.requester_id,
      f.addressee_id,
      f.status,
      f.created_at,
      f.updated_at,
      u.id AS other_user_id,
      u.is_guest AS other_is_guest,
      COALESCE(pp.display_name, 'Explorer') AS other_display_name,
      ac.config_json AS other_avatar_config
    FROM friendships f
    JOIN users u
      ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
    LEFT JOIN player_profiles pp ON pp.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT config_json
      FROM avatar_configs
      WHERE user_id = u.id
      ORDER BY is_active DESC, updated_at DESC
      LIMIT 1
    ) ac ON TRUE
    WHERE f.id = $2
    LIMIT 1
    `,
    [viewerUserId, friendshipId]
  );
  const first = rows[0];
  return first ? mapFriendshipRow(viewerUserId, first) : null;
}

function presenceSortWeight(status: "offline" | "in-cafe" | "in-game"): number {
  if (status === "in-game") return 0;
  if (status === "in-cafe") return 1;
  return 2;
}

export async function getFriendsOverview(userId: string): Promise<FriendsOverviewDTO> {
  const db = await getDb();
  const [viewer] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!viewer || viewer.isGuest) {
    return { friends: [], incoming: [], outgoing: [] };
  }

  const rows = await executeRawQuery<RawFriendshipJoinRow>(
    `
    SELECT
      f.id AS friendship_id,
      f.requester_id,
      f.addressee_id,
      f.status,
      f.created_at,
      f.updated_at,
      u.id AS other_user_id,
      u.is_guest AS other_is_guest,
      COALESCE(pp.display_name, 'Explorer') AS other_display_name,
      ac.config_json AS other_avatar_config
    FROM friendships f
    JOIN users u
      ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
    LEFT JOIN player_profiles pp ON pp.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT config_json
      FROM avatar_configs
      WHERE user_id = u.id
      ORDER BY is_active DESC, updated_at DESC
      LIMIT 1
    ) ac ON TRUE
    WHERE (f.requester_id = $1 OR f.addressee_id = $1)
      AND f.status IN ('PENDING', 'ACCEPTED')
    ORDER BY f.updated_at DESC
    `,
    [userId]
  );

  const friends: FriendItemDTO[] = [];
  const incoming: FriendItemDTO[] = [];
  const outgoing: FriendItemDTO[] = [];

  for (const row of rows) {
    const item = mapFriendshipRow(userId, row);
    if (item.direction === "friend") friends.push(item);
    else if (item.direction === "incoming") incoming.push(item);
    else outgoing.push(item);
  }

  friends.sort((a, b) => {
    const pa = presenceSortWeight(a.presence.status);
    const pb = presenceSortWeight(b.presence.status);
    if (pa !== pb) return pa - pb;
    return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" });
  });

  return { friends, incoming, outgoing };
}

interface RawSearchRow extends Record<string, unknown> {
  user_id: string;
  display_name: string;
  bio: string;
  avatar_config: unknown;
  friendship_id: string | null;
  requester_id: string | null;
  addressee_id: string | null;
  f_status: string | null;
}

function resolveRelationship(
  viewerUserId: string | null | undefined,
  targetUserId: string,
  row: { requester_id: string | null; status: string | null } | null
): RelationshipStatus {
  if (viewerUserId && viewerUserId === targetUserId) return "self";
  if (!viewerUserId || !row || !row.status) return "none";
  if (row.status === "ACCEPTED") return "friends";
  if (row.status === "BLOCKED") return "blocked";
  if (row.status === "PENDING") {
    return row.requester_id === viewerUserId ? "outgoing" : "incoming";
  }
  return "none";
}

export async function searchRegisteredUsers(
  viewerUserId: string,
  rawQuery: string
): Promise<PlayerSearchResultDTO[]> {
  const q = rawQuery.trim();
  if (!q) return [];

  const escaped = escapeIlikePattern(q);
  const containsPattern = `%${escaped}%`;
  const prefixPattern = `${escaped}%`;

  const rows = await executeRawQuery<RawSearchRow>(
    `
    SELECT
      u.id AS user_id,
      pp.display_name,
      COALESCE(pp.bio, '') AS bio,
      ac.config_json AS avatar_config,
      f.id AS friendship_id,
      f.requester_id,
      f.addressee_id,
      f.status AS f_status
    FROM users u
    JOIN player_profiles pp ON pp.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT config_json
      FROM avatar_configs
      WHERE user_id = u.id
      ORDER BY is_active DESC, updated_at DESC
      LIMIT 1
    ) ac ON TRUE
    LEFT JOIN friendships f
      ON (f.requester_id = $1 AND f.addressee_id = u.id)
      OR (f.requester_id = u.id AND f.addressee_id = $1)
    WHERE u.is_guest = FALSE
      AND u.id <> $1
      AND pp.display_name ILIKE $2 ESCAPE '\\'
    ORDER BY
      CASE WHEN pp.display_name ILIKE $3 ESCAPE '\\' THEN 0 ELSE 1 END,
      LOWER(pp.display_name) ASC
    LIMIT 20
    `,
    [viewerUserId, containsPattern, prefixPattern]
  );

  return rows.map((row) => {
    const relationship = resolveRelationship(viewerUserId, row.user_id, {
      requester_id: row.requester_id,
      status: row.f_status,
    });
    return {
      userId: row.user_id,
      displayName: row.display_name || "Explorer",
      bio: row.bio ?? "",
      avatarConfig: parseAvatar(row.avatar_config),
      presence: sanitizePresenceForRelationship(getUserPresence(row.user_id), relationship),
      relationship,
      friendshipId: row.friendship_id ?? null,
    };
  });
}

interface RawFriendshipRow extends Record<string, unknown> {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
}

export async function sendFriendRequest(
  requesterId: string,
  targetUserId: string
): Promise<{ friendship: FriendItemDTO; autoAccepted: boolean }> {
  await assertRegisteredUser(requesterId);

  if (requesterId === targetUserId) {
    throw new SocialServiceError("You cannot add yourself as a friend.", 400);
  }

  const db = await getDb();
  const [targetUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!targetUser) {
    throw new SocialServiceError("Player not found.", 404);
  }
  if (targetUser.isGuest) {
    throw new SocialServiceError(
      "Guest players cannot receive friend requests until they create a free account.",
      400
    );
  }

  const existingRows = await executeRawQuery<RawFriendshipRow>(
    `
    SELECT id, requester_id, addressee_id, status
    FROM friendships
    WHERE (requester_id = $1 AND addressee_id = $2)
       OR (requester_id = $2 AND addressee_id = $1)
    LIMIT 1
    `,
    [requesterId, targetUserId]
  );

  const existing = existingRows[0];
  if (existing) {
    if (existing.status === "ACCEPTED") {
      throw new SocialServiceError("You are already friends with this player.", 409);
    }
    if (existing.status === "BLOCKED") {
      throw new SocialServiceError("Unable to send a friend request to this player.", 403);
    }
    if (existing.status === "PENDING") {
      if (existing.requester_id === requesterId) {
        throw new SocialServiceError("Friend request already sent.", 409);
      }
      // Reverse pending request already exists -> auto-accept!
      await db
        .update(friendships)
        .set({ status: "ACCEPTED", updatedAt: new Date() })
        .where(eq(friendships.id, existing.id));

      const hydrated = await getHydratedFriendship(requesterId, existing.id);
      if (!hydrated) {
        throw new SocialServiceError("Failed to load accepted friendship.", 500);
      }
      return { friendship: hydrated, autoAccepted: true };
    }
  }

  const friendshipId = `fr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const now = new Date();
  await db.insert(friendships).values({
    id: friendshipId,
    requesterId,
    addresseeId: targetUserId,
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  });

  const hydrated = await getHydratedFriendship(requesterId, friendshipId);
  if (!hydrated) {
    throw new SocialServiceError("Failed to load friend request.", 500);
  }
  return { friendship: hydrated, autoAccepted: false };
}

export async function acceptFriendRequest(
  userId: string,
  friendshipId: string
): Promise<FriendItemDTO> {
  await assertRegisteredUser(userId);

  const db = await getDb();
  const [row] = await db
    .select()
    .from(friendships)
    .where(eq(friendships.id, friendshipId))
    .limit(1);

  if (!row) {
    throw new SocialServiceError("Friend request not found.", 404);
  }
  if (row.addresseeId !== userId) {
    throw new SocialServiceError("Only the recipient can accept this friend request.", 403);
  }

  if (row.status === "PENDING") {
    await db
      .update(friendships)
      .set({ status: "ACCEPTED", updatedAt: new Date() })
      .where(eq(friendships.id, friendshipId));
  } else if (row.status !== "ACCEPTED") {
    throw new SocialServiceError("This friend request can no longer be accepted.", 400);
  }

  const hydrated = await getHydratedFriendship(userId, friendshipId);
  if (!hydrated) {
    throw new SocialServiceError("Failed to load friendship.", 500);
  }
  return hydrated;
}

export async function declineFriendRequest(
  userId: string,
  friendshipId: string
): Promise<void> {
  await assertRegisteredUser(userId);

  const db = await getDb();
  const [row] = await db
    .select()
    .from(friendships)
    .where(eq(friendships.id, friendshipId))
    .limit(1);

  if (!row) {
    throw new SocialServiceError("Friend request not found.", 404);
  }
  if (row.addresseeId !== userId && row.requesterId !== userId) {
    throw new SocialServiceError("Not authorized to decline this friend request.", 403);
  }
  if (row.status !== "PENDING") {
    throw new SocialServiceError("Only pending friend requests can be declined.", 400);
  }

  await db.delete(friendships).where(eq(friendships.id, friendshipId));
}

export async function removeFriend(
  userId: string,
  friendshipId: string
): Promise<void> {
  await assertRegisteredUser(userId);

  const db = await getDb();
  const [row] = await db
    .select()
    .from(friendships)
    .where(eq(friendships.id, friendshipId))
    .limit(1);

  if (!row) {
    throw new SocialServiceError("Friendship not found.", 404);
  }
  if (row.requesterId !== userId && row.addresseeId !== userId) {
    throw new SocialServiceError("Not authorized to remove this friend.", 403);
  }

  await db.delete(friendships).where(eq(friendships.id, friendshipId));
}

// --- Leaderboard (STRICTLY REGISTERED USERS ONLY) ---

interface RawLeaderboardRow extends Record<string, unknown> {
  rank: number | string;
  total_ranked_players: number | string;
  user_id: string;
  display_name: string;
  games_played: number | string;
  wins: number | string;
  losses: number | string;
  win_rate: number | string;
  total_score: number | string;
  best_score: number | string;
  avatar_config: unknown;
}

function mapLeaderboardRow(row: RawLeaderboardRow): LeaderboardEntryDTO {
  return {
    rank: Number(row.rank),
    userId: row.user_id,
    displayName: row.display_name || "Explorer",
    avatarConfig: parseAvatar(row.avatar_config),
    gamesPlayed: Number(row.games_played),
    wins: Number(row.wins),
    losses: Number(row.losses),
    winRate: Math.round(Number(row.win_rate) * 10) / 10,
    totalScore: Number(row.total_score),
    bestScore: Number(row.best_score),
  };
}

export async function getLeaderboard(options: {
  gameSlug?: string;
  limit?: number;
  viewerUserId?: string | null;
}): Promise<LeaderboardResponseDTO> {
  const rawSlug = (options.gameSlug || "all").trim().toLowerCase();
  const gameSlug = rawSlug.length > 0 ? rawSlug : "all";
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 50) || 50, 1), 100);
  const viewerUserId = options.viewerUserId ?? null;

  const rows = await executeRawQuery<RawLeaderboardRow>(
    `
    WITH player_agg AS (
      SELECT
        u.id AS user_id,
        COALESCE(pp.display_name, 'Explorer') AS display_name,
        u.created_at AS user_created_at,
        COUNT(*)::int AS games_played,
        SUM(CASE WHEN gp.is_winner THEN 1 ELSE 0 END)::int AS wins,
        COALESCE(SUM(gp.score), 0)::int AS total_score,
        COALESCE(MAX(gp.score), 0)::int AS best_score,
        ROUND(
          (SUM(CASE WHEN gp.is_winner THEN 1 ELSE 0 END)::numeric * 100.0)
          / GREATEST(COUNT(*), 1),
          1
        )::double precision AS win_rate
      FROM game_players gp
      JOIN game_sessions gs ON gs.id = gp.session_id
      JOIN users u ON u.id = gp.user_id
      LEFT JOIN player_profiles pp ON pp.user_id = u.id
      WHERE u.is_guest = FALSE
        AND gp.user_id NOT LIKE 'bot_%'
        AND gs.status IN ('FINISHED', 'COMPLETED')
        AND COALESCE(LOWER(gs.config_json->>'isTutorial'), 'false') <> 'true'
        AND COALESCE(LOWER(gs.config_json->>'tutorialMode'), 'false') <> 'true'
        AND gs.table_id NOT LIKE 'tutorial_%'
        AND ($1::text = 'all' OR gs.game_slug = $1::text)
      GROUP BY u.id, pp.display_name, u.created_at
    ),
    ranked AS (
      SELECT
        ROW_NUMBER() OVER (
          ORDER BY
            pa.wins DESC,
            pa.win_rate DESC,
            pa.total_score DESC,
            pa.games_played DESC,
            pa.user_created_at ASC
        )::int AS rank,
        COUNT(*) OVER ()::int AS total_ranked_players,
        pa.user_id,
        pa.display_name,
        pa.games_played,
        pa.wins,
        (pa.games_played - pa.wins)::int AS losses,
        pa.win_rate,
        pa.total_score,
        pa.best_score
      FROM player_agg pa
    )
    SELECT
      r.rank,
      r.total_ranked_players,
      r.user_id,
      r.display_name,
      r.games_played,
      r.wins,
      r.losses,
      r.win_rate,
      r.total_score,
      r.best_score,
      ac.config_json AS avatar_config
    FROM ranked r
    LEFT JOIN LATERAL (
      SELECT config_json
      FROM avatar_configs
      WHERE user_id = r.user_id
      ORDER BY is_active DESC, updated_at DESC
      LIMIT 1
    ) ac ON TRUE
    WHERE r.rank <= $2
       OR ($3::text IS NOT NULL AND r.user_id = $3::text)
    ORDER BY r.rank ASC
    `,
    [gameSlug, limit, viewerUserId]
  );

  const entries = rows
    .filter((r) => Number(r.rank) <= limit)
    .map(mapLeaderboardRow);

  const myRankRow = viewerUserId
    ? rows.find((r) => r.user_id === viewerUserId)
    : undefined;

  const totalRankedPlayers = rows[0] ? Number(rows[0].total_ranked_players) : 0;

  return {
    gameSlug,
    gameTitle: gameSlug === "all" ? "All Games" : getGameDisplayName(gameSlug),
    registeredOnly: true,
    entries,
    myRank: myRankRow ? mapLeaderboardRow(myRankRow) : null,
    totalRankedPlayers,
    generatedAt: new Date().toISOString(),
  };
}

// --- Public Player Profile & Stats ---

interface RawProfileUserRow extends Record<string, unknown> {
  user_id: string;
  is_guest: boolean;
  created_at: Date | string;
  display_name: string;
  bio: string;
  avatar_config: unknown;
}

interface RawMatchHistoryRow extends Record<string, unknown> {
  session_id: string;
  game_slug: string;
  score: number | string;
  is_winner: boolean;
  role_revealed: string | null;
  played_at: Date | string;
  player_count: number | string;
}

export async function getPlayerProfileStats(
  targetUserId: string,
  viewerUserId?: string | null
): Promise<PlayerProfileStatsDTO> {
  const userRows = await executeRawQuery<RawProfileUserRow>(
    `
    SELECT
      u.id AS user_id,
      u.is_guest,
      u.created_at,
      COALESCE(pp.display_name, 'Explorer') AS display_name,
      COALESCE(pp.bio, '') AS bio,
      ac.config_json AS avatar_config
    FROM users u
    LEFT JOIN player_profiles pp ON pp.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT config_json
      FROM avatar_configs
      WHERE user_id = u.id
      ORDER BY is_active DESC, updated_at DESC
      LIMIT 1
    ) ac ON TRUE
    WHERE u.id = $1
    LIMIT 1
    `,
    [targetUserId]
  );

  const user = userRows[0];
  if (!user) {
    throw new SocialServiceError("Player profile not found.", 404);
  }

  let friendshipStatus: RelationshipStatus =
    viewerUserId && viewerUserId === targetUserId ? "self" : "none";
  let friendshipId: string | null = null;

  if (viewerUserId && viewerUserId !== targetUserId) {
    const relRows = await executeRawQuery<RawFriendshipRow>(
      `
      SELECT id, requester_id, addressee_id, status
      FROM friendships
      WHERE (requester_id = $1 AND addressee_id = $2)
         OR (requester_id = $2 AND addressee_id = $1)
      LIMIT 1
      `,
      [viewerUserId, targetUserId]
    );
    const rel = relRows[0];
    if (rel) {
      friendshipId = rel.id;
      friendshipStatus = resolveRelationship(viewerUserId, targetUserId, {
        requester_id: rel.requester_id,
        status: rel.status,
      });
    }
  }

  const matchRows = await executeRawQuery<RawMatchHistoryRow>(
    `
    SELECT
      gs.id AS session_id,
      gs.game_slug,
      gp.score,
      gp.is_winner,
      gp.role_revealed,
      COALESCE(gs.ended_at, gs.started_at) AS played_at,
      (SELECT COUNT(*)::int FROM game_players gp2 WHERE gp2.session_id = gs.id) AS player_count
    FROM game_players gp
    JOIN game_sessions gs ON gs.id = gp.session_id
    WHERE gp.user_id = $1
      AND gs.status IN ('FINISHED', 'COMPLETED')
      AND COALESCE(LOWER(gs.config_json->>'isTutorial'), 'false') <> 'true'
      AND COALESCE(LOWER(gs.config_json->>'tutorialMode'), 'false') <> 'true'
      AND gs.table_id NOT LIKE 'tutorial_%'
    ORDER BY COALESCE(gs.ended_at, gs.started_at) ASC, gs.id ASC
    `,
    [targetUserId]
  );

  let gamesPlayed = 0;
  let wins = 0;
  let totalScore = 0;
  let runningStreak = 0;
  let bestWinStreak = 0;

  const byGame = new Map<
    string,
    {
      gameSlug: string;
      gamesPlayed: number;
      wins: number;
      totalScore: number;
      bestScore: number;
      lastPlayedAt: string | null;
    }
  >();

  for (const row of matchRows) {
    const score = Number(row.score) || 0;
    const isWinner = Boolean(row.is_winner);
    const playedIso = toIsoString(row.played_at);

    gamesPlayed += 1;
    totalScore += score;
    if (isWinner) {
      wins += 1;
      runningStreak += 1;
      if (runningStreak > bestWinStreak) {
        bestWinStreak = runningStreak;
      }
    } else {
      runningStreak = 0;
    }

    const existing = byGame.get(row.game_slug);
    if (!existing) {
      byGame.set(row.game_slug, {
        gameSlug: row.game_slug,
        gamesPlayed: 1,
        wins: isWinner ? 1 : 0,
        totalScore: score,
        bestScore: score,
        lastPlayedAt: playedIso,
      });
    } else {
      existing.gamesPlayed += 1;
      if (isWinner) existing.wins += 1;
      existing.totalScore += score;
      if (score > existing.bestScore) existing.bestScore = score;
      existing.lastPlayedAt = playedIso;
    }
  }

  const perGame: PerGameStatDTO[] = Array.from(byGame.values())
    .map((g) => ({
      gameSlug: g.gameSlug,
      gameTitle: getGameDisplayName(g.gameSlug),
      gamesPlayed: g.gamesPlayed,
      wins: g.wins,
      losses: g.gamesPlayed - g.wins,
      winRate:
        g.gamesPlayed > 0 ? Math.round((g.wins / g.gamesPlayed) * 1000) / 10 : 0,
      totalScore: g.totalScore,
      bestScore: g.bestScore,
      lastPlayedAt: g.lastPlayedAt,
    }))
    .sort((a, b) => {
      if (b.gamesPlayed !== a.gamesPlayed) return b.gamesPlayed - a.gamesPlayed;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.totalScore - a.totalScore;
    });

  const recentMatches: RecentMatchDTO[] = matchRows
    .slice(-10)
    .reverse()
    .map((row) => ({
      sessionId: row.session_id,
      gameSlug: row.game_slug,
      gameTitle: getGameDisplayName(row.game_slug),
      score: Number(row.score) || 0,
      isWinner: Boolean(row.is_winner),
      playerCount: Math.max(1, Number(row.player_count) || 1),
      roleRevealed: row.role_revealed ?? null,
      playedAt: toIsoString(row.played_at),
    }));

  const favorite = perGame[0] ?? null;

  return {
    userId: user.user_id,
    displayName: user.display_name || "Explorer",
    bio: user.bio ?? "",
    isGuest: Boolean(user.is_guest),
    createdAt: toIsoString(user.created_at),
    avatarConfig: parseAvatar(user.avatar_config),
    presence: sanitizePresenceForRelationship(getUserPresence(user.user_id), friendshipStatus),
    friendshipStatus,
    friendshipId,
    overall: {
      gamesPlayed,
      wins,
      losses: gamesPlayed - wins,
      winRate: gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 1000) / 10 : 0,
      totalScore,
      currentWinStreak: runningStreak,
      bestWinStreak,
      favoriteGameSlug: favorite?.gameSlug ?? null,
      favoriteGameTitle: favorite?.gameTitle ?? null,
    },
    perGame,
    recentMatches,
  };
}
