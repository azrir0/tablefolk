import crypto from "node:crypto";
import type { CafeQueueStatusDTO } from "@tablefolk/shared";

/**
 * Lightweight, zero-DB in-memory server capacity guard & FIFO Café Waiting List.
 *
 * Keeps concurrent live Café + match players smoothly within the server's CPU/RAM
 * budget (default 45 on Render Free; override anytime via MAX_CONCURRENT_PLAYERS).
 *
 * Key guarantees:
 *  - Players already inside a Café (switching rooms/tabs) or reconnecting to an
 *    active match bypass the queue using a dedicated reconnect buffer (+10).
 *  - TV Display observers bypass the queue so Big Screen casting always works.
 *  - Queued guests poll every ~4s; stale tabs auto-expire after 20s so nobody
 *    blocks the line, and opening slots immediately promote position #1 with a
 *    25-second single-use admission pass.
 */

export const CAFE_QUEUE_REQUIRED_CODE = "CAFE_QUEUE_REQUIRED";

const DEFAULT_MAX_CONCURRENT_PLAYERS = 45;
const RECONNECT_BUFFER = 10;
const PASS_TTL_MS = 25_000;
const QUEUE_HEARTBEAT_TTL_MS = 20_000;

interface QueueEntry {
  userId: string;
  joinedAt: number;
  lastHeartbeat: number;
}

interface AdmissionPass {
  userId: string;
  token: string;
  issuedAt: number;
  expiresAt: number;
  bypassesSoftCap: boolean;
}

export class CafeCapacityQueue {
  private readonly activeConnectionsByUser = new Map<string, number>();
  private readonly waitingQueue: QueueEntry[] = [];
  private readonly passByUser = new Map<string, AdmissionPass>();
  private readonly passByToken = new Map<string, AdmissionPass>();
  private maxPlayersOverride: number | null = null;

  public getMaxPlayers(): number {
    if (this.maxPlayersOverride !== null) return this.maxPlayersOverride;
    const raw = Number(process.env.MAX_CONCURRENT_PLAYERS);
    if (Number.isFinite(raw) && raw >= 1) {
      return Math.min(1000, Math.floor(raw));
    }
    return DEFAULT_MAX_CONCURRENT_PLAYERS;
  }

  /** Test helper to override capacity dynamically */
  public setMaxPlayersForTesting(limit: number | null): void {
    this.maxPlayersOverride = limit;
  }

  public isUserInsideCafe(userId: string): boolean {
    return (this.activeConnectionsByUser.get(userId) ?? 0) > 0;
  }

  public getActivePlayerCount(): number {
    return this.activeConnectionsByUser.size;
  }

  public markUserEnteredCafe(userId: string, now = Date.now()): void {
    const prev = this.activeConnectionsByUser.get(userId) ?? 0;
    this.activeConnectionsByUser.set(userId, prev + 1);
    this.removeFromQueueInternal(userId);
    this.revokePassInternal(userId);
    this.prune(now);
  }

  public markUserLeftCafe(userId: string, now = Date.now()): void {
    const prev = this.activeConnectionsByUser.get(userId) ?? 0;
    if (prev <= 1) {
      this.activeConnectionsByUser.delete(userId);
    } else {
      this.activeConnectionsByUser.set(userId, prev - 1);
    }
    this.prune(now);
    this.promoteWaitingGuests(now);
  }

  public leaveQueue(userId: string, now = Date.now()): void {
    this.removeFromQueueInternal(userId);
    this.revokePassInternal(userId);
    this.prune(now);
    this.promoteWaitingGuests(now);
  }

  public getSnapshot(now = Date.now()): {
    activePlayers: number;
    maxPlayers: number;
    queueLength: number;
    pendingPasses: number;
  } {
    this.prune(now);
    this.promoteWaitingGuests(now);
    return {
      activePlayers: this.activeConnectionsByUser.size,
      maxPlayers: this.getMaxPlayers(),
      queueLength: this.waitingQueue.length,
      pendingPasses: this.countSoftCapPasses(),
    };
  }

