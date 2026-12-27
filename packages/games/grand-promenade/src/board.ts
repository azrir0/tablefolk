import type {
  BoardTileSpec,
  DistrictId,
  DistrictMeta,
  EventCardSpec,
  GrandPromenadeState,
  PromenadePlayer,
  TileOwnershipState,
} from "./types.js";

export const BOARD_SIZE = 24;
export const START_TILE_ID = 0;
export const JAIL_TILE_ID = 6;
export const PLAZA_TILE_ID = 12;
export const GO_TO_JAIL_TILE_ID = 18;
export const PASS_START_BONUS = 200;
export const LAND_START_BONUS = 300;
export const PLAZA_STIPEND = 100;
export const JAIL_BAIL_COST = 50;
export const MIN_AUCTION_BID = 10;
export const MAX_SHOPS_PER_TILE = 4; // 1..3 = Shops, 4 = Grand Hotel

export const DISTRICT_ORDER: readonly DistrictId[] = [
  "cinnamon",
  "sage",
  "harbor",
  "sunstone",
  "terracotta",
  "royal",
] as const;

export const DISTRICT_META: Record<DistrictId, DistrictMeta> = {
  cinnamon: {
    id: "cinnamon",
    name: "Cinnamon Quarter",
    color: "#9E5A3C",
    softBg: "#F7EAE2",
    textColor: "#5A2E1B",
    tileIds: [1, 3],
  },
  sage: {
    id: "sage",
    name: "Sage Gardens",
    color: "#3D8B63",
    softBg: "#E6F4EC",
    textColor: "#1E5137",
    tileIds: [7, 8],
  },
  harbor: {
    id: "harbor",
    name: "Harbor Quarter",
    color: "#3777B0",
    softBg: "#E5F0FA",
    textColor: "#1D456B",
    tileIds: [10, 11],
  },
  sunstone: {
    id: "sunstone",
    name: "Sunstone Arcade",
    color: "#D48E24",
    softBg: "#FDF2DC",
    textColor: "#6E4609",
    tileIds: [13, 15, 17],
  },
  terracotta: {
    id: "terracotta",
    name: "Terracotta Terrace",
    color: "#C45540",
    softBg: "#FBE9E5",
    textColor: "#6E271A",
    tileIds: [19, 20],
  },
  royal: {
    id: "royal",
    name: "Royal Promenade",
    color: "#5C4B8A",
    softBg: "#EFEBF9",
    textColor: "#332754",
    tileIds: [22, 23],
  },
};

