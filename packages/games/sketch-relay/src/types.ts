import { z } from "zod";

export const SKETCH_CANVAS_WIDTH = 800;
export const SKETCH_CANVAS_HEIGHT = 500;
export const SKETCH_DEFAULT_BG = "#FFFDF8";
export const SKETCH_MAX_DRAWING_BYTES = 60_000;
export const SKETCH_MAX_OPS = 220;
export const SKETCH_MAX_PROMPT_LENGTH = 110;

export type SketchRelayMode =
  | "telephone"
  | "knockoff"
  | "sandwich"
  | "complement"
  | "animation";

export type SketchSpeed = "fast" | "normal" | "relaxed";

export type SketchPhase = "SETUP" | "ROUND" | "SHOWCASE" | "FINISHED";

export type SketchRoundKind =
  | "WRITE"
  | "DRAW"
  | "REDRAW"
  | "GUESS"
  | "DRAW_STARTER"
  | "DRAW_COMPLEMENT"
  | "ANIMATE_FRAME";

export type SketchReactionEmoji = "😂" | "🔥" | "🤯" | "🎨";

export const SKETCH_REACTION_EMOJIS: readonly SketchReactionEmoji[] = [
  "😂",
  "🔥",
  "🤯",
  "🎨",
] as const;

export const SKETCH_PALETTE_SWATCHES: readonly string[] = [
  "#261C19", // Espresso Ink
  "#6B5B53", // Warm Slate
  "#A89F97", // Pebble Gray
  "#FFFDF8", // Cream Paper
  "#D9483B", // Crimson
  "#F07449", // Terracotta Tangerine
  "#F2B749", // Sunlit Amber
  "#F6E05E", // Lemon Butter
  "#8BC34A", // Meadow Lime
  "#3D9468", // Café Sage
  "#217A6B", // Pine Teal
  "#3AA6B9", // Sky Cerulean
  "#2F66B0", // Cobalt Blue
  "#5D4DB2", // Indigo Plum
  "#9B59B6", // Lavender Grape
  "#E56B9A", // Berry Pink
  "#F3B89E", // Warm Peach
  "#8C583A", // Oak Brown
] as const;

export const SKETCH_BRUSH_SIZES: readonly number[] = [3, 6, 12, 22, 36] as const;

export interface SketchModePresetMeta {
  id: SketchRelayMode;
  name: string;
  tagline: string;
  summary: string;
  flowLabels: string[];
  badge: string;
  supportsOnionSkin: boolean;
  isFlipbook: boolean;
}

export const SKETCH_MODE_PRESETS: Record<SketchRelayMode, SketchModePresetMeta> = {
  telephone: {
    id: "telephone",
    name: "Classic Telephone",
    tagline: "Write a wild prompt, draw it, then guess what it morphed into!",
    summary:
      "Alternating prompts and sketches pass around the café table until every sketchbook returns gloriously mutated.",
    flowLabels: ["Write", "Draw", "Guess", "Draw..."],
    badge: "Party Favorite",
    supportsOnionSkin: false,
    isFlipbook: false,
  },
  knockoff: {
    id: "knockoff",
    name: "Speed Knock-Off",
    tagline: "Draw the prompt, then redraw the last picture faster & faster!",
    summary:
      "Each redraw round shrinks the clock so detailed scenes turn into frantic stick-figure masterpieces.",
    flowLabels: ["Write", "Draw", "Faster Redraw", "Turbo Redraw"],
    badge: "Fast & Frantic",
    supportsOnionSkin: false,
    isFlipbook: false,
  },
  sandwich: {
    id: "sandwich",
    name: "Sandwich",
    tagline: "Prompt → Draw → Redraw → Final Guess! Taste the plot twist.",
    summary:
      "Two back-to-back drawing rounds form the crispy filling between an opening prompt and a blind final guess.",
    flowLabels: ["Prompt", "Draw", "Redraw", "Final Guess"],
    badge: "Compact 4-Step",
    supportsOnionSkin: false,
    isFlipbook: false,
  },
  complement: {
    id: "complement",
    name: "Finish the Doodle",
    tagline: "Draw starter squiggles — the next artist completes & twists your canvas!",
    summary:
      "Every canvas copies forward with optional Onion-Skin so teammates build surprising art right on top of each other.",
    flowLabels: ["Starter Lines", "Add & Twist", "Finish Canvas", "Gallery Title"],
    badge: "Co-op Canvas",
    supportsOnionSkin: true,
    isFlipbook: false,
  },
  animation: {
    id: "animation",
    name: "Flipbook Studio",
    tagline: "Animate frame-by-frame with Onion-Skin ghosting into a looping cartoon!",
    summary:
      "See the previous player's frame as a faint ghost, draw the next motion beat, and watch the looping Flipbook together.",
    flowLabels: ["Frame 1", "Frame 2", "Frame 3", "Looping Flipbook!"],
    badge: "Onion-Skin GIF",
    supportsOnionSkin: true,
    isFlipbook: true,
  },
};

