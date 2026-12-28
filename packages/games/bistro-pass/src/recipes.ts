import type {
  IngredientId,
  IngredientMeta,
  RecipeDefinition,
  WaveNumber,
} from "./types.js";

export const WAVE_NAMES: Record<WaveNumber, string> = {
  1: "Wave 1 · Appetizers",
  2: "Wave 2 · Main Courses",
  3: "Wave 3 · Grand Dessert Rush",
};

export const WAVE_SHORT_NAMES: Record<WaveNumber, string> = {
  1: "Appetizers",
  2: "Main Courses",
  3: "Dessert Rush",
};

export const INGREDIENT_CATALOG: Record<IngredientId, IngredientMeta> = {
  tomato: {
    id: "tomato",
    name: "Tomato",
    emoji: "🍅",
    prepVerb: "Dice",
    preppedLabel: "Diced",
    tone: "tomato",
    waveMin: 1,
  },
  basil: {
    id: "basil",
    name: "Basil",
    emoji: "🌿",
    prepVerb: "Chop",
    preppedLabel: "Chopped",
    tone: "herb",
    waveMin: 1,
  },
  cheese: {
    id: "cheese",
    name: "Brie",
    emoji: "🧀",
    prepVerb: "Slice",
    preppedLabel: "Sliced",
    tone: "gold",
    waveMin: 1,
  },
  bread: {
    id: "bread",
    name: "Baguette",
    emoji: "🥖",
    prepVerb: "Toast",
    preppedLabel: "Toasted",
    tone: "amber",
    waveMin: 1,
  },
  mushroom: {
    id: "mushroom",
    name: "Mushroom",
    emoji: "🍄",
    prepVerb: "Sauté",
    preppedLabel: "Sautéed",
    tone: "earth",
    waveMin: 1,
  },
  egg: {
    id: "egg",
    name: "Farm Egg",
    emoji: "🥚",
    prepVerb: "Whisk",
    preppedLabel: "Whisked",
    tone: "cream",
    waveMin: 1,
  },
  garlic: {
    id: "garlic",
    name: "Garlic",
    emoji: "🧄",
    prepVerb: "Mince",
    preppedLabel: "Minced",
    tone: "cream",
    waveMin: 2,
  },
  pasta: {
    id: "pasta",
    name: "Pasta",
    emoji: "🍝",
    prepVerb: "Boil",
    preppedLabel: "Al Dente",
    tone: "gold",
    waveMin: 2,
  },
  salmon: {
    id: "salmon",
    name: "Salmon",
    emoji: "🐟",
    prepVerb: "Sear",
    preppedLabel: "Seared",
    tone: "salmon",
    waveMin: 2,
  },
  berry: {
    id: "berry",
    name: "Berry",
    emoji: "🍓",
    prepVerb: "Glaze",
    preppedLabel: "Glazed",
    tone: "berry",
    waveMin: 3,
  },
  cream: {
    id: "cream",
    name: "Cream",
    emoji: "🥛",
    prepVerb: "Whip",
    preppedLabel: "Whipped",
    tone: "cream",
    waveMin: 3,
  },
  cocoa: {
    id: "cocoa",
    name: "Cocoa",
    emoji: "🍫",
    prepVerb: "Melt",
    preppedLabel: "Melted",
    tone: "cocoa",
    waveMin: 3,
  },
};

