import { describe, expect, it } from "vitest";
import type { GamePlayerSeed } from "@tablefolk/game-engine";
import {
  SKETCH_CANVAS_HEIGHT,
  SKETCH_CANVAS_WIDTH,
  SKETCH_DEFAULT_BG,
  SKETCH_MAX_DRAWING_BYTES,
  SKETCH_MODE_ORDER,
  SketchDrawingSchema,
  SketchRelayActionSchema,
  SketchRelayModule,
  buildRoundPlan,
  createEmptyDrawing,
  estimateMatchMinutes,
  generateBotDoodle,
  generateBotGuessFromDrawing,
  getAssignedBookIndex,
  getBookHolderId,
  getMajorityThreshold,
  pickSketchBotAction,
  type DoodleTheme,
  type SketchDrawing,
  type SketchRelayMode,
} from "../index.js";

function makePlayers(count: number): GamePlayerSeed[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `p${idx + 1}`,
    displayName: `Artist ${idx + 1}`,
    seatIndex: idx,
  }));
}

function makeSampleDrawing(extraColor = "#D9483B", base?: SketchDrawing | null): SketchDrawing {
  const baseOps = base ? [...base.ops] : [];
  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: SKETCH_DEFAULT_BG,
    ops: [
      ...baseOps,
      {
        kind: "stroke",
        color: extraColor,
        size: 8,
        points: [120, 120, 240, 180, 360, 140],
      },
    ],
  };
}

