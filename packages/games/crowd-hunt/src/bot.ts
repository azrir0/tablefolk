import { findVenuePath, getCrowdVenue } from "./maps.js";
import {
  CALLOUT_EMOTES,
  CROWD_CALLOUT_RADIUS,
  CROWD_CAPTURE_RANGE,
  CROWD_TASK_RANGE,
  type CrowdClientAction,
  type CrowdHuntState,
  type CrowdPlayer,
} from "./types.js";

interface BotMemory {
  roundKey: string;
  path: Array<{ x: number; y: number }>;
  targetSpotId: string | null;
  targetTaskId: string | null;
  waitUntilMs: number;
  lastCaptureTryMs: number;
  lastClueIdHandled: string | null;
  lastX: number;
  lastY: number;
  stuckMs: number;
  lastTickMs: number;
}

const botMemories = new Map<string, BotMemory>();

function getMemory(userId: string, roundKey: string): BotMemory {
  const existing = botMemories.get(userId);
  if (existing && existing.roundKey === roundKey) return existing;
  const fresh: BotMemory = {
    roundKey,
    path: [],
    targetSpotId: null,
    targetTaskId: null,
    waitUntilMs: 0,
    lastCaptureTryMs: 0,
    lastClueIdHandled: null,
    lastX: -1,
    lastY: -1,
    stuckMs: 0,
    lastTickMs: 0,
  };
  botMemories.set(userId, fresh);
  if (botMemories.size > 160) {
    const oldest = botMemories.keys().next().value;
    if (oldest) botMemories.delete(oldest);
  }
  return fresh;
}

function hashStep(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt, 2654435761)) >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return (x >>> 0) / 0x100000000;
}

