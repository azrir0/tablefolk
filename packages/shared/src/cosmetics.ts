import { z } from "zod";

// ============================================================================
// TableFolk Café Beans Economy, Cosmetics Catalog & Personal Room Contracts
// Strict policy: All 14 games remain 100% free forever; all cosmetics & decor
// are strictly non-P2W and earnable with free in-game Café Beans.
// ============================================================================

export const STARTING_CAFE_BEANS = 150;
export const DAILY_LOGIN_BONUS_BEANS = 50;
export const MATCH_BASE_BEANS = 25;
export const MATCH_WINNER_BONUS_BEANS = 20;
export const DAILY_MATCH_BEANS_CAP = 300;
export const MIN_MATCH_DURATION_FOR_BEANS_SEC = 25;

export const AVATAR_COSMETIC_CATEGORIES = ["hat", "aura", "frame", "title"] as const;
export const ROOM_COSMETIC_CATEGORIES = [
  "room_theme",
  "room_floor",
  "room_rug",
  "room_lighting",
  "room_decor",
] as const;

export const COSMETIC_CATEGORIES = [
  ...AVATAR_COSMETIC_CATEGORIES,
  ...ROOM_COSMETIC_CATEGORIES,
] as const;

export const AvatarCosmeticSlotSchema = z.enum(AVATAR_COSMETIC_CATEGORIES);
export type AvatarCosmeticSlot = z.infer<typeof AvatarCosmeticSlotSchema>;

export const RoomCosmeticCategorySchema = z.enum(ROOM_COSMETIC_CATEGORIES);
export type RoomCosmeticCategory = z.infer<typeof RoomCosmeticCategorySchema>;

export const CosmeticCategorySchema = z.enum(COSMETIC_CATEGORIES);
export type CosmeticCategory = z.infer<typeof CosmeticCategorySchema>;

export const CosmeticRaritySchema = z.enum(["common", "rare", "epic", "legendary"]);
export type CosmeticRarity = z.infer<typeof CosmeticRaritySchema>;

export const CosmeticSourceSchema = z.enum([
  "starter",
  "shop",
  "gift",
  "promo",
  "achievement",
]);
export type CosmeticSource = z.infer<typeof CosmeticSourceSchema>;

export const PersonalRoomAccessModeSchema = z.enum(["open", "friends", "locked"]);
export type PersonalRoomAccessMode = z.infer<typeof PersonalRoomAccessModeSchema>;

export interface CosmeticPreviewMeta {
  primary: string;
  secondary?: string;
  accent?: string;
  overlay?: string;
  badgeText?: string;
}

export interface CosmeticCatalogItem {
  id: string;
  name: string;
  category: CosmeticCategory;
  rarity: CosmeticRarity;
  priceBeans: number;
  isStarter: boolean;
  description: string;
  icon: string;
  preview: CosmeticPreviewMeta;
}

