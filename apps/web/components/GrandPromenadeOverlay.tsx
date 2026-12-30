"use client";

import { GameStamp } from "./GameStamp";

import { VoiceChatDock } from "./VoiceChatDock";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  ArrowLeft,
  ArrowRightLeft,
  BookOpen,
  Building2,
  Check,
  Clock,
  Coins,
  Crown,
  Dices,
  Gavel,
  Home,
  KeyRound,
  Landmark,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  DISTRICT_META,
  DISTRICT_ORDER,
  JAIL_BAIL_COST,
  MAX_SHOPS_PER_TILE,
  MIN_AUCTION_BID,
  PROMENADE_QUICK_LINES,
  PROMENADE_TILES,
  computeTileRent,
  getBuildingSellValue,
  getTileById,
  getUnmortgageCost,
  isPurchasableTile,
  tileHasDistrictBuildings,
  type GrandPromenadeAction,
  type GrandPromenadeEvent,
  type GrandPromenadePrivateState,
  type GrandPromenadePublicState,
} from "@tablefolk/game-grand-promenade";
import { getPlayerColorMeta } from "@tablefolk/shared";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import { buildGrandPromenadeGuide } from "@/lib/guides/grand-promenade";
import { soundEngine } from "@/lib/sound";
import { GrandPromenadeBoardSvg } from "./GrandPromenadeBoardSvg";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import {
  TvControllerShell,
  TvWatchBanner,
  type ControllerStatusTone,
} from "./TvControllerShell";

