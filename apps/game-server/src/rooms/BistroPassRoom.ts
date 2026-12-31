import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage } from "@tablefolk/shared";
import {
  BISTRO_QUICK_LINES,
  BistroClientActionSchema,
  BistroPassModule,
  pickBistroBotAction,
  type BistroClientAction,
  type BistroConfig,
  type BistroEvent,
  type BistroMode,
  type BistroState,
} from "@tablefolk/game-bistro-pass";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface BistroPassRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<BistroConfig> & { bistroMode?: BistroMode };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface BistroJoinOptions {
  token?: string;
}

interface BistroAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

const TICK_INTERVAL_MS = 500;
const BOT_SWEEP_INTERVAL_MS = 450;

export class BistroPassRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "bistro-pass";
  private sessionId = "";
  private initialPlayers: BistroPassRoomCreateOptions["players"] = [];
  private initialConfig: BistroConfig = {};
  private isTutorial = false;
  private gameState!: BistroState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private botNextActAt = new Map<string, number>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private botInterval: ReturnType<typeof setInterval> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private tickCounter = 0;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: BistroPassRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "bistro-pass";
    this.initialPlayers = options.players;

    const mode: BistroMode =
      (options.config?.mode ?? options.config?.bistroMode) === "chaos"
        ? "chaos"
        : "cozy";
    this.initialConfig = {
      mode,
      compassEnabled:
        typeof options.config?.compassEnabled === "boolean"
          ? options.config.compassEnabled
          : mode !== "chaos",
      ...(options.config?.waveTargets ? { waveTargets: options.config.waveTargets } : {}),
    };
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );

    this.sessionId = `bp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = BistroPassModule.createInitialState(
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
    this.scheduleEmptyHumansAbort(25_000);

    // 500ms server-authoritative kitchen tick (timers, pantry spawner, shout expiry, wave transitions)
    this.setSimulationInterval(() => {
      if (this.aborted || this.gameState.phase === "FINISHED") return;
      if (this.userIdToClient.size === 0) return;

      this.tickCounter += 1;
      const res = BistroPassModule.applyAction(this.gameState, "system", {
        type: "TICK",
        dtMs: TICK_INTERVAL_MS,
      });
      this.gameState = res.state;

      const hasMajorEvent = res.events.some(
        (ev) =>
          ev.type === "WAVE_COMPLETED" ||
          ev.type === "WAVE_STARTED" ||
          ev.type === "ORDER_EXPIRED" ||
          ev.type === "GAME_FINISHED"
      );
      if (hasMajorEvent || this.tickCounter % 10 === 0) {
        void this.persistSnapshot();
      }

      this.broadcastStateAndEvents(res.events);
      this.handlePostStateChange();
    }, TICK_INTERVAL_MS);

    // Responsive Cooperative AI Sous-Chef Bot loop
    this.startBotLoop();
    this.registerMessageHandlers();
  }

  async onAuth(_client: Client, options: BistroJoinOptions): Promise<BistroAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Chef Pass.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: BistroJoinOptions, auth?: BistroAuthedClient) {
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

    if (wasEmpty && !auth.isSpectator) {
      // Stagger initial bot moves gently when the first human enters the kitchen
      const now = Date.now();
      let idx = 0;
      for (const uid of this.botUserIds) {
        this.botNextActAt.set(uid, now + 900 + idx * 350);
        idx += 1;
      }
    }

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Chef Pass Bell",
        message: `${auth.displayName} stepped back onto the line and took over from Sous-Chef Bot!`,
        createdAt: new Date().toISOString(),
      });
    } else if (returnedFromGrace) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Chef Pass Bell",
        message: `${auth.displayName} reconnected to the kitchen!`,
        createdAt: new Date().toISOString(),
      });
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as BistroAuthedClient | undefined;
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

    if (this.gameState.phase !== "FINISHED" && !this.aborted) {
      const existingTakeover = this.botTakeoverTimers.get(auth.userId);
      if (existingTakeover) clearTimeout(existingTakeover);
      const graceMs = 10_000;
      const timer = setTimeout(() => {
        this.botTakeoverTimers.delete(auth.userId);
        if (this.aborted || this.gameState.phase === "FINISHED") return;
        if (this.userIdToClient.has(auth.userId)) return;
        this.botControlledHumans.add(auth.userId);
        this.botNextActAt.set(auth.userId, Date.now() + 600);
        this.broadcastPresence();
        this.broadcast("game.chat", {
          id: `sys_${Date.now()}`,
          senderUserId: "system",
          senderName: "Chef Pass Bell",
          message: `Sous-Chef Bot is covering ${auth.displayName}'s station until they return.`,
          createdAt: new Date().toISOString(),
        });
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
      const auth = client.auth as BistroAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = BistroClientActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid Chef Pass action." });
        return;
      }

      const check = BistroPassModule.validateAction(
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
      const auth = client.auth as BistroAuthedClient | undefined;
      if (!auth) return;

      let text = "";
      let isQuick = false;
      if (typeof raw?.quickIndex === "number") {
        text = BISTRO_QUICK_LINES[raw.quickIndex] ?? "";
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
      const auth = client.auth as BistroAuthedClient | undefined;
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

  private executeAction(playerId: string, action: BistroClientAction) {
    const res = BistroPassModule.applyAction(this.gameState, playerId, action);
    this.gameState = res.state;

    const shouldPersist = res.events.some(
      (ev) =>
        ev.type === "DISH_COMPLETED" ||
        ev.type === "WAVE_COMPLETED" ||
        ev.type === "GAME_FINISHED"
    );
    if (shouldPersist) {
      void this.persistSnapshot();
    }

    this.broadcastStateAndEvents(res.events);
    this.handlePostStateChange();
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "FINISHED") {
      if (this.botInterval) {
        clearInterval(this.botInterval);
        this.botInterval = null;
      }
      if (!this.persistedFinish) {
        this.persistedFinish = true;
        void this.persistFinalResults();
        notifyCafeTableFinished(this.cafeRoomId, this.tableId);
      }
      this.scheduleCompletedRoomCleanup(180_000);
    }
  }

  private startBotLoop() {
    if (this.botInterval) clearInterval(this.botInterval);
    this.botInterval = setInterval(() => {
      if (this.aborted || this.gameState.phase !== "SERVING") return;
      if (this.userIdToClient.size === 0) return;

      const now = Date.now();
      let actedThisSweep = 0;

      for (const p of this.gameState.players) {
        if (this.gameState.phase !== "SERVING") break;
        if (actedThisSweep >= 2) break;
        if (!this.botUserIds.has(p.userId) && !this.botControlledHumans.has(p.userId)) {
          continue;
        }

        const due = this.botNextActAt.get(p.userId) ?? 0;
        if (now < due) continue;

        const pub = BistroPassModule.getPublicState(this.gameState);
        const priv = BistroPassModule.getPrivateState(this.gameState, p.userId);
        const action = pickBistroBotAction(
          pub,
          priv,
          p.userId,
          crypto.randomInt(1, 2_000_000_000)
        );

        if (!action) {
          this.botNextActAt.set(p.userId, now + 650);
          continue;
        }

        const check = BistroPassModule.validateAction(this.gameState, p.userId, action);
        if (check.valid) {
          this.executeAction(p.userId, action);
          actedThisSweep += 1;

          const urgent =
            p.counter.length >= 5 ||
            p.activeOrder.remainingMs <= 16_000 ||
            action.type === "PREP_INGREDIENT";
          const cooldownMs = urgent
            ? 750 + Math.floor(Math.random() * 320)
            : 1150 + Math.floor(Math.random() * 480);
          this.botNextActAt.set(p.userId, now + cooldownMs);
        } else {
          this.botNextActAt.set(p.userId, now + 700);
        }
      }
    }, BOT_SWEEP_INTERVAL_MS);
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
    this.tickCounter = 0;
    this.matchStartedAt = Date.now();
    this.sessionId = `bp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = BistroPassModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      this.initialConfig,
      rngSeed
    );

    const now = Date.now();
    this.botNextActAt.clear();
    let idx = 0;
    for (const uid of this.botUserIds) {
      this.botNextActAt.set(uid, now + 900 + idx * 300);
      idx += 1;
    }

    void this.persistInitialSession();
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    this.startBotLoop();
    this.broadcastStateAndEvents([]);
  }

  private sendFullStateToClient(client: Client, auth: BistroAuthedClient) {
    const publicState = BistroPassModule.getPublicState(this.gameState);
    const privateState = auth.isSpectator
      ? null
      : BistroPassModule.getPrivateState(this.gameState, auth.userId);

    client.send("game.state", {
      publicState,
      privateState,
      isSpectator: auth.isSpectator,
      botControlledUserIds: Array.from(this.botControlledHumans),
      results: BistroPassModule.getResults(this.gameState),
    });
  }

  private broadcastStateAndEvents(events: BistroEvent[]) {
    const publicState = BistroPassModule.getPublicState(this.gameState);
    const results = BistroPassModule.getResults(this.gameState);
    const botControlledUserIds = Array.from(this.botControlledHumans);

    for (const client of this.clients) {
      const auth = client.auth as BistroAuthedClient | undefined;
      if (!auth) continue;
      const privateState = auth.isSpectator
        ? null
        : BistroPassModule.getPrivateState(this.gameState, auth.userId);
      client.send("game.state", {
        publicState,
        privateState,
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
    if (this.botInterval) clearInterval(this.botInterval);
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
    this.botInterval = null;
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
            mode: this.gameState.mode,
            compassEnabled: this.gameState.compassEnabled,
            isTutorial: this.isTutorial,
          },
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error("[BistroPassRoom] persistInitialSession error:", err);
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
      console.error("[BistroPassRoom] persistSnapshot error:", err);
    }
  }

  private async persistFinalResults() {
    try {
      const db = await getDb();
      const results = BistroPassModule.getResults(this.gameState);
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
                bistroOutcome: this.gameState.outcome,
                michelinStars: this.gameState.michelinStars,
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[BistroPassRoom] persistFinalResults error:", err);
    }
  }
}