export const PROMENADE_TILES: readonly BoardTileSpec[] = [
  // Corner 0 (Bottom-Right)
  {
    id: 0,
    name: "Promenade Start",
    shortName: "START",
    kind: "start",
    side: "corner",
    gridRow: 6,
    gridCol: 6,
    subtitle: "Pass +$200 · Land +$300",
  },
  // Bottom Row (Right -> Left: 1..5)
  {
    id: 1,
    name: "Cinnamon Lane",
    shortName: "Cinnamon Ln",
    kind: "property",
    side: "bottom",
    gridRow: 6,
    gridCol: 5,
    district: "cinnamon",
    price: 100,
    buildCost: 50,
    mortgageValue: 50,
    rents: [10, 35, 90, 175, 280],
  },
  {
    id: 2,
    name: "Town Chest",
    shortName: "Town Chest",
    kind: "chest",
    side: "bottom",
    gridRow: 6,
    gridCol: 4,
    subtitle: "Community Choice",
  },
  {
    id: 3,
    name: "Brioche Square",
    shortName: "Brioche Sq",
    kind: "property",
    side: "bottom",
    gridRow: 6,
    gridCol: 3,
    district: "cinnamon",
    price: 120,
    buildCost: 50,
    mortgageValue: 60,
    rents: [12, 42, 105, 200, 320],
  },
  {
    id: 4,
    name: "Southbound Tram",
    shortName: "South Tram",
    kind: "tram",
    side: "bottom",
    gridRow: 6,
    gridCol: 2,
    price: 160,
    mortgageValue: 80,
    subtitle: "1 Tram $45 · 2 Trams $110",
  },
  {
    id: 5,
    name: "Sunlit Gazette",
    shortName: "Gazette",
    kind: "gazette",
    side: "bottom",
    gridRow: 6,
    gridCol: 1,
    subtitle: "City News Choice",
  },
  // Corner 6 (Bottom-Left)
  {
    id: 6,
    name: "Cozy Jail / Visiting",
    shortName: "COZY JAIL",
    kind: "jail",
    side: "corner",
    gridRow: 6,
    gridCol: 0,
    subtitle: "Tea Parlour · Bail $50",
  },
  // Left Column (Bottom -> Top: 7..11)
  {
    id: 7,
    name: "Matcha Nook",
    shortName: "Matcha Nook",
    kind: "property",
    side: "left",
    gridRow: 5,
    gridCol: 0,
    district: "sage",
    price: 150,
    buildCost: 75,
    mortgageValue: 75,
    rents: [15, 55, 130, 245, 380],
  },
  {
    id: 8,
    name: "Botanic Arcade",
    shortName: "Botanic Arc",
    kind: "property",
    side: "left",
    gridRow: 4,
    gridCol: 0,
    district: "sage",
    price: 170,
    buildCost: 75,
    mortgageValue: 85,
    rents: [18, 62, 145, 275, 420],
  },
  {
    id: 9,
    name: "Guild Exchange",
    shortName: "Exchange",
    kind: "exchange",
    side: "left",
    gridRow: 3,
    gridCol: 0,
    price: 150,
    mortgageValue: 75,
    subtitle: "Dice×10 (×16 w/ Tram)",
  },
  {
    id: 10,
    name: "Lantern Wharf",
    shortName: "Lantern Whf",
    kind: "property",
    side: "left",
    gridRow: 2,
    gridCol: 0,
    district: "harbor",
    price: 190,
    buildCost: 100,
    mortgageValue: 95,
    rents: [20, 72, 170, 320, 480],
  },
  {
    id: 11,
    name: "Tidepool Pier",
    shortName: "Tidepool Pr",
    kind: "property",
    side: "left",
    gridRow: 1,
    gridCol: 0,
    district: "harbor",
    price: 210,
    buildCost: 100,
    mortgageValue: 105,
    rents: [22, 80, 185, 350, 520],
  },
  // Corner 12 (Top-Left)
  {
    id: 12,
    name: "Market Plaza",
    shortName: "PLAZA",
    kind: "plaza",
    side: "corner",
    gridRow: 0,
    gridCol: 0,
    subtitle: "+$100 Lowest Net Worth",
  },
  // Top Row (Left -> Right: 13..17)
  {
    id: 13,
    name: "Sunstone Alley",
    shortName: "Sunstone Aly",
    kind: "property",
    side: "top",
    gridRow: 0,
    gridCol: 1,
    district: "sunstone",
    price: 230,
    buildCost: 125,
    mortgageValue: 115,
    rents: [24, 85, 205, 380, 570],
  },
  {
    id: 14,
    name: "Town Chest",
    shortName: "Town Chest",
    kind: "chest",
    side: "top",
    gridRow: 0,
    gridCol: 2,
    subtitle: "Community Choice",
  },
  {
    id: 15,
    name: "Gilded Gallery",
    shortName: "Gilded Gal",
    kind: "property",
    side: "top",
    gridRow: 0,
    gridCol: 3,
    district: "sunstone",
    price: 240,
    buildCost: 125,
    mortgageValue: 120,
    rents: [26, 90, 215, 400, 600],
  },
  {
    id: 16,
    name: "Northbound Tram",
    shortName: "North Tram",
    kind: "tram",
    side: "top",
    gridRow: 0,
    gridCol: 4,
    price: 160,
    mortgageValue: 80,
    subtitle: "1 Tram $45 · 2 Trams $110",
  },
  {
    id: 17,
    name: "Clocktower Mews",
    shortName: "Clocktower",
    kind: "property",
    side: "top",
    gridRow: 0,
    gridCol: 5,
    district: "sunstone",
    price: 260,
    buildCost: 125,
    mortgageValue: 130,
    rents: [28, 100, 235, 430, 650],
  },
  // Corner 18 (Top-Right)
  {
    id: 18,
    name: "Go To Jail",
    shortName: "GO TO JAIL",
    kind: "go_to_jail",
    side: "corner",
    gridRow: 0,
    gridCol: 6,
    subtitle: "Escort to Cozy Jail",
  },
  // Right Column (Top -> Bottom: 19..23)
  {
    id: 19,
    name: "Velvet Promenade",
    shortName: "Velvet Prom",
    kind: "property",
    side: "right",
    gridRow: 1,
    gridCol: 6,
    district: "terracotta",
    price: 280,
    buildCost: 150,
    mortgageValue: 140,
    rents: [30, 110, 260, 480, 720],
  },
  {
    id: 20,
    name: "Opera Courtyard",
    shortName: "Opera Ct",
    kind: "property",
    side: "right",
    gridRow: 2,
    gridCol: 6,
    district: "terracotta",
    price: 300,
    buildCost: 150,
    mortgageValue: 150,
    rents: [34, 120, 285, 520, 780],
  },
  {
    id: 21,
    name: "Sunlit Gazette",
    shortName: "Gazette",
    kind: "gazette",
    side: "right",
    gridRow: 3,
    gridCol: 6,
    subtitle: "City News Choice",
  },
  {
    id: 22,
    name: "Crown Conservatory",
    shortName: "Crown Cons",
    kind: "property",
    side: "right",
    gridRow: 4,
    gridCol: 6,
    district: "royal",
    price: 350,
    buildCost: 175,
    mortgageValue: 175,
    rents: [40, 145, 340, 620, 920],
  },
  {
    id: 23,
    name: "Grand Pavilion",
    shortName: "Grand Pav",
    kind: "property",
    side: "right",
    gridRow: 5,
    gridCol: 6,
    district: "royal",
    price: 400,
    buildCost: 175,
    mortgageValue: 200,
    rents: [48, 170, 390, 700, 1050],
  },
] as const;

