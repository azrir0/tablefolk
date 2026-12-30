"use client";

import React, { useMemo, useState } from "react";
import {
  Bot,
  Check,
  Crown,
  Gamepad2,
  LoaderCircle,
  Play,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  Users,
} from "lucide-react";
import {
  getTvCastPolicy,
  type AvatarConfig,
  type UserProfileDTO,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import type { SyncedTableSnapshot } from "@tablefolk/cafe-engine";
import { GameCover, games } from "./GameShelf";

export interface TvPhoneLobbyProps {
  cafeName: string;
  accessCode?: string | null;
  profile: UserProfileDTO;
  table: SyncedTableSnapshot | null;
  myReady: boolean;
  connectionStatus: string;
  onToggleReady: (ready: boolean) => void;
  onSelectGame: (gameSlug: string) => void;
  onAddBot: () => void;
  onRemoveBot: () => void;
  onStartGame: () => void;
  onSwitchToCafe: () => void;
  onCustomizeAvatar: () => void;
}

function formatCode(code: string): string {
  const clean = code.replace(/\s+/g, "").toUpperCase();
  return clean.length === 6 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
}

/**
 * Jackbox / AirConsole-style Living Room Phone Lobby Controller.
 * Shown instead of the walkable 2D Phaser café when a phone joins a TV room via QR
 * or sits at a table that has an active Living Room TV attached.
 */
export function TvPhoneLobby({
  cafeName,
  accessCode,
  profile,
  table,
  myReady,
  connectionStatus,
  onToggleReady,
  onSelectGame,
  onAddBot,
  onRemoveBot,
  onStartGame,
  onSwitchToCafe,
  onCustomizeAvatar,
}: TvPhoneLobbyProps) {
  const [showPicker, setShowPicker] = useState(false);

  const selectedGame = useMemo(() => {
    const slug = table?.selectedGameSlug || "skillet-rush";
    return games.find((g) => g.slug === slug) ?? games[0]!;
  }, [table?.selectedGameSlug]);

  const policy = useMemo(() => getTvCastPolicy(selectedGame.slug), [selectedGame.slug]);

  const compatibleGames = useMemo(() => {
    const cap = table?.capacity ?? 8;
    return games.filter((g) => g.min <= cap);
  }, [table?.capacity]);

  const occupiedSeats = useMemo(
    () => (table ? table.seats.filter((s) => s.status !== "AVAILABLE") : []),
    [table]
  );
  const botCount = useMemo(
    () => occupiedSeats.filter((s) => s.isBot).length,
    [occupiedSeats]
  );
  const isHost = Boolean(table && table.hostUserId === profile.userId);
  const maxForGame = Math.min(table?.capacity ?? 8, selectedGame.max);
  const unreadyOthers = useMemo(
    () =>
      occupiedSeats.filter(
        (s) => !s.isBot && s.occupantUserId !== table?.hostUserId && !s.isReady
      ),
    [occupiedSeats, table?.hostUserId]
  );
  const canStart =
    Boolean(table) &&
    isHost &&
    table!.status !== "IN_PROGRESS" &&
    occupiedSeats.length >= selectedGame.min &&
    occupiedSeats.length <= maxForGame &&
    unreadyOthers.length === 0;

  return (
    <div className="fixed inset-0 z-30 flex h-[100dvh] w-screen flex-col overflow-hidden bg-gradient-to-b from-[#231914] via-[#1b130f] to-[#130d0a] text-oat-50">
      {/* Top Living Room Controller Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-3.5 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amberwarm-400 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-espresso">
            <Tv className="h-3 w-3" /> TV Controller
          </span>
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-bold text-white">
              {table?.name || cafeName}
            </div>
            {accessCode && (
              <div className="font-mono text-[10px] font-bold tracking-widest text-amberwarm-300">
                ROOM {formatCode(accessCode)}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onSwitchToCafe}
          className="shrink-0 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-oat-100 hover:bg-white/20"
        >
          Café View
        </button>
      </header>

      {/* Main Scrollable Phone Remote Body */}
      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
        {/* Player Identity Card */}
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.06] p-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-oat-100 ring-2 ring-amberwarm-400/70">
              <AvatarSvg config={profile.avatarConfig as AvatarConfig} size={44} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-display text-base font-bold text-white">
                  {profile.displayName}
                </span>
                {isHost && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amberwarm-400 px-2 py-0.5 text-[10px] font-black text-espresso">
                    <Crown className="h-2.5 w-2.5" /> Host
                  </span>
                )}
              </div>
              <p className="text-[11px] font-semibold text-oat-300">
                {!table
                  ? connectionStatus === "connected"
                    ? "Taking a seat at the TV table..."
                    : "Connecting to Living Room TV..."
                  : myReady || isHost
                    ? "Ready on TV · Look up at the big screen!"
                    : "Tap Ready below when you're set"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCustomizeAvatar}
            className="shrink-0 rounded-xl bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-oat-100 hover:bg-white/20"
          >
            Avatar
          </button>
        </section>

        {!table ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-white/10 bg-white/[0.04] py-12 text-center">
            <LoaderCircle className="h-8 w-8 animate-spin text-amberwarm-400" />
            <p className="font-display text-base font-bold text-white">
              Seating your phone at the TV table...
            </p>
          </div>
        ) : (
          <>
            {/* Selected Game Card + Phone Role Explanation */}
            <section className="rounded-3xl border border-white/15 bg-white/[0.06] p-3.5 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-20 shrink-0 overflow-hidden rounded-2xl border border-white/15">
                  <GameCover slug={selectedGame.slug} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                        policy.hideBoardOnPhoneController
                          ? "bg-sage-500/30 text-sage-100 ring-1 ring-sage-300/40"
                          : "bg-amberwarm-400/20 text-amberwarm-200 ring-1 ring-amberwarm-400/40"
                      }`}
                    >
                      {policy.hideBoardOnPhoneController ? (
                        <Gamepad2 className="h-3 w-3" />
                      ) : (
                        <Smartphone className="h-3 w-3" />
                      )}
                      {policy.badgeLabel}
                    </span>
                    <span className="text-[11px] font-bold text-oat-300">
                      {selectedGame.min}–{maxForGame}p
                    </span>
                  </div>
                  <h2 className="mt-1 font-display text-xl font-bold leading-tight text-white">
                    {selectedGame.title}
                  </h2>
                  <p className="mt-0.5 text-[11px] font-semibold leading-snug text-oat-200">
                    <strong className="text-amberwarm-300">On your phone:</strong>{" "}
                    {policy.phoneSummary}
                  </p>
                </div>
              </div>

              {isHost && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowPicker((v) => !v)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/12 px-3 py-2 text-xs font-extrabold text-white hover:bg-white/20"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amberwarm-300" />
                    {showPicker ? "Close Picker" : `Switch Game (${compatibleGames.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={occupiedSeats.length >= maxForGame}
                    onClick={onAddBot}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/12 px-3 py-2 text-xs font-extrabold text-oat-100 hover:bg-white/20 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" /> Bot
                  </button>
                  {botCount > 0 && (
                    <button
                      type="button"
                      onClick={onRemoveBot}
                      aria-label="Remove Bot"
                      className="inline-flex items-center gap-1 rounded-xl bg-terracotta-500/25 px-2.5 py-2 text-xs font-extrabold text-terracotta-100 hover:bg-terracotta-500/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Host Game Picker (badged by TV Cast Policy) */}
              {isHost && showPicker && (
                <div className="mt-3 grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-black/35 p-2">
                  {compatibleGames.map((g) => {
                    const gPolicy = getTvCastPolicy(g.slug);
                    const active = g.slug === selectedGame.slug;
                    return (
                      <button
                        key={g.slug}
                        type="button"
                        onClick={() => {
                          onSelectGame(g.slug);
                          setShowPicker(false);
                        }}
                        className={`rounded-xl border p-2 text-left transition ${
                          active
                            ? "border-amberwarm-400 bg-amberwarm-400/20 text-white"
                            : "border-white/10 bg-white/5 text-oat-200 hover:bg-white/15"
                        }`}
                      >
                        <div className="truncate font-display text-xs font-bold">{g.title}</div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] font-bold">
                          <span
                            className={
                              gPolicy.hideBoardOnPhoneController
                                ? "text-sage-300"
                                : "text-amberwarm-300"
                            }
                          >
                            {gPolicy.badgeLabel}
                          </span>
                          <span className="text-oat-300">
                            {g.min}–{Math.min(g.max, table.capacity)}p
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Seated Players Status Strip */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-oat-200">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-amberwarm-400" />
                  At This Table ({occupiedSeats.length}/{maxForGame})
                </span>
                <span className="text-[11px] font-semibold text-oat-300">
                  TV shows full roster
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {occupiedSeats.map((s) => {
                  const seatIsHost = !s.isBot && s.occupantUserId === table.hostUserId;
                  const ready = s.isBot || seatIsHost || s.isReady;
                  return (
                    <span
                      key={s.seatIndex}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${
                        ready
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                          : "border-white/15 bg-white/5 text-oat-200"
                      }`}
                    >
                      {s.isBot ? (
                        <Bot className="h-3 w-3 text-amberwarm-300" />
                      ) : seatIsHost ? (
                        <Crown className="h-3 w-3 text-amberwarm-300" />
                      ) : ready ? (
                        <Check className="h-3 w-3 text-emerald-300" />
                      ) : null}
                      {s.occupantName || `Seat ${s.seatIndex + 1}`}
                    </span>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Bottom Giant Jackbox-Style Primary CTA */}
      {table && (
        <footer className="shrink-0 border-t border-white/10 bg-black/45 px-4 py-3 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
          {isHost ? (
            <div className="space-y-1.5">
              {!canStart && (
                <p className="text-center text-[11px] font-bold text-amberwarm-300">
                  {occupiedSeats.length < selectedGame.min
                    ? `Need ${selectedGame.min - occupiedSeats.length} more player(s) or tap + Bot above`
                    : occupiedSeats.length > maxForGame
                      ? `Too many players (${occupiedSeats.length}/${maxForGame}) for ${selectedGame.title}`
                      : `Waiting for ${unreadyOthers.map((s) => s.occupantName).join(", ")} to tap Ready`}
                </p>
              )}
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 font-display text-lg font-bold text-white shadow-lg transition active:scale-[0.98] hover:bg-sage-600 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-5 w-5 fill-current" />
                Start {selectedGame.title} on TV
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onToggleReady(!myReady)}
              className={`flex h-14 w-full items-center justify-center gap-2 rounded-2xl font-display text-lg font-bold shadow-lg transition active:scale-[0.98] ${
                myReady
                  ? "border-2 border-emerald-400/60 bg-emerald-600/30 text-emerald-100"
                  : "bg-amberwarm-400 text-espresso hover:brightness-95"
              }`}
            >
              {myReady ? (
                <>
                  <Check className="h-5 w-5 stroke-[3]" /> Ready! Waiting for Host...
                </>
              ) : (
                <>I&apos;m Ready!</>
              )}
            </button>
          )}
        </footer>
      )}
    </div>
  );
}
