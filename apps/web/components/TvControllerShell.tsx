"use client";

import React, { useState } from "react";
import { BookOpen, Eye, EyeOff, Maximize2, MonitorPlay, Tv } from "lucide-react";
import { FullscreenToggleButton } from "./FullscreenControls";

export interface TvOverlayModeProps {
  /**
   * When true, this phone is acting as a dedicated Jackbox/AirConsole controller
   * while the shared board/arena is displayed on a Living Room TV.
   */
  controllerMode?: boolean;
  /**
   * When true, this overlay is rendering inside `/tv` on a 10-foot Living Room TV.
   * Hides spectator clutter (chat inputs, mobile touch decks, tutorial buttons) and maximizes stage area.
   */
  tvMode?: boolean;
  /** Optional 1-tap toggle letting a controller phone peek at / return from the full board view. */
  onToggleControllerMode?: () => void;
}

export type ControllerAccent = "sage" | "amber" | "crimson" | "ocean" | "plum" | "espresso";

export type ControllerStatusTone = "active" | "waiting" | "urgent" | "success";

export interface TvControllerShellProps {
  gameTitle: string;
  accent?: ControllerAccent;
  statusText?: string;
  statusTone?: ControllerStatusTone;
  timerText?: string;
  headerMeta?: React.ReactNode;
  onToggleFullView?: () => void;
  onOpenTutorial?: () => void;
  leaveNode?: React.ReactNode;
  footer?: React.ReactNode;
  /** Set true for full-viewport touch gamepads / drawing canvases that should never vertically scroll. */
  noScroll?: boolean;
  children: React.ReactNode;
}

const ACCENT_BAR: Record<ControllerAccent, string> = {
  sage: "from-[#1d4533] to-[#163426] border-sage-400/25",
  amber: "from-[#523415] to-[#3a230e] border-amberwarm-400/30",
  crimson: "from-[#5b1d1b] to-[#3d1211] border-terracotta-400/30",
  ocean: "from-[#183856] to-[#10273e] border-sky-400/30",
  plum: "from-[#3c1f4a] to-[#271333] border-purple-300/30",
  espresso: "from-[#2d1f18] to-[#1d140f] border-amberwarm-400/25",
};

const STATUS_STYLE: Record<ControllerStatusTone, string> = {
  active: "bg-sage-500 text-white border-sage-300/40",
  waiting: "bg-white/10 text-oat-200 border-white/15",
  urgent: "bg-terracotta-500 text-white border-terracotta-300/50 animate-pulse",
  success: "bg-amberwarm-400 text-espresso border-amberwarm-200/70",
};

/**
 * Unified Jackbox / AirConsole Phone Controller Chrome.
 * Keeps the header compact (46px), eliminates shared-board clutter,
 * and gives every controller game tactile, thumb-first full-screen space.
 */
