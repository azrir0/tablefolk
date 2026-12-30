"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Download,
  Eraser,
  Layers,
  Minus,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  Square,
  Trash2,
  Undo2,
  Wrench,
} from "lucide-react";
import {
  SKETCH_BRUSH_SIZES,
  SKETCH_CANVAS_HEIGHT,
  SKETCH_CANVAS_WIDTH,
  SKETCH_DEFAULT_BG,
  SKETCH_MAX_DRAWING_BYTES,
  SKETCH_MAX_OPS,
  SKETCH_PALETTE_SWATCHES,
  type SketchBook,
  type SketchDrawing,
  type SketchOp,
} from "@tablefolk/game-sketch-relay";
import { soundEngine } from "@/lib/sound";

export type SketchToolId =
  | "pen"
  | "eraser"
  | "fill"
  | "line"
  | "rect"
  | "ellipse"
  | "eyedropper";

const SWATCH_NAMES: Record<string, string> = {
  "#261C19": "Espresso Ink",
  "#6B5B53": "Warm Slate",
  "#A89F97": "Pebble Gray",
  "#FFFDF8": "Cream Paper",
  "#D9483B": "Crimson Red",
  "#F07449": "Terracotta Orange",
  "#F2B749": "Sunlit Amber",
  "#F6E05E": "Lemon Butter",
  "#8BC34A": "Meadow Lime",
  "#3D9468": "Café Sage",
  "#217A6B": "Pine Teal",
  "#3AA6B9": "Sky Cerulean",
  "#2F66B0": "Cobalt Blue",
  "#5D4DB2": "Indigo Plum",
  "#9B59B6": "Lavender Grape",
  "#E56B9A": "Berry Pink",
  "#F3B89E": "Warm Peach",
  "#8C583A": "Oak Brown",
};

const MAX_UNDO_STEPS = 20;
const CLIENT_SAFE_DRAWING_BYTES = SKETCH_MAX_DRAWING_BYTES - 256;
const CLIENT_WARN_DRAWING_BYTES = Math.round(SKETCH_MAX_DRAWING_BYTES * 0.82);

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [38, 28, 25];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

/**
 * Fast non-recursive scanline flood fill with anti-alias tolerance so enclosed
 * strokes fill smoothly without white halos.
 */
function applyFloodFill(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  tolerance = 36
) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));

  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  const startIdx = (sy * width + sx) * 4;
  const targetR = data[startIdx]!;
  const targetG = data[startIdx + 1]!;
  const targetB = data[startIdx + 2]!;
  const [fillR, fillG, fillB] = hexToRgb(fillHex);

  if (
    Math.abs(targetR - fillR) <= 4 &&
    Math.abs(targetG - fillG) <= 4 &&
    Math.abs(targetB - fillB) <= 4
  ) {
    return;
  }

  const visited = new Uint8Array(width * height);
  const matches = (pixelIndex: number): boolean => {
    const off = pixelIndex * 4;
    return (
      Math.abs(data[off]! - targetR) <= tolerance &&
      Math.abs(data[off + 1]! - targetG) <= tolerance &&
      Math.abs(data[off + 2]! - targetB) <= tolerance
    );
  };

  const stack: number[] = [sx, sy];
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    let lx = x;
    while (lx >= 0 && !visited[y * width + lx] && matches(y * width + lx)) {
      lx--;
    }
    lx++;

    let spanAbove = false;
    let spanBelow = false;
    let cx = lx;
    while (cx < width && !visited[y * width + cx] && matches(y * width + cx)) {
      const pIdx = y * width + cx;
      visited[pIdx] = 1;
      const off = pIdx * 4;
      data[off] = fillR;
      data[off + 1] = fillG;
      data[off + 2] = fillB;
      data[off + 3] = 255;

      if (y > 0) {
        const upIdx = (y - 1) * width + cx;
        const upMatch = !visited[upIdx] && matches(upIdx);
        if (!spanAbove && upMatch) {
          stack.push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (y < height - 1) {
        const downIdx = (y + 1) * width + cx;
        const downMatch = !visited[downIdx] && matches(downIdx);
        if (!spanBelow && downMatch) {
          stack.push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !downMatch) {
          spanBelow = false;
        }
      }
      cx++;
    }
  }

  ctx.putImageData(img, 0, 0);
}

function drawSingleOp(
  ctx: CanvasRenderingContext2D,
  op: SketchOp,
  background: string
) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (op.kind === "stroke") {
    const pts = op.points;
    if (pts.length < 2) {
      ctx.restore();
      return;
    }
    const strokeColor = op.eraser ? background : op.color;
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = op.size;

    if (pts.length === 2) {
      ctx.beginPath();
      ctx.arc(pts[0]!, pts[1]!, Math.max(1, op.size / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0]!, pts[1]!);
      for (let i = 2; i < pts.length - 2; i += 2) {
        const xc = (pts[i]! + pts[i + 2]!) / 2;
        const yc = (pts[i + 1]! + pts[i + 3]!) / 2;
        ctx.quadraticCurveTo(pts[i]!, pts[i + 1]!, xc, yc);
      }
      ctx.lineTo(pts[pts.length - 2]!, pts[pts.length - 1]!);
      ctx.stroke();
    }
  } else if (op.kind === "line") {
    ctx.strokeStyle = op.color;
    ctx.lineWidth = op.size;
    ctx.beginPath();
    ctx.moveTo(op.x1, op.y1);
    ctx.lineTo(op.x2, op.y2);
    ctx.stroke();
  } else if (op.kind === "rect") {
    const rx = op.w < 0 ? op.x + op.w : op.x;
    const ry = op.h < 0 ? op.y + op.h : op.y;
    const rw = Math.abs(op.w);
    const rh = Math.abs(op.h);
    if (op.filled) {
      ctx.fillStyle = op.color;
      ctx.fillRect(rx, ry, rw, rh);
    } else {
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.size;
      ctx.strokeRect(rx, ry, rw, rh);
    }
  } else if (op.kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(op.cx, op.cy, Math.max(1, op.rx), Math.max(1, op.ry), 0, 0, Math.PI * 2);
    if (op.filled) {
      ctx.fillStyle = op.color;
      ctx.fill();
    } else {
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.size;
      ctx.stroke();
    }
  } else if (op.kind === "fill") {
    applyFloodFill(ctx, op.x, op.y, op.color);
  }

  ctx.restore();
}

