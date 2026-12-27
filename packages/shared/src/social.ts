import { z } from "zod";
import { AvatarConfigSchema } from "./avatar.js";

export const FriendshipStatusSchema = z.enum(["PENDING", "ACCEPTED", "BLOCKED"]);
export type FriendshipStatus = z.infer<typeof FriendshipStatusSchema>;

export const RelationshipStatusSchema = z.enum([
  "self",
  "none",
  "friends",
  "incoming",
  "outgoing",
  "blocked",
]);
export type RelationshipStatus = z.infer<typeof RelationshipStatusSchema>;

export const FriendPresenceStatusSchema = z.enum(["offline", "in-cafe", "in-game"]);
export type FriendPresenceStatus = z.infer<typeof FriendPresenceStatusSchema>;

export const FriendPresenceDTOSchema = z.object({
  status: FriendPresenceStatusSchema,
  cafeRoomId: z.string().nullable(),
  cafeName: z.string().nullable(),
  isPrivateCafe: z.boolean(),
  accessCode: z.string().nullable(),
  gameSlug: z.string().nullable(),
  gameTitle: z.string().nullable(),
  label: z.string(),
  updatedAt: z.number(),
});
export type FriendPresenceDTO = z.infer<typeof FriendPresenceDTOSchema>;

export function createOfflinePresence(updatedAt = Date.now()): FriendPresenceDTO {
  return {
    status: "offline",
    cafeRoomId: null,
    cafeName: null,
    isPrivateCafe: false,
    accessCode: null,
    gameSlug: null,
    gameTitle: null,
    label: "Offline",
    updatedAt,
  };
}

export const FriendItemDTOSchema = z.object({
  friendshipId: z.string(),
  userId: z.string(),
  displayName: z.string(),
  isGuest: z.boolean(),
  avatarConfig: AvatarConfigSchema,
  status: FriendshipStatusSchema,
  direction: z.enum(["friend", "incoming", "outgoing"]),
  presence: FriendPresenceDTOSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FriendItemDTO = z.infer<typeof FriendItemDTOSchema>;

export const FriendsOverviewDTOSchema = z.object({
  friends: z.array(FriendItemDTOSchema),
  incoming: z.array(FriendItemDTOSchema),
  outgoing: z.array(FriendItemDTOSchema),
});
export type FriendsOverviewDTO = z.infer<typeof FriendsOverviewDTOSchema>;

export const PlayerSearchResultDTOSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  bio: z.string(),
  avatarConfig: AvatarConfigSchema,
  presence: FriendPresenceDTOSchema,
  relationship: RelationshipStatusSchema,
  friendshipId: z.string().nullable(),
});
export type PlayerSearchResultDTO = z.infer<typeof PlayerSearchResultDTOSchema>;

export const LeaderboardEntryDTOSchema = z.object({
  rank: z.number().int().min(1),
  userId: z.string(),
  displayName: z.string(),
  avatarConfig: AvatarConfigSchema,
  gamesPlayed: z.number().int().min(0),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  winRate: z.number().min(0).max(100),
  totalScore: z.number().int(),
  bestScore: z.number().int(),
});
export type LeaderboardEntryDTO = z.infer<typeof LeaderboardEntryDTOSchema>;

export const LeaderboardResponseDTOSchema = z.object({
  gameSlug: z.string(),
  gameTitle: z.string(),
  registeredOnly: z.literal(true),
  entries: z.array(LeaderboardEntryDTOSchema),
  myRank: LeaderboardEntryDTOSchema.nullable(),
  totalRankedPlayers: z.number().int().min(0),
  generatedAt: z.string(),
});
export type LeaderboardResponseDTO = z.infer<typeof LeaderboardResponseDTOSchema>;

export const PerGameStatDTOSchema = z.object({
  gameSlug: z.string(),
  gameTitle: z.string(),
  gamesPlayed: z.number().int().min(0),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  winRate: z.number().min(0).max(100),
  totalScore: z.number().int(),
  bestScore: z.number().int(),
  lastPlayedAt: z.string().nullable(),
});
export type PerGameStatDTO = z.infer<typeof PerGameStatDTOSchema>;

export const RecentMatchDTOSchema = z.object({
  sessionId: z.string(),
  gameSlug: z.string(),
  gameTitle: z.string(),
  score: z.number().int(),
  isWinner: z.boolean(),
  playerCount: z.number().int().min(1),
  roleRevealed: z.string().nullable(),
  playedAt: z.string(),
});
export type RecentMatchDTO = z.infer<typeof RecentMatchDTOSchema>;

export const PlayerOverallStatsDTOSchema = z.object({
  gamesPlayed: z.number().int().min(0),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  winRate: z.number().min(0).max(100),
  totalScore: z.number().int(),
  currentWinStreak: z.number().int().min(0),
  bestWinStreak: z.number().int().min(0),
  favoriteGameSlug: z.string().nullable(),
  favoriteGameTitle: z.string().nullable(),
});
export type PlayerOverallStatsDTO = z.infer<typeof PlayerOverallStatsDTOSchema>;

export const PlayerProfileStatsDTOSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  bio: z.string(),
  isGuest: z.boolean(),
  createdAt: z.string(),
  avatarConfig: AvatarConfigSchema,
  presence: FriendPresenceDTOSchema,
  friendshipStatus: RelationshipStatusSchema,
  friendshipId: z.string().nullable(),
  overall: PlayerOverallStatsDTOSchema,
  perGame: z.array(PerGameStatDTOSchema),
  recentMatches: z.array(RecentMatchDTOSchema),
});
export type PlayerProfileStatsDTO = z.infer<typeof PlayerProfileStatsDTOSchema>;

// --- Request Payload Schemas ---

export const FriendRequestCreatePayloadSchema = z.object({
  targetUserId: z.string().trim().min(1).max(64),
});

export const ProfileUpdatePayloadSchema = z.object({
  displayName: z.string().trim().min(2).max(24).optional(),
  bio: z.string().max(180).optional(),
  avatarConfig: AvatarConfigSchema.optional(),
});
