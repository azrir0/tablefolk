import { nextRandom } from "@tablefolk/game-engine";
import {
  canCardGoInColor,
  isBankableCard,
  isPropertyCard,
  isWildCard,
} from "./engine.js";
import {
  PROPERTY_COLORS,
  PROPERTY_COLOR_META,
  type GildedAction,
  type GildedCard,
  type GildedPrivateState,
  type GildedPublicPlayer,
  type GildedPublicState,
  type PropertyColor,
  type PublicPropertySet,
} from "./types.js";

function findSet(
  player: GildedPublicPlayer,
  color: PropertyColor
): PublicPropertySet | undefined {
  return player.sets.find((s) => s.color === color);
}

function wouldCompleteSet(
  player: GildedPublicPlayer,
  card: GildedCard,
  color: PropertyColor
): boolean {
  const existing = findSet(player, color);
  if (existing?.isComplete) return false;
  const meta = PROPERTY_COLOR_META[color];
  const nextCount = (existing?.cards.length ?? 0) + 1;
  const hasReal = Boolean(existing?.hasRealDeed) || card.kind === "PROPERTY";
  return hasReal && nextCount >= meta.setSize;
}

function pickBestColorForWild(
  me: GildedPublicPlayer,
  card: GildedCard,
  excludeColor?: PropertyColor
): PropertyColor | null {
  const candidates =
    card.kind === "WILD_DUAL" && card.colors
      ? card.colors
      : [...PROPERTY_COLORS];

  let bestColor: PropertyColor | null = null;
  let bestScore = -999;

  for (const color of candidates) {
    if (color === excludeColor) continue;
    const set = findSet(me, color);
    if (set?.isComplete) continue;

    const meta = PROPERTY_COLOR_META[color];
    const count = set?.cards.length ?? 0;
    const hasReal = Boolean(set?.hasRealDeed);
    let score = 0;

    if (hasReal && count + 1 >= meta.setSize) {
      // Completes a full set immediately!
      score = 100 + meta.rentLadder[meta.setSize - 1]! * 4;
    } else if (hasReal) {
      score = 45 + count * 18 - (meta.setSize - count) * 8;
    } else {
      // No real deed in this color yet — prefer small 2-card sets
      score = 10 + (4 - meta.setSize) * 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestColor = color;
    }
  }

  return bestColor ?? (candidates.find((c) => c !== excludeColor) ?? null);
}

function evaluateCardKeepPriority(
  card: GildedCard,
  me: GildedPublicPlayer
): number {
  if (card.kind === "DEAL_BREAKER") return 98;
  if (card.kind === "NO_DEAL") return 92;
  if (card.kind === "WILD_RAINBOW") return 88;
  if (card.kind === "PASS_GO") return 76;
  if (card.kind === "SLY_DEAL") return 74;
  if (card.kind === "RENT_WILD") return 72;
  if (card.kind === "DEBT_COLLECTOR") return 66;
  if (card.kind === "FORCED_DEAL") return 60;
  if (card.kind === "PROPERTY" && card.color) {
    const existing = findSet(me, card.color);
    if (existing?.isComplete) return 22;
    if (wouldCompleteSet(me, card, card.color)) return 95;
    return 55 + (existing?.cards.length ?? 0) * 14;
  }
  if (card.kind === "WILD_DUAL") return 70;
  if (card.kind === "BOUTIQUE" || card.kind === "GRAND_VILLA") {
    return me.completeSetCount > 0 ? 64 : 30;
  }
  if (card.kind === "BIRTHDAY") return 54;
  if (card.kind === "RENT_DUAL" && card.colors) {
    const ownsMatch = card.colors.some((c) => (findSet(me, c)?.cards.length ?? 0) > 0);
    return ownsMatch ? 58 : 20;
  }
  if (card.kind === "DOUBLE_RENT") return 42;
  // Cash: keep larger bills
  return 15 + card.value * 4;
}

