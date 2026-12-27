import {
  nextRandom,
  shuffleDeterministic,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import {
  CHROMA_COLORS,
  CHROMA_COLOR_META,
  CHROMA_NUMBERS,
  DEFAULT_TARGET_SCORE,
  MAX_STACK_PENALTY,
  type ChromaAction,
  type ChromaCard,
  type ChromaCardValue,
  type ChromaColor,
  type ChromaConfig,
  type ChromaDirection,
  type ChromaDisplayState,
  type ChromaEvent,
  type ChromaHouseRules,
  type ChromaLogEntry,
  type ChromaMatchMode,
  type ChromaPlayer,
  type ChromaPrivateState,
  type ChromaPublicPlayer,
  type ChromaPublicState,
  type ChromaRoundRecord,
  type ChromaState,
  type Wild4ChallengeContext,
} from "./types.js";

const STARTING_HAND_SIZE = 7;

export function buildChromaDeck(): ChromaCard[] {
  const deck: ChromaCard[] = [];

  for (const color of CHROMA_COLORS) {
    // One 0 per color (4 total)
    deck.push({ id: `${color}_0_0`, color, value: "0" });

    // Two each of 1..9 per color (72 total)
    for (let n = 1; n <= 9; n++) {
      const val = String(n) as ChromaCardValue;
      deck.push({ id: `${color}_${val}_0`, color, value: val });
      deck.push({ id: `${color}_${val}_1`, color, value: val });
    }

    // Two each of Skip, Reverse, +2 per color (24 total)
    for (const actionVal of ["skip", "reverse", "draw2"] as const) {
      deck.push({ id: `${color}_${actionVal}_0`, color, value: actionVal });
      deck.push({ id: `${color}_${actionVal}_1`, color, value: actionVal });
    }
  }

  // Four Wild and Four Wild +4 (8 total) => 108 cards exact!
  for (let i = 0; i < 4; i++) {
    deck.push({ id: `wild_wild_${i}`, color: "wild", value: "wild" });
    deck.push({ id: `wild_wild4_${i}`, color: "wild", value: "wild4" });
  }

  return deck;
}

export function getCardPointValue(card: ChromaCard): number {
  if (card.value === "wild" || card.value === "wild4") return 50;
  if (card.value === "skip" || card.value === "reverse" || card.value === "draw2") return 20;
  return Number(card.value);
}

export function getHandPointValue(hand: readonly ChromaCard[]): number {
  let sum = 0;
  for (const c of hand) sum += getCardPointValue(c);
  return sum;
}

export function formatCardLabel(card: ChromaCard): string {
  if (card.value === "wild") return "Wild";
  if (card.value === "wild4") return "Wild +4";
  const colorMeta = CHROMA_COLOR_META[card.color as ChromaColor];
  const valLabel =
    card.value === "skip"
      ? "Skip"
      : card.value === "reverse"
        ? "Reverse"
        : card.value === "draw2"
          ? "+2"
          : card.value;
  return `${colorMeta.name} ${valLabel}`;
}

function isNumberCard(card: ChromaCard): boolean {
  return (CHROMA_NUMBERS as readonly string[]).includes(card.value);
}

function getTopCard(state: ChromaState): ChromaCard {
  return state.discardPile[state.discardPile.length - 1]!;
}

function getNextIndex(
  currentIndex: number,
  direction: ChromaDirection,
  playerCount: number,
  steps = 1
): number {
  const offset = (direction * steps) % playerCount;
  return (currentIndex + offset + playerCount * 4) % playerCount;
}

function appendLog(
  state: Pick<ChromaState, "log" | "roundNumber">,
  text: string,
  tone: ChromaLogEntry["tone"] = "neutral"
): ChromaLogEntry[] {
  const entry: ChromaLogEntry = {
    id: `cf_log_${state.roundNumber}_${state.log.length + 1}_${text.length}`,
    roundNumber: state.roundNumber,
    text,
    tone,
  };
  return [...state.log.slice(-49), entry];
}

function drawFromPiles(
  drawPile: readonly ChromaCard[],
  discardPile: readonly ChromaCard[],
  count: number,
  rngSeed: number,
  events: ChromaEvent[]
): {
  drawn: ChromaCard[];
  drawPile: ChromaCard[];
  discardPile: ChromaCard[];
  rngSeed: number;
} {
  let curDraw = [...drawPile];
  let curDiscard = [...discardPile];
  let seed = rngSeed;
  const drawn: ChromaCard[] = [];

  for (let i = 0; i < count; i++) {
    if (curDraw.length === 0) {
      if (curDiscard.length <= 1) {
        // Every card is held in players' hands — stop gracefully without crashing
        break;
      }
      const top = curDiscard[curDiscard.length - 1]!;
      const recycled = curDiscard.slice(0, -1);
      const shuffled = shuffleDeterministic(recycled, seed);
      seed = shuffled.nextSeed;
      curDraw = shuffled.shuffled;
      curDiscard = [top];
      events.push({ type: "DECK_RESHUFFLED", newDrawPileCount: curDraw.length });
    }
    const nextCard = curDraw.shift();
    if (nextCard) {
      drawn.push(nextCard);
    }
  }

  return { drawn, drawPile: curDraw, discardPile: curDiscard, rngSeed: seed };
}

export function isCardPlayableOnState(state: ChromaState, card: ChromaCard): boolean {
  if (state.phase === "WILD4_CHALLENGE") {
    return state.rules.stacking && card.value === "wild4";
  }

  if (state.phase !== "PLAY_OR_DRAW") {
    return false;
  }

  if (state.pendingDrawCount > 0) {
    if (!state.rules.stacking) return false;
    if (state.pendingDrawType === "draw2") {
      return card.value === "draw2";
    }
    if (state.pendingDrawType === "wild4") {
      return card.value === "wild4";
    }
    return false;
  }

  if (card.color === "wild") return true;
  const topCard = getTopCard(state);
  return card.color === state.activeColor || card.value === topCard.value;
}

function isCardPlayableFresh(topCard: ChromaCard, activeColor: ChromaColor, card: ChromaCard): boolean {
  if (card.color === "wild") return true;
  return card.color === activeColor || card.value === topCard.value;
}

function dealNewRound(
  basePlayers: readonly ChromaPlayer[],
  rules: ChromaHouseRules,
  roundNumber: number,
  roundStarterIndex: number,
  rngSeed: number,
  roundHistory: readonly ChromaRoundRecord[],
  priorLog: readonly ChromaLogEntry[]
): ChromaState {
  const fullDeck = buildChromaDeck();
  const shuffled = shuffleDeterministic(fullDeck, rngSeed);
  const drawPile = [...shuffled.shuffled];
  const nextSeed = shuffled.nextSeed;

  const dealtPlayers: ChromaPlayer[] = basePlayers.map((p) => {
    const hand = drawPile.splice(0, STARTING_HAND_SIZE);
    return {
      ...p,
      hand,
      calledChroma: false,
      chromaArmed: false,
    };
  });

  // Pick the first colored number card (0-9) as the opening discard so Round Start is crisp & fair
  const starterIdx = drawPile.findIndex((c) => c.color !== "wild" && isNumberCard(c));
  const [starterCard] =
    starterIdx >= 0 ? drawPile.splice(starterIdx, 1) : drawPile.splice(0, 1);
  const activeColor: ChromaColor =
    starterCard && starterCard.color !== "wild" ? starterCard.color : "crimson";
  const topCard: ChromaCard = starterCard ?? { id: "fallback_0", color: "crimson", value: "0" };

  const startPlayer = dealtPlayers[roundStarterIndex % dealtPlayers.length]!;
  const rulesTags: string[] = [
    rules.mode === "classic150" ? `${rules.targetScore}-Pt Match` : "Quick Round",
  ];
  if (rules.stacking) rulesTags.push(`Stack +${rules.maxStackPenalty}`);
  if (rules.sevenZero) rulesTags.push("7-0 Chaos");
  if (dealtPlayers.length === 2) rulesTags.push("2P Rev=Skip");

  const log = appendLog(
    { log: [...priorLog], roundNumber },
    `Round ${roundNumber} dealt (${rulesTags.join(" · ")})! Top card: ${formatCardLabel(topCard)}. ${startPlayer.displayName} leads!`,
    "gold"
  );

  return {
    rules,
    rngSeed: nextSeed,
    roundNumber,
    roundStarterIndex: roundStarterIndex % dealtPlayers.length,
    turnNumber: 1,
    phase: "PLAY_OR_DRAW",
    players: dealtPlayers,
    currentPlayerIndex: roundStarterIndex % dealtPlayers.length,
    direction: 1,
    drawPile,
    discardPile: [topCard],
    activeColor,
    pendingDrawCount: 0,
    pendingDrawType: null,
    drawnCardId: null,
    wild4Context: null,
    lastWild4Resolution: null,
    chromaVulnerablePlayerId: null,
    roundHistory: [...roundHistory],
    lastRoundWinnerId: null,
    winnerId: null,
    log,
  };
}

function finalizeRoundWin(
  state: ChromaState,
  winnerId: string,
  events: ChromaEvent[]
): ChromaState {
  const winnerIdx = state.players.findIndex((p) => p.userId === winnerId);
  const winner = state.players[winnerIdx]!;

  let pointsEarned = 0;
  for (const p of state.players) {
    if (p.userId !== winnerId) {
      pointsEarned += getHandPointValue(p.hand);
    }
  }

  const nextPlayers = state.players.map((p) =>
    p.userId === winnerId
      ? {
          ...p,
          score: p.score + pointsEarned,
          roundsWon: p.roundsWon + 1,
          calledChroma: false,
          chromaArmed: false,
        }
      : {
          ...p,
          calledChroma: false,
          chromaArmed: false,
        }
  );

  const updatedWinner = nextPlayers[winnerIdx]!;
  const record: ChromaRoundRecord = {
    roundNumber: state.roundNumber,
    winnerId: updatedWinner.userId,
    winnerName: updatedWinner.displayName,
    pointsEarned,
    breakdown: nextPlayers.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      cardsLeft: p.hand.length,
      handPoints: getHandPointValue(p.hand),
      totalScore: p.score,
    })),
  };

  events.push({
    type: "ROUND_WON",
    roundNumber: state.roundNumber,
    winnerId: updatedWinner.userId,
    pointsEarned,
  });

  const matchOver =
    state.rules.mode === "quick" || updatedWinner.score >= state.rules.targetScore;

  const logMsg = matchOver
    ? state.rules.mode === "quick"
      ? `${updatedWinner.displayName} emptied their hand and WON Chroma Flip! (+${pointsEarned} pts from rivals)`
      : `${updatedWinner.displayName} won Round ${state.roundNumber} (+${pointsEarned} pts) and reached ${updatedWinner.score}/${state.rules.targetScore} pts to win the match!`
    : `${updatedWinner.displayName} emptied their hand in Round ${state.roundNumber}! +${pointsEarned} pts (Total: ${updatedWinner.score}/${state.rules.targetScore}).`;

  if (matchOver) {
    events.push({
      type: "GAME_FINISHED",
      winnerId: updatedWinner.userId,
      finalScore: updatedWinner.score,
    });
  }

  return {
    ...state,
    phase: matchOver ? "FINISHED" : "ROUND_END",
    players: nextPlayers,
    pendingDrawCount: 0,
    pendingDrawType: null,
    drawnCardId: null,
    wild4Context: null,
    chromaVulnerablePlayerId: null,
    roundHistory: [...state.roundHistory, record],
    lastRoundWinnerId: updatedWinner.userId,
    winnerId: matchOver ? updatedWinner.userId : null,
    log: appendLog(state, logMsg, "gold"),
  };
}

