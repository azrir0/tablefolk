"use client";

import { GameStamp } from "./GameStamp";

import { VoiceChatDock } from "./VoiceChatDock";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Dices,
  Download,
  Eye,
  EyeOff,
  Film,
  Layers,
  MessageCircle,
  Palette,
  Pause,
  Pencil,
  Play,
  Send,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  SKETCH_MAX_PROMPT_LENGTH,
  SKETCH_MODE_ORDER,
  SKETCH_MODE_PRESETS,
  SKETCH_PROMPT_BANK,
  SKETCH_QUICK_LINES,
  SKETCH_REACTION_EMOJIS,
  SKETCH_REACTION_LABELS,
  SKETCH_SPEED_META,
  estimateMatchMinutes,
  isDrawingRoundKind,
  type SketchDrawing,
  type SketchEntry,
  type SketchPrivateState,
  type SketchPublicState,
  type SketchReactionEmoji,
  type SketchRelayAction,
  type SketchRelayEvent,
  type SketchRelayMode,
  type SketchSpeed,
} from "@tablefolk/game-sketch-relay";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import { soundEngine } from "@/lib/sound";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import { buildSketchRelayGuide } from "@/lib/guides/sketch-relay";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import {
  SketchDrawingPreview,
  SketchRelayCanvas,
  exportBookToComicStripPng,
} from "./SketchRelayCanvas";
import {
  TvControllerShell,
  TvWatchBanner,
  type ControllerStatusTone,
} from "./TvControllerShell";

interface SketchRelayOverlayProps {
  gameRoomId: string;
  myUserId: string;
  tutorialMode?: boolean;
  controllerMode?: boolean;
  tvMode?: boolean;
  onToggleControllerMode?: () => void;
  onExitGame: (info?: { finished?: boolean; notice?: string }) => void;
  onOpenTutorial: () => void;
}

interface GameChatEntry {
  id: string;
  senderUserId: string;
  senderName: string;
  message: string;
  createdAt: string;
}

type TimerMode = "none" | "setup" | "fixed" | "dynamic_waiting" | "dynamic_sprint";

function shortInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function modeIcon(mode: SketchRelayMode) {
  switch (mode) {
    case "telephone":
      return <Pencil className="h-4 w-4" />;
    case "knockoff":
      return <Zap className="h-4 w-4" />;
    case "sandwich":
      return <Layers className="h-4 w-4" />;
    case "complement":
      return <Wand2 className="h-4 w-4" />;
    case "animation":
      return <Film className="h-4 w-4" />;
  }
}

function roundKindBadge(kind: SketchEntry["roundKind"]): string {
  switch (kind) {
    case "WRITE":
      return "Opening Prompt";
    case "DRAW":
      return "Sketch";
    case "REDRAW":
      return "Speed Redraw";
    case "GUESS":
      return "Guess";
    case "DRAW_STARTER":
      return "Starter Lines";
    case "DRAW_COMPLEMENT":
      return "Added Twist";
    case "ANIMATE_FRAME":
      return "Animation Frame";
  }
}

