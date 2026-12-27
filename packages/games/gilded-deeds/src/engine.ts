import {
  shuffleDeterministic,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import { buildGildedDeck } from "./deck.js";
import {
  PROPERTY_COLORS,
  PROPERTY_COLOR_META,
  type GildedAction,
  type GildedCard,
  type GildedConfig,
  type GildedDisplayState,
  type GildedEvent,
  type GildedLogEntry,
  type GildedPlayer,
  type GildedPrivateState,
  type GildedPublicPlayer,
  type GildedPublicState,
  type GildedState,
  type PendingAction,
  type PropertyColor,
  type PropertySetPile,
  type PublicPropertySet,
  type SuggestedPayment,
} from "./types.js";

export const HAND_LIMIT = 7;
export const MAX_PLAYS_PER_TURN = 3;

export function isPropertyCard(card: GildedCard): boolean {
  return (
    card.kind === "PROPERTY" ||
    card.kind === "WILD_DUAL" ||
    card.kind === "WILD_RAINBOW"
  );
}

export function isWildCard(card: GildedCard): boolean {
  return card.kind === "WILD_DUAL" || card.kind === "WILD_RAINBOW";
}

export function isBankableCard(card: GildedCard): boolean {
  return !isPropertyCard(card) && card.value > 0;
}

export function canCardGoInColor(card: GildedCard, color: PropertyColor): boolean {
  if (card.kind === "PROPERTY") return card.color === color;
  if (card.kind === "WILD_DUAL") return Boolean(card.colors?.includes(color));
  if (card.kind === "WILD_RAINBOW") return true;
  return false;
}

/**
 * Rainbow Wild balance rule:
 * A property set is COMPLETE iff it has at least `setSize` cards AND at least 1 real
 * colored deed (`kind === "PROPERTY"`). Prevents cheesy pure-Rainbow / pure-Wild instant sets.
 */
export function isSetComplete(pile: PropertySetPile | undefined): boolean {
  if (!pile || pile.cards.length === 0) return false;
  const meta = PROPERTY_COLOR_META[pile.color];
  const hasRealDeed = pile.cards.some((c) => c.kind === "PROPERTY");
  return hasRealDeed && pile.cards.length >= meta.setSize;
}

export function computeSetRent(pile: PropertySetPile | undefined): number {
  if (!pile || pile.cards.length === 0) return 0;
  const meta = PROPERTY_COLOR_META[pile.color];
  const tierIdx = Math.min(pile.cards.length, meta.setSize) - 1;
  let rent = meta.rentLadder[tierIdx] ?? 0;
  if (isSetComplete(pile)) {
    if (pile.boutiqueCard) rent += 3;
    if (pile.villaCard) rent += 4;
  }
  return rent;
}

export function countCompleteSets(player: GildedPlayer): number {
  let count = 0;
  for (const color of PROPERTY_COLORS) {
    if (isSetComplete(player.sets[color])) {
      count++;
    }
  }
  return count;
}

export function getBankTotal(player: GildedPlayer): number {
  return player.bank.reduce((sum, c) => sum + c.value, 0);
}

export interface PayableAssetItem {
  card: GildedCard;
  source: "bank" | "table";
  color?: PropertyColor;
  isBuilding: boolean;
  isFromCompleteSet: boolean;
  almostComplete: boolean;
}

export function getPlayerPayableItems(player: GildedPlayer): PayableAssetItem[] {
  const items: PayableAssetItem[] = [];
  for (const c of player.bank) {
    if (c.value > 0) {
      items.push({
        card: c,
        source: "bank",
        isBuilding: false,
        isFromCompleteSet: false,
        almostComplete: false,
      });
    }
  }
  for (const color of PROPERTY_COLORS) {
    const pile = player.sets[color];
    if (!pile) continue;
    const complete = isSetComplete(pile);
    const meta = PROPERTY_COLOR_META[color];
    const almostComplete = !complete && pile.cards.length >= meta.setSize - 1;
    if (pile.villaCard && pile.villaCard.value > 0) {
      items.push({
        card: pile.villaCard,
        source: "table",
        color,
        isBuilding: true,
        isFromCompleteSet: complete,
        almostComplete: false,
      });
    }
    if (pile.boutiqueCard && pile.boutiqueCard.value > 0) {
      items.push({
        card: pile.boutiqueCard,
        source: "table",
        color,
        isBuilding: true,
        isFromCompleteSet: complete,
        almostComplete: false,
      });
    }
    for (const c of pile.cards) {
      if (c.value > 0) {
        items.push({
          card: c,
          source: "table",
          color,
          isBuilding: false,
          isFromCompleteSet: complete,
          almostComplete,
        });
      }
    }
  }
  return items;
}

/**
 * Finds the exact minimum-loss, zero-redundancy payment combination covering `amountOwed`
 * (or all payable assets if total payable value <= amountOwed).
 * Strongly prefers paying from Bank first, then loose properties, avoiding breaking complete sets.
 */
export function selectMinimumPayment(
  player: GildedPlayer,
  amountOwed: number
): SuggestedPayment {
  const items = getPlayerPayableItems(player);
  const totalPayable = items.reduce((s, it) => s + it.card.value, 0);

  if (amountOwed <= 0 || items.length === 0) {
    return { bankCardIds: [], tableCardIds: [], totalValue: 0 };
  }

  if (totalPayable <= amountOwed) {
    return {
      bankCardIds: items.filter((i) => i.source === "bank").map((i) => i.card.id),
      tableCardIds: items.filter((i) => i.source === "table").map((i) => i.card.id),
      totalValue: totalPayable,
    };
  }

  const penaltyOf = (it: PayableAssetItem): number => {
    const base = it.card.value * 100;
    if (it.source === "bank") return base;
    if (it.isBuilding) return base + 260;
    if (it.isFromCompleteSet) return base + 4800;
    if (it.almostComplete) return base + 650;
    return base + 380;
  };

  const maxItemVal = Math.max(...items.map((it) => it.card.value));
  const cap = amountOwed + maxItemVal;

  // 0/1 Knapsack DP over exact dollar sum [0..cap] minimizing loss penalty.
  // Because every penalty is strictly > 0, the optimal solution >= amountOwed
  // is mathematically guaranteed to contain NO strictly redundant cards!
  const INF = Number.MAX_SAFE_INTEGER;
  let dpCost = new Array<number>(cap + 1).fill(INF);
  let dpPick: Array<number[] | null> = new Array(cap + 1).fill(null);
  dpCost[0] = 0;
  dpPick[0] = [];

  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx]!;
    const val = it.card.value;
    const pen = penaltyOf(it);
    const nextCost = [...dpCost];
    const nextPick = [...dpPick];

    for (let v = 0; v <= cap; v++) {
      if (dpCost[v] === INF) continue;
      // Don't extend already-sufficient sums — prevents redundant cards!
      if (v >= amountOwed) continue;
      const nv = Math.min(cap, v + val);
      const candCost = dpCost[v]! + pen;
      if (candCost < nextCost[nv]!) {
        nextCost[nv] = candCost;
        nextPick[nv] = [...dpPick[v]!, idx];
      }
    }

    dpCost = nextCost;
    dpPick = nextPick;
  }

  let bestV = -1;
  let bestCost = INF;
  for (let v = amountOwed; v <= cap; v++) {
    if (dpCost[v]! < bestCost) {
      bestCost = dpCost[v]!;
      bestV = v;
    }
  }

  if (bestV === -1 || !dpPick[bestV]) {
    // Fallback (should never happen since totalPayable > amountOwed)
    return {
      bankCardIds: items.filter((i) => i.source === "bank").map((i) => i.card.id),
      tableCardIds: items.filter((i) => i.source === "table").map((i) => i.card.id),
      totalValue: totalPayable,
    };
  }

  const chosen = dpPick[bestV]!.map((i) => items[i]!);
  return {
    bankCardIds: chosen.filter((i) => i.source === "bank").map((i) => i.card.id),
    tableCardIds: chosen.filter((i) => i.source === "table").map((i) => i.card.id),
    totalValue: chosen.reduce((s, i) => s + i.card.value, 0),
  };
}

