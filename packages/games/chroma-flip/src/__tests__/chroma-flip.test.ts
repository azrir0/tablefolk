import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  buildChromaDeck,
  CHROMA_COLOR_META,
  CHROMA_COLORS,
  ChromaActionSchema,
  ChromaFlipModule,
  getCardPointValue,
  MAX_STACK_PENALTY,
  pickChromaBotAction,
  type ChromaCard,
  type ChromaConfig,
  type ChromaState,
} from "../index.js";

function makePlayers(count: number): GamePlayerSeed[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `p${idx + 1}`,
    displayName: `Player ${idx + 1}`,
    seatIndex: idx,
  }));
}

function card(
  id: string,
  color: ChromaCard["color"],
  value: ChromaCard["value"]
): ChromaCard {
  return { id, color, value };
}

function makeControlledState(
  playerCount: number,
  config: ChromaConfig,
  hands: ChromaCard[][],
  topCard: ChromaCard,
  drawPile: ChromaCard[] = []
): ChromaState {
  const base = ChromaFlipModule.createInitialState(makePlayers(playerCount), config, 12345);
  const fillerDraw =
    drawPile.length > 0
      ? drawPile
      : buildChromaDeck().slice(0, 40);
  return {
    ...base,
    currentPlayerIndex: 0,
    direction: 1,
    phase: "PLAY_OR_DRAW",
    activeColor: topCard.color === "wild" ? "crimson" : topCard.color,
    discardPile: [topCard],
    drawPile: fillerDraw,
    pendingDrawCount: 0,
    pendingDrawType: null,
    drawnCardId: null,
    wild4Context: null,
    lastWild4Resolution: null,
    chromaVulnerablePlayerId: null,
    players: base.players.map((p, idx) => ({
      ...p,
      hand: hands[idx] ?? [],
      calledChroma: false,
      chromaArmed: false,
    })),
  };
}

