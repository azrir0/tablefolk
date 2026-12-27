import { z } from "zod";

export const MAX_COUNTER_SLOTS = 6;
export const MAX_KITCHEN_HEARTS = 5;
export const TOTAL_WAVES = 3;
export const WAVE_INTERMISSION_MS = 3500;
export const SHOUT_DURATION_MS = 4000;

export type BistroMode = "cozy" | "chaos";
export type BistroPhase = "SERVING" | "WAVE_INTERMISSION" | "FINISHED";
export type BistroOutcome = "victory" | "defeat";
export type PassDirection = "left" | "right";
export type WaveNumber = 1 | 2 | 3;

export const INGREDIENT_IDS = [
  "tomato",
  "basil",
  "cheese",
  "bread",
  "mushroom",
  "egg",
  "garlic",
  "pasta",
  "salmon",
  "berry",
  "cream",
  "cocoa",
] as const;

export type IngredientId = (typeof INGREDIENT_IDS)[number];

export type IngredientTone =
  | "tomato"
  | "herb"
  | "gold"
  | "amber"
  | "earth"
  | "cream"
  | "salmon"
  | "berry"
  | "cocoa";

export interface IngredientMeta {
  id: IngredientId;
  name: string;
  emoji: string;
  prepVerb: string;
  preppedLabel: string;
  tone: IngredientTone;
  waveMin: WaveNumber;
}

export interface RecipeIngredientSpec {
  ingredientId: IngredientId;
  requiresPrep: boolean;
}

export interface RecipeDefinition {
  id: string;
  name: string;
  emoji: string;
  wave: WaveNumber;
  baseTimerMs: number;
  ingredients: readonly RecipeIngredientSpec[];
}

export interface OrderSlot {
  slotIndex: number;
  ingredientId: IngredientId;
  requiresPrep: boolean;
  filled: boolean;
}

export interface DishOrder {
  orderId: string;
  recipeId: string;
  recipeName: string;
  recipeEmoji: string;
  wave: WaveNumber;
  slots: OrderSlot[];
  totalMs: number;
  remainingMs: number;
}

export interface CounterItem {
  id: string;
  ingredientId: IngredientId;
  prepped: boolean;
  passedByUserId: string | null;
  passCount: number;
  spawnedAtMs: number;
}

export const BISTRO_SHOUT_KEYS = [
  "need_ingredient",
  "pass_left",
  "pass_right",
  "counter_full",
  "dish_up",
  "on_the_way",
] as const;

export type BistroShoutKey = (typeof BISTRO_SHOUT_KEYS)[number];

export interface ChefShout {
  id: string;
  shoutKey: BistroShoutKey;
  text: string;
  ingredientId: IngredientId | null;
  expiresAtMs: number;
}

export interface ChefStats {
  dishesCompleted: number;
  ingredientsPlated: number;
  prepsDone: number;
  itemsPassed: number;
  helpfulPasses: number;
  itemsTrashed: number;
  ordersExpired: number;
  maxCounterLoad: number;
  score: number;
}

export interface BistroPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  activeOrder: DishOrder;
  counter: CounterItem[];
  activeShout: ChefShout | null;
  stats: ChefStats;
}

export interface BistroConfig {
  mode?: BistroMode;
  compassEnabled?: boolean;
  waveTargets?: [number, number, number];
}

export interface BistroLogEntry {
  id: string;
  wave: WaveNumber;
  text: string;
  tone: "neutral" | "good" | "warn" | "gold";
}

export type MvpAwardId =
  | "top_plater"
  | "relay_hero"
  | "cleanest_counter"
  | "prep_virtuoso"
  | "sous_chef_star";

export interface MvpAward {
  awardId: MvpAwardId;
  title: string;
  emoji: string;
  userId: string;
  displayName: string;
  statText: string;
}

export interface BistroState {
  mode: BistroMode;
  compassEnabled: boolean;
  rngSeed: number;
  phase: BistroPhase;
  wave: WaveNumber;
  waveTargets: [number, number, number];
  waveDishesCompleted: number;
  totalDishesServed: number;
  hearts: number;
  maxHearts: number;
  comboStreak: number;
  maxComboStreak: number;
  teamScore: number;
  ordersExpired: number;
  elapsedMs: number;
  intermissionRemainingMs: number;
  spawnAccumulatorMs: number;
  nextEntityId: number;
  players: BistroPlayer[];
  outcome: BistroOutcome | null;
  michelinStars: 0 | 1 | 2 | 3;
  mvpAwards: MvpAward[];
  log: BistroLogEntry[];
}

export interface SupplyRouteHint {
  direction: "self" | "left" | "right" | "none";
  targetUserId: string | null;
  targetName: string | null;
  hops: number;
  needsPrepForSelf: boolean;
  urgent: boolean;
}

export interface BistroPublicPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  activeOrder: DishOrder;
  counter: CounterItem[];
  counterCount: number;
  isCounterFull: boolean;
  neededIngredients: IngredientId[];
  activeShout: ChefShout | null;
  stats: ChefStats;
}

