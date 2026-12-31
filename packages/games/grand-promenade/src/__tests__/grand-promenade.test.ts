import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  BOARD_SIZE,
  DISTRICT_META,
  DISTRICT_ORDER,
  GAZETTE_CARDS,
  GO_TO_JAIL_TILE_ID,
  GrandPromenadeModule,
  JAIL_BAIL_COST,
  JAIL_TILE_ID,
  LAND_START_BONUS,
  PASS_START_BONUS,
  PLAZA_STIPEND,
  PLAZA_TILE_ID,
  PROMENADE_TILES,
  START_TILE_ID,
  TOWN_CHEST_CARDS,
  TRAM_TILE_IDS,
  computePlayerNetWorth,
  computeTileRent,
  evaluatePromenadeBotTrade,
  getUnmortgageCost,
  pickPromenadeBotAction,
  type GrandPromenadeMode,
  type GrandPromenadeState,
} from "../index.js";

function makePlayers(count: number): GamePlayerSeed[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `p${idx + 1}`,
    displayName: `Tycoon ${idx + 1}`,
    seatIndex: idx,
  }));
}

describe("GrandPromenadeModule", () => {
  it("defines a valid 24-space Sunlit Boulevard loop with 6 districts, 2 trams, 1 exchange, and 4 corners", () => {
    expect(PROMENADE_TILES).toHaveLength(BOARD_SIZE);
    PROMENADE_TILES.forEach((tile, idx) => {
      expect(tile.id).toBe(idx);
    });

    expect(DISTRICT_ORDER).toHaveLength(6);
    expect(PROMENADE_TILES.filter((t) => t.kind === "property")).toHaveLength(13);
    expect(PROMENADE_TILES.filter((t) => t.kind === "tram")).toHaveLength(2);
    expect(PROMENADE_TILES.filter((t) => t.kind === "exchange")).toHaveLength(1);
    expect(PROMENADE_TILES.filter((t) => t.side === "corner")).toHaveLength(4);
    expect(PROMENADE_TILES[START_TILE_ID]!.kind).toBe("start");
    expect(PROMENADE_TILES[JAIL_TILE_ID]!.kind).toBe("jail");
    expect(PROMENADE_TILES[PLAZA_TILE_ID]!.kind).toBe("plaza");
    expect(PROMENADE_TILES[GO_TO_JAIL_TILE_ID]!.kind).toBe("go_to_jail");

    // Every district stays cleanly within 2–3 properties
    for (const d of DISTRICT_ORDER) {
      const meta = DISTRICT_META[d];
      expect(meta.tileIds.length).toBeGreaterThanOrEqual(2);
      expect(meta.tileIds.length).toBeLessThanOrEqual(3);
      for (const tid of meta.tileIds) {
        expect(PROMENADE_TILES[tid]!.district).toBe(d);
      }
    }

    expect(GAZETTE_CARDS.length).toBe(8);
    expect(TOWN_CHEST_CARDS.length).toBe(8);
  });

  it("initializes Quick ($2,500) and Classic ($4,000) modes cleanly for 2–6 players", () => {
    const quick = GrandPromenadeModule.createInitialState(
      makePlayers(4),
      { mode: "quick" },
      1001
    );
    expect(quick.config.targetNetWorth).toBe(2500);
    expect(quick.config.maxRounds).toBe(20);
    expect(quick.players.every((p) => p.cash === 1000 && p.position === 0)).toBe(true);

    const classic = GrandPromenadeModule.createInitialState(
      makePlayers(6),
      { mode: "classic" },
      2002
    );
    expect(classic.config.targetNetWorth).toBe(4000);
    expect(classic.players).toHaveLength(6);

    expect(() =>
      GrandPromenadeModule.createInitialState(makePlayers(1), {}, 1)
    ).toThrow();
    expect(() =>
      GrandPromenadeModule.createInitialState(makePlayers(7), {}, 1)
    ).toThrow();
  });

  it("handles property purchase, mandatory sealed-bid auction, tiebreaks, and all-pass", () => {
    let state = GrandPromenadeModule.createInitialState(makePlayers(3), {}, 42);
    // Position p1 directly on unowned Cinnamon Lane (tile 1, $100) in BUY_OR_AUCTION
    state = {
      ...state,
      phase: "BUY_OR_AUCTION",
      landingTileId: 1,
      players: state.players.map((p, idx) => (idx === 0 ? { ...p, position: 1 } : p)),
    };

    // Branch A: Direct buy
    const bought = GrandPromenadeModule.applyAction(state, "p1", {
      type: "BUY_PROPERTY",
    }).state;
    expect(bought.tiles[1]!.ownerId).toBe("p1");
    expect(bought.players[0]!.cash).toBe(900);
    expect(bought.phase).toBe("TURN_END_MANAGE");

    // Branch B: Decline -> Mandatory Sealed-Bid Auction with tiebreak (p2 beats decliner p1 on tie!)
    let auc = GrandPromenadeModule.applyAction(state, "p1", {
      type: "START_AUCTION",
    }).state;
    expect(auc.phase).toBe("AUCTION");
    // Sealed bids are hidden in publicState before reveal
    auc = GrandPromenadeModule.applyAction(auc, "p1", {
      type: "SUBMIT_BID",
      amount: 80,
    }).state;
    const pubMid = GrandPromenadeModule.getPublicState(auc);
    expect(pubMid.auction?.submittedBidderIds).toEqual(["p1"]);
    expect(GrandPromenadeModule.getPrivateState(auc, "p1").myAuctionBid).toBe(80);
    expect(GrandPromenadeModule.getPrivateState(auc, "p2").myAuctionBid).toBeNull();

    auc = GrandPromenadeModule.applyAction(auc, "p2", {
      type: "SUBMIT_BID",
      amount: 80,
    }).state;
    auc = GrandPromenadeModule.applyAction(auc, "p3", {
      type: "SUBMIT_BID",
      amount: 50,
    }).state;

    expect(auc.phase).toBe("TURN_END_MANAGE");
    expect(auc.tiles[1]!.ownerId).toBe("p2"); // Clockwise after decliner wins ties
    expect(auc.players[1]!.cash).toBe(920);
    expect(auc.lastAuctionReveal?.winningBid).toBe(80);

    // Branch C: Everyone bids $0 -> deed stays unowned
    let passAuc = GrandPromenadeModule.applyAction(state, "p1", {
      type: "START_AUCTION",
    }).state;
    for (const uid of ["p1", "p2", "p3"]) {
      passAuc = GrandPromenadeModule.applyAction(passAuc, uid, {
        type: "SUBMIT_BID",
        amount: 0,
      }).state;
    }
    expect(passAuc.tiles[1]!.ownerId).toBeNull();
    expect(passAuc.lastAuctionReveal?.winnerId).toBeNull();
  });

  it("enforces full-set rent doubling, even building/selling up to Grand Hotel, Trams, Exchange, and Mortgage/Unmortgage", () => {
    let state = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 55);
    // Give p1 Cinnamon Quarter (tiles 1 & 3), both Trams (4 & 16), and Guild Exchange (9)
    state = {
      ...state,
      phase: "TURN_END_MANAGE",
      tiles: {
        ...state.tiles,
        1: { ownerId: "p1", shops: 0, mortgaged: false },
        3: { ownerId: "p1", shops: 0, mortgaged: false },
        4: { ownerId: "p1", shops: 0, mortgaged: false },
        9: { ownerId: "p1", shops: 0, mortgaged: false },
      },
    };

    // Monopoly unimproved rent = 2× base ($10 * 2 = $20)
    expect(computeTileRent(1, state.tiles, 7)).toBe(20);
    // 1 Tram = $45, Guild Exchange with 1 Tram = dice * 16 (7 * 16 = 112)
    expect(computeTileRent(4, state.tiles, 7)).toBe(45);
    expect(computeTileRent(9, state.tiles, 7)).toBe(112);

    // Give p1 2nd Tram -> Tram rent rises to $110
    state = {
      ...state,
      tiles: {
        ...state.tiles,
        [TRAM_TILE_IDS[1]]: { ownerId: "p1", shops: 0, mortgaged: false },
      },
    };
    expect(computeTileRent(4, state.tiles, 7)).toBe(110);

    // Even building: build Shop #1 on tile 1, then cannot build Shop #2 on tile 1 before tile 3 has Shop #1!
    state = GrandPromenadeModule.applyAction(state, "p1", {
      type: "BUILD_SHOP",
      tileId: 1,
    }).state;
    expect(state.tiles[1]!.shops).toBe(1);
    expect(computeTileRent(1, state.tiles, 7)).toBe(35);

    const uneven = GrandPromenadeModule.validateAction(state, "p1", {
      type: "BUILD_SHOP",
      tileId: 1,
    });
    expect(uneven.valid).toBe(false);

    // Cannot mortgage tile 3 while tile 1 in same district has a Shop!
    expect(
      GrandPromenadeModule.validateAction(state, "p1", {
        type: "MORTGAGE_PROPERTY",
        tileId: 3,
      }).valid
    ).toBe(false);

    // Build evenly all the way to Grand Hotel (level 4) on both Cinnamon properties!
    for (const tid of [3, 1, 3, 1, 3, 1, 3]) {
      state = GrandPromenadeModule.applyAction(state, "p1", {
        type: "BUILD_SHOP",
        tileId: tid,
      }).state;
    }
    expect(state.tiles[1]!.shops).toBe(4);
    expect(state.tiles[3]!.shops).toBe(4);
    expect(computeTileRent(1, state.tiles, 7)).toBe(280);
    expect(computeTileRent(3, state.tiles, 7)).toBe(320);

    // Even selling: sell from tile 1 -> cannot sell tile 1 again before selling tile 3!
    state = GrandPromenadeModule.applyAction(state, "p1", {
      type: "SELL_BUILDING",
      tileId: 1,
    }).state;
    expect(state.tiles[1]!.shops).toBe(3);
    expect(
      GrandPromenadeModule.validateAction(state, "p1", {
        type: "SELL_BUILDING",
        tileId: 1,
      }).valid
    ).toBe(false);

    // Mortgage & Unmortgage a Tram
    const cashBeforeMort = state.players[0]!.cash;
    state = GrandPromenadeModule.applyAction(state, "p1", {
      type: "MORTGAGE_PROPERTY",
      tileId: 4,
    }).state;
    expect(state.tiles[4]!.mortgaged).toBe(true);
    expect(state.players[0]!.cash).toBe(cashBeforeMort + 80);
    expect(computeTileRent(4, state.tiles, 7)).toBe(0);

    const unmortCost = getUnmortgageCost(PROMENADE_TILES[4]!);
    state = GrandPromenadeModule.applyAction(state, "p1", {
      type: "UNMORTGAGE_PROPERTY",
      tileId: 4,
    }).state;
    expect(state.tiles[4]!.mortgaged).toBe(false);
    expect(state.players[0]!.cash).toBe(cashBeforeMort + 80 - unmortCost);
  });

  it("awards +$300 on direct Start landing, +$200 passing Start, and +$100 Market Plaza stipend to lowest Net Worth", () => {
    // Use tc_tip_jar choice 1 (direct to Start +$300) and tc_street_market choice 0 (Market Plaza)
    let state = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 77);
    // Give p1 richer cash so p2 has strictly lower Net Worth
    state = {
      ...state,
      phase: "EVENT_CHOICE",
      players: [
        { ...state.players[0]!, position: 10, cash: 1300 },
        { ...state.players[1]!, position: 0, cash: 900 },
      ],
      pendingEvent: {
        cardId: "tc_street_market",
        deck: "chest",
        title: "Sunlit Street Market",
        flavor: "",
        choices: TOWN_CHEST_CARDS.find((c) => c.id === "tc_street_market")!.choices,
        playerId: "p1",
      },
    };

    const afterPlaza = GrandPromenadeModule.applyAction(state, "p1", {
      type: "CHOOSE_EVENT_OPTION",
      choiceIndex: 0,
    }).state;
    expect(afterPlaza.players[0]!.position).toBe(PLAZA_TILE_ID);
    expect(afterPlaza.players[0]!.cash).toBe(1300); // p1 wasn't lowest
    expect(afterPlaza.players[1]!.cash).toBe(900 + PLAZA_STIPEND); // p2 received +$100 stipend!

    // Direct Start landing bonus (+$300)
    const startEventState: GrandPromenadeState = {
      ...state,
      phase: "EVENT_CHOICE",
      pendingEvent: {
        cardId: "tc_tip_jar",
        deck: "chest",
        title: "Tip Jar",
        flavor: "",
        choices: TOWN_CHEST_CARDS.find((c) => c.id === "tc_tip_jar")!.choices,
        playerId: "p1",
      },
    };
    const afterStart = GrandPromenadeModule.applyAction(startEventState, "p1", {
      type: "CHOOSE_EVENT_OPTION",
      choiceIndex: 1,
    }).state;
    expect(afterStart.players[0]!.position).toBe(START_TILE_ID);
    expect(afterStart.players[0]!.cash).toBe(1300 + LAND_START_BONUS);

    // Passing Start bonus (+$200) via tc_street_market from tile 15 -> 12
    const passStartState: GrandPromenadeState = {
      ...state,
      players: [
        { ...state.players[0]!, position: 15, cash: 1000 },
        { ...state.players[1]!, position: 0, cash: 1500 },
      ],
    };
    const afterPass = GrandPromenadeModule.applyAction(passStartState, "p1", {
      type: "CHOOSE_EVENT_OPTION",
      choiceIndex: 0,
    }).state;
    expect(afterPass.players[0]!.position).toBe(PLAZA_TILE_ID);
    // p1 got +$200 for passing Start AND +$100 stipend because 1200 < 1500!
    expect(afterPass.players[0]!.cash).toBe(1000 + PASS_START_BONUS + PLAZA_STIPEND);
  });

  it("handles Cozy Jail escape via $50 Bail, Escape Pass, and rolling", () => {
    let state = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 88);
    state = {
      ...state,
      players: [
        { ...state.players[0]!, position: JAIL_TILE_ID, inJail: true, escapePasses: 1 },
        state.players[1]!,
      ],
    };

    // Bail release
    const bailed = GrandPromenadeModule.applyAction(state, "p1", {
      type: "PAY_BAIL",
    }).state;
    expect(bailed.players[0]!.inJail).toBe(false);
    expect(bailed.players[0]!.cash).toBe(1000 - JAIL_BAIL_COST);
    expect(bailed.phase).toBe("ROLL_OR_JAIL");

    // Escape Pass release
    const passed = GrandPromenadeModule.applyAction(state, "p1", {
      type: "USE_ESCAPE_PASS",
    }).state;
    expect(passed.players[0]!.inJail).toBe(false);
    expect(passed.players[0]!.escapePasses).toBe(0);
    expect(passed.players[0]!.cash).toBe(1000);
  });

  it("supports structured Trade Offers and smart bot evaluation", () => {
    let state = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 99);
    // p1 owns Cinnamon 1 & Sage 7; p2 owns Cinnamon 3 & Sage 8 (a textbook mutual set-completing swap!)
    state = {
      ...state,
      phase: "TURN_END_MANAGE",
      tiles: {
        ...state.tiles,
        1: { ownerId: "p1", shops: 0, mortgaged: false },
        7: { ownerId: "p1", shops: 0, mortgaged: false },
        3: { ownerId: "p2", shops: 0, mortgaged: false },
        8: { ownerId: "p2", shops: 0, mortgaged: false },
      },
    };

    // Unfair lowball offer (p1 asks for Cinnamon 3 for only $50) -> bot declines!
    const badTrade = GrandPromenadeModule.applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toUserId: "p2",
      offerCash: 50,
      offerTileIds: [],
      requestCash: 0,
      requestTileIds: [3],
    }).state;
    expect(evaluatePromenadeBotTrade(badTrade, "p2")).toBe(false);

    // Win-win swap (p1 offers Sage 7 for Cinnamon 3 -> BOTH complete a district!) -> bot accepts!
    const goodTrade = GrandPromenadeModule.applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toUserId: "p2",
      offerCash: 0,
      offerTileIds: [7],
      requestCash: 0,
      requestTileIds: [3],
    }).state;
    expect(evaluatePromenadeBotTrade(goodTrade, "p2")).toBe(true);

    const accepted = GrandPromenadeModule.applyAction(goodTrade, "p2", {
      type: "RESPOND_TRADE",
      tradeId: goodTrade.activeTrade!.id,
      accept: true,
    }).state;
    expect(accepted.tiles[3]!.ownerId).toBe("p1");
    expect(accepted.tiles[7]!.ownerId).toBe("p2");
    expect(accepted.activeTrade).toBeNull();
  });

  it("resolves Debt Settlement, Bankruptcy -> Last Tycoon Standing, and Net Worth Target victory", () => {
    let state = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 123);
    // p1 owes $500 rent to p2 with only $100 cash and one deed worth $100 ($50 mortgage) -> must go bankrupt
    state = {
      ...state,
      phase: "DEBT_SETTLEMENT",
      players: [
        { ...state.players[0]!, cash: 100 },
        { ...state.players[1]!, cash: 1000 },
      ],
      tiles: {
        ...state.tiles,
        1: { ownerId: "p1", shops: 0, mortgaged: false },
      },
      pendingDebt: {
        debtorId: "p1",
        creditorId: "p2",
        amount: 500,
        reason: "Rent at Grand Pavilion",
        resumePhase: "TURN_END_MANAGE",
      },
    };

    expect(
      GrandPromenadeModule.validateAction(state, "p1", { type: "PAY_DEBT" }).valid
    ).toBe(false);

    const finished = GrandPromenadeModule.applyAction(state, "p1", {
      type: "DECLARE_BANKRUPTCY",
    }).state;
    expect(finished.phase).toBe("FINISHED");
    expect(finished.winnerId).toBe("p2");
    expect(finished.winReason).toBe("LAST_TYCOON");
    expect(finished.tiles[1]!.ownerId).toBe("p2");
    expect(finished.players[1]!.cash).toBe(1100);

    // Net Worth target victory test
    let richState = GrandPromenadeModule.createInitialState(
      makePlayers(2),
      { mode: "quick", targetNetWorth: 2500 },
      456
    );
    richState = {
      ...richState,
      phase: "TURN_END_MANAGE",
      players: [
        { ...richState.players[0]!, cash: 2550 },
        richState.players[1]!,
      ],
    };
    const nwWin = GrandPromenadeModule.applyAction(richState, "p1", {
      type: "END_TURN",
    }).state;
    expect(nwWin.phase).toBe("FINISHED");
    expect(nwWin.winnerId).toBe("p1");
    expect(nwWin.winReason).toBe("NET_WORTH_TARGET");
    expect(computePlayerNetWorth(nwWin.players[0]!, nwWin.tiles)).toBe(2550);
  });

  it("advances cleanly through timeouts across phases", () => {
    let state = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 314);
    expect(state.phase).toBe("ROLL_OR_JAIL");
    for (let i = 0; i < 12 && state.phase !== "FINISHED"; i++) {
      state = GrandPromenadeModule.onTurnTimeout(state).state;
    }
    expect(state.turnNumber).toBeGreaterThan(1);
  });

  it("executes all 16 Gazette & Town Chest cards cleanly across both choices", () => {
    const allCards = [...GAZETTE_CARDS, ...TOWN_CHEST_CARDS];
    for (const card of allCards) {
      for (const choiceIndex of [0, 1] as const) {
        const base = GrandPromenadeModule.createInitialState(makePlayers(3), {}, 500);
        const eventState: GrandPromenadeState = {
          ...base,
          phase: "EVENT_CHOICE",
          lastDice: [3, 4],
          players: base.players.map((p, idx) =>
            idx === 0 ? { ...p, position: card.deck === "gazette" ? 5 : 2, cash: 600 } : p
          ),
          tiles: {
            ...base.tiles,
            1: { ownerId: "p1", shops: 1, mortgaged: false },
            3: { ownerId: "p1", shops: 1, mortgaged: false },
          },
          pendingEvent: {
            cardId: card.id,
            deck: card.deck,
            title: card.title,
            flavor: card.flavor,
            choices: card.choices,
            playerId: "p1",
          },
        };
        const res = GrandPromenadeModule.applyAction(eventState, "p1", {
          type: "CHOOSE_EVENT_OPTION",
          choiceIndex,
        });
        expect(res.state.pendingEvent).toBeNull();
        expect(res.events.some((e) => e.type === "EVENT_RESOLVED")).toBe(true);
      }
    }
  });

  it("allows debtor to survive Debt Settlement via mortgaging and triggers Round Cap winner cleanly", () => {
    let state = GrandPromenadeModule.createInitialState(
      makePlayers(2),
      { mode: "quick", maxRounds: 5, targetNetWorth: 9000 },
      606
    );
    // p1 owes $120 with $60 cash + an unmortgaged tile 4 ($80 mortgage value) -> mortgage then PAY_DEBT!
    state = {
      ...state,
      phase: "DEBT_SETTLEMENT",
      players: [
        { ...state.players[0]!, cash: 60 },
        { ...state.players[1]!, cash: 1000 },
      ],
      tiles: {
        ...state.tiles,
        4: { ownerId: "p1", shops: 0, mortgaged: false },
      },
      pendingDebt: {
        debtorId: "p1",
        creditorId: "p2",
        amount: 120,
        reason: "Rent at Northbound Tram",
        resumePhase: "TURN_END_MANAGE",
      },
    };

    state = GrandPromenadeModule.applyAction(state, "p1", {
      type: "MORTGAGE_PROPERTY",
      tileId: 4,
    }).state;
    expect(state.players[0]!.cash).toBe(140);

    state = GrandPromenadeModule.applyAction(state, "p1", {
      type: "PAY_DEBT",
    }).state;
    expect(state.phase).toBe("TURN_END_MANAGE");
    expect(state.pendingDebt).toBeNull();
    expect(state.players[0]!.cash).toBe(20);
    expect(state.players[1]!.cash).toBe(1120);

    // Round Cap: advance from last player on final round (round 5 -> 6 > maxRounds 5)
    const capReady: GrandPromenadeState = {
      ...state,
      round: 5,
      activePlayerIndex: 1,
      phase: "TURN_END_MANAGE",
      hasExtraRoll: false,
    };
    const capDone = GrandPromenadeModule.applyAction(capReady, "p2", {
      type: "END_TURN",
    }).state;
    expect(capDone.phase).toBe("FINISHED");
    expect(capDone.winReason).toBe("ROUND_CAP");
    expect(capDone.winnerId).toBe("p2");
  });

  it("blocks bait-and-switch asset mutations during active trades, resolves trade timeouts cleanly, checks Net Worth after 3p bankruptcy, and generates unique log IDs past 50 entries", () => {
    // 1. Bait-and-switch protection & trade timeout
    let state = GrandPromenadeModule.createInitialState(makePlayers(3), { mode: "quick" }, 707);
    state = {
      ...state,
      phase: "TURN_END_MANAGE",
      tiles: {
        ...state.tiles,
        23: { ownerId: "p1", shops: 0, mortgaged: false },
      },
    };
    const traded = GrandPromenadeModule.applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toUserId: "p2",
      offerCash: 0,
      offerTileIds: [23],
      requestCash: 350,
      requestTileIds: [],
    }).state;

    // Proposer cannot mortgage/build/sell/unmortgage while trade is pending
    expect(
      GrandPromenadeModule.validateAction(traded, "p1", {
        type: "MORTGAGE_PROPERTY",
        tileId: 23,
      }).valid
    ).toBe(false);
    expect(GrandPromenadeModule.getPrivateState(traded, "p1").mortgageableTileIds).toEqual([]);

    // Timeout during activeTrade cancels/declines the trade without ending p1's turn or penalizing p1 AFK
    const afterTradeTimeout = GrandPromenadeModule.onTurnTimeout(traded).state;
    expect(afterTradeTimeout.activeTrade).toBeNull();
    expect(afterTradeTimeout.activePlayerIndex).toBe(0);
    expect(afterTradeTimeout.players[0]!.consecutiveTimeouts).toBe(0);

    // 2. 3-player bankruptcy pushing creditor over targetNetWorth triggers NET_WORTH_TARGET immediately
    const bankrupt3p: GrandPromenadeState = {
      ...state,
      phase: "DEBT_SETTLEMENT",
      players: [
        { ...state.players[0]!, cash: 200 },
        { ...state.players[1]!, cash: 2100 },
        { ...state.players[2]!, cash: 1000 },
      ],
      tiles: {
        ...state.tiles,
        23: { ownerId: "p1", shops: 0, mortgaged: false }, // $400 deed -> p2 hits $2,700 >= $2,500!
      },
      pendingDebt: {
        debtorId: "p1",
        creditorId: "p2",
        amount: 900,
        reason: "Rent at Grand Pavilion",
        resumePhase: "TURN_END_MANAGE",
      },
    };
    const afterBankrupt3p = GrandPromenadeModule.applyAction(bankrupt3p, "p1", {
      type: "DECLARE_BANKRUPTCY",
    }).state;
    expect(afterBankrupt3p.phase).toBe("FINISHED");
    expect(afterBankrupt3p.winnerId).toBe("p2");
    expect(afterBankrupt3p.winReason).toBe("NET_WORTH_TARGET");

    // 3. Monotonic unique log IDs even past the 50-entry slice cap on the same turn
    let logState: GrandPromenadeState = {
      ...state,
      phase: "TURN_END_MANAGE",
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 1200 } : p)),
      tiles: {
        ...state.tiles,
        1: { ownerId: "p1", shops: 0, mortgaged: false },
      },
      log: Array.from({ length: 50 }, (_, i) => ({
        id: `gp_log_${i + 1}`,
        round: 1,
        text: `Entry ${i + 1}`,
        tone: "neutral" as const,
      })),
    };
    logState = GrandPromenadeModule.applyAction(logState, "p1", {
      type: "MORTGAGE_PROPERTY",
      tileId: 1,
    }).state;
    logState = GrandPromenadeModule.applyAction(logState, "p1", {
      type: "UNMORTGAGE_PROPERTY",
      tileId: 1,
    }).state;
    const ids = logState.log.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[ids.length - 2]).toBe("gp_log_51");
    expect(ids[ids.length - 1]).toBe("gp_log_52");
  });

  it("completes full Practice Bot matches cleanly across 2p–6p in Quick & Classic modes", () => {
    const scenarios: Array<{ count: number; mode: GrandPromenadeMode; seed: number }> = [
      { count: 2, mode: "quick", seed: 101 },
      { count: 3, mode: "quick", seed: 155 },
      { count: 4, mode: "quick", seed: 202 },
      { count: 5, mode: "quick", seed: 266 },
      { count: 6, mode: "quick", seed: 303 },
      { count: 2, mode: "classic", seed: 355 },
      { count: 4, mode: "classic", seed: 404 },
      { count: 6, mode: "classic", seed: 505 },
    ];

    for (const sc of scenarios) {
      let state = GrandPromenadeModule.createInitialState(
        makePlayers(sc.count),
        { mode: sc.mode },
        sc.seed
      );
      let steps = 0;

      while (!GrandPromenadeModule.isGameCompleted(state) && steps < 1200) {
        let acted = false;
        for (const p of state.players) {
          if (p.bankrupt) continue;
          const action = pickPromenadeBotAction(
            state,
            p.userId,
            sc.seed + steps * 37 + p.seatIndex
          );
          if (action) {
            const check = GrandPromenadeModule.validateAction(state, p.userId, action);
            expect(check.valid).toBe(true);
            state = GrandPromenadeModule.applyAction(state, p.userId, action).state;
            acted = true;
            steps++;
            break;
          }
        }
        expect(acted).toBe(true);
      }

      expect(GrandPromenadeModule.isGameCompleted(state)).toBe(true);
      const results = GrandPromenadeModule.getResults(state);
      expect(results).not.toBeNull();
      expect(results!.players).toHaveLength(sc.count);
      expect(results!.players.filter((p) => p.isWinner)).toHaveLength(1);
      expect(["NET_WORTH_TARGET", "LAST_TYCOON", "ROUND_CAP"]).toContain(state.winReason);
    }
  });

  it("rejects NaN, negative, or fractional auction bids and negative trade cash exploits", () => {
    const base = GrandPromenadeModule.createInitialState(makePlayers(2), {}, 808);
    const auctionState: GrandPromenadeState = {
      ...base,
      phase: "AUCTION",
      auction: {
        tileId: 1,
        triggeredByUserId: "p1",
        eligibleBidderIds: ["p1", "p2"],
        sealedBids: {},
      },
    };
    expect(
      GrandPromenadeModule.validateAction(auctionState, "p1", {
        type: "SUBMIT_BID",
        amount: Number.NaN,
      }).valid
    ).toBe(false);
    expect(
      GrandPromenadeModule.validateAction(auctionState, "p1", {
        type: "SUBMIT_BID",
        amount: -50,
      }).valid
    ).toBe(false);
    expect(
      GrandPromenadeModule.validateAction(auctionState, "p1", {
        type: "SUBMIT_BID",
        amount: 25.5,
      }).valid
    ).toBe(false);

    const tradeState: GrandPromenadeState = {
      ...base,
      phase: "TURN_END_MANAGE",
      tiles: {
        ...base.tiles,
        1: { ownerId: "p1", shops: 0, mortgaged: false },
      },
    };
    expect(
      GrandPromenadeModule.validateAction(tradeState, "p1", {
        type: "PROPOSE_TRADE",
        toUserId: "p2",
        offerCash: -500,
        offerTileIds: [1],
        requestCash: 0,
        requestTileIds: [],
      }).valid
    ).toBe(false);
    expect(
      GrandPromenadeModule.validateAction(tradeState, "p1", {
        type: "PROPOSE_TRADE",
        toUserId: "p2",
        offerCash: Number.NaN,
        offerTileIds: [1],
        requestCash: 0,
        requestTileIds: [],
      }).valid
    ).toBe(false);
  });
});
