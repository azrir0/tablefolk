import { z } from "zod";

export const PROPERTY_COLORS = [
  "brown",
  "light_blue",
  "pink",
  "orange",
  "red",
  "yellow",
  "green",
  "dark_blue",
  "railroad",
  "utility",
] as const;

export type PropertyColor = (typeof PROPERTY_COLORS)[number];

export const PropertyColorSchema = z.enum(PROPERTY_COLORS);

export interface PropertyColorMeta {
  color: PropertyColor;
  label: string;
  shortLabel: string;
  setSize: number;
  rentLadder: readonly number[];
  hex: string;
  lightHex: string;
  textHex: string;
}

export const PROPERTY_COLOR_META: Record<PropertyColor, PropertyColorMeta> = {
  brown: {
    color: "brown",
    label: "Chestnut Row",
    shortLabel: "Brown",
    setSize: 2,
    rentLadder: [1, 2],
    hex: "#7C4D34",
    lightHex: "#F4E7DE",
    textHex: "#FFFFFF",
  },
  light_blue: {
    color: "light_blue",
    label: "Skyline Terrace",
    shortLabel: "Lt Blue",
    setSize: 3,
    rentLadder: [1, 2, 3],
    hex: "#5AA9D6",
    lightHex: "#E7F4FC",
    textHex: "#173244",
  },
  pink: {
    color: "pink",
    label: "Rose Arcade",
    shortLabel: "Pink",
    setSize: 3,
    rentLadder: [1, 2, 4],
    hex: "#C95B8B",
    lightHex: "#FCEBF2",
    textHex: "#FFFFFF",
  },
  orange: {
    color: "orange",
    label: "Saffron Market",
    shortLabel: "Orange",
    setSize: 3,
    rentLadder: [1, 3, 5],
    hex: "#DF7A2E",
    lightHex: "#FEF1E4",
    textHex: "#FFFFFF",
  },
  red: {
    color: "red",
    label: "Crimson Gardens",
    shortLabel: "Red",
    setSize: 3,
    rentLadder: [2, 3, 6],
    hex: "#C73E3A",
    lightHex: "#FDEAE9",
    textHex: "#FFFFFF",
  },
  yellow: {
    color: "yellow",
    label: "Marigold Wharf",
    shortLabel: "Yellow",
    setSize: 3,
    rentLadder: [2, 4, 6],
    hex: "#DDA625",
    lightHex: "#FEF7DE",
    textHex: "#3B2B26",
  },
  green: {
    color: "green",
    label: "Emerald Cloister",
    shortLabel: "Green",
    setSize: 3,
    rentLadder: [2, 4, 7],
    hex: "#2E7D5B",
    lightHex: "#E6F4EC",
    textHex: "#FFFFFF",
  },
  dark_blue: {
    color: "dark_blue",
    label: "Sapphire Heights",
    shortLabel: "Dk Blue",
    setSize: 2,
    rentLadder: [3, 8],
    hex: "#2B4A8B",
    lightHex: "#E8EEF9",
    textHex: "#FFFFFF",
  },
  railroad: {
    color: "railroad",
    label: "Grand Rail",
    shortLabel: "Rail",
    setSize: 4,
    rentLadder: [1, 2, 3, 4],
    hex: "#3A3735",
    lightHex: "#EFECE9",
    textHex: "#FFFFFF",
  },
  utility: {
    color: "utility",
    label: "Guild Works",
    shortLabel: "Utility",
    setSize: 2,
    rentLadder: [1, 2],
    hex: "#6F8F72",
    lightHex: "#EDF4EE",
    textHex: "#FFFFFF",
  },
};

export type GildedCardKind =
  | "CASH"
  | "PROPERTY"
  | "WILD_DUAL"
  | "WILD_RAINBOW"
  | "PASS_GO"
  | "RENT_DUAL"
  | "RENT_WILD"
  | "DOUBLE_RENT"
  | "DEBT_COLLECTOR"
  | "BIRTHDAY"
  | "SLY_DEAL"
  | "FORCED_DEAL"
  | "DEAL_BREAKER"
  | "NO_DEAL"
  | "BOUTIQUE"
  | "GRAND_VILLA";

export interface GildedCard {
  id: string;
  kind: GildedCardKind;
  name: string;
  value: number; // Monetary value in $M (0 for Rainbow Wild)
  description: string;
  /** For PROPERTY */
  color?: PropertyColor;
  /** For WILD_DUAL and RENT_DUAL */
  colors?: [PropertyColor, PropertyColor];
}