export const SKETCH_MODE_ORDER: readonly SketchRelayMode[] = [
  "telephone",
  "knockoff",
  "sandwich",
  "complement",
  "animation",
] as const;

export interface SketchSpeedMeta {
  id: SketchSpeed;
  label: string;
  subtitle: string;
  writeSec: number;
  drawSec: number;
  guessSec: number;
  starterSec: number;
  animateSec: number;
  dynamicSprintSec: number;
}

export const SKETCH_SPEED_META: Record<SketchSpeed, SketchSpeedMeta> = {
  fast: {
    id: "fast",
    label: "Fast",
    subtitle: "Quick sketches · 45s draw",
    writeSec: 25,
    drawSec: 45,
    guessSec: 25,
    starterSec: 28,
    animateSec: 36,
    dynamicSprintSec: 18,
  },
  normal: {
    id: "normal",
    label: "Normal",
    subtitle: "Cozy pace · 70s draw",
    writeSec: 35,
    drawSec: 70,
    guessSec: 35,
    starterSec: 42,
    animateSec: 52,
    dynamicSprintSec: 25,
  },
  relaxed: {
    id: "relaxed",
    label: "Relaxed",
    subtitle: "Detail lovers · 105s draw",
    writeSec: 50,
    drawSec: 105,
    guessSec: 50,
    starterSec: 60,
    animateSec: 72,
    dynamicSprintSec: 35,
  },
};

const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a 6-digit hex code.");

const BoundedXSchema = z.number().finite().min(0).max(SKETCH_CANVAS_WIDTH);
const BoundedYSchema = z.number().finite().min(0).max(SKETCH_CANVAS_HEIGHT);

export const SketchStrokeOpSchema = z.object({
  kind: z.literal("stroke"),
  color: HexColorSchema,
  size: z.number().finite().min(1).max(64),
  eraser: z.boolean().optional(),
  // Flat [x0, y0, x1, y1, ...] coordinate pairs for ultra-compact payloads
  points: z
    .array(z.number().finite().min(0).max(SKETCH_CANVAS_WIDTH))
    .min(2)
    .max(1200)
    .refine((arr) => arr.length % 2 === 0, "Stroke points must be [x, y] pairs."),
});

export const SketchLineOpSchema = z.object({
  kind: z.literal("line"),
  color: HexColorSchema,
  size: z.number().finite().min(1).max(64),
  x1: BoundedXSchema,
  y1: BoundedYSchema,
  x2: BoundedXSchema,
  y2: BoundedYSchema,
});

export const SketchRectOpSchema = z.object({
  kind: z.literal("rect"),
  color: HexColorSchema,
  size: z.number().finite().min(1).max(64),
  x: BoundedXSchema,
  y: BoundedYSchema,
  w: z.number().finite().min(-SKETCH_CANVAS_WIDTH).max(SKETCH_CANVAS_WIDTH),
  h: z.number().finite().min(-SKETCH_CANVAS_HEIGHT).max(SKETCH_CANVAS_HEIGHT),
  filled: z.boolean().optional(),
});

export const SketchEllipseOpSchema = z.object({
  kind: z.literal("ellipse"),
  color: HexColorSchema,
  size: z.number().finite().min(1).max(64),
  cx: BoundedXSchema,
  cy: BoundedYSchema,
  rx: z.number().finite().min(0).max(SKETCH_CANVAS_WIDTH),
  ry: z.number().finite().min(0).max(SKETCH_CANVAS_HEIGHT),
  filled: z.boolean().optional(),
});

export const SketchFillOpSchema = z.object({
  kind: z.literal("fill"),
  color: HexColorSchema,
  x: BoundedXSchema,
  y: BoundedYSchema,
});

