import { nextRandom } from "@tablefolk/game-engine";
import {
  ANIMATION_THEME_HINTS,
  matchThemeFromText,
  pickRandomPrompt,
  type DoodleTheme,
} from "./prompts.js";
import {
  SKETCH_CANVAS_HEIGHT,
  SKETCH_CANVAS_WIDTH,
  SKETCH_DEFAULT_BG,
  SKETCH_MAX_OPS,
  SKETCH_REACTION_EMOJIS,
  type SketchDrawing,
  type SketchOp,
  type SketchPrivateState,
  type SketchPublicState,
  type SketchRelayAction,
} from "./types.js";

function clampX(x: number): number {
  return Math.max(4, Math.min(SKETCH_CANVAS_WIDTH - 4, Math.round(x)));
}

function clampY(y: number): number {
  return Math.max(4, Math.min(SKETCH_CANVAS_HEIGHT - 4, Math.round(y)));
}

function jitterPoints(
  pts: readonly number[],
  jitterAmt: number,
  rand: () => number,
  dx = 0,
  dy = 0
): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i]! + dx + (rand() - 0.5) * jitterAmt * 2;
    const y = pts[i + 1]! + dy + (rand() - 0.5) * jitterAmt * 2;
    out.push(clampX(x), clampY(y));
  }
  return out;
}

/**
 * Generates recognizable, charming, compact vector-stroke doodles across 16 themes!
 * Each drawing uses ~10–22 ops (< 1.5KB JSON) and renders crisply on the 800×500 sketchbook.
 */
