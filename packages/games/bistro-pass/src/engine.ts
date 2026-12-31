import {
  nextRandom,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import {
  getDefaultWaveTargets,
  getRecipesForWave,
  getWaveIngredientPool,
  INGREDIENT_CATALOG,
  WAVE_NAMES,
} from "./recipes.js";
import {
  BISTRO_SHOUT_KEYS,
  INGREDIENT_IDS,
  MAX_COUNTER_SLOTS,
  MAX_KITCHEN_HEARTS,
  SHOUT_DURATION_MS,
  TOTAL_WAVES,
  WAVE_INTERMISSION_MS,
  type BistroAction,
  type BistroConfig,
  type BistroDisplayState,
  type BistroEvent,
  type BistroLogEntry,
  type BistroMode,
  type BistroOutcome,
  type BistroPlayer,
  type BistroPrivateState,
  type BistroPublicPlayer,
  type BistroPublicState,
  type BistroShoutKey,
  type BistroState,
  type ChefShout,
  type ChefStats,
  type CounterItem,
  type DishOrder,
  type IngredientId,
  type MvpAward,
  type NeighborLaneSummary,
  type PassDirection,
  type SupplyRouteHint,
  type WaveNumber,
} from "./types.js";

export function getLeftNeighborIndex(index: number, playerCount: number): number {
  return (index - 1 + playerCount) % playerCount;
}

export function getRightNeighborIndex(index: number, playerCount: number): number {
  return (index + 1) % playerCount;
}

export function getDirectionalHops(
  fromIndex: number,
  toIndex: number,
  playerCount: number
): { leftHops: number; rightHops: number; minHops: number } {
  const leftHops = (fromIndex - toIndex + playerCount) % playerCount;
  const rightHops = (toIndex - fromIndex + playerCount) % playerCount;
  return { leftHops, rightHops, minHops: Math.min(leftHops, rightHops) };
}

export interface RingChefView {
  userId: string;
  displayName: string;
  activeOrder: DishOrder;
  counter: readonly CounterItem[];
}

export function getUnfilledIngredientIds(order: DishOrder): IngredientId[] {
  return order.slots.filter((s) => !s.filled).map((s) => s.ingredientId);
}

/**
 * Pure circular shortest-path helper used by both Smart Supply-Chain Compass (Cozy mode)
 * and Cooperative Sous-Chef Bots.
 */
export function findShortestSupplyDirection(
  players: readonly RingChefView[],
  fromUserId: string,
  ingredientId: IngredientId,
  itemPrepped = false
): SupplyRouteHint {
  const n = players.length;
  const fromIdx = players.findIndex((p) => p.userId === fromUserId);
  if (fromIdx < 0 || n === 0) {
    return {
      direction: "none",
      targetUserId: null,
      targetName: null,
      hops: 0,
      needsPrepForSelf: false,
      urgent: false,
    };
  }

  const self = players[fromIdx]!;
  const selfMatchingSlots = self.activeOrder.slots.filter(
    (s) => !s.filled && s.ingredientId === ingredientId
  );
  if (selfMatchingSlots.length > 0) {
    const canPlateNow = selfMatchingSlots.some((s) => !s.requiresPrep || itemPrepped);
    return {
      direction: "self",
      targetUserId: self.userId,
      targetName: self.displayName,
      hops: 0,
      needsPrepForSelf: !canPlateNow,
      urgent: self.activeOrder.remainingMs <= 16_000,
    };
  }

  if (n < 2) {
    return {
      direction: "none",
      targetUserId: null,
      targetName: null,
      hops: 0,
      needsPrepForSelf: false,
      urgent: false,
    };
  }

  const leftNeighbor = players[getLeftNeighborIndex(fromIdx, n)]!;
  const rightNeighbor = players[getRightNeighborIndex(fromIdx, n)]!;

  let best: {
    direction: PassDirection;
    targetUserId: string;
    targetName: string;
    hops: number;
    remainingMs: number;
  } | null = null;

  for (let j = 0; j < n; j++) {
    if (j === fromIdx) continue;
    const candidate = players[j]!;
    const needsIt = candidate.activeOrder.slots.some(
      (s) => !s.filled && s.ingredientId === ingredientId
    );
    if (!needsIt) continue;

    const { leftHops, rightHops, minHops } = getDirectionalHops(fromIdx, j, n);
    let direction: PassDirection;
    if (leftHops < rightHops) {
      direction = "left";
    } else if (rightHops < leftHops) {
      direction = "right";
    } else {
      // Equidistant around the ring (e.g. opposite seat or 2p partner): favor less crowded neighbor
      direction =
        leftNeighbor.counter.length <= rightNeighbor.counter.length ? "left" : "right";
    }

    const candRemaining = candidate.activeOrder.remainingMs;
    if (
      !best ||
      minHops < best.hops ||
      (minHops === best.hops && candRemaining < best.remainingMs)
    ) {
      best = {
        direction,
        targetUserId: candidate.userId,
        targetName: candidate.displayName,
        hops: minHops,
        remainingMs: candRemaining,
      };
    }
  }

  if (!best) {
    return {
      direction: "none",
      targetUserId: null,
      targetName: null,
      hops: 0,
      needsPrepForSelf: false,
      urgent: false,
    };
  }

  return {
    direction: best.direction,
    targetUserId: best.targetUserId,
    targetName: best.targetName,
    hops: best.hops,
    needsPrepForSelf: false,
    urgent: best.remainingMs <= 16_000,
  };
}

function emptyStats(): ChefStats {
  return {
    dishesCompleted: 0,
    ingredientsPlated: 0,
    prepsDone: 0,
    itemsPassed: 0,
    helpfulPasses: 0,
    itemsTrashed: 0,
    ordersExpired: 0,
    maxCounterLoad: 0,
    score: 0,
  };
}

function appendLog(
  log: readonly BistroLogEntry[],
  wave: WaveNumber,
  text: string,
  tone: BistroLogEntry["tone"] = "neutral"
): BistroLogEntry[] {
  const entry: BistroLogEntry = {
    id: `bp_log_${log.length + 1}_${wave}_${text.slice(0, 8)}`,
    wave,
    text,
    tone,
  };
  return [...log.slice(-39), entry];
}

function computeOrderDurationMs(
  baseTimerMs: number,
  mode: BistroMode,
  playerCount: number
): number {
  const modeFactor = mode === "cozy" ? 1.18 : 1.0;
  const ringExtraMs = Math.max(0, playerCount - 4) * 3_500;
  return Math.round(baseTimerMs * modeFactor) + ringExtraMs;
}

function dealOrderForWave(
  wave: WaveNumber,
  mode: BistroMode,
  playerCount: number,
  seed: number,
  nextEntityId: number,
  avoidRecipeIds: readonly string[] = []
): { order: DishOrder; nextSeed: number; nextEntityId: number } {
  const recipes = getRecipesForWave(wave);
  const preferred = recipes.filter((r) => !avoidRecipeIds.includes(r.id));
  const pool = preferred.length > 0 ? preferred : recipes;

  const r = nextRandom(seed);
  const picked = pool[Math.floor(r.value * pool.length)]!;
  const totalMs = computeOrderDurationMs(picked.baseTimerMs, mode, playerCount);

  const order: DishOrder = {
    orderId: `ord_${nextEntityId}`,
    recipeId: picked.id,
    recipeName: picked.name,
    recipeEmoji: picked.emoji,
    wave,
    slots: picked.ingredients.map((ing, slotIndex) => ({
      slotIndex,
      ingredientId: ing.ingredientId,
      requiresPrep: ing.requiresPrep,
      filled: false,
    })),
    totalMs,
    remainingMs: totalMs,
  };

  return {
    order,
    nextSeed: r.nextSeed,
    nextEntityId: nextEntityId + 1,
  };
}

function seedWaveCounters(
  players: BistroPlayer[],
  wave: WaveNumber,
  elapsedMs: number,
  seed: number,
  nextEntityId: number
): { players: BistroPlayer[]; nextSeed: number; nextEntityId: number } {
  let curSeed = seed;
  let curId = nextEntityId;
  const wavePool = getWaveIngredientPool(wave);

  const nextPlayers = players.map((p) => ({
    ...p,
    counter: [] as CounterItem[],
  }));

  // Give every chef 2 starting ingredients drawn from OTHER chefs' active dishes!
  for (let i = 0; i < nextPlayers.length; i++) {
    const recipient = nextPlayers[i]!;
    const selfNeeds = new Set(getUnfilledIngredientIds(recipient.activeOrder));
    const otherNeededPool: IngredientId[] = [];
    for (let j = 0; j < nextPlayers.length; j++) {
      if (j === i) continue;
      for (const ing of getUnfilledIngredientIds(nextPlayers[j]!.activeOrder)) {
        otherNeededPool.push(ing);
      }
    }
    const fragmentedOnly = otherNeededPool.filter((ing) => !selfNeeds.has(ing));

    for (let k = 0; k < 2; k++) {
      const source =
        fragmentedOnly.length > 0
          ? fragmentedOnly
          : otherNeededPool.length > 0
            ? otherNeededPool
            : wavePool;
      const r = nextRandom(curSeed);
      curSeed = r.nextSeed;
      const ingredientId = source[Math.floor(r.value * source.length)]!;
      recipient.counter.push({
        id: `item_${curId}`,
        ingredientId,
        prepped: false,
        passedByUserId: null,
        passCount: 0,
        spawnedAtMs: elapsedMs,
      });
      curId += 1;
    }

    recipient.stats = {
      ...recipient.stats,
      maxCounterLoad: Math.max(recipient.stats.maxCounterLoad, recipient.counter.length),
    };
  }

  return { players: nextPlayers, nextSeed: curSeed, nextEntityId: curId };
}

function getSpawnIntervalMs(
  mode: BistroMode,
  wave: WaveNumber,
  playerCount: number
): number {
  const baseByWave: Record<WaveNumber, number> =
    mode === "chaos"
      ? { 1: 2050, 2: 1800, 3: 1550 }
      : { 1: 2350, 2: 2050, 3: 1800 };
  const base = baseByWave[wave];
  return Math.max(650, Math.round(base / Math.sqrt(Math.max(2, playerCount) / 2)));
}

function spawnPantryDrop(
  players: BistroPlayer[],
  wave: WaveNumber,
  elapsedMs: number,
  seed: number,
  nextEntityId: number
): {
  players: BistroPlayer[];
  event: BistroEvent | null;
  nextSeed: number;
  nextEntityId: number;
} {
  let curSeed = seed;
  const nonFullIndices: number[] = [];
  let totalItems = 0;

  for (let i = 0; i < players.length; i++) {
    const count = players[i]!.counter.length;
    totalItems += count;
    if (count < MAX_COUNTER_SLOTS) {
      nonFullIndices.push(i);
    }
  }

  if (nonFullIndices.length === 0) {
    return { players, event: null, nextSeed: curSeed, nextEntityId };
  }

  // Anti-softlock supply accounting: compare unfilled order slots vs items already on counters
  const neededCounts = new Map<IngredientId, number>();
  const urgentByIng = new Map<IngredientId, number>();
  for (const p of players) {
    for (const slot of p.activeOrder.slots) {
      if (slot.filled) continue;
      neededCounts.set(slot.ingredientId, (neededCounts.get(slot.ingredientId) ?? 0) + 1);
      const prevUrg = urgentByIng.get(slot.ingredientId);
      if (prevUrg === undefined || p.activeOrder.remainingMs < prevUrg) {
        urgentByIng.set(slot.ingredientId, p.activeOrder.remainingMs);
      }
    }
  }

  const onCounterCounts = new Map<IngredientId, number>();
  for (const p of players) {
    for (const item of p.counter) {
      onCounterCounts.set(
        item.ingredientId,
        (onCounterCounts.get(item.ingredientId) ?? 0) + 1
      );
    }
  }

  const deficits: Array<{
    ingredientId: IngredientId;
    deficit: number;
    minRemainingMs: number;
  }> = [];
  for (const [ing, needed] of neededCounts.entries()) {
    const have = onCounterCounts.get(ing) ?? 0;
    if (needed > have) {
      deficits.push({
        ingredientId: ing,
        deficit: needed - have,
        minRemainingMs: urgentByIng.get(ing) ?? 99_999,
      });
    }
  }

  let chosenIng: IngredientId;

  if (deficits.length > 0) {
    deficits.sort((a, b) => a.minRemainingMs - b.minRemainingMs || b.deficit - a.deficit);
    const rPick = nextRandom(curSeed);
    curSeed = rPick.nextSeed;
    if (rPick.value < 0.78 || deficits.length === 1) {
      chosenIng = deficits[0]!.ingredientId;
    } else {
      const rIdx = nextRandom(curSeed);
      curSeed = rIdx.nextSeed;
      chosenIng = deficits[Math.floor(rIdx.value * deficits.length)]!.ingredientId;
    }
  } else {
    // Everything currently needed already exists somewhere on counters!
    // Skip filler clutter when counters are >= 45% occupied so the kitchen never unfairly floods.
    const occupancy = totalItems / (players.length * MAX_COUNTER_SLOTS);
    if (occupancy >= 0.45) {
      return { players, event: null, nextSeed: curSeed, nextEntityId };
    }
    const rMode = nextRandom(curSeed);
    curSeed = rMode.nextSeed;
    const neededList = Array.from(neededCounts.keys());
    const wavePool = getWaveIngredientPool(wave);
    const source = rMode.value < 0.65 && neededList.length > 0 ? neededList : wavePool;
    const rIng = nextRandom(curSeed);
    curSeed = rIng.nextSeed;
    chosenIng = source[Math.floor(rIng.value * source.length)]!;
  }

  // Fragmented Ingredients Rule: drop onto a non-full chef who does NOT need chosenIng whenever possible!
  const otherChefIndices = nonFullIndices.filter(
    (idx) => !getUnfilledIngredientIds(players[idx]!.activeOrder).includes(chosenIng)
  );
  const candidateIndices = otherChefIndices.length > 0 ? otherChefIndices : nonFullIndices;

  // Favor least-full counter among candidates to keep counters balanced
  const minCount = Math.min(...candidateIndices.map((idx) => players[idx]!.counter.length));
  const lightest = candidateIndices.filter(
    (idx) => players[idx]!.counter.length <= minCount + 1
  );
  const rRec = nextRandom(curSeed);
  curSeed = rRec.nextSeed;
  const recipientIdx = lightest[Math.floor(rRec.value * lightest.length)]!;

  const newItem: CounterItem = {
    id: `item_${nextEntityId}`,
    ingredientId: chosenIng,
    prepped: false,
    passedByUserId: null,
    passCount: 0,
    spawnedAtMs: elapsedMs,
  };

  const nextPlayers = players.map((p, idx) => {
    if (idx !== recipientIdx) return p;
    const nextCounter = [...p.counter, newItem];
    return {
      ...p,
      counter: nextCounter,
      stats: {
        ...p.stats,
        maxCounterLoad: Math.max(p.stats.maxCounterLoad, nextCounter.length),
      },
    };
  });

  const recipient = nextPlayers[recipientIdx]!;
  return {
    players: nextPlayers,
    event: {
      type: "ITEM_SPAWNED",
      playerId: recipient.userId,
      itemId: newItem.id,
      ingredientId: chosenIng,
    },
    nextSeed: curSeed,
    nextEntityId: nextEntityId + 1,
  };
}

export function computeMichelinStars(
  outcome: BistroOutcome,
  hearts: number
): 0 | 1 | 2 | 3 {
  if (outcome !== "victory") return 0;
  if (hearts >= 4) return 3;
  if (hearts >= 2) return 2;
  return 1;
}

export function computeMvpAwards(players: readonly BistroPlayer[]): MvpAward[] {
  if (players.length === 0) return [];
  const awards: MvpAward[] = [];
  const awardedIds = new Set<string>();

  const pickBest = (
    sorted: BistroPlayer[],
    preferUnassigned: boolean
  ): BistroPlayer => {
    if (preferUnassigned) {
      const fresh = sorted.find((p) => !awardedIds.has(p.userId));
      if (fresh) return fresh;
    }
    return sorted[0]!;
  };

  // 1. Top Plater
  const byPlating = [...players].sort(
    (a, b) =>
      b.stats.dishesCompleted - a.stats.dishesCompleted ||
      b.stats.ingredientsPlated - a.stats.ingredientsPlated ||
      a.seatIndex - b.seatIndex
  );
  const topPlater = pickBest(byPlating, false);
  awardedIds.add(topPlater.userId);
  awards.push({
    awardId: "top_plater",
    title: "Top Plater",
    emoji: "🍽️",
    userId: topPlater.userId,
    displayName: topPlater.displayName,
    statText: `${topPlater.stats.dishesCompleted} dishes · ${topPlater.stats.ingredientsPlated} plated`,
  });

  // 2. Relay Hero
  const byRelay = [...players].sort(
    (a, b) =>
      b.stats.helpfulPasses - a.stats.helpfulPasses ||
      b.stats.itemsPassed - a.stats.itemsPassed ||
      a.seatIndex - b.seatIndex
  );
  const relayHero = pickBest(byRelay, players.length >= 2);
  awardedIds.add(relayHero.userId);
  awards.push({
    awardId: "relay_hero",
    title: "Relay Hero",
    emoji: "🏃",
    userId: relayHero.userId,
    displayName: relayHero.displayName,
    statText: `${relayHero.stats.itemsPassed} passes (${relayHero.stats.helpfulPasses} smart)`,
  });

  // 3. Cleanest Counter
  const byClean = [...players].sort(
    (a, b) =>
      a.stats.ordersExpired - b.stats.ordersExpired ||
      a.stats.maxCounterLoad - b.stats.maxCounterLoad ||
      b.stats.itemsPassed + b.stats.ingredientsPlated - (a.stats.itemsPassed + a.stats.ingredientsPlated) ||
      a.seatIndex - b.seatIndex
  );
  const cleanest = pickBest(byClean, players.length >= 3);
  awardedIds.add(cleanest.userId);
  awards.push({
    awardId: "cleanest_counter",
    title: "Cleanest Counter",
    emoji: "✨",
    userId: cleanest.userId,
    displayName: cleanest.displayName,
    statText: `Peak ${cleanest.stats.maxCounterLoad}/${MAX_COUNTER_SLOTS} · ${cleanest.stats.ordersExpired} expired`,
  });

  // 4. Prep Virtuoso (if anyone prepped & 4+ players, or bonus 4th award)
  const byPrep = [...players].sort(
    (a, b) => b.stats.prepsDone - a.stats.prepsDone || a.seatIndex - b.seatIndex
  );
  if (byPrep[0]!.stats.prepsDone > 0) {
    const prepStar = pickBest(byPrep, players.length >= 4);
    awardedIds.add(prepStar.userId);
    awards.push({
      awardId: "prep_virtuoso",
      title: "Prep Virtuoso",
      emoji: "🔪",
      userId: prepStar.userId,
      displayName: prepStar.displayName,
      statText: `${prepStar.stats.prepsDone} ingredients prepped`,
    });
  }

  return awards;
}

function buildShoutText(
  shoutKey: BistroShoutKey,
  player: BistroPlayer,
  ingredientId?: IngredientId
): { text: string; resolvedIngredientId: IngredientId | null } {
  switch (shoutKey) {
    case "need_ingredient": {
      const targetIng =
        ingredientId ??
        getUnfilledIngredientIds(player.activeOrder)[0] ??
        player.activeOrder.slots[0]?.ingredientId ??
        "tomato";
      const meta = INGREDIENT_CATALOG[targetIng];
      return {
        text: `Need ${meta.name}! ${meta.emoji}`,
        resolvedIngredientId: targetIng,
      };
    }
    case "pass_left":
      return { text: "Pass Left! ←", resolvedIngredientId: null };
    case "pass_right":
      return { text: "Pass Right! →", resolvedIngredientId: null };
    case "counter_full":
      return { text: "Counter Full! 🧹", resolvedIngredientId: null };
    case "dish_up":
      return { text: "Dish Up! 🔔", resolvedIngredientId: null };
    case "on_the_way":
      return { text: "Coming Right Up! 🏃", resolvedIngredientId: null };
  }
}

function finishGame(
  state: BistroState,
  outcome: BistroOutcome,
  finalLogText: string
): { state: BistroState; event: BistroEvent } {
  const michelinStars = computeMichelinStars(outcome, state.hearts);
  const mvpAwards = computeMvpAwards(state.players);
  const finishedState: BistroState = {
    ...state,
    phase: "FINISHED",
    outcome,
    michelinStars,
    mvpAwards,
    intermissionRemainingMs: 0,
    log: appendLog(
      state.log,
      state.wave,
      finalLogText,
      outcome === "victory" ? "gold" : "warn"
    ),
  };

  return {
    state: finishedState,
    event: {
      type: "GAME_FINISHED",
      outcome,
      michelinStars,
      totalDishesServed: state.totalDishesServed,
      teamScore: state.teamScore,
    },
  };
}

function startWave(
  state: BistroState,
  nextWave: WaveNumber
): { state: BistroState; event: BistroEvent } {
  let seed = state.rngSeed;
  let entityId = state.nextEntityId;
  const usedRecipes: string[] = [];

  const refreshedPlayers: BistroPlayer[] = state.players.map((p) => {
    const dealt = dealOrderForWave(
      nextWave,
      state.mode,
      state.players.length,
      seed,
      entityId,
      usedRecipes.slice(-2)
    );
    seed = dealt.nextSeed;
    entityId = dealt.nextEntityId;
    usedRecipes.push(dealt.order.recipeId);
    return {
      ...p,
      activeOrder: dealt.order,
      counter: [],
      activeShout: null,
    };
  });

  const seeded = seedWaveCounters(
    refreshedPlayers,
    nextWave,
    state.elapsedMs,
    seed,
    entityId
  );

  const waveName = WAVE_NAMES[nextWave];
  const nextState: BistroState = {
    ...state,
    rngSeed: seeded.nextSeed,
    nextEntityId: seeded.nextEntityId,
    phase: "SERVING",
    wave: nextWave,
    waveDishesCompleted: 0,
    intermissionRemainingMs: 0,
    spawnAccumulatorMs: 0,
    players: seeded.players,
    log: appendLog(
      state.log,
      nextWave,
      `${waveName} begins! Serve ${state.waveTargets[nextWave - 1]} dishes to advance.`,
      "gold"
    ),
  };

  return {
    state: nextState,
    event: {
      type: "WAVE_STARTED",
      wave: nextWave,
      waveName,
    },
  };
}

function buildNeighborLane(
  players: readonly BistroPlayer[],
  myIdx: number,
  direction: PassDirection
): NeighborLaneSummary {
  const n = players.length;
  const neighborIdx =
    direction === "left"
      ? getLeftNeighborIndex(myIdx, n)
      : getRightNeighborIndex(myIdx, n);
  const neighbor = players[neighborIdx]!;
  const directNeeds = getUnfilledIngredientIds(neighbor.activeOrder);

  // Chain needs: chefs 2+ hops away who are strictly closer via this direction
  const chainSet = new Set<IngredientId>();
  if (n >= 4) {
    for (let j = 0; j < n; j++) {
      if (j === myIdx || j === neighborIdx) continue;
      const { leftHops, rightHops } = getDirectionalHops(myIdx, j, n);
      const goesThisWay =
        direction === "left" ? leftHops <= rightHops : rightHops <= leftHops;
      if (!goesThisWay) continue;
      for (const ing of getUnfilledIngredientIds(players[j]!.activeOrder)) {
        if (!directNeeds.includes(ing)) {
          chainSet.add(ing);
        }
      }
    }
  }

  return {
    userId: neighbor.userId,
    displayName: neighbor.displayName,
    counterCount: neighbor.counter.length,
    isCounterFull: neighbor.counter.length >= MAX_COUNTER_SLOTS,
    directNeeds,
    chainNeeds: Array.from(chainSet),
  };
}

export const BistroPassModule: GameModule<
  BistroState,
  BistroAction,
  BistroPublicState,
  BistroPrivateState,
  BistroDisplayState,
  BistroEvent,
  BistroConfig
> = {
  slug: "bistro-pass",
  title: "Chef Pass",
  minPlayers: 2,
  maxPlayers: 8,

  createInitialState(
    players: GamePlayerSeed[],
    config: BistroConfig = {},
    rngSeed: number
  ): BistroState {
    if (players.length < 2 || players.length > 8) {
      throw new Error(`Chef Pass supports 2 to 8 chefs (got ${players.length}).`);
    }

    const mode: BistroMode = config.mode === "chaos" ? "chaos" : "cozy";
    const compassEnabled =
      typeof config.compassEnabled === "boolean"
        ? config.compassEnabled
        : mode !== "chaos";
    const orderedSeeds = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const waveTargets: [number, number, number] =
      config.waveTargets ?? getDefaultWaveTargets(orderedSeeds.length);

    let seed = rngSeed | 0;
    let nextEntityId = 1;
    const usedRecipes: string[] = [];

    const initialPlayers: BistroPlayer[] = orderedSeeds.map((seedPlayer) => {
      const dealt = dealOrderForWave(
        1,
        mode,
        orderedSeeds.length,
        seed,
        nextEntityId,
        usedRecipes.slice(-2)
      );
      seed = dealt.nextSeed;
      nextEntityId = dealt.nextEntityId;
      usedRecipes.push(dealt.order.recipeId);
      return {
        userId: seedPlayer.userId,
        displayName: seedPlayer.displayName,
        seatIndex: seedPlayer.seatIndex,
        activeOrder: dealt.order,
        counter: [],
        activeShout: null,
        stats: emptyStats(),
      };
    });

    const seeded = seedWaveCounters(initialPlayers, 1, 0, seed, nextEntityId);

    const initialLog: BistroLogEntry[] = [
      {
        id: "bp_log_1",
        wave: 1,
        text: `Sunlit Bistro doors open! (${mode === "cozy" ? "Cozy Service · Compass ON" : "Chaos Rush · Compass OFF"})`,
        tone: "gold",
      },
      {
        id: "bp_log_2",
        wave: 1,
        text: `${WAVE_NAMES[1]} — plate ${waveTargets[0]} dishes together without losing all ${MAX_KITCHEN_HEARTS} Hearts!`,
        tone: "neutral",
      },
    ];

    return {
      mode,
      compassEnabled,
      rngSeed: seeded.nextSeed,
      phase: "SERVING",
      wave: 1,
      waveTargets,
      waveDishesCompleted: 0,
      totalDishesServed: 0,
      hearts: MAX_KITCHEN_HEARTS,
      maxHearts: MAX_KITCHEN_HEARTS,
      comboStreak: 0,
      maxComboStreak: 0,
      teamScore: 0,
      ordersExpired: 0,
      elapsedMs: 0,
      intermissionRemainingMs: 0,
      spawnAccumulatorMs: 0,
      nextEntityId: seeded.nextEntityId,
      players: seeded.players,
      outcome: null,
      michelinStars: 0,
      mvpAwards: [],
      log: initialLog,
    };
  },

  validateAction(
    state: BistroState,
    playerId: string,
    action: BistroAction
  ): ActionValidationResult {
    if (state.phase === "FINISHED") {
      return {
        valid: false,
        code: "GAME_FINISHED",
        message: "Dinner service has already concluded.",
      };
    }

    if (action.type === "TICK") {
      if (playerId !== "system") {
        return {
          valid: false,
          code: "FORBIDDEN",
          message: "TICK is server-only.",
        };
      }
      if (!Number.isFinite(action.dtMs) || action.dtMs <= 0) {
        return {
          valid: false,
          code: "INVALID_TICK",
          message: "Tick duration must be positive.",
        };
      }
      return { valid: true };
    }

    const playerIdx = state.players.findIndex((p) => p.userId === playerId);
    if (playerIdx < 0) {
      return {
        valid: false,
        code: "UNKNOWN_PLAYER",
        message: "You are not stationed in this kitchen.",
      };
    }

    const player = state.players[playerIdx]!;

    if (action.type === "SHOUT") {
      if (!BISTRO_SHOUT_KEYS.includes(action.shoutKey)) {
        return {
          valid: false,
          code: "INVALID_SHOUT",
          message: "Unknown kitchen shout.",
        };
      }
      if (
        action.ingredientId !== undefined &&
        !INGREDIENT_IDS.includes(action.ingredientId)
      ) {
        return {
          valid: false,
          code: "INVALID_INGREDIENT",
          message: "Unknown ingredient.",
        };
      }
      return { valid: true };
    }

    if (state.phase !== "SERVING") {
      return {
        valid: false,
        code: "WAVE_INTERMISSION",
        message: "Kitchen is resetting for the next dinner wave — stand by!",
      };
    }

    if (action.type === "PREP_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId);
      if (!item) {
        return {
          valid: false,
          code: "ITEM_NOT_FOUND",
          message: "That ingredient is no longer on your counter.",
        };
      }
      if (item.prepped) {
        return {
          valid: false,
          code: "ALREADY_PREPPED",
          message: `${INGREDIENT_CATALOG[item.ingredientId].name} is already prepped!`,
        };
      }
      return { valid: true };
    }

    if (action.type === "PLATE_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId);
      if (!item) {
        return {
          valid: false,
          code: "ITEM_NOT_FOUND",
          message: "That ingredient is no longer on your counter.",
        };
      }
      const matchingUnfilled = player.activeOrder.slots.filter(
        (s) => !s.filled && s.ingredientId === item.ingredientId
      );
      if (matchingUnfilled.length === 0) {
        return {
          valid: false,
          code: "INGREDIENT_NOT_NEEDED",
          message: `Your ${player.activeOrder.recipeName} doesn't need ${INGREDIENT_CATALOG[item.ingredientId].name} — pass it Left or Right!`,
        };
      }
      const readySlot = matchingUnfilled.find((s) => !s.requiresPrep || item.prepped);
      if (!readySlot) {
        const meta = INGREDIENT_CATALOG[item.ingredientId];
        return {
          valid: false,
          code: "NEEDS_PREP",
          message: `Tap ${meta.prepVerb} (Prep) on ${meta.name} before plating!`,
        };
      }
      return { valid: true };
    }

    if (action.type === "PASS_INGREDIENT") {
      if (action.direction !== "left" && action.direction !== "right") {
        return {
          valid: false,
          code: "INVALID_DIRECTION",
          message: "Choose left or right to pass an ingredient.",
        };
      }
      const item = player.counter.find((c) => c.id === action.itemId);
      if (!item) {
        return {
          valid: false,
          code: "ITEM_NOT_FOUND",
          message: "That ingredient is no longer on your counter.",
        };
      }
      const targetIdx =
        action.direction === "left"
          ? getLeftNeighborIndex(playerIdx, state.players.length)
          : getRightNeighborIndex(playerIdx, state.players.length);
      const target = state.players[targetIdx]!;
      if (target.counter.length >= MAX_COUNTER_SLOTS) {
        return {
          valid: false,
          code: "NEIGHBOR_COUNTER_FULL",
          message: `${target.displayName}'s counter is full (${MAX_COUNTER_SLOTS}/${MAX_COUNTER_SLOTS})! Tell them to plate or compost.`,
        };
      }
      return { valid: true };
    }

    if (action.type === "TRASH_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId);
      if (!item) {
        return {
          valid: false,
          code: "ITEM_NOT_FOUND",
          message: "That ingredient is no longer on your counter.",
        };
      }
      return { valid: true };
    }

    return {
      valid: false,
      code: "UNKNOWN_ACTION",
      message: "Unknown Chef Pass action.",
    };
  },

  applyAction(
    state: BistroState,
    playerId: string,
    action: BistroAction
  ): ActionApplyResult<BistroState, BistroEvent> {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.message);
    }

    const events: BistroEvent[] = [];

    // ==================== 1. SERVER TICK ====================
    if (action.type === "TICK") {
      const dtMs = Math.max(10, Math.min(5_000, Math.round(action.dtMs)));
      const nextElapsedMs = state.elapsedMs + dtMs;

      // Expire shouts deterministically
      let nextPlayers: BistroPlayer[] = state.players.map((p) =>
        p.activeShout && p.activeShout.expiresAtMs <= nextElapsedMs
          ? { ...p, activeShout: null }
          : p
      );

      if (state.phase === "WAVE_INTERMISSION") {
        const nextIntermission = Math.max(0, state.intermissionRemainingMs - dtMs);
        const ticked: BistroState = {
          ...state,
          elapsedMs: nextElapsedMs,
          intermissionRemainingMs: nextIntermission,
          players: nextPlayers,
        };
        if (nextIntermission <= 0 && state.wave < TOTAL_WAVES) {
          const started = startWave(ticked, (state.wave + 1) as WaveNumber);
          events.push(started.event);
          return { state: started.state, events };
        }
        return { state: ticked, events };
      }

      // Phase === "SERVING": advance order timers
      let nextSeed = state.rngSeed;
      let nextEntityId = state.nextEntityId;
      let nextHearts = state.hearts;
      let nextCombo = state.comboStreak;
      let nextExpired = state.ordersExpired;
      let nextLog = state.log;

      const updatedPlayers: BistroPlayer[] = [];
      for (const p of nextPlayers) {
        const nextRemaining = p.activeOrder.remainingMs - dtMs;
        if (nextRemaining > 0) {
          updatedPlayers.push({
            ...p,
            activeOrder: {
              ...p.activeOrder,
              remainingMs: nextRemaining,
            },
          });
          continue;
        }

        // Order expired!
        nextHearts = Math.max(0, nextHearts - 1);
        nextCombo = 0;
        nextExpired += 1;

        events.push({
          type: "ORDER_EXPIRED",
          playerId: p.userId,
          recipeName: p.activeOrder.recipeName,
          heartsRemaining: nextHearts,
        });

        nextLog = appendLog(
          nextLog,
          state.wave,
          `${p.displayName}'s ${p.activeOrder.recipeName} timed out! (${nextHearts}/${state.maxHearts} Hearts left)`,
          "warn"
        );

        const replacement = dealOrderForWave(
          state.wave,
          state.mode,
          nextPlayers.length,
          nextSeed,
          nextEntityId,
          [p.activeOrder.recipeId]
        );
        nextSeed = replacement.nextSeed;
        nextEntityId = replacement.nextEntityId;

        updatedPlayers.push({
          ...p,
          activeOrder: replacement.order,
          stats: {
            ...p.stats,
            ordersExpired: p.stats.ordersExpired + 1,
          },
        });
      }

      nextPlayers = updatedPlayers;

      if (nextHearts <= 0) {
        const preDefeat: BistroState = {
          ...state,
          rngSeed: nextSeed,
          nextEntityId,
          elapsedMs: nextElapsedMs,
          hearts: 0,
          comboStreak: 0,
          ordersExpired: nextExpired,
          players: nextPlayers,
          log: nextLog,
        };
        const finished = finishGame(
          preDefeat,
          "defeat",
          `Out of Kitchen Hearts during ${WAVE_NAMES[state.wave]}! Served ${state.totalDishesServed} dishes total.`
        );
        events.push(finished.event);
        return { state: finished.state, events };
      }

      // Anti-Softlock Pantry Spawner
      const hasUrgentTicket = nextPlayers.some(
        (p) => p.activeOrder.remainingMs <= 18_000
      );
      const baseInterval = getSpawnIntervalMs(
        state.mode,
        state.wave,
        nextPlayers.length
      );
      const effectiveInterval = hasUrgentTicket
        ? Math.round(baseInterval * 0.72)
        : baseInterval;

      let nextSpawnAcc = state.spawnAccumulatorMs + dtMs;
      let dropsThisTick = 0;
      while (nextSpawnAcc >= effectiveInterval && dropsThisTick < 2) {
        nextSpawnAcc -= effectiveInterval;
        const drop = spawnPantryDrop(
          nextPlayers,
          state.wave,
          nextElapsedMs,
          nextSeed,
          nextEntityId
        );
        nextPlayers = drop.players;
        nextSeed = drop.nextSeed;
        nextEntityId = drop.nextEntityId;
        if (drop.event) {
          events.push(drop.event);
        }
        dropsThisTick += 1;
      }

      return {
        state: {
          ...state,
          rngSeed: nextSeed,
          nextEntityId,
          elapsedMs: nextElapsedMs,
          hearts: nextHearts,
          comboStreak: nextCombo,
          ordersExpired: nextExpired,
          spawnAccumulatorMs: nextSpawnAcc,
          players: nextPlayers,
          log: nextLog,
        },
        events,
      };
    }

    const playerIdx = state.players.findIndex((p) => p.userId === playerId)!;
    const player = state.players[playerIdx]!;

    // ==================== 2. SHOUT ====================
    if (action.type === "SHOUT") {
      const built = buildShoutText(action.shoutKey, player, action.ingredientId);
      const shout: ChefShout = {
        id: `sh_${state.nextEntityId}`,
        shoutKey: action.shoutKey,
        text: built.text,
        ingredientId: built.resolvedIngredientId,
        expiresAtMs: state.elapsedMs + SHOUT_DURATION_MS,
      };
      const nextPlayers = state.players.map((p, idx) =>
        idx === playerIdx ? { ...p, activeShout: shout } : p
      );
      events.push({
        type: "CHEF_SHOUT",
        playerId,
        shoutKey: action.shoutKey,
        text: built.text,
      });
      return {
        state: {
          ...state,
          nextEntityId: state.nextEntityId + 1,
          players: nextPlayers,
        },
        events,
      };
    }

    // ==================== 3. PREP INGREDIENT ====================
    if (action.type === "PREP_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId)!;
      const nextPlayers = state.players.map((p, idx) => {
        if (idx !== playerIdx) return p;
        return {
          ...p,
          counter: p.counter.map((c) =>
            c.id === action.itemId ? { ...c, prepped: true } : c
          ),
          stats: {
            ...p.stats,
            prepsDone: p.stats.prepsDone + 1,
            score: p.stats.score + 15,
          },
        };
      });

      events.push({
        type: "ITEM_PREPPED",
        playerId,
        itemId: item.id,
        ingredientId: item.ingredientId,
      });

      return {
        state: {
          ...state,
          teamScore: state.teamScore + 15,
          players: nextPlayers,
        },
        events,
      };
    }

    // ==================== 4. PLATE INGREDIENT ====================
    if (action.type === "PLATE_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId)!;
      // Prefer filling a slot that matches prep requirement first
      const preferredSlot =
        player.activeOrder.slots.find(
          (s) =>
            !s.filled &&
            s.ingredientId === item.ingredientId &&
            (item.prepped ? s.requiresPrep : !s.requiresPrep)
        ) ??
        player.activeOrder.slots.find(
          (s) =>
            !s.filled &&
            s.ingredientId === item.ingredientId &&
            (!s.requiresPrep || item.prepped)
        )!;

      const nextSlots = player.activeOrder.slots.map((s) =>
        s.slotIndex === preferredSlot.slotIndex ? { ...s, filled: true } : s
      );
      const nextCounter = player.counter.filter((c) => c.id !== action.itemId);
      const dishCompleted = nextSlots.every((s) => s.filled);

      events.push({
        type: "ITEM_PLATED",
        playerId,
        ingredientId: item.ingredientId,
        recipeName: player.activeOrder.recipeName,
      });

      if (!dishCompleted) {
        const nextPlayers = state.players.map((p, idx) => {
          if (idx !== playerIdx) return p;
          return {
            ...p,
            activeOrder: { ...p.activeOrder, slots: nextSlots },
            counter: nextCounter,
            stats: {
              ...p.stats,
              ingredientsPlated: p.stats.ingredientsPlated + 1,
              score: p.stats.score + 25,
            },
          };
        });
        return {
          state: {
            ...state,
            teamScore: state.teamScore + 25,
            players: nextPlayers,
          },
          events,
        };
      }

      // DISH COMPLETED!
      const nextCombo = state.comboStreak + 1;
      const nextMaxCombo = Math.max(state.maxComboStreak, nextCombo);
      const nextWaveCompleted = state.waveDishesCompleted + 1;
      const nextTotalServed = state.totalDishesServed + 1;
      const timeRatio = Math.max(
        0,
        Math.min(1, player.activeOrder.remainingMs / Math.max(1, player.activeOrder.totalMs))
      );
      const dishPoints =
        state.wave * 100 + Math.round(timeRatio * 50) + nextCombo * 15;
      const nextTeamScore = state.teamScore + dishPoints;

      events.push({
        type: "DISH_COMPLETED",
        playerId,
        recipeName: player.activeOrder.recipeName,
        recipeEmoji: player.activeOrder.recipeEmoji,
        comboStreak: nextCombo,
        pointsAwarded: dishPoints,
      });

      let nextSeed = state.rngSeed;
      let nextEntityId = state.nextEntityId;
      const otherRecipeIds = state.players
        .filter((p) => p.userId !== playerId)
        .map((p) => p.activeOrder.recipeId);
      const freshOrder = dealOrderForWave(
        state.wave,
        state.mode,
        state.players.length,
        nextSeed,
        nextEntityId,
        [player.activeOrder.recipeId, ...otherRecipeIds.slice(0, 1)]
      );
      nextSeed = freshOrder.nextSeed;
      nextEntityId = freshOrder.nextEntityId;

      const dishShout: ChefShout = {
        id: `sh_${nextEntityId}`,
        shoutKey: "dish_up",
        text: `Dish Up! ${player.activeOrder.recipeEmoji}`,
        ingredientId: null,
        expiresAtMs: state.elapsedMs + 2500,
      };
      nextEntityId += 1;

      const nextPlayers = state.players.map((p, idx) => {
        if (idx !== playerIdx) return p;
        return {
          ...p,
          activeOrder: freshOrder.order,
          counter: nextCounter,
          activeShout: dishShout,
          stats: {
            ...p.stats,
            dishesCompleted: p.stats.dishesCompleted + 1,
            ingredientsPlated: p.stats.ingredientsPlated + 1,
            score: p.stats.score + dishPoints,
          },
        };
      });

      const nextLog = appendLog(
        state.log,
        state.wave,
        `${player.displayName} served ${player.activeOrder.recipeEmoji} ${player.activeOrder.recipeName}! (+${dishPoints} pts${nextCombo >= 2 ? ` · ${nextCombo}× Streak!` : ""})`,
        "good"
      );

      const waveTarget = state.waveTargets[state.wave - 1]!;
      const postDishState: BistroState = {
        ...state,
        rngSeed: nextSeed,
        nextEntityId,
        waveDishesCompleted: nextWaveCompleted,
        totalDishesServed: nextTotalServed,
        comboStreak: nextCombo,
        maxComboStreak: nextMaxCombo,
        teamScore: nextTeamScore,
        players: nextPlayers,
        log: nextLog,
      };

      if (nextWaveCompleted >= waveTarget) {
        if (state.wave < TOTAL_WAVES) {
          const nextWave = (state.wave + 1) as WaveNumber;
          events.push({
            type: "WAVE_COMPLETED",
            wave: state.wave,
            nextWave,
          });
          return {
            state: {
              ...postDishState,
              phase: "WAVE_INTERMISSION",
              intermissionRemainingMs: WAVE_INTERMISSION_MS,
              log: appendLog(
                postDishState.log,
                state.wave,
                `${WAVE_NAMES[state.wave]} CLEARED! Preparing ${WAVE_NAMES[nextWave]}...`,
                "gold"
              ),
            },
            events,
          };
        }

        // CLEARED WAVE 3 -> VICTORY!
        const stars = computeMichelinStars("victory", postDishState.hearts);
        const finished = finishGame(
          postDishState,
          "victory",
          `Dinner Service Complete! Earned ${"★".repeat(stars)} Michelin Café Rating (${nextTotalServed} dishes served, ${postDishState.hearts}/${postDishState.maxHearts} Hearts)!`
        );
        events.push(finished.event);
        return { state: finished.state, events };
      }

      return { state: postDishState, events };
    }

    // ==================== 5. PASS INGREDIENT ====================
    if (action.type === "PASS_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId)!;
      const targetIdx =
        action.direction === "left"
          ? getLeftNeighborIndex(playerIdx, state.players.length)
          : getRightNeighborIndex(playerIdx, state.players.length);
      const target = state.players[targetIdx]!;

      const routeHint = findShortestSupplyDirection(
        state.players,
        playerId,
        item.ingredientId,
        item.prepped
      );
      const helpful =
        routeHint.direction === action.direction ||
        (state.players.length === 2 && routeHint.direction !== "self" && routeHint.direction !== "none");

      const movedItem: CounterItem = {
        ...item,
        passedByUserId: playerId,
        passCount: item.passCount + 1,
      };

      const relayBonus = helpful ? 20 : 5;
      const nextPlayers = state.players.map((p, idx) => {
        if (idx === playerIdx) {
          return {
            ...p,
            counter: p.counter.filter((c) => c.id !== action.itemId),
            stats: {
              ...p.stats,
              itemsPassed: p.stats.itemsPassed + 1,
              helpfulPasses: p.stats.helpfulPasses + (helpful ? 1 : 0),
              score: p.stats.score + relayBonus,
            },
          };
        }
        if (idx === targetIdx) {
          const nextCounter = [...p.counter, movedItem];
          return {
            ...p,
            counter: nextCounter,
            stats: {
              ...p.stats,
              maxCounterLoad: Math.max(p.stats.maxCounterLoad, nextCounter.length),
            },
          };
        }
        return p;
      });

      events.push({
        type: "ITEM_PASSED",
        fromPlayerId: playerId,
        toPlayerId: target.userId,
        direction: action.direction,
        itemId: movedItem.id,
        ingredientId: movedItem.ingredientId,
        helpful,
      });

      return {
        state: {
          ...state,
          teamScore: state.teamScore + relayBonus,
          players: nextPlayers,
        },
        events,
      };
    }

    // ==================== 6. TRASH / COMPOST INGREDIENT ====================
    if (action.type === "TRASH_INGREDIENT") {
      const item = player.counter.find((c) => c.id === action.itemId)!;
      const nextPlayers = state.players.map((p, idx) => {
        if (idx !== playerIdx) return p;
        return {
          ...p,
          counter: p.counter.filter((c) => c.id !== action.itemId),
          stats: {
            ...p.stats,
            itemsTrashed: p.stats.itemsTrashed + 1,
          },
        };
      });

      events.push({
        type: "ITEM_TRASHED",
        playerId,
        ingredientId: item.ingredientId,
      });

      return {
        state: {
          ...state,
          players: nextPlayers,
        },
        events,
      };
    }

    throw new Error("Unhandled Chef Pass action.");
  },

  onTurnTimeout(state: BistroState): ActionApplyResult<BistroState, BistroEvent> {
    if (state.phase === "FINISHED") {
      return { state, events: [] };
    }
    return this.applyAction(state, "system", { type: "TICK", dtMs: 1000 });
  },

  getPublicState(state: BistroState): BistroPublicState {
    const publicPlayers: BistroPublicPlayer[] = state.players.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      seatIndex: p.seatIndex,
      activeOrder: p.activeOrder,
      counter: p.counter,
      counterCount: p.counter.length,
      isCounterFull: p.counter.length >= MAX_COUNTER_SLOTS,
      neededIngredients: getUnfilledIngredientIds(p.activeOrder),
      activeShout: p.activeShout,
      stats: p.stats,
    }));

    return {
      mode: state.mode,
      compassEnabled: state.compassEnabled,
      phase: state.phase,
      wave: state.wave,
      waveName: WAVE_NAMES[state.wave],
      waveDishTarget: state.waveTargets[state.wave - 1]!,
      waveDishesCompleted: state.waveDishesCompleted,
      totalDishesServed: state.totalDishesServed,
      hearts: state.hearts,
      maxHearts: state.maxHearts,
      comboStreak: state.comboStreak,
      maxComboStreak: state.maxComboStreak,
      teamScore: state.teamScore,
      ordersExpired: state.ordersExpired,
      elapsedMs: state.elapsedMs,
      intermissionRemainingMs: state.intermissionRemainingMs,
      playerCount: state.players.length,
      players: publicPlayers,
      outcome: state.outcome,
      michelinStars: state.michelinStars,
      mvpAwards: state.mvpAwards,
      log: state.log,
    };
  },

  getPrivateState(state: BistroState, playerId: string): BistroPrivateState {
    const playerIdx = state.players.findIndex((p) => p.userId === playerId);
    if (playerIdx < 0) {
      const fallbackLane: NeighborLaneSummary = {
        userId: "",
        displayName: "—",
        counterCount: 0,
        isCounterFull: false,
        directNeeds: [],
        chainNeeds: [],
      };
      return {
        playerId,
        seatIndex: -1,
        leftNeighbor: fallbackLane,
        rightNeighbor: fallbackLane,
        itemHints: {},
        selfItemStatus: {},
        canAct: false,
      };
    }

    const player = state.players[playerIdx]!;
    const leftNeighbor = buildNeighborLane(state.players, playerIdx, "left");
    const rightNeighbor = buildNeighborLane(state.players, playerIdx, "right");

    const itemHints: Record<string, SupplyRouteHint> = {};
    const selfItemStatus: Record<string, "plate_ready" | "needs_prep" | "other"> = {};

    for (const item of player.counter) {
      const selfMatchingSlots = player.activeOrder.slots.filter(
        (s) => !s.filled && s.ingredientId === item.ingredientId
      );
      if (selfMatchingSlots.length > 0) {
        const readyNow = selfMatchingSlots.some((s) => !s.requiresPrep || item.prepped);
        selfItemStatus[item.id] = readyNow ? "plate_ready" : "needs_prep";
      } else {
        selfItemStatus[item.id] = "other";
      }

      if (state.compassEnabled) {
        itemHints[item.id] = findShortestSupplyDirection(
          state.players,
          player.userId,
          item.ingredientId,
          item.prepped
        );
      }
    }

    return {
      playerId: player.userId,
      seatIndex: player.seatIndex,
      leftNeighbor,
      rightNeighbor,
      itemHints,
      selfItemStatus,
      canAct: state.phase === "SERVING",
    };
  },

  getDisplayState(state: BistroState): BistroDisplayState {
    return {
      phase: state.phase,
      mode: state.mode,
      wave: state.wave,
      waveDishesCompleted: state.waveDishesCompleted,
      waveDishTarget: state.waveTargets[state.wave - 1]!,
      hearts: state.hearts,
      teamScore: state.teamScore,
      outcome: state.outcome,
      michelinStars: state.michelinStars,
    };
  },

  isGameCompleted(state: BistroState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: BistroState): GameResultSummary | null {
    if (state.phase !== "FINISHED" || !state.outcome) {
      return null;
    }

    const starsText =
      state.michelinStars > 0
        ? `${"★".repeat(state.michelinStars)}${"☆".repeat(3 - state.michelinStars)}`
        : "Kitchen Closed";
    const awardByUser = new Map<string, MvpAward>();
    for (const a of state.mvpAwards) {
      if (!awardByUser.has(a.userId)) {
        awardByUser.set(a.userId, a);
      }
    }

    return {
      winningTeam:
        state.outcome === "victory"
          ? `Sunlit Bistro Crew (${starsText})`
          : "Dinner Rush",
      headline:
        state.outcome === "victory"
          ? `${starsText} Michelin Café Rating! ${state.totalDishesServed} dishes served · ${state.hearts}/${state.maxHearts} Hearts · Max ${state.maxComboStreak}× Streak!`
          : `Kitchen closed on ${WAVE_NAMES[state.wave]} after serving ${state.totalDishesServed} dishes (${state.teamScore} pts).`,
      players: state.players.map((p) => {
        const award = awardByUser.get(p.userId);
        return {
          userId: p.userId,
          displayName: p.displayName,
          score: p.stats.score,
          isWinner: state.outcome === "victory",
          roleLabel: award ? `${award.emoji} ${award.title}` : "👨‍🍳 Sous-Chef",
        };
      }),
    };
  },
};