/**
 * Smart non-cheating Practice Bot for Gilded Deeds.
 * Strictly reads ONLY `publicState` + the bot's own `privateState`!
 */
export function pickGildedBotAction(
  publicState: GildedPublicState,
  privateState: GildedPrivateState,
  playerId: string,
  rngSeed: number
): GildedAction | null {
  if (publicState.phase === "FINISHED") return null;

  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };

  const me = publicState.players.find((p) => p.userId === playerId);
  if (!me) return null;

  // 1. Reaction Window (AWAITING_REACTION)
  if (publicState.phase === "AWAITING_REACTION" && privateState.isMyReaction) {
    const pa = publicState.pendingAction;
    if (!pa) return null;

    const noDealId = privateState.myNoDealCardIds[0];
    if (!noDealId) {
      return { type: "RESPOND_REACTION", decision: "accept" };
    }

    const isBeingHit = pa.counterChain.length % 2 === 0;
    if (isBeingHit) {
      if (pa.kind === "DEAL_BREAKER") {
        return { type: "RESPOND_REACTION", decision: "counter", cardId: noDealId };
      }
      if (pa.kind === "SLY_DEAL" || pa.kind === "FORCED_DEAL") {
        const set = pa.targetPropertyColor ? findSet(me, pa.targetPropertyColor) : undefined;
        const meta = pa.targetPropertyColor
          ? PROPERTY_COLOR_META[pa.targetPropertyColor]
          : undefined;
        const highValue =
          (set && meta && set.cards.length >= meta.setSize - 1) ||
          pa.targetPropertyColor === "dark_blue" ||
          pa.targetPropertyColor === "green";
        if (highValue || rand() < 0.45) {
          return { type: "RESPOND_REACTION", decision: "counter", cardId: noDealId };
        }
      }
      if (pa.kind === "RENT" || pa.kind === "DEBT_COLLECTOR" || pa.kind === "BIRTHDAY") {
        const wouldHurtSets = pa.amountOwed > me.bankTotal && me.totalPropertyCount > 0;
        if (pa.amountOwed >= 6 || (pa.amountOwed >= 4 && wouldHurtSets)) {
          return { type: "RESPOND_REACTION", decision: "counter", cardId: noDealId };
        }
      }
      return { type: "RESPOND_REACTION", decision: "accept" };
    } else {
      // Target played No Deal! against my action — counter back for high-stakes plays!
      const sourceIsMe = pa.sourcePlayerId === playerId;
      if (
        sourceIsMe &&
        (pa.kind === "DEAL_BREAKER" || pa.amountOwed >= 6 || pa.kind === "SLY_DEAL")
      ) {
        return { type: "RESPOND_REACTION", decision: "counter", cardId: noDealId };
      }
      return { type: "RESPOND_REACTION", decision: "accept" };
    }
  }

  // 2. Payment Settlement (AWAITING_PAYMENT)
  if (publicState.phase === "AWAITING_PAYMENT" && privateState.isMyPayment) {
    const sug = privateState.suggestedPayment;
    if (!sug) return null;
    return {
      type: "PAY_DEBT",
      bankCardIds: sug.bankCardIds,
      tableCardIds: sug.tableCardIds,
    };
  }

  // 3. Discard Excess down to 7 (DISCARD_EXCESS)
  if (publicState.phase === "DISCARD_EXCESS" && privateState.mustDiscardCount > 0) {
    const ranked = [...privateState.hand].sort(
      (a, b) => evaluateCardKeepPriority(a, me) - evaluateCardKeepPriority(b, me)
    );
    return {
      type: "DISCARD_CARDS",
      cardIds: ranked.slice(0, privateState.mustDiscardCount).map((c) => c.id),
    };
  }

  // 4. Main Turn (PLAY_CARDS)
  if (publicState.phase !== "PLAY_CARDS" || publicState.activePlayerId !== playerId) {
    return null;
  }

  // 4a. Free Wild Rearranging: check if moving a wild immediately completes a new set!
  for (const set of me.sets) {
    for (const card of set.cards) {
      if (!isWildCard(card)) continue;
      // Don't break an existing complete set
      const afterCount = set.cards.length - 1;
      const wouldBreakComplete =
        set.isComplete && afterCount < PROPERTY_COLOR_META[set.color].setSize;
      if (wouldBreakComplete) continue;

      const candidates =
        card.kind === "WILD_DUAL" && card.colors ? card.colors : [...PROPERTY_COLORS];
      for (const toColor of candidates) {
        if (toColor === set.color) continue;
        if (wouldCompleteSet(me, card, toColor)) {
          return {
            type: "MOVE_WILD",
            cardId: card.id,
            fromColor: set.color,
            toColor,
          };
        }
      }
    }
  }

  if (publicState.playsRemaining <= 0) {
    return { type: "END_TURN" };
  }

  const opponents = publicState.players.filter((p) => p.userId !== playerId);
  const hand = privateState.hand;
  const doubleRentCards = hand.filter((c) => c.kind === "DOUBLE_RENT");

  // 4b. Winning Deal Breaker or high-impact Deal Breaker (when unlocked on Round 2+)
  if (publicState.dealBreakerUnlocked) {
    const dbCard = hand.find((c) => c.kind === "DEAL_BREAKER");
    if (dbCard) {
      let bestTarget: { opp: GildedPublicPlayer; set: PublicPropertySet; score: number } | null =
        null;
      for (const opp of opponents) {
        for (const set of opp.sets) {
          if (!set.isComplete) continue;
          const mySet = findSet(me, set.color);
          let score = set.currentRent * 3 + opp.completeSetCount * 35;
          if (!mySet?.isComplete) score += 60; // Counts toward my 3-set victory!
          if (!bestTarget || score > bestTarget.score) {
            bestTarget = { opp, set, score };
          }
        }
      }
      if (bestTarget) {
        return {
          type: "PLAY_DEAL_BREAKER",
          cardId: dbCard.id,
          targetPlayerId: bestTarget.opp.userId,
          targetSetColor: bestTarget.set.color,
        };
      }
    }
  }

  // 4c. Property / Wild card that immediately completes a new set!
  for (const card of hand) {
    if (!isPropertyCard(card)) continue;
    const colors: PropertyColor[] =
      card.kind === "PROPERTY" && card.color
        ? [card.color]
        : card.kind === "WILD_DUAL" && card.colors
          ? card.colors
          : [...PROPERTY_COLORS];

    for (const color of colors) {
      if (wouldCompleteSet(me, card, color)) {
        return { type: "PLAY_PROPERTY", cardId: card.id, color };
      }
    }
  }

  // 4d. Pass Go for card advantage when hand isn't bloated
  const passGo = hand.find((c) => c.kind === "PASS_GO");
  if (passGo && hand.length <= 6) {
    return { type: "PLAY_PASS_GO", cardId: passGo.id };
  }

  // 4e. Sly Deal — steal a deed that completes or advances our best set (or disrupts rival)
  const slyDeal = hand.find((c) => c.kind === "SLY_DEAL");
  if (slyDeal) {
    let bestSteal: {
      targetPlayerId: string;
      cardId: string;
      color: PropertyColor;
      score: number;
    } | null = null;
    for (const opp of opponents) {
      for (const set of opp.sets) {
        if (set.isComplete) continue;
        for (const c of set.cards) {
          let score = c.value * 4 + set.cards.length * 10;
          if (wouldCompleteSet(me, c, set.color)) score += 90;
          else if ((findSet(me, set.color)?.cards.length ?? 0) > 0) score += 35;
          if (c.kind === "WILD_RAINBOW") score += 45;
          if (!bestSteal || score > bestSteal.score) {
            bestSteal = {
              targetPlayerId: opp.userId,
              cardId: c.id,
              color: set.color,
              score,
            };
          }
        }
      }
    }
    if (bestSteal) {
      return {
        type: "PLAY_SLY_DEAL",
        cardId: slyDeal.id,
        targetPlayerId: bestSteal.targetPlayerId,
        targetPropertyCardId: bestSteal.cardId,
        targetColor: bestSteal.color,
      };
    }
  }

  // 4f. Forced Deal — swap one of our loose deeds for one that completes/advances a set
  const forcedDeal = hand.find((c) => c.kind === "FORCED_DEAL");
  if (forcedDeal) {
    const myLoose = me.sets
      .filter((s) => !s.isComplete && s.cards.length === 1)
      .flatMap((s) => s.cards.map((c) => ({ card: c, color: s.color })))
      .filter((x) => x.card.kind !== "WILD_RAINBOW")
      .sort((a, b) => a.card.value - b.card.value);

    if (myLoose.length > 0) {
      const offer = myLoose[0]!;
      let bestSwap: {
        targetPlayerId: string;
        targetCardId: string;
        targetColor: PropertyColor;
        score: number;
      } | null = null;

      for (const opp of opponents) {
        for (const set of opp.sets) {
          if (set.isComplete) continue;
          for (const tc of set.cards) {
            if (tc.color === offer.color) continue;
            let score = 0;
            if (wouldCompleteSet(me, tc, set.color)) score = 95;
            else if ((findSet(me, set.color)?.cards.length ?? 0) > 0) score = 45;
            else if (tc.kind === "WILD_RAINBOW") score = 55;
            if (score > 0 && (!bestSwap || score > bestSwap.score)) {
              bestSwap = {
                targetPlayerId: opp.userId,
                targetCardId: tc.id,
                targetColor: set.color,
                score,
              };
            }
          }
        }
      }

      if (bestSwap) {
        return {
          type: "PLAY_FORCED_DEAL",
          cardId: forcedDeal.id,
          myPropertyCardId: offer.card.id,
          myColor: offer.color,
          targetPlayerId: bestSwap.targetPlayerId,
          targetPropertyCardId: bestSwap.targetCardId,
          targetColor: bestSwap.targetColor,
        };
      }
    }
  }

  // 4g. Build Boutique or Grand Villa onto an eligible complete set
  for (const card of hand) {
    if (card.kind === "BOUTIQUE") {
      const targetSet = me.sets.find((s) => s.isComplete && !s.boutiqueCard);
      if (targetSet) {
        return { type: "PLAY_BUILDING", cardId: card.id, color: targetSet.color };
      }
    }
    if (card.kind === "GRAND_VILLA") {
      const targetSet = me.sets.find((s) => s.isComplete && s.boutiqueCard && !s.villaCard);
      if (targetSet) {
        return { type: "PLAY_BUILDING", cardId: card.id, color: targetSet.color };
      }
    }
  }

  // 4h. Place real Property Deeds & Wilds onto estate
  const propCandidates = hand
    .filter(isPropertyCard)
    .sort((a, b) => {
      // Real deeds first (helps Rainbow Wild balance rule!), then higher value
      if (a.kind === "PROPERTY" && b.kind !== "PROPERTY") return -1;
      if (b.kind === "PROPERTY" && a.kind !== "PROPERTY") return 1;
      return b.value - a.value;
    });

  for (const card of propCandidates) {
    if (card.kind === "PROPERTY" && card.color) {
      const existing = findSet(me, card.color);
      // Avoid cluttering an already complete set unless hand is full
      if (!existing?.isComplete || hand.length > 6) {
        return { type: "PLAY_PROPERTY", cardId: card.id, color: card.color };
      }
    } else if (isWildCard(card)) {
      const bestColor = pickBestColorForWild(me, card);
      if (bestColor && canCardGoInColor(card, bestColor)) {
        return { type: "PLAY_PROPERTY", cardId: card.id, color: bestColor };
      }
    }
  }

  // 4i. Charge Rent (paired with Double The Rent when profitable!)
  const richOpponents = [...opponents]
    .filter((o) => o.totalAssetValue > 0)
    .sort((a, b) => b.totalAssetValue - a.totalAssetValue);

  if (richOpponents.length > 0) {
    let bestRentAction: { action: GildedAction; yieldScore: number } | null = null;

    for (const card of hand) {
      if (card.kind === "RENT_DUAL" && card.colors) {
        for (const c of card.colors) {
          const set = findSet(me, c);
          if (!set || set.cards.length === 0) continue;
          const useDouble =
            doubleRentCards.length > 0 &&
            publicState.playsRemaining >= 2 &&
            set.currentRent >= 3;
          const mult = useDouble ? 2 : 1;
          const expected = richOpponents.reduce(
            (sum, o) => sum + Math.min(o.totalAssetValue, set.currentRent * mult),
            0
          );
          if (expected >= 2 && (!bestRentAction || expected > bestRentAction.yieldScore)) {
            bestRentAction = {
              action: {
                type: "PLAY_RENT",
                cardId: card.id,
                color: c,
                doubleCardIds: useDouble ? [doubleRentCards[0]!.id] : undefined,
              },
              yieldScore: expected,
            };
          }
        }
      } else if (card.kind === "RENT_WILD" && me.sets.length > 0) {
        const bestSet = [...me.sets].sort((a, b) => b.currentRent - a.currentRent)[0]!;
        const target = richOpponents[0]!;
        const useDouble =
          doubleRentCards.length > 0 &&
          publicState.playsRemaining >= 2 &&
          bestSet.currentRent >= 3;
        const mult = useDouble ? 2 : 1;
        const expected = Math.min(target.totalAssetValue, bestSet.currentRent * mult);
        if (expected >= 3 && (!bestRentAction || expected > bestRentAction.yieldScore)) {
          bestRentAction = {
            action: {
              type: "PLAY_RENT",
              cardId: card.id,
              color: bestSet.color,
              targetPlayerId: target.userId,
              doubleCardIds: useDouble ? [doubleRentCards[0]!.id] : undefined,
            },
            yieldScore: expected,
          };
        }
      }
    }

    if (bestRentAction) {
      return bestRentAction.action;
    }

    // Debt Collector ($5M from wealthiest rival)
    const debtCard = hand.find((c) => c.kind === "DEBT_COLLECTOR");
    if (debtCard && richOpponents[0]!.totalAssetValue >= 3) {
      return {
        type: "PLAY_DEBT_COLLECTOR",
        cardId: debtCard.id,
        targetPlayerId: richOpponents[0]!.userId,
      };
    }

    // Gala Birthday ($2M from all rivals)
    const bdayCard = hand.find((c) => c.kind === "BIRTHDAY");
    if (bdayCard) {
      return { type: "PLAY_BIRTHDAY", cardId: bdayCard.id };
    }
  }

  // 4j. Bank Cash cards (highest value first to build strong defense!)
  const cashCards = hand
    .filter((c) => c.kind === "CASH")
    .sort((a, b) => b.value - a.value);
  if (cashCards.length > 0) {
    return { type: "BANK_CARD", cardId: cashCards[0]!.id };
  }

  // 4k. Bank low-utility action cards if bank is thin or hand > 6 (keep No Deal! & Deal Breaker)
  const noDealCount = hand.filter((c) => c.kind === "NO_DEAL").length;
  const bankableActions = hand
    .filter((c) => {
      if (!isBankableCard(c)) return false;
      if (c.kind === "DEAL_BREAKER") return false;
      if (c.kind === "NO_DEAL" && noDealCount <= 1 && hand.length <= 7) return false;
      return true;
    })
    .sort((a, b) => evaluateCardKeepPriority(a, me) - evaluateCardKeepPriority(b, me));

  if (bankableActions.length > 0 && (me.bankTotal < 5 || hand.length > 6 || rand() < 0.35)) {
    return { type: "BANK_CARD", cardId: bankableActions[0]!.id };
  }

  return { type: "END_TURN" };
}
