"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Coffee,
  Compass,
  Eye,
  Heart,
  ListChecks,
  Lock,
  MapPin,
  Megaphone,
  MessageCircle,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { AvatarSvg } from "@tablefolk/ui";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  CALLOUT_EMOTES,
  CALLOUT_EMOTE_META,
  CROWD_CALLOUT_COOLDOWN_MS,
  CROWD_CALLOUT_WINDOW_MS,
  CROWD_CAPTURE_RANGE,
  CROWD_QUICK_LINES,
  CROWD_TASK_RANGE,
  getCrowdVenue,
  getRoomNameAt,
  type BlendActivity,
  type CalloutEmote,
  type CrowdClientAction,
  type CrowdEvent,
  type CrowdHiderTask,
  type CrowdPrivateState,
  type CrowdPublicState,
} from "@tablefolk/game-crowd-hunt";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import { buildCrowdHuntGuide } from "@/lib/guides/crowd-hunt";
import { soundEngine, type SfxKey } from "@/lib/sound";
import { CrowdHuntCanvas, type CrowdBurstFx, type CrowdLocalPose } from "./CrowdHuntCanvas";
import { FpsQuickButton } from "./FpsControls";
import { FullscreenToggleButton } from "./FullscreenControls";
import { GameStamp } from "./GameStamp";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { MatchCountdownOverlay, type MatchRoundIntroCue } from "./MatchCountdownOverlay";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import { MobileGamePad, useMobilePadMode, type MobilePadAction } from "./MobileGamePad";
import {
  HoldToPeekCard,
  TvControllerShell,
  TvWatchBanner,
  type ControllerStatusTone,
  type TvOverlayModeProps,
} from "./TvControllerShell";
import { VoiceChatDock } from "./VoiceChatDock";

