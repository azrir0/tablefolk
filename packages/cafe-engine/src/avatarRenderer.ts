import * as Phaser from "phaser";
import {
  avatarArt,
  type DollPart,
  DEFAULT_AVATAR_CONFIG,
  EMOTE_LIST,
  type EmoteId,
  type AvatarConfig,
  type Direction,
} from "@tablefolk/shared";
import {
  configureSmoothContext,
  createSmoothImage,
  drawArc,
  drawCircle,
  drawEllipse,
  drawLine,
  drawRoundedRect,
  drawSoftGlow,
  drawTriangle,
  ensureSmoothTexture,
  getSceneSmoothScale,
  renderSmoothPillTexture,
  renderSmoothTexture,
  toRgba,
} from "./smoothCanvas.js";

const motion = typeof window === "undefined" ? undefined : window.matchMedia?.("(prefers-reduced-motion: reduce)");
const OUTLINE = 0x3b2b26;
const OUTLINE_CSS = toRgba(OUTLINE, 1);

const SHADOW_TEX_KEY = "cafe-avatar-shadow";
const SHADOW_WORLD_W = 44;
const SHADOW_WORLD_H = 24;

let nextAvatarAtlasId = 1;

interface AtlasFrameDef {
  name: string;
  fx: number;
  fy: number;
  fw: number;
  fh: number;
  cx: number;
  cy: number;
}

// Compact 5-frame sprite atlas (92 × 80 world units) with 4-unit transparent gutters
// so walking/limb animations run as 1 batched GPU draw call with silky Canvas2D AA curves.
const DOLL_ATLAS_W = 92;
const DOLL_ATLAS_H = 80;
const DOLL_FRAMES = {
  doll: { name: "doll", fx: 0, fy: 0, fw: 48, fh: 80, cx: 0, cy: -35 },
  leftFoot: { name: "leftFoot", fx: 52, fy: 0, fw: 16, fh: 14, cx: -6, cy: -1 },
  rightFoot: { name: "rightFoot", fx: 72, fy: 0, fw: 16, fh: 14, cx: 6, cy: -1 },
  leftArm: { name: "leftArm", fx: 52, fy: 18, fw: 16, fh: 22, cx: -12.5, cy: -22.5 },
  rightArm: { name: "rightArm", fx: 72, fy: 18, fw: 16, fh: 22, cx: 12.5, cy: -22.5 },
} as const satisfies Record<string, AtlasFrameDef>;

function ensureAvatarShadowTexture(scene: Phaser.Scene, scale: number): void {
  ensureSmoothTexture(scene, SHADOW_TEX_KEY, SHADOW_WORLD_W, SHADOW_WORLD_H, scale, (ctx) => {
    drawEllipse(ctx, 24, 13, 39, 17, "#45241917");
    drawEllipse(ctx, 23, 12, 32, 13, "#45241926");
    drawEllipse(ctx, 22, 11, 23, 8, "#45241935");
  });
}

const AURA_TEX_W = 68;
const AURA_TEX_H = 38;

function ensureAvatarAuraTexture(scene: Phaser.Scene, auraId: string, scale: number): string | null {
  if (
    auraId !== "steam-swirl" &&
    auraId !== "cozy-stars" &&
    auraId !== "sakura-petals" &&
    auraId !== "golden-sparkle"
  ) {
    return null;
  }
  const key = `cafe-avatar-aura-${auraId}`;
  ensureSmoothTexture(scene, key, AURA_TEX_W, AURA_TEX_H, scale, (ctx) => {
    const cx = AURA_TEX_W / 2;
    const cy = AURA_TEX_H / 2 + 1;
    if (auraId === "steam-swirl") {
      drawSoftGlow(ctx, cx, cy, 26, "rgba(245, 230, 208, 0.42)", "rgba(245, 230, 208, 0)");
      drawEllipse(ctx, cx, cy, 52, 24, "rgba(245, 230, 208, 0.16)", "rgba(212, 180, 140, 0.72)", 1.6);
      ctx.save();
      ctx.setLineDash([7, 5]);
      drawEllipse(ctx, cx, cy, 42, 18, null, "rgba(255, 248, 236, 0.85)", 1.3);
      ctx.restore();
    } else if (auraId === "cozy-stars") {
      drawSoftGlow(ctx, cx, cy, 28, "rgba(246, 211, 101, 0.40)", "rgba(246, 211, 101, 0)");
      drawEllipse(ctx, cx, cy, 54, 25, "rgba(253, 234, 168, 0.16)", "rgba(246, 211, 101, 0.82)", 1.6);
      for (const [sx, sy, r] of [
        [-22, -4, 3.2],
        [23, 3, 2.8],
        [-11, 10, 2.4],
        [13, -10, 2.6],
      ] as const) {
        drawCircle(ctx, cx + sx, cy + sy, r * 0.55, "#FFF9DF", "#D9A436", 0.9);
      }
    } else if (auraId === "sakura-petals") {
      drawSoftGlow(ctx, cx, cy, 28, "rgba(247, 168, 192, 0.42)", "rgba(247, 168, 192, 0)");
      drawEllipse(ctx, cx, cy, 54, 25, "rgba(252, 225, 234, 0.18)", "rgba(247, 168, 192, 0.82)", 1.6);
      for (const [px, py, col] of [
        [-23, 1, "#F7A8C0"],
        [22, -3, "#FCE1EA"],
        [-12, 10, "#FCE1EA"],
        [11, 9, "#F7A8C0"],
        [0, -11, "#F7A8C0"],
      ] as const) {
        drawEllipse(ctx, cx + px, cy + py, 6.2, 3.6, col, "rgba(184, 86, 116, 0.65)", 0.8);
      }
    } else {
      // golden-sparkle
      drawSoftGlow(ctx, cx, cy, 30, "rgba(245, 184, 65, 0.48)", "rgba(245, 184, 65, 0)");
      drawEllipse(ctx, cx, cy, 56, 26, "rgba(255, 233, 166, 0.2)", "rgba(245, 184, 65, 0.92)", 1.9);
      drawEllipse(ctx, cx, cy, 44, 19, null, "rgba(255, 246, 206, 0.85)", 1.15);
      for (const [gx, gy, r] of [
        [-25, -1, 2.4],
        [25, 1, 2.4],
        [-14, -10, 1.9],
        [15, 10, 1.9],
        [0, 12, 2.1],
      ] as const) {
        drawCircle(ctx, cx + gx, cy + gy, r, "#FFF9DE", "#D99426", 0.85);
      }
    }
  });
  return key;
}