export const COSMETIC_CATALOG: readonly CosmeticCatalogItem[] = [
  // --- Avatar Hats (6) ---
  {
    id: "barista-beret",
    name: "Barista Beret",
    category: "hat",
    rarity: "common",
    priceBeans: 120,
    isStarter: false,
    description: "A warm espresso-brown wool beret straight from the counter.",
    icon: "🥐",
    preview: { primary: "#5C3A28", secondary: "#D9A96A", accent: "#F7EFE2" },
  },
  {
    id: "chef-toque",
    name: "Chef's Toque",
    category: "hat",
    rarity: "rare",
    priceBeans: 220,
    isStarter: false,
    description: "Crisp pleated pastry chef hat for table-side culinary legends.",
    icon: "👨‍🍳",
    preview: { primary: "#FFFDF8", secondary: "#E8DDD0", accent: "#C86B52" },
  },
  {
    id: "cat-ears",
    name: "Cozy Cat Ears",
    category: "hat",
    rarity: "rare",
    priceBeans: 250,
    isStarter: false,
    description: "Soft knitted café-cat ear headband with blush inner trim.",
    icon: "🐱",
    preview: { primary: "#4A3A36", secondary: "#F2A8B5", accent: "#FFF4E6" },
  },
  {
    id: "detective-cap",
    name: "Detective Cap",
    category: "hat",
    rarity: "rare",
    priceBeans: 260,
    isStarter: false,
    description: "Tweed deerstalker cap made for unmasking spies and moles.",
    icon: "🕵️",
    preview: { primary: "#7D6652", secondary: "#4D3B2E", accent: "#D4A857" },
  },
  {
    id: "flower-crown",
    name: "Meadow Flower Crown",
    category: "hat",
    rarity: "epic",
    priceBeans: 380,
    isStarter: false,
    description: "Hand-woven chamomile, sage sprig, and sunlit daisy crown.",
    icon: "🌸",
    preview: { primary: "#78A87A", secondary: "#F5B2C0", accent: "#F5D06B" },
  },
  {
    id: "crown-gold",
    name: "Gilded Café Crown",
    category: "hat",
    rarity: "legendary",
    priceBeans: 650,
    isStarter: false,
    description: "Polished brass-and-gold miniature crown for undisputed table royalty.",
    icon: "👑",
    preview: { primary: "#F2C14E", secondary: "#D18D2A", accent: "#D95D6F" },
  },

  // --- Avatar Auras (4) ---
  {
    id: "steam-swirl",
    name: "Espresso Steam Swirl",
    category: "aura",
    rarity: "common",
    priceBeans: 140,
    isStarter: false,
    description: "Gentle ribbons of warm latte steam drifting around your seat.",
    icon: "☕",
    preview: { primary: "#F5E6D0", secondary: "#D4B48C", overlay: "rgba(245, 230, 208, 0.35)" },
  },
  {
    id: "cozy-stars",
    name: "Cozy Starlight",
    category: "aura",
    rarity: "rare",
    priceBeans: 240,
    isStarter: false,
    description: "Soft twinkling butter-gold stars orbiting your avatar.",
    icon: "✨",
    preview: { primary: "#F6D365", secondary: "#FDEAA8", overlay: "rgba(246, 211, 101, 0.32)" },
  },
  {
    id: "sakura-petals",
    name: "Sakura Petals",
    category: "aura",
    rarity: "epic",
    priceBeans: 400,
    isStarter: false,
    description: "Floating spring cherry blossom petals circling in a soft breeze.",
    icon: "🌺",
    preview: { primary: "#F7A8C0", secondary: "#FCE1EA", overlay: "rgba(247, 168, 192, 0.35)" },
  },
  {
    id: "golden-sparkle",
    name: "Golden Sparkle",
    category: "aura",
    rarity: "legendary",
    priceBeans: 600,
    isStarter: false,
    description: "Radiant amber-gold café halo with shimmering warm flecks.",
    icon: "🌟",
    preview: { primary: "#F5B841", secondary: "#FFE9A6", overlay: "rgba(245, 184, 65, 0.4)" },
  },

  // --- Avatar Profile Frames (4) ---
  {
    id: "sage-leaf",
    name: "Sage Leaf Frame",
    category: "frame",
    rarity: "common",
    priceBeans: 100,
    isStarter: false,
    description: "Botanical sage border inspired by potted café herbs.",
    icon: "🌿",
    preview: { primary: "#6D9E7A", secondary: "#DCECE0", accent: "#3F694B" },
  },
  {
    id: "espresso-gold",
    name: "Espresso Gold Frame",
    category: "frame",
    rarity: "rare",
    priceBeans: 220,
    isStarter: false,
    description: "Rich roast-brown double border inlaid with warm brass.",
    icon: "🖼️",
    preview: { primary: "#543423", secondary: "#E5B454", accent: "#F8EBD7" },
  },
  {
    id: "sakura-blossom",
    name: "Sakura Blossom Frame",
    category: "frame",
    rarity: "epic",
    priceBeans: 360,
    isStarter: false,
    description: "Blush pink petal ring with porcelain-white highlights.",
    icon: "🌷",
    preview: { primary: "#E88AA8", secondary: "#FCE7EF", accent: "#B95175" },
  },
  {
    id: "royal-velvet",
    name: "Royal Velvet Frame",
    category: "frame",
    rarity: "legendary",
    priceBeans: 580,
    isStarter: false,
    description: "Plush plum velvet portrait trim crowned with gilt corners.",
    icon: "💎",
    preview: { primary: "#6D448A", secondary: "#F2C14E", accent: "#3E2254" },
  },

  // --- Avatar Titles (5) ---
  {
    id: "coffee-regular",
    name: "Coffee Regular",
    category: "title",
    rarity: "common",
    priceBeans: 0,
    isStarter: true,
    description: "Your favorite corner stool is always warm and waiting.",
    icon: "🏷️",
    preview: { primary: "#8C6239", secondary: "#F5EAD8", badgeText: "Coffee Regular" },
  },
  {
    id: "night-owl",
    name: "Night Owl",
    category: "title",
    rarity: "common",
    priceBeans: 120,
    isStarter: false,
    description: "Still shuffling cards long after the café lanterns switch on.",
    icon: "🦉",
    preview: { primary: "#3E4A75", secondary: "#E4E9F7", badgeText: "Night Owl" },
  },
  {
    id: "master-baker",
    name: "Master Baker",
    category: "title",
    rarity: "rare",
    priceBeans: 220,
    isStarter: false,
    description: "Serves piping-hot pastries and flawless kitchen combos.",
    icon: "🥖",
    preview: { primary: "#C96A3B", secondary: "#FBEBDD", badgeText: "Master Baker" },
  },
  {
    id: "high-roller",
    name: "High Roller",
    category: "title",
    rarity: "epic",
    priceBeans: 350,
    isStarter: false,
    description: "Bold bluffs, crisp auctions, and fearless tabletop swings.",
    icon: "🎲",
    preview: { primary: "#B03A5B", secondary: "#FCE6EC", badgeText: "High Roller" },
  },
  {
    id: "table-legend",
    name: "Table Legend",
    category: "title",
    rarity: "legendary",
    priceBeans: 550,
    isStarter: false,
    description: "A beloved regular celebrated across every TableFolk game.",
    icon: "🏆",
    preview: { primary: "#C48A1E", secondary: "#FFF4D1", badgeText: "Table Legend" },
  },

  // --- Personal Room Themes (5) ---
  {
    id: "sunlit-oak",
    name: "Sunlit Oak",
    category: "room_theme",
    rarity: "common",
    priceBeans: 0,
    isStarter: true,
    description: "Warm cream plaster walls, honey oak trim, and cozy café charm.",
    icon: "☀️",
    preview: { primary: "#F5EAD8", secondary: "#8C5E3C", accent: "#D99B52" },
  },
  {
    id: "rainy-loft",
    name: "Rainy Loft",
    category: "room_theme",
    rarity: "rare",
    priceBeans: 280,
    isStarter: false,
    description: "Slate-blue raindrop windows, warm brick walls, and lo-fi calm.",
    icon: "🌧️",
    preview: { primary: "#3E4B5B", secondary: "#7E5347", accent: "#E3B36C" },
  },
  {
    id: "sakura-teahouse",
    name: "Sakura Teahouse",
    category: "room_theme",
    rarity: "epic",
    priceBeans: 420,
    isStarter: false,
    description: "Shoji screen accents, soft petal-blush walls, and cedar beams.",
    icon: "🏯",
    preview: { primary: "#FCECF0", secondary: "#B86E7E", accent: "#D68A9E" },
  },
  {
    id: "botanical-greenhouse",
    name: "Botanical Greenhouse",
    category: "room_theme",
    rarity: "epic",
    priceBeans: 440,
    isStarter: false,
    description: "Glasshouse muntins, sunlit sage plaster, and lush fern accents.",
    icon: "🪴",
    preview: { primary: "#E5F0E3", secondary: "#4D7C5B", accent: "#A3C997" },
  },
  {
    id: "midnight-jazz",
    name: "Midnight Jazz Lounge",
    category: "room_theme",
    rarity: "legendary",
    priceBeans: 620,
    isStarter: false,
    description: "Deep indigo wainscoting, brass sconces, and velvet midnight mood.",
    icon: "🎷",
    preview: { primary: "#222742", secondary: "#D4A34A", accent: "#5C477A" },
  },

  // --- Personal Room Floors (4) ---
  {
    id: "warm-oak",
    name: "Warm Oak Planks",
    category: "room_floor",
    rarity: "common",
    priceBeans: 0,
    isStarter: true,
    description: "Classic honey-toned oak floorboards with gentle grain.",
    icon: "🪵",
    preview: { primary: "#D8B384", secondary: "#B98F5D", accent: "#E7CAA2" },
  },
  {
    id: "terrazzo-cream",
    name: "Cream Terrazzo",
    category: "room_floor",
    rarity: "common",
    priceBeans: 160,
    isStarter: false,
    description: "Sun-baked oat terrazzo speckled with terracotta and sage chips.",
    icon: "🪨",
    preview: { primary: "#EFE5D5", secondary: "#C87D62", accent: "#7E9E85" },
  },
  {
    id: "herringbone-walnut",
    name: "Herringbone Walnut",
    category: "room_floor",
    rarity: "rare",
    priceBeans: 260,
    isStarter: false,
    description: "Rich espresso-walnut parquet inlaid in a crisp herringbone weave.",
    icon: "🤎",
    preview: { primary: "#8B5E42", secondary: "#643F29", accent: "#A97A5B" },
  },
  {
    id: "slate-bistro",
    name: "Slate Bistro Tile",
    category: "room_floor",
    rarity: "epic",
    priceBeans: 340,
    isStarter: false,
    description: "Parisian checkered slate and warm chalk bistro flagstones.",
    icon: "🏁",
    preview: { primary: "#555E6B", secondary: "#D8D2C5", accent: "#39404A" },
  },

  // --- Personal Room Rugs (4) ---
  {
    id: "classic-cream",
    name: "Classic Cream Weave",
    category: "room_rug",
    rarity: "common",
    priceBeans: 0,
    isStarter: true,
    description: "Soft braided oat rug framing the main café seating area.",
    icon: "🧶",
    preview: { primary: "#EFE3CE", secondary: "#D2BC9A", accent: "#A3835E" },
  },
  {
    id: "sage-woven",
    name: "Sage Woven Kilim",
    category: "room_rug",
    rarity: "common",
    priceBeans: 150,
    isStarter: false,
    description: "Earthy sage flat-weave rug with cream geometric diamond trim.",
    icon: "🍃",
    preview: { primary: "#85A98C", secondary: "#DCE8DC", accent: "#4E7358" },
  },
  {
    id: "crimson-persian",
    name: "Crimson Persian Rug",
    category: "room_rug",
    rarity: "rare",
    priceBeans: 280,
    isStarter: false,
    description: "Heirloom spiced-crimson carpet bordered with gold medallions.",
    icon: "🧧",
    preview: { primary: "#A83B44", secondary: "#E5B454", accent: "#6B222A" },
  },
  {
    id: "starry-indigo",
    name: "Starry Indigo Tapestry",
    category: "room_rug",
    rarity: "epic",
    priceBeans: 380,
    isStarter: false,
    description: "Deep midnight-blue woven rug stitched with celestial constellations.",
    icon: "🌌",
    preview: { primary: "#2E3A63", secondary: "#F2CF72", accent: "#506196" },
  },

  // --- Personal Room Lighting (4) ---
  {
    id: "daylight",
    name: "Morning Daylight",
    category: "room_lighting",
    rarity: "common",
    priceBeans: 0,
    isStarter: true,
    description: "Bright, breezy natural daylight pouring through tall windows.",
    icon: "🌤️",
    preview: { primary: "#FFF9EE", overlay: "rgba(255, 249, 238, 0.0)" },
  },
  {
    id: "golden-hour",
    name: "Golden Hour Glow",
    category: "room_lighting",
    rarity: "rare",
    priceBeans: 220,
    isStarter: false,
    description: "Late-afternoon apricot sunbeams washing across every table.",
    icon: "🌅",
    preview: { primary: "#F6B868", overlay: "rgba(246, 174, 84, 0.14)" },
  },
  {
    id: "rainy-lamp",
    name: "Rainy Lamp Amber",
    category: "room_lighting",
    rarity: "rare",
    priceBeans: 250,
    isStarter: false,
    description: "Cool dusk shadows paired with snug pools of warm table-lamp glow.",
    icon: "🪔",
    preview: { primary: "#5B6E94", secondary: "#F0B96B", overlay: "rgba(46, 58, 92, 0.18)" },
  },
  {
    id: "lantern-glow",
    name: "Festival Lantern Glow",
    category: "room_lighting",
    rarity: "epic",
    priceBeans: 380,
    isStarter: false,
    description: "Warm paper lanterns casting soft rosy-gold evening radiance.",
    icon: "🏮",
    preview: { primary: "#E8845C", secondary: "#F9D67A", overlay: "rgba(214, 112, 68, 0.16)" },
  },

  // --- Personal Room Accent Decor (6) ---
  {
    id: "monstera-corner",
    name: "Monstera Corner",
    category: "room_decor",
    rarity: "common",
    priceBeans: 0,
    isStarter: true,
    description: "Potted terracotta monstera plants brightening your room corners.",
    icon: "🌿",
    preview: { primary: "#4F8A5B", secondary: "#C87352", accent: "#8BC28F" },
  },
  {
    id: "fairy-lights",
    name: "Warm Fairy Lights",
    category: "room_decor",
    rarity: "common",
    priceBeans: 180,
    isStarter: false,
    description: "Twinkling honey-gold string lights draped along the café beams.",
    icon: "💡",
    preview: { primary: "#FCE08B", secondary: "#D9963B", accent: "#FFF6D1" },
  },
  {
    id: "vinyl-player",
    name: "Lo-Fi Vinyl Corner",
    category: "room_decor",
    rarity: "rare",
    priceBeans: 280,
    isStarter: false,
    description: "Walnut turntable console stocked with mellow jazz & café records.",
    icon: "📻",
    preview: { primary: "#7D4F35", secondary: "#2B2930", accent: "#E3B25C" },
  },
  {
    id: "cat-tree",
    name: "Sunbeam Cat Tree",
    category: "room_decor",
    rarity: "rare",
    priceBeans: 300,
    isStarter: false,
    description: "Plush sisal cat tower with a snoozing tabby café mascot.",
    icon: "🐈",
    preview: { primary: "#D8B998", secondary: "#D98A4E", accent: "#F7EFE4" },
  },
  {
    id: "espresso-bar-pro",
    name: "Brass Espresso Bar",
    category: "room_decor",
    rarity: "epic",
    priceBeans: 420,
    isStarter: false,
    description: "Artisanal polished-brass dual espresso machine with pastry cloche.",
    icon: "☕",
    preview: { primary: "#D4A149", secondary: "#4C3327", accent: "#F5EAD8" },
  },
  {
    id: "arcade-shelf",
    name: "Collector's Game Shelf",
    category: "room_decor",
    rarity: "legendary",
    priceBeans: 540,
    isStarter: false,
    description: "Illuminated oak showcase filled with vintage tabletop trophies and boxes.",
    icon: "🎲",
    preview: { primary: "#8F5A38", secondary: "#E5B454", accent: "#5D87B8" },
  },
] as const;

