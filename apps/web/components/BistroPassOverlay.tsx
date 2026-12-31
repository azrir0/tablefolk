"use client";

import { KitchenMark, KitchenMessage } from "./KitchenArt";
import { GameStamp } from "./GameStamp";

import { VoiceChatDock } from "./VoiceChatDock";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Check,
  ChefHat,
  Compass,
  Eye,
  Flame,
  Hand,
  Heart,
  LayoutGrid,
  Megaphone,
  MessageCircle,
  Send,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Tv,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  BISTRO_QUICK_LINES,
  INGREDIENT_CATALOG,
  MAX_COUNTER_SLOTS,
  WAVE_SHORT_NAMES,
  type BistroClientAction,
  type BistroEvent,
  type BistroPrivateState,
  type BistroPublicPlayer,
  type BistroPublicState,
  type BistroShoutKey,
  type CounterItem,
  type IngredientId,
  type IngredientTone,
  type PassDirection,
} from "@tablefolk/game-bistro-pass";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import { buildBistroPassGuide } from "@/lib/guides/bistro-pass";
import { soundEngine } from "@/lib/sound";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { getPrepGestureKind } from "./ChefPassPrepPad";
import { ChefPassTabletop } from "./ChefPassTabletop";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import { FullscreenToggleButton } from "./FullscreenControls";
import {
  TvControllerShell,
  type ControllerStatusTone,
  type TvOverlayModeProps,
} from "./TvControllerShell";