const FRAME_NAMEPLATE_STYLES: Record<string, { borderColor: string; dotColor?: string }> = {
  "sage-leaf": { borderColor: "#6D9E7A", dotColor: "#4F8A5B" },
  "espresso-gold": { borderColor: "#D9A441", dotColor: "#8C5A2B" },
  "sakura-blossom": { borderColor: "#E88AA8", dotColor: "#D9668A" },
  "royal-velvet": { borderColor: "#8D5CB5", dotColor: "#F2C14E" },
};

function ensureEmoteTexture(scene: Phaser.Scene, emoteId: EmoteId, scale: number): string {
  const key = `cafe-emote-${emoteId}`;
  const size = 38;
  ensureSmoothTexture(scene, key, size, size, scale, (ctx) => {
    ctx.translate(size / 2, size / 2);

    // Soft speech medallion backdrop matching TableFolk's ink & cream aesthetic
    const bgMap: Record<EmoteId, number> = {
      wave: 0xfde68a,
      laugh: 0xfde047,
      dance: 0xfbcfe8,
      celebrate: 0xfff3d6,
      cry: 0xbae6fd,
      love: 0xffe4e6,
      surprise: 0xfde047,
      highfive: 0xd5f0df,
    };
    drawCircle(ctx, 0, 0, 14, toRgba(bgMap[emoteId] ?? 0xfff8ec, 1), OUTLINE_CSS, 2);

    if (emoteId === "love") {
      const heart = toRgba(0xe05a4e, 1);
      drawCircle(ctx, -3.6, -2, 4.2, heart);
      drawCircle(ctx, 3.6, -2, 4.2, heart);
      drawTriangle(ctx, -7.6, -0.5, 7.6, -0.5, 0, 7.5, heart);
    } else if (emoteId === "laugh") {
      drawArc(ctx, -4.5, -2.5, 2.5, Math.PI, Math.PI * 2, OUTLINE_CSS, 2);
      drawArc(ctx, 4.5, -2.5, 2.5, Math.PI, Math.PI * 2, OUTLINE_CSS, 2);
      drawRoundedRect(ctx, -5.5, 1.5, 11, 5.5, 3, toRgba(0xd9594c, 1), OUTLINE_CSS, 1.8);
    } else if (emoteId === "cry") {
      drawCircle(ctx, -4.5, -2.5, 1.8, OUTLINE_CSS);
      drawCircle(ctx, 4.5, -2.5, 1.8, OUTLINE_CSS);
      drawArc(ctx, 0, 6, 3.8, Math.PI + 0.3, Math.PI * 2 - 0.3, OUTLINE_CSS, 2);
      drawCircle(ctx, 6, 3, 2.5, toRgba(0x3b82f6, 1));
    } else if (emoteId === "surprise") {
      drawCircle(ctx, -4.5, -3, 1.9, OUTLINE_CSS);
      drawCircle(ctx, 4.5, -3, 1.9, OUTLINE_CSS);
      drawEllipse(ctx, 0, 4, 6, 7.5, toRgba(0x7a4e33, 1), OUTLINE_CSS, 1.6);
    } else if (emoteId === "dance") {
      drawLine(ctx, -3, 5, -3, -5, OUTLINE_CSS, 2.2);
      drawLine(ctx, -3, -5, 5, -7, OUTLINE_CSS, 2.2);
      drawLine(ctx, 5, -7, 5, 3, OUTLINE_CSS, 2.2);
      drawCircle(ctx, -5, 5, 2.8, toRgba(0xbe185d, 1));
      drawCircle(ctx, 3, 3, 2.8, toRgba(0xbe185d, 1));
    } else if (emoteId === "celebrate") {
      drawTriangle(ctx, -6, 7, -1, -5, 6, 2, toRgba(0xf4c145, 1), OUTLINE_CSS, 1.6);
      drawCircle(ctx, 4, -6, 2.2, toRgba(0x529b76, 1));
      drawCircle(ctx, 8, -1, 1.8, toRgba(0xd9594c, 1));
    } else if (emoteId === "highfive") {
      const hands = new Path2D("M-9 4l4-4 2-5q1-2 2 0v8l-4 5ZM9 4l-4-4-2-5q-1-2-2 0v8l4 5Z");
      ctx.fillStyle = "#f4c145";
      ctx.fill(hands);
      ctx.strokeStyle = OUTLINE_CSS;
      ctx.lineWidth = 1.5;
      ctx.stroke(hands);
      const spark = toRgba(0xd97706, 1);
      drawLine(ctx, 0, -8, 0, -5, spark, 1.8);
      drawLine(ctx, -6, -6, -4, -4, spark, 1.8);
      drawLine(ctx, 6, -6, 4, -4, spark, 1.8);
    } else {
      const hand = new Path2D("M-7-1Q-8-4-5-3L-3-1L-4-6Q-4-8-2-7L0-3V-8Q1-10 2-8L3-3L5-6Q8-8 7-4L6 3Q4 9-2 7Z");
      ctx.fillStyle = "#fff8ec";
      ctx.fill(hand);
      ctx.strokeStyle = OUTLINE_CSS;
      ctx.lineWidth = 1.55;
      ctx.stroke(hand);
      const spark = toRgba(0xd97706, 1);
      drawLine(ctx, -9, -4, -7, -7, spark, 1.8);
      drawLine(ctx, 7, -7, 9, -4, spark, 1.8);
    }
  });
  return key;
}

export interface AvatarRenderState {
  displayName: string;
  config: AvatarConfig;
  facing: Direction;
  isMoving: boolean;
  isSeated: boolean;
  carryingGameSlug: string;
  inGame: boolean;
  isLocal: boolean;
}

