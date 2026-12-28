import { findVenuePath, getCrowdVenue } from "./maps.js";
import {
  CROWD_CAPTURE_RANGE,
  type CrowdClientAction,
  type CrowdHuntState,
  type CrowdPlayer,
} from "./types.js";

interface BotMemory {
  roundKey: string;
  path: Array<{ x: number; y: number }>;
  targetSpotId: string | null;
  waitUntilMs: number;
  lastCaptureTryMs: number;
}

const botMemories = new Map<string, BotMemory>();

function getMemory(userId: string, roundKey: string): BotMemory {
  const existing = botMemories.get(userId);
  if (existing && existing.roundKey === roundKey) return existing;
  const fresh: BotMemory = {
    roundKey,
    path: [],
    targetSpotId: null,
    waitUntilMs: 0,
    lastCaptureTryMs: 0,
  };
  botMemories.set(userId, fresh);
  if (botMemories.size > 120) {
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
  const venue = getCrowdVenue(state.venueId);

  if (bot.jailed) {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // Check if any Seeker is hovering suspiciously close!
  const seekers = state.players.filter((p) => p.role === "seeker");
  let nearestSeekerDist = Infinity;
  let nearestSeeker: CrowdPlayer | null = null;
  for (const s of seekers) {
    const d = Math.hypot(s.x - bot.x, s.y - bot.y);
    if (d < nearestSeekerDist) {
      nearestSeekerDist = d;
      nearestSeeker = s;
    }
  }

  // Subtle human-like nervous reaction: if Seeker gets very close and bot isn't already running,
  // occasionally slip away toward another room (gives human Seekers fair behavioral reads!)
  if (
    state.phase === "HUNTING" &&
    nearestSeeker &&
    nearestSeekerDist < 2.2 &&
    state.elapsedMs >= mem.waitUntilMs - 1800 &&
    hashStep(state.rngState, bot.seatIndex + Math.floor(state.elapsedMs / 900)) < 0.28
  ) {
    const farSpots = venue.activitySpots.filter(
      (sp) => Math.hypot(sp.x - nearestSeeker!.x, sp.y - nearestSeeker!.y) > 7
    );
    const dest =
      farSpots[Math.floor(hashStep(state.rngState, state.elapsedMs) * farSpots.length)] ??
      venue.activitySpots[0]!;
    mem.path = findVenuePath(venue, bot.x, bot.y, dest.x, dest.y, false);
    mem.targetSpotId = dest.id;
    mem.waitUntilMs = 0;
  }

  if (mem.path.length > 0) {
    const wp = mem.path[0]!;
    const dx = wp.x - bot.x;
    const dy = wp.y - bot.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.35) {
      mem.path.shift();
      if (mem.path.length === 0) {
        mem.waitUntilMs = state.elapsedMs + 4200 + Math.floor(hashStep(state.rngState, bot.seatIndex) * 5200);
        return { type: "BLEND_ACTION", activity: "auto" };
      }
      return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
    }
    const panicSprint =
      state.phase === "HUNTING" && nearestSeekerDist < 1.85 && bot.sprintEnergy > 35;
    return {
      type: "MOVE_INPUT",
      dx: dx / dist,
      dy: dy / dist,
      sprint: panicSprint,
    };
  }

  if (state.elapsedMs < mem.waitUntilMs) {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // Pick a fresh room activity spot to blend into naturally
  const spots = venue.activitySpots;
  if (spots.length > 0) {
    const idx = Math.floor(
      hashStep(state.rngState, bot.seatIndex * 97 + Math.floor(state.elapsedMs / 500)) * spots.length
    );
    const chosen = spots[idx]!;
    mem.path = findVenuePath(venue, bot.x, bot.y, chosen.x, chosen.y, false);
    mem.targetSpotId = chosen.id;
  }

  return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
}

function pickActionForSeekerBot(
  state: CrowdHuntState,
  bot: CrowdPlayer,
  mem: BotMemory
): CrowdClientAction | null {
  if (state.phase !== "HUNTING") {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  const venue = getCrowdVenue(state.venueId);

  // Look for anyone visibly sprinting nearby — dead giveaway!
  const visibleGuests: Array<{ actorId: string; x: number; y: number; sprinting: boolean; isHider: boolean }> = [];
  for (const p of state.players) {
    if (p.role === "hider" && !p.jailed) {
      visibleGuests.push({
        actorId: p.actorId,
        x: p.x,
        y: p.y,
        sprinting: p.sprinting,
        isHider: true,
      });
    }
  }
  for (const n of state.npcs) {
    visibleGuests.push({
      actorId: n.actorId,
      x: n.x,
      y: n.y,
      sprinting: false,
      isHider: false,
    });
  }

  // 1. If a sprinting suspect is nearby within 6.5 tiles, chase them!
  const nearbySprinter = visibleGuests
    .filter((g) => g.sprinting && Math.hypot(g.x - bot.x, g.y - bot.y) <= 7.5)
    .sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y))[0];

  if (nearbySprinter) {
    const dist = Math.hypot(nearbySprinter.x - bot.x, nearbySprinter.y - bot.y);
    if (dist <= CROWD_CAPTURE_RANGE - 0.1 && bot.captureCooldownMs <= 0) {
      mem.lastCaptureTryMs = state.elapsedMs;
      return { type: "CAPTURE", targetActorId: nearbySprinter.actorId };
    }
    const path = findVenuePath(venue, bot.x, bot.y, nearbySprinter.x, nearbySprinter.y, true);
    if (path.length > 0) {
      const wp = path[0]!;
      const dx = wp.x - bot.x;
      const dy = wp.y - bot.y;
      const wd = Math.max(0.01, Math.hypot(dx, dy));
      return { type: "MOVE_INPUT", dx: dx / wd, dy: dy / wd, sprint: bot.sprintEnergy > 25 };
    }
  }

  // 2. Periodically evaluate a close suspect (with fair chance to spot a real Hider or occasionally blunder on an NPC!)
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
      if (!realHiderInRange && state.strikesRemaining > 2 && roll < 0.08) {
        mem.lastCaptureTryMs = state.elapsedMs;
        return { type: "CAPTURE", targetActorId: inRange[0]!.actorId };
      }
    }
  }

  // 3. Patrol room-to-room smoothly across the venue
  if (mem.path.length > 0) {
    const wp = mem.path[0]!;
    const dx = wp.x - bot.x;
    const dy = wp.y - bot.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.4) {
      mem.path.shift();
      if (mem.path.length === 0) {
        mem.waitUntilMs = state.elapsedMs + 900 + Math.floor(hashStep(state.rngState, bot.seatIndex) * 1400);
      }
      return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
    }
    return { type: "MOVE_INPUT", dx: dx / dist, dy: dy / dist, sprint: false };
  }

  if (state.elapsedMs < mem.waitUntilMs) {
    return { type: "MOVE_INPUT", dx: 0, dy: 0, sprint: false };
  }

  // Pick a new patrol destination in another room (biased gently toward active rooms)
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
