import { z } from "zod";
import type { AvatarConfig } from "@tablefolk/shared";

export const PREVIEW_DURATION_MS = 6000;
export const MAX_ACTIVE_ORDERS = 4;
export const CHOP_DURATION_MS = 1800;
export const WASH_DURATION_MS = 1700;
export const EXTINGUISH_DURATION_MS = 1500;
export const COOK_DURATION_MS = 4800;
export const BAKE_DURATION_MS = 5200;
export const OVERCOOK_GRACE_MS = 7500;
export const FIRE_SPREAD_MS = 10000;
export const PLATE_RETURN_DELAY_MS = 3200;
export const DASH_DURATION_MS = 220;
export const DASH_COOLDOWN_MS = 1800;
export const CHEF_SPEED_TILES_PER_SEC = 4.2;
export const CHEF_DASH_MULTIPLIER = 2.1;
export const THROW_SPEED_TILES_PER_SEC = 9.5;
export const THROW_MAX_DISTANCE = 3.2;
export const SHOUT_DURATION_MS = 3400;
export const PING_DURATION_MS = 3600;

export const SKILLET_ROLE_IDS = ["prep", "grill", "dishes", "runner"] as const;
export type SkilletRoleId = (typeof SKILLET_ROLE_IDS)[number];

export const SKILLET_ROLE_META: Record<SkilletRoleId, { label: string; emoji: string }> = {
  prep: { label: "Prep", emoji: "🔪" },
  grill: { label: "Grill", emoji: "🔥" },
  dishes: { label: "Dishes", emoji: "🫧" },
  runner: { label: "Runner", emoji: "🏃" },
};

export type SkilletMode = "coop" | "versus";
export type SkilletShiftSeconds = 120 | 180;
export type SkilletPhase = "PREVIEW" | "SHIFT" | "FINISHED";
export type SkilletTeam = "coop" | "red" | "blue";

export const KITCHEN_ARCHETYPES = [
  "central_island",
  "pass_through",
  "twin_wings",
  "conveyor_hall",
  "split_counter",
  "corner_flow",
] as const;
export type KitchenArchetype = (typeof KITCHEN_ARCHETYPES)[number];

export const CUISINE_PACK_IDS = [
  "burgers",
  "soups",
  "sushi",
  "pasta_pizza",
] as const;
export type CuisinePackId = (typeof CUISINE_PACK_IDS)[number];

export const KITCHEN_TWIST_IDS = [
  "conveyor_reverse",
  "dinner_rush",
  "vip_double_tip",
  "sliding_pass",
] as const;
export type KitchenTwistId = (typeof KITCHEN_TWIST_IDS)[number];

export const SKILLET_INGREDIENT_IDS = [
  "bun",
  "patty",
  "lettuce",
  "tomato",
  "cheese",
  "mushroom",
  "onion",
  "rice",
  "nori",
  "fish",
  "cucumber",
  "pasta",
  "dough",
] as const;
export type SkilletIngredientId = (typeof SKILLET_INGREDIENT_IDS)[number];

export type IngredientPrepState = "raw" | "chopped" | "cooked" | "burned";
export type CookwareKind = "pot" | "pan";

export type TileKind =
  | "floor"
  | "wall"
  | "counter"
  | "pass_counter"
  | "sliding_counter"
  | "conveyor_e"
  | "conveyor_w"
  | "conveyor_n"
  | "conveyor_s"
  | "crate"
  | "chop_board"
  | "stove"
  | "oven"
  | "plate_return"
  | "sink"
  | "serve"
  | "trash"
  | "extinguisher_stand";

export interface PlatedIngredient {
  ingredientId: SkilletIngredientId;
  state: IngredientPrepState;
}

export interface IngredientItem {
  kind: "ingredient";
  ingredientId: SkilletIngredientId;
  state: IngredientPrepState;
  chopProgress: number; // 0..1
}

export interface PlateItem {
  kind: "plate";
  clean: boolean;
  ingredients: PlatedIngredient[];
  baked?: boolean;
  burned?: boolean;
  cookProgress?: number; // used while baking in oven
  burnProgress?: number;
}

export interface CookwareItem {
  kind: "cookware";
  tool: CookwareKind;
  contents: PlatedIngredient[];
  cookProgress: number; // 0..1
  burnProgress: number; // 0..1 after cooked
  burned: boolean;
}

export interface ExtinguisherItem {
  kind: "extinguisher";
}

export type HeldItem =
  | IngredientItem
  | PlateItem
  | CookwareItem
  | ExtinguisherItem;

