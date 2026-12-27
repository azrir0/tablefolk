import { nextRandom, shuffleDeterministic } from "@tablefolk/game-engine";
import { ARCHETYPE_META, CUISINE_PACKS, TWIST_META } from "./recipes.js";
import {
  CUISINE_PACK_IDS,
  KITCHEN_ARCHETYPES,
  KITCHEN_TWIST_IDS,
  formatSeedCode,
  tileIndex,
  type CuisinePackId,
  type KitchenArchetype,
  type KitchenTile,
  type KitchenTwistId,
  type LayoutMetrics,
  type SkilletConfig,
  type SkilletTeam,
  type TileKind,
} from "./types.js";

export interface GeneratedKitchenResult {
  width: number;
  height: number;
  tiles: KitchenTile[];
  spawnsByTeam: Record<string, Array<{ x: number; y: number }>>;
  metrics: LayoutMetrics;
  nextSeed: number;
}

interface HalfKitchenDraft {
  width: number;
  height: number;
  tiles: KitchenTile[];
  spawns: Array<{ x: number; y: number }>;
  avgPathSteps: number;
}

const ORTHO_DIRS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function createEmptyGrid(width: number, height: number, team: SkilletTeam): KitchenTile[] {
  const tiles: KitchenTile[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isCorner =
        (x === 0 || x === width - 1) && (y === 0 || y === height - 1);
      const isBorder = x === 0 || x === width - 1 || y === 0 || y === height - 1;
      const kind: TileKind = isCorner ? "wall" : isBorder ? "counter" : "floor";
      tiles.push({
        x,
        y,
        kind,
        team,
        item: null,
      });
    }
  }
  return tiles;
}

function setTileKind(
  tiles: KitchenTile[],
  width: number,
  x: number,
  y: number,
  kind: TileKind
) {
  const t = tiles[tileIndex(width, x, y)];
  if (t) {
    t.kind = kind;
    if (kind === "sliding_counter") {
      t.slidingOpen = false;
    }
  }
}

function applyArchetypeInterior(
  tiles: KitchenTile[],
  width: number,
  height: number,
  archetype: KitchenArchetype,
  twist: KitchenTwistId
) {
  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);

  switch (archetype) {
    case "central_island": {
      // Compact 2-wide (versus) or 4-wide (coop) central prep island with wide wrap-around aisles
      const startX = width >= 12 ? 4 : 3;
      const endX = width >= 12 ? 7 : 6;
      for (let x = startX; x <= endX; x++) {
        setTileKind(tiles, width, x, midY - 1, "counter");
        if (x === midX && twist === "sliding_pass") {
          setTileKind(tiles, width, x, midY, "sliding_counter");
        } else if (x === startX || x === endX) {
          setTileKind(tiles, width, x, midY, "pass_counter");
        }
      }
      break;
    }

    case "pass_through": {
      // Horizontal central pass-through divider with 2-tile walk-around on the right & left edges
      for (let x = 2; x <= width - 3; x++) {
        if (x === midX) {
          setTileKind(tiles, width, x, midY, "sliding_counter");
        } else {
          setTileKind(tiles, width, x, midY, "pass_counter");
        }
      }
      break;
    }

    case "twin_wings": {
      // Two counter peninsulas protruding from left/right interior leaving clean central spine
      const leftX = 3;
      const rightX = width - 4;
      setTileKind(tiles, width, leftX, 2, "counter");
      setTileKind(tiles, width, leftX, 3, "pass_counter");
      setTileKind(tiles, width, rightX, height - 3, "counter");
      setTileKind(tiles, width, rightX, height - 4, "pass_counter");
      if (twist === "sliding_pass") {
        setTileKind(tiles, width, midX, midY, "sliding_counter");
      }
      break;
    }

    case "conveyor_hall": {
      // Running horizontal conveyor strip across middle row with walkways on both sides
      const startX = 2;
      const endX = width - 3;
      for (let x = startX; x <= endX; x++) {
        setTileKind(tiles, width, x, midY, "conveyor_e");
      }
      break;
    }

    case "split_counter": {
      // Vertical divider column with pass-through + sliding shortcut and open top/bottom aisles
      for (let y = 2; y <= height - 3; y++) {
        if (y === midY) {
          setTileKind(tiles, width, midX, y, "sliding_counter");
        } else {
          setTileKind(tiles, width, midX, y, "pass_counter");
        }
      }
      break;
    }

    case "corner_flow": {
      // L-shaped central counter guiding traffic in a crisp assembly loop
      const startX = 3;
      const endX = width - 4;
      for (let x = startX; x <= endX; x++) {
        setTileKind(tiles, width, x, 3, x === midX ? "sliding_counter" : "counter");
      }
      setTileKind(tiles, width, endX, 4, "pass_counter");
      break;
    }
  }
}

