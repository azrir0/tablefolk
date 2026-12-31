import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room, matchMaker } = colyseus;
import { z } from "zod";
import { eq, gameCatalogue, getDb } from "@tablefolk/db";
import {
  COZY_CAFE_MAP,
  CafeStartTutorialPayloadSchema,
  ChatSendPayloadSchema,
  DEFAULT_PERSONAL_ROOM_CONFIG,
  PersonalRoomUpdatePayloadSchema,
  PlayerCarryGamePayloadSchema,
  PlayerEmotePayloadSchema,
  PlayerMovePayloadSchema,
  ProfileUpdateAvatarPayloadSchema,
  TableQuickSeatPayloadSchema,
  TableReadyPayloadSchema,
  TableReserveSeatPayloadSchema,
  TableSetGamePayloadSchema,
  TableSpectatePayloadSchema,
  TableStartGamePayloadSchema,
  censorChatMessage,
  isWalkableWorldPos,
  type ChatMessageDTO,
  type PersonalRoomAccessMode,
  type PersonalRoomConfig,
} from "@tablefolk/shared";
import {
  CAFE_QUEUE_REQUIRED_CODE,
  cafeCapacityQueue,
} from "../services/capacityQueue.js";
import {
  AuthValidationError,
  getUserProfile,
  updateUserProfileAndAvatar,
  verifyAuthToken,
} from "../services/auth.js";
import {
  sanitizeAvatarConfigForUser,
  validateAvatarCosmeticsOwnership,
} from "../services/economy.js";
import {
  PersonalRoomError,
  canUserEnterPersonalRoom,
  getPersonalRoomByCode,
  registerActivePersonalRoom,
  unregisterActivePersonalRoom,
  updatePersonalRoom,
} from "../services/personalRooms.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import {
  abortGameRoom,
  clearActiveGameForUser,
  clearUserCafePresence,
  getActiveGameForUser,
  getTeamVoiceChannel,
  registerCafeRoom,
  registerPrivateCafeCode,
  setUserCafePresence,
  unregisterCafeRoom,
} from "../services/roomRegistry.js";
import { CafeRoomState, PlayerSchema, SeatSchema, TableSchema } from "./CafeState.js";

const BOT_NAMES = ["Barista Bean", "Maple Fox", "Matcha Bot", "Latte Owl", "Scone Bear"];

const PLAYABLE_GAME_LIMITS: Record<
  string,
  { title: string; minPlayers: number; maxPlayers: number; tutorialBots: number }
> = {
  "treasure-trails": { title: "Gold Mole", minPlayers: 3, maxPlayers: 8, tutorialBots: 3 },
  hearthvale: { title: "Tile Town", minPlayers: 2, maxPlayers: 5, tutorialBots: 1 },
  "velvet-masque": { title: "Mask Swap", minPlayers: 3, maxPlayers: 8, tutorialBots: 3 },
  "sunstone-guild": { title: "Gem Craft", minPlayers: 2, maxPlayers: 4, tutorialBots: 1 },
  harborreach: { title: "Hex Island", minPlayers: 2, maxPlayers: 4, tutorialBots: 1 },
  dawnspire: { title: "Wonder Draft", minPlayers: 2, maxPlayers: 7, tutorialBots: 2 },
  "lantern-watch": { title: "Spy Vote", minPlayers: 4, maxPlayers: 8, tutorialBots: 4 },
  "grand-promenade": { title: "Rent King", minPlayers: 2, maxPlayers: 6, tutorialBots: 3 },
  "gilded-deeds": { title: "Deal Steal", minPlayers: 2, maxPlayers: 5, tutorialBots: 2 },
  "chroma-flip": { title: "One Card", minPlayers: 2, maxPlayers: 8, tutorialBots: 3 },
  "sketch-relay": { title: "Draw Chain", minPlayers: 2, maxPlayers: 8, tutorialBots: 3 },
  "bistro-pass": { title: "Chef Pass", minPlayers: 2, maxPlayers: 8, tutorialBots: 3 },
  "skillet-rush": { title: "Cook Rush", minPlayers: 2, maxPlayers: 4, tutorialBots: 1 },
  "crowd-hunt": { title: "Crowd Hunt", minPlayers: 2, maxPlayers: 16, tutorialBots: 3 },
  "night-trial": { title: "Night Trial", minPlayers: 5, maxPlayers: 16, tutorialBots: 5 },
};

let publicInstanceCounter = 0;

interface CafeJoinOptions {
  token?: string;
  accessCode?: string;
  isPrivate?: boolean;
  isPersonalRoom?: boolean;
  personalRoomCode?: string;
  roomCode?: string;
  roomAccessMode?: PersonalRoomAccessMode;
  roomConfig?: PersonalRoomConfig;
  cafeName?: string;
  ownerUserId?: string;
  maxPlayers?: number;
  queuePass?: string;
  tableId?: string;
}

interface AuthedClientData {
  userId: string;
  displayName: string;
  avatarJson: string;
  isGuest: boolean;
  isTvDisplay?: boolean;
}

interface VoicePeerEntry {
  sessionId: string;
  userId: string;
  displayName: string;
  channelId: string;
  muted: boolean;
  speaking: boolean;
}

const VoiceJoinPayloadSchema = z.object({
  channelId: z.string().trim().min(1).max(96),
  muted: z.boolean().optional(),
});

const VoiceSignalPayloadSchema = z.object({
  targetSessionId: z.string().trim().min(1).max(64),
  data: z.unknown(),
});

const VoiceStatusPayloadSchema = z.object({
  muted: z.boolean(),
  speaking: z.boolean(),
});

