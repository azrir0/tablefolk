import {
  nextRandom,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import {
  AvatarConfigSchema,
  generateRandomAvatarConfig,
  type AvatarConfig,
} from "@tablefolk/shared";
import { generateKitchenLayout } from "./generator.js";
import {
  CUISINE_PACKS,
  SKILLET_INGREDIENTS,
  canAcceptInCookware,
  canAddIngredientToPlate,
  canBakePlateInOven,
  findRecipeById,
  matchesRecipe,
} from "./recipes.js";
import {
  BAKE_DURATION_MS,
  CHEF_DASH_MULTIPLIER,
  CHEF_SPEED_TILES_PER_SEC,
  CHOP_DURATION_MS,
  COOK_DURATION_MS,
  DASH_COOLDOWN_MS,
  DASH_DURATION_MS,
  EXTINGUISH_DURATION_MS,
  FIRE_SPREAD_MS,
  MAX_ACTIVE_ORDERS,
  OVERCOOK_GRACE_MS,
  PING_DURATION_MS,
  PLATE_RETURN_DELAY_MS,
  PREVIEW_DURATION_MS,
  SHOUT_DURATION_MS,
  SKILLET_ROLE_IDS,
  SKILLET_SHOUT_TEXT,
  THROW_MAX_DISTANCE,
  THROW_SPEED_TILES_PER_SEC,
  WASH_DURATION_MS,
  isTileWalkable,
  tileIndex,
  type CookwareItem,
  type HeldItem,
  type IngredientItem,
  type KitchenTile,
  type PlateItem,
  type SkilletChef,
  type SkilletColorId,
  type SkilletConfig,
  type SkilletEvent,
  type SkilletInternalAction,
  type SkilletOrder,
  type SkilletPrivateState,
  type SkilletPublicState,
  type SkilletRoleId,
  type SkilletState,
  type SkilletTeam,
  type SkilletTeamState,
  type SkilletTilePing,
} from "./types.js";

const CHEF_COLORS: readonly SkilletColorId[] = [
  "terracotta",
  "ocean",
  "sage",
  "honey",
];

const CHEF_RADIUS = 0.34;
const CONVEYOR_STEP_MS = 1100;
const SLIDE_TOGGLE_MS = 16000;

export const DEFAULT_SKILLET_CONFIG: SkilletConfig = {
  mode: "coop",
  shiftSeconds: 180,
};

function cloneState(state: SkilletState): SkilletState {
  return JSON.parse(JSON.stringify(state)) as SkilletState;
}

function appendEvents(state: SkilletState, events: SkilletEvent[]) {
  if (events.length === 0) return;
  state.recentEvents = [...state.recentEvents, ...events].slice(-28);
}

export function getTileAt(
  state: Pick<SkilletState, "width" | "height" | "tiles">,
  x: number,
  y: number
): KitchenTile | null {
  if (x < 0 || x >= state.width || y < 0 || y >= state.height) return null;
  return state.tiles[tileIndex(state.width, x, y)] ?? null;
}

export function getChefTargetTileCoord(
  state: Pick<SkilletState, "width" | "height" | "tiles">,
  chef: Pick<SkilletChef, "x" | "y" | "facingX" | "facingY" | "team">
): { x: number; y: number } | null {
  const fx = chef.facingX === 0 && chef.facingY === 0 ? 0 : chef.facingX;
  const fy = chef.facingX === 0 && chef.facingY === 0 ? 1 : chef.facingY;
  const probeDist = 0.68;
  const tx = Math.floor(chef.x + fx * probeDist);
  const ty = Math.floor(chef.y + fy * probeDist);
  const candidate = getTileAt(state, tx, ty);
  if (candidate && candidate.kind !== "floor" && candidate.kind !== "wall") {
    return { x: tx, y: ty };
  }
  // Slightly farther reach for ergonomic counter interactions
  const tx2 = Math.floor(chef.x + fx * 0.92);
  const ty2 = Math.floor(chef.y + fy * 0.92);
  const candidate2 = getTileAt(state, tx2, ty2);
  if (candidate2 && candidate2.kind !== "floor" && candidate2.kind !== "wall") {
    return { x: tx2, y: ty2 };
  }
  // If standing on a floor tile holding an item, still allow picking up/dropping onto floor tile in front
  if (candidate && candidate.kind === "floor" && candidate.team === chef.team) {
    return { x: tx, y: ty };
  }
  const ownX = Math.floor(chef.x);
  const ownY = Math.floor(chef.y);
  const ownTile = getTileAt(state, ownX, ownY);
  if (ownTile && ownTile.item) {
    return { x: ownX, y: ownY };
  }
  return null;
}

function buildSynchronizedOrderDeck(
  cuisine: SkilletState["metrics"]["cuisine"],
  seed: number,
  count = 60
): { deck: string[]; nextSeed: number } {
  const pack = CUISINE_PACKS[cuisine];
  const deck: string[] = [];
  let rng = seed | 0;
  // First 2 orders are always simpler recipes (earliest entries in pack) for smooth ramp-up
  for (let i = 0; i < count; i++) {
    const pool = i < 2 ? pack.recipes.slice(0, Math.min(2, pack.recipes.length)) : pack.recipes;
    const roll = nextRandom(rng);
    rng = roll.nextSeed;
    const rec = pool[Math.floor(roll.value * pool.length)]!;
    deck.push(rec.id);
  }
  return { deck, nextSeed: rng };
}

function spawnNextOrderForTeam(state: SkilletState, teamState: SkilletTeamState) {
  if (teamState.orders.length >= MAX_ACTIVE_ORDERS) return;
  const recipeId =
    state.orderDeck[teamState.nextOrderIndex % state.orderDeck.length]!;
  teamState.nextOrderIndex += 1;
  const recipe = findRecipeById(recipeId);
  if (!recipe) return;

  // Calibrate timer with difficultyFactor so longer procedural paths feel fair!
  const adjustedTimer = Math.round(recipe.baseTimerMs * state.metrics.difficultyFactor);
  const isVip =
    state.twistActive && state.metrics.twist === "vip_double_tip";
  const order: SkilletOrder = {
    orderId: `ord_${teamState.team}_${++state.nextOrderSeq}`,
    recipeId: recipe.id,
    recipeName: recipe.name,
    recipeEmoji: recipe.emoji,
    requiredIngredients: recipe.requiredIngredients.map((i) => ({ ...i })),
    requiresBake: recipe.requiresBake,
    baseTips: recipe.baseTips,
    isVip,
    totalMs: adjustedTimer,
    remainingMs: adjustedTimer,
  };
  teamState.orders.push(order);
}

function canMoveChefTo(
  state: SkilletState,
  team: SkilletTeam,
  nx: number,
  ny: number
): boolean {
  const offsets: ReadonlyArray<[number, number]> = [
    [-CHEF_RADIUS, -CHEF_RADIUS],
    [CHEF_RADIUS, -CHEF_RADIUS],
    [-CHEF_RADIUS, CHEF_RADIUS],
    [CHEF_RADIUS, CHEF_RADIUS],
  ];
  for (const [ox, oy] of offsets) {
    const tx = Math.floor(nx + ox);
    const ty = Math.floor(ny + oy);
    const tile = getTileAt(state, tx, ty);
    if (!tile || !isTileWalkable(tile)) return false;
    if (state.config.mode === "versus" && tile.team !== team) return false;
  }
  return true;
}

function sweepChefValidated(
  state: SkilletState,
  chef: SkilletChef,
  targetX: number,
  targetY: number,
  maxDist: number
): number {
  const rawDx = targetX - chef.x;
  const rawDy = targetY - chef.y;
  const rawDist = Math.hypot(rawDx, rawDy);
  if (rawDist < 1e-4 || maxDist <= 1e-4) return 0;
  const allowed = Math.min(rawDist, maxDist);
  const scale = allowed / rawDist;
  const steps = Math.max(1, Math.ceil(allowed / 0.18));
  const stepDx = (rawDx * scale) / steps;
  const stepDy = (rawDy * scale) / steps;
  const startX = chef.x;
  const startY = chef.y;

  for (let i = 0; i < steps; i++) {
    let movedStep = false;
    const tryX = chef.x + stepDx;
    if (Math.abs(stepDx) > 1e-5 && canMoveChefTo(state, chef.team, tryX, chef.y)) {
      chef.x = tryX;
      movedStep = true;
    }
    const tryY = chef.y + stepDy;
    if (Math.abs(stepDy) > 1e-5 && canMoveChefTo(state, chef.team, chef.x, tryY)) {
      chef.y = tryY;
      movedStep = true;
    }
    if (!movedStep) break;
  }
  return Math.hypot(chef.x - startX, chef.y - startY);
}

function moveChefWithSliding(state: SkilletState, chef: SkilletChef, dtSec: number) {
  const mag = Math.hypot(chef.moveX, chef.moveY);
  let dx = 0;
  let dy = 0;

  if (chef.dashRemainingMs > 0) {
    const speed = CHEF_SPEED_TILES_PER_SEC * CHEF_DASH_MULTIPLIER;
    dx = chef.facingX * speed * dtSec;
    dy = chef.facingY * speed * dtSec;
  } else if (mag > 0.02) {
    const nx = chef.moveX / Math.max(1, mag);
    const ny = chef.moveY / Math.max(1, mag);
    // Snap facing cleanly toward dominant movement direction for forgiving station targeting
    if (Math.abs(nx) >= Math.abs(ny)) {
      chef.facingX = nx >= 0 ? 1 : -1;
      chef.facingY = 0;
    } else {
      chef.facingX = 0;
      chef.facingY = ny >= 0 ? 1 : -1;
    }
    const speed = CHEF_SPEED_TILES_PER_SEC * Math.min(1, mag);
    dx = nx * speed * dtSec;
    dy = ny * speed * dtSec;
  }

  // Axis-separated movement so chefs slide smoothly along counter edges
  const tryX = chef.x + dx;
  if (canMoveChefTo(state, chef.team, tryX, chef.y)) {
    chef.x = tryX;
    chef.vx = dtSec > 0 ? dx / dtSec : 0;
  } else {
    chef.vx = 0;
  }

  const tryY = chef.y + dy;
  if (canMoveChefTo(state, chef.team, chef.x, tryY)) {
    chef.y = tryY;
    chef.vy = dtSec > 0 ? dy / dtSec : 0;
  } else {
    chef.vy = 0;
  }
}

function applySoftChefBumpSeparation(state: SkilletState, dtSec: number) {
  const minDist = 0.62;
  for (let i = 0; i < state.chefs.length; i++) {
    for (let j = i + 1; j < state.chefs.length; j++) {
      const a = state.chefs[i]!;
      const b = state.chefs[j]!;
      if (a.team !== b.team) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const push = (minDist - dist) * Math.min(1, dtSec * 8) * 0.5;
        if (canMoveChefTo(state, a.team, a.x - nx * push, a.y - ny * push)) {
          a.x -= nx * push;
          a.y -= ny * push;
        }
        if (canMoveChefTo(state, b.team, b.x + nx * push, b.y + ny * push)) {
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }
}

function tryLoadIngredientIntoCookware(
  cuisine: SkilletState["metrics"]["cuisine"],
  cookware: CookwareItem,
  ing: IngredientItem
): boolean {
  if (cookware.burned) return false;
  if (!canAcceptInCookware(cookware.tool, cuisine, ing.ingredientId, ing.state, cookware.contents)) {
    return false;
  }
  cookware.contents.push({ ingredientId: ing.ingredientId, state: ing.state });
  // Adding a new ingredient to a partially cooked soup extends cook slightly without resetting fully
  if (cookware.contents.length > 1) {
    cookware.cookProgress = Math.min(cookware.cookProgress, 0.55);
  }
  cookware.burnProgress = 0;
  return true;
}

function tryPourCookwareOntoPlate(
  cuisine: SkilletState["metrics"]["cuisine"],
  cookware: CookwareItem,
  plate: PlateItem
): boolean {
  if (!plate.clean || plate.burned || cookware.burned || cookware.contents.length === 0) {
    return false;
  }
  if (cookware.cookProgress < 1) return false;

  // Validate all cooked items can fit onto plate
  const cookedItems = cookware.contents.map((c) => ({
    ingredientId: c.ingredientId,
    state: "cooked" as const,
  }));
  let simulated = [...plate.ingredients];
  for (const item of cookedItems) {
    if (!canAddIngredientToPlate(simulated, item, cuisine)) return false;
    simulated = [...simulated, item];
  }
  plate.ingredients = simulated;
  cookware.contents = [];
  cookware.cookProgress = 0;
  cookware.burnProgress = 0;
  return true;
}

function handleServePlate(
  state: SkilletState,
  chef: SkilletChef,
  plate: PlateItem,
  events: SkilletEvent[]
): boolean {
  const teamState = state.teams[chef.team];
  if (!teamState || !plate.clean || plate.burned || plate.ingredients.length === 0) {
    return false;
  }

  // Match against active orders (prioritize leftmost match for tip streak bonus!)
  const matchIdx = teamState.orders.findIndex((ord) => {
    const rec = findRecipeById(ord.recipeId);
    return rec ? matchesRecipe(plate.ingredients, plate.baked, rec) : false;
  });

  // Always consume the served plate and queue dirty plate return
  chef.held = null;
  teamState.pendingPlateReturns.push(PLATE_RETURN_DELAY_MS);

  if (matchIdx === -1) {
    teamState.tipStreak = 0;
    teamState.score = Math.max(0, teamState.score - 10);
    events.push({ type: "ORDER_WRONG", team: chef.team, actorId: chef.userId });
    return true;
  }

  const [served] = teamState.orders.splice(matchIdx, 1);
  const wasLeftmost = matchIdx === 0;
  if (wasLeftmost) {
    teamState.tipStreak = Math.min(3, teamState.tipStreak + 1);
  } else {
    teamState.tipStreak = Math.max(0, teamState.tipStreak);
  }
  const streakMult = 1 + teamState.tipStreak * 0.25; // 1.0x, 1.25x, 1.5x, 1.75x (shown as x1..x4 streak)
  const timeBonus = Math.round((served!.remainingMs / Math.max(1, served!.totalMs)) * 20);
  const rushMult = state.twistActive && state.metrics.twist === "dinner_rush" ? 1.5 : 1;
  const vipMult = served!.isVip ? 2 : 1;
  const totalTips = Math.round((served!.baseTips + timeBonus) * streakMult * rushMult * vipMult);

  teamState.score += totalTips;
  teamState.dishesServed += 1;
  chef.dishesServed += 1;

  events.push({
    type: "ORDER_SERVED",
    team: chef.team,
    actorId: chef.userId,
    recipeName: served!.recipeName,
    tips: totalTips,
    streak: teamState.tipStreak + 1,
    isVip: served!.isVip,
  });

  // Ensure team always has at least 1 active ticket immediately
  if (teamState.orders.length === 0) {
    spawnNextOrderForTeam(state, teamState);
  }
  return true;
}

function handleInteract(
  state: SkilletState,
  chef: SkilletChef,
  events: SkilletEvent[]
) {
  if (state.phase !== "SHIFT") return;
  const coord = getChefTargetTileCoord(state, chef);
  if (!coord) return;
  const tile = getTileAt(state, coord.x, coord.y);
  if (!tile) return;

  const cuisine = state.metrics.cuisine;

  // 1. Serving Window
  if (tile.kind === "serve") {
    if (chef.held?.kind === "plate") {
      handleServePlate(state, chef, chef.held, events);
    }
    return;
  }

  // 2. Trash Bin
  if (tile.kind === "trash") {
    if (!chef.held) return;
    if (chef.held.kind === "ingredient") {
      chef.held = null;
    } else if (chef.held.kind === "plate" && chef.held.clean) {
      chef.held.ingredients = [];
      chef.held.baked = false;
      chef.held.burned = false;
      chef.held.cookProgress = 0;
      chef.held.burnProgress = 0;
    } else if (chef.held.kind === "cookware") {
      chef.held.contents = [];
      chef.held.cookProgress = 0;
      chef.held.burnProgress = 0;
      chef.held.burned = false;
    }
    return;
  }

  // 3. Plate Return station (pick up dirty plates)
  if (tile.kind === "plate_return") {
    if (!chef.held && (tile.dirtyPlatesQueued ?? 0) > 0) {
      tile.dirtyPlatesQueued = (tile.dirtyPlatesQueued ?? 1) - 1;
      chef.held = { kind: "plate", clean: false, ingredients: [] };
    }
    return;
  }

  // 4. Sink (drop dirty plate to wash, or pick up clean plate)
  if (tile.kind === "sink") {
    if (chef.held?.kind === "plate" && !chef.held.clean) {
      tile.dirtyPlatesQueued = (tile.dirtyPlatesQueued ?? 0) + 1;
      chef.held = null;
      return;
    }
    if (!chef.held && (tile.cleanPlatesQueued ?? 0) > 0) {
      tile.cleanPlatesQueued = (tile.cleanPlatesQueued ?? 1) - 1;
      chef.held = { kind: "plate", clean: true, ingredients: [] };
      return;
    }
    return;
  }

  // 5. Ingredient Crate
  if (tile.kind === "crate" && tile.crateIngredient) {
    if (!chef.held) {
      if (tile.item) {
        chef.held = tile.item;
        tile.item = null;
      } else {
        chef.held = {
          kind: "ingredient",
          ingredientId: tile.crateIngredient,
          state: "raw",
          chopProgress: 0,
        };
      }
      return;
    }
    // Holding a clean plate? Allow grabbing raw no-chop ingredients (like bun/nori/dough) straight onto plate!
    if (
      chef.held.kind === "plate" &&
      chef.held.clean &&
      !SKILLET_INGREDIENTS[tile.crateIngredient].needsChop &&
      !SKILLET_INGREDIENTS[tile.crateIngredient].cookTool
    ) {
      const incoming = { ingredientId: tile.crateIngredient, state: "raw" as const };
      if (canAddIngredientToPlate(chef.held.ingredients, incoming, cuisine)) {
        chef.held.ingredients.push(incoming);
      }
    }
    return;
  }

  // 6. Oven (only accepts bakeable plates!)
  if (tile.kind === "oven") {
    if (tile.onFire) return;
    if (
      chef.held?.kind === "plate" &&
      !tile.item &&
      canBakePlateInOven(cuisine, chef.held.ingredients, chef.held.baked, chef.held.burned)
    ) {
      tile.item = {
        ...chef.held,
        cookProgress: chef.held.cookProgress ?? 0,
        burnProgress: chef.held.burnProgress ?? 0,
      };
      chef.held = null;
      return;
    }
    if (!chef.held && tile.item) {
      chef.held = tile.item;
      tile.item = null;
      return;
    }
    return;
  }

  // 7. Generic stations (counter, pass_counter, sliding_counter when closed, conveyor, chop_board, stove, extinguisher_stand, floor)
  if (tile.onFire) return;

  // Combining when chef holds item AND tile already has an item:
  if (chef.held && tile.item) {
    // Chef holds ingredient, tile has cookware -> load into cookware
    if (chef.held.kind === "ingredient" && tile.item.kind === "cookware") {
      if (tryLoadIngredientIntoCookware(cuisine, tile.item, chef.held)) {
        chef.held = null;
      }
      return;
    }
    // Chef holds cookware, tile has ingredient -> scoop ingredient into cookware
    if (chef.held.kind === "cookware" && tile.item.kind === "ingredient") {
      if (tryLoadIngredientIntoCookware(cuisine, chef.held, tile.item)) {
        tile.item = null;
      }
      return;
    }
    // Chef holds ingredient, tile has clean plate -> add onto plate
    if (chef.held.kind === "ingredient" && tile.item.kind === "plate" && tile.item.clean) {
      const incoming = { ingredientId: chef.held.ingredientId, state: chef.held.state };
      if (canAddIngredientToPlate(tile.item.ingredients, incoming, cuisine)) {
        tile.item.ingredients.push(incoming);
        chef.held = null;
      }
      return;
    }
    // Chef holds clean plate, tile has ingredient -> pick ingredient onto plate
    if (chef.held.kind === "plate" && chef.held.clean && tile.item.kind === "ingredient") {
      const incoming = { ingredientId: tile.item.ingredientId, state: tile.item.state };
      if (canAddIngredientToPlate(chef.held.ingredients, incoming, cuisine)) {
        chef.held.ingredients.push(incoming);
        tile.item = null;
      }
      return;
    }
    // Chef holds clean plate, tile has cooked cookware -> pour onto plate!
    if (chef.held.kind === "plate" && tile.item.kind === "cookware") {
      tryPourCookwareOntoPlate(cuisine, tile.item, chef.held);
      return;
    }
    // Chef holds cooked cookware, tile has clean plate -> pour onto plate!
    if (chef.held.kind === "cookware" && tile.item.kind === "plate") {
      tryPourCookwareOntoPlate(cuisine, chef.held, tile.item);
      return;
    }
    // Chef holds clean plate, tile has clean plate -> merge ingredients onto one plate if valid!
    if (
      chef.held.kind === "plate" &&
      tile.item.kind === "plate" &&
      chef.held.clean &&
      tile.item.clean &&
      !chef.held.burned &&
      !tile.item.burned &&
      !chef.held.baked &&
      !tile.item.baked &&
      chef.held.ingredients.length > 0 &&
      tile.item.ingredients.length > 0
    ) {
      let merged = [...tile.item.ingredients];
      let allFit = true;
      for (const ing of chef.held.ingredients) {
        if (!canAddIngredientToPlate(merged, ing, cuisine)) {
          allFit = false;
          break;
        }
        merged = [...merged, ing];
      }
      if (allFit) {
        tile.item.ingredients = merged;
        chef.held.ingredients = [];
        return;
      }
    }
    // Otherwise swap items if not stove restriction
    if (tile.kind === "stove" && chef.held.kind !== "cookware") return;
    if (tile.kind === "extinguisher_stand" && chef.held.kind !== "extinguisher") return;
    const prev = tile.item;
    tile.item = chef.held;
    chef.held = prev;
    return;
  }

  // Pick up from tile
  if (!chef.held && tile.item) {
    chef.held = tile.item;
    tile.item = null;
    return;
  }

  // Place onto empty tile
  if (chef.held && !tile.item) {
    if (tile.kind === "stove" && chef.held.kind !== "cookware") return;
    if (tile.kind === "extinguisher_stand" && chef.held.kind !== "extinguisher") return;
    tile.item = chef.held;
    chef.held = null;
  }
}

function handleActionTap(
  state: SkilletState,
  chef: SkilletChef,
  events: SkilletEvent[]
) {
  if (state.phase !== "SHIFT") return;

  // 1. If holding a raw or chopped ingredient -> THROW it forward across counters/gaps!
  if (
    chef.held?.kind === "ingredient" &&
    (chef.held.state === "raw" || chef.held.state === "chopped")
  ) {
    const fx = chef.facingX === 0 && chef.facingY === 0 ? 0 : chef.facingX;
    const fy = chef.facingX === 0 && chef.facingY === 0 ? 1 : chef.facingY;
    const item = chef.held;
    chef.held = null;
    chef.throwsMade += 1;
    state.projectiles.push({
      id: `proj_${++state.nextProjSeq}`,
      team: chef.team,
      throwerId: chef.userId,
      item,
      x: chef.x + fx * 0.45,
      y: chef.y + fy * 0.45,
      vx: fx * THROW_SPEED_TILES_PER_SEC,
      vy: fy * THROW_SPEED_TILES_PER_SEC,
      distanceTraveled: 0,
    });
    events.push({
      type: "ITEM_THROWN",
      actorId: chef.userId,
      ingredientId: item.ingredientId,
    });
    return;
  }

  // 2. Otherwise pulse work (chop, wash, extinguish) on the faced tile (great for tap-based play & mobile!)
  const coord = getChefTargetTileCoord(state, chef);
  if (!coord) return;
  const tile = getTileAt(state, coord.x, coord.y);
  if (!tile) return;

  applyWorkPulse(state, chef, tile, 420, events);
}

function applyWorkPulse(
  state: SkilletState,
  chef: SkilletChef,
  tile: KitchenTile,
  dtMs: number,
  events: SkilletEvent[]
): boolean {
  // 1. Extinguish fire if holding extinguisher
  if (tile.onFire && chef.held?.kind === "extinguisher") {
    tile.fireProgress = (tile.fireProgress ?? 0) + dtMs / EXTINGUISH_DURATION_MS;
    if (tile.fireProgress >= 1) {
      tile.onFire = false;
      tile.fireProgress = 0;
      tile.fireSpreadTimerMs = 0;
      chef.firesExtinguished += 1;
      const ts = state.teams[chef.team];
      if (ts) ts.firesExtinguished += 1;
      events.push({
        type: "FIRE_EXTINGUISHED",
        team: chef.team,
        actorId: chef.userId,
        x: tile.x,
        y: tile.y,
      });
    }
    return true;
  }

  // 2. Chop raw choppable ingredient on chop_board (hands must be empty)
  if (
    !chef.held &&
    tile.kind === "chop_board" &&
    tile.item?.kind === "ingredient" &&
    tile.item.state === "raw" &&
    SKILLET_INGREDIENTS[tile.item.ingredientId].needsChop
  ) {
    tile.item.chopProgress = Math.min(1, tile.item.chopProgress + dtMs / CHOP_DURATION_MS);
    if (tile.item.chopProgress >= 1) {
      tile.item.state = "chopped";
      chef.chopsDone += 1;
    }
    return true;
  }

  // 3. Wash dirty plate at sink (hands must be empty)
  if (!chef.held && tile.kind === "sink" && (tile.dirtyPlatesQueued ?? 0) > 0) {
    tile.washProgress = (tile.washProgress ?? 0) + dtMs / WASH_DURATION_MS;
    if (tile.washProgress >= 1) {
      tile.washProgress = 0;
      tile.dirtyPlatesQueued = Math.max(0, (tile.dirtyPlatesQueued ?? 1) - 1);
      tile.cleanPlatesQueued = (tile.cleanPlatesQueued ?? 0) + 1;
      chef.dishesWashed += 1;
    }
    return true;
  }

  return false;
}

function advanceProjectiles(state: SkilletState, dtSec: number) {
  const remaining = [];
  for (const proj of state.projectiles) {
    const stepX = proj.vx * dtSec;
    const stepY = proj.vy * dtSec;
    const nx = proj.x + stepX;
    const ny = proj.y + stepY;
    const dist = proj.distanceTraveled + Math.hypot(stepX, stepY);

    const tx = Math.floor(nx);
    const ty = Math.floor(ny);
    const tile = getTileAt(state, tx, ty);

    // Hit boundary wall or team divider -> land on previous tile
    if (!tile || tile.kind === "wall" || (state.config.mode === "versus" && tile.team !== proj.team)) {
      const prevTile = getTileAt(state, Math.floor(proj.x), Math.floor(proj.y));
      if (prevTile && !prevTile.item && prevTile.kind !== "wall") {
        prevTile.item = proj.item;
      }
      continue;
    }

    // If passing over a teammate chef who has empty hands -> catch it cleanly!
    const catcher = state.chefs.find(
      (c) =>
        c.userId !== proj.throwerId &&
        c.team === proj.team &&
        !c.held &&
        Math.hypot(c.x - nx, c.y - ny) < 0.55
    );
    if (catcher) {
      catcher.held = proj.item;
      continue;
    }

    // If passing over a stove cookware that accepts this ingredient -> dunk it right in!
    if (
      tile.item?.kind === "cookware" &&
      dist >= 0.65 &&
      tryLoadIngredientIntoCookware(state.metrics.cuisine, tile.item, proj.item)
    ) {
      continue;
    }

    // Reached max throw distance -> settle on tile if empty (or nearest open floor/counter)
    if (dist >= THROW_MAX_DISTANCE) {
      if (
        !tile.item &&
        tile.kind !== "serve" &&
        tile.kind !== "trash" &&
        tile.kind !== "sink" &&
        tile.kind !== "plate_return" &&
        tile.kind !== "oven" &&
        tile.kind !== "stove"
      ) {
        tile.item = proj.item;
      } else if (tile.kind === "trash") {
        // Threw straight into the trash!
      } else {
        const prevTile = getTileAt(state, Math.floor(proj.x), Math.floor(proj.y));
        if (prevTile && !prevTile.item && prevTile.kind !== "wall") {
          prevTile.item = proj.item;
        }
      }
      continue;
    }

    proj.x = nx;
    proj.y = ny;
    proj.distanceTraveled = dist;
    remaining.push(proj);
  }
  state.projectiles = remaining;
}

function advanceStationsAndConveyors(
  state: SkilletState,
  dtMs: number,
  events: SkilletEvent[]
) {
  const newFires: Array<{ team: SkilletTeam; x: number; y: number }> = [];

  for (const tile of state.tiles) {
    // 1. Stove cooking & overcook fire
    if (tile.kind === "stove" && tile.item?.kind === "cookware" && tile.item.contents.length > 0 && !tile.onFire) {
      const cw = tile.item;
      if (!cw.burned) {
        if (cw.cookProgress < 1) {
          cw.cookProgress = Math.min(1, cw.cookProgress + dtMs / COOK_DURATION_MS);
        } else {
          cw.burnProgress = Math.min(1, cw.burnProgress + dtMs / OVERCOOK_GRACE_MS);
          if (cw.burnProgress >= 1) {
            cw.burned = true;
            tile.onFire = true;
            tile.fireProgress = 0;
            tile.fireSpreadTimerMs = 0;
            events.push({ type: "FIRE_STARTED", team: tile.team, x: tile.x, y: tile.y });
          }
        }
      }
    }

    // 2. Oven baking & overcook fire
    if (tile.kind === "oven" && tile.item?.kind === "plate" && !tile.onFire) {
      const pl = tile.item;
      if (!pl.burned) {
        if (!pl.baked) {
          pl.cookProgress = Math.min(1, (pl.cookProgress ?? 0) + dtMs / BAKE_DURATION_MS);
          if (pl.cookProgress >= 1) {
            pl.baked = true;
          }
        } else {
          pl.burnProgress = Math.min(1, (pl.burnProgress ?? 0) + dtMs / OVERCOOK_GRACE_MS);
          if (pl.burnProgress >= 1) {
            pl.burned = true;
            tile.onFire = true;
            tile.fireProgress = 0;
            tile.fireSpreadTimerMs = 0;
            events.push({ type: "FIRE_STARTED", team: tile.team, x: tile.x, y: tile.y });
          }
        }
      }
    }

    // 3. Fire spread timer
    if (tile.onFire) {
      tile.fireSpreadTimerMs = (tile.fireSpreadTimerMs ?? 0) + dtMs;
      if (tile.fireSpreadTimerMs >= FIRE_SPREAD_MS) {
        tile.fireSpreadTimerMs = 0;
        const dirs: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of dirs) {
          const nb = getTileAt(state, tile.x + dx, tile.y + dy);
          if (
            nb &&
            nb.team === tile.team &&
            !nb.onFire &&
            (nb.kind === "counter" || nb.kind === "pass_counter" || nb.kind === "chop_board" || nb.kind === "stove")
          ) {
            newFires.push({ team: nb.team, x: nb.x, y: nb.y });
            break;
          }
        }
      }
    }

    // 4. Conveyor belts move placed items cleanly
    if (
      (tile.kind === "conveyor_e" ||
        tile.kind === "conveyor_w" ||
        tile.kind === "conveyor_n" ||
        tile.kind === "conveyor_s") &&
      tile.item
    ) {
      tile.conveyorCooldownMs = (tile.conveyorCooldownMs ?? 0) + dtMs;
      const stepMs =
        state.twistActive && state.metrics.twist === "conveyor_reverse"
          ? CONVEYOR_STEP_MS * 0.72
          : CONVEYOR_STEP_MS;
      if (tile.conveyorCooldownMs >= stepMs) {
        tile.conveyorCooldownMs = 0;
        const flip = state.conveyorsReversed ? -1 : 1;
        const dx =
          tile.kind === "conveyor_e" ? 1 * flip : tile.kind === "conveyor_w" ? -1 * flip : 0;
        const dy =
          tile.kind === "conveyor_s" ? 1 * flip : tile.kind === "conveyor_n" ? -1 * flip : 0;
        const dest = getTileAt(state, tile.x + dx, tile.y + dy);
        if (
          dest &&
          dest.team === tile.team &&
          !dest.item &&
          (dest.kind === "conveyor_e" ||
            dest.kind === "conveyor_w" ||
            dest.kind === "conveyor_n" ||
            dest.kind === "conveyor_s" ||
            dest.kind === "counter" ||
            dest.kind === "pass_counter")
        ) {
          dest.item = tile.item;
          dest.conveyorCooldownMs = 0;
          tile.item = null;
        }
      }
    }
  }

  for (const nf of newFires) {
    const t = getTileAt(state, nf.x, nf.y);
    if (t && !t.onFire) {
      t.onFire = true;
      t.fireProgress = 0;
      t.fireSpreadTimerMs = 0;
      events.push({ type: "FIRE_STARTED", team: nf.team, x: nf.x, y: nf.y });
    }
  }
}

function finalizeMatch(state: SkilletState, events: SkilletEvent[]) {
  state.phase = "FINISHED";
  state.shiftRemainingMs = 0;

  if (state.config.mode === "coop") {
    const coop = state.teams.coop!;
    const [s1, s2, s3] = state.metrics.starThresholds;
    const stars: 0 | 1 | 2 | 3 =
      coop.score >= s3 ? 3 : coop.score >= s2 ? 2 : coop.score >= s1 ? 1 : 0;
    const summary =
      stars === 3
        ? `3-Star Kitchen Mastery! ${coop.score} tips (${coop.dishesServed} dishes served) on Seed ${state.metrics.seedCode}!`
        : stars >= 1
          ? `${stars}-Star Service! ${coop.score} tips (${coop.dishesServed} dishes) on Seed ${state.metrics.seedCode}.`
          : `Shift Complete — ${coop.score} tips (${coop.dishesServed} dishes). Replay Seed ${state.metrics.seedCode} to beat it!`;
    state.outcome = {
      winnerTeam: stars >= 1 ? "coop" : null,
      coopStars: stars,
      summary,
    };
  } else {
    const red = state.teams.red!;
    const blue = state.teams.blue!;
    const winnerTeam: SkilletTeam | "tie" =
      red.score > blue.score ? "red" : blue.score > red.score ? "blue" : "tie";
    const summary =
      winnerTeam === "tie"
        ? `Dead Heat on Seed ${state.metrics.seedCode}! Red ${red.score} – Blue ${blue.score} tips!`
        : `${winnerTeam === "red" ? "Red Kitchen" : "Blue Kitchen"} wins Seed ${state.metrics.seedCode} (${red.score} – ${blue.score} tips)!`;
    state.outcome = {
      winnerTeam,
      coopStars: 0,
      summary,
    };
  }

  events.push({
    type: "MATCH_FINISHED",
    summary: state.outcome.summary,
    coopStars: state.outcome.coopStars,
    winnerTeam: state.outcome.winnerTeam,
  });
}

function stepSimulation(state: SkilletState, dtMs: number, events: SkilletEvent[]) {
  const clampedDt = Math.max(16, Math.min(250, dtMs));
  const dtSec = clampedDt / 1000;
  state.elapsedMs += clampedDt;

  // Expire shouts & contextual tile pings
  for (const chef of state.chefs) {
    if (chef.shoutText && state.elapsedMs >= chef.shoutExpiresAtMs) {
      chef.shoutText = null;
    }
  }
  if (state.pings.length > 0) {
    state.pings = state.pings.filter((p) => state.elapsedMs < p.expiresAtMs);
  }

  // 1. Pre-Shift 6s Blueprint Preview Countdown
  if (state.phase === "PREVIEW") {
    state.previewRemainingMs = Math.max(0, state.previewRemainingMs - clampedDt);
    if (state.previewRemainingMs <= 0) {
      state.phase = "SHIFT";
      for (const ts of Object.values(state.teams)) {
        spawnNextOrderForTeam(state, ts);
        spawnNextOrderForTeam(state, ts);
        ts.orderSpawnCooldownMs = 14000;
      }
      events.push({
        type: "SHIFT_STARTED",
        seedCode: state.metrics.seedCode,
        cuisine: state.metrics.cuisine,
        archetype: state.metrics.archetype,
      });
    }
    return;
  }

  if (state.phase !== "SHIFT") return;

  // 2. Shift timer & halfway Mid-Match Kitchen Twist
  state.shiftRemainingMs = Math.max(0, state.shiftRemainingMs - clampedDt);
  if (!state.twistActive && state.shiftRemainingMs <= state.shiftDurationMs / 2) {
    state.twistActive = true;
    if (state.metrics.twist === "conveyor_reverse") {
      state.conveyorsReversed = true;
    }
    if (state.metrics.twist === "sliding_pass") {
      for (const tile of state.tiles) {
        if (tile.kind === "sliding_counter") tile.slidingOpen = true;
      }
      state.twistSlideTimerMs = SLIDE_TOGGLE_MS;
    }
    events.push({
      type: "TWIST_ACTIVATED",
      twist: state.metrics.twist,
      label: state.metrics.twistLabel,
      description: state.metrics.twistDescription,
    });
  }

  // Sliding pass periodic toggle after halfway twist
  if (state.twistActive && state.metrics.twist === "sliding_pass") {
    state.twistSlideTimerMs -= clampedDt;
    if (state.twistSlideTimerMs <= 0) {
      state.twistSlideTimerMs = SLIDE_TOGGLE_MS;
      for (const tile of state.tiles) {
        if (tile.kind === "sliding_counter") {
          // Only close if no chef is currently standing inside that tile!
          const occupiedByChef = state.chefs.some(
            (c) => Math.floor(c.x) === tile.x && Math.floor(c.y) === tile.y
          );
          if (tile.slidingOpen && !occupiedByChef) {
            tile.slidingOpen = false;
          } else {
            tile.slidingOpen = true;
          }
        }
      }
    }
  }

  // 3. Chef movement, dash timers, continuous hold-action (chop/wash/extinguish)
  for (const chef of state.chefs) {
    const wasDashing = chef.dashRemainingMs > 0;
    if (chef.dashRemainingMs > 0) {
      chef.dashRemainingMs = Math.max(0, chef.dashRemainingMs - clampedDt);
    }
    if (chef.dashCooldownMs > 0) {
      chef.dashCooldownMs = Math.max(0, chef.dashCooldownMs - clampedDt);
    }

    const tickSpeed = wasDashing
      ? CHEF_SPEED_TILES_PER_SEC * CHEF_DASH_MULTIPLIER
      : CHEF_SPEED_TILES_PER_SEC;
    const maxBudget = tickSpeed * 0.7;
    chef.moveBudgetTiles = Math.min(
      maxBudget,
      (chef.moveBudgetTiles ?? CHEF_SPEED_TILES_PER_SEC * 0.45) + tickSpeed * dtSec * 1.18
    );

    if (chef.clientPosTickSynced && !wasDashing && chef.dashRemainingMs <= 0) {
      chef.clientPosTickSynced = false;
      const mag = Math.hypot(chef.moveX, chef.moveY);
      if (mag > 0.02) {
        const nx = chef.moveX / Math.max(1, mag);
        const ny = chef.moveY / Math.max(1, mag);
        const speed = CHEF_SPEED_TILES_PER_SEC * Math.min(1, mag);
        chef.vx = nx * speed;
        chef.vy = ny * speed;
      } else {
        chef.vx = 0;
        chef.vy = 0;
      }
    } else {
      const prevX = chef.x;
      const prevY = chef.y;
      moveChefWithSliding(state, chef, dtSec);
      const movedDist = Math.hypot(chef.x - prevX, chef.y - prevY);
      chef.moveBudgetTiles = Math.max(0, chef.moveBudgetTiles - movedDist);
      chef.clientPosTickSynced = false;
    }

    chef.workingTileKey = null;
    if (chef.holdingAction) {
      const coord = getChefTargetTileCoord(state, chef);
      if (coord) {
        const target = getTileAt(state, coord.x, coord.y);
        if (target && applyWorkPulse(state, chef, target, clampedDt, events)) {
          chef.workingTileKey = `${target.x},${target.y}`;
        }
      }
    }
  }

  applySoftChefBumpSeparation(state, dtSec);
  advanceProjectiles(state, dtSec);
  advanceStationsAndConveyors(state, clampedDt, events);

  // 4. Advance team orders, order spawning, and dirty plate returns
  for (const ts of Object.values(state.teams)) {
    // Dirty plate return timers
    const nextReturns: number[] = [];
    for (const rem of ts.pendingPlateReturns) {
      const nrem = rem - clampedDt;
      if (nrem <= 0) {
        const pr = state.tiles.find(
          (t) => t.team === ts.team && t.kind === "plate_return"
        );
        if (pr) {
          pr.dirtyPlatesQueued = (pr.dirtyPlatesQueued ?? 0) + 1;
        }
      } else {
        nextReturns.push(nrem);
      }
    }
    ts.pendingPlateReturns = nextReturns;

    // Order countdowns & expirations
    const surviving: SkilletOrder[] = [];
    for (const ord of ts.orders) {
      ord.remainingMs -= clampedDt;
      if (ord.remainingMs <= 0) {
        ts.dishesFailed += 1;
        ts.tipStreak = 0;
        const penalty = 15;
        ts.score = Math.max(0, ts.score - penalty);
        events.push({
          type: "ORDER_EXPIRED",
          team: ts.team,
          recipeName: ord.recipeName,
          penalty,
        });
      } else {
        surviving.push(ord);
      }
    }
    ts.orders = surviving;

    // Periodic order spawning
    ts.orderSpawnCooldownMs -= clampedDt;
    const baseSpawnMs =
      state.twistActive && state.metrics.twist === "dinner_rush" ? 13000 : 18500;
    if (ts.orders.length === 0 || ts.orderSpawnCooldownMs <= 0) {
      spawnNextOrderForTeam(state, ts);
      ts.orderSpawnCooldownMs = baseSpawnMs;
    }
  }

  if (state.shiftRemainingMs <= 0) {
    finalizeMatch(state, events);
  }
}

export const SkilletRushModule: GameModule<
  SkilletState,
  SkilletInternalAction,
  SkilletPublicState,
  SkilletPrivateState,
  SkilletPublicState,
  SkilletEvent,
  Partial<SkilletConfig>
> = {
  slug: "skillet-rush",
  title: "Cook Rush",
  minPlayers: 1,
  maxPlayers: 4,

  createInitialState(
    players: GamePlayerSeed[],
    config: Partial<SkilletConfig> = {},
    seed = Date.now()
  ): SkilletState {
    const merged: SkilletConfig = {
      mode: config?.mode === "versus" ? "versus" : "coop",
      shiftSeconds: config?.shiftSeconds === 120 ? 120 : 180,
      cuisineOverride: config?.cuisineOverride,
      archetypeOverride: config?.archetypeOverride,
      seedOverride: config?.seedOverride,
    };

    const generated = generateKitchenLayout(merged, players.length, seed);
    const { deck: orderDeck, nextSeed } = buildSynchronizedOrderDeck(
      generated.metrics.cuisine,
      generated.nextSeed,
      64
    );

    const chefs: SkilletChef[] = players.map((p, idx) => {
      const team: SkilletTeam =
        merged.mode === "coop" ? "coop" : idx % 2 === 0 ? "red" : "blue";
      const teamSpawns = generated.spawnsByTeam[team] ?? generated.spawnsByTeam.coop!;
      const teamLocalIdx = merged.mode === "coop" ? idx : Math.floor(idx / 2);
      const spawn = teamSpawns[teamLocalIdx % teamSpawns.length]!;
      const parsedAvatar = p.avatarConfig
        ? AvatarConfigSchema.safeParse(p.avatarConfig)
        : null;
      const avatarConfig: AvatarConfig = parsedAvatar?.success
        ? parsedAvatar.data
        : generateRandomAvatarConfig((seed ^ ((idx + 1) * 7919)) >>> 0);
      return {
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        team,
        color: CHEF_COLORS[idx % CHEF_COLORS.length]!,
        avatarConfig,
        x: spawn.x,
        y: spawn.y,
        vx: 0,
        vy: 0,
        facingX: 0,
        facingY: 1,
        moveX: 0,
        moveY: 0,
        holdingAction: false,
        dashRemainingMs: 0,
        dashCooldownMs: 0,
        held: null,
        workingTileKey: null,
        roleTag: null,
        shoutText: null,
        shoutExpiresAtMs: 0,
        dishesServed: 0,
        chopsDone: 0,
        dishesWashed: 0,
        firesExtinguished: 0,
        throwsMade: 0,
        lastMoveSeq: 0,
        clientPosTickSynced: false,
        moveBudgetTiles: CHEF_SPEED_TILES_PER_SEC * 0.45,
      };
    });

    const makeTeamState = (team: SkilletTeam): SkilletTeamState => ({
      team,
      score: 0,
      tipStreak: 0,
      dishesServed: 0,
      dishesFailed: 0,
      firesExtinguished: 0,
      orders: [],
      nextOrderIndex: 0,
      orderSpawnCooldownMs: 14000,
      pendingPlateReturns: [],
    });

    const teams: Record<string, SkilletTeamState> =
      merged.mode === "coop"
        ? { coop: makeTeamState("coop") }
        : { red: makeTeamState("red"), blue: makeTeamState("blue") };

    const shiftDurationMs = merged.shiftSeconds * 1000;

    return {
      config: merged,
      rngState: nextSeed,
      seed: Math.abs((merged.seedOverride ?? seed) | 0) || 20261227,
      phase: "PREVIEW",
      elapsedMs: 0,
      previewRemainingMs: PREVIEW_DURATION_MS,
      shiftDurationMs,
      shiftRemainingMs: shiftDurationMs,
      twistActive: false,
      twistSlideTimerMs: SLIDE_TOGGLE_MS,
      conveyorsReversed: false,
      width: generated.width,
      height: generated.height,
      metrics: generated.metrics,
      tiles: generated.tiles,
      chefs,
      teams,
      orderDeck,
      projectiles: [],
      pings: [],
      nextOrderSeq: 0,
      nextProjSeq: 0,
      nextPingSeq: 0,
      recentEvents: [],
      outcome: null,
    };
  },

  validateAction(
    state: SkilletState,
    playerId: string,
    action: SkilletInternalAction
  ): ActionValidationResult {
    if (action.type === "TICK") {
      if (playerId !== "system") {
        return { valid: false, code: "FORBIDDEN", message: "TICK is server-only." };
      }
      if (!Number.isFinite(action.dtMs) || action.dtMs <= 0) {
        return { valid: false, code: "INVALID_TICK", message: "Tick duration must be finite and positive." };
      }
      return { valid: true };
    }
    if (state.phase === "FINISHED") {
      return { valid: false, code: "GAME_OVER", message: "The shift has already ended." };
    }
    const chef = state.chefs.find((c) => c.userId === playerId);
    if (!chef) {
      return { valid: false, code: "NOT_PLAYER", message: "You are not a chef in this kitchen." };
    }
    if (action.type === "INPUT") {
      if (!Number.isFinite(action.moveX) || !Number.isFinite(action.moveY)) {
        return { valid: false, code: "INVALID_INPUT", message: "Movement input must be finite." };
      }
      if (
        (action.x !== undefined && !Number.isFinite(action.x)) ||
        (action.y !== undefined && !Number.isFinite(action.y)) ||
        (action.seq !== undefined && !Number.isFinite(action.seq))
      ) {
        return { valid: false, code: "INVALID_INPUT", message: "Position input must be finite." };
      }
    } else if (action.type === "SHOUT") {
      if (!Object.prototype.hasOwnProperty.call(SKILLET_SHOUT_TEXT, action.key)) {
        return { valid: false, code: "INVALID_SHOUT", message: "Unknown kitchen shout." };
      }
    } else if (action.type === "PING_TILE") {
      if (!Number.isInteger(action.x) || !Number.isInteger(action.y)) {
        return { valid: false, code: "INVALID_TILE", message: "Ping coordinates must be whole integers." };
      }
    } else if (action.type === "SET_ROLE") {
      if (action.role !== null && !SKILLET_ROLE_IDS.includes(action.role)) {
        return { valid: false, code: "INVALID_ROLE", message: "Unknown kitchen role." };
      }
    }
    return { valid: true };
  },

  applyAction(
    prevState: SkilletState,
    playerId: string,
    action: SkilletInternalAction
  ): ActionApplyResult<SkilletState, SkilletEvent> {
    const check = this.validateAction(prevState, playerId, action);
    if (!check.valid) {
      throw new Error(`${check.code}: ${check.message}`);
    }

    const state = cloneState(prevState);
    const events: SkilletEvent[] = [];

    if (action.type === "TICK") {
      stepSimulation(state, action.dtMs, events);
      appendEvents(state, events);
      return { state, events };
    }

    const chef = state.chefs.find((c) => c.userId === playerId)!;

    switch (action.type) {
      case "INPUT": {
        chef.moveX = Math.max(-1, Math.min(1, action.moveX));
        chef.moveY = Math.max(-1, Math.min(1, action.moveY));
        if (typeof action.holdingAction === "boolean") {
          chef.holdingAction = action.holdingAction;
        }
        if (typeof action.seq === "number" && action.seq > (chef.lastMoveSeq ?? 0)) {
          chef.lastMoveSeq = action.seq;
        }

        const mag = Math.hypot(chef.moveX, chef.moveY);
        if (mag > 0.02) {
          const nx = chef.moveX / Math.max(1, mag);
          const ny = chef.moveY / Math.max(1, mag);
          if (Math.abs(nx) >= Math.abs(ny)) {
            chef.facingX = nx >= 0 ? 1 : -1;
            chef.facingY = 0;
          } else {
            chef.facingX = 0;
            chef.facingY = ny >= 0 ? 1 : -1;
          }
        }

        if (
          state.phase === "SHIFT" &&
          chef.dashRemainingMs <= 0 &&
          typeof action.x === "number" &&
          typeof action.y === "number"
        ) {
          const budget = chef.moveBudgetTiles ?? CHEF_SPEED_TILES_PER_SEC * 0.45;
          const movedDist = sweepChefValidated(state, chef, action.x, action.y, Math.max(0, budget));
          chef.moveBudgetTiles = Math.max(0, budget - movedDist);
          chef.clientPosTickSynced = true;
          if (mag > 0.02) {
            const nx = chef.moveX / Math.max(1, mag);
            const ny = chef.moveY / Math.max(1, mag);
            const speed = CHEF_SPEED_TILES_PER_SEC * Math.min(1, mag);
            chef.vx = nx * speed;
            chef.vy = ny * speed;
          } else {
            chef.vx = 0;
            chef.vy = 0;
          }
        }
        break;
      }

      case "INTERACT": {
        handleInteract(state, chef, events);
        break;
      }

      case "ACTION_TAP": {
        handleActionTap(state, chef, events);
        break;
      }

      case "DASH": {
        if (state.phase === "SHIFT" && chef.dashCooldownMs <= 0) {
          chef.dashRemainingMs = DASH_DURATION_MS;
          chef.dashCooldownMs = DASH_COOLDOWN_MS;
        }
        break;
      }

      case "SHOUT": {
        const meta = SKILLET_SHOUT_TEXT[action.key];
        const text = `${meta.emoji} ${meta.label}`;
        chef.shoutText = text;
        chef.shoutExpiresAtMs = state.elapsedMs + SHOUT_DURATION_MS;
        events.push({ type: "CHEF_SHOUT", actorId: chef.userId, text });
        break;
      }

      case "PING_TILE": {
        const tile = getTileAt(state, action.x, action.y);
        if (!tile) break;
        if (state.config.mode === "versus" && tile.team !== chef.team) break;

        let emoji = "🎯";
        let label = "Toss Here!";
        let urgent = false;

        if (tile.onFire) {
          emoji = "🔥";
          label = "Put Fire Out!";
          urgent = true;
        } else if (tile.kind === "crate" && tile.crateIngredient) {
          const ing = SKILLET_INGREDIENTS[tile.crateIngredient];
          emoji = ing.emoji;
          label = `Grab ${ing.shortName}!`;
        } else if (tile.kind === "chop_board") {
          emoji = "🔪";
          label = tile.item ? "Chop This!" : "Chop Here!";
        } else if (tile.kind === "stove" || tile.kind === "oven") {
          const isBurning =
            (tile.item?.kind === "cookware" && tile.item.burnProgress > 0.2) ||
            (tile.item?.kind === "plate" && (tile.item.burnProgress ?? 0) > 0.2);
          emoji = isBurning ? "⚠️" : "🍳";
          label = isBurning ? "Pull Food Now!" : tile.kind === "oven" ? "Check Oven!" : "Watch Stove!";
          urgent = isBurning;
        } else if (tile.kind === "sink" || tile.kind === "plate_return") {
          emoji = "🫧";
          label = "Wash Plates!";
          urgent = (tile.dirtyPlatesQueued ?? 0) > 0;
        } else if (tile.kind === "serve") {
          emoji = "🔔";
          label = "Serve Here!";
        } else if (tile.kind === "extinguisher_stand") {
          emoji = "🧯";
          label = "Extinguisher!";
          urgent = true;
        } else if (
          tile.kind === "conveyor_e" ||
          tile.kind === "conveyor_w" ||
          tile.kind === "conveyor_n" ||
          tile.kind === "conveyor_s"
        ) {
          emoji = "➡️";
          label = "Drop on Belt!";
        } else if (tile.item?.kind === "plate" && tile.item.clean) {
          emoji = "🍽️";
          label = "Clean Plate!";
        } else if (tile.item?.kind === "ingredient") {
          const ing = SKILLET_INGREDIENTS[tile.item.ingredientId];
          emoji = ing.emoji;
          label = `Grab ${ing.shortName}!`;
        }

        const ping: SkilletTilePing = {
          id: `ping_${++state.nextPingSeq}`,
          team: chef.team,
          actorId: chef.userId,
          actorName: chef.displayName,
          actorColor: chef.color,
          x: tile.x,
          y: tile.y,
          label,
          emoji,
          urgent,
          createdAtMs: state.elapsedMs,
          expiresAtMs: state.elapsedMs + PING_DURATION_MS,
        };

        // Keep at most 2 active pings per chef (and replace same-tile duplicate) and 6 total
        const filtered = state.pings.filter(
          (p) => !(p.actorId === chef.userId && p.x === tile.x && p.y === tile.y)
        );
        const bySame = filtered.filter((p) => p.actorId === chef.userId);
        const trimmed =
          bySame.length >= 2
            ? filtered.filter((p) => p.id !== bySame[0]!.id)
            : filtered;
        state.pings = [...trimmed, ping].slice(-6);

        events.push({
          type: "TILE_PINGED",
          team: chef.team,
          actorId: chef.userId,
          x: tile.x,
          y: tile.y,
          label,
          emoji,
          urgent,
        });
        break;
      }

      case "CLAIM_ORDER": {
        const ts = state.teams[chef.team];
        if (!ts) break;
        const ord = ts.orders.find((o) => o.orderId === action.orderId);
        if (!ord) break;
        const releasing = ord.claimedByUserId === chef.userId;
        if (releasing) {
          ord.claimedByUserId = null;
          ord.claimedByName = null;
          ord.claimedByColor = null;
        } else {
          ord.claimedByUserId = chef.userId;
          ord.claimedByName = chef.displayName;
          ord.claimedByColor = chef.color;
        }
        events.push({
          type: "ORDER_CLAIMED",
          team: chef.team,
          actorId: chef.userId,
          orderId: ord.orderId,
          claimed: !releasing,
        });
        break;
      }

      case "SET_ROLE": {
        const nextRole: SkilletRoleId | null = action.role;
        chef.roleTag = chef.roleTag === nextRole ? null : nextRole;
        events.push({
          type: "ROLE_SET",
          actorId: chef.userId,
          role: chef.roleTag,
        });
        break;
      }
    }

    appendEvents(state, events);
    return { state, events };
  },

  onTurnTimeout(state: SkilletState): ActionApplyResult<SkilletState, SkilletEvent> {
    return { state, events: [] };
  },

  getPublicState(state: SkilletState): SkilletPublicState {
    const { rngState: _r, orderDeck: _d, ...pub } = state;
    return pub;
  },

  getPrivateState(state: SkilletState, playerId: string): SkilletPrivateState {
    const chef = state.chefs.find((c) => c.userId === playerId);
    if (!chef) {
      return { userId: playerId, team: "coop", targetTile: null };
    }
    return {
      userId: playerId,
      team: chef.team,
      targetTile: getChefTargetTileCoord(state, chef),
      lastAckSeq: chef.lastMoveSeq ?? 0,
    };
  },

  getDisplayState(state: SkilletState): SkilletPublicState {
    return this.getPublicState(state);
  },

  isGameCompleted(state: SkilletState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: SkilletState): GameResultSummary | null {
    if (state.phase !== "FINISHED") return null;
    const winnerTeam = state.outcome?.winnerTeam;
    return {
      winningTeam:
        winnerTeam === "coop"
          ? `${state.outcome?.coopStars ?? 0}★ Kitchen`
          : winnerTeam === "red"
            ? "Red Kitchen"
            : winnerTeam === "blue"
              ? "Blue Kitchen"
              : "Tie",
      headline: state.outcome?.summary ?? "Shift Complete",
      players: state.chefs.map((c) => {
        const isWinner =
          winnerTeam === "coop"
            ? (state.outcome?.coopStars ?? 0) >= 1
            : winnerTeam === c.team;
        return {
          userId: c.userId,
          displayName: c.displayName,
          score: state.teams[c.team]?.score ?? 0,
          isWinner,
          roleLabel:
            c.team === "coop"
              ? `${c.dishesServed} served`
              : `${c.team === "red" ? "Red" : "Blue"} · ${c.dishesServed} served`,
        };
      }),
    };
  },
};
