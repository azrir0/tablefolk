"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Flame, RotateCw, Scissors, Sparkles, X } from "lucide-react";
import {
  INGREDIENT_CATALOG,
  type CounterItem,
  type IngredientId,
} from "@tablefolk/game-bistro-pass";
import { Dialog } from "./Dialog";
import { KitchenMark } from "./KitchenArt";
import { soundEngine } from "@/lib/sound";

export type PrepGestureKind = "chop" | "stir" | "sizzle";

export function getPrepGestureKind(ingredientId: IngredientId): PrepGestureKind {
  switch (ingredientId) {
    case "tomato":
    case "basil":
    case "cheese":
    case "garlic":
      return "chop";
    case "egg":
    case "cream":
    case "berry":
    case "pasta":
      return "stir";
    case "mushroom":
    case "salmon":
    case "bread":
    case "cocoa":
    default:
      return "sizzle";
  }
}

export function getPrepGestureLabel(ingredientId: IngredientId): {
  kind: PrepGestureKind;
  stationName: string;
  shortPrompt: string;
  verb: string;
} {
  const meta = INGREDIENT_CATALOG[ingredientId];
  const kind = getPrepGestureKind(ingredientId);
  if (kind === "chop") {
    return {
      kind,
      stationName: "Oak Cutting Board",
      shortPrompt: `Slash across 3× to ${meta.prepVerb}`,
      verb: meta.prepVerb,
    };
  }
  if (kind === "stir") {
    return {
      kind,
      stationName: ingredientId === "pasta" ? "Simmer Pot" : "Ceramic Mixing Bowl",
      shortPrompt: `Stir in circles to ${meta.prepVerb}`,
      verb: meta.prepVerb,
    };
  }
  return {
    kind,
    stationName: "Cast-Iron Skillet",
    shortPrompt: `Scrub back & forth to ${meta.prepVerb}`,
    verb: meta.prepVerb,
  };
}

interface TrailPoint {
  x: number;
  y: number;
  t: number;
}

interface SlashLine {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface SparkParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: string;
}

interface ChefPassPrepPadProps {
  item: CounterItem;
  autoPlateAfter?: boolean;
  onComplete: (itemId: string) => void;
  onCancel: () => void;
}

const CHOPS_REQUIRED = 3;
const STIR_RADIANS_REQUIRED = Math.PI * 3.8; // ~1.9 full brisk circles (~0.9s)
const SCRUB_PX_REQUIRED = 420; // ~0.9s of brisk pan scrubbing

