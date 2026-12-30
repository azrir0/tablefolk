import type {
  ActivitySpot,
  BlendActivity,
  CrowdMapTier,
  CrowdTileKind,
  CrowdVenueId,
  CrowdVenueMap,
  RoomZoneLabel,
} from "./types.js";
import { CROWD_TILE_SIZE } from "./types.js";

/**
 * Compact ASCII map builder for 28x18 top-down multi-room venues.
 * Keep public paths connected by overlapping 2x2 floor squares. Activity
 * spots need a bypass even when all the other guests are stationary.
 * Legend:
 *  '#' = solid outer wall
 *  '|' = interior partition wall (divides rooms & alcoves)
 *  '.' = main walkable floor
 *  ',' = carpet / rug walkable floor
 *  ':' = patio / stone walkable floor
 *  'o' / 'r' / 'p' = guest rest spot on floor / rug / patio respectively
 *  'F' = solid furniture (table, counter, bookshelf, pedestal, planter)
 *  '~' = decorative water / koi fountain (solid)
 *  'J' = jail interior floor (jailed hiders walk inside!)
 *  'B' = iron jail bars (solid barrier separating jail from corridor)
 *  'G' = guard post floor (seeker spawn during head start)
 *  'D' = guard post gate (solid during HEAD_START, open walkable during HUNTING!)
 */
function parseGrid(rows: readonly string[]) {
  const numRows = rows.length;
  const numCols = rows[0]?.length ?? 0;
  if (numRows < 10 || numCols < 12) {
    throw new Error(`Crowd Hunt map dimensions too small: ${numCols}x${numRows}`);
  }
  const out: CrowdTileKind[] = [];
  const restSpots: CrowdVenueMap["restSpots"] = [];
  for (let y = 0; y < numRows; y++) {
    const row = rows[y]!;
    if (row.length !== numCols) {
      throw new Error(
        `Crowd Hunt map row ${y} must have ${numCols} cols, got ${row.length}`
      );
    }
    for (let x = 0; x < numCols; x++) {
      const ch = row[x]!;
      if (ch === "o" || ch === "r" || ch === "p") {
        restSpots.push({ x: x + 0.5, y: y + 0.5 });
      }
      switch (ch) {
        case "#":
          out.push("wall");
          break;
        case "|":
          out.push("partition");
          break;
        case "r":
        case ",":
          out.push("carpet");
          break;
        case "p":
        case ":":
          out.push("patio");
          break;
        case "F":
          out.push("furniture");
          break;
        case "~":
          out.push("water");
          break;
        case "J":
          out.push("jail_floor");
          break;
        case "B":
          out.push("jail_bar");
          break;
        case "G":
          out.push("guard_floor");
          break;
        case "D":
          out.push("guard_gate");
          break;
        case "R":
          out.push("velvet_rope");
          break;
        case "X":
          out.push("closed_wing");
          break;
        case "o":
        case ".":
          out.push("floor");
          break;
        default:
          throw new Error(`Unknown Crowd Hunt tile ${ch} at (${x}, ${y})`);
      }
    }
  }
  return { cols: numCols, rows: numRows, tiles: out, restSpots };
}

function collectTileCoords(
  tiles: readonly CrowdTileKind[],
  cols: number,
  rows: number,
  kind: CrowdTileKind
): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (tiles[y * cols + x] === kind) {
        out.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }
  return out;
}

function makeVenue(spec: {
  id: CrowdVenueId;
  tier?: CrowdMapTier;
  name: string;
  subtitle: string;
  palette: CrowdVenueMap["palette"];
  ascii: readonly string[];
  rooms: RoomZoneLabel[];
  activitySpots: ActivitySpot[];
  npcCount: number;
}): CrowdVenueMap {
  const { cols, rows, tiles, restSpots } = parseGrid(spec.ascii);
  return {
    id: spec.id,
    tier: spec.tier ?? "standard",
    name: spec.name,
    subtitle: spec.subtitle,
    cols,
    rows,
    tileSize: CROWD_TILE_SIZE,
    palette: spec.palette,
    tiles,
    rooms: spec.rooms,
    activitySpots: spec.activitySpots,
    restSpots,
    jailSpawns: collectTileCoords(tiles, cols, rows, "jail_floor"),
    guardSpawns: collectTileCoords(tiles, cols, rows, "guard_floor"),
    npcCount: spec.npcCount,
  };
}

// ==================== 1. GRAND BISTRO & PATIO ====================
const GRAND_BISTRO_ASCII = [
  "############################",
  "#..FFFFF..|......|GGG|JJJJJ#",
  "#.........|......|GGG|JJJJJ#",
  "#..........o.FF.o|GGG|JJJJJ#",
  "#................|DDDBBBBBB#",
  "#||.o.|||||.o...........o..#",
  "#..............::p::::p::::#",
  "#.....o.......|p::::FF:::::#",
  "#o.FF....FF...|::::::::::::#",
  "#.............|::F::::::F::#",
  "#......o......|p::::FF:::::#",
  "#|||.o.||||.,,|:::::::::::p#",
  "#..,,,,...|.,,|::F::::::F::#",
  "#..,,,,...|.,,|::::::::::::#",
  "#..F,,F...|.,,.:::::FF:::::#",
  "#..............::::::::::::#",
  "#..o..o...o....:p::p:::p:::#",
  "############################",
] as const;

