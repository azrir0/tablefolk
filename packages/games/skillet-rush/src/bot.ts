import { getChefTargetTileCoord, getTileAt } from "./engine.js";
import {
  SKILLET_INGREDIENTS,
  canAcceptInCookware,
  canAddIngredientToPlate,
  canBakePlateInOven,
  findRecipeById,
  matchesRecipe,
} from "./recipes.js";
import {
  isTileWalkable,
  tileIndex,
  type KitchenTile,
  type PlatedIngredient,
  type SkilletChef,
  type SkilletClientAction,
  type SkilletOrder,
  type SkilletState,
} from "./types.js";

const ORTHO: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

interface BotGoal {
  tile: KitchenTile;
  mode: "interact" | "work";
}

function findNextStepTowardTile(
  state: SkilletState,
  chef: SkilletChef,
  target: KitchenTile
): { moveX: number; moveY: number; arrived: boolean } {
  const startX = Math.floor(chef.x);
  const startY = Math.floor(chef.y);

  // Check if we're already orthogonally adjacent to target tile
  const distToTargetCenter = Math.hypot(
    target.x + 0.5 - chef.x,
    target.y + 0.5 - chef.y
  );
  const isOrthoAdj =
    Math.abs(startX - target.x) + Math.abs(startY - target.y) === 1;

  if (isOrthoAdj && distToTargetCenter <= 1.15) {
    // Steer gently toward center of current tile while facing target tile
    const faceX = Math.sign(target.x - startX);
    const faceY = Math.sign(target.y - startY);
    const aligned = chef.facingX === faceX && chef.facingY === faceY;
    const targetCoord = getChefTargetTileCoord(state, chef);
    if (aligned && targetCoord && targetCoord.x === target.x && targetCoord.y === target.y) {
      return { moveX: 0, moveY: 0, arrived: true };
    }
    return { moveX: faceX * 0.45, moveY: faceY * 0.45, arrived: false };
  }

  // BFS from all walkable floor tiles adjacent to target back toward chef's tile
  const goals = new Set<number>();
  for (const [dx, dy] of ORTHO) {
    const nx = target.x + dx;
    const ny = target.y + dy;
    const nt = getTileAt(state, nx, ny);
    if (
      nt &&
      isTileWalkable(nt) &&
      (state.config.mode === "coop" || nt.team === chef.team)
    ) {
      goals.add(tileIndex(state.width, nx, ny));
    }
  }
  if (goals.size === 0) return { moveX: 0, moveY: 0, arrived: false };

  const startIdx = tileIndex(state.width, startX, startY);
  const parent = new Map<number, number>();
  const queue: number[] = [startIdx];
  parent.set(startIdx, startIdx);

  let foundGoal: number | null = null;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (goals.has(curr)) {
      foundGoal = curr;
      break;
    }
    const cx = curr % state.width;
    const cy = Math.floor(curr / state.width);
    for (const [dx, dy] of ORTHO) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nt = getTileAt(state, nx, ny);
      if (!nt || !isTileWalkable(nt)) continue;
      if (state.config.mode === "versus" && nt.team !== chef.team) continue;
      const nIdx = tileIndex(state.width, nx, ny);
      if (parent.has(nIdx)) continue;
      parent.set(nIdx, curr);
      queue.push(nIdx);
    }
  }

  if (foundGoal === null) return { moveX: 0, moveY: 0, arrived: false };

  // Trace back to first step after startIdx
  let step = foundGoal;
  while (parent.get(step) !== startIdx && step !== startIdx) {
    step = parent.get(step)!;
  }
  const destX = (step % state.width) + 0.5;
  const destY = Math.floor(step / state.width) + 0.5;
  const vx = destX - chef.x;
  const vy = destY - chef.y;
  const len = Math.hypot(vx, vy) || 1;
  return { moveX: vx / len, moveY: vy / len, arrived: false };
}

