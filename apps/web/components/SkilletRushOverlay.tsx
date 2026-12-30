"use client";

import { KitchenMark } from "./KitchenArt";
import { GameStamp } from "./GameStamp";

import { Dialog } from "./Dialog";
import { VoiceChatDock } from "./VoiceChatDock";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  BookOpen,
  ChefHat,
  Clock,
  Hand,
  Megaphone,
  MessageCircle,
  Send,
  SendHorizontal,
  Star,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from "lucide-react";
import type { GameResultSummary } from "@tablefolk/game-engine";
import {
  DASH_COOLDOWN_MS,
  SKILLET_INGREDIENTS,
  SKILLET_QUICK_LINES,
  SKILLET_ROLE_IDS,
  SKILLET_ROLE_META,
  SKILLET_SHOUT_KEYS,
  SKILLET_SHOUT_TEXT,
  type SkilletClientAction,
  type SkilletColorId,
  type SkilletEvent,
  type SkilletOrder,
  type SkilletPrivateState,
  type SkilletPublicState,
  type SkilletRoleId,
  type SkilletShoutKey,
} from "@tablefolk/game-skillet-rush";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import { buildSkilletRushGuide } from "@/lib/guides/skillet-rush";
import { soundEngine, type SfxKey } from "@/lib/sound";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { MatchCountdownOverlay } from "./MatchCountdownOverlay";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
import {
  MobileGamePad,
  type MobilePadAction,
  type MobilePadMode,
} from "./MobileGamePad";
import { SkilletRushCanvas, type SkilletLocalPose } from "./SkilletRushCanvas";
import { FpsQuickButton } from "./FpsControls";

interface SkilletRushOverlayProps {
  gameRoomId: string;
  myUserId: string;
  tutorialMode?: boolean;
  speakingUserIds?: ReadonlySet<string>;
  onVoiceChannelChange?: (
    channel: { id: string; label: string; teamOnly?: boolean } | null
  ) => void;
  onExitGame: (info?: { finished?: boolean; notice?: string }) => void;
  onOpenTutorial: () => void;
}

const CLAIM_PILL_COLOR: Record<SkilletColorId, string> = {
  terracotta: "bg-[#a93b30] text-white",
  ocean: "bg-[#275b91] text-white",
  sage: "bg-[#256041] text-white",
  honey: "bg-[#8e5007] text-white",
};

interface GameChatEntry {
  id: string;
  senderUserId: string;
  senderName: string;
  message: string;
  createdAt: string;
}