const GRAND_BISTRO = makeVenue({
  id: "grand-bistro",
  name: "Grand Bistro & Patio",
  subtitle: "Espresso bar, partitioned booths, sunlit patio & pantry jail",
  palette: {
    floorA: "#E7CFA8",
    floorB: "#DFC49A",
    carpet: "#C8735B",
    patio: "#C8C2B3",
    wallTop: "#5B3E31",
    wallFace: "#3D2921",
    partitionTop: "#8B5E3C",
    partitionFace: "#654229",
    furniture: "#9E6A43",
    furnitureAccent: "#F6E7CF",
    accent: "#B55335",
  },
  ascii: GRAND_BISTRO_ASCII,
  rooms: [
    { name: "Espresso Bar", x: 5, y: 2.5 },
    { name: "Main Dining Hall", x: 7, y: 9.5 },
    { name: "Private Booths", x: 5.5, y: 13 },
    { name: "Garden Patio", x: 21.5, y: 11 },
    { name: "Guard Post", x: 19, y: 2.5 },
    { name: "Pantry Jail", x: 24, y: 2.5 },
  ],
  npcCount: 34,
  activitySpots: [
    { id: "gb_bar1", x: 3.5, y: 2.5, facing: "north", activity: "sip", roomName: "Espresso Bar" },
    { id: "gb_bar2", x: 6.5, y: 2.5, facing: "north", activity: "sip", roomName: "Espresso Bar" },
    { id: "gb_bar3", x: 7.5, y: 2.5, facing: "north", activity: "browse", roomName: "Espresso Bar" },
    { id: "gb_bar4", x: 6.5, y: 4.5, facing: "south", activity: "sit", roomName: "Espresso Bar" },
    { id: "gb_bar5", x: 9.5, y: 4.5, facing: "west", activity: "wave", roomName: "Espresso Bar" },
    { id: "gb_mid1", x: 13.5, y: 2.5, facing: "south", activity: "sip", roomName: "Main Dining Hall" },
    { id: "gb_mid2", x: 14.5, y: 4.5, facing: "north", activity: "sit", roomName: "Main Dining Hall" },
    { id: "gb_hall1", x: 3.5, y: 7.5, facing: "south", activity: "sit", roomName: "Main Dining Hall" },
    { id: "gb_hall2", x: 4.5, y: 9.5, facing: "north", activity: "sip", roomName: "Main Dining Hall" },
    { id: "gb_hall3", x: 9.5, y: 7.5, facing: "south", activity: "sit", roomName: "Main Dining Hall" },
    { id: "gb_hall4", x: 10.5, y: 9.5, facing: "north", activity: "wave", roomName: "Main Dining Hall" },
    { id: "gb_hall5", x: 11.5, y: 8.5, facing: "west", activity: "wave", roomName: "Main Dining Hall" },
    { id: "gb_hall6", x: 13.5, y: 8.5, facing: "east", activity: "sip", roomName: "Main Dining Hall" },
    { id: "gb_booth1", x: 2.5, y: 14.5, facing: "east", activity: "sit", roomName: "Private Booths" },
    { id: "gb_booth2", x: 5.5, y: 14.5, facing: "east", activity: "sip", roomName: "Private Booths" },
    { id: "gb_booth3", x: 3.5, y: 13.5, facing: "south", activity: "browse", roomName: "Private Booths" },
    { id: "gb_booth4", x: 8.5, y: 14.5, facing: "west", activity: "wave", roomName: "Private Booths" },
    { id: "gb_booth5", x: 12.5, y: 12.5, facing: "east", activity: "sit", roomName: "Private Booths" },
    { id: "gb_booth6", x: 13.5, y: 15.5, facing: "north", activity: "sip", roomName: "Private Booths" },
    { id: "gb_patio1", x: 20.5, y: 8.5, facing: "north", activity: "sit", roomName: "Garden Patio" },
    { id: "gb_patio2", x: 21.5, y: 8.5, facing: "north", activity: "sip", roomName: "Garden Patio" },
    { id: "gb_patio3", x: 18.5, y: 9.5, facing: "west", activity: "browse", roomName: "Garden Patio" },
    { id: "gb_patio4", x: 23.5, y: 9.5, facing: "east", activity: "wave", roomName: "Garden Patio" },
    { id: "gb_patio5", x: 20.5, y: 11.5, facing: "north", activity: "sit", roomName: "Garden Patio" },
    { id: "gb_patio6", x: 21.5, y: 13.5, facing: "south", activity: "sip", roomName: "Garden Patio" },
    { id: "gb_patio7", x: 25.5, y: 9.5, facing: "west", activity: "browse", roomName: "Garden Patio" },
    { id: "gb_patio8", x: 25.5, y: 13.5, facing: "west", activity: "wave", roomName: "Garden Patio" },
    { id: "gb_patio9", x: 17.5, y: 13.5, facing: "north", activity: "sit", roomName: "Garden Patio" },
    { id: "gb_patio10", x: 24.5, y: 13.5, facing: "north", activity: "sip", roomName: "Garden Patio" },
  ],
});

// ==================== 2. SUNLIT LIBRARY ====================
const SUNLIT_LIBRARY_ASCII = [
  "############################",
  "#..FF..|..FF..FF|GGG|JJJJJJ#",
  "#......|........|GGG|JJJJJJ#",
  "#......|........|GGG|JJJJJJ#",
  "#..||..|.o||...o|DDDBBBBBBB#",
  "#o...................o.....#",
  "#.............o.o,,,..,,,..#",
  "#..FFFF.o.FFF....,F,..,F,.o#",
  "#.o.............o,,,..,,,..#",
  "#......o......o............#",
  "#||||....|||||..||||..o||||#",
  "#............|.o...........#",
  "#.,,,,..,,,,.|.,,,,..,,,,..#",
  "#.,FF,..,FF,.|o,FF,..,FF,.o#",
  "#.,,,,..r,,,o|.,,,,..,,,,..#",
  "#..................o.......#",
  "#..FF....FF...o..F....F....#",
  "############################",
] as const;

