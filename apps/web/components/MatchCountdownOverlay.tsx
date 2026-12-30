"use client";

import React, { useEffect, useRef, useState } from "react";
import { soundEngine } from "@/lib/sound";
import "../app/countdown.css";

export type MatchCountdownTone = "kitchen" | "hunt" | "neutral";

export interface MatchRoundIntroCue {
  /** Unique key per round/session so each round transition replays the intro banner once */
  key: string | number;
  /** Optional top pill label (e.g. "Round 2 of 3 · Sunlit Library") */
  badge?: string;
  /** Main headline (e.g. "Hide & Blend In!" or "You're the Seeker") */
  title: string;
  /** Concise actionable subtitle */
  subtitle: string;
  /** How long the intro card stays on screen before fading out (default 2300ms) */
  durationMs?: number;
}

export interface MatchCountdownOverlayProps {
  /** True while in the pre-start countdown phase (e.g. PREVIEW or HEAD_START) */
  isCountingDown: boolean;
  /** Remaining ms in the pre-start countdown phase */
  remainingMs: number;
  /** True while in live gameplay immediately following the countdown (e.g. SHIFT or HUNTING) */
  isActivePlay: boolean;
  /** Stable key identifying the current round/match so rematches and new rounds reset cleanly */
  sessionKey?: string | number;
  /** High-contrast pill shown above 3-2-1 (e.g. "Cook Rush" or "Round 1 · Seeker") */
  badge?: string;
  /** Short cue shown below 3-2-1 (e.g. "Get ready!", "Gate opens in...", "Find a spot!") */
  subtitle?: string;
  /** Word flashed when live play starts (e.g. "COOK!", "HUNT!") */
  goLabel: string;
  /** Optional subtitle shown below the GO! burst */
  goSubtitle?: string;
  /** Color theme matching the play stage */
  tone?: MatchCountdownTone;
  /** Number of seconds before start to show the center 3-2-1 countdown (default 3) */
  countdownSeconds?: number;
  /** Duration of the GO! flash in milliseconds (default 850) */
  goDurationMs?: number;
  /** Whether this overlay should fire soundEngine.playCountdownGo() on GO (default true) */
  playGoSound?: boolean;
  /** Optional brief round-start intro banner shown before the final 3-2-1 window */
  roundIntro?: MatchRoundIntroCue | null;
}