/**
 * Deterministically replays any SketchDrawing onto an 800×500 HTML5 Canvas context.
 */
export function renderDrawingToCanvas(
  ctx: CanvasRenderingContext2D,
  drawing: SketchDrawing | null | undefined,
  options?: {
    clearBackground?: boolean;
    globalAlpha?: number;
    overrideOps?: readonly SketchOp[];
  }
) {
  const clearBg = options?.clearBackground ?? true;
  const bg = drawing?.background ?? SKETCH_DEFAULT_BG;
  const ops = options?.overrideOps ?? drawing?.ops ?? [];

  if (clearBg) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  if (ops.length === 0) return;

  if (options?.globalAlpha !== undefined && options.globalAlpha < 1) {
    // Render to offscreen canvas first so flood-fills & overlapping strokes blend cleanly at alpha!
    const off = document.createElement("canvas");
    off.width = ctx.canvas.width;
    off.height = ctx.canvas.height;
    const offCtx = off.getContext("2d", { willReadFrequently: true });
    if (!offCtx) return;
    offCtx.fillStyle = bg;
    offCtx.fillRect(0, 0, off.width, off.height);
    for (const op of ops) {
      drawSingleOp(offCtx, op, bg);
    }
    ctx.save();
    ctx.globalAlpha = options.globalAlpha;
    ctx.drawImage(off, 0, 0);
    ctx.restore();
    return;
  }

  for (const op of ops) {
    drawSingleOp(ctx, op, bg);
  }
}

/**
 * Lightweight responsive canvas preview component for Album Showcase,
 * Guess view, Speed Redraw reference, and Flipbook Animation player.
 */
export function SketchDrawingPreview({
  drawing,
  className = "",
  label = "Sketch drawing",
}: {
  drawing: SketchDrawing | null | undefined;
  className?: string;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    renderDrawingToCanvas(ctx, drawing);
  }, [drawing]);

  return (
    <canvas
      ref={canvasRef}
      width={SKETCH_CANVAS_WIDTH}
      height={SKETCH_CANVAS_HEIGHT}
      role="img"
      aria-label={label}
      className={`block h-auto w-full rounded-2xl border border-oat-300 bg-[#FFFDF8] ${className}`}
    />
  );
}

/**
 * Exports an entire sketchbook album as a crisp, vertical Comic Strip PNG!
 */
export function exportBookToComicStripPng(book: SketchBook, modeName: string) {
  const stripW = 860;
  const pad = 30;
  const headerH = 92;
  const textCardH = 104;
  const drawCardH = 540;
  const footerH = 44;

  let totalH = headerH + pad;
  for (const entry of book.entries) {
    totalH += entry.drawing ? drawCardH + 18 : textCardH + 18;
  }
  totalH += footerH;

  const canvas = document.createElement("canvas");
  canvas.width = stripW;
  canvas.height = totalH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;

  // Warm sunlit oat backdrop
  ctx.fillStyle = "#FAF4EA";
  ctx.fillRect(0, 0, stripW, totalH);

  // Header ribbon
  ctx.fillStyle = "#3B2B26";
  ctx.fillRect(0, 0, stripW, headerH);
  ctx.fillStyle = "#FDE68A";
  ctx.font = "bold 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(`Draw Chain · ${book.ownerName}'s Album`, pad, 44);
  ctx.fillStyle = "#E4D1B5";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${modeName} · TableFolk Sunlit Oak Café`, pad, 72);

  let y = headerH + 22;
  const artCanvas = document.createElement("canvas");
  artCanvas.width = SKETCH_CANVAS_WIDTH;
  artCanvas.height = SKETCH_CANVAS_HEIGHT;
  const artCtx = artCanvas.getContext("2d", { willReadFrequently: true });

  for (let i = 0; i < book.entries.length; i++) {
    const entry = book.entries[i]!;
    if (entry.drawing && artCtx) {
      // Framed sketchbook card
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = "#D4BC9B";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(pad, y, stripW - pad * 2, drawCardH, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#665047";
      ctx.font = "bold 15px system-ui, -apple-system, sans-serif";
      ctx.fillText(`Step ${i + 1} · Drawn by ${entry.authorName}`, pad + 18, y + 26);

      renderDrawingToCanvas(artCtx, entry.drawing);
      ctx.drawImage(artCanvas, pad + 18, y + 36, stripW - pad * 2 - 36, 480);
      y += drawCardH + 18;
    } else if (entry.text) {
      // Cozy speech bubble card
      ctx.fillStyle = i === 0 ? "#FEF4DC" : "#E6F2EA";
      ctx.strokeStyle = i === 0 ? "#EBB354" : "#9CC9A8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(pad, y, stripW - pad * 2, textCardH, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#665047";
      ctx.font = "bold 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `Step ${i + 1} · ${entry.roundKind === "WRITE" ? "Prompt" : "Guess"} by ${entry.authorName}`,
        pad + 20,
        y + 30
      );

      ctx.fillStyle = "#3B2B26";
      ctx.font = "bold 22px system-ui, -apple-system, sans-serif";
      const displayText =
        entry.text.length > 58 ? `${entry.text.slice(0, 56)}…` : entry.text;
      ctx.fillText(`“${displayText}”`, pad + 20, y + 70);
      y += textCardH + 18;
    }
  }

  ctx.fillStyle = "#755E51";
  ctx.font = "600 13px system-ui, -apple-system, sans-serif";
  ctx.fillText("Created in TableFolk Draw Chain", pad, totalH - 16);

  const link = document.createElement("a");
  const safeName = book.ownerName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "album";
  link.download = `sketch-relay-${safeName}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export interface SketchRelayCanvasProps {
  /** Locked starter canvas for Complement ("Finish the Doodle") mode */
  baseDrawing?: SketchDrawing | null;
  /** Translucent previous-frame ghosting for Flipbook Studio / Complement */
  onionSkinDrawing?: SketchDrawing | null;
  /** Default Onion-Skin state when onionSkinDrawing is present */
  defaultOnionSkinOn?: boolean;
  /** Disables edits after player submits DONE! */
  disabled?: boolean;
  /** Label shown on the submit button */
  submitLabel?: string;
  /** Called whenever ops change (lets parent auto-submit WIP on timer expiry!) */
  onDrawingChange?: (drawing: SketchDrawing, addedOpCount: number) => void;
  /** Called when player clicks DONE! */
  onSubmit: (drawing: SketchDrawing) => void;
}

const TOOL_ITEMS: Array<{
  id: SketchToolId;
  name: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "pen", name: "Pen", shortcut: "B", icon: Pencil },
  { id: "eraser", name: "Eraser", shortcut: "E", icon: Eraser },
  { id: "fill", name: "Fill Bucket", shortcut: "G", icon: PaintBucket },
  { id: "line", name: "Line", shortcut: "L", icon: Minus },
  { id: "rect", name: "Rect", shortcut: "R", icon: Square },
  { id: "ellipse", name: "Ellipse", shortcut: "O", icon: Circle },
  { id: "eyedropper", name: "Picker", shortcut: "I", icon: Pipette },
];

