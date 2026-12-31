"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  Bot,
  Check,
  Crown,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  Users,
  X,
} from "lucide-react";
import {
  DEFAULT_AVATAR_CONFIG,
  generateRandomAvatarConfig,
  getGameDisplayName,
  getTvCastPolicy,
  type AvatarConfig,
  type TvSessionDTO,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import {
  WS_BASE_URL,
  attachTvSession,
  clearTvDisplayToken,
  createTvSession,
  setTvDisplayToken,
} from "@/lib/api";
import { bgmEngine } from "@/lib/bgm";
import { soundEngine } from "@/lib/sound";
import { AudioControlsPopover } from "./AudioControlsPopover";
import { GameCover, games } from "./GameShelf";
import { QrCodeSvg } from "./QrCodeSvg";
import { BistroPassOverlay } from "./BistroPassOverlay";
import { ChromaFlipOverlay } from "./ChromaFlipOverlay";
import { CrowdHuntOverlay } from "./CrowdHuntOverlay";
import { DawnspireOverlay } from "./DawnspireOverlay";
import { GildedDeedsOverlay } from "./GildedDeedsOverlay";
import { GrandPromenadeOverlay } from "./GrandPromenadeOverlay";
import { HarborreachOverlay } from "./HarborreachOverlay";
import { HearthvaleOverlay } from "./HearthvaleOverlay";
import { LanternWatchOverlay } from "./LanternWatchOverlay";
import { NightTrialOverlay } from "./NightTrialOverlay";
import { SketchRelayOverlay } from "./SketchRelayOverlay";
import { SkilletRushOverlay } from "./SkilletRushOverlay";
import { SunstoneGuildOverlay } from "./SunstoneGuildOverlay";
import { TreasureTrailsOverlay } from "./TreasureTrailsOverlay";
import { VelvetMasqueOverlay } from "./VelvetMasqueOverlay";

interface TvSeatSnapshot {
  seatIndex: number;
  status: string;
  occupantUserId: string;
  occupantName: string;
  isBot: boolean;
  isReady: boolean;
  avatarConfig: AvatarConfig;
}

interface TvTableSnapshot {
  tableId: string;
  name: string;
  capacity: number;
  status: string;
  selectedGameSlug: string;
  hostUserId: string;
  activeGameRoomId: string;
  seats: TvSeatSnapshot[];
}

interface ActiveTvGame {
  gameRoomId: string;
  gameSlug: string;
}

function parseAvatarSafe(rawJson: string | undefined, seedKey: string): AvatarConfig {
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as AvatarConfig;
      if (parsed && typeof parsed === "object" && parsed.skinTone) {
        return parsed;
      }
    } catch {
      // Fallback below
    }
  }
  let hash = 7;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  return generateRandomAvatarConfig(hash || 101) ?? DEFAULT_AVATAR_CONFIG;
}

