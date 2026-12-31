import { z } from "zod";
import type { AvatarConfig } from "@tablefolk/shared";

export type NightTrialMode = "classic" | "chaos";
export type NightTrialFaction = "town" | "syndicate" | "neutral";

export type NightTrialRoleId =
  | "inspector"
  | "tracker"
  | "healer"
  | "bodyguard"
  | "warden"
  | "distractor"
  | "mayor"
  | "boss"
  | "enforcer"
  | "framer"
  | "trickster"
  | "lone_wolf";

export type NightTrialPhase =
  | "ROLE_REVEAL"
  | "NIGHT"
  | "DAWN_REVEAL"
  | "DISCUSSION"
  | "VOTING"
  | "TRIAL_DEFENSE"
  | "JUDGEMENT"
  | "LAST_WORDS"
  | "EXILE_REVEAL"
  | "FINISHED";

export type VerdictChoice = "guilty" | "innocent" | "abstain";
export type NightSubAction = "frame" | "hush" | "banish" | "spare";

export type EliminationReason =
  | "syndicate_ambush"
  | "lone_wolf_ambush"
  | "bodyguard_intercept"
  | "warden_banish"
  | "exiled"
  | "trickster_haunt";

export type NightTrialChatChannel = "square" | "syndicate" | "jail" | "ghost";

export interface NightTrialConfig {
  mode: NightTrialMode;
  discussionSeconds: number;
  nightSeconds: number;
  isTutorial?: boolean;
}

export interface NightTrialRoleMeta {
  id: NightTrialRoleId;
  name: string;
  faction: NightTrialFaction;
  emoji: string;
  shortTag: string;
  summary: string;
  abilityHint: string;
  hasNightTarget: boolean;
  canSelfTarget: boolean;
  canTargetAllies: boolean;
  baseDefense: 0 | 1 | 2; // 0=None, 1=Basic, 2=Powerful
  suspiciousToInspector: boolean;
  roleblockImmune: boolean;
}

export interface NightFeedbackItem {
  id: string;
  night: number;
  text: string;
  tone: "info" | "alert" | "good" | "secret";
  /** Optional 1-tap structured casebook line the player can add directly to their notebook. */
  suggestedCasebookLine?: string;
}

export interface DawnEliminationRecord {
  userId: string;
  displayName: string;
  role: NightTrialRoleId;
  faction: NightTrialFaction;
  reason: EliminationReason;
  headline: string;
  publicCasebook: string[];
  customNote: string;
}

export interface NightTrialPlayerStats {
  nightsSurvived: number;
  cluesFound: number;
  savesMade: number;
  eliminationsCaused: number;
  correctAccusations: number;
  correctGhostBets: number;
  tricksterExiled: boolean;
}

export interface NightTrialPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  avatarConfig?: AvatarConfig;
  role: NightTrialRoleId;
  faction: NightTrialFaction;
  alive: boolean;
  eliminatedDay: number | null;
  eliminatedReason: EliminationReason | null;
  mayorRevealed: boolean;
  hushedUntilEndOfDay: number | null;
  selfHealsLeft: number;
  banishesLeft: number;
  banishLocked: boolean;
  /** Structured Casebook (Last Will) lines (max 12 lines). */
  casebookLines: string[];
  /** Optional short summary note on Casebook (max 180 chars). */
  customNote: string;
  /** Private night feedback log (never leaked to public state). */
  nightFeedback: NightFeedbackItem[];
  /** Selected night ability target for the current Night. */
  nightTargetId: string | null;
  /** Optional sub-action (Framer: frame|hush, Warden: banish|spare). */
  nightSubAction: NightSubAction | null;
  /** Warden's chosen detainee for the upcoming Night (picked during Day). */
  dayDetainTargetId: string | null;
  /** Eliminated player's Ghost Bet predictions (up to 2 living suspect userIds). */
  ghostBetIds: string[];
  stats: NightTrialPlayerStats;
}

export interface TrialState {
  accusedId: string;
  accusedName: string;
  verdicts: Record<string, VerdictChoice>;
  guiltyVotes: number;
  innocentVotes: number;
  abstainVotes: number;
  outcome: "guilty" | "innocent" | null;
  /** Living voters who cast Guilty (used if accused was Trickster to select Haunt target). */
  guiltyVoterIds: string[];
}

export interface NightTrialLogEntry {
  id: string;
  day: number;
  phase: NightTrialPhase;
  text: string;
  tone: "neutral" | "dawn" | "trial" | "exile" | "gold";
}

export interface NightTrialState {
  config: NightTrialConfig;
  rngSeed: number;
  dayNumber: number; // 1, 2, 3...
  phase: NightTrialPhase;
  phaseDurationSec: number;
  players: NightTrialPlayer[];
  /** Active night detainee held by Warden (private to Warden + detainee). */
  jailedUserId: string | null;
  jailerUserId: string | null;
  /** Accusation votes during VOTING: voterUserId -> accusedUserId. */
  accusationVotes: Record<string, string>;
  /** Number of trials already held today (max 2 per Day). */
  trialsToday: number;
  activeTrial: TrialState | null;
  /** Most recent Dawn eliminations for the Morning Gazette reveal. */
  lastDawnEliminations: DawnEliminationRecord[];
  /** Most recent exiled suspect for the Exile Reveal stage. */
  lastExiled: DawnEliminationRecord | null;
  /** Tricksters who successfully got exiled by the town. */
  tricksterWinnerIds: string[];
  /** Pending Trickster haunt: tricksterUserId -> eligible guilty voter userIds. */
  pendingHaunts: Record<string, string[]>;
  /** Fast-forward ready votes for the current phase. */
  readyNextIds: string[];
  /** Winning primary faction(s) once FINISHED. */
  winningFaction: NightTrialFaction | "draw" | null;
  winnerIds: string[];
  winHeadline: string | null;
  log: NightTrialLogEntry[];
}

