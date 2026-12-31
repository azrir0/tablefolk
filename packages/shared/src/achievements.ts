import { z } from "zod";
import { getGameDisplayName } from "./gameNames.js";

// ============================================================================
// TableFolk Achievements & Milestone Rewards Catalog (All 14 Games + Café)
// Strictly non-P2W: every achievement awards free Café Beans (bypassing the
// daily match cap) and select mastery trophies unlock matching cosmetics free
// (converting into bonus Café Beans if already owned).
// ============================================================================

export const ACHIEVEMENT_TIERS = ["bronze", "silver", "gold", "platinum"] as const;
export const AchievementTierSchema = z.enum(ACHIEVEMENT_TIERS);
export type AchievementTier = z.infer<typeof AchievementTierSchema>;

export const ACHIEVEMENT_CATEGORIES = ["cafe", "game"] as const;
export const AchievementCategorySchema = z.enum(ACHIEVEMENT_CATEGORIES);
export type AchievementCategory = z.infer<typeof AchievementCategorySchema>;

/** Bonus Café Beans awarded instead if the player already owns a trophy's reward cosmetic. */
export const DUPLICATE_COSMETIC_REFUND_BEANS = 80;

/** Canonical list of all 14 playable TableFolk game slugs audited for achievements. */
export const ALL_PLAYABLE_GAME_SLUGS = [
  "treasure-trails",
  "hearthvale",
  "velvet-masque",
  "sunstone-guild",
  "harborreach",
  "dawnspire",
  "lantern-watch",
  "grand-promenade",
  "gilded-deeds",
  "chroma-flip",
  "sketch-relay",
  "bistro-pass",
  "skillet-rush",
  "crowd-hunt",
  "night-trial",
] as const;

export type PlayableGameSlug = (typeof ALL_PLAYABLE_GAME_SLUGS)[number];

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  /** Null for cross-game Café milestones; canonical game slug for game trophies. */
  gameSlug: PlayableGameSlug | null;
  tier: AchievementTier;
  icon: string;
  rewardBeans: number;
  /** Optional Boutique cosmetic ID granted free on unlock (or bonus Beans if owned). */
  rewardCosmeticId?: string;
  /** Target counter for progress bar display (1 for single-match feats). */
  targetValue: number;
  /** Human-readable unit for progress display, e.g. "matches", "wins", "games". */
  progressUnit: string;
}