const SUNLIT_LIBRARY = makeVenue({
  id: "sunlit-library",
  name: "Sunlit Library",
  subtitle: "Bookshelf maze partitions, study alcoves, reading hall & detention cell",
  palette: {
    floorA: "#DFC397",
    floorB: "#D6B786",
    carpet: "#4E7861",
    patio: "#D4C6B1",
    wallTop: "#4B362A",
    wallFace: "#32221A",
    partitionTop: "#7B4F30",
    partitionFace: "#593720",
    furniture: "#8F5A34",
    furnitureAccent: "#EDE0C8",
    accent: "#337355",
  },
  ascii: SUNLIT_LIBRARY_ASCII,
  rooms: [
    { name: "North Stacks", x: 7.5, y: 6.5 },
    { name: "Study Alcoves", x: 6.5, y: 12 },
    { name: "Reading Atrium", x: 21, y: 7.5 },
    { name: "South Gallery", x: 21, y: 14.5 },
    { name: "Guard Desk", x: 18.5, y: 2.5 },
    { name: "Detention Cell", x: 24, y: 2.5 },
  ],
  npcCount: 36,
  activitySpots: [
    { id: "sl_st1", x: 3.5, y: 2.5, facing: "north", activity: "browse", roomName: "North Stacks" },
    { id: "sl_st2", x: 5.5, y: 3.5, facing: "west", activity: "browse", roomName: "North Stacks" },
    { id: "sl_st3", x: 10.5, y: 2.5, facing: "north", activity: "browse", roomName: "North Stacks" },
    { id: "sl_st4", x: 12.5, y: 3.5, facing: "west", activity: "browse", roomName: "North Stacks" },
    { id: "sl_st5", x: 3.5, y: 6.5, facing: "south", activity: "browse", roomName: "North Stacks" },
    { id: "sl_st6", x: 7.5, y: 5.5, facing: "south", activity: "wave", roomName: "North Stacks" },
    { id: "sl_st7", x: 11.5, y: 6.5, facing: "south", activity: "browse", roomName: "North Stacks" },
    { id: "sl_st8", x: 5.5, y: 8.5, facing: "north", activity: "sit", roomName: "North Stacks" },
    { id: "sl_st9", x: 10.5, y: 8.5, facing: "north", activity: "sit", roomName: "North Stacks" },
    { id: "sl_al1", x: 3.5, y: 12.5, facing: "south", activity: "sit", roomName: "Study Alcoves" },
    { id: "sl_al2", x: 5.5, y: 11.5, facing: "north", activity: "browse", roomName: "Study Alcoves" },
    { id: "sl_al3", x: 8.5, y: 11.5, facing: "north", activity: "sip", roomName: "Study Alcoves" },
    { id: "sl_al4", x: 10.5, y: 12.5, facing: "south", activity: "sit", roomName: "Study Alcoves" },
    { id: "sl_al5", x: 6.5, y: 13.5, facing: "north", activity: "wave", roomName: "Study Alcoves" },
    { id: "sl_al6", x: 3.5, y: 15.5, facing: "south", activity: "browse", roomName: "Study Alcoves" },
    { id: "sl_al7", x: 10.5, y: 15.5, facing: "south", activity: "browse", roomName: "Study Alcoves" },
    { id: "sl_at1", x: 18.5, y: 6.5, facing: "south", activity: "sit", roomName: "Reading Atrium" },
    { id: "sl_at2", x: 19.5, y: 8.5, facing: "north", activity: "browse", roomName: "Reading Atrium" },
    { id: "sl_at3", x: 23.5, y: 6.5, facing: "south", activity: "sit", roomName: "Reading Atrium" },
    { id: "sl_at4", x: 24.5, y: 8.5, facing: "north", activity: "sip", roomName: "Reading Atrium" },
    { id: "sl_at5", x: 20.5, y: 8.5, facing: "west", activity: "wave", roomName: "Reading Atrium" },
    { id: "sl_so1", x: 17.5, y: 12.5, facing: "south", activity: "browse", roomName: "South Gallery" },
    { id: "sl_so2", x: 20.5, y: 12.5, facing: "west", activity: "sit", roomName: "South Gallery" },
    { id: "sl_so3", x: 24.5, y: 13.5, facing: "west", activity: "sit", roomName: "South Gallery" },
    { id: "sl_so4", x: 17.5, y: 14.5, facing: "south", activity: "browse", roomName: "South Gallery" },
    { id: "sl_so5", x: 22.5, y: 14.5, facing: "south", activity: "sip", roomName: "South Gallery" },
    { id: "sl_so6", x: 25.5, y: 15.5, facing: "west", activity: "wave", roomName: "South Gallery" },
  ],
});

// ==================== 3. NIGHT MARKET PLAZA ====================
const NIGHT_MARKET_ASCII = [
  "############################",
  "#:::FF::::|:::p::|GGG|JJJJJ#",
  "#::,,,,,::|::::::|GGG|JJJJJ#",
  "#:p,,,,,::|::F:::|GGG|JJJJJ#",
  "#::,|||,::|::::::|DDDBBBBBB#",
  "#p::p:::::::::::p::::::::::#",
  "#:::::p::::::::::::p:::::::#",
  "#:pFF::Fp::~~~~~:::::::FF::#",
  "#::::::::::~~~~~::|::::::::#",
  "#p:::::::::~~~~~::|::p::::p#",
  "#::||:::|::::::::p|::::||::#",
  "#::::::p|::::::::::::::::::#",
  "#:::::::|p:|:::|::,,,,,,,::#",
  "#p:FF::::::|:::|p:,F,,,F,::#",
  "#::::::::::|:::|::,,,,,,,:p#",
  "#:::::::::::::::::,,,,,,,::#",
  "#::FF:::F::p::::p::::F:::::#",
  "############################",
] as const;

