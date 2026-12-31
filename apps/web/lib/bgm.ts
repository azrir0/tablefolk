/**
 * Cozy Background Music (BGM) Engine for TableFolk.
 *
 * Features:
 * - Maps `"lobby"` and all 13 playable game slugs to their MP3 tracks under `/audio/bgm/`
 *   with canonical human-friendly display names.
 * - Smooth ~700ms crossfade between tracks with seamless looping and zero harsh cuts.
 * - Graceful autoplay unlock: listens once for `pointerdown` / `keydown` when initial
 *   playback is blocked by browser policy, with zero unhandled promise rejections.
 * - Smooth voice-chat ducking (`setVoiceDucking(active)` -> 32% gain while in voice).
 * - Persists muted state & volume (default 0.38) in `localStorage`.
 */

const STORAGE_MUTED_KEY = "tablefolk_bgm_muted";
const STORAGE_VOLUME_KEY = "tablefolk_bgm_volume";
const DEFAULT_VOLUME = 0.38;
const VOICE_DUCK_FACTOR = 0.32;
const CROSSFADE_MS = 700;
const DUCK_RAMP_MS = 320;
const MUTE_RAMP_MS = 180;

export interface BgmTrackInfo {
  key: string;
  url: string;
  label: string;
}

export const BGM_TRACKS: Record<string, BgmTrackInfo> = {
  lobby: {
    key: "lobby",
    url: "/audio/bgm/lobby-cafe.mp3",
    label: "Sunlit Oak Café",
  },
  "treasure-trails": {
    key: "treasure-trails",
    url: "/audio/bgm/bgm-treasure-trails.mp3",
    label: "Gold Mole",
  },
  hearthvale: {
    key: "hearthvale",
    url: "/audio/bgm/bgm-hearthvale.mp3",
    label: "Tile Town",
  },
  "velvet-masque": {
    key: "velvet-masque",
    url: "/audio/bgm/bgm-velvet-masque.mp3",
    label: "Mask Swap",
  },
  "sunstone-guild": {
    key: "sunstone-guild",
    url: "/audio/bgm/bgm-sunstone-guild.mp3",
    label: "Gem Craft",
  },
  harborreach: {
    key: "harborreach",
    url: "/audio/bgm/bgm-harborreach.mp3",
    label: "Hex Island",
  },
  dawnspire: {
    key: "dawnspire",
    url: "/audio/bgm/bgm-dawnspire.mp3",
    label: "Wonder Draft",
  },
  "lantern-watch": {
    key: "lantern-watch",
    url: "/audio/bgm/bgm-lantern-watch.mp3",
    label: "Spy Vote",
  },
  "grand-promenade": {
    key: "grand-promenade",
    url: "/audio/bgm/bgm-grand-promenade.mp3",
    label: "Rent King",
  },
  "gilded-deeds": {
    key: "gilded-deeds",
    url: "/audio/bgm/bgm-gilded-deeds.mp3",
    label: "Deal Steal",
  },
  "chroma-flip": {
    key: "chroma-flip",
    url: "/audio/bgm/bgm-chroma-flip.mp3",
    label: "One Card",
  },
  "sketch-relay": {
    key: "sketch-relay",
    url: "/audio/bgm/bgm-sketch-relay.mp3",
    label: "Draw Chain",
  },
  "bistro-pass": {
    key: "bistro-pass",
    url: "/audio/bgm/bgm-bistro-pass.mp3",
    label: "Chef Pass",
  },
  "skillet-rush": {
    key: "skillet-rush",
    url: "/audio/bgm/bgm-skillet-rush.mp3",
    label: "Cook Rush",
  },
  "crowd-hunt": {
    key: "crowd-hunt",
    url: "/audio/bgm/bgm-crowd-hunt.mp3",
    label: "Crowd Hunt",
  },
  "night-trial": {
    key: "night-trial",
    url: "/audio/bgm/bgm-night-trial-night.mp3",
    label: "Night Trial — Midnight",
  },
  "night-trial-day": {
    key: "night-trial-day",
    url: "/audio/bgm/bgm-night-trial-day.mp3",
    label: "Night Trial — Town Square",
  },
  "night-trial-night": {
    key: "night-trial-night",
    url: "/audio/bgm/bgm-night-trial-night.mp3",
    label: "Night Trial — Midnight",
  },
  "night-trial-trial": {
    key: "night-trial-trial",
    url: "/audio/bgm/bgm-night-trial-trial.mp3",
    label: "Night Trial — On Trial",
  },
};

