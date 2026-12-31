"use client";

import { TrialSetup } from "./NightTrialIntro";
import React, { useState } from "react";
import {
  BookOpen,
  Bot,
  Check,
  Compass,
  Crown,
  GraduationCap,
  LogOut,
  Play,
  Plus,
  Share2,
  Trash2,
  Tv,
} from "lucide-react";
import type { SyncedTableSnapshot } from "@tablefolk/cafe-engine";
import { games, GameCover } from "./GameShelf";

interface TableLobbyDrawerProps {
  table: SyncedTableSnapshot;
  myUserId: string;
  myReady: boolean;
  onToggleReady: (ready: boolean) => void;
  onStandUp: () => void;
  onAddBot: () => void;
  onRemoveBot: () => void;
  onSelectGame?: (gameSlug: string) => void;
  onStartGame: (opts: {
    rounds: 1 | 3;
    turnSeconds: 30 | 45 | 60 | 90;
    mysteryRoles: boolean;
    deckSize: 36 | 54;
    targetCoins: 10 | 13;
    targetPrestige: 12 | 15;
    targetVP: 8 | 10;
    wonderSide: "sunlit" | "starlit";
    watchMode: "classic" | "oracle";
    promenadeMode: "quick" | "classic";
    setsToWin: 2 | 3;
    chromaMode: "quick" | "classic150";
    chromaStacking: boolean;
    chromaSevenZero: boolean;
    sketchMode: "telephone" | "knockoff" | "sandwich" | "complement" | "animation";
    bistroMode: "cozy" | "chaos";
    skilletMode: "coop" | "versus";
    skilletShiftSeconds: 120 | 180;
    crowdRounds?: 1 | 3;
    crowdHuntSeconds?: 120 | 135 | 150 | 165 | 180;
    nightTrialMode?: "classic" | "chaos";
  }) => void;
  onResumeGame?: (gameRoomId: string) => void;
  onShareInvite?: () => void;
  onCastToTv?: () => void;
  onOpenTutorial: () => void;
  onOpenQuickTour?: () => void;
  onStartGuidedTutorial?: () => void;
}

