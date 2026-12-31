/**
 * Hybrid Web Audio foley engine for TableFolk's 15 tabletop & party games.
 *
 * - Plays real CC0 / CC-BY OpenGameArt audio samples from `/audio/sfx/*` via
 *   Web Audio `AudioBuffer` caching with subtle organic pitch jitter (±4-6%)
 *   and per-cue cooldown throttling so rapid/held actions never distort.
 * - Lazily unlocks & loads audio only on user interaction (100% SSR safe,
 *   zero unhandled promise rejections).
 * - Provides an instant procedural Web Audio synthesizer fallback whenever a
 *   sample is still loading or unavailable, respecting `muted` across BOTH
 *   sampled and synthesized playback.
 */

const SFX_MUTED_STORAGE_KEY = "tablefolk_sfx_muted";

export const SFX_FILES = {
  // Kitchen (Cook Rush & Chef Pass)
  knifeChop: "/audio/sfx/knife-chop.mp3",
  kitchenWhisk: "/audio/sfx/kitchen-whisk.mp3",
  panSizzle: "/audio/sfx/pan-sizzle.mp3",
  potBubble: "/audio/sfx/pot-bubble.mp3",
  dishWash: "/audio/sfx/dish-wash.mp3",
  ovenDing: "/audio/sfx/oven-ding.mp3",
  orderBell: "/audio/sfx/order-bell.mp3",
  fireCrackle: "/audio/sfx/fire-crackle.mp3",
  extinguisherSpray: "/audio/sfx/extinguisher-spray.mp3",
  wrongBuzz: "/audio/sfx/wrong-buzz.mp3",
  itemPickup: "/audio/sfx/item-pickup.mp3",
  itemDrop: "/audio/sfx/item-drop.mp3",
  itemThrow: "/audio/sfx/item-throw.mp3",
  dashWhoosh: "/audio/sfx/dash-whoosh.mp3",
  trashDrop: "/audio/sfx/trash-drop.mp3",
  plateSnap: "/audio/sfx/plate-snap.mp3",

  // Crowd Hunt
  gateOpen: "/audio/sfx/gate-open.mp3",
  captureArrest: "/audio/sfx/capture-arrest.mp3",
  wrongArrest: "/audio/sfx/wrong-arrest.mp3",
  taskComplete: "/audio/sfx/task-complete.mp3",
  blendSip: "/audio/sfx/blend-sip.mp3",
  blendBrowse: "/audio/sfx/blend-browse.mp3",
  blendSit: "/audio/sfx/blend-sit.mp3",

  // Board & Dice
  diceRoll: "/audio/sfx/dice-roll.mp3",
  coinClink: "/audio/sfx/coin-clink.mp3",
  gemClink: "/audio/sfx/gem-clink.mp3",
  woodBuild: "/audio/sfx/wood-build.mp3",
  gavel: "/audio/sfx/gavel.mp3",

  // Night Trial (Social Deduction)
  nightBell: "/audio/sfx/night-bell.mp3",
  dawnBell: "/audio/sfx/dawn-bell.mp3",
  deathToll: "/audio/sfx/death-toll.mp3",
  jailLock: "/audio/sfx/jail-lock.mp3",
  swordDraw: "/audio/sfx/sword-draw.mp3",
  nightHeal: "/audio/sfx/night-heal.mp3",
  casebookOpen: "/audio/sfx/casebook-open.mp3",
  mayorFanfare: "/audio/sfx/mayor-fanfare.mp3",
  tricksterLaugh: "/audio/sfx/trickster-laugh.mp3",
  ghostWhisper: "/audio/sfx/ghost-whisper.mp3",

  // Cards, Social Deduction, Drawing & Core
  cardFlip: "/audio/sfx/card-flip.mp3",
  cardWhoosh: "/audio/sfx/card-whoosh.mp3",
  specialCard: "/audio/sfx/special-card.mp3",
  voteCast: "/audio/sfx/vote-cast.mp3",
  missionSuccess: "/audio/sfx/mission-success.mp3",
  missionSabotage: "/audio/sfx/mission-sabotage.mp3",
  pencilStroke: "/audio/sfx/pencil-stroke.mp3",
  erase: "/audio/sfx/erase.mp3",
  pageTurn: "/audio/sfx/page-turn.mp3",
  victory: "/audio/sfx/victory.mp3",
  defeat: "/audio/sfx/defeat.mp3",
  countdownTick: "/audio/sfx/countdown-tick.mp3",
  countdownGo: "/audio/sfx/countdown-go.mp3",
} as const;

export type SfxKey = keyof typeof SFX_FILES;

export const NIGHT_TRIAL_PRELOAD_KEYS: readonly SfxKey[] = [
  "nightBell",
  "dawnBell",
  "deathToll",
  "jailLock",
  "swordDraw",
  "nightHeal",
  "casebookOpen",
  "mayorFanfare",
  "tricksterLaugh",
  "ghostWhisper",
  "gavel",
  "voteCast",
  "pencilStroke",
  "erase",
  "pageTurn",
  "missionSuccess",
  "victory",
  "defeat",
];

const CORE_PRELOAD_KEYS: readonly SfxKey[] = [
  "countdownTick",
  "countdownGo",
  "cardFlip",
  "cardWhoosh",
  "woodBuild",
  "coinClink",
  "itemPickup",
  "victory",
  "defeat",
];

interface SamplePlayOptions {
  volume?: number;
  playbackRate?: number;
  jitter?: number;
  delay?: number;
}

