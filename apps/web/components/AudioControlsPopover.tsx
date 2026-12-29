"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Headphones, Music, Play, Volume2, VolumeX, X } from "lucide-react";
import { bgmEngine, type BgmSnapshot } from "@/lib/bgm";
import { soundEngine } from "@/lib/sound";
import { FpsSettingsSection } from "./FpsControls";

export interface AudioControlsPopoverProps {
  compact?: boolean;
  className?: string;
}

const SERVER_BGM_SNAPSHOT: BgmSnapshot = {
  trackKey: null,
  trackUrl: null,
  trackLabel: "Sunlit Oak Café",
  muted: false,
  volume: 0.38,
  effectiveVolume: 0.38,
  voiceDucking: false,
  isPlaying: false,
  autoplayBlocked: false,
};

function EqualizerBars({ active, className = "h-4 w-4" }: { active: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 18 18"
      aria-hidden="true"
      className={className}
      fill="currentColor"
    >
      <rect
        x="2"
        y="4"
        width="3.2"
        height="11"
        rx="1.5"
        style={{
          transformOrigin: "3.6px 15px",
          transform: active ? undefined : "scaleY(0.32)",
          animation: active ? "tfEqBar1 0.92s ease-in-out infinite alternate" : "none",
        }}
      />
      <rect
        x="7.4"
        y="2.5"
        width="3.2"
        height="12.5"
        rx="1.5"
        style={{
          transformOrigin: "9px 15px",
          transform: active ? undefined : "scaleY(0.55)",
          animation: active ? "tfEqBar2 0.72s ease-in-out infinite alternate" : "none",
        }}
      />
      <rect
        x="12.8"
        y="5"
        width="3.2"
        height="10"
        rx="1.5"
        style={{
          transformOrigin: "14.4px 15px",
          transform: active ? undefined : "scaleY(0.4)",
          animation: active ? "tfEqBar3 1.05s ease-in-out infinite alternate" : "none",
        }}
      />
    </svg>
  );
}

