import { nextRandom } from "@tablefolk/game-engine";

export type DoodleTheme =
  | "cat"
  | "pizza"
  | "rocket"
  | "cafe"
  | "dragon"
  | "robot"
  | "castle"
  | "penguin"
  | "ufo"
  | "cactus"
  | "ghost"
  | "burger"
  | "whale"
  | "snowman"
  | "boat"
  | "sunflower";

export interface PromptIdea {
  text: string;
  theme: DoodleTheme;
  keywords: string[];
}

export const SKETCH_PROMPT_BANK: readonly PromptIdea[] = [
  // Cat
  { text: "A grumpy cat drinking an iced latte", theme: "cat", keywords: ["cat", "kitten", "latte", "kitty", "tabby"] },
  { text: "A ninja cat sneaking past a goldfish bowl", theme: "cat", keywords: ["cat", "ninja", "goldfish"] },
  { text: "A chubby cat wearing a tiny golden crown", theme: "cat", keywords: ["cat", "king", "crown"] },
  { text: "A cat DJ spinning vinyl records", theme: "cat", keywords: ["cat", "dj", "music"] },
  // Pizza
  { text: "A superhero pizza slice saving the city", theme: "pizza", keywords: ["pizza", "slice", "pepperoni", "cheese"] },
  { text: "A haunted pepperoni pizza floating at midnight", theme: "pizza", keywords: ["pizza", "haunted"] },
  { text: "A pizza delivery turtle on roller skates", theme: "pizza", keywords: ["pizza", "delivery"] },
  { text: "A giant pizza slice surfing an ocean wave", theme: "pizza", keywords: ["pizza", "surfing"] },
  // Rocket
  { text: "A banana rocket blasting off to the cheese moon", theme: "rocket", keywords: ["rocket", "moon", "space", "blast", "astronaut"] },
  { text: "A cozy teacup spaceship orbiting Saturn", theme: "rocket", keywords: ["rocket", "spaceship", "saturn", "orbit"] },
  { text: "A tiny hamster launching a backyard rocket", theme: "rocket", keywords: ["rocket", "launch", "space"] },
  { text: "A disco rocket leaving a rainbow trail", theme: "rocket", keywords: ["rocket", "rainbow", "stars"] },
  // Cafe
  { text: "A steaming espresso cup reading the morning news", theme: "cafe", keywords: ["coffee", "espresso", "cafe", "tea", "mug", "cup", "croissant"] },
  { text: "A cozy woodland café run by squirrels", theme: "cafe", keywords: ["cafe", "coffee", "bakery", "latte"] },
  { text: "A sleepy croissant sunbathing on a saucer", theme: "cafe", keywords: ["croissant", "saucer", "cafe", "pastry"] },
  { text: "A magical coffee pot pouring shooting stars", theme: "cafe", keywords: ["coffee", "mug", "stars"] },
  // Dragon
  { text: "A friendly dragon toasting marshmallows", theme: "dragon", keywords: ["dragon", "fire", "flame", "marshmallow", "monster"] },
  { text: "A tiny baby dragon sneezing sparkles", theme: "dragon", keywords: ["dragon", "wings", "sparkles"] },
  { text: "A sleepy library dragon guarding comic books", theme: "dragon", keywords: ["dragon", "books"] },
  { text: "A polka-dot dragon wearing oversized sunglasses", theme: "dragon", keywords: ["dragon", "sunglasses"] },
  // Robot
  { text: "A polite robot watering a potted plant", theme: "robot", keywords: ["robot", "bot", "android", "cyborg", "antenna"] },
  { text: "A toaster robot winning a dance contest", theme: "robot", keywords: ["robot", "toaster", "dance"] },
  { text: "A vintage brass robot baking pancakes", theme: "robot", keywords: ["robot", "pancakes"] },
  { text: "A shy robot holding a heart balloon", theme: "robot", keywords: ["robot", "heart", "balloon"] },
  // Castle
  { text: "A bouncy castle floating on pink clouds", theme: "castle", keywords: ["castle", "fortress", "tower", "palace", "kingdom"] },
  { text: "A sandcastle defended by tiny crabs", theme: "castle", keywords: ["castle", "sandcastle", "flag"] },
  { text: "A medieval castle built out of waffles", theme: "castle", keywords: ["castle", "waffle", "tower"] },
  { text: "A spooky hilltop castle under a huge moon", theme: "castle", keywords: ["castle", "spooky", "hill"] },
  // Penguin
  { text: "A tuxedo penguin slipping on a banana peel", theme: "penguin", keywords: ["penguin", "ice", "tuxedo", "arctic", "bird"] },
  { text: "A penguin detective holding a magnifying glass", theme: "penguin", keywords: ["penguin", "detective"] },
  { text: "A penguin waiter balancing three ice cream cones", theme: "penguin", keywords: ["penguin", "waiter", "ice cream"] },
  { text: "A cheerful penguin riding a skateboard", theme: "penguin", keywords: ["penguin", "skateboard"] },
  // UFO
  { text: "A glowing UFO abducting a plate of tacos", theme: "ufo", keywords: ["ufo", "alien", "saucer", "beam", "abduct"] },
  { text: "An alien flying saucer stuck in traffic", theme: "ufo", keywords: ["ufo", "saucer", "alien"] },
  { text: "A UFO shining a disco spotlight on a cow", theme: "ufo", keywords: ["ufo", "cow", "spotlight"] },
  { text: "A mini flying saucer stealing a rubber duck", theme: "ufo", keywords: ["ufo", "duck"] },
  // Cactus
  { text: "A singing cactus wearing a cowboy hat", theme: "cactus", keywords: ["cactus", "desert", "plant", "succulent", "cowboy"] },
  { text: "A proud cactus hugging a floating balloon", theme: "cactus", keywords: ["cactus", "balloon"] },
  { text: "A disco cactus blooming neon flowers", theme: "cactus", keywords: ["cactus", "flower"] },
  { text: "A sleepy cactus napping in a terracotta pot", theme: "cactus", keywords: ["cactus", "pot"] },
  // Ghost
  { text: "A shy ghost trying to play hide and seek", theme: "ghost", keywords: ["ghost", "spooky", "boo", "phantom", "spirit"] },
  { text: "A fancy ghost wearing a tiny bow tie", theme: "ghost", keywords: ["ghost", "bow tie", "fancy"] },
  { text: "A ghost barista serving pumpkin spice lattes", theme: "ghost", keywords: ["ghost", "barista"] },
  { text: "A giggling ghost juggling glowing lanterns", theme: "ghost", keywords: ["ghost", "lantern"] },
  // Burger
  { text: "A towering triple cheeseburger with tiny wings", theme: "burger", keywords: ["burger", "cheeseburger", "sandwich", "fries", "bun"] },
  { text: "A royal cheeseburger sitting on a throne", theme: "burger", keywords: ["burger", "throne"] },
  { text: "A mischievous burger running away from ketchup", theme: "burger", keywords: ["burger", "ketchup"] },
  { text: "A giant picnic burger under a sunny sky", theme: "burger", keywords: ["burger", "picnic"] },
  // Whale
  { text: "A flying blue whale carrying a tiny island", theme: "whale", keywords: ["whale", "ocean", "sea", "spout", "water"] },
  { text: "A musical whale blowing rainbow bubbles", theme: "whale", keywords: ["whale", "bubbles", "rainbow"] },
  { text: "A cozy whale wearing a knitted scarf", theme: "whale", keywords: ["whale", "scarf"] },
  { text: "A giant whale waving at a tiny lighthouse", theme: "whale", keywords: ["whale", "lighthouse"] },
  // Snowman
  { text: "A cheerful snowman vacationing on a sunny beach", theme: "snowman", keywords: ["snowman", "snow", "winter", "carrot", "scarf"] },
  { text: "A fancy snowman juggling snowballs", theme: "snowman", keywords: ["snowman", "snowball"] },
  { text: "A melting snowman drinking hot cocoa", theme: "snowman", keywords: ["snowman", "cocoa"] },
  // Boat
  { text: "A paper sailboat racing a giant rubber duck", theme: "boat", keywords: ["boat", "ship", "sail", "sailboat", "pirate", "yacht"] },
  { text: "A cozy pirate ship delivering birthday cake", theme: "boat", keywords: ["boat", "pirate", "ship"] },
  { text: "A tiny wooden rowboat sailing through clouds", theme: "boat", keywords: ["boat", "rowboat", "clouds"] },
  // Sunflower
  { text: "A giant smiling sunflower wearing round glasses", theme: "sunflower", keywords: ["sunflower", "flower", "daisy", "sun", "garden", "rose"] },
  { text: "A dancing sunflower jamming to a boombox", theme: "sunflower", keywords: ["sunflower", "flower", "dancing"] },
  { text: "A sunlit garden of tall golden sunflowers", theme: "sunflower", keywords: ["sunflower", "garden"] },
] as const;