export function generateBotDoodle(
  theme: DoodleTheme,
  rngSeed: number,
  options?: { dx?: number; dy?: number; jitter?: number }
): SketchDrawing {
  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };
  const dx = options?.dx ?? Math.round((rand() - 0.5) * 32);
  const dy = options?.dy ?? Math.round((rand() - 0.5) * 20);
  const jitter = options?.jitter ?? 3;

  const ops: SketchOp[] = [];
  const ink = "#261C19";

  const stroke = (color: string, size: number, pts: number[]) => {
    ops.push({
      kind: "stroke",
      color,
      size,
      points: jitterPoints(pts, jitter, rand, dx, dy),
    });
  };
  const ellipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    color: string,
    size = 6,
    filled = false
  ) => {
    ops.push({
      kind: "ellipse",
      cx: clampX(cx + dx),
      cy: clampY(cy + dy),
      rx: Math.max(2, Math.round(rx)),
      ry: Math.max(2, Math.round(ry)),
      color,
      size,
      filled,
    });
  };
  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    size = 6,
    filled = false
  ) => {
    ops.push({
      kind: "rect",
      x: clampX(x + dx),
      y: clampY(y + dy),
      w: Math.round(w),
      h: Math.round(h),
      color,
      size,
      filled,
    });
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, size = 6) => {
    ops.push({
      kind: "line",
      x1: clampX(x1 + dx),
      y1: clampY(y1 + dy),
      x2: clampX(x2 + dx),
      y2: clampY(y2 + dy),
      color,
      size,
    });
  };

  switch (theme) {
    case "cat": {
      const fur = rand() < 0.5 ? "#F07449" : "#A89F97";
      // Body & round head
      ellipse(400, 330, 90, 72, fur, 6, true);
      ellipse(400, 330, 90, 72, ink, 6, false);
      ellipse(400, 200, 78, 68, fur, 6, true);
      ellipse(400, 200, 78, 68, ink, 6, false);
      // Pointy cat ears
      stroke(ink, 7, [335, 160, 330, 95, 380, 140]);
      stroke(ink, 7, [465, 160, 470, 95, 420, 140]);
      // Eyes & grumpy brows
      ellipse(372, 195, 9, 10, ink, 4, true);
      ellipse(428, 195, 9, 10, ink, 4, true);
      line(356, 176, 386, 184, ink, 5);
      line(444, 176, 414, 184, ink, 5);
      // Nose & whiskers
      ellipse(400, 215, 8, 6, "#E56B9A", 4, true);
      stroke(ink, 5, [388, 232, 400, 224, 412, 232]);
      line(310, 208, 355, 212, ink, 4);
      line(312, 225, 355, 222, ink, 4);
      line(445, 212, 490, 208, ink, 4);
      line(445, 222, 488, 225, ink, 4);
      // Swishy tail
      stroke(ink, 10, [485, 360, 545, 335, 560, 275, 535, 240]);
      break;
    }

    case "pizza": {
      // Big golden slice triangle + crust
      stroke("#F2B749", 28, [250, 130, 550, 130]);
      stroke("#8C583A", 8, [242, 118, 558, 118, 558, 148, 242, 148, 242, 118]);
      stroke("#F6E05E", 26, [275, 158, 400, 395, 525, 158, 275, 158]);
      stroke(ink, 7, [250, 148, 400, 420, 550, 148, 250, 148]);
      // Pepperoni circles!
      ellipse(355, 205, 22, 22, "#D9483B", 4, true);
      ellipse(445, 208, 22, 22, "#D9483B", 4, true);
      ellipse(402, 275, 24, 24, "#D9483B", 4, true);
      ellipse(382, 340, 16, 16, "#D9483B", 4, true);
      // Melting cheese drip + happy face
      stroke("#F2B749", 10, [308, 258, 304, 305]);
      ellipse(376, 178, 6, 7, ink, 3, true);
      ellipse(424, 178, 6, 7, ink, 3, true);
      stroke(ink, 5, [388, 192, 400, 200, 412, 192]);
      break;
    }

    case "rocket": {
      // Starry sparkles
      stroke("#F2B749", 6, [180, 120, 196, 120]);
      stroke("#F2B749", 6, [188, 112, 188, 128]);
      stroke("#F2B749", 6, [615, 145, 631, 145]);
      stroke("#F2B749", 6, [623, 137, 623, 153]);
      // Rocket body & nosecone
      ellipse(400, 230, 54, 125, "#FFFDF8", 6, true);
      ellipse(400, 230, 54, 125, ink, 7, false);
      stroke("#D9483B", 16, [368, 135, 400, 92, 432, 135]);
      // Fins
      stroke("#D9483B", 12, [348, 285, 296, 355, 356, 336]);
      stroke("#D9483B", 12, [452, 285, 504, 355, 444, 336]);
      // Porthole window
      ellipse(400, 210, 26, 26, "#3AA6B9", 5, true);
      ellipse(400, 210, 26, 26, ink, 6, false);
      // Blazing exhaust flame!
      stroke("#F07449", 18, [375, 358, 400, 445, 425, 358]);
      stroke("#F6E05E", 10, [388, 362, 400, 420, 412, 362]);
      break;
    }

    case "cafe": {
      // Saucer & cozy mug
      ellipse(400, 382, 135, 24, "#E4D1B5", 5, true);
      ellipse(400, 382, 135, 24, ink, 6, false);
      rect(310, 215, 170, 155, "#F3B89E", 6, true);
      rect(310, 215, 170, 155, ink, 7, false);
      // Coffee top & handle
      ellipse(395, 215, 85, 22, "#6B5B53", 5, true);
      ellipse(395, 215, 85, 22, ink, 6, false);
      stroke(ink, 11, [482, 250, 535, 262, 535, 320, 482, 332]);
      // Steaming curls!
      stroke("#A89F97", 7, [355, 175, 340, 145, 365, 115, 350, 88]);
      stroke("#A89F97", 7, [405, 170, 390, 138, 415, 108, 400, 82]);
      stroke("#A89F97", 7, [448, 178, 436, 150, 456, 122]);
      // Cute heart latte emblem
      ellipse(382, 290, 12, 12, "#D9483B", 4, true);
      ellipse(404, 290, 12, 12, "#D9483B", 4, true);
      stroke("#D9483B", 12, [375, 296, 393, 322, 411, 296]);
      break;
    }

    case "dragon": {
      // Green dragon body, wings, head, and fire breath!
      ellipse(350, 315, 95, 65, "#3D9468", 6, true);
      ellipse(350, 315, 95, 65, ink, 6, false);
      // Wings
      stroke("#217A6B", 14, [330, 260, 240, 150, 310, 180, 290, 240]);
      stroke("#217A6B", 14, [370, 260, 430, 140, 455, 195, 405, 245]);
      // Neck & head
      stroke("#3D9468", 28, [410, 285, 465, 200]);
      ellipse(495, 185, 48, 36, "#3D9468", 6, true);
      ellipse(495, 185, 48, 36, ink, 6, false);
      ellipse(504, 175, 7, 7, ink, 3, true);
      // Tail
      stroke("#3D9468", 12, [258, 330, 185, 365, 155, 320]);
      // Fire breath!
      stroke("#F07449", 18, [548, 192, 625, 165, 610, 205, 670, 195]);
      stroke("#F6E05E", 10, [555, 194, 620, 186, 652, 196]);
      break;
    }

    case "robot": {
      // Antenna
      line(400, 122, 400, 82, ink, 6);
      ellipse(400, 74, 12, 12, "#D9483B", 4, true);
      // Square head & body
      rect(330, 124, 140, 105, "#A89F97", 6, true);
      rect(330, 124, 140, 105, ink, 7, false);
      rect(310, 242, 180, 150, "#3AA6B9", 6, true);
      rect(310, 242, 180, 150, ink, 7, false);
      // Glowing eyes & grill mouth
      ellipse(368, 166, 14, 14, "#F6E05E", 4, true);
      ellipse(432, 166, 14, 14, "#F6E05E", 4, true);
      rect(360, 194, 80, 20, "#FFFDF8", 4, true);
      line(386, 194, 386, 214, ink, 4);
      line(414, 194, 414, 214, ink, 4);
      // Chest dial & arms + legs
      rect(352, 276, 96, 52, "#F2B749", 5, true);
      stroke(ink, 10, [308, 270, 242, 295, 222, 245]);
      stroke(ink, 10, [492, 270, 558, 295, 578, 245]);
      line(362, 392, 362, 452, ink, 12);
      line(438, 392, 438, 452, ink, 12);
      break;
    }

    case "castle": {
      // Main wall & twin towers
      rect(240, 215, 320, 205, "#A89F97", 6, true);
      rect(240, 215, 320, 205, ink, 7, false);
      rect(210, 145, 76, 275, "#A89F97", 6, true);
      rect(210, 145, 76, 275, ink, 7, false);
      rect(514, 145, 76, 275, "#A89F97", 6, true);
      rect(514, 145, 76, 275, ink, 7, false);
      // Pointed roofs & flags
      stroke("#2F66B0", 16, [205, 146, 248, 86, 292, 146]);
      stroke("#2F66B0", 16, [508, 146, 552, 86, 596, 146]);
      line(400, 215, 400, 130, ink, 6);
      stroke("#D9483B", 14, [402, 136, 452, 152, 402, 168]);
      // Arched wooden gate
      rect(358, 305, 84, 115, "#8C583A", 6, true);
      ellipse(400, 308, 42, 32, "#8C583A", 5, true);
      rect(358, 305, 84, 115, ink, 6, false);
      break;
    }

    case "penguin": {
      // Tuxedo body & white belly
      ellipse(400, 290, 92, 128, "#261C19", 6, true);
      ellipse(400, 306, 60, 94, "#FFFDF8", 6, true);
      // Flippers
      stroke("#261C19", 18, [315, 258, 265, 325]);
      stroke("#261C19", 18, [485, 258, 535, 325]);
      // Eyes & orange beak + feet
      ellipse(374, 210, 12, 12, "#FFFDF8", 3, true);
      ellipse(426, 210, 12, 12, "#FFFDF8", 3, true);
      ellipse(376, 210, 5, 5, ink, 2, true);
      ellipse(424, 210, 5, 5, ink, 2, true);
      stroke("#F07449", 14, [384, 234, 416, 234, 400, 256, 384, 234]);
      ellipse(358, 420, 28, 12, "#F07449", 4, true);
      ellipse(442, 420, 28, 12, "#F07449", 4, true);
      break;
    }

    case "ufo": {
      // Abduction tractor beam!
      stroke("#F6E05E", 26, [345, 230, 265, 440, 535, 440, 455, 230]);
      // Metallic saucer + glass dome
      ellipse(400, 168, 72, 46, "#3AA6B9", 5, true);
      ellipse(400, 168, 72, 46, ink, 6, false);
      ellipse(400, 206, 155, 40, "#A89F97", 6, true);
      ellipse(400, 206, 155, 40, ink, 7, false);
      // Blinking rim lights
      ellipse(305, 206, 10, 10, "#D9483B", 3, true);
      ellipse(368, 214, 10, 10, "#8BC34A", 3, true);
      ellipse(432, 214, 10, 10, "#F2B749", 3, true);
      ellipse(495, 206, 10, 10, "#D9483B", 3, true);
      // Little green alien inside dome!
      ellipse(400, 162, 18, 16, "#8BC34A", 3, true);
      ellipse(393, 160, 4, 5, ink, 2, true);
      ellipse(407, 160, 4, 5, ink, 2, true);
      break;
    }

    case "cactus": {
      // Terracotta pot
      rect(330, 338, 140, 96, "#F07449", 6, true);
      rect(330, 338, 140, 96, ink, 7, false);
      rect(316, 318, 168, 28, "#D9483B", 5, true);
      rect(316, 318, 168, 28, ink, 6, false);
      // Cactus trunk + arms
      stroke("#3D9468", 44, [400, 314, 400, 145]);
      stroke("#3D9468", 28, [385, 240, 320, 240, 320, 180]);
      stroke("#3D9468", 28, [415, 215, 480, 215, 480, 160]);
      // Cute flower on top + smile
      ellipse(400, 118, 18, 14, "#E56B9A", 4, true);
      ellipse(400, 118, 7, 7, "#F6E05E", 3, true);
      ellipse(386, 188, 5, 5, ink, 2, true);
      ellipse(414, 188, 5, 5, ink, 2, true);
      stroke(ink, 5, [388, 206, 400, 214, 412, 206]);
      break;
    }

    case "ghost": {
      // Floating wavy ghost sheet
      ellipse(400, 210, 92, 92, "#FFFDF8", 6, true);
      stroke(ink, 8, [
        308, 215, 308, 375, 340, 345, 370, 378, 400, 345, 430, 378, 460, 345, 492, 375, 492, 215,
      ]);
      stroke(ink, 8, [308, 215, 320, 150, 360, 120, 400, 115, 440, 120, 480, 150, 492, 215]);
      // Spooky cute eyes & "O" mouth + rosy cheeks
      ellipse(368, 212, 13, 18, ink, 4, true);
      ellipse(432, 212, 13, 18, ink, 4, true);
      ellipse(400, 256, 16, 20, ink, 5, false);
      ellipse(342, 236, 14, 8, "#E56B9A", 3, true);
      ellipse(458, 236, 14, 8, "#E56B9A", 3, true);
      break;
    }

    case "burger": {
      // Top sesame bun
      ellipse(400, 185, 132, 58, "#F2B749", 6, true);
      ellipse(400, 185, 132, 58, ink, 7, false);
      // Lettuce wave
      stroke("#8BC34A", 16, [262, 235, 305, 252, 355, 232, 405, 252, 455, 232, 505, 252, 538, 235]);
      // Cheese & juicy patty
      rect(274, 254, 252, 22, "#F6E05E", 4, true);
      rect(270, 278, 260, 44, "#8C583A", 6, true);
      rect(270, 278, 260, 44, ink, 6, false);
      // Bottom bun
      rect(276, 326, 248, 46, "#F2B749", 6, true);
      rect(276, 326, 248, 46, ink, 7, false);
      // Sesame seeds
      ellipse(355, 160, 7, 4, "#FFFDF8", 2, true);
      ellipse(402, 152, 7, 4, "#FFFDF8", 2, true);
      ellipse(448, 162, 7, 4, "#FFFDF8", 2, true);
      break;
    }

    case "whale": {
      // Ocean waves
      stroke("#3AA6B9", 14, [110, 385, 195, 365, 285, 388, 375, 365, 465, 388, 560, 365, 665, 385]);
      // Big blue whale body + tail fluke
      ellipse(370, 290, 145, 86, "#2F66B0", 6, true);
      ellipse(370, 290, 145, 86, ink, 7, false);
      stroke("#2F66B0", 24, [500, 300, 585, 275, 628, 228]);
      stroke("#2F66B0", 24, [575, 275, 640, 298]);
      // Belly & happy eye
      ellipse(320, 336, 90, 32, "#FFFDF8", 4, true);
      ellipse(285, 278, 10, 10, ink, 3, true);
      // Water spout!
      stroke("#3AA6B9", 10, [345, 204, 340, 130, 295, 105]);
      stroke("#3AA6B9", 10, [355, 204, 362, 130, 405, 105]);
      break;
    }

    case "snowman": {
      // Three stacked snowballs
      ellipse(400, 375, 86, 68, "#FFFDF8", 6, true);
      ellipse(400, 375, 86, 68, ink, 6, false);
      ellipse(400, 265, 66, 56, "#FFFDF8", 6, true);
      ellipse(400, 265, 66, 56, ink, 6, false);
      ellipse(400, 175, 48, 44, "#FFFDF8", 6, true);
      ellipse(400, 175, 48, 44, ink, 6, false);
      // Top hat & cozy red scarf
      rect(352, 128, 96, 14, ink, 4, true);
      rect(368, 80, 64, 52, ink, 4, true);
      stroke("#D9483B", 16, [356, 214, 444, 214]);
      stroke("#D9483B", 14, [432, 218, 452, 274]);
      // Carrot nose, coal eyes, stick arms
      stroke("#F07449", 10, [402, 178, 445, 186]);
      ellipse(384, 166, 5, 5, ink, 2, true);
      ellipse(416, 166, 5, 5, ink, 2, true);
      line(335, 262, 262, 224, "#8C583A", 7);
      line(465, 262, 538, 224, "#8C583A", 7);
      break;
    }

    case "boat": {
      // Ocean ripples
      stroke("#3AA6B9", 12, [120, 392, 220, 376, 320, 394, 420, 376, 520, 394, 650, 378]);
      // Wooden hull
      stroke("#8C583A", 18, [235, 315, 565, 315, 510, 380, 290, 380, 235, 315]);
      stroke(ink, 7, [235, 315, 565, 315, 510, 380, 290, 380, 235, 315]);
      // Mast & twin sails
      line(400, 312, 400, 110, ink, 8);
      stroke("#FFFDF8", 16, [408, 125, 525, 286, 408, 286]);
      stroke(ink, 6, [404, 120, 532, 292, 404, 292, 404, 120]);
      stroke("#D9483B", 14, [392, 145, 292, 286, 392, 286]);
      stroke(ink, 6, [396, 140, 284, 292, 396, 292, 396, 140]);
      // Sun in corner
      ellipse(155, 110, 36, 36, "#F6E05E", 5, true);
      break;
    }

    case "sunflower": {
      // Stem & leaves
      stroke("#3D9468", 14, [400, 260, 400, 455]);
      ellipse(355, 365, 40, 18, "#8BC34A", 5, true);
      ellipse(445, 345, 40, 18, "#8BC34A", 5, true);
      // Golden petals ring
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const px = 400 + Math.cos(angle) * 76;
        const py = 200 + Math.sin(angle) * 76;
        ellipse(px, py, 32, 32, "#F6E05E", 5, true);
        ellipse(px, py, 32, 32, "#F2B749", 5, false);
      }
      // Smiling brown center
      ellipse(400, 200, 58, 58, "#8C583A", 6, true);
      ellipse(400, 200, 58, 58, ink, 6, false);
      ellipse(380, 190, 7, 7, "#FFFDF8", 2, true);
      ellipse(420, 190, 7, 7, "#FFFDF8", 2, true);
      stroke("#FFFDF8", 6, [378, 215, 400, 232, 422, 215]);
      break;
    }
  }

  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: SKETCH_DEFAULT_BG,
    ops: ops.slice(0, SKETCH_MAX_OPS),
  };
}

