"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  Armchair,
  LibraryBig,
  Menu,
  BookOpen,
  Check,
  Copy,
  Crown,
  Eye,
  Flag,
  Gamepad2,
  Hand,
  LogOut,
  MessageCircle,
  Palette,
  RefreshCw,
  Send,
  Share2,
  Smile,
  Sparkles,
  Trophy,
  Tv,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import {
  COZY_CAFE_MAP,
  DEFAULT_AVATAR_CONFIG,
  EMOTE_LIST,
  QUICK_CHAT_MESSAGES,
  getGameDisplayName,
  shouldUsePhoneController,
  type AvatarConfig,
  type CafeQueueStatusDTO,
  type ChatMessageDTO,
  type Direction,
  type FriendPresenceDTO,
  type InteractableDefinition,
  type UserProfileDTO,
} from "@tablefolk/shared";
import type {
  CafeEngineHandle,
  SyncedPlayerSnapshot,
  SyncedTableSnapshot,
} from "@tablefolk/cafe-engine";
import { AvatarSvg } from "@tablefolk/ui";
import {
  ApiError,
  WS_BASE_URL,
  clearStoredToken,
  enterCafeQueue,
  fetchFriends,
  fetchMyActiveGame,
  fetchMyProfile,
  getStoredToken,
  leaveCafeQueue,
  resolvePrivateCafeCode,
  saveMyAvatar,
  submitPlayerReport,
  upgradeGuestAccount,
  upgradeGuestWithGoogle,
  type ActiveGameRef,
} from "@/lib/api";
import { bgmEngine } from "@/lib/bgm";
import { fpsStore } from "@/lib/fps";
import { soundEngine } from "@/lib/sound";
import {
  TableFolkVoiceEngine,
  VOICE_CHAT_ENABLED,
  type VoiceStateSnapshot,
} from "@/lib/voiceEngine";
import { AudioControlsPopover } from "./AudioControlsPopover";
import { CastToTvModal } from "./CastToTvModal";
import { Dialog } from "./Dialog";
import { FriendsModal } from "./FriendsModal";
import { games } from "./GameShelf";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { LeaderboardModal } from "./LeaderboardModal";
import {
  MobileShortcutModal,
  markJustRegistered,
  shouldShowMobileShortcutPrompt,
} from "./MobileShortcutModal";
import { ProfileStatsModal } from "./ProfileStatsModal";
import { Welcome } from "./Welcome";
import { AvatarCustomizerModal } from "./AvatarCustomizerModal";
import { CafeLobbySwitcherModal } from "./CafeLobbySwitcherModal";
import { CashierTutorialModal } from "./CashierTutorialModal";
import {
  GameIcon,
  emoteIdToIconName,
  gameSlugToIconName,
} from "./GameIcons";
import { BistroPassOverlay } from "./BistroPassOverlay";
import { CafeQueueModal } from "./CafeQueueModal";
import { ChromaFlipOverlay } from "./ChromaFlipOverlay";
import { CrowdHuntOverlay } from "./CrowdHuntOverlay";
import { DawnspireOverlay } from "./DawnspireOverlay";
import { GildedDeedsOverlay } from "./GildedDeedsOverlay";
import { GrandPromenadeOverlay } from "./GrandPromenadeOverlay";
import { HarborreachOverlay } from "./HarborreachOverlay";
import { HearthvaleOverlay } from "./HearthvaleOverlay";
import { LanternWatchOverlay } from "./LanternWatchOverlay";
import { SketchRelayOverlay } from "./SketchRelayOverlay";
import { SkilletRushOverlay } from "./SkilletRushOverlay";
import { SunstoneGuildOverlay } from "./SunstoneGuildOverlay";
import { TableLobbyDrawer } from "./TableLobbyDrawer";
import { TreasureTrailsOverlay } from "./TreasureTrailsOverlay";
import { TvPhoneLobby } from "./TvPhoneLobby";
import { VelvetMasqueOverlay } from "./VelvetMasqueOverlay";
import {
  MobileGamePad,
  useMobilePadMode,
  type MobilePadAction,
  type MobilePadMode,
} from "./MobileGamePad";
import { VoiceChatDock, VoiceProvider } from "./VoiceChatDock";
import { WardrobeModal } from "./WardrobeModal";

function isRoomSocketOpen(room: Room | null): boolean {
  if (!room) return false;
  const conn = room.connection as
    | { isOpen?: boolean; ws?: { readyState?: number } }
    | undefined;
  if (!conn) return false;
  if (typeof conn.isOpen === "boolean") return conn.isOpen;
  if (typeof conn.ws?.readyState === "number") return conn.ws.readyState === 1;
  return true;
}

// Helpers to extract plain JS snapshots from Colyseus MapSchema/ArraySchema safely
interface RawPlayer {
  sessionId: string;
  userId: string;
  displayName: string;
  avatarJson: string;
  x: number;
  y: number;
  facing: string;
  isMoving: boolean;
  carryingGameSlug: string;
  seatedTableId: string;
  seatIndex: number;
  isReady: boolean;
  inGameSessionId: string;
  emote: string;
  emoteSeq: number;
  speechText: string;
  speechSeq: number;
}

interface RawSeat {
  seatIndex: number;
  status: string;
  occupantUserId: string;
  occupantName: string;
  isBot: boolean;
  isReady: boolean;
}

interface RawTable {
  tableId: string;
  name: string;
  category: string;
  capacity: number;
  status: string;
  selectedGameSlug: string;
  hostUserId: string;
  activeGameRoomId: string;
  hasTvDisplay?: boolean;
  seats: Iterable<RawSeat>;
}

interface RawCafeState {
  cafeName: string;
  instanceLabel: string;
  isPrivate: boolean;
  accessCode: string;
  players: { forEach: (cb: (p: RawPlayer) => void) => void };
  tables: { forEach: (cb: (t: RawTable) => void) => void };
}

const avatarParseCache = new Map<string, AvatarConfig>();

function parseAvatarSafe(json: string): AvatarConfig {
  if (!json) return DEFAULT_AVATAR_CONFIG;
  const cached = avatarParseCache.get(json);
  if (cached) return cached;
  try {
    const parsed = JSON.parse(json) as AvatarConfig;
    if (avatarParseCache.size >= 128) {
      const firstKey = avatarParseCache.keys().next().value;
      if (firstKey !== undefined) avatarParseCache.delete(firstKey);
    }
    avatarParseCache.set(json, parsed);
    return parsed;
  } catch {
    return DEFAULT_AVATAR_CONFIG;
  }
}

