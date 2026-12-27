import type {
  CookwareKind,
  CuisinePackId,
  KitchenArchetype,
  KitchenTwistId,
  PlatedIngredient,
  SkilletIngredientId,
} from "./types.js";

export interface SkilletIngredientMeta {
  id: SkilletIngredientId;
  name: string;
  shortName: string;
  emoji: string;
  color: string;
  needsChop: boolean;
  cookTool: CookwareKind | "oven_plate" | null;
  cookVerb: string;
}

export const SKILLET_INGREDIENTS: Record<SkilletIngredientId, SkilletIngredientMeta> = {
  bun: {
    id: "bun",
    name: "Brioche Bun",
    shortName: "Bun",
    emoji: "🍞",
    color: "#E8B973",
    needsChop: false,
    cookTool: null,
    cookVerb: "Plate",
  },
  patty: {
    id: "patty",
    name: "Burger Patty",
    shortName: "Patty",
    emoji: "🥩",
    color: "#B44B3E",
    needsChop: true,
    cookTool: "pan",
    cookVerb: "Sear",
  },
  lettuce: {
    id: "lettuce",
    name: "Crisp Lettuce",
    shortName: "Lettuce",
    emoji: "🥬",
    color: "#5FA958",
    needsChop: true,
    cookTool: null,
    cookVerb: "Chop",
  },
  tomato: {
    id: "tomato",
    name: "Vine Tomato",
    shortName: "Tomato",
    emoji: "🍅",
    color: "#D94A38",
    needsChop: true,
    cookTool: "pot",
    cookVerb: "Simmer",
  },
  cheese: {
    id: "cheese",
    name: "Cheddar",
    shortName: "Cheese",
    emoji: "🧀",
    color: "#F2C14E",
    needsChop: true,
    cookTool: null,
    cookVerb: "Slice",
  },
  mushroom: {
    id: "mushroom",
    name: "Wild Mushroom",
    shortName: "Shroom",
    emoji: "🍄",
    color: "#A57C5B",
    needsChop: true,
    cookTool: "pot",
    cookVerb: "Simmer",
  },
  onion: {
    id: "onion",
    name: "Sweet Onion",
    shortName: "Onion",
    emoji: "🧅",
    color: "#D5A26B",
    needsChop: true,
    cookTool: "pot",
    cookVerb: "Simmer",
  },
  rice: {
    id: "rice",
    name: "Sushi Rice",
    shortName: "Rice",
    emoji: "🍚",
    color: "#F7F3E8",
    needsChop: false,
    cookTool: "pot",
    cookVerb: "Boil",
  },
  nori: {
    id: "nori",
    name: "Nori Sheet",
    shortName: "Nori",
    emoji: "🟩",
    color: "#2E5A44",
    needsChop: false,
    cookTool: null,
    cookVerb: "Wrap",
  },
  fish: {
    id: "fish",
    name: "Fresh Salmon",
    shortName: "Salmon",
    emoji: "🐟",
    color: "#EC8268",
    needsChop: true,
    cookTool: null,
    cookVerb: "Slice",
  },
  cucumber: {
    id: "cucumber",
    name: "Cucumber",
    shortName: "Cuke",
    emoji: "🥒",
    color: "#69AE66",
    needsChop: true,
    cookTool: null,
    cookVerb: "Slice",
  },
  pasta: {
    id: "pasta",
    name: "Artisan Pasta",
    shortName: "Pasta",
    emoji: "🍝",
    color: "#E9C46A",
    needsChop: false,
    cookTool: "pot",
    cookVerb: "Boil",
  },
  dough: {
    id: "dough",
    name: "Pizza Dough",
    shortName: "Dough",
    emoji: "🫓",
    color: "#EED5B0",
    needsChop: false,
    cookTool: "oven_plate",
    cookVerb: "Bake",
  },
};

export interface SkilletRecipeDef {
  id: string;
  cuisine: CuisinePackId;
  name: string;
  emoji: string;
  requiredIngredients: readonly PlatedIngredient[];
  requiresBake?: boolean;
  baseTips: number;
  baseTimerMs: number;
}

export interface CuisinePackDef {
  id: CuisinePackId;
  label: string;
  emoji: string;
  tagline: string;
  crates: readonly SkilletIngredientId[];
  cookwareTools: readonly CookwareKind[];
  hasOven: boolean;
  recipes: readonly SkilletRecipeDef[];
}

