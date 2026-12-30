"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Hand,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import {
  INGREDIENT_CATALOG,
  MAX_COUNTER_SLOTS,
  type BistroClientAction,
  type BistroPrivateState,
  type BistroPublicPlayer,
  type BistroPublicState,
  type CounterItem,
  type IngredientId,
  type IngredientTone,
  type NeighborLaneSummary,
  type PassDirection,
} from "@tablefolk/game-bistro-pass";
import { KitchenMark } from "./KitchenArt";
import { ChefPassPrepPad, getPrepGestureKind } from "./ChefPassPrepPad";
import { Dialog } from "./Dialog";
import { soundEngine } from "@/lib/sound";

type DropZoneId = "left" | "right" | "plate" | "prep" | "compost";

interface TableItemPose {
  xPct: number; // 0..100 within tabletop
  yPct: number; // 0..100 within tabletop
  rotDeg: number;
  entering?: boolean;
  entryFromX?: number;
  entryFromY?: number;
}

interface ActiveDragState {
  itemId: string;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  tiltDeg: number;
  moved: boolean;
  hoverZone: DropZoneId | null;
}

interface FlyingGhost {
  id: number;
  emoji: string;
  name: string;
  startXPct: number;
  startYPct: number;
  flyX: string;
  flyY: string;
  flyRot: string;
}

export interface ChefPassTabletopProps {
  publicState: BistroPublicState;
  privateState: BistroPrivateState | null;
  myPlayer: BistroPublicPlayer;
  isSpectator: boolean;
  canPlay: boolean;
  leftLane: NeighborLaneSummary | null;
  rightLane: NeighborLaneSummary | null;
  leftRequest: IngredientId | null;
  rightRequest: IngredientId | null;
  lanePulse: { left: boolean; right: boolean };
  arrivalDirections: ReadonlyMap<string, "left" | "right" | "chute">;
  onAction: (action: BistroClientAction) => void;
  onNotice: (text: string, tone?: "good" | "warn" | "info") => void;
}

// Positions are relative to the free surface between the ticket, lanes and tools.
const TABLE_SPOTS = [25, 75].flatMap(y => [100 / 6, 50, 500 / 6].map(x => ({ x, y })));

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function timerBarTone(ratio: number): { bar: string; text: string; urgent: boolean } {
  if (ratio <= 0.25) return { bar: "bg-rose-600", text: "text-rose-700", urgent: true };
  if (ratio <= 0.5) return { bar: "bg-amberwarm-400", text: "text-amberwarm-600", urgent: false };
  return { bar: "bg-sage-500", text: "text-sage-700", urgent: false };
}

function coasterTone(tone: IngredientTone): string {
  switch (tone) {
    case "tomato":
      return "from-[#FFF8F5] to-[#FBEAE5] border-terracotta-500/45";
    case "herb":
      return "from-[#F7FBF8] to-[#E6F2EA] border-sage-500/40";
    case "gold":
      return "from-[#FFFDF5] to-[#FEF4DC] border-amberwarm-400/70";
    case "amber":
      return "from-[#FFFBF2] to-[#F2E6D2] border-amberwarm-400/60";
    case "salmon":
      return "from-[#FFF7F7] to-[#FFE7E5] border-rose-300";
    case "berry":
      return "from-[#FFF6F8] to-[#FCE4EA] border-rose-400/60";
    case "cocoa":
      return "from-[#FBF6F0] to-[#E9DBC9] border-espresso/35";
    case "earth":
    case "cream":
    default:
      return "from-[#FFFDF9] to-[#F5ECDE] border-oat-300";
  }
}

function pointInRect(
  px: number,
  py: number,
  rect: DOMRect | undefined,
  pad = 10
): boolean {
  if (!rect) return false;
  return (
    px >= rect.left - pad &&
    px <= rect.right + pad &&
    py >= rect.top - pad &&
    py <= rect.bottom + pad
  );
}