export const COSMETIC_BY_ID: ReadonlyMap<string, CosmeticCatalogItem> = new Map(
  COSMETIC_CATALOG.map((item) => [item.id, item])
);

export const STARTER_COSMETIC_IDS: readonly string[] = COSMETIC_CATALOG.filter(
  (item) => item.isStarter
).map((item) => item.id);

export function getCosmeticById(id: string | null | undefined): CosmeticCatalogItem | undefined {
  if (!id) return undefined;
  return COSMETIC_BY_ID.get(id);
}

export function isStarterCosmetic(id: string): boolean {
  return COSMETIC_BY_ID.get(id)?.isStarter === true;
}

export function isAvatarCosmeticCategory(
  category: CosmeticCategory
): category is AvatarCosmeticSlot {
  return (AVATAR_COSMETIC_CATEGORIES as readonly string[]).includes(category);
}

export function isRoomCosmeticCategory(
  category: CosmeticCategory
): category is RoomCosmeticCategory {
  return (ROOM_COSMETIC_CATEGORIES as readonly string[]).includes(category);
}

// --- Personal Room Config & Defaults ---

export const PersonalRoomConfigSchema = z.object({
  theme: z.string().trim().min(1).max(64).default("sunlit-oak"),
  floor: z.string().trim().min(1).max(64).default("warm-oak"),
  rug: z.string().trim().min(1).max(64).default("classic-cream"),
  lighting: z.string().trim().min(1).max(64).default("daylight"),
  decor: z.string().trim().min(1).max(64).default("monstera-corner"),
  decorExtras: z.array(z.string().trim().min(1).max(64)).max(3).optional(),
});