export interface KitchenTile {
  x: number;
  y: number;
  kind: TileKind;
  team: SkilletTeam;
  crateIngredient?: SkilletIngredientId;
  item: HeldItem | null;
  washProgress?: number; // 0..1 when washing dirty plate at sink
  dirtyPlatesQueued?: number; // stack of dirty plates waiting at plate_return / sink
  cleanPlatesQueued?: number; // stack of clean plates at sink output or starting counter
  onFire?: boolean;
  fireProgress?: number; // 0..1 extinguish progress (1 = put out)
  fireSpreadTimerMs?: number;
  slidingOpen?: boolean; // for sliding_counter: true = walkable floor, false = counter barrier
  conveyorCooldownMs?: number;
}

export interface ThrownProjectile {
  id: string;
  team: SkilletTeam;
  throwerId: string;
  item: IngredientItem;
  x: number;
  y: number;
  vx: number;
  vy: number;
  distanceTraveled: number;
}

export interface SkilletOrder {
  orderId: string;
  recipeId: string;
  recipeName: string;
  recipeEmoji: string;
  requiredIngredients: readonly PlatedIngredient[];
  requiresBake?: boolean;
  baseTips: number;
  isVip: boolean;
  totalMs: number;
  remainingMs: number;
  claimedByUserId?: string | null;
  claimedByName?: string | null;
  claimedByColor?: SkilletColorId | null;
}

