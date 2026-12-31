import { COZY_CAFE_MAP } from "@tablefolk/shared";
import {
  drawCircle,
  drawEllipse,
  drawLine,
  drawRoundedRect,
  drawSoftGlow,
  toRgba,
} from "./smoothCanvas.js";

export interface RoomThemePalette {
  id: string;
  lawnHex: string;
  lawnNum: number;
  lawnPatchNum: number;
  wallUpperNum: number;
  wainscotNum: number;
  wainscotSlatNum: number;
  chairRailNum: number;
  chairRailLineNum: number;
  baseboardNum: number;
  timberWallNum: number;
  timberBorderNum: number;
  timberTrimNum: number;
  skyTop: string;
  skyBottom: string;
  windowSun: string;
  windowFrameNum: number;
  windowSillNum: number;
  isNightWindow?: boolean;
  isRainyWindow?: boolean;
  isSakuraWindow?: boolean;
  isGreenhouseWindow?: boolean;
  bannerBg: string;
  bannerFrame: string;
  bannerText: string;
  bannerSubtext: string;
}

export const ROOM_THEME_PALETTES: Record<string, RoomThemePalette> = {
  "sunlit-oak": {
    id: "sunlit-oak",
    lawnHex: "#A9C38F",
    lawnNum: 0xa9c38f,
    lawnPatchNum: 0xb6cf9c,
    wallUpperNum: 0xfbf2e4,
    wainscotNum: 0x698e74,
    wainscotSlatNum: 0x345641,
    chairRailNum: 0xd9be9b,
    chairRailLineNum: 0x9b7a5e,
    baseboardNum: 0x8e6b53,
    timberWallNum: 0x674430,
    timberBorderNum: 0x5c3e2b,
    timberTrimNum: 0x966040,
    skyTop: "#CBE8F7",
    skyBottom: "#EAF6FA",
    windowSun: "#fff4bcad",
    windowFrameNum: 0x9a7354,
    windowSillNum: 0xb88b65,
    bannerBg: "#313E38",
    bannerFrame: "#9A6D4B",
    bannerText: "#F5DFB0",
    bannerSubtext: "#B5E2C1",
  },
  "rainy-loft": {
    id: "rainy-loft",
    lawnHex: "#64766C",
    lawnNum: 0x64766c,
    lawnPatchNum: 0x71857a,
    wallUpperNum: 0x3e4b5b,
    wainscotNum: 0x7e5347,
    wainscotSlatNum: 0x4b2f27,
    chairRailNum: 0x8b6a52,
    chairRailLineNum: 0x4a3629,
    baseboardNum: 0x543c2e,
    timberWallNum: 0x2f3742,
    timberBorderNum: 0x222831,
    timberTrimNum: 0x594538,
    skyTop: "#526680",
    skyBottom: "#7E93AB",
    windowSun: "#d5e4f555",
    windowFrameNum: 0x4c3f3a,
    windowSillNum: 0x6d5649,
    isRainyWindow: true,
    bannerBg: "#283240",
    bannerFrame: "#8A624A",
    bannerText: "#F6DFB7",
    bannerSubtext: "#A9C5DE",
  },
  "sakura-teahouse": {
    id: "sakura-teahouse",
    lawnHex: "#B3CC9B",
    lawnNum: 0xb3cc9b,
    lawnPatchNum: 0xc2d8aa,
    wallUpperNum: 0xfcecf0,
    wainscotNum: 0xb86e7e,
    wainscotSlatNum: 0x7a4250,
    chairRailNum: 0xe6c1b8,
    chairRailLineNum: 0x9c6571,
    baseboardNum: 0x8b525f,
    timberWallNum: 0x733f4a,
    timberBorderNum: 0x562c35,
    timberTrimNum: 0xa6626f,
    skyTop: "#F8D6E6",
    skyBottom: "#FFF3F7",
    windowSun: "#ffe3edaa",
    windowFrameNum: 0x9c5e69,
    windowSillNum: 0xc2858f,
    isSakuraWindow: true,
    bannerBg: "#4B2C38",
    bannerFrame: "#C98594",
    bannerText: "#FFE8EF",
    bannerSubtext: "#F7C4D4",
  },
  "botanical-greenhouse": {
    id: "botanical-greenhouse",
    lawnHex: "#8DB880",
    lawnNum: 0x8db880,
    lawnPatchNum: 0xa0c993,
    wallUpperNum: 0xe5f0e3,
    wainscotNum: 0x4d7c5b,
    wainscotSlatNum: 0x2c4e36,
    chairRailNum: 0xc2d4a8,
    chairRailLineNum: 0x628568,
    baseboardNum: 0x496d51,
    timberWallNum: 0x3b5941,
    timberBorderNum: 0x28402d,
    timberTrimNum: 0x688f6c,
    skyTop: "#C6EBDD",
    skyBottom: "#EFFAF2",
    windowSun: "#f4ffcca8",
    windowFrameNum: 0x54785b,
    windowSillNum: 0x7c9e7e,
    isGreenhouseWindow: true,
    bannerBg: "#274432",
    bannerFrame: "#7BA67E",
    bannerText: "#EBF9E8",
    bannerSubtext: "#BBE2B8",
  },
  "midnight-jazz": {
    id: "midnight-jazz",
    lawnHex: "#394842",
    lawnNum: 0x394842,
    lawnPatchNum: 0x455850,
    wallUpperNum: 0x222742,
    wainscotNum: 0x3c3059,
    wainscotSlatNum: 0x211936,
    chairRailNum: 0xd4a34a,
    chairRailLineNum: 0x8a6522,
    baseboardNum: 0x523e6b,
    timberWallNum: 0x171b2e,
    timberBorderNum: 0x0f1220,
    timberTrimNum: 0x9c7532,
    skyTop: "#131936",
    skyBottom: "#283363",
    windowSun: "#f6d98a40",
    windowFrameNum: 0x9c7838,
    windowSillNum: 0xb89046,
    isNightWindow: true,
    bannerBg: "#1A1E36",
    bannerFrame: "#D4A34A",
    bannerText: "#FFE8AE",
    bannerSubtext: "#C8B8F2",
  },
};

