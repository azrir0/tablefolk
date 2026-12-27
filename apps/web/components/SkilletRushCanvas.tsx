"use client";

import React, { useEffect, useRef } from "react";
import {
  SKILLET_INGREDIENTS,
  SKILLET_ROLE_META,
  getChefTargetTileCoord,
  type HeldItem,
  type KitchenTile,
  type SkilletChef,
  type SkilletPublicState,
} from "@tablefolk/game-skillet-rush";

interface SkilletRushCanvasProps {
  state: SkilletPublicState;
  myUserId: string;
  showBothKitchens?: boolean;
  targetTile: { x: number; y: number } | null;
  onPingTile?: (x: number, y: number) => void;
  speakingUserIds?: ReadonlySet<string>;
}

const CHEF_HEX: Record<SkilletChef["color"], { body: string; rim: string }> = {
  terracotta: { body: "#D9594C", rim: "#8E2F26" },
  ocean: { body: "#3A7CC4", rim: "#1F4F84" },
  sage: { body: "#458F62", rim: "#26593A" },
  honey: { body: "#E39D24", rim: "#96600C" },
};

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
    ctx.fillText(item.state === "burned" ? "💨" : meta.emoji, cx, cy + 1);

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
      ctx.fillText("💀", cx, cy);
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
        ctx.fillText(SKILLET_INGREDIENTS[ing.ingredientId].emoji, ix, iy);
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
      ctx.fillText(labelEmoji, cx, cy + 1);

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
      ctx.fillText("🔔", px + ts / 2, py + ts * 0.68);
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
      ctx.fillText("🗑️", px + ts / 2, py + ts / 2);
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
      ctx.fillText(meta.emoji, px + ts / 2, py + ts * 0.44);
      ctx.fillStyle = "#3B2B26";
      ctx.font = `800 ${Math.max(8, Math.round(ts * 0.17))}px sans-serif`;
      ctx.fillText(meta.shortName, px + ts / 2, py + ts * 0.8);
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
    ctx.fillText("🔥", px + ts / 2, py + ts / 2);
    if ((tile.fireProgress ?? 0) > 0) {
      drawProgressBar(ctx, px + 4, py + 4, ts - 8, 6, tile.fireProgress ?? 0, "#38BDF8");
    }
  }
}