export function SketchRelayOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  controllerMode = false,
  tvMode = false,
  onToggleControllerMode,
  onExitGame,
  onOpenTutorial,
}: SketchRelayOverlayProps) {
  const [disconnected, setDisconnected] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [publicState, setPublicState] = useState<SketchPublicState | null>(null);
  const [privateState, setPrivateState] = useState<SketchPrivateState | null>(null);
  const [results, setResults] = useState<GameResultSummary | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [turnEndsAt, setTurnEndsAt] = useState(0);
  const [timerMode, setTimerMode] = useState<TimerMode>("setup");
  const [showcaseAutoAdvance, setShowcaseAutoAdvance] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [connectError, setConnectError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [rematchStatus, setRematchStatus] = useState<{ votes: string[]; needed: number }>({
    votes: [],
    needed: 1,
  });
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [botControlledUserIds, setBotControlledUserIds] = useState<string[]>([]);
  const [spectatorCount, setSpectatorCount] = useState(0);

  // Local interactive states
  const [textDraft, setTextDraft] = useState("");
  const [strokesDrawnCount, setStrokesDrawnCount] = useState(0);
  const [showRedrawReference, setShowRedrawReference] = useState(true);
  const [hasReactedOnce, setHasReactedOnce] = useState(false);
  const [showVictoryModal, setShowVictoryModal] = useState(true);
  const [finishedBookIndex, setFinishedBookIndex] = useState(0);

  // Flipbook Studio playback controls
  const [flipbookPlaying, setFlipbookPlaying] = useState(true);
  const [flipbookFps, setFlipbookFps] = useState<2 | 4 | 6>(4);
  const [flipbookFrameIdx, setFlipbookFrameIdx] = useState(0);

  // Floating TV Showcase reaction bursts
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: SketchReactionEmoji; authorName: string; leftPct: number }>
  >([]);
  const reactionTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const reactionSeqRef = useRef(0);

  // Sound & Chat drawer
  const [soundEnabled, setSoundEnabled] = useState(() => !soundEngine.isMuted());
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatOpenRef = useRef(false);
  const prevRoundKeyRef = useRef<string>("");
  const wipDrawingRef = useRef<{ drawing: SketchDrawing; addedOps: number } | null>(null);
  const autoSubmittedRoundRef = useRef<string>("");
  const promptIdeaCursorRef = useRef<number>(Math.floor(Math.random() * SKETCH_PROMPT_BANK.length));

  useEffect(() => {
    setSoundEnabled(!soundEngine.isMuted());
    return soundEngine.subscribe(() => setSoundEnabled(!soundEngine.isMuted()));
  }, []);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatOpen, chatMessages.length]);

  const showNotice = useCallback((msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 4000);
  }, []);

  // Connect to SketchRelayRoom
  useEffect(() => {
    let active = true;
    let finished = false;
    const token = getStoredToken();
    if (!token) {
      setConnectError("Missing auth token — please return to Sunlit Oak Café.");
      return;
    }

    const client = new ColyseusClient(WS_BASE_URL);
    void client
      .joinById(gameRoomId, { token })
      .then((room) => {
        if (!active) {
          void room.leave();
          return;
        }
        roomRef.current = room;

        room.onMessage(
          "game.state",
          (payload: {
            publicState: SketchPublicState;
            privateState: SketchPrivateState | null;
            turnEndsAt: number;
            timerMode?: TimerMode;
            showcaseAutoAdvance?: boolean;
            isSpectator: boolean;
            botControlledUserIds?: string[];
            results?: GameResultSummary | null;
            events?: SketchRelayEvent[];
          }) => {
            finished = payload.publicState.phase === "FINISHED";
            setPublicState(payload.publicState);
            setPrivateState(payload.privateState);
            setTurnEndsAt(payload.turnEndsAt);
            if (payload.timerMode) setTimerMode(payload.timerMode);
            if (typeof payload.showcaseAutoAdvance === "boolean") {
              setShowcaseAutoAdvance(payload.showcaseAutoAdvance);
            }
            setIsSpectator(Boolean(payload.isSpectator));
            setResults(payload.results ?? null);
            if (payload.botControlledUserIds) {
              setBotControlledUserIds(payload.botControlledUserIds);
            }

            const roundKey = `${payload.publicState.phase}:${payload.publicState.roundIndex}:${payload.privateState?.assignedBookId ?? ""}`;
            if (prevRoundKeyRef.current !== roundKey) {
              if (
                prevRoundKeyRef.current.startsWith("FINISHED:") &&
                payload.publicState.phase !== "FINISHED"
              ) {
                setRematchStatus({ votes: [], needed: 1 });
                setHasReactedOnce(false);
              }
              if (payload.publicState.phase === "FINISHED") {
                setShowVictoryModal(true);
                setFinishedBookIndex(0);
              }
              setTextDraft("");
              setStrokesDrawnCount(0);
              setShowRedrawReference(true);
              wipDrawingRef.current = null;
              autoSubmittedRoundRef.current = "";
              prevRoundKeyRef.current = roundKey;
            }

            // Cozy audio feedback for key studio beats
            let turnedPage = false;
            for (const ev of payload.events ?? []) {
              if (ev.type === "GAME_STARTED") {
                soundEngine.playCountdownGo();
              } else if (ev.type === "PLAYER_SUBMITTED") {
                if (ev.playerId === myUserId) {
                  soundEngine.playPageTurn();
                  turnedPage = true;
                }
              } else if (ev.type === "ROUND_ADVANCED") {
                if (!turnedPage) {
                  soundEngine.playPageTurn();
                  turnedPage = true;
                }
                soundEngine.playTurnChime();
              } else if (ev.type === "DYNAMIC_TIMER_TRIGGERED") {
                soundEngine.playCountdownTick(2);
                showNotice(`Majority done! Dynamic sprint: ${ev.sprintSec}s left!`);
              } else if (ev.type === "SHOWCASE_STARTED") {
                soundEngine.playScoreChime();
              } else if (ev.type === "SHOWCASE_NAVIGATED") {
                soundEngine.playPageTurn();
              } else if (ev.type === "REACTION_TOGGLED" && ev.added) {
                soundEngine.playEmotePop();
                const seq = ++reactionSeqRef.current;
                const senderName =
                  payload.publicState.players.find((p) => p.userId === ev.playerId)?.displayName ??
                  "";
                const burstId = `sr_rx_${seq}_${Date.now()}`;
                const leftPct = 14 + ((seq * 19) % 72);
                setFloatingReactions((prev) => [
                  ...prev.slice(-11),
                  { id: burstId, emoji: ev.emoji, authorName: senderName, leftPct },
                ]);
                const t = setTimeout(() => {
                  reactionTimersRef.current.delete(t);
                  setFloatingReactions((prev) => prev.filter((r) => r.id !== burstId));
                }, 2600);
                reactionTimersRef.current.add(t);
              } else if (ev.type === "GAME_FINISHED") {
                soundEngine.playVictory();
              }
            }
          }
        );

        room.onMessage(
          "game.presence",
          (p: {
            onlineUserIds: string[];
            botControlledUserIds: string[];
            spectatorCount: number;
          }) => {
            setOnlineUserIds(p.onlineUserIds);
            setBotControlledUserIds(p.botControlledUserIds);
            setSpectatorCount(p.spectatorCount);
          }
        );

        room.onMessage("game.error", (err: { message: string }) => {
          soundEngine.playWrongBuzz();
          showNotice(err.message);
        });

        room.onMessage("game.chat", (entry: GameChatEntry) => {
          setChatMessages((prev) => [...prev.slice(-60), entry]);
          if (!chatOpenRef.current && entry.senderUserId !== myUserId) {
            setUnreadChat((n) => n + 1);
            soundEngine.playEmotePop();
          }
        });

        room.onMessage("game.rematchUpdate", (rem: { votes: string[]; needed: number }) => {
          setRematchStatus(rem);
        });

        room.onLeave(() => {
          if (active) {
            roomRef.current = null;
            if (!finished) setDisconnected(true);
          }
        });
      })
      .catch((err) => {
        if (active) {
          setConnectError((err as Error).message || "Unable to connect to Draw Chain.");
        }
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      for (const t of reactionTimersRef.current) clearTimeout(t);
      reactionTimersRef.current.clear();
      void roomRef.current?.leave();
      roomRef.current = null;
    };
  }, [retryCount, gameRoomId, myUserId, showNotice]);

  // Countdown tick
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const sendAction = useCallback((action: SketchRelayAction) => {
    roomRef.current?.send("game.action", action);
  }, []);

  // Auto-submit in-progress drawing or typed text right before timeout so work is NEVER lost!
  const remainingSec = turnEndsAt > 0 ? Math.max(0, Math.ceil((turnEndsAt - nowMs) / 1000)) : 0;
  useEffect(() => {
    if (!publicState || !privateState || isSpectator) return;
    if (publicState.phase !== "ROUND" || !privateState.canSubmit || !privateState.roundKind) return;
    if (turnEndsAt <= 0 || remainingSec > 1) return;

    const roundTag = `${publicState.roundIndex}:${privateState.assignedBookId}`;
    if (autoSubmittedRoundRef.current === roundTag) return;

    if (isDrawingRoundKind(privateState.roundKind)) {
      if (wipDrawingRef.current && wipDrawingRef.current.addedOps >= 1) {
        autoSubmittedRoundRef.current = roundTag;
        sendAction({ type: "SUBMIT_DRAWING", drawing: wipDrawingRef.current.drawing });
      }
    } else if (textDraft.trim().length > 0) {
      autoSubmittedRoundRef.current = roundTag;
      sendAction({ type: "SUBMIT_TEXT", text: textDraft.trim() });
    }
  }, [publicState, privateState, isSpectator, turnEndsAt, remainingSec, textDraft, sendAction]);

  // Flipbook Animation playback interval
  const activeBookIdx =
    publicState?.phase === "FINISHED" ? finishedBookIndex : (publicState?.showcaseBookIndex ?? 0);
  const activeBook = publicState?.books[activeBookIdx] ?? null;
  const flipbookFrameCount = activeBook?.entries.length ?? 0;

  useEffect(() => {
    setFlipbookFrameIdx(0);
  }, [activeBookIdx, publicState?.phase]);

  useEffect(() => {
    if (
      !publicState ||
      publicState.mode !== "animation" ||
      (publicState.phase !== "SHOWCASE" && publicState.phase !== "FINISHED") ||
      !flipbookPlaying ||
      flipbookFrameCount <= 1
    ) {
      return;
    }
    const ms = Math.round(1000 / flipbookFps);
    const id = setInterval(() => {
      setFlipbookFrameIdx((f) => (f + 1) % flipbookFrameCount);
    }, ms);
    return () => clearInterval(id);
  }, [publicState, flipbookPlaying, flipbookFps, flipbookFrameCount]);

  const handleSendChat = (text: string, quickIndex?: number) => {
    if (typeof quickIndex === "number") {
      roomRef.current?.send("game.chat", { quickIndex });
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    roomRef.current?.send("game.chat", { message: trimmed });
    setChatInput("");
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.setMuted(!next);
  };

  const handleInspireMe = () => {
    promptIdeaCursorRef.current =
      (promptIdeaCursorRef.current + 1 + Math.floor(Math.random() * 5)) %
      SKETCH_PROMPT_BANK.length;
    const idea = SKETCH_PROMPT_BANK[promptIdeaCursorRef.current]!;
    setTextDraft(idea.text);
    soundEngine.playEmotePop();
  };

  const handleCanvasDrawingChange = useCallback((drawing: SketchDrawing, addedOps: number) => {
    wipDrawingRef.current = { drawing, addedOps };
    setStrokesDrawnCount(addedOps);
  }, []);

  const handleToggleReaction = (bookId: string, entryId: string, emoji: SketchReactionEmoji) => {
    if (isSpectator) return;
    setHasReactedOnce(true);
    sendAction({ type: "TOGGLE_REACTION", bookId, entryId, emoji });
  };

  const coachModel = useMemo(() => {
    if (!publicState) return null;
    return buildSketchRelayGuide({
      phase: publicState.phase,
      mode: publicState.mode,
      roundKind: privateState?.roundKind ?? null,
      roundIndex: publicState.roundIndex,
      totalRounds: publicState.totalRounds,
      isHost: Boolean(privateState?.isHost),
      hasSubmitted: Boolean(privateState?.hasSubmitted),
      strokesDrawn: strokesDrawnCount,
      hasReacted: hasReactedOnce,
      dynamicTimerTriggered: publicState.dynamicTimerTriggered,
    });
  }, [publicState, privateState, strokesDrawnCount, hasReactedOnce]);

  if (connectError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1D1512]/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amberwarm-100 text-espresso">
            <Palette className="h-7 w-7" />
          </div>
          <h2 className="mt-3 font-display text-xl font-bold text-espresso">
            Sketch Studio Disconnected
          </h2>
          <p className="mt-1 text-sm text-espresso-soft">{connectError}</p>
          <button
            type="button"
            onClick={() => onExitGame({ finished: false })}
            className="mt-4 rounded-2xl bg-espresso px-5 py-2.5 text-sm font-bold text-oat-50 shadow-sm hover:brightness-110"
          >
            Return to Sunlit Oak Café
          </button>
        </div>
      </div>
    );
  }

  if (!publicState) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1D1512]/75 p-4 backdrop-blur-sm">
        <div className="flex items-center gap-3 rounded-3xl border-2 border-amberwarm-400 bg-oat-50 px-6 py-4 text-espresso shadow-cozy">
          <Palette className="h-7 w-7 animate-pulse text-terracotta-500" />
          <span className="font-display text-sm font-bold">
            Setting up the Spiral Sketchbooks...
          </span>
        </div>
      </div>
    );
  }

  const modeMeta = SKETCH_MODE_PRESETS[publicState.mode];
  const isFinished = publicState.phase === "FINISHED";
  const isHost = Boolean(privateState?.isHost);
  const currentRound = publicState.currentRound;

  // =========================================================================
  // JACKBOX PHONE CONTROLLER MODE (Draw Chain — dedicated thumb-first pad)
  // =========================================================================
  if (controllerMode && !isSpectator && !isFinished) {
    const isDrawingRound = Boolean(
      privateState?.roundKind && isDrawingRoundKind(privateState.roundKind)
    );
    const isDrawingPhase =
      publicState.phase === "ROUND" && !privateState?.hasSubmitted && isDrawingRound;

    const controllerTimerText =
      publicState.phase === "ROUND"
        ? timerMode === "dynamic_waiting"
          ? `${publicState.submittedPlayerIds.length}/${publicState.majorityThreshold}`
          : `${remainingSec}s`
        : undefined;

    let statusText = "Draw Chain";
    let statusTone: ControllerStatusTone = "waiting";
    if (publicState.phase === "SETUP") {
      statusText = isHost ? "You're Host · Pick Mode & Start" : "Waiting for Host to Start";
      statusTone = isHost ? "active" : "waiting";
    } else if (publicState.phase === "ROUND") {
      if (privateState?.hasSubmitted) {
        statusText = `Submitted ✓ · ${publicState.submittedPlayerIds.length}/${publicState.playerCount} Done`;
        statusTone = "success";
      } else if (
        (timerMode === "dynamic_sprint" || timerMode === "fixed") &&
        turnEndsAt > 0 &&
        remainingSec <= 10
      ) {
        statusText = isDrawingPhase ? "Hurry! Finish Your Sketch" : "Hurry! Submit Now";
        statusTone = "urgent";
      } else {
        statusText = `Round ${publicState.roundIndex + 1}/${publicState.totalRounds} · ${currentRound?.label ?? (isDrawingPhase ? "Draw" : "Write")}`;
        statusTone = "active";
      }
    } else if (publicState.phase === "SHOWCASE") {
      statusText = isHost ? "Showcase Remote · Control TV & React" : "Watch the TV · Tap Reactions!";
      statusTone = isHost ? "active" : "success";
    }

    const showcaseEntries = activeBook?.entries ?? [];
    const currentShowcaseStepIdx =
      publicState.mode === "animation"
        ? Math.min(flipbookFrameIdx, Math.max(0, showcaseEntries.length - 1))
        : Math.min(publicState.showcaseStepIndex, Math.max(0, showcaseEntries.length - 1));
    const currentShowcaseEntry = showcaseEntries[currentShowcaseStepIdx] ?? null;
    const isLastShowcaseStep =
      Boolean(activeBook) &&
      publicState.showcaseBookIndex === publicState.books.length - 1 &&
      (publicState.mode === "animation" ||
        publicState.showcaseStepIndex >= showcaseEntries.length - 1);

    const controllerFooter =
      publicState.phase === "SETUP" && isHost ? (
        <button
          type="button"
          onClick={() => sendAction({ type: "START_GAME" })}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 px-5 py-4 font-display text-lg font-bold text-white shadow-lg transition active:scale-[0.99] hover:bg-sage-600"
        >
          <Play className="h-5 w-5 fill-current" />
          Start Draw Chain ({publicState.playerCount} Players)
        </button>
      ) : publicState.phase === "SHOWCASE" && isHost ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={
                publicState.showcaseBookIndex === 0 && publicState.showcaseStepIndex === 0
              }
              onClick={() => sendAction({ type: "SHOWCASE_PREV" })}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-4 py-3.5 font-display text-base font-bold text-oat-50 transition active:scale-[0.98] hover:bg-white/20 disabled:opacity-35"
            >
              <ChevronLeft className="h-5 w-5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => sendAction({ type: "SHOWCASE_NEXT" })}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-amberwarm-400 px-4 py-3.5 font-display text-base font-extrabold text-espresso shadow-lg transition active:scale-[0.98] hover:bg-amberwarm-300"
            >
              {isLastShowcaseStep ? "Finish Match" : "Next Reveal"}
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-pressed={showcaseAutoAdvance}
              onClick={() =>
                roomRef.current?.send("game.showcaseAuto", {
                  enabled: !showcaseAutoAdvance,
                })
              }
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                showcaseAutoAdvance
                  ? "border-amberwarm-400 bg-amberwarm-400/20 text-amberwarm-200"
                  : "border-white/15 bg-white/5 text-oat-200"
              }`}
            >
              {showcaseAutoAdvance ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Auto-Advance {showcaseAutoAdvance ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={() => sendAction({ type: "SHOWCASE_FINISH" })}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-extrabold text-oat-200 hover:bg-white/15"
            >
              <Trophy className="h-3.5 w-3.5 text-amberwarm-300" />
              Finish Match
            </button>
          </div>
        </div>
      ) : undefined;

    return (
      <>
        {disconnected && (
          <ConnectionLost
            retry={() => {
              setDisconnected(false);
              setPublicState(null);
              setRetryCount((c) => c + 1);
            }}
            leave={() => onExitGame({ finished: false })}
          />
        )}
        <TvControllerShell
          gameTitle="Draw Chain"
          accent="plum"
          noScroll={isDrawingPhase}
          statusText={statusText}
          statusTone={statusTone}
          timerText={controllerTimerText}
          onToggleFullView={onToggleControllerMode}
          onOpenTutorial={onOpenTutorial}
          leaveNode={
            <LeaveMatchButton
              type="button"
              active={!isSpectator && !isFinished}
              practice={tutorialMode}
              onLeave={() => onExitGame({ finished: isFinished })}
              className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/10 p-1.5 text-oat-100 hover:bg-rose-600/85"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </LeaveMatchButton>
          }
          footer={controllerFooter}
        >
          {actionToast && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-2xl border border-amberwarm-400 bg-[#271333] px-4 py-2 text-xs font-extrabold text-amberwarm-200 shadow-xl"
            >
              {actionToast}
            </div>
          )}

          {/* 1. SETUP PHASE */}
          {publicState.phase === "SETUP" && (
            <div className="flex flex-1 flex-col gap-3">
              {isHost ? (
                <>
                  <div>
                    <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-purple-200">
                      Pick Mode
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {SKETCH_MODE_ORDER.map((modeId) => {
                        const preset = SKETCH_MODE_PRESETS[modeId];
                        const selected = publicState.mode === modeId;
                        return (
                          <button
                            key={modeId}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              soundEngine.playBrushClick();
                              sendAction({ type: "UPDATE_SETTINGS", mode: modeId });
                            }}
                            className={`flex items-center justify-between gap-3 rounded-2xl border-2 p-3 text-left transition active:scale-[0.99] ${
                              selected
                                ? "border-amberwarm-400 bg-amberwarm-400/15 text-white shadow-md"
                                : "border-white/10 bg-white/[0.05] text-oat-200 hover:bg-white/[0.09]"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                  selected
                                    ? "bg-amberwarm-400 text-espresso"
                                    : "bg-white/10 text-oat-100"
                                }`}
                              >
                                {modeIcon(modeId)}
                              </span>
                              <div className="min-w-0">
                                <div className="font-display text-sm font-bold text-white">
                                  {preset.name}
                                </div>
                                <div className="truncate text-[11px] font-semibold text-oat-300">
                                  {preset.tagline}
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-extrabold text-amberwarm-200">
                              {preset.badge}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-purple-200">
                      Drawing Pace
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(["fast", "normal", "relaxed"] as SketchSpeed[]).map((spd) => {
                        const meta = SKETCH_SPEED_META[spd];
                        const active = publicState.speed === spd;
                        return (
                          <button
                            key={spd}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              soundEngine.playBrushClick();
                              sendAction({ type: "UPDATE_SETTINGS", speed: spd });
                            }}
                            className={`rounded-2xl border-2 px-2 py-2.5 text-center transition active:scale-95 ${
                              active
                                ? "border-amberwarm-400 bg-amberwarm-400 text-espresso"
                                : "border-white/15 bg-white/[0.06] text-oat-100"
                            }`}
                          >
                            <div className="text-xs font-black">{meta.label}</div>
                            <div
                              className={`text-[10px] font-bold ${
                                active ? "text-espresso/80" : "text-oat-300"
                              }`}
                            >
                              {meta.drawSec}s
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-pressed={publicState.dynamicTimer}
                    onClick={() => {
                      soundEngine.playBrushClick();
                      sendAction({
                        type: "UPDATE_SETTINGS",
                        dynamicTimer: !publicState.dynamicTimer,
                      });
                    }}
                    className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                      publicState.dynamicTimer
                        ? "border-sage-400/60 bg-sage-500/20 text-sage-100"
                        : "border-white/15 bg-white/[0.05] text-oat-300"
                    }`}
                  >
                    <span>Dynamic Sprint Timer</span>
                    <span className="rounded-full bg-black/30 px-2.5 py-0.5 text-[10px] font-black uppercase">
                      {publicState.dynamicTimer ? "ON" : "OFF"}
                    </span>
                  </button>
                </>
              ) : (
                <div className="my-auto flex flex-col gap-3">
                  <TvWatchBanner
                    title="Host is setting up..."
                    subtitle="Watch the TV for mode & rules!"
                  />
                  <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3 text-center">
                    <div className="text-[10px] font-black uppercase tracking-wider text-purple-200">
                      Current Selection
                    </div>
                    <div className="mt-1 font-display text-base font-bold text-white">
                      {modeMeta.name} · {SKETCH_SPEED_META[publicState.speed].label}
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-oat-300">
                      {modeMeta.tagline}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. ACTIVE ROUND — SUBMITTED WAITING STATE */}
          {publicState.phase === "ROUND" && privateState?.hasSubmitted && (
            <div className="my-auto flex flex-col items-center gap-4">
              <TvWatchBanner
                title={isDrawingRound ? "Masterpiece Sent! ✓" : "Submitted! ✓"}
                subtitle={
                  isDrawingRound
                    ? "Watch the TV while others finish drawing."
                    : "Eyes on the TV while others finish..."
                }
              />
              <div className="rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-2 text-center text-xs font-extrabold text-oat-200">
                {publicState.submittedPlayerIds.length} of {publicState.playerCount} artists done
                {timerMode === "dynamic_sprint" ? ` · Sprint: ${remainingSec}s left!` : ""}
              </div>
              {privateState.mySubmission?.text && (
                <div className="w-full rounded-2xl border border-amberwarm-400/35 bg-amberwarm-400/10 px-4 py-3 text-center font-display text-base font-bold text-amberwarm-100">
                  “{privateState.mySubmission.text}”
                </div>
              )}
            </div>
          )}

          {/* 3. ACTIVE ROUND — WRITE / GUESS PHASE */}
          {publicState.phase === "ROUND" &&
            !privateState?.hasSubmitted &&
            privateState?.roundKind &&
            !isDrawingRound && (
              <div className="flex flex-1 flex-col justify-center gap-4">
                <div className="text-center">
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-400/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-purple-200">
                    <Sparkles className="h-3.5 w-3.5" />
                    {currentRound?.label ?? (privateState.roundKind === "WRITE" ? "Write Prompt" : "Guess Sketch")}
                  </span>
                  <h2 className="mt-2 font-display text-2xl font-bold text-white">
                    {privateState.roundKind === "WRITE"
                      ? "Write a Wild Prompt!"
                      : "What Did They Draw?"}
                  </h2>
                </div>

                {/* Show previous drawing ONLY when guessing a drawing */}
                {privateState.roundKind === "GUESS" && privateState.drawingToView && (
                  <div className="rounded-2xl border-2 border-amberwarm-400/50 bg-[#EFE3CF] p-2 shadow-lg">
                    <SketchDrawingPreview
                      drawing={privateState.drawingToView}
                      label="Drawing to guess"
                    />
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (textDraft.trim().length > 0) {
                      sendAction({ type: "SUBMIT_TEXT", text: textDraft.trim() });
                    }
                  }}
                  className="flex flex-col gap-3"
                >
                  <div>
                    <label htmlFor="sr-controller-input" className="sr-only">
                      {privateState.roundKind === "WRITE" ? "Enter prompt" : "Enter guess"}
                    </label>
                    <input
                      id="sr-controller-input"
                      type="text"
                      value={textDraft}
                      onChange={(e) => setTextDraft(e.target.value)}
                      maxLength={SKETCH_MAX_PROMPT_LENGTH}
                      autoFocus
                      placeholder={
                        privateState.roundKind === "WRITE"
                          ? "e.g., A pirate raccoon making espresso..."
                          : "Type your best guess..."
                      }
                      className="w-full select-text rounded-2xl border-2 border-amberwarm-400/50 bg-white px-4 py-4 text-lg font-bold text-espresso shadow-inner outline-none focus:border-amberwarm-400"
                    />
                    <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] font-bold text-oat-300">
                      <span>
                        {privateState.roundKind === "WRITE"
                          ? "Be funny & drawable!"
                          : "Wild misreads make the best reveals!"}
                      </span>
                      <span className="font-mono">
                        {textDraft.trim().length}/{SKETCH_MAX_PROMPT_LENGTH}
                      </span>
                    </div>
                  </div>

                  {privateState.roundKind === "WRITE" && (
                    <button
                      type="button"
                      onClick={handleInspireMe}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-amberwarm-400/60 bg-amberwarm-400/15 px-4 py-3 font-display text-sm font-bold text-amberwarm-200 transition active:scale-[0.98] hover:bg-amberwarm-400/25"
                    >
                      <Dices className="h-5 w-5" />
                      Inspire Me! (Random Prompt)
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={textDraft.trim().length === 0}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 px-5 py-4 font-display text-xl font-black uppercase tracking-wide text-white shadow-lg transition active:scale-[0.98] hover:bg-sage-600 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-oat-300/50"
                  >
                    <CheckCircle2 className="h-6 w-6" />
                    SUBMIT
                  </button>
                </form>
              </div>
            )}

          {/* 4. ACTIVE ROUND — DRAWING PHASE (100% of phone screen!) */}
          {isDrawingPhase && (
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain bg-oat-100 p-2 text-espresso">
              {/* Compact Prompt Banner at Top */}
              <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border-2 border-amberwarm-400 bg-amberwarm-100/90 px-3 py-2 shadow-sm">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-black uppercase tracking-wider text-terracotta-700">
                    {currentRound?.label ?? "Draw This"}
                  </div>
                  <div className="font-display text-sm font-bold leading-snug text-espresso sm:text-base">
                    {privateState?.roundKind === "DRAW" && privateState.promptToDraw
                      ? `“${privateState.promptToDraw}”`
                      : privateState?.roundKind === "REDRAW"
                        ? "Redraw the reference sketch!"
                        : privateState?.roundKind === "DRAW_COMPLEMENT"
                          ? "Complete & twist this doodle!"
                          : privateState?.roundKind === "DRAW_STARTER"
                            ? privateState.inspirationHint ?? "Draw a starter squiggle!"
                            : privateState?.roundKind === "ANIMATE_FRAME"
                              ? publicState.roundIndex === 0
                                ? privateState.inspirationHint ?? "Draw Frame 1!"
                                : "Follow the ghost & draw the next frame!"
                              : currentRound?.shortHint ?? "Draw!"}
                  </div>
                </div>

                {privateState?.roundKind === "REDRAW" && privateState.drawingToView && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowRedrawReference((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-xl border border-oat-300 bg-white px-2 py-1 text-[11px] font-extrabold text-espresso"
                    >
                      {showRedrawReference ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" /> Hide
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" /> Ref
                        </>
                      )}
                    </button>
                    {showRedrawReference && (
                      <div className="w-24 shrink-0">
                        <SketchDrawingPreview
                          drawing={privateState.drawingToView}
                          label="Reference sketch"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <SketchRelayCanvas
                key={`${publicState.roundIndex}:${privateState?.assignedBookId ?? "none"}`}
                baseDrawing={privateState?.baseDrawing ?? null}
                onionSkinDrawing={privateState?.onionSkinDrawing ?? null}
                defaultOnionSkinOn={privateState?.roundKind === "ANIMATE_FRAME"}
                disabled={Boolean(privateState?.hasSubmitted)}
                submitLabel="DONE! SUBMIT"
                onDrawingChange={handleCanvasDrawingChange}
                onSubmit={(drawing) => sendAction({ type: "SUBMIT_DRAWING", drawing })}
              />
            </div>
          )}

          {/* 5. SHOWCASE / REVEAL PHASE — JACKBOX REACTION REMOTE (Album hidden on phone!) */}
          {publicState.phase === "SHOWCASE" && (
            <div className="flex flex-1 flex-col justify-between gap-4 py-1">
              {/* Current Album & Step Indicator */}
              <div className="rounded-3xl border border-purple-300/30 bg-purple-950/40 px-4 py-4 text-center">
                <div className="text-[11px] font-black uppercase tracking-wider text-amberwarm-300">
                  Eyes on the TV · Album {publicState.showcaseBookIndex + 1}/{publicState.books.length}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {activeBook
                    ? publicState.mode === "animation"
                      ? `${activeBook.ownerName}'s Flipbook`
                      : `${activeBook.ownerName}'s Chain · Step ${currentShowcaseStepIdx + 1}/${showcaseEntries.length}`
                    : "Gallery Showcase"}
                </h2>
                {currentShowcaseEntry && (
                  <p className="mt-1 text-xs font-bold text-purple-200">
                    {roundKindBadge(currentShowcaseEntry.roundKind)} by{" "}
                    <span className="text-white">{currentShowcaseEntry.authorName}</span>
                  </p>
                )}
              </div>

              {/* Giant Tactile 2x2 Emoji Reaction Pad */}
              <div className="my-auto space-y-2.5">
                <div className="text-center text-xs font-black uppercase tracking-wider text-oat-300">
                  Tap to React on the TV!
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {SKETCH_REACTION_EMOJIS.map((emoji) => {
                    const voters = currentShowcaseEntry?.reactions[emoji] ?? [];
                    const iReacted = voters.includes(myUserId);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        disabled={!activeBook || !currentShowcaseEntry}
                        aria-pressed={iReacted}
                        onClick={() => {
                          if (activeBook && currentShowcaseEntry) {
                            handleToggleReaction(activeBook.id, currentShowcaseEntry.id, emoji);
                          }
                        }}
                        className={`flex min-h-[104px] flex-col items-center justify-center gap-1 rounded-3xl border-2 p-3 transition active:scale-95 disabled:opacity-40 ${
                          iReacted
                            ? "border-amberwarm-400 bg-amberwarm-400/25 text-white shadow-[0_0_20px_rgba(242,183,73,0.35)]"
                            : "border-white/15 bg-white/[0.07] text-oat-100 hover:bg-white/[0.13]"
                        }`}
                      >
                        <span className="text-4xl leading-none">{emoji}</span>
                        <span className="text-xs font-extrabold">{SKETCH_REACTION_LABELS[emoji]}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-black ${
                            iReacted
                              ? "bg-amberwarm-400 text-espresso"
                              : "bg-black/35 text-oat-200"
                          }`}
                        >
                          {voters.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isHost && (
                <p className="text-center text-xs font-semibold text-oat-300">
                  Watch the big reveal together on the TV! Host advances each step.
                </p>
              )}
            </div>
          )}
        </TvControllerShell>
      </>
    );
  }

  const renderHeaderPhaseBadge = () => {
    if (publicState.phase === "SETUP") return "Studio Setup";
    if (publicState.phase === "SHOWCASE") {
      return `Album ${publicState.showcaseBookIndex + 1}/${publicState.books.length}`;
    }
    if (publicState.phase === "FINISHED") return "Gallery Finale";
    return `Round ${publicState.roundIndex + 1}/${publicState.totalRounds} · ${currentRound?.label ?? ""}`;
  };

  const renderReactionBar = (bookId: string, entry: SketchEntry) => (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {SKETCH_REACTION_EMOJIS.map((emoji) => {
        const voters = entry.reactions[emoji] ?? [];
        const iReacted = voters.includes(myUserId);
        return (
          <button
            key={emoji}
            type="button"
            disabled={isSpectator}
            aria-label={`React ${SKETCH_REACTION_LABELS[emoji]} (${voters.length})`}
            aria-pressed={iReacted}
            title={SKETCH_REACTION_LABELS[emoji]}
            onClick={() => handleToggleReaction(bookId, entry.id, emoji)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-extrabold transition ${
              iReacted
                ? "border-amberwarm-600 bg-amberwarm-100 text-espresso shadow-sm"
                : "border-oat-300 bg-white text-espresso-soft hover:bg-oat-100"
            }`}
          >
            <span>{emoji}</span>
            <span className="font-mono text-[11px]">{voters.length}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-oat-100 text-espresso">
      {disconnected && (
        <ConnectionLost
          retry={() => {
            setDisconnected(false);
            setPublicState(null);
            setRetryCount((c) => c + 1);
          }}
          leave={() => onExitGame({ finished: false })}
        />
      )}

      {/* ================= TOP COZY STUDIO TOOLBAR ================= */}
      <header data-game="sketch-relay"
        data-tour="sr-header"
        className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-[#CBB394] bg-gradient-to-r from-[#3B2B26] via-[#4A3630] to-[#3B2B26] px-3 py-2 text-oat-50 shadow-md short:flex-nowrap short:gap-1.5 short:px-2.5 short:py-1"
      >
        {/* Left: Game Brand + Mode & Round Progress */}
        <div className="flex min-w-0 items-center gap-2 short:gap-1.5">
          <div className="flex items-center gap-1.5">
            <GameStamp slug="sketch-relay" />
            <span className="whitespace-nowrap font-display text-sm font-bold tracking-tight text-[#FDE68A] sm:text-base short:text-xs">
              Draw Chain
            </span>
          </div>
          <span className="hidden items-center gap-1 whitespace-nowrap rounded-full border border-amberwarm-400/50 bg-amberwarm-400/15 px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#FDE68A] sm:inline-flex short:hidden">
            {modeIcon(publicState.mode)}
            {modeMeta.name}
          </span>
          <span className="truncate rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-extrabold text-oat-50 short:px-2 short:text-[10px]">
            {renderHeaderPhaseBadge()}
          </span>
        </div>

        {/* Center: Live Player Done Dots (during ROUND) */}
        {publicState.phase === "ROUND" && (
          <div className="hidden items-center gap-1.5 rounded-xl border border-white/15 bg-black/25 px-2.5 py-1 md:flex">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-oat-200">
              Done {publicState.submittedPlayerIds.length}/{publicState.playerCount}
            </span>
            <div className="flex items-center gap-1">
              {publicState.players.map((p) => (
                <span
                  key={p.userId}
                  title={`${p.displayName}: ${p.hasSubmitted ? "Done ✓" : "Working..."}`}
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-black transition ${
                    p.hasSubmitted
                      ? "bg-sage-500 text-white ring-1 ring-emerald-200"
                      : "bg-white/15 text-oat-200"
                  }`}
                >
                  {p.hasSubmitted ? <Check className="h-3 w-3 stroke-[3]" /> : shortInitials(p.displayName).slice(0, 1)}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Right: Dynamic/Fixed Clock + Utility Controls */}
        <div className="flex shrink-0 items-center gap-1.5 short:gap-1">
          {publicState.phase === "ROUND" && (
            <span
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1 font-mono text-[11px] font-extrabold short:px-2 short:py-0.5 short:text-[10px] ${
                timerMode === "dynamic_waiting"
                  ? "border border-sage-300/60 bg-sage-700/75 text-emerald-100"
                  : remainingSec <= 10
                    ? "animate-pulse bg-rose-600 text-white"
                    : timerMode === "dynamic_sprint"
                      ? "bg-terracotta-500 text-white"
                      : "bg-white/15 text-oat-50"
              }`}
              title={
                timerMode === "dynamic_waiting"
                  ? `Dynamic Timer: countdown starts once ${publicState.majorityThreshold} players click DONE!`
                  : "Round Countdown"
              }
            >
              <Clock className="h-3.5 w-3.5" />
              {timerMode === "dynamic_waiting"
                ? `Dynamic (${publicState.submittedPlayerIds.length}/${publicState.majorityThreshold})`
                : `${remainingSec}s`}
            </span>
          )}

          {!tvMode && (
            <>
              <button
                type="button"
                aria-label="Rules and How to Play"
                onClick={onOpenTutorial}
                title="Rules & Studio Guide"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-white/20 short:px-1.5 short:py-0.5"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#FDE68A]" />
                <span className="hidden md:inline short:hidden">Rules</span>
              </button>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? "Mute Sound" : "Unmute Sound"}
                title={soundEnabled ? "Mute Sound" : "Unmute Sound"}
                className="rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20 short:p-1"
              >
                {soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-rose-300" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setChatOpen((v) => !v)}
                aria-label="Toggle Studio Chat"
                title="Studio Table Chat"
                className="relative rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20 short:p-1"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {unreadChat > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amberwarm-400 text-[9px] font-black text-espresso">
                    {unreadChat}
                  </span>
                )}
              </button>

              <VoiceChatDock />
              <LeaveMatchButton
                type="button"
                active={!isSpectator && !isFinished}
                practice={tutorialMode}
                onLeave={() => onExitGame({ finished: isFinished })}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-white/15 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-rose-600/85 short:px-1.5 short:py-0.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline short:hidden">Café</span>
              </LeaveMatchButton>
            </>
          )}
        </div>
      </header>

      {/* Opaque Action Toast (Zero bleed-through!) */}
      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-2xl border-2 border-amberwarm-400 bg-[#3B2B26] px-4 py-2 text-xs font-extrabold text-[#FDE68A] shadow-cozy"
        >
          {actionToast}
        </div>
      )}

      {/* ================= MAIN RESPONSIVE WORKSPACE ================= */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden bg-gradient-to-b from-oat-100 via-oat-100 to-oat-200/80 p-2.5 sm:p-4 short:p-2">
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 short:gap-2">
          {/* ========================================================== */}
          {/* VIEW 1: STUDIO SETUP (Upgraded Preset-First Mode Picker!)   */}
          {/* ========================================================== */}
          {publicState.phase === "SETUP" && (
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
              {/* Left: Preset-First 5-Mode Picker (Always-visible subtitles — Fixes Flaw #1!) */}
              <section
                data-tour="sr-prompt" data-paper="sketchbook"
                className="flex-1 rounded-3xl border-2 border-oat-300 bg-oat-50 p-4 shadow-cozy sm:p-5 short:p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-espresso sm:text-xl short:text-base">
                      Choose a drawing mode
                    </h2>
                    <p className="text-xs font-semibold text-espresso-soft">
                      Pick a mode to see how the sketchbook travels around your table.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sage-300 bg-sage-100 px-3 py-1 text-xs font-extrabold text-sage-700">
                    <Timer className="h-3.5 w-3.5" />
                    Est. {publicState.estimatedMinutes.min}–{publicState.estimatedMinutes.max} min
                  </span>
                </div>

                {/* 5 Curated Preset Cards */}
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {SKETCH_MODE_ORDER.map((modeId) => {
                    const preset = SKETCH_MODE_PRESETS[modeId];
                    const selected = publicState.mode === modeId;
                    const est = estimateMatchMinutes(modeId, publicState.speed, publicState.playerCount);
                    return (
                      <button
                        key={modeId}
                        type="button"
                        disabled={!isHost}
                        aria-pressed={selected}
                        onClick={() => {
                          soundEngine.playBrushClick();
                          sendAction({ type: "UPDATE_SETTINGS", mode: modeId });
                        }}
                        className={`flex flex-col justify-between rounded-2xl border-2 p-3 text-left transition ${
                          selected
                            ? "border-espresso bg-amberwarm-100/90 shadow-sm ring-2 ring-amberwarm-400/60"
                            : "border-oat-300 bg-white hover:border-amberwarm-400 hover:bg-oat-100/70"
                        } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-espresso">
                              <span
                                className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                                  selected
                                    ? "bg-espresso text-[#FDE68A]"
                                    : "bg-oat-200 text-espresso"
                                }`}
                              >
                                {modeIcon(modeId)}
                              </span>
                              {preset.name}
                            </span>
                            <span className="rounded-full bg-oat-200 px-2 py-0.5 text-[10px] font-extrabold text-espresso-soft">
                              {preset.badge}
                            </span>
                          </div>
                          {/* Always-visible 1-line subtitle (Never hover-only!) */}
                          <p className="mt-1.5 text-xs font-semibold leading-snug text-espresso-soft">
                            {preset.tagline}
                          </p>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-oat-200 pt-2">
                          <div className="flex flex-wrap items-center gap-1">
                            {preset.flowLabels.map((lbl, idx) => (
                              <span
                                key={idx}
                                className="rounded-md bg-oat-100 px-1.5 py-0.5 text-[10px] font-bold text-espresso"
                              >
                                {lbl}
                              </span>
                            ))}
                          </div>
                          <span className="text-[10.5px] font-extrabold text-sage-700">
                            ~{est.min}–{est.max}m
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Mode Summary + Custom Speed Pills + Dynamic Timer Toggle */}
                <div className="mt-4 rounded-2xl border-2 border-oat-300 bg-white p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sage-700">
                        <Sparkles className="h-3.5 w-3.5" />
                        Selected: {modeMeta.name} ({publicState.totalRounds} Rounds)
                      </div>
                      <p className="mt-1 text-xs font-semibold text-espresso-soft">
                        {modeMeta.summary}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {/* Speed Pills (Zero native select carets — Fixes Flaw #4!) */}
                    <div>
                      <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-espresso-muted">
                        Drawing Pace
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(["fast", "normal", "relaxed"] as SketchSpeed[]).map((spd) => {
                          const meta = SKETCH_SPEED_META[spd];
                          const active = publicState.speed === spd;
                          return (
                            <button
                              key={spd}
                              type="button"
                              disabled={!isHost}
                              aria-pressed={active}
                              onClick={() => {
                                soundEngine.playBrushClick();
                                sendAction({ type: "UPDATE_SETTINGS", speed: spd });
                              }}
                              className={`rounded-xl border px-2 py-2 text-center transition ${
                                active
                                  ? "border-espresso bg-espresso text-oat-50 shadow-sm"
                                  : "border-oat-300 bg-oat-50 text-espresso hover:bg-oat-200"
                              }`}
                            >
                              <div className="text-xs font-extrabold">{meta.label}</div>
                              <div
                                className={`text-[9.5px] font-semibold ${
                                  active ? "text-oat-200" : "text-espresso-muted"
                                }`}
                              >
                                {meta.drawSec}s
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Dynamic Timer Toggle Pill */}
                    <div>
                      <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-espresso-muted">
                        Dynamic Timer
                      </div>
                      <button
                        type="button"
                        disabled={!isHost}
                        aria-pressed={publicState.dynamicTimer}
                        onClick={() => {
                          soundEngine.playBrushClick();
                          sendAction({
                            type: "UPDATE_SETTINGS",
                            dynamicTimer: !publicState.dynamicTimer,
                          });
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left transition ${
                          publicState.dynamicTimer
                            ? "border-sage-500 bg-sage-100 text-sage-700"
                            : "border-oat-300 bg-oat-50 text-espresso-soft"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-extrabold">
                            {publicState.dynamicTimer ? "Dynamic Timer ON" : "Fixed Timer Mode"}
                          </div>
                          <div className="text-[10px] font-semibold">
                            {publicState.dynamicTimer
                              ? `Sprint starts once ${publicState.majorityThreshold}/${publicState.playerCount} click DONE!`
                              : "Fixed countdown from round start."}
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            publicState.dynamicTimer
                              ? "bg-sage-500 text-white"
                              : "bg-oat-300 text-espresso"
                          }`}
                        >
                          {publicState.dynamicTimer ? "ON" : "OFF"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Right: Artists Roster & Start Button (Full readable player names!) */}
              <aside className="flex w-full shrink-0 flex-col gap-3 rounded-3xl border-2 border-oat-300 bg-oat-50 p-4 shadow-cozy lg:w-72">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-espresso">
                    Artists at the Table ({publicState.playerCount})
                  </h3>
                  {spectatorCount > 0 && (
                    <span className="text-[10.5px] font-bold text-espresso-muted">
                      {spectatorCount} watching
                    </span>
                  )}
                </div>

                <ul className="space-y-2">
                  {publicState.players.map((p) => {
                    const isMe = p.userId === myUserId;
                    const isBotControlled = botControlledUserIds.includes(p.userId);
                    const isOffline =
                      !p.userId.startsWith("bot_") &&
                      onlineUserIds.length > 0 &&
                      !onlineUserIds.includes(p.userId);
                    return (
                      <li
                        key={p.userId}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-oat-300 bg-white px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            style={{ backgroundColor: p.avatarColor }}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white shadow-sm"
                          >
                            {shortInitials(p.displayName)}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold text-espresso">
                              {p.displayName}
                              {isMe && <span className="ml-1 text-sage-700">(You)</span>}
                            </div>
                            <div className="flex items-center gap-1 text-[10px] font-bold text-espresso-muted">
                              {p.isHost && (
                                <span className="inline-flex items-center gap-0.5 text-amberwarm-600">
                                  <Crown className="h-3 w-3" /> Host
                                </span>
                              )}
                              {p.userId.startsWith("bot_") && <span>Café Practice Bot</span>}
                              {isBotControlled && <span className="text-amberwarm-600">Auto-Bot</span>}
                              {isOffline && !isBotControlled && <span className="text-rose-600">Away</span>}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-auto border-t border-oat-200 pt-3">
                  {isHost ? (
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "START_GAME" })}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 px-4 py-3 font-display text-base font-bold text-white shadow-sm transition hover:bg-sage-700"
                    >
                      <Play className="h-5 w-5 fill-current" />
                      Start Sketching!
                    </button>
                  ) : (
                    <div className="rounded-2xl border border-oat-300 bg-oat-100 px-3 py-2.5 text-center text-xs font-bold text-espresso-soft">
                      Waiting for Host to start the studio...
                    </div>
                  )}
                </div>
              </aside>
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 2: ACTIVE ROUND (WRITE / GUESS / DRAW / ANIMATE)      */}
          {/* ========================================================== */}
          {publicState.phase === "ROUND" && currentRound && tvMode && (
            /* 10-FOOT LIVING ROOM WAITING STAGE (Zero private prompts or inputs!) */
            <div className="flex flex-1 flex-col justify-center gap-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-[#CBB394] bg-gradient-to-r from-[#3B2B26] via-[#4A3630] to-[#3B2B26] px-7 py-6 text-oat-50 shadow-cozy">
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-2 rounded-full border border-amberwarm-400/45 bg-amberwarm-400/15 px-3.5 py-1 text-xs font-black uppercase tracking-wider text-[#FDE68A]">
                    {modeIcon(publicState.mode)}
                    {modeMeta.name} · Round {publicState.roundIndex + 1} of {publicState.totalRounds}
                  </div>
                  <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
                    {currentRound.label}
                  </h1>
                  <p className="mt-1.5 text-base font-semibold text-oat-200 sm:text-lg">
                    {isDrawingRoundKind(currentRound.kind)
                      ? "Check your phone — sketch before the clock runs out!"
                      : "Check your phone — type your prompt or guess secretly!"}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <div
                    className={`flex items-center gap-2.5 rounded-3xl border-2 px-6 py-3 font-mono text-4xl font-black shadow-lg sm:text-6xl ${
                      timerMode === "dynamic_waiting"
                        ? "border-sage-300/60 bg-sage-700/80 text-emerald-100"
                        : remainingSec <= 10
                          ? "animate-pulse border-rose-300 bg-rose-600 text-white"
                          : timerMode === "dynamic_sprint"
                            ? "border-amberwarm-300 bg-terracotta-500 text-white"
                            : "border-amberwarm-400/40 bg-black/35 text-[#FDE68A]"
                    }`}
                  >
                    <Clock className="h-9 w-9 sm:h-11 sm:w-11" />
                    {timerMode === "dynamic_waiting"
                      ? `${publicState.submittedPlayerIds.length}/${publicState.majorityThreshold}`
                      : `${remainingSec}s`}
                  </div>
                  <span className="text-sm font-extrabold uppercase tracking-wider text-oat-200">
                    {timerMode === "dynamic_waiting"
                      ? "Dynamic Timer · Sprint starts at majority!"
                      : `${publicState.submittedPlayerIds.length} of ${publicState.playerCount} Done`}
                  </span>
                </div>
              </div>

              {/* Player Activity Cards Grid */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {publicState.players.map((p) => {
                  const activeVerb = isDrawingRoundKind(currentRound.kind)
                    ? "Drawing..."
                    : "Writing...";
                  return (
                    <div
                      key={p.userId}
                      className={`flex items-center gap-4 rounded-3xl border-2 p-4 shadow-sm transition-all duration-300 ${
                        p.hasSubmitted
                          ? "border-sage-500 bg-sage-100 shadow-[0_0_24px_rgba(61,148,104,0.28)]"
                          : "border-oat-300 bg-oat-50"
                      }`}
                    >
                      <span
                        style={{ backgroundColor: p.avatarColor }}
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-black text-white shadow-md"
                      >
                        {p.hasSubmitted ? (
                          <Check className="h-8 w-8 stroke-[3]" />
                        ) : (
                          shortInitials(p.displayName)
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-display text-lg font-bold text-espresso sm:text-xl">
                          {p.displayName}
                        </div>
                        <div
                          className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-black uppercase tracking-wider ${
                            p.hasSubmitted
                              ? "bg-sage-500 text-white"
                              : "animate-pulse bg-amberwarm-100 text-amberwarm-700"
                          }`}
                        >
                          {p.hasSubmitted ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Done ✓
                            </>
                          ) : (
                            <>
                              <Pencil className="h-3.5 w-3.5" /> {activeVerb}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {publicState.phase === "ROUND" && currentRound && !tvMode && (
            <div className="flex min-h-0 flex-1 flex-col gap-2.5">
              {/* Spectator Banner */}
              {isSpectator ? (
                <div className="rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
                  <Palette className="mx-auto h-10 w-10 text-terracotta-500" />
                  <h2 className="mt-2 font-display text-lg font-bold text-espresso">
                    Artists Are Busy Sketching ({currentRound.label})!
                  </h2>
                  <p className="mt-1 text-xs font-semibold text-espresso-soft">
                    {publicState.submittedPlayerIds.length} of {publicState.playerCount} artists
                    have locked in their page. Every sketchbook unveils together in the Album Showcase!
                  </p>
                </div>
              ) : privateState?.hasSubmitted ? (
                /* Locked-In Waiting Screen */
                <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-3 rounded-3xl border-2 border-sage-300 bg-oat-50 p-5 text-center shadow-cozy">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-100 text-sage-700">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Page Locked In!
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-espresso-soft">
                      {publicState.submittedPlayerIds.length} of {publicState.playerCount} artists
                      done ·{" "}
                      {timerMode === "dynamic_sprint"
                        ? `Dynamic sprint: ${remainingSec}s left!`
                        : "Waiting for the rest of the café table..."}
                    </p>
                  </div>

                  {/* Readable Player Completion Chips */}
                  <div className="flex flex-wrap justify-center gap-2">
                    {publicState.players.map((p) => (
                      <span
                        key={p.userId}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${
                          p.hasSubmitted
                            ? "border-sage-300 bg-sage-100 text-sage-700"
                            : "border-oat-300 bg-white text-espresso-muted"
                        }`}
                      >
                        <span
                          style={{ backgroundColor: p.avatarColor }}
                          className="h-2.5 w-2.5 rounded-full"
                        />
                        {p.displayName}
                        {p.hasSubmitted ? " ✓" : " ..."}
                      </span>
                    ))}
                  </div>

                  {/* Preview of what the player just submitted */}
                  {privateState.mySubmission?.text && (
                    <div className="w-full rounded-2xl border border-oat-300 bg-amberwarm-100/70 px-4 py-3 text-sm font-bold text-espresso">
                      “{privateState.mySubmission.text}”
                    </div>
                  )}
                  {privateState.mySubmission?.drawing && (
                    <div className="w-full max-w-md">
                      <SketchDrawingPreview
                        drawing={privateState.mySubmission.drawing}
                        label="Your submitted sketch"
                      />
                    </div>
                  )}
                </div>
              ) : privateState?.roundKind && !isDrawingRoundKind(privateState.roundKind) ? (
                /* ---------- WRITE / GUESS VIEW ---------- */
                <section
                  data-tour="sr-prompt"
                  className="mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-3xl border-2 border-[#CBB394] bg-oat-50 p-4 shadow-cozy sm:p-6 short:p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amberwarm-100 px-2.5 py-0.5 text-[10.5px] font-extrabold text-amberwarm-600">
                        <Sparkles className="h-3 w-3" />
                        Round {publicState.roundIndex + 1}/{publicState.totalRounds} ·{" "}
                        {currentRound.label}
                      </span>
                      <h2 className="mt-1 font-display text-lg font-bold text-espresso sm:text-xl short:text-base">
                        {privateState.roundKind === "WRITE"
                          ? "Write a Wacky Prompt to Kick Off Your Book!"
                          : "What On Earth Did They Draw?"}
                      </h2>
                      <p className="text-xs font-semibold text-espresso-soft">
                        {currentRound.shortHint}
                      </p>
                    </div>
                  </div>

                  {/* In GUESS round: show the crisp previous drawing! */}
                  {privateState.roundKind === "GUESS" && privateState.drawingToView && (
                    <div className="rounded-2xl border-2 border-[#D4BC9B] bg-[#EFE3CF] p-2">
                      <SketchDrawingPreview
                        drawing={privateState.drawingToView}
                        label="Drawing to guess"
                      />
                    </div>
                  )}

                  {/* Prompt / Guess Input Form + "Inspire Me" Button */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (textDraft.trim().length > 0) {
                        sendAction({ type: "SUBMIT_TEXT", text: textDraft.trim() });
                      }
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <label htmlFor="sr-prompt-input" className="sr-only">
                        {privateState.roundKind === "WRITE"
                          ? "Enter your drawing prompt"
                          : "Enter your guess"}
                      </label>
                      <input
                        id="sr-prompt-input"
                        type="text"
                        value={textDraft}
                        onChange={(e) => setTextDraft(e.target.value)}
                        maxLength={SKETCH_MAX_PROMPT_LENGTH}
                        autoFocus
                        placeholder={
                          privateState.roundKind === "WRITE"
                            ? "e.g., A grumpy cat drinking an iced latte..."
                            : "Type your best guess of this drawing..."
                        }
                        className="w-full rounded-2xl border-2 border-oat-300 bg-white px-4 py-3 text-sm font-bold text-espresso outline-none transition focus:border-espresso sm:text-base"
                      />
                      <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-espresso-muted">
                        <span>
                          {privateState.roundKind === "WRITE"
                            ? "Tip: Combine a fun character + silly action!"
                            : "Best guesses (and hilarious misreads) win Plot Twist Master!"}
                        </span>
                        <span className="font-mono">
                          {textDraft.trim().length}/{SKETCH_MAX_PROMPT_LENGTH}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleInspireMe}
                        className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-amberwarm-400 bg-amberwarm-100 px-4 py-2 text-xs font-extrabold text-espresso transition hover:bg-amberwarm-400/50"
                      >
                        <Dices className="h-4 w-4" />
                        Inspire Me!
                      </button>

                      <button
                        type="submit"
                        disabled={textDraft.trim().length === 0}
                        className="inline-flex items-center gap-1.5 rounded-2xl bg-sage-500 px-6 py-2.5 font-display text-sm font-bold text-white shadow-sm transition hover:bg-sage-700 disabled:cursor-not-allowed disabled:bg-oat-300 disabled:text-espresso-muted"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        DONE!
                      </button>
                    </div>
                  </form>
                </section>
              ) : (
                /* ---------- DRAWING STUDIO VIEW ---------- */
                <div className="flex min-h-0 flex-1 flex-col gap-2">
                  {/* Top Prompt / Reference Banner */}
                  <div
                    data-tour="sr-prompt"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-oat-300 bg-oat-50 px-3.5 py-2 shadow-sm short:px-2.5 short:py-1.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-terracotta-700">
                        <span>{currentRound.label}</span>
                        {publicState.mode === "knockoff" &&
                          privateState?.roundKind === "REDRAW" && (
                            <span className="rounded-full bg-terracotta-100 px-2 py-0.5 text-[9.5px] text-terracotta-700">
                              ⚡ Faster Clock!
                            </span>
                          )}
                      </div>
                      <div className="mt-0.5 font-display text-base font-bold leading-snug text-espresso sm:text-lg short:text-sm">
                        {privateState?.roundKind === "DRAW" && privateState.promptToDraw
                          ? `“${privateState.promptToDraw}”`
                          : privateState?.roundKind === "REDRAW"
                            ? "Redraw the reference sketch below before time runs out!"
                            : privateState?.roundKind === "DRAW_COMPLEMENT"
                              ? "Draw ON TOP of this canvas to complete & twist the doodle!"
                              : privateState?.roundKind === "DRAW_STARTER"
                                ? privateState.inspirationHint ?? "Draw a playful starter squiggle!"
                                : privateState?.roundKind === "ANIMATE_FRAME"
                                  ? publicState.roundIndex === 0
                                    ? privateState.inspirationHint ??
                                      "Draw Frame 1 of your looping Flipbook!"
                                    : "Follow the faint Onion-Skin ghost & animate the next motion step!"
                                  : currentRound.shortHint}
                      </div>
                    </div>

                    {/* For REDRAW rounds: compact toggleable reference thumbnail! */}
                    {privateState?.roundKind === "REDRAW" && privateState.drawingToView && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRedrawReference((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-xl border border-oat-300 bg-white px-2.5 py-1 text-xs font-extrabold text-espresso hover:bg-oat-100"
                        >
                          {showRedrawReference ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" /> Hide Ref
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" /> Show Ref
                            </>
                          )}
                        </button>
                        {showRedrawReference && (
                          <div className="w-32 shrink-0 sm:w-44">
                            <SketchDrawingPreview
                              drawing={privateState.drawingToView}
                              label="Reference sketch to redraw"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Spiral Sketchbook Drawing Studio */}
                  <SketchRelayCanvas
                    key={`${publicState.roundIndex}:${privateState?.assignedBookId ?? "none"}`}
                    baseDrawing={privateState?.baseDrawing ?? null}
                    onionSkinDrawing={privateState?.onionSkinDrawing ?? null}
                    defaultOnionSkinOn={privateState?.roundKind === "ANIMATE_FRAME"}
                    disabled={Boolean(privateState?.hasSubmitted)}
                    submitLabel="Submit drawing"
                    onDrawingChange={handleCanvasDrawingChange}
                    onSubmit={(drawing) => sendAction({ type: "SUBMIT_DRAWING", drawing })}
                  />
                </div>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 3: ALBUM SHOWCASE & FLIPBOOK THEATER (SHOWCASE / END) */}
          {/* ========================================================== */}
          {publicState.phase === "SHOWCASE" && tvMode && activeBook && (
            /* 10-FOOT LIVING ROOM THEATER REVEAL */
            <div className="relative flex min-h-0 flex-1 flex-col gap-3">
              {/* Floating Reaction Bursts */}
              <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
                {floatingReactions.map((r) => (
                  <div
                    key={r.id}
                    style={{ left: `${r.leftPct}%`, bottom: "14%" }}
                    className="animate-tt-chat-bubble fixed flex items-center gap-2 rounded-full border-2 border-amberwarm-400 bg-[#3B2B26]/95 px-4 py-2 text-oat-50 shadow-2xl"
                  >
                    <span className="text-3xl leading-none">{r.emoji}</span>
                    {r.authorName && (
                      <span className="text-sm font-extrabold text-[#FDE68A]">
                        {r.authorName}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {/* Clean Album Progress Ribbon */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-2 border-[#CBB394] bg-[#3B2B26] px-6 py-3.5 text-oat-50 shadow-cozy">
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-amberwarm-400 px-3 py-1 text-xs font-black uppercase tracking-wider text-espresso">
                    Album {publicState.showcaseBookIndex + 1} / {publicState.books.length}
                  </span>
                  <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    {activeBook.ownerName}&apos;s {modeMeta.isFlipbook ? "Flipbook" : "Chain"}
                  </h2>
                </div>
                {publicState.mode !== "animation" && (
                  <div className="flex items-center gap-1.5">
                    {activeBook.entries.map((entry, idx) => {
                      const revealed = idx <= publicState.showcaseStepIndex;
                      const current = idx === publicState.showcaseStepIndex;
                      return (
                        <span
                          key={entry.id}
                          className={`rounded-full px-3 py-1 text-xs font-black transition ${
                            current
                              ? "bg-amberwarm-400 text-espresso ring-2 ring-white"
                              : revealed
                                ? "bg-sage-500/80 text-white"
                                : "bg-white/15 text-oat-300"
                          }`}
                        >
                          {idx + 1}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Main Giant Theater Stage */}
              {publicState.mode === "animation" ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-3xl border-2 border-[#CBB394] bg-oat-50 p-5 shadow-cozy">
                  <div className="w-full max-w-4xl rounded-3xl border-2 border-[#CBB394] bg-[#EFE3CF] p-3 shadow-md">
                    <SketchDrawingPreview
                      drawing={activeBook.entries[flipbookFrameIdx]?.drawing}
                      label={`Flipbook frame ${flipbookFrameIdx + 1}`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-4 text-lg font-extrabold text-espresso">
                    <span>
                      Frame {flipbookFrameIdx + 1}/{activeBook.entries.length} · by{" "}
                      <span className="text-terracotta-700">
                        {activeBook.entries[flipbookFrameIdx]?.authorName ?? "—"}
                      </span>
                    </span>
                    {activeBook.entries[flipbookFrameIdx] && (
                      <div className="flex items-center gap-2">
                        {SKETCH_REACTION_EMOJIS.map((emoji) => {
                          const count =
                            activeBook.entries[flipbookFrameIdx]!.reactions[emoji]?.length ?? 0;
                          if (count === 0) return null;
                          return (
                            <span
                              key={emoji}
                              className="inline-flex items-center gap-1 rounded-full border border-amberwarm-400 bg-amberwarm-100 px-3 py-1 text-base font-black text-espresso"
                            >
                              <span>{emoji}</span>
                              <span className="font-mono">{count}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                (() => {
                  const revealedEntries = activeBook.entries.slice(
                    0,
                    publicState.showcaseStepIndex + 1
                  );
                  const spotlightEntry = revealedEntries[revealedEntries.length - 1];
                  const spotlightAuthor = spotlightEntry
                    ? publicState.players.find((p) => p.userId === spotlightEntry.authorId)
                    : null;

                  return (
                    <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-12">
                      {/* Left Chain Trail */}
                      <div className="hidden flex-col gap-2 overflow-y-auto rounded-3xl border-2 border-oat-300 bg-oat-50 p-3.5 shadow-sm lg:col-span-4 lg:flex">
                        <div className="text-xs font-black uppercase tracking-wider text-espresso-muted">
                          Chain So Far ({revealedEntries.length}/{activeBook.entries.length})
                        </div>
                        {revealedEntries.map((entry, idx) => {
                          const isCurrent = idx === revealedEntries.length - 1;
                          return (
                            <div
                              key={entry.id}
                              className={`rounded-2xl border-2 p-2.5 transition ${
                                isCurrent
                                  ? "border-espresso bg-amberwarm-100 shadow-sm"
                                  : "border-oat-200 bg-white opacity-85"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-espresso">
                                <span className="truncate">
                                  #{idx + 1} · {entry.authorName}
                                </span>
                                <span className="shrink-0 rounded-full bg-oat-200 px-2 py-0.5 text-[10px] text-espresso-soft">
                                  {roundKindBadge(entry.roundKind)}
                                </span>
                              </div>
                              {entry.text && (
                                <p className="mt-1 line-clamp-2 font-display text-sm font-bold text-espresso">
                                  “{entry.text}”
                                </p>
                              )}
                              {entry.drawing && (
                                <div className="mt-1.5 max-w-[160px]">
                                  <SketchDrawingPreview
                                    drawing={entry.drawing}
                                    label={`Step ${idx + 1} thumbnail`}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Right / Main Giant Spotlight Reveal */}
                      <div className="flex flex-col items-center justify-center gap-4 rounded-3xl border-2 border-[#CBB394] bg-oat-50 p-6 shadow-cozy lg:col-span-8">
                        {spotlightEntry && (
                          <>
                            <div className="flex items-center gap-3">
                              <span
                                style={{
                                  backgroundColor: spotlightAuthor?.avatarColor ?? "#3B2B26",
                                }}
                                className="flex h-11 w-11 items-center justify-center rounded-2xl text-sm font-black text-white shadow"
                              >
                                {shortInitials(spotlightEntry.authorName)}
                              </span>
                              <div>
                                <div className="text-xs font-black uppercase tracking-wider text-terracotta-700">
                                  Step {revealedEntries.length} of {activeBook.entries.length} ·{" "}
                                  {roundKindBadge(spotlightEntry.roundKind)}
                                </div>
                                <div className="font-display text-xl font-bold text-espresso">
                                  {spotlightEntry.authorName}
                                </div>
                              </div>
                            </div>

                            {spotlightEntry.text && (
                              <div className="w-full max-w-3xl rounded-3xl border-4 border-amberwarm-400 bg-amberwarm-100 px-8 py-10 text-center shadow-md">
                                <p className="font-display text-3xl font-bold leading-snug text-espresso sm:text-5xl">
                                  “{spotlightEntry.text}”
                                </p>
                              </div>
                            )}

                            {spotlightEntry.drawing && (
                              <div className="w-full max-w-3xl rounded-3xl border-4 border-[#D4BC9B] bg-[#EFE3CF] p-3 shadow-md">
                                <SketchDrawingPreview
                                  drawing={spotlightEntry.drawing}
                                  label={`Step ${revealedEntries.length} drawing by ${spotlightEntry.authorName}`}
                                />
                              </div>
                            )}

                            {/* Live Reaction Tally Row */}
                            <div className="flex flex-wrap items-center justify-center gap-3">
                              {SKETCH_REACTION_EMOJIS.map((emoji) => {
                                const count = spotlightEntry.reactions[emoji]?.length ?? 0;
                                return (
                                  <span
                                    key={emoji}
                                    className={`inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-lg font-black transition ${
                                      count > 0
                                        ? "border-amberwarm-500 bg-amberwarm-100 text-espresso shadow-sm"
                                        : "border-oat-300 bg-white/80 text-espresso-muted opacity-60"
                                    }`}
                                  >
                                    <span className="text-2xl leading-none">{emoji}</span>
                                    <span className="font-mono">{count}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {((publicState.phase === "SHOWCASE" && !tvMode) || publicState.phase === "FINISHED") && (
            <div className="flex flex-col gap-3">
              {/* Superlative Awards Strip when Finished */}
              {isFinished && publicState.awards.length > 0 && (
                <section className="rounded-3xl border-2 border-amberwarm-400 bg-gradient-to-r from-amberwarm-100 via-oat-50 to-sage-100 p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-espresso sm:text-lg">
                      <Award className="h-5 w-5 text-amberwarm-600" />
                      Café Superlative Awards
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowVictoryModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-espresso px-3.5 py-1.5 text-xs font-extrabold text-[#FDE68A] hover:brightness-110"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      Standings &amp; Rematch
                    </button>
                  </div>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {publicState.awards.map((aw) => (
                      <div
                        key={aw.id}
                        className="rounded-2xl border border-oat-300 bg-white p-3 shadow-sm"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-amberwarm-600">
                          <span className="text-base">{aw.emoji}</span>
                          {aw.title}
                        </div>
                        <div className="mt-0.5 font-display text-sm font-bold text-espresso">
                          {aw.winnerName}
                        </div>
                        <p className="mt-0.5 text-[11px] font-semibold text-espresso-soft">
                          {aw.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Album Selector Tabs (Full readable player names!) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {publicState.books.map((book, idx) => {
                  const active = idx === activeBookIdx;
                  const canJump = isFinished || isHost;
                  return (
                    <button
                      key={book.id}
                      type="button"
                      disabled={!canJump}
                      onClick={() => {
                        if (isFinished) {
                          if (idx !== activeBookIdx) soundEngine.playPageTurn();
                          setFinishedBookIndex(idx);
                        } else if (isHost) {
                          sendAction({ type: "SHOWCASE_SELECT_BOOK", bookIndex: idx });
                        }
                      }}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-2xl border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                        active
                          ? "border-espresso bg-espresso text-[#FDE68A] shadow-sm"
                          : "border-oat-300 bg-oat-50 text-espresso hover:bg-white"
                      } ${canJump ? "cursor-pointer" : "cursor-default"}`}
                    >
                      <span>{book.ownerName}&apos;s Album</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          active ? "bg-white/20 text-white" : "bg-oat-200 text-espresso-soft"
                        }`}
                      >
                        {book.entries.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Main Album Theater Card */}
              <section
                data-tour="sr-album"
                className="rounded-3xl border-2 border-[#CBB394] bg-oat-50 p-4 shadow-cozy sm:p-5"
              >
                {activeBook && (
                  <>
                    {/* Album Top Controls Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-oat-200 pb-3">
                      <div>
                        <h3 className="font-display text-lg font-bold text-espresso">
                          {activeBook.ownerName}&apos;s {modeMeta.isFlipbook ? "Flipbook" : "Sketchbook"}
                        </h3>
                        <p className="text-xs font-semibold text-espresso-soft">
                          {publicState.phase === "SHOWCASE"
                            ? isHost
                              ? "You control the synchronized tour — reveal each page & collect live reactions!"
                              : "Synced with the Studio Host — tap emoji reactions below!"
                            : "Browse every album freely and export any comic strip PNG!"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* 1-Click Download Comic Strip PNG! */}
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playOrderClaim();
                            exportBookToComicStripPng(activeBook, modeMeta.name);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border-2 border-sage-500 bg-sage-100 px-3 py-1.5 text-xs font-extrabold text-sage-700 transition hover:bg-sage-500 hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download Comic Strip PNG
                        </button>

                        {/* Host Synchronized Showcase Controls */}
                        {publicState.phase === "SHOWCASE" && isHost && (
                          <>
                            <button
                              type="button"
                              aria-pressed={showcaseAutoAdvance}
                              onClick={() =>
                                roomRef.current?.send("game.showcaseAuto", {
                                  enabled: !showcaseAutoAdvance,
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition ${
                                showcaseAutoAdvance
                                  ? "border-amberwarm-600 bg-amberwarm-100 text-espresso"
                                  : "border-oat-300 bg-white text-espresso-soft hover:bg-oat-100"
                              }`}
                            >
                              {showcaseAutoAdvance ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                              Auto
                            </button>

                            <button
                              type="button"
                              disabled={
                                publicState.showcaseBookIndex === 0 &&
                                publicState.showcaseStepIndex === 0
                              }
                              onClick={() => sendAction({ type: "SHOWCASE_PREV" })}
                              aria-label="Previous Showcase step"
                              className="inline-flex items-center gap-1 rounded-xl border border-oat-300 bg-white px-2.5 py-1.5 text-xs font-extrabold text-espresso hover:bg-oat-100 disabled:opacity-40"
                            >
                              <ChevronLeft className="h-4 w-4" />
                              Back
                            </button>

                            <button
                              type="button"
                              onClick={() => sendAction({ type: "SHOWCASE_NEXT" })}
                              className="inline-flex items-center gap-1 rounded-xl bg-espresso px-3.5 py-1.5 text-xs font-extrabold text-[#FDE68A] shadow-sm hover:brightness-110"
                            >
                              {publicState.showcaseBookIndex === publicState.books.length - 1 &&
                              (publicState.mode === "animation" ||
                                publicState.showcaseStepIndex >= activeBook.entries.length - 1)
                                ? "Finish & Awards"
                                : "Next Reveal"}
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* FLIPBOOK STUDIO LOOPING ANIMATION PLAYER */}
                    {publicState.mode === "animation" ? (
                      <div className="mt-4 flex flex-col items-center gap-3">
                        <div className="w-full max-w-[740px] rounded-3xl border-2 border-[#CBB394] bg-[#EFE3CF] p-3 shadow-sm">
                          <SketchDrawingPreview
                            drawing={activeBook.entries[flipbookFrameIdx]?.drawing}
                            label={`Flipbook frame ${flipbookFrameIdx + 1} by ${activeBook.entries[flipbookFrameIdx]?.authorName ?? "artist"}`}
                          />
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playBrushClick();
                                  setFlipbookPlaying((p) => !p);
                                }}
                                className="inline-flex items-center gap-1 rounded-xl bg-espresso px-3 py-1.5 text-xs font-extrabold text-[#FDE68A]"
                              >
                                {flipbookPlaying ? (
                                  <>
                                    <Pause className="h-3.5 w-3.5" /> Pause
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3.5 w-3.5" /> Play Loop
                                  </>
                                )}
                              </button>

                              {/* FPS Speed Pills */}
                              <div className="flex items-center gap-1 rounded-xl border border-oat-300 bg-white p-0.5">
                                {([2, 4, 6] as const).map((fps) => (
                                  <button
                                    key={fps}
                                    type="button"
                                    aria-pressed={flipbookFps === fps}
                                    onClick={() => {
                                      soundEngine.playBrushClick();
                                      setFlipbookFps(fps);
                                    }}
                                    className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                                      flipbookFps === fps
                                        ? "bg-sage-500 text-white"
                                        : "text-espresso-soft hover:bg-oat-100"
                                    }`}
                                  >
                                    {fps} FPS
                                  </button>
                                ))}
                              </div>
                            </div>

                            <span className="text-xs font-extrabold text-espresso">
                              Frame {flipbookFrameIdx + 1}/{activeBook.entries.length} · by{" "}
                              <span className="text-terracotta-700">
                                {activeBook.entries[flipbookFrameIdx]?.authorName ?? "—"}
                              </span>
                            </span>
                          </div>

                          {/* Clickable Frame Scrubber Dots */}
                          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                            {activeBook.entries.map((entry, fIdx) => (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => {
                                  soundEngine.playPageTurn();
                                  setFlipbookPlaying(false);
                                  setFlipbookFrameIdx(fIdx);
                                }}
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold transition ${
                                  fIdx === flipbookFrameIdx
                                    ? "bg-espresso text-[#FDE68A]"
                                    : "bg-white text-espresso-soft hover:bg-oat-100"
                                }`}
                              >
                                F{fIdx + 1} · {entry.authorName.split(" ")[0]}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Reactions on the currently playing frame */}
                        {activeBook.entries[flipbookFrameIdx] && (
                          <div className="text-center">
                            <div className="text-[11px] font-bold text-espresso-muted">
                              React to Frame {flipbookFrameIdx + 1} (by{" "}
                              {activeBook.entries[flipbookFrameIdx]!.authorName}):
                            </div>
                            <div className="flex justify-center">
                              {renderReactionBar(activeBook.id, activeBook.entries[flipbookFrameIdx]!)}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* STORY CHAIN REVEAL (Telephone / Knock-Off / Sandwich / Complement) */
                      <div className="mt-4 space-y-3">
                        {activeBook.entries
                          .slice(
                            0,
                            isFinished
                              ? activeBook.entries.length
                              : publicState.showcaseStepIndex + 1
                          )
                          .map((entry, idx) => {
                            const authorPlayer = publicState.players.find(
                              (p) => p.userId === entry.authorId
                            );
                            return (
                              <article
                                key={entry.id}
                                className={`rounded-2xl border-2 p-3.5 shadow-sm ${
                                  entry.text
                                    ? idx === 0
                                      ? "border-amberwarm-400 bg-amberwarm-100/75"
                                      : "border-sage-300 bg-sage-100/75"
                                    : "border-oat-300 bg-white"
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span
                                      style={{
                                        backgroundColor: authorPlayer?.avatarColor ?? "#3B2B26",
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-xl text-[11px] font-black text-white"
                                    >
                                      {shortInitials(entry.authorName)}
                                    </span>
                                    <span className="text-xs font-extrabold text-espresso">
                                      {entry.authorName}
                                    </span>
                                    <span className="rounded-full bg-oat-200 px-2 py-0.5 text-[10px] font-extrabold text-espresso-soft">
                                      Step {idx + 1} · {roundKindBadge(entry.roundKind)}
                                    </span>
                                  </div>
                                </div>

                                {entry.text && (
                                  <p className="mt-2 font-display text-base font-bold text-espresso sm:text-lg">
                                    “{entry.text}”
                                  </p>
                                )}

                                {entry.drawing && (
                                  <div className="mt-2.5 max-w-[660px]">
                                    <SketchDrawingPreview
                                      drawing={entry.drawing}
                                      label={`Step ${idx + 1} drawing by ${entry.authorName}`}
                                    />
                                  </div>
                                )}

                                {renderReactionBar(activeBook.id, entry)}
                              </article>
                            );
                          })}
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      {/* ================= OPAQUE STUDIO CHAT DRAWER (Fixes Flaw #3!) ================= */}
      {!tvMode && chatOpen && (
        <div className="fixed bottom-3 right-3 z-50 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border-2 border-espresso/30 bg-oat-50 shadow-cozy">
          <div className="flex items-center justify-between border-b border-oat-200 bg-espresso px-3.5 py-2 text-oat-50">
            <span className="font-display text-xs font-bold">Sketch Studio Chat</span>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setChatOpen(false)}
              className="rounded-lg p-1 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto bg-oat-50 p-3 text-xs">
            {chatMessages.length === 0 ? (
              <p className="text-center text-espresso-muted">
                Cheer on your fellow artists or tap a quick café reaction below!
              </p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="rounded-xl bg-white px-2.5 py-1.5 shadow-sm">
                  <span className="font-extrabold text-terracotta-700">{m.senderName}: </span>
                  <span className="text-espresso">{m.message}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-oat-200 bg-oat-100 px-2 py-1.5">
            {SKETCH_QUICK_LINES.slice(0, 4).map((line, idx) => (
              <button
                key={line}
                type="button"
                onClick={() => handleSendChat("", idx)}
                className="shrink-0 rounded-lg border border-oat-300 bg-white px-2 py-1 text-[10px] font-bold text-espresso hover:bg-amberwarm-100"
              >
                {line}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat(chatInput);
            }}
            className="flex items-center gap-1.5 border-t border-oat-200 bg-white p-2"
          >
            <input
              aria-label="Chat message"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Say hi to the studio..."
              maxLength={220}
              className="min-w-0 flex-1 rounded-xl bg-oat-100 px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit"
              aria-label="Send chat message"
              className="rounded-xl bg-espresso p-1.5 text-[#FDE68A] hover:brightness-110"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* ================= FINAL GALLERY RESULTS MODAL ================= */}
      {isFinished && showVictoryModal && results && (
        <MatchResults
          slug={"sketch-relay" as SupportedGameSlug}
          title={`Spotlight on ${results.winningTeam}`}
          summary={results.headline}
          inspectLabel="Browse Albums"
          onInspect={() => setShowVictoryModal(false)}
          rows={results.players.map((p) => ({
            id: p.userId,
            name: p.displayName,
            winner: p.isWinner,
            score: `${p.score} pts`,
            detail: p.roleLabel,
          }))}
          myUserId={myUserId}
          isSpectator={isSpectator}
          votes={rematchStatus.votes}
          needed={rematchStatus.needed}
          onRematch={() => roomRef.current?.send("game.rematch")}
          onExit={() => onExitGame({ finished: true })}
        />
      )}

      {/* ================= INTERACTIVE GUIDED TUTORIAL COACH ================= */}
      {!tvMode && tutorialMode && !isSpectator && coachModel && (
        <GuidedTutorialCoach
          model={coachModel}
          onOpenRules={onOpenTutorial}
          onExitTutorial={() => onExitGame({ finished: isFinished })}
        />
      )}
    </div>
  );
}
