"use client";

import { DeedPrint } from "./CardArt";

import { GameStamp } from "./GameStamp";

import { VoiceChatDock } from "./VoiceChatDock";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Crown,
  Gift,
  HandCoins,
  Home,
  Landmark,
  Layers,
  MessageCircle,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  GILDED_QUICK_LINES,
  PROPERTY_COLORS,
  PROPERTY_COLOR_META,
  isBankableCard,
  isWildCard,
  type GildedAction,
  type GildedCard,
  type GildedEvent,
  type GildedPrivateState,
  type GildedPublicPlayer,
  type GildedPublicState,
  type PropertyColor,
  type PublicPropertySet,
} from "@tablefolk/game-gilded-deeds";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import { getGameQuickTour, hasCompletedQuickTour } from "@/lib/gameQuickTours";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import { buildGildedDeedsGuide } from "@/lib/guides/gilded-deeds";
import { soundEngine } from "@/lib/sound";
import { Dialog } from "./Dialog";
import { GameQuickTour } from "./GameQuickTour";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import {
  TvControllerShell,
  TvWatchBanner,
  type ControllerStatusTone,
} from "./TvControllerShell";

interface GildedDeedsOverlayProps {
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

function shortInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function cardHeaderStyle(card: GildedCard): React.CSSProperties {
  if (card.kind === "PROPERTY" && card.color) {
    const m = PROPERTY_COLOR_META[card.color];
    return { backgroundColor: m.hex, color: m.textHex };
  }
  if ((card.kind === "WILD_DUAL" || card.kind === "RENT_DUAL") && card.colors) {
    const c0 = PROPERTY_COLOR_META[card.colors[0]].hex;
    const c1 = PROPERTY_COLOR_META[card.colors[1]].hex;
    return {
      background: `linear-gradient(125deg, ${c0} 0%, ${c0} 48%, ${c1} 52%, ${c1} 100%)`,
      color: "#FFFFFF",
    };
  }
  if (card.kind === "WILD_RAINBOW" || card.kind === "RENT_WILD") {
    return {
      background:
        "linear-gradient(125deg, #C73E3A 0%, #DF7A2E 22%, #DDA625 45%, #2E7D5B 68%, #2B4A8B 88%, #C95B8B 100%)",
      color: "#FFFFFF",
    };
  }
  if (card.kind === "CASH") {
    return { backgroundColor: "#337355", color: "#FDFBF7" };
  }
  if (card.kind === "NO_DEAL") {
    return { backgroundColor: "#A85237", color: "#FFFFFF" };
  }
  if (card.kind === "DEAL_BREAKER") {
    return { backgroundColor: "#3B2B26", color: "#FDE68A" };
  }
  if (card.kind === "BOUTIQUE" || card.kind === "GRAND_VILLA") {
    return { backgroundColor: "#985917", color: "#FEF4DC" };
  }
  return { backgroundColor: "#B55335", color: "#FFFFFF" };
}

function cardKindTag(card: GildedCard): string {
  switch (card.kind) {
    case "CASH":
      return "Cash";
    case "PROPERTY":
      return card.color ? PROPERTY_COLOR_META[card.color].shortLabel : "Deed";
    case "WILD_DUAL":
      return "Dual Wild";
    case "WILD_RAINBOW":
      return "Rainbow Wild";
    case "PASS_GO":
      return "+2 Cards";
    case "RENT_DUAL":
      return "All Rent";
    case "RENT_WILD":
      return "Wild Rent";
    case "DOUBLE_RENT":
      return "2× Rent";
    case "DEBT_COLLECTOR":
      return "$5M Debt";
    case "BIRTHDAY":
      return "$2M All";
    case "SLY_DEAL":
      return "Steal 1";
    case "FORCED_DEAL":
      return "Swap 1";
    case "DEAL_BREAKER":
      return "Steal Set";
    case "NO_DEAL":
      return "Counter";
    case "BOUTIQUE":
      return "+$3M Rent";
    case "GRAND_VILLA":
      return "+$4M Rent";
  }
}

export function GildedDeedsOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  controllerMode = false,
  tvMode = false,
  onToggleControllerMode,
  onExitGame,
  onOpenTutorial,
}: GildedDeedsOverlayProps) {
  const [disconnected, setDisconnected] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [publicState, setPublicState] = useState<GildedPublicState | null>(null);
  const [privateState, setPrivateState] = useState<GildedPrivateState | null>(null);
  const [results, setResults] = useState<GameResultSummary | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [turnEndsAt, setTurnEndsAt] = useState(0);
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

  // Interactive selection states
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);
  const [rentColorChoice, setRentColorChoice] = useState<PropertyColor | null>(null);
  const [rentTargetChoice, setRentTargetChoice] = useState<string | null>(null);
  const [selectedDoubleIds, setSelectedDoubleIds] = useState<string[]>([]);
  const [forcedMyPick, setForcedMyPick] = useState<{
    cardId: string;
    color: PropertyColor;
    name: string;
  } | null>(null);
  const [movingWild, setMovingWild] = useState<{
    card: GildedCard;
    fromColor: PropertyColor;
  } | null>(null);
  const [discardIds, setDiscardIds] = useState<string[]>([]);

  // Payment Picker selection state
  const [payBankIds, setPayBankIds] = useState<string[]>([]);
  const [payTableIds, setPayTableIds] = useState<string[]>([]);

  // UI chrome states
  const [controllerTab, setControllerTab] = useState<"hand" | "table">("hand");
  const [showVictoryModal, setShowVictoryModal] = useState(true);
  const [showQuickTour, setShowQuickTour] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => !soundEngine.isMuted());
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatOpenRef = useRef(false);
  const prevPhaseKeyRef = useRef<string>("");
  const prevReactionPromptRef = useRef<boolean>(false);
  const prevPaymentPromptRef = useRef<boolean>(false);

  useEffect(() => {
    setSoundEnabled(!soundEngine.isMuted());
    return soundEngine.subscribe(() => setSoundEnabled(!soundEngine.isMuted()));
  }, []);

  const hasDedicatedQuickTour = useMemo(
    () => (getGameQuickTour("gilded-deeds").slug as string) === "gilded-deeds",
    []
  );

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatOpen, chatMessages.length]);

  const showNotice = (msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 4200);
  };

  // Connect to GildedDeedsRoom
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
            publicState: GildedPublicState;
            privateState: GildedPrivateState | null;
            turnEndsAt: number;
            isSpectator: boolean;
            botControlledUserIds?: string[];
            results?: GameResultSummary | null;
            events?: GildedEvent[];
          }) => {
            finished = payload.publicState.phase === "FINISHED";
            setPublicState(payload.publicState);
            setPrivateState(payload.privateState);
            setTurnEndsAt(payload.turnEndsAt);
            setIsSpectator(Boolean(payload.isSpectator));
            setResults(payload.results ?? null);
            if (payload.botControlledUserIds) {
              setBotControlledUserIds(payload.botControlledUserIds);
            }

            if (payload.publicState.phase === "FINISHED") {
              if (!prevPhaseKeyRef.current.includes(":FINISHED:")) {
                setShowVictoryModal(true);
              }
            } else if (prevPhaseKeyRef.current.includes(":FINISHED:")) {
              // Rematch started — clear stale rematch vote state defensively
              setRematchStatus((prev) => ({ votes: [], needed: prev.needed }));
            }

            const phaseKey = `${payload.publicState.turnNumber}:${payload.publicState.phase}:${payload.publicState.playsRemaining}:${payload.publicState.pendingAction?.id ?? ""}:${payload.publicState.pendingAction?.currentTargetId ?? ""}`;
            if (prevPhaseKeyRef.current !== phaseKey) {
              setSelectedHandCardId(null);
              setRentColorChoice(null);
              setRentTargetChoice(null);
              setSelectedDoubleIds([]);
              setForcedMyPick(null);
              setMovingWild(null);
              setDiscardIds([]);
              // Pre-clear payment selection whenever entering a fresh payment window
              if (
                payload.publicState.phase === "AWAITING_PAYMENT" &&
                payload.privateState?.isMyPayment
              ) {
                setPayBankIds([]);
                setPayTableIds([]);
              }
            }
            prevPhaseKeyRef.current = phaseKey;

            // Cozy tabletop audio feedback
            let playedActionCue = false;
            let playedFinish = false;
            for (const ev of payload.events ?? []) {
              if (ev.type === "GAME_FINISHED") {
                playedFinish = true;
                if (payload.isSpectator || ev.winnerId === myUserId) {
                  soundEngine.playVictory();
                } else {
                  soundEngine.playDefeat();
                }
              } else if (ev.type === "CARDS_DRAWN") {
                soundEngine.playCardDraw();
              } else if (ev.type === "CARD_BANKED" || ev.type === "DEBT_PAID") {
                soundEngine.playCoinClink();
              } else if (ev.type === "PROPERTY_PLACED") {
                if (ev.completedSet) soundEngine.playScoreChime();
                else soundEngine.playTilePlace();
              } else if (ev.type === "BUILDING_PLACED") {
                soundEngine.playWoodBuild();
              } else if (ev.type === "WILD_MOVED") {
                soundEngine.playCardFlip();
              } else if (ev.type === "ACTION_PLAYED") {
                playedActionCue = true;
                if (ev.kind === "PASS_GO") {
                  soundEngine.playCardWhoosh();
                } else if (ev.kind === "DEAL_BREAKER") {
                  soundEngine.playHazard();
                } else {
                  soundEngine.playSpecialCard();
                }
              } else if (ev.type === "NO_DEAL_PLAYED") {
                playedActionCue = true;
                soundEngine.playSpecialCard();
              } else if (ev.type === "ACTION_BLOCKED") {
                soundEngine.playDecoyReveal();
              } else if (ev.type === "PROPERTY_STOLEN") {
                if (ev.kind === "DEAL_BREAKER" || ev.victimId === myUserId) {
                  soundEngine.playHazard();
                } else {
                  soundEngine.playSpecialCard();
                }
              } else if (ev.type === "CARDS_DISCARDED") {
                soundEngine.playCardDiscard();
              } else if (ev.type === "TURN_STARTED" && ev.playerId === myUserId && !playedFinish) {
                soundEngine.playTurnChime();
              }
            }

            const isMyReact =
              !payload.isSpectator &&
              payload.publicState.phase === "AWAITING_REACTION" &&
              Boolean(payload.privateState?.isMyReaction);
            const isMyPay =
              !payload.isSpectator &&
              payload.publicState.phase === "AWAITING_PAYMENT" &&
              Boolean(payload.privateState?.isMyPayment);
            if (
              !playedActionCue &&
              !playedFinish &&
              ((isMyReact && !prevReactionPromptRef.current) ||
                (isMyPay && !prevPaymentPromptRef.current))
            ) {
              soundEngine.playPingBeacon(true);
            }
            prevReactionPromptRef.current = isMyReact;
            prevPaymentPromptRef.current = isMyPay;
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
          setConnectError((err as Error).message || "Unable to connect to Deal Steal.");
        }
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      void roomRef.current?.leave();
      roomRef.current = null;
    };
  }, [retryCount, gameRoomId, myUserId]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const hasPublicState = Boolean(publicState);
  useEffect(() => {
    if (
      !hasPublicState ||
      isSpectator ||
      tutorialMode ||
      tvMode ||
      controllerMode ||
      !hasDedicatedQuickTour
    ) {
      return;
    }
    if (!hasCompletedQuickTour("gilded-deeds" as SupportedGameSlug)) {
      const t = setTimeout(() => setShowQuickTour(true), 650);
      return () => clearTimeout(t);
    }
  }, [hasPublicState, isSpectator, tutorialMode, tvMode, controllerMode, hasDedicatedQuickTour]);

  const sendAction = (action: GildedAction) => {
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

  const remainingSec = Math.max(0, Math.ceil((turnEndsAt - nowMs) / 1000));

  const myPublic = useMemo(
    () => publicState?.players.find((p) => p.userId === myUserId) ?? null,
    [publicState, myUserId]
  );

  const rivals = useMemo(
    () => publicState?.players.filter((p) => p.userId !== myUserId) ?? [],
    [publicState, myUserId]
  );

  const selectedCard = useMemo(
    () => privateState?.hand.find((c) => c.id === selectedHandCardId) ?? null,
    [privateState, selectedHandCardId]
  );

  const doubleRentCardsInHand = useMemo(
    () => privateState?.hand.filter((c) => c.kind === "DOUBLE_RENT") ?? [],
    [privateState]
  );

  // Compute payment picker live totals & validation
  const paymentComputation = useMemo(() => {
    if (!myPublic || !privateState?.isMyPayment) {
      return {
        selectedTotal: 0,
        totalPayable: 0,
        owed: 0,
        valid: false,
        warning: null as string | null,
      };
    }
    const owed = privateState.paymentAmountOwed;
    const bankMap = new Map(myPublic.bank.map((c) => [c.id, c]));
    const tableMap = new Map<string, GildedCard>();
    for (const s of myPublic.sets) {
      for (const c of s.cards) {
        if (c.value > 0) tableMap.set(c.id, c);
      }
      if (s.boutiqueCard && s.boutiqueCard.value > 0) {
        tableMap.set(s.boutiqueCard.id, s.boutiqueCard);
      }
      if (s.villaCard && s.villaCard.value > 0) {
        tableMap.set(s.villaCard.id, s.villaCard);
      }
    }

    const totalPayable =
      myPublic.bank.reduce((s, c) => s + (c.value > 0 ? c.value : 0), 0) +
      Array.from(tableMap.values()).reduce((s, c) => s + c.value, 0);

    const chosen: GildedCard[] = [];
    for (const id of payBankIds) {
      const c = bankMap.get(id);
      if (c && c.value > 0) chosen.push(c);
    }
    for (const id of payTableIds) {
      const c = tableMap.get(id);
      if (c && c.value > 0) chosen.push(c);
    }

    const selectedTotal = chosen.reduce((s, c) => s + c.value, 0);
    const totalPayableCount =
      myPublic.bank.filter((c) => c.value > 0).length + tableMap.size;

    if (totalPayable <= owed) {
      const allPicked = chosen.length === totalPayableCount;
      return {
        selectedTotal,
        totalPayable,
        owed,
        valid: allPicked,
        warning: allPicked
          ? null
          : `You hold $${totalPayable}M total (< $${owed}M owed) — select all payable assets (or tap Auto-Select).`,
      };
    }

    if (selectedTotal < owed) {
      return {
        selectedTotal,
        totalPayable,
        owed,
        valid: false,
        warning: `Select $${owed - selectedTotal}M more to cover $${owed}M.`,
      };
    }

    const redundant = chosen.find((c) => selectedTotal - c.value >= owed);
    if (redundant) {
      return {
        selectedTotal,
        totalPayable,
        owed,
        valid: false,
        warning: `Remove ${redundant.name} ($${redundant.value}M) — you already cover $${owed}M without it (no change given!).`,
      };
    }

    return {
      selectedTotal,
      totalPayable,
      owed,
      valid: true,
      warning:
        selectedTotal > owed
          ? `Overpaying by $${selectedTotal - owed}M (no change returned).`
          : null,
    };
  }, [myPublic, privateState, payBankIds, payTableIds]);

  if (connectError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
          <Crown className="mx-auto h-11 w-11 text-amberwarm-600" />
          <h2 className="mt-3 font-display text-xl font-bold text-espresso">
            Gilded Ledger Disconnected
          </h2>
          <p className="mt-1 text-sm text-espresso-soft">{connectError}</p>
          <button
            type="button"
            onClick={() => onExitGame({ finished: false })}
            className="mt-4 rounded-2xl bg-espresso px-5 py-2.5 text-sm font-bold text-oat-50 shadow-sm hover:bg-espresso-soft"
          >
            Return to Sunlit Oak Café
          </button>
        </div>
      </div>
    );
  }

  if (!publicState) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/80 p-4 backdrop-blur-sm">
        <div className="flex items-center gap-3 rounded-3xl border-2 border-amberwarm-400/70 bg-espresso px-6 py-4 text-oat-50 shadow-cozy">
          <Crown className="h-7 w-7 animate-pulse text-amberwarm-400" />
          <span className="font-display text-sm font-bold">
            Shuffling the 106 Deal Steal cards...
          </span>
        </div>
      </div>
    );
  }

  const isFinished = publicState.phase === "FINISHED";
  const isMyTurn = publicState.activePlayerId === myUserId && !isFinished;
  const activePlayer = publicState.players.find((p) => p.userId === publicState.activePlayerId);
  const pa = publicState.pendingAction;

  const getPlayerName = (uid: string) =>
    publicState.players.find((p) => p.userId === uid)?.displayName ?? uid;

  const handleSelectHandCard = (card: GildedCard) => {
    if (isSpectator || isFinished) return;

    if (publicState.phase === "DISCARD_EXCESS" && privateState && privateState.mustDiscardCount > 0) {
      setDiscardIds((prev) => {
        if (prev.includes(card.id)) {
          soundEngine.playBrushClick();
          return prev.filter((id) => id !== card.id);
        }
        if (prev.length >= privateState.mustDiscardCount) {
          soundEngine.playWrongBuzz();
          showNotice(`Select exactly ${privateState.mustDiscardCount} card(s) to discard.`);
          return prev;
        }
        soundEngine.playBrushClick();
        return [...prev, card.id];
      });
      return;
    }

    if (!privateState?.canPlayCards) return;

    if (selectedHandCardId === card.id) {
      soundEngine.playBrushClick();
      setSelectedHandCardId(null);
      return;
    }

    soundEngine.playCardFlip();
    setSelectedHandCardId(card.id);
    setSelectedDoubleIds([]);
    setForcedMyPick(null);
    setRentTargetChoice(rivals[0]?.userId ?? null);

    // Pre-select a smart default rent color if Rent card
    if (card.kind === "RENT_DUAL" && card.colors && myPublic) {
      const owned = card.colors.find((c) => myPublic.sets.some((s) => s.color === c));
      setRentColorChoice(owned ?? card.colors[0]);
    } else if (card.kind === "RENT_WILD" && myPublic) {
      const bestSet = [...myPublic.sets].sort((a, b) => b.currentRent - a.currentRent)[0];
      setRentColorChoice(bestSet?.color ?? null);
    } else {
      setRentColorChoice(null);
    }
  };

  const toggleDoubleRent = (id: string) => {
    if (!publicState) return;
    setSelectedDoubleIds((prev) => {
      if (prev.includes(id)) {
        soundEngine.playBrushClick();
        return prev.filter((x) => x !== id);
      }
      if (1 + prev.length + 1 > publicState.playsRemaining) {
        soundEngine.playWrongBuzz();
        showNotice(`Not enough plays left (${publicState.playsRemaining} remaining) to add another Double.`);
        return prev;
      }
      soundEngine.playBrushClick();
      return [...prev, id];
    });
  };

  const renderPhasePill = () => {
    switch (publicState.phase) {
      case "PLAY_CARDS":
        return `${activePlayer?.displayName ?? "Turn"} · ${publicState.playsRemaining}/3 plays`;
      case "AWAITING_REACTION":
        return `Counter Window · ${pa ? getPlayerName(pa.responderId) : ""}`;
      case "AWAITING_PAYMENT":
        return `Payment $${pa?.amountOwed ?? 0}M · ${pa ? getPlayerName(pa.currentTargetId) : ""}`;
      case "DISCARD_EXCESS":
        return `Discard to 7 · ${activePlayer?.displayName ?? ""}`;
      case "FINISHED":
        return `${publicState.winnerId ? getPlayerName(publicState.winnerId) : "Mogul"} Wins!`;
    }
  };

  const renderReactionHeadline = () => {
    if (!pa) return "";
    const src = getPlayerName(pa.sourcePlayerId);
    const tgt = getPlayerName(pa.currentTargetId);
    if (pa.kind === "RENT") {
      return `${src} charged ${tgt} $${pa.amountOwed}M (${pa.sourceCardName})!`;
    }
    if (pa.kind === "DEBT_COLLECTOR") {
      return `${src} played Debt Collector — ${tgt} owes $5M!`;
    }
    if (pa.kind === "BIRTHDAY") {
      return `${src} threw a Gala Birthday — ${tgt} owes $2M!`;
    }
    if (pa.kind === "SLY_DEAL") {
      return `${src} played Sly Deal targeting ${tgt}'s ${pa.targetPropertyName ?? "property"}!`;
    }
    if (pa.kind === "FORCED_DEAL") {
      return `${src} wants to swap ${pa.offeredPropertyName ?? "a deed"} for ${tgt}'s ${pa.targetPropertyName ?? "deed"}!`;
    }
    const colorName = pa.targetSetColor
      ? PROPERTY_COLOR_META[pa.targetSetColor].label
      : "property";
    return `${src} unleashed DEAL BREAKER on ${tgt}'s complete ${colorName} set!`;
  };

  const renderSetCard = (set: PublicPropertySet, isMine: boolean) => {
    const meta = PROPERTY_COLOR_META[set.color];
    const progressText = `${set.cards.length}/${set.requiredSize}`;
    return (
      <div
        key={set.color}
        style={{ borderColor: meta.hex, backgroundColor: meta.lightHex }}
        className={`flex min-w-[138px] max-w-[185px] flex-col overflow-hidden rounded-2xl border-2 shadow-sm transition short:min-w-[116px] short:rounded-xl ${
          set.isComplete ? "ring-2 ring-amberwarm-400/90" : ""
        }`}
      >
        <div
          style={{ backgroundColor: meta.hex, color: meta.textHex }}
          className="flex items-center justify-between gap-1 px-2 py-1 text-[10.5px] font-extrabold short:px-1.5 short:py-0.5 short:text-[9.5px]"
        >
          <span className="truncate">{meta.label}</span>
          <span className="shrink-0 rounded-full bg-black/20 px-1.5 py-0.2 font-mono text-[9.5px]">
            {progressText}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-1 p-1.5 short:p-1">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-extrabold">
            <span className="rounded-md bg-white/85 px-1.5 py-0.5 text-espresso">
              Rent ${set.currentRent}M
            </span>
            {set.isComplete ? (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-amberwarm-400 px-1.5 py-0.5 text-espresso">
                <Crown className="h-2.5 w-2.5" /> FULL
              </span>
            ) : !set.hasRealDeed && set.cards.length >= set.requiredSize ? (
              <span
                title="Complete sets require at least 1 real colored deed!"
                className="rounded-md bg-terracotta-100 px-1.5 py-0.5 text-terracotta-700"
              >
                Need Real Deed
              </span>
            ) : null}
          </div>

          {/* Buildings indicator */}
          {(set.boutiqueCard || set.villaCard) && (
            <div className="flex flex-wrap gap-1">
              {set.boutiqueCard && (
                <span className="inline-flex items-center gap-0.5 rounded-md bg-amberwarm-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amberwarm-600">
                  <Home className="h-2.5 w-2.5" /> Boutique +$3M
                </span>
              )}
              {set.villaCard && (
                <span className="inline-flex items-center gap-0.5 rounded-md bg-espresso px-1.5 py-0.5 text-[9px] font-extrabold text-amberwarm-400">
                  <Building2 className="h-2.5 w-2.5" /> Villa +$4M
                </span>
              )}
            </div>
          )}

          {/* Stacked Deed Pills */}
          <div className="space-y-1">
            {set.cards.map((c) => {
              const canMoveThisWild =
                isMine && Boolean(privateState?.canMoveWild) && isWildCard(c);
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-1 rounded-lg bg-white/95 px-1.5 py-1 text-[10px] font-bold text-espresso shadow-[0_1px_2px_rgba(59,43,38,0.08)]"
                >
                  <span className="truncate">
                    {c.kind === "WILD_RAINBOW" ? "🌈 " : c.kind === "WILD_DUAL" ? "🔀 " : ""}
                    {c.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="font-mono text-[9px] text-espresso-muted">
                      ${c.value}M
                    </span>
                    {canMoveThisWild && (
                      <button
                        type="button"
                        onClick={() => setMovingWild({ card: c, fromColor: set.color })}
                        title="Rearrange Wild (Free — 0 plays!)"
                        className="rounded bg-sage-100 px-1 py-0.5 text-[8.5px] font-black text-sage-700 hover:bg-sage-300"
                      >
                        Move
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // All stealable targets for Sly Deal / Forced Deal
  const stealableRivalDeeds = rivals.flatMap((r) =>
    r.sets
      .filter((s) => !s.isComplete)
      .flatMap((s) =>
        s.cards.map((c) => ({
          rival: r,
          color: s.color,
          card: c,
        }))
      )
  );

  // All rival complete sets for Deal Breaker
  const stealableCompleteSets = rivals.flatMap((r) =>
    r.sets
      .filter((s) => s.isComplete)
      .map((s) => ({
        rival: r,
        set: s,
      }))
  );

  // All my table properties (for Forced Deal)
  const myTableDeeds =
    myPublic?.sets.flatMap((s) =>
      s.cards.map((c) => ({
        color: s.color,
        card: c,
        isComplete: s.isComplete,
      }))
    ) ?? [];

  const renderActionDockContent = () => {
    if (isFinished) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amberwarm-600" />
            <div>
              <div className="font-display text-sm font-bold text-espresso">
                {results?.headline ?? "Match Complete!"}
              </div>
              <div className="text-[11px] font-semibold text-espresso-soft">
                Inspect every mogul&apos;s estate or open the victory summary.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowVictoryModal(true)}
            className="rounded-xl bg-espresso px-3.5 py-2 text-xs font-bold text-amberwarm-400 hover:bg-espresso-soft"
          >
            Show Results
          </button>
        </div>
      );
    }

    // Free Wild Move Picker
    if (movingWild && privateState?.canMoveWild) {
      const destinations =
        movingWild.card.kind === "WILD_DUAL" && movingWild.card.colors
          ? movingWild.card.colors.filter((c) => c !== movingWild.fromColor)
          : PROPERTY_COLORS.filter((c) => c !== movingWild.fromColor);
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold text-sage-700 sm:text-sm">
              <Wand2 className="h-4 w-4 shrink-0" />
              Free Wild Move (0 plays!): Move {movingWild.card.name} from{" "}
              {PROPERTY_COLOR_META[movingWild.fromColor].shortLabel} to:
            </div>
            <button
              type="button"
              onClick={() => setMovingWild(null)}
              className="rounded-lg bg-oat-200 px-2 py-1 text-[10.5px] font-bold text-espresso hover:bg-oat-300"
            >
              Cancel
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {destinations.map((c) => {
              const m = PROPERTY_COLOR_META[c];
              return (
                <button
                  key={c}
                  type="button"
                  style={{ backgroundColor: m.hex, color: m.textHex }}
                  onClick={() => {
                    sendAction({
                      type: "MOVE_WILD",
                      cardId: movingWild.card.id,
                      fromColor: movingWild.fromColor,
                      toColor: c,
                    });
                    setMovingWild(null);
                  }}
                  className="rounded-xl px-2.5 py-1 text-xs font-extrabold shadow-sm transition hover:brightness-110"
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // Discard Excess Phase
    if (publicState.phase === "DISCARD_EXCESS" && privateState && privateState.mustDiscardCount > 0) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 font-display text-sm font-bold text-terracotta-700 short:text-xs">
              <Trash2 className="h-4 w-4" />
              Hand Limit 7 — Select {privateState.mustDiscardCount} Card(s) Below to Discard (
              {discardIds.length}/{privateState.mustDiscardCount})
            </div>
            <p className="text-[11px] font-medium text-espresso-soft">
              Tap cards in your hand below to mark them for discard, then confirm.
            </p>
          </div>
          <button
            type="button"
            disabled={discardIds.length !== privateState.mustDiscardCount}
            onClick={() => sendAction({ type: "DISCARD_CARDS", cardIds: discardIds })}
            className="rounded-2xl bg-terracotta-500 px-4 py-2 font-display text-xs font-bold text-white shadow-sm hover:bg-terracotta-700 disabled:bg-oat-300 disabled:text-espresso-muted"
          >
            Confirm Discard ({discardIds.length}/{privateState.mustDiscardCount})
          </button>
        </div>
      );
    }

    // Waiting on Reaction or Payment (when another player is deciding)
    if (publicState.phase === "AWAITING_REACTION" && pa) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 shrink-0 text-terracotta-500" />
            <div>
              <div className="font-display text-xs font-bold text-espresso sm:text-sm">
                {renderReactionHeadline()}
              </div>
              <div className="text-[11px] font-semibold text-espresso-soft">
                Waiting for <strong>{getPlayerName(pa.responderId)}</strong> to Accept or play No Deal!...
                {pa.counterChain.length > 0 && ` (Counter Stack ×${pa.counterChain.length})`}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (publicState.phase === "AWAITING_PAYMENT" && pa) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HandCoins className="h-5 w-5 shrink-0 text-amberwarm-600" />
            <div>
              <div className="font-display text-xs font-bold text-espresso sm:text-sm">
                Payment Settlement: {getPlayerName(pa.currentTargetId)} owes{" "}
                {getPlayerName(pa.sourcePlayerId)} ${pa.amountOwed}M
              </div>
              <div className="text-[11px] font-semibold text-espresso-soft">
                Selecting Bank notes or Estate deeds (no change given)...
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Not my turn
    if (!isMyTurn || isSpectator) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-espresso-soft" />
            <span className="font-display text-xs font-bold text-espresso sm:text-sm">
              {isSpectator
                ? `Watching ${activePlayer?.displayName ?? "table"} (${publicState.playsRemaining}/3 plays left)`
                : `${activePlayer?.displayName ?? "Rival"}'s Turn · ${publicState.playsRemaining} play${publicState.playsRemaining === 1 ? "" : "s"} left`}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-espresso-muted">
            First to {publicState.setsToWin} complete color sets wins!
          </span>
        </div>
      );
    }

    // My turn with a card selected!
    if (selectedCard && privateState?.canPlayCards) {
      const bankButton = isBankableCard(selectedCard) ? (
        <button
          type="button"
          onClick={() => sendAction({ type: "BANK_CARD", cardId: selectedCard.id })}
          className="inline-flex items-center gap-1 rounded-xl border border-sage-300 bg-sage-100 px-3 py-1.5 text-xs font-extrabold text-sage-700 transition hover:bg-sage-500 hover:text-white"
        >
          <Coins className="h-3.5 w-3.5" /> Bank (${selectedCard.value}M)
        </button>
      ) : null;

      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 font-display text-xs font-bold text-espresso sm:text-sm">
                <span>{selectedCard.name}</span>
                <span className="rounded-full bg-oat-200 px-2 py-0.5 text-[10px] font-extrabold text-espresso">
                  ${selectedCard.value}M
                </span>
              </div>
              <p className="text-[11px] font-medium text-espresso-soft">
                {selectedCard.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {bankButton}
              <button
                type="button"
                onClick={() => setSelectedHandCardId(null)}
                className="rounded-xl bg-oat-200 p-1.5 text-espresso hover:bg-oat-300"
                title="Deselect card"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Card-specific Play Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* PROPERTY */}
            {selectedCard.kind === "PROPERTY" && selectedCard.color && (
              <button
                type="button"
                style={{
                  backgroundColor: PROPERTY_COLOR_META[selectedCard.color].hex,
                  color: PROPERTY_COLOR_META[selectedCard.color].textHex,
                }}
                onClick={() =>
                  sendAction({
                    type: "PLAY_PROPERTY",
                    cardId: selectedCard.id,
                    color: selectedCard.color!,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold shadow-sm hover:brightness-110"
              >
                <Landmark className="h-3.5 w-3.5" /> Place in{" "}
                {PROPERTY_COLOR_META[selectedCard.color].label}
              </button>
            )}

            {/* WILD_DUAL */}
            {selectedCard.kind === "WILD_DUAL" && selectedCard.colors && (
              <>
                <span className="text-[11px] font-bold text-espresso-soft">Place as:</span>
                {selectedCard.colors.map((c) => {
                  const m = PROPERTY_COLOR_META[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      style={{ backgroundColor: m.hex, color: m.textHex }}
                      onClick={() =>
                        sendAction({
                          type: "PLAY_PROPERTY",
                          cardId: selectedCard.id,
                          color: c,
                        })
                      }
                      className="rounded-xl px-3 py-1.5 text-xs font-extrabold shadow-sm hover:brightness-110"
                    >
                      {m.label}
                    </button>
                  );
                })}
              </>
            )}

            {/* WILD_RAINBOW */}
            {selectedCard.kind === "WILD_RAINBOW" && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[11px] font-bold text-espresso-soft">
                  Place on any color:
                </span>
                {PROPERTY_COLORS.map((c) => {
                  const m = PROPERTY_COLOR_META[c];
                  const hasReal = myPublic?.sets.some((s) => s.color === c && s.hasRealDeed);
                  return (
                    <button
                      key={c}
                      type="button"
                      style={{ backgroundColor: m.hex, color: m.textHex }}
                      onClick={() =>
                        sendAction({
                          type: "PLAY_PROPERTY",
                          cardId: selectedCard.id,
                          color: c,
                        })
                      }
                      className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold shadow-sm hover:brightness-110 ${
                        hasReal ? "ring-2 ring-amberwarm-400" : "opacity-90"
                      }`}
                    >
                      {m.shortLabel}
                      {hasReal ? " ★" : ""}
                    </button>
                  );
                })}
              </div>
            )}

            {/* PASS_GO */}
            {selectedCard.kind === "PASS_GO" && (
              <button
                type="button"
                onClick={() => sendAction({ type: "PLAY_PASS_GO", cardId: selectedCard.id })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3.5 py-1.5 text-xs font-extrabold text-espresso shadow-sm hover:bg-amberwarm-600 hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5" /> Play Pass Go (+2 Cards!)
              </button>
            )}

            {/* BOUTIQUE / GRAND_VILLA */}
            {(selectedCard.kind === "BOUTIQUE" || selectedCard.kind === "GRAND_VILLA") && (() => {
              const eligible = (myPublic?.sets ?? []).filter((s) =>
                selectedCard.kind === "BOUTIQUE"
                  ? s.isComplete && !s.boutiqueCard
                  : s.isComplete && Boolean(s.boutiqueCard) && !s.villaCard
              );
              if (eligible.length === 0) {
                return (
                  <span className="text-[11px] font-bold text-espresso-muted">
                    {selectedCard.kind === "BOUTIQUE"
                      ? "Complete a property set first to build a Boutique — or Bank it for $3M!"
                      : "Build a Boutique on a complete set first — or Bank Grand Villa for $4M!"}
                  </span>
                );
              }
              return (
                <>
                  <span className="text-[11px] font-bold text-espresso-soft">Build on:</span>
                  {eligible.map((s) => {
                    const m = PROPERTY_COLOR_META[s.color];
                    return (
                      <button
                        key={s.color}
                        type="button"
                        style={{ backgroundColor: m.hex, color: m.textHex }}
                        onClick={() =>
                          sendAction({
                            type: "PLAY_BUILDING",
                            cardId: selectedCard.id,
                            color: s.color,
                          })
                        }
                        className="rounded-xl px-3 py-1.5 text-xs font-extrabold shadow-sm hover:brightness-110"
                      >
                        {m.shortLabel} (+${selectedCard.kind === "BOUTIQUE" ? 3 : 4}M Rent)
                      </button>
                    );
                  })}
                </>
              );
            })()}

            {/* RENT_DUAL / RENT_WILD */}
            {(selectedCard.kind === "RENT_DUAL" || selectedCard.kind === "RENT_WILD") && (() => {
              const allowedColors: PropertyColor[] =
                selectedCard.kind === "RENT_DUAL" && selectedCard.colors
                  ? selectedCard.colors.filter((c) => myPublic?.sets.some((s) => s.color === c))
                  : (myPublic?.sets ?? []).map((s) => s.color);

              if (allowedColors.length === 0) {
                return (
                  <span className="text-[11px] font-bold text-espresso-muted">
                    You don&apos;t own a matching property yet — place one first or Bank this card!
                  </span>
                );
              }

              const chosenColor =
                rentColorChoice && allowedColors.includes(rentColorChoice)
                  ? rentColorChoice
                  : allowedColors[0]!;
              const chosenSet = myPublic?.sets.find((s) => s.color === chosenColor);
              const mult = Math.pow(2, selectedDoubleIds.length);
              const totalCharge = (chosenSet?.currentRent ?? 0) * mult;

              return (
                <div className="flex w-full flex-wrap items-center gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {allowedColors.map((c) => {
                      const m = PROPERTY_COLOR_META[c];
                      const s = myPublic?.sets.find((x) => x.color === c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            soundEngine.playBrushClick();
                            setRentColorChoice(c);
                          }}
                          style={{ backgroundColor: m.hex, color: m.textHex }}
                          className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold ${
                            chosenColor === c ? "ring-2 ring-espresso" : "opacity-75"
                          }`}
                        >
                          {m.shortLabel} (${s?.currentRent ?? 0}M)
                        </button>
                      );
                    })}
                  </div>

                  {selectedCard.kind === "RENT_WILD" && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10.5px] font-bold text-espresso-soft">Target:</span>
                      {rivals.map((r) => (
                        <button
                          key={r.userId}
                          type="button"
                          onClick={() => {
                            soundEngine.playBrushClick();
                            setRentTargetChoice(r.userId);
                          }}
                          className={`rounded-lg px-2 py-1 text-[10.5px] font-extrabold ${
                            rentTargetChoice === r.userId
                              ? "bg-espresso text-amberwarm-400"
                              : "bg-oat-200 text-espresso"
                          }`}
                        >
                          {r.displayName} (${r.totalAssetValue}M)
                        </button>
                      ))}
                    </div>
                  )}

                  {doubleRentCardsInHand.length > 0 && publicState.playsRemaining >= 2 && (
                    <div className="flex items-center gap-1">
                      {doubleRentCardsInHand.map((dc, idx) => {
                        const checked = selectedDoubleIds.includes(dc.id);
                        return (
                          <button
                            key={dc.id}
                            type="button"
                            onClick={() => toggleDoubleRent(dc.id)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-extrabold ${
                              checked
                                ? "border-amberwarm-600 bg-amberwarm-400 text-espresso"
                                : "border-oat-300 bg-white text-espresso hover:bg-amberwarm-100"
                            }`}
                          >
                            <Zap className="h-3 w-3" /> +Double #{idx + 1} (2×)
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={selectedCard.kind === "RENT_WILD" && !rentTargetChoice}
                    onClick={() =>
                      sendAction({
                        type: "PLAY_RENT",
                        cardId: selectedCard.id,
                        color: chosenColor,
                        targetPlayerId:
                          selectedCard.kind === "RENT_WILD" ? rentTargetChoice ?? undefined : undefined,
                        doubleCardIds:
                          selectedDoubleIds.length > 0 ? selectedDoubleIds : undefined,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-terracotta-500 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-terracotta-700 disabled:bg-oat-300"
                  >
                    <HandCoins className="h-3.5 w-3.5" />
                    Charge ${totalCharge}M
                    {selectedCard.kind === "RENT_DUAL" ? " to All Rivals" : ""}
                  </button>
                </div>
              );
            })()}

            {/* DEBT_COLLECTOR */}
            {selectedCard.kind === "DEBT_COLLECTOR" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-espresso-soft">Demand $5M from:</span>
                {rivals.map((r) => (
                  <button
                    key={r.userId}
                    type="button"
                    onClick={() =>
                      sendAction({
                        type: "PLAY_DEBT_COLLECTOR",
                        cardId: selectedCard.id,
                        targetPlayerId: r.userId,
                      })
                    }
                    className="rounded-xl bg-terracotta-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-terracotta-700"
                  >
                    {r.displayName} (Assets ${r.totalAssetValue}M)
                  </button>
                ))}
              </div>
            )}

            {/* BIRTHDAY */}
            {selectedCard.kind === "BIRTHDAY" && (
              <button
                type="button"
                onClick={() => sendAction({ type: "PLAY_BIRTHDAY", cardId: selectedCard.id })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3.5 py-1.5 text-xs font-extrabold text-espresso shadow-sm hover:bg-amberwarm-600 hover:text-white"
              >
                <Gift className="h-3.5 w-3.5" /> Throw Gala Birthday ($2M from every rival!)
              </button>
            )}

            {/* SLY_DEAL */}
            {selectedCard.kind === "SLY_DEAL" && (
              stealableRivalDeeds.length === 0 ? (
                <span className="text-[11px] font-bold text-espresso-muted">
                  No rival has a deed in an incomplete set right now — hold or Bank ($3M)!
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-[11px] font-bold text-espresso-soft">Steal:</span>
                  {stealableRivalDeeds.map(({ rival, color, card: tc }) => {
                    const m = PROPERTY_COLOR_META[color];
                    return (
                      <button
                        key={`${rival.userId}-${tc.id}`}
                        type="button"
                        onClick={() =>
                          sendAction({
                            type: "PLAY_SLY_DEAL",
                            cardId: selectedCard.id,
                            targetPlayerId: rival.userId,
                            targetPropertyCardId: tc.id,
                            targetColor: color,
                          })
                        }
                        style={{ borderColor: m.hex }}
                        className="rounded-xl border-2 bg-white px-2.5 py-1 text-[10.5px] font-extrabold text-espresso shadow-sm hover:bg-amberwarm-100"
                      >
                        {rival.displayName.split(" ")[0]}&apos;s {tc.name} ({m.shortLabel})
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {/* FORCED_DEAL */}
            {selectedCard.kind === "FORCED_DEAL" && (
              myTableDeeds.length === 0 || stealableRivalDeeds.length === 0 ? (
                <span className="text-[11px] font-bold text-espresso-muted">
                  Need at least 1 deed on your Estate and 1 rival incomplete deed to swap — or Bank ($3M)!
                </span>
              ) : !forcedMyPick ? (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-[11px] font-bold text-espresso-soft">
                    Step 1 — Pick YOUR deed to give:
                  </span>
                  {myTableDeeds.map(({ color, card: mc }) => {
                    const m = PROPERTY_COLOR_META[color];
                    return (
                      <button
                        key={mc.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playBrushClick();
                          setForcedMyPick({ cardId: mc.id, color, name: mc.name });
                        }}
                        style={{ borderColor: m.hex }}
                        className="rounded-xl border-2 bg-white px-2.5 py-1 text-[10.5px] font-extrabold text-espresso hover:bg-sage-100"
                      >
                        {mc.name} ({m.shortLabel})
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-[11px] font-bold text-espresso-soft">
                    Step 2 — Swap <strong>{forcedMyPick.name}</strong> for:
                  </span>
                  {stealableRivalDeeds.map(({ rival, color, card: tc }) => {
                    const m = PROPERTY_COLOR_META[color];
                    return (
                      <button
                        key={`${rival.userId}-${tc.id}`}
                        type="button"
                        onClick={() =>
                          sendAction({
                            type: "PLAY_FORCED_DEAL",
                            cardId: selectedCard.id,
                            myPropertyCardId: forcedMyPick.cardId,
                            myColor: forcedMyPick.color,
                            targetPlayerId: rival.userId,
                            targetPropertyCardId: tc.id,
                            targetColor: color,
                          })
                        }
                        style={{ borderColor: m.hex }}
                        className="inline-flex items-center gap-1 rounded-xl border-2 bg-white px-2.5 py-1 text-[10.5px] font-extrabold text-espresso hover:bg-amberwarm-100"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        {rival.displayName.split(" ")[0]}&apos;s {tc.name}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setForcedMyPick(null)}
                    className="rounded-lg bg-oat-200 px-2 py-1 text-[10px] font-bold text-espresso"
                  >
                    Back
                  </button>
                </div>
              )
            )}

            {/* DEAL_BREAKER */}
            {selectedCard.kind === "DEAL_BREAKER" && (
              !publicState.dealBreakerUnlocked ? (
                <span className="inline-flex items-center gap-1 rounded-xl bg-amberwarm-100 px-2.5 py-1 text-[11px] font-extrabold text-amberwarm-600">
                  <AlertTriangle className="h-3.5 w-3.5" /> Deal Breaker Guard: Unlocks in Round 2! (Hold it or Bank for $5M)
                </span>
              ) : stealableCompleteSets.length === 0 ? (
                <span className="text-[11px] font-bold text-espresso-muted">
                  No rival has a complete property set yet — hold for the knockout blow!
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-espresso-soft">
                    Steal Complete Set:
                  </span>
                  {stealableCompleteSets.map(({ rival, set }) => {
                    const m = PROPERTY_COLOR_META[set.color];
                    return (
                      <button
                        key={`${rival.userId}-${set.color}`}
                        type="button"
                        style={{ backgroundColor: m.hex, color: m.textHex }}
                        onClick={() =>
                          sendAction({
                            type: "PLAY_DEAL_BREAKER",
                            cardId: selectedCard.id,
                            targetPlayerId: rival.userId,
                            targetSetColor: set.color,
                          })
                        }
                        className="rounded-xl px-3 py-1.5 text-xs font-extrabold shadow-sm hover:brightness-110"
                      >
                        💥 {rival.displayName.split(" ")[0]}&apos;s {m.label}
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {/* NO_DEAL & DOUBLE_RENT hints */}
            {selectedCard.kind === "NO_DEAL" && (
              <span className="text-[11px] font-semibold text-espresso-soft">
                Keep in hand to cancel rival Rent, Steals, or Deal Breakers — or Bank for $4M!
              </span>
            )}
            {selectedCard.kind === "DOUBLE_RENT" && (
              <span className="text-[11px] font-semibold text-espresso-soft">
                Tap a Rent card in your hand to pair this for 2× rent — or Bank for $1M!
              </span>
            )}
          </div>
        </div>
      );
    }

    // Default My Turn Bar (no card selected)
    const handCount = privateState?.hand.length ?? 0;
    const willDiscard = handCount > 7;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-display text-xs font-bold text-espresso sm:text-sm">
            <Crown className="h-4 w-4 shrink-0 text-amberwarm-600" />
            {publicState.playsRemaining > 0
              ? `Your Turn · ${publicState.playsRemaining} of 3 Plays Left`
              : "All 3 Plays Used — Rearrange Wilds (Free) or End Turn!"}
          </div>
          <p className="text-[11px] font-medium text-espresso-soft">
            {publicState.playsRemaining > 0
              ? "Tap any card in your hand below to Place a Deed, Bank cash, or launch an Action."
              : willDiscard
                ? `You hold ${handCount} cards — Ending Turn will prompt you to discard ${handCount - 7} down to 7.`
                : "Click End Turn to pass to the next mogul."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => sendAction({ type: "END_TURN" })}
          className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 font-display text-xs font-extrabold shadow-sm transition short:py-1.5 ${
            publicState.playsRemaining === 0
              ? "animate-pulse bg-sage-500 text-white hover:bg-sage-700"
              : "bg-espresso text-amberwarm-400 hover:bg-espresso-soft"
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          {willDiscard ? `End Turn (Discard ${handCount - 7})` : "End Turn"}
        </button>
      </div>
    );
  };

  // ================= JACKBOX PHONE CONTROLLER MODE =================
  if (controllerMode && !isSpectator && !isFinished) {
    const isMyReactionNow =
      publicState.phase === "AWAITING_REACTION" && Boolean(privateState?.isMyReaction) && Boolean(pa);
    const isMyPaymentNow =
      publicState.phase === "AWAITING_PAYMENT" &&
      Boolean(privateState?.isMyPayment) &&
      Boolean(pa) &&
      Boolean(myPublic);
    const isMyDiscardNow =
      publicState.phase === "DISCARD_EXCESS" && Boolean(privateState && privateState.mustDiscardCount > 0);

    let statusText = `${activePlayer?.displayName ?? "Rival"}'s Turn — Watch the TV`;
    let statusTone: ControllerStatusTone = "waiting";

    if (isMyReactionNow && pa) {
      statusText = `REACT NOW! ${pa.sourceCardName.toUpperCase()} TARGETS YOU`;
      statusTone = "urgent";
    } else if (isMyPaymentNow && pa) {
      statusText = `PAY $${pa.amountOwed}M TO ${getPlayerName(pa.sourcePlayerId).toUpperCase()}`;
      statusTone = "urgent";
    } else if (isMyDiscardNow && privateState) {
      statusText = `HAND LIMIT 7 · TAP ${privateState.mustDiscardCount} CARD${privateState.mustDiscardCount === 1 ? "" : "S"} TO DISCARD`;
      statusTone = "urgent";
    } else if (publicState.phase === "AWAITING_REACTION" && pa) {
      statusText = `Waiting for ${getPlayerName(pa.responderId)} to React...`;
      statusTone = "waiting";
    } else if (publicState.phase === "AWAITING_PAYMENT" && pa) {
      statusText = `${getPlayerName(pa.currentTargetId)} Paying $${pa.amountOwed}M...`;
      statusTone = "waiting";
    } else if (isMyTurn && publicState.phase === "PLAY_CARDS") {
      statusText =
        publicState.playsRemaining > 0
          ? `Your Turn · ${publicState.playsRemaining}/3 Plays Left`
          : "All 3 Plays Used · Move Wilds or End Turn!";
      statusTone = "active";
    }

    const handCount = privateState?.hand.length ?? 0;
    const willDiscardOnEnd = handCount > 7;

    const controllerHeaderMeta = (
      <div className="flex items-center gap-1">
        <span className="rounded-full bg-amberwarm-400/20 px-2 py-0.5 text-[10px] font-black text-amberwarm-300">
          {myPublic?.completeSetCount ?? 0}/{publicState.setsToWin} Sets
        </span>
        <span className="rounded-full bg-sage-500/25 px-2 py-0.5 font-mono text-[10px] font-black text-sage-100">
          ${myPublic?.bankTotal ?? 0}M
        </span>
        {isMyTurn && publicState.phase === "PLAY_CARDS" && (
          <span className="rounded-full bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-black text-white">
            {publicState.playsRemaining}/3
          </span>
        )}
      </div>
    );

    const controllerFooter = isMyReactionNow ? null : isMyPaymentNow && pa ? (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setPayBankIds([]);
            setPayTableIds([]);
          }}
          className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3.5 text-xs font-black uppercase text-oat-100 active:scale-[0.98]"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={!paymentComputation.valid}
          onClick={() =>
            sendAction({
              type: "PAY_DEBT",
              bankCardIds: payBankIds,
              tableCardIds: payTableIds,
            })
          }
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-amberwarm-400 px-4 py-3.5 font-display text-base font-black uppercase text-espresso shadow-lg active:scale-[0.98] disabled:bg-white/10 disabled:text-oat-300/50"
        >
          <CheckCircle2 className="h-5 w-5" />
          PAY NOW (${paymentComputation.selectedTotal}M / ${pa.amountOwed}M)
        </button>
      </div>
    ) : isMyDiscardNow && privateState ? (
      <button
        type="button"
        disabled={discardIds.length !== privateState.mustDiscardCount}
        onClick={() => sendAction({ type: "DISCARD_CARDS", cardIds: discardIds })}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-terracotta-500 px-4 py-3.5 font-display text-base font-black uppercase text-white shadow-lg active:scale-[0.98] disabled:bg-white/10 disabled:text-oat-300/50"
      >
        <Trash2 className="h-5 w-5" />
        CONFIRM DISCARD ({discardIds.length}/{privateState.mustDiscardCount})
      </button>
    ) : isMyTurn && publicState.phase === "PLAY_CARDS" ? (
      <button
        type="button"
        onClick={() => sendAction({ type: "END_TURN" })}
        className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 font-display text-base font-black uppercase shadow-lg active:scale-[0.98] ${
          publicState.playsRemaining === 0
            ? "animate-pulse bg-sage-500 text-white"
            : "border border-amberwarm-400/50 bg-amberwarm-400/20 text-amberwarm-300"
        }`}
      >
        <CheckCircle2 className="h-5 w-5" />
        {willDiscardOnEnd ? `End Turn (Discard ${handCount - 7})` : "End Turn"}
      </button>
    ) : (
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-bold text-oat-200">
        <span className="truncate">
          {activePlayer?.displayName ?? "Rival"} · {publicState.playsRemaining}/3 plays left
        </span>
        {privateState && privateState.myNoDealCardIds.length > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-terracotta-500/30 px-2 py-0.5 text-[10px] font-black text-terracotta-100">
            <Shield className="h-3 w-3" /> {privateState.myNoDealCardIds.length}× No Deal!
          </span>
        )}
      </div>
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
          gameTitle="Deal Steal"
          accent="amber"
          statusText={statusText}
          statusTone={statusTone}
          timerText={`${remainingSec}s`}
          headerMeta={controllerHeaderMeta}
          onToggleFullView={onToggleControllerMode}
          onOpenTutorial={onOpenTutorial}
          leaveNode={
            <LeaveMatchButton
              type="button"
              active={!isSpectator && !isFinished}
              practice={tutorialMode}
              onLeave={() => onExitGame({ finished: isFinished })}
              className="inline-flex h-7 items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2 text-[11px] font-bold text-oat-100 hover:bg-terracotta-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </LeaveMatchButton>
          }
          footer={controllerFooter}
        >
          {actionToast && (
            <div className="mb-3 rounded-2xl border border-amberwarm-400/70 bg-[#322217] px-3.5 py-2 text-center text-xs font-extrabold text-amberwarm-200 shadow">
              {actionToast}
            </div>
          )}

          {/* URGENT TAKEOVER 1: REACTION / NO DEAL! COUNTER WINDOW */}
          {isMyReactionNow && pa && privateState ? (
            <section className="flex flex-1 flex-col justify-between gap-4 rounded-3xl border-2 border-terracotta-400 bg-gradient-to-b from-[#3A1B17] to-[#231210] p-4 shadow-xl">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-500 px-3 py-1 text-xs font-black uppercase tracking-wider text-white">
                    <ShieldAlert className="h-4 w-4" /> Urgent Defense
                  </span>
                  {pa.counterChain.length > 0 && (
                    <span className="rounded-full bg-amberwarm-400 px-2.5 py-1 text-xs font-black text-espresso">
                      Counter Chain ×{pa.counterChain.length}
                    </span>
                  )}
                </div>

                <h2 className="font-display text-xl font-black leading-snug text-white">
                  {renderReactionHeadline()}
                </h2>

                {pa.counterChain.length > 0 && (
                  <div className="space-y-1.5 rounded-2xl border border-white/15 bg-black/30 p-3">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-oat-300">
                      No Deal! Stack
                    </div>
                    {pa.counterChain.map((entry, idx) => (
                      <div
                        key={`${entry.cardId}-${idx}`}
                        className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <span>
                          #{idx + 1} {entry.playerName} played No Deal!
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-black ${
                            idx % 2 === 0
                              ? "bg-sage-500 text-white"
                              : "bg-terracotta-500 text-white"
                          }`}
                        >
                          {idx % 2 === 0 ? "BLOCKS" : "OVERRIDES"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-xs font-semibold leading-relaxed text-oat-200">
                  {pa.counterChain.length % 2 === 1
                    ? `Your ${pa.sourceCardName} is BLOCKED! Slam a No Deal! to override, or accept the block.`
                    : pa.amountOwed > 0
                      ? `Slam No Deal! to cancel this $${pa.amountOwed}M charge completely — or accept to choose payment cards.`
                      : `Slam No Deal! to block this action completely — or accept and let it resolve.`}
                </p>
              </div>

              <div className="flex flex-col gap-3">
                {privateState.myNoDealCardIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      sendAction({
                        type: "RESPOND_REACTION",
                        decision: "counter",
                        cardId: privateState.myNoDealCardIds[0],
                      })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-amberwarm-300 bg-terracotta-500 px-4 py-4 font-display text-lg font-black uppercase text-white shadow-xl active:scale-[0.98]"
                  >
                    <Shield className="h-5 w-5" />
                    NO DEAL! ({pa.counterChain.length % 2 === 1 ? "OVERRIDE" : "BLOCK"} ·{" "}
                    {privateState.myNoDealCardIds.length} Left)
                  </button>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-2.5 text-center text-xs font-bold text-oat-300">
                    No &ldquo;No Deal!&rdquo; card in hand
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => sendAction({ type: "RESPOND_REACTION", decision: "accept" })}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amberwarm-400 px-4 py-4 font-display text-base font-black uppercase text-espresso shadow-lg active:scale-[0.98]"
                >
                  <Check className="h-5 w-5 stroke-[3]" />
                  {pa.counterChain.length % 2 === 1
                    ? "Accept Block"
                    : pa.amountOwed > 0
                      ? `Accept & Pay $${pa.amountOwed}M`
                      : "Accept"}
                </button>
              </div>
            </section>
          ) : isMyPaymentNow && pa && myPublic && privateState ? (
            /* URGENT TAKEOVER 2: PAYMENT PICKER */
            <section className="space-y-3 pb-2">
              <div className="rounded-3xl border-2 border-amberwarm-400/80 bg-[#2C1E14] p-3.5 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amberwarm-300">
                      Payment Settlement · No Change Given
                    </div>
                    <h2 className="font-display text-lg font-black text-white">
                      Pay {getPlayerName(pa.sourcePlayerId)} ${pa.amountOwed}M
                    </h2>
                    <div className="text-xs font-semibold text-oat-300">{pa.sourceCardName}</div>
                  </div>
                  <div className="rounded-2xl bg-black/40 px-3 py-1.5 text-right">
                    <div className="text-[9.5px] font-bold uppercase text-oat-300">Selected</div>
                    <div
                      className={`font-mono text-base font-black ${
                        paymentComputation.valid ? "text-emerald-300" : "text-amberwarm-300"
                      }`}
                    >
                      ${paymentComputation.selectedTotal}M / ${pa.amountOwed}M
                    </div>
                  </div>
                </div>

                {privateState.suggestedPayment && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playBrushClick();
                      setPayBankIds(privateState.suggestedPayment!.bankCardIds);
                      setPayTableIds(privateState.suggestedPayment!.tableCardIds);
                    }}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 px-4 py-3 font-display text-sm font-black text-white shadow active:scale-[0.98]"
                  >
                    <Sparkles className="h-4 w-4" />
                    Auto-Select Minimum (${privateState.suggestedPayment.totalValue}M)
                  </button>
                )}

                {paymentComputation.warning && (
                  <div
                    className={`mt-2.5 flex items-center gap-2 rounded-2xl px-3 py-2 text-xs font-bold ${
                      paymentComputation.valid
                        ? "bg-amberwarm-400/20 text-amberwarm-200"
                        : "bg-terracotta-500/25 text-terracotta-100"
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{paymentComputation.warning}</span>
                  </div>
                )}
              </div>

              {/* Bank Cards */}
              <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-3">
                <div className="mb-2 text-xs font-black uppercase tracking-wider text-sage-200">
                  Your Bank (${myPublic.bankTotal}M)
                </div>
                {myPublic.bank.length === 0 ? (
                  <p className="text-xs font-semibold text-oat-300">No cards in Bank.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {myPublic.bank.map((c) => {
                      const checked = payBankIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playBrushClick();
                            setPayBankIds((prev) =>
                              prev.includes(c.id)
                                ? prev.filter((id) => id !== c.id)
                                : [...prev, c.id]
                            );
                          }}
                          className={`flex items-center justify-between rounded-2xl border-2 px-3 py-2.5 text-left transition active:scale-[0.98] ${
                            checked
                              ? "border-sage-400 bg-sage-500 text-white shadow"
                              : "border-white/15 bg-white/10 text-oat-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-sm font-black">${c.value}M</div>
                            <div className="truncate text-[11px] font-semibold opacity-90">
                              {c.name}
                            </div>
                          </div>
                          {checked && <Check className="h-4 w-4 shrink-0 stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Table Properties */}
              <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-3">
                <div className="mb-2 text-xs font-black uppercase tracking-wider text-amberwarm-300">
                  Your Table Properties &amp; Buildings
                </div>
                {myPublic.sets.length === 0 ? (
                  <p className="text-xs font-semibold text-oat-300">No properties on table.</p>
                ) : (
                  <div className="space-y-2">
                    {myPublic.sets.map((s) => {
                      const m = PROPERTY_COLOR_META[s.color];
                      const allCards: Array<{ card: GildedCard; label: string }> = [
                        ...s.cards.map((c) => ({ card: c, label: c.name })),
                        ...(s.boutiqueCard
                          ? [{ card: s.boutiqueCard, label: "Boutique (Bank)" }]
                          : []),
                        ...(s.villaCard
                          ? [{ card: s.villaCard, label: "Grand Villa (Bank)" }]
                          : []),
                      ];
                      return (
                        <div
                          key={s.color}
                          style={{ borderColor: m.hex }}
                          className="rounded-2xl border-2 bg-black/25 p-2.5"
                        >
                          <div className="mb-1.5 flex items-center justify-between text-xs font-black">
                            <span
                              className="rounded-md px-2 py-0.5 text-[10.5px]"
                              style={{ backgroundColor: m.hex, color: m.textHex }}
                            >
                              {m.label}
                            </span>
                            {s.isComplete && (
                              <span className="rounded bg-amberwarm-400 px-1.5 py-0.5 text-[9.5px] text-espresso">
                                COMPLETE SET
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {allCards.map(({ card: c, label }) => {
                              const unpayable = c.value <= 0;
                              const checked = payTableIds.includes(c.id);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  disabled={unpayable}
                                  onClick={() => {
                                    soundEngine.playBrushClick();
                                    setPayTableIds((prev) =>
                                      prev.includes(c.id)
                                        ? prev.filter((id) => id !== c.id)
                                        : [...prev, c.id]
                                    );
                                  }}
                                  className={`flex items-center justify-between rounded-xl border-2 px-3 py-2 text-xs font-extrabold transition ${
                                    unpayable
                                      ? "cursor-not-allowed border-white/10 bg-white/5 text-oat-300/40 line-through"
                                      : checked
                                        ? "border-terracotta-400 bg-terracotta-500 text-white"
                                        : "border-white/15 bg-white/10 text-oat-50"
                                  }`}
                                >
                                  <span className="truncate">
                                    <span className="mr-1.5 font-mono">${c.value}M</span>
                                    {label}
                                  </span>
                                  {checked && <Check className="h-4 w-4 shrink-0 stroke-[3]" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : isMyDiscardNow && privateState ? (
            /* URGENT TAKEOVER 3: DISCARD OVER-LIMIT */
            <section className="space-y-3 pb-2">
              <div className="rounded-3xl border-2 border-terracotta-400 bg-[#351A16] p-3.5 text-center">
                <h2 className="font-display text-base font-black text-white">
                  Tap {privateState.mustDiscardCount} Excess Card
                  {privateState.mustDiscardCount === 1 ? "" : "s"} to Discard
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-oat-200">
                  Selected {discardIds.length} / {privateState.mustDiscardCount} — Hand limit is 7
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {privateState.hand.map((card) => {
                  const isMarked = discardIds.includes(card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectHandCard(card)}
                      className={`relative flex min-h-[126px] flex-col overflow-hidden rounded-2xl border-2 bg-oat-50 text-left text-espresso shadow transition active:scale-[0.97] ${
                        isMarked
                          ? "border-terracotta-400 ring-4 ring-terracotta-500/80"
                          : "border-white/30"
                      }`}
                    >
                      <div
                        style={cardHeaderStyle(card)}
                        className="flex w-full items-center justify-between px-2 py-1.5 text-[10px] font-black uppercase"
                      >
                        <span className="truncate">{cardKindTag(card)}</span>
                        <span className="ml-1 shrink-0 rounded bg-black/25 px-1.5 font-mono">
                          ${card.value}M
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-2.5">
                        <div className="font-display text-xs font-bold leading-snug text-espresso">
                          {card.name}
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-[10px] font-semibold text-espresso-muted">
                            {card.kind === "CASH" ? "Cash" : cardKindTag(card)}
                          </span>
                          {isMarked && (
                            <span className="rounded-md bg-terracotta-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                              DISCARD
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : (
            /* NORMAL CONTROLLER VIEW: 2 CLEAN TABS */
            <div className="flex flex-1 flex-col gap-3 pb-2">
              {/* 2-Tab Switcher */}
              <div className="grid shrink-0 grid-cols-2 gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] p-1">
                <button
                  type="button"
                  onClick={() => setControllerTab("hand")}
                  className={`rounded-xl py-2.5 font-display text-xs font-black uppercase tracking-wide transition ${
                    controllerTab === "hand"
                      ? "bg-amberwarm-400 text-espresso shadow"
                      : "text-oat-200 hover:bg-white/10"
                  }`}
                >
                  My Hand ({privateState?.hand.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setControllerTab("table")}
                  className={`rounded-xl py-2.5 font-display text-xs font-black uppercase tracking-wide transition ${
                    controllerTab === "table"
                      ? "bg-amberwarm-400 text-espresso shadow"
                      : "text-oat-200 hover:bg-white/10"
                  }`}
                >
                  My Table (${myPublic?.bankTotal ?? 0}M)
                </button>
              </div>

              {controllerTab === "hand" ? (
                <div className="flex flex-1 flex-col gap-3">
                  {/* Waiting banner when another player is resolving reaction/payment */}
                  {publicState.phase === "AWAITING_REACTION" && pa && (
                    <TvWatchBanner
                      title={`Waiting for ${getPlayerName(pa.responderId)}`}
                      subtitle={renderReactionHeadline()}
                    />
                  )}
                  {publicState.phase === "AWAITING_PAYMENT" && pa && (
                    <TvWatchBanner
                      title={`${getPlayerName(pa.currentTargetId)} Owes $${pa.amountOwed}M`}
                      subtitle="Watch the TV while payment settles!"
                    />
                  )}

                  {/* Selected Card Huge Action Panel */}
                  {selectedCard && privateState?.canPlayCards && (
                    <section className="rounded-3xl border-2 border-amberwarm-400 bg-oat-50 p-3.5 text-espresso shadow-xl">
                      {renderActionDockContent()}
                    </section>
                  )}

                  {/* Giant Crisp Private Hand Grid */}
                  {!privateState || privateState.hand.length === 0 ? (
                    <TvWatchBanner
                      title="Empty Hand!"
                      subtitle="You'll draw 5 fresh cards automatically at the start of your next turn."
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {privateState.hand.map((card) => {
                        const isSelected = selectedHandCardId === card.id;
                        const interactive = Boolean(privateState.canPlayCards);
                        const rentMeta =
                          card.kind === "PROPERTY" && card.color
                            ? PROPERTY_COLOR_META[card.color]
                            : null;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            disabled={!interactive}
                            onClick={() => handleSelectHandCard(card)}
                            className={`deed-card relative flex min-h-[146px] flex-col overflow-hidden rounded-2xl border-2 bg-oat-50 text-left text-espresso shadow-md transition-all active:scale-[0.97] ${
                              isSelected
                                ? "-translate-y-1 border-amberwarm-400 ring-4 ring-amberwarm-400/80 shadow-xl"
                                : interactive
                                  ? "border-white/60 hover:border-amberwarm-400"
                                  : "border-white/20 opacity-80"
                            }`}
                          >
                            <div
                              style={cardHeaderStyle(card)}
                              className="flex w-full items-center justify-between px-2.5 py-1.5 text-[10.5px] font-black uppercase tracking-tight"
                            >
                              <span className="truncate">{cardKindTag(card)}</span>
                              <span className="ml-1 shrink-0 rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px]">
                                ${card.value}M
                              </span>
                            </div>
                            <DeedPrint kind={card.kind} />
                            <div className="flex flex-1 flex-col justify-between p-2.5">
                              <div className="font-display text-sm font-black leading-tight text-espresso">
                                {card.name}
                              </div>
                              {rentMeta ? (
                                <div className="mt-1 text-[10.5px] font-bold text-espresso-muted">
                                  Set {rentMeta.setSize} · ${rentMeta.rentLadder.join("/")}M
                                </div>
                              ) : (
                                <div className="mt-1 line-clamp-2 text-[10.5px] font-semibold leading-snug text-espresso-soft">
                                  {card.description}
                                </div>
                              )}
                              <div className="mt-1.5 flex items-center justify-between text-[9.5px] font-extrabold text-espresso-soft">
                                <span>
                                  {card.kind === "CASH"
                                    ? "Bank Only"
                                    : isBankableCard(card)
                                      ? "Play / Bank"
                                      : "Estate Only"}
                                </span>
                                {isSelected && (
                                  <span className="rounded-md bg-amberwarm-400 px-1.5 py-0.5 text-espresso">
                                    SELECTED
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* MY PROPERTIES & BANK TAB */
                <div className="space-y-3">
                  {/* Free Wild Move Picker inside Table Tab */}
                  {movingWild && privateState?.canMoveWild && (
                    <div className="rounded-3xl border-2 border-sage-400 bg-oat-50 p-3.5 text-espresso shadow-lg">
                      {renderActionDockContent()}
                    </div>
                  )}

                  {/* My Bank Summary */}
                  <div className="rounded-3xl border border-sage-400/40 bg-[#142C21] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-black uppercase text-sage-100">
                        <Coins className="h-4 w-4 text-amberwarm-400" /> My Bank
                      </span>
                      <span className="rounded-full bg-sage-500 px-3 py-0.5 font-mono text-sm font-black text-white">
                        ${myPublic?.bankTotal ?? 0}M
                      </span>
                    </div>
                    {!myPublic || myPublic.bank.length === 0 ? (
                      <p className="mt-2 text-xs font-semibold text-sage-200/75">
                        No banked cash yet — bank Cash or spare Action cards to protect your estates!
                      </p>
                    ) : (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {[...myPublic.bank]
                          .sort((a, b) => b.value - a.value)
                          .map((c) => (
                            <span
                              key={c.id}
                              className="inline-flex items-center gap-1 rounded-xl border border-sage-300/40 bg-white/10 px-2.5 py-1 text-xs font-extrabold text-white"
                            >
                              <span className="font-mono text-amberwarm-300">${c.value}M</span>
                              {c.kind !== "CASH" && (
                                <span className="max-w-[90px] truncate text-[10.5px] opacity-85">
                                  {c.name}
                                </span>
                              )}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* My Property Sets List (ONLY mine!) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-black uppercase tracking-wider text-oat-300">
                        My Property Sets ({myPublic?.completeSetCount ?? 0}/{publicState.setsToWin} Complete)
                      </span>
                      {privateState?.canMoveWild &&
                        myPublic?.sets.some((s) => s.cards.some(isWildCard)) && (
                          <span className="rounded-full bg-sage-500/25 px-2 py-0.5 text-[10px] font-black text-sage-200">
                            Free Wild Moves Active
                          </span>
                        )}
                    </div>

                    {!myPublic || myPublic.sets.length === 0 ? (
                      <div className="rounded-3xl border border-dashed border-white/20 bg-white/[0.04] p-6 text-center text-xs font-semibold text-oat-300">
                        No properties laid down yet — switch to My Hand to play deeds!
                      </div>
                    ) : (
                      myPublic.sets.map((s) => {
                        const m = PROPERTY_COLOR_META[s.color];
                        return (
                          <div
                            key={s.color}
                            style={{ borderColor: m.hex }}
                            className={`overflow-hidden rounded-2xl border-2 bg-oat-50 text-espresso shadow ${
                              s.isComplete ? "ring-2 ring-amberwarm-400" : ""
                            }`}
                          >
                            <div
                              style={{ backgroundColor: m.hex, color: m.textHex }}
                              className="flex items-center justify-between px-3 py-2 text-xs font-black"
                            >
                              <span className="flex items-center gap-1.5">
                                {m.label} ({s.cards.length}/{s.requiredSize})
                                {s.isComplete && <Crown className="h-3.5 w-3.5" />}
                              </span>
                              <span className="rounded-full bg-black/25 px-2 py-0.5 font-mono text-[11px]">
                                Rent ${s.currentRent}M
                              </span>
                            </div>
                            <div className="space-y-1.5 p-2.5">
                              {(s.boutiqueCard || s.villaCard) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {s.boutiqueCard && (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-amberwarm-100 px-2 py-0.5 text-[10px] font-black text-amberwarm-600">
                                      <Home className="h-3 w-3" /> Boutique +$3M
                                    </span>
                                  )}
                                  {s.villaCard && (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-espresso px-2 py-0.5 text-[10px] font-black text-amberwarm-400">
                                      <Building2 className="h-3 w-3" /> Grand Villa +$4M
                                    </span>
                                  )}
                                </div>
                              )}
                              {s.cards.map((c) => {
                                const canMoveThisWild =
                                  Boolean(privateState?.canMoveWild) && isWildCard(c);
                                return (
                                  <div
                                    key={c.id}
                                    className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs font-bold shadow-sm"
                                  >
                                    <span className="truncate">
                                      {c.kind === "WILD_RAINBOW"
                                        ? "🌈 "
                                        : c.kind === "WILD_DUAL"
                                          ? "🔀 "
                                          : ""}
                                      {c.name}
                                    </span>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <span className="font-mono text-[11px] text-espresso-muted">
                                        ${c.value}M
                                      </span>
                                      {canMoveThisWild && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setMovingWild({ card: c, fromColor: s.color })
                                          }
                                          className="rounded-lg bg-sage-500 px-2.5 py-1 text-[10.5px] font-black text-white shadow-sm active:scale-95"
                                        >
                                          {c.kind === "WILD_DUAL" ? "Flip Wild" : "Move Wild"}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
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

      {/* ================= TOP GILDED TOOLBAR ================= */}
      <header data-game="gilded-deeds" className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amberwarm-400/40 bg-gradient-to-r from-[#2D201B] via-[#3B2B26] to-[#2D201B] px-3 py-2 text-oat-50 shadow-md short:flex-nowrap short:gap-1.5 short:px-2.5 short:py-1">
        <div className="flex min-w-0 items-center gap-2 short:gap-1.5">
          <div className="flex items-center gap-1.5">
            <GameStamp slug="gilded-deeds" />
            <span className="whitespace-nowrap font-display text-sm font-bold tracking-tight text-amberwarm-400 sm:text-base short:text-xs">
              Deal Steal
            </span>
          </div>
          <span className="hidden whitespace-nowrap rounded-full border border-amberwarm-400/35 bg-amberwarm-400/15 px-2 py-0.5 text-[10px] font-extrabold text-amberwarm-100 md:inline-flex short:hidden">
            R{publicState.roundNumber} · T{publicState.turnNumber} ·{" "}
            {publicState.dealBreakerUnlocked ? "DB Live" : "DB R2+"}
          </span>
          <span className="truncate rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-extrabold text-oat-100 short:px-1.5 short:text-[9.5px]">
            {renderPhasePill()}
          </span>
        </div>

        {/* Center: Deck Counter + Plays Pips */}
        <div className="flex items-center gap-2 short:gap-1">
          <div
            className="hidden items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-2 py-1 text-[10px] font-extrabold text-oat-100 sm:flex short:px-1.5 short:py-0.5"
            title="Draw Deck & Discard Pile"
          >
            <Layers className="h-3 w-3 text-amberwarm-400" />
            <span>Deck {publicState.deckCount}</span>
            <span className="opacity-50">·</span>
            <span>Disc {publicState.discardCount}</span>
          </div>

          <div
            className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-2 py-1 short:px-1.5 short:py-0.5"
            title="Plays remaining this turn (up to 3)"
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-2.5 w-2.5 rounded-full transition ${
                  i < publicState.playsRemaining
                    ? "bg-amberwarm-400 shadow-[0_0_6px_rgba(235,179,84,0.8)]"
                    : "bg-white/20"
                }`}
              />
            ))}
          </div>
          {!isFinished && (
            <span
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1 font-mono text-[11px] font-extrabold short:px-1.5 short:py-0.5 short:text-[10px] ${
                remainingSec <= 10
                  ? "bg-terracotta-500 text-white"
                  : "bg-white/10 text-oat-100"
              }`}
            >
              <Clock className="h-3 w-3" /> {remainingSec}s
            </span>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1.5 short:gap-1">
          {tvMode && isFinished && !showVictoryModal && (
            <button
              type="button"
              onClick={() => setShowVictoryModal(true)}
              className="rounded-xl bg-amberwarm-400 px-3 py-1 text-xs font-black text-espresso hover:brightness-105"
            >
              Show Results
            </button>
          )}
          {!tvMode && hasDedicatedQuickTour && (
            <button
              type="button"
              aria-label="Quick tour"
              onClick={() => setShowQuickTour(true)}
              title="Interactive Quick Tour"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-white/20 short:px-1.5 short:py-0.5"
            >
              <Compass className="h-3.5 w-3.5 text-amberwarm-400" />
              <span className="hidden sm:inline short:hidden">Tour</span>
            </button>
          )}

          {!tvMode && (
            <button
              type="button"
              aria-label="Rules"
              onClick={onOpenTutorial}
              title="Deal Steal Rules"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-white/20 short:px-1.5 short:py-0.5"
            >
              <BookOpen className="h-3.5 w-3.5 text-amberwarm-400" />
              <span className="hidden md:inline short:hidden">Rules</span>
            </button>
          )}

          {!tvMode && (
            <button
              type="button"
              onClick={toggleSound}
              title={soundEnabled ? "Mute Sound" : "Unmute Sound"}
              className="rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20 short:p-1"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-terracotta-100" />
              )}
            </button>
          )}

          {!tvMode && (
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              title="Table Chat & Quick Quips"
              className="relative rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20 short:p-1"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {unreadChat > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amberwarm-400 text-[9px] font-black text-espresso">
                  {unreadChat}
                </span>
              )}
            </button>
          )}

          {!tvMode && <VoiceChatDock />}
          {!tvMode && (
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
          )}
        </div>
      </header>

      {/* Toast Notification */}
      {actionToast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 max-w-[92vw] -translate-x-1/2 rounded-2xl border border-amberwarm-400 bg-espresso/95 px-4 py-2 text-center text-xs font-extrabold text-amberwarm-100 shadow-cozy">
          {actionToast}
        </div>
      )}

      {/* ================= MAIN CARD-TABLE WORKSPACE ================= */}
      {tvMode ? (
        <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-gradient-to-b from-oat-100 via-oat-100 to-oat-200/80 p-4">
          {/* LIVE ACTION DRAMA BANNER FOR TV */}
          {(publicState.phase === "AWAITING_REACTION" ||
            publicState.phase === "AWAITING_PAYMENT") &&
            pa && (
              <section className="shrink-0 rounded-3xl border-2 border-terracotta-500 bg-gradient-to-r from-[#3B1B16] via-[#54221B] to-[#3B1B16] px-5 py-3.5 text-white shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amberwarm-400 text-espresso shadow">
                      {publicState.phase === "AWAITING_PAYMENT" ? (
                        <HandCoins className="h-6 w-6" />
                      ) : (
                        <ShieldAlert className="h-6 w-6" />
                      )}
                    </span>
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-amberwarm-300">
                        {publicState.phase === "AWAITING_PAYMENT"
                          ? `Payment Settlement · $${pa.amountOwed}M Due`
                          : `Action Counter Window${pa.counterChain.length > 0 ? ` · Chain ×${pa.counterChain.length}` : ""}`}
                      </div>
                      <div className="font-display text-lg font-black leading-tight text-white">
                        {renderReactionHeadline()}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-2xl bg-white/15 px-3.5 py-1.5 text-xs font-black uppercase tracking-wide text-amberwarm-200">
                    {publicState.phase === "AWAITING_PAYMENT"
                      ? `${getPlayerName(pa.currentTargetId)} Selecting Payment...`
                      : `Waiting for ${getPlayerName(pa.responderId)}`}
                  </span>
                </div>
              </section>
            )}

          {/* ALL PLAYERS' PROPERTY BOARDS + BANK PILES + LIVE DEAL LEDGER */}
          <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
            <section
              className={`grid min-h-0 flex-1 content-start gap-3 overflow-y-auto pr-1 ${
                publicState.players.length <= 2
                  ? "grid-cols-1 md:grid-cols-2"
                  : publicState.players.length <= 4
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
              }`}
            >
              {publicState.players.map((p) => (
                <div
                  key={p.userId}
                  className={`flex flex-col rounded-3xl border-2 p-3.5 shadow-sm transition ${
                    p.isActive
                      ? "border-amberwarm-400 bg-gradient-to-br from-[#FFFDF7] to-amberwarm-100/40 ring-2 ring-amberwarm-400/50"
                      : "border-oat-300 bg-oat-50"
                  }`}
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-oat-200 pb-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                          p.isActive
                            ? "bg-amberwarm-400 text-espresso shadow"
                            : "bg-oat-200 text-espresso"
                        }`}
                      >
                        {shortInitials(p.displayName)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-display text-base font-black text-espresso">
                          {p.displayName}
                        </div>
                        <div className="text-[11px] font-bold text-espresso-muted">
                          🂠 {p.handCount} cards in hand
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-black">
                      <span className="rounded-xl bg-sage-500 px-2.5 py-1 font-mono text-white shadow-sm">
                        Bank ${p.bankTotal}M
                      </span>
                      <span
                        className={`rounded-xl px-2.5 py-1 ${
                          p.completeSetCount >= publicState.setsToWin - 1
                            ? "bg-terracotta-500 text-white"
                            : "bg-amberwarm-100 text-amberwarm-600"
                        }`}
                      >
                        {p.completeSetCount}/{publicState.setsToWin} Sets
                      </span>
                    </div>
                  </div>

                  {p.sets.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-oat-300 bg-white/70 py-6 text-xs font-bold text-espresso-muted">
                      No property sets built yet
                    </div>
                  ) : (
                    <div className="flex flex-wrap content-start gap-2">
                      {p.sets.map((s) => renderSetCard(s, false))}
                    </div>
                  )}
                </div>
              ))}
            </section>

            {/* TV Deal Ledger Sidebar */}
            <aside className="flex w-full shrink-0 flex-col rounded-3xl border-2 border-oat-300 bg-oat-50 p-3.5 shadow-sm lg:w-72">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-display text-xs font-black uppercase tracking-wider text-espresso">
                  Live Deal Ledger
                </span>
                <span className="rounded-full bg-amberwarm-100 px-2 py-0.5 text-[10px] font-black text-amberwarm-600">
                  Goal {publicState.setsToWin} Sets
                </span>
              </div>
              <div className="deeds-ledger flex-1 space-y-1.5 overflow-y-auto pr-1 text-xs leading-snug">
                {[...publicState.log].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-xl px-2.5 py-1.5 font-semibold ${
                      entry.tone === "gold"
                        ? "bg-amberwarm-100 text-amberwarm-600"
                        : entry.tone === "counter"
                          ? "bg-terracotta-100 text-terracotta-700"
                          : entry.tone === "money"
                            ? "bg-sage-100 text-sage-700"
                            : entry.tone === "action"
                              ? "bg-oat-200 text-espresso"
                              : "bg-oat-100 text-espresso-soft"
                    }`}
                  >
                    {entry.text}
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </main>
      ) : (
      <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-oat-100 via-oat-100 to-oat-200/80 p-2 sm:p-2.5 short:gap-1.5 short:p-1.5">
        {/* TOP: RIVAL ESTATES STRIP */}
        <section
          data-tour="gd-rivals"
          className="shrink-0 rounded-2xl border border-oat-300 bg-oat-50/95 p-2 shadow-sm short:p-1.5"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 short:mb-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
              Rival Estates ({rivals.length})
            </span>
            <span className="text-[10px] font-bold text-espresso-muted">
              First to {publicState.setsToWin} complete sets wins
            </span>
          </div>
          <div
            className={`grid gap-2 short:gap-1.5 ${
              rivals.length <= 1
                ? "grid-cols-1"
                : rivals.length === 2
                  ? "grid-cols-1 sm:grid-cols-2 short:grid-cols-2"
                  : rivals.length === 3
                    ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 short:grid-cols-2"
                    : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 short:grid-cols-2"
            }`}
          >
            {rivals.map((r) => {
              const isBotControlled = botControlledUserIds.includes(r.userId);
              const isOfflineHuman =
                !r.userId.startsWith("bot_") &&
                onlineUserIds.length > 0 &&
                !onlineUserIds.includes(r.userId);
              return (
                <div
                  key={r.userId}
                  className={`rounded-2xl border-2 p-2 transition short:rounded-xl short:p-1.5 ${
                    r.isActive
                      ? "border-amberwarm-400 bg-amberwarm-100/50 shadow-sm"
                      : "border-oat-200 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-black ${
                          r.isActive
                            ? "bg-amberwarm-400 text-espresso"
                            : "bg-oat-200 text-espresso"
                        }`}
                      >
                        {shortInitials(r.displayName)}
                      </span>
                      <span className="truncate text-xs font-extrabold text-espresso">
                        {r.displayName}
                      </span>
                      {isBotControlled && (
                        <span className="rounded bg-amberwarm-100 px-1 text-[9px] font-bold text-amberwarm-600">
                          Bot
                        </span>
                      )}
                      {isOfflineHuman && !isBotControlled && (
                        <span className="rounded bg-terracotta-100 px-1 text-[9px] font-bold text-terracotta-700">
                          Away
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-extrabold">
                      <span className="rounded-md bg-oat-100 px-1.5 py-0.5 text-espresso-soft">
                        🂠 {r.handCount}
                      </span>
                      <span className="rounded-md bg-sage-100 px-1.5 py-0.5 text-sage-700">
                        Bank ${r.bankTotal}M
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 ${
                          r.completeSetCount >= publicState.setsToWin - 1
                            ? "bg-terracotta-500 text-white"
                            : "bg-amberwarm-100 text-amberwarm-600"
                        }`}
                      >
                        {r.completeSetCount}/{publicState.setsToWin} Sets
                      </span>
                    </div>
                  </div>

                  {/* Rival Property Set Chips */}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {r.sets.length === 0 ? (
                      <span className="text-[10px] font-semibold text-espresso-muted">
                        No properties laid yet
                      </span>
                    ) : (
                      r.sets.map((s) => {
                        const m = PROPERTY_COLOR_META[s.color];
                        return (
                          <div
                            key={s.color}
                            style={{ borderColor: m.hex, backgroundColor: m.lightHex }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-extrabold text-espresso ${
                              s.isComplete ? "ring-1 ring-amberwarm-400" : ""
                            }`}
                            title={`${m.label}: ${s.cards.map((c) => c.name).join(", ")} (Rent $${s.currentRent}M)`}
                          >
                            <span
                              style={{ backgroundColor: m.hex }}
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                            />
                            <span>
                              {m.shortLabel} {s.cards.length}/{s.requiredSize}
                            </span>
                            {s.isComplete && <Crown className="h-2.5 w-2.5 text-amberwarm-600" />}
                            {s.boutiqueCard && <Home className="h-2.5 w-2.5 text-amberwarm-600" />}
                            {s.villaCard && <Building2 className="h-2.5 w-2.5 text-espresso" />}
                            <span className="font-mono text-[9px] text-espresso-muted">
                              ${s.currentRent}M
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* MIDDLE: YOUR ESTATE SETS + YOUR BANK & LEDGER */}
        <section className="deeds-estate flex min-h-[180px] flex-1 flex-col gap-2 lg:min-h-0 lg:flex-row short:min-h-[160px] short:flex-row short:gap-1.5">
          {/* YOUR PROPERTY SETS */}
          <div
            data-tour="gd-sets"
            className="flex min-w-0 flex-1 flex-col rounded-2xl border-2 border-oat-300 bg-oat-50 p-2.5 shadow-sm short:p-1.5"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 short:mb-1">
              <div className="flex items-center gap-1.5">
                <Landmark className="h-4 w-4 text-amberwarm-600" />
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-espresso sm:text-sm short:text-[11px]">
                  {isSpectator
                    ? `${activePlayer?.displayName ?? "Active"}'s Property Sets`
                    : "Your Property Sets"}
                </h2>
              </div>
              {myPublic && !isSpectator && (
                <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold">
                  <span className="rounded-full bg-amberwarm-100 px-2 py-0.5 text-amberwarm-600">
                    {myPublic.completeSetCount}/{publicState.setsToWin} Complete Sets
                  </span>
                  {privateState?.canMoveWild &&
                    myPublic.sets.some((s) => s.cards.some(isWildCard)) && (
                      <span className="hidden rounded-full bg-sage-100 px-2 py-0.5 text-sage-700 sm:inline">
                        Tap Move on Wilds (Free!)
                      </span>
                    )}
                </div>
              )}
            </div>

            {(() => {
              const shownPlayer = isSpectator ? activePlayer : myPublic;
              const sets = shownPlayer?.sets ?? [];
              if (sets.length === 0) {
                return (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-oat-300 bg-oat-100/70 p-4 text-center text-xs font-semibold text-espresso-muted">
                    Tap a Property or Wild card in your hand to start building.
                  </div>
                );
              }
              return (
                <div className="flex flex-1 flex-wrap content-start gap-2 overflow-y-auto pr-0.5 short:gap-1.5">
                  {sets.map((s) => renderSetCard(s, !isSpectator))}
                </div>
              );
            })()}
          </div>

          {/* RIGHT SIDEBAR: YOUR BANK + CHRONICLE */}
          <aside className="flex w-full shrink-0 flex-col gap-2 lg:w-72 short:w-56 short:gap-1.5">
            {/* YOUR BANK */}
            <div
              data-tour="gd-bank"
              className="rounded-2xl border-2 border-sage-300/70 bg-gradient-to-br from-[#F7FBF8] to-oat-50 p-2.5 shadow-sm short:p-1.5"
            >
              <div className="mb-1.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-sage-700">
                  <Coins className="h-4 w-4" />
                  Your Bank
                </div>
                <span className="rounded-full bg-sage-500 px-2.5 py-0.5 font-mono text-xs font-black text-white">
                  ${myPublic?.bankTotal ?? 0}M
                </span>
              </div>
              {!myPublic || myPublic.bank.length === 0 ? (
                <div className="rounded-xl border border-dashed border-sage-300/60 bg-white/70 px-2.5 py-2 text-center text-[11px] font-semibold text-espresso-muted">
                  Empty Bank — bank Cash or spare Action cards to pay Rent safely!
                </div>
              ) : (
                <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto short:max-h-14">
                  {[...myPublic.bank]
                    .sort((a, b) => b.value - a.value)
                    .map((c) => (
                      <span
                        key={c.id}
                        title={c.name}
                        className="inline-flex items-center gap-1 rounded-lg border border-sage-300 bg-white px-2 py-0.5 text-[10.5px] font-extrabold text-sage-700 shadow-sm"
                      >
                        <span className="font-mono">${c.value}M</span>
                        {c.kind !== "CASH" && (
                          <span className="max-w-[70px] truncate text-[9px] font-semibold text-espresso-muted">
                            {c.name}
                          </span>
                        )}
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* TABLE CHRONICLE */}
            <div className="flex min-h-[96px] flex-1 flex-col rounded-2xl border border-oat-300 bg-oat-50 p-2.5 shadow-sm short:min-h-[64px] short:p-1.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-espresso">
                  Deal Ledger
                </span>
                {spectatorCount > 0 && (
                  <span className="text-[10px] font-bold text-espresso-muted">
                    {spectatorCount} watching
                  </span>
                )}
              </div>
              <div className="deeds-ledger flex-1 space-y-1 overflow-y-auto pr-1 text-[10.5px] leading-snug">
                {[...publicState.log].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg px-2 py-1 font-semibold ${
                      entry.tone === "gold"
                        ? "bg-amberwarm-100 text-amberwarm-600"
                        : entry.tone === "counter"
                          ? "bg-terracotta-100 text-terracotta-700"
                          : entry.tone === "money"
                            ? "bg-sage-100 text-sage-700"
                            : entry.tone === "action"
                              ? "bg-oat-200 text-espresso"
                              : "bg-oat-100 text-espresso-soft"
                    }`}
                  >
                    {entry.text}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </section>

        {/* CONTEXTUAL ACTION DOCK */}
        <section
          data-tour="gd-actions"
          className="shrink-0 rounded-2xl border-2 border-oat-300 bg-oat-50 px-3 py-2 shadow-sm short:px-2.5 short:py-1.5"
        >
          {renderActionDockContent()}
        </section>

        {/* BOTTOM: FANNED PLAYABLE HAND */}
        {!isSpectator && privateState && (
          <section
            data-tour="gd-hand"
            className="shrink-0 rounded-2xl border-2 border-amberwarm-400/50 bg-gradient-to-t from-oat-200/80 via-oat-50 to-oat-50 px-2.5 py-2 shadow-cozy short:px-2 short:py-1"
          >
            <div className="mb-1.5 flex items-center justify-between short:mb-1">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-espresso">
                Your hand · {privateState.hand.length} cards (limit 7)
                {privateState.hand.length === 0 && (
                  <span className="ml-2 rounded-full bg-amberwarm-400 px-2 py-0.5 text-[9.5px] font-black text-espresso">
                    Empty Hand → Draw 5 Next Turn!
                  </span>
                )}
              </span>
              {privateState.myNoDealCardIds.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-100 px-2 py-0.5 text-[10px] font-extrabold text-terracotta-700">
                  <Shield className="h-3 w-3" /> {privateState.myNoDealCardIds.length}× No Deal! Ready
                </span>
              )}
            </div>

            {privateState.hand.length === 0 ? (
              <div className="rounded-xl border border-dashed border-oat-300 bg-white/70 py-3 text-center text-xs font-bold text-espresso-muted">
                Hand empty — you will automatically draw 5 fresh cards at the start of your next turn!
              </div>
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1 pt-1.5 short:gap-1.5 short:pt-1">
                {privateState.hand.map((card) => {
                  const isSelected = selectedHandCardId === card.id;
                  const isMarkedDiscard = discardIds.includes(card.id);
                  const interactive =
                    Boolean(privateState.canPlayCards) ||
                    (publicState.phase === "DISCARD_EXCESS" && privateState.mustDiscardCount > 0);
                  const rentMeta =
                    card.kind === "PROPERTY" && card.color
                      ? PROPERTY_COLOR_META[card.color]
                      : null;

                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={!interactive}
                      onClick={() => handleSelectHandCard(card)}
                      className={`deed-card group relative flex h-32 w-24 shrink-0 flex-col overflow-hidden rounded-2xl border-2 bg-white text-left shadow-sm transition-all sm:h-36 sm:w-28 short:h-24 short:w-20 short:rounded-xl ${
                        isMarkedDiscard
                          ? "-translate-y-1.5 border-terracotta-500 ring-2 ring-terracotta-500/60"
                          : isSelected
                            ? "-translate-y-2 border-amberwarm-400 shadow-cozy ring-2 ring-amberwarm-400"
                            : interactive
                              ? "border-oat-300 hover:-translate-y-1 hover:border-amberwarm-400"
                              : "border-oat-200 opacity-85"
                      }`}
                    >
                      {/* Top Color/Action Header */}
                      <div
                        style={cardHeaderStyle(card)}
                        className="flex w-full items-center justify-between px-1.5 py-1 text-[9.5px] font-black uppercase tracking-tight short:px-1.5 short:py-0.5 short:text-[8.5px]"
                      >
                        <span className="truncate" title={cardKindTag(card)}>{cardKindTag(card)}</span>
                        <span className="ml-1 shrink-0 rounded bg-black/25 px-1 font-mono text-[9.5px]">
                          ${card.value}M
                        </span>
                      </div>

                      <DeedPrint kind={card.kind} />
                      {/* Card Body */}
                      <div className="flex flex-1 flex-col justify-between px-2 py-1 short:p-1">
                        <div className="line-clamp-2 font-display text-[11px] font-bold leading-tight text-espresso short:text-[9.5px]">
                          {card.name}
                        </div>

                        {rentMeta ? (
                          <div className="text-[9px] font-bold leading-tight text-espresso-muted short:hidden">
                            Set {rentMeta.setSize} · ${rentMeta.rentLadder.join("/")}M
                          </div>
                        ) : (
                          <div className="line-clamp-2 text-[9px] font-semibold leading-tight text-espresso-muted short:hidden">
                            {card.description}
                          </div>
                        )}

                        <div className="flex items-center justify-between text-[8.5px] font-extrabold text-espresso-soft">
                          <span>
                            {card.kind === "CASH"
                              ? "Bank Only"
                              : isBankableCard(card)
                                ? "Play / Bank"
                                : "Estate Only"}
                          </span>
                          {isMarkedDiscard && (
                            <span className="rounded bg-terracotta-500 px-1 text-white">DROP</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
      )}

      {/* ================= DEDICATED REACTION & COUNTER STACK MODAL ================= */}
      {publicState.phase === "AWAITING_REACTION" &&
        privateState?.isMyReaction &&
        pa &&
        !isSpectator && (
          <Dialog
            label="Reaction Window"
            className="match-dialog"
            onClose={() => {
              /* Reaction requires an explicit Accept or Counter */
            }}
          >
            <div className="w-[min(92vw,460px)] rounded-3xl border-2 border-amberwarm-400 bg-oat-50 p-5 text-espresso shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-100 px-2.5 py-0.5 text-[10.5px] font-black uppercase tracking-wider text-terracotta-700">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Reaction Window · {remainingSec}s
                </span>
                {pa.counterChain.length > 0 && (
                  <span className="rounded-full bg-espresso px-2.5 py-0.5 text-[10px] font-extrabold text-amberwarm-400">
                    Counter Chain ×{pa.counterChain.length}
                  </span>
                )}
              </div>

              <h3 className="mt-3 font-display text-lg font-bold leading-snug text-espresso">
                {renderReactionHeadline()}
              </h3>

              {/* Counter Chain Stack Display */}
              {pa.counterChain.length > 0 && (
                <div className="mt-3 space-y-1 rounded-2xl border border-oat-300 bg-oat-100 p-2.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-espresso-muted">
                    No Deal! Counter Stack
                  </div>
                  {pa.counterChain.map((entry, idx) => (
                    <div
                      key={`${entry.cardId}-${idx}`}
                      className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-espresso"
                    >
                      <span>
                        #{idx + 1} {entry.playerName} played <strong>No Deal!</strong>
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-black ${
                          idx % 2 === 0
                            ? "bg-sage-100 text-sage-700"
                            : "bg-terracotta-100 text-terracotta-700"
                        }`}
                      >
                        {idx % 2 === 0 ? "BLOCKS" : "OVERRIDES"}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="mt-3 text-xs font-semibold leading-relaxed text-espresso-soft">
                {pa.counterChain.length % 2 === 1
                  ? `Your ${pa.sourceCardName} is currently BLOCKED by ${getPlayerName(pa.currentTargetId)}'s No Deal! Play your own No Deal! to force it through, or Accept the block.`
                  : pa.amountOwed > 0
                    ? `Accepting opens the Payment Picker for $${pa.amountOwed}M — or slam down a 'No Deal!' card to cancel it completely!`
                    : `Accepting lets the action resolve immediately — or slam down a 'No Deal!' card to cancel it!`}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                {privateState.myNoDealCardIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      sendAction({
                        type: "RESPOND_REACTION",
                        decision: "counter",
                        cardId: privateState.myNoDealCardIds[0],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-2xl bg-terracotta-500 px-4 py-2.5 font-display text-xs font-extrabold text-white shadow-sm transition hover:bg-terracotta-700"
                  >
                    <Shield className="h-4 w-4" />
                    Play No Deal! ({privateState.myNoDealCardIds.length} in hand)
                  </button>
                ) : (
                  <span className="mr-auto text-[11px] font-bold text-espresso-muted">
                    No &ldquo;No Deal!&rdquo; card in hand
                  </span>
                )}

                <button
                  type="button"
                  onClick={() =>
                    sendAction({ type: "RESPOND_REACTION", decision: "accept" })
                  }
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-espresso px-4 py-2.5 font-display text-xs font-extrabold text-amberwarm-400 shadow-sm hover:bg-espresso-soft"
                >
                  <Check className="h-4 w-4" />
                  {pa.counterChain.length % 2 === 1
                    ? "Accept Block"
                    : pa.amountOwed > 0
                      ? `Accept & Pay $${pa.amountOwed}M`
                      : "Accept"}
                </button>
              </div>
            </div>
          </Dialog>
        )}

      {/* ================= DEDICATED PAYMENT PICKER MODAL ================= */}
      {publicState.phase === "AWAITING_PAYMENT" &&
        privateState?.isMyPayment &&
        pa &&
        myPublic &&
        !isSpectator && (
          <Dialog
            label="Payment Picker"
            className="match-dialog"
            onClose={() => {
              /* Payment must be confirmed */
            }}
          >
            <div className="flex max-h-[90dvh] w-[min(94vw,560px)] flex-col overflow-hidden rounded-3xl border-2 border-amberwarm-400 bg-oat-50 text-espresso shadow-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-oat-200 bg-espresso px-4 py-3 text-oat-50">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-400">
                    Payment Settlement · {remainingSec}s
                  </div>
                  <h3 className="font-display text-base font-bold">
                    Pay {getPlayerName(pa.sourcePlayerId)} ${pa.amountOwed}M ({pa.sourceCardName})
                  </h3>
                </div>
                <div className="rounded-xl bg-white/10 px-3 py-1 text-right">
                  <div className="text-[9.5px] font-bold uppercase text-oat-200">Selected</div>
                  <div
                    className={`font-mono text-sm font-black ${
                      paymentComputation.valid ? "text-amberwarm-400" : "text-oat-100"
                    }`}
                  >
                    ${paymentComputation.selectedTotal}M / ${pa.amountOwed}M
                  </div>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {/* 1-Click Auto-Select Minimum Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage-300 bg-sage-100/75 px-3 py-2">
                  <div className="text-[11px] font-semibold text-sage-700">
                    <strong>No change is given!</strong> Use Auto-Select to pay the optimal minimum from Bank first.
                  </div>
                  {privateState.suggestedPayment && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playBrushClick();
                        setPayBankIds(privateState.suggestedPayment!.bankCardIds);
                        setPayTableIds(privateState.suggestedPayment!.tableCardIds);
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Auto-Select Minimum (${privateState.suggestedPayment.totalValue}M)
                    </button>
                  )}
                </div>

                {/* Bank Cards Section */}
                <div>
                  <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                    Your Bank (${myPublic.bankTotal}M)
                  </div>
                  {myPublic.bank.length === 0 ? (
                    <p className="text-xs font-semibold text-espresso-muted">No cards in Bank.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {myPublic.bank.map((c) => {
                        const checked = payBankIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playBrushClick();
                              setPayBankIds((prev) =>
                                prev.includes(c.id)
                                  ? prev.filter((id) => id !== c.id)
                                  : [...prev, c.id]
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                              checked
                                ? "border-sage-500 bg-sage-500 text-white shadow-sm"
                                : "border-oat-300 bg-white text-espresso hover:border-sage-500"
                            }`}
                          >
                            <span className="font-mono">${c.value}M</span>
                            <span className="text-[10.5px] font-semibold opacity-90">{c.name}</span>
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Table Properties & Buildings Section */}
                <div>
                  <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                    Your Table Properties &amp; Buildings (Paid properties transfer to rival&apos;s Estate!)
                  </div>
                  {myPublic.sets.length === 0 ? (
                    <p className="text-xs font-semibold text-espresso-muted">
                      No properties on table.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {myPublic.sets.map((s) => {
                        const m = PROPERTY_COLOR_META[s.color];
                        const allCards: Array<{ card: GildedCard; label: string }> = [
                          ...s.cards.map((c) => ({ card: c, label: c.name })),
                          ...(s.boutiqueCard
                            ? [{ card: s.boutiqueCard, label: "Boutique (Goes to Bank)" }]
                            : []),
                          ...(s.villaCard
                            ? [{ card: s.villaCard, label: "Grand Villa (Goes to Bank)" }]
                            : []),
                        ];
                        return (
                          <div
                            key={s.color}
                            style={{ borderColor: m.hex }}
                            className="rounded-xl border bg-white p-2"
                          >
                            <div className="mb-1 flex items-center justify-between text-[10.5px] font-extrabold">
                              <span style={{ color: m.hex }}>{m.label}</span>
                              {s.isComplete && (
                                <span className="rounded bg-amberwarm-100 px-1.5 py-0.5 text-[9.5px] text-amberwarm-600">
                                  COMPLETE SET
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {allCards.map(({ card: c, label }) => {
                                const unpayable = c.value <= 0;
                                const checked = payTableIds.includes(c.id);
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    disabled={unpayable}
                                    onClick={() => {
                                      soundEngine.playBrushClick();
                                      setPayTableIds((prev) =>
                                        prev.includes(c.id)
                                          ? prev.filter((id) => id !== c.id)
                                          : [...prev, c.id]
                                      );
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-lg border-2 px-2.5 py-1 text-[11px] font-bold transition ${
                                      unpayable
                                        ? "cursor-not-allowed border-oat-200 bg-oat-100 text-espresso-muted line-through"
                                        : checked
                                          ? "border-terracotta-500 bg-terracotta-500 text-white"
                                          : "border-oat-300 bg-oat-50 text-espresso hover:border-terracotta-500"
                                    }`}
                                  >
                                    <span className="font-mono">${c.value}M</span>
                                    <span>{label}</span>
                                    {unpayable && (
                                      <span className="text-[9px] no-underline">(Cannot pay)</span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Validation Message */}
                {paymentComputation.warning && (
                  <div
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold ${
                      paymentComputation.valid
                        ? "bg-amberwarm-100 text-amberwarm-600"
                        : "bg-terracotta-100 text-terracotta-700"
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{paymentComputation.warning}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-oat-200 bg-white px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setPayBankIds([]);
                    setPayTableIds([]);
                  }}
                  className="rounded-xl bg-oat-200 px-3 py-2 text-xs font-bold text-espresso hover:bg-oat-300"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={!paymentComputation.valid}
                  onClick={() =>
                    sendAction({
                      type: "PAY_DEBT",
                      bankCardIds: payBankIds,
                      tableCardIds: payTableIds,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-espresso px-5 py-2 font-display text-xs font-extrabold text-amberwarm-400 shadow-sm hover:bg-espresso-soft disabled:bg-oat-300 disabled:text-espresso-muted"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Confirm Payment (${paymentComputation.selectedTotal}M)
                </button>
              </div>
            </div>
          </Dialog>
        )}

      {/* ================= TABLE CHAT DRAWER ================= */}
      {!tvMode && chatOpen && (
        <div className="fixed bottom-3 right-3 z-50 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border-2 border-espresso/30 bg-oat-50 shadow-cozy">
          <div className="flex items-center justify-between border-b border-oat-200 bg-espresso px-3.5 py-2 text-oat-50">
            <span className="font-display text-xs font-bold text-amberwarm-400">
              Deal Steal Table Chat
            </span>
            <button aria-label="Close chat"
              type="button"
              onClick={() => setChatOpen(false)}
              className="rounded-lg p-1 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs">
            {chatMessages.length === 0 ? (
              <p className="text-center text-espresso-muted">
                Negotiate deals or tap a quick line below!
              </p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="rounded-xl bg-oat-100 px-2.5 py-1.5">
                  <span className="font-extrabold text-espresso">{m.senderName}: </span>
                  <span className="text-espresso-soft">{m.message}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-oat-200 bg-oat-100/80 px-2 py-1.5">
            {GILDED_QUICK_LINES.slice(0, 5).map((line, idx) => (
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
              aria-label="Chat message"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Say something..."
              maxLength={220}
              className="min-w-0 flex-1 rounded-xl bg-oat-100 px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit" aria-label="Send chat message"
              className="rounded-xl bg-espresso p-1.5 text-amberwarm-400 hover:bg-espresso-soft"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* ================= VICTORY MODAL ================= */}
      {isFinished && showVictoryModal && results && (
        <MatchResults
          slug={"gilded-deeds" as SupportedGameSlug}
          title={`${results.winningTeam} wins Deal Steal!`}
          summary={results.headline}
          inspectLabel="Inspect Estates"
          onInspect={() => setShowVictoryModal(false)}
          rows={publicState.players
            .slice()
            .sort((a, b) => b.completeSetCount - a.completeSetCount || b.bankTotal - a.bankTotal)
            .map((p) => ({
              id: p.userId,
              name: p.displayName,
              winner: p.userId === publicState.winnerId,
              score: `${p.completeSetCount}/${publicState.setsToWin} Sets`,
              detail: `Bank $${p.bankTotal}M · ${p.totalPropertyCount} deeds`,
            }))}
          myUserId={myUserId}
          isSpectator={isSpectator}
          votes={rematchStatus.votes}
          needed={rematchStatus.needed}
          onRematch={() => roomRef.current?.send("game.rematch")}
          onExit={() => onExitGame({ finished: true })}
        />
      )}

      {/* ================= INTERACTIVE QUICK TOUR ================= */}
      {!tvMode && hasDedicatedQuickTour && (
        <GameQuickTour
          gameSlug={"gilded-deeds" as SupportedGameSlug}
          open={showQuickTour}
          onClose={() => setShowQuickTour(false)}
          onOpenFullRules={onOpenTutorial}
        />
      )}

      {/* ================= GUIDED TUTORIAL COACH ================= */}
      {tutorialMode && !isSpectator && publicState && privateState && (
        <GuidedTutorialCoach
          model={buildGildedDeedsGuide({
            phase: publicState.phase,
            isMyTurn,
            playsRemaining: publicState.playsRemaining,
            handCount: privateState.hand.length,
            bankTotal: myPublic?.bankTotal ?? 0,
            myPropertyCount: myPublic?.totalPropertyCount ?? 0,
            myCompleteSetCount: myPublic?.completeSetCount ?? 0,
            setsToWin: publicState.setsToWin,
            hasSelectedCard: Boolean(selectedCard),
            selectedCardKind: selectedCard?.kind ?? null,
            isMyReaction: privateState.isMyReaction,
            hasNoDeal: privateState.myNoDealCardIds.length > 0,
            isMyPayment: privateState.isMyPayment,
            paymentAmountOwed: privateState.paymentAmountOwed,
            mustDiscardCount: privateState.mustDiscardCount,
            roundNumber: publicState.roundNumber,
            turnNumber: publicState.turnNumber,
          })}
          onOpenRules={onOpenTutorial}
          onExitTutorial={() => onExitGame({ finished: isFinished })}
        />
      )}
    </div>
  );
}