/** Generate a funny slightly rushed knock-off redraw of a previous drawing! */
function generateKnockOffRedraw(
  prev: SketchDrawing,
  rngSeed: number,
  chaosLevel: number
): SketchDrawing {
  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };
  const jitter = 6 + chaosLevel * 7;
  const keepRatio = Math.max(0.55, 0.92 - chaosLevel * 0.14);
  const ops: SketchOp[] = [];

  for (const op of prev.ops) {
    if (ops.length >= SKETCH_MAX_OPS) break;
    if (prev.ops.length > 5 && rand() > keepRatio) continue;
    if (op.kind === "stroke") {
      ops.push({
        ...op,
        points: jitterPoints(op.points, jitter, rand),
      });
    } else if (op.kind === "line") {
      ops.push({
        ...op,
        x1: clampX(op.x1 + (rand() - 0.5) * jitter * 2),
        y1: clampY(op.y1 + (rand() - 0.5) * jitter * 2),
        x2: clampX(op.x2 + (rand() - 0.5) * jitter * 2),
        y2: clampY(op.y2 + (rand() - 0.5) * jitter * 2),
      });
    } else if (op.kind === "rect") {
      ops.push({
        ...op,
        x: clampX(op.x + (rand() - 0.5) * jitter * 2),
        y: clampY(op.y + (rand() - 0.5) * jitter * 2),
      });
    } else if (op.kind === "ellipse") {
      ops.push({
        ...op,
        cx: clampX(op.cx + (rand() - 0.5) * jitter * 2),
        cy: clampY(op.cy + (rand() - 0.5) * jitter * 2),
      });
    } else if (op.kind === "fill") {
      ops.push({ ...op });
    }
  }

  if (ops.length === 0) {
    return generateBotDoodle("cat", rngSeed, { jitter: 8 });
  }

  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: prev.background,
    ops,
  };
}