export const CUISINE_PACKS: Record<CuisinePackId, CuisinePackDef> = {
  burgers: {
    id: "burgers",
    label: "Café Burgers",
    emoji: "🍔",
    tagline: "Chop & sear patties in skillets, stack fresh toppings on brioche buns!",
    crates: ["bun", "patty", "lettuce", "tomato", "cheese"],
    cookwareTools: ["pan", "pan"],
    hasOven: false,
    recipes: [
      {
        id: "classic_burger",
        cuisine: "burgers",
        name: "Classic Burger",
        emoji: "🍔",
        requiredIngredients: [
          { ingredientId: "bun", state: "raw" },
          { ingredientId: "patty", state: "cooked" },
        ],
        baseTips: 60,
        baseTimerMs: 62000,
      },
      {
        id: "cheeseburger",
        cuisine: "burgers",
        name: "Cheeseburger",
        emoji: "🧀",
        requiredIngredients: [
          { ingredientId: "bun", state: "raw" },
          { ingredientId: "patty", state: "cooked" },
          { ingredientId: "cheese", state: "chopped" },
        ],
        baseTips: 80,
        baseTimerMs: 70000,
      },
      {
        id: "deluxe_burger",
        cuisine: "burgers",
        name: "Deluxe Burger",
        emoji: "🍔",
        requiredIngredients: [
          { ingredientId: "bun", state: "raw" },
          { ingredientId: "patty", state: "cooked" },
          { ingredientId: "lettuce", state: "chopped" },
          { ingredientId: "tomato", state: "chopped" },
        ],
        baseTips: 105,
        baseTimerMs: 80000,
      },
      {
        id: "garden_melt",
        cuisine: "burgers",
        name: "Garden Melt",
        emoji: "🥪",
        requiredIngredients: [
          { ingredientId: "bun", state: "raw" },
          { ingredientId: "lettuce", state: "chopped" },
          { ingredientId: "tomato", state: "chopped" },
          { ingredientId: "cheese", state: "chopped" },
        ],
        baseTips: 85,
        baseTimerMs: 72000,
      },
    ],
  },

  soups: {
    id: "soups",
    label: "Hearth Soups",
    emoji: "🍲",
    tagline: "Chop fresh garden produce and simmer rich broths in steaming pots!",
    crates: ["tomato", "mushroom", "onion"],
    cookwareTools: ["pot", "pot", "pot"],
    hasOven: false,
    recipes: [
      {
        id: "tomato_soup",
        cuisine: "soups",
        name: "Tomato Soup",
        emoji: "🍅",
        requiredIngredients: [
          { ingredientId: "tomato", state: "cooked" },
          { ingredientId: "tomato", state: "cooked" },
        ],
        baseTips: 70,
        baseTimerMs: 68000,
      },
      {
        id: "mushroom_bisque",
        cuisine: "soups",
        name: "Mushroom Bisque",
        emoji: "🍄",
        requiredIngredients: [
          { ingredientId: "mushroom", state: "cooked" },
          { ingredientId: "mushroom", state: "cooked" },
        ],
        baseTips: 70,
        baseTimerMs: 68000,
      },
      {
        id: "onion_broth",
        cuisine: "soups",
        name: "French Onion",
        emoji: "🧅",
        requiredIngredients: [
          { ingredientId: "onion", state: "cooked" },
          { ingredientId: "onion", state: "cooked" },
        ],
        baseTips: 70,
        baseTimerMs: 68000,
      },
      {
        id: "harvest_stew",
        cuisine: "soups",
        name: "Harvest Stew",
        emoji: "🍲",
        requiredIngredients: [
          { ingredientId: "tomato", state: "cooked" },
          { ingredientId: "mushroom", state: "cooked" },
          { ingredientId: "onion", state: "cooked" },
        ],
        baseTips: 105,
        baseTimerMs: 82000,
      },
    ],
  },

  sushi: {
    id: "sushi",
    label: "Sushi Bar",
    emoji: "🍣",
    tagline: "Boil fluffy rice, slice salmon & cucumber, and wrap crisp nori rolls!",
    crates: ["rice", "nori", "fish", "cucumber"],
    cookwareTools: ["pot", "pot"],
    hasOven: false,
    recipes: [
      {
        id: "nigiri_duo",
        cuisine: "sushi",
        name: "Salmon Nigiri",
        emoji: "🍣",
        requiredIngredients: [
          { ingredientId: "rice", state: "cooked" },
          { ingredientId: "fish", state: "chopped" },
        ],
        baseTips: 65,
        baseTimerMs: 64000,
      },
      {
        id: "cucumber_maki",
        cuisine: "sushi",
        name: "Cucumber Maki",
        emoji: "🥒",
        requiredIngredients: [
          { ingredientId: "nori", state: "raw" },
          { ingredientId: "rice", state: "cooked" },
          { ingredientId: "cucumber", state: "chopped" },
        ],
        baseTips: 80,
        baseTimerMs: 70000,
      },
      {
        id: "salmon_roll",
        cuisine: "sushi",
        name: "Salmon Roll",
        emoji: "🍙",
        requiredIngredients: [
          { ingredientId: "nori", state: "raw" },
          { ingredientId: "rice", state: "cooked" },
          { ingredientId: "fish", state: "chopped" },
        ],
        baseTips: 85,
        baseTimerMs: 72000,
      },
      {
        id: "deluxe_maki",
        cuisine: "sushi",
        name: "Chef's Roll",
        emoji: "🍱",
        requiredIngredients: [
          { ingredientId: "nori", state: "raw" },
          { ingredientId: "rice", state: "cooked" },
          { ingredientId: "fish", state: "chopped" },
          { ingredientId: "cucumber", state: "chopped" },
        ],
        baseTips: 110,
        baseTimerMs: 82000,
      },
    ],
  },

  pasta_pizza: {
    id: "pasta_pizza",
    label: "Bistro Pasta & Pizza",
    emoji: "🍕",
    tagline: "Boil pasta on the range and bake topped flatbreads in the brick oven!",
    crates: ["pasta", "dough", "tomato", "cheese", "mushroom"],
    cookwareTools: ["pot", "pot"],
    hasOven: true,
    recipes: [
      {
        id: "marinara_pasta",
        cuisine: "pasta_pizza",
        name: "Marinara Pasta",
        emoji: "🍝",
        requiredIngredients: [
          { ingredientId: "pasta", state: "cooked" },
          { ingredientId: "tomato", state: "chopped" },
        ],
        baseTips: 65,
        baseTimerMs: 64000,
      },
      {
        id: "truffle_pasta",
        cuisine: "pasta_pizza",
        name: "Creamy Pasta",
        emoji: "🍝",
        requiredIngredients: [
          { ingredientId: "pasta", state: "cooked" },
          { ingredientId: "mushroom", state: "chopped" },
          { ingredientId: "cheese", state: "chopped" },
        ],
        baseTips: 85,
        baseTimerMs: 72000,
      },
      {
        id: "margherita_pizza",
        cuisine: "pasta_pizza",
        name: "Margherita",
        emoji: "🍕",
        requiredIngredients: [
          { ingredientId: "dough", state: "raw" },
          { ingredientId: "tomato", state: "chopped" },
          { ingredientId: "cheese", state: "chopped" },
        ],
        requiresBake: true,
        baseTips: 95,
        baseTimerMs: 78000,
      },
      {
        id: "woodland_pizza",
        cuisine: "pasta_pizza",
        name: "Woodland Pizza",
        emoji: "🍕",
        requiredIngredients: [
          { ingredientId: "dough", state: "raw" },
          { ingredientId: "tomato", state: "chopped" },
          { ingredientId: "cheese", state: "chopped" },
          { ingredientId: "mushroom", state: "chopped" },
        ],
        requiresBake: true,
        baseTips: 115,
        baseTimerMs: 86000,
      },
    ],
  },
};