export const ACHIEVEMENT_CATALOG: readonly AchievementDefinition[] = [
  // --------------------------------------------------------------------------
  // A. Café Career & All-Around Milestones (8)
  // --------------------------------------------------------------------------
  {
    id: "cafe_first_match",
    title: "First Pour",
    description: "Finish your first match at any café table.",
    category: "cafe",
    gameSlug: null,
    tier: "bronze",
    icon: "☕",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "match",
  },
  {
    id: "cafe_first_win",
    title: "Table Winner",
    description: "Win your first match in any game.",
    category: "cafe",
    gameSlug: null,
    tier: "bronze",
    icon: "🏆",
    rewardBeans: 60,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "cafe_regular_10",
    title: "Café Regular",
    description: "Finish 10 matches across any café tables.",
    category: "cafe",
    gameSlug: null,
    tier: "silver",
    icon: "🪑",
    rewardBeans: 100,
    targetValue: 10,
    progressUnit: "matches",
  },
  {
    id: "cafe_veteran_50",
    title: "House Champion",
    description: "Finish 50 matches across any café tables.",
    category: "cafe",
    gameSlug: null,
    tier: "gold",
    icon: "🎖️",
    rewardBeans: 200,
    targetValue: 50,
    progressUnit: "matches",
  },
  {
    id: "cafe_hot_streak",
    title: "On a Roll",
    description: "Win 3 matches in a row.",
    category: "cafe",
    gameSlug: null,
    tier: "silver",
    icon: "🔥",
    rewardBeans: 100,
    targetValue: 3,
    progressUnit: "win streak",
  },
  {
    id: "cafe_unstoppable",
    title: "Unstoppable",
    description: "Win 5 matches in a row.",
    category: "cafe",
    gameSlug: null,
    tier: "gold",
    icon: "⚡",
    rewardBeans: 180,
    targetValue: 5,
    progressUnit: "win streak",
  },
  {
    id: "cafe_sampler_5",
    title: "Game Sampler",
    description: "Finish a match in 5 different games.",
    category: "cafe",
    gameSlug: null,
    tier: "silver",
    icon: "🎲",
    rewardBeans: 110,
    targetValue: 5,
    progressUnit: "games",
  },
  {
    id: "cafe_grand_tour",
    title: "Café Grand Tour",
    description: "Win a match in 10 different games.",
    category: "cafe",
    gameSlug: null,
    tier: "platinum",
    icon: "👑",
    rewardBeans: 300,
    rewardCosmeticId: "table-legend",
    targetValue: 10,
    progressUnit: "games won",
  },

  // --------------------------------------------------------------------------
  // B. Game-Specific Trophies — All 14 Games (2 per game = 28)
  // --------------------------------------------------------------------------

  // 1. Gold Mole (treasure-trails)
  {
    id: "tt_win",
    title: "Tunnel Blazer",
    description: "Win Gold Mole as an Explorer or Impostor.",
    category: "game",
    gameSlug: "treasure-trails",
    tier: "bronze",
    icon: "⛏️",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "tt_clutch_vault",
    title: "Golden Pickaxe",
    description: "Make a clutch vault-opening play or win a Gold Mole match with 5+ Gold Stars.",
    category: "game",
    gameSlug: "treasure-trails",
    tier: "gold",
    icon: "💎",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 2. Tile Town (hearthvale)
  {
    id: "hv_win",
    title: "Village Founder",
    description: "Win a match of Tile Town.",
    category: "game",
    gameSlug: "hearthvale",
    tier: "bronze",
    icon: "🏡",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "hv_grand_architect",
    title: "Master Architect",
    description: "Complete 5+ features or score 60+ points in a single Tile Town match.",
    category: "game",
    gameSlug: "hearthvale",
    tier: "gold",
    icon: "🏰",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 3. Mask Swap (velvet-masque)
  {
    id: "vm_win",
    title: "Velvet Victor",
    description: "Win a gala match of Mask Swap.",
    category: "game",
    gameSlug: "velvet-masque",
    tier: "bronze",
    icon: "🎭",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "vm_master_bluffer",
    title: "Silver-Tongued Masque",
    description: "Win Mask Swap with at least 2 successful bluffs or without paying a fine.",
    category: "game",
    gameSlug: "velvet-masque",
    tier: "gold",
    icon: "🦊",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 4. Gem Craft (sunstone-guild)
  {
    id: "sg_win",
    title: "Guild Artisan",
    description: "Win a match of Gem Craft.",
    category: "game",
    gameSlug: "sunstone-guild",
    tier: "bronze",
    icon: "💠",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "sg_royal_patron",
    title: "Patron's Favorite",
    description: "Attract 2+ Guild Patrons or reach 18+ Prestige in one Gem Craft match.",
    category: "game",
    gameSlug: "sunstone-guild",
    tier: "gold",
    icon: "✨",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 5. Hex Island (harborreach)
  {
    id: "hr_win",
    title: "Harbor Settler",
    description: "Win a match of Hex Island.",
    category: "game",
    gameSlug: "harborreach",
    tier: "bronze",
    icon: "⛵",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "hr_trade_baron",
    title: "Trade & Watch Baron",
    description: "Win a Hex Island match while holding Longest Route or Largest Watch.",
    category: "game",
    gameSlug: "harborreach",
    tier: "gold",
    icon: "🧭",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 6. Wonder Draft (dawnspire)
  {
    id: "ds_win",
    title: "Dawn Architect",
    description: "Win a match of Wonder Draft.",
    category: "game",
    gameSlug: "dawnspire",
    tier: "bronze",
    icon: "🏛️",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "ds_full_wonder",
    title: "Completed Monument",
    description: "Build all 3 Wonder stages and score 55+ points in a Wonder Draft match.",
    category: "game",
    gameSlug: "dawnspire",
    tier: "gold",
    icon: "🌅",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 7. Spy Vote (lantern-watch)
  {
    id: "lw_win",
    title: "Keeper of the Flame",
    description: "Win Spy Vote with the Loyal Watch or Shadow Moles.",
    category: "game",
    gameSlug: "lantern-watch",
    tier: "bronze",
    icon: "🏮",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "lw_perfect_sweep",
    title: "Clean Sweep",
    description: "Win Spy Vote in a 3–0 beacon sweep or pull off a winning Oracle assassination.",
    category: "game",
    gameSlug: "lantern-watch",
    tier: "gold",
    icon: "🗡️",
    rewardBeans: 125,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 8. Rent King (grand-promenade)
  {
    id: "gp_win",
    title: "Promenade Mogul",
    description: "Win a match of Rent King.",
    category: "game",
    gameSlug: "grand-promenade",
    tier: "silver",
    icon: "🎩",
    rewardBeans: 55,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "gp_rent_empire",
    title: "Rent Empire",
    description: "Collect $1,200+ in rent or win as the Last Tycoon Standing in Rent King.",
    category: "game",
    gameSlug: "grand-promenade",
    tier: "gold",
    icon: "💰",
    rewardBeans: 130,
    rewardCosmeticId: "high-roller",
    targetValue: 1,
    progressUnit: "feat",
  },

  // 9. Deal Steal (gilded-deeds)
  {
    id: "gd_win",
    title: "Savvy Closer",
    description: "Win a match of Deal Steal.",
    category: "game",
    gameSlug: "gilded-deeds",
    tier: "bronze",
    icon: "💼",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "gd_vault_mogul",
    title: "Gilded Vault",
    description: "Win Deal Steal with at least $15M in your bank.",
    category: "game",
    gameSlug: "gilded-deeds",
    tier: "gold",
    icon: "🏦",
    rewardBeans: 120,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 10. One Card (chroma-flip)
  {
    id: "cf_win",
    title: "Last Card Standing",
    description: "Win a match of One Card.",
    category: "game",
    gameSlug: "chroma-flip",
    tier: "bronze",
    icon: "🃏",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "cf_big_finish",
    title: "Chroma Sweep",
    description: "Win a One Card match with 100+ points.",
    category: "game",
    gameSlug: "chroma-flip",
    tier: "gold",
    icon: "🌈",
    rewardBeans: 115,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 11. Draw Chain (sketch-relay)
  {
    id: "sr_play",
    title: "Sketchbook Star",
    description: "Win a Draw Chain gallery or earn a showcase award.",
    category: "game",
    gameSlug: "sketch-relay",
    tier: "bronze",
    icon: "🎨",
    rewardBeans: 50,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "sr_crowd_favorite",
    title: "Gallery Legend",
    description: "Earn 5+ audience reactions or sketch 40+ strokes in a Draw Chain match.",
    category: "game",
    gameSlug: "sketch-relay",
    tier: "gold",
    icon: "🖼️",
    rewardBeans: 115,
    targetValue: 1,
    progressUnit: "feat",
  },

  // 12. Chef Pass (bistro-pass)
  {
    id: "bp_win",
    title: "Bistro Brigade",
    description: "Survive all 3 dinner waves and win a Chef Pass shift.",
    category: "game",
    gameSlug: "bistro-pass",
    tier: "silver",
    icon: "🍽️",
    rewardBeans: 55,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "bp_three_stars",
    title: "Three-Star Michelin",
    description: "Win a Chef Pass shift with 3 Michelin stars.",
    category: "game",
    gameSlug: "bistro-pass",
    tier: "gold",
    icon: "⭐",
    rewardBeans: 140,
    rewardCosmeticId: "master-baker",
    targetValue: 1,
    progressUnit: "feat",
  },

  // 13. Cook Rush (skillet-rush)
  {
    id: "sk_win",
    title: "Line Cook Hero",
    description: "Earn at least 1 star in Co-op or win a Versus shift in Cook Rush.",
    category: "game",
    gameSlug: "skillet-rush",
    tier: "silver",
    icon: "🍳",
    rewardBeans: 55,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "sk_three_stars",
    title: "Head Chef Legend",
    description: "Earn 3 stars in Co-op or serve at least 6 dishes in a winning Cook Rush shift.",
    category: "game",
    gameSlug: "skillet-rush",
    tier: "gold",
    icon: "👨‍🍳",
    rewardBeans: 140,
    rewardCosmeticId: "chef-toque",
    targetValue: 1,
    progressUnit: "feat",
  },

  // 14. Crowd Hunt (crowd-hunt)
  {
    id: "ch_win",
    title: "Master of Disguise",
    description: "Win a match of Crowd Hunt.",
    category: "game",
    gameSlug: "crowd-hunt",
    tier: "silver",
    icon: "🕶️",
    rewardBeans: 55,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "ch_eagle_eye",
    title: "Eagle-Eye Detective",
    description: "In one match, make 3+ captures with no false arrests or escape 2+ rounds without being jailed.",
    category: "game",
    gameSlug: "crowd-hunt",
    tier: "gold",
    icon: "🕵️",
    rewardBeans: 140,
    rewardCosmeticId: "detective-cap",
    targetValue: 1,
    progressUnit: "feat",
  },

  // 15. Night Trial (night-trial)
  {
    id: "nt_win",
    title: "Square Justice",
    description: "Win a match of Night Trial as Townfolk, Syndicate, Trickster, or Lone Wolf.",
    category: "game",
    gameSlug: "night-trial",
    tier: "silver",
    icon: "⚖️",
    rewardBeans: 55,
    targetValue: 1,
    progressUnit: "win",
  },
  {
    id: "nt_master_sleuth",
    title: "Master of the Square",
    description: "Win Night Trial with 2+ clues, a lifesaving guard/heal, 2+ knockouts, 2+ accurate Guilty votes, or a Trickster exile.",
    category: "game",
    gameSlug: "night-trial",
    tier: "gold",
    icon: "🌙",
    rewardBeans: 140,
    rewardCosmeticId: "night-owl",
    targetValue: 1,
    progressUnit: "feat",
  },
] as const;

export const ACHIEVEMENT_BY_ID: ReadonlyMap<string, AchievementDefinition> = new Map(
  ACHIEVEMENT_CATALOG.map((a) => [a.id, a])
);

export function getAchievementById(id: string | null | undefined): AchievementDefinition | undefined {
  if (!id) return undefined;
  return ACHIEVEMENT_BY_ID.get(id);
}

export function getAchievementsForGame(gameSlug: string): AchievementDefinition[] {
  return ACHIEVEMENT_CATALOG.filter((a) => a.gameSlug === gameSlug);
}

export function getAchievementGameTitle(gameSlug: PlayableGameSlug | null): string | null {
  return gameSlug ? getGameDisplayName(gameSlug) : null;
}

// --- DTOs Shared Between Game Server & Web Client ---

export interface PlayerAchievementItemDTO extends AchievementDefinition {
  gameTitle: string | null;
  unlocked: boolean;
  unlockedAt: string | null;
  progress: number;
  beansAwarded: number;
  cosmeticAwarded: string | null;
}

export interface PlayerAchievementsSummaryDTO {
  userId: string;
  isGuest: boolean;
  unlockedCount: number;
  totalCount: number;
  totalBeansEarned: number;
  /** Newly backfilled unlocks granted during this fetch (e.g. retroactive wins). */
  newlyUnlockedIds: string[];
  achievements: PlayerAchievementItemDTO[];
}

export interface UnlockedAchievementNoticeDTO {
  id: string;
  title: string;
  description: string;
  icon: string;
  tier: AchievementTier;
  gameSlug: PlayableGameSlug | null;
  gameTitle: string | null;
  beansAwarded: number;
  cosmeticAwardedId: string | null;
  cosmeticAwardedName: string | null;
  duplicateCosmeticRefunded: boolean;
}

export interface MatchRewardsSummaryDTO {
  sessionId: string;
  gameSlug: string;
  gameTitle: string;
  isWinner: boolean;
  beansEarned: number;
  newBalance: number;
  dailyEarnedBeans: number;
  dailyCap: number;
  beansReason: string;
  achievementsUnlocked: UnlockedAchievementNoticeDTO[];
  totalAchievementBeans: number;
  timestamp: number;
}
