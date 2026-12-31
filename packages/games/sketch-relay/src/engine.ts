import {
  shuffleDeterministic,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import {
  ANIMATION_THEME_HINTS,
  COMPLEMENT_STARTER_HINTS,
  pickRandomPrompt,
} from "./prompts.js";
import {
  SKETCH_CANVAS_HEIGHT,
  SKETCH_CANVAS_WIDTH,
  SKETCH_DEFAULT_BG,
  SKETCH_MAX_OPS,
  SKETCH_MODE_PRESETS,
  SKETCH_REACTION_EMOJIS,
  SKETCH_SPEED_META,
  type SketchBook,
  type SketchDisplayState,
  type SketchDrawing,
  type SketchEntry,
  type SketchLogEntry,
  type SketchPlayer,
  type SketchPrivateState,
  type SketchPublicPlayer,
  type SketchPublicState,
  type SketchReactionEmoji,
  type SketchRelayAction,
  type SketchRelayConfig,
  type SketchRelayEvent,
  type SketchRelayMode,
  type SketchRelayState,
  type SketchRoundKind,
  type SketchRoundPlan,
  type SketchSpeed,
  type SketchSuperlativeAward,
} from "./types.js";

const PLAYER_AVATAR_COLORS = [
  "#D9483B",
  "#3D9468",
  "#2F66B0",
  "#E59A28",
  "#8C4DB2",
  "#217A6B",
  "#D95B8A",
  "#8C583A",
] as const;

export function isDrawingRoundKind(kind: SketchRoundKind): boolean {
  return (
    kind === "DRAW" ||
    kind === "REDRAW" ||
    kind === "DRAW_STARTER" ||
    kind === "DRAW_COMPLEMENT" ||
    kind === "ANIMATE_FRAME"
  );
}

export function getMajorityThreshold(playerCount: number): number {
  if (playerCount <= 2) return 1;
  return Math.floor(playerCount / 2) + 1;
}

export function buildRoundPlan(
  mode: SketchRelayMode,
  speed: SketchSpeed,
  playerCount: number
): SketchRoundPlan[] {
  const s = SKETCH_SPEED_META[speed];
  const plans: SketchRoundPlan[] = [];

  if (mode === "telephone") {
    const total = playerCount === 2 ? 3 : playerCount;
    for (let i = 0; i < total; i++) {
      if (i === 0) {
        plans.push({
          roundIndex: i,
          kind: "WRITE",
          durationSec: s.writeSec,
          label: "Write a Prompt",
          shortHint: "Invent a funny phrase for the next artist to illustrate!",
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        });
      } else if (i % 2 === 1) {
        plans.push({
          roundIndex: i,
          kind: "DRAW",
          durationSec: s.drawSec,
          label: "Draw the Prompt",
          shortHint: "Sketch what you see — clarity (or chaos!) is up to you.",
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        });
      } else {
        plans.push({
          roundIndex: i,
          kind: "GUESS",
          durationSec: s.guessSec,
          label: "Guess the Sketch",
          shortHint: "Describe what on earth is happening in this drawing!",
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        });
      }
    }
    return plans;
  }

  if (mode === "knockoff") {
    const total = Math.max(3, Math.min(playerCount, 5));
    const multipliers = [1, 1, 0.72, 0.5, 0.38];
    for (let i = 0; i < total; i++) {
      if (i === 0) {
        plans.push({
          roundIndex: i,
          kind: "WRITE",
          durationSec: s.writeSec,
          label: "Write a Prompt",
          shortHint: "Write a bold scene — artists will redraw it faster & faster!",
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        });
      } else if (i === 1) {
        plans.push({
          roundIndex: i,
          kind: "DRAW",
          durationSec: s.drawSec,
          label: "Original Sketch",
          shortHint: "Draw the original prompt cleanly before the speed crunch!",
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        });
      } else {
        const mult = multipliers[i] ?? 0.38;
        const durationSec = Math.max(15, Math.round(s.drawSec * mult));
        plans.push({
          roundIndex: i,
          kind: "REDRAW",
          durationSec,
          label: i === total - 1 ? "Turbo Knock-Off!" : `Speed Redraw ×${i - 1}`,
          shortHint: `Re-sketch the last drawing in just ${durationSec}s!`,
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        });
      }
    }
    return plans;
  }

  if (mode === "sandwich") {
    return [
      {
        roundIndex: 0,
        kind: "WRITE",
        durationSec: s.writeSec,
        label: "Top Slice: Prompt",
        shortHint: "Write the opening prompt for your Sandwich!",
        usesOnionSkin: false,
        copiesPreviousCanvas: false,
      },
      {
        roundIndex: 1,
        kind: "DRAW",
        durationSec: s.drawSec,
        label: "Filling #1: Draw",
        shortHint: "Illustrate the prompt for the next artist to interpret.",
        usesOnionSkin: false,
        copiesPreviousCanvas: false,
      },
      {
        roundIndex: 2,
        kind: "REDRAW",
        durationSec: Math.max(20, Math.round(s.drawSec * 0.85)),
        label: "Filling #2: Redraw",
        shortHint: "Redraw the sketch you received — keep the key clues alive!",
        usesOnionSkin: false,
        copiesPreviousCanvas: false,
      },
      {
        roundIndex: 3,
        kind: "GUESS",
        durationSec: s.guessSec,
        label: "Bottom Slice: Guess",
        shortHint: "Guess the original prompt from the twice-drawn sketch!",
        usesOnionSkin: false,
        copiesPreviousCanvas: false,
      },
    ];
  }

  if (mode === "complement") {
    const kinds: SketchRoundKind[] =
      playerCount === 2
        ? ["DRAW_STARTER", "DRAW_COMPLEMENT", "GUESS"]
        : playerCount === 3
          ? ["DRAW_STARTER", "DRAW_COMPLEMENT", "DRAW_COMPLEMENT"]
          : ["DRAW_STARTER", "DRAW_COMPLEMENT", "DRAW_COMPLEMENT", "GUESS"];

    return kinds.map((kind, i) => {
      if (kind === "DRAW_STARTER") {
        return {
          roundIndex: i,
          kind,
          durationSec: s.starterSec,
          label: "Draw Starter Lines",
          shortHint: "Lay down a sneaky squiggle or half-scene for others to finish!",
          usesOnionSkin: false,
          copiesPreviousCanvas: false,
        };
      }
      if (kind === "DRAW_COMPLEMENT") {
        return {
          roundIndex: i,
          kind,
          durationSec: s.drawSec,
          label: i === 1 ? "Complete & Twist!" : "Final Touches!",
          shortHint: "Draw right ON TOP of the canvas to transform the doodle!",
          usesOnionSkin: true,
          copiesPreviousCanvas: true,
        };
      }
      return {
        roundIndex: i,
        kind: "GUESS",
        durationSec: s.guessSec,
        label: "Title the Masterpiece",
        shortHint: "Give this collaborative café artwork a gallery title!",
        usesOnionSkin: false,
        copiesPreviousCanvas: false,
      };
    });
  }

  // animation ("Flipbook Studio")
  const frameCount = Math.max(4, Math.min(playerCount, 6));
  for (let i = 0; i < frameCount; i++) {
    plans.push({
      roundIndex: i,
      kind: "ANIMATE_FRAME",
      durationSec: s.animateSec,
      label: `Frame ${i + 1} of ${frameCount}`,
      shortHint:
        i === 0
          ? "Draw Frame 1 of a looping mini-cartoon!"
          : "Use Onion-Skin ghosting to animate the next motion step!",
      usesOnionSkin: i > 0,
      copiesPreviousCanvas: false,
    });
  }
  return plans;
}

export function estimateMatchMinutes(
  mode: SketchRelayMode,
  speed: SketchSpeed,
  playerCount: number
): { min: number; max: number } {
  const plan = buildRoundPlan(mode, speed, Math.max(2, Math.min(8, playerCount)));
  const totalSec = plan.reduce((sum, r) => sum + r.durationSec, 0);
  // Showcase adds roughly ~20-35s per book
  const showcaseSec = playerCount * 22;
  const minMins = Math.max(2, Math.floor((totalSec * 0.55 + showcaseSec * 0.7) / 60));
  const maxMins = Math.max(minMins + 1, Math.ceil((totalSec + showcaseSec) / 60));
  return { min: minMins, max: maxMins };
}

/**
 * Pure chain-assignment math:
 * At round `roundIndex`, book `b` (starting at `ringOrder[b]`) is held by
 * `ringOrder[(b + roundIndex) % N]`.
 *
 * Guarantees:
 * - Bijection: every player receives exactly 1 book each round.
 * - For ALL player counts N >= 2, nobody EVER receives the same book consecutively.
 * - For N >= 3 and roundIndex < N, every player holds each book at most once (never their own twice).
 */
export function getAssignedBookIndex(
  ringOrder: readonly string[],
  playerId: string,
  roundIndex: number
): number {
  const n = ringOrder.length;
  const pIdx = ringOrder.indexOf(playerId);
  if (pIdx < 0 || n === 0) return -1;
  return (((pIdx - roundIndex) % n) + n) % n;
}

export function getBookHolderId(
  ringOrder: readonly string[],
  bookIndex: number,
  roundIndex: number
): string {
  const n = ringOrder.length;
  return ringOrder[(bookIndex + roundIndex) % n]!;
}

function emptyReactions(): Record<SketchReactionEmoji, string[]> {
  return {
    "😂": [],
    "🔥": [],
    "🤯": [],
    "🎨": [],
  };
}

function appendLog(
  state: SketchRelayState,
  text: string,
  tone: SketchLogEntry["tone"] = "neutral"
): SketchLogEntry[] {
  const entry: SketchLogEntry = {
    id: `sr_log_${state.log.length + 1}_${state.roundIndex}`,
    text,
    tone,
  };
  return [...state.log.slice(-39), entry];
}

function wordSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function jaccardDivergence(a: string, b: string): number {
  const sa = wordSet(a);
  const sb = wordSet(b);
  if (sa.size === 0 && sb.size === 0) return 0;
  let intersect = 0;
  for (const w of sa) {
    if (sb.has(w)) intersect++;
  }
  const union = sa.size + sb.size - intersect;
  return union === 0 ? 0 : 1 - intersect / union;
}

export function computeSuperlativeAwards(state: SketchRelayState): SketchSuperlativeAward[] {
  const awards: SketchSuperlativeAward[] = [];
  if (state.players.length === 0 || state.books.length === 0) return awards;

  const totalReactionsByPlayer = new Map<string, number>();
  const laughByPlayer = new Map<string, number>();
  const mindBlownByPlayer = new Map<string, number>();
  const artByPlayer = new Map<string, number>();
  const strokesByPlayer = new Map<string, number>();
  const twistScoreByPlayer = new Map<string, number>();

  for (const p of state.players) {
    totalReactionsByPlayer.set(p.userId, 0);
    laughByPlayer.set(p.userId, 0);
    mindBlownByPlayer.set(p.userId, 0);
    artByPlayer.set(p.userId, 0);
    strokesByPlayer.set(p.userId, p.totalStrokesDrawn);
    twistScoreByPlayer.set(p.userId, 0);
  }

  for (const book of state.books) {
    const firstText = book.entries.find((e) => e.text)?.text ?? "";
    for (const entry of book.entries) {
      const uid = entry.authorId;
      const laugh = entry.reactions["😂"].length;
      const fire = entry.reactions["🔥"].length;
      const blown = entry.reactions["🤯"].length;
      const art = entry.reactions["🎨"].length;
      const total = laugh + fire + blown + art;

      totalReactionsByPlayer.set(uid, (totalReactionsByPlayer.get(uid) ?? 0) + total);
      laughByPlayer.set(uid, (laughByPlayer.get(uid) ?? 0) + laugh);
      mindBlownByPlayer.set(uid, (mindBlownByPlayer.get(uid) ?? 0) + blown);
      artByPlayer.set(uid, (artByPlayer.get(uid) ?? 0) + art + fire);

      if (entry.roundKind === "GUESS" && entry.text && firstText) {
        const div = jaccardDivergence(firstText, entry.text);
        twistScoreByPlayer.set(uid, (twistScoreByPlayer.get(uid) ?? 0) + div * 3 + blown * 2);
      }
    }
  }

  const pickWinner = (
    scoreMap: Map<string, number>,
    tiebreakMap: Map<string, number>,
    excludeIds: Set<string>
  ): SketchPlayer => {
    const pool = state.players.filter((p) => !excludeIds.has(p.userId));
    const candidates = pool.length > 0 ? pool : state.players;
    return [...candidates].sort((a, b) => {
      const diff = (scoreMap.get(b.userId) ?? 0) - (scoreMap.get(a.userId) ?? 0);
      if (Math.abs(diff) > 0.001) return diff;
      const tb = (tiebreakMap.get(b.userId) ?? 0) - (tiebreakMap.get(a.userId) ?? 0);
      if (Math.abs(tb) > 0.001) return tb;
      return a.seatIndex - b.seatIndex;
    })[0]!;
  };

  const used = new Set<string>();

  // 1. Most Reacted Sketch / Crowd Favorite
  const crowdWinner = pickWinner(totalReactionsByPlayer, strokesByPlayer, used);
  const crowdReacts = totalReactionsByPlayer.get(crowdWinner.userId) ?? 0;
  used.add(crowdWinner.userId);
  awards.push({
    id: "award_crowd_favorite",
    title: "Most Reacted Artist",
    emoji: "🎨",
    winnerId: crowdWinner.userId,
    winnerName: crowdWinner.displayName,
    reason:
      crowdReacts > 0
        ? `Collected ${crowdReacts} café reaction${crowdReacts === 1 ? "" : "s"} across the album!`
        : "Stole the spotlight across the sketchbook showcase!",
  });

  // 2. Plot Twist Master
  const twistWinner = pickWinner(twistScoreByPlayer, mindBlownByPlayer, used);
  const blownCount = mindBlownByPlayer.get(twistWinner.userId) ?? 0;
  used.add(twistWinner.userId);
  awards.push({
    id: "award_plot_twist",
    title: "Plot Twist Master",
    emoji: "🤯",
    winnerId: twistWinner.userId,
    winnerName: twistWinner.displayName,
    reason:
      blownCount > 0
        ? `Sparked ${blownCount} mind-blown 🤯 reaction${blownCount === 1 ? "" : "s"} with bold turns!`
        : state.mode === "animation"
          ? "Directed the wildest motion twist in Flipbook Studio!"
          : "Sent the relay chain spinning in a hilariously unexpected direction!",
  });

  // 3. Master Illustrator (most strokes / detail)
  if (state.players.length >= 3) {
    const brushWinner = pickWinner(strokesByPlayer, artByPlayer, used);
    const strokeCount = strokesByPlayer.get(brushWinner.userId) ?? 0;
    used.add(brushWinner.userId);
    awards.push({
      id: "award_detail_virtuoso",
      title: "Studio Virtuoso",
      emoji: "🔥",
      winnerId: brushWinner.userId,
      winnerName: brushWinner.displayName,
      reason: `Crafted ${strokeCount} crisp brush stroke${strokeCount === 1 ? "" : "s"} under clock pressure!`,
    });
  }

  // 4. Comedy Gold (4+ players)
  if (state.players.length >= 4) {
    const comedyWinner = pickWinner(laughByPlayer, totalReactionsByPlayer, used);
    const laughs = laughByPlayer.get(comedyWinner.userId) ?? 0;
    used.add(comedyWinner.userId);
    awards.push({
      id: "award_comedy_gold",
      title: "Comedy Gold",
      emoji: "😂",
      winnerId: comedyWinner.userId,
      winnerName: comedyWinner.displayName,
      reason:
        laughs > 0
          ? `Delivered ${laughs} laugh-out-loud 😂 moment${laughs === 1 ? "" : "s"}!`
          : "Kept the whole café smiling from cover to cover!",
    });
  }

  return awards;
}

function makeFallbackDrawing(baseDrawing: SketchDrawing | null): SketchDrawing {
  const baseOps = baseDrawing ? [...baseDrawing.ops] : [];
  const fallbackStroke = {
    kind: "stroke" as const,
    color: "#3D9468",
    size: 8,
    points: [260, 250, 320, 210, 400, 250, 480, 210, 540, 250],
  };
  const ops =
    baseOps.length < SKETCH_MAX_OPS
      ? [...baseOps, fallbackStroke]
      : [...baseOps.slice(0, SKETCH_MAX_OPS - 1), fallbackStroke];
  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: baseDrawing?.background ?? SKETCH_DEFAULT_BG,
    ops,
  };
}