export class CozySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private hydrated = false;
  private listeners = new Set<() => void>();

  private bufferCache = new Map<SfxKey, AudioBuffer>();
  private loadingPromises = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private failedKeys = new Set<SfxKey>();
  private activeSources = new Set<AudioBufferSourceNode>();
  private lastPlayedAt = new Map<string, number>();
  private corePreloaded = false;

  private ensureHydrated() {
    if (this.hydrated || typeof window === "undefined") return;
    this.hydrated = true;
    try {
      const saved = window.localStorage.getItem(SFX_MUTED_STORAGE_KEY);
      if (saved === "1" || saved === "true") {
        this.muted = true;
      } else if (saved === "0" || saved === "false") {
        this.muted = false;
      }
    } catch {
      // Ignore storage access restrictions (e.g. private browsing).
    }
  }

  private emit() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber errors.
      }
    }
  }

  public subscribe = (cb: () => void): (() => void) => {
    this.ensureHydrated();
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  public isMuted = (): boolean => {
    this.ensureHydrated();
    return this.muted;
  };

  public setMuted = (m: boolean) => {
    this.ensureHydrated();
    const next = Boolean(m);
    if (this.muted === next) return;
    this.muted = next;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(next ? 0 : 1, this.ctx.currentTime);
      } catch {
        // Ignore audio scheduling errors when context is closed.
      }
    }
    if (next) {
      this.stopActiveSamples();
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SFX_MUTED_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors.
      }
    }
    this.emit();
  };

  private stopActiveSamples() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped.
      }
    }
    this.activeSources.clear();
  }

  private getContext(): AudioContext | null {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      try {
        void this.ctx.resume().catch(() => undefined);
      } catch {
        // Ignore resume errors prior to user gesture.
      }
    }
    if (this.masterGain && !this.muted) {
      try {
        this.masterGain.gain.setValueAtTime(1, this.ctx.currentTime);
      } catch {
        // Ignore gain updates if closed.
      }
    }
    if (!this.corePreloaded) {
      this.corePreloaded = true;
      this.preload(CORE_PRELOAD_KEYS);
    }
    return this.ctx;
  }

  private getDestination(ctx: AudioContext): AudioNode {
    if (this.masterGain) return this.masterGain;
    return ctx.destination;
  }

  /**
   * Lazily warms a subset of sample buffers after audio is unlocked.
   * Safe to call on SSR or while muted (no-op).
   */
  public preload = (keys: readonly SfxKey[] = CORE_PRELOAD_KEYS) => {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined" || typeof fetch === "undefined") return;
    const ctx = this.ctx;
    if (!ctx) return;
    for (const key of keys) {
      if (!this.bufferCache.has(key) && !this.failedKeys.has(key) && !this.loadingPromises.has(key)) {
        void this.loadSample(key, ctx);
      }
    }
  };

  private loadSample(key: SfxKey, ctx: AudioContext): Promise<AudioBuffer | null> {
    if (typeof window === "undefined" || typeof fetch === "undefined") {
      return Promise.resolve(null);
    }
    const cached = this.bufferCache.get(key);
    if (cached) return Promise.resolve(cached);
    if (this.failedKeys.has(key)) return Promise.resolve(null);

    const pending = this.loadingPromises.get(key);
    if (pending) return pending;

    const url = SFX_FILES[key];
    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this.failedKeys.add(key);
          return null;
        }
        const raw = await res.arrayBuffer();
        if (!raw || raw.byteLength === 0) {
          this.failedKeys.add(key);
          return null;
        }
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.bufferCache.set(key, decoded);
        return decoded;
      } catch {
        this.failedKeys.add(key);
        return null;
      } finally {
        this.loadingPromises.delete(key);
      }
    })();

    this.loadingPromises.set(key, promise);
    return promise;
  }

  private canTrigger(cueId: string, cooldownMs: number): boolean {
    if (cooldownMs <= 0) return true;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const prev = this.lastPlayedAt.get(cueId);
    if (prev !== undefined && now - prev < cooldownMs) {
      return false;
    }
    this.lastPlayedAt.set(cueId, now);
    return true;
  }

  /**
   * Plays a cached AudioBuffer with subtle organic pitch jitter (±4-6% default).
   * Returns true if the sample played; returns false (and starts lazy fetch) so
   * the caller immediately fires its procedural Web Audio fallback.
   */
  private playSample(key: SfxKey, options: SamplePlayOptions = {}): boolean {
    const ctx = this.getContext();
    if (!ctx || this.muted) return false;

    const buffer = this.bufferCache.get(key);
    if (!buffer) {
      void this.loadSample(key, ctx);
      return false;
    }

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const baseRate = options.playbackRate ?? 1;
      const jitter = options.jitter ?? 0.05;
      const rateOffset = jitter > 0 ? (Math.random() * 2 - 1) * jitter : 0;
      src.playbackRate.setValueAtTime(Math.max(0.4, Math.min(2.4, baseRate * (1 + rateOffset))), ctx.currentTime);

      const gain = ctx.createGain();
      const volume = options.volume ?? 0.55;
      const startAt = ctx.currentTime + (options.delay ?? 0);
      gain.gain.setValueAtTime(volume, startAt);

      src.connect(gain);
      gain.connect(this.getDestination(ctx));

      this.activeSources.add(src);
      src.onended = () => {
        this.activeSources.delete(src);
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore cleanup errors.
        }
      };

      src.start(startAt);
      return true;
    } catch {
      return false;
    }
  }

  private playCue(
    cueId: string,
    cooldownMs: number,
    sampleKey: SfxKey | null,
    sampleOpts: SamplePlayOptions,
    fallbackSynth: () => void
  ) {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return;
    if (!this.canTrigger(cueId, cooldownMs)) return;

    if (sampleKey && this.playSample(sampleKey, sampleOpts)) {
      return;
    }
    fallbackSynth();
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    volume = 0.08,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + Math.min(0.015, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.getDestination(ctx));
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoise(
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType = "bandpass",
    volume = 0.08,
    delay = 0,
    endFilterFreq?: number,
    q = 1.2
  ) {
    const ctx = this.getContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime + delay;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    if (endFilterFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), now + duration);
    }
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + Math.min(0.02, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getDestination(ctx));
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // =========================================================================
  // CORE & EXISTING TABLETOP CUES (all original signatures preserved)
  // =========================================================================

  public playCountdownTick(step: number) {
    const playbackRate = step === 3 ? 0.92 : step === 2 ? 1.04 : 1.16;
    this.playCue(
      "countdownTick",
      180,
      "countdownTick",
      { volume: 0.55, playbackRate, jitter: 0.01 },
      () => {
        const freq = step === 3 ? 440 : step === 2 ? 523.25 : 587.33;
        this.playTone(freq, 0.14, "triangle", 0.095, 0);
      }
    );
  }

  public playCountdownGo() {
    this.playCue(
      "countdownGo",
      250,
      "countdownGo",
      { volume: 0.62, playbackRate: 1, jitter: 0.01 },
      () => {
        this.playTone(587.33, 0.12, "triangle", 0.095, 0);
        this.playTone(880, 0.3, "sine", 0.1, 0.07);
        this.playTone(1174.66, 0.28, "triangle", 0.06, 0.11);
      }
    );
  }

  public playRoleReveal(isTrickster: boolean) {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return;
    if (!this.canTrigger("roleReveal", 220)) return;
    // Play subtle card/paper rustle sample alongside musical role swell
    this.playSample("cardFlip", { volume: 0.32, playbackRate: isTrickster ? 0.88 : 1.04, jitter: 0.04 });
    this.playNoise(0.2, 1100, "bandpass", 0.045, 0);
    if (isTrickster) {
      this.playTone(220, 0.45, "triangle", 0.08, 0.05);
      this.playTone(261.63, 0.45, "sine", 0.07, 0.12);
      this.playTone(311.13, 0.55, "sine", 0.08, 0.2);
    } else {
      this.playTone(293.66, 0.42, "triangle", 0.08, 0.05);
      this.playTone(440, 0.48, "sine", 0.08, 0.14);
      this.playTone(587.33, 0.58, "sine", 0.09, 0.24);
    }
  }

  public playCardWhoosh() {
    this.playCue("cardWhoosh", 55, "cardWhoosh", { volume: 0.5, jitter: 0.06 }, () => {
      this.playNoise(0.14, 1700, "bandpass", 0.07, 0, 2300);
      this.playTone(380, 0.1, "sine", 0.03, 0, 620);
    });
  }

  public playTilePlace() {
    this.playCue("tilePlace", 65, "woodBuild", { volume: 0.58, jitter: 0.05 }, () => {
      this.playNoise(0.11, 1600, "bandpass", 0.05, 0);
      this.playTone(170, 0.11, "triangle", 0.12, 0.06, 95);
      this.playTone(320, 0.08, "sine", 0.06, 0.07);
    });
  }

  public playCardDiscard() {
    this.playCue("cardDiscard", 60, "cardWhoosh", { volume: 0.42, playbackRate: 0.86, jitter: 0.05 }, () => {
      this.playNoise(0.12, 2200, "highpass", 0.05, 0);
      this.playTone(310, 0.08, "triangle", 0.05, 0.04, 210);
    });
  }

  public playTurnChime() {
    this.playCue("turnChime", 160, "taskComplete", { volume: 0.36, playbackRate: 1.06, jitter: 0.02 }, () => {
      this.playTone(523.25, 0.16, "sine", 0.07, 0);
      this.playTone(659.25, 0.24, "sine", 0.07, 0.1);
    });
  }

  public playEmotePop() {
    this.playCue("emotePop", 70, "itemPickup", { volume: 0.4, playbackRate: 1.18, jitter: 0.06 }, () => {
      this.playTone(440, 0.07, "sine", 0.06, 0);
      this.playTone(620, 0.1, "sine", 0.05, 0.05);
    });
  }

  public playHazard() {
    this.playCue("hazard", 140, "missionSabotage", { volume: 0.52, jitter: 0.04 }, () => {
      this.playNoise(0.14, 900, "bandpass", 0.08, 0.06);
      this.playTone(280, 0.14, "sawtooth", 0.055, 0.04, 150);
      this.playTone(165, 0.22, "sawtooth", 0.055, 0.14, 95);
    });
  }

  public playRepair() {
    this.playCue("repair", 120, "missionSuccess", { volume: 0.48, playbackRate: 1.05, jitter: 0.03 }, () => {
      this.playTone(440, 0.11, "triangle", 0.07, 0.02);
      this.playTone(554.37, 0.13, "triangle", 0.075, 0.09);
      this.playTone(659.25, 0.22, "sine", 0.085, 0.17);
    });
  }

  public playFieldPatch() {
    this.playCue("fieldPatch", 100, "woodBuild", { volume: 0.46, playbackRate: 1.14, jitter: 0.04 }, () => {
      this.playNoise(0.1, 1600, "bandpass", 0.06, 0.02);
      this.playTone(392, 0.12, "triangle", 0.08, 0.08);
      this.playTone(523.25, 0.22, "sine", 0.09, 0.16);
    });
  }

  public playSpyglass() {
    this.playCue("spyglass", 140, "gemClink", { volume: 0.48, playbackRate: 1.08, jitter: 0.03 }, () => {
      this.playTone(659.25, 0.14, "sine", 0.06, 0.02);
      this.playTone(880, 0.16, "sine", 0.065, 0.1);
      this.playTone(1174.66, 0.28, "sine", 0.065, 0.18);
    });
  }

  public playBoulderClear() {
    this.playCue("boulderClear", 160, "trashDrop", { volume: 0.6, playbackRate: 0.85, jitter: 0.05 }, () => {
      this.playNoise(0.28, 420, "lowpass", 0.14, 0.04);
      this.playTone(140, 0.24, "sawtooth", 0.08, 0.04, 45);
      this.playNoise(0.18, 1200, "bandpass", 0.07, 0.12);
    });
  }

  public playDecoyReveal() {
    this.playCue("decoyReveal", 140, "wrongArrest", { volume: 0.46, playbackRate: 0.94, jitter: 0.03 }, () => {
      this.playTone(330, 0.14, "triangle", 0.08, 0);
      this.playTone(260, 0.24, "triangle", 0.08, 0.12, 220);
    });
  }

  public playVictory() {
    this.playCue("victory", 350, "victory", { volume: 0.62, jitter: 0.01 }, () => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => this.playTone(n, 0.32, "triangle", 0.09, i * 0.11));
    });
  }

  public playDefeat() {
    this.playCue("defeat", 350, "defeat", { volume: 0.56, jitter: 0.01 }, () => {
      const notes = [392.0, 349.23, 311.13, 261.63];
      notes.forEach((n, i) => this.playTone(n, 0.3, "triangle", 0.075, i * 0.13));
    });
  }

  /** Contextual co-op ping beacon (warm chime for normal ping, double-bell for urgent!) */
  public playPingBeacon(urgent = false) {
    this.playCue(
      urgent ? "pingBeaconUrgent" : "pingBeacon",
      140,
      urgent ? "orderBell" : "ovenDing",
      { volume: urgent ? 0.52 : 0.4, playbackRate: urgent ? 1.12 : 0.98, jitter: 0.03 },
      () => {
        if (urgent) {
          this.playTone(880, 0.1, "triangle", 0.09, 0, 1046.5);
          this.playTone(987.77, 0.12, "triangle", 0.095, 0.1, 1174.66);
          this.playTone(880, 0.14, "sine", 0.08, 0.21);
        } else {
          this.playTone(659.25, 0.09, "sine", 0.07, 0, 880);
          this.playTone(987.77, 0.16, "triangle", 0.065, 0.06);
        }
      }
    );
  }

  /** Playful expressive chef callout cue (like Overcooked / cozy café bell barks) */
  public playShoutCue(urgent = false) {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return;
    if (!this.canTrigger("shoutCue", 160)) return;
    if (urgent) {
      this.playTone(740, 0.09, "sawtooth", 0.055, 0, 920);
      this.playTone(987.77, 0.12, "triangle", 0.08, 0.08, 784);
    } else {
      this.playTone(523.25, 0.07, "triangle", 0.065, 0, 680);
      this.playTone(784, 0.11, "sine", 0.06, 0.065);
    }
  }

  /** Crisp ticket-pin click when claiming or unclaiming a co-op order */
  public playOrderClaim() {
    this.playCue("orderClaim", 90, "voteCast", { volume: 0.45, playbackRate: 1.15, jitter: 0.04 }, () => {
      this.playTone(587.33, 0.07, "triangle", 0.07, 0, 784);
      this.playTone(880, 0.11, "sine", 0.06, 0.05);
    });
  }

  /** Gentle chime when joining/leaving built-in Café Table Voice */
  public playVoiceJoin() {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return;
    if (!this.canTrigger("voiceJoin", 200)) return;
    this.playTone(440, 0.09, "sine", 0.065, 0);
    this.playTone(554.37, 0.1, "sine", 0.065, 0.07);
    this.playTone(659.25, 0.16, "sine", 0.07, 0.14);
  }

  public playVoiceLeave() {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return;
    if (!this.canTrigger("voiceLeave", 200)) return;
    this.playTone(523.25, 0.09, "sine", 0.06, 0);
    this.playTone(392, 0.15, "sine", 0.055, 0.08);
  }

  // =========================================================================
  // KITCHEN FOLEY (Cook Rush & Chef Pass)
  // =========================================================================

  /** Crisp cutting-board knife chop (throttled for held/rapid chopping) */
  public playKnifeChop(step = 1) {
    const pitchBoost = Math.min(3, Math.max(0, step - 1)) * 0.05;
    this.playCue(
      "knifeChop",
      95,
      "knifeChop",
      { volume: 0.56, playbackRate: 0.96 + pitchBoost, jitter: 0.06 },
      () => {
        const hzBoost = Math.min(3, Math.max(0, step - 1)) * 55;
        this.playNoise(0.055, 2500 + hzBoost * 6, "bandpass", 0.085, 0);
        this.playTone(220 + hzBoost, 0.065, "triangle", 0.11, 0.008, 115);
      }
    );
  }

  /** Backward-compatible alias for Chef Pass chop gesture */
  public playKitchenChop(step = 1) {
    this.playKnifeChop(step);
  }

  /** Soft circular whisk/glaze swish for Chef Pass circular stir gesture */
  public playKitchenWhisk(progress = 0.5) {
    const clamped = Math.max(0, Math.min(1, progress));
    this.playCue(
      "kitchenWhisk",
      140,
      "kitchenWhisk",
      { volume: 0.42, playbackRate: 0.92 + clamped * 0.22, jitter: 0.05 },
      () => {
        const base = 360 + Math.round(clamped * 260);
        this.playNoise(0.08, 1500 + clamped * 900, "bandpass", 0.045, 0);
        this.playTone(base, 0.075, "sine", 0.045, 0, base * 1.18);
      }
    );
  }

  /** Warm skillet sizzle/fry crackle (throttled for continuous cooking loops) */
  public playPanSizzle(progress = 0.5) {
    const clamped = Math.max(0, Math.min(1, progress));
    this.playCue(
      "panSizzle",
      200,
      "panSizzle",
      { volume: 0.44, playbackRate: 0.94 + clamped * 0.14, jitter: 0.06 },
      () => {
        this.playNoise(0.14, 3100 + clamped * 1100, "highpass", 0.06, 0, 4400);
        this.playTone(270 + clamped * 160, 0.06, "triangle", 0.03, 0.015, 330 + clamped * 180);
      }
    );
  }

  /** Backward-compatible alias for Chef Pass sauté/sear gesture */
  public playKitchenSizzle(progress = 0.5) {
    this.playPanSizzle(progress);
  }

  /** Bubbling stew/soup pot boil (throttled) */
  public playPotBubble() {
    this.playCue("potBubble", 260, "potBubble", { volume: 0.46, jitter: 0.06 }, () => {
      this.playTone(250, 0.075, "sine", 0.07, 0, 520);
      this.playTone(340, 0.065, "sine", 0.055, 0.085, 660);
    });
  }

  /** Sink water wash & splash (throttled) */
  public playDishWash() {
    this.playCue("dishWash", 220, "dishWash", { volume: 0.5, jitter: 0.06 }, () => {
      this.playNoise(0.18, 1200, "bandpass", 0.08, 0, 2400, 0.9);
      this.playTone(620, 0.06, "sine", 0.04, 0.05, 980);
    });
  }

  /** Oven or cookware timer ding when food finishes cooking */
  public playOvenDing() {
    this.playCue("ovenDing", 150, "ovenDing", { volume: 0.56, jitter: 0.02 }, () => {
      this.playTone(1567.98, 0.36, "sine", 0.085, 0);
      this.playTone(3135.96, 0.24, "sine", 0.035, 0);
    });
  }

  /** Crisp brass café service bell when serving an order */
  public playOrderBell() {
    this.playCue("orderBell", 130, "orderBell", { volume: 0.6, jitter: 0.02 }, () => {
      this.playTone(1318.51, 0.32, "sine", 0.09, 0);
      this.playTone(2637.02, 0.24, "sine", 0.04, 0);
      this.playTone(1975.53, 0.28, "triangle", 0.045, 0.03);
    });
  }

  /** Fire extinguisher pressurized spray hiss (throttled) */
  public playExtinguisherSpray() {
    this.playCue("extinguisherSpray", 180, "extinguisherSpray", { volume: 0.5, jitter: 0.06 }, () => {
      this.playNoise(0.19, 2600, "bandpass", 0.095, 0, 1800, 0.7);
      this.playNoise(0.15, 4200, "highpass", 0.055, 0.02);
    });
  }

  /** Kitchen fire flare/crackle (throttled) */
  public playFireCrackle() {
    this.playCue("fireCrackle", 260, "fireCrackle", { volume: 0.52, jitter: 0.06 }, () => {
      this.playNoise(0.22, 420, "lowpass", 0.09, 0);
      this.playNoise(0.05, 3600, "highpass", 0.06, 0.04);
      this.playNoise(0.04, 4100, "highpass", 0.05, 0.13);
    });
  }

  /** Relief steam hiss + chime when a kitchen fire is put out */
  public playFireExtinguish() {
    this.playCue(
      "fireExtinguish",
      200,
      "extinguisherSpray",
      { volume: 0.44, playbackRate: 1.18, jitter: 0.04 },
      () => {
        this.playNoise(0.22, 3400, "highpass", 0.065, 0, 1600);
        this.playTone(587.33, 0.14, "sine", 0.065, 0.08);
        this.playTone(880, 0.22, "sine", 0.07, 0.16);
      }
    );
  }

  /** Wrong order, expired ticket, burn, or invalid action buzzer */
  public playWrongBuzz() {
    this.playCue("wrongBuzz", 180, "wrongBuzz", { volume: 0.52, jitter: 0.03 }, () => {
      this.playTone(155, 0.2, "sawtooth", 0.055, 0, 130);
      this.playTone(148, 0.22, "triangle", 0.065, 0.02, 118);
    });
  }

  /** Tactile pickup pop for ingredients, plates, and objects */
  public playItemPickup() {
    this.playCue("itemPickup", 55, "itemPickup", { volume: 0.5, jitter: 0.06 }, () => {
      this.playTone(340, 0.07, "sine", 0.075, 0, 560);
    });
  }

  /** Soft set-down pop when placing an item onto a counter/station */
  public playItemDrop() {
    this.playCue("itemDrop", 55, "itemDrop", { volume: 0.5, jitter: 0.06 }, () => {
      this.playTone(250, 0.075, "triangle", 0.08, 0, 145);
    });
  }

  /** Snappy whoosh when tossing an ingredient across the kitchen */
  public playItemThrow() {
    this.playCue("itemThrow", 85, "itemThrow", { volume: 0.52, jitter: 0.06 }, () => {
      this.playNoise(0.14, 950, "bandpass", 0.08, 0, 2200, 1.1);
      this.playTone(460, 0.09, "sine", 0.045, 0, 220);
    });
  }

  /** Energetic sprint/dash burst whoosh */
  public playDashWhoosh() {
    this.playCue("dashWhoosh", 130, "dashWhoosh", { volume: 0.5, jitter: 0.06 }, () => {
      this.playNoise(0.17, 650, "bandpass", 0.09, 0, 1950, 0.85);
      this.playTone(280, 0.11, "triangle", 0.04, 0, 520);
    });
  }

  /** Hollow trash/compost bin dump thud */
  public playTrashDrop() {
    this.playCue("trashDrop", 110, "trashDrop", { volume: 0.54, jitter: 0.05 }, () => {
      this.playTone(150, 0.13, "triangle", 0.1, 0, 68);
      this.playNoise(0.11, 750, "lowpass", 0.075, 0.02);
    });
  }

  /** Tactile ceramic plate clink when snapping an ingredient onto a serving dish */
  public playPlateSnap() {
    this.playCue("plateSnap", 65, "plateSnap", { volume: 0.52, jitter: 0.05 }, () => {
      this.playTone(784, 0.07, "sine", 0.075, 0, 1046.5);
      this.playTone(1174.66, 0.14, "triangle", 0.07, 0.035);
    });
  }

  // =========================================================================
  // CROWD HUNT FOLEY
  // =========================================================================

  /** Heavy gate unlock clang when Seeker hunting phase opens */
  public playGateOpen() {
    this.playCue("gateOpen", 250, "gateOpen", { volume: 0.6, jitter: 0.03 }, () => {
      this.playNoise(0.14, 1400, "bandpass", 0.08, 0);
      this.playTone(220, 0.22, "triangle", 0.09, 0, 165);
      this.playTone(587.33, 0.26, "sine", 0.06, 0.04);
      this.playTone(331, 0.2, "sawtooth", 0.035, 0.02);
    });
  }

  /** Arrest whistle & capture slam when a hider is caught */
  public playCaptureArrest() {
    this.playCue("captureArrest", 200, "captureArrest", { volume: 0.6, jitter: 0.04 }, () => {
      this.playTone(135, 0.14, "triangle", 0.12, 0, 58);
      this.playTone(2350, 0.11, "sine", 0.055, 0.03, 2680);
      this.playTone(2680, 0.15, "sine", 0.05, 0.14, 2400);
    });
  }

  /** Comic false-arrest scold honk/buzzer when an NPC is mistakenly tagged */
  public playWrongArrest() {
    this.playCue("wrongArrest", 220, "wrongArrest", { volume: 0.56, jitter: 0.04 }, () => {
      this.playTone(233.08, 0.14, "sawtooth", 0.055, 0, 215);
      this.playTone(185.0, 0.24, "sawtooth", 0.06, 0.16, 155);
    });
  }

  /** Sparkly task-complete chime */
  public playTaskComplete() {
    this.playCue("taskComplete", 140, "taskComplete", { volume: 0.56, jitter: 0.02 }, () => {
      this.playTone(523.25, 0.12, "sine", 0.075, 0);
      this.playTone(659.25, 0.14, "sine", 0.08, 0.07);
      this.playTone(783.99, 0.16, "triangle", 0.08, 0.14);
      this.playTone(1046.5, 0.26, "sine", 0.085, 0.21);
    });
  }

  /** Café blend posture: sipping coffee / ceramic cup clink */
  public playBlendSip() {
    this.playCue("blendSip", 240, "blendSip", { volume: 0.46, jitter: 0.05 }, () => {
      this.playTone(1860, 0.08, "sine", 0.045, 0);
      this.playTone(2480, 0.1, "sine", 0.035, 0.03);
      this.playNoise(0.11, 2100, "bandpass", 0.035, 0.06);
    });
  }

  /** Café blend posture: browsing book / page rustle */
  public playBlendBrowse() {
    this.playCue("blendBrowse", 220, "blendBrowse", { volume: 0.48, jitter: 0.05 }, () => {
      this.playNoise(0.14, 2400, "bandpass", 0.055, 0, 3200);
    });
  }

  /** Café blend posture: sitting on wooden chair creak */
  public playBlendSit() {
    this.playCue("blendSit", 240, "blendSit", { volume: 0.48, jitter: 0.05 }, () => {
      this.playTone(195, 0.14, "triangle", 0.07, 0, 145);
      this.playTone(155, 0.1, "sine", 0.05, 0.09, 175);
    });
  }

  /** Café blend posture: friendly wave/greeting chime */
  public playBlendWave() {
    this.playCue("blendWave", 220, "itemPickup", { volume: 0.4, playbackRate: 1.22, jitter: 0.04 }, () => {
      this.playTone(523.25, 0.09, "sine", 0.055, 0, 659.25);
      this.playTone(783.99, 0.13, "sine", 0.055, 0.07);
    });
  }

  // =========================================================================
  // BOARD & DICE (Rent King, Hex Island, Gem Craft, Tile Town, Wonder Draft, Gold Mole)
  // =========================================================================

  /** Wooden dice rattle & tumble roll */
  public playDiceRoll() {
    this.playCue("diceRoll", 160, "diceRoll", { volume: 0.58, jitter: 0.06 }, () => {
      const hits = [0, 0.055, 0.105, 0.165, 0.235];
      hits.forEach((delay, idx) => {
        const pitch = 290 + (idx % 3) * 85 + Math.random() * 40;
        this.playTone(pitch, 0.04, "triangle", 0.08 - idx * 0.008, delay, pitch * 0.65);
        this.playNoise(0.03, 1800 + idx * 150, "bandpass", 0.04, delay);
      });
    });
  }

  /** Metallic coin clink / cash register chime */
  public playCoinClink() {
    this.playCue("coinClink", 70, "coinClink", { volume: 0.54, jitter: 0.05 }, () => {
      this.playTone(2093.0, 0.12, "sine", 0.065, 0);
      this.playTone(2637.02, 0.22, "sine", 0.06, 0.055);
    });
  }

  /** Sparkling crystal gem token clink */
  public playGemClink() {
    this.playCue("gemClink", 70, "gemClink", { volume: 0.54, jitter: 0.05 }, () => {
      this.playTone(2489.02, 0.16, "sine", 0.06, 0);
      this.playTone(3520.0, 0.22, "sine", 0.045, 0.03);
      this.playTone(1760.0, 0.12, "triangle", 0.04, 0);
    });
  }

  /** Solid wooden building / road / wonder / tile placement thud */
  public playWoodBuild() {
    this.playCue("woodBuild", 80, "woodBuild", { volume: 0.58, jitter: 0.05 }, () => {
      this.playTone(185, 0.11, "triangle", 0.12, 0, 92);
      this.playTone(540, 0.05, "sine", 0.055, 0.01, 320);
      this.playNoise(0.05, 950, "lowpass", 0.06, 0);
    });
  }

  /** Auction gavel / alert strike */
  public playGavel() {
    this.playCue("gavel", 180, "gavel", { volume: 0.6, jitter: 0.04 }, () => {
      this.playTone(190, 0.1, "triangle", 0.12, 0, 88);
      this.playTone(185, 0.12, "triangle", 0.12, 0.15, 82);
    });
  }

  /** Crisp light wooden click when rotating a board tile */
  public playTileRotate() {
    this.playCue("tileRotate", 50, "itemPickup", { volume: 0.42, playbackRate: 1.25, jitter: 0.05 }, () => {
      this.playTone(760, 0.04, "triangle", 0.06, 0, 440);
    });
  }

  /** Warm wooden pop when deploying a meeple / worker token */
  public playMeeplePlace() {
    this.playCue("meeplePlace", 65, "itemDrop", { volume: 0.5, playbackRate: 1.12, jitter: 0.05 }, () => {
      this.playTone(320, 0.075, "triangle", 0.09, 0, 210);
      this.playTone(640, 0.045, "sine", 0.04, 0.015);
    });
  }

  /** Harmonic reward chime for scoring, harvests, nobles, age transitions, or gold reveals */
  public playScoreChime() {
    this.playCue("scoreChime", 120, "taskComplete", { volume: 0.52, playbackRate: 1.0, jitter: 0.02 }, () => {
      this.playTone(392.0, 0.12, "triangle", 0.07, 0);
      this.playTone(493.88, 0.14, "triangle", 0.075, 0.07);
      this.playTone(587.33, 0.16, "sine", 0.08, 0.14);
      this.playTone(783.99, 0.28, "sine", 0.085, 0.21);
    });
  }

  // =========================================================================
  // CARDS, SOCIAL DEDUCTION & DRAWING (One Card, Deal Steal, Mask Swap, Spy Vote, Draw Chain)
  // =========================================================================

  /** Crisp card flip / secret peek whoosh */
  public playCardFlip() {
    this.playCue("cardFlip", 55, "cardFlip", { volume: 0.52, jitter: 0.06 }, () => {
      this.playNoise(0.08, 2500, "bandpass", 0.065, 0, 3200);
      this.playTone(420, 0.065, "sine", 0.04, 0.01, 660);
    });
  }

  /** Soft slide when drawing a card from a deck */
  public playCardDraw() {
    this.playCue("cardDraw", 55, "cardWhoosh", { volume: 0.44, playbackRate: 1.12, jitter: 0.05 }, () => {
      this.playNoise(0.09, 1950, "bandpass", 0.055, 0, 2600);
    });
  }

  /** Dramatic card slam & sting for Skip / Reverse / +2 / +4 / Wild / Steal / Challenge */
  public playSpecialCard() {
    this.playCue("specialCard", 110, "specialCard", { volume: 0.6, jitter: 0.04 }, () => {
      this.playTone(165, 0.12, "triangle", 0.12, 0, 75);
      this.playTone(440, 0.12, "triangle", 0.075, 0.03, 659.25);
      this.playTone(880, 0.22, "sine", 0.07, 0.09);
    });
  }

  /** Exciting bright One Card / Uno callout bell sting */
  public playUnoCall() {
    this.playCue("unoCall", 200, "orderBell", { volume: 0.58, playbackRate: 1.14, jitter: 0.02 }, () => {
      this.playTone(783.99, 0.11, "triangle", 0.09, 0);
      this.playTone(1046.5, 0.14, "triangle", 0.095, 0.08);
      this.playTone(1318.51, 0.24, "sine", 0.09, 0.16);
    });
  }

  /** Tactile ballot stamp / vote cast click */
  public playVoteCast() {
    this.playCue("voteCast", 85, "voteCast", { volume: 0.54, jitter: 0.05 }, () => {
      this.playTone(175, 0.09, "triangle", 0.11, 0, 90);
      this.playNoise(0.04, 1600, "bandpass", 0.05, 0.01);
    });
  }

  /** Bright ascending mission pass chime */
  public playMissionSuccess() {
    this.playCue("missionSuccess", 200, "missionSuccess", { volume: 0.58, jitter: 0.02 }, () => {
      this.playTone(587.33, 0.14, "triangle", 0.08, 0);
      this.playTone(739.99, 0.16, "triangle", 0.085, 0.08);
      this.playTone(880.0, 0.18, "sine", 0.09, 0.16);
      this.playTone(1174.66, 0.3, "sine", 0.09, 0.24);
    });
  }

  /** Ominous sabotage alarm / spy sting */
  public playMissionSabotage() {
    this.playCue("missionSabotage", 200, "missionSabotage", { volume: 0.58, jitter: 0.03 }, () => {
      this.playTone(311.13, 0.22, "sawtooth", 0.06, 0, 293.66);
      this.playTone(220.0, 0.32, "sawtooth", 0.065, 0.12, 185.0);
      this.playNoise(0.16, 850, "bandpass", 0.07, 0.06);
    });
  }

  /** Subtle throttled graphite pencil scratch while sketching in Draw Chain */
  public playPencilStroke() {
    this.playCue("pencilStroke", 90, "pencilStroke", { volume: 0.32, jitter: 0.06 }, () => {
      this.playNoise(0.048, 3100, "bandpass", 0.032, 0, 3600, 1.8);
    });
  }

  /** Throttled rubber eraser swish in Draw Chain */
  public playErase() {
    this.playCue("erase", 110, "erase", { volume: 0.38, jitter: 0.06 }, () => {
      this.playNoise(0.075, 1350, "bandpass", 0.045, 0, 1050, 1.1);
    });
  }

  /** Minimal crisp UI click for color/brush/team picker selection */
  public playBrushClick() {
    this.playCue("brushClick", 55, "voteCast", { volume: 0.34, playbackRate: 1.32, jitter: 0.05 }, () => {
      this.playTone(680, 0.035, "sine", 0.05, 0, 920);
    });
  }

  /** Crisp sketchbook / gallery album page turn rustle */
  public playPageTurn() {
    this.playCue("pageTurn", 140, "pageTurn", { volume: 0.52, jitter: 0.05 }, () => {
      this.playNoise(0.16, 1800, "bandpass", 0.065, 0, 2900, 1.0);
      this.playNoise(0.09, 2600, "highpass", 0.035, 0.07);
    });
  }

  // =========================================================================
  // NIGHT TRIAL (Moonlit Social Deduction — OpenGameArt CC0 Foley)
  // =========================================================================

  /** Deep resonant midnight bell toll when Night Falls */
  public playNightBell() {
    this.playCue("nightBell", 350, "nightBell", { volume: 0.56, jitter: 0.02 }, () => {
      this.playTone(146.83, 0.65, "triangle", 0.1, 0, 138.59);
      this.playTone(293.66, 0.55, "sine", 0.06, 0.02, 277.18);
      this.playTone(440.0, 0.38, "sine", 0.03, 0.04);
    });
  }

  /** Warm village morning bell when Dawn breaks over the Square */
  public playDawnBell() {
    this.playCue("dawnBell", 350, "dawnBell", { volume: 0.54, jitter: 0.02 }, () => {
      this.playTone(587.33, 0.28, "sine", 0.075, 0);
      this.playTone(880.0, 0.36, "sine", 0.07, 0.08);
      this.playTone(1174.66, 0.45, "triangle", 0.05, 0.16);
    });
  }

  /** Heavy ominous doom gong for Dawn eliminations or Guilty exile */
  public playDeathToll(delaySec = 0) {
    this.playCue("deathToll", 350, "deathToll", { volume: 0.62, jitter: 0.02, delay: delaySec }, () => {
      this.playTone(110.0, 0.72, "sawtooth", 0.065, delaySec, 82.41);
      this.playTone(164.81, 0.55, "triangle", 0.06, delaySec + 0.03, 130.81);
      this.playNoise(0.25, 420, "lowpass", 0.06, delaySec);
    });
  }

  /** Heavy iron jail chain clank when Warden detains or jails a suspect */
  public playJailLock() {
    this.playCue("jailLock", 160, "jailLock", { volume: 0.56, jitter: 0.05 }, () => {
      this.playNoise(0.09, 2400, "bandpass", 0.08, 0, 1400, 2.2);
      this.playTone(210, 0.12, "square", 0.055, 0.04, 120);
      this.playNoise(0.07, 3200, "highpass", 0.05, 0.09);
    });
  }

  /** Crisp steel blade draw for Syndicate/Lone Wolf Night Strike or Warden Banish */
  public playSwordDraw() {
    this.playCue("swordDraw", 130, "swordDraw", { volume: 0.54, jitter: 0.05 }, () => {
      this.playNoise(0.14, 3400, "bandpass", 0.075, 0, 5600, 3.0);
      this.playTone(980, 0.12, "sine", 0.045, 0.02, 1680);
    });
  }

  /** Shimmering protective chime for Healer / Bodyguard night ward */
  public playNightHeal() {
    this.playCue("nightHeal", 150, "nightHeal", { volume: 0.52, jitter: 0.04 }, () => {
      this.playTone(523.25, 0.18, "sine", 0.06, 0);
      this.playTone(659.25, 0.22, "sine", 0.06, 0.06);
      this.playTone(783.99, 0.28, "triangle", 0.065, 0.12);
    });
  }

  /** Leather Casebook / dossier opening thump */
  public playCasebookOpen() {
    this.playCue("casebookOpen", 100, "casebookOpen", { volume: 0.48, jitter: 0.05 }, () => {
      this.playNoise(0.09, 1400, "bandpass", 0.055, 0, 2100);
      this.playTone(240, 0.07, "triangle", 0.06, 0, 140);
    });
  }

  /** Regal brass horn fanfare when the Mayor reveals 3x vote power */
  public playMayorFanfare() {
    this.playCue("mayorFanfare", 450, "mayorFanfare", { volume: 0.62, jitter: 0.01 }, () => {
      this.playTone(392.0, 0.15, "sawtooth", 0.055, 0);
      this.playTone(523.25, 0.16, "sawtooth", 0.06, 0.13);
      this.playTone(659.25, 0.22, "sawtooth", 0.065, 0.27);
      this.playTone(783.99, 0.45, "triangle", 0.08, 0.42);
    });
  }

  /** Wicked jester cackle when Trickster gets exiled & prepares a Haunt */
  public playTricksterLaugh() {
    this.playCue("tricksterLaugh", 450, "tricksterLaugh", { volume: 0.62, jitter: 0.02 }, () => {
      const notes = [622.25, 554.37, 622.25, 466.16, 415.3];
      notes.forEach((freq, i) => {
        this.playTone(freq, 0.11, "triangle", 0.075, i * 0.1, freq * 0.92);
      });
    });
  }

  /** Eerie hushed ghost breath for Ghost Lounge chat & Ghost Bets */
  public playGhostWhisper(volume = 0.44) {
    this.playCue("ghostWhisper", 240, "ghostWhisper", { volume, jitter: 0.04 }, () => {
      this.playNoise(0.28, 950, "bandpass", 0.04, 0, 520, 2.2);
      this.playTone(392, 0.26, "sine", 0.03, 0.03, 311.13);
    });
  }

  /** Dramatic courtroom double-tap gavel when a suspect takes the Trial Stand */
  public playTrialGavel() {
    this.playCue("trialGavel", 350, null, {}, () => {
      const hit1 = this.playSample("gavel", { volume: 0.64, playbackRate: 0.96, jitter: 0.02, delay: 0 });
      const hit2 = this.playSample("gavel", { volume: 0.68, playbackRate: 0.92, jitter: 0.02, delay: 0.17 });
      if (!hit1 || !hit2) {
        this.playTone(185, 0.11, "triangle", 0.13, 0, 84);
        this.playTone(175, 0.14, "triangle", 0.14, 0.17, 78);
      }
    });
  }

  /** Subtle channel-aware incoming chat cue for Night Trial's 4 isolated chats */
  public playNightTrialChatPing(channel: "square" | "syndicate" | "jail" | "ghost") {
    if (channel === "ghost") {
      this.playGhostWhisper(0.28);
      return;
    }
    if (channel === "syndicate" || channel === "jail") {
      this.playCue("ntChatSecret", 260, "cardFlip", { volume: 0.26, playbackRate: 0.86, jitter: 0.05 }, () => {
        this.playTone(320, 0.06, "sine", 0.03, 0, 260);
      });
      return;
    }
    this.playCue("ntChatSquare", 220, "itemPickup", { volume: 0.24, playbackRate: 1.06, jitter: 0.06 }, () => {
      this.playTone(540, 0.045, "sine", 0.03, 0, 680);
    });
  }
}

export const soundEngine = new CozySoundEngine();