export function getRoomThemePalette(themeId: string | undefined): RoomThemePalette {
  return (themeId && ROOM_THEME_PALETTES[themeId]) || ROOM_THEME_PALETTES["sunlit-oak"]!;
}

/** Paint custom floor style onto a Canvas2D context covering the interior floor (w x h). */
export function paintFloorTexture(
  ctx: CanvasRenderingContext2D,
  floorId: string,
  w: number,
  h: number,
  T: number
): void {
  if (floorId === "terrazzo-cream") {
    ctx.fillStyle = "#EFE5D5";
    ctx.fillRect(0, 0, w, h);

    // Subtle stone slab grid
    const tile = T;
    ctx.strokeStyle = "rgba(148, 128, 108, 0.22)";
    ctx.lineWidth = 1;
    for (let x = tile; x < w; x += tile) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = tile; y < h; y += tile) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Deterministic pastel terracotta / sage / amber / slate terrazzo flecks
    const flecks = ["#C87D62", "#7E9E85", "#D6AF72", "#9A8F84", "#DFB39E"];
    for (let gy = 8; gy < h - 4; gy += 18) {
      for (let gx = 8; gx < w - 4; gx += 22) {
        const seed = (gx * 37 + gy * 73) >>> 0;
        const ox = (seed % 13) - 6;
        const oy = ((seed >> 4) % 11) - 5;
        const r = 1.6 + ((seed >> 8) % 3) * 0.7;
        ctx.fillStyle = flecks[seed % flecks.length]!;
        ctx.globalAlpha = 0.42;
        ctx.beginPath();
        ctx.ellipse(gx + ox, gy + oy, r * 1.25, r * 0.85, (seed % 6) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (floorId === "herringbone-walnut") {
    ctx.fillStyle = "#764E35";
    ctx.fillRect(0, 0, w, h);

    const stepX = 36;
    const stepY = 18;
    const shades = ["#875B3F", "#724930", "#916447", "#6A422B", "#7E5338"];
    let row = 0;
    for (let y = -stepY; y < h + stepY; y += stepY) {
      let col = 0;
      for (let x = -stepX; x < w + stepX; x += stepX) {
        const flip = col % 2 === 0;
        const shade = shades[(col * 3 + row * 2 + (row >> 1)) % shades.length]!;
        ctx.fillStyle = shade;
        ctx.beginPath();
        if (flip) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + stepX, y + stepY);
          ctx.lineTo(x + stepX, y + stepY * 2);
          ctx.lineTo(x, y + stepY);
        } else {
          ctx.moveTo(x, y + stepY);
          ctx.lineTo(x + stepX, y);
          ctx.lineTo(x + stepX, y + stepY);
          ctx.lineTo(x, y + stepY * 2);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(44, 24, 14, 0.28)";
        ctx.lineWidth = 0.9;
        ctx.stroke();
        col++;
      }
      row++;
    }
    return;
  }

  if (floorId === "slate-bistro") {
    const cell = T * 0.75; // 36px Parisian flagstones
    let r = 0;
    for (let y = 0; y < h; y += cell) {
      let c = 0;
      for (let x = 0; x < w; x += cell) {
        const dark = (r + c) % 2 === 0;
        ctx.fillStyle = dark ? "#535C68" : "#DFD8CA";
        ctx.fillRect(x, y, cell, cell);
        ctx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(57,64,74,0.16)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
        c++;
      }
      r++;
    }
    return;
  }

  // Default: warm-oak honey wooden planks
  const plankH = T / 2;
  const plankColors = ["#E5BD8E", "#EECB9F", "#EAC396", "#E9C095", "#F1CCA0", "#E5BD90", "#F2CFA6"];
  let rowIdx = 0;
  for (let y = 0; y < h; y += plankH) {
    ctx.fillStyle = plankColors[rowIdx % plankColors.length]!;
    ctx.fillRect(0, y, w, plankH);

    drawLine(ctx, 0, y, w, y, "rgba(148, 88, 48, 0.26)", 1);
    const offset = (rowIdx % 3) * 76 + 34;
    for (let px = offset; px < w - 24; px += 196) {
      drawLine(ctx, px, y, px, y + plankH, "rgba(148, 88, 48, 0.24)", 1);
    }
    for (let px = 16 + ((rowIdx * 71) % 90); px < w - 100; px += 136) {
      const mid = y + 6 + ((px * 17 + rowIdx) % 11);
      drawLine(ctx, px, mid, px + 54, mid, "rgba(135, 80, 41, 0.09)", 1);
      drawLine(ctx, px + 25, mid + 2, px + 50 + (rowIdx % 5) * 10, mid + 2, "rgba(255, 239, 211, 0.21)", 1);
    }
    rowIdx++;
  }
}

/** Paint a themed rug onto Canvas2D (already translated by padX, padY). */
export function paintThemedRug(
  ctx: CanvasRenderingContext2D,
  rugStyle: string,
  decId: string,
  w: number,
  h: number
): void {
  const isTatami = decId === "rug_tatami" && rugStyle === "classic-cream";

  if (rugStyle === "sage-woven") {
    const base = decId === "rug_entrance" ? "#6F9376" : "#84A88B";
    for (let fy = 18; fy < h - 16; fy += 9) {
      drawLine(ctx, -6, fy, 1, fy, "rgba(235, 245, 234, 0.85)", 2);
      drawLine(ctx, w - 1, fy, w + 6, fy, "rgba(235, 245, 234, 0.85)", 2);
    }
    drawRoundedRect(ctx, 0, 0, w, h, 16, base, "rgba(220, 236, 220, 0.72)", 2);
    drawRoundedRect(ctx, 10, 10, w - 20, h - 20, 10, null, "#4E7358", 2.2);
    // Woven geometric diamond chevrons
    for (const y of [20, h - 20]) {
      for (let x = 28; x < w - 24; x += 18) {
        drawLine(ctx, x - 4, y, x, y - 4, "#DCE8DC", 1.7);
        drawLine(ctx, x, y - 4, x + 4, y, "#DCE8DC", 1.7);
        drawLine(ctx, x - 4, y, x, y + 4, "#DCE8DC", 1.2);
        drawLine(ctx, x, y + 4, x + 4, y, "#DCE8DC", 1.2);
      }
    }
    return;
  }

  if (rugStyle === "crimson-persian") {
    const base = decId === "rug_entrance" ? "#912F39" : "#A63A43";
    for (let fy = 18; fy < h - 16; fy += 9) {
      drawLine(ctx, -6, fy, 1, fy, "rgba(246, 222, 168, 0.88)", 2);
      drawLine(ctx, w - 1, fy, w + 6, fy, "rgba(246, 222, 168, 0.88)", 2);
    }
    drawRoundedRect(ctx, 0, 0, w, h, 16, base, "#6B222A", 2.4);
    drawRoundedRect(ctx, 9, 9, w - 18, h - 18, 11, null, "#E5B454", 2);
    drawRoundedRect(ctx, 16, 16, w - 32, h - 32, 8, null, "rgba(248, 228, 178, 0.52)", 1.1);
    // Ornate center medallion
    drawEllipse(ctx, w / 2, h / 2, Math.min(w * 0.36, 92), Math.min(h * 0.38, 56), "#7D2730", "#E5B454", 1.6);
    drawEllipse(ctx, w / 2, h / 2, Math.min(w * 0.18, 42), Math.min(h * 0.2, 26), "#E5B454", "#6B222A", 1.1);
    return;
  }

  if (rugStyle === "starry-indigo") {
    const base = decId === "rug_entrance" ? "#253054" : "#2E3A63";
    for (let fy = 18; fy < h - 16; fy += 9) {
      drawLine(ctx, -6, fy, 1, fy, "rgba(242, 207, 114, 0.82)", 2);
      drawLine(ctx, w - 1, fy, w + 6, fy, "rgba(242, 207, 114, 0.82)", 2);
    }
    drawRoundedRect(ctx, 0, 0, w, h, 16, base, "#506196", 2.2);
    drawRoundedRect(ctx, 10, 10, w - 20, h - 20, 11, null, "rgba(242, 207, 114, 0.72)", 1.6);
    // Constellation dots & soft connecting lines
    const pts = [
      [w * 0.2, h * 0.25],
      [w * 0.34, h * 0.34],
      [w * 0.5, h * 0.24],
      [w * 0.68, h * 0.35],
      [w * 0.8, h * 0.25],
      [w * 0.24, h * 0.74],
      [w * 0.5, h * 0.78],
      [w * 0.76, h * 0.72],
    ] as const;
    for (let i = 0; i < 4; i++) {
      drawLine(ctx, pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], "rgba(242,207,114,0.28)", 1);
    }
    for (const [sx, sy] of pts) {
      drawCircle(ctx, sx, sy, 2.3, "#F2CF72");
    }
    return;
  }

  // Default: classic-cream (preserves iconic Sunlit Oak Café multi-rug palette)
  const col =
    decId === "rug_grand"
      ? 0x577666
      : decId === "rug_social"
        ? 0xb46447
        : decId === "rug_entrance"
          ? 0x965336
          : 0xb9bf87;

  if (!isTatami) {
    for (let fy = 18; fy < h - 16; fy += 9) {
      drawLine(ctx, -6, fy, 1, fy, "rgba(252, 245, 232, 0.85)", 2);
      drawLine(ctx, w - 1, fy, w + 6, fy, "rgba(252, 245, 232, 0.85)", 2);
    }
  }

  drawRoundedRect(
    ctx,
    0,
    0,
    w,
    h,
    isTatami ? 12 : 18,
    toRgba(col, isTatami ? 0.94 : 0.97),
    isTatami ? toRgba(0x7c9973, 0.75) : toRgba(0xffffff, 0.45),
    isTatami ? 3 : 1.5
  );

  if (isTatami) {
    for (let x = 9; x < w - 7; x += 4) drawLine(ctx, x, 9, x, h - 9, "#6d77351f", 1);
    drawLine(ctx, w / 2, 4, w / 2, h - 4, "rgba(124,153,115,0.4)", 1.5);
    drawLine(ctx, 4, h / 2, w - 4, h / 2, "rgba(124,153,115,0.4)", 1.5);
  } else {
    for (const y of [16, h - 16]) {
      for (let x = 25; x < w - 21; x += 15) {
        drawLine(ctx, x - 3, y, x, y - 3, "#f7dc9e", 1.6);
        drawLine(ctx, x, y - 3, x + 3, y, "#f7dc9e", 1.6);
      }
    }
    drawRoundedRect(ctx, 9, 9, w - 18, h - 18, 12, null, toRgba(0xffffff, 0.6), 1.8);
    ctx.save();
    ctx.setLineDash([5, 5]);
    drawRoundedRect(ctx, 15, 15, w - 30, h - 30, 9, null, "rgba(120, 88, 66, 0.16)", 1.1);
    ctx.restore();
  }
}

/** Paint lighting atmospheric overlay texture across the full café map (W x H). */
export function paintLightingOverlay(
  ctx: CanvasRenderingContext2D,
  lightingId: string,
  W: number,
  H: number,
  T: number
): void {
  if (lightingId === "golden-hour") {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "rgba(255, 198, 102, 0.18)");
    grad.addColorStop(0.55, "rgba(246, 166, 80, 0.10)");
    grad.addColorStop(1, "rgba(196, 102, 54, 0.16)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Rich apricot sunset shafts from the 4 windows
    for (const wx of [2.6 * T, 9.2 * T, 17.0 * T, 23.4 * T]) {
      drawSoftGlow(ctx, wx + 1.2 * T, 3.2 * T, 160, "rgba(255, 214, 128, 0.24)", "rgba(255, 214, 128, 0)");
    }
    return;
  }

  if (lightingId === "rainy-lamp") {
    ctx.fillStyle = "rgba(30, 42, 74, 0.23)";
    ctx.fillRect(0, 0, W, H);

    // Warm cozy table-lamp & lounge light pools punched gently over the dusk haze
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const tbl of COZY_CAFE_MAP.tables) {
      drawSoftGlow(ctx, tbl.x, tbl.y, Math.max(92, tbl.tileW * T * 0.52), "rgba(255, 200, 112, 0.24)", "rgba(255, 200, 112, 0)");
    }
    drawSoftGlow(ctx, 5 * T, 4 * T, 130, "rgba(255, 206, 124, 0.24)", "rgba(255, 206, 124, 0)");
    drawSoftGlow(ctx, 3.8 * T, 13.5 * T, 115, "rgba(255, 200, 118, 0.24)", "rgba(255, 200, 118, 0)");
    ctx.restore();
    return;
  }

  if (lightingId === "lantern-glow") {
    ctx.fillStyle = "rgba(132, 58, 36, 0.14)";
    ctx.fillRect(0, 0, W, H);

    // Glowing paper festival lanterns hanging neatly along upper beam (non-blocking)
    const lanternXs = [4.2 * T, 8.2 * T, 12.2 * T, 16.2 * T, 20.2 * T, 24.2 * T];
    for (let i = 0; i < lanternXs.length; i++) {
      const lx = lanternXs[i]!;
      const ly = 40 + (i % 2) * 8;
      drawSoftGlow(ctx, lx, ly, 78, "rgba(255, 198, 108, 0.34)", "rgba(255, 198, 108, 0)");
      drawLine(ctx, lx, 6, lx, ly - 10, "rgba(86, 52, 34, 0.7)", 1.4);
      drawRoundedRect(ctx, lx - 9, ly - 10, 18, 22, 8, "#F5A05B", "#7A3D20", 1.5);
      drawEllipse(ctx, lx, ly + 1, 12, 16, "#FFE59E", null, 0);
      drawRoundedRect(ctx, lx - 5, ly - 12, 10, 3.5, 1.5, "#633822");
      drawRoundedRect(ctx, lx - 5, ly + 11, 10, 3.5, 1.5, "#633822");
      drawLine(ctx, lx, ly + 14.5, lx, ly + 21, "#D65A4F", 1.6);
    }
  }
}