/** Generate a starter squiggle for Finish the Doodle (Complement) Round 0! */
function generateStarterSquiggle(rngSeed: number): SketchDrawing {
  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };
  const variant = Math.floor(rand() * 4);
  const ops: SketchOp[] = [];
  if (variant === 0) {
    ops.push({
      kind: "stroke",
      color: "#2F66B0",
      size: 8,
      points: [230, 290, 290, 190, 390, 240, 490, 185, 565, 290],
    });
    ops.push({ kind: "ellipse", cx: 345, cy: 230, rx: 14, ry: 14, color: "#261C19", size: 5 });
  } else if (variant === 1) {
    ops.push({ kind: "ellipse", cx: 400, cy: 265, rx: 110, ry: 80, color: "#8C583A", size: 8 });
    ops.push({
      kind: "stroke",
      color: "#D9483B",
      size: 7,
      points: [320, 195, 360, 130, 405, 185],
    });
  } else if (variant === 2) {
    ops.push({
      kind: "stroke",
      color: "#3D9468",
      size: 9,
      points: [180, 340, 300, 310, 430, 345, 590, 300],
    });
    ops.push({ kind: "rect", x: 350, y: 185, w: 96, h: 120, color: "#261C19", size: 7 });
  } else {
    ops.push({
      kind: "stroke",
      color: "#9B59B6",
      size: 8,
      points: [320, 175, 400, 125, 480, 175, 455, 265, 345, 265, 320, 175],
    });
  }
  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: SKETCH_DEFAULT_BG,
    ops,
  };
}