  public requestEntry(
    userId: string,
    opts?: { isTvDisplay?: boolean; hasActiveMatch?: boolean },
    now = Date.now()
  ): CafeQueueStatusDTO {
    this.prune(now);
    this.promoteWaitingGuests(now);

    const maxPlayers = this.getMaxPlayers();
    const activePlayers = this.activeConnectionsByUser.size;

    // 1. TV Displays always bypass so Big-Screen casting works cleanly
    if (opts?.isTvDisplay) {
      const pass = this.issueOrRefreshPass(userId, true, now);
      return {
        status: "admitted",
        passToken: pass.token,
        passExpiresAt: pass.expiresAt,
        position: 0,
        queueLength: this.waitingQueue.length,
        activePlayers,
        maxPlayers,
        estimatedWaitSec: 0,
        bypassReason: "tv_display",
      };
    }

    // 2. Player already connected (switching cafés / private room) bypasses immediately
    if (this.isUserInsideCafe(userId)) {
      const pass = this.issueOrRefreshPass(userId, true, now);
      return {
        status: "admitted",
        passToken: pass.token,
        passExpiresAt: pass.expiresAt,
        position: 0,
        queueLength: this.waitingQueue.length,
        activePlayers,
        maxPlayers,
        estimatedWaitSec: 0,
        bypassReason: "already_inside",
      };
    }

    // 3. Reconnecting to an active ongoing match bypasses soft cap (up to +RECONNECT_BUFFER)
    if (opts?.hasActiveMatch && activePlayers < maxPlayers + RECONNECT_BUFFER) {
      this.removeFromQueueInternal(userId);
      const pass = this.issueOrRefreshPass(userId, true, now);
      return {
        status: "admitted",
        passToken: pass.token,
        passExpiresAt: pass.expiresAt,
        position: 0,
        queueLength: this.waitingQueue.length,
        activePlayers,
        maxPlayers,
        estimatedWaitSec: 0,
        bypassReason: "active_match",
      };
    }

    // 4. Already holds a valid promoted admission pass!
    const existingPass = this.passByUser.get(userId);
    if (existingPass && existingPass.expiresAt > now) {
      existingPass.expiresAt = now + PASS_TTL_MS;
      return {
        status: "admitted",
        passToken: existingPass.token,
        passExpiresAt: existingPass.expiresAt,
        position: 0,
        queueLength: this.waitingQueue.length,
        activePlayers,
        maxPlayers,
        estimatedWaitSec: 0,
        bypassReason: "capacity_available",
      };
    }

    // 5. Open capacity right now & nobody ahead in line -> admit immediately!
    const occupied = activePlayers + this.countSoftCapPasses();
    if (this.waitingQueue.length === 0 && occupied < maxPlayers) {
      const pass = this.issueOrRefreshPass(userId, false, now);
      return {
        status: "admitted",
        passToken: pass.token,
        passExpiresAt: pass.expiresAt,
        position: 0,
        queueLength: 0,
        activePlayers,
        maxPlayers,
        estimatedWaitSec: 0,
        bypassReason: "capacity_available",
      };
    }

    // 6. Otherwise place or heartbeat in FIFO waiting queue
    let idx = this.waitingQueue.findIndex((e) => e.userId === userId);
    if (idx >= 0) {
      this.waitingQueue[idx]!.lastHeartbeat = now;
    } else {
      this.waitingQueue.push({ userId, joinedAt: now, lastHeartbeat: now });
      idx = this.waitingQueue.length - 1;
    }

    // Re-check promotion in case this user is at position 0 and a slot is free
    this.promoteWaitingGuests(now);
    const promotedPass = this.passByUser.get(userId);
    if (promotedPass && promotedPass.expiresAt > now) {
      return {
        status: "admitted",
        passToken: promotedPass.token,
        passExpiresAt: promotedPass.expiresAt,
        position: 0,
        queueLength: this.waitingQueue.length,
        activePlayers,
        maxPlayers,
        estimatedWaitSec: 0,
        bypassReason: "capacity_available",
      };
    }

    const position = this.waitingQueue.findIndex((e) => e.userId === userId) + 1;
    // Rough friendly estimate (~25s per spot ahead, capped cleanly)
    const estimatedWaitSec = Math.min(600, Math.max(15, position * 25));

    return {
      status: "queued",
      position,
      queueLength: this.waitingQueue.length,
      activePlayers,
      maxPlayers,
      estimatedWaitSec,
    };
  }

