import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage } from "@tablefolk/shared";
import {
  GrandPromenadeActionSchema,
  GrandPromenadeModule,
  PROMENADE_QUICK_LINES,
  clearPromenadeAfk,
  pickPromenadeBotAction,
  type GrandPromenadeAction,
  type GrandPromenadeConfig,
  type GrandPromenadeEvent,
  type GrandPromenadeMode,
  type GrandPromenadeState,
} from "@tablefolk/game-grand-promenade";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  clearActiveGameForUser,
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface GrandPromenadeRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<GrandPromenadeConfig> & {
    promenadeMode?: GrandPromenadeMode;
    targetNetWorth?: number;
    maxRounds?: number;
    turnSeconds?: number;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface PromenadeJoinOptions {
  token?: string;
}

interface PromenadeAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

export class GrandPromenadeRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "grand-promenade";
  private sessionId = "";
  private initialPlayers: GrandPromenadeRoomCreateOptions["players"] = [];
  private initialConfig: GrandPromenadeConfig = {};
  private isTutorial = false;
  private gameState!: GrandPromenadeState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private turnEndsAt = 0;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: GrandPromenadeRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "grand-promenade";
    this.initialPlayers = options.players;

    const resolvedMode: GrandPromenadeMode =
      (options.config.mode ?? options.config.promenadeMode) === "classic" ||
      options.config.targetNetWorth === 4000
        ? "classic"
        : "quick";

    this.initialConfig = {
      mode: resolvedMode,
      targetNetWorth:
        options.config.targetNetWorth ?? (resolvedMode === "classic" ? 4000 : 2500),
      maxRounds: options.config.maxRounds ?? 20,
      turnSeconds: options.config.turnSeconds ?? 45,
      startingCash: options.config.startingCash ?? 1000,
    };
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );

    this.sessionId = `gp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = GrandPromenadeModule.createInitialState(
      options.players.map((p) => ({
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

    void this.persistInitialSession();
    this.resetTurnClock();
    this.scheduleEmptyHumansAbort(25_000);

    this.setSimulationInterval(() => {
      if (this.aborted || this.gameState.phase === "FINISHED") return;
      if (this.userIdToClient.size === 0) return;
      if (Date.now() >= this.turnEndsAt) {
        const res = GrandPromenadeModule.onTurnTimeout(this.gameState);
        this.gameState = res.state;
        void this.persistSnapshot();
        if (this.gameState.phase !== "FINISHED") {
          this.resetTurnClock();
        }
        this.broadcastStateAndEvents(res.events);
        this.handlePostStateChange();
      }
    }, 1000);

    this.registerMessageHandlers();
  }

  async onAuth(
    _client: Client,
    options: PromenadeJoinOptions
  ): Promise<PromenadeAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Rent King.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: PromenadeJoinOptions, auth?: PromenadeAuthedClient) {
    if (!auth) return;

    let reclaimedFromBot = false;
    let returnedFromGrace = false;
    const wasEmpty = this.userIdToClient.size === 0;

    if (!auth.isSpectator) {
      this.userIdToClient.set(auth.userId, client);
      this.gameState = clearPromenadeAfk(this.gameState, auth.userId);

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
    } else {
      this.spectators.set(client.sessionId, {
        userId: auth.userId,
        displayName: auth.displayName,
      });
    }

    if (wasEmpty && !auth.isSpectator && this.gameState.phase !== "FINISHED") {
      this.resetTurnClock();
    }

    if (reclaimedFromBot && this.gameState.phase !== "FINISHED") {
      const active = this.gameState.players[this.gameState.activePlayerIndex];
      if (active?.userId === auth.userId) {
        if (this.botTimer) {
          clearTimeout(this.botTimer);
          this.botTimer = null;
        }
        this.resetTurnClock();
      }
    }

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.broadcastSystemChat(
        `${auth.displayName} rejoined and took back their Rent King deeds from the Café Bot!`
      );
    } else if (returnedFromGrace) {
      this.broadcastSystemChat(`${auth.displayName} reconnected to Sunlit Boulevard!`);
    }

    if (!auth.isSpectator) {
      this.scheduleBotsIfNeeded();
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as PromenadeAuthedClient | undefined;
    if (!auth) return;

    if (auth.isSpectator) {
      this.spectators.delete(client.sessionId);
      this.broadcastPresence();
      return;
    }

    if (this.userIdToClient.get(auth.userId) !== client) {
      return;
    }
    this.userIdToClient.delete(auth.userId);

    if (this.gameState.phase === "FINISHED") {
      clearActiveGameForUser(auth.userId, this.roomId);
      this.rematchVotes.delete(auth.userId);
      const connectedHumans = Array.from(this.userIdToClient.keys());
      this.broadcast("game.rematchUpdate", {
        votes: Array.from(this.rematchVotes),
        needed: Math.max(1, connectedHumans.length),
      });
      if (
        connectedHumans.length > 0 &&
        connectedHumans.every((uid) => this.rematchVotes.has(uid))
      ) {
        this.restartMatch();
      } else if (connectedHumans.length === 0) {
        void this.disconnect();
      }
      this.broadcastPresence();
      return;
    }

    if (!this.aborted) {
      const graceMs = 12_000;
      const prevTimer = this.botTakeoverTimers.get(auth.userId);
      if (prevTimer) clearTimeout(prevTimer);

      const timer = setTimeout(() => {
        this.botTakeoverTimers.delete(auth.userId);
        if (this.aborted || this.gameState.phase === "FINISHED") return;
        if (this.userIdToClient.has(auth.userId)) return;
        this.botControlledHumans.add(auth.userId);
        this.broadcastPresence();
        this.broadcastSystemChat(
          `Café Bot is managing ${auth.displayName}'s storefronts until they return.`
        );
        this.scheduleBotsIfNeeded();
      }, graceMs);
      this.botTakeoverTimers.set(auth.userId, timer);

      if (this.userIdToClient.size === 0) {
        this.scheduleEmptyHumansAbort(60_000);
      }
    }

    this.broadcastPresence();
  }

  onDispose() {
    this.wsLimiter.dispose();
    this.clearAllTimers();
    unregisterGameRoom(this.roomId);
  }

  private isBotControlled(userId: string): boolean {
    return this.botUserIds.has(userId) || this.botControlledHumans.has(userId);
  }

  private registerMessageHandlers() {
    this.onMessage("game.action", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "action")) {
        client.send("game.error", { message: "Slow down a moment before sending more actions." });
        return;
      }
      const auth = client.auth as PromenadeAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = GrandPromenadeActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid Rent King action." });
        return;
      }

      const check = GrandPromenadeModule.validateAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      if (!check.valid) {
        client.send("game.error", { code: check.code, message: check.message });
        return;
      }

      this.executeAction(auth.userId, parsed.data);
    });

    this.onMessage("game.imBack", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      const auth = client.auth as PromenadeAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;
      this.gameState = clearPromenadeAfk(this.gameState, auth.userId);
      const active = this.gameState.players[this.gameState.activePlayerIndex];
      if (active?.userId === auth.userId && this.gameState.phase !== "FINISHED") {
        this.resetTurnClock();
      }
      this.broadcastStateAndEvents([]);
    });

    this.onMessage(
      "game.chat",
      (client, raw: { message?: string; quickIndex?: number }) => {
        if (!this.wsLimiter.allow(client.sessionId, "chat")) {
          client.send("game.error", { message: "Slow down a bit — chat rate limit reached." });
          return;
        }
        const auth = client.auth as PromenadeAuthedClient | undefined;
        if (!auth) return;

        let text = "";
        let isQuick = false;
        if (typeof raw?.quickIndex === "number") {
          text = PROMENADE_QUICK_LINES[raw.quickIndex] ?? "";
          isQuick = true;
        } else if (typeof raw?.message === "string") {
          text = raw.message.trim().slice(0, 220);
        }
        if (!text) return;

        if (!isQuick) {
          const mod = censorChatMessage(text);
          if (mod.blocked) {
            client.send("game.error", {
              message: mod.reason ?? "Message blocked due to prohibited language.",
            });
            return;
          }
          if (mod.wasCensored) {
            text = mod.censored;
          }
        }

        this.broadcast("game.chat", {
          id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderUserId: auth.userId,
          senderName: auth.isSpectator
            ? `${auth.displayName} (Spectator)`
            : auth.displayName,
          message: text,
          createdAt: new Date().toISOString(),
        });
      }
    );

    this.onMessage("game.rematch", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const auth = client.auth as PromenadeAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.gameState.phase !== "FINISHED") return;

      this.rematchVotes.add(auth.userId);
      const connectedHumans = Array.from(this.userIdToClient.keys());
      this.broadcast("game.rematchUpdate", {
        votes: Array.from(this.rematchVotes),
        needed: Math.max(1, connectedHumans.length),
      });

      if (
        connectedHumans.length > 0 &&
        connectedHumans.every((uid) => this.rematchVotes.has(uid))
      ) {
        this.restartMatch();
      }
    });
  }

  private executeAction(playerId: string, action: GrandPromenadeAction) {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    const prevPhase = this.gameState.phase;
    const prevTurn = this.gameState.turnNumber;
    const prevTradeId = this.gameState.activeTrade?.id ?? null;

    const res = GrandPromenadeModule.applyAction(this.gameState, playerId, action);
    this.gameState = res.state;

    if (
      this.gameState.phase !== "FINISHED" &&
      (this.gameState.phase !== prevPhase ||
        this.gameState.turnNumber !== prevTurn ||
        (this.gameState.activeTrade?.id ?? null) !== prevTradeId)
    ) {
      this.resetTurnClock();
    }

    void this.persistSnapshot();
    this.broadcastStateAndEvents(res.events);
    this.handlePostStateChange();
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "FINISHED") {
      if (this.botTimer) {
        clearTimeout(this.botTimer);
        this.botTimer = null;
      }
      for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
      this.botTakeoverTimers.clear();
      if (!this.persistedFinish) {
        this.persistedFinish = true;
        unregisterGameRoom(this.roomId);
        void this.persistFinalResults();
        notifyCafeTableFinished(this.cafeRoomId, this.tableId);
      }
      this.scheduleCompletedRoomCleanup(180_000);
      return;
    }

    this.scheduleBotsIfNeeded();
  }

  private findPendingBotId(): string | null {
    // 1. Incoming trade targeting a bot
    if (
      this.gameState.activeTrade &&
      this.isBotControlled(this.gameState.activeTrade.toUserId)
    ) {
      return this.gameState.activeTrade.toUserId;
    }

    // 2. Simultaneous sealed-bid auction
    if (this.gameState.phase === "AUCTION" && this.gameState.auction) {
      for (const uid of this.gameState.auction.eligibleBidderIds) {
        if (
          this.isBotControlled(uid) &&
          this.gameState.auction.sealedBids[uid] === undefined
        ) {
          return uid;
        }
      }
      return null;
    }

    // 3. Debt settlement by a bot debtor
    if (this.gameState.phase === "DEBT_SETTLEMENT" && this.gameState.pendingDebt) {
      const debtorId = this.gameState.pendingDebt.debtorId;
      return this.isBotControlled(debtorId) ? debtorId : null;
    }

    // 4. Active player turn
    const active = this.gameState.players[this.gameState.activePlayerIndex];
    if (active && !active.bankrupt && this.isBotControlled(active.userId)) {
      return active.userId;
    }

    return null;
  }

  private scheduleBotsIfNeeded() {
    if (this.aborted || this.gameState.phase === "FINISHED") return;
    if (this.userIdToClient.size === 0) return;
    if (this.botTimer) return;

    const botId = this.findPendingBotId();
    if (!botId) return;

    const isFastStep =
      this.gameState.phase === "AUCTION" ||
      this.gameState.phase === "DEBT_SETTLEMENT" ||
      Boolean(this.gameState.activeTrade);
    const delayMs = isFastStep
      ? 450 + Math.floor(Math.random() * 280)
      : 720 + Math.floor(Math.random() * 380);

    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.aborted || this.gameState.phase === "FINISHED") return;
      if (this.userIdToClient.size === 0) return;

      const nextBotId = this.findPendingBotId();
      if (!nextBotId) return;

      const action = pickPromenadeBotAction(
        this.gameState,
        nextBotId,
        crypto.randomInt(1, 2_000_000_000)
      );
      if (
        action &&
        GrandPromenadeModule.validateAction(this.gameState, nextBotId, action).valid
      ) {
        this.executeAction(nextBotId, action);
        return;
      }

      // Safe fallback so bots can never stall a match
      const res = GrandPromenadeModule.onTurnTimeout(this.gameState);
      this.gameState = res.state;
      void this.persistSnapshot();
      if (this.gameState.phase !== "FINISHED") this.resetTurnClock();
      this.broadcastStateAndEvents(res.events);
      this.handlePostStateChange();
    }, delayMs);
  }

  private restartMatch() {
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }
    this.rematchVotes.clear();
    this.broadcast("game.rematchUpdate", {
      votes: [],
      needed: Math.max(1, this.userIdToClient.size),
    });
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `gp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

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
    this.gameState = GrandPromenadeModule.createInitialState(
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

    void this.persistInitialSession();
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    this.resetTurnClock();
    this.broadcastSystemChat("Sunlit Boulevard reopened for a fresh Rent King match!");
    this.broadcastStateAndEvents([]);
    this.scheduleBotsIfNeeded();
  }

  private resetTurnClock() {
    const active = this.gameState.players[this.gameState.activePlayerIndex];
    const isAfk = (active?.consecutiveTimeouts ?? 0) >= 2;
    const baseSec = isAfk ? 10 : this.gameState.config.turnSeconds;
    const sec =
      this.gameState.phase === "AUCTION" ? Math.min(baseSec, 22) : baseSec;
    this.turnEndsAt = Date.now() + sec * 1000;
  }

  private broadcastSystemChat(message: string) {
    this.broadcast("game.chat", {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderUserId: "system",
      senderName: "Sunlit Boulevard",
      message,
      createdAt: new Date().toISOString(),
    });
  }

  private sendFullStateToClient(client: Client, auth: PromenadeAuthedClient) {
    const publicState = GrandPromenadeModule.getPublicState(this.gameState);
    const privateState = auth.isSpectator
      ? null
      : GrandPromenadeModule.getPrivateState(this.gameState, auth.userId);

    client.send("game.state", {
      publicState,
      privateState,
      turnEndsAt: this.turnEndsAt,
      isSpectator: auth.isSpectator,
      botControlledUserIds: Array.from(this.botControlledHumans),
      results: GrandPromenadeModule.getResults(this.gameState),
    });
  }

  private broadcastStateAndEvents(events: GrandPromenadeEvent[]) {
    const publicState = GrandPromenadeModule.getPublicState(this.gameState);
    const results = GrandPromenadeModule.getResults(this.gameState);
    const botControlledUserIds = Array.from(this.botControlledHumans);

    for (const client of this.clients) {
      const auth = client.auth as PromenadeAuthedClient | undefined;
      if (!auth) continue;
      const privateState = auth.isSpectator
        ? null
        : GrandPromenadeModule.getPrivateState(this.gameState, auth.userId);
      client.send("game.state", {
        publicState,
        privateState,
        turnEndsAt: this.turnEndsAt,
        isSpectator: auth.isSpectator,
        botControlledUserIds,
        results,
        events,
      });
    }
  }

  private broadcastPresence() {
    this.broadcast("game.presence", {
      onlineUserIds: Array.from(this.userIdToClient.keys()),
      botControlledUserIds: Array.from(this.botControlledHumans),
      spectatorCount: this.spectators.size,
    });
  }

  private scheduleEmptyHumansAbort(delayMs: number) {
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    this.emptyHumansTimer = setTimeout(() => {
      this.emptyHumansTimer = null;
      if (this.userIdToClient.size === 0) {
        this.abortAbandonedGame();
      }
    }, delayMs);
  }

  private scheduleCompletedRoomCleanup(delayMs: number) {
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    this.completedIdleTimer = setTimeout(() => {
      this.completedIdleTimer = null;
      void this.disconnect();
    }, delayMs);
  }

  private abortAbandonedGame() {
    if (this.aborted) return;
    this.aborted = true;
    this.clearAllTimers();
    unregisterGameRoom(this.roomId);
    notifyCafeTableFinished(this.cafeRoomId, this.tableId);
    void this.disconnect();
  }

  private clearAllTimers() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
    this.botTimer = null;
    this.emptyHumansTimer = null;
    this.completedIdleTimer = null;
    this.botTakeoverTimers.clear();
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
      console.error("[GrandPromenadeRoom] persistInitialSession error:", err);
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
      console.error("[GrandPromenadeRoom] persistSnapshot error:", err);
    }
  }

  private async persistFinalResults() {
    try {
      const db = await getDb();
      const results = GrandPromenadeModule.getResults(this.gameState);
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
                totalRentCollected: sp.totalRentCollected,
                winReason: this.gameState.winReason,
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[GrandPromenadeRoom] persistFinalResults error:", err);
    }
  }
}
