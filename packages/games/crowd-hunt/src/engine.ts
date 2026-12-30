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
  buildCrowdTaskLabel,
  findVenuePath,
  getCrowdVenue,
  getRoomNameAt,
  getVenueTile,
  isVenueTileSolid,
} from "./maps.js";
import {
  CROWD_ANTI_CAMP_REPEAT_MS,
  CROWD_ANTI_CAMP_THRESHOLD_MS,
  CROWD_CAPTURE_RANGE,
  CROWD_CAPTURE_TIME_BONUS_MS,
  CROWD_CAPTURE_TIME_CAP_OVERAGE_MS,
  CROWD_DEFAULT_HUNT_SECONDS,
  CROWD_HEAD_START_MS,
  CROWD_HIDER_SPRINT_SPEED,
  CROWD_MAX_STRIKES,
  CROWD_MIN_ACTOR_SEPARATION,
  CROWD_ROUND_END_MS,
  CROWD_SEEKER_SPRINT_SPEED,
  CROWD_SEEKER_WALK_SPEED,
  CROWD_SPOT_OCCUPANCY_RADIUS,
  CROWD_TASKS_PER_HIDER,
  CROWD_TASK_POINTS,
  CROWD_TASK_RANGE,
  CROWD_TASK_REQUIRED_MS,
  CROWD_WALK_SPEED,
  type ActivitySpot,
  type BlendActivity,
  type CrowdAction,
  type CrowdConfig,
  type CrowdEvent,
  type CrowdHiderTask,
  type CrowdHuntSeconds,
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

const ANTI_CAMP_BUBBLES = ["*ahem*", "*checks watch*", "*fidgets*"] as const;

const NPC_ACTIVITY_BUBBLES: Record<Exclude<BlendActivity, "none">, readonly string[]> = {
  sip: ["☕", "🍵"],
  browse: ["📖", "✨"],
  sit: ["🪑", "☕", "✨"],
  wave: ["👋", "🎵"],
};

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

function facingUnitVector(dir: Direction): { x: number; y: number } {
  switch (dir) {
    case "north":
      return { x: 0, y: -1 };
    case "south":
      return { x: 0, y: 1 };
    case "east":
      return { x: 1, y: 0 };
    case "west":
      return { x: -1, y: 0 };
  }
}

interface ActorPositionRef {
  actorId: string;
  x: number;
  y: number;
  activitySpotId: string | null;
}

function collectActiveUnjailedActorRefs(
  players: readonly CrowdPlayer[],
  npcs: readonly CrowdNpc[]
): ActorPositionRef[] {
  const refs: ActorPositionRef[] = [];
  for (const p of players) {
    if (p.jailed) continue;
    refs.push({
      actorId: p.actorId,
      x: p.x,
      y: p.y,
      activitySpotId: p.activitySpotId,
    });
  }
  for (const n of npcs) {
    refs.push({
      actorId: n.actorId,
      x: n.x,
      y: n.y,
      activitySpotId: n.activitySpotId,
    });
  }
  return refs;
}

function isSpotOccupiedByOther(
  spot: ActivitySpot,
  actors: readonly ActorPositionRef[],
  excludeActorId: string,
  radius = CROWD_SPOT_OCCUPANCY_RADIUS
): boolean {
  for (const a of actors) {
    if (a.actorId === excludeActorId) continue;
    if (a.activitySpotId === spot.id) return true;
    if (Math.hypot(a.x - spot.x, a.y - spot.y) <= radius) return true;
  }
  return false;
}

function findNearestAvailableActivitySpot(
  venue: CrowdVenueMap,
  x: number,
  y: number,
  actors: readonly ActorPositionRef[],
  excludeActorId: string,
  maxDist = 1.25,
  requiredActivity?: Exclude<BlendActivity, "none">
): ActivitySpot | null {
  let best: ActivitySpot | null = null;
  let bestD = maxDist;
  for (const spot of venue.activitySpots) {
    if (requiredActivity && spot.activity !== requiredActivity) continue;
    const d = Math.hypot(spot.x - x, spot.y - y);
    if (d <= bestD && !isSpotOccupiedByOther(spot, actors, excludeActorId)) {
      bestD = d;
      best = spot;
    }
  }
  return best;
}

function findNearestIncompleteTask(
  player: CrowdPlayer,
  maxDist = CROWD_TASK_RANGE
): CrowdHiderTask | null {
  let best: CrowdHiderTask | null = null;
  let bestD = maxDist;
  for (const task of player.tasks) {
    if (task.completed) continue;
    const d = Math.hypot(task.x - player.x, task.y - player.y);
    if (d <= bestD) {
      bestD = d;
      best = task;
    }
  }
  return best;
}

function computeTeamTaskProgress(players: readonly CrowdPlayer[]): {
  completed: number;
  total: number;
} {
  const hiders = players.filter((p) => p.role === "hider");
  const living = hiders.filter((p) => !p.jailed);
  const cohort = living.length > 0 ? living : hiders;
  let completed = 0;
  let total = 0;
  for (const h of cohort) {
    for (const t of h.tasks) {
      total += 1;
      if (t.completed) completed += 1;
    }
  }
  return { completed, total };
}

interface SepBody {
  kind: "player" | "npc";
  index: number;
  x: number;
  y: number;
  allowGuardGate: boolean;
  insideJail: boolean;
  anchored: boolean;
}

function pushBodySafe(
  venue: CrowdVenueMap,
  body: SepBody,
  dx: number,
  dy: number
): void {
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  const maxChunk = 0.22;
  const steps = Math.max(1, Math.ceil(dist / maxChunk));
  const sx = dx / steps;
  const sy = dy / steps;
  const opts = { allowGuardGate: body.allowGuardGate, insideJail: body.insideJail };
  for (let s = 0; s < steps; s++) {
    const moved = moveWithSlide(venue, body.x, body.y, sx, sy, opts);
    body.x = moved.x;
    body.y = moved.y;
  }
}

function separateBodies(
  venue: CrowdVenueMap,
  bodies: SepBody[],
  minSep: number
): void {
  const n = bodies.length;
  if (n < 2) return;

  for (let iter = 0; iter < 8; iter++) {
    let hadOverlap = false;
    for (let i = 0; i < n; i++) {
      const a = bodies[i]!;
      for (let j = i + 1; j < n; j++) {
        const b = bodies[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) >= minSep || Math.abs(dy) >= minSep) continue;

        const dist = Math.hypot(dx, dy);
        if (dist >= minSep) continue;
        hadOverlap = true;

        let nx: number;
        let ny: number;
        if (dist >= 0.001) {
          nx = dx / dist;
          ny = dy / dist;
        } else {
          const angle = (((i * 7 + j * 13 + iter * 5) % 8) * Math.PI) / 4;
          nx = Math.cos(angle);
          ny = Math.sin(angle);
        }

        const overlap = minSep - dist + 0.008;

        if (a.anchored && !b.anchored) {
          pushBodySafe(venue, b, nx * overlap, ny * overlap);
          const rem = minSep - Math.hypot(b.x - a.x, b.y - a.y);
          if (rem > 0.002) {
            pushBodySafe(venue, a, -nx * (rem + 0.004), -ny * (rem + 0.004));
          }
        } else if (b.anchored && !a.anchored) {
          pushBodySafe(venue, a, -nx * overlap, -ny * overlap);
          const rem = minSep - Math.hypot(b.x - a.x, b.y - a.y);
          if (rem > 0.002) {
            pushBodySafe(venue, b, nx * (rem + 0.004), ny * (rem + 0.004));
          }
        } else {
          const half = overlap * 0.5;
          pushBodySafe(venue, a, -nx * half, -ny * half);
          pushBodySafe(venue, b, nx * half, ny * half);
          const rem = minSep - Math.hypot(b.x - a.x, b.y - a.y);
          if (rem > 0.002) {
            const extra = rem * 0.7 + 0.004;
            pushBodySafe(venue, a, -nx * extra, -ny * extra);
            pushBodySafe(venue, b, nx * extra, ny * extra);
          }
        }

        // Narrow corridor perpendicular slide fallback if wall-blocked along separation axis
        const afterDist = Math.hypot(b.x - a.x, b.y - a.y);
        if (afterDist < minSep - 0.005) {
          const px = -ny;
          const py = nx;
          const perpPush = (minSep - afterDist) * 0.65 + 0.06;
          pushBodySafe(venue, a, -px * perpPush, -py * perpPush);
          pushBodySafe(venue, b, px * perpPush, py * perpPush);
        }
      }
    }
    if (!hadOverlap) break;
  }
}

