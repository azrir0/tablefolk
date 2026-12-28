import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  CROWD_HEAD_START_MS,
  CROWD_MAX_STRIKES,
  CROWD_ROUND_END_MS,
  CROWD_VENUE_LIST,
  CrowdHuntModule,
  computeCrowdBotActions,
  computeSeekerCount,
  findVenuePath,
  getCrowdVenue,
  type CrowdHuntState,
} from "../index.js";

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

  it("scales Seekers by player count (1 Seeker for 2-5p, 2 Seekers for 6-8p) and hides Hider identity in publicState", () => {
    expect(computeSeekerCount(2)).toBe(1);
    expect(computeSeekerCount(5)).toBe(1);
    expect(computeSeekerCount(6)).toBe(2);
    expect(computeSeekerCount(8)).toBe(2);

    const state = CrowdHuntModule.createInitialState(makePlayers(6), {}, 4242);
    expect(state.phase).toBe("HEAD_START");
    expect(state.players.filter((p) => p.role === "seeker")).toHaveLength(2);
    expect(state.players.filter((p) => p.role === "hider")).toHaveLength(4);
    expect(state.guestPool).toHaveLength(8);
    expect(state.npcs.length).toBeGreaterThanOrEqual(34);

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
    const npc = state.npcs[0]!;

    // Place Seeker right beside innocent NPC and trigger 3 false arrests
    for (let strike = 1; strike <= 3; strike++) {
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
});
