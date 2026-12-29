"use client";

import { paintKitchenMark } from "./KitchenArt";

import React, { useEffect, useRef } from "react";
import { fpsStore, fpsToMinFrameMs } from "@/lib/fps";
import {
  DEFAULT_AVATAR_CONFIG,
  avatarArt,
  generateRandomAvatarConfig,
  type AvatarConfig,
  type DollPart,
} from "@tablefolk/shared";
import {
  CHEF_DASH_MULTIPLIER,
  CHEF_SPEED_TILES_PER_SEC,
  SKILLET_INGREDIENTS,
  SKILLET_ROLE_META,
  getChefTargetTileCoord,
  getTileAt,
  isTileWalkable,
  type HeldItem,
  type KitchenTile,
  type SkilletChef,
  type SkilletPublicState,
  type SkilletTeam,
} from "@tablefolk/game-skillet-rush";

export interface SkilletLocalInput {
  moveX: number;
  moveY: number;
}

interface SkilletRushCanvasProps {
  state: SkilletPublicState;
  myUserId: string;
  showBothKitchens?: boolean;
  targetTile: { x: number; y: number } | null;
  localInputRef?: React.RefObject<SkilletLocalInput>;
  onPingTile?: (x: number, y: number) => void;
  speakingUserIds?: ReadonlySet<string>;
}

const CHEF_COLLISION_RADIUS = 0.34;

function canChefOccupy(
  state: Pick<SkilletPublicState, "width" | "height" | "tiles" | "config">,
  team: SkilletTeam,
  nx: number,
  ny: number
): boolean {
  const offsets: ReadonlyArray<[number, number]> = [
    [-CHEF_COLLISION_RADIUS, -CHEF_COLLISION_RADIUS],
    [CHEF_COLLISION_RADIUS, -CHEF_COLLISION_RADIUS],
    [-CHEF_COLLISION_RADIUS, CHEF_COLLISION_RADIUS],
    [CHEF_COLLISION_RADIUS, CHEF_COLLISION_RADIUS],
  ];
  for (const [ox, oy] of offsets) {
    const tx = Math.floor(nx + ox);
    const ty = Math.floor(ny + oy);
    const tile = getTileAt(state, tx, ty);
    if (!tile || !isTileWalkable(tile)) return false;
    if (state.config.mode === "versus" && tile.team !== team) return false;
  }
  return true;
}

interface InterpChefState {
  x: number;
  y: number;
  serverX: number;
  serverY: number;
  vx: number;
  vy: number;
  lastSnapAt: number;
  wasLocalMoving: boolean;
  stopGraceUntilMs: number;
  facingX: number;
  facingY: number;
  isMoving: boolean;
}

const CHEF_HEX: Record<SkilletChef["color"], { body: string; rim: string }> = {
  terracotta: { body: "#D9594C", rim: "#8E2F26" },
  ocean: { body: "#3A7CC4", rim: "#1F4F84" },
  sage: { body: "#458F62", rim: "#26593A" },
  honey: { body: "#E39D24", rim: "#96600C" },
};

// --- Cached 2x HiDPI Café Character + Chef Hat Sprite Renderer (60 FPS) ---
const CHEF_SPRITE_W = 64;
const CHEF_SPRITE_H = 104;
const CHEF_SPRITE_ORIGIN_X = 32;
const CHEF_SPRITE_ORIGIN_Y = 94;
const CHEF_SPRITE_SCALE = 2;
const CHEF_PART_ORDER: readonly DollPart[] = [
  "leftFoot",
  "rightFoot",
  "leftArm",
  "rightArm",
  "doll",
];

const chefSpriteCache = new Map<string, HTMLCanvasElement>();

function resolveChefAvatar(chef: SkilletChef): AvatarConfig {
  if (chef.avatarConfig && chef.avatarConfig.skinTone) {
    return chef.avatarConfig;
  }
  let hash = 17;
  for (let i = 0; i < chef.userId.length; i++) {
    hash = (hash * 31 + chef.userId.charCodeAt(i)) >>> 0;
  }
  return generateRandomAvatarConfig(hash || 42) ?? DEFAULT_AVATAR_CONFIG;
}

