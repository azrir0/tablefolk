"use client";

import React from "react";
import Link from "next/link";
import { Clock, Coffee, Compass, LogOut, Trophy, Users } from "lucide-react";
import type { CafeQueueStatusDTO } from "@tablefolk/shared";

interface CafeQueueModalProps {
  queue: CafeQueueStatusDTO;
  onLeaveQueue: () => void;
}

function formatWait(seconds: number): string {
  if (seconds < 60) return `~${Math.max(15, Math.round(seconds / 5) * 5)}s`;
  const mins = Math.ceil(seconds / 60);
  return `~${mins} min`;
}

export function CafeQueueModal({ queue, onLeaveQueue }: CafeQueueModalProps) {
  const fillPct = Math.min(
    100,
    Math.round((queue.activePlayers / Math.max(1, queue.maxPlayers)) * 100)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cafe-queue-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border-2 border-amberwarm-400/80 bg-oat-50 shadow-cozy">
        {/* Warm Café Awning Header */}
        <div className="bg-gradient-to-r from-[#3B2B26] via-[#533B32] to-[#3B2B26] px-6 py-5 text-center text-oat-50">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amberwarm-400/50 bg-amberwarm-400/20 text-amberwarm-400 shadow-sm">
            <Coffee className="h-6 w-6 animate-bounce" />
          </div>
          <h2
            id="cafe-queue-title"
            className="mt-2.5 font-display text-xl font-extrabold tracking-tight text-amberwarm-100"
          >
            Sunlit Oak Café is Full
          </h2>
          <p className="mt-1 text-xs font-semibold text-oat-200">
            You&apos;re on the waiting list — we&apos;ll usher you inside automatically!
          </p>
        </div>

        {/* Live Queue Status Body */}
        <div className="space-y-4 p-5">
          {/* Position & Wait Highlight */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border-2 border-amberwarm-400/70 bg-amberwarm-100/70 p-3.5 text-center">
              <div className="text-[10px] font-black uppercase tracking-wider text-espresso-muted">
                Your Spot in Line
              </div>
              <div className="mt-1 font-display text-3xl font-black text-espresso">
                #{Math.max(1, queue.position)}
              </div>
              <div className="mt-0.5 text-[11px] font-bold text-espresso-soft">
                of {Math.max(1, queue.queueLength)} waiting
              </div>
            </div>

            <div className="rounded-2xl border border-oat-300 bg-white p-3.5 text-center">
              <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-espresso-muted">
                <Clock className="h-3 w-3 text-sage-700" /> Est. Wait
              </div>
              <div className="mt-1 font-display text-2xl font-black text-sage-700">
                {formatWait(queue.estimatedWaitSec)}
              </div>
              <div className="mt-0.5 text-[11px] font-bold text-espresso-soft">
                Auto-checks every 4s
              </div>
            </div>
          </div>

          {/* Live Café Occupancy Meter */}
          <div className="rounded-2xl border border-oat-300 bg-oat-100/80 p-3">
            <div className="flex items-center justify-between text-xs font-extrabold text-espresso">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-terracotta-500" />
                Guests Inside Café
              </span>
              <span className="font-mono">
                {queue.activePlayers} / {queue.maxPlayers}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-oat-300">
              <div
                className="h-full rounded-full bg-terracotta-500 transition-all duration-300"
                style={{ width: `${fillPct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] font-semibold leading-relaxed text-espresso-soft">
              We cap live tables at {queue.maxPlayers} guests so every match stays smooth and
              lag-free. Keep this tab open — as soon as a chair opens, you&apos;ll walk right in!
            </p>
          </div>

          {/* While You Wait Links */}
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/games"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-oat-300 bg-white px-3 py-2 text-xs font-extrabold text-espresso shadow-sm transition hover:bg-oat-100"
            >
              <Compass className="h-3.5 w-3.5 text-sage-700" />
              Browse 15 Games
            </Link>
            <Link
              href="/leaderboard"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-oat-300 bg-white px-3 py-2 text-xs font-extrabold text-espresso shadow-sm transition hover:bg-oat-100"
            >
              <Trophy className="h-3.5 w-3.5 text-amberwarm-600" />
              Leaderboard
            </Link>
          </div>

          {/* Leave Waiting List */}
          <button
            type="button"
            onClick={onLeaveQueue}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-oat-300 bg-oat-200/75 px-4 py-2.5 text-xs font-extrabold text-espresso transition hover:bg-terracotta-100 hover:text-terracotta-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave Waiting List
          </button>
        </div>
      </div>
    </div>
  );
}
