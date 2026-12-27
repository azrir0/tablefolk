import { z } from "zod";

export const CHROMA_COLORS = ["crimson", "cobalt", "emerald", "amber"] as const;
export type ChromaColor = (typeof CHROMA_COLORS)[number];
export type ChromaCardColor = ChromaColor | "wild";

export const CHROMA_NUMBERS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
export type ChromaNumberValue = (typeof CHROMA_NUMBERS)[number];
export type ChromaActionValue = "skip" | "reverse" | "draw2";
export type ChromaWildValue = "wild" | "wild4";
export type ChromaCardValue = ChromaNumberValue | ChromaActionValue | ChromaWildValue;

export const MAX_STACK_PENALTY = 12;
export const DEFAULT_TARGET_SCORE = 150;

export interface ChromaColorMeta {
  id: ChromaColor;
  name: string;
  symbol: string;
  shapeLabel: string;
  hex: string;
  darkHex: string;
}

/**
 * 100% colorblind-friendly palette: every color pairs with a distinct geometric corner symbol!
 */
export const CHROMA_COLOR_META: Record<ChromaColor, ChromaColorMeta> = {
  crimson: {
    id: "crimson",
    name: "Crimson",
    symbol: "◆",
    shapeLabel: "Diamond",
    hex: "#D9443C",
    darkHex: "#9F2A24",
  },
  cobalt: {
    id: "cobalt",
    name: "Cobalt",
    symbol: "●",
    shapeLabel: "Circle",
    hex: "#2563EB",
    darkHex: "#1B46A8",
  },
  emerald: {
    id: "emerald",
    name: "Emerald",
    symbol: "▲",
    shapeLabel: "Triangle",
    hex: "#1E8E5A",
    darkHex: "#14633E",
  },
  amber: {
    id: "amber",
    name: "Amber",
    symbol: "★",
    shapeLabel: "Star",
    hex: "#D98A12",
    darkHex: "#9C5F08",
  },
};

export interface ChromaCard {
  id: string;
  color: ChromaCardColor;
  value: ChromaCardValue;
}

export type ChromaMatchMode = "quick" | "classic150";
export type ChromaDirection = 1 | -1; // 1 = clockwise, -1 = counter-clockwise
export type ChromaPendingDrawType = "draw2" | "wild4";

export type ChromaPhase =
  | "PLAY_OR_DRAW"
  | "DRAWN_CARD_DECISION"
  | "CHOOSE_SWAP_TARGET"
  | "WILD4_CHALLENGE"
  | "ROUND_END"
  | "FINISHED";

export interface ChromaConfig {
  mode?: ChromaMatchMode;
  targetScore?: number;
  stacking?: boolean;
  sevenZero?: boolean;
  turnSeconds?: number;
}

export interface ChromaHouseRules {
  mode: ChromaMatchMode;
  targetScore: number;
  stacking: boolean;
  sevenZero: boolean;
  twoPlayerReverseIsSkip: boolean;
  maxStackPenalty: number;
  turnSeconds: number;
}

export interface ChromaPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  hand: ChromaCard[];
  score: number;
  roundsWon: number;
  calledChroma: boolean;
  chromaArmed: boolean;
}

export interface Wild4ChallengeContext {
  offenderId: string;
  offenderName: string;
  victimId: string;
  previousColor: ChromaColor;
  chosenColor: ChromaColor;
  wasGuilty: boolean;
  challengeable: boolean;
  basePenalty: number;
}

export interface PublicWild4ChallengeInfo {
  offenderId: string;
  offenderName: string;
  victimId: string;
  previousColor: ChromaColor;
  chosenColor: ChromaColor;
  challengeable: boolean;
  basePenalty: number;
}

export interface Wild4ResolutionBanner {
  challengerId: string;
  challengerName: string;
  offenderId: string;
  offenderName: string;
  guilty: boolean;
  previousColor: ChromaColor;
  cardsDrawn: number;
  penaltyDrawerId: string;
  penaltyDrawerName: string;
}

export interface ChromaRoundPlayerBreakdown {
  userId: string;
  displayName: string;
  cardsLeft: number;
  handPoints: number;
  totalScore: number;
}

export interface ChromaRoundRecord {
  roundNumber: number;
  winnerId: string;
  winnerName: string;
  pointsEarned: number;
  breakdown: ChromaRoundPlayerBreakdown[];
}

export interface ChromaLogEntry {
  id: string;
  roundNumber: number;
  text: string;
  tone: "neutral" | "crimson" | "cobalt" | "emerald" | "amber" | "gold" | "alert";
}

export interface ChromaState {
  rules: ChromaHouseRules;
  rngSeed: number;
  roundNumber: number;
  roundStarterIndex: number;
  turnNumber: number;
  phase: ChromaPhase;
  players: ChromaPlayer[];
  currentPlayerIndex: number;
  direction: ChromaDirection;
  drawPile: ChromaCard[];
  discardPile: ChromaCard[];
  activeColor: ChromaColor;
  pendingDrawCount: number;
  pendingDrawType: ChromaPendingDrawType | null;
  drawnCardId: string | null;
  wild4Context: Wild4ChallengeContext | null;
  lastWild4Resolution: Wild4ResolutionBanner | null;
  chromaVulnerablePlayerId: string | null;
  roundHistory: ChromaRoundRecord[];
  lastRoundWinnerId: string | null;
  winnerId: string | null;
  log: ChromaLogEntry[];
}