export interface BgmSnapshot {
  trackKey: string | null;
  trackUrl: string | null;
  trackLabel: string;
  muted: boolean;
  volume: number;
  effectiveVolume: number;
  voiceDucking: boolean;
  isPlaying: boolean;
  autoplayBlocked: boolean;
}

interface AudioSlot {
  id: number;
  trackKey: string;
  url: string;
  audio: HTMLAudioElement;
  /** Current normalized fade level in [0, 1]. */
  fade: number;
  /** Target normalized fade level in [0, 1]. */
  targetFade: number;
  /** Duration of current fade ramp in ms. */
  fadeDurationMs: number;
  /** True when fading out permanently and ready to be disposed at fade === 0. */
  disposing: boolean;
  /** True when fading out temporarily for mute pause. */
  pausingForMute: boolean;
  /** Guard against stale async play() rejections after disposal. */
  disposed: boolean;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_VOLUME;
  return Math.max(0, Math.min(1, v));
}

function resolveTrackInfo(trackKey: string): BgmTrackInfo {
  const known = BGM_TRACKS[trackKey];
  if (known) return known;
  const normalized = trackKey.trim().toLowerCase();
  if (BGM_TRACKS[normalized]) return BGM_TRACKS[normalized]!;
  const fallbackLabel = normalized
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  return {
    key: normalized,
    url: `/audio/bgm/bgm-${encodeURIComponent(normalized)}.mp3`,
    label: fallbackLabel || "Sunlit Oak Café",
  };
}

class CozyBgmEngine {
  private hydrated = false;
  private muted = false;
  private volume = DEFAULT_VOLUME;
  private voiceDucking = false;
  private duckLevel = 1;
  private trackKey: string | null = null;
  private trackUrl: string | null = null;
  private trackLabel = BGM_TRACKS.lobby!.label;
  private isPlaying = false;
  private autoplayBlocked = false;

  private currentSlot: AudioSlot | null = null;
  private fadingOutSlots: AudioSlot[] = [];
  private nextSlotId = 1;

  private tickHandle: number | null = null;
  private tickUsesRaf = false;
  private lastTickTime = 0;

  private unlockListenersArmed = false;
  private listeners = new Set<() => void>();
  private cachedSnapshot: BgmSnapshot;

  constructor() {
    this.cachedSnapshot = this.buildSnapshot();
  }

  private buildSnapshot(): BgmSnapshot {
    const effective = this.muted
      ? 0
      : Number((this.volume * (this.voiceDucking ? VOICE_DUCK_FACTOR : 1)).toFixed(4));
    return {
      trackKey: this.trackKey,
      trackUrl: this.trackUrl,
      trackLabel: this.trackLabel,
      muted: this.muted,
      volume: this.volume,
      effectiveVolume: effective,
      voiceDucking: this.voiceDucking,
      isPlaying: this.isPlaying,
      autoplayBlocked: this.autoplayBlocked,
    };
  }

  private ensureHydrated() {
    if (this.hydrated || typeof window === "undefined") return;
    this.hydrated = true;
    let changed = false;
    try {
      const savedMuted = window.localStorage.getItem(STORAGE_MUTED_KEY);
      if (savedMuted === "1" || savedMuted === "true") {
        this.muted = true;
        changed = true;
      } else if (savedMuted === "0" || savedMuted === "false") {
        this.muted = false;
      }

      const savedVol = window.localStorage.getItem(STORAGE_VOLUME_KEY);
      if (savedVol !== null) {
        const parsed = Number.parseFloat(savedVol);
        if (Number.isFinite(parsed)) {
          const clamped = clamp01(parsed);
          if (clamped !== this.volume) {
            this.volume = clamped;
            changed = true;
          }
        }
      }
    } catch {
      // Ignore storage access errors (private mode / restricted iframes).
    }
    if (changed) {
      this.cachedSnapshot = this.buildSnapshot();
    }
  }

