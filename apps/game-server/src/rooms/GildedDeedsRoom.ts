import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage } from "@tablefolk/shared";
import {
  GILDED_QUICK_LINES,
  GildedActionSchema,
  GildedDeedsModule,
  pickGildedBotAction,
  type GildedAction,
  type GildedConfig,
  type GildedEvent,
  type GildedState,
} from "@tablefolk/game-gilded-deeds";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface GildedDeedsRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<GildedConfig> & {
    turnSeconds?: number;
    reactionSeconds?: number;
    setsToWin?: number;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface GildedJoinOptions {
  token?: string;
}

interface GildedAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

export class GildedDeedsRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "gilded-deeds";
  private sessionId = "";
  private initialPlayers: GildedDeedsRoomCreateOptions["players"] = [];
  private turnSeconds = 75;
  private reactionSeconds = 25;
  private setsToWin = 3;
  private isTutorial = false;
  private gameState!: GildedState;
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

  async onCreate(options: GildedDeedsRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "gilded-deeds";
    this.initialPlayers = options.players;
    this.turnSeconds = options.config?.turnSeconds ?? 75;
    this.reactionSeconds = options.config?.reactionSeconds ?? 25;
    this.setsToWin = options.config?.setsToWin ?? 3;
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );
    this.sessionId = `gd_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = GildedDeedsModule.createInitialState(
      options.players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      {
        turnSeconds: this.turnSeconds,
        reactionSeconds: this.reactionSeconds,
        setsToWin: this.setsToWin,
      },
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
        const res = GildedDeedsModule.onTurnTimeout(this.gameState);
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

  async onAuth(_client: Client, options: GildedJoinOptions): Promise<GildedAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Deal Steal.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: GildedJoinOptions, auth?: GildedAuthedClient) {
    if (!auth) return;

    let reclaimedFromBot = false;
    let returnedFromGrace = false;
    const wasEmpty = this.userIdToClient.size === 0;

    if (!auth.isSpectator) {
      this.userIdToClient.set(auth.userId, client);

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

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Deal Steal",
        message: `${auth.displayName} rejoined and took back their estate from the Café Bot!`,
        createdAt: new Date().toISOString(),
      });
    } else if (returnedFromGrace) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Deal Steal",
        message: `${auth.displayName} reconnected to the table!`,
        createdAt: new Date().toISOString(),
      });
    }

    if (!auth.isSpectator) {
      this.scheduleBotsIfNeeded();
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as GildedAuthedClient | undefined;
    if (!auth) return;

    if (auth.isSpectator) {
      this.spectators.delete(client.sessionId);
      this.broadcastPresence();
      return;
    }

    if (this.userIdToClient.get(auth.userId) === client) {
      this.userIdToClient.delete(auth.userId);
    }

    if (this.gameState.phase !== "FINISHED" && !this.aborted) {
      const existingTakeover = this.botTakeoverTimers.get(auth.userId);
      if (existingTakeover) {
        clearTimeout(existingTakeover);
        this.botTakeoverTimers.delete(auth.userId);
      }
      const graceMs = 10_000;
      const timer = setTimeout(() => {
        this.botTakeoverTimers.delete(auth.userId);
        if (this.aborted || this.gameState.phase === "FINISHED") return;
        if (this.userIdToClient.has(auth.userId)) return;
        this.botControlledHumans.add(auth.userId);
        this.broadcastPresence();
        this.broadcast("game.chat", {
          id: `sys_${Date.now()}`,
          senderUserId: "system",
          senderName: "Deal Steal",
          message: `Café Bot is managing ${auth.displayName}'s estate until they return.`,
          createdAt: new Date().toISOString(),
        });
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

  private registerMessageHandlers() {
    this.onMessage("game.action", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "action")) {
        client.send("game.error", { message: "Slow down a moment before sending more actions." });
        return;
      }
      const auth = client.auth as GildedAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = GildedActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid Deal Steal action." });
        return;
      }

      const check = GildedDeedsModule.validateAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      if (!check.valid) {
        client.send("game.error", { message: check.message });
        return;
      }

      this.executeAction(auth.userId, parsed.data);
    });

    this.onMessage("game.chat", (client, raw: { message?: string; quickIndex?: number }) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) {
        client.send("game.error", { message: "Slow down a bit — chat rate limit reached." });
        return;
      }
      const auth = client.auth as GildedAuthedClient | undefined;
      if (!auth) return;

      let text = "";
      let isQuick = false;
      if (typeof raw?.quickIndex === "number") {
        text = GILDED_QUICK_LINES[raw.quickIndex] ?? "";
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
        senderName: auth.isSpectator ? `${auth.displayName} (Spectator)` : auth.displayName,
        message: text,
        createdAt: new Date().toISOString(),
      });
    });

    this.onMessage("game.rematch", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const auth = client.auth as GildedAuthedClient | undefined;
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

  private executeAction(playerId: string, action: GildedAction) {
    const prevPhase = this.gameState.phase;
    const prevTurn = this.gameState.turnNumber;
    const prevResponder = this.gameState.pendingAction?.responderId ?? null;
    const prevTarget = this.gameState.pendingAction?.currentTargetId ?? null;
    const prevChainLen = this.gameState.pendingAction?.counterChain.length ?? 0;

    const res = GildedDeedsModule.applyAction(this.gameState, playerId, action);
    this.gameState = res.state;

    const nextResponder = this.gameState.pendingAction?.responderId ?? null;
    const nextTarget = this.gameState.pendingAction?.currentTargetId ?? null;
    const nextChainLen = this.gameState.pendingAction?.counterChain.length ?? 0;

    if (
      this.gameState.phase !== "FINISHED" &&
      (this.gameState.phase !== prevPhase ||
        this.gameState.turnNumber !== prevTurn ||
        nextResponder !== prevResponder ||
        nextTarget !== prevTarget ||
        nextChainLen !== prevChainLen)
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
      if (!this.persistedFinish) {
        this.persistedFinish = true;
        void this.persistFinalResults();
        notifyCafeTableFinished(this.cafeRoomId, this.tableId);
      }
      this.scheduleCompletedRoomCleanup(180_000);
      return;
    }

    this.scheduleBotsIfNeeded();
  }

  private getExpectedActorId(): string | null {
    if (this.gameState.phase === "FINISHED") return null;
    if (this.gameState.phase === "AWAITING_REACTION") {
      return this.gameState.pendingAction?.responderId ?? null;
    }
    if (this.gameState.phase === "AWAITING_PAYMENT") {
      return this.gameState.pendingAction?.currentTargetId ?? null;
    }
    return this.gameState.players[this.gameState.activePlayerIndex]?.userId ?? null;
  }

  private findPendingBotId(): string | null {
    const actorId = this.getExpectedActorId();
    if (!actorId) return null;
    if (this.botUserIds.has(actorId) || this.botControlledHumans.has(actorId)) {
      return actorId;
    }
    return null;
  }

  private scheduleBotsIfNeeded() {
    if (this.aborted || this.gameState.phase === "FINISHED") return;
    if (this.botTimer) return;

    const botId = this.findPendingBotId();
    if (!botId) return;

    const isReactionOrPayment =
      this.gameState.phase === "AWAITING_REACTION" ||
      this.gameState.phase === "AWAITING_PAYMENT" ||
      this.gameState.phase === "DISCARD_EXCESS";
    const delayMs = isReactionOrPayment
      ? 550 + Math.floor(Math.random() * 350)
      : 750 + Math.floor(Math.random() * 400);

    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.aborted || this.gameState.phase === "FINISHED") return;

      const nextBotId = this.findPendingBotId();
      if (!nextBotId) return;

      const pub = GildedDeedsModule.getPublicState(this.gameState);
      const priv = GildedDeedsModule.getPrivateState(this.gameState, nextBotId);
      const action = pickGildedBotAction(
        pub,
        priv,
        nextBotId,
        crypto.randomInt(1, 2_000_000_000)
      );

      if (action) {
        const check = GildedDeedsModule.validateAction(this.gameState, nextBotId, action);
        if (check.valid) {
          this.executeAction(nextBotId, action);
          return;
        }
      }

      // Defensive fallback so bots never stall a phase
      const res = GildedDeedsModule.onTurnTimeout(this.gameState);
      this.gameState = res.state;
      if (this.gameState.phase !== "FINISHED") {
        this.resetTurnClock();
      }
      void this.persistSnapshot();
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
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `gd_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = GildedDeedsModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      {
        turnSeconds: this.turnSeconds,
        reactionSeconds: this.reactionSeconds,
        setsToWin: this.setsToWin,
      },
      rngSeed
    );

    void this.persistInitialSession();
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    const connectedHumans = Array.from(this.userIdToClient.keys());
    this.broadcast("game.rematchUpdate", {
      votes: [],
      needed: Math.max(1, connectedHumans.length),
    });
    this.resetTurnClock();
    this.broadcastStateAndEvents([]);
    this.scheduleBotsIfNeeded();
  }

  private resetTurnClock() {
    const isReactionWindow =
      this.gameState.phase === "AWAITING_REACTION" ||
      this.gameState.phase === "AWAITING_PAYMENT";
    const sec = isReactionWindow ? this.reactionSeconds : this.turnSeconds;
    this.turnEndsAt = Date.now() + sec * 1000;
  }

  private sendFullStateToClient(client: Client, auth: GildedAuthedClient) {
    const publicState = GildedDeedsModule.getPublicState(this.gameState);
    const privateState = auth.isSpectator
      ? null
      : GildedDeedsModule.getPrivateState(this.gameState, auth.userId);

    client.send("game.state", {
      publicState,
      privateState,
      turnEndsAt: this.turnEndsAt,
      isSpectator: auth.isSpectator,
      botControlledUserIds: Array.from(this.botControlledHumans),
      results: GildedDeedsModule.getResults(this.gameState),
    });
  }

  private broadcastStateAndEvents(events: GildedEvent[]) {
    const publicState = GildedDeedsModule.getPublicState(this.gameState);
    const results = GildedDeedsModule.getResults(this.gameState);
    const botControlledUserIds = Array.from(this.botControlledHumans);

    for (const client of this.clients) {
      const auth = client.auth as GildedAuthedClient | undefined;
      if (!auth) continue;
      const privateState = auth.isSpectator
        ? null
        : GildedDeedsModule.getPrivateState(this.gameState, auth.userId);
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
            turnSeconds: this.turnSeconds,
            reactionSeconds: this.reactionSeconds,
            setsToWin: this.setsToWin,
            isTutorial: this.isTutorial,
          },
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error("[GildedDeedsRoom] persistInitialSession error:", err);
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
      console.error("[GildedDeedsRoom] persistSnapshot error:", err);
    }
  }

  private async persistFinalResults() {
    try {
      const db = await getDb();
      const results = GildedDeedsModule.getResults(this.gameState);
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
                bankTotal: sp.bank.reduce((sum, c) => sum + (c.value ?? 0), 0),
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[GildedDeedsRoom] persistFinalResults error:", err);
    }
  }
}