export function ChefPassPrepPad({
  item,
  autoPlateAfter = false,
  onComplete,
  onCancel,
}: ChefPassPrepPadProps) {
  const meta = INGREDIENT_CATALOG[item.ingredientId];
  const gestureInfo = getPrepGestureLabel(item.ingredientId);
  const kind = gestureInfo.kind;

  const [progress, setProgress] = useState(0); // 0..1
  const [chopCount, setChopCount] = useState(0);
  const [done, setDone] = useState(false);
  const [activePointer, setActivePointer] = useState(false);
  const [trail, setTrail] = useState<TrailPoint[]>([]);
  const [slashes, setSlashes] = useState<SlashLine[]>([]);
  const [sparks, setSparks] = useState<SparkParticle[]>([]);
  const [itemJitter, setItemJitter] = useState({ x: 0, y: 0, rot: 0, scale: 1 });

  const padRef = useRef<HTMLDivElement | null>(null);
  const completionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const completedRef = useRef(false);
  const progressRef = useRef(0);
  const pointerDownRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  // Chop gesture state
  const chopCountRef = useRef(0);
  const chopSideRef = useRef<number>(0); // -1, 0, +1 across center band
  const chopStrokeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastChopMsRef = useRef(0);

  // Stir gesture state
  const lastAngleRef = useRef<number | null>(null);
  const stirAccumRef = useRef(0);
  const lastWhiskSoundAtRef = useRef(0);
  const spinDegRef = useRef(0);

  // Sizzle gesture state
  const scrubDistRef = useRef(0);
  const lastSizzleSoundAtRef = useRef(0);
  const lastScrubSignRef = useRef(0);

  const nextFxIdRef = useRef(1);

  const spawnSparks = useCallback((x: number, y: number, count: number, colors: string[]) => {
    const created: SparkParticle[] = [];
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.7;
      const dist = 26 + Math.random() * 34;
      created.push({
        id: nextFxIdRef.current++,
        x,
        y,
        dx: Math.cos(ang) * dist,
        dy: Math.sin(ang) * dist,
        color: colors[i % colors.length]!,
      });
    }
    setSparks((prev) => [...prev.slice(-18), ...created]);
    const ids = new Set(created.map((p) => p.id));
    setTimeout(() => {
      setSparks((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 420);
  }, []);

  const finishPrep = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    progressRef.current = 1;
    setProgress(1);
    setDone(true);
    soundEngine.playOvenDing();
    completionTimer.current = setTimeout(() => {
      onComplete(item.id);
    }, 210);
  }, [item.id, onComplete]);

  useEffect(() => () => clearTimeout(completionTimer.current), []);

  // Fade pointer trail smoothly
  useEffect(() => {
    if (trail.length === 0) return;
    const timer = setInterval(() => {
      const cutoff = performance.now() - 260;
      setTrail((prev) => prev.filter((p) => p.t >= cutoff));
    }, 50);
    return () => clearInterval(timer);
  }, [trail.length]);

  const toLocal = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return { x: 140, y: 110, w: 280, h: 220 };
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (completedRef.current || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDownRef.current = true;
    setActivePointer(true);

    const pt = toLocal(e);
    lastPtRef.current = { x: pt.x, y: pt.y };
    chopStrokeStartRef.current = { x: pt.x, y: pt.y };
    const cx = pt.w / 2;
    const cy = pt.h / 2;
    chopSideRef.current = Math.sign(pt.x - cx) || Math.sign(pt.y - cy);
    lastAngleRef.current = Math.atan2(pt.y - cy, pt.x - cx);
    setTrail([{ x: pt.x, y: pt.y, t: performance.now() }]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || !pointerDownRef.current || completedRef.current) return;
    e.preventDefault();
    const pt = toLocal(e);
    const prev = lastPtRef.current ?? { x: pt.x, y: pt.y };
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    const stepDist = Math.hypot(dx, dy);
    if (stepDist < 2) return;

    const now = performance.now();
    const cx = pt.w / 2;
    const cy = pt.h / 2;
    lastPtRef.current = { x: pt.x, y: pt.y };
    setTrail((t) => [...t.slice(-16), { x: pt.x, y: pt.y, t: now }]);

    if (kind === "chop") {
      // Detect crisp crossing through the center ingredient zone along either axis
      const distFromCenter = Math.hypot(pt.x - cx, pt.y - cy);
      const start = chopStrokeStartRef.current ?? prev;
      const strokeSpan = Math.hypot(pt.x - start.x, pt.y - start.y);
      const relX = pt.x - cx;
      const relY = pt.y - cy;
      // Project onto primary stroke direction from stroke start
      const dominantAxis =
        Math.abs(pt.x - start.x) >= Math.abs(pt.y - start.y) ? relX : relY;
      const currentSide = dominantAxis > 16 ? 1 : dominantAxis < -16 ? -1 : 0;

      if (
        currentSide !== 0 &&
        chopSideRef.current !== 0 &&
        currentSide !== chopSideRef.current &&
        strokeSpan >= 42 &&
        distFromCenter < Math.min(pt.w, pt.h) * 0.48 &&
        now - lastChopMsRef.current >= 105
      ) {
        lastChopMsRef.current = now;
        chopSideRef.current = currentSide;
        chopCountRef.current += 1;
        const count = chopCountRef.current;
        setChopCount(count);

        const nextProg = Math.min(1, count / CHOPS_REQUIRED);
        progressRef.current = nextProg;
        setProgress(nextProg);

        soundEngine.playKitchenChop(count);

        const slashId = nextFxIdRef.current++;
        setSlashes((prevSlashes) => [
          ...prevSlashes.slice(-4),
          {
            id: slashId,
            x1: start.x,
            y1: start.y,
            x2: pt.x,
            y2: pt.y,
          },
        ]);
        setTimeout(() => {
          setSlashes((prevSlashes) => prevSlashes.filter((s) => s.id !== slashId));
        }, 380);

        const sparkColors =
          item.ingredientId === "tomato"
            ? ["#E5573D", "#FFBF4E", "#FFF9E8"]
            : item.ingredientId === "basil"
              ? ["#62974E", "#9CC9A8", "#FFF9E8"]
              : ["#FFBF4E", "#FFF9E8", "#E4D1B5"];
        spawnSparks(cx, cy, 6, sparkColors);

        setItemJitter({
          x: (Math.random() - 0.5) * 14,
          y: (Math.random() - 0.5) * 8,
          rot: (count % 2 === 0 ? 1 : -1) * 11,
          scale: 0.9,
        });
        setTimeout(() => {
          setItemJitter({ x: 0, y: 0, rot: 0, scale: 1 });
        }, 120);

        chopStrokeStartRef.current = { x: pt.x, y: pt.y };

        if (count >= CHOPS_REQUIRED) {
          finishPrep();
        }
      } else if (currentSide !== 0 && chopSideRef.current === 0) {
        chopSideRef.current = currentSide;
        chopStrokeStartRef.current = { x: pt.x, y: pt.y };
      }
    } else if (kind === "stir") {
      // Track continuous circular motion around the center bowl/pot
      const radius = Math.hypot(pt.x - cx, pt.y - cy);
      if (radius >= 14) {
        const angle = Math.atan2(pt.y - cy, pt.x - cx);
        if (lastAngleRef.current !== null) {
          let delta = angle - lastAngleRef.current;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          // Cap per-event jump to prevent wrap glitches
          const clamped = Math.max(-0.9, Math.min(0.9, delta));
          stirAccumRef.current += Math.abs(clamped);
          spinDegRef.current += (clamped * 180) / Math.PI;

          const nextProg = Math.min(1, stirAccumRef.current / STIR_RADIANS_REQUIRED);
          progressRef.current = nextProg;
          setProgress(nextProg);

          setItemJitter({
            x: Math.cos(angle) * 5,
            y: Math.sin(angle) * 5,
            rot: spinDegRef.current * 0.65,
            scale: 1 + nextProg * 0.08,
          });

          if (stirAccumRef.current - lastWhiskSoundAtRef.current >= 1.75) {
            lastWhiskSoundAtRef.current = stirAccumRef.current;
            soundEngine.playKitchenWhisk(nextProg);
            spawnSparks(pt.x, pt.y, 4, ["#FFF9E8", "#FFBF4E", "#9CC9A8"]);
          }

          if (nextProg >= 1) {
            finishPrep();
          }
        }
        lastAngleRef.current = angle;
      }
    } else {
      // Sizzle: rapid back-and-forth pan scrubbing / tossing
      const sign = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : Math.sign(dy);
      const reversalBonus =
        sign !== 0 && lastScrubSignRef.current !== 0 && sign !== lastScrubSignRef.current
          ? 24
          : 0;
      if (sign !== 0) lastScrubSignRef.current = sign;

      scrubDistRef.current += Math.min(36, stepDist) + reversalBonus;
      const nextProg = Math.min(1, scrubDistRef.current / SCRUB_PX_REQUIRED);
      progressRef.current = nextProg;
      setProgress(nextProg);

      setItemJitter({
        x: Math.max(-14, Math.min(14, (pt.x - cx) * 0.2)),
        y: Math.max(-8, Math.min(8, (pt.y - cy) * 0.14)),
        rot: (dx * 0.5) % 14,
        scale: 1 + nextProg * 0.06,
      });

      if (scrubDistRef.current - lastSizzleSoundAtRef.current >= 95) {
        lastSizzleSoundAtRef.current = scrubDistRef.current;
        soundEngine.playKitchenSizzle(nextProg);
        spawnSparks(
          cx + (Math.random() - 0.5) * 44,
          cy + (Math.random() - 0.5) * 28,
          4,
          ["#FFBF4E", "#E5573D", "#FFF9E8"]
        );
      }

      if (nextProg >= 1) {
        finishPrep();
      }
    }
  };

  const handlePointerUp = () => {
    pointerDownRef.current = false;
    setActivePointer(false);
    lastPtRef.current = null;
    lastAngleRef.current = null;
    if (!completedRef.current) {
      setItemJitter((cur) => ({ ...cur, x: 0, y: 0, scale: 1 }));
    }
  };

  const pct = Math.round(progress * 100);
  const ringCircumference = 2 * Math.PI * 56;
  const ringOffset = ringCircumference * (1 - progress);

  const surfaceStyle =
    kind === "chop"
      ? "border-[#A97445] bg-[repeating-linear-gradient(90deg,#DFB887_0px,#DFB887_28px,#D6AA74_28px,#D6AA74_30px)]"
      : kind === "stir"
        ? "border-[#C7B398] bg-[radial-gradient(circle_at_center,#FFFBF2_0%,#F6E9D2_56%,#DFC8A6_100%)]"
        : "border-[#544743] bg-[radial-gradient(circle_at_center,#4B3E3B_0%,#332927_64%,#221B1A_100%)]";

  const trailPolyline = trail.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <Dialog label={gestureInfo.stationName} onClose={() => { if (!completedRef.current) onCancel(); }}>
      <div className="chef-pad w-full max-w-sm rounded-3xl bg-oat-50 p-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amberwarm-100 text-espresso shadow-sm">
              {kind === "chop" ? (
                <Scissors className="h-4 w-4 text-terracotta-700" />
              ) : kind === "stir" ? (
                <RotateCw className="h-4 w-4 text-sage-700" />
              ) : (
                <Flame className="h-4 w-4 text-terracotta-500" />
              )}
            </span>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-espresso-muted">
                {gestureInfo.stationName}
              </div>
              <h3 className="font-display text-base font-extrabold leading-tight text-espresso">
                {meta.prepVerb} {meta.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={done}
            onClick={onCancel}
            aria-label="Close prep station"
            className="rounded-xl bg-oat-200 p-1.5 text-espresso transition hover:bg-oat-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Tactile Gesture Pad */}
        <div
          ref={padRef}
          data-gesture={kind}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          style={{ touchAction: "none" }}
          className={`relative mt-3 flex h-56 w-full cursor-crosshair select-none items-center justify-center overflow-hidden rounded-3xl border-4 shadow-inner transition-transform ${surfaceStyle} ${
            activePointer && kind === "sizzle" ? "scale-[1.01]" : ""
          }`}
        >
          {/* Decorative Station Guide */}
          {kind === "chop" && (
            <div className="pointer-events-none absolute inset-4 rounded-2xl border-2 border-dashed border-espresso/20" />
          )}
          {kind === "stir" && (
            <div className="pointer-events-none absolute h-40 w-40 rounded-full border-4 border-oat-300/90 shadow-inner" />
          )}
          {kind === "sizzle" && (
            <div
              className="pointer-events-none absolute h-44 w-44 rounded-full border-4 border-[#635450] transition-all duration-150"
              style={{
                boxShadow: `inset 0 0 ${16 + progress * 28}px rgba(235, 130, 52, ${0.22 + progress * 0.55})`,
              }}
            />
          )}

          {/* Progress Ring */}
          <svg
            viewBox="0 0 128 128"
            className="pointer-events-none absolute h-36 w-36 -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="64"
              cy="64"
              r="56"
              fill="none"
              stroke={kind === "sizzle" ? "rgba(255,255,255,0.16)" : "rgba(59,43,38,0.14)"}
              strokeWidth="8"
            />
            <circle
              cx="64"
              cy="64"
              r="56"
              fill="none"
              stroke={done ? "#337355" : kind === "sizzle" ? "#FFBF4E" : "#EBB354"}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              style={{ transition: "stroke-dashoffset 80ms linear" }}
            />
          </svg>

          {/* Animated Motion Guide Hint (disappears once progress > 15%) */}
          {progress < 0.15 && !done && (
            <div
              className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
                kind === "sizzle" ? "text-amberwarm-100/80" : "text-espresso/55"
              }`}
            >
              {kind === "chop" && (
                <div className="flex items-center gap-12 text-xs font-black tracking-widest animate-pulse">
                  <span>← SLASH</span>
                  <span>SLASH →</span>
                </div>
              )}
              {kind === "stir" && (
                <div className="h-32 w-32 animate-spin rounded-full border-2 border-dashed border-espresso/30" />
              )}
              {kind === "sizzle" && (
                <div className="mt-28 rounded-full bg-black/35 px-3 py-0.5 text-[11px] font-black text-amberwarm-100 animate-pulse">
                  ← SCRUB &amp; SIZZLE →
                </div>
              )}
            </div>
          )}

          {/* Ingredient Token in Center */}
          <div
            className="pointer-events-none relative z-10 flex flex-col items-center justify-center"
            style={{
              transform: `translate3d(${itemJitter.x}px, ${itemJitter.y}px, 0) rotate(${itemJitter.rot}deg) scale(${itemJitter.scale})`,
              transition: activePointer ? "transform 45ms linear" : "transform 160ms ease-out",
            }}
          >
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-full border-2 shadow-md ${
                done
                  ? "border-sage-500 bg-sage-100"
                  : kind === "sizzle"
                    ? "border-amberwarm-400/70 bg-oat-50/95"
                    : "border-oat-300 bg-oat-50/95"
              }`}
            >
              <span className="text-5xl leading-none">
                <KitchenMark symbol={meta.emoji} label={meta.name} />
              </span>
            </div>
            {done && (
              <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-sage-500 px-2.5 py-0.5 text-xs font-black text-white shadow-sm">
                <Check className="h-3.5 w-3.5 stroke-[3]" /> {meta.preppedLabel}!
              </span>
            )}
          </div>

          {/* Live Finger/Mouse Motion Trail + Knife Slash Lines */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full z-20" aria-hidden="true">
            {trail.length >= 2 && (
              <polyline
                points={trailPolyline}
                fill="none"
                stroke={
                  kind === "chop"
                    ? "rgba(255,255,255,0.9)"
                    : kind === "stir"
                      ? "rgba(235,179,84,0.85)"
                      : "rgba(255,155,70,0.85)"
                }
                strokeWidth={kind === "chop" ? 6 : 8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {slashes.map((s) => (
              <line
                key={s.id}
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="#FFFFFF"
                strokeWidth="5"
                strokeLinecap="round"
                opacity="0.95"
              />
            ))}
          </svg>

          {/* Juicy Sparks / Droplets */}
          {sparks.map((sp) => (
            <span
              key={sp.id}
              className="animate-bp-spark pointer-events-none absolute z-30 h-2.5 w-2.5 rounded-full"
              style={
                {
                  left: sp.x,
                  top: sp.y,
                  backgroundColor: sp.color,
                  "--dx": `${sp.dx}px`,
                  "--dy": `${sp.dy}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Footer Instruction & Progress Meter */}
        <div className="chef-progress mt-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-espresso">
              {done
                ? autoPlateAfter
                  ? `${meta.preppedLabel}! Ready to Plate!`
                  : `${meta.preppedLabel}! Ready on your table!`
                : gestureInfo.shortPrompt}
            </div>
            <div className="text-[10.5px] font-semibold text-espresso-muted">
              {kind === "chop"
                ? `${Math.min(CHOPS_REQUIRED, chopCount)} / ${CHOPS_REQUIRED} clean slashes`
                : kind === "stir"
                  ? "Hold & swirl finger or mouse in circles"
                  : "Hold & rub back-and-forth across the skillet"}
            </div>
          </div>

          <span
            className={`shrink-0 inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-xs font-black ${
              done ? "bg-sage-500 text-white" : "bg-amberwarm-100 text-espresso"
            }`}
          >
            {done && <Sparkles className="h-3.5 w-3.5" />}
            <span role="progressbar" aria-label="Preparation" aria-valuenow={pct}>{pct}%</span>
          </span>
        </div>
        <button type="button" className="chef-tap-prep" disabled={done || activePointer} onClick={() => {
          const steps = kind === "chop" ? CHOPS_REQUIRED : 5;
          const count = Math.min(steps, Math.floor(progressRef.current * steps + .0001) + 1);
          const next = count / steps;
          if (kind === "chop") {
            chopCountRef.current = count;
            setChopCount(count);
            soundEngine.playKitchenChop(count);
          } else if (kind === "stir") {
            stirAccumRef.current = next * STIR_RADIANS_REQUIRED;
            soundEngine.playKitchenWhisk(next);
          } else {
            scrubDistRef.current = next * SCRUB_PX_REQUIRED;
            soundEngine.playKitchenSizzle(next);
          }
          progressRef.current = next;
          setProgress(next);
          if (count === steps) finishPrep();
        }}>
          {done ? "Ready" : `Tap to ${meta.prepVerb.toLowerCase()} instead`}
        </button>
      </div>
    </Dialog>
  );
}