function getChefAvatarSprite(
  avatar: AvatarConfig,
  view: "front" | "side" | "back",
  bandColor: string,
  rimColor: string
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${avatar.skinTone}|${avatar.hairStyle}|${avatar.hairColor}|${avatar.topStyle}|${avatar.topColor}|${avatar.topAccent}|${avatar.bottomStyle}|${avatar.bottomColor}|${avatar.shoeStyle}|${avatar.shoeColor}|${avatar.accessory}|${view}|${bandColor}`;
  const cached = chefSpriteCache.get(key);
  if (cached) return cached;

  if (chefSpriteCache.size > 96) {
    chefSpriteCache.clear();
  }

  const off = document.createElement("canvas");
  off.width = CHEF_SPRITE_W * CHEF_SPRITE_SCALE;
  off.height = CHEF_SPRITE_H * CHEF_SPRITE_SCALE;
  const octx = off.getContext("2d");
  if (!octx) return null;

  octx.scale(CHEF_SPRITE_SCALE, CHEF_SPRITE_SCALE);
  octx.translate(CHEF_SPRITE_ORIGIN_X, CHEF_SPRITE_ORIGIN_Y);

  // 1. Render the player's exact Sunlit Oak Café character layers
  const layers = avatarArt(avatar, view, false);
  for (const partName of CHEF_PART_ORDER) {
    const shapes = layers[partName];
    for (const s of shapes) {
      octx.save();
      if (s.mirror) octx.scale(-1, 1);
      const path = new Path2D(s.d);
      if (s.fill && s.fill !== "none") {
        octx.fillStyle = s.fill;
        octx.fill(path);
      }
      if (s.stroke && s.stroke !== "none") {
        octx.strokeStyle = s.stroke;
        octx.lineWidth = s.width;
        octx.lineCap = "round";
        octx.lineJoin = "round";
        octx.stroke(path);
      }
      octx.restore();
    }
  }

  // 2. Cute white Chef Toque hat perched cleanly atop their café hair, with team/player color band
  octx.save();
  const hatShiftX = view === "side" ? 2 : 0;
  octx.translate(hatShiftX, -60);
  octx.fillStyle = "#FFFCF4";
  octx.strokeStyle = "#382627";
  octx.lineWidth = 1.8;
  octx.lineJoin = "round";
  octx.beginPath();
  octx.moveTo(-11, 0);
  octx.lineTo(-11, -6);
  octx.bezierCurveTo(-18, -8, -14, -20, -6, -16);
  octx.bezierCurveTo(-4, -24, 5, -24, 7, -16);
  octx.bezierCurveTo(15, -20, 18, -8, 11, -6);
  octx.lineTo(11, 0);
  octx.closePath();
  octx.fill();
  octx.stroke();

  // Team/player colored chef ribbon band
  octx.fillStyle = bandColor;
  octx.fillRect(-10.2, -5.2, 20.4, 4.2);
  octx.strokeStyle = rimColor;
  octx.lineWidth = 1;
  octx.beginPath();
  octx.moveTo(-10.2, -5.2);
  octx.lineTo(10.2, -5.2);
  octx.stroke();
  octx.restore();

  chefSpriteCache.set(key, off);
  return off;
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

type KitchenCallout = {
  x: number; y: number; symbol: string; label: string;
  urgent: boolean; pingColor?: string;
};

type LabelBounds = { x: number; y: number; w: number; h: number };

// Pick a nearby clear spot in board coordinates. Clip to the visible team half.
// Draw urgent messages last so even a crowded board keeps the warning readable.
function drawCallouts(
  ctx: CanvasRenderingContext2D, messages: KitchenCallout[], busy: LabelBounds[],
  left: number, right: number, height: number, ts: number
) {
  if (!messages.length) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${Math.max(10, Math.round(ts * 0.22))}px sans-serif`;
  const h = 20;
  const offset = ts * .5 + 3;
  const labels = messages.sort((a, b) => Number(b.urgent) - Number(a.urgent)).map(message => {
    const { x, y, label } = message;
    const w = Math.min(ctx.measureText(label).width + 31, right - left - 4);
    const clampX = (cx: number) => Math.max(left + 2, Math.min(right - w - 2, cx - w / 2));
    const above = y - offset - h;
    const below = y + offset + (message.pingColor ? 0 : 15);
    const candidates = [
      [x, above], [x + w * .42, above], [x - w * .42, above], [x, below],
      [x + offset + w / 2, y - h / 2], [x - offset - w / 2, y - h / 2],
      [x + ts + w / 2, y - h / 2], [x - ts - w / 2, y - h / 2],
      [x, above - h - 3], [x, below + h + 3],
      [x + w * .75, above], [x - w * .75, above], [x + w * .75, below], [x - w * .75, below],
    ] as const;
    const spot = candidates.find(([cx, top]) => {
      const start = clampX(cx);
      return top >= 2 && top + h <= height - 2 && !busy.some(b =>
        start < b.x + b.w + 2 && start + w + 2 > b.x &&
        top < b.y + b.h + 2 && top + h + 2 > b.y);
    });
    const rect = { x: clampX(spot?.[0] ?? x), y: spot?.[1] ?? Math.max(2, above), w, h };
    busy.push(rect);
    return { message, rect };
  });
  for (const { message, rect } of labels.reverse()) {
    const { x, y, w } = rect;
    const { urgent, pingColor, symbol, label } = message;
    ctx.strokeStyle = urgent ? "#ffe99c" : pingColor ?? "#bd6516";
    ctx.lineWidth = 1.6;
    ctx.fillStyle = urgent ? "#ad2e21" : pingColor ? "#231915" : "#fef3c7";
    drawRoundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = urgent || pingColor ? "#fffdf7" : "#3b2b26";
    if (symbol) paintKitchenMark(ctx, symbol, x + 13, y + h / 2, 15);
    ctx.fillText(label, x + w / 2 + (symbol ? 8 : 0), y + h / 2);
  }
  ctx.restore();
}

function drawProgressBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fill: string
) {
  ctx.fillStyle = "rgba(35, 24, 18, 0.78)";
  drawRoundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = fill;
  drawRoundRect(ctx, x + 1, y + 1, Math.max(0, (w - 2) * Math.min(1, ratio)), h - 2, h / 2);
  ctx.fill();
}

