import { z } from "zod";
import type { AvatarConfig, Direction } from "@tablefolk/shared";

export type CrowdVenueId =
  | "grand-bistro"
  | "sunlit-library"
  | "night-market"
  | "art-gallery";

export type CrowdMapTier = "cozy" | "standard" | "grand";

export const CROWD_MAP_TIERS: readonly CrowdMapTier[] = [
  "cozy",
  "standard",
  "grand",
] as const;

export const CROWD_MAP_TIER_LABELS: Record<CrowdMapTier, string> = {
  cozy: "Cozy (3 Rooms)",
  standard: "Standard (4 Rooms)",
  grand: "Grand (6 Rooms)",
};

export type CrowdPhase = "HEAD_START" | "HUNTING" | "ROUND_END" | "FINISHED";
export type CrowdRole = "seeker" | "hider";
export type BlendActivity = "none" | "sit" | "sip" | "browse" | "wave";

export type CalloutEmote = "wave" | "sip" | "hum" | "cheer";

export const CALLOUT_EMOTES: readonly CalloutEmote[] = [
  "wave",
  "sip",
  "hum",
  "cheer",
] as const;

export const CALLOUT_EMOTE_META: Record<
  CalloutEmote,
  { label: string; emoji: string; bubble: string }
> = {
  wave: { label: "Wave", emoji: "👋", bubble: "👋" },
  sip: { label: "Sip", emoji: "☕", bubble: "☕" },
  hum: { label: "Hum", emoji: "🎵", bubble: "🎵" },
  cheer: { label: "Cheer", emoji: "✨", bubble: "✨" },
};

export type CrowdTileKind =
  | "floor"
  | "carpet"
  | "patio"
  | "wall"
  | "partition"
  | "furniture"
  | "water"
  | "jail_floor"
  | "jail_bar"
  | "guard_floor"
  | "guard_gate"
  | "velvet_rope"
  | "closed_wing";

export interface ActivitySpot {
  id: string;
  x: number;
  y: number;
  facing: Direction;
  activity: Exclude<BlendActivity, "none">;
  roomName: string;
  propLabel?: string;
}

export interface RoomZoneLabel {
  name: string;
  x: number; // tile coord
  y: number; // tile coord
}

export interface CrowdVenueMap {
  id: CrowdVenueId;
  tier: CrowdMapTier;
  name: string;
  subtitle: string;
  cols: number;
  rows: number;
  tileSize: number;
  palette: {
    floorA: string;
    floorB: string;
    carpet: string;
    patio: string;
    wallTop: string;
    wallFace: string;
    partitionTop: string;
    partitionFace: string;
    furniture: string;
    furnitureAccent: string;
    accent: string;
  };
  /** Flat row-major grid of length cols * rows */
  tiles: CrowdTileKind[];
  rooms: RoomZoneLabel[];
  activitySpots: ActivitySpot[];
  /** Non-task stops with room for other guests to pass. */
  restSpots: Array<{ x: number; y: number }>;
  jailSpawns: Array<{ x: number; y: number }>;
  guardSpawns: Array<{ x: number; y: number }>;
  npcCount: number;
}

export type CrowdHuntSeconds = 90 | 120 | 135 | 150 | 165 | 180;

export interface CrowdHiderTask {
  id: string;
  spotId: string;
  roomName: string;
  activity: Exclude<BlendActivity, "none">;
  label: string;
  x: number;
  y: number;
  progressMs: number;
  requiredMs: number;
  completed: boolean;
}

export interface CrowdActiveCallout {
  id: string;
  seekerId: string;
  seekerName: string;
  emote: CalloutEmote;
  x: number;
  y: number;
  radius: number;
  startedAtMs: number;
  windowEndsAtMs: number;
  expiresAtMs: number;
}

export type CrowdRoomClueKind = "task" | "camp" | "last_call";