function pickActionForHiderBot(
  state: CrowdHuntState,
  bot: CrowdPlayer,
  mem: BotMemory
): CrowdClientAction | null {
  const venue = getCrowdVenue(state.venueId, state.mapTier);

  if (bot.jailed) {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // Respond realistically to an active Café Callout prompt!
  if (
    state.phase === "HUNTING" &&
    bot.activeCalloutId &&
    bot.calloutResponseEmote === null
  ) {
    const callout = state.activeCallouts.find((c) => c.id === bot.activeCalloutId);
    if (callout && state.elapsedMs <= callout.windowEndsAtMs) {
      const reactDelay =
        550 + Math.floor(hashStep(state.rngState, bot.seatIndex * 37 + callout.startedAtMs) * 850);
      if (state.elapsedMs - callout.startedAtMs >= reactDelay) {
        const roll = hashStep(state.rngState, bot.seatIndex * 83 + callout.startedAtMs);
        if (roll < 0.78) {
          // Cleanly matches the emote in time!
          mem.path = [];
          return {
            type: "CALLOUT_EMOTE",
            calloutId: callout.id,
            emote: callout.emote,
          };
        }
        if (roll < 0.9) {
          // Occasional realistic misclick under pressure!
          const wrongChoices = CALLOUT_EMOTES.filter((e) => e !== callout.emote);
          const picked =
            wrongChoices[Math.floor(hashStep(state.rngState, bot.seatIndex * 19) * wrongChoices.length)]!;
          mem.path = [];
          return {
            type: "CALLOUT_EMOTE",
            calloutId: callout.id,
            emote: picked,
          };
        }
        // Remaining ~10%: bolt away instead of matching!
      }
    }
  }

  // Track if walking path got momentarily blocked in a tight corridor
  const dt = Math.max(0, state.elapsedMs - mem.lastTickMs);
  mem.lastTickMs = state.elapsedMs;
  if (mem.path.length > 0 && mem.lastX >= 0) {
    const moved = Math.hypot(bot.x - mem.lastX, bot.y - mem.lastY);
    if (moved < 0.05) {
      mem.stuckMs += dt;
      if (mem.stuckMs > 1800) {
        mem.path = [];
        mem.stuckMs = 0;
      }
    } else {
      mem.stuckMs = 0;
    }
  } else {
    mem.stuckMs = 0;
  }
  mem.lastX = bot.x;
  mem.lastY = bot.y;

  // Check if any ACTIVE Seeker is hovering suspiciously close!
  const seekers = state.players.filter((p) => p.role === "seeker" && !p.eliminated);
  let nearestSeekerDist = Infinity;
  let nearestSeeker: CrowdPlayer | null = null;
  for (const s of seekers) {
    const d = Math.hypot(s.x - bot.x, s.y - bot.y);
    if (d < nearestSeekerDist) {
      nearestSeekerDist = d;
      nearestSeeker = s;
    }
  }

  const incompleteTasks = bot.tasks.filter((t) => !t.completed);

  // Subtle human-like nervous reaction: if Seeker gets very close and bot isn't already running,
  // occasionally slip away toward another room (gives human Seekers fair behavioral reads!)
  if (
    state.phase === "HUNTING" &&
    nearestSeeker &&
    nearestSeekerDist < 2.2 &&
    state.elapsedMs >= mem.waitUntilMs - 1800 &&
    hashStep(state.rngState, bot.seatIndex + Math.floor(state.elapsedMs / 900)) < 0.25
  ) {
    const farTasks = incompleteTasks.filter(
      (t) => Math.hypot(t.x - nearestSeeker!.x, t.y - nearestSeeker!.y) > 5.5
    );
    if (farTasks.length > 0) {
      const destTask =
        farTasks[Math.floor(hashStep(state.rngState, state.elapsedMs) * farTasks.length)]!;
      mem.path = findVenuePath(venue, bot.x, bot.y, destTask.x, destTask.y, false);
      mem.targetTaskId = destTask.id;
      mem.targetSpotId = destTask.spotId;
      mem.waitUntilMs = 0;
    } else {
      const farSpots = venue.activitySpots.filter(
        (sp) => Math.hypot(sp.x - nearestSeeker!.x, sp.y - nearestSeeker!.y) > 7
      );
      const dest =
        farSpots[Math.floor(hashStep(state.rngState, state.elapsedMs) * farSpots.length)] ??
        venue.activitySpots[0]!;
      mem.path = findVenuePath(venue, bot.x, bot.y, dest.x, dest.y, false);
      mem.targetTaskId = null;
      mem.targetSpotId = dest.id;
      mem.waitUntilMs = 0;
    }
  }

  // If actively progressing a task during HUNTING and Seeker isn't right on top of us, hold steady!
  if (
    state.phase === "HUNTING" &&
    bot.activeTaskId !== null &&
    nearestSeekerDist > 1.85
  ) {
    mem.path = [];
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // If standing within task range of an incomplete assigned task, perform its matching activity!
  if (incompleteTasks.length > 0) {
    const nearTask = incompleteTasks.find(
      (t) => Math.hypot(t.x - bot.x, t.y - bot.y) <= CROWD_TASK_RANGE - 0.1
    );
    if (nearTask && (nearestSeekerDist > 2.0 || state.phase === "HEAD_START")) {
      mem.path = [];
      mem.targetTaskId = nearTask.id;
      mem.targetSpotId = nearTask.spotId;
      if (bot.activity !== nearTask.activity) {
        return { type: "BLEND_ACTION", activity: nearTask.activity };
      }
      return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
    }
  }

  // Follow current navigation path
  if (mem.path.length > 0) {
    if (mem.targetTaskId) {
      const targetTask = incompleteTasks.find((t) => t.id === mem.targetTaskId);
      if (!targetTask) {
        mem.path = [];
        mem.targetTaskId = null;
      } else if (Math.hypot(targetTask.x - bot.x, targetTask.y - bot.y) <= CROWD_TASK_RANGE - 0.15) {
        mem.path = [];
        return { type: "BLEND_ACTION", activity: targetTask.activity };
      }
    }

    while (mem.path.length > 0) {
      const wp0 = mem.path[0]!;
      const d0 = Math.hypot(wp0.x - bot.x, wp0.y - bot.y);
      if (d0 < 0.62) {
        mem.path.shift();
        continue;
      }
      if (mem.path.length >= 2) {
        const wp1 = mem.path[1]!;
        const d1 = Math.hypot(wp1.x - bot.x, wp1.y - bot.y);
        if (d1 < d0 && d1 < 1.35) {
          mem.path.shift();
          continue;
        }
      }
      break;
    }

    if (mem.path.length === 0) {
      mem.waitUntilMs =
        state.elapsedMs +
        3600 +
        Math.floor(hashStep(state.rngState, bot.seatIndex) * 3400);
      const targetTask = mem.targetTaskId
        ? incompleteTasks.find((t) => t.id === mem.targetTaskId)
        : null;
      return {
        type: "BLEND_ACTION",
        activity: targetTask ? targetTask.activity : "auto",
      };
    }

    const wp = mem.path[0]!;
    const dx = wp.x - bot.x;
    const dy = wp.y - bot.y;
    const dist = Math.max(0.01, Math.hypot(dx, dy));
    const panicSprint =
      state.phase === "HUNTING" && nearestSeekerDist < 1.85 && bot.sprintEnergy > 35;
    const throttle =
      !panicSprint && mem.path.length === 1 && dist < 0.9 ? Math.max(0.45, dist / 0.9) : 1;
    return {
      type: "MOVE_INPUT",
      dx: (dx / dist) * throttle,
      dy: (dy / dist) * throttle,
      sprint: panicSprint,
    };
  }

  // Prioritize assigned incomplete tasks over random wandering!
  if (incompleteTasks.length > 0) {
    const ranked = [...incompleteTasks].sort((a, b) => {
      const distA = Math.hypot(a.x - bot.x, a.y - bot.y);
      const distB = Math.hypot(b.x - bot.x, b.y - bot.y);
      const seekerPenaltyA =
        nearestSeeker && Math.hypot(a.x - nearestSeeker.x, a.y - nearestSeeker.y) < 4.5
          ? 8
          : 0;
      const seekerPenaltyB =
        nearestSeeker && Math.hypot(b.x - nearestSeeker.x, b.y - nearestSeeker.y) < 4.5
          ? 8
          : 0;
      return distA + seekerPenaltyA - (distB + seekerPenaltyB);
    });
    const chosenTask = ranked[0]!;
    const path = findVenuePath(venue, bot.x, bot.y, chosenTask.x, chosenTask.y, false);
    if (path.length > 0) {
      mem.path = path;
      mem.targetTaskId = chosenTask.id;
      mem.targetSpotId = chosenTask.spotId;
      mem.waitUntilMs = 0;
      const wp = path[0]!;
      const dx = wp.x - bot.x;
      const dy = wp.y - bot.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      return { type: "MOVE_INPUT", dx: dx / dist, dy: dy / dist, sprint: false };
    }
  }

  if (state.elapsedMs < mem.waitUntilMs) {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // All tasks finished (waiting on teammates) — pick a fresh room activity spot to blend into naturally
  const spots = venue.activitySpots;
  if (spots.length > 0) {
    const idx = Math.floor(
      hashStep(state.rngState, bot.seatIndex * 97 + Math.floor(state.elapsedMs / 500)) * spots.length
    );
    const chosen = spots[idx]!;
    mem.path = findVenuePath(venue, bot.x, bot.y, chosen.x, chosen.y, false);
    mem.targetTaskId = null;
    mem.targetSpotId = chosen.id;
  }

  return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
}

function pickActionForSeekerBot(
  state: CrowdHuntState,
  bot: CrowdPlayer,
  mem: BotMemory
): CrowdClientAction | null {
  if (state.phase !== "HUNTING" || bot.eliminated) {
    return null;
  }

  const venue = getCrowdVenue(state.venueId, state.mapTier);

  // Build visible uncleared guest list (Seekers ignore already-cleared innocent NPCs!)
  const visibleGuests: Array<{
    actorId: string;
    x: number;
    y: number;
    sprinting: boolean;
    calloutWrong: boolean;
    isHider: boolean;
  }> = [];
  for (const p of state.players) {
    if (p.role === "hider" && !p.jailed) {
      visibleGuests.push({
        actorId: p.actorId,
        x: p.x,
        y: p.y,
        sprinting: p.sprinting,
        calloutWrong: p.calloutWrong,
        isHider: true,
      });
    }
  }
  for (const n of state.npcs) {
    if (n.clearedBySeekers) continue;
    visibleGuests.push({
      actorId: n.actorId,
      x: n.x,
      y: n.y,
      sprinting: false,
      calloutWrong: false,
      isHider: false,
    });
  }

  // 1. If a suspect is visibly sprinting or bungled a Café Callout within 7.5 tiles, chase & grab!
  const nearbyExposed = visibleGuests
    .filter(
      (g) =>
        (g.sprinting || g.calloutWrong) &&
        Math.hypot(g.x - bot.x, g.y - bot.y) <= 7.5
    )
    .sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y))[0];

  if (nearbyExposed) {
    const dist = Math.hypot(nearbyExposed.x - bot.x, nearbyExposed.y - bot.y);
    if (dist <= CROWD_CAPTURE_RANGE - 0.1 && bot.captureCooldownMs <= 0) {
      mem.lastCaptureTryMs = state.elapsedMs;
      return { type: "CAPTURE", targetActorId: nearbyExposed.actorId };
    }
    const path = findVenuePath(venue, bot.x, bot.y, nearbyExposed.x, nearbyExposed.y, true);
    if (path.length > 0) {
      const wp = path[0]!;
      const dx = wp.x - bot.x;
      const dy = wp.y - bot.y;
      const wd = Math.max(0.01, Math.hypot(dx, dy));
      return { type: "MOVE_INPUT", dx: dx / wd, dy: dy / wd, sprint: bot.sprintEnergy > 25 };
    }
  }

  // 2. Trigger Café Callout when off cooldown and surrounded by >= 3 uncleared guests!
  if (bot.calloutCooldownMs <= 0 && state.activeCallouts.length === 0) {
    const nearbyCrowdCount = visibleGuests.filter(
      (g) => Math.hypot(g.x - bot.x, g.y - bot.y) <= CROWD_CALLOUT_RADIUS - 0.8
    ).length;
    if (
      nearbyCrowdCount >= 3 &&
      hashStep(state.rngState, bot.seatIndex * 43 + Math.floor(state.elapsedMs / 1500)) < 0.35
    ) {
      const emote =
        CALLOUT_EMOTES[
          Math.floor(hashStep(state.rngState, state.elapsedMs + bot.seatIndex) * CALLOUT_EMOTES.length)
        ]!;
      return { type: "CALLOUT", emote };
    }
  }

  // 3. Periodically evaluate a close suspect (with fair chance to spot a real Hider or occasionally blunder on an uncleared NPC!)
  if (bot.captureCooldownMs <= 0 && state.elapsedMs - mem.lastCaptureTryMs >= 4200) {
    const inRange = visibleGuests.filter(
      (g) => Math.hypot(g.x - bot.x, g.y - bot.y) <= CROWD_CAPTURE_RANGE - 0.15
    );
    if (inRange.length > 0) {
      const realHiderInRange = inRange.find((g) => g.isHider);
      const roll = hashStep(state.rngState, bot.seatIndex * 131 + Math.floor(state.elapsedMs / 1000));
      if (realHiderInRange && roll < 0.38) {
        mem.lastCaptureTryMs = state.elapsedMs;
        return { type: "CAPTURE", targetActorId: realHiderInRange.actorId };
      }
      if (!realHiderInRange && bot.hearts > 2 && roll < 0.08) {
        mem.lastCaptureTryMs = state.elapsedMs;
        return { type: "CAPTURE", targetActorId: inRange[0]!.actorId };
      }
    }
  }

  // 4. Investigate fresh Room Clues (task completion / anti-camp / Last Call)
  const freshClue = state.roomClues[state.roomClues.length - 1];
  if (freshClue && freshClue.id !== mem.lastClueIdHandled) {
    mem.lastClueIdHandled = freshClue.id;
    const roomSpots = venue.activitySpots.filter((sp) => sp.roomName === freshClue.roomName);
    const dest =
      roomSpots[
        Math.floor(hashStep(state.rngState, bot.seatIndex + state.elapsedMs) * roomSpots.length)
      ] ?? { x: freshClue.x, y: freshClue.y };
    const cluePath = findVenuePath(venue, bot.x, bot.y, dest.x, dest.y, true);
    if (cluePath.length > 0) {
      mem.path = cluePath;
    }
  }

  // 5. Patrol room-to-room smoothly across the venue
  while (mem.path.length > 0) {
    const wp0 = mem.path[0]!;
    const d0 = Math.hypot(wp0.x - bot.x, wp0.y - bot.y);
    if (d0 < 0.62) {
      mem.path.shift();
      continue;
    }
    if (mem.path.length >= 2) {
      const wp1 = mem.path[1]!;
      const d1 = Math.hypot(wp1.x - bot.x, wp1.y - bot.y);
      if (d1 < d0 && d1 < 1.35) {
        mem.path.shift();
        continue;
      }
    }
    break;
  }

  if (mem.path.length > 0) {
    const wp = mem.path[0]!;
    const dx = wp.x - bot.x;
    const dy = wp.y - bot.y;
    const dist = Math.max(0.01, Math.hypot(dx, dy));
    return { type: "MOVE_INPUT", dx: dx / dist, dy: dy / dist, sprint: false };
  }

  if (state.elapsedMs < mem.waitUntilMs) {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // Pick a new patrol destination in another room
  const spots = venue.activitySpots;
  if (spots.length > 0) {
    const idx = Math.floor(
      hashStep(state.rngState, bot.seatIndex * 59 + Math.floor(state.elapsedMs / 400)) * spots.length
    );
    const chosen = spots[idx]!;
    mem.path = findVenuePath(venue, bot.x, bot.y, chosen.x, chosen.y, true);
  }

  return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
}

export function computeCrowdBotActions(
  state: CrowdHuntState,
  botUserIds: ReadonlySet<string>
): Array<{ userId: string; action: CrowdClientAction }> {
  if (state.phase !== "HEAD_START" && state.phase !== "HUNTING") return [];

  const roundKey = `${state.seed}_${state.roundNumber}_${state.venueId}`;
  const out: Array<{ userId: string; action: CrowdClientAction }> = [];

  for (const player of state.players) {
    if (!botUserIds.has(player.userId)) continue;
    const mem = getMemory(player.userId, roundKey);
    const action =
      player.role === "seeker"
        ? pickActionForSeekerBot(state, player, mem)
        : pickActionForHiderBot(state, player, mem);
    if (action) {
      out.push({ userId: player.userId, action });
    }
  }
  return out;
}