function mirrorDraftHorizontally(tiles: KitchenTile[], width: number, height: number): KitchenTile[] {
  const out: KitchenTile[] = new Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = tiles[tileIndex(width, x, y)]!;
      const nx = width - 1 - x;
      let kind = src.kind;
      if (kind === "conveyor_e") kind = "conveyor_w";
      else if (kind === "conveyor_w") kind = "conveyor_e";
      out[tileIndex(width, nx, y)] = {
        ...src,
        x: nx,
        y,
        kind,
        item: src.item ? JSON.parse(JSON.stringify(src.item)) : null,
      };
    }
  }
  return out;
}

function mirrorDraftVertically(tiles: KitchenTile[], width: number, height: number): KitchenTile[] {
  const out: KitchenTile[] = new Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = tiles[tileIndex(width, x, y)]!;
      const ny = height - 1 - y;
      let kind = src.kind;
      if (kind === "conveyor_n") kind = "conveyor_s";
      else if (kind === "conveyor_s") kind = "conveyor_n";
      out[tileIndex(width, x, ny)] = {
        ...src,
        x,
        y: ny,
        kind,
        item: src.item ? JSON.parse(JSON.stringify(src.item)) : null,
      };
    }
  }
  return out;
}

function getReachableFloorDistances(
  tiles: KitchenTile[],
  width: number,
  height: number,
  startX: number,
  startY: number
): Map<number, number> {
  const dist = new Map<number, number>();
  const startIdx = tileIndex(width, startX, startY);
  const startTile = tiles[startIdx];
  if (!startTile || startTile.kind !== "floor") return dist;

  dist.set(startIdx, 0);
  const queue: Array<[number, number]> = [[startX, startY]];
  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    const cd = dist.get(tileIndex(width, cx, cy))!;
    for (const [dx, dy] of ORTHO_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = tileIndex(width, nx, ny);
      if (dist.has(nIdx)) continue;
      const nt = tiles[nIdx];
      // Strictly validate using always-walkable floor tiles so sliding counters can never softlock!
      if (nt && nt.kind === "floor") {
        dist.set(nIdx, cd + 1);
        queue.push([nx, ny]);
      }
    }
  }
  return dist;
}

function shortestFloorDistanceBetweenTileAdj(
  tiles: KitchenTile[],
  width: number,
  height: number,
  a: KitchenTile,
  b: KitchenTile
): number {
  const adjA: Array<[number, number]> = [];
  for (const [dx, dy] of ORTHO_DIRS) {
    const nx = a.x + dx;
    const ny = a.y + dy;
    if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
      const t = tiles[tileIndex(width, nx, ny)];
      if (t && t.kind === "floor") adjA.push([nx, ny]);
    }
  }
  const adjB = new Set<number>();
  for (const [dx, dy] of ORTHO_DIRS) {
    const nx = b.x + dx;
    const ny = b.y + dy;
    if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
      const t = tiles[tileIndex(width, nx, ny)];
      if (t && t.kind === "floor") adjB.add(tileIndex(width, nx, ny));
    }
  }

  let best = 999;
  for (const [sx, sy] of adjA) {
    const dmap = getReachableFloorDistances(tiles, width, height, sx, sy);
    for (const targetIdx of adjB) {
      const d = dmap.get(targetIdx);
      if (d !== undefined && d < best) best = d;
    }
  }
  return best;
}