export type PersonalRoomConfig = z.infer<typeof PersonalRoomConfigSchema>;

export const DEFAULT_PERSONAL_ROOM_CONFIG: PersonalRoomConfig = {
  theme: "sunlit-oak",
  floor: "warm-oak",
  rug: "classic-cream",
  lighting: "daylight",
  decor: "monstera-corner",
};

export interface EquippedCosmeticsDTO {
  hat: string | null;
  aura: string | null;
  frame: string | null;
  title: string | null;
}

export const DEFAULT_EQUIPPED_COSMETICS: EquippedCosmeticsDTO = {
  hat: null,
  aura: null,
  frame: null,
  title: "coffee-regular",
};

// --- Request Payload Schemas ---

export const ShopBuyPayloadSchema = z.object({
  itemId: z.string().trim().min(1).max(64),
});
export type ShopBuyPayload = z.infer<typeof ShopBuyPayloadSchema>;

export const EquipCosmeticPayloadSchema = z.object({
  slot: AvatarCosmeticSlotSchema,
  itemId: z.string().trim().min(1).max(64).nullable(),
});
export type EquipCosmeticPayload = z.infer<typeof EquipCosmeticPayloadSchema>;

export const RedeemPromoPayloadSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Promo code must be at least 3 characters.")
    .max(32, "Promo code is too long."),
});
export type RedeemPromoPayload = z.infer<typeof RedeemPromoPayloadSchema>;

export const PersonalRoomUpdatePayloadSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  accessMode: PersonalRoomAccessModeSchema.optional(),
  config: PersonalRoomConfigSchema.partial().optional(),
});
export type PersonalRoomUpdatePayload = z.infer<typeof PersonalRoomUpdatePayloadSchema>;

export const AdminGiftPayloadSchema = z
  .object({
    recipientUserId: z.string().trim().min(1).max(64),
    beansAmount: z.number().int().min(0).max(100_000).default(0),
    itemIds: z.array(z.string().trim().min(1).max(64)).max(10).default([]),
    note: z.string().trim().max(240).default(""),
    senderLabel: z.string().trim().min(1).max(48).optional(),
  })
  .refine((val) => val.beansAmount > 0 || val.itemIds.length > 0, {
    message: "Gift must include at least some Café Beans or one cosmetic item.",
  });
export type AdminGiftPayload = z.infer<typeof AdminGiftPayloadSchema>;

export const AdminCreatePromoPayloadSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(24)
      .regex(
        /^[A-Za-z0-9_-]+$/,
        "Promo code may only contain letters, numbers, hyphens, and underscores."
      )
      .optional(),
    label: z.string().trim().min(1).max(80),
    beansAmount: z.number().int().min(0).max(100_000).default(0),
    itemIds: z.array(z.string().trim().min(1).max(64)).max(10).default([]),
    maxUses: z.number().int().min(1).max(100_000).default(1),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .refine((val) => val.beansAmount > 0 || val.itemIds.length > 0, {
    message: "Promo code must grant Café Beans or at least one cosmetic item.",
  });