export interface CrowdRoomClue {
  id: string;
  kind: CrowdRoomClueKind;
  roomName: string;
  x: number;
  y: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface CrowdSprintTrail {
  id: string;
  x: number;
  y: number;
  createdAtMs: number;
  expiresAtMs: number;
}

/** Private Callout reaction prompt sent ONLY to free Hiders inside the Callout ring! */
export interface CrowdActiveCalloutPrompt {
  calloutId: string;
  seekerName: string;
  targetEmote: CalloutEmote;
  buttonOrder: CalloutEmote[];
  startedAtMs: number;
  windowEndsAtMs: number;
  respondedEmote: CalloutEmote | null;
  wasWrong: boolean;
}

export interface CrowdConfig {
  totalRounds: 1 | 3;
  huntSeconds: CrowdHuntSeconds;
  /** Per-Seeker starting & max hearts (individual per Seeker, not shared!). */
  maxStrikes: number;
  venueOverride?: CrowdVenueId | "random";
}

export interface CrowdPlayerStats {
  score: number;
  captures: number;
  falseArrests: number;
  escapes: number;
  timesJailed: number;
  survivalMs: number;
  roundsAsSeeker: number;
  roundsAsHider: number;
}

export interface CrowdPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  avatarConfig?: AvatarConfig;
  role: CrowdRole;
  actorId: string;
  disguiseIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  inputDx: number;
  inputDy: number;
  wantSprint: boolean;
  facing: Direction;
  isMoving: boolean;
  sprinting: boolean;
  sprintEnergy: number; // 0..100
  sprintLockedUntilMs: number;
  captureCooldownMs: number;
  /** Individual Seeker Hearts (0 for Hiders). Hitting 0 marks Seeker Off-Duty! */
  hearts: number;
  maxHearts: number;
  eliminated: boolean;
  /** Per-Seeker Café Callout cooldown in ms */
  calloutCooldownMs: number;
  /** Active Callout prompt state for Hiders caught inside a Callout ring */
  activeCalloutId: string | null;
  calloutResponseEmote: CalloutEmote | null;
  calloutWrong: boolean;
  calloutEmoteExpiresAtMs: number;
  calloutButtonOrder: CalloutEmote[];
  activity: BlendActivity;
  activitySpotId: string | null;
  jailed: boolean;
  jailedAtMs: number | null;
  speechBubble: { text: string; expiresAtMs: number } | null;
  tasks: CrowdHiderTask[];
  activeTaskId: string | null;
  currentRoomName: string;
  campAnchorX: number;
  campAnchorY: number;
  timeSinceTaskOrRoomMs: number;
  antiCampNextBubbleMs: number;
  lastSprintTrailMs: number;
  lastMoveSeq?: number;
  clientPosTickSynced?: boolean;
  moveBudgetTiles?: number;
  stats: CrowdPlayerStats;
}

export interface CrowdNpc {
  actorId: string;
  disguiseIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Direction;
  isMoving: boolean;
  activity: BlendActivity;
  activitySpotId: string | null;
  state: "stroll" | "activity" | "pause";
  stateTimerMs: number;
  path: Array<{ x: number; y: number }>;
  targetSpotId: string | null;
  speechBubble: { text: string; expiresAtMs: number } | null;
  /** Permanently marked innocent for all Seekers after any false arrest this round */
  clearedBySeekers: boolean;
  /** Frozen until this elapsedMs during a Café Callout */
  frozenUntilMs: number;
  calloutEmote: CalloutEmote | null;
  calloutTriggerAtMs: number;
  calloutEmoteExpiresAtMs: number;
}

export interface RoundSummary {
  roundNumber: number;
  venueId: CrowdVenueId;
  mapTier: CrowdMapTier;
  venueName: string;
  winner: "seekers" | "hiders";
  reason: "all_jailed" | "time_up" | "out_of_strikes" | "tasks_completed";
  seekerIds: string[];
  escapedHiderIds: string[];
  jailedHiderIds: string[];
  strikesRemaining: number;
}

export interface CrowdHuntState {
  seed: number;
  rngState: number;
  config: CrowdConfig;
  phase: CrowdPhase;
  roundNumber: number;
  totalRounds: number;
  venueOrder: CrowdVenueId[];
  venueId: CrowdVenueId;
  mapTier: CrowdMapTier;
  elapsedMs: number;
  phaseRemainingMs: number;
  /** Aggregate remaining Hearts across active Seekers */
  strikesRemaining: number;
  /** Aggregate max Hearts across all Seekers in the round */
  maxStrikes: number;
  guestPool: AvatarConfig[];
  players: CrowdPlayer[];
  npcs: CrowdNpc[];
  activeCallouts: CrowdActiveCallout[];
  roomClues: CrowdRoomClue[];
  sprintTrails: CrowdSprintTrail[];
  nextLastCallAtRemainingMs: number;
  /** Stable per-round shuffled actor order so public feed leaks zero ordering hints */
  actorOrder: string[];
  lastRoundSummary: RoundSummary | null;
  roundHistory: RoundSummary[];
  log: Array<{ id: string; text: string; atMs: number }>;
}