export const ARCHETYPE_META: Record<
  KitchenArchetype,
  { label: string; tagline: string }
> = {
  central_island: {
    label: "Central Island",
    tagline: "Wrap-around prep island with wide 2-tile flow aisles.",
  },
  pass_through: {
    label: "Pass-Through Window",
    tagline: "Divided prep & cook bays connected by a shared handoff counter.",
  },
  twin_wings: {
    label: "Twin Wings",
    tagline: "Dual prep alcoves feeding a central cooking line.",
  },
  conveyor_hall: {
    label: "Conveyor Hall",
    tagline: "Moving counter belts shuttle plates and prep across the kitchen.",
  },
  split_counter: {
    label: "Split Counter",
    tagline: "Two U-shaped work zones ideal for tossing raw ingredients across!",
  },
  corner_flow: {
    label: "Corner Flow",
    tagline: "L-shaped assembly loop from pantry to boards, stoves, and serving.",
  },
};

export const TWIST_META: Record<
  KitchenTwistId,
  { label: string; description: string }
> = {
  conveyor_reverse: {
    label: "Belt Flip!",
    description: "Conveyors reverse direction & express pass counters speed up!",
  },
  dinner_rush: {
    label: "Dinner Rush!",
    description: "Tickets roll in faster — every served dish earns +50% bonus tips!",
  },
  vip_double_tip: {
    label: "VIP Tasting!",
    description: "All new orders arrive as Golden VIP Tickets worth 2× tips!",
  },
  sliding_pass: {
    label: "Sliding Pass!",
    description: "The central pass counter slides open & shut every 16 seconds!",
  },
};

