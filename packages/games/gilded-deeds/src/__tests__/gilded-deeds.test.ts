import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  GildedDeedsModule,
  PROPERTY_COLORS,
  buildGildedDeck,
  computeSetRent,
  countCompleteSets,
  isSetComplete,
  pickGildedBotAction,
  selectMinimumPayment,
  type GildedCard,
  type GildedState,
} from "../index.js";

function makePlayers(count: number): GamePlayerSeed[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `p${idx + 1}`,
    displayName: `Mogul ${idx + 1}`,
    seatIndex: idx,
  }));
}

function countAllCardsInState(state: GildedState): number {
  let total = state.drawPile.length + state.discardPile.length;
  for (const p of state.players) {
    total += p.hand.length + p.bank.length;
    for (const color of PROPERTY_COLORS) {
      const pile = p.sets[color];
      if (!pile) continue;
      total += pile.cards.length;
      if (pile.boutiqueCard) total += 1;
      if (pile.villaCard) total += 1;
    }
  }
  return total;
}

function card(partial: Partial<GildedCard> & Pick<GildedCard, "id" | "kind" | "name" | "value">): GildedCard {
  return {
    description: partial.description ?? partial.name,
    ...partial,
  };
}

describe("GildedDeedsModule", () => {
  it("builds a canonical 106-card deck with unique IDs and expected card counts", () => {
    const deck = buildGildedDeck();
    expect(deck).toHaveLength(106);
    expect(new Set(deck.map((c) => c.id)).size).toBe(106);
    expect(deck.filter((c) => c.kind === "CASH")).toHaveLength(20);
    expect(deck.filter((c) => c.kind === "PROPERTY")).toHaveLength(28);
    expect(deck.filter((c) => c.kind === "WILD_DUAL")).toHaveLength(9);
    expect(deck.filter((c) => c.kind === "WILD_RAINBOW")).toHaveLength(2);
    expect(deck.filter((c) => c.kind === "PASS_GO")).toHaveLength(10);
    expect(deck.filter((c) => c.kind === "NO_DEAL")).toHaveLength(3);
    expect(deck.filter((c) => c.kind === "DEAL_BREAKER")).toHaveLength(2);
    expect(deck.filter((c) => c.kind === "RENT_DUAL")).toHaveLength(10);
    expect(deck.filter((c) => c.kind === "RENT_WILD")).toHaveLength(3);
    expect(deck.filter((c) => c.kind === "DOUBLE_RENT")).toHaveLength(2);
  });

  it("handles opening deal, normal Draw-2, Empty-Hand Draw-5, and 7-card discard limit", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 1001);
    expect(countAllCardsInState(state)).toBe(106);
    // Player 1 gets 5 dealt + 2 opening draw = 7; Player 2 gets 5 dealt
    expect(state.players[0]!.hand).toHaveLength(7);
    expect(state.players[1]!.hand).toHaveLength(5);
    expect(state.playsRemaining).toBe(3);

    // End P1's turn with 7 cards -> no discard needed, P2 draws 2 -> P2 has 7
    state = GildedDeedsModule.applyAction(state, "p1", { type: "END_TURN" }).state;
    expect(state.activePlayerIndex).toBe(1);
    expect(state.players[1]!.hand).toHaveLength(7);
    expect(state.lastDrawCount).toBe(2);

    // Move P1's hand to discard so P1's next turn triggers the Empty-Hand Draw-5 rule!
    state.discardPile.push(...state.players[0]!.hand);
    state.players[0]!.hand = [];
    // Also give P2 an 8th card so P2 must discard 1 down to 7!
    state.players[1]!.hand.push(state.drawPile.shift()!);
    expect(state.players[1]!.hand).toHaveLength(8);

    state = GildedDeedsModule.applyAction(state, "p2", { type: "END_TURN" }).state;
    expect(state.phase).toBe("DISCARD_EXCESS");
    expect(GildedDeedsModule.getPrivateState(state, "p2").mustDiscardCount).toBe(1);

    const dropId = state.players[1]!.hand[0]!.id;
    const afterDiscard = GildedDeedsModule.applyAction(state, "p2", {
      type: "DISCARD_CARDS",
      cardIds: [dropId],
    });
    state = afterDiscard.state;

    expect(state.phase).toBe("PLAY_CARDS");
    expect(state.activePlayerIndex).toBe(0);
    expect(state.roundNumber).toBe(2);
    expect(state.players[1]!.hand).toHaveLength(7);
    // Empty hand drew 5!
    expect(state.players[0]!.hand).toHaveLength(5);
    expect(state.lastDrawCount).toBe(5);
    expect(
      afterDiscard.events.some(
        (e) => e.type === "CARDS_DRAWN" && e.playerId === "p1" && e.count === 5 && e.emptyHandBonus
      )
    ).toBe(true);
    expect(countAllCardsInState(state)).toBe(106);
  });

  it("enforces the 3-play limit, banking rules, Rainbow Wild set balance, and free MOVE_WILD", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 2002);
    const p1 = state.players[0]!;
    p1.hand = [
      card({ id: "cash1", kind: "CASH", name: "$2M", value: 2 }),
      card({ id: "rw1", kind: "WILD_RAINBOW", name: "Rainbow 1", value: 0 }),
      card({ id: "rw2", kind: "WILD_RAINBOW", name: "Rainbow 2", value: 0 }),
      card({ id: "br1", kind: "PROPERTY", name: "Cobble Lane", color: "brown", value: 1 }),
      card({ id: "act1", kind: "PASS_GO", name: "Pass Go", value: 1 }),
    ];

    // Properties & Rainbow Wilds cannot be banked
    expect(
      GildedDeedsModule.validateAction(state, "p1", { type: "BANK_CARD", cardId: "br1" }).valid
    ).toBe(false);
    expect(
      GildedDeedsModule.validateAction(state, "p1", { type: "BANK_CARD", cardId: "rw1" }).valid
    ).toBe(false);

    // Play 1: Bank cash
    state = GildedDeedsModule.applyAction(state, "p1", { type: "BANK_CARD", cardId: "cash1" }).state;
    expect(state.playsRemaining).toBe(2);

    // Play 2 & 3: Place 2 Rainbow Wilds into Brown -> NOT COMPLETE (requires >= 1 real colored deed!)
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_PROPERTY",
      cardId: "rw1",
      color: "brown",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_PROPERTY",
      cardId: "rw2",
      color: "brown",
    }).state;
    expect(state.playsRemaining).toBe(0);
    expect(isSetComplete(state.players[0]!.sets.brown)).toBe(false);
    expect(countCompleteSets(state.players[0]!)).toBe(0);

    // 4th card play rejected!
    const fourthPlay = GildedDeedsModule.validateAction(state, "p1", {
      type: "PLAY_PROPERTY",
      cardId: "br1",
      color: "brown",
    });
    expect(fourthPlay.valid).toBe(false);
    if (!fourthPlay.valid) expect(fourthPlay.code).toBe("NO_PLAYS_LEFT");

    // FREE MOVE_WILD works even at 0 plays remaining!
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "MOVE_WILD",
      cardId: "rw2",
      fromColor: "brown",
      toColor: "dark_blue",
    }).state;
    expect(state.playsRemaining).toBe(0);
    expect(state.players[0]!.sets.brown?.cards).toHaveLength(1);
    expect(state.players[0]!.sets.dark_blue?.cards).toHaveLength(1);

    // Next turn for P1: place real Brown deed -> Brown (1 real + 1 Rainbow Wild) is now COMPLETE!
    state = GildedDeedsModule.applyAction(state, "p1", { type: "END_TURN" }).state;
    state = GildedDeedsModule.applyAction(state, "p2", { type: "END_TURN" }).state;
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_PROPERTY",
      cardId: "br1",
      color: "brown",
    }).state;
    expect(isSetComplete(state.players[0]!.sets.brown)).toBe(true);
    expect(countCompleteSets(state.players[0]!)).toBe(1);
  });

  it("supports Boutique, Grand Villa, Rent + Double The Rent, No Deal! counter chains, and exact payment settlement", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 3003);
    // Give P1 a complete Dark Blue set ($8M base rent) + Boutique + Grand Villa + Wild Rent + Double Rent + No Deal!
    state.players[0]!.sets.dark_blue = {
      color: "dark_blue",
      cards: [
        card({ id: "db1", kind: "PROPERTY", name: "Sapphire Heights", color: "dark_blue", value: 4 }),
        card({ id: "db2", kind: "PROPERTY", name: "Grand Observatory", color: "dark_blue", value: 4 }),
      ],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[0]!.hand = [
      card({ id: "bout1", kind: "BOUTIQUE", name: "Boutique", value: 3 }),
      card({ id: "vil1", kind: "GRAND_VILLA", name: "Grand Villa", value: 4 }),
      card({ id: "rwild", kind: "RENT_WILD", name: "Wild Rent", value: 3 }),
      card({ id: "dbl1", kind: "DOUBLE_RENT", name: "Double The Rent", value: 1 }),
      card({ id: "nd_p1", kind: "NO_DEAL", name: "No Deal!", value: 4 }),
    ];

    // Give P2 a No Deal!, Bank cards ($1M, $2M, $5M, $10M), a $2M property, and a $0 Rainbow Wild
    state.players[1]!.hand = [
      card({ id: "nd_p2", kind: "NO_DEAL", name: "No Deal!", value: 4 }),
    ];
    state.players[1]!.bank = [
      card({ id: "b1", kind: "CASH", name: "$1M", value: 1 }),
      card({ id: "b2", kind: "CASH", name: "$2M", value: 2 }),
      card({ id: "b5", kind: "CASH", name: "$5M", value: 5 }),
      card({ id: "b10", kind: "CASH", name: "$10M", value: 10 }),
    ];
    state.players[1]!.sets.pink = {
      color: "pink",
      cards: [
        card({ id: "pk1", kind: "PROPERTY", name: "Rose Conservatory", color: "pink", value: 2 }),
        card({ id: "rw_p2", kind: "WILD_RAINBOW", name: "Rainbow Wild", value: 0 }),
      ],
      boutiqueCard: null,
      villaCard: null,
    };

    // Grand Villa cannot be placed before Boutique
    expect(
      GildedDeedsModule.validateAction(state, "p1", {
        type: "PLAY_BUILDING",
        cardId: "vil1",
        color: "dark_blue",
      }).valid
    ).toBe(false);

    // Place Boutique (+$3M -> $11M) and Grand Villa (+$4M -> $15M)
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_BUILDING",
      cardId: "bout1",
      color: "dark_blue",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_BUILDING",
      cardId: "vil1",
      color: "dark_blue",
    }).state;
    expect(computeSetRent(state.players[0]!.sets.dark_blue)).toBe(15);

    // Refresh plays on next P1 turn so P1 can play Wild Rent + Double Rent (2 plays!)
    state.playsRemaining = 3;
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_RENT",
      cardId: "rwild",
      color: "dark_blue",
      targetPlayerId: "p2",
      doubleCardIds: ["dbl1"],
    }).state;
    expect(state.playsRemaining).toBe(1); // 3 - 2 = 1
    expect(state.phase).toBe("AWAITING_REACTION");
    expect(state.pendingAction?.amountOwed).toBe(30); // 15 * 2 = $30M!
    expect(state.pendingAction?.responderId).toBe("p2");

    // P2 plays No Deal! -> chain length 1 (blocked!), responder flips to P1
    state = GildedDeedsModule.applyAction(state, "p2", {
      type: "RESPOND_REACTION",
      decision: "counter",
      cardId: "nd_p2",
    }).state;
    expect(state.phase).toBe("AWAITING_REACTION");
    expect(state.pendingAction?.counterChain).toHaveLength(1);
    expect(state.pendingAction?.responderId).toBe("p1");

    // P1 counters back with No Deal! -> chain length 2 (back ON!), responder flips to P2
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "RESPOND_REACTION",
      decision: "counter",
      cardId: "nd_p1",
    }).state;
    expect(state.phase).toBe("AWAITING_REACTION");
    expect(state.pendingAction?.counterChain).toHaveLength(2);
    expect(state.pendingAction?.responderId).toBe("p2");

    // P2 accepts -> enters AWAITING_PAYMENT ($30M owed, P2 holds $20M payable + $0 Rainbow Wild)
    state = GildedDeedsModule.applyAction(state, "p2", {
      type: "RESPOND_REACTION",
      decision: "accept",
    }).state;
    expect(state.phase).toBe("AWAITING_PAYMENT");

    // Attempting to include $0 Rainbow Wild is rejected
    expect(
      GildedDeedsModule.validateAction(state, "p2", {
        type: "PAY_DEBT",
        bankCardIds: ["b1", "b2", "b5", "b10"],
        tableCardIds: ["pk1", "rw_p2"],
      }).valid
    ).toBe(false);

    // Auto-select minimum picks ALL payable assets ($1M+$2M+$5M+$10M+$2M = $20M) and leaves $0 Rainbow Wild!
    const sug = selectMinimumPayment(state.players[1]!, 30);
    expect(sug.totalValue).toBe(20);
    expect(sug.bankCardIds.sort()).toEqual(["b1", "b10", "b2", "b5"]);
    expect(sug.tableCardIds).toEqual(["pk1"]);

    state = GildedDeedsModule.applyAction(state, "p2", {
      type: "PAY_DEBT",
      bankCardIds: sug.bankCardIds,
      tableCardIds: sug.tableCardIds,
    }).state;
    expect(state.phase).toBe("PLAY_CARDS");
    expect(state.players[1]!.bank).toHaveLength(0);
    expect(state.players[1]!.sets.pink?.cards.map((c) => c.id)).toEqual(["rw_p2"]);
    expect(state.players[0]!.sets.pink?.cards.map((c) => c.id)).toEqual(["pk1"]);
    expect(state.players[0]!.bank.reduce((s, c) => s + c.value, 0)).toBe(18);
  });

  it("prevents strictly redundant overpay while permitting no-change overpay and preferring Bank in Auto-Select", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 4004);
    state.players[0]!.hand = [
      card({ id: "dc1", kind: "DEBT_COLLECTOR", name: "Debt Collector", value: 3 }),
    ];
    state.players[1]!.bank = [
      card({ id: "b1", kind: "CASH", name: "$1M", value: 1 }),
      card({ id: "b3", kind: "CASH", name: "$3M", value: 3 }),
      card({ id: "b5", kind: "CASH", name: "$5M", value: 5 }),
    ];
    state.players[1]!.sets.brown = {
      color: "brown",
      cards: [
        card({ id: "br1", kind: "PROPERTY", name: "Cobble Lane", color: "brown", value: 1 }),
        card({ id: "br2", kind: "PROPERTY", name: "Baker's Row", color: "brown", value: 1 }),
      ],
      boutiqueCard: null,
      villaCard: null,
    };

    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_DEBT_COLLECTOR",
      cardId: "dc1",
      targetPlayerId: "p2",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p2", {
      type: "RESPOND_REACTION",
      decision: "accept",
    }).state;
    expect(state.phase).toBe("AWAITING_PAYMENT");

    // Redundant overpay ($5M + $1M for $5M debt) is blocked!
    const redundant = GildedDeedsModule.validateAction(state, "p2", {
      type: "PAY_DEBT",
      bankCardIds: ["b5", "b1"],
      tableCardIds: [],
    });
    expect(redundant.valid).toBe(false);
    if (!redundant.valid) expect(redundant.code).toBe("REDUNDANT_OVERPAY");

    // Auto-select exact $5M bill from bank (leaves complete Brown set untouched!)
    const priv = GildedDeedsModule.getPrivateState(state, "p2");
    expect(priv.suggestedPayment?.bankCardIds).toEqual(["b5"]);
    expect(priv.suggestedPayment?.tableCardIds).toEqual([]);
  });

  it("enforces Deal Breaker Turn-1 guard, steals complete sets with buildings, and triggers 3-set victory", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 5005);
    // Give P1 2 complete sets already (Brown, Utility) + Deal Breaker
    state.players[0]!.sets.brown = {
      color: "brown",
      cards: [
        card({ id: "b_a", kind: "PROPERTY", name: "Cobble Lane", color: "brown", value: 1 }),
        card({ id: "b_b", kind: "PROPERTY", name: "Baker's Row", color: "brown", value: 1 }),
      ],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[0]!.sets.utility = {
      color: "utility",
      cards: [
        card({ id: "u_a", kind: "PROPERTY", name: "Windmill Works", color: "utility", value: 2 }),
        card({ id: "u_b", kind: "PROPERTY", name: "Tidewater Foundry", color: "utility", value: 2 }),
      ],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[0]!.hand = [
      card({ id: "db_act", kind: "DEAL_BREAKER", name: "Deal Breaker", value: 5 }),
    ];

    // Give P2 a complete Dark Blue set with a Boutique
    state.players[1]!.sets.dark_blue = {
      color: "dark_blue",
      cards: [
        card({ id: "d_a", kind: "PROPERTY", name: "Sapphire Heights", color: "dark_blue", value: 4 }),
        card({ id: "d_b", kind: "PROPERTY", name: "Grand Observatory", color: "dark_blue", value: 4 }),
      ],
      boutiqueCard: card({ id: "bout_p2", kind: "BOUTIQUE", name: "Boutique", value: 3 }),
      villaCard: null,
    };

    // Guarded on Round 1!
    const turn1Check = GildedDeedsModule.validateAction(state, "p1", {
      type: "PLAY_DEAL_BREAKER",
      cardId: "db_act",
      targetPlayerId: "p2",
      targetSetColor: "dark_blue",
    });
    expect(turn1Check.valid).toBe(false);
    if (!turn1Check.valid) expect(turn1Check.code).toBe("DEAL_BREAKER_TURN1_GUARD");

    // Advance to Round 2
    state = GildedDeedsModule.applyAction(state, "p1", { type: "END_TURN" }).state;
    state = GildedDeedsModule.applyAction(state, "p2", { type: "END_TURN" }).state;
    expect(state.roundNumber).toBe(2);

    // Now Deal Breaker opens reaction window cleanly!
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_DEAL_BREAKER",
      cardId: "db_act",
      targetPlayerId: "p2",
      targetSetColor: "dark_blue",
    }).state;
    expect(state.phase).toBe("AWAITING_REACTION");

    // P2 accepts -> P1 gets Dark Blue + Boutique -> 3 complete sets -> IMMEDIATE VICTORY!
    const res = GildedDeedsModule.applyAction(state, "p2", {
      type: "RESPOND_REACTION",
      decision: "accept",
    });
    state = res.state;
    expect(state.phase).toBe("FINISHED");
    expect(state.winnerId).toBe("p1");
    expect(state.players[0]!.sets.dark_blue?.boutiqueCard?.id).toBe("bout_p2");
    expect(GildedDeedsModule.isGameCompleted(state)).toBe(true);
    const results = GildedDeedsModule.getResults(state);
    expect(results?.players.find((p) => p.userId === "p1")?.isWinner).toBe(true);
  });

  it("handles Sly Deal, Forced Deal, and multi-target Gala Birthday cleanly", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(3), {}, 6006);
    state.players[0]!.hand = [
      card({ id: "sly1", kind: "SLY_DEAL", name: "Sly Deal", value: 3 }),
      card({ id: "frc1", kind: "FORCED_DEAL", name: "Forced Deal", value: 3 }),
      card({ id: "bdy1", kind: "BIRTHDAY", name: "Gala Birthday", value: 2 }),
    ];
    state.players[0]!.sets.brown = {
      color: "brown",
      cards: [card({ id: "p1_br", kind: "PROPERTY", name: "Cobble Lane", color: "brown", value: 1 })],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[1]!.sets.red = {
      color: "red",
      cards: [card({ id: "p2_rd", kind: "PROPERTY", name: "Crimson Gardens", color: "red", value: 3 })],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[1]!.bank = [card({ id: "p2_b2", kind: "CASH", name: "$2M", value: 2 })];
    // P3 has a Bank card too + an incomplete Yellow card
    state.players[2]!.sets.yellow = {
      color: "yellow",
      cards: [card({ id: "p3_yl", kind: "PROPERTY", name: "Marigold Wharf", color: "yellow", value: 3 })],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[2]!.bank = [];

    // 1. Sly Deal steals P2's Red deed
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_SLY_DEAL",
      cardId: "sly1",
      targetPlayerId: "p2",
      targetPropertyCardId: "p2_rd",
      targetColor: "red",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p2", {
      type: "RESPOND_REACTION",
      decision: "accept",
    }).state;
    expect(state.players[0]!.sets.red?.cards.map((c) => c.id)).toEqual(["p2_rd"]);
    expect(state.players[1]!.sets.red).toBeUndefined();

    // 2. Forced Deal swaps P1's Brown for P3's Yellow
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_FORCED_DEAL",
      cardId: "frc1",
      myPropertyCardId: "p1_br",
      myColor: "brown",
      targetPlayerId: "p3",
      targetPropertyCardId: "p3_yl",
      targetColor: "yellow",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p3", {
      type: "RESPOND_REACTION",
      decision: "accept",
    }).state;
    expect(state.players[0]!.sets.yellow?.cards.map((c) => c.id)).toEqual(["p3_yl"]);
    expect(state.players[2]!.sets.brown?.cards.map((c) => c.id)).toEqual(["p1_br"]);

    // 3. Gala Birthday hits both P2 ($2M bank) and P3 ($1M brown property) sequentially!
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PLAY_BIRTHDAY",
      cardId: "bdy1",
    }).state;
    expect(state.phase).toBe("AWAITING_REACTION");
    expect(state.pendingAction?.currentTargetId).toBe("p2");

    // P2 accepts & pays via onTurnTimeout
    state = GildedDeedsModule.onTurnTimeout(state).state; // accept reaction
    expect(state.phase).toBe("AWAITING_PAYMENT");
    state = GildedDeedsModule.onTurnTimeout(state).state; // auto-pay $2M -> advances to P3!
    expect(state.phase).toBe("AWAITING_REACTION");
    expect(state.pendingAction?.currentTargetId).toBe("p3");

    state = GildedDeedsModule.onTurnTimeout(state).state; // P3 accept
    state = GildedDeedsModule.onTurnTimeout(state).state; // P3 pays only asset ($1M brown deed!)
    expect(state.phase).toBe("PLAY_CARDS");
    expect(state.players[0]!.bank.reduce((s, c) => s + c.value, 0)).toBe(2);
    expect(state.players[0]!.sets.brown?.cards.map((c) => c.id)).toEqual(["p1_br"]);
  });

  it("completes full automated Practice Bot matches cleanly across 2p–5p with 100% card conservation", () => {
    const scenarios = [
      { count: 2, seed: 101 },
      { count: 3, seed: 202 },
      { count: 4, seed: 303 },
      { count: 5, seed: 404 },
    ];

    for (const sc of scenarios) {
      let state = GildedDeedsModule.createInitialState(makePlayers(sc.count), {}, sc.seed);
      let steps = 0;

      while (!GildedDeedsModule.isGameCompleted(state) && steps < 900) {
        const pub = GildedDeedsModule.getPublicState(state);
        let acted = false;

        for (const p of state.players) {
          const priv = GildedDeedsModule.getPrivateState(state, p.userId);
          const action = pickGildedBotAction(
            pub,
            priv,
            p.userId,
            sc.seed + steps * 37 + p.seatIndex
          );
          if (action) {
            const check = GildedDeedsModule.validateAction(state, p.userId, action);
            expect(check.valid).toBe(true);
            state = GildedDeedsModule.applyAction(state, p.userId, action).state;
            expect(countAllCardsInState(state)).toBe(106);
            acted = true;
            steps++;
            break;
          }
        }
        expect(acted).toBe(true);
      }

      expect(GildedDeedsModule.isGameCompleted(state)).toBe(true);
      const results = GildedDeedsModule.getResults(state);
      expect(results).not.toBeNull();
      expect(results!.players).toHaveLength(sc.count);
      expect(results!.players.filter((p) => p.isWinner)).toHaveLength(1);
    }
  });

  it("protects built-upon sets from MOVE_WILD breakage and moves orphaned buildings to Bank on payment", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 7007);
    state.players[0]!.sets.brown = {
      color: "brown",
      cards: [
        card({ id: "br_r", kind: "PROPERTY", name: "Cobble Lane", color: "brown", value: 1 }),
        card({ id: "rw_b", kind: "WILD_RAINBOW", name: "Rainbow Wild", value: 0 }),
      ],
      boutiqueCard: card({ id: "bout_a", kind: "BOUTIQUE", name: "Boutique", value: 3 }),
      villaCard: null,
    };

    // Moving the Rainbow Wild out would break the built-upon Brown set -> rejected!
    const moveCheck = GildedDeedsModule.validateAction(state, "p1", {
      type: "MOVE_WILD",
      cardId: "rw_b",
      fromColor: "brown",
      toColor: "red",
    });
    expect(moveCheck.valid).toBe(false);
    if (!moveCheck.valid) expect(moveCheck.code).toBe("SET_HAS_BUILDINGS");

    // Now have P2 Debt Collect P1 for $5M; P1 pays only the real Brown deed ($1M) + Boutique ($3M)?
    // Better: give P1 a $1M debt (Rent $1M) and P1 pays the Brown deed ($1M) -> orphaned Boutique slides to P1's Bank!
    state = GildedDeedsModule.applyAction(state, "p1", { type: "END_TURN" }).state;
    state.players[1]!.sets.utility = {
      color: "utility",
      cards: [card({ id: "ut_1", kind: "PROPERTY", name: "Windmill Works", color: "utility", value: 2 })],
      boutiqueCard: null,
      villaCard: null,
    };
    state.players[1]!.hand = [
      card({ id: "ru1", kind: "RENT_DUAL", name: "Rail / Utility Rent", colors: ["railroad", "utility"], value: 1 }),
    ];
    state = GildedDeedsModule.applyAction(state, "p2", {
      type: "PLAY_RENT",
      cardId: "ru1",
      color: "utility",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "RESPOND_REACTION",
      decision: "accept",
    }).state;
    state = GildedDeedsModule.applyAction(state, "p1", {
      type: "PAY_DEBT",
      bankCardIds: [],
      tableCardIds: ["br_r"],
    }).state;

    // P1's orphaned Boutique slid safely into P1's Bank!
    expect(state.players[0]!.bank.map((c) => c.id)).toContain("bout_a");
    expect(state.players[0]!.sets.brown?.boutiqueCard).toBeNull();
  });

  it("reshuffles discard pile cleanly when draw pile runs empty", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 8008);
    // Move all but 1 card from drawPile to discardPile
    const moved = state.drawPile.splice(1);
    state.discardPile.push(...moved);
    expect(state.drawPile).toHaveLength(1);
    const prevTotal = countAllCardsInState(state);

    // End turn so P2 draws 2 -> draws last 1 + reshuffles discardPile + draws 1 more!
    state = GildedDeedsModule.applyAction(state, "p1", { type: "END_TURN" }).state;
    expect(state.players[1]!.hand).toHaveLength(7);
    expect(state.drawPile.length).toBeGreaterThan(50);
    expect(state.discardPile).toHaveLength(0);
    expect(countAllCardsInState(state)).toBe(prevTotal);
  });

  it("handles PAY_DEBT in property-before-building and boutique-before-villa click orders without crashing", () => {
    const setupDebt = (seed: number, owed: number) => {
      let s = GildedDeedsModule.createInitialState(makePlayers(2), {}, seed);
      // P1 charges P2 using Debt Collector ($5M) or Wild Rent ($8M)
      s.players[0]!.sets.dark_blue = {
        color: "dark_blue",
        cards: [
          card({ id: "p1_db1", kind: "PROPERTY", name: "Sapphire Heights", color: "dark_blue", value: 4 }),
          card({ id: "p1_db2", kind: "PROPERTY", name: "Grand Observatory", color: "dark_blue", value: 4 }),
        ],
        boutiqueCard: null,
        villaCard: null,
      };
      s.players[0]!.hand = [
        card({ id: "p1_dc", kind: "DEBT_COLLECTOR", name: "Debt Collector", value: 3 }),
        card({ id: "p1_rw", kind: "RENT_WILD", name: "Wild Rent", value: 3 }),
      ];
      // P2 has a complete Brown set with BOTH Boutique ($3M) and Grand Villa ($4M), and $0 Bank
      s.players[1]!.bank = [];
      s.players[1]!.sets.brown = {
        color: "brown",
        cards: [
          card({ id: "br1", kind: "PROPERTY", name: "Cobble Lane", color: "brown", value: 1 }),
          card({ id: "br2", kind: "PROPERTY", name: "Baker's Row", color: "brown", value: 1 }),
        ],
        boutiqueCard: card({ id: "bout1", kind: "BOUTIQUE", name: "Boutique", value: 3 }),
        villaCard: card({ id: "vil1", kind: "GRAND_VILLA", name: "Grand Villa", value: 4 }),
      };

      if (owed === 5) {
        s = GildedDeedsModule.applyAction(s, "p1", {
          type: "PLAY_DEBT_COLLECTOR",
          cardId: "p1_dc",
          targetPlayerId: "p2",
        }).state;
      } else {
        s = GildedDeedsModule.applyAction(s, "p1", {
          type: "PLAY_RENT",
          cardId: "p1_rw",
          color: "dark_blue",
          targetPlayerId: "p2",
        }).state;
      }
      return GildedDeedsModule.applyAction(s, "p2", {
        type: "RESPOND_REACTION",
        decision: "accept",
      }).state;
    };

    // Case A: Property-before-villa click order (["br1", "vil1"] = $1M + $4M = $5M)
    let stateA = setupDebt(9101, 5);
    expect(stateA.phase).toBe("AWAITING_PAYMENT");
    stateA = GildedDeedsModule.applyAction(stateA, "p2", {
      type: "PAY_DEBT",
      bankCardIds: [],
      tableCardIds: ["br1", "vil1"],
    }).state;
    expect(stateA.phase).toBe("PLAY_CARDS");
    // Creditor receives br1 in Brown set and vil1 ($4M) in Bank
    expect(stateA.players[0]!.sets.brown?.cards.map((c) => c.id)).toEqual(["br1"]);
    expect(stateA.players[0]!.bank.map((c) => c.id)).toEqual(["vil1"]);
    // Debtor's remaining orphaned Boutique slid cleanly to debtor's Bank!
    expect(stateA.players[1]!.bank.map((c) => c.id)).toEqual(["bout1"]);
    expect(stateA.players[1]!.sets.brown?.boutiqueCard).toBeNull();
    expect(stateA.players[1]!.sets.brown?.villaCard).toBeNull();

    // Case B: Boutique-before-villa click order (["bout1", "vil1"] = $3M + $4M = $7M? Use $8M debt -> ["br1", "bout1", "vil1"] = $8M)
    let stateB = setupDebt(9102, 8);
    expect(stateB.phase).toBe("AWAITING_PAYMENT");
    stateB = GildedDeedsModule.applyAction(stateB, "p2", {
      type: "PAY_DEBT",
      bankCardIds: [],
      tableCardIds: ["bout1", "vil1", "br1"],
    }).state;
    expect(stateB.phase).toBe("PLAY_CARDS");
    expect(stateB.players[0]!.sets.brown?.cards.map((c) => c.id)).toEqual(["br1"]);
    expect(stateB.players[0]!.bank.map((c) => c.id).sort()).toEqual(["bout1", "vil1"]);
    expect(stateB.players[1]!.bank).toHaveLength(0);
    expect(stateB.players[1]!.sets.brown?.cards.map((c) => c.id)).toEqual(["br2"]);
  });

  it("maintains strictly unique monotonic Deal Ledger IDs beyond 50 log entries", () => {
    let state = GildedDeedsModule.createInitialState(makePlayers(2), {}, 9202);
    // Drive 60+ turn transitions to surpass the 50-entry log cap
    for (let i = 0; i < 65 && !GildedDeedsModule.isGameCompleted(state); i++) {
      const activeId = state.players[state.activePlayerIndex]!.userId;
      state = GildedDeedsModule.applyAction(state, activeId, { type: "END_TURN" }).state;
      if (state.phase === "DISCARD_EXCESS") {
        state = GildedDeedsModule.onTurnTimeout(state).state;
      }
    }
    expect(state.log.length).toBe(50);
    const ids = state.log.map((e) => e.id);
    expect(new Set(ids).size).toBe(50);
  });
});