function drawHeldItem(
  ctx: CanvasRenderingContext2D,
  item: HeldItem,
  cx: number,
  cy: number,
  size: number,
  nowMs: number
) {
  if (item.kind === "extinguisher") {
    ctx.fillStyle = "#DC2626";
    drawRoundRect(ctx, cx - size * 0.22, cy - size * 0.32, size * 0.44, size * 0.64, 5);
    ctx.fill();
    ctx.strokeStyle = "#7F1D1D";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#1F2937";
    ctx.fillRect(cx - size * 0.08, cy - size * 0.42, size * 0.16, size * 0.12);
    ctx.fillStyle = "#FEF3C7";
    ctx.fillRect(cx - size * 0.14, cy - size * 0.05, size * 0.28, size * 0.16);
    return;
  }

  if (item.kind === "ingredient") {
    const meta = SKILLET_INGREDIENTS[item.ingredientId];
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
    ctx.fillStyle =
      item.state === "burned"
        ? "#292524"
        : item.state === "cooked"
          ? "#B45309"
          : meta.color;
    ctx.fill();
    ctx.strokeStyle = item.state === "chopped" ? "#2E7D32" : "#3B2B26";
    ctx.lineWidth = item.state === "chopped" ? 2.2 : 1.4;
    ctx.stroke();

    ctx.font = `${Math.round(size * 0.44)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    paintKitchenMark(ctx, item.state === "burned" ? "💨" : meta.emoji, cx, cy, size * .56);

    if (item.state === "chopped") {
      ctx.fillStyle = "#16A34A";
      ctx.beginPath();
      ctx.arc(cx + size * 0.26, cy - size * 0.24, size * 0.12, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.chopProgress > 0 && item.chopProgress < 1) {
      drawProgressBar(ctx, cx - size * 0.38, cy + size * 0.32, size * 0.76, 6, item.chopProgress, "#22C55E");
    }
    return;
  }

  if (item.kind === "plate") {
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = item.burned
      ? "#44403C"
      : item.clean
        ? item.baked
          ? "#FEF08A"
          : "#FFFDF8"
        : "#B5A392";
    ctx.fill();
    ctx.strokeStyle = item.clean ? "#A89381" : "#6D5645";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (!item.clean) {
      ctx.fillStyle = "#7C5A43";
      ctx.beginPath();
      ctx.arc(cx - size * 0.1, cy - size * 0.05, size * 0.11, 0, Math.PI * 2);
      ctx.arc(cx + size * 0.12, cy + size * 0.09, size * 0.09, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (item.burned) {
      ctx.font = `${Math.round(size * 0.4)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      paintKitchenMark(ctx,"💀",cx,cy,size * .55);
      return;
    }

    // Draw stacked ingredients cleanly inside plate
    const count = item.ingredients.length;
    if (count > 0) {
      const fontPx = count <= 2 ? Math.round(size * 0.36) : Math.round(size * 0.28);
      ctx.font = `${fontPx}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      item.ingredients.forEach((ing, i) => {
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        const rad = count === 1 ? 0 : size * 0.15;
        const ix = cx + Math.cos(angle) * rad;
        const iy = cy + Math.sin(angle) * rad;
        paintKitchenMark(ctx, SKILLET_INGREDIENTS[ing.ingredientId].emoji, ix, iy, fontPx);
      });
    }

    if (item.baked) {
      ctx.strokeStyle = "#D97706";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.38, 0, Math.PI * 2);
      ctx.stroke();
    }

    if ((item.cookProgress ?? 0) > 0 && !item.baked) {
      drawProgressBar(ctx, cx - size * 0.38, cy + size * 0.32, size * 0.76, 6, item.cookProgress ?? 0, "#F59E0B");
    } else if (item.baked && (item.burnProgress ?? 0) > 0.05) {
      const pulse = Math.sin(nowMs / 110) > 0 ? "#EF4444" : "#F97316";
      drawProgressBar(ctx, cx - size * 0.38, cy + size * 0.32, size * 0.76, 6, item.burnProgress ?? 0, pulse);
    }
    return;
  }

  if (item.kind === "cookware") {
    // Cast-iron pot or skillet pan
    ctx.fillStyle = "#334155";
    ctx.fillRect(cx + size * 0.24, cy - size * 0.06, size * 0.24, size * 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = item.tool === "pan" ? "#374151" : "#475569";
    ctx.fill();
    ctx.strokeStyle = "#1E293B";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (item.contents.length > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = item.burned
        ? "#1C1917"
        : item.cookProgress >= 1
          ? "#D97706"
          : SKILLET_INGREDIENTS[item.contents[0]!.ingredientId].color;
      ctx.fill();

      ctx.font = `${Math.round(size * 0.32)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const labelEmoji = item.burned
        ? "💨"
        : SKILLET_INGREDIENTS[item.contents[0]!.ingredientId].emoji;
      paintKitchenMark(ctx,labelEmoji,cx,cy,size * .44);

      if (item.contents.length > 1) {
        ctx.fillStyle = "#1F2937";
        ctx.beginPath();
        ctx.arc(cx + size * 0.24, cy - size * 0.22, size * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 ${Math.round(size * 0.2)}px sans-serif`;
        ctx.fillText(`${item.contents.length}`, cx + size * 0.24, cy - size * 0.21);
      }

      if (!item.burned) {
        if (item.cookProgress < 1) {
          drawProgressBar(ctx, cx - size * 0.38, cy + size * 0.32, size * 0.76, 6, item.cookProgress, "#22C55E");
        } else {
          const warnColor =
            item.burnProgress > 0.45 && Math.sin(nowMs / 100) > 0 ? "#EF4444" : "#F59E0B";
          drawProgressBar(ctx, cx - size * 0.38, cy + size * 0.32, size * 0.76, 6, item.burnProgress || 1, warnColor);
        }
      }
    }
  }
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: KitchenTile,
  ts: number,
  state: SkilletPublicState,
  nowMs: number
) {
  const px = tile.x * ts;
  const py = tile.y * ts;
  const isCheck = (tile.x + tile.y) % 2 === 0;

  // Floor base
  if (tile.kind === "floor" || (tile.kind === "sliding_counter" && tile.slidingOpen)) {
    if (state.config.mode === "versus" && tile.team === "red") {
      ctx.fillStyle = isCheck ? "#FDF2EE" : "#F7E4DC";
    } else if (state.config.mode === "versus" && tile.team === "blue") {
      ctx.fillStyle = isCheck ? "#EFF5FB" : "#E1ECF7";
    } else {
      ctx.fillStyle = isCheck ? "#F9F1E4" : "#F2E5D2";
    }
    ctx.fillRect(px, py, ts, ts);

    if (tile.kind === "sliding_counter" && tile.slidingOpen) {
      ctx.strokeStyle = "rgba(217, 119, 6, 0.45)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 3, py + 3, ts - 6, ts - 6);
      ctx.setLineDash([]);
    }
  } else if (tile.kind === "wall") {
    ctx.fillStyle = "#3B2B26";
    ctx.fillRect(px, py, ts, ts);
    ctx.fillStyle = "#4F3B34";
    ctx.fillRect(px + 2, py + 2, ts - 4, ts - 6);
  } else {
    // Counter base
    ctx.fillStyle = "#785742";
    ctx.fillRect(px, py, ts, ts);
    ctx.fillStyle =
      tile.kind === "pass_counter"
        ? "#E6C79C"
        : tile.kind === "sliding_counter"
          ? "#E9B96E"
          : "#D9B991";
    drawRoundRect(ctx, px + 2, py + 2, ts - 4, ts - 5, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(59,43,38,0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Specialized station surfaces
    if (
      tile.kind === "conveyor_e" ||
      tile.kind === "conveyor_w" ||
      tile.kind === "conveyor_n" ||
      tile.kind === "conveyor_s"
    ) {
      ctx.fillStyle = "#475569";
      drawRoundRect(ctx, px + 3, py + 3, ts - 6, ts - 6, 5);
      ctx.fill();
      const flip = state.conveyorsReversed ? -1 : 1;
      const dir =
        tile.kind === "conveyor_e"
          ? flip > 0 ? "→" : "←"
          : tile.kind === "conveyor_w"
            ? flip > 0 ? "←" : "→"
            : tile.kind === "conveyor_s"
              ? flip > 0 ? "↓" : "↑"
              : flip > 0 ? "↑" : "↓";
      ctx.fillStyle = state.conveyorsReversed ? "#FBBF24" : "#94A3B8";
      ctx.font = `800 ${Math.round(ts * 0.42)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const drift = ((nowMs / 40) % 6) - 3;
      ctx.fillText(
        dir,
        px + ts / 2 + (dir === "→" ? drift : dir === "←" ? -drift : 0),
        py + ts / 2 + (dir === "↓" ? drift : dir === "↑" ? -drift : 0)
      );
    } else if (tile.kind === "chop_board") {
      ctx.fillStyle = "#F5E6CC";
      drawRoundRect(ctx, px + 6, py + 7, ts - 12, ts - 14, 5);
      ctx.fill();
      ctx.strokeStyle = "#A17C54";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#94A3B8";
      ctx.fillRect(px + ts - 14, py + 10, 4, ts - 22);
    } else if (tile.kind === "stove") {
      ctx.fillStyle = "#292524";
      drawRoundRect(ctx, px + 4, py + 4, ts - 8, ts - 8, 6);
      ctx.fill();
      ctx.strokeStyle = tile.item ? "#F97316" : "#57534E";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px + ts / 2, py + ts / 2, ts * 0.28, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tile.kind === "oven") {
      ctx.fillStyle = "#9A3412";
      drawRoundRect(ctx, px + 4, py + 4, ts - 8, ts - 8, 7);
      ctx.fill();
      ctx.fillStyle = tile.item ? "#FB923C" : "#431407";
      drawRoundRect(ctx, px + 9, py + 11, ts - 18, ts - 20, 5);
      ctx.fill();
      ctx.fillStyle = "#FED7AA";
      ctx.font = `800 ${Math.round(ts * 0.18)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("OVEN", px + ts / 2, py + 9);
    } else if (tile.kind === "serve") {
      ctx.fillStyle = "#D97706";
      drawRoundRect(ctx, px + 3, py + 3, ts - 6, ts - 6, 6);
      ctx.fill();
      ctx.fillStyle = "#FEF3C7";
      ctx.font = `900 ${Math.round(ts * 0.22)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SERVE", px + ts / 2, py + ts * 0.35);
      ctx.font = `${Math.round(ts * 0.34)}px sans-serif`;
      paintKitchenMark(ctx,"🔔",px + ts / 2,py + ts * .68,ts * .48);
    } else if (tile.kind === "sink") {
      ctx.fillStyle = "#0284C7";
      drawRoundRect(ctx, px + 5, py + 5, ts - 10, ts - 10, 6);
      ctx.fill();
      ctx.fillStyle = "#BAE6FD";
      drawRoundRect(ctx, px + 9, py + 9, ts - 18, ts - 18, 4);
      ctx.fill();
      if ((tile.dirtyPlatesQueued ?? 0) > 0) {
        ctx.fillStyle = "#7C5A43";
        ctx.beginPath();
        ctx.arc(px + ts * 0.38, py + ts * 0.52, ts * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `800 ${Math.round(ts * 0.2)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${tile.dirtyPlatesQueued}`, px + ts * 0.38, py + ts * 0.52);
      }
      if ((tile.cleanPlatesQueued ?? 0) > 0) {
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(px + ts * 0.68, py + ts * 0.52, ts * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#0369A1";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#0369A1";
        ctx.font = `800 ${Math.round(ts * 0.2)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${tile.cleanPlatesQueued}`, px + ts * 0.68, py + ts * 0.52);
      }
      if ((tile.washProgress ?? 0) > 0) {
        drawProgressBar(ctx, px + 5, py + ts - 10, ts - 10, 6, tile.washProgress ?? 0, "#38BDF8");
      }
    } else if (tile.kind === "plate_return") {
      ctx.fillStyle = "#64748B";
      drawRoundRect(ctx, px + 4, py + 4, ts - 8, ts - 8, 6);
      ctx.fill();
      ctx.fillStyle = "#E2E8F0";
      ctx.font = `800 ${Math.round(ts * 0.18)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("DIRTY", px + ts / 2, py + ts * 0.28);
      if ((tile.dirtyPlatesQueued ?? 0) > 0) {
        ctx.fillStyle = "#B5A392";
        ctx.beginPath();
        ctx.arc(px + ts / 2, py + ts * 0.62, ts * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1E293B";
        ctx.font = `900 ${Math.round(ts * 0.22)}px sans-serif`;
        ctx.textBaseline = "middle";
        ctx.fillText(`${tile.dirtyPlatesQueued}`, px + ts / 2, py + ts * 0.62);
      }
    } else if (tile.kind === "trash") {
      ctx.fillStyle = "#3F3F46";
      drawRoundRect(ctx, px + 6, py + 6, ts - 12, ts - 12, 6);
      ctx.fill();
      ctx.font = `${Math.round(ts * 0.38)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      paintKitchenMark(ctx,"🗑️",px + ts / 2,py + ts / 2,ts * .6);
    } else if (tile.kind === "extinguisher_stand") {
      ctx.fillStyle = "#FEE2E2";
      drawRoundRect(ctx, px + 5, py + 5, ts - 10, ts - 10, 6);
      ctx.fill();
      ctx.strokeStyle = "#EF4444";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (tile.kind === "crate" && tile.crateIngredient) {
      const meta = SKILLET_INGREDIENTS[tile.crateIngredient];
      ctx.fillStyle = "#A16207";
      drawRoundRect(ctx, px + 3, py + 3, ts - 6, ts - 6, 6);
      ctx.fill();
      ctx.fillStyle = "#FEF3C7";
      drawRoundRect(ctx, px + 6, py + 6, ts - 12, ts - 12, 4);
      ctx.fill();
      ctx.font = `${Math.round(ts * 0.42)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      paintKitchenMark(ctx,meta.emoji,px + ts / 2,py + ts * .41,ts * .56);
      ctx.fillStyle = "#3B2B26";
      ctx.font = `800 ${Math.max(8, Math.round(ts * 0.17))}px sans-serif`;
      ctx.fillText(meta.shortName, px + ts / 2, py + ts * 0.78, ts - 3);
    }
  }

  // Draw item resting on this tile
  if (tile.item) {
    drawHeldItem(ctx, tile.item, px + ts / 2, py + ts / 2, ts * 0.86, nowMs);
  }

  // Draw live fire animation
  if (tile.onFire) {
    const flicker = 0.85 + 0.15 * Math.sin(nowMs / 70 + tile.x * 3);
    ctx.fillStyle = `rgba(239, 68, 68, ${0.35 * flicker})`;
    ctx.fillRect(px, py, ts, ts);
    ctx.font = `${Math.round(ts * 0.62 * flicker)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    paintKitchenMark(ctx,"🔥",px + ts / 2,py + ts / 2,ts * .82);
    if ((tile.fireProgress ?? 0) > 0) {
      drawProgressBar(ctx, px + 4, py + 4, ts - 8, 6, tile.fireProgress ?? 0, "#38BDF8");
    }
  }
}

// Keep the pot rail outside the playable grid on taller phones.
function drawPotRail(ctx: CanvasRenderingContext2D, width: number, gap: number) {
  if (gap < 62) return;
  ctx.save();
  ctx.translate(width / 2, gap / 2);
  const scale = Math.min(1.35, width / 300, gap / 78);
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  ctx.globalAlpha = .74;
  ctx.strokeStyle = "#b98250";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-123, -19);
  ctx.lineTo(123, -19);
  ctx.stroke();
  for (const x of [-121, 121]) {
    ctx.beginPath();
    ctx.arc(x, -19, 4, 0, 2 * Math.PI);
    ctx.fillStyle = "#e4ba77";
    ctx.fill();
  }
  for (const [x, r, copper] of [[-84, 14, true], [-43, 10, false], [0, 17, true], [45, 11, true], [84, 13, false]] as const) {
    ctx.save();
    ctx.translate(x, -19);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#d8ad78";
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, 20);
    ctx.stroke();
    ctx.translate(0, 17 + r);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.fillStyle = copper ? "#b9653a" : "#697b78";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r - 4, Math.PI, 1.48 * Math.PI);
    ctx.strokeStyle = "#f4d6a1";
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function SkilletRushCanvas({
  state,
  myUserId,
  showBothKitchens,
  targetTile,
  localInputRef,
  onPingTile,
  speakingUserIds,
}: SkilletRushCanvasProps) {
  const canPing = !!onPingTile;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const targetRef = useRef(targetTile);
  const speakingRef = useRef(speakingUserIds);
  const localInputHolderRef = useRef(localInputRef);
  const layoutRef = useRef<{ ts: number; ox: number; oy: number }>({ ts: 48, ox: 0, oy: 0 });
  const interpPosRef = useRef<Map<string, InterpChefState>>(new Map());

  stateRef.current = state;
  targetRef.current = targetTile;
  speakingRef.current = speakingUserIds;
  localInputHolderRef.current = localInputRef;

  useEffect(() => {
    let rafId = 0;
    const narrow = window.matchMedia("(max-width: 540px)");
    const isCoarse =
      window.matchMedia?.("(pointer: coarse)")?.matches ||
      (typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0);
    const maxDpr = isCoarse ? 1.5 : 2;
    let lastTs = performance.now();
    let prevSt: SkilletPublicState | null = null;
    let minFrameMs = fpsToMinFrameMs(fpsStore.getTargetFps());
    const unsubFps = fpsStore.subscribe(() => {
      minFrameMs = fpsToMinFrameMs(fpsStore.getTargetFps());
    });

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const render = (time: number) => {
      if (minFrameMs > 0 && time - lastTs < minFrameMs) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.002, (time - lastTs) / 1000));
      lastTs = time;
      fpsStore.recordFrame(time);
      const nowMs = motion.matches ? 0 : time;
      const canvas = canvasRef.current;
      const st = stateRef.current;
      if (canvas && st) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
          const rect = canvas.getBoundingClientRect();
          const cssW = Math.max(1, Math.floor(rect.width));
          const cssH = Math.max(1, Math.floor(rect.height));
          if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
            canvas.width = Math.floor(cssW * dpr);
            canvas.height = Math.floor(cssH * dpr);
          }

          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, cssW, cssH);

          // Update 60 FPS local chef prediction + velocity-guided remote chef interpolation FIRST
          // so target-tile highlights, shadows, and sprites stay perfectly locked together!
          const snapChanged = st !== prevSt;
          if (snapChanged) prevSt = st;
          const remoteAlpha = 1 - Math.exp(-15 * dt);
          const stopAlpha = 1 - Math.exp(-13 * dt);
          const localInput = localInputHolderRef.current?.current;
          const activeChefIds = new Set<string>();

          for (const chef of st.chefs) {
            activeChefIds.add(chef.userId);
            let pos = interpPosRef.current.get(chef.userId);
            if (!pos) {
              pos = {
                x: chef.x,
                y: chef.y,
                serverX: chef.x,
                serverY: chef.y,
                vx: chef.vx,
                vy: chef.vy,
                lastSnapAt: time,
                wasLocalMoving: false,
                stopGraceUntilMs: 0,
                facingX: chef.facingX,
                facingY: chef.facingY,
                isMoving: Math.hypot(chef.vx, chef.vy) > 0.22 || chef.dashRemainingMs > 0,
              };
              interpPosRef.current.set(chef.userId, pos);
            } else if (snapChanged) {
              pos.serverX = chef.x;
              pos.serverY = chef.y;
              pos.vx = chef.vx;
              pos.vy = chef.vy;
              pos.lastSnapAt = time;
            }

            const isLocalControlled =
              chef.userId === myUserId && st.phase === "SHIFT" && canPing && Boolean(localInput);

            if (isLocalControlled && localInput) {
              if (Math.hypot(pos.serverX - pos.x, pos.serverY - pos.y) > 3.2) {
                pos.x = pos.serverX;
                pos.y = pos.serverY;
                pos.wasLocalMoving = false;
                pos.stopGraceUntilMs = 0;
                pos.facingX = chef.facingX;
                pos.facingY = chef.facingY;
                pos.isMoving = Math.hypot(chef.vx, chef.vy) > 0.22 || chef.dashRemainingMs > 0;
              } else {
                const mag = Math.hypot(localInput.moveX, localInput.moveY);
                let dx = 0;
                let dy = 0;
                let dirX = 0;
                let dirY = 0;
                let movingNow = false;

                if (chef.dashRemainingMs > 0) {
                  const dashSpeed = CHEF_SPEED_TILES_PER_SEC * CHEF_DASH_MULTIPLIER;
                  const dfx = pos.facingX === 0 && pos.facingY === 0 ? chef.facingX : pos.facingX;
                  const dfy = pos.facingX === 0 && pos.facingY === 0 ? chef.facingY : pos.facingY;
                  dirX = dfx;
                  dirY = dfy;
                  dx = dfx * dashSpeed * dt;
                  dy = dfy * dashSpeed * dt;
                  movingNow = true;
                } else if (mag > 0.02) {
                  const nx = localInput.moveX / Math.max(1, mag);
                  const ny = localInput.moveY / Math.max(1, mag);
                  dirX = localInput.moveX / mag;
                  dirY = localInput.moveY / mag;
                  if (Math.abs(nx) >= Math.abs(ny)) {
                    pos.facingX = nx >= 0 ? 1 : -1;
                    pos.facingY = 0;
                  } else {
                    pos.facingX = 0;
                    pos.facingY = ny >= 0 ? 1 : -1;
                  }
                  const speed = CHEF_SPEED_TILES_PER_SEC * Math.min(1, mag);
                  dx = nx * speed * dt;
                  dy = ny * speed * dt;
                  movingNow = true;
                }

                if (movingNow) {
                  const tryX = pos.x + dx;
                  if (canChefOccupy(st, chef.team, tryX, pos.y)) {
                    pos.x = tryX;
                  }
                  const tryY = pos.y + dy;
                  if (canChefOccupy(st, chef.team, pos.x, tryY)) {
                    pos.y = tryY;
                  }
                  pos.wasLocalMoving = true;
                  pos.stopGraceUntilMs = 0;
                  pos.isMoving = true;

                  // RTT-aware directional reconciliation:
                  // Never tug backward within normal RTT lead (up to ~1.9 tiles at Cook Rush speed);
                  // only softly trim perpendicular teammate bumps (>0.45) or excessive longitudinal lag (>1.9).
                  const leadSec = Math.min(0.11, Math.max(0, (time - pos.lastSnapAt) / 1000));
                  const srvLeadX = pos.serverX + pos.vx * leadSec;
                  const srvLeadY = pos.serverY + pos.vy * leadSec;
                  const ex = srvLeadX - pos.x;
                  const ey = srvLeadY - pos.y;
                  const dLen = Math.hypot(dirX, dirY);
                  const ux = dLen > 0.01 ? dirX / dLen : 1;
                  const uy = dLen > 0.01 ? dirY / dLen : 0;
                  const parallel = ex * ux + ey * uy;
                  const perpX = ex - parallel * ux;
                  const perpY = ey - parallel * uy;
                  const perpDist = Math.hypot(perpX, perpY);

                  let corrX = 0;
                  let corrY = 0;
                  if (perpDist > 0.45) {
                    const pAlpha = 1 - Math.exp(-3.5 * dt);
                    corrX += perpX * pAlpha;
                    corrY += perpY * pAlpha;
                  }
                  if (parallel < -1.9 || parallel > 0.65) {
                    const lAlpha = 1 - Math.exp(-2.8 * dt);
                    corrX += parallel * ux * lAlpha;
                    corrY += parallel * uy * lAlpha;
                  }
                  if (corrX !== 0 || corrY !== 0) {
                    const nextX = pos.x + corrX;
                    const nextY = pos.y + corrY;
                    if (canChefOccupy(st, chef.team, nextX, nextY)) {
                      pos.x = nextX;
                      pos.y = nextY;
                    }
                  }
                } else {
                  if (pos.wasLocalMoving) {
                    pos.wasLocalMoving = false;
                    pos.stopGraceUntilMs = time + 280;
                  }
                  const inStopGrace = time < pos.stopGraceUntilMs;
                  if (!inStopGrace) {
                    pos.x += (pos.serverX - pos.x) * stopAlpha;
                    pos.y += (pos.serverY - pos.y) * stopAlpha;
                    pos.facingX = chef.facingX;
                    pos.facingY = chef.facingY;
                  }
                  pos.isMoving = false;
                }
              }
            } else {
              // Remote chefs: velocity-guided dead-reckoning between 100ms server ticks
              if (Math.hypot(pos.serverX - pos.x, pos.serverY - pos.y) > 2.5) {
                pos.x = pos.serverX;
                pos.y = pos.serverY;
              } else {
                const spd = Math.hypot(pos.vx, pos.vy);
                const leadSec =
                  spd > 0.15 ? Math.min(0.12, Math.max(0, (time - pos.lastSnapAt) / 1000)) : 0;
                let goalX = pos.serverX + pos.vx * leadSec;
                let goalY = pos.serverY + pos.vy * leadSec;
                if (leadSec > 0 && !canChefOccupy(st, chef.team, goalX, goalY)) {
                  goalX = pos.serverX;
                  goalY = pos.serverY;
                }
                pos.x += (goalX - pos.x) * remoteAlpha;
                pos.y += (goalY - pos.y) * remoteAlpha;
              }
              pos.facingX = chef.facingX;
              pos.facingY = chef.facingY;
              pos.isMoving = Math.hypot(chef.vx, chef.vy) > 0.22 || chef.dashRemainingMs > 0;
            }
          }
          for (const id of interpPosRef.current.keys()) {
            if (!activeChefIds.has(id)) interpPosRef.current.delete(id);
          }

          // Mirrored kitchens share a one-column divider. Keep hit testing in world coordinates.
          const me = st.chefs.find(c => c.userId === myUserId);
          const myTeam = me?.team ?? "coop";
          const focusTeam = narrow.matches && !showBothKitchens && st.config.mode === "versus"
            && myTeam !== "coop" && st.phase !== "FINISHED" && canPing;
          const columns = focusTeam ? (st.width - 1) / 2 : st.width;
          const bannerH = st.config.mode === "versus" && !focusTeam && cssH > 120 && cssW >= 200 ? 22 : 0;
          const ts = Math.min(cssW / columns, (cssH - bannerH) / st.height);
          const left = focusTeam && myTeam === "blue" ? (st.width - columns) * ts : 0;
          const boardW = ts * columns;
          const right = left + boardW;
          const boardH = ts * st.height;
          const ox = (cssW - boardW) / 2 - left;
          const oy = (cssH - boardH + bannerH) / 2;
          layoutRef.current = { ts, ox, oy };

          drawPotRail(ctx, cssW, oy - bannerH);
          ctx.translate(ox, oy);

          // Draw station details at a minimum logical size so inset shapes never invert.
          ctx.save();
          const tileSize = Math.max(32, ts);
          ctx.scale(ts / tileSize, ts / tileSize);
          for (const tile of st.tiles) {
            if (focusTeam && tile.team !== myTeam) continue;
            drawTile(ctx, tile, tileSize, st, nowMs);
          }
          ctx.restore();

          // 2. Versus Team Banner divider labels
          if (bannerH && boardW >= 200) {
            ctx.save();
            ctx.translate(0, -bannerH - 2);
            ctx.fillStyle = "rgba(220, 38, 38, 0.85)";
            drawRoundRect(ctx, 6, 4, 78, 18, 9);
            ctx.fill();
            ctx.fillStyle = "#FFF";
            ctx.font = "800 10px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("RED KITCHEN", 45, 13);

            ctx.fillStyle = "rgba(37, 99, 235, 0.85)";
            drawRoundRect(ctx, boardW - 88, 4, 82, 18, 9);
            ctx.fill();
            ctx.fillStyle = "#FFF";
            ctx.fillText("BLUE KITCHEN", boardW - 47, 13);
            ctx.restore();
          }

          // 3. Target-tile highlights (soft teammate intent + glowing gold local target)
          if (st.phase === "SHIFT") {
            for (const mate of st.chefs) {
              if (mate.userId === myUserId || mate.team !== myTeam) continue;
              const mateTarget = getChefTargetTileCoord(st, mate);
              if (!mateTarget) continue;
              const mPalette = CHEF_HEX[mate.color];
              ctx.save();
              ctx.globalAlpha = 0.55;
              ctx.strokeStyle = mPalette.body;
              ctx.lineWidth = 2;
              ctx.setLineDash([4, 3]);
              drawRoundRect(ctx, mateTarget.x * ts + 3, mateTarget.y * ts + 3, ts - 6, ts - 6, 6);
              ctx.stroke();
              ctx.restore();
            }
          }
          const mePos = me ? interpPosRef.current.get(me.userId) : undefined;
          const tgt =
            me && mePos && st.phase === "SHIFT" && canPing
              ? getChefTargetTileCoord(st, {
                  x: mePos.x,
                  y: mePos.y,
                  facingX: mePos.facingX,
                  facingY: mePos.facingY,
                  team: me.team,
                }) ?? targetRef.current
              : targetRef.current;
          if (tgt && st.phase === "SHIFT") {
            const pulse = 0.65 + 0.35 * Math.sin(nowMs / 150);
            ctx.strokeStyle = `rgba(242, 183, 73, ${pulse})`;
            ctx.lineWidth = 3.5;
            drawRoundRect(ctx, tgt.x * ts + 2, tgt.y * ts + 2, ts - 4, ts - 4, 7);
            ctx.stroke();
          }

          // 4. Draw flying thrown projectiles
          for (const proj of st.projectiles) {
            if (proj.x * ts < left || proj.x * ts > right) continue;
            drawHeldItem(ctx, proj.item, proj.x * ts, proj.y * ts, ts * 0.72, nowMs);
          }

          // 5. Collect labels while drawing depth-sorted predicted/interpolated café characters.
          const callouts: KitchenCallout[] = [];
          const busy: LabelBounds[] = [];
          const hasCallouts = st.pings?.length || st.chefs.some(chef => chef.shoutText);
          const drawOrderChefs = [...st.chefs]
            .filter((chef) => !focusTeam || chef.team === myTeam)
            .map((chef) => {
              const pos = interpPosRef.current.get(chef.userId) ?? {
                x: chef.x,
                y: chef.y,
                serverX: chef.x,
                serverY: chef.y,
                vx: chef.vx,
                vy: chef.vy,
                lastSnapAt: time,
                wasLocalMoving: false,
                stopGraceUntilMs: 0,
                facingX: chef.facingX,
                facingY: chef.facingY,
                isMoving: Math.hypot(chef.vx, chef.vy) > 0.22 || chef.dashRemainingMs > 0,
              };
              return { chef, pos };
            })
            .sort((a, b) => a.pos.y - b.pos.y);

          for (const { chef, pos } of drawOrderChefs) {
            const cx = pos.x * ts;
            const cy = pos.y * ts;
            const isMe = chef.userId === myUserId;
            const palette = CHEF_HEX[chef.color];
            const ringColor =
              st.config.mode === "versus"
                ? chef.team === "red"
                  ? "#DC2626"
                  : "#2563EB"
                : palette.body;
            const ringRim =
              st.config.mode === "versus"
                ? chef.team === "red"
                  ? "#991B1B"
                  : "#1D4ED8"
                : palette.rim;
            const feetY = cy + ts * 0.28;

            // Ground shadow
            ctx.fillStyle = "rgba(35, 24, 18, 0.24)";
            ctx.beginPath();
            ctx.ellipse(cx, feetY, ts * 0.31, ts * 0.13, 0, 0, Math.PI * 2);
            ctx.fill();

            // Colored player/team base floor ring for instant kitchen readability
            ctx.save();
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = isMe ? 2.6 : 2;
            ctx.beginPath();
            ctx.ellipse(cx, feetY, ts * 0.36, ts * 0.17, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Extra warm gold halo around local player's feet
            if (isMe) {
              ctx.strokeStyle = "#F2B749";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(cx, feetY, ts * 0.43, ts * 0.21, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();

            // Live Voice Speaking Soundwave Halo!
            if (speakingRef.current?.has(chef.userId)) {
              const wave = motion.matches ? .35 : (nowMs % 900) / 900;
              ctx.save();
              ctx.strokeStyle = `rgba(34, 197, 94, ${0.9 - wave * 0.7})`;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.ellipse(cx, feetY, ts * (0.44 + wave * 0.22), ts * (0.22 + wave * 0.12), 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.strokeStyle = "#4ADE80";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.ellipse(cx, feetY, ts * 0.44, ts * 0.22, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // Dash aura
            if (chef.dashRemainingMs > 0) {
              ctx.strokeStyle = "rgba(255,255,255,0.85)";
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.ellipse(cx, feetY - ts * 0.18, ts * 0.46, ts * 0.36, 0, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Render the player's actual Sunlit Oak Café character with chef hat!
            const fx = pos.facingX;
            const fy = pos.facingY;
            const absX = Math.abs(fx);
            const absY = Math.abs(fy);
            const view: "front" | "side" | "back" =
              absX > absY ? "side" : fy < -0.2 ? "back" : "front";
            const flipX = view === "side" && fx < 0;

            const isMoving = pos.isMoving;
            const stepPhase = nowMs / 95 + chef.seatIndex * 1.7;
            const bob =
              isMoving && !motion.matches ? Math.abs(Math.sin(stepPhase)) * (ts * 0.085) : 0;
            const tilt =
              isMoving && !motion.matches ? Math.sin(stepPhase) * 0.065 : 0;

            const chefAvatar = resolveChefAvatar(chef);
            const sprite = getChefAvatarSprite(chefAvatar, view, ringColor, ringRim);

            if (sprite) {
              const drawH = ts * 1.38;
              const drawW = drawH * (CHEF_SPRITE_W / CHEF_SPRITE_H);
              const anchorRatioY = CHEF_SPRITE_ORIGIN_Y / CHEF_SPRITE_H;
              ctx.save();
              ctx.translate(cx, feetY - bob);
              if (tilt !== 0) ctx.rotate(tilt);
              if (flipX) ctx.scale(-1, 1);
              ctx.drawImage(
                sprite,
                -drawW / 2,
                -drawH * anchorRatioY,
                drawW,
                drawH
              );
              ctx.restore();
            }

            // Held item in front of hands
            if (chef.held) {
              drawHeldItem(
                ctx,
                chef.held,
                cx + fx * ts * 0.42,
                cy + fy * ts * 0.32 - bob * 0.4,
                ts * 0.72,
                nowMs
              );
            }

            // Name tag (with optional Role badge & live speaking mic indicator)
            const role = chef.roleTag && SKILLET_ROLE_META[chef.roleTag].emoji;
            const speaking = speakingRef.current?.has(chef.userId);
            const name = chef.displayName.split(" ")[0]!;
            const limit = ts < 36 ? 5 : 9;
            const shortName = isMe ? "You" : name.length > limit ? name.slice(0, limit) + "…" : name;
            const icons = (role ? 13 : 0) + (speaking ? 13 : 0);
            ctx.font = `800 ${Math.max(9, Math.round(ts * 0.21))}px sans-serif`;
            const tw = ctx.measureText(shortName).width + 10 + icons;
            ctx.fillStyle = speakingRef.current?.has(chef.userId)
              ? "rgba(22,101,52,0.94)"
              : isMe
                ? "rgba(35,45,71,0.9)"
                : "rgba(59,43,38,0.8)";
            const clampNameX = (x: number) => Math.max(left + tw / 2, Math.min(right - tw / 2, x));
            const nameY = Math.min(boardH - 15, cy + ts * .34);
            // Slide labels sideways when the next chef's hat would cover them.
            const clear = (x: number) => !drawOrderChefs.some(other =>
              other.chef !== chef && Math.abs(other.pos.x * ts - x) < tw / 2 + ts * .4 &&
              other.pos.y * ts - ts * .84 < nameY + 15 && other.pos.y * ts + ts * .28 > nameY);
            const move = tw / 2 + ts * .45;
            const nameX = [cx, cx - move, cx + move].map(clampNameX).find(clear) ?? clampNameX(cx);
            drawRoundRect(ctx, nameX - tw / 2, nameY, tw, 15, 7);
            ctx.fill();
            ctx.fillStyle = isMe ? "#FDE68A" : "#FAF4EA";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            if (speaking) paintKitchenMark(ctx,"🎙",nameX - tw/2 + 10, nameY + 7.5, 13);
            if (role) paintKitchenMark(ctx,role,nameX - tw/2 + (speaking ? 23 : 10),nameY + 7.5,13);
            ctx.fillText(shortName, nameX + icons/2, nameY + 7.5);

            if (hasCallouts) {
              busy.push({ x: cx - ts * 0.44, y: cy - ts * 0.96, w: ts * 0.88, h: ts * 1.32 });
              busy.push({ x: nameX - tw / 2, y: nameY, w: tw, h: 15 });
            }
            if (chef.shoutText) {
              const split = chef.shoutText.indexOf(" ");
              const symbol = split > 0 ? chef.shoutText.slice(0, split) : "";
              callouts.push({ x: cx, y: cy - ts * 0.42, symbol, label: chef.shoutText.slice(split + 1), urgent: symbol === "🧯" });
            }
          }

          // 6. Contextual Team Tile Ping Beacons (Click/Tap any tile to coordinate!)
          for (const ping of st.pings ?? []) {
            if (st.config.mode === "versus" && ping.team !== myTeam) continue;
            const px = ping.x * ts + ts / 2;
            const py = ping.y * ts + ts / 2;
            const cycle = motion.matches ? .35 : (nowMs % 900) / 900;
            const color = ping.urgent ? "#EF4444" : CHEF_HEX[ping.actorColor]?.body ?? "#F2B749";

            ctx.save();
            // Expanding radar ripple
            ctx.strokeStyle = color;
            ctx.globalAlpha = Math.max(0.12, 0.92 - cycle * 0.78);
            ctx.lineWidth = ping.urgent ? 3.5 : 2.8;
            ctx.beginPath();
            ctx.arc(px, py, ts * (0.28 + cycle * 0.48), 0, Math.PI * 2);
            ctx.stroke();

            // Inner glowing tile outline & center pin
            ctx.globalAlpha = 0.92;
            ctx.lineWidth = 2.5;
            drawRoundRect(ctx, ping.x * ts + 2, ping.y * ts + 2, ts - 4, ts - 4, 7);
            ctx.stroke();

            callouts.push({ x: px, y: py, symbol: ping.emoji, label: ping.label, pingColor: color, urgent: ping.urgent });
            ctx.restore();
          }

          // 7. Blueprint Preview Callout Tags during 6s PREVIEW phase!
          if (st.phase === "PREVIEW") {
            const labelKinds: Partial<Record<KitchenTile["kind"], { text: string; bg: string }>> = {
              serve: { text: "SERVE", bg: "#D97706" },
              sink: { text: "SINK", bg: "#0284C7" },
              chop_board: { text: "CHOP", bg: "#15803D" },
              stove: { text: "STOVE", bg: "#EA580C" },
              oven: { text: "OVEN", bg: "#B91C1C" },
              plate_return: { text: "RETURN", bg: "#475569" },
            };
            for (const tile of st.tiles) {
              if (focusTeam && tile.team !== myTeam) continue;
              const badge = labelKinds[tile.kind];
              if (!badge) continue;
              const bx = tile.x * ts + ts / 2;
              const by = tile.y * ts + 8;
              ctx.font = "900 9px sans-serif";
              const bw = Math.min(ts * 1.3, ctx.measureText(badge.text).width + 8);
              ctx.fillStyle = badge.bg;
              const labelX = Math.max(left + bw / 2, Math.min(right - bw / 2, bx));
              drawRoundRect(ctx, labelX - bw / 2, by - 7, bw, 14, 5);
              ctx.fill();
              ctx.fillStyle = "#FFFFFF";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(badge.text, labelX, by, Math.max(1, bw - 4));
              if (hasCallouts) busy.push({ x: labelX - bw / 2, y: by - 7, w: bw, h: 14 });
            }
          }

          drawCallouts(ctx, callouts, busy, left, right, boardH, ts);
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      unsubFps();
    };
  }, [myUserId, showBothKitchens, canPing]);

  const aspectRatio = `${state.width} / ${state.height}`;

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onPingTile || e.button !== 0) return;
    const canvas = canvasRef.current;
    const st = stateRef.current;
    if (!canvas || !st || st.phase === "FINISHED") return;
    const rect = canvas.getBoundingClientRect();
    const { ts, ox, oy } = layoutRef.current;
    if (ts <= 0) return;
    const gx = Math.floor((e.clientX - rect.left - ox) / ts);
    const gy = Math.floor((e.clientY - rect.top - oy) / ts);
    if (gx >= 0 && gx < st.width && gy >= 0 && gy < st.height) {
      onPingTile(gx, gy);
    }
  };

  return (
    <div
      className="kitchen-surround relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-oat-300 bg-[#3B2B26] p-1 shadow-cozy"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        aria-label={onPingTile ? "Kitchen map. Tap a station to ping your team." : "Kitchen map"}
        title={onPingTile ? "Click or tap any station to drop a contextual team ping!" : undefined}
        style={{ aspectRatio, maxHeight: "100%", maxWidth: "100%" }}
        className={`h-full w-full rounded-xl ${onPingTile ? "cursor-crosshair" : ""}`}
      />
    </div>
  );
}
