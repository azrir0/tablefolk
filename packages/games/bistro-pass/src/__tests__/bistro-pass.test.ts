import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  BistroClientActionSchema,
  BistroPassModule,
  computeMichelinStars,
  findShortestSupplyDirection,
  MAX_COUNTER_SLOTS,
  MAX_KITCHEN_HEARTS,
  pickBistroBotAction,
  SHOUT_DURATION_MS,
  WAVE_INTERMISSION_MS,
  type BistroMode,
  type BistroState,
  type CounterItem,
  type IngredientId,
} from "../index.js";

function makeChefs(count: number): GamePlayerSeed[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `chef_${idx + 1}`,
    displayName: `Chef ${idx + 1}`,
    seatIndex: idx,
  }));
}

function makeItem(
  id: string,
  ingredientId: IngredientId,
  prepped = false
): CounterItem {
  return {
    id,
    ingredientId,
    prepped,
    passedByUserId: null,
    passCount: 0,
    spawnedAtMs: 0,
  };
}

describe("BistroPassModule", () => {
  it("initializes 2p–8p kitchens with 5 Hearts, Wave 1 orders, 2 starting items per chef, and Cozy vs Chaos compass", () => {
    for (const count of [2, 4, 6, 8]) {
      const cozy = BistroPassModule.createInitialState(
        makeChefs(count),
        { mode: "cozy" },
        100 + count
      );
      expect(cozy.hearts).toBe(MAX_KITCHEN_HEARTS);
      expect(cozy.wave).toBe(1);
      expect(cozy.phase).toBe("SERVING");
      expect(cozy.compassEnabled).toBe(true);
      expect(cozy.players).toHaveLength(count);
      for (const p of cozy.players) {
        expect(p.counter).toHaveLength(2);
        expect(p.activeOrder.slots).toHaveLength(2);
      }

      const priv = BistroPassModule.getPrivateState(cozy, "chef_1");
      expect(Object.keys(priv.itemHints)).toHaveLength(2);

      const chaos = BistroPassModule.createInitialState(
        makeChefs(count),
        { mode: "chaos" },
        200 + count
      );
      expect(chaos.compassEnabled).toBe(false);
      const chaosPriv = BistroPassModule.getPrivateState(chaos, "chef_1");
      expect(Object.keys(chaosPriv.itemHints)).toHaveLength(0);
    }

    expect(() => BistroPassModule.createInitialState(makeChefs(1), {}, 1)).toThrow();
    expect(() => BistroPassModule.createInitialState(makeChefs(9), {}, 1)).toThrow();
  });

  it("handles circular left/right neighbor passing with wrap-around", () => {
    const base = BistroPassModule.createInitialState(makeChefs(4), {}, 42);
    // Give chef_1 a known item
    const customItem = makeItem("test_tomato", "tomato");
    let state: BistroState = {
      ...base,
      players: base.players.map((p, idx) =>
        idx === 0 ? { ...p, counter: [customItem] } : { ...p, counter: [] }
      ),
    };

    // Seat 0 passing LEFT wraps to Seat 3 (chef_4)!
    const leftRes = BistroPassModule.applyAction(state, "chef_1", {
      type: "PASS_INGREDIENT",
      itemId: "test_tomato",
      direction: "left",
    });
    state = leftRes.state;
    expect(state.players[0]!.counter).toHaveLength(0);
    expect(state.players[3]!.counter.map((c) => c.id)).toContain("test_tomato");
    expect(state.players[3]!.counter[0]!.passedByUserId).toBe("chef_1");
    expect(state.players[3]!.counter[0]!.passCount).toBe(1);

    // Seat 3 passing RIGHT wraps back to Seat 0 (chef_1)!
    const rightRes = BistroPassModule.applyAction(state, "chef_4", {
      type: "PASS_INGREDIENT",
      itemId: "test_tomato",
      direction: "right",
    });
    state = rightRes.state;
    expect(state.players[3]!.counter).toHaveLength(0);
    expect(state.players[0]!.counter.map((c) => c.id)).toContain("test_tomato");
    expect(state.players[0]!.counter[0]!.passCount).toBe(2);
  });

  it("blocks passing into a full 6/6 counter and unblocks after Trash/Compost clearing", () => {
    const base = BistroPassModule.createInitialState(makeChefs(3), {}, 99);
    const fullCounter = Array.from({ length: MAX_COUNTER_SLOTS }, (_, i) =>
      makeItem(`clog_${i}`, "mushroom")
    );
    let state: BistroState = {
      ...base,
      players: base.players.map((p, idx) => {
        if (idx === 0) return { ...p, counter: [makeItem("hot_basil", "basil")] };
        if (idx === 1) return { ...p, counter: fullCounter };
        return p;
      }),
    };

    // Passing Right from chef_1 -> chef_2 is BLOCKED because chef_2 has 6/6 items
    const blocked = BistroPassModule.validateAction(state, "chef_1", {
      type: "PASS_INGREDIENT",
      itemId: "hot_basil",
      direction: "right",
    });
    expect(blocked.valid).toBe(false);
    if (!blocked.valid) {
      expect(blocked.code).toBe("NEIGHBOR_COUNTER_FULL");
    }

    // chef_2 trashes/composts one clutter item -> counter drops to 5/6
    state = BistroPassModule.applyAction(state, "chef_2", {
      type: "TRASH_INGREDIENT",
      itemId: "clog_0",
    }).state;
    expect(state.players[1]!.counter).toHaveLength(5);
    expect(state.players[1]!.stats.itemsTrashed).toBe(1);

    // Now chef_1's pass Right succeeds immediately!
    const ok = BistroPassModule.validateAction(state, "chef_1", {
      type: "PASS_INGREDIENT",
      itemId: "hot_basil",
      direction: "right",
    });
    expect(ok.valid).toBe(true);
    state = BistroPassModule.applyAction(state, "chef_1", {
      type: "PASS_INGREDIENT",
      itemId: "hot_basil",
      direction: "right",
    }).state;
    expect(state.players[1]!.counter).toHaveLength(6);
    expect(state.players[1]!.counter.some((c) => c.id === "hot_basil")).toBe(true);
  });

  it("enforces 1-tap Prep before plating prep-required ingredients and awards combo streaks", () => {
    const base = BistroPassModule.createInitialState(
      makeChefs(2),
      { waveTargets: [1, 1, 1] },
      77
    );
    // Construct a Wave 2 style order with 1 prep-required Salmon + 1 non-prep Garlic
    let state: BistroState = {
      ...base,
      wave: 2,
      players: base.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              activeOrder: {
                orderId: "ord_test",
                recipeId: "seared_salmon",
                recipeName: "Pan-Seared Salmon",
                recipeEmoji: "🐟",
                wave: 2,
                slots: [
                  { slotIndex: 0, ingredientId: "salmon", requiresPrep: true, filled: false },
                  { slotIndex: 1, ingredientId: "garlic", requiresPrep: false, filled: false },
                ],
                totalMs: 50_000,
                remainingMs: 40_000,
              },
              counter: [
                makeItem("raw_salmon", "salmon", false),
                makeItem("fresh_garlic", "garlic", false),
                makeItem("wrong_cheese", "cheese", false),
              ],
            }
          : p
      ),
    };

    // Cannot plate an unneeded ingredient
    const wrongCheck = BistroPassModule.validateAction(state, "chef_1", {
      type: "PLATE_INGREDIENT",
      itemId: "wrong_cheese",
    });
    expect(wrongCheck.valid).toBe(false);

    // Cannot plate raw salmon when slot requiresPrep
    const needsPrepCheck = BistroPassModule.validateAction(state, "chef_1", {
      type: "PLATE_INGREDIENT",
      itemId: "raw_salmon",
    });
    expect(needsPrepCheck.valid).toBe(false);
    if (!needsPrepCheck.valid) {
      expect(needsPrepCheck.code).toBe("NEEDS_PREP");
    }

    // 1-tap Prep marks salmon as prepped!
    state = BistroPassModule.applyAction(state, "chef_1", {
      type: "PREP_INGREDIENT",
      itemId: "raw_salmon",
    }).state;
    expect(state.players[0]!.counter.find((c) => c.id === "raw_salmon")?.prepped).toBe(true);
    expect(state.players[0]!.stats.prepsDone).toBe(1);

    // Double-prepping is cleanly rejected
    expect(
      BistroPassModule.validateAction(state, "chef_1", {
        type: "PREP_INGREDIENT",
        itemId: "raw_salmon",
      }).valid
    ).toBe(false);

    // Plate prepped salmon + garlic -> Dish completes & triggers Wave 2 -> Wave 3 intermission!
    state = BistroPassModule.applyAction(state, "chef_1", {
      type: "PLATE_INGREDIENT",
      itemId: "raw_salmon",
    }).state;
    const dishRes = BistroPassModule.applyAction(state, "chef_1", {
      type: "PLATE_INGREDIENT",
      itemId: "fresh_garlic",
    });
    state = dishRes.state;

    expect(state.totalDishesServed).toBe(1);
    expect(state.comboStreak).toBe(1);
    expect(state.phase).toBe("WAVE_INTERMISSION");
    expect(dishRes.events.some((e) => e.type === "DISH_COMPLETED")).toBe(true);
    expect(dishRes.events.some((e) => e.type === "WAVE_COMPLETED")).toBe(true);

    // Ticking through intermission starts Wave 3 with fresh orders & 2 starting items each
    const tickRes = BistroPassModule.applyAction(state, "system", {
      type: "TICK",
      dtMs: WAVE_INTERMISSION_MS,
    });
    state = tickRes.state;
    expect(state.phase).toBe("SERVING");
    expect(state.wave).toBe(3);
    expect(tickRes.events.some((e) => e.type === "WAVE_STARTED")).toBe(true);
    expect(state.players.every((p) => p.counter.length === 2)).toBe(true);
  });

  it("anti-softlock spawner drops missing needed ingredients onto other chefs' counters", () => {
    const base = BistroPassModule.createInitialState(makeChefs(4), { mode: "cozy" }, 123);
    // Wipe all counters so EVERY active order ingredient is in deficit
    let state: BistroState = {
      ...base,
      players: base.players.map((p) => ({ ...p, counter: [] })),
    };

    const allNeeded = new Set<IngredientId>();
    for (const p of state.players) {
      for (const s of p.activeOrder.slots) allNeeded.add(s.ingredientId);
    }

    // Tick 12 seconds (24 x 500ms)
    let spawnedCount = 0;
    let fragmentedDrops = 0;
    for (let i = 0; i < 24; i++) {
      const res = BistroPassModule.applyAction(state, "system", {
        type: "TICK",
        dtMs: 500,
      });
      for (const ev of res.events) {
        if (ev.type === "ITEM_SPAWNED") {
          spawnedCount++;
          expect(allNeeded.has(ev.ingredientId)).toBe(true);
          const recipient = state.players.find((p) => p.userId === ev.playerId)!;
          const recipientNeedsIt = recipient.activeOrder.slots.some(
            (s) => !s.filled && s.ingredientId === ev.ingredientId
          );
          if (!recipientNeedsIt) fragmentedDrops++;
        }
      }
      state = res.state;
    }

    expect(spawnedCount).toBeGreaterThanOrEqual(5);
    expect(fragmentedDrops).toBeGreaterThanOrEqual(4);
  });

  it("deducts Hearts on expired orders and ends in Defeat at 0 Hearts", () => {
    const base = BistroPassModule.createInitialState(makeChefs(2), { mode: "chaos" }, 555);
    // Force chef_1's order to expire in 500ms with 1 Heart left
    let state: BistroState = {
      ...base,
      hearts: 2,
      comboStreak: 4,
      players: base.players.map((p, idx) =>
        idx === 0
          ? { ...p, activeOrder: { ...p.activeOrder, remainingMs: 500 } }
          : { ...p, activeOrder: { ...p.activeOrder, remainingMs: 40_000 } }
      ),
    };

    const exp1 = BistroPassModule.applyAction(state, "system", {
      type: "TICK",
      dtMs: 500,
    });
    state = exp1.state;
    expect(state.hearts).toBe(1);
    expect(state.comboStreak).toBe(0);
    expect(state.ordersExpired).toBe(1);
    expect(state.phase).toBe("SERVING");
    expect(exp1.events.some((e) => e.type === "ORDER_EXPIRED")).toBe(true);

    // Expire final Heart -> Defeat!
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0 ? { ...p, activeOrder: { ...p.activeOrder, remainingMs: 500 } } : p
      ),
    };
    const exp2 = BistroPassModule.applyAction(state, "system", {
      type: "TICK",
      dtMs: 500,
    });
    state = exp2.state;
    expect(state.hearts).toBe(0);
    expect(state.phase).toBe("FINISHED");
    expect(state.outcome).toBe("defeat");
    expect(state.michelinStars).toBe(0);
    expect(BistroPassModule.isGameCompleted(state)).toBe(true);
    expect(BistroPassModule.getResults(state)?.players.every((p) => !p.isWinner)).toBe(true);
  });

  it("computes shortest circular supply direction accurately around a 6-chef ring", () => {
    const base = BistroPassModule.createInitialState(makeChefs(6), {}, 333);
    // Give every chef clean custom orders to test exact ring distances from chef_1 (index 0):
    // chef_2 (idx 1) = 1 hop right; chef_3 (idx 2) = 2 hops right;
    // chef_4 (idx 3) = 3 hops either way; chef_5 (idx 4) = 2 hops left; chef_6 (idx 5) = 1 hop left!
    const customOrders: IngredientId[] = [
      "tomato", // idx 0 (self)
      "basil", // idx 1 (1 right)
      "cheese", // idx 2 (2 right)
      "salmon", // idx 3 (3 both ways)
      "pasta", // idx 4 (2 left)
      "bread", // idx 5 (1 left)
    ];

    const players = base.players.map((p, idx) => ({
      ...p,
      counter: idx === 1 ? [makeItem("c1", "egg"), makeItem("c2", "egg")] : [],
      activeOrder: {
        ...p.activeOrder,
        slots: [
          {
            slotIndex: 0,
            ingredientId: customOrders[idx]!,
            requiresPrep: idx === 0,
            filled: false,
          },
        ],
      },
    }));

    // Self match needing prep
    const selfHint = findShortestSupplyDirection(players, "chef_1", "tomato", false);
    expect(selfHint.direction).toBe("self");
    expect(selfHint.needsPrepForSelf).toBe(true);
    expect(selfHint.hops).toBe(0);

    // 1 hop right (chef_2)
    const right1 = findShortestSupplyDirection(players, "chef_1", "basil");
    expect(right1.direction).toBe("right");
    expect(right1.hops).toBe(1);
    expect(right1.targetUserId).toBe("chef_2");

    // 2 hops right (chef_3)
    const right2 = findShortestSupplyDirection(players, "chef_1", "cheese");
    expect(right2.direction).toBe("right");
    expect(right2.hops).toBe(2);

    // 2 hops left (chef_5)
    const left2 = findShortestSupplyDirection(players, "chef_1", "pasta");
    expect(left2.direction).toBe("left");
    expect(left2.hops).toBe(2);

    // 1 hop left (chef_6)
    const left1 = findShortestSupplyDirection(players, "chef_1", "bread");
    expect(left1.direction).toBe("left");
    expect(left1.hops).toBe(1);

    // Equidistant opposite (chef_4, 3 hops both ways): chef_6 (left, 0 items) is less crowded than chef_2 (right, 2 items) -> left!
    const opposite = findShortestSupplyDirection(players, "chef_1", "salmon");
    expect(opposite.direction).toBe("left");
    expect(opposite.hops).toBe(3);

    // Unneeded ingredient -> none
    const none = findShortestSupplyDirection(players, "chef_1", "cocoa");
    expect(none.direction).toBe("none");
  });

  it("handles Kitchen Shouts with deterministic expiration and rejects TICK from client schema", () => {
    // Client schema strictly rejects TICK
    expect(
      BistroClientActionSchema.safeParse({ type: "TICK", dtMs: 500 }).success
    ).toBe(false);

    let state = BistroPassModule.createInitialState(makeChefs(3), {}, 88);
    const res = BistroPassModule.applyAction(state, "chef_1", {
      type: "SHOUT",
      shoutKey: "need_ingredient",
      ingredientId: "tomato",
    });
    state = res.state;
    expect(state.players[0]!.activeShout?.text).toContain("Tomato");
    expect(res.events[0]!.type).toBe("CHEF_SHOUT");

    // Still visible before expiry
    state = BistroPassModule.applyAction(state, "system", {
      type: "TICK",
      dtMs: SHOUT_DURATION_MS - 500,
    }).state;
    expect(state.players[0]!.activeShout).not.toBeNull();

    // Auto-expires once elapsedMs >= expiresAtMs
    state = BistroPassModule.applyAction(state, "system", {
      type: "TICK",
      dtMs: 500,
    }).state;
    expect(state.players[0]!.activeShout).toBeNull();
  });

  it("awards 1–3 Michelin Stars by remaining Hearts and exposes display state & timeout tick", () => {
    expect(computeMichelinStars("victory", 5)).toBe(3);
    expect(computeMichelinStars("victory", 4)).toBe(3);
    expect(computeMichelinStars("victory", 3)).toBe(2);
    expect(computeMichelinStars("victory", 2)).toBe(2);
    expect(computeMichelinStars("victory", 1)).toBe(1);
    expect(computeMichelinStars("defeat", 0)).toBe(0);

    const state = BistroPassModule.createInitialState(makeChefs(4), {}, 404);
    const display = BistroPassModule.getDisplayState(state);
    expect(display.wave).toBe(1);
    expect(display.hearts).toBe(5);
    expect(display.waveDishTarget).toBe(6);

    const ticked = BistroPassModule.onTurnTimeout(state).state;
    expect(ticked.elapsedMs).toBe(1000);
  });

  it("wins full 3-wave cooperative AI Sous-Chef Bot matches across 2p, 4p, 6p, and 8p in Cozy & Chaos modes", () => {
    const scenarios: Array<{ count: number; mode: BistroMode; seed: number }> = [
      { count: 2, mode: "cozy", seed: 1001 },
      { count: 4, mode: "cozy", seed: 2002 },
      { count: 4, mode: "chaos", seed: 3003 },
      { count: 6, mode: "cozy", seed: 4004 },
      { count: 8, mode: "cozy", seed: 5005 },
    ];

    for (const sc of scenarios) {
      let state = BistroPassModule.createInitialState(
        makeChefs(sc.count),
        { mode: sc.mode },
        sc.seed
      );

      let ticks = 0;
      const maxTicks = 600; // Up to 5 simulated minutes at 500ms/tick

      while (!BistroPassModule.isGameCompleted(state) && ticks < maxTicks) {
        // Every 500ms server tick
        state = BistroPassModule.applyAction(state, "system", {
          type: "TICK",
          dtMs: 500,
        }).state;
        ticks++;

        if (state.phase !== "SERVING") continue;

        // Every 2 ticks (~1s), each cooperative bot takes up to 1 action (realistic human-like cadence!)
        if (ticks % 2 === 0) {
          for (const p of state.players) {
            if (state.phase !== "SERVING") break;
            const pub = BistroPassModule.getPublicState(state);
            const priv = BistroPassModule.getPrivateState(state, p.userId);
            const act = pickBistroBotAction(
              pub,
              priv,
              p.userId,
              sc.seed + ticks * 37 + p.seatIndex
            );
            if (act) {
              const check = BistroPassModule.validateAction(state, p.userId, act);
              expect(check.valid).toBe(true);
              state = BistroPassModule.applyAction(state, p.userId, act).state;
            }
          }
        }
      }

      expect(BistroPassModule.isGameCompleted(state)).toBe(true);
      expect(state.outcome).toBe("victory");
      expect(state.wave).toBe(3);
      expect(state.michelinStars).toBeGreaterThanOrEqual(1);
      expect(state.mvpAwards.length).toBeGreaterThanOrEqual(2);

      const results = BistroPassModule.getResults(state);
      expect(results).not.toBeNull();
      expect(results!.players).toHaveLength(sc.count);
      expect(results!.players.every((p) => p.isWinner)).toBe(true);
    }
  });

  it("rejects client-injected TICK actions, unknown shouts, and invalid pass directions", () => {
    const state = BistroPassModule.createInitialState(makeChefs(3), {}, 515);

    expect(
      BistroPassModule.validateAction(state, "chef_1", {
        type: "TICK",
        dtMs: 1000,
      }).valid
    ).toBe(false);

    expect(
      BistroPassModule.validateAction(state, "chef_1", {
        type: "SHOUT",
        shoutKey: "bad_key" as never,
      }).valid
    ).toBe(false);

    expect(
      BistroPassModule.validateAction(state, "chef_1", {
        type: "SHOUT",
        shoutKey: "need_ingredient",
        ingredientId: "unicorn_dust" as never,
      }).valid
    ).toBe(false);

    const itemId = state.players[0]!.counter[0]!.id;
    expect(
      BistroPassModule.validateAction(state, "chef_1", {
        type: "PASS_INGREDIENT",
        itemId,
        direction: "up" as never,
      }).valid
    ).toBe(false);
  });
});