export interface NightTrialPublicPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  avatarConfig?: AvatarConfig;
  alive: boolean;
  eliminatedDay: number | null;
  eliminatedReason: EliminationReason | null;
  mayorRevealed: boolean;
  /** Null while alive (unless Mayor revealed or game FINISHED). */
  revealedRole: NightTrialRoleId | null;
  revealedFaction: NightTrialFaction | null;
  /** Only populated once eliminated or when game FINISHED. */
  publicCasebook: string[] | null;
  publicCustomNote: string | null;
  /** Number of accusation votes currently against this player during VOTING. */
  accusationCount: number;
  /** Whether this player has submitted a vote/ready action in the current phase (no secret revealed). */
  hasActed: boolean;
}

export interface NightTrialPublicState {
  config: NightTrialConfig;
  dayNumber: number;
  phase: NightTrialPhase;
  phaseDurationSec: number;
  /** Role deck counts (anonymous roster summary so players can deduce claims!). */
  roleDeckSummary: Array<{
    label: string;
    faction: NightTrialFaction;
    count: number;
  }>;
  players: NightTrialPublicPlayer[];
  aliveCount: number;
  votesNeededForTrial: number;
  accusationVotes: Record<string, string>;
  trialsToday: number;
  activeTrial: {
    accusedId: string;
    accusedName: string;
    votedUserIds: string[];
    /** Revealed only during LAST_WORDS / EXILE_REVEAL after Judgement resolves! */
    verdictsRevealed: Record<string, VerdictChoice> | null;
    guiltyVotes: number;
    innocentVotes: number;
    abstainVotes: number;
    outcome: "guilty" | "innocent" | null;
  } | null;
  lastDawnEliminations: DawnEliminationRecord[];
  lastExiled: DawnEliminationRecord | null;
  readyNextCount: number;
  readyNextNeeded: number;
  winningFaction: NightTrialFaction | "draw" | null;
  winnerIds: string[];
  winHeadline: string | null;
  log: NightTrialLogEntry[];
}

export interface NightTrialPrivateState {
  userId: string;
  role: NightTrialRoleId;
  faction: NightTrialFaction;
  alive: boolean;
  isHushedToday: boolean;
  mayorRevealed: boolean;
  selfHealsLeft: number;
  banishesLeft: number;
  banishLocked: boolean;
  syndicateTeammates: Array<{
    userId: string;
    displayName: string;
    role: NightTrialRoleId;
    alive: boolean;
  }>;
  casebookLines: string[];
  customNote: string;
  nightFeedback: NightFeedbackItem[];
  nightTargetId: string | null;
  nightSubAction: NightSubAction | null;
  dayDetainTargetId: string | null;
  isJailedTonight: boolean;
  jailedPrisoner: { userId: string; displayName: string } | null;
  hauntCandidates: Array<{ userId: string; displayName: string }>;
  ghostBetIds: string[];
  myAccusationTargetId: string | null;
  myVerdict: VerdictChoice | null;
  hasReadiedNext: boolean;
}

export type NightTrialDisplayState = NightTrialPublicState & {
  privateState: NightTrialPrivateState | null;
};

export interface NightTrialChatEntry {
  id: string;
  channel: NightTrialChatChannel;
  senderUserId: string;
  senderName: string;
  message: string;
  day: number;
  phase: NightTrialPhase;
  isSystem?: boolean;
  createdAt: string;
}

export const NightTrialActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("SET_NIGHT_TARGET"),
    targetUserId: z.string().min(1).max(64).nullable(),
    subAction: z.enum(["frame", "hush", "banish", "spare"]).optional(),
  }),
  z.object({
    type: z.literal("WARDEN_SELECT_DETAINEE"),
    targetUserId: z.string().min(1).max(64).nullable(),
  }),
  z.object({
    type: z.literal("MAYOR_REVEAL"),
  }),
  z.object({
    type: z.literal("ACCUSE_VOTE"),
    targetUserId: z.string().min(1).max(64).nullable(),
  }),
  z.object({
    type: z.literal("CAST_VERDICT"),
    verdict: z.enum(["guilty", "innocent", "abstain"]),
  }),
  z.object({
    type: z.literal("UPDATE_CASEBOOK"),
    lines: z.array(z.string().max(120)).max(12),
    customNote: z.string().max(180).optional(),
  }),
  z.object({
    type: z.literal("SET_GHOST_BET"),
    targetUserIds: z.array(z.string().min(1).max(64)).max(2),
  }),
  z.object({
    type: z.literal("READY_NEXT"),
  }),
]);

export type NightTrialAction = z.infer<typeof NightTrialActionSchema>;

export type NightTrialEvent =
  | { type: "PHASE_CHANGED"; phase: NightTrialPhase; dayNumber: number }
  | { type: "DAWN_RESOLVED"; eliminations: DawnEliminationRecord[] }
  | { type: "MAYOR_REVEALED"; userId: string; displayName: string }
  | { type: "TRIAL_STARTED"; accusedId: string; accusedName: string }
  | { type: "VERDICT_RESOLVED"; accusedId: string; outcome: "guilty" | "innocent"; guilty: number; innocent: number }
  | { type: "PLAYER_EXILED"; record: DawnEliminationRecord; tricksterWon: boolean }
  | { type: "GAME_FINISHED"; winningFaction: NightTrialFaction | "draw"; winnerIds: string[]; headline: string };
