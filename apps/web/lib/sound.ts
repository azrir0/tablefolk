/**
 * Procedural cozy Web Audio foley synthesizer — zero external audio file dependencies.
 * Combines warm oscillators with filtered noise bursts for tactile tabletop sounds:
 * card whooshes, wooden tile thuds, boulder shatters, countdown ticks, role swells & chimes.
 */
const SFX_MUTED_STORAGE_KEY = "tablefolk_sfx_muted";

class CozySoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private hydrated = false;
  private listeners = new Set<() => void>();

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
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SFX_MUTED_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors.
      }
    }
    this.emit();
  };

  private getContext(): AudioContext | null {
    this.ensureHydrated();
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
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
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoise(
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType = "bandpass",
    volume = 0.08,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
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
    filter.Q.setValueAtTime(1.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playCountdownTick(step: number) {
    const freq = step === 3 ? 440 : step === 2 ? 523.25 : 587.33;
    this.playTone(freq, 0.14, "triangle", 0.09, 0);
  }

  public playCountdownGo() {
    this.playTone(587.33, 0.12, "triangle", 0.09, 0);
    this.playTone(880, 0.28, "sine", 0.09, 0.08);
  }

  public playRoleReveal(isTrickster: boolean) {
    this.playNoise(0.22, 1100, "bandpass", 0.06, 0);
    if (isTrickster) {
      // Mysterious minor swell for Trickster
      this.playTone(220, 0.45, "triangle", 0.08, 0.05);
      this.playTone(261.63, 0.45, "sine", 0.07, 0.12);
      this.playTone(311.13, 0.55, "sine", 0.08, 0.2);
    } else {
      // Warm heroic sunlit fifth for Trailblazer
      this.playTone(293.66, 0.42, "triangle", 0.08, 0.05);
      this.playTone(440, 0.48, "sine", 0.08, 0.14);
      this.playTone(587.33, 0.58, "sine", 0.09, 0.24);
    }
  }

  public playCardWhoosh() {
    this.playNoise(0.14, 1700, "bandpass", 0.07, 0);
    this.playTone(380, 0.1, "sine", 0.03, 0, 620);
  }

  public playTilePlace() {
    // Card flight whoosh + crisp wooden tabletop thud on landing!
    this.playCardWhoosh();
    this.playTone(170, 0.11, "triangle", 0.12, 0.18, 95);
    this.playTone(320, 0.08, "sine", 0.06, 0.19);
  }

  public playCardDiscard() {
    this.playNoise(0.12, 2200, "highpass", 0.05, 0);
    this.playTone(310, 0.08, "triangle", 0.05, 0.04, 210);
  }

  public playTurnChime() {
    this.playTone(523.25, 0.16, "sine", 0.07, 0);
    this.playTone(659.25, 0.24, "sine", 0.07, 0.1);
  }

  public playEmotePop() {
    this.playTone(440, 0.07, "sine", 0.06, 0);
    this.playTone(620, 0.1, "sine", 0.05, 0.05);
  }

  public playHazard() {
    this.playCardWhoosh();
    this.playTone(280, 0.14, "sawtooth", 0.055, 0.16, 150);
    this.playTone(165, 0.22, "sawtooth", 0.055, 0.26, 95);
    this.playNoise(0.14, 900, "bandpass", 0.08, 0.22);
  }

  public playRepair() {
    this.playCardWhoosh();
    this.playTone(440, 0.11, "triangle", 0.07, 0.16);
    this.playTone(554.37, 0.13, "triangle", 0.075, 0.23);
    this.playTone(659.25, 0.22, "sine", 0.085, 0.31);
  }

  public playFieldPatch() {
    this.playCardWhoosh();
    this.playNoise(0.1, 1600, "bandpass", 0.06, 0.08);
    this.playTone(392, 0.12, "triangle", 0.08, 0.18);
    this.playTone(523.25, 0.22, "sine", 0.09, 0.27);
  }

  public playSpyglass() {
    this.playCardWhoosh();
    this.playTone(659.25, 0.14, "sine", 0.06, 0.14);
    this.playTone(880, 0.16, "sine", 0.065, 0.22);
    this.playTone(1174.66, 0.28, "sine", 0.065, 0.31);
  }

  public playBoulderClear() {
    this.playCardWhoosh();
    this.playNoise(0.28, 420, "lowpass", 0.14, 0.18);
    this.playTone(140, 0.24, "sawtooth", 0.08, 0.18, 45);
    this.playNoise(0.18, 1200, "bandpass", 0.07, 0.24);
  }

  public playDecoyReveal() {
    this.playTone(330, 0.14, "triangle", 0.08, 0);
    this.playTone(260, 0.24, "triangle", 0.08, 0.12, 220);
  }

  public playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.playTone(n, 0.32, "triangle", 0.09, i * 0.11));
  }

  /** Contextual co-op ping beacon (warm chime for normal ping, double-bell for urgent!) */
  public playPingBeacon(urgent = false) {
    if (urgent) {
      this.playTone(880, 0.1, "triangle", 0.09, 0, 1046.5);
      this.playTone(987.77, 0.12, "triangle", 0.095, 0.1, 1174.66);
      this.playTone(880, 0.14, "sine", 0.08, 0.21);
    } else {
      this.playTone(659.25, 0.09, "sine", 0.07, 0, 880);
      this.playTone(987.77, 0.16, "triangle", 0.065, 0.06);
    }
  }

  /** Playful expressive chef callout cue (like Overcooked / cozy café bell barks) */
  public playShoutCue(urgent = false) {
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
    this.playTone(587.33, 0.07, "triangle", 0.07, 0, 784);
    this.playTone(880, 0.11, "sine", 0.06, 0.05);
  }

  /** Gentle chime when joining/leaving built-in Café Table Voice */
  public playVoiceJoin() {
    this.playTone(440, 0.09, "sine", 0.065, 0);
    this.playTone(554.37, 0.1, "sine", 0.065, 0.07);
    this.playTone(659.25, 0.16, "sine", 0.07, 0.14);
  }

  public playVoiceLeave() {
    this.playTone(523.25, 0.09, "sine", 0.06, 0);
    this.playTone(392, 0.15, "sine", 0.055, 0.08);
  }

  /** Crisp cutting-board knife slash for Chef Pass dice/chop/slice/mince gesture */
  public playKitchenChop(step = 1) {
    const pitchBoost = Math.min(3, Math.max(0, step - 1)) * 55;
    this.playNoise(0.055, 2400 + pitchBoost * 6, "bandpass", 0.08, 0);
    this.playTone(210 + pitchBoost, 0.065, "triangle", 0.1, 0.008, 120);
  }

  /** Soft circular whisk/glaze swish for Chef Pass circular stir gesture */
  public playKitchenWhisk(progress = 0.5) {
    const base = 360 + Math.round(progress * 260);
    this.playNoise(0.08, 1500 + progress * 900, "bandpass", 0.045, 0);
    this.playTone(base, 0.075, "sine", 0.045, 0, base * 1.18);
  }

  /** Warm skillet sizzle crackle for Chef Pass sauté/sear/toast/melt gesture */
  public playKitchenSizzle(progress = 0.5) {
    this.playNoise(0.11, 2900 + progress * 1200, "highpass", 0.055, 0);
    this.playTone(280 + progress * 180, 0.07, "triangle", 0.035, 0.01, 340 + progress * 200);
  }

  /** Tactile ceramic plate clink when snapping an ingredient onto your serving dish */
  public playPlateSnap() {
    this.playTone(784, 0.07, "sine", 0.075, 0, 1046.5);
    this.playTone(1174.66, 0.14, "triangle", 0.07, 0.035);
  }
}

export const soundEngine = new CozySoundEngine();