const RoomKickPlayerPayloadSchema = z
  .object({
    targetUserId: z.string().trim().min(1).max(64).optional(),
    targetSessionId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((v) => Boolean(v.targetUserId || v.targetSessionId), {
    message: "Specify targetUserId or targetSessionId.",
  });

export class CafeRoom extends Room<CafeRoomState> {
  private wsLimiter = createWsRateLimiter();
  private lastMoveAt = new Map<string, number>();
  private kickedUntilByUserId = new Map<string, number>();
  private voicePeers = new Map<string, VoicePeerEntry>();
  private tvDisplayClients = new Set<string>();
  private tvDisplayTableBySession = new Map<string, string>();
  private countedCapacityUsers = new Set<string>();
  private privateExpireTimer: ReturnType<typeof setTimeout> | null = null;

  onCreate(options: CafeJoinOptions) {
    const state = new CafeRoomState();
    const isPersonalRoom = Boolean(options.isPersonalRoom);
    const isPrivate = Boolean(options.isPrivate || isPersonalRoom);

    state.isPrivate = isPrivate;
    state.isPersonalRoom = isPersonalRoom;
    state.mapId = COZY_CAFE_MAP.id;

    if (isPersonalRoom) {
      const code = (
        options.personalRoomCode ||
        options.roomCode ||
        options.accessCode ||
        crypto.randomBytes(3).toString("hex")
      )
        .trim()
        .toUpperCase();
      state.cafeName = (options.cafeName || "Personal Café").slice(0, 40);
      state.instanceLabel = "Personal Room";
      state.roomCode = code;
      state.accessCode = code;
      state.ownerUserId = options.ownerUserId || "";
      state.roomAccessMode = options.roomAccessMode || "open";
      state.roomThemeJson = JSON.stringify(
        options.roomConfig ?? DEFAULT_PERSONAL_ROOM_CONFIG
      );
      this.maxClients = Math.min(Math.max(options.maxPlayers || 20, 4), 30);
      this.autoDispose = false;
      void this.setPrivate(true);
      registerActivePersonalRoom(code, this.roomId);
      this.schedulePrivateExpiry(5 * 60 * 1000);
    } else if (isPrivate) {
      state.cafeName = (options.cafeName || "Private Board Game Café").slice(0, 40);
      state.instanceLabel = "Private Room";
      state.accessCode = (
        options.accessCode || crypto.randomBytes(3).toString("hex").toUpperCase()
      ).toUpperCase();
      state.ownerUserId = options.ownerUserId || "";
      this.maxClients = Math.min(Math.max(options.maxPlayers || 16, 4), 30);
      this.autoDispose = false;
      void this.setPrivate(true);
      registerPrivateCafeCode(state.accessCode, this.roomId);
      // Expire after 5 minutes if nobody joins
      this.schedulePrivateExpiry(5 * 60 * 1000);
    } else {
      publicInstanceCounter += 1;
      state.cafeName = COZY_CAFE_MAP.name;
      state.instanceLabel = `Public #${String(publicInstanceCounter).padStart(3, "0")}`;
      this.maxClients = 30;
    }

    // Initialize every physical table & chair from the single-source-of-truth Cozy Café map
    for (const tableDef of COZY_CAFE_MAP.tables) {
      const tbl = new TableSchema();
      tbl.tableId = tableDef.id;
      tbl.name = tableDef.name;
      tbl.category = tableDef.category;
      tbl.capacity = tableDef.capacity;
      tbl.status = "AVAILABLE";
      tbl.selectedGameSlug =
        tableDef.defaultGameSlug ??
        (tableDef.capacity < 3
          ? "hearthvale"
          : tableDef.id === "table_floor_1"
            ? "velvet-masque"
            : "treasure-trails");

      for (const seatDef of tableDef.seats) {
        const seat = new SeatSchema();
        seat.seatIndex = seatDef.seatIndex;
        seat.status = "AVAILABLE";
        tbl.seats.push(seat);
      }

      state.tables.set(tbl.tableId, tbl);
    }

    this.setState(state);
    void this.setMetadata({
      cafeName: state.cafeName,
      instanceLabel: state.instanceLabel,
      isPrivate: state.isPrivate,
      isPersonalRoom: state.isPersonalRoom,
      personalRoomCode: state.isPersonalRoom ? state.roomCode : undefined,
      ownerUserId: state.isPersonalRoom ? state.ownerUserId : undefined,
    });

    registerCafeRoom(
      this.roomId,
      (tableId) => {
        this.handleGameFinished(tableId);
      },
      (tableId, gameRoomId) => {
        this.handleGameRestarted(tableId, gameRoomId);
      },
      {
        cafeName: state.cafeName,
        isPrivateCafe: state.isPrivate,
        accessCode: state.isPrivate ? state.accessCode : null,
      },
      (userId, payload) => {
        for (const [sid, player] of this.state.players.entries()) {
          if (player.userId === userId) {
            const target = this.clients.find((c) => c.sessionId === sid);
            target?.send("cafe.matchRewards", payload);
          }
        }
      }
    );

    this.registerMessageHandlers();
  }

  private schedulePrivateExpiry(ms: number) {
    if (!this.state?.isPrivate) return;
    if (this.privateExpireTimer) clearTimeout(this.privateExpireTimer);
    this.privateExpireTimer = setTimeout(() => {
      if (this.clients.length === 0) {
        void this.disconnect();
      }
    }, ms);
  }

  async onAuth(client: Client, options: CafeJoinOptions): Promise<AuthedClientData> {
    if (!options?.token) {
      throw new Error("Authentication token required.");
    }
    const verified = await verifyAuthToken(options.token);
    const allowedByTvRoom = Boolean(
      verified.isTvDisplay && verified.tvRoomId === this.roomId
    );

    if (this.state.isPersonalRoom) {
      // Authoritative live DB check so locked / friends-only settings cannot be bypassed via direct roomId or TV token!
      const liveRoom = this.state.roomCode
        ? await getPersonalRoomByCode(
            this.state.roomCode,
            verified.isTvDisplay ? null : verified.sub
          )
        : null;
      if (liveRoom) {
        this.state.cafeName = liveRoom.name;
        this.state.roomAccessMode = liveRoom.accessMode;
        this.state.roomThemeJson = JSON.stringify(liveRoom.config);
        this.state.ownerUserId = liveRoom.userId;
      }

      const effectiveAccessMode = liveRoom?.accessMode ?? this.state.roomAccessMode;

      if (verified.isTvDisplay) {
        if (!allowedByTvRoom || effectiveAccessMode !== "open") {
          throw new Error("TV display cannot join a locked or friends-only Personal Room.");
        }
      } else {
        const kickedUntil = this.kickedUntilByUserId.get(verified.sub);
        if (kickedUntil && kickedUntil > Date.now() && verified.sub !== this.state.ownerUserId) {
          throw new Error("You were recently removed from this Personal Room by the host.");
        }
        if (kickedUntil && kickedUntil <= Date.now()) {
          this.kickedUntilByUserId.delete(verified.sub);
        }

        const access = await canUserEnterPersonalRoom(
          {
            userId: liveRoom?.userId ?? this.state.ownerUserId,
            accessMode: effectiveAccessMode,
          },
          verified.sub
        );
        if (!access.allowed) {
          throw new Error(access.reason || "You do not have access to this Personal Room.");
        }
      }
    } else if (this.state.isPrivate) {
      const provided = (options.accessCode || "").trim().toUpperCase();
      if (
        provided !== this.state.accessCode &&
        verified.sub !== this.state.ownerUserId &&
        !allowedByTvRoom
      ) {
        throw new Error("Invalid private café access code.");
      }
    }

    if (verified.isTvDisplay) {
      return {
        userId: verified.sub,
        displayName: "Living Room TV",
        avatarJson: "{}",
        isGuest: true,
        isTvDisplay: true,
      };
    }

    // Authoritative server capacity check (reconnecting match players & already-inside guests bypass!)
    const hasActiveMatch = Boolean(getActiveGameForUser(verified.sub));
    const admission = cafeCapacityQueue.verifyAndConsumeAdmission(
      verified.sub,
      options.queuePass,
      {
        isTvDisplay: false,
        hasActiveMatch,
      }
    );
    if (!admission.allowed) {
      throw new Error(CAFE_QUEUE_REQUIRED_CODE);
    }

    const profile = await getUserProfile(verified.sub);
    if (!profile) {
      throw new Error("Player profile not found.");
    }

    const safeAvatar = await sanitizeAvatarConfigForUser(
      profile.userId,
      profile.avatarConfig
    );

    return {
      userId: profile.userId,
      displayName: profile.displayName,
      avatarJson: JSON.stringify(safeAvatar),
      isGuest: profile.isGuest,
    };
  }

  private refreshTvDisplayFlags() {
    const activeTableIds = new Set(this.tvDisplayTableBySession.values());
    for (const table of this.state.tables.values()) {
      table.hasTvDisplay = activeTableIds.has(table.tableId);
    }
  }

  onJoin(client: Client, options?: CafeJoinOptions, auth?: AuthedClientData) {
    if (!auth) return;
    if (this.privateExpireTimer) {
      clearTimeout(this.privateExpireTimer);
      this.privateExpireTimer = null;
    }

    // Silent Big-Screen TV observer: syncs live café/table state without spawning a ghost avatar
    if (auth.isTvDisplay) {
      this.tvDisplayClients.add(client.sessionId);
      const requestedTableId = options?.tableId?.trim() || "table_large_1";
      const targetTable =
        this.state.tables.get(requestedTableId) ?? this.state.tables.get("table_large_1");
      if (targetTable) {
        this.tvDisplayTableBySession.set(client.sessionId, targetTable.tableId);
        this.refreshTvDisplayFlags();
      }
      client.send("tv.attached", {
        roomId: this.roomId,
        cafeName: this.state.cafeName,
        tableId: targetTable?.tableId ?? requestedTableId,
        isPrivate: this.state.isPrivate,
        accessCode: this.state.isPrivate ? this.state.accessCode : null,
      });
      return;
    }

    const player = new PlayerSchema();
    player.sessionId = client.sessionId;
    player.userId = auth.userId;
    player.displayName = auth.displayName;
    player.avatarJson = auth.avatarJson;

    // Preserve state & seat seamlessly if the same user reconnected on a fresh socket
    let restoredFromPrevious = false;
    for (const [sid, existing] of this.state.players.entries()) {
      if (existing.userId === auth.userId && sid !== client.sessionId) {
        if (!restoredFromPrevious) {
          player.x = existing.x;
          player.y = existing.y;
          player.facing = existing.facing;
          player.carryingGameSlug = existing.carryingGameSlug;
          player.inGameSessionId = existing.inGameSessionId;
          player.isReady = existing.isReady;

          if (existing.seatedTableId) {
            const table = this.state.tables.get(existing.seatedTableId);
            const seat = table?.seats.at(existing.seatIndex);
            if (table && seat && seat.occupantSessionId === sid) {
              seat.occupantSessionId = client.sessionId;
              seat.occupantName = auth.displayName;
              player.seatedTableId = existing.seatedTableId;
              player.seatIndex = existing.seatIndex;
            }
          }
          restoredFromPrevious = true;
        } else {
          this.releasePlayerSeat(existing, false);
        }

        this.removeVoicePeer(sid);
        this.state.players.delete(sid);
        this.wsLimiter.clearSession(sid);
        this.lastMoveAt.delete(sid);
      }
    }

    if (!restoredFromPrevious) {
      // Slight jitter around spawn rug so multiple joining players don't stack identically
      const jitterX = (Math.random() - 0.5) * 64;
      const jitterY = (Math.random() - 0.5) * 28;
      const spawnX = COZY_CAFE_MAP.spawnPoint.x + jitterX;
      const spawnY = COZY_CAFE_MAP.spawnPoint.y + jitterY;
      player.x = isWalkableWorldPos(spawnX, spawnY) ? spawnX : COZY_CAFE_MAP.spawnPoint.x;
      player.y = isWalkableWorldPos(spawnX, spawnY) ? spawnY : COZY_CAFE_MAP.spawnPoint.y;
      player.facing = "north";
    }

    // Check if this user has an active in-progress game match they can rejoin
    const activeGame = getActiveGameForUser(auth.userId);
    if (activeGame) {
      if (activeGame.cafeRoomId === this.roomId && !player.seatedTableId) {
        const table = this.state.tables.get(activeGame.tableId);
        const tableDef = COZY_CAFE_MAP.tables.find((t) => t.id === activeGame.tableId);
        if (table && tableDef && table.activeGameRoomId === activeGame.gameRoomId) {
          const openSeat = table.seats.find((s) => s.status === "AVAILABLE");
          if (openSeat) {
            const seatDef = tableDef.seats[openSeat.seatIndex];
            openSeat.status = "OCCUPIED";
            openSeat.occupantSessionId = client.sessionId;
            openSeat.occupantUserId = player.userId;
            openSeat.occupantName = player.displayName;
            openSeat.isBot = false;
            openSeat.isReady = true;
            player.seatedTableId = table.tableId;
            player.seatIndex = openSeat.seatIndex;
            player.inGameSessionId = activeGame.gameRoomId;
            if (!table.hostUserId) table.hostUserId = player.userId;
            if (seatDef) {
              player.x = seatDef.x;
              player.y = seatDef.y;
              player.facing = seatDef.facing;
            }
          }
        }
      }
      client.send("game.rejoinAvailable", activeGame);
    }

    this.state.players.set(client.sessionId, player);
    if (!this.countedCapacityUsers.has(player.userId)) {
      this.countedCapacityUsers.add(player.userId);
      cafeCapacityQueue.markUserEnteredCafe(player.userId);
    }
    setUserCafePresence(player.userId, {
      cafeRoomId: this.roomId,
      cafeName: this.state.cafeName,
      isPrivateCafe: this.state.isPrivate,
      accessCode: this.state.isPrivate ? this.state.accessCode : null,
    });
    client.send("voice.summary", { countsByChannel: this.getVoiceCountsByChannel() });

    this.broadcast("player.joined", {
      sessionId: client.sessionId,
      userId: player.userId,
      displayName: player.displayName,
    });
  }

  async onLeave(client: Client, consented: boolean) {
    if (this.tvDisplayClients.delete(client.sessionId)) {
      this.wsLimiter.clearSession(client.sessionId);
      if (this.tvDisplayTableBySession.delete(client.sessionId)) {
        this.refreshTvDisplayFlags();
      }
      if (this.state.isPrivate && this.clients.length === 0) {
        this.schedulePrivateExpiry(5 * 60 * 1000);
      }
      return;
    }

    const player = this.state.players.get(client.sessionId);
    if (!player) {
      this.wsLimiter.clearSession(client.sessionId);
      return;
    }

    if (!consented) {
      try {
        await this.allowReconnection(client, 30);
        return;
      } catch {
        // Timed out — clean up below
      }
    }

    // Re-check in case a newer socket already replaced this player entry
    const currentPlayer = this.state.players.get(client.sessionId);
    if (!currentPlayer) {
      this.wsLimiter.clearSession(client.sessionId);
      return;
    }

    this.removeVoicePeer(client.sessionId);
    this.releasePlayerSeat(currentPlayer, false);
    this.state.players.delete(client.sessionId);
    this.wsLimiter.clearSession(client.sessionId);
    this.lastMoveAt.delete(client.sessionId);

    const stillInRoom = Array.from(this.state.players.values()).some(
      (p) => p.userId === currentPlayer.userId
    );
    if (!stillInRoom) {
      clearUserCafePresence(currentPlayer.userId, this.roomId);
      if (this.countedCapacityUsers.delete(currentPlayer.userId)) {
        cafeCapacityQueue.markUserLeftCafe(currentPlayer.userId);
      }
    }

    this.broadcast("player.left", {
      sessionId: client.sessionId,
      userId: currentPlayer.userId,
      displayName: currentPlayer.displayName,
    });

    if (this.state.isPrivate && this.clients.length === 0) {
      this.schedulePrivateExpiry(5 * 60 * 1000);
    }
  }

  onDispose() {
    if (this.privateExpireTimer) clearTimeout(this.privateExpireTimer);
    this.wsLimiter.dispose();
    for (const uid of this.countedCapacityUsers) {
      cafeCapacityQueue.markUserLeftCafe(uid);
    }
    this.countedCapacityUsers.clear();
    if (this.state.isPersonalRoom && this.state.roomCode) {
      unregisterActivePersonalRoom(this.state.roomCode, this.roomId);
    }
    unregisterCafeRoom(
      this.roomId,
      this.state.isPersonalRoom ? undefined : this.state.accessCode
    );
  }

  private canControlTable(client: Client, table: TableSchema): boolean {
    if (this.tvDisplayClients.has(client.sessionId)) {
      return (
        this.state.isPrivate &&
        !this.state.isPersonalRoom &&
        this.tvDisplayTableBySession.get(client.sessionId) === table.tableId
      );
    }
    const player = this.state.players.get(client.sessionId);
    return Boolean(player && table.hostUserId === player.userId);
  }

  private registerMessageHandlers() {
    // 0. Liveness ping so mobile browsers waking from background detect zombie half-open sockets
    this.onMessage("cafe.ping", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      client.send("cafe.pong", { ts: Date.now() });
    });

    // 1. Movement with server-side speed, rate-limit & walkability validation
    this.onMessage("player.move", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "move")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player || player.seatedTableId) return;

      const parsed = PlayerMovePayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const now = Date.now();
      const prevTime = this.lastMoveAt.get(client.sessionId) ?? now - 100;
      const dtSec = Math.min(Math.max((now - prevTime) / 1000, 0.016), 0.5);

      const { x, y, facing, isMoving } = parsed.data;
      const dist = Math.hypot(x - player.x, y - player.y);
      const maxAllowedDist = Math.max(300 * dtSec + 64, 96);

      if (dist <= maxAllowedDist && isWalkableWorldPos(x, y, 10)) {
        player.x = x;
        player.y = y;
        this.lastMoveAt.set(client.sessionId, now);
      }
      player.facing = facing;
      player.isMoving = isMoving;
    });

    // 2. Character Emotes
    this.onMessage("player.emote", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "emote")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = PlayerEmotePayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      player.emote = parsed.data.emote;
      player.emoteSeq += 1;
      this.broadcast("player.emoted", {
        sessionId: client.sessionId,
        userId: player.userId,
        emote: parsed.data.emote,
      });
    });

    // 3. Wardrobe: Carry selected game box
    this.onMessage("player.carryGame", async (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = PlayerCarryGamePayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const slug = parsed.data.gameSlug;
      if (!slug) {
        player.carryingGameSlug = "";
        return;
      }

      const db = await getDb();
      const [game] = await db
        .select()
        .from(gameCatalogue)
        .where(eq(gameCatalogue.slug, slug))
        .limit(1);

      if (!game || !game.isAvailable) {
        client.send("cafe.error", { message: "That board game is coming soon!" });
        return;
      }

      player.carryingGameSlug = game.slug;
      client.send("cafe.notice", {
        message: `You picked up ${game.title}! Walk to any ${game.minPlayers}–${game.maxPlayers} seat table and tap a chair.`,
      });
    });

    // 4. Refresh avatar & displayName live after saving in Avatar Customizer / Profile / Shop
    this.onMessage("player.refreshProfile", async (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const profile = await getUserProfile(player.userId);
      if (!profile) return;
      const safeAvatar = await sanitizeAvatarConfigForUser(
        player.userId,
        profile.avatarConfig
      );
      player.displayName = profile.displayName;
      player.avatarJson = JSON.stringify(safeAvatar);
      if (player.seatedTableId && player.seatIndex >= 0) {
        const seat = this.state.tables.get(player.seatedTableId)?.seats.at(player.seatIndex);
        if (seat && seat.occupantSessionId === client.sessionId) {
          seat.occupantName = profile.displayName;
        }
      }
    });

    // 4b. Direct Avatar Update with strict server-side cosmetic ownership enforcement
    this.onMessage("profile.updateAvatar", async (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) {
        client.send("cafe.error", {
          message: "Please wait a moment before updating your avatar again.",
        });
        return;
      }
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      const parsed = ProfileUpdateAvatarPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("cafe.error", { message: "Invalid avatar configuration." });
        return;
      }

      try {
        const ownership = await validateAvatarCosmeticsOwnership(
          player.userId,
          parsed.data.avatarConfig
        );
        if (!ownership.ok) {
          client.send("cafe.error", {
            message: "You can only equip cosmetics that you own.",
          });
          return;
        }

        const updated = await updateUserProfileAndAvatar(player.userId, {
          avatarConfig: ownership.sanitized,
          displayName: parsed.data.displayName,
        });

        player.displayName = updated.displayName;
        player.avatarJson = JSON.stringify(ownership.sanitized);
        if (player.seatedTableId && player.seatIndex >= 0) {
          const seat = this.state.tables.get(player.seatedTableId)?.seats.at(player.seatIndex);
          if (seat && seat.occupantSessionId === client.sessionId) {
            seat.occupantName = updated.displayName;
          }
        }
        client.send("profile.avatarUpdated", {
          displayName: updated.displayName,
          avatarConfig: ownership.sanitized,
        });
      } catch (err) {
        const msg =
          err instanceof AuthValidationError
            ? err.message
            : "Could not save avatar changes right now.";
        client.send("cafe.error", { message: msg });
      }
    });

    // 4c. Personal Room Live Customization (owner updates name / accessMode / decor live!)
    this.onMessage("room.updateConfig", async (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) {
        client.send("cafe.error", {
          message: "Slow down a bit before updating room settings again.",
        });
        return;
      }
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (!this.state.isPersonalRoom || player.userId !== this.state.ownerUserId) {
        client.send("cafe.error", {
          message: "Only the Personal Room owner can customize this room.",
        });
        return;
      }

      const parsed = PersonalRoomUpdatePayloadSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("cafe.error", {
          message: parsed.error.issues[0]?.message || "Invalid Personal Room settings.",
        });
        return;
      }

      try {
        const updated = await updatePersonalRoom(player.userId, parsed.data);
        this.state.cafeName = updated.name;
        this.state.roomAccessMode = updated.accessMode;
        this.state.roomThemeJson = JSON.stringify(updated.config);
        void this.setMetadata({
          cafeName: this.state.cafeName,
          instanceLabel: this.state.instanceLabel,
          isPrivate: this.state.isPrivate,
          isPersonalRoom: true,
          personalRoomCode: this.state.roomCode,
          ownerUserId: this.state.ownerUserId,
        });

        this.broadcast("room.configUpdated", {
          roomCode: updated.roomCode,
          name: updated.name,
          accessMode: updated.accessMode,
          config: updated.config,
        });
      } catch (err) {
        const msg =
          err instanceof PersonalRoomError
            ? err.message
            : "Could not update Personal Room settings right now.";
        client.send("cafe.error", { message: msg });
      }
    });

    // 4d. Personal Room Host Kick (owner can remove an unwanted guest from their Personal Room!)
    this.onMessage("room.kickPlayer", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (!this.state.isPersonalRoom || player.userId !== this.state.ownerUserId) {
        client.send("cafe.error", {
          message: "Only the Personal Room host can remove guests.",
        });
        return;
      }

      const parsed = RoomKickPlayerPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const { targetUserId, targetSessionId } = parsed.data;
      const matchingSessions: Array<{ sid: string; userId: string; displayName: string }> = [];
      for (const [sid, p] of this.state.players.entries()) {
        const matches =
          (targetSessionId && sid === targetSessionId) ||
          (targetUserId && p.userId === targetUserId);
        if (matches && p.userId !== this.state.ownerUserId) {
          matchingSessions.push({ sid, userId: p.userId, displayName: p.displayName });
        }
      }

      if (matchingSessions.length === 0) {
        client.send("cafe.error", { message: "Guest not found in this Personal Room." });
        return;
      }

      const kickedNames = new Set<string>();
      for (const target of matchingSessions) {
        this.kickedUntilByUserId.set(target.userId, Date.now() + 5 * 60 * 1000);
        kickedNames.add(target.displayName);

        const targetPlayer = this.state.players.get(target.sid);
        if (targetPlayer) {
          this.releasePlayerSeat(targetPlayer, true);
        }
        const targetClient = this.clients.find((c) => c.sessionId === target.sid);
        if (targetClient) {
          targetClient.send("room.kicked", {
            roomCode: this.state.roomCode,
            reason: "You were removed from this Personal Room by the host.",
          });
          targetClient.leave(4003, "Removed by room host");
        }
      }

      const label = Array.from(kickedNames).join(", ");
      client.send("cafe.notice", {
        message: `Removed ${label} from your Personal Room.`,
      });
    });

    // 5. Hybrid Table Seating: Atomic Seat Reservation
    this.onMessage("table.reserveSeat", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = TableReserveSeatPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const { tableId, seatIndex } = parsed.data;
      const table = this.state.tables.get(tableId);
      const tableDef = COZY_CAFE_MAP.tables.find((t) => t.id === tableId);
      if (!table || !tableDef) return;

      if (table.status === "IN_PROGRESS") {
        const activeGame = getActiveGameForUser(player.userId);
        if (activeGame && activeGame.gameRoomId === table.activeGameRoomId) {
          client.send("table.gameStarted", {
            tableId: table.tableId,
            gameRoomId: activeGame.gameRoomId,
            gameSlug: activeGame.gameSlug,
          });
          return;
        }
        if (table.activeGameRoomId) {
          client.send("table.spectateStarted", {
            tableId: table.tableId,
            tableName: table.name,
            gameRoomId: table.activeGameRoomId,
            gameSlug: table.selectedGameSlug || "treasure-trails",
          });
          return;
        }
        client.send("cafe.error", { message: "A game is currently in progress at this table." });
        return;
      }

      // Physical proximity validation (unless switching chairs at the same table)
      if (player.seatedTableId !== tableId) {
        const dist = Math.hypot(player.x - tableDef.x, player.y - tableDef.y);
        if (dist > tableDef.interactionRadius + 80) {
          client.send("cafe.error", {
            message: `Walk closer to ${tableDef.name} to choose a seat!`,
          });
          return;
        }
      }

      const seat = table.seats.at(seatIndex);
      const seatDef = tableDef.seats[seatIndex];
      if (!seat || !seatDef) return;

      if (seat.status !== "AVAILABLE") {
        client.send("cafe.error", { message: "That chair is already taken." });
        return;
      }

      // Release any previous seat cleanly before occupying the new one
      this.releasePlayerSeat(player, true);

      seat.status = "OCCUPIED";
      seat.occupantSessionId = client.sessionId;
      seat.occupantUserId = player.userId;
      seat.occupantName = player.displayName;
      seat.isBot = false;
      seat.isReady = false;

      player.seatedTableId = tableId;
      player.seatIndex = seatIndex;
      player.x = seatDef.x;
      player.y = seatDef.y;
      player.facing = seatDef.facing;
      player.isMoving = false;
      player.isReady = false;

      // Assign host if table had no human host yet
      if (!table.hostUserId) {
        table.hostUserId = player.userId;
      }

      // If player walked over carrying a compatible game box, place it on the table!
      if (player.carryingGameSlug) {
        const carriedMeta = PLAYABLE_GAME_LIMITS[player.carryingGameSlug];
        if (carriedMeta && table.capacity < carriedMeta.minPlayers) {
          client.send("cafe.notice", {
            message: `${table.name} only fits ${table.capacity} players — ${carriedMeta.title} needs ${carriedMeta.minPlayers}–${carriedMeta.maxPlayers} seats!`,
          });
        } else if (carriedMeta) {
          table.selectedGameSlug = player.carryingGameSlug;
          player.carryingGameSlug = "";
        }
      }

      this.recomputeTableStatus(table);
    });

    // 5b. Instant Phone QR Join / Quick Seat (teleports directly into first open chair at target table)
    this.onMessage("table.quickSeat", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = TableQuickSeatPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const requestedId = parsed.data.tableId;
      const table =
        this.state.tables.get(requestedId) ??
        this.state.tables.get("table_large_1");
      const tableDef = table
        ? COZY_CAFE_MAP.tables.find((t) => t.id === table.tableId)
        : undefined;
      if (!table || !tableDef) return;

      if (table.status === "IN_PROGRESS") {
        const activeGame = getActiveGameForUser(player.userId);
        if (activeGame && activeGame.gameRoomId === table.activeGameRoomId) {
          client.send("table.gameStarted", {
            tableId: table.tableId,
            gameRoomId: activeGame.gameRoomId,
            gameSlug: activeGame.gameSlug,
          });
          return;
        }
        if (table.activeGameRoomId) {
          client.send("table.spectateStarted", {
            tableId: table.tableId,
            tableName: table.name,
            gameRoomId: table.activeGameRoomId,
            gameSlug: table.selectedGameSlug || "treasure-trails",
          });
          return;
        }
        return;
      }

      if (player.seatedTableId === table.tableId) return;

      const openSeat = table.seats.find((s) => s.status === "AVAILABLE");
      if (!openSeat) {
        client.send("cafe.error", {
          message: `${table.name} is currently full (${table.capacity}/${table.capacity}).`,
        });
        return;
      }
      const seatDef = tableDef.seats[openSeat.seatIndex];
      if (!seatDef) return;

      this.releasePlayerSeat(player, true);

      openSeat.status = "OCCUPIED";
      openSeat.occupantSessionId = client.sessionId;
      openSeat.occupantUserId = player.userId;
      openSeat.occupantName = player.displayName;
      openSeat.isBot = false;
      openSeat.isReady = true;

      player.seatedTableId = table.tableId;
      player.seatIndex = openSeat.seatIndex;
      player.x = seatDef.x;
      player.y = seatDef.y;
      player.facing = seatDef.facing;
      player.isMoving = false;
      player.isReady = true;

      if (!table.hostUserId) {
        table.hostUserId = player.userId;
      }

      this.recomputeTableStatus(table);
      client.send("cafe.notice", {
        message: `Seated at ${table.name}! Ready for Big Screen play.`,
      });
    });

    // 6. Stand up / Leave Table
    this.onMessage("table.releaseSeat", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.seatedTableId) return;
      this.releasePlayerSeat(player, true);
    });

    // 7. Quick Game Switcher at Table (Host OR authorized private-room TV Display)
    this.onMessage("table.setGame", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const parsed = TableSetGamePayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const table = this.state.tables.get(parsed.data.tableId);
      if (!table || table.status === "IN_PROGRESS") return;
      if (!this.canControlTable(client, table)) return;
      const meta = PLAYABLE_GAME_LIMITS[parsed.data.gameSlug];
      if (!meta) {
        client.send("cafe.error", { message: "That board game is coming soon!" });
        return;
      }
      if (table.capacity < meta.minPlayers) {
        client.send("cafe.error", {
          message: `${meta.title} requires a ${meta.minPlayers}–${meta.maxPlayers} seat table.`,
        });
        return;
      }
      table.selectedGameSlug = parsed.data.gameSlug;
    });

    // 7b. Spectate any live in-progress table (or resume if already a participant!)
    this.onMessage("table.spectate", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = TableSpectatePayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const table = this.state.tables.get(parsed.data.tableId);
      if (!table || table.status !== "IN_PROGRESS" || !table.activeGameRoomId) {
        client.send("cafe.error", { message: "No live match is currently running at that table." });
        return;
      }

      const activeGame = getActiveGameForUser(player.userId);
      if (activeGame && activeGame.gameRoomId === table.activeGameRoomId) {
        client.send("table.gameStarted", {
          tableId: table.tableId,
          gameRoomId: activeGame.gameRoomId,
          gameSlug: activeGame.gameSlug,
        });
        return;
      }

      client.send("table.spectateStarted", {
        tableId: table.tableId,
        tableName: table.name,
        gameRoomId: table.activeGameRoomId,
        gameSlug: table.selectedGameSlug || "treasure-trails",
      });
    });

    // 8. Ready Up Toggle
    this.onMessage("table.ready", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.seatedTableId) return;
      const parsed = TableReadyPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const table = this.state.tables.get(player.seatedTableId);
      if (!table || table.status === "IN_PROGRESS") return;

      const seat = table.seats.at(player.seatIndex);
      if (!seat || seat.occupantSessionId !== client.sessionId) return;

      player.isReady = parsed.data.ready;
      seat.isReady = parsed.data.ready;
    });

    // 9. Practice Bot Controls (Host OR authorized private-room TV Display can fill empty chairs with Café Bots!)
    this.onMessage("table.addBot", (client, raw: { tableId?: string }) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      if (!raw?.tableId) return;
      const table = this.state.tables.get(raw.tableId);
      if (!table || table.status === "IN_PROGRESS") return;
      if (!this.canControlTable(client, table)) return;

      const occupiedCount = table.seats.filter((s) => s.status !== "AVAILABLE").length;
      const maxForGame = PLAYABLE_GAME_LIMITS[table.selectedGameSlug]?.maxPlayers ?? 8;
      if (occupiedCount >= maxForGame) {
        client.send("cafe.error", {
          message: `This game supports up to ${maxForGame} players.`,
        });
        return;
      }

      const openSeat = table.seats.find((s) => s.status === "AVAILABLE");
      if (!openSeat) {
        client.send("cafe.error", { message: "No empty chairs left at this table." });
        return;
      }

      const existingBots = table.seats.filter((s) => s.isBot).length;
      const botName = BOT_NAMES[existingBots % BOT_NAMES.length]!;
      const botId = `bot_${table.tableId}_${openSeat.seatIndex}`;

      openSeat.status = "BOT";
      openSeat.occupantSessionId = botId;
      openSeat.occupantUserId = botId;
      openSeat.occupantName = botName;
      openSeat.isBot = true;
      openSeat.isReady = true;

      this.recomputeTableStatus(table);
    });

    this.onMessage("table.removeBot", (client, raw: { tableId?: string; seatIndex?: number }) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      if (!raw?.tableId) return;
      const table = this.state.tables.get(raw.tableId);
      if (!table || table.status === "IN_PROGRESS") return;
      if (!this.canControlTable(client, table)) return;

      const targetSeat =
        typeof raw.seatIndex === "number"
          ? table.seats.at(raw.seatIndex)
          : [...table.seats].reverse().find((s) => Boolean(s?.isBot));

      if (!targetSeat || !targetSeat.isBot) return;
      this.clearSeat(targetSeat);
      this.recomputeTableStatus(table);
    });

    // 10. Start Board Game Session (Spawns dedicated GameRoom while keeping avatars seated!)
    this.onMessage("table.startGame", async (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const parsed = TableStartGamePayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const {
        tableId,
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
        crowdHuntSeconds,
        nightTrialMode,
      } = parsed.data;
      const table = this.state.tables.get(tableId);
      if (!table || table.status === "IN_PROGRESS") return;

      if (!this.canControlTable(client, table)) {
        client.send("cafe.error", { message: "Only the table host can start the game." });
        return;
      }

      const slug = table.selectedGameSlug;
      const gameMeta = PLAYABLE_GAME_LIMITS[slug];
      if (!gameMeta) {
        client.send("cafe.error", {
          message: "Please pick an available café game before starting!",
        });
        return;
      }

      const occupiedSeats = table.seats.filter((s) => s.status !== "AVAILABLE");
      const { minPlayers: minP, maxPlayers: maxP, title: gameTitle } = gameMeta;
      if (occupiedSeats.length < minP || occupiedSeats.length > maxP) {
        client.send("cafe.error", {
          message: `${gameTitle} needs ${minP}–${maxP} players (currently ${occupiedSeats.length}). Invite friends or adjust Practice Bots!`,
        });
        return;
      }

      const unreadyHumans = occupiedSeats.filter(
        (s) => !s.isBot && s.occupantUserId !== table.hostUserId && !s.isReady
      );
      if (unreadyHumans.length > 0) {
        client.send("cafe.error", {
          message: "Waiting for all seated players to click Ready.",
        });
        return;
      }

      const seatedPlayers = occupiedSeats.map((s) => {
        const human = !s.isBot ? this.state.players.get(s.occupantSessionId) : undefined;
        let avatarConfig: unknown = undefined;
        if (human?.avatarJson) {
          try {
            avatarConfig = JSON.parse(human.avatarJson);
          } catch {
            avatarConfig = undefined;
          }
        }
        return {
          userId: s.occupantUserId,
          displayName: s.occupantName,
          seatIndex: s.seatIndex,
          isBot: s.isBot,
          avatarConfig,
        };
      });

      const gameRoom =
        slug === "hearthvale"
          ? await matchMaker.createRoom("hearthvale", {
              cafeRoomId: this.roomId,
              tableId: table.tableId,
              gameSlug: "hearthvale",
              config: {
                deckSize,
                turnSeconds,
              },
              players: seatedPlayers,
            })
          : slug === "velvet-masque"
            ? await matchMaker.createRoom("velvet-masque", {
                cafeRoomId: this.roomId,
                tableId: table.tableId,
                gameSlug: "velvet-masque",
                config: {
                  targetCoins,
                  turnSeconds,
                },
                players: seatedPlayers,
              })
            : slug === "sunstone-guild"
              ? await matchMaker.createRoom("sunstone-guild", {
                  cafeRoomId: this.roomId,
                  tableId: table.tableId,
                  gameSlug: "sunstone-guild",
                  config: {
                    targetPrestige,
                    turnSeconds,
                  },
                  players: seatedPlayers,
                })
              : slug === "harborreach"
                ? await matchMaker.createRoom("harborreach", {
                    cafeRoomId: this.roomId,
                    tableId: table.tableId,
                    gameSlug: "harborreach",
                    config: {
                      targetVP,
                      turnSeconds,
                    },
                    players: seatedPlayers,
                  })
                : slug === "dawnspire"
                  ? await matchMaker.createRoom("dawnspire", {
                      cafeRoomId: this.roomId,
                      tableId: table.tableId,
                      gameSlug: "dawnspire",
                      config: {
                        wonderSide,
                        turnSeconds,
                      },
                      players: seatedPlayers,
                    })
                  : slug === "lantern-watch"
                    ? await matchMaker.createRoom("lantern-watch", {
                        cafeRoomId: this.roomId,
                        tableId: table.tableId,
                        gameSlug: "lantern-watch",
                        config: {
                          mode: watchMode,
                          turnSeconds,
                        },
                        players: seatedPlayers,
                      })
                    : slug === "grand-promenade"
                      ? await matchMaker.createRoom("grand-promenade", {
                          cafeRoomId: this.roomId,
                          tableId: table.tableId,
                          gameSlug: "grand-promenade",
                          config: {
                            mode: promenadeMode,
                            targetNetWorth: promenadeMode === "classic" ? 4000 : 2500,
                            turnSeconds,
                          },
                          players: seatedPlayers,
                        })
                      : slug === "gilded-deeds"
                        ? await matchMaker.createRoom("gilded-deeds", {
                            cafeRoomId: this.roomId,
                            tableId: table.tableId,
                            gameSlug: "gilded-deeds",
                            config: {
                              setsToWin,
                              turnSeconds: Math.max(45, turnSeconds),
                            },
                            players: seatedPlayers,
                          })
                        : slug === "chroma-flip"
                          ? await matchMaker.createRoom("chroma-flip", {
                              cafeRoomId: this.roomId,
                              tableId: table.tableId,
                              gameSlug: "chroma-flip",
                              config: {
                                mode: chromaMode,
                                stacking: chromaStacking,
                                sevenZero: chromaSevenZero,
                                turnSeconds,
                              },
                              players: seatedPlayers,
                            })
                          : slug === "sketch-relay"
                            ? await matchMaker.createRoom("sketch-relay", {
                                cafeRoomId: this.roomId,
                                tableId: table.tableId,
                                gameSlug: "sketch-relay",
                                config: {
                                  mode: sketchMode,
                                  speed: "normal",
                                  dynamicTimer: true,
                                },
                                players: seatedPlayers,
                              })
                            : slug === "bistro-pass"
                              ? await matchMaker.createRoom("bistro-pass", {
                                  cafeRoomId: this.roomId,
                                  tableId: table.tableId,
                                  gameSlug: "bistro-pass",
                                  config: {
                                    mode: bistroMode,
                                    compassEnabled: bistroMode !== "chaos",
                                  },
                                  players: seatedPlayers,
                                })
                              : slug === "skillet-rush"
                                ? await matchMaker.createRoom("skillet-rush", {
                                    cafeRoomId: this.roomId,
                                    tableId: table.tableId,
                                    gameSlug: "skillet-rush",
                                    config: {
                                      mode: skilletMode,
                                      shiftSeconds: skilletShiftSeconds,
                                    },
                                    players: seatedPlayers,
                                  })
                                : slug === "crowd-hunt"
                                  ? await matchMaker.createRoom("crowd-hunt", {
                                      cafeRoomId: this.roomId,
                                      tableId: table.tableId,
                                      gameSlug: "crowd-hunt",
                                      config: {
                                        totalRounds: crowdRounds,
                                        huntSeconds: crowdHuntSeconds,
                                      },
                                      players: seatedPlayers,
                                    })
                                  : slug === "night-trial"
                                    ? await matchMaker.createRoom("night-trial", {
                                        cafeRoomId: this.roomId,
                                        tableId: table.tableId,
                                        gameSlug: "night-trial",
                                        config: {
                                          mode: nightTrialMode,
                                          discussionSeconds: 30,
                                          nightSeconds: 28,
                                        },
                                        players: seatedPlayers,
                                      })
                                    : await matchMaker.createRoom("game", {
                                  cafeRoomId: this.roomId,
                                  tableId: table.tableId,
                                  gameSlug: "treasure-trails",
                                  config: {
                                    totalRounds: rounds,
                                    turnSeconds,
                                    mysteryRoles,
                                  },
                                  players: seatedPlayers,
                                });

      table.status = "IN_PROGRESS";
      table.activeGameRoomId = gameRoom.roomId;

      for (const s of occupiedSeats) {
        if (!s.isBot) {
          const p = this.state.players.get(s.occupantSessionId);
          if (p) {
            p.inGameSessionId = gameRoom.roomId;
          }
          const targetClient = this.clients.find((c) => c.sessionId === s.occupantSessionId);
          targetClient?.send("table.gameStarted", {
            tableId: table.tableId,
            gameRoomId: gameRoom.roomId,
            gameSlug: table.selectedGameSlug,
          });
        }
      }

      // Notify any attached Big-Screen TV displays immediately
      for (const tvSid of this.tvDisplayClients) {
        const tvClient = this.clients.find((c) => c.sessionId === tvSid);
        tvClient?.send("tv.gameStarted", {
          tableId: table.tableId,
          gameRoomId: gameRoom.roomId,
          gameSlug: table.selectedGameSlug,
        });
      }
    });

    // 10b. Launch Guided Bot Practice Tutorial (1 Human + Smart Café Bots, zero table lock!)
    this.onMessage("cafe.startTutorial", async (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) {
        client.send("cafe.error", { message: "Please wait a moment before starting another tutorial." });
        return;
      }
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = CafeStartTutorialPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const slug = parsed.data.gameSlug;
      const tutorialTableId = `tutorial_${player.userId}`;

      // Clean up any previous tutorial session belonging to this user
      const prevActive = getActiveGameForUser(player.userId);
      if (prevActive && prevActive.tableId.startsWith("tutorial_")) {
        abortGameRoom(prevActive.gameRoomId);
        clearActiveGameForUser(player.userId, prevActive.gameRoomId);
      }

      const botCount = PLAYABLE_GAME_LIMITS[slug]?.tutorialBots ?? 1;

      let tutorialAvatarConfig: unknown = undefined;
      if (player.avatarJson) {
        try {
          tutorialAvatarConfig = JSON.parse(player.avatarJson);
        } catch {
          tutorialAvatarConfig = undefined;
        }
      }

      const tutorialPlayers = [
        {
          userId: player.userId,
          displayName: player.displayName,
          seatIndex: 0,
          isBot: false,
          avatarConfig: tutorialAvatarConfig,
        },
        ...Array.from({ length: botCount }, (_, idx) => ({
          userId: `bot_tut_${slug}_${idx + 1}`,
          displayName: BOT_NAMES[idx % BOT_NAMES.length]!,
          seatIndex: idx + 1,
          isBot: true,
        })),
      ];

      const relaxedTurnSec = 120;
      const gameRoom =
        slug === "hearthvale"
          ? await matchMaker.createRoom("hearthvale", {
              cafeRoomId: this.roomId,
              tableId: tutorialTableId,
              gameSlug: "hearthvale",
              config: { deckSize: 36, turnSeconds: relaxedTurnSec, isTutorial: true },
              players: tutorialPlayers,
            })
          : slug === "velvet-masque"
            ? await matchMaker.createRoom("velvet-masque", {
                cafeRoomId: this.roomId,
                tableId: tutorialTableId,
                gameSlug: "velvet-masque",
                config: { targetCoins: 10, turnSeconds: relaxedTurnSec, isTutorial: true },
                players: tutorialPlayers,
              })
            : slug === "sunstone-guild"
              ? await matchMaker.createRoom("sunstone-guild", {
                  cafeRoomId: this.roomId,
                  tableId: tutorialTableId,
                  gameSlug: "sunstone-guild",
                  config: { targetPrestige: 12, turnSeconds: relaxedTurnSec, isTutorial: true },
                  players: tutorialPlayers,
                })
              : slug === "harborreach"
                ? await matchMaker.createRoom("harborreach", {
                    cafeRoomId: this.roomId,
                    tableId: tutorialTableId,
                    gameSlug: "harborreach",
                    config: { targetVP: 8, turnSeconds: relaxedTurnSec, isTutorial: true },
                    players: tutorialPlayers,
                  })
                : slug === "dawnspire"
                  ? await matchMaker.createRoom("dawnspire", {
                      cafeRoomId: this.roomId,
                      tableId: tutorialTableId,
                      gameSlug: "dawnspire",
                      config: { wonderSide: "sunlit", turnSeconds: relaxedTurnSec, isTutorial: true },
                      players: tutorialPlayers,
                    })
                  : slug === "lantern-watch"
                    ? await matchMaker.createRoom("lantern-watch", {
                        cafeRoomId: this.roomId,
                        tableId: tutorialTableId,
                        gameSlug: "lantern-watch",
                        config: { mode: "oracle", turnSeconds: relaxedTurnSec, isTutorial: true },
                        players: tutorialPlayers,
                      })
                    : slug === "grand-promenade"
                      ? await matchMaker.createRoom("grand-promenade", {
                          cafeRoomId: this.roomId,
                          tableId: tutorialTableId,
                          gameSlug: "grand-promenade",
                          config: {
                            mode: "quick",
                            targetNetWorth: 2500,
                            turnSeconds: relaxedTurnSec,
                            isTutorial: true,
                          },
                          players: tutorialPlayers,
                        })
                      : slug === "gilded-deeds"
                        ? await matchMaker.createRoom("gilded-deeds", {
                            cafeRoomId: this.roomId,
                            tableId: tutorialTableId,
                            gameSlug: "gilded-deeds",
                            config: {
                              setsToWin: 3,
                              turnSeconds: relaxedTurnSec,
                              reactionSeconds: 40,
                              isTutorial: true,
                            },
                            players: tutorialPlayers,
                          })
                        : slug === "chroma-flip"
                          ? await matchMaker.createRoom("chroma-flip", {
                              cafeRoomId: this.roomId,
                              tableId: tutorialTableId,
                              gameSlug: "chroma-flip",
                              config: {
                                mode: "quick",
                                stacking: true,
                                sevenZero: false,
                                turnSeconds: relaxedTurnSec,
                                isTutorial: true,
                              },
                              players: tutorialPlayers,
                            })
                          : slug === "sketch-relay"
                            ? await matchMaker.createRoom("sketch-relay", {
                                cafeRoomId: this.roomId,
                                tableId: tutorialTableId,
                                gameSlug: "sketch-relay",
                                config: {
                                  mode: "telephone",
                                  speed: "relaxed",
                                  dynamicTimer: true,
                                  tutorialMode: true,
                                  isTutorial: true,
                                },
                                players: tutorialPlayers,
                              })
                            : slug === "bistro-pass"
                              ? await matchMaker.createRoom("bistro-pass", {
                                  cafeRoomId: this.roomId,
                                  tableId: tutorialTableId,
                                  gameSlug: "bistro-pass",
                                  config: {
                                    mode: "cozy",
                                    compassEnabled: true,
                                    isTutorial: true,
                                  },
                                  players: tutorialPlayers,
                                })
                              : slug === "skillet-rush"
                                ? await matchMaker.createRoom("skillet-rush", {
                                    cafeRoomId: this.roomId,
                                    tableId: tutorialTableId,
                                    gameSlug: "skillet-rush",
                                    config: {
                                      mode: "coop",
                                      shiftSeconds: 180,
                                      isTutorial: true,
                                    },
                                    players: tutorialPlayers,
                                  })
                                : slug === "crowd-hunt"
                                  ? await matchMaker.createRoom("crowd-hunt", {
                                      cafeRoomId: this.roomId,
                                      tableId: tutorialTableId,
                                      gameSlug: "crowd-hunt",
                                      config: {
                                        totalRounds: 3,
                                        huntSeconds: 90,
                                        isTutorial: true,
                                      },
                                      players: tutorialPlayers,
                                    })
                                  : slug === "night-trial"
                                    ? await matchMaker.createRoom("night-trial", {
                                        cafeRoomId: this.roomId,
                                        tableId: tutorialTableId,
                                        gameSlug: "night-trial",
                                        config: {
                                          mode: "classic",
                                          discussionSeconds: 30,
                                          nightSeconds: 28,
                                          isTutorial: true,
                                        },
                                        players: tutorialPlayers,
                                      })
                                    : await matchMaker.createRoom("game", {
                                  cafeRoomId: this.roomId,
                                  tableId: tutorialTableId,
                                  gameSlug: "treasure-trails",
                                  config: {
                                    totalRounds: 1,
                                    turnSeconds: relaxedTurnSec,
                                    mysteryRoles: false,
                                    isTutorial: true,
                                  },
                                  players: tutorialPlayers,
                                });

      client.send("cafe.tutorialStarted", {
        gameRoomId: gameRoom.roomId,
        gameSlug: slug,
      });
    });

    // 10c. Cleanly abort solo tutorial room when user exits guided practice
    this.onMessage("cafe.endTutorial", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const active = getActiveGameForUser(player.userId);
      if (active && active.tableId.startsWith("tutorial_")) {
        abortGameRoom(active.gameRoomId);
        clearActiveGameForUser(player.userId, active.gameRoomId);
      }
    });

    // 11. Chat (Café-wide or Table-scoped) with Rate Limiting + Overhead Speech Bubbles
    this.onMessage("chat.send", (client, raw) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = ChatSendPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      if (!this.wsLimiter.allow(client.sessionId, "chat")) {
        client.send("cafe.error", { message: "Slow down a bit — chat rate limit reached." });
        return;
      }
      const now = Date.now();

      const modResult = censorChatMessage(parsed.data.message);
      if (modResult.blocked) {
        const reason =
          modResult.reason || "Message blocked by family-friendly chat filter.";
        client.send("chat.blocked", { reason, message: reason });
        return;
      }

      const cleanText = modResult.censored.trim().slice(0, 240);
      if (!cleanText) return;

      const isTableChat = parsed.data.scope === "table" && Boolean(player.seatedTableId);

      // Keep private table chat off public PlayerSchema state so non-tablemates never see it
      if (!isTableChat) {
        player.speechText = cleanText.slice(0, 140);
        player.speechSeq += 1;
      }

      const msg: ChatMessageDTO = {
        id: `msg_${crypto.randomUUID().slice(0, 10)}`,
        scope: isTableChat ? "table" : "cafe",
        tableId: isTableChat ? player.seatedTableId || undefined : undefined,
        senderSessionId: client.sessionId,
        senderUserId: player.userId,
        senderName: player.displayName,
        message: cleanText,
        isQuickChat: parsed.data.isQuickChat,
        timestamp: now,
      };

      if (isTableChat && player.seatedTableId) {
        const table = this.state.tables.get(player.seatedTableId);
        if (table) {
          for (const seat of table.seats) {
            if (seat.status === "OCCUPIED") {
              const target = this.clients.find((c) => c.sessionId === seat.occupantSessionId);
              target?.send("chat.received", msg);
            }
          }
          return;
        }
      }

      this.broadcast("chat.received", msg);
    });

    // 12. Built-In WebRTC Table, Team & Proximity Café Voice Signaling ($0/mo P2P mesh)
    this.onMessage("voice.join", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "voice")) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const parsed = VoiceJoinPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const { channelId, muted = false } = parsed.data;
      // A team label alone does not establish membership. Resolve it from the current shift.
      const teamChannel = getTeamVoiceChannel(player.userId, this.roomId);
      const validChannel = channelId === `cafe:${this.roomId}`
        || (player.seatedTableId && channelId === `table:${this.roomId}:${player.seatedTableId}`)
        || (teamChannel && channelId === teamChannel)
        || (channelId.startsWith("game:") && channelId.split(":").length === 2 &&
          (player.inGameSessionId === channelId.slice(5) ||
            getActiveGameForUser(player.userId)?.gameRoomId === channelId.slice(5) ||
            Array.from(this.state.tables.values()).some(table => table.activeGameRoomId === channelId.slice(5))));
      if (!validChannel) {
        this.removeVoicePeer(client.sessionId);
        client.send("voice.unavailable", { channelId });
        return;
      }
      const existing = this.voicePeers.get(client.sessionId);
      if (existing && existing.channelId === channelId) {
        existing.muted = muted;
        client.send("voice.channelPeers", {
          channelId,
          peers: this.getVoicePeersInChannel(channelId),
        });
        this.broadcastVoiceRoster(channelId);
        return;
      }

      if (existing) {
        this.removeVoicePeer(client.sessionId);
      }

      const entry: VoicePeerEntry = {
        sessionId: client.sessionId,
        userId: player.userId,
        displayName: player.displayName,
        channelId,
        muted,
        speaking: false,
      };
      this.voicePeers.set(client.sessionId, entry);

      const channelPeers = this.getVoicePeersInChannel(channelId);
      // Inform the joiner about everyone currently in this voice channel
      client.send("voice.channelPeers", {
        channelId,
        peers: channelPeers,
      });

      // Inform existing peers in the same channel that a new voice peer arrived
      for (const peer of channelPeers) {
        if (peer.sessionId === client.sessionId) continue;
        const peerClient = this.clients.find((c) => c.sessionId === peer.sessionId);
        peerClient?.send("voice.peerJoined", {
          channelId,
          peer: entry,
        });
      }
      this.broadcastVoiceRoster(channelId);
      this.broadcastVoiceSummary();
    });

    this.onMessage("voice.leave", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "voice")) return;
      this.removeVoicePeer(client.sessionId);
    });

    this.onMessage("voice.signal", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "voice")) return;
      const sender = this.voicePeers.get(client.sessionId);
      if (!sender) return;
      const parsed = VoiceSignalPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      // Enforce channel isolation: peers can only signal within the same voice channel
      const recipient = this.voicePeers.get(parsed.data.targetSessionId);
      if (!recipient || recipient.channelId !== sender.channelId) return;

      // Cap signaling payload size for abuse safety
      try {
        if (JSON.stringify(parsed.data.data).length > 24_000) return;
      } catch {
        return;
      }

      const targetClient = this.clients.find((c) => c.sessionId === recipient.sessionId);
      targetClient?.send("voice.signal", {
        fromSessionId: sender.sessionId,
        fromUserId: sender.userId,
        fromDisplayName: sender.displayName,
        channelId: sender.channelId,
        data: parsed.data.data,
      });
    });

    this.onMessage("voice.status", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "voice")) return;
      const entry = this.voicePeers.get(client.sessionId);
      if (!entry) return;
      const parsed = VoiceStatusPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const changed =
        entry.muted !== parsed.data.muted || entry.speaking !== parsed.data.speaking;
      if (!changed) return;

      entry.muted = parsed.data.muted;
      entry.speaking = parsed.data.muted ? false : parsed.data.speaking;
      this.broadcastVoiceRoster(entry.channelId);
    });
  }

  private getVoicePeersInChannel(channelId: string): VoicePeerEntry[] {
    const list: VoicePeerEntry[] = [];
    for (const p of this.voicePeers.values()) {
      if (p.channelId === channelId) list.push(p);
    }
    return list;
  }

  private getVoiceCountsByChannel(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const p of this.voicePeers.values()) {
      counts[p.channelId] = (counts[p.channelId] ?? 0) + 1;
    }
    return counts;
  }

  private broadcastVoiceSummary() {
    this.broadcast("voice.summary", {
      countsByChannel: this.getVoiceCountsByChannel(),
    });
  }

  private broadcastVoiceRoster(channelId: string) {
    const peers = this.getVoicePeersInChannel(channelId);
    for (const peer of peers) {
      const target = this.clients.find((c) => c.sessionId === peer.sessionId);
      target?.send("voice.roster", { channelId, peers });
    }
  }

  private removeVoicePeer(sessionId: string) {
    const entry = this.voicePeers.get(sessionId);
    if (!entry) return;
    this.voicePeers.delete(sessionId);
    const remaining = this.getVoicePeersInChannel(entry.channelId);
    for (const peer of remaining) {
      const target = this.clients.find((c) => c.sessionId === peer.sessionId);
      target?.send("voice.peerLeft", {
        channelId: entry.channelId,
        sessionId: entry.sessionId,
        userId: entry.userId,
      });
    }
    this.broadcastVoiceRoster(entry.channelId);
    this.broadcastVoiceSummary();
  }

  private clearSeat(seat: SeatSchema) {
    seat.status = "AVAILABLE";
    seat.occupantSessionId = "";
    seat.occupantUserId = "";
    seat.occupantName = "";
    seat.isBot = false;
    seat.isReady = false;
  }

  private releasePlayerSeat(player: PlayerSchema, explicitStandUp = false) {
    if (!player.seatedTableId) return;
    const table = this.state.tables.get(player.seatedTableId);
    const tableDef = COZY_CAFE_MAP.tables.find((t) => t.id === player.seatedTableId);

    if (table) {
      const seat = table.seats.at(player.seatIndex);
      if (seat && seat.occupantSessionId === player.sessionId) {
        this.clearSeat(seat);
      }

      const remainingHumans = table.seats.filter((s) => s.status === "OCCUPIED");
      if (remainingHumans.length === 0) {
        const runningGameId = table.activeGameRoomId;
        if (table.status === "IN_PROGRESS" && runningGameId && !explicitStandUp) {
          // Do not abort an active GameRoom on an unconsented CafeRoom socket timeout
          // (e.g. minimized mobile browser). GameRoom handles its own 60s empty-human grace timer.
          table.hostUserId = "";
        } else {
          // Explicit stand-up or pre-game lobby: reset table immediately and stop any bot-only match!
          for (const s of table.seats) this.clearSeat(s);
          table.hostUserId = "";
          table.status = "AVAILABLE";
          table.activeGameRoomId = "";
          if (runningGameId) {
            abortGameRoom(runningGameId);
          }
        }
      } else if (table.hostUserId === player.userId) {
        table.hostUserId = remainingHumans[0]!.occupantUserId;
      }

      this.recomputeTableStatus(table);
    }

    // Nudge player slightly outward from chair back onto walkable aisle
    if (tableDef && player.seatIndex >= 0) {
      const seatDef = tableDef.seats[player.seatIndex];
      if (seatDef) {
        const dx = seatDef.facing === "east" ? -20 : seatDef.facing === "west" ? 20 : 0;
        const dy = seatDef.facing === "south" ? -20 : seatDef.facing === "north" ? 20 : 0;
        if (isWalkableWorldPos(seatDef.x + dx, seatDef.y + dy, 10)) {
          player.x = seatDef.x + dx;
          player.y = seatDef.y + dy;
        }
      }
    }

    player.seatedTableId = "";
    player.seatIndex = -1;
    player.isReady = false;
    if (explicitStandUp && player.inGameSessionId) {
      clearActiveGameForUser(player.userId, player.inGameSessionId);
    }
    player.inGameSessionId = "";
  }

  private recomputeTableStatus(table: TableSchema) {
    if (table.status === "IN_PROGRESS") return;
    const occupied = table.seats.filter((s) => s.status !== "AVAILABLE").length;
    if (occupied === 0) {
      table.status = "AVAILABLE";
    } else if (occupied >= table.capacity) {
      table.status = "FULL";
    } else {
      table.status = "WAITING";
    }
  }

  private handleGameFinished(tableId: string) {
    const table = this.state.tables.get(tableId);
    if (!table) return;

    const finishedGameRoomId = table.activeGameRoomId;
    table.activeGameRoomId = "";

    const remainingHumans = table.seats.filter((s) => s.status === "OCCUPIED");
    if (remainingHumans.length === 0) {
      for (const s of table.seats) this.clearSeat(s);
      table.hostUserId = "";
      table.status = "AVAILABLE";
      return;
    }

    table.status = "WAITING";
    for (const seat of table.seats) {
      if (!seat.isBot) {
        if (seat.occupantUserId) {
          clearActiveGameForUser(seat.occupantUserId, finishedGameRoomId || undefined);
        }
        seat.isReady = false;
        const p = this.state.players.get(seat.occupantSessionId);
        if (p) {
          p.isReady = false;
          p.inGameSessionId = "";
        }
      }
    }

    this.recomputeTableStatus(table);
  }

  private handleGameRestarted(tableId: string, gameRoomId: string) {
    const table = this.state.tables.get(tableId);
    if (!table) return;
    table.status = "IN_PROGRESS";
    table.activeGameRoomId = gameRoomId;
    for (const seat of table.seats) {
      if (seat.status === "OCCUPIED") {
        const p = this.state.players.get(seat.occupantSessionId);
        if (p) {
          p.inGameSessionId = gameRoomId;
        }
      }
    }
    for (const tvSid of this.tvDisplayClients) {
      const tvClient = this.clients.find((c) => c.sessionId === tvSid);
      tvClient?.send("tv.gameStarted", {
        tableId: table.tableId,
        gameRoomId,
        gameSlug: table.selectedGameSlug,
      });
    }
  }
}