/** Draw the cord and its bulbs on the same quadratic curve at both display scales. */
export function paintFairyLights(
  ctx: CanvasRenderingContext2D, x: number, y: number, width: number, spans: number
) {
  const span = width / spans;
  ctx.save();
  for (let i = 0; i < spans; i++) {
    const start = x + i * span;
    ctx.beginPath();
    ctx.moveTo(start, y);
    ctx.quadraticCurveTo(start + span / 2, y + 36, start + span, y);
    ctx.strokeStyle = "#493528ba";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (const t of [.1, .3, .5, .7, .9]) {
      const bx = start + span * t, by = y + 72 * t * (1 - t) + 3;
      drawSoftGlow(ctx, bx, by, 18, "#ffde77ba", "#ffdf7200");
      drawCircle(ctx, bx, by, 3.3, "#fff6bf", "#ba7429", .9);
      drawCircle(ctx, bx - 1, by - 1, 1.2, "#fffdf8");
    }
  }
  ctx.restore();
}

/** Decorative non-blocking Personal Room corner props (drawn onto existing solid tiles/walls!). */
export function paintVinylPlayerProp(ctx: CanvasRenderingContext2D): void {
  ctx.translate(36, 36);
  // Soft shadow
  drawRoundedRect(ctx, -20, -14, 42, 34, 7, "rgba(44, 28, 18, 0.2)");
  // Mid-century walnut console cabinet
  drawRoundedRect(ctx, -22, -17, 44, 34, 7, "#855537", "#4A2D1C", 2);
  drawRoundedRect(ctx, -18, -13, 36, 26, 4, "#9B6846", "rgba(74,45,28,0.45)", 1.1);
  // Spinning vinyl LP platter
  drawCircle(ctx, -4, 0, 11.5, "#24222A", "#151318", 1.5);
  drawCircle(ctx, -4, 0, 8.2, null, "rgba(255,255,255,0.12)", 0.9);
  drawCircle(ctx, -4, 0, 4.2, "#E3A752", "#4A2D1C", 0.9);
  drawCircle(ctx, -4, 0, 1.2, "#FFF6DE");
  drawLine(ctx, -12, -2, -7, -8, "rgba(255,255,255,.24)", 1);
  drawLine(ctx, -10, -1, -6, -6, "rgba(255,255,255,.15)", 1);
  drawRoundedRect(ctx, -17, 13, 34, 2.8, 1, "#60351e");
  // Brass tonearm + warm amber power LED
  drawCircle(ctx, 12, -8, 2.5, "#D9A955", "#593E1B", 1);
  drawLine(ctx, 12, -8, 4, 4, "#E8C37A", 1.8);
  drawSoftGlow(ctx, 13, 8, 8, "rgba(255, 214, 120, 0.65)", "rgba(255, 214, 120, 0)");
  drawCircle(ctx, 13, 8, 2, "#FFE38E");
}