/**
 * Unified actor record exposed to all clients & TV spectators.
 * Free Hiders and NPCs both carry `kind: "guest"` with opaque `actorId`
 * so Seekers and network inspection can never distinguish them by metadata!
 */
export interface PublicCrowdActor {
  actorId: string;
  kind: "seeker" | "guest" | "jailed";
  disguiseIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Direction;
  isMoving: boolean;
  sprinting: boolean;
  activity: BlendActivity;
  speechBubble: string | null;
  calloutEmote?: CalloutEmote | null;
  calloutWrong?: boolean;
  /** Only populated for active Seekers */
  hearts?: number;
  maxHearts?: number;
  /** Only populated for Seekers, already-jailed Hiders, or post-round reveals */
  displayName?: string;
  userId?: string;
  avatarConfig?: AvatarConfig;
  revealedRole?: CrowdRole;
}

export interface PublicPlayerScoreRow {
  userId: string;
  displayName: string;
  seatIndex: number;
  role: CrowdRole;
  jailed: boolean;
  hearts: number;
  maxHearts: number;
  eliminated: boolean;
  score: number;
  captures: number;
  escapes: number;
  falseArrests: number;
  survivalSec: number;
}

export interface CrowdPublicState {
  phase: CrowdPhase;
  roundNumber: number;
  totalRounds: number;
  venueId: CrowdVenueId;
  mapTier: CrowdMapTier;
  venueName: string;
  venueSubtitle: string;
  elapsedMs: number;
  phaseRemainingMs: number;
  strikesRemaining: number;
  maxStrikes: number;
  hidersTotal: number;
  hidersJailed: number;
  teamTasksCompleted: number;
  teamTasksTotal: number;
  guestPool: AvatarConfig[];
  actors: PublicCrowdActor[];
  activeCallouts: CrowdActiveCallout[];
  roomClues: CrowdRoomClue[];
  sprintTrails: CrowdSprintTrail[];
  scoreboard: PublicPlayerScoreRow[];
  lastRoundSummary: RoundSummary | null;
  log: Array<{ id: string; text: string; atMs: number }>;
}

export interface CrowdPrivateState {
  myUserId: string;
  myActorId: string;
  myRole: CrowdRole;
  myJailed: boolean;
  myHearts: number;
  myMaxHearts: number;
  myEliminated: boolean;
  myCalloutCooldownMs: number;
  myDisguiseIndex: number;
  mySprintEnergy: number;
  myCaptureCooldownMs: number;
  myActivity: BlendActivity;
  nearbyActivitySpotId: string | null;
  nearbyActivityKind: Exclude<BlendActivity, "none"> | null;
  fellowHiderActorIds: string[];
  /** Strictly Seeker-only intel: NPCs permanently cleared after a wrong grab */
  clearedNpcActorIds: string[];
  /** Strictly Hider-only prompt when standing inside an active Café Callout ring */
  activeCalloutPrompt: CrowdActiveCalloutPrompt | null;
  myTasks: CrowdHiderTask[];
  activeTaskId: string | null;
  lastAckSeq?: number;
}

export const CrowdClientActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("MOVE_INPUT"),
    dx: z.number().min(-1).max(1),
    dy: z.number().min(-1).max(1),
    sprint: z.boolean().optional(),
    x: z.number().finite().min(0).max(60).optional(),
    y: z.number().finite().min(0).max(60).optional(),
    seq: z.number().int().min(0).max(1_000_000_000).optional(),
  }),
  z.object({
    type: z.literal("BLEND_ACTION"),
    activity: z.enum(["auto", "sit", "sip", "browse", "wave", "none"]).optional(),
  }),
  z.object({
    type: z.literal("CAPTURE"),
    targetActorId: z.string().min(1).max(32).optional(),
  }),
  z.object({
    type: z.literal("CALLOUT"),
    emote: z.enum(["wave", "sip", "hum", "cheer"]),
  }),
  z.object({
    type: z.literal("CALLOUT_EMOTE"),
    calloutId: z.string().min(1).max(48),
    emote: z.enum(["wave", "sip", "hum", "cheer"]),
  }),
  z.object({
    type: z.literal("EMOTE_BUBBLE"),
    text: z.string().min(1).max(32),
  }),
]);