/** Add fun completing elements ON TOP of a previous canvas (Complement mode)! */
function generateComplementTwist(base: SketchDrawing, rngSeed: number): SketchDrawing {
  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };
  const additions: SketchOp[] = [];
  const style = Math.floor(rand() * 4);

  if (style === 0) {
    // Golden crown + sparkles + happy eyes!
    additions.push({
      kind: "stroke",
      color: "#F2B749",
      size: 10,
      points: [338, 150, 352, 95, 385, 130, 400, 82, 415, 130, 448, 95, 462, 150, 338, 150],
    });
    additions.push({ kind: "ellipse", cx: 366, cy: 235, rx: 12, ry: 12, color: "#261C19", size: 4, filled: true });
    additions.push({ kind: "ellipse", cx: 434, cy: 235, rx: 12, ry: 12, color: "#261C19", size: 4, filled: true });
    additions.push({ kind: "stroke", color: "#D9483B", size: 7, points: [370, 275, 400, 296, 430, 275] });
  } else if (style === 1) {
    // Rainbow arc + sun + clouds
    additions.push({ kind: "stroke", color: "#D9483B", size: 12, points: [130, 220, 260, 95, 420, 75, 580, 110, 675, 220] });
    additions.push({ kind: "stroke", color: "#F2B749", size: 10, points: [148, 228, 270, 112, 420, 92, 570, 125, 658, 228] });
    additions.push({ kind: "stroke", color: "#3AA6B9", size: 10, points: [166, 236, 280, 128, 420, 108, 560, 140, 640, 236] });
    additions.push({ kind: "ellipse", cx: 645, cy: 105, rx: 32, ry: 32, color: "#F6E05E", size: 4, filled: true });
  } else if (style === 2) {
    // Cute boots, waving arms & coffee cup!
    additions.push({ kind: "stroke", color: "#261C19", size: 8, points: [350, 345, 345, 425, 315, 428] });
    additions.push({ kind: "stroke", color: "#261C19", size: 8, points: [450, 345, 455, 425, 488, 428] });
    additions.push({ kind: "stroke", color: "#261C19", size: 8, points: [500, 265, 575, 235, 595, 200] });
    additions.push({ kind: "rect", x: 585, y: 170, w: 42, h: 46, color: "#F07449", size: 5, filled: true });
  } else {
    // Butterfly wings + floating hearts!
    additions.push({ kind: "ellipse", cx: 245, cy: 225, rx: 64, ry: 48, color: "#E56B9A", size: 7 });
    additions.push({ kind: "ellipse", cx: 555, cy: 225, rx: 64, ry: 48, color: "#E56B9A", size: 7 });
    additions.push({ kind: "ellipse", cx: 205, cy: 135, rx: 12, ry: 12, color: "#D9483B", size: 4, filled: true });
    additions.push({ kind: "ellipse", cx: 595, cy: 135, rx: 12, ry: 12, color: "#D9483B", size: 4, filled: true });
  }

  const keepBase = base.ops.slice(0, Math.max(0, SKETCH_MAX_OPS - additions.length));
  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: base.background,
    ops: [...keepBase, ...additions],
  };
}