export function paintCatTreeProp(ctx: CanvasRenderingContext2D): void {
  ctx.translate(36, 40);
  drawEllipse(ctx, 1, 16, 44, 16, "rgba(44, 28, 18, 0.18)");
  // Plush base platform
  drawRoundedRect(ctx, -20, 4, 40, 16, 7, "#D9BC9B", "#6B4E37", 1.8);
  // Sisal scratching post
  drawRoundedRect(ctx, -6, -14, 12, 22, 4, "#C59F72", "#6B4E37", 1.5);
  drawLine(ctx, -5, -8, 5, -8, "#96724A", 1.1);
  drawLine(ctx, -5, -3, 5, -3, "#96724A", 1.1);
  drawLine(ctx, -5, 2, 5, 2, "#96724A", 1.1);
  // Upper cozy perch bed
  drawEllipse(ctx, 0, -14, 34, 20, "#F5E9DA", "#6B4E37", 1.8);
  drawEllipse(ctx, 0, -14, 26, 14, "#E9D4BC");
  // Snoozing ginger tabby café cat curled on top!
  drawEllipse(ctx, 1, -14, 18, 11, "#E08E4B", "#5C361E", 1.4);
  drawCircle(ctx, -6, -15, 5.2, "#E89B58", "#5C361E", 1.3);
  // Cute cat ears + closed sleepy eyes
  drawLine(ctx, -9, -19, -7, -22, "#5C361E", 1.6);
  drawLine(ctx, -4, -19, -3, -22, "#5C361E", 1.6);
  drawLine(ctx, -8.5, -14.5, -6.5, -14.5, "#5C361E", 1.1);
  drawLine(ctx, -4.5, -14.5, -3, -14.5, "#5C361E", 1.1);
  drawLine(ctx, 1, -19, 3, -17, "#985332", 1.2);
  drawLine(ctx, 5, -18, 6, -16, "#985332", 1.2);
  drawEllipse(ctx, -1, -10, 9, 3, "#ffd39c", "#874522", .8);
  drawCircle(ctx, -5.7, -13.1, .75, "#833b30");
  // Dangling pom-pom toy
  drawLine(ctx, 14, -7, 17, 2, "#8F7055", 1.1);
  drawCircle(ctx, 17, 3, 3.2, "#E88AA8", "#6B3B4A", 1);
}