/**
 * High-FPS Procedural 2D Paper-Doll Avatar backed by a supersampled Canvas2D sprite atlas.
 * Splits limbs (left/right shoes & arms) into transform-animated Image nodes sharing one
 * CanvasTexture so outlines render with silky sub-pixel anti-aliasing & rounded joins
 * at a locked 60–144 FPS with ZERO geometry rebuilds per frame.
 */
export class PaperDollAvatar {
  public readonly root: Phaser.GameObjects.Container;
  private readonly bodyContainer: Phaser.GameObjects.Container;
  private readonly shadowImg: Phaser.GameObjects.Image;
  private readonly auraImg: Phaser.GameObjects.Image;
  private readonly leftFootImg: Phaser.GameObjects.Image;
  private readonly rightFootImg: Phaser.GameObjects.Image;
  private readonly leftArmImg: Phaser.GameObjects.Image;
  private readonly rightArmImg: Phaser.GameObjects.Image;
  private readonly dollImg: Phaser.GameObjects.Image;
  private readonly nameTagImg: Phaser.GameObjects.Image;
  private readonly statusBadgeImg: Phaser.GameObjects.Image;
  private readonly speechContainer: Phaser.GameObjects.Container;
  private readonly speechBgImg: Phaser.GameObjects.Image;
  private readonly speechLabel: Phaser.GameObjects.Text;
  private readonly emoteImg: Phaser.GameObjects.Image;

  private readonly texScale: number;
  private readonly atlasKey: string;
  private readonly nameTagKey: string;
  private readonly statusBadgeKey: string;
  private readonly atlasTex: Phaser.Textures.CanvasTexture;
  private speechKey: string | null = null;

  private state: AvatarRenderState;
  private animPhase = Math.random() * Math.PI * 2;
  private walkBlend = 0; // Smooth 0..1 blend between idle and walk cycle
  private blinkTimer = 2 + Math.random() * 3;
  private isBlinking = false;
  private speechHideAt = 0;
  private emoteHideAt = 0;
  private reaction?: EmoteId;

