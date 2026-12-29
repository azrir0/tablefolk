import * as Phaser from "phaser";
import {
  CozyCafeScene,
  type CafeEngineCallbacks,
  type SyncedPlayerSnapshot,
  type SyncedTableSnapshot,
} from "./CafeScene.js";

export type {
  CafeEngineCallbacks,
  SyncedPlayerSnapshot,
  SyncedSeatSnapshot,
  SyncedTableSnapshot,
} from "./CafeScene.js";

export interface CafeEngineOptions {
  maxFps?: number;
}

export interface CafeEngineHandle {
  setLocalSessionId: (sessionId: string) => void;
  syncPlayers: (players: SyncedPlayerSnapshot[]) => void;
  syncTables: (tables: SyncedTableSnapshot[]) => void;
  setJoystickVector: (vx: number, vy: number) => void;
  triggerNearbyInteract: () => void;
  setPaused: (paused: boolean) => void;
  setMaxFps: (fps: number) => void;
  resetInput: () => void;
  destroy: () => void;
}

export function mountCafeEngine(
  parent: HTMLElement,
  callbacks: CafeEngineCallbacks,
  options?: CafeEngineOptions
): CafeEngineHandle {
  // Cap DPR to 1.5x on touch/mobile GPUs and 2x on desktop (avoids 9x pixel fill rate on 3x phones)
  const isTouchDevice =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(pointer: coarse)")?.matches ||
      (typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0));
  const maxDpr = isTouchDevice ? 1.5 : 2;
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), maxDpr);
  const initialFps = Math.max(30, Math.min(120, Math.round(options?.maxFps ?? 120)));

  const scene = new CozyCafeScene();
  scene.configure(callbacks, dpr);

  const cssWidth = () => Math.max(1, parent.clientWidth || 960);
  const cssHeight = () => Math.max(1, parent.clientHeight || 640);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: Math.round(cssWidth() * dpr),
    height: Math.round(cssHeight() * dpr),
    backgroundColor: "#F3E7D3",
    antialias: true,
    fps: {
      limit: initialFps,
      target: initialFps,
      smoothStep: false,
    },
    render: {
      antialias: true,
      antialiasGL: true,
      roundPixels: false,
    },
    scale: {
      // Backing buffer is DPR× larger; zoom 1/DPR keeps the CSS display size identical
      mode: Phaser.Scale.NONE,
      zoom: 1 / dpr,
    },
    scene: [scene],
  });

  let targetMaxFps = initialFps;
  const applyMaxFps = (fps: number) => {
    const safeFps = Math.max(30, Math.min(120, Math.round(fps || 120)));
    targetMaxFps = safeFps;
    const loop = game.loop as Phaser.Core.TimeStep & {
      _limitRate?: number;
      _target?: number;
    };
    if (!loop) return;
    loop.fpsLimit = safeFps;
    loop.targetFps = safeFps;
    loop._target = 1000 / safeFps;
    // At 120 (Max), run truly uncapped (0ms limit) so native VSync never drops a frame;
    // below 120, apply 1.5ms tolerance so RAF jitter doesn't halve 60/90Hz refresh rates.
    loop._limitRate = safeFps >= 120 ? 0 : Math.max(0, 1000 / safeFps - 1.5);
  };
  applyMaxFps(initialFps);
  game.events.once(Phaser.Core.Events.READY, () => applyMaxFps(targetMaxFps));

  let destroyed = false;
  let lastW = 0;
  let lastH = 0;
  const fitToParent = () => {
    if (destroyed || !game.scale) return;
    const w = cssWidth();
    const h = cssHeight();
    if (w === lastW && h === lastH) {
      game.scale.refresh();
      return;
    }
    lastW = w;
    lastH = h;
    game.scale.resize(Math.round(w * dpr), Math.round(h * dpr));
    game.scale.refresh();
  };

  const resizeObserver =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => fitToParent()) : null;
  resizeObserver?.observe(parent);
  window.addEventListener("resize", fitToParent);
  window.addEventListener("orientationchange", fitToParent);

  return {
    setLocalSessionId: (sid) => scene.setLocalSessionId(sid),
    syncPlayers: (players) => scene.syncPlayers(players),
    syncTables: (tables) => scene.syncTables(tables),
    setJoystickVector: (vx, vy) => scene.setJoystickVector(vx, vy),
    triggerNearbyInteract: () => scene.triggerNearbyInteract(),
    setPaused: (paused) => {
      if (paused) {
        game.loop.sleep();
      } else {
        game.loop.wake();
        fitToParent();
      }
    },
    setMaxFps: (fps) => {
      if (!destroyed) applyMaxFps(fps);
    },
    resetInput: () => {
      scene.resetInput();
      fitToParent();
    },
    destroy: () => {
      destroyed = true;
      resizeObserver?.disconnect();
      window.removeEventListener("resize", fitToParent);
      window.removeEventListener("orientationchange", fitToParent);
      game.destroy(true);
    },
  };
}