export function TableLobbyDrawer({
  table,
  myUserId,
  myReady,
  onToggleReady,
  onStandUp,
  onAddBot,
  onRemoveBot,
  onSelectGame,
  onStartGame,
  onResumeGame,
  onShareInvite,
  onCastToTv,
  onOpenTutorial,
  onOpenQuickTour,
  onStartGuidedTutorial,
}: TableLobbyDrawerProps) {
  const [rounds, setRounds] = useState<1 | 3>(1);
  const [deckSize, setDeckSize] = useState<36 | 54>(36);
  const [targetCoins, setTargetCoins] = useState<10 | 13>(13);
  const [targetPrestige, setTargetPrestige] = useState<12 | 15>(15);
  const [targetVP, setTargetVP] = useState<8 | 10>(10);
  const [wonderSide, setWonderSide] = useState<"sunlit" | "starlit">("sunlit");
  const [watchMode, setWatchMode] = useState<"classic" | "oracle">("oracle");
  const [promenadeMode, setPromenadeMode] = useState<"quick" | "classic">("quick");
  const [setsToWin, setSetsToWin] = useState<2 | 3>(3);
  const [chromaMode, setChromaMode] = useState<"quick" | "classic150">("quick");
  const [chromaStacking, setChromaStacking] = useState(true);
  const [chromaSevenZero, setChromaSevenZero] = useState(false);
  const [sketchMode, setSketchMode] = useState<
    "telephone" | "knockoff" | "sandwich" | "complement" | "animation"
  >("telephone");
  const [bistroMode, setBistroMode] = useState<"cozy" | "chaos">("cozy");
  const [skilletMode, setSkilletMode] = useState<"coop" | "versus">("coop");
  const [skilletShiftSeconds, setSkilletShiftSeconds] = useState<120 | 180>(120);
  const [crowdRounds, setCrowdRounds] = useState<1 | 3>(3);
  const [crowdHuntSeconds, setCrowdHuntSeconds] = useState<
    "auto" | 120 | 135 | 150 | 165 | 180
  >("auto");
  const [nightTrialMode, setNightTrialMode] = useState<"classic" | "chaos">("classic");
  const [turnSeconds, setTurnSeconds] = useState<30 | 45 | 60 | 90>(45);
  const [mysteryRoles, setMysteryRoles] = useState(false);

  const isHost = table.hostUserId === myUserId;
  const isInProgress = table.status === "IN_PROGRESS" && Boolean(table.activeGameRoomId);
  const occupied = table.seats.filter((s) => s.status !== "AVAILABLE");
  const botCount = occupied.filter((s) => s.isBot).length;
  const humanCount = occupied.filter((s) => !s.isBot).length;

  const choices = games.filter(game => game.min <= table.capacity);
  const selected = choices.find(game => game.slug === table.selectedGameSlug)
    ?? games.find(game => game.slug === (table.capacity < 3 ? "hearthvale" : "treasure-trails"))!;
  const { title: gameTitle, min: minPlayers, slug } = selected;
  const maxPlayers = Math.min(table.capacity, selected.max);
  const isGrandPromenade = slug === "grand-promenade";
  const isGildedDeeds = slug === "gilded-deeds";
  const isChromaFlip = slug === "chroma-flip";
  const isSketchRelay = slug === "sketch-relay";
  const isBistroPass = slug === "bistro-pass";
  const isSkilletRush = slug === "skillet-rush";
  const isCrowdHunt = slug === "crowd-hunt";
  const trialMode = occupied.length < 6 ? "classic" : nightTrialMode;
  const isNightTrial = slug === "night-trial";
  const isLanternWatch = slug === "lantern-watch";
  const isDawnspire = slug === "dawnspire";
  const isHarborreach = slug === "harborreach";
  const isSunstoneGuild = slug === "sunstone-guild";
  const isHearthvale = slug === "hearthvale";
  const isVelvetMasque = slug === "velvet-masque";
  const isTreasureTrails = slug === "treasure-trails";
  const hasEnoughPlayers = occupied.length >= minPlayers && occupied.length <= maxPlayers;
  const tooManyPlayers = occupied.length > maxPlayers;
  const nonHostUnreadyCount =
    occupied.filter((s) => !s.isBot && !s.isReady).length - (isHost ? 1 : 0);

  return (
    <div className="table-drawer pointer-events-auto max-h-[calc(100dvh-10rem)] w-full max-w-md overflow-y-auto rounded-3xl border-2 border-oat-300 bg-oat-50/[0.97] p-4 shadow-cozy short:max-h-full short:max-w-lg short:rounded-2xl short:p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate rounded-full bg-sage-100 px-2.5 py-0.5 text-[11px] font-bold leading-tight text-sage-700">
            {table.name}
          </span>
          <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-espresso-muted">
            {occupied.length}/{table.capacity} Seated
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onCastToTv && (
            <button
              type="button"
              onClick={onCastToTv}
              title="Cast this table to a TV & show phone QR code"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-espresso px-2.5 py-1.5 text-[11px] font-bold leading-none text-amberwarm-400 transition hover:brightness-110 short:py-1"
            >
              <Tv className="h-3.5 w-3.5 shrink-0" /> TV / QR
            </button>
          )}
          {onShareInvite && (
            <button
              type="button"
              onClick={onShareInvite}
              title="Share invite link with friends"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-amberwarm-100 px-2.5 py-1.5 text-[11px] font-bold leading-none text-espresso transition hover:bg-amberwarm-400 short:py-1"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" /> Invite
            </button>
          )}
          <button
            type="button"
            onClick={onStandUp}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-oat-200 px-2.5 py-1.5 text-[11px] font-bold leading-none text-espresso transition hover:bg-terracotta-100 hover:text-terracotta-700 short:py-1"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" /> Stand Up
          </button>
        </div>
      </div>

      <div className="table-setup">
        <div className="table-game">
          <GameCover slug={slug} />
          <div className="min-w-0 flex-1">
            {isHost && onSelectGame && !isInProgress ? (
              <select aria-label="Choose table game" value={slug} onChange={e => onSelectGame(e.target.value)}>
                {choices.map(game => <option key={game.slug} value={game.slug}>{game.title}</option>)}
              </select>
            ) : <h3 className="text-lg font-bold">{gameTitle}</h3>}
            <p className="text-xs font-bold text-espresso-soft">{minPlayers}–{maxPlayers} players · {selected.genre}</p>
          </div>
        </div>

        {/* Seat Pills */}
        <div
          className={`mt-3 flex flex-wrap short:mt-1.5 ${
            table.capacity > 8 ? "gap-1" : "gap-1.5 short:gap-1"
          }`}
        >
          {table.seats.map((s) => {
            const isSeatHost =
              s.status !== "AVAILABLE" &&
              !s.isBot &&
              Boolean(table.hostUserId) &&
              s.occupantUserId === table.hostUserId;

            return (
              <div
                key={s.seatIndex}
                className={`inline-flex items-center gap-1 rounded-xl border font-bold ${
                  table.capacity > 8
                    ? "px-2 py-0.5 text-[11px]"
                    : "gap-1.5 px-2.5 py-1 text-xs short:px-2 short:py-0.5 short:text-[11px]"
                } ${
                  s.status === "AVAILABLE"
                    ? "border-dashed border-oat-300 text-espresso-muted"
                    : s.isBot
                      ? "border-amberwarm-400/50 bg-amberwarm-100 text-espresso"
                      : isSeatHost
                        ? "border-amberwarm-400 bg-amberwarm-100/90 text-espresso shadow-sm"
                        : "border-sage-300 bg-sage-100 text-espresso"
                }`}
              >
                {s.status === "AVAILABLE" ? (
                  <span>Chair {s.seatIndex + 1} (Open)</span>
                ) : (
                  <>
                    {s.isBot && <Bot className="h-3.5 w-3.5 text-amberwarm-600" />}
                    {isSeatHost && <Crown className="h-3.5 w-3.5 text-amberwarm-600" />}
                    <span className="max-w-40 truncate">
                      {s.occupantName}
                      {isSeatHost && (
                        <span className="ml-1 text-[10px] font-extrabold text-amberwarm-600">
                          (Host)
                        </span>
                      )}
                    </span>
                    {s.isReady && !isSeatHost && (
                      <Check className="h-3.5 w-3.5 text-sage-700" />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Host Match Settings & Practice Bot Controls */}
        {!isInProgress && isHost && (
          <div className="mt-3 space-y-2.5 rounded-2xl bg-oat-100 p-3 short:mt-1.5 short:space-y-1.5 short:p-2">
            <div className="flex items-center justify-between text-xs font-bold text-espresso">
              <span className="inline-flex items-center gap-1 text-amberwarm-600">
                <Crown className="h-3.5 w-3.5" /> Host settings
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onAddBot}
                  disabled={occupied.length >= maxPlayers}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-espresso shadow-sm hover:bg-sage-100 disabled:opacity-40 short:py-0.5"
                >
                  <Plus className="h-3 w-3" /> Add bot
                </button>
                {botCount > 0 && (
                  <button
                    type="button"
                    onClick={onRemoveBot}
                    className="rounded-lg bg-white p-1 text-terracotta-700 shadow-sm hover:bg-terracotta-100"
                    title="Remove Bot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Game-Specific Settings */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              {isNightTrial ? (
                <TrialSetup count={occupied.length} mode={trialMode} onChange={setNightTrialMode} />
              ) : isCrowdHunt ? (
                <>
                  <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                    {(
                      [
                        [3, "3-Round Rotation"],
                        [1, "Quick 1 Rd"],
                      ] as const
                    ).map(([r, label]) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setCrowdRounds(r)}
                        className={`rounded-md px-2.5 py-1 ${
                          crowdRounds === r
                            ? "bg-[#264E68] text-white"
                            : "text-espresso-soft"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                    {(
                      [
                        ["auto", "Auto"],
                        [120, "120s"],
                        [150, "150s"],
                        [180, "180s"],
                      ] as const
                    ).map(([sec, label]) => (
                      <button
                        key={String(sec)}
                        type="button"
                        aria-pressed={crowdHuntSeconds === sec}
                        title={
                          sec === "auto"
                            ? "Auto-scales timer by player count (135s–180s) · +20s & +1♥ per real capture"
                            : `${sec}s hunt timer · Seekers gain +20s & +1♥ for every real Hider captured`
                        }
                        onClick={() => setCrowdHuntSeconds(sec)}
                        className={`rounded-md px-2 py-1 ${
                          crowdHuntSeconds === sec
                            ? "bg-amberwarm-600 text-white"
                            : "text-espresso-soft"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {(() => {
                    const n = Math.max(2, occupied.length);
                    const seekers = n >= 13 ? 4 : n >= 9 ? 3 : n >= 6 ? 2 : 1;
                    const hearts = n >= 4 && n <= 5 ? 7 : 6;
                    const npcs = n >= 13 ? 38 : n >= 9 ? 32 : n >= 6 ? 26 : n >= 4 ? 22 : 18;
                    const sizeTag = n >= 9 ? "Grand 6-Rm" : n <= 4 ? "Cozy 3-Rm" : "Std 4-Rm";
                    return (
                      <span className="rounded-lg bg-oat-200/80 px-2 py-1 text-[10px] font-extrabold text-espresso">
                        {sizeTag} · {seekers} Seeker{seekers > 1 ? "s" : ""} · {hearts}♥ each · {npcs} NPCs
                      </span>
                    );
                  })()}
                </>
              ) : isSkilletRush ? (
                <>
                  <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                    {(
                      [
                        ["coop", "Co-op Kitchen"],
                        ["versus", "Mirrored Versus"],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSkilletMode(m)}
                        className={`rounded-md px-2.5 py-1 ${
                          skilletMode === m
                            ? "bg-[#D94826] text-white"
                            : "text-espresso-soft"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                    {(
                      [
                        [120, "Quick 2:00"],
                        [180, "Std 3:00"],
                      ] as const
                    ).map(([sec, label]) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSkilletShiftSeconds(sec)}
                        className={`rounded-md px-2.5 py-1 ${
                          skilletShiftSeconds === sec
                            ? "bg-amberwarm-600 text-white"
                            : "text-espresso-soft"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              ) : isBistroPass ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      ["cozy", "Cozy (Compass On)"],
                      ["chaos", "Chaos Rush"],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBistroMode(m)}
                      className={`rounded-md px-2.5 py-1 ${
                        bistroMode === m
                          ? "bg-[#C85A32] text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isSketchRelay ? (
                <div className="flex flex-wrap rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      ["telephone", "Telephone"],
                      ["knockoff", "Knock-Off"],
                      ["sandwich", "Sandwich"],
                      ["complement", "Doodle"],
                      ["animation", "Flipbook"],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSketchMode(m)}
                      className={`rounded-md px-2 py-1 ${
                        sketchMode === m
                          ? "bg-[#6E46A8] text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isChromaFlip ? (
                <>
                  <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                    {(
                      [
                        ["quick", "Quick Rd"],
                        ["classic150", "150 Pt"],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setChromaMode(m)}
                        className={`rounded-md px-2.5 py-1 ${
                          chromaMode === m
                            ? "bg-[#C93B3B] text-white"
                            : "text-espresso-soft"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 shadow-sm">
                    <input
                      type="checkbox"
                      checked={chromaStacking}
                      onChange={(e) => setChromaStacking(e.target.checked)}
                    />
                    Stack +12
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 shadow-sm">
                    <input
                      type="checkbox"
                      checked={chromaSevenZero}
                      onChange={(e) => setChromaSevenZero(e.target.checked)}
                    />
                    7-0 Chaos
                  </label>
                </>
              ) : isGildedDeeds ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      [2, "Quick (2 Sets)"],
                      [3, "Classic (3 Sets)"],
                    ] as const
                  ).map(([goal, label]) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => setSetsToWin(goal)}
                      className={`rounded-md px-2.5 py-1 ${
                        setsToWin === goal
                          ? "bg-[#A85D1F] text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isGrandPromenade ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      ["quick", "Quick ($2.5k)"],
                      ["classic", "Classic ($4k)"],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPromenadeMode(m)}
                      className={`rounded-md px-2.5 py-1 ${
                        promenadeMode === m
                          ? "bg-[#2B6E5B] text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isLanternWatch ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      ["oracle", "Oracle & Shade"],
                      ["classic", "Classic Watch"],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWatchMode(m)}
                      className={`rounded-md px-2.5 py-1 ${
                        watchMode === m
                          ? "bg-[#2D3A59] text-[#FDE68A]"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isDawnspire ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      ["sunlit", "☀ Sunlit"],
                      ["starlit", "✦ Starlit"],
                    ] as const
                  ).map(([side, label]) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setWonderSide(side)}
                      className={`rounded-md px-2.5 py-1 ${
                        wonderSide === side ? "bg-[#8B3A62] text-white" : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isHarborreach ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      [8, "Quick (8★)"],
                      [10, "Classic (10★)"],
                    ] as const
                  ).map(([goal, label]) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => setTargetVP(goal)}
                      className={`rounded-md px-2.5 py-1 ${
                        targetVP === goal ? "bg-[#1E7D74] text-white" : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isSunstoneGuild ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      [12, "Quick (12★)"],
                      [15, "Classic (15★)"],
                    ] as const
                  ).map(([goal, label]) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => setTargetPrestige(goal)}
                      className={`rounded-md px-2.5 py-1 ${
                        targetPrestige === goal
                          ? "bg-[#2B5096] text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isHearthvale ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      [36, "Cozy (36 tiles)"],
                      [54, "Grand (54 tiles)"],
                    ] as const
                  ).map(([sz, label]) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setDeckSize(sz)}
                      className={`rounded-md px-2.5 py-1 ${
                        deckSize === sz
                          ? "bg-amberwarm-600 text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : isVelvetMasque ? (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {(
                    [
                      [10, "Blitz (10g)"],
                      [13, "Classic (13g)"],
                    ] as const
                  ).map(([goal, label]) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => setTargetCoins(goal)}
                      className={`rounded-md px-2.5 py-1 ${
                        targetCoins === goal
                          ? "bg-terracotta-500 text-white"
                          : "text-espresso-soft"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex rounded-lg bg-white p-0.5 shadow-sm">
                  {([1, 3] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRounds(r)}
                      className={`rounded-md px-2.5 py-1 ${
                        rounds === r ? "bg-sage-500 text-white" : "text-espresso-soft"
                      }`}
                    >
                      {r === 1 ? "Quick (1 Rd)" : "Full (3 Rds)"}
                    </button>
                  ))}
                </div>
              )}

              {!isNightTrial && !isCrowdHunt && !isSkilletRush && !isBistroPass && !isSketchRelay && (
                <select
                  aria-label="Time per turn"
                  value={turnSeconds}
                  onChange={(e) =>
                    setTurnSeconds(Number(e.target.value) as 30 | 45 | 60 | 90)
                  }
                  className="rounded-lg bg-white px-2 py-1 text-espresso shadow-sm outline-none"
                >
                  <option value={30}>30s / turn</option>
                  <option value={45}>45s / turn</option>
                  <option value={60}>60s / turn</option>
                  <option value={90}>90s / turn</option>
                </select>
              )}

              {isTreasureTrails &&
                occupied.length >= 5 && (
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 shadow-sm">
                    <input
                      type="checkbox"
                      checked={mysteryRoles}
                      onChange={(e) => setMysteryRoles(e.target.checked)}
                    />
                    Mystery Roles
                  </label>
                )}
            </div>
          </div>
        )}
      </div>

      {isInProgress ? (
        <div className="mt-3 flex items-center gap-2 short:mt-2">
          <button
            type="button"
            onClick={() => onResumeGame?.(table.activeGameRoomId)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-amberwarm-400 py-2.5 font-display text-sm font-bold text-espresso shadow-sm transition hover:bg-amberwarm-600 hover:text-white short:py-1.5"
          >
            <Play className="h-4 w-4" /> Resume {gameTitle}
          </button>
          <button
            type="button"
            onClick={onStandUp}
            className="rounded-2xl bg-terracotta-100 px-3.5 py-2.5 text-xs font-bold text-terracotta-700 hover:bg-terracotta-500 hover:text-white short:py-1.5"
          >
            {humanCount <= 1 ? "End & Stand Up" : "Leave Table"}
          </button>
        </div>
      ) : (
        <>
          <div className="table-actions">
            {isHost ? (
              <button
                type="button"
                disabled={!hasEnoughPlayers}
                onClick={() =>
                  onStartGame({
                    rounds,
                    turnSeconds,
                    mysteryRoles,
                    deckSize,
                    targetCoins,
                    targetPrestige,
                    targetVP,
                    wonderSide,
                    watchMode,
                    promenadeMode,
                    setsToWin,
                    chromaMode,
                    chromaStacking,
                    chromaSevenZero,
                    sketchMode,
                    bistroMode,
                    skilletMode,
                    skilletShiftSeconds,
                    crowdRounds,
                    crowdHuntSeconds:
                      crowdHuntSeconds === "auto" ? undefined : crowdHuntSeconds,
                    nightTrialMode: trialMode,
                  })
                }
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 font-display text-sm font-bold text-white shadow-sm transition disabled:bg-oat-300 disabled:text-espresso-muted short:py-1.5 short:text-xs ${
                  isNightTrial
                    ? "bg-[#1E2547] text-[#FDE68A] hover:brightness-110"
                    : isCrowdHunt
                    ? "bg-[#264E68] hover:brightness-110"
                    : isSkilletRush
                    ? "bg-[#D94826] hover:brightness-110"
                    : isBistroPass
                    ? "bg-[#C85A32] hover:brightness-110"
                    : isSketchRelay
                      ? "bg-[#6E46A8] hover:brightness-110"
                      : isChromaFlip
                        ? "bg-[#C93B3B] hover:brightness-110"
                        : isGildedDeeds
                          ? "bg-[#A85D1F] hover:brightness-110"
                          : isGrandPromenade
                            ? "bg-[#2B6E5B] hover:brightness-110"
                            : isLanternWatch
                              ? "bg-[#2D3A59] text-[#FDE68A] hover:brightness-110"
                              : isDawnspire
                                ? "bg-[#8B3A62] hover:brightness-110"
                                : isHarborreach
                                  ? "bg-[#1E7D74] hover:brightness-110"
                                  : isSunstoneGuild
                                    ? "bg-[#2B5096] hover:brightness-110"
                                    : isHearthvale
                                      ? "bg-amberwarm-600 hover:brightness-95"
                                      : isVelvetMasque
                                        ? "bg-terracotta-500 hover:bg-terracotta-700"
                                        : "bg-sage-500 hover:bg-sage-700"
                }`}
              >
                <Play className="h-4 w-4" />
                {hasEnoughPlayers
                  ? `Start ${gameTitle}!`
                  : tooManyPlayers
                    ? `Max ${maxPlayers} Players for ${gameTitle}`
                    : `Need ${minPlayers - occupied.length} More Player${
                        minPlayers - occupied.length > 1 ? "s" : ""
                      }`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleReady(!myReady)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 font-display text-sm font-bold shadow-sm transition short:py-1.5 short:text-xs ${
                  myReady
                    ? "bg-amberwarm-400 text-espresso"
                    : "bg-sage-500 text-white hover:bg-sage-700"
                }`}
              >
                <Check className="h-4 w-4" />
                {myReady ? "Ready · Undo" : "I'm Ready!"}
              </button>
            )}
            {onStartGuidedTutorial && (
              <button
                type="button"
                onClick={onStartGuidedTutorial}
                title={`Play a solo guided practice match of ${gameTitle} with Café Bots and live step-by-step coaching`}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-2xl bg-[#232D47] px-3 py-2.5 text-xs font-extrabold text-[#FDE68A] shadow-sm transition hover:brightness-110 short:px-2 short:py-1.5"
              >
                <GraduationCap className="h-3.5 w-3.5" /> Guided
              </button>
            )}
            {onOpenQuickTour && (
              <button
                type="button"
                onClick={onOpenQuickTour}
                title="Take a 6-step interactive Quick Tour before starting"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-2xl border border-sage-300 bg-sage-100 px-3 py-2.5 text-xs font-extrabold text-sage-700 shadow-sm transition hover:bg-sage-300/60 short:px-2.5 short:py-1.5"
              >
                <Compass className="h-3.5 w-3.5" /> Tour
              </button>
            )}
            <button
              type="button"
              onClick={onOpenTutorial}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl border border-oat-300 bg-oat-50 px-3 py-2.5 text-xs font-bold text-espresso shadow-sm transition hover:bg-white short:px-2.5 short:py-1.5"
            >
              <BookOpen className="h-3.5 w-3.5 text-sage-700" /> Rules
            </button>
          </div>
          {isHost && hasEnoughPlayers && nonHostUnreadyCount > 0 && (
            <p className="mt-1.5 text-center text-[11px] font-semibold text-espresso-muted">
              Waiting for {nonHostUnreadyCount} seated friend
              {nonHostUnreadyCount > 1 ? "s" : ""} to click Ready...
            </p>
          )}
          {!isHost && table.hostUserId && (
            <p className="mt-1.5 text-center text-[11px] font-semibold text-espresso-muted">
              {myReady
                ? `Waiting for ${
                    table.seats.find((s) => s.occupantUserId === table.hostUserId)
                      ?.occupantName ?? "the Host"
                  } (Host) to start...`
                : `Click Ready when set — ${
                    table.seats.find((s) => s.occupantUserId === table.hostUserId)
                      ?.occupantName ?? "the Host"
                  } (Host) starts the match!`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