export const TRAM_TILE_IDS = [4, 16] as const;
export const EXCHANGE_TILE_ID = 9;

export const GAZETTE_CARDS: readonly EventCardSpec[] = [
  {
    id: "gz_express_tram",
    deck: "gazette",
    title: "Express Tram Pass",
    flavor: "The conductor waves you aboard an express streetcar across the boulevard!",
    choices: [
      {
        label: "Ride to Promenade Start",
        detail: "Jump to Start and collect the +$300 direct landing bonus.",
      },
      {
        label: "Scout Nearest Unowned Deed",
        detail: "Advance to the next unowned property (or nearest Tram if all owned).",
      },
    ],
  },
  {
    id: "gz_lantern_parade",
    deck: "gazette",
    title: "Boulevard Lantern Parade",
    flavor: "Festive stalls line the cobbles as visitors stream through the district.",
    choices: [
      {
        label: "Sponsor Parade (-$50, +$40/rival)",
        detail: "Pay $50 setup cost, then collect $40 from every active rival.",
      },
      {
        label: "Host Pastry Stand (+$90)",
        detail: "Take a guaranteed +$90 directly from the Bank.",
      },
    ],
  },
  {
    id: "gz_architect_grant",
    deck: "gazette",
    title: "Guild Architect Grant",
    flavor: "The Town Council rewards enterprising shopkeepers along the Promenade.",
    choices: [
      {
        label: "Claim Jail Escape Pass",
        detail: "Keep a free Escape Pass (+$30 bonus cash too!).",
      },
      {
        label: "Take Full Cash Grant (+$100)",
        detail: "Pocket +$100 immediately to fund deeds or shops.",
      },
    ],
  },
  {
    id: "gz_midnight_courier",
    deck: "gazette",
    title: "Sunlit Courier Detour",
    flavor: "A friendly bicycle courier offers a quick lift along the avenue.",
    choices: [
      {
        label: "Dash Forward 3 Spaces",
        detail: "Move 3 spaces ahead and resolve the destination tile.",
      },
      {
        label: "Stroll Back 2 Spaces",
        detail: "Step back 2 spaces (dodges expensive hotels ahead!).",
      },
    ],
  },
  {
    id: "gz_reappraisal",
    deck: "gazette",
    title: "District Reappraisal",
    flavor: "Inspectors review awning permits across all improved storefronts.",
    choices: [
      {
        label: "Pay Per Building ($30/Shop · $75/Hotel)",
        detail: "Free if you own no buildings yet!",
      },
      {
        label: "Pay Flat Guild Permit ($75)",
        detail: "Cap your fee at $75 if you own lots of shops.",
      },
    ],
  },
  {
    id: "gz_grand_gala",
    deck: "gazette",
    title: "Grand Pavilion Invitation",
    flavor: "An embossed golden ticket arrives for tonight's conservatory gala.",
    choices: [
      {
        label: "Visit Grand Pavilion (Tile 23)",
        detail: "Advance straight to Grand Pavilion — buy it if unowned!",
      },
      {
        label: "Sell Ticket at Café (+$110)",
        detail: "Stay right here and collect +$110 cash safely.",
      },
    ],
  },
  {
    id: "gz_harbor_windfall",
    deck: "gazette",
    title: "Tramway Commuter Surge",
    flavor: "Morning commuters pack both boulevard tram platforms.",
    choices: [
      {
        label: "Ride to Nearest Tram",
        detail: "Advance to the nearest Tram Station (pass Start = +$200).",
      },
      {
        label: "Collect Commuter Rebate (+$95)",
        detail: "Stay put and collect +$95 from the Bank.",
      },
    ],
  },
  {
    id: "gz_civic_goodwill",
    deck: "gazette",
    title: "Neighborhood Goodwill",
    flavor: "The Gazette highlights generous patrons supporting local cafés.",
    choices: [
      {
        label: "Gift $40 to Trailing Rival + Escape Pass",
        detail: "Pay $40 to the lowest-net-worth rival and gain 1 Escape Pass.",
      },
      {
        label: "Pay Civic Levy ($60 to Bank)",
        detail: "Pay a clean $60 to the Bank without boosting any rival.",
      },
    ],
  },
] as const;