function clonePile(pile: PropertySetPile): PropertySetPile {
  return {
    color: pile.color,
    cards: pile.cards.map((c) => ({ ...c })),
    boutiqueCard: pile.boutiqueCard ? { ...pile.boutiqueCard } : null,
    villaCard: pile.villaCard ? { ...pile.villaCard } : null,
  };
}

function clonePlayer(p: GildedPlayer): GildedPlayer {
  const sets: Partial<Record<PropertyColor, PropertySetPile>> = {};
  for (const color of PROPERTY_COLORS) {
    if (p.sets[color]) {
      sets[color] = clonePile(p.sets[color]!);
    }
  }
  return {
    userId: p.userId,
    displayName: p.displayName,
    seatIndex: p.seatIndex,
    hand: p.hand.map((c) => ({ ...c })),
    bank: p.bank.map((c) => ({ ...c })),
    sets,
  };
}

function cloneState(state: GildedState): GildedState {
  return {
    ...state,
    players: state.players.map(clonePlayer),
    drawPile: state.drawPile.map((c) => ({ ...c })),
    discardPile: state.discardPile.map((c) => ({ ...c })),
    pendingAction: state.pendingAction
      ? {
          ...state.pendingAction,
          remainingTargetIds: [...state.pendingAction.remainingTargetIds],
          counterChain: state.pendingAction.counterChain.map((e) => ({ ...e })),
        }
      : null,
    log: [...state.log],
  };
}

function appendLog(
  state: GildedState,
  text: string,
  tone: GildedLogEntry["tone"] = "neutral"
): void {
  const prevId = state.log[state.log.length - 1]?.id ?? "";
  const match = /^gd_log_(\d+)_/.exec(prevId);
  const nextSeq = match ? Number(match[1]) + 1 : state.log.length + 1;
  const entry: GildedLogEntry = {
    id: `gd_log_${nextSeq}_t${state.turnNumber}`,
    turnNumber: state.turnNumber,
    text,
    tone,
  };
  state.log = [...state.log.slice(-49), entry];
}

function getActivePlayer(state: GildedState): GildedPlayer {
  return state.players[state.activePlayerIndex]!;
}

function getPlayerById(state: GildedState, userId: string): GildedPlayer | undefined {
  return state.players.find((p) => p.userId === userId);
}

function getClockwiseOpponents(state: GildedState, sourcePlayerId: string): GildedPlayer[] {
  const idx = state.players.findIndex((p) => p.userId === sourcePlayerId);
  if (idx < 0) return [];
  const list: GildedPlayer[] = [];
  for (let offset = 1; offset < state.players.length; offset++) {
    list.push(state.players[(idx + offset) % state.players.length]!);
  }
  return list;
}

function drawCardsIntoHand(
  state: GildedState,
  player: GildedPlayer,
  count: number
): number {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) break;
      const res = shuffleDeterministic(state.discardPile, state.rngSeed);
      state.drawPile = res.shuffled;
      state.discardPile = [];
      state.rngSeed = res.nextSeed;
      appendLog(state, "Discard pile reshuffled into a fresh draw deck.", "neutral");
    }
    const top = state.drawPile.shift();
    if (!top) break;
    player.hand.push(top);
    drawn++;
  }
  return drawn;
}

function removeCardFromHand(player: GildedPlayer, cardId: string): GildedCard {
  const idx = player.hand.findIndex((c) => c.id === cardId);
  if (idx < 0) throw new Error(`Card ${cardId} not found in ${player.displayName}'s hand.`);
  return player.hand.splice(idx, 1)[0]!;
}

function addCardToSet(player: GildedPlayer, card: GildedCard, color: PropertyColor): boolean {
  const existing = player.sets[color];
  const wasComplete = isSetComplete(existing);
  if (!existing) {
    player.sets[color] = {
      color,
      cards: [card],
      boutiqueCard: null,
      villaCard: null,
    };
  } else {
    existing.cards.push(card);
  }
  return !wasComplete && isSetComplete(player.sets[color]);
}

function sweepOrphanedBuildings(state: GildedState, player: GildedPlayer): void {
  for (const color of PROPERTY_COLORS) {
    const pile = player.sets[color];
    if (!pile) continue;

    const complete = isSetComplete(pile);
    if (!complete) {
      if (pile.villaCard) {
        const villa = pile.villaCard;
        pile.villaCard = null;
        player.bank.push(villa);
        appendLog(
          state,
          `${player.displayName}'s orphaned Grand Villa moved to their Bank ($${villa.value}M).`,
          "money"
        );
      }
      if (pile.boutiqueCard) {
        const boutique = pile.boutiqueCard;
        pile.boutiqueCard = null;
        player.bank.push(boutique);
        appendLog(
          state,
          `${player.displayName}'s orphaned Boutique moved to their Bank ($${boutique.value}M).`,
          "money"
        );
      }
    } else if (pile.villaCard && !pile.boutiqueCard) {
      // Grand Villa requires Boutique; if Boutique paid without Villa, Villa slides to Bank
      const villa = pile.villaCard;
      pile.villaCard = null;
      player.bank.push(villa);
      appendLog(
        state,
        `${player.displayName}'s orphaned Grand Villa moved to their Bank ($${villa.value}M).`,
        "money"
      );
    }

    if (pile.cards.length === 0 && !pile.boutiqueCard && !pile.villaCard) {
      delete player.sets[color];
    }
  }
}

function removeTableCard(
  state: GildedState,
  player: GildedPlayer,
  cardId: string,
  options: { deferOrphanCleanup?: boolean } = {}
): { card: GildedCard; color: PropertyColor; isBuilding: boolean } {
  for (const color of PROPERTY_COLORS) {
    const pile = player.sets[color];
    if (!pile) continue;

    if (pile.villaCard?.id === cardId) {
      const card = pile.villaCard;
      pile.villaCard = null;
      if (!options.deferOrphanCleanup) {
        sweepOrphanedBuildings(state, player);
      }
      return { card, color, isBuilding: true };
    }
    if (pile.boutiqueCard?.id === cardId) {
      const card = pile.boutiqueCard;
      pile.boutiqueCard = null;
      if (!options.deferOrphanCleanup) {
        sweepOrphanedBuildings(state, player);
      }
      return { card, color, isBuilding: true };
    }

    const idx = pile.cards.findIndex((c) => c.id === cardId);
    if (idx >= 0) {
      const card = pile.cards.splice(idx, 1)[0]!;
      if (!options.deferOrphanCleanup) {
        sweepOrphanedBuildings(state, player);
      }
      return { card, color, isBuilding: false };
    }
  }
  throw new Error(`Table card ${cardId} not found on ${player.displayName}'s estate.`);
}

function checkWinner(state: GildedState, events: GildedEvent[]): boolean {
  // Check active player first, then clockwise
  const order = [
    getActivePlayer(state),
    ...getClockwiseOpponents(state, getActivePlayer(state).userId),
  ];
  for (const p of order) {
    const completeCount = countCompleteSets(p);
    if (completeCount >= state.setsToWin) {
      state.phase = "FINISHED";
      state.winnerId = p.userId;
      state.pendingAction = null;
      state.winReason = `${p.displayName} completed ${completeCount} distinct property sets and claimed the Gilded Estate!`;
      appendLog(state, `🏆 ${state.winReason}`, "gold");
      events.push({
        type: "GAME_FINISHED",
        winnerId: p.userId,
        winReason: state.winReason,
      });
      return true;
    }
  }
  return false;
}

function advancePendingActionOrResume(state: GildedState, events: GildedEvent[]): void {
  if (checkWinner(state, events)) return;

  const pa = state.pendingAction;
  if (!pa) {
    state.phase = "PLAY_CARDS";
    return;
  }

  const isMonetary =
    pa.kind === "RENT" || pa.kind === "DEBT_COLLECTOR" || pa.kind === "BIRTHDAY";

  while (pa.remainingTargetIds.length > 0) {
    const nextTargetId = pa.remainingTargetIds.shift()!;
    const targetPlayer = getPlayerById(state, nextTargetId);
    if (!targetPlayer) continue;

    if (isMonetary && getPlayerPayableItems(targetPlayer).length === 0) {
      appendLog(
        state,
        `${targetPlayer.displayName} has no Bank or table deeds to pay — $0 settled.`,
        "neutral"
      );
      continue;
    }

    pa.currentTargetId = nextTargetId;
    pa.responderId = nextTargetId;
    pa.counterChain = [];
    state.phase = "AWAITING_REACTION";
    return;
  }

  state.pendingAction = null;
  state.phase = "PLAY_CARDS";
}