describe("ChromaFlipModule", () => {
  it("builds an exact 108-card balanced deck with 4 colorblind-safe symbols", () => {
    const deck = buildChromaDeck();
    expect(deck).toHaveLength(108);

    const uniqueIds = new Set(deck.map((c) => c.id));
    expect(uniqueIds.size).toBe(108);

    for (const color of CHROMA_COLORS) {
      const colorCards = deck.filter((c) => c.color === color);
      expect(colorCards).toHaveLength(25);
      expect(colorCards.filter((c) => c.value === "0")).toHaveLength(1);
      expect(colorCards.filter((c) => c.value === "5")).toHaveLength(2);
      expect(colorCards.filter((c) => c.value === "skip")).toHaveLength(2);
      expect(colorCards.filter((c) => c.value === "reverse")).toHaveLength(2);
      expect(colorCards.filter((c) => c.value === "draw2")).toHaveLength(2);
    }

    expect(deck.filter((c) => c.value === "wild")).toHaveLength(4);
    expect(deck.filter((c) => c.value === "wild4")).toHaveLength(4);

    // Every color has a distinct geometric symbol
    const symbols = CHROMA_COLORS.map((c) => CHROMA_COLOR_META[c].symbol);
    expect(new Set(symbols).size).toBe(4);
  });

  it("enforces color/number matching and rejects illegal plays & missing Wild colors", () => {
    const state = makeControlledState(
      3,
      { mode: "quick" },
      [
        [
          card("c_r3", "crimson", "3"),
          card("c_b5", "cobalt", "5"),
          card("c_e9", "emerald", "9"),
          card("c_w", "wild", "wild"),
        ],
        [card("p2_1", "amber", "1"), card("p2_2", "cobalt", "2")],
        [card("p3_1", "emerald", "4"), card("p3_2", "crimson", "8")],
      ],
      card("top_r5", "crimson", "5")
    );

    // Matching color (Crimson 3 on Crimson 5) -> valid
    expect(
      ChromaFlipModule.validateAction(state, "p1", { type: "PLAY_CARD", cardId: "c_r3" }).valid
    ).toBe(true);

    // Matching number (Cobalt 5 on Crimson 5) -> valid
    expect(
      ChromaFlipModule.validateAction(state, "p1", { type: "PLAY_CARD", cardId: "c_b5" }).valid
    ).toBe(true);

    // Mismatched color & number (Emerald 9 on Crimson 5) -> invalid
    expect(
      ChromaFlipModule.validateAction(state, "p1", { type: "PLAY_CARD", cardId: "c_e9" }).valid
    ).toBe(false);

    // Wild without chosenColor -> invalid
    expect(
      ChromaFlipModule.validateAction(state, "p1", { type: "PLAY_CARD", cardId: "c_w" }).valid
    ).toBe(false);

    // Wild with chosenColor -> valid and switches activeColor
    const wildRes = ChromaFlipModule.applyAction(state, "p1", {
      type: "PLAY_CARD",
      cardId: "c_w",
      chosenColor: "emerald",
    });
    expect(wildRes.state.activeColor).toBe("emerald");
    expect(wildRes.state.currentPlayerIndex).toBe(1);

    // Out-of-turn player rejected
    expect(
      ChromaFlipModule.validateAction(state, "p2", { type: "PLAY_CARD", cardId: "p2_1" }).valid
    ).toBe(false);
  });

  it("applies canonical 2-Player Reverse = Skip while flipping direction in 3+ players", () => {
    // 2-player Reverse -> p1 goes AGAIN immediately!
    const state2p = makeControlledState(
      2,
      { mode: "quick" },
      [
        [card("p1_rev", "crimson", "reverse"), card("p1_num", "crimson", "4")],
        [card("p2_num", "crimson", "2"), card("p2_num2", "cobalt", "8")],
      ],
      card("top_r1", "crimson", "1")
    );

    const rev2 = ChromaFlipModule.applyAction(state2p, "p1", {
      type: "PLAY_CARD",
      cardId: "p1_rev",
      callChroma: true,
    });
    expect(rev2.state.currentPlayerIndex).toBe(0); // p1 goes again!
    expect(rev2.state.direction).toBe(-1);
    expect(rev2.events.some((e) => e.type === "DIRECTION_REVERSED" && e.actedAsSkip)).toBe(true);

    // 3-player Reverse -> flips clockwise (0 -> 1) to counter-clockwise (0 -> 2)
    const state3p = makeControlledState(
      3,
      { mode: "quick" },
      [
        [card("p1_rev", "cobalt", "reverse"), card("p1_num", "cobalt", "7")],
        [card("p2_1", "cobalt", "2"), card("p2_2", "amber", "3")],
        [card("p3_1", "cobalt", "9"), card("p3_2", "emerald", "4")],
      ],
      card("top_b1", "cobalt", "1")
    );
    const rev3 = ChromaFlipModule.applyAction(state3p, "p1", {
      type: "PLAY_CARD",
      cardId: "p1_rev",
      callChroma: true,
    });
    expect(rev3.state.direction).toBe(-1);
    expect(rev3.state.currentPlayerIndex).toBe(2); // Goes to p3!
  });

  it("supports +2 stacking and +4 stacking strictly capped at +12 max, plus stacking:false immediate draw", () => {
    // Test +2 stacking capped at +12 (7 consecutive +2 plays -> 2,4,6,8,10,12,12!)
    let state = makeControlledState(
      2,
      { mode: "quick", stacking: true },
      [
        [
          card("d1", "crimson", "draw2"),
          card("d3", "cobalt", "draw2"),
          card("d5", "emerald", "draw2"),
          card("d7", "amber", "draw2"),
          card("k1", "crimson", "1"),
        ],
        [
          card("d2", "crimson", "draw2"),
          card("d4", "cobalt", "draw2"),
          card("d6", "emerald", "draw2"),
          card("k2", "amber", "9"),
        ],
      ],
      card("top_r5", "crimson", "5")
    );

    const seq: Array<[string, string, number]> = [
      ["p1", "d1", 2],
      ["p2", "d2", 4],
      ["p1", "d3", 6],
      ["p2", "d4", 8],
      ["p1", "d5", 10],
      ["p2", "d6", 12],
      ["p1", "d7", MAX_STACK_PENALTY], // Stays capped at +12!
    ];
    for (const [pid, cid, expectedPenalty] of seq) {
      state = ChromaFlipModule.applyAction(state, pid, { type: "PLAY_CARD", cardId: cid }).state;
      expect(state.pendingDrawCount).toBe(expectedPenalty);
      expect(state.pendingDrawType).toBe("draw2");
    }

    // p2 cannot play a non-draw2 while penalty is pending
    expect(
      ChromaFlipModule.validateAction(state, "p2", { type: "PLAY_CARD", cardId: "k2" }).valid
    ).toBe(false);

    // p2 accepts penalty -> draws exactly 12 cards and is skipped (turn returns to p1!)
    const prevHandLen = state.players[1]!.hand.length;
    state = ChromaFlipModule.applyAction(state, "p2", { type: "ACCEPT_PENALTY" }).state;
    expect(state.players[1]!.hand.length).toBe(prevHandLen + 12);
    expect(state.pendingDrawCount).toBe(0);
    expect(state.currentPlayerIndex).toBe(0);

    // Test +4 stacking capped at +12 (4 consecutive Wild +4 plays -> 4, 8, 12, 12!)
    let w4State = makeControlledState(
      2,
      { mode: "quick", stacking: true },
      [
        [card("w4_1", "wild", "wild4"), card("w4_3", "wild", "wild4"), card("x1", "crimson", "1")],
        [card("w4_2", "wild", "wild4"), card("w4_4", "wild", "wild4"), card("x2", "cobalt", "2")],
      ],
      card("top_e5", "emerald", "5")
    );
    w4State = ChromaFlipModule.applyAction(w4State, "p1", {
      type: "PLAY_CARD",
      cardId: "w4_1",
      chosenColor: "crimson",
    }).state;
    expect(w4State.pendingDrawCount).toBe(4);
    expect(w4State.phase).toBe("WILD4_CHALLENGE");

    w4State = ChromaFlipModule.applyAction(w4State, "p2", {
      type: "PLAY_CARD",
      cardId: "w4_2",
      chosenColor: "cobalt",
    }).state;
    expect(w4State.pendingDrawCount).toBe(8);
    // Defensively stacked Wild +4 is not challengeable
    expect(ChromaFlipModule.validateAction(w4State, "p1", { type: "CHALLENGE_WILD4" }).valid).toBe(false);

    w4State = ChromaFlipModule.applyAction(w4State, "p1", {
      type: "PLAY_CARD",
      cardId: "w4_3",
      chosenColor: "emerald",
    }).state;
    expect(w4State.pendingDrawCount).toBe(12);

    w4State = ChromaFlipModule.applyAction(w4State, "p2", {
      type: "PLAY_CARD",
      cardId: "w4_4",
      chosenColor: "amber",
    }).state;
    expect(w4State.pendingDrawCount).toBe(12); // Strictly capped at +12!

    // Test stacking: false -> +2 draws immediately and skips next player
    const noStack = makeControlledState(
      3,
      { mode: "quick", stacking: false },
      [
        [card("d1", "crimson", "draw2"), card("r1", "crimson", "1")],
        [card("d2", "crimson", "draw2"), card("b2", "cobalt", "2")],
        [card("e3", "emerald", "3"), card("a4", "amber", "4")],
      ],
      card("top_r9", "crimson", "9")
    );
    const afterNoStack = ChromaFlipModule.applyAction(noStack, "p1", {
      type: "PLAY_CARD",
      cardId: "d1",
      callChroma: true,
    }).state;
    expect(afterNoStack.players[1]!.hand).toHaveLength(4); // p2 immediately drew 2
    expect(afterNoStack.currentPlayerIndex).toBe(2); // skipped to p3!
    expect(afterNoStack.pendingDrawCount).toBe(0);
  });

  it("resolves Wild +4 Bluff & Challenge accurately for both GUILTY (+4 to offender) and INNOCENT (+6 to challenger)", () => {
    // GUILTY case: p1 holds Crimson 3 while top color is Crimson, yet plays Wild +4!
    const guiltyBase = makeControlledState(
      3,
      { mode: "quick" },
      [
        [card("w4", "wild", "wild4"), card("bluff_r3", "crimson", "3")],
        [card("p2_1", "cobalt", "1"), card("p2_2", "amber", "2")],
        [card("p3_1", "emerald", "4"), card("p3_2", "crimson", "9")],
      ],
      card("top_r8", "crimson", "8")
    );

    const afterGuiltyPlay = ChromaFlipModule.applyAction(guiltyBase, "p1", {
      type: "PLAY_CARD",
      cardId: "w4",
      chosenColor: "cobalt",
      callChroma: true,
    }).state;

    expect(afterGuiltyPlay.phase).toBe("WILD4_CHALLENGE");
    // Public state must NOT leak wasGuilty!
    const pub = ChromaFlipModule.getPublicState(afterGuiltyPlay);
    expect(pub.wild4Info).not.toBeNull();
    expect("wasGuilty" in (pub.wild4Info as unknown as Record<string, unknown>)).toBe(false);

    const guiltyChal = ChromaFlipModule.applyAction(afterGuiltyPlay, "p2", {
      type: "CHALLENGE_WILD4",
    });
    expect(guiltyChal.state.players[0]!.hand).toHaveLength(1 + 4); // Offender p1 drew 4!
    expect(guiltyChal.state.players[1]!.hand).toHaveLength(2); // Challenger p2 drew 0!
    expect(guiltyChal.state.currentPlayerIndex).toBe(1); // Challenger p2 keeps their turn!
    expect(guiltyChal.state.phase).toBe("PLAY_OR_DRAW");
    expect(guiltyChal.state.lastWild4Resolution?.guilty).toBe(true);

    // INNOCENT case: p1 holds NO Crimson cards when playing Wild +4 on Crimson!
    const innocentBase = makeControlledState(
      3,
      { mode: "quick" },
      [
        [card("w4", "wild", "wild4"), card("clean_b3", "cobalt", "3")],
        [card("p2_1", "cobalt", "1"), card("p2_2", "amber", "2")],
        [card("p3_1", "emerald", "4"), card("p3_2", "crimson", "9")],
      ],
      card("top_r8", "crimson", "8")
    );
    const afterInnocentPlay = ChromaFlipModule.applyAction(innocentBase, "p1", {
      type: "PLAY_CARD",
      cardId: "w4",
      chosenColor: "cobalt",
      callChroma: true,
    }).state;

    const innocentChal = ChromaFlipModule.applyAction(afterInnocentPlay, "p2", {
      type: "CHALLENGE_WILD4",
    });
    expect(innocentChal.state.players[0]!.hand).toHaveLength(1); // Innocent offender untouched!
    expect(innocentChal.state.players[1]!.hand).toHaveLength(2 + 6); // Challenger p2 drew 6!
    expect(innocentChal.state.currentPlayerIndex).toBe(2); // Challenger p2 skipped -> p3's turn!
    expect(innocentChal.state.lastWild4Resolution?.guilty).toBe(false);
  });

  it("handles 7-0 Chaos hand swap (7) and directional hand rotation (0)", () => {
    const base = makeControlledState(
      3,
      { mode: "quick", sevenZero: true },
      [
        [card("p1_7", "crimson", "7"), card("p1_a", "amber", "2"), card("p1_b", "cobalt", "9")],
        [card("p2_0", "crimson", "0"), card("p2_x", "emerald", "4")],
        [card("p3_only", "amber", "5")],
      ],
      card("top_r1", "crimson", "1")
    );

    // p1 plays 7 -> enters CHOOSE_SWAP_TARGET
    const after7 = ChromaFlipModule.applyAction(base, "p1", {
      type: "PLAY_CARD",
      cardId: "p1_7",
    }).state;
    expect(after7.phase).toBe("CHOOSE_SWAP_TARGET");
    expect(after7.currentPlayerIndex).toBe(0);

    // Cannot swap with self
    expect(
      ChromaFlipModule.validateAction(after7, "p1", {
        type: "CHOOSE_SWAP_TARGET",
        targetPlayerId: "p1",
      }).valid
    ).toBe(false);

    // p1 swaps hands with p3 (stealing p3's 1-card hand!)
    const afterSwap = ChromaFlipModule.applyAction(after7, "p1", {
      type: "CHOOSE_SWAP_TARGET",
      targetPlayerId: "p3",
    }).state;
    expect(afterSwap.phase).toBe("PLAY_OR_DRAW");
    expect(afterSwap.players[0]!.hand.map((c) => c.id)).toEqual(["p3_only"]);
    expect(afterSwap.players[2]!.hand.map((c) => c.id)).toEqual(["p1_a", "p1_b"]);
    expect(afterSwap.currentPlayerIndex).toBe(1); // p2's turn now

    // p2 plays Crimson 0 -> rotates EVERY hand clockwise (0 -> 1 -> 2 -> 0)!
    // Before rotation: p1=[p3_only], p2=[p2_x], p3=[p1_a, p1_b]
    // After clockwise rotation: p1 gets p3's hand, p2 gets p1's hand, p3 gets p2's hand!
    const after0 = ChromaFlipModule.applyAction(afterSwap, "p2", {
      type: "PLAY_CARD",
      cardId: "p2_0",
      callChroma: true,
    }).state;
    expect(after0.players[0]!.hand.map((c) => c.id)).toEqual(["p1_a", "p1_b"]);
    expect(after0.players[1]!.hand.map((c) => c.id)).toEqual(["p3_only"]);
    expect(after0.players[2]!.hand.map((c) => c.id)).toEqual(["p2_x"]);
    expect(after0.currentPlayerIndex).toBe(2);

    // Counter-clockwise 0 rotation shifts hands in reverse order (0 -> 2 -> 1 -> 0)
    const ccwBase: ChromaState = {
      ...makeControlledState(
        3,
        { mode: "quick", sevenZero: true },
        [
          [card("p1_0", "emerald", "0"), card("p1_keep", "cobalt", "3")],
          [card("p2_keep", "amber", "8")],
          [card("p3_keep", "crimson", "6")],
        ],
        card("top_e4", "emerald", "4")
      ),
      direction: -1,
    };
    const afterCcw0 = ChromaFlipModule.applyAction(ccwBase, "p1", {
      type: "PLAY_CARD",
      cardId: "p1_0",
      callChroma: true,
    }).state;
    // Counter-clockwise: p1->p3, p3->p2, p2->p1
    expect(afterCcw0.players[0]!.hand.map((c) => c.id)).toEqual(["p2_keep"]);
    expect(afterCcw0.players[1]!.hand.map((c) => c.id)).toEqual(["p3_keep"]);
    expect(afterCcw0.players[2]!.hand.map((c) => c.id)).toEqual(["p1_keep"]);
    expect(afterCcw0.currentPlayerIndex).toBe(2);

    // Playing 7 or 0 as your FINAL card wins immediately without swapping/rotating!
    const last7 = makeControlledState(
      2,
      { mode: "quick", sevenZero: true },
      [[card("final_7", "crimson", "7")], [card("r1", "cobalt", "4"), card("r2", "amber", "9")]],
      card("top_r2", "crimson", "2")
    );
    const wonOn7 = ChromaFlipModule.applyAction(last7, "p1", {
      type: "PLAY_CARD",
      cardId: "final_7",
    }).state;
    expect(wonOn7.phase).toBe("FINISHED");
    expect(wonOn7.winnerId).toBe("p1");
  });

  it("validates ChromaActionSchema and deals final-card Wild +4 penalty before round scoring", () => {
    expect(
      ChromaActionSchema.safeParse({
        type: "PLAY_CARD",
        cardId: "wild_wild4_0",
        chosenColor: "cobalt",
        callChroma: true,
      }).success
    ).toBe(true);
    expect(
      ChromaActionSchema.safeParse({
        type: "PLAY_CARD",
        cardId: "wild_wild4_0",
        chosenColor: "purple",
      }).success
    ).toBe(false);

    // Playing Wild +4 as final card deals +4 to rival BEFORE scoring points and finishes immediately!
    const finalW4 = makeControlledState(
      2,
      { mode: "quick" },
      [[card("last_w4", "wild", "wild4")], [card("r_5", "crimson", "5")]],
      card("top_b2", "cobalt", "2"),
      [
        card("draw_1", "crimson", "9"),
        card("draw_2", "cobalt", "8"),
        card("draw_3", "emerald", "7"),
        card("draw_4", "amber", "6"),
      ]
    );
    const res = ChromaFlipModule.applyAction(finalW4, "p1", {
      type: "PLAY_CARD",
      cardId: "last_w4",
      chosenColor: "amber",
    });
    expect(res.state.phase).toBe("FINISHED");
    expect(res.state.winnerId).toBe("p1");
    expect(res.state.players[1]!.hand).toHaveLength(5); // 1 + 4 drawn
    expect(res.state.players[0]!.score).toBe(5 + 9 + 8 + 7 + 6); // 35 pts!
  });

  it("enforces CHROMA! call-out, pre-arm, CATCH (+2) window, and catch-window expiry on next play", () => {
    const base = makeControlledState(
      3,
      { mode: "quick" },
      [
        [card("p1_1", "crimson", "4"), card("p1_2", "amber", "9")],
        [card("p2_1", "crimson", "6"), card("p2_2", "cobalt", "2")],
        [card("p3_1", "emerald", "1"), card("p3_2", "amber", "3")],
      ],
      card("top_r2", "crimson", "2")
    );

    // Branch A: p1 forgets CHROMA -> p3 smashes CATCH_CHROMA (+2)!
    const forgot = ChromaFlipModule.applyAction(base, "p1", {
      type: "PLAY_CARD",
      cardId: "p1_1",
    }).state;
    expect(forgot.chromaVulnerablePlayerId).toBe("p1");
    expect(ChromaFlipModule.getPrivateState(forgot, "p3").canCatchChroma).toBe(true);

    const caught = ChromaFlipModule.applyAction(forgot, "p3", { type: "CATCH_CHROMA" });
    expect(caught.state.players[0]!.hand).toHaveLength(3); // 1 + 2 penalty!
    expect(caught.state.chromaVulnerablePlayerId).toBeNull();
    expect(caught.events.some((e) => e.type === "CHROMA_CAUGHT")).toBe(true);

    // Branch B: p1 saves themselves with CALL_CHROMA before anyone catches!
    const saved = ChromaFlipModule.applyAction(forgot, "p1", { type: "CALL_CHROMA" }).state;
    expect(saved.chromaVulnerablePlayerId).toBeNull();
    expect(saved.players[0]!.calledChroma).toBe(true);
    expect(ChromaFlipModule.validateAction(saved, "p3", { type: "CATCH_CHROMA" }).valid).toBe(false);

    // Branch C: Catch window closes automatically when next card hits discard pile!
    const nextCardPlayed = ChromaFlipModule.applyAction(forgot, "p2", {
      type: "PLAY_CARD",
      cardId: "p2_1",
      callChroma: true,
    }).state;
    expect(nextCardPlayed.chromaVulnerablePlayerId).toBeNull();

    // Branch D: Pre-arming CHROMA via CALL_CHROMA at 2 cards protects automatically!
    const armed = ChromaFlipModule.applyAction(base, "p1", { type: "CALL_CHROMA" }).state;
    expect(armed.players[0]!.chromaArmed).toBe(true);
    const playedArmed = ChromaFlipModule.applyAction(armed, "p1", {
      type: "PLAY_CARD",
      cardId: "p1_1",
    }).state;
    expect(playedArmed.chromaVulnerablePlayerId).toBeNull();
    expect(playedArmed.players[0]!.calledChroma).toBe(true);
  });

  it("implements Smart Draw Rule (play drawn immediately or keep & pass) and auto-reshuffles empty draw pile", () => {
    // Draw pile has ONLY 1 card (unplayable), discard has extra cards to test reshuffle on next draw!
    const state = makeControlledState(
      2,
      { mode: "quick" },
      [
        [card("p1_a", "cobalt", "2"), card("p1_b", "emerald", "7")],
        [card("p2_a", "amber", "8"), card("p2_b", "cobalt", "9")],
      ],
      card("top_r5", "crimson", "5"),
      [card("draw_playable", "crimson", "9"), card("draw_dead", "amber", "1")]
    );

    // p1 draws Crimson 9 (matches top Crimson 5!) -> enters DRAWN_CARD_DECISION
    const drawn = ChromaFlipModule.applyAction(state, "p1", { type: "DRAW_CARD" }).state;
    expect(drawn.phase).toBe("DRAWN_CARD_DECISION");
    expect(drawn.drawnCardId).toBe("draw_playable");
    expect(ChromaFlipModule.getPrivateState(drawn, "p1").canPlayDrawnCard).toBe(true);

    // Option 1: Play drawn card immediately!
    const playedDrawn = ChromaFlipModule.applyAction(drawn, "p1", {
      type: "PLAY_DRAWN_CARD",
    }).state;
    expect(playedDrawn.phase).toBe("PLAY_OR_DRAW");
    expect(playedDrawn.discardPile[playedDrawn.discardPile.length - 1]!.id).toBe("draw_playable");
    expect(playedDrawn.currentPlayerIndex).toBe(1);

    // Option 2: Keep & Pass!
    const kept = ChromaFlipModule.applyAction(drawn, "p1", { type: "PASS_AFTER_DRAW" }).state;
    expect(kept.phase).toBe("PLAY_OR_DRAW");
    expect(kept.players[0]!.hand).toHaveLength(3);
    expect(kept.currentPlayerIndex).toBe(1);

    // Unplayable draw advances turn immediately without stalling!
    const deadDraw = ChromaFlipModule.applyAction(kept, "p2", { type: "DRAW_CARD" }).state;
    expect(deadDraw.phase).toBe("PLAY_OR_DRAW");
    expect(deadDraw.players[1]!.hand).toHaveLength(3);
    expect(deadDraw.currentPlayerIndex).toBe(0);

    // Reshuffle when draw pile is empty and discard pile has >1 card!
    const emptyDeckState: ChromaState = {
      ...state,
      drawPile: [],
      discardPile: [
        card("old_1", "cobalt", "1"),
        card("old_2", "emerald", "3"),
        card("top_r5", "crimson", "5"),
      ],
    };
    const reshuffled = ChromaFlipModule.applyAction(emptyDeckState, "p1", { type: "DRAW_CARD" });
    expect(reshuffled.events.some((e) => e.type === "DECK_RESHUFFLED")).toBe(true);
    expect(reshuffled.state.players[0]!.hand).toHaveLength(3);
    expect(reshuffled.state.discardPile[reshuffled.state.discardPile.length - 1]!.id).toBe("top_r5");
  });

  it("scores Classic 150-Point Match accurately across rounds and Quick Single Round immediately", () => {
    expect(getCardPointValue(card("n0", "crimson", "0"))).toBe(0);
    expect(getCardPointValue(card("n9", "cobalt", "9"))).toBe(9);
    expect(getCardPointValue(card("s", "emerald", "skip"))).toBe(20);
    expect(getCardPointValue(card("w4", "wild", "wild4"))).toBe(50);

    // Quick Single Round: emptying hand wins immediately
    const quickState = makeControlledState(
      2,
      { mode: "quick" },
      [
        [card("last", "crimson", "5")],
        [card("r_w4", "wild", "wild4"), card("r_skip", "cobalt", "skip"), card("r_7", "amber", "7")],
      ],
      card("top_r2", "crimson", "2")
    );
    const quickWin = ChromaFlipModule.applyAction(quickState, "p1", {
      type: "PLAY_CARD",
      cardId: "last",
    }).state;
    expect(quickWin.phase).toBe("FINISHED");
    expect(quickWin.winnerId).toBe("p1");
    expect(quickWin.players[0]!.score).toBe(50 + 20 + 7); // 77 pts!
    expect(ChromaFlipModule.getResults(quickWin)?.players[0]?.isWinner).toBe(true);

    // Classic 150-Point Match: 77 pts < 150 -> enters ROUND_END -> START_NEXT_ROUND deals Round 2!
    const classicState = makeControlledState(
      2,
      { mode: "classic150", targetScore: 150 },
      [
        [card("last", "crimson", "5")],
        [card("r_w4", "wild", "wild4"), card("r_skip", "cobalt", "skip"), card("r_7", "amber", "7")],
      ],
      card("top_r2", "crimson", "2")
    );
    const rd1End = ChromaFlipModule.applyAction(classicState, "p1", {
      type: "PLAY_CARD",
      cardId: "last",
    }).state;
    expect(rd1End.phase).toBe("ROUND_END");
    expect(rd1End.players[0]!.score).toBe(77);
    expect(rd1End.roundHistory).toHaveLength(1);

    const rd2 = ChromaFlipModule.applyAction(rd1End, "p1", { type: "START_NEXT_ROUND" }).state;
    expect(rd2.phase).toBe("PLAY_OR_DRAW");
    expect(rd2.roundNumber).toBe(2);
    expect(rd2.players[0]!.score).toBe(77);
    expect(rd2.players[0]!.hand).toHaveLength(7);
    expect(rd2.players[1]!.hand).toHaveLength(7);

    // Winning Round 2 with 80+ more points crosses 150 -> FINISHED!
    const rd2Finale: ChromaState = {
      ...rd2,
      currentPlayerIndex: 0,
      activeColor: "cobalt",
      discardPile: [card("top_b3", "cobalt", "3")],
      players: [
        { ...rd2.players[0]!, hand: [card("win2", "cobalt", "3")] },
        {
          ...rd2.players[1]!,
          hand: [card("w1", "wild", "wild"), card("w2", "wild", "wild4")], // 100 pts!
        },
      ],
    };
    const matchWin = ChromaFlipModule.applyAction(rd2Finale, "p1", {
      type: "PLAY_CARD",
      cardId: "win2",
    }).state;
    expect(matchWin.phase).toBe("FINISHED");
    expect(matchWin.winnerId).toBe("p1");
    expect(matchWin.players[0]!.score).toBe(177);
  });

  it("advances every phase cleanly on onTurnTimeout", () => {
    let state = makeControlledState(
      2,
      { mode: "quick", sevenZero: true },
      [
        [card("p1_7", "crimson", "7"), card("p1_a", "amber", "2")],
        [card("p2_w4", "wild", "wild4"), card("p2_b", "cobalt", "4")],
      ],
      card("top_r1", "crimson", "1")
    );
    // Timeout in CHOOSE_SWAP_TARGET
    state = ChromaFlipModule.applyAction(state, "p1", { type: "PLAY_CARD", cardId: "p1_7" }).state;
    expect(state.phase).toBe("CHOOSE_SWAP_TARGET");
    state = ChromaFlipModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("PLAY_OR_DRAW");
    expect(state.currentPlayerIndex).toBe(1);

    // Timeout in PLAY_OR_DRAW advances turn
    const turnBefore = state.turnNumber;
    state = ChromaFlipModule.onTurnTimeout(state).state;
    expect(state.turnNumber).toBeGreaterThan(turnBefore);
    expect(state.phase).toBe("PLAY_OR_DRAW");
  });

  it("completes full automated Practice Bot matches cleanly across 2p–8p, Stacking, 7-0 Chaos, and Classic 150-Pt", () => {
    const scenarios: Array<{ count: number; config: ChromaConfig; seed: number }> = [
      { count: 2, config: { mode: "quick", stacking: true, sevenZero: false }, seed: 101 },
      { count: 4, config: { mode: "quick", stacking: true, sevenZero: true }, seed: 202 },
      { count: 6, config: { mode: "quick", stacking: false, sevenZero: false }, seed: 303 },
      { count: 8, config: { mode: "quick", stacking: true, sevenZero: true }, seed: 404 },
      { count: 3, config: { mode: "classic150", targetScore: 150, stacking: true, sevenZero: false }, seed: 505 },
    ];

    for (const sc of scenarios) {
      let state = ChromaFlipModule.createInitialState(makePlayers(sc.count), sc.config, sc.seed);
      let steps = 0;

      while (!ChromaFlipModule.isGameCompleted(state) && steps < 2500) {
        const pub = ChromaFlipModule.getPublicState(state);
        let acted = false;

        // Prioritize active player or vulnerable/catching bot
        const order = [
          state.players[state.currentPlayerIndex]!,
          ...state.players.filter((_, idx) => idx !== state.currentPlayerIndex),
        ];

        for (const p of order) {
          const priv = ChromaFlipModule.getPrivateState(state, p.userId);
          const action = pickChromaBotAction(
            pub,
            priv,
            p.userId,
            sc.seed + steps * 37 + p.seatIndex * 13,
            { allowAutoStartNextRound: true }
          );
          if (action) {
            const check = ChromaFlipModule.validateAction(state, p.userId, action);
            expect(check.valid).toBe(true);
            state = ChromaFlipModule.applyAction(state, p.userId, action).state;
            acted = true;
            steps++;
            break;
          }
        }

        expect(acted).toBe(true);
      }

      expect(ChromaFlipModule.isGameCompleted(state)).toBe(true);
      const results = ChromaFlipModule.getResults(state);
      expect(results).not.toBeNull();
      expect(results!.players).toHaveLength(sc.count);
      expect(results!.players.filter((p) => p.isWinner)).toHaveLength(1);
    }
  });
});