function getTeamTiles(state: SkilletState, team: SkilletChef["team"]): KitchenTile[] {
  return state.tiles.filter((t) => state.config.mode === "coop" || t.team === team);
}

function closestTile(chef: SkilletChef, tiles: KitchenTile[]): KitchenTile | null {
  if (tiles.length === 0) return null;
  let best = tiles[0]!;
  let bestD = Infinity;
  for (const t of tiles) {
    const d = Math.hypot(t.x + 0.5 - chef.x, t.y + 0.5 - chef.y);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function isPlateCompatibleWithOrder(
  plateIngredients: readonly PlatedIngredient[],
  order: SkilletOrder
): boolean {
  const pool = [...order.requiredIngredients];
  for (const item of plateIngredients) {
    const idx = pool.findIndex(
      (r) => r.ingredientId === item.ingredientId && r.state === item.state
    );
    if (idx === -1) return false;
    pool.splice(idx, 1);
  }
  return true;
}

function findMissingIngredientForOrder(
  order: SkilletOrder,
  plateIngredients: readonly PlatedIngredient[]
): PlatedIngredient | null {
  const pool = [...plateIngredients];
  for (const req of order.requiredIngredients) {
    const idx = pool.findIndex(
      (p) => p.ingredientId === req.ingredientId && p.state === req.state
    );
    if (idx >= 0) {
      pool.splice(idx, 1);
    } else {
      return req;
    }
  }
  return null;
}

function chooseBotGoal(state: SkilletState, chef: SkilletChef): BotGoal | null {
  const teamTiles = getTeamTiles(state, chef.team);
  const teamState = state.teams[chef.team];
  if (!teamState) return null;
  const cuisine = state.metrics.cuisine;
  const activeOrders = teamState.orders;
  const targetOrder = activeOrders[0] ?? null;

  const fireTiles = teamTiles.filter((t) => t.onFire);
  const extStands = teamTiles.filter(
    (t) => t.item?.kind === "extinguisher"
  );
  const serveTile = teamTiles.find((t) => t.kind === "serve") ?? null;
  const trashTile = teamTiles.find((t) => t.kind === "trash") ?? null;
  const sinkTile = teamTiles.find((t) => t.kind === "sink") ?? null;
  const plateReturn = teamTiles.find((t) => t.kind === "plate_return") ?? null;
  const ovenTile = teamTiles.find((t) => t.kind === "oven") ?? null;
  const emptyCounters = teamTiles.filter(
    (t) => (t.kind === "counter" || t.kind === "pass_counter") && !t.item && !t.onFire
  );

  // 1. FIRE EMERGENCY!
  if (fireTiles.length > 0) {
    if (chef.held?.kind === "extinguisher") {
      return { tile: closestTile(chef, fireTiles)!, mode: "work" };
    }
    if (chef.held) {
      const drop = closestTile(chef, emptyCounters) ?? trashTile;
      return drop ? { tile: drop, mode: "interact" } : null;
    }
    const ext = closestTile(chef, extStands);
    if (ext) return { tile: ext, mode: "interact" };
  }

  // Return fire extinguisher once fires are out
  if (chef.held?.kind === "extinguisher") {
    const stand =
      teamTiles.find((t) => t.kind === "extinguisher_stand" && !t.item) ??
      closestTile(chef, emptyCounters);
    return stand ? { tile: stand, mode: "interact" } : null;
  }

  // 2. If holding a DIRTY plate -> drop at Sink
  if (chef.held?.kind === "plate" && !chef.held.clean) {
    return sinkTile ? { tile: sinkTile, mode: "interact" } : null;
  }

  // 3. If holding a CLEAN plate
  if (chef.held?.kind === "plate" && chef.held.clean) {
    const plate = chef.held;
    if (plate.burned) {
      return trashTile ? { tile: trashTile, mode: "interact" } : null;
    }
    if (
      plate.ingredients.length > 0 &&
      activeOrders.length > 0 &&
      !activeOrders.some((o) => isPlateCompatibleWithOrder(plate.ingredients, o))
    ) {
      return trashTile ? { tile: trashTile, mode: "interact" } : null;
    }
    // Ready to serve?
    const matchesAny = activeOrders.some((o) => {
      const rec = findRecipeById(o.recipeId);
      return rec ? matchesRecipe(plate.ingredients, plate.baked, rec) : false;
    });
    if (matchesAny && serveTile) {
      return { tile: serveTile, mode: "interact" };
    }
    // Ready to bake in Oven (pasta_pizza)?
    if (
      ovenTile &&
      !ovenTile.item &&
      !ovenTile.onFire &&
      targetOrder?.requiresBake &&
      canBakePlateInOven(cuisine, plate.ingredients, plate.baked, plate.burned) &&
      findMissingIngredientForOrder(targetOrder, plate.ingredients) === null
    ) {
      return { tile: ovenTile, mode: "interact" };
    }
    // Can pour a cooked cookware directly onto our held plate (or wait at nearly-done stove)?
    const readyStove = teamTiles.find(
      (t) =>
        t.item?.kind === "cookware" &&
        !t.item.burned &&
        t.item.contents.length > 0 &&
        t.item.cookProgress >= 0.85 &&
        t.item.contents.every((c) =>
          canAddIngredientToPlate(
            plate.ingredients,
            { ingredientId: c.ingredientId, state: "cooked" },
            cuisine
          )
        )
    );
    if (readyStove) {
      return {
        tile: readyStove,
        mode: readyStove.item?.kind === "cookware" && readyStove.item.cookProgress >= 1 ? "interact" : "work",
      };
    }

    // Drop clean plate onto an empty counter so we can chop/prep missing ingredients
    const drop = closestTile(chef, emptyCounters);
    if (drop) return { tile: drop, mode: "interact" };
  }

  // 4. If holding COOKWARE
  if (chef.held?.kind === "cookware") {
    if (chef.held.burned) {
      return trashTile ? { tile: trashTile, mode: "interact" } : null;
    }
    const emptyStove = teamTiles.find((t) => t.kind === "stove" && !t.item && !t.onFire);
    if (emptyStove) return { tile: emptyStove, mode: "interact" };
    const drop = closestTile(chef, emptyCounters);
    return drop ? { tile: drop, mode: "interact" } : null;
  }

  // 5. If holding an INGREDIENT
  if (chef.held?.kind === "ingredient") {
    const ing = chef.held;
    if (ing.state === "burned") {
      return trashTile ? { tile: trashTile, mode: "interact" } : null;
    }
    const meta = SKILLET_INGREDIENTS[ing.ingredientId];
    // Needs chopping?
    if (ing.state === "raw" && meta.needsChop) {
      const emptyBoard = closestTile(
        chef,
        teamTiles.filter((t) => t.kind === "chop_board" && !t.item && !t.onFire)
      );
      if (emptyBoard) return { tile: emptyBoard, mode: "interact" };
    }
    // Needs cooking in pot/pan?
    const needsCook =
      targetOrder?.requiredIngredients.some(
        (r) => r.ingredientId === ing.ingredientId && r.state === "cooked"
      ) ?? false;
    if (needsCook && (meta.cookTool === "pot" || meta.cookTool === "pan")) {
      const matchingStove = closestTile(
        chef,
        teamTiles.filter(
          (t) =>
            t.kind === "stove" &&
            !t.onFire &&
            t.item?.kind === "cookware" &&
            !t.item.burned &&
            canAcceptInCookware(
              t.item.tool,
              cuisine,
              ing.ingredientId,
              ing.state,
              t.item.contents
            )
        )
      );
      if (matchingStove) return { tile: matchingStove, mode: "interact" };
    }
    // Otherwise place onto an existing clean plate that is compatible with an active order (prefer targetOrder + most filled!)
    const validPlateCandidates = teamTiles.filter(
      (t) =>
        !t.onFire &&
        t.item?.kind === "plate" &&
        t.item.clean &&
        !t.item.burned &&
        !t.item.baked &&
        canAddIngredientToPlate(
          t.item.ingredients,
          { ingredientId: ing.ingredientId, state: ing.state },
          cuisine
        ) &&
        activeOrders.some((o) =>
          isPlateCompatibleWithOrder(
            [...(t.item!.kind === "plate" ? t.item!.ingredients : []), { ingredientId: ing.ingredientId, state: ing.state }],
            o
          )
        )
    );
    validPlateCandidates.sort((a, b) => {
      const aMatch = targetOrder && a.item?.kind === "plate" && isPlateCompatibleWithOrder([...a.item.ingredients, { ingredientId: ing.ingredientId, state: ing.state }], targetOrder) ? 1 : 0;
      const bMatch = targetOrder && b.item?.kind === "plate" && isPlateCompatibleWithOrder([...b.item.ingredients, { ingredientId: ing.ingredientId, state: ing.state }], targetOrder) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return (
        (b.item?.kind === "plate" ? b.item.ingredients.length : 0) -
        (a.item?.kind === "plate" ? a.item.ingredients.length : 0)
      );
    });
    const validPlateTile = validPlateCandidates[0] ?? null;
    if (validPlateTile) return { tile: validPlateTile, mode: "interact" };

    // Drop on open counter or trash if unuseable
    const drop = closestTile(chef, emptyCounters) ?? trashTile;
    return drop ? { tile: drop, mode: "interact" } : null;
  }

  // --- HANDS ARE EMPTY ---

  // 6. Pull finished baked pizza from Oven BEFORE it burns!
  if (ovenTile && ovenTile.item?.kind === "plate" && (ovenTile.item.baked || ovenTile.item.burned)) {
    return { tile: ovenTile, mode: "interact" };
  }

  // 7. Pick up any already-complete plate on a counter to serve it!
  const readyCounterPlate = teamTiles.find(
    (t) =>
      !t.onFire &&
      t.item?.kind === "plate" &&
      t.item.clean &&
      !t.item.burned &&
      activeOrders.some((o) => {
        const rec = findRecipeById(o.recipeId);
        return rec ? matchesRecipe(t.item!.kind === "plate" ? t.item!.ingredients : [], t.item!.kind === "plate" ? t.item!.baked : false, rec) : false;
      })
  );
  if (readyCounterPlate) return { tile: readyCounterPlate, mode: "interact" };

  // 8. Pick up ready-to-bake pizza plate and put in oven
  if (ovenTile && !ovenTile.item && !ovenTile.onFire && targetOrder?.requiresBake) {
    const rawPizzaTile = teamTiles.find(
      (t) =>
        t.kind !== "oven" &&
        !t.onFire &&
        t.item?.kind === "plate" &&
        t.item.clean &&
        !t.item.baked &&
        canBakePlateInOven(cuisine, t.item.ingredients, t.item.baked, t.item.burned) &&
        findMissingIngredientForOrder(targetOrder, t.item.ingredients) === null
    );
    if (rawPizzaTile) return { tile: rawPizzaTile, mode: "interact" };
  }

  // 9. Rescue cooked (or nearly done!) stove cookware BEFORE it burns by grabbing the best matching clean plate!
  const urgentCookedStove = teamTiles.find((t) => {
    if (
      t.kind !== "stove" ||
      t.onFire ||
      t.item?.kind !== "cookware" ||
      t.item.burned ||
      t.item.contents.length === 0 ||
      t.item.cookProgress < 0.85
    ) {
      return false;
    }
    // For soups, let a 1-item pot wait for a 2nd veggie unless burnProgress > 0.3 or a plate already has 1 cooked veggie
    if (cuisine === "soups" && t.item.contents.length < 2 && t.item.burnProgress < 0.3) {
      const hasPartialSoupPlate = teamTiles.some(
        (pt) => pt.item?.kind === "plate" && pt.item.clean && pt.item.ingredients.length >= 1
      );
      if (!hasPartialSoupPlate) return false;
    }
    return true;
  });
  if (urgentCookedStove) {
    const acceptingPlates = teamTiles.filter(
      (t) =>
        !t.onFire &&
        t.item?.kind === "plate" &&
        t.item.clean &&
        !t.item.burned &&
        !t.item.baked &&
        urgentCookedStove.item?.kind === "cookware" &&
        urgentCookedStove.item.contents.every((c) =>
          canAddIngredientToPlate(
            t.item!.kind === "plate" ? t.item!.ingredients : [],
            { ingredientId: c.ingredientId, state: "cooked" },
            cuisine
          )
        )
    );
    acceptingPlates.sort(
      (a, b) =>
        (b.item?.kind === "plate" ? b.item.ingredients.length : 0) -
        (a.item?.kind === "plate" ? a.item.ingredients.length : 0)
    );
    const cleanPlateTile =
      acceptingPlates[0] ??
      (sinkTile && (sinkTile.cleanPlatesQueued ?? 0) > 0 ? sinkTile : null);
    if (cleanPlateTile) return { tile: cleanPlateTile, mode: "interact" };
  }

  // 10. Clean up burned cookware or obsolete stale plates that don't match any active order
  const burnedStove = teamTiles.find(
    (t) => t.kind === "stove" && !t.onFire && t.item?.kind === "cookware" && t.item.burned
  );
  if (burnedStove) return { tile: burnedStove, mode: "interact" };
  if (activeOrders.length > 0) {
    const stalePlate = teamTiles.find(
      (t) =>
        !t.onFire &&
        t.item?.kind === "plate" &&
        t.item.clean &&
        t.item.ingredients.length > 0 &&
        !activeOrders.some((o) =>
          isPlateCompatibleWithOrder(
            t.item!.kind === "plate" ? t.item!.ingredients : [],
            o
          )
        )
    );
    if (stalePlate) return { tile: stalePlate, mode: "interact" };
  }

  // 11. Wash dirty plates if sink has dirty plates or plate_return has dirty plates & clean plates are low
  const cleanPlatesAvailable =
    teamTiles.filter((t) => t.item?.kind === "plate" && t.item.clean).length +
    (sinkTile?.cleanPlatesQueued ?? 0);
  if (sinkTile && (sinkTile.dirtyPlatesQueued ?? 0) > 0 && cleanPlatesAvailable < 2) {
    return { tile: sinkTile, mode: "work" };
  }
  if (plateReturn && (plateReturn.dirtyPlatesQueued ?? 0) > 0 && cleanPlatesAvailable < 2) {
    return { tile: plateReturn, mode: "interact" };
  }

  // 12. Chop any raw choppable ingredient sitting on a chop_board!
  const activeBoard = closestTile(
    chef,
    teamTiles.filter(
      (t) =>
        t.kind === "chop_board" &&
        !t.onFire &&
        t.item?.kind === "ingredient" &&
        t.item.state === "raw" &&
        SKILLET_INGREDIENTS[t.item.ingredientId].needsChop
    )
  );
  if (activeBoard) return { tile: activeBoard, mode: "work" };

  // 13. Pick up a chopped ingredient sitting on a board/counter and advance it!
  const choppedItemTile = closestTile(
    chef,
    teamTiles.filter(
      (t) =>
        !t.onFire &&
        t.item?.kind === "ingredient" &&
        t.item.state === "chopped"
    )
  );
  if (choppedItemTile) return { tile: choppedItemTile, mode: "interact" };

  // 14. Pick up a clean plate from sink output if none on counters
  if (
    sinkTile &&
    (sinkTile.cleanPlatesQueued ?? 0) > 0 &&
    teamTiles.filter((t) => t.item?.kind === "plate" && t.item.clean).length === 0
  ) {
    return { tile: sinkTile, mode: "interact" };
  }

  // 15. Work on the leftmost active ticket!
  if (targetOrder) {
    // Pick best partial clean plate on counters that is COMPATIBLE with targetOrder!
    const partialPlates = teamTiles.filter(
      (t) =>
        !t.onFire &&
        t.item?.kind === "plate" &&
        t.item.clean &&
        !t.item.burned &&
        !t.item.baked &&
        isPlateCompatibleWithOrder(t.item.ingredients, targetOrder)
    );
    const bestPlate =
      partialPlates.sort(
        (a, b) =>
          (b.item?.kind === "plate" ? b.item.ingredients.length : 0) -
          (a.item?.kind === "plate" ? a.item.ingredients.length : 0)
      )[0]?.item;

    const currentOnPlate =
      bestPlate?.kind === "plate" ? bestPlate.ingredients : [];

    // Count items already cooking in pots/pans so we don't over-grab endlessly
    const cookingCounts = new Map<string, number>();
    for (const t of teamTiles) {
      if (t.item?.kind === "cookware" && !t.item.burned) {
        for (const c of t.item.contents) {
          cookingCounts.set(c.ingredientId, (cookingCounts.get(c.ingredientId) ?? 0) + 1);
        }
      }
    }

    // Find next required ingredient not yet on plate or already cooking
    const accounted = [...currentOnPlate];
    let needed: PlatedIngredient | null = null;
    for (const req of targetOrder.requiredIngredients) {
      const pIdx = accounted.findIndex(
        (a) => a.ingredientId === req.ingredientId && a.state === req.state
      );
      if (pIdx >= 0) {
        accounted.splice(pIdx, 1);
        continue;
      }
      if (req.state === "cooked" && (cookingCounts.get(req.ingredientId) ?? 0) > 0) {
        cookingCounts.set(req.ingredientId, cookingCounts.get(req.ingredientId)! - 1);
        continue;
      }
      needed = req;
      break;
    }

    if (needed) {
      const crate = teamTiles.find(
        (t) => t.kind === "crate" && t.crateIngredient === needed!.ingredientId
      );
      if (crate) return { tile: crate, mode: "interact" };
    }
  }

  // 16. Idle chores: wash any remaining dirty plates
  if (sinkTile && (sinkTile.dirtyPlatesQueued ?? 0) > 0) {
    return { tile: sinkTile, mode: "work" };
  }
  if (plateReturn && (plateReturn.dirtyPlatesQueued ?? 0) > 0) {
    return { tile: plateReturn, mode: "interact" };
  }

  return null;
}

/**
 * Returns 1–2 actions for an AI Sous-Chef Bot on this bot sweep tick.
 */
export function computeSkilletBotActions(
  state: SkilletState,
  botUserId: string
): SkilletClientAction[] {
  if (state.phase !== "SHIFT") {
    return [{ type: "INPUT", moveX: 0, moveY: 0, holdingAction: false }];
  }
  const chef = state.chefs.find((c) => c.userId === botUserId);
  if (!chef) return [];

  const goal = chooseBotGoal(state, chef);
  if (!goal) {
    return [{ type: "INPUT", moveX: 0, moveY: 0, holdingAction: false }];
  }

  const nav = findNextStepTowardTile(state, chef, goal.tile);
  if (!nav.arrived) {
    return [
      {
        type: "INPUT",
        moveX: nav.moveX,
        moveY: nav.moveY,
        holdingAction: false,
      },
    ];
  }

  if (goal.mode === "work") {
    return [{ type: "INPUT", moveX: 0, moveY: 0, holdingAction: true }];
  }

  return [
    { type: "INPUT", moveX: 0, moveY: 0, holdingAction: false },
    { type: "INTERACT" },
  ];
}
