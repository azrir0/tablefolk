/**
 * Lightweight, memory-safe per-session sliding-window rate limiter for Colyseus WebSocket rooms.
 * Prevents malicious or buggy clients from flooding movement, actions, chat, emotes,
 * table/room creation, board markers, or WebRTC signaling messages.
 */

export type WsRateBucket =
  | "move"
  | "action"
  | "chat"
  | "emote"
  | "table"
  | "voice"
  | "sync"
  | "marker";

export interface WsBucketLimit {
  /** Sliding window length in milliseconds */
  windowMs: number;
  /** Maximum allowed messages per session inside the sliding window */
  maxRequests: number;
}

export interface WsRateCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface WsRateLimiterOptions {
  /** Hard cap on tracked sessions per room instance to prevent memory exhaustion */
  maxSessions?: number;
  /** Background stale-session sweep cadence in ms (0 disables periodic sweep) */
  sweepIntervalMs?: number;
}

export interface WsRateLimiter {
  /** Returns true if the message is within quota (and records it), false if rate-limited. */
  allow(sessionId: string, bucket: WsRateBucket, now?: number): boolean;
  /** Detailed quota check returning remaining count and retry delay in ms. */
  check(sessionId: string, bucket: WsRateBucket, now?: number): WsRateCheckResult;
  /** Remove all rate-limit tracking for a session (call in room.onLeave). */
  clearSession(sessionId: string): void;
  /** Stop background sweep timer and clear all state (call in room.onDispose). */
  dispose(): void;
  /** Number of currently tracked sessions (useful for diagnostics and tests). */
  readonly sessionCount: number;
}

export const DEFAULT_WS_RATE_LIMITS: Readonly<Record<WsRateBucket, WsBucketLimit>> = {
  move: { windowMs: 1_000, maxRequests: 35 },
  action: { windowMs: 1_000, maxRequests: 20 },
  chat: { windowMs: 5_000, maxRequests: 5 },
  emote: { windowMs: 5_000, maxRequests: 8 },
  table: { windowMs: 5_000, maxRequests: 12 },
  voice: { windowMs: 5_000, maxRequests: 40 },
  sync: { windowMs: 5_000, maxRequests: 8 },
  marker: { windowMs: 5_000, maxRequests: 12 },
};

type SessionBuckets = Partial<Record<WsRateBucket, number[]>>;

export function createWsRateLimiter(
  overrides?: Partial<Record<WsRateBucket, WsBucketLimit>>,
  options?: WsRateLimiterOptions
): WsRateLimiter {
  const limits: Record<WsRateBucket, WsBucketLimit> = {
    ...DEFAULT_WS_RATE_LIMITS,
    ...overrides,
  };
  const maxSessions = Math.max(16, options?.maxSessions ?? 512);
  const sweepIntervalMs = options?.sweepIntervalMs ?? 60_000;

  const sessions = new Map<string, SessionBuckets>();

  const pruneSession = (buckets: SessionBuckets, now: number): boolean => {
    let hasActive = false;
    for (const key of Object.keys(buckets) as WsRateBucket[]) {
      const timestamps = buckets[key];
      if (!timestamps || timestamps.length === 0) {
        delete buckets[key];
        continue;
      }
      const cutoff = now - limits[key].windowMs;
      let firstValid = 0;
      while (firstValid < timestamps.length && timestamps[firstValid]! <= cutoff) {
        firstValid += 1;
      }
      if (firstValid > 0) {
        timestamps.splice(0, firstValid);
      }
      if (timestamps.length === 0) {
        delete buckets[key];
      } else {
        hasActive = true;
      }
    }
    return hasActive;
  };

  const sweepExpired = (now: number) => {
    for (const [sid, buckets] of sessions.entries()) {
      if (!pruneSession(buckets, now)) {
        sessions.delete(sid);
      }
    }
  };

  let timer: ReturnType<typeof setInterval> | null = null;
  if (sweepIntervalMs > 0) {
    timer = setInterval(() => {
      sweepExpired(Date.now());
    }, sweepIntervalMs);
    timer.unref?.();
  }

  const check = (
    sessionId: string,
    bucket: WsRateBucket,
    now = Date.now()
  ): WsRateCheckResult => {
    const rule = limits[bucket];
    let sessionBuckets = sessions.get(sessionId);

    if (!sessionBuckets) {
      if (sessions.size >= maxSessions) {
        sweepExpired(now);
        if (sessions.size >= maxSessions) {
          const oldestKey = sessions.keys().next().value;
          if (oldestKey !== undefined) {
            sessions.delete(oldestKey);
          }
        }
      }
      sessionBuckets = {};
      sessions.set(sessionId, sessionBuckets);
    } else {
      // Refresh LRU insertion order
      sessions.delete(sessionId);
      sessions.set(sessionId, sessionBuckets);
    }

    let timestamps = sessionBuckets[bucket];
    if (!timestamps) {
      timestamps = [];
      sessionBuckets[bucket] = timestamps;
    }

    const cutoff = now - rule.windowMs;
    let firstValid = 0;
    while (firstValid < timestamps.length && timestamps[firstValid]! <= cutoff) {
      firstValid += 1;
    }
    if (firstValid > 0) {
      timestamps.splice(0, firstValid);
    }

    if (timestamps.length >= rule.maxRequests) {
      const oldest = timestamps[0]!;
      const retryAfterMs = Math.max(1, oldest + rule.windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
      };
    }

    timestamps.push(now);
    return {
      allowed: true,
      remaining: Math.max(0, rule.maxRequests - timestamps.length),
      retryAfterMs: 0,
    };
  };

  return {
    check,
    allow(sessionId: string, bucket: WsRateBucket, now = Date.now()): boolean {
      return check(sessionId, bucket, now).allowed;
    },
    clearSession(sessionId: string): void {
      sessions.delete(sessionId);
    },
    dispose(): void {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      sessions.clear();
    },
    get sessionCount(): number {
      return sessions.size;
    },
  };
}