function commitPendingRound(
  state: SketchRelayState,
  events: SketchRelayEvent[]
): SketchRelayState {
  const updatedBooks: SketchBook[] = state.books.map((book) => {
    const sub = state.pendingSubmissions[book.id];
    if (!sub) return book;
    return {
      ...book,
      entries: [...book.entries, sub],
    };
  });

  const nextPlayers = state.players.map((p) => {
    const bookIdx = getAssignedBookIndex(state.ringOrder, p.userId, state.roundIndex);
    const book = state.books[bookIdx];
    const sub = book ? state.pendingSubmissions[book.id] : undefined;
    if (!sub) return p;
    return {
      ...p,
      submittedRounds: p.submittedRounds + 1,
      totalStrokesDrawn: p.totalStrokesDrawn + (sub.addedOpCount ?? sub.drawing?.ops.length ?? 0),
    };
  });

  const nextRoundIndex = state.roundIndex + 1;
  if (nextRoundIndex >= state.roundPlan.length) {
    // Transition into Album Showcase!
    const showcaseState: SketchRelayState = {
      ...state,
      phase: "SHOWCASE",
      players: nextPlayers,
      books: updatedBooks,
      pendingSubmissions: {},
      dynamicTimerTriggered: false,
      showcaseBookIndex: 0,
      showcaseStepIndex: state.mode === "animation" ? Math.max(0, (updatedBooks[0]?.entries.length ?? 1) - 1) : 0,
      log: appendLog(
        state,
        `All ${state.roundPlan.length} rounds complete! Opening the Café Album Showcase!`,
        "gold"
      ),
    };
    events.push({ type: "SHOWCASE_STARTED", bookCount: updatedBooks.length });
    return showcaseState;
  }

  const nextPlan = state.roundPlan[nextRoundIndex]!;
  const nextState: SketchRelayState = {
    ...state,
    players: nextPlayers,
    books: updatedBooks,
    roundIndex: nextRoundIndex,
    pendingSubmissions: {},
    dynamicTimerTriggered: false,
    log: appendLog(
      state,
      `Round ${nextRoundIndex + 1}/${state.roundPlan.length}: ${nextPlan.label} (${nextPlan.durationSec}s)!`,
      "sage"
    ),
  };
  events.push({
    type: "ROUND_ADVANCED",
    roundIndex: nextRoundIndex,
    kind: nextPlan.kind,
    durationSec: nextPlan.durationSec,
  });
  return nextState;
}

