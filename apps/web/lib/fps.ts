/**
 * Global Frame Rate (FPS) Preference Store & Live Rendered-FPS Tracker.
 *
 * - Supports 30, 60, 90, and 120 FPS caps (persisted in localStorage).
 * - Uses a slight timing tolerance (1.5 ms) so 60 Hz / 120 Hz displays never
 *   accidentally drop to half rate due to sub-millisecond RAF jitter.
 * - Tracks true rendered FPS reported by active engines (Phaser Café,
 *   Crowd Hunt Canvas, Cook Rush Canvas) with a lightweight fallback RAF
 *   probe when the HUD badge is enabled on non-canvas screens.
 */

export type TargetFps = 30 | 60 | 90 | 120;

export const FPS_OPTIONS: readonly TargetFps[] = [30, 60, 90, 120];

export const FPS_LABELS: Record<TargetFps, string> = {
  30: "Battery",
  60: "Standard",
  90: "Smooth",
  120: "Max",
};

const STORAGE_FPS_KEY = "tablefolk_target_fps";
const STORAGE_SHOW_FPS_KEY = "tablefolk_show_fps";

export interface FpsSnapshot {
  targetFps: TargetFps;
  showFps: boolean;
  liveFps: number;
}

export const SERVER_FPS_SNAPSHOT: FpsSnapshot = {
  targetFps: 120,
  showFps: false,
  liveFps: 0,
};

function isValidTargetFps(n: number): n is TargetFps {
  return n === 30 || n === 60 || n === 90 || n === 120;
}

/**
 * Returns the minimum frame interval in milliseconds for frame pacing.
 * At 120 FPS (Max), returns 0 so native VSync runs completely uncapped with zero jitter.
 * Below 120 FPS, subtracts 1.5 ms tolerance so minor RAF timestamp jitter never skips a valid frame.
 */
export function fpsToMinFrameMs(fps: TargetFps): number {
  if (fps >= 120) return 0;
  return Math.max(0, 1000 / fps - 1.5);
}

/** Detect iOS / iPadOS WebKit where Safari caps RAF to 60 Hz unless feature flag is toggled. */
export function isLikelyIosWebKit(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1);
  return isIOS;
}

class FpsSettingsStore {
  private targetFps: TargetFps = 120;
  private showFps = false;
  private liveFps = 0;
  private initialized = false;

  private listeners = new Set<() => void>();
  private snapshot: FpsSnapshot = SERVER_FPS_SNAPSHOT;

  // Rolling 500ms frame counter for accurate rendered FPS reporting
  private windowStartMs = 0;
  private framesInWindow = 0;
  private lastEngineReportMs = 0;
  private fallbackRafId = 0;
  private fallbackLastMs = 0;

  private ensureInitialized() {
    if (this.initialized || typeof window === "undefined") return;
    this.initialized = true;
    try {
      const rawFps = window.localStorage.getItem(STORAGE_FPS_KEY);
      if (rawFps) {
        const parsed = Number(rawFps);
        if (isValidTargetFps(parsed)) {
          this.targetFps = parsed;
        }
      }
      const rawShow = window.localStorage.getItem(STORAGE_SHOW_FPS_KEY);
      if (rawShow === "1") {
        this.showFps = true;
      }
    } catch {
      // Ignore storage access restrictions
    }
    this.rebuildSnapshot();
    this.syncFallbackProbe();
  }

  private rebuildSnapshot() {
    this.snapshot = {
      targetFps: this.targetFps,
      showFps: this.showFps,
      liveFps: this.liveFps,
    };
  }

  private emit() {
    this.rebuildSnapshot();
    for (const cb of this.listeners) {
      cb();
    }
  }

  private syncFallbackProbe() {
    if (typeof window === "undefined") return;
    const shouldRun = this.showFps && this.listeners.size > 0;
    if (!shouldRun && this.fallbackRafId) {
      cancelAnimationFrame(this.fallbackRafId);
      this.fallbackRafId = 0;
      return;
    }
    if (shouldRun && !this.fallbackRafId) {
      this.fallbackLastMs = performance.now();
      const tick = (now: number) => {
        if (!this.showFps || this.listeners.size === 0) {
          this.fallbackRafId = 0;
          return;
        }
        // Only count fallback RAF ticks when no game engine canvas is actively reporting frames
        if (now - this.lastEngineReportMs > 650) {
          const minMs = fpsToMinFrameMs(this.targetFps);
          if (now - this.fallbackLastMs >= minMs) {
            this.fallbackLastMs = now;
            this.accumulateFrame(now);
          }
        }
        this.fallbackRafId = requestAnimationFrame(tick);
      };
      this.fallbackRafId = requestAnimationFrame(tick);
    }
  }

  private accumulateFrame(nowMs: number) {
    if (!this.showFps) return;
    if (this.windowStartMs === 0) {
      this.windowStartMs = nowMs;
      this.framesInWindow = 1;
      return;
    }
    this.framesInWindow += 1;
    const elapsed = nowMs - this.windowStartMs;
    if (elapsed >= 500) {
      const measured = Math.round((this.framesInWindow * 1000) / elapsed);
      this.windowStartMs = nowMs;
      this.framesInWindow = 0;
      if (measured !== this.liveFps) {
        this.liveFps = measured;
        this.emit();
      }
    }
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.ensureInitialized();
    this.listeners.add(listener);
    this.syncFallbackProbe();
    return () => {
      this.listeners.delete(listener);
      this.syncFallbackProbe();
    };
  };

  public getSnapshot = (): FpsSnapshot => {
    this.ensureInitialized();
    return this.snapshot;
  };

  public getTargetFps = (): TargetFps => {
    this.ensureInitialized();
    return this.targetFps;
  };

  public setTargetFps = (fps: TargetFps) => {
    this.ensureInitialized();
    if (!isValidTargetFps(fps) || fps === this.targetFps) return;
    this.targetFps = fps;
    this.windowStartMs = 0;
    this.framesInWindow = 0;
    try {
      window.localStorage.setItem(STORAGE_FPS_KEY, String(fps));
    } catch {
      // Ignore
    }
    this.emit();
  };

  public setShowFps = (show: boolean) => {
    this.ensureInitialized();
    if (show === this.showFps) return;
    this.showFps = show;
    this.windowStartMs = 0;
    this.framesInWindow = 0;
    if (!show) {
      this.liveFps = 0;
    }
    try {
      window.localStorage.setItem(STORAGE_SHOW_FPS_KEY, show ? "1" : "0");
    } catch {
      // Ignore
    }
    this.emit();
    this.syncFallbackProbe();
  };

  /** Call once per rendered frame from Phaser Café, Crowd Hunt, or Cook Rush. */
  public recordFrame = (nowMs: number) => {
    this.lastEngineReportMs = nowMs;
    if (!this.showFps) return;
    this.accumulateFrame(nowMs);
  };
}

export const fpsStore = new FpsSettingsStore();
