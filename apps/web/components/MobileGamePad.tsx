"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import "../app/mobile-pad.css";

export type MobilePadMode = "portrait" | "landscape" | "desktop";

export type MobilePadTone =
  | "sage"
  | "amber"
  | "crimson"
  | "ocean"
  | "neutral";

export interface MobilePadAction {
  /** Stable identifier for React keys and independent multi-touch tracking */
  id: string;
  /** Concise visible label inside the button (e.g. "Grab/Serve", "Capture", "Sprint") */
  label: string;
  /** Optional accessible label (defaults to label) */
  ariaLabel?: string;
  /** Optional aria-keyshortcuts hint (e.g. "Space", "E", "Shift") */
  keyShortcut?: string;
  /** Optional icon rendered inside the button */
  icon?: React.ReactNode;
  /** Tactile color accent */
  tone?: MobilePadTone;
  /** Disable press & hold input */
  disabled?: boolean;
  /** Highlighted / toggled active state */
  active?: boolean;
  /** Pulsing call-to-action halo (e.g. target in range, task ready, nearby prompt) */
  pulse?: boolean;
  /**
   * Optional normalized progress / stamina / cooldown ring (0..1).
   * Circular buttons render a crisp SVG perimeter ring; pill buttons render a hairline bar.
   */
  progress?: number;
  /** Optional CSS color override for the progress ring */
  progressColor?: string;
  /** Optional counter badge (e.g. unread chat count) */
  badge?: number | string;
  /**
   * Instant press callback — fires immediately on pointerDown for zero-latency feel,
   * and on keyboard activation (click with detail === 0).
   */
  onPress?: () => void;
  /**
   * Press-and-hold callback — fires `true` on pointerDown and `false` on release/cancel/blur/unmount.
   * Uses strict per-button pointerId isolation so multi-touch never drops or collides.
   */
  onHoldChange?: (held: boolean) => void;
}

export interface MobileGamePadProps {
  /** Normalized movement vector callback `{ dx, dy }` with magnitude <= 1; resets to `(0, 0)` on release/blur/unmount */
  onMove: (dx: number, dy: number) => void;
  /** Disables joystick interaction (dims stick & emits 0, 0) */
  moveDisabled?: boolean;
  /** Hides the left joystick completely (e.g. stationary spectator/special roles) */
  hideJoystick?: boolean;
  /** Primary right-thumb action (Portrait: big lower-right "A"; Landscape: 72px MLBB bottom-right Main) */
  mainAction: MobilePadAction;
  /**
   * Up to 3 secondary / skill buttons:
   * - Portrait (Game Boy Deck):
   *   - skills[0] -> Big circular "B" button (upper-left of A)
   *   - skills[1] -> "X" shoulder pill above B/A
   *   - skills[2] -> "Y" shoulder pill above B/A
   * - Landscape (MLBB Radial Arc around Main):
   *   - skills[0] -> ~185 deg (left of Main)
   *   - skills[1] -> ~138 deg (upper-left of Main)
   *   - skills[2] -> ~95 deg (above Main)
   */
  skills?: readonly MobilePadAction[];
  /** Optional compact center strip shown in Portrait Game Boy deck between thumbstick and B/A buttons */
  centerSlot?: React.ReactNode;
  /** Optional desktop HUD / keyboard-hint bar rendered ONLY when in desktop mode */
  desktopBar?: React.ReactNode;
  /** Handheld visual theme ("oak" for Café, "kitchen" for Cook Rush, "slate" for Crowd Hunt) */
  theme?: "oak" | "kitchen" | "slate";
  /** Override automatic responsive detection ("auto" by default; "hidden" renders nothing) */
  forceMode?: "auto" | MobilePadMode | "hidden";
  /** Optional callback fired whenever the resolved layout mode changes */
  onModeChange?: (mode: MobilePadMode) => void;
  /** Optional `data-tour` attribute forwarded onto the active container */
  dataTour?: string;
  /** Optional extra CSS class on the active container */
  className?: string;
  /** Accessible region label */
  ariaLabel?: string;
}

const PORTRAIT_MEDIA =
  "(max-width: 767px) and (orientation: portrait), (pointer: coarse) and (orientation: portrait)";
const LANDSCAPE_MEDIA =
  "(orientation: landscape) and (max-height: 560px), (pointer: coarse) and (orientation: landscape) and (max-width: 1024px)";

/** Canonical MLBB radial angles (standard unit circle: 0° = right, 90° = up, 180° = left) */
const MLBB_SKILL_ANGLES_DEG = [185, 138, 95] as const;