interface GrandPromenadeOverlayProps {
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

export function GrandPromenadeOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  controllerMode = false,
  tvMode = false,
  onToggleControllerMode,
  onExitGame,
  onOpenTutorial,
}: GrandPromenadeOverlayProps) {
  const [disconnected, setDisconnected] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [publicState, setPublicState] = useState<GrandPromenadePublicState | null>(null);
  const [privateState, setPrivateState] = useState<GrandPromenadePrivateState | null>(null);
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

  // Interactive local UI state
  const tradeRef = useRef<HTMLDivElement>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
  const [bidInput, setBidInput] = useState<number>(0);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradePartnerId, setTradePartnerId] = useState<string>("");
  const [offerTileIds, setOfferTileIds] = useState<number[]>([]);
  const [requestTileIds, setRequestTileIds] = useState<number[]>([]);
  const [offerCash, setOfferCash] = useState<number>(0);
  const [requestCash, setRequestCash] = useState<number>(0);
  const [hasDoneTrade, setHasDoneTrade] = useState(false);
  const [controllerTab, setControllerTab] = useState<"deeds" | "trade">("deeds");

  const [showVictoryModal, setShowVictoryModal] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(() => !soundEngine.isMuted());
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sfxTimersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const chatOpenRef = useRef(false);
  const prevAuctionTileRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string>("");
  const prevTurnKeyRef = useRef<string | null>(null);

  useEffect(() => {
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
    toastTimerRef.current = setTimeout(() => setActionToast(null), 4000);
  };

  // Connect to GrandPromenadeRoom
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
            publicState: GrandPromenadePublicState;
            privateState: GrandPromenadePrivateState | null;
            turnEndsAt: number;
            isSpectator: boolean;
            botControlledUserIds?: string[];
            results?: GameResultSummary | null;
            events?: GrandPromenadeEvent[];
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
              if (prevPhaseRef.current !== "FINISHED") setShowVictoryModal(true);
            } else if (prevPhaseRef.current === "FINISHED") {
              setRematchStatus({ votes: [], needed: 1 });
              setHasDoneTrade(false);
            }
            prevPhaseRef.current = payload.publicState.phase;

            // Default suggested bid when a new auction opens
            const aucTileId = payload.publicState.auction?.tileId ?? null;
            if (aucTileId !== null && aucTileId !== prevAuctionTileRef.current) {
              const tile = PROMENADE_TILES[aucTileId];
              const me = payload.publicState.players.find((p) => p.userId === myUserId);
              const listPrice = tile?.price ?? 100;
              const suggested = me
                ? Math.min(me.cash, Math.max(MIN_AUCTION_BID, Math.round((listPrice * 0.7) / 10) * 10))
                : 0;
              setBidInput(me && me.cash >= MIN_AUCTION_BID ? suggested : 0);
              setSelectedTileId(aucTileId);
            }
            prevAuctionTileRef.current = aucTileId;

            if (
              payload.publicState.phase === "BUY_OR_AUCTION" &&
              payload.publicState.landingTileId !== null
            ) {
              setSelectedTileId(payload.publicState.landingTileId);
            }

            // Audio cues (stagger secondary landing outcomes after a dice rattle so cues never clash)
            const scheduleSfx = (fn: () => void, delayMs: number) => {
              if (delayMs <= 0) {
                fn();
                return;
              }
              const t = setTimeout(() => {
                sfxTimersRef.current.delete(t);
                if (active) fn();
              }, delayMs);
              sfxTimersRef.current.add(t);
            };

            const evs = payload.events ?? [];
            const hadDiceRoll = evs.some((e) => e.type === "DICE_ROLLED");
            const hasGameFinished = evs.some((e) => e.type === "GAME_FINISHED");
            const hasLoudEventOutcome = evs.some(
              (e) =>
                e.type === "RENT_PAID" ||
                e.type === "DEBT_TRIGGERED" ||
                e.type === "JAIL_UPDATE" ||
                e.type === "AUCTION_STARTED" ||
                e.type === "PLAYER_BANKRUPT"
            );
            const secondaryDelay = hadDiceRoll ? 240 : 0;

            for (const ev of evs) {
              if (ev.type === "DICE_ROLLED") {
                soundEngine.playDiceRoll();
                if (ev.passedStart || ev.landedStart) {
                  scheduleSfx(() => soundEngine.playCoinClink(), 260);
                }
              } else if (ev.type === "PROPERTY_BOUGHT" || ev.type === "MORTGAGE_CHANGED") {
                soundEngine.playCoinClink();
              } else if (ev.type === "BUILDING_CHANGED") {
                if (ev.delta > 0) {
                  soundEngine.playWoodBuild();
                } else {
                  soundEngine.playCoinClink();
                }
              } else if (ev.type === "PLAZA_STIPEND") {
                scheduleSfx(() => soundEngine.playCoinClink(), secondaryDelay);
              } else if (ev.type === "AUCTION_STARTED") {
                scheduleSfx(() => soundEngine.playGavel(), secondaryDelay);
              } else if (ev.type === "AUCTION_RESOLVED") {
                soundEngine.playGavel();
                if (ev.winnerId) {
                  scheduleSfx(() => soundEngine.playCoinClink(), 200);
                }
              } else if (ev.type === "RENT_PAID") {
                scheduleSfx(() => soundEngine.playCoinClink(), secondaryDelay);
              } else if (ev.type === "JAIL_UPDATE") {
                scheduleSfx(
                  () => (ev.entered ? soundEngine.playWrongBuzz() : soundEngine.playScoreChime()),
                  secondaryDelay
                );
              } else if (ev.type === "DEBT_TRIGGERED") {
                scheduleSfx(() => soundEngine.playWrongBuzz(), hadDiceRoll ? 320 : 0);
              } else if (ev.type === "PLAYER_BANKRUPT") {
                if (!hasGameFinished) {
                  if (ev.playerId === myUserId) {
                    soundEngine.playDefeat();
                  } else {
                    soundEngine.playWrongBuzz();
                  }
                }
              } else if (ev.type === "EVENT_DRAWN") {
                scheduleSfx(() => soundEngine.playCardFlip(), secondaryDelay);
              } else if (ev.type === "EVENT_RESOLVED") {
                if (!hasLoudEventOutcome) {
                  soundEngine.playCardWhoosh();
                }
              } else if (ev.type === "TRADE_PROPOSED") {
                soundEngine.playEmotePop();
              } else if (ev.type === "TRADE_RESOLVED") {
                if (ev.accepted) {
                  setHasDoneTrade(true);
                  soundEngine.playCoinClink();
                } else {
                  soundEngine.playCardDiscard();
                }
              } else if (ev.type === "GAME_FINISHED") {
                const isWinner = ev.winnerId === myUserId || Boolean(payload.isSpectator);
                scheduleSfx(
                  () => (isWinner ? soundEngine.playVictory() : soundEngine.playDefeat()),
                  hadDiceRoll ? 320 : evs.length > 1 ? 180 : 0
                );
              }
            }

            const turnKey = `${payload.publicState.turnNumber}:${payload.publicState.activePlayerId}`;
            if (
              payload.publicState.phase !== "FINISHED" &&
              !payload.isSpectator &&
              payload.publicState.activePlayerId === myUserId &&
              prevTurnKeyRef.current !== null &&
              prevTurnKeyRef.current !== turnKey
            ) {
              soundEngine.playTurnChime();
            }
            prevTurnKeyRef.current = turnKey;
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
          setConnectError((err as Error).message || "Unable to connect to Rent King.");
        }
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      for (const t of sfxTimersRef.current) clearTimeout(t);
      sfxTimersRef.current.clear();
      void roomRef.current?.leave();
      roomRef.current = null;
    };
  }, [retryCount, gameRoomId, myUserId]);

  // Countdown tick
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const sendAction = (action: GrandPromenadeAction) => {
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

  const buildableSet = useMemo(
    () => new Set(privateState?.buildableTileIds ?? []),
    [privateState?.buildableTileIds]
  );
  const sellableSet = useMemo(
    () => new Set(privateState?.sellableTileIds ?? []),
    [privateState?.sellableTileIds]
  );
  const mortgageableSet = useMemo(
    () => new Set(privateState?.mortgageableTileIds ?? []),
    [privateState?.mortgageableTileIds]
  );
  const unmortgageableSet = useMemo(
    () => new Set(privateState?.unmortgageableTileIds ?? []),
    [privateState?.unmortgageableTileIds]
  );

  const myPlayer = useMemo(
    () => publicState?.players.find((p) => p.userId === myUserId) ?? null,
    [publicState, myUserId]
  );

  const activeRivals = useMemo(
    () =>
      (publicState?.players ?? []).filter(
        (p) => !p.bankrupt && p.userId !== myUserId
      ),
    [publicState, myUserId]
  );

  // Reveal time-sensitive decisions even if the player was reading the ledger.
  useEffect(() => {
    if (privateState?.canRespondTrade) tradeRef.current?.scrollIntoView({ block: "nearest" });
  }, [publicState?.activeTrade?.id, privateState?.canRespondTrade]);
  useEffect(() => {
    if (selectedTileId !== null) inspectorRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedTileId]);

  // Keep tradePartnerId synced to a valid active rival
  useEffect(() => {
    if (activeRivals.length === 0) return;
    if (!activeRivals.some((r) => r.userId === tradePartnerId)) {
      setTradePartnerId(activeRivals[0]!.userId);
      setRequestTileIds([]);
      setRequestCash(0);
    }
  }, [activeRivals, tradePartnerId]);

  const myTradableTiles = useMemo(() => {
    if (!publicState) return [];
    return PROMENADE_TILES.filter(
      (t) =>
        isPurchasableTile(t) &&
        publicState.tiles[t.id]?.ownerId === myUserId &&
        !tileHasDistrictBuildings(publicState.tiles, t.id)
    );
  }, [publicState, myUserId]);

  const partnerTradableTiles = useMemo(() => {
    if (!publicState || !tradePartnerId) return [];
    return PROMENADE_TILES.filter(
      (t) =>
        isPurchasableTile(t) &&
        publicState.tiles[t.id]?.ownerId === tradePartnerId &&
        !tileHasDistrictBuildings(publicState.tiles, t.id)
    );
  }, [publicState, tradePartnerId]);

  const myOwnedTiles = useMemo(() => {
    if (!publicState) return [];
    return PROMENADE_TILES.filter(
      (t) => isPurchasableTile(t) && publicState.tiles[t.id]?.ownerId === myUserId
    );
  }, [publicState, myUserId]);

  const myHasBuiltShop = useMemo(() => {
    if (!publicState) return false;
    return myOwnedTiles.some((t) => (publicState.tiles[t.id]?.shops ?? 0) > 0);
  }, [publicState, myOwnedTiles]);

  const remainingSec = Math.max(0, Math.ceil((turnEndsAt - nowMs) / 1000));

  if (connectError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-espresso/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 text-center shadow-cozy">
          <Landmark className="mx-auto h-11 w-11 text-amberwarm-600" />
          <h2 className="mt-3 font-display text-xl font-bold text-espresso">
            Boulevard Connection Lost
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
        <div className="flex items-center gap-3 rounded-3xl border-2 border-amberwarm-400/60 bg-oat-50 px-6 py-4 text-espresso shadow-cozy">
          <Landmark className="h-6 w-6 animate-pulse text-amberwarm-600" />
          <span className="font-display text-sm font-bold">
            Opening Sunlit Boulevard...
          </span>
        </div>
      </div>
    );
  }

  const isFinished = publicState.phase === "FINISHED";
  const activePlayer = publicState.players.find(
    (p) => p.userId === publicState.activePlayerId
  );
  const selectedTile =
    selectedTileId !== null ? PROMENADE_TILES[selectedTileId] ?? null : null;
  const selectedTileState =
    selectedTile && isPurchasableTile(selectedTile)
      ? publicState.tiles[selectedTile.id] ?? null
      : null;
  const selectedTileOwner = selectedTileState?.ownerId
    ? publicState.players.find((p) => p.userId === selectedTileState.ownerId) ?? null
    : null;

  const partnerPlayer =
    publicState.players.find((p) => p.userId === tradePartnerId) ?? null;

  const landingTile =
    publicState.landingTileId !== null ? getTileById(publicState.landingTileId) : null;
  const auctionTile = publicState.auction
    ? getTileById(publicState.auction.tileId)
    : null;

  const handleSubmitTrade = () => {
    if (!tradePartnerId) return;
    sendAction({
      type: "PROPOSE_TRADE",
      toUserId: tradePartnerId,
      offerCash,
      offerTileIds,
      requestCash,
      requestTileIds,
    });
    setHasDoneTrade(true);
    setOfferCash(0);
    setRequestCash(0);
    setOfferTileIds([]);
    setRequestTileIds([]);
    setTradeOpen(false);
  };

  // ================= JACKBOX PHONE CONTROLLER MODE =================
  if (controllerMode && !isSpectator && !isFinished && myPlayer) {
    const isMyAuctionBid =
      publicState.phase === "AUCTION" && Boolean(privateState?.canSubmitAuctionBid);
    const isIncomingTrade =
      Boolean(publicState.activeTrade) && Boolean(privateState?.canRespondTrade);
    const isMyDebt =
      publicState.phase === "DEBT_SETTLEMENT" &&
      Boolean(publicState.pendingDebt) &&
      Boolean(privateState?.canDeclareBankruptcy);
    const isMyEventChoice =
      publicState.phase === "EVENT_CHOICE" &&
      Boolean(publicState.pendingEvent) &&
      Boolean(privateState?.canChooseEvent);

    let statusText = `${activePlayer?.displayName ?? "Tycoon"}'s Turn — Watch the TV`;
    let statusTone: ControllerStatusTone = "waiting";

    if (isMyAuctionBid && auctionTile) {
      statusText = `LIVE AUCTION: ${auctionTile.name.toUpperCase()} — PLACE YOUR BID!`;
      statusTone = "urgent";
    } else if (isIncomingTrade) {
      statusText = "INCOMING TRADE OFFER — ACCEPT OR DECLINE!";
      statusTone = "urgent";
    } else if (isMyDebt && publicState.pendingDebt) {
      statusText = `DEBT DUE: $${publicState.pendingDebt.amount} — RAISE CASH NOW!`;
      statusTone = "urgent";
    } else if (isMyEventChoice && publicState.pendingEvent) {
      statusText = `${
        publicState.pendingEvent.deck === "gazette" ? "SUNLIT GAZETTE" : "TOWN CHEST"
      } — PICK AN OPTION!`;
      statusTone = "urgent";
    } else if (publicState.phase === "AUCTION") {
      statusText = "AUCTION BID LOCKED ✓ · WAITING FOR RIVALS";
      statusTone = "success";
    } else if (publicState.phase === "BUY_OR_AUCTION" && privateState?.canDeclineLandingTile) {
      statusText = "UNOWNED PROPERTY · BUY OR SEND TO AUCTION!";
      statusTone = "active";
    } else if (privateState?.isMyTurn && publicState.phase === "ROLL_OR_JAIL") {
      statusText = myPlayer.inJail
        ? `IN COZY JAIL (TRY ${myPlayer.jailTurns + 1}/3)`
        : "YOUR TURN · ROLL THE DICE!";
      statusTone = "active";
    } else if (privateState?.isMyTurn && publicState.phase === "TURN_END_MANAGE") {
      statusText =
        privateState.canRoll && publicState.hasExtraRoll
          ? "DOUBLES! ROLL AGAIN!"
          : "YOUR TURN · MANAGE DEEDS OR END TURN";
      statusTone = "active";
    }

    const controllerHeaderMeta = (
      <div className="flex items-center gap-1">
        <span className="rounded-full bg-sage-500/30 px-2 py-0.5 font-mono text-[10.5px] font-black text-sage-100">
          ${myPlayer.cash.toLocaleString()}
        </span>
        <span className="rounded-full bg-amberwarm-400/20 px-2 py-0.5 font-mono text-[10px] font-black text-amberwarm-300">
          NW ${myPlayer.netWorth.toLocaleString()}
        </span>
      </div>
    );

    // Group my owned deeds by district + transit/exchange group
    const groupedMyDeeds: Array<{
      key: string;
      label: string;
      color: string;
      isComplete: boolean;
      tiles: typeof myOwnedTiles;
    }> = [];

    for (const d of DISTRICT_ORDER) {
      const dTiles = myOwnedTiles.filter((t) => t.district === d);
      if (dTiles.length > 0) {
        groupedMyDeeds.push({
          key: d,
          label: DISTRICT_META[d].name,
          color: DISTRICT_META[d].color,
          isComplete: myPlayer.completeDistricts.includes(d),
          tiles: dTiles,
        });
      }
    }
    const specialDeeds = myOwnedTiles.filter((t) => !t.district);
    if (specialDeeds.length > 0) {
      groupedMyDeeds.push({
        key: "special",
        label: "Trams & Exchanges",
        color: "#4A5568",
        isComplete: false,
        tiles: specialDeeds,
      });
    }

    const currentSpace = PROMENADE_TILES[myPlayer.position];
    const hasPriorityCard =
      publicState.phase === "AUCTION" ||
      isIncomingTrade ||
      isMyDebt ||
      isMyEventChoice ||
      Boolean(privateState?.isMyTurn);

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
          gameTitle="Rent King"
          accent="sage"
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
        >
          <div className="flex flex-1 flex-col gap-3 pb-3">
            {actionToast && (
              <div className="rounded-2xl border border-amberwarm-400 bg-[#2C2017] px-3.5 py-2 text-center text-xs font-extrabold text-amberwarm-200 shadow">
                {actionToast}
              </div>
            )}

            {myPlayer.isAfk && (
              <button
                type="button"
                onClick={() => roomRef.current?.send("game.imBack")}
                className="w-full rounded-2xl bg-amberwarm-400 py-3 font-display text-sm font-black uppercase text-espresso shadow-lg active:scale-[0.98]"
              >
                Tap to Resume Control (I&apos;m Back!)
              </button>
            )}

            {/* ================= PRIORITY 1: LIVE AUCTION BIDDING PADDLE ================= */}
            {publicState.phase === "AUCTION" && publicState.auction && auctionTile && (
              <section className="rounded-3xl border-2 border-amberwarm-400 bg-gradient-to-b from-[#2E2215] to-[#1D150E] p-4 shadow-xl">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 rounded-full bg-amberwarm-400 px-2.5 py-0.5 text-[10px] font-black uppercase text-espresso">
                      <Gavel className="h-3 w-3" /> Auction Live ·{" "}
                      {publicState.auction.submittedBidderIds.length}/
                      {publicState.auction.eligibleBidderIds.length} Locked
                    </div>
                    <h2 className="mt-1.5 font-display text-xl font-black text-white">
                      {auctionTile.name}
                    </h2>
                    <div className="text-xs font-bold text-oat-300">
                      {auctionTile.district
                        ? DISTRICT_META[auctionTile.district].name
                        : auctionTile.subtitle}{" "}
                      · List Price ${auctionTile.price}
                    </div>
                  </div>
                  {auctionTile.district && (
                    <span
                      className="h-10 w-4 shrink-0 rounded-full border border-white/40 shadow"
                      style={{ backgroundColor: DISTRICT_META[auctionTile.district].color }}
                    />
                  )}
                </div>

                {auctionTile.rents && (
                  <div className="mt-3 grid grid-cols-5 gap-1 text-center text-[10px]">
                    {["Base", "1 Shop", "2", "3", "Hotel"].map((lbl, idx) => (
                      <div
                        key={lbl}
                        className="rounded-xl border border-white/10 bg-white/[0.06] px-1 py-1.5"
                      >
                        <div className="text-[9px] font-bold text-oat-300">{lbl}</div>
                        <div className="font-mono font-black text-amberwarm-300">
                          ${auctionTile.rents![idx]}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {privateState?.canSubmitAuctionBid ? (
                  (() => {
                    const canBidNonZero = myPlayer.cash >= MIN_AUCTION_BID;
                    const effectiveBid = !canBidNonZero
                      ? 0
                      : bidInput > 0 && bidInput < MIN_AUCTION_BID
                        ? MIN_AUCTION_BID
                        : Math.min(myPlayer.cash, bidInput);
                    const bumpBid = (delta: number) => {
                      if (!canBidNonZero) return;
                      soundEngine.playBrushClick();
                      setBidInput((prev) => {
                        const base = prev === 0 ? 0 : prev;
                        const next = base + delta;
                        if (next <= 0) return 0;
                        return Math.min(myPlayer.cash, Math.max(MIN_AUCTION_BID, next));
                      });
                    };

                    return (
                      <div className="mt-4 space-y-3">
                        {/* Digital Paddle Readout */}
                        <div className="flex items-center justify-between rounded-2xl border border-amberwarm-400/40 bg-black/40 px-4 py-3">
                          <div>
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-oat-300">
                              Your Sealed Bid
                            </div>
                            <div className="font-mono text-3xl font-black text-amberwarm-300">
                              ${effectiveBid}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] font-extrabold uppercase text-oat-300">
                              Cash Available
                            </div>
                            <div className="font-mono text-sm font-black text-sage-200">
                              ${myPlayer.cash.toLocaleString()}
                            </div>
                          </div>
                        </div>

                        {/* Massive Tactile +$10 / +$50 / +$100 Buttons */}
                        <div className="grid grid-cols-3 gap-2">
                          {[10, 50, 100].map((inc) => (
                            <button
                              key={inc}
                              type="button"
                              disabled={!canBidNonZero || effectiveBid >= myPlayer.cash}
                              onClick={() => bumpBid(inc)}
                              className="rounded-2xl border-2 border-amberwarm-400/60 bg-amberwarm-400/20 py-3.5 font-mono text-lg font-black text-amberwarm-200 shadow active:scale-[0.96] disabled:opacity-35"
                            >
                              +${inc}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={!canBidNonZero || effectiveBid <= 0}
                            onClick={() => bumpBid(-10)}
                            className="rounded-xl border border-white/15 bg-white/10 py-2 font-mono text-xs font-black text-oat-200 active:scale-[0.97] disabled:opacity-35"
                          >
                            -$10
                          </button>
                          <button
                            type="button"
                            disabled={!canBidNonZero}
                            onClick={() => {
                              soundEngine.playBrushClick();
                              setBidInput(
                                Math.min(
                                  myPlayer.cash,
                                  Math.max(MIN_AUCTION_BID, auctionTile.price ?? 100)
                                )
                              );
                            }}
                            className="rounded-xl border border-white/15 bg-white/10 py-2 text-xs font-black text-oat-200 active:scale-[0.97] disabled:opacity-35"
                          >
                            Set List (${Math.min(myPlayer.cash, auctionTile.price ?? 100)})
                          </button>
                        </div>

                        {/* Primary Lock Bid & Fold/Pass Buttons */}
                        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={!canBidNonZero || effectiveBid < MIN_AUCTION_BID}
                            onClick={() =>
                              sendAction({ type: "SUBMIT_BID", amount: effectiveBid })
                            }
                            className="flex items-center justify-center gap-2 rounded-2xl bg-sage-500 px-4 py-4 font-display text-base font-black uppercase text-white shadow-lg active:scale-[0.98] disabled:bg-white/10 disabled:text-oat-300/45"
                          >
                            <Gavel className="h-5 w-5" />
                            LOCK BID ${effectiveBid}
                          </button>
                          <button
                            type="button"
                            onClick={() => sendAction({ type: "SUBMIT_BID", amount: 0 })}
                            className="flex items-center justify-center gap-2 rounded-2xl border-2 border-terracotta-400/70 bg-terracotta-500/25 px-4 py-4 font-display text-base font-black uppercase text-terracotta-100 active:scale-[0.98]"
                          >
                            <X className="h-5 w-5" />
                            FOLD / PASS ($0)
                          </button>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="mt-4">
                    <TvWatchBanner
                      title={
                        privateState?.myAuctionBid !== null &&
                        privateState?.myAuctionBid !== undefined
                          ? `Bid Locked: $${privateState.myAuctionBid} ✓`
                          : "Auction In Progress"
                      }
                      subtitle="Watch the TV for the gavel reveal!"
                    />
                  </div>
                )}
              </section>
            )}

            {/* ================= PRIORITY 2: INCOMING TRADE OFFER ================= */}
            {publicState.activeTrade && privateState?.canRespondTrade && (
              <section className="rounded-3xl border-2 border-amberwarm-400 bg-[#2C2014] p-4 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amberwarm-300">
                  <ArrowRightLeft className="h-4 w-4" />
                  Incoming Trade from{" "}
                  {publicState.players.find(
                    (p) => p.userId === publicState.activeTrade?.fromUserId
                  )?.displayName ?? "Rival"}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-2xl border border-sage-400/35 bg-sage-950/40 p-3">
                    <div className="text-[10px] font-black uppercase text-sage-200">
                      You Receive
                    </div>
                    {publicState.activeTrade.offerCash > 0 && (
                      <div className="mt-1 font-mono text-base font-black text-emerald-300">
                        +${publicState.activeTrade.offerCash}
                      </div>
                    )}
                    {publicState.activeTrade.offerTileIds.map((id) => (
                      <div key={id} className="mt-1 font-bold text-white">
                        • {getTileById(id).name}
                        {publicState.tiles[id]?.mortgaged ? " (Mort)" : ""}
                      </div>
                    ))}
                    {publicState.activeTrade.offerCash === 0 &&
                      publicState.activeTrade.offerTileIds.length === 0 && (
                        <div className="mt-1 text-oat-300/60">Nothing</div>
                      )}
                  </div>

                  <div className="rounded-2xl border border-terracotta-400/35 bg-terracotta-950/40 p-3">
                    <div className="text-[10px] font-black uppercase text-terracotta-200">
                      You Give
                    </div>
                    {publicState.activeTrade.requestCash > 0 && (
                      <div className="mt-1 font-mono text-base font-black text-terracotta-200">
                        -${publicState.activeTrade.requestCash}
                      </div>
                    )}
                    {publicState.activeTrade.requestTileIds.map((id) => (
                      <div key={id} className="mt-1 font-bold text-white">
                        • {getTileById(id).name}
                        {publicState.tiles[id]?.mortgaged ? " (Mort)" : ""}
                      </div>
                    ))}
                    {publicState.activeTrade.requestCash === 0 &&
                      publicState.activeTrade.requestTileIds.length === 0 && (
                        <div className="mt-1 text-oat-300/60">Nothing</div>
                      )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      sendAction({
                        type: "RESPOND_TRADE",
                        tradeId: publicState.activeTrade!.id,
                        accept: true,
                      })
                    }
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-sage-500 py-4 font-display text-sm font-black uppercase text-white shadow-lg active:scale-[0.98]"
                  >
                    <Check className="h-5 w-5 stroke-[3]" /> ACCEPT TRADE
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendAction({
                        type: "RESPOND_TRADE",
                        tradeId: publicState.activeTrade!.id,
                        accept: false,
                      })
                    }
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-terracotta-500 py-4 font-display text-sm font-black uppercase text-white shadow-lg active:scale-[0.98]"
                  >
                    <X className="h-5 w-5 stroke-[3]" /> DECLINE
                  </button>
                </div>
              </section>
            )}

            {/* Outgoing Pending Trade Banner */}
            {publicState.activeTrade && privateState?.canCancelTrade && (
              <section className="flex items-center justify-between gap-2 rounded-2xl border border-amberwarm-400/50 bg-amberwarm-400/15 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-amberwarm-200">
                  Trade sent to{" "}
                  {publicState.players.find(
                    (p) => p.userId === publicState.activeTrade?.toUserId
                  )?.displayName ?? "Rival"}
                  ...
                </span>
                <button
                  type="button"
                  onClick={() =>
                    sendAction({
                      type: "CANCEL_TRADE",
                      tradeId: publicState.activeTrade!.id,
                    })
                  }
                  className="rounded-xl bg-white/15 px-3 py-1.5 text-[11px] font-black text-white"
                >
                  Cancel
                </button>
              </section>
            )}

            {/* ================= PRIORITY 3: DEBT / BANKRUPTCY RESOLUTION ================= */}
            {isMyDebt && publicState.pendingDebt && privateState && (
              <section className="space-y-3 rounded-3xl border-2 border-terracotta-400 bg-[#341714] p-4 shadow-xl">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-terracotta-300" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10.5px] font-black uppercase tracking-wider text-terracotta-200">
                      Urgent Debt Settlement
                    </div>
                    <h2 className="font-display text-xl font-black text-white">
                      Owe ${publicState.pendingDebt.amount} ({publicState.pendingDebt.reason})
                    </h2>
                    <p className="mt-0.5 text-xs font-bold text-oat-200">
                      Cash: ${myPlayer.cash} ·{" "}
                      {myPlayer.cash >= publicState.pendingDebt.amount
                        ? "Ready to pay!"
                        : `Need $${publicState.pendingDebt.amount - myPlayer.cash} more — sell buildings or mortgage below.`}
                    </p>
                  </div>
                </div>

                {/* Inline Quick Liquidation Controls */}
                {myOwnedTiles.some((t) => sellableSet.has(t.id) || mortgageableSet.has(t.id)) && (
                  <div className="space-y-1.5 rounded-2xl border border-white/15 bg-black/25 p-2.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amberwarm-300">
                      Quick Raise Cash
                    </div>
                    {myOwnedTiles
                      .filter((t) => sellableSet.has(t.id) || mortgageableSet.has(t.id))
                      .map((tile) => (
                        <div
                          key={tile.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-extrabold text-white">{tile.name}</span>
                          <div className="flex shrink-0 gap-1.5">
                            {sellableSet.has(tile.id) && (
                              <button
                                type="button"
                                onClick={() =>
                                  sendAction({ type: "SELL_BUILDING", tileId: tile.id })
                                }
                                className="rounded-lg bg-amberwarm-400 px-2.5 py-1 text-[11px] font-black text-espresso"
                              >
                                Sell (+${getBuildingSellValue(tile)})
                              </button>
                            )}
                            {mortgageableSet.has(tile.id) && (
                              <button
                                type="button"
                                onClick={() =>
                                  sendAction({ type: "MORTGAGE_PROPERTY", tileId: tile.id })
                                }
                                className="rounded-lg bg-terracotta-500 px-2.5 py-1 text-[11px] font-black text-white"
                              >
                                Mortgage (+${tile.mortgageValue})
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={!privateState.canPayDebt}
                    onClick={() => sendAction({ type: "PAY_DEBT" })}
                    className="rounded-2xl bg-sage-500 py-4 font-display text-base font-black uppercase text-white shadow-lg active:scale-[0.98] disabled:bg-white/10 disabled:text-oat-300/45"
                  >
                    PAY DEBT (${publicState.pendingDebt.amount})
                  </button>
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "DECLARE_BANKRUPTCY" })}
                    className="rounded-2xl border-2 border-terracotta-400 bg-terracotta-500/25 py-4 font-display text-sm font-black uppercase text-terracotta-100 active:scale-[0.98]"
                  >
                    DECLARE BANKRUPTCY
                  </button>
                </div>
              </section>
            )}

            {/* ================= PRIORITY 4: EVENT CARD 2-CHOICE ================= */}
            {isMyEventChoice && publicState.pendingEvent && (
              <section className="space-y-3 rounded-3xl border-2 border-amberwarm-400 bg-[#2C2014] p-4 shadow-xl">
                <div>
                  <span className="rounded-full bg-amberwarm-400 px-2.5 py-0.5 text-[10px] font-black uppercase text-espresso">
                    {publicState.pendingEvent.deck === "gazette"
                      ? "Sunlit Gazette"
                      : "Town Chest"}
                  </span>
                  <h2 className="mt-1.5 font-display text-xl font-black text-white">
                    {publicState.pendingEvent.title}
                  </h2>
                  <p className="mt-0.5 text-xs font-semibold text-oat-200">
                    {publicState.pendingEvent.flavor}
                  </p>
                </div>
                <div className="grid gap-2.5">
                  {publicState.pendingEvent.choices.map((ch, idx) => (
                    <button
                      key={ch.label}
                      type="button"
                      onClick={() =>
                        sendAction({
                          type: "CHOOSE_EVENT_OPTION",
                          choiceIndex: idx as 0 | 1,
                        })
                      }
                      className="rounded-2xl border-2 border-sage-400 bg-sage-500/20 p-3.5 text-left text-white shadow active:scale-[0.98]"
                    >
                      <div className="font-display text-base font-black text-amberwarm-300">
                        {idx === 0 ? "A." : "B."} {ch.label}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-oat-100">{ch.detail}</div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* ================= PRIORITY 5: MY TURN PRIMARY ACTION CARD ================= */}
            {!isMyDebt &&
              !isMyEventChoice &&
              publicState.phase !== "AUCTION" &&
              privateState?.isMyTurn && (
                <section className="rounded-3xl border-2 border-sage-400/70 bg-gradient-to-b from-[#173628] to-[#11261C] p-4 shadow-xl">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-black uppercase tracking-wider text-sage-200">
                        Your Position
                      </div>
                      <div className="truncate font-display text-base font-black text-white">
                        {currentSpace?.name ?? "Sunlit Boulevard"}
                      </div>
                    </div>
                    {publicState.lastDice && (
                      <span className="shrink-0 rounded-xl bg-black/35 px-3 py-1 font-mono text-sm font-black text-amberwarm-300">
                        🎲 {publicState.lastDice[0]} + {publicState.lastDice[1]}
                      </span>
                    )}
                  </div>

                  {/* ROLL_OR_JAIL */}
                  {publicState.phase === "ROLL_OR_JAIL" && privateState.canRoll && (
                    <div className="space-y-2.5">
                      {myPlayer.inJail && (
                        <div className="rounded-2xl border border-terracotta-400/50 bg-terracotta-950/60 px-3 py-2 text-xs font-bold text-terracotta-100">
                          Cozy Jail (Try {myPlayer.jailTurns + 1}/3) — roll doubles, pay $
                          {JAIL_BAIL_COST} bail, or use an Escape Pass!
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => sendAction({ type: "ROLL_DICE" })}
                        className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-sage-500 py-5 font-display text-xl font-black uppercase tracking-wide text-white shadow-lg active:scale-[0.97]"
                      >
                        <Dices className="h-6 w-6" />
                        {myPlayer.inJail ? "ROLL FOR DOUBLES" : "ROLL DICE"}
                      </button>
                      {(privateState.canPayBail || privateState.canUseEscapePass) && (
                        <div className="grid grid-cols-2 gap-2">
                          {privateState.canPayBail && (
                            <button
                              type="button"
                              onClick={() => sendAction({ type: "PAY_BAIL" })}
                              className="flex items-center justify-center gap-1.5 rounded-2xl bg-amberwarm-400 py-3.5 font-display text-sm font-black uppercase text-espresso shadow active:scale-[0.98]"
                            >
                              <Coins className="h-4 w-4" /> PAY ${JAIL_BAIL_COST} BAIL
                            </button>
                          )}
                          {privateState.canUseEscapePass && (
                            <button
                              type="button"
                              onClick={() => sendAction({ type: "USE_ESCAPE_PASS" })}
                              className="flex items-center justify-center gap-1.5 rounded-2xl border border-amberwarm-300 bg-white/15 py-3.5 font-display text-sm font-black uppercase text-amberwarm-200 shadow active:scale-[0.98]"
                            >
                              <KeyRound className="h-4 w-4" /> USE PASS
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* BUY_OR_AUCTION */}
                  {publicState.phase === "BUY_OR_AUCTION" &&
                    landingTile &&
                    privateState.canDeclineLandingTile && (
                      <div className="space-y-3">
                        <div className="overflow-hidden rounded-2xl border-2 border-oat-200 bg-oat-50 text-espresso shadow">
                          <div
                            className="flex items-center justify-between px-3.5 py-2.5 text-white"
                            style={{
                              backgroundColor: landingTile.district
                                ? DISTRICT_META[landingTile.district].color
                                : "#3B2B26",
                            }}
                          >
                            <div className="min-w-0">
                              <div className="text-[10px] font-black uppercase opacity-90">
                                {landingTile.district
                                  ? DISTRICT_META[landingTile.district].name
                                  : landingTile.subtitle ?? "Unowned Deed"}
                              </div>
                              <div className="truncate font-display text-lg font-black">
                                {landingTile.name}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-xl bg-black/25 px-3 py-1 font-mono text-lg font-black">
                              ${landingTile.price}
                            </span>
                          </div>
                          <div className="p-3">
                            {landingTile.rents ? (
                              <div className="grid grid-cols-5 gap-1 text-center text-[10px]">
                                {["Base", "1 Shop", "2", "3", "Hotel"].map((lbl, idx) => (
                                  <div
                                    key={lbl}
                                    className="rounded-lg border border-oat-200 bg-white px-1 py-1.5"
                                  >
                                    <div className="text-[9px] font-bold text-espresso-muted">
                                      {lbl}
                                    </div>
                                    <div className="font-mono font-black text-espresso">
                                      ${landingTile.rents![idx]}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-center text-xs font-bold text-espresso-soft">
                                {landingTile.kind === "tram"
                                  ? "Rent: $45 (1 Tram) / $110 (Both Trams)"
                                  : "Rent: 10× Dice (1 Exchange) / 16× Dice (Both)"}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={!privateState.canBuyLandingTile}
                            onClick={() => sendAction({ type: "BUY_PROPERTY" })}
                            className="flex items-center justify-center gap-2 rounded-2xl bg-sage-500 py-4 font-display text-base font-black uppercase text-white shadow-lg active:scale-[0.98] disabled:bg-white/10 disabled:text-oat-300/45"
                          >
                            <Check className="h-5 w-5 stroke-[3]" /> BUY FOR ${landingTile.price}
                          </button>
                          <button
                            type="button"
                            onClick={() => sendAction({ type: "START_AUCTION" })}
                            className="flex items-center justify-center gap-2 rounded-2xl bg-amberwarm-400 py-4 font-display text-base font-black uppercase text-espresso shadow-lg active:scale-[0.98]"
                          >
                            <Gavel className="h-5 w-5" /> SEND TO AUCTION
                          </button>
                        </div>
                      </div>
                    )}

                  {/* TURN_END_MANAGE */}
                  {publicState.phase === "TURN_END_MANAGE" && (
                    <div className="space-y-2">
                      {privateState.canRoll && publicState.hasExtraRoll ? (
                        <button
                          type="button"
                          onClick={() => sendAction({ type: "ROLL_DICE" })}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amberwarm-400 py-5 font-display text-xl font-black uppercase text-espresso shadow-lg active:scale-[0.97]"
                        >
                          <Sparkles className="h-6 w-6" /> ROLL DOUBLES AGAIN!
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!privateState.canEndTurn}
                          onClick={() => sendAction({ type: "END_TURN" })}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amberwarm-400 py-4 font-display text-lg font-black uppercase text-espresso shadow-lg active:scale-[0.97] disabled:opacity-40"
                        >
                          <Check className="h-5 w-5 stroke-[3]" /> END TURN
                        </button>
                      )}
                    </div>
                  )}
                </section>
              )}

            {/* ================= WAITING WATCH BANNER ================= */}
            {!hasPriorityCard && (
              <TvWatchBanner
                title={`${activePlayer?.displayName ?? "Tycoon"}'s Turn`}
                subtitle="Watch the board on the TV — you can still inspect your deeds or propose a trade below!"
              />
            )}

            {/* ================= 2 CLEAN TABS: MY DEEDS & TRADE ================= */}
            <div className="grid shrink-0 grid-cols-2 gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] p-1">
              <button
                type="button"
                onClick={() => setControllerTab("deeds")}
                className={`rounded-xl py-2.5 font-display text-xs font-black uppercase tracking-wide transition ${
                  controllerTab === "deeds"
                    ? "bg-sage-500 text-white shadow"
                    : "text-oat-200 hover:bg-white/10"
                }`}
              >
                My Deeds ({myOwnedTiles.length})
              </button>
              <button
                type="button"
                onClick={() => setControllerTab("trade")}
                className={`rounded-xl py-2.5 font-display text-xs font-black uppercase tracking-wide transition ${
                  controllerTab === "trade"
                    ? "bg-sage-500 text-white shadow"
                    : "text-oat-200 hover:bg-white/10"
                }`}
              >
                Trade {publicState.activeTrade ? "• Active" : ""}
              </button>
            </div>

            {controllerTab === "deeds" ? (
              <section className="space-y-2.5">
                {groupedMyDeeds.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-white/20 bg-white/[0.04] p-6 text-center text-xs font-semibold text-oat-300">
                    No deeds owned yet — roll to buy districts or win auction bargains!
                  </div>
                ) : (
                  groupedMyDeeds.map((group) => (
                    <div
                      key={group.key}
                      className="overflow-hidden rounded-2xl border-2 bg-oat-50 text-espresso shadow"
                      style={{ borderColor: group.color }}
                    >
                      <div
                        className="flex items-center justify-between px-3 py-1.5 text-xs font-black text-white"
                        style={{ backgroundColor: group.color }}
                      >
                        <span>{group.label}</span>
                        {group.isComplete && (
                          <span className="rounded-full bg-amberwarm-400 px-2 py-0.5 text-[9.5px] font-black uppercase text-espresso">
                            MONOPOLY
                          </span>
                        )}
                      </div>
                      <div className="divide-y divide-oat-200 p-2">
                        {group.tiles.map((tile) => {
                          const st = publicState.tiles[tile.id]!;
                          const canBuild = buildableSet.has(tile.id);
                          const canSell = sellableSet.has(tile.id);
                          const canMort = mortgageableSet.has(tile.id);
                          const canUnmort = unmortgageableSet.has(tile.id);
                          const liveRent = computeTileRent(tile.id, publicState.tiles, 7);

                          return (
                            <div key={tile.id} className="py-2 first:pt-0.5 last:pb-0.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-display font-black text-espresso">
                                  {tile.name}
                                </span>
                                <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-extrabold">
                                  {st.mortgaged ? (
                                    <span className="rounded-md bg-terracotta-100 px-1.5 py-0.5 text-terracotta-700">
                                      Mortgaged
                                    </span>
                                  ) : (
                                    <span className="text-sage-700">Rent ${liveRent}</span>
                                  )}
                                  {st.shops > 0 && (
                                    <span className="inline-flex items-center gap-0.5 rounded-md bg-amberwarm-100 px-1.5 py-0.5 text-amberwarm-600">
                                      <Home className="h-3 w-3" />
                                      {st.shops >= MAX_SHOPS_PER_TILE ? "Hotel" : `×${st.shops}`}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {(canBuild || canSell || canMort || canUnmort) && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {canBuild && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        sendAction({ type: "BUILD_SHOP", tileId: tile.id })
                                      }
                                      className="rounded-xl bg-sage-500 px-3 py-1.5 text-[11px] font-black text-white shadow-sm active:scale-95"
                                    >
                                      + Build {st.shops === 3 ? "Hotel" : "Shop"} ($
                                      {tile.buildCost})
                                    </button>
                                  )}
                                  {canSell && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        sendAction({ type: "SELL_BUILDING", tileId: tile.id })
                                      }
                                      className="rounded-xl bg-amberwarm-400 px-3 py-1.5 text-[11px] font-black text-espresso shadow-sm active:scale-95"
                                    >
                                      - Sell (+${getBuildingSellValue(tile)})
                                    </button>
                                  )}
                                  {canMort && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        sendAction({
                                          type: "MORTGAGE_PROPERTY",
                                          tileId: tile.id,
                                        })
                                      }
                                      className="rounded-xl bg-terracotta-100 px-3 py-1.5 text-[11px] font-black text-terracotta-700 active:scale-95"
                                    >
                                      Mortgage (+${tile.mortgageValue})
                                    </button>
                                  )}
                                  {canUnmort && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        sendAction({
                                          type: "UNMORTGAGE_PROPERTY",
                                          tileId: tile.id,
                                        })
                                      }
                                      className="rounded-xl bg-sage-100 px-3 py-1.5 text-[11px] font-black text-sage-700 active:scale-95"
                                    >
                                      Unmortgage (-${getUnmortgageCost(tile)})
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </section>
            ) : (
              /* TRADE TAB — CLEAN LIST-BASED TRADE BUILDER */
              <section className="rounded-3xl border border-white/15 bg-oat-50 p-3.5 text-espresso shadow-lg">
                {publicState.activeTrade ? (
                  <div className="space-y-2 text-xs">
                    <div className="font-display text-sm font-black text-espresso">
                      Active Trade:{" "}
                      {publicState.players.find(
                        (p) => p.userId === publicState.activeTrade?.fromUserId
                      )?.displayName ?? "Tycoon"}{" "}
                      ⇄{" "}
                      {publicState.players.find(
                        (p) => p.userId === publicState.activeTrade?.toUserId
                      )?.displayName ?? "Tycoon"}
                    </div>
                    <p className="font-semibold text-espresso-soft">
                      Waiting for the current trade offer to resolve.
                    </p>
                  </div>
                ) : privateState?.canProposeTrade && activeRivals.length > 0 ? (
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="mb-1.5 text-[10.5px] font-black uppercase text-espresso-muted">
                        1. Pick Trading Partner
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeRivals.map((r) => (
                          <button
                            key={r.userId}
                            type="button"
                            onClick={() => {
                              setTradePartnerId(r.userId);
                              setRequestTileIds([]);
                              setRequestCash(0);
                            }}
                            className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                              tradePartnerId === r.userId
                                ? "bg-espresso text-amberwarm-100 shadow"
                                : "bg-oat-200 text-espresso"
                            }`}
                          >
                            {r.displayName} (${r.cash})
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Offer Section */}
                    <div className="rounded-2xl bg-oat-100 p-3">
                      <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-black uppercase text-espresso-muted">
                        <span>2. You Offer</span>
                        <span className="font-mono text-sage-700">Cash: ${offerCash}</span>
                      </div>
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {[0, 50, 100, 200].map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() =>
                              setOfferCash(
                                delta === 0 ? 0 : Math.min(myPlayer.cash, offerCash + delta)
                              )
                            }
                            className="rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-espresso shadow-sm"
                          >
                            {delta === 0 ? "Clear" : `+$${delta}`}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {myTradableTiles.length === 0 ? (
                          <span className="text-[11px] font-semibold text-espresso-muted">
                            No tradable deeds
                          </span>
                        ) : (
                          myTradableTiles.map((t) => {
                            const sel = offerTileIds.includes(t.id);
                            const isMort = Boolean(publicState.tiles[t.id]?.mortgaged);
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() =>
                                  setOfferTileIds((prev) =>
                                    sel ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                                  )
                                }
                                className={`rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold ${
                                  sel
                                    ? "border-sage-500 bg-sage-500 text-white"
                                    : "border-oat-300 bg-white text-espresso"
                                }`}
                              >
                                {t.shortName}
                                {isMort ? " (Mort)" : ""}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Request Section */}
                    <div className="rounded-2xl bg-oat-100 p-3">
                      <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-black uppercase text-espresso-muted">
                        <span>3. You Request from {partnerPlayer?.displayName ?? "Rival"}</span>
                        <span className="font-mono text-terracotta-700">
                          Cash: ${requestCash}
                        </span>
                      </div>
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {[0, 50, 100, 200].map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() =>
                              setRequestCash(
                                delta === 0
                                  ? 0
                                  : Math.min(partnerPlayer?.cash ?? 0, requestCash + delta)
                              )
                            }
                            className="rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-espresso shadow-sm"
                          >
                            {delta === 0 ? "Clear" : `+$${delta}`}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {partnerTradableTiles.length === 0 ? (
                          <span className="text-[11px] font-semibold text-espresso-muted">
                            Partner has no tradable deeds
                          </span>
                        ) : (
                          partnerTradableTiles.map((t) => {
                            const sel = requestTileIds.includes(t.id);
                            const isMort = Boolean(publicState.tiles[t.id]?.mortgaged);
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() =>
                                  setRequestTileIds((prev) =>
                                    sel ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                                  )
                                }
                                className={`rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold ${
                                  sel
                                    ? "border-amberwarm-600 bg-amberwarm-400 text-espresso"
                                    : "border-oat-300 bg-white text-espresso"
                                }`}
                              >
                                {t.shortName}
                                {isMort ? " (Mort)" : ""}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={
                        offerCash === 0 &&
                        offerTileIds.length === 0 &&
                        requestCash === 0 &&
                        requestTileIds.length === 0
                      }
                      onClick={handleSubmitTrade}
                      className="w-full rounded-2xl bg-sage-500 py-3.5 font-display text-sm font-black uppercase text-white shadow-lg active:scale-[0.98] disabled:bg-oat-300 disabled:text-espresso-muted"
                    >
                      Send Trade Offer
                    </button>
                  </div>
                ) : (
                  <p className="py-3 text-center text-xs font-bold text-espresso-soft">
                    Trades can be proposed on your turn before rolling or before ending your turn.
                  </p>
                )}
              </section>
            )}
          </div>
        </TvControllerShell>
      </>
    );
  }

  const tradeDesk = (
    <div
      data-tour="gp-trade"
      ref={tradeRef}
      className="rounded-3xl border border-oat-300 bg-oat-50 p-3 shadow-sm short:rounded-2xl short:p-2"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-espresso">
          <ArrowRightLeft className="h-3.5 w-3.5 text-amberwarm-600" />
          Boulevard Trade Desk
        </h3>
        {privateState?.canProposeTrade && activeRivals.length > 0 && (
          <button
            type="button"
            onClick={() => setTradeOpen((v) => !v)}
            className="rounded-xl bg-espresso px-2.5 py-1 text-[10.5px] font-extrabold text-amberwarm-100 hover:brightness-110"
          >
            {tradeOpen ? "Close" : "New Offer"}
          </button>
        )}
      </div>

      {/* Active Trade Banner */}
      {publicState.activeTrade ? (
        <div className="space-y-2 rounded-2xl border-2 border-amberwarm-400 bg-amberwarm-100/70 p-2.5 text-xs">
          <div className="font-extrabold text-espresso">
            {publicState.players.find(
              (p) => p.userId === publicState.activeTrade?.fromUserId
            )?.displayName ?? "Tycoon"}{" "}
            ⇄{" "}
            {publicState.players.find(
              (p) => p.userId === publicState.activeTrade?.toUserId
            )?.displayName ?? "Tycoon"}
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl bg-white p-1.5">
              <div className="text-[9.5px] font-extrabold uppercase text-espresso-muted">
                Offers
              </div>
              {publicState.activeTrade.offerCash > 0 && (
                <div className="font-bold text-sage-700">
                  +${publicState.activeTrade.offerCash} Cash
                </div>
              )}
              {publicState.activeTrade.offerTileIds.map((id) => (
                <div key={id} className="truncate font-bold text-espresso">
                  • {getTileById(id).shortName}
                  {publicState.tiles[id]?.mortgaged && (
                    <span className="ml-1 text-[9.5px] font-extrabold text-terracotta-700">
                      (Mortgaged)
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-white p-1.5">
              <div className="text-[9.5px] font-extrabold uppercase text-espresso-muted">
                Requests
              </div>
              {publicState.activeTrade.requestCash > 0 && (
                <div className="font-bold text-terracotta-700">
                  +${publicState.activeTrade.requestCash} Cash
                </div>
              )}
              {publicState.activeTrade.requestTileIds.map((id) => (
                <div key={id} className="truncate font-bold text-espresso">
                  • {getTileById(id).shortName}
                  {publicState.tiles[id]?.mortgaged && (
                    <span className="ml-1 text-[9.5px] font-extrabold text-terracotta-700">
                      (Mortgaged)
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {privateState?.canRespondTrade && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  sendAction({
                    type: "RESPOND_TRADE",
                    tradeId: publicState.activeTrade!.id,
                    accept: true,
                  })
                }
                className="flex-1 rounded-xl bg-sage-500 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700"
              >
                Accept Deal
              </button>
              <button
                type="button"
                onClick={() =>
                  sendAction({
                    type: "RESPOND_TRADE",
                    tradeId: publicState.activeTrade!.id,
                    accept: false,
                  })
                }
                className="flex-1 rounded-xl bg-terracotta-500 py-1.5 text-xs font-extrabold text-white hover:bg-terracotta-700"
              >
                Decline
              </button>
            </div>
          )}

          {privateState?.canCancelTrade && (
            <button
              type="button"
              onClick={() =>
                sendAction({
                  type: "CANCEL_TRADE",
                  tradeId: publicState.activeTrade!.id,
                })
              }
              className="w-full rounded-xl bg-oat-200 py-1.5 text-xs font-extrabold text-espresso hover:bg-oat-300"
            >
              Cancel Offer
            </button>
          )}
        </div>
      ) : tradeOpen && privateState?.canProposeTrade && myPlayer ? (
        <div className="space-y-2 rounded-2xl border border-oat-300 bg-white p-2.5 text-xs">
          {/* Pick Partner */}
          <div className="flex flex-wrap gap-1">
            {activeRivals.map((r) => (
              <button
                key={r.userId}
                type="button"
                onClick={() => {
                  setTradePartnerId(r.userId);
                  setRequestTileIds([]);
                  setRequestCash(0);
                }}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold transition ${
                  tradePartnerId === r.userId
                    ? "bg-espresso text-amberwarm-100"
                    : "bg-oat-100 text-espresso hover:bg-oat-200"
                }`}
              >
                {r.displayName} (${r.cash})
              </button>
            ))}
          </div>

          {/* You Give */}
          <div className="rounded-xl bg-oat-50 p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] font-extrabold uppercase text-espresso-muted">
              <span>You Offer</span>
              <span>Cash: ${offerCash}</span>
            </div>
            <div className="mb-1.5 flex items-center gap-1">
              {[0, 50, 100, 200].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() =>
                    setOfferCash(
                      delta === 0
                        ? 0
                        : Math.min(myPlayer.cash, offerCash + delta)
                    )
                  }
                  className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-espresso shadow-sm hover:bg-amberwarm-100"
                >
                  {delta === 0 ? "Clear" : `+${delta}`}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {myTradableTiles.length === 0 ? (
                <span className="text-[10.5px] text-espresso-muted">
                  No tradable deeds
                </span>
              ) : (
                myTradableTiles.map((t) => {
                  const sel = offerTileIds.includes(t.id);
                  const isMort = Boolean(publicState.tiles[t.id]?.mortgaged);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setOfferTileIds((prev) =>
                          sel ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                        )
                      }
                      className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold ${
                        sel
                          ? "border-sage-500 bg-sage-500 text-white"
                          : "border-oat-300 bg-white text-espresso"
                      }`}
                    >
                      {t.shortName}
                      {isMort ? " (Mort)" : ""}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* You Request */}
          <div className="rounded-xl bg-oat-50 p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] font-extrabold uppercase text-espresso-muted">
              <span>You Request from {partnerPlayer?.displayName ?? "Rival"}</span>
              <span>Cash: ${requestCash}</span>
            </div>
            <div className="mb-1.5 flex items-center gap-1">
              {[0, 50, 100, 200].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() =>
                    setRequestCash(
                      delta === 0
                        ? 0
                        : Math.min(partnerPlayer?.cash ?? 0, requestCash + delta)
                    )
                  }
                  className="rounded-lg bg-white px-2 py-0.5 text-[10px] font-bold text-espresso shadow-sm hover:bg-amberwarm-100"
                >
                  {delta === 0 ? "Clear" : `+${delta}`}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {partnerTradableTiles.length === 0 ? (
                <span className="text-[10.5px] text-espresso-muted">
                  Partner has no tradable deeds
                </span>
              ) : (
                partnerTradableTiles.map((t) => {
                  const sel = requestTileIds.includes(t.id);
                  const isMort = Boolean(publicState.tiles[t.id]?.mortgaged);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setRequestTileIds((prev) =>
                          sel ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                        )
                      }
                      className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold ${
                        sel
                          ? "border-amberwarm-600 bg-amberwarm-400 text-espresso"
                          : "border-oat-300 bg-white text-espresso"
                      }`}
                    >
                      {t.shortName}
                      {isMort ? " (Mort)" : ""}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={
              offerCash === 0 &&
              offerTileIds.length === 0 &&
              requestCash === 0 &&
              requestTileIds.length === 0
            }
            onClick={handleSubmitTrade}
            className="w-full rounded-2xl bg-sage-500 py-2 font-display text-xs font-bold text-white shadow-sm hover:bg-sage-700 disabled:bg-oat-300 disabled:text-espresso-muted"
          >
            Send 1-Click Trade Offer
          </button>
        </div>
      ) : (
        <p className="text-[11px] font-semibold text-espresso-soft">
          {privateState?.canProposeTrade
            ? "Tap New Offer on your turn to swap deeds or buy out a missing district piece!"
            : "Trades can be proposed before rolling or before ending your turn."}
        </p>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-oat-200 text-espresso">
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

      {/* ================= COZY BOULEVARD TOOLBAR ================= */}
      <header data-game="grand-promenade" className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-oat-300 bg-gradient-to-r from-[#3B2B26] via-[#4D3830] to-[#3B2B26] px-3 py-2 text-oat-50 shadow-md short:flex-nowrap short:gap-1 short:px-2 short:py-1">
        {/* Left: Brand & Goal */}
        <div className="flex min-w-0 items-center gap-1.5">
          <GameStamp slug="grand-promenade" />
          <span className="truncate font-display text-sm font-bold tracking-tight text-amberwarm-100 sm:text-base short:text-xs">
            Rent King
          </span>
          <span className="hidden whitespace-nowrap rounded-full border border-amberwarm-400/40 bg-amberwarm-400/15 px-2 py-0.5 text-[10px] font-extrabold text-amberwarm-100 md:inline-flex short:hidden">
            {publicState.config.mode === "classic" ? "Classic" : "Quick"} · Goal $
            {publicState.config.targetNetWorth.toLocaleString()}
          </span>
          <span className="whitespace-nowrap rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-extrabold text-oat-100 short:px-1.5 short:text-[9.5px]">
            Rd {publicState.round}/{publicState.config.maxRounds}
          </span>
        </div>

        {/* Center: My Treasury Quick Pill */}
        {myPlayer && !isSpectator && (
          <div className="hidden items-center gap-1.5 rounded-xl border border-white/15 bg-black/25 px-2.5 py-1 text-[11px] font-extrabold sm:flex short:flex short:px-2 short:py-0.5 short:text-[10px]">
            <Coins className="h-3.5 w-3.5 text-amberwarm-400" />
            <span className="text-amberwarm-100">${myPlayer.cash.toLocaleString()}</span>
            <span className="text-oat-300/70">|</span>
            <span className="text-sage-100">
              NW ${myPlayer.netWorth.toLocaleString()}
            </span>
          </div>
        )}

        {/* Right: Clock & Utility Controls */}
        <div className="flex shrink-0 items-center gap-1">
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

          {myPlayer?.isAfk && !isSpectator && !isFinished && (
            <button
              type="button"
              onClick={() => roomRef.current?.send("game.imBack")}
              className="rounded-xl bg-amberwarm-400 px-2 py-1 text-[10px] font-black text-espresso"
            >
              I&apos;m Back
            </button>
          )}

          {tvMode && isFinished && !showVictoryModal && (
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
              title="Rent King Rules"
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
              title="Boulevard Chat"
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

      {/* Action Notice Toast */}
      {actionToast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-2xl border border-amberwarm-400 bg-espresso/95 px-4 py-2 text-xs font-extrabold text-amberwarm-100 shadow-cozy">
          {actionToast}
        </div>
      )}

      {/* ================= MAIN RESPONSIVE WORKSPACE ================= */}
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-oat-100 via-oat-100 to-oat-200 p-2.5 lg:flex-row lg:overflow-hidden lg:p-3 short:flex-row short:gap-2 short:overflow-hidden short:p-1.5">
        {/* LEFT / CENTER STAGE: 24-Space Interactive Sunlit Boulevard Board */}
        <section className="flex shrink-0 flex-col items-center justify-center gap-2 lg:min-h-0 lg:flex-1 short:h-full short:w-auto">
          <div
            data-tour="gp-board"
            className={
              tvMode
                ? "aspect-square h-full max-h-[calc(100dvh-116px)] w-auto max-w-full"
                : "aspect-square w-full max-w-[380px] sm:max-w-[540px] lg:h-full lg:max-h-[calc(100dvh-84px)] lg:w-auto lg:max-w-full short:h-full short:w-auto short:max-w-[calc(100dvh-56px)]"
            }
          >
            <GrandPromenadeBoardSvg
              publicState={publicState}
              selectedTileId={selectedTileId}
              buildableTileIds={buildableSet}
              myUserId={myUserId}
              onSelectTile={(tid) => {
                soundEngine.playBrushClick();
                setSelectedTileId((prev) => (prev === tid ? null : tid));
              }}
            />
          </div>
          {!tvMode && (
            <p className="text-xs font-semibold text-espresso-soft lg:hidden short:hidden">Tap any space to see its details.</p>
          )}
        </section>

        {/* RIGHT COMMAND COLUMN: Actions, Players, Deeds, Trade & Chronicle */}
        <aside className="flex w-full min-w-0 shrink-0 flex-col gap-2.5 lg:min-h-0 lg:w-[390px] lg:overflow-y-auto xl:w-[420px] short:min-h-0 short:flex-1 short:gap-1.5 short:overflow-y-auto">
          {publicState.activeTrade && tradeDesk}
          {/* 1. ACTIVE TURN & PHASE ACTION DOCK */}
          <div
            data-tour="gp-actions"
            className="rounded-3xl border-2 border-oat-300 bg-oat-50 p-3 shadow-sm short:rounded-2xl short:p-2"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Dices className="h-4 w-4 shrink-0 text-amberwarm-600" />
                <span className="truncate font-display text-sm font-bold text-espresso short:text-xs">
                  {isFinished
                    ? "Match Complete"
                    : publicState.phase === "AUCTION"
                      ? "Sealed-Bid Auction"
                      : publicState.phase === "EVENT_CHOICE"
                        ? publicState.pendingEvent?.deck === "gazette"
                          ? "Sunlit Gazette"
                          : "Town Chest"
                        : publicState.phase === "DEBT_SETTLEMENT"
                          ? "Debt Settlement"
                          : privateState?.isMyTurn
                            ? "Your Turn"
                            : `${activePlayer?.displayName ?? "Tycoon"}'s Turn`}
                </span>
              </div>
              {publicState.lastDice && (
                <span className="shrink-0 rounded-xl bg-oat-200 px-2 py-0.5 font-mono text-[11px] font-black text-espresso">
                  🎲 {publicState.lastDice[0]} + {publicState.lastDice[1]}
                </span>
              )}
            </div>

            {/* Phase A: ROLL_OR_JAIL */}
            {publicState.phase === "ROLL_OR_JAIL" && (
              <div className="space-y-2">
                {privateState?.canRoll ? (
                  <>
                    {myPlayer?.inJail && (
                      <p className="rounded-xl bg-terracotta-100/80 px-2.5 py-1.5 text-xs font-bold text-terracotta-700">
                        In Cozy Jail (Try {myPlayer.jailTurns + 1}/3) — roll doubles for free escape, pay ${JAIL_BAIL_COST} bail, or use an Escape Pass!
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => sendAction({ type: "ROLL_DICE" })}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-2.5 font-display text-sm font-bold text-white shadow-sm transition hover:bg-sage-700 short:py-1.5 short:text-xs"
                      >
                        <Dices className="h-4 w-4" />
                        {myPlayer?.inJail ? "Roll for Doubles" : "Roll 2d6"}
                      </button>
                      {privateState.canPayBail && (
                        <button
                          type="button"
                          onClick={() => sendAction({ type: "PAY_BAIL" })}
                          className="inline-flex items-center gap-1 rounded-2xl bg-amberwarm-400 px-3 py-2 text-xs font-extrabold text-espresso hover:brightness-95 short:py-1.5"
                        >
                          Pay ${JAIL_BAIL_COST} Bail
                        </button>
                      )}
                      {privateState.canUseEscapePass && (
                        <button
                          type="button"
                          onClick={() => sendAction({ type: "USE_ESCAPE_PASS" })}
                          className="inline-flex items-center gap-1 rounded-2xl bg-espresso px-3 py-2 text-xs font-extrabold text-amberwarm-100 hover:brightness-110 short:py-1.5"
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Escape Pass
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs font-semibold text-espresso-soft">
                    Waiting for {activePlayer?.displayName ?? "Tycoon"} to roll along Sunlit Boulevard...
                  </p>
                )}
              </div>
            )}

            {/* Phase B: BUY_OR_AUCTION */}
            {publicState.phase === "BUY_OR_AUCTION" && landingTile && (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-2xl border border-oat-300 bg-white px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-espresso">
                      {landingTile.name}
                    </div>
                    <div className="text-[11px] font-semibold text-espresso-soft">
                      {landingTile.district
                        ? DISTRICT_META[landingTile.district].name
                        : landingTile.subtitle}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-amberwarm-100 px-2.5 py-1 font-mono text-sm font-black text-amberwarm-600">
                    ${landingTile.price}
                  </span>
                </div>
                {privateState?.canDeclineLandingTile ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!privateState.canBuyLandingTile}
                      onClick={() => sendAction({ type: "BUY_PROPERTY" })}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-sage-500 px-3.5 py-2 font-display text-xs font-bold text-white shadow-sm hover:bg-sage-700 disabled:bg-oat-300 disabled:text-espresso-muted"
                    >
                      <Check className="h-4 w-4" /> Buy (${landingTile.price})
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "START_AUCTION" })}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-amberwarm-400 px-3.5 py-2 font-display text-xs font-extrabold text-espresso shadow-sm hover:brightness-95"
                    >
                      <Gavel className="h-4 w-4" /> Send to Auction
                    </button>
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-espresso-soft">
                    {activePlayer?.displayName} is deciding whether to buy {landingTile.name} or open a Sealed Auction...
                  </p>
                )}
              </div>
            )}

            {/* Phase C: Simultaneous SEALED-BID AUCTION */}
            {publicState.phase === "AUCTION" && publicState.auction && auctionTile && (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-2xl border border-amberwarm-400/70 bg-amberwarm-100/70 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-espresso">
                      Auction: {auctionTile.name}
                    </div>
                    <div className="text-[11px] font-semibold text-espresso-soft">
                      List ${auctionTile.price} · Sealed bids ({publicState.auction.submittedBidderIds.length}/{publicState.auction.eligibleBidderIds.length} locked)
                    </div>
                  </div>
                  <Gavel className="h-5 w-5 shrink-0 text-amberwarm-600" />
                </div>

                {privateState?.canSubmitAuctionBid && myPlayer ? (
                  (() => {
                    const canBidNonZero = myPlayer.cash >= MIN_AUCTION_BID;
                    const effectiveBid = !canBidNonZero
                      ? 0
                      : bidInput > 0 && bidInput < MIN_AUCTION_BID
                        ? MIN_AUCTION_BID
                        : Math.min(myPlayer.cash, bidInput);
                    return (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[0, 0.5, 0.75, 1.0].map((mult) => {
                            const disabledPreset = mult > 0 && !canBidNonZero;
                            const rawVal =
                              mult === 0 || !canBidNonZero
                                ? 0
                                : Math.min(
                                    myPlayer.cash,
                                    Math.max(
                                      MIN_AUCTION_BID,
                                      Math.round(((auctionTile.price ?? 100) * mult) / 10) * 10
                                    )
                                  );
                            return (
                              <button
                                key={mult}
                                type="button"
                                disabled={disabledPreset}
                                onClick={() => setBidInput(rawVal)}
                                className={`rounded-xl px-2 py-1 text-[11px] font-extrabold transition disabled:opacity-40 ${
                                  effectiveBid === rawVal && !disabledPreset
                                    ? "bg-espresso text-amberwarm-100"
                                    : "bg-oat-200 text-espresso hover:bg-oat-300"
                                }`}
                              >
                                {mult === 0 ? "Pass ($0)" : `$${rawVal}`}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={canBidNonZero ? myPlayer.cash : 0}
                            step={10}
                            disabled={!canBidNonZero}
                            value={canBidNonZero ? bidInput : 0}
                            onChange={(e) =>
                              setBidInput(
                                Math.max(0, Math.min(myPlayer.cash, Number(e.target.value) || 0))
                              )
                            }
                            aria-label="Sealed bid amount"
                            className="w-24 rounded-xl border border-oat-300 bg-white px-2.5 py-1.5 font-mono text-xs font-black text-espresso outline-none focus:border-amberwarm-600 disabled:bg-oat-100 disabled:text-espresso-muted"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              sendAction({
                                type: "SUBMIT_BID",
                                amount: effectiveBid,
                              })
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-sage-500 px-3 py-2 font-display text-xs font-bold text-white shadow-sm hover:bg-sage-700"
                          >
                            <Gavel className="h-3.5 w-3.5" />
                            {effectiveBid === 0
                              ? "Lock Pass ($0)"
                              : `Lock Bid $${effectiveBid}`}
                          </button>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="rounded-xl bg-oat-200/80 px-3 py-2 text-xs font-bold text-espresso">
                    {privateState?.myAuctionBid !== null && privateState?.myAuctionBid !== undefined
                      ? `Your sealed bid ($${privateState.myAuctionBid}) is locked — waiting for rivals...`
                      : "Waiting for eligible tycoons to seal their bids..."}
                  </div>
                )}
              </div>
            )}

            {/* Phase D: GAZETTE / TOWN CHEST 2-CHOICE EVENT */}
            {publicState.phase === "EVENT_CHOICE" && publicState.pendingEvent && (
              <div className="space-y-2">
                <div className="rounded-2xl border border-amberwarm-400/70 bg-amberwarm-100/70 p-2.5">
                  <div className="font-display text-sm font-bold text-espresso">
                    {publicState.pendingEvent.title}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-espresso-soft">
                    {publicState.pendingEvent.flavor}
                  </p>
                </div>
                {privateState?.canChooseEvent ? (
                  <div className="grid gap-1.5">
                    {publicState.pendingEvent.choices.map((ch, idx) => (
                      <button
                        key={ch.label}
                        type="button"
                        onClick={() =>
                          sendAction({
                            type: "CHOOSE_EVENT_OPTION",
                            choiceIndex: idx as 0 | 1,
                          })
                        }
                        className="rounded-2xl border-2 border-sage-300 bg-white px-3 py-2 text-left transition hover:border-sage-500 hover:bg-sage-100/70"
                      >
                        <div className="text-xs font-extrabold text-espresso">
                          {idx === 0 ? "A." : "B."} {ch.label}
                        </div>
                        <div className="text-[11px] font-semibold text-espresso-soft">
                          {ch.detail}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-espresso-soft">
                    {activePlayer?.displayName} is choosing between the two event options...
                  </p>
                )}
              </div>
            )}

            {/* Phase E: DEBT_SETTLEMENT */}
            {publicState.phase === "DEBT_SETTLEMENT" && publicState.pendingDebt && (
              <div className="space-y-2">
                <div className="flex items-start gap-2 rounded-2xl border border-terracotta-500/50 bg-terracotta-100/80 p-2.5 text-xs font-bold text-terracotta-700">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div>
                      Debt Due: ${publicState.pendingDebt.amount} ({publicState.pendingDebt.reason})
                    </div>
                    <div className="mt-0.5 font-semibold">
                      Sell Shops or Mortgage deeds below until you hold enough cash.
                    </div>
                  </div>
                </div>
                {privateState?.canDeclareBankruptcy && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!privateState.canPayDebt}
                      onClick={() => sendAction({ type: "PAY_DEBT" })}
                      className="flex-1 rounded-2xl bg-sage-500 px-3 py-2 text-xs font-extrabold text-white hover:bg-sage-700 disabled:bg-oat-300 disabled:text-espresso-muted"
                    >
                      Pay ${publicState.pendingDebt.amount} Debt
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: "DECLARE_BANKRUPTCY" })}
                      className="rounded-2xl bg-terracotta-500 px-3 py-2 text-xs font-extrabold text-white hover:bg-terracotta-700"
                    >
                      Declare Bankruptcy
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Phase F: TURN_END_MANAGE */}
            {publicState.phase === "TURN_END_MANAGE" && (
              <div className="space-y-2">
                {privateState?.isMyTurn ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {privateState.canRoll && publicState.hasExtraRoll ? (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: "ROLL_DICE" })}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-amberwarm-400 px-4 py-2 font-display text-sm font-extrabold text-espresso shadow-sm hover:brightness-95 short:py-1.5 short:text-xs"
                      >
                        <Sparkles className="h-4 w-4" /> Roll Doubles Again!
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!privateState.canEndTurn}
                        onClick={() => sendAction({ type: "END_TURN" })}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-espresso px-4 py-2 font-display text-sm font-bold text-oat-50 shadow-sm hover:brightness-110 disabled:opacity-40 short:py-1.5 short:text-xs"
                      >
                        <Check className="h-4 w-4" /> End Turn
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-espresso-soft">
                    {activePlayer?.displayName} is managing shops &amp; deeds...
                  </p>
                )}
              </div>
            )}

            {/* Phase G: FINISHED */}
            {isFinished && (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Trophy className="h-5 w-5 shrink-0 text-amberwarm-600" />
                  <div className="truncate text-xs font-extrabold text-espresso">
                    {results?.headline ?? "Boulevard Champion Crowned!"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVictoryModal(true)}
                  className="shrink-0 rounded-xl bg-espresso px-3 py-1.5 text-xs font-bold text-amberwarm-100"
                >
                  Results
                </button>
              </div>
            )}
          </div>

          {/* TILE INSPECTOR POPOVER CARD (When user taps any tile on the board) */}
          {selectedTile && (
            <div ref={inspectorRef} className="rounded-2xl border border-oat-300 bg-white p-2.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {selectedTile.district && (
                    <span
                      className="h-6 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: DISTRICT_META[selectedTile.district].color }}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-bold text-espresso">
                      {selectedTile.name}
                    </div>
                    <div className="text-[10.5px] font-semibold text-espresso-soft">
                      {selectedTile.district
                        ? `${DISTRICT_META[selectedTile.district].name} · List $${selectedTile.price}`
                        : selectedTile.subtitle ?? selectedTile.kind}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTileId(null)}
                  aria-label="Close tile inspector"
                  className="rounded-lg p-1 text-espresso-muted hover:bg-oat-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {isPurchasableTile(selectedTile) && selectedTileState && (
                <div className="mt-2 space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-oat-100 px-2 py-1 font-bold">
                    <span>
                      Owner:{" "}
                      <strong>{selectedTileOwner?.displayName ?? "Unowned (Bank)"}</strong>
                    </span>
                    <span>
                      Current Rent:{" "}
                      <strong className="text-sage-700">
                        {selectedTileState.ownerId
                          ? `$${computeTileRent(selectedTile.id, publicState.tiles, 7)}`
                          : selectedTile.rents
                            ? `$${selectedTile.rents[0]}`
                            : selectedTile.kind === "tram"
                              ? "$45 / $110"
                              : "10× / 16× Dice"}
                      </strong>
                    </span>
                  </div>

                  {selectedTile.rents && (
                    <div className="grid grid-cols-5 gap-1 text-center text-[10px]">
                      {["Base", "1 Shop", "2 Shops", "3 Shops", "Hotel"].map((lbl, idx) => (
                        <div
                          key={lbl}
                          className={`rounded-lg border px-1 py-1 ${
                            selectedTileState.shops === idx && selectedTileState.ownerId
                              ? "border-amberwarm-400 bg-amberwarm-100 font-black text-espresso"
                              : "border-oat-200 bg-oat-50 font-semibold text-espresso-soft"
                          }`}
                        >
                          <div className="text-[9px]">{lbl}</div>
                          <div>${selectedTile.rents![idx]}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Contextual quick actions if I own this tile */}
                  {selectedTileState.ownerId === myUserId && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {buildableSet.has(selectedTile.id) && (
                        <button
                          type="button"
                          onClick={() =>
                            sendAction({ type: "BUILD_SHOP", tileId: selectedTile.id })
                          }
                          className="rounded-xl bg-sage-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-sage-700"
                        >
                          Build {selectedTileState.shops === 3 ? "Hotel" : "Shop"} ($
                          {selectedTile.buildCost})
                        </button>
                      )}
                      {sellableSet.has(selectedTile.id) && (
                        <button
                          type="button"
                          onClick={() =>
                            sendAction({ type: "SELL_BUILDING", tileId: selectedTile.id })
                          }
                          className="rounded-xl bg-amberwarm-400 px-2.5 py-1 text-[11px] font-extrabold text-espresso"
                        >
                          Sell (+${getBuildingSellValue(selectedTile)})
                        </button>
                      )}
                      {mortgageableSet.has(selectedTile.id) && (
                        <button
                          type="button"
                          onClick={() =>
                            sendAction({
                              type: "MORTGAGE_PROPERTY",
                              tileId: selectedTile.id,
                            })
                          }
                          className="rounded-xl bg-terracotta-100 px-2.5 py-1 text-[11px] font-extrabold text-terracotta-700"
                        >
                          Mortgage (+${selectedTile.mortgageValue})
                        </button>
                      )}
                      {unmortgageableSet.has(selectedTile.id) && (
                        <button
                          type="button"
                          onClick={() =>
                            sendAction({
                              type: "UNMORTGAGE_PROPERTY",
                              tileId: selectedTile.id,
                            })
                          }
                          className="rounded-xl bg-sage-100 px-2.5 py-1 text-[11px] font-extrabold text-sage-700"
                        >
                          Unmortgage (-${getUnmortgageCost(selectedTile)})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. TYCOON STANDINGS */}
          <div
            data-tour="gp-players"
            className="rounded-3xl border border-oat-300 bg-oat-50 p-3 shadow-sm short:rounded-2xl short:p-2"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-espresso">
                <Crown className="h-3.5 w-3.5 text-amberwarm-600" />
                Tycoons ({publicState.players.filter((p) => !p.bankrupt).length} Active)
              </h3>
              <span className="text-[10px] font-bold text-espresso-muted">
                Goal ${publicState.config.targetNetWorth.toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
              {publicState.players.map((p) => {
                const isActive = p.userId === publicState.activePlayerId && !isFinished;
                const isMe = p.userId === myUserId;
                const colorHex = getPlayerColorMeta(p.seatIndex).hex;
                const pct = Math.min(
                  100,
                  Math.round((p.netWorth / publicState.config.targetNetWorth) * 100)
                );
                const isAutoBot = botControlledUserIds.includes(p.userId);
                const isOffline =
                  !p.userId.startsWith("bot_") &&
                  onlineUserIds.length > 0 &&
                  !onlineUserIds.includes(p.userId);

                return (
                  <div
                    key={p.userId}
                    className={`rounded-2xl border p-2 transition ${
                      p.bankrupt
                        ? "border-oat-200 bg-oat-100/60 opacity-55"
                        : isActive
                          ? "border-amberwarm-400 bg-amberwarm-100/60 shadow-sm"
                          : "border-oat-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white shadow-sm"
                          style={{ backgroundColor: colorHex }}
                        />
                        <span className="truncate text-xs font-extrabold text-espresso">
                          {p.displayName}
                          {isMe && (
                            <span className="ml-1 text-[10px] text-amberwarm-600">(You)</span>
                          )}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-black text-sage-700">
                        {p.bankrupt ? "OUT" : `$${p.cash.toLocaleString()}`}
                      </span>
                    </div>

                    {!p.bankrupt && (
                      <>
                        <div className="mt-1 flex items-center justify-between text-[10px] font-bold text-espresso-soft">
                          <span>
                            NW <strong>${p.netWorth.toLocaleString()}</strong> · {p.deedCount}{" "}
                            deeds
                          </span>
                          <span className="flex items-center gap-1">
                            {p.inJail && (
                              <span className="rounded bg-terracotta-100 px-1 text-[9px] font-black text-terracotta-700">
                                JAIL
                              </span>
                            )}
                            {p.escapePasses > 0 && (
                              <span className="rounded bg-amberwarm-100 px-1 text-[9px] font-black text-amberwarm-600">
                                🔑×{p.escapePasses}
                              </span>
                            )}
                            {isAutoBot && (
                              <span className="text-[9px] text-amberwarm-600">Bot</span>
                            )}
                            {isOffline && !isAutoBot && (
                              <span className="text-[9px] text-terracotta-500">Away</span>
                            )}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-oat-200">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: colorHex,
                            }}
                          />
                        </div>
                        {p.completeDistricts.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {p.completeDistricts.map((d) => (
                              <span
                                key={d}
                                className="rounded-md px-1.5 py-0.5 text-[9px] font-black text-white"
                                style={{ backgroundColor: DISTRICT_META[d].color }}
                              >
                                {DISTRICT_META[d].name.split(" ")[0]}
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. MY DEEDS & DISTRICT BUILDER */}
          {!tvMode && (
          <div
            data-tour="gp-deeds"
            className="rounded-3xl border border-oat-300 bg-oat-50 p-3 shadow-sm short:rounded-2xl short:p-2"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-espresso">
                <Building2 className="h-3.5 w-3.5 text-sage-700" />
                My Deeds ({myOwnedTiles.length})
              </h3>
              <span className="text-[10px] font-bold text-espresso-muted">
                Build evenly · 3 Shops + Hotel
              </span>
            </div>

            {myOwnedTiles.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-oat-300 bg-oat-100/70 px-3 py-2.5 text-center text-[11px] font-semibold text-espresso-muted">
                No deeds yet — roll to claim Sunlit Boulevard districts or snag auction bargains!
              </p>
            ) : (
              <div className="space-y-1.5">
                {myOwnedTiles.map((tile) => {
                  const st = publicState.tiles[tile.id]!;
                  const dMeta = tile.district ? DISTRICT_META[tile.district] : null;
                  const canBuild = buildableSet.has(tile.id);
                  const canSell = sellableSet.has(tile.id);
                  const canMort = mortgageableSet.has(tile.id);
                  const canUnmort = unmortgageableSet.has(tile.id);
                  const liveRent = computeTileRent(tile.id, publicState.tiles, 7);

                  return (
                    <div
                      key={tile.id}
                      className="rounded-2xl border border-oat-200 bg-white p-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedTileId(tile.id)}
                          className="flex min-w-0 items-center gap-1.5 text-left"
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-md"
                            style={{
                              backgroundColor:
                                dMeta?.color ??
                                (tile.kind === "tram" ? "#4A5568" : "#2C7A7B"),
                            }}
                          />
                          <span className="truncate font-extrabold text-espresso">
                            {tile.name}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1 text-[10px] font-bold">
                          {st.mortgaged ? (
                            <span className="rounded bg-terracotta-100 px-1.5 py-0.5 text-terracotta-700">
                              Mortgaged
                            </span>
                          ) : (
                            <span className="text-sage-700">
                              Rent ${liveRent}
                            </span>
                          )}
                          {st.shops > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amberwarm-100 px-1.5 py-0.5 text-amberwarm-600">
                              <Home className="h-2.5 w-2.5" />
                              {st.shops >= MAX_SHOPS_PER_TILE ? "Hotel" : `×${st.shops}`}
                            </span>
                          )}
                        </div>
                      </div>

                      {(canBuild || canSell || canMort || canUnmort) && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {canBuild && (
                            <button
                              type="button"
                              onClick={() =>
                                sendAction({ type: "BUILD_SHOP", tileId: tile.id })
                              }
                              className="rounded-lg bg-sage-500 px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-sage-700"
                            >
                              +{st.shops === 3 ? "Hotel" : "Shop"} (${tile.buildCost})
                            </button>
                          )}
                          {canSell && (
                            <button
                              type="button"
                              onClick={() =>
                                sendAction({ type: "SELL_BUILDING", tileId: tile.id })
                              }
                              className="rounded-lg bg-amberwarm-400 px-2 py-0.5 text-[10px] font-extrabold text-espresso"
                            >
                              Sell (+${getBuildingSellValue(tile)})
                            </button>
                          )}
                          {canMort && (
                            <button
                              type="button"
                              onClick={() =>
                                sendAction({ type: "MORTGAGE_PROPERTY", tileId: tile.id })
                              }
                              className="rounded-lg bg-terracotta-100 px-2 py-0.5 text-[10px] font-extrabold text-terracotta-700"
                            >
                              Mortgage (+${tile.mortgageValue})
                            </button>
                          )}
                          {canUnmort && (
                            <button
                              type="button"
                              onClick={() =>
                                sendAction({ type: "UNMORTGAGE_PROPERTY", tileId: tile.id })
                              }
                              className="rounded-lg bg-sage-100 px-2 py-0.5 text-[10px] font-extrabold text-sage-700"
                            >
                              Unmortgage (-${getUnmortgageCost(tile)})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {!tvMode && !publicState.activeTrade && tradeDesk}

          {/* 5. BOULEVARD CHRONICLE */}
          <div className="flex min-h-[120px] flex-1 flex-col rounded-3xl border border-oat-300 bg-oat-50 p-3 shadow-sm short:min-h-[90px] short:rounded-2xl short:p-2">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-espresso">
                Boulevard Chronicle
              </h3>
              {spectatorCount > 0 && (
                <span className="text-[10px] font-bold text-espresso-muted">
                  {spectatorCount} watching
                </span>
              )}
            </div>
            <div className="max-h-44 flex-1 space-y-1 overflow-y-auto pr-1 text-[11px] leading-snug lg:max-h-none">
              {[...publicState.log].reverse().map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-xl px-2.5 py-1 font-semibold ${
                    entry.tone === "gold"
                      ? "bg-amberwarm-100/90 text-espresso"
                      : entry.tone === "sage"
                        ? "bg-sage-100/90 text-sage-700"
                        : entry.tone === "terracotta"
                          ? "bg-terracotta-100/90 text-terracotta-700"
                          : "bg-oat-100 text-espresso-soft"
                  }`}
                >
                  {entry.text}
                </div>
              ))}
            </div>
          </div>

          {/* Compact District Color Key */}
          <div className="hidden flex-wrap gap-1 px-1 lg:flex">
            {DISTRICT_ORDER.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1 rounded-full border border-oat-300 bg-white px-2 py-0.5 text-[9.5px] font-bold text-espresso-soft"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: DISTRICT_META[d].color }}
                />
                {DISTRICT_META[d].name.split(" ")[0]} ({DISTRICT_META[d].tileIds.length})
              </span>
            ))}
          </div>
        </aside>
      </main>

      {/* ================= BOULEVARD CHAT DRAWER ================= */}
      {!tvMode && chatOpen && (
        <div className="fixed bottom-3 right-3 z-50 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy">
          <div className="flex items-center justify-between border-b border-oat-200 bg-espresso px-3.5 py-2 text-oat-50">
            <span className="font-display text-xs font-bold">Boulevard Table Chat</span>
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
                Negotiate deeds or tap a cozy quick line below!
              </p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="rounded-xl bg-oat-100 px-2.5 py-1.5">
                  <span className="font-extrabold text-amberwarm-600">{m.senderName}: </span>
                  <span className="text-espresso">{m.message}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
          <div className="flex gap-1 overflow-x-auto border-t border-oat-200 bg-oat-100/80 px-2 py-1.5">
            {PROMENADE_QUICK_LINES.slice(0, 4).map((line, idx) => (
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
              placeholder="Chat with the boulevard..."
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

      {/* ================= MATCH RESULTS MODAL ================= */}
      {isFinished && showVictoryModal && results && (
        <MatchResults
          slug={"grand-promenade" as SupportedGameSlug}
          title={`${results.winningTeam} wins!`}
          summary={results.headline}
          inspectLabel="View board"
          onInspect={() => setShowVictoryModal(false)}
          rows={results.players.map((rp) => {
            const p = publicState.players.find((x) => x.userId === rp.userId);
            return {
              id: rp.userId,
              name: rp.displayName,
              winner: rp.isWinner,
              score: p?.bankrupt ? "Bankrupt" : `$${rp.score.toLocaleString()} NW`,
              detail: rp.roleLabel,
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
      {tutorialMode && !isSpectator && publicState && privateState && myPlayer && (
        <GuidedTutorialCoach
          model={buildGrandPromenadeGuide({
            phase: publicState.phase,
            isMyTurn: privateState.isMyTurn,
            round: publicState.round,
            maxRounds: publicState.config.maxRounds,
            targetNetWorth: publicState.config.targetNetWorth,
            myCash: myPlayer.cash,
            myNetWorth: myPlayer.netWorth,
            myDeedCount: myPlayer.deedCount,
            myCompleteDistrictCount: myPlayer.completeDistricts.length,
            inJail: myPlayer.inJail,
            canRoll: privateState.canRoll,
            canBuyLandingTile: privateState.canBuyLandingTile,
            canSubmitAuctionBid: privateState.canSubmitAuctionBid,
            canChooseEvent: privateState.canChooseEvent,
            canBuildAny: privateState.buildableTileIds.length > 0,
            canRespondTrade: privateState.canRespondTrade,
            canPayDebt: privateState.canPayDebt,
            hasExtraRoll: publicState.hasExtraRoll,
            hasBuiltAnyShop: myHasBuiltShop,
            hasProposedOrDoneTrade: hasDoneTrade,
          })}
          onOpenRules={onOpenTutorial}
          onExitTutorial={() => onExitGame({ finished: isFinished })}
        />
      )}
    </div>
  );
}