  private configSignature = "";
  private lastDrawSignature = "";
  private lastDisplayName = "";
  private lastIsLocal = false;
  private lastFrameId = "";
  private lastAuraId = "";
  private lastBadgeText = "";

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    y: number,
    initial: AvatarRenderState
  ) {
    this.state = { ...initial };
    this.configSignature = JSON.stringify(initial.config ?? DEFAULT_AVATAR_CONFIG);
    this.lastDisplayName = initial.displayName;
    this.lastIsLocal = initial.isLocal;
    this.texScale = getSceneSmoothScale(scene);

    const instanceId = nextAvatarAtlasId++;
    this.atlasKey = `paper-doll-atlas-${instanceId}`;
    this.nameTagKey = `paper-doll-name-${instanceId}`;
    this.statusBadgeKey = `paper-doll-status-${instanceId}`;
    this.atlasTex = this.createAtlasTexture();

    this.root = scene.add.container(x, y);

    ensureAvatarShadowTexture(scene, this.texScale);
    this.shadowImg = createSmoothImage(scene, SHADOW_TEX_KEY, 0, 4, this.texScale);
    this.root.add(this.shadowImg);

    this.auraImg = createSmoothImage(scene, SHADOW_TEX_KEY, 0, 2, this.texScale).setVisible(false);
    this.root.add(this.auraImg);

    this.bodyContainer = scene.add.container(0, 0);
    this.leftFootImg = createSmoothImage(
      scene,
      this.atlasKey,
      DOLL_FRAMES.leftFoot.cx,
      DOLL_FRAMES.leftFoot.cy,
      this.texScale,
      DOLL_FRAMES.leftFoot.name
    );
    this.rightFootImg = createSmoothImage(
      scene,
      this.atlasKey,
      DOLL_FRAMES.rightFoot.cx,
      DOLL_FRAMES.rightFoot.cy,
      this.texScale,
      DOLL_FRAMES.rightFoot.name
    );
    this.leftArmImg = createSmoothImage(
      scene,
      this.atlasKey,
      DOLL_FRAMES.leftArm.cx,
      DOLL_FRAMES.leftArm.cy,
      this.texScale,
      DOLL_FRAMES.leftArm.name
    );
    this.rightArmImg = createSmoothImage(
      scene,
      this.atlasKey,
      DOLL_FRAMES.rightArm.cx,
      DOLL_FRAMES.rightArm.cy,
      this.texScale,
      DOLL_FRAMES.rightArm.name
    );
    this.dollImg = createSmoothImage(
      scene,
      this.atlasKey,
      DOLL_FRAMES.doll.cx,
      DOLL_FRAMES.doll.cy,
      this.texScale,
      DOLL_FRAMES.doll.name
    );

    // Layer order: shoes -> arms -> torso/head/hair/accessories
    this.bodyContainer.add([
      this.leftFootImg,
      this.rightFootImg,
      this.leftArmImg,
      this.rightArmImg,
      this.dollImg,
    ]);
    this.root.add(this.bodyContainer);

    // Crisp overhead rounded-pill nameplate floating cleanly above the character's head
    this.lastFrameId = initial.config?.frame ?? "";
    this.renderNameTagTexture(initial.displayName, initial.isLocal, this.lastFrameId);
    this.nameTagImg = createSmoothImage(scene, this.nameTagKey, 0, -72, this.texScale).setOrigin(
      0.5,
      1
    );
    this.root.add(this.nameTagImg);

    // Floating rounded status badge above the overhead nameplate
    this.statusBadgeImg = scene.add
      .image(0, -94, SHADOW_TEX_KEY)
      .setOrigin(0.5, 1)
      .setVisible(false);
    this.root.add(this.statusBadgeImg);

    // Overhead speech bubble above the nameplate
    this.speechContainer = scene.add.container(0, -96).setVisible(false);
    this.speechBgImg = scene.add.image(0, 4, SHADOW_TEX_KEY).setOrigin(0.5, 1).setVisible(false);
    this.speechLabel = scene.add
      .text(0, -10, "", {
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "11px",
        color: "#3B2B26",
        wordWrap: { width: 150 },
        align: "center",
      })
      .setOrigin(0.5, 1);
    this.speechContainer.add([this.speechBgImg, this.speechLabel]);
    this.root.add(this.speechContainer);

    // Floating custom-drawn vector emote medallion
    const defaultEmoteKey = ensureEmoteTexture(scene, "wave", this.texScale);
    this.emoteImg = createSmoothImage(scene, defaultEmoteKey, 0, -102, this.texScale).setVisible(
      false
    );
    this.root.add(this.emoteImg);

    this.placeOverheadLabels();
    this.syncAuraVisual(initial.config?.aura ?? "");
    this.redrawStaticParts();
    this.syncBadges();
  }

  // Tall hats reach 74 units above the feet, then rise again during a stride.
  private get overheadLift() {
    return this.state.config?.hat ? 10 : 0;
  }

  private placeOverheadLabels() {
    this.nameTagImg.setY(-72 - this.overheadLift);
    this.statusBadgeImg.setY(-94 - this.overheadLift);
    this.speechContainer.setY(-96 - this.overheadLift);
  }

  private syncAuraVisual(auraId: string) {
    if (auraId === this.lastAuraId) return;
    this.lastAuraId = auraId;
    const key = auraId ? ensureAvatarAuraTexture(this.scene, auraId, this.texScale) : null;
    if (key) {
      this.auraImg
        .setTexture(key)
        .setScale(1 / this.texScale)
        .setAlpha(0.9)
        .setVisible(true);
    } else {
      this.auraImg.setVisible(false);
    }
  }

  private renderNameTagTexture(displayName: string, isLocal: boolean, frameId = "") {
    const frameStyle = frameId ? FRAME_NAMEPLATE_STYLES[frameId] : undefined;
    renderSmoothPillTexture(this.scene, this.nameTagKey, this.texScale, {
      text: displayName || "Guest",
      fontSize: 10.5,
      fontWeight: isLocal ? "800" : "700",
      textColor: isLocal ? "#245437" : "#44322A",
      bgColor: isLocal ? "rgba(235, 249, 239, 0.96)" : "rgba(255, 250, 242, 0.94)",
      borderColor: frameStyle?.borderColor ?? (isLocal ? "#88BA97" : "#DCC6AD"),
      borderWidth: frameStyle ? 1.8 : 1.25,
      dotColor: frameStyle?.dotColor ?? (isLocal ? "#4DA36D" : undefined),
      padX: 7,
      padY: 3,
      maxWidth: 132,
    });
  }

  private createAtlasTexture(): Phaser.Textures.CanvasTexture {
    const s = this.texScale;
    const tex = this.scene.textures.createCanvas(
      this.atlasKey,
      Math.ceil(DOLL_ATLAS_W * s),
      Math.ceil(DOLL_ATLAS_H * s)
    );
    if (!tex) {
      throw new Error(`Failed to allocate avatar atlas "${this.atlasKey}"`);
    }
    for (const def of Object.values(DOLL_FRAMES)) {
      tex.add(def.name, 0, def.fx * s, def.fy * s, def.fw * s, def.fh * s);
    }
    return tex;
  }

  public updateState(partial: Partial<AvatarRenderState>) {
    let changed = false;
    if (partial.displayName !== undefined && partial.displayName !== this.state.displayName) changed = true;
    if (partial.facing !== undefined && partial.facing !== this.state.facing) changed = true;
    if (partial.isMoving !== undefined && partial.isMoving !== this.state.isMoving) changed = true;
    if (partial.isSeated !== undefined && partial.isSeated !== this.state.isSeated) changed = true;
    if (partial.carryingGameSlug !== undefined && partial.carryingGameSlug !== this.state.carryingGameSlug) changed = true;
    if (partial.inGame !== undefined && partial.inGame !== this.state.inGame) changed = true;
    if (partial.isLocal !== undefined && partial.isLocal !== this.state.isLocal) changed = true;

    if (partial.config && partial.config !== this.state.config) {
      const nextCfgSig = JSON.stringify(partial.config);
      if (nextCfgSig !== this.configSignature) {
        this.configSignature = nextCfgSig;
        changed = true;
      }
    }

    if (!changed) return;

    this.state = { ...this.state, ...partial };

    let refreshName = false;
    if (this.state.displayName !== this.lastDisplayName) {
      this.lastDisplayName = this.state.displayName;
      refreshName = true;
    }

    if (this.state.isLocal !== this.lastIsLocal) {
      this.lastIsLocal = this.state.isLocal;
      refreshName = true;
    }

    const nextFrameId = this.state.config?.frame ?? "";
    if (nextFrameId !== this.lastFrameId) {
      this.lastFrameId = nextFrameId;
      refreshName = true;
    }

    if (refreshName) {
      this.renderNameTagTexture(this.state.displayName, this.state.isLocal, this.lastFrameId);
      this.nameTagImg.setTexture(this.nameTagKey).setScale(1 / this.texScale);
    }

    if (partial.config) this.placeOverheadLabels();
    this.syncAuraVisual(this.state.config?.aura ?? "");
    this.syncBadges();
  }

  public showSpeech(text: string) {
    if (!text) return;
    this.speechLabel.setText(text);
    const w = Math.min(Math.max(this.speechLabel.width + 18, 44), 170);
    const h = this.speechLabel.height + 12;

    if (!this.speechKey) {
      this.speechKey = `${this.atlasKey}-speech`;
    }
    const padX = 5;
    const padTop = 4;
    const tailH = 7;
    const padBottom = 3;
    const canvasW = Math.ceil(w + padX * 2);
    const canvasH = Math.ceil(h + padTop + tailH + padBottom);
    const s = this.texScale;

    renderSmoothTexture(this.scene, this.speechKey, canvasW, canvasH, s, (ctx) => {
      const bx = padX;
      const by = padTop;
      const bw = w;
      const bh = h;
      const r = Math.min(10, bw / 2, bh / 2);
      const midX = bx + bw / 2;
      const bottomY = by + bh;

      // Single unified rounded speech bubble + pointer tail path for a seamless border
      ctx.beginPath();
      ctx.moveTo(bx + r, by);
      ctx.arcTo(bx + bw, by, bx + bw, bottomY, r);
      ctx.arcTo(bx + bw, bottomY, midX + 5, bottomY, r);
      ctx.lineTo(midX + 5, bottomY);
      ctx.lineTo(midX, bottomY + tailH);
      ctx.lineTo(midX - 5, bottomY);
      ctx.arcTo(bx, bottomY, bx, by, r);
      ctx.arcTo(bx, by, bx + bw, by, r);
      ctx.closePath();

      ctx.fillStyle = toRgba(0xfffcf6, 0.97);
      ctx.fill();
      ctx.strokeStyle = toRgba(0xd9c3ac, 1);
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    this.speechBgImg
      .setTexture(this.speechKey)
      .setScale(1 / s)
      .setPosition(0, 4)
      .setOrigin(0.5, 1)
      .setVisible(true);
    this.speechContainer.setVisible(true);
    this.speechHideAt = this.scene.time.now + 5500;
  }

  public triggerEmote(emoteId: string) {
    const found = EMOTE_LIST.find((e) => e.id === emoteId);
    if (!found) return;
    this.reaction = found.id;
    this.scene.tweens.killTweensOf(this.emoteImg);
    const key = ensureEmoteTexture(this.scene, found.id, this.texScale);
    this.emoteImg
      .setTexture(key)
      .setVisible(true)
      .setY(-96 - this.overheadLift)
      .setScale(0.55 / this.texScale);
    this.emoteHideAt = this.scene.time.now + 2600;
    if (motion?.matches) {
      this.emoteImg.setY(-112 - this.overheadLift).setScale(1 / this.texScale);
      return;
    }
    this.scene.tweens.add({
      targets: this.emoteImg,
      y: -112 - this.overheadLift,
      scale: 1.08 / this.texScale,
      duration: 320,
      ease: "Back.easeOut",
    });

  }

  public tick(dtSec: number) {
    const now = this.scene.time.now;

    // Smooth blend into/out of walk animation so starting & stopping feels silky
    const targetBlend = !motion?.matches && this.state.isMoving && !this.state.isSeated ? 1 : 0;
    const blendAlpha = 1 - Math.exp(-14 * dtSec);
    this.walkBlend += (targetBlend - this.walkBlend) * blendAlpha;

    const phaseSpeed = 2.6 + this.walkBlend * 9.2;
    this.animPhase += dtSec * phaseSpeed;

    // Periodic natural blink
    this.blinkTimer -= dtSec;
    if (this.blinkTimer <= 0) {
      if (this.isBlinking) {
        this.isBlinking = false;
        this.blinkTimer = 2.6 + Math.random() * 3.4;
      } else {
        this.isBlinking = true;
        this.blinkTimer = 0.13;
      }
    }

    if (this.speechContainer.visible && now >= this.speechHideAt) {
      this.speechContainer.setVisible(false);
    }
    if (this.emoteImg.visible && now >= this.emoteHideAt) {
      this.emoteImg.setVisible(false);
      this.reaction = undefined;
    }

    // Pure GPU transform animations (zero texture redraws while walking!)
    const strideSin = motion?.matches ? 0 : Math.sin(this.animPhase);
    const invScale = 1 / this.texScale;
    if (this.state.isSeated) {
      this.bodyContainer.y = 4;
      this.bodyContainer.rotation = 0;
      this.bodyContainer.scaleY = 1 + strideSin * 0.015;
      this.shadowImg.setScale(invScale, invScale);
      this.leftFootImg.y = DOLL_FRAMES.leftFoot.cy - 1;
      this.rightFootImg.y = DOLL_FRAMES.rightFoot.cy - 1;
      this.leftArmImg.y = DOLL_FRAMES.leftArm.cy;
      this.rightArmImg.y = DOLL_FRAMES.rightArm.cy;
    } else {
      const bounce = Math.abs(strideSin) * 4.5 * this.walkBlend;
      const idleBreath = strideSin * 0.018 * (1 - this.walkBlend);
      this.bodyContainer.y = -bounce;
      this.bodyContainer.rotation = strideSin * 0.055 * this.walkBlend;
      this.bodyContainer.scaleY = 1 + idleBreath;

      // Subtle ground shadow squash during bounce
      const shadowScale = (1 - bounce * 0.025) * invScale;
      this.shadowImg.setScale(shadowScale, shadowScale);

      // Smooth continuous foot & arm swing
      const footSwing = strideSin * 3.6 * this.walkBlend;
      this.leftFootImg.y = DOLL_FRAMES.leftFoot.cy + footSwing;
      this.rightFootImg.y = DOLL_FRAMES.rightFoot.cy - footSwing;

      if (this.state.carryingGameSlug) {
        this.leftArmImg.y = DOLL_FRAMES.leftArm.cy;
        this.rightArmImg.y = DOLL_FRAMES.rightArm.cy;
      } else {
        const armSwing = strideSin * 2.2 * this.walkBlend;
        this.leftArmImg.y = DOLL_FRAMES.leftArm.cy - armSwing;
        this.rightArmImg.y = DOLL_FRAMES.rightArm.cy + armSwing;
      }
    }

    // In profile the leading shoe steps forward while the near arm swings back.
    const profile = this.state.facing === "east" || this.state.facing === "west";
    const swing = this.state.isSeated ? 0 : strideSin * this.walkBlend;
    this.leftFootImg.x = profile ? -3 + swing * 4 : DOLL_FRAMES.leftFoot.cx;
    this.rightFootImg.x = profile ? 3 - swing * 4 : DOLL_FRAMES.rightFoot.cx;
    this.leftArmImg.rotation = this.state.carryingGameSlug ? 0 : swing * 0.28;
    this.rightArmImg.rotation = -this.leftArmImg.rotation;
    this.rightArmImg.x = DOLL_FRAMES.rightArm.cx;

    // Compose the reaction with the walk pose. A second tween on y would fight the stride.
    if (this.reaction && !motion?.matches) {
      const elapsed = Math.max(0, 2600 - (this.emoteHideAt - now));
      const envelope = Math.sin(Math.PI * Math.min(1, elapsed / 1800));
      const sway = Math.sin(elapsed / 115) * envelope;
      const jump = Math.abs(sway);
      if (this.reaction === "dance") this.bodyContainer.rotation += sway * .13;
      if (this.reaction === "cry") this.bodyContainer.y += envelope * 2;
      if (!this.state.isSeated) {
        if (this.reaction === "celebrate" || this.reaction === "highfive") this.bodyContainer.y -= jump * 6;
        if (this.reaction === "laugh") this.bodyContainer.y -= jump * 2;
      }
      if (!this.state.carryingGameSlug) {
        if (this.reaction === "wave" || this.reaction === "highfive" || this.reaction === "dance") {
          this.rightArmImg.rotation -= (1.9 * envelope + sway * .42);
          this.rightArmImg.y -= 7 * envelope;
          this.rightArmImg.x += 4 * envelope;
        }
        if (this.reaction === "celebrate" || this.reaction === "dance") {
          this.leftArmImg.rotation += 1.7 * envelope;
          this.leftArmImg.y -= 5 * envelope;
        }
      }
    }

    // Horizontal flip for west vs east side view
    this.bodyContainer.scaleX = this.state.facing === "west" ? -1 : 1;

    // Soft pulsing ground aura ring animation (reduced-motion safe, pure GPU transform)
    if (this.auraImg.visible) {
      if (motion?.matches) {
        this.auraImg.setScale(invScale, invScale).setAlpha(0.88);
      } else {
        const pulse = Math.sin(this.animPhase * 0.65);
        const auraScale = (0.96 + pulse * 0.05) * invScale;
        this.auraImg.setScale(auraScale, auraScale).setAlpha(0.76 + pulse * 0.18);
      }
    }

    // Only redraw vector atlas when facing, blink, outfit, or carry state changes
    this.redrawStaticParts();

    this.root.setDepth(this.root.y);
  }

  private syncBadges() {
    const nextText = this.state.inGame
      ? "Playing"
      : this.state.carryingGameSlug
        ? "Carrying Game"
        : "";
    if (nextText === this.lastBadgeText) return;
    this.lastBadgeText = nextText;
    if (nextText) {
      renderSmoothPillTexture(this.scene, this.statusBadgeKey, this.texScale, {
        text: nextText,
        fontSize: 9.5,
        fontWeight: "800",
        textColor: "#754719",
        bgColor: "rgba(255, 243, 214, 0.96)",
        borderColor: "#E4B867",
        borderWidth: 1.2,
        dotColor: "#E5A020",
        padX: 6.5,
        padY: 2.5,
      });
      this.statusBadgeImg
        .setTexture(this.statusBadgeKey)
        .setScale(1 / this.texScale)
        .setVisible(true);
    } else {
      this.statusBadgeImg.setVisible(false);
    }
  }

  private drawIntoFrame(
    ctx: CanvasRenderingContext2D,
    frame: AtlasFrameDef,
    drawFn: () => void
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(frame.fx, frame.fy, frame.fw, frame.fh);
    ctx.clip();
    ctx.translate(frame.fx + frame.fw / 2 - frame.cx, frame.fy + frame.fh / 2 - frame.cy);
    drawFn();
    ctx.restore();
  }

  private redrawStaticParts() {
    const cfg = this.state.config || DEFAULT_AVATAR_CONFIG;
    const isBack = this.state.facing === "north";
    const isSide = this.state.facing === "east" || this.state.facing === "west";

    const sig = `${this.configSignature}|${isBack}|${isSide}|${this.isBlinking}|${this.state.carryingGameSlug}|${this.reaction ?? ""}`;
    if (sig === this.lastDrawSignature) return;
    this.lastDrawSignature = sig;

    const layers = avatarArt(cfg, isBack ? "back" : isSide ? "side" : "front",
      this.isBlinking, this.state.carryingGameSlug, this.reaction);
    const s = this.texScale;
    const ctx = this.atlasTex.getContext();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.atlasTex.width, this.atlasTex.height);
    ctx.scale(s, s);
    configureSmoothContext(ctx);
    ctx.lineJoin = ctx.lineCap = "round";
    for (const part of Object.keys(layers) as DollPart[]) {
      this.drawIntoFrame(ctx, DOLL_FRAMES[part], () => {
        for (const shape of layers[part]) {
          const path = new Path2D(shape.d);
          if (shape.mirror) ctx.scale(-1, 1);
          if (shape.fill !== "none") {
            ctx.fillStyle = shape.fill;
            ctx.fill(path);
          }
          if (shape.stroke !== "none") {
            ctx.lineWidth = shape.width;
            ctx.strokeStyle = shape.stroke;
            ctx.stroke(path);
          }
          if (shape.mirror) ctx.scale(-1, 1);
        }
      });
    }
    ctx.restore();
    this.atlasTex.refresh();
  }

  public destroy() {
    this.root.destroy(true);
    for (const key of [this.atlasKey, this.nameTagKey, this.statusBadgeKey, this.speechKey]) {
      if (key && this.scene?.textures?.exists(key)) {
        this.scene.textures.remove(key);
      }
    }
  }
}