export const SketchOpSchema = z.discriminatedUnion("kind", [
  SketchStrokeOpSchema,
  SketchLineOpSchema,
  SketchRectOpSchema,
  SketchEllipseOpSchema,
  SketchFillOpSchema,
]);

export type SketchOp = z.infer<typeof SketchOpSchema>;

export const SketchDrawingSchema = z
  .object({
    width: z.literal(SKETCH_CANVAS_WIDTH),
    height: z.literal(SKETCH_CANVAS_HEIGHT),
    background: HexColorSchema.default(SKETCH_DEFAULT_BG),
    ops: z.array(SketchOpSchema).max(SKETCH_MAX_OPS),
  })
  .refine(
    (drawing) => JSON.stringify(drawing).length <= SKETCH_MAX_DRAWING_BYTES,
    `Drawing exceeds ${SKETCH_MAX_DRAWING_BYTES} bytes compact limit.`
  );

export type SketchDrawing = z.infer<typeof SketchDrawingSchema>;

export function createEmptyDrawing(background = SKETCH_DEFAULT_BG): SketchDrawing {
  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background,
    ops: [],
  };
}

export interface SketchRelayConfig {
  mode?: SketchRelayMode;
  speed?: SketchSpeed;
  dynamicTimer?: boolean;
  /** Skip the in-room Studio Setup picker and launch Round 1 immediately. */
  autoStart?: boolean;
}

export interface SketchPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  avatarColor: string;
  submittedRounds: number;
  totalStrokesDrawn: number;
  reactionsReceived: number;
}

export interface SketchEntry {
  id: string;
  roundIndex: number;
  roundKind: SketchRoundKind;
  authorId: string;
  authorName: string;
  text?: string;
  drawing?: SketchDrawing;
  /** Number of new operations drawn by this author (for Complement mode gating & stats) */
  addedOpCount?: number;
  reactions: Record<SketchReactionEmoji, string[]>;
}

export interface SketchBook {
  id: string;
  ownerId: string;
  ownerName: string;
  entries: SketchEntry[];
}

export interface SketchSuperlativeAward {
  id: string;
  title: string;
  emoji: string;
  winnerId: string;
  winnerName: string;
  reason: string;
}

export interface SketchLogEntry {
  id: string;
  text: string;
  tone: "neutral" | "gold" | "sage" | "terracotta";
}

export interface SketchRoundPlan {
  roundIndex: number;
  kind: SketchRoundKind;
  durationSec: number;
  label: string;
  shortHint: string;
  usesOnionSkin: boolean;
  copiesPreviousCanvas: boolean;
}

export interface SketchRelayState {
  mode: SketchRelayMode;
  speed: SketchSpeed;
  dynamicTimer: boolean;
  rngSeed: number;
  phase: SketchPhase;
  hostUserId: string;
  players: SketchPlayer[];
  /** Deterministic permutation of player userIds determining relay passing ring */
  ringOrder: string[];
  roundPlan: SketchRoundPlan[];
  roundIndex: number;
  /** Active round submissions keyed by bookId (hidden until SHOWCASE!) */
  pendingSubmissions: Record<string, SketchEntry>;
  /** True once majority of players finish in a Dynamic Timer round */
  dynamicTimerTriggered: boolean;
  /** Effective sprint duration when dynamic timer triggers */
  dynamicSprintSec: number;
  books: SketchBook[];
  showcaseBookIndex: number;
  showcaseStepIndex: number;
  awards: SketchSuperlativeAward[];
  log: SketchLogEntry[];
}

export interface SketchPublicPlayer {
  userId: string;
  displayName: string;
  seatIndex: number;
  avatarColor: string;
  isHost: boolean;
  hasSubmitted: boolean;
  reactionsReceived: number;
  totalStrokesDrawn: number;
}

export interface SketchPublicState {
  mode: SketchRelayMode;
  speed: SketchSpeed;
  dynamicTimer: boolean;
  phase: SketchPhase;
  hostUserId: string;
  playerCount: number;
  estimatedMinutes: { min: number; max: number };
  players: SketchPublicPlayer[];
  roundPlan: SketchRoundPlan[];
  roundIndex: number;
  totalRounds: number;
  currentRound: SketchRoundPlan | null;
  submittedPlayerIds: string[];
  majorityThreshold: number;
  dynamicTimerTriggered: boolean;
  dynamicSprintSec: number;
  /** Exposed only in SHOWCASE and FINISHED so nothing leaks during active rounds! */
  books: SketchBook[];
  showcaseBookIndex: number;
  showcaseStepIndex: number;
  awards: SketchSuperlativeAward[];
  log: SketchLogEntry[];
}

