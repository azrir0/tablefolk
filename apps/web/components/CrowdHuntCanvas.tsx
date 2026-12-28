"use client";

import React, { useEffect, useRef } from "react";
import {
  DEFAULT_AVATAR_CONFIG,
  avatarArt,
  generateRandomAvatarConfig,
  type AvatarConfig,
  type DollPart,
} from "@tablefolk/shared";
import {
  CROWD_CAPTURE_RANGE,
  getCrowdVenue,
  type CrowdPrivateState,
  type CrowdPublicState,
  type CrowdVenueMap,
  type PublicCrowdActor,
} from "@tablefolk/game-crowd-hunt";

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
  onClickCaptureTarget?: (actorId: string) => void;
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

function drawVenueMap(
  ctx: CanvasRenderingContext2D,
  venue: CrowdVenueMap,
  phase: CrowdPublicState["phase"],
  timeSec: number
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
        const ripple = Math.sin(timeSec * 2.4 + x * 0.9 + y * 0.7) * 3;
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px + T * 0.5 + ripple, py + T * 0.5, 10, 0, Math.PI * 1.3);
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
        // Decorative trim (books / paintings / wood slats)
        if (venue.id === "sunlit-library") {
          const bookColors = ["#C85A32", "#4E7861", "#E5B454", "#6B8EB8"];
          for (let b = 0; b < 4; b++) {
            ctx.fillStyle = bookColors[(x + y + b) % bookColors.length]!;
            ctx.fillRect(px + 6 + b * 9, py + T - 10, 6, 7);
          }
        } else if (venue.id === "art-gallery") {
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

        // Cozy top prop detail
        ctx.fillStyle = pal.furnitureAccent;
        if (venue.id === "art-gallery" && y >= 11) {
          // Potted lush green plant in the Greenhouse!
          ctx.fillStyle = "#4D8A57";
          ctx.beginPath();
          ctx.arc(px + T * 0.5, py + T * 0.45, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#76B676";
          ctx.beginPath();
          ctx.arc(px + T * 0.44, py + T * 0.4, 6, 0, Math.PI * 2);
          ctx.fill();
        } else if (venue.id === "night-market") {
          // Glowing warm lantern accent
          ctx.fillStyle = "#FFCF66";
          ctx.beginPath();
          ctx.arc(px + T * 0.5, py + T * 0.46, 6.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Ceramic cup / saucer / open book
          ctx.beginPath();
          ctx.arc(px + T * 0.5, py + T * 0.46, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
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
  onClickCaptureTarget,
}: CrowdHuntCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(publicState);
  const privateRef = useRef(privateState);
  const burstsRef = useRef(bursts);
  const cameraModeRef = useRef(cameraMode);
  const isSpectatorRef = useRef(isSpectator);

  stateRef.current = publicState;
  privateRef.current = privateState;
  burstsRef.current = bursts;
  cameraModeRef.current = cameraMode;
  isSpectatorRef.current = isSpectator;

  // Smooth client-side actor position interpolation & camera transform refs
  const interpRef = useRef<Map<string, { x: number; y: number }>>(new Map());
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
    let lastTs = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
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
            const venue = getCrowdVenue(pub.venueId);
            const T = venue.tileSize;
            const worldW = venue.cols * T;
            const worldH = venue.rows * T;
            const timeSec = now / 1000;

            // 1. Interpolate actor positions smoothly at 60 FPS
            const activeIds = new Set<string>();
            const lerpAlpha = Math.min(1, dt * 15);
            for (const actor of pub.actors) {
              activeIds.add(actor.actorId);
              const cur = interpRef.current.get(actor.actorId);
              if (!cur || Math.hypot(actor.x - cur.x, actor.y - cur.y) > 4.5) {
                interpRef.current.set(actor.actorId, { x: actor.x, y: actor.y });
              } else {
                cur.x += (actor.x - cur.x) * lerpAlpha;
                cur.y += (actor.y - cur.y) * lerpAlpha;
              }
            }
            for (const id of interpRef.current.keys()) {
              if (!activeIds.has(id)) interpRef.current.delete(id);
            }

            // 2. Resolve camera mode & target
            const mode = isSpectatorRef.current ? "overview" : cameraModeRef.current;
            let scale: number;
            let targetCamX = worldW / 2;
            let targetCamY = worldH / 2;

            if (mode === "overview") {
              scale = Math.min((cssW - 12) / worldW, (cssH - 12) / worldH);
            } else {
              // Café-style close top-down zoom!
              const baseZoom = cssW < 640 ? 0.96 : 1.15;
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
              const camLerp = Math.min(1, dt * 9);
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
            ctx.fillStyle = "#2E211C";
            ctx.fillRect(0, 0, cssW, cssH);

            ctx.translate(offsetX, offsetY);
            ctx.scale(curScale, curScale);

            drawVenueMap(ctx, venue, pub.phase, timeSec);

            // Find Seeker's closest targetable suspect for subtle capture reticle (Seeker-only!)
            let reticleActorId: string | null = null;
            let myActorWorldPos: { x: number; y: number } | null = null;
            if (priv?.myActorId) {
              const mine = interpRef.current.get(priv.myActorId);
              if (mine) myActorWorldPos = mine;
            }
            if (
              priv &&
              priv.myRole === "seeker" &&
              pub.phase === "HUNTING" &&
              myActorWorldPos
            ) {
              let bestD = CROWD_CAPTURE_RANGE;
              for (const a of pub.actors) {
                if (a.kind !== "guest") continue;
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

              // Seeker capture reticle around nearest suspect in range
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
              const avatar = resolveActorAvatar(actor, pub.guestPool);
              const view: "front" | "side" | "back" =
                actor.facing === "north"
                  ? "back"
                  : actor.facing === "south"
                    ? "front"
                    : "side";
              const flipX = actor.facing === "west";
              const sprite = getAvatarSprite(
                avatar,
                view,
                isSeeker,
                actor.activity === "wave"
              );

              const bob = actor.isMoving
                ? Math.abs(Math.sin(timeSec * (actor.sprinting ? 14 : 9) + px * 0.05)) * -4.5
                : actor.activity === "sit"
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
              if (actor.activity !== "none" && !actor.isMoving) {
                const badgeY = py - 24 + bob;
                const badgeX = px + (flipX ? -15 : 15);
                ctx.fillStyle = "rgba(253, 251, 247, 0.92)";
                ctx.strokeStyle = "#3B2B26";
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(badgeX, badgeY, 8.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                ctx.font = "10px system-ui, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                const icon =
                  actor.activity === "sip"
                    ? "☕"
                    : actor.activity === "browse"
                      ? "📖"
                      : actor.activity === "sit"
                        ? "🪑"
                        : "👋";
                ctx.fillText(icon, badgeX, badgeY + 0.5);
              }

              // Name Tag (ONLY shown for Seekers, Jailed Hiders, Private "YOU", or Post-Round Reveal!)
              const tagText =
                isSeeker
                  ? `★ ${actor.displayName ?? "Seeker"}`
                  : actor.kind === "jailed"
                    ? `🔒 ${actor.displayName ?? "Jailed"}`
                    : revealAll && actor.displayName
                      ? actor.displayName
                      : isMe
                        ? "YOU"
                        : null;

              if (tagText) {
                ctx.font = "800 10.5px system-ui, sans-serif";
                const tw = ctx.measureText(tagText).width;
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
                ctx.fillText(tagText, px, ty + 0.5);
              }

              // Live Speech Bubble (NPC scold / café chat / Seeker callout)
              if (actor.speechBubble) {
                const msg = actor.speechBubble;
                ctx.font = "700 10.5px system-ui, sans-serif";
                const mw = ctx.measureText(msg).width;
                const bw = Math.max(24, mw + 14);
                const bh = 20;
                const by = py - (tagText ? 78 : 62) + bob;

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
              ctx.arc(bx, by, 12 + age * 46, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Allow Seekers to click/tap directly on a nearby guest to Capture them!
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onClickCaptureTarget) return;
    const priv = privateRef.current;
    const pub = stateRef.current;
    if (!priv || priv.myRole !== "seeker" || pub.phase !== "HUNTING") return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const tf = renderTransformRef.current;
    const venue = getCrowdVenue(pub.venueId);
    const worldX = (sx - tf.offsetX) / tf.scale / venue.tileSize;
    const worldY = (sy - tf.offsetY) / tf.scale / venue.tileSize;

    const myPos = interpRef.current.get(priv.myActorId);
    let bestId: string | null = null;
    let bestClickDist = 1.1;

    for (const a of pub.actors) {
      if (a.kind !== "guest") continue;
      const pos = interpRef.current.get(a.actorId) ?? { x: a.x, y: a.y };
      const clickDist = Math.hypot(pos.x - worldX, pos.y - worldY);
      if (clickDist > bestClickDist) continue;
      if (myPos && Math.hypot(pos.x - myPos.x, pos.y - myPos.y) > CROWD_CAPTURE_RANGE + 0.25) {
        continue;
      }
      bestClickDist = clickDist;
      bestId = a.actorId;
    }

    if (bestId) {
      onClickCaptureTarget(bestId);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handleCanvasPointerDown}
      style={{ touchAction: "none" }}
      className="h-full w-full cursor-crosshair select-none rounded-2xl border-2 border-oat-300 shadow-cozy"
    />
  );
}