interface BistroPassOverlayProps extends TvOverlayModeProps {
  gameRoomId: string;
  myUserId: string;
  tutorialMode?: boolean;
  speakingUserIds?: ReadonlySet<string>;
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

function shortInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function ingredientToneSurface(tone: IngredientTone): string {
  switch (tone) {
    case "tomato":
      return "bg-terracotta-100/90 border-terracotta-500/35 text-terracotta-700";
    case "herb":
      return "bg-sage-100 border-sage-300 text-sage-700";
    case "gold":
      return "bg-amberwarm-100 border-amberwarm-400/60 text-amberwarm-600";
    case "amber":
      return "bg-oat-200/90 border-amberwarm-400/50 text-espresso";
    case "earth":
      return "bg-oat-200 border-oat-300 text-espresso";
    case "salmon":
      return "bg-rose-50 border-rose-300/70 text-rose-800";
    case "berry":
      return "bg-rose-100/80 border-rose-400/50 text-rose-800";
    case "cocoa":
      return "bg-oat-300/75 border-espresso/30 text-espresso";
    case "cream":
    default:
      return "bg-oat-50 border-oat-300 text-espresso";
  }
}

function timerBarTone(ratio: number): { bar: string; text: string; urgent: boolean } {
  if (ratio <= 0.25) {
    return { bar: "bg-rose-600", text: "text-rose-700", urgent: true };
  }
  if (ratio <= 0.5) {
    return { bar: "bg-amberwarm-400", text: "text-amberwarm-600", urgent: false };
  }
  return { bar: "bg-sage-500", text: "text-sage-700", urgent: false };
}

export function BistroPassOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  speakingUserIds,
  onExitGame,
  onOpenTutorial,
  controllerMode = false,
  tvMode = false,
  onToggleControllerMode,
}: BistroPassOverlayProps) {
  const [disconnected, setDisconnected] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [publicState, setPublicState] = useState<BistroPublicState | null>(null);
  const [privateState, setPrivateState] = useState<BistroPrivateState | null>(null);
  const [results, setResults] = useState<GameResultSummary | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<{ text: string; tone: "good" | "warn" | "info" } | null>(null);
  const [rematchStatus, setRematchStatus] = useState<{ votes: string[]; needed: number }>({
    votes: [],
    needed: 1,
  });
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [botControlledUserIds, setBotControlledUserIds] = useState<string[]>([]);
  const [spectatorCount, setSpectatorCount] = useState(0);

  // Tactile local selection & UI state
  const [controlMode, setControlMode] = useState<"table" | "tap">("table");
  const [arrivalDirections, setArrivalDirections] = useState<
    Map<string, "left" | "right" | "chute">
  >(() => new Map());
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [lanePulse, setLanePulse] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const [showVictoryModal, setShowVictoryModal] = useState(true);
  const [showPeekRing, setShowPeekRing] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => !soundEngine.isMuted());
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatOpenRef = useRef(false);
  const prevPhaseRef = useRef<string>("");
  const controlModeRef = useRef<"table" | "tap">("table");

  useEffect(() => {
    setSoundEnabled(!soundEngine.isMuted());
    return soundEngine.subscribe(() => setSoundEnabled(!soundEngine.isMuted()));
  }, []);

  useEffect(() => {
    controlModeRef.current = controlMode;
  }, [controlMode]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("tablefolk_bistro_controls");
      if (saved === "tap" || saved === "table") {
        setControlMode(saved);
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const toggleControlMode = () => {
    setControlMode((cur) => {
      const next = cur === "table" ? "tap" : "table";
      try {
        window.localStorage.setItem("tablefolk_bistro_controls", next);
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatOpen, chatMessages.length]);

  const showNotice = (text: string, tone: "good" | "warn" | "info" = "info") => {
    setActionToast({ text, tone });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 3200);
  };

  const triggerLanePulse = (dir: PassDirection) => {
    setLanePulse((prev) => ({
      left: dir === "left" ? true : prev.left,
      right: dir === "right" ? true : prev.right,
    }));
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => {
      setLanePulse({ left: false, right: false });
    }, 520);
  };

  // Connect to Colyseus BistroPassRoom
  useEffect(() => {
    let active = true;
    let finished = false;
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
            publicState: BistroPublicState;
            privateState: BistroPrivateState | null;
            isSpectator: boolean;
            botControlledUserIds?: string[];
            results?: GameResultSummary | null;
            events?: BistroEvent[];
          }) => {
            finished = payload.publicState.phase === "FINISHED";
            setPublicState(payload.publicState);
            setPrivateState(payload.privateState);
            setIsSpectator(Boolean(payload.isSpectator));
            setResults(payload.results ?? null);
            if (payload.botControlledUserIds) {
              setBotControlledUserIds(payload.botControlledUserIds);
            }

            if (payload.publicState.phase === "FINISHED" && prevPhaseRef.current !== "FINISHED") {
              setShowVictoryModal(true);
            }
            if (prevPhaseRef.current === "FINISHED" && payload.publicState.phase !== "FINISHED") {
              setRematchStatus({ votes: [], needed: 1 });
              setShowVictoryModal(false);
            }
            if (payload.publicState.phase !== prevPhaseRef.current) {
              setSelectedItemId(null);
            }
            prevPhaseRef.current = payload.publicState.phase;

            // Cozy tabletop audio & lane cues for live kitchen events
            for (const ev of payload.events ?? []) {
              if (ev.type === "ITEM_PREPPED" && ev.playerId === myUserId) {
                if (controlModeRef.current === "tap") {
                  const gesture = getPrepGestureKind(ev.ingredientId);
                  if (gesture === "chop") soundEngine.playKnifeChop(2);
                  else if (gesture === "stir") soundEngine.playKitchenWhisk(0.8);
                  else soundEngine.playPanSizzle(0.8);
                  soundEngine.playOvenDing();
                }
              } else if (ev.type === "ITEM_PLATED" && ev.playerId === myUserId) {
                soundEngine.playPlateSnap();
              } else if (ev.type === "DISH_COMPLETED") {
                if (ev.playerId === myUserId) {
                  soundEngine.playOrderBell();
                  showNotice(
                    `${ev.recipeEmoji} ${ev.recipeName} served! +${ev.pointsAwarded} pts${ev.comboStreak >= 2 ? ` · ${ev.comboStreak}× Streak!` : ""}`,
                    "good"
                  );
                } else {
                  soundEngine.playScoreChime();
                }
              } else if (ev.type === "ITEM_PASSED") {
                if (ev.fromPlayerId === myUserId) {
                  soundEngine.playItemThrow();
                  triggerLanePulse(ev.direction);
                } else if (ev.toPlayerId === myUserId) {
                  soundEngine.playItemPickup();
                  // If someone passed Right to me, it arrived from my Left lane (and vice versa!)
                  const arrivedFrom: "left" | "right" =
                    ev.direction === "right" ? "left" : "right";
                  triggerLanePulse(arrivedFrom);
                  setArrivalDirections((prev) => {
                    const next = new Map(prev);
                    next.set(ev.itemId, arrivedFrom);
                    if (next.size > 40) {
                      const oldestKey = next.keys().next().value;
                      if (oldestKey !== undefined) next.delete(oldestKey);
                    }
                    return next;
                  });
                }
              } else if (ev.type === "ITEM_TRASHED" && ev.playerId === myUserId) {
                soundEngine.playTrashDrop();
              } else if (ev.type === "CHEF_SHOUT") {
                soundEngine.playShoutCue(
                  ev.shoutKey === "counter_full" || ev.shoutKey === "need_ingredient"
                );
              } else if (ev.type === "ORDER_EXPIRED") {
                soundEngine.playWrongBuzz();
                showNotice(
                  `Order expired (${ev.recipeName})! ${ev.heartsRemaining} Hearts left!`,
                  "warn"
                );
              } else if (ev.type === "WAVE_COMPLETED") {
                soundEngine.playTaskComplete();
              } else if (ev.type === "WAVE_STARTED") {
                soundEngine.playCountdownGo();
              } else if (ev.type === "GAME_FINISHED") {
                if (ev.outcome === "victory") soundEngine.playVictory();
                else soundEngine.playDefeat();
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
          setConnectError((err as Error).message || "Unable to connect to Chef Pass.");
        }
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      void roomRef.current?.leave();
      roomRef.current = null;
    };
  }, [retryCount, gameRoomId, myUserId]);

  const sendAction = (action: BistroClientAction) => {
    roomRef.current?.send("game.action", action);
  };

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

  const myPlayer: BistroPublicPlayer | null = useMemo(() => {
    if (!publicState) return null;
    return publicState.players.find((p) => p.userId === myUserId) ?? publicState.players[0] ?? null;
  }, [publicState, myUserId]);


  // Clear local selection if the selected item left our counter
  useEffect(() => {
    if (!selectedItemId || !myPlayer) return;
    if (!myPlayer.counter.some((c) => c.id === selectedItemId)) {
      setSelectedItemId(null);
    }
  }, [myPlayer, selectedItemId]);

  const myMissingIngredients = useMemo<IngredientId[]>(() => {
    if (!myPlayer) return [];
    const seen = new Set<IngredientId>();
    const out: IngredientId[] = [];
    for (const s of myPlayer.activeOrder.slots) {
      if (!s.filled && !seen.has(s.ingredientId)) {
        seen.add(s.ingredientId);
        out.push(s.ingredientId);
      }
    }
    return out;
  }, [myPlayer]);

  const serving = !isSpectator && !disconnected && publicState?.phase === "SERVING";
  const firstMissing = myMissingIngredients[0];
  const fireShout = useCallback((shoutKey: BistroShoutKey, ingredientId?: IngredientId) => {
    if (!serving) return;
    const action: BistroClientAction = { type: "SHOUT", shoutKey, ...(ingredientId ? { ingredientId } : {}) };
    roomRef.current?.send("game.action", action);
  }, [serving]);

  useEffect(() => {
    if (!serving) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing ||
        document.querySelector("dialog[open]") || (e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      const keys: Record<string, BistroShoutKey> = {
        Digit1: "need_ingredient", Digit2: "pass_left", Digit3: "pass_right",
        Digit4: "counter_full", Digit5: "dish_up",
      };
      const key = keys[e.code];
      if (!key || (key === "need_ingredient" && !firstMissing)) return;
      e.preventDefault();
      fireShout(key, key === "need_ingredient" ? firstMissing : undefined);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fireShout, firstMissing, serving]);

  // Order the Kitchen Ring visually so "You" sit clearly marked in seat order
  const ringPlayers = useMemo(() => {
    if (!publicState) return [];
    return publicState.players;
  }, [publicState]);

  const guideModel = useMemo(() => {
    if (!publicState || !myPlayer || !privateState) return null;
    const hasReadyToPlate = myPlayer.counter.some(
      (c) => privateState.selfItemStatus[c.id] === "plate_ready"
    );
    const hasNeedsPrep = myPlayer.counter.some(
      (c) => privateState.selfItemStatus[c.id] === "needs_prep"
    );
    const hasTeammateRelayItem = myPlayer.counter.some((c) => {
      if (privateState.selfItemStatus[c.id] !== "other") return false;
      const hint = privateState.itemHints[c.id];
      if (hint) return hint.direction === "left" || hint.direction === "right";
      return (
        privateState.leftNeighbor.directNeeds.includes(c.ingredientId) ||
        privateState.rightNeighbor.directNeeds.includes(c.ingredientId) ||
        privateState.leftNeighbor.chainNeeds.includes(c.ingredientId) ||
        privateState.rightNeighbor.chainNeeds.includes(c.ingredientId)
      );
    });
    const hasCompostableClutter = myPlayer.counter.some((c) => {
      const hint = privateState.itemHints[c.id];
      return hint?.direction === "none";
    });
    const firstMissingId = myMissingIngredients[0] ?? null;

    return buildBistroPassGuide({
      phase: publicState.phase,
      wave: publicState.wave,
      hearts: publicState.hearts,
      maxHearts: publicState.maxHearts,
      totalDishesServed: publicState.totalDishesServed,
      myDishesCompleted: myPlayer.stats.dishesCompleted,
      myItemsPassed: myPlayer.stats.itemsPassed,
      myPrepsDone: myPlayer.stats.prepsDone,
      myCounterCount: myPlayer.counterCount,
      hasReadyToPlate,
      hasNeedsPrep,
      hasTeammateRelayItem,
      hasCompostableClutter,
      firstMissingIngredientName: firstMissingId
        ? INGREDIENT_CATALOG[firstMissingId].name
        : null,
      compassEnabled: publicState.compassEnabled,
      outcome: publicState.outcome,
      michelinStars: publicState.michelinStars,
    });
  }, [publicState, myPlayer, privateState, myMissingIngredients]);

  if (connectError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amberwarm-100 text-amberwarm-600">
            <ChefHat className="h-7 w-7" />
          </div>
          <h2 className="mt-3 font-display text-xl font-bold text-espresso">
            Kitchen Connection Lost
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

  if (!publicState || !myPlayer) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/75 p-4 backdrop-blur-sm">
        <div className="flex items-center gap-3 rounded-3xl border-2 border-amberwarm-400/70 bg-oat-50 px-6 py-4 text-espresso shadow-cozy">
          <ChefHat className="h-7 w-7 animate-bounce text-terracotta-500" />
          <span className="font-display text-sm font-bold">
            Preheating the Sunlit Bistro Kitchen...
          </span>
        </div>
      </div>
    );
  }

  const isFinished = publicState.phase === "FINISHED";
  const isIntermission = publicState.phase === "WAVE_INTERMISSION";
  const canPlay = !isSpectator && publicState.phase === "SERVING";

  const order = myPlayer.activeOrder;
  const orderRatio = Math.max(0, Math.min(1, order.remainingMs / Math.max(1, order.totalMs)));
  const orderSec = Math.max(0, Math.ceil(order.remainingMs / 1000));
  const timerStyle = timerBarTone(orderRatio);

  const waveProgressPct = Math.min(
    100,
    Math.round((publicState.waveDishesCompleted / Math.max(1, publicState.waveDishTarget)) * 100)
  );

  const leftLane = privateState?.leftNeighbor ?? null;
  const rightLane = privateState?.rightNeighbor ?? null;

  const requestedItem = (neighborId?: string) => {
    const shout = publicState.players.find(p => p.userId === neighborId)?.activeShout;
    return shout?.shoutKey === "need_ingredient" ? shout.ingredientId : null;
  };
  const leftRequest = requestedItem(leftLane?.userId);
  const rightRequest = requestedItem(rightLane?.userId);

  const handlePassSelected = (direction: PassDirection) => {
    if (!canPlay || !selectedItemId) return;
    sendAction({ type: "PASS_INGREDIENT", itemId: selectedItemId, direction });
    setSelectedItemId(null);
  };

  const handleTicketSlotClick = (ingredientId: IngredientId, filled: boolean, requiresPrep: boolean) => {
    if (!canPlay || filled) return;
    // Check if we already have a ready or unprepped matching item on our counter!
    const readyItem = myPlayer.counter.find(
      (c) => c.ingredientId === ingredientId && (!requiresPrep || c.prepped)
    );
    if (readyItem) {
      sendAction({ type: "PLATE_INGREDIENT", itemId: readyItem.id });
      return;
    }
    const rawItem = myPlayer.counter.find(
      (c) => c.ingredientId === ingredientId && !c.prepped
    );
    if (rawItem) {
      sendAction({ type: "PREP_INGREDIENT", itemId: rawItem.id });
      return;
    }
    // Otherwise fire a helpful 1-click Shout requesting that exact ingredient!
    sendAction({ type: "SHOUT", shoutKey: "need_ingredient", ingredientId });
  };


  const renderNeighborLane = (
    direction: PassDirection,
    lane: NonNullable<BistroPrivateState["leftNeighbor"]>
  ) => {
    const isLeft = direction === "left";
    const pulsing = isLeft ? lanePulse.left : lanePulse.right;
    const canDropSelected = Boolean(canPlay && selectedItemId && !lane.isCounterFull);
    const requested = isLeft ? leftRequest : rightRequest;
    const canSupply = requested && myPlayer.counter.some(item => item.ingredientId === requested);
    const uniqueDirect = Array.from(new Set(lane.directNeeds));
    const uniqueChain = lane.chainNeeds.slice(0, 4);

    return (
      <div
        data-request={canSupply && !lane.isCounterFull ? "available" : undefined}
        role={canDropSelected ? "button" : undefined}
        tabIndex={canDropSelected ? 0 : undefined}
        onClick={() => {
          if (canDropSelected) handlePassSelected(direction);
        }}
        onKeyDown={(e) => {
          if (canDropSelected && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            handlePassSelected(direction);
          }
        }}
        className={`flex flex-col justify-between rounded-2xl border-2 p-2.5 transition short:rounded-xl short:p-1.5 ${
          lane.isCounterFull
            ? "border-terracotta-500/80 bg-terracotta-100/75"
            : canDropSelected
              ? "cursor-pointer border-sage-500 bg-sage-100/90 shadow-md ring-2 ring-sage-300 hover:brightness-[0.98]"
              : pulsing
                ? "border-amberwarm-400 bg-amberwarm-100/90 shadow-md"
                : "border-oat-300 bg-oat-50/95 shadow-sm"
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-1">
            <div className="flex min-w-0 items-center gap-1 text-[11px] font-extrabold text-espresso short:text-[10px]">
              {isLeft && <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-terracotta-500" />}
              <span className="truncate">
                {isLeft ? "Left" : "Right"} · {firstName(lane.displayName)}
              </span>
              {!isLeft && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-sage-700" />}
            </div>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black short:text-[9px] ${
                lane.isCounterFull
                  ? "animate-pulse bg-terracotta-500 text-white"
                  : lane.counterCount >= 5
                    ? "bg-amberwarm-400/40 text-espresso"
                    : "bg-oat-200 text-espresso-soft"
              }`}
            >
              {lane.isCounterFull ? "FULL 6/6" : `${lane.counterCount}/6`}
            </span>
          </div>

          {requested && (
            <div role="status" className="bistro-request">
              {canSupply ? "On hand" : "Requested"} · {INGREDIENT_CATALOG[requested].name}
            </div>
          )}
          {/* Direct Neighbor Requests */}
          <div className="mt-1.5 short:mt-1">
            <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-espresso-muted short:text-[8.5px]">
              Needs Now
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {uniqueDirect.length === 0 ? (
                <span className="text-[10px] font-semibold text-espresso-muted">Plating!</span>
              ) : (
                uniqueDirect.map((ingId) => {
                  const meta = INGREDIENT_CATALOG[ingId];
                  return (
                    <span
                      key={ingId}
                      className={`inline-flex items-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-[10.5px] font-extrabold short:px-1 short:text-[9.5px] ${ingredientToneSurface(meta.tone)}`}
                    >
                      <span><KitchenMark symbol={meta.emoji} /></span>
                      <span className="hidden sm:inline short:inline">{meta.name}</span>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Down-the-line Chain Requests */}
          {uniqueChain.length > 0 && (
            <div className="mt-1.5 border-t border-oat-200/80 pt-1 short:hidden">
              <div className="text-[9px] font-bold uppercase tracking-wider text-espresso-muted">
                Down the line {isLeft ? "←" : "→"}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {uniqueChain.map((ingId) => {
                  const meta = INGREDIENT_CATALOG[ingId];
                  return (
                    <span
                      key={ingId}
                      title={`Chef further ${direction} needs ${meta.name}`}
                      className="inline-flex items-center gap-0.5 rounded-md bg-oat-200/75 px-1.5 py-0.5 text-[10px] font-bold text-espresso-soft"
                    >
                      <KitchenMark symbol={meta.emoji} />
                      <span className="hidden xl:inline">{meta.name}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {canDropSelected && (
          <div className="mt-1.5 rounded-xl bg-sage-500 px-2 py-1 text-center text-[10.5px] font-extrabold text-white shadow-sm short:mt-1 short:py-0.5 short:text-[9.5px]">
            {isLeft ? "← Tap to Pass Left" : "Tap to Pass Right →"}
          </div>
        )}
      </div>
    );
  };

  const renderCounterSlot = (slotIndex: number, item: CounterItem | undefined) => {
    if (!item) {
      return (
        <div
          key={`empty_${slotIndex}`}
          className="flex min-h-[116px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-oat-300/90 bg-oat-50/55 p-2 text-center short:min-h-[82px] short:rounded-xl short:p-1"
        >
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted/65 short:text-[9px]">
            Slot {slotIndex + 1}
          </span>
          <span className="mt-0.5 text-[9.5px] font-semibold text-espresso-muted/55 short:hidden">
            Open
          </span>
        </div>
      );
    }

    const meta = INGREDIENT_CATALOG[item.ingredientId];
    const selfStatus = privateState?.selfItemStatus[item.id] ?? "other";
    const hint = privateState?.itemHints[item.id];
    const isSelected = selectedItemId === item.id;

    const passLeftBlocked = Boolean(leftLane?.isCounterFull);
    const passRightBlocked = Boolean(rightLane?.isCounterFull);
    const recommendLeft = Boolean(publicState.compassEnabled && hint?.direction === "left");
    const recommendRight = Boolean(publicState.compassEnabled && hint?.direction === "right");
    const recommendCompost = Boolean(
      publicState.compassEnabled && hint?.direction === "none" && selfStatus === "other"
    );

    const cardBorder =
      selfStatus === "plate_ready"
        ? "border-sage-500 bg-gradient-to-b from-white to-sage-100/75 shadow-[0_0_0_2px_rgba(51,115,85,0.18)]"
        : selfStatus === "needs_prep"
          ? "border-amberwarm-400 bg-gradient-to-b from-white to-amberwarm-100/80 shadow-[0_0_0_2px_rgba(235,179,84,0.25)]"
          : isSelected
            ? "border-espresso bg-white ring-2 ring-amberwarm-400/70"
            : recommendLeft || recommendRight
              ? "border-oat-300 bg-white shadow-sm"
              : "border-oat-300/80 bg-oat-50/90";

    const passedByChef = item.passedByUserId
      ? publicState.players.find((p) => p.userId === item.passedByUserId)
      : null;

    return (
      <div
        key={item.id}
        onClick={() => {
          if (!canPlay) return;
          soundEngine.playBrushClick();
          setSelectedItemId((cur) => (cur === item.id ? null : item.id));
        }}
        className={`relative flex min-h-[116px] flex-col justify-between rounded-2xl border-2 p-2 transition short:min-h-[82px] short:rounded-xl short:p-1.5 ${cardBorder} ${
          canPlay ? "cursor-pointer" : ""
        }`}
      >
        {/* Top Direction / Compass Cue Pill */}
        <div className="flex items-center justify-between gap-1">
          {selfStatus === "plate_ready" ? (
            <span className="truncate rounded-md bg-sage-500 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-white">
              ✓ Plate!
            </span>
          ) : selfStatus === "needs_prep" ? (
            <span className="truncate rounded-md bg-amberwarm-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-espresso">
              <KitchenMark symbol="🔪" /> Prep
            </span>
          ) : recommendLeft ? (
            <span
              className={`inline-flex items-center gap-0.5 truncate rounded-md px-1.5 py-0.5 text-[9px] font-black ${
                hint?.urgent
                  ? "animate-pulse bg-terracotta-500 text-white"
                  : "bg-espresso text-amberwarm-100"
              }`}
              title={`Shortest path to ${hint?.targetName}: ${hint?.hops} left`}
            >
              ← Left {hint && hint.hops > 1 ? `(${hint.hops})` : ""}
            </span>
          ) : recommendRight ? (
            <span
              className={`inline-flex items-center gap-0.5 truncate rounded-md px-1.5 py-0.5 text-[9px] font-black ${
                hint?.urgent
                  ? "animate-pulse bg-terracotta-500 text-white"
                  : "bg-espresso text-amberwarm-100"
              }`}
              title={`Shortest path to ${hint?.targetName}: ${hint?.hops} right`}
            >
              Right {hint && hint.hops > 1 ? `(${hint.hops})` : ""} →
            </span>
          ) : recommendCompost ? (
            <span className="truncate rounded-md bg-oat-200 px-1.5 py-0.5 text-[9px] font-bold text-espresso-muted">
              Compost?
            </span>
          ) : (
            <span className="truncate rounded-md bg-oat-200/70 px-1.5 py-0.5 text-[9px] font-bold text-espresso-muted">
              Slot {slotIndex + 1}
            </span>
          )}

          {item.prepped && (
            <span
              title={`${meta.preppedLabel} (Prepped)`}
              className="shrink-0 rounded-md bg-sage-100 px-1 py-0.5 text-[8.5px] font-black text-sage-700"
            >
              ✓ {meta.preppedLabel}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!canPlay}
          aria-pressed={isSelected}
          aria-label={`Select ${meta.name} to pass`}
          className="my-1 flex items-center justify-center gap-1.5 text-center short:my-0.5"
        >
          <span className="text-2xl leading-none short:text-lg" aria-hidden="true">
            <KitchenMark symbol={meta.emoji} />
          </span>
          <div className="min-w-0 text-left">
            <div className="truncate font-display text-xs font-bold leading-tight text-espresso short:text-[10.5px]">
              {meta.name}
            </div>
            {passedByChef && (
              <div className="truncate text-[9px] font-semibold text-espresso-muted short:hidden">
                from {firstName(passedByChef.displayName)}
              </div>
            )}
          </div>
        </button>

        {/* Big Tactile Action Buttons */}
        {canPlay && (
          <div
            className="space-y-1 short:space-y-0.5"
            onClick={(e) => e.stopPropagation()}
          >
            {selfStatus === "plate_ready" && (
              <button
                type="button"
                onClick={() => sendAction({ type: "PLATE_INGREDIENT", itemId: item.id })}
                className="flex w-full items-center justify-center gap-1 rounded-xl bg-sage-500 px-2 py-1.5 font-display text-[11px] font-extrabold text-white shadow-sm transition hover:bg-sage-700 active:scale-95 short:rounded-lg short:py-0.5 short:text-[10px]"
              >
                <Check className="h-3.5 w-3.5 stroke-[3]" /> Plate
              </button>
            )}

            {selfStatus === "needs_prep" && (
              <button
                type="button"
                onClick={() => sendAction({ type: "PREP_INGREDIENT", itemId: item.id })}
                className="flex w-full items-center justify-center gap-1 rounded-xl bg-amberwarm-400 px-2 py-1.5 font-display text-[11px] font-extrabold text-espresso shadow-sm transition hover:brightness-95 active:scale-95 short:rounded-lg short:py-0.5 short:text-[10px]"
              >
                <KitchenMark symbol="🔪" /> {meta.prepVerb}
              </button>
            )}

            <div className="pass-directions flex items-center gap-1">
              <button
                type="button"
                disabled={passLeftBlocked}
                onClick={() =>
                  sendAction({
                    type: "PASS_INGREDIENT",
                    itemId: item.id,
                    direction: "left",
                  })
                }
                title={
                  passLeftBlocked
                    ? `${leftLane?.displayName ?? "Left"}'s counter is full (6/6)!`
                    : `Pass Left to ${leftLane?.displayName ?? "Left Neighbor"}`
                }
                aria-label={`Pass ${meta.name} left`}
                className={`flex flex-1 items-center justify-center rounded-xl py-1 text-xs font-black transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 short:rounded-lg short:py-0.5 short:text-[10.5px] ${
                  leftRequest === item.ingredientId
                    ? "animate-pulse bg-terracotta-500 text-white shadow-md ring-2 ring-amberwarm-400 hover:bg-terracotta-700"
                    : recommendLeft
                      ? "bg-terracotta-500 text-white shadow-sm ring-2 ring-amberwarm-400 hover:bg-terracotta-700"
                      : "bg-oat-200 text-espresso hover:bg-oat-300"
                }`}
              >
                ←
              </button>

              {!item.prepped && selfStatus === "other" && publicState.wave >= 2 && (
                <button
                  type="button"
                  onClick={() => sendAction({ type: "PREP_INGREDIENT", itemId: item.id })}
                  title={`Pre-${meta.prepVerb} ${meta.name} before passing`}
                  aria-label={`Prep ${meta.name}`}
                  className="flex items-center justify-center rounded-xl bg-amberwarm-100 px-1.5 py-1 text-[10.5px] font-extrabold text-amberwarm-600 transition hover:bg-amberwarm-400/40 active:scale-95 short:rounded-lg short:px-1 short:py-0.5"
                >
                  <KitchenMark symbol="🔪" />
                </button>
              )}

              <button
                type="button"
                disabled={passRightBlocked}
                onClick={() =>
                  sendAction({
                    type: "PASS_INGREDIENT",
                    itemId: item.id,
                    direction: "right",
                  })
                }
                title={
                  passRightBlocked
                    ? `${rightLane?.displayName ?? "Right"}'s counter is full (6/6)!`
                    : `Pass Right to ${rightLane?.displayName ?? "Right Neighbor"}`
                }
                aria-label={`Pass ${meta.name} right`}
                className={`flex flex-1 items-center justify-center rounded-xl py-1 text-xs font-black transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 short:rounded-lg short:py-0.5 short:text-[10.5px] ${
                  rightRequest === item.ingredientId
                    ? "animate-pulse bg-sage-500 text-white shadow-md ring-2 ring-amberwarm-400 hover:bg-sage-700"
                    : recommendRight
                      ? "bg-sage-500 text-white shadow-sm ring-2 ring-amberwarm-400 hover:bg-sage-700"
                      : "bg-oat-200 text-espresso hover:bg-oat-300"
                }`}
              >
                →
              </button>

              <button
                type="button"
                onClick={() => sendAction({ type: "TRASH_INGREDIENT", itemId: item.id })}
                title={`Compost ${meta.name}`}
                aria-label={`Compost ${meta.name}`}
                className={`flex items-center justify-center rounded-xl px-1.5 py-1 transition active:scale-95 short:rounded-lg short:px-1 short:py-0.5 ${
                  recommendCompost || myPlayer.counterCount >= 5
                    ? "bg-terracotta-100 text-terracotta-700 ring-1 ring-terracotta-500/40 hover:bg-terracotta-500 hover:text-white"
                    : "bg-oat-200/75 text-espresso-muted hover:bg-terracotta-100 hover:text-terracotta-700"
                }`}
              >
                <Trash2 className="h-3.5 w-3.5 short:h-3 short:w-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const starLabel =
    publicState.outcome === "victory"
      ? `${"★".repeat(publicState.michelinStars)}${"☆".repeat(3 - publicState.michelinStars)} Michelin Café Rating!`
      : "Dinner Rush Closed the Kitchen";

  // ================= 10-FOOT LIVING ROOM TV ORDER RAIL MODE =================
  if (tvMode) {
    const chefCount = ringPlayers.length;
    const tvGridCols =
      chefCount <= 2
        ? "grid-cols-1 md:grid-cols-2"
        : chefCount === 3
          ? "grid-cols-1 md:grid-cols-3"
          : chefCount === 4
            ? "grid-cols-2 xl:grid-cols-4"
            : chefCount <= 6
              ? "grid-cols-2 lg:grid-cols-3"
              : "grid-cols-2 lg:grid-cols-4";

    return (
      <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-gradient-to-b from-[#231915] via-[#2b1f1a] to-[#1a120e] text-oat-50 select-none">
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

        {/* Giant 10-Foot Bistro Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b-2 border-amberwarm-400/35 bg-[#19120e]/95 px-6 py-3.5 shadow-xl">
          <div className="flex items-center gap-3">
            <GameStamp slug="bistro-pass" />
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-amberwarm-100">
                  Chef Pass · Order Rail
                </h1>
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-black uppercase tracking-wider ${
                    publicState.compassEnabled
                      ? "border-sage-400/50 bg-sage-600/30 text-sage-100"
                      : "border-terracotta-400/60 bg-terracotta-600/35 text-terracotta-100"
                  }`}
                >
                  {publicState.mode === "cozy" ? "Cozy · Compass ON" : "Chaos Rush"}
                </span>
              </div>
              <p className="text-xs font-bold text-oat-300">
                {publicState.playerCount} Chefs in the Ring · Pass ingredients Left ← or Right →
              </p>
            </div>
          </div>

          {/* Big Wave, Hearts & Scoreboard Readout */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Wave Progress */}
            <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/35 bg-black/35 px-4 py-2">
              <span className="font-display text-base font-bold text-amberwarm-300">
                Wave {publicState.wave}/3 · {WAVE_SHORT_NAMES[publicState.wave]}
              </span>
              <div className="h-3 w-28 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-amberwarm-400 transition-all duration-300"
                  style={{ width: `${waveProgressPct}%` }}
                />
              </div>
              <span className="font-mono text-base font-black text-white">
                {publicState.waveDishesCompleted}/{publicState.waveDishTarget}
              </span>
            </div>

            {/* Huge Kitchen Hearts */}
            <div
              className={`flex items-center gap-1 rounded-2xl border px-3.5 py-2 ${
                publicState.hearts <= 2
                  ? "animate-pulse border-rose-400 bg-rose-700/55"
                  : "border-white/15 bg-black/35"
              }`}
              aria-label={`Kitchen Hearts ${publicState.hearts} of ${publicState.maxHearts}`}
            >
              {Array.from({ length: publicState.maxHearts }, (_, i) => {
                const alive = i < publicState.hearts;
                return (
                  <Heart
                    key={i}
                    className={`h-6 w-6 transition ${
                      alive
                        ? "fill-rose-400 text-rose-300 drop-shadow-[0_0_8px_rgba(251,113,133,0.7)]"
                        : "fill-transparent text-white/20"
                    }`}
                  />
                );
              })}
            </div>

            {/* Team Score & Combo */}
            <div className="flex items-center gap-2.5 rounded-2xl border border-amberwarm-400/35 bg-black/35 px-4 py-2">
              {publicState.comboStreak >= 2 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amberwarm-400/20 px-2.5 py-0.5 font-mono text-sm font-black text-amberwarm-300">
                  <Flame className="h-4 w-4 fill-amberwarm-400" />×{publicState.comboStreak}
                </span>
              )}
              <span className="font-mono text-lg font-black text-white">
                {publicState.teamScore} pts
              </span>
              <span className="text-xs font-extrabold text-oat-300">
                ({publicState.totalDishesServed} served)
              </span>
            </div>
          </div>
        </header>

        {/* Wave Intermission Celebration Banner */}
        {isIntermission && (
          <div className="mx-6 mt-4 flex items-center justify-between gap-4 rounded-3xl border-2 border-amberwarm-400 bg-gradient-to-r from-amberwarm-400/25 via-sage-700/35 to-amberwarm-400/25 px-6 py-4 shadow-2xl">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amberwarm-400 text-espresso shadow">
                <Sparkles className="h-7 w-7" />
              </span>
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Wave {publicState.wave} Complete!
                </h2>
                <p className="text-sm font-semibold text-oat-200">
                  {publicState.wave === 1
                    ? "Main Courses incoming — prep raw ingredients on your phone before plating!"
                    : "Desserts incoming — coordinate relays across the ring!"}
                </p>
              </div>
            </div>
            <span className="rounded-2xl bg-amberwarm-400 px-5 py-2 font-mono text-2xl font-black text-espresso">
              {Math.max(1, Math.ceil(publicState.intermissionRemainingMs / 1000))}s
            </span>
          </div>
        )}

        {/* Giant 10-Foot Dish Cards Grid */}
        <main className="flex min-h-0 flex-1 flex-col p-5 sm:p-6">
          <div className={`grid flex-1 gap-4 ${tvGridCols}`}>
            {ringPlayers.map((chef, idx) => {
              const chefOrder = chef.activeOrder;
              const chefRatio = Math.max(
                0,
                Math.min(1, chefOrder.remainingMs / Math.max(1, chefOrder.totalMs))
              );
              const chefSec = Math.max(0, Math.ceil(chefOrder.remainingMs / 1000));
              const chefTimer = timerBarTone(chefRatio);
              const leftNeighbor = ringPlayers[(idx - 1 + chefCount) % chefCount];
              const rightNeighbor = ringPlayers[(idx + 1) % chefCount];
              const isSpeaking = Boolean(speakingUserIds?.has(chef.userId));

              return (
                <article
                  key={chef.userId}
                  className={`relative flex flex-col justify-between rounded-3xl border-2 p-4 shadow-2xl transition ${
                    chefTimer.urgent
                      ? "border-rose-400 bg-gradient-to-b from-[#3d1f1f] to-[#281515] ring-2 ring-rose-500/45"
                      : chef.isCounterFull
                        ? "border-terracotta-400 bg-gradient-to-b from-[#3c241b] to-[#261813]"
                        : "border-amberwarm-400/30 bg-gradient-to-b from-[#33251e] to-[#241a15]"
                  }`}
                >
                  {/* Floating Live Chef Shout Banner */}
                  {chef.activeShout && (
                    <div className="pointer-events-none absolute -top-3.5 right-4 z-20 inline-flex max-w-[85%] items-center gap-1.5 truncate rounded-full border-2 border-amberwarm-300 bg-amberwarm-400 px-3.5 py-1 text-sm font-black text-espresso shadow-xl">
                      <Megaphone className="h-4 w-4 shrink-0" />
                      <KitchenMessage text={chef.activeShout.text} />
                    </div>
                  )}

                  {/* Chef Header Row */}
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amberwarm-400/20 font-display text-base font-black text-amberwarm-200 ring-1 ring-amberwarm-400/45">
                          {shortInitials(chef.displayName)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {isSpeaking && <KitchenMark symbol="🎙" label="Speaking" />}
                            <span className="truncate font-display text-xl font-bold text-white">
                              {chef.displayName}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-oat-300">
                            Seat {chef.seatIndex + 1} · {chef.stats.dishesCompleted} served
                          </div>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-xl px-2.5 py-1 font-mono text-sm font-black ${
                          chef.isCounterFull
                            ? "animate-pulse bg-terracotta-500 text-white"
                            : chef.counterCount >= 5
                              ? "bg-amberwarm-400 text-espresso"
                              : "bg-black/35 text-oat-200"
                        }`}
                      >
                        {chef.isCounterFull ? "FULL 6/6" : `${chef.counterCount}/6`}
                      </span>
                    </div>

                    {/* Giant Dish Header + Countdown */}
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amberwarm-400/50 bg-oat-50 text-3xl shadow">
                          <KitchenMark symbol={chefOrder.recipeEmoji} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-display text-xl font-bold leading-tight text-amberwarm-100 sm:text-2xl">
                            {chefOrder.recipeName}
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-oat-300">
                            {chefOrder.slots.filter((s) => s.filled).length}/{chefOrder.slots.length} plated
                          </div>
                        </div>
                      </div>

                      <div
                        className={`shrink-0 font-mono text-2xl font-black sm:text-3xl ${
                          chefTimer.urgent
                            ? "animate-pulse text-rose-400"
                            : chefRatio <= 0.5
                              ? "text-amberwarm-300"
                              : "text-sage-300"
                        }`}
                      >
                        {chefSec}s
                      </div>
                    </div>

                    {/* Thick Countdown Bar */}
                    <div className="mt-2.5 h-3.5 w-full overflow-hidden rounded-full bg-black/45">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${chefTimer.bar}`}
                        style={{ width: `${Math.round(chefRatio * 100)}%` }}
                      />
                    </div>

                    {/* Big Ingredient Checklist with Checkmarks */}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {chefOrder.slots.map((slot) => {
                        const meta = INGREDIENT_CATALOG[slot.ingredientId];
                        return (
                          <div
                            key={slot.slotIndex}
                            className={`flex items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2 text-sm font-extrabold ${
                              slot.filled
                                ? "border-sage-400 bg-sage-600/85 text-white shadow"
                                : "border-white/20 bg-white/10 text-oat-50"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="text-xl leading-none">
                                <KitchenMark symbol={meta.emoji} />
                              </span>
                              <span className="truncate">{meta.name}</span>
                            </span>
                            {slot.filled ? (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-sage-700">
                                <Check className="h-4 w-4 stroke-[3.5]" />
                              </span>
                            ) : slot.requiresPrep ? (
                              <span
                                title={`Needs ${meta.prepVerb}`}
                                className="shrink-0 rounded-lg bg-amberwarm-400/25 px-1.5 py-0.5 text-xs text-amberwarm-200"
                              >
                                <KitchenMark symbol="🔪" />
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Counter Strip: What This Chef Is Holding / Prepping */}
                  <div className="mt-3 border-t border-white/10 pt-2.5">
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-oat-300">
                      <span>On Table</span>
                      {chefCount > 1 && leftNeighbor && rightNeighbor && (
                        <span className="font-bold normal-case text-oat-300/85">
                          ← {firstName(leftNeighbor.displayName)} · {firstName(rightNeighbor.displayName)} →
                        </span>
                      )}
                    </div>
                    <div className="flex min-h-[36px] flex-wrap items-center gap-1.5">
                      {chef.counter.length === 0 ? (
                        <span className="text-xs font-semibold text-oat-300/65">
                          Waiting for ingredients...
                        </span>
                      ) : (
                        chef.counter.map((item) => {
                          const meta = INGREDIENT_CATALOG[item.ingredientId];
                          return (
                            <span
                              key={item.id}
                              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-extrabold ${
                                item.prepped
                                  ? "border-sage-400/60 bg-sage-700/45 text-sage-100"
                                  : "border-white/15 bg-black/35 text-oat-100"
                              }`}
                            >
                              <KitchenMark symbol={meta.emoji} />
                              <span>{meta.name}</span>
                              {item.prepped && <Check className="h-3 w-3 text-sage-300 stroke-[3]" />}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </main>

        {/* Bottom Live Kitchen Ticker */}
        <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-white/10 bg-[#140e0b]/95 px-6 py-2.5 text-sm font-bold text-oat-200">
          <div className="flex min-w-0 items-center gap-2">
            <Star className="h-4 w-4 shrink-0 text-amberwarm-400" />
            <span className="truncate">
              {publicState.log.length > 0
                ? publicState.log[publicState.log.length - 1]?.text
                : "Prep, plate, and pass ingredients around the ring on your phone!"}
            </span>
          </div>
          <span className="shrink-0 text-xs font-extrabold uppercase tracking-wider text-amberwarm-300">
            Personal Prep Tabletops Live on Phones
          </span>
        </footer>

        {/* Final Results Modal on TV */}
        {isFinished && showVictoryModal && results && (
          <MatchResults
            slug={"bistro-pass" as unknown as SupportedGameSlug}
            title={starLabel}
            summary={results.headline}
            inspectLabel="View order rail"
            onInspect={() => setShowVictoryModal(false)}
            rows={publicState.players.map((p) => {
              const award = publicState.mvpAwards.find((a) => a.userId === p.userId);
              return {
                id: p.userId,
                name: p.displayName,
                winner: publicState.outcome === "victory",
                score: `${p.stats.score} pts`,
                detail: award
                  ? <><KitchenMark symbol={award.emoji} /> {award.title} · {award.statText}</>
                  : `${p.stats.dishesCompleted} dishes · ${p.stats.itemsPassed} passes`,
                breakdown: {
                  "Dishes Served": p.stats.dishesCompleted,
                  "Ingredients Plated": p.stats.ingredientsPlated,
                  "Smart Relays": p.stats.helpfulPasses,
                  "Preps Done": p.stats.prepsDone,
                  "Composted": p.stats.itemsTrashed,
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
      </div>
    );
  }

  // ================= PERSONAL PHONE PREP TABLETOP CONTROLLER MODE =================
  if (controllerMode && !isSpectator && !isFinished) {
    let ctrlStatusText = "Orders & Timers are on the TV · Prep & Pass below!";
    let ctrlStatusTone: ControllerStatusTone = "active";
    if (isIntermission) {
      ctrlStatusText = `Wave ${publicState.wave} Complete! Next wave in ${Math.max(1, Math.ceil(publicState.intermissionRemainingMs / 1000))}s`;
      ctrlStatusTone = "success";
    } else if (myPlayer.isCounterFull) {
      ctrlStatusText = "TABLE FULL (6/6)! Flick Left/Right or Compost!";
      ctrlStatusTone = "urgent";
    } else if (timerStyle.urgent) {
      ctrlStatusText = `HURRY! ${order.recipeName} expires in ${orderSec}s!`;
      ctrlStatusTone = "urgent";
    } else if (publicState.hearts <= 2) {
      ctrlStatusText = `ONLY ${publicState.hearts} HEARTS LEFT! Keep passing!`;
      ctrlStatusTone = "urgent";
    }

    const controllerFooter = serving ? (
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amberwarm-300">
          <Megaphone className="h-3 w-3" />
        </span>
        {myMissingIngredients.slice(0, 2).map((ingId) => {
          const meta = INGREDIENT_CATALOG[ingId];
          return (
            <button
              key={`ctrl_shout_${ingId}`}
              type="button"
              onClick={() => fireShout("need_ingredient", ingId)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-terracotta-400/60 bg-terracotta-500/25 px-2.5 py-1.5 text-[11px] font-extrabold text-white active:scale-95"
            >
              Need {meta.name}! <KitchenMark symbol={meta.emoji} />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => fireShout("pass_left")}
          className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-oat-50 active:scale-95"
        >
          ← Pass Left
        </button>
        <button
          type="button"
          onClick={() => fireShout("pass_right")}
          className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-oat-50 active:scale-95"
        >
          Pass Right →
        </button>
        <button
          type="button"
          onClick={() => fireShout("counter_full")}
          className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-extrabold text-oat-50 active:scale-95"
        >
          Full!
        </button>
        <button
          type="button"
          onClick={() => fireShout("dish_up")}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sage-400/50 bg-sage-600/80 px-2.5 py-1.5 text-[11px] font-extrabold text-white active:scale-95"
        >
          <Bell className="h-3 w-3" /> Dish Up!
        </button>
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
          gameTitle="Chef Pass"
          accent="sage"
          noScroll
          statusText={ctrlStatusText}
          statusTone={ctrlStatusTone}
          timerText={
            isIntermission
              ? `${Math.max(1, Math.ceil(publicState.intermissionRemainingMs / 1000))}s`
              : `${orderSec}s`
          }
          headerMeta={
            <div className="flex items-center gap-1.5 rounded-lg bg-black/35 px-2 py-0.5 text-[10.5px] font-black text-oat-100">
              <span className="text-amberwarm-300">W{publicState.wave}/3</span>
              <span className="inline-flex items-center gap-0.5 text-rose-300">
                <Heart className="h-3 w-3 fill-rose-400 text-rose-300" />
                {publicState.hearts}
              </span>
              <span className="font-mono text-white">{publicState.teamScore}</span>
            </div>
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
          footer={controllerFooter}
        >
          {/* Sleek 1-Line TV Reminder Bar (replaces the shared top Order Rail) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#142c21] px-3 py-1.5 text-[11px] font-bold text-oat-200">
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <Tv className="h-3.5 w-3.5 shrink-0 text-amberwarm-300" />
              <span className="truncate">
                Orders &amp; Timers are on the TV · Prep &amp; Pass below!
              </span>
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleControlMode}
                title={controlMode === "table" ? "Switch to Tap Buttons" : "Switch to Oak Tabletop"}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-extrabold text-oat-100 active:scale-95"
              >
                {controlMode === "table" ? (
                  <>
                    <Hand className="h-3 w-3 text-amberwarm-300" /> Table
                  </>
                ) : (
                  <>
                    <LayoutGrid className="h-3 w-3 text-amberwarm-300" /> Tap
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowPeekRing((v) => !v)}
                aria-pressed={showPeekRing}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-extrabold active:scale-95 ${
                  showPeekRing
                    ? "border-amberwarm-400 bg-amberwarm-400 text-espresso"
                    : "border-white/15 bg-white/10 text-oat-100"
                }`}
              >
                <Eye className="h-3 w-3" /> Ring
              </button>
            </div>
          </div>

          {/* Optional Quick-Peek Ring Drawer */}
          {showPeekRing && (
            <div className="shrink-0 border-b border-amberwarm-400/35 bg-[#1e1612] px-2.5 py-2">
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {ringPlayers.map((chef) => {
                  const isMe = chef.userId === myUserId;
                  const chefSec = Math.max(0, Math.ceil(chef.activeOrder.remainingMs / 1000));
                  return (
                    <div
                      key={chef.userId}
                      className={`min-w-[132px] shrink-0 rounded-xl border px-2.5 py-1.5 text-[10.5px] ${
                        isMe
                          ? "border-amberwarm-400 bg-amberwarm-400/15 text-white"
                          : "border-white/15 bg-white/[0.06] text-oat-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-extrabold">
                        <span className="truncate">
                          {firstName(chef.displayName)}
                          {isMe ? " (You)" : ""}
                        </span>
                        <span className="font-mono text-amberwarm-300">{chefSec}s</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-oat-300">
                        <KitchenMark symbol={chef.activeOrder.recipeEmoji} />
                        <span className="truncate">
                          {chef.neededIngredients.map((id, i) => (
                            <KitchenMark
                              key={i}
                              symbol={INGREDIENT_CATALOG[id].emoji}
                              label={INGREDIENT_CATALOG[id].name}
                            />
                          ))}
                        </span>
                        <span className="ml-auto font-mono text-[9.5px]">{chef.counterCount}/6</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Wave Intermission Bar */}
          {isIntermission && (
            <div className="mx-2 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-amberwarm-400 bg-amberwarm-400/20 px-3 py-2 text-xs font-extrabold text-amberwarm-100">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amberwarm-300" />
                Wave {publicState.wave} done! Get ready for Wave {publicState.wave + 1}
              </span>
              <span className="rounded-lg bg-amberwarm-400 px-2 py-0.5 font-mono text-espresso">
                {Math.max(1, Math.ceil(publicState.intermissionRemainingMs / 1000))}s
              </span>
            </div>
          )}

          {/* 100% Full-Height Personal Prep Station */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto p-2 text-espresso">
            {controlMode === "table" ? (
              <ChefPassTabletop
                publicState={publicState}
                privateState={privateState}
                myPlayer={myPlayer}
                isSpectator={isSpectator}
                canPlay={canPlay}
                leftLane={leftLane}
                rightLane={rightLane}
                leftRequest={leftRequest}
                rightRequest={rightRequest}
                lanePulse={lanePulse}
                arrivalDirections={arrivalDirections}
                onAction={sendAction}
                onNotice={showNotice}
              />
            ) : (
              <div className="flex flex-1 flex-col gap-2">
                {/* Personal Tap Mode: Dish Ticket + Left/Right Lanes */}
                <section className="grid grid-cols-2 gap-2">
                  <div
                    className={`col-span-2 rounded-2xl border-2 bg-oat-50 p-2.5 shadow-cozy ${
                      timerStyle.urgent
                        ? "border-rose-500 ring-2 ring-rose-300/60"
                        : "border-amberwarm-400/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amberwarm-400/50 bg-amberwarm-100 text-xl">
                          <KitchenMark symbol={order.recipeEmoji} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-display text-sm font-bold text-espresso">
                            {order.recipeName}
                          </div>
                          <div className="text-[10px] font-bold text-espresso-muted">
                            {order.slots.filter((s) => s.filled).length}/{order.slots.length} plated
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-mono text-base font-black ${
                          timerStyle.urgent ? "animate-pulse text-rose-600" : timerStyle.text
                        }`}
                      >
                        {orderSec}s
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-oat-200">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${timerStyle.bar}`}
                        style={{ width: `${Math.round(orderRatio * 100)}%` }}
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {order.slots.map((slot) => {
                        const meta = INGREDIENT_CATALOG[slot.ingredientId];
                        const haveReady =
                          !slot.filled &&
                          myPlayer.counter.some(
                            (c) =>
                              c.ingredientId === slot.ingredientId &&
                              (!slot.requiresPrep || c.prepped)
                          );
                        const haveRaw =
                          !slot.filled &&
                          !haveReady &&
                          myPlayer.counter.some((c) => c.ingredientId === slot.ingredientId);
                        return (
                          <button
                            key={slot.slotIndex}
                            type="button"
                            disabled={!canPlay || slot.filled}
                            onClick={() =>
                              handleTicketSlotClick(
                                slot.ingredientId,
                                slot.filled,
                                slot.requiresPrep
                              )
                            }
                            className={`flex items-center justify-between gap-1 rounded-xl border-2 px-2 py-1.5 text-left text-xs font-extrabold transition ${
                              slot.filled
                                ? "border-sage-300 bg-sage-100 text-sage-700"
                                : haveReady
                                  ? "border-sage-500 bg-sage-500 text-white active:scale-95"
                                  : haveRaw
                                    ? "border-amberwarm-400 bg-amberwarm-100 text-espresso active:scale-95"
                                    : "border-dashed border-oat-300 bg-white text-espresso"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1">
                              <KitchenMark symbol={meta.emoji} />
                              <span className="truncate">{meta.name}</span>
                            </span>
                            {slot.filled && <Check className="h-3.5 w-3.5 shrink-0 stroke-[3]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {leftLane && renderNeighborLane("left", leftLane)}
                  {rightLane && renderNeighborLane("right", rightLane)}
                </section>

                {/* Personal 6-Slot Prep Counter */}
                <section className="flex-1 rounded-2xl border-2 border-oat-300 bg-gradient-to-b from-[#FAF1E2] to-[#EFE0C5] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-display text-xs font-bold text-espresso">
                      Prep Counter ({myPlayer.counterCount}/{MAX_COUNTER_SLOTS})
                    </span>
                    {myPlayer.counterCount >= 5 && (
                      <span className="rounded-full bg-terracotta-500 px-2 py-0.5 text-[9.5px] font-black text-white">
                        {myPlayer.isCounterFull ? "FULL!" : "Almost Full"}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {Array.from({ length: MAX_COUNTER_SLOTS }, (_, slotIdx) =>
                      renderCounterSlot(slotIdx, myPlayer.counter[slotIdx])
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* Floating Action Toast inside Controller */}
            {actionToast && (
              <div
                className={`pointer-events-none fixed left-1/2 top-24 z-50 -translate-x-1/2 rounded-2xl border px-4 py-1.5 text-xs font-extrabold shadow-cozy ${
                  actionToast.tone === "good"
                    ? "border-sage-300 bg-sage-700 text-white"
                    : actionToast.tone === "warn"
                      ? "border-rose-300 bg-terracotta-700 text-white"
                      : "border-amberwarm-400 bg-espresso text-amberwarm-100"
                }`}
              >
                <KitchenMessage text={actionToast.text} />
              </div>
            )}
          </div>
        </TvControllerShell>
      </>
    );
  }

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

      {/* ================= TOP SUNLIT BISTRO HUD HEADER ================= */}
      <header data-game="bistro-pass"
        data-tour="bp-hud"
        className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-amberwarm-400/50 bg-gradient-to-r from-[#3B2B26] via-[#4D372F] to-[#3B2B26] px-3 py-2 text-oat-50 shadow-md short:flex-nowrap short:gap-1.5 short:px-2.5 short:py-1"
      >
        {/* Left: Bistro Brand & Mode */}
        <div className="flex min-w-0 items-center gap-2 short:gap-1.5">
          <div className="flex items-center gap-1.5">
            <GameStamp slug="bistro-pass" />
            <span className="whitespace-nowrap font-display text-sm font-bold tracking-tight text-amberwarm-100 sm:text-base short:text-xs">
              Chef Pass
            </span>
          </div>

          <span
            className={`hidden whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-extrabold md:inline-flex short:hidden ${
              publicState.compassEnabled
                ? "border-sage-300/50 bg-sage-500/25 text-sage-100"
                : "border-terracotta-500/60 bg-terracotta-500/30 text-terracotta-100"
            }`}
          >
            {publicState.mode === "cozy" ? "Cozy Service · Compass ON" : "Chaos Rush · Compass OFF"}
          </span>
        </div>

        {/* Center: Wave Progress + 5 Kitchen Hearts + Combo */}
        <div className="flex flex-wrap items-center gap-2 short:flex-nowrap short:gap-1.5">
          {/* Wave & Dish Target Progress */}
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/25 px-2.5 py-1 short:gap-1.5 short:px-2 short:py-0.5">
            <span className="whitespace-nowrap text-[10.5px] font-extrabold text-amberwarm-100 short:text-[9.5px]">
              W{publicState.wave}/3<span className="chef-wave-name"> · {WAVE_SHORT_NAMES[publicState.wave]}</span>
            </span>
            <div className="hidden h-2 w-16 overflow-hidden rounded-full bg-white/15 sm:block short:block short:w-12">
              <div
                className="h-full rounded-full bg-amberwarm-400 transition-all duration-300"
                style={{ width: `${waveProgressPct}%` }}
              />
            </div>
            <span className="whitespace-nowrap font-mono text-[10.5px] font-black text-white short:text-[9.5px]">
              {publicState.waveDishesCompleted}/{publicState.waveDishTarget}
            </span>
          </div>

          {/* 5 Kitchen Hearts */}
          <div
            className={`flex items-center gap-0.5 rounded-xl border px-2 py-1 short:px-1.5 short:py-0.5 ${
              publicState.hearts <= 2
                ? "animate-pulse border-rose-400/80 bg-rose-700/50"
                : "border-white/15 bg-black/25"
            }`}
            title={`Kitchen Hearts: ${publicState.hearts}/${publicState.maxHearts}`}
            aria-label={`Kitchen Hearts ${publicState.hearts} of ${publicState.maxHearts}`}
          >
            {Array.from({ length: publicState.maxHearts }, (_, i) => {
              const alive = i < publicState.hearts;
              return (
                <Heart
                  key={i}
                  className={`h-3.5 w-3.5 transition short:h-3 short:w-3 ${
                    alive
                      ? "fill-rose-400 text-rose-300 drop-shadow-[0_0_4px_rgba(251,113,133,0.6)]"
                      : "fill-transparent text-white/25"
                  }`}
                />
              );
            })}
          </div>

          {/* Combo Streak & Score */}
          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/25 px-2 py-1 text-[10.5px] font-extrabold text-oat-50 short:px-1.5 short:py-0.5 short:text-[9.5px]">
            {publicState.comboStreak >= 2 && (
              <span className="inline-flex items-center gap-0.5 text-amberwarm-400">
                <Flame className="h-3.5 w-3.5 fill-amberwarm-400" />×{publicState.comboStreak}
              </span>
            )}
            <span className="font-mono">{publicState.teamScore} pts</span>
          </div>
        </div>

        {/* Right: Utility Controls */}
        <div className="flex shrink-0 items-center gap-1.5 short:gap-1">
          <FullscreenToggleButton variant="match" mobileOnly />
          <button
            type="button"
            onClick={toggleControlMode}
            aria-label={controlMode === "table" ? "Switch to tap buttons" : "Switch to tabletop gestures"}
            title={
              controlMode === "table"
                ? "Using Family Style Tabletop Gestures — switch to Tap Buttons"
                : "Using Classic Tap Buttons — switch to Family Style Tabletop"
            }
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1 text-[11px] font-bold transition short:px-1.5 short:py-0.5 ${
              controlMode === "table"
                ? "bg-amberwarm-400/25 text-amberwarm-100 ring-1 ring-amberwarm-400/45 hover:bg-amberwarm-400/35"
                : "bg-white/10 text-oat-50 hover:bg-white/20"
            }`}
          >
            {controlMode === "table" ? (
              <>
                <Hand className="h-3.5 w-3.5 text-amberwarm-400" />
                <span className="hidden sm:inline short:hidden">Table</span>
              </>
            ) : (
              <>
                <LayoutGrid className="h-3.5 w-3.5 text-amberwarm-400" />
                <span className="hidden sm:inline short:hidden">Tap</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-label="Rules"
            onClick={onOpenTutorial}
            title="Chef Pass Rules"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-white/20 short:px-1.5 short:py-0.5"
          >
            <BookOpen className="h-3.5 w-3.5 text-amberwarm-400" />
            <span className="hidden md:inline short:hidden">Rules</span>
          </button>

          <button
            type="button"
            onClick={toggleSound}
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
            title="Kitchen Chat"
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
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-oat-100/15 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-terracotta-500 short:px-1.5 short:py-0.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline short:hidden">Café</span>
          </LeaveMatchButton>
        </div>
      </header>

      {/* Floating Toast */}
      {actionToast && (
        <div
          className={`pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-2xl border px-4 py-2 text-xs font-extrabold shadow-cozy ${
            actionToast.tone === "good"
              ? "border-sage-300 bg-sage-700 text-white"
              : actionToast.tone === "warn"
                ? "border-rose-300 bg-terracotta-700 text-white"
                : "border-amberwarm-400 bg-espresso text-amberwarm-100"
          }`}
        >
          <KitchenMessage text={actionToast.text} />
        </div>
      )}

      {/* ================= MAIN SUNLIT BISTRO WORKSPACE ================= */}
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-oat-50 via-oat-100 to-oat-200/90 p-2.5 sm:p-3 short:gap-1.5 short:p-1.5">
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-2.5 short:gap-1.5">
          {/* 1. CIRCULAR KITCHEN RING MINIMAP */}
          <section
            data-tour="bp-ring"
            data-playing={!isSpectator}
            className="rounded-3xl border-2 border-oat-300 bg-oat-50/95 p-2.5 shadow-sm short:rounded-2xl short:p-1.5"
          >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 short:mb-1">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-espresso short:text-[10px]">
                <ChefHat className="h-3.5 w-3.5 text-terracotta-500" />
                Kitchen Ring ({publicState.playerCount} Chefs · Circular Supply Chain)
              </div>
              <div className="flex items-center gap-2 text-[10px] font-bold text-espresso-muted">
                {publicState.compassEnabled ? (
                  <span className="inline-flex items-center gap-1 text-sage-700">
                    <Compass className="h-3 w-3" /> Smart Supply Compass Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-terracotta-700">
                    <Flame className="h-3 w-3" /> Chaos Mode · Rely on Shouts &amp; Ring!
                  </span>
                )}
                {spectatorCount > 0 && <span>· {spectatorCount} watching</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 lg:flex lg:flex-nowrap lg:items-stretch lg:gap-1.5 short:flex short:flex-nowrap short:overflow-x-auto short:pt-3">
              {ringPlayers.map((chef) => {
                const isMe = chef.userId === myUserId;
                const isLeftN = leftLane?.userId === chef.userId && !isMe;
                const isRightN = rightLane?.userId === chef.userId && !isMe;
                const chefRatio = Math.max(
                  0,
                  Math.min(1, chef.activeOrder.remainingMs / Math.max(1, chef.activeOrder.totalMs))
                );
                const chefTimer = timerBarTone(chefRatio);
                const isBotControlled = botControlledUserIds.includes(chef.userId);
                const isOffline =
                  !chef.userId.startsWith("bot_") &&
                  onlineUserIds.length > 0 &&
                  !onlineUserIds.includes(chef.userId);

                const isSpeaking = Boolean(speakingUserIds?.has(chef.userId));

                return (
                  <div
                    key={chef.userId}
                    className={`relative flex min-w-0 flex-1 flex-col justify-between rounded-2xl border p-2 transition short:min-w-[120px] short:rounded-xl short:p-1.5 ${
                      isSpeaking
                        ? "border-emerald-500 bg-emerald-50/90 shadow-md ring-2 ring-emerald-400/70"
                        : isMe
                          ? "border-amberwarm-400 bg-amberwarm-100/75 shadow-sm ring-1 ring-amberwarm-400/50"
                          : chef.isCounterFull
                            ? "border-terracotta-500/70 bg-terracotta-100/60"
                            : "border-oat-300/90 bg-white/90"
                    }`}
                  >
                    {/* Live Flashing Shout Bubble */}
                    {chef.activeShout && (
                      <div className="pointer-events-none absolute -top-2.5 right-1.5 z-10 max-w-[140px] truncate rounded-full border border-espresso/20 bg-espresso px-2 py-0.5 text-[9.5px] font-black text-amberwarm-100 shadow-md">
                        <KitchenMessage text={chef.activeShout.text} />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-black short:h-5 short:w-5 short:text-[9px] ${
                            isMe
                              ? "bg-espresso text-amberwarm-100"
                              : "bg-oat-200 text-espresso"
                          }`}
                        >
                          {shortInitials(chef.displayName)}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-extrabold leading-tight text-espresso short:text-[10px]">
                            {isSpeaking && <span className="mr-0.5" title="Speaking"><KitchenMark symbol="🎙" label="Speaking" /></span>}
                            {firstName(chef.displayName)}
                            {isMe && (
                              <span className="ml-1 text-[9px] font-black text-amberwarm-600">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-[9px] font-bold text-espresso-muted">
                            {isLeftN && <span className="text-terracotta-700">← Left</span>}
                            {isRightN && <span className="text-sage-700">Right →</span>}
                            {!isLeftN && !isRightN && !isMe && (
                              <span>Seat {chef.seatIndex + 1}</span>
                            )}
                            {isBotControlled && <span className="text-amberwarm-600">Auto</span>}
                            {isOffline && !isBotControlled && (
                              <span className="text-rose-600">Away</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-md px-1 py-0.5 font-mono text-[9.5px] font-black ${
                          chef.isCounterFull
                            ? "bg-terracotta-500 text-white"
                            : "bg-oat-200 text-espresso-soft"
                        }`}
                        title={`${chef.counterCount} of ${MAX_COUNTER_SLOTS} counter slots used`}
                      >
                        {chef.counterCount}/6
                      </span>
                    </div>

                    {/* Active Dish & Needs Mini Row */}
                    <div className="mt-1.5 flex items-center justify-between gap-1 short:mt-1">
                      <div className="flex min-w-0 items-center gap-1 truncate text-[10px] font-bold text-espresso-soft">
                        <span><KitchenMark symbol={chef.activeOrder.recipeEmoji} /></span>
                        <span className="truncate">
                          {chef.neededIngredients.map((id, index) => <KitchenMark key={index} symbol={INGREDIENT_CATALOG[id].emoji} label={INGREDIENT_CATALOG[id].name} />)}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[9.5px] font-black ${chefTimer.text}`}
                      >
                        {Math.max(0, Math.ceil(chef.activeOrder.remainingMs / 1000))}s
                      </span>
                    </div>

                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-oat-200">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${chefTimer.bar}`}
                        style={{ width: `${Math.round(chefRatio * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* WAVE INTERMISSION BANNER */}
          {isIntermission && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-2 border-amberwarm-400 bg-gradient-to-r from-amberwarm-100 via-oat-50 to-sage-100 px-4 py-3 shadow-cozy short:py-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amberwarm-400 text-espresso shadow-sm">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div>
                  <div className="font-display text-base font-bold text-espresso short:text-sm">
                    Wave {publicState.wave} complete
                  </div>
                  <p className="text-xs font-semibold text-espresso-soft short:text-[11px]">
                    {publicState.wave === 1
                      ? "Main courses are next. Drop raw ingredients on the Prep Board to slash, stir, or sizzle before plating."
                      : "Desserts are next. Flick ingredients early for recipes with three or four parts."}
                  </p>
                </div>
              </div>
              <span className="rounded-2xl bg-espresso px-3.5 py-1.5 font-mono text-sm font-black text-amberwarm-100">
                {Math.max(1, Math.ceil(publicState.intermissionRemainingMs / 1000))}s
              </span>
            </div>
          )}

          {/* FINISHED INLINE BANNER */}
          {isFinished && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-3xl border-2 border-amberwarm-400 bg-oat-50 px-4 py-3 shadow-sm">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-6 w-6 text-amberwarm-600" />
                <div>
                  <div className="font-display text-sm font-bold text-espresso">
                    {starLabel} · {publicState.totalDishesServed} Dishes Served ({publicState.teamScore} pts)
                  </div>
                  <div className="text-xs font-semibold text-espresso-soft">
                    {publicState.mvpAwards.map((award, index) => (
                      <React.Fragment key={award.awardId}>
                        {index > 0 && " · "}<KitchenMark symbol={award.emoji} /> {award.title} · {award.displayName}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVictoryModal(true)}
                className="rounded-xl bg-espresso px-3.5 py-2 text-xs font-extrabold text-amberwarm-100 hover:brightness-110"
              >
                Show Michelin Rating &amp; Awards
              </button>
            </div>
          )}

          {/* 2. FAMILY STYLE PHYSICAL WOODEN TABLETOP (DEFAULT) OR CLASSIC TAP COUNTER */}
          {controlMode === "table" ? (
            <>
              <ChefPassTabletop
                publicState={publicState}
                privateState={privateState}
                myPlayer={myPlayer}
                isSpectator={isSpectator}
                canPlay={canPlay}
                leftLane={leftLane}
                rightLane={rightLane}
                leftRequest={leftRequest}
                rightRequest={rightRequest}
                lanePulse={lanePulse}
                arrivalDirections={arrivalDirections}
                onAction={sendAction}
                onNotice={showNotice}
              />

              {/* 1-Click Kitchen Shout Pills beneath the table */}
              {serving && (
                <div className="chef-shouts flex flex-wrap items-center gap-1.5 rounded-2xl border border-oat-300 bg-oat-50/95 px-3 py-2 shadow-sm short:gap-1 short:px-2 short:py-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
                    <Megaphone className="h-3 w-3 text-terracotta-500" /> Shouts:
                  </span>

                  {myMissingIngredients.slice(0, 2).map((ingId, index) => {
                    const meta = INGREDIENT_CATALOG[ingId];
                    return (
                      <button
                        key={`table_shout_${ingId}`}
                        type="button"
                        onClick={() => fireShout("need_ingredient", ingId)}
                        className="inline-flex items-center gap-1 rounded-full border border-terracotta-500/35 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-terracotta-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                      >
                        {index === 0 && <kbd className="hidden lg:inline">1</kbd>} Need {meta.name}! <KitchenMark symbol={meta.emoji} />
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => fireShout("pass_left")}
                    className="rounded-full border border-oat-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                  >
                    <span className="mr-1 hidden rounded bg-oat-200 px-1 text-[9px] text-espresso-muted lg:inline">2</span>
                    Pass Left! ←
                  </button>
                  <button
                    type="button"
                    onClick={() => fireShout("pass_right")}
                    className="rounded-full border border-oat-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                  >
                    <span className="mr-1 hidden rounded bg-oat-200 px-1 text-[9px] text-espresso-muted lg:inline">3</span>
                    Pass Right! →
                  </button>
                  <button
                    type="button"
                    onClick={() => fireShout("counter_full")}
                    className="rounded-full border border-oat-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-terracotta-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                  >
                    <span className="mr-1 hidden rounded bg-oat-200 px-1 text-[9px] text-espresso-muted lg:inline">4</span>
                    Table full
                  </button>
                  <button
                    type="button"
                    onClick={() => fireShout("dish_up")}
                    className="inline-flex items-center gap-1 rounded-full border border-sage-300 bg-sage-100 px-2.5 py-1 text-[11px] font-extrabold text-sage-700 shadow-sm transition hover:bg-sage-300/50 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                  >
                    <span className="hidden rounded bg-sage-300/50 px-1 text-[9px] text-sage-800 lg:inline">5</span>
                    <Bell className="h-3 w-3" /> Dish Up!
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
          {/* 2. ACTIVE WORK DECK: LEFT LANE + DISH TICKET + RIGHT LANE */}
          <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-12 short:grid-cols-12 short:gap-1.5">
            {/* Left Neighbor Pass Lane (Order 2 on mobile portrait -> physically left; Order 1 on desktop/landscape) */}
            {leftLane && (
              <div
                data-tour="bp-pass"
                className="order-2 col-span-1 flex flex-col lg:order-1 lg:col-span-3 short:order-1 short:col-span-3"
              >
                {renderNeighborLane("left", leftLane)}
              </div>
            )}

            {/* CENTER: YOUR ACTIVE DISH TICKET */}
            <div
              data-tour="bp-ticket"
              className={`order-1 col-span-2 rounded-3xl border-2 bg-oat-50 p-3 shadow-cozy lg:order-2 short:order-2 short:rounded-2xl short:p-2 ${
                !leftLane && !rightLane
                  ? "lg:col-span-12 short:col-span-12"
                  : "lg:col-span-6 short:col-span-6"
              } ${
                timerStyle.urgent
                  ? "border-rose-500 ring-2 ring-rose-300/60"
                  : "border-amberwarm-400/80"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amberwarm-400/50 bg-amberwarm-100 text-2xl shadow-sm short:h-8 short:w-8 short:rounded-xl short:text-lg">
                    <KitchenMark symbol={order.recipeEmoji} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-espresso/10 px-1.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-espresso">
                        {isSpectator ? `${firstName(myPlayer.displayName)}'s Ticket` : "Your Active Dish"}
                      </span>
                      <span className="text-[10px] font-bold text-espresso-muted">
                        Wave {order.wave}
                      </span>
                    </div>
                    <h2 className="truncate font-display text-base font-bold leading-tight text-espresso sm:text-lg short:text-sm">
                      {order.recipeName}
                    </h2>
                  </div>
                </div>

                <div className="text-right">
                  <div
                    className={`font-mono text-base font-black leading-none sm:text-lg short:text-sm ${
                      timerStyle.urgent ? "animate-pulse text-rose-600" : timerStyle.text
                    }`}
                  >
                    {orderSec}s
                  </div>
                  <div className="mt-0.5 text-[9.5px] font-bold text-espresso-muted">
                    {order.slots.filter((s) => s.filled).length}/{order.slots.length} plated
                  </div>
                </div>
              </div>

              {/* Ticket Countdown Bar */}
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-oat-200 short:mt-1.5 short:h-1.5">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${timerStyle.bar}`}
                  style={{ width: `${Math.round(orderRatio * 100)}%` }}
                />
              </div>

              {/* Ingredient Checklist Pills */}
              <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3 short:mt-1.5 short:flex short:flex-wrap short:gap-1">
                {order.slots.map((slot) => {
                  const meta = INGREDIENT_CATALOG[slot.ingredientId];
                  const haveReady =
                    !slot.filled &&
                    myPlayer.counter.some(
                      (c) =>
                        c.ingredientId === slot.ingredientId &&
                        (!slot.requiresPrep || c.prepped)
                    );
                  const haveRaw =
                    !slot.filled &&
                    !haveReady &&
                    myPlayer.counter.some((c) => c.ingredientId === slot.ingredientId);

                  return (
                    <button
                      key={slot.slotIndex}
                      type="button"
                      disabled={!canPlay || slot.filled}
                      onClick={() =>
                        handleTicketSlotClick(
                          slot.ingredientId,
                          slot.filled,
                          slot.requiresPrep
                        )
                      }
                      title={
                        slot.filled
                          ? `${meta.name} plated!`
                          : haveReady
                            ? `Tap to Plate ${meta.name} now!`
                            : haveRaw
                              ? `Tap to ${meta.prepVerb} ${meta.name} first!`
                              : `Tap to shout "Need ${meta.name}!"`
                      }
                      className={`flex items-center justify-between gap-1.5 rounded-2xl border-2 px-2.5 py-2 text-left transition short:flex-1 short:rounded-xl short:px-2 short:py-1 ${
                        slot.filled
                          ? "border-sage-300 bg-sage-100/90 text-sage-700"
                          : haveReady
                            ? "cursor-pointer border-sage-500 bg-sage-500 text-white shadow-sm hover:bg-sage-700 active:scale-95"
                            : haveRaw
                              ? "cursor-pointer border-amberwarm-400 bg-amberwarm-100 text-espresso shadow-sm hover:brightness-95 active:scale-95"
                              : "cursor-pointer border-dashed border-oat-300 bg-white/90 text-espresso hover:border-terracotta-500/50 hover:bg-terracotta-100/35"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="text-lg leading-none short:text-base"><KitchenMark symbol={meta.emoji} /></span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold leading-tight short:text-[10.5px]">
                            {meta.name}
                          </div>
                          <div className="truncate text-[9.5px] font-bold opacity-85 short:text-[8.5px]">
                            {slot.filled
                              ? "Plated ✓"
                              : haveReady
                                ? "Tap to Plate!"
                                : haveRaw
                                  ? `Tap to ${meta.prepVerb}`
                                  : slot.requiresPrep
                                    ? <><KitchenMark symbol="🔪" /> {meta.prepVerb} · Need</>
                                    : "Tap to Request"}
                          </div>
                        </div>
                      </div>
                      {slot.filled && (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-500 text-white">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Neighbor Pass Lane (Order 3 on all viewports -> always physically right) */}
            {rightLane && (
              <div className="order-3 col-span-1 flex flex-col lg:col-span-3 short:col-span-3">
                {renderNeighborLane("right", rightLane)}
              </div>
            )}
          </section>

          {/* 3. YOUR 6-SLOT PREP COUNTER + 1-CLICK SHOUT PILLS */}
          <section
            data-tour="bp-counter"
            className="flex flex-1 flex-col justify-between rounded-3xl border-2 border-oat-300 bg-gradient-to-b from-[#FAF1E2] to-[#EFE0C5] p-3 shadow-cozy short:rounded-2xl short:p-2"
          >
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 short:mb-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm font-bold text-espresso short:text-xs">
                    Prep Counter ({myPlayer.counterCount}/{MAX_COUNTER_SLOTS})
                  </h3>
                  {myPlayer.counterCount >= 5 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-500 px-2 py-0.5 text-[10px] font-black text-white">
                      <AlertTriangle className="h-3 w-3" />
                      {myPlayer.isCounterFull
                        ? "FULL! Pass or Compost to unblock!"
                        : "Almost Full!"}
                    </span>
                  )}
                </div>
                <span className="text-[10.5px] font-bold text-espresso-soft short:hidden">
                  {selectedItemId
                    ? "Item selected — tap a Neighbor Lane above or use slot arrows!"
                    : "Use the arrows to pass left or right"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 short:grid-cols-6 short:gap-1.5">
                {Array.from({ length: MAX_COUNTER_SLOTS }, (_, slotIdx) =>
                  renderCounterSlot(slotIdx, myPlayer.counter[slotIdx])
                )}
              </div>
            </div>

            {/* 1-Click Kitchen Shout Pills */}
            {serving && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-oat-300/80 pt-2 short:mt-1.5 short:gap-1 short:pt-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
                  <Megaphone className="h-3 w-3 text-terracotta-500" /> Shouts:
                </span>

                {myMissingIngredients.slice(0, 2).map((ingId, index) => {
                  const meta = INGREDIENT_CATALOG[ingId];
                  return (
                    <button
                      key={`shout_${ingId}`}
                      type="button"
                      onClick={() => fireShout("need_ingredient", ingId)}
                      className="inline-flex items-center gap-1 rounded-full border border-terracotta-500/35 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-terracotta-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                    >
                      {index === 0 && <kbd className="hidden lg:inline">1</kbd>} Need {meta.name}! <KitchenMark symbol={meta.emoji} />
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => fireShout("pass_left")}
                  className="rounded-full border border-oat-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                >
                  <span className="mr-1 hidden rounded bg-oat-200 px-1 text-[9px] text-espresso-muted lg:inline">2</span>
                  Pass Left! ←
                </button>
                <button
                  type="button"
                  onClick={() => fireShout("pass_right")}
                  className="rounded-full border border-oat-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                >
                  <span className="mr-1 hidden rounded bg-oat-200 px-1 text-[9px] text-espresso-muted lg:inline">3</span>
                  Pass Right! →
                </button>
                <button
                  type="button"
                  onClick={() => fireShout("counter_full")}
                  className="rounded-full border border-oat-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-terracotta-100 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                >
                  <span className="mr-1 hidden rounded bg-oat-200 px-1 text-[9px] text-espresso-muted lg:inline">4</span>
                  Counter full
                </button>
                <button
                  type="button"
                  onClick={() => fireShout("dish_up")}
                  className="inline-flex items-center gap-1 rounded-full border border-sage-300 bg-sage-100 px-2.5 py-1 text-[11px] font-extrabold text-sage-700 shadow-sm transition hover:bg-sage-300/50 active:scale-95 short:px-2 short:py-0.5 short:text-[10px]"
                >
                  <span className="hidden rounded bg-sage-300/50 px-1 text-[9px] text-sage-800 lg:inline">5</span>
                  <Bell className="h-3 w-3" /> Dish Up!
                </button>
              </div>
            )}
          </section>
            </>
          )}

          {/* Compact Kitchen Ticker Strip (hidden in short landscape to maximize counter room) */}
          {publicState.log.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-oat-300/80 bg-oat-50/85 px-3 py-1.5 text-[11px] font-semibold text-espresso-soft short:hidden">
              <Star className="h-3.5 w-3.5 shrink-0 text-amberwarm-600" />
              <span className="truncate">
                {publicState.log[publicState.log.length - 1]?.text}
              </span>
            </div>
          )}
        </div>
      </main>

      {/* ================= KITCHEN CHAT DRAWER ================= */}
      {chatOpen && (
        <div role="region" aria-label="Kitchen chat"
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault();
              setChatOpen(false);
            }
            event.stopPropagation();
          }}
          className="game-chat fixed bottom-3 right-3 z-50 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border-2 border-espresso/25 bg-oat-50 shadow-cozy">
          <div className="flex items-center justify-between border-b border-oat-200 bg-espresso px-3.5 py-2 text-oat-50">
            <span className="font-display text-xs font-bold">Kitchen Pass Chat</span>
            <button aria-label="Close chat"
              type="button"
              onClick={() => setChatOpen(false)}
              className="rounded-lg p-1 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div role="log" aria-label="Messages" className="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
            {chatMessages.length === 0 ? (
              <p className="text-center text-espresso-muted">
                Coordinate relays or drop a quick kitchen callout below!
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
            {BISTRO_QUICK_LINES.slice(0, 4).map((line, idx) => (
              <button
                key={line}
                type="button"
                onClick={() => handleSendChat("", idx)}
                className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-espresso shadow-sm hover:bg-amberwarm-100"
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
              autoFocus aria-label="Chat message"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Call out to the kitchen..."
              maxLength={220}
              className="min-w-0 flex-1 rounded-xl bg-oat-100 px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit" aria-label="Send chat message"
              className="rounded-xl bg-espresso p-1.5 text-amberwarm-100 hover:brightness-110"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* ================= MICHELIN STAR & MVP AWARDS MODAL ================= */}
      {isFinished && showVictoryModal && results && (
        <MatchResults
          slug={"bistro-pass" as unknown as SupportedGameSlug}
          title={starLabel}
          summary={results.headline}
          inspectLabel="View kitchen"
          onInspect={() => setShowVictoryModal(false)}
          rows={publicState.players.map((p) => {
            const award = publicState.mvpAwards.find((a) => a.userId === p.userId);
            return {
              id: p.userId,
              name: p.displayName,
              winner: publicState.outcome === "victory",
              score: `${p.stats.score} pts`,
              detail: award
                ? <><KitchenMark symbol={award.emoji} /> {award.title} · {award.statText}</>
                : `${p.stats.dishesCompleted} dishes · ${p.stats.itemsPassed} passes`,
              breakdown: {
                "Dishes Served": p.stats.dishesCompleted,
                "Ingredients Plated": p.stats.ingredientsPlated,
                "Smart Relays": p.stats.helpfulPasses,
                "Preps Done": p.stats.prepsDone,
                "Composted": p.stats.itemsTrashed,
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
    </div>
  );
}