function startNextTurn(state: GildedState, events: GildedEvent[]): void {
  const nextIdx = (state.activePlayerIndex + 1) % state.players.length;
  state.activePlayerIndex = nextIdx;
  state.turnNumber += 1;
  if (nextIdx === 0) {
    state.roundNumber += 1;
  }
  state.playsRemaining = MAX_PLAYS_PER_TURN;
  state.phase = "PLAY_CARDS";
  state.pendingAction = null;

  const active = getActivePlayer(state);
  const emptyHandBonus = active.hand.length === 0;
  const targetDraw = emptyHandBonus ? 5 : 2;
  const drawn = drawCardsIntoHand(state, active, targetDraw);
  state.lastDrawPlayerId = active.userId;
  state.lastDrawCount = drawn;

  events.push({
    type: "TURN_STARTED",
    playerId: active.userId,
    turnNumber: state.turnNumber,
    roundNumber: state.roundNumber,
  });
  events.push({
    type: "CARDS_DRAWN",
    playerId: active.userId,
    count: drawn,
    emptyHandBonus,
  });

  appendLog(
    state,
    emptyHandBonus
      ? `${active.displayName} started with an empty hand and drew ${drawn} fresh cards!`
      : `${active.displayName}'s turn (Round ${state.roundNumber}) — drew ${drawn} cards.`,
    emptyHandBonus ? "gold" : "neutral"
  );
}

function buildPublicPropertySets(player: GildedPlayer): PublicPropertySet[] {
  const result: PublicPropertySet[] = [];
  for (const color of PROPERTY_COLORS) {
    const pile = player.sets[color];
    if (!pile || (pile.cards.length === 0 && !pile.boutiqueCard && !pile.villaCard)) {
      continue;
    }
    const meta = PROPERTY_COLOR_META[color];
    const hasRealDeed = pile.cards.some((c) => c.kind === "PROPERTY");
    const complete = hasRealDeed && pile.cards.length >= meta.setSize;
    result.push({
      color,
      cards: pile.cards.map((c) => ({ ...c })),
      boutiqueCard: pile.boutiqueCard ? { ...pile.boutiqueCard } : null,
      villaCard: pile.villaCard ? { ...pile.villaCard } : null,
      isComplete: complete,
      hasRealDeed,
      requiredSize: meta.setSize,
      currentRent: computeSetRent(pile),
    });
  }
  return result;
}

export const GildedDeedsModule: GameModule<
  GildedState,
  GildedAction,
  GildedPublicState,
  GildedPrivateState,
  GildedDisplayState,
  GildedEvent,
  GildedConfig