export const TOWN_CHEST_CARDS: readonly EventCardSpec[] = [
  {
    id: "tc_bakeoff",
    deck: "chest",
    title: "Promenade Bake-Off Winner",
    flavor: "Your honey brioche wins golden ribbons at the Sunday market!",
    choices: [
      {
        label: "Collect Cash Prize (+$135)",
        detail: "Pocket +$135 straight into your treasury.",
      },
      {
        label: "Honorary Key (+$55 & Escape Pass)",
        detail: "Collect +$55 plus 1 free Jail Escape Pass.",
      },
    ],
  },
  {
    id: "tc_tea_dividend",
    deck: "chest",
    title: "Cozy Tea Cooperative",
    flavor: "Seasonal dividends roll in from Sunlit Oak Café regulars.",
    choices: [
      {
        label: "Bank Payout (+$100)",
        detail: "Collect a guaranteed +$100 from the Bank.",
      },
      {
        label: "Neighborly Toast (+$35 from each rival)",
        detail: "Collect $35 from every active rival (huge in 4–6 player games!).",
      },
    ],
  },
  {
    id: "tc_guild_rebate",
    deck: "chest",
    title: "Merchant Guild Rebate",
    flavor: "Master carpenters offer subsidized timber for thriving districts.",
    choices: [
      {
        label: "Free Shop Upgrade (or +$120)",
        detail: "Place 1 free Shop on your best eligible district, or take +$120 if none.",
      },
      {
        label: "Take Cash Rebate (+$120)",
        detail: "Always receive +$120 cash immediately.",
      },
    ],
  },
  {
    id: "tc_tax_audit",
    deck: "chest",
    title: "Streetlight Maintenance Levy",
    flavor: "Time to chip in for the warm brass lanterns lining the boulevard.",
    choices: [
      {
        label: "Pay Flat Levy ($80)",
        detail: "Standard $80 payment to the Bank.",
      },
      {
        label: "Pay 10% Cash Tithe",
        detail: "Pay 10% of your current cash (rounded to $5 — great when cash-light!).",
      },
    ],
  },
  {
    id: "tc_street_market",
    deck: "chest",
    title: "Sunlit Street Market",
    flavor: "Shoppers gather around Market Plaza's cobblestone fountain.",
    choices: [
      {
        label: "Head to Market Plaza (+$200 if passing Start)",
        detail: "Move to Market Plaza and trigger its +$100 lowest-net-worth stipend!",
      },
      {
        label: "Sell Goods Locally (+$105)",
        detail: "Stay where you are and collect +$105 cash.",
      },
    ],
  },
  {
    id: "tc_antiques",
    deck: "chest",
    title: "Attic Antiques Appraisal",
    flavor: "A velvet-lined box of vintage tram tokens turns up behind your counter.",
    choices: [
      {
        label: "Sell to Collector (+$125)",
        detail: "Receive +$125 cash right away.",
      },
      {
        label: "Donate to Museum (+$60 & Escape Pass)",
        detail: "Earn +$60 plus 1 Jail Escape Pass.",
      },
    ],
  },
  {
    id: "tc_roof_repair",
    deck: "chest",
    title: "Spring Awning Repair",
    flavor: "A brisk harbor gust rattles shutters across owned storefronts.",
    choices: [
      {
        label: "Pay $20 Per Owned Deed",
        detail: "Cheaper if you currently hold 4 or fewer deeds!",
      },
      {
        label: "Pay Flat Guild Deductible ($90)",
        detail: "Cap your repair bill at $90 flat.",
      },
    ],
  },
  {
    id: "tc_tip_jar",
    deck: "chest",
    title: "Café Regulars' Gratitude",
    flavor: "Regulars toast your hospitality with a surprise envelope.",
    choices: [
      {
        label: "Collect Cash Tip (+$95)",
        detail: "Keep your current board spot and take +$95.",
      },
      {
        label: "March to Promenade Start (+$300!)",
        detail: "Jump directly to Promenade Start and collect the +$300 landing bonus.",
      },
    ],
  },
] as const;