interface CrowdHuntOverlayProps extends TvOverlayModeProps {
  gameRoomId: string;
  myUserId: string;
  tutorialMode?: boolean;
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

function formatSec(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r}s`;
}

/** Longest Seeker recovery window (false arrest) used to normalize the cooldown ring. */
const CAPTURE_COOLDOWN_MAX_MS = 1_400;
const POSTURE_CYCLE = ["sit", "sip", "browse", "wave"] as const;
const CROWD_SFX_PRELOAD: readonly SfxKey[] = [
  "countdownTick",
  "countdownGo",
  "gateOpen",
  "captureArrest",
  "wrongArrest",
  "taskComplete",
  "blendSip",
  "blendBrowse",
  "blendSit",
  "missionSuccess",
  "victory",
  "defeat",
];

function capitalize(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

const COMPASS_DIRS = [
  { arrow: "→", label: "East" },
  { arrow: "↘", label: "SE" },
  { arrow: "↓", label: "South" },
  { arrow: "↙", label: "SW" },
  { arrow: "←", label: "West" },
  { arrow: "↖", label: "NW" },
  { arrow: "↑", label: "North" },
  { arrow: "↗", label: "NE" },
] as const;

function compassDirection(dx: number, dy: number): { arrow: string; label: string } {
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  const sector = Math.round(deg / 45) % 8;
  return COMPASS_DIRS[sector]!;
}

export function CrowdHuntOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  onExitGame,
  onOpenTutorial,
  controllerMode = false,
  tvMode = false,
  onToggleControllerMode,
}: CrowdHuntOverlayProps) {
  const [disconnected, setDisconnected] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [publicState, setPublicState] = useState<CrowdPublicState | null>(null);
  const [privateState, setPrivateState] = useState<CrowdPrivateState | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [results, setResults] = useState<GameResultSummary | null>(null);
  const [rematchStatus, setRematchStatus] = useState<{ votes: string[]; needed: number }>({
    votes: [],
    needed: 1,
  });
  const [showVictoryModal, setShowVictoryModal] = useState(true);
  const [cameraMode, setCameraMode] = useState<"self" | "seeker" | "overview">("self");
  const [toast, setToast] = useState<{ text: string; tone: "good" | "warn" | "info" } | null>(
    null
  );
  const [bursts, setBursts] = useState<CrowdBurstFx[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(() => !soundEngine.isMuted());
  const [matchSeq, setMatchSeq] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);
  const [calloutPickerOpen, setCalloutPickerOpen] = useState(false);
  const myEliminated = Boolean(privateState?.myEliminated);
  const myHearts = privateState?.myHearts ?? 0;
  const myMaxHearts = privateState?.myMaxHearts ?? 0;
  const myCalloutCooldownMs = privateState?.myCalloutCooldownMs ?? 0;
  const activeCalloutPrompt = privateState?.activeCalloutPrompt ?? null;
  const canControl = !isSpectator && !disconnected && Boolean(privateState) && !myEliminated &&
    (publicState?.phase === "HEAD_START" || publicState?.phase === "HUNTING");
  const canCapture = canControl && privateState?.myRole === "seeker" &&
    publicState?.phase === "HUNTING" && privateState.myCaptureCooldownMs <= 0;
  const canCallout = canControl && privateState?.myRole === "seeker" &&
    publicState?.phase === "HUNTING" && myCalloutCooldownMs <= 0;
  const blending = !!privateState && privateState.myActivity !== "none";
  const [sprintHeldTouch, setSprintHeldTouch] = useState(false);
  const [timeBonus, setTimeBonus] = useState<{ id: number; ms: number } | null>(null);

  useEffect(() => {
    if (!canCallout && calloutPickerOpen) {
      setCalloutPickerOpen(false);
    }
  }, [canCallout, calloutPickerOpen]);

  // Private task guidance + Seeker range check derived from the latest snapshot.
  const taskInfo = useMemo(() => {
    const empty = {
      readyTask: null as CrowdHiderTask | null,
      nextTask: null as CrowdHiderTask | null,
      activeTask: null as CrowdHiderTask | null,
      done: 0,
      total: 0,
      targetInRange: false,
    };
    if (!publicState || !privateState) return empty;
    const me = publicState.actors.find((a) => a.actorId === privateState.myActorId);
    if (privateState.myRole === "seeker") {
      if (!me || privateState.myEliminated || publicState.phase !== "HUNTING") return empty;
      const clearedSet = new Set(privateState.clearedNpcActorIds ?? []);
      const targetInRange = publicState.actors.some(
        (a) =>
          a.kind === "guest" &&
          !clearedSet.has(a.actorId) &&
          Math.hypot(a.x - me.x, a.y - me.y) <= CROWD_CAPTURE_RANGE
      );
      return { ...empty, targetInRange };
    }
    const tasks = privateState.myTasks ?? [];
    const open = tasks.filter((t) => !t.completed);
    let readyTask: CrowdHiderTask | null = null;
    let nextTask: CrowdHiderTask | null = open[0] ?? null;
    if (me && !privateState.myJailed) {
      let nearestD = Infinity;
      let readyD = CROWD_TASK_RANGE;
      for (const task of open) {
        const d = Math.hypot(task.x - me.x, task.y - me.y);
        if (d < nearestD) {
          nearestD = d;
          nextTask = task;
        }
        if (d <= readyD) {
          readyD = d;
          readyTask = task;
        }
      }
    }
    return {
      ...empty,
      readyTask,
      nextTask: readyTask ?? nextTask,
      activeTask: open.find((t) => t.id === privateState.activeTaskId) ?? null,
      done: tasks.length - open.length,
      total: tasks.length,
    };
  }, [publicState, privateState]);
  const readyTask = taskInfo.readyTask;
  const taskSwitch = Boolean(readyTask && privateState?.myActivity !== readyTask.activity);

  // Movement input refs (keyboard + MobileGamePad joystick)
  const joyVecRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const sprintTouchRef = useRef(false);
  const localInputRef = useRef<{ dx: number; dy: number; sprint: boolean }>({
    dx: 0,
    dy: 0,
    sprint: false,
  });
  const localPoseRef = useRef<CrowdLocalPose>({ x: null, y: null, latestSentSeq: 0 });
  const moveSeqRef = useRef(0);
  const lastSentMoveRef = useRef<{ dx: number; dy: number; sprint: boolean; x: number | null; y: number | null }>({
    dx: 0,
    dy: 0,
    sprint: false,
    x: null,
    y: null,
  });
  const lastMoveSendAtRef = useRef(0);
  const moveThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forceFlushMoveRef = useRef<(() => void) | null>(null);

  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatOpenRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bonusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPhaseRef = useRef<string>("");
  const prevRoundRef = useRef<number>(1);
  const matchSeqRef = useRef<number>(0);
  const prevActivityRef = useRef<BlendActivity | null>(null);
  const lastRoundCueKeyRef = useRef<string | null>(null);
  const preloadedSfxRef = useRef(false);
  const burstIdRef = useRef(1);

  useEffect(() => {
    sprintTouchRef.current = sprintHeldTouch;
  }, [sprintHeldTouch]);

  useEffect(() => soundEngine.subscribe(() => setSoundEnabled(!soundEngine.isMuted())), []);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatOpen, chatMessages.length]);

  const showNotice = useCallback(
    (text: string, tone: "good" | "warn" | "info" = "info") => {
      setToast({ text, tone });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 3200);
    },
    []
  );

  const sendAction = useCallback((action: CrowdClientAction) => {
    if (!preloadedSfxRef.current) {
      preloadedSfxRef.current = true;
      soundEngine.preload(CROWD_SFX_PRELOAD);
    }
    if (
      action.type === "CAPTURE" ||
      action.type === "BLEND_ACTION" ||
      action.type === "CALLOUT" ||
      action.type === "CALLOUT_EMOTE"
    ) {
      // Flush latest client-predicted coordinates right before positional actions so server agrees!
      forceFlushMoveRef.current?.();
    }
    roomRef.current?.send("game.action", action);
  }, []);

  const triggerCallout = useCallback(
    (emote: CalloutEmote) => {
      sendAction({ type: "CALLOUT", emote });
      setCalloutPickerOpen(false);
    },
    [sendAction]
  );

  const respondCallout = useCallback(
    (calloutId: string, emote: CalloutEmote) => {
      sendAction({ type: "CALLOUT_EMOTE", calloutId, emote });
    },
    [sendAction]
  );

  // Connect to Colyseus CrowdHuntRoom
  useEffect(() => {
    let active = true;
    let finished = false;
    prevActivityRef.current = null;
    const token = getStoredToken();
    if (!token) {
      setConnectError("Missing auth token — please return to the café.");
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
            publicState: CrowdPublicState;
            privateState: CrowdPrivateState | null;
            isSpectator: boolean;
            results?: GameResultSummary | null;
            events?: CrowdEvent[];
          }) => {
            const wasPhase = prevPhaseRef.current;
            const wasRound = prevRoundRef.current;
            const isRematch = wasPhase === "FINISHED" && payload.publicState.phase !== "FINISHED";
            const isNewRound = payload.publicState.roundNumber !== wasRound;

            if (isRematch) {
              matchSeqRef.current += 1;
              setMatchSeq(matchSeqRef.current);
              moveSeqRef.current = 0;
              localPoseRef.current = { x: null, y: null, latestSentSeq: 0 };
              lastSentMoveRef.current = { dx: 0, dy: 0, sprint: false, x: null, y: null };
              setShowVictoryModal(false);
              setRematchStatus({ votes: [], needed: 1 });
              setCameraMode("self");
            }
            finished = payload.publicState.phase === "FINISHED";
            setPublicState(payload.publicState);
            setPrivateState(payload.privateState);
            setIsSpectator(Boolean(payload.isSpectator));
            setResults(payload.results ?? null);

            // Reset camera back to self on fresh round
            if (isNewRound) {
              prevRoundRef.current = payload.publicState.roundNumber;
              setCameraMode("self");
            }
            if (payload.publicState.phase === "FINISHED" && wasPhase !== "FINISHED") {
              setShowVictoryModal(true);
            }
            prevPhaseRef.current = payload.publicState.phase;

            // Round-start audible role/transition cue (fires strictly once per round)
            if (payload.publicState.phase === "HEAD_START") {
              const roundCueKey = `${matchSeqRef.current}-${payload.publicState.roundNumber}-${payload.publicState.venueId}`;
              if (lastRoundCueKeyRef.current !== roundCueKey) {
                lastRoundCueKeyRef.current = roundCueKey;
                if (payload.isSpectator) {
                  soundEngine.playTurnChime();
                } else {
                  soundEngine.playRoleReveal(payload.privateState?.myRole === "seeker");
                }
              }
            }

            // Local blend posture change SFX (sip / browse / sit / wave — state-diff only, never spams!)
            const nextActivity = payload.privateState?.myActivity ?? "none";
            const resetActivityBaseline =
              prevActivityRef.current === null ||
              isRematch ||
              isNewRound ||
              wasPhase === "" ||
              wasPhase === "ROUND_END" ||
              wasPhase === "FINISHED";
            if (resetActivityBaseline) {
              prevActivityRef.current = nextActivity;
            } else if (
              !payload.isSpectator &&
              (payload.publicState.phase === "HEAD_START" ||
                payload.publicState.phase === "HUNTING") &&
              nextActivity !== prevActivityRef.current
            ) {
              prevActivityRef.current = nextActivity;
              if (nextActivity === "sip") {
                soundEngine.playBlendSip();
              } else if (nextActivity === "browse") {
                soundEngine.playBlendBrowse();
              } else if (nextActivity === "sit") {
                soundEngine.playBlendSit();
              } else if (nextActivity === "wave") {
                soundEngine.playBlendWave();
              }
            } else {
              prevActivityRef.current = nextActivity;
            }

            for (const ev of payload.events ?? []) {
              if (ev.type === "HUNT_STARTED") {
                // MatchCountdownOverlay fires playCountdownGo() + flashes "HUNT!" once;
                // play the metallic Guard Gate unlock clang right as the gate opens.
                soundEngine.playGateOpen();
                showNotice("Guard Post OPEN — Seekers are on the prowl!", "info");
              } else if (ev.type === "HIDER_CAPTURED") {
                soundEngine.playCaptureArrest();
                const id = burstIdRef.current++;
                setBursts((prev) => [
                  ...prev.slice(-6),
                  { id, x: ev.x, y: ev.y, tone: "capture", createdAt: performance.now() },
                ]);
                const bonusMs = ev.timeBonusMs ?? 0;
                const heartPart = ev.heartRestored ? " & +1♥" : "";
                if (bonusMs > 0) {
                  setTimeBonus({ id, ms: bonusMs });
                  if (bonusTimerRef.current) clearTimeout(bonusTimerRef.current);
                  bonusTimerRef.current = setTimeout(() => setTimeBonus(null), 2_800);
                  showNotice(
                    `${ev.seekerName} jailed ${ev.hiderName}! +${Math.round(bonusMs / 1000)}s${heartPart} bonus!`,
                    "good"
                  );
                } else {
                  showNotice(
                    `${ev.seekerName} jailed ${ev.hiderName}!${ev.heartRestored ? " +1♥!" : ""}`,
                    "good"
                  );
                }
              } else if (ev.type === "TASK_COMPLETED") {
                if (ev.taskId) {
                  soundEngine.playTaskComplete();
                  showNotice(
                    `Task complete! +45 pts · Team ${ev.tasksCompleted}/${ev.tasksTotal}`,
                    "good"
                  );
                } else {
                  soundEngine.playTurnChime();
                  showNotice(
                    `🔔 Task finished in ${ev.roomName ?? "a room"}! (${ev.tasksCompleted}/${ev.tasksTotal})`,
                    "info"
                  );
                }
              } else if (ev.type === "FALSE_ARREST") {
                soundEngine.playWrongArrest();
                const id = burstIdRef.current++;
                setBursts((prev) => [
                  ...prev.slice(-6),
                  { id, x: ev.x, y: ev.y, tone: "miss", createdAt: performance.now() },
                ]);
                const heartsLeft = ev.seekerHeartsRemaining ?? ev.strikesRemaining;
                showNotice(
                  `${ev.seekerName} grabbed an innocent guest! (${heartsLeft}♥ left · Cleared ✓)`,
                  "warn"
                );
              } else if (ev.type === "CALLOUT_TRIGGERED") {
                soundEngine.playUnoCall();
                const meta = CALLOUT_EMOTE_META[ev.emote];
                showNotice(
                  `📣 ${ev.seekerName} called Café Callout: ${meta.emoji} ${meta.label}!`,
                  "info"
                );
              } else if (ev.type === "CALLOUT_WRONG") {
                soundEngine.playWrongArrest();
              } else if (ev.type === "SEEKER_ELIMINATED") {
                soundEngine.playDefeat();
                showNotice(
                  `💔 ${ev.seekerName} ran out of Hearts and is Off-Duty! (${ev.remainingSeekers} Seeker${ev.remainingSeekers === 1 ? "" : "s"} left)`,
                  "warn"
                );
              } else if (ev.type === "ROOM_CLUE") {
                if (ev.clue.kind === "last_call") {
                  soundEngine.playTurnChime();
                  showNotice(`⏰ Last Call: movement spotted in ${ev.clue.roomName}!`, "warn");
                } else if (ev.clue.kind === "camp") {
                  soundEngine.playEmotePop();
                  showNotice(`💤 Restless fidgeting spotted in ${ev.clue.roomName}!`, "info");
                }
              } else if (ev.type === "ROUND_ENDED") {
                const roleNow = payload.privateState?.myRole;
                if (!payload.isSpectator && roleNow) {
                  const wonRound =
                    (ev.summary.winner === "seekers" && roleNow === "seeker") ||
                    (ev.summary.winner === "hiders" && roleNow === "hider");
                  if (wonRound) {
                    soundEngine.playMissionSuccess();
                  } else {
                    soundEngine.playDefeat();
                  }
                } else {
                  soundEngine.playTurnChime();
                }
              } else if (ev.type === "MATCH_FINISHED") {
                if (
                  !payload.isSpectator &&
                  ev.winnerIds.length > 0 &&
                  !ev.winnerIds.includes(myUserId)
                ) {
                  soundEngine.playDefeat();
                } else {
                  soundEngine.playVictory();
                }
              }
            }
          }
        );

        room.onMessage("game.error", (err: { message: string }) => {
          showNotice(err.message, "warn");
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
          setConnectError((err as Error).message || "Unable to connect to Crowd Hunt.");
        }
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (bonusTimerRef.current) clearTimeout(bonusTimerRef.current);
      if (moveThrottleTimerRef.current) clearTimeout(moveThrottleTimerRef.current);
      void roomRef.current?.leave();
      roomRef.current = null;
    };
  }, [retryCount, gameRoomId, myUserId, showNotice]);

  // Real-time WASD / Arrow Keys + Blend (E) + Capture (Space) + Sprint (Shift)
  const mainAction = useCallback(() => {
    if (canCapture) sendAction({ type: "CAPTURE" });
    else if (canControl && privateState?.myRole === "hider" && !privateState.myJailed) {
      if (readyTask && privateState.myActivity !== readyTask.activity) {
        sendAction({ type: "BLEND_ACTION", activity: readyTask.activity });
      } else {
        sendAction({ type: "BLEND_ACTION", activity: blending ? "none" : "auto" });
      }
    }
  }, [canCapture, canControl, privateState?.myRole, privateState?.myJailed, privateState?.myActivity, readyTask, blending, sendAction]);

  const flushMovement = useCallback((forcePoseSync = false) => {
    const keys = keysRef.current;
    let dx = joyVecRef.current.dx;
    let dy = joyVecRef.current.dy;

    if (Math.hypot(dx, dy) < 0.01) {
      dx = 0;
      dy = 0;
      if (keys.has("KeyW") || keys.has("ArrowUp")) dy -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) dy += 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) dx -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) dx += 1;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
    }

    const sprint =
      sprintTouchRef.current || keys.has("ShiftLeft") || keys.has("ShiftRight");

    // Feed native-FPS local canvas prediction immediately (frame-0 responsiveness!)
    localInputRef.current = { dx, dy, sprint };

    if (isSpectator || !roomRef.current) return;

    const sendNow = (allowPoseOnly = false) => {
      if (moveThrottleTimerRef.current) {
        clearTimeout(moveThrottleTimerRef.current);
        moveThrottleTimerRef.current = null;
      }
      const cur = localInputRef.current;
      const prev = lastSentMoveRef.current;
      const pose = localPoseRef.current;
      const rx = pose.x !== null ? Math.round(pose.x * 1000) / 1000 : null;
      const ry = pose.y !== null ? Math.round(pose.y * 1000) / 1000 : null;
      const poseMoved =
        rx !== null &&
        ry !== null &&
        (prev.x === null ||
          prev.y === null ||
          Math.hypot(rx - prev.x, ry - prev.y) > 0.015);
      const isStopTransition =
        cur.dx === 0 && cur.dy === 0 && (prev.dx !== 0 || prev.dy !== 0);
      if (
        !isStopTransition &&
        !(allowPoseOnly && poseMoved) &&
        Math.abs(prev.dx - cur.dx) <= 0.025 &&
        Math.abs(prev.dy - cur.dy) <= 0.025 &&
        prev.sprint === cur.sprint
      ) {
        return;
      }
      const seq = ++moveSeqRef.current;
      localPoseRef.current.latestSentSeq = seq;
      lastSentMoveRef.current = { dx: cur.dx, dy: cur.dy, sprint: cur.sprint, x: rx, y: ry };
      lastMoveSendAtRef.current = performance.now();
      roomRef.current?.send("game.action", {
        type: "MOVE_INPUT",
        dx: Math.round(cur.dx * 100) / 100,
        dy: Math.round(cur.dy * 100) / 100,
        sprint: cur.sprint,
        ...(rx !== null && ry !== null ? { x: rx, y: ry } : {}),
        seq,
      });
    };

    if (forcePoseSync) {
      sendNow(true);
      return;
    }

    const prev = lastSentMoveRef.current;
    const prevMag = Math.hypot(prev.dx, prev.dy);
    const curMag = Math.hypot(dx, dy);
    const isMovingNow = curMag > 0.01;
    const wasMoving = prevMag > 0.01;
    const dot =
      isMovingNow && wasMoving
        ? (prev.dx * dx + prev.dy * dy) / (prevMag * curMag)
        : 1;

    // Immediate packet on stop, start from rest, sprint toggle, or sharp >25° turn; otherwise 20Hz cap
    const urgent =
      (!isMovingNow && wasMoving) ||
      (isMovingNow && !wasMoving) ||
      prev.sprint !== sprint ||
      dot < 0.9;

    const elapsed = performance.now() - lastMoveSendAtRef.current;
    if (urgent || elapsed >= 50) {
      sendNow(true);
    } else if (!moveThrottleTimerRef.current) {
      moveThrottleTimerRef.current = setTimeout(() => sendNow(true), Math.max(8, 50 - elapsed));
    }
  }, [isSpectator]);

  forceFlushMoveRef.current = () => flushMovement(true);
  const handleRequestPoseSync = useCallback(() => {
    flushMovement(true);
  }, [flushMovement]);

  // MobileGamePad (Game Boy portrait / MLBB landscape) joystick output
  const handlePadMove = useCallback(
    (dx: number, dy: number) => {
      joyVecRef.current = { dx, dy };
      flushMovement();
    },
    [flushMovement]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!canControl || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
          document.querySelector("dialog[open]") || (e.target as HTMLElement)?.closest?.(".game-chat")) return;
      if (e.code === "Space" && (e.target as HTMLElement)?.closest?.("button,a,[role=button]")) return;
      if (
        (e.target as HTMLElement | null)?.closest?.(
          "input,textarea,select,[contenteditable=true]"
        )
      ) {
        return;
      }
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "ShiftLeft",
          "ShiftRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        keysRef.current.add(e.code);
        flushMovement();
        return;
      }
      if (!e.repeat && (e.code === "Space" || e.code === "KeyE")) {
        e.preventDefault();
        mainAction();
        return;
      }
      if (!e.repeat && e.code === "KeyQ" && canCallout) {
        e.preventDefault();
        setCalloutPickerOpen((v) => !v);
        return;
      }
      if (!e.repeat && e.code === "Escape" && calloutPickerOpen) {
        e.preventDefault();
        setCalloutPickerOpen(false);
        return;
      }
      if (!e.repeat && ["Digit1", "Digit2", "Digit3", "Digit4"].includes(e.code)) {
        const idx = Number(e.code.slice(5)) - 1;
        if (calloutPickerOpen && canCallout) {
          const picked = CALLOUT_EMOTES[idx];
          if (picked) {
            e.preventDefault();
            triggerCallout(picked);
          }
          return;
        }
        if (
          activeCalloutPrompt &&
          activeCalloutPrompt.respondedEmote === null &&
          publicState &&
          publicState.elapsedMs <= activeCalloutPrompt.windowEndsAtMs
        ) {
          const picked = activeCalloutPrompt.buttonOrder[idx];
          if (picked) {
            e.preventDefault();
            respondCallout(activeCalloutPrompt.calloutId, picked);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.delete(e.code)) {
        flushMovement();
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      sprintTouchRef.current = false;
      setSprintHeldTouch(false);
      joyVecRef.current = { dx: 0, dy: 0 };
      flushMovement();
    };

    const releaseOnFocus = (event: FocusEvent) => {
      if ((event.target as HTMLElement)?.closest?.("dialog,.game-chat,input,textarea")) onBlur();
    };
    if (!canControl) onBlur();
    document.addEventListener("focusin", releaseOnFocus);
    document.addEventListener("visibilitychange", onBlur);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("focusin", releaseOnFocus);
      document.removeEventListener("visibilitychange", onBlur);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    flushMovement,
    canControl,
    mainAction,
    canCallout,
    calloutPickerOpen,
    triggerCallout,
    activeCalloutPrompt,
    publicState,
    respondCallout,
  ]);

  // Periodic sync while holding sprint button on touch
  useEffect(() => {
    flushMovement();
  }, [sprintHeldTouch, flushMovement]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.setMuted(!next);
  };

  const handleSendChat = (text: string, isQuickChat = false) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    roomRef.current?.send("game.chat", { message: trimmed, isQuickChat });
    if (!isQuickChat) setChatInput("");
  };

  const guideModel = useMemo(() => {
    if (!publicState || !privateState) return null;
    return buildCrowdHuntGuide({
      phase: publicState.phase,
      roundNumber: publicState.roundNumber,
      totalRounds: publicState.totalRounds,
      venueName: publicState.venueName,
      myRole: privateState.myRole,
      myJailed: privateState.myJailed,
      myActivity: privateState.myActivity,
      strikesRemaining: publicState.strikesRemaining,
      maxStrikes: publicState.maxStrikes,
      hidersJailed: publicState.hidersJailed,
      hidersTotal: publicState.hidersTotal,
      myTasksCompleted: taskInfo.done,
      myTasksTotal: taskInfo.total,
      nextTaskLabel: taskInfo.nextTask?.label ?? null,
      teamTasksCompleted: publicState.teamTasksCompleted ?? 0,
      teamTasksTotal: publicState.teamTasksTotal ?? 0,
    });
  }, [publicState, privateState, taskInfo]);

  const detectedPadMode = useMobilePadMode("auto");
  const controllerPadMode: "portrait" | "landscape" =
    detectedPadMode === "landscape" ? "landscape" : "portrait";

  // Clear local canvas predicted pose whenever running headless AirConsole controller mode
  // so server movement uses live joystick vectors without stale canvas x/y clamping.
  useEffect(() => {
    if (controllerMode) {
      localPoseRef.current = {
        x: null,
        y: null,
        latestSentSeq: localPoseRef.current.latestSentSeq,
      };
      lastSentMoveRef.current.x = null;
      lastSentMoveRef.current.y = null;
    }
  }, [controllerMode]);

  const venueMap = useMemo(
    () => (publicState ? getCrowdVenue(publicState.venueId, publicState.mapTier) : null),
    [publicState?.venueId, publicState?.mapTier]
  );

  const myActor = useMemo(() => {
    if (!publicState || !privateState) return null;
    return publicState.actors.find((a) => a.actorId === privateState.myActorId) ?? null;
  }, [publicState, privateState]);

  const myRoomName = useMemo(() => {
    if (venueMap && myActor) {
      return getRoomNameAt(venueMap, myActor.x, myActor.y);
    }
    return publicState?.venueName ?? "Main Hall";
  }, [venueMap, myActor, publicState?.venueName]);

  if (connectError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
          <Search className="mx-auto h-10 w-10 text-terracotta-500" />
          <h2 className="mt-3 font-display text-xl font-bold text-espresso">
            Crowd Hunt Connection Lost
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
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/75 p-4 backdrop-blur-sm">
        <div className="flex items-center gap-3 rounded-3xl border-2 border-amberwarm-400/70 bg-oat-50 px-6 py-4 text-espresso shadow-cozy">
          <Search className="h-6 w-6 animate-bounce text-terracotta-500" />
          <span className="font-display text-sm font-bold">
            Setting up the crowd and disguises...
          </span>
        </div>
      </div>
    );
  }

  const isFinished = publicState.phase === "FINISHED";
  const myRole = privateState?.myRole ?? "hider";
  const myJailed = Boolean(privateState?.myJailed);
  const crowdRoundIntro: MatchRoundIntroCue | null =
    publicState.phase === "HEAD_START"
      ? {
          key: `${matchSeq}-${publicState.roundNumber}-${publicState.venueId}`,
          badge: `Round ${publicState.roundNumber}/${publicState.totalRounds} · ${publicState.venueName}`,
          title: isSpectator
            ? `Round ${publicState.roundNumber} Begins`
            : myRole === "seeker"
              ? "You're the Seeker!"
              : "Hide & Blend In!",
          subtitle: isSpectator
            ? "Hiders are slipping into the crowd..."
            : myRole === "seeker"
              ? "Watch the crowd — gate opens soon!"
              : "Pick a spot & act like a guest!",
          durationMs: 2400,
        }
      : null;
  const nearby = privateState?.nearbyActivityKind;
  const blendLabel = taskSwitch ? "Do Task!" : blending ? "Stop" : nearby ? capitalize(nearby) : "Blend";
  const myScore = publicState.scoreboard.find(row => row.userId === myUserId)?.score;
  const cycleCamera = () => {
    setCameraMode((cur) =>
      cur === "self" ? "seeker" : cur === "seeker" ? "overview" : "self"
    );
  };
  const teamTasksTotal = publicState.teamTasksTotal ?? 0;
  const teamTasksCompleted = publicState.teamTasksCompleted ?? 0;
  const showTaskChip = myRole === "hider" && !myJailed && taskInfo.total > 0;
  const activeTaskRatio = taskInfo.activeTask
    ? Math.min(1, taskInfo.activeTask.progressMs / Math.max(1, taskInfo.activeTask.requiredMs))
    : 0;
  const camNextLabel = cameraMode === "self" ? "Watch seeker" : cameraMode === "seeker" ? "Full map" : "My cell";
  const camCurrentLabel = cameraMode === "self" ? "My cell" : cameraMode === "seeker" ? "Seeker cam" : "Full map";

  // ================= MOBILE GAMEPAD ACTIONS =================
  const sprintEnergy = privateState?.mySprintEnergy ?? 0;
  const sprintPadAction: MobilePadAction = {
    id: "sprint",
    label: "Sprint",
    ariaLabel: `Hold to sprint, ${Math.round(sprintEnergy)}% energy`,
    keyShortcut: "Shift",
    icon: <Zap />,
    tone: "amber",
    active: sprintHeldTouch,
    progress: sprintEnergy / 100,
    disabled: !canControl,
    onHoldChange: setSprintHeldTouch,
  };
  const chatPadAction: MobilePadAction = {
    id: "chat",
    label: "Chat",
    ariaLabel: myRole === "seeker" ? "Chat and quick emotes" : "Venue chat",
    icon: <MessageCircle />,
    tone: "neutral",
    active: chatOpen,
    badge: unreadChat > 0 ? unreadChat : undefined,
    onPress: () => setChatOpen((v) => !v),
  };
  const postureIdx = POSTURE_CYCLE.indexOf(privateState?.myActivity as (typeof POSTURE_CYCLE)[number]);
  const nextPosture = POSTURE_CYCLE[(postureIdx + 1) % POSTURE_CYCLE.length]!;
  const cooldownMs = privateState?.myCaptureCooldownMs ?? 0;

  const calloutPadAction: MobilePadAction = {
    id: "callout",
    label:
      myCalloutCooldownMs > 0
        ? `${Math.ceil(myCalloutCooldownMs / 1000)}s`
        : "Callout",
    ariaLabel:
      myCalloutCooldownMs > 0
        ? `Café Callout ready in ${Math.ceil(myCalloutCooldownMs / 1000)} seconds`
        : "Trigger Café Callout emote freeze test",
    keyShortcut: "Q",
    icon: <Megaphone />,
    tone: "amber",
    active: calloutPickerOpen,
    pulse: canCallout && !calloutPickerOpen && publicState.phase === "HUNTING",
    disabled: !canCallout,
    progress:
      myCalloutCooldownMs > 0
        ? 1 - Math.min(1, myCalloutCooldownMs / CROWD_CALLOUT_COOLDOWN_MS)
        : undefined,
    onPress: () => setCalloutPickerOpen((v) => !v),
  };

  // Reusable Hider Shuffled 4-Emote Callout Reaction Card (works on Desktop, Mobile & AirConsole TV Controller!)
  const renderHiderCalloutPrompt = (compact = false) => {
    if (!activeCalloutPrompt || publicState.phase !== "HUNTING") return null;
    const targetMeta = CALLOUT_EMOTE_META[activeCalloutPrompt.targetEmote];
    const remMs = Math.max(0, activeCalloutPrompt.windowEndsAtMs - publicState.elapsedMs);
    const ratio = Math.max(0, Math.min(1, remMs / CROWD_CALLOUT_WINDOW_MS));
    const answered = activeCalloutPrompt.respondedEmote !== null;
    const timedOut = !answered && remMs <= 0;

    return (
      <div
        role="alert"
        className={`rounded-2xl border-2 shadow-2xl backdrop-blur-md ${
          answered
            ? activeCalloutPrompt.wasWrong
              ? "border-rose-400 bg-rose-950/95 text-white"
              : "border-emerald-400 bg-emerald-950/95 text-white"
            : timedOut
              ? "border-amberwarm-400 bg-espresso/95 text-amberwarm-100"
              : "border-amberwarm-300 bg-[#1B2F42]/95 text-white"
        } ${compact ? "p-2.5" : "p-3"}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amberwarm-300">
            <Megaphone className="h-3.5 w-3.5 shrink-0" />
            {answered
              ? activeCalloutPrompt.wasWrong
                ? "💦 WRONG EMOTE — RUN!"
                : "✓ BLENDED IN! HOLD STILL"
              : timedOut
                ? "⏱ CALLOUT WINDOW CLOSED"
                : `CAFÉ CALLOUT · MATCH: ${targetMeta.emoji} ${targetMeta.label.toUpperCase()}!`}
          </span>
          {!answered && !timedOut && (
            <span className="shrink-0 font-mono text-xs font-black text-amberwarm-200">
              {(remMs / 1000).toFixed(1)}s
            </span>
          )}
        </div>