const NIGHT_MARKET = makeVenue({
  id: "night-market",
  name: "Night Market Plaza",
  subtitle: "Lantern noodle alleys, koi fountain plaza, tea pavilion & guardhouse",
  palette: {
    floorA: "#B8A99A",
    floorB: "#AEA090",
    carpet: "#C68D54",
    patio: "#A69B8F",
    wallTop: "#523532",
    wallFace: "#382220",
    partitionTop: "#9B4938",
    partitionFace: "#713024",
    furniture: "#8B5836",
    furnitureAccent: "#F9D689",
    accent: "#C85A32",
  },
  ascii: NIGHT_MARKET_ASCII,
  rooms: [
    { name: "Busker Stage", x: 5.5, y: 2.5 },
    { name: "Fountain Plaza", x: 13.5, y: 8.5 },
    { name: "Noodle Alleys", x: 5.5, y: 13 },
    { name: "Tea Pavilion", x: 21.5, y: 13.5 },
    { name: "Guardhouse", x: 19, y: 2.5 },
    { name: "Bamboo Jail", x: 24, y: 2.5 },
  ],
  npcCount: 38,
  activitySpots: [
    { id: "nm_st1", x: 4.5, y: 2.5, facing: "north", activity: "wave", roomName: "Busker Stage" },
    { id: "nm_st2", x: 7.5, y: 2.5, facing: "west", activity: "wave", roomName: "Busker Stage" },
    { id: "nm_st3", x: 6.5, y: 3.5, facing: "north", activity: "sit", roomName: "Busker Stage" },
    { id: "nm_st4", x: 8.5, y: 4.5, facing: "west", activity: "sip", roomName: "Busker Stage" },
    { id: "nm_st5", x: 12.5, y: 2.5, facing: "south", activity: "browse", roomName: "Fountain Plaza" },
    { id: "nm_st6", x: 14.5, y: 4.5, facing: "north", activity: "sip", roomName: "Fountain Plaza" },
    { id: "nm_fp1", x: 11.5, y: 6.5, facing: "south", activity: "wave", roomName: "Fountain Plaza" },
    { id: "nm_fp2", x: 14.5, y: 6.5, facing: "south", activity: "browse", roomName: "Fountain Plaza" },
    { id: "nm_fp3", x: 10.5, y: 8.5, facing: "east", activity: "sit", roomName: "Fountain Plaza" },
    { id: "nm_fp4", x: 16.5, y: 8.5, facing: "west", activity: "sit", roomName: "Fountain Plaza" },
    { id: "nm_fp5", x: 11.5, y: 10.5, facing: "north", activity: "sip", roomName: "Fountain Plaza" },
    { id: "nm_fp6", x: 14.5, y: 10.5, facing: "north", activity: "wave", roomName: "Fountain Plaza" },
    { id: "nm_fp7", x: 23.5, y: 6.5, facing: "south", activity: "browse", roomName: "Fountain Plaza" },
    { id: "nm_fp8", x: 25.5, y: 7.5, facing: "west", activity: "sip", roomName: "Fountain Plaza" },
    { id: "nm_na1", x: 4.5, y: 8.5, facing: "north", activity: "browse", roomName: "Noodle Alleys" },
    { id: "nm_na2", x: 6.5, y: 9.5, facing: "south", activity: "sip", roomName: "Noodle Alleys" },
    { id: "nm_na3", x: 3.5, y: 12.5, facing: "south", activity: "sip", roomName: "Noodle Alleys" },
    { id: "nm_na4", x: 5.5, y: 13.5, facing: "west", activity: "browse", roomName: "Noodle Alleys" },
    { id: "nm_na5", x: 3.5, y: 14.5, facing: "north", activity: "sit", roomName: "Noodle Alleys" },
    { id: "nm_na6", x: 8.5, y: 15.5, facing: "west", activity: "wave", roomName: "Noodle Alleys" },
    { id: "nm_na7", x: 12.5, y: 13.5, facing: "west", activity: "browse", roomName: "Noodle Alleys" },
    { id: "nm_na8", x: 13.5, y: 15.5, facing: "north", activity: "sip", roomName: "Noodle Alleys" },
    { id: "nm_tp1", x: 19.5, y: 12.5, facing: "south", activity: "sit", roomName: "Tea Pavilion" },
    { id: "nm_tp2", x: 23.5, y: 12.5, facing: "south", activity: "sip", roomName: "Tea Pavilion" },
    { id: "nm_tp3", x: 20.5, y: 13.5, facing: "west", activity: "sip", roomName: "Tea Pavilion" },
    { id: "nm_tp4", x: 19.5, y: 14.5, facing: "north", activity: "sit", roomName: "Tea Pavilion" },
    { id: "nm_tp5", x: 23.5, y: 14.5, facing: "north", activity: "wave", roomName: "Tea Pavilion" },
    { id: "nm_tp6", x: 25.5, y: 12.5, facing: "west", activity: "browse", roomName: "Tea Pavilion" },
    { id: "nm_tp7", x: 21.5, y: 15.5, facing: "south", activity: "sit", roomName: "Tea Pavilion" },
  ],
});

// ==================== 4. BOTANICAL ART GALLERY ====================
const ART_GALLERY_ASCII = [
  "############################",
  "#..FF....|.......|GGG|JJJJJ#",
  "#........|.......|GGG|JJJJJ#",
  "#........|..FF..o|GGG|JJJJJ#",
  "#..||||..|o......|DDDBBBBBB#",
  "#o....................o....#",
  "#.......o...o..o...........#",
  "#..||..F.,,,..|..||||...F.o#",
  "#o.||....,F,..|............#",
  "#........,,,..|............#",
  "#......o......|.o||||...|||#",
  "#|||.o.||||..o.........o...#",
  "#::::::::::::::::::::::::::#",
  "#::::::::::::FF::::F:::F::p#",
  "#::F::::F::::::::::::::::::#",
  "#::::::::::::::::::::::::::#",
  "#::p::::p::p::p::p:::F:::::#",
  "############################",
] as const;

