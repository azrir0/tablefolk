import * as Phaser from "phaser";
import { COZY_CAFE_MAP } from "@tablefolk/shared";
import {
  createSmoothImage,
  drawRoundedRect,
  renderSmoothTexture,
} from "./smoothCanvas.js";

export type ChatBubbleScope = "cafe" | "table" | "game";

export interface FloatingChatBubbleInput {
  sessionId?: string;
  userId?: string;
  displayName: string;
  text: string;
  scope?: ChatBubbleScope;
  isLocal?: boolean;
}

interface ActiveBubble {
  id: number;
  texKey: string;
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  targetY: number;
  worldW: number;
  worldH: number;
  ageSec: number;
  lifetimeSec: number;
  fadeDurationSec: number;
  baseScale: number;
}

interface LineLayout {
  text: string;
  /** Offset from left content edge (non-zero on line 0 where name/tag sits) */
  startX: number;
  width: number;
}

interface BubblePalette {
  fill: string;
  border: string;
  topHighlight: string;
  nameColor: string;
  bodyColor: string;
  tagBg?: string;
  tagText?: string;
}

const FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const NAME_FONT = `800 11.5px ${FONT_FAMILY}`;
const BODY_FONT = `600 11.5px ${FONT_FAMILY}`;
const TAG_FONT = `800 8.5px ${FONT_FAMILY}`;

const MAX_CONTENT_W = 236;
const MAX_LINES = 3;
const LINE_HEIGHT = 15.5;
const PAD_X = 11;
const PAD_Y = 7;
const TAIL_H = 6;
const TAIL_HALF_W = 5;
const CANVAS_MARGIN = 5;
const STACK_GAP_Y = 6;
const HORIZ_OVERLAP_PAD = 8;
const RISE_SPEED_PX_PER_SEC = 22;
const FADE_DURATION_SEC = 1.5;
const POP_IN_SEC = 0.18;
const MAX_ACTIVE_BUBBLES = 28;
const BUBBLE_BASE_DEPTH = 2400;

let sharedMeasureCtx: CanvasRenderingContext2D | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (sharedMeasureCtx) return sharedMeasureCtx;
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  sharedMeasureCtx = canvas.getContext("2d");
  return sharedMeasureCtx;
}

function measureWidth(ctx: CanvasRenderingContext2D | null, font: string, text: string): number {
  if (!text) return 0;
  if (!ctx) return text.length * 6.5;
  ctx.font = font;
  return ctx.measureText(text).width;
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D | null,
  font: string,
  text: string,
  maxW: number
): string {
  if (measureWidth(ctx, font, text) <= maxW) return text;
  let cut = text;
  while (cut.length > 1 && measureWidth(ctx, font, `${cut}…`) > maxW) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

function splitWordToFit(
  ctx: CanvasRenderingContext2D | null,
  font: string,
  word: string,
  maxW: number
): [string, string] {
  if (word.length <= 1 || maxW <= 8) return [word.slice(0, 1), word.slice(1)];
  let lo = 1;
  let hi = word.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureWidth(ctx, font, word.slice(0, mid)) <= maxW) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return [word.slice(0, lo), word.slice(lo)];
}

function getPalette(scope: ChatBubbleScope, isLocal: boolean): BubblePalette {
  if (scope === "table") {
    return {
      fill: "rgba(255, 248, 228, 0.98)",
      border: "#D4963A",
      topHighlight: "rgba(255, 255, 255, 0.65)",
      nameColor: "#8A4F10",
      bodyColor: "#352315",
      tagBg: "#FBE1A8",
      tagText: "#834C0B",
    };
  }
  if (isLocal) {
    return {
      fill: "rgba(243, 252, 246, 0.97)",
      border: "#6CAE84",
      topHighlight: "rgba(255, 255, 255, 0.72)",
      nameColor: "#1E5434",
      bodyColor: "#223328",
    };
  }
  return {
    fill: "rgba(255, 253, 248, 0.97)",
    border: "#B99772",
    topHighlight: "rgba(255, 255, 255, 0.78)",
    nameColor: "#6E3F24",
    bodyColor: "#2C1E18",
  };
}

/**
 * Pure Habbo stack-lift solver: pushes older horizontally overlapping bubbles upward
 * so newly spawned bubbles never collide with or cover earlier chat messages.
 */