export interface PropertySetPile {
  color: PropertyColor;
  cards: GildedCard[];
  boutiqueCard: GildedCard | null;
  villaCard: GildedCard | null;
}

export interface GildedPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  hand: GildedCard[];
  bank: GildedCard[];
  sets: Partial<Record<PropertyColor, PropertySetPile>>;
}

export type GildedPhase =
  | "PLAY_CARDS"
  | "AWAITING_REACTION"
  | "AWAITING_PAYMENT"
  | "DISCARD_EXCESS"
  | "FINISHED";

export type PendingActionKind =
  | "RENT"
  | "DEBT_COLLECTOR"
  | "BIRTHDAY"
  | "SLY_DEAL"
  | "FORCED_DEAL"
  | "DEAL_BREAKER";

export interface CounterChainEntry {
  playerId: string;
  playerName: string;
  cardId: string;
}

export interface PendingAction {
  id: string;
  kind: PendingActionKind;
  sourcePlayerId: string;
  sourceCardName: string;
  currentTargetId: string;
  remainingTargetIds: string[];
  /** Player currently deciding in AWAITING_REACTION (toggles between target & attacker) */
  responderId: string;
  /** Odd length => action currently BLOCKED; Even length => action currently ACTIVE */
  counterChain: CounterChainEntry[];
  amountOwed: number;
  rentColor?: PropertyColor;
  doubleCount?: number;
  targetPropertyCardId?: string;
  targetPropertyColor?: PropertyColor;
  targetPropertyName?: string;
  offeredPropertyCardId?: string;
  offeredPropertyColor?: PropertyColor;
  offeredPropertyName?: string;
  targetSetColor?: PropertyColor;
}

export interface GildedLogEntry {
  id: string;
  turnNumber: number;
  text: string;
  tone: "neutral" | "money" | "action" | "counter" | "gold";
}

export interface GildedConfig {
  turnSeconds?: number;
  reactionSeconds?: number;
  setsToWin?: number;
}

export interface GildedState {
  turnSeconds: number;
  reactionSeconds: number;
  setsToWin: number;
  rngSeed: number;
  phase: GildedPhase;
  players: GildedPlayer[];
  drawPile: GildedCard[];
  discardPile: GildedCard[];
  activePlayerIndex: number;
  turnNumber: number; // 1-based global turn counter
  roundNumber: number; // 1-based full table round (Round 1 = everyone's Turn 1)
  playsRemaining: number; // 0..3
  lastDrawPlayerId: string | null;
  lastDrawCount: number;
  pendingAction: PendingAction | null;
  winnerId: string | null;
  winReason: string | null;
  log: GildedLogEntry[];
}

export interface PublicPropertySet {
  color: PropertyColor;
  cards: GildedCard[];
  boutiqueCard: GildedCard | null;
  villaCard: GildedCard | null;
  isComplete: boolean;
  hasRealDeed: boolean;
  requiredSize: number;
  currentRent: number;
}

export interface GildedPublicPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  isActive: boolean;
  handCount: number;
  bank: GildedCard[];
  bankTotal: number;
  sets: PublicPropertySet[];
  completeSetCount: number;
  totalPropertyCount: number;
  totalAssetValue: number;
}

export interface GildedPublicState {
  phase: GildedPhase;
  turnSeconds: number;
  reactionSeconds: number;
  setsToWin: number;
  turnNumber: number;
  roundNumber: number;
  dealBreakerUnlocked: boolean;
  activePlayerId: string;
  playsRemaining: number;
  deckCount: number;
  discardCount: number;
  topDiscardCard: GildedCard | null;
  lastDrawPlayerId: string | null;
  lastDrawCount: number;
  players: GildedPublicPlayer[];
  pendingAction: PendingAction | null;
  winnerId: string | null;
  winReason: string | null;
  log: GildedLogEntry[];
}

export interface SuggestedPayment {
  bankCardIds: string[];
  tableCardIds: string[];
  totalValue: number;
}

export interface GildedPrivateState {
  playerId: string;
  hand: GildedCard[];
  canPlayCards: boolean;
  canMoveWild: boolean;
  canEndTurn: boolean;
  mustDiscardCount: number;
  isMyReaction: boolean;
  myNoDealCardIds: string[];
  isMyPayment: boolean;
  paymentAmountOwed: number;
  suggestedPayment: SuggestedPayment | null;
}

