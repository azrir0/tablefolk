import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage, type AvatarConfig } from "@tablefolk/shared";
import {
  NIGHT_TRIAL_ROLES,
  NightTrialActionSchema,
  NightTrialModule,
  buildNightTrialBotPlan,
  type NightTrialAction,
  type NightTrialChatChannel,
  type NightTrialChatEntry,
  type NightTrialConfig,
  type NightTrialEvent,
  type NightTrialMode,
  type NightTrialState,
} from "@tablefolk/game-night-trial";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface NightTrialRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<NightTrialConfig> & {
    nightTrialMode?: NightTrialMode;
    discussionSeconds?: number;
    nightSeconds?: number;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
    avatarConfig?: AvatarConfig;
  }>;
}

interface NightTrialJoinOptions {
  token?: string;
}

interface NightTrialAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

export class NightTrialRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "night-trial";
  private sessionId = "";
  private initialPlayers: NightTrialRoomCreateOptions["players"] = [];
  private initialMode: NightTrialMode = "classic";
  private discussionSeconds = 30;
  private nightSeconds = 28;
  private isTutorial = false;

  private gameState!: NightTrialState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private botSpokenKey = new Set<string>();

  private phaseEndsAt = 0;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: NightTrialRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "night-trial";
    this.initialPlayers = options.players;
    this.initialMode =
      (options.config?.mode ?? options.config?.nightTrialMode) === "chaos" &&
      options.players.length >= 6
        ? "chaos"
        : "classic";
    this.discussionSeconds = options.config?.discussionSeconds ?? 30;
    this.nightSeconds = options.config?.nightSeconds ?? 28;
    this.isTutorial = Boolean(
      options.config?.isTutorial || options.tableId?.startsWith("tutorial_")
    );
    this.sessionId = `nt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = NightTrialModule.createInitialState(
      options.players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: p.avatarConfig,
      })),
      {
        mode: this.initialMode,
        discussionSeconds: this.discussionSeconds,
        nightSeconds: this.nightSeconds,
        isTutorial: this.isTutorial,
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
    this.resetPhaseClock();
    this.scheduleEmptyHumansAbort(25_000);

    this.setSimulationInterval(() => {
      if (this.aborted || this.gameState.phase === "FINISHED") return;
      if (this.userIdToClient.size === 0) return;
      if (Date.now() >= this.phaseEndsAt) {
        const res = NightTrialModule.onTurnTimeout(this.gameState);
        this.gameState = res.state;
        void this.persistSnapshot();
        if (this.gameState.phase !== "FINISHED") {
          this.resetPhaseClock();
        }
        this.broadcastStateAndEvents(res.events);
        this.handlePostStateChange();
      }
    }, 500);

    this.registerMessageHandlers();
  }

  async onAuth(_client: Client, options: NightTrialJoinOptions): Promise<NightTrialAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Night Trial.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: NightTrialJoinOptions, auth?: NightTrialAuthedClient) {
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
      this.resetPhaseClock();
    }

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.emitSystemChat(
        "square",
        `${auth.displayName} rejoined and took back their seat from the Café Bot!`
      );
    } else if (returnedFromGrace) {
      this.emitSystemChat("square", `${auth.displayName} reconnected to the Square!`);
    }

    if (!auth.isSpectator) {
      this.scheduleBotsIfNeeded();
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as NightTrialAuthedClient | undefined;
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
      const graceMs = 10_000;
      const timer = setTimeout(() => {
        this.botTakeoverTimers.delete(auth.userId);
        if (this.aborted || this.gameState.phase === "FINISHED") return;
        if (this.userIdToClient.has(auth.userId)) return;
        this.botControlledHumans.add(auth.userId);
        this.broadcastPresence();
        this.emitSystemChat(
          "square",
          `Café Bot is stepping in for ${auth.displayName} until they return.`
        );
        this.scheduleBotsIfNeeded();
      }, graceMs);
      this.botTakeoverTimers.set(auth.userId, timer);
    }

    if (this.userIdToClient.size === 0 && !this.aborted) {
      this.scheduleEmptyHumansAbort(this.gameState.phase === "FINISHED" ? 4_000 : 120_000);
    }
    this.broadcastPresence();
  }

  onDispose() {
    this.clearAllTimers();
    this.wsLimiter.dispose();
    unregisterGameRoom(this.roomId);
  }

  private registerMessageHandlers() {
    this.onMessage("game.action", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "action")) return;
      const auth = client.auth as NightTrialAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;

      const parsed = NightTrialActionSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid Night Trial action." });
        return;
      }

      this.executeAction(auth.userId, parsed.data, client);
    });

    this.onMessage(
      "game.chat",
      (client, raw: { message?: string; channel?: NightTrialChatChannel }) => {
        if (!this.wsLimiter.allow(client.sessionId, "chat")) {
          client.send("game.error", { message: "Slow down a bit — chat rate limit reached." });
          return;
        }
        const auth = client.auth as NightTrialAuthedClient | undefined;
        if (!auth || auth.isSpectator) return;

        const player = this.gameState.players.find((p) => p.userId === auth.userId);
        if (!player) return;

        const rawText = typeof raw?.message === "string" ? raw.message.trim().slice(0, 220) : "";
        if (!rawText) return;

        const mod = censorChatMessage(rawText);
        if (mod.blocked) {
          client.send("game.error", {
            message: mod.reason || "Message blocked by family-friendly chat filter.",
          });
          return;
        }
        const clean = mod.censored.trim();
        if (!clean) return;

        const requestedChannel: NightTrialChatChannel =
          raw?.channel === "syndicate" ||
          raw?.channel === "jail" ||
          raw?.channel === "ghost"
            ? raw.channel
            : "square";

        // Enforce strict server-side channel isolation!
        if (!player.alive) {
          if (this.gameState.phase === "FINISHED") {
            this.deliverChat("square", player.userId, player.displayName, clean);
          } else {
            this.deliverChat("ghost", player.userId, player.displayName, clean);
          }
          return;
        }

        if (requestedChannel === "ghost") {
          client.send("game.error", { message: "Only eliminated players can speak in Ghost Lounge." });
          return;
        }

        if (requestedChannel === "syndicate") {
          if (player.faction !== "syndicate" || this.gameState.phase !== "NIGHT") {
            client.send("game.error", {
              message: "Syndicate chat is only open to Syndicate members at Night.",
            });
            return;
          }
          if (this.gameState.jailedUserId === player.userId) {
            client.send("game.error", { message: "You are detained in the Warden's cell tonight!" });
            return;
          }
          this.deliverChat("syndicate", player.userId, player.displayName, clean);
          return;
        }

        if (requestedChannel === "jail") {
          const isWarden =
            this.gameState.phase === "NIGHT" &&
            this.gameState.jailerUserId === player.userId &&
            Boolean(this.gameState.jailedUserId);
          const isPrisoner =
            this.gameState.phase === "NIGHT" && this.gameState.jailedUserId === player.userId;
          if (!isWarden && !isPrisoner) {
            client.send("game.error", { message: "Lantern Cell chat is only open during Night detention." });
            return;
          }
          this.deliverChat(
            "jail",
            isWarden ? "warden_anonymous" : player.userId,
            isWarden ? "🗝️ Warden" : player.displayName,
            clean
          );
          return;
        }

        // Public Square Chat rules
        if (this.gameState.phase === "NIGHT") {
          client.send("game.error", {
            message: "The Square sleeps at Night — wait for Dawn (or use Syndicate / Cell chat).",
          });
          return;
        }

        if (
          (this.gameState.phase === "TRIAL_DEFENSE" || this.gameState.phase === "LAST_WORDS") &&
          this.gameState.activeTrial?.accusedId !== player.userId
        ) {
          client.send("game.error", {
            message: "Hold quiet — only the accused may speak from the Trial Stand!",
          });
          return;
        }

        const isHushed = player.hushedUntilEndOfDay === this.gameState.dayNumber;
        if (isHushed) {
          if (
            (this.gameState.phase === "TRIAL_DEFENSE" || this.gameState.phase === "LAST_WORDS") &&
            this.gameState.activeTrial?.accusedId === player.userId
          ) {
            this.deliverChat("square", player.userId, player.displayName, "... (hushed!)");
            return;
          }
          client.send("game.error", {
            message: "You were hushed last night and cannot speak in the Square today!",
          });
          return;
        }

        this.deliverChat("square", player.userId, player.displayName, clean);
      }
    );

    this.onMessage("game.postCasebook", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) return;
      const auth = client.auth as NightTrialAuthedClient | undefined;
      if (!auth || auth.isSpectator) return;

      const player = this.gameState.players.find((p) => p.userId === auth.userId);
      if (!player || !player.alive) return;
      if (this.gameState.phase === "NIGHT") {
        client.send("game.error", { message: "Post your Casebook during Day or Trial Defense." });
        return;
      }
      if (
        (this.gameState.phase === "TRIAL_DEFENSE" || this.gameState.phase === "LAST_WORDS") &&
        this.gameState.activeTrial?.accusedId !== player.userId
      ) {
        client.send("game.error", { message: "Wait until after the defense to post your Casebook." });
        return;
      }
      if (player.hushedUntilEndOfDay === this.gameState.dayNumber) {
        client.send("game.error", { message: "You are hushed today and cannot post your Casebook." });
        return;
      }

      const parts = [
        ...player.casebookLines,
        ...(player.customNote ? [`Note: ${player.customNote}`] : []),
      ];
      if (parts.length === 0) {
        client.send("game.error", { message: "Your Casebook is empty — add a note first!" });
        return;
      }

      const summary = `📒 Casebook: ${parts.slice(-5).join(" | ")}`.slice(0, 220);
      this.deliverChat("square", player.userId, player.displayName, summary);
    });

    this.onMessage("game.rematch", (client) => {
      if (!this.wsLimiter.allow(client.sessionId, "action")) return;
      const auth = client.auth as NightTrialAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.gameState.phase !== "FINISHED") return;

      this.rematchVotes.add(auth.userId);
      const connectedHumans = Array.from(this.userIdToClient.keys());
      const needed = Math.max(1, connectedHumans.length);
      this.broadcast("game.rematchUpdate", {
        votes: Array.from(this.rematchVotes),
        needed,
      });

      if (this.rematchVotes.size >= needed) {
        this.restartMatch();
      }
    });
  }

  private executeAction(actorId: string, action: NightTrialAction, errorClient?: Client) {
    const check = NightTrialModule.validateAction(this.gameState, actorId, action);
    if (!check.valid) {
      errorClient?.send("game.error", { message: check.message });
      return;
    }

    const prevPhase = this.gameState.phase;
    const prevDay = this.gameState.dayNumber;
    const res = NightTrialModule.applyAction(this.gameState, actorId, action);
    this.gameState = res.state;

    if (this.gameState.phase !== prevPhase || this.gameState.dayNumber !== prevDay) {
      if (this.gameState.phase !== "FINISHED") {
        this.resetPhaseClock();
      }
    }

    void this.persistSnapshot();
    this.broadcastStateAndEvents(res.events);
    this.handlePostStateChange();
  }

  private deliverChat(
    channel: NightTrialChatChannel,
    senderUserId: string,
    senderName: string,
    message: string,
    isSystem = false
  ) {
    const entry: NightTrialChatEntry = {
      id: `ntc_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
      channel,
      senderUserId,
      senderName,
      message,
      day: this.gameState.dayNumber,
      phase: this.gameState.phase,
      isSystem,
      createdAt: new Date().toISOString(),
    };

    if (channel === "square") {
      this.broadcast("game.chat", entry);
      return;
    }

    if (channel === "syndicate") {
      for (const p of this.gameState.players) {
        if (p.faction === "syndicate" && p.alive) {
          this.userIdToClient.get(p.userId)?.send("game.chat", entry);
        }
      }
      return;
    }

    if (channel === "jail") {
      if (this.gameState.jailerUserId) {
        this.userIdToClient.get(this.gameState.jailerUserId)?.send("game.chat", entry);
      }
      if (this.gameState.jailedUserId) {
        this.userIdToClient.get(this.gameState.jailedUserId)?.send("game.chat", entry);
      }
      return;
    }

    if (channel === "ghost") {
      for (const p of this.gameState.players) {
        if (!p.alive) {
          this.userIdToClient.get(p.userId)?.send("game.chat", entry);
        }
      }
    }
  }

  private emitSystemChat(channel: NightTrialChatChannel, message: string) {
    this.deliverChat(channel, "system", "Square Bell", message, true);
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "FINISHED") {
      if (!this.persistedFinish) {
        this.persistedFinish = true;
        void this.persistFinalResults();
        notifyCafeTableFinished(this.cafeRoomId, this.tableId);
      }
      this.scheduleCompletedIdleDispose();
      return;
    }
    this.scheduleBotsIfNeeded();
  }

  private isBotControlled(userId: string): boolean {
    return this.botUserIds.has(userId) || this.botControlledHumans.has(userId);
  }

  private scheduleBotsIfNeeded() {
    if (this.aborted || this.gameState.phase === "FINISHED") return;
    if (this.botTimer) clearTimeout(this.botTimer);

    const delayMs =
      this.gameState.phase === "ROLE_REVEAL" ||
      this.gameState.phase === "DAWN_REVEAL" ||
      this.gameState.phase === "EXILE_REVEAL"
        ? 1100
        : this.gameState.phase === "DISCUSSION"
          ? 2400
          : 1200;

    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.aborted || this.gameState.phase === "FINISHED") return;

      const phaseAtStart = this.gameState.phase;
      const dayAtStart = this.gameState.dayNumber;
      let anyActionApplied = false;

      for (const p of this.gameState.players) {
        if (this.gameState.phase !== phaseAtStart || this.gameState.dayNumber !== dayAtStart) {
          break;
        }
        if (!this.isBotControlled(p.userId)) continue;

        const plan = buildNightTrialBotPlan(this.gameState, p.userId);
        if (plan.chatMessage) {
          const speakKey = `${dayAtStart}:${phaseAtStart}:${p.userId}`;
          if (!this.botSpokenKey.has(speakKey)) {
            this.botSpokenKey.add(speakKey);
            this.deliverChat(
              plan.chatMessage.channel,
              p.userId,
              p.displayName,
              plan.chatMessage.text
            );
          }
        }

        for (const act of plan.actions) {
          if (this.gameState.phase !== phaseAtStart || this.gameState.dayNumber !== dayAtStart) {
            break;
          }
          const check = NightTrialModule.validateAction(this.gameState, p.userId, act);
          if (check.valid) {
            const res = NightTrialModule.applyAction(this.gameState, p.userId, act);
            this.gameState = res.state;
            anyActionApplied = true;
            if (this.gameState.phase !== phaseAtStart || this.gameState.dayNumber !== dayAtStart) {
              if (this.gameState.phase !== "FINISHED") {
                this.resetPhaseClock();
              }
              void this.persistSnapshot();
              this.broadcastStateAndEvents(res.events);
              this.handlePostStateChange();
              return;
            }
          }
        }
      }

      if (anyActionApplied) {
        void this.persistSnapshot();
        this.broadcastStateAndEvents([]);
        this.handlePostStateChange();
      }
    }, delayMs);
  }

  private restartMatch() {
    this.rematchVotes.clear();
    this.botSpokenKey.clear();
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `nt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = NightTrialModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: p.avatarConfig,
      })),
      {
        mode: this.initialMode,
        discussionSeconds: this.discussionSeconds,
        nightSeconds: this.nightSeconds,
        isTutorial: this.isTutorial,
      },
      rngSeed
    );

    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }

    void this.persistInitialSession();
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    this.resetPhaseClock();
    this.broadcastStateAndEvents([]);
    this.broadcast("game.rematchUpdate", { votes: [], needed: Math.max(1, this.userIdToClient.size) });
    this.scheduleBotsIfNeeded();
  }

  private resetPhaseClock() {
    this.phaseEndsAt = Date.now() + Math.max(3, this.gameState.phaseDurationSec) * 1000;
  }

  private sendFullStateToClient(client: Client, auth: NightTrialAuthedClient) {
    const publicState = NightTrialModule.getPublicState(this.gameState);
    const privateState = auth.isSpectator
      ? null
      : NightTrialModule.getPrivateState(this.gameState, auth.userId);
    const results = NightTrialModule.getResults(this.gameState);

    client.send("game.state", {
      publicState,
      privateState,
      results,
      phaseEndsAt: this.phaseEndsAt,
      isSpectator: auth.isSpectator,
      botUserIds: Array.from(this.botUserIds),
      botControlledUserIds: Array.from(this.botControlledHumans),
    });
  }

  private broadcastStateAndEvents(events: NightTrialEvent[]) {
    const publicState = NightTrialModule.getPublicState(this.gameState);
    const results = NightTrialModule.getResults(this.gameState);

    for (const client of this.clients) {
      const auth = client.auth as NightTrialAuthedClient | undefined;
      if (!auth) continue;
      const privateState = auth.isSpectator
        ? null
        : NightTrialModule.getPrivateState(this.gameState, auth.userId);

      client.send("game.state", {
        publicState,
        privateState,
        results,
        phaseEndsAt: this.phaseEndsAt,
        isSpectator: auth.isSpectator,
        botUserIds: Array.from(this.botUserIds),
        botControlledUserIds: Array.from(this.botControlledHumans),
      });

      if (events.length > 0) {
        client.send("game.events", { events });
      }
    }
  }

  private broadcastPresence() {
    this.broadcast("game.presence", {
      connectedUserIds: Array.from(this.userIdToClient.keys()),
      botUserIds: Array.from(this.botUserIds),
      botControlledUserIds: Array.from(this.botControlledHumans),
      spectatorCount: this.spectators.size,
    });
  }

  private scheduleEmptyHumansAbort(ms: number) {
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    this.emptyHumansTimer = setTimeout(() => {
      if (this.userIdToClient.size === 0 && !this.aborted) {
        this.abortAbandonedGame();
      }
    }, ms);
  }

  private scheduleCompletedIdleDispose() {
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    this.completedIdleTimer = setTimeout(() => {
      if (!this.aborted) {
        this.aborted = true;
        void this.disconnect();
      }
    }, 10 * 60 * 1000);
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
            mode: this.initialMode,
            discussionSeconds: this.discussionSeconds,
            nightSeconds: this.nightSeconds,
            isTutorial: this.isTutorial,
          },
          stateSnapshotJson: NightTrialModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error("[NightTrialRoom] persistInitialSession error:", err);
    }
  }

  private async persistSnapshot() {
    try {
      const db = await getDb();
      await db
        .update(gameSessions)
        .set({
          stateSnapshotJson: NightTrialModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
        })
        .where(eq(gameSessions.id, this.sessionId));
    } catch (err) {
      console.error("[NightTrialRoom] persistSnapshot error:", err);
    }
  }

  private async persistFinalResults() {
    try {
      const db = await getDb();
      const results = NightTrialModule.getResults(this.gameState);
      await db
        .update(gameSessions)
        .set({
          status: "FINISHED",
          stateSnapshotJson: NightTrialModule.getPublicState(
            this.gameState
          ) as unknown as Record<string, unknown>,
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
                cluesFound: sp.stats.cluesFound,
                savesMade: sp.stats.savesMade,
                eliminationsCaused: sp.stats.eliminationsCaused,
                correctAccusations: sp.stats.correctAccusations,
                tricksterExiled: sp.stats.tricksterExiled,
                roleLabel: NIGHT_TRIAL_ROLES[sp.role].name,
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[NightTrialRoom] persistFinalResults error:", err);
    }
  }
}