export interface SkilletTilePing {
  id: string;
  team: SkilletTeam;
  actorId: string;
  actorName: string;
  actorColor: SkilletColorId;
  x: number;
  y: number;
  label: string;
  emoji: string;
  urgent: boolean;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface SkilletTeamState {
  team: SkilletTeam;
  score: number;
  tipStreak: number; // 0..3 -> multiplier 1x..4x
  dishesServed: number;
  dishesFailed: number;
  firesExtinguished: number;
  orders: SkilletOrder[];
  nextOrderIndex: number;
  orderSpawnCooldownMs: number;
  pendingPlateReturns: number[]; // ms countdowns until dirty plate arrives
}

export const SKILLET_SHOUT_KEYS = [
  "need_plate",
  "fire_help",
  "toss_here",
  "wash_up",
  "order_up",
  "behind",
] as const;
export type SkilletShoutKey = (typeof SKILLET_SHOUT_KEYS)[number];

export const SKILLET_SHOUT_TEXT: Record<SkilletShoutKey, { label: string; emoji: string }> = {
  need_plate: { label: "Need Plate!", emoji: "🍽️" },
  fire_help: { label: "FIRE!!", emoji: "🧯" },
  toss_here: { label: "Toss It Here!", emoji: "🎯" },
  wash_up: { label: "Wash Dishes!", emoji: "🫧" },
  order_up: { label: "Order Up!", emoji: "🔔" },
  behind: { label: "Behind You!", emoji: "💨" },
};

export const SKILLET_QUICK_LINES = [
  "I'll handle chopping!",
  "Grab the stove!",
  "Need clean plates!",
  "Toss it over the counter!",
  "Watch the fire!!",
  "Nice combo!",
  "Serve leftmost ticket!",
  "GG Chefs!",
] as const;

export type SkilletColorId = "terracotta" | "ocean" | "sage" | "honey";

export interface SkilletChef {
  userId: string;
  displayName: string;
  seatIndex: number;
  team: SkilletTeam;
  color: SkilletColorId;
  avatarConfig?: AvatarConfig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  moveX: number;
  moveY: number;
  holdingAction: boolean;
  dashRemainingMs: number;
  dashCooldownMs: number;
  held: HeldItem | null;
  workingTileKey: string | null;
  roleTag: SkilletRoleId | null;
  shoutText: string | null;
  shoutExpiresAtMs: number;
  dishesServed: number;
  chopsDone: number;
  dishesWashed: number;
  firesExtinguished: number;
  throwsMade: number;
  lastMoveSeq?: number;
  clientPosTickSynced?: boolean;
  moveBudgetTiles?: number;
}

export interface LayoutMetrics {
  seedCode: string;
  archetype: KitchenArchetype;
  archetypeLabel: string;
  cuisine: CuisinePackId;
  cuisineLabel: string;
  twist: KitchenTwistId;
  twistLabel: string;
  twistDescription: string;
  avgPathSteps: number;
  difficultyFactor: number;
  starThresholds: [number, number, number];
}

export interface SkilletConfig {
  mode: SkilletMode;
  shiftSeconds: SkilletShiftSeconds;
  cuisineOverride?: CuisinePackId | "random";
  archetypeOverride?: KitchenArchetype | "random";
  seedOverride?: number;
}

export interface SkilletState {
  config: SkilletConfig;
  rngState: number;
  seed: number;
  phase: SkilletPhase;
  elapsedMs: number;
  previewRemainingMs: number;
  shiftDurationMs: number;
  shiftRemainingMs: number;
  twistActive: boolean;
  twistSlideTimerMs: number;
  conveyorsReversed: boolean;
  width: number;
  height: number;
  metrics: LayoutMetrics;
  tiles: KitchenTile[]; // row-major y * width + x
  chefs: SkilletChef[];
  teams: Record<string, SkilletTeamState>; // "coop" or "red" + "blue"
  orderDeck: string[]; // synchronized recipeId sequence for fair versus/coop
  projectiles: ThrownProjectile[];
  pings: SkilletTilePing[];
  nextOrderSeq: number;
  nextProjSeq: number;
  nextPingSeq: number;
  recentEvents: SkilletEvent[];
  outcome: {
    winnerTeam: SkilletTeam | "tie" | null;
    coopStars: 0 | 1 | 2 | 3;
    summary: string;
  } | null;
}

export type SkilletPublicState = Omit<SkilletState, "rngState" | "orderDeck">;

export interface SkilletPrivateState {
  userId: string;
  team: SkilletTeam;
  targetTile: { x: number; y: number } | null;
  lastAckSeq?: number;
}

export type SkilletEvent =
  | { type: "SHIFT_STARTED"; seedCode: string; cuisine: CuisinePackId; archetype: KitchenArchetype }
  | { type: "TWIST_ACTIVATED"; twist: KitchenTwistId; label: string; description: string }
  | { type: "ORDER_SERVED"; team: SkilletTeam; actorId: string; recipeName: string; tips: number; streak: number; isVip: boolean }
  | { type: "ORDER_WRONG"; team: SkilletTeam; actorId: string }
  | { type: "ORDER_EXPIRED"; team: SkilletTeam; recipeName: string; penalty: number }
  | { type: "FIRE_STARTED"; team: SkilletTeam; x: number; y: number }
  | { type: "FIRE_EXTINGUISHED"; team: SkilletTeam; actorId: string; x: number; y: number }
  | { type: "ITEM_THROWN"; actorId: string; ingredientId: SkilletIngredientId }
  | { type: "CHEF_SHOUT"; actorId: string; text: string }
  | { type: "TILE_PINGED"; team: SkilletTeam; actorId: string; x: number; y: number; label: string; emoji: string; urgent: boolean }
  | { type: "ORDER_CLAIMED"; team: SkilletTeam; actorId: string; orderId: string; claimed: boolean }
  | { type: "ROLE_SET"; actorId: string; role: SkilletRoleId | null }
  | { type: "MATCH_FINISHED"; summary: string; coopStars: 0 | 1 | 2 | 3; winnerTeam: SkilletTeam | "tie" | null };

export const SkilletClientActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("INPUT"),
    moveX: z.number().finite().min(-1).max(1),
    moveY: z.number().finite().min(-1).max(1),
    holdingAction: z.boolean().optional(),
    x: z.number().finite().min(0).max(32).optional(),
    y: z.number().finite().min(0).max(24).optional(),
    seq: z.number().int().min(0).max(1_000_000_000).optional(),
  }),
  z.object({
    type: z.literal("INTERACT"),
  }),
  z.object({
    type: z.literal("ACTION_TAP"),
  }),
  z.object({
    type: z.literal("DASH"),
  }),
  z.object({
    type: z.literal("SHOUT"),
    key: z.enum(SKILLET_SHOUT_KEYS),
  }),
  z.object({
    type: z.literal("PING_TILE"),
    x: z.number().int().min(0).max(30),
    y: z.number().int().min(0).max(20),
  }),
  z.object({
    type: z.literal("CLAIM_ORDER"),
    orderId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal("SET_ROLE"),
    role: z.enum(SKILLET_ROLE_IDS).nullable(),
  }),
]);

export type SkilletClientAction = z.infer<typeof SkilletClientActionSchema>;

export type SkilletInternalAction =
  | SkilletClientAction
  | { type: "TICK"; dtMs: number };

export function tileIndex(width: number, x: number, y: number): number {
  return y * width + x;
}

export function isTileWalkable(tile: KitchenTile): boolean {
  if (tile.kind === "floor") return true;
  if (tile.kind === "sliding_counter" && tile.slidingOpen) return true;
  return false;
}

export function formatSeedCode(seed: number): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let n = Math.abs(seed | 0) || 1337;
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += alphabet[n % alphabet.length]!;
    n = Math.floor(n / alphabet.length) + 7;
  }
  return `SR-${code}`;
}