  private emit() {
    const next = this.buildSnapshot();
    const prev = this.cachedSnapshot;
    if (
      prev.trackKey === next.trackKey &&
      prev.trackUrl === next.trackUrl &&
      prev.trackLabel === next.trackLabel &&
      prev.muted === next.muted &&
      prev.volume === next.volume &&
      prev.effectiveVolume === next.effectiveVolume &&
      prev.voiceDucking === next.voiceDucking &&
      prev.isPlaying === next.isPlaying &&
      prev.autoplayBlocked === next.autoplayBlocked
    ) {
      return;
    }
    this.cachedSnapshot = next;
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber errors.
      }
    }
  }

  private persistState() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_MUTED_KEY, this.muted ? "1" : "0");
      window.localStorage.setItem(STORAGE_VOLUME_KEY, String(Number(this.volume.toFixed(3))));
    } catch {
      // Ignore storage errors.
    }
  }

  private armUnlockListeners() {
    if (this.unlockListenersArmed || typeof window === "undefined") return;
    this.unlockListenersArmed = true;
    window.addEventListener("pointerdown", this.handleUserGestureUnlock, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", this.handleUserGestureUnlock, {
      capture: true,
      passive: true,
    });
  }

  private disarmUnlockListeners() {
    if (!this.unlockListenersArmed || typeof window === "undefined") return;
    this.unlockListenersArmed = false;
    window.removeEventListener("pointerdown", this.handleUserGestureUnlock, true);
    window.removeEventListener("keydown", this.handleUserGestureUnlock, true);
  }

  private handleUserGestureUnlock = () => {
    this.disarmUnlockListeners();
    this.unlock();
  };

  private createSlot(info: BgmTrackInfo): AudioSlot | null {
    if (typeof window === "undefined" || typeof Audio === "undefined") return null;
    const audio = new Audio(info.url);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    audio.muted = this.muted;

    const slot: AudioSlot = {
      id: this.nextSlotId++,
      trackKey: info.key,
      url: info.url,
      audio,
      fade: 0,
      targetFade: this.muted ? 0 : 1,
      fadeDurationMs: CROSSFADE_MS,
      disposing: false,
      pausingForMute: false,
      disposed: false,
    };

    audio.addEventListener("error", () => {
      if (slot.disposed) return;
      if (this.currentSlot?.id === slot.id) {
        this.isPlaying = false;
        this.emit();
      }
    });

    return slot;
  }

  private disposeSlot(slot: AudioSlot) {
    if (slot.disposed) return;
    slot.disposed = true;
    try {
      slot.audio.pause();
      slot.audio.removeAttribute("src");
      slot.audio.load();
    } catch {
      // Ignore media cleanup errors.
    }
  }

  private applySlotVolume(slot: AudioSlot) {
    if (slot.disposed) return;
    const effective = clamp01(this.volume * this.duckLevel * slot.fade);
    try {
      slot.audio.volume = effective;
      slot.audio.muted = this.muted && effective <= 0.0001;
    } catch {
      // Some platforms restrict programmatic volume writes; mute fallback still works.
    }
  }

  private startPlayback(slot: AudioSlot) {
    if (slot.disposed || this.muted) return;
    slot.pausingForMute = false;
    slot.targetFade = 1;
    slot.fadeDurationMs = CROSSFADE_MS;
    try {
      slot.audio.muted = false;
      this.applySlotVolume(slot);
      const playPromise = slot.audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            if (slot.disposed || this.currentSlot?.id !== slot.id || this.muted) return;
            this.autoplayBlocked = false;
            this.isPlaying = true;
            this.disarmUnlockListeners();
            this.ensureTicking();
            this.emit();
          })
          .catch((err: unknown) => {
            if (slot.disposed || this.currentSlot?.id !== slot.id) return;
            const errName = err instanceof DOMException ? err.name : "";
            // AbortError happens when switching tracks rapidly; don't mark autoplay blocked.
            if (errName === "AbortError") return;
            this.isPlaying = false;
            this.autoplayBlocked = true;
            this.armUnlockListeners();
            this.emit();
          });
      } else {
        this.autoplayBlocked = false;
        this.isPlaying = true;
        this.disarmUnlockListeners();
        this.ensureTicking();
        this.emit();
      }
    } catch {
      if (slot.disposed || this.currentSlot?.id !== slot.id) return;
      this.isPlaying = false;
      this.autoplayBlocked = true;
      this.armUnlockListeners();
      this.emit();
    }
  }

  private ensureTicking() {
    if (this.tickHandle !== null || typeof window === "undefined") return;
    this.lastTickTime = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.scheduleNextTick();
  }

  private scheduleNextTick() {
    if (typeof window === "undefined") return;
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    if (!hidden && typeof window.requestAnimationFrame === "function") {
      this.tickUsesRaf = true;
      this.tickHandle = window.requestAnimationFrame(this.onTick);
    } else {
      this.tickUsesRaf = false;
      this.tickHandle = window.setTimeout(
        () => this.onTick(typeof performance !== "undefined" ? performance.now() : Date.now()),
        32
      );
    }
  }

  private onTick = (now: number) => {
    this.tickHandle = null;
    const dt = Math.max(0, Math.min(120, now - this.lastTickTime));
    this.lastTickTime = now;

    let needsMoreTicks = false;

    // 1. Smooth voice-ducking gain ramp
    const targetDuck = this.voiceDucking ? VOICE_DUCK_FACTOR : 1;
    if (Math.abs(this.duckLevel - targetDuck) > 0.002) {
      const step = dt / DUCK_RAMP_MS;
      if (this.duckLevel < targetDuck) {
        this.duckLevel = Math.min(targetDuck, this.duckLevel + step);
      } else {
        this.duckLevel = Math.max(targetDuck, this.duckLevel - step);
      }
      needsMoreTicks = true;
    } else {
      this.duckLevel = targetDuck;
    }

    // 2. Active track fade ramp
    if (this.currentSlot && !this.currentSlot.disposed) {
      const slot = this.currentSlot;
      if (Math.abs(slot.fade - slot.targetFade) > 0.002) {
        const step = dt / Math.max(16, slot.fadeDurationMs);
        if (slot.fade < slot.targetFade) {
          slot.fade = Math.min(slot.targetFade, slot.fade + step);
        } else {
          slot.fade = Math.max(slot.targetFade, slot.fade - step);
        }
        needsMoreTicks = true;
      } else {
        slot.fade = slot.targetFade;
      }

      this.applySlotVolume(slot);

      if (slot.pausingForMute && slot.fade <= 0.002) {
        slot.fade = 0;
        slot.pausingForMute = false;
        try {
          slot.audio.pause();
          slot.audio.muted = true;
        } catch {
          // Ignore pause errors.
        }
      }
    }

    // 3. Outgoing crossfade slots
    const remaining: AudioSlot[] = [];
    for (const slot of this.fadingOutSlots) {
      if (slot.disposed) continue;
      const step = dt / Math.max(16, slot.fadeDurationMs);
      slot.fade = Math.max(0, slot.fade - step);
      this.applySlotVolume(slot);
      if (slot.fade <= 0.002) {
        this.disposeSlot(slot);
      } else {
        remaining.push(slot);
        needsMoreTicks = true;
      }
    }
    this.fadingOutSlots = remaining;

    if (needsMoreTicks) {
      this.scheduleNextTick();
    }
  };

  public setTrack = (trackKey: string | null): void => {
    this.ensureHydrated();

    if (!trackKey) {
      if (this.currentSlot) {
        const outgoing = this.currentSlot;
        this.currentSlot = null;
        outgoing.disposing = true;
        outgoing.targetFade = 0;
        outgoing.fadeDurationMs = CROSSFADE_MS;
        this.fadingOutSlots.push(outgoing);
        this.ensureTicking();
      }
      this.trackKey = null;
      this.trackUrl = null;
      this.isPlaying = false;
      this.autoplayBlocked = false;
      this.emit();
      return;
    }

    const info = resolveTrackInfo(trackKey);

    // Already playing this exact track or URL: keep playback seamless without restarting.
    if (
      (this.trackKey === info.key || this.trackUrl === info.url) &&
      this.currentSlot &&
      !this.currentSlot.disposed
    ) {
      if (this.trackKey !== info.key || this.trackLabel !== info.label) {
        this.trackKey = info.key;
        this.trackLabel = info.label;
        this.emit();
      }
      if (!this.muted && this.currentSlot.audio.paused) {
        this.startPlayback(this.currentSlot);
      }
      return;
    }

    // Move previous slot into smooth crossfade-out queue.
    if (this.currentSlot && !this.currentSlot.disposed) {
      const outgoing = this.currentSlot;
      this.currentSlot = null;
      if (outgoing.audio.paused || outgoing.fade <= 0.002) {
        this.disposeSlot(outgoing);
      } else {
        outgoing.disposing = true;
        outgoing.pausingForMute = false;
        outgoing.targetFade = 0;
        outgoing.fadeDurationMs = CROSSFADE_MS;
        this.fadingOutSlots.push(outgoing);
        this.ensureTicking();
      }
    }

    this.trackKey = info.key;
    this.trackUrl = info.url;
    this.trackLabel = info.label;

    const nextSlot = this.createSlot(info);
    this.currentSlot = nextSlot;

    if (this.muted || !nextSlot) {
      this.isPlaying = false;
      this.emit();
      return;
    }

    this.startPlayback(nextSlot);
    this.emit();
  };

  public setMuted = (m: boolean): void => {
    this.ensureHydrated();
    const nextMuted = Boolean(m);
    if (this.muted === nextMuted) return;

    this.muted = nextMuted;
    this.persistState();

    if (nextMuted) {
      this.isPlaying = false;
      this.autoplayBlocked = false;
      this.disarmUnlockListeners();

      if (this.currentSlot && !this.currentSlot.disposed) {
        this.currentSlot.pausingForMute = true;
        this.currentSlot.targetFade = 0;
        this.currentSlot.fadeDurationMs = MUTE_RAMP_MS;
        this.ensureTicking();
      }
      for (const slot of this.fadingOutSlots) {
        slot.fadeDurationMs = MUTE_RAMP_MS;
      }
      this.emit();
      return;
    }

    // Unmuting: resume current slot or create one if trackKey is set.
    if (this.trackKey) {
      if (!this.currentSlot || this.currentSlot.disposed) {
        const info = resolveTrackInfo(this.trackKey);
        this.currentSlot = this.createSlot(info);
      }
      if (this.currentSlot) {
        this.currentSlot.fadeDurationMs = MUTE_RAMP_MS;
        this.startPlayback(this.currentSlot);
      }
    }
    this.emit();
  };

  public isMuted = (): boolean => {
    this.ensureHydrated();
    return this.muted;
  };

  public setVolume = (v: number): void => {
    this.ensureHydrated();
    const clamped = clamp01(v);
    if (Math.abs(this.volume - clamped) < 0.0005) return;
    this.volume = clamped;
    this.persistState();

    if (this.currentSlot && !this.currentSlot.disposed) {
      this.applySlotVolume(this.currentSlot);
    }
    for (const slot of this.fadingOutSlots) {
      this.applySlotVolume(slot);
    }
    this.emit();
  };

  public getVolume = (): number => {
    this.ensureHydrated();
    return this.volume;
  };

  public setVoiceDucking = (active: boolean): void => {
    this.ensureHydrated();
    const next = Boolean(active);
    if (this.voiceDucking === next) return;
    this.voiceDucking = next;
    this.ensureTicking();
    this.emit();
  };

  public unlock = (): void => {
    this.ensureHydrated();
    if (this.muted || !this.trackKey) return;

    if (!this.currentSlot || this.currentSlot.disposed) {
      const info = resolveTrackInfo(this.trackKey);
      this.currentSlot = this.createSlot(info);
    }
    if (this.currentSlot && (this.currentSlot.audio.paused || this.autoplayBlocked)) {
      this.startPlayback(this.currentSlot);
    }
  };

  public subscribe = (cb: () => void): (() => void) => {
    this.ensureHydrated();
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  public getSnapshot = (): BgmSnapshot => {
    this.ensureHydrated();
    return this.cachedSnapshot;
  };
}

export const bgmEngine = new CozyBgmEngine();