function resolvePlayedCard(
  state: ChromaState,
  playerId: string,
  card: ChromaCard,
  chosenColor: ChromaColor | undefined,
  callChromaFlag: boolean | undefined,
  events: ChromaEvent[]
): ChromaState {
  const playerIdx = state.players.findIndex((p) => p.userId === playerId);
  const actor = state.players[playerIdx]!;
  const previousColor = state.activeColor;
  const oldHand = actor.hand;
  const newHand = oldHand.filter((c) => c.id !== card.id);
  const nextActiveColor: ChromaColor =
    card.color === "wild" ? (chosenColor ?? state.activeColor) : card.color;

  // Check if player held a matching color before playing an opening Wild +4
  const hadMatchingColorBeforeWild4 =
    card.value === "wild4" &&
    state.pendingDrawCount === 0 &&
    oldHand.some((c) => c.id !== card.id && c.color === previousColor);

  // Any new card hitting the discard pile closes any PRIOR player's catch window!
  let nextVulnerableId: string | null = null;
  let actorCalledChroma = false;

  if (newHand.length === 1) {
    if (callChromaFlag || actor.chromaArmed) {
      actorCalledChroma = true;
      nextVulnerableId = null;
      events.push({ type: "CHROMA_CALLED", playerId: actor.userId });
    } else {
      actorCalledChroma = false;
      nextVulnerableId = actor.userId;
    }
  }

  const nextDiscardPile = [...state.discardPile, card];
  let curDrawPile = state.drawPile;
  let curDiscardPile = nextDiscardPile;
  let curSeed = state.rngSeed;

  let nextPlayers = state.players.map((p, idx) =>
    idx === playerIdx
      ? {
          ...p,
          hand: newHand,
          calledChroma: actorCalledChroma,
          chromaArmed: false,
        }
      : p
  );

  const colorTone = nextActiveColor;
  const chromaSuffix = actorCalledChroma ? ' — "CHROMA!"' : "";

  // Case 0: Actor emptied their hand -> Round Win!
  if (newHand.length === 0) {
    // Official rule: if final card is +2 or Wild +4, next player still draws the penalty before scoring!
    if (card.value === "draw2" || card.value === "wild4") {
      const victimIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);
      const delta = card.value === "wild4" ? 4 : 2;
      const penaltyCount = state.rules.stacking
        ? Math.min(state.rules.maxStackPenalty, state.pendingDrawCount + delta)
        : delta;
      const drawRes = drawFromPiles(curDrawPile, curDiscardPile, penaltyCount, curSeed, events);
      curDrawPile = drawRes.drawPile;
      curDiscardPile = drawRes.discardPile;
      curSeed = drawRes.rngSeed;

      const victim = nextPlayers[victimIdx]!;
      nextPlayers = nextPlayers.map((p, idx) =>
        idx === victimIdx
          ? { ...p, hand: [...p.hand, ...drawRes.drawn], calledChroma: false, chromaArmed: false }
          : p
      );
      events.push({
        type: "PENALTY_DRAWN",
        playerId: victim.userId,
        count: drawRes.drawn.length,
        drawType: card.value === "wild4" ? "wild4" : "draw2",
      });
    }

    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
    });

    const preFinishState: ChromaState = {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      players: nextPlayers,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      drawnCardId: null,
      wild4Context: null,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: null,
      log: appendLog(
        state,
        `${actor.displayName} played their final card (${formatCardLabel(card)})!`,
        colorTone
      ),
    };
    return finalizeRoundWin(preFinishState, actor.userId, events);
  }

  // Case 1: Wild +4
  if (card.value === "wild4") {
    const wasOpening = state.pendingDrawCount === 0;
    const nextPendingCount = state.rules.stacking
      ? Math.min(state.rules.maxStackPenalty, state.pendingDrawCount + 4)
      : 4;
    const victimIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);
    const victim = nextPlayers[victimIdx]!;

    const wild4Context: Wild4ChallengeContext = {
      offenderId: actor.userId,
      offenderName: actor.displayName,
      victimId: victim.userId,
      previousColor,
      chosenColor: nextActiveColor,
      wasGuilty: hadMatchingColorBeforeWild4,
      challengeable: wasOpening,
      basePenalty: nextPendingCount,
    };

    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: nextPendingCount,
    });

    const stackNote = !wasOpening
      ? ` (STACKED to +${nextPendingCount}${nextPendingCount >= state.rules.maxStackPenalty ? " MAX!" : "!"})`
      : "";

    return {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      phase: "WILD4_CHALLENGE",
      players: nextPlayers,
      currentPlayerIndex: victimIdx,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      pendingDrawCount: nextPendingCount,
      pendingDrawType: "wild4",
      drawnCardId: null,
      wild4Context,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: nextVulnerableId,
      log: appendLog(
        state,
        `${actor.displayName} dropped Wild +4 → ${CHROMA_COLOR_META[nextActiveColor].name}${stackNote}${chromaSuffix}! ${victim.displayName} must respond.`,
        "alert"
      ),
    };
  }

  // Case 2: Draw Two (+2)
  if (card.value === "draw2") {
    if (state.rules.stacking) {
      const nextPendingCount = Math.min(state.rules.maxStackPenalty, state.pendingDrawCount + 2);
      const victimIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);
      const victim = nextPlayers[victimIdx]!;

      events.push({
        type: "CARD_PLAYED",
        playerId: actor.userId,
        card,
        activeColor: nextActiveColor,
        pendingDrawCount: nextPendingCount,
      });

      const cappedTag = nextPendingCount >= state.rules.maxStackPenalty ? " (MAX CAP!)" : "";
      return {
        ...state,
        rngSeed: curSeed,
        turnNumber: state.turnNumber + 1,
        phase: "PLAY_OR_DRAW",
        players: nextPlayers,
        currentPlayerIndex: victimIdx,
        drawPile: curDrawPile,
        discardPile: curDiscardPile,
        activeColor: nextActiveColor,
        pendingDrawCount: nextPendingCount,
        pendingDrawType: "draw2",
        drawnCardId: null,
        wild4Context: null,
        lastWild4Resolution: null,
        chromaVulnerablePlayerId: nextVulnerableId,
        log: appendLog(
          state,
          `${actor.displayName} played ${formatCardLabel(card)}${chromaSuffix} — stack is now +${nextPendingCount}${cappedTag} on ${victim.displayName}!`,
          colorTone
        ),
      };
    }

    // Stacking disabled: next player immediately draws 2 and is skipped!
    const victimIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);
    const victim = nextPlayers[victimIdx]!;
    const drawRes = drawFromPiles(curDrawPile, curDiscardPile, 2, curSeed, events);
    curDrawPile = drawRes.drawPile;
    curDiscardPile = drawRes.discardPile;
    curSeed = drawRes.rngSeed;

    nextPlayers = nextPlayers.map((p, idx) =>
      idx === victimIdx
        ? { ...p, hand: [...p.hand, ...drawRes.drawn], calledChroma: false, chromaArmed: false }
        : p
    );
    const afterVictimIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 2);

    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
    });
    events.push({
      type: "PENALTY_DRAWN",
      playerId: victim.userId,
      count: drawRes.drawn.length,
      drawType: "draw2",
    });
    events.push({ type: "PLAYER_SKIPPED", skippedPlayerId: victim.userId });

    return {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      phase: "PLAY_OR_DRAW",
      players: nextPlayers,
      currentPlayerIndex: afterVictimIdx,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
      pendingDrawType: null,
      drawnCardId: null,
      wild4Context: null,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: nextVulnerableId,
      log: appendLog(
        state,
        `${actor.displayName} played ${formatCardLabel(card)}${chromaSuffix}! ${victim.displayName} drew ${drawRes.drawn.length} and was skipped.`,
        colorTone
      ),
    };
  }

  // Case 3: Skip
  if (card.value === "skip") {
    const skippedIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);
    const skippedPlayer = nextPlayers[skippedIdx]!;
    const nextIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 2);

    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
    });
    events.push({ type: "PLAYER_SKIPPED", skippedPlayerId: skippedPlayer.userId });

    return {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      phase: "PLAY_OR_DRAW",
      players: nextPlayers,
      currentPlayerIndex: nextIdx,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
      pendingDrawType: null,
      drawnCardId: null,
      wild4Context: null,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: nextVulnerableId,
      log: appendLog(
        state,
        `${actor.displayName} played ${formatCardLabel(card)}${chromaSuffix} — ${skippedPlayer.displayName} is skipped!`,
        colorTone
      ),
    };
  }

  // Case 4: Reverse (Canonical 2-Player Reverse = Skip!)
  if (card.value === "reverse") {
    const nextDirection: ChromaDirection = state.direction === 1 ? -1 : 1;
    const actedAsSkip = nextPlayers.length === 2;
    const nextIdx = actedAsSkip
      ? playerIdx
      : getNextIndex(playerIdx, nextDirection, nextPlayers.length, 1);

    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
    });
    events.push({
      type: "DIRECTION_REVERSED",
      direction: nextDirection,
      actedAsSkip,
    });
    if (actedAsSkip) {
      const skipped = nextPlayers[(playerIdx + 1) % 2]!;
      events.push({ type: "PLAYER_SKIPPED", skippedPlayerId: skipped.userId });
    }

    return {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      phase: "PLAY_OR_DRAW",
      players: nextPlayers,
      currentPlayerIndex: nextIdx,
      direction: nextDirection,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
      pendingDrawType: null,
      drawnCardId: null,
      wild4Context: null,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: nextVulnerableId,
      log: appendLog(
        state,
        actedAsSkip
          ? `${actor.displayName} played ${formatCardLabel(card)} (2P Skip!)${chromaSuffix} — goes again!`
          : `${actor.displayName} played ${formatCardLabel(card)}${chromaSuffix} — turn order flipped ${nextDirection === 1 ? "Clockwise ↻" : "Counter-Clockwise ↺"}!`,
        colorTone
      ),
    };
  }

  // Case 5: 7-0 Chaos — Playing 7 swaps hands with chosen rival!
  if (state.rules.sevenZero && card.value === "7") {
    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
    });

    return {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      phase: "CHOOSE_SWAP_TARGET",
      players: nextPlayers,
      currentPlayerIndex: playerIdx,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
      pendingDrawType: null,
      drawnCardId: null,
      wild4Context: null,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: nextVulnerableId,
      log: appendLog(
        state,
        `${actor.displayName} played ${formatCardLabel(card)} (7-0 Chaos!)${chromaSuffix} — choose a rival to swap hands with!`,
        "gold"
      ),
    };
  }

  // Case 6: 7-0 Chaos — Playing 0 rotates every hand in play direction!
  if (state.rules.sevenZero && card.value === "0") {
    const n = nextPlayers.length;
    const oldHands = nextPlayers.map((p) => p.hand);
    const rotatedPlayers = nextPlayers.map((p, idx) => {
      const sourceIdx = (idx - state.direction + n * 4) % n;
      const incomingHand = oldHands[sourceIdx]!;
      return {
        ...p,
        hand: incomingHand,
        calledChroma: incomingHand.length === 1,
        chromaArmed: false,
      };
    });

    const nextIdx = getNextIndex(playerIdx, state.direction, n, 1);

    events.push({
      type: "CARD_PLAYED",
      playerId: actor.userId,
      card,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
    });
    events.push({ type: "HANDS_ROTATED", direction: state.direction });

    return {
      ...state,
      rngSeed: curSeed,
      turnNumber: state.turnNumber + 1,
      phase: "PLAY_OR_DRAW",
      players: rotatedPlayers,
      currentPlayerIndex: nextIdx,
      drawPile: curDrawPile,
      discardPile: curDiscardPile,
      activeColor: nextActiveColor,
      pendingDrawCount: 0,
      pendingDrawType: null,
      drawnCardId: null,
      wild4Context: null,
      lastWild4Resolution: null,
      chromaVulnerablePlayerId: null,
      log: appendLog(
        state,
        `${actor.displayName} played ${formatCardLabel(card)} (7-0 Chaos!) — EVERY hand rotated ${state.direction === 1 ? "Clockwise ↻" : "Counter-Clockwise ↺"}!`,
        "gold"
      ),
    };
  }

  // Case 7: Normal number card or Wild
  const nextIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);

  events.push({
    type: "CARD_PLAYED",
    playerId: actor.userId,
    card,
    activeColor: nextActiveColor,
    pendingDrawCount: 0,
  });

  const playDesc =
    card.value === "wild"
      ? `${actor.displayName} played Wild → ${CHROMA_COLOR_META[nextActiveColor].name}${chromaSuffix}.`
      : `${actor.displayName} played ${formatCardLabel(card)}${chromaSuffix}.`;

  return {
    ...state,
    rngSeed: curSeed,
    turnNumber: state.turnNumber + 1,
    phase: "PLAY_OR_DRAW",
    players: nextPlayers,
    currentPlayerIndex: nextIdx,
    drawPile: curDrawPile,
    discardPile: curDiscardPile,
    activeColor: nextActiveColor,
    pendingDrawCount: 0,
    pendingDrawType: null,
    drawnCardId: null,
    wild4Context: null,
    lastWild4Resolution: null,
    chromaVulnerablePlayerId: nextVulnerableId,
    log: appendLog(state, playDesc, colorTone),
  };
}