export function canAcceptInCookware(
  tool: CookwareKind,
  cuisine: CuisinePackId,
  ingredientId: SkilletIngredientId,
  prepState: "raw" | "chopped" | "cooked" | "burned",
  currentContents: readonly PlatedIngredient[]
): boolean {
  if (prepState === "cooked" || prepState === "burned") return false;
  if (tool === "pan") {
    // Pan sears 1 chopped burger patty at a time
    return ingredientId === "patty" && prepState === "chopped" && currentContents.length === 0;
  }
  // Pot rules by cuisine
  if (cuisine === "soups") {
    const soupVeg =
      ingredientId === "tomato" ||
      ingredientId === "mushroom" ||
      ingredientId === "onion";
    return soupVeg && prepState === "chopped" && currentContents.length < 3;
  }
  if (cuisine === "sushi") {
    return ingredientId === "rice" && prepState === "raw" && currentContents.length === 0;
  }
  if (cuisine === "pasta_pizza") {
    return ingredientId === "pasta" && prepState === "raw" && currentContents.length === 0;
  }
  return false;
}

export function canBakePlateInOven(
  cuisine: CuisinePackId,
  ingredients: readonly PlatedIngredient[],
  alreadyBaked?: boolean,
  burned?: boolean
): boolean {
  if (cuisine !== "pasta_pizza" || alreadyBaked || burned) return false;
  return ingredients.some((i) => i.ingredientId === "dough") && ingredients.length >= 2;
}

export function canonicalSignature(
  ingredients: readonly PlatedIngredient[],
  baked?: boolean
): string {
  const sorted = [...ingredients]
    .map((i) => `${i.ingredientId}:${i.state}`)
    .sort()
    .join("|");
  return `${sorted}#${baked ? "baked" : "plain"}`;
}

export function matchesRecipe(
  ingredients: readonly PlatedIngredient[],
  baked: boolean | undefined,
  recipe: SkilletRecipeDef
): boolean {
  return (
    canonicalSignature(ingredients, Boolean(baked)) ===
    canonicalSignature(recipe.requiredIngredients, Boolean(recipe.requiresBake))
  );
}

export function canAddIngredientToPlate(
  plateIngredients: readonly PlatedIngredient[],
  incoming: PlatedIngredient,
  cuisine: CuisinePackId
): boolean {
  if (incoming.state === "burned") return false;
  if (plateIngredients.length >= 4) return false;
  const pack = CUISINE_PACKS[cuisine];
  // Allow adding if the resulting multiset is a subset of at least one recipe in this pack
  const next = [...plateIngredients, incoming];
  return pack.recipes.some((rec) => {
    const pool = [...rec.requiredIngredients];
    for (const item of next) {
      const idx = pool.findIndex(
        (r) => r.ingredientId === item.ingredientId && r.state === item.state
      );
      if (idx === -1) return false;
      pool.splice(idx, 1);
    }
    return true;
  });
}

export function findRecipeById(recipeId: string): SkilletRecipeDef | null {
  for (const pack of Object.values(CUISINE_PACKS)) {
    const found = pack.recipes.find((r) => r.id === recipeId);
    if (found) return found;
  }
  return null;
}