const ART_GALLERY = makeVenue({
  id: "art-gallery",
  name: "Botanical Art Gallery",
  subtitle: "Partitioned exhibit wings, sculpture rotunda, greenhouse & vault jail",
  palette: {
    floorA: "#EFE9DF",
    floorB: "#E6DED2",
    carpet: "#7F9B87",
    patio: "#D7E2D4",
    wallTop: "#4A4540",
    wallFace: "#312D29",
    partitionTop: "#6F8876",
    partitionFace: "#4E6354",
    furniture: "#A17F5A",
    furnitureAccent: "#FAF5EC",
    accent: "#3D6E5C",
  },
  ascii: ART_GALLERY_ASCII,
  rooms: [
    { name: "West Exhibit Wing", x: 5, y: 3.5 },
    { name: "Sculpture Rotunda", x: 11.5, y: 6.5 },
    { name: "East Exhibit Wing", x: 21, y: 9.5 },
    { name: "Botanical Greenhouse", x: 14, y: 15.5 },
    { name: "Security Desk", x: 19.5, y: 2.5 },
    { name: "Vault Jail", x: 24, y: 2.5 },
  ],
  npcCount: 36,
  activitySpots: [
    { id: "ag_w1", x: 3.5, y: 2.5, facing: "north", activity: "browse", roomName: "West Exhibit Wing" },
    { id: "ag_w2", x: 6.5, y: 3.5, facing: "south", activity: "browse", roomName: "West Exhibit Wing" },
    { id: "ag_w3", x: 4.5, y: 5.5, facing: "north", activity: "browse", roomName: "West Exhibit Wing" },
    { id: "ag_w4", x: 7.5, y: 4.5, facing: "west", activity: "wave", roomName: "West Exhibit Wing" },
    { id: "ag_w5", x: 4.5, y: 6.5, facing: "north", activity: "sit", roomName: "West Exhibit Wing" },
    { id: "ag_w6", x: 5.5, y: 8.5, facing: "west", activity: "browse", roomName: "West Exhibit Wing" },
    { id: "ag_r1", x: 12.5, y: 2.5, facing: "south", activity: "browse", roomName: "Sculpture Rotunda" },
    { id: "ag_r2", x: 13.5, y: 4.5, facing: "north", activity: "browse", roomName: "Sculpture Rotunda" },
    { id: "ag_r3", x: 10.5, y: 7.5, facing: "south", activity: "browse", roomName: "Sculpture Rotunda" },
    { id: "ag_r4", x: 10.5, y: 9.5, facing: "north", activity: "sit", roomName: "Sculpture Rotunda" },
    { id: "ag_r5", x: 13.5, y: 8.5, facing: "west", activity: "wave", roomName: "Sculpture Rotunda" },
    { id: "ag_e1", x: 19.5, y: 6.5, facing: "south", activity: "browse", roomName: "East Exhibit Wing" },
    { id: "ag_e2", x: 24.5, y: 6.5, facing: "south", activity: "browse", roomName: "East Exhibit Wing" },
    { id: "ag_e3", x: 18.5, y: 8.5, facing: "north", activity: "browse", roomName: "East Exhibit Wing" },
    { id: "ag_e4", x: 21.5, y: 8.5, facing: "north", activity: "wave", roomName: "East Exhibit Wing" },
    { id: "ag_e5", x: 24.5, y: 8.5, facing: "north", activity: "browse", roomName: "East Exhibit Wing" },
    { id: "ag_e6", x: 20.5, y: 11.5, facing: "north", activity: "sit", roomName: "East Exhibit Wing" },
    { id: "ag_g1", x: 3.5, y: 13.5, facing: "south", activity: "browse", roomName: "Botanical Greenhouse" },
    { id: "ag_g2", x: 8.5, y: 13.5, facing: "south", activity: "sip", roomName: "Botanical Greenhouse" },
    { id: "ag_g3", x: 5.5, y: 14.5, facing: "west", activity: "sit", roomName: "Botanical Greenhouse" },
    { id: "ag_g4", x: 11.5, y: 14.5, facing: "west", activity: "wave", roomName: "Botanical Greenhouse" },
    { id: "ag_g5", x: 16.5, y: 13.5, facing: "south", activity: "sip", roomName: "Botanical Greenhouse" },
    { id: "ag_g6", x: 19.5, y: 14.5, facing: "north", activity: "browse", roomName: "Botanical Greenhouse" },
    { id: "ag_g7", x: 23.5, y: 14.5, facing: "north", activity: "browse", roomName: "Botanical Greenhouse" },
    { id: "ag_g8", x: 21.5, y: 15.5, facing: "south", activity: "sit", roomName: "Botanical Greenhouse" },
    { id: "ag_g9", x: 25.5, y: 15.5, facing: "west", activity: "sip", roomName: "Botanical Greenhouse" },
  ],
});

// ==================== COZY (2–4p) & GRAND (9–16p) TIER BUILDERS ====================

interface CozyClosureSpec {
  closedRoomName: string;
  isClosed: (x: number, y: number) => boolean;
  isRope: (x: number, y: number) => boolean;
  excludedRestKeys?: readonly string[];
  extraRestSpots?: ReadonlyArray<{ x: number; y: number }>;
}

const COZY_CLOSURES: Record<CrowdVenueId, CozyClosureSpec> = {
  "grand-bistro": {
    closedRoomName: "Garden Patio",
    // Keep the 2-tile Guard Post landing corridor completely clear of stationary rest spots
    excludedRestKeys: ["17,6"],
    isRope: (x, y) =>
      (x === 21 && (y === 5 || y === 6)) ||
      (y === 7 && x >= 15 && x <= 20) ||
      (x === 15 && y >= 14 && y <= 16),
    isClosed: (x, y) =>
      (x >= 15 && x <= 26 && y >= 7 && y <= 16) ||
      (x >= 21 && x <= 26 && (y === 5 || y === 6)),
  },
  "sunlit-library": {
    closedRoomName: "South Gallery",
    excludedRestKeys: ["12,14"],
    isRope: (x, y) =>
      (y === 10 && ((x >= 14 && x <= 15) || (x >= 20 && x <= 22))) ||
      (x === 13 && (y === 15 || y === 16)),
    isClosed: (x, y) =>
      (x >= 14 && x <= 26 && y >= 11 && y <= 16) ||
      (y === 10 && ((x >= 14 && x <= 15) || (x >= 20 && x <= 22))) ||
      (x === 13 && (y === 15 || y === 16)),
  },
  "night-market": {
    closedRoomName: "Tea Pavilion",
    // Keep the 2-tile east alley around the Koi Fountain (x=16..17) completely unobstructed
    excludedRestKeys: ["17,10", "16,13", "16,16"],
    isRope: (x, y) =>
      (y === 10 && ((x >= 19 && x <= 22) || (x >= 25 && x <= 26))) ||
      (x === 18 && y >= 11 && y <= 16),
    isClosed: (x, y) => x >= 18 && x <= 26 && y >= 11 && y <= 16,
  },
  "art-gallery": {
    closedRoomName: "Botanical Greenhouse",
    // Keep the 2-tile central gallery corridor (y=5..6) completely unobstructed
    excludedRestKeys: ["15,6", "16,10"],
    extraRestSpots: [
      { x: 5.5, y: 1.5 },
      { x: 22.5, y: 6.5 },
    ],
    isRope: (x, y) =>
      (y === 11 && ((x >= 4 && x <= 6) || (x >= 11 && x <= 14))) ||
      (y === 10 && ((x >= 15 && x <= 16) || (x >= 21 && x <= 23))),
    isClosed: (x, y) =>
      (x >= 1 && x <= 26 && y >= 11 && y <= 16) ||
      (y === 10 && ((x >= 15 && x <= 16) || (x >= 21 && x <= 23))),
  },
};