export function MatchCountdownOverlay({
  isCountingDown,
  remainingMs,
  isActivePlay,
  sessionKey,
  badge,
  subtitle,
  goLabel,
  goSubtitle,
  tone = "neutral",
  countdownSeconds = 3,
  goDurationMs = 850,
  playGoSound = true,
  roundIntro = null,
}: MatchCountdownOverlayProps) {
  const [goBurstSeq, setGoBurstSeq] = useState(0);
  const [showingGo, setShowingGo] = useState(false);
  const [visibleIntroKey, setVisibleIntroKey] = useState<string | number | null>(null);

  const lastTickedStepRef = useRef<number | null>(null);
  const lastSessionKeyRef = useRef<string | number | undefined>(sessionKey);
  const wasCountingDownRef = useRef<boolean>(false);
  const goTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownIntroKeyRef = useRef<string | number | null>(null);

  // Compute integer countdown step (e.g. 3 -> 2 -> 1) only within the final countdownSeconds window
  const windowMs = countdownSeconds * 1000;
  const countdownStep =
    isCountingDown && remainingMs > 0 && remainingMs <= windowMs
      ? Math.min(countdownSeconds, Math.ceil(remainingMs / 1000))
      : null;

  // Clean up timers on unmount only
  useEffect(() => {
    return () => {
      if (goTimerRef.current) {
        clearTimeout(goTimerRef.current);
        goTimerRef.current = null;
      }
      if (introTimerRef.current) {
        clearTimeout(introTimerRef.current);
        introTimerRef.current = null;
      }
    };
  }, []);

  // Reset tick tracking on new session / rematch
  useEffect(() => {
    if (lastSessionKeyRef.current !== sessionKey) {
      lastSessionKeyRef.current = sessionKey;
      lastTickedStepRef.current = null;
    }
  }, [sessionKey]);

  // Fire soundEngine.playCountdownTick(step) ONCE per integer step (never repeats on 80ms ticks)
  useEffect(() => {
    if (!isCountingDown) {
      lastTickedStepRef.current = null;
      return;
    }
    if (countdownStep === null) {
      // Outside the final 3s window (e.g. fresh rematch or new round HEAD_START at 7s)
      if (remainingMs > windowMs + 250) {
        lastTickedStepRef.current = null;
      }
      return;
    }
    if (lastTickedStepRef.current === null || countdownStep < lastTickedStepRef.current) {
      lastTickedStepRef.current = countdownStep;
      soundEngine.playCountdownTick(countdownStep);
    }
  }, [isCountingDown, countdownStep, remainingMs, windowMs]);

  // Detect countdown -> active play transition to flash GO! (~850ms) and fire playCountdownGo() ONCE
  useEffect(() => {
    if (isCountingDown) {
      wasCountingDownRef.current = true;
      if (goTimerRef.current) {
        clearTimeout(goTimerRef.current);
        goTimerRef.current = null;
      }
      setShowingGo(false);
      return;
    }

    if (isActivePlay && wasCountingDownRef.current) {
      wasCountingDownRef.current = false;
      if (playGoSound) {
        soundEngine.playCountdownGo();
      }
      setGoBurstSeq((n) => n + 1);
      setShowingGo(true);
      if (goTimerRef.current) clearTimeout(goTimerRef.current);
      goTimerRef.current = setTimeout(() => {
        goTimerRef.current = null;
        setShowingGo(false);
      }, goDurationMs);
      return;
    }

    // Left active play (e.g. ROUND_END or FINISHED) — clear any active GO banner immediately
    if (!isActivePlay) {
      wasCountingDownRef.current = false;
      if (goTimerRef.current) {
        clearTimeout(goTimerRef.current);
        goTimerRef.current = null;
      }
      setShowingGo(false);
    }
  }, [isCountingDown, isActivePlay, sessionKey, goDurationMs, playGoSound]);

  // Optional round-start intro cue (auto-hides cleanly before 3-2-1 countdown starts)
  const introKey = roundIntro?.key ?? null;
  const introDurationMs = roundIntro?.durationMs ?? 2300;
  useEffect(() => {
    if (introKey === null) {
      shownIntroKeyRef.current = null;
      if (introTimerRef.current) {
        clearTimeout(introTimerRef.current);
        introTimerRef.current = null;
      }
      setVisibleIntroKey(null);
      return;
    }
    if (shownIntroKeyRef.current === introKey) return;
    shownIntroKeyRef.current = introKey;
    setVisibleIntroKey(introKey);
    if (introTimerRef.current) clearTimeout(introTimerRef.current);
    introTimerRef.current = setTimeout(() => {
      introTimerRef.current = null;
      setVisibleIntroKey((curr) => (curr === introKey ? null : curr));
    }, introDurationMs);
  }, [introKey, introDurationMs]);

  // Priority 1: Active 3-2-1 countdown
  if (countdownStep !== null) {
    return (
      <div
        className="tf-countdown"
        data-tone={tone}
        data-step={String(countdownStep)}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <div key={`step-${sessionKey ?? "s"}-${countdownStep}`} className="tf-countdown__stage">
          <span className="tf-countdown__backdrop" aria-hidden="true" />
          <span className="tf-countdown__ring" aria-hidden="true" />
          {badge && <span className="tf-countdown__badge">{badge}</span>}
          <span className="tf-countdown__value">{countdownStep}</span>
          {subtitle && <span className="tf-countdown__subtitle">{subtitle}</span>}
        </div>
      </div>
    );
  }

  // Priority 2: GO! burst (COOK! / HUNT!)
  if (showingGo) {
    return (
      <div
        className="tf-countdown"
        data-tone={tone}
        data-step="go"
        role="status"
        aria-live="assertive"
        aria-atomic="true"
        style={{ "--tf-go-ms": `${goDurationMs}ms` } as React.CSSProperties}
      >
        <div key={`go-${goBurstSeq}`} className="tf-countdown__stage">
          <span className="tf-countdown__backdrop" aria-hidden="true" />
          <span className="tf-countdown__ring" aria-hidden="true" />
          {badge && <span className="tf-countdown__badge">{badge}</span>}
          <span className="tf-countdown__value">{goLabel}</span>
          {goSubtitle && <span className="tf-countdown__subtitle">{goSubtitle}</span>}
        </div>
      </div>
    );
  }

  // Priority 3: Brief round-start intro cue during early countdown phase (before final 3s)
  if (roundIntro && visibleIntroKey === roundIntro.key && isCountingDown) {
    return (
      <div
        className="tf-countdown tf-countdown--intro"
        data-tone={tone}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={{ "--tf-intro-ms": `${introDurationMs}ms` } as React.CSSProperties}
      >
        <div key={`intro-${roundIntro.key}`} className="tf-countdown__intro-card">
          {roundIntro.badge && <span className="tf-countdown__badge">{roundIntro.badge}</span>}
          <div className="tf-countdown__intro-title">{roundIntro.title}</div>
          <div className="tf-countdown__intro-sub">{roundIntro.subtitle}</div>
        </div>
      </div>
    );
  }

  return null;
}
