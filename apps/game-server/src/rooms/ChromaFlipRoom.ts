import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage } from "@tablefolk/shared";
import {
  CHROMA_QUICK_LINES,
  ChromaActionSchema,
  ChromaFlipModule,
  pickChromaBotAction,
  type ChromaAction,
  type ChromaConfig,
  type ChromaEvent,
  type ChromaMatchMode,
  type ChromaState,
} from "@tablefolk/game-chroma-flip";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface ChromaFlipRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<ChromaConfig> & {
    matchMode?: ChromaMatchMode;
    stacking?: boolean;
    sevenZero?: boolean;
    targetScore?: number;
    turnSeconds?: number;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface ChromaJoinOptions {
  token?: string;
}

interface ChromaAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

export class ChromaFlipRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "chroma-flip";
  private sessionId = "";
  private initialPlayers: ChromaFlipRoomCreateOptions["players"] = [];
  private initialConfig: ChromaConfig = {
    mode: "quick",
    stacking: true,
    sevenZero: false,
    targetScore: 150,
    turnSeconds: 30,
  };
  private turnSeconds = 30;
  private isTutorial = false;
  private gameState!: ChromaState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private turnEndsAt = 0;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private catchCheckedKey = "";
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: ChromaFlipRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "chroma-flip";
    this.initialPlayers = options.players;

    const mode: ChromaMatchMode =
      (options.config?.mode ?? options.config?.matchMode) === "classic150"
        ? "classic150"
        : "quick";
    const stacking = options.config?.stacking !== false;
    const sevenZero = Boolean(options.config?.sevenZero);
    const targetScore = Number(options.config?.targetScore ?? 150);
    this.turnSeconds = Math.max(15, Math.min(120, Number(options.config?.turnSeconds ?? 30)));
    this.initialConfig = {
      mode,
      stacking,
      sevenZero,
      targetScore,
      turnSeconds: this.turnSeconds,
    };
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );

    this.sessionId = `cf_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = ChromaFlipModule.createInitialState(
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
        const res = ChromaFlipModule.onTurnTimeout(this.gameState);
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

  async onAuth(_client: Client, options: ChromaJoinOptions): Promise<ChromaAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join One Card.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: ChromaJoinOptions, auth?: ChromaAuthedClient) {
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
        senderName: "One Card Dealer",
        message: `${auth.displayName} rejoined and took back their cards from the Café Bot!`,
        createdAt: new Date().toISOString(),
      });
    } else if (returnedFromGrace) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "One Card Dealer",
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
    const auth = client.auth as ChromaAuthedClient | undefined;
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
      const existingTimer = this.botTakeoverTimers.get(auth.userId);
      if (existingTimer) clearTimeout(existingTimer);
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
          senderName: "One Card Dealer",
          message: `Café Bot is playing ${auth.displayName}'s hand until they return.`,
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
      const auth = client.auth as ChromaAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = ChromaActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid One Card action." });
        return;
      }

      const check = ChromaFlipModule.validateAction(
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
      const auth = client.auth as ChromaAuthedClient | undefined;
      if (!auth) return;

      let text = "";
      let isQuick = false;
      if (typeof raw?.quickIndex === "number") {
        text = CHROMA_QUICK_LINES[raw.quickIndex] ?? "";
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
      const auth = client.auth as ChromaAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.gameState.phase !== "FINISHED") return;

      this.rematchVotes.add(auth.userId);
      const connectedHumans = Array.from(this.userIdToClient.keys());
      this.broadcast("game.rematchUpdate", {
        votes: Array.from(this.rematchVotes),
        needed: Math.max(1, connectedHumans.length),
      });

      if (connectedHumans.length > 0 && connectedHumans.every((uid) => this.rematchVotes.has(uid))) {
        this.restartMatch();
      }
    });
  }

  private executeAction(playerId: string, action: ChromaAction) {
    const prevPhase = this.gameState.phase;
    const prevTurn = this.gameState.turnNumber;
    const prevRound = this.gameState.roundNumber;

    const res = ChromaFlipModule.applyAction(this.gameState, playerId, action);
    this.gameState = res.state;

    if (
      this.gameState.phase !== "FINISHED" &&
      (this.gameState.phase !== prevPhase ||
        this.gameState.turnNumber !== prevTurn ||
        this.gameState.roundNumber !== prevRound)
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

  private isBotControlled(userId: string): boolean {
    return this.botUserIds.has(userId) || this.botControlledHumans.has(userId);
  }

  private findPendingBotActionTarget(): { botId: string; delayMs: number } | null {
    if (this.gameState.phase === "FINISHED") return null;

    if (this.gameState.phase === "ROUND_END") {
      // Only auto-start next round via bot if no human players are actively connected
      if (this.userIdToClient.size === 0) {
        const anyBot = this.gameState.players.find((p) => this.isBotControlled(p.userId));
        if (anyBot) return { botId: anyBot.userId, delayMs: 2200 };
      }
      return null;
    }

    // If someone forgot CHROMA!, give a brief reaction window once per vulnerability
    if (this.gameState.chromaVulnerablePlayerId) {
      const vulnId = this.gameState.chromaVulnerablePlayerId;
      const vulnKey = `${this.gameState.roundNumber}:${this.gameState.turnNumber}:${vulnId}`;
      if (this.catchCheckedKey !== vulnKey) {
        if (this.isBotControlled(vulnId)) {
          return { botId: vulnId, delayMs: 1350 + Math.floor(Math.random() * 500) };
        }
        const catchingBot = this.gameState.players.find(
          (p) => p.userId !== vulnId && this.isBotControlled(p.userId)
        );
        if (catchingBot) {
          return { botId: catchingBot.userId, delayMs: 1750 + Math.floor(Math.random() * 650) };
        }
      }
    }

    const currentPlayer = this.gameState.players[this.gameState.currentPlayerIndex];
    if (currentPlayer && this.isBotControlled(currentPlayer.userId)) {
      const baseDelay =
        this.gameState.phase === "DRAWN_CARD_DECISION"
          ? 650
          : this.gameState.chromaVulnerablePlayerId
            ? 1450 // Give humans a brief moment to smash CATCH! before next card hits discard
            : 850;
      return {
        botId: currentPlayer.userId,
        delayMs: baseDelay + Math.floor(Math.random() * 450),
      };
    }

    return null;
  }

  private scheduleBotsIfNeeded() {
    if (this.aborted || this.gameState.phase === "FINISHED") return;
    if (this.botTimer) return;

    const next = this.findPendingBotActionTarget();
    if (!next) return;

    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.aborted || this.gameState.phase === "FINISHED") return;

      const currentTarget = this.findPendingBotActionTarget();
      if (!currentTarget) return;

      if (this.gameState.chromaVulnerablePlayerId) {
        this.catchCheckedKey = `${this.gameState.roundNumber}:${this.gameState.turnNumber}:${this.gameState.chromaVulnerablePlayerId}`;
      }

      const pub = ChromaFlipModule.getPublicState(this.gameState);
      const priv = ChromaFlipModule.getPrivateState(this.gameState, currentTarget.botId);
      const action = pickChromaBotAction(
        pub,
        priv,
        currentTarget.botId,
        crypto.randomInt(1, 2_000_000_000),
        { allowAutoStartNextRound: this.userIdToClient.size === 0 }
      );

      if (!action) {
        // E.g. vulnerable bot decided not to self-call right now — proceed with current turn bot if different!
        const activePlayer = this.gameState.players[this.gameState.currentPlayerIndex];
        if (
          activePlayer &&
          activePlayer.userId !== currentTarget.botId &&
          this.isBotControlled(activePlayer.userId)
        ) {
          const activePriv = ChromaFlipModule.getPrivateState(this.gameState, activePlayer.userId);
          const turnAction = pickChromaBotAction(
            pub,
            activePriv,
            activePlayer.userId,
            crypto.randomInt(1, 2_000_000_000)
          );
          if (turnAction && ChromaFlipModule.validateAction(this.gameState, activePlayer.userId, turnAction).valid) {
            this.executeAction(activePlayer.userId, turnAction);
          }
        }
        return;
      }

      const check = ChromaFlipModule.validateAction(this.gameState, currentTarget.botId, action);
      if (check.valid) {
        this.executeAction(currentTarget.botId, action);
      }
    }, next.delayMs);
  }

  private restartMatch() {
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }
    this.rematchVotes.clear();
    this.catchCheckedKey = "";
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `cf_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = ChromaFlipModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      this.initialConfig,
      rngSeed
    );

    void this.persistInitialSession();
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    this.broadcast("game.rematchUpdate", {
      votes: [],
      needed: Math.max(1, this.userIdToClient.size),
    });
    this.resetTurnClock();
    this.broadcastStateAndEvents([]);
    this.scheduleBotsIfNeeded();
  }

  private resetTurnClock() {
    this.turnEndsAt = Date.now() + this.turnSeconds * 1000;
  }

  private sendFullStateToClient(client: Client, auth: ChromaAuthedClient) {
    const publicState = ChromaFlipModule.getPublicState(this.gameState);
    const privateState = auth.isSpectator
      ? null
      : ChromaFlipModule.getPrivateState(this.gameState, auth.userId);

    client.send("game.state", {
      publicState,
      privateState,
      turnEndsAt: this.turnEndsAt,
      isSpectator: auth.isSpectator,
      botControlledUserIds: Array.from(this.botControlledHumans),
      results: ChromaFlipModule.getResults(this.gameState),
    });
  }

  private broadcastStateAndEvents(events: ChromaEvent[]) {
    const publicState = ChromaFlipModule.getPublicState(this.gameState);
    const results = ChromaFlipModule.getResults(this.gameState);
    const botControlledUserIds = Array.from(this.botControlledHumans);

    for (const client of this.clients) {
      const auth = client.auth as ChromaAuthedClient | undefined;
      if (!auth) continue;
      const privateState = auth.isSpectator
        ? null
        : ChromaFlipModule.getPrivateState(this.gameState, auth.userId);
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
            mode: this.gameState.rules.mode,
            stacking: this.gameState.rules.stacking,
            sevenZero: this.gameState.rules.sevenZero,
            targetScore: this.gameState.rules.targetScore,
            turnSeconds: this.turnSeconds,
            isTutorial: this.isTutorial,
          },
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error("[ChromaFlipRoom] persistInitialSession error:", err);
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
      console.error("[ChromaFlipRoom] persistSnapshot error:", err);
    }
  }

  private async persistFinalResults() {
    try {
      const db = await getDb();
      const results = ChromaFlipModule.getResults(this.gameState);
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
              { score: sp.score },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[ChromaFlipRoom] persistFinalResults error:", err);
    }
  }
}
