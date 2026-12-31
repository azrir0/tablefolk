import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import {
  BoardMarkerAddPayloadSchema,
  BoardMarkerClearPayloadSchema,
  censorChatMessage,
  getPlayerColorMeta,
  type BoardMarkerStroke,
} from "@tablefolk/shared";
import {
  HEARTHVALE_QUICK_REACTIONS,
  HearthvaleActionSchema,
  HearthvaleModule,
  clearHearthvaleAfk,
  pickHearthvaleBotAction,
  type HearthvaleAction,
  type HearthvaleConfig,
  type HearthvaleState,
} from "@tablefolk/game-hearthvale";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface HearthvaleRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<HearthvaleConfig>;
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface HearthvaleJoinOptions {
  token?: string;
}

interface HearthvaleAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

const MARKER_FADE_MS = 9500;
const MAX_ROOM_MARKERS = 35;

export class HearthvaleRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "hearthvale";
  private sessionId = "";
  private initialPlayers: HearthvaleRoomCreateOptions["players"] = [];
  private initialConfig: Partial<HearthvaleConfig> = {};
  private isTutorial = false;
  private gameState!: HearthvaleState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private markers: BoardMarkerStroke[] = [];
  private markerTimestamps = new Map<string, number[]>();
  private rematchVotes = new Set<string>();
  private turnEndsAt = 0;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: HearthvaleRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "hearthvale";
    this.initialPlayers = options.players;
    this.initialConfig = options.config;
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );
    this.sessionId = `hv_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = HearthvaleModule.createInitialState(
      options.players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      options.config,
      rngSeed
    );

    registerGameRoom(
      this.roomId,
      () => {
        this.abortAbandonedGame();
      },
      humanUserIds,
      {
        cafeRoomId: this.cafeRoomId,
        tableId: this.tableId,
        gameSlug: this.gameSlug,
      }
    );

    void this.persistInitialSession();
    this.resetTurnClock();
    this.scheduleEmptyHumansAbort(25_000);

    // 1-second authoritative turn clock (paused when 0 humans connected)
    this.setSimulationInterval(() => {
      if (this.aborted || this.gameState.phase !== "IN_PROGRESS") return;
      if (this.userIdToClient.size === 0) return;
      if (Date.now() >= this.turnEndsAt) {
        const res = HearthvaleModule.onTurnTimeout(this.gameState);
        this.gameState = res.state;
        void this.persistSnapshot();
        if (this.gameState.phase === "IN_PROGRESS") {
          this.resetTurnClock();
        }
        this.broadcastStateAndEvents(res.events);
        this.handlePostStateChange();
      }
    }, 1000);

    this.registerMessageHandlers();
  }

  async onAuth(_client: Client, options: HearthvaleJoinOptions): Promise<HearthvaleAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Tile Town.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: HearthvaleJoinOptions, auth?: HearthvaleAuthedClient) {
    if (!auth) return;

    let reclaimedFromBot = false;
    let returnedFromGrace = false;
    const wasEmpty = this.userIdToClient.size === 0;

    if (!auth.isSpectator) {
      this.userIdToClient.set(auth.userId, client);
      this.gameState = clearHearthvaleAfk(this.gameState, auth.userId);

      if (this.emptyHumansTimer) {
        clearTimeout(this.emptyHumansTimer);
        this.emptyHumansTimer = null;
      }
      const pendingTakeover = this.botTakeoverTimers.get(auth.userId);
      if (pendingTakeover) {
        clearTimeout(pendingTakeover);
        this.botTakeoverTimers.delete(auth.userId);
        returnedFromGrace = true;
      }
      if (this.botControlledHumans.delete(auth.userId)) {
        reclaimedFromBot = true;
      }

      const active = this.gameState.players[this.gameState.activePlayerIndex];
      if (
        wasEmpty &&
        this.gameState.phase === "IN_PROGRESS" &&
        Date.now() >= this.turnEndsAt - 5000
      ) {
        this.resetTurnClock();
      }

      if (
        reclaimedFromBot &&
        active?.userId === auth.userId &&
        this.gameState.phase === "IN_PROGRESS"
      ) {
        if (this.botTimer) {
          clearTimeout(this.botTimer);
          this.botTimer = null;
        }
        this.resetTurnClock();
      }
    }

    if (auth.isSpectator) {
      this.spectators.set(client.sessionId, {
        userId: auth.userId,
        displayName: auth.displayName,
      });
    }

    this.sendFullSyncToClient(client, auth);

    if (auth.isSpectator) {
      this.broadcastSystemChat(`👁️ ${auth.displayName} started watching the match!`);
      this.broadcastStateAndEvents([]);
    } else {
      if (reclaimedFromBot) {
        this.broadcastSystemChat(`👋 ${auth.displayName} rejoined and resumed control!`);
        this.broadcastStateAndEvents([]);
      } else if (returnedFromGrace) {
        this.broadcastSystemChat(`👋 ${auth.displayName} is back!`);
      }
      this.scheduleBotIfNeeded();
    }
  }

  onLeave(client: Client, _consented: boolean) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as HearthvaleAuthedClient | undefined;
    if (!auth) return;

    if (auth.isSpectator) {
      if (this.spectators.delete(client.sessionId)) {
        this.broadcastStateAndEvents([]);
      }
      return;
    }

    if (this.userIdToClient.get(auth.userId)?.sessionId !== client.sessionId) {
      return;
    }

    this.userIdToClient.delete(auth.userId);

    if (this.userIdToClient.size === 0) {
      if (this.botTimer) {
        clearTimeout(this.botTimer);
        this.botTimer = null;
      }
      for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
      this.botTakeoverTimers.clear();

      if (this.gameState.phase === "COMPLETED") {
        void this.disconnect();
      } else {
        this.scheduleEmptyHumansAbort(60_000);
      }
      return;
    }

    if (this.gameState.phase === "COMPLETED") {
      this.rematchVotes.delete(auth.userId);
      const remaining = Array.from(this.userIdToClient.keys());
      if (remaining.length > 0 && remaining.every((uid) => this.rematchVotes.has(uid))) {
        this.startRematch();
      } else {
        this.broadcastStateAndEvents([]);
      }
      return;
    }

    if (!this.botControlledHumans.has(auth.userId)) {
      this.broadcastSystemChat(
        `⏳ ${auth.displayName} stepped away — a Café Bot will sub in after 15s if they don't return.`
      );
      const prevTimer = this.botTakeoverTimers.get(auth.userId);
      if (prevTimer) clearTimeout(prevTimer);

      const timer = setTimeout(() => {
        this.botTakeoverTimers.delete(auth.userId);
        if (this.aborted || this.gameState.phase === "COMPLETED") return;
        if (this.userIdToClient.has(auth.userId)) return;
        if (this.userIdToClient.size === 0) return;

        this.botControlledHumans.add(auth.userId);
        this.broadcastSystemChat(
          `🤖 Café Bot took over for ${auth.displayName} (they can rejoin anytime!).`
        );
        this.broadcastStateAndEvents([]);
        this.scheduleBotIfNeeded();
      }, 15_000);

      this.botTakeoverTimers.set(auth.userId, timer);
    }
  }

  onDispose() {
    this.wsLimiter.dispose();
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
    this.botTakeoverTimers.clear();
    unregisterGameRoom(this.roomId);
    notifyCafeTableFinished(this.cafeRoomId, this.tableId);
  }

  private getUniqueSpectatorCount(): number {
    const unique = new Set<string>();
    for (const s of this.spectators.values()) unique.add(s.userId);
    return unique.size;
  }

  private pruneExpiredMarkers(): BoardMarkerStroke[] {
    const cutoff = Date.now() - MARKER_FADE_MS;
    this.markers = this.markers.filter(
      (m) => m.mode === "sticky" || m.createdAt >= cutoff
    );
    return this.markers;
  }

  private clearAllMarkers() {
    if (this.markers.length === 0) return;
    this.markers = [];
    this.broadcast("game.markersCleared", { scope: "all" });
  }

  private sendFullSyncToClient(client: Client, auth: HearthvaleAuthedClient) {
    client.send("game.publicState", {
      sessionId: this.sessionId,
      state: HearthvaleModule.getPublicState(this.gameState),
      turnEndsAt: this.turnEndsAt,
      botControlledUserIds: Array.from(this.botControlledHumans),
      rematchVotes: Array.from(this.rematchVotes),
      connectedHumanCount: this.userIdToClient.size,
      spectatorCount: this.getUniqueSpectatorCount(),
      isSpectator: auth.isSpectator,
    });

    client.send("game.markersSync", this.pruneExpiredMarkers());

    if (!auth.isSpectator) {
      client.send(
        "game.privateState",
        HearthvaleModule.getPrivateState(this.gameState, auth.userId)
      );
    }
  }

  private broadcastSystemChat(message: string) {
    this.broadcast("game.chatReceived", {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderUserId: "system",
      senderName: "TableFolk",
      message,
      isQuickBluff: true,
      timestamp: Date.now(),
    });
  }

  private scheduleEmptyHumansAbort(delayMs: number) {
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    this.emptyHumansTimer = setTimeout(() => {
      if (this.userIdToClient.size === 0 && !this.aborted) {
        this.abortAbandonedGame();
      }
    }, delayMs);
  }

  private abortAbandonedGame() {
    if (this.aborted) return;
    this.aborted = true;

    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.emptyHumansTimer) {
      clearTimeout(this.emptyHumansTimer);
      this.emptyHumansTimer = null;
    }
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }
    for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
    this.botTakeoverTimers.clear();

    if (!this.persistedFinish && this.gameState?.phase !== "COMPLETED") {
      this.persistedFinish = true;
      void (async () => {
        try {
          const db = await getDb();
          await db
            .update(gameSessions)
            .set({ status: "ABANDONED", endedAt: new Date() })
            .where(eq(gameSessions.id, this.sessionId));
        } catch (err) {
          console.error("[HearthvaleRoom] Failed to mark abandoned session:", err);
        }
      })();
    }

    unregisterGameRoom(this.roomId);
    notifyCafeTableFinished(this.cafeRoomId, this.tableId);
    void this.disconnect();
  }

  private registerMessageHandlers() {
    this.onMessage("game.sync", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth) return;
      this.sendFullSyncToClient(client, auth);
    });

    this.onMessage("game.action", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "action")) {
        client.send("game.actionRejected", {
          code: "RATE_LIMITED",
          message: "Slow down a moment before sending more actions.",
        });
        return;
      }
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth || auth.isSpectator) {
        client.send("game.actionRejected", {
          code: "SPECTATOR",
          message: "Spectators cannot perform game actions.",
        });
        return;
      }

      const parsed = HearthvaleActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.actionRejected", {
          code: "INVALID_SCHEMA",
          message: "Malformed Tile Town action payload.",
        });
        return;
      }

      const check = HearthvaleModule.validateAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      if (!check.valid) {
        client.send("game.actionRejected", {
          code: check.code,
          message: check.message,
        });
        return;
      }

      this.executeValidatedAction(auth.userId, parsed.data);
    });

    this.onMessage("game.imBack", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;
      this.gameState = clearHearthvaleAfk(this.gameState, auth.userId);
      const active = this.gameState.players[this.gameState.activePlayerIndex];
      if (active?.userId === auth.userId && this.gameState.phase === "IN_PROGRESS") {
        this.resetTurnClock();
      }
      this.broadcastStateAndEvents([]);
    });

    this.onMessage("game.quickBluff", (client, raw: { text?: string }) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) return;
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth) return;
      const text = raw?.text || "";
      if (!(HEARTHVALE_QUICK_REACTIONS as readonly string[]).includes(text)) return;
      this.broadcast("game.chatReceived", {
        id: `hvmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderUserId: auth.userId,
        senderName: auth.displayName,
        message: text,
        isQuickBluff: true,
        isSpectator: auth.isSpectator,
        timestamp: Date.now(),
      });
    });

    this.onMessage("game.chat", (client, raw: { message?: string }) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) {
        client.send("game.error", {
          code: "RATE_LIMITED",
          message: "Slow down a bit — chat rate limit reached.",
        });
        return;
      }
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth) return;
      const text = (raw?.message || "").trim().slice(0, 220);
      if (!text) return;
      const mod = censorChatMessage(text);
      if (mod.blocked) {
        const notice = mod.reason ?? "Message blocked due to prohibited language.";
        client.send("game.error", { code: "CHAT_BLOCKED", message: notice });
        client.send("game.chatReceived", {
          id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderUserId: "system",
          senderName: "Moderation",
          message: notice,
          isQuickBluff: false,
          timestamp: Date.now(),
        });
        return;
      }
      this.broadcast("game.chatReceived", {
        id: `hvmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderUserId: auth.userId,
        senderName: auth.displayName,
        message: mod.wasCensored ? mod.censored : text,
        isQuickBluff: false,
        isSpectator: auth.isSpectator,
        timestamp: Date.now(),
      });
    });

    this.onMessage("game.markerAdd", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "marker")) return;
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;
      const parsed = BoardMarkerAddPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const now = Date.now();
      const recent = (this.markerTimestamps.get(auth.userId) ?? []).filter(
        (ts) => now - ts < 5000
      );
      if (recent.length >= 10) return;
      recent.push(now);
      this.markerTimestamps.set(auth.userId, recent);

      this.pruneExpiredMarkers();
      const playerIdx = this.gameState.players.findIndex((p) => p.userId === auth.userId);
      const player = playerIdx >= 0 ? this.gameState.players[playerIdx] : undefined;
      const authoritativeColor = getPlayerColorMeta(
        player?.color ?? (playerIdx >= 0 ? playerIdx : 0)
      ).hex;

      const stroke: BoardMarkerStroke = {
        id: `mk_${now}_${Math.random().toString(36).slice(2, 7)}`,
        userId: auth.userId,
        displayName: auth.displayName,
        color: authoritativeColor,
        mode: parsed.data.mode,
        points: parsed.data.points,
        createdAt: now,
      };
      this.markers.push(stroke);
      if (this.markers.length > MAX_ROOM_MARKERS) {
        this.markers = this.markers.slice(-MAX_ROOM_MARKERS);
      }
      this.broadcast("game.markerAdded", stroke);
    });

    this.onMessage("game.markerClear", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "marker")) return;
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;
      const parsed = BoardMarkerClearPayloadSchema.safeParse(raw ?? {});
      if (!parsed.success) return;

      if (parsed.data.scope === "all") {
        this.markers = [];
        this.broadcast("game.markersCleared", { scope: "all" });
      } else {
        this.markers = this.markers.filter((m) => m.userId !== auth.userId);
        this.broadcast("game.markersCleared", {
          scope: "mine",
          userId: auth.userId,
        });
      }
    });

    this.onMessage("game.playAgain", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const auth = client.auth as HearthvaleAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;
      if (this.gameState.phase !== "COMPLETED") return;

      this.rematchVotes.add(auth.userId);
      const connectedHumans = Array.from(this.userIdToClient.keys());
      if (
        connectedHumans.length > 0 &&
        connectedHumans.every((uid) => this.rematchVotes.has(uid))
      ) {
        this.startRematch();
      } else {
        this.broadcastSystemChat(
          `🔄 ${auth.displayName} wants a rematch! (${this.rematchVotes.size}/${connectedHumans.length})`
        );
        this.broadcastStateAndEvents([]);
      }
    });
  }

  private startRematch() {
    this.clearAllMarkers();
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    this.rematchVotes.clear();
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `hv_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    this.botControlledHumans.clear();
    const humanUserIds: string[] = [];
    for (const p of this.initialPlayers) {
      if (!p.isBot) {
        humanUserIds.push(p.userId);
        if (!this.userIdToClient.has(p.userId)) {
          this.botControlledHumans.add(p.userId);
        }
      }
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = HearthvaleModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      this.initialConfig,
      rngSeed
    );

    registerGameRoom(
      this.roomId,
      () => {
        this.abortAbandonedGame();
      },
      humanUserIds,
      {
        cafeRoomId: this.cafeRoomId,
        tableId: this.tableId,
        gameSlug: this.gameSlug,
      }
    );
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    void this.persistInitialSession();

    this.resetTurnClock();
    this.broadcastSystemChat("🔄 Fresh Tile Town valley dealt! Let's build!");
    this.broadcastStateAndEvents([]);
    this.handlePostStateChange();
  }

  private executeValidatedAction(userId: string, action: HearthvaleAction) {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    const res = HearthvaleModule.applyAction(this.gameState, userId, action);
    this.gameState = res.state;
    void this.persistSnapshot();

    if (this.gameState.phase === "IN_PROGRESS") {
      this.resetTurnClock();
    }

    this.broadcastStateAndEvents(res.events);
    this.handlePostStateChange();
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "COMPLETED") {
      if (this.emptyHumansTimer) {
        clearTimeout(this.emptyHumansTimer);
        this.emptyHumansTimer = null;
      }
      for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
      this.botTakeoverTimers.clear();
      this.rematchVotes.clear();
      unregisterGameRoom(this.roomId);
      void this.persistCompletedResults();
      notifyCafeTableFinished(this.cafeRoomId, this.tableId);
      if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = setTimeout(() => {
        if (this.clients.length === 0) void this.disconnect();
      }, 120_000);
      return;
    }

    this.scheduleBotIfNeeded();
  }

  private resetTurnClock() {
    const active = this.gameState.players[this.gameState.activePlayerIndex];
    const baseSec = active?.autoPass ? 5 : this.gameState.config.turnSeconds;
    const seconds = this.gameState.turnStep === "PLACE_FOLK" ? Math.min(baseSec, 20) : baseSec;
    this.turnEndsAt = Date.now() + seconds * 1000;
  }

  private broadcastStateAndEvents(events: unknown[]) {
    const publicState = HearthvaleModule.getPublicState(this.gameState);
    this.broadcast("game.publicState", {
      sessionId: this.sessionId,
      state: publicState,
      turnEndsAt: this.turnEndsAt,
      botControlledUserIds: Array.from(this.botControlledHumans),
      rematchVotes: Array.from(this.rematchVotes),
      connectedHumanCount: this.userIdToClient.size,
      spectatorCount: this.getUniqueSpectatorCount(),
      events,
    });

    for (const [userId, client] of this.userIdToClient.entries()) {
      client.send(
        "game.privateState",
        HearthvaleModule.getPrivateState(this.gameState, userId)
      );
    }
  }

  private scheduleBotIfNeeded() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.aborted || this.gameState.phase !== "IN_PROGRESS") return;
    if (this.userIdToClient.size === 0) return;

    const active = this.gameState.players[this.gameState.activePlayerIndex];
    const isBotTurn =
      Boolean(active) &&
      (this.botUserIds.has(active!.userId) || this.botControlledHumans.has(active!.userId));
    if (!active || !isBotTurn) return;

    // Give a brief readable pause between tile placement (1650ms) and Folk claim (950ms)!
    const delayMs = this.gameState.turnStep === "PLACE_FOLK" ? 950 : 1650;

    this.botTimer = setTimeout(() => {
      if (this.aborted || this.userIdToClient.size === 0) return;
      if (this.gameState.phase !== "IN_PROGRESS") return;
      const current = this.gameState.players[this.gameState.activePlayerIndex];
      if (!current || current.userId !== active.userId) return;
      if (
        !this.botUserIds.has(active.userId) &&
        !this.botControlledHumans.has(active.userId)
      ) {
        return;
      }

      const chosen = pickHearthvaleBotAction(this.gameState, active.userId);
      if (chosen) {
        const check = HearthvaleModule.validateAction(
          this.gameState,
          active.userId,
          chosen
        );
        if (check.valid) {
          this.executeValidatedAction(active.userId, chosen);
          return;
        }
      }

      if (this.gameState.turnStep === "PLACE_FOLK") {
        this.executeValidatedAction(active.userId, { type: "SKIP_CLAIM" });
      }
    }, delayMs);
  }

  private async persistInitialSession() {
    try {
      const db = await getDb();
      await db
        .insert(gameSessions)
        .values({
          id: this.sessionId,
          gameSlug: this.gameSlug,
          cafeRoomId: this.cafeRoomId,
          tableId: this.tableId,
          status: "IN_PROGRESS",
          configJson: {
            ...(this.gameState.config as unknown as Record<string, unknown>),
            isTutorial: this.isTutorial,
          },
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error("[HearthvaleRoom] Failed to persist initial session:", err);
    }
  }

  private async persistSnapshot() {
    try {
      const db = await getDb();
      await db
        .update(gameSessions)
        .set({
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
        })
        .where(eq(gameSessions.id, this.sessionId));
    } catch (err) {
      console.error("[HearthvaleRoom] Failed to persist snapshot:", err);
    }
  }

  private async persistCompletedResults() {
    if (this.persistedFinish) return;
    this.persistedFinish = true;
    try {
      const db = await getDb();
      const results = HearthvaleModule.getResults(this.gameState);
      await db
        .update(gameSessions)
        .set({
          status: "FINISHED",
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
          endedAt: new Date(),
        })
        .where(eq(gameSessions.id, this.sessionId));

      if (results) {
        for (const p of results.players) {
          const seat =
            this.gameState.players.find((sp) => sp.userId === p.userId)?.seatIndex ?? 0;
          await db
            .insert(gamePlayers)
            .values({
              id: `gp_${this.sessionId}_${p.userId}`,
              sessionId: this.sessionId,
              userId: p.userId,
              displayName: p.displayName,
              seatIndex: seat,
              score: p.score,
              isWinner: p.isWinner,
              roleRevealed: p.roleLabel ?? null,
            })
            .onConflictDoNothing();
        }
        await distributeMatchBeans({
          sessionId: this.sessionId,
          gameSlug: this.gameSlug,
          cafeRoomId: this.cafeRoomId,
          isTutorial: this.isTutorial,
          matchStartedAt: this.matchStartedAt,
          players: results.players,
          botUserIds: this.botUserIds,
          userIdToClient: this.userIdToClient,
          matchFeatsByUser: Object.fromEntries(
            this.gameState.players.map((sp) => [
              sp.userId,
              {
                score: sp.score,
                completedFeatures: sp.completedFeatures,
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[HearthvaleRoom] Failed to persist completed results:", err);
    }
  }
}