function buildValidatedSingleKitchen(
  width: number,
  height: number,
  team: SkilletTeam,
  archetype: KitchenArchetype,
  cuisine: CuisinePackId,
  twist: KitchenTwistId,
  seed: number
): { draft: HalfKitchenDraft; nextSeed: number } {
  const pack = CUISINE_PACKS[cuisine];
  let rng = seed | 0;

  let bestDraft: HalfKitchenDraft | null = null;
  let bestScore = Infinity;

  for (let attempt = 0; attempt < 16; attempt++) {
    let tiles = createEmptyGrid(width, height, team);
    applyArchetypeInterior(tiles, width, height, archetype, twist);

    // Random flip on attempt seed so identical archetypes feel fresh from match to match
    const flipH = nextRandom(rng);
    rng = flipH.nextSeed;
    if (flipH.value > 0.5) {
      tiles = mirrorDraftHorizontally(tiles, width, height);
    }
    const flipV = nextRandom(rng);
    rng = flipV.nextSeed;
    if (flipV.value > 0.5) {
      tiles = mirrorDraftVertically(tiles, width, height);
    }

    // Find all floor tiles and largest connected floor component
    const floorTiles = tiles.filter((t) => t.kind === "floor");
    if (floorTiles.length < 12) continue;

    const firstFloor = floorTiles[0]!;
    const reachable = getReachableFloorDistances(
      tiles,
      width,
      height,
      firstFloor.x,
      firstFloor.y
    );
    // Ensure ALL floor tiles form a single walkable connected region (zero trapped rooms!)
    if (reachable.size !== floorTiles.length) continue;

    // Gather perimeter counter slots that touch the walkable floor
    const perimeterCounters = tiles.filter((t) => {
      if (t.kind !== "counter") return false;
      const isBorder = t.x === 0 || t.x === width - 1 || t.y === 0 || t.y === height - 1;
      if (!isBorder) return false;
      return ORTHO_DIRS.some(([dx, dy]) => {
        const nx = t.x + dx;
        const ny = t.y + dy;
        return (
          nx >= 0 &&
          nx < width &&
          ny >= 0 &&
          ny < height &&
          reachable.has(tileIndex(width, nx, ny))
        );
      });
    });

    const interiorCounters = tiles.filter((t) => {
      if (t.kind !== "counter") return false;
      const isBorder = t.x === 0 || t.x === width - 1 || t.y === 0 || t.y === height - 1;
      if (isBorder) return false;
      return ORTHO_DIRS.some(([dx, dy]) => {
        const nx = t.x + dx;
        const ny = t.y + dy;
        return (
          nx >= 0 &&
          nx < width &&
          ny >= 0 &&
          ny < height &&
          reachable.has(tileIndex(width, nx, ny))
        );
      });
    });

    const shuffledPerimeter = shuffleDeterministic(perimeterCounters, rng);
    rng = shuffledPerimeter.nextSeed;
    const shuffledInterior = shuffleDeterministic(interiorCounters, rng);
    rng = shuffledInterior.nextSeed;

    const allSlots = [...shuffledPerimeter.shuffled, ...shuffledInterior.shuffled];
    const neededStationCount =
      pack.crates.length +
      2 + // chop boards
      pack.cookwareTools.length +
      (pack.hasOven ? 1 : 0) +
      5; // serve, plate_return, sink, trash, extinguisher_stand

    if (allSlots.length < neededStationCount + 3) continue;

    let cursor = 0;
    const takeSlot = (): KitchenTile => allSlots[cursor++]!;

    // 1. Serving window + Plate Return + Sink (prefer perimeter slots for clean visual framing)
    const serveTile = takeSlot();
    serveTile.kind = "serve";

    const plateReturnTile = takeSlot();
    plateReturnTile.kind = "plate_return";
    plateReturnTile.dirtyPlatesQueued = 0;

    const sinkTile = takeSlot();
    sinkTile.kind = "sink";
    sinkTile.washProgress = 0;
    sinkTile.dirtyPlatesQueued = 0;

    const trashTile = takeSlot();
    trashTile.kind = "trash";

    const extTile = takeSlot();
    extTile.kind = "extinguisher_stand";
    extTile.item = { kind: "extinguisher" };

    // 2. Chopping boards (2)
    const chopBoards: KitchenTile[] = [];
    for (let i = 0; i < 2; i++) {
      const board = takeSlot();
      board.kind = "chop_board";
      chopBoards.push(board);
    }

    // 3. Stoves with pre-placed cookware + optional Oven
    const cookStations: KitchenTile[] = [];
    for (const tool of pack.cookwareTools) {
      const stove = takeSlot();
      stove.kind = "stove";
      stove.item = {
        kind: "cookware",
        tool,
        contents: [],
        cookProgress: 0,
        burnProgress: 0,
        burned: false,
      };
      cookStations.push(stove);
    }
    if (pack.hasOven) {
      const oven = takeSlot();
      oven.kind = "oven";
      cookStations.push(oven);
    }

    // 4. Ingredient Crates
    const crateTiles: KitchenTile[] = [];
    for (const ing of pack.crates) {
      const crate = takeSlot();
      crate.kind = "crate";
      crate.crateIngredient = ing;
      crateTiles.push(crate);
    }

    // 5. Place 3 clean plates on remaining open counters (so players can plate right away!)
    const openCounters = tiles.filter(
      (t) => (t.kind === "counter" || t.kind === "pass_counter") && !t.item
    );
    const plateCount = Math.min(3, openCounters.length);
    for (let i = 0; i < plateCount; i++) {
      openCounters[i]!.item = {
        kind: "plate",
        clean: true,
        ingredients: [],
      };
    }

    // Validate workflow distance budget via BFS
    const firstCrate = crateTiles[0]!;
    const firstBoard = chopBoards[0]!;
    const firstCook = cookStations[0]!;
    const dCrateToBoard = shortestFloorDistanceBetweenTileAdj(
      tiles,
      width,
      height,
      firstCrate,
      firstBoard
    );
    const dBoardToCook = shortestFloorDistanceBetweenTileAdj(
      tiles,
      width,
      height,
      firstBoard,
      firstCook
    );
    const dCookToServe = shortestFloorDistanceBetweenTileAdj(
      tiles,
      width,
      height,
      firstCook,
      serveTile
    );
    const dReturnToSink = shortestFloorDistanceBetweenTileAdj(
      tiles,
      width,
      height,
      plateReturnTile,
      sinkTile
    );
    const dSinkToServe = shortestFloorDistanceBetweenTileAdj(
      tiles,
      width,
      height,
      sinkTile,
      serveTile
    );

    if (
      dCrateToBoard >= 99 ||
      dBoardToCook >= 99 ||
      dCookToServe >= 99 ||
      dReturnToSink >= 99 ||
      dSinkToServe >= 99
    ) {
      continue;
    }

    const totalWorkflow =
      dCrateToBoard + dBoardToCook + dCookToServe + (dReturnToSink + dSinkToServe) * 0.5;
    const avgPathSteps = Math.round((totalWorkflow / 4) * 10) / 10;

    // Pick up to 4 well-spaced walkable spawn coordinates
    const shuffledFloor = shuffleDeterministic(floorTiles, rng);
    rng = shuffledFloor.nextSeed;
    const spawns: Array<{ x: number; y: number }> = [];
    for (const ft of shuffledFloor.shuffled) {
      if (spawns.length >= 4) break;
      if (
        spawns.every((s) => Math.abs(s.x - ft.x) + Math.abs(s.y - ft.y) >= 2) ||
        spawns.length === 0
      ) {
        spawns.push({ x: ft.x + 0.5, y: ft.y + 0.5 });
      }
    }
    while (spawns.length < 4 && shuffledFloor.shuffled[spawns.length]) {
      const ft = shuffledFloor.shuffled[spawns.length]!;
      spawns.push({ x: ft.x + 0.5, y: ft.y + 0.5 });
    }

    const draft: HalfKitchenDraft = {
      width,
      height,
      tiles,
      spawns,
      avgPathSteps,
    };

    // Ideal fairness target band: avgPathSteps near 3.5..6.0 (neither trivially stacked nor brutal)
    const distanceFromIdeal = Math.abs(avgPathSteps - 4.5);
    if (distanceFromIdeal < bestScore) {
      bestScore = distanceFromIdeal;
      bestDraft = draft;
    }
    if (avgPathSteps >= 2.8 && avgPathSteps <= 6.2) {
      return { draft, nextSeed: rng };
    }
  }

  if (bestDraft) {
    return { draft: bestDraft, nextSeed: rng };
  }

  // Deterministic guaranteed fallback: clean open central_island
  return buildValidatedSingleKitchen(
    width,
    height,
    team,
    "central_island",
    cuisine,
    twist,
    (seed + 9973) | 0
  );
}

