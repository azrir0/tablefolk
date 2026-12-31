import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage } from "@tablefolk/shared";
import {
  HARBOR_QUICK_LINES,
  HarborActionSchema,
  HarborreachModule,
  clearHarborAfk,
  evaluateHarborBotTrade,
  pickHarborBotAction,
  pickHarborBotDiscard,
  type HarborAction,
  type HarborConfig,
  type HarborEvent,
  type HarborState,
} from "@tablefolk/game-harborreach";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface HarborRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<HarborConfig>;
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface HarborJoinOptions {
  token?: string;
}

interface HarborAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

export class HarborreachRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "harborreach";
  private sessionId = "";
  private initialPlayers: HarborRoomCreateOptions["players"] = [];
  private initialConfig: Partial<HarborConfig> = {};
  private isTutorial = false;
  private gameState!: HarborState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private turnEndsAt = 0;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private botTradeTimer: ReturnType<typeof setTimeout> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: HarborRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "harborreach";
    this.initialPlayers = options.players;
    this.initialConfig = options.config;
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );
    this.sessionId = `hr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = HarborreachModule.createInitialState(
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

    this.setSimulationInterval(() => {
      if (this.aborted || this.gameState.phase !== "IN_PROGRESS") return;
      if (this.userIdToClient.size === 0) return;
      if (Date.now() >= this.turnEndsAt) {
        const res = HarborreachModule.onTurnTimeout(this.gameState);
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

  async onAuth(_client: Client, options: HarborJoinOptions): Promise<HarborAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Hex Island.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: HarborJoinOptions, auth?: HarborAuthedClient) {
    if (!auth) return;

    let reclaimedFromBot = false;
    let returnedFromGrace = false;
    const wasEmpty = this.userIdToClient.size === 0;

    if (!auth.isSpectator) {
      this.userIdToClient.set(auth.userId, client);
      this.gameState = clearHarborAfk(this.gameState, auth.userId);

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
      this.broadcastSystemChat(`👁️ ${auth.displayName} sailed in to watch the island!`);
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
    const auth = client.auth as HarborAuthedClient | undefined;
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
      this.clearAllBotTimers();
      for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
      this.botTakeoverTimers.clear();

      if (this.gameState.phase === "GAME_END") {
        void this.disconnect();
      } else {
        this.scheduleEmptyHumansAbort(60_000);
      }
      return;
    }

    if (this.gameState.phase === "GAME_END") {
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
        if (this.aborted || this.gameState.phase === "GAME_END") return;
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
    this.clearAllBotTimers();
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
    this.botTakeoverTimers.clear();
    unregisterGameRoom(this.roomId);
    notifyCafeTableFinished(this.cafeRoomId, this.tableId);
  }

  private clearAllBotTimers() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.botTradeTimer) {
      clearTimeout(this.botTradeTimer);
      this.botTradeTimer = null;
    }
  }

  private isBotControlled(userId: string): boolean {
    return this.botUserIds.has(userId) || this.botControlledHumans.has(userId);
  }

  private getUniqueSpectatorCount(): number {
    const unique = new Set<string>();
    for (const s of this.spectators.values()) unique.add(s.userId);
    return unique.size;
  }

  private sendFullSyncToClient(client: Client, auth: HarborAuthedClient) {
    client.send("game.publicState", {
      sessionId: this.sessionId,
      state: HarborreachModule.getPublicState(this.gameState),
      turnEndsAt: this.turnEndsAt,
      botControlledUserIds: Array.from(this.botControlledHumans),
      rematchVotes: Array.from(this.rematchVotes),
      connectedHumanCount: this.userIdToClient.size,
      spectatorCount: this.getUniqueSpectatorCount(),
      isSpectator: auth.isSpectator,
    });

    if (!auth.isSpectator) {
      client.send(
        "game.privateState",
        HarborreachModule.getPrivateState(this.gameState, auth.userId)
      );
    }
  }

  private broadcastSystemChat(message: string) {
    this.broadcast("game.chatReceived", {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderUserId: "system",
      senderName: "Hex Island",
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
    this.clearAllBotTimers();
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

    if (!this.persistedFinish && this.gameState?.phase !== "GAME_END") {
      this.persistedFinish = true;
      void (async () => {
        try {
          const db = await getDb();
          await db
            .update(gameSessions)
            .set({ status: "ABANDONED", endedAt: new Date() })
            .where(eq(gameSessions.id, this.sessionId));
        } catch (err) {
          console.error("[HarborreachRoom] Failed to mark abandoned session:", err);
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
      const auth = client.auth as HarborAuthedClient | undefined;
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
      const auth = client.auth as HarborAuthedClient | undefined;
      if (!auth || auth.isSpectator) {
        client.send("game.actionRejected", {
          code: "SPECTATOR",
          message: "Spectators cannot perform game actions.",
        });
        return;
      }

      const parsed = HarborActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.actionRejected", {
          code: "INVALID_SCHEMA",
          message: "Malformed Hex Island action payload.",
        });
        return;
      }

      const check = HarborreachModule.validateAction(this.gameState, auth.userId, parsed.data);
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
      const auth = client.auth as HarborAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;
      this.gameState = clearHarborAfk(this.gameState, auth.userId);
      const active = this.gameState.players[this.gameState.activePlayerIndex];
      if (active?.userId === auth.userId && this.gameState.phase === "IN_PROGRESS") {
        this.resetTurnClock();
      }
      this.broadcastStateAndEvents([]);
    });

    this.onMessage("game.quickBluff", (client, raw: { text?: string }) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) return;
      const auth = client.auth as HarborAuthedClient | undefined;
      if (!auth) return;
      const text = raw?.text || "";
      if (!(HARBOR_QUICK_LINES as readonly string[]).includes(text)) return;
      this.broadcast("game.chatReceived", {
        id: `hrmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
      const auth = client.auth as HarborAuthedClient | undefined;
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
        id: `hrmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderUserId: auth.userId,
        senderName: auth.displayName,
        message: mod.wasCensored ? mod.censored : text,
        isQuickBluff: false,
        isSpectator: auth.isSpectator,
        timestamp: Date.now(),
      });
    });

    this.onMessage("game.playAgain", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const auth = client.auth as HarborAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;
      if (this.gameState.phase !== "GAME_END") return;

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
    this.clearAllBotTimers();
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }

    this.rematchVotes.clear();
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `hr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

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
    this.gameState = HarborreachModule.createInitialState(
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
    this.broadcastSystemChat("🏝️ New Hex Island charted! Set sail!");
    this.broadcastStateAndEvents([]);
    this.handlePostStateChange();
  }

  private executeValidatedAction(userId: string, action: HarborAction) {
    this.clearAllBotTimers();

    const prevTurn = this.gameState.turnNumber;
    const prevStep = this.gameState.step;
    const res = HarborreachModule.applyAction(this.gameState, userId, action);
    this.gameState = res.state;
    void this.persistSnapshot();

    if (
      this.gameState.phase === "IN_PROGRESS" &&
      (this.gameState.turnNumber !== prevTurn || this.gameState.step !== prevStep)
    ) {
      this.resetTurnClock();
    }

    this.broadcastStateAndEvents(res.events);
    this.handlePostStateChange();
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "GAME_END") {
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

    this.scheduleBotTradeResponses();
    this.scheduleBotIfNeeded();
  }

  private resetTurnClock() {
    const active = this.gameState.players[this.gameState.activePlayerIndex];
    const isAfk = (active?.consecutiveTimeouts ?? 0) >= 2;
    const baseSec = isAfk ? 8 : this.gameState.config.turnSeconds;
    const seconds =
      this.gameState.step === "DISCARD_RESOURCES" || this.gameState.step === "MOVE_BANDIT"
        ? Math.min(baseSec, 22)
        : baseSec;
    this.turnEndsAt = Date.now() + seconds * 1000;
  }

  private broadcastStateAndEvents(events: HarborEvent[]) {
    const publicState = HarborreachModule.getPublicState(this.gameState);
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
        HarborreachModule.getPrivateState(this.gameState, userId)
      );
    }
  }

  private scheduleBotTradeResponses() {
    if (this.botTradeTimer) {
      clearTimeout(this.botTradeTimer);
      this.botTradeTimer = null;
    }
    const offer = this.gameState.activeTrade;
    if (!offer || this.aborted || this.gameState.phase !== "IN_PROGRESS") return;

    const responderBot = this.gameState.players.find(
      (p) =>
        p.userId !== offer.fromUserId &&
        this.isBotControlled(p.userId) &&
        !offer.declinedByUserIds.includes(p.userId)
    );
    if (!responderBot) return;

    this.botTradeTimer = setTimeout(() => {
      if (this.aborted || !this.gameState.activeTrade) return;
      if (this.gameState.activeTrade.id !== offer.id) return;
      const accept = evaluateHarborBotTrade(this.gameState, responderBot.userId);
      const act: HarborAction = {
        type: "RESPOND_TRADE",
        tradeId: offer.id,
        accept,
      };
      if (HarborreachModule.validateAction(this.gameState, responderBot.userId, act).valid) {
        this.executeValidatedAction(responderBot.userId, act);
      }
    }, 850);
  }

  private scheduleBotIfNeeded() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.aborted || this.gameState.phase !== "IN_PROGRESS") return;
    if (this.userIdToClient.size === 0) return;

    // 1. Any bot waiting to discard on a 7-roll?
    if (this.gameState.step === "DISCARD_RESOURCES") {
      const botDiscarder = this.gameState.pendingDiscardUserIds.find((uid) =>
        this.isBotControlled(uid)
      );
      if (botDiscarder) {
        this.botTimer = setTimeout(() => {
          if (this.aborted || this.gameState.step !== "DISCARD_RESOURCES") return;
          const disc = pickHarborBotDiscard(this.gameState, botDiscarder);
          if (disc) {
            this.executeValidatedAction(botDiscarder, {
              type: "DISCARD_RESOURCES",
              resources: disc,
            });
          }
        }, 700);
      }
      return;
    }

    const active = this.gameState.players[this.gameState.activePlayerIndex];
    if (!active || !this.isBotControlled(active.userId)) return;

    const delayMs =
      this.gameState.step === "SETUP_SETTLE" || this.gameState.step === "SETUP_ROAD"
        ? 700
        : this.gameState.step === "ROLL_DICE"
          ? 850
          : 950;

    this.botTimer = setTimeout(() => {
      if (this.aborted || this.userIdToClient.size === 0) return;
      if (this.gameState.phase !== "IN_PROGRESS") return;
      const current = this.gameState.players[this.gameState.activePlayerIndex];
      if (!current || current.userId !== active.userId || !this.isBotControlled(active.userId)) {
        return;
      }

      const chosen = pickHarborBotAction(this.gameState, active.userId);
      if (chosen && HarborreachModule.validateAction(this.gameState, active.userId, chosen).valid) {
        this.executeValidatedAction(active.userId, chosen);
        return;
      }

      const res = HarborreachModule.onTurnTimeout(this.gameState);
      this.gameState = res.state;
      void this.persistSnapshot();
      if (this.gameState.phase === "IN_PROGRESS") this.resetTurnClock();
      this.broadcastStateAndEvents(res.events);
      this.handlePostStateChange();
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
      console.error("[HarborreachRoom] Failed to persist initial session:", err);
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
      console.error("[HarborreachRoom] Failed to persist snapshot:", err);
    }
  }

  private async persistCompletedResults() {
    if (this.persistedFinish) return;
    this.persistedFinish = true;
    try {
      const db = await getDb();
      const results = HarborreachModule.getResults(this.gameState);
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
                hasLongestRoad: this.gameState.longestRoadOwnerId === sp.userId,
                hasLargestWatch: this.gameState.largestWatchOwnerId === sp.userId,
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[HarborreachRoom] Failed to persist completed results:", err);
    }
  }
}