export interface ChromaPublicPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  cardCount: number;
  score: number;
  roundsWon: number;
  isCurrentTurn: boolean;
  calledChroma: boolean;
  isChromaVulnerable: boolean;
}

export interface ChromaPublicState {
  rules: ChromaHouseRules;
  roundNumber: number;
  turnNumber: number;
  phase: ChromaPhase;
  playerCount: number;
  currentPlayerId: string;
  direction: ChromaDirection;
  drawPileCount: number;
  discardCount: number;
  topCard: ChromaCard;
  previousDiscardCard: ChromaCard | null;
  activeColor: ChromaColor;
  pendingDrawCount: number;
  pendingDrawType: ChromaPendingDrawType | null;
  wild4Info: PublicWild4ChallengeInfo | null;
  lastWild4Resolution: Wild4ResolutionBanner | null;
  chromaVulnerablePlayerId: string | null;
  players: ChromaPublicPlayer[];
  roundHistory: ChromaRoundRecord[];
  lastRoundWinnerId: string | null;
  winnerId: string | null;
  log: ChromaLogEntry[];
}

export interface ChromaPrivateState {
  playerId: string;
  hand: ChromaCard[];
  playableCardIds: string[];
  drawnCard: ChromaCard | null;
  isMyTurn: boolean;
  canPlayCard: boolean;
  canDrawCard: boolean;
  canAcceptPenalty: boolean;
  canChallengeWild4: boolean;
  canStackWild4: boolean;
  canChooseSwapTarget: boolean;
  canPlayDrawnCard: boolean;
  canPassAfterDraw: boolean;
  canArmChroma: boolean;
  chromaArmed: boolean;
  canCallChroma: boolean;
  canCatchChroma: boolean;
  catchablePlayerId: string | null;
  canStartNextRound: boolean;
}

export interface ChromaDisplayState {
  phase: ChromaPhase;
  mode: ChromaMatchMode;
  roundNumber: number;
  activeColor: ChromaColor;
  direction: ChromaDirection;
  pendingDrawCount: number;
  winnerId: string | null;
}

export type ChromaEvent =
  | {
      type: "CARD_PLAYED";
      playerId: string;
      card: ChromaCard;
      activeColor: ChromaColor;
      pendingDrawCount: number;
    }
  | {
      type: "CARD_DRAWN";
      playerId: string;
      count: number;
      playableDrawn: boolean;
    }
  | { type: "TURN_PASSED"; playerId: string }
  | { type: "DIRECTION_REVERSED"; direction: ChromaDirection; actedAsSkip: boolean }
  | { type: "PLAYER_SKIPPED"; skippedPlayerId: string }
  | {
      type: "PENALTY_DRAWN";
      playerId: string;
      count: number;
      drawType: ChromaPendingDrawType;
    }
  | {
      type: "WILD4_CHALLENGED";
      challengerId: string;
      offenderId: string;
      guilty: boolean;
      penaltyDrawerId: string;
      cardsDrawn: number;
      previousColor: ChromaColor;
    }
  | {
      type: "HANDS_SWAPPED";
      actorId: string;
      targetId: string;
      actorNewCount: number;
      targetNewCount: number;
    }
  | { type: "HANDS_ROTATED"; direction: ChromaDirection }
  | { type: "CHROMA_ARMED"; playerId: string }
  | { type: "CHROMA_CALLED"; playerId: string }
  | { type: "CHROMA_CAUGHT"; catcherId: string; targetId: string; penaltyCards: number }
  | { type: "DECK_RESHUFFLED"; newDrawPileCount: number }
  | { type: "ROUND_WON"; roundNumber: number; winnerId: string; pointsEarned: number }
  | { type: "ROUND_STARTED"; roundNumber: number }
  | { type: "GAME_FINISHED"; winnerId: string; finalScore: number };

const ChromaColorZod = z.enum(["crimson", "cobalt", "emerald", "amber"]);

export const ChromaActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("PLAY_CARD"),
    cardId: z.string().min(1),
    chosenColor: ChromaColorZod.optional(),
    callChroma: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("DRAW_CARD"),
  }),
  z.object({
    type: z.literal("PLAY_DRAWN_CARD"),
    chosenColor: ChromaColorZod.optional(),
    callChroma: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("PASS_AFTER_DRAW"),
  }),
  z.object({
    type: z.literal("ACCEPT_PENALTY"),
  }),
  z.object({
    type: z.literal("CHALLENGE_WILD4"),
  }),
  z.object({
    type: z.literal("CHOOSE_SWAP_TARGET"),
    targetPlayerId: z.string().min(1),
  }),
  z.object({
    type: z.literal("CALL_CHROMA"),
  }),
  z.object({
    type: z.literal("CATCH_CHROMA"),
  }),
  z.object({
    type: z.literal("START_NEXT_ROUND"),
  }),
]);

export type ChromaAction = z.infer<typeof ChromaActionSchema>;

export const CHROMA_QUICK_LINES = [
  "CHROMA!! Watch out!",
  "Stack it back!!",
  "I smell a Wild +4 bluff...",
  "Nice Reverse — right back at you!",
  "7-0 Chaos time! Hold onto your cards!",
  "Wait — did you forget to call CHROMA?!",
  "Top-decked the exact color I needed!",
  "Good game! Rematch?",
] as const;