export interface CafeBotRenderOptions {
  displayName: string;
  facing: Direction;
  variantIndex: number;
}

const BOT_PALETTES = [
  { chassis: 0xf4e8d2, shade: 0xe3d1b3, apron: 0xe5a94e, visorEye: 0xa8e6cf, bulb: 0xf6c945 },
  { chassis: 0xf1ebde, shade: 0xdfd5c2, apron: 0x8ab696, visorEye: 0xfde68a, bulb: 0xf6c945 },
  { chassis: 0xf5e9dc, shade: 0xe4d1be, apron: 0xd98a73, visorEye: 0xa8e6cf, bulb: 0xf6c945 },
  { chassis: 0xeeeae3, shade: 0xdcd5ca, apron: 0x7d9fc4, visorEye: 0xfde68a, bulb: 0xf6c945 },
] as const;

const BOT_TEX_W = 46;
const BOT_TEX_H = 82;
const BOT_WORLD_ORIGIN_X = 23;
const BOT_WORLD_ORIGIN_Y = 75;
const BOT_CENTER_OFFSET_Y = BOT_TEX_H / 2 - BOT_WORLD_ORIGIN_Y; // -34

function ensureBotTexture(
  scene: Phaser.Scene,
  variantIndex: number,
  isBack: boolean,
  isSide: boolean,
  isBlinking: boolean,
  scale: number
): string {
  const paletteIdx = variantIndex % BOT_PALETTES.length;
  const pose = isBack ? "b" : isSide ? "s" : "f";
  const key = `cafe-bot-${paletteIdx}-${pose}-${isBlinking ? 1 : 0}`;

  ensureSmoothTexture(scene, key, BOT_TEX_W, BOT_TEX_H, scale, (ctx) => {
    const palette = BOT_PALETTES[paletteIdx]!;
    const chassis = toRgba(palette.chassis, 1);
    const shade = toRgba(palette.shade, 1);
    const apron = toRgba(palette.apron, 1);
    const visorEye = toRgba(palette.visorEye, 1);
    const bulb = toRgba(palette.bulb, 1);

    ctx.translate(BOT_WORLD_ORIGIN_X, BOT_WORLD_ORIGIN_Y);

    // 1. Seated bronze boots (matches PaperDollAvatar shoe coordinates)
    const boots = toRgba(0x6b5344, 1);
    drawRoundedRect(ctx, -10, -5, 8, 6, 3, boots, OUTLINE_CSS, 1.8);
    drawRoundedRect(ctx, 2, -5, 8, 6, 3, boots, OUTLINE_CSS, 1.8);

    // 2. Porcelain arms with warm brass wrist cuffs
    drawRoundedRect(ctx, -16, -29, 6, 13, 3, chassis, OUTLINE_CSS, 1.8);
    drawRoundedRect(ctx, 10, -29, 6, 13, 3, chassis, OUTLINE_CSS, 1.8);
    const brass = toRgba(0xdba34d, 1);
    drawRoundedRect(ctx, -15.5, -20.5, 5, 3, 1.2, brass);
    drawRoundedRect(ctx, 10.5, -20.5, 5, 3, 1.2, brass);

    // 3. Lower chassis base
    drawRoundedRect(ctx, -10, -15, 20, 11, 4, toRgba(0x8a796c, 1), OUTLINE_CSS, 1.8);

    // 4. Rounded porcelain torso + café apron (or brass wind-up key on back)
    drawRoundedRect(ctx, -13, -31, 26, 20, 8, chassis, OUTLINE_CSS, 2);

    if (!isBack) {
      drawRoundedRect(ctx, -8, -26, 16, 15, 3, apron, toRgba(OUTLINE, 0.9), 1.4);
      // Brass café crest button
      drawCircle(ctx, 0, -20.5, 2.8, toRgba(0xf6c945, 1), OUTLINE_CSS, 1.2);
    } else {
      drawRoundedRect(ctx, -8, -26, 16, 11, 3, apron, toRgba(OUTLINE, 0.85), 1.4);
      // Cute brass wind-up key on back
      const gold = toRgba(0xf6c945, 1);
      drawCircle(ctx, -3.4, -20.5, 2.6, gold, OUTLINE_CSS, 1.4);
      drawCircle(ctx, 3.4, -20.5, 2.6, gold, OUTLINE_CSS, 1.4);
      drawCircle(ctx, 0, -20.5, 1.7, gold, OUTLINE_CSS, 1.4);
    }

    // 5. Top brass antenna + glowing amber lantern bulb
    drawLine(ctx, 0, -55, 0, -63, OUTLINE_CSS, 2.2);
    if (paletteIdx === 1) {
      // Twin leaves, enamel heart and a brass diamond distinguish adjacent seats.
      drawEllipse(ctx, -3, -65, 6, 8, "#83b474", OUTLINE_CSS, 1.5);
      drawEllipse(ctx, 3, -64, 6, 6, "#bad475", OUTLINE_CSS, 1.5);
    } else if (paletteIdx === 2) {
      const heart = new Path2D("M0-60C-12-67-3-72 0-67C4-72 11-67 0-60Z");
      ctx.fillStyle = "#d36b51";
      ctx.fill(heart);
      ctx.strokeStyle = OUTLINE_CSS;
      ctx.lineWidth = 1.5;
      ctx.stroke(heart);
    } else if (paletteIdx === 3) {
      ctx.save();
      ctx.translate(0,-65);
      ctx.rotate(Math.PI / 4);
      drawRoundedRect(ctx,-3.6,-3.6,7.2,7.2,1,"#79b8cf",OUTLINE_CSS,1.5);
      ctx.restore();
    } else {
      drawCircle(ctx, 0, -64.5, 3.6, bulb, OUTLINE_CSS, 1.6);
      drawCircle(ctx, -1, -65.5, 1.1, toRgba(0xfffdf5, 0.95));
    }

    // 6. Side brass ear-caps
    drawRoundedRect(ctx, -17.5, -47, 4.5, 8.5, 2, brass, OUTLINE_CSS, 1.6);
    drawRoundedRect(ctx, 13, -47, 4.5, 8.5, 2, brass, OUTLINE_CSS, 1.6);

    // 7. Rounded chibi porcelain head
    drawRoundedRect(ctx, -15, -56, 30, 26, 11, chassis, OUTLINE_CSS, 2);

    // Soft pastel top trim
    drawRoundedRect(ctx, -9, -54, 18, 3.5, 1.8, toRgba(palette.apron, 0.85));

    // 8. Face visor or rear vent plate
    if (!isBack) {
      const fx = isSide ? 2.5 : 0;

      // Dark warm espresso glass visor
      drawRoundedRect(ctx, -11 + fx, -48.5, 22, 13.5, 5.5, toRgba(0x362825, 1), OUTLINE_CSS, 1.6);

      // Subtle glass sheen
      drawRoundedRect(ctx, -8.5 + fx, -47, 8, 2.2, 1, toRgba(0xffffff, 0.14));

      // Expressive glowing eyes
      if (isBlinking) {
        drawLine(ctx, -6.8 + fx, -43, -2.5 + fx, -43, visorEye, 1.8);
        drawLine(ctx, 2.5 + fx, -43, 6.8 + fx, -43, visorEye, 1.8);
      } else {
        drawCircle(ctx, -4.6 + fx, -43.2, 2.2, visorEye);
        drawCircle(ctx, 4.6 + fx, -43.2, 2.2, visorEye);
        drawCircle(ctx, -3.9 + fx, -44, 0.8, toRgba(0xffffff, 0.9));
        drawCircle(ctx, 5.3 + fx, -44, 0.8, toRgba(0xffffff, 0.9));
      }

      // Friendly smile curve inside visor
      drawArc(ctx, fx, -40.6, 2.8, 0.25, Math.PI - 0.25, toRgba(palette.visorEye, 0.95), 1.5);

      // Rosy porcelain cheeks
      const cheek = toRgba(0xf29ca3, 0.65);
      drawCircle(ctx, -9.5 + fx, -33.5, 2.1, cheek);
      drawCircle(ctx, 9.5 + fx, -33.5, 2.1, cheek);
    } else {
      // Back panel with warm vents & status LED
      drawRoundedRect(ctx, -9, -48.5, 18, 12.5, 5, shade, toRgba(OUTLINE, 0.6), 1.4);
      const vent = toRgba(OUTLINE, 0.45);
      drawLine(ctx, -5, -44.5, 5, -44.5, vent, 1.5);
      drawLine(ctx, -5, -41, 5, -41, vent, 1.5);
      drawCircle(ctx, 0, -38, 1.8, visorEye, toRgba(OUTLINE, 0.8), 1);
    }
  });

  return key;
}