export const ChromaFlipModule: GameModule<
  ChromaState,
  ChromaAction,
  ChromaPublicState,
  ChromaPrivateState,
  ChromaDisplayState,
  ChromaEvent,
  ChromaConfig
> = {
  slug: "chroma-flip",
  title: "Chroma Flip",
  minPlayers: 2,
  maxPlayers: 8,

  createInitialState(
    players: GamePlayerSeed[],
    config: ChromaConfig = {},
    rngSeed: number
  ): ChromaState {
    if (players.length < 2 || players.length > 8) {
      throw new Error(`Chroma Flip supports 2 to 8 players (got ${players.length}).`);
    }

    const mode: ChromaMatchMode = config.mode === "classic150" ? "classic150" : "quick";
    const targetScore = Math.max(
      50,
      Math.min(500, Number(config.targetScore ?? DEFAULT_TARGET_SCORE))
    );
    const stacking = config.stacking !== false; // default true
    const sevenZero = Boolean(config.sevenZero); // default false
    const turnSeconds = Math.max(15, Math.min(120, Number(config.turnSeconds ?? 30)));

    const rules: ChromaHouseRules = {
      mode,
      targetScore,
      stacking,
      sevenZero,
      twoPlayerReverseIsSkip: true,
      maxStackPenalty: MAX_STACK_PENALTY,
      turnSeconds,
    };

    const orderedSeeds = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const basePlayers: ChromaPlayer[] = orderedSeeds.map((sp) => ({
      userId: sp.userId,
      displayName: sp.displayName,
      seatIndex: sp.seatIndex,
      hand: [],
      score: 0,
      roundsWon: 0,
      calledChroma: false,
      chromaArmed: false,
    }));

    const rStart = nextRandom(rngSeed);
    const roundStarterIndex = Math.floor(rStart.value * basePlayers.length);

    return dealNewRound(basePlayers, rules, 1, roundStarterIndex, rStart.nextSeed, [], []);
  },

  validateAction(
    state: ChromaState,
    playerId: string,
    action: ChromaAction
  ): ActionValidationResult {
    if (state.phase === "FINISHED") {
      return { valid: false, code: "GAME_FINISHED", message: "This Chroma Flip match has already ended." };
    }

    const player = state.players.find((p) => p.userId === playerId);
    if (!player) {
      return { valid: false, code: "UNKNOWN_PLAYER", message: "You are not seated at this Chroma Flip table." };
    }

    const currentPlayer = state.players[state.currentPlayerIndex]!;
    const isCurrent = currentPlayer.userId === playerId;

    // 1. Out-of-turn / anytime tactical actions: CALL_CHROMA & CATCH_CHROMA
    if (action.type === "CALL_CHROMA") {
      if (state.phase === "ROUND_END") {
        return { valid: false, code: "WRONG_PHASE", message: "Round has already ended." };
      }
      if (state.chromaVulnerablePlayerId === playerId && player.hand.length === 1) {
        return { valid: true };
      }
      if (isCurrent && player.hand.length === 2 && !player.chromaArmed) {
        return { valid: true };
      }
      if (player.calledChroma || player.chromaArmed) {
        return { valid: false, code: "ALREADY_CALLED", message: "You already called CHROMA!" };
      }
      return {
        valid: false,
        code: "CANNOT_CALL_CHROMA",
        message: "You can arm CHROMA! at 2 cards on your turn, or shout it immediately at 1 card!",
      };
    }

    if (action.type === "CATCH_CHROMA") {
      if (state.phase === "ROUND_END") {
        return { valid: false, code: "WRONG_PHASE", message: "Round has already ended." };
      }
      if (!state.chromaVulnerablePlayerId) {
        return { valid: false, code: "NOBODY_VULNERABLE", message: "No player is currently catchable!" };
      }
      if (state.chromaVulnerablePlayerId === playerId) {
        return { valid: false, code: "CANNOT_SELF_CATCH", message: "Click CHROMA! to protect yourself!" };
      }
      return { valid: true };
    }

    // 2. Round transition (classic150)
    if (action.type === "START_NEXT_ROUND") {
      if (state.phase !== "ROUND_END") {
        return { valid: false, code: "WRONG_PHASE", message: "Not currently between rounds." };
      }
      return { valid: true };
    }

    // All remaining actions belong exclusively to the current turn player!
    if (!isCurrent) {
      return {
        valid: false,
        code: "NOT_YOUR_TURN",
        message: `Waiting for ${currentPlayer.displayName} to act.`,
      };
    }

    if (action.type === "PLAY_CARD") {
      if (state.phase !== "PLAY_OR_DRAW" && state.phase !== "WILD4_CHALLENGE") {
        return { valid: false, code: "WRONG_PHASE", message: "Cannot play a card from hand right now." };
      }
      const card = player.hand.find((c) => c.id === action.cardId);
      if (!card) {
        return { valid: false, code: "CARD_NOT_IN_HAND", message: "That card is not in your hand." };
      }
      if (!isCardPlayableOnState(state, card)) {
        if (state.pendingDrawCount > 0) {
          const req = state.pendingDrawType === "wild4" ? "Wild +4" : "+2";
          return {
            valid: false,
            code: "MUST_STACK_OR_ACCEPT",
            message: state.rules.stacking
              ? `Play a ${req} to stack, or accept the +${state.pendingDrawCount} penalty.`
              : `You must accept the +${state.pendingDrawCount} penalty.`,
          };
        }
        return {
          valid: false,
          code: "ILLEGAL_CARD",
          message: `Card must match ${CHROMA_COLOR_META[state.activeColor].name}, value "${getTopCard(state).value}", or be a Wild.`,
        };
      }
      if (card.color === "wild" && !action.chosenColor) {
        return { valid: false, code: "COLOR_REQUIRED", message: "Choose a color for your Wild card." };
      }
      return { valid: true };
    }

    if (action.type === "DRAW_CARD") {
      if (state.phase !== "PLAY_OR_DRAW") {
        return { valid: false, code: "WRONG_PHASE", message: "Cannot draw right now." };
      }
      if (state.pendingDrawCount > 0) {
        return {
          valid: false,
          code: "PENDING_PENALTY",
          message: `Accept the +${state.pendingDrawCount} penalty (or stack a matching draw card).`,
        };
      }
      return { valid: true };
    }

    if (action.type === "PLAY_DRAWN_CARD") {
      if (state.phase !== "DRAWN_CARD_DECISION" || !state.drawnCardId) {
        return { valid: false, code: "WRONG_PHASE", message: "No drawn card awaiting play." };
      }
      const drawn = player.hand.find((c) => c.id === state.drawnCardId);
      if (!drawn) {
        return { valid: false, code: "DRAWN_CARD_MISSING", message: "Drawn card not found in hand." };
      }
      if (!isCardPlayableFresh(getTopCard(state), state.activeColor, drawn)) {
        return { valid: false, code: "ILLEGAL_CARD", message: "That drawn card is not playable." };
      }
      if (drawn.color === "wild" && !action.chosenColor) {
        return { valid: false, code: "COLOR_REQUIRED", message: "Choose a color for your drawn Wild card." };
      }
      return { valid: true };
    }

    if (action.type === "PASS_AFTER_DRAW") {
      if (state.phase !== "DRAWN_CARD_DECISION") {
        return { valid: false, code: "WRONG_PHASE", message: "Nothing to pass right now." };
      }
      return { valid: true };
    }

    if (action.type === "ACCEPT_PENALTY") {
      if (state.phase === "WILD4_CHALLENGE") {
        return { valid: true };
      }
      if (state.phase === "PLAY_OR_DRAW" && state.pendingDrawCount > 0) {
        return { valid: true };
      }
      return { valid: false, code: "NO_PENDING_PENALTY", message: "There is no draw penalty to accept." };
    }

    if (action.type === "CHALLENGE_WILD4") {
      if (state.phase !== "WILD4_CHALLENGE" || !state.wild4Context) {
        return { valid: false, code: "WRONG_PHASE", message: "No Wild +4 available to challenge." };
      }
      if (!state.wild4Context.challengeable) {
        return {
          valid: false,
          code: "STACKED_WILD4_UNCHALLENGEABLE",
          message: "A defensively stacked Wild +4 cannot be challenged — accept or stack another Wild +4!",
        };
      }
      return { valid: true };
    }

    if (action.type === "CHOOSE_SWAP_TARGET") {
      if (state.phase !== "CHOOSE_SWAP_TARGET") {
        return { valid: false, code: "WRONG_PHASE", message: "No 7-Swap is currently active." };
      }
      if (action.targetPlayerId === playerId) {
        return { valid: false, code: "CANNOT_SELF_SWAP", message: "Choose another player to swap hands with." };
      }
      if (!state.players.some((p) => p.userId === action.targetPlayerId)) {
        return { valid: false, code: "INVALID_TARGET", message: "Selected player is not at this table." };
      }
      return { valid: true };
    }

    return { valid: false, code: "UNKNOWN_ACTION", message: "Unknown Chroma Flip action." };
  },

  applyAction(
    state: ChromaState,
    playerId: string,
    action: ChromaAction
  ): ActionApplyResult<ChromaState, ChromaEvent> {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.message);
    }

    const events: ChromaEvent[] = [];

    if (action.type === "CALL_CHROMA") {
      const player = state.players.find((p) => p.userId === playerId)!;
      if (state.chromaVulnerablePlayerId === playerId && player.hand.length === 1) {
        const nextPlayers = state.players.map((p) =>
          p.userId === playerId ? { ...p, calledChroma: true, chromaArmed: false } : p
        );
        events.push({ type: "CHROMA_CALLED", playerId });
        return {
          state: {
            ...state,
            players: nextPlayers,
            chromaVulnerablePlayerId: null,
            log: appendLog(state, `${player.displayName} shouted "CHROMA!" just in time!`, "gold"),
          },
          events,
        };
      }

      // Pre-arming at 2 cards
      const nextPlayers = state.players.map((p) =>
        p.userId === playerId ? { ...p, chromaArmed: true } : p
      );
      events.push({ type: "CHROMA_ARMED", playerId });
      return {
        state: {
          ...state,
          players: nextPlayers,
        },
        events,
      };
    }

    if (action.type === "CATCH_CHROMA") {
      const catcher = state.players.find((p) => p.userId === playerId)!;
      const targetId = state.chromaVulnerablePlayerId!;
      const targetIdx = state.players.findIndex((p) => p.userId === targetId);
      const target = state.players[targetIdx]!;

      const drawRes = drawFromPiles(state.drawPile, state.discardPile, 2, state.rngSeed, events);
      const nextPlayers = state.players.map((p, idx) =>
        idx === targetIdx
          ? {
              ...p,
              hand: [...p.hand, ...drawRes.drawn],
              calledChroma: false,
              chromaArmed: false,
            }
          : p
      );

      events.push({
        type: "CHROMA_CAUGHT",
        catcherId: catcher.userId,
        targetId: target.userId,
        penaltyCards: drawRes.drawn.length,
      });

      return {
        state: {
          ...state,
          rngSeed: drawRes.rngSeed,
          players: nextPlayers,
          drawPile: drawRes.drawPile,
          discardPile: drawRes.discardPile,
          chromaVulnerablePlayerId: null,
          log: appendLog(
            state,
            `CAUGHT! ${catcher.displayName} caught ${target.displayName} forgetting CHROMA! (+${drawRes.drawn.length} penalty cards)`,
            "alert"
          ),
        },
        events,
      };
    }

    if (action.type === "START_NEXT_ROUND") {
      const nextRoundNumber = state.roundNumber + 1;
      const nextStarter = (state.roundStarterIndex + 1) % state.players.length;
      const nextState = dealNewRound(
        state.players,
        state.rules,
        nextRoundNumber,
        nextStarter,
        state.rngSeed,
        state.roundHistory,
        state.log
      );
      events.push({ type: "ROUND_STARTED", roundNumber: nextRoundNumber });
      return { state: nextState, events };
    }

    if (action.type === "PLAY_CARD") {
      const player = state.players.find((p) => p.userId === playerId)!;
      const card = player.hand.find((c) => c.id === action.cardId)!;
      const nextState = resolvePlayedCard(
        state,
        playerId,
        card,
        action.chosenColor,
        action.callChroma,
        events
      );
      return { state: nextState, events };
    }

    if (action.type === "DRAW_CARD") {
      const playerIdx = state.currentPlayerIndex;
      const actor = state.players[playerIdx]!;
      const drawRes = drawFromPiles(state.drawPile, state.discardPile, 1, state.rngSeed, events);

      if (drawRes.drawn.length === 0) {
        // Extremely rare: all 107 cards are in hands -> pass cleanly
        const nextIdx = getNextIndex(playerIdx, state.direction, state.players.length, 1);
        events.push({ type: "TURN_PASSED", playerId: actor.userId });
        return {
          state: {
            ...state,
            rngSeed: drawRes.rngSeed,
            turnNumber: state.turnNumber + 1,
            currentPlayerIndex: nextIdx,
            lastWild4Resolution: null,
            log: appendLog(state, `Deck empty — ${actor.displayName} passes.`, "neutral"),
          },
          events,
        };
      }

      const drawnCard = drawRes.drawn[0]!;
      const nextPlayers = state.players.map((p, idx) =>
        idx === playerIdx
          ? {
              ...p,
              hand: [...p.hand, drawnCard],
              calledChroma: false,
              chromaArmed: false,
            }
          : p
      );

      const playableDrawn = isCardPlayableFresh(getTopCard(state), state.activeColor, drawnCard);
      events.push({
        type: "CARD_DRAWN",
        playerId: actor.userId,
        count: 1,
        playableDrawn,
      });

      const nextVulnerableId =
        state.chromaVulnerablePlayerId === actor.userId ? null : state.chromaVulnerablePlayerId;

      if (playableDrawn) {
        return {
          state: {
            ...state,
            rngSeed: drawRes.rngSeed,
            phase: "DRAWN_CARD_DECISION",
            players: nextPlayers,
            drawPile: drawRes.drawPile,
            discardPile: drawRes.discardPile,
            drawnCardId: drawnCard.id,
            lastWild4Resolution: null,
            chromaVulnerablePlayerId: nextVulnerableId,
            log: appendLog(
              state,
              `${actor.displayName} drew 1 card — it's playable!`,
              "neutral"
            ),
          },
          events,
        };
      }

      const nextIdx = getNextIndex(playerIdx, state.direction, nextPlayers.length, 1);
      return {
        state: {
          ...state,
          rngSeed: drawRes.rngSeed,
          turnNumber: state.turnNumber + 1,
          phase: "PLAY_OR_DRAW",
          players: nextPlayers,
          currentPlayerIndex: nextIdx,
          drawPile: drawRes.drawPile,
          discardPile: drawRes.discardPile,
          drawnCardId: null,
          lastWild4Resolution: null,
          chromaVulnerablePlayerId: nextVulnerableId,
          log: appendLog(state, `${actor.displayName} drew 1 card.`, "neutral"),
        },
        events,
      };
    }

    if (action.type === "PLAY_DRAWN_CARD") {
      const actor = state.players[state.currentPlayerIndex]!;
      const card = actor.hand.find((c) => c.id === state.drawnCardId)!;
      const nextState = resolvePlayedCard(
        state,
        playerId,
        card,
        action.chosenColor,
        action.callChroma,
        events
      );
      return { state: nextState, events };
    }

    if (action.type === "PASS_AFTER_DRAW") {
      const actor = state.players[state.currentPlayerIndex]!;
      const nextIdx = getNextIndex(state.currentPlayerIndex, state.direction, state.players.length, 1);
      events.push({ type: "TURN_PASSED", playerId: actor.userId });
      return {
        state: {
          ...state,
          turnNumber: state.turnNumber + 1,
          phase: "PLAY_OR_DRAW",
          currentPlayerIndex: nextIdx,
          drawnCardId: null,
          log: appendLog(state, `${actor.displayName} kept the drawn card and passed.`, "neutral"),
        },
        events,
      };
    }

    if (action.type === "ACCEPT_PENALTY") {
      const victimIdx = state.currentPlayerIndex;
      const victim = state.players[victimIdx]!;
      const count = state.pendingDrawCount;
      const drawType = state.pendingDrawType ?? "draw2";

      const drawRes = drawFromPiles(state.drawPile, state.discardPile, count, state.rngSeed, events);
      const nextPlayers = state.players.map((p, idx) =>
        idx === victimIdx
          ? {
              ...p,
              hand: [...p.hand, ...drawRes.drawn],
              calledChroma: false,
              chromaArmed: false,
            }
          : p
      );

      const nextIdx = getNextIndex(victimIdx, state.direction, nextPlayers.length, 1);
      const nextVulnerableId =
        state.chromaVulnerablePlayerId === victim.userId ? null : state.chromaVulnerablePlayerId;

      events.push({
        type: "PENALTY_DRAWN",
        playerId: victim.userId,
        count: drawRes.drawn.length,
        drawType,
      });
      events.push({ type: "PLAYER_SKIPPED", skippedPlayerId: victim.userId });

      return {
        state: {
          ...state,
          rngSeed: drawRes.rngSeed,
          turnNumber: state.turnNumber + 1,
          phase: "PLAY_OR_DRAW",
          players: nextPlayers,
          currentPlayerIndex: nextIdx,
          drawPile: drawRes.drawPile,
          discardPile: drawRes.discardPile,
          pendingDrawCount: 0,
          pendingDrawType: null,
          wild4Context: null,
          lastWild4Resolution: null,
          chromaVulnerablePlayerId: nextVulnerableId,
          log: appendLog(
            state,
            `${victim.displayName} accepted +${drawRes.drawn.length} cards and skipped their turn.`,
            "alert"
          ),
        },
        events,
      };
    }

    if (action.type === "CHALLENGE_WILD4") {
      const ctx = state.wild4Context!;
      const challengerIdx = state.currentPlayerIndex;
      const challenger = state.players[challengerIdx]!;
      const offenderIdx = state.players.findIndex((p) => p.userId === ctx.offenderId);
      const offender = state.players[offenderIdx]!;

      if (ctx.wasGuilty) {
        // Offender bluffed! Offender draws 4 cards, and challenger keeps their turn!
        const penalty = ctx.basePenalty; // 4 on opening Wild +4
        const drawRes = drawFromPiles(state.drawPile, state.discardPile, penalty, state.rngSeed, events);
        const nextPlayers = state.players.map((p, idx) =>
          idx === offenderIdx
            ? {
                ...p,
                hand: [...p.hand, ...drawRes.drawn],
                calledChroma: false,
                chromaArmed: false,
              }
            : p
        );
        const nextVulnerableId =
          state.chromaVulnerablePlayerId === offender.userId ? null : state.chromaVulnerablePlayerId;

        events.push({
          type: "WILD4_CHALLENGED",
          challengerId: challenger.userId,
          offenderId: offender.userId,
          guilty: true,
          penaltyDrawerId: offender.userId,
          cardsDrawn: drawRes.drawn.length,
          previousColor: ctx.previousColor,
        });

        return {
          state: {
            ...state,
            rngSeed: drawRes.rngSeed,
            turnNumber: state.turnNumber + 1,
            phase: "PLAY_OR_DRAW",
            players: nextPlayers,
            currentPlayerIndex: challengerIdx, // Challenger gets to play!
            drawPile: drawRes.drawPile,
            discardPile: drawRes.discardPile,
            pendingDrawCount: 0,
            pendingDrawType: null,
            wild4Context: null,
            lastWild4Resolution: {
              challengerId: challenger.userId,
              challengerName: challenger.displayName,
              offenderId: offender.userId,
              offenderName: offender.displayName,
              guilty: true,
              previousColor: ctx.previousColor,
              cardsDrawn: drawRes.drawn.length,
              penaltyDrawerId: offender.userId,
              penaltyDrawerName: offender.displayName,
            },
            chromaVulnerablePlayerId: nextVulnerableId,
            log: appendLog(
              state,
              `BLUFF CAUGHT! ${offender.displayName} held ${CHROMA_COLOR_META[ctx.previousColor].name} — ${offender.displayName} draws ${drawRes.drawn.length}! ${challenger.displayName}'s turn!`,
              "emerald"
            ),
          },
          events,
        };
      }

      // Offender was INNOCENT! Challenger draws 6 cards and is skipped!
      const penalty = ctx.basePenalty + 2; // 6 on opening Wild +4
      const drawRes = drawFromPiles(state.drawPile, state.discardPile, penalty, state.rngSeed, events);
      const nextPlayers = state.players.map((p, idx) =>
        idx === challengerIdx
          ? {
              ...p,
              hand: [...p.hand, ...drawRes.drawn],
              calledChroma: false,
              chromaArmed: false,
            }
          : p
      );
      const nextIdx = getNextIndex(challengerIdx, state.direction, nextPlayers.length, 1);
      const nextVulnerableId =
        state.chromaVulnerablePlayerId === challenger.userId
          ? null
          : state.chromaVulnerablePlayerId;

      events.push({
        type: "WILD4_CHALLENGED",
        challengerId: challenger.userId,
        offenderId: offender.userId,
        guilty: false,
        penaltyDrawerId: challenger.userId,
        cardsDrawn: drawRes.drawn.length,
        previousColor: ctx.previousColor,
      });
      events.push({ type: "PLAYER_SKIPPED", skippedPlayerId: challenger.userId });

      return {
        state: {
          ...state,
          rngSeed: drawRes.rngSeed,
          turnNumber: state.turnNumber + 1,
          phase: "PLAY_OR_DRAW",
          players: nextPlayers,
          currentPlayerIndex: nextIdx,
          drawPile: drawRes.drawPile,
          discardPile: drawRes.discardPile,
          pendingDrawCount: 0,
          pendingDrawType: null,
          wild4Context: null,
          lastWild4Resolution: {
            challengerId: challenger.userId,
            challengerName: challenger.displayName,
            offenderId: offender.userId,
            offenderName: offender.displayName,
            guilty: false,
            previousColor: ctx.previousColor,
            cardsDrawn: drawRes.drawn.length,
            penaltyDrawerId: challenger.userId,
            penaltyDrawerName: challenger.displayName,
          },
          chromaVulnerablePlayerId: nextVulnerableId,
          log: appendLog(
            state,
            `INNOCENT! ${offender.displayName} had no ${CHROMA_COLOR_META[ctx.previousColor].name} — ${challenger.displayName} draws ${drawRes.drawn.length} and loses their turn!`,
            "crimson"
          ),
        },
        events,
      };
    }

    if (action.type === "CHOOSE_SWAP_TARGET") {
      const actorIdx = state.currentPlayerIndex;
      const targetIdx = state.players.findIndex((p) => p.userId === action.targetPlayerId);
      const actor = state.players[actorIdx]!;
      const target = state.players[targetIdx]!;

      const actorNewHand = [...target.hand];
      const targetNewHand = [...actor.hand];

      const nextPlayers = state.players.map((p, idx) => {
        if (idx === actorIdx) {
          return {
            ...p,
            hand: actorNewHand,
            calledChroma: actorNewHand.length === 1,
            chromaArmed: false,
          };
        }
        if (idx === targetIdx) {
          return {
            ...p,
            hand: targetNewHand,
            calledChroma: targetNewHand.length === 1,
            chromaArmed: false,
          };
        }
        return p;
      });

      const nextIdx = getNextIndex(actorIdx, state.direction, nextPlayers.length, 1);
      const nextVulnerableId =
        state.chromaVulnerablePlayerId === actor.userId ||
        state.chromaVulnerablePlayerId === target.userId
          ? null
          : state.chromaVulnerablePlayerId;

      events.push({
        type: "HANDS_SWAPPED",
        actorId: actor.userId,
        targetId: target.userId,
        actorNewCount: actorNewHand.length,
        targetNewCount: targetNewHand.length,
      });

      return {
        state: {
          ...state,
          phase: "PLAY_OR_DRAW",
          players: nextPlayers,
          currentPlayerIndex: nextIdx,
          chromaVulnerablePlayerId: nextVulnerableId,
          log: appendLog(
            state,
            `7-SWAP! ${actor.displayName} traded hands with ${target.displayName} (${actorNewHand.length} ↔ ${targetNewHand.length} cards)!`,
            "gold"
          ),
        },
        events,
      };
    }

    throw new Error("Unhandled Chroma Flip action.");
  },

  onTurnTimeout(state: ChromaState): ActionApplyResult<ChromaState, ChromaEvent> {
    if (state.phase === "FINISHED") {
      return { state, events: [] };
    }

    const currentPlayer = state.players[state.currentPlayerIndex]!;

    if (state.phase === "ROUND_END") {
      return this.applyAction(state, currentPlayer.userId, { type: "START_NEXT_ROUND" });
    }

    if (state.phase === "WILD4_CHALLENGE") {
      return this.applyAction(state, currentPlayer.userId, { type: "ACCEPT_PENALTY" });
    }

    if (state.phase === "DRAWN_CARD_DECISION") {
      return this.applyAction(state, currentPlayer.userId, { type: "PASS_AFTER_DRAW" });
    }

    if (state.phase === "CHOOSE_SWAP_TARGET") {
      const rivals = state.players.filter((p) => p.userId !== currentPlayer.userId);
      const best = [...rivals].sort((a, b) => a.hand.length - b.hand.length)[0]!;
      return this.applyAction(state, currentPlayer.userId, {
        type: "CHOOSE_SWAP_TARGET",
        targetPlayerId: best.userId,
      });
    }

    // PLAY_OR_DRAW
    if (state.pendingDrawCount > 0) {
      return this.applyAction(state, currentPlayer.userId, { type: "ACCEPT_PENALTY" });
    }

    const drawRes = this.applyAction(state, currentPlayer.userId, { type: "DRAW_CARD" });
    if (drawRes.state.phase === "DRAWN_CARD_DECISION") {
      const passRes = this.applyAction(drawRes.state, currentPlayer.userId, {
        type: "PASS_AFTER_DRAW",
      });
      return {
        state: passRes.state,
        events: [...drawRes.events, ...passRes.events],
      };
    }
    return drawRes;
  },

  getPublicState(state: ChromaState): ChromaPublicState {
    const currentPlayer = state.players[state.currentPlayerIndex]!;
    const topCard = getTopCard(state);
    const previousDiscardCard =
      state.discardPile.length >= 2 ? state.discardPile[state.discardPile.length - 2]! : null;

    const publicPlayers: ChromaPublicPlayer[] = state.players.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      seatIndex: p.seatIndex,
      cardCount: p.hand.length,
      score: p.score,
      roundsWon: p.roundsWon,
      isCurrentTurn:
        state.phase !== "FINISHED" &&
        state.phase !== "ROUND_END" &&
        p.userId === currentPlayer.userId,
      calledChroma: p.calledChroma,
      isChromaVulnerable: state.chromaVulnerablePlayerId === p.userId,
    }));

    return {
      rules: state.rules,
      roundNumber: state.roundNumber,
      turnNumber: state.turnNumber,
      phase: state.phase,
      playerCount: state.players.length,
      currentPlayerId: currentPlayer.userId,
      direction: state.direction,
      drawPileCount: state.drawPile.length,
      discardCount: state.discardPile.length,
      topCard,
      previousDiscardCard,
      activeColor: state.activeColor,
      pendingDrawCount: state.pendingDrawCount,
      pendingDrawType: state.pendingDrawType,
      wild4Info: state.wild4Context
        ? {
            offenderId: state.wild4Context.offenderId,
            offenderName: state.wild4Context.offenderName,
            victimId: state.wild4Context.victimId,
            previousColor: state.wild4Context.previousColor,
            chosenColor: state.wild4Context.chosenColor,
            challengeable: state.wild4Context.challengeable,
            basePenalty: state.wild4Context.basePenalty,
          }
        : null,
      lastWild4Resolution: state.lastWild4Resolution,
      chromaVulnerablePlayerId: state.chromaVulnerablePlayerId,
      players: publicPlayers,
      roundHistory: state.roundHistory,
      lastRoundWinnerId: state.lastRoundWinnerId,
      winnerId: state.winnerId,
      log: state.log,
    };
  },

  getPrivateState(state: ChromaState, playerId: string): ChromaPrivateState {
    const player = state.players.find((p) => p.userId === playerId);
    if (!player) {
      return {
        playerId,
        hand: [],
        playableCardIds: [],
        drawnCard: null,
        isMyTurn: false,
        canPlayCard: false,
        canDrawCard: false,
        canAcceptPenalty: false,
        canChallengeWild4: false,
        canStackWild4: false,
        canChooseSwapTarget: false,
        canPlayDrawnCard: false,
        canPassAfterDraw: false,
        canArmChroma: false,
        chromaArmed: false,
        canCallChroma: false,
        canCatchChroma: false,
        catchablePlayerId: null,
        canStartNextRound: false,
      };
    }

    const currentPlayer = state.players[state.currentPlayerIndex]!;
    const isMyTurn =
      state.phase !== "FINISHED" &&
      state.phase !== "ROUND_END" &&
      currentPlayer.userId === playerId;

    const playableCardIds =
      isMyTurn && (state.phase === "PLAY_OR_DRAW" || state.phase === "WILD4_CHALLENGE")
        ? player.hand.filter((c) => isCardPlayableOnState(state, c)).map((c) => c.id)
        : [];

    const drawnCard =
      isMyTurn && state.phase === "DRAWN_CARD_DECISION" && state.drawnCardId
        ? (player.hand.find((c) => c.id === state.drawnCardId) ?? null)
        : null;

    const isActivePhase = state.phase !== "FINISHED" && state.phase !== "ROUND_END";
    const canCallChroma =
      isActivePhase && state.chromaVulnerablePlayerId === playerId && player.hand.length === 1;
    const canArmChroma =
      isActivePhase && isMyTurn && player.hand.length === 2 && !player.chromaArmed;
    const canCatchChroma =
      isActivePhase &&
      state.chromaVulnerablePlayerId !== null &&
      state.chromaVulnerablePlayerId !== playerId;

    return {
      playerId,
      hand: [...player.hand],
      playableCardIds,
      drawnCard,
      isMyTurn,
      canPlayCard: isMyTurn && state.phase === "PLAY_OR_DRAW" && playableCardIds.length > 0,
      canDrawCard: isMyTurn && state.phase === "PLAY_OR_DRAW" && state.pendingDrawCount === 0,
      canAcceptPenalty:
        isMyTurn &&
        (state.phase === "WILD4_CHALLENGE" ||
          (state.phase === "PLAY_OR_DRAW" && state.pendingDrawCount > 0)),
      canChallengeWild4:
        isMyTurn &&
        state.phase === "WILD4_CHALLENGE" &&
        Boolean(state.wild4Context?.challengeable),
      canStackWild4:
        isMyTurn &&
        state.phase === "WILD4_CHALLENGE" &&
        state.rules.stacking &&
        player.hand.some((c) => c.value === "wild4"),
      canChooseSwapTarget: isMyTurn && state.phase === "CHOOSE_SWAP_TARGET",
      canPlayDrawnCard: Boolean(drawnCard),
      canPassAfterDraw: isMyTurn && state.phase === "DRAWN_CARD_DECISION",
      canArmChroma,
      chromaArmed: player.chromaArmed,
      canCallChroma,
      canCatchChroma,
      catchablePlayerId: canCatchChroma ? state.chromaVulnerablePlayerId : null,
      canStartNextRound: state.phase === "ROUND_END",
    };
  },

  getDisplayState(state: ChromaState): ChromaDisplayState {
    return {
      phase: state.phase,
      mode: state.rules.mode,
      roundNumber: state.roundNumber,
      activeColor: state.activeColor,
      direction: state.direction,
      pendingDrawCount: state.pendingDrawCount,
      winnerId: state.winnerId,
    };
  },

  isGameCompleted(state: ChromaState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: ChromaState): GameResultSummary | null {
    if (state.phase !== "FINISHED" || !state.winnerId) {
      return null;
    }

    const winner = state.players.find((p) => p.userId === state.winnerId)!;
    const sorted = [...state.players].sort((a, b) => {
      if (a.userId === state.winnerId) return -1;
      if (b.userId === state.winnerId) return 1;
      if (b.score !== a.score) return b.score - a.score;
      return a.hand.length - b.hand.length;
    });

    const lastRec = state.roundHistory[state.roundHistory.length - 1];
    const headline =
      state.rules.mode === "quick"
        ? `${winner.displayName} emptied their hand first and won Chroma Flip! (+${lastRec?.pointsEarned ?? winner.score} pts)`
        : `${winner.displayName} won the ${state.rules.targetScore}-Point Match with ${winner.score} pts across ${state.roundNumber} rounds!`;

    return {
      winningTeam: winner.displayName,
      headline,
      players: sorted.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        score: p.score,
        isWinner: p.userId === state.winnerId,
        roleLabel:
          p.userId === state.winnerId
            ? state.rules.mode === "quick"
              ? "Winner · 0 cards left"
              : `Champion · ${p.roundsWon} rd${p.roundsWon === 1 ? "" : "s"} won`
            : `${p.hand.length} card${p.hand.length === 1 ? "" : "s"} left`,
      })),
    };
  },
};
