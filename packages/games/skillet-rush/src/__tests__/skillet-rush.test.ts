import { describe, expect, it } from "vitest";
import {
  CUISINE_PACK_IDS,
  KITCHEN_ARCHETYPES,
  PREVIEW_DURATION_MS,
  SkilletClientActionSchema,
  SkilletRushModule,
  computeSkilletBotActions,
  generateKitchenLayout,
  getTileAt,
  tileIndex,
  kitchenView,
  type SkilletEvent,
  type SkilletState,
} from "../index.js";

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    userId: `chef_${i + 1}`,
    displayName: `Chef ${i + 1}`,
    seatIndex: i,
  }));
}

function advanceMs(state: SkilletState, totalMs: number, stepMs = 100): SkilletState {
  let cur = state;
  let rem = totalMs;
  while (rem > 0 && cur.phase !== "FINISHED") {
    const dt = Math.min(stepMs, rem);
    cur = SkilletRushModule.applyAction(cur, "system", { type: "TICK", dtMs: dt }).state;
    rem -= dt;
  }
  return cur;
}

describe("Skillet Rush — Procedural Generator & Fairness", () => {
  it("generates reachable, valid kitchens for all 6 archetypes x 4 cuisines in Co-op", () => {
    let seed = 1001;
    for (const archetype of KITCHEN_ARCHETYPES) {
      for (const cuisine of CUISINE_PACK_IDS) {
        const res = generateKitchenLayout(
          {
            mode: "coop",
            shiftSeconds: 180,
            archetypeOverride: archetype,
            cuisineOverride: cuisine,
          },
          2,
          seed++
        );
        expect(res.width).toBe(12);
        expect(res.height).toBe(8);
        expect(res.tiles.length).toBe(96);
        expect(res.tiles.some((t) => t.kind === "serve")).toBe(true);
        expect(res.tiles.some((t) => t.kind === "sink")).toBe(true);
        expect(res.tiles.some((t) => t.kind === "plate_return")).toBe(true);
        expect(res.tiles.some((t) => t.kind === "trash")).toBe(true);
        expect(res.tiles.some((t) => t.kind === "extinguisher_stand")).toBe(true);
        expect(res.tiles.filter((t) => t.kind === "chop_board").length).toBe(2);
        expect(res.metrics.starThresholds[0]).toBeLessThan(res.metrics.starThresholds[1]);
        expect(res.metrics.starThresholds[1]).toBeLessThan(res.metrics.starThresholds[2]);
        expect(res.metrics.seedCode).toMatch(/^SR-[A-Z2-9]{4}$/);
      }
    }
  });

  it("generates identically mirrored Red & Blue kitchens and identical order queues in Mirrored Versus", () => {
    const state = SkilletRushModule.createInitialState(
      makePlayers(4),
      { mode: "versus", shiftSeconds: 120, archetypeOverride: "conveyor_hall", cuisineOverride: "burgers" },
      424242
    );
    expect(state.width).toBe(21);
    expect(state.height).toBe(8);

    // Every tile in Red kitchen (x=0..9) must match its exact mirror in Blue kitchen (x=20-x)
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < 10; x++) {
        const redTile = state.tiles[tileIndex(21, x, y)]!;
        const blueTile = state.tiles[tileIndex(21, 20 - x, y)]!;
        expect(redTile.team).toBe("red");
        expect(blueTile.team).toBe("blue");
        const expectedKind =
          redTile.kind === "conveyor_e"
            ? "conveyor_w"
            : redTile.kind === "conveyor_w"
              ? "conveyor_e"
              : redTile.kind;
        expect(blueTile.kind).toBe(expectedKind);
        expect(blueTile.crateIngredient).toBe(redTile.crateIngredient);
      }
    }

    // Advance past Preview -> both teams receive identical initial orders!
    const started = advanceMs(state, PREVIEW_DURATION_MS + 100);
    expect(started.phase).toBe("SHIFT");
    expect(started.teams.red!.orders.map((o) => o.recipeId)).toEqual(
      started.teams.blue!.orders.map((o) => o.recipeId)
    );
  });

  it("reproduces the exact same layout and seed code when replaying with seedOverride", () => {
    const a = SkilletRushModule.createInitialState(
      makePlayers(2),
      { mode: "coop", shiftSeconds: 120, seedOverride: 777888 },
      111
    );
    const b = SkilletRushModule.createInitialState(
      makePlayers(2),
      { mode: "coop", shiftSeconds: 120, seedOverride: 777888 },
      999
    );
    expect(a.metrics.seedCode).toBe(b.metrics.seedCode);
    expect(a.metrics.archetype).toBe(b.metrics.archetype);
    expect(a.metrics.cuisine).toBe(b.metrics.cuisine);
    expect(a.tiles.map((t) => `${t.kind}:${t.crateIngredient ?? ""}`)).toEqual(
      b.tiles.map((t) => `${t.kind}:${t.crateIngredient ?? ""}`)
    );
  });
});