/** Shift & animate the previous flipbook frame so Flipbook Studio loops smoothly! */
function generateNextAnimationFrame(
  prev: SketchDrawing | null,
  roundIndex: number,
  rngSeed: number
): SketchDrawing {
  if (!prev || prev.ops.length === 0) {
    const themeEntry = ANIMATION_THEME_HINTS[Math.abs(rngSeed) % ANIMATION_THEME_HINTS.length]!;
    return generateBotDoodle(themeEntry.theme, rngSeed, { dx: -45, dy: 28, jitter: 2 });
  }

  // Smooth horizontal & bouncy vertical shift across frames!
  const stepDx = 24;
  const stepDy = roundIndex % 2 === 1 ? -22 : 12;
  const ops: SketchOp[] = [];
  for (const op of prev.ops) {
    if (ops.length >= SKETCH_MAX_OPS - 2) break;
    if (op.kind === "stroke") {
      const shifted: number[] = [];
      for (let i = 0; i < op.points.length; i += 2) {
        shifted.push(clampX(op.points[i]! + stepDx), clampY(op.points[i + 1]! + stepDy));
      }
      ops.push({ ...op, points: shifted });
    } else if (op.kind === "line") {
      ops.push({
        ...op,
        x1: clampX(op.x1 + stepDx),
        y1: clampY(op.y1 + stepDy),
        x2: clampX(op.x2 + stepDx),
        y2: clampY(op.y2 + stepDy),
      });
    } else if (op.kind === "rect") {
      ops.push({ ...op, x: clampX(op.x + stepDx), y: clampY(op.y + stepDy) });
    } else if (op.kind === "ellipse") {
      ops.push({ ...op, cx: clampX(op.cx + stepDx), cy: clampY(op.cy + stepDy) });
    } else if (op.kind === "fill") {
      ops.push({ ...op, x: clampX(op.x + stepDx), y: clampY(op.y + stepDy) });
    }
  }
  // Add a little motion sparkle!
  ops.push({
    kind: "stroke",
    color: "#F2B749",
    size: 5,
    points: [
      clampX(140 + roundIndex * 90),
      clampY(115 + (roundIndex % 2) * 35),
      clampX(158 + roundIndex * 90),
      clampY(115 + (roundIndex % 2) * 35),
    ],
  });
  return {
    width: SKETCH_CANVAS_WIDTH,
    height: SKETCH_CANVAS_HEIGHT,
    background: prev.background,
    ops,
  };
}