export interface BistroPublicState {
  mode: BistroMode;
  compassEnabled: boolean;
  phase: BistroPhase;
  wave: WaveNumber;
  waveName: string;
  waveDishTarget: number;
  waveDishesCompleted: number;
  totalDishesServed: number;
  hearts: number;
  maxHearts: number;
  comboStreak: number;
  maxComboStreak: number;
  teamScore: number;
  ordersExpired: number;
  elapsedMs: number;
  intermissionRemainingMs: number;
  playerCount: number;
  players: BistroPublicPlayer[];
  outcome: BistroOutcome | null;
  michelinStars: 0 | 1 | 2 | 3;
  mvpAwards: MvpAward[];
  log: BistroLogEntry[];
}

export interface NeighborLaneSummary {
  userId: string;
  displayName: string;
  counterCount: number;
  isCounterFull: boolean;
  directNeeds: IngredientId[];
  chainNeeds: IngredientId[];
}

export interface BistroPrivateState {
  playerId: string;
  seatIndex: number;
  leftNeighbor: NeighborLaneSummary;
  rightNeighbor: NeighborLaneSummary;
  /** ItemId -> SupplyRouteHint; directional hints are only populated when compassEnabled is true */
  itemHints: Record<string, SupplyRouteHint>;
  /** Direct self-matching status for each item on your counter (always available for tactile Plate/Prep UI) */
  selfItemStatus: Record<string, "plate_ready" | "needs_prep" | "other">;
  canAct: boolean;
}

export interface BistroDisplayState {
  phase: BistroPhase;
  mode: BistroMode;
  wave: WaveNumber;
  waveDishesCompleted: number;
  waveDishTarget: number;
  hearts: number;
  teamScore: number;
  outcome: BistroOutcome | null;
  michelinStars: 0 | 1 | 2 | 3;
}

export type BistroEvent =
  | {
      type: "ITEM_SPAWNED";
      playerId: string;
      itemId: string;
      ingredientId: IngredientId;
    }
  | {
      type: "ITEM_PREPPED";
      playerId: string;
      itemId: string;
      ingredientId: IngredientId;
    }
  | {
      type: "ITEM_PLATED";
      playerId: string;
      ingredientId: IngredientId;
      recipeName: string;
    }
  | {
      type: "DISH_COMPLETED";
      playerId: string;
      recipeName: string;
      recipeEmoji: string;
      comboStreak: number;
      pointsAwarded: number;
    }
  | {
      type: "ITEM_PASSED";
      fromPlayerId: string;
      toPlayerId: string;
      direction: PassDirection;
      itemId: string;
      ingredientId: IngredientId;
      helpful: boolean;
    }
  | {
      type: "ITEM_TRASHED";
      playerId: string;
      ingredientId: IngredientId;
    }
  | {
      type: "CHEF_SHOUT";
      playerId: string;
      shoutKey: BistroShoutKey;
      text: string;
    }
  | {
      type: "ORDER_EXPIRED";
      playerId: string;
      recipeName: string;
      heartsRemaining: number;
    }
  | {
      type: "WAVE_COMPLETED";
      wave: WaveNumber;
      nextWave: WaveNumber;
    }
  | {
      type: "WAVE_STARTED";
      wave: WaveNumber;
      waveName: string;
    }
  | {
      type: "GAME_FINISHED";
      outcome: BistroOutcome;
      michelinStars: 0 | 1 | 2 | 3;
      totalDishesServed: number;
      teamScore: number;
    };

const IngredientIdSchema = z.enum(INGREDIENT_IDS);
const ShoutKeySchema = z.enum(BISTRO_SHOUT_KEYS);

export const BistroClientActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("PLATE_INGREDIENT"),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PREP_INGREDIENT"),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PASS_INGREDIENT"),
    itemId: z.string().min(1),
    direction: z.enum(["left", "right"]),
  }),
  z.object({
    type: z.literal("TRASH_INGREDIENT"),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal("SHOUT"),
    shoutKey: ShoutKeySchema,
    ingredientId: IngredientIdSchema.optional(),
  }),
]);

export const BistroTickActionSchema = z.object({
  type: z.literal("TICK"),
  dtMs: z.number().finite().positive().max(10_000),
});

export const BistroActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("PLATE_INGREDIENT"),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PREP_INGREDIENT"),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PASS_INGREDIENT"),
    itemId: z.string().min(1),
    direction: z.enum(["left", "right"]),
  }),
  z.object({
    type: z.literal("TRASH_INGREDIENT"),
    itemId: z.string().min(1),
  }),
  z.object({
    type: z.literal("SHOUT"),
    shoutKey: ShoutKeySchema,
    ingredientId: IngredientIdSchema.optional(),
  }),
  BistroTickActionSchema,
]);

export type BistroClientAction = z.infer<typeof BistroClientActionSchema>;
export type BistroAction = z.infer<typeof BistroActionSchema>;

export const BISTRO_QUICK_LINES = [
  "Order up! Keep those passes flowing!",
  "Slide it Left — I need that next!",
  "Slide it Right — coming right up!",
  "Clear a counter slot so I can pass!",
  "Don't forget to 1-tap Prep Wave 2+ items!",
  "Great relay, team — Michelin Stars incoming!",
] as const;
