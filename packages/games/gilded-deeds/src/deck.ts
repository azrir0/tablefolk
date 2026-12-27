import { PROPERTY_COLOR_META, type GildedCard, type PropertyColor } from "./types.js";

/**
 * Builds the canonical balanced 106-card Gilded Deeds deck:
 * - 20 Cash notes ($1M–$10M)
 * - 28 Real Colored Property Deeds across 10 districts
 * - 9 Dual-Color Wilds + 2 Rainbow Wilds ($0M; require >=1 real deed for complete set)
 * - 34 Action & Building cards (Pass Go, No Deal!, Debt Collector, Gala Birthday,
 *   Sly Deal, Forced Deal, Deal Breaker, Boutique, Grand Villa, Double The Rent)
 * - 13 Rent cards (10 Dual-Color Rent + 3 Wild Rent)
 */
export function buildGildedDeck(): GildedCard[] {
  const cards: GildedCard[] = [];
  let seq = 1;

  const push = (spec: Omit<GildedCard, "id">) => {
    const id = `gd_c${String(seq++).padStart(3, "0")}`;
    cards.push({ id, ...spec });
  };

  // 1. Cash Notes (20 cards)
  const cashSpecs: Array<{ count: number; value: number; name: string }> = [
    { count: 6, value: 1, name: "$1M Mint Note" },
    { count: 5, value: 2, name: "$2M Silver Bond" },
    { count: 3, value: 3, name: "$3M Amber Bill" },
    { count: 3, value: 4, name: "$4M Gilded Draft" },
    { count: 2, value: 5, name: "$5M Royal Note" },
    { count: 1, value: 10, name: "$10M Sovereign Vault" },
  ];
  for (const spec of cashSpecs) {
    for (let i = 0; i < spec.count; i++) {
      push({
        kind: "CASH",
        name: spec.name,
        value: spec.value,
        description: `Bank for $${spec.value}M to pay rent & action charges.`,
      });
    }
  }

  // 2. Real Colored Property Deeds (28 cards across 10 sets)
  const propertyDeeds: Array<{ color: PropertyColor; value: number; names: string[] }> = [
    { color: "brown", value: 1, names: ["Cobble Lane", "Baker's Row"] },
    {
      color: "light_blue",
      value: 1,
      names: ["Sunlit Terrace", "Meadow Walk", "Clocktower Square"],
    },
    {
      color: "pink",
      value: 2,
      names: ["Rose Conservatory", "Velvet Arcade", "Opera Court"],
    },
    {
      color: "orange",
      value: 2,
      names: ["Saffron Market", "Lantern Plaza", "Amber Promenade"],
    },
    {
      color: "red",
      value: 3,
      names: ["Crimson Gardens", "Ruby Pavilion", "Belltower Commons"],
    },
    {
      color: "yellow",
      value: 3,
      names: ["Marigold Wharf", "Sunbeam Quay", "Golden Terrace"],
    },
    {
      color: "green",
      value: 4,
      names: ["Emerald Cloister", "Cypress Avenue", "Botanical Hall"],
    },
    {
      color: "dark_blue",
      value: 4,
      names: ["Sapphire Heights", "Grand Observatory"],
    },
    {
      color: "railroad",
      value: 2,
      names: [
        "Northgate Depot",
        "Harborline Station",
        "Brass Rail Terminal",
        "Starlight Express",
      ],
    },
    { color: "utility", value: 2, names: ["Windmill Works", "Tidewater Foundry"] },
  ];

  for (const group of propertyDeeds) {
    const meta = PROPERTY_COLOR_META[group.color];
    for (const name of group.names) {
      push({
        kind: "PROPERTY",
        name,
        color: group.color,
        value: group.value,
        description: `${meta.label} deed (${meta.setSize} for full set · Rent $${meta.rentLadder.join("/")}M).`,
      });
    }
  }

  // 3. Dual-Color Wilds (9 cards)
  const dualWildSpecs: Array<{
    count: number;
    colors: [PropertyColor, PropertyColor];
    value: number;
  }> = [
    { count: 1, colors: ["brown", "light_blue"], value: 1 },
    { count: 2, colors: ["pink", "orange"], value: 2 },
    { count: 2, colors: ["red", "yellow"], value: 3 },
    { count: 1, colors: ["dark_blue", "green"], value: 4 },
    { count: 1, colors: ["green", "railroad"], value: 4 },
    { count: 1, colors: ["light_blue", "railroad"], value: 4 },
    { count: 1, colors: ["utility", "railroad"], value: 2 },
  ];

  for (const spec of dualWildSpecs) {
    const c0 = PROPERTY_COLOR_META[spec.colors[0]].shortLabel;
    const c1 = PROPERTY_COLOR_META[spec.colors[1]].shortLabel;
    for (let i = 0; i < spec.count; i++) {
      push({
        kind: "WILD_DUAL",
        name: `${c0} / ${c1} Wild`,
        colors: [spec.colors[0], spec.colors[1]],
        value: spec.value,
        description: `Place as ${c0} or ${c1}. Flip freely on your turn!`,
      });
    }
  }

  // 4. Rainbow Wilds (2 cards)
  for (let i = 0; i < 2; i++) {
    push({
      kind: "WILD_RAINBOW",
      name: "Gilded Rainbow Wild",
      value: 0,
      description:
        "Counts as ANY color (rearrange freely on your turn). Needs ≥1 real colored deed to complete a set. $0 value.",
    });
  }

  // 5. Action Cards (34 cards)
  for (let i = 0; i < 10; i++) {
    push({
      kind: "PASS_GO",
      name: "Pass Go",
      value: 1,
      description: "Immediately draw 2 extra cards from the deck!",
    });
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "NO_DEAL",
      name: "No Deal!",
      value: 4,
      description:
        "Cancel any targeted action against you — or counter a rival's No Deal! Can also be banked for $4M.",
    });
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "DEBT_COLLECTOR",
      name: "Debt Collector",
      value: 3,
      description: "Force 1 chosen rival to pay you $5M!",
    });
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "BIRTHDAY",
      name: "Gala Birthday",
      value: 2,
      description: "Every other player owes you $2M!",
    });
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "SLY_DEAL",
      name: "Sly Deal",
      value: 3,
      description: "Steal 1 property deed from any rival's incomplete set.",
    });
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "FORCED_DEAL",
      name: "Forced Deal",
      value: 3,
      description: "Swap 1 of your properties with a rival's incomplete-set property.",
    });
  }

  for (let i = 0; i < 2; i++) {
    push({
      kind: "DEAL_BREAKER",
      name: "Deal Breaker",
      value: 5,
      description:
        "Steal an entire COMPLETE property set (with buildings!) from 1 rival. Locked on Round 1.",
    });
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "BOUTIQUE",
      name: "Boutique",
      value: 3,
      description: "Place on any of your complete property sets for +$3M rent!",
    });
  }

  for (let i = 0; i < 2; i++) {
    push({
      kind: "GRAND_VILLA",
      name: "Grand Villa",
      value: 4,
      description: "Upgrade a Boutique set for an extra +$4M rent (+$7M total)!",
    });
  }

  for (let i = 0; i < 2; i++) {
    push({
      kind: "DOUBLE_RENT",
      name: "Double The Rent",
      value: 1,
      description: "Play alongside any Rent card to 2× the rent charged (uses 1 extra play).",
    });
  }

  // 6. Rent Cards (13 cards: 10 Dual-Color + 3 Wild Rent)
  const dualRentPairs: Array<[PropertyColor, PropertyColor]> = [
    ["brown", "light_blue"],
    ["pink", "orange"],
    ["red", "yellow"],
    ["dark_blue", "green"],
    ["railroad", "utility"],
  ];

  for (const pair of dualRentPairs) {
    const c0 = PROPERTY_COLOR_META[pair[0]].shortLabel;
    const c1 = PROPERTY_COLOR_META[pair[1]].shortLabel;
    for (let i = 0; i < 2; i++) {
      push({
        kind: "RENT_DUAL",
        name: `${c0} / ${c1} Rent`,
        colors: [pair[0], pair[1]],
        value: 1,
        description: `Charge ALL rivals rent for your ${c0} or ${c1} properties!`,
      });
    }
  }

  for (let i = 0; i < 3; i++) {
    push({
      kind: "RENT_WILD",
      name: "Wild Rent",
      value: 3,
      description: "Charge 1 chosen rival rent for ANY property color you own!",
    });
  }

  return cards;
}