  /**
   * Authoritative server check called in CafeRoom.onAuth before allowing WebSocket admission.
   */
  public verifyAndConsumeAdmission(
    userId: string,
    passToken?: string,
    opts?: { isTvDisplay?: boolean; hasActiveMatch?: boolean },
    now = Date.now()
  ): { allowed: boolean } {
    this.prune(now);
    this.promoteWaitingGuests(now);

    const maxPlayers = this.getMaxPlayers();
    const activePlayers = this.activeConnectionsByUser.size;

    if (opts?.isTvDisplay || this.isUserInsideCafe(userId)) {
      this.revokePassInternal(userId);
      return { allowed: true };
    }

    if (opts?.hasActiveMatch && activePlayers < maxPlayers + RECONNECT_BUFFER) {
      this.removeFromQueueInternal(userId);
      this.revokePassInternal(userId);
      return { allowed: true };
    }

    if (passToken) {
      const pass = this.passByToken.get(passToken);
      if (pass && pass.userId === userId && pass.expiresAt > now) {
        this.revokePassInternal(userId);
        this.removeFromQueueInternal(userId);
        return { allowed: true };
      }
    }

    // Direct WebSocket connect without pass is still allowed if capacity is open & no queue
    const occupied = activePlayers + this.countSoftCapPasses();
    if (this.waitingQueue.length === 0 && occupied < maxPlayers) {
      return { allowed: true };
    }

    return { allowed: false };
  }

  private countSoftCapPasses(): number {
    let count = 0;
    for (const p of this.passByUser.values()) {
      if (!p.bypassesSoftCap) count++;
    }
    return count;
  }

  private issueOrRefreshPass(
    userId: string,
    bypassesSoftCap: boolean,
    now: number
  ): AdmissionPass {
    const existing = this.passByUser.get(userId);
    if (existing && existing.expiresAt > now) {
      existing.expiresAt = now + PASS_TTL_MS;
      if (bypassesSoftCap) existing.bypassesSoftCap = true;
      return existing;
    }
    this.revokePassInternal(userId);
    const token = `qp_${crypto.randomBytes(12).toString("hex")}`;
    const pass: AdmissionPass = {
      userId,
      token,
      issuedAt: now,
      expiresAt: now + PASS_TTL_MS,
      bypassesSoftCap,
    };
    this.passByUser.set(userId, pass);
    this.passByToken.set(token, pass);
    return pass;
  }

  private removeFromQueueInternal(userId: string): void {
    const idx = this.waitingQueue.findIndex((e) => e.userId === userId);
    if (idx >= 0) this.waitingQueue.splice(idx, 1);
  }

  private revokePassInternal(userId: string): void {
    const existing = this.passByUser.get(userId);
    if (existing) {
      this.passByUser.delete(userId);
      this.passByToken.delete(existing.token);
    }
  }

  private prune(now: number): void {
    // Expire unclaimed passes
    for (const [uid, pass] of this.passByUser.entries()) {
      if (pass.expiresAt <= now) {
        this.passByUser.delete(uid);
        this.passByToken.delete(pass.token);
      }
    }
    // Expire abandoned waiting-list tabs
    for (let i = this.waitingQueue.length - 1; i >= 0; i--) {
      if (now - this.waitingQueue[i]!.lastHeartbeat > QUEUE_HEARTBEAT_TTL_MS) {
        this.waitingQueue.splice(i, 1);
      }
    }
  }

  private promoteWaitingGuests(now: number): void {
    const maxPlayers = this.getMaxPlayers();
    while (
      this.waitingQueue.length > 0 &&
      this.activeConnectionsByUser.size + this.countSoftCapPasses() < maxPlayers
    ) {
      const next = this.waitingQueue.shift()!;
      this.issueOrRefreshPass(next.userId, false, now);
    }
  }
}

export const cafeCapacityQueue = new CafeCapacityQueue();
