"use client";

import { SuitPrint } from "./CardArt";

import { GameStamp } from "./GameStamp";

import { VoiceChatDock } from "./VoiceChatDock";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  BookOpen,
  Check,
  Clock,
  Layers,
  Megaphone,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  CHROMA_COLORS,
  CHROMA_COLOR_META,
  CHROMA_QUICK_LINES,
  formatCardLabel,
  type ChromaAction,
  type ChromaCard,
  type ChromaColor,
  type ChromaEvent,
  type ChromaPrivateState,
  type ChromaPublicPlayer,
  type ChromaPublicState,
} from "@tablefolk/game-chroma-flip";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import { buildChromaFlipGuide } from "@/lib/guides/chroma-flip";
import { soundEngine } from "@/lib/sound";
import { Dialog } from "./Dialog";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import {
  TvControllerShell,
  TvWatchBanner,
  type ControllerStatusTone,
} from "./TvControllerShell";

export interface ChromaFlipOverlayProps {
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

const COLOR_STYLES: Record<
  ChromaColor,
  {
    bg: string;
    border: string;
    ring: string;
    pillBg: string;
    pillText: string;
    glow: string;
  }
> = {
  crimson: {
    bg: "from-[#c6453d] to-[#922835]",
    border: "border-[#F8B4AE]",
    ring: "ring-[#EF6A61]",
    pillBg: "bg-[#D9443C]",
    pillText: "text-white",
    glow: "rgba(217, 68, 60, 0.55)",
  },
  cobalt: {
    bg: "from-[#2e65ad] to-[#174b8b]",
    border: "border-[#BFDBFE]",
    ring: "ring-[#60A5FA]",
    pillBg: "bg-[#2563EB]",
    pillText: "text-white",
    glow: "rgba(37, 99, 235, 0.55)",
  },
  emerald: {
    bg: "from-[#217959] to-[#104f41]",
    border: "border-[#A7F3D0]",
    ring: "ring-[#34D399]",
    pillBg: "bg-[#1E8E5A]",
    pillText: "text-white",
    glow: "rgba(30, 142, 90, 0.55)",
  },
  amber: {
    bg: "from-[#bb710a] to-[#92500a]",
    border: "border-[#FDE68A]",
    ring: "ring-[#FBBF24]",
    pillBg: "bg-[#D98A12]",
    pillText: "text-white",
    glow: "rgba(217, 138, 18, 0.55)",
  },
};

function shortInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function ChromaBrandEmblem({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <rect x="4" y="4" width="24" height="24" rx="6" fill="#2A1F1B" stroke="#EBB354" strokeWidth="1.8" />
      <path d="M16 6.5L23.5 16L16 25.5L8.5 16L16 6.5Z" fill="#FDFBF7" opacity="0.16" />
      <path d="M16 7.5L21 16H16V7.5Z" fill="#D9443C" />
      <path d="M16 7.5L11 16H16V7.5Z" fill="#2563EB" />
      <path d="M16 24.5L11 16H16V24.5Z" fill="#1E8E5A" />
      <path d="M16 24.5L21 16H16V24.5Z" fill="#EBB354" />
      <circle cx="16" cy="16" r="2.6" fill="#FDFBF7" />
    </svg>
  );
}

function cardCornerLabel(card: ChromaCard): string {
  if (card.value === "skip") return "⊘";
  if (card.value === "reverse") return "⇄";
  if (card.value === "draw2") return "+2";
  if (card.value === "wild") return "W";
  if (card.value === "wild4") return "+4";
  return card.value;
}

function ChromaCardFace({
  card,
  size = "md",
  activeWildColor,
  playable = false,
  dimmed = false,
  selected = false,
  badge,
  onClick,
  disabled = false,
}: {
  card: ChromaCard;
  size?: "sm" | "md" | "lg";
  activeWildColor?: ChromaColor;
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  badge?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const isWild = card.color === "wild";
  const colorMeta = card.color === "wild" ? null : CHROMA_COLOR_META[card.color];
  const style = card.color === "wild" ? null : COLOR_STYLES[card.color];
  const cornerText = cardCornerLabel(card);
  const shapeSymbol = isWild ? "✦" : colorMeta!.symbol;
  const needsUnderline = card.value === "6" || card.value === "9";

  const dims =
    size === "lg"
      ? "h-32 w-24 sm:h-36 sm:w-28 short:h-24 short:w-[70px] rounded-2xl short:rounded-xl"
      : size === "sm"
        ? "h-20 w-14 rounded-xl"
        : "h-28 w-[76px] sm:h-32 sm:w-[88px] short:h-[88px] short:w-[62px] rounded-2xl short:rounded-xl";

  const centerTextSize =
    size === "lg"
      ? "text-4xl sm:text-5xl short:text-2xl"
      : size === "sm"
        ? "text-xl"
        : "text-3xl sm:text-4xl short:text-xl";

  const cornerSize =
    size === "lg"
      ? "text-xs sm:text-sm short:text-[10px]"
      : size === "sm"
        ? "text-[9px]"
        : "text-[11px] sm:text-xs short:text-[9px]";

  const baseBg = isWild
    ? "bg-gradient-to-br from-[#342733] via-[#261D29] to-[#18121B]"
    : `bg-gradient-to-br ${style!.bg}`;

  const interactiveClasses = onClick
    ? playable
      ? "cursor-pointer -translate-y-1.5 hover:-translate-y-4 focus-visible:-translate-y-4 ring-2 ring-[#FDE68A] shadow-[0_6px_12px_rgba(0,0,0,0.24)]"
      : "cursor-not-allowed"
    : "";

  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick, disabled } : {})}
      aria-label={`${formatCardLabel(card)}${isWild ? "" : ` (${colorMeta!.shapeLabel})`}`}
      className={`group relative flex shrink-0 select-none flex-col items-center justify-center overflow-hidden border-[3px] border-oat-50/95 text-white transition-all duration-150 ${dims} ${baseBg} ${interactiveClasses} ${
        selected ? "-translate-y-4 ring-4 ring-[#FDE68A]" : ""
      } ${dimmed ? "opacity-55 saturate-[0.72]" : "opacity-100"} shadow-[0_6px_14px_rgba(18,12,9,0.35)]`}
    >
      {/* Subtle inner stitched card frame */}
      <div className="pointer-events-none absolute inset-[3px] rounded-[11px] border border-white/25 short:rounded-[8px]" />

      <SuitPrint suit={card.color} />

      {/* Top-Left Corner Value + Colorblind Shape */}
      <div
        className={`pointer-events-none absolute left-1.5 top-1 flex flex-col items-center font-display font-black leading-none drop-shadow ${cornerSize}`}
      >
        <span>{cornerText}</span>
        <span className="mt-0.5 text-[10px] leading-none opacity-95 short:text-[8px]">
          {shapeSymbol}
        </span>
      </div>

      {/* Bottom-Right Mirrored Corner */}
      <div
        className={`pointer-events-none absolute bottom-1 right-1.5 flex rotate-180 flex-col items-center font-display font-black leading-none drop-shadow ${cornerSize}`}
      >
        <span>{cornerText}</span>
        <span className="mt-0.5 text-[10px] leading-none opacity-95 short:text-[8px]">
          {shapeSymbol}
        </span>
      </div>

      {/* Center Emblem Art */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        {card.value === "wild" ? (
          <div className="flex flex-col items-center">
            <div className="grid grid-cols-2 gap-0.5 rounded-xl bg-white/95 p-1 shadow-md short:p-0.5">
              <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#D9443C] text-[9px] text-white short:h-3 short:w-3 short:text-[7px]">
                ◆
              </span>
              <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#2563EB] text-[9px] text-white short:h-3 short:w-3 short:text-[7px]">
                ●
              </span>
              <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#1E8E5A] text-[9px] text-white short:h-3 short:w-3 short:text-[7px]">
                ▲
              </span>
              <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#D98A12] text-[9px] text-white short:h-3 short:w-3 short:text-[7px]">
                ★
              </span>
            </div>
            <span className="mt-1 font-display text-[10px] font-black uppercase tracking-wider text-oat-50 drop-shadow short:text-[8px]">
              WILD
            </span>
          </div>
        ) : card.value === "wild4" ? (
          <div className="flex flex-col items-center">
            <div className="flex -space-x-1.5">
              <span className="flex h-5 w-3.5 -rotate-12 items-center justify-center rounded-[3px] border border-white bg-[#D9443C] text-[7px] shadow short:h-4 short:w-2.5">
                ◆
              </span>
              <span className="flex h-5 w-3.5 -rotate-3 items-center justify-center rounded-[3px] border border-white bg-[#2563EB] text-[7px] shadow short:h-4 short:w-2.5">
                ●
              </span>
              <span className="flex h-5 w-3.5 rotate-3 items-center justify-center rounded-[3px] border border-white bg-[#1E8E5A] text-[7px] shadow short:h-4 short:w-2.5">
                ▲
              </span>
              <span className="flex h-5 w-3.5 rotate-12 items-center justify-center rounded-[3px] border border-white bg-[#D98A12] text-[7px] shadow short:h-4 short:w-2.5">
                ★
              </span>
            </div>
            <span className="mt-1 font-display text-lg font-black leading-none text-[#FDE68A] drop-shadow sm:text-xl short:text-sm">
              +4
            </span>
          </div>
        ) : card.value === "skip" ? (
          <div className="flex flex-col items-center">
            <Ban
              className={
                size === "lg"
                  ? "h-10 w-10 stroke-[2.6] drop-shadow short:h-6 short:w-6"
                  : "h-7 w-7 stroke-[2.6] drop-shadow short:h-5 short:w-5"
              }
            />
            <span className="mt-0.5 text-[9px] font-black uppercase tracking-wider opacity-95 short:text-[7.5px]">
              SKIP
            </span>
          </div>
        ) : card.value === "reverse" ? (
          <div className="flex flex-col items-center">
            <RefreshCw
              className={
                size === "lg"
                  ? "h-10 w-10 stroke-[2.6] drop-shadow short:h-6 short:w-6"
                  : "h-7 w-7 stroke-[2.6] drop-shadow short:h-5 short:w-5"
              }
            />
            <span className="mt-0.5 text-[9px] font-black uppercase tracking-wider opacity-95 short:text-[7.5px]">
              FLIP
            </span>
          </div>
        ) : card.value === "draw2" ? (
          <div className="flex flex-col items-center">
            <span className={`font-display font-black leading-none drop-shadow ${centerTextSize}`}>
              +2
            </span>
            <span className="mt-0.5 text-[8.5px] font-black uppercase tracking-wider opacity-90 short:text-[7px]">
              DRAW
            </span>
          </div>
        ) : (
          <span
            className={`font-display font-black leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.35)] ${centerTextSize} ${
              needsUnderline ? "underline decoration-white/80 decoration-2 underline-offset-2" : ""
            }`}
          >
            {card.value}
          </span>
        )}

        {/* Active Wild color indicator badge on center discard pile */}
        {isWild && activeWildColor && (
          <span
            className={`mt-1 inline-flex items-center gap-0.5 rounded-full border border-white/80 px-1.5 py-0.5 text-[9px] font-black shadow ${COLOR_STYLES[activeWildColor].pillBg}`}
          >
            {CHROMA_COLOR_META[activeWildColor].symbol} {CHROMA_COLOR_META[activeWildColor].name}
          </span>
        )}
      </div>

      {/* Optional top floating badge (e.g. "NEW" on drawn playable card) */}
      {badge && (
        <span className="pointer-events-none absolute inset-x-1 top-1 z-20 rounded-full bg-[#FDE68A] px-1 py-0.5 text-center text-[8px] font-black uppercase tracking-wider text-espresso shadow">
          {badge}
        </span>
      )}
    </Tag>
  );
}