export function paintArcadeShelfProp(ctx: CanvasRenderingContext2D): void {
  ctx.translate(36, 38);
  drawRoundedRect(ctx, -22, -24, 46, 50, 7, "rgba(44, 28, 18, 0.2)");
  // Illuminated collector's oak showcase
  drawRoundedRect(ctx, -23, -26, 46, 50, 7, "#8F5A38", "#4A2C1B", 2);
  drawRoundedRect(ctx, -18, -21, 36, 40, 4, "#4A3124");
  drawSoftGlow(ctx, 0, -14, 22, "rgba(255, 224, 142, 0.36)", "rgba(255, 224, 142, 0)");
  // Shelf planks
  drawRoundedRect(ctx, -18, -8, 36, 4, 1, "#B87E52", "#4A2C1B", 1);
  drawRoundedRect(ctx, -18, 6, 36, 4, 1, "#B87E52", "#4A2C1B", 1);
  // Top shelf: golden café trophy cup + miniature die
  drawRoundedRect(ctx, -6, -18, 12, 9, 3, "#F2C14E", "#6B4916", 1.2);
  drawRoundedRect(ctx, -4, -9, 8, 2, 1, "#D18D2A");
  drawRoundedRect(ctx, 9, -15, 6, 6, 1.5, "#FFF9EE", "#4A2C1B", 1);
  // Middle & bottom shelves: colorful board game boxes
  const boxCols = ["#5D87B8", "#D96A58", "#6EA37B", "#E5B454", "#956CB0"];
  for (let i = 0; i < 4; i++) {
    drawRoundedRect(ctx, -15 + i * 8, -4, 7, 10, 1.5, boxCols[i % boxCols.length]!, "#3A2319", 0.9);
    drawRoundedRect(ctx, -15 + i * 8, 10, 7, 9, 1.5, boxCols[(i + 2) % boxCols.length]!, "#3A2319", 0.9);
  }
}