function buildCozyVenue(base: CrowdVenueMap): CrowdVenueMap {
  const spec = COZY_CLOSURES[base.id];
  const tiles = [...base.tiles];
  for (let y = 0; y < base.rows; y++) {
    for (let x = 0; x < base.cols; x++) {
      const idx = y * base.cols + x;
      if (spec.isRope(x, y)) {
        tiles[idx] = "velvet_rope";
      } else if (spec.isClosed(x, y)) {
        tiles[idx] = "closed_wing";
      }
    }
  }
  const isOpenTile = (pt: { x: number; y: number }) => {
    const kind = tiles[Math.floor(pt.y) * base.cols + Math.floor(pt.x)];
    return kind === "floor" || kind === "carpet" || kind === "patio";
  };
  const excludedRest = new Set(spec.excludedRestKeys ?? []);
  return {
    ...base,
    tier: "cozy",
    tiles,
    rooms: base.rooms.filter((r) => r.name !== spec.closedRoomName),
    activitySpots: base.activitySpots.filter(isOpenTile),
    restSpots: [
      ...base.restSpots.filter(
        (pt) => isOpenTile(pt) && !excludedRest.has(`${Math.floor(pt.x)},${Math.floor(pt.y)}`)
      ),
      ...(spec.extraRestSpots ?? []),
    ],
  };
}

interface GrandWingSpec {
  eastRoomName: string;
  southRoomName: string;
  prefix: string;
  wingFloor: "." | ":";
  eastActivities: readonly Exclude<BlendActivity, "none">[];
  southActivities: readonly Exclude<BlendActivity, "none">[];
}

const GRAND_WING_SPECS: Record<CrowdVenueId, GrandWingSpec> = {
  "grand-bistro": {
    eastRoomName: "Wine Cellar Lounge",
    southRoomName: "Rooftop Conservatory",
    prefix: "gb_g",
    wingFloor: ".",
    eastActivities: ["sip", "sit", "sip", "browse", "wave", "sit", "sip", "browse"],
    southActivities: ["sit", "sip", "wave", "sit", "browse", "sip", "sit", "wave", "sip"],
  },
  "sunlit-library": {
    eastRoomName: "Cartography Vault",
    southRoomName: "Clocktower Hall",
    prefix: "sl_g",
    wingFloor: ".",
    eastActivities: ["browse", "sit", "browse", "browse", "wave", "sit", "browse", "sip"],
    southActivities: ["sit", "browse", "wave", "sit", "browse", "sip", "sit", "browse", "wave"],
  },
  "night-market": {
    eastRoomName: "Spice Bazaar",
    southRoomName: "Lantern Canal Walk",
    prefix: "nm_g",
    wingFloor: ":",
    eastActivities: ["browse", "sip", "wave", "browse", "sip", "sit", "browse", "wave"],
    southActivities: ["sip", "browse", "wave", "sit", "sip", "browse", "wave", "sip", "sit"],
  },
  "art-gallery": {
    eastRoomName: "Sculpture Courtyard",
    southRoomName: "Sunroom Café",
    prefix: "ag_g",
    wingFloor: ":",
    eastActivities: ["browse", "browse", "sit", "wave", "browse", "sit", "browse", "sip"],
    southActivities: ["sip", "browse", "sit", "sip", "wave", "browse", "sit", "sip", "wave"],
  },
};

const BASE_ASCII_BY_ID: Record<CrowdVenueId, readonly string[]> = {
  "grand-bistro": GRAND_BISTRO_ASCII,
  "sunlit-library": SUNLIT_LIBRARY_ASCII,
  "night-market": NIGHT_MARKET_ASCII,
  "art-gallery": ART_GALLERY_ASCII,
};

