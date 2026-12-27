import { nextRandom } from "@tablefolk/game-engine";
import { getCardPointValue } from "./engine.js";
import {
  CHROMA_COLORS,
  type ChromaAction,
  type ChromaCard,
  type ChromaColor,
  type ChromaPrivateState,
  type ChromaPublicState,
} from "./types.js";

function pickBestColorForHand(
  hand: readonly ChromaCard[],
  excludeCardId: string | null,
  rand: () => number
): ChromaColor {
  const counts: Record<ChromaColor, number> = {
    crimson: 0,
    cobalt: 0,
    emerald: 0,
    amber: 0,
  };

  for (const c of hand) {
    if (c.id === excludeCardId) continue;
    if (c.color !== "wild") {
      counts[c.color] += 1;
    }
  }

  let bestColor: ChromaColor = CHROMA_COLORS[Math.floor(rand() * CHROMA_COLORS.length)]!;
  let bestScore = -1;
  for (const color of CHROMA_COLORS) {
    const score = counts[color] + rand() * 0.2;
    if (score > bestScore) {
      bestScore = score;
      bestColor = color;
    }
  }
  return bestColor;
}

function getNextPlayerPublic(publicState: ChromaPublicState, playerId: string) {
  const idx = publicState.players.findIndex((p) => p.userId === playerId);
  if (idx < 0) return null;
  const n = publicState.players.length;
  const nextIdx = (idx + publicState.direction + n * 4) % n;
  return publicState.players[nextIdx] ?? null;
}

function getPrevPlayerPublic(publicState: ChromaPublicState, playerId: string) {
  const idx = publicState.players.findIndex((p) => p.userId === playerId);
  if (idx < 0) return null;
  const n = publicState.players.length;
  const prevIdx = (idx - publicState.direction + n * 4) % n;
  return publicState.players[prevIdx] ?? null;
}

/**
 * Non-cheating Practice Bot for Chroma Flip.
 * Strictly reads ONLY `publicState` + the bot's own `privateState`.
 * - Tracks dominant color preference
 * - Defends aggressively when next player is low on cards
 * - Stacks +2 and +4 when threatened
 * - Evaluates Wild +4 bluff odds from offender's hand size
 * - Calls CHROMA! most of the time (with slight human-like forgetfulness so rivals can CATCH!)
 */
