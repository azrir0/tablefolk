import { nextRandom } from "@tablefolk/game-engine";
import {
  findShortestSupplyDirection,
  getLeftNeighborIndex,
  getRightNeighborIndex,
} from "./engine.js";
import {
  MAX_COUNTER_SLOTS,
  type BistroClientAction,
  type BistroPrivateState,
  type BistroPublicState,
  type PassDirection,
} from "./types.js";

/**
 * Cooperative AI Sous-Chef Bot for Bistro Pass.
 * Actively plates matching ingredients, preps Wave 2/3 items, relays unneeded items
 * along the shortest circular path toward whoever needs them, clears clutter, and
 * occasionally shouts urgent ingredient requests!
 */
export function pickBistroBotAction(
  publicState: BistroPublicState,
  _privateState: BistroPrivateState,
  playerId: string,
  rngSeed: number
): BistroClientAction | null {
  if (publicState.phase !== "SERVING") return null;

  const myIdx = publicState.players.findIndex((p) => p.userId === playerId);
  if (myIdx < 0) return null;

  const me = publicState.players[myIdx]!;
  const n = publicState.players.length;
  const leftNeighbor = publicState.players[getLeftNeighborIndex(myIdx, n)]!;
  const rightNeighbor = publicState.players[getRightNeighborIndex(myIdx, n)]!;

  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };

  // 1. PLATE immediately if any counter item can fill an open slot on my dish right now!
  for (const item of me.counter) {
    const canPlate = me.activeOrder.slots.some(
      (s) =>
        !s.filled &&
        s.ingredientId === item.ingredientId &&
        (!s.requiresPrep || item.prepped)
    );
    if (canPlate) {
      return { type: "PLATE_INGREDIENT", itemId: item.id };
    }
  }

  // 2. PREP immediately if any counter item matches my active dish and needs 1-tap Prep!
  for (const item of me.counter) {
    if (item.prepped) continue;
    const needsPrep = me.activeOrder.slots.some(
      (s) => !s.filled && s.ingredientId === item.ingredientId && s.requiresPrep
    );
    if (needsPrep) {
      return { type: "PREP_INGREDIENT", itemId: item.id };
    }
  }

  // 3. RELAY unneeded ingredients along the shortest circular path toward a chef who needs them!
  const relayCandidates: Array<{
    itemId: string;
    direction: PassDirection;
    hops: number;
    urgent: boolean;
    targetRemainingMs: number;
    passCount: number;
  }> = [];

  for (const item of me.counter) {
    const hint = findShortestSupplyDirection(
      publicState.players,
      playerId,
      item.ingredientId,
      item.prepped
    );
    if (hint.direction !== "left" && hint.direction !== "right") continue;

    // Avoid infinite hot-potato loops on stale items if bounced too many times
    if (item.passCount >= n * 2 + 2) continue;

    const preferredDir = hint.direction;
    const preferredNeighbor =
      preferredDir === "left" ? leftNeighbor : rightNeighbor;

    let chosenDir: PassDirection | null = null;
    if (!preferredNeighbor.isCounterFull) {
      chosenDir = preferredDir;
    } else if (n >= 3) {
      // If preferred lane is temporarily clogged, check if the opposite lane has room and isn't the sender
      const altDir: PassDirection = preferredDir === "left" ? "right" : "left";
      const altNeighbor = altDir === "left" ? leftNeighbor : rightNeighbor;
      if (
        !altNeighbor.isCounterFull &&
        altNeighbor.userId !== item.passedByUserId &&
        me.counter.length >= MAX_COUNTER_SLOTS - 1
      ) {
        chosenDir = altDir;
      }
    }

    if (chosenDir) {
      const targetPlayer = publicState.players.find(
        (p) => p.userId === hint.targetUserId
      );
      relayCandidates.push({
        itemId: item.id,
        direction: chosenDir,
        hops: hint.hops,
        urgent: hint.urgent,
        targetRemainingMs: targetPlayer?.activeOrder.remainingMs ?? 30_000,
        passCount: item.passCount,
      });
    }
  }

  if (relayCandidates.length > 0) {
    relayCandidates.sort(
      (a, b) =>
        Number(b.urgent) - Number(a.urgent) ||
        a.targetRemainingMs - b.targetRemainingMs ||
        a.hops - b.hops ||
        a.passCount - b.passCount
    );
    const top = relayCandidates[0]!;
    return {
      type: "PASS_INGREDIENT",
      itemId: top.itemId,
      direction: top.direction,
    };
  }

  // 4. COMPOST / TRASH clutter that nobody currently needs (especially before hitting 6/6!)
  const unneededItems = me.counter.filter((item) => {
    const hint = findShortestSupplyDirection(
      publicState.players,
      playerId,
      item.ingredientId,
      item.prepped
    );
    return hint.direction === "none" || item.passCount >= n * 2 + 2;
  });

  if (unneededItems.length > 0 && (me.counter.length >= 3 || unneededItems[0]!.passCount >= 3)) {
    const oldest = [...unneededItems].sort(
      (a, b) => a.spawnedAtMs - b.spawnedAtMs
    )[0]!;
    return { type: "TRASH_INGREDIENT", itemId: oldest.id };
  }

  // Emergency deadlock breaker: if our counter is completely full (6/6) and neighbors are also full, compost oldest item
  if (me.counter.length >= MAX_COUNTER_SLOTS) {
    const oldest = [...me.counter].sort((a, b) => a.spawnedAtMs - b.spawnedAtMs)[0]!;
    return { type: "TRASH_INGREDIENT", itemId: oldest.id };
  }

  // 5. Friendly occasional Kitchen Shout when waiting on an urgent missing ingredient
  if (!me.activeShout && me.activeOrder.remainingMs <= 20_000 && rand() < 0.16) {
    const missing = me.activeOrder.slots.find((s) => !s.filled);
    if (missing) {
      return {
        type: "SHOUT",
        shoutKey: "need_ingredient",
        ingredientId: missing.ingredientId,
      };
    }
  }

  return null;
}