describe("SketchRelayModule", () => {
  it("builds valid round schedules and duration estimates for all 5 modes across 2–8 players", () => {
    for (const mode of SKETCH_MODE_ORDER) {
      for (const count of [2, 3, 4, 5, 6, 7, 8]) {
        const plan = buildRoundPlan(mode, "normal", count);
        expect(plan.length).toBeGreaterThanOrEqual(3);
        const est = estimateMatchMinutes(mode, "normal", count);
        expect(est.min).toBeGreaterThanOrEqual(2);
        expect(est.max).toBeGreaterThan(est.min);

        if (mode === "sandwich") {
          expect(plan.map((r) => r.kind)).toEqual(["WRITE", "DRAW", "REDRAW", "GUESS"]);
        } else if (mode === "knockoff") {
          expect(plan[0]!.kind).toBe("WRITE");
          expect(plan[1]!.kind).toBe("DRAW");
          expect(plan[2]!.kind).toBe("REDRAW");
          // Each redraw round shrinks the clock!
          expect(plan[2]!.durationSec).toBeLessThan(plan[1]!.durationSec);
        } else if (mode === "complement") {
          expect(plan[0]!.kind).toBe("DRAW_STARTER");
          expect(plan[1]!.kind).toBe("DRAW_COMPLEMENT");
          expect(plan[1]!.copiesPreviousCanvas).toBe(true);
          expect(plan[1]!.usesOnionSkin).toBe(true);
        } else if (mode === "animation") {
          expect(plan.every((r) => r.kind === "ANIMATE_FRAME")).toBe(true);
          expect(plan[0]!.usesOnionSkin).toBe(false);
          expect(plan[1]!.usesOnionSkin).toBe(true);
        }
      }
    }
  });

  it("enforces bijection chain rotation math so nobody receives their own chain consecutively (N >= 2, strict uniqueness for N >= 3)", () => {
    for (const count of [2, 3, 4, 5, 6, 7, 8]) {
      const state = SketchRelayModule.createInitialState(
        makePlayers(count),
        { mode: "telephone", autoStart: true },
        900 + count
      );
      const ring = state.ringOrder;
      const rounds = Math.max(state.roundPlan.length, count + 2);

      // Verify bijection on every round
      for (let r = 0; r < rounds; r++) {
        const seenBooks = new Set<number>();
        for (const uid of ring) {
          const bIdx = getAssignedBookIndex(ring, uid, r);
          expect(bIdx).toBeGreaterThanOrEqual(0);
          expect(bIdx).toBeLessThan(count);
          seenBooks.add(bIdx);
          // Inverse check
          expect(getBookHolderId(ring, bIdx, r)).toBe(uid);
        }
        expect(seenBooks.size).toBe(count);
      }

      // Verify NO player holds the same book in consecutive rounds, and for N >= 3
      // every book visits completely distinct players across the first N rounds!
      for (let b = 0; b < count; b++) {
        let prevHolder = "";
        const firstNRoundHolders = new Set<string>();
        for (let r = 0; r < rounds; r++) {
          const holder = getBookHolderId(ring, b, r);
          expect(holder).not.toBe(prevHolder);
          prevHolder = holder;
          if (r < count) {
            firstNRoundHolders.add(holder);
          }
        }
        if (count >= 3) {
          expect(firstNRoundHolders.size).toBe(count);
        }
      }
    }
  });

  it("supports Studio Setup preset switching by host only and blocks non-host settings edits", () => {
    let state = SketchRelayModule.createInitialState(
      makePlayers(4),
      { mode: "telephone", speed: "normal", dynamicTimer: true },
      42
    );
    expect(state.phase).toBe("SETUP");
    expect(state.hostUserId).toBe("p1");

    // Non-host cannot update settings or start
    expect(
      SketchRelayModule.validateAction(state, "p2", {
        type: "UPDATE_SETTINGS",
        mode: "animation",
      }).valid
    ).toBe(false);
    expect(SketchRelayModule.validateAction(state, "p2", { type: "START_GAME" }).valid).toBe(false);

    // Host switches to Flipbook Studio + Fast speed + Dynamic Timer off
    const upd = SketchRelayModule.applyAction(state, "p1", {
      type: "UPDATE_SETTINGS",
      mode: "animation",
      speed: "fast",
      dynamicTimer: false,
    });
    state = upd.state;
    expect(state.mode).toBe("animation");
    expect(state.speed).toBe("fast");
    expect(state.dynamicTimer).toBe(false);
    expect(upd.events[0]?.type).toBe("SETTINGS_UPDATED");

    // Start game
    const started = SketchRelayModule.applyAction(state, "p1", { type: "START_GAME" });
    state = started.state;
    expect(state.phase).toBe("ROUND");
    expect(state.roundIndex).toBe(0);
    expect(state.books).toHaveLength(4);
  });

  it("triggers Dynamic Timer once strict majority submits and advances immediately when all submit", () => {
    let state = SketchRelayModule.createInitialState(
      makePlayers(5),
      { mode: "telephone", dynamicTimer: true, speed: "normal", autoStart: true },
      77
    );
    expect(getMajorityThreshold(5)).toBe(3);

    // 1st submission -> no dynamic trigger
    let res = SketchRelayModule.applyAction(state, "p1", {
      type: "SUBMIT_TEXT",
      text: "A cat drinking espresso",
    });
    state = res.state;
    expect(state.dynamicTimerTriggered).toBe(false);
    expect(res.events.some((e) => e.type === "DYNAMIC_TIMER_TRIGGERED")).toBe(false);

    // 2nd submission -> still under majority (2/5)
    res = SketchRelayModule.applyAction(state, "p2", {
      type: "SUBMIT_TEXT",
      text: "A pizza surfing a wave",
    });
    state = res.state;
    expect(state.dynamicTimerTriggered).toBe(false);

    // 3rd submission -> hits majority (3/5) -> triggers Dynamic Timer!
    res = SketchRelayModule.applyAction(state, "p3", {
      type: "SUBMIT_TEXT",
      text: "A rocket full of pancakes",
    });
    state = res.state;
    expect(state.dynamicTimerTriggered).toBe(true);
    expect(res.events.some((e) => e.type === "DYNAMIC_TIMER_TRIGGERED")).toBe(true);

    // 4th submission -> does NOT emit duplicate trigger
    res = SketchRelayModule.applyAction(state, "p4", {
      type: "SUBMIT_TEXT",
      text: "A polite robot watering a cactus",
    });
    state = res.state;
    expect(res.events.some((e) => e.type === "DYNAMIC_TIMER_TRIGGERED")).toBe(false);

    // 5th submission -> advances immediately to Round 2 (DRAW) and resets trigger flag!
    res = SketchRelayModule.applyAction(state, "p5", {
      type: "SUBMIT_TEXT",
      text: "A ghost barista making lattes",
    });
    state = res.state;
    expect(state.roundIndex).toBe(1);
    expect(state.dynamicTimerTriggered).toBe(false);
    expect(res.events.some((e) => e.type === "ROUND_ADVANCED")).toBe(true);
  });

  it("gates DONE! on drawing rounds until at least 1 stroke is drawn (and 1 new stroke in Complement)", () => {
    // Classic Telephone drawing round blocks empty canvas
    let state = SketchRelayModule.createInitialState(
      makePlayers(3),
      { mode: "telephone", autoStart: true },
      123
    );
    for (const p of state.players) {
      state = SketchRelayModule.applyAction(state, p.userId, {
        type: "SUBMIT_TEXT",
        text: `Prompt by ${p.displayName}`,
      }).state;
    }
    expect(state.roundPlan[state.roundIndex]!.kind).toBe("DRAW");
    const blankCheck = SketchRelayModule.validateAction(state, "p1", {
      type: "SUBMIT_DRAWING",
      drawing: createEmptyDrawing(),
    });
    expect(blankCheck.valid).toBe(false);

    // Complement mode copies previous canvas forward and demands at least 1 NEW op
    let comp = SketchRelayModule.createInitialState(
      makePlayers(3),
      { mode: "complement", autoStart: true },
      321
    );
    for (const p of comp.players) {
      comp = SketchRelayModule.applyAction(comp, p.userId, {
        type: "SUBMIT_DRAWING",
        drawing: makeSampleDrawing("#2F66B0"),
      }).state;
    }
    expect(comp.roundPlan[comp.roundIndex]!.kind).toBe("DRAW_COMPLEMENT");
    const priv = SketchRelayModule.getPrivateState(comp, "p1");
    expect(priv.baseDrawing).not.toBeNull();
    expect(priv.baseDrawing!.ops.length).toBe(1);

    // Re-submitting unchanged baseDrawing is rejected!
    const unchangedCheck = SketchRelayModule.validateAction(comp, "p1", {
      type: "SUBMIT_DRAWING",
      drawing: priv.baseDrawing!,
    });
    expect(unchangedCheck.valid).toBe(false);

    // Adding a new stroke passes!
    const addedCheck = SketchRelayModule.validateAction(comp, "p1", {
      type: "SUBMIT_DRAWING",
      drawing: makeSampleDrawing("#F2B749", priv.baseDrawing),
    });
    expect(addedCheck.valid).toBe(true);
  });

  it("validates compact drawing payload limits and Zod action schema cleanly", () => {
    const validDrawing = generateBotDoodle("dragon", 1001);
    expect(SketchDrawingSchema.safeParse(validDrawing).success).toBe(true);
    expect(JSON.stringify(validDrawing).length).toBeLessThan(SKETCH_MAX_DRAWING_BYTES);

    // Oversized ops list rejected by Zod
    const hugeOps = Array.from({ length: 260 }, () => ({
      kind: "line" as const,
      color: "#261C19",
      size: 4,
      x1: 10,
      y1: 10,
      x2: 200,
      y2: 200,
    }));
    expect(
      SketchDrawingSchema.safeParse({
        width: SKETCH_CANVAS_WIDTH,
        height: SKETCH_CANVAS_HEIGHT,
        background: SKETCH_DEFAULT_BG,
        ops: hugeOps,
      }).success
    ).toBe(false);

    // Valid reaction action parses cleanly
    expect(
      SketchRelayActionSchema.safeParse({
        type: "TOGGLE_REACTION",
        bookId: "book_p1",
        entryId: "book_p1_r0",
        emoji: "🔥",
      }).success
    ).toBe(true);
  });

  it("generates recognizable, compact bot doodles for all 16 themes and grounded guesses", () => {
    const themes: DoodleTheme[] = [
      "cat",
      "pizza",
      "rocket",
      "cafe",
      "dragon",
      "robot",
      "castle",
      "penguin",
      "ufo",
      "cactus",
      "ghost",
      "burger",
      "whale",
      "snowman",
      "boat",
      "sunflower",
    ];

    for (let i = 0; i < themes.length; i++) {
      const doodle = generateBotDoodle(themes[i]!, 500 + i * 19);
      expect(doodle.ops.length).toBeGreaterThanOrEqual(6);
      expect(SketchDrawingSchema.safeParse(doodle).success).toBe(true);
      const guess = generateBotGuessFromDrawing(doodle, 700 + i);
      expect(guess.trim().length).toBeGreaterThan(5);
    }
  });

  it("hides books during active rounds, unlocks synchronized Showcase, tracks toggleable reactions & Superlative Awards", () => {
    let state = SketchRelayModule.createInitialState(
      makePlayers(3),
      { mode: "telephone", autoStart: true },
      2026
    );
    // Books stay hidden during active rounds
    expect(SketchRelayModule.getPublicState(state).books).toEqual([]);

    // Finish all 3 rounds via timeout fallback
    for (let r = 0; r < 3; r++) {
      state = SketchRelayModule.onTurnTimeout(state).state;
    }
    expect(state.phase).toBe("SHOWCASE");
    const pub = SketchRelayModule.getPublicState(state);
    expect(pub.books).toHaveLength(3);
    expect(pub.showcaseBookIndex).toBe(0);
    expect(pub.showcaseStepIndex).toBe(0);

    // Any player can toggle reactions on entries
    const book0 = pub.books[0]!;
    const entry0 = book0.entries[0]!;
    state = SketchRelayModule.applyAction(state, "p2", {
      type: "TOGGLE_REACTION",
      bookId: book0.id,
      entryId: entry0.id,
      emoji: "😂",
    }).state;
    expect(state.books[0]!.entries[0]!.reactions["😂"]).toEqual(["p2"]);

    // Toggle again removes reaction cleanly
    state = SketchRelayModule.applyAction(state, "p2", {
      type: "TOGGLE_REACTION",
      bookId: book0.id,
      entryId: entry0.id,
      emoji: "😂",
    }).state;
    expect(state.books[0]!.entries[0]!.reactions["😂"]).toEqual([]);

    // Re-add reactions for awards
    state = SketchRelayModule.applyAction(state, "p2", {
      type: "TOGGLE_REACTION",
      bookId: book0.id,
      entryId: entry0.id,
      emoji: "🔥",
    }).state;
    state = SketchRelayModule.applyAction(state, "p3", {
      type: "TOGGLE_REACTION",
      bookId: book0.id,
      entryId: entry0.id,
      emoji: "🎨",
    }).state;

    // Non-host cannot advance showcase
    expect(SketchRelayModule.validateAction(state, "p2", { type: "SHOWCASE_NEXT" }).valid).toBe(
      false
    );

    // Host steps forward, back, jumps to book 2, then finishes
    state = SketchRelayModule.applyAction(state, "p1", { type: "SHOWCASE_NEXT" }).state;
    expect(state.showcaseStepIndex).toBe(1);
    state = SketchRelayModule.applyAction(state, "p1", { type: "SHOWCASE_PREV" }).state;
    expect(state.showcaseStepIndex).toBe(0);
    state = SketchRelayModule.applyAction(state, "p1", {
      type: "SHOWCASE_SELECT_BOOK",
      bookIndex: 2,
    }).state;
    expect(state.showcaseBookIndex).toBe(2);

    state = SketchRelayModule.applyAction(state, "p1", { type: "SHOWCASE_FINISH" }).state;
    expect(state.phase).toBe("FINISHED");
    expect(state.awards.length).toBeGreaterThanOrEqual(2);
    const results = SketchRelayModule.getResults(state);
    expect(results).not.toBeNull();
    expect(results!.players).toHaveLength(3);
    expect(results!.players.some((p) => p.isWinner)).toBe(true);
  });

  it("completes full end-to-end automated Practice Bot matches across all 5 modes!", () => {
    const scenarios: Array<{ mode: SketchRelayMode; players: number; seed: number }> = [
      { mode: "telephone", players: 4, seed: 101 },
      { mode: "knockoff", players: 4, seed: 202 },
      { mode: "sandwich", players: 4, seed: 303 },
      { mode: "complement", players: 4, seed: 404 },
      { mode: "animation", players: 4, seed: 505 },
      { mode: "telephone", players: 2, seed: 606 },
      { mode: "animation", players: 6, seed: 707 },
    ];

    for (const sc of scenarios) {
      let state = SketchRelayModule.createInitialState(
        makePlayers(sc.players),
        { mode: sc.mode, speed: "normal", dynamicTimer: true },
        sc.seed
      );
      let steps = 0;

      while (!SketchRelayModule.isGameCompleted(state) && steps < 400) {
        const pub = SketchRelayModule.getPublicState(state);
        let acted = false;
        for (const p of state.players) {
          const priv = SketchRelayModule.getPrivateState(state, p.userId);
          const action = pickSketchBotAction(
            pub,
            priv,
            p.userId,
            sc.seed + steps * 43 + p.seatIndex * 11
          );
          if (action) {
            const check = SketchRelayModule.validateAction(state, p.userId, action);
            expect(check.valid).toBe(true);
            state = SketchRelayModule.applyAction(state, p.userId, action).state;
            acted = true;
            steps++;
            break;
          }
        }
        expect(acted).toBe(true);
      }

      expect(SketchRelayModule.isGameCompleted(state)).toBe(true);
      expect(state.books).toHaveLength(sc.players);
      for (const book of state.books) {
        expect(book.entries).toHaveLength(state.roundPlan.length);
      }
      const results = SketchRelayModule.getResults(state);
      expect(results).not.toBeNull();
      expect(results!.players).toHaveLength(sc.players);
      expect(state.awards.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("advances cleanly from SETUP through ROUND, SHOWCASE, and FINISHED via onTurnTimeout and wires Onion-Skin in Flipbook Studio", () => {
    let state = SketchRelayModule.createInitialState(
      makePlayers(4),
      { mode: "animation", speed: "fast", dynamicTimer: true },
      999
    );
    expect(state.phase).toBe("SETUP");
    expect(estimateMatchMinutes("telephone", "fast", 4).max).toBeLessThan(
      estimateMatchMinutes("telephone", "relaxed", 4).max
    );

    // Timeout SETUP -> starts ROUND 0 (Frame 1: no onion skin)
    state = SketchRelayModule.onTurnTimeout(state).state;
    expect(state.phase).toBe("ROUND");
    expect(SketchRelayModule.getPrivateState(state, "p1").onionSkinDrawing).toBeNull();

    // Timeout Frame 1 -> Frame 2 has Onion-Skin ghost of Frame 1!
    state = SketchRelayModule.onTurnTimeout(state).state;
    expect(state.roundIndex).toBe(1);
    const frame2Priv = SketchRelayModule.getPrivateState(state, "p1");
    expect(frame2Priv.onionSkinDrawing).not.toBeNull();
    expect(frame2Priv.onionSkinDrawing!.ops.length).toBeGreaterThanOrEqual(1);

    // Finish remaining rounds via timeout -> reaches SHOWCASE -> timeout through all 4 books -> FINISHED!
    let guard = 0;
    while (!SketchRelayModule.isGameCompleted(state) && guard < 30) {
      state = SketchRelayModule.onTurnTimeout(state).state;
      guard++;
    }
    expect(state.phase).toBe("FINISHED");
    expect(SketchRelayModule.getResults(state)?.players).toHaveLength(4);
  });

  it("rejects non-integer bookIndex and unsupported reaction emojis", () => {
    let state = SketchRelayModule.createInitialState(
      makePlayers(3),
      { mode: "telephone", autoStart: true },
      818
    );
    for (let r = 0; r < 3; r++) {
      state = SketchRelayModule.onTurnTimeout(state).state;
    }
    expect(state.phase).toBe("SHOWCASE");

    expect(
      SketchRelayModule.validateAction(state, "p1", {
        type: "SHOWCASE_SELECT_BOOK",
        bookIndex: 0.5,
      }).valid
    ).toBe(false);

    expect(
      SketchRelayModule.validateAction(state, "p2", {
        type: "TOGGLE_REACTION",
        bookId: state.books[0]!.id,
        entryId: state.books[0]!.entries[0]!.id,
        emoji: "__proto__" as never,
      }).valid
    ).toBe(false);
  });
});
