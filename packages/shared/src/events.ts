import { z } from "zod";
import { AvatarConfigSchema } from "./avatar.js";

export const QUICK_CHAT_MESSAGES = [
  "Hello!",
  "Let's play!",
  "Good game!",
  "Nice move!",
  "Your turn!",
  "Wait a moment.",
  "Well played!",
  "Thank you!",
] as const;

export const EMOTE_LIST = [
  { id: "wave", label: "Wave", icon: "👋" },
  { id: "laugh", label: "Laugh", icon: "😄" },
  { id: "dance", label: "Dance", icon: "💃" },
  { id: "celebrate", label: "Celebrate", icon: "🎉" },
  { id: "cry", label: "Cry", icon: "😢" },
  { id: "love", label: "Love", icon: "❤️" },
  { id: "surprise", label: "Surprise", icon: "😮" },
  { id: "highfive", label: "High-Five", icon: "🙌" },
] as const;

export type EmoteId = (typeof EMOTE_LIST)[number]["id"];

export const EmoteIdSchema = z.enum([
  "wave",
  "laugh",
  "dance",
  "celebrate",
  "cry",
  "love",
  "surprise",
  "highfive",
]);

export const DirectionSchema = z.enum(["north", "south", "east", "west"]);

// --- Client -> Server CafeRoom event schemas ---

export const PlayerMovePayloadSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  facing: DirectionSchema,
  isMoving: z.boolean(),
});

export const PlayerEmotePayloadSchema = z.object({
  emote: EmoteIdSchema,
});

export const PlayerCarryGamePayloadSchema = z.object({
  gameSlug: z.string().min(1).max(64).nullable(),
});

export const TableReserveSeatPayloadSchema = z.object({
  tableId: z.string().min(1).max(64),
  seatIndex: z.number().int().min(0).max(23),
});

export const TableSetGamePayloadSchema = z.object({
  tableId: z.string().min(1).max(64),
  gameSlug: z.string().min(1).max(64),
});

export const TableReadyPayloadSchema = z.object({
  ready: z.boolean(),
});

export const TableStartGamePayloadSchema = z.object({
  tableId: z.string().min(1).max(64),
  rounds: z.union([z.literal(1), z.literal(3)]).default(1),
  turnSeconds: z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(90)]).default(45),
  mysteryRoles: z.boolean().default(false),
  deckSize: z.union([z.literal(36), z.literal(54)]).default(36),
  targetCoins: z.union([z.literal(10), z.literal(13)]).default(13),
  targetPrestige: z.union([z.literal(12), z.literal(15)]).default(15),
  targetVP: z.union([z.literal(8), z.literal(10)]).default(10),
  wonderSide: z.enum(["sunlit", "starlit"]).default("sunlit"),
  watchMode: z.enum(["classic", "oracle"]).default("oracle"),
  promenadeMode: z.enum(["quick", "classic"]).default("quick"),
  setsToWin: z.union([z.literal(2), z.literal(3)]).default(3),
  chromaMode: z.enum(["quick", "classic150"]).default("quick"),
  chromaStacking: z.boolean().default(true),
  chromaSevenZero: z.boolean().default(false),
  sketchMode: z
    .enum(["telephone", "knockoff", "sandwich", "complement", "animation"])
    .default("telephone"),
  bistroMode: z.enum(["cozy", "chaos"]).default("cozy"),
  skilletMode: z.enum(["coop", "versus"]).default("coop"),
  skilletShiftSeconds: z.union([z.literal(120), z.literal(180)]).default(180),
  crowdRounds: z.union([z.literal(1), z.literal(3)]).default(3),
  crowdHuntSeconds: z
    .union([
      z.literal(90),
      z.literal(120),
      z.literal(135),
      z.literal(150),
      z.literal(165),
      z.literal(180),
    ])
    .optional(),
  nightTrialMode: z.enum(["classic", "chaos"]).default("classic"),
});

export const TableSpectatePayloadSchema = z.object({
  tableId: z.string().min(1).max(64),
});

export const TableQuickSeatPayloadSchema = z.object({
  tableId: z.string().min(1).max(64),
});

export const CafeStartTutorialPayloadSchema = z.object({
  gameSlug: z.enum([
    "treasure-trails",
    "hearthvale",
    "velvet-masque",
    "sunstone-guild",
    "harborreach",
    "dawnspire",
    "lantern-watch",
    "grand-promenade",
    "gilded-deeds",
    "chroma-flip",
    "sketch-relay",
    "bistro-pass",
    "skillet-rush",
    "crowd-hunt",
    "night-trial",
  ]),
});

/**
 * Canonical per-player color palette shared across Hearthvale (seats 0-4) and
 * Treasure Trails (seats 0-7) for player badges, pawns, and single-color board markers.
 */