function formatSpacedCode(code: string): string {
  const clean = code.replace(/\s+/g, "").toUpperCase();
  if (clean.length === 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  return clean;
}

function extractTvUserIdFromToken(token: string): string {
  try {
    const parts = token.split(".");
    if (parts.length >= 2) {
      const json = atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/"));
      const payload = JSON.parse(json) as { sub?: string };
      if (payload.sub) return payload.sub;
    }
  } catch {
    // Fallback below
  }
  return "tv_display";
}

export function TvScreenExperience() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code")?.trim().toUpperCase() || "";
  const initialRoomId = searchParams.get("room")?.trim() || "";
  const initialTableId = searchParams.get("table")?.trim() || "table_party_16";

  const [session, setSession] = useState<TvSessionDTO | null>(null);
  const [tvUserId, setTvUserId] = useState<string>("tv_display");
  const [table, setTable] = useState<TvTableSnapshot | null>(null);
  const [activeGame, setActiveGame] = useState<ActiveTvGame | null>(null);
  const [connecting, setConnecting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showCornerQr, setShowCornerQr] = useState(false);
  const [showGamePicker, setShowGamePicker] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const cafeRoomRef = useRef<Room | null>(null);
  const prevSeatedCountRef = useRef<number>(0);
  const targetTableIdRef = useRef<string>(initialTableId);
  const bootNonceRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  // Track Fullscreen API state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Play café/game BGM out of the TV speakers and unlock on first click/key
  useEffect(() => {
    const unlock = () => bgmEngine.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      bgmEngine.setTrack(null);
    };
  }, []);

  const hasTvSession = Boolean(session);
  const activeGameSlug = activeGame?.gameSlug ?? null;
  useEffect(() => {
    if (!hasTvSession) return;
    bgmEngine.setTrack(activeGameSlug ?? "lobby");
  }, [hasTvSession, activeGameSlug]);

  const syncTableFromRoomState = useCallback(
    (roomState: any, tableId: string) => {
      const tablesMap = roomState?.tables;
      if (!tablesMap) return;
      const rawTable =
        typeof tablesMap.get === "function"
          ? tablesMap.get(tableId) ?? tablesMap.get("table_large_1")
          : tablesMap[tableId] ?? tablesMap["table_large_1"];
      if (!rawTable) return;

      // Build userId -> avatarJson lookup from live café players
      const avatarByUserId = new Map<string, string>();
      const playersMap = roomState?.players;
      if (playersMap && typeof playersMap.forEach === "function") {
        playersMap.forEach((p: any) => {
          if (p?.userId && p?.avatarJson) {
            avatarByUserId.set(p.userId, p.avatarJson);
          }
        });
      }

      const seats: TvSeatSnapshot[] = [];
      const rawSeats = rawTable.seats;
      if (rawSeats && typeof rawSeats.forEach === "function") {
        rawSeats.forEach((s: any) => {
          const uid = String(s.occupantUserId || "");
          const isOccupied = s.status !== "AVAILABLE";
          seats.push({
            seatIndex: Number(s.seatIndex ?? seats.length),
            status: String(s.status || "AVAILABLE"),
            occupantUserId: uid,
            occupantName: String(s.occupantName || ""),
            isBot: Boolean(s.isBot),
            isReady: Boolean(s.isReady),
            avatarConfig: isOccupied
              ? parseAvatarSafe(avatarByUserId.get(uid), uid || String(s.seatIndex))
              : DEFAULT_AVATAR_CONFIG,
          });
        });
      }

      const occupiedCount = seats.filter((s) => s.status !== "AVAILABLE").length;
      if (occupiedCount > prevSeatedCountRef.current) {
        soundEngine.playEmotePop();
      }
      prevSeatedCountRef.current = occupiedCount;

      const snapshot: TvTableSnapshot = {
        tableId: String(rawTable.tableId || tableId),
        name: String(rawTable.name || "Grand Lantern Table"),
        capacity: Number(rawTable.capacity || 8),
        status: String(rawTable.status || "AVAILABLE"),
        selectedGameSlug: String(rawTable.selectedGameSlug || "skillet-rush"),
        hostUserId: String(rawTable.hostUserId || ""),
        activeGameRoomId: String(rawTable.activeGameRoomId || ""),
        seats,
      };
      setTable(snapshot);

      // Automatically follow live matches & rematches on the Big Screen!
      if (snapshot.status === "IN_PROGRESS" && snapshot.activeGameRoomId) {
        setActiveGame((prev) => {
          if (
            prev &&
            prev.gameRoomId === snapshot.activeGameRoomId &&
            prev.gameSlug === snapshot.selectedGameSlug
          ) {
            return prev;
          }
          soundEngine.playCountdownGo();
          return {
            gameRoomId: snapshot.activeGameRoomId,
            gameSlug: snapshot.selectedGameSlug || "treasure-trails",
          };
        });
      }
    },
    []
  );

  const bootTvSession = useCallback(
    async (opts: { forceNew?: boolean; code?: string; roomId?: string; tableId?: string }) => {
      const nonce = ++bootNonceRef.current;
      setConnecting(true);
      setError(null);
      setActiveGame(null);
      setTable(null);

      try {
        if (cafeRoomRef.current) {
          await cafeRoomRef.current.leave().catch(() => undefined);
          cafeRoomRef.current = null;
        }

        const tvTableId = opts.tableId || "table_party_16";
        targetTableIdRef.current = tvTableId;

        let tvSess: TvSessionDTO;
        if (!opts.forceNew && (opts.code || opts.roomId)) {
          tvSess = await attachTvSession({
            accessCode: opts.code || undefined,
            roomId: opts.roomId || undefined,
            tableId: tvTableId,
          });
        } else {
          tvSess = await createTvSession({
            cafeName: "Living Room TV",
            tableId: tvTableId,
          });
        }

        if (nonce !== bootNonceRef.current) return;

        setTvDisplayToken(tvSess.tvToken);
        setTvUserId(extractTvUserIdFromToken(tvSess.tvToken));
        setSession(tvSess);
        targetTableIdRef.current = tvSess.tableId;

        // Keep URL bookmarkable/reload-safe without spawning a brand new code on refresh
        if (typeof window !== "undefined") {
          const nextParams = new URLSearchParams();
          if (tvSess.accessCode) nextParams.set("code", tvSess.accessCode);
          else nextParams.set("room", tvSess.roomId);
          if (tvSess.tableId && tvSess.tableId !== "table_large_1") {
            nextParams.set("table", tvSess.tableId);
          }
          const nextUrl = `/tv?${nextParams.toString()}`;
          window.history.replaceState(null, "", nextUrl);
        }

        const client = new ColyseusClient(WS_BASE_URL);
        const room = await client.joinById(tvSess.roomId, {
          token: tvSess.tvToken,
          accessCode: tvSess.accessCode || undefined,
          tableId: tvSess.tableId,
        });

        if (nonce !== bootNonceRef.current) {
          await room.leave().catch(() => undefined);
          return;
        }

        cafeRoomRef.current = room;

        room.onStateChange((state) => {
          syncTableFromRoomState(state, targetTableIdRef.current);
        });

        room.onMessage(
          "tv.gameStarted",
          (msg: { tableId: string; gameRoomId: string; gameSlug: string }) => {
            if (msg.tableId === targetTableIdRef.current && msg.gameRoomId) {
              soundEngine.playCountdownGo();
              setActiveGame({
                gameRoomId: msg.gameRoomId,
                gameSlug: msg.gameSlug,
              });
            }
          }
        );

        room.onMessage("cafe.error", (msg: { message?: string }) => {
          if (msg?.message) showToast(msg.message);
        });

        room.onLeave(() => {
          if (nonce === bootNonceRef.current) {
            showToast("Disconnected from café server. Click Reconnect to resume.");
          }
        });

        // Initial state sync if already populated
        if (room.state) {
          syncTableFromRoomState(room.state, targetTableIdRef.current);
        }

        setConnecting(false);
      } catch (err) {
        if (nonce !== bootNonceRef.current) return;
        setError((err as Error).message || "Could not connect to TableFolk TV server.");
        setConnecting(false);
      }
    },
    [showToast, syncTableFromRoomState]
  );

  useEffect(() => {
    void bootTvSession({
      code: initialCode || undefined,
      roomId: initialRoomId || undefined,
      tableId: initialTableId,
    });
    return () => {
      bootNonceRef.current++;
      void cafeRoomRef.current?.leave().catch(() => undefined);
      cafeRoomRef.current = null;
      clearTvDisplayToken();
    };
    // Run once on initial mount with URL params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const joinUrl = useMemo(() => {
    if (!session) return "";
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://tablefolk-iota.vercel.app";
    if (session.isPrivate && session.accessCode) {
      return session.tableId && session.tableId !== "table_large_1"
        ? `${origin}/join/${encodeURIComponent(session.accessCode)}?table=${encodeURIComponent(session.tableId)}`
        : `${origin}/join/${encodeURIComponent(session.accessCode)}`;
    }
    return `${origin}/cafe?room=${encodeURIComponent(session.roomId)}&table=${encodeURIComponent(session.tableId)}&controller=1`;
  }, [session]);

  const shortDisplayUrl = useMemo(() => {
    if (!joinUrl) return "";
    return joinUrl.replace(/^https?:\/\//, "");
  }, [joinUrl]);

  const selectedGame = useMemo(() => {
    const slug = table?.selectedGameSlug || "skillet-rush";
    return games.find((g) => g.slug === slug) ?? games[0]!;
  }, [table?.selectedGameSlug]);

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
  const humanCount = occupiedSeats.length - botCount;
  const maxForGame = Math.min(table?.capacity ?? 8, selectedGame.max);
  const canStart =
    Boolean(table) &&
    table!.status !== "IN_PROGRESS" &&
    occupiedSeats.length >= selectedGame.min &&
    occupiedSeats.length <= maxForGame;

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen unsupported in this browser context
    }
  }

  function handleTvSelectGame(slug: string) {
    if (!table || !cafeRoomRef.current) return;
    cafeRoomRef.current.send("table.setGame", {
      tableId: table.tableId,
      gameSlug: slug,
    });
    setShowGamePicker(false);
  }

  function handleTvAddBot() {
    if (!table || !cafeRoomRef.current) return;
    cafeRoomRef.current.send("table.addBot", { tableId: table.tableId });
  }

  function handleTvRemoveBot() {
    if (!table || !cafeRoomRef.current) return;
    cafeRoomRef.current.send("table.removeBot", { tableId: table.tableId });
  }

  function handleTvStartGame() {
    if (!table || !cafeRoomRef.current) return;
    cafeRoomRef.current.send("table.startGame", { tableId: table.tableId });
  }

  function renderActiveGameOverlay() {
    if (!activeGame) return null;
    const commonProps = {
      gameRoomId: activeGame.gameRoomId,
      myUserId: tvUserId,
      tutorialMode: false,
      tvMode: true,
      onExitGame: () => {
        setActiveGame(null);
      },
      onOpenTutorial: () => {
        showToast("View detailed game rules on your phone controller.");
      },
    };

    switch (activeGame.gameSlug) {
      case "hearthvale":
        return <HearthvaleOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "velvet-masque":
        return <VelvetMasqueOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "sunstone-guild":
        return <SunstoneGuildOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "harborreach":
        return <HarborreachOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "dawnspire":
        return <DawnspireOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "lantern-watch":
        return <LanternWatchOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "grand-promenade":
        return <GrandPromenadeOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "gilded-deeds":
        return <GildedDeedsOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "chroma-flip":
        return <ChromaFlipOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "sketch-relay":
        return <SketchRelayOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "bistro-pass":
        return <BistroPassOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "skillet-rush":
        return <SkilletRushOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "crowd-hunt":
        return <CrowdHuntOverlay key={activeGame.gameRoomId} {...commonProps} />;
      case "night-trial":
        return <NightTrialOverlay key={activeGame.gameRoomId} {...commonProps} />;
      default:
        return <TreasureTrailsOverlay key={activeGame.gameRoomId} {...commonProps} />;
    }
  }

  // --- LIVE BIG-SCREEN GAME VIEW ---
  if (activeGame && session) {
    const activeTitle = getGameDisplayName(activeGame.gameSlug);
    return (
      <div className="tv-shell relative h-dvh w-screen overflow-hidden">
        {/* Compact 48px Broadcast Top Bar */}
        <header className="fixed inset-x-0 top-0 z-40 flex h-12 items-center justify-between gap-2 border-b border-white/10 bg-[#19120e]/95 px-3 text-oat-50 backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-terracotta-500 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              TV Live
            </span>
            <span className="truncate font-display text-base font-bold text-white sm:text-lg">
              {activeTitle}
            </span>
            <span className="hidden items-center gap-1 rounded-full bg-sage-700/60 px-2.5 py-0.5 text-[11px] font-bold text-sage-100 md:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" /> Private hands hidden on TV
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {session.accessCode && (
              <button
                type="button"
                onClick={() => setShowCornerQr((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amberwarm-400/40 bg-amberwarm-400/15 px-2.5 py-1 text-xs font-extrabold text-amberwarm-100 hover:bg-amberwarm-400/25"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Code:</span>
                <span className="font-mono tracking-wider">{session.accessCode}</span>
              </button>
            )}
            <AudioControlsPopover compact />
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              className="rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveGame(null)}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-extrabold text-oat-100 hover:bg-white/20"
            >
              TV Lobby
            </button>
          </div>
        </header>

        {/* Live Zero-Leak Spectator Game Overlay */}
        <div className="tv-live-stage">{renderActiveGameOverlay()}</div>

        {/* Optional Floating Corner QR Card for Late Joiners / Spectators */}
        {showCornerQr && joinUrl && (
          <div className="fixed right-4 top-16 z-50 w-56 rounded-3xl border-2 border-amberwarm-400/60 bg-oat-50 p-3.5 text-center text-espresso shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold text-espresso">Scan to Join / Watch</span>
              <button
                type="button"
                onClick={() => setShowCornerQr(false)}
                aria-label="Close QR"
                className="rounded-lg p-1 text-espresso-muted hover:bg-oat-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl border border-oat-200 bg-white p-1.5">
              <QrCodeSvg value={joinUrl} size={156} />
            </div>
            {session.accessCode && (
              <div className="tv-code-display mt-2 text-lg font-black text-espresso">
                {formatSpacedCode(session.accessCode)}
              </div>
            )}
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-espresso px-5 py-2.5 text-xs font-extrabold text-oat-50 shadow-cozy"
          >
            {toast}
          </div>
        )}
      </div>
    );
  }

  // --- 10-FOOT LIVING ROOM TV LOBBY ---
  return (
    <div className="tv-shell flex min-h-dvh flex-col">
      {/* Top Cinema Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-2xl bg-white/10 px-3.5 py-2 text-sm font-extrabold text-oat-50 transition hover:bg-white/15"
          >
            <span aria-hidden="true" className="tablefolk-mark" />
            <span className="letterpress">TableFolk TV</span>
          </Link>
          {session && (
            <div className="hidden sm:block">
              <div className="text-sm font-extrabold text-oat-50">{session.cafeName}</div>
              <div className="text-xs font-semibold text-oat-300">
                {table?.name || session.tableName} · Up to {table?.capacity ?? 8} phones
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-sage-300/30 bg-sage-700/30 px-3 py-1.5 text-xs font-bold text-sage-100 lg:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-sage-300" />
            Private cards &amp; hidden roles stay on each phone
          </span>
          <AudioControlsPopover compact />
          <button
            type="button"
            onClick={() => void bootTvSession({ forceNew: true, tableId: "table_party_16" })}
            title="Start a fresh Living Room TV code"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-extrabold text-oat-100 hover:bg-white/15"
          >
            <RefreshCw className="h-3.5 w-3.5" /> New Room
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3.5 py-2 text-xs font-extrabold text-espresso hover:brightness-95"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Living Room Stage */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-5 py-6 sm:px-8">
        {connecting ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
            <LoaderCircle className="h-12 w-12 animate-spin text-amberwarm-400" />
            <h1 className="font-display text-2xl font-bold text-oat-50">
              Warming up the Living Room TV...
            </h1>
            <p className="max-w-md text-sm font-semibold text-oat-300">
              Setting up your private table and generating your instant QR Join code.
            </p>
          </div>
        ) : error ? (
          <div className="mx-auto max-w-md rounded-3xl border border-terracotta-500/40 bg-white/5 p-8 text-center backdrop-blur">
            <h1 className="font-display text-2xl font-bold text-oat-50">
              Could not open TV Room
            </h1>
            <p className="mt-2 text-sm font-semibold text-terracotta-100">{error}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() =>
                  void bootTvSession({
                    code: initialCode || undefined,
                    roomId: initialRoomId || undefined,
                    tableId: initialTableId,
                  })
                }
                className="rounded-2xl bg-sage-500 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-sage-700"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => void bootTvSession({ forceNew: true })}
                className="rounded-2xl bg-white/10 px-5 py-2.5 text-sm font-extrabold text-oat-50 hover:bg-white/20"
              >
                Create Fresh TV Room
              </button>
            </div>
          </div>
        ) : (
          <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(320px,400px)_1fr]">
            {/* LEFT COLUMN: Giant Scannable QR Code & Join Code */}
            <section className="flex flex-col items-center justify-between rounded-[2rem] border border-white/15 bg-white/[0.06] p-6 text-center shadow-2xl backdrop-blur sm:p-7">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amberwarm-400/20 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-amberwarm-400">
                  <Smartphone className="h-3.5 w-3.5" /> Scan with Phone Camera
                </div>
                <h1 className="mt-3 font-display text-3xl font-bold leading-tight text-white">
                  Join on Your Phone
                </h1>
                <p className="mt-1 text-sm font-semibold text-oat-300">
                  Your phone is your private hand &amp; controller
                </p>
              </div>

              {/* Razor-Sharp Vector QR Code */}
              <div className="my-5 rounded-3xl bg-white p-3.5 shadow-[0_18px_45px_rgba(0,0,0,0.45)] ring-4 ring-amberwarm-400/30">
                <QrCodeSvg
                  value={joinUrl}
                  size={236}
                  label={`Scan QR code to join TableFolk TV room ${session?.accessCode || ""}`}
                />
              </div>

              <div className="w-full space-y-2.5">
                {session?.accessCode && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(session.accessCode!);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 2000);
                      } catch {
                        // ignore
                      }
                    }}
                    className="group flex w-full flex-col items-center rounded-2xl border border-amberwarm-400/35 bg-black/30 px-4 py-3 transition hover:border-amberwarm-400"
                  >
                    <span className="text-[11px] font-extrabold uppercase tracking-widest text-oat-300">
                      {copiedCode ? "Room Code Copied!" : "Or Enter Room Code"}
                    </span>
                    <span className="tv-code-display mt-0.5 text-4xl font-black text-amberwarm-400">
                      {formatSpacedCode(session.accessCode)}
                    </span>
                  </button>
                )}

                <div className="rounded-xl bg-black/25 px-3 py-2 text-xs font-bold text-oat-200 break-all">
                  {shortDisplayUrl}
                </div>

                <ol className="grid grid-cols-3 gap-2 pt-1 text-left text-[11px] font-bold text-oat-300">
                  <li className="rounded-xl bg-white/5 p-2">
                    <span className="block text-amberwarm-400">1. Scan</span>
                    Open link on phone
                  </li>
                  <li className="rounded-xl bg-white/5 p-2">
                    <span className="block text-amberwarm-400">2. Sit</span>
                    Auto-joins this table
                  </li>
                  <li className="rounded-xl bg-white/5 p-2">
                    <span className="block text-amberwarm-400">3. Play</span>
                    Board casts live here
                  </li>
                </ol>
              </div>
            </section>

            {/* RIGHT COLUMN: Game Showcase + Live Seated Phones + Start Controls */}
            <section className="flex flex-col justify-between gap-5 rounded-[2rem] border border-white/15 bg-white/[0.06] p-6 shadow-2xl backdrop-blur sm:p-7">
              {/* Selected Game Hero */}
              <div className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-black/25 p-4 sm:flex-row sm:items-center">
                <div className="w-full overflow-hidden rounded-2xl border border-white/15 sm:w-44 sm:shrink-0">
                  <GameCover slug={selectedGame.slug} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sage-500/30 px-2.5 py-0.5 text-[11px] font-extrabold text-sage-100">
                      <Sparkles className="h-3 w-3" /> Selected Game
                    </span>
                    {(() => {
                      const selPolicy = getTvCastPolicy(selectedGame.slug);
                      return (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                            selPolicy.hideBoardOnPhoneController
                              ? "bg-amberwarm-400/20 text-amberwarm-200 ring-1 ring-amberwarm-400/40"
                              : "bg-white/10 text-oat-200 ring-1 ring-white/20"
                          }`}
                        >
                          <Smartphone className="h-3 w-3" /> {selPolicy.badgeLabel}
                        </span>
                      );
                    })()}
                    <span className="text-xs font-bold text-oat-300">
                      {selectedGame.min}–{maxForGame} players · {selectedGame.genre} · ~
                      {selectedGame.minutes} min
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-3xl font-bold text-white">
                    {selectedGame.title}
                  </h2>
                  <p className="mt-1 text-sm font-semibold text-oat-200">
                    {selectedGame.intro}
                  </p>
                  <p className="mt-1 text-xs font-bold text-amberwarm-200/90">
                    Phone: {getTvCastPolicy(selectedGame.slug).phoneSummary}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowGamePicker((v) => !v)}
                      className="rounded-xl bg-white/15 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-white/25"
                    >
                      {showGamePicker
                        ? "Hide Games"
                        : `Switch Game (${compatibleGames.length} Available)`}
                    </button>
                    {table?.status === "IN_PROGRESS" && table.activeGameRoomId && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveGame({
                            gameRoomId: table.activeGameRoomId,
                            gameSlug: table.selectedGameSlug,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-4 py-2 text-xs font-extrabold text-espresso hover:brightness-95"
                      >
                        <Tv className="h-3.5 w-3.5" /> Resume Live Board
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Expandable 14-Game Picker Strip */}
              {showGamePicker && (
                <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto rounded-2xl border border-white/10 bg-black/30 p-3 sm:grid-cols-3 md:grid-cols-4">
                  {compatibleGames.map((g) => {
                    const isSelected = g.slug === selectedGame.slug;
                    const gPolicy = getTvCastPolicy(g.slug);
                    return (
                      <button
                        key={g.slug}
                        type="button"
                        onClick={() => handleTvSelectGame(g.slug)}
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          isSelected
                            ? "border-amberwarm-400 bg-amberwarm-400/20 text-white"
                            : "border-white/10 bg-white/5 text-oat-200 hover:bg-white/15"
                        }`}
                      >
                        <div className="truncate font-display text-sm font-bold">{g.title}</div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] font-bold">
                          <span
                            className={
                              gPolicy.hideBoardOnPhoneController
                                ? "text-amberwarm-300"
                                : "text-oat-300"
                            }
                          >
                            {gPolicy.badgeLabel}
                          </span>
                          <span className="text-oat-300">
                            {g.min}–{Math.min(g.max, table?.capacity ?? 8)}p
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Seated Players Stage */}
              <div className="flex-1">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-xl font-bold text-white">
                    <Users className="h-5 w-5 text-amberwarm-400" />
                    Players at the Table ({occupiedSeats.length}/{maxForGame})
                  </h3>
                  <span className="text-xs font-bold text-oat-300">
                    {humanCount === 0
                      ? "Waiting for phones to scan QR..."
                      : `${humanCount} phone${humanCount === 1 ? "" : "s"} connected${botCount > 0 ? ` · ${botCount} bot${botCount === 1 ? "" : "s"}` : ""}`}
                  </span>
                </div>

                <div
                  className={`grid gap-2.5 ${
                    maxForGame > 8
                      ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-4"
                      : "grid-cols-2 sm:grid-cols-4"
                  }`}
                >
                  {(table?.seats ?? []).slice(0, maxForGame).map((seat) => {
                    const occupied = seat.status !== "AVAILABLE";
                    const isHost =
                      occupied && !seat.isBot && seat.occupantUserId === table?.hostUserId;
                    const compactSeat = maxForGame > 8;

                    if (!occupied) {
                      return (
                        <div
                          key={seat.seatIndex}
                          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/15 bg-white/[0.03] text-center ${
                            compactSeat ? "min-h-[82px] p-2" : "min-h-[126px] p-3"
                          }`}
                        >
                          <Smartphone className={compactSeat ? "h-4 w-4 text-white/25" : "h-6 w-6 text-white/25"} />
                          <span className="mt-1 text-xs font-bold text-white/40">
                            Seat {seat.seatIndex + 1}
                          </span>
                          {!compactSeat && (
                            <span className="text-[10px] font-semibold text-white/30">
                              Scan QR to sit
                            </span>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={seat.seatIndex}
                        className={`tv-seat-pop relative flex flex-col items-center justify-center rounded-2xl border-2 text-center shadow-lg ${
                          compactSeat ? "min-h-[82px] p-2" : "min-h-[126px] p-3"
                        } ${
                          seat.isBot
                            ? "border-amberwarm-400/50 bg-amberwarm-400/10"
                            : "border-sage-300/60 bg-sage-500/20"
                        }`}
                      >
                        {isHost && (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-amberwarm-400 px-2 py-0.5 text-[10px] font-black text-espresso">
                            <Crown className="h-3 w-3" /> Host
                          </span>
                        )}
                        {seat.isReady && (
                          <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-espresso">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        )}

                        {seat.isBot ? (
                          <div
                            className={`flex items-center justify-center rounded-full bg-amberwarm-400/25 text-amberwarm-400 ring-2 ring-amberwarm-400/40 ${
                              compactSeat ? "h-10 w-10" : "h-16 w-16"
                            }`}
                          >
                            <Bot className={compactSeat ? "h-6 w-6" : "h-9 w-9"} />
                          </div>
                        ) : (
                          <div
                            className={`flex items-center justify-center rounded-full bg-oat-100 ring-2 ring-sage-300 ${
                              compactSeat ? "h-10 w-10" : "h-16 w-16"
                            }`}
                          >
                            <AvatarSvg config={seat.avatarConfig} size={compactSeat ? 36 : 58} />
                          </div>
                        )}
                        <div className="mt-1.5 w-full truncate font-display text-xs font-bold text-white sm:text-sm">
                          {seat.occupantName || `Player ${seat.seatIndex + 1}`}
                        </div>
                        {!compactSeat && (
                          <div className="text-[10px] font-bold text-oat-300">
                            {seat.isBot ? "Café Bot" : seat.isReady ? "Ready on Phone" : "Choosing..."}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom TV Remote Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={occupiedSeats.length >= maxForGame}
                    onClick={handleTvAddBot}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-extrabold text-oat-100 transition hover:bg-white/20 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" /> Add Bot
                  </button>
                  {botCount > 0 && (
                    <button
                      type="button"
                      onClick={handleTvRemoveBot}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-extrabold text-terracotta-100 transition hover:bg-terracotta-500/30"
                    >
                      <Trash2 className="h-4 w-4" /> Remove Bot
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {!canStart && (
                    <span className="text-xs font-bold text-amberwarm-400">
                      {occupiedSeats.length > maxForGame
                        ? `Remove ${occupiedSeats.length - maxForGame} player(s) for ${selectedGame.title}`
                        : `Need ${selectedGame.min - occupiedSeats.length} more player${selectedGame.min - occupiedSeats.length === 1 ? "" : "s"} or bot to start`}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={handleTvStartGame}
                    className="inline-flex items-center gap-2 rounded-2xl bg-sage-500 px-6 py-3 font-display text-base font-bold text-white shadow-lg transition hover:bg-sage-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Play className="h-5 w-5 fill-current" />
                    Start {selectedGame.title}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-espresso px-5 py-2.5 text-xs font-extrabold text-oat-50 shadow-cozy"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