export interface SketchPrivateState {
  playerId: string;
  isHost: boolean;
  canConfigure: boolean;
  canStartGame: boolean;
  canSubmit: boolean;
  hasSubmitted: boolean;
  assignedBookId: string | null;
  assignedBookOwnerName: string | null;
  roundKind: SketchRoundKind | null;
  /** Text prompt to draw (in DRAW round) or null */
  promptToDraw: string | null;
  /** Drawing to guess (GUESS), redraw (REDRAW), or inspect */
  drawingToView: SketchDrawing | null;
  /** Locked previous canvas to draw ON TOP of (DRAW_COMPLEMENT) */
  baseDrawing: SketchDrawing | null;
  /** Translucent previous frame reference (ANIMATE_FRAME or DRAW_COMPLEMENT) */
  onionSkinDrawing: SketchDrawing | null;
  /** Optional creative theme hint for Flipbook Frame 1 or Starter Lines */
  inspirationHint: string | null;
  /** Player's own submitted entry for the current round (so they can preview while waiting) */
  mySubmission: SketchEntry | null;
}

export interface SketchDisplayState {
  phase: SketchPhase;
  mode: SketchRelayMode;
  roundIndex: number;
  totalRounds: number;
  submittedCount: number;
  playerCount: number;
}

export type SketchRelayEvent =
  | { type: "SETTINGS_UPDATED"; mode: SketchRelayMode; speed: SketchSpeed; dynamicTimer: boolean }
  | { type: "GAME_STARTED"; mode: SketchRelayMode; totalRounds: number }
  | { type: "PLAYER_SUBMITTED"; playerId: string; submittedCount: number; totalPlayers: number }
  | { type: "DYNAMIC_TIMER_TRIGGERED"; roundIndex: number; sprintSec: number }
  | { type: "ROUND_ADVANCED"; roundIndex: number; kind: SketchRoundKind; durationSec: number }
  | { type: "SHOWCASE_STARTED"; bookCount: number }
  | { type: "SHOWCASE_NAVIGATED"; bookIndex: number; stepIndex: number }
  | { type: "REACTION_TOGGLED"; bookId: string; entryId: string; emoji: SketchReactionEmoji; playerId: string; added: boolean }
  | { type: "GAME_FINISHED"; awardCount: number };

export const SketchRelayActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("UPDATE_SETTINGS"),
    mode: z.enum(["telephone", "knockoff", "sandwich", "complement", "animation"]).optional(),
    speed: z.enum(["fast", "normal", "relaxed"]).optional(),
    dynamicTimer: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("START_GAME"),
  }),
  z.object({
    type: z.literal("SUBMIT_TEXT"),
    text: z.string().trim().min(1, "Write a short prompt or guess first!").max(SKETCH_MAX_PROMPT_LENGTH),
  }),
  z.object({
    type: z.literal("SUBMIT_DRAWING"),
    drawing: SketchDrawingSchema,
  }),
  z.object({
    type: z.literal("SHOWCASE_NEXT"),
  }),
  z.object({
    type: z.literal("SHOWCASE_PREV"),
  }),
  z.object({
    type: z.literal("SHOWCASE_SELECT_BOOK"),
    bookIndex: z.number().int().min(0).max(16),
  }),
  z.object({
    type: z.literal("SHOWCASE_FINISH"),
  }),
  z.object({
    type: z.literal("TOGGLE_REACTION"),
    bookId: z.string().min(1),
    entryId: z.string().min(1),
    emoji: z.enum(["😂", "🔥", "🤯", "🎨"]),
  }),
]);

export type SketchRelayAction = z.infer<typeof SketchRelayActionSchema>;

export const SKETCH_QUICK_LINES = [
  "Wait until you see what I drew 😂",
  "My hands are shaking on this timer!",
  "Trust the process, it makes sense!",
  "Okay THAT plot twist is legendary 🤯",
  "Museum-grade café masterpiece 🎨",
  "Speed Knock-Off is pure chaos 🔥",
  "How did it turn into THAT?!",
  "Flipbook looks so smooth!",
] as const;