function resolveActorSeparation(
  venue: CrowdVenueMap,
  players: CrowdPlayer[],
  npcs: CrowdNpc[],
  allowGuardGate: boolean
): { players: CrowdPlayer[]; npcs: CrowdNpc[] } {
  const unjailedBodies: SepBody[] = [];
  const jailedBodies: SepBody[] = [];

  for (let i = 0; i < players.length; i++) {
    const p = players[i]!;
    if (p.jailed) {
      jailedBodies.push({
        kind: "player",
        index: i,
        x: p.x,
        y: p.y,
        allowGuardGate: false,
        insideJail: true,
        anchored: false,
      });
    } else {
      unjailedBodies.push({
        kind: "player",
        index: i,
        x: p.x,
        y: p.y,
        allowGuardGate: p.role === "seeker" ? allowGuardGate : false,
        insideJail: false,
        anchored: !p.isMoving && p.activity !== "none",
      });
    }
  }

  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i]!;
    unjailedBodies.push({
      kind: "npc",
      index: i,
      x: n.x,
      y: n.y,
      allowGuardGate: false,
      insideJail: false,
      anchored: !n.isMoving && n.state === "activity",
    });
  }

  separateBodies(venue, unjailedBodies, CROWD_MIN_ACTOR_SEPARATION);
  separateBodies(venue, jailedBodies, 0.56);

  const spotById = new Map<string, ActivitySpot>();
  for (const s of venue.activitySpots) {
    spotById.set(s.id, s);
  }

  const outPlayers = [...players];
  const outNpcs = [...npcs];

  for (const b of [...unjailedBodies, ...jailedBodies]) {
    if (b.kind === "player") {
      const p = outPlayers[b.index]!;
      let nextSpotId = p.activitySpotId;
      if (nextSpotId) {
        const sp = spotById.get(nextSpotId);
        if (!sp || Math.hypot(b.x - sp.x, b.y - sp.y) > 0.72) {
          nextSpotId = null;
        }
      }
      if (b.x !== p.x || b.y !== p.y || nextSpotId !== p.activitySpotId) {
        outPlayers[b.index] = {
          ...p,
          x: b.x,
          y: b.y,
          activitySpotId: nextSpotId,
        };
      }
    } else {
      const n = outNpcs[b.index]!;
      let nextSpotId = n.activitySpotId;
      if (nextSpotId) {
        const sp = spotById.get(nextSpotId);
        if (!sp || Math.hypot(b.x - sp.x, b.y - sp.y) > 0.72) {
          nextSpotId = null;
        }
      }
      if (b.x !== n.x || b.y !== n.y || nextSpotId !== n.activitySpotId) {
        outNpcs[b.index] = {
          ...n,
          x: b.x,
          y: b.y,
          activitySpotId: nextSpotId,
        };
      }
    }
  }

  return { players: outPlayers, npcs: outNpcs };
}