export const ALL_EVENT_CARDS: Record<string, EventCardSpec> = Object.fromEntries(
  [...GAZETTE_CARDS, ...TOWN_CHEST_CARDS].map((c) => [c.id, c])
);

export function getTileById(tileId: number): BoardTileSpec {
  const tile = PROMENADE_TILES[tileId];
  if (!tile) {
    throw new Error(`Invalid Grand Promenade tile id: ${tileId}`);
  }
  return tile;
}

export function isPurchasableTile(tile: BoardTileSpec): boolean {
  return tile.kind === "property" || tile.kind === "tram" || tile.kind === "exchange";
}

export function getDistrictTileIds(district: DistrictId): number[] {
  return [...DISTRICT_META[district].tileIds];
}

export function getUnmortgageCost(tile: BoardTileSpec): number {
  const mortgageVal = tile.mortgageValue ?? Math.floor((tile.price ?? 0) / 2);
  return Math.ceil((mortgageVal * 1.1) / 5) * 5;
}

export function getBuildingSellValue(tile: BoardTileSpec): number {
  return Math.floor((tile.buildCost ?? 0) / 2);
}

export function ownsCompleteDistrict(
  tiles: Record<number, TileOwnershipState>,
  userId: string,
  district: DistrictId,
  requireUnmortgaged = true
): boolean {
  const ids = DISTRICT_META[district].tileIds;
  return ids.every((id) => {
    const st = tiles[id];
    if (!st || st.ownerId !== userId) return false;
    if (requireUnmortgaged && st.mortgaged) return false;
    return true;
  });
}