describe("Skillet Rush — Core Mechanics, Fire, Throwing, Twists & Security", () => {
  it("rejects TICK from client players and enforces Zod client action schema", () => {
    const state = SkilletRushModule.createInitialState(makePlayers(2), { mode: "coop", shiftSeconds: 120 }, 99);
    const check = SkilletRushModule.validateAction(state, "chef_1", { type: "TICK", dtMs: 100 });
    expect(check.valid).toBe(false);
    expect(SkilletClientActionSchema.safeParse({ type: "TICK", dtMs: 100 }).success).toBe(false);
    expect(SkilletClientActionSchema.safeParse({ type: "INPUT", moveX: 1, moveY: 0 }).success).toBe(true);
    expect(SkilletClientActionSchema.safeParse({ type: "INPUT", moveX: 99, moveY: 0 }).success).toBe(false);
  });

  it("supports throwing raw ingredients forward and dashing with cooldown", () => {
    let state = SkilletRushModule.createInitialState(
      makePlayers(2),
      { mode: "coop", shiftSeconds: 120, cuisineOverride: "burgers" },
      12345
    );
    state = advanceMs(state, PREVIEW_DURATION_MS + 100);
    // Give chef_1 a raw lettuce and face toward open floor
    state.chefs[0]!.held = { kind: "ingredient", ingredientId: "lettuce", state: "raw", chopProgress: 0 };
    state.chefs[0]!.facingX = 1;
    state.chefs[0]!.facingY = 0;

    const thrown = SkilletRushModule.applyAction(state, "chef_1", { type: "ACTION_TAP" });
    expect(thrown.state.chefs[0]!.held).toBeNull();
    expect(thrown.state.projectiles.length).toBe(1);
    expect(thrown.events.some((e) => e.type === "ITEM_THROWN")).toBe(true);

    // Advance until projectile settles
    const settled = advanceMs(thrown.state, 600);
    expect(settled.projectiles.length).toBe(0);

    // Dash test
    const dashed = SkilletRushModule.applyAction(settled, "chef_1", { type: "DASH" }).state;
    expect(dashed.chefs[0]!.dashRemainingMs).toBeGreaterThan(0);
    expect(dashed.chefs[0]!.dashCooldownMs).toBeGreaterThan(0);
  });

  it("ignites overcooked stove cookware and allows extinguishing with Fire Extinguisher", () => {
    let state = SkilletRushModule.createInitialState(
      makePlayers(2),
      { mode: "coop", shiftSeconds: 120, cuisineOverride: "burgers" },
      54321
    );
    state = advanceMs(state, PREVIEW_DURATION_MS + 100);

    const stove = state.tiles.find((t) => t.kind === "stove" && t.item?.kind === "cookware")!;
    if (stove.item?.kind === "cookware") {
      stove.item.contents = [{ ingredientId: "patty", state: "chopped" }];
      stove.item.cookProgress = 0.99;
    }

    // Overcook past grace period -> fire ignites!
    state = advanceMs(state, 8200);
    const burnedStove = getTileAt(state, stove.x, stove.y)!;
    expect(burnedStove.onFire).toBe(true);

    // Position chef_1 adjacent to stove holding extinguisher and hold action to put it out
    const adjFloor = state.tiles.find(
      (t) => t.kind === "floor" && Math.abs(t.x - stove.x) + Math.abs(t.y - stove.y) === 1
    )!;
    state.chefs[0]!.x = adjFloor.x + 0.5;
    state.chefs[0]!.y = adjFloor.y + 0.5;
    state.chefs[0]!.facingX = Math.sign(stove.x - adjFloor.x);
    state.chefs[0]!.facingY = Math.sign(stove.y - adjFloor.y);
    state.chefs[0]!.held = { kind: "extinguisher" };
    state = SkilletRushModule.applyAction(state, "chef_1", {
      type: "INPUT",
      moveX: 0,
      moveY: 0,
      holdingAction: true,
    }).state;
    state = advanceMs(state, 2000);

    expect(getTileAt(state, stove.x, stove.y)!.onFire).toBe(false);
    expect(state.chefs[0]!.firesExtinguished).toBe(1);
  });

  it("activates the halfway Mid-Match Twist cleanly and completes the shift at 0:00", () => {
    let state = SkilletRushModule.createInitialState(
      makePlayers(2),
      { mode: "coop", shiftSeconds: 120, cuisineOverride: "soups" },
      8888
    );
    state = advanceMs(state, PREVIEW_DURATION_MS + 100);
    expect(state.twistActive).toBe(false);

    state = advanceMs(state, 61000);
    expect(state.twistActive).toBe(true);

    state = advanceMs(state, 62000);
    expect(state.phase).toBe("FINISHED");
    expect(state.outcome).not.toBeNull();
  });
});