export function SketchRelayCanvas({
  baseDrawing = null,
  onionSkinDrawing = null,
  defaultOnionSkinOn = true,
  disabled = false,
  submitLabel = "DONE!",
  onDrawingChange,
  onSubmit,
}: SketchRelayCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<SketchToolId>("pen");
  const prevDrawToolRef = useRef<SketchToolId>("pen");
  const [color, setColor] = useState<string>(SKETCH_PALETTE_SWATCHES[0]!);
  const [recentColors, setRecentColors] = useState<string[]>([
    "#D9483B",
    "#3D9468",
    "#2F66B0",
    "#F2B749",
  ]);
  const [brushSize, setBrushSize] = useState<number>(6);
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);
  const [onionSkinOn, setOnionSkinOn] = useState<boolean>(
    Boolean(onionSkinDrawing) && defaultOnionSkinOn
  );
  // Collapsible mobile drawer tabs ("none" | "tools" | "colors")
  const [mobileDrawer, setMobileDrawer] = useState<"none" | "tools" | "colors">("none");

  // 20-step Undo / Redo history of ONLY the current player's added ops
  const [history, setHistory] = useState<SketchOp[][]>([[]]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Live in-progress stroke / shape preview (kept in ref + version counter for zero-lag drawing)
  const activeOpRef = useRef<SketchOp | null>(null);
  const pointerDownRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const lastStrokeSfxRef = useRef<{ x: number; y: number; at: number }>({ x: 0, y: 0, at: 0 });
  const [previewTick, setPreviewTick] = useState(0);

  const baseOps = useMemo(() => baseDrawing?.ops ?? [], [baseDrawing]);
  const myOps = history[historyIndex] ?? [];
  const hasOnionSkin = Boolean(onionSkinDrawing);
  const remainingOpBudget = Math.max(0, SKETCH_MAX_OPS - baseOps.length - myOps.length);

  // Sync default onion-skin state if round changes
  useEffect(() => {
    setOnionSkinOn(Boolean(onionSkinDrawing) && defaultOnionSkinOn);
  }, [onionSkinDrawing, defaultOnionSkinOn]);

  // Abort any in-progress stroke immediately if canvas locks/disables mid-stroke
  useEffect(() => {
    if (!disabled) return;
    if (pointerDownRef.current || activeOpRef.current) {
      pointerDownRef.current = false;
      activePointerIdRef.current = null;
      startPointRef.current = null;
      activeOpRef.current = null;
      setPreviewTick((t) => t + 1);
    }
  }, [disabled]);

  const buildCurrentDrawing = useCallback(
    (opsOverride?: SketchOp[]): SketchDrawing => ({
      width: SKETCH_CANVAS_WIDTH,
      height: SKETCH_CANVAS_HEIGHT,
      background: baseDrawing?.background ?? SKETCH_DEFAULT_BG,
      ops: [...baseOps, ...(opsOverride ?? myOps)].slice(0, SKETCH_MAX_OPS),
    }),
    [baseDrawing?.background, baseOps, myOps]
  );

  const currentPayloadBytes = useMemo(
    () => JSON.stringify(buildCurrentDrawing()).length,
    [buildCurrentDrawing]
  );
  const remainingByteBudget = Math.max(0, CLIENT_SAFE_DRAWING_BYTES - currentPayloadBytes);
  const isNearByteLimit = currentPayloadBytes >= CLIENT_WARN_DRAWING_BYTES;
  const isAtByteLimit = remainingByteBudget < 120;

  // Notify parent whenever myOps changes (for timeout WIP save & Guided Coach tracking!)
  useEffect(() => {
    onDrawingChange?.(buildCurrentDrawing(), myOps.length);
  }, [buildCurrentDrawing, myOps.length, onDrawingChange]);

  const selectColor = useCallback((hex: string) => {
    const normalized = hex.toUpperCase();
    soundEngine.playBrushClick();
    setColor(normalized);
    setRecentColors((prev) => {
      const next = [normalized, ...prev.filter((c) => c.toUpperCase() !== normalized)];
      return next.slice(0, 6);
    });
  }, []);

  const pushOpsSnapshot = useCallback(
    (nextOps: SketchOp[]) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const appended = [...sliced, nextOps];
        if (appended.length > MAX_UNDO_STEPS + 1) {
          return appended.slice(appended.length - (MAX_UNDO_STEPS + 1));
        }
        return appended;
      });
      setHistoryIndex((idx) => Math.min(idx + 1, MAX_UNDO_STEPS));
    },
    [historyIndex]
  );

  const canUndo = historyIndex > 0 && !disabled;
  const canRedo = historyIndex < history.length - 1 && !disabled;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    soundEngine.playErase();
    setHistoryIndex((i) => Math.max(0, i - 1));
  }, [canUndo]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    soundEngine.playPencilStroke();
    setHistoryIndex((i) => Math.min(history.length - 1, i + 1));
  }, [canRedo, history.length]);

  const handleClear = useCallback(() => {
    if (disabled || myOps.length === 0) return;
    soundEngine.playErase();
    pushOpsSnapshot([]);
  }, [disabled, myOps.length, pushOpsSnapshot]);

  const handleDownloadPng = useCallback(() => {
    soundEngine.playOrderClaim();
    const off = document.createElement("canvas");
    off.width = SKETCH_CANVAS_WIDTH;
    off.height = SKETCH_CANVAS_HEIGHT;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    renderDrawingToCanvas(ctx, buildCurrentDrawing());
    const link = document.createElement("a");
    link.download = "sketch-relay-canvas.png";
    link.href = off.toDataURL("image/png");
    link.click();
  }, [buildCurrentDrawing]);

  // Redraw canvas whenever ops, onion-skin, or active preview changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const bg = baseDrawing?.background ?? SKETCH_DEFAULT_BG;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 1. Onion-Skin layer (Flipbook Studio) OR dimmed Base layer (Complement when Onion-Skin toggled)
    if (baseDrawing && baseOps.length > 0) {
      renderDrawingToCanvas(ctx, baseDrawing, {
        clearBackground: false,
        globalAlpha: onionSkinOn ? 0.42 : 1,
      });
    } else if (onionSkinDrawing && onionSkinOn) {
      renderDrawingToCanvas(ctx, onionSkinDrawing, {
        clearBackground: false,
        globalAlpha: 0.28,
      });
    }

    // 2. Player's committed operations
    for (const op of myOps) {
      drawSingleOp(ctx, op, bg);
    }

    // 3. Live preview of in-progress stroke / shape
    if (activeOpRef.current) {
      drawSingleOp(ctx, activeOpRef.current, bg);
    }
  }, [baseDrawing, baseOps, onionSkinDrawing, onionSkinOn, myOps, previewTick]);

  // Keyboard shortcuts (ignored while typing inside an input/textarea!)
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === "b") { soundEngine.playBrushClick(); setTool("pen"); }
      else if (key === "e") { soundEngine.playBrushClick(); setTool("eraser"); }
      else if (key === "g") { soundEngine.playBrushClick(); setTool("fill"); }
      else if (key === "l") { soundEngine.playBrushClick(); setTool("line"); }
      else if (key === "r") { soundEngine.playBrushClick(); setTool("rect"); }
      else if (key === "o") { soundEngine.playBrushClick(); setTool("ellipse"); }
      else if (key === "i") { soundEngine.playBrushClick(); setTool("eyedropper"); }
      else if (key === "h" && hasOnionSkin) { soundEngine.playBrushClick(); setOnionSkinOn((v) => !v); }
      else if (key === "[") { soundEngine.playBrushClick(); setBrushSize((s) => Math.max(2, s - 3)); }
      else if (key === "]") { soundEngine.playBrushClick(); setBrushSize((s) => Math.min(48, s + 3)); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disabled, handleRedo, handleUndo, hasOnionSkin]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = SKETCH_CANVAS_WIDTH / Math.max(1, rect.width);
    const scaleY = SKETCH_CANVAS_HEIGHT / Math.max(1, rect.height);
    const x = Math.max(0, Math.min(SKETCH_CANVAS_WIDTH, Math.round((e.clientX - rect.left) * scaleX)));
    const y = Math.max(0, Math.min(SKETCH_CANVAS_HEIGHT, Math.round((e.clientY - rect.top) * scaleY)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    // Ignore secondary touches/palms while an active stroke is in progress!
    if (pointerDownRef.current) return;
    e.preventDefault();

    const pt = getCanvasPoint(e);

    // Eyedropper samples pixel directly and returns to previous drawing tool!
    if (tool === "eyedropper") {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        const px = ctx.getImageData(
          Math.min(SKETCH_CANVAS_WIDTH - 1, Math.max(0, pt.x)),
          Math.min(SKETCH_CANVAS_HEIGHT - 1, Math.max(0, pt.y)),
          1,
          1
        ).data;
        selectColor(rgbToHex(px[0]!, px[1]!, px[2]!));
      }
      setTool(prevDrawToolRef.current === "eyedropper" ? "pen" : prevDrawToolRef.current);
      return;
    }

    if (remainingOpBudget <= 0 || isAtByteLimit) return;

    // Flood-Fill Bucket applies immediately on tap!
    if (tool === "fill") {
      const fillOp: SketchOp = {
        kind: "fill",
        color,
        x: pt.x,
        y: pt.y,
      };
      const candidate = [...myOps, fillOp];
      if (JSON.stringify(buildCurrentDrawing(candidate)).length <= SKETCH_MAX_DRAWING_BYTES) {
        soundEngine.playItemPickup();
        pushOpsSnapshot(candidate);
      }
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events that don't support capture
    }
    pointerDownRef.current = true;
    activePointerIdRef.current = e.pointerId;
    startPointRef.current = pt;
    lastStrokeSfxRef.current = { x: pt.x, y: pt.y, at: performance.now() };
    if (tool === "eraser") soundEngine.playErase();
    else soundEngine.playPencilStroke();

    if (tool === "pen" || tool === "eraser") {
      activeOpRef.current = {
        kind: "stroke",
        color,
        size: tool === "eraser" ? Math.max(10, brushSize * 1.5) : brushSize,
        eraser: tool === "eraser" ? true : undefined,
        points: [pt.x, pt.y],
      };
    } else if (tool === "line") {
      activeOpRef.current = {
        kind: "line",
        color,
        size: brushSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      };
    } else if (tool === "rect") {
      activeOpRef.current = {
        kind: "rect",
        color,
        size: brushSize,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        filled: shapeFilled || undefined,
      };
    } else if (tool === "ellipse") {
      activeOpRef.current = {
        kind: "ellipse",
        color,
        size: brushSize,
        cx: pt.x,
        cy: pt.y,
        rx: 1,
        ry: 1,
        filled: shapeFilled || undefined,
      };
    }

    setPreviewTick((t) => t + 1);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      disabled ||
      !pointerDownRef.current ||
      activePointerIdRef.current !== e.pointerId ||
      !activeOpRef.current ||
      !startPointRef.current
    ) {
      return;
    }
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const cur = activeOpRef.current;

    if (cur.kind === "stroke") {
      const pts = cur.points;
      const lastX = pts[pts.length - 2]!;
      const lastY = pts[pts.length - 1]!;
      const distSq = (pt.x - lastX) ** 2 + (pt.y - lastY) ** 2;
      // Keep strokes silk-smooth while respecting both 1180-coord cap & 60KB JSON payload cap!
      const estActiveStrokeBytes = 90 + pts.length * 4.6;
      const fitsByteBudget =
        currentPayloadBytes + estActiveStrokeBytes + 12 <= CLIENT_SAFE_DRAWING_BYTES;
      if (distSq >= 9 && pts.length < 1180 && fitsByteBudget) {
        pts.push(pt.x, pt.y);
        const now = performance.now();
        const prevSfx = lastStrokeSfxRef.current;
        const movedSinceSfx = Math.hypot(pt.x - prevSfx.x, pt.y - prevSfx.y);
        const minMs = cur.eraser ? 120 : 100;
        if (movedSinceSfx >= 20 && now - prevSfx.at >= minMs) {
          lastStrokeSfxRef.current = { x: pt.x, y: pt.y, at: now };
          if (cur.eraser) soundEngine.playErase();
          else soundEngine.playPencilStroke();
        }
        setPreviewTick((t) => t + 1);
      }
    } else if (cur.kind === "line") {
      cur.x2 = pt.x;
      cur.y2 = pt.y;
      setPreviewTick((t) => t + 1);
    } else if (cur.kind === "rect") {
      cur.w = pt.x - startPointRef.current.x;
      cur.h = pt.y - startPointRef.current.y;
      setPreviewTick((t) => t + 1);
    } else if (cur.kind === "ellipse") {
      const sx = startPointRef.current.x;
      const sy = startPointRef.current.y;
      cur.cx = Math.round((sx + pt.x) / 2);
      cur.cy = Math.round((sy + pt.y) / 2);
      cur.rx = Math.max(1, Math.round(Math.abs(pt.x - sx) / 2));
      cur.ry = Math.max(1, Math.round(Math.abs(pt.y - sy) / 2));
      setPreviewTick((t) => t + 1);
    }
  };

  const commitActiveOp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerDownRef.current || activePointerIdRef.current !== e.pointerId) return;
    pointerDownRef.current = false;
    activePointerIdRef.current = null;
    startPointRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }
    const finished = activeOpRef.current;
    activeOpRef.current = null;
    if (disabled || !finished) {
      setPreviewTick((t) => t + 1);
      return;
    }

    // Final exact serialized byte-budget guard so DONE! never fails server 60KB Zod validation
    let opToCommit: SketchOp = finished;
    let candidate = [...myOps, opToCommit];
    if (
      opToCommit.kind === "stroke" &&
      JSON.stringify(buildCurrentDrawing(candidate)).length > SKETCH_MAX_DRAWING_BYTES
    ) {
      const trimmedPts = [...opToCommit.points];
      while (
        trimmedPts.length > 2 &&
        JSON.stringify(
          buildCurrentDrawing([...myOps, { ...opToCommit, points: trimmedPts }])
        ).length > SKETCH_MAX_DRAWING_BYTES
      ) {
        trimmedPts.splice(-2, 2);
      }
      opToCommit = { ...opToCommit, points: trimmedPts };
      candidate = [...myOps, opToCommit];
    }

    if (JSON.stringify(buildCurrentDrawing(candidate)).length <= SKETCH_MAX_DRAWING_BYTES) {
      if (opToCommit.kind === "line" || opToCommit.kind === "rect" || opToCommit.kind === "ellipse") {
        soundEngine.playPencilStroke();
      }
      pushOpsSnapshot(candidate);
    } else {
      setPreviewTick((t) => t + 1);
    }
  };

  const selectTool = (nextTool: SketchToolId) => {
    if (tool !== "eyedropper") {
      prevDrawToolRef.current = tool;
    }
    soundEngine.playBrushClick();
    setTool(nextTool);
  };

  const canSubmit = !disabled && myOps.length >= 1;
  const isShapeTool = tool === "rect" || tool === "ellipse";

  const renderPaletteBlock = (compact = false) => (
    <div className="space-y-2">
      {/* 18 Curated Swatches */}
      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
          <span>Studio Colors</span>
          <label
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-oat-300 bg-white px-2 py-0.5 text-[10px] font-bold normal-case text-espresso hover:bg-oat-100"
            title="Pick any custom color"
          >
            <span
              className="h-3 w-3 rounded-full border border-espresso/30"
              style={{ backgroundColor: color }}
            />
            Custom
            <input
              type="color"
              aria-label="Custom color picker"
              value={color}
              onChange={(e) => selectColor(e.target.value)}
              disabled={disabled}
              className="sr-only"
            />
          </label>
        </div>
        <div
          className={`grid gap-1.5 ${
            compact ? "grid-cols-9" : "grid-cols-6 sm:grid-cols-9 lg:grid-cols-6 short:grid-cols-6"
          }`}
        >
          {SKETCH_PALETTE_SWATCHES.map((swatch) => {
            const active = color.toUpperCase() === swatch.toUpperCase();
            const label = SWATCH_NAMES[swatch] ?? swatch;
            return (
              <button
                key={swatch}
                type="button"
                disabled={disabled}
                aria-label={`Color ${label}`}
                aria-pressed={active}
                title={label}
                onClick={() => {
                  selectColor(swatch);
                  if (tool === "eraser") setTool("pen");
                }}
                style={{ backgroundColor: swatch }}
                className={`h-7 w-full rounded-xl border-2 transition ${
                  active
                    ? "scale-105 border-espresso ring-2 ring-amberwarm-400"
                    : "border-espresso/20 hover:scale-105"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Dynamic Recent Colors Row */}
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
          Recent
        </span>
        <div className="flex flex-1 items-center gap-1">
          {recentColors.map((rc) => {
            const active = color.toUpperCase() === rc.toUpperCase();
            return (
              <button
                key={rc}
                type="button"
                disabled={disabled}
                aria-label={`Recent color ${rc}`}
                title={`Recent: ${rc}`}
                onClick={() => {
                  selectColor(rc);
                  if (tool === "eraser") setTool("pen");
                }}
                style={{ backgroundColor: rc }}
                className={`h-5 w-5 rounded-full border-2 transition ${
                  active ? "scale-110 border-espresso ring-2 ring-amberwarm-400" : "border-espresso/25"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* 5 Brush Size Dots + Slider */}
      <div className="rounded-2xl border border-oat-300 bg-oat-100/80 p-2">
        <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
          <span>Brush Size</span>
          <span className="font-mono text-espresso">{brushSize}px</span>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-1">
          {SKETCH_BRUSH_SIZES.map((sz) => {
            const active = Math.abs(brushSize - sz) <= 1;
            const visualDot = Math.max(6, Math.min(22, Math.round(sz * 0.62)));
            return (
              <button
                key={sz}
                type="button"
                disabled={disabled}
                aria-label={`Brush size ${sz} pixels`}
                aria-pressed={active}
                title={`Brush ${sz}px`}
                onClick={() => {
                  soundEngine.playBrushClick();
                  setBrushSize(sz);
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-xl border transition ${
                  active
                    ? "border-espresso bg-amberwarm-100 shadow-sm"
                    : "border-oat-300 bg-white hover:bg-oat-200"
                }`}
              >
                <span
                  className="rounded-full bg-espresso"
                  style={{ width: visualDot, height: visualDot }}
                />
              </button>
            );
          })}
        </div>
        <input
          type="range"
          min={2}
          max={48}
          value={brushSize}
          disabled={disabled}
          aria-label="Brush thickness slider"
          onChange={(e) => setBrushSize(Number(e.target.value))}
          className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#3B2B26]"
        />
      </div>
    </div>
  );

  const renderToolsBlock = (compact = false) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
        <span>Drawing Tools</span>
        <span className="font-mono text-[9.5px]">
          {myOps.length} stroke{myOps.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Labeled Tool Grid with Keyboard Shortcuts (Fixes Flaw #2!) */}
      <div className={`grid gap-1.5 ${compact ? "grid-cols-4" : "grid-cols-4 lg:grid-cols-2 short:grid-cols-2"}`}>
        {TOOL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              aria-label={`${item.name} (${item.shortcut})`}
              aria-pressed={active}
              title={`${item.name} (${item.shortcut})`}
              onClick={() => selectTool(item.id)}
              className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 text-left text-[11px] font-extrabold transition ${
                active
                  ? "border-espresso bg-espresso text-oat-50 shadow-sm"
                  : "border-oat-300 bg-white text-espresso hover:bg-amberwarm-100"
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.name}</span>
              </span>
              <kbd
                className={`hidden rounded px-1 py-0.5 font-mono text-[9px] sm:inline-block ${
                  active ? "bg-white/20 text-[#FDE68A]" : "bg-oat-200 text-espresso-muted"
                }`}
              >
                {item.shortcut}
              </kbd>
            </button>
          );
        })}

        {/* Onion-Skin Toggle (for Animation & Complement modes) */}
        {hasOnionSkin && (
          <button
            type="button"
            disabled={disabled}
            aria-label="Onion Skin Ghosting (H)"
            aria-pressed={onionSkinOn}
            title="Toggle Onion-Skin ghosting (H)"
            onClick={() => {
              soundEngine.playBrushClick();
              setOnionSkinOn((v) => !v);
            }}
            className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 text-left text-[11px] font-extrabold transition ${
              onionSkinOn
                ? "border-sage-500 bg-sage-100 text-sage-700"
                : "border-oat-300 bg-white text-espresso hover:bg-oat-100"
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Onion</span>
            </span>
            <kbd className="hidden rounded bg-black/10 px-1 py-0.5 font-mono text-[9px] sm:inline-block">
              H
            </kbd>
          </button>
        )}
      </div>

      {/* Outline vs Filled pill for Rect / Ellipse */}
      {isShapeTool && (
        <div className="flex items-center gap-1 rounded-xl border border-oat-300 bg-oat-100 p-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playBrushClick();
              setShapeFilled(false);
            }}
            aria-pressed={!shapeFilled}
            className={`flex-1 rounded-lg py-1 text-[11px] font-extrabold transition ${
              !shapeFilled ? "bg-espresso text-oat-50 shadow-sm" : "text-espresso-soft hover:bg-white"
            }`}
          >
            Outline
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playBrushClick();
              setShapeFilled(true);
            }}
            aria-pressed={shapeFilled}
            className={`flex-1 rounded-lg py-1 text-[11px] font-extrabold transition ${
              shapeFilled ? "bg-espresso text-oat-50 shadow-sm" : "text-espresso-soft hover:bg-white"
            }`}
          >
            Filled
          </button>
        </div>
      )}

      {/* History & Utility Row: Undo / Redo / Clear / Save PNG */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          disabled={!canUndo}
          onClick={handleUndo}
          aria-label="Undo (Ctrl+Z)"
          title="Undo (Ctrl+Z)"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-oat-300 bg-white py-1.5 text-[10px] font-extrabold text-espresso transition hover:bg-oat-100 disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>Undo</span>
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={handleRedo}
          aria-label="Redo (Ctrl+Y)"
          title="Redo (Ctrl+Y)"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-oat-300 bg-white py-1.5 text-[10px] font-extrabold text-espresso transition hover:bg-oat-100 disabled:opacity-40"
        >
          <Redo2 className="h-3.5 w-3.5" />
          <span>Redo</span>
        </button>
        <button
          type="button"
          disabled={disabled || myOps.length === 0}
          onClick={handleClear}
          aria-label="Clear Canvas"
          title="Clear your strokes (undoable with Ctrl+Z)"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-oat-300 bg-white py-1.5 text-[10px] font-extrabold text-terracotta-700 transition hover:bg-terracotta-100 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadPng}
          aria-label="Download PNG"
          title="Download drawing as PNG"
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-oat-300 bg-white py-1.5 text-[10px] font-extrabold text-sage-700 transition hover:bg-sage-100"
        >
          <Download className="h-3.5 w-3.5" />
          <span>PNG</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="sketch-studio flex min-h-0 flex-1 flex-col gap-2 lg:flex-row lg:items-start short:flex-row short:items-start">
      {/* SPIRAL SKETCHBOOK CANVAS STAGE */}
      <div className="flex min-w-0 flex-1 flex-col items-center">
        <div
          data-tour="sr-canvas"
          className="relative w-full max-w-[820px] rounded-3xl border-2 border-[#CBB394] bg-[#EFE3CF] p-2 pt-5 shadow-cozy sm:p-3 sm:pt-6 short:max-w-[calc((100dvh-148px)*1.6)] short:rounded-2xl short:p-1.5 short:pt-4"
        >
          {/* Spiral Notebook Binding Rings along the top edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-1 flex items-center justify-around sm:inset-x-8 short:top-0.5"
          >
            {Array.from({ length: 12 }).map((_, i) => (
              <span
                key={i}
                className="flex flex-col items-center"
              >
                <span className="h-3.5 w-2 rounded-full border-2 border-[#4A3730] bg-gradient-to-b from-[#E4D1B5] to-[#8C7060] shadow-sm short:h-2.5 short:w-1.5" />
                <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-[#3B2B26]/55 short:h-1 short:w-1" />
              </span>
            ))}
          </div>

          {/* Crisp 800×500 Drawing Surface */}
          <div className="relative overflow-hidden rounded-2xl border-2 border-[#D4BC9B] bg-[#FFFDF8] shadow-inner">
            <canvas
              ref={canvasRef}
              width={SKETCH_CANVAS_WIDTH}
              height={SKETCH_CANVAS_HEIGHT}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={commitActiveOp}
              onPointerCancel={commitActiveOp}
              style={{ touchAction: "none" }}
              aria-label="Draw Chain drawing canvas"
              className={`block aspect-[8/5] w-full select-none ${
                disabled
                  ? "cursor-not-allowed opacity-90"
                  : tool === "eyedropper"
                    ? "cursor-crosshair"
                    : tool === "fill"
                      ? "cursor-cell"
                      : "cursor-crosshair"
              }`}
            />

            {/* Subtle status pill inside top-right corner of sketchbook */}
            <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-1.5">
              {hasOnionSkin && onionSkinOn && (
                <span className="rounded-full border border-sage-300 bg-sage-100/95 px-2 py-0.5 text-[10px] font-extrabold text-sage-700 shadow-sm">
                  Onion-Skin ON
                </span>
              )}
              {(remainingOpBudget <= 25 || isNearByteLimit) && (
                <span className="rounded-full border border-terracotta-500 bg-terracotta-100 px-2 py-0.5 text-[10px] font-extrabold text-terracotta-700 shadow-sm">
                  {isAtByteLimit || remainingOpBudget === 0
                    ? "Ink full — ready for DONE!"
                    : isNearByteLimit
                      ? `Ink ${Math.round((currentPayloadBytes / SKETCH_MAX_DRAWING_BYTES) * 100)}% full`
                      : `${remainingOpBudget} strokes left`}
                </span>
              )}
            </div>
          </div>

          {/* Bottom Canvas Action Bar: Active Tool Summary + Gated DONE! Button */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 short:mt-1.5">
            {/* Active Tool Readout */}
            <div className="flex items-center gap-2 text-xs font-bold text-espresso-soft short:text-[11px]">
              <span
                className="h-4 w-4 shrink-0 rounded-full border border-espresso/30 shadow-sm"
                style={{ backgroundColor: tool === "eraser" ? SKETCH_DEFAULT_BG : color }}
              />
              <span>
                <strong className="text-espresso">
                  {TOOL_ITEMS.find((t) => t.id === tool)?.name ?? "Pen"}
                </strong>{" "}
                · {brushSize}px
              </span>
              <span className="hidden text-[11px] text-espresso-muted xl:inline">
                · Keys: B/E/G/L/R/O/I · Ctrl+Z Undo
              </span>
            </div>

            {/* Gated DONE! Button (Prevents Accidental Blank Skips!) */}
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => onSubmit(buildCurrentDrawing())}
              className="ml-auto inline-flex items-center gap-1.5 rounded-2xl bg-sage-500 px-5 py-2 font-display text-sm font-bold text-white shadow-sm transition hover:bg-sage-700 disabled:cursor-not-allowed disabled:bg-oat-300 disabled:text-espresso-muted short:px-3.5 short:py-1.5 short:text-xs"
            >
              <CheckCircle2 className="h-4 w-4" />
              {disabled
                ? "Sketch Locked In ✓"
                : myOps.length === 0
                  ? baseOps.length > 0
                    ? "Add 1 Stroke to Finish"
                    : "Draw 1 Stroke to Finish"
                  : submitLabel}
            </button>
          </div>
        </div>
      </div>

      {/* UNIFIED RESPONSIVE TOOLS & COLORS DOCK (Side dock on desktop & mobile landscape, collapsible bar on portrait!) */}
      <aside
        data-tour="sr-tools"
        className="flex w-full shrink-0 flex-col gap-2.5 rounded-3xl border-2 border-oat-300 bg-oat-50 p-2.5 shadow-sm lg:w-72 lg:p-3 short:max-h-[calc(100dvh-112px)] short:w-64 short:overflow-y-auto short:rounded-2xl short:p-2"
      >
        {/* Mobile Portrait Collapsible Bar Header (Hidden on desktop lg+ and landscape short:) */}
        <div className="flex items-center justify-between gap-1.5 lg:hidden short:hidden">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Toggle Drawing Tools panel"
              aria-expanded={mobileDrawer === "tools"}
              onClick={() => setMobileDrawer((d) => (d === "tools" ? "none" : "tools"))}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition ${
                mobileDrawer === "tools"
                  ? "border-espresso bg-espresso text-oat-50"
                  : "border-oat-300 bg-white text-espresso"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              Tools
            </button>
            <button
              type="button"
              aria-label="Toggle Colors and Brush Size panel"
              aria-expanded={mobileDrawer === "colors"}
              onClick={() => setMobileDrawer((d) => (d === "colors" ? "none" : "colors"))}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition ${
                mobileDrawer === "colors"
                  ? "border-espresso bg-espresso text-oat-50"
                  : "border-oat-300 bg-white text-espresso"
              }`}
            >
              <span
                className="h-3.5 w-3.5 rounded-full border border-black/25"
                style={{ backgroundColor: color }}
              />
              Colors &amp; Size
            </button>
          </div>

          <div className="flex items-center gap-1">
            {hasOnionSkin && (
              <button
                type="button"
                aria-label="Toggle Onion Skin (H)"
                aria-pressed={onionSkinOn}
                onClick={() => {
                  soundEngine.playBrushClick();
                  setOnionSkinOn((v) => !v);
                }}
                className={`rounded-xl border px-2 py-1.5 text-[11px] font-extrabold ${
                  onionSkinOn
                    ? "border-sage-500 bg-sage-100 text-sage-700"
                    : "border-oat-300 bg-white text-espresso"
                }`}
              >
                Onion
              </button>
            )}
            <button
              type="button"
              disabled={!canUndo}
              onClick={handleUndo}
              aria-label="Undo (Ctrl+Z)"
              title="Undo (Ctrl+Z)"
              className="rounded-xl border border-oat-300 bg-white p-1.5 text-espresso disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={handleRedo}
              aria-label="Redo (Ctrl+Y)"
              title="Redo (Ctrl+Y)"
              className="rounded-xl border border-oat-300 bg-white p-1.5 text-espresso disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Portrait Expanded Drawer Body */}
        {mobileDrawer !== "none" && (
          <div className="border-t border-oat-200 pt-2 lg:hidden short:hidden">
            {mobileDrawer === "tools" ? renderToolsBlock(true) : renderPaletteBlock(true)}
          </div>
        )}

        {/* Desktop & Landscape Side Studio Dock */}
        <div className="hidden flex-col gap-3 lg:flex short:flex short:gap-2">
          {renderToolsBlock(false)}
          <div className="border-t border-oat-200 pt-2.5 short:pt-2">{renderPaletteBlock(false)}</div>
        </div>
      </aside>
    </div>
  );
}
