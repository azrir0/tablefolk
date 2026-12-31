import { DEFAULT_PERSONAL_ROOM_CONFIG, type PersonalRoomConfig, type CosmeticCatalogItem } from "@tablefolk/shared";
import {
  getRoomThemePalette, paintArcadeShelfProp, paintCatTreeProp, paintEspressoBarProProp,
  paintFairyLights, paintFloorTexture, paintLightingOverlay, paintMonsteraDeluxeProp, paintThemedRug, paintVinylPlayerProp,
} from "./roomThemes.js";
import {
  drawRoundedRect as rect, drawCircle as disc, drawEllipse as oval, drawLine as line,
  toRgba,
} from "./smoothCanvas.js";

type Brush = CanvasRenderingContext2D;
const props: Record<string, (ctx: Brush) => void> = {
  "monstera-corner": paintMonsteraDeluxeProp,
  "arcade-shelf": paintArcadeShelfProp,
  "vinyl-player": paintVinylPlayerProp,
  "cat-tree": paintCatTreeProp,
  "espresso-bar-pro": paintEspressoBarProProp,
};

function prop(ctx: Brush, id: string, x: number, y: number, scale: number) {
  const espresso = id === "espresso-bar-pro";
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(espresso ? -48 : -36, espresso ? -28 : -36);
  props[id]?.(ctx);
  ctx.restore();
}

function windowPane(ctx: Brush, x: number, theme: string) {
  const p = getRoomThemePalette(theme);
  const trim = toRgba(p.windowFrameNum);
  ctx.save();
  ctx.translate(x, 17);
  rect(ctx, -38, 0, 76, 82, 32, trim, toRgba(p.timberBorderNum), 2);
  rect(ctx, -38, 36, 76, 46, 1, trim);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-32, 6, 64, 70, [28, 28, 0, 0]);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, 0, 0, 74);
  sky.addColorStop(0, p.skyTop);
  sky.addColorStop(1, p.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(-32, 0, 64, 80);
  if (p.isNightWindow) {
    for (let i = 0; i < 13; i++) disc(ctx, (i * 17) % 60 - 30, 10 + (i * 19) % 48, 1, "#fff7c3");
    disc(ctx, 12, 23, 8, "#ffe9ab");
    disc(ctx, 15, 20, 7, p.skyTop);
  } else if (p.isRainyWindow) {
    for (let i = 0; i < 30; i++) {
      const dx = (i * 23) % 68 - 34, dy = 6 + (i * 31) % 68;
      line(ctx, dx, dy, dx - 3, dy + 7, "#e5f7ff9c", 1.3);
    }
  } else {
    disc(ctx, 15, 28, 11, "#fff7c6");
    oval(ctx, -16, 31, 27, 9, "#ffffffba");
  }
  const leaves = p.isSakuraWindow ? ["#d68ca4", "#ffbed2"] :
    p.isNightWindow || p.isRainyWindow ? ["#334560", "#435b70"] : ["#6e9966", "#a0c878"];
  for (let i = 0; i < 8; i++) {
    disc(ctx, i * 11 - 36, 69 - ((i * 17) % (p.isGreenhouseWindow ? 36 : 18)), 14, leaves[i % 2]);
  }
  ctx.restore();
  line(ctx, 0, 5, 0, 77, trim, 4);
  line(ctx, -32, 39, 32, 39, trim, 4);
  rect(ctx, -44, 78, 88, 8, 3, toRgba(p.windowSillNum), toRgba(p.timberBorderNum), 2);
  ctx.restore();
}

function table(ctx: Brush) {
  const ink = "#603923";
  for (const x of [122, 238]) {
    rect(ctx, x - 16, 162, 32, 39, 11, "#40211238");
    rect(ctx, x - 16, 156, 32, 39, 11, "#9f6242", ink, 2);
    rect(ctx, x - 12, 160, 24, 31, 8, "#77987b", "#ffdda8", 1.6);
  }
  oval(ctx, 180, 189, 94, 68, "#45231038");
  oval(ctx, 180, 182, 94, 70, "#a5613f", ink, 2.5);
  oval(ctx, 180, 174, 94, 70, "#edb878", ink, 2.5);
  oval(ctx, 180, 174, 82, 59, "#f8cf92", "#bd7843", 1.6);
  for (const x of [160, 199]) {
    const y = x === 160 ? 165 : 183;
    disc(ctx, x, y + 1, 10, "#ffffec", "#9a6132", 1.4);
    disc(ctx, x, y, 6, "#693e27", "#dfbe8b", 1);
    disc(ctx, x - 2, y - 2, 1.6, "#d49b61");
  }
  ctx.save();
  ctx.translate(179, 175);
  ctx.rotate(-.23);
  rect(ctx, -8, -12, 15, 21, 2, "#fffdf5", ink, 1);
  rect(ctx, -5, -9, 9, 15, 1, "#af4936");
  disc(ctx, -.5, -1, 2.6, "#ffe399");
  ctx.restore();
}

