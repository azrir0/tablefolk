import crypto from "node:crypto";
import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { z } from "zod";
import { eq, gamePlayers, gameSessions, getDb } from "@tablefolk/db";
import { censorChatMessage } from "@tablefolk/shared";
import {
  SKETCH_MODE_PRESETS,
  SKETCH_QUICK_LINES,
  SKETCH_SPEED_META,
  SketchRelayActionSchema,
  SketchRelayModule,
  getMajorityThreshold,
  isDrawingRoundKind,
  pickSketchBotAction,
  type SketchRelayAction,
  type SketchRelayConfig,
  type SketchRelayEvent,
  type SketchRelayMode,
  type SketchRelayState,
  type SketchSpeed,
} from "@tablefolk/game-sketch-relay";
import { verifyAuthToken } from "../services/auth.js";
import { createWsRateLimiter } from "../middleware/wsRateLimit.js";
import { distributeMatchBeans } from "./roomRewards.js";
import {
  notifyCafeTableFinished,
  notifyCafeTableRestarted,
  registerGameRoom,
  unregisterGameRoom,
} from "../services/roomRegistry.js";

interface SketchRelayRoomCreateOptions {
  cafeRoomId: string;
  tableId: string;
  gameSlug: string;
  config: Partial<SketchRelayConfig> & {
    relayMode?: SketchRelayMode;
    sketchMode?: SketchRelayMode;
    tutorialMode?: boolean;
    isTutorial?: boolean;
  };
  players: Array<{
    userId: string;
    displayName: string;
    seatIndex: number;
    isBot: boolean;
  }>;
}

interface SketchJoinOptions {
  token?: string;
}

interface SketchAuthedClient {
  userId: string;
  displayName: string;
  isSpectator: boolean;
}

const ShowcaseAutoPayloadSchema = z.object({
  enabled: z.boolean(),
});

type TimerMode = "none" | "setup" | "fixed" | "dynamic_waiting" | "dynamic_sprint";

export class SketchRelayRoom extends Room {
  private cafeRoomId = "";
  private tableId = "";
  private gameSlug = "sketch-relay";
  private sessionId = "";
  private initialPlayers: SketchRelayRoomCreateOptions["players"] = [];
  private initialMode: SketchRelayMode = "telephone";
  private initialSpeed: SketchSpeed = "normal";
  private initialDynamicTimer = true;
  private isTutorialRoom = false;
  private gameState!: SketchRelayState;
  private botUserIds = new Set<string>();
  private botControlledHumans = new Set<string>();
  private botTakeoverTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private allowedUserIds = new Set<string>();
  private userIdToClient = new Map<string, Client>();
  private spectators = new Map<string, { userId: string; displayName: string }>();
  private rematchVotes = new Set<string>();
  private botShowcaseChecked = new Set<string>();

  private roundStartedAt = 0;
  private roundEndsAt = 0;
  private timerMode: TimerMode = "setup";
  private showcaseAutoAdvance = false;
  private showcaseAutoTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private emptyHumansTimer: ReturnType<typeof setTimeout> | null = null;
  private completedIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private persistedFinish = false;
  private aborted = false;
  private matchStartedAt = Date.now();
  private wsLimiter = createWsRateLimiter();