export function pickChromaBotAction(
  publicState: ChromaPublicState,
  privateState: ChromaPrivateState,
  playerId: string,
  rngSeed: number,
  options?: { allowAutoStartNextRound?: boolean }
): ChromaAction | null {
  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };

  if (publicState.phase === "FINISHED") return null;

  // 1. Protect self if vulnerable at 1 card (occasionally slow so humans get a real Catch window!)
  if (privateState.canCallChroma) {
    if (rand() < 0.72) {
      return { type: "CALL_CHROMA" };
    }
  }

  // 2. Opportunistically catch a rival who forgot CHROMA!
  if (privateState.canCatchChroma && !privateState.isMyTurn) {
    if (rand() < 0.78) {
      return { type: "CATCH_CHROMA" };
    }
    return null;
  }
  if (privateState.canCatchChroma && privateState.isMyTurn && rand() < 0.85) {
    return { type: "CATCH_CHROMA" };
  }

  // 3. Round transition (only if explicitly enabled — e.g. automated bot simulations)
  if (publicState.phase === "ROUND_END") {
    return options?.allowAutoStartNextRound ? { type: "START_NEXT_ROUND" } : null;
  }

  if (!privateState.isMyTurn) return null;

  // 4. 7-0 Chaos: Choose swap target -> pick rival with fewest cards!
  if (publicState.phase === "CHOOSE_SWAP_TARGET" && privateState.canChooseSwapTarget) {
    const rivals = publicState.players.filter((p) => p.userId !== playerId);
    if (rivals.length === 0) return null;
    const sorted = [...rivals].sort((a, b) => {
      if (a.cardCount !== b.cardCount) return a.cardCount - b.cardCount;
      return b.score - a.score;
    });
    return { type: "CHOOSE_SWAP_TARGET", targetPlayerId: sorted[0]!.userId };
  }

  // 5. Wild +4 Challenge / Stack decision
  if (publicState.phase === "WILD4_CHALLENGE") {
    // If stacking is allowed and bot holds Wild +4, always deflect!
    if (privateState.canStackWild4) {
      const wild4 = privateState.hand.find((c) => c.value === "wild4");
      if (wild4) {
        const callChroma = privateState.hand.length === 2 ? rand() < 0.84 : undefined;
        return {
          type: "PLAY_CARD",
          cardId: wild4.id,
          chosenColor: pickBestColorForHand(privateState.hand, wild4.id, rand),
          callChroma,
        };
      }
    }

    // Evaluate Wild +4 bluff odds based on offender's remaining card count
    if (privateState.canChallengeWild4 && publicState.wild4Info) {
      const offender = publicState.players.find(
        (p) => p.userId === publicState.wild4Info?.offenderId
      );
      const offenderCards = offender?.cardCount ?? 3;
      const challengeProb =
        offenderCards >= 6 ? 0.62 : offenderCards >= 4 ? 0.44 : offenderCards >= 2 ? 0.28 : 0.12;
      if (rand() < challengeProb) {
        return { type: "CHALLENGE_WILD4" };
      }
    }

    return { type: "ACCEPT_PENALTY" };
  }

  // 6. Smart Draw decision (immediately playable drawn card)
  if (publicState.phase === "DRAWN_CARD_DECISION" && privateState.drawnCard) {
    const drawn = privateState.drawnCard;
    const minRivalCards = Math.min(
      ...publicState.players.filter((p) => p.userId !== playerId).map((p) => p.cardCount)
    );

    // In 7-0 Chaos, don't force-play a drawn 7 if bot has fewer cards than everyone else (unless winning!)
    if (
      publicState.rules.sevenZero &&
      drawn.value === "7" &&
      privateState.hand.length > 1 &&
      privateState.hand.length - 1 < minRivalCards
    ) {
      return { type: "PASS_AFTER_DRAW" };
    }

    const chosenColor =
      drawn.color === "wild"
        ? pickBestColorForHand(privateState.hand, drawn.id, rand)
        : undefined;
    const callChroma = privateState.hand.length === 2 ? rand() < 0.84 : undefined;
    return { type: "PLAY_DRAWN_CARD", chosenColor, callChroma };
  }

  // 7. Standard PLAY_OR_DRAW phase
  if (publicState.phase === "PLAY_OR_DRAW") {
    // Facing a stacked +2 penalty
    if (publicState.pendingDrawCount > 0) {
      const stackCard = privateState.hand.find((c) =>
        privateState.playableCardIds.includes(c.id)
      );
      if (stackCard) {
        const callChroma = privateState.hand.length === 2 ? rand() < 0.84 : undefined;
        return {
          type: "PLAY_CARD",
          cardId: stackCard.id,
          chosenColor:
            stackCard.color === "wild"
              ? pickBestColorForHand(privateState.hand, stackCard.id, rand)
              : undefined,
          callChroma,
        };
      }
      return { type: "ACCEPT_PENALTY" };
    }

    // Pick best playable card from hand
    const playable = privateState.hand.filter((c) =>
      privateState.playableCardIds.includes(c.id)
    );
    if (playable.length === 0) {
      return { type: "DRAW_CARD" };
    }

    const nextPlayer = getNextPlayerPublic(publicState, playerId);
    const prevPlayer = getPrevPlayerPublic(publicState, playerId);
    const nextThreat = (nextPlayer?.cardCount ?? 7) <= 2;
    const rivals = publicState.players.filter((p) => p.userId !== playerId);
    const minRivalCards = Math.min(...rivals.map((p) => p.cardCount));
    const myCountAfterPlay = privateState.hand.length - 1;

    // Color frequency counts to preserve dominant color
    const colorCounts: Record<ChromaColor, number> = {
      crimson: 0,
      cobalt: 0,
      emerald: 0,
      amber: 0,
    };
    for (const c of privateState.hand) {
      if (c.color !== "wild") colorCounts[c.color] += 1;
    }

    const scored = playable.map((card) => {
      let score = getCardPointValue(card) * 0.4 + rand() * 2;

      // Save Wilds for when needed (unless winning or stopping an imminent rival win!)
      if (card.value === "wild") {
        score -= myCountAfterPlay === 0 ? -100 : 28;
      } else if (card.value === "wild4") {
        score -= myCountAfterPlay === 0 ? -100 : nextThreat ? 4 : 38;
      }

      // Bonus for staying in our strongest color
      if (card.color !== "wild") {
        score += colorCounts[card.color] * 3.5;
      }

      // Offensive action cards shine when the next player is close to winning
      if (nextThreat) {
        if (card.value === "draw2") score += 32;
        if (card.value === "skip") score += 26;
        if (card.value === "reverse" && publicState.playerCount === 2) score += 28;
        if (card.value === "wild4") score += 24;
      }

      // 7-0 Chaos tactical awareness
      if (publicState.rules.sevenZero && myCountAfterPlay > 0) {
        if (card.value === "7") {
          if (minRivalCards <= myCountAfterPlay - 2) {
            score += 40; // Great swap!
          } else if (minRivalCards > myCountAfterPlay) {
            score -= 35; // Don't give away a tiny hand!
          }
        } else if (card.value === "0") {
          const incomingCount = prevPlayer?.cardCount ?? myCountAfterPlay;
          if (incomingCount <= myCountAfterPlay - 2) {
            score += 34;
          } else if (incomingCount > myCountAfterPlay + 1) {
            score -= 32;
          }
        }
      }

      return { card, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored[0]!.card;
    const chosenColor =
      chosen.color === "wild"
        ? pickBestColorForHand(privateState.hand, chosen.id, rand)
        : undefined;
    // Call CHROMA! ~84% of the time when playing down to 1 card so bots are sharp yet occasionally catchable!
    const callChroma = privateState.hand.length === 2 ? rand() < 0.84 : undefined;

    return {
      type: "PLAY_CARD",
      cardId: chosen.id,
      chosenColor,
      callChroma,
    };
  }

  return null;
}