/** A 360 × 240 vignette. Use the same texture painters as the live room, without booting Phaser. */
export function paintRoomPreview(ctx: Brush, config: PersonalRoomConfig, name: string) {
  const p = getRoomThemePalette(config.theme);
  const accents = [config.decor, ...(config.decorExtras ?? [])];
  ctx.save();
  ctx.lineCap = "round";
  ctx.fillStyle = toRgba(p.wallUpperNum);
  ctx.fillRect(0, 0, 360, 120);
  ctx.fillStyle = toRgba(p.wainscotNum);
  ctx.fillRect(0, 72, 360, 48);
  for (let x = 0; x < 360; x += 13) line(ctx, x, 72, x, 119, toRgba(p.wainscotSlatNum, .4), 1.5);
  rect(ctx, -2, 70, 364, 6, 0, toRgba(p.chairRailNum), toRgba(p.chairRailLineNum), 1.5);
  rect(ctx, -2, 111, 364, 9, 0, toRgba(p.baseboardNum));
  windowPane(ctx, 57, p.id);
  windowPane(ctx, 303, p.id);
  rect(ctx, 110, 34, 140, 55, 7, p.bannerFrame, toRgba(p.timberBorderNum));
  rect(ctx, 115, 39, 130, 45, 5, p.bannerBg);
  ctx.fillStyle = p.bannerText;
  ctx.textAlign = "center";
  ctx.font = "bold 15px Georgia, serif";
  const title = Array.from(name.trim() || "TableFolk");
  if (ctx.measureText(title.join("")).width > 116) ctx.font = "bold 12px Georgia, serif";
  while (title.length > 1 && ctx.measureText(title.join("")).width > 116) title.splice(-2, 2, "…");
  ctx.fillText(title.join(""), 180, 65);
  line(ctx, 155, 74, 205, 74, p.bannerFrame, 1.5);
  ctx.save();
  ctx.translate(0, 120);
  paintFloorTexture(ctx, config.floor, 360, 120, 40);
  ctx.restore();
  const shade = ctx.createLinearGradient(0, 120, 0, 144);
  shade.addColorStop(0, "#40220f42");
  shade.addColorStop(1, "#40220f00");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 120, 360, 24);
  ctx.save();
  ctx.translate(79, 131);
  paintThemedRug(ctx, config.rug, "rug_grand", 202, 99);
  ctx.restore();
  table(ctx);
  if (accents.includes("fairy-lights")) paintFairyLights(ctx, 0, 0, 360, 3);
  if (accents.includes("monstera-corner")) prop(ctx, "monstera-corner", 40, 119, 1.4);
  if (accents.includes("cat-tree")) prop(ctx, "cat-tree", 317, 125, 1.55);
  if (accents.includes("vinyl-player")) prop(ctx, "vinyl-player", 39, 193, 1.43);
  if (accents.includes("arcade-shelf")) prop(ctx, "arcade-shelf", 320, 197, 1.38);
  if (accents.includes("espresso-bar-pro")) {
    rect(ctx, 128, 113, 104, 19, 5, "#96603b", "#51311f");
    prop(ctx, "espresso-bar-pro", 180, 105, 1.18);
  }
  if (config.lighting === "lantern-glow") {
    // Crop two lanterns from the actual beam to frame the miniature sign.
    ctx.translate(-142, -14);
    paintLightingOverlay(ctx, config.lighting, 502, 254, 26.5);
  } else {
    paintLightingOverlay(ctx, config.lighting, 360, 240, 14);
  }
  ctx.restore();
}

/** Large material samples and isolated prop portraits for the small picker buttons. */
export function paintRoomSample(ctx: Brush, item: CosmeticCatalogItem) {
  const { category, id } = item;
  if (category === "room_floor") paintFloorTexture(ctx, id, 360, 240, 60);
  else if (category === "room_rug") {
    ctx.translate(27, 19);
    ctx.scale(1.7, 1.7);
    paintThemedRug(ctx, id, "rug_grand", 180, 118);
  } else if (category === "room_decor" && props[id]) {
    prop(ctx, id, 180, 120, id === "monstera-corner" ? 3.1 : 3.45);
  } else {
    paintRoomPreview(ctx, { ...DEFAULT_PERSONAL_ROOM_CONFIG, [category.slice(5)]: id }, "TableFolk");
  }
}
