import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  CALLOUT_EMOTES,
  CROWD_ANTI_CAMP_REPEAT_MS,
  CROWD_ANTI_CAMP_THRESHOLD_MS,
  CROWD_CALLOUT_COOLDOWN_MS,
  CROWD_CALLOUT_FREEZE_MS,
  CROWD_CALLOUT_RADIUS,
  CROWD_CAPTURE_TIME_BONUS_MS,
  CROWD_CAPTURE_TIME_CAP_OVERAGE_MS,
  CROWD_DEFAULT_HUNT_SECONDS,
  CROWD_HEAD_START_MS,
  CROWD_MAP_TIERS,
  CROWD_MAX_STRIKES,
  CROWD_MIN_ACTOR_SEPARATION,
  CROWD_ROUND_END_MS,
  CROWD_SPRINT_TRAIL_MS,
  CROWD_TASKS_PER_HIDER,
  CROWD_TASK_POINTS,
  CROWD_TASK_REQUIRED_MS,
  CROWD_VENUE_LIST,
  CrowdHuntModule,
  computeCrowdBotActions,
  computeMapTier,
  computeScaledHuntSeconds,
  computeScaledNpcCount,
  computeSeekerCount,
  computeSeekerMaxHearts,
  findVenuePath,
  getCrowdVenue,
  getVenueTile,
  isVenueTileSolid,
  type CrowdHuntState,
  type CrowdVenueMap,
} from "../index.js";

function isWalkableCenter(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  options: { allowGuardGate: boolean; insideJail: boolean }
): boolean {
  const r = 0.28;
  for (const [ox, oy] of [
    [-r, -r],
    [r, -r],
    [-r, r],
    [r, r],
  ] as const) {
    const kind = getVenueTile(venue, Math.floor(x + ox), Math.floor(y + oy));
    if (isVenueTileSolid(kind, options)) return false;
  }
  return true;
}

function advanceToHunting(state: CrowdHuntState): CrowdHuntState {
  let s = state;
  for (let i = 0; i < 40 && s.phase === "HEAD_START"; i++) {
    s = CrowdHuntModule.applyAction(s, "system", { type: "TICK", dtMs: 200 }).state;
  }
  return s;
}

function makePlayers(count: number): GamePlayerSeed[] {
  return Array.from({ length: count }, (_, i) => ({
    userId: `u_${i + 1}`,
    displayName: `Player ${i + 1}`,
    seatIndex: i,
  }));
}