/** Playful visual heuristic guesser so bot guesses react to actual colors & shapes on the canvas! */
export function generateBotGuessFromDrawing(
  drawing: SketchDrawing | null,
  rngSeed: number
): string {
  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };

  if (!drawing || drawing.ops.length === 0) {
    return "An invisible ghost hiding in the café";
  }

  const colorCounts = new Map<string, number>();
  let ellipseCount = 0;
  let rectCount = 0;

  for (const op of drawing.ops) {
    const c = op.color.toUpperCase();
    colorCounts.set(c, (colorCounts.get(c) ?? 0) + 1);
    if (op.kind === "ellipse") ellipseCount++;
    if (op.kind === "rect") rectCount++;
  }

  const hasGreen = (colorCounts.get("#3D9468") ?? 0) + (colorCounts.get("#8BC34A") ?? 0) >= 2;
  const hasBlue = (colorCounts.get("#2F66B0") ?? 0) + (colorCounts.get("#3AA6B9") ?? 0) >= 2;
  const hasRedOrange =
    (colorCounts.get("#D9483B") ?? 0) +
      (colorCounts.get("#F07449") ?? 0) +
      (colorCounts.get("#F2B749") ?? 0) >=
    3;
  const hasYellow = (colorCounts.get("#F6E05E") ?? 0) >= 2;

  const guesses: string[] = [];
  if (hasGreen && rectCount >= 2) {
    guesses.push(
      "A singing cactus chilling in a terracotta pot",
      "A polite garden robot watering flowers"
    );
  } else if (hasBlue && ellipseCount >= 2) {
    guesses.push(
      "A happy blue whale splashing through waves",
      "A glowing UFO cruising over the ocean",
      "A friendly robot going for a swim"
    );
  } else if (hasRedOrange && hasYellow) {
    guesses.push(
      "A superhero pepperoni pizza blasting into orbit",
      "A giant cheeseburger rocket ship",
      "A friendly dragon toasting snacks over flames"
    );
  } else if (hasYellow && ellipseCount >= 4) {
    guesses.push(
      "A smiling sunflower wearing golden sunglasses",
      "A sunny breakfast festival at the café"
    );
  } else if (rectCount >= 3) {
    guesses.push(
      "A medieval castle made of coffee cups",
      "A vintage toaster robot guarding a fortress"
    );
  } else if (ellipseCount >= 5) {
    guesses.push(
      "A cheerful snowman hanging out with a penguin",
      "A chubby cat wearing a crown at tea time",
      "A shy ghost juggling glowing lanterns"
    );
  } else {
    guesses.push(
      "A mysterious café creature plotting a coffee heist",
      "A ninja cat riding a flying croissant",
      "A sleepy wizard sketching modern art"
    );
  }

  return guesses[Math.floor(rand() * guesses.length)]!;
}