function buildGrandVenue(base: CrowdVenueMap): CrowdVenueMap {
  const spec = GRAND_WING_SPECS[base.id];
  const baseAscii = BASE_ASCII_BY_ID[base.id];
  const f = spec.wingFloor;
  const r = f === ":" ? "p" : "o";

  // East Wing columns x = 27..35 (9 chars wide) for rows y = 0..16.
  // Connects seamlessly through x=27 via two 3-tile archways (y=6..8 & y=13..15)
  // and down into the South Wing via a 6-tile opening at y=17 (x=29..34).
  const eastRows: string[] = [
    "#########", // y=0
    `#${f}${f},,,${f}${f}#`, // y=1
    `#${f},,,,,${f}#`, // y=2
    `#${f},FFF,${f}#`, // y=3
    `#${f},,,,,${f}#`, // y=4
    `#${r}${f}${f}${f}${f}${f}${r}#`, // y=5
    `${f}${f}${f}${f}${f}${f}${f}${f}#`, // y=6 (archway)
    `${f}${f}${f}${f}${f}${f}${f}${f}#`, // y=7 (archway)
    `${f}${f}${f}${f}${f}${f}${f}${f}#`, // y=8 (archway)
    `#${f}${f}FFF${f}${f}#`, // y=9
    `#${f}${f}${f}${f}${f}${f}${f}#`, // y=10
    `#${r}${f}${f}${f}${f}${f}${r}#`, // y=11
    `#${f},,,,,${f}#`, // y=12
    `${f}${f},FFF,${f}#`, // y=13 (archway)
    `${f}${f},,,,,${f}#`, // y=14 (archway)
    `${f}${f}${f}${f}${f}${f}${f}${f}#`, // y=15 (archway)
    `#${f}${f}${r}${f}${f}${r}${f}#`, // y=16
  ];

  const expandedAscii: string[] = [];
  for (let y = 0; y < 17; y++) {
    // Keep x=0..26 of base row and attach x=27..35 of East Wing (total 36 cols)
    expandedAscii.push(baseAscii[y]!.slice(0, 27) + eastRows[y]!);
  }

  // South Wing rows y = 17..21 (36 cols wide):
  // y=17 opens 3 wide archways into the base venue (x=5..7, 12..15, 23..25) + 6-tile archway from East Wing (x=29..34)!
  // y=18..19 stay a wide 2-tile-tall concourse (with 4 rest spots centered under the wide archways); all table spots sit along y=20!
  expandedAscii.push(
    `#||||${f}${f}${f}||||${f}${f}${f}${f}|||||||${f}${f}${f}|||${f}${f}${f}${f}${f}${f}#` // y=17 (36)
  );
  expandedAscii.push(
    `#${f}${f},,,${r}${f}${f}${f}${f}${f},${r},,${f}${f}${f}${f}${f},,,${r}${f}${f}${f}${f}${f},${r},${f}${f}#` // y=18 (36)
  );
  expandedAscii.push(
    `#${f}${f},,,,${f}${f}${f}${f}${f},,,,${f}${f}${f}${f}${f},,,,${f}${f}${f}${f}${f},,,${f}${f}#` // y=19 (36)
  );
  expandedAscii.push(
    `#${f}${f}${f}FF${f}${f}${f}${f}${f}${f}${f}FF${f}${f}${f}${f}${f}${f}${f}FF${f}${f}${f}${f}${f}${f}${f}FF${f}${f}#` // y=20 (36)
  );
  expandedAscii.push("####################################"); // y=21

  const eastCoords: ReadonlyArray<{ x: number; y: number; facing: ActivitySpot["facing"] }> = [
    { x: 30.5, y: 2.5, facing: "south" },
    { x: 33.5, y: 2.5, facing: "west" },
    { x: 30.5, y: 4.5, facing: "north" },
    { x: 32.5, y: 7.5, facing: "west" },
    { x: 30.5, y: 8.5, facing: "south" },
    { x: 32.5, y: 10.5, facing: "north" },
    { x: 30.5, y: 12.5, facing: "south" },
    { x: 32.5, y: 14.5, facing: "north" },
  ];

  const southCoords: ReadonlyArray<{ x: number; y: number; facing: ActivitySpot["facing"] }> = [
    { x: 3.5, y: 20.5, facing: "east" },
    { x: 6.5, y: 20.5, facing: "west" },
    { x: 9.5, y: 20.5, facing: "north" },
    { x: 12.5, y: 20.5, facing: "east" },
    { x: 15.5, y: 20.5, facing: "west" },
    { x: 18.5, y: 20.5, facing: "north" },
    { x: 21.5, y: 20.5, facing: "east" },
    { x: 24.5, y: 20.5, facing: "west" },
    { x: 27.5, y: 20.5, facing: "north" },
    { x: 30.5, y: 20.5, facing: "east" },
  ];

  const extraSpots: ActivitySpot[] = [
    ...eastCoords.map((c, idx) => ({
      id: `${spec.prefix}_e${idx + 1}`,
      x: c.x,
      y: c.y,
      facing: c.facing,
      activity: spec.eastActivities[idx] ?? "browse",
      roomName: spec.eastRoomName,
    })),
    ...southCoords.map((c, idx) => ({
      id: `${spec.prefix}_s${idx + 1}`,
      x: c.x,
      y: c.y,
      facing: c.facing,
      activity: spec.southActivities[idx] ?? "sit",
      roomName: spec.southRoomName,
    })),
  ];

  return makeVenue({
    id: base.id,
    tier: "grand",
    name: base.name,
    subtitle: `${base.subtitle} · +${spec.eastRoomName} & ${spec.southRoomName}`,
    palette: base.palette,
    ascii: expandedAscii,
    rooms: [
      ...base.rooms,
      { name: spec.eastRoomName, x: 31.5, y: 7 },
      { name: spec.southRoomName, x: 17.5, y: 19.5 },
    ],
    activitySpots: [...base.activitySpots, ...extraSpots],
    npcCount: 38,
  });
}

export const CROWD_VENUES: Record<CrowdVenueId, CrowdVenueMap> = {
  "grand-bistro": GRAND_BISTRO,
  "sunlit-library": SUNLIT_LIBRARY,
  "night-market": NIGHT_MARKET,
  "art-gallery": ART_GALLERY,
};

const CROWD_VENUES_BY_TIER: Record<CrowdMapTier, Record<CrowdVenueId, CrowdVenueMap>> = {
  cozy: {
    "grand-bistro": buildCozyVenue(GRAND_BISTRO),
    "sunlit-library": buildCozyVenue(SUNLIT_LIBRARY),
    "night-market": buildCozyVenue(NIGHT_MARKET),
    "art-gallery": buildCozyVenue(ART_GALLERY),
  },
  standard: CROWD_VENUES,
  grand: {
    "grand-bistro": buildGrandVenue(GRAND_BISTRO),
    "sunlit-library": buildGrandVenue(SUNLIT_LIBRARY),
    "night-market": buildGrandVenue(NIGHT_MARKET),
    "art-gallery": buildGrandVenue(ART_GALLERY),
  },
};

export const CROWD_VENUE_LIST: readonly CrowdVenueId[] = [
  "grand-bistro",
  "sunlit-library",
  "night-market",
  "art-gallery",
];

export function computeMapTier(playerCount: number): CrowdMapTier {
  if (playerCount >= 9) return "grand";
  if (playerCount <= 4) return "cozy";
  return "standard";
}