export function CafeExperience() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteCodeParam = searchParams.get("code")?.trim().toUpperCase() || "";
  const roomIdParam = searchParams.get("room")?.trim() || "";
  const autoSeatTableParam = searchParams.get("table")?.trim() || "";
  const controllerModeParam = searchParams.get("controller") === "1";
  const [preferFullBoard, setPreferFullBoard] = useState(false);
  const [preferWalkableCafe, setPreferWalkableCafe] = useState(false);

  // Auth & Profile state
  const [profile, setProfile] = useState<UserProfileDTO | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);

  // Colyseus + Phaser refs
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<CafeEngineHandle | null>(null);
  const cafeRoomRef = useRef<Room | null>(null);

  // Live synced café state
  const [roomMeta, setRoomMeta] = useState({
    roomId: "",
    cafeName: "Sunlit Oak Café",
    instanceLabel: "Connecting...",
    isPrivate: false,
    accessCode: "",
  });
  const [mySessionId, setMySessionId] = useState("");
  const [players, setPlayers] = useState<SyncedPlayerSnapshot[]>([]);
  const [tables, setTables] = useState<SyncedTableSnapshot[]>([]);
  const [connectionError, setConnectionError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<
    "connecting" | "connected" | "reconnecting" | "queued" | "error"
  >("connecting");
  const [queueStatus, setQueueStatus] = useState<CafeQueueStatusDTO | null>(null);
  const queueStatusRef = useRef<CafeQueueStatusDTO | null>(null);
  queueStatusRef.current = queueStatus;

  // Interactive UI states
  const [nearbyPrompt, setNearbyPrompt] = useState<{
    label: string;
    subtitle: string;
    interactableId: string;
  } | null>(null);
  const [nearbyTableSeat, setNearbyTableSeat] = useState<{
    tableId: string;
    tableName: string;
    seatIndex: number;
  } | null>(null);
  const localPosRef = useRef<{ x: number; y: number }>(COZY_CAFE_MAP.spawnPoint);
  const nearbyTableSeatKeyRef = useRef("");
  const [toast, setToast] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [padPref, setPadPref] = useState<"auto" | "on" | "off">("auto");
  const autoPadMode = useMobilePadMode("auto");
  const [padMode, setPadMode] = useState<MobilePadMode>("desktop");
  const [gamesTablesOpen, setGamesTablesOpen] = useState(false);

  // Modals & Drawers
  const [showMenu, setShowMenu] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState(false);
  const [profileModalUserId, setProfileModalUserId] = useState<string | null>(null);
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);
  const [showMobileShortcut, setShowMobileShortcut] = useState(false);
  const [chatBlockedNotice, setChatBlockedNotice] = useState<string | null>(null);
  const [showWardrobeModal, setShowWardrobeModal] = useState(false);
  const [showCashierModal, setShowCashierModal] = useState(false);
  const [tutorialGameSlug, setTutorialGameSlug] = useState<string>("treasure-trails");
  const [tutorialInitialTab, setTutorialInitialTab] = useState<
    "tour" | "rules" | "clips" | "cards" | "faq"
  >("rules");
  const [tutorialFromWardrobe, setTutorialFromWardrobe] = useState(false);
  const [showLobbySwitcher, setShowLobbySwitcher] = useState(false);
  const [showNoticeBoard, setShowNoticeBoard] = useState(false);
  const [showCastTvModal, setShowCastTvModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const autoSeatedRef = useRef(false);
  const [upgradeEmail, setUpgradeEmail] = useState("");
  const [upgradePassword, setUpgradePassword] = useState("");
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  // Chat & Emotes & Moderation (starts closed on mobile so café floor & table drawer stay uncluttered!)
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadCafeChat, setUnreadCafeChat] = useState(0);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [chatScope, setChatScope] = useState<"cafe" | "table">("cafe");
  const [chatMessages, setChatMessages] = useState<ChatMessageDTO[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [mutedUserIds, setMutedUserIds] = useState<Set<string>>(new Set());
  const [reportTarget, setReportTarget] = useState<{
    userId: string;
    name: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const cafeChatScrollRef = useRef<HTMLDivElement | null>(null);

  // Active Board Game overlay (All 13 games + Guided Tutorial mode) + Rejoin tracker
  const [activeGame, setActiveGame] = useState<{
    gameRoomId: string;
    gameSlug: string;
    isSpectator?: boolean;
    tutorialMode?: boolean;
  } | null>(null);
  const [rejoinGame, setRejoinGame] = useState<ActiveGameRef | null>(null);
  const autoTutorialTriggeredRef = useRef(false);

  // Built-In WebRTC Table, Team & Proximity Café Voice Chat (disabled when VOICE_CHAT_ENABLED is false)
  const voiceEngineRef = useRef<TableFolkVoiceEngine | null>(null);
  if (VOICE_CHAT_ENABLED && !voiceEngineRef.current && typeof window !== "undefined") {
    voiceEngineRef.current = new TableFolkVoiceEngine();
  }
  const [voiceSnap, setVoiceSnap] = useState<VoiceStateSnapshot>(() =>
    voiceEngineRef.current
      ? voiceEngineRef.current.getSnapshot()
      : {
          joined: false,
          connecting: false,
          reconnecting: false,
          channelId: null,
          muted: false,
          deafened: false,
          pushToTalk: false,
          pttHeld: false,
          selfSpeaking: false,
          hasTurn: false,
          turnProvider: "stun-only",
          audioPlaybackBlocked: false,
          error: null,
          peers: [],
          localMutedUserIds: [],
          countsByChannel: {},
        }
  );
  const [voiceChannelOverride, setVoiceChannelOverride] = useState<{
    id: string;
    label: string;
    teamOnly?: boolean;
  } | null>(null);
  const isProximityVoiceRef = useRef(true);

  useEffect(() => {
    const eng = voiceEngineRef.current;
    if (!eng) return;
    const unsub = eng.subscribe(setVoiceSnap);
    return () => {
      unsub();
      eng.dispose();
    };
  }, []);

  const chatOpenRef = useRef(chatOpen);
  const activeGameRef = useRef<{
    gameRoomId: string;
    gameSlug: string;
    isSpectator?: boolean;
    tutorialMode?: boolean;
  } | null>(activeGame);
  const userIdRef = useRef<string | null>(null);
  chatOpenRef.current = chatOpen;
  activeGameRef.current = activeGame;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const handleOverlayExit = useCallback((info?: { finished?: boolean; notice?: string }) => {
    const wasSpectator = Boolean(activeGame?.isSpectator);
    const wasTutorial = Boolean(activeGame?.tutorialMode);
    setActiveGame(null);
    if (info?.notice) showToast(info.notice);
    if (wasTutorial) {
      cafeRoomRef.current?.send("cafe.endTutorial");
      setRejoinGame(null);
      return;
    }
    if (wasSpectator) return;
    if (info?.finished) {
      setRejoinGame(null);
    } else {
      void fetchMyActiveGame()
        .then((ag) => setRejoinGame(ag))
        .catch(() => {});
    }
  }, [activeGame?.isSpectator, activeGame?.tutorialMode, showToast]);

  const handleStartGuidedTutorial = useCallback(
    (slug: string) => {
      const validSlugs = new Set<string>(games.map((g) => g.slug));
      const safeSlug = validSlugs.has(slug) ? slug : "treasure-trails";
      if (!cafeRoomRef.current) {
        showToast("Connecting to café — please try again in a moment!");
        return;
      }
      setShowCashierModal(false);
      setShowWardrobeModal(false);
      showToast("Starting Guided Tutorial match with Café Bots...");
      cafeRoomRef.current.send("cafe.startTutorial", { gameSlug: safeSlug });
    },
    [showToast]
  );

  const handleShareInvite = useCallback(async () => {
    if (typeof window === "undefined") return;
    const url =
      roomMeta.isPrivate && roomMeta.accessCode
        ? `${window.location.origin}/cafe?code=${roomMeta.accessCode}`
        : roomMeta.roomId
          ? `${window.location.origin}/cafe?room=${roomMeta.roomId}`
          : `${window.location.origin}/cafe`;

    const shareText =
      roomMeta.isPrivate && roomMeta.accessCode
        ? `Join my private TableFolk Café (${roomMeta.cafeName})! Code: ${roomMeta.accessCode}`
        : `Come hang out & play board games with me at ${roomMeta.cafeName}!`;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Join me on TableFolk!",
          text: shareText,
          url,
        });
        return;
      } catch (err) {
        // User cancelled share sheet -> do nothing; other errors fall back to clipboard copy
        if ((err as Error)?.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(true);
      showToast(
        roomMeta.isPrivate && roomMeta.accessCode
          ? `Invite link copied! Code: ${roomMeta.accessCode}`
          : "Café invite link copied! Send it to friends."
      );
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast(`Share this link: ${url}`);
    }
  }, [roomMeta.accessCode, roomMeta.cafeName, roomMeta.isPrivate, roomMeta.roomId, showToast]);

  const handlePadMove = useCallback((dx: number, dy: number) => {
    engineRef.current?.setJoystickVector(dx, dy);
  }, []);

  // Restore profile from stored JWT token
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    fetchMyProfile()
      .then((p) => setProfile(p))
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
          clearStoredToken();
        } else {
          setGuestError((err as Error).message);
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);

  // (Phaser pause state is synced below once activeGame and showTvPhoneLobby are derived)

  const handleInteract = useCallback((obj: InteractableDefinition) => {
    if (obj.type === "cashier") setShowCashierModal(true);
    else if (obj.type === "wardrobe") setShowWardrobeModal(true);
    else if (obj.type === "notice_board") setShowNoticeBoard(true);
    else if (obj.type === "exit") setShowLobbySwitcher(true);
  }, []);

  const [engineReady, setEngineReady] = useState(false);
  const connectSeqRef = useRef(0);
  const lastCafeTargetRef = useRef<
    { roomId?: string; accessCode?: string } | undefined
  >(undefined);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const pongWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalLeaveRef = useRef(false);
  const lastWakeCheckAtRef = useRef(0);
  const connectToCafeRef = useRef<
    ((
      opts?: { roomId?: string; accessCode?: string },
      meta?: { isReconnect?: boolean; queuePass?: string }
    ) => Promise<void>) | null
  >(null);

  const userId = profile?.userId ?? null;
  userIdRef.current = userId;

  const latestPlayersRef = useRef<SyncedPlayerSnapshot[]>([]);
  const latestTablesRef = useRef<SyncedTableSnapshot[]>([]);
  const lastUiSigRef = useRef("");

  const refreshNearbyTableSeat = useCallback((x: number, y: number) => {
    let best: { tableId: string; tableName: string; seatIndex: number; dist: number } | null = null;
    for (const tbl of COZY_CAFE_MAP.tables) {
      const tableDist = Math.hypot(x - tbl.x, y - tbl.y);
      if (tableDist > tbl.interactionRadius + 36) continue;
      const liveTable = latestTablesRef.current.find((t) => t.tableId === tbl.id);
      if (liveTable?.status === "IN_PROGRESS") continue;
      for (const seatDef of tbl.seats) {
        const liveSeat = liveTable?.seats.find((s) => s.seatIndex === seatDef.seatIndex);
        if (liveSeat && liveSeat.status !== "AVAILABLE") continue;
        const d = Math.hypot(x - seatDef.x, y - seatDef.y);
        if (!best || d < best.dist) {
          best = {
            tableId: tbl.id,
            tableName: tbl.name,
            seatIndex: seatDef.seatIndex,
            dist: d,
          };
        }
      }
    }
    const nextKey = best ? `${best.tableId}:${best.seatIndex}` : "";
    if (nextKey !== nearbyTableSeatKeyRef.current) {
      nearbyTableSeatKeyRef.current = nextKey;
      setNearbyTableSeat(
        best
          ? { tableId: best.tableId, tableName: best.tableName, seatIndex: best.seatIndex }
          : null
      );
    }
  }, []);

  // Mount Phaser 3 engine dynamically on client once authenticated
  useEffect(() => {
    if (!userId || !mountRef.current) return;
    let disposed = false;

    import("@tablefolk/cafe-engine").then(({ mountCafeEngine }) => {
      if (disposed || !mountRef.current) return;
      const handle = mountCafeEngine(
        mountRef.current,
        {
          onLocalMove: (payload) => {
            localPosRef.current = { x: payload.x, y: payload.y };
            refreshNearbyTableSeat(payload.x, payload.y);
            cafeRoomRef.current?.send("player.move", payload);
          },
          onChairClick: (tableId, seatIndex) => {
            cafeRoomRef.current?.send("table.reserveSeat", { tableId, seatIndex });
          },
          onSpectateTable: (tableId) => {
            cafeRoomRef.current?.send("table.spectate", { tableId });
          },
          onInteract: handleInteract,
          onNearbyPromptChange: setNearbyPrompt,
          onFrameRendered: fpsStore.recordFrame,
        },
        { maxFps: fpsStore.getTargetFps() }
      );
      engineRef.current = handle;
      setEngineReady(true);
    });

    return () => {
      disposed = true;
      setEngineReady(false);
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, [userId, handleInteract, refreshNearbyTableSeat]);

  // Live FPS limit sync into Phaser engine whenever user adjusts Frame Rate setting
  useEffect(() => {
    if (!engineReady) return;
    const syncFps = () => {
      engineRef.current?.setMaxFps(fpsStore.getTargetFps());
    };
    syncFps();
    return fpsStore.subscribe(syncFps);
  }, [engineReady]);

  // Push initial sessionId + cached snapshots into Phaser ONLY when engine mounts or room changes
  useEffect(() => {
    if (!engineReady || !engineRef.current) return;
    if (mySessionId) {
      engineRef.current.setLocalSessionId(mySessionId);
    }
    if (latestPlayersRef.current.length > 0) {
      engineRef.current.syncPlayers(latestPlayersRef.current);
    }
    if (latestTablesRef.current.length > 0) {
      engineRef.current.syncTables(latestTablesRef.current);
    }
  }, [engineReady, mySessionId]);

  const clearReconnectTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pongWatchdogRef.current) {
      clearTimeout(pongWatchdogRef.current);
      pongWatchdogRef.current = null;
    }
  }, []);

  const scheduleReconnect = useCallback(() => {
    if (intentionalLeaveRef.current) return;
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    const attempt = reconnectAttemptRef.current;
    const delayMs = [900, 1800, 3500, 5000, 7000][Math.min(attempt, 4)]!;
    reconnectAttemptRef.current = attempt + 1;
    setConnectionStatus("reconnecting");
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      void connectToCafeRef.current?.(lastCafeTargetRef.current, {
        isReconnect: true,
      });
    }, delayMs);
  }, []);

  const connectToCafe = useCallback(
    async (
      opts?: { roomId?: string; accessCode?: string },
      meta?: { isReconnect?: boolean; queuePass?: string }
    ) => {
      const token = getStoredToken();
      if (!token) return;

      const isReconnect = Boolean(meta?.isReconnect);
      clearReconnectTimers();
      intentionalLeaveRef.current = false;
      if (!isReconnect) {
        reconnectAttemptRef.current = 0;
        lastCafeTargetRef.current = opts;
      }

      const mySeq = ++connectSeqRef.current;
      setConnectionStatus(isReconnect ? "reconnecting" : "connecting");

      // Check server capacity & acquire a short-lived admission pass BEFORE leaving any existing room
      // so guests switching cafés or reconnecting to active matches never lose their spot!
      let queuePass = meta?.queuePass;
      if (!queuePass) {
        try {
          const entry = await enterCafeQueue();
          if (mySeq !== connectSeqRef.current) return;
          if (entry.status === "queued") {
            setQueueStatus(entry);
            setConnectionStatus("queued");
            return;
          }
          setQueueStatus(null);
          queuePass = entry.passToken;
        } catch (qErr) {
          // If the queue pre-check itself fails due to network wakeup, let Colyseus connect/retry handle it
          console.warn("Queue pre-check skipped:", qErr);
        }
      } else {
        setQueueStatus(null);
      }

      if (cafeRoomRef.current) {
        const old = cafeRoomRef.current;
        voiceEngineRef.current?.attachRoom(null);
        cafeRoomRef.current = null;
        try {
          await old.leave();
        } catch {
          // Ignore errors closing a dead socket
        }
      }

      try {
        const client = new ColyseusClient(WS_BASE_URL);
        let room: Room;

        if (opts?.roomId) {
          try {
            room = await client.joinById(opts.roomId, {
              token,
              accessCode: opts.accessCode,
              queuePass,
            });
          } catch (roomErr) {
            if (String((roomErr as Error)?.message || "").includes("CAFE_QUEUE_REQUIRED")) {
              throw roomErr;
            }
            // If a specific room expired (while sleeping or from an older shared link), fall back gracefully!
            if (opts.accessCode) {
              if (isReconnect) {
                const resolved = await resolvePrivateCafeCode(opts.accessCode);
                room = await client.joinById(resolved.roomId, {
                  token,
                  accessCode: resolved.accessCode,
                  queuePass,
                });
              } else {
                throw roomErr;
              }
            } else {
              room = await client.joinOrCreate("cafe", { token, queuePass });
              if (!isReconnect) {
                showToast("That café room closed — joined an active Sunlit Oak Café!");
              }
            }
          }
        } else if (opts?.accessCode) {
          const resolved = await resolvePrivateCafeCode(opts.accessCode);
          room = await client.joinById(resolved.roomId, {
            token,
            accessCode: resolved.accessCode,
            queuePass,
          });
        } else {
          room = await client.joinOrCreate("cafe", { token, queuePass });
        }

        // Guard against React StrictMode unmount or newer switch request
        if (mySeq !== connectSeqRef.current) {
          void room.leave();
          return;
        }

        cafeRoomRef.current = room;
        voiceEngineRef.current?.attachRoom(room);
        reconnectAttemptRef.current = 0;
        lastCafeTargetRef.current = {
          roomId: room.roomId,
          accessCode: opts?.accessCode,
        };
        lastUiSigRef.current = "";
        setMySessionId(room.sessionId);
        engineRef.current?.setLocalSessionId(room.sessionId);
        setConnectionStatus("connected");

        let lastTablesSig = "";
        const syncFromState = (raw: RawCafeState) => {
          const nextPlayers: SyncedPlayerSnapshot[] = [];
          raw.players?.forEach((p) => {
            nextPlayers.push({
              sessionId: p.sessionId,
              userId: p.userId,
              displayName: p.displayName,
              avatarConfig: parseAvatarSafe(p.avatarJson),
              x: p.x,
              y: p.y,
              facing: (p.facing as Direction) || "south",
              isMoving: Boolean(p.isMoving),
              carryingGameSlug: p.carryingGameSlug || "",
              seatedTableId: p.seatedTableId || "",
              seatIndex: p.seatIndex ?? -1,
              inGameSessionId: p.inGameSessionId || "",
              emote: p.emote || "",
              emoteSeq: p.emoteSeq || 0,
              speechText: p.speechText || "",
              speechSeq: p.speechSeq || 0,
            });
          });

          const nextTables: SyncedTableSnapshot[] = [];
          raw.tables?.forEach((t) => {
            const seatArr = Array.from(t.seats || []).map((s) => ({
              seatIndex: s.seatIndex,
              status: s.status,
              occupantUserId: s.occupantUserId || "",
              occupantName: s.occupantName,
              isBot: Boolean(s.isBot),
              isReady: Boolean(s.isReady),
            }));
            nextTables.push({
              tableId: t.tableId,
              name: t.name,
              category: t.category,
              capacity: t.capacity,
              status: t.status,
              selectedGameSlug: t.selectedGameSlug,
              hostUserId: t.hostUserId,
              activeGameRoomId: t.activeGameRoomId,
              hasTvDisplay: Boolean(t.hasTvDisplay),
              seats: seatArr,
            });
          });

          if (raw.accessCode) {
            lastCafeTargetRef.current = {
              roomId: room.roomId,
              accessCode: raw.accessCode,
            };
          }

          // Push directly to Phaser at full speed with ZERO React re-render overhead!
          latestPlayersRef.current = nextPlayers;
          latestTablesRef.current = nextTables;
          engineRef.current?.syncPlayers(nextPlayers);

          let tablesSig = "";
          for (const t of nextTables) {
            tablesSig += `${t.tableId}:${t.status}:${t.selectedGameSlug}:${t.hostUserId}:${t.activeGameRoomId}:${t.hasTvDisplay ? 1 : 0}:`;
            for (const s of t.seats) {
              tablesSig += `${s.status},${s.occupantUserId},${s.occupantName},${s.isBot ? 1 : 0},${s.isReady ? 1 : 0}|`;
            }
            tablesSig += ";";
          }
          if (tablesSig !== lastTablesSig) {
            lastTablesSig = tablesSig;
            engineRef.current?.syncTables(nextTables);
          }

          const localP = nextPlayers.find((p) => p.sessionId === room.sessionId);
          if (localP) {
            localPosRef.current = { x: localP.x, y: localP.y };
            refreshNearbyTableSeat(localP.x, localP.y);
          }

          // Feed live café coordinates into Spatial Proximity Voice (zero React overhead!)
          if (voiceEngineRef.current) {
            const posMap = new Map<string, { x: number; y: number }>();
            for (const p of nextPlayers) {
              posMap.set(p.userId, { x: p.x, y: p.y });
            }
            voiceEngineRef.current.updateSpatialPositions(
              localP ? { x: localP.x, y: localP.y } : null,
              posMap,
              isProximityVoiceRef.current
            );
          }

          // Only re-render React HUD when non-movement UI data actually changes!
          const uiSig = JSON.stringify({
            cafeName: raw.cafeName,
            instanceLabel: raw.instanceLabel,
            accessCode: raw.accessCode,
            players: nextPlayers.map((p) => [
              p.sessionId,
              p.displayName,
              p.carryingGameSlug,
              p.seatedTableId,
              p.seatIndex,
              p.inGameSessionId,
            ]),
            tables: nextTables,
          });

          if (uiSig !== lastUiSigRef.current) {
            lastUiSigRef.current = uiSig;
            setRoomMeta({
              roomId: room.roomId,
              cafeName: raw.cafeName || "Sunlit Oak Café",
              instanceLabel: raw.instanceLabel || "Public",
              isPrivate: Boolean(raw.isPrivate),
              accessCode: raw.accessCode || "",
            });
            setPlayers(nextPlayers);
            setTables(nextTables);
          }
        };

        room.onStateChange((state) => {
          syncFromState(state as unknown as RawCafeState);
        });

        // Also flush immediately if initial state already decoded
        if (room.state) {
          syncFromState(room.state as unknown as RawCafeState);
        }

        // If player scanned a TV QR code (?table=...), teleport straight into an open chair!
        if (autoSeatTableParam && !autoSeatedRef.current) {
          autoSeatedRef.current = true;
          room.send("table.quickSeat", { tableId: autoSeatTableParam });
          if (controllerModeParam) {
            bgmEngine.setMuted(true);
          }
        }

        room.onMessage("cafe.pong", () => {
          if (pongWatchdogRef.current) {
            clearTimeout(pongWatchdogRef.current);
            pongWatchdogRef.current = null;
          }
        });

        room.onMessage("game.rejoinAvailable", (ag: ActiveGameRef) => {
          setRejoinGame(ag);
        });

        room.onMessage("chat.received", (msg: ChatMessageDTO) => {
          setChatMessages((prev) => [...prev.slice(-59), msg]);
          if (!chatOpenRef.current && msg.senderUserId !== userIdRef.current) {
            setUnreadCafeChat((c) => c + 1);
          }
        });

        room.onMessage("chat.blocked", (p?: { reason?: string }) => {
          const msg =
            p?.reason || "Message blocked by family-friendly chat filter.";
          showToast(msg);
          setChatBlockedNotice(msg);
          setTimeout(() => {
            setChatBlockedNotice((curr) => (curr === msg ? null : curr));
          }, 5000);
        });

        room.onMessage("cafe.error", (p: { message: string }) => {
          showToast(p.message);
        });

        room.onMessage("cafe.notice", (p: { message: string }) => {
          showToast(p.message);
        });

        room.onMessage("player.emoted", () => {
          soundEngine.playEmotePop();
        });

        room.onMessage(
          "table.gameStarted",
          (p: { tableId: string; gameRoomId: string; gameSlug: string }) => {
            soundEngine.playTurnChime();
            const slug = p.gameSlug || "treasure-trails";
            setRejoinGame({
              gameRoomId: p.gameRoomId,
              cafeRoomId: room.roomId,
              tableId: p.tableId,
              gameSlug: slug,
              startedAt: Date.now(),
            });
            setActiveGame({ gameRoomId: p.gameRoomId, gameSlug: slug });
          }
        );

        room.onMessage(
          "table.spectateStarted",
          (p: {
            tableId: string;
            tableName?: string;
            gameRoomId: string;
            gameSlug: string;
          }) => {
            const slug = p.gameSlug || "treasure-trails";
            showToast(`Spectating ${p.tableName || "live match"}!`);
            setActiveGame({
              gameRoomId: p.gameRoomId,
              gameSlug: slug,
              isSpectator: true,
            });
          }
        );

        room.onMessage(
          "cafe.tutorialStarted",
          (p: { gameRoomId: string; gameSlug: string }) => {
            soundEngine.playTurnChime();
            setShowCashierModal(false);
            setShowWardrobeModal(false);
            setActiveGame({
              gameRoomId: p.gameRoomId,
              gameSlug: p.gameSlug || "treasure-trails",
              tutorialMode: true,
            });
          }
        );

        // If arrived via /cafe?tutorial=<slug>, immediately launch the guided bot match!
        const urlTutorial = searchParams?.get("tutorial");
        if (urlTutorial && !autoTutorialTriggeredRef.current) {
          const validSlugs = new Set<string>(games.map((g) => g.slug));
          if (validSlugs.has(urlTutorial)) {
            autoTutorialTriggeredRef.current = true;
            setTimeout(() => {
              room.send("cafe.startTutorial", { gameSlug: urlTutorial });
            }, 350);
          }
        }

        room.onLeave(() => {
          if (mySeq !== connectSeqRef.current || intentionalLeaveRef.current) return;
          cafeRoomRef.current = null;
          voiceEngineRef.current?.attachRoom(null);
          scheduleReconnect();
        });
      } catch (err) {
        if (mySeq !== connectSeqRef.current) return;
        const errMsg = String((err as Error)?.message || "");
        if (errMsg.includes("CAFE_QUEUE_REQUIRED")) {
          try {
            const entry = await enterCafeQueue();
            if (mySeq !== connectSeqRef.current) return;
            if (entry.status === "admitted" && entry.passToken) {
              void connectToCafeRef.current?.(opts, {
                isReconnect,
                queuePass: entry.passToken,
              });
              return;
            }
            setQueueStatus(entry);
            setConnectionStatus("queued");
            return;
          } catch {
            // Fall through to standard error handling
          }
        }
        console.error("Cafe connection error:", err);
        if (isReconnect && reconnectAttemptRef.current < 5) {
          scheduleReconnect();
          return;
        }
        setConnectionStatus("error");
        setConnectionError(errMsg || "Could not connect to the café.");
      }
    },
    [clearReconnectTimers, refreshNearbyTableSeat, scheduleReconnect, showToast]
  );

  connectToCafeRef.current = connectToCafe;

  // Connect automatically once authenticated userId is ready + check for any active match to rejoin
  useEffect(() => {
    if (!userId) return;
    void connectToCafe(
      inviteCodeParam
        ? { accessCode: inviteCodeParam }
        : roomIdParam
          ? { roomId: roomIdParam }
          : undefined
    );
    void fetchMyActiveGame()
      .then((ag) => {
        if (ag) setRejoinGame(ag);
      })
      .catch(() => {});

    return () => {
      intentionalLeaveRef.current = true;
      connectSeqRef.current += 1;
      clearReconnectTimers();
      const current = cafeRoomRef.current;
      cafeRoomRef.current = null;
      voiceEngineRef.current?.attachRoom(null);
      void current?.leave();
    };
  }, [userId, inviteCodeParam, roomIdParam, connectToCafe, clearReconnectTimers]);

  // Recover seamlessly when returning from mobile browser minimize / sleep / network switch!
  useEffect(() => {
    if (!userId) return;

    const handleResume = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastWakeCheckAtRef.current < 450) return;
      lastWakeCheckAtRef.current = now;

      // Clear any stuck touch/keyboard state and wake Phaser loop if visible
      engineRef.current?.resetInput();
      if (!activeGameRef.current) {
        engineRef.current?.setPaused(false);
        void fetchMyActiveGame()
          .then((ag) => setRejoinGame(ag))
          .catch(() => {});
      }

      if (queueStatusRef.current) {
        // Stay cleanly inside the waiting list while queued
        return;
      }

      const room = cafeRoomRef.current;
      if (!isRoomSocketOpen(room)) {
        reconnectAttemptRef.current = 0;
        void connectToCafeRef.current?.(lastCafeTargetRef.current, {
          isReconnect: true,
        });
        return;
      }

      // Socket claims open — verify it's not a half-open mobile zombie socket via ping watchdog
      if (pongWatchdogRef.current) clearTimeout(pongWatchdogRef.current);
      try {
        room!.send("cafe.ping");
        pongWatchdogRef.current = setTimeout(() => {
          pongWatchdogRef.current = null;
          if (intentionalLeaveRef.current) return;
          const dead = cafeRoomRef.current;
          cafeRoomRef.current = null;
          try {
            void dead?.leave(false);
          } catch {
            // ignore
          }
          reconnectAttemptRef.current = 0;
          void connectToCafeRef.current?.(lastCafeTargetRef.current, {
            isReconnect: true,
          });
        }, 3500);
      } catch {
        reconnectAttemptRef.current = 0;
        void connectToCafeRef.current?.(lastCafeTargetRef.current, {
          isReconnect: true,
        });
      }
    };

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("pageshow", handleResume);
    window.addEventListener("online", handleResume);
    return () => {
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("pageshow", handleResume);
      window.removeEventListener("online", handleResume);
    };
  }, [userId]);

  // Automatic 4-second heartbeat & auto-entry polling while on the Café Waiting List
  useEffect(() => {
    if (connectionStatus !== "queued") return;
    let active = true;
    const poll = async () => {
      try {
        const entry = await enterCafeQueue();
        if (!active) return;
        if (entry.status === "admitted" && entry.passToken) {
          soundEngine.playTurnChime();
          setQueueStatus(null);
          showToast("A chair opened up — stepping inside Sunlit Oak Café!");
          void connectToCafeRef.current?.(lastCafeTargetRef.current, {
            queuePass: entry.passToken,
          });
          return;
        }
        setQueueStatus(entry);
      } catch {
        // Keep polling gently through brief network blips
      }
    };
    const interval = setInterval(() => {
      void poll();
    }, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [connectionStatus, showToast]);

  const myPlayer = useMemo(
    () => players.find((p) => p.sessionId === mySessionId) ?? null,
    [players, mySessionId]
  );

  const mySeatedTable = useMemo(
    () =>
      myPlayer?.seatedTableId
        ? tables.find((t) => t.tableId === myPlayer.seatedTableId) ?? null
        : null,
    [myPlayer, tables]
  );

  useEffect(() => {
    if (!mySeatedTable) setChatScope("cafe");
    if (mySeatedTable || activeGame) setGamesTablesOpen(false);
  }, [mySeatedTable, activeGame]);

  useEffect(() => {
    refreshNearbyTableSeat(localPosRef.current.x, localPosRef.current.y);
  }, [tables, refreshNearbyTableSeat]);

  // If the table for a known rejoinGame finished while we're in the café, clear the stale banner!
  useEffect(() => {
    if (!rejoinGame) return;
    if (rejoinGame.cafeRoomId && rejoinGame.cafeRoomId !== roomMeta.roomId) return;
    const tbl = tables.find((t) => t.tableId === rejoinGame.tableId);
    if (tbl && tbl.activeGameRoomId !== rejoinGame.gameRoomId) {
      setRejoinGame(null);
    }
  }, [tables, rejoinGame, roomMeta.roomId]);

  const effectiveRejoinGame = useMemo(() => {
    if (rejoinGame) {
      return {
        gameRoomId: rejoinGame.gameRoomId,
        gameSlug: rejoinGame.gameSlug || "treasure-trails",
      };
    }
    if (mySeatedTable?.status === "IN_PROGRESS" && mySeatedTable.activeGameRoomId) {
      return {
        gameRoomId: mySeatedTable.activeGameRoomId,
        gameSlug:
          mySeatedTable.selectedGameSlug ||
          (mySeatedTable.capacity < 3 ? "hearthvale" : "treasure-trails"),
      };
    }
    return null;
  }, [rejoinGame, mySeatedTable]);

  const myReady = useMemo(() => {
    if (!mySeatedTable || !myPlayer) return false;
    return mySeatedTable.seats[myPlayer.seatIndex]?.isReady ?? false;
  }, [mySeatedTable, myPlayer]);

  const isTvConnectedToMyTable = Boolean(mySeatedTable?.hasTvDisplay);
  const isTvControllerSession = controllerModeParam || isTvConnectedToMyTable;
  const showTvPhoneLobby = Boolean(
    isTvControllerSession && !preferWalkableCafe && !activeGame && profile
  );

  // Auto-mute phone music whenever casting to a Living Room TV so room audio plays from TV speakers
  useEffect(() => {
    if (isTvControllerSession) {
      bgmEngine.setMuted(true);
    }
  }, [isTvControllerSession]);

  // Reset full-board escape override on every new match so controller phones launch straight into TV Pad mode
  useEffect(() => {
    setPreferFullBoard(false);
  }, [activeGame?.gameRoomId]);

  // Keep Phaser paused while either a board game OR the lightweight Jackbox TV Phone Lobby is open
  useEffect(() => {
    engineRef.current?.setPaused(Boolean(activeGame) || showTvPhoneLobby);
  }, [activeGame, showTvPhoneLobby]);

  const targetVoiceChannel = useMemo(() => {
    if (voiceChannelOverride) {
      return {
        id: voiceChannelOverride.id,
        label: voiceChannelOverride.label,
        isProximity: false,
      };
    }
    if (mySeatedTable && roomMeta.roomId) {
      return {
        id: `table:${roomMeta.roomId}:${mySeatedTable.tableId}`,
        label: `${mySeatedTable.name} Voice`,
        isProximity: false,
      };
    }
    if (activeGame) {
      return {
        id: `game:${activeGame.gameRoomId}`,
        label: "Table Voice",
        isProximity: false,
      };
    }
    return {
      id: roomMeta.roomId ? `cafe:${roomMeta.roomId}` : "cafe:lobby",
      label: "Café Proximity",
      isProximity: true,
    };
  }, [voiceChannelOverride, mySeatedTable, activeGame, roomMeta.roomId]);

  isProximityVoiceRef.current = targetVoiceChannel.isProximity;

  // A pending permission prompt belongs to the audience shown when Join was pressed.
  useEffect(() => {
    const engine = voiceEngineRef.current;
    if (engine?.getSnapshot().connecting) engine.leave();
  }, [targetVoiceChannel.id]);

  // Seamlessly switch voice channel when sitting at a table, entering Versus team, or returning!
  useEffect(() => {
    const eng = voiceEngineRef.current;
    if (!eng || !voiceSnap.joined) return;
    if (targetVoiceChannel.id && voiceSnap.channelId !== targetVoiceChannel.id) {
      eng.switchChannel(targetVoiceChannel.id);
    }
  }, [targetVoiceChannel.id, voiceSnap.joined, voiceSnap.channelId]);

  const speakingUserIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of voiceSnap.peers) {
      if (p.speaking && !voiceSnap.deafened && !voiceSnap.localMutedUserIds.includes(p.userId)) set.add(p.userId);
    }
    if (voiceSnap.joined && voiceSnap.selfSpeaking && profile?.userId) {
      set.add(profile.userId);
    }
    return set;
  }, [voiceSnap.peers, voiceSnap.joined, voiceSnap.selfSpeaking, voiceSnap.deafened, voiceSnap.localMutedUserIds, profile?.userId]);

  const visibleChat = useMemo(
    () =>
      chatMessages.filter((m) => {
        if (mutedUserIds.has(m.senderUserId)) return false;
        if (chatScope === "table") return m.scope === "table";
        return true;
      }),
    [chatMessages, mutedUserIds, chatScope]
  );

  // Auto-scroll Café Chat to the latest message whenever opened, switched scope, or new msg arrives
  useEffect(() => {
    if (!chatOpen || activeGame) return;
    setUnreadCafeChat(0);
    const scrollBottom = () => {
      const el = cafeChatScrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    };
    scrollBottom();
    const raf = requestAnimationFrame(scrollBottom);
    return () => cancelAnimationFrame(raf);
  }, [chatOpen, chatScope, visibleChat.length, activeGame]);

  // Background Music (BGM): switch between lobby and active game track seamlessly
  useEffect(() => {
    if (!profile?.userId) return;
    bgmEngine.setTrack(activeGame?.gameSlug ?? "lobby");
  }, [profile?.userId, activeGame?.gameSlug]);

  // Stop BGM cleanly if leaving the café view entirely
  useEffect(() => {
    return () => {
      bgmEngine.setTrack(null);
    };
  }, []);

  // Duck BGM gently while connected to voice chat
  useEffect(() => {
    bgmEngine.setVoiceDucking(voiceSnap.joined);
  }, [voiceSnap.joined]);

  // Unlock BGM on first pointer or keyboard interaction
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onFirstGesture = () => {
      bgmEngine.unlock();
    };
    window.addEventListener("pointerdown", onFirstGesture, { once: true, passive: true });
    window.addEventListener("keydown", onFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("keydown", onFirstGesture);
    };
  }, []);

  // Poll pending friend requests badge for registered players
  useEffect(() => {
    if (!profile || profile.isGuest) {
      setPendingFriendRequests(0);
      return;
    }
    let cancelled = false;
    const refreshPending = () => {
      fetchFriends()
        .then((res) => {
          if (!cancelled) setPendingFriendRequests(res.incoming.length);
        })
        .catch(() => {});
    };
    refreshPending();
    const timer = setInterval(refreshPending, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [profile]);

  // One-time Mobile Home Screen Shortcut tutorial ONLY for newly registered users
  useEffect(() => {
    if (!profile || profile.isGuest) return;
    if (!shouldShowMobileShortcutPrompt(profile)) return;
    const timer = setTimeout(() => {
      setShowMobileShortcut(true);
    }, 900);
    return () => clearTimeout(timer);
  }, [profile]);

  const handleJoinFriendCafe = useCallback(
    (presence: FriendPresenceDTO) => {
      if (presence.cafeRoomId && presence.cafeRoomId === roomMeta.roomId) {
        showToast("You're already in the same café!");
        return;
      }
      if (presence.isPrivateCafe && presence.accessCode) {
        showToast(`Joining ${presence.cafeName || "friend's private café"}...`);
        void connectToCafe({
          roomId: presence.cafeRoomId || undefined,
          accessCode: presence.accessCode,
        });
      } else if (presence.cafeRoomId) {
        showToast(`Joining ${presence.cafeName || "friend's café"}...`);
        void connectToCafe({ roomId: presence.cafeRoomId });
      }
    },
    [connectToCafe, roomMeta.roomId, showToast]
  );

  const cafeVisitorPreviews = useMemo(
    () =>
      players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        avatarConfig: p.avatarConfig,
        inGameSessionId: p.inGameSessionId,
        seatedTableId: p.seatedTableId,
      })),
    [players]
  );

  if (!authChecked) {
    return <div className="grid min-h-dvh place-items-center font-display text-lg" role="status">Opening the café…</div>;
  }
  if (!profile) {
    return (
      <Welcome
        onAuthenticated={setProfile}
        initialError={guestError}
        inviteCode={inviteCodeParam}
        roomId={roomIdParam}
        tutorial={searchParams.get("tutorial")}
      />
    );
  }

  const cafePadForceMode: "auto" | MobilePadMode | "hidden" =
    padPref === "off"
      ? "hidden"
      : padPref === "on" && autoPadMode === "desktop"
        ? "landscape"
        : "auto";
  const isCafePadActive =
    !mySeatedTable &&
    !activeGame &&
    (padPref === "off" ? false : padPref === "on" ? true : autoPadMode !== "desktop");

  const cafePadMainAction: MobilePadAction = nearbyPrompt
    ? {
        id: "interact",
        label:
          nearbyPrompt.interactableId === "cashier"
            ? "Talk"
            : nearbyPrompt.interactableId === "exit"
              ? "Cafés"
              : "Open",
        ariaLabel: `${nearbyPrompt.label} — ${nearbyPrompt.subtitle}`,
        keyShortcut: "E",
        icon: <Sparkles />,
        tone: "sage",
        active: true,
        pulse: true,
        onPress: () => engineRef.current?.triggerNearbyInteract(),
      }
    : nearbyTableSeat
      ? {
          id: "sit",
          label: "Sit",
          ariaLabel: `Sit at ${nearbyTableSeat.tableName}`,
          icon: <Armchair />,
          tone: "sage",
          active: true,
          pulse: true,
          onPress: () =>
            cafeRoomRef.current?.send("table.reserveSeat", {
              tableId: nearbyTableSeat.tableId,
              seatIndex: nearbyTableSeat.seatIndex,
            }),
        }
      : {
          id: "wave",
          label: "Wave",
          ariaLabel: "Wave emote",
          icon: <Hand />,
          tone: "sage",
          onPress: () => cafeRoomRef.current?.send("player.emote", { emote: "wave" }),
        };

  const cafePadSkills: MobilePadAction[] = [
    {
      id: "emote",
      label: "Emote",
      ariaLabel: "Open emote picker",
      icon: <Smile />,
      tone: "amber",
      active: emoteOpen,
      onPress: () => {
        setChatOpen(false);
        setGamesTablesOpen(false);
        setEmoteOpen((v) => !v);
      },
    },
    {
      id: "chat",
      label: "Chat",
      ariaLabel: "Toggle café chat",
      icon: <MessageCircle />,
      tone: "neutral",
      active: chatOpen,
      badge: !chatOpen && unreadCafeChat > 0 ? unreadCafeChat : undefined,
      onPress: () => {
        setEmoteOpen(false);
        setGamesTablesOpen(false);
        setChatOpen((v) => !v);
        setUnreadCafeChat(0);
      },
    },
    {
      id: "games-tables",
      label: "Games",
      ariaLabel: "Browse Games or Open Tables",
      icon: <LibraryBig />,
      tone: "ocean",
      active: gamesTablesOpen || showWardrobeModal || showNoticeBoard,
      onPress: () => {
        setEmoteOpen(false);
        setChatOpen(false);
        setGamesTablesOpen((v) => !v);
      },
    },
  ];

  return (
    <VoiceProvider session={VOICE_CHAT_ENABLED && voiceEngineRef.current && roomMeta.roomId ? {
      engine: voiceEngineRef.current,
      snapshot: voiceSnap,
      myUserId: profile.userId,
      targetChannelId: targetVoiceChannel.id,
      channelLabel: targetVoiceChannel.label,
      isProximity: targetVoiceChannel.isProximity,
    } : null}>
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#F3E7D3] select-none">
      {/* Walkable Phaser 3 Café Stage (shrinks cleanly above Portrait Game Boy deck; full-bleed on Landscape/Desktop) */}
      <div className="relative min-h-0 flex-1 w-full overflow-hidden">
        <div ref={mountRef} className="h-full w-full" />

        {/* Mobile Floating Voice Pill while walking with MobileGamePad */}
        {VOICE_CHAT_ENABLED && isCafePadActive && (
          <div className="pointer-events-auto absolute right-2.5 top-16 z-20 short:top-12">
            <VoiceChatDock variant="cafe" />
          </div>
        )}

        {/* NEARBY INTERACTABLE FLOATING PROMPT (Cashier / Wardrobe / Board / Exit) */}
        {nearbyPrompt && !mySeatedTable && (
          <button
            type="button"
            onClick={() => engineRef.current?.triggerNearbyInteract()}
            className={
              isCafePadActive
                ? "absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-2xl border-2 border-sage-500 bg-oat-50/95 px-4 py-2 shadow-cozy backdrop-blur transition active:scale-95"
                : "nearby-action fixed bottom-24 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-2xl border-2 border-sage-500 bg-oat-50/95 px-5 py-2.5 shadow-cozy backdrop-blur transition hover:scale-105 short:bottom-12 short:px-3.5 short:py-1.5"
            }
          >
            <span className="rounded-lg bg-sage-500 px-2 py-0.5 touch:hidden text-xs font-extrabold text-white">
              E
            </span>
            <div className="min-w-0 text-left">
              <div className="truncate font-display text-sm font-bold text-espresso short:text-xs">
                {nearbyPrompt.label}
              </div>
              <div className="truncate text-[10px] font-semibold text-espresso-muted">
                {nearbyPrompt.subtitle}
              </div>
            </div>
          </button>
        )}

        {/* Mobile Emote Picker (positioned cleanly above Game Boy deck or centered above MLBB thumb arc) */}
        {isCafePadActive && emoteOpen && (
          <div className="absolute bottom-3 left-1/2 z-30 flex w-max max-w-[calc(100%-20px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border-2 border-oat-300 bg-oat-50/95 p-2 shadow-cozy backdrop-blur">
            {EMOTE_LIST.map((em) => (
              <button
                key={em.id}
                type="button"
                title={em.label}
                aria-label={em.label}
                onClick={() => {
                  cafeRoomRef.current?.send("player.emote", { emote: em.id });
                  setEmoteOpen(false);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl transition hover:scale-110 hover:bg-oat-200 active:scale-95"
              >
                <GameIcon name={emoteIdToIconName(em.id)} className="h-7 w-7" />
              </button>
            ))}
            <button
              type="button"
              aria-label="Close emotes"
              onClick={() => setEmoteOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-espresso-muted hover:bg-oat-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Mobile Quick Games / Tables Chooser */}
        {isCafePadActive && gamesTablesOpen && (
          <div
            role="region"
            aria-label="Games and tables"
            className="absolute bottom-3 left-1/2 z-30 flex w-max max-w-[calc(100%-20px)] -translate-x-1/2 items-center gap-2 rounded-2xl border-2 border-oat-300 bg-oat-50/95 p-2 shadow-cozy backdrop-blur"
          >
            <button
              type="button"
              onClick={() => {
                setGamesTablesOpen(false);
                setShowWardrobeModal(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sage-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700 active:scale-95"
            >
              <LibraryBig className="h-4 w-4" /> Games Shelf
            </button>
            <button
              type="button"
              onClick={() => {
                setGamesTablesOpen(false);
                setShowNoticeBoard(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3.5 py-2 text-xs font-extrabold text-espresso shadow-sm hover:brightness-95 active:scale-95"
            >
              <Armchair className="h-4 w-4" /> Open Tables
            </button>
            <button
              type="button"
              aria-label="Close games and tables menu"
              onClick={() => setGamesTablesOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-espresso-muted hover:bg-oat-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* TOP FLOATING BAR */}
      <div className="cafe-toolbar">
        {/* Left: Café Instance Pill + Private Invite Copy */}
        <div className="cafe-location">
          <button
            type="button"
            onClick={() => setShowLobbySwitcher(true)}
            title="Switch or create a café"
            aria-label={`Switch or create a café. ${roomMeta.cafeName}, ${roomMeta.instanceLabel}, ${players.length} online`}
            className="flex items-center gap-2 rounded-2xl border border-oat-300 bg-oat-50/95 px-3.5 py-2 shadow-cozy backdrop-blur transition hover:bg-white short:px-2.5 short:py-1"
          >
            <span aria-hidden="true" className="tablefolk-mark" />
            <div className="min-w-0 text-left leading-tight">
              <div className="truncate font-display text-sm font-bold text-espresso short:text-xs">
                {roomMeta.cafeName}
              </div>
              <div className="truncate text-[11px] font-bold text-espresso-muted">
                {roomMeta.instanceLabel} • {players.length} Online
              </div>
            </div>
          </button>

          {roomMeta.roomId && (
            <button
              type="button"
              onClick={() => void handleShareInvite()}
              title="Invite friends"
              aria-label={roomMeta.accessCode ? `Invite friends with code ${roomMeta.accessCode}` : "Invite friends"}
              className="invite-friends inline-flex items-center gap-1.5 rounded-2xl border border-amberwarm-400 bg-amberwarm-100/95 px-3 py-2 text-xs font-bold text-espresso shadow-sm transition hover:bg-amberwarm-400"
            >
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-sage-700" />
              ) : roomMeta.isPrivate && roomMeta.accessCode ? (
                <Copy className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span>{roomMeta.isPrivate && roomMeta.accessCode ? roomMeta.accessCode : "Invite"}</span>
            </button>
          )}

          {!activeGame &&
            tables.some((t) => t.status === "IN_PROGRESS" && Boolean(t.activeGameRoomId)) && (
              <button
                type="button"
                onClick={() => {
                  const live = tables.filter(
                    (t) => t.status === "IN_PROGRESS" && Boolean(t.activeGameRoomId)
                  );
                  if (live.length === 1) {
                    cafeRoomRef.current?.send("table.spectate", {
                      tableId: live[0]!.tableId,
                    });
                  } else {
                    setShowNoticeBoard(true);
                  }
                }}
                className="watch-live inline-flex items-center gap-1.5 rounded-2xl border border-sage-500 bg-sage-500 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sage-700"
              >
                <Eye className="h-3.5 w-3.5" />
                Watch Live (
                {
                  tables.filter(
                    (t) => t.status === "IN_PROGRESS" && Boolean(t.activeGameRoomId)
                  ).length
                }
                )
              </button>
            )}
        </div>

        <div className="flex items-center gap-2">
          <AudioControlsPopover
            compact
            className="rounded-2xl shadow-cozy"
          />
          <div className="cafe-shortcuts">
            <button type="button" className="wide-shortcut" onClick={() => setShowWardrobeModal(true)}>
              <LibraryBig /> Games
            </button>
            <button type="button" className="wide-shortcut" onClick={() => setShowNoticeBoard(true)}>
              <Armchair /> Tables
            </button>
            <button type="button" className="wide-shortcut" onClick={() => setShowCashierModal(true)}>
              <BookOpen /> Rules
            </button>
            <button type="button" className="wide-shortcut" onClick={() => setShowLeaderboardModal(true)}>
              <Trophy /> Leaderboard
            </button>
            <button
              type="button"
              className="wide-shortcut"
              onClick={() => setShowCastTvModal(true)}
              title="Cast board to a TV & show QR join code"
            >
              <Tv /> TV / QR
            </button>
            <button
              type="button"
              onClick={() => setShowFriendsModal(true)}
              title="Friends"
              aria-label={
                pendingFriendRequests > 0
                  ? `Friends (${pendingFriendRequests} pending requests)`
                  : "Friends"
              }
              className="relative"
            >
              <Users />
              <span>Friends</span>
              {pendingFriendRequests > 0 && (
                <em className="not-italic absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-terracotta-500 px-1 text-[10px] font-extrabold leading-none text-white shadow-sm">
                  {pendingFriendRequests}
                </em>
              )}
            </button>
            <button
              type="button"
              onClick={() => setProfileModalUserId(profile.userId)}
              title="My Profile & Stats"
              aria-label={`Open profile and stats for ${profile.displayName}`}
            >
              <AvatarSvg config={profile.avatarConfig} size={36} />
              <span className="max-w-28 truncate">{profile.displayName}</span>
            </button>
            <button type="button" onClick={() => setShowMenu(true)} aria-label="Café menu" aria-haspopup="dialog">
              <Menu />
            </button>
          </div>
        </div>
      </div>

      {showMenu && (
        <Dialog label="Café menu" onClose={() => setShowMenu(false)}>
          <div className="cafe-menu">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Café menu</h2>
              <button aria-label="Close menu" onClick={() => setShowMenu(false)}><X /></button>
            </div>
            <div className="menu-grid">
              <button onClick={() => { setShowMenu(false); setProfileModalUserId(profile.userId); }}>
                <UserCircle2 /> My profile
              </button>
              <button onClick={() => { setShowMenu(false); setShowAvatarModal(true); }}>
                <Palette /> Customize
              </button>
              <button
                className="relative"
                onClick={() => { setShowMenu(false); setShowFriendsModal(true); }}
              >
                <Users /> Friends
                {pendingFriendRequests > 0 && (
                  <span className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-terracotta-500 px-1.5 text-[10px] font-extrabold text-white">
                    {pendingFriendRequests}
                  </span>
                )}
              </button>
              <button onClick={() => { setShowMenu(false); setShowLeaderboardModal(true); }}>
                <Trophy /> Leaderboard
              </button>
              <button onClick={() => { setShowMenu(false); setShowWardrobeModal(true); }}><LibraryBig /> Games</button>
              <button onClick={() => { setShowMenu(false); setShowNoticeBoard(true); }}><Armchair /> Tables</button>
              <button onClick={() => { setShowMenu(false); setShowCastTvModal(true); }}><Tv /> Cast to TV / QR</button>
              <button onClick={() => { setShowMenu(false); setTutorialInitialTab("tour"); setShowCashierModal(true); }}><Sparkles /> Quick tour</button>
              <button onClick={() => { setShowMenu(false); setTutorialInitialTab("rules"); setShowCashierModal(true); }}><BookOpen /> Rules</button>
              <button
                aria-pressed={isCafePadActive}
                onClick={() => setPadPref(isCafePadActive ? "off" : "on")}
              >
                <Gamepad2 /> Gamepad {isCafePadActive ? "on" : "off"}
              </button>
              {profile.isGuest && (
                <button onClick={() => { setShowMenu(false); setShowUpgradeModal(true); }}>
                  <UserCheck /> Save account
                </button>
              )}
              <button className="text-terracotta-700" onClick={() => {
                intentionalLeaveRef.current = true;
                clearReconnectTimers();
                void cafeRoomRef.current?.leave();
                router.push("/");
              }}>
                <LogOut /> Leave café
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#f4ebdd] px-3.5 py-2">
              <span className="text-xs font-extrabold text-espresso">Music &amp; Sound</span>
              <AudioControlsPopover />
            </div>
            <p className="mt-3 text-sm text-espresso-soft">
              Tap the floor or use the arrow keys to move. Walk up to a table and select a glowing chair to sit.
            </p>
          </div>
        </Dialog>
      )}

      {/* TOAST BANNER */}
      {toast && (
        <div role="status" className="fixed left-1/2 top-20 z-30 w-max max-w-[94vw] -translate-x-1/2 break-words rounded-2xl bg-espresso px-5 py-2 text-xs font-bold text-oat-50 shadow-cozy">
          {toast}
        </div>
      )}

      {/* ACTIVE MATCH REJOIN BANNER (impossible to miss if user accidentally tapped out or refreshed!) */}
      {effectiveRejoinGame && !activeGame && (
        <div className="fixed left-1/2 top-16 z-30 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-2.5 rounded-2xl border-2 border-amberwarm-400 bg-oat-50/95 px-3.5 py-2 shadow-cozy backdrop-blur sm:top-20">
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5 truncate font-display text-xs font-bold text-espresso sm:text-sm">
              <GameIcon
                name={gameSlugToIconName(effectiveRejoinGame.gameSlug)}
                className="h-4 w-4 shrink-0"
              />
              <span className="truncate">
                Active {getGameDisplayName(effectiveRejoinGame.gameSlug)} match
              </span>
            </div>
            <div className="truncate text-[10px] font-semibold text-espresso-muted">
              A Café Bot subs in while you&apos;re away — rejoin anytime!
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveGame(effectiveRejoinGame)}
            className="shrink-0 rounded-xl bg-sage-500 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-sage-700"
          >
            Rejoin
          </button>
        </div>
      )}

      {connectionStatus === "reconnecting" && !activeGame && (
        <div role="status" className="fixed left-1/2 top-28 z-30 flex w-max max-w-[96vw] -translate-x-1/2 items-center gap-2 rounded-full border border-amberwarm-400 bg-espresso/95 px-4 py-1.5 text-xs font-bold text-oat-50 shadow-cozy backdrop-blur">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-amberwarm-400" />
          <span>Reconnecting to café...</span>
          <button
            type="button"
            onClick={() => {
              reconnectAttemptRef.current = 0;
              void connectToCafe(lastCafeTargetRef.current, { isReconnect: true });
            }}
            className="ml-1 rounded-full bg-amberwarm-400 px-2.5 py-0.5 text-[10px] font-extrabold text-espresso"
          >
            Retry
          </button>
        </div>
      )}

      {connectionStatus === "queued" && queueStatus && (
        <CafeQueueModal
          queue={queueStatus}
          onLeaveQueue={() => {
            void leaveCafeQueue();
            setQueueStatus(null);
            intentionalLeaveRef.current = true;
            router.push("/");
          }}
        />
      )}

      {connectionStatus === "error" && (
        <div role="alert" className="connection-error">
          <p>{connectionError}</p>
          <button onClick={() => void connectToCafe(lastCafeTargetRef.current)}>Retry</button>
          <button onClick={() => setShowLobbySwitcher(true)}>Switch café</button>
        </div>
      )}

      {/* SEATED TABLE LOBBY DRAWER */}
      {mySeatedTable && profile && !activeGame && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-20 flex w-full -translate-x-1/2 justify-center px-3 short:bottom-2 short:top-12 short:items-center short:px-2">
          <TableLobbyDrawer
            table={mySeatedTable}
            myUserId={profile.userId}
            myReady={myReady}
            onToggleReady={(ready) => cafeRoomRef.current?.send("table.ready", { ready })}
            onStandUp={() => cafeRoomRef.current?.send("table.releaseSeat")}
            onAddBot={() =>
              cafeRoomRef.current?.send("table.addBot", {
                tableId: mySeatedTable.tableId,
              })
            }
            onRemoveBot={() =>
              cafeRoomRef.current?.send("table.removeBot", {
                tableId: mySeatedTable.tableId,
              })
            }
            onSelectGame={(gameSlug) =>
              cafeRoomRef.current?.send("table.setGame", {
                tableId: mySeatedTable.tableId,
                gameSlug,
              })
            }
            onStartGame={(opts) =>
              cafeRoomRef.current?.send("table.startGame", {
                tableId: mySeatedTable.tableId,
                ...opts,
              })
            }
            onResumeGame={(gameRoomId) =>
              setActiveGame({
                gameRoomId,
                gameSlug:
                  mySeatedTable.selectedGameSlug ||
                  (mySeatedTable.capacity < 3 ? "hearthvale" : "treasure-trails"),
              })
            }
            onShareInvite={() => void handleShareInvite()}
            onCastToTv={() => setShowCastTvModal(true)}
            onOpenTutorial={() => {
              setTutorialGameSlug(
                mySeatedTable.selectedGameSlug ||
                  (mySeatedTable.capacity < 3 ? "hearthvale" : "treasure-trails")
              );
              setTutorialInitialTab("rules");
              setShowCashierModal(true);
            }}
            onOpenQuickTour={() => {
              setTutorialGameSlug(
                mySeatedTable.selectedGameSlug ||
                  (mySeatedTable.capacity < 3 ? "hearthvale" : "treasure-trails")
              );
              setTutorialInitialTab("tour");
              setShowCashierModal(true);
            }}
            onStartGuidedTutorial={() =>
              handleStartGuidedTutorial(
                mySeatedTable.selectedGameSlug ||
                  (mySeatedTable.capacity < 3 ? "hearthvale" : "treasure-trails")
              )
            }
          />
        </div>
      )}

      {/* MOBILE GAMEPAD (Portrait Sunlit Oak Game Boy Deck below Café / Landscape MLBB Dual-Thumb) */}
      {!mySeatedTable && !activeGame && (
        <MobileGamePad
          theme="oak"
          forceMode={cafePadForceMode}
          ariaLabel="Sunlit Oak Café controls"
          onMove={handlePadMove}
          onModeChange={setPadMode}
          mainAction={cafePadMainAction}
          skills={cafePadSkills}
          centerSlot={
            <div className="flex flex-col items-center gap-0.5 text-center">
              <span className="max-w-[96px] truncate rounded-full border border-oat-300 bg-oat-50/90 px-2 py-0.5 text-[10px] font-extrabold text-espresso shadow-sm">
                {nearbyPrompt
                  ? nearbyPrompt.label
                  : nearbyTableSeat
                    ? nearbyTableSeat.tableName
                    : "Sunlit Oak"}
              </span>
            </div>
          }
        />
      )}

      {/* BOTTOM-RIGHT SOCIAL CHAT DRAWER */}
      {chatOpen && !activeGame && (
        <div
          className={`social-chat fixed right-3 z-30 flex h-80 w-80 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border border-oat-300 bg-oat-50/95 shadow-cozy backdrop-blur short:rounded-2xl ${
            isCafePadActive && padMode === "portrait"
              ? "!bottom-[calc(var(--tf-mpad-portrait-h,176px)+10px)] !max-h-[calc(100dvh-var(--tf-mpad-portrait-h,176px)-74px)]"
              : isCafePadActive && padMode === "landscape"
                ? "!top-14 !bottom-auto !h-[calc(100dvh-4.5rem)] !max-h-[calc(100dvh-4.5rem)]"
                : "bottom-16 short:bottom-11 short:h-[calc(100dvh-5.5rem)]"
          }`}
        >
          <div className="flex items-center justify-between border-b border-oat-200 px-3.5 py-2">
            <div className="flex gap-1 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setChatScope("cafe")}
                className={`rounded-lg px-2.5 py-1 ${
                  chatScope === "cafe"
                    ? "bg-sage-500 text-white"
                    : "text-espresso-soft hover:bg-oat-200"
                }`}
              >
                Café Chat
              </button>
              <button
                type="button"
                onClick={() => setChatScope("table")}
                disabled={!mySeatedTable}
                className={`rounded-lg px-2.5 py-1 disabled:opacity-40 ${
                  chatScope === "table"
                    ? "bg-sage-500 text-white"
                    : "text-espresso-soft hover:bg-oat-200"
                }`}
              >
                Table Only
              </button>
            </div>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setChatOpen(false)}
              className="rounded-lg p-1 text-espresso-muted hover:bg-oat-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            ref={cafeChatScrollRef}
            className="flex-1 space-y-1.5 overflow-y-auto p-3 text-xs"
          >
            {visibleChat.length === 0 && (
              <p className="py-4 text-center text-[11px] text-espresso-muted">
                Say hello or choose a quick message below.
              </p>
            )}
            {visibleChat.map((m) => (
              <div
                key={m.id}
                className="group flex items-start justify-between gap-1 rounded-xl bg-oat-100/90 px-2.5 py-1.5"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => setProfileModalUserId(m.senderUserId)}
                    title={`View ${m.senderName}'s profile`}
                    className="!min-h-0 font-bold text-sage-700 hover:underline"
                  >
                    {m.senderName}
                    {m.scope === "table" ? " [Table]" : ""}
                  </button>
                  <span className="font-bold text-sage-700">: </span>
                  <span className="text-espresso">{m.message}</span>
                </div>
                {m.senderUserId !== profile?.userId && (
                  <button
                    type="button"
                    title="Mute or Report player"
                    onClick={() =>
                      setReportTarget({
                        userId: m.senderUserId,
                        name: m.senderName,
                      })
                    }
                    className="p-1 opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 touch:opacity-100 text-espresso-muted hover:text-terracotta-700"
                  >
                    <Flag className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {chatBlockedNotice && (
            <div
              role="alert"
              className="mx-2 mb-1 rounded-xl border border-terracotta-500/30 bg-terracotta-100 px-2.5 py-1.5 text-[11px] font-bold text-terracotta-700"
            >
              {chatBlockedNotice}
            </div>
          )}

          {/* Quick Chat Strip */}
          <div className="flex gap-1 overflow-x-auto border-t border-oat-200 bg-oat-100/70 px-2 py-1.5">
            {QUICK_CHAT_MESSAGES.map((qc) => (
              <button
                key={qc}
                type="button"
                onClick={() =>
                  cafeRoomRef.current?.send("chat.send", {
                    scope: mySeatedTable && chatScope === "table" ? "table" : "cafe",
                    message: qc,
                    isQuickChat: true,
                  })
                }
                className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-espresso shadow-sm hover:bg-amberwarm-100"
              >
                {qc}
              </button>
            ))}
          </div>

          {/* Text Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatDraft.trim()) return;
              cafeRoomRef.current?.send("chat.send", {
                scope: mySeatedTable && chatScope === "table" ? "table" : "cafe",
                message: chatDraft,
              });
              setChatDraft("");
            }}
            className="flex gap-1.5 border-t border-oat-200 p-2"
          >
            <input
              type="text"
              aria-label="Chat message"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Say hi to the café..."
              maxLength={240}
              className="flex-1 rounded-xl border border-oat-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-sage-500"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!chatDraft.trim()}
              className="rounded-xl bg-sage-500 p-2 text-white hover:bg-sage-700"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* BOTTOM ACTION BAR (Desktop & Seated Mode: Emotes + Chat Toggle + Controls Hint) */}
      {!isCafePadActive && (
      <div className="cafe-actions pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-3 short:p-1.5">
        <div className="pointer-events-auto hidden rounded-2xl border border-oat-300/80 bg-oat-50/90 px-3.5 py-1.5 text-[11px] font-bold text-espresso-soft shadow-sm backdrop-blur md:block short:hidden touch:hidden">
          Move with WASD or click the floor. Press E to interact. Select a glowing chair to sit.
        </div>

        <div className="pointer-events-auto relative ml-auto flex items-center gap-2 short:gap-1.5">
          {emoteOpen && (
            <div className="absolute bottom-12 right-0 flex w-max max-w-[calc(100vw-24px)] flex-wrap gap-1 rounded-2xl border border-oat-300 bg-oat-50 p-2 shadow-cozy short:bottom-10 short:p-1.5">
              {EMOTE_LIST.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  title={em.label}
                  onClick={() => {
                    cafeRoomRef.current?.send("player.emote", { emote: em.id });
                    setEmoteOpen(false);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:scale-125 hover:bg-oat-200 short:h-8 short:w-8"
                >
                  <GameIcon name={emoteIdToIconName(em.id)} className="h-7 w-7 short:h-6 short:w-6" />
                </button>
              ))}
            </div>
          )}

          {VOICE_CHAT_ENABLED && !activeGame && <VoiceChatDock variant="cafe" />}

          <button
            type="button"
            aria-label="Emote"
            aria-expanded={emoteOpen}
            onClick={() => { setChatOpen(false); setEmoteOpen(v => !v); }}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-oat-300 bg-oat-50/95 px-3.5 py-2 text-xs font-bold text-espresso shadow-cozy hover:bg-white short:px-2.5 short:py-1.5"
          >
            <Smile className="h-4 w-4 text-amberwarm-600" /> <span className="cafe-action-name">Emote</span>
          </button>

          <button
            type="button"
            aria-label="Chat"
            aria-expanded={chatOpen}
            onClick={() => {
              setEmoteOpen(false);
              setChatOpen((v) => !v);
              setUnreadCafeChat(0);
            }}
            className="relative inline-flex items-center gap-1.5 rounded-2xl border border-oat-300 bg-oat-50/95 px-3.5 py-2 text-xs font-bold text-espresso shadow-cozy hover:bg-white short:px-2.5 short:py-1.5"
          >
            <MessageCircle className="h-4 w-4 text-sage-700" /> <span className="cafe-action-name">Chat</span>
            {!chatOpen && unreadCafeChat > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-terracotta-500 px-1 text-[10px] font-extrabold text-white shadow-sm">
                {unreadCafeChat}
              </span>
            )}
          </button>
        </div>
      </div>
      )}

      {/* MODALS */}
      {showAvatarModal && profile && (
        <AvatarCustomizerModal
          initialConfig={profile.avatarConfig}
          initialDisplayName={profile.displayName}
          onSave={async (cfg, name) => {
            const updated = await saveMyAvatar(cfg, name);
            setProfile(updated);
            cafeRoomRef.current?.send("player.refreshProfile");
            showToast("Character updated!");
          }}
          onClose={() => setShowAvatarModal(false)}
        />
      )}

      {showWardrobeModal && (
        <WardrobeModal
          carryingSlug={myPlayer?.carryingGameSlug ?? ""}
          onCarryGame={(slug) =>
            cafeRoomRef.current?.send("player.carryGame", { gameSlug: slug })
          }
          onOpenTutorial={(slug, initialTab = "rules") => {
            setTutorialGameSlug(slug);
            setTutorialInitialTab(initialTab);
            setTutorialFromWardrobe(true);
            setShowCashierModal(true);
          }}
          onClose={() => setShowWardrobeModal(false)}
        />
      )}

      {showCashierModal && (
        <CashierTutorialModal
          gameSlug={tutorialGameSlug}
          initialTab={tutorialInitialTab}
          carryingSlug={myPlayer?.carryingGameSlug ?? ""}
          onCarryGame={
            tutorialFromWardrobe
              ? (slug) =>
                  cafeRoomRef.current?.send("player.carryGame", { gameSlug: slug })
              : undefined
          }
          onBackToWardrobe={
            tutorialFromWardrobe
              ? () => {
                  setShowCashierModal(false);
                  setTutorialFromWardrobe(false);
                  setShowWardrobeModal(true);
                }
              : undefined
          }
          onStartGuidedTutorial={(slug) => handleStartGuidedTutorial(slug)}
          onClose={() => {
            setShowCashierModal(false);
            setTutorialFromWardrobe(false);
            setTutorialInitialTab("rules");
          }}
        />
      )}

      {showLobbySwitcher && (
        <CafeLobbySwitcherModal
          currentRoomId={roomMeta.roomId}
          onJoinPublic={(roomId) => void connectToCafe({ roomId })}
          onJoinPrivate={(roomId, accessCode) =>
            void connectToCafe({ roomId, accessCode })
          }
          onClose={() => setShowLobbySwitcher(false)}
        />
      )}

      {/* Open Tables Notice Board Modal */}
      {showNoticeBoard && (
        <Dialog label="Open tables" onClose={() => setShowNoticeBoard(false)}>
          <div className="cafe-panel w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 shadow-cozy">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold text-espresso">
                <GameIcon name="notice-pin" className="h-6 w-6" />
                Open Café Tables
              </h2>
              <button
                type="button"
                onClick={() => setShowNoticeBoard(false)}
                aria-label="Close open tables"
                className="rounded-xl p-1 text-espresso-muted hover:bg-oat-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {tables.map((t) => {
                const occ = t.seats.filter((s) => s.status !== "AVAILABLE").length;
                const hostSeat = t.hostUserId
                  ? t.seats.find((s) => s.occupantUserId === t.hostUserId)
                  : null;
                const isLive = t.status === "IN_PROGRESS" && Boolean(t.activeGameRoomId);
                return (
                  <div
                    key={t.tableId}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-oat-300 bg-white px-4 py-3 text-xs font-bold"
                  >
                    <div className="min-w-0">
                      <div className="text-sm text-espresso">{t.name}</div>
                      <div className="flex items-center gap-1.5 text-espresso-muted">
                        {t.selectedGameSlug ? (
                          <>
                            <GameIcon
                              name={gameSlugToIconName(t.selectedGameSlug)}
                              className="h-4 w-4 shrink-0"
                            />
                             <span>
                               {(() => {
                                 const info = games.find((g) => g.slug === t.selectedGameSlug);
                                 const title = getGameDisplayName(
                                   t.selectedGameSlug || "treasure-trails",
                                   info?.title
                                 );
                                 return info
                                   ? `${title} (${info.min}–${info.max}p)`
                                   : `${title} (3–8p)`;
                               })()}
                             </span>
                          </>
                        ) : (
                          <span>Casual Chat Table</span>
                        )}
                      </div>
                      {hostSeat && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!hostSeat.isBot && hostSeat.occupantUserId) {
                              setShowNoticeBoard(false);
                              setProfileModalUserId(hostSeat.occupantUserId);
                            }
                          }}
                          className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-amberwarm-600 hover:underline"
                        >
                          <Crown className="h-3 w-3" /> {hostSeat.occupantName} (Host)
                        </button>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-oat-100 px-2.5 py-1">
                        <Users className="h-3.5 w-3.5 text-sage-700" /> {occ}/
                        {t.capacity}
                      </span>
                      {isLive ? (
                        <button
                          type="button"
                          onClick={() => {
                            setShowNoticeBoard(false);
                            cafeRoomRef.current?.send("table.spectate", {
                              tableId: t.tableId,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-sage-500 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm hover:bg-sage-700"
                        >
                          <Eye className="h-3 w-3" /> Watch
                        </button>
                      ) : (
                        <span className="rounded-lg bg-sage-100 px-2 py-1 text-[10px] text-sage-700">
                          {t.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Café Visitors — Click any player to open Profile / Add Friend */}
            {players.length > 0 && (
              <div className="mt-5 border-t border-oat-200 pt-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-espresso-muted">
                  <Users className="h-3.5 w-3.5 text-sage-700" />
                  Visitors in this Café ({players.length})
                </h3>
                <div className="space-y-1.5">
                  {players.map((p) => {
                    const isSelf = p.userId === profile.userId;
                    return (
                      <button
                        key={p.sessionId}
                        type="button"
                        onClick={() => {
                          setShowNoticeBoard(false);
                          setProfileModalUserId(p.userId);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-oat-200 bg-white px-3 py-2 text-left transition hover:border-sage-300 hover:bg-sage-100/40"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-oat-100">
                            <AvatarSvg config={p.avatarConfig} size={30} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-display text-xs font-bold text-espresso">
                              {p.displayName}
                              {isSelf && (
                                <span className="ml-1 text-[10px] font-extrabold text-sage-700">
                                  (You)
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-semibold text-espresso-muted">
                              {p.inGameSessionId
                                ? "Playing a match"
                                : p.seatedTableId
                                  ? "Seated at a table"
                                  : "Strolling the café"}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-oat-100 px-2 py-1 text-[10px] font-extrabold text-sage-700">
                          {isSelf ? "My Profile" : "Profile"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}

      {/* Upgrade Guest -> Full Account Modal */}
      {showUpgradeModal && profile?.isGuest && (
        <Dialog label="Save account" onClose={() => setShowUpgradeModal(false)}>
          <div className="cafe-panel w-full max-w-md rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 shadow-cozy">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-espresso">
                <UserCheck className="h-5 w-5 text-sage-700" /> Save Your Guest
                Account
              </h2>
              <button
                type="button"
                onClick={() => setShowUpgradeModal(false)}
                aria-label="Close save account"
                className="rounded-xl p-1 text-espresso-muted hover:bg-oat-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-espresso-soft">
              Keep your custom avatar and play history across devices.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setUpgradeError(null);
                try {
                  const res = await upgradeGuestAccount(upgradeEmail, upgradePassword);
                  markJustRegistered(res.profile.userId);
                  setProfile(res.profile);
                  setShowUpgradeModal(false);
                  showToast("Account saved! Welcome to TableFolk.");
                } catch (err) {
                  setUpgradeError((err as Error).message);
                }
              }}
              className="mt-4 space-y-3"
            >
              <input
                type="email"
                aria-label="Email address" autoComplete="email"
                value={upgradeEmail}
                onChange={(e) => setUpgradeEmail(e.target.value)}
                placeholder="Email address"
                required
                className="w-full rounded-xl border border-oat-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sage-500"
              />
              <input
                type="password"
                aria-label="New password" autoComplete="new-password"
                value={upgradePassword}
                onChange={(e) => setUpgradePassword(e.target.value)}
                placeholder="Choose a password (6+ chars)"
                minLength={6}
                required
                className="w-full rounded-xl border border-oat-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sage-500"
              />
              {upgradeError && (
                <div className="rounded-xl bg-terracotta-100 px-3 py-2 text-xs font-bold text-terracotta-700">
                  {upgradeError}
                </div>
              )}
              <button
                type="submit"
                className="w-full rounded-2xl bg-sage-500 py-2.5 font-display text-sm font-bold text-white hover:bg-sage-700"
              >
                Save Account
              </button>
            </form>
            <GoogleSignInButton
              mode="continue"
              onCredential={async (credential) => {
                setUpgradeError(null);
                try {
                  const res = await upgradeGuestWithGoogle(credential);
                  markJustRegistered(res.profile.userId);
                  setProfile(res.profile);
                  setShowUpgradeModal(false);
                  showToast("Account linked with Google! Welcome to TableFolk.");
                } catch (err) {
                  setUpgradeError((err as Error).message);
                }
              }}
              onError={(msg) => setUpgradeError(msg)}
            />
          </div>
        </Dialog>
      )}

      {/* Moderation: Mute & Report Modal */}
      {reportTarget && (
        <Dialog label="Report or mute player" onClose={() => setReportTarget(null)}>
          <div className="cafe-panel w-full max-w-sm rounded-3xl border-2 border-oat-300 bg-oat-50 p-5 shadow-cozy">
            <h3 className="font-display text-lg font-bold text-espresso">
              Moderation: {reportTarget.name}
            </h3>
            <div className="mt-3 space-y-3">
              <button
                type="button"
                onClick={() => {
                  setMutedUserIds((prev) => new Set(prev).add(reportTarget.userId));
                  showToast(`Muted ${reportTarget.name}`);
                  setReportTarget(null);
                }}
                className="w-full rounded-xl bg-oat-200 py-2 text-xs font-bold text-espresso hover:bg-oat-300"
              >
                Mute Player Locally
              </button>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await submitPlayerReport(reportTarget.userId, reportReason, {
                    roomId: roomMeta.roomId,
                  });
                  showToast("Report submitted to TableFolk moderators.");
                  setReportReason("");
                  setReportTarget(null);
                }}
                className="space-y-2 border-t border-oat-200 pt-3"
              >
                <textarea
                  aria-label="Reason for reporting" minLength={3} maxLength={300}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Describe abusive behavior..."
                  rows={2}
                  required
                  className="w-full rounded-xl border border-oat-300 bg-white p-2.5 text-xs outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportTarget(null)}
                    className="rounded-xl px-3 py-1.5 text-xs font-bold text-espresso-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-terracotta-500 px-4 py-1.5 text-xs font-bold text-white"
                  >
                    Submit Report
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Dialog>
      )}

      {showFriendsModal && profile && (
        <FriendsModal
          profile={profile}
          currentCafeRoomId={roomMeta.roomId}
          cafeVisitors={cafeVisitorPreviews}
          onJoinFriendCafe={handleJoinFriendCafe}
          onOpenProfile={(uid) => setProfileModalUserId(uid)}
          onOpenUpgradeModal={() => setShowUpgradeModal(true)}
          onPendingCountChange={setPendingFriendRequests}
          onClose={() => setShowFriendsModal(false)}
        />
      )}

      {showLeaderboardModal && (
        <LeaderboardModal
          viewer={profile}
          onSelectPlayer={(uid) => setProfileModalUserId(uid)}
          onOpenUpgradeModal={
            profile?.isGuest ? () => setShowUpgradeModal(true) : undefined
          }
          onClose={() => setShowLeaderboardModal(false)}
        />
      )}

      {profileModalUserId && (
        <ProfileStatsModal
          userId={profileModalUserId}
          viewer={profile}
          currentCafeRoomId={roomMeta.roomId}
          onProfileUpdated={(updated) => {
            setProfile(updated);
            cafeRoomRef.current?.send("player.refreshProfile");
            showToast("Profile updated!");
          }}
          onCustomizeAvatar={
            profile && profileModalUserId === profile.userId
              ? () => {
                  setProfileModalUserId(null);
                  setShowAvatarModal(true);
                }
              : undefined
          }
          onJoinFriendCafe={handleJoinFriendCafe}
          onOpenUpgradeModal={
            profile?.isGuest ? () => setShowUpgradeModal(true) : undefined
          }
          onAccountSignedOut={() => {
            intentionalLeaveRef.current = true;
            clearReconnectTimers();
            void cafeRoomRef.current?.leave();
            clearStoredToken();
            setProfileModalUserId(null);
            router.push("/");
          }}
          onAccountDeleted={() => {
            intentionalLeaveRef.current = true;
            clearReconnectTimers();
            void cafeRoomRef.current?.leave();
            clearStoredToken();
            setProfileModalUserId(null);
            router.push("/");
          }}
          onClose={() => setProfileModalUserId(null)}
        />
      )}

      <MobileShortcutModal
        open={showMobileShortcut}
        onClose={() => setShowMobileShortcut(false)}
        userId={profile.userId}
      />

      <CastToTvModal
        open={showCastTvModal}
        onClose={() => setShowCastTvModal(false)}
        cafeName={roomMeta.cafeName}
        roomId={roomMeta.roomId}
        isPrivate={roomMeta.isPrivate}
        accessCode={roomMeta.accessCode || null}
        tableId={mySeatedTable?.tableId || "table_large_1"}
        tableName={mySeatedTable?.name || "Grand Lantern Table"}
      />

      {/* JACKBOX / AIRCONSOLE LIVING ROOM PHONE LOBBY CONTROLLER */}
      {showTvPhoneLobby && profile && (
        <TvPhoneLobby
          cafeName={roomMeta.cafeName}
          accessCode={roomMeta.accessCode || inviteCodeParam || null}
          profile={profile}
          table={mySeatedTable}
          myReady={myReady}
          connectionStatus={connectionStatus}
          onToggleReady={(ready) => cafeRoomRef.current?.send("table.ready", { ready })}
          onSelectGame={(gameSlug) => {
            if (!mySeatedTable) return;
            cafeRoomRef.current?.send("table.setGame", {
              tableId: mySeatedTable.tableId,
              gameSlug,
            });
          }}
          onAddBot={() => {
            if (!mySeatedTable) return;
            cafeRoomRef.current?.send("table.addBot", {
              tableId: mySeatedTable.tableId,
            });
          }}
          onRemoveBot={() => {
            if (!mySeatedTable) return;
            cafeRoomRef.current?.send("table.removeBot", {
              tableId: mySeatedTable.tableId,
            });
          }}
          onStartGame={() => {
            if (!mySeatedTable) return;
            cafeRoomRef.current?.send("table.startGame", {
              tableId: mySeatedTable.tableId,
            });
          }}
          onSwitchToCafe={() => setPreferWalkableCafe(true)}
          onCustomizeAvatar={() => setShowWardrobeModal(true)}
        />
      )}

      {/* Return pill when a TV Controller player temporarily switched to Walkable Café view */}
      {isTvControllerSession && preferWalkableCafe && !activeGame && profile && (
        <button
          type="button"
          onClick={() => setPreferWalkableCafe(false)}
          className="fixed bottom-4 left-4 z-30 inline-flex items-center gap-1.5 rounded-2xl border-2 border-amberwarm-400 bg-espresso px-3.5 py-2 text-xs font-extrabold text-amberwarm-300 shadow-cozy hover:brightness-110"
        >
          <Tv className="h-4 w-4" /> TV Remote Lobby
        </button>
      )}

      {/* ACTIVE BOARD GAME OVERLAY (All 14 Games + Guided Bot Tutorials + Jackbox/AirConsole TV Controllers) */}
      {activeGame && profile && (() => {
        const openRulesFor = (slug: string) => () => {
          setTutorialGameSlug(slug);
          setTutorialInitialTab("rules");
          setShowCashierModal(true);
        };

        const canUseController = Boolean(
          !activeGame.tutorialMode &&
            isTvControllerSession &&
            shouldUsePhoneController(activeGame.gameSlug)
        );
        const activeControllerMode = canUseController && !preferFullBoard;
        const toggleControllerMode = canUseController
          ? () => setPreferFullBoard((v) => !v)
          : undefined;

        const commonProps = {
          gameRoomId: activeGame.gameRoomId,
          myUserId: profile.userId,
          tutorialMode: Boolean(activeGame.tutorialMode),
          onExitGame: handleOverlayExit,
        };

        const controllerProps = {
          controllerMode: activeControllerMode,
          onToggleControllerMode: toggleControllerMode,
        };

        let overlayEl: React.ReactNode;
        if (activeGame.gameSlug === "hearthvale") {
          overlayEl = (
            <HearthvaleOverlay
              {...commonProps}
              onOpenTutorial={openRulesFor("hearthvale")}
            />
          );
        } else if (activeGame.gameSlug === "velvet-masque") {
          overlayEl = (
            <VelvetMasqueOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("velvet-masque")}
            />
          );
        } else if (activeGame.gameSlug === "sunstone-guild") {
          overlayEl = (
            <SunstoneGuildOverlay
              {...commonProps}
              onOpenTutorial={openRulesFor("sunstone-guild")}
            />
          );
        } else if (activeGame.gameSlug === "harborreach") {
          overlayEl = (
            <HarborreachOverlay
              {...commonProps}
              onOpenTutorial={openRulesFor("harborreach")}
            />
          );
        } else if (activeGame.gameSlug === "dawnspire") {
          overlayEl = (
            <DawnspireOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("dawnspire")}
            />
          );
        } else if (activeGame.gameSlug === "lantern-watch") {
          overlayEl = (
            <LanternWatchOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("lantern-watch")}
            />
          );
        } else if (activeGame.gameSlug === "grand-promenade") {
          overlayEl = (
            <GrandPromenadeOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("grand-promenade")}
            />
          );
        } else if (activeGame.gameSlug === "gilded-deeds") {
          overlayEl = (
            <GildedDeedsOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("gilded-deeds")}
            />
          );
        } else if (activeGame.gameSlug === "chroma-flip") {
          overlayEl = (
            <ChromaFlipOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("chroma-flip")}
            />
          );
        } else if (activeGame.gameSlug === "sketch-relay") {
          overlayEl = (
            <SketchRelayOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("sketch-relay")}
            />
          );
        } else if (activeGame.gameSlug === "bistro-pass") {
          overlayEl = (
            <BistroPassOverlay
              {...commonProps}
              {...controllerProps}
              speakingUserIds={speakingUserIds}
              onOpenTutorial={openRulesFor("bistro-pass")}
            />
          );
        } else if (activeGame.gameSlug === "skillet-rush") {
          overlayEl = (
            <SkilletRushOverlay
              {...commonProps}
              {...controllerProps}
              speakingUserIds={speakingUserIds}
              onVoiceChannelChange={setVoiceChannelOverride}
              onOpenTutorial={openRulesFor("skillet-rush")}
            />
          );
        } else if (activeGame.gameSlug === "crowd-hunt") {
          overlayEl = (
            <CrowdHuntOverlay
              {...commonProps}
              {...controllerProps}
              onOpenTutorial={openRulesFor("crowd-hunt")}
            />
          );
        } else {
          overlayEl = (
            <TreasureTrailsOverlay
              {...commonProps}
              onOpenTutorial={openRulesFor("treasure-trails")}
            />
          );
        }

        return (
          <>
            {overlayEl}
            {canUseController && preferFullBoard && (
              <button
                type="button"
                onClick={() => setPreferFullBoard(false)}
                className="fixed bottom-3 right-3 z-[70] inline-flex items-center gap-1.5 rounded-2xl border-2 border-amberwarm-400 bg-espresso/95 px-3 py-1.5 text-xs font-extrabold text-amberwarm-300 shadow-xl backdrop-blur hover:brightness-110"
              >
                <Gamepad2 className="h-3.5 w-3.5" /> TV Pad Mode
              </button>
            )}
          </>
        );
      })()}

    </div>
    </VoiceProvider>
  );
}