export function SkilletRushCanvas({
  state,
  myUserId,
  showBothKitchens,
  targetTile,
  onPingTile,
  speakingUserIds,
}: SkilletRushCanvasProps) {
  const canPing = !!onPingTile;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const targetRef = useRef(targetTile);
  const speakingRef = useRef(speakingUserIds);
  const layoutRef = useRef<{ ts: number; ox: number; oy: number }>({ ts: 48, ox: 0, oy: 0 });
  const interpPosRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  stateRef.current = state;
  targetRef.current = targetTile;
  speakingRef.current = speakingUserIds;

  useEffect(() => {
    let rafId = 0;
    const narrow = window.matchMedia("(max-width: 540px)");

    const render = (nowMs: number) => {
      const canvas = canvasRef.current;
      const st = stateRef.current;
      if (canvas && st) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

          // Mirrored kitchens share a one-column divider. Keep hit testing in world coordinates.
          const me = st.chefs.find(c => c.userId === myUserId);
          const myTeam = me?.team ?? "coop";
          const focusTeam = narrow.matches && !showBothKitchens && st.config.mode === "versus"
            && myTeam !== "coop" && st.phase !== "FINISHED" && canPing;
          const columns = focusTeam ? (st.width - 1) / 2 : st.width;
          const ts = Math.min(cssW / columns, cssH / st.height);
          const left = focusTeam && myTeam === "blue" ? (st.width - columns) * ts : 0;
          const boardW = ts * columns;
          const right = left + boardW;
          const boardH = ts * st.height;
          const ox = (cssW - boardW) / 2 - left;
          const oy = (cssH - boardH) / 2;
          layoutRef.current = { ts, ox, oy };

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
          if (st.config.mode === "versus" && !focusTeam && boardW >= 200) {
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
          const tgt = targetRef.current;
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

          // 5. Draw Chefs (smoothly interpolated!)
          for (const chef of st.chefs) {
            if (focusTeam && chef.team !== myTeam) continue;
            let pos = interpPosRef.current.get(chef.userId);
            if (!pos || Math.hypot(pos.x - chef.x, pos.y - chef.y) > 2.5) {
              pos = { x: chef.x, y: chef.y };
              interpPosRef.current.set(chef.userId, pos);
            } else {
              pos.x += (chef.x - pos.x) * 0.34;
              pos.y += (chef.y - pos.y) * 0.34;
            }

            const cx = pos.x * ts;
            const cy = pos.y * ts;
            const isMe = chef.userId === myUserId;
            const palette = CHEF_HEX[chef.color];

            // Shadow
            ctx.fillStyle = "rgba(35, 24, 18, 0.24)";
            ctx.beginPath();
            ctx.ellipse(cx, cy + ts * 0.24, ts * 0.3, ts * 0.14, 0, 0, Math.PI * 2);
            ctx.fill();

            // Local player halo
            if (isMe) {
              ctx.strokeStyle = "#F2B749";
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(cx, cy, ts * 0.4, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Live Voice Speaking Soundwave Halo!
            if (speakingRef.current?.has(chef.userId)) {
              const wave = (nowMs % 900) / 900;
              ctx.save();
              ctx.strokeStyle = `rgba(34, 197, 94, ${0.9 - wave * 0.7})`;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(cx, cy, ts * (0.42 + wave * 0.24), 0, Math.PI * 2);
              ctx.stroke();
              ctx.strokeStyle = "#4ADE80";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(cx, cy, ts * 0.43, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // Dash aura
            if (chef.dashRemainingMs > 0) {
              ctx.strokeStyle = "rgba(255,255,255,0.8)";
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(cx, cy, ts * 0.46, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Chef body
            ctx.beginPath();
            ctx.arc(cx, cy, ts * 0.32, 0, Math.PI * 2);
            ctx.fillStyle = palette.body;
            ctx.fill();
            ctx.strokeStyle = palette.rim;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Pleated White Chef Toque Hat!
            ctx.fillStyle = "#FFFFFF";
            ctx.beginPath();
            ctx.arc(cx, cy - ts * 0.11, ts * 0.2, 0, Math.PI * 2);
            ctx.arc(cx - ts * 0.12, cy - ts * 0.08, ts * 0.12, 0, Math.PI * 2);
            ctx.arc(cx + ts * 0.12, cy - ts * 0.08, ts * 0.12, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#CBD5E1";
            ctx.lineWidth = 1;
            ctx.stroke();

            // Facing indicator dot/eyes
            const fx = chef.facingX;
            const fy = chef.facingY;
            ctx.fillStyle = "#292524";
            ctx.beginPath();
            ctx.arc(cx + fx * ts * 0.16 - fy * 3, cy + fy * ts * 0.16 + fx * 3, 2.2, 0, Math.PI * 2);
            ctx.arc(cx + fx * ts * 0.16 + fy * 3, cy + fy * ts * 0.16 - fx * 3, 2.2, 0, Math.PI * 2);
            ctx.fill();

            // Held item in front of hands
            if (chef.held) {
              drawHeldItem(
                ctx,
                chef.held,
                cx + fx * ts * 0.42,
                cy + fy * ts * 0.42,
                ts * 0.72,
                nowMs
              );
            }

            // Name tag (with optional Role badge & live speaking mic indicator)
            const rolePrefix = chef.roleTag ? `${SKILLET_ROLE_META[chef.roleTag].emoji} ` : "";
            const micPrefix = speakingRef.current?.has(chef.userId) ? "🎙️ " : "";
            const shortName = `${micPrefix}${rolePrefix}${chef.displayName.split(" ")[0]!.slice(0, 9)}`;
            ctx.font = `800 ${Math.max(9, Math.round(ts * 0.21))}px sans-serif`;
            const tw = ctx.measureText(shortName).width + 10;
            ctx.fillStyle = speakingRef.current?.has(chef.userId)
              ? "rgba(22,101,52,0.94)"
              : isMe
                ? "rgba(35,45,71,0.9)"
                : "rgba(59,43,38,0.8)";
            const nameX = Math.max(left + tw / 2, Math.min(right - tw / 2, cx));
            const nameY = Math.min(boardH - 15, cy + ts * 0.34);
            drawRoundRect(ctx, nameX - tw / 2, nameY, tw, 15, 7);
            ctx.fill();
            ctx.fillStyle = isMe ? "#FDE68A" : "#FAF4EA";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(shortName, nameX, nameY + 7.5);

            // Floating shout bubble!
            if (chef.shoutText) {
              ctx.font = `800 ${Math.max(10, Math.round(ts * 0.22))}px sans-serif`;
              const sw = ctx.measureText(chef.shoutText).width + 14;
              ctx.fillStyle = "#FEF3C7";
              const shoutX = Math.max(left + sw / 2, Math.min(right - sw / 2, cx));
              const shoutY = Math.max(1, cy - ts * 0.45 - 20);
              drawRoundRect(ctx, shoutX - sw / 2, shoutY, sw, 20, 10);
              ctx.fill();
              ctx.strokeStyle = "#D97706";
              ctx.lineWidth = 1.5;
              ctx.stroke();
              ctx.fillStyle = "#3B2B26";
              ctx.fillText(chef.shoutText, shoutX, shoutY + 10);
            }
          }

          // 6. Contextual Team Tile Ping Beacons (Click/Tap any tile to coordinate!)
          for (const ping of st.pings ?? []) {
            if (st.config.mode === "versus" && ping.team !== myTeam) continue;
            const px = ping.x * ts + ts / 2;
            const py = ping.y * ts + ts / 2;
            const cycle = (nowMs % 900) / 900;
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

            // Floating contextual label tag
            const tag = `${ping.emoji} ${ping.label}`;
            ctx.font = `900 ${Math.max(9, Math.round(ts * 0.2))}px sans-serif`;
            const pw = ctx.measureText(tag).width + 12;
            const ph = 18;
            const tagY = ping.y === 0 ? ts + 2 : Math.max(2, ping.y * ts - 19);
            const tagX = Math.max(left + 4, Math.min(right - pw - 4, px - pw / 2));
            ctx.fillStyle = ping.urgent ? "#DC2626" : "#231915";
            drawRoundRect(ctx, tagX, tagY, pw, ph, 9);
            ctx.fill();
            ctx.strokeStyle = ping.urgent ? "#FEF08A" : color;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = "#FFFDF7";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(tag, tagX + pw / 2, tagY + ph / 2);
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
              const bw = ctx.measureText(badge.text).width + 8;
              ctx.fillStyle = badge.bg;
              const labelX = Math.max(left + bw / 2, Math.min(right - bw / 2, bx));
              drawRoundRect(ctx, labelX - bw / 2, by - 7, bw, 14, 5);
              ctx.fill();
              ctx.fillStyle = "#FFFFFF";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(badge.text, labelX, by);
            }
          }

          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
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
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-oat-300 bg-[#3B2B26] p-1 shadow-cozy"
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