export function getPlayerCompleteDistricts(
  tiles: Record<number, TileOwnershipState>,
  userId: string,
  requireUnmortgaged = false
): DistrictId[] {
  return DISTRICT_ORDER.filter((d) =>
    ownsCompleteDistrict(tiles, userId, d, requireUnmortgaged)
  );
}

export function computeTileRent(
  tileId: number,
  tiles: Record<number, TileOwnershipState>,
  diceSum: number
): number {
  const spec = getTileById(tileId);
  const st = tiles[tileId];
  if (!st || !st.ownerId || st.mortgaged) return 0;

  if (spec.kind === "property" && spec.rents && spec.district) {
    if (st.shops > 0) {
      const idx = Math.min(MAX_SHOPS_PER_TILE, st.shops);
      return spec.rents[idx]!;
    }
    const base = spec.rents[0];
    const hasMonopoly = ownsCompleteDistrict(tiles, st.ownerId, spec.district, true);
    return hasMonopoly ? base * 2 : base;
  }

  if (spec.kind === "tram") {
    const ownedTrams = TRAM_TILE_IDS.filter((id) => {
      const t = tiles[id];
      return t && t.ownerId === st.ownerId && !t.mortgaged;
    }).length;
    return ownedTrams >= 2 ? 110 : 45;
  }

  if (spec.kind === "exchange") {
    const ownsAnyTram = TRAM_TILE_IDS.some((id) => {
      const t = tiles[id];
      return t && t.ownerId === st.ownerId && !t.mortgaged;
    });
    const mult = ownsAnyTram ? 16 : 10;
    return Math.max(1, diceSum) * mult;
  }

  return 0;
}

export function computePlayerNetWorth(
  player: Pick<PromenadePlayer, "userId" | "cash" | "bankrupt">,
  tiles: Record<number, TileOwnershipState>
): number {
  if (player.bankrupt) return 0;
  let total = player.cash;
  for (const spec of PROMENADE_TILES) {
    if (!isPurchasableTile(spec)) continue;
    const st = tiles[spec.id];
    if (!st || st.ownerId !== player.userId) continue;
    if (st.mortgaged) {
      total += spec.mortgageValue ?? Math.floor((spec.price ?? 0) / 2);
    } else {
      total += spec.price ?? 0;
    }
    if (st.shops > 0 && spec.buildCost) {
      total += st.shops * spec.buildCost;
    }
  }
  return total;
}

export function computeMaxLiquidatableCash(
  player: PromenadePlayer,
  tiles: Record<number, TileOwnershipState>
): number {
  if (player.bankrupt) return 0;
  let total = player.cash;
  for (const spec of PROMENADE_TILES) {
    if (!isPurchasableTile(spec)) continue;
    const st = tiles[spec.id];
    if (!st || st.ownerId !== player.userId) continue;
    if (st.shops > 0) {
      total += st.shops * getBuildingSellValue(spec);
    }
    if (!st.mortgaged) {
      total += spec.mortgageValue ?? Math.floor((spec.price ?? 0) / 2);
    }
  }
  return total;
}