const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function detectResponsiveMode(): MobilePadMode {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "desktop";
  }
  if (window.matchMedia(PORTRAIT_MEDIA).matches) return "portrait";
  if (window.matchMedia(LANDSCAPE_MEDIA).matches) return "landscape";
  return "desktop";
}

export function useMobilePadMode(
  forceMode: "auto" | MobilePadMode | "hidden" = "auto"
): MobilePadMode | "hidden" {
  const [detected, setDetected] = useState<MobilePadMode>("desktop");

  useEffect(() => {
    if (forceMode !== "auto") return;
    const sync = () => setDetected(detectResponsiveMode());
    sync();

    const mqPortrait = window.matchMedia(PORTRAIT_MEDIA);
    const mqLandscape = window.matchMedia(LANDSCAPE_MEDIA);

    const add = (mq: MediaQueryList) => {
      if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", sync);
      } else {
        mq.addListener(sync);
      }
    };
    const remove = (mq: MediaQueryList) => {
      if (typeof mq.removeEventListener === "function") {
        mq.removeEventListener("change", sync);
      } else {
        mq.removeListener(sync);
      }
    };

    add(mqPortrait);
    add(mqLandscape);
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);

    return () => {
      remove(mqPortrait);
      remove(mqLandscape);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, [forceMode]);

  if (forceMode !== "auto") return forceMode;
  return detected;
}

interface PadButtonProps {
  action: MobilePadAction;
  variant: "gb-a" | "gb-b" | "pill" | "mlbb-main" | "mlbb-skill";
}

function PadButton({ action, variant }: PadButtonProps) {
  const activePointerIdRef = useRef<number | null>(null);
  const heldRef = useRef(false);
  const onHoldChangeRef = useRef(action.onHoldChange);
  onHoldChangeRef.current = action.onHoldChange;

  const [pressed, setPressed] = useState(false);

  const releaseHold = useCallback(() => {
    activePointerIdRef.current = null;
    setPressed(false);
    if (heldRef.current) {
      heldRef.current = false;
      onHoldChangeRef.current?.(false);
    }
  }, []);

  // Release immediately if button becomes disabled while held
  useEffect(() => {
    if (action.disabled) {
      releaseHold();
    }
  }, [action.disabled, releaseHold]);

  // Safety net: release hold on window blur, tab switch, or unmount
  useEffect(() => {
    const onWindowRelease = () => {
      if (heldRef.current || activePointerIdRef.current !== null) {
        releaseHold();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onWindowRelease();
    };
    window.addEventListener("blur", onWindowRelease);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", onWindowRelease);
      document.removeEventListener("visibilitychange", onVisibility);
      if (heldRef.current) {
        heldRef.current = false;
        onHoldChangeRef.current?.(false);
      }
    };
  }, [releaseHold]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (action.disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (activePointerIdRef.current !== null) return;

    e.preventDefault();
    e.stopPropagation();

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events or unsupported environments
    }

    setPressed(true);
    if (action.onHoldChange) {
      heldRef.current = true;
      action.onHoldChange(true);
    }
    action.onPress?.();
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if already released
    }
    releaseHold();
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Pointer interactions already triggered on pointerDown for zero latency;
    // only allow keyboard/assistive activation (detail === 0) through onClick.
    if (action.disabled || e.detail !== 0) return;
    action.onPress?.();
  };

  const hasProgress = typeof action.progress === "number";
  const progress = hasProgress ? clamp01(action.progress!) : 0;
  const isCircular = variant !== "pill";
  const tone = action.tone ?? "sage";

  return (
    <button
      type="button"
      disabled={action.disabled}
      aria-label={action.ariaLabel ?? action.label}
      aria-pressed={action.active ? true : undefined}
      aria-keyshortcuts={action.keyShortcut}
      data-tone={tone}
      data-pressed={pressed ? "true" : undefined}
      data-active={action.active ? "true" : undefined}
      data-pulse={action.pulse ? "true" : undefined}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onClick={handleClick}
      onContextMenu={(e) => e.preventDefault()}
      className={`tf-mpad-btn tf-mpad-btn--${variant}`}
    >
      {hasProgress && isCircular && (
        <svg
          className="tf-mpad-btn__ring"
          viewBox="0 0 100 100"
          aria-hidden="true"
        >
          <circle
            className="tf-mpad-btn__ring-track"
            cx="50"
            cy="50"
            r={RING_RADIUS}
          />
          <circle
            className="tf-mpad-btn__ring-fill"
            cx="50"
            cy="50"
            r={RING_RADIUS}
            style={{
              strokeDasharray: RING_CIRCUMFERENCE,
              strokeDashoffset: RING_CIRCUMFERENCE * (1 - progress),
              stroke: action.progressColor,
            }}
          />
        </svg>
      )}

      {action.icon && <span className="tf-mpad-btn__icon">{action.icon}</span>}
      <span className="tf-mpad-btn__label">{action.label}</span>

      {hasProgress && !isCircular && (
        <span className="tf-mpad-btn__pill-bar" aria-hidden="true">
          <span
            style={{
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: action.progressColor,
            }}
          />
        </span>
      )}

      {action.badge !== undefined && action.badge !== "" && action.badge !== 0 && (
        <span className="tf-mpad-btn__badge" aria-hidden="true">
          {action.badge}
        </span>
      )}
    </button>
  );
}

