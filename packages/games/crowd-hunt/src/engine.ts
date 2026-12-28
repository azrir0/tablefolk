import {
  nextRandom,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import {
  AvatarConfigSchema,
  generateRandomAvatarConfig,
  type AvatarConfig,
  type Direction,
} from "@tablefolk/shared";
import {
  CROWD_VENUE_LIST,
  findVenuePath,
  getCrowdVenue,
  getVenueTile,
  isVenueTileSolid,
} from "./maps.js";
import {
  CROWD_CAPTURE_RANGE,
  CROWD_HEAD_START_MS,
  CROWD_HIDER_SPRINT_SPEED,
  CROWD_MAX_STRIKES,
  CROWD_ROUND_END_MS,
  CROWD_SEEKER_SPRINT_SPEED,
  CROWD_SEEKER_WALK_SPEED,
  CROWD_WALK_SPEED,
  type ActivitySpot,
  type BlendActivity,
  type CrowdAction,
  type CrowdConfig,
  type CrowdEvent,
  type CrowdHuntState,
  type CrowdNpc,
  type CrowdPlayer,
  type CrowdPrivateState,
  type CrowdPublicState,
  type CrowdRole,
  type CrowdVenueId,
  type CrowdVenueMap,
  type PublicCrowdActor,
  type RoundSummary,
} from "./types.js";

const ACTOR_RADIUS = 0.28;
const NPC_SCOLD_LINES = [
  "Hey! Wrong guest!",
  "Excuse me?!",
  "I'm just having tea!",
  "Hands off, officer!",
  "Watch the latte!",
  "Not me!",
] as const;

const NPC_CHAT_ICONS = ["☕", "📖", "✨", "👋", "🎵"] as const;

export function computeSeekerCount(playerCount: number): number {
  return playerCount >= 6 ? 2 : 1;
}

function randFloat(state: { rngState: number }): number {
  const step = nextRandom(state.rngState);
  state.rngState = step.nextSeed;
  return step.value;
}

function randInt(state: { rngState: number }, maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  return Math.floor(randFloat(state) * maxExclusive);
}

function shuffleArray<T>(arr: T[], state: { rngState: number }): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randInt(state, i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function dirFromVector(dx: number, dy: number, fallback: Direction): Direction {
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? "east" : "west";
  }
  return dy > 0 ? "south" : "north";
}

function canOccupy(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  options: { allowGuardGate: boolean; insideJail: boolean }
): boolean {
  const offsets = [
    [-ACTOR_RADIUS, -ACTOR_RADIUS],
    [ACTOR_RADIUS, -ACTOR_RADIUS],
    [-ACTOR_RADIUS, ACTOR_RADIUS],
    [ACTOR_RADIUS, ACTOR_RADIUS],
  ] as const;
  for (const [ox, oy] of offsets) {
    const tx = Math.floor(x + ox);
    const ty = Math.floor(y + oy);
    const kind = getVenueTile(venue, tx, ty);
    if (isVenueTileSolid(kind, options)) return false;
  }
  return true;
}

function moveWithSlide(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  dx: number,
  dy: number,
  options: { allowGuardGate: boolean; insideJail: boolean }
): { x: number; y: number } {
  let nx = x + dx;
  let ny = y + dy;
  if (canOccupy(venue, nx, ny, options)) {
    return { x: nx, y: ny };
  }
  if (canOccupy(venue, nx, y, options)) {
    return { x: nx, y };
  }
  if (canOccupy(venue, x, ny, options)) {
    return { x, y: ny };
  }
  return { x, y };
}

function collectCrowdFloorSpawns(venue: CrowdVenueMap): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 1; y < venue.rows - 1; y++) {
    for (let x = 1; x < venue.cols - 1; x++) {
      const kind = getVenueTile(venue, x, y);
      if (kind === "floor" || kind === "carpet" || kind === "patio") {
        out.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }
  return out;
}

function generateRoundGuestPool(rng: { rngState: number }): AvatarConfig[] {
  const pool: AvatarConfig[] = [];
  const usedKeys = new Set<string>();
  let guard = 0;
  while (pool.length < 8 && guard < 80) {
    guard++;
    const seed = Math.floor(randFloat(rng) * 0x7fffffff) + guard * 7919;
    const avatar = generateRandomAvatarConfig(seed);
    const key = `${avatar.hairStyle}|${avatar.hairColor}|${avatar.topStyle}|${avatar.topColor}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    pool.push(avatar);
  }
  while (pool.length < 8) {
    pool.push(generateRandomAvatarConfig(1000 + pool.length * 997));
  }
  return pool;
}

function selectRoundSeekers(
  players: readonly CrowdPlayer[],
  roundNumber: number,
  rng: { rngState: number }
): Set<string> {
  const seekerCount = Math.min(players.length - 1, computeSeekerCount(players.length));
  // Prefer players who have been Seeker the fewest times so everyone gets a turn hunting!
  const sorted = shuffleArray([...players], rng).sort(
    (a, b) => a.stats.roundsAsSeeker - b.stats.roundsAsSeeker
  );
  const chosen = new Set<string>();
  for (let i = 0; i < seekerCount; i++) {
    const p = sorted[(i + (roundNumber === 1 ? 0 : 0)) % sorted.length]!;
    chosen.add(p.userId);
  }
  return chosen;
}

function findNearestActivitySpot(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  maxDist = 1.2
): ActivitySpot | null {
  let best: ActivitySpot | null = null;
  let bestD = maxDist;
  for (const spot of venue.activitySpots) {
    const d = Math.hypot(spot.x - x, spot.y - y);
    if (d <= bestD) {
      bestD = d;
      best = spot;
    }
  }
  return best;
}

function buildRoundState(
  prevPlayers: CrowdPlayer[],
  venueId: CrowdVenueId,
  roundNumber: number,
  config: CrowdConfig,
  rng: { rngState: number },
  elapsedMs: number
): {
  guestPool: AvatarConfig[];
  players: CrowdPlayer[];
  npcs: CrowdNpc[];
  actorOrder: string[];
} {
  const venue = getCrowdVenue(venueId);
  const guestPool = generateRoundGuestPool(rng);
  const seekerSet = selectRoundSeekers(prevPlayers, roundNumber, rng);

  // Build shuffled opaque actor IDs shared across ALL Hiders & NPCs so IDs leak nothing!
  const totalGuests = prevPlayers.filter((p) => !seekerSet.has(p.userId)).length + venue.npcCount;
  const opaqueGuestIds = shuffleArray(
    Array.from({ length: totalGuests }, (_, i) => `g_${roundNumber}_${i + 1}`),
    rng
  );
  let nextGuestIdIdx = 0;

  const floorSpawns = shuffleArray(collectCrowdFloorSpawns(venue), rng);
  const spotSpawns = shuffleArray([...venue.activitySpots], rng);
  const usedSpawnKeys = new Set<string>();

  const claimSpawn = (): { x: number; y: number; spot: ActivitySpot | null } => {
    for (const s of spotSpawns) {
      const k = `${Math.floor(s.x)},${Math.floor(s.y)}`;
      if (!usedSpawnKeys.has(k)) {
        usedSpawnKeys.add(k);
        return { x: s.x, y: s.y, spot: s };
      }
    }
    for (const f of floorSpawns) {
      const k = `${Math.floor(f.x)},${Math.floor(f.y)}`;
      if (!usedSpawnKeys.has(k)) {
        usedSpawnKeys.add(k);
        return { x: f.x, y: f.y, spot: null };
      }
    }
    return { x: 6.5, y: 8.5, spot: null };
  };

  let guardSpawnIdx = 0;
  const players: CrowdPlayer[] = prevPlayers.map((p, idx) => {
    const isSeeker = seekerSet.has(p.userId);
    const role: CrowdRole = isSeeker ? "seeker" : "hider";
    const disguiseIndex = randInt(rng, guestPool.length);

    if (isSeeker) {
      const gs = venue.guardSpawns[guardSpawnIdx % Math.max(1, venue.guardSpawns.length)] ?? {
        x: 19.5,
        y: 2.5,
      };
      guardSpawnIdx++;
      return {
        ...p,
        role,
        actorId: `s_${roundNumber}_${idx + 1}`,
        disguiseIndex,
        x: gs.x,
        y: gs.y,
        vx: 0,
        vy: 0,
        inputDx: 0,
        inputDy: 0,
        wantSprint: false,
        facing: "south",
        isMoving: false,
        sprinting: false,
        sprintEnergy: 100,
        sprintLockedUntilMs: 0,
        captureCooldownMs: 0,
        activity: "none",
        activitySpotId: null,
        jailed: false,
        jailedAtMs: null,
        speechBubble: null,
        stats: {
          ...p.stats,
          roundsAsSeeker: p.stats.roundsAsSeeker + 1,
        },
      };
    }

    // Hider spawns scattered right inside the active crowd!
    const spawn = claimSpawn();
    const actorId = opaqueGuestIds[nextGuestIdIdx++] ?? `g_${roundNumber}_h${idx}`;
    return {
      ...p,
      role,
      actorId,
      disguiseIndex,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      inputDx: 0,
      inputDy: 0,
      wantSprint: false,
      facing: spawn.spot ? spawn.spot.facing : "south",
      isMoving: false,
      sprinting: false,
      sprintEnergy: 100,
      sprintLockedUntilMs: 0,
      captureCooldownMs: 0,
      activity: spawn.spot ? spawn.spot.activity : "none",
      activitySpotId: spawn.spot ? spawn.spot.id : null,
      jailed: false,
      jailedAtMs: null,
      speechBubble: null,
      stats: {
        ...p.stats,
        roundsAsHider: p.stats.roundsAsHider + 1,
      },
    };
  });

  // Spawn 34–38 autonomous NPCs covering every outfit in the 8-guest pool evenly!
  const npcs: CrowdNpc[] = [];
  for (let i = 0; i < venue.npcCount; i++) {
    const actorId = opaqueGuestIds[nextGuestIdIdx++] ?? `g_${roundNumber}_n${i}`;
    // Ensure every Hider's disguise appears on multiple NPCs!
    const disguiseIndex = i % guestPool.length;
    const spawn = claimSpawn();
    const startWithActivity = spawn.spot && randFloat(rng) < 0.55;
    npcs.push({
      actorId,
      disguiseIndex,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: spawn.spot
        ? spawn.spot.facing
        : (["north", "south", "east", "west"] as const)[randInt(rng, 4)]!,
      isMoving: false,
      activity: startWithActivity && spawn.spot ? spawn.spot.activity : "none",
      activitySpotId: startWithActivity && spawn.spot ? spawn.spot.id : null,
      state: startWithActivity ? "activity" : "pause",
      stateTimerMs: 1200 + randInt(rng, 5500),
      path: [],
      targetSpotId: null,
      speechBubble: null,
    });
  }

  // Shuffle combined actor order so `publicState.actors` gives zero index clues!
  const actorOrder = shuffleArray(
    [...players.map((p) => p.actorId), ...npcs.map((n) => n.actorId)],
    rng
  );

  // Unused param lint guard
  void config;
  void elapsedMs;

  return { guestPool, players, npcs, actorOrder };
}

function advanceNpc(
  npc: CrowdNpc,
  venue: CrowdVenueMap,
  dtMs: number,
  elapsedMs: number,
  rng: { rngState: number },
  occupiedSpots: Set<string>
): CrowdNpc {
  let speechBubble = npc.speechBubble;
  if (speechBubble && elapsedMs >= speechBubble.expiresAtMs) {
    speechBubble = null;
  }

  const dtSec = dtMs / 1000;

  if (npc.state === "stroll" && npc.path.length > 0) {
    const wp = npc.path[0]!;
    const dx = wp.x - npc.x;
    const dy = wp.y - npc.y;
    const dist = Math.hypot(dx, dy);
    const step = CROWD_WALK_SPEED * dtSec;

    if (dist <= step + 0.04) {
      const nextPath = npc.path.slice(1);
      const facing = dirFromVector(dx, dy, npc.facing);
      if (nextPath.length === 0) {
        // Arrived at target!
        const spot = npc.targetSpotId
          ? venue.activitySpots.find((s) => s.id === npc.targetSpotId) ?? null
          : null;
        if (spot) {
          occupiedSpots.add(spot.id);
          return {
            ...npc,
            x: wp.x,
            y: wp.y,
            vx: 0,
            vy: 0,
            facing: spot.facing,
            isMoving: false,
            activity: spot.activity,
            activitySpotId: spot.id,
            state: "activity",
            stateTimerMs: 3600 + randInt(rng, 6400),
            path: [],
            targetSpotId: null,
            speechBubble:
              randFloat(rng) < 0.25
                ? {
                    text: NPC_CHAT_ICONS[randInt(rng, NPC_CHAT_ICONS.length)]!,
                    expiresAtMs: elapsedMs + 2200,
                  }
                : speechBubble,
          };
        }
        return {
          ...npc,
          x: wp.x,
          y: wp.y,
          vx: 0,
          vy: 0,
          facing,
          isMoving: false,
          activity: "none",
          activitySpotId: null,
          state: "pause",
          stateTimerMs: 1400 + randInt(rng, 3200),
          path: [],
          targetSpotId: null,
          speechBubble,
        };
      }
      return {
        ...npc,
        x: wp.x,
        y: wp.y,
        vx: (dx / Math.max(0.01, dist)) * CROWD_WALK_SPEED,
        vy: (dy / Math.max(0.01, dist)) * CROWD_WALK_SPEED,
        facing,
        isMoving: true,
        activity: "none",
        activitySpotId: null,
        path: nextPath,
        speechBubble,
      };
    }

    const ux = dx / dist;
    const uy = dy / dist;
    const moved = moveWithSlide(venue, npc.x, npc.y, ux * step, uy * step, {
      allowGuardGate: false,
      insideJail: false,
    });
    return {
      ...npc,
      x: moved.x,
      y: moved.y,
      vx: ux * CROWD_WALK_SPEED,
      vy: uy * CROWD_WALK_SPEED,
      facing: dirFromVector(ux, uy, npc.facing),
      isMoving: true,
      activity: "none",
      activitySpotId: null,
      speechBubble,
    };
  }

  // Waiting in activity or pause state
  const remaining = npc.stateTimerMs - dtMs;
  if (remaining > 0) {
    return {
      ...npc,
      vx: 0,
      vy: 0,
      isMoving: false,
      stateTimerMs: remaining,
      speechBubble,
    };
  }

  // Pick next destination (80% an open room activity spot, 20% a brief casual stroll/turn)
  if (npc.activitySpotId) {
    occupiedSpots.delete(npc.activitySpotId);
  }

  const openSpots = venue.activitySpots.filter((s) => !occupiedSpots.has(s.id));
  if (openSpots.length > 0 && randFloat(rng) < 0.84) {
    const target = openSpots[randInt(rng, openSpots.length)]!;
    const path = findVenuePath(venue, npc.x, npc.y, target.x, target.y, false);
    if (path.length > 0) {
      occupiedSpots.add(target.id);
      return {
        ...npc,
        vx: 0,
        vy: 0,
        isMoving: false,
        activity: "none",
        activitySpotId: null,
        state: "stroll",
        stateTimerMs: 0,
        path,
        targetSpotId: target.id,
        speechBubble,
      };
    }
  }

  // Otherwise casually look around or wave in place for 2–4s
  const dirs: readonly Direction[] = ["north", "south", "east", "west"];
  return {
    ...npc,
    vx: 0,
    vy: 0,
    facing: dirs[randInt(rng, 4)]!,
    isMoving: false,
    activity: randFloat(rng) < 0.35 ? "wave" : "none",
    activitySpotId: null,
    state: "pause",
    stateTimerMs: 1800 + randInt(rng, 2800),
    path: [],
    targetSpotId: null,
    speechBubble,
  };
}

function finalizeRound(
  state: CrowdHuntState,
  winner: "seekers" | "hiders",
  reason: RoundSummary["reason"],
  events: CrowdEvent[]
): CrowdHuntState {
  const venue = getCrowdVenue(state.venueId);
  const seekerIds = state.players.filter((p) => p.role === "seeker").map((p) => p.userId);
  const escapedHiderIds = state.players
    .filter((p) => p.role === "hider" && !p.jailed)
    .map((p) => p.userId);
  const jailedHiderIds = state.players
    .filter((p) => p.role === "hider" && p.jailed)
    .map((p) => p.userId);

  const nextPlayers = state.players.map((p) => {
    let bonus = 0;
    let escapes = p.stats.escapes;
    if (p.role === "seeker" && winner === "seekers") {
      bonus += 100 + state.strikesRemaining * 20;
    } else if (p.role === "hider" && !p.jailed) {
      bonus += 150;
      escapes += 1;
    }
    return {
      ...p,
      inputDx: 0,
      inputDy: 0,
      vx: 0,
      vy: 0,
      isMoving: false,
      sprinting: false,
      stats: {
        ...p.stats,
        score: p.stats.score + bonus,
        escapes,
      },
    };
  });

  const summary: RoundSummary = {
    roundNumber: state.roundNumber,
    venueId: state.venueId,
    venueName: venue.name,
    winner,
    reason,
    seekerIds,
    escapedHiderIds,
    jailedHiderIds,
    strikesRemaining: state.strikesRemaining,
  };

  const headline =
    winner === "seekers"
      ? `Round ${state.roundNumber}: Seekers jailed every Hider!`
      : reason === "out_of_strikes"
        ? `Round ${state.roundNumber}: Seekers ran out of Strikes — Hiders win!`
        : `Round ${state.roundNumber}: ${escapedHiderIds.length} Hider${escapedHiderIds.length === 1 ? "" : "s"} escaped untouched!`;

  events.push({ type: "ROUND_ENDED", summary });

  return {
    ...state,
    phase: "ROUND_END",
    phaseRemainingMs: CROWD_ROUND_END_MS,
    players: nextPlayers,
    lastRoundSummary: summary,
    roundHistory: [...state.roundHistory, summary],
    log: [
      ...state.log.slice(-24),
      { id: `r_end_${state.roundNumber}_${state.elapsedMs}`, text: headline, atMs: state.elapsedMs },
    ],
  };
}

export interface CrowdDisplayState {
  phase: CrowdHuntState["phase"];
  roundNumber: number;
  totalRounds: number;
  venueId: CrowdVenueId;
  venueName: string;
  strikesRemaining: number;
  hidersJailed: number;
  hidersTotal: number;
}

export const CrowdHuntModule: GameModule<
  CrowdHuntState,
  CrowdAction,
  CrowdPublicState,
  CrowdPrivateState,
  CrowdDisplayState,
  CrowdEvent,
  Partial<CrowdConfig>
> = {
  slug: "crowd-hunt",
  title: "Crowd Hunt",
  minPlayers: 2,
  maxPlayers: 8,

  createInitialState(
    players: GamePlayerSeed[],
    rawConfig: Partial<CrowdConfig>,
    seed: number
  ): CrowdHuntState {
    if (players.length < 2 || players.length > 8) {
      throw new Error(`Crowd Hunt requires 2 to 8 players (got ${players.length}).`);
    }

    const rng = { rngState: (seed >>> 0) || 1337 };
    const totalRounds: 1 | 3 = rawConfig?.totalRounds === 1 ? 1 : 3;
    const rawHuntSec = Number(rawConfig?.huntSeconds ?? 105);
    const huntSeconds: 90 | 105 | 120 =
      rawHuntSec === 90 ? 90 : rawHuntSec === 120 ? 120 : 105;
    const maxStrikes =
      typeof rawConfig?.maxStrikes === "number" && rawConfig.maxStrikes >= 3 && rawConfig.maxStrikes <= 8
        ? Math.floor(rawConfig.maxStrikes)
        : CROWD_MAX_STRIKES;

    const venueOverride =
      typeof rawConfig?.venueOverride === "string" &&
      CROWD_VENUE_LIST.includes(rawConfig.venueOverride as CrowdVenueId)
        ? (rawConfig.venueOverride as CrowdVenueId)
        : "random";

    const shuffledVenues = shuffleArray([...CROWD_VENUE_LIST], rng);
    const venueOrder: CrowdVenueId[] =
      venueOverride !== "random"
        ? [venueOverride, ...shuffledVenues.filter((v) => v !== venueOverride)]
        : shuffledVenues;

    const config: CrowdConfig = {
      totalRounds,
      huntSeconds,
      maxStrikes,
      venueOverride,
    };

    const seedPlayers: CrowdPlayer[] = players.map((p) => {
      const parsedAvatar = AvatarConfigSchema.safeParse(p.avatarConfig);
      return {
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: parsedAvatar.success ? parsedAvatar.data : undefined,
        role: "hider",
        actorId: "",
        disguiseIndex: 0,
        x: 5.5,
        y: 5.5,
        vx: 0,
        vy: 0,
        inputDx: 0,
        inputDy: 0,
        wantSprint: false,
        facing: "south",
        isMoving: false,
        sprinting: false,
        sprintEnergy: 100,
        sprintLockedUntilMs: 0,
        captureCooldownMs: 0,
        activity: "none",
        activitySpotId: null,
        jailed: false,
        jailedAtMs: null,
        speechBubble: null,
        stats: {
          score: 0,
          captures: 0,
          falseArrests: 0,
          escapes: 0,
          timesJailed: 0,
          survivalMs: 0,
          roundsAsSeeker: 0,
          roundsAsHider: 0,
        },
      };
    });

    const firstVenue = venueOrder[0]!;
    const round = buildRoundState(seedPlayers, firstVenue, 1, config, rng, 0);

    return {
      seed,
      rngState: rng.rngState,
      config,
      phase: "HEAD_START",
      roundNumber: 1,
      totalRounds,
      venueOrder,
      venueId: firstVenue,
      elapsedMs: 0,
      phaseRemainingMs: CROWD_HEAD_START_MS,
      strikesRemaining: maxStrikes,
      maxStrikes,
      guestPool: round.guestPool,
      players: round.players,
      npcs: round.npcs,
      actorOrder: round.actorOrder,
      lastRoundSummary: null,
      roundHistory: [],
      log: [
        {
          id: "start_r1",
          text: `Round 1 at ${getCrowdVenue(firstVenue).name}! Hiders have 7s to blend in!`,
          atMs: 0,
        },
      ],
    };
  },

  validateAction(
    state: CrowdHuntState,
    playerId: string,
    action: CrowdAction
  ): ActionValidationResult {
    if (action.type === "TICK") {
      return state.phase === "FINISHED"
        ? { valid: false, code: "GAME_OVER", message: "Match already finished." }
        : { valid: true };
    }

    if (state.phase === "FINISHED") {
      return { valid: false, code: "GAME_OVER", message: "Match has ended." };
    }

    const player = state.players.find((p) => p.userId === playerId);
    if (!player) {
      return { valid: false, code: "UNKNOWN_PLAYER", message: "Not seated in this match." };
    }

    if (action.type === "CAPTURE") {
      if (state.phase !== "HUNTING") {
        return {
          valid: false,
          code: "NOT_HUNTING",
          message: "Wait until the Head Start finishes before capturing!",
        };
      }
      if (player.role !== "seeker") {
        return {
          valid: false,
          code: "NOT_SEEKER",
          message: "Only Seekers can capture suspects!",
        };
      }
      if (player.captureCooldownMs > 0) {
        return {
          valid: false,
          code: "CAPTURE_COOLDOWN",
          message: "Recovering from your last grab...",
        };
      }
      return { valid: true };
    }

    if (action.type === "BLEND_ACTION") {
      if (player.role !== "hider" || player.jailed) {
        return {
          valid: false,
          code: "CANNOT_BLEND",
          message: "Only free Hiders can perform blend activities.",
        };
      }
      return { valid: true };
    }

    return { valid: true };
  },

  applyAction(
    state: CrowdHuntState,
    playerId: string,
    action: CrowdAction
  ): ActionApplyResult<CrowdHuntState, CrowdEvent> {
    const events: CrowdEvent[] = [];
    const rng = { rngState: state.rngState };
    const venue = getCrowdVenue(state.venueId);

    // ==================== MOVE INPUT ====================
    if (action.type === "MOVE_INPUT") {
      const mag = Math.hypot(action.dx, action.dy);
      const nx = mag > 1 ? action.dx / mag : action.dx;
      const ny = mag > 1 ? action.dy / mag : action.dy;
      const movingNow = mag > 0.08;

      const nextPlayers = state.players.map((p) => {
        if (p.userId !== playerId) return p;
        return {
          ...p,
          inputDx: movingNow ? nx : 0,
          inputDy: movingNow ? ny : 0,
          wantSprint: Boolean(action.sprint) && movingNow && !p.jailed,
          // Moving immediately exits a sitting/sipping blend pose just like real NPCs
          activity: movingNow ? "none" : p.activity,
          activitySpotId: movingNow ? null : p.activitySpotId,
        };
      });
      return { state: { ...state, players: nextPlayers }, events };
    }

    // ==================== HIDER BLEND ACTION ====================
    if (action.type === "BLEND_ACTION") {
      const nextPlayers = state.players.map((p) => {
        if (p.userId !== playerId) return p;
        if (action.activity === "none") {
          return { ...p, activity: "none" as BlendActivity, activitySpotId: null };
        }
        const spot = findNearestActivitySpot(venue, p.x, p.y, 1.25);
        const requested = action.activity ?? "auto";
        if (requested === "auto") {
          if (spot) {
            return {
              ...p,
              x: spot.x,
              y: spot.y,
              facing: spot.facing,
              inputDx: 0,
              inputDy: 0,
              vx: 0,
              vy: 0,
              isMoving: false,
              sprinting: false,
              activity: spot.activity,
              activitySpotId: spot.id,
            };
          }
          // Toggle casual standing sip/wave anywhere on the floor
          const fallbackAct: BlendActivity =
            p.activity === "sip" ? "wave" : p.activity === "wave" ? "none" : "sip";
          return {
            ...p,
            inputDx: 0,
            inputDy: 0,
            vx: 0,
            vy: 0,
            isMoving: false,
            sprinting: false,
            activity: fallbackAct,
            activitySpotId: null,
          };
        }

        const snapSpot = spot && spot.activity === requested ? spot : null;
        return {
          ...p,
          x: snapSpot ? snapSpot.x : p.x,
          y: snapSpot ? snapSpot.y : p.y,
          facing: snapSpot ? snapSpot.facing : p.facing,
          inputDx: 0,
          inputDy: 0,
          vx: 0,
          vy: 0,
          isMoving: false,
          sprinting: false,
          activity: (p.activity === requested ? "none" : requested) as BlendActivity,
          activitySpotId: snapSpot ? snapSpot.id : null,
        };
      });
      return { state: { ...state, players: nextPlayers }, events };
    }

    // ==================== EMOTE BUBBLE ====================
    if (action.type === "EMOTE_BUBBLE") {
      const clean = action.text.trim().slice(0, 28);
      const nextPlayers = state.players.map((p) =>
        p.userId === playerId
          ? {
              ...p,
              speechBubble: clean ? { text: clean, expiresAtMs: state.elapsedMs + 2800 } : null,
            }
          : p
      );
      return { state: { ...state, players: nextPlayers }, events };
    }

    // ==================== SEEKER CAPTURE ====================
    if (action.type === "CAPTURE") {
      const seeker = state.players.find((p) => p.userId === playerId);
      if (!seeker || seeker.role !== "seeker" || state.phase !== "HUNTING") {
        return { state, events };
      }

      // Build candidate pool of all free Hiders + NPCs within capture range
      type Candidate =
        | { kind: "hider"; player: CrowdPlayer; dist: number }
        | { kind: "npc"; npc: CrowdNpc; dist: number };

      const candidates: Candidate[] = [];
      for (const p of state.players) {
        if (p.role !== "hider" || p.jailed) continue;
        const dist = Math.hypot(p.x - seeker.x, p.y - seeker.y);
        if (dist <= CROWD_CAPTURE_RANGE) {
          candidates.push({ kind: "hider", player: p, dist });
        }
      }
      for (const n of state.npcs) {
        const dist = Math.hypot(n.x - seeker.x, n.y - seeker.y);
        if (dist <= CROWD_CAPTURE_RANGE) {
          candidates.push({ kind: "npc", npc: n, dist });
        }
      }

      let chosen: Candidate | null = null;
      if (action.targetActorId) {
        chosen =
          candidates.find((c) =>
            c.kind === "hider"
              ? c.player.actorId === action.targetActorId
              : c.npc.actorId === action.targetActorId
          ) ?? null;
      }
      // A tap selects one guest. Only untargeted grabs use the nearest guest.
      if (!action.targetActorId && candidates.length > 0) {
        candidates.sort((a, b) => a.dist - b.dist);
        chosen = candidates[0]!;
      }

      if (!chosen) {
        // Swung at empty air — brief light cooldown, no Strike lost!
        const nextPlayers = state.players.map((p) =>
          p.userId === seeker.userId ? { ...p, captureCooldownMs: 450 } : p
        );
        return { state: { ...state, players: nextPlayers }, events };
      }

      if (chosen.kind === "hider") {
        const caught = chosen.player;
        const alreadyJailedCount = state.players.filter((p) => p.jailed).length;
        const jailSpot =
          venue.jailSpawns[alreadyJailedCount % Math.max(1, venue.jailSpawns.length)] ?? {
            x: 24.5,
            y: 2.5,
          };

        const nextPlayers = state.players.map((p) => {
          if (p.userId === caught.userId) {
            return {
              ...p,
              jailed: true,
              jailedAtMs: state.elapsedMs,
              x: jailSpot.x,
              y: jailSpot.y,
              vx: 0,
              vy: 0,
              inputDx: 0,
              inputDy: 0,
              isMoving: false,
              sprinting: false,
              activity: "none" as BlendActivity,
              activitySpotId: null,
              facing: "south" as Direction,
              speechBubble: { text: "Busted!", expiresAtMs: state.elapsedMs + 3000 },
              stats: {
                ...p.stats,
                timesJailed: p.stats.timesJailed + 1,
              },
            };
          }
          if (p.userId === seeker.userId) {
            return {
              ...p,
              captureCooldownMs: 900,
              speechBubble: { text: `Caught ${caught.displayName}!`, expiresAtMs: state.elapsedMs + 2400 },
              stats: {
                ...p.stats,
                captures: p.stats.captures + 1,
                score: p.stats.score + 120,
              },
            };
          }
          return p;
        });

        events.push({
          type: "HIDER_CAPTURED",
          seekerId: seeker.userId,
          seekerName: seeker.displayName,
          hiderId: caught.userId,
          hiderName: caught.displayName,
          x: caught.x,
          y: caught.y,
        });

        let nextState: CrowdHuntState = {
          ...state,
          rngState: rng.rngState,
          players: nextPlayers,
          log: [
            ...state.log.slice(-24),
            {
              id: `cap_${state.elapsedMs}_${caught.userId}`,
              text: `${seeker.displayName} captured ${caught.displayName} and sent them to Jail!`,
              atMs: state.elapsedMs,
            },
          ],
        };

        const remainingFree = nextPlayers.filter((p) => p.role === "hider" && !p.jailed).length;
        if (remainingFree === 0) {
          nextState = finalizeRound(nextState, "seekers", "all_jailed", events);
        }

        return { state: nextState, events };
      }

      // FALSE ARREST on innocent NPC! Deduct 1 shared Strike!
      const npcTarget = chosen.npc;
      const nextStrikes = Math.max(0, state.strikesRemaining - 1);
      const scold = NPC_SCOLD_LINES[randInt(rng, NPC_SCOLD_LINES.length)]!;

      const nextNpcs = state.npcs.map((n) =>
        n.actorId === npcTarget.actorId
          ? {
              ...n,
              speechBubble: { text: scold, expiresAtMs: state.elapsedMs + 2800 },
              state: "pause" as const,
              stateTimerMs: 1800,
              path: [],
            }
          : n
      );

      const nextPlayers = state.players.map((p) =>
        p.userId === seeker.userId
          ? {
              ...p,
              captureCooldownMs: 1400,
              speechBubble: { text: "Oops! Innocent guest!", expiresAtMs: state.elapsedMs + 2000 },
              stats: {
                ...p.stats,
                falseArrests: p.stats.falseArrests + 1,
              },
            }
          : p
      );

      events.push({
        type: "FALSE_ARREST",
        seekerId: seeker.userId,
        seekerName: seeker.displayName,
        npcActorId: npcTarget.actorId,
        strikesRemaining: nextStrikes,
        x: npcTarget.x,
        y: npcTarget.y,
      });

      let nextState: CrowdHuntState = {
        ...state,
        rngState: rng.rngState,
        strikesRemaining: nextStrikes,
        players: nextPlayers,
        npcs: nextNpcs,
        log: [
          ...state.log.slice(-24),
          {
            id: `miss_${state.elapsedMs}_${seeker.userId}`,
            text: `${seeker.displayName} grabbed an innocent guest! (${nextStrikes}/${state.maxStrikes} Strikes left)`,
            atMs: state.elapsedMs,
          },
        ],
      };

      if (nextStrikes <= 0) {
        nextState = finalizeRound(nextState, "hiders", "out_of_strikes", events);
      }

      return { state: nextState, events };
    }

    // ==================== REAL-TIME SIMULATION TICK ====================
    if (action.type === "TICK") {
      const dtMs = Math.max(16, Math.min(250, action.dtMs));
      const dtSec = dtMs / 1000;
      const nextElapsed = state.elapsedMs + dtMs;
      const nextPhaseRem = Math.max(0, state.phaseRemainingMs - dtMs);

      // Update player positions, stamina, cooldowns & survival scoring
      const allowGuardGate = state.phase === "HUNTING";
      const nextPlayers = state.players.map((p) => {
        let speechBubble = p.speechBubble;
        if (speechBubble && nextElapsed >= speechBubble.expiresAtMs) {
          speechBubble = null;
        }
        const captureCooldownMs = Math.max(0, p.captureCooldownMs - dtMs);

        // Award steady survival points to free Hiders during HUNTING (+1 pt per second)
        let survivalMs = p.stats.survivalMs;
        let score = p.stats.score;
        if (state.phase === "HUNTING" && p.role === "hider" && !p.jailed) {
          const prevSec = Math.floor(survivalMs / 1000);
          survivalMs += dtMs;
          const nextSec = Math.floor(survivalMs / 1000);
          if (nextSec > prevSec) {
            score += nextSec - prevSec;
          }
        }

        // During ROUND_END freeze movement cleanly
        if (state.phase === "ROUND_END") {
          return {
            ...p,
            vx: 0,
            vy: 0,
            isMoving: false,
            sprinting: false,
            captureCooldownMs,
            speechBubble,
            stats: { ...p.stats, survivalMs, score },
          };
        }

        // Sprint energy management
        let sprintEnergy = p.sprintEnergy;
        let sprintLockedUntilMs = p.sprintLockedUntilMs;
        const canSprint =
          p.wantSprint &&
          !p.jailed &&
          nextElapsed >= sprintLockedUntilMs &&
          sprintEnergy > 4;
        let sprinting = false;
        if (canSprint) {
          sprinting = true;
          sprintEnergy = Math.max(0, sprintEnergy - 40 * dtSec);
          if (sprintEnergy <= 0) {
            sprintLockedUntilMs = nextElapsed + 2200;
          }
        } else {
          sprintEnergy = Math.min(100, sprintEnergy + 20 * dtSec);
        }

        const speed = p.jailed
          ? CROWD_WALK_SPEED * 0.85
          : p.role === "seeker"
            ? sprinting
              ? CROWD_SEEKER_SPRINT_SPEED
              : CROWD_SEEKER_WALK_SPEED
            : sprinting
              ? CROWD_HIDER_SPRINT_SPEED
              : CROWD_WALK_SPEED;

        const moving = Math.hypot(p.inputDx, p.inputDy) > 0.06;
        let x = p.x;
        let y = p.y;
        let vx = 0;
        let vy = 0;
        let facing = p.facing;

        if (moving) {
          vx = p.inputDx * speed;
          vy = p.inputDy * speed;
          const moved = moveWithSlide(venue, x, y, vx * dtSec, vy * dtSec, {
            allowGuardGate: p.role === "seeker" ? allowGuardGate : false,
            insideJail: p.jailed,
          });
          x = moved.x;
          y = moved.y;
          facing = dirFromVector(p.inputDx, p.inputDy, facing);
        }

        return {
          ...p,
          x,
          y,
          vx,
          vy,
          facing,
          isMoving: moving,
          sprinting,
          sprintEnergy,
          sprintLockedUntilMs,
          captureCooldownMs,
          speechBubble,
          stats: { ...p.stats, survivalMs, score },
        };
      });

      // Advance autonomous NPCs during HEAD_START and HUNTING
      const occupiedSpots = new Set<string>();
      for (const p of nextPlayers) {
        if (p.activitySpotId) occupiedSpots.add(p.activitySpotId);
      }
      for (const n of state.npcs) {
        if (n.activitySpotId) occupiedSpots.add(n.activitySpotId);
        if (n.targetSpotId) occupiedSpots.add(n.targetSpotId);
      }

      const nextNpcs =
        state.phase === "ROUND_END"
          ? state.npcs
          : state.npcs.map((n) => advanceNpc(n, venue, dtMs, nextElapsed, rng, occupiedSpots));

      let nextState: CrowdHuntState = {
        ...state,
        rngState: rng.rngState,
        elapsedMs: nextElapsed,
        phaseRemainingMs: nextPhaseRem,
        players: nextPlayers,
        npcs: nextNpcs,
      };

      // Phase transitions
      if (state.phase === "HEAD_START" && nextPhaseRem <= 0) {
        events.push({
          type: "HUNT_STARTED",
          roundNumber: state.roundNumber,
          venueId: state.venueId,
        });
        nextState = {
          ...nextState,
          phase: "HUNTING",
          phaseRemainingMs: state.config.huntSeconds * 1000,
          log: [
            ...nextState.log.slice(-24),
            {
              id: `hunt_r${state.roundNumber}`,
              text: `The Guard Post is open — Seekers are on the prowl!`,
              atMs: nextElapsed,
            },
          ],
        };
      } else if (state.phase === "HUNTING" && nextPhaseRem <= 0) {
        nextState = finalizeRound(nextState, "hiders", "time_up", events);
      } else if (state.phase === "ROUND_END" && nextPhaseRem <= 0) {
        if (state.roundNumber >= state.totalRounds) {
          const topScore = Math.max(...nextState.players.map((p) => p.stats.score));
          const winnerIds = nextState.players
            .filter((p) => p.stats.score === topScore)
            .map((p) => p.userId);
          events.push({ type: "MATCH_FINISHED", winnerIds });
          nextState = {
            ...nextState,
            phase: "FINISHED",
            phaseRemainingMs: 0,
          };
        } else {
          // Rotate to next round, fresh venue & rotated Seekers!
          const nextRoundNumber = state.roundNumber + 1;
          const nextVenue =
            state.venueOrder[(nextRoundNumber - 1) % state.venueOrder.length]!;
          const fresh = buildRoundState(
            nextState.players,
            nextVenue,
            nextRoundNumber,
            state.config,
            rng,
            nextElapsed
          );
          nextState = {
            ...nextState,
            rngState: rng.rngState,
            phase: "HEAD_START",
            roundNumber: nextRoundNumber,
            venueId: nextVenue,
            phaseRemainingMs: CROWD_HEAD_START_MS,
            strikesRemaining: state.maxStrikes,
            guestPool: fresh.guestPool,
            players: fresh.players,
            npcs: fresh.npcs,
            actorOrder: fresh.actorOrder,
            lastRoundSummary: null,
            log: [
              ...nextState.log.slice(-24),
              {
                id: `start_r${nextRoundNumber}`,
                text: `Round ${nextRoundNumber} at ${getCrowdVenue(nextVenue).name}! New Seekers — 7s Head Start!`,
                atMs: nextElapsed,
              },
            ],
          };
        }
      }

      return { state: nextState, events };
    }

    return { state, events };
  },

  getPublicState(state: CrowdHuntState): CrowdPublicState {
    const venue = getCrowdVenue(state.venueId);
    const revealAll = state.phase === "ROUND_END" || state.phase === "FINISHED";

    const byActorId = new Map<string, PublicCrowdActor>();

    for (const p of state.players) {
      if (p.role === "seeker") {
        byActorId.set(p.actorId, {
          actorId: p.actorId,
          kind: "seeker",
          disguiseIndex: p.disguiseIndex,
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
          vx: Math.round(p.vx * 100) / 100,
          vy: Math.round(p.vy * 100) / 100,
          facing: p.facing,
          isMoving: p.isMoving,
          sprinting: p.sprinting,
          activity: "none",
          speechBubble: p.speechBubble?.text ?? null,
          displayName: p.displayName,
          userId: p.userId,
          avatarConfig: p.avatarConfig,
          revealedRole: "seeker",
        });
      } else if (p.jailed) {
        byActorId.set(p.actorId, {
          actorId: p.actorId,
          kind: "jailed",
          disguiseIndex: p.disguiseIndex,
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
          vx: Math.round(p.vx * 100) / 100,
          vy: Math.round(p.vy * 100) / 100,
          facing: p.facing,
          isMoving: p.isMoving,
          sprinting: false,
          activity: "none",
          speechBubble: p.speechBubble?.text ?? null,
          displayName: p.displayName,
          userId: p.userId,
          revealedRole: "hider",
        });
      } else {
        // FREE HIDER: 100% indistinguishable from NPCs unless round ended!
        byActorId.set(p.actorId, {
          actorId: p.actorId,
          kind: "guest",
          disguiseIndex: p.disguiseIndex,
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
          vx: Math.round(p.vx * 100) / 100,
          vy: Math.round(p.vy * 100) / 100,
          facing: p.facing,
          isMoving: p.isMoving,
          sprinting: p.sprinting,
          activity: p.activity,
          speechBubble: p.speechBubble?.text ?? null,
          ...(revealAll
            ? {
                displayName: p.displayName,
                userId: p.userId,
                revealedRole: "hider" as const,
              }
            : {}),
        });
      }
    }

    for (const n of state.npcs) {
      byActorId.set(n.actorId, {
        actorId: n.actorId,
        kind: "guest",
        disguiseIndex: n.disguiseIndex,
        x: Math.round(n.x * 100) / 100,
        y: Math.round(n.y * 100) / 100,
        vx: Math.round(n.vx * 100) / 100,
        vy: Math.round(n.vy * 100) / 100,
        facing: n.facing,
        isMoving: n.isMoving,
        sprinting: false,
        activity: n.activity,
        speechBubble: n.speechBubble?.text ?? null,
      });
    }

    const actors: PublicCrowdActor[] = [];
    for (const id of state.actorOrder) {
      const a = byActorId.get(id);
      if (a) actors.push(a);
    }

    const hiders = state.players.filter((p) => p.role === "hider");
    const hidersJailed = hiders.filter((p) => p.jailed).length;

    return {
      phase: state.phase,
      roundNumber: state.roundNumber,
      totalRounds: state.totalRounds,
      venueId: state.venueId,
      venueName: venue.name,
      venueSubtitle: venue.subtitle,
      elapsedMs: state.elapsedMs,
      phaseRemainingMs: state.phaseRemainingMs,
      strikesRemaining: state.strikesRemaining,
      maxStrikes: state.maxStrikes,
      hidersTotal: hiders.length,
      hidersJailed,
      guestPool: state.guestPool,
      actors,
      scoreboard: state.players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        role: p.role,
        jailed: p.jailed,
        score: p.stats.score,
        captures: p.stats.captures,
        escapes: p.stats.escapes,
        falseArrests: p.stats.falseArrests,
        survivalSec: Math.floor(p.stats.survivalMs / 1000),
      })),
      lastRoundSummary: state.lastRoundSummary,
      log: state.log.slice(-8),
    };
  },

  getPrivateState(state: CrowdHuntState, playerId: string): CrowdPrivateState {
    const player = state.players.find((p) => p.userId === playerId);
    const venue = getCrowdVenue(state.venueId);
    if (!player) {
      return {
        myUserId: playerId,
        myActorId: "",
        myRole: "hider",
        myJailed: false,
        myDisguiseIndex: 0,
        mySprintEnergy: 100,
        myCaptureCooldownMs: 0,
        myActivity: "none",
        nearbyActivitySpotId: null,
        nearbyActivityKind: null,
        fellowHiderActorIds: [],
      };
    }

    const nearSpot =
      player.role === "hider" && !player.jailed
        ? findNearestActivitySpot(venue, player.x, player.y, 1.25)
        : null;

    const fellowHiderActorIds =
      player.role === "hider"
        ? state.players
            .filter((p) => p.role === "hider" && p.userId !== player.userId && !p.jailed)
            .map((p) => p.actorId)
        : [];

    return {
      myUserId: player.userId,
      myActorId: player.actorId,
      myRole: player.role,
      myJailed: player.jailed,
      myDisguiseIndex: player.disguiseIndex,
      mySprintEnergy: Math.round(player.sprintEnergy),
      myCaptureCooldownMs: player.captureCooldownMs,
      myActivity: player.activity,
      nearbyActivitySpotId: nearSpot?.id ?? null,
      nearbyActivityKind: nearSpot?.activity ?? null,
      fellowHiderActorIds,
    };
  },

  onTurnTimeout(state: CrowdHuntState): ActionApplyResult<CrowdHuntState, CrowdEvent> {
    return { state, events: [] };
  },

  getDisplayState(state: CrowdHuntState): CrowdDisplayState {
    const venue = getCrowdVenue(state.venueId);
    const hiders = state.players.filter((p) => p.role === "hider");
    return {
      phase: state.phase,
      roundNumber: state.roundNumber,
      totalRounds: state.totalRounds,
      venueId: state.venueId,
      venueName: venue.name,
      strikesRemaining: state.strikesRemaining,
      hidersJailed: hiders.filter((p) => p.jailed).length,
      hidersTotal: hiders.length,
    };
  },

  isGameCompleted(state: CrowdHuntState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: CrowdHuntState): GameResultSummary | null {
    if (state.phase !== "FINISHED") return null;
    const sorted = [...state.players].sort((a, b) => {
      if (b.stats.score !== a.stats.score) return b.stats.score - a.stats.score;
      if (b.stats.captures !== a.stats.captures) return b.stats.captures - a.stats.captures;
      return b.stats.escapes - a.stats.escapes;
    });
    const topScore = sorted[0]?.stats.score ?? 0;
    const winners = sorted.filter((p) => p.stats.score === topScore);

    return {
      winningTeam: winners.length === 1 ? winners[0]!.displayName : "Shared Crown",
      headline:
        winners.length === 1
          ? `${winners[0]!.displayName} crowned Master of Disguise & Deduction!`
          : `Tie at ${topScore} pts — ${winners.map((w) => w.displayName).join(" & ")} share the crown!`,
      players: sorted.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        score: p.stats.score,
        isWinner: p.stats.score === topScore,
        roleLabel: `${p.stats.captures} caught · ${p.stats.escapes} escaped`,
      })),
    };
  },
};