export function resolveHabboStackPushUp(
  bubbles: Array<{ x: number; targetY: number; worldW: number; worldH: number }>,
  newestIndex: number,
  gapY = STACK_GAP_Y,
  horizPad = HORIZ_OVERLAP_PAD
): void {
  if (bubbles.length <= 1) return;
  const newest = bubbles[newestIndex];
  if (!newest) return;

  // Sort indices from lowest (largest targetY, closest to heads) upward to highest;
  // break ties by newer array index first so chronological order stays bottom-to-top.
  const indices = bubbles.map((_, i) => i);

  // First ensure every bubble overlapping the newly spawned bubble sits cleanly above it
  for (let i = 0; i < bubbles.length; i++) {
    if (i === newestIndex) continue;
    const other = bubbles[i]!;
    const horizOverlap =
      Math.abs(other.x - newest.x) < (other.worldW + newest.worldW) * 0.5 + horizPad;
    if (!horizOverlap) continue;
    const requiredMaxY = newest.targetY - (newest.worldH + gapY);
    if (other.targetY > requiredMaxY) {
      other.targetY = requiredMaxY;
    }
  }

  // Cascade upward from bottom-most to top-most so a stack of 2-6 rapid messages lifts cleanly together
  indices.sort((a, b) => bubbles[b]!.targetY - bubbles[a]!.targetY || b - a);
  for (let p = 0; p < indices.length; p++) {
    const lowerIdx = indices[p]!;
    const lower = bubbles[lowerIdx]!;
    for (let q = p + 1; q < indices.length; q++) {
      const upperIdx = indices[q]!;
      const upper = bubbles[upperIdx]!;
      const horizOverlap =
        Math.abs(upper.x - lower.x) < (upper.worldW + lower.worldW) * 0.5 + horizPad;
      if (!horizOverlap) continue;
      const requiredMaxY = lower.targetY - (lower.worldH + gapY);
      if (upper.targetY > requiredMaxY) {
        upper.targetY = requiredMaxY;
      }
    }
  }
}

/**
 * Manages Habbo-style world-space overhead chat bubbles in Sunlit Oak Café & Personal Rooms.
 * Bubbles pop in above the speaker's head, stack cleanly when rapid messages arrive,
 * gently float upward, and fade away without leaking dynamic CanvasTextures.
 */
export class FloatingChatBubbleManager {
  private readonly scene: Phaser.Scene;
  private readonly motionQuery: MediaQueryList | null;
  private bubbles: ActiveBubble[] = [];
  private nextId = 1;
  private texScale: number;