describe("CrowdHuntModule — Venues, Anti-Cheat, Strikes, Jail & 3-Round Rotation", () => {
  it("validates all 4 multi-room venues have reachable activity spots, guard posts, and jail cells", () => {
    for (const venueId of CROWD_VENUE_LIST) {
      const venue = getCrowdVenue(venueId);
      expect(venue.cols).toBe(28);
      expect(venue.rows).toBe(18);
      expect(venue.jailSpawns.length).toBeGreaterThanOrEqual(8);
      expect(venue.guardSpawns.length).toBeGreaterThanOrEqual(4);
      expect(venue.activitySpots.length).toBeGreaterThanOrEqual(24);

      // Verify Guard Post can reach EVERY activity spot once the gate opens!
      const start = venue.guardSpawns[0]!;
      for (const spot of venue.activitySpots) {
        const path = findVenuePath(venue, start.x, start.y, spot.x, spot.y, true);
        expect(
          path.length,
          `${venueId} spot ${spot.id} (${spot.x},${spot.y}) must be reachable from Guard Post`
        ).toBeGreaterThan(0);
      }
    }
  });

  it.each(CROWD_VENUE_LIST)("%s has connected two-tile lanes even during head start", (id) => {
    const venue = getCrowdVenue(id);
    const { cols, tiles } = venue;
    const publicFloor = new Set(tiles.flatMap((tile, i) =>
      tile === "floor" || tile === "patio" || tile === "carpet" ? [i] : []
    ));

    // Opposing walls in a one-tile aisle leave only 1 - 2 * 0.28 = 0.44
    // between centres, below the 0.62 needed to pass a stationary guest.
    // Flood connected 2x2 squares, requiring overlap along an entire edge.
    const square = [0, 1, cols, cols + 1];
    const origins = new Set([...publicFloor].filter(i => square.every(d => publicFloor.has(i + d))));
    const queue = [...origins].slice(0, 1);
    const covered = new Set<number>();
    origins.delete(queue[0]!);
    for (const i of queue) {
      for (const d of square) covered.add(i + d);
      for (const d of [-1, 1, -cols, cols]) if (origins.delete(i + d)) queue.push(i + d);
    }
    const narrow = [...publicFloor].filter(i => !covered.has(i));
    expect(narrow.map(i => [i % cols, Math.floor(i / cols)])).toEqual([]);

    // The closed post cannot double as a shortcut around a blocked corridor.
    const guard = venue.guardSpawns[0]!;
    const spot = venue.activitySpots[0]!;
    expect(findVenuePath(venue, guard.x, guard.y, spot.x, spot.y, false)).toHaveLength(0);
  });

  it.each(CROWD_VENUE_LIST)("%s stays connected with every stop taken and one extra blocker", (id) => {
    const venue = getCrowdVenue(id);
    const { cols, tiles } = venue;
    const stops = [...venue.activitySpots, ...venue.restSpots];
    const taken = new Set(stops.map(p => Math.floor(p.y) * cols + Math.floor(p.x)));
    expect(taken.size).toBe(stops.length);
    expect(taken.size).toBeGreaterThan(venue.npcCount + 8 - computeSeekerCount(8));
    const floor = tiles.flatMap((tile, i) =>
      tile === "floor" || tile === "patio" || tile === "carpet" ? [i] : []
    );
    const free = floor.filter(i => !taken.has(i));
    const steps = [-1, 1, -cols, cols];
    for (const i of taken) {
      expect(floor).toContain(i);
      // Every activity still has an approach if another guest takes one side.
      expect(steps.filter(d => free.includes(i + d)).length).toBeGreaterThanOrEqual(2);
    }
    for (const blocker of free) {
      const remaining = new Set(free);
      remaining.delete(blocker);
      const start = free[0] === blocker ? free[1]! : free[0]!;
      remaining.delete(start);
      const queue = [start];
      for (const i of queue) {
        for (const d of steps) if (remaining.delete(i + d)) queue.push(i + d);
      }
      expect(remaining.size, `blocked by (${blocker % cols}, ${Math.floor(blocker / cols)})`).toBe(0);
    }
  });

  it.each(CROWD_VENUE_LIST)("%s keeps guests circulating when all activity spots start occupied", (id) => {
    const venue = getCrowdVenue(id);
    let state = CrowdHuntModule.createInitialState(makePlayers(8), { venueOverride: id }, 1101);
    const starts = state.npcs;
    const moved = new Set<string>();
    const guests = [...starts, ...state.players.filter(p => p.role === "hider")];
    const tiles = new Set(guests.map(g => `${g.x},${g.y}`));
    expect(tiles.size).toBe(guests.length);
    for (const spot of venue.activitySpots) expect(tiles.has(`${spot.x},${spot.y}`)).toBe(true);

    for (let tick = 0; tick < 350; tick++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 100 }).state;
      const destinations = new Set<number>();
      for (const [i, npc] of state.npcs.entries()) {
        const start = starts[i]!;
        if (Math.hypot(start.x - npc.x, start.y - npc.y) > 0.5) moved.add(npc.actorId);
        const end = npc.path.at(-1);
        if (end) {
          const key = Math.floor(end.y) * venue.cols + Math.floor(end.x);
          if (destinations.has(key)) throw new Error(`Two guests heading for ${end.x},${end.y}`);
          destinations.add(key);
        }
        if (!isWalkableCenter(venue, npc.x, npc.y, { allowGuardGate: false, insideJail: false })) {
          throw new Error(`Guest entered a solid tile at ${npc.x},${npc.y}`);
        }
      }
    }
    expect(moved.size).toBe(state.npcs.length);
  });

  it.each([
    ["grand-bistro", "gb_hall1", -1],
    ["sunlit-library", "sl_st8", 1],
    ["night-market", "nm_fp2", -1],
    ["art-gallery", "ag_e1", -1],
  ] as const)("lets a hider walk past a stationary guest in %s", (id, spotId, side) => {
    const venue = getCrowdVenue(id);
    const spot = venue.activitySpots.find(s => s.id === spotId)!;
    let state = CrowdHuntModule.createInitialState(makePlayers(2), { venueOverride: id }, 623);
    const hider = state.players.find(p => p.role === "hider")!;
    const laneY = spot.y + side * 0.75;
    state = {
      ...state,
      npcs: [{
        ...state.npcs[0]!, x: spot.x, y: spot.y, activity: spot.activity,
        state: "activity", stateTimerMs: 5000, activitySpotId: spot.id,
      }],
      players: state.players.map(p => p === hider
        ? { ...p, x: spot.x - 2, y: laneY, activity: "none", activitySpotId: null }
        : p),
    };
    state = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "MOVE_INPUT", dx: 1, dy: 0, sprint: false,
    }).state;
    for (let step = 0; step < 13; step++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 100 }).state;
      const player = state.players.find(p => p.userId === hider.userId)!;
      expect(Math.hypot(player.x - spot.x, player.y - spot.y)).toBeGreaterThanOrEqual(CROWD_MIN_ACTOR_SEPARATION);
      expect(isWalkableCenter(venue, player.x, player.y, { allowGuardGate: false, insideJail: false })).toBe(true);
    }
    expect(state.players.find(p => p.userId === hider.userId)!.x).toBeGreaterThan(spot.x + 2);
    expect(state.npcs[0]).toMatchObject({ x: spot.x, y: spot.y, activitySpotId: spot.id });
  });

  it("reroutes a walking guest when a hider blocks an intermediate waypoint", () => {
    let state = CrowdHuntModule.createInitialState(makePlayers(2), { venueOverride: "grand-bistro" }, 623);
    const blocked = { x: 4.5, y: 6.5 };
    state.players = state.players.map(p => p.role === "hider"
      ? { ...p, ...blocked, activity: "wave", activitySpotId: null }
      : p);
    state.npcs = [{
      ...state.npcs[0]!, x: 3.5, y: 6.5, state: "stroll", stateTimerMs: 0,
      path: [blocked, { x: 5.5, y: 6.5 }], targetSpotId: null, activitySpotId: null, activity: "none",
    }];

    for (let tick = 0; tick < 15; tick++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 100 }).state;
      const npc = state.npcs[0]!;
      expect(state.players.find(p => p.role === "hider")).toMatchObject(blocked);
      expect(Math.hypot(npc.x - blocked.x, npc.y - blocked.y)).toBeGreaterThanOrEqual(CROWD_MIN_ACTOR_SEPARATION);
      if (tick === 10) {
        expect(npc.path.length).toBeGreaterThan(0);
        expect(npc.path).not.toContainEqual(blocked);
      }
    }
    const guest = state.npcs[0]!;
    expect(Math.hypot(guest.x - blocked.x, guest.y - blocked.y)).toBeGreaterThan(1);
  });

  it("never substitutes an innocent bystander when a tapped guest moves out of range", () => {
    const state = CrowdHuntModule.createInitialState(makePlayers(2), {}, 425);
    state.phase = "HUNTING";
    const seeker = state.players.find(p => p.role === "seeker")!;
    const target = state.players.find(p => p.role === "hider")!;
    target.x = seeker.x - 6;
    target.y = seeker.y;
    state.npcs[0]!.x = seeker.x;
    state.npcs[0]!.y = seeker.y;
    const tapped = CrowdHuntModule.applyAction(state, seeker.userId, {
      type: "CAPTURE", targetActorId: target.actorId,
    });
    expect(tapped.state.strikesRemaining).toBe(state.strikesRemaining);
    expect(tapped.state.players.some(p => p.jailed)).toBe(false);
    const nearest = CrowdHuntModule.applyAction(state, seeker.userId, { type: "CAPTURE" });
    expect(nearest.state.strikesRemaining).toBe(state.strikesRemaining - 1);
  });

  it("scales Seekers, Hearts, NPCs, and timers across 2-16 players and hides Hider identity in publicState", () => {
    expect(computeSeekerCount(2)).toBe(1);
    expect(computeSeekerCount(5)).toBe(1);
    expect(computeSeekerCount(6)).toBe(2);
    expect(computeSeekerCount(8)).toBe(2);
    expect(computeSeekerCount(9)).toBe(3);
    expect(computeSeekerCount(12)).toBe(3);
    expect(computeSeekerCount(13)).toBe(4);
    expect(computeSeekerCount(16)).toBe(4);

    expect(computeSeekerMaxHearts(2)).toBe(6);
    expect(computeSeekerMaxHearts(4)).toBe(7);
    expect(computeSeekerMaxHearts(5)).toBe(7);
    expect(computeSeekerMaxHearts(6)).toBe(6);
    expect(computeSeekerMaxHearts(16)).toBe(6);

    expect(computeScaledNpcCount(2)).toBe(18);
    expect(computeScaledNpcCount(4)).toBe(22);
    expect(computeScaledNpcCount(6)).toBe(26);
    expect(computeScaledNpcCount(9)).toBe(32);
    expect(computeScaledNpcCount(13)).toBe(38);

    expect(computeScaledHuntSeconds(2)).toBe(135);
    expect(computeScaledHuntSeconds(6)).toBe(150);
    expect(computeScaledHuntSeconds(9)).toBe(165);
    expect(computeScaledHuntSeconds(13)).toBe(180);

    const state = CrowdHuntModule.createInitialState(makePlayers(6), {}, 4242);
    expect(state.phase).toBe("HEAD_START");
    expect(state.players.filter((p) => p.role === "seeker")).toHaveLength(2);
    expect(state.players.filter((p) => p.role === "hider")).toHaveLength(4);
    expect(state.guestPool).toHaveLength(8);
    expect(state.npcs.length).toBe(26);
    expect(state.config.huntSeconds).toBe(150);

    // Anti-cheat check: free Hiders in getPublicState must have kind === "guest" and NO userId/displayName!
    const pub = CrowdHuntModule.getPublicState(state);
    const hiderIds = new Set(
      state.players.filter((p) => p.role === "hider").map((p) => p.userId)
    );
    for (const actor of pub.actors) {
      if (actor.kind === "guest") {
        expect(actor.userId).toBeUndefined();
        expect(actor.displayName).toBeUndefined();
        expect(actor.revealedRole).toBeUndefined();
      } else if (actor.kind === "seeker") {
        expect(hiderIds.has(actor.userId ?? "")).toBe(false);
      }
    }
  });

  it("deducts Strikes on false NPC arrests and awards the round to Hiders when Strikes reach 0", () => {
    let state = CrowdHuntModule.createInitialState(makePlayers(4), { maxStrikes: 3 }, 999);
    // Advance past 7s Head Start into HUNTING
    state = CrowdHuntModule.applyAction(state, "system", {
      type: "TICK",
      dtMs: CROWD_HEAD_START_MS,
    }).state;
    // Note: tick caps dtMs at 250ms per step for clean physics!
    for (let i = 0; i < 40 && state.phase === "HEAD_START"; i++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
    }
    expect(state.phase).toBe("HUNTING");

    const seeker = state.players.find((p) => p.role === "seeker")!;

    // Place Seeker right beside 3 distinct innocent NPCs and trigger 3 false arrests
    for (let strike = 1; strike <= 3; strike++) {
      const npc = state.npcs[strike - 1]!;
      state = {
        ...state,
        players: state.players.map((p) =>
          p.userId === seeker.userId
            ? { ...p, x: npc.x + 0.5, y: npc.y, captureCooldownMs: 0 }
            : p
        ),
      };
      const res = CrowdHuntModule.applyAction(state, seeker.userId, {
        type: "CAPTURE",
        targetActorId: npc.actorId,
      });
      state = res.state;
      expect(res.events.some((e) => e.type === "FALSE_ARREST")).toBe(true);
      expect(state.strikesRemaining).toBe(3 - strike);
    }

    expect(state.phase).toBe("ROUND_END");
    expect(state.lastRoundSummary?.winner).toBe("hiders");
    expect(state.lastRoundSummary?.reason).toBe("out_of_strikes");
  });

  it("warps captured Hiders into Jail and finishes the round when every Hider is jailed", () => {
    let state = CrowdHuntModule.createInitialState(makePlayers(3), {}, 777);
    for (let i = 0; i < 40 && state.phase === "HEAD_START"; i++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
    }
    expect(state.phase).toBe("HUNTING");

    const seeker = state.players.find((p) => p.role === "seeker")!;
    const hiders = state.players.filter((p) => p.role === "hider");
    const venue = getCrowdVenue(state.venueId);

    for (const hider of hiders) {
      const freshHider = state.players.find((p) => p.userId === hider.userId)!;
      state = {
        ...state,
        players: state.players.map((p) =>
          p.userId === seeker.userId
            ? { ...p, x: freshHider.x + 0.4, y: freshHider.y, captureCooldownMs: 0 }
            : p
        ),
      };
      const res = CrowdHuntModule.applyAction(state, seeker.userId, {
        type: "CAPTURE",
        targetActorId: freshHider.actorId,
      });
      state = res.state;
      expect(res.events.some((e) => e.type === "HIDER_CAPTURED")).toBe(true);

      const jailed = state.players.find((p) => p.userId === hider.userId)!;
      expect(jailed.jailed).toBe(true);
      expect(
        venue.jailSpawns.some(
          (js) => Math.hypot(js.x - jailed.x, js.y - jailed.y) < 0.6
        )
      ).toBe(true);
    }

    expect(state.phase).toBe("ROUND_END");
    expect(state.lastRoundSummary?.winner).toBe("seekers");
    expect(state.lastRoundSummary?.reason).toBe("all_jailed");
  });

  it("rotates venues and Seekers cleanly across a full 3-round automated bot match to FINISHED", () => {
    const players = makePlayers(4);
    let state: CrowdHuntState = CrowdHuntModule.createInitialState(
      players,
      { totalRounds: 3, huntSeconds: 90, maxStrikes: CROWD_MAX_STRIKES },
      2026
    );
    const bots = new Set(players.map((p) => p.userId));
    const seenVenues = new Set<string>([state.venueId]);
    const seenSeekers = new Set<string>(
      state.players.filter((p) => p.role === "seeker").map((p) => p.userId)
    );

    let ticks = 0;
    while (!CrowdHuntModule.isGameCompleted(state) && ticks < 2000) {
      ticks++;
      if (ticks % 2 === 0) {
        const actions = computeCrowdBotActions(state, bots);
        for (const a of actions) {
          if (CrowdHuntModule.validateAction(state, a.userId, a.action).valid) {
            state = CrowdHuntModule.applyAction(state, a.userId, a.action).state;
          }
        }
      }
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 250 }).state;
      seenVenues.add(state.venueId);
      for (const p of state.players) {
        if (p.role === "seeker") seenSeekers.add(p.userId);
      }
    }

    expect(state.phase).toBe("FINISHED");
    expect(state.roundHistory).toHaveLength(3);
    expect(seenVenues.size).toBe(3); // 3 distinct venues across the 3-round series!
    expect(seenSeekers.size).toBeGreaterThanOrEqual(3); // Rotated Seekers!

    const results = CrowdHuntModule.getResults(state);
    expect(results).not.toBeNull();
    expect(results!.players.some((p) => p.isWinner)).toBe(true);
    expect(results!.players).toHaveLength(4);
    void CROWD_ROUND_END_MS;
  });

  it("enforces solid soft-circle actor separation so Hiders can never stack inside NPCs or get pushed into walls", () => {
    let state = advanceToHunting(
      CrowdHuntModule.createInitialState(makePlayers(4), { venueOverride: "grand-bistro" }, 5150)
    );
    const venue = getCrowdVenue(state.venueId);
    const hider = state.players.find((p) => p.role === "hider")!;
    const npc = state.npcs[0]!;

    // 1. Place Hider directly inside NPC at exact same coordinates right next to a wall corner (1.35, 1.35)
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === hider.userId
          ? { ...p, x: 1.35, y: 1.35, inputDx: 0, inputDy: 0, activity: "none", activitySpotId: null }
          : p
      ),
      npcs: state.npcs.map((n, idx) =>
        idx === 0
          ? {
              ...n,
              x: 1.35,
              y: 1.35,
              state: "pause",
              stateTimerMs: 5000,
              path: [],
              activity: "none",
              activitySpotId: null,
            }
          : n
      ),
    };

    // One TICK must separate them cleanly >= 0.62 tiles while keeping BOTH inside walkable bounds!
    state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 80 }).state;
    const hAfter = state.players.find((p) => p.userId === hider.userId)!;
    const nAfter = state.npcs.find((n) => n.actorId === npc.actorId)!;

    expect(Math.hypot(hAfter.x - nAfter.x, hAfter.y - nAfter.y)).toBeGreaterThanOrEqual(
      CROWD_MIN_ACTOR_SEPARATION - 0.01
    );
    expect(isWalkableCenter(venue, hAfter.x, hAfter.y, { allowGuardGate: false, insideJail: false })).toBe(true);
    expect(isWalkableCenter(venue, nAfter.x, nAfter.y, { allowGuardGate: false, insideJail: false })).toBe(true);

    // 2. Try driving the Hider straight into an anchored NPC for 12 ticks — separation must hold!
    const anchoredSpot = venue.activitySpots[0]!;
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === hider.userId
          ? { ...p, x: anchoredSpot.x + 0.9, y: anchoredSpot.y, activity: "none", activitySpotId: null }
          : p
      ),
      npcs: state.npcs.map((n, idx) =>
        idx === 0
          ? {
              ...n,
              x: anchoredSpot.x,
              y: anchoredSpot.y,
              state: "activity",
              stateTimerMs: 6000,
              activity: anchoredSpot.activity,
              activitySpotId: anchoredSpot.id,
              path: [],
            }
          : n
      ),
    };
    state = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "MOVE_INPUT",
      dx: -1,
      dy: 0,
      sprint: true,
    }).state;

    for (let i = 0; i < 12; i++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 80 }).state;
      const curH = state.players.find((p) => p.userId === hider.userId)!;
      const curN = state.npcs.find((n) => n.actorId === npc.actorId)!;
      expect(Math.hypot(curH.x - curN.x, curH.y - curN.y)).toBeGreaterThanOrEqual(
        CROWD_MIN_ACTOR_SEPARATION - 0.02
      );
      expect(
        isWalkableCenter(venue, curH.x, curH.y, { allowGuardGate: false, insideJail: false })
      ).toBe(true);
    }
  });

  it("enforces ActivitySpot exclusivity for both Hider BLEND_ACTION and strolling NPCs, and favors front-most guest on untargeted CAPTURE", () => {
    let state = advanceToHunting(
      CrowdHuntModule.createInitialState(makePlayers(3), { venueOverride: "grand-bistro" }, 6060)
    );
    const venue = getCrowdVenue(state.venueId);
    const spot = venue.activitySpots[0]!;
    const seeker = state.players.find((p) => p.role === "seeker")!;
    const hider = state.players.find((p) => p.role === "hider")!;
    const npc = state.npcs[0]!;

    // Place NPC directly on `spot`, and Hider 0.85 tiles away
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === hider.userId
          ? { ...p, x: spot.x + 0.85, y: spot.y, activity: "none", activitySpotId: null }
          : p
      ),
      npcs: state.npcs.map((n, idx) =>
        idx === 0
          ? {
              ...n,
              x: spot.x,
              y: spot.y,
              state: "activity",
              stateTimerMs: 6000,
              activity: spot.activity,
              activitySpotId: spot.id,
              path: [],
            }
          : n
      ),
    };

    // Hider presses BLEND_ACTION ("auto") — must NOT snap onto the occupied spot!
    const afterAuto = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "BLEND_ACTION",
      activity: "auto",
    }).state;
    const hAuto = afterAuto.players.find((p) => p.userId === hider.userId)!;
    expect(Math.hypot(hAuto.x - spot.x, hAuto.y - spot.y)).toBeGreaterThanOrEqual(0.65);
    expect(hAuto.activitySpotId).not.toBe(spot.id);

    // Same for explicit matching activity
    const afterSpecific = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "BLEND_ACTION",
      activity: spot.activity,
    }).state;
    const hSpec = afterSpecific.players.find((p) => p.userId === hider.userId)!;
    expect(Math.hypot(hSpec.x - spot.x, hSpec.y - spot.y)).toBeGreaterThanOrEqual(0.65);
    expect(hSpec.activitySpotId).not.toBe(spot.id);

    // Now place Hider on `spot`, and send an NPC on its final step toward `spot` — NPC must abort and not claim it!
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === hider.userId
          ? { ...p, x: spot.x, y: spot.y, activity: spot.activity, activitySpotId: spot.id }
          : p
      ),
      npcs: state.npcs.map((n, idx) =>
        idx === 0
          ? {
              ...n,
              x: spot.x + 1.0,
              y: spot.y,
              state: "stroll",
              stateTimerMs: 0,
              activity: "none",
              activitySpotId: null,
              targetSpotId: spot.id,
              path: [{ x: spot.x, y: spot.y }],
            }
          : n
      ),
    };
    state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 80 }).state;
    const npcChecked = state.npcs.find((n) => n.actorId === npc.actorId)!;
    expect(npcChecked.activitySpotId).not.toBe(spot.id);
    expect(Math.hypot(npcChecked.x - spot.x, npcChecked.y - spot.y)).toBeGreaterThanOrEqual(
      CROWD_MIN_ACTOR_SEPARATION - 0.01
    );

    // Untargeted CAPTURE favors the guest directly in front of the Seeker over a slightly closer guest behind!
    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.userId === seeker.userId) {
          return { ...p, x: 7.5, y: 8.5, facing: "east", captureCooldownMs: 0 };
        }
        if (p.userId === hider.userId) {
          // Directly in front (east) at distance 1.15
          return { ...p, x: 8.65, y: 8.5, jailed: false };
        }
        return p;
      }),
      npcs: state.npcs.map((n, idx) =>
        idx === 0
          ? { ...n, x: 6.5, y: 8.5 } // Directly behind (west) at distance 1.0
          : { ...n, x: 2.5, y: 15.5 }
      ),
    };
    const capRes = CrowdHuntModule.applyAction(state, seeker.userId, { type: "CAPTURE" });
    expect(capRes.events.some((e) => e.type === "HIDER_CAPTURED" && e.hiderId === hider.userId)).toBe(true);
  });

  it("defaults huntSeconds to 135s and awards +20s time bonus (capped) on real Hider captures only", () => {
    const defaultState = CrowdHuntModule.createInitialState(makePlayers(4), {}, 8080);
    expect(defaultState.config.huntSeconds).toBe(CROWD_DEFAULT_HUNT_SECONDS);
    expect(defaultState.config.huntSeconds).toBe(135);

    let state = advanceToHunting(defaultState);
    expect(state.phase).toBe("HUNTING");
    expect(state.phaseRemainingMs).toBe(135_000);

    const seeker = state.players.find((p) => p.role === "seeker")!;
    const hiders = state.players.filter((p) => p.role === "hider");
    expect(hiders.length).toBe(3);

    // 1. False NPC arrest must NOT add any time bonus!
    const npc = state.npcs[0]!;
    state = {
      ...state,
      phaseRemainingMs: 100_000,
      players: state.players.map((p) =>
        p.userId === seeker.userId
          ? { ...p, x: npc.x + 0.7, y: npc.y, captureCooldownMs: 0 }
          : p
      ),
    };
    const missRes = CrowdHuntModule.applyAction(state, seeker.userId, {
      type: "CAPTURE",
      targetActorId: npc.actorId,
    });
    expect(missRes.events.some((e) => e.type === "FALSE_ARREST")).toBe(true);
    expect(missRes.state.phaseRemainingMs).toBe(100_000);
    state = missRes.state;

    // 2. First real Hider capture adds +20_000 ms and logs "+20s bonus!"
    const h1 = state.players.find((p) => p.userId === hiders[0]!.userId)!;
    state = {
      ...state,
      phaseRemainingMs: 100_000,
      players: state.players.map((p) =>
        p.userId === seeker.userId
          ? { ...p, x: h1.x + 0.7, y: h1.y, captureCooldownMs: 0 }
          : p
      ),
    };
    const cap1 = CrowdHuntModule.applyAction(state, seeker.userId, {
      type: "CAPTURE",
      targetActorId: h1.actorId,
    });
    const ev1 = cap1.events.find((e) => e.type === "HIDER_CAPTURED");
    expect(ev1?.type === "HIDER_CAPTURED" && ev1.timeBonusMs).toBe(CROWD_CAPTURE_TIME_BONUS_MS);
    expect(cap1.state.phaseRemainingMs).toBe(120_000);
    expect(cap1.state.log[cap1.state.log.length - 1]?.text).toContain("+20s");
    expect(cap1.state.log[cap1.state.log.length - 1]?.text).toContain("+1♥");
    state = cap1.state;

    // 3. Second capture near the cap is cleanly capped at huntSeconds * 1000 + 40_000
    const maxCap = state.config.huntSeconds * 1000 + CROWD_CAPTURE_TIME_CAP_OVERAGE_MS;
    const h2 = state.players.find((p) => p.userId === hiders[1]!.userId)!;
    state = {
      ...state,
      phaseRemainingMs: maxCap - 5_000,
      players: state.players.map((p) =>
        p.userId === seeker.userId
          ? { ...p, x: h2.x + 0.7, y: h2.y, captureCooldownMs: 0 }
          : p
      ),
    };
    const cap2 = CrowdHuntModule.applyAction(state, seeker.userId, {
      type: "CAPTURE",
      targetActorId: h2.actorId,
    });
    const ev2 = cap2.events.find((e) => e.type === "HIDER_CAPTURED");
    expect(ev2?.type === "HIDER_CAPTURED" && ev2.timeBonusMs).toBe(5_000);
    expect(cap2.state.phaseRemainingMs).toBe(maxCap);
    state = cap2.state;

    // 4. Final Hider capture ends the round immediately with timeBonusMs === 0
    const h3 = state.players.find((p) => p.userId === hiders[2]!.userId)!;
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === seeker.userId
          ? { ...p, x: h3.x + 0.7, y: h3.y, captureCooldownMs: 0 }
          : p
      ),
    };
    const cap3 = CrowdHuntModule.applyAction(state, seeker.userId, {
      type: "CAPTURE",
      targetActorId: h3.actorId,
    });
    const ev3 = cap3.events.find((e) => e.type === "HIDER_CAPTURED");
    expect(ev3?.type === "HIDER_CAPTURED" && ev3.timeBonusMs).toBe(0);
    expect(cap3.state.phase).toBe("ROUND_END");
    expect(cap3.state.lastRoundSummary?.reason).toBe("all_jailed");
  });

  it("assigns 3 cross-room tasks, progresses & awards +45 pts, triggers early tasks_completed victory, pops anti-camp tells, and never leaks tasks in publicState", () => {
    // Verify 3 distinct rooms across every single venue!
    for (const venueId of CROWD_VENUE_LIST) {
      const s = CrowdHuntModule.createInitialState(
        makePlayers(4),
        { venueOverride: venueId },
        3030
      );
      const venue = getCrowdVenue(venueId);
      const validSpotIds = new Set(venue.activitySpots.map((sp) => sp.id));
      for (const p of s.players) {
        const priv = CrowdHuntModule.getPrivateState(s, p.userId);
        if (p.role === "seeker") {
          expect(priv.myTasks).toHaveLength(0);
          expect(priv.activeTaskId).toBeNull();
        } else {
          expect(priv.myTasks).toHaveLength(CROWD_TASKS_PER_HIDER);
          const distinctRooms = new Set(priv.myTasks.map((t) => t.roomName));
          expect(distinctRooms.size).toBe(CROWD_TASKS_PER_HIDER);
          for (const task of priv.myTasks) {
            expect(validSpotIds.has(task.spotId)).toBe(true);
            expect(task.requiredMs).toBe(CROWD_TASK_REQUIRED_MS);
            expect(task.label.length).toBeGreaterThan(4);
          }
        }
      }
    }

    // 2-player match (1 Seeker, 1 Hider) to test full task progression + early victory + anti-camp + zero leak
    let state = advanceToHunting(
      CrowdHuntModule.createInitialState(makePlayers(2), { venueOverride: "grand-bistro" }, 9001)
    );
    const hider = state.players.find((p) => p.role === "hider")!;
    const seeker = state.players.find((p) => p.role === "seeker")!;

    // Anti-cheat check: publicState exposes ONLY aggregate teamTasksCompleted/teamTasksTotal, NEVER task spots or Hider identities!
    const pubBefore = CrowdHuntModule.getPublicState(state);
    expect(pubBefore.teamTasksCompleted).toBe(0);
    expect(pubBefore.teamTasksTotal).toBe(3);
    const serializedPub = JSON.stringify(pubBefore);
    for (const task of hider.tasks) {
      expect(serializedPub).not.toContain(task.id);
      expect(serializedPub).not.toContain(task.spotId);
      expect(serializedPub).not.toContain(task.label);
    }
    expect(
      pubBefore.actors
        .filter((a) => a.kind === "guest")
        .every((a) => a.userId === undefined && a.displayName === undefined)
    ).toBe(true);

    // Anti-camp tell: freeze NPCs/seeker far away and keep Hider idle in one room for 32s + 12s!
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === seeker.userId ? { ...p, x: 19.5, y: 2.5 } : p
      ),
    };
    const antiCampLines = new Set(["*ahem*", "*checks watch*", "*fidgets*"]);
    let firstTellAtMs: number | null = null;
    let secondTellAtMs: number | null = null;
    const huntStartElapsed = state.elapsedMs;

    for (let step = 0; step < 240; step++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
      const curH = state.players.find((p) => p.userId === hider.userId)!;
      if (curH.speechBubble && antiCampLines.has(curH.speechBubble.text)) {
        const sinceHunt = state.elapsedMs - huntStartElapsed;
        if (firstTellAtMs === null) {
          firstTellAtMs = sinceHunt;
        } else if (sinceHunt - firstTellAtMs >= 8_000 && secondTellAtMs === null) {
          secondTellAtMs = sinceHunt;
          break;
        }
      }
    }
    expect(firstTellAtMs).not.toBeNull();
    expect(firstTellAtMs!).toBeGreaterThanOrEqual(CROWD_ANTI_CAMP_THRESHOLD_MS);
    expect(firstTellAtMs!).toBeLessThanOrEqual(CROWD_ANTI_CAMP_THRESHOLD_MS + 400);
    expect(secondTellAtMs).not.toBeNull();
    expect(secondTellAtMs! - firstTellAtMs!).toBeGreaterThanOrEqual(CROWD_ANTI_CAMP_REPEAT_MS);
    expect(secondTellAtMs! - firstTellAtMs!).toBeLessThanOrEqual(CROWD_ANTI_CAMP_REPEAT_MS + 400);

    // Complete all 3 tasks (including completing task 1 while an NPC sits right on task 1's spot!)
    let completedEvents = 0;
    for (let idx = 0; idx < hider.tasks.length; idx++) {
      const task = state.players.find((p) => p.userId === hider.userId)!.tasks[idx]!;
      const scoreBefore = state.players.find((p) => p.userId === hider.userId)!.stats.score;

      if (idx === 0) {
        // Put an NPC right on top of task 0's spot and position Hider 0.85 tiles away!
        state = {
          ...state,
          npcs: state.npcs.map((n, nIdx) =>
            nIdx === 0
              ? {
                  ...n,
                  x: task.x,
                  y: task.y,
                  state: "activity",
                  stateTimerMs: 10_000,
                  activity: task.activity,
                  activitySpotId: task.spotId,
                  path: [],
                }
              : n
          ),
          players: state.players.map((p) =>
            p.userId === hider.userId
              ? {
                  ...p,
                  x: task.x + 0.85,
                  y: task.y,
                  activity: "none",
                  activitySpotId: null,
                  inputDx: 0,
                  inputDy: 0,
                }
              : p
          ),
        };
      } else {
        // Move Hider directly to task spot (clear any NPC near it)
        state = {
          ...state,
          npcs: state.npcs.map((n) =>
            Math.hypot(n.x - task.x, n.y - task.y) < 1.5
              ? { ...n, x: 25.5, y: 15.5, activitySpotId: null, path: [] }
              : n
          ),
          players: state.players.map((p) =>
            p.userId === hider.userId
              ? {
                  ...p,
                  x: task.x,
                  y: task.y,
                  activity: "none",
                  activitySpotId: null,
                  inputDx: 0,
                  inputDy: 0,
                }
              : p
          ),
        };
      }

      // Press auto BLEND_ACTION to start the task
      state = CrowdHuntModule.applyAction(state, hider.userId, {
        type: "BLEND_ACTION",
        activity: "auto",
      }).state;

      // Advance 1 tick -> activeTaskId must be set in privateState & anti-camp timer reset!
      const midRes = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 });
      state = midRes.state;
      const privMid = CrowdHuntModule.getPrivateState(state, hider.userId);
      expect(privMid.activeTaskId).toBe(task.id);
      expect(state.players.find((p) => p.userId === hider.userId)!.timeSinceTaskOrRoomMs).toBe(0);

      // Finish remaining 3800ms (up to 22 ticks of 200ms for 4.0s task channel)
      let sawDoneEvent = false;
      for (let t = 0; t < 22; t++) {
        const res = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 });
        state = res.state;
        if (res.events.some((e) => e.type === "TASK_COMPLETED" && e.taskId === task.id)) {
          sawDoneEvent = true;
          completedEvents += 1;
          break;
        }
      }
      expect(sawDoneEvent).toBe(true);

      const hAfter = state.players.find((p) => p.userId === hider.userId)!;
      expect(hAfter.tasks[idx]!.completed).toBe(true);

      if (idx < hider.tasks.length - 1) {
        // +45 task points (+ ~4s survival points)
        expect(hAfter.stats.score).toBeGreaterThanOrEqual(scoreBefore + CROWD_TASK_POINTS);
        expect(CrowdHuntModule.getPublicState(state).teamTasksCompleted).toBe(idx + 1);
      } else {
        // Final task -> immediate Early Hider Victory (+45 task pts + 150 Escape Bonus)!
        expect(state.phase).toBe("ROUND_END");
        expect(state.lastRoundSummary?.winner).toBe("hiders");
        expect(state.lastRoundSummary?.reason).toBe("tasks_completed");
        expect(hAfter.stats.score).toBeGreaterThanOrEqual(scoreBefore + CROWD_TASK_POINTS + 150);
      }
    }

    expect(completedEvents).toBe(3);
    // Log broadcasts Room Name clue but must NEVER leak Hider displayName, taskId, spotId, or label!
    const taskLogs = state.log.filter((l) => l.text.includes("Task finished in"));
    expect(taskLogs.length).toBeGreaterThan(0);
    for (const entry of taskLogs) {
      expect(entry.text).not.toContain(hider.displayName);
    }
  });

  it("guides Hider bots to walk across rooms and complete assigned tasks naturally", () => {
    const players = makePlayers(3);
    let state = CrowdHuntModule.createInitialState(
      players,
      { totalRounds: 1, huntSeconds: 135, venueOverride: "sunlit-library" },
      4444
    );
    const hiderBots = new Set(
      state.players.filter((p) => p.role === "hider").map((p) => p.userId)
    );

    // Let ONLY Hider bots act (Seeker stays parked in Guard Post) to confirm bots complete tasks!
    let sawTaskProgress = false;
    for (let tick = 0; tick < 400 && state.phase !== "ROUND_END"; tick++) {
      if (tick % 2 === 0) {
        const actions = computeCrowdBotActions(state, hiderBots);
        for (const a of actions) {
          if (CrowdHuntModule.validateAction(state, a.userId, a.action).valid) {
            state = CrowdHuntModule.applyAction(state, a.userId, a.action).state;
          }
        }
      }
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
      if (CrowdHuntModule.getPublicState(state).teamTasksCompleted > 0) {
        sawTaskProgress = true;
      }
    }

    expect(sawTaskProgress).toBe(true);
    expect(state.phase).toBe("ROUND_END");
    expect(state.lastRoundSummary?.winner).toBe("hiders");
    expect(state.lastRoundSummary?.reason).toBe("tasks_completed");
  });

  it("validates client-predicted (x, y, seq) movement without dropping short taps or allowing wall/jail/speed cheats", () => {
    let state = advanceToHunting(
      CrowdHuntModule.createInitialState(
        makePlayers(3),
        { totalRounds: 1, venueOverride: "grand-bistro" },
        9090
      )
    );
    const hider = state.players.find((p) => p.role === "hider")!;
    // Place Hider on clear open floor in Main Dining Hall (far from walls and NPCs)
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === hider.userId
          ? { ...p, x: 6.5, y: 8.5, moveBudgetTiles: 1.5, lastMoveSeq: 0 }
          : p
      ),
      npcs: state.npcs.map((n) => ({ ...n, x: 2.5, y: 15.5 })),
    };

    // Short 100ms tap right (+0.31 tiles) followed immediately by stop (0,0) before any TICK runs!
    state = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "MOVE_INPUT",
      dx: 1,
      dy: 0,
      sprint: false,
      x: 6.81,
      y: 8.5,
      seq: 1,
    }).state;
    state = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "MOVE_INPUT",
      dx: 0,
      dy: 0,
      sprint: false,
      x: 6.81,
      y: 8.5,
      seq: 2,
    }).state;

    const afterStop = state.players.find((p) => p.userId === hider.userId)!;
    expect(afterStop.x).toBeCloseTo(6.81, 2);
    expect(afterStop.y).toBeCloseTo(8.5, 2);
    expect(CrowdHuntModule.getPrivateState(state, hider.userId).lastAckSeq).toBe(2);

    // Speedhack / teleport attempt (+20 tiles in one packet) must be clamped by budget & walls
    state = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "MOVE_INPUT",
      dx: 1,
      dy: 0,
      sprint: false,
      x: 26.5,
      y: 8.5,
      seq: 3,
    }).state;
    const afterCheat = state.players.find((p) => p.userId === hider.userId)!;
    expect(afterCheat.x - afterStop.x).toBeLessThanOrEqual(1.25);

    // Jailed Hider cannot escape jail cell via spoofed client coordinates
    const jailSpot = getCrowdVenue("grand-bistro").jailSpawns[0]!;
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === hider.userId
          ? { ...p, jailed: true, x: jailSpot.x, y: jailSpot.y, moveBudgetTiles: 2 }
          : p
      ),
    };
    state = CrowdHuntModule.applyAction(state, hider.userId, {
      type: "MOVE_INPUT",
      dx: -1,
      dy: 0,
      sprint: false,
      x: 6.5,
      y: 8.5,
      seq: 4,
    }).state;
    const afterJailEscape = state.players.find((p) => p.userId === hider.userId)!;
    expect(afterJailEscape.x).toBeGreaterThanOrEqual(22);
    expect(afterJailEscape.y).toBeLessThanOrEqual(4);
  });

  it("validates all 12 venue layouts (3 map tiers × 4 venues) have connected 2-tile lanes, reachable spots, and valid stop spacing", () => {
    expect(computeMapTier(2)).toBe("cozy");
    expect(computeMapTier(4)).toBe("cozy");
    expect(computeMapTier(5)).toBe("standard");
    expect(computeMapTier(8)).toBe("standard");
    expect(computeMapTier(9)).toBe("grand");
    expect(computeMapTier(16)).toBe("grand");

    for (const tier of CROWD_MAP_TIERS) {
      for (const venueId of CROWD_VENUE_LIST) {
        const venue = getCrowdVenue(venueId, tier);
        expect(venue.tier).toBe(tier);
        if (tier === "grand") {
          expect(venue.cols).toBe(36);
          expect(venue.rows).toBe(22);
          expect(venue.activitySpots.length).toBeGreaterThanOrEqual(42);
        } else {
          expect(venue.cols).toBe(28);
          expect(venue.rows).toBe(18);
          expect(venue.activitySpots.length).toBeGreaterThanOrEqual(16);
        }

        // Distinct playable rooms must be >= 3 (cozy), >= 4 (standard), >= 6 (grand)
        const distinctSpotRooms = new Set(venue.activitySpots.map((s) => s.roomName));
        expect(distinctSpotRooms.size).toBeGreaterThanOrEqual(
          tier === "grand" ? 6 : tier === "standard" ? 4 : 3
        );

        // Guard Post reaches EVERY activity spot when gate opens, and NONE when closed!
        const start = venue.guardSpawns[0]!;
        for (const spot of venue.activitySpots) {
          const openPath = findVenuePath(venue, start.x, start.y, spot.x, spot.y, true);
          expect(
            openPath.length,
            `${venueId}/${tier} spot ${spot.id} must be reachable from Guard Post`
          ).toBeGreaterThan(0);
        }
        expect(
          findVenuePath(
            venue,
            start.x,
            start.y,
            venue.activitySpots[0]!.x,
            venue.activitySpots[0]!.y,
            false
          )
        ).toHaveLength(0);

        // Connected overlapping 2x2 walkable squares (zero 1-tile bottlenecks!)
        const { cols, tiles } = venue;
        const publicFloor = new Set(
          tiles.flatMap((tile, i) =>
            tile === "floor" || tile === "patio" || tile === "carpet" ? [i] : []
          )
        );
        const square = [0, 1, cols, cols + 1];
        const origins = new Set(
          [...publicFloor].filter((i) => square.every((d) => publicFloor.has(i + d)))
        );
        const queue = [...origins].slice(0, 1);
        const covered = new Set<number>();
        origins.delete(queue[0]!);
        for (const i of queue) {
          for (const d of square) covered.add(i + d);
          for (const d of [-1, 1, -cols, cols]) if (origins.delete(i + d)) queue.push(i + d);
        }
        const narrow = [...publicFloor].filter((i) => !covered.has(i));
        expect(
          narrow.map((i) => [i % cols, Math.floor(i / cols)]),
          `${venueId}/${tier} has narrow non-2x2 tiles`
        ).toEqual([]);

        // Unique stops, each with >= 2 free floor neighbors, and single-blocker resilient!
        const stops = [...venue.activitySpots, ...venue.restSpots];
        const taken = new Set(stops.map((p) => Math.floor(p.y) * cols + Math.floor(p.x)));
        expect(taken.size, `${venueId}/${tier} duplicate stops`).toBe(stops.length);
        const maxGuestsForTier =
          tier === "grand" ? 38 + 12 : tier === "standard" ? 26 + 6 : 22 + 3;
        expect(
          taken.size,
          `${venueId}/${tier} needs > ${maxGuestsForTier} stops`
        ).toBeGreaterThan(maxGuestsForTier);

        const floor = [...publicFloor];
        const free = floor.filter((i) => !taken.has(i));
        const freeSet = new Set(free);
        const steps = [-1, 1, -cols, cols];
        for (const i of taken) {
          expect(publicFloor.has(i), `${venueId}/${tier} stop off floor`).toBe(true);
          expect(
            steps.filter((d) => freeSet.has(i + d)).length,
            `${venueId}/${tier} stop (${i % cols},${Math.floor(i / cols)}) needs >=2 free neighbors`
          ).toBeGreaterThanOrEqual(2);
        }
        for (const blocker of free) {
          const remaining = new Set(free);
          remaining.delete(blocker);
          const seedTile = free[0] === blocker ? free[1]! : free[0]!;
          remaining.delete(seedTile);
          const bfs = [seedTile];
          for (const i of bfs) {
            for (const d of steps) if (remaining.delete(i + d)) bfs.push(i + d);
          }
          expect(
            remaining.size,
            `${venueId}/${tier} disconnected when (${blocker % cols},${Math.floor(blocker / cols)}) is blocked`
          ).toBe(0);
        }
      }
    }
  });

  it("supports full 16-player Grand lobbies (36x22, 6 rooms, 4 Seekers, 12 Hiders, 38 NPCs) cleanly across all 4 venues", () => {
    for (const venueId of CROWD_VENUE_LIST) {
      const state = CrowdHuntModule.createInitialState(
        makePlayers(16),
        { venueOverride: venueId },
        1616
      );
      expect(state.mapTier).toBe("grand");
      expect(CrowdHuntModule.getPublicState(state).mapTier).toBe("grand");
      expect(state.players.filter((p) => p.role === "seeker")).toHaveLength(4);
      expect(state.players.filter((p) => p.role === "hider")).toHaveLength(12);
      expect(state.npcs).toHaveLength(38);
      expect(state.config.huntSeconds).toBe(180);
      expect(state.strikesRemaining).toBe(24);
      expect(state.maxStrikes).toBe(24);
      for (const s of state.players.filter((p) => p.role === "seeker")) {
        expect(s.hearts).toBe(6);
        expect(s.maxHearts).toBe(6);
        expect(s.eliminated).toBe(false);
      }
      const guestCoords = new Set([
        ...state.players
          .filter((p) => p.role === "hider")
          .map((p) => `${Math.floor(p.x)},${Math.floor(p.y)}`),
        ...state.npcs.map((n) => `${Math.floor(n.x)},${Math.floor(n.y)}`),
      ]);
      expect(guestCoords.size).toBe(50);
    }
  });

  it("tracks individual per-Seeker Hearts (+1♥ capture refund, Off-Duty elimination without ending round early) and shared ✓ Cleared NPCs", () => {
    let state = advanceToHunting(
      CrowdHuntModule.createInitialState(
        makePlayers(6),
        { venueOverride: "grand-bistro", maxStrikes: 2 },
        6161
      )
    );
    const seekers = state.players.filter((p) => p.role === "seeker");
    const hiders = state.players.filter((p) => p.role === "hider");
    expect(seekers).toHaveLength(2);
    const [seekerA, seekerB] = [seekers[0]!, seekers[1]!];
    expect(seekerA.hearts).toBe(2);
    expect(seekerB.hearts).toBe(2);
    expect(state.strikesRemaining).toBe(4);

    // 1. Seeker A false-arrests NPC #0 -> only Seeker A loses 1♥, NPC #0 is permanently ✓ Cleared for ALL Seekers!
    const npc0 = state.npcs[0]!;
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === seekerA.userId
          ? { ...p, x: npc0.x + 0.5, y: npc0.y, captureCooldownMs: 0 }
          : p
      ),
    };
    const miss1 = CrowdHuntModule.applyAction(state, seekerA.userId, {
      type: "CAPTURE",
      targetActorId: npc0.actorId,
    });
    state = miss1.state;
    expect(state.players.find((p) => p.userId === seekerA.userId)!.hearts).toBe(1);
    expect(state.players.find((p) => p.userId === seekerB.userId)!.hearts).toBe(2);
    expect(CrowdHuntModule.getPrivateState(state, seekerA.userId).clearedNpcActorIds).toContain(npc0.actorId);
    expect(CrowdHuntModule.getPrivateState(state, seekerB.userId).clearedNpcActorIds).toContain(npc0.actorId);
    expect(CrowdHuntModule.getPrivateState(state, hiders[0]!.userId).clearedNpcActorIds).toHaveLength(0);

    // 2. Seeker B explicitly taps already-Cleared NPC #0 -> NO heart lost!
    state = {
      ...state,
      players: state.players.map((p) =>
        p.userId === seekerB.userId
          ? { ...p, x: npc0.x + 0.5, y: npc0.y, captureCooldownMs: 0 }
          : p
      ),
    };
    const freeTap = CrowdHuntModule.applyAction(state, seekerB.userId, {
      type: "CAPTURE",
      targetActorId: npc0.actorId,
    });
    state = freeTap.state;
    expect(freeTap.events).toHaveLength(0);
    expect(state.players.find((p) => p.userId === seekerB.userId)!.hearts).toBe(2);

    // 3. Untargeted CAPTURE automatically skips Cleared NPC #0 (closer) and captures real Hider #0!
    const h0 = state.players.find((p) => p.userId === hiders[0]!.userId)!;
    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.userId === seekerA.userId) return { ...p, x: 7.5, y: 8.5, facing: "east", captureCooldownMs: 0 };
        if (p.userId === h0.userId) return { ...p, x: 8.7, y: 8.5 };
        return p;
      }),
      npcs: state.npcs.map((n, idx) =>
        idx === 0 ? { ...n, x: 7.9, y: 8.5 } : { ...n, x: 2.5, y: 15.5 }
      ),
    };
    const capRes = CrowdHuntModule.applyAction(state, seekerA.userId, { type: "CAPTURE" });
    state = capRes.state;
    const capEv = capRes.events.find((e) => e.type === "HIDER_CAPTURED");
    expect(capEv?.type === "HIDER_CAPTURED" && capEv.hiderId).toBe(h0.userId);
    expect(capEv?.type === "HIDER_CAPTURED" && capEv.heartRestored).toBe(true);
    // Seeker A restored back to 2/2 ♥!
    expect(state.players.find((p) => p.userId === seekerA.userId)!.hearts).toBe(2);

    // 4. Seeker A misses twice on NPC #1 & #2 -> Seeker A goes Off-Duty (eliminated), round CONTINUES for Seeker B!
    for (const npcIdx of [1, 2]) {
      const targetNpc = state.npcs[npcIdx]!;
      state = {
        ...state,
        players: state.players.map((p) =>
          p.userId === seekerA.userId
            ? { ...p, x: targetNpc.x + 0.5, y: targetNpc.y, captureCooldownMs: 0 }
            : p
        ),
      };
      const res = CrowdHuntModule.applyAction(state, seekerA.userId, {
        type: "CAPTURE",
        targetActorId: targetNpc.actorId,
      });
      state = res.state;
      if (npcIdx === 2) {
        expect(res.events.some((e) => e.type === "SEEKER_ELIMINATED" && e.remainingSeekers === 1)).toBe(true);
      }
    }

    expect(state.phase).toBe("HUNTING");
    expect(state.players.find((p) => p.userId === seekerA.userId)!.eliminated).toBe(true);
    expect(CrowdHuntModule.getPrivateState(state, seekerA.userId).myEliminated).toBe(true);
    expect(CrowdHuntModule.getPublicState(state).actors.some((a) => a.actorId === seekerA.actorId)).toBe(false);
    expect(CrowdHuntModule.validateAction(state, seekerA.userId, { type: "CAPTURE" }).valid).toBe(false);
    expect(CrowdHuntModule.validateAction(state, seekerA.userId, { type: "CALLOUT", emote: "wave" }).valid).toBe(false);

    // 5. Once Seeker B ALSO hits 0 ♥, round finally ends by out_of_strikes!
    for (const npcIdx of [3, 4]) {
      const targetNpc = state.npcs[npcIdx]!;
      state = {
        ...state,
        players: state.players.map((p) =>
          p.userId === seekerB.userId
            ? { ...p, x: targetNpc.x + 0.5, y: targetNpc.y, captureCooldownMs: 0 }
            : p
        ),
      };
      state = CrowdHuntModule.applyAction(state, seekerB.userId, {
        type: "CAPTURE",
        targetActorId: targetNpc.actorId,
      }).state;
    }
    expect(state.phase).toBe("ROUND_END");
    expect(state.lastRoundSummary?.winner).toBe("hiders");
    expect(state.lastRoundSummary?.reason).toBe("out_of_strikes");
  });

  it("triggers Café Callout (freezes nearby NPCs, prompts Hiders with shuffled 4 emotes, exposes wrong answers) and emits Sprint Dust & Last Call clues", () => {
    let state = advanceToHunting(
      CrowdHuntModule.createInitialState(makePlayers(4), { venueOverride: "grand-bistro" }, 7171)
    );
    const seeker = state.players.find((p) => p.role === "seeker")!;
    const hiders = state.players.filter((p) => p.role === "hider");
    const [h1, h2, h3] = [hiders[0]!, hiders[1]!, hiders[2]!];

    // Place Seeker at (8.5, 8.5), Hider 1 & 2 + NPC #0 inside 6.5 tiles, Hider 3 + NPC #1 far outside
    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.userId === seeker.userId) return { ...p, x: 8.5, y: 8.5, calloutCooldownMs: 0 };
        if (p.userId === h1.userId) return { ...p, x: 10.5, y: 8.5 };
        if (p.userId === h2.userId) return { ...p, x: 7.5, y: 9.5 };
        if (p.userId === h3.userId) return { ...p, x: 24.5, y: 14.5 };
        return p;
      }),
      npcs: state.npcs.map((n, idx) =>
        idx === 0
          ? { ...n, x: 9.5, y: 8.5, state: "stroll", path: [{ x: 12.5, y: 8.5 }] }
          : { ...n, x: 24.5, y: 15.5 }
      ),
    };

    const coRes = CrowdHuntModule.applyAction(state, seeker.userId, {
      type: "CALLOUT",
      emote: "sip",
    });
    state = coRes.state;
    const coEv = coRes.events.find((e) => e.type === "CALLOUT_TRIGGERED");
    expect(coEv?.type === "CALLOUT_TRIGGERED" && coEv.radius).toBe(CROWD_CALLOUT_RADIUS);
    expect(state.players.find((p) => p.userId === seeker.userId)!.calloutCooldownMs).toBe(
      CROWD_CALLOUT_COOLDOWN_MS
    );

    // NPC #0 inside radius is frozen; NPC #1 outside is NOT frozen!
    expect(state.npcs[0]!.frozenUntilMs).toBe(state.elapsedMs + CROWD_CALLOUT_FREEZE_MS);
    expect(state.npcs[1]!.frozenUntilMs).toBe(0);

    // Hider 1 & 2 get private shuffled 4-emote prompts; Hider 3 (outside) does NOT!
    const priv1 = CrowdHuntModule.getPrivateState(state, h1.userId);
    const priv2 = CrowdHuntModule.getPrivateState(state, h2.userId);
    const priv3 = CrowdHuntModule.getPrivateState(state, h3.userId);
    expect(priv1.activeCalloutPrompt?.targetEmote).toBe("sip");
    expect(new Set(priv1.activeCalloutPrompt?.buttonOrder)).toEqual(new Set(CALLOUT_EMOTES));
    expect(priv2.activeCalloutPrompt?.targetEmote).toBe("sip");
    expect(priv3.activeCalloutPrompt).toBeNull();

    // Hider 1 picks CORRECT emote ("sip") -> blends cleanly with calloutWrong === false!
    const calloutId = priv1.activeCalloutPrompt!.calloutId;
    const goodResp = CrowdHuntModule.applyAction(state, h1.userId, {
      type: "CALLOUT_EMOTE",
      calloutId,
      emote: "sip",
    });
    state = goodResp.state;
    expect(goodResp.events.some((e) => e.type === "CALLOUT_WRONG")).toBe(false);

    // Hider 2 picks WRONG emote ("wave") -> calloutWrong === true & CALLOUT_WRONG event!
    const badResp = CrowdHuntModule.applyAction(state, h2.userId, {
      type: "CALLOUT_EMOTE",
      calloutId,
      emote: "wave",
    });
    state = badResp.state;
    expect(badResp.events.some((e) => e.type === "CALLOUT_WRONG")).toBe(true);

    // Advance 1.1s so staggered NPC #0 reveals its "sip" emote and compare with Hider 1 & Hider 2!
    for (let i = 0; i < 6; i++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
    }
    const pubMid = CrowdHuntModule.getPublicState(state);
    const pubNpc0 = pubMid.actors.find((a) => a.actorId === state.npcs[0]!.actorId)!;
    const pubH1 = pubMid.actors.find((a) => a.actorId === h1.actorId)!;
    const pubH2 = pubMid.actors.find((a) => a.actorId === h2.actorId)!;
    expect(pubNpc0.calloutEmote).toBe("sip");
    expect(pubNpc0.calloutWrong).toBe(false);
    expect(pubH1.calloutEmote).toBe("sip");
    expect(pubH1.calloutWrong).toBe(false);
    expect(pubH2.calloutEmote).toBe("wave");
    expect(pubH2.calloutWrong).toBe(true);

    // Sprint Dust Trails: sprinting Hider 3 emits public dust puffs that expire after CROWD_SPRINT_TRAIL_MS!
    state = CrowdHuntModule.applyAction(state, h3.userId, {
      type: "MOVE_INPUT",
      dx: -1,
      dy: 0,
      sprint: true,
    }).state;
    state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 250 }).state;
    expect(CrowdHuntModule.getPublicState(state).sprintTrails.length).toBeGreaterThan(0);

    // Stop sprinting and advance past CROWD_SPRINT_TRAIL_MS -> trails expire cleanly!
    state = CrowdHuntModule.applyAction(state, h3.userId, {
      type: "MOVE_INPUT",
      dx: 0,
      dy: 0,
      sprint: false,
    }).state;
    for (let i = 0; i < Math.ceil(CROWD_SPRINT_TRAIL_MS / 200) + 1; i++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
    }
    expect(CrowdHuntModule.getPublicState(state).sprintTrails).toHaveLength(0);

    // Final 30s Last Call: dropping timer across 30s emits a "last_call" Room Clue!
    state = { ...state, phaseRemainingMs: 30_100, nextLastCallAtRemainingMs: 30_000 };
    const lcRes = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 });
    expect(
      lcRes.events.some((e) => e.type === "ROOM_CLUE" && e.clue.kind === "last_call")
    ).toBe(true);
    expect(
      CrowdHuntModule.getPublicState(lcRes.state).roomClues.some((c) => c.kind === "last_call")
    ).toBe(true);
  });

  it("blocks NaN/Infinity move inputs, client-injected TICK, wall-clipping BLEND_ACTION snaps, and seatIndex leaks in sprintTrails", () => {
    let state = CrowdHuntModule.createInitialState(makePlayers(4), {}, 909);
    for (let i = 0; i < 40 && state.phase === "HEAD_START"; i++) {
      state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 200 }).state;
    }
    const hider = state.players.find((p) => p.role === "hider")!;

    expect(
      CrowdHuntModule.validateAction(state, hider.userId, {
        type: "TICK",
        dtMs: 100,
      }).valid
    ).toBe(false);

    expect(
      CrowdHuntModule.validateAction(state, hider.userId, {
        type: "MOVE_INPUT",
        dx: Number.NaN,
        dy: 0,
        sprint: false,
      }).valid
    ).toBe(false);

    expect(
      CrowdHuntModule.validateAction(state, hider.userId, {
        type: "MOVE_INPUT",
        dx: 1,
        dy: 0,
        sprint: false,
        x: Number.POSITIVE_INFINITY,
        y: hider.y,
      }).valid
    ).toBe(false);

    // Sprint trails must NOT embed the hider's seatIndex in their public ID
    const seatedHider = state.players.find((p) => p.role === "hider" && p.seatIndex >= 2) ?? hider;
    state = CrowdHuntModule.applyAction(state, seatedHider.userId, {
      type: "MOVE_INPUT",
      dx: 1,
      dy: 0,
      sprint: true,
    }).state;
    state = CrowdHuntModule.applyAction(state, "system", { type: "TICK", dtMs: 250 }).state;
    const trails = CrowdHuntModule.getPublicState(state).sprintTrails;
    if (trails.length > 0 && seatedHider.seatIndex >= 2) {
      expect(trails[0]!.id.endsWith(`_${seatedHider.seatIndex}`)).toBe(false);
    }

    // BLEND_ACTION must not be allowed in ROUND_END
    const roundEndState: CrowdHuntState = { ...state, phase: "ROUND_END" };
    expect(
      CrowdHuntModule.validateAction(roundEndState, hider.userId, {
        type: "BLEND_ACTION",
        activity: "auto",
      }).valid
    ).toBe(false);
  });
});