export const ANIMATION_THEME_HINTS: readonly { text: string; theme: DoodleTheme }[] = [
  { text: "A rocket blasting straight into orbit", theme: "rocket" },
  { text: "A bouncy cat jumping for a golden star", theme: "cat" },
  { text: "A glowing UFO beaming up a slice of pizza", theme: "ufo" },
  { text: "A friendly ghost bobbing through the night", theme: "ghost" },
  { text: "A sailboat riding rolling ocean waves", theme: "boat" },
  { text: "A whale jumping out of the sea with a splash", theme: "whale" },
  { text: "A robot waving both arms excitedly", theme: "robot" },
  { text: "A sunflower blooming tall toward the sun", theme: "sunflower" },
] as const;

export const COMPLEMENT_STARTER_HINTS: readonly string[] = [
  "Draw 2–3 mystery curves and let your neighbor turn them into a creature!",
  "Sketch half an object — a wavy line, circle, or archway — and pass it on!",
  "Start a cheeky silhouette or pair of eyes so the next artist twists the scene!",
  "Draw an empty stage, hill, or bowl for the next player to fill!",
] as const;

export function pickRandomPrompt(
  seed: number,
  excludeTexts: ReadonlySet<string> = new Set()
): { prompt: PromptIdea; nextSeed: number } {
  const candidates = SKETCH_PROMPT_BANK.filter((p) => !excludeTexts.has(p.text));
  const pool = candidates.length > 0 ? candidates : SKETCH_PROMPT_BANK;
  const r = nextRandom(seed);
  const idx = Math.floor(r.value * pool.length);
  return {
    prompt: pool[idx] ?? SKETCH_PROMPT_BANK[0]!,
    nextSeed: r.nextSeed,
  };
}

