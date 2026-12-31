import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { z } from "zod";
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage, type AvatarConfig } from "@tablefolk/shared";
import {
  SKILLET_QUICK_LINES,
  kitchenView,
  SkilletClientActionSchema,
  SkilletRushModule,
  computeSkilletBotActions,
  type CuisinePackId,
  type KitchenArchetype,
  type SkilletConfig,
  type SkilletEvent,
  type SkilletMode,
  type SkilletShiftSeconds,
  type SkilletState,
} from "@tablefolk/game-skillet-rush";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface SkilletRushRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<SkilletConfig> & {
    skilletMode?: SkilletMode;
    skilletShiftSeconds?: SkilletShiftSeconds;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
    avatarConfig?: AvatarConfig;
  }>;
}

interface SkilletJoinOptions {
  token?: string;
}

interface SkilletAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

const RematchPayloadSchema = z
  .object({
    sameSeed: z.boolean().optional(),
  })
  .optional();

const ChatPayloadSchema = z.object({
  message: z.string().trim().min(1).max(200),
  isQuickChat: z.boolean().optional(),
});

const TICK_INTERVAL_MS = 80;
const BOT_INTERVAL_MS = 220;

export class SkilletRushRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "skillet-rush";
  private sessionId = "";
  private initialPlayers: SkilletRushRoomCreateOptions["players"] = [];
  private initialConfig: Partial<SkilletConfig> = {};
  private isTutorial = false;
  private gameState!: SkilletState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Map<string, boolean>(); // userId -> prefersSameSeed
  private botInterval: ReturnType<typeof setInterval> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private tickCounter = 0;
  private lastTickAt = 0;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: SkilletRushRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "skillet-rush";

    const mode: SkilletMode =
      (options.config?.mode ?? options.config?.skilletMode) === "versus"
        ? "versus"
        : "coop";
    const shiftSeconds: SkilletShiftSeconds =
      (options.config?.shiftSeconds ?? options.config?.skilletShiftSeconds) === 120
        ? 120
        : 180;

    this.initialConfig = {
      mode,
      shiftSeconds,
      cuisineOverride: options.config?.cuisineOverride as CuisinePackId | "random" | undefined,
      archetypeOverride: options.config?.archetypeOverride as KitchenArchetype | "random" | undefined,
      seedOverride: options.config?.seedOverride,
    };
    this.isTutorial = Boolean(
      (options.config as { isTutorial?: boolean; tutorialMode?: boolean } | undefined)?.isTutorial ||
        (options.config as { tutorialMode?: boolean } | undefined)?.tutorialMode ||
        options.tableId?.startsWith("tutorial_")
    );

    // Clone player roster; auto-balance odd player counts in Mirrored Versus with a fair Sous-Chef Bot!
    const roster = [...options.players];
    if (mode === "versus" && roster.length % 2 === 1 && roster.length < 4) {
      roster.push({
        userId: `bot_skillet_balance_${crypto.randomUUID().slice(0, 6)}`,
        displayName: "Sous-Chef Bot",
        seatIndex: roster.length,
        isBot: true,
      });
    }
    this.initialPlayers = roster;

    this.sessionId = `sr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of this.initialPlayers) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = SkilletRushModule.createInitialState(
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
      },
      (userId) => {
        if (this.gameState.phase === "FINISHED" || this.gameState.config.mode !== "versus") return null;
        return this.gameState.chefs.find(c => c.userId === userId)?.team ?? null;
      }
    );

    void this.persistInitialSession();
    this.scheduleEmptyHumansAbort(25_000);

    // 12.5Hz real-time kitchen physics & timer simulation (wall-clock dt prevents Render CPU jitter drift)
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
      const res = SkilletRushModule.applyAction(this.gameState, "system", {
        type: "TICK",
        dtMs,
      });
      this.gameState = res.state;

      const hasMajorEvent = res.events.some(
        (ev) =>
          ev.type === "SHIFT_STARTED" ||
          ev.type === "TWIST_ACTIVATED" ||
          ev.type === "ORDER_SERVED" ||
          ev.type === "FIRE_STARTED" ||
          ev.type === "MATCH_FINISHED"
      );
      if (hasMajorEvent || this.tickCounter % 50 === 0) {
        void this.persistSnapshot();
      }

      this.broadcastStateAndEvents(res.events);
      this.handlePostStateChange();
    }, TICK_INTERVAL_MS);

    this.startBotLoop();
    this.registerMessageHandlers();
  }

  async onAuth(_client: Client, options: SkilletJoinOptions): Promise<SkilletAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Cook Rush.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: SkilletJoinOptions, auth?: SkilletAuthedClient) {
    if (!auth) return;

    let reclaimedFromBot = false;
    let returnedFromGrace = false;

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

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Kitchen Bell",
        message: `${auth.displayName} reclaimed their apron from Sous-Chef Bot!`,
        createdAt: new Date().toISOString(),
      });
    } else if (returnedFromGrace) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Kitchen Bell",
        message: `${auth.displayName} reconnected to the kitchen!`,
        createdAt: new Date().toISOString(),
      });
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as SkilletAuthedClient | undefined;
    if (!auth) return;

    if (auth.isSpectator) {
      this.spectators.delete(client.sessionId);
      this.broadcastPresence();
      return;
    }

    // Duplicate-tab safe guard
    if (this.userIdToClient.get(auth.userId) !== client) {
      return;
    }
    this.userIdToClient.delete(auth.userId);

    // Stop chef movement immediately on disconnect
    if (this.gameState.phase !== "FINISHED") {
      try {
        this.gameState = SkilletRushModule.applyAction(this.gameState, auth.userId, {
          type: "INPUT",
          moveX: 0,
          moveY: 0,
          holdingAction: false,
        }).state;
      } catch {
        // Ignore if not valid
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
        this.broadcast("game.chat", {
          id: `sys_${Date.now()}`,
          senderUserId: "system",
          senderName: "Kitchen Bell",
          message: `Sous-Chef Bot stepped in for ${auth.displayName} until they return!`,
          createdAt: new Date().toISOString(),
        });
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
    for (const timer of this.botTakeoverTimers.values()) {
      clearTimeout(timer);
    }
    this.botTakeoverTimers.clear();
    unregisterGameRoom(this.roomId);
  }

  private registerMessageHandlers() {
    this.onMessage("game.action", (client, raw) => {
      const isMoveInput =
        Boolean(raw && typeof raw === "object" && (raw as { type?: unknown }).type === "INPUT");
      if (!this.wsLimiter.allow(client.sessionId, isMoveInput ? "move" : "action")) {
        if (!isMoveInput) {
          client.send("game.error", { message: "Slow down a moment before sending more actions." });
        }
        return;
      }
      const auth = client.auth as SkilletAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = SkilletClientActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid kitchen action." });
        return;
      }

      const check = SkilletRushModule.validateAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      if (!check.valid) {
        if (parsed.data.type !== "INPUT") {
          client.send("game.error", { message: check.message });
        }
        return;
      }

      const res = SkilletRushModule.applyAction(
        this.gameState,
        auth.userId,
        parsed.data
      );
      this.gameState = res.state;

      // For discrete interactions/dashes/throws/shouts, broadcast immediately for snappy feel!
      if (parsed.data.type !== "INPUT" || res.events.length > 0) {
        this.broadcastStateAndEvents(res.events);
        this.handlePostStateChange();
      }
    });

    this.onMessage("game.chat", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) {
        client.send("game.error", { message: "Slow down a bit — chat rate limit reached." });
        return;
      }
      const auth = client.auth as SkilletAuthedClient | undefined;
      if (!auth || this.aborted) return;
      const parsed = ChatPayloadSchema.safeParse(raw);
      if (!parsed.success) return;

      const matchedQuick = parsed.data.isQuickChat
        ? SKILLET_QUICK_LINES.find((q) => q === parsed.data.message)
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

    this.onMessage("game.playAgain", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "table")) return;
      const auth = client.auth as SkilletAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;
      if (this.gameState.phase !== "FINISHED") return;

      const parsed = RematchPayloadSchema.safeParse(raw);
      const sameSeed = Boolean(parsed.success && parsed.data?.sameSeed);

      this.rematchVotes.set(auth.userId, sameSeed);
      this.broadcastRematchUpdate();

      const connectedHumans = Array.from(this.userIdToClient.keys());
      if (
        connectedHumans.length > 0 &&
        connectedHumans.every((uid) => this.rematchVotes.has(uid))
      ) {
        // If majority (or tie favoring sameSeed) requested Replay Same Kitchen, reuse the exact seed!
        let sameCount = 0;
        for (const uid of connectedHumans) {
          if (this.rematchVotes.get(uid)) sameCount += 1;
        }
        const replaySameSeed = sameCount > 0 && sameCount >= Math.ceil(connectedHumans.length / 2);
        this.restartMatch(replaySameSeed);
      }
    });
  }

  private startBotLoop() {
    this.botInterval = setInterval(() => {
      if (this.aborted || this.gameState.phase !== "SHIFT") return;
      if (this.userIdToClient.size === 0) return;

      const allEvents: SkilletEvent[] = [];
      let changed = false;

      for (const chef of this.gameState.chefs) {
        const isBot =
          this.botUserIds.has(chef.userId) ||
          this.botControlledHumans.has(chef.userId);
        if (!isBot) continue;

        const actions = computeSkilletBotActions(this.gameState, chef.userId);
        for (const act of actions) {
          const check = SkilletRushModule.validateAction(
            this.gameState,
            chef.userId,
            act
          );
          if (!check.valid) continue;
          const res = SkilletRushModule.applyAction(this.gameState, chef.userId, act);
          this.gameState = res.state;
          if (res.events.length > 0) allEvents.push(...res.events);
          changed = true;
        }
      }

      if (changed && allEvents.length > 0) {
        this.broadcastStateAndEvents(allEvents);
        this.handlePostStateChange();
      }
    }, BOT_INTERVAL_MS);
  }

  private restartMatch(sameSeed: boolean) {
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }

    this.rematchVotes.clear();
    this.persistedFinish = false;
    this.tickCounter = 0;
    this.matchStartedAt = Date.now();
    this.sessionId = `sr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const nextSeed = sameSeed
      ? this.gameState.seed
      : crypto.randomInt(1, 2_000_000_000);

    const nextConfig: Partial<SkilletConfig> = {
      ...this.initialConfig,
      seedOverride: sameSeed ? this.gameState.seed : undefined,
    };

    this.gameState = SkilletRushModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: p.avatarConfig,
      })),
      nextConfig,
      nextSeed
    );

    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    void this.persistInitialSession();

    this.broadcastRematchUpdate();
    this.broadcastStateAndEvents([]);
    this.broadcast("game.chat", {
      id: `sys_${Date.now()}`,
      senderUserId: "system",
      senderName: "Kitchen Bell",
      message: sameSeed
        ? `Rematch on the SAME Kitchen (${this.gameState.metrics.seedCode})! Beat your score!`
        : `Rolled a brand-new Random Kitchen (${this.gameState.metrics.seedCode} · ${this.gameState.metrics.cuisineLabel})!`,
      createdAt: new Date().toISOString(),
    });
  }

  private sendFullStateToClient(client: Client, auth: SkilletAuthedClient) {
    client.send("game.state", {
      ...kitchenView(SkilletRushModule.getPublicState(this.gameState), [],
        auth.isSpectator ? undefined : this.gameState.chefs.find(c => c.userId === auth.userId)?.team),
      privateState: auth.isSpectator
        ? null
        : SkilletRushModule.getPrivateState(this.gameState, auth.userId),
      isSpectator: auth.isSpectator,
      results: SkilletRushModule.getResults(this.gameState),
    });
    client.send("game.rematchUpdate", {
      votes: Array.from(this.rematchVotes.keys()),
      needed: Math.max(1, this.userIdToClient.size),
    });
  }

  private broadcastStateAndEvents(events: SkilletEvent[]) {
    const publicState = SkilletRushModule.getPublicState(this.gameState);
    const results = SkilletRushModule.getResults(this.gameState);
    for (const client of this.clients) {
      const auth = client.auth as SkilletAuthedClient | undefined;
      if (!auth) continue;
      client.send("game.state", {
        ...kitchenView(publicState, events,
          auth.isSpectator ? undefined : this.gameState.chefs.find(c => c.userId === auth.userId)?.team),
        privateState: auth.isSpectator
          ? null
          : SkilletRushModule.getPrivateState(this.gameState, auth.userId),
        isSpectator: auth.isSpectator,
        results,
      });
    }
  }

  private broadcastRematchUpdate() {
    this.broadcast("game.rematchUpdate", {
      votes: Array.from(this.rematchVotes.keys()),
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
          stateSnapshotJson: SkilletRushModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch {
      // Non-fatal persistence
    }
  }

  private async persistSnapshot() {
    try {
      const db = await getDb();
      await db
        .update(gameSessions)
        .set({
          stateSnapshotJson: SkilletRushModule.getPublicState(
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
      const results = SkilletRushModule.getResults(this.gameState);
      await db
        .update(gameSessions)
        .set({
          status: "FINISHED",
          endedAt: new Date(),
          stateSnapshotJson: SkilletRushModule.getPublicState(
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
            this.gameState.chefs.map((c) => [
              c.userId,
              {
                skilletWinnerTeam: this.gameState.outcome?.winnerTeam ?? null,
                coopStars: this.gameState.outcome?.coopStars ?? 0,
                dishesServed: c.dishesServed,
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