export const RECIPE_CATALOG: readonly RecipeDefinition[] = [
  // ================= WAVE 1: APPETIZERS (2 ingredients, relaxed timers) =================
  {
    id: "sunlit_bruschetta",
    name: "Sunlit Bruschetta",
    emoji: "🥖",
    wave: 1,
    baseTimerMs: 46_000,
    ingredients: [
      { ingredientId: "bread", requiresPrep: false },
      { ingredientId: "tomato", requiresPrep: false },
    ],
  },
  {
    id: "caprese_tartine",
    name: "Caprese Tartine",
    emoji: "🍅",
    wave: 1,
    baseTimerMs: 46_000,
    ingredients: [
      { ingredientId: "tomato", requiresPrep: false },
      { ingredientId: "basil", requiresPrep: false },
    ],
  },
  {
    id: "mushroom_crostini",
    name: "Mushroom Crostini",
    emoji: "🍄",
    wave: 1,
    baseTimerMs: 46_000,
    ingredients: [
      { ingredientId: "mushroom", requiresPrep: false },
      { ingredientId: "cheese", requiresPrep: false },
    ],
  },
  {
    id: "herb_omelet",
    name: "Herb Bistro Omelet",
    emoji: "🍳",
    wave: 1,
    baseTimerMs: 46_000,
    ingredients: [
      { ingredientId: "egg", requiresPrep: false },
      { ingredientId: "basil", requiresPrep: false },
    ],
  },
  {
    id: "warm_brie_loaf",
    name: "Warm Brie & Loaf",
    emoji: "🧀",
    wave: 1,
    baseTimerMs: 46_000,
    ingredients: [
      { ingredientId: "cheese", requiresPrep: false },
      { ingredientId: "bread", requiresPrep: false },
    ],
  },
  {
    id: "garden_frittata",
    name: "Garden Frittata",
    emoji: "🥧",
    wave: 1,
    baseTimerMs: 46_000,
    ingredients: [
      { ingredientId: "egg", requiresPrep: false },
      { ingredientId: "mushroom", requiresPrep: false },
    ],
  },

  // ================= WAVE 2: MAIN COURSES (3 ingredients + tactile Prep!) =================
  {
    id: "pesto_pasta",
    name: "Basil Pesto Pasta",
    emoji: "🍝",
    wave: 2,
    baseTimerMs: 54_000,
    ingredients: [
      { ingredientId: "pasta", requiresPrep: true },
      { ingredientId: "basil", requiresPrep: false },
      { ingredientId: "garlic", requiresPrep: false },
    ],
  },
  {
    id: "seared_salmon",
    name: "Pan-Seared Salmon",
    emoji: "🐟",
    wave: 2,
    baseTimerMs: 54_000,
    ingredients: [
      { ingredientId: "salmon", requiresPrep: true },
      { ingredientId: "garlic", requiresPrep: false },
      { ingredientId: "basil", requiresPrep: false },
    ],
  },
  {
    id: "bistro_pomodoro",
    name: "Bistro Pomodoro",
    emoji: "🍲",
    wave: 2,
    baseTimerMs: 54_000,
    ingredients: [
      { ingredientId: "pasta", requiresPrep: false },
      { ingredientId: "tomato", requiresPrep: true },
      { ingredientId: "cheese", requiresPrep: false },
    ],
  },
  {
    id: "forest_bake",
    name: "Wild Mushroom Bake",
    emoji: "🥘",
    wave: 2,
    baseTimerMs: 54_000,
    ingredients: [
      { ingredientId: "mushroom", requiresPrep: true },
      { ingredientId: "garlic", requiresPrep: false },
      { ingredientId: "cheese", requiresPrep: false },
    ],
  },
  {
    id: "cafe_carbonara",
    name: "Café Carbonara",
    emoji: "🍜",
    wave: 2,
    baseTimerMs: 54_000,
    ingredients: [
      { ingredientId: "pasta", requiresPrep: false },
      { ingredientId: "egg", requiresPrep: true },
      { ingredientId: "cheese", requiresPrep: false },
    ],
  },
  {
    id: "salmon_tartine",
    name: "Herb Salmon Tartine",
    emoji: "🥪",
    wave: 2,
    baseTimerMs: 54_000,
    ingredients: [
      { ingredientId: "salmon", requiresPrep: true },
      { ingredientId: "bread", requiresPrep: false },
      { ingredientId: "tomato", requiresPrep: false },
    ],
  },

  // ================= WAVE 3: GRAND DESSERT RUSH (3–4 ingredients, brisk!) =================
  {
    id: "berry_parfait",
    name: "Sunlit Berry Parfait",
    emoji: "🍨",
    wave: 3,
    baseTimerMs: 52_000,
    ingredients: [
      { ingredientId: "berry", requiresPrep: false },
      { ingredientId: "cream", requiresPrep: true },
      { ingredientId: "bread", requiresPrep: false },
    ],
  },
  {
    id: "velvet_mousse",
    name: "Velvet Cocoa Mousse",
    emoji: "🍮",
    wave: 3,
    baseTimerMs: 55_000,
    ingredients: [
      { ingredientId: "cocoa", requiresPrep: true },
      { ingredientId: "cream", requiresPrep: true },
      { ingredientId: "egg", requiresPrep: false },
    ],
  },
  {
    id: "warm_berry_galette",
    name: "Warm Berry Galette",
    emoji: "🥧",
    wave: 3,
    baseTimerMs: 58_000,
    ingredients: [
      { ingredientId: "berry", requiresPrep: true },
      { ingredientId: "bread", requiresPrep: false },
      { ingredientId: "egg", requiresPrep: false },
      { ingredientId: "cheese", requiresPrep: false },
    ],
  },
  {
    id: "espresso_torte",
    name: "Espresso Cocoa Torte",
    emoji: "🍰",
    wave: 3,
    baseTimerMs: 58_000,
    ingredients: [
      { ingredientId: "cocoa", requiresPrep: true },
      { ingredientId: "egg", requiresPrep: false },
      { ingredientId: "cream", requiresPrep: false },
      { ingredientId: "berry", requiresPrep: false },
    ],
  },
  {
    id: "creme_brulee",
    name: "Café Crème Brûlée",
    emoji: "🧁",
    wave: 3,
    baseTimerMs: 55_000,
    ingredients: [
      { ingredientId: "egg", requiresPrep: true },
      { ingredientId: "cream", requiresPrep: true },
      { ingredientId: "berry", requiresPrep: false },
    ],
  },
  {
    id: "sweet_brie_tart",
    name: "Sweet Brie & Berry Tart",
    emoji: "🧇",
    wave: 3,
    baseTimerMs: 58_000,
    ingredients: [
      { ingredientId: "cheese", requiresPrep: false },
      { ingredientId: "berry", requiresPrep: false },
      { ingredientId: "bread", requiresPrep: true },
      { ingredientId: "cocoa", requiresPrep: false },
    ],
  },
];

export function getRecipesForWave(wave: WaveNumber): RecipeDefinition[] {
  return RECIPE_CATALOG.filter((r) => r.wave === wave);
}

export function getWaveIngredientPool(wave: WaveNumber): IngredientId[] {
  const set = new Set<IngredientId>();
  for (const r of getRecipesForWave(wave)) {
    for (const ing of r.ingredients) {
      set.add(ing.ingredientId);
    }
  }
  return Array.from(set);
}

export function getDefaultWaveTargets(playerCount: number): [number, number, number] {
  const n = Math.max(2, Math.min(8, playerCount));
  return [
    Math.max(4, Math.min(10, n + 2)), // 2p: 4, 4p: 6, 8p: 10
    Math.max(6, Math.min(12, n + 4)), // 2p: 6, 4p: 8, 8p: 12
    Math.max(8, Math.min(14, n + 6)), // 2p: 8, 4p: 10, 8p: 14
  ];
}