export type CrowdClientAction = z.infer<typeof CrowdClientActionSchema>;

export type CrowdAction =
  | CrowdClientAction
  | { type: "TICK"; dtMs: number };

export type CrowdEvent =
  | { type: "HUNT_STARTED"; roundNumber: number; venueId: CrowdVenueId }
  | {
      type: "HIDER_CAPTURED";
      seekerId: string;
      seekerName: string;
      hiderId: string;
      hiderName: string;
      x: number;
      y: number;
      timeBonusMs: number;
      heartRestored?: boolean;
      seekerHearts?: number;
      seekerMaxHearts?: number;
    }
  | {
      type: "TASK_COMPLETED";
      hiderId?: string;
      taskId: string;
      tasksCompleted: number;
      tasksTotal: number;
      roomName?: string;
      roomX?: number;
      roomY?: number;
    }
  | {
      type: "FALSE_ARREST";
      seekerId: string;
      seekerName: string;
      npcActorId: string;
      strikesRemaining: number;
      seekerHeartsRemaining?: number;
      seekerMaxHearts?: number;
      seekerEliminated?: boolean;
      x: number;
      y: number;
    }
  | {
      type: "CALLOUT_TRIGGERED";
      calloutId: string;
      seekerId: string;
      seekerName: string;
      emote: CalloutEmote;
      x: number;
      y: number;
      radius: number;
    }
  | {
      type: "CALLOUT_WRONG";
      calloutId: string;
      actorId: string;
      x: number;
      y: number;
    }
  | {
      type: "SEEKER_ELIMINATED";
      seekerId: string;
      seekerName: string;
      remainingSeekers: number;
    }
  | {
      type: "ROOM_CLUE";
      clue: CrowdRoomClue;
    }
  | { type: "ROUND_ENDED"; summary: RoundSummary }
  | { type: "MATCH_FINISHED"; winnerIds: string[] };

export const CROWD_QUICK_LINES = [
  "Nothing to see here!",
  "Just sipping my latte...",
  "Suspicious footsteps!",
  "Check the back room!",
  "That guest moved weird!",
  "Free me from jail!",
] as const;

export const CROWD_MAX_PLAYERS = 16;
export const CROWD_MAX_STRIKES = 6;
export const CROWD_DEFAULT_HUNT_SECONDS: CrowdHuntSeconds = 135;
export const CROWD_CAPTURE_TIME_BONUS_MS = 20_000;
export const CROWD_CAPTURE_TIME_CAP_OVERAGE_MS = 40_000;
export const CROWD_CALLOUT_RADIUS = 6.5; // tiles
export const CROWD_CALLOUT_FREEZE_MS = 3_500;
export const CROWD_CALLOUT_WINDOW_MS = 2_200;
export const CROWD_CALLOUT_COOLDOWN_MS = 20_000;
export const CROWD_ROOM_CLUE_MS = 4_000;
export const CROWD_SPRINT_TRAIL_MS = 1_500;
export const CROWD_LAST_CALL_START_MS = 30_000;
export const CROWD_LAST_CALL_INTERVAL_MS = 10_000;
export const CROWD_MIN_ACTOR_SEPARATION = 0.62; // tiles
export const CROWD_SPOT_OCCUPANCY_RADIUS = 0.65; // tiles
export const CROWD_TASKS_PER_HIDER = 3;
export const CROWD_TASK_REQUIRED_MS = 4_000;
export const CROWD_TASK_RANGE = 1.15; // tiles
export const CROWD_TASK_POINTS = 45;
export const CROWD_ANTI_CAMP_THRESHOLD_MS = 20_000;
export const CROWD_ANTI_CAMP_RADIUS = 3.0; // tiles
export const CROWD_ANTI_CAMP_REPEAT_MS = 12_000;
export const CROWD_HEAD_START_MS = 7_000;
export const CROWD_ROUND_END_MS = 7_500;
export const CROWD_TILE_SIZE = 48;
export const CROWD_COLS = 28;
export const CROWD_ROWS = 18;
export const CROWD_WALK_SPEED = 3.15; // tiles/sec — identical for NPCs and walking Hiders!
export const CROWD_SEEKER_WALK_SPEED = 3.45;
export const CROWD_HIDER_SPRINT_SPEED = 5.0;
export const CROWD_SEEKER_SPRINT_SPEED = 5.35;
export const CROWD_CAPTURE_RANGE = 1.65; // tiles