export function paintEspressoBarProProp(ctx: CanvasRenderingContext2D): void {
  ctx.translate(48, 28);
  // Artisanal polished-brass dual-boiler espresso station perched on the solid counter
  drawSoftGlow(ctx, 0, 0, 38, "rgba(255, 218, 134, 0.28)", "rgba(255, 218, 134, 0)");
  drawRoundedRect(ctx, -34, -14, 68, 30, 7, "#D4A149", "#5C3C18", 2);
  drawRoundedRect(ctx, -28, -10, 56, 12, 4, "#F0CA7A", "#8A6024", 1.1);
  // Dual copper pressure gauges & porcelain espresso cups
  drawCircle(ctx, -16, -4, 4.2, "#FFFDF7", "#6B4A2B", 1.1);
  drawCircle(ctx, 0, -4, 4.2, "#FFFDF7", "#6B4A2B", 1.1);
  drawCircle(ctx, 16, -4, 4.2, "#F6E2BE", "#6B4A2B", 1.1);
  for (const x of [-16, 0, 16]) {
    drawLine(ctx, x, -4, x + 1.4, -6, "#813b27", 1);
    drawLine(ctx, x - 3, 3, x + 4, 3, "#76432a", 1.8);
  }
  drawLine(ctx, -31, -11, -31, 9, "#ffe9a9", 1.3);
  drawLine(ctx, 30, -11, 30, 9, "#a96726", 1.3);
  // Drip tray & triple portafilters
  drawRoundedRect(ctx, -28, 6, 56, 7, 3, "#4C3327", "#2B1C15", 1.2);
  drawCircle(ctx, -14, 9.5, 2.5, "#E8B95B");
  drawCircle(ctx, 0, 9.5, 2.5, "#E8B95B");
  drawCircle(ctx, 14, 9.5, 2.5, "#E8B95B");
}

