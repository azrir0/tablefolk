"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Gauge, X } from "lucide-react";
import {
  FPS_LABELS,
  FPS_OPTIONS,
  SERVER_FPS_SNAPSHOT,
  fpsStore,
  isLikelyIosWebKit,
  type TargetFps,
} from "@/lib/fps";

/**
 * Reusable Frame Rate selector card (30 / 60 / 90 / 120 FPS + Show FPS badge toggle).
 * Embedded in AudioControlsPopover (Café) and FpsQuickButton (Crowd Hunt / Cook Rush).
 */
export function FpsSettingsSection({ className = "" }: { className?: string }) {
  const fps = useSyncExternalStore(
    fpsStore.subscribe,
    fpsStore.getSnapshot,
    () => SERVER_FPS_SNAPSHOT
  );
  const [iosDevice, setIosDevice] = useState(false);

  useEffect(() => {
    setIosDevice(isLikelyIosWebKit());
  }, []);

  return (
    <div className={`space-y-2 rounded-xl border border-oat-200/90 bg-white/80 p-3 ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 shrink-0 text-sage-700" />
          <div>
            <div className="text-xs font-extrabold text-espresso">Frame Rate</div>
            <div className="text-[10px] font-semibold text-espresso-muted">
              Cap up to 120 FPS
            </div>
          </div>
        </div>
        <button
          type="button"
          data-testid="fps-badge-toggle"
          aria-pressed={fps.showFps}
          onClick={() => fpsStore.setShowFps(!fps.showFps)}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-extrabold transition ${
            fps.showFps
              ? "bg-sage-700 text-white hover:bg-sage-500"
              : "bg-oat-200 text-espresso-muted hover:bg-oat-300/80"
          }`}
          style={{ minHeight: 28, width: "auto" }}
        >
          {fps.showFps ? "FPS On" : "Show FPS"}
        </button>
      </div>

      <div
        role="radiogroup"
        aria-label="Maximum frame rate"
        className="grid grid-cols-4 gap-1"
      >
        {FPS_OPTIONS.map((opt: TargetFps) => {
          const active = fps.targetFps === opt;
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`fps-option-${opt}`}
              onClick={() => fpsStore.setTargetFps(opt)}
              className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center transition ${
                active
                  ? "border-sage-700 bg-sage-700 text-white shadow-sm"
                  : "border-oat-200 bg-oat-50 text-espresso hover:bg-oat-100"
              }`}
              style={{ minHeight: 40 }}
            >
              <span className="text-xs font-black tabular-nums leading-none">
                {opt}
              </span>
              <span
                className={`mt-0.5 text-[9px] font-bold leading-none ${
                  active ? "text-amberwarm-100" : "text-espresso-muted"
                }`}
              >
                {FPS_LABELS[opt]}
              </span>
            </button>
          );
        })}
      </div>

      {iosDevice && fps.targetFps > 60 && (
        <p className="rounded-lg bg-amberwarm-100/80 px-2 py-1.5 text-[10px] font-semibold leading-snug text-espresso-soft">
          iPhone/iPad Safari limits web apps to 60 FPS unless you disable{" "}
          <strong>Prefer Page Rendering Updates near 60fps</strong> in iOS Settings → Safari → Advanced → Feature Flags.
        </p>
      )}
    </div>
  );
}

/**
 * Compact dark-toolbar FPS button + viewport-clamped popover for real-time game headers
 * (Crowd Hunt, Cook Rush) so players can adjust FPS mid-match without returning to the Café.
 */
export function FpsQuickButton({ className = "" }: { className?: string }) {
  const fps = useSyncExternalStore(
    fpsStore.subscribe,
    fpsStore.getSnapshot,
    () => SERVER_FPS_SNAPSHOT
  );
  const [open, setOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const width = Math.min(276, Math.max(230, vw - margin * 2));
    const estH = popoverRef.current?.offsetHeight || 190;

    let left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > vw - margin) left = Math.max(margin, vw - width - margin);

    let top = rect.bottom + 8;
    if (top + estH > vh - margin) {
      top = Math.max(margin, rect.top - estH - 8);
    }
    setPanelPos({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition, fps.targetFps]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => updatePosition();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, updatePosition]);

  return (
    <div className={`relative inline-flex items-center ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Frame rate limit: ${fps.targetFps} FPS`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`Frame Rate (${fps.targetFps} FPS)`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-extrabold tabular-nums transition ${
          open
            ? "bg-amberwarm-400 text-espresso"
            : "bg-white/10 text-oat-100 hover:bg-white/20"
        }`}
      >
        <Gauge className={`h-3.5 w-3.5 shrink-0 ${open ? "text-espresso" : "text-amberwarm-400"}`} />
        <span>{fps.targetFps}</span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Frame rate settings"
          onKeyDown={(e) => e.stopPropagation()}
          className="fixed z-[70] rounded-2xl border border-oat-300 bg-oat-50/98 p-3 text-espresso shadow-cozy backdrop-blur-md"
          style={{
            top: panelPos?.top ?? 56,
            left: panelPos?.left ?? 12,
            width: panelPos?.width ?? 268,
          }}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="font-display text-xs font-bold text-espresso">
              Display Smoothness
            </span>
            <button
              type="button"
              aria-label="Close frame rate settings"
              onClick={() => setOpen(false)}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-oat-200/80 text-espresso-soft hover:bg-oat-300/70"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <FpsSettingsSection />
        </div>
      )}
    </div>
  );
}

/**
 * Unobtrusive floating live FPS readout pill (rendered only when "Show FPS" is enabled).
 */
export function FpsBadge() {
  const fps = useSyncExternalStore(
    fpsStore.subscribe,
    fpsStore.getSnapshot,
    () => SERVER_FPS_SNAPSHOT
  );

  if (!fps.showFps) return null;

  const shown = fps.liveFps > 0 ? fps.liveFps : fps.targetFps;
  const dotColor =
    shown >= 55 ? "bg-emerald-400" : shown >= 28 ? "bg-amber-400" : "bg-rose-400";

  return (
    <div
      aria-live="off"
      data-testid="live-fps-badge"
      className="pointer-events-none fixed left-2 top-2 z-[80] inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#1B1411]/85 px-2.5 py-0.5 font-mono text-[10.5px] font-black tabular-nums text-[#FFF8EA] shadow-md"
      style={{
        left: "max(8px, env(safe-area-inset-left))",
        top: "max(8px, env(safe-area-inset-top))",
      }}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
      <span>{shown} FPS</span>
      <span className="text-[9px] font-bold text-white/55">/{fps.targetFps}</span>
    </div>
  );
}