function assignTasksForHider(
  venue: CrowdVenueMap,
  roundNumber: number,
  seatIndex: number,
  spawnRoomName: string,
  spawnSpotId: string | null,
  usedTaskSpotIds: Set<string>,
  rng: { rngState: number }
): CrowdHiderTask[] {
  const spotsByRoom = new Map<string, ActivitySpot[]>();
  for (const spot of venue.activitySpots) {
    const list = spotsByRoom.get(spot.roomName) ?? [];
    list.push(spot);
    spotsByRoom.set(spot.roomName, list);
  }

  const allRooms = Array.from(spotsByRoom.keys());
  const otherRooms = shuffleArray(
    allRooms.filter((r) => r !== spawnRoomName),
    rng
  );
  const candidateRooms =
    otherRooms.length >= CROWD_TASKS_PER_HIDER
      ? otherRooms
      : [...otherRooms, ...allRooms.filter((r) => r === spawnRoomName)];

  const chosenRooms = candidateRooms.slice(
    0,
    Math.min(CROWD_TASKS_PER_HIDER, candidateRooms.length)
  );
  const tasks: CrowdHiderTask[] = [];

  for (let i = 0; i < chosenRooms.length; i++) {
    const room = chosenRooms[i]!;
    const roomSpots = spotsByRoom.get(room) ?? [];
    if (roomSpots.length === 0) continue;

    const freshSpots = roomSpots.filter(
      (s) => s.id !== spawnSpotId && !usedTaskSpotIds.has(s.id)
    );
    const nonSpawnSpots = roomSpots.filter((s) => s.id !== spawnSpotId);
    const pool =
      freshSpots.length > 0
        ? freshSpots
        : nonSpawnSpots.length > 0
          ? nonSpawnSpots
          : roomSpots;

    const chosen = pool[randInt(rng, pool.length)]!;
    usedTaskSpotIds.add(chosen.id);

    tasks.push({
      id: `t_${roundNumber}_${seatIndex}_${i + 1}`,
      spotId: chosen.id,
      roomName: chosen.roomName,
      activity: chosen.activity,
      label: buildCrowdTaskLabel(venue.id, chosen),
      x: chosen.x,
      y: chosen.y,
      progressMs: 0,
      requiredMs: CROWD_TASK_REQUIRED_MS,
      completed: false,
    });
  }

  return tasks;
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

function sweepMoveValidated(
  venue: CrowdVenueMap,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  maxDist: number,
  options: { allowGuardGate: boolean; insideJail: boolean }
): { x: number; y: number; movedDist: number } {
  const rawDx = targetX - startX;
  const rawDy = targetY - startY;
  const rawDist = Math.hypot(rawDx, rawDy);
  if (rawDist < 1e-4 || maxDist <= 1e-4) {
    return { x: startX, y: startY, movedDist: 0 };
  }
  const allowed = Math.min(rawDist, maxDist);
  const scale = allowed / rawDist;
  const totalDx = rawDx * scale;
  const totalDy = rawDy * scale;
  const steps = Math.max(1, Math.ceil(allowed / 0.18));
  const stepDx = totalDx / steps;
  const stepDy = totalDy / steps;
  let cx = startX;
  let cy = startY;
  for (let i = 0; i < steps; i++) {
    const next = moveWithSlide(venue, cx, cy, stepDx, stepDy, options);
    if (next.x === cx && next.y === cy) break;
    cx = next.x;
    cy = next.y;
  }
  return { x: cx, y: cy, movedDist: Math.hypot(cx - startX, cy - startY) };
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
  const usedTaskSpotIds = new Set<string>();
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
        tasks: [],
        activeTaskId: null,
        currentRoomName: "",
        timeSinceTaskOrRoomMs: 0,
        antiCampNextBubbleMs: CROWD_ANTI_CAMP_THRESHOLD_MS,
        clientPosTickSynced: false,
        moveBudgetTiles: CROWD_SEEKER_SPRINT_SPEED * 0.45,
        stats: {
          ...p.stats,
          roundsAsSeeker: p.stats.roundsAsSeeker + 1,
        },
      };
    }

    // Hider spawns scattered right inside the active crowd!
    const spawn = claimSpawn();
    const actorId = opaqueGuestIds[nextGuestIdIdx++] ?? `g_${roundNumber}_h${idx}`;
    const spawnRoomName = spawn.spot?.roomName ?? getRoomNameAt(venue, spawn.x, spawn.y);
    const tasks = assignTasksForHider(
      venue,
      roundNumber,
      p.seatIndex,
      spawnRoomName,
      spawn.spot?.id ?? null,
      usedTaskSpotIds,
      rng
    );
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
      tasks,
      activeTaskId: null,
      currentRoomName: spawnRoomName,
      timeSinceTaskOrRoomMs: 0,
      antiCampNextBubbleMs: CROWD_ANTI_CAMP_THRESHOLD_MS,
      clientPosTickSynced: false,
      moveBudgetTiles: CROWD_HIDER_SPRINT_SPEED * 0.45,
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
    const startWithActivity = Boolean(spawn.spot) && randFloat(rng) < 0.65;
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
      stateTimerMs: startWithActivity
        ? 3000 + randInt(rng, 4000)
        : 1000 + randInt(rng, 3200),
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
  occupiedSpots: Set<string>,
  actorRefs: readonly ActorPositionRef[]
): CrowdNpc {
  let speechBubble = npc.speechBubble;
  if (speechBubble && elapsedMs >= speechBubble.expiresAtMs) {
    speechBubble = null;
  }

  const dtSec = dtMs / 1000;

  if (npc.state === "stroll" && npc.path.length > 0) {
    // Prevent NPC from walking onto a spot that became occupied by a Hider or another NPC!
    if (npc.path.length === 1 && npc.targetSpotId) {
      const targetSpot = venue.activitySpots.find((s) => s.id === npc.targetSpotId) ?? null;
      if (targetSpot && isSpotOccupiedByOther(targetSpot, actorRefs, npc.actorId)) {
        return {
          ...npc,
          vx: 0,
          vy: 0,
          isMoving: false,
          activity: "none",
          activitySpotId: null,
          state: "pause",
          stateTimerMs: 700 + randInt(rng, 1000),
          path: [],
          targetSpotId: null,
          speechBubble,
        };
      }
    }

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
        if (spot && !isSpotOccupiedByOther(spot, actorRefs, npc.actorId)) {
          occupiedSpots.add(spot.id);
          const icons = NPC_ACTIVITY_BUBBLES[spot.activity];
          return {
            ...npc,
            x: spot.x,
            y: spot.y,
            vx: 0,
            vy: 0,
            facing: spot.facing,
            isMoving: false,
            activity: spot.activity,
            activitySpotId: spot.id,
            state: "activity",
            stateTimerMs: 3000 + randInt(rng, 4000),
            path: [],
            targetSpotId: null,
            speechBubble:
              randFloat(rng) < 0.35
                ? {
                    text: icons[randInt(rng, icons.length)]!,
                    expiresAtMs: elapsedMs + 2200,
                  }
                : speechBubble,
          };
        }
        return {
          ...npc,
          x: spot ? npc.x : wp.x,
          y: spot ? npc.y : wp.y,
          vx: 0,
          vy: 0,
          facing,
          isMoving: false,
          activity: "none",
          activitySpotId: null,
          state: "pause",
          stateTimerMs: spot ? 700 + randInt(rng, 1100) : 1400 + randInt(rng, 2800),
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

  // Pick next destination (88% an open room activity spot, 12% a brief casual look/wave)
  if (npc.activitySpotId) {
    occupiedSpots.delete(npc.activitySpotId);
  }

  const openSpots = venue.activitySpots.filter(
    (s) => !occupiedSpots.has(s.id) && !isSpotOccupiedByOther(s, actorRefs, npc.actorId)
  );
  if (openSpots.length > 0 && randFloat(rng) < 0.88) {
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
    stateTimerMs: 1800 + randInt(rng, 2600),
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
        : reason === "tasks_completed"
          ? `Round ${state.roundNumber}: Hiders completed all venue tasks and escaped!`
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
    const rawHuntSec = Number(rawConfig?.huntSeconds ?? CROWD_DEFAULT_HUNT_SECONDS);
    const huntSeconds: CrowdHuntSeconds =
      rawHuntSec === 90
        ? 90
        : rawHuntSec === 120
          ? 120
          : rawHuntSec === 150
            ? 150
            : CROWD_DEFAULT_HUNT_SECONDS;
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
        tasks: [],
        activeTaskId: null,
        currentRoomName: "",
        timeSinceTaskOrRoomMs: 0,
        antiCampNextBubbleMs: CROWD_ANTI_CAMP_THRESHOLD_MS,
        clientPosTickSynced: false,
        moveBudgetTiles: CROWD_SEEKER_SPRINT_SPEED * 0.45,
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
      const movingNow = mag > 0.02;
      const allowGuardGate = state.phase === "HUNTING";
      const activePhase = state.phase === "HEAD_START" || state.phase === "HUNTING";

      const nextPlayers = state.players.map((p) => {
        if (p.userId !== playerId) return p;
        const nextSeq =
          typeof action.seq === "number"
            ? Math.max(p.lastMoveSeq ?? 0, action.seq)
            : p.lastMoveSeq ?? 0;
        const wantSprint = Boolean(action.sprint) && movingNow && !p.jailed;
        const canSprint =
          wantSprint &&
          state.elapsedMs >= p.sprintLockedUntilMs &&
          p.sprintEnergy > 4;
        const speed = p.jailed
          ? CROWD_WALK_SPEED * 0.85
          : p.role === "seeker"
            ? canSprint
              ? CROWD_SEEKER_SPRINT_SPEED
              : CROWD_SEEKER_WALK_SPEED
            : canSprint
              ? CROWD_HIDER_SPRINT_SPEED
              : CROWD_WALK_SPEED;

        let x = p.x;
        let y = p.y;
        let moveBudgetTiles = p.moveBudgetTiles ?? speed * 0.45;
        let clientPosTickSynced = p.clientPosTickSynced ?? false;
        let vx = p.vx;
        let vy = p.vy;
        let isMoving = p.isMoving;
        let sprinting = p.sprinting;
        const facing = movingNow ? dirFromVector(nx, ny, p.facing) : p.facing;

        if (
          activePhase &&
          typeof action.x === "number" &&
          typeof action.y === "number"
        ) {
          const swept = sweepMoveValidated(
            venue,
            p.x,
            p.y,
            action.x,
            action.y,
            Math.max(0, moveBudgetTiles),
            {
              allowGuardGate: p.role === "seeker" ? allowGuardGate : false,
              insideJail: p.jailed,
            }
          );
          x = swept.x;
          y = swept.y;
          moveBudgetTiles = Math.max(0, moveBudgetTiles - swept.movedDist);
          clientPosTickSynced = true;
          vx = movingNow ? nx * speed : 0;
          vy = movingNow ? ny * speed : 0;
          isMoving = movingNow;
          sprinting = canSprint && movingNow;
        }

        return {
          ...p,
          x,
          y,
          vx,
          vy,
          facing,
          isMoving,
          sprinting,
          inputDx: movingNow ? nx : 0,
          inputDy: movingNow ? ny : 0,
          wantSprint,
          lastMoveSeq: nextSeq,
          clientPosTickSynced,
          moveBudgetTiles,
          // Moving immediately exits a sitting/sipping blend pose just like real NPCs
          activity: movingNow ? "none" : p.activity,
          activitySpotId: movingNow ? null : p.activitySpotId,
          activeTaskId: movingNow ? null : p.activeTaskId,
        };
      });
      return { state: { ...state, players: nextPlayers }, events };
    }

    // ==================== HIDER BLEND ACTION ====================
    if (action.type === "BLEND_ACTION") {
      const activeRefs = collectActiveUnjailedActorRefs(state.players, state.npcs);
      const nextPlayers = state.players.map((p) => {
        if (p.userId !== playerId) return p;
        if (action.activity === "none") {
          return {
            ...p,
            activity: "none" as BlendActivity,
            activitySpotId: null,
            activeTaskId: null,
          };
        }

        const requested = action.activity ?? "auto";
        if (requested === "auto") {
          // Prefer completing a nearby assigned task spot first without ever overlapping an occupant!
          const nearTask = findNearestIncompleteTask(p, CROWD_TASK_RANGE);
          if (nearTask) {
            const taskSpot =
              venue.activitySpots.find((s) => s.id === nearTask.spotId) ?? null;
            if (taskSpot && !isSpotOccupiedByOther(taskSpot, activeRefs, p.actorId)) {
              return {
                ...p,
                x: taskSpot.x,
                y: taskSpot.y,
                facing: taskSpot.facing,
                inputDx: 0,
                inputDy: 0,
                vx: 0,
                vy: 0,
                isMoving: false,
                sprinting: false,
                activity: taskSpot.activity,
                activitySpotId: taskSpot.id,
              };
            }
            // Task spot is occupied — perform the matching activity in place beside it!
            return {
              ...p,
              facing: dirFromVector(nearTask.x - p.x, nearTask.y - p.y, p.facing),
              inputDx: 0,
              inputDy: 0,
              vx: 0,
              vy: 0,
              isMoving: false,
              sprinting: false,
              activity: nearTask.activity,
              activitySpotId: null,
            };
          }

          const availSpot = findNearestAvailableActivitySpot(
            venue,
            p.x,
            p.y,
            activeRefs,
            p.actorId,
            1.25
          );
          if (availSpot) {
            return {
              ...p,
              x: availSpot.x,
              y: availSpot.y,
              facing: availSpot.facing,
              inputDx: 0,
              inputDy: 0,
              vx: 0,
              vy: 0,
              isMoving: false,
              sprinting: false,
              activity: availSpot.activity,
              activitySpotId: availSpot.id,
            };
          }

          // Nearby spot is occupied or none within range — perform posture in place without snapping!
          const nearestAny = findNearestActivitySpot(venue, p.x, p.y, 1.25);
          const fallbackAct: BlendActivity = nearestAny
            ? p.activity === nearestAny.activity
              ? "none"
              : nearestAny.activity
            : p.activity === "sip"
              ? "wave"
              : p.activity === "wave"
                ? "none"
                : "sip";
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
            activeTaskId: fallbackAct === "none" ? null : p.activeTaskId,
          };
        }

        const togglingOff = p.activity === requested;
        if (togglingOff) {
          return {
            ...p,
            inputDx: 0,
            inputDy: 0,
            vx: 0,
            vy: 0,
            isMoving: false,
            sprinting: false,
            activity: "none" as BlendActivity,
            activitySpotId: null,
            activeTaskId: null,
          };
        }

        const snapSpot = findNearestAvailableActivitySpot(
          venue,
          p.x,
          p.y,
          activeRefs,
          p.actorId,
          1.25,
          requested
        );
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
          activity: requested as BlendActivity,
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
      // A tap selects one guest. Only untargeted grabs favor the closest guest in front/nearest.
      if (!action.targetActorId && candidates.length > 0) {
        const fv = facingUnitVector(seeker.facing);
        const scoreCandidate = (c: Candidate): number => {
          const cx = c.kind === "hider" ? c.player.x : c.npc.x;
          const cy = c.kind === "hider" ? c.player.y : c.npc.y;
          const dx = cx - seeker.x;
          const dy = cy - seeker.y;
          const dot = c.dist > 0.001 ? (dx * fv.x + dy * fv.y) / c.dist : 1;
          return c.dist - (dot > 0.2 ? dot * 0.45 : 0);
        };
        candidates.sort((a, b) => scoreCandidate(a) - scoreCandidate(b) || a.dist - b.dist);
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
              activeTaskId: null,
              clientPosTickSynced: false,
              moveBudgetTiles: 0,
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

        const livingHiders = nextPlayers.filter((p) => p.role === "hider" && !p.jailed);
        const remainingFree = livingHiders.length;
        const allRemainingTasksDone =
          remainingFree > 0 &&
          livingHiders.every((h) => h.tasks.length > 0 && h.tasks.every((t) => t.completed));

        let timeBonusMs = 0;
        let nextPhaseRemainingMs = state.phaseRemainingMs;
        if (remainingFree > 0 && !allRemainingTasksDone) {
          const maxPhaseMs =
            state.config.huntSeconds * 1000 + CROWD_CAPTURE_TIME_CAP_OVERAGE_MS;
          const boosted = Math.min(
            maxPhaseMs,
            state.phaseRemainingMs + CROWD_CAPTURE_TIME_BONUS_MS
          );
          timeBonusMs = Math.max(0, boosted - state.phaseRemainingMs);
          nextPhaseRemainingMs = boosted;
        }

        events.push({
          type: "HIDER_CAPTURED",
          seekerId: seeker.userId,
          seekerName: seeker.displayName,
          hiderId: caught.userId,
          hiderName: caught.displayName,
          x: caught.x,
          y: caught.y,
          timeBonusMs,
        });

        const bonusText =
          timeBonusMs > 0 ? ` (+${Math.round(timeBonusMs / 1000)}s bonus!)` : "";

        let nextState: CrowdHuntState = {
          ...state,
          rngState: rng.rngState,
          phaseRemainingMs: nextPhaseRemainingMs,
          players: nextPlayers,
          log: [
            ...state.log.slice(-24),
            {
              id: `cap_${state.elapsedMs}_${caught.userId}`,
              text: `${seeker.displayName} captured ${caught.displayName}${bonusText} and sent them to Jail!`,
              atMs: state.elapsedMs,
            },
          ],
        };

        if (remainingFree === 0) {
          nextState = finalizeRound(nextState, "seekers", "all_jailed", events);
        } else if (allRemainingTasksDone) {
          nextState = finalizeRound(nextState, "hiders", "tasks_completed", events);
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

        const moving = Math.hypot(p.inputDx, p.inputDy) > 0.02;
        const maxBudget = speed * 0.7;
        let moveBudgetTiles = Math.min(
          maxBudget,
          (p.moveBudgetTiles ?? speed * 0.45) + speed * dtSec * 1.18
        );
        let x = p.x;
        let y = p.y;
        let vx = 0;
        let vy = 0;
        let facing = p.facing;

        if (p.clientPosTickSynced) {
          // Position already moved cleanly via server-validated MOVE_INPUT sweep this tick
          if (moving) {
            vx = p.inputDx * speed;
            vy = p.inputDy * speed;
            facing = dirFromVector(p.inputDx, p.inputDy, facing);
          }
        } else if (moving) {
          vx = p.inputDx * speed;
          vy = p.inputDy * speed;
          const moved = moveWithSlide(venue, x, y, vx * dtSec, vy * dtSec, {
            allowGuardGate: p.role === "seeker" ? allowGuardGate : false,
            insideJail: p.jailed,
          });
          const movedDist = Math.hypot(moved.x - x, moved.y - y);
          moveBudgetTiles = Math.max(0, moveBudgetTiles - movedDist);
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
          clientPosTickSynced: false,
          moveBudgetTiles,
          stats: { ...p.stats, survivalMs, score },
        };
      });

      // Advance autonomous NPCs during HEAD_START and HUNTING with live spot exclusivity
      const occupiedSpots = new Set<string>();
      for (const p of nextPlayers) {
        if (p.activitySpotId) occupiedSpots.add(p.activitySpotId);
      }
      for (const n of state.npcs) {
        if (n.activitySpotId) occupiedSpots.add(n.activitySpotId);
        if (n.targetSpotId) occupiedSpots.add(n.targetSpotId);
      }

      let resolvedNpcs: CrowdNpc[];
      if (state.phase === "ROUND_END") {
        resolvedNpcs = state.npcs;
      } else {
        const liveRefs = collectActiveUnjailedActorRefs(nextPlayers, state.npcs);
        const refById = new Map<string, ActorPositionRef>();
        for (const r of liveRefs) refById.set(r.actorId, r);

        resolvedNpcs = state.npcs.map((n) => {
          const updated = advanceNpc(n, venue, dtMs, nextElapsed, rng, occupiedSpots, liveRefs);
          const ref = refById.get(updated.actorId);
          if (ref) {
            ref.x = updated.x;
            ref.y = updated.y;
            ref.activitySpotId = updated.activitySpotId;
          }
          return updated;
        });
      }

      // Soft-circle actor-to-actor separation physics so Hiders, NPCs, and Seekers never stack!
      let finalPlayers = nextPlayers;
      let finalNpcs = resolvedNpcs;
      if (state.phase === "HEAD_START" || state.phase === "HUNTING") {
        const separated = resolveActorSeparation(
          venue,
          finalPlayers,
          finalNpcs,
          allowGuardGate
        );
        finalPlayers = separated.players;
        finalNpcs = separated.npcs;
      }

      // Update Hider tasks & gentle anti-camp tells
      const newlyCompletedTasks: Array<{ hiderId: string; taskId: string }> = [];
      let nextLog = state.log;

      if (state.phase === "HEAD_START") {
        finalPlayers = finalPlayers.map((p) => {
          if (p.role !== "hider" || p.jailed) return p;
          return {
            ...p,
            activeTaskId: null,
            currentRoomName: getRoomNameAt(venue, p.x, p.y),
            timeSinceTaskOrRoomMs: 0,
            antiCampNextBubbleMs: CROWD_ANTI_CAMP_THRESHOLD_MS,
          };
        });
      } else if (state.phase === "HUNTING") {
        finalPlayers = finalPlayers.map((p) => {
          if (p.role !== "hider" || p.jailed) {
            return p.activeTaskId ? { ...p, activeTaskId: null } : p;
          }

          let matchedTaskIdx = -1;
          let matchedDist = CROWD_TASK_RANGE;
          if (p.activity !== "none") {
            for (let i = 0; i < p.tasks.length; i++) {
              const t = p.tasks[i]!;
              if (t.completed || t.activity !== p.activity) continue;
              const d = Math.hypot(t.x - p.x, t.y - p.y);
              if (d <= matchedDist) {
                matchedDist = d;
                matchedTaskIdx = i;
              }
            }
          }

          let nextTasks = p.tasks;
          let activeTaskId: string | null = null;
          let score = p.stats.score;
          let progressedTask = false;

          if (matchedTaskIdx >= 0) {
            const target = p.tasks[matchedTaskIdx]!;
            const nextProgress = Math.min(target.requiredMs, target.progressMs + dtMs);
            const completedNow = nextProgress >= target.requiredMs;
            progressedTask = true;
            nextTasks = p.tasks.map((t, idx) =>
              idx === matchedTaskIdx
                ? { ...t, progressMs: nextProgress, completed: completedNow }
                : t
            );
            if (completedNow) {
              score += CROWD_TASK_POINTS;
              activeTaskId = null;
              newlyCompletedTasks.push({ hiderId: p.userId, taskId: target.id });
            } else {
              activeTaskId = target.id;
            }
          }

          const roomNow = getRoomNameAt(venue, p.x, p.y);
          const hasIncompleteTasks = nextTasks.some((t) => !t.completed);
          let timeSinceTaskOrRoomMs = p.timeSinceTaskOrRoomMs;
          let antiCampNextBubbleMs = p.antiCampNextBubbleMs;
          let speechBubble = p.speechBubble;

          if (!hasIncompleteTasks || progressedTask || (p.currentRoomName && roomNow !== p.currentRoomName)) {
            timeSinceTaskOrRoomMs = 0;
            antiCampNextBubbleMs = CROWD_ANTI_CAMP_THRESHOLD_MS;
          } else {
            timeSinceTaskOrRoomMs += dtMs;
            if (timeSinceTaskOrRoomMs >= antiCampNextBubbleMs) {
              const tell = ANTI_CAMP_BUBBLES[randInt(rng, ANTI_CAMP_BUBBLES.length)]!;
              speechBubble = { text: tell, expiresAtMs: nextElapsed + 2600 };
              antiCampNextBubbleMs += CROWD_ANTI_CAMP_REPEAT_MS;
            }
          }

          return {
            ...p,
            tasks: nextTasks,
            activeTaskId,
            currentRoomName: roomNow,
            timeSinceTaskOrRoomMs,
            antiCampNextBubbleMs,
            speechBubble,
            stats: score !== p.stats.score ? { ...p.stats, score } : p.stats,
          };
        });

        if (newlyCompletedTasks.length > 0) {
          const teamProg = computeTeamTaskProgress(finalPlayers);
          for (const done of newlyCompletedTasks) {
            events.push({
              type: "TASK_COMPLETED",
              hiderId: done.hiderId,
              taskId: done.taskId,
              tasksCompleted: teamProg.completed,
              tasksTotal: teamProg.total,
            });
          }
          nextLog = [
            ...nextLog.slice(-24),
            {
              id: `task_${nextElapsed}_${teamProg.completed}`,
              text: `A Hider completed a venue task! (${teamProg.completed}/${teamProg.total})`,
              atMs: nextElapsed,
            },
          ];
        }
      }

      let nextState: CrowdHuntState = {
        ...state,
        rngState: rng.rngState,
        elapsedMs: nextElapsed,
        phaseRemainingMs: nextPhaseRem,
        players: finalPlayers,
        npcs: finalNpcs,
        log: nextLog,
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
      } else if (state.phase === "HUNTING") {
        const livingHiders = nextState.players.filter((p) => p.role === "hider" && !p.jailed);
        const allTasksDone =
          livingHiders.length > 0 &&
          livingHiders.every((h) => h.tasks.length > 0 && h.tasks.every((t) => t.completed));

        if (allTasksDone) {
          nextState = finalizeRound(nextState, "hiders", "tasks_completed", events);
        } else if (nextPhaseRem <= 0) {
          nextState = finalizeRound(nextState, "hiders", "time_up", events);
        }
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
    const teamTasks = computeTeamTaskProgress(state.players);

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
      teamTasksCompleted: teamTasks.completed,
      teamTasksTotal: teamTasks.total,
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
        myTasks: [],
        activeTaskId: null,
      };
    }

    let nearbyActivitySpotId: string | null = null;
    let nearbyActivityKind: Exclude<BlendActivity, "none"> | null = null;
    if (player.role === "hider" && !player.jailed) {
      const nearTask = findNearestIncompleteTask(player, CROWD_TASK_RANGE);
      if (nearTask) {
        nearbyActivitySpotId = nearTask.spotId;
        nearbyActivityKind = nearTask.activity;
      } else {
        const activeRefs = collectActiveUnjailedActorRefs(state.players, state.npcs);
        const availSpot = findNearestAvailableActivitySpot(
          venue,
          player.x,
          player.y,
          activeRefs,
          player.actorId,
          1.25
        );
        nearbyActivitySpotId = availSpot?.id ?? null;
        nearbyActivityKind = availSpot?.activity ?? null;
      }
    }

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
      nearbyActivitySpotId,
      nearbyActivityKind,
      fellowHiderActorIds,
      myTasks: player.role === "hider" ? player.tasks.map((t) => ({ ...t })) : [],
      activeTaskId: player.role === "hider" && !player.jailed ? player.activeTaskId : null,
      lastAckSeq: player.lastMoveSeq ?? 0,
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