/**
 * Pure non-cheating Café Practice Bot for Sketch Relay!
 * Reads ONLY `publicState` + the bot's own `privateState`.
 */
export function pickSketchBotAction(
  publicState: SketchPublicState,
  privateState: SketchPrivateState,
  playerId: string,
  rngSeed: number
): SketchRelayAction | null {
  if (publicState.phase === "SETUP") {
    if (privateState.canStartGame) {
      return { type: "START_GAME" };
    }
    return null;
  }

  if (publicState.phase === "ROUND" && privateState.canSubmit && privateState.roundKind) {
    const kind = privateState.roundKind;

    if (kind === "WRITE") {
      const picked = pickRandomPrompt(rngSeed);
      return { type: "SUBMIT_TEXT", text: picked.prompt.text };
    }

    if (kind === "GUESS") {
      const guess = generateBotGuessFromDrawing(privateState.drawingToView, rngSeed);
      return { type: "SUBMIT_TEXT", text: guess };
    }

    if (kind === "DRAW") {
      const theme = matchThemeFromText(privateState.promptToDraw ?? "", rngSeed);
      return {
        type: "SUBMIT_DRAWING",
        drawing: generateBotDoodle(theme, rngSeed),
      };
    }

    if (kind === "REDRAW") {
      if (privateState.drawingToView) {
        return {
          type: "SUBMIT_DRAWING",
          drawing: generateKnockOffRedraw(
            privateState.drawingToView,
            rngSeed,
            Math.max(1, publicState.roundIndex - 1)
          ),
        };
      }
      const fallbackTheme = matchThemeFromText("cat", rngSeed);
      return { type: "SUBMIT_DRAWING", drawing: generateBotDoodle(fallbackTheme, rngSeed) };
    }

    if (kind === "DRAW_STARTER") {
      return {
        type: "SUBMIT_DRAWING",
        drawing: generateStarterSquiggle(rngSeed),
      };
    }

    if (kind === "DRAW_COMPLEMENT") {
      if (privateState.baseDrawing) {
        return {
          type: "SUBMIT_DRAWING",
          drawing: generateComplementTwist(privateState.baseDrawing, rngSeed),
        };
      }
      return {
        type: "SUBMIT_DRAWING",
        drawing: generateBotDoodle("cat", rngSeed),
      };
    }

    if (kind === "ANIMATE_FRAME") {
      return {
        type: "SUBMIT_DRAWING",
        drawing: generateNextAnimationFrame(
          privateState.onionSkinDrawing,
          publicState.roundIndex,
          rngSeed
        ),
      };
    }
  }

  if (publicState.phase === "SHOWCASE") {
    const curBook = publicState.books[publicState.showcaseBookIndex];
    const curEntry = curBook?.entries[publicState.showcaseStepIndex];
    if (curBook && curEntry && curEntry.authorId !== playerId) {
      // Check if bot already reacted to this entry
      const alreadyReacted = SKETCH_REACTION_EMOJIS.some((em) =>
        curEntry.reactions[em]?.includes(playerId)
      );
      if (!alreadyReacted) {
        const r = nextRandom(rngSeed);
        if (r.value < 0.65) {
          const emojiIdx = Math.floor(nextRandom(r.nextSeed).value * SKETCH_REACTION_EMOJIS.length);
          const emoji = SKETCH_REACTION_EMOJIS[emojiIdx] ?? "😂";
          return {
            type: "TOGGLE_REACTION",
            bookId: curBook.id,
            entryId: curEntry.id,
            emoji,
          };
        }
      }
    }

    // If the bot is host (e.g. all-bot test match), advance the showcase cleanly
    if (privateState.isHost) {
      return { type: "SHOWCASE_NEXT" };
    }
  }

  return null;
}