describe("Skillet Rush — Automated AI Sous-Chef Bot Full Matches", () => {
  it("bots cook, chop, plate, wash, and serve dishes to score tips in Co-op across all 4 cuisines", () => {
    for (const [idx, cuisine] of CUISINE_PACK_IDS.entries()) {
      let state = SkilletRushModule.createInitialState(
        makePlayers(2),
        { mode: "coop", shiftSeconds: 120, cuisineOverride: cuisine },
        3000 + idx * 17
      );
      state = advanceMs(state, PREVIEW_DURATION_MS + 100);

      // Run 75 seconds of simulated bot cooking at 125ms ticks
      for (let step = 0; step < 600 && state.phase === "SHIFT"; step++) {
        if (step % 2 === 0) {
          for (const chef of state.chefs) {
            const actions = computeSkilletBotActions(state, chef.userId);
            for (const act of actions) {
              if (SkilletRushModule.validateAction(state, chef.userId, act).valid) {
                state = SkilletRushModule.applyAction(state, chef.userId, act).state;
              }
            }
          }
        }
        state = SkilletRushModule.applyAction(state, "system", { type: "TICK", dtMs: 125 }).state;
      }

      expect(state.teams.coop!.dishesServed).toBeGreaterThanOrEqual(1);
      expect(state.teams.coop!.score).toBeGreaterThan(0);
    }
  });

  it("runs a complete 2v2 Mirrored Versus bot match cleanly to FINISHED with synchronized scoring", () => {
    let state = SkilletRushModule.createInitialState(
      makePlayers(4),
      { mode: "versus", shiftSeconds: 120, cuisineOverride: "burgers" },
      9191
    );
    state = advanceMs(state, PREVIEW_DURATION_MS + 100);

    for (let step = 0; step < 1050 && state.phase !== "FINISHED"; step++) {
      if (step % 2 === 0 && state.phase === "SHIFT") {
        for (const chef of state.chefs) {
          const actions = computeSkilletBotActions(state, chef.userId);
          for (const act of actions) {
            if (SkilletRushModule.validateAction(state, chef.userId, act).valid) {
              state = SkilletRushModule.applyAction(state, chef.userId, act).state;
            }
          }
        }
      }
      state = SkilletRushModule.applyAction(state, "system", { type: "TICK", dtMs: 125 }).state;
    }

    expect(state.phase).toBe("FINISHED");
    expect(state.outcome).not.toBeNull();
    expect(state.teams.red!.dishesServed + state.teams.blue!.dishesServed).toBeGreaterThanOrEqual(2);
  });

  it("supports contextual tile pings, 1-tap order claiming, and role tags during Preview and Shift", () => {
    let state = SkilletRushModule.createInitialState(
      makePlayers(2),
      { mode: "coop", shiftSeconds: 120, cuisineOverride: "burgers" },
      4242
    );
    const p1 = state.chefs[0]!.userId;

    // Role tag during Preview
    let res = SkilletRushModule.applyAction(state, p1, { type: "SET_ROLE", role: "grill" });
    state = res.state;
    expect(state.chefs[0]!.roleTag).toBe("grill");

    // Toggle same role off cleanly
    res = SkilletRushModule.applyAction(state, p1, { type: "SET_ROLE", role: "grill" });
    state = res.state;
    expect(state.chefs[0]!.roleTag).toBeNull();

    // Contextual ping on a crate during Preview
    const crateTile = state.tiles.find((t) => t.kind === "crate")!;
    res = SkilletRushModule.applyAction(state, p1, {
      type: "PING_TILE",
      x: crateTile.x,
      y: crateTile.y,
    });
    state = res.state;
    expect(state.pings.length).toBe(1);
    expect(state.pings[0]!.label).toMatch(/^Grab /);
    expect(state.pings[0]!.urgent).toBe(false);

    // Urgent ping on a burning tile
    const stove = state.tiles.find((t) => t.kind === "stove")!;
    stove.onFire = true;
    res = SkilletRushModule.applyAction(state, p1, {
      type: "PING_TILE",
      x: stove.x,
      y: stove.y,
    });
    state = res.state;
    expect(state.pings.some((p) => p.urgent && p.label === "Put Fire Out!")).toBe(true);

    // Advance into SHIFT -> pings expire after PING_DURATION_MS & orders spawn for claiming
    state = advanceMs(state, PREVIEW_DURATION_MS + 200);
    expect(state.phase).toBe("SHIFT");
    expect(state.pings.length).toBe(0);

    const firstOrder = state.teams.coop!.orders[0]!;
    res = SkilletRushModule.applyAction(state, p1, {
      type: "CLAIM_ORDER",
      orderId: firstOrder.orderId,
    });
    state = res.state;
    expect(state.teams.coop!.orders[0]!.claimedByUserId).toBe(p1);

    // Clicking again releases claim
    res = SkilletRushModule.applyAction(state, p1, {
      type: "CLAIM_ORDER",
      orderId: firstOrder.orderId,
    });
    state = res.state;
    expect(state.teams.coop!.orders[0]!.claimedByUserId).toBeNull();
  });

  it("keeps versus coordination within the team in live updates and reconnect snapshots", () => {
    let state = advanceMs(SkilletRushModule.createInitialState(
      makePlayers(4), { mode: "versus", shiftSeconds: 180 }, 179
    ), PREVIEW_DURATION_MS + 200);
    const chef = state.chefs.find(c => c.team === "red")!;
    const tile = state.tiles.find(t => t.team === "red" && t.kind === "crate")!;
    const orderId = state.teams.red!.orders[0]!.orderId;
    const events: SkilletEvent[] = [];
    for (const action of [
      { type: "SET_ROLE", role: "grill" },
      { type: "SHOUT", key: "toss_here" },
      { type: "CLAIM_ORDER", orderId },
      { type: "PING_TILE", x: tile.x, y: tile.y },
    ] as const) {
      const result = SkilletRushModule.applyAction(state, chef.userId, action);
      state = result.state;
      events.push(...result.events);
    }

    const shared = SkilletRushModule.getPublicState(state);
    const messages = ["ROLE_SET", "CHEF_SHOUT", "ORDER_CLAIMED", "TILE_PINGED"];
    for (const viewer of ["blue", undefined] as const) {
      const view = kitchenView(shared, events, viewer);
      expect(view.events).toEqual([]);
      expect(view.publicState.recentEvents.some(e => messages.includes(e.type))).toBe(false);
      expect(view.publicState.pings).toEqual([]);
      expect(view.publicState.chefs.find(c => c.userId === chef.userId))
        .toMatchObject({ roleTag: null, shoutText: null });
      expect(view.publicState.teams.red!.orders[0])
        .toMatchObject({ claimedByUserId: null, claimedByName: null, claimedByColor: null });
    }
    const own = kitchenView(shared, events, "red");
    expect(own.events.map(e => e.type)).toEqual(messages);
    expect(own.publicState.pings).toHaveLength(1);
    expect(own.publicState.teams.red!.orders[0]!.claimedByUserId).toBe(chef.userId);
    expect(own.publicState.chefs.find(c => c.userId === chef.userId)?.roleTag).toBe("grill");
  });

  it("preserves custom café avatarConfig for human chefs and assigns valid café avatars to bots", () => {
    const customAvatar = {
      skinTone: "#E5AA7B",
      hairStyle: "ponytail" as const,
      hairColor: "#9E8BD6",
      topStyle: "hoodie" as const,
      topColor: "#D97C5E",
      topAccent: "#F7F1E5",
      bottomStyle: "skirt" as const,
      bottomColor: "#6B8EB8",
      shoeStyle: "boots" as const,
      shoeColor: "#44414B",
      accessory: "glasses" as const,
    };
    const state = SkilletRushModule.createInitialState(
      [
        { userId: "usr_human_1", displayName: "ChefMia", seatIndex: 0, avatarConfig: customAvatar },
        { userId: "bot_1", displayName: "Sous-Chef Bot", seatIndex: 1 },
      ],
      { mode: "coop", shiftSeconds: 120 },
      777
    );
    expect(state.chefs[0]!.avatarConfig).toEqual(customAvatar);
    expect(state.chefs[1]!.avatarConfig?.skinTone).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(state.chefs[1]!.avatarConfig?.hairStyle).toBeTruthy();
  });

  it("validates client-predicted (x, y, seq) movement without dropping short taps or allowing counter/speed cheats", () => {
    let state = advanceMs(
      SkilletRushModule.createInitialState(
        makePlayers(2),
        { mode: "coop", shiftSeconds: 180 },
        31415
      ),
      PREVIEW_DURATION_MS + 200
    );
    const chef = state.chefs[0]!;
    // Find two horizontally adjacent floor tiles so a 0.45-tile tap is guaranteed clear
    const floorTile = state.tiles.find(
      (t) =>
        t.kind === "floor" &&
        state.tiles.some((n) => n.kind === "floor" && n.x === t.x + 1 && n.y === t.y)
    )!;
    chef.x = floorTile.x + 0.5;
    chef.y = floorTile.y + 0.5;
    chef.moveBudgetTiles = 1.5;

    // Move +0.42 tiles and stop immediately before any TICK fires
    const targetX = chef.x + 0.42;
    state = SkilletRushModule.applyAction(state, chef.userId, {
      type: "INPUT",
      moveX: 1,
      moveY: 0,
      holdingAction: false,
      x: targetX,
      y: chef.y,
      seq: 1,
    }).state;
    state = SkilletRushModule.applyAction(state, chef.userId, {
      type: "INPUT",
      moveX: 0,
      moveY: 0,
      holdingAction: false,
      x: targetX,
      y: chef.y,
      seq: 2,
    }).state;

    const updated = state.chefs.find((c) => c.userId === chef.userId)!;
    expect(updated.x).toBeCloseTo(targetX, 2);
    expect(updated.facingX).toBe(1);
    expect(SkilletRushModule.getPrivateState(state, chef.userId).lastAckSeq).toBe(2);

    // Speedhack / wall-jump attempt (+15 tiles) must be clamped by budget & counters
    state = SkilletRushModule.applyAction(state, chef.userId, {
      type: "INPUT",
      moveX: 1,
      moveY: 0,
      holdingAction: false,
      x: targetX + 15,
      y: chef.y,
      seq: 3,
    }).state;
    const afterCheat = state.chefs.find((c) => c.userId === chef.userId)!;
    expect(afterCheat.x - updated.x).toBeLessThanOrEqual(1.15);
  });

  it("rejects NaN/Infinity movement inputs, non-finite ticks, invalid shouts, and invalid ping/role payloads", () => {
    const state = SkilletRushModule.createInitialState(makePlayers(2), { mode: "coop", shiftSeconds: 120 }, 616);

    expect(
      SkilletRushModule.validateAction(state, "system", {
        type: "TICK",
        dtMs: Number.NaN,
      }).valid
    ).toBe(false);

    expect(
      SkilletRushModule.validateAction(state, "chef_1", {
        type: "INPUT",
        moveX: Number.NaN,
        moveY: 0,
      }).valid
    ).toBe(false);

    expect(
      SkilletRushModule.validateAction(state, "chef_1", {
        type: "INPUT",
        moveX: 1,
        moveY: 0,
        x: Number.POSITIVE_INFINITY,
        y: 2,
      }).valid
    ).toBe(false);

    expect(
      SkilletRushModule.validateAction(state, "chef_1", {
        type: "SHOUT",
        key: "__proto__" as never,
      }).valid
    ).toBe(false);

    expect(
      SkilletRushModule.validateAction(state, "chef_1", {
        type: "PING_TILE",
        x: 1.5,
        y: 2,
      }).valid
    ).toBe(false);

    expect(
      SkilletRushModule.validateAction(state, "chef_1", {
        type: "SET_ROLE",
        role: "admin" as never,
      }).valid
    ).toBe(false);
  });
});