export function ChefPassTabletop({
  publicState,
  privateState,
  myPlayer,
  isSpectator,
  canPlay,
  leftLane,
  rightLane,
  leftRequest,
  rightRequest,
  lanePulse,
  arrivalDirections,
  onAction,
  onNotice,
}: ChefPassTabletopProps) {
  const tableRef = useRef<HTMLDivElement | null>(null);
  const leftZoneRef = useRef<HTMLDivElement | null>(null);
  const rightZoneRef = useRef<HTMLDivElement | null>(null);
  const plateZoneRef = useRef<HTMLDivElement | null>(null);
  const prepZoneRef = useRef<HTMLDivElement | null>(null);
  const compostZoneRef = useRef<HTMLDivElement | null>(null);

  const [poses, setPoses] = useState<Record<string, TableItemPose>>({});
  const [drag, setDrag] = useState<ActiveDragState | null>(null);
  const [prepItemId, setPrepItemId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const menuItem = myPlayer.counter.find(item => item.id === menuId);
  const [ghosts, setGhosts] = useState<FlyingGhost[]>([]);

  const dragSamplesRef = useRef<Array<{ x: number; y: number; t: number }>>([]);

  const ghostIdRef = useRef(1);

  useEffect(() => {
    if (!canPlay || !menuItem) setMenuId(null);
    if (!canPlay || (drag && !myPlayer.counter.some(item => item.id === drag.itemId))) setDrag(null);
  }, [canPlay, menuItem, drag, myPlayer.counter]);

  const activePrepItem = useMemo(
    () => (prepItemId ? myPlayer.counter.find((c) => c.id === prepItemId) ?? null : null),
    [myPlayer.counter, prepItemId]
  );

  // Close prep pad automatically if item disappeared, already prepped, or round paused
  useEffect(() => {
    if (!prepItemId) return;
    if (!canPlay || !activePrepItem || activePrepItem.prepped) {
      setPrepItemId(null);
    }
  }, [activePrepItem, canPlay, prepItemId]);

  // Synchronize organic non-overlapping tabletop poses with live counter items
  useLayoutEffect(() => {
    setPoses((prev) => {
      const next: Record<string, TableItemPose> = {};
      const currentIds = new Set(myPlayer.counter.map((c) => c.id));
      let changed = false;

      // Keep poses of existing items still on the table
      for (const [id, pose] of Object.entries(prev)) {
        if (currentIds.has(id)) {
          next[id] = pose;
        } else {
          changed = true;
        }
      }

      // Place any newly arrived items on the least crowded oak spot
      const newlyEntered: string[] = [];
      for (const item of myPlayer.counter) {
        if (next[item.id]) continue;
        changed = true;

        const existingPoints = Object.values(next);
        const h = hashString(item.id);
        let bestSpot = TABLE_SPOTS[h % TABLE_SPOTS.length]!;
        let bestMinDist = -1;

        for (let i = 0; i < TABLE_SPOTS.length; i++) {
          const spot = TABLE_SPOTS[(i + (h % TABLE_SPOTS.length)) % TABLE_SPOTS.length]!;
          let minDist = Infinity;
          for (const p of existingPoints) {
            const d = Math.hypot((spot.x - p.xPct) * 1.15, spot.y - p.yPct);
            if (d < minDist) minDist = d;
          }
          if (existingPoints.length === 0) {
            bestSpot = spot;
            break;
          }
          if (minDist > bestMinDist) {
            bestMinDist = minDist;
            bestSpot = spot;
          }
        }

        const rotDeg = (h % 7) - 3;
        const { x: targetX, y: targetY } = bestSpot;

        const from = arrivalDirections.get(item.id) ?? "chute";
        const entryFromX = from === "left" ? -8 : from === "right" ? 108 : targetX;
        const entryFromY = from === "chute" ? targetY - 12 : targetY;

        next[item.id] = {
          xPct: targetX,
          yPct: targetY,
          rotDeg,
          entering: true,
          entryFromX,
          entryFromY,
        };
        newlyEntered.push(item.id);
      }

      if (newlyEntered.length > 0) {
        // Trigger smooth glide from arrival edge to resting tabletop pose on next animation frame
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setPoses((cur) => {
              const settled = { ...cur };
              let anySettled = false;
              for (const id of newlyEntered) {
                const p = settled[id];
                if (p?.entering) {
                  settled[id] = { xPct: p.xPct, yPct: p.yPct, rotDeg: p.rotDeg };
                  anySettled = true;
                }
              }
              return anySettled ? settled : cur;
            });
          });
        });
      }

      return changed ? next : prev;
    });
  }, [myPlayer.counter, arrivalDirections]);

  const spawnGhost = useCallback(
    (item: CounterItem, startXPct: number, startYPct: number, zone: DropZoneId) => {
      const meta = INGREDIENT_CATALOG[item.ingredientId];
      const id = ghostIdRef.current++;
      const fly =
        zone === "left"
          ? { flyX: "-150px", flyY: "-8px", flyRot: "-24deg" }
          : zone === "right"
            ? { flyX: "150px", flyY: "-8px", flyRot: "24deg" }
            : zone === "plate"
              ? { flyX: "0px", flyY: "-95px", flyRot: "8deg" }
              : { flyX: "65px", flyY: "75px", flyRot: "32deg" };
      setGhosts((prev) => [
        ...prev.slice(-6),
        {
          id,
          emoji: meta.emoji,
          name: meta.name,
          startXPct,
          startYPct,
          ...fly,
        },
      ]);
      setTimeout(() => {
        setGhosts((prev) => prev.filter((g) => g.id !== id));
      }, 280);
    },
    []
  );

  const detectHoverZone = useCallback(
    (clientX: number, clientY: number): DropZoneId | null => {
      if (leftLane && pointInRect(clientX, clientY, leftZoneRef.current?.getBoundingClientRect(), 12)) {
        return "left";
      }
      if (rightLane && pointInRect(clientX, clientY, rightZoneRef.current?.getBoundingClientRect(), 12)) {
        return "right";
      }
      if (pointInRect(clientX, clientY, plateZoneRef.current?.getBoundingClientRect(), 12)) {
        return "plate";
      }
      if (pointInRect(clientX, clientY, prepZoneRef.current?.getBoundingClientRect(), 14)) {
        return "prep";
      }
      if (pointInRect(clientX, clientY, compostZoneRef.current?.getBoundingClientRect(), 14)) {
        return "compost";
      }
      return null;
    },
    [leftLane, rightLane]
  );

  const executeZoneAction = useCallback(
    (item: CounterItem, zone: DropZoneId, pose: TableItemPose) => {
      const meta = INGREDIENT_CATALOG[item.ingredientId];
      const selfStatus = privateState?.selfItemStatus[item.id] ?? "other";

      if (zone === "left" || zone === "right") {
        const lane = zone === "left" ? leftLane : rightLane;
        if (!lane) return;
        if (lane.isCounterFull) {
          soundEngine.playWrongBuzz();
          onNotice(
            `${firstName(lane.displayName)}'s table is FULL (6/6)! Wait or shout to clear!`,
            "warn"
          );
          return;
        }
        spawnGhost(item, pose.xPct, pose.yPct, zone);
        onAction({ type: "PASS_INGREDIENT", itemId: item.id, direction: zone });
        return;
      }

      if (zone === "plate") {
        if (selfStatus === "plate_ready") {
          spawnGhost(item, pose.xPct, pose.yPct, "plate");
          onAction({ type: "PLATE_INGREDIENT", itemId: item.id });
          return;
        }
        if (selfStatus === "needs_prep") {
          soundEngine.playItemDrop();
          setPrepItemId(item.id);
          return;
        }
        soundEngine.playWrongBuzz();
        onNotice(
          `${meta.name} isn't on your dish — flick ← or → to pass!`,
          "info"
        );
        return;
      }

      if (zone === "prep") {
        if (item.prepped) {
          soundEngine.playWrongBuzz();
          onNotice(`${meta.name} is already ${meta.preppedLabel}!`, "info");
          return;
        }
        soundEngine.playItemDrop();
        setPrepItemId(item.id);
        return;
      }

      if (zone === "compost") {
        spawnGhost(item, pose.xPct, pose.yPct, "compost");
        onAction({ type: "TRASH_INGREDIENT", itemId: item.id });
      }
    },
    [leftLane, onAction, onNotice, privateState, rightLane, spawnGhost]
  );

  const handleItemPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: CounterItem
  ) => {
    if (!canPlay || drag || !e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    soundEngine.playItemPickup();

    const now = performance.now();
    dragSamplesRef.current = [{ x: e.clientX, y: e.clientY, t: now }];
    setDrag({
      itemId: item.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      tiltDeg: 0,
      moved: false,
      hoverZone: null,
    });
  };

  const handleItemPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const moved = drag.moved || Math.hypot(dx, dy) > 7;

    const now = performance.now();
    const samples = dragSamplesRef.current;
    samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (samples.length > 2 && now - samples[0]!.t > 85) {
      samples.shift();
    }

    let vx = 0;
    if (samples.length >= 2) {
      const first = samples[0]!;
      const last = samples[samples.length - 1]!;
      const dt = Math.max(8, last.t - first.t);
      vx = (last.x - first.x) / dt;
    }

    const hoverZone = moved ? detectHoverZone(e.clientX, e.clientY) : null;
    const tiltDeg = Math.max(-16, Math.min(16, vx * 12));

    setDrag((cur) =>
      cur && cur.pointerId === e.pointerId
        ? { ...cur, dx, dy, moved, tiltDeg, hoverZone }
        : cur
    );
  };

  const handleItemPointerUp = (
    e: React.PointerEvent<HTMLDivElement>,
    item: CounterItem
  ) => {
    if (!drag || drag.pointerId !== e.pointerId || !canPlay) return;
    e.preventDefault();
    const currentDrag = drag;
    setDrag(null);

    const pose = poses[item.id] ?? { xPct: 50, yPct: 62, rotDeg: 0 };
    const selfStatus = privateState?.selfItemStatus[item.id] ?? "other";
    if (!currentDrag.moved) {
      if (!item.prepped && selfStatus === "needs_prep") {
        soundEngine.playItemDrop();
        setPrepItemId(item.id);
      } else {
        soundEngine.playBrushClick();
        setMenuId(item.id);
      }
      return;
    }

    // 2. Dropped directly over a spatial table zone
    const finalZone = detectHoverZone(e.clientX, e.clientY);
    if (finalZone) {
      executeZoneAction(item, finalZone, pose);
      return;
    }

    // 3. Fast Flick Velocity Detection (true Family Style flicking across the wood!)
    const samples = dragSamplesRef.current;
    let vx = 0;
    let vy = 0;
    if (samples.length >= 2) {
      const first = samples[0]!;
      const last = samples[samples.length - 1]!;
      const dt = Math.max(10, performance.now() - first.t);
      vx = (last.x - first.x) / dt;
      vy = (last.y - first.y) / dt;
    }

    if (
      leftLane &&
      vx < -0.48 &&
      currentDrag.dx < -38 &&
      Math.abs(vx) > Math.abs(vy) * 1.1
    ) {
      executeZoneAction(item, "left", pose);
      return;
    }
    if (
      rightLane &&
      vx > 0.48 &&
      currentDrag.dx > 38 &&
      Math.abs(vx) > Math.abs(vy) * 1.1
    ) {
      executeZoneAction(item, "right", pose);
      return;
    }
    if (
      vy < -0.55 &&
      currentDrag.dy < -44 &&
      Math.abs(vy) > Math.abs(vx) * 1.2 &&
      (selfStatus === "plate_ready" || selfStatus === "needs_prep")
    ) {
      executeZoneAction(item, "plate", pose);
      return;
    }

    // Snap to a free place, or swap positions. Never bury another ingredient.
    const rect = tableRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    const x = pose.xPct + currentDrag.dx * 100 / rect.width;
    const y = pose.yPct + currentDrag.dy * 100 / rect.height;
    const distance = (spot: typeof TABLE_SPOTS[number]) => Math.hypot(spot.x - x, spot.y - y);
    const dest = TABLE_SPOTS.reduce((best, spot) => distance(spot) < distance(best) ? spot : best);
    setPoses(prev => {
      const next = { ...prev };
      for (const [id, other] of Object.entries(prev)) {
        if (other.xPct === dest.x && other.yPct === dest.y) {
          next[id] = { ...other, xPct: pose.xPct, yPct: pose.yPct };
        }
      }
      next[item.id] = { ...pose, xPct: dest.x, yPct: dest.y };
      return next;
    });
    soundEngine.playItemDrop();
  };

  const handlePlateSlotTap = (
    ingredientId: IngredientId,
    filled: boolean,
    requiresPrep: boolean
  ) => {
    if (!canPlay || filled) return;
    const match = myPlayer.counter.find(c =>
      c.ingredientId === ingredientId && (!requiresPrep || c.prepped)
    );
    if (match) {
      executeZoneAction(match, "plate", poses[match.id] ?? { xPct: 50, yPct: 50, rotDeg: 0 });
      return;
    }
    const raw = myPlayer.counter.find(c => c.ingredientId === ingredientId && !c.prepped);
    if (raw) {
      soundEngine.playItemDrop();
      setPrepItemId(raw.id);
      return;
    }
    onAction({ type: "SHOUT", shoutKey: "need_ingredient", ingredientId });
  };

  const order = myPlayer.activeOrder;
  const orderRatio = Math.max(0, Math.min(1, order.remainingMs / Math.max(1, order.totalMs)));
  const orderSec = Math.max(0, Math.ceil(order.remainingMs / 1000));
  const timerStyle = timerBarTone(orderRatio);

  const draggingItem = drag ? myPlayer.counter.find((c) => c.id === drag.itemId) ?? null : null;
  const draggingSelfStatus = draggingItem
    ? privateState?.selfItemStatus[draggingItem.id] ?? "other"
    : "other";

  const hasAnyNeedsPrep = myPlayer.counter.some(
    (c) => privateState?.selfItemStatus[c.id] === "needs_prep"
  );

  const renderPassEdge = (
    direction: PassDirection,
    lane: NeighborLaneSummary
  ) => {
    const isLeft = direction === "left";
    const isHover = drag?.hoverZone === direction;
    const pulsing = isLeft ? lanePulse.left : lanePulse.right;
    const requested = isLeft ? leftRequest : rightRequest;
    const canSupply =
      requested && myPlayer.counter.some((item) => item.ingredientId === requested);
    const uniqueDirect = Array.from(new Set(lane.directNeeds));
    const uniqueChain = lane.chainNeeds.slice(0, 3);

    return (
      <div
        ref={isLeft ? leftZoneRef : rightZoneRef}
        data-pass-edge={direction}
        data-tour={isLeft ? "bp-pass" : undefined}
        data-request={canSupply && !lane.isCounterFull ? "available" : undefined}
        className={`absolute inset-y-0 z-10 flex w-[68px] flex-col justify-between p-1.5 transition-all duration-150 sm:w-[122px] sm:p-2.5 lg:w-[148px] short:w-[96px] short:p-1.5 ${
          isLeft
            ? "left-0 border-r-2 border-dashed border-[#8E5F34]/45"
            : "right-0 border-l-2 border-dashed border-[#8E5F34]/45"
        } ${
          isHover
            ? lane.isCounterFull
              ? "bg-rose-600/35 ring-2 ring-inset ring-rose-500"
              : isLeft
                ? "bg-terracotta-500/30 ring-2 ring-inset ring-terracotta-500"
                : "bg-sage-500/30 ring-2 ring-inset ring-sage-500"
            : lane.isCounterFull
              ? "bg-terracotta-500/15"
              : pulsing
                ? "bg-amberwarm-400/35"
                : "bg-[#C79B67]/35"
        }`}
      >
        {/* Neighbor Header */}
        <div className="space-y-1">
          <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="inline-flex min-w-0 items-center gap-0.5 text-[10px] font-black text-espresso sm:text-[11px]">
              {isLeft && <ArrowLeft className="h-3 w-3 shrink-0 text-terracotta-700" />}
              <span className="truncate">{firstName(lane.displayName)}</span>
              {!isLeft && <ArrowRight className="h-3 w-3 shrink-0 text-sage-700" />}
            </span>
            <span
              className={`w-fit shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-black ${
                lane.isCounterFull
                  ? "animate-pulse bg-terracotta-500 text-white"
                  : lane.counterCount >= 5
                    ? "bg-amberwarm-400 text-espresso"
                    : "bg-oat-50/85 text-espresso"
              }`}
            >
              {lane.isCounterFull ? "FULL" : `${lane.counterCount}/6`}
            </span>
          </div>

          {requested && (
            <div
              role="status"
              className="bistro-request !mt-0.5 rounded-lg bg-amberwarm-100/95 px-1.5 py-0.5 !text-[9.5px] leading-tight shadow-sm"
            >
              {canSupply ? "Send" : "Needs"} {INGREDIENT_CATALOG[requested].name}
            </div>
          )}

          {/* Direct Needs */}
          <div className="mt-1">
            <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-espresso/70">
              Needs
            </div>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {uniqueDirect.length === 0 ? (
                <span className="text-[9.5px] font-bold text-espresso/65">Plating!</span>
              ) : (
                uniqueDirect.map((ingId) => {
                  const meta = INGREDIENT_CATALOG[ingId];
                  return (
                    <span
                      key={ingId}
                      title={`${firstName(lane.displayName)} needs ${meta.name}`}
                      className="inline-flex items-center gap-0.5 rounded-lg border border-oat-300/90 bg-oat-50/95 px-1 py-0.5 text-[10px] font-extrabold text-espresso shadow-sm"
                    >
                      <KitchenMark symbol={meta.emoji} />
                      <span className="hidden lg:inline">{meta.name}</span>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Down-the-line Chain Needs */}
          {uniqueChain.length > 0 && (
            <div className="hidden border-t border-[#8E5F34]/20 pt-1 sm:block short:hidden">
              <div className="text-[8.5px] font-bold uppercase tracking-wider text-espresso/65">
                Further {isLeft ? "←" : "→"}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {uniqueChain.map((ingId) => {
                  const meta = INGREDIENT_CATALOG[ingId];
                  return (
                    <span
                      key={ingId}
                      title={`Chef further ${direction} needs ${meta.name}`}
                      className="inline-flex items-center rounded-md bg-oat-50/70 px-1 py-0.5 text-[10px]"
                    >
                      <KitchenMark symbol={meta.emoji} />
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Center / Bottom Flick Pass Cue */}
        <div
          className={`flex flex-col items-center justify-center rounded-xl px-1 py-2 text-center transition ${
            isHover
              ? lane.isCounterFull
                ? "bg-rose-700 text-white shadow-md"
                : isLeft
                  ? "bg-terracotta-500 text-white shadow-md scale-105"
                  : "bg-sage-500 text-white shadow-md scale-105"
              : "bg-oat-50/55 text-espresso/75"
          }`}
        >
          <span className="text-sm font-black leading-none">
            {isLeft ? "←" : "→"}
          </span>
          <span className="mt-0.5 text-[8.5px] font-black uppercase tracking-wider leading-tight sm:text-[9.5px]">
            {isHover
              ? lane.isCounterFull
                ? "Full!"
                : "Release!"
              : isLeft
                ? "Flick Left"
                : "Flick Right"}
          </span>
        </div>
      </div>
    );
  };

  return (
    <section
      data-tour="bp-counter"
      data-tabletop="true"
      data-lanes={Boolean(leftLane || rightLane)}
      className="relative flex min-h-[385px] flex-1 select-none flex-col justify-between overflow-hidden rounded-3xl border-y-4 border-x-2 border-[#9B6B3D] bg-[linear-gradient(180deg,#EDD6B3_0%,#E2C294_46%,#D6AF7B_100%)] shadow-cozy sm:min-h-[430px] short:min-h-[275px] short:rounded-2xl"
    >
      {/* Sunlit Oak Woodgrain Planks + Warm Overhead Lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(ellipse at 50% 35%, rgba(255,250,235,0.45) 0%, rgba(255,250,235,0) 68%), repeating-linear-gradient(0deg, transparent 0px, transparent 54px, rgba(96,58,28,0.09) 54px, rgba(96,58,28,0.09) 56px)",
        }}
      />

      {/* ================= LEFT & RIGHT OPEN TABLE PASS EDGES ================= */}
      {leftLane && renderPassEdge("left", leftLane)}
      {rightLane && renderPassEdge("right", rightLane)}

      {/* ================= TOP-CENTER: CERAMIC SERVING PLATE ================= */}
      <div
        className={`chef-plate-wrap relative z-10 flex justify-center pt-2.5 sm:pt-3 short:pt-1.5 ${
          leftLane || rightLane
            ? "px-[74px] sm:px-[132px] lg:px-[160px] short:px-[104px]"
            : "px-3 sm:px-4"
        }`}
      >
        <div
          ref={plateZoneRef}
          data-tour="bp-ticket"
          className={`relative w-full max-w-xl rounded-[28px] border-[3px] px-3 py-2 transition-all duration-150 sm:px-4 sm:py-2.5 short:rounded-2xl short:px-2.5 short:py-1.5 ${
            drag?.hoverZone === "plate"
              ? draggingSelfStatus === "plate_ready"
                ? "scale-[1.02] border-sage-500 bg-sage-100 shadow-[0_0_0_4px_rgba(51,115,85,0.28)]"
                : draggingSelfStatus === "needs_prep"
                  ? "scale-[1.02] border-amberwarm-400 bg-amberwarm-100 shadow-[0_0_0_4px_rgba(235,179,84,0.35)]"
                  : "border-terracotta-500 bg-terracotta-100/90"
              : timerStyle.urgent
                ? "border-rose-500 bg-oat-50/95 shadow-[0_6px_18px_rgba(190,18,60,0.22)] ring-2 ring-rose-300/60"
                : "border-[#E5DAC6] bg-[radial-gradient(circle_at_50%_20%,#FFFFFF_0%,#FDF8EE_75%,#F3E9D6_100%)] shadow-[0_6px_18px_rgba(74,49,34,0.22),inset_0_0_0_2px_rgba(235,179,84,0.25)]"
          }`}
        >
          {/* Drop Banner Overlay when hovering plate with an item */}
          {drag?.hoverZone === "plate" && draggingItem && (
            <div
              className={`pointer-events-none absolute -bottom-3 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-0.5 text-[10.5px] font-black shadow-md ${
                draggingSelfStatus === "plate_ready"
                  ? "bg-sage-500 text-white"
                  : draggingSelfStatus === "needs_prep"
                    ? "bg-amberwarm-400 text-espresso"
                    : "bg-terracotta-500 text-white"
              }`}
            >
              {draggingSelfStatus === "plate_ready"
                ? `Drop to Plate ${INGREDIENT_CATALOG[draggingItem.ingredientId].name}!`
                : draggingSelfStatus === "needs_prep"
                  ? `Drop to ${INGREDIENT_CATALOG[draggingItem.ingredientId].prepVerb} First!`
                  : "Not needed on this dish!"}
            </div>
          )}

          {/* Plate Header: Dish Name + Countdown */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amberwarm-400/60 bg-amberwarm-100 text-lg shadow-sm sm:h-9 sm:w-9 sm:text-xl short:h-7 short:w-7 short:text-base">
                <KitchenMark symbol={order.recipeEmoji} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-display text-xs font-extrabold text-espresso sm:text-sm short:text-xs">
                    {order.recipeName}
                  </span>
                  <span className="hidden rounded-md bg-oat-200 px-1.5 py-0.5 text-[9px] font-black text-espresso-soft sm:inline short:hidden">
                    {isSpectator ? `${firstName(myPlayer.displayName)}'s Plate` : "Your Plate"}
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 w-28 max-w-full overflow-hidden rounded-full bg-oat-200 sm:w-44 short:w-24">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${timerStyle.bar}`}
                    style={{ width: `${Math.round(orderRatio * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <span
                className={`font-mono text-sm font-black sm:text-base short:text-xs ${
                  timerStyle.urgent ? "animate-pulse text-rose-600" : timerStyle.text
                }`}
              >
                {orderSec}s
              </span>
              <div className="text-[9px] font-bold text-espresso-muted">
                {order.slots.filter((s) => s.filled).length}/{order.slots.length} plated
              </div>
            </div>
          </div>

          {/* Recipe Ingredient Medallions Right on the Ceramic Plate */}
          <div className="chef-recipe mt-2 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 short:mt-1 short:gap-1">
            {order.slots.map((slot) => {
              const meta = INGREDIENT_CATALOG[slot.ingredientId];
              const haveReady =
                !slot.filled &&
                myPlayer.counter.some(
                  (c) =>
                    c.ingredientId === slot.ingredientId &&
                    (!slot.requiresPrep || c.prepped)
                );
              const haveRaw =
                !slot.filled &&
                !haveReady &&
                myPlayer.counter.some((c) => c.ingredientId === slot.ingredientId);

              return (
                <button
                  key={slot.slotIndex}
                  type="button"
                  disabled={!canPlay || slot.filled}
                  onClick={() =>
                    handlePlateSlotTap(
                      slot.ingredientId,
                      slot.filled,
                      slot.requiresPrep
                    )
                  }
                  title={
                    slot.filled
                      ? `${meta.name} plated!`
                      : haveReady
                        ? `Add ${meta.name} to your plate`
                        : haveRaw
                          ? `Tap to ${meta.prepVerb} ${meta.name}!`
                          : `Tap to shout "Need ${meta.name}!"`
                  }
                  className={`flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-left transition active:scale-95 short:px-2 short:py-0.5 ${
                    slot.filled
                      ? "border-sage-500 bg-sage-100 text-sage-700"
                      : haveReady
                        ? "border-sage-500/80 bg-white text-sage-700 shadow-sm ring-2 ring-sage-300/70"
                        : haveRaw
                          ? "border-amberwarm-400 bg-amberwarm-100/90 text-espresso shadow-sm"
                          : "border-dashed border-oat-300 bg-white/80 text-espresso-soft hover:border-terracotta-500/50"
                  }`}
                >
                  <span
                    className={`text-base leading-none sm:text-lg short:text-sm ${
                      slot.filled ? "" : haveReady || haveRaw ? "" : "opacity-65"
                    }`}
                  >
                    <KitchenMark symbol={meta.emoji} />
                  </span>
                  <div className="leading-tight">
                    <div className="text-[10.5px] font-extrabold sm:text-[11px] short:text-[9.5px]">
                      {meta.name}
                    </div>
                    <div className="text-[8.5px] font-bold opacity-80 short:hidden">
                      {slot.filled
                        ? "Plated ✓"
                        : haveReady
                          ? "Tap to plate"
                          : haveRaw
                            ? `${meta.prepVerb} first`
                            : slot.requiresPrep
                              ? `${meta.prepVerb} · Need`
                              : "Tap to shout"}
                    </div>
                  </div>
                  {slot.filled && (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-sage-500 text-white">
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ================= LOOSE PHYSICAL INGREDIENTS ON THE OAK TABLE ================= */}
      <div ref={tableRef} className="chef-surface pointer-events-none relative z-20">
        {myPlayer.counter.length === 0 && (
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-dashed border-[#8E5F34]/40 bg-oat-50/45 px-4 py-2 text-center text-xs font-bold text-espresso/70">
            Table clear — ingredients from the pantry &amp; teammates land here!
          </div>
        )}

        {myPlayer.counter.map((item) => {
          const meta = INGREDIENT_CATALOG[item.ingredientId];
          const pose = poses[item.id] ?? { xPct: 50, yPct: 62, rotDeg: 0 };
          const isDragging = drag?.itemId === item.id;
          const selfStatus = privateState?.selfItemStatus[item.id] ?? "other";
          const hint = privateState?.itemHints[item.id];

          const recommendLeft = Boolean(
            publicState.compassEnabled && selfStatus === "other" && hint?.direction === "left"
          );
          const recommendRight = Boolean(
            publicState.compassEnabled && selfStatus === "other" && hint?.direction === "right"
          );
          const recommendCompost = Boolean(
            publicState.compassEnabled && selfStatus === "other" && hint?.direction === "none"
          );

          const passedByChef = item.passedByUserId
            ? publicState.players.find((p) => p.userId === item.passedByUserId)
            : null;

          const displayX = pose.entering && pose.entryFromX !== undefined ? pose.entryFromX : pose.xPct;
          const displayY = pose.entering && pose.entryFromY !== undefined ? pose.entryFromY : pose.yPct;

          const dx = isDragging ? drag.dx : 0;
          const dy = isDragging ? drag.dy : 0;
          const rot = isDragging ? drag.tiltDeg : pose.rotDeg;
          const scale = isDragging ? 1.1 : 1;

          const haloRing =
            selfStatus === "plate_ready"
              ? "ring-[3px] ring-sage-500 shadow-[0_8px_18px_rgba(33,84,64,0.32)]"
              : selfStatus === "needs_prep"
                ? "ring-[3px] ring-amberwarm-400 shadow-[0_8px_18px_rgba(152,89,23,0.28)]"
                : leftRequest === item.ingredientId || rightRequest === item.ingredientId
                  ? "ring-[3px] ring-terracotta-500 shadow-[0_8px_18px_rgba(181,83,53,0.3)]"
                  : "shadow-[0_7px_14px_rgba(59,43,38,0.26),0_2px_4px_rgba(59,43,38,0.16)]";

          return (
            <div
              key={item.id}
              onPointerDown={(e) => handleItemPointerDown(e, item)}
              onPointerMove={handleItemPointerMove}
              onPointerUp={(e) => handleItemPointerUp(e, item)}
              onPointerCancel={e => { if (e.pointerId === drag?.pointerId) setDrag(null); }}
              onLostPointerCapture={e => { if (e.pointerId === drag?.pointerId) setDrag(null); }}
              onKeyDown={e => {
                if (canPlay && !e.repeat && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  setMenuId(item.id);
                }
              }}
              aria-haspopup="dialog"
              aria-disabled={!canPlay}
              style={{
                left: `${displayX}%`,
                top: `${displayY}%`,
                transform: `translate(-50%, -50%) translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg) scale(${scale})`,
                transition: isDragging
                  ? "box-shadow 120ms ease"
                  : "left 340ms cubic-bezier(0.22,1,0.36,1), top 340ms cubic-bezier(0.22,1,0.36,1), transform 220ms cubic-bezier(0.22,1,0.36,1)",
                touchAction: "none",
              }}
              className={`chef-token pointer-events-auto absolute flex flex-col items-center ${
                isDragging
                  ? "z-40 cursor-grabbing"
                  : canPlay
                    ? "z-20 cursor-grab hover:z-30"
                    : "z-20"
              }`}
              role="button"
              tabIndex={canPlay ? 0 : -1}
              aria-label={`${meta.name}${item.prepped ? ` (${meta.preppedLabel})` : ""} on table`}
            >
              {/* Top Floating Status / Compass Ribbon */}
              <div className="mb-0.5 flex items-center gap-0.5">
                {selfStatus === "plate_ready" && (
                  <span className="rounded-full bg-sage-500 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-white shadow-sm">
                    Plate ↑
                  </span>
                )}
                {selfStatus === "needs_prep" && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amberwarm-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-espresso shadow-sm">
                    <KitchenMark symbol="🔪" /> {meta.prepVerb}
                  </span>
                )}
                {recommendLeft && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-black shadow-sm ${
                      hint?.urgent || leftRequest === item.ingredientId
                        ? "animate-pulse bg-terracotta-500 text-white"
                        : "bg-espresso text-amberwarm-100"
                    }`}
                  >
                    ← {hint && hint.hops > 1 ? `(${hint.hops})` : "Left"}
                  </span>
                )}
                {recommendRight && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-black shadow-sm ${
                      hint?.urgent || rightRequest === item.ingredientId
                        ? "animate-pulse bg-sage-500 text-white"
                        : "bg-espresso text-amberwarm-100"
                    }`}
                  >
                    {hint && hint.hops > 1 ? `(${hint.hops})` : "Right"} →
                  </span>
                )}
                {recommendCompost && (
                  <span className="rounded-full bg-oat-200/95 px-1.5 py-0.5 text-[8.5px] font-bold text-espresso-muted shadow-sm">
                    Compost?
                  </span>
                )}
              </div>

              {/* Physical Circular Kitchen Dish / Ingredient Token on the Wood */}
              <div
                className={`chef-disc relative flex h-[64px] w-[64px] items-center justify-center rounded-full border-2 bg-gradient-to-b sm:h-[76px] sm:w-[76px] short:h-[58px] short:w-[58px] ${coasterTone(meta.tone)} ${haloRing}`}
              >
                <span className="text-3xl leading-none sm:text-4xl short:text-2xl">
                  <KitchenMark symbol={meta.emoji} />
                </span>

                {/* Prepped Sparkling Badge */}
                {item.prepped && (
                  <span
                    title={`${meta.preppedLabel} (Prepped)`}
                    className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-white bg-sage-500 text-white shadow-sm"
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                )}
              </div>

              {/* Clean Tabletop Name Label */}
              <div className="chef-name mt-0.5 max-w-[92px] truncate rounded-full border border-espresso/15 bg-oat-50/95 px-2 py-0.5 text-center text-[10px] font-extrabold leading-none text-espresso shadow-sm short:text-[9px]">
                {item.prepped ? meta.preppedLabel : meta.name}
              </div>

              {passedByChef && !isDragging && (
                <div className="mt-0.5 hidden rounded-full bg-espresso/75 px-1.5 py-0.5 text-[8px] font-bold text-amberwarm-100 sm:block short:hidden">
                  from {firstName(passedByChef.displayName)}
                </div>
              )}
            </div>
          );
        })}

        {/* Outgoing Flying Ghosts */}
        {ghosts.map((g) => (
          <div
            key={g.id}
            className="animate-bp-ghost pointer-events-none absolute z-50 flex h-16 w-16 items-center justify-center rounded-full border-2 border-amberwarm-400 bg-oat-50/95 text-3xl shadow-lg"
            style={
              {
                left: `${g.startXPct}%`,
                top: `${g.startYPct}%`,
                "--fly-x": g.flyX,
                "--fly-y": g.flyY,
                "--fly-rot": g.flyRot,
              } as React.CSSProperties
            }
          >
            <KitchenMark symbol={g.emoji} label={g.name} />
          </div>
        ))}
      </div>

      {/* ================= BOTTOM TABLE CORNERS: PREP BOARD + STATUS + COMPOST ================= */}
      <div
        className={`chef-tools relative z-10 flex items-end justify-between gap-2 pb-2.5 sm:pb-3 short:pb-1.5 ${
          leftLane || rightLane
            ? "px-[74px] sm:px-[132px] lg:px-[160px] short:px-[104px]"
            : "px-3 sm:px-4"
        }`}
      >
        {/* Bottom-Left: Butcher-Block Prep Board */}
        <div
          ref={prepZoneRef}
          className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-2 transition-all sm:px-3.5 short:rounded-xl short:px-2 short:py-1 ${
            drag?.hoverZone === "prep"
              ? "scale-105 border-amberwarm-400 bg-amberwarm-100 shadow-md ring-2 ring-amberwarm-400"
              : hasAnyNeedsPrep
                ? "animate-pulse border-amberwarm-400 bg-[#F4D9AD] shadow-sm"
                : "border-[#9B6B3D]/60 bg-[#E6C392]/90 shadow-inner"
          }`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amberwarm-400/90 text-base text-espresso shadow-sm short:h-6 short:w-6 short:text-xs">
            <KitchenMark symbol="🔪" />
          </span>
          <div className="leading-tight">
            <div className="text-[10.5px] font-black text-espresso sm:text-xs short:text-[9.5px]">
              {drag?.hoverZone === "prep" && draggingItem
                ? `${INGREDIENT_CATALOG[draggingItem.ingredientId].prepVerb}!`
                : "Prep Board"}
            </div>
            <div className="hidden text-[9px] font-bold text-espresso-soft sm:block short:hidden">
              {drag?.hoverZone === "prep" && draggingItem
                ? getPrepGestureKind(draggingItem.ingredientId) === "chop"
                  ? "Release to Slash"
                  : getPrepGestureKind(draggingItem.ingredientId) === "stir"
                    ? "Release to Stir"
                    : "Release to Sizzle"
                : "Drop raw or tap"}
            </div>
          </div>
        </div>

        {/* Bottom-Center: Table Clutter Counter & Gesture Guide */}
        <div className="flex flex-col items-center gap-0.5 text-center">
          <div
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black shadow-sm short:text-[9px] ${
              myPlayer.isCounterFull
                ? "animate-pulse border-terracotta-700 bg-terracotta-500 text-white"
                : myPlayer.counterCount >= 5
                  ? "border-amberwarm-400 bg-amberwarm-100 text-espresso"
                  : "border-[#9B6B3D]/40 bg-oat-50/85 text-espresso"
            }`}
          >
            {myPlayer.isCounterFull ? (
              <>
                <AlertTriangle className="h-3 w-3" /> Full · 6/6
              </>
            ) : (
              <>
                <UtensilsCrossed className="h-3 w-3 text-terracotta-700" />
                Table {myPlayer.counterCount}/{MAX_COUNTER_SLOTS}
              </>
            )}
          </div>
          <span className="hidden items-center gap-1 text-[9.5px] font-bold text-espresso/80 md:inline-flex short:hidden">
            <Hand className="h-3 w-3" />
            Drag to a station or tap an ingredient
          </span>
        </div>

        {/* Bottom-Right: Ceramic Compost Crock */}
        <div
          ref={compostZoneRef}
          className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-2 transition-all sm:px-3.5 short:rounded-xl short:px-2 short:py-1 ${
            drag?.hoverZone === "compost"
              ? "scale-105 border-terracotta-500 bg-terracotta-500 text-white shadow-md ring-2 ring-terracotta-100"
              : myPlayer.counterCount >= 5
                ? "border-terracotta-500/80 bg-terracotta-100 text-terracotta-700 shadow-sm"
                : "border-[#9B6B3D]/60 bg-[#E6C392]/90 text-espresso shadow-inner"
          }`}
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-sm short:h-6 short:w-6 ${
              drag?.hoverZone === "compost"
                ? "bg-white/20 text-white"
                : "bg-terracotta-100 text-terracotta-700"
            }`}
          >
            <Trash2 className="h-4 w-4 short:h-3.5 short:w-3.5" />
          </span>
          <div className="leading-tight">
            <div className="text-[10.5px] font-black sm:text-xs short:text-[9.5px]">
              {drag?.hoverZone === "compost" ? "Drop!" : "Compost"}
            </div>
            <div
              className={`hidden text-[9px] font-bold sm:block short:hidden ${
                drag?.hoverZone === "compost" ? "text-white/90" : "opacity-75"
              }`}
            >
              Clear clutter
            </div>
          </div>
        </div>
      </div>

      {menuItem && canPlay && (
        <Dialog label="Ingredient actions" onClose={() => setMenuId(null)}>
          <div className="chef-actions">
            <h2><KitchenMark symbol={INGREDIENT_CATALOG[menuItem.ingredientId].emoji} /> {INGREDIENT_CATALOG[menuItem.ingredientId].name}</h2>
            {(["plate", "prep", "left", "right", "compost"] as const).map(zone => {
              const lane = zone === "left" ? leftLane : zone === "right" ? rightLane : null;
              if (zone === "plate" && privateState?.selfItemStatus[menuItem.id] !== "plate_ready") return null;
              if (zone === "prep" && menuItem.prepped) return null;
              if ((zone === "left" || zone === "right") && !lane) return null;
              return (
                <button key={zone} type="button" disabled={lane?.isCounterFull}
                  data-action={zone}
                  onClick={() => {
                    setMenuId(null);
                    executeZoneAction(menuItem, zone, poses[menuItem.id] ?? { xPct: 50, yPct: 50, rotDeg: 0 });
                  }}>
                  {lane ? `Pass ${zone} · ${lane.displayName}${lane.isCounterFull ? " (full)" : ""}`
                    : zone === "plate" ? "Add to plate" : zone === "prep" ? "Open prep board" : "Compost"}
                </button>
              );
            })}
            <button type="button" onClick={() => setMenuId(null)}>Cancel</button>
          </div>
        </Dialog>
      )}

      {/* ================= ACTIVE TACTILE PREP GESTURE PAD ================= */}
      {activePrepItem && canPlay && (
        <ChefPassPrepPad
          item={activePrepItem}
          autoPlateAfter={privateState?.selfItemStatus[activePrepItem.id] === "needs_prep"}
          onComplete={(itemId) => {
            setPrepItemId(null);
            onAction({ type: "PREP_INGREDIENT", itemId });
          }}
          onCancel={() => setPrepItemId(null)}
        />
      )}
    </section>
  );
}