  constructor(scene: Phaser.Scene, texScale: number, motionQuery: MediaQueryList | null = null) {
    this.scene = scene;
    this.texScale = Math.max(1, texScale);
    this.motionQuery = motionQuery;

    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.clearAll());
    this.scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.clearAll());
  }

  public setTextureScale(texScale: number) {
    this.texScale = Math.max(1, texScale);
  }

  public clearAll() {
    for (const b of this.bubbles) {
      this.disposeBubble(b);
    }
    this.bubbles = [];
  }

  public spawn(anchorX: number, anchorY: number, input: FloatingChatBubbleInput) {
    const cleanText = (input.text || "").replace(/\s+/g, " ").trim().slice(0, 220);
    if (!cleanText) return;

    const scope: ChatBubbleScope = input.scope ?? "cafe";
    const isLocal = Boolean(input.isLocal);
    const palette = getPalette(scope, isLocal);
    const mctx = getMeasureContext();

    // Prepare speaker label + optional TABLE pill badge
    const rawName = (input.displayName || "Guest").replace(/\s+/g, " ").trim();
    const safeName = truncateToWidth(mctx, NAME_FONT, rawName || "Guest", 96);
    const nameLabel = `${safeName}:`;
    const nameW = measureWidth(mctx, NAME_FONT, nameLabel);

    const hasTableTag = scope === "table";
    const tagText = "TABLE";
    const tagW = hasTableTag ? Math.ceil(measureWidth(mctx, TAG_FONT, tagText) + 9) : 0;
    const tagGap = hasTableTag ? 5 : 0;
    const nameGap = 4.5;
    const prefixW = tagW + tagGap + nameW + nameGap;

    // Word-wrap message across up to MAX_LINES, starting inline right after "Speaker:"
    const lines: LineLayout[] = [];
    const tokens = cleanText.split(" ").filter(Boolean);
    let tokenIdx = 0;

    for (let lineIdx = 0; lineIdx < MAX_LINES && tokenIdx < tokens.length; lineIdx++) {
      const startX = lineIdx === 0 ? prefixW : 0;
      const availW = Math.max(36, MAX_CONTENT_W - startX);
      const isLastLine = lineIdx === MAX_LINES - 1;
      let current = "";

      while (tokenIdx < tokens.length) {
        const word = tokens[tokenIdx]!;
        const candidate = current ? `${current} ${word}` : word;
        if (measureWidth(mctx, BODY_FONT, candidate) <= availW) {
          current = candidate;
          tokenIdx += 1;
          continue;
        }

        if (!current) {
          // Single token wider than the remaining line: break cleanly
          if (isLastLine) {
            current = truncateToWidth(mctx, BODY_FONT, word, availW);
            tokenIdx = tokens.length;
          } else if (lineIdx === 0 && availW < 85 && measureWidth(mctx, BODY_FONT, word) <= MAX_CONTENT_W) {
            // Very long name left tiny room on line 0 — flow this word neatly onto line 1
            break;
          } else {
            const [head, tail] = splitWordToFit(mctx, BODY_FONT, word, availW);
            current = head;
            tokens[tokenIdx] = tail;
          }
        }
        break;
      }

      if (isLastLine && tokenIdx < tokens.length) {
        current = truncateToWidth(mctx, BODY_FONT, `${current}…`, availW);
        tokenIdx = tokens.length;
      }

      lines.push({
        text: current,
        startX,
        width: measureWidth(mctx, BODY_FONT, current),
      });
    }

    if (lines.length === 0) {
      lines.push({ text: cleanText, startX: prefixW, width: measureWidth(mctx, BODY_FONT, cleanText) });
    }

    let contentW = prefixW;
    for (const line of lines) {
      contentW = Math.max(contentW, line.startX + line.width);
    }
    contentW = Math.min(MAX_CONTENT_W, Math.max(contentW, 44));

    const pillW = Math.ceil(contentW + PAD_X * 2);
    const pillH = Math.ceil(lines.length * LINE_HEIGHT + PAD_Y * 2 - 2);
    const worldW = pillW + CANVAS_MARGIN * 2;
    const worldH = pillH + TAIL_H + CANVAS_MARGIN * 2 + 2;

    // Clamp bubble X cleanly inside the café map while keeping tail aimed toward the speaker
    const minX = worldW / 2 + 12;
    const maxX = Math.max(minX, COZY_CAFE_MAP.width - worldW / 2 - 12);
    const clampedX = Math.min(Math.max(anchorX, minX), maxX);
    const tailOffsetFromCenter = anchorX - clampedX;
    const spawnY = Math.max(worldH + 8, anchorY);

    // Render supersampled Habbo-style pill + pointer tail texture
    const id = this.nextId++;
    const texKey = `cafe-habbo-chat-${id}`;
    const s = this.texScale;

    renderSmoothTexture(this.scene, texKey, worldW, worldH, s, (ctx) => {
      const bx = CANVAS_MARGIN;
      const by = CANVAS_MARGIN;
      const r = Math.min(11, pillH / 2, pillW / 2);
      const bottomY = by + pillH;
      const minTailX = bx + r + TAIL_HALF_W + 2;
      const maxTailX = bx + pillW - r - TAIL_HALF_W - 2;
      const tailX =
        maxTailX > minTailX
          ? Math.min(Math.max(bx + pillW / 2 + tailOffsetFromCenter, minTailX), maxTailX)
          : bx + pillW / 2;

      const traceBubblePath = (offsetY = 0) => {
        const top = by + offsetY;
        const bot = bottomY + offsetY;
        ctx.beginPath();
        ctx.moveTo(bx + r, top);
        ctx.arcTo(bx + pillW, top, bx + pillW, bot, r);
        ctx.arcTo(bx + pillW, bot, tailX + TAIL_HALF_W, bot, r);
        ctx.lineTo(tailX + TAIL_HALF_W, bot);
        ctx.lineTo(tailX, bot + TAIL_H);
        ctx.lineTo(tailX - TAIL_HALF_W, bot);
        ctx.arcTo(bx, bot, bx, top, r);
        ctx.arcTo(bx, top, bx + pillW, top, r);
        ctx.closePath();
      };

      // Soft warm drop shadow
      traceBubblePath(2);
      ctx.fillStyle = "rgba(56, 39, 28, 0.18)";
      ctx.fill();

      // Main warm pill body + unified border
      traceBubblePath(0);
      ctx.fillStyle = palette.fill;
      ctx.fill();

      // Subtle glossy Habbo-cozy top highlight band inside the pill
      ctx.save();
      ctx.clip();
      ctx.fillStyle = palette.topHighlight;
      ctx.fillRect(bx + 1, by + 1, pillW - 2, 4);
      ctx.restore();

      traceBubblePath(0);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // Line 0 prefix: optional TABLE pill badge + bold speaker name
      const line0CenterY = by + PAD_Y + LINE_HEIGHT * 0.45;
      let cursorX = bx + PAD_X;

      if (hasTableTag && palette.tagBg && palette.tagText) {
        const tagH = 12.5;
        drawRoundedRect(ctx, cursorX, line0CenterY - tagH / 2 - 0.5, tagW, tagH, 4, palette.tagBg);
        ctx.font = TAG_FONT;
        ctx.fillStyle = palette.tagText;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(tagText, cursorX + tagW / 2, line0CenterY);
        cursorX += tagW + tagGap;
      }

      ctx.font = NAME_FONT;
      ctx.fillStyle = palette.nameColor;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(nameLabel, cursorX, line0CenterY);

      // Wrapped message lines
      ctx.font = BODY_FONT;
      ctx.fillStyle = palette.bodyColor;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        if (!line.text) continue;
        const cy = by + PAD_Y + i * LINE_HEIGHT + LINE_HEIGHT * 0.45;
        ctx.fillText(line.text, bx + PAD_X + line.startX, cy);
      }
    });

    const baseScale = 1 / s;
    const reducedMotion = Boolean(this.motionQuery?.matches);
    const img = createSmoothImage(this.scene, texKey, clampedX, spawnY, s)
      .setOrigin(0.5, 1)
      .setDepth(BUBBLE_BASE_DEPTH + (id % 500) * 0.001)
      .setAlpha(reducedMotion ? 1 : 0.4)
      .setScale(reducedMotion ? baseScale : baseScale * 0.86);

    const lifetimeSec = Math.min(7.4, Math.max(5.6, 5.2 + cleanText.length * 0.018));

    const bubble: ActiveBubble = {
      id,
      texKey,
      img,
      x: clampedX,
      y: spawnY,
      targetY: spawnY,
      worldW: pillW,
      worldH: pillH + TAIL_H,
      ageSec: 0,
      lifetimeSec,
      fadeDurationSec: FADE_DURATION_SEC,
      baseScale,
    };

    // Enforce bounded simultaneous bubbles by evicting oldest cleanly
    while (this.bubbles.length >= MAX_ACTIVE_BUBBLES) {
      const oldest = this.bubbles.shift();
      if (oldest) this.disposeBubble(oldest);
    }

    const newestIdx = this.bubbles.push(bubble) - 1;
    resolveHabboStackPushUp(this.bubbles, newestIdx);

    if (reducedMotion) {
      for (const b of this.bubbles) {
        b.y = b.targetY;
        b.img.setPosition(b.x, b.y);
      }
    }
  }

  public tick(dtSec: number) {
    if (this.bubbles.length === 0) return;

    const reducedMotion = Boolean(this.motionQuery?.matches);
    const riseDelta = reducedMotion ? 0 : RISE_SPEED_PX_PER_SEC * dtSec;
    const catchUpAlpha = reducedMotion ? 1 : 1 - Math.exp(-15 * dtSec);

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]!;
      b.ageSec += dtSec;

      if (b.ageSec >= b.lifetimeSec || b.y < -160) {
        this.disposeBubble(b);
        this.bubbles.splice(i, 1);
        continue;
      }

      // Gentle Habbo upward float
      b.targetY -= riseDelta;
      b.y += (b.targetY - b.y) * catchUpAlpha;

      // Pop-in scale bounce over first 180ms
      let scaleMult = 1;
      if (!reducedMotion && b.ageSec < POP_IN_SEC) {
        const p = b.ageSec / POP_IN_SEC;
        // Smooth ease-out with subtle cozy overshoot (0.86 -> 1.03 -> 1.0)
        scaleMult = 0.86 + 0.14 * (1 - Math.pow(1 - p, 3)) + Math.sin(p * Math.PI) * 0.04;
      }

      // Quick fade-in at spawn, smooth gentle fade-out at end of lifetime
      let alpha = 1;
      if (!reducedMotion && b.ageSec < 0.1) {
        alpha = 0.35 + (b.ageSec / 0.1) * 0.65;
      } else {
        const remaining = b.lifetimeSec - b.ageSec;
        if (remaining < b.fadeDurationSec) {
          const t = Math.max(0, remaining / b.fadeDurationSec);
          alpha = Math.pow(t, 1.35);
        }
      }

      b.img
        .setPosition(b.x, b.y)
        .setAlpha(alpha)
        .setScale(b.baseScale * scaleMult);
    }
  }

  private disposeBubble(b: ActiveBubble) {
    if (b.img && b.img.scene) {
      b.img.destroy();
    }
    if (this.scene.textures?.exists(b.texKey)) {
      this.scene.textures.remove(b.texKey);
    }
  }
}