  async onCreate(options: SketchRelayRoomCreateOptions) {
    this.autoDispose = false;
    void this.setPrivate(true);
    this.matchStartedAt = Date.now();

    this.cafeRoomId = options.cafeRoomId;
    this.tableId = options.tableId;
    this.gameSlug = "sketch-relay";
    this.initialPlayers = options.players;

    const rawMode =
      options.config?.mode ?? options.config?.relayMode ?? options.config?.sketchMode;
    this.initialMode = rawMode && rawMode in SKETCH_MODE_PRESETS ? rawMode : "telephone";

    const rawSpeed = options.config?.speed;
    this.initialSpeed = rawSpeed && rawSpeed in SKETCH_SPEED_META ? rawSpeed : "normal";
    this.initialDynamicTimer = options.config?.dynamicTimer ?? true;
    this.isTutorialRoom = Boolean(
      options.config?.tutorialMode ||
        options.config?.isTutorial ||
        options.tableId?.startsWith("tutorial_")
    );
    this.sessionId = `sr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const humanUserIds: string[] = [];
    for (const p of options.players) {
      this.allowedUserIds.add(p.userId);
      if (p.isBot) this.botUserIds.add(p.userId);
      else humanUserIds.push(p.userId);
    }

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = SketchRelayModule.createInitialState(
      options.players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      {
        mode: this.initialMode,
        speed: this.initialSpeed,
        dynamicTimer: this.initialDynamicTimer,
        autoStart: Boolean(options.config?.autoStart),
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
    this.syncRoundClockForCurrentPhase();
    this.scheduleEmptyHumansAbort(25_000);

    this.setSimulationInterval(() => {
      if (this.aborted || this.gameState.phase === "FINISHED") return;
      if (this.userIdToClient.size === 0) return;

      if (this.roundEndsAt > 0 && Date.now() >= this.roundEndsAt) {
        const res = SketchRelayModule.onTurnTimeout(this.gameState);
        this.gameState = res.state;
        void this.persistSnapshot();
        this.handleEventsClockUpdate(res.events);
        this.broadcastStateAndEvents(res.events);
        this.handlePostStateChange();
      }
    }, 1000);

    this.registerMessageHandlers();
  }

  async onAuth(_client: Client, options: SketchJoinOptions): Promise<SketchAuthedClient> {
    if (!options?.token) {
      throw new Error("Authentication required to join Draw Chain.");
    }
    const verified = await verifyAuthToken(options.token);
    const isParticipant = this.allowedUserIds.has(verified.sub);
    return {
      userId: verified.sub,
      displayName: verified.displayName,
      isSpectator: !isParticipant,
    };
  }

  onJoin(client: Client, _options?: SketchJoinOptions, auth?: SketchAuthedClient) {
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
      this.syncRoundClockForCurrentPhase();
    }

    this.sendFullStateToClient(client, auth);
    this.broadcastPresence();

    if (reclaimedFromBot) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Draw Chain Studio",
        message: `${auth.displayName} rejoined and picked up their sketchbook!`,
        createdAt: new Date().toISOString(),
      });
    } else if (returnedFromGrace) {
      this.broadcast("game.chat", {
        id: `sys_${Date.now()}`,
        senderUserId: "system",
        senderName: "Draw Chain Studio",
        message: `${auth.displayName} reconnected to the studio!`,
        createdAt: new Date().toISOString(),
      });
    }

    if (!auth.isSpectator) {
      this.scheduleBotsIfNeeded();
    }
  }

  onLeave(client: Client) {
    this.wsLimiter.clearSession(client.sessionId);
    const auth = client.auth as SketchAuthedClient | undefined;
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
          senderName: "Draw Chain Studio",
          message: `Café Bot is sketching for ${auth.displayName} until they return.`,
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
      const auth = client.auth as SketchAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;

      const parsed = SketchRelayActionSchema.safeParse(raw);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message ?? "Invalid Draw Chain action.";
        client.send("game.error", { message: firstIssue });
        return;
      }

      let actionData: SketchRelayAction = parsed.data;
      if (actionData.type === "SUBMIT_TEXT") {
        const mod = censorChatMessage(actionData.text);
        if (mod.blocked) {
          client.send("game.error", {
            message: mod.reason ?? "Prompt or guess blocked due to prohibited language.",
          });
          return;
        }
        if (mod.wasCensored) {
          if (mod.censored.replace(/\*/g, "").trim().length === 0) {
            client.send("game.error", {
              message: "Please keep prompts and guesses friendly and appropriate.",
            });
            return;
          }
          actionData = { ...actionData, text: mod.censored };
        }
      }

      const check = SketchRelayModule.validateAction(this.gameState, auth.userId, actionData);
      if (!check.valid) {
        client.send("game.error", { message: check.message });
        return;
      }

      this.executeAction(auth.userId, actionData);
    });

    this.onMessage("game.showcaseAuto", (client, raw) => {
      if (!this.wsLimiter.allow(client.sessionId, "sync")) return;
      const auth = client.auth as SketchAuthedClient | undefined;
      if (!auth || auth.isSpectator || this.aborted) return;
      if (auth.userId !== this.gameState.hostUserId) {
        client.send("game.error", { message: "Only the studio host can toggle Auto-Advance." });
        return;
      }
      const parsed = ShowcaseAutoPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        client.send("game.error", { message: "Invalid Auto-Advance payload." });
        return;
      }
      this.showcaseAutoAdvance = parsed.data.enabled;
      this.rescheduleShowcaseAutoTimer();
      this.broadcastStateAndEvents([]);
    });

    this.onMessage("game.chat", (client, raw: { message?: string; quickIndex?: number }) => {
      if (!this.wsLimiter.allow(client.sessionId, "chat")) {
        client.send("game.error", { message: "Slow down a bit — chat rate limit reached." });
        return;
      }
      const auth = client.auth as SketchAuthedClient | undefined;
      if (!auth) return;

      let text = "";
      let isQuick = false;
      if (typeof raw?.quickIndex === "number") {
        text = SKETCH_QUICK_LINES[raw.quickIndex] ?? "";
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
      const auth = client.auth as SketchAuthedClient | undefined;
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

  private executeAction(playerId: string, action: SketchRelayAction) {
    const res = SketchRelayModule.applyAction(this.gameState, playerId, action);
    this.gameState = res.state;

    this.handleEventsClockUpdate(res.events);
    void this.persistSnapshot();
    this.broadcastStateAndEvents(res.events);
    this.handlePostStateChange();
  }

  private handleEventsClockUpdate(events: SketchRelayEvent[]) {
    for (const ev of events) {
      if (ev.type === "GAME_STARTED" || ev.type === "ROUND_ADVANCED") {
        this.syncRoundClockForCurrentPhase();
      } else if (ev.type === "DYNAMIC_TIMER_TRIGGERED") {
        const sprintMs = ev.sprintSec * 1000;
        const proposedEnd = Date.now() + sprintMs;
        this.roundEndsAt = this.roundEndsAt > 0 ? Math.min(this.roundEndsAt, proposedEnd) : proposedEnd;
        this.timerMode = "dynamic_sprint";
      } else if (ev.type === "SHOWCASE_STARTED") {
        this.roundEndsAt = 0;
        this.timerMode = "none";
        this.rescheduleShowcaseAutoTimer();
      } else if (ev.type === "SHOWCASE_NAVIGATED") {
        this.rescheduleShowcaseAutoTimer();
      } else if (ev.type === "GAME_FINISHED") {
        this.roundEndsAt = 0;
        this.timerMode = "none";
        this.clearShowcaseAutoTimer();
      }
    }
  }

  private syncRoundClockForCurrentPhase() {
    this.roundStartedAt = Date.now();
    if (this.gameState.phase === "SETUP") {
      // Generous setup window so host can explore all 5 presets comfortably
      this.roundEndsAt = Date.now() + 180_000;
      this.timerMode = "setup";
      return;
    }

    if (this.gameState.phase === "ROUND") {
      const plan = this.gameState.roundPlan[this.gameState.roundIndex];
      const baseSec = plan?.durationSec ?? 60;
      if (this.gameState.dynamicTimer) {
        if (this.gameState.dynamicTimerTriggered) {
          this.roundEndsAt = Date.now() + this.gameState.dynamicSprintSec * 1000;
          this.timerMode = "dynamic_sprint";
        } else {
          // Generous ceiling while waiting for majority to click DONE!
          const ceilingSec = Math.max(120, baseSec * 2);
          this.roundEndsAt = Date.now() + ceilingSec * 1000;
          this.timerMode = "dynamic_waiting";
        }
      } else {
        this.roundEndsAt = Date.now() + baseSec * 1000;
        this.timerMode = "fixed";
      }
      return;
    }

    this.roundEndsAt = 0;
    this.timerMode = "none";
  }

  private handlePostStateChange() {
    if (this.gameState.phase === "FINISHED") {
      if (this.botTimer) {
        clearTimeout(this.botTimer);
        this.botTimer = null;
      }
      this.clearShowcaseAutoTimer();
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

  private allActiveHumansSubmitted(): boolean {
    const pub = SketchRelayModule.getPublicState(this.gameState);
    const submitted = new Set(pub.submittedPlayerIds);
    for (const p of this.gameState.players) {
      if (!this.isBotControlled(p.userId) && !submitted.has(p.userId)) {
        return false;
      }
    }
    return true;
  }

  private findPendingBotId(): {
    botId: string;
    isReactionOnly: boolean;
    showcaseKey?: string;
  } | null {
    const pub = SketchRelayModule.getPublicState(this.gameState);

    if (this.gameState.phase === "SETUP") {
      if (this.isBotControlled(this.gameState.hostUserId)) {
        return { botId: this.gameState.hostUserId, isReactionOnly: false };
      }
      return null;
    }

    if (this.gameState.phase === "ROUND") {
      const humansDone = this.allActiveHumansSubmitted();
      const submittedCount = pub.submittedPlayerIds.length;
      const threshold = getMajorityThreshold(this.gameState.players.length);
      const elapsedMs = Date.now() - this.roundStartedAt;

      for (const p of this.gameState.players) {
        if (!this.isBotControlled(p.userId)) continue;
        const priv = SketchRelayModule.getPrivateState(this.gameState, p.userId);
        if (!priv.canSubmit) continue;

        // If a human is still drawing in Dynamic Timer mode, hold the majority-triggering bot
        // briefly (22s, or 35s in tutorial) so solo/small-group humans aren't rushed instantly!
        const wouldTriggerDynamic =
          this.gameState.dynamicTimer &&
          !this.gameState.dynamicTimerTriggered &&
          submittedCount + 1 >= threshold;
        const holdMs = this.isTutorialRoom ? 38_000 : 22_000;
        if (!humansDone && wouldTriggerDynamic && elapsedMs < holdMs) {
          continue;
        }
        return { botId: p.userId, isReactionOnly: false };
      }
      return null;
    }

    if (this.gameState.phase === "SHOWCASE") {
      const curBook = this.gameState.books[this.gameState.showcaseBookIndex];
      const curEntry = curBook?.entries[this.gameState.showcaseStepIndex];
      if (curBook && curEntry) {
        for (const p of this.gameState.players) {
          if (!this.isBotControlled(p.userId)) continue;
          if (curEntry.authorId === p.userId) continue;
          const showcaseKey = `${curBook.id}:${curEntry.id}:${p.userId}`;
          if (this.botShowcaseChecked.has(showcaseKey)) continue;
          const reacted = Object.values(curEntry.reactions).some((list) =>
            list.includes(p.userId)
          );
          if (!reacted) {
            return { botId: p.userId, isReactionOnly: true, showcaseKey };
          }
        }
      }

      if (this.isBotControlled(this.gameState.hostUserId)) {
        return { botId: this.gameState.hostUserId, isReactionOnly: false };
      }
    }

    return null;
  }

  private scheduleBotsIfNeeded() {
    if (this.aborted || this.gameState.phase === "FINISHED") return;
    if (this.botTimer) return;

    const candidate = this.findPendingBotId();
    if (!candidate) {
      // If a bot is waiting on the gentle majority hold while a human draws, re-check in 3s
      if (this.gameState.phase === "ROUND" && !this.allActiveHumansSubmitted()) {
        const hasAnyPendingBot = this.gameState.players.some(
          (p) =>
            this.isBotControlled(p.userId) &&
            SketchRelayModule.getPrivateState(this.gameState, p.userId).canSubmit
        );
        if (hasAnyPendingBot) {
          this.botTimer = setTimeout(() => {
            this.botTimer = null;
            this.scheduleBotsIfNeeded();
          }, 3000);
        }
      }
      return;
    }

    let delayMs = 900;
    if (this.gameState.phase === "ROUND") {
      if (this.allActiveHumansSubmitted()) {
        // Wrap up bot entries almost instantly once all humans clicked DONE!
        delayMs = 260 + Math.floor(Math.random() * 260);
      } else {
        const plan = this.gameState.roundPlan[this.gameState.roundIndex];
        const isDrawing = plan ? isDrawingRoundKind(plan.kind) : false;
        delayMs = isDrawing
          ? 2400 + Math.floor(Math.random() * 2600)
          : 1500 + Math.floor(Math.random() * 1800);
      }
    } else if (this.gameState.phase === "SHOWCASE") {
      delayMs = candidate.isReactionOnly
        ? 1100 + Math.floor(Math.random() * 1400)
        : 4500;
    }

    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.aborted || this.gameState.phase === "FINISHED") return;

      const next = this.findPendingBotId();
      if (!next) {
        this.scheduleBotsIfNeeded();
        return;
      }

      if (next.showcaseKey) {
        this.botShowcaseChecked.add(next.showcaseKey);
      }

      const pub = SketchRelayModule.getPublicState(this.gameState);
      const priv = SketchRelayModule.getPrivateState(this.gameState, next.botId);
      const action = pickSketchBotAction(
        pub,
        priv,
        next.botId,
        crypto.randomInt(1, 2_000_000_000)
      );

      if (!action) {
        this.scheduleBotsIfNeeded();
        return;
      }
      // Don't let non-host bots (or reaction pass of bot-host) advance showcase early;
      // reschedule so remaining bots react and then bot-host advances cleanly!
      if (next.isReactionOnly && action.type !== "TOGGLE_REACTION") {
        this.scheduleBotsIfNeeded();
        return;
      }

      const check = SketchRelayModule.validateAction(this.gameState, next.botId, action);
      if (check.valid) {
        this.executeAction(next.botId, action);
      } else {
        this.scheduleBotsIfNeeded();
      }
    }, delayMs);
  }

  private clearShowcaseAutoTimer() {
    if (this.showcaseAutoTimer) {
      clearTimeout(this.showcaseAutoTimer);
      this.showcaseAutoTimer = null;
    }
  }

  private rescheduleShowcaseAutoTimer() {
    this.clearShowcaseAutoTimer();
    if (!this.showcaseAutoAdvance || this.gameState.phase !== "SHOWCASE" || this.aborted) {
      return;
    }
    const intervalMs = this.gameState.mode === "animation" ? 8500 : 5500;
    this.showcaseAutoTimer = setTimeout(() => {
      this.showcaseAutoTimer = null;
      if (!this.showcaseAutoAdvance || this.gameState.phase !== "SHOWCASE" || this.aborted) {
        return;
      }
      const check = SketchRelayModule.validateAction(
        this.gameState,
        this.gameState.hostUserId,
        { type: "SHOWCASE_NEXT" }
      );
      if (check.valid) {
        this.executeAction(this.gameState.hostUserId, { type: "SHOWCASE_NEXT" });
      }
    }, intervalMs);
  }

  private restartMatch() {
    if (this.completedIdleTimer) {
      clearTimeout(this.completedIdleTimer);
      this.completedIdleTimer = null;
    }
    this.clearShowcaseAutoTimer();
    this.showcaseAutoAdvance = false;
    this.rematchVotes.clear();
    this.botShowcaseChecked.clear();
    this.persistedFinish = false;
    this.matchStartedAt = Date.now();
    this.sessionId = `sr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

    const rngSeed = crypto.randomInt(1, 2_000_000_000);
    this.gameState = SketchRelayModule.createInitialState(
      this.initialPlayers.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
      })),
      {
        mode: this.gameState.mode,
        speed: this.gameState.speed,
        dynamicTimer: this.gameState.dynamicTimer,
        autoStart: false,
      },
      rngSeed
    );

    void this.persistInitialSession();
    notifyCafeTableRestarted(this.cafeRoomId, this.tableId, this.roomId);
    this.syncRoundClockForCurrentPhase();
    this.broadcast("game.rematchUpdate", {
      votes: [],
      needed: Math.max(1, this.userIdToClient.size),
    });
    this.broadcastStateAndEvents([]);
    this.scheduleBotsIfNeeded();
  }

  private sendFullStateToClient(client: Client, auth: SketchAuthedClient) {
    const publicState = SketchRelayModule.getPublicState(this.gameState);
    const privateState = auth.isSpectator
      ? null
      : SketchRelayModule.getPrivateState(this.gameState, auth.userId);

    client.send("game.state", {
      publicState,
      privateState,
      turnEndsAt: this.roundEndsAt,
      timerMode: this.timerMode,
      showcaseAutoAdvance: this.showcaseAutoAdvance,
      isSpectator: auth.isSpectator,
      botControlledUserIds: Array.from(this.botControlledHumans),
      results: SketchRelayModule.getResults(this.gameState),
    });
  }

  private broadcastStateAndEvents(events: SketchRelayEvent[]) {
    const publicState = SketchRelayModule.getPublicState(this.gameState);
    const results = SketchRelayModule.getResults(this.gameState);
    const botControlledUserIds = Array.from(this.botControlledHumans);

    for (const client of this.clients) {
      const auth = client.auth as SketchAuthedClient | undefined;
      if (!auth) continue;
      const privateState = auth.isSpectator
        ? null
        : SketchRelayModule.getPrivateState(this.gameState, auth.userId);
      client.send("game.state", {
        publicState,
        privateState,
        turnEndsAt: this.roundEndsAt,
        timerMode: this.timerMode,
        showcaseAutoAdvance: this.showcaseAutoAdvance,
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
    if (this.showcaseAutoTimer) clearTimeout(this.showcaseAutoTimer);
    if (this.emptyHumansTimer) clearTimeout(this.emptyHumansTimer);
    if (this.completedIdleTimer) clearTimeout(this.completedIdleTimer);
    for (const t of this.botTakeoverTimers.values()) clearTimeout(t);
    this.botTimer = null;
    this.showcaseAutoTimer = null;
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
            speed: this.gameState.speed,
            dynamicTimer: this.gameState.dynamicTimer,
            isTutorial: this.isTutorialRoom,
            tutorialMode: this.isTutorialRoom,
          },
          stateSnapshotJson: this.gameState as unknown as Record<string, unknown>,
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error("[SketchRelayRoom] persistInitialSession error:", err);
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
      console.error("[SketchRelayRoom] persistSnapshot error:", err);
    }
  }

  private async persistFinalResults() {
    try {
      const db = await getDb();
      const results = SketchRelayModule.getResults(this.gameState);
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
        const awardWinnerIds = new Set(this.gameState.awards.map((a) => a.winnerId));
        await distributeMatchBeans({
          sessionId: this.sessionId,
          gameSlug: this.gameSlug,
          cafeRoomId: this.cafeRoomId,
          isTutorial: this.isTutorialRoom,
          matchStartedAt: this.matchStartedAt,
          players: results.players,
          botUserIds: this.botUserIds,
          userIdToClient: this.userIdToClient,
          matchFeatsByUser: Object.fromEntries(
            this.gameState.players.map((sp) => [
              sp.userId,
              {
                hasAward: awardWinnerIds.has(sp.userId),
                reactionsReceived: sp.reactionsReceived,
                totalStrokesDrawn: sp.totalStrokesDrawn,
              },
            ])
          ),
        });
      }
    } catch (err) {
      console.error("[SketchRelayRoom] persistFinalResults error:", err);
    }
  }
}