export const PLAYER_COLOR_PALETTE = [
  { id: "terracotta", label: "Red", hex: "#D9594C" },
  { id: "sage", label: "Green", hex: "#3D9468" },
  { id: "ocean", label: "Blue", hex: "#3A7CC4" },
  { id: "honey", label: "Gold", hex: "#E5A020" },
  { id: "plum", label: "Plum", hex: "#8E5BB5" },
  { id: "teal", label: "Teal", hex: "#1FA6A0" },
  { id: "rose", label: "Rose", hex: "#DF5E99" },
  { id: "amber", label: "Orange", hex: "#EA7828" },
] as const;

export type SharedPlayerColorId = (typeof PLAYER_COLOR_PALETTE)[number]["id"];

export function getPlayerColorMeta(colorIdOrIndex: string | number) {
  if (typeof colorIdOrIndex === "number") {
    const len = PLAYER_COLOR_PALETTE.length;
    const idx = ((Math.floor(colorIdOrIndex) % len) + len) % len;
    return PLAYER_COLOR_PALETTE[idx]!;
  }
  return (
    PLAYER_COLOR_PALETTE.find((c) => c.id === colorIdOrIndex) ??
    PLAYER_COLOR_PALETTE[0]!
  );
}

export const BoardMarkerModeSchema = z.enum(["fade", "sticky"]);
export type BoardMarkerMode = z.infer<typeof BoardMarkerModeSchema>;

export const BoardMarkerPointSchema = z.object({
  x: z.number().finite().min(-50).max(50),
  y: z.number().finite().min(-50).max(50),
});

export const BoardMarkerAddPayloadSchema = z.object({
  points: z.array(BoardMarkerPointSchema).min(1).max(64),
  /** Optional hint; the server authoritatively stamps the sender's assigned player color. */
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  mode: BoardMarkerModeSchema.default("fade"),
});

export const BoardMarkerClearPayloadSchema = z.object({
  scope: z.enum(["mine", "all"]).default("mine"),
});

export interface BoardMarkerStroke {
  id: string;
  userId: string;
  displayName: string;
  color: string;
  mode: BoardMarkerMode;
  points: Array<{ x: number; y: number }>;
  createdAt: number;
}

export const ChatSendPayloadSchema = z.object({
  scope: z.enum(["cafe", "table"]),
  message: z.string().trim().min(1).max(240),
  isQuickChat: z.boolean().optional(),
});

export const ProfileUpdateAvatarPayloadSchema = z.object({
  avatarConfig: AvatarConfigSchema,
  displayName: z.string().trim().min(2).max(24).optional(),
});

// --- Shared REST DTOs ---

export interface UserProfileDTO {
  userId: string;
  displayName: string;
  email: string | null;
  isGuest: boolean;
  avatarConfig: z.infer<typeof AvatarConfigSchema>;
  bio?: string;
  createdAt?: string;
  hasPassword?: boolean;
  hasGoogle?: boolean;
}

export interface AuthProvidersDTO {
  google: {
    enabled: boolean;
    clientId: string | null;
  };
  passwordReset: {
    emailDeliveryEnabled: boolean;
  };
}

export interface TvSessionDTO {
  tvToken: string;
  roomId: string;
  accessCode: string | null;
  cafeName: string;
  tableId: string;
  tableName: string;
  isPrivate: boolean;
}

export interface CafeQueueStatusDTO {
  status: "admitted" | "queued";
  passToken?: string;
  passExpiresAt?: number;
  position: number;
  queueLength: number;
  activePlayers: number;
  maxPlayers: number;
  estimatedWaitSec: number;
  bypassReason?:
    | "capacity_available"
    | "active_match"
    | "already_inside"
    | "tv_display";
}

export interface GameCatalogueItemDTO {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: string;
  minPlayers: number;
  maxPlayers: number;
  estimatedMinutes: number;
  difficulty: "Easy" | "Medium" | "Strategic";
  coverTheme: string;
  isAvailable: boolean;
  tutorialAvailable: boolean;
}

export interface GameTutorialDTO {
  gameSlug: string;
  title: string;
  summary: string;
  rulesMarkdown: string;
  cardReference: Array<{
    name: string;
    category: string;
    description: string;
    icon: string;
  }>;
  faq: Array<{ q: string; a: string }>;
  videoUrl: string | null;
}

export interface CafeInstanceSummaryDTO {
  roomId: string;
  name: string;
  instanceLabel: string;
  isPrivate: boolean;
  accessCode?: string;
  playerCount: number;
  maxPlayers: number;
}

export interface ChatMessageDTO {
  id: string;
  scope: "cafe" | "table" | "game";
  tableId?: string;
  senderSessionId?: string;
  senderUserId: string;
  senderName: string;
  message: string;
  isQuickChat?: boolean;
  timestamp: number;
}