function getPreviousDrawingForBook(book: SketchBook | undefined): SketchDrawing | null {
  if (!book) return null;
  for (let i = book.entries.length - 1; i >= 0; i--) {
    const e = book.entries[i]!;
    if (e.drawing) return e.drawing;
  }
  return null;
}

function getPreviousTextForBook(book: SketchBook | undefined): string | null {
  if (!book) return null;
  for (let i = book.entries.length - 1; i >= 0; i--) {
    const e = book.entries[i]!;
    if (e.text) return e.text;
  }
  return null;
}

function buildStartedState(
  state: SketchRelayState,
  events: SketchRelayEvent[]
): SketchRelayState {
  const plan = buildRoundPlan(state.mode, state.speed, state.players.length);
  const firstRound = plan[0]!;
  const books: SketchBook[] = state.ringOrder.map((ownerId) => {
    const owner = state.players.find((p) => p.userId === ownerId)!;
    return {
      id: `book_${owner.userId}`,
      ownerId: owner.userId,
      ownerName: owner.displayName,
      entries: [],
    };
  });

  const nextState: SketchRelayState = {
    ...state,
    phase: "ROUND",
    roundPlan: plan,
    roundIndex: 0,
    pendingSubmissions: {},
    dynamicTimerTriggered: false,
    dynamicSprintSec: SKETCH_SPEED_META[state.speed].dynamicSprintSec,
    books,
    showcaseBookIndex: 0,
    showcaseStepIndex: 0,
    awards: [],
    log: appendLog(
      state,
      `${SKETCH_MODE_PRESETS[state.mode].name} started! Round 1/${plan.length}: ${firstRound.label}.`,
      "gold"
    ),
  };

  events.push({
    type: "GAME_STARTED",
    mode: state.mode,
    totalRounds: plan.length,
  });
  events.push({
    type: "ROUND_ADVANCED",
    roundIndex: 0,
    kind: firstRound.kind,
    durationSec: firstRound.durationSec,
  });
  return nextState;
}

