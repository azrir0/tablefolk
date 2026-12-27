import { z } from "zod";

export type GrandPromenadeMode = "quick" | "classic";

export type GrandPromenadePhase =
  | "ROLL_OR_JAIL"
  | "BUY_OR_AUCTION"
  | "AUCTION"
  | "EVENT_CHOICE"
  | "DEBT_SETTLEMENT"
  | "TURN_END_MANAGE"
  | "FINISHED";

export type GrandPromenadeWinReason =
  | "NET_WORTH_TARGET"
  | "LAST_TYCOON"
  | "ROUND_CAP";

export type DistrictId =
  | "cinnamon"
  | "sage"
  | "harbor"
  | "sunstone"
  | "terracotta"
  | "royal";

export type TileKind =
  | "start"
  | "property"
  | "tram"
  | "exchange"
  | "jail"
  | "plaza"
  | "go_to_jail"
  | "gazette"
  | "chest";

export type BoardSide = "corner" | "bottom" | "left" | "top" | "right";

export interface DistrictMeta {
  id: DistrictId;
  name: string;
  color: string;
  softBg: string;
  textColor: string;
  tileIds: number[];
}

export interface BoardTileSpec {
  id: number;
  name: string;
  shortName: string;
  kind: TileKind;
  side: BoardSide;
  gridRow: number;
  gridCol: number;
  district?: DistrictId;
  price?: number;
  buildCost?: number;
  mortgageValue?: number;
  /** [base, 1 shop, 2 shops, 3 shops, grand hotel] */
  rents?: readonly [number, number, number, number, number];
  subtitle?: string;
}

export interface TileOwnershipState {
  ownerId: string | null;
  /** 0 = unimproved, 1..3 = Shops, 4 = Grand Hotel */
  shops: number;
  mortgaged: boolean;
}

export type EventDeckKind = "gazette" | "chest";

export interface EventCardChoice {
  label: string;
  detail: string;
}

export interface EventCardSpec {
  id: string;
  deck: EventDeckKind;
  title: string;
  flavor: string;
  choices: readonly [EventCardChoice, EventCardChoice];
}

export interface PendingEventChoice {
  cardId: string;
  deck: EventDeckKind;
  title: string;
  flavor: string;
  choices: readonly [EventCardChoice, EventCardChoice];
  playerId: string;
}

export interface AuctionState {
  tileId: number;
  triggeredByUserId: string;
  eligibleBidderIds: string[];
  /** Private until resolved; maps userId -> bid amount (0 = pass) */
  sealedBids: Record<string, number>;
}

export interface AuctionResultReveal {
  tileId: number;
  tileName: string;
  winnerId: string | null;
  winnerName: string | null;
  winningBid: number;
  bids: Array<{ userId: string; displayName: string; amount: number }>;
}

export interface PendingDebt {
  debtorId: string;
  creditorId: string | null; // null = Bank
  amount: number;
  reason: string;
  /** Phase to return to once debt is settled */
  resumePhase: "TURN_END_MANAGE" | "ROLL_OR_JAIL";
  /** Optional pending dice move if debt was mandatory 3rd-turn jail bail */
  pendingJailReleaseRoll?: [number, number];
}

export interface TradeOffer {
  id: string;
  fromUserId: string;
  toUserId: string;
  offerCash: number;
  offerTileIds: number[];
  requestCash: number;
  requestTileIds: number[];
}

export interface GrandPromenadeConfig {
  mode?: GrandPromenadeMode;
  targetNetWorth?: number;
  maxRounds?: number;
  turnSeconds?: number;
  startingCash?: number;
}

export interface ResolvedGrandPromenadeConfig {
  mode: GrandPromenadeMode;
  targetNetWorth: number;
  maxRounds: number;
  turnSeconds: number;
  startingCash: number;
}

export interface PromenadePlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  cash: number;
  position: number; // 0..23
  inJail: boolean;
  jailTurns: number; // 0..2 failed roll attempts while in jail
  escapePasses: number;
  bankrupt: boolean;
  consecutiveTimeouts: number;
  lapsCompleted: number;
  totalRentCollected: number;
}