function computeStarThresholds(
  avgPathSteps: number,
  shiftSeconds: 120 | 180,
  playerCount: number
): { difficultyFactor: number; starThresholds: [number, number, number] } {
  // Longer walking distance lowers star thresholds proportionally so every random kitchen is fair!
  const difficultyFactor = Math.max(0.75, Math.min(1.25, 1 + (avgPathSteps - 4.5) * 0.06));
  const timeScale = shiftSeconds / 180;
  const playerScale =
    playerCount <= 1 ? 0.65 : playerCount === 2 ? 1.0 : playerCount === 3 ? 1.28 : 1.5;

  const baseThreeStar = Math.round((420 * timeScale * playerScale) / difficultyFactor / 10) * 10;
  const star3 = Math.max(160, baseThreeStar);
  const star2 = Math.max(100, Math.round((star3 * 0.68) / 10) * 10);
  const star1 = Math.max(60, Math.round((star3 * 0.38) / 10) * 10);

  return {
    difficultyFactor: Math.round(difficultyFactor * 100) / 100,
    starThresholds: [star1, star2, star3],
  };
}

export function generateKitchenLayout(
  config: SkilletConfig,
  playerCount: number,
  seedInput: number
): GeneratedKitchenResult {
  let rng = (config.seedOverride ?? seedInput) | 0;
  if (rng === 0) rng = 20261227;
  const canonicalSeed = Math.abs(rng);

  const archRoll = nextRandom(rng);
  rng = archRoll.nextSeed;
  const archetype: KitchenArchetype =
    config.archetypeOverride && config.archetypeOverride !== "random"
      ? config.archetypeOverride
      : KITCHEN_ARCHETYPES[Math.floor(archRoll.value * KITCHEN_ARCHETYPES.length)]!;

  const cuisRoll = nextRandom(rng);
  rng = cuisRoll.nextSeed;
  const cuisine: CuisinePackId =
    config.cuisineOverride && config.cuisineOverride !== "random"
      ? config.cuisineOverride
      : CUISINE_PACK_IDS[Math.floor(cuisRoll.value * CUISINE_PACK_IDS.length)]!;

  // Pick a compatible mid-match twist (conveyor_reverse only when conveyor_hall, else any other)
  const validTwists: KitchenTwistId[] =
    archetype === "conveyor_hall"
      ? ["conveyor_reverse", "dinner_rush", "vip_double_tip"]
      : ["dinner_rush", "vip_double_tip", "sliding_pass"];
  const twistRoll = nextRandom(rng);
  rng = twistRoll.nextSeed;
  const twist: KitchenTwistId =
    validTwists[Math.floor(twistRoll.value * validTwists.length)]!;

  if (config.mode === "coop") {
    const width = 12;
    const height = 8;
    const { draft, nextSeed } = buildValidatedSingleKitchen(
      width,
      height,
      "coop",
      archetype,
      cuisine,
      twist,
      rng
    );
    const { difficultyFactor, starThresholds } = computeStarThresholds(
      draft.avgPathSteps,
      config.shiftSeconds,
      playerCount
    );
    return {
      width,
      height,
      tiles: draft.tiles,
      spawnsByTeam: { coop: draft.spawns },
      metrics: {
        seedCode: formatSeedCode(canonicalSeed),
        archetype,
        archetypeLabel: ARCHETYPE_META[archetype].label,
        cuisine,
        cuisineLabel: CUISINE_PACKS[cuisine].label,
        twist,
        twistLabel: TWIST_META[twist].label,
        twistDescription: TWIST_META[twist].description,
        avgPathSteps: draft.avgPathSteps,
        difficultyFactor,
        starThresholds,
      },
      nextSeed,
    };
  }

  // MIRRORED VERSUS MODE: 10×8 Red Kitchen | 1-tile Divider | 10×8 Identically Mirrored Blue Kitchen = 21×8!
  const halfW = 10;
  const height = 8;
  const totalW = halfW * 2 + 1;
  const { draft: redDraft, nextSeed } = buildValidatedSingleKitchen(
    halfW,
    height,
    "red",
    archetype,
    cuisine,
    twist,
    rng
  );

  const tiles: KitchenTile[] = new Array(totalW * height);
  for (let y = 0; y < height; y++) {
    // Copy Red kitchen into x = 0..9
    for (let x = 0; x < halfW; x++) {
      const src = redDraft.tiles[tileIndex(halfW, x, y)]!;
      tiles[tileIndex(totalW, x, y)] = {
        ...src,
        x,
        y,
        team: "red",
        item: src.item ? JSON.parse(JSON.stringify(src.item)) : null,
      };
    }

    // Center divider wall at x = 10
    tiles[tileIndex(totalW, halfW, y)] = {
      x: halfW,
      y,
      kind: "wall",
      team: "coop",
      item: null,
    };

    // Exact horizontal mirror into Blue kitchen at x = 11..20 (blueX = totalW - 1 - redX)
    for (let x = 0; x < halfW; x++) {
      const src = redDraft.tiles[tileIndex(halfW, x, y)]!;
      const bx = totalW - 1 - x;
      let kind = src.kind;
      if (kind === "conveyor_e") kind = "conveyor_w";
      else if (kind === "conveyor_w") kind = "conveyor_e";
      tiles[tileIndex(totalW, bx, y)] = {
        ...src,
        x: bx,
        y,
        kind,
        team: "blue",
        item: src.item ? JSON.parse(JSON.stringify(src.item)) : null,
      };
    }
  }

  const redSpawns = redDraft.spawns;
  const blueSpawns = redDraft.spawns.map((s) => ({
    x: totalW - s.x,
    y: s.y,
  }));

  const { difficultyFactor, starThresholds } = computeStarThresholds(
    redDraft.avgPathSteps,
    config.shiftSeconds,
    Math.ceil(playerCount / 2)
  );

  return {
    width: totalW,
    height,
    tiles,
    spawnsByTeam: {
      red: redSpawns,
      blue: blueSpawns,
    },
    metrics: {
      seedCode: formatSeedCode(canonicalSeed),
      archetype,
      archetypeLabel: ARCHETYPE_META[archetype].label,
      cuisine,
      cuisineLabel: CUISINE_PACKS[cuisine].label,
      twist,
      twistLabel: TWIST_META[twist].label,
      twistDescription: TWIST_META[twist].description,
      avgPathSteps: redDraft.avgPathSteps,
      difficultyFactor,
      starThresholds,
    },
    nextSeed,
  };
}
