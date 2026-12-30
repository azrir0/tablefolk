"use client";

import React, { useEffect, useRef } from "react";
import { fpsStore, fpsToMinFrameMs } from "@/lib/fps";
import {
  DEFAULT_AVATAR_CONFIG,
  avatarArt,
  generateRandomAvatarConfig,
  type AvatarConfig,
  type Direction,
  type DollPart,
} from "@tablefolk/shared";
import {
  CALLOUT_EMOTE_META,
  CROWD_CAPTURE_RANGE,
  CROWD_HIDER_SPRINT_SPEED,
  CROWD_MIN_ACTOR_SEPARATION,
  CROWD_SEEKER_SPRINT_SPEED,
  CROWD_SEEKER_WALK_SPEED,
  CROWD_WALK_SPEED,
  getCrowdVenue,
  getVenueTile,
  isVenueTileSolid,
  type CrowdHiderTask,
  type CrowdPrivateState,
  type CrowdPublicState,
  type CrowdVenueMap,
  type PublicCrowdActor,
} from "@tablefolk/game-crowd-hunt";

export interface CrowdLocalInput {
  dx: number;
  dy: number;
  sprint: boolean;
}

export interface CrowdLocalPose {
  x: number | null;
  y: number | null;
  latestSentSeq: number;
}

export interface CrowdBurstFx {
  id: number;
  x: number;
  y: number;
  tone: "capture" | "miss";
  createdAt: number;
}

interface CrowdHuntCanvasProps {
  publicState: CrowdPublicState;
  privateState: CrowdPrivateState | null;
  isSpectator: boolean;
  cameraMode: "self" | "seeker" | "overview";
  bursts: readonly CrowdBurstFx[];
  localInputRef?: React.RefObject<CrowdLocalInput>;
  localPoseRef?: React.RefObject<CrowdLocalPose>;
  onRequestPoseSync?: () => void;
  onOutOfRange?: () => void;
  onClickCaptureTarget?: (actorId: string) => void;
}

const CROWD_ACTOR_RADIUS = 0.28;

function canCrowdActorOccupy(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  options: { allowGuardGate: boolean; insideJail: boolean }
): boolean {
  const offsets = [
    [-CROWD_ACTOR_RADIUS, -CROWD_ACTOR_RADIUS],
    [CROWD_ACTOR_RADIUS, -CROWD_ACTOR_RADIUS],
    [-CROWD_ACTOR_RADIUS, CROWD_ACTOR_RADIUS],
    [CROWD_ACTOR_RADIUS, CROWD_ACTOR_RADIUS],
  ] as const;
  for (const [ox, oy] of offsets) {
    const tx = Math.floor(x + ox);
    const ty = Math.floor(y + oy);
    const kind = getVenueTile(venue, tx, ty);
    if (isVenueTileSolid(kind, options)) return false;
  }
  return true;
}

function moveCrowdActorWithSlide(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  dx: number,
  dy: number,
  options: { allowGuardGate: boolean; insideJail: boolean }
): { x: number; y: number } {
  const nx = x + dx;
  const ny = y + dy;
  if (canCrowdActorOccupy(venue, nx, ny, options)) return { x: nx, y: ny };
  if (canCrowdActorOccupy(venue, nx, y, options)) return { x: nx, y };
  if (canCrowdActorOccupy(venue, x, ny, options)) return { x, y: ny };
  return { x, y };
}

interface InterpActorState {
  x: number;
  y: number;
  serverX: number;
  serverY: number;
  vx: number;
  vy: number;
  lastSnapAt: number;
  wasLocalMoving: boolean;
  stopGraceUntilMs: number;
  resetKey: string;
  facing: Direction;
  isMoving: boolean;
  sprinting: boolean;
}

// --- Cached 2x HiDPI Sunlit Oak Café Avatar + Patrol Hat Sprite Renderer ---
const SPRITE_W = 64;
const SPRITE_H = 104;
const SPRITE_OX = 32;
const SPRITE_OY = 94;
const SPRITE_SCALE = 2;
const PART_ORDER: readonly DollPart[] = [
  "leftFoot",
  "rightFoot",
  "leftArm",
  "rightArm",
  "doll",
];

const avatarSpriteCache = new Map<string, HTMLCanvasElement>();