function MiniCardFan({ count }: { count: number }) {
  const shown = Math.min(5, Math.max(0, count));
  return (
    <div className="flex items-center justify-center -space-x-2">
      {Array.from({ length: shown }).map((_, idx) => {
        const mid = (shown - 1) / 2;
        const rot = (idx - mid) * 7;
        return (
          <span
            key={idx}
            style={{ transform: `rotate(${rot}deg)` }}
            className="inline-block h-6 w-4 rounded-[4px] border border-oat-100/90 bg-gradient-to-br from-[#3B2B26] to-[#231916] shadow-sm short:h-5 short:w-3.5"
          />
        );
      })}
      {count > 5 && (
        <span className="ml-2.5 text-[10px] font-black text-oat-100">+{count - 5}</span>
      )}
    </div>
  );
}

export function ChromaFlipOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  controllerMode = false,
  tvMode = false,
  onToggleControllerMode,
  onExitGame,
  onOpenTutorial,
}: ChromaFlipOverlayProps) {
  const [disconnected, setDisconnected] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [publicState, setPublicState] = useState<ChromaPublicState | null>(null);
  const [privateState, setPrivateState] = useState<ChromaPrivateState | null>(null);
  const [results, setResults] = useState<GameResultSummary | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [turnEndsAt, setTurnEndsAt] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [connectError, setConnectError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [eventFlash, setEventFlash] = useState<{ text: string; tone: string } | null>(null);
  const [rematchStatus, setRematchStatus] = useState<{ votes: string[]; needed: number }>({
    votes: [],
    needed: 1,
  });
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [botControlledUserIds, setBotControlledUserIds] = useState<string[]>([]);
  const [spectatorCount, setSpectatorCount] = useState(0);

  // Local interactive UI states
  const [pendingWildCard, setPendingWildCard] = useState<{
    kind: "hand" | "drawn";
    card: ChromaCard;
  } | null>(null);
  const [localChromaArmed, setLocalChromaArmed] = useState(false);
  const [hasPlayedACard, setHasPlayedACard] = useState(false);
  const [showVictoryModal, setShowVictoryModal] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(() => !soundEngine.isMuted());
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatOpenRef = useRef(false);
  const prevPhaseRef = useRef<string>("");
  const prevIsMyTurnRef = useRef<boolean>(false);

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

  const showNotice = (msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 3800);
  };

  const showFlash = (text: string, tone: string) => {
    setEventFlash({ text, tone });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setEventFlash(null), 3200);
  };

  // Connect to Colyseus ChromaFlipRoom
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
            publicState: ChromaPublicState;
            privateState: ChromaPrivateState | null;
            turnEndsAt: number;
            isSpectator: boolean;
            botControlledUserIds?: string[];
            results?: GameResultSummary | null;
            events?: ChromaEvent[];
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

            // Reset local modals/arm toggle when turn state moves on
            if (prevPhaseRef.current === "FINISHED" && payload.publicState.phase !== "FINISHED") {
              setRematchStatus({ votes: [], needed: 1 });
              setHasPlayedACard(false);
            }
            if (
              payload.publicState.phase === "FINISHED" ||
              payload.publicState.phase === "ROUND_END"
            ) {
              setPendingWildCard(null);
              setLocalChromaArmed(false);
              if (prevPhaseRef.current !== payload.publicState.phase) {
                setShowVictoryModal(true);
              }
            }
            if ((payload.privateState?.hand.length ?? 0) !== 2) {
              setLocalChromaArmed(false);
            }
            prevPhaseRef.current = payload.publicState.phase;

            // Tactile sound & visual flashes for events
            let playedSpecial = false;
            let playedEnd = false;
            let playedRoundStart = false;
            for (const ev of payload.events ?? []) {
              if (ev.type === "CARD_PLAYED") {
                if (ev.playerId === myUserId) setHasPlayedACard(true);
                const isSpecial =
                  ev.card.value === "skip" ||
                  ev.card.value === "reverse" ||
                  ev.card.value === "draw2" ||
                  ev.card.value === "wild" ||
                  ev.card.value === "wild4";
                if (isSpecial) {
                  soundEngine.playSpecialCard();
                  playedSpecial = true;
                } else {
                  soundEngine.playCardWhoosh();
                }
                if (ev.pendingDrawCount >= 4) {
                  showFlash(`STACK +${ev.pendingDrawCount}!`, "alert");
                }
              } else if (ev.type === "CARD_DRAWN") {
                soundEngine.playCardDraw();
              } else if (ev.type === "TURN_PASSED") {
                soundEngine.playCardDiscard();
              } else if (ev.type === "DIRECTION_REVERSED") {
                if (!playedSpecial) {
                  soundEngine.playSpecialCard();
                  playedSpecial = true;
                }
                showFlash(
                  ev.actedAsSkip
                    ? "2P REVERSE = SKIP!"
                    : ev.direction === 1
                      ? "DIRECTION ↻ CLOCKWISE!"
                      : "DIRECTION ↺ COUNTER-CLOCKWISE!",
                  "gold"
                );
              } else if (ev.type === "PLAYER_SKIPPED") {
                if (!playedSpecial) {
                  soundEngine.playSpecialCard();
                  playedSpecial = true;
                }
              } else if (ev.type === "PENALTY_DRAWN") {
                if (ev.playerId === myUserId) soundEngine.playWrongBuzz();
                else soundEngine.playCardDraw();
              } else if (ev.type === "CHROMA_ARMED") {
                if (ev.playerId === myUserId) soundEngine.playOrderClaim();
              } else if (ev.type === "CHROMA_CALLED") {
                soundEngine.playUnoCall();
                const name =
                  payload.publicState.players.find((p) => p.userId === ev.playerId)?.displayName ??
                  "Player";
                showFlash(`${name} shouted CHROMA!`, "gold");
              } else if (ev.type === "CHROMA_CAUGHT") {
                soundEngine.playHazard();
                const target =
                  payload.publicState.players.find((p) => p.userId === ev.targetId)?.displayName ??
                  "Rival";
                showFlash(`CAUGHT! ${target} drew +${ev.penaltyCards}!`, "alert");
              } else if (ev.type === "WILD4_CHALLENGED") {
                if (ev.guilty) soundEngine.playScoreChime();
                else soundEngine.playWrongBuzz();
                const drawer =
                  payload.publicState.players.find((p) => p.userId === ev.penaltyDrawerId)
                    ?.displayName ?? "Player";
                showFlash(
                  ev.guilty
                    ? `BLUFF CAUGHT! ${drawer} draws ${ev.cardsDrawn}!`
                    : `INNOCENT! ${drawer} draws ${ev.cardsDrawn}!`,
                  ev.guilty ? "emerald" : "alert"
                );
              } else if (ev.type === "HANDS_SWAPPED") {
                soundEngine.playSpecialCard();
                showFlash("7-SWAP! Hands traded!", "gold");
              } else if (ev.type === "HANDS_ROTATED") {
                soundEngine.playSpecialCard();
                showFlash("0-ROTATE! Every hand shifted!", "gold");
              } else if (ev.type === "DECK_RESHUFFLED") {
                soundEngine.playCardFlip();
              } else if (ev.type === "ROUND_STARTED") {
                playedRoundStart = true;
                soundEngine.playCountdownGo();
              } else if (ev.type === "ROUND_WON" || ev.type === "GAME_FINISHED") {
                if (!playedEnd) {
                  playedEnd = true;
                  if (payload.isSpectator || ev.winnerId === myUserId) {
                    soundEngine.playVictory();
                  } else {
                    soundEngine.playDefeat();
                  }
                }
              }
            }

            const isMyActiveTurn =
              !payload.isSpectator &&
              Boolean(payload.privateState?.isMyTurn) &&
              (payload.publicState.phase === "PLAY_OR_DRAW" ||
                payload.publicState.phase === "WILD4_CHALLENGE" ||
                payload.publicState.phase === "CHOOSE_SWAP_TARGET");
            if (isMyActiveTurn && !prevIsMyTurnRef.current && !playedEnd && !playedRoundStart) {
              soundEngine.playTurnChime();
            }
            prevIsMyTurnRef.current = isMyActiveTurn;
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
          setConnectError((err as Error).message || "Unable to connect to One Card.");
        }
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      void roomRef.current?.leave();
      roomRef.current = null;
    };
  }, [retryCount, gameRoomId, myUserId]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const sendAction = (action: ChromaAction) => {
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

  // Order rivals clockwise starting after me so the oval tabletop feels physically seated!
  const rivalsOrdered = useMemo<ChromaPublicPlayer[]>(() => {
    if (!publicState) return [];
    const players = publicState.players;
    const myIdx = players.findIndex((p) => p.userId === myUserId);
    if (myIdx < 0) return players;
    const ordered: ChromaPublicPlayer[] = [];
    for (let offset = 1; offset < players.length; offset++) {
      ordered.push(players[(myIdx + offset) % players.length]!);
    }
    return ordered;
  }, [publicState, myUserId]);

  // Sort my hand nicely by color then value so large hands are effortless to scan
  const sortedHand = useMemo<ChromaCard[]>(() => {
    if (!privateState) return [];
    const colorOrder: Record<string, number> = {
      crimson: 0,
      cobalt: 1,
      emerald: 2,
      amber: 3,
      wild: 4,
    };
    const valOrder: Record<string, number> = {
      "0": 0,
      "1": 1,
      "2": 2,
      "3": 3,
      "4": 4,
      "5": 5,
      "6": 6,
      "7": 7,
      "8": 8,
      "9": 9,
      skip: 10,
      reverse: 11,
      draw2: 12,
      wild: 13,
      wild4: 14,
    };
    return [...privateState.hand].sort((a, b) => {
      const cd = (colorOrder[a.color] ?? 9) - (colorOrder[b.color] ?? 9);
      if (cd !== 0) return cd;
      return (valOrder[a.value] ?? 99) - (valOrder[b.value] ?? 99);
    });
  }, [privateState]);

  // Only reposition when a new decision begins. Leave the user's scroll alone during clock ticks.
  const handTray = useRef<HTMLDivElement>(null);
  const suggestedCard = privateState?.isMyTurn
    ? privateState.drawnCard?.id ?? sortedHand.find(card => privateState.playableCardIds.includes(card.id))?.id
    : null;
  useEffect(() => {
    const tray = handTray.current;
    const card = tray?.querySelector<HTMLButtonElement>("button:enabled");
    if (!tray || !card || !suggestedCard || tray.contains(document.activeElement)) return;
    const offset = card.getBoundingClientRect().left - tray.getBoundingClientRect().left;
    if (offset < 0 || offset + card.offsetWidth > tray.clientWidth) {
      tray.scrollLeft += offset - (tray.clientWidth - card.offsetWidth) / 2;
    }
  }, [suggestedCard, publicState?.phase]);

  const remainingSec = Math.max(0, Math.ceil((turnEndsAt - nowMs) / 1000));

  if (connectError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1F1714]/85 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
          <ChromaBrandEmblem className="mx-auto h-12 w-12" />
          <h2 className="mt-3 font-display text-xl font-bold text-espresso">
            Table Connection Lost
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
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1F1714]/85 p-4 backdrop-blur-sm">
        <div className="flex items-center gap-3 rounded-3xl border-2 border-amberwarm-400/60 bg-[#2C211D] px-6 py-4 text-oat-50 shadow-cozy">
          <ChromaBrandEmblem className="h-7 w-7 animate-pulse" />
          <span className="font-display text-sm font-bold">
            Shuffling the 108-Card Chroma Deck...
          </span>
        </div>
      </div>
    );
  }

  const isFinished = publicState.phase === "FINISHED";
  const isRoundEnd = publicState.phase === "ROUND_END";
  const myPublic = publicState.players.find((p) => p.userId === myUserId);
  const currentActor = publicState.players.find((p) => p.userId === publicState.currentPlayerId);
  const activeColorMeta = CHROMA_COLOR_META[publicState.activeColor];
  const activeColorStyle = COLOR_STYLES[publicState.activeColor];
  const playableSet = new Set(privateState?.playableCardIds ?? []);
  const isArmed = Boolean(localChromaArmed || privateState?.chromaArmed);

  const catchablePlayer = privateState?.catchablePlayerId
    ? publicState.players.find((p) => p.userId === privateState.catchablePlayerId)
    : null;

  const handleCardTap = (card: ChromaCard) => {
    if (!privateState?.isMyTurn) return;
    if (publicState.phase === "DRAWN_CARD_DECISION") {
      if (privateState.drawnCard?.id === card.id) {
        if (card.color === "wild") {
          soundEngine.playCardFlip();
          setPendingWildCard({ kind: "drawn", card });
        } else {
          sendAction({
            type: "PLAY_DRAWN_CARD",
            callChroma: isArmed && privateState.hand.length === 2 ? true : undefined,
          });
          setLocalChromaArmed(false);
        }
      }
      return;
    }

    if (!playableSet.has(card.id)) return;

    if (card.color === "wild") {
      soundEngine.playCardFlip();
      setPendingWildCard({ kind: "hand", card });
      return;
    }

    sendAction({
      type: "PLAY_CARD",
      cardId: card.id,
      callChroma: isArmed && privateState.hand.length === 2 ? true : undefined,
    });
    setLocalChromaArmed(false);
  };

  const handleWildColorSelect = (color: ChromaColor) => {
    if (!pendingWildCard || !privateState) return;
    const callChroma = isArmed && privateState.hand.length === 2 ? true : undefined;
    if (pendingWildCard.kind === "drawn") {
      sendAction({
        type: "PLAY_DRAWN_CARD",
        chosenColor: color,
        callChroma,
      });
    } else {
      sendAction({
        type: "PLAY_CARD",
        cardId: pendingWildCard.card.id,
        chosenColor: color,
        callChroma,
      });
    }
    setPendingWildCard(null);
    setLocalChromaArmed(false);
  };

  const handlePlayDrawnButton = () => {
    if (!privateState?.drawnCard) return;
    if (privateState.drawnCard.color === "wild") {
      soundEngine.playCardFlip();
      setPendingWildCard({ kind: "drawn", card: privateState.drawnCard });
      return;
    }
    sendAction({
      type: "PLAY_DRAWN_CARD",
      callChroma: isArmed && privateState.hand.length === 2 ? true : undefined,
    });
    setLocalChromaArmed(false);
  };

  const handleStackWild4FromModal = () => {
    if (!privateState) return;
    const w4 = privateState.hand.find((c) => c.value === "wild4");
    if (!w4) return;
    soundEngine.playCardFlip();
    setPendingWildCard({ kind: "hand", card: w4 });
  };

  const lastRoundRecord = publicState.roundHistory[publicState.roundHistory.length - 1] ?? null;

  // ================= JACKBOX PHONE CONTROLLER MODE =================
  if (controllerMode && !isSpectator && !isFinished) {
    let statusText = `${currentActor?.displayName ?? "Player"}'s Turn — Watch the TV`;
    let statusTone: ControllerStatusTone = "waiting";

    if (privateState?.canCatchChroma && catchablePlayer) {
      statusText = `CATCH ${catchablePlayer.displayName}! Forgot ONE CARD (+2)`;
      statusTone = "urgent";
    } else if (privateState?.canCallChroma) {
      statusText = "1 CARD LEFT! TAP CALL ONE CARD NOW!";
      statusTone = "urgent";
    } else if (isRoundEnd) {
      statusText = `Round ${publicState.roundNumber} Complete — Check TV`;
      statusTone = "success";
    } else if (pendingWildCard) {
      statusText =
        pendingWildCard.card.value === "wild4"
          ? "Choose New Active Color for Wild +4"
          : "Choose New Active Color for Wild";
      statusTone = "active";
    } else if (publicState.phase === "WILD4_CHALLENGE" && privateState?.isMyTurn) {
      statusText = `Incoming Wild +4 (+${publicState.pendingDrawCount}) — Respond Now!`;
      statusTone = "urgent";
    } else if (publicState.phase === "CHOOSE_SWAP_TARGET" && privateState?.canChooseSwapTarget) {
      statusText = "7-Swap! Tap a Rival to Trade Hands";
      statusTone = "urgent";
    } else if (
      publicState.phase === "DRAWN_CARD_DECISION" &&
      privateState?.canPlayDrawnCard &&
      privateState.drawnCard
    ) {
      statusText = `Drew Playable ${formatCardLabel(privateState.drawnCard)} — Play or Pass!`;
      statusTone = "active";
    } else if (privateState?.isMyTurn && publicState.pendingDrawCount > 0) {
      statusText = `Facing +${publicState.pendingDrawCount} Stack — Deflect or Accept!`;
      statusTone = "urgent";
    } else if (privateState?.isMyTurn) {
      statusText =
        privateState.playableCardIds.length > 0
          ? `Your Turn · ${privateState.playableCardIds.length} Playable — Tap a Card`
          : "Your Turn · No Match — Tap Draw Card";
      statusTone = "active";
    }

    const controllerHeaderMeta = (
      <div className="flex items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-white/60 px-2 py-0.5 text-[10px] font-black shadow ${activeColorStyle.pillBg} ${activeColorStyle.pillText}`}
          title={`Active color: ${activeColorMeta.name}`}
        >
          <span>{activeColorMeta.symbol}</span>
          <span className="hidden xs:inline sm:inline">{activeColorMeta.name}</span>
        </span>
        {publicState.pendingDrawCount > 0 && (
          <span className="animate-pulse rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
            +{publicState.pendingDrawCount}
          </span>
        )}
        <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] font-black text-oat-100">
          {privateState?.hand.length ?? 0}
        </span>
      </div>
    );

    const controllerFooter = (
      <div className="flex flex-col gap-2">
        {/* Panic & Catch Row */}
        {(privateState?.canCallChroma ||
          (privateState?.canCatchChroma && catchablePlayer) ||
          privateState?.canArmChroma ||
          isArmed) && (
          <div className="flex gap-2">
            {privateState?.canCatchChroma && catchablePlayer && (
              <button
                type="button"
                onClick={() => sendAction({ type: "CATCH_CHROMA" })}
                className="animate-bounce flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-rose-200 bg-rose-600 px-3 py-3 font-display text-sm font-black uppercase text-white shadow-lg active:scale-[0.98]"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" />
                CATCH {catchablePlayer.displayName}! (+2)
              </button>
            )}

            {privateState?.canCallChroma && (
              <button
                type="button"
                onClick={() => sendAction({ type: "CALL_CHROMA" })}
                className="animate-pulse flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-oat-50 bg-gradient-to-r from-[#D9443C] via-[#D98A12] to-[#1E8E5A] px-3 py-3 font-display text-sm font-black uppercase tracking-wider text-white shadow-lg active:scale-[0.98]"
              >
                <Megaphone className="h-4 w-4 shrink-0" />
                CALL ONE CARD!
              </button>
            )}

            {!privateState?.canCallChroma && (privateState?.canArmChroma || isArmed) && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playBrushClick();
                  setLocalChromaArmed((v) => !v);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-2.5 font-display text-xs font-black uppercase tracking-wide transition active:scale-[0.98] ${
                  isArmed
                    ? "border-[#FDE68A] bg-amberwarm-400 text-espresso shadow-[0_0_14px_rgba(235,179,84,0.45)]"
                    : "border-amberwarm-400/60 bg-amberwarm-400/15 text-[#FDE68A]"
                }`}
              >
                {isArmed ? (
                  <>
                    <Check className="h-4 w-4 stroke-[3]" /> ONE CARD! Armed
                  </>
                ) : (
                  <>
                    <Megaphone className="h-4 w-4" /> Arm ONE CARD! (2 cards left)
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Primary Turn Action Row */}
        {isRoundEnd ? (
          <button
            type="button"
            onClick={() => setShowVictoryModal(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 px-4 py-3.5 font-display text-sm font-black uppercase text-white shadow-lg active:scale-[0.98]"
          >
            <Trophy className="h-4 w-4" /> Round Tally / Next Round
          </button>
        ) : privateState?.canPlayDrawnCard && privateState.drawnCard ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handlePlayDrawnButton}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-3.5 font-display text-sm font-black text-white shadow-lg active:scale-[0.98]"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              PLAY {formatCardLabel(privateState.drawnCard)}
            </button>
            <button
              type="button"
              onClick={() => sendAction({ type: "PASS_AFTER_DRAW" })}
              className="rounded-2xl border border-white/20 bg-white/10 px-4 py-3.5 font-display text-sm font-black uppercase text-oat-50 active:scale-[0.98]"
            >
              PASS TURN
            </button>
          </div>
        ) : privateState?.canAcceptPenalty && publicState.phase === "PLAY_OR_DRAW" ? (
          <button
            type="button"
            onClick={() => sendAction({ type: "ACCEPT_PENALTY" })}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-3.5 font-display text-sm font-black uppercase text-white shadow-lg active:scale-[0.98]"
          >
            <AlertTriangle className="h-4 w-4" />
            ACCEPT +{publicState.pendingDrawCount} CARDS
          </button>
        ) : privateState?.canDrawCard ? (
          <button
            type="button"
            onClick={() => sendAction({ type: "DRAW_CARD" })}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-amberwarm-400/70 bg-amberwarm-400 px-4 py-3.5 font-display text-base font-black uppercase tracking-wide text-espresso shadow-lg active:scale-[0.98]"
          >
            <Layers className="h-5 w-5" />
            DRAW CARD ({publicState.drawPileCount})
          </button>
        ) : (
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs font-bold text-oat-200">
            <span className="truncate">
              Top on TV: {activeColorMeta.symbol} {activeColorMeta.name} ·{" "}
              {formatCardLabel(publicState.topCard)}
            </span>
            <span className="shrink-0 font-mono text-[11px] text-amberwarm-300">
              {publicState.direction === 1 ? "↻ CW" : "↺ CCW"}
            </span>
          </div>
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
          gameTitle="One Card"
          accent="crimson"
          statusText={statusText}
          statusTone={statusTone}
          timerText={!isRoundEnd ? `${remainingSec}s` : undefined}
          headerMeta={controllerHeaderMeta}
          onToggleFullView={onToggleControllerMode}
          onOpenTutorial={onOpenTutorial}
          leaveNode={
            <LeaveMatchButton
              type="button"
              active={!isSpectator && !isFinished}
              practice={tutorialMode}
              onLeave={() => onExitGame({ finished: isFinished })}
              className="inline-flex h-7 items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2 text-[11px] font-bold text-oat-100 hover:bg-rose-600/80"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </LeaveMatchButton>
          }
          footer={controllerFooter}
        >
          {/* Floating Notice / Event Banner */}
          {(actionToast || eventFlash) && (
            <div className="mb-3 flex flex-col gap-1.5">
              {eventFlash && (
                <div
                  className={`rounded-2xl border-2 px-3.5 py-2 text-center font-display text-xs font-black shadow-md ${
                    eventFlash.tone === "alert"
                      ? "border-rose-300 bg-rose-600 text-white"
                      : eventFlash.tone === "emerald"
                        ? "border-emerald-300 bg-emerald-600 text-white"
                        : "border-amberwarm-200 bg-amberwarm-400 text-espresso"
                  }`}
                >
                  {eventFlash.text}
                </div>
              )}
              {actionToast && (
                <div className="rounded-2xl border border-amberwarm-400/60 bg-[#2C211D] px-3.5 py-2 text-center text-xs font-extrabold text-[#FDE68A]">
                  {actionToast}
                </div>
              )}
            </div>
          )}

          {/* PRIORITY 1: WILD COLOR PICKER */}
          {pendingWildCard && (
            <section className="mb-4 rounded-3xl border-2 border-amberwarm-400 bg-[#261B17] p-4 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-black text-white">
                    Pick Active Color
                  </h2>
                  <p className="text-xs font-semibold text-oat-300">
                    {pendingWildCard.card.value === "wild4"
                      ? "Choose the new color for your Wild +4"
                      : "Choose the new color for your Wild card"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingWildCard(null)}
                  className="rounded-xl bg-white/10 p-2 text-oat-100 hover:bg-white/20"
                  aria-label="Cancel wild color choice"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {CHROMA_COLORS.map((color) => {
                  const meta = CHROMA_COLOR_META[color];
                  const st = COLOR_STYLES[color];
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => handleWildColorSelect(color)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-white/90 bg-gradient-to-br ${st.bg} py-6 text-white shadow-lg transition active:scale-[0.97]`}
                    >
                      <span className="text-4xl leading-none drop-shadow">{meta.symbol}</span>
                      <span className="font-display text-base font-black tracking-wide">
                        {meta.name}
                      </span>
                      <span className="text-[11px] font-bold opacity-85">{meta.shapeLabel}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* PRIORITY 2: WILD +4 BLUFF CHALLENGE PROMPT */}
          {publicState.phase === "WILD4_CHALLENGE" &&
            privateState?.isMyTurn &&
            publicState.wild4Info &&
            !pendingWildCard && (
              <section className="mb-4 rounded-3xl border-2 border-rose-400 bg-[#2E1718] p-4 shadow-xl">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-600 font-display text-xl font-black text-white shadow">
                    +{publicState.pendingDrawCount}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-black leading-tight text-white">
                      {publicState.wild4Info.offenderName} Dropped Wild +4!
                    </h2>
                    <p className="text-xs font-semibold text-rose-100/90">
                      Color:{" "}
                      {CHROMA_COLOR_META[publicState.wild4Info.previousColor].symbol}{" "}
                      {CHROMA_COLOR_META[publicState.wild4Info.previousColor].name} →{" "}
                      {CHROMA_COLOR_META[publicState.wild4Info.chosenColor].symbol}{" "}
                      {CHROMA_COLOR_META[publicState.wild4Info.chosenColor].name}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2.5">
                  {privateState.canStackWild4 && (
                    <button
                      type="button"
                      onClick={handleStackWild4FromModal}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-amberwarm-300 bg-gradient-to-r from-[#36243E] to-[#562950] px-4 py-4 font-display text-base font-black text-[#FDE68A] shadow-lg active:scale-[0.98]"
                    >
                      <Layers className="h-5 w-5" />
                      STACK WILD +4! (→ +
                      {Math.min(
                        publicState.rules.maxStackPenalty,
                        publicState.pendingDrawCount + 4
                      )}
                      )
                    </button>
                  )}

                  {privateState.canChallengeWild4 && (
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "CHALLENGE_WILD4" })}
                      className="flex w-full flex-col items-center justify-center rounded-2xl bg-terracotta-500 px-4 py-3.5 text-white shadow-lg active:scale-[0.98]"
                    >
                      <span className="inline-flex items-center gap-2 font-display text-base font-black uppercase">
                        <Swords className="h-5 w-5" /> CHALLENGE BLUFF!
                      </span>
                      <span className="mt-0.5 text-[11px] font-bold text-white/90">
                        Guilty: They draw +4 · Innocent: You draw +6
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => sendAction({ type: "ACCEPT_PENALTY" })}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-4 py-3.5 font-display text-sm font-extrabold text-white active:scale-[0.98]"
                  >
                    Accept +{publicState.pendingDrawCount} Cards &amp; Skip
                  </button>
                </div>
              </section>
            )}

          {/* PRIORITY 3: 7-SWAP PLAYER PICKER */}
          {publicState.phase === "CHOOSE_SWAP_TARGET" && privateState?.canChooseSwapTarget && (
            <section className="mb-4 rounded-3xl border-2 border-amberwarm-400 bg-[#2C2016] p-4 shadow-xl">
              <div className="mb-3 flex items-center gap-2">
                <ArrowLeftRight className="h-5 w-5 text-amberwarm-400" />
                <div>
                  <h2 className="font-display text-lg font-black text-white">
                    7-Swap! Choose a Hand to Steal
                  </h2>
                  <p className="text-xs font-semibold text-oat-300">
                    Tap any rival below to trade hands immediately.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2.5">
                {rivalsOrdered.map((r) => (
                  <button
                    key={r.userId}
                    type="button"
                    onClick={() =>
                      sendAction({ type: "CHOOSE_SWAP_TARGET", targetPlayerId: r.userId })
                    }
                    className="flex w-full items-center justify-between rounded-2xl border-2 border-amberwarm-400/70 bg-amberwarm-400/15 px-4 py-3.5 text-left text-white shadow active:scale-[0.98]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amberwarm-400 font-display text-sm font-black text-espresso">
                        {shortInitials(r.displayName)}
                      </span>
                      <div>
                        <div className="font-display text-base font-black">{r.displayName}</div>
                        <div className="text-xs font-bold text-amberwarm-200">
                          {r.cardCount} {r.cardCount === 1 ? "card" : "cards"} in hand
                        </div>
                      </div>
                    </div>
                    <span className="rounded-xl bg-amberwarm-400 px-3 py-1.5 font-display text-xs font-black uppercase text-espresso">
                      Swap
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* ROUND END BANNER */}
          {isRoundEnd ? (
            <TvWatchBanner
              title={`Round ${publicState.roundNumber} Complete`}
              subtitle="Watch the TV leaderboard or open the round tally to deal the next hand."
              action={
                <button
                  type="button"
                  onClick={() => setShowVictoryModal(true)}
                  className="w-full rounded-2xl bg-sage-500 py-3 font-display text-sm font-black text-white shadow-lg"
                >
                  Open Round Tally
                </button>
              }
            />
          ) : (
            /* PRIVATE HAND GRID — GIANT TACTILE CARDS */
            <section className="flex flex-1 flex-col">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-oat-300">
                  Your Private Hand ({sortedHand.length})
                </span>
                {publicState.rules.mode === "classic150" && (
                  <span className="rounded-full bg-amberwarm-400/15 px-2.5 py-0.5 text-[11px] font-black text-amberwarm-300">
                    {myPublic?.score ?? 0}/{publicState.rules.targetScore} pts
                  </span>
                )}
              </div>

              {sortedHand.length === 0 ? (
                <TvWatchBanner
                  title="Hand Empty!"
                  subtitle="You played your last card — watch the TV!"
                />
              ) : (
                <div className="grid grid-cols-2 gap-3 pb-2 xs:grid-cols-3 sm:grid-cols-3 md:grid-cols-4">
                  {sortedHand.map((card) => {
                    const isDrawnHighlight =
                      publicState.phase === "DRAWN_CARD_DECISION" &&
                      privateState?.drawnCard?.id === card.id;
                    const isPlayable = isDrawnHighlight || playableSet.has(card.id);
                    const canTapNow = Boolean(privateState?.isMyTurn && isPlayable);
                    const shouldDim =
                      Boolean(privateState?.isMyTurn) &&
                      publicState.phase !== "CHOOSE_SWAP_TARGET" &&
                      !isPlayable;
                    const isWild = card.color === "wild";
                    const cMeta = card.color === "wild" ? null : CHROMA_COLOR_META[card.color];
                    const cStyle = card.color === "wild" ? null : COLOR_STYLES[card.color];
                    const cornerText = cardCornerLabel(card);
                    const shapeSymbol = isWild ? "✦" : cMeta!.symbol;
                    const isSelected = pendingWildCard?.card.id === card.id;

                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={!canTapNow}
                        onClick={() => handleCardTap(card)}
                        aria-label={`${formatCardLabel(card)}${isWild ? "" : ` (${cMeta!.shapeLabel})`}`}
                        className={`relative flex aspect-[3/4] w-full flex-col items-center justify-center overflow-hidden rounded-3xl border-[3px] border-oat-50/95 text-white transition-all duration-150 ${
                          isWild
                            ? "bg-gradient-to-br from-[#342733] via-[#261D29] to-[#18121B]"
                            : `bg-gradient-to-br ${cStyle!.bg}`
                        } ${
                          isSelected
                            ? "-translate-y-1.5 scale-[1.02] ring-4 ring-[#FDE68A] shadow-[0_12px_28px_rgba(253,230,138,0.45)]"
                            : canTapNow
                              ? "-translate-y-1 cursor-pointer ring-4 ring-[#FDE68A]/90 shadow-[0_10px_24px_rgba(0,0,0,0.45)] active:scale-[0.96]"
                              : shouldDim
                                ? "cursor-not-allowed opacity-40 saturate-50"
                                : "cursor-default opacity-90"
                        }`}
                      >
                        <div className="pointer-events-none absolute inset-[4px] rounded-[18px] border border-white/25" />
                        <SuitPrint suit={card.color} />

                        <div className="pointer-events-none absolute left-2.5 top-2 flex flex-col items-center font-display text-sm font-black leading-none drop-shadow">
                          <span>{cornerText}</span>
                          <span className="mt-0.5 text-xs leading-none opacity-95">
                            {shapeSymbol}
                          </span>
                        </div>

                        <div className="pointer-events-none absolute bottom-2 right-2.5 flex rotate-180 flex-col items-center font-display text-sm font-black leading-none drop-shadow">
                          <span>{cornerText}</span>
                          <span className="mt-0.5 text-xs leading-none opacity-95">
                            {shapeSymbol}
                          </span>
                        </div>

                        <div className="relative z-10 flex flex-col items-center justify-center">
                          {card.value === "wild" ? (
                            <div className="flex flex-col items-center">
                              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/95 p-1.5 shadow-md">
                                <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-[#D9443C] text-[10px] text-white">
                                  ◆
                                </span>
                                <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-[#2563EB] text-[10px] text-white">
                                  ●
                                </span>
                                <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-[#1E8E5A] text-[10px] text-white">
                                  ▲
                                </span>
                                <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-[#D98A12] text-[10px] text-white">
                                  ★
                                </span>
                              </div>
                              <span className="mt-1.5 font-display text-xs font-black uppercase tracking-wider text-oat-50 drop-shadow">
                                WILD
                              </span>
                            </div>
                          ) : card.value === "wild4" ? (
                            <div className="flex flex-col items-center">
                              <div className="flex -space-x-1.5">
                                <span className="flex h-6 w-4 -rotate-12 items-center justify-center rounded-[4px] border border-white bg-[#D9443C] text-[8px] shadow">
                                  ◆
                                </span>
                                <span className="flex h-6 w-4 -rotate-3 items-center justify-center rounded-[4px] border border-white bg-[#2563EB] text-[8px] shadow">
                                  ●
                                </span>
                                <span className="flex h-6 w-4 rotate-3 items-center justify-center rounded-[4px] border border-white bg-[#1E8E5A] text-[8px] shadow">
                                  ▲
                                </span>
                                <span className="flex h-6 w-4 rotate-12 items-center justify-center rounded-[4px] border border-white bg-[#D98A12] text-[8px] shadow">
                                  ★
                                </span>
                              </div>
                              <span className="mt-1 font-display text-2xl font-black leading-none text-[#FDE68A] drop-shadow">
                                +4
                              </span>
                            </div>
                          ) : card.value === "skip" ? (
                            <div className="flex flex-col items-center">
                              <Ban className="h-11 w-11 stroke-[2.6] drop-shadow" />
                              <span className="mt-1 text-[11px] font-black uppercase tracking-wider">
                                SKIP
                              </span>
                            </div>
                          ) : card.value === "reverse" ? (
                            <div className="flex flex-col items-center">
                              <RefreshCw className="h-11 w-11 stroke-[2.6] drop-shadow" />
                              <span className="mt-1 text-[11px] font-black uppercase tracking-wider">
                                FLIP
                              </span>
                            </div>
                          ) : card.value === "draw2" ? (
                            <div className="flex flex-col items-center">
                              <span className="font-display text-5xl font-black leading-none drop-shadow">
                                +2
                              </span>
                              <span className="mt-1 text-[10px] font-black uppercase tracking-wider">
                                DRAW
                              </span>
                            </div>
                          ) : (
                            <span
                              className={`font-display text-5xl font-black leading-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.4)] ${
                                card.value === "6" || card.value === "9"
                                  ? "underline decoration-white/80 decoration-2 underline-offset-4"
                                  : ""
                              }`}
                            >
                              {card.value}
                            </span>
                          )}
                        </div>

                        {isDrawnHighlight && (
                          <span className="pointer-events-none absolute inset-x-2 top-2 z-20 rounded-full bg-[#FDE68A] px-2 py-0.5 text-center text-[9px] font-black uppercase tracking-wider text-espresso shadow">
                            NEW PLAYABLE
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </TvControllerShell>

        {isRoundEnd && showVictoryModal && lastRoundRecord && (
          <MatchResults
            slug={"chroma-flip" as unknown as SupportedGameSlug}
            title={`${lastRoundRecord.winnerName} wins Round ${lastRoundRecord.roundNumber}!`}
            summary={`+${lastRoundRecord.pointsEarned} pts earned · First to ${publicState.rules.targetScore} pts wins the match`}
            inspectLabel="View hand"
            onInspect={() => setShowVictoryModal(false)}
            rows={[...lastRoundRecord.breakdown]
              .sort((a, b) => b.totalScore - a.totalScore)
              .map((b) => ({
                id: b.userId,
                name: b.displayName,
                winner: b.userId === lastRoundRecord.winnerId,
                score: `${b.totalScore} / ${publicState.rules.targetScore} pts`,
                detail:
                  b.userId === lastRoundRecord.winnerId
                    ? `Emptied hand (+${lastRoundRecord.pointsEarned} pts)`
                    : `${b.cardsLeft} card${b.cardsLeft === 1 ? "" : "s"} left (${b.handPoints} pts given)`,
              }))}
            myUserId={myUserId}
            isSpectator={isSpectator}
            votes={[]}
            needed={1}
            nextRound={{
              number: publicState.roundNumber + 1,
              start: () => sendAction({ type: "START_NEXT_ROUND" }),
            }}
            onRematch={() => {}}
            onExit={() => onExitGame({ finished: false })}
          />
        )}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#231A17] text-espresso">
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

      {/* ================= TOP COZY HUD TOOLBAR ================= */}
      <header data-game="chroma-flip" className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amberwarm-400/25 bg-gradient-to-r from-[#261C19] via-[#322520] to-[#261C19] px-3 py-2 text-oat-50 shadow-md short:flex-nowrap short:gap-1.5 short:px-2.5 short:py-1">
        {/* Left: Game Title & Live Turn Pill */}
        <div className="flex min-w-0 items-center gap-2 short:gap-1.5">
          <div className="flex items-center gap-1.5">
            <GameStamp slug="chroma-flip" />
            <span className="whitespace-nowrap font-display text-sm font-bold tracking-tight text-[#FDE68A] sm:text-base short:text-xs">
              One Card
            </span>
          </div>

          <span
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-extrabold shadow-sm short:px-1.5 short:text-[9.5px] ${
              privateState?.isMyTurn && !isFinished && !isRoundEnd
                ? "bg-amberwarm-400 text-espresso"
                : "bg-white/10 text-oat-100"
            }`}
          >
            {isFinished
              ? "Match Complete"
              : isRoundEnd
                ? `Round ${publicState.roundNumber} Complete`
                : privateState?.isMyTurn
                  ? "Your Turn!"
                  : `${currentActor?.displayName ?? "Player"}'s Turn`}
          </span>
        </div>

        {/* Center: Active House Rules & Mode Strip [data-tour="cf-rules"] */}
        <div
          data-tour="cf-rules"
          className="flex flex-wrap items-center gap-1.5 short:flex-nowrap short:gap-1"
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amberwarm-400/40 bg-amberwarm-400/15 px-2 py-0.5 text-[10px] font-extrabold text-[#FDE68A] short:px-1.5 short:text-[9px]">
            <Trophy className="h-3 w-3 shrink-0" />
            {publicState.rules.mode === "classic150"
              ? `Rd ${publicState.roundNumber} · ${publicState.rules.targetScore}pt`
              : "Quick Round"}
          </span>

          <span
            className={`hidden items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-extrabold sm:inline-flex short:hidden ${
              publicState.rules.stacking
                ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                : "border-white/15 bg-white/5 text-oat-200/75"
            }`}
          >
            <Layers className="h-2.5 w-2.5" />
            {publicState.rules.stacking
              ? `Stack +${publicState.rules.maxStackPenalty}`
              : "No Stack"}
          </span>

          {publicState.rules.sevenZero && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-terracotta-500/50 bg-terracotta-500/25 px-2 py-0.5 text-[10px] font-extrabold text-amber-100 short:px-1.5 short:text-[9px]">
              <Zap className="h-2.5 w-2.5" /> 7-0 Chaos
            </span>
          )}

          {publicState.playerCount === 2 && (
            <span className="hidden whitespace-nowrap rounded-full border border-sky-300/35 bg-sky-500/20 px-2 py-0.5 text-[10px] font-extrabold text-sky-100 md:inline-flex short:hidden">
              2P Rev=Skip
            </span>
          )}
        </div>

        {/* Right: Clock & Utility Controls */}
        <div className="flex shrink-0 items-center gap-1.5 short:gap-1">
          {!isFinished && (
            <span
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1 font-mono text-[11px] font-extrabold short:px-1.5 short:py-0.5 short:text-[10px] ${
                remainingSec <= 8
                  ? "animate-pulse bg-rose-600 text-white"
                  : "bg-white/10 text-oat-100"
              }`}
            >
              <Clock className="h-3 w-3" /> {remainingSec}s
            </span>
          )}

          {tvMode && (isFinished || isRoundEnd) && !showVictoryModal && (
            <button
              type="button"
              onClick={() => setShowVictoryModal(true)}
              className="rounded-xl bg-amberwarm-400 px-3 py-1 text-xs font-black text-espresso hover:brightness-105"
            >
              Show Results
            </button>
          )}
          {!tvMode && (
            <button
              type="button"
              aria-label="Rules"
              onClick={onOpenTutorial}
              title="One Card Rules & House Modes"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-white/20 short:px-1.5 short:py-0.5"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#FDE68A]" />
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
                <VolumeX className="h-3.5 w-3.5 text-rose-300" />
              )}
            </button>
          )}

          {!tvMode && (
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              title="Table Chat & Quick Lines"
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
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-oat-100/15 px-2 py-1 text-[11px] font-bold text-oat-50 transition hover:bg-rose-600/80 short:px-1.5 short:py-0.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline short:hidden">Café</span>
            </LeaveMatchButton>
          )}
        </div>
      </header>

      {/* Optional Error / Notice Toast */}
      {actionToast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-2xl border border-amberwarm-400/70 bg-[#2C211D]/95 px-4 py-2 text-xs font-extrabold text-[#FDE68A] shadow-cozy">
          {actionToast}
        </div>
      )}

      {/* ================= MAIN OVAL TABLETOP ARENA ================= */}
      <main className="chroma-table relative flex min-h-0 flex-1 flex-col justify-between overflow-x-hidden overflow-y-auto bg-[radial-gradient(ellipse_at_center,_#372822_0%,_#241A16_68%,_#1A1310_100%)] p-2 sm:p-3 short:p-1.5">
        {/* TOP ARC: RIVAL SEATS [data-tour="cf-rivals"] */}
        <section
          data-tour="cf-rivals"
          className="mx-auto flex w-full max-w-5xl shrink-0 flex-wrap items-stretch justify-center gap-1.5 sm:gap-2.5 short:gap-1"
        >
          {rivalsOrdered.map((rival) => {
            const isSwapTarget = Boolean(privateState?.canChooseSwapTarget);
            const isBotControlled = botControlledUserIds.includes(rival.userId);
            const isOfflineHuman =
              !rival.userId.startsWith("bot_") &&
              onlineUserIds.length > 0 &&
              !onlineUserIds.includes(rival.userId);

            return (
              <div
                key={rival.userId}
                className={`relative flex min-w-[116px] max-w-[180px] flex-1 flex-col justify-between rounded-2xl border-2 px-2.5 py-2 text-oat-50 transition sm:px-3 short:min-w-[100px] short:rounded-xl short:px-2 short:py-1 ${
                  isSwapTarget
                    ? "border-amberwarm-400 bg-amberwarm-600/35 shadow-[0_0_16px_rgba(235,179,84,0.45)]"
                    : rival.isCurrentTurn
                      ? "border-[#FDE68A] bg-[#3A2D27] shadow-[0_0_18px_rgba(253,230,138,0.3)]"
                      : rival.isChromaVulnerable
                        ? "border-rose-400 bg-rose-950/70 shadow-[0_0_16px_rgba(244,63,94,0.45)]"
                        : "border-white/12 bg-black/30"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[11px] font-black shadow short:h-5 short:w-5 short:text-[9px] ${
                        rival.isCurrentTurn
                          ? "bg-amberwarm-400 text-espresso"
                          : "bg-white/15 text-oat-50"
                      }`}
                    >
                      {shortInitials(rival.displayName)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-extrabold leading-tight text-white short:text-[10.5px]">
                        {rival.displayName}
                      </div>
                      <div className="flex items-center gap-1 text-[9.5px] font-bold text-oat-200/80 short:text-[8.5px]">
                        <span>{rival.cardCount} {rival.cardCount === 1 ? "card" : "cards"}</span>
                        {publicState.rules.mode === "classic150" && (
                          <span className="text-[#FDE68A]">· {rival.score}pt</span>
                        )}
                        {isBotControlled && <span className="text-amber-300">· Bot</span>}
                        {isOfflineHuman && !isBotControlled && (
                          <span className="text-rose-300">· Away</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card count pill */}
                  <span
                    className={`flex h-6 min-w-6 items-center justify-center rounded-lg px-1.5 font-display text-xs font-black short:h-5 short:text-[10px] ${
                      rival.cardCount === 1
                        ? "bg-amberwarm-400 text-espresso"
                        : "bg-white/15 text-white"
                    }`}
                  >
                    {rival.cardCount}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-1.5 short:mt-1">
                  <MiniCardFan count={rival.cardCount} />

                  {rival.calledChroma && rival.cardCount === 1 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amberwarm-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-espresso shadow">
                      <ShieldCheck className="h-2.5 w-2.5" /> CHROMA!
                    </span>
                  )}

                  {rival.isChromaVulnerable && !isSpectator && (
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "CATCH_CHROMA" })}
                      className="animate-bounce rounded-full bg-rose-600 px-2 py-0.5 text-[9.5px] font-black uppercase text-white shadow hover:bg-rose-500"
                    >
                      CATCH! +2
                    </button>
                  )}

                  {isSwapTarget && (
                    <button
                      type="button"
                      onClick={() =>
                        sendAction({
                          type: "CHOOSE_SWAP_TARGET",
                          targetPlayerId: rival.userId,
                        })
                      }
                      className="inline-flex items-center gap-0.5 rounded-xl bg-amberwarm-400 px-2 py-1 text-[10px] font-black text-espresso shadow hover:brightness-105"
                    >
                      <ArrowLeftRight className="h-3 w-3" /> Swap
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* CENTER OVAL FELT TABLETOP [data-tour="cf-pile"] */}
        <section className="chroma-pile relative my-2 flex flex-auto items-center justify-center px-1 short:my-1">
          <div
            data-tour="cf-pile"
            style={{
              boxShadow: tvMode
                ? `0 24px 64px rgba(0,0,0,0.55), inset 0 0 0 4px rgba(235, 179, 84, 0.35), 0 0 64px ${activeColorStyle.glow}`
                : `0 18px 44px rgba(0,0,0,0.45), inset 0 0 0 3px rgba(235, 179, 84, 0.28), 0 0 36px ${activeColorStyle.glow}`,
            }}
            className={`relative flex w-full flex-col items-center justify-center border-4 border-[#6B4A34] bg-gradient-to-br from-[#234F3E] via-[#1C4133] to-[#153126] ${
              tvMode
                ? "max-w-4xl rounded-[110px] px-10 py-10"
                : "max-w-3xl rounded-[56px] px-4 py-4 sm:rounded-[90px] sm:px-8 sm:py-6 short:rounded-[36px] short:px-4 short:py-2"
            }`}
          >
            {/* Direction Ring Indicator */}
            <div className="pointer-events-none absolute inset-3 rounded-[46px] border-2 border-dashed border-white/15 sm:rounded-[78px] short:inset-1.5 short:rounded-[28px]" />

            {/* Top Center Direction & Active Color Beacon */}
            <div className="relative z-10 mb-3 flex flex-wrap items-center justify-center gap-2 short:mb-1.5 short:gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border-2 border-white/80 px-3 py-1 text-xs font-black uppercase tracking-wide shadow-md short:px-2 short:py-0.5 short:text-[10px] ${activeColorStyle.pillBg} ${activeColorStyle.pillText}`}
              >
                <span className="text-sm leading-none">{activeColorMeta.symbol}</span>
                {activeColorMeta.name}
                <span className="hidden opacity-85 sm:inline short:hidden">
                  ({activeColorMeta.shapeLabel})
                </span>
              </span>

              <span className="inline-flex items-center gap-1 rounded-full border border-oat-100/25 bg-black/35 px-2.5 py-1 text-[11px] font-extrabold text-oat-50 short:px-2 short:py-0.5 short:text-[10px]">
                {publicState.direction === 1 ? (
                  <>
                    <RotateCw className="h-3.5 w-3.5 text-[#FDE68A]" /> Clockwise
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5 text-sky-300" /> Counter-CW
                  </>
                )}
              </span>

              {publicState.pendingDrawCount > 0 && (
                <span className="animate-pulse inline-flex items-center gap-1 rounded-full border-2 border-rose-200 bg-rose-600 px-3 py-1 text-xs font-black uppercase text-white shadow-lg short:px-2 short:py-0.5 short:text-[10px]">
                  <Zap className="h-3.5 w-3.5" />
                  +{publicState.pendingDrawCount} Stack
                  {publicState.pendingDrawCount >= publicState.rules.maxStackPenalty
                    ? " (MAX!)"
                    : "!"}
                </span>
              )}
            </div>

            {/* Event Flash Pill (Bluff Caught / Rotate / Reverse / CHROMA!) */}
            {eventFlash && (
              <div
                className={`pointer-events-none absolute -top-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border-2 px-3.5 py-1 font-display text-xs font-black shadow-lg ${
                  eventFlash.tone === "alert"
                    ? "border-rose-200 bg-rose-600 text-white"
                    : eventFlash.tone === "emerald"
                      ? "border-emerald-200 bg-emerald-600 text-white"
                      : "border-oat-50 bg-amberwarm-400 text-espresso"
                }`}
              >
                {eventFlash.text}
              </div>
            )}

            {/* Center Piles: Draw Stack + Glowing Discard Pile */}
            <div
              className={`relative z-10 flex items-center justify-center ${
                tvMode ? "my-6 scale-125 gap-12" : "gap-6 sm:gap-10 short:gap-5"
              }`}
            >
              {/* DRAW STACK */}
              <div className="flex flex-col items-center gap-1.5 short:gap-0.5">
                <button
                  type="button"
                  disabled={!privateState?.canDrawCard}
                  onClick={() => sendAction({ type: "DRAW_CARD" })}
                  aria-label={`Draw 1 card (${publicState.drawPileCount} left in deck)`}
                  className={`group relative flex h-32 w-24 items-center justify-center rounded-2xl border-[3px] border-oat-100/90 bg-gradient-to-br from-[#3B2B26] via-[#2B1F1B] to-[#1A120F] text-oat-50 shadow-[4px_6px_0_#140D0B,0_10px_20px_rgba(0,0,0,0.4)] transition sm:h-36 sm:w-28 short:h-24 short:w-[70px] short:rounded-xl ${
                    privateState?.canDrawCard
                      ? "cursor-pointer hover:-translate-y-1.5 ring-2 ring-amberwarm-400/80"
                      : "cursor-default opacity-90"
                  }`}
                >
                  <div className="pointer-events-none absolute inset-[4px] rounded-[11px] border border-amberwarm-400/35 short:rounded-[8px]" />
                  <div className="flex flex-col items-center gap-1">
                    <ChromaBrandEmblem className="h-9 w-9 short:h-6 short:w-6" />
                    <span className="font-display text-[11px] font-black uppercase tracking-wider text-[#FDE68A] short:text-[9px]">
                      {privateState?.canDrawCard ? "Draw 1" : "Deck"}
                    </span>
                  </div>
                  <span className="absolute bottom-0 right-0 rounded-full border border-oat-100 bg-espresso px-2 py-0.5 font-mono text-[10px] font-black text-[#FDE68A] shadow">
                    {publicState.drawPileCount}
                  </span>
                </button>
                <span className="text-[10px] font-bold uppercase tracking-wider text-oat-200/80 short:hidden">
                  Draw Pile
                </span>
              </div>

              {/* GLOWING CENTER DISCARD PILE */}
              <div className="flex flex-col items-center gap-1.5 short:gap-0.5">
                <div className="relative">
                  {/* Previous discard peeking underneath for tabletop stack depth */}
                  {publicState.previousDiscardCard && (
                    <div className="pointer-events-none absolute -left-3 top-1 -rotate-12 opacity-65">
                      <ChromaCardFace card={publicState.previousDiscardCard} size="lg" />
                    </div>
                  )}

                  {/* Active Top Card */}
                  <div className="relative z-10 rotate-2 transition-transform duration-200">
                    <ChromaCardFace
                      card={publicState.topCard}
                      size="lg"
                      activeWildColor={
                        publicState.topCard.color === "wild" ? publicState.activeColor : undefined
                      }
                    />
                  </div>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-oat-200/80 short:hidden">
                  Discard ({publicState.discardCount})
                </span>
              </div>
            </div>

            {/* Latest Action Log / Wild +4 Verdict Strip */}
            <div className="relative z-10 mt-3 w-full max-w-xl text-center short:mt-1.5">
              {publicState.lastWild4Resolution ? (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-[11px] font-extrabold shadow-sm short:text-[10px] ${
                    publicState.lastWild4Resolution.guilty
                      ? "border-emerald-300/60 bg-emerald-950/75 text-emerald-100"
                      : "border-rose-300/60 bg-rose-950/75 text-rose-100"
                  }`}
                >
                  <Swords className="h-3.5 w-3.5 shrink-0" />
                  {publicState.lastWild4Resolution.guilty
                    ? `Bluff Caught! ${publicState.lastWild4Resolution.offenderName} held ${CHROMA_COLOR_META[publicState.lastWild4Resolution.previousColor].symbol} ${CHROMA_COLOR_META[publicState.lastWild4Resolution.previousColor].name} and drew ${publicState.lastWild4Resolution.cardsDrawn}!`
                    : `Innocent! ${publicState.lastWild4Resolution.offenderName} had no ${CHROMA_COLOR_META[publicState.lastWild4Resolution.previousColor].symbol} ${CHROMA_COLOR_META[publicState.lastWild4Resolution.previousColor].name} — ${publicState.lastWild4Resolution.challengerName} drew ${publicState.lastWild4Resolution.cardsDrawn}!`}
                </div>
              ) : (
                <p className="break-words rounded-xl bg-black/30 px-3 py-1 text-[11px] font-semibold text-oat-100/95 short:text-[10px]">
                  {publicState.log[publicState.log.length - 1]?.text ??
                    "Match color, symbol, or play a Wild!"}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* BOTTOM PLAYER ZONE: CHROMA! & ACTION BAR + PLAYER HAND */}
        {!tvMode && (
          <section className="mx-auto flex w-full max-w-5xl shrink-0 flex-col gap-2 short:gap-1">
          {/* CHROMA! / CATCH / TACTICAL ACTION STRIP [data-tour="cf-chroma"] */}
          <div
            data-tour="cf-chroma"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-oat-300/25 bg-[#2E221D]/95 px-3 py-2 text-oat-50 shadow-cozy short:rounded-xl short:px-2.5 short:py-1"
          >
            {/* Left: My status & contextual action prompt */}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amberwarm-400 text-[11px] font-black text-espresso short:h-6 short:w-6 short:text-[10px]">
                  {shortInitials(myPublic?.displayName ?? "You")}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight text-white short:text-[11px]">
                    {isSpectator
                      ? `Spectating (${spectatorCount})`
                      : `${myPublic?.displayName ?? "You"} · ${privateState?.hand.length ?? 0} ${privateState?.hand.length === 1 ? "card" : "cards"}`}
                    {!isSpectator && publicState.rules.mode === "classic150" && (
                      <span className="ml-1.5 text-[#FDE68A]">
                        ({myPublic?.score ?? 0}/{publicState.rules.targetScore} pts)
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] font-semibold text-oat-200/80 short:hidden">
                    {isSpectator
                      ? "Watching live from Sunlit Oak Café"
                      : publicState.phase === "DRAWN_CARD_DECISION" && privateState?.drawnCard
                        ? `Smart Draw hit ${formatCardLabel(privateState.drawnCard)} — play it now or keep & pass!`
                        : publicState.phase === "CHOOSE_SWAP_TARGET" && privateState?.isMyTurn
                          ? "7-0 Chaos: Choose a rival above to swap hands!"
                          : publicState.phase === "WILD4_CHALLENGE" && privateState?.isMyTurn
                            ? `Wild +4 incoming (+${publicState.pendingDrawCount}) — choose your response!`
                            : privateState?.isMyTurn && publicState.pendingDrawCount > 0
                              ? `Facing +${publicState.pendingDrawCount} stack — play a +2 to deflect or Accept!`
                              : privateState?.isMyTurn
                                ? privateState.playableCardIds.length > 0
                                  ? `${privateState.playableCardIds.length} playable · Tap a glowing card`
                                  : "No match — tap Draw 1 Card!"
                                : `Waiting for ${currentActor?.displayName ?? "rival"}...`}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Tactile Action Buttons + CHROMA! & CATCH! */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Smart Draw 1-Click Play Drawn / Keep & Pass */}
              {privateState?.canPlayDrawnCard && privateState.drawnCard && (
                <>
                  <button
                    type="button"
                    onClick={handlePlayDrawnButton}
                    className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 font-display text-xs font-extrabold text-white shadow hover:bg-sage-700 short:py-1 short:text-[11px]"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Play {formatCardLabel(privateState.drawnCard)}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "PASS_AFTER_DRAW" })}
                    className="rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold text-oat-50 hover:bg-white/25 short:py-1 short:text-[11px]"
                  >
                    Keep &amp; Pass
                  </button>
                </>
              )}

              {/* Draw 1 Card button */}
              {privateState?.canDrawCard && (
                <button
                  type="button"
                  onClick={() => sendAction({ type: "DRAW_CARD" })}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-1.5 font-display text-xs font-bold text-oat-50 shadow-sm transition hover:bg-white/25 short:py-1 short:text-[11px]"
                >
                  Draw 1 Card
                </button>
              )}

              {/* Accept Pending +2 Stack button */}
              {privateState?.canAcceptPenalty && publicState.phase === "PLAY_OR_DRAW" && (
                <button
                  type="button"
                  onClick={() => sendAction({ type: "ACCEPT_PENALTY" })}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 font-display text-xs font-extrabold text-white shadow hover:bg-rose-500 short:py-1 short:text-[11px]"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Accept +{publicState.pendingDrawCount}
                </button>
              )}

              {/* 7-0 Quick Swap Buttons when choosing target */}
              {privateState?.canChooseSwapTarget && (
                <div className="flex flex-wrap items-center gap-1">
                  {rivalsOrdered.map((r) => (
                    <button
                      key={r.userId}
                      type="button"
                      onClick={() =>
                        sendAction({ type: "CHOOSE_SWAP_TARGET", targetPlayerId: r.userId })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-amberwarm-400 px-2.5 py-1.5 text-[11px] font-black text-espresso shadow hover:brightness-105 short:py-1"
                    >
                      <ArrowLeftRight className="h-3 w-3" /> {r.displayName} ({r.cardCount})
                    </button>
                  ))}
                </div>
              )}

              {/* Urgent CATCH! (+2) button whenever ANY rival forgot CHROMA */}
              {privateState?.canCatchChroma && catchablePlayer && (
                <button
                  type="button"
                  onClick={() => sendAction({ type: "CATCH_CHROMA" })}
                  className="animate-bounce inline-flex items-center gap-1 rounded-xl border-2 border-rose-200 bg-rose-600 px-3.5 py-1.5 font-display text-xs font-black uppercase text-white shadow-lg hover:bg-rose-500 short:py-1 short:text-[11px]"
                >
                  <ShieldAlert className="h-4 w-4" /> CATCH {catchablePlayer.displayName}! (+2)
                </button>
              )}

              {/* Urgent SHOUT CHROMA! button when vulnerable at 1 card */}
              {privateState?.canCallChroma && (
                <button
                  type="button"
                  onClick={() => sendAction({ type: "CALL_CHROMA" })}
                  className="animate-pulse inline-flex items-center gap-1 rounded-xl border-2 border-oat-50 bg-gradient-to-r from-[#D9443C] via-[#D98A12] to-[#1E8E5A] px-4 py-1.5 font-display text-xs font-black uppercase tracking-wider text-white shadow-lg hover:brightness-110 short:py-1 short:text-[11px]"
                >
                  <Megaphone className="h-4 w-4" /> SHOUT CHROMA!
                </button>
              )}

              {/* Pre-Arm CHROMA! Toggle at 2 cards (or passive badge otherwise) */}
              {!isSpectator && !privateState?.canCallChroma && (
                <button
                  type="button"
                  disabled={!privateState?.canArmChroma && !localChromaArmed}
                  onClick={() => {
                    soundEngine.playBrushClick();
                    setLocalChromaArmed((v) => !v);
                  }}
                  title="Pre-arm CHROMA! at 2 cards so playing down to 1 card shouts it automatically!"
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 font-display text-xs font-extrabold transition short:py-1 short:text-[11px] ${
                    isArmed
                      ? "border-[#FDE68A] bg-amberwarm-400 text-espresso shadow-[0_0_12px_rgba(235,179,84,0.5)]"
                      : privateState?.canArmChroma
                        ? "border-amberwarm-400/70 bg-amberwarm-400/20 text-[#FDE68A] hover:bg-amberwarm-400/35"
                        : "border-white/15 bg-white/5 text-oat-200/45"
                  }`}
                >
                  {isArmed ? (
                    <>
                      <Check className="h-3.5 w-3.5 stroke-[3]" /> CHROMA Armed!
                    </>
                  ) : (
                    <>
                      <Megaphone className="h-3.5 w-3.5" /> CHROMA!
                    </>
                  )}
                </button>
              )}

              {isRoundEnd && (
                <button
                  type="button"
                  onClick={() => setShowVictoryModal(true)}
                  className="rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-black text-white hover:bg-sage-700"
                >
                  Round Tally / Next Round
                </button>
              )}

              {isFinished && (
                <button
                  type="button"
                  onClick={() => setShowVictoryModal(true)}
                  className="rounded-xl bg-amberwarm-400 px-3 py-1.5 text-xs font-black text-espresso hover:brightness-105"
                >
                  Show Results
                </button>
              )}
            </div>
          </div>

          {/* PLAYER HAND TRAY */}
          <div
            ref={handTray}
            data-tour="cf-hand"
            className="w-full overflow-x-auto rounded-3xl border-2 border-oat-300/20 bg-gradient-to-b from-[#2A1F1B]/95 to-[#1D1512]/95 px-3 pb-2.5 pt-4 shadow-cozy short:rounded-2xl short:px-2 short:pb-1.5 short:pt-2.5"
          >
            {isSpectator ? (
              <div className="py-4 text-center text-xs font-bold text-oat-200/80 short:py-2">
                Spectator View — all player hands stay private until the match finishes!
              </div>
            ) : sortedHand.length === 0 ? (
              <div className="py-4 text-center font-display text-sm font-bold text-[#FDE68A] short:py-2">
                Empty hand! Round won!
              </div>
            ) : (
              <div className="mx-auto flex w-max min-w-full items-end justify-center gap-1.5 px-1 sm:gap-2 short:gap-1">
                {sortedHand.map((card) => {
                  const isDrawnHighlight =
                    publicState.phase === "DRAWN_CARD_DECISION" &&
                    privateState?.drawnCard?.id === card.id;
                  const isPlayable = isDrawnHighlight || playableSet.has(card.id);
                  const shouldDim =
                    Boolean(privateState?.isMyTurn) &&
                    !isFinished &&
                    !isRoundEnd &&
                    publicState.phase !== "CHOOSE_SWAP_TARGET" &&
                    !isPlayable;

                  return (
                    <ChromaCardFace
                      key={card.id}
                      card={card}
                      size="md"
                      playable={Boolean(privateState?.isMyTurn && isPlayable)}
                      dimmed={shouldDim}
                      selected={pendingWildCard?.card.id === card.id}
                      badge={isDrawnHighlight ? "PLAYABLE" : undefined}
                      disabled={!privateState?.isMyTurn || !isPlayable}
                      onClick={() => handleCardTap(card)}
                    />
                  );
                })}
              </div>
            )}
          </div>
          </section>
        )}
      </main>

      {/* ================= WILD COLOR WHEEL PICKER MODAL ================= */}
      {pendingWildCard && (
        <Dialog
          label="Choose Wild Color"
          className="match-dialog"
          onClose={() => setPendingWildCard(null)}
        >
          <div className="w-full max-w-sm rounded-3xl border-2 border-amberwarm-400 bg-oat-50 p-5 text-espresso shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-espresso">
                  Choose Active Color
                </h2>
                <p className="text-xs font-semibold text-espresso-soft">
                  {pendingWildCard.card.value === "wild4"
                    ? "Pick the new color for your Wild +4!"
                    : "Pick the new color for your Wild card!"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel color choice"
                onClick={() => setPendingWildCard(null)}
                className="rounded-xl p-1.5 text-espresso-muted hover:bg-oat-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 4-Quadrant Colorblind-Safe Color Wheel */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              {CHROMA_COLORS.map((color) => {
                const meta = CHROMA_COLOR_META[color];
                const st = COLOR_STYLES[color];
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => handleWildColorSelect(color)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-white bg-gradient-to-br ${st.bg} py-5 text-white shadow-md transition hover:scale-[1.03] hover:brightness-105`}
                  >
                    <span className="text-3xl leading-none drop-shadow">{meta.symbol}</span>
                    <span className="font-display text-sm font-black tracking-wide">
                      {meta.name}
                    </span>
                    <span className="text-[10px] font-bold opacity-85">{meta.shapeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </Dialog>
      )}

      {/* ================= WILD +4 BLUFF & CHALLENGE MODAL ================= */}
      {publicState.phase === "WILD4_CHALLENGE" &&
        privateState?.isMyTurn &&
        publicState.wild4Info &&
        !pendingWildCard && (
          <Dialog
            label="Wild +4 Challenge Decision"
            className="match-dialog"
            onClose={() => {}}
          >
            <div className="w-full max-w-md rounded-3xl border-2 border-rose-400 bg-oat-50 p-5 text-espresso shadow-2xl">
              <div className="flex items-center gap-2.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-600 font-display text-lg font-black text-white shadow">
                  +{publicState.pendingDrawCount}
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold leading-tight text-espresso">
                    {publicState.wild4Info.offenderName} Dropped Wild +4!
                  </h2>
                  <p className="text-xs font-semibold text-espresso-soft">
                    Color changed from{" "}
                    <strong>
                      {CHROMA_COLOR_META[publicState.wild4Info.previousColor].symbol}{" "}
                      {CHROMA_COLOR_META[publicState.wild4Info.previousColor].name}
                    </strong>{" "}
                    →{" "}
                    <strong>
                      {CHROMA_COLOR_META[publicState.wild4Info.chosenColor].symbol}{" "}
                      {CHROMA_COLOR_META[publicState.wild4Info.chosenColor].name}
                    </strong>
                  </p>
                </div>
              </div>

              {privateState.canChallengeWild4 ? (
                <div className="mt-3 rounded-2xl border border-amberwarm-400/50 bg-amberwarm-100/80 p-3 text-xs font-semibold text-espresso">
                  Think <strong>{publicState.wild4Info.offenderName}</strong> secretly held{" "}
                  <strong>
                    {CHROMA_COLOR_META[publicState.wild4Info.previousColor].symbol}{" "}
                    {CHROMA_COLOR_META[publicState.wild4Info.previousColor].name}
                  </strong>
                  ?
                  <ul className="mt-1.5 space-y-0.5 text-[11px] text-espresso-soft">
                    <li>
                      • <strong>Guilty:</strong> They draw 4 cards instead &amp; YOU play!
                    </li>
                    <li>
                      • <strong>Innocent:</strong> You draw 6 cards &amp; lose your turn!
                    </li>
                  </ul>
                </div>
              ) : (
                <div className="mt-3 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-xs font-semibold text-espresso-soft">
                  Stacked Wild +4 (+{publicState.pendingDrawCount}
                  {publicState.pendingDrawCount >= publicState.rules.maxStackPenalty
                    ? " MAX CAP"
                    : ""}
                  )! Accept the draw or deflect with your own Wild +4!
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2">
                {privateState.canCatchChroma && catchablePlayer && (
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "CATCH_CHROMA" })}
                    className="animate-bounce inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-rose-200 bg-rose-600 px-4 py-2.5 font-display text-sm font-black uppercase text-white shadow-lg transition hover:bg-rose-500"
                  >
                    <ShieldAlert className="h-4 w-4" />
                    CATCH {catchablePlayer.displayName}! (+2)
                  </button>
                )}

                {privateState.canStackWild4 && (
                  <button
                    type="button"
                    onClick={handleStackWild4FromModal}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2D2234] to-[#4A2545] px-4 py-2.5 font-display text-sm font-black text-[#FDE68A] shadow-md transition hover:brightness-110"
                  >
                    <Layers className="h-4 w-4" />
                    Stack Wild +4! (→ +
                    {Math.min(
                      publicState.rules.maxStackPenalty,
                      publicState.pendingDrawCount + 4
                    )}
                    )
                  </button>
                )}

                {privateState.canChallengeWild4 && (
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "CHALLENGE_WILD4" })}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-terracotta-500 px-4 py-2.5 font-display text-sm font-black text-white shadow-md transition hover:bg-terracotta-700"
                  >
                    <Swords className="h-4 w-4" />
                    Challenge Bluff! (Guilty: +4 Them / Innocent: +6 You)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => sendAction({ type: "ACCEPT_PENALTY" })}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-oat-300 bg-white px-4 py-2.5 font-display text-sm font-bold text-espresso shadow-sm transition hover:bg-oat-200"
                >
                  Accept (+{publicState.pendingDrawCount} Cards &amp; Skip)
                </button>
              </div>
            </div>
          </Dialog>
        )}

      {/* ================= TABLE CHAT DRAWER ================= */}
      {!tvMode && chatOpen && (
        <div className="fixed bottom-3 right-3 z-50 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border-2 border-amberwarm-400/40 bg-oat-50 shadow-cozy">
          <div className="flex items-center justify-between border-b border-oat-200 bg-[#2A1F1B] px-3.5 py-2 text-oat-50">
            <span className="font-display text-xs font-bold">Chroma Table Chat</span>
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
                Cheer a stack or call out a Wild +4 bluff below!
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
            {CHROMA_QUICK_LINES.slice(0, 4).map((line, idx) => (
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
              placeholder="Say something to the table..."
              maxLength={220}
              className="min-w-0 flex-1 rounded-xl bg-oat-100 px-3 py-1.5 text-xs outline-none"
            />
            <button
              type="submit" aria-label="Send chat message"
              className="rounded-xl bg-espresso p-1.5 text-[#FDE68A] hover:brightness-110"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* ================= ROUND END MODAL (CLASSIC 150-PT MATCH) ================= */}
      {isRoundEnd && showVictoryModal && lastRoundRecord && (
        <MatchResults
          slug={"chroma-flip" as unknown as SupportedGameSlug}
          title={`${lastRoundRecord.winnerName} wins Round ${lastRoundRecord.roundNumber}!`}
          summary={`+${lastRoundRecord.pointsEarned} pts earned · First to ${publicState.rules.targetScore} pts wins the match`}
          inspectLabel="View table"
          onInspect={() => setShowVictoryModal(false)}
          rows={[...lastRoundRecord.breakdown]
            .sort((a, b) => b.totalScore - a.totalScore)
            .map((b) => ({
              id: b.userId,
              name: b.displayName,
              winner: b.userId === lastRoundRecord.winnerId,
              score: `${b.totalScore} / ${publicState.rules.targetScore} pts`,
              detail:
                b.userId === lastRoundRecord.winnerId
                  ? `Emptied hand (+${lastRoundRecord.pointsEarned} pts)`
                  : `${b.cardsLeft} card${b.cardsLeft === 1 ? "" : "s"} left (${b.handPoints} pts given)`,
            }))}
          myUserId={myUserId}
          isSpectator={isSpectator}
          votes={[]}
          needed={1}
          nextRound={{
            number: publicState.roundNumber + 1,
            start: () => sendAction({ type: "START_NEXT_ROUND" }),
          }}
          onRematch={() => {}}
          onExit={() => onExitGame({ finished: false })}
        />
      )}

      {/* ================= FINAL VICTORY MODAL ================= */}
      {isFinished && showVictoryModal && results && (
        <MatchResults
          slug={"chroma-flip" as unknown as SupportedGameSlug}
          title={`${results.winningTeam} wins!`}
          summary={results.headline}
          inspectLabel="View table"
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

      {/* ================= LIVE INTERACTIVE GUIDED TUTORIAL COACH ================= */}
      {tutorialMode && !isSpectator && publicState && privateState && (
        <GuidedTutorialCoach
          model={buildChromaFlipGuide({
            phase: publicState.phase,
            isMyTurn: privateState.isMyTurn,
            activeColor: publicState.activeColor,
            myCardCount: privateState.hand.length,
            playableCount: privateState.playableCardIds.length,
            pendingDrawCount: publicState.pendingDrawCount,
            canCallChroma: privateState.canCallChroma,
            canArmChroma: privateState.canArmChroma,
            chromaArmed: isArmed,
            canCatchChroma: privateState.canCatchChroma,
            canChallengeWild4: privateState.canChallengeWild4,
            canStackWild4: privateState.canStackWild4,
            canPlayDrawnCard: privateState.canPlayDrawnCard,
            canChooseSwapTarget: privateState.canChooseSwapTarget,
            stackingEnabled: publicState.rules.stacking,
            sevenZeroEnabled: publicState.rules.sevenZero,
            turnNumber: publicState.turnNumber,
            hasPlayedACard,
          })}
          onOpenRules={onOpenTutorial}
          onExitTutorial={() => onExitGame({ finished: isFinished })}
        />
      )}
    </div>
  );
}