export function AudioControlsPopover({ compact = false, className = "" }: AudioControlsPopoverProps) {
  const bgm = useSyncExternalStore(
    bgmEngine.subscribe,
    bgmEngine.getSnapshot,
    () => SERVER_BGM_SNAPSHOT
  );
  const sfxMuted = useSyncExternalStore(
    soundEngine.subscribe,
    soundEngine.isMuted,
    () => false
  );

  const [open, setOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const musicPlaying = bgm.isPlaying && !bgm.muted && bgm.volume > 0.001;
  const allMuted = bgm.muted && sfxMuted;
  const volumePercent = Math.round((bgm.muted ? 0 : bgm.volume) * 100);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const width = Math.min(286, Math.max(230, vw - margin * 2));
    const estimatedHeight = popoverRef.current?.offsetHeight || 380;

    // Right-align with trigger button when possible, then clamp within viewport.
    let left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > vw - margin) left = Math.max(margin, vw - width - margin);

    // Prefer opening below trigger; flip above if bottom overflows and space above is larger.
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top = rect.bottom + 8;
    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - estimatedHeight - 8);
    } else if (top + estimatedHeight > vh - margin) {
      top = Math.max(margin, vh - estimatedHeight - margin);
    }

    setPanelPos({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, bgm.autoplayBlocked, bgm.voiceDucking]);

  useEffect(() => {
    if (!open) return;
    const onResizeOrScroll = () => updatePosition();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, updatePosition]);

  const handleTriggerClick = () => {
    if (!bgm.muted && bgm.autoplayBlocked) {
      bgmEngine.unlock();
    }
    setOpen((prev) => !prev);
  };

  const handleToggleMusic = () => {
    const nextMuted = !bgm.muted;
    bgmEngine.setMuted(nextMuted);
    if (!nextMuted) {
      if (bgm.volume <= 0.01) {
        bgmEngine.setVolume(0.38);
      }
      bgmEngine.unlock();
    }
  };

  const handleVolumeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = Number(event.target.value);
    const normalized = Math.max(0, Math.min(1, raw / 100));
    if (normalized > 0 && bgm.muted) {
      bgmEngine.setMuted(false);
    }
    bgmEngine.setVolume(normalized);
    if (normalized > 0) {
      bgmEngine.unlock();
    }
  };

  const handleToggleSfx = () => {
    const nextMuted = !sfxMuted;
    soundEngine.setMuted(nextMuted);
    if (!nextMuted) {
      soundEngine.playEmotePop();
    }
  };

  const statusText = bgm.muted
    ? "Music muted"
    : bgm.voiceDucking && musicPlaying
      ? "Softened for voice (32%)"
      : bgm.autoplayBlocked
        ? "Ready — tap Play to start"
        : musicPlaying
          ? "Playing smoothly"
          : bgm.trackKey
            ? "Paused"
            : "Café silence";

  return (
    <div className={`pointer-events-auto relative inline-flex items-center ${className}`}>
      <style>{`
        @keyframes tfEqBar1 {
          0% { transform: scaleY(0.28); }
          50% { transform: scaleY(0.95); }
          100% { transform: scaleY(0.45); }
        }
        @keyframes tfEqBar2 {
          0% { transform: scaleY(0.92); }
          50% { transform: scaleY(0.34); }
          100% { transform: scaleY(0.86); }
        }
        @keyframes tfEqBar3 {
          0% { transform: scaleY(0.42); }
          50% { transform: scaleY(1); }
          100% { transform: scaleY(0.3); }
        }
      `}</style>

      <button
        ref={triggerRef}
        type="button"
        data-testid="audio-controls-trigger"
        aria-label={
          allMuted
            ? "Audio controls (muted)"
            : musicPlaying
              ? `Audio controls — now playing ${bgm.trackLabel}`
              : "Audio controls"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        title={musicPlaying ? `Now playing: ${bgm.trackLabel}` : "Music & Sound controls"}
        onClick={handleTriggerClick}
        className={
          compact
            ? `inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition ${
                open
                  ? "border-sage-500 bg-sage-100 text-sage-700"
                  : allMuted
                    ? "border-oat-300 bg-oat-100/95 text-espresso-muted hover:bg-oat-200"
                    : musicPlaying
                      ? "border-sage-300 bg-oat-50/95 text-sage-700 hover:bg-sage-100/80"
                      : "border-oat-300 bg-oat-50/95 text-espresso hover:bg-oat-200/80"
              }`
            : `inline-flex items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-bold transition ${
                open
                  ? "bg-sage-100 text-sage-700"
                  : allMuted
                    ? "text-espresso-muted hover:bg-oat-200/80"
                    : musicPlaying
                      ? "text-sage-700 hover:bg-sage-100/70"
                      : "text-espresso hover:bg-oat-200/80"
              }`
        }
        style={{ minHeight: compact ? 36 : 42 }}
      >
        {allMuted ? (
          <VolumeX className="h-4 w-4 shrink-0" />
        ) : musicPlaying ? (
          <EqualizerBars active className="h-4 w-4 shrink-0 text-sage-700" />
        ) : bgm.muted ? (
          <Volume2 className="h-4 w-4 shrink-0 text-espresso-soft" />
        ) : (
          <Music className="h-4 w-4 shrink-0 text-sage-700" />
        )}
        {!compact && <span className="truncate">Audio</span>}
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Audio controls"
          data-testid="audio-controls-popover"
          onKeyDown={(event) => event.stopPropagation()}
          className="pointer-events-auto fixed z-[60] max-h-[calc(100dvh-20px)] overflow-y-auto rounded-2xl border border-oat-300 bg-oat-50/98 p-3.5 text-espresso shadow-cozy backdrop-blur-md"
          style={{
            top: panelPos?.top ?? 64,
            left: panelPos?.left ?? 12,
            width: panelPos?.width ?? 276,
          }}
        >
          {/* Now Playing Header */}
          <div className="flex items-center gap-2.5 rounded-xl border border-oat-200 bg-oat-100/90 px-3 py-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                musicPlaying
                  ? "bg-sage-700 text-amberwarm-100"
                  : "bg-oat-200 text-espresso-muted"
              }`}
            >
              {musicPlaying ? (
                <EqualizerBars active className="h-4 w-4" />
              ) : (
                <Music className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
                Now Playing
              </div>
              <div
                data-testid="bgm-track-label"
                className="truncate font-display text-sm font-bold text-espresso"
              >
                {bgm.trackLabel || "Sunlit Oak Café"}
              </div>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-espresso-soft">
                {bgm.voiceDucking && musicPlaying && (
                  <Headphones className="h-3 w-3 shrink-0 text-amberwarm-600" />
                )}
                <span className="truncate">{statusText}</span>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss audio popover"
              onClick={() => setOpen(false)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-oat-200/80 text-espresso-soft transition hover:bg-oat-300/70"
              style={{ minHeight: 28, minWidth: 28, width: 28, padding: 0 }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Autoplay Unlock Callout (only if browser blocked autoplay) */}
          {bgm.autoplayBlocked && !bgm.muted && bgm.trackKey && (
            <button
              type="button"
              onClick={() => bgmEngine.unlock()}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amberwarm-400/90 px-3 py-2 text-xs font-extrabold text-espresso transition hover:bg-amberwarm-400"
              style={{ minHeight: 36, width: "100%" }}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Tap to start café music
            </button>
          )}

          {/* Music Section */}
          <div className="mt-3 space-y-2 rounded-xl border border-oat-200/90 bg-white/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music className="h-4 w-4 shrink-0 text-sage-700" />
                <span className="text-xs font-extrabold text-espresso">Music</span>
                <span className="rounded-md bg-oat-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-espresso-soft">
                  {volumePercent}%
                </span>
              </div>
              <button
                type="button"
                data-testid="bgm-mute-toggle"
                aria-pressed={!bgm.muted}
                onClick={handleToggleMusic}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                  bgm.muted
                    ? "bg-oat-200 text-espresso-muted hover:bg-oat-300/80"
                    : "bg-sage-700 text-white hover:bg-sage-500"
                }`}
                style={{ minHeight: 30, minWidth: 56, width: "auto" }}
              >
                {bgm.muted ? "Off" : "On"}
              </button>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <VolumeX className="h-3.5 w-3.5 shrink-0 text-espresso-muted" />
              <input
                type="range"
                data-testid="bgm-volume-slider"
                aria-label="Music volume"
                min={0}
                max={100}
                step={1}
                value={volumePercent}
                onChange={handleVolumeChange}
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-oat-200 accent-sage-700"
                style={{
                  background: `linear-gradient(to right, #215440 0%, #215440 ${volumePercent}%, #E4D1B5 ${volumePercent}%, #E4D1B5 100%)`,
                }}
              />
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-sage-700" />
            </div>
          </div>

          {/* SFX Section */}
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-oat-200/90 bg-white/80 px-3 py-2.5">
            <div className="flex items-center gap-2">
              {sfxMuted ? (
                <VolumeX className="h-4 w-4 shrink-0 text-espresso-muted" />
              ) : (
                <Volume2 className="h-4 w-4 shrink-0 text-sage-700" />
              )}
              <div>
                <div className="text-xs font-extrabold text-espresso">Sound Effects</div>
                <div className="text-[10px] font-semibold text-espresso-muted">
                  Cards, tiles &amp; chimes
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid="sfx-mute-toggle"
              aria-pressed={!sfxMuted}
              onClick={handleToggleSfx}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                sfxMuted
                  ? "bg-oat-200 text-espresso-muted hover:bg-oat-300/80"
                  : "bg-sage-700 text-white hover:bg-sage-500"
              }`}
              style={{ minHeight: 30, minWidth: 56 }}
            >
              {sfxMuted ? "Off" : "On"}
            </button>
          </div>

          {/* Display Frame Rate (30 / 60 / 90 / 120 FPS) */}
          <FpsSettingsSection className="mt-2.5" />
        </div>
      )}
    </div>
  );
}