export interface PromenadeLogEntry {
  id: string;
  round: number;
  text: string;
  tone: "neutral" | "gold" | "sage" | "terracotta";
}

export interface GrandPromenadeState {
  config: ResolvedGrandPromenadeConfig;
  rngSeed: number;
  phase: GrandPromenadePhase;
  round: number; // 1..maxRounds
  turnNumber: number;
  players: PromenadePlayer[];
  activePlayerIndex: number;
  tiles: Record<number, TileOwnershipState>;
  lastDice: [number, number] | null;
  doublesStreak: number;
  hasExtraRoll: boolean;
  landingTileId: number | null;
  auction: AuctionState | null;
  lastAuctionReveal: AuctionResultReveal | null;
  pendingEvent: PendingEventChoice | null;
  pendingDebt: PendingDebt | null;
  activeTrade: TradeOffer | null;
  tradesProposedThisTurn: number;
  gazetteDeck: string[];
  chestDeck: string[];
  winnerId: string | null;
  winReason: GrandPromenadeWinReason | null;
  log: PromenadeLogEntry[];
}

export interface PromenadePublicPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  cash: number;
  netWorth: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  escapePasses: number;
  bankrupt: boolean;
  deedCount: number;
  completeDistricts: DistrictId[];
  totalRentCollected: number;
  isAfk: boolean;
}

export interface PublicAuctionState {
  tileId: number;
  triggeredByUserId: string;
  eligibleBidderIds: string[];
  submittedBidderIds: string[];
}

export interface GrandPromenadePublicState {
  config: ResolvedGrandPromenadeConfig;
  phase: GrandPromenadePhase;
  round: number;
  turnNumber: number;
  activePlayerId: string;
  players: PromenadePublicPlayer[];
  tiles: Record<number, TileOwnershipState>;
  lastDice: [number, number] | null;
  doublesStreak: number;
  hasExtraRoll: boolean;
  landingTileId: number | null;
  auction: PublicAuctionState | null;
  lastAuctionReveal: AuctionResultReveal | null;
  pendingEvent: PendingEventChoice | null;
  pendingDebt: PendingDebt | null;
  activeTrade: TradeOffer | null;
  winnerId: string | null;
  winReason: GrandPromenadeWinReason | null;
  log: PromenadeLogEntry[];
}

export interface GrandPromenadePrivateState {
  playerId: string;
  isMyTurn: boolean;
  canRoll: boolean;
  canPayBail: boolean;
  canUseEscapePass: boolean;
  canBuyLandingTile: boolean;
  canDeclineLandingTile: boolean;
  canSubmitAuctionBid: boolean;
  myAuctionBid: number | null;
  canChooseEvent: boolean;
  canRespondTrade: boolean;
  canCancelTrade: boolean;
  canProposeTrade: boolean;
  canPayDebt: boolean;
  canDeclareBankruptcy: boolean;
  canEndTurn: boolean;
  buildableTileIds: number[];
  sellableTileIds: number[];
  mortgageableTileIds: number[];
  unmortgageableTileIds: number[];
  maxLiquidatableCash: number;
}

export interface GrandPromenadeDisplayState {
  phase: GrandPromenadePhase;
  mode: GrandPromenadeMode;
  round: number;
  maxRounds: number;
  targetNetWorth: number;
  activePlayerId: string;
  winnerId: string | null;
}