function formatClock(ms: number): string {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const SHORT_SHOUTS: Record<SkilletShoutKey, string> = {
  need_plate: "Plate", fire_help: "Fire!", toss_here: "Toss",
  wash_up: "Wash", order_up: "Ready", behind: "Behind",
};

const SKILLET_SFX_PRELOAD: readonly SfxKey[] = [
  "countdownTick",
  "countdownGo",
  "knifeChop",
  "panSizzle",
  "potBubble",
  "dishWash",
  "ovenDing",
  "orderBell",
  "fireCrackle",
  "extinguisherSpray",
  "wrongBuzz",
  "itemPickup",
  "itemDrop",
  "itemThrow",
  "dashWhoosh",
  "trashDrop",
  "plateSnap",
  "gavel",
  "victory",
  "defeat",
];

function OrderTicketCard({
  order,
  isLeftmost,
  streak,
  myUserId,
  onToggleClaim,
}: {
  order: SkilletOrder;
  isLeftmost: boolean;
  streak: number;
  myUserId: string;
  onToggleClaim?: (orderId: string) => void;
}) {
  const ratio = Math.max(0, Math.min(1, order.remainingMs / Math.max(1, order.totalMs)));
  const seconds = Math.ceil(order.remainingMs / 1000);
  const claimedByMe = order.claimedByUserId === myUserId;
  const action = claimedByMe ? "Release my order"
    : order.claimedByName ? "Take over from " + order.claimedByName : "Claim order";
  const steps = order.requiredIngredients.map(ing => {
    const meta = SKILLET_INGREDIENTS[ing.ingredientId];
    const chop = ing.state === "chopped" || (ing.state === "cooked" && meta.needsChop);
    const cook = ing.state === "cooked";
    const instruction = cook ? meta.cookVerb.toLowerCase() : "";
    const prep = [chop && "chop", instruction].filter(Boolean).join(" then ");
    return { meta, chop, cook, label: prep ? `${prep} ${meta.name}` : meta.name };
  });
  const recipe = steps.map(step => step.label).join(", ") + (order.requiresBake ? ", then bake" : "");
  return (
    <button type="button" className="rush-ticket"
      data-priority={order.isVip ? "vip" : isLeftmost ? "first" : "normal"}
      data-time={ratio <= .25 ? "urgent" : ratio <= .5 ? "soon" : "fresh"}
      disabled={!onToggleClaim}
      aria-pressed={claimedByMe}
      aria-label={`${order.recipeName}. ${recipe}. ${seconds} seconds. ${action}`}
      title={`${order.recipeName} · ${recipe}\n${action}`}
      onClick={() => onToggleClaim?.(order.orderId)}
    >
      <span className="rush-ticket-name">
        <KitchenMark symbol={order.recipeEmoji} />
        <strong>{order.recipeName}</strong>
        <time>{seconds}s</time>
      </span>
      <span className="rush-ticket-clock"><span style={{ width: `${ratio * 100}%` }} /></span>
      <span className="rush-ticket-steps">
        {steps.map(({ meta, chop, cook, label }, index) => (
          <span key={index} title={label}>
            <KitchenMark symbol={meta.emoji} />
            {chop && <KitchenMark symbol="🔪" />}
            {cook && <KitchenMark symbol="🔥" />}
          </span>
        ))}
        {order.requiresBake && <b>Oven</b>}
      </span>
      <span className="rush-ticket-footer">
        <b>{order.isVip ? "VIP ×2" : isLeftmost ? `Next ×${streak + 1}` : `$${order.baseTips}`}</b>
        {order.claimedByName ? (
          <span className={order.claimedByColor ? CLAIM_PILL_COLOR[order.claimedByColor] : "bg-espresso text-white"}>
            {claimedByMe ? "✓ Mine" : `✓ ${order.claimedByName.split(" ")[0]!.slice(0, 9)}`}
          </span>
        ) : onToggleClaim ? <span>+ Claim</span> : null}
      </span>
    </button>
  );
}

export function SkilletRushOverlay({
  gameRoomId,
  myUserId,
  tutorialMode = false,
  speakingUserIds,
  onVoiceChannelChange,
  onExitGame,
  onOpenTutorial,
}: SkilletRushOverlayProps) {
  const roomRef = useRef<Room | null>(null);
  const [pub, setPub] = useState<SkilletPublicState | null>(null);
  const [priv, setPriv] = useState<SkilletPrivateState | null>(null);
  const [isSpectator, setIsSpectator] = useState(false);
  const [results, setResults] = useState<GameResultSummary | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [matchSeq, setMatchSeq] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [rematchStatus, setRematchStatus] = useState<{ votes: string[]; needed: number }>({
    votes: [],
    needed: 1,
  });

  // Chat & mobile pad state
  const [showBothKitchens, setShowBothKitchens] = useState(false);
  const [choosingRole, setChoosingRole] = useState(false);
  const [shoutPickerOpen, setShoutPickerOpen] = useState(false);
  const [padMode, setPadMode] = useState<MobilePadMode>("desktop");
  const [chopHeld, setChopHeld] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GameChatEntry[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [unreadChat, setUnreadChat] = useState(0);

  // Mobile thumbstick vector & native-FPS local prediction refs
  const joyVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const localInputRef = useRef<{ moveX: number; moveY: number }>({ moveX: 0, moveY: 0 });
  const localPoseRef = useRef<SkilletLocalPose>({ x: null, y: null, latestSentSeq: 0 });
  const inputSeqRef = useRef(0);

  // Keyboard held state + 20Hz input throttle refs
  const keysRef = useRef<Set<string>>(new Set());
  const holdActionBtnRef = useRef(false);
  const lastSentInputRef = useRef<{
    moveX: number;
    moveY: number;
    holdingAction: boolean;
    x: number | null;
    y: number | null;
  }>({
    moveX: 0,
    moveY: 0,
    holdingAction: false,
    x: null,
    y: null,
  });
  const pendingInputRef = useRef<{ moveX: number; moveY: number; holdingAction: boolean }>({
    moveX: 0,
    moveY: 0,
    holdingAction: false,
  });
  const lastInputSendAtRef = useRef(0);
  const inputThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forceFlushInputRef = useRef<(() => void) | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const myUserIdRef = useRef(myUserId);
  myUserIdRef.current = myUserId;
  const latestStateRef = useRef<{
    pub: SkilletPublicState | null;
    priv: SkilletPrivateState | null;
    isSpectator: boolean;
  }>({ pub: null, priv: null, isSpectator: false });
  const preloadedSfxRef = useRef(false);
  const lastWorkSfxAtRef = useRef<{ chop: number; wash: number; spray: number }>({
    chop: 0,
    wash: 0,
    spray: 0,
  });
  const chopBeatRef = useRef(0);
  const prevDishesWashedRef = useRef<number | null>(null);
  const prevTileCookSnapRef = useRef<
    Map<string, { cookProgress: number; baked: boolean; contentsLen: number }>
  >(new Map());
  const hasTileSnapRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => soundEngine.subscribe(() => setMuted(soundEngine.isMuted())), []);

  useEffect(() => {
    if (chatOpen) chatEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [chatOpen, chatMessages.length]);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  const wrongSideMessage = "Ping a station on your side of the kitchen.";
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const sendAction = useCallback((action: SkilletClientAction) => {
    if (!preloadedSfxRef.current) {
      preloadedSfxRef.current = true;
      soundEngine.preload(SKILLET_SFX_PRELOAD);
    }

    const { pub: curPub, priv: curPriv, isSpectator: curSpec } = latestStateRef.current;
    if (!curSpec && curPub?.phase === "SHIFT") {
      const curChef = curPub.chefs.find((c) => c.userId === myUserIdRef.current) ?? null;
      const curTarget =
        curPriv?.targetTile
          ? curPub.tiles[curPriv.targetTile.y * curPub.width + curPriv.targetTile.x] ?? null
          : null;

      if (curChef && action.type === "DASH" && curChef.dashCooldownMs <= 0) {
        soundEngine.playDashWhoosh();
      } else if (curChef && action.type === "ACTION_TAP") {
        const curHeld = curChef.held;
        const willThrow =
          curHeld?.kind === "ingredient" &&
          (curHeld.state === "raw" || curHeld.state === "chopped");
        if (!willThrow && curTarget) {
          const now = performance.now();
          if (curHeld?.kind === "extinguisher" && curTarget.onFire) {
            lastWorkSfxAtRef.current.spray = now;
            soundEngine.playExtinguisherSpray();
          } else if (
            !curHeld &&
            curTarget.kind === "chop_board" &&
            curTarget.item?.kind === "ingredient" &&
            curTarget.item.state === "raw" &&
            SKILLET_INGREDIENTS[curTarget.item.ingredientId].needsChop
          ) {
            lastWorkSfxAtRef.current.chop = now;
            chopBeatRef.current = (chopBeatRef.current % 3) + 1;
            soundEngine.playKnifeChop(chopBeatRef.current);
          } else if (
            !curHeld &&
            curTarget.kind === "sink" &&
            (curTarget.dirtyPlatesQueued ?? 0) > 0
          ) {
            lastWorkSfxAtRef.current.wash = now;
            soundEngine.playDishWash();
          }
        }
      } else if (curChef && action.type === "INTERACT" && curTarget) {
        const curHeld = curChef.held;
        if (curTarget.kind === "serve") {
          // Served / wrong dish events provide exact audio cues.
        } else if (curTarget.kind === "trash") {
          const canDump =
            curHeld?.kind === "ingredient" ||
            (curHeld?.kind === "plate" &&
              curHeld.clean &&
              (curHeld.ingredients.length > 0 || curHeld.burned || curHeld.baked)) ||
            (curHeld?.kind === "cookware" && (curHeld.contents.length > 0 || curHeld.burned));
          if (canDump) {
            soundEngine.playTrashDrop();
          }
        } else if (curTarget.kind === "plate_return") {
          if (!curHeld && (curTarget.dirtyPlatesQueued ?? 0) > 0) {
            soundEngine.playPlateSnap();
          }
        } else if (curTarget.kind === "sink") {
          if (curHeld?.kind === "plate" && !curHeld.clean) {
            soundEngine.playItemDrop();
          } else if (!curHeld && (curTarget.cleanPlatesQueued ?? 0) > 0) {
            soundEngine.playPlateSnap();
          }
        } else if (curTarget.kind === "crate" && curTarget.crateIngredient) {
          if (!curHeld) {
            soundEngine.playItemPickup();
          } else if (
            curHeld.kind === "plate" &&
            curHeld.clean &&
            !SKILLET_INGREDIENTS[curTarget.crateIngredient].needsChop &&
            !SKILLET_INGREDIENTS[curTarget.crateIngredient].cookTool
          ) {
            soundEngine.playPlateSnap();
          }
        } else if (curTarget.kind === "oven") {
          if (!curTarget.onFire) {
            if (
              curHeld?.kind === "plate" &&
              !curTarget.item &&
              curHeld.clean &&
              !curHeld.baked &&
              !curHeld.burned &&
              curHeld.ingredients.length > 0
            ) {
              soundEngine.playItemDrop();
            } else if (!curHeld && curTarget.item) {
              soundEngine.playItemPickup();
            }
          }
        } else if (!curTarget.onFire) {
          if (curHeld && curTarget.item) {
            if (curHeld.kind === "plate" || curTarget.item.kind === "plate") {
              soundEngine.playPlateSnap();
            } else if (
              (curHeld.kind === "ingredient" && curTarget.item.kind === "cookware") ||
              (curHeld.kind === "cookware" && curTarget.item.kind === "ingredient")
            ) {
              soundEngine.playItemDrop();
            } else if (
              !(curTarget.kind === "stove" && curHeld.kind !== "cookware") &&
              !(curTarget.kind === "extinguisher_stand" && curHeld.kind !== "extinguisher")
            ) {
              soundEngine.playItemPickup();
            }
          } else if (!curHeld && curTarget.item) {
            soundEngine.playItemPickup();
          } else if (
            curHeld &&
            !curTarget.item &&
            !(curTarget.kind === "stove" && curHeld.kind !== "cookware") &&
            !(curTarget.kind === "extinguisher_stand" && curHeld.kind !== "extinguisher")
          ) {
            soundEngine.playItemDrop();
          }
        }
      }
    }

    if (
      action.type === "INTERACT" ||
      action.type === "ACTION_TAP" ||
      action.type === "DASH"
    ) {
      // Flush exact predicted chef coordinates right before discrete station actions!
      forceFlushInputRef.current?.();
    }
    roomRef.current?.send("game.action", action);
  }, []);

  // Connect to SkilletRushRoom
  useEffect(() => {
    let disposed = false;
    prevTileCookSnapRef.current.clear();
    hasTileSnapRef.current = false;
    prevDishesWashedRef.current = null;
    chopBeatRef.current = 0;
    const token = getStoredToken();
    if (!token) {
      setDisconnected(true);
      return;
    }

    const client = new ColyseusClient(WS_BASE_URL);
    client
      .joinById(gameRoomId, { token })
      .then((room) => {
        if (disposed) {
          void room.leave();
          return;
        }
        roomRef.current = room;
        setDisconnected(false);

        room.onMessage(
          "game.state",
          (payload: {
            publicState: SkilletPublicState;
            privateState: SkilletPrivateState;
            isSpectator: boolean;
            results: GameResultSummary | null;
            events?: SkilletEvent[];
          }) => {
            if (prevPhaseRef.current === "FINISHED" && payload.publicState.phase !== "FINISHED") {
              setMatchSeq((n) => n + 1);
              setRematchStatus({ votes: [], needed: 1 });
              inputSeqRef.current = 0;
              localPoseRef.current = { x: null, y: null, latestSentSeq: 0 };
              lastSentInputRef.current = {
                moveX: 0,
                moveY: 0,
                holdingAction: false,
                x: null,
                y: null,
              };
              prevTileCookSnapRef.current.clear();
              hasTileSnapRef.current = false;
              prevDishesWashedRef.current = null;
              chopBeatRef.current = 0;
            }
            prevPhaseRef.current = payload.publicState.phase;
            latestStateRef.current = {
              pub: payload.publicState,
              priv: payload.privateState,
              isSpectator: Boolean(payload.isSpectator),
            };

            setPub(payload.publicState);
            setPriv(payload.privateState);
            setIsSpectator(Boolean(payload.isSpectator));
            setResults(payload.results ?? null);

            if (payload.publicState.phase !== "SHIFT" || payload.isSpectator) {
              setChoosingRole(false);
              setShoutPickerOpen(false);
            }

            const localChef =
              payload.publicState.chefs.find((c) => c.userId === myUserIdRef.current) ?? null;
            const audioTeam =
              payload.privateState?.team ??
              localChef?.team ??
              (payload.publicState.config.mode === "versus" ? "red" : "coop");

            // Throttled continuous station work SFX for local chef (chop / wash / extinguisher spray)
            if (!payload.isSpectator && payload.publicState.phase === "SHIFT" && localChef) {
              if (localChef.workingTileKey) {
                const [wxStr, wyStr] = localChef.workingTileKey.split(",");
                const wx = Number(wxStr);
                const wy = Number(wyStr);
                const workTile =
                  Number.isInteger(wx) && Number.isInteger(wy)
                    ? payload.publicState.tiles[wy * payload.publicState.width + wx] ?? null
                    : null;
                const now = performance.now();
                if (workTile?.onFire || localChef.held?.kind === "extinguisher") {
                  if (now - lastWorkSfxAtRef.current.spray >= 290) {
                    lastWorkSfxAtRef.current.spray = now;
                    soundEngine.playExtinguisherSpray();
                  }
                } else if (workTile?.kind === "chop_board") {
                  if (now - lastWorkSfxAtRef.current.chop >= 260) {
                    lastWorkSfxAtRef.current.chop = now;
                    chopBeatRef.current = (chopBeatRef.current % 3) + 1;
                    soundEngine.playKnifeChop(chopBeatRef.current);
                  }
                } else if (workTile?.kind === "sink") {
                  if (now - lastWorkSfxAtRef.current.wash >= 360) {
                    lastWorkSfxAtRef.current.wash = now;
                    soundEngine.playDishWash();
                  }
                }
              } else {
                chopBeatRef.current = 0;
              }

              if (
                prevDishesWashedRef.current !== null &&
                localChef.dishesWashed > prevDishesWashedRef.current
              ) {
                soundEngine.playPlateSnap();
              }
              prevDishesWashedRef.current = localChef.dishesWashed;
            } else {
              chopBeatRef.current = 0;
              prevDishesWashedRef.current = localChef?.dishesWashed ?? null;
            }

            // State-diff cooking & baking transitions (ready dings + start/midpoint sizzle/bubble)
            const nextCookSnap = new Map<
              string,
              { cookProgress: number; baked: boolean; contentsLen: number }
            >();
            const canDiffCook =
              hasTileSnapRef.current && payload.publicState.phase === "SHIFT";
            for (const tile of payload.publicState.tiles) {
              if (payload.publicState.config.mode === "versus" && tile.team !== audioTeam) {
                continue;
              }
              if (
                tile.kind === "stove" &&
                tile.item?.kind === "cookware" &&
                tile.item.contents.length > 0 &&
                !tile.onFire &&
                !tile.item.burned
              ) {
                const key = `${tile.x},${tile.y}`;
                const prev = prevTileCookSnapRef.current.get(key);
                const currProg = tile.item.cookProgress;
                const currLen = tile.item.contents.length;
                if (canDiffCook) {
                  if (prev && prev.cookProgress < 1 && currProg >= 1) {
                    soundEngine.playOvenDing();
                  } else if (
                    currProg < 1 &&
                    (!prev ||
                      prev.contentsLen < currLen ||
                      (prev.cookProgress < 0.5 && currProg >= 0.5))
                  ) {
                    if (tile.item.tool === "pot") {
                      soundEngine.playPotBubble();
                    } else {
                      soundEngine.playPanSizzle(currProg);
                    }
                  }
                }
                nextCookSnap.set(key, {
                  cookProgress: currProg,
                  baked: false,
                  contentsLen: currLen,
                });
              } else if (
                tile.kind === "oven" &&
                tile.item?.kind === "plate" &&
                !tile.onFire &&
                !tile.item.burned
              ) {
                const key = `${tile.x},${tile.y}`;
                const prev = prevTileCookSnapRef.current.get(key);
                const currProg = tile.item.cookProgress ?? 0;
                const currBaked = Boolean(tile.item.baked);
                if (
                  canDiffCook &&
                  prev &&
                  ((!prev.baked && currBaked) || (prev.cookProgress < 1 && currProg >= 1))
                ) {
                  soundEngine.playOvenDing();
                }
                nextCookSnap.set(key, {
                  cookProgress: currProg,
                  baked: currBaked,
                  contentsLen: tile.item.ingredients.length,
                });
              }
            }
            prevTileCookSnapRef.current = nextCookSnap;
            hasTileSnapRef.current = true;

            for (const ev of payload.events ?? []) {
              if ("team" in ev && payload.publicState.config.mode === "versus" && ev.team !== payload.privateState?.team) continue;
              if (ev.type === "SHIFT_STARTED") {
                // MatchCountdownOverlay fires playCountdownGo() + flashes "COOK!" once on PREVIEW -> SHIFT.
              } else if (ev.type === "ORDER_SERVED") {
                soundEngine.playOrderBell();
                showToast(`Served ${ev.recipeName} (+$${ev.tips} · ×${ev.streak} Streak!)`);
              } else if (ev.type === "TWIST_ACTIVATED") {
                soundEngine.playGavel();
                showToast(`${ev.label} ${ev.description}`);
              } else if (ev.type === "FIRE_STARTED") {
                soundEngine.playFireCrackle();
                showToast("Fire! Grab the extinguisher and hold Spray or E.");
              } else if (ev.type === "FIRE_EXTINGUISHED") {
                soundEngine.playFireExtinguish();
              } else if (ev.type === "ITEM_THROWN") {
                const throwerTeam = payload.publicState.chefs.find(
                  (c) => c.userId === ev.actorId
                )?.team;
                if (payload.publicState.config.mode !== "versus" || throwerTeam === audioTeam) {
                  soundEngine.playItemThrow();
                }
              } else if (ev.type === "TILE_PINGED") {
                soundEngine.playPingBeacon(ev.urgent);
              } else if (ev.type === "CHEF_SHOUT") {
                soundEngine.playShoutCue(ev.text.includes("FIRE"));
              } else if (ev.type === "ORDER_CLAIMED") {
                soundEngine.playOrderClaim();
              } else if (ev.type === "ORDER_WRONG") {
                soundEngine.playWrongBuzz();
                showToast("Wrong dish served (-$10 & streak reset)");
              } else if (ev.type === "ORDER_EXPIRED") {
                soundEngine.playWrongBuzz();
                showToast(`Expired: ${ev.recipeName} (-$${ev.penalty})`);
              } else if (ev.type === "MATCH_FINISHED") {
                const wonMatch =
                  payload.isSpectator ||
                  (payload.publicState.config.mode === "coop"
                    ? ev.coopStars >= 1
                    : ev.winnerTeam === "tie" || ev.winnerTeam === audioTeam);
                if (wonMatch) {
                  soundEngine.playVictory();
                } else {
                  soundEngine.playDefeat();
                }
              }
            }
          }
        );

        room.onMessage(
          "game.rematchUpdate",
          (p: { votes: string[]; needed: number }) => {
            setRematchStatus(p);
          }
        );

        room.onMessage("game.error", (p: { message?: string }) => {
          if (p?.message) showToast(p.message);
        });

        room.onMessage("game.chat", (entry: GameChatEntry) => {
          setChatMessages((prev) => [...prev.slice(-49), entry]);
          if (!chatOpenRef.current) setUnreadChat((c) => c + 1);
        });

        room.onLeave(() => {
          if (!disposed) setDisconnected(true);
        });
      })
      .catch(() => {
        if (!disposed) setDisconnected(true);
      });

    return () => {
      disposed = true;
      if (inputThrottleTimerRef.current) {
        clearTimeout(inputThrottleTimerRef.current);
        inputThrottleTimerRef.current = null;
      }
      const r = roomRef.current;
      roomRef.current = null;
      if (r) void r.leave();
    };
  }, [gameRoomId, showToast, reconnectSeq]);

  // Emit continuous movement/action input: frame-0 local canvas prediction + 20Hz validated pose sync
  const flushInput = useCallback((forcePoseSync = false) => {
    const keys = keysRef.current;
    let kx = 0;
    let ky = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) kx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) kx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) ky -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) ky += 1;

    const jx = joyVecRef.current.x;
    const jy = joyVecRef.current.y;
    const moveX = Math.abs(jx) > 0.01 || Math.abs(jy) > 0.01 ? jx : kx;
    const moveY = Math.abs(jx) > 0.01 || Math.abs(jy) > 0.01 ? jy : ky;
    const holdingAction = keys.has("KeyE") || holdActionBtnRef.current;

    // Immediately feed native-FPS local chef prediction (zero input latency!)
    localInputRef.current = { moveX, moveY };
    pendingInputRef.current = { moveX, moveY, holdingAction };

    if (isSpectator || !roomRef.current) return;

    const sendNow = (allowPoseOnly = false) => {
      if (inputThrottleTimerRef.current) {
        clearTimeout(inputThrottleTimerRef.current);
        inputThrottleTimerRef.current = null;
      }
      const cur = pendingInputRef.current;
      const prev = lastSentInputRef.current;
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
        cur.moveX === 0 && cur.moveY === 0 && (prev.moveX !== 0 || prev.moveY !== 0);
      if (
        !isStopTransition &&
        !(allowPoseOnly && poseMoved) &&
        Math.abs(prev.moveX - cur.moveX) <= 0.025 &&
        Math.abs(prev.moveY - cur.moveY) <= 0.025 &&
        prev.holdingAction === cur.holdingAction
      ) {
        return;
      }
      const seq = ++inputSeqRef.current;
      localPoseRef.current.latestSentSeq = seq;
      lastSentInputRef.current = {
        moveX: cur.moveX,
        moveY: cur.moveY,
        holdingAction: cur.holdingAction,
        x: rx,
        y: ry,
      };
      lastInputSendAtRef.current = performance.now();
      roomRef.current?.send("game.action", {
        type: "INPUT",
        moveX: Math.round(cur.moveX * 100) / 100,
        moveY: Math.round(cur.moveY * 100) / 100,
        holdingAction: cur.holdingAction,
        ...(rx !== null && ry !== null ? { x: rx, y: ry } : {}),
        seq,
      });
    };

    if (forcePoseSync) {
      sendNow(true);
      return;
    }

    const prev = lastSentInputRef.current;
    const prevMag = Math.hypot(prev.moveX, prev.moveY);
    const curMag = Math.hypot(moveX, moveY);
    const isMovingNow = curMag > 0.01;
    const wasMoving = prevMag > 0.01;
    const dot =
      isMovingNow && wasMoving
        ? (prev.moveX * moveX + prev.moveY * moveY) / (prevMag * curMag)
        : 1;

    // Immediate packet on stop, start from rest, action hold toggle, or sharp >25° turn; otherwise 20Hz cap
    const urgent =
      (!isMovingNow && wasMoving) ||
      (isMovingNow && !wasMoving) ||
      prev.holdingAction !== holdingAction ||
      dot < 0.9;

    const elapsed = performance.now() - lastInputSendAtRef.current;
    if (urgent || elapsed >= 50) {
      sendNow(true);
    } else if (!inputThrottleTimerRef.current) {
      inputThrottleTimerRef.current = setTimeout(() => sendNow(true), Math.max(8, 50 - elapsed));
    }
  }, [isSpectator]);

  forceFlushInputRef.current = () => flushInput(true);
  const handleRequestPoseSync = useCallback(() => {
    flushInput(true);
  }, [flushInput]);

  // Keyboard Controls: WASD / Arrows, Space (Interact), E (Chop/Wash/Throw/Extinguish), Shift (Dash)
  useEffect(() => {
    if (isSpectator || disconnected || pub?.phase !== "SHIFT") return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || document.querySelector("dialog[open]")) return;
      if (e.code === "Space" && target?.closest("button, a, [role=button]")) return;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" || target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (
        e.code === "KeyW" ||
        e.code === "KeyA" ||
        e.code === "KeyS" ||
        e.code === "KeyD" ||
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "ArrowLeft" ||
        e.code === "ArrowRight"
      ) {
        e.preventDefault();
        keysRef.current.add(e.code);
        flushInput();
      } else if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) sendAction({ type: "INTERACT" });
      } else if (e.code === "KeyE") {
        e.preventDefault();
        keysRef.current.add("KeyE");
        if (!e.repeat) sendAction({ type: "ACTION_TAP" });
        flushInput();
      } else if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        e.preventDefault();
        if (!e.repeat) sendAction({ type: "DASH" });
      } else if (
        !e.repeat &&
        e.code.startsWith("Digit") &&
        e.code.length === 6
      ) {
        const idx = Number(e.code.slice(5)) - 1;
        const shoutKey = SKILLET_SHOUT_KEYS[idx];
        if (shoutKey) {
          e.preventDefault();
          sendAction({ type: "SHOUT", key: shoutKey });
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.delete(e.code)) {
        flushInput();
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      joyVecRef.current = { x: 0, y: 0 };
      holdActionBtnRef.current = false;
      setChopHeld(false);
      flushInput();
    };

    const releaseOnDialog = () => {
      if (document.activeElement?.closest("dialog[open],.game-chat,input,textarea")) onBlur();
    };
    document.addEventListener("focusin", releaseOnDialog);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onBlur);
    return () => {
      document.removeEventListener("focusin", releaseOnDialog);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onBlur);
    };
  }, [flushInput, isSpectator, sendAction, disconnected, pub?.phase]);

  // MobileGamePad continuous thumbstick vector handler
  const handlePadMove = useCallback(
    (dx: number, dy: number) => {
      joyVecRef.current = { x: dx, y: dy };
      flushInput();
    },
    [flushInput]
  );

  const handleChopHoldChange = useCallback(
    (held: boolean) => {
      holdActionBtnRef.current = held;
      setChopHeld(held);
      flushInput();
    },
    [flushInput]
  );

  const myChef = useMemo(
    () => pub?.chefs.find((c) => c.userId === myUserId) ?? null,
    [pub, myUserId]
  );

  const myTeamKey = myChef?.team ?? (pub?.config.mode === "versus" ? "red" : "coop");
  const myTeamState = pub?.teams[myTeamKey] ?? null;

  // Automatically scope Built-In Table Voice to Team-Only during live Mirrored Versus shifts,
  // then return to All-Table Voice on the Results screen!
  useEffect(() => {
    if (!onVoiceChannelChange) return;
    if (
      !isSpectator && myChef &&
      pub?.config.mode === "versus" &&
      pub.phase !== "FINISHED" &&
      (myTeamKey === "red" || myTeamKey === "blue")
    ) {
      onVoiceChannelChange({
        id: `game:${gameRoomId}:${myTeamKey}`,
        label: myTeamKey === "red" ? "Red Team Mic" : "Blue Team Mic",
        teamOnly: true,
      });
    } else {
      onVoiceChannelChange(null);
    }
    return () => {
      onVoiceChannelChange(null);
    };
  }, [onVoiceChannelChange, isSpectator, pub?.config.mode, pub?.phase, gameRoomId, myTeamKey, myChef?.userId]);

  const guidedModel = useMemo(() => {
    if (!tutorialMode || !pub) return null;
    const myTeamTiles = pub.tiles.filter(
      (t) => pub.config.mode === "coop" || t.team === myTeamKey
    );
    const hasFireActive = myTeamTiles.some((t) => t.onFire);
    const hasDirtyPlates = myTeamTiles.some(
      (t) =>
        (t.kind === "plate_return" && (t.dirtyPlatesQueued ?? 0) > 0) ||
        (t.kind === "sink" && (t.dirtyPlatesQueued ?? 0) > 0)
    );
    return buildSkilletRushGuide({
      phase: pub.phase,
      mode: pub.config.mode,
      seedCode: pub.metrics.seedCode,
      archetypeLabel: pub.metrics.archetypeLabel,
      cuisineLabel: pub.metrics.cuisineLabel,
      twistLabel: pub.metrics.twistLabel,
      twistActive: pub.twistActive,
      myDishesServed: myChef?.dishesServed ?? 0,
      teamDishesServed: myTeamState?.dishesServed ?? 0,
      myChopsDone: myChef?.chopsDone ?? 0,
      myThrowsMade: myChef?.throwsMade ?? 0,
      myDishesWashed: myChef?.dishesWashed ?? 0,
      hasHeldItem: Boolean(myChef?.held),
      hasFireActive,
      hasDirtyPlates,
      coopStars: pub.outcome?.coopStars ?? 0,
    });
  }, [tutorialMode, pub, myChef, myTeamKey, myTeamState]);

  const sendChat = (text: string, isQuick = false) => {
    const clean = text.trim();
    if (!clean) return;
    roomRef.current?.send("game.chat", { message: clean, isQuickChat: isQuick });
    if (!isQuick) setChatDraft("");
  };

  if (disconnected) {
    return (
      <ConnectionLost
        retry={() => {
          setDisconnected(false);
          setReconnectSeq((n) => n + 1);
        }}
        leave={() => onExitGame({ finished: pub?.phase === "FINISHED" })}
      />
    );
  }

  if (!pub) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#2A1F1B]/95 text-oat-50">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-oat-300/30 bg-[#3B2B26] px-8 py-6 shadow-2xl">
          <ChefHat className="h-9 w-9 animate-bounce text-amberwarm-400" />
          <div className="font-display text-lg font-bold">Setting up your kitchen…</div>
          <p className="text-xs text-oat-200/80">
            Checking routes between stations
          </p>
        </div>
      </div>
    );
  }

  const [s1, s2, s3] = pub.metrics.starThresholds;
  const coopScore = pub.teams.coop?.score ?? 0;
  const liveCoopStars = coopScore >= s3 ? 3 : coopScore >= s2 ? 2 : coopScore >= s1 ? 1 : 0;

  const targetTile = priv?.targetTile
    ? pub.tiles[priv.targetTile.y * pub.width + priv.targetTile.x] ?? null
    : null;
  const held = myChef?.held;
  const facingServeWithPlate = targetTile?.kind === "serve" && held?.kind === "plate";
  const facingFire = held?.kind === "extinguisher" && !!targetTile?.onFire;
  const facingDirtySink = !held && targetTile?.kind === "sink" && (targetTile.dirtyPlatesQueued ?? 0) > 0;
  const facingRawChop = !held && targetTile?.kind === "chop_board" &&
    targetTile.item?.kind === "ingredient" && targetTile.item.state === "raw" &&
    SKILLET_INGREDIENTS[targetTile.item.ingredientId].needsChop;
  const work = facingFire ? "Spray" : facingDirtySink ? "Wash" : facingRawChop ? "Chop" : null;
  const workIcon = facingFire ? "🧯" : facingDirtySink ? "🫧" : "🔪";
  const throwing = held?.kind === "ingredient" && (held.state === "raw" || held.state === "chopped");
  const workLabel = throwing ? "Throw" : work ?? "Prep";
  const workHint = throwing ? "Throw ingredient" : work ? `Hold to ${work.toLowerCase()}` : "Hold to chop, wash or spray";
  const interaction = (() => {
    if (facingServeWithPlate) return "Serve";
    if (!held) return "Grab";
    if (targetTile?.kind === "trash") return "Empty";
    if (targetTile?.kind === "oven" && held.kind === "plate") return "Bake";
    if (targetTile?.item?.kind === "cookware") {
      if (held.kind === "plate") return "Pour";
      if (held.kind === "ingredient") return "Load";
    }
    if (targetTile?.item?.kind === "plate" && held.kind === "ingredient") return "Plate";
    if (targetTile?.item?.kind === "plate" && held.kind === "cookware") return "Pour";
    return "Place";
  })();

  const dashCooldownMs = myChef?.dashCooldownMs ?? 0;
  const dashReadyRatio =
    dashCooldownMs > 0
      ? Math.max(0, 1 - dashCooldownMs / Math.max(1, DASH_COOLDOWN_MS))
      : 1;

  const padMainAction: MobilePadAction = {
    id: "interact",
    label: interaction,
    ariaLabel: interaction,
    keyShortcut: "Space",
    icon: <Hand />,
    tone: "sage",
    active: Boolean(myChef?.held),
    pulse: facingServeWithPlate,
    onPress: () => sendAction({ type: "INTERACT" }),
  };

  const padSkills: MobilePadAction[] = [
    {
      id: "action",
      label: workLabel,
      ariaLabel: workHint,
      keyShortcut: "E",
      icon: throwing ? <SendHorizontal /> : <KitchenMark symbol={workIcon} />,
      tone: facingFire ? "crimson" : facingDirtySink ? "ocean" : "amber",
      active: chopHeld,
      pulse: facingFire || facingDirtySink || facingRawChop,
      onPress: () => sendAction({ type: "ACTION_TAP" }),
      onHoldChange: handleChopHoldChange,
    },
    {
      id: "dash",
      label: "Dash",
      ariaLabel: "Dash forward",
      keyShortcut: "Shift",
      icon: <Wind />,
      tone: "ocean",
      disabled: dashCooldownMs > 0,
      progress: dashReadyRatio,
      onPress: () => sendAction({ type: "DASH" }),
    },
    {
      id: "shout",
      label: "Shout",
      ariaLabel: "Open quick kitchen shouts",
      icon: <Megaphone />,
      tone: "neutral",
      active: shoutPickerOpen,
      onPress: () => setShoutPickerOpen((o) => !o),
    },
  ];

  const heldBadgeLabel = (() => {
    if (!held) return "Hands free";
    if (held.kind === "extinguisher") return "Extinguisher";
    if (held.kind === "plate") {
      return held.clean
        ? held.ingredients.length > 0
          ? `Plate (${held.ingredients.length})`
          : "Clean Plate"
        : "Dirty Plate";
    }
    if (held.kind === "cookware") {
      return held.tool === "pot" ? "Pot" : "Pan";
    }
    return SKILLET_INGREDIENTS[held.ingredientId].shortName;
  })();

  return (
    <div data-pad={padMode} className="rush-game fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#2D201B] text-espresso select-none">
      {/* TOP BAR HUD */}
      <header data-game="skillet-rush"
        data-tour="srush-hud"
        className="match-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-oat-300/20 bg-[#231915] px-3 py-1.5 text-oat-50 short:py-1"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#FDE68A] short:text-xs">
            <GameStamp slug="skillet-rush" />
            Cook Rush
          </span>
          <span className="kitchen-seed rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-black tracking-wider text-amberwarm-400">
            {pub.metrics.seedCode}
          </span>
          <span className="hidden rounded-full bg-sage-700/60 px-2 py-0.5 text-[10px] font-bold text-oat-50 md:inline">
            {pub.metrics.archetypeLabel} · {pub.metrics.cuisineLabel}
          </span>
          {pub.twistActive && (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-black text-white">
              <Zap className="h-3 w-3" /> {pub.metrics.twistLabel}
            </span>
          )}
        </div>

        {/* Center Timer + Score */}
        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-display text-sm font-black short:text-xs ${
              pub.phase === "PREVIEW"
                ? "bg-amberwarm-400 text-espresso"
                : pub.shiftRemainingMs <= 20000
                  ? "animate-pulse bg-rose-600 text-white"
                  : "bg-white/10 text-oat-50"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {pub.phase === "PREVIEW"
              ? `Preview ${Math.ceil(pub.previewRemainingMs / 1000)}s`
              : formatClock(pub.shiftRemainingMs)}
          </div>

          {pub.config.mode === "coop" ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1 text-xs font-extrabold">
              <span className="text-[#FDE68A]">${coopScore}</span>
              <span className="flex items-center gap-0.5 text-amberwarm-400" title={`Stars: 1★ $${s1} · 2★ $${s2} · 3★ $${s3}`}>
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`h-3 w-3 ${
                      liveCoopStars >= n ? "fill-[#F2B749] text-[#F2B749]" : "text-white/25"
                    }`}
                  />
                ))}
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1 text-xs font-black">
              <span className="text-rose-400">RED ${pub.teams.red?.score ?? 0}</span>
              <span className="text-white/40">vs</span>
              <span className="text-sky-400">BLUE ${pub.teams.blue?.score ?? 0}</span>
            </div>
          )}
        </div>

        {!isSpectator && pub.phase === "SHIFT" && (
          <button type="button" className="role-switch" aria-haspopup="dialog" aria-expanded={choosingRole}
            aria-label={`Choose kitchen role · ${myChef?.roleTag ? SKILLET_ROLE_META[myChef.roleTag].label : "Unassigned"}`}
            onClick={() => setChoosingRole(true)}>
            {myChef?.roleTag ? <><KitchenMark symbol={SKILLET_ROLE_META[myChef.roleTag].emoji} /> {SKILLET_ROLE_META[myChef.roleTag].label}</> : "Role +"}
          </button>
        )}
        {/* Right Utility Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Rules"
            onClick={onOpenTutorial}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-2 py-1 text-[11px] font-bold text-oat-100 hover:bg-white/20"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#FDE68A]" />
            <span className="hidden sm:inline">Rules</span>
          </button>
          <FpsQuickButton />
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              soundEngine.setMuted(next);
              setMuted(next);
            }}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            className="rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setChatOpen((o) => !o);
              setUnreadChat(0);
            }}
            aria-label="Toggle kitchen chat"
            className="relative rounded-xl bg-white/10 p-1.5 text-oat-100 hover:bg-white/20"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {unreadChat > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-black text-white">
                {unreadChat}
              </span>
            )}
          </button>
          <VoiceChatDock />
          <LeaveMatchButton
            active={!isSpectator && pub.phase !== "FINISHED"}
            practice={tutorialMode}
            onLeave={() => onExitGame({ finished: pub.phase === "FINISHED" })}
            className="inline-flex items-center gap-1 rounded-xl bg-rose-600/85 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-600"
          >
            Café
          </LeaveMatchButton>
        </div>
      </header>

      {/* ACTIVE ORDER TICKET RAIL */}
      <div
        data-tour="srush-orders"
        className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-oat-300/20 bg-[#352620] px-3 py-1.5 short:py-1"
      >
        <div className="rush-order-heading shrink-0 text-[10px] font-black uppercase tracking-wider text-oat-200/80">
          {pub.config.mode === "versus"
            ? `${myTeamKey === "red" ? "Red" : "Blue"} Tickets`
            : "Orders"}
          {!isSpectator && pub.config.mode === "versus" && pub.phase !== "FINISHED" && (
            <button type="button" className="kitchen-view" aria-pressed={showBothKitchens}
              aria-label="Show both kitchens" onClick={() => setShowBothKitchens(v => !v)}>
              {showBothKitchens ? "My side" : "Both sides"}
            </button>
          )}
        </div>
        {(myTeamState?.orders ?? []).length === 0 ? (
          <div className="text-xs font-semibold text-oat-200/75">
            {pub.phase === "PREVIEW"
              ? "Check your stations before the first ticket."
              : "Waiting for next ticket..."}
          </div>
        ) : (
          (myTeamState?.orders ?? []).map((ord, idx) => (
            <OrderTicketCard
              key={ord.orderId}
              order={ord}
              isLeftmost={idx === 0}
              streak={myTeamState?.tipStreak ?? 0}
              myUserId={myUserId}
              onToggleClaim={
                isSpectator || pub.phase === "FINISHED"
                  ? undefined
                  : (orderId) => sendAction({ type: "CLAIM_ORDER", orderId })
              }
            />
          ))
        )}
        {!isSpectator && pub.phase === "SHIFT" && (
          <div className="role-row ml-auto hidden shrink-0 items-center gap-1 md:flex">
            <span className="text-[10px] font-black uppercase tracking-wider text-oat-200/80">
              Role
            </span>
            {SKILLET_ROLE_IDS.map((rId: SkilletRoleId) => {
              const active = myChef?.roleTag === rId;
              const meta = SKILLET_ROLE_META[rId];
              return (
                <button
                  key={rId}
                  type="button"
                  onClick={() => sendAction({ type: "SET_ROLE", role: rId })}
                  aria-pressed={active}
                  title={active ? "Clear my role" : `Choose ${meta.label} role`}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold transition ${
                    active
                      ? "bg-[#F2B749] text-espresso shadow-sm"
                      : "bg-white/10 text-oat-100 hover:bg-white/20"
                  }`}
                >
                  <KitchenMark symbol={meta.emoji} /> {meta.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {choosingRole && !isSpectator && pub.phase === "SHIFT" && (
        <Dialog label="Choose kitchen role" className="role-dialog" onClose={() => setChoosingRole(false)}>
          <section className="role-picker">
            <h2>Choose your role</h2>
            <p>Pick a job or tap your current role to clear it.</p>
            <div>
              {SKILLET_ROLE_IDS.map(id => {
                const meta = SKILLET_ROLE_META[id];
                const others = pub.chefs.filter(c => c.team === myTeamKey && c.userId !== myUserId && c.roleTag === id);
                return (
                  <button type="button" key={id} aria-pressed={myChef?.roleTag === id}
                    onClick={() => { sendAction({ type: "SET_ROLE", role: id }); setChoosingRole(false); }}>
                    <KitchenMark symbol={meta.emoji} /> {meta.label}
                    <small>{myChef?.roleTag === id ? "Your role" : others.map(c => c.displayName).join(", ") || "Available"}</small>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setChoosingRole(false)}>Cancel</button>
          </section>
        </Dialog>
      )}
      <div className="sr-only" role="status">
        {pub.pings.filter(p => p.team === myTeamKey).at(-1)?.label}
      </div>

      {/* MAIN OPEN KITCHEN STAGE */}
      <main
        className={`relative flex min-h-0 flex-1 flex-col items-center justify-center ${
          pub.phase === "PREVIEW"
            ? "p-2 sm:p-3 short:flex-row short:gap-2 short:p-1.5"
            : padMode === "desktop"
              ? "p-2 sm:p-3"
              : "p-0"
        }`}
      >
        <div
          data-tour="srush-kitchen"
          className={`relative flex h-full w-full min-h-0 flex-1 items-center justify-center ${
            pub.phase === "SHIFT" && padMode === "portrait" ? "p-1.5" : ""
          }`}
        >
          <SkilletRushCanvas
            state={pub}
            myUserId={myUserId}
            showBothKitchens={showBothKitchens}
            landscapePad={padMode === "landscape" && !isSpectator && pub.phase === "SHIFT"}
            targetTile={priv?.targetTile ?? null}
            ackSeq={priv?.lastAckSeq}
            localInputRef={localInputRef}
            localPoseRef={localPoseRef}
            onRequestPoseSync={handleRequestPoseSync}
            speakingUserIds={speakingUserIds}
            onPingTile={
              isSpectator || pub.phase === "FINISHED"
                ? undefined
                : (x, y) => {
                    if (pub.config.mode === "versus" && pub.tiles[y * pub.width + x]?.team !== myTeamKey) {
                      showToast(wrongSideMessage);
                      return;
                    }
                    setToast(current => current === wrongSideMessage ? null : current);
                    sendAction({ type: "PING_TILE", x, y });
                  }
            }
          />

          <MatchCountdownOverlay
            isCountingDown={pub.phase === "PREVIEW"}
            remainingMs={pub.previewRemainingMs}
            isActivePlay={pub.phase === "SHIFT"}
            sessionKey={`${matchSeq}-${pub.metrics.seedCode}`}
            badge={
              pub.config.mode === "versus"
                ? `${myTeamKey === "red" ? "Red" : "Blue"} Kitchen`
                : "Cook Rush"
            }
            subtitle="Get ready!"
            goLabel="COOK!"
            goSubtitle="Service is live!"
            tone="kitchen"
          />

          {/* Mobile Quick Shout Picker Popover */}
          {shoutPickerOpen && !isSpectator && pub.phase === "SHIFT" && padMode !== "desktop" && (
            <div
              role="region"
              aria-label="Quick kitchen shouts"
              className={`z-30 flex flex-col gap-1.5 rounded-2xl border border-[#F2B749]/60 bg-[#231915]/95 p-2 text-oat-50 shadow-2xl backdrop-blur ${
                padMode === "landscape"
                  ? "fixed bottom-3 left-1/2 w-[min(320px,calc(100vw-24px))] -translate-x-1/2"
                  : "absolute bottom-2 left-1/2 w-[min(336px,calc(100%-16px))] -translate-x-1/2"
              }`}
            >
              <div className="flex items-center justify-between px-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#FDE68A]">
                  <Megaphone className="h-3 w-3" /> Quick Shout
                </span>
                <button
                  type="button"
                  aria-label="Close quick shouts"
                  onClick={() => setShoutPickerOpen(false)}
                  className="rounded-lg p-1 text-oat-200 hover:bg-white/15"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SKILLET_SHOUT_KEYS.map((key: SkilletShoutKey) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={SKILLET_SHOUT_TEXT[key].label}
                    onClick={() => {
                      sendAction({ type: "SHOUT", key });
                      setShoutPickerOpen(false);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2 py-1.5 text-[11px] font-extrabold text-oat-50 transition hover:bg-white/20 active:scale-95"
                  >
                    <KitchenMark symbol={SKILLET_SHOUT_TEXT[key].emoji} />
                    <span>{SHORT_SHOUTS[key]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Toast Pill */}
          {toast && (
            <div role="status" className="pointer-events-none absolute bottom-3 left-1/2 z-20 w-max max-w-full -translate-x-1/2 rounded-full border border-[#F2B749]/60 bg-[#231915]/95 px-4 py-1.5 text-xs font-extrabold text-[#FDE68A] shadow-lg">
              {toast}
            </div>
          )}
        </div>

        {/* Pre-Shift Blueprint Preview Banner + 1-Tap Role Huddle */}
        {pub.phase === "PREVIEW" && (
          <div className="kitchen-preview rounded-2xl border-2 border-[#F2B749] bg-[#231915]/95 px-4 py-2 text-center text-oat-50 shadow-xl backdrop-blur">
            <div className="text-[10px] font-black uppercase tracking-widest text-[#FDE68A]">
              Kitchen briefing · {pub.metrics.seedCode}
            </div>
            <div className="font-display text-sm font-bold">
              {pub.metrics.archetypeLabel} — {pub.metrics.cuisineLabel}
            </div>
            <div className="text-[11px] text-oat-200/85">
              Halfway twist · <strong>{pub.metrics.twistLabel}</strong>. {!isSpectator && "Pick a role or ping a station."}
            </div>
            {!isSpectator && (
              <div className="pointer-events-auto mt-1.5 flex flex-wrap items-center justify-center gap-1">
                {SKILLET_ROLE_IDS.map((rId: SkilletRoleId) => {
                  const active = myChef?.roleTag === rId;
                  const meta = SKILLET_ROLE_META[rId];
                  return (
                    <button
                      key={rId}
                      type="button"
                      aria-pressed={active}
                      onClick={() => sendAction({ type: "SET_ROLE", role: rId })}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold transition ${
                        active
                          ? "bg-[#F2B749] text-espresso shadow"
                          : "bg-white/15 text-oat-100 hover:bg-white/25"
                      }`}
                    >
                      <KitchenMark symbol={meta.emoji} /> {meta.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* MOBILE GAMEPAD (Portrait Game Boy Deck / Landscape MLBB Radial) + DESKTOP BAR */}
        {!isSpectator && pub.phase === "SHIFT" && (
          <MobileGamePad
            theme="kitchen"
            dataTour="srush-controls"
            ariaLabel="Cook Rush kitchen controls"
            onMove={handlePadMove}
            onModeChange={setPadMode}
            mainAction={padMainAction}
            skills={padSkills}
            centerSlot={
              <div className="flex flex-col items-center gap-1 text-center">
                <span className="rush-held">
                  {heldBadgeLabel}
                </span>
                {(myTeamState?.tipStreak ?? 0) > 0 && (
                  <span className="rounded-full bg-sage-500/90 px-2 py-0.5 text-[9.5px] font-black text-white">
                    Streak ×{(myTeamState?.tipStreak ?? 0) + 1}
                  </span>
                )}
              </div>
            }
            desktopBar={
              <div className="rush-controls mt-1.5 flex w-full shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-oat-300/20 bg-[#231915]/95 px-3 py-2 text-oat-50">
                {/* Desktop Keyboard Hints */}
                <div className="text-[11px] leading-snug text-oat-200/85">
                  <div>
                    <kbd className="rounded bg-white/15 px-1 font-bold text-white">WASD</kbd> Move ·{" "}
                    <kbd className="rounded bg-white/15 px-1 font-bold text-white">Space</kbd> Grab / place ·{" "}
                    <kbd className="rounded bg-white/15 px-1 font-bold text-white">E</kbd> Prep / throw
                  </div>
                  <div className="mt-0.5">
                    <kbd className="rounded bg-white/15 px-1 font-bold text-white">Shift</kbd> Dash ·{" "}
                    <kbd className="rounded bg-white/15 px-1 font-bold text-white">Click Tile</kbd> Ping ·{" "}
                    <kbd className="rounded bg-white/15 px-1 font-bold text-white">1–6</kbd> Shout
                  </div>
                </div>

                {/* Desktop Action Buttons */}
                <div className="rush-actions flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => sendAction({ type: "INTERACT" })}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-sage-500 px-3 py-2 text-xs font-extrabold text-white shadow hover:bg-sage-700 active:scale-95"
                  >
                    <Hand className="h-4 w-4" /> {interaction}
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      if (event.detail === 0) sendAction({ type: "ACTION_TAP" });
                    }}
                    onPointerCancel={() => {
                      handleChopHoldChange(false);
                    }}
                    aria-label={workHint} title={workHint} aria-pressed={chopHeld || !!myChef?.workingTileKey}
                    aria-keyshortcuts="E"
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      sendAction({ type: "ACTION_TAP" });
                      handleChopHoldChange(true);
                    }}
                    onPointerUp={() => {
                      handleChopHoldChange(false);
                    }}
                    onLostPointerCapture={() => {
                      if (holdActionBtnRef.current) {
                        handleChopHoldChange(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-amberwarm-600 px-3 py-2 text-xs font-extrabold text-white shadow hover:brightness-110 active:scale-95"
                  >
                    {throwing ? <SendHorizontal className="h-4 w-4" /> : <KitchenMark symbol={workIcon} />} {work ? "Hold · " : ""}{workLabel}
                  </button>
                  <button
                    type="button"
                    disabled={dashCooldownMs > 0}
                    onClick={() => sendAction({ type: "DASH" })}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-600 px-3 py-2 text-xs font-extrabold text-white shadow hover:bg-sky-500 active:scale-95 disabled:opacity-45"
                  >
                    <Wind className="h-3.5 w-3.5" /> Dash
                  </button>
                </div>

                {/* Desktop 1-Click Shout Pills */}
                <div
                  data-tour="srush-shouts"
                  className="flex items-center gap-1 overflow-x-auto"
                >
                  <Megaphone className="h-3.5 w-3.5 shrink-0 text-amberwarm-400" />
                  {SKILLET_SHOUT_KEYS.map((key: SkilletShoutKey, idx: number) => (
                    <button
                      key={key}
                      type="button"
                      aria-label={SKILLET_SHOUT_TEXT[key].label}
                      aria-keyshortcuts={String(idx + 1)}
                      title={SKILLET_SHOUT_TEXT[key].label}
                      onClick={() => sendAction({ type: "SHOUT", key })}
                      className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-bold text-oat-100 hover:bg-white/20"
                    >
                      <span className="mr-1 hidden rounded bg-white/15 px-1 text-[9px] text-[#FDE68A] lg:inline">
                        {idx + 1}
                      </span>
                      <KitchenMark symbol={SKILLET_SHOUT_TEXT[key].emoji} />{" "}
                      <span className="shout-label">{SKILLET_SHOUT_TEXT[key].label}</span>
                      <span className="shout-compact">{SHORT_SHOUTS[key]}</span>
                    </button>
                  ))}
                </div>
              </div>
            }
          />
        )}
      </main>

      {/* CHAT DRAWER */}
      {chatOpen && (
        <div role="region" aria-label="Kitchen chat"
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault();
              setChatOpen(false);
            }
            event.stopPropagation();
          }}
          className="game-chat kitchen-chat fixed right-3 top-14 z-50 flex h-80 w-72 flex-col overflow-hidden rounded-2xl border-2 border-oat-300 bg-oat-50 shadow-2xl">
          <div className="flex items-center justify-between bg-[#231915] px-3 py-2 text-xs font-bold text-oat-50">
            <span>Kitchen Chat</span>
            <button aria-label="Close chat" type="button" onClick={() => setChatOpen(false)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div role="log" aria-label="Messages" className="flex-1 space-y-1.5 overflow-y-auto p-2.5 text-xs">
            {!chatMessages.length && <p>Send a quick message or type below.</p>}
            {chatMessages.map((m) => (
              <div key={m.id} className="rounded-xl bg-white px-2.5 py-1.5 shadow-sm">
                <span className="font-extrabold text-espresso">{m.senderName}: </span>
                <span className="text-espresso-soft">{m.message}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <div className="flex flex-wrap gap-1 border-t border-oat-200 bg-oat-100 p-1.5">
            {SKILLET_QUICK_LINES.slice(0, 4).map((line) => (
              <button
                key={line}
                type="button"
                onClick={() => sendChat(line, true)}
                className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-espresso hover:bg-oat-200"
              >
                {line}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChat(chatDraft, false);
            }}
            className="flex items-center gap-1 border-t border-oat-200 bg-white p-1.5"
          >
            <input
              autoFocus aria-label="Chat message"
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Message kitchen..."
              maxLength={180}
              className="min-w-0 flex-1 rounded-lg border border-oat-300 px-2 py-1 text-xs outline-none focus:border-sage-500"
            />
            <button
              type="submit" aria-label="Send chat message"
              className="rounded-lg bg-sage-500 p-1.5 text-white hover:bg-sage-700"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {pub.phase === "FINISHED" && (
        <MatchResults
          slug="skillet-rush"
          title={pub.config.mode === "coop"
            ? `Kitchen score · ${pub.outcome?.coopStars ?? 0} of 3 stars`
            : results?.winningTeam ?? "Shift complete"}
          summary={pub.config.mode === "coop"
            ? `${pub.outcome?.summary ?? ""} Star goals · $${s1} / $${s2} / $${s3}`
            : pub.outcome?.summary}
          rows={pub.chefs.map(c => ({
            id: c.userId,
            name: c.displayName,
            winner: results?.players.find(p => p.userId === c.userId)?.isWinner ?? false,
            score: `$${pub.teams[c.team]?.score ?? 0}`,
            detail: `${c.team === "coop" ? "" : c.team === "red" ? "Red · " : "Blue · "}${c.dishesServed} served · ${c.chopsDone} chops · ${c.dishesWashed} washed · ${c.firesExtinguished} fires out · ${c.throwsMade} throws`,
          }))}
          myUserId={myUserId}
          isSpectator={isSpectator}
          votes={rematchStatus.votes}
          needed={rematchStatus.needed}
          inspectLabel="View kitchen"
          onRematch={() => roomRef.current?.send("game.playAgain", { sameSeed: true })}
          onNewKitchen={() => roomRef.current?.send("game.playAgain", { sameSeed: false })}
          onExit={() => onExitGame({ finished: true })}
        />
      )}

      {/* GUIDED BOT TUTORIAL COACH */}
      {tutorialMode && !isSpectator && guidedModel && (
        <GuidedTutorialCoach
          model={guidedModel}
          onOpenRules={onOpenTutorial}
          onExitTutorial={() => onExitGame({ finished: pub.phase === "FINISHED" })}
        />
      )}
    </div>
  );
}