export interface GildedDisplayState {
  phase: GildedPhase;
  turnNumber: number;
  roundNumber: number;
  activePlayerId: string;
  playsRemaining: number;
  winnerId: string | null;
}

export type GildedEvent =
  | { type: "CARDS_DRAWN"; playerId: string; count: number; emptyHandBonus: boolean }
  | { type: "CARD_BANKED"; playerId: string; cardId: string; value: number }
  | { type: "PROPERTY_PLACED"; playerId: string; cardId: string; color: PropertyColor; completedSet: boolean }
  | { type: "WILD_MOVED"; playerId: string; cardId: string; fromColor: PropertyColor; toColor: PropertyColor }
  | { type: "BUILDING_PLACED"; playerId: string; cardId: string; color: PropertyColor; building: "BOUTIQUE" | "GRAND_VILLA" }
  | { type: "ACTION_PLAYED"; playerId: string; kind: PendingActionKind | "PASS_GO"; targetIds: string[]; amount?: number }
  | { type: "NO_DEAL_PLAYED"; playerId: string; chainLength: number }
  | { type: "ACTION_BLOCKED"; targetId: string; kind: PendingActionKind }
  | { type: "DEBT_PAID"; fromPlayerId: string; toPlayerId: string; paidValue: number; cardCount: number }
  | { type: "PROPERTY_STOLEN"; attackerId: string; victimId: string; kind: "SLY_DEAL" | "FORCED_DEAL" | "DEAL_BREAKER" }
  | { type: "CARDS_DISCARDED"; playerId: string; count: number }
  | { type: "TURN_STARTED"; playerId: string; turnNumber: number; roundNumber: number }
  | { type: "GAME_FINISHED"; winnerId: string; winReason: string };

export const GildedActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("BANK_CARD"),
    cardId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PLAY_PROPERTY"),
    cardId: z.string().min(1),
    color: PropertyColorSchema,
  }),
  z.object({
    type: z.literal("MOVE_WILD"),
    cardId: z.string().min(1),
    fromColor: PropertyColorSchema,
    toColor: PropertyColorSchema,
  }),
  z.object({
    type: z.literal("PLAY_PASS_GO"),
    cardId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PLAY_BUILDING"),
    cardId: z.string().min(1),
    color: PropertyColorSchema,
  }),
  z.object({
    type: z.literal("PLAY_RENT"),
    cardId: z.string().min(1),
    color: PropertyColorSchema,
    targetPlayerId: z.string().min(1).optional(),
    doubleCardIds: z.array(z.string().min(1)).max(2).optional(),
  }),
  z.object({
    type: z.literal("PLAY_DEBT_COLLECTOR"),
    cardId: z.string().min(1),
    targetPlayerId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PLAY_BIRTHDAY"),
    cardId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PLAY_SLY_DEAL"),
    cardId: z.string().min(1),
    targetPlayerId: z.string().min(1),
    targetPropertyCardId: z.string().min(1),
    targetColor: PropertyColorSchema,
  }),
  z.object({
    type: z.literal("PLAY_FORCED_DEAL"),
    cardId: z.string().min(1),
    myPropertyCardId: z.string().min(1),
    myColor: PropertyColorSchema,
    targetPlayerId: z.string().min(1),
    targetPropertyCardId: z.string().min(1),
    targetColor: PropertyColorSchema,
  }),
  z.object({
    type: z.literal("PLAY_DEAL_BREAKER"),
    cardId: z.string().min(1),
    targetPlayerId: z.string().min(1),
    targetSetColor: PropertyColorSchema,
  }),
  z.object({
    type: z.literal("RESPOND_REACTION"),
    decision: z.enum(["accept", "counter"]),
    cardId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("PAY_DEBT"),
    bankCardIds: z.array(z.string().min(1)).max(106),
    tableCardIds: z.array(z.string().min(1)).max(106),
  }),
  z.object({
    type: z.literal("DISCARD_CARDS"),
    cardIds: z.array(z.string().min(1)).min(1).max(106),
  }),
  z.object({
    type: z.literal("END_TURN"),
  }),
]);

export type GildedAction = z.infer<typeof GildedActionSchema>;

export const GILDED_QUICK_LINES = [
  "Rent's due — pay up!",
  "No Deal! Not on my estate!",
  "Just one more deed for the set...",
  "Watch out for Deal Breaker!",
  "Happy Gala Birthday to me!",
  "Nice bank stack — mind sharing?",
  "Empty hand? Hello 5 fresh cards!",
  "What a smooth deal!",
] as const;