        {!answered && !timedOut && (
          <>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-amberwarm-400 transition-all duration-75"
                style={{ width: `${Math.round(ratio * 100)}%` }}
              />
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {activeCalloutPrompt.buttonOrder.map((em, idx) => {
                const meta = CALLOUT_EMOTE_META[em];
                return (
                  <button
                    key={em}
                    type="button"
                    onClick={() => respondCallout(activeCalloutPrompt.calloutId, em)}
                    className="flex flex-col items-center justify-center rounded-xl border-2 border-amberwarm-300/60 bg-white/10 px-1.5 py-2 text-center font-display text-xs font-black text-white shadow transition hover:bg-amberwarm-400 hover:text-espresso active:scale-95"
                  >
                    <span className="text-xl leading-none">{meta.emoji}</span>
                    <span className="mt-1 text-[10.5px] leading-tight">
                      {meta.label}
                    </span>
                    <span className="hidden text-[9px] font-mono opacity-65 sm:inline">
                      [{idx + 1}]
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  };

  // Reusable Seeker 4-Emote Callout Picker Popover
  const renderSeekerCalloutPicker = () => {
    if (!calloutPickerOpen || !canCallout) return null;
    return (
      <div
        role="dialog"
        aria-label="Choose Café Callout emote"
        className="rounded-2xl border-2 border-amberwarm-300 bg-[#1B2F42]/95 p-2.5 text-white shadow-2xl backdrop-blur-md"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amberwarm-300">
            <Megaphone className="h-3.5 w-3.5" /> Café Callout · Freeze NPCs (6.5 tiles)
          </span>
          <button
            type="button"
            aria-label="Close Callout picker"
            onClick={() => setCalloutPickerOpen(false)}
            className="rounded-lg p-1 text-oat-200 hover:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {CALLOUT_EMOTES.map((em, idx) => {
            const meta = CALLOUT_EMOTE_META[em];
            return (
              <button
                key={em}
                type="button"
                onClick={() => triggerCallout(em)}
                className="flex flex-col items-center justify-center rounded-xl border border-amberwarm-300/50 bg-white/10 px-2 py-2 text-center font-display text-xs font-black text-white transition hover:bg-amberwarm-400 hover:text-espresso active:scale-95"
              >
                <span className="text-xl leading-none">{meta.emoji}</span>
                <span className="mt-1 text-[10.5px] leading-tight">{meta.label}</span>
                <span className="hidden text-[9px] font-mono opacity-65 sm:inline">
                  [{idx + 1}]
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const seekerRows = publicState.scoreboard.filter((r) => r.role === "seeker");
  const activeSeekersCount = seekerRows.filter((r) => !r.eliminated).length;

  let padMain: MobilePadAction;
  let padSkills: MobilePadAction[];
  let padStatus: React.ReactNode;
  if (myRole === "seeker" && myEliminated) {
    padMain = {
      id: "watch-cam",
      label: "Full Map",
      ariaLabel: "Watching full map while Off-Duty",
      icon: <Eye />,
      tone: "ocean",
      disabled: true,
      onPress: () => {},
    };
    padSkills = [chatPadAction];
    padStatus = (
      <div className="crowd-pad-status">
        <b>💔 Off-Duty</b>
        <span>{activeSeekersCount} Seeker{activeSeekersCount === 1 ? "" : "s"} left</span>
      </div>
    );
  } else if (myRole === "seeker") {
    const ready = canCapture && taskInfo.targetInRange;
    padMain = {
      id: "capture",
      label:
        publicState.phase === "HEAD_START"
          ? `Wait ${formatSec(publicState.phaseRemainingMs)}`
          : cooldownMs > 0
            ? "Recover"
            : "Capture",
      ariaLabel: ready ? "Capture nearest guest (target in range)" : "Capture nearest guest",
      keyShortcut: "Space",
      icon: <Search />,
      tone: "crimson",
      disabled: publicState.phase !== "HUNTING" || cooldownMs > 0,
      active: ready,
      pulse: ready,
      progress: cooldownMs > 0 ? 1 - Math.min(1, cooldownMs / CAPTURE_COOLDOWN_MAX_MS) : undefined,
      onPress: mainAction,
    };
    padSkills = [calloutPadAction, sprintPadAction, chatPadAction];
    padStatus = (
      <div className="crowd-pad-status" data-tone={ready ? "hot" : undefined}>
        <b>{ready ? "Target in range!" : "Seeker"}</b>
        <span>♥ {myHearts}/{myMaxHearts}</span>
      </div>
    );
  } else if (myJailed) {
    padMain = {
      id: "watch-cam",
      label: camNextLabel,
      ariaLabel: `Watch Cam: switch to ${camNextLabel}`,
      icon: <Eye />,
      tone: "ocean",
      onPress: cycleCamera,
    };
    padSkills = [
      {
        id: "emote",
        label: "Emote",
        ariaLabel: "Shout from jail",
        icon: <Sparkles />,
        tone: "neutral",
        onPress: () => sendAction({ type: "EMOTE_BUBBLE", text: "Let me out! 🔒" }),
      },
    ];
    padStatus = (
      <div className="crowd-pad-status">
        <b>🔒 In Jail</b>
        <span>Viewing: {camCurrentLabel}</span>
      </div>
    );
  } else {
    padMain = {
      id: "blend",
      label: blendLabel,
      ariaLabel: taskSwitch && readyTask ? `Do task: ${readyTask.label}` : blending ? "Stop blending" : blendLabel,
      keyShortcut: "E",
      icon: <Coffee />,
      tone: taskSwitch || blending ? "amber" : "sage",
      active: blending,
      pulse: taskSwitch,
      progress: activeTaskRatio > 0 ? activeTaskRatio : undefined,
      progressColor: "#FFE08A",
      disabled: !canControl,
      onPress: mainAction,
    };
    padSkills = [
      sprintPadAction,
      {
        id: "posture",
        label: capitalize(nextPosture),
        ariaLabel: `Cycle posture: ${nextPosture}`,
        tone: "sage",
        disabled: !canControl,
        onPress: () => sendAction({ type: "BLEND_ACTION", activity: nextPosture }),
      },
      chatPadAction,
    ];
    padStatus = (
      <div className="crowd-pad-status" data-tone={taskSwitch ? "task" : undefined}>
        <b>
          {taskInfo.total > 0
            ? `Tasks ${taskInfo.done}/${taskInfo.total}`
            : "Hider"}
        </b>
        <span>
          {taskInfo.nextTask
            ? `${taskSwitch ? "Here: " : "Next: "}${taskInfo.nextTask.label}`
            : taskInfo.total > 0
              ? "All tasks done!"
              : "Blend in"}
        </span>
      </div>
    );
  }

  // ================= AIRCONSOLE PHONE CONTROLLER MODE =================
  if (controllerMode && !isSpectator && privateState && !isFinished) {
    const isLandscapeCtrl = controllerPadMode === "landscape";
    const seekerReady = myRole === "seeker" && canCapture && taskInfo.targetInRange;
    const disguiseConfig =
      publicState.guestPool[privateState.myDisguiseIndex] ?? publicState.guestPool[0];
    const myTasks = privateState.myTasks ?? [];

    const ctrlTimerText =
      publicState.phase === "HEAD_START"
        ? `${myRole === "seeker" ? "Gate" : "Hide"} ${formatSec(publicState.phaseRemainingMs)}`
        : publicState.phase === "HUNTING"
          ? `Hunt ${formatSec(publicState.phaseRemainingMs)}`
          : `${publicState.roundNumber === publicState.totalRounds ? "Results" : "Next"} ${formatSec(publicState.phaseRemainingMs)}`;

    let ctrlStatusText = "Eyes on the TV!";
    let ctrlStatusTone: ControllerStatusTone = "active";
    if (publicState.phase === "ROUND_END" && publicState.lastRoundSummary) {
      ctrlStatusText =
        publicState.lastRoundSummary.winner === "seekers"
          ? "Seekers caught every hider!"
          : publicState.lastRoundSummary.reason === "tasks_completed"
            ? "All Tasks Complete — Hiders Win!"
            : publicState.lastRoundSummary.reason === "out_of_strikes"
              ? "All Seekers Out of Hearts — Hiders Win!"
              : "Time's Up — Hiders Win!";
      ctrlStatusTone = "success";
    } else if (myRole === "seeker" && myEliminated) {
      ctrlStatusText = `OFF-DUTY 💔 · Watch the TV (${activeSeekersCount} Seeker${activeSeekersCount === 1 ? "" : "s"} left)`;
      ctrlStatusTone = "waiting";
    } else if (myRole === "seeker") {
      if (publicState.phase === "HEAD_START") {
        ctrlStatusText = "Guard Gate Locked · Scan the crowd on the TV!";
        ctrlStatusTone = "waiting";
      } else if (seekerReady) {
        ctrlStatusText = "TARGET IN RANGE — PRESS CAPTURE NOW!";
        ctrlStatusTone = "urgent";
      } else if (myHearts <= 1) {
        ctrlStatusText = "FINAL HEART! Only capture real players!";
        ctrlStatusTone = "urgent";
      } else {
        ctrlStatusText = "SEEKER · Eyes on the TV — Spot fakes or trigger Callout!";
        ctrlStatusTone = "active";
      }
    } else if (myJailed) {
      ctrlStatusText = "JAILED · Watch the TV & cheer for remaining hiders!";
      ctrlStatusTone = "waiting";
    } else if (activeCalloutPrompt && activeCalloutPrompt.respondedEmote === null) {
      const em = CALLOUT_EMOTE_META[activeCalloutPrompt.targetEmote];
      ctrlStatusText = `CAFÉ CALLOUT! TAP ${em.emoji} ${em.label.toUpperCase()} OR RUN!`;
      ctrlStatusTone = "urgent";
    } else if (taskSwitch && readyTask) {
      ctrlStatusText = "AT TASK SPOT — PRESS DO TASK NOW!";
      ctrlStatusTone = "success";
    } else if (taskInfo.activeTask) {
      ctrlStatusText = `DOING TASK: ${taskInfo.activeTask.label} — Hold still!`;
      ctrlStatusTone = "active";
    } else if (publicState.phase === "HEAD_START") {
      ctrlStatusText = "HEAD START · Slip into the crowd on the TV!";
      ctrlStatusTone = "active";
    } else {
      ctrlStatusText = "HIDER · Blend in on the TV & finish your secret tasks!";
      ctrlStatusTone = "active";
    }

    const ctrlPadMain: MobilePadAction =
      myRole === "hider" && myJailed
        ? {
            id: "jail-emote",
            label: "Emote!",
            ariaLabel: "Shout from jail",
            icon: <Sparkles />,
            tone: "amber",
            onPress: () => sendAction({ type: "EMOTE_BUBBLE", text: "Let me out! 🔒" }),
          }
        : padMain;

    const ctrlPadSkills: MobilePadAction[] =
      myRole === "seeker"
        ? myEliminated
          ? []
          : [calloutPadAction, sprintPadAction]
        : myJailed
          ? []
          : [
              sprintPadAction,
              {
                id: "posture",
                label: capitalize(nextPosture),
                ariaLabel: `Cycle posture: ${nextPosture}`,
                tone: "sage",
                disabled: !canControl,
                onPress: () => sendAction({ type: "BLEND_ACTION", activity: nextPosture }),
              },
            ];

    const ctrlPadStatus =
      myRole === "hider" && myJailed ? (
        <div className="crowd-pad-status">
          <b>🔒 In Jail</b>
          <span>Watch the TV</span>
        </div>
      ) : (
        padStatus
      );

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
          gameTitle="Crowd Hunt"
          accent={myRole === "seeker" ? "crimson" : "ocean"}
          noScroll
          statusText={ctrlStatusText}
          statusTone={ctrlStatusTone}
          timerText={ctrlTimerText}
          headerMeta={
            <span className="inline-flex items-center gap-1 rounded-lg bg-black/35 px-2 py-0.5 text-[10.5px] font-black text-oat-100">
              <span>
                R{publicState.roundNumber}/{publicState.totalRounds}
              </span>
              <span className="text-white/35">·</span>
              <span className="text-amberwarm-300">{myScore ?? 0} pts</span>
            </span>
          }
          onToggleFullView={onToggleControllerMode}
          onOpenTutorial={onOpenTutorial}
          leaveNode={
            <LeaveMatchButton
              type="button"
              active={!isSpectator && !isFinished}
              practice={tutorialMode}
              onLeave={() => onExitGame({ finished: isFinished })}
              className="inline-flex items-center rounded-xl bg-terracotta-500/85 px-2 py-1 text-[11px] font-extrabold text-white hover:bg-terracotta-500"
            >
              Leave
            </LeaveMatchButton>
          }
        >
          {/* Top Controller HUD Area */}
          <div
            className={`flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-2.5 ${
              isLandscapeCtrl ? "mx-auto w-full max-w-md pb-12" : ""
            }`}
          >
            {publicState.phase === "ROUND_END" && publicState.lastRoundSummary ? (
              <div className="my-auto space-y-3 rounded-3xl border border-amberwarm-400/35 bg-[#192836] p-4 shadow-xl">
                <div className="text-center">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amberwarm-400/20 px-2.5 py-0.5 text-[10.5px] font-black uppercase tracking-wider text-amberwarm-300">
                    <Sparkles className="h-3 w-3" /> Round {publicState.roundNumber} · {publicState.venueName}
                  </span>
                  <h2 className="mt-2 font-display text-xl font-bold text-white">
                    {publicState.lastRoundSummary.winner === "seekers"
                      ? "Seekers caught every hider!"
                      : publicState.lastRoundSummary.reason === "tasks_completed"
                        ? "All Tasks Completed — Hiders Win!"
                        : publicState.lastRoundSummary.reason === "out_of_strikes"
                          ? "All Seekers Out of Hearts — Hiders Win!"
                          : "Time's Up · Hiders Win!"}
                  </h2>
                </div>
                <ul className="space-y-1.5" aria-label="Round standings">
                  {publicState.scoreboard.map((row) => (
                    <li
                      key={row.userId}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        row.userId === myUserId
                          ? "border-amberwarm-400/60 bg-amberwarm-400/15 text-white"
                          : "border-white/10 bg-black/25 text-oat-200"
                      }`}
                    >
                      <span className="truncate">{row.displayName}</span>
                      <span className="shrink-0 text-[10.5px] uppercase tracking-wider text-oat-300">
                        {row.role === "seeker"
                          ? row.eliminated
                            ? "Off-Duty 💔"
                            : `Seeker ♥${row.hearts}`
                          : row.jailed
                            ? "Jailed"
                            : "Escaped"}
                      </span>
                      <span className="shrink-0 font-mono font-black text-amberwarm-300">
                        {row.score} pts
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : myRole === "seeker" && myEliminated ? (
              /* ================= OFF-DUTY SEEKER CARD ================= */
              <div className="my-auto flex flex-col gap-3">
                <TvWatchBanner
                  title="Off-Duty! Out of Hearts 💔"
                  subtitle="You ran out of Hearts — watch the TV and cheer on surviving Seekers!"
                  action={
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-xl bg-black/30 px-2 py-1.5">
                        <div className="text-[9.5px] font-bold uppercase text-oat-300">Seekers</div>
                        <div className="font-mono text-sm font-black text-amberwarm-300">
                          {activeSeekersCount}/{seekerRows.length}
                        </div>
                      </div>
                      <div className="rounded-xl bg-black/30 px-2 py-1.5">
                        <div className="text-[9.5px] font-bold uppercase text-oat-300">Free</div>
                        <div className="font-mono text-sm font-black text-white">
                          {Math.max(0, publicState.hidersTotal - publicState.hidersJailed)}/{publicState.hidersTotal}
                        </div>
                      </div>
                      <div className="rounded-xl bg-black/30 px-2 py-1.5">
                        <div className="text-[9.5px] font-bold uppercase text-oat-300">Tasks</div>
                        <div className="font-mono text-sm font-black text-sky-300">
                          {teamTasksCompleted}/{teamTasksTotal}
                        </div>
                      </div>
                    </div>
                  }
                />
              </div>
            ) : myRole === "seeker" ? (
              /* ================= SEEKER CONTROLLER CARD ================= */
              <div className="flex flex-col gap-2.5">
                <div className="rounded-2xl border-2 border-terracotta-400/50 bg-gradient-to-br from-[#471817] to-[#291011] p-3.5 shadow-xl">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-500 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-white">
                        <ShieldAlert className="h-3 w-3" /> Seeker
                      </span>
                      <h2 className="mt-1.5 font-display text-lg font-bold leading-snug text-white">
                        Eyes on the TV! Spot fakes or trigger Callout
                      </h2>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/15 bg-black/35 px-2 py-1 text-[10.5px] font-extrabold text-oat-200">
                      <MapPin className="h-3 w-3 text-amberwarm-300" />
                      {myRoomName}
                    </span>
                  </div>

                  {/* Personal Hearts & Captures Grid */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div
                      className={`rounded-xl border px-3 py-2 ${
                        myHearts <= 2
                          ? "animate-pulse border-rose-400 bg-rose-700/50"
                          : "border-white/15 bg-black/30"
                      }`}
                    >
                      <div className="text-[10px] font-black uppercase tracking-wider text-oat-300">
                        Your Hearts
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {Array.from({ length: myMaxHearts }, (_, i) => {
                          const alive = i < myHearts;
                          return (
                            <Heart
                              key={i}
                              className={`h-3.5 w-3.5 ${
                                alive
                                  ? "fill-rose-400 text-rose-300"
                                  : "fill-transparent text-white/20"
                              }`}
                            />
                          );
                        })}
                        <span className="ml-1 font-mono text-xs font-black text-white">
                          {myHearts}/{myMaxHearts}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/15 bg-black/30 px-3 py-2">
                      <div className="text-[10px] font-black uppercase tracking-wider text-oat-300">
                        Hiders Captured
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between">
                        <span className="inline-flex items-center gap-1 font-display text-xl font-black text-amberwarm-300">
                          <Lock className="h-4 w-4" />
                          {publicState.hidersJailed} / {publicState.hidersTotal}
                        </span>
                        {teamTasksTotal > 0 && (
                          <span className="text-[10.5px] font-bold text-oat-300">
                            Tasks {teamTasksCompleted}/{teamTasksTotal}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick 1-Tap Café Callout Strip on TV Phone Controller */}
                  {publicState.phase === "HUNTING" && (
                    <div className="mt-2.5 rounded-xl border border-amberwarm-300/35 bg-black/30 p-2">
                      <div className="mb-1.5 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-amberwarm-200">
                        <span className="inline-flex items-center gap-1">
                          <Megaphone className="h-3 w-3" /> Café Callout (Freezes NPCs 6.5t)
                        </span>
                        <span>
                          {myCalloutCooldownMs > 0
                            ? `${Math.ceil(myCalloutCooldownMs / 1000)}s`
                            : "READY"}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {CALLOUT_EMOTES.map((em) => {
                          const meta = CALLOUT_EMOTE_META[em];
                          return (
                            <button
                              key={em}
                              type="button"
                              disabled={!canCallout}
                              onClick={() => triggerCallout(em)}
                              className="flex flex-col items-center justify-center rounded-xl border border-amberwarm-300/40 bg-white/10 py-1.5 text-center font-display text-[10.5px] font-black text-white transition hover:bg-amberwarm-400 hover:text-espresso active:scale-95 disabled:opacity-40"
                            >
                              <span className="text-base leading-none">{meta.emoji}</span>
                              <span className="mt-0.5">{meta.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Live TARGET IN RANGE Banner */}
                {seekerReady ? (
                  <button
                    type="button"
                    onClick={mainAction}
                    className="flex w-full animate-pulse items-center justify-center gap-2 rounded-2xl border-2 border-amberwarm-300 bg-terracotta-500 px-4 py-3 font-display text-base font-black uppercase tracking-wider text-white shadow-[0_0_24px_rgba(235,96,82,0.55)] active:scale-95"
                  >
                    <Search className="h-5 w-5" /> TARGET IN RANGE! TAP CAPTURE!
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/12 bg-white/[0.06] px-3.5 py-2.5 text-xs font-bold text-oat-200">
                    <span>
                      {publicState.phase === "HEAD_START"
                        ? `Guard Gate opens in ${formatSec(publicState.phaseRemainingMs)} — watch for hurried runners!`
                        : cooldownMs > 0
                          ? "Recovering from lunge..."
                          : "Walk close to a suspicious guest and hit Capture"}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-black text-amberwarm-300">
                      ⚡ {Math.round(sprintEnergy)}%
                    </span>
                  </div>
                )}
              </div>
            ) : myJailed ? (
              /* ================= JAILED HIDER CARD ================= */
              <div className="my-auto flex flex-col gap-3">
                <TvWatchBanner
                  title="Jailed! Watch the TV"
                  subtitle="Cheer for the remaining hiders until the next round starts."
                  action={
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div className="rounded-xl bg-black/30 px-2 py-1.5">
                          <div className="text-[9.5px] font-bold uppercase text-oat-300">Free</div>
                          <div className="font-mono text-sm font-black text-white">
                            {Math.max(0, publicState.hidersTotal - publicState.hidersJailed)}/{publicState.hidersTotal}
                          </div>
                        </div>
                        <div className="rounded-xl bg-black/30 px-2 py-1.5">
                          <div className="text-[9.5px] font-bold uppercase text-oat-300">Strikes</div>
                          <div className="font-mono text-sm font-black text-rose-300">
                            {publicState.strikesRemaining}/{publicState.maxStrikes}
                          </div>
                        </div>
                        <div className="rounded-xl bg-black/30 px-2 py-1.5">
                          <div className="text-[9.5px] font-bold uppercase text-oat-300">Tasks</div>
                          <div className="font-mono text-sm font-black text-amberwarm-300">
                            {teamTasksCompleted}/{teamTasksTotal}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => sendAction({ type: "EMOTE_BUBBLE", text: "Let me out! 🔒" })}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-amberwarm-400 px-4 py-2.5 font-display text-sm font-black text-espresso shadow active:scale-95"
                      >
                        <Sparkles className="h-4 w-4" /> Shout from Jail! 🔒
                      </button>
                    </div>
                  }
                />
              </div>
            ) : (
              /* ================= FREE HIDER: CALLOUT PROMPT + SECRET IDENTITY + LIVE TASK COMPASS ================= */
              <div className="flex flex-col gap-2">
                {renderHiderCalloutPrompt(true)}

                {/* 1. Anti-Peek Secret Disguise Card */}
                <HoldToPeekCard
                  label="Hold to Peek Your Disguise"
                  sublabel={`📍 ${myRoomName} · ${
                    blending ? `Blending (${capitalize(privateState.myActivity)})` : "Walking"
                  } · Keep hidden from Seeker`}
                  tone="sage"
                >
                  <div className="mt-2 flex items-center gap-3 rounded-xl bg-black/30 p-2">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amberwarm-300/60 bg-oat-50 shadow-inner">
                      <AvatarSvg config={disguiseConfig} size={48} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-base font-bold text-white">
                        This is YOU on the TV
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-sage-100">
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3 text-amberwarm-300" /> {myRoomName}
                        </span>
                        <span>·</span>
                        <span>
                          {blending
                            ? `Posing: ${capitalize(privateState.myActivity)}`
                            : "Moving freely"}
                        </span>
                      </div>
                    </div>
                  </div>
                </HoldToPeekCard>

                {/* 2. Live Secret Task Compass */}
                <div className="rounded-2xl border border-sky-400/25 bg-[#122436] p-2.5 shadow-lg">
                  <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wider text-sky-200">
                      <Compass className="h-3.5 w-3.5 text-amberwarm-300" />
                      Secret Task Compass ({taskInfo.done}/{taskInfo.total})
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-oat-200">
                      <MapPin className="h-2.5 w-2.5 text-amberwarm-300" />
                      {myRoomName}
                    </span>
                  </div>

                  {myTasks.length === 0 ? (
                    <div className="rounded-xl bg-black/25 px-3 py-2 text-center text-xs font-bold text-oat-300">
                      Blend in with guests around {publicState.venueName}!
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {myTasks.map((task) => {
                        const dx = myActor ? task.x - myActor.x : 0;
                        const dy = myActor ? task.y - myActor.y : 0;
                        const dist = myActor ? Math.hypot(dx, dy) : null;
                        const dir = myActor ? compassDirection(dx, dy) : null;
                        const isNearby =
                          !task.completed &&
                          (privateState.nearbyActivitySpotId === task.spotId ||
                            (dist !== null && dist <= CROWD_TASK_RANGE));
                        const isActive =
                          !task.completed && privateState.activeTaskId === task.id;
                        const progPct = Math.min(
                          100,
                          Math.round((task.progressMs / Math.max(1, task.requiredMs)) * 100)
                        );

                        return (
                          <div
                            key={task.id}
                            className={`rounded-xl border px-2.5 py-2 transition ${
                              task.completed
                                ? "border-sage-400/35 bg-sage-950/55 text-sage-200"
                                : isActive
                                  ? "border-amberwarm-400 bg-amberwarm-400/20 text-white shadow"
                                  : isNearby
                                    ? "border-emerald-400 bg-emerald-600/35 text-white shadow-md"
                                    : "border-white/10 bg-black/25 text-oat-100"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`truncate text-xs font-extrabold ${
                                      task.completed ? "line-through opacity-75" : ""
                                    }`}
                                  >
                                    {task.label}
                                  </span>
                                  <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[9.5px] font-black uppercase tracking-wide text-amberwarm-200">
                                    {capitalize(task.activity)}
                                  </span>
                                </div>
                              </div>

                              {task.completed ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-sage-500 px-2 py-0.5 text-[10px] font-black text-white">
                                  <Check className="h-3 w-3 stroke-[3]" /> Done
                                </span>
                              ) : isActive ? (
                                <span className="shrink-0 rounded-full bg-amberwarm-400 px-2 py-0.5 font-mono text-[10.5px] font-black text-espresso">
                                  {progPct}%
                                </span>
                              ) : isNearby ? (
                                <button
                                  type="button"
                                  onClick={mainAction}
                                  className="shrink-0 animate-pulse rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white shadow active:scale-95"
                                >
                                  PRESS DO TASK NOW!
                                </button>
                              ) : dir && dist !== null ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-300/30 bg-sky-500/20 px-2 py-0.5 font-mono text-xs font-black text-sky-100">
                                  <span className="text-sm leading-none text-amberwarm-300">
                                    {dir.arrow}
                                  </span>
                                  <span>{Math.max(1, Math.round(dist))}t</span>
                                </span>
                              ) : null}
                            </div>

                            {isActive && (
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
                                <div
                                  className="h-full rounded-full bg-amberwarm-400 transition-all duration-100"
                                  style={{ width: `${progPct}%` }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Floating Event Toast inside Controller */}
            {toast && (
              <div
                role="status"
                className={`pointer-events-none mx-auto max-w-full rounded-full border px-3.5 py-1 text-center text-[11px] font-extrabold shadow-lg ${
                  toast.tone === "good"
                    ? "border-sage-300 bg-sage-700 text-white"
                    : toast.tone === "warn"
                      ? "border-rose-300 bg-terracotta-700 text-white"
                      : "border-amberwarm-400 bg-espresso text-amberwarm-100"
                }`}
              >
                {toast.text}
              </div>
            )}
          </div>

          {/* Floating Seeker Callout Picker in AirConsole Controller Mode (e.g. when tapping Pad skill) */}
          {calloutPickerOpen && canCallout && (
            <div className="px-3 pb-1.5">
              {renderSeekerCalloutPicker()}
            </div>
          )}

          {/* Always-Live AirConsole Gamepad (Portrait Game Boy Deck / Landscape MLBB Arc — NEVER desktop!) */}
          {publicState.phase !== "ROUND_END" && !myEliminated && (
            <MobileGamePad
              forceMode={controllerPadMode}
              theme="slate"
              dataTour="ch-controls"
              ariaLabel="Crowd Hunt AirConsole gamepad"
              className="crowd-pad"
              onMove={handlePadMove}
              moveDisabled={!canControl}
              mainAction={ctrlPadMain}
              skills={ctrlPadSkills}
              centerSlot={ctrlPadStatus}
            />
          )}

          {/* Round Intro & 3-2-1 HUNT! Countdown Overlay */}
          <MatchCountdownOverlay
            isCountingDown={publicState.phase === "HEAD_START"}
            remainingMs={publicState.phaseRemainingMs}
            isActivePlay={publicState.phase === "HUNTING"}
            sessionKey={`${matchSeq}-${publicState.roundNumber}-${publicState.venueId}`}
            badge={
              myRole === "seeker"
                ? `Round ${publicState.roundNumber} · Seeker`
                : `Round ${publicState.roundNumber} · Hider`
            }
            subtitle={myRole === "seeker" ? "Gate opens in..." : "Blend in on the TV!"}
            goLabel="HUNT!"
            goSubtitle={
              myRole === "seeker"
                ? "Gate open — catch the hiders!"
                : "Hide & finish your tasks!"
            }
            tone="hunt"
            roundIntro={crowdRoundIntro}
          />
        </TvControllerShell>
      </>
    );
  }

  return (
    <div className="crowd-match fixed inset-0 z-40 flex flex-col overflow-hidden bg-oat-100 text-espresso">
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

      {/* ================= TOP CROWD HUNT HUD ================= */}
      <header
        data-game="crowd-hunt"
        data-tour="ch-hud"
        className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-amberwarm-400/50 bg-gradient-to-r from-[#23394D] via-[#2F4C66] to-[#23394D] px-3 py-2 text-oat-50 shadow-md short:flex-nowrap short:px-2.5 short:py-1"
      >
        <div className="flex min-w-0 items-center gap-2">
          <GameStamp slug="crowd-hunt" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="whitespace-nowrap font-display text-sm font-bold text-amberwarm-100 sm:text-base short:text-xs">
                Crowd Hunt
              </span>
              <span className="crowd-venue">
                R{publicState.roundNumber}/{publicState.totalRounds}
                <span>
                  {" "}
                  · {publicState.venueName}
                  {publicState.mapTier === "grand"
                    ? " (Grand)"
                    : publicState.mapTier === "cozy"
                      ? " (Cozy)"
                      : ""}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Center Status: Timer + Strikes + Jailed */}
        <div className="flex flex-wrap items-center gap-2 short:flex-nowrap short:gap-1.5">
          {/* Phase Countdown */}
          <div
            className={`relative rounded-xl border px-2.5 py-1 font-mono text-xs font-black short:px-2 short:py-0.5 short:text-[10.5px] ${
              timeBonus
                ? "crowd-timer-boost border-amberwarm-400 bg-amberwarm-400/30 text-white"
                : publicState.phase === "HEAD_START"
                ? "animate-pulse border-amberwarm-400 bg-amberwarm-400/25 text-amberwarm-100"
                : publicState.phase === "HUNTING" && publicState.phaseRemainingMs <= 15_000
                  ? "animate-pulse border-rose-400 bg-rose-600/40 text-white"
                  : "border-white/15 bg-black/25 text-white"
            }`}
          >
            {publicState.phase === "HEAD_START"
              ? `${isSpectator || myRole === "seeker" ? "Gate" : "Hide"} · ${formatSec(publicState.phaseRemainingMs)}`
              : publicState.phase === "HUNTING"
                ? `Hunt · ${formatSec(publicState.phaseRemainingMs)}`
                : publicState.phase === "ROUND_END"
                  ? `${publicState.roundNumber === publicState.totalRounds ? "Results" : "Next"} · ${formatSec(publicState.phaseRemainingMs)}`
                  : "Finished"}
            {timeBonus && (
              <span key={timeBonus.id} className="crowd-bonus" role="status" aria-label={`Seekers gained ${Math.round(timeBonus.ms / 1000)} seconds`}>
                +{Math.round(timeBonus.ms / 1000)}s!
              </span>
            )}
          </div>

          {/* Individual Seeker Hearts */}
          {!tvMode && !isSpectator && myRole === "seeker" ? (
            <div
              data-tour="ch-strikes"
              role="img"
              aria-label={
                myEliminated
                  ? "You are Off-Duty with 0 hearts remaining"
                  : `You have ${myHearts} of ${myMaxHearts} hearts left`
              }
              title={`Your Seeker Hearts: ${myHearts}/${myMaxHearts} (+1♥ on real capture)`}
              className={`flex items-center gap-0.5 rounded-xl border px-2 py-1 short:px-1.5 short:py-0.5 ${
                myEliminated || myHearts <= 2
                  ? "animate-pulse border-rose-400/80 bg-rose-700/45"
                  : "border-white/15 bg-black/25"
              }`}
            >
              <span className="mr-1 hidden text-[9.5px] font-extrabold uppercase tracking-wider text-oat-200 sm:inline">
                {myEliminated ? "Off-Duty" : "Hearts"}
              </span>
              <span className="strike-count">
                {myEliminated ? "Off-Duty 💔" : `♥ ${myHearts}/${myMaxHearts}`}
              </span>
              {!myEliminated &&
                Array.from({ length: myMaxHearts }, (_, i) => {
                  const alive = i < myHearts;
                  return (
                    <Heart
                      key={i}
                      className={`h-3.5 w-3.5 short:h-3 short:w-3 ${
                        alive ? "fill-rose-400 text-rose-300" : "fill-transparent text-white/25"
                      }`}
                    />
                  );
                })}
            </div>
          ) : seekerRows.length <= 1 ? (
            <div
              data-tour="ch-strikes"
              role="img"
              aria-label={`Seeker has ${publicState.strikesRemaining} of ${publicState.maxStrikes} hearts left`}
              title={`Seeker Hearts Left: ${publicState.strikesRemaining}/${publicState.maxStrikes}`}
              className={`flex items-center gap-0.5 rounded-xl border px-2 py-1 short:px-1.5 short:py-0.5 ${
                publicState.strikesRemaining <= 2
                  ? "animate-pulse border-rose-400/80 bg-rose-700/45"
                  : "border-white/15 bg-black/25"
              }`}
            >
              <span className="mr-1 hidden text-[9.5px] font-extrabold uppercase tracking-wider text-oat-200 sm:inline">
                Hearts
              </span>
              <span className="strike-count">
                ♥ {publicState.strikesRemaining}/{publicState.maxStrikes}
              </span>
              {Array.from({ length: Math.min(8, publicState.maxStrikes) }, (_, i) => {
                const alive = i < publicState.strikesRemaining;
                return (
                  <Heart
                    key={i}
                    className={`h-3.5 w-3.5 short:h-3 short:w-3 ${
                      alive ? "fill-rose-400 text-rose-300" : "fill-transparent text-white/25"
                    }`}
                  />
                );
              })}
            </div>
          ) : (
            <div
              data-tour="ch-strikes"
              title={seekerRows
                .map((s) => `${s.displayName}: ${s.eliminated ? "Off-Duty" : `${s.hearts}/${s.maxHearts}♥`}`)
                .join(" · ")}
              className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-2 py-1 text-[10.5px] font-extrabold text-oat-50 short:px-1.5 short:py-0.5"
            >
              <Heart className="h-3 w-3 fill-rose-400 text-rose-300" />
              <span className="sm:hidden">
                {activeSeekersCount}/{seekerRows.length} Seekers · {publicState.strikesRemaining}♥
              </span>
              <div className="hidden items-center gap-1.5 sm:flex">
                {seekerRows.map((s) => (
                  <span
                    key={s.userId}
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] ${
                      s.eliminated
                        ? "bg-white/10 text-oat-300 line-through"
                        : s.hearts <= 2
                          ? "bg-rose-700/70 text-white"
                          : "bg-white/10 text-oat-50"
                    }`}
                  >
                    <span className="max-w-[60px] truncate">{s.displayName.split(" ")[0]}</span>
                    <span>{s.eliminated ? "💔" : `♥${s.hearts}`}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Jailed Counter */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-2 py-1 text-[11px] font-extrabold text-oat-50 short:px-1.5 short:py-0.5 short:text-[10px]">
            <Lock className="h-3 w-3 text-amberwarm-400" />
            Jailed {publicState.hidersJailed}/{publicState.hidersTotal}
          </div>

          {/* Aggregate team task progress (never reveals who or where) */}
          {teamTasksTotal > 0 && (
            <div
              title="Hider team tasks — if every free Hider finishes all tasks, Hiders win!"
              className="crowd-team-tasks inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-2 py-1 text-[11px] font-extrabold text-oat-50 short:px-1.5 short:py-0.5 short:text-[10px]"
            >
              <ListChecks className="h-3 w-3 text-amberwarm-400" />
              Tasks {teamTasksCompleted}/{teamTasksTotal}
            </div>
          )}
        </div>

        {/* Right Controls */}
        {!tvMode && (
          <div className="flex shrink-0 items-center gap-1.5 short:gap-1">
            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label="Crowd Hunt rules" title="Crowd Hunt Rules"
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-50 hover:bg-white/20"
            >
              <BookOpen className="h-3.5 w-3.5 text-amberwarm-400" />
              <span className="hidden md:inline short:hidden">Rules</span>
            </button>

            <FpsQuickButton />
            <FullscreenToggleButton variant="match" mobileOnly />

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? "Mute sound" : "Unmute sound"}
              title={soundEnabled ? "Mute Sound" : "Unmute Sound"}
              className="rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-rose-300" />}
            </button>

            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              aria-label="Venue chat" aria-expanded={chatOpen} title="Venue Chat"
              className="relative rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20"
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
              className="inline-flex items-center gap-1 rounded-xl bg-oat-100/15 px-2 py-1 text-[11px] font-bold text-oat-50 hover:bg-terracotta-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline short:hidden">Café</span>
            </LeaveMatchButton>
          </div>
        )}
      </header>

      {/* Floating Event Toast */}
      {toast && (
        <div
          role="status" className={`crowd-notice pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-2xl border px-4 py-2 text-xs font-extrabold shadow-cozy ${
            toast.tone === "good"
              ? "border-sage-300 bg-sage-700 text-white"
              : toast.tone === "warn"
                ? "border-rose-300 bg-terracotta-700 text-white"
                : "border-amberwarm-400 bg-espresso text-amberwarm-100"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* ================= MAIN TOP-DOWN CROWD ARENA ================= */}
      <main className="crowd-arena relative flex min-h-0 flex-1 flex-col gap-2 bg-[#182938] p-2 sm:p-2.5 short:gap-1 short:p-1.5">
        {!tvMode && (canControl || (myRole === "seeker" && myEliminated)) && (
          <div className="crowd-role" data-role={myEliminated ? "jailed" : myJailed ? "jailed" : myRole}>
            <strong>
              {myEliminated ? (
                <Eye />
              ) : myJailed ? (
                <Lock />
              ) : myRole === "seeker" ? (
                <ShieldAlert />
              ) : (
                <Coffee />
              )}
              {myEliminated
                ? "Off-Duty"
                : myJailed
                  ? "Jailed"
                  : myRole === "seeker"
                    ? "Seeker"
                    : "Hider"}
            </strong>
            <span>
              {myEliminated
                ? `Out of Hearts · Watching ${activeSeekersCount} surviving Seeker${activeSeekersCount === 1 ? "" : "s"}`
                : myJailed
                  ? "Watch until the next round"
                  : myRole === "seeker"
                    ? publicState.phase === "HEAD_START"
                      ? "Wait for the gate to open"
                      : "Press Q for Callout · Catch fakes · +1♥ per capture!"
                    : blending
                      ? "Blending in · Move to stop"
                      : "Blend in with the guests"}
            </span>
            {showTaskChip && (
              <span className="crowd-task-chip" data-ready={taskSwitch || undefined} title={taskInfo.nextTask?.label}>
                <ListChecks aria-hidden="true" />
                Tasks {taskInfo.done}/{taskInfo.total}
                <em>
                  {taskInfo.nextTask
                    ? ` · ${taskSwitch ? "Press E: " : "Next: "}${taskInfo.nextTask.label}`
                    : " · All done!"}
                </em>
              </span>
            )}
            <b><span className="crowd-round">R{publicState.roundNumber}/{publicState.totalRounds} · </span>{myScore ?? 0} pts</b>
          </div>
        )}
        <div className="crowd-map relative min-h-0 flex-1">
          <CrowdHuntCanvas
            publicState={publicState}
            privateState={tvMode ? null : privateState}
            isSpectator={tvMode || isSpectator}
            cameraMode={tvMode || myEliminated ? "overview" : cameraMode}
            bursts={bursts}
            localInputRef={localInputRef}
            localPoseRef={localPoseRef}
            onRequestPoseSync={handleRequestPoseSync}
            onClickCaptureTarget={!tvMode && canCapture ? actorId => sendAction({ type: "CAPTURE", targetActorId: actorId }) : undefined}
            onOutOfRange={() => showNotice("Move closer to that guest.", "info")}
          />
          {/* Floating Hider Shuffled 4-Emote Callout Prompt (Normal Desktop & Mobile) */}
          {!tvMode && !isSpectator && activeCalloutPrompt && publicState.phase === "HUNTING" && (
            <div className="pointer-events-auto absolute bottom-3 left-1/2 z-30 w-[min(420px,calc(100%-16px))] -translate-x-1/2">
              {renderHiderCalloutPrompt(false)}
            </div>
          )}
          {/* Floating Seeker 4-Emote Callout Picker (Normal Desktop & Mobile) */}
          {!tvMode && !isSpectator && calloutPickerOpen && canCallout && (
            <div className="pointer-events-auto absolute bottom-3 left-1/2 z-30 w-[min(420px,calc(100%-16px))] -translate-x-1/2">
              {renderSeekerCalloutPicker()}
            </div>
          )}
          <MatchCountdownOverlay
            isCountingDown={publicState.phase === "HEAD_START"}
            remainingMs={publicState.phaseRemainingMs}
            isActivePlay={publicState.phase === "HUNTING"}
            sessionKey={`${matchSeq}-${publicState.roundNumber}-${publicState.venueId}`}
            badge={
              isSpectator
                ? `Round ${publicState.roundNumber} · Guard Gate`
                : myRole === "seeker"
                  ? `Round ${publicState.roundNumber} · Seeker`
                  : `Round ${publicState.roundNumber} · Hider`
            }
            subtitle={
              isSpectator || myRole === "seeker" ? "Gate opens in..." : "Find a spot!"
            }
            goLabel="HUNT!"
            goSubtitle={
              isSpectator
                ? "Seekers are on the prowl!"
                : myRole === "seeker"
                  ? "Gate open — catch the hiders!"
                  : "Hide & blend in!"
            }
            tone="hunt"
            roundIntro={crowdRoundIntro}
          />
        </div>
        {(publicState.phase === "ROUND_END" || isFinished) && publicState.lastRoundSummary && (
          <section className="crowd-reveal">
            <div role="status">
              <strong><Sparkles size={14} /> Round {publicState.roundNumber} · {publicState.venueName}</strong>
              <h2>{publicState.lastRoundSummary.winner === "seekers"
                ? "Seekers caught every hider"
                : publicState.lastRoundSummary.reason === "tasks_completed"
                  ? "All Tasks Completed — Hiders Win!"
                  : publicState.lastRoundSummary.reason === "out_of_strikes"
                  ? "Hiders win • All Seekers out of Hearts"
                  : "Time’s up • Hiders win"}</h2>
            </div>
            <ul aria-label="Round standings">
              {publicState.scoreboard.map(row => (
                <li key={row.userId} data-me={row.userId === myUserId}>
                  <span title={row.displayName}>{row.displayName}</span>
                  <small>
                    {row.role === "seeker"
                      ? row.eliminated
                        ? "Off-Duty 💔"
                        : `Seeker ♥${row.hearts}`
                      : row.jailed
                        ? "Jailed"
                        : "Escaped"}
                  </small>
                  <b>{row.score} pts</b>
                </li>
              ))}
            </ul>
          </section>
        )}

      </main>

      {/* ================= CONTROLS: DESKTOP BAR / GAME BOY PORTRAIT / MLBB LANDSCAPE ================= */}
      {!tvMode && canControl && privateState && (
        <MobileGamePad
          theme="slate"
          dataTour="ch-controls"
          ariaLabel="Crowd Hunt controls"
          className="crowd-pad"
          onMove={handlePadMove}
          moveDisabled={!canControl}
          mainAction={padMain}
          skills={padSkills}
          centerSlot={padStatus}
          desktopBar={
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-oat-300/35 bg-oat-50/95 px-3 py-2 shadow-cozy short:py-1">
              {/* Left: Desktop Keyboard Hints */}
              <div className="crowd-hints min-w-0">
                <div className="text-[11px] font-black text-espresso">
                  Move: WASD / Arrows
                </div>
                <div className="text-[10px] font-semibold text-espresso-muted">
                  {myRole === "seeker"
                    ? "Space or click guest to Capture · Q for Callout · Shift to Sprint"
                    : myJailed
                      ? "Stroll inside Jail or switch Watch Cam!"
                      : "E to Blend / Do Task · Shift to Sprint · 1–4 for Callout"}
                </div>
              </div>

              {/* Center: Mini Scoreboard Strip (Desktop) */}
              <div className="crowd-scores hidden items-center gap-1.5 lg:flex">
                {publicState.scoreboard.map((row) => (
                  <div
                    key={row.userId}
                    className={`rounded-xl border px-2 py-1 text-[10.5px] font-extrabold ${
                      row.userId === myUserId
                        ? "border-amberwarm-400 bg-amberwarm-100 text-espresso"
                        : "border-oat-300 bg-white text-espresso-soft"
                    }`}
                  >
                    <span className="truncate" title={row.displayName}>{row.displayName.split(" ")[0]}</span>
                    <span className="ml-1 font-mono text-espresso">{row.score}</span>
                  </div>
                ))}
              </div>

              {/* Right: Desktop Action Buttons */}
              <div className="crowd-actions flex items-center gap-1.5 sm:gap-2">
                {!myJailed && (
                  <button
                    type="button"
                    disabled={!canControl}
                    aria-label={`Hold to sprint, ${privateState.mySprintEnergy}% energy`}
                    aria-keyshortcuts="Shift"
                    onPointerDown={e => {
                      if (e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setSprintHeldTouch(true);
                    }}
                    onLostPointerCapture={() => setSprintHeldTouch(false)}
                    onPointerUp={() => setSprintHeldTouch(false)}
                    onPointerCancel={() => setSprintHeldTouch(false)}
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 px-3 py-1.5 text-xs font-black transition active:scale-95 ${
                      sprintHeldTouch
                        ? "border-amberwarm-400 bg-amberwarm-400 text-espresso shadow-inner"
                        : "border-oat-300 bg-white text-espresso hover:bg-amberwarm-100"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Zap className="h-3.5 w-3.5 text-amberwarm-600" /> Sprint
                    </span>
                    <div className="mt-1 h-1.5 w-12 overflow-hidden rounded-full bg-oat-200">
                      <div
                        className="h-full rounded-full bg-amberwarm-400 transition-all"
                        style={{ width: `${privateState.mySprintEnergy}%` }}
                      />
                    </div>
                  </button>
                )}

                {myRole === "seeker" ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canCallout}
                      onClick={() => setCalloutPickerOpen((v) => !v)}
                      aria-keyshortcuts="Q"
                      aria-expanded={calloutPickerOpen}
                      title="Café Callout (Q) — Freeze NPCs within 6.5 tiles and force Hiders to match your emote!"
                      className={`inline-flex items-center gap-1.5 rounded-2xl border-2 px-3.5 py-2.5 font-display text-sm font-black shadow-md transition active:scale-95 disabled:opacity-45 short:px-2.5 short:py-2 short:text-xs ${
                        calloutPickerOpen
                          ? "border-amberwarm-600 bg-amberwarm-400 text-espresso"
                          : "border-amberwarm-400 bg-espresso text-amberwarm-200 hover:brightness-110"
                      }`}
                    >
                      <Megaphone className="h-4 w-4" />
                      {myCalloutCooldownMs > 0
                        ? `${Math.ceil(myCalloutCooldownMs / 1000)}s`
                        : "Callout (Q)"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        publicState.phase !== "HUNTING" || privateState.myCaptureCooldownMs > 0
                      }
                      onClick={mainAction} aria-keyshortcuts="Space E"
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-terracotta-500 px-4 py-3 font-display text-sm font-black text-white shadow-md transition hover:bg-terracotta-700 active:scale-95 disabled:opacity-45 short:px-3 short:py-2 short:text-xs"
                    >
                      <Search className="h-4 w-4" />
                      {publicState.phase === "HEAD_START"
                        ? `Wait ${formatSec(publicState.phaseRemainingMs)}`
                        : privateState.myCaptureCooldownMs > 0
                          ? "Recovering"
                          : "Capture"}
                    </button>
                  </div>
                ) : myJailed ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={cycleCamera}
                      className="inline-flex items-center gap-1 rounded-2xl bg-espresso px-3.5 py-2.5 text-xs font-extrabold text-amberwarm-100 shadow-sm hover:brightness-110"
                    >
                      <Eye className="h-3.5 w-3.5" /> {camNextLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "EMOTE_BUBBLE", text: "Let me out! 🔒" })}
                      className="rounded-2xl border border-oat-300 bg-white px-3 py-2.5 text-xs font-extrabold text-espresso hover:bg-oat-200"
                    >
                      Emote
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canControl}
                      onClick={mainAction} aria-keyshortcuts="E Space" aria-label={taskSwitch && readyTask ? `Do task: ${readyTask.label}` : blending ? "Stop blending" : blendLabel}
                      className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-3 font-display text-sm font-black text-white shadow-md transition active:scale-95 short:px-3 short:py-2 short:text-xs ${
                        taskSwitch
                          ? "crowd-task-ready bg-amberwarm-600 hover:brightness-110"
                          : privateState.myActivity !== "none"
                          ? "bg-amberwarm-600 hover:brightness-110"
                          : "bg-sage-500 hover:bg-sage-700"
                      }`}
                    >
                      <Coffee className="h-4 w-4" />
                      {blendLabel}
                    </button>
                    <div className="crowd-activities">
                      {(["sit", "sip", "browse", "wave"] as const).map((act) => (
                        <button
                          key={act}
                          aria-pressed={privateState.myActivity === act}
                          type="button"
                          disabled={!canControl}
                          onClick={() =>
                            sendAction({
                              type: "BLEND_ACTION",
                              activity: act as Exclude<BlendActivity, "none">,
                            })
                          }
                          className={`rounded-xl border px-2 py-1.5 text-[10.5px] font-extrabold capitalize transition ${
                            privateState.myActivity === act
                              ? "border-sage-500 bg-sage-100 text-sage-700"
                              : "border-oat-300 bg-white text-espresso hover:bg-oat-200"
                          }`}
                        >
                          {act}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          }
        />
      )}

      {/* ================= CHAT DRAWER ================= */}
      {!tvMode && chatOpen && (
        <div role="region" aria-label="Venue chat"
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault();
              setChatOpen(false);
            }
            event.stopPropagation();
          }}
          className="game-chat fixed bottom-3 right-3 z-50 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border-2 border-espresso/25 bg-oat-50 shadow-cozy">
          <div className="flex items-center justify-between border-b border-oat-200 bg-espresso px-3.5 py-2 text-oat-50">
            <span className="font-display text-xs font-bold">Crowd Hunt Chat</span>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setChatOpen(false)}
              className="rounded-lg p-1 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div role="log" aria-label="Messages" className="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
            {chatMessages.length === 0 ? (
              <p className="text-center text-espresso-muted">
                Drop a quick bluff or taunt below!
              </p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="rounded-xl bg-oat-100 px-2.5 py-1.5">
                  <span className="font-extrabold text-terracotta-700">{m.senderName}: </span>
                  <span className="text-espresso">{m.message}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-oat-200 bg-oat-100/80 px-2 py-1.5">
            {CROWD_QUICK_LINES.slice(0, 4).map((line) => (
              <button
                key={line}
                type="button"
                onClick={() => handleSendChat(line, true)}
                className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-espresso shadow-sm hover:bg-amberwarm-100"
              >
                {line}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat(chatInput, false);
            }}
            className="flex items-center gap-1.5 border-t border-oat-200 bg-white p-2"
          >
            <input
              autoFocus aria-label="Chat message"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Say something..."
              maxLength={200}
              className="min-w-0 flex-1 rounded-xl bg-oat-100 px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit"
              aria-label="Send chat"
              className="rounded-xl bg-espresso p-1.5 text-amberwarm-100 hover:brightness-110"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* ================= FINAL 3-ROUND RESULTS MODAL ================= */}
      {isFinished && showVictoryModal && results && (
        <MatchResults
          slug="crowd-hunt"
          title={results.winningTeam === "Shared Crown" ? "Shared Crown!" : `${results.winningTeam} Wins!`}
          summary={results.headline}
          inspectLabel="Inspect Venue"
          onInspect={() => setShowVictoryModal(false)}
          rows={results.players.map((p) => {
            const row = publicState.scoreboard.find((s) => s.userId === p.userId);
            return {
              id: p.userId,
              name: p.displayName,
              winner: p.isWinner,
              score: `${p.score} pts`,
              detail: p.roleLabel ?? "",
              breakdown: {
                Captures: row?.captures ?? 0,
                Escapes: row?.escapes ?? 0,
                "Survival (s)": row?.survivalSec ?? 0,
                "False Arrests": row?.falseArrests ?? 0,
              },
            };
          })}
          myUserId={myUserId}
          isSpectator={isSpectator}
          votes={rematchStatus.votes}
          needed={rematchStatus.needed}
          onRematch={() => roomRef.current?.send("game.rematch")}
          onExit={() => onExitGame({ finished: true })}
        />
      )}

      {/* ================= LIVE GUIDED TUTORIAL COACH ================= */}
      {tutorialMode && !isSpectator && guideModel && (
        <GuidedTutorialCoach
          model={guideModel}
          onOpenRules={onOpenTutorial}
          onExitTutorial={() => onExitGame({ finished: isFinished })}
        />
      )}

      {/* Reopen results button if inspecting */}
      {isFinished && !showVictoryModal && results && (
        <button
          type="button"
          onClick={() => setShowVictoryModal(true)}
          className="crowd-results fixed bottom-20 right-4 z-40 inline-flex items-center gap-1.5 rounded-2xl bg-espresso px-4 py-2.5 text-xs font-extrabold text-amberwarm-100 shadow-cozy hover:brightness-110"
        >
          <Trophy className="h-4 w-4 text-amberwarm-400" /> Results
        </button>
      )}
    </div>
  );
}