/**
 * Standardized Cozy Chibi Café Bot companion for Practice Bot seats.
 * Shares cached supersampled Canvas2D textures with the exact same espresso ink line weight,
 * seated proportions, depth sorting, directional facing, breathing cadence, and pill nameplate
 * as PaperDollAvatar.
 */
export class CafeBotAvatar {
  public readonly root: Phaser.GameObjects.Container;
  private readonly bodyContainer: Phaser.GameObjects.Container;
  private readonly shadowImg: Phaser.GameObjects.Image;
  private readonly dollImg: Phaser.GameObjects.Image;
  private readonly nameTagImg: Phaser.GameObjects.Image;

  private readonly scene: Phaser.Scene;
  private readonly texScale: number;
  private readonly nameTagKey: string;
  private readonly facing: Direction;
  private readonly variantIndex: number;
  private animPhase = Math.random() * Math.PI * 2;
  private blinkTimer = 2.2 + Math.random() * 3.2;
  private isBlinking = false;
  private lastTextureKey = "";
  private lastDisplayName = "";

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: CafeBotRenderOptions
  ) {
    this.scene = scene;
    this.texScale = getSceneSmoothScale(scene);
    this.nameTagKey = `cafe-bot-name-${nextAvatarAtlasId++}`;
    this.facing = options.facing;
    this.variantIndex = Math.abs(options.variantIndex);
    this.lastDisplayName = options.displayName;

    this.root = scene.add.container(x, y);
    this.root.setDepth(y);

    ensureAvatarShadowTexture(scene, this.texScale);
    this.shadowImg = createSmoothImage(scene, SHADOW_TEX_KEY, 0, 4, this.texScale);
    this.root.add(this.shadowImg);

    this.bodyContainer = scene.add.container(0, 4);
    this.bodyContainer.scaleX = this.facing === "west" ? -1 : 1;

    const initialKey = this.resolveTextureKey();
    this.lastTextureKey = initialKey;
    this.dollImg = createSmoothImage(scene, initialKey, 0, BOT_CENTER_OFFSET_Y, this.texScale);
    this.bodyContainer.add(this.dollImg);
    this.root.add(this.bodyContainer);

    // Overhead warm amber rounded-pill nameplate above the glowing antenna bulb
    this.renderNameTag(options.displayName);
    this.nameTagImg = createSmoothImage(scene, this.nameTagKey, 0, -70, this.texScale).setOrigin(
      0.5,
      1
    );
    this.root.add(this.nameTagImg);
  }

  private renderNameTag(name: string) {
    renderSmoothPillTexture(this.scene, this.nameTagKey, this.texScale, {
      text: name || "Café Bot",
      fontSize: 10,
      fontWeight: "800",
      textColor: "#6B4423",
      bgColor: "rgba(255, 244, 217, 0.96)",
      borderColor: "#E4B867",
      borderWidth: 1.2,
      dotColor: "#E5A020",
      padX: 6.5,
      padY: 2.5,
      maxWidth: 120,
    });
  }

  public setVisible(visible: boolean) {
    this.root.setVisible(visible);
    return this;
  }

  public setDisplayName(name: string) {
    const clean = name.trim() || "Café Bot";
    if (clean === this.lastDisplayName) return;
    this.lastDisplayName = clean;
    this.renderNameTag(clean);
    this.nameTagImg.setTexture(this.nameTagKey).setScale(1 / this.texScale);
  }

  public tick(dtSec: number) {
    if (!this.root.visible) return;

    this.animPhase += dtSec * (motion?.matches ? 0 : 2.4);
    this.bodyContainer.scaleY = 1 + Math.sin(this.animPhase) * 0.015;

    this.blinkTimer -= dtSec;
    if (this.blinkTimer <= 0) {
      if (this.isBlinking) {
        this.isBlinking = false;
        this.blinkTimer = 2.6 + Math.random() * 3.4;
      } else {
        this.isBlinking = true;
        this.blinkTimer = 0.13;
      }
      this.syncTexture();
    }
  }

  private resolveTextureKey(): string {
    const isBack = this.facing === "north";
    const isSide = this.facing === "east" || this.facing === "west";
    return ensureBotTexture(
      this.scene,
      this.variantIndex,
      isBack,
      isSide,
      this.isBlinking,
      this.texScale
    );
  }

  private syncTexture() {
    const key = this.resolveTextureKey();
    if (key === this.lastTextureKey) return;
    this.lastTextureKey = key;
    this.dollImg.setTexture(key);
  }

  public destroy() {
    this.root.destroy(true);
    if (this.scene?.textures?.exists(this.nameTagKey)) {
      this.scene.textures.remove(this.nameTagKey);
    }
  }
}