export function getCrowdVenue(
  id: CrowdVenueId,
  tier: CrowdMapTier = "standard"
): CrowdVenueMap {
  const byTier = CROWD_VENUES_BY_TIER[tier] ?? CROWD_VENUES;
  return byTier[id] ?? byTier["grand-bistro"];
}

export function getVenueTile(
  venue: CrowdVenueMap,
  tx: number,
  ty: number
): CrowdTileKind {
  if (tx < 0 || ty < 0 || tx >= venue.cols || ty >= venue.rows) return "wall";
  return venue.tiles[ty * venue.cols + tx] ?? "wall";
}

export function isVenueTileSolid(
  kind: CrowdTileKind,
  options: { allowGuardGate: boolean; insideJail: boolean }
): boolean {
  if (options.insideJail) {
    // Jailed players stay cleanly inside the barred jail floor!
    return kind !== "jail_floor";
  }
  switch (kind) {
    case "wall":
    case "partition":
    case "furniture":
    case "water":
    case "jail_bar":
    case "jail_floor":
    case "velvet_rope":
    case "closed_wing":
      return true;
    case "guard_gate":
      return !options.allowGuardGate;
    case "floor":
    case "carpet":
    case "patio":
    case "guard_floor":
    default:
      return false;
  }
}

/**
 * Computes a clean tile-to-tile BFS path between two world coordinates.
 * Guest walks may exclude other actors’ occupied cells. The start is always allowed.
 */
export function findVenuePath(
  venue: CrowdVenueMap,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  allowGuardGate = true,
  blockedTiles?: ReadonlySet<number>
): Array<{ x: number; y: number }> {
  const sx = Math.max(0, Math.min(venue.cols - 1, Math.floor(fromX)));
  const sy = Math.max(0, Math.min(venue.rows - 1, Math.floor(fromY)));
  const gx = Math.max(0, Math.min(venue.cols - 1, Math.floor(toX)));
  const gy = Math.max(0, Math.min(venue.rows - 1, Math.floor(toY)));

  if (sx === gx && sy === gy) {
    return [{ x: gx + 0.5, y: gy + 0.5 }];
  }

  const total = venue.cols * venue.rows;
  const visited = new Uint8Array(total);
  const parent = new Int16Array(total);
  parent.fill(-1);

  const startIdx = sy * venue.cols + sx;
  const goalIdx = gy * venue.cols + gx;
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % venue.cols;
    const cy = Math.floor(cur / venue.cols);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= venue.cols || ny >= venue.rows) continue;
      const nIdx = ny * venue.cols + nx;
      if (visited[nIdx] || blockedTiles?.has(nIdx)) continue;
      const kind = venue.tiles[nIdx]!;
      if (
        isVenueTileSolid(kind, {
          allowGuardGate,
          insideJail: false,
        })
      ) {
        continue;
      }
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!found) return [];

  const rev: Array<{ x: number; y: number }> = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    const cx = cur % venue.cols;
    const cy = Math.floor(cur / venue.cols);
    rev.push({ x: cx + 0.5, y: cy + 0.5 });
    cur = parent[cur]!;
  }
  rev.reverse();
  return rev;
}

/**
 * Resolves which playable room zone an actor is currently standing in by
 * checking the nearest room ActivitySpot across the venue.
 */
export function getRoomNameAt(venue: CrowdVenueMap, x: number, y: number): string {
  let bestRoom = venue.rooms[0]?.name ?? "Main Hall";
  let bestDist = Infinity;
  for (const spot of venue.activitySpots) {
    const d = Math.hypot(spot.x - x, spot.y - y);
    if (d < bestDist) {
      bestDist = d;
      bestRoom = spot.roomName;
    }
  }
  return bestRoom;
}

/**
 * Generates cozy, concise venue-flavored task labels matching each ActivitySpot.
 */
export function buildCrowdTaskLabel(
  venueId: CrowdVenueId,
  spot: ActivitySpot
): string {
  const room = spot.roomName;
  switch (spot.activity) {
    case "sip":
      if (room === "Espresso Bar") return "Sip at Espresso Bar";
      if (room === "Tea Pavilion") return "Sip Tea at Tea Pavilion";
      if (room === "Noodle Alleys") return "Slurp Broth in Noodle Alleys";
      if (room === "Garden Patio") return "Sip Latte on Garden Patio";
      if (room === "Botanical Greenhouse") return "Sip Tea in Greenhouse";
      if (room === "Fountain Plaza") return "Sip Drink by Fountain Plaza";
      return `Sip at ${room}`;
    case "browse":
      if (room === "North Stacks") return "Browse North Stacks";
      if (room === "Sculpture Rotunda") return "Admire Sculpture Rotunda";
      if (room === "West Exhibit Wing") return "Admire West Exhibit Wing";
      if (room === "East Exhibit Wing") return "Admire East Exhibit Wing";
      if (room === "Botanical Greenhouse") return "Admire Greenhouse Flora";
      if (room === "Espresso Bar") return "Check Espresso Bar Menu";
      if (room === "Noodle Alleys") return "Browse Noodle Alleys";
      if (venueId === "art-gallery") return `Admire ${room}`;
      return `Browse ${room}`;
    case "sit":
      if (room === "Tea Pavilion") return "Rest at Tea Pavilion";
      if (room === "Private Booths") return "Relax in Private Booths";
      if (room === "Garden Patio") return "Rest on Garden Patio";
      if (room === "Study Alcoves") return "Study in Study Alcoves";
      if (room === "Reading Atrium") return "Rest in Reading Atrium";
      if (room === "Main Dining Hall") return "Dine in Main Dining Hall";
      if (room === "Sculpture Rotunda") return "Rest at Sculpture Rotunda";
      return `Rest at ${room}`;
    case "wave":
      if (room === "Busker Stage") return "Cheer at Busker Stage";
      if (room === "Fountain Plaza") return "Greet at Fountain Plaza";
      if (room === "Main Dining Hall") return "Greet in Dining Hall";
      if (room === "Espresso Bar") return "Wave at Espresso Bar";
      return `Greet at ${room}`;
  }
}
