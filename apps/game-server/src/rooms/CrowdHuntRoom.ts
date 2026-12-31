import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { z } from "zod";
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage, type AvatarConfig } from "@tablefolk/shared";
import {
  CROWD_QUICK_LINES,
  CrowdClientActionSchema,
  CrowdHuntModule,
  computeCrowdBotActions,
  type CrowdConfig,
  type CrowdEvent,
  type CrowdHuntSeconds,
  type CrowdHuntState,
} from "@tablefolk/game-crowd-hunt";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface CrowdHuntRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config?: Partial<CrowdConfig> & {
    crowdRounds?: 1 | 3;
    crowdHuntSeconds?: CrowdHuntSeconds | 105;
    isTutorial?: boolean;
    tutorialMode?: boolean;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
    avatarConfig?: AvatarConfig;
  }>;
}

interface CrowdJoinOptions {
  token?: string;
}

interface CrowdAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

const ChatPayloadSchema = z.object({
  message: z.string().trim().min(1).max(200),
  isQuickChat: z.boolean().optional(),
});

const TICK_INTERVAL_MS = 80;
const BOT_INTERVAL_MS = 220;

export class CrowdHuntRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "crowd-hunt";
  private sessionId = "";
  private initialPlayers: CrowdHuntRoomCreateOptions["players"] = [];
  private initialConfig: Partial<CrowdConfig> = {};
  private isTutorial = false;
  private gameState!: CrowdHuntState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private botInterval: ReturnType<typeof setInterval> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private tickCounter = 0;
  private lastTickAt = 0;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: CrowdHuntRoomCreateOptions) {
    this.autoDispose = false;
    this.maxClients = 32;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "crowd-hunt";

    const totalRounds: 1 | 3 =
      (options.config?.totalRounds ?? options.config?.crowdRounds) === 1 ? 1 : 3;
    const rawSec =
      options.config?.huntSeconds ?? options.config?.crowdHuntSeconds;
    const huntSeconds: CrowdHuntSeconds | undefined =
      rawSec === 90 ||
      rawSec === 120 ||
      rawSec === 135 ||
      rawSec === 150 ||
      rawSec === 165 ||
      rawSec === 180
        ? rawSec
        : undefined;

    this.initialConfig = {
      totalRounds,
      ...(huntSeconds !== undefined ? { huntSeconds } : {}),
      ...(typeof options.config?.maxStrikes === "number"
        ? { maxStrikes: options.config.maxStrikes }
        : {}),
      venueOverride: options.config?.venueOverride,
    };
    this.isTutorial = Boolean(
      options.config?.isTutorial ||
        options.config?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );

    this.initialPlayers = [...options.players];
    this.sessionId = `ch_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of this.initialPlayers) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = CrowdHuntModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: p.avatarConfig,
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

    // 12.5Hz real-time crowd & pursuit simulation (wall-clock dt prevents Render CPU jitter drift)
    this.lastTickAt = Date.now();
    this.setSimulationInterval(() => {
      const nowMs = Date.now();
      const dtMs = this.lastTickAt > 0
        ? Math.max(16, Math.min(200, nowMs - this.lastTickAt))
        : TICK_INTERVAL_MS;
      this.lastTickAt = nowMs;

      if (this.aborted || this.gameState.phase === "FINISHED") return;
      if (this.userIdToClient.size === 0) return;

      this.tickCounter += 1;
      const res = CrowdHuntModule.applyAction(this.gameState, "system", {
        type: "TICK",
        dtMs,
      });
      this.gameState = res.state;

      const hasMajorEvent = res.events.some(
        (ev) =>
          ev.type === "HUNT_STARTED" ||
          ev.type === "HIDER_CAPTURED" ||
          ev.type === "TASK_COMPLETED" ||
          ev.type === "FALSE_ARREST" ||
          ev.type === "CALLOUT_TRIGGERED" ||
          ev.type === "SEEKER_ELIMINATED" ||
          ev.type === "ROUND_ENDED" ||
          ev.type === "MATCH_FINISHED"
      );
      if (hasMajorEvent || this.tickCounter % 60 === 0) {
        void this.persistSnapshot();
      }

      this.broadcastStateAndEvents(res.events);
      this.handlePostStateChange();
    }, TICK_INTERVAL_MS);

    this.startBotLoop();
    this.registerMessageHandlers();
  }

  async onAuth(_client: Client, options: CrowdJoinOptions): Promise<CrowdAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Crowd Hunt.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: CrowdJoinOptions, auth?: CrowdAuthedClient) {
    if (!auth) return;

    let reclaimedFromBot = false;

    if (!auth.isSpectator) {
      this.userIdToClient.set(auth.userId, client);
      if (this.emptyHumansTimer) {
        clearTimeout(this.emptyHumansTimer);
        this.emptyHumansTimer = null;
      }
      const pending = this.botTakeoverTimers.get(auth.userId);
      if (pending) {
        clearTimeout(pending);
        this.botTakeoverTimers.delete(auth.userId);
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

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Venue Bell",
        message: `${auth.displayName} stepped back into the crowd!`,
        createdAt: new Date().toISOString(),
      });
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as CrowdAuthedClient | undefined;
    if (!auth) return;

    if (auth.isSpectator) {
      this.spectators.delete(client.sessionId);
      this.broadcastPresence();
      return;
    }

    if (this.userIdToClient.get(auth.userId) !== client) return;
    this.userIdToClient.delete(auth.userId);

    if (this.gameState.phase !== "FINISHED") {
      try {
        this.gameState = CrowdHuntModule.applyAction(this.gameState, auth.userId, {
          type: "MOVE_INPUT",
          dx: 0,
          dy: 0,
          sprint: false,
        }).state;
      } catch {
        // Ignore
      }
    }

    if (this.gameState.phase !== "FINISHED" && !this.aborted) {
      const existing = this.botTakeoverTimers.get(auth.userId);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        this.botTakeoverTimers.delete(auth.userId);
        if (this.aborted || this.gameState.phase === "FINISHED") return;
        if (this.userIdToClient.has(auth.userId)) return;
        this.botControlledHumans.add(auth.userId);
      }, 10_000);
      this.botTakeoverTimers.set(auth.userId, timer);
    }

    this.rematchVotes.delete(auth.userId);
    this.broadcastRematchUpdate();
    this.broadcastPresence();

    if (this.userIdToClient.size === 0 && !this.aborted) {
      this.scheduleEmptyHumansAbort(this.gameState.phase === "FINISHED" ? 4_000 : 18_000);
    }
  }

  onDispose() {
    this.aborted = true;
    this.wsLimiter.dispose();
    if (this.botInterval) {
      clearInterval(this.botInterval);
      this.botInterval = null;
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
    unregisterGameRoom(this.roomId);
  }

  private registerMessageHandlers() {
    this.onMessage("game.action", (client, raw) => {
      const isMoveInput =
        Boolean(raw && typeof raw === "object" && (raw as { type?: unknown }).type === "MOVE_INPUT");
      if (!this.wsLimiter.allow(client.sessionId, isMoveInput ? "move" : "action")) {
        if (!isMoveInput) {
          client.send("game.error", { message: "Slow down a moment before sending more actions." });
        }
        return;
      }
      const auth = client.auth as CrowdAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = CrowdClientActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid Crowd Hunt action." });
        return;
      }

      const check = CrowdHuntModule.validateAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      if (!check.valid) {
        if (parsed.data.type !== "MOVE_INPUT") {
          client.send("game.error", { message: check.message });
        }
        return;
      }

      const res = CrowdHuntModule.applyAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      this.gameState = res.state;

      if (parsed.data.type !== "MOVE_INPUT" || res.events.length > 0) {
        this.broadcastStateAndEvents(res.events);
        this.handlePostStateChange();
      }
    });

    this.onMessage("game.chat", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) {
        client.send("game.error", { message: "Slow down a bit — chat rate limit reached." });
        return;
      }
      const auth = client.auth as CrowdAuthedClient | undefined;
      if (!auth || this.aborted) return;
      const parsed = ChatPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const matchedQuick = parsed.data.isQuickChat
        ? CROWD_QUICK_LINES.find((q) => q === parsed.data.message)
        : undefined;
      let text = matchedQuick ?? parsed.data.message.slice(0, 200);

      if (!matchedQuick) {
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
        senderName: auth.displayName,
        message: text,
        isSpectator: auth.isSpectator,
        createdAt: new Date().toISOString(),
      });
    });

    const handleRematch = (client: Client) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const auth = client.auth as CrowdAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;
      if (this.gameState.phase !== "FINISHED") return;

      this.rematchVotes.add(auth.userId);
      this.broadcastRematchUpdate();

      const connectedHumans = Array.from(this.userIdToClient.keys());
      if (
        connectedHumans.length > 0 &&
        connectedHumans.every((uid) => this.rematchVotes.has(uid))
      ) {
        this.restartMatch();
      }
    };

    this.onMessage("game.rematch", handleRematch);
    this.onMessage("game.playAgain", handleRematch);
  }

  private startBotLoop() {
    this.botInterval = setInterval(() => {
      if (
        this.aborted ||
        (this.gameState.phase !== "HEAD_START" && this.gameState.phase !== "HUNTING")
      ) {
        return;
      }
      if (this.userIdToClient.size === 0) return;

      const activeBots = new Set<string>([
        ...this.botUserIds,
        ...this.botControlledHumans,
      ]);
      if (activeBots.size === 0) return;

      const botActions = computeCrowdBotActions(this.gameState, activeBots);
      const allEvents: CrowdEvent[] = [];

      for (const { userId, action } of botActions) {
        const check = CrowdHuntModule.validateAction(this.gameState, userId, action);
        if (!check.valid) continue;
        const res = CrowdHuntModule.applyAction(this.gameState, userId, action);
        this.gameState = res.state;
        if (res.events.length > 0) allEvents.push(...res.events);
      }

      if (allEvents.length > 0) {
        this.broadcastStateAndEvents(allEvents);
        this.handlePostStateChange();
      }
    }, BOT_INTERVAL_MS);
  }

  private restartMatch() {
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }

    this.rematchVotes.clear();
    this.persistedFinish = false;
    this.tickCounter = 0;
    this.matchStartedAt = Date.now();
    this.sessionId = `ch_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const nextSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = CrowdHuntModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: p.avatarConfig,
      })),
      this.initialConfig,
      nextSeed
    );

    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    void this.persistInitialSession();

    this.broadcastRematchUpdate();
    this.broadcastStateAndEvents([]);
  }

  private sendFullStateToClient(client: Client, auth: CrowdAuthedClient) {
    client.send("game.state", {
      publicState: CrowdHuntModule.getPublicState(this.gameState),
      privateState: auth.isSpectator
        ? null
        : CrowdHuntModule.getPrivateState(this.gameState, auth.userId),
      isSpectator: auth.isSpectator,
      results: CrowdHuntModule.getResults(this.gameState),
      events: [],
    });
    client.send("game.rematchUpdate", {
      votes: Array.from(this.rematchVotes),
      needed: Math.max(1, this.userIdToClient.size),
    });
  }

  private sanitizeEventsForClient(
    events: CrowdEvent[],
    auth: CrowdAuthedClient
  ): CrowdEvent[] {
    if (events.length === 0) return events;
    return events.map((ev) => {
      if (ev.type !== "TASK_COMPLETED") return ev;
      if (!auth.isSpectator && ev.hiderId && auth.userId === ev.hiderId) {
        return ev;
      }
      return {
        type: "TASK_COMPLETED",
        taskId: "",
        tasksCompleted: ev.tasksCompleted,
        tasksTotal: ev.tasksTotal,
        roomName: ev.roomName,
        roomX: ev.roomX,
        roomY: ev.roomY,
      };
    });
  }

  private broadcastStateAndEvents(events: CrowdEvent[]) {
    const publicState = CrowdHuntModule.getPublicState(this.gameState);
    const results = CrowdHuntModule.getResults(this.gameState);
    for (const client of this.clients) {
      const auth = client.auth as CrowdAuthedClient | undefined;
      if (!auth) continue;
      client.send("game.state", {
        publicState,
        privateState: auth.isSpectator
          ? null
          : CrowdHuntModule.getPrivateState(this.gameState, auth.userId),
        isSpectator: auth.isSpectator,
        results,
        events: this.sanitizeEventsForClient(events, auth),
      });
    }
  }

  private broadcastRematchUpdate() {
    this.broadcast("game.rematchUpdate", {
      votes: Array.from(this.rematchVotes),
      needed: Math.max(1, this.userIdToClient.size),
    });
  }

  private broadcastPresence() {
    this.broadcast("game.presence", {
      connectedUserIds: Array.from(this.userIdToClient.keys()),
      botUserIds: Array.from(
        new Set([...this.botUserIds, ...this.botControlledHumans])
      ),
      spectators: Array.from(this.spectators.values()),
    });
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "FINISHED" && !this.persistedFinish) {
      this.persistedFinish = true;
      void this.persistFinishedMatch();
      notifyCafeTableFinished(this.cafeRoomId, this.tableId);

      if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = setTimeout(() => {
        if (!this.aborted && this.gameState.phase === "FINISHED") {
          void this.disconnect();
        }
      }, 120_000);
    }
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
    notifyCafeTableFinished(this.cafeRoomId, this.tableId);
    void this.disconnect();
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
          stateSnapshotJson: CrowdHuntModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch {
      // Non-fatal
    }
  }

  private async persistSnapshot() {
    try {
      const db = await getDb();
      await db
        .update(gameSessions)
        .set({
          stateSnapshotJson: CrowdHuntModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
        })
        .where(eq(gameSessions.id, this.sessionId));
    } catch {
      // Non-fatal
    }
  }

  private async persistFinishedMatch() {
    try {
      const db = await getDb();
      const results = CrowdHuntModule.getResults(this.gameState);
      await db
        .update(gameSessions)
        .set({
          status: "FINISHED",
          endedAt: new Date(),
          stateSnapshotJson: CrowdHuntModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
        })
        .where(eq(gameSessions.id, this.sessionId));

      if (results) {
        for (const [idx, p] of results.players.entries()) {
          const seat =
            this.initialPlayers.find((sp) => sp.userId === p.userId)?.seatIndex ?? idx;
          await db
            .insert(gamePlayers)
            .values({
              id: `${this.sessionId}_${idx}_${p.userId.slice(0, 12)}`,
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
                captures: sp.stats.captures,
                falseArrests: sp.stats.falseArrests,
                escapes: sp.stats.escapes,
                timesJailed: sp.stats.timesJailed,
              },
            ])
          ),
        });
      }
    } catch {
      // Non-fatal
    }
  }
}