export type GrandPromenadeEvent =
  | {
      type: "DICE_ROLLED";
      playerId: string;
      dice: [number, number];
      isDoubles: boolean;
      fromPosition: number;
      toPosition: number;
      passedStart: boolean;
      landedStart: boolean;
    }
  | { type: "JAIL_UPDATE"; playerId: string; entered: boolean; reason: string }
  | { type: "PROPERTY_BOUGHT"; playerId: string; tileId: number; price: number }
  | { type: "AUCTION_STARTED"; tileId: number; triggeredByUserId: string }
  | {
      type: "AUCTION_RESOLVED";
      tileId: number;
      winnerId: string | null;
      winningBid: number;
    }
  | { type: "RENT_PAID"; fromId: string; toId: string; tileId: number; amount: number }
  | { type: "PLAZA_STIPEND"; recipientId: string; amount: number }
  | { type: "EVENT_DRAWN"; playerId: string; deck: EventDeckKind; cardId: string }
  | { type: "EVENT_RESOLVED"; playerId: string; cardId: string; choiceIndex: 0 | 1 }
  | { type: "BUILDING_CHANGED"; playerId: string; tileId: number; shops: number; delta: 1 | -1 }
  | { type: "MORTGAGE_CHANGED"; playerId: string; tileId: number; mortgaged: boolean }
  | { type: "TRADE_PROPOSED"; tradeId: string; fromUserId: string; toUserId: string }
  | { type: "TRADE_RESOLVED"; tradeId: string; accepted: boolean }
  | { type: "DEBT_TRIGGERED"; debtorId: string; creditorId: string | null; amount: number }
  | { type: "PLAYER_BANKRUPT"; playerId: string; creditorId: string | null }
  | { type: "TURN_ENDED"; nextPlayerId: string; round: number }
  | { type: "GAME_FINISHED"; winnerId: string; winReason: GrandPromenadeWinReason };

export const GrandPromenadeActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ROLL_DICE") }),
  z.object({ type: z.literal("PAY_BAIL") }),
  z.object({ type: z.literal("USE_ESCAPE_PASS") }),
  z.object({ type: z.literal("BUY_PROPERTY") }),
  z.object({ type: z.literal("START_AUCTION") }),
  z.object({
    type: z.literal("SUBMIT_BID"),
    amount: z.number().int().min(0).max(50_000),
  }),
  z.object({
    type: z.literal("CHOOSE_EVENT_OPTION"),
    choiceIndex: z.union([z.literal(0), z.literal(1)]),
  }),
  z.object({
    type: z.literal("BUILD_SHOP"),
    tileId: z.number().int().min(0).max(23),
  }),
  z.object({
    type: z.literal("SELL_BUILDING"),
    tileId: z.number().int().min(0).max(23),
  }),
  z.object({
    type: z.literal("MORTGAGE_PROPERTY"),
    tileId: z.number().int().min(0).max(23),
  }),
  z.object({
    type: z.literal("UNMORTGAGE_PROPERTY"),
    tileId: z.number().int().min(0).max(23),
  }),
  z.object({
    type: z.literal("PROPOSE_TRADE"),
    toUserId: z.string().min(1),
    offerCash: z.number().int().min(0).max(50_000),
    offerTileIds: z.array(z.number().int().min(0).max(23)).max(16),
    requestCash: z.number().int().min(0).max(50_000),
    requestTileIds: z.array(z.number().int().min(0).max(23)).max(16),
  }),
  z.object({
    type: z.literal("RESPOND_TRADE"),
    tradeId: z.string().min(1),
    accept: z.boolean(),
  }),
  z.object({
    type: z.literal("CANCEL_TRADE"),
    tradeId: z.string().min(1),
  }),
  z.object({ type: z.literal("PAY_DEBT") }),
  z.object({ type: z.literal("DECLARE_BANKRUPTCY") }),
  z.object({ type: z.literal("END_TURN") }),
]);

export type GrandPromenadeAction = z.infer<typeof GrandPromenadeActionSchema>;

export const PROMENADE_QUICK_LINES = [
  "Care to make a boulevard trade?",
  "That auction bid was bold!",
  "Opening a brand-new Grand Hotel!",
  "Cozy Jail tea is surprisingly lovely.",
  "Watch out for Royal Promenade!",
  "Nice roll! Passing Start feels great.",
  "Deal! A win-win for both districts.",
  "What a comeback! Well played!",
] as const;