> = {
  slug: "gilded-deeds",
  title: "Gilded Deeds",
  minPlayers: 2,
  maxPlayers: 5,

  createInitialState(
    players: GamePlayerSeed[],
    config: GildedConfig = {},
    rngSeed: number
  ): GildedState {
    if (players.length < 2 || players.length > 5) {
      throw new Error(`Gilded Deeds supports 2 to 5 players (got ${players.length}).`);
    }

    const turnSeconds = Math.max(25, Math.min(180, Number(config.turnSeconds ?? 75)));
    const reactionSeconds = Math.max(10, Math.min(60, Number(config.reactionSeconds ?? 25)));
    const setsToWin = Math.max(2, Math.min(5, Number(config.setsToWin ?? 3)));

    const orderedSeeds = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const fullDeck = buildGildedDeck();
    const shuffled = shuffleDeterministic(fullDeck, rngSeed);
    const drawPile = [...shuffled.shuffled];

    const statePlayers: GildedPlayer[] = orderedSeeds.map((seed) => {
      const hand = drawPile.splice(0, 5);
      return {
        userId: seed.userId,
        displayName: seed.displayName,
        seatIndex: seed.seatIndex,
        hand,
        bank: [],
        sets: {},
      };
    });

    // Opening player draws 2 cards at the start of Turn 1
    const firstPlayer = statePlayers[0]!;
    const openingDraw = drawPile.splice(0, 2);
    firstPlayer.hand.push(...openingDraw);

    const state: GildedState = {
      turnSeconds,
      reactionSeconds,
      setsToWin,
      rngSeed: shuffled.nextSeed,
      phase: "PLAY_CARDS",
      players: statePlayers,
      drawPile,
      discardPile: [],
      activePlayerIndex: 0,
      turnNumber: 1,
      roundNumber: 1,
      playsRemaining: MAX_PLAYS_PER_TURN,
      lastDrawPlayerId: firstPlayer.userId,
      lastDrawCount: openingDraw.length,
      pendingAction: null,
      winnerId: null,
      winReason: null,
      log: [
        {
          id: "gd_log_1_t1",
          turnNumber: 1,
          text: `Gilded Deeds dealt! First to ${setsToWin} complete different-colored property sets wins.`,
          tone: "gold",
        },
        {
          id: "gd_log_2_t1",
          turnNumber: 1,
          text: `${firstPlayer.displayName} opens Turn 1 and drew ${openingDraw.length} cards (3 plays available).`,
          tone: "neutral",
        },
      ],
    };

    return state;
  },

  validateAction(
    state: GildedState,
    playerId: string,
    action: GildedAction
  ): ActionValidationResult {
    if (state.phase === "FINISHED") {
      return { valid: false, code: "GAME_FINISHED", message: "This match has already ended." };
    }

    const player = getPlayerById(state, playerId);
    if (!player) {
      return { valid: false, code: "UNKNOWN_PLAYER", message: "You are not seated at this table." };
    }

    // 1. Reaction Window (AWAITING_REACTION)
    if (action.type === "RESPOND_REACTION") {
      if (state.phase !== "AWAITING_REACTION" || !state.pendingAction) {
        return { valid: false, code: "WRONG_PHASE", message: "No reaction window is open right now." };
      }
      if (state.pendingAction.responderId !== playerId) {
        return { valid: false, code: "NOT_RESPONDER", message: "Waiting for another player to respond." };
      }
      if (action.decision === "counter") {
        if (!action.cardId) {
          return { valid: false, code: "MISSING_CARD", message: "Select a No Deal! card to counter." };
        }
        const card = player.hand.find((c) => c.id === action.cardId);
        if (!card || card.kind !== "NO_DEAL") {
          return { valid: false, code: "NOT_NO_DEAL", message: "Only a 'No Deal!' card can counter an action." };
        }
      }
      return { valid: true };
    }

    // 2. Payment Settlement (AWAITING_PAYMENT)
    if (action.type === "PAY_DEBT") {
      if (state.phase !== "AWAITING_PAYMENT" || !state.pendingAction) {
        return { valid: false, code: "WRONG_PHASE", message: "No debt payment is currently due." };
      }
      if (state.pendingAction.currentTargetId !== playerId) {
        return { valid: false, code: "NOT_DEBTOR", message: "Waiting for the targeted player to pay." };
      }

      const bankIdSet = new Set(action.bankCardIds);
      const tableIdSet = new Set(action.tableCardIds);
      if (
        bankIdSet.size !== action.bankCardIds.length ||
        tableIdSet.size !== action.tableCardIds.length
      ) {
        return { valid: false, code: "DUPLICATE_CARD", message: "Each payment card can only be selected once." };
      }

      const payable = getPlayerPayableItems(player);
      const payableById = new Map(payable.map((it) => [it.card.id, it]));
      const chosen: PayableAssetItem[] = [];

      for (const id of action.bankCardIds) {
        const item = payableById.get(id);
        if (!item || item.source !== "bank") {
          return { valid: false, code: "INVALID_BANK_CARD", message: "Selected card is not in your Bank." };
        }
        chosen.push(item);
      }
      for (const id of action.tableCardIds) {
        const item = payableById.get(id);
        if (!item || item.source !== "table") {
          return {
            valid: false,
            code: "INVALID_TABLE_CARD",
            message: "Selected table card cannot be used to pay (note: $0 Rainbow Wilds cannot pay rent).",
          };
        }
        chosen.push(item);
      }

      const owed = state.pendingAction.amountOwed;
      const totalPayable = payable.reduce((s, it) => s + it.card.value, 0);
      const selectedValue = chosen.reduce((s, it) => s + it.card.value, 0);

      if (totalPayable <= owed) {
        if (chosen.length !== payable.length) {
          return {
            valid: false,
            code: "MUST_PAY_ALL",
            message: `You owe $${owed}M but hold $${totalPayable}M total — you must pay all your payable assets.`,
          };
        }
        return { valid: true };
      }

      if (selectedValue < owed) {
        return {
          valid: false,
          code: "INSUFFICIENT_PAYMENT",
          message: `Selected $${selectedValue}M is below the $${owed}M owed.`,
        };
      }

      // Prevent accidental strictly redundant overpayment (no-change guard!)
      for (const item of chosen) {
        if (selectedValue - item.card.value >= owed) {
          return {
            valid: false,
            code: "REDUNDANT_OVERPAY",
            message: `Remove ${item.card.name} ($${item.card.value}M) — you already cover $${owed}M without it (no change is given!).`,
          };
        }
      }

      return { valid: true };
    }

    // 3. Discard Excess down to 7 (DISCARD_EXCESS)
    if (action.type === "DISCARD_CARDS") {
      if (state.phase !== "DISCARD_EXCESS") {
        return { valid: false, code: "WRONG_PHASE", message: "You do not need to discard right now." };
      }
      const active = getActivePlayer(state);
      if (active.userId !== playerId) {
        return { valid: false, code: "NOT_YOUR_TURN", message: `It is ${active.displayName}'s turn.` };
      }
      const required = Math.max(0, player.hand.length - HAND_LIMIT);
      const unique = new Set(action.cardIds);
      if (unique.size !== action.cardIds.length || unique.size !== required) {
        return {
          valid: false,
          code: "WRONG_DISCARD_COUNT",
          message: `Select exactly ${required} card(s) to discard down to ${HAND_LIMIT}.`,
        };
      }
      for (const id of unique) {
        if (!player.hand.some((c) => c.id === id)) {
          return { valid: false, code: "CARD_NOT_IN_HAND", message: "Card not found in your hand." };
        }
      }
      return { valid: true };
    }

    // All remaining actions require PLAY_CARDS & Active Player
    if (state.phase !== "PLAY_CARDS") {
      return {
        valid: false,
        code: "WRONG_PHASE",
        message: "Wait for the current reaction or payment to finish first.",
      };
    }

    const active = getActivePlayer(state);
    if (active.userId !== playerId) {
      return { valid: false, code: "NOT_YOUR_TURN", message: `It is ${active.displayName}'s turn.` };
    }

    // Free actions during PLAY_CARDS (0 plays required)
    if (action.type === "END_TURN") {
      return { valid: true };
    }

    if (action.type === "MOVE_WILD") {
      if (action.fromColor === action.toColor) {
        return { valid: false, code: "SAME_COLOR", message: "Choose a different color to move the wild into." };
      }
      const fromPile = player.sets[action.fromColor];
      if (!fromPile) {
        return { valid: false, code: "NO_SOURCE_SET", message: "Source property set not found." };
      }
      const card = fromPile.cards.find((c) => c.id === action.cardId);
      if (!card || !isWildCard(card)) {
        return { valid: false, code: "NOT_WILD", message: "Only Dual-Color or Rainbow Wilds can be rearranged." };
      }
      if (!canCardGoInColor(card, action.toColor)) {
        return { valid: false, code: "INVALID_COLOR", message: "This wild card cannot be placed in that color set." };
      }
      if (fromPile.boutiqueCard || fromPile.villaCard) {
        const remainingCards = fromPile.cards.filter((c) => c.id !== card.id);
        const stillComplete = isSetComplete({
          ...fromPile,
          cards: remainingCards,
        });
        if (!stillComplete) {
          return {
            valid: false,
            code: "SET_HAS_BUILDINGS",
            message: "Cannot move a wild out of a set with a Boutique or Grand Villa if it would break the full set.",
          };
        }
      }
      return { valid: true };
    }

    // Play-consuming actions require playsRemaining >= 1
    if (state.playsRemaining <= 0) {
      return {
        valid: false,
        code: "NO_PLAYS_LEFT",
        message: "You have used all 3 plays this turn — rearrange wilds or End Turn.",
      };
    }

    if (action.type === "BANK_CARD") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) return { valid: false, code: "CARD_NOT_IN_HAND", message: "Card not in hand." };
      if (!isBankableCard(card)) {
        return {
          valid: false,
          code: "NOT_BANKABLE",
          message: "Property deeds and wilds cannot be placed in your Bank.",
        };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_PROPERTY") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) return { valid: false, code: "CARD_NOT_IN_HAND", message: "Card not in hand." };
      if (!isPropertyCard(card)) {
        return { valid: false, code: "NOT_PROPERTY", message: "Card is not a property or wild deed." };
      }
      if (!canCardGoInColor(card, action.color)) {
        return { valid: false, code: "WRONG_COLOR", message: `${card.name} cannot be placed in ${PROPERTY_COLOR_META[action.color].label}.` };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_PASS_GO") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || card.kind !== "PASS_GO") {
        return { valid: false, code: "NOT_PASS_GO", message: "Select a Pass Go card." };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_BUILDING") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || (card.kind !== "BOUTIQUE" && card.kind !== "GRAND_VILLA")) {
        return { valid: false, code: "NOT_BUILDING", message: "Select a Boutique or Grand Villa card." };
      }
      const pile = player.sets[action.color];
      if (!isSetComplete(pile)) {
        return {
          valid: false,
          code: "SET_NOT_COMPLETE",
          message: "Buildings can only be added to a COMPLETE property set (with at least 1 real deed).",
        };
      }
      if (card.kind === "BOUTIQUE" && pile!.boutiqueCard) {
        return { valid: false, code: "HAS_BOUTIQUE", message: "This set already has a Boutique." };
      }
      if (card.kind === "GRAND_VILLA") {
        if (!pile!.boutiqueCard) {
          return {
            valid: false,
            code: "NEEDS_BOUTIQUE",
            message: "Build a Boutique on this set before upgrading to a Grand Villa.",
          };
        }
        if (pile!.villaCard) {
          return { valid: false, code: "HAS_VILLA", message: "This set already has a Grand Villa." };
        }
      }
      return { valid: true };
    }

    if (action.type === "PLAY_RENT") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || (card.kind !== "RENT_DUAL" && card.kind !== "RENT_WILD")) {
        return { valid: false, code: "NOT_RENT", message: "Select a Rent card." };
      }
      if (card.kind === "RENT_DUAL" && !card.colors?.includes(action.color)) {
        return {
          valid: false,
          code: "WRONG_RENT_COLOR",
          message: "Choose one of the two colors printed on this Rent card.",
        };
      }
      const pile = player.sets[action.color];
      if (!pile || pile.cards.length === 0) {
        return {
          valid: false,
          code: "NO_PROPERTIES_IN_COLOR",
          message: `You must own at least 1 ${PROPERTY_COLOR_META[action.color].shortLabel} property to charge rent for it.`,
        };
      }

      const doubleIds = action.doubleCardIds ?? [];
      const uniqueDoubles = new Set(doubleIds);
      if (uniqueDoubles.size !== doubleIds.length) {
        return { valid: false, code: "DUPLICATE_DOUBLE", message: "Duplicate Double The Rent card." };
      }
      if (1 + doubleIds.length > state.playsRemaining) {
        return {
          valid: false,
          code: "NOT_ENOUGH_PLAYS",
          message: `Rent + ${doubleIds.length}× Double requires ${1 + doubleIds.length} plays (you have ${state.playsRemaining}).`,
        };
      }
      for (const did of doubleIds) {
        const dc = player.hand.find((c) => c.id === did);
        if (!dc || dc.kind !== "DOUBLE_RENT") {
          return { valid: false, code: "INVALID_DOUBLE", message: "Invalid Double The Rent card." };
        }
      }

      if (card.kind === "RENT_WILD") {
        if (!action.targetPlayerId || action.targetPlayerId === playerId) {
          return { valid: false, code: "MISSING_TARGET", message: "Choose a rival to charge with Wild Rent." };
        }
        if (!getPlayerById(state, action.targetPlayerId)) {
          return { valid: false, code: "INVALID_TARGET", message: "Selected rival not found." };
        }
      }

      return { valid: true };
    }

    if (action.type === "PLAY_DEBT_COLLECTOR") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || card.kind !== "DEBT_COLLECTOR") {
        return { valid: false, code: "NOT_DEBT_COLLECTOR", message: "Select a Debt Collector card." };
      }
      if (action.targetPlayerId === playerId || !getPlayerById(state, action.targetPlayerId)) {
        return { valid: false, code: "INVALID_TARGET", message: "Choose a valid rival to charge $5M." };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_BIRTHDAY") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || card.kind !== "BIRTHDAY") {
        return { valid: false, code: "NOT_BIRTHDAY", message: "Select a Gala Birthday card." };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_SLY_DEAL") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || card.kind !== "SLY_DEAL") {
        return { valid: false, code: "NOT_SLY_DEAL", message: "Select a Sly Deal card." };
      }
      if (action.targetPlayerId === playerId) {
        return { valid: false, code: "SELF_TARGET", message: "You cannot Sly Deal yourself." };
      }
      const target = getPlayerById(state, action.targetPlayerId);
      if (!target) return { valid: false, code: "INVALID_TARGET", message: "Target player not found." };
      const pile = target.sets[action.targetColor];
      if (!pile || !pile.cards.some((c) => c.id === action.targetPropertyCardId)) {
        return { valid: false, code: "PROPERTY_NOT_FOUND", message: "Target property deed not found." };
      }
      if (isSetComplete(pile)) {
        return {
          valid: false,
          code: "SET_IS_COMPLETE",
          message: "Sly Deal cannot steal from a COMPLETE property set — use Deal Breaker instead!",
        };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_FORCED_DEAL") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || card.kind !== "FORCED_DEAL") {
        return { valid: false, code: "NOT_FORCED_DEAL", message: "Select a Forced Deal card." };
      }
      if (action.targetPlayerId === playerId) {
        return { valid: false, code: "SELF_TARGET", message: "You cannot swap with yourself." };
      }
      const myPile = player.sets[action.myColor];
      if (!myPile || !myPile.cards.some((c) => c.id === action.myPropertyCardId)) {
        return { valid: false, code: "MY_PROPERTY_NOT_FOUND", message: "Select one of your own table deeds to swap." };
      }
      const target = getPlayerById(state, action.targetPlayerId);
      if (!target) return { valid: false, code: "INVALID_TARGET", message: "Target player not found." };
      const targetPile = target.sets[action.targetColor];
      if (!targetPile || !targetPile.cards.some((c) => c.id === action.targetPropertyCardId)) {
        return { valid: false, code: "TARGET_PROPERTY_NOT_FOUND", message: "Target rival property deed not found." };
      }
      if (isSetComplete(targetPile)) {
        return {
          valid: false,
          code: "SET_IS_COMPLETE",
          message: "Forced Deal cannot target a deed inside a rival's COMPLETE set.",
        };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_DEAL_BREAKER") {
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card || card.kind !== "DEAL_BREAKER") {
        return { valid: false, code: "NOT_DEAL_BREAKER", message: "Select a Deal Breaker card." };
      }
      if (state.roundNumber <= 1) {
        return {
          valid: false,
          code: "DEAL_BREAKER_TURN1_GUARD",
          message: "Deal Breaker cannot be played on Turn 1 (Round 1) — unlocks in Round 2!",
        };
      }
      if (action.targetPlayerId === playerId) {
        return { valid: false, code: "SELF_TARGET", message: "You cannot Deal Breaker yourself." };
      }
      const target = getPlayerById(state, action.targetPlayerId);
      if (!target) return { valid: false, code: "INVALID_TARGET", message: "Target player not found." };
      const targetPile = target.sets[action.targetSetColor];
      if (!isSetComplete(targetPile)) {
        return {
          valid: false,
          code: "TARGET_SET_INCOMPLETE",
          message: "Deal Breaker can only steal a rival's COMPLETE property set.",
        };
      }
      return { valid: true };
    }

    return { valid: false, code: "UNKNOWN_ACTION", message: "Unknown Gilded Deeds action." };
  },

  applyAction(
    state: GildedState,
    playerId: string,
    action: GildedAction
  ): ActionApplyResult<GildedState, GildedEvent> {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.message);
    }

    const next = cloneState(state);
    const events: GildedEvent[] = [];
    const player = getPlayerById(next, playerId)!;

    // --- BANK_CARD ---
    if (action.type === "BANK_CARD") {
      const card = removeCardFromHand(player, action.cardId);
      player.bank.push(card);
      next.playsRemaining -= 1;
      appendLog(next, `${player.displayName} banked ${card.name} ($${card.value}M).`, "money");
      events.push({ type: "CARD_BANKED", playerId, cardId: card.id, value: card.value });
      return { state: next, events };
    }

    // --- PLAY_PROPERTY ---
    if (action.type === "PLAY_PROPERTY") {
      const card = removeCardFromHand(player, action.cardId);
      const completedSet = addCardToSet(player, card, action.color);
      next.playsRemaining -= 1;
      const meta = PROPERTY_COLOR_META[action.color];
      appendLog(
        next,
        completedSet
          ? `${player.displayName} placed ${card.name} — COMPLETED ${meta.label}!`
          : `${player.displayName} placed ${card.name} in ${meta.label}.`,
        completedSet ? "gold" : "neutral"
      );
      events.push({
        type: "PROPERTY_PLACED",
        playerId,
        cardId: card.id,
        color: action.color,
        completedSet,
      });
      checkWinner(next, events);
      return { state: next, events };
    }

    // --- MOVE_WILD (Free — 0 plays!) ---
    if (action.type === "MOVE_WILD") {
      const fromPile = player.sets[action.fromColor]!;
      const idx = fromPile.cards.findIndex((c) => c.id === action.cardId);
      const card = fromPile.cards.splice(idx, 1)[0]!;
      if (fromPile.cards.length === 0 && !fromPile.boutiqueCard && !fromPile.villaCard) {
        delete player.sets[action.fromColor];
      }
      const completedSet = addCardToSet(player, card, action.toColor);
      appendLog(
        next,
        `${player.displayName} shifted ${card.name} from ${PROPERTY_COLOR_META[action.fromColor].shortLabel} → ${PROPERTY_COLOR_META[action.toColor].shortLabel} (Free move)${completedSet ? " — SET COMPLETE!" : "."}`,
        completedSet ? "gold" : "neutral"
      );
      events.push({
        type: "WILD_MOVED",
        playerId,
        cardId: card.id,
        fromColor: action.fromColor,
        toColor: action.toColor,
      });
      checkWinner(next, events);
      return { state: next, events };
    }

    // --- PLAY_PASS_GO ---
    if (action.type === "PLAY_PASS_GO") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      next.playsRemaining -= 1;
      const drawn = drawCardsIntoHand(next, player, 2);
      appendLog(next, `${player.displayName} played Pass Go and drew ${drawn} cards!`, "action");
      events.push({ type: "ACTION_PLAYED", playerId, kind: "PASS_GO", targetIds: [] });
      events.push({ type: "CARDS_DRAWN", playerId, count: drawn, emptyHandBonus: false });
      return { state: next, events };
    }

    // --- PLAY_BUILDING ---
    if (action.type === "PLAY_BUILDING") {
      const card = removeCardFromHand(player, action.cardId);
      const pile = player.sets[action.color]!;
      if (card.kind === "BOUTIQUE") {
        pile.boutiqueCard = card;
      } else {
        pile.villaCard = card;
      }
      next.playsRemaining -= 1;
      const meta = PROPERTY_COLOR_META[action.color];
      appendLog(
        next,
        `${player.displayName} built a ${card.name} on ${meta.label} (Rent now $${computeSetRent(pile)}M)!`,
        "gold"
      );
      events.push({
        type: "BUILDING_PLACED",
        playerId,
        cardId: card.id,
        color: action.color,
        building: card.kind === "BOUTIQUE" ? "BOUTIQUE" : "GRAND_VILLA",
      });
      return { state: next, events };
    }

    // --- PLAY_RENT ---
    if (action.type === "PLAY_RENT") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      const doubleIds = action.doubleCardIds ?? [];
      for (const did of doubleIds) {
        const dc = removeCardFromHand(player, did);
        next.discardPile.push(dc);
      }
      next.playsRemaining -= 1 + doubleIds.length;

      const pile = player.sets[action.color]!;
      const baseRent = computeSetRent(pile);
      const multiplier = Math.pow(2, doubleIds.length);
      const totalRent = baseRent * multiplier;
      const meta = PROPERTY_COLOR_META[action.color];

      const rawTargets =
        card.kind === "RENT_WILD"
          ? [getPlayerById(next, action.targetPlayerId!)!]
          : getClockwiseOpponents(next, playerId);

      const payableTargets: string[] = [];
      for (const t of rawTargets) {
        if (getPlayerPayableItems(t).length === 0) {
          appendLog(next, `${t.displayName} has no payable assets — $0 rent owed.`, "neutral");
        } else {
          payableTargets.push(t.userId);
        }
      }

      const multTag =
        doubleIds.length === 2
          ? " (4× Quadrupled!)"
          : doubleIds.length === 1
            ? " (2× Doubled!)"
            : "";

      appendLog(
        next,
        `${player.displayName} charged $${totalRent}M ${meta.shortLabel} Rent${multTag}${card.kind === "RENT_WILD" ? ` to ${rawTargets[0]!.displayName}` : " to all rivals"}!`,
        "action"
      );
      events.push({
        type: "ACTION_PLAYED",
        playerId,
        kind: "RENT",
        targetIds: payableTargets,
        amount: totalRent,
      });

      if (payableTargets.length > 0) {
        const firstTargetId = payableTargets.shift()!;
        next.pendingAction = {
          id: `pa_${next.turnNumber}_${next.discardPile.length}`,
          kind: "RENT",
          sourcePlayerId: playerId,
          sourceCardName: `${meta.shortLabel} Rent${multTag}`,
          currentTargetId: firstTargetId,
          remainingTargetIds: payableTargets,
          responderId: firstTargetId,
          counterChain: [],
          amountOwed: totalRent,
          rentColor: action.color,
          doubleCount: doubleIds.length,
        };
        next.phase = "AWAITING_REACTION";
      }

      return { state: next, events };
    }

    // --- PLAY_DEBT_COLLECTOR ---
    if (action.type === "PLAY_DEBT_COLLECTOR") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      next.playsRemaining -= 1;

      const target = getPlayerById(next, action.targetPlayerId)!;
      appendLog(
        next,
        `${player.displayName} played Debt Collector on ${target.displayName} — demands $5M!`,
        "action"
      );
      events.push({
        type: "ACTION_PLAYED",
        playerId,
        kind: "DEBT_COLLECTOR",
        targetIds: [target.userId],
        amount: 5,
      });

      if (getPlayerPayableItems(target).length === 0) {
        appendLog(next, `${target.displayName} has no payable assets — $0 settled.`, "neutral");
        return { state: next, events };
      }

      next.pendingAction = {
        id: `pa_${next.turnNumber}_${next.discardPile.length}`,
        kind: "DEBT_COLLECTOR",
        sourcePlayerId: playerId,
        sourceCardName: "Debt Collector",
        currentTargetId: target.userId,
        remainingTargetIds: [],
        responderId: target.userId,
        counterChain: [],
        amountOwed: 5,
      };
      next.phase = "AWAITING_REACTION";
      return { state: next, events };
    }

    // --- PLAY_BIRTHDAY ---
    if (action.type === "PLAY_BIRTHDAY") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      next.playsRemaining -= 1;

      const opponents = getClockwiseOpponents(next, playerId);
      const payableTargets: string[] = [];
      for (const opp of opponents) {
        if (getPlayerPayableItems(opp).length === 0) {
          appendLog(next, `${opp.displayName} has no payable assets for Gala Birthday — $0 settled.`, "neutral");
        } else {
          payableTargets.push(opp.userId);
        }
      }

      appendLog(next, `${player.displayName} threw a Gala Birthday — every rival owes $2M!`, "action");
      events.push({
        type: "ACTION_PLAYED",
        playerId,
        kind: "BIRTHDAY",
        targetIds: payableTargets,
        amount: 2,
      });

      if (payableTargets.length > 0) {
        const firstTargetId = payableTargets.shift()!;
        next.pendingAction = {
          id: `pa_${next.turnNumber}_${next.discardPile.length}`,
          kind: "BIRTHDAY",
          sourcePlayerId: playerId,
          sourceCardName: "Gala Birthday",
          currentTargetId: firstTargetId,
          remainingTargetIds: payableTargets,
          responderId: firstTargetId,
          counterChain: [],
          amountOwed: 2,
        };
        next.phase = "AWAITING_REACTION";
      }

      return { state: next, events };
    }

    // --- PLAY_SLY_DEAL ---
    if (action.type === "PLAY_SLY_DEAL") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      next.playsRemaining -= 1;

      const target = getPlayerById(next, action.targetPlayerId)!;
      const targetCard = target.sets[action.targetColor]!.cards.find(
        (c) => c.id === action.targetPropertyCardId
      )!;

      appendLog(
        next,
        `${player.displayName} played Sly Deal targeting ${target.displayName}'s ${targetCard.name}!`,
        "action"
      );
      events.push({
        type: "ACTION_PLAYED",
        playerId,
        kind: "SLY_DEAL",
        targetIds: [target.userId],
      });

      next.pendingAction = {
        id: `pa_${next.turnNumber}_${next.discardPile.length}`,
        kind: "SLY_DEAL",
        sourcePlayerId: playerId,
        sourceCardName: "Sly Deal",
        currentTargetId: target.userId,
        remainingTargetIds: [],
        responderId: target.userId,
        counterChain: [],
        amountOwed: 0,
        targetPropertyCardId: targetCard.id,
        targetPropertyColor: action.targetColor,
        targetPropertyName: targetCard.name,
      };
      next.phase = "AWAITING_REACTION";
      return { state: next, events };
    }

    // --- PLAY_FORCED_DEAL ---
    if (action.type === "PLAY_FORCED_DEAL") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      next.playsRemaining -= 1;

      const target = getPlayerById(next, action.targetPlayerId)!;
      const myCard = player.sets[action.myColor]!.cards.find(
        (c) => c.id === action.myPropertyCardId
      )!;
      const targetCard = target.sets[action.targetColor]!.cards.find(
        (c) => c.id === action.targetPropertyCardId
      )!;

      appendLog(
        next,
        `${player.displayName} played Forced Deal: offering ${myCard.name} for ${target.displayName}'s ${targetCard.name}!`,
        "action"
      );
      events.push({
        type: "ACTION_PLAYED",
        playerId,
        kind: "FORCED_DEAL",
        targetIds: [target.userId],
      });

      next.pendingAction = {
        id: `pa_${next.turnNumber}_${next.discardPile.length}`,
        kind: "FORCED_DEAL",
        sourcePlayerId: playerId,
        sourceCardName: "Forced Deal",
        currentTargetId: target.userId,
        remainingTargetIds: [],
        responderId: target.userId,
        counterChain: [],
        amountOwed: 0,
        targetPropertyCardId: targetCard.id,
        targetPropertyColor: action.targetColor,
        targetPropertyName: targetCard.name,
        offeredPropertyCardId: myCard.id,
        offeredPropertyColor: action.myColor,
        offeredPropertyName: myCard.name,
      };
      next.phase = "AWAITING_REACTION";
      return { state: next, events };
    }

    // --- PLAY_DEAL_BREAKER ---
    if (action.type === "PLAY_DEAL_BREAKER") {
      const card = removeCardFromHand(player, action.cardId);
      next.discardPile.push(card);
      next.playsRemaining -= 1;

      const target = getPlayerById(next, action.targetPlayerId)!;
      const meta = PROPERTY_COLOR_META[action.targetSetColor];

      appendLog(
        next,
        `${player.displayName} unleashed DEAL BREAKER targeting ${target.displayName}'s complete ${meta.label} set!`,
        "action"
      );
      events.push({
        type: "ACTION_PLAYED",
        playerId,
        kind: "DEAL_BREAKER",
        targetIds: [target.userId],
      });

      next.pendingAction = {
        id: `pa_${next.turnNumber}_${next.discardPile.length}`,
        kind: "DEAL_BREAKER",
        sourcePlayerId: playerId,
        sourceCardName: "Deal Breaker",
        currentTargetId: target.userId,
        remainingTargetIds: [],
        responderId: target.userId,
        counterChain: [],
        amountOwed: 0,
        targetSetColor: action.targetSetColor,
      };
      next.phase = "AWAITING_REACTION";
      return { state: next, events };
    }

    // --- RESPOND_REACTION ---
    if (action.type === "RESPOND_REACTION") {
      const pa = next.pendingAction!;
      const source = getPlayerById(next, pa.sourcePlayerId)!;
      const target = getPlayerById(next, pa.currentTargetId)!;

      if (action.decision === "counter") {
        const noDeal = removeCardFromHand(player, action.cardId!);
        next.discardPile.push(noDeal);
        pa.counterChain.push({
          playerId: player.userId,
          playerName: player.displayName,
          cardId: noDeal.id,
        });
        pa.responderId =
          player.userId === pa.currentTargetId ? pa.sourcePlayerId : pa.currentTargetId;

        const isBlocking = pa.counterChain.length % 2 === 1;
        appendLog(
          next,
          isBlocking
            ? `🛡️ ${player.displayName} slammed down NO DEAL! (${pa.sourceCardName} is blocked unless countered!)`
            : `⚡ ${player.displayName} countered back with NO DEAL! (Chain ×${pa.counterChain.length} — ${pa.sourceCardName} is back on!)`,
          "counter"
        );
        events.push({
          type: "NO_DEAL_PLAYED",
          playerId: player.userId,
          chainLength: pa.counterChain.length,
        });
        return { state: next, events };
      }

      // Decision === "accept"
      const isBlocked = pa.counterChain.length % 2 === 1;
      if (isBlocked) {
        appendLog(
          next,
          `${source.displayName} conceded — ${target.displayName}'s No Deal! cancelled ${pa.sourceCardName}.`,
          "counter"
        );
        events.push({
          type: "ACTION_BLOCKED",
          targetId: target.userId,
          kind: pa.kind,
        });
        advancePendingActionOrResume(next, events);
        return { state: next, events };
      }

      // Action goes through against `target`!
      if (pa.kind === "RENT" || pa.kind === "DEBT_COLLECTOR" || pa.kind === "BIRTHDAY") {
        if (getPlayerPayableItems(target).length === 0) {
          appendLog(next, `${target.displayName} has no payable assets — $0 settled.`, "neutral");
          advancePendingActionOrResume(next, events);
          return { state: next, events };
        }
        next.phase = "AWAITING_PAYMENT";
        return { state: next, events };
      }

      if (pa.kind === "SLY_DEAL") {
        const removed = removeTableCard(next, target, pa.targetPropertyCardId!);
        const completed = addCardToSet(source, removed.card, removed.color);
        appendLog(
          next,
          `${source.displayName} stole ${removed.card.name} from ${target.displayName}${completed ? " — SET COMPLETE!" : "!"}`,
          completed ? "gold" : "action"
        );
        events.push({
          type: "PROPERTY_STOLEN",
          attackerId: source.userId,
          victimId: target.userId,
          kind: "SLY_DEAL",
        });
        advancePendingActionOrResume(next, events);
        return { state: next, events };
      }

      if (pa.kind === "FORCED_DEAL") {
        const fromSource = removeTableCard(next, source, pa.offeredPropertyCardId!);
        const fromTarget = removeTableCard(next, target, pa.targetPropertyCardId!);
        addCardToSet(source, fromTarget.card, fromTarget.color);
        addCardToSet(target, fromSource.card, fromSource.color);
        appendLog(
          next,
          `${source.displayName} swapped ${fromSource.card.name} for ${target.displayName}'s ${fromTarget.card.name}!`,
          "action"
        );
        events.push({
          type: "PROPERTY_STOLEN",
          attackerId: source.userId,
          victimId: target.userId,
          kind: "FORCED_DEAL",
        });
        advancePendingActionOrResume(next, events);
        return { state: next, events };
      }

      if (pa.kind === "DEAL_BREAKER") {
        const setColor = pa.targetSetColor!;
        const stolenPile = target.sets[setColor]!;
        delete target.sets[setColor];

        for (const c of stolenPile.cards) {
          addCardToSet(source, c, setColor);
        }
        const destPile = source.sets[setColor]!;
        if (stolenPile.boutiqueCard) {
          if (!destPile.boutiqueCard && isSetComplete(destPile)) {
            destPile.boutiqueCard = stolenPile.boutiqueCard;
          } else {
            source.bank.push(stolenPile.boutiqueCard);
          }
        }
        if (stolenPile.villaCard) {
          if (destPile.boutiqueCard && !destPile.villaCard && isSetComplete(destPile)) {
            destPile.villaCard = stolenPile.villaCard;
          } else {
            source.bank.push(stolenPile.villaCard);
          }
        }

        const meta = PROPERTY_COLOR_META[setColor];
        appendLog(
          next,
          `💥 ${source.displayName} stole ${target.displayName}'s entire ${meta.label} set!`,
          "gold"
        );
        events.push({
          type: "PROPERTY_STOLEN",
          attackerId: source.userId,
          victimId: target.userId,
          kind: "DEAL_BREAKER",
        });
        advancePendingActionOrResume(next, events);
        return { state: next, events };
      }
    }

    // --- PAY_DEBT ---
    if (action.type === "PAY_DEBT") {
      const pa = next.pendingAction!;
      const creditor = getPlayerById(next, pa.sourcePlayerId)!;
      const debtor = getPlayerById(next, pa.currentTargetId)!;

      let paidValue = 0;
      const transferredNames: string[] = [];

      // Transfer selected Bank cards -> creditor's Bank
      for (const bid of action.bankCardIds) {
        const idx = debtor.bank.findIndex((c) => c.id === bid);
        const card = debtor.bank.splice(idx, 1)[0]!;
        creditor.bank.push(card);
        paidValue += card.value;
        transferredNames.push(`$${card.value}M`);
      }

      // Transfer selected Table cards -> creditor's Bank (if building) or Sets (if property/wild).
      // Defer orphan-building cleanup until ALL selected table cards are removed so click order
      // (e.g. property-before-villa or boutique-before-villa) never orphans an already-selected card!
      const removedTableCards: Array<{
        card: GildedCard;
        color: PropertyColor;
        isBuilding: boolean;
      }> = [];
      for (const tid of action.tableCardIds) {
        removedTableCards.push(
          removeTableCard(next, debtor, tid, { deferOrphanCleanup: true })
        );
      }
      sweepOrphanedBuildings(next, debtor);

      for (const removed of removedTableCards) {
        paidValue += removed.card.value;
        if (removed.isBuilding) {
          creditor.bank.push(removed.card);
          transferredNames.push(`${removed.card.name} ($${removed.card.value}M)`);
        } else {
          addCardToSet(creditor, removed.card, removed.color);
          transferredNames.push(`${removed.card.name}`);
        }
      }

      appendLog(
        next,
        `${debtor.displayName} paid ${creditor.displayName} $${paidValue}M (${transferredNames.join(", ")}).`,
        "money"
      );
      events.push({
        type: "DEBT_PAID",
        fromPlayerId: debtor.userId,
        toPlayerId: creditor.userId,
        paidValue,
        cardCount: action.bankCardIds.length + action.tableCardIds.length,
      });

      advancePendingActionOrResume(next, events);
      return { state: next, events };
    }

    // --- END_TURN ---
    if (action.type === "END_TURN") {
      if (player.hand.length > HAND_LIMIT) {
        next.phase = "DISCARD_EXCESS";
        appendLog(
          next,
          `${player.displayName} holds ${player.hand.length} cards — must discard ${player.hand.length - HAND_LIMIT} down to ${HAND_LIMIT}.`,
          "neutral"
        );
        return { state: next, events };
      }

      startNextTurn(next, events);
      return { state: next, events };
    }

    // --- DISCARD_CARDS ---
    if (action.type === "DISCARD_CARDS") {
      for (const id of action.cardIds) {
        const card = removeCardFromHand(player, id);
        next.discardPile.push(card);
      }
      appendLog(
        next,
        `${player.displayName} discarded ${action.cardIds.length} card(s) to meet the 7-card limit.`,
        "neutral"
      );
      events.push({
        type: "CARDS_DISCARDED",
        playerId,
        count: action.cardIds.length,
      });
      startNextTurn(next, events);
      return { state: next, events };
    }

    throw new Error("Unhandled Gilded Deeds action.");
  },

  onTurnTimeout(state: GildedState): ActionApplyResult<GildedState, GildedEvent> {
    if (state.phase === "FINISHED") {
      return { state, events: [] };
    }

    if (state.phase === "AWAITING_REACTION" && state.pendingAction) {
      return this.applyAction(state, state.pendingAction.responderId, {
        type: "RESPOND_REACTION",
        decision: "accept",
      });
    }

    if (state.phase === "AWAITING_PAYMENT" && state.pendingAction) {
      const debtor = getPlayerById(state, state.pendingAction.currentTargetId)!;
      const suggestion = selectMinimumPayment(debtor, state.pendingAction.amountOwed);
      return this.applyAction(state, debtor.userId, {
        type: "PAY_DEBT",
        bankCardIds: suggestion.bankCardIds,
        tableCardIds: suggestion.tableCardIds,
      });
    }

    const active = getActivePlayer(state);
    if (state.phase === "DISCARD_EXCESS") {
      const excess = Math.max(0, active.hand.length - HAND_LIMIT);
      const sorted = [...active.hand].sort((a, b) => a.value - b.value);
      const toDrop = sorted.slice(0, excess).map((c) => c.id);
      if (toDrop.length > 0) {
        return this.applyAction(state, active.userId, {
          type: "DISCARD_CARDS",
          cardIds: toDrop,
        });
      }
    }

    if (state.phase === "PLAY_CARDS") {
      const ended = this.applyAction(state, active.userId, { type: "END_TURN" });
      if (ended.state.phase === "DISCARD_EXCESS") {
        const afterDiscard = this.onTurnTimeout(ended.state);
        return {
          state: afterDiscard.state,
          events: [...ended.events, ...afterDiscard.events],
        };
      }
      return ended;
    }

    return { state, events: [] };
  },

  getPublicState(state: GildedState): GildedPublicState {
    const active = getActivePlayer(state);
    const players: GildedPublicPlayer[] = state.players.map((p) => {
      const sets = buildPublicPropertySets(p);
      const bankTotal = getBankTotal(p);
      const propVal = sets.reduce(
        (sum, s) =>
          sum +
          s.cards.reduce((cs, c) => cs + c.value, 0) +
          (s.boutiqueCard?.value ?? 0) +
          (s.villaCard?.value ?? 0),
        0
      );
      return {
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        isActive: p.userId === active.userId && state.phase !== "FINISHED",
        handCount: p.hand.length,
        bank: p.bank.map((c) => ({ ...c })),
        bankTotal,
        sets,
        completeSetCount: sets.filter((s) => s.isComplete).length,
        totalPropertyCount: sets.reduce((sum, s) => sum + s.cards.length, 0),
        totalAssetValue: bankTotal + propVal,
      };
    });

    return {
      phase: state.phase,
      turnSeconds: state.turnSeconds,
      reactionSeconds: state.reactionSeconds,
      setsToWin: state.setsToWin,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      dealBreakerUnlocked: state.roundNumber >= 2,
      activePlayerId: active.userId,
      playsRemaining: state.playsRemaining,
      deckCount: state.drawPile.length,
      discardCount: state.discardPile.length,
      topDiscardCard:
        state.discardPile.length > 0
          ? { ...state.discardPile[state.discardPile.length - 1]! }
          : null,
      lastDrawPlayerId: state.lastDrawPlayerId,
      lastDrawCount: state.lastDrawCount,
      players,
      pendingAction: state.pendingAction
        ? {
            ...state.pendingAction,
            remainingTargetIds: [...state.pendingAction.remainingTargetIds],
            counterChain: state.pendingAction.counterChain.map((e) => ({ ...e })),
          }
        : null,
      winnerId: state.winnerId,
      winReason: state.winReason,
      log: state.log,
    };
  },

  getPrivateState(state: GildedState, playerId: string): GildedPrivateState {
    const player = getPlayerById(state, playerId);
    if (!player) {
      return {
        playerId,
        hand: [],
        canPlayCards: false,
        canMoveWild: false,
        canEndTurn: false,
        mustDiscardCount: 0,
        isMyReaction: false,
        myNoDealCardIds: [],
        isMyPayment: false,
        paymentAmountOwed: 0,
        suggestedPayment: null,
      };
    }

    const active = getActivePlayer(state);
    const isMyTurn = active.userId === playerId;
    const myNoDealCardIds = player.hand
      .filter((c) => c.kind === "NO_DEAL")
      .map((c) => c.id);
    const isMyReaction =
      state.phase === "AWAITING_REACTION" &&
      state.pendingAction?.responderId === playerId;
    const isMyPayment =
      state.phase === "AWAITING_PAYMENT" &&
      state.pendingAction?.currentTargetId === playerId;
    const paymentAmountOwed = isMyPayment ? state.pendingAction!.amountOwed : 0;

    return {
      playerId,
      hand: player.hand.map((c) => ({ ...c })),
      canPlayCards:
        state.phase === "PLAY_CARDS" && isMyTurn && state.playsRemaining > 0,
      canMoveWild: state.phase === "PLAY_CARDS" && isMyTurn,
      canEndTurn: state.phase === "PLAY_CARDS" && isMyTurn,
      mustDiscardCount:
        state.phase === "DISCARD_EXCESS" && isMyTurn
          ? Math.max(0, player.hand.length - HAND_LIMIT)
          : 0,
      isMyReaction,
      myNoDealCardIds,
      isMyPayment,
      paymentAmountOwed,
      suggestedPayment: isMyPayment
        ? selectMinimumPayment(player, paymentAmountOwed)
        : null,
    };
  },

  getDisplayState(state: GildedState): GildedDisplayState {
    return {
      phase: state.phase,
      turnNumber: state.turnNumber,
      roundNumber: state.roundNumber,
      activePlayerId: getActivePlayer(state).userId,
      playsRemaining: state.playsRemaining,
      winnerId: state.winnerId,
    };
  },

  isGameCompleted(state: GildedState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: GildedState): GameResultSummary | null {
    if (state.phase !== "FINISHED" || !state.winnerId) {
      return null;
    }

    const winner = getPlayerById(state, state.winnerId);
    return {
      winningTeam: winner?.displayName ?? "Winner",
      headline: state.winReason ?? `${winner?.displayName ?? "A mogul"} won Gilded Deeds!`,
      players: state.players.map((p) => {
        const sets = countCompleteSets(p);
        const bank = getBankTotal(p);
        const isWinner = p.userId === state.winnerId;
        return {
          userId: p.userId,
          displayName: p.displayName,
          score: sets * 100 + bank,
          isWinner,
          roleLabel: `${sets}/${state.setsToWin} sets · $${bank}M bank`,
        };
      }),
    };
  },
};