export type AdminCreatePromoPayload = z.infer<typeof AdminCreatePromoPayloadSchema>;

// --- REST & Realtime DTO Interfaces ---

export interface WalletDTO {
  userId: string;
  beans: number;
  lifetimeEarned: number;
  dailyEarnedDate: string | null;
  dailyEarnedBeans: number;
  dailyMatchBeansCap: number;
  lastDailyBonusDate: string | null;
  canClaimDailyBonus: boolean;
  updatedAt: string;
}

export interface BeanLedgerEntryDTO {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface CosmeticItemDTO extends CosmeticCatalogItem {
  owned: boolean;
  equipped: boolean;
  source: CosmeticSource | null;
}

export interface EconomySummaryDTO {
  isGuest: boolean;
  isAdmin: boolean;
  wallet: WalletDTO;
  equipped: EquippedCosmeticsDTO;
  ownedItemIds: string[];
  unclaimedGiftCount: number;
}

export interface PersonalRoomDTO {
  userId: string;
  ownerDisplayName: string;
  roomCode: string;
  name: string;
  accessMode: PersonalRoomAccessMode;
  config: PersonalRoomConfig;
  visitsCount: number;
  isOwner: boolean;
  canEnter: boolean;
  activeColyseusRoomId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GiftDTO {
  id: string;
  recipientUserId: string;
  senderLabel: string;
  giftType: "beans" | "cosmetic" | "bundle";
  beansAmount: number;
  itemIds: string[];
  items: CosmeticCatalogItem[];
  note: string;
  claimedAt: string | null;
  createdAt: string;
}

export interface PromoCodeDTO {
  code: string;
  label: string;
  beansAmount: number;
  itemIds: string[];
  maxUses: number;
  usesCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdByUserId: string;
  createdAt: string;
}

export interface AdminAuditLogDTO {
  id: string;
  adminUserId: string;
  adminDisplayName?: string;
  action: string;
  targetUserId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminUserSummaryDTO {
  userId: string;
  displayName: string;
  email: string | null;
  isGuest: boolean;
  isAdmin: boolean;
  beans: number;
  ownedCount: number;
  roomCode: string | null;
  createdAt: string;
}

export interface AdminUserInspectDTO {
  userId: string;
  displayName: string;
  email: string | null;
  bio: string;
  isGuest: boolean;
  isAdmin: boolean;
  createdAt: string;
  wallet: WalletDTO;
  equipped: EquippedCosmeticsDTO;
  ownedCosmetics: Array<{
    itemId: string;
    source: CosmeticSource;
    acquiredAt: string;
  }>;
  personalRoom: PersonalRoomDTO | null;
  recentGifts: GiftDTO[];
}

export interface BeansAwardResultDTO {
  beansEarned: number;
  newBalance: number;
  dailyEarnedBeans: number;
  dailyCap: number;
  reason: string;
}