export function TvControllerShell({
  gameTitle,
  accent = "espresso",
  statusText,
  statusTone = "waiting",
  timerText,
  headerMeta,
  onToggleFullView,
  onOpenTutorial,
  leaveNode,
  footer,
  noScroll = false,
  children,
}: TvControllerShellProps) {
  return (
    <div className="tv-controller-shell fixed inset-0 z-40 flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#1a130f] text-oat-50 select-none">
      {/* Compact 46px Controller Top Bar */}
      <header
        className={`flex shrink-0 items-center justify-between gap-2 border-b bg-gradient-to-r px-2.5 py-2 shadow-md ${ACCENT_BAR[accent]}`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amberwarm-400 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-espresso">
            <Tv className="h-3 w-3" /> TV Pad
          </span>
          <span className="truncate font-display text-sm font-bold text-white">
            {gameTitle}
          </span>
          {timerText && (
            <span className="shrink-0 rounded-lg bg-black/35 px-2 py-0.5 font-mono text-xs font-black text-amberwarm-300">
              {timerText}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {headerMeta}
          <FullscreenToggleButton variant="match" mobileOnly />
          {onToggleFullView && (
            <button
              type="button"
              onClick={onToggleFullView}
              title="Temporarily show full board on phone"
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-extrabold text-oat-100 active:scale-95 hover:bg-white/20"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden xs:inline sm:inline">Board</span>
            </button>
          )}
          {onOpenTutorial && (
            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label="Game rules"
              title="Game rules"
              className="inline-flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-oat-100 hover:bg-white/20"
            >
              <BookOpen className="h-3.5 w-3.5" />
            </button>
          )}
          {leaveNode}
        </div>
      </header>

      {/* Optional High-Contrast Turn / Phase Status Strip */}
      {statusText && (
        <div
          className={`flex shrink-0 items-center justify-center border-b px-3 py-1.5 text-center text-xs font-black uppercase tracking-wide ${STATUS_STYLE[statusTone]}`}
        >
          {statusText}
        </div>
      )}

      {/* Main Controller Body */}
      <main
        className={
          noScroll
            ? "relative flex min-h-0 flex-1 flex-col overflow-hidden"
            : "relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3"
        }
      >
        {children}
      </main>

      {/* Optional Sticky Footer Action Bar */}
      {footer && (
        <footer className="shrink-0 border-t border-white/10 bg-[#140e0b]/95 px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      )}
    </div>
  );
}

/**
 * Press-and-hold secret reveal card (prevents couch shoulder-surfing in Spy Vote, Mask Swap, Crowd Hunt).
 */
export function HoldToPeekCard({
  label = "Hold to Peek Secret",
  sublabel = "Keep hidden from other players",
  revealedTitle,
  revealedBody,
  tone = "sage",
  children,
}: {
  label?: string;
  sublabel?: string;
  revealedTitle?: string;
  revealedBody?: React.ReactNode;
  tone?: "sage" | "crimson" | "amber" | "plum";
  children?: React.ReactNode;
}) {
  const [peeking, setPeeking] = useState(false);

  const revealPalette =
    tone === "crimson"
      ? "border-terracotta-400 bg-terracotta-950/95 text-terracotta-50"
      : tone === "amber"
        ? "border-amberwarm-400 bg-[#3a250b] text-amberwarm-50"
        : tone === "plum"
          ? "border-purple-300 bg-[#2d143b] text-purple-50"
          : "border-sage-400 bg-[#123325] text-sage-50";

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setPeeking(true);
      }}
      onPointerUp={() => setPeeking(false)}
      onPointerCancel={() => setPeeking(false)}
      onLostPointerCapture={() => setPeeking(false)}
      onBlur={() => setPeeking(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`w-full touch-none rounded-2xl border-2 p-3.5 text-left transition active:scale-[0.99] ${
        peeking
          ? `${revealPalette} shadow-lg`
          : "border-white/15 bg-white/[0.06] text-oat-100 hover:bg-white/[0.1]"
      }`}
    >
      {peeking ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider opacity-85">
              <Eye className="h-3.5 w-3.5" /> Secret Revealed (Release to Hide)
            </span>
          </div>
          {revealedTitle && (
            <div className="font-display text-xl font-bold leading-tight">{revealedTitle}</div>
          )}
          {revealedBody && <div className="text-xs font-semibold opacity-95">{revealedBody}</div>}
          {children}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-display text-sm font-bold text-white">
              <EyeOff className="h-4 w-4 text-amberwarm-400" />
              {label}
            </div>
            <p className="mt-0.5 text-[11px] font-semibold text-oat-300">{sublabel}</p>
          </div>
          <span className="shrink-0 rounded-xl bg-amberwarm-400/20 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-amberwarm-300">
            Hold
          </span>
        </div>
      )}
    </button>
  );
}

/**
 * Crisp Jackbox-style "Eyes on the TV" card when waiting for another player's turn or TV showcase.
 */
export function TvWatchBanner({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-white/15 bg-white/[0.05] px-5 py-7 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amberwarm-400/15 text-amberwarm-300 ring-1 ring-amberwarm-400/35">
        <MonitorPlay className="h-6 w-6" />
      </div>
      <h3 className="mt-3 font-display text-xl font-bold text-white">{title}</h3>
      {subtitle && <p className="mt-1 max-w-xs text-xs font-semibold text-oat-300">{subtitle}</p>}
      {action && <div className="mt-4 w-full max-w-xs">{action}</div>}
    </div>
  );
}
