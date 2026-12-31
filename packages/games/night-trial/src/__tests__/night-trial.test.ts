import { describe, expect, it } from "vitest";
import {
  NIGHT_TRIAL_ROLES,
  NightTrialModule,
  buildNightTrialBotPlan,
  buildNightTrialRoleDeck,
  type NightTrialPlayerInit,
  type NightTrialRoleId,
  type NightTrialState,
} from "../index.js";

function makePlayers(count: number): NightTrialPlayerInit[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `u_${idx + 1}`,
    displayName: `Player ${idx + 1}`,
    seatIndex: idx,
  }));
}

function forceRoles(
  state: NightTrialState,
  roles: NightTrialRoleId[]
): NightTrialState {
  const next = structuredClone(state);
  next.players.forEach((p, idx) => {
    const r = roles[idx] ?? "inspector";
    p.role = r;
    p.faction = NIGHT_TRIAL_ROLES[r].faction;
    p.selfHealsLeft = r === "healer" ? 1 : 0;
    p.banishesLeft = r === "warden" ? 2 : 0;
    p.banishLocked = false;
  });
  return next;
}

describe("NightTrialModule — Role Scaling, Priority Queue, Trials, Privacy & Bots", () => {
  it("builds balanced role decks for every player count from 5 to 16 in Classic & Chaos modes", () => {
    for (let count = 5; count <= 16; count++) {
      for (const mode of ["classic", "chaos"] as const) {
        const { roles } = buildNightTrialRoleDeck(count, mode, 100 + count);
        expect(roles.length).toBe(count);

        const town = roles.filter((r) => NIGHT_TRIAL_ROLES[r].faction === "town");
        const syn = roles.filter((r) => NIGHT_TRIAL_ROLES[r].faction === "syndicate");
        expect(town.length).toBeGreaterThanOrEqual(3);
        expect(syn.length).toBeGreaterThanOrEqual(1);
        expect(syn).toContain("boss");

        if (mode === "chaos" && count >= 6) {
          expect(roles).toContain("lone_wolf");
          expect(roles).toContain("warden");
        }
      }
    }
  });

  it("enforces night priority: Healer saves Syndicate ambush, Framer spoofs Inspector, Tracker sees visitors", () => {
    let state = NightTrialModule.createInitialState(
      makePlayers(7),
      { mode: "classic", discussionSeconds: 30, nightSeconds: 28 },
      42
    );
    state = forceRoles(state, [
      "inspector", // u_1
      "tracker",   // u_2
      "healer",    // u_3
      "boss",      // u_4
      "enforcer",  // u_5
      "framer",    // u_6
      "mayor",     // u_7
    ]);

    // Move ROLE_REVEAL -> NIGHT
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("NIGHT");

    // Boss orders hit on u_1 (carried out by Enforcer u_5), Healer heals u_1,
    // Framer frames u_3, Inspector checks u_3, Tracker watches u_1
    state = NightTrialModule.applyAction(state, "u_4", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_1",
    }).state;
    state = NightTrialModule.applyAction(state, "u_3", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_1",
    }).state;
    state = NightTrialModule.applyAction(state, "u_6", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_3",
      subAction: "frame",
    }).state;
    state = NightTrialModule.applyAction(state, "u_1", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_3",
    }).state;
    state = NightTrialModule.applyAction(state, "u_2", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_1",
    }).state;

    // Resolve Night -> Dawn
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("DAWN_REVEAL");
    expect(state.lastDawnEliminations.length).toBe(0);
    expect(state.players[0]!.alive).toBe(true); // Healer saved u_1!
    expect(state.players[2]!.stats.savesMade).toBe(1);

    // Inspector u_1 saw framed Healer u_3 as SUSPICIOUS
    const inspPriv = NightTrialModule.getPrivateState(state, "u_1");
    expect(inspPriv.nightFeedback.some((f) => f.text.includes("SUSPICIOUS"))).toBe(true);

    // Tracker u_2 saw Healer u_3 & Enforcer u_5 visit u_1
    const trackerPriv = NightTrialModule.getPrivateState(state, "u_2");
    const trackMsg = trackerPriv.nightFeedback[0]?.text ?? "";
    expect(trackMsg).toContain("Player 3");
    expect(trackMsg).toContain("Player 5");
  });

  it("enforces Warden Jail protection, action block, and locks Banish after banishing Town", () => {
    let state = NightTrialModule.createInitialState(
      makePlayers(6),
      { mode: "chaos", discussionSeconds: 30, nightSeconds: 28 },
      314
    );
    state = forceRoles(state, [
      "warden",    // u_1
      "inspector", // u_2
      "healer",    // u_3
      "tracker",   // u_4
      "boss",      // u_5
      "enforcer",  // u_6
    ]);

    // Move to DISCUSSION so Warden can select detainee u_2
    state = NightTrialModule.onTurnTimeout(state).state; // NIGHT
    state = NightTrialModule.onTurnTimeout(state).state; // DAWN
    state = NightTrialModule.onTurnTimeout(state).state; // DISCUSSION
    expect(state.phase).toBe("DISCUSSION");

    state = NightTrialModule.applyAction(state, "u_1", {
      type: "WARDEN_SELECT_DETAINEE",
      targetUserId: "u_2",
    }).state;

    // Move DISCUSSION -> VOTING -> NIGHT
    state = NightTrialModule.onTurnTimeout(state).state;
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("NIGHT");
    expect(state.jailedUserId).toBe("u_2");

    // Jailed Inspector u_2 cannot use night target
    expect(
      NightTrialModule.validateAction(state, "u_2", {
        type: "SET_NIGHT_TARGET",
        targetUserId: "u_5",
      }).valid
    ).toBe(false);

    // Warden chooses Banish on Town u_2 -> u_2 eliminated & Warden banishes locked!
    state = NightTrialModule.applyAction(state, "u_1", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_2",
      subAction: "banish",
    }).state;
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.players[1]!.alive).toBe(false);
    expect(state.players[1]!.eliminatedReason).toBe("warden_banish");
    expect(state.players[0]!.banishLocked).toBe(true);
  });

  it("handles Distractor vs Lone Wolf counter-strike and Bodyguard intercept", () => {
    let state = NightTrialModule.createInitialState(
      makePlayers(6),
      { mode: "chaos", discussionSeconds: 30, nightSeconds: 28 },
      77
    );
    state = forceRoles(state, [
      "distractor", // u_1
      "bodyguard",  // u_2
      "inspector",  // u_3
      "boss",       // u_4
      "enforcer",   // u_5
      "lone_wolf",  // u_6
    ]);

    state = NightTrialModule.onTurnTimeout(state).state; // -> NIGHT

    // Distractor visits Lone Wolf -> Lone Wolf counter-strikes Distractor!
    state = NightTrialModule.applyAction(state, "u_1", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_6",
    }).state;

    // Bodyguard guards u_3 while Syndicate Enforcer u_5 attacks u_3 -> both u_2 and u_5 fall, u_3 lives!
    state = NightTrialModule.applyAction(state, "u_2", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_3",
    }).state;
    state = NightTrialModule.applyAction(state, "u_4", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_3",
    }).state;

    state = NightTrialModule.onTurnTimeout(state).state; // Resolve Night
    expect(state.players[0]!.alive).toBe(false); // Distractor knocked out by Lone Wolf
    expect(state.players[0]!.eliminatedReason).toBe("lone_wolf_ambush");
    expect(state.players[2]!.alive).toBe(true);  // Inspector saved by Bodyguard
    expect(state.players[1]!.alive).toBe(false); // Bodyguard fell in clash
    expect(state.players[4]!.alive).toBe(false); // Enforcer knocked out by Bodyguard!
  });

  it("resolves Mayor 3x vote, Trial Verdict, Trickster exile victory, and Trickster Haunt", () => {
    let state = NightTrialModule.createInitialState(
      makePlayers(6),
      { mode: "classic", discussionSeconds: 30, nightSeconds: 28 },
      123
    );
    state = forceRoles(state, [
      "mayor",     // u_1
      "inspector", // u_2
      "healer",    // u_3
      "tracker",   // u_4
      "boss",      // u_5
      "trickster", // u_6
    ]);

    // Advance ROLE_REVEAL -> NIGHT -> DAWN -> DISCUSSION
    state = NightTrialModule.onTurnTimeout(state).state;
    state = NightTrialModule.onTurnTimeout(state).state;
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("DISCUSSION");

    // Mayor reveals -> gets 3x vote power!
    state = NightTrialModule.applyAction(state, "u_1", { type: "MAYOR_REVEAL" }).state;
    expect(state.players[0]!.mayorRevealed).toBe(true);

    // Move to VOTING (4 votes needed out of 6)
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("VOTING");

    // Mayor (3 votes) + Inspector (1 vote) = 4 votes -> immediately sends Trickster u_6 to stand!
    state = NightTrialModule.applyAction(state, "u_1", {
      type: "ACCUSE_VOTE",
      targetUserId: "u_6",
    }).state;
    expect(state.phase).toBe("VOTING");
    state = NightTrialModule.applyAction(state, "u_2", {
      type: "ACCUSE_VOTE",
      targetUserId: "u_6",
    }).state;
    expect(state.phase).toBe("TRIAL_DEFENSE");
    expect(state.activeTrial?.accusedId).toBe("u_6");

    // Defense -> Judgement
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("JUDGEMENT");

    // Mayor votes Guilty (3x), Boss votes Innocent (1x) -> Guilty wins 3-1!
    state = NightTrialModule.applyAction(state, "u_1", {
      type: "CAST_VERDICT",
      verdict: "guilty",
    }).state;
    state = NightTrialModule.applyAction(state, "u_5", {
      type: "CAST_VERDICT",
      verdict: "innocent",
    }).state;
    state = NightTrialModule.onTurnTimeout(state).state; // Resolve Judgement -> LAST_WORDS
    expect(state.phase).toBe("LAST_WORDS");

    // LAST_WORDS -> EXILE_REVEAL
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("EXILE_REVEAL");
    expect(state.players[5]!.alive).toBe(false);
    expect(state.tricksterWinnerIds).toContain("u_6");
    expect(state.pendingHaunts["u_6"]).toContain("u_1");

    // EXILE_REVEAL -> NIGHT: Trickster haunts Mayor u_1!
    state = NightTrialModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("NIGHT");
    state = NightTrialModule.applyAction(state, "u_6", {
      type: "SET_NIGHT_TARGET",
      targetUserId: "u_1",
    }).state;
    state = NightTrialModule.onTurnTimeout(state).state; // Resolve Night
    expect(state.players[0]!.alive).toBe(false);
    expect(state.players[0]!.eliminatedReason).toBe("trickster_haunt");
  });

  it("strictly hides living roles, unpublished casebooks, and syndicate info from public state", () => {
    let state = NightTrialModule.createInitialState(
      makePlayers(6),
      { mode: "classic", discussionSeconds: 30, nightSeconds: 28 },
      99
    );
    state = NightTrialModule.applyAction(state, "u_1", {
      type: "UPDATE_CASEBOOK",
      lines: ["Secret N1 note"],
      customNote: "My private hunch",
    }).state;

    const pub = NightTrialModule.getPublicState(state);
    for (const p of pub.players) {
      expect(p.revealedRole).toBeNull();
      expect(p.revealedFaction).toBeNull();
      expect(p.publicCasebook).toBeNull();
      expect(p.publicCustomNote).toBeNull();
    }

    // Dead player cannot accuse or update casebook
    const deadState = structuredClone(state);
    deadState.phase = "VOTING";
    deadState.players[0]!.alive = false;
    expect(
      NightTrialModule.validateAction(deadState, "u_1", {
        type: "ACCUSE_VOTE",
        targetUserId: "u_2",
      }).valid
    ).toBe(false);
    expect(
      NightTrialModule.validateAction(deadState, "u_1", {
        type: "UPDATE_CASEBOOK",
        lines: ["Tampered will"],
      }).valid
    ).toBe(false);
  });

  it("completes full automated Practice Bot matches cleanly across 5p, 8p, and 15p", () => {
    for (const [count, mode] of [
      [5, "classic"],
      [8, "chaos"],
      [15, "chaos"],
    ] as const) {
      let state = NightTrialModule.createInitialState(
        makePlayers(count),
        { mode, discussionSeconds: 25, nightSeconds: 25 },
        500 + count
      );

      let ticks = 0;
      while (state.phase !== "FINISHED" && ticks < 140) {
        ticks += 1;
        const phaseBefore = state.phase;
        for (const p of state.players) {
          if (state.phase !== phaseBefore) break;
          const plan = buildNightTrialBotPlan(state, p.userId);
          for (const act of plan.actions) {
            if (state.phase !== phaseBefore) break;
            if (NightTrialModule.validateAction(state, p.userId, act).valid) {
              state = NightTrialModule.applyAction(state, p.userId, act).state;
            }
          }
        }
        if (state.phase === phaseBefore) {
          state = NightTrialModule.onTurnTimeout(state).state;
        }
      }

      expect(state.phase).toBe("FINISHED");
      const results = NightTrialModule.getResults(state);
      expect(results).not.toBeNull();
      expect(results!.players.length).toBe(count);
    }
  });
});
