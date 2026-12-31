/**
 * Canonical user-facing display names for all TableFolk games.
 * Internal slugs, room names, file paths, and BGM filenames remain unchanged.
 */
export const GAME_DISPLAY_NAMES: Record<string, string> = {
  "treasure-trails": "Gold Mole",
  hearthvale: "Tile Town",
  "velvet-masque": "Mask Swap",
  "sunstone-guild": "Gem Craft",
  harborreach: "Hex Island",
  dawnspire: "Wonder Draft",
  "lantern-watch": "Spy Vote",
  "grand-promenade": "Rent King",
  "gilded-deeds": "Deal Steal",
  "chroma-flip": "One Card",
  "sketch-relay": "Draw Chain",
  "bistro-pass": "Chef Pass",
  "skillet-rush": "Cook Rush",
  "crowd-hunt": "Crowd Hunt",
  "night-trial": "Night Trial",
  "matcha-dominoes": "Tea Tiles",
  "lantern-duel": "Bluff Duel",
};

/**
 * Resolves the canonical display name for a game slug.
 * Falls back to `fallback` (if non-empty) or the raw `slug`.
 */
export function getGameDisplayName(slug: string, fallback?: string): string {
  const mapped = GAME_DISPLAY_NAMES[slug];
  if (mapped) return mapped;
  if (fallback && fallback.trim().length > 0) return fallback;
  return slug;
}