export function matchThemeFromText(text: string, fallbackSeed: number): DoodleTheme {
  const lower = text.toLowerCase();
  const themeKeywords: Array<{ theme: DoodleTheme; words: string[] }> = [
    { theme: "cat", words: ["cat", "kitten", "kitty", "feline", "tabby", "meow"] },
    { theme: "pizza", words: ["pizza", "pepperoni", "slice", "pizzeria"] },
    { theme: "rocket", words: ["rocket", "spaceship", "astronaut", "orbit", "moon", "blast", "shuttle"] },
    { theme: "cafe", words: ["coffee", "espresso", "latte", "cafe", "café", "tea", "mug", "cup", "croissant", "cocoa", "barista"] },
    { theme: "dragon", words: ["dragon", "wyvern", "fire", "dino", "dinosaur", "monster"] },
    { theme: "robot", words: ["robot", "bot", "android", "cyborg", "toaster", "mech"] },
    { theme: "castle", words: ["castle", "fortress", "tower", "kingdom", "palace", "sandcastle"] },
    { theme: "penguin", words: ["penguin", "bird", "duck", "owl", "tuxedo", "arctic"] },
    { theme: "ufo", words: ["ufo", "alien", "saucer", "abduct", "beam"] },
    { theme: "cactus", words: ["cactus", "desert", "plant", "succulent", "pot"] },
    { theme: "ghost", words: ["ghost", "spooky", "boo", "phantom", "haunted", "spirit"] },
    { theme: "burger", words: ["burger", "cheeseburger", "sandwich", "bun", "taco", "cake"] },
    { theme: "whale", words: ["whale", "shark", "fish", "dolphin", "ocean", "sea", "octopus"] },
    { theme: "snowman", words: ["snowman", "snow", "frosty", "winter", "ice"] },
    { theme: "boat", words: ["boat", "ship", "sailboat", "pirate", "yacht", "rowboat", "surf"] },
    { theme: "sunflower", words: ["sunflower", "flower", "daisy", "rose", "garden", "bloom", "sun"] },
  ];

  for (const entry of themeKeywords) {
    for (const word of entry.words) {
      if (lower.includes(word)) {
        return entry.theme;
      }
    }
  }

  // Deterministic fallback theme derived from text hash + seed
  let hash = fallbackSeed | 0;
  for (let i = 0; i < lower.length; i++) {
    hash = ((hash << 5) - hash + lower.charCodeAt(i)) | 0;
  }
  const allThemes: DoodleTheme[] = [
    "cat",
    "pizza",
    "rocket",
    "cafe",
    "dragon",
    "robot",
    "castle",
    "penguin",
    "ufo",
    "cactus",
    "ghost",
    "burger",
    "whale",
    "snowman",
    "boat",
    "sunflower",
  ];
  return allThemes[Math.abs(hash) % allThemes.length]!;
}