export function paintMonsteraDeluxeProp(ctx: CanvasRenderingContext2D): void {
  ctx.translate(36, 40);
  drawEllipse(ctx, 2, 16, 42, 14, "rgba(44, 28, 18, 0.2)");
  // Glazed ceramic fluted pot
  drawRoundedRect(ctx, -14, -2, 28, 19, 6, "#C87352", "#59392B", 1.7);
  drawRoundedRect(ctx, -16, -5, 32, 6, 3, "#E7985E", "#59392B", 1.6);
  // Lush broad monstera leaves
  for (const [ang, sc, col] of [
    [-1.1, 1.05, "#2D6344"],
    [1.15, 1.0, "#356F4B"],
    [-0.45, 1.22, "#4F8A5B"],
    [0.52, 1.16, "#437D51"],
    [0.02, 1.08, "#6EAA72"],
    [-0.85, 0.88, "#8BC28F"],
  ] as const) {
    ctx.save();
    ctx.translate(0, -4);
    ctx.rotate(ang);
    ctx.scale(sc, sc);
    drawEllipse(ctx, 0, -16, 15, 24, col, "#244731", 1.4);
    drawLine(ctx, 0, -3, 0, -25, "rgba(239, 248, 200, 0.52)", 1.2);
    for (const y of [-10, -15]) {
      drawLine(ctx, 0, y, -5, y - 4, "#d9eebf70", 1);
      drawLine(ctx, 0, y, 5, y - 4, "#d9eebf70", 1);
    }
    ctx.restore();
  }
}