export const SketchRelayModule: GameModule<
  SketchRelayState,
  SketchRelayAction,
  SketchPublicState,
  SketchPrivateState,
  SketchDisplayState,
  SketchRelayEvent,
  SketchRelayConfig
> = {
  slug: "sketch-relay",
  title: "Draw Chain",
  minPlayers: 2,
  maxPlayers: 8,

  createInitialState(
    players: GamePlayerSeed[],
    config: SketchRelayConfig = {},
    rngSeed: number
  ): SketchRelayState {
    if (players.length < 2 || players.length > 8) {
      throw new Error(`Draw Chain supports 2 to 8 players (got ${players.length}).`);
    }

    const mode: SketchRelayMode =
      config.mode && config.mode in SKETCH_MODE_PRESETS ? config.mode : "telephone";
    const speed: SketchSpeed =
      config.speed && config.speed in SKETCH_SPEED_META ? config.speed : "normal";
    const dynamicTimer = config.dynamicTimer ?? true;

    const orderedSeeds = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const sketchPlayers: SketchPlayer[] = orderedSeeds.map((p, idx) => ({
      userId: p.userId,
      displayName: p.displayName,
      seatIndex: p.seatIndex,
      avatarColor: PLAYER_AVATAR_COLORS[idx % PLAYER_AVATAR_COLORS.length]!,
      submittedRounds: 0,
      totalStrokesDrawn: 0,
      reactionsReceived: 0,
    }));

    const shuffledRing = shuffleDeterministic(
      sketchPlayers.map((p) => p.userId),
      rngSeed
    );

    const hostUserId = sketchPlayers[0]!.userId;
    const roundPlan = buildRoundPlan(mode, speed, sketchPlayers.length);

    const baseState: SketchRelayState = {
      mode,
      speed,
      dynamicTimer,
      rngSeed: shuffledRing.nextSeed,
      phase: "SETUP",
      hostUserId,
      players: sketchPlayers,
      ringOrder: shuffledRing.shuffled,
      roundPlan,
      roundIndex: 0,
      pendingSubmissions: {},
      dynamicTimerTriggered: false,
      dynamicSprintSec: SKETCH_SPEED_META[speed].dynamicSprintSec,
      books: [],
      showcaseBookIndex: 0,
      showcaseStepIndex: 0,
      awards: [],
      log: [
        {
          id: "sr_log_1",
          text: `Welcome to Draw Chain Studio! ${sketchPlayers[0]!.displayName} can pick a mode preset & start sketching.`,
          tone: "gold",
        },
      ],
    };

    if (config.autoStart) {
      return buildStartedState(baseState, []);
    }
    return baseState;
  },

  validateAction(
    state: SketchRelayState,
    playerId: string,
    action: SketchRelayAction
  ): ActionValidationResult {
    const player = state.players.find((p) => p.userId === playerId);
    if (!player) {
      return { valid: false, code: "UNKNOWN_PLAYER", message: "You are not seated at this Draw Chain table." };
    }

    if (action.type === "UPDATE_SETTINGS") {
      if (state.phase !== "SETUP") {
        return { valid: false, code: "WRONG_PHASE", message: "Settings can only be changed during Studio Setup." };
      }
      if (playerId !== state.hostUserId) {
        return { valid: false, code: "NOT_HOST", message: "Only the studio host can change mode settings." };
      }
      return { valid: true };
    }

    if (action.type === "START_GAME") {
      if (state.phase !== "SETUP") {
        return { valid: false, code: "WRONG_PHASE", message: "The Draw Chain match has already begun." };
      }
      if (playerId !== state.hostUserId) {
        return { valid: false, code: "NOT_HOST", message: "Only the studio host can start the round." };
      }
      return { valid: true };
    }

    if (action.type === "SUBMIT_TEXT") {
      if (state.phase !== "ROUND") {
        return { valid: false, code: "WRONG_PHASE", message: "Not currently accepting prompt or guess submissions." };
      }
      const plan = state.roundPlan[state.roundIndex];
      if (!plan || isDrawingRoundKind(plan.kind)) {
        return { valid: false, code: "EXPECTING_DRAWING", message: "This round requires a drawing, not text." };
      }
      const bookIdx = getAssignedBookIndex(state.ringOrder, playerId, state.roundIndex);
      const book = state.books[bookIdx];
      if (!book) {
        return { valid: false, code: "NO_BOOK", message: "No sketchbook assigned for this round." };
      }
      if (state.pendingSubmissions[book.id]) {
        return { valid: false, code: "ALREADY_SUBMITTED", message: "You already locked in your entry for this round." };
      }
      const clean = action.text.trim();
      if (!clean) {
        return { valid: false, code: "EMPTY_TEXT", message: "Write a short prompt or guess before clicking DONE!" };
      }
      return { valid: true };
    }

    if (action.type === "SUBMIT_DRAWING") {
      if (state.phase !== "ROUND") {
        return { valid: false, code: "WRONG_PHASE", message: "Not currently in a drawing round." };
      }
      const plan = state.roundPlan[state.roundIndex];
      if (!plan || !isDrawingRoundKind(plan.kind)) {
        return { valid: false, code: "EXPECTING_TEXT", message: "This round requires a written prompt or guess." };
      }
      const bookIdx = getAssignedBookIndex(state.ringOrder, playerId, state.roundIndex);
      const book = state.books[bookIdx];
      if (!book) {
        return { valid: false, code: "NO_BOOK", message: "No sketchbook assigned for this round." };
      }
      if (state.pendingSubmissions[book.id]) {
        return { valid: false, code: "ALREADY_SUBMITTED", message: "You already submitted your sketch for this round." };
      }
      if (action.drawing.ops.length === 0) {
        return {
          valid: false,
          code: "EMPTY_CANVAS",
          message: "Draw at least 1 stroke before clicking DONE!",
        };
      }
      if (plan.copiesPreviousCanvas) {
        const prev = getPreviousDrawingForBook(book);
        const prevCount = prev?.ops.length ?? 0;
        if (prevCount < SKETCH_MAX_OPS && action.drawing.ops.length <= prevCount) {
          return {
            valid: false,
            code: "NO_COMPLEMENT_ADDED",
            message: "Add at least 1 new stroke to complete or twist the doodle!",
          };
        }
      }
      return { valid: true };
    }

    if (
      action.type === "SHOWCASE_NEXT" ||
      action.type === "SHOWCASE_PREV" ||
      action.type === "SHOWCASE_SELECT_BOOK" ||
      action.type === "SHOWCASE_FINISH"
    ) {
      if (state.phase !== "SHOWCASE") {
        return { valid: false, code: "WRONG_PHASE", message: "Album Showcase controls are only active during Showcase." };
      }
      if (playerId !== state.hostUserId) {
        return { valid: false, code: "NOT_HOST", message: "Only the studio host can navigate the synchronized showcase." };
      }
      if (
        action.type === "SHOWCASE_SELECT_BOOK" &&
        (!Number.isInteger(action.bookIndex) ||
          action.bookIndex < 0 ||
          action.bookIndex >= state.books.length)
      ) {
        return { valid: false, code: "INVALID_BOOK", message: "Selected sketchbook does not exist." };
      }
      return { valid: true };
    }

    if (action.type === "TOGGLE_REACTION") {
      if (state.phase !== "SHOWCASE" && state.phase !== "FINISHED") {
        return { valid: false, code: "WRONG_PHASE", message: "Reactions unlock during the Album Showcase!" };
      }
      const book = state.books.find((b) => b.id === action.bookId);
      if (!book) {
        return { valid: false, code: "INVALID_BOOK", message: "Sketchbook not found." };
      }
      const entry = book.entries.find((e) => e.id === action.entryId);
      if (!entry) {
        return { valid: false, code: "INVALID_ENTRY", message: "Sketchbook entry not found." };
      }
      if (!SKETCH_REACTION_EMOJIS.includes(action.emoji)) {
        return { valid: false, code: "INVALID_EMOJI", message: "Unsupported reaction emoji." };
      }
      return { valid: true };
    }

    return { valid: false, code: "UNKNOWN_ACTION", message: "Unknown Draw Chain action." };
  },

  applyAction(
    state: SketchRelayState,
    playerId: string,
    action: SketchRelayAction
  ): ActionApplyResult<SketchRelayState, SketchRelayEvent> {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.message);
    }

    const events: SketchRelayEvent[] = [];

    if (action.type === "UPDATE_SETTINGS") {
      const nextMode = action.mode ?? state.mode;
      const nextSpeed = action.speed ?? state.speed;
      const nextDynamic = action.dynamicTimer ?? state.dynamicTimer;
      const nextPlan = buildRoundPlan(nextMode, nextSpeed, state.players.length);
      const nextState: SketchRelayState = {
        ...state,
        mode: nextMode,
        speed: nextSpeed,
        dynamicTimer: nextDynamic,
        roundPlan: nextPlan,
        dynamicSprintSec: SKETCH_SPEED_META[nextSpeed].dynamicSprintSec,
      };
      events.push({
        type: "SETTINGS_UPDATED",
        mode: nextMode,
        speed: nextSpeed,
        dynamicTimer: nextDynamic,
      });
      return { state: nextState, events };
    }

    if (action.type === "START_GAME") {
      const started = buildStartedState(state, events);
      return { state: started, events };
    }

    if (action.type === "SUBMIT_TEXT" || action.type === "SUBMIT_DRAWING") {
      const player = state.players.find((p) => p.userId === playerId)!;
      const plan = state.roundPlan[state.roundIndex]!;
      const bookIdx = getAssignedBookIndex(state.ringOrder, playerId, state.roundIndex);
      const book = state.books[bookIdx]!;
      const prevDrawing = plan.copiesPreviousCanvas ? getPreviousDrawingForBook(book) : null;
      const addedOpCount =
        action.type === "SUBMIT_DRAWING"
          ? Math.max(1, action.drawing.ops.length - (prevDrawing?.ops.length ?? 0))
          : 0;

      const entry: SketchEntry = {
        id: `${book.id}_r${state.roundIndex}`,
        roundIndex: state.roundIndex,
        roundKind: plan.kind,
        authorId: player.userId,
        authorName: player.displayName,
        ...(action.type === "SUBMIT_TEXT"
          ? { text: action.text.trim() }
          : { drawing: action.drawing, addedOpCount }),
        reactions: emptyReactions(),
      };

      const nextPending = { ...state.pendingSubmissions, [book.id]: entry };
      const submittedCount = Object.keys(nextPending).length;
      const totalPlayers = state.players.length;

      events.push({
        type: "PLAYER_SUBMITTED",
        playerId,
        submittedCount,
        totalPlayers,
      });

      let nextState: SketchRelayState = {
        ...state,
        pendingSubmissions: nextPending,
      };

      // All players done -> advance round immediately!
      if (submittedCount >= totalPlayers) {
        nextState = commitPendingRound(nextState, events);
        return { state: nextState, events };
      }

      // Dynamic Timer majority trigger!
      const threshold = getMajorityThreshold(totalPlayers);
      if (
        nextState.dynamicTimer &&
        !nextState.dynamicTimerTriggered &&
        submittedCount >= threshold
      ) {
        nextState = {
          ...nextState,
          dynamicTimerTriggered: true,
          log: appendLog(
            nextState,
            `Majority done (${submittedCount}/${totalPlayers})! Dynamic Timer started: ${nextState.dynamicSprintSec}s left!`,
            "terracotta"
          ),
        };
        events.push({
          type: "DYNAMIC_TIMER_TRIGGERED",
          roundIndex: nextState.roundIndex,
          sprintSec: nextState.dynamicSprintSec,
        });
      }

      return { state: nextState, events };
    }

    if (action.type === "SHOWCASE_NEXT") {
      const curBook = state.books[state.showcaseBookIndex];
      const maxStep = Math.max(0, (curBook?.entries.length ?? 1) - 1);

      if (state.mode !== "animation" && state.showcaseStepIndex < maxStep) {
        const nextStep = state.showcaseStepIndex + 1;
        events.push({
          type: "SHOWCASE_NAVIGATED",
          bookIndex: state.showcaseBookIndex,
          stepIndex: nextStep,
        });
        return {
          state: { ...state, showcaseStepIndex: nextStep },
          events,
        };
      }

      if (state.showcaseBookIndex + 1 < state.books.length) {
        const nextBookIdx = state.showcaseBookIndex + 1;
        const nextBook = state.books[nextBookIdx];
        const nextStep =
          state.mode === "animation" ? Math.max(0, (nextBook?.entries.length ?? 1) - 1) : 0;
        events.push({
          type: "SHOWCASE_NAVIGATED",
          bookIndex: nextBookIdx,
          stepIndex: nextStep,
        });
        return {
          state: {
            ...state,
            showcaseBookIndex: nextBookIdx,
            showcaseStepIndex: nextStep,
          },
          events,
        };
      }

      // End of last book -> finalize with Superlative Awards!
      const awards = computeSuperlativeAwards(state);
      const finishedState: SketchRelayState = {
        ...state,
        phase: "FINISHED",
        awards,
        log: appendLog(state, "Album Showcase complete! Superlative Awards presented!", "gold"),
      };
      events.push({ type: "GAME_FINISHED", awardCount: awards.length });
      return { state: finishedState, events };
    }

    if (action.type === "SHOWCASE_PREV") {
      if (state.mode !== "animation" && state.showcaseStepIndex > 0) {
        const prevStep = state.showcaseStepIndex - 1;
        events.push({
          type: "SHOWCASE_NAVIGATED",
          bookIndex: state.showcaseBookIndex,
          stepIndex: prevStep,
        });
        return { state: { ...state, showcaseStepIndex: prevStep }, events };
      }
      if (state.showcaseBookIndex > 0) {
        const prevBookIdx = state.showcaseBookIndex - 1;
        const prevBook = state.books[prevBookIdx];
        const prevStep = Math.max(0, (prevBook?.entries.length ?? 1) - 1);
        events.push({
          type: "SHOWCASE_NAVIGATED",
          bookIndex: prevBookIdx,
          stepIndex: prevStep,
        });
        return {
          state: {
            ...state,
            showcaseBookIndex: prevBookIdx,
            showcaseStepIndex: prevStep,
          },
          events,
        };
      }
      return { state, events };
    }

    if (action.type === "SHOWCASE_SELECT_BOOK") {
      const targetBook = state.books[action.bookIndex];
      const stepIndex =
        state.mode === "animation"
          ? Math.max(0, (targetBook?.entries.length ?? 1) - 1)
          : 0;
      events.push({
        type: "SHOWCASE_NAVIGATED",
        bookIndex: action.bookIndex,
        stepIndex,
      });
      return {
        state: {
          ...state,
          showcaseBookIndex: action.bookIndex,
          showcaseStepIndex: stepIndex,
        },
        events,
      };
    }

    if (action.type === "SHOWCASE_FINISH") {
      const awards = computeSuperlativeAwards(state);
      const finishedState: SketchRelayState = {
        ...state,
        phase: "FINISHED",
        awards,
        log: appendLog(state, "Album Showcase wrapped! Superlative Awards presented!", "gold"),
      };
      events.push({ type: "GAME_FINISHED", awardCount: awards.length });
      return { state: finishedState, events };
    }

    if (action.type === "TOGGLE_REACTION") {
      let added = false;
      let authorId = "";

      const nextBooks = state.books.map((book) => {
        if (book.id !== action.bookId) return book;
        return {
          ...book,
          entries: book.entries.map((entry) => {
            if (entry.id !== action.entryId) return entry;
            authorId = entry.authorId;
            const currentList = entry.reactions[action.emoji] ?? [];
            const exists = currentList.includes(playerId);
            added = !exists;
            const nextList = exists
              ? currentList.filter((id) => id !== playerId)
              : [...currentList, playerId];
            return {
              ...entry,
              reactions: {
                ...entry.reactions,
                [action.emoji]: nextList,
              },
            };
          }),
        };
      });

      const nextPlayers = state.players.map((p) => {
        if (p.userId !== authorId) return p;
        return {
          ...p,
          reactionsReceived: Math.max(0, p.reactionsReceived + (added ? 1 : -1)),
        };
      });

      events.push({
        type: "REACTION_TOGGLED",
        bookId: action.bookId,
        entryId: action.entryId,
        emoji: action.emoji,
        playerId,
        added,
      });

      const nextBase: SketchRelayState = {
        ...state,
        books: nextBooks,
        players: nextPlayers,
      };
      const nextState: SketchRelayState =
        state.phase === "FINISHED"
          ? { ...nextBase, awards: computeSuperlativeAwards(nextBase) }
          : nextBase;
      return { state: nextState, events };
    }

    throw new Error("Unhandled Draw Chain action.");
  },

  onTurnTimeout(state: SketchRelayState): ActionApplyResult<SketchRelayState, SketchRelayEvent> {
    if (state.phase === "FINISHED") {
      return { state, events: [] };
    }

    if (state.phase === "SETUP") {
      return this.applyAction(state, state.hostUserId, { type: "START_GAME" });
    }

    if (state.phase === "SHOWCASE") {
      return this.applyAction(state, state.hostUserId, { type: "SHOWCASE_NEXT" });
    }

    // ROUND timeout: auto-submit crisp fallbacks for any players who haven't locked in yet!
    const plan = state.roundPlan[state.roundIndex];
    if (!plan) return { state, events: [] };

    let cur = state;
    const allEvents: SketchRelayEvent[] = [];
    const usedTexts = new Set<string>();
    for (const sub of Object.values(cur.pendingSubmissions)) {
      if (sub.text) usedTexts.add(sub.text);
    }

    for (const p of state.players) {
      if (cur.phase !== "ROUND" || cur.roundIndex !== state.roundIndex) break;
      const bookIdx = getAssignedBookIndex(cur.ringOrder, p.userId, cur.roundIndex);
      const book = cur.books[bookIdx];
      if (!book || cur.pendingSubmissions[book.id]) continue;

      if (isDrawingRoundKind(plan.kind)) {
        const prevDrawing = plan.copiesPreviousCanvas ? getPreviousDrawingForBook(book) : null;
        const res = this.applyAction(cur, p.userId, {
          type: "SUBMIT_DRAWING",
          drawing: makeFallbackDrawing(prevDrawing),
        });
        cur = res.state;
        allEvents.push(...res.events);
      } else {
        const picked = pickRandomPrompt(cur.rngSeed + p.seatIndex * 17, usedTexts);
        cur = { ...cur, rngSeed: picked.nextSeed };
        const fallbackText =
          plan.kind === "WRITE" ? picked.prompt.text : "A mysterious last-second doodle!";
        usedTexts.add(fallbackText);
        const res = this.applyAction(cur, p.userId, {
          type: "SUBMIT_TEXT",
          text: fallbackText,
        });
        cur = res.state;
        allEvents.push(...res.events);
      }
    }

    return { state: cur, events: allEvents };
  },

  getPublicState(state: SketchRelayState): SketchPublicState {
    const submittedAuthorIds = new Set<string>();
    for (const sub of Object.values(state.pendingSubmissions)) {
      submittedAuthorIds.add(sub.authorId);
    }

    const publicPlayers: SketchPublicPlayer[] = state.players.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      seatIndex: p.seatIndex,
      avatarColor: p.avatarColor,
      isHost: p.userId === state.hostUserId,
      hasSubmitted: submittedAuthorIds.has(p.userId),
      reactionsReceived: p.reactionsReceived,
      totalStrokesDrawn: p.totalStrokesDrawn,
    }));

    const showBooks = state.phase === "SHOWCASE" || state.phase === "FINISHED";
    const currentRound =
      state.phase === "ROUND" ? (state.roundPlan[state.roundIndex] ?? null) : null;

    return {
      mode: state.mode,
      speed: state.speed,
      dynamicTimer: state.dynamicTimer,
      phase: state.phase,
      hostUserId: state.hostUserId,
      playerCount: state.players.length,
      estimatedMinutes: estimateMatchMinutes(state.mode, state.speed, state.players.length),
      players: publicPlayers,
      roundPlan: state.roundPlan,
      roundIndex: state.roundIndex,
      totalRounds: state.roundPlan.length,
      currentRound,
      submittedPlayerIds: Array.from(submittedAuthorIds),
      majorityThreshold: getMajorityThreshold(state.players.length),
      dynamicTimerTriggered: state.dynamicTimerTriggered,
      dynamicSprintSec: state.dynamicSprintSec,
      books: showBooks ? state.books : [],
      showcaseBookIndex: state.showcaseBookIndex,
      showcaseStepIndex: state.showcaseStepIndex,
      awards: state.awards,
      log: state.log,
    };
  },

  getPrivateState(state: SketchRelayState, playerId: string): SketchPrivateState {
    const player = state.players.find((p) => p.userId === playerId);
    const isHost = playerId === state.hostUserId;

    if (!player) {
      return {
        playerId,
        isHost: false,
        canConfigure: false,
        canStartGame: false,
        canSubmit: false,
        hasSubmitted: false,
        assignedBookId: null,
        assignedBookOwnerName: null,
        roundKind: null,
        promptToDraw: null,
        drawingToView: null,
        baseDrawing: null,
        onionSkinDrawing: null,
        inspirationHint: null,
        mySubmission: null,
      };
    }

    if (state.phase !== "ROUND") {
      return {
        playerId,
        isHost,
        canConfigure: state.phase === "SETUP" && isHost,
        canStartGame: state.phase === "SETUP" && isHost,
        canSubmit: false,
        hasSubmitted: false,
        assignedBookId: null,
        assignedBookOwnerName: null,
        roundKind: null,
        promptToDraw: null,
        drawingToView: null,
        baseDrawing: null,
        onionSkinDrawing: null,
        inspirationHint: null,
        mySubmission: null,
      };
    }

    const plan = state.roundPlan[state.roundIndex]!;
    const bookIdx = getAssignedBookIndex(state.ringOrder, playerId, state.roundIndex);
    const book = state.books[bookIdx];
    const mySubmission = book ? (state.pendingSubmissions[book.id] ?? null) : null;
    const prevEntry = book && book.entries.length > 0 ? book.entries[book.entries.length - 1]! : null;
    const prevDrawing = getPreviousDrawingForBook(book);
    const prevText = getPreviousTextForBook(book);

    let promptToDraw: string | null = null;
    let drawingToView: SketchDrawing | null = null;
    let baseDrawing: SketchDrawing | null = null;
    let onionSkinDrawing: SketchDrawing | null = null;
    let inspirationHint: string | null = null;

    if (plan.kind === "DRAW") {
      promptToDraw = prevEntry?.text ?? prevText ?? "A cozy café surprise";
    } else if (plan.kind === "REDRAW" || plan.kind === "GUESS") {
      drawingToView = prevEntry?.drawing ?? prevDrawing;
    } else if (plan.kind === "DRAW_STARTER") {
      inspirationHint =
        COMPLEMENT_STARTER_HINTS[bookIdx % COMPLEMENT_STARTER_HINTS.length] ??
        COMPLEMENT_STARTER_HINTS[0]!;
    } else if (plan.kind === "DRAW_COMPLEMENT") {
      baseDrawing = prevDrawing;
      onionSkinDrawing = prevDrawing;
    } else if (plan.kind === "ANIMATE_FRAME") {
      if (state.roundIndex === 0) {
        const animHint =
          ANIMATION_THEME_HINTS[bookIdx % ANIMATION_THEME_HINTS.length] ??
          ANIMATION_THEME_HINTS[0]!;
        inspirationHint = `Idea: ${animHint.text}`;
      } else {
        onionSkinDrawing = prevDrawing;
      }
    }

    return {
      playerId,
      isHost,
      canConfigure: false,
      canStartGame: false,
      canSubmit: !mySubmission,
      hasSubmitted: Boolean(mySubmission),
      assignedBookId: book?.id ?? null,
      assignedBookOwnerName: book?.ownerName ?? null,
      roundKind: plan.kind,
      promptToDraw,
      drawingToView,
      baseDrawing,
      onionSkinDrawing,
      inspirationHint,
      mySubmission,
    };
  },

  getDisplayState(state: SketchRelayState): SketchDisplayState {
    return {
      phase: state.phase,
      mode: state.mode,
      roundIndex: state.roundIndex,
      totalRounds: state.roundPlan.length,
      submittedCount: Object.keys(state.pendingSubmissions).length,
      playerCount: state.players.length,
    };
  },

  isGameCompleted(state: SketchRelayState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: SketchRelayState): GameResultSummary | null {
    if (state.phase !== "FINISHED") return null;

    const awardsByPlayer = new Map<string, SketchSuperlativeAward>();
    for (const a of state.awards) {
      if (!awardsByPlayer.has(a.winnerId)) {
        awardsByPlayer.set(a.winnerId, a);
      }
    }

    const scored = state.players.map((p) => {
      const award = awardsByPlayer.get(p.userId);
      const score =
        p.submittedRounds * 10 +
        p.reactionsReceived * 5 +
        (award ? 15 : 0) +
        Math.min(10, Math.floor(p.totalStrokesDrawn / 3));
      return {
        userId: p.userId,
        displayName: p.displayName,
        score,
        roleLabel: award ? `${award.emoji} ${award.title}` : "Café Sketch Artist",
      };
    });

    const topScore = Math.max(...scored.map((s) => s.score), 0);
    const winners = scored.filter((s) => s.score === topScore);

    return {
      winningTeam:
        winners.length === 1
          ? winners[0]!.displayName
          : `${winners.map((w) => w.displayName).join(" & ")}`,
      headline: `${SKETCH_MODE_PRESETS[state.mode].name} Gallery Complete — ${state.books.length} sketchbooks unveiled!`,
      players: scored.map((s) => ({
        userId: s.userId,
        displayName: s.displayName,
        score: s.score,
        isWinner: s.score === topScore,
        roleLabel: s.roleLabel,
      })),
    };
  },
};

export const SKETCH_REACTION_LABELS: Record<SketchReactionEmoji, string> = {
  "😂": "Hilarious",
  "🔥": "Fire Art",
  "🤯": "Plot Twist",
  "🎨": "Masterpiece",
};

export function getEntryReactionCount(entry: SketchEntry): number {
  let sum = 0;
  for (const emoji of SKETCH_REACTION_EMOJIS) {
    sum += entry.reactions[emoji]?.length ?? 0;
  }
  return sum;
}