export function canBuildShopOnTile(
  state: Pick<GrandPromenadeState, "tiles">,
  player: PromenadePlayer,
  tileId: number,
  checkCash = true
): { ok: boolean; reason?: string } {
  const spec = PROMENADE_TILES[tileId];
  if (!spec || spec.kind !== "property" || !spec.district || !spec.buildCost) {
    return { ok: false, reason: "Only colored district properties can be developed." };
  }
  const st = state.tiles[tileId];
  if (!st || st.ownerId !== player.userId) {
    return { ok: false, reason: "You do not own this property." };
  }
  if (!ownsCompleteDistrict(state.tiles, player.userId, spec.district, true)) {
    return {
      ok: false,
      reason: "Own all unmortgaged deeds in this district to build Shops.",
    };
  }
  if (st.shops >= MAX_SHOPS_PER_TILE) {
    return { ok: false, reason: "Already upgraded to a Grand Hotel." };
  }
  const districtIds = DISTRICT_META[spec.district].tileIds;
  const minShops = Math.min(...districtIds.map((id) => state.tiles[id]?.shops ?? 0));
  if (st.shops > minShops) {
    return {
      ok: false,
      reason: "Build evenly across the district before adding another level here.",
    };
  }
  if (checkCash && player.cash < spec.buildCost) {
    return { ok: false, reason: `Needs $${spec.buildCost} to build.` };
  }
  return { ok: true };
}

export function canSellBuildingOnTile(
  state: Pick<GrandPromenadeState, "tiles">,
  player: PromenadePlayer,
  tileId: number
): { ok: boolean; reason?: string } {
  const spec = PROMENADE_TILES[tileId];
  if (!spec || spec.kind !== "property" || !spec.district) {
    return { ok: false, reason: "No buildings can be sold on this tile." };
  }
  const st = state.tiles[tileId];
  if (!st || st.ownerId !== player.userId || st.shops <= 0) {
    return { ok: false, reason: "No buildings to sell on this property." };
  }
  const districtIds = DISTRICT_META[spec.district].tileIds;
  const maxShops = Math.max(...districtIds.map((id) => state.tiles[id]?.shops ?? 0));
  if (st.shops < maxShops) {
    return {
      ok: false,
      reason: "Sell evenly from the most developed property in this district first.",
    };
  }
  return { ok: true };
}

export function canMortgageTile(
  state: Pick<GrandPromenadeState, "tiles">,
  player: PromenadePlayer,
  tileId: number
): { ok: boolean; reason?: string } {
  const spec = PROMENADE_TILES[tileId];
  if (!spec || !isPurchasableTile(spec)) {
    return { ok: false, reason: "This tile cannot be mortgaged." };
  }
  const st = state.tiles[tileId];
  if (!st || st.ownerId !== player.userId) {
    return { ok: false, reason: "You do not own this deed." };
  }
  if (st.mortgaged) {
    return { ok: false, reason: "Already mortgaged." };
  }
  if (spec.district) {
    const anyBuildings = DISTRICT_META[spec.district].tileIds.some(
      (id) => (state.tiles[id]?.shops ?? 0) > 0
    );
    if (anyBuildings) {
      return {
        ok: false,
        reason: "Sell all buildings in this district before mortgaging.",
      };
    }
  }
  return { ok: true };
}

export function canUnmortgageTile(
  state: Pick<GrandPromenadeState, "tiles">,
  player: PromenadePlayer,
  tileId: number
): { ok: boolean; reason?: string } {
  const spec = PROMENADE_TILES[tileId];
  if (!spec || !isPurchasableTile(spec)) {
    return { ok: false, reason: "This tile cannot be unmortgaged." };
  }
  const st = state.tiles[tileId];
  if (!st || st.ownerId !== player.userId) {
    return { ok: false, reason: "You do not own this deed." };
  }
  if (!st.mortgaged) {
    return { ok: false, reason: "Deed is not mortgaged." };
  }
  const cost = getUnmortgageCost(spec);
  if (player.cash < cost) {
    return { ok: false, reason: `Needs $${cost} to unmortgage.` };
  }
  return { ok: true };
}

export function tileHasDistrictBuildings(
  tiles: Record<number, TileOwnershipState>,
  tileId: number
): boolean {
  const spec = PROMENADE_TILES[tileId];
  if (!spec || !spec.district) return false;
  return DISTRICT_META[spec.district].tileIds.some((id) => (tiles[id]?.shops ?? 0) > 0);
}