function getAvatarSprite(
  avatar: AvatarConfig,
  view: "front" | "side" | "back",
  isSeeker: boolean,
  waveSmile = false
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${avatar.skinTone}|${avatar.hairStyle}|${avatar.hairColor}|${avatar.topStyle}|${avatar.topColor}|${avatar.topAccent}|${avatar.bottomStyle}|${avatar.bottomColor}|${avatar.shoeStyle}|${avatar.shoeColor}|${avatar.accessory}|${view}|${isSeeker ? "S" : "G"}|${waveSmile ? "W" : "N"}`;
  const cached = avatarSpriteCache.get(key);
  if (cached) return cached;

  if (avatarSpriteCache.size > 160) {
    avatarSpriteCache.clear();
  }

  const off = document.createElement("canvas");
  off.width = SPRITE_W * SPRITE_SCALE;
  off.height = SPRITE_H * SPRITE_SCALE;
  const octx = off.getContext("2d");
  if (!octx) return null;

  octx.scale(SPRITE_SCALE, SPRITE_SCALE);
  octx.translate(SPRITE_OX, SPRITE_OY);

  const layers = avatarArt(avatar, view, false, "", waveSmile ? "laugh" : undefined);
  for (const partName of PART_ORDER) {
    for (const s of layers[partName]) {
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

  // Distinct Navy Patrol Cap + Gold Detective Star Badge for Seekers!
  if (isSeeker) {
    octx.save();
    const shiftX = view === "side" ? 2 : 0;
    octx.translate(shiftX, -61);
    // Visor brim
    octx.fillStyle = "#1D2F45";
    octx.strokeStyle = "#382627";
    octx.lineWidth = 1.6;
    octx.beginPath();
    octx.ellipse(view === "side" ? 5 : 0, 1, 14, 4.2, 0, 0, Math.PI * 2);
    octx.fill();
    octx.stroke();

    // Patrol cap crown
    octx.fillStyle = "#2A4A6F";
    octx.beginPath();
    octx.moveTo(-13, 0);
    octx.lineTo(-15, -9);
    octx.quadraticCurveTo(0, -16, 15, -9);
    octx.lineTo(13, 0);
    octx.closePath();
    octx.fill();
    octx.stroke();

    // Gold cap ribbon
    octx.fillStyle = "#F4B942";
    octx.fillRect(-12, -3.2, 24, 3);

    // Gold badge emblem on front/side
    if (view !== "back") {
      octx.fillStyle = "#FFE184";
      octx.strokeStyle = "#8A5610";
      octx.lineWidth = 1.1;
      octx.beginPath();
      octx.arc(view === "side" ? 6 : 0, -7.5, 3.2, 0, Math.PI * 2);
      octx.fill();
      octx.stroke();
    }
    octx.restore();
  }

  avatarSpriteCache.set(key, off);
  return off;
}

function resolveActorAvatar(
  actor: PublicCrowdActor,
  guestPool: readonly AvatarConfig[]
): AvatarConfig {
  if (actor.kind === "seeker" && actor.avatarConfig?.skinTone) {
    return actor.avatarConfig;
  }
  const fromPool = guestPool[actor.disguiseIndex % Math.max(1, guestPool.length)];
  if (fromPool) return fromPool;
  return generateRandomAvatarConfig(actor.disguiseIndex * 71 + 19) ?? DEFAULT_AVATAR_CONFIG;
}

// Cache lazily so server rendering never depends on a browser Path2D global.
const activityPaths = {
  sip: "M-4-2H2V1Q2 4-1 4Q-4 4-4 1ZM2-1Q7-1 2 2M-2-4V-5M1-4V-5",
  browse: "M0-3L-5-4V3L0 4L5 3V-4ZM0-3V4",
  sit: "M-3-5V1H4M-2 1V5M3 1V5M-3-4H2V-1H-3",
  wave: "M-4 0L-2 2L-3-3M-1 0V-5M1 0L2-4M3 1L5-2Q4 8-2 4Z",
};
const activityMarks = new Map<string, Path2D>();

const TASK_ICONS: Record<CrowdHiderTask["activity"], string> = {
  sip: "☕",
  browse: "📖",
  sit: "🪑",
  wave: "👋",
};

/**
 * Private task guidance. Only ever called with the local free Hider's own
 * privateState, so Seekers, TVs and other Hiders never see these beacons.
 */
function visibleHiderTasks(
  priv: CrowdPrivateState | null,
  isSpectator: boolean,
  phase: CrowdPublicState["phase"]
): CrowdHiderTask[] {
  if (isSpectator || !priv || priv.myRole !== "hider" || priv.myJailed) return [];
  if (phase !== "HEAD_START" && phase !== "HUNTING") return [];
  return (priv.myTasks ?? []).filter((task) => !task.completed);
}

function drawTaskBeacon(
  ctx: CanvasRenderingContext2D,
  task: CrowdHiderTask,
  T: number,
  timeSec: number,
  isActive: boolean
) {
  const cx = task.x * T;
  const cy = task.y * T;
  const pulse = 0.5 + Math.sin(timeSec * 3.2) * 0.5;
  ctx.save();
  // Warm floor glow
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 30);
  glow.addColorStop(0, `rgba(255, 206, 110, ${0.34 + pulse * 0.16})`);
  glow.addColorStop(1, "rgba(255, 206, 110, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 30, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rotating dashed beacon ring
  ctx.strokeStyle = isActive ? "#FFE08A" : "rgba(244, 185, 66, 0.92)";
  ctx.lineWidth = 2.4;
  ctx.setLineDash([6, 4]);
  ctx.lineDashOffset = -timeSec * 14;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 21 + pulse * 2, 11 + pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Floating icon badge
  const bob = Math.sin(timeSec * 2.6 + task.x) * 2;
  const by = cy - 22 + bob;
  ctx.fillStyle = "rgba(255, 249, 236, 0.95)";
  ctx.strokeStyle = "#C9821F";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, by, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = "12px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#3B2B26";
  ctx.fillText(TASK_ICONS[task.activity] ?? "★", cx, by + 0.5);
  ctx.restore();
}

// Local 48-unit drawings on the furniture surface. No new obstacles or hit areas.
function drawTableDetail(ctx: CanvasRenderingContext2D, venue: CrowdVenueMap, x: number, y: number) {
  const tile = venue.tileSize;
  ctx.save();
  ctx.translate((x + .5) * tile, (y + .48) * tile);
  ctx.scale(tile / 48, tile / 48);
  const circle = (cx: number, cy: number, radius: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const cream = "#fff3d9";
  const ink = "#563b31";
  const flip = (x + y) % 2 === 0;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.3;
  ctx.fillStyle = "#422a213d";
  ctx.beginPath();
  ctx.ellipse(0, 4, 14, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  if (venue.id === "night-market") {
    ctx.fillStyle = ink;
    ctx.fillRect(-5, -14, 10, 27);
    circle(0, 0, 12, "#9c3b25");
    circle(0, -1, 10, "#ef8435");
    circle(-2, -3, 6, "#ffd472");
    ctx.strokeStyle = "#a5411fc4";
    for (let line = -6; line <= 6; line += 4) {
      ctx.beginPath();
      ctx.moveTo(-9, line);
      ctx.lineTo(9, line);
      ctx.stroke();
    }
  } else if (venue.id === "sunlit-library") {
    ctx.rotate(flip ? .12 : -.15);
    ctx.fillStyle = flip ? "#355c4d" : "#a34038";
    ctx.fillRect(-15, -10, 30, 21);
    ctx.strokeRect(-15, -10, 30, 21);
    for (const left of [-13, 1]) {
      ctx.fillStyle = cream;
      ctx.fillRect(left, -9, 12, 17);
      ctx.fillStyle = "#bc9b71";
      for (let row = -6; row < 7; row += 4) ctx.fillRect(left + 2, row, 8, 1.5);
    }
    ctx.fillStyle = "#aa4434";
    ctx.fillRect(7, -10, 3, 9);
  } else if (venue.id === "art-gallery") {
    circle(0, 1, 12, ink);
    circle(0, 1, 10, "#f4cc91");
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.fillStyle = i % 2 ? "#598452" : "#2f6045";
      ctx.beginPath();
      ctx.ellipse(0, -8, 4, 7, .22, 0, Math.PI * 2);
      ctx.fill();
    }
    circle(0, 0, 5, flip ? "#f5b64f" : "#eaa49b");
    circle(0, 0, 2, cream);
  } else {
    ctx.scale(flip ? 1 : -1, 1);
    circle(-4, -2, 11, ink);
    circle(-4, -2, 10, cream);
    circle(4, -3, 3.8, ink);
    circle(4, -3, 2.4, cream);
    circle(-4, -3, 7, ink);
    circle(-4, -3, 6, "#ad6039");
    circle(-5, -5, 2.8, "#f2bc78");
    circle(9, 8, 5.5, ink);
    circle(9, 8, 4.5, "#edb767");
    circle(8, 6, 1, ink);
    circle(10, 9, 1, ink);
  }
  ctx.restore();
}

function drawVenueMap(
  ctx: CanvasRenderingContext2D,
  venue: CrowdVenueMap,
  phase: CrowdPublicState["phase"]
) {
  const T = venue.tileSize;
  const pal = venue.palette;

  // 1. Floor pass
  for (let y = 0; y < venue.rows; y++) {
    for (let x = 0; x < venue.cols; x++) {
      const kind = venue.tiles[y * venue.cols + x]!;
      const px = x * T;
      const py = y * T;

      if (kind === "carpet") {
        ctx.fillStyle = pal.carpet;
        ctx.fillRect(px, py, T, T);
        ctx.strokeStyle = "rgba(255,248,230,0.16)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 2, py + 2, T - 4, T - 4);
      } else if (kind === "patio") {
        ctx.fillStyle = (x + y) % 2 === 0 ? pal.patio : pal.floorB;
        ctx.fillRect(px, py, T, T);
        ctx.strokeStyle = "rgba(74,49,34,0.08)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      } else if (kind === "jail_floor") {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#AEB8C2" : "#A2ADB8";
        ctx.fillRect(px, py, T, T);
        ctx.strokeStyle = "rgba(38,52,66,0.14)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      } else if (kind === "guard_floor") {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#D6DFE8" : "#CAD6E2";
        ctx.fillRect(px, py, T, T);
      } else if (kind === "guard_gate") {
        ctx.fillStyle = (x + y) % 2 === 0 ? pal.floorA : pal.floorB;
        ctx.fillRect(px, py, T, T);
        if (phase === "HEAD_START") {
          ctx.fillStyle = "rgba(235, 179, 84, 0.32)";
          ctx.fillRect(px, py, T, T);
          ctx.strokeStyle = "#B55335";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px + 4, py + T * 0.5);
          ctx.lineTo(px + T - 4, py + T * 0.5);
          ctx.stroke();
        } else {
          // Open floor threshold
          ctx.strokeStyle = "rgba(42, 74, 111, 0.25)";
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 2, py + T * 0.5);
          ctx.lineTo(px + T - 2, py + T * 0.5);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (kind === "water") {
        ctx.fillStyle = "#5DA8BC";
        ctx.fillRect(px, py, T, T);
      } else if (kind === "closed_wing") {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#4D453F" : "#463E38";
        ctx.fillRect(px, py, T, T);
        ctx.strokeStyle = "rgba(255, 245, 224, 0.06)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, py + T);
        ctx.lineTo(px + T, py);
        ctx.stroke();
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? pal.floorA : pal.floorB;
        ctx.fillRect(px, py, T, T);
        // Subtle plank line
        ctx.fillStyle = "rgba(74,49,34,0.05)";
        ctx.fillRect(px, py + T - 1, T, 1);
      }
    }
  }

  // 2. Subtle room floor watermarks (helps voice-chat callouts!)
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 12px system-ui, sans-serif";
  for (const room of venue.rooms) {
    const rx = room.x * T;
    const ry = room.y * T;
    ctx.fillStyle = "rgba(59, 43, 38, 0.28)";
    ctx.fillText(room.name.toUpperCase(), rx, ry);
  }
  ctx.restore();

  // 3. Soft activity-spot floor cushions / indicators
  for (const spot of venue.activitySpots) {
    const sx = spot.x * T;
    const sy = spot.y * T;
    ctx.save();
    ctx.fillStyle =
      spot.activity === "sit"
        ? "rgba(181, 83, 53, 0.14)"
        : spot.activity === "sip"
          ? "rgba(235, 179, 84, 0.18)"
          : spot.activity === "browse"
            ? "rgba(51, 115, 85, 0.14)"
            : "rgba(59, 43, 38, 0.08)";
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Walls, Partitions, Furniture, and Iron Jail Bars with warm 3D top-down depth
  for (let y = 0; y < venue.rows; y++) {
    for (let x = 0; x < venue.cols; x++) {
      const kind = venue.tiles[y * venue.cols + x]!;
      const px = x * T;
      const py = y * T;

      if (kind === "wall") {
        // Cast shadow below wall
        ctx.fillStyle = "rgba(40, 26, 18, 0.14)";
        ctx.fillRect(px, py + T, T, 7);
        ctx.fillStyle = pal.wallFace;
        ctx.fillRect(px, py, T, T);
        ctx.fillStyle = pal.wallTop;
        ctx.fillRect(px, py, T, T - 10);
        ctx.fillStyle = "rgba(255,248,230,0.1)";
        ctx.fillRect(px, py, T, 2);
      } else if (kind === "partition") {
        ctx.fillStyle = "rgba(40, 26, 18, 0.16)";
        ctx.fillRect(px + 2, py + T, T - 2, 7);
        ctx.fillStyle = pal.partitionFace;
        ctx.fillRect(px + 2, py + 4, T - 4, T - 4);
        ctx.fillStyle = pal.partitionTop;
        ctx.fillRect(px + 2, py + 2, T - 4, T - 12);
        // Frame the display to distinguish a solid partition from an open path.
        ctx.strokeStyle = "#422e2238";
        ctx.strokeRect(px + 5, py + 5, T - 10, T - 18);
        if (venue.id === "sunlit-library") {
          const bookColors = ["#C85A32", "#4E7861", "#E5B454", "#6B8EB8"];
          for (let b = 0; b < 4; b++) {
            ctx.fillStyle = bookColors[(x + y + b) % bookColors.length]!;
            ctx.fillRect(px + 6 + b * 9, py + T - 10, 6, 7);
          }
        } else if (venue.id === "art-gallery") {
          if ((x + y) % 2 === 0) {
            ctx.fillStyle = "#614632";
            ctx.fillRect(px + 10, py + 7, 28, 24);
            ctx.fillStyle = "#ffebc1";
            ctx.fillRect(px + 12, py + 9, 24, 20);
            ctx.fillStyle = x % 2 ? "#d47854" : "#458689";
            ctx.fillRect(px + 14, py + 11, 20, 16);
            ctx.fillStyle = "#ffe29a";
            ctx.beginPath();
            ctx.arc(px + 21, py + 17, 4, 0, 2 * Math.PI);
            ctx.fill();
            ctx.fillStyle = "#315444";
            ctx.beginPath();
            ctx.moveTo(px + 14, py + 27);
            ctx.lineTo(px + 29, py + 17);
            ctx.lineTo(px + 34, py + 27);
            ctx.fill();
          }
          ctx.fillStyle = "#FAF5EC";
          ctx.fillRect(px + 10, py + T - 9, T - 20, 6);
          ctx.fillStyle = pal.accent;
          ctx.fillRect(px + 13, py + T - 8, T - 26, 4);
        } else {
          ctx.fillStyle = "rgba(255,245,220,0.22)";
          ctx.fillRect(px + 6, py + 6, T - 12, 3);
        }
      } else if (kind === "furniture") {
        // Soft drop shadow
        ctx.fillStyle = "rgba(40, 26, 18, 0.2)";
        ctx.beginPath();
        ctx.roundRect(px + 5, py + 10, T - 10, T - 10, 10);
        ctx.fill();

        // Furniture body (table / counter / display / planter)
        ctx.fillStyle = pal.furniture;
        ctx.strokeStyle = "#3B2B26";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(px + 4, py + 5, T - 8, T - 10, 9);
        ctx.fill();
        ctx.stroke();

        drawTableDetail(ctx, venue, x, y);
      } else if (kind === "velvet_rope") {
        // Plush crimson velvet rope suspended between brass stanchions!
        const leftRope = getVenueTile(venue, x - 1, y) === "velvet_rope";
        const rightRope = getVenueTile(venue, x + 1, y) === "velvet_rope";
        const upRope = getVenueTile(venue, x, y - 1) === "velvet_rope";
        const downRope = getVenueTile(venue, x, y + 1) === "velvet_rope";
        const vertical = (upRope || downRope) && !(leftRope || rightRope);

        ctx.save();
        ctx.fillStyle = "rgba(40, 26, 18, 0.18)";
        ctx.beginPath();
        ctx.ellipse(px + T / 2, py + T / 2 + 6, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Draped crimson rope
        ctx.strokeStyle = "#9F2334";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (vertical) {
          ctx.moveTo(px + T / 2, py + 4);
          ctx.quadraticCurveTo(px + T / 2 + 5, py + T / 2, px + T / 2, py + T - 4);
        } else {
          ctx.moveTo(px + 4, py + T / 2);
          ctx.quadraticCurveTo(px + T / 2, py + T / 2 + 7, px + T - 4, py + T / 2);
        }
        ctx.stroke();

        // Highlight thread on rope
        ctx.strokeStyle = "#E05A6B";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Gleaming brass stanchion posts
        const posts = vertical
          ? [
              [px + T / 2, py + 6],
              [px + T / 2, py + T - 6],
            ]
          : [
              [px + 6, py + T / 2],
              [px + T - 6, py + T / 2],
            ];
        for (const [bx, by] of posts) {
          ctx.fillStyle = "#B68127";
          ctx.strokeStyle = "#4A3114";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(bx!, by!, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#FFE59A";
          ctx.beginPath();
          ctx.arc(bx! - 1.5, by! - 1.5, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (kind === "jail_bar") {
        // Iron Jail Cell Bars!
        ctx.fillStyle = "#8D9AA6";
        ctx.fillRect(px, py + T - 8, T, 8);
        ctx.fillStyle = "#3B4A58";
        ctx.fillRect(px, py + 12, T, 5);
        ctx.fillRect(px, py + T - 12, T, 5);
        for (let i = 0; i < 4; i++) {
          const bx = px + 6 + i * 11;
          ctx.fillStyle = "#293542";
          ctx.fillRect(bx, py + 2, 4.5, T - 4);
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.fillRect(bx + 1, py + 3, 1.3, T - 6);
        }
      }
    }
  }
}

export function CrowdHuntCanvas({
  publicState,
  privateState,
  isSpectator,
  cameraMode,
  bursts,
  localInputRef,
  localPoseRef,
  onRequestPoseSync,
  onClickCaptureTarget,
  onOutOfRange,
}: CrowdHuntCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(publicState);
  const privateRef = useRef(privateState);
  const burstsRef = useRef(bursts);
  const cameraModeRef = useRef(cameraMode);
  const isSpectatorRef = useRef(isSpectator);
  const localInputHolderRef = useRef(localInputRef);
  const localPoseHolderRef = useRef(localPoseRef);
  const requestPoseSyncRef = useRef(onRequestPoseSync);

  stateRef.current = publicState;
  privateRef.current = privateState;
  burstsRef.current = bursts;
  cameraModeRef.current = cameraMode;
  isSpectatorRef.current = isSpectator;
  localInputHolderRef.current = localInputRef;
  localPoseHolderRef.current = localPoseRef;
  requestPoseSyncRef.current = onRequestPoseSync;

  // Smooth 60 FPS client-side prediction + velocity interpolation & camera transform refs
  const interpRef = useRef<Map<string, InterpActorState>>(new Map());
  const camRef = useRef({ x: 672, y: 432, scale: 1, ready: false });
  const renderTransformRef = useRef({
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    camX: 672,
    camY: 432,
  });

  useEffect(() => {
    let rafId = 0;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const isCoarse =
      window.matchMedia?.("(pointer: coarse)")?.matches ||
      (typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0);
    const maxDpr = isCoarse ? 1.5 : 2;
    // Render the tiles once per venue and gate state. Water ripples stay animated.
    let backdrop: HTMLCanvasElement | undefined;
    let backdropKey = "";
    let water: number[] = [];
    let lastTs = performance.now();
    let prevPub: CrowdPublicState | null = null;
    let lastPoseSyncEmitAt = 0;
    let minFrameMs = fpsToMinFrameMs(fpsStore.getTargetFps());
    const unsubFps = fpsStore.subscribe(() => {
      minFrameMs = fpsToMinFrameMs(fpsStore.getTargetFps());
    });

    const frame = (now: number) => {
      if (minFrameMs > 0 && now - lastTs < minFrameMs) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.002, (now - lastTs) / 1000));
      lastTs = now;
      fpsStore.recordFrame(now);

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
        const cssW = canvas.clientWidth;
        const cssH = canvas.clientHeight;
        if (cssW > 0 && cssH > 0) {
          const wantW = Math.round(cssW * dpr);
          const wantH = Math.round(cssH * dpr);
          if (canvas.width !== wantW || canvas.height !== wantH) {
            canvas.width = wantW;
            canvas.height = wantH;
          }

          const ctx = canvas.getContext("2d");
          if (ctx) {
            const pub = stateRef.current;
            const priv = privateRef.current;
            const venue = getCrowdVenue(pub.venueId, pub.mapTier);
            const T = venue.tileSize;
            const worldW = venue.cols * T;
            const worldH = venue.rows * T;
            const timeSec = motion.matches ? 0 : now / 1000;
            const snapChanged = pub !== prevPub;
            if (snapChanged) prevPub = pub;

            // 1. Predict local player at native FPS + velocity dead-reckoning for NPCs & remote players
            const activeIds = new Set<string>();
            const remoteAlpha = 1 - Math.exp(-16 * dt);
            const stopAlpha = 1 - Math.exp(-10 * dt);
            const localInput = localInputHolderRef.current?.current;
            const localPose = localPoseHolderRef.current?.current;

            for (const actor of pub.actors) {
              activeIds.add(actor.actorId);
              let cur = interpRef.current.get(actor.actorId);
              if (!cur) {
                cur = {
                  x: actor.x,
                  y: actor.y,
                  serverX: actor.x,
                  serverY: actor.y,
                  vx: actor.vx,
                  vy: actor.vy,
                  lastSnapAt: now,
                  wasLocalMoving: false,
                  stopGraceUntilMs: 0,
                  resetKey: `${pub.roundNumber}:${priv?.myJailed ? 1 : 0}`,
                  facing: actor.facing,
                  isMoving: actor.isMoving,
                  sprinting: actor.sprinting,
                };
                interpRef.current.set(actor.actorId, cur);
              } else if (snapChanged) {
                cur.serverX = actor.x;
                cur.serverY = actor.y;
                cur.vx = actor.vx;
                cur.vy = actor.vy;
                cur.lastSnapAt = now;
              }

              const isLocalControlled = Boolean(
                !isSpectatorRef.current &&
                  priv &&
                  !priv.myEliminated &&
                  actor.actorId === priv.myActorId &&
                  (pub.phase === "HEAD_START" || pub.phase === "HUNTING")
              );

              if (isLocalControlled && priv && localInput) {
                const insideJail = priv.myJailed;
                const moveOpts = {
                  allowGuardGate: priv.myRole === "seeker" && pub.phase === "HUNTING",
                  insideJail,
                };
                const resetKey = `${pub.roundNumber}:${insideJail ? 1 : 0}`;
                const errFromServer = Math.hypot(cur.serverX - cur.x, cur.serverY - cur.y);
                const ackSeq = priv.lastAckSeq;
                const latestSentSeq = localPose?.latestSentSeq ?? 0;

                if (cur.resetKey !== resetKey || errFromServer > 3.5) {
                  // Teleport / jail transfer / round reset
                  cur.resetKey = resetKey;
                  cur.x = cur.serverX;
                  cur.y = cur.serverY;
                  cur.wasLocalMoving = false;
                  cur.stopGraceUntilMs = 0;
                  cur.facing = actor.facing;
                  cur.isMoving = actor.isMoving;
                  cur.sprinting = actor.sprinting;
                } else {
                  const inputMag = Math.hypot(localInput.dx, localInput.dy);
                  const localMoving = inputMag > 0.02;
                  if (localMoving) {
                    const canSprint =
                      localInput.sprint && !insideJail && priv.mySprintEnergy > 4;
                    const speed = insideJail
                      ? CROWD_WALK_SPEED * 0.85
                      : priv.myRole === "seeker"
                        ? canSprint
                          ? CROWD_SEEKER_SPRINT_SPEED
                          : CROWD_SEEKER_WALK_SPEED
                        : canSprint
                          ? CROWD_HIDER_SPRINT_SPEED
                          : CROWD_WALK_SPEED;
                    const moved = moveCrowdActorWithSlide(
                      venue,
                      cur.x,
                      cur.y,
                      localInput.dx * speed * dt,
                      localInput.dy * speed * dt,
                      moveOpts
                    );
                    cur.x = moved.x;
                    cur.y = moved.y;

                    // Mirror server non-overlapping actor separation locally so brushing past NPCs glides smoothly!
                    const minSep = insideJail ? 0.56 : CROWD_MIN_ACTOR_SEPARATION;
                    for (const other of pub.actors) {
                      if (other.actorId === actor.actorId) continue;
                      const otherJailed = other.kind === "jailed";
                      if (otherJailed !== insideJail) continue;
                      const oPos = interpRef.current.get(other.actorId) ?? other;
                      const sdx = cur.x - oPos.x;
                      const sdy = cur.y - oPos.y;
                      if (Math.abs(sdx) >= minSep || Math.abs(sdy) >= minSep) continue;
                      const d = Math.hypot(sdx, sdy);
                      if (d < minSep && d > 0.001) {
                        const push = (minSep - d) * 0.55;
                        const sep = moveCrowdActorWithSlide(
                          venue,
                          cur.x,
                          cur.y,
                          (sdx / d) * push,
                          (sdy / d) * push,
                          moveOpts
                        );
                        cur.x = sep.x;
                        cur.y = sep.y;
                      }
                    }

                    cur.wasLocalMoving = true;
                    cur.stopGraceUntilMs = 0;
                    cur.facing =
                      Math.abs(localInput.dx) >= Math.abs(localInput.dy)
                        ? localInput.dx > 0
                          ? "east"
                          : "west"
                        : localInput.dy > 0
                          ? "south"
                          : "north";
                    cur.isMoving = true;
                    cur.sprinting = canSprint;

                    // Only softly reconcile while moving if server has already acked our latest packet
                    // and still disagrees (e.g. an NPC pushed us aside), or on extreme drift (>2.4 tiles).
                    const caughtUp = ackSeq !== undefined && ackSeq >= latestSentSeq;
                    const liveErr = Math.hypot(cur.serverX - cur.x, cur.serverY - cur.y);
                    if ((caughtUp && liveErr > 0.35) || liveErr > 2.4) {
                      const pullAlpha = 1 - Math.exp(-4.5 * dt);
                      const nextX = cur.x + (cur.serverX - cur.x) * pullAlpha;
                      const nextY = cur.y + (cur.serverY - cur.y) * pullAlpha;
                      if (canCrowdActorOccupy(venue, nextX, nextY, moveOpts)) {
                        cur.x = nextX;
                        cur.y = nextY;
                      }
                    }

                    if (localPose) {
                      localPose.x = cur.x;
                      localPose.y = cur.y;
                    }
                    if (now - lastPoseSyncEmitAt >= 55) {
                      lastPoseSyncEmitAt = now;
                      requestPoseSyncRef.current?.();
                    }
                  } else {
                    // Stopped: NEVER pull back while our stop packet is still in flight!
                    if (cur.wasLocalMoving) {
                      cur.wasLocalMoving = false;
                      cur.stopGraceUntilMs = now + 550;
                    }
                    const serverCaughtUp =
                      ackSeq !== undefined
                        ? ackSeq >= latestSentSeq
                        : now >= cur.stopGraceUntilMs && actor.activity === "none";

                    if (serverCaughtUp) {
                      const stopErr = Math.hypot(cur.serverX - cur.x, cur.serverY - cur.y);
                      if (stopErr > 0.04) {
                        cur.x += (cur.serverX - cur.x) * stopAlpha;
                        cur.y += (cur.serverY - cur.y) * stopAlpha;
                      } else {
                        cur.x = cur.serverX;
                        cur.y = cur.serverY;
                      }
                      cur.facing = actor.facing;
                    }
                    cur.isMoving = false;
                    cur.sprinting = false;
                  }
                }

                if (localPose) {
                  localPose.x = cur.x;
                  localPose.y = cur.y;
                }
              } else {
                // NPCs & remote players: velocity-guided dead-reckoning between 80ms server ticks
                if (Math.hypot(cur.serverX - cur.x, cur.serverY - cur.y) > 3.8) {
                  cur.x = cur.serverX;
                  cur.y = cur.serverY;
                } else {
                  const leadSec = actor.isMoving
                    ? Math.min(0.105, Math.max(0, (now - cur.lastSnapAt) / 1000))
                    : 0;
                  let goalX = cur.serverX + cur.vx * leadSec;
                  let goalY = cur.serverY + cur.vy * leadSec;
                  if (leadSec > 0) {
                    const npcOpts = {
                      allowGuardGate: actor.kind === "seeker" && pub.phase === "HUNTING",
                      insideJail: actor.kind === "jailed",
                    };
                    if (!canCrowdActorOccupy(venue, goalX, goalY, npcOpts)) {
                      goalX = cur.serverX;
                      goalY = cur.serverY;
                    }
                  }
                  cur.x += (goalX - cur.x) * remoteAlpha;
                  cur.y += (goalY - cur.y) * remoteAlpha;
                }
                cur.facing = actor.facing;
                cur.isMoving = actor.isMoving;
                cur.sprinting = actor.sprinting;
              }
            }
            for (const id of interpRef.current.keys()) {
              if (!activeIds.has(id)) interpRef.current.delete(id);
            }

            // 2. Resolve camera mode & target
            const mode =
              isSpectatorRef.current ||
              priv?.myEliminated ||
              pub.phase === "ROUND_END" ||
              pub.phase === "FINISHED"
                ? "overview"
                : cameraModeRef.current;
            let scale: number;
            let targetCamX = worldW / 2;
            let targetCamY = worldH / 2;

            if (mode === "overview") {
              scale = Math.min((cssW - 12) / worldW, (cssH - 12) / worldH);
            } else {
              // Café-style close top-down zoom!
              const baseZoom = Math.min(cssW < 640 ? .96 : 1.15, Math.max(.7, cssH / 355));
              const minCoverScale = Math.min(cssW / worldW, cssH / worldH);
              scale = Math.max(baseZoom, minCoverScale);

              let followActor: PublicCrowdActor | undefined;
              if (mode === "seeker") {
                followActor = pub.actors.find((a) => a.kind === "seeker");
              } else if (priv?.myActorId) {
                followActor = pub.actors.find((a) => a.actorId === priv.myActorId);
              }
              if (followActor) {
                const pos = interpRef.current.get(followActor.actorId) ?? {
                  x: followActor.x,
                  y: followActor.y,
                };
                targetCamX = pos.x * T;
                targetCamY = pos.y * T;
              }

              // Clamp camera cleanly inside world boundaries
              const halfViewW = cssW / (2 * scale);
              const halfViewH = cssH / (2 * scale);
              if (halfViewW * 2 >= worldW) {
                targetCamX = worldW / 2;
              } else {
                targetCamX = Math.max(halfViewW, Math.min(worldW - halfViewW, targetCamX));
              }
              if (halfViewH * 2 >= worldH) {
                targetCamY = worldH / 2;
              } else {
                targetCamY = Math.max(halfViewH, Math.min(worldH - halfViewH, targetCamY));
              }
            }

            if (!camRef.current.ready) {
              camRef.current = { x: targetCamX, y: targetCamY, scale, ready: true };
            } else {
              const camLerp = motion.matches ? 1 : 1 - Math.exp(-12 * dt);
              camRef.current.x += (targetCamX - camRef.current.x) * camLerp;
              camRef.current.y += (targetCamY - camRef.current.y) * camLerp;
              camRef.current.scale += (scale - camRef.current.scale) * camLerp;
            }

            const curScale = camRef.current.scale;
            const offsetX = cssW / 2 - camRef.current.x * curScale;
            const offsetY = cssH / 2 - camRef.current.y * curScale;
            renderTransformRef.current = {
              offsetX,
              offsetY,
              scale: curScale,
              camX: camRef.current.x,
              camY: camRef.current.y,
            };

            // 3. Draw background + transformed world
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.fillStyle = "#172735";
            ctx.fillRect(0, 0, cssW, cssH);

            ctx.translate(offsetX, offsetY);
            ctx.scale(curScale, curScale);

            const key = `${venue.id}-${pub.mapTier ?? "standard"}-${pub.phase === "HEAD_START" ? "closed" : "open"}`;
            if (backdropKey !== key) {
              backdrop = document.createElement("canvas");
              backdrop.width = worldW;
              backdrop.height = worldH;
              const paint = backdrop.getContext("2d");
              if (paint) drawVenueMap(paint, venue, pub.phase);
              else backdrop = undefined;
              water = venue.tiles.flatMap((kind, i) => kind === "water" ? [i] : []);
              backdropKey = key;
            }
            if (backdrop) ctx.drawImage(backdrop, 0, 0);
            else drawVenueMap(ctx, venue, pub.phase);
            if (water.length) {
              ctx.strokeStyle = "rgba(255,255,255,0.35)";
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              for (const index of water) {
                const x = index % venue.cols;
                const y = Math.floor(index / venue.cols);
                const ripple = Math.sin(timeSec * 2.4 + x * .9 + y * .7) * 3;
                const cx = (x + .5) * T + ripple;
                const cy = (y + .5) * T;
                ctx.moveTo(cx + 10, cy);
                ctx.arc(cx, cy, 10, 0, Math.PI * 1.3);
              }
              ctx.stroke();
            }

            // Private Hider task beacons (floor layer, local Hider only!)
            const myTasks = visibleHiderTasks(priv, isSpectatorRef.current, pub.phase);
            for (const task of myTasks) {
              drawTaskBeacon(ctx, task, T, timeSec, task.id === priv?.activeTaskId);
            }

            // 3b. Sprint Dust Puffs (public floor layer behind sprinting Hiders!)
            for (const puff of pub.sprintTrails ?? []) {
              const span = Math.max(1, puff.expiresAtMs - puff.createdAtMs);
              const age = Math.max(0, Math.min(1, (pub.elapsedMs - puff.createdAtMs) / span));
              const alpha = (1 - age) * 0.62;
              if (alpha <= 0.02) continue;
              const sx = puff.x * T;
              const sy = puff.y * T + 5;
              const r1 = 4.5 + age * 8.5;
              const r2 = 3 + age * 6;
              ctx.save();
              ctx.fillStyle = `rgba(246, 236, 214, ${alpha})`;
              ctx.beginPath();
              ctx.arc(sx - 3, sy, r1, 0, Math.PI * 2);
              ctx.arc(sx + 5, sy - 2, r2, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            // 3c. Room-Level Clues (Task Finished / Anti-Camp Fidget / Final 30s Last Call!)
            for (const clue of pub.roomClues ?? []) {
              const span = Math.max(1, clue.expiresAtMs - clue.createdAtMs);
              const age = Math.max(0, Math.min(1, (pub.elapsedMs - clue.createdAtMs) / span));
              const fade = Math.min(1, (1 - age) * 1.4);
              if (fade <= 0.02) continue;
              const rx = clue.x * T;
              const ry = clue.y * T;
              const isLastCall = clue.kind === "last_call";
              const isCamp = clue.kind === "camp";
              const rgb = isLastCall
                ? "232, 93, 84"
                : isCamp
                  ? "230, 148, 60"
                  : "244, 185, 66";
              const wave = motion.matches ? 0.5 : (timeSec * 0.9 + age) % 1;
              const rMain = 26 + wave * 64;
              ctx.save();
              const glow = ctx.createRadialGradient(rx, ry, 8, rx, ry, 76);
              glow.addColorStop(0, `rgba(${rgb}, ${0.22 * fade})`);
              glow.addColorStop(1, `rgba(${rgb}, 0)`);
              ctx.fillStyle = glow;
              ctx.beginPath();
              ctx.arc(rx, ry, 76, 0, Math.PI * 2);
              ctx.fill();

              ctx.strokeStyle = `rgba(${rgb}, ${(1 - wave * 0.65) * 0.9 * fade})`;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(rx, ry, rMain, 0, Math.PI * 2);
              ctx.stroke();

              // Floating room clue label pill
              const label = isLastCall
                ? `⏰ LAST CALL · ${clue.roomName}`
                : isCamp
                  ? `💤 FIDGETING · ${clue.roomName}`
                  : `🔔 TASK · ${clue.roomName}`;
              ctx.font = "800 10.5px system-ui, sans-serif";
              const lw = ctx.measureText(label).width + 16;
              const ly = ry - 26;
              ctx.globalAlpha = fade;
              ctx.fillStyle = isLastCall
                ? "rgba(145, 34, 34, 0.92)"
                : isCamp
                  ? "rgba(130, 74, 24, 0.92)"
                  : "rgba(42, 64, 88, 0.92)";
              ctx.strokeStyle = `rgb(${rgb})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.roundRect(rx - lw / 2, ly - 10, lw, 20, 10);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = "#FFFBF2";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(label, rx, ly + 0.5);
              ctx.restore();
            }

            // 3d. Active Café Callout 6.5-Tile Golden Soundwave Ring
            for (const callout of pub.activeCallouts ?? []) {
              const elapsedInCallout = Math.max(0, pub.elapsedMs - callout.startedAtMs);
              const totalSpan = Math.max(1, callout.expiresAtMs - callout.startedAtMs);
              const age = Math.max(0, Math.min(1, elapsedInCallout / totalSpan));
              const expand = motion.matches ? 1 : Math.min(1, elapsedInCallout / 420);
              const cx = callout.x * T;
              const cy = callout.y * T;
              const maxR = callout.radius * T;
              const curR = maxR * (0.2 + 0.8 * expand);
              const fade = Math.min(1, (1 - age) * 2.2);

              ctx.save();
              const fill = ctx.createRadialGradient(cx, cy, curR * 0.15, cx, cy, curR);
              fill.addColorStop(0, `rgba(244, 185, 66, ${0.04 * fade})`);
              fill.addColorStop(0.75, `rgba(244, 185, 66, ${0.11 * fade})`);
              fill.addColorStop(1, `rgba(244, 185, 66, ${0.22 * fade})`);
              ctx.fillStyle = fill;
              ctx.beginPath();
              ctx.arc(cx, cy, curR, 0, Math.PI * 2);
              ctx.fill();

              // Crisp outer perimeter ring
              ctx.strokeStyle = `rgba(255, 211, 105, ${0.9 * fade})`;
              ctx.lineWidth = 3.2;
              ctx.setLineDash([12, 7]);
              ctx.lineDashOffset = motion.matches ? 0 : -timeSec * 36;
              ctx.beginPath();
              ctx.arc(cx, cy, curR, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);

              // Leading golden shockwave ripple in the first second
              if (elapsedInCallout < 900 && !motion.matches) {
                const shockP = elapsedInCallout / 900;
                ctx.strokeStyle = `rgba(255, 240, 175, ${(1 - shockP) * 0.85})`;
                ctx.lineWidth = 4 * (1 - shockP * 0.5);
                ctx.beginPath();
                ctx.arc(cx, cy, maxR * shockP, 0, Math.PI * 2);
                ctx.stroke();
              }

              // Floating Callout Announcement Banner
              const meta = CALLOUT_EMOTE_META[callout.emote];
              const banner = `📣 CALLOUT: ${meta.emoji} ${meta.label.toUpperCase()}!`;
              ctx.font = "900 12px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
              const bw = ctx.measureText(banner).width + 22;
              const by = Math.max(26, cy - 68);
              ctx.globalAlpha = fade;
              ctx.fillStyle = "rgba(35, 57, 77, 0.94)";
              ctx.strokeStyle = "#F4B942";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.roundRect(cx - bw / 2, by - 13, bw, 26, 13);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = "#FFF8E1";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(banner, cx, by + 0.5);
              ctx.restore();
            }

            const clearedSet = new Set(priv?.clearedNpcActorIds ?? []);

            // Find Seeker's closest targetable UNCLEARED suspect for subtle capture reticle (Seeker-only!)
            let reticleActorId: string | null = null;
            let myActorWorldPos: { x: number; y: number } | null = null;
            if (priv?.myActorId) {
              const mine = interpRef.current.get(priv.myActorId);
              if (mine) myActorWorldPos = mine;
            }
            if (
              priv &&
              priv.myRole === "seeker" &&
              !priv.myEliminated &&
              pub.phase === "HUNTING" &&
              myActorWorldPos
            ) {
              let bestD = CROWD_CAPTURE_RANGE;
              for (const a of pub.actors) {
                if (a.kind !== "guest") continue;
                if (clearedSet.has(a.actorId)) continue;
                const pos = interpRef.current.get(a.actorId) ?? { x: a.x, y: a.y };
                const d = Math.hypot(pos.x - myActorWorldPos.x, pos.y - myActorWorldPos.y);
                if (d <= bestD) {
                  bestD = d;
                  reticleActorId = a.actorId;
                }
              }
            }

            // 4. Depth-sort all actors by Y coordinate (classic top-down café layering!)
            const sortedActors = [...pub.actors].sort((a, b) => {
              const ay = interpRef.current.get(a.actorId)?.y ?? a.y;
              const by = interpRef.current.get(b.actorId)?.y ?? b.y;
              return ay - by;
            });

            const fellowSet = new Set(priv?.fellowHiderActorIds ?? []);
            const revealAll = pub.phase === "ROUND_END" || pub.phase === "FINISHED";

            for (const actor of sortedActors) {
              const pos = interpRef.current.get(actor.actorId) ?? { x: actor.x, y: actor.y };
              const px = pos.x * T;
              const py = pos.y * T;
              const isMe = Boolean(priv && actor.actorId === priv.myActorId);
              const isFellow = fellowSet.has(actor.actorId);
              const isSeeker = actor.kind === "seeker";
              const isTarget = reticleActorId === actor.actorId;

              // Subtle ground shadow
              ctx.save();
              ctx.fillStyle = "rgba(40, 26, 18, 0.25)";
              ctx.beginPath();
              ctx.ellipse(px, py + 4, 15, 6.5, 0, 0, Math.PI * 2);
              ctx.fill();

              // Seeker patrol floor ring
              if (isSeeker) {
                ctx.strokeStyle = "rgba(42, 74, 111, 0.75)";
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.ellipse(px, py + 4, 18, 8.5, 0, 0, Math.PI * 2);
                ctx.stroke();
              }

              // Private self ring (ONLY visible on your own screen!)
              if (isMe) {
                const pulse = 1 + Math.sin(timeSec * 5) * 0.08;
                ctx.strokeStyle = isSeeker ? "#F4B942" : "#337355";
                ctx.lineWidth = 2.8;
                ctx.beginPath();
                ctx.ellipse(px, py + 4, 19 * pulse, 9.5 * pulse, 0, 0, Math.PI * 2);
                ctx.stroke();
              } else if (isFellow && !revealAll) {
                // Discreet tiny sage marker for fellow Hiders
                ctx.strokeStyle = "rgba(51, 115, 85, 0.5)";
                ctx.lineWidth = 1.8;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.ellipse(px, py + 4, 17, 8, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
              }

              // Wrong Callout response warning floor ring!
              if (actor.calloutWrong) {
                const warnPulse = 1 + Math.sin(timeSec * 14) * 0.1;
                ctx.strokeStyle = "#EF4444";
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.ellipse(px, py + 4, 21 * warnPulse, 10 * warnPulse, 0, 0, Math.PI * 2);
                ctx.stroke();
              }

              // Seeker capture reticle around nearest uncleared suspect in range
              if (isTarget) {
                ctx.strokeStyle = "#D9594C";
                ctx.lineWidth = 2.5;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                ctx.ellipse(px, py + 4, 21, 10, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
              }

              // Character sprite (2x HiDPI cached avatarArt!)
              const predState = interpRef.current.get(actor.actorId);
              const drawFacing = predState?.facing ?? actor.facing;
              const drawMoving = predState?.isMoving ?? actor.isMoving;
              const drawSprinting = predState?.sprinting ?? actor.sprinting;
              const drawActivity = isMe && drawMoving ? "none" : actor.activity;

              const avatar = resolveActorAvatar(actor, pub.guestPool);
              const view: "front" | "side" | "back" =
                drawFacing === "north"
                  ? "back"
                  : drawFacing === "south"
                    ? "front"
                    : "side";
              const flipX = drawFacing === "west";
              const sprite = getAvatarSprite(
                avatar,
                view,
                isSeeker,
                drawActivity === "wave"
              );

              const bob = drawMoving && !motion.matches
                ? Math.abs(Math.sin(timeSec * (drawSprinting ? 14 : 9) + actor.disguiseIndex * 1.37)) * -4.5
                : drawActivity === "sit"
                  ? 4.5
                  : 0;

              if (sprite) {
                const drawScale = 0.74;
                const dw = SPRITE_W * drawScale;
                const dh = SPRITE_H * drawScale;
                ctx.save();
                ctx.translate(px, py + 6 + bob);
                if (flipX) ctx.scale(-1, 1);
                ctx.drawImage(
                  sprite,
                  -SPRITE_OX * drawScale,
                  -SPRITE_OY * drawScale,
                  dw,
                  dh
                );
                ctx.restore();
              }

              // Blend Activity Visual Cue (identical for NPCs and Hiders!)
              if (drawActivity !== "none" && !drawMoving) {
                const badgeY = py - 24 + bob;
                const badgeX = px + (flipX ? -15 : 15);
                ctx.fillStyle = "rgba(253, 251, 247, 0.92)";
                ctx.strokeStyle = "#3B2B26";
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(badgeX, badgeY, 8.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                ctx.save();
                ctx.translate(badgeX, badgeY);
                ctx.strokeStyle = "#4e392f";
                ctx.lineCap = ctx.lineJoin = "round";
                ctx.lineWidth = 1.4;
                let mark = activityMarks.get(drawActivity);
                if (!mark) {
                  mark = new Path2D(activityPaths[drawActivity]);
                  activityMarks.set(drawActivity, mark);
                }
                ctx.stroke(mark);
                ctx.restore();
              }

              // Permanent "✓ Cleared" Innocent NPC Badge (STRICTLY Seeker-only!)
              if (actor.kind === "guest" && clearedSet.has(actor.actorId)) {
                const cxBadge = px + 14;
                const cyBadge = py - 42 + bob;
                ctx.fillStyle = "#2E8B57";
                ctx.strokeStyle = "#FFFBF2";
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(cxBadge, cyBadge, 7.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = "#FFFFFF";
                ctx.font = "900 9.5px system-ui, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("✓", cxBadge, cyBadge + 0.5);
              }

              // Name Tag (ONLY shown for Seekers, Jailed Hiders, Private "YOU", or Post-Round Reveal!)
              const tagText = isMe ? "YOU" :
                isSeeker
                  ? `★ ${actor.displayName ?? "Seeker"}${typeof actor.hearts === "number" ? ` · ♥${actor.hearts}` : ""}`
                  : actor.kind === "jailed"
                    ? `🔒 ${actor.displayName ?? "Jailed"}`
                    : revealAll && actor.displayName
                      ? actor.displayName
                      : null;

              if (tagText) {
                ctx.font = "800 10.5px system-ui, sans-serif";
                const tw = Math.min(130, ctx.measureText(tagText).width);
                const pillW = tw + 12;
                const pillH = 16;
                const ty = py - 58 + bob;

                ctx.fillStyle = isSeeker
                  ? "rgba(33, 62, 96, 0.92)"
                  : actor.kind === "jailed"
                    ? "rgba(168, 82, 55, 0.92)"
                    : isMe
                      ? "rgba(51, 115, 85, 0.92)"
                      : "rgba(59, 43, 38, 0.9)";
                ctx.beginPath();
                ctx.roundRect(px - pillW / 2, ty - pillH / 2, pillW, pillH, 8);
                ctx.fill();

                ctx.fillStyle = "#FFFBF2";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(tagText, px, ty + 0.5, tw);
              }

              // Callout Emote Bubble (identical for NPCs & matched Hiders; crimson + 💦 if wrong!)
              const hasCalloutEmote = Boolean(actor.calloutEmote);
              if (actor.calloutEmote) {
                const emMeta = CALLOUT_EMOTE_META[actor.calloutEmote];
                const emText = actor.calloutWrong ? `${emMeta.emoji} 💦` : emMeta.emoji;
                const shakeX =
                  actor.calloutWrong && !motion.matches ? Math.sin(timeSec * 36) * 2.5 : 0;
                const bounceY = motion.matches ? 0 : Math.abs(Math.sin(timeSec * 6 + actor.disguiseIndex)) * -3;
                const by = py - (tagText ? 78 : 60) + bob + bounceY;
                const bw = actor.calloutWrong ? 44 : 28;
                const bh = 24;

                ctx.fillStyle = actor.calloutWrong ? "#FEE2E2" : "#FFFDF6";
                ctx.strokeStyle = actor.calloutWrong ? "#DC2626" : "#D99B26";
                ctx.lineWidth = actor.calloutWrong ? 2.2 : 1.8;
                ctx.beginPath();
                ctx.roundRect(px + shakeX - bw / 2, by - bh / 2, bw, bh, 12);
                ctx.fill();
                ctx.stroke();

                ctx.font = "14px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillStyle = "#3B2B26";
                ctx.fillText(emText, px + shakeX, by + 1);
              }

              // Live Speech Bubble (NPC scold / café chat / Seeker callout)
              if (actor.speechBubble && !actor.calloutWrong) {
                const msg = actor.speechBubble;
                ctx.font = "700 10.5px system-ui, sans-serif";
                const mw = ctx.measureText(msg).width;
                const bw = Math.max(24, mw + 14);
                const bh = 20;
                const by = py - (tagText ? 78 : 62) - (hasCalloutEmote ? 26 : 0) + bob;

                ctx.fillStyle = "#FFFDF8";
                ctx.strokeStyle = "#3B2B26";
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.roundRect(px - bw / 2, by - bh / 2, bw, bh, 10);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "#3B2B26";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(msg, px, by + 0.5);
              }

              ctx.restore();
            }

            // 5. Capture / False-Arrest Impact Rings
            for (const b of burstsRef.current) {
              const age = (now - b.createdAt) / 550;
              if (age < 0 || age > 1) continue;
              const bx = b.x * T;
              const by = b.y * T;
              ctx.save();
              ctx.strokeStyle =
                b.tone === "capture"
                  ? `rgba(51, 115, 85, ${1 - age})`
                  : `rgba(217, 89, 76, ${1 - age})`;
              ctx.lineWidth = 4 * (1 - age * 0.5);
              ctx.beginPath();
              ctx.arc(bx, by, motion.matches ? 25 : 12 + age * 46, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // 6. Private task completion ring around YOUR character (local Hider only)
            const activeTask = myTasks.find((task) => task.id === priv?.activeTaskId);
            if (activeTask && activeTask.progressMs > 0 && myActorWorldPos) {
              const ratio = Math.max(0, Math.min(1, activeTask.progressMs / Math.max(1, activeTask.requiredMs)));
              const rx = myActorWorldPos.x * T;
              const ry = myActorWorldPos.y * T - 22;
              ctx.save();
              ctx.lineCap = "round";
              ctx.lineWidth = 5;
              ctx.strokeStyle = "rgba(27, 20, 16, 0.45)";
              ctx.beginPath();
              ctx.arc(rx, ry, 31, 0, Math.PI * 2);
              ctx.stroke();
              ctx.strokeStyle = ratio >= 0.999 ? "#9AE7BF" : "#FFCB5C";
              ctx.shadowColor = "rgba(255, 203, 92, 0.8)";
              ctx.shadowBlur = 8;
              ctx.beginPath();
              ctx.arc(rx, ry, 31, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // 7. Screen-space edge pointer toward your nearest incomplete task
            if (myTasks.length > 0 && myActorWorldPos) {
              let nearest: CrowdHiderTask | null = null;
              let nearestD = Infinity;
              for (const task of myTasks) {
                const d = Math.hypot(task.x - myActorWorldPos.x, task.y - myActorWorldPos.y);
                if (d < nearestD) {
                  nearestD = d;
                  nearest = task;
                }
              }
              if (nearest) {
                const sx = offsetX + nearest.x * T * curScale;
                const sy = offsetY + nearest.y * T * curScale;
                const margin = 30;
                const offscreen = sx < margin || sx > cssW - margin || sy < margin || sy > cssH - margin;
                if (offscreen) {
                  const cxs = cssW / 2;
                  const cys = cssH / 2;
                  const angle = Math.atan2(sy - cys, sx - cxs);
                  const halfW = cssW / 2 - margin;
                  const halfH = cssH / 2 - margin;
                  const k = Math.min(
                    Math.abs(Math.cos(angle)) > 1e-4 ? halfW / Math.abs(Math.cos(angle)) : Infinity,
                    Math.abs(Math.sin(angle)) > 1e-4 ? halfH / Math.abs(Math.sin(angle)) : Infinity
                  );
                  const ax = cxs + Math.cos(angle) * k;
                  const ay = cys + Math.sin(angle) * k;
                  const nudge = motion.matches ? 0 : Math.sin(timeSec * 5) * 2.5;
                  ctx.save();
                  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                  ctx.translate(ax, ay);
                  // Icon disc
                  ctx.fillStyle = "rgba(35, 57, 77, 0.9)";
                  ctx.strokeStyle = "#F4B942";
                  ctx.lineWidth = 2;
                  ctx.beginPath();
                  ctx.arc(0, 0, 15, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.stroke();
                  ctx.font = "13px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
                  ctx.textAlign = "center";
                  ctx.textBaseline = "middle";
                  ctx.fillStyle = "#FFF8EA";
                  ctx.fillText(TASK_ICONS[nearest.activity] ?? "★", 0, 1);
                  // Arrow head pointing at the task
                  ctx.rotate(angle);
                  ctx.translate(20 + nudge, 0);
                  ctx.fillStyle = "#F4B942";
                  ctx.strokeStyle = "rgba(35, 57, 77, 0.9)";
                  ctx.lineWidth = 1.5;
                  ctx.beginPath();
                  ctx.moveTo(9, 0);
                  ctx.lineTo(-3, -7);
                  ctx.lineTo(-3, 7);
                  ctx.closePath();
                  ctx.fill();
                  ctx.stroke();
                  ctx.restore();
                }
              }
            }

            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      unsubFps();
    };
  }, []);

  // Allow Seekers to click/tap directly on a nearby UNCLEARED guest to Capture them!
  const handleCapture = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onClickCaptureTarget) return;
    const priv = privateRef.current;
    const pub = stateRef.current;
    if (!priv || priv.myRole !== "seeker" || priv.myEliminated || pub.phase !== "HUNTING") return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left - canvas.clientLeft;
    const sy = e.clientY - rect.top - canvas.clientTop;
    const tf = renderTransformRef.current;
    const venue = getCrowdVenue(pub.venueId, pub.mapTier);
    const worldX = (sx - tf.offsetX) / tf.scale / venue.tileSize;
    const worldY = (sy - tf.offsetY) / tf.scale / venue.tileSize;

    // Hit the displayed body, then check range. Skip permanently Cleared ✓ NPCs so Seekers never waste a tap!
    const clearedSet = new Set(priv.clearedNpcActorIds ?? []);
    const me = pub.actors.find(a => a.actorId === priv.myActorId);
    if (!me) return;
    let closest: PublicCrowdActor | undefined;
    let best = .55;
    for (const actor of pub.actors) {
      if (actor.kind !== "guest") continue;
      if (clearedSet.has(actor.actorId)) continue;
      const pos = interpRef.current.get(actor.actorId) ?? actor;
      const distance = Math.hypot(pos.x - worldX, (pos.y - .38 - worldY) * .8);
      if (distance < best) {
        best = distance;
        closest = actor;
      }
    }
    if (!closest) return;
    const predMe = interpRef.current.get(me.actorId) ?? me;
    const predClosest = interpRef.current.get(closest.actorId) ?? closest;
    const serverDist = Math.hypot(closest.x - me.x, closest.y - me.y);
    const predDist = Math.hypot(predClosest.x - predMe.x, predClosest.y - predMe.y);
    if (Math.min(serverDist, predDist) > CROWD_CAPTURE_RANGE) {
      onOutOfRange?.();
      return;
    }
    onClickCaptureTarget(closest.actorId);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleCapture}
      aria-label={`${publicState.venueName}. ${onClickCaptureTarget ? "Tap a nearby guest to capture." : "Crowd map."}`}
      style={{ touchAction: "none" }}
      className={`block h-full w-full select-none rounded-xl border border-[#a48d69] ${onClickCaptureTarget ? "cursor-crosshair" : ""}`}
    />
  );
}