interface JoystickProps {
  mode: "portrait" | "landscape";
  disabled?: boolean;
  onMove: (dx: number, dy: number) => void;
}

const Thumbstick = React.memo(function Thumbstick({ mode, disabled = false, onMove }: JoystickProps) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const pipNRef = useRef<HTMLSpanElement | null>(null);
  const pipSRef = useRef<HTMLSpanElement | null>(null);
  const pipWRef = useRef<HTMLSpanElement | null>(null);
  const pipERef = useRef<HTMLSpanElement | null>(null);
  const lastLitRef = useRef<{ n: boolean; s: boolean; w: boolean; e: boolean }>({
    n: false,
    s: false,
    w: false,
    e: false,
  });

  const pointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number; maxR: number }>({
    x: 0,
    y: 0,
    maxR: 36,
  });
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  // Only toggle React state on gesture start/end — zero React re-renders during 60–120Hz drags!
  const [active, setActive] = useState(false);

  const applyKnobVisual = useCallback((kx: number, ky: number, nx: number, ny: number) => {
    const knobEl = knobRef.current;
    if (knobEl) {
      knobEl.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
    }

    const n = ny < -0.35;
    const s = ny > 0.35;
    const w = nx < -0.35;
    const e = nx > 0.35;
    const prev = lastLitRef.current;
    if (prev.n !== n && pipNRef.current) {
      if (n) pipNRef.current.dataset.lit = "true";
      else delete pipNRef.current.dataset.lit;
      prev.n = n;
    }
    if (prev.s !== s && pipSRef.current) {
      if (s) pipSRef.current.dataset.lit = "true";
      else delete pipSRef.current.dataset.lit;
      prev.s = s;
    }
    if (prev.w !== w && pipWRef.current) {
      if (w) pipWRef.current.dataset.lit = "true";
      else delete pipWRef.current.dataset.lit;
      prev.w = w;
    }
    if (prev.e !== e && pipERef.current) {
      if (e) pipERef.current.dataset.lit = "true";
      else delete pipERef.current.dataset.lit;
      prev.e = e;
    }
  }, []);

  const resetStick = useCallback(
    (emitZero = true) => {
      const wasActive = pointerIdRef.current !== null;
      pointerIdRef.current = null;
      if (zoneRef.current) {
        delete zoneRef.current.dataset.active;
      }
      setActive(false);
      applyKnobVisual(0, 0, 0, 0);
      if (ringRef.current) {
        ringRef.current.style.left = "";
        ringRef.current.style.top = "";
      }
      if (emitZero && wasActive) {
        onMoveRef.current(0, 0);
      }
    },
    [applyKnobVisual]
  );

  useEffect(() => {
    if (disabled) {
      resetStick(true);
    }
  }, [disabled, resetStick]);

  // Reset cleanly on mode switch, blur, tab switch, global pointer end, or unmount
  useEffect(() => {
    const onBlur = () => resetStick(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") resetStick(true);
    };
    const onWindowPointerEnd = (e: PointerEvent) => {
      if (pointerIdRef.current !== null && pointerIdRef.current === e.pointerId) {
        resetStick(true);
      }
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerup", onWindowPointerEnd, true);
    window.addEventListener("pointercancel", onWindowPointerEnd, true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerup", onWindowPointerEnd, true);
      window.removeEventListener("pointercancel", onWindowPointerEnd, true);
      document.removeEventListener("visibilitychange", onVisibility);
      if (pointerIdRef.current !== null) {
        pointerIdRef.current = null;
        onMoveRef.current(0, 0);
      }
    };
  }, [mode, resetStick]);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const { x: ox, y: oy, maxR } = originRef.current;
    const rawDx = clientX - ox;
    const rawDy = clientY - oy;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(dist, maxR);
    const angle = dist > 0.001 ? Math.atan2(rawDy, rawDx) : 0;

    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    const ratio = maxR > 0 ? clamped / maxR : 0;
    const deadzone = 0.05;
    if (ratio <= deadzone) {
      applyKnobVisual(kx, ky, 0, 0);
      onMoveRef.current(0, 0);
      return;
    }

    const scaled = (ratio - deadzone) / (1 - deadzone);
    const nx = Math.cos(angle) * scaled;
    const ny = Math.sin(angle) * scaled;
    applyKnobVisual(kx, ky, nx, ny);
    onMoveRef.current(nx, ny);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    const el = zoneRef.current;
    if (!el) return;

    // Recover automatically if an older pointer was dropped by mobile OS without firing pointerup
    if (pointerIdRef.current !== null && pointerIdRef.current !== e.pointerId) {
      if (!e.isPrimary) return;
      resetStick(false);
    }

    e.preventDefault();
    e.stopPropagation();

    pointerIdRef.current = e.pointerId;
    // Set data-active synchronously BEFORE moving knob/ring so CSS `transition: none` applies on frame 0!
    el.dataset.active = "true";
    setActive(true);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    const rect = el.getBoundingClientRect();

    if (mode === "portrait") {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(24, rect.width * 0.34);
      originRef.current = { x: cx, y: cy, maxR };
      updateFromPointer(e.clientX, e.clientY);
    } else {
      // MLBB Floating Virtual Joystick: lock ring right under player's thumb (clamped inside zone)
      const ringRadius = Math.min(rect.width, rect.height) * 0.33;
      const localX = Math.max(ringRadius, Math.min(rect.width - ringRadius, e.clientX - rect.left));
      const localY = Math.max(ringRadius, Math.min(rect.height - ringRadius, e.clientY - rect.top));
      if (ringRef.current) {
        ringRef.current.style.left = `${localX}px`;
        ringRef.current.style.top = `${localY}px`;
      }
      const maxR = Math.max(26, ringRadius * 0.74);
      originRef.current = {
        x: rect.left + localX,
        y: rect.top + localY,
        maxR,
      };
      updateFromPointer(e.clientX, e.clientY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    resetStick(true);
  };

  if (mode === "portrait") {
    return (
      <div
        ref={zoneRef}
        role="application"
        aria-label="Movement thumbstick"
        aria-disabled={disabled || undefined}
        data-active={active ? "true" : undefined}
        data-disabled={disabled ? "true" : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onContextMenu={(e) => e.preventDefault()}
        className="tf-mpad__gb-stick"
      >
        <span className="tf-mpad__dpad-cross" aria-hidden="true" />
        <span
          ref={pipNRef}
          className="tf-mpad__dir-pip tf-mpad__dir-pip--n"
          aria-hidden="true"
        />
        <span
          ref={pipSRef}
          className="tf-mpad__dir-pip tf-mpad__dir-pip--s"
          aria-hidden="true"
        />
        <span
          ref={pipWRef}
          className="tf-mpad__dir-pip tf-mpad__dir-pip--w"
          aria-hidden="true"
        />
        <span
          ref={pipERef}
          className="tf-mpad__dir-pip tf-mpad__dir-pip--e"
          aria-hidden="true"
        />
        <div
          ref={knobRef}
          className="tf-mpad__gb-knob"
          aria-hidden="true"
        />
      </div>
    );
  }

  // Landscape MLBB Floating Joystick
  return (
    <div
      ref={zoneRef}
      role="application"
      aria-label="Floating movement joystick"
      aria-disabled={disabled || undefined}
      data-active={active ? "true" : undefined}
      data-disabled={disabled ? "true" : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onContextMenu={(e) => e.preventDefault()}
      className="tf-mpad__mlbb-joy-zone"
    >
      <div
        ref={ringRef}
        className="tf-mpad__mlbb-ring"
        aria-hidden="true"
      >
        <div
          ref={knobRef}
          className="tf-mpad__mlbb-knob"
        />
      </div>
    </div>
  );
});

const PORTRAIT_HEIGHT_STORAGE_KEY = "tablefolk.mpad.portraitHeight";
const LANDSCAPE_LIFT_STORAGE_KEY = "tablefolk.mpad.landscapeLift";
const PORTRAIT_MIN_H = 140;
const PORTRAIT_DEFAULT_H = 152;
const LANDSCAPE_MIN_LIFT = 0;

function getPortraitMaxHeight(): number {
  if (typeof window === "undefined") return 380;
  return Math.max(220, Math.min(420, Math.round(window.innerHeight * 0.52)));
}

function getLandscapeMaxLift(): number {
  if (typeof window === "undefined") return 120;
  return Math.max(64, Math.min(140, Math.round(window.innerHeight * 0.34)));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function readStoredNumber(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function writeStoredNumber(key: string, value: number | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, String(Math.round(value)));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function MobileGamePad({
  onMove,
  moveDisabled = false,
  hideJoystick = false,
  mainAction,
  skills = [],
  centerSlot,
  desktopBar,
  theme = "oak",
  forceMode = "auto",
  onModeChange,
  dataTour,
  className,
  ariaLabel = "Game controls",
}: MobileGamePadProps) {
  const mode = useMobilePadMode(forceMode);
  const onModeChangeRef = useRef(onModeChange);
  onModeChangeRef.current = onModeChange;

  // Resizable vertical thumb placement (persisted across games & reloads)
  const portraitSectionRef = useRef<HTMLElement | null>(null);
  const landscapeRootRef = useRef<HTMLDivElement | null>(null);
  const [portraitHeight, setPortraitHeight] = useState<number | null>(null);
  const [landscapeLift, setLandscapeLift] = useState<number>(0);
  const [draggingPortrait, setDraggingPortrait] = useState(false);
  const [draggingLandscape, setDraggingLandscape] = useState(false);

  const dragRef = useRef<{
    kind: "portrait" | "landscape" | null;
    pointerId: number | null;
    startY: number;
    startVal: number;
    currentVal: number;
    moved: boolean;
  }>({
    kind: null,
    pointerId: null,
    startY: 0,
    startVal: 0,
    currentVal: 0,
    moved: false,
  });
  const lastHandleTapRef = useRef<{ kind: "portrait" | "landscape"; at: number } | null>(null);

  // Load saved thumb-height preferences on client mount (avoids SSR hydration mismatch)
  useEffect(() => {
    const savedPortrait = readStoredNumber(PORTRAIT_HEIGHT_STORAGE_KEY);
    if (savedPortrait !== null) {
      setPortraitHeight(clamp(savedPortrait, PORTRAIT_MIN_H, getPortraitMaxHeight()));
    }
    const savedLift = readStoredNumber(LANDSCAPE_LIFT_STORAGE_KEY);
    if (savedLift !== null) {
      setLandscapeLift(clamp(savedLift, LANDSCAPE_MIN_LIFT, getLandscapeMaxLift()));
    }
  }, []);

  // Re-clamp smoothly if viewport height changes (e.g. mobile address bar or rotation)
  useEffect(() => {
    const onResize = () => {
      setPortraitHeight((cur) =>
        cur === null ? null : clamp(cur, PORTRAIT_MIN_H, getPortraitMaxHeight())
      );
      setLandscapeLift((cur) => clamp(cur, LANDSCAPE_MIN_LIFT, getLandscapeMaxLift()));
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  // Publish live portrait controller height so floating drawers (e.g. Café Chat) sit cleanly above it
  useEffect(() => {
    const root = document.documentElement;
    if (mode !== "portrait") {
      root.style.removeProperty("--tf-mpad-portrait-h");
      return;
    }
    const measured = portraitHeight ?? portraitSectionRef.current?.offsetHeight ?? PORTRAIT_DEFAULT_H;
    root.style.setProperty("--tf-mpad-portrait-h", `${Math.round(measured)}px`);
    return () => {
      root.style.removeProperty("--tf-mpad-portrait-h");
    };
  }, [mode, portraitHeight]);

  useEffect(() => {
    if (mode !== "hidden") {
      onModeChangeRef.current?.(mode);
    }
  }, [mode]);

  const resetPortraitHeight = useCallback(() => {
    setPortraitHeight(null);
    writeStoredNumber(PORTRAIT_HEIGHT_STORAGE_KEY, null);
    if (portraitSectionRef.current) {
      portraitSectionRef.current.style.removeProperty("--mpad-portrait-h");
    }
    requestAnimationFrame(() => {
      const naturalH = portraitSectionRef.current?.offsetHeight ?? PORTRAIT_DEFAULT_H;
      document.documentElement.style.setProperty("--tf-mpad-portrait-h", `${Math.round(naturalH)}px`);
    });
  }, []);

  const resetLandscapeLift = useCallback(() => {
    setLandscapeLift(0);
    writeStoredNumber(LANDSCAPE_LIFT_STORAGE_KEY, null);
    if (landscapeRootRef.current) {
      landscapeRootRef.current.style.setProperty("--mpad-landscape-lift", "0px");
    }
  }, []);

  const handlePortraitResizeDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const now = performance.now();
    const prevTap = lastHandleTapRef.current;
    if (prevTap && prevTap.kind === "portrait" && now - prevTap.at < 320) {
      lastHandleTapRef.current = null;
      resetPortraitHeight();
      return;
    }
    lastHandleTapRef.current = { kind: "portrait", at: now };

    const startH = portraitSectionRef.current?.getBoundingClientRect().height ?? PORTRAIT_DEFAULT_H;
    dragRef.current = {
      kind: "portrait",
      pointerId: e.pointerId,
      startY: e.clientY,
      startVal: startH,
      currentVal: startH,
      moved: false,
    };
    setDraggingPortrait(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handlePortraitResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.kind !== "portrait" || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const deltaY = drag.startY - e.clientY; // Dragging UP increases deck height
    if (Math.abs(deltaY) > 5) {
      drag.moved = true;
      lastHandleTapRef.current = null;
    }
    const nextH = clamp(Math.round(drag.startVal + deltaY), PORTRAIT_MIN_H, getPortraitMaxHeight());
    drag.currentVal = nextH;

    // Direct 60 FPS DOM update (zero React re-renders during drag!)
    if (portraitSectionRef.current) {
      portraitSectionRef.current.style.setProperty("--mpad-portrait-h", `${nextH}px`);
    }
    document.documentElement.style.setProperty("--tf-mpad-portrait-h", `${nextH}px`);
  };

  const handlePortraitResizeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.kind !== "portrait" || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const committed = drag.moved ? drag.currentVal : null;
    dragRef.current.kind = null;
    dragRef.current.pointerId = null;
    setDraggingPortrait(false);

    if (committed !== null) {
      setPortraitHeight(committed);
      writeStoredNumber(PORTRAIT_HEIGHT_STORAGE_KEY, committed);
    }
  };

  const handlePortraitResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const base = portraitHeight ?? portraitSectionRef.current?.offsetHeight ?? PORTRAIT_DEFAULT_H;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = clamp(Math.round(base + 16), PORTRAIT_MIN_H, getPortraitMaxHeight());
      setPortraitHeight(next);
      writeStoredNumber(PORTRAIT_HEIGHT_STORAGE_KEY, next);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = clamp(Math.round(base - 16), PORTRAIT_MIN_H, getPortraitMaxHeight());
      setPortraitHeight(next);
      writeStoredNumber(PORTRAIT_HEIGHT_STORAGE_KEY, next);
    } else if (e.key === "Home" || e.key === "0") {
      e.preventDefault();
      resetPortraitHeight();
    }
  };

  const handleLandscapeLiftDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const now = performance.now();
    const prevTap = lastHandleTapRef.current;
    if (prevTap && prevTap.kind === "landscape" && now - prevTap.at < 320) {
      lastHandleTapRef.current = null;
      resetLandscapeLift();
      return;
    }
    lastHandleTapRef.current = { kind: "landscape", at: now };

    dragRef.current = {
      kind: "landscape",
      pointerId: e.pointerId,
      startY: e.clientY,
      startVal: landscapeLift,
      currentVal: landscapeLift,
      moved: false,
    };
    setDraggingLandscape(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handleLandscapeLiftMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.kind !== "landscape" || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const deltaY = drag.startY - e.clientY; // Dragging UP raises joystick & skill arc
    if (Math.abs(deltaY) > 5) {
      drag.moved = true;
      lastHandleTapRef.current = null;
    }
    const nextLift = clamp(
      Math.round(drag.startVal + deltaY),
      LANDSCAPE_MIN_LIFT,
      getLandscapeMaxLift()
    );
    drag.currentVal = nextLift;

    if (landscapeRootRef.current) {
      landscapeRootRef.current.style.setProperty("--mpad-landscape-lift", `${nextLift}px`);
    }
  };

  const handleLandscapeLiftEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.kind !== "landscape" || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const committed = drag.moved ? drag.currentVal : null;
    dragRef.current.kind = null;
    dragRef.current.pointerId = null;
    setDraggingLandscape(false);

    if (committed !== null) {
      setLandscapeLift(committed);
      writeStoredNumber(LANDSCAPE_LIFT_STORAGE_KEY, committed === 0 ? null : committed);
    }
  };

  const handleLandscapeLiftKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = clamp(landscapeLift + 12, LANDSCAPE_MIN_LIFT, getLandscapeMaxLift());
      setLandscapeLift(next);
      writeStoredNumber(LANDSCAPE_LIFT_STORAGE_KEY, next);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = clamp(landscapeLift - 12, LANDSCAPE_MIN_LIFT, getLandscapeMaxLift());
      setLandscapeLift(next);
      writeStoredNumber(LANDSCAPE_LIFT_STORAGE_KEY, next === 0 ? null : next);
    } else if (e.key === "Home" || e.key === "0") {
      e.preventDefault();
      resetLandscapeLift();
    }
  };

  if (mode === "hidden") return null;

  if (mode === "desktop") {
    if (!desktopBar) return null;
    return (
      <div
        data-tour={dataTour}
        data-mpad-mode="desktop"
        className={`tf-mpad-desktop ${className ?? ""}`.trim()}
      >
        {desktopBar}
      </div>
    );
  }

  const clampedSkills = skills.slice(0, 3);

  // ================= 1. MOBILE PORTRAIT: GAME BOY HANDHELD DECK =================
  if (mode === "portrait") {
    const bSkill = clampedSkills[0];
    const shoulderSkills = clampedSkills.slice(1, 3);
    const portraitStyle =
      portraitHeight !== null
        ? ({ "--mpad-portrait-h": `${portraitHeight}px` } as React.CSSProperties)
        : undefined;

    return (
      <section
        ref={portraitSectionRef}
        aria-label={ariaLabel}
        data-tour={dataTour}
        data-mpad-mode="portrait"
        data-mpad-theme={theme}
        data-resizing={draggingPortrait ? "true" : undefined}
        style={portraitStyle}
        className={`tf-mpad tf-mpad--portrait ${className ?? ""}`.trim()}
      >
        {/* Top vertical drag-resize bar (drag up/down to match thumb placement; double-tap resets) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Drag up or down to adjust controller height for your thumbs"
          aria-orientation="vertical"
          aria-valuemin={PORTRAIT_MIN_H}
          aria-valuemax={getPortraitMaxHeight()}
          aria-valuenow={Math.round(portraitHeight ?? PORTRAIT_DEFAULT_H)}
          title="Drag up or down to fit your thumbs (double-tap to reset)"
          data-dragging={draggingPortrait ? "true" : undefined}
          onPointerDown={handlePortraitResizeDown}
          onPointerMove={handlePortraitResizeMove}
          onPointerUp={handlePortraitResizeEnd}
          onPointerCancel={handlePortraitResizeEnd}
          onLostPointerCapture={handlePortraitResizeEnd}
          onDoubleClick={resetPortraitHeight}
          onKeyDown={handlePortraitResizeKeyDown}
          onContextMenu={(e) => e.preventDefault()}
          className="tf-mpad__resize-bar"
        >
          <span className="tf-mpad__resize-pill" aria-hidden="true" />
          {draggingPortrait && (
            <span className="tf-mpad__resize-tip" aria-hidden="true">
              Drag to thumb height · Double-tap to reset
            </span>
          )}
        </div>

        <div className="tf-mpad__deck-body">
          <div className="tf-mpad__deck-grid">
            {/* Left Thumb Zone: Tactile Handheld Analog Thumbstick */}
            <div className="tf-mpad__joy-col">
              {!hideJoystick && (
                <Thumbstick
                  mode="portrait"
                  disabled={moveDisabled}
                  onMove={onMove}
                />
              )}
            </div>

            {/* Center Strip: Optional Status/Quick Slot + Classic Console Vents */}
            <div className="tf-mpad__center-col">
              {centerSlot && (
                <div className="tf-mpad__center-slot">{centerSlot}</div>
              )}
              <div className="tf-mpad__vents" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>

            {/* Right Thumb Zone: Shoulder X/Y Pills + Angled B & A Circular Buttons */}
            <div className="tf-mpad__right-col">
              {shoulderSkills.length > 0 && (
                <div className="tf-mpad__shoulders">
                  {shoulderSkills.map((skill) => (
                    <PadButton key={skill.id} action={skill} variant="pill" />
                  ))}
                </div>
              )}

              <div className="tf-mpad__ba-cluster">
                {bSkill && (
                  <div className="tf-mpad__ba-slot tf-mpad__ba-slot--b">
                    <PadButton action={bSkill} variant="gb-b" />
                    <span className="tf-mpad__ba-imprint" aria-hidden="true">
                      B
                    </span>
                  </div>
                )}

                <div className="tf-mpad__ba-slot tf-mpad__ba-slot--a">
                  <PadButton action={mainAction} variant="gb-a" />
                  <span className="tf-mpad__ba-imprint" aria-hidden="true">
                    A
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ================= 2. MOBILE LANDSCAPE: MLBB DUAL-THUMB FLOATING OVERLAY =================
  const landscapeStyle = {
    "--mpad-landscape-lift": `${landscapeLift}px`,
  } as React.CSSProperties;

  return (
    <div
      ref={landscapeRootRef}
      role="region"
      aria-label={ariaLabel}
      data-tour={dataTour}
      data-mpad-mode="landscape"
      data-mpad-theme={theme}
      data-resizing={draggingLandscape ? "true" : undefined}
      style={landscapeStyle}
      className={`tf-mpad tf-mpad--landscape ${className ?? ""}`.trim()}
    >
      {/* Bottom-Left: MLBB Floating Virtual Joystick */}
      {!hideJoystick && (
        <Thumbstick
          mode="landscape"
          disabled={moveDisabled}
          onMove={onMove}
        />
      )}

      {/* Bottom-Center: Discreet Vertical Thumb-Height Lift Handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Drag up or down to move landscape controls to your thumb height"
        aria-orientation="vertical"
        aria-valuemin={LANDSCAPE_MIN_LIFT}
        aria-valuemax={getLandscapeMaxLift()}
        aria-valuenow={Math.round(landscapeLift)}
        title="Drag up or down to lift controls (double-tap to reset)"
        data-dragging={draggingLandscape ? "true" : undefined}
        onPointerDown={handleLandscapeLiftDown}
        onPointerMove={handleLandscapeLiftMove}
        onPointerUp={handleLandscapeLiftEnd}
        onPointerCancel={handleLandscapeLiftEnd}
        onLostPointerCapture={handleLandscapeLiftEnd}
        onDoubleClick={resetLandscapeLift}
        onKeyDown={handleLandscapeLiftKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        className="tf-mpad__mlbb-lift"
      >
        <span className="tf-mpad__mlbb-lift-grip" aria-hidden="true" />
        {draggingLandscape && (
          <span className="tf-mpad__resize-tip" aria-hidden="true">
            Thumb height · Double-tap to reset
          </span>
        )}
      </div>

      {/* Bottom-Right: MLBB Radial Skill-Arc Cluster */}
      <div className="tf-mpad__mlbb-arc">
        {clampedSkills.map((skill, idx) => {
          const deg = MLBB_SKILL_ANGLES_DEG[idx] ?? 95;
          const rad = (deg * Math.PI) / 180;
          // Standard math angles: 0° = right, 90° = up, 180° = left.
          // Anchor Main button center sits at right = 8px + mainSize/2, bottom = 8px + mainSize/2.
          // Moving by (cos * R, sin * R) means:
          //   rightOffset  = (8px + mainSize/2) - cos(rad) * R
          //   bottomOffset = (8px + mainSize/2) + sin(rad) * R
          const negCos = -Math.cos(rad);
          const sinVal = Math.sin(rad);
          const rightExpr =
            negCos >= 0
              ? `calc(8px + var(--mpad-main-size) / 2 + ${negCos.toFixed(4)} * var(--mpad-arc-r))`
              : `calc(8px + var(--mpad-main-size) / 2 - ${Math.abs(negCos).toFixed(4)} * var(--mpad-arc-r))`;
          const bottomExpr =
            sinVal >= 0
              ? `calc(8px + var(--mpad-main-size) / 2 + ${sinVal.toFixed(4)} * var(--mpad-arc-r))`
              : `calc(8px + var(--mpad-main-size) / 2 - ${Math.abs(sinVal).toFixed(4)} * var(--mpad-arc-r))`;
          return (
            <div
              key={skill.id}
              className="tf-mpad__mlbb-skill"
              style={{
                right: rightExpr,
                bottom: bottomExpr,
              }}
            >
              <PadButton action={skill} variant="mlbb-skill" />
            </div>
          );
        })}

        <div className="tf-mpad__mlbb-anchor">
          <PadButton action={mainAction} variant="mlbb-main" />
        </div>
      </div>
    </div>
  );
}
