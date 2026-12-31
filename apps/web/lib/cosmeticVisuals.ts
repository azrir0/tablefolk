import type { CSSProperties } from "react";
import {
  getCosmeticById,
  type AvatarConfig,
  type CosmeticCategory,
  type CosmeticRarity,
} from "@tablefolk/shared";

export interface RarityBadgeStyle {
  label: string;
  pillClass: string;
  borderClass: string;
  dotColor: string;
}

export const RARITY_STYLES: Record<CosmeticRarity, RarityBadgeStyle> = {
  common: {
    label: "Cozy",
    pillClass: "bg-oat-200 text-espresso-soft border-oat-300",
    borderClass: "border-oat-300",
    dotColor: "#8D756A",
  },
  rare: {
    label: "Rare",
    pillClass: "bg-sage-100 text-sage-700 border-sage-300",
    borderClass: "border-sage-300",
    dotColor: "#337355",
  },
  epic: {
    label: "Epic",
    pillClass: "bg-[#F5E8F5] text-[#6B3B78] border-[#D8B4DE]",
    borderClass: "border-[#D8B4DE]",
    dotColor: "#855294",
  },
  legendary: {
    label: "Legendary",
    pillClass: "bg-amberwarm-100 text-amberwarm-600 border-amberwarm-400",
    borderClass: "border-amberwarm-400",
    dotColor: "#D99426",
  },
};

export const COSMETIC_CATEGORY_LABELS: Record<CosmeticCategory, string> = {
  hat: "Hats",
  aura: "Auras",
  frame: "Frames",
  title: "Titles",
  room_theme: "Theme",
  room_floor: "Floor",
  room_rug: "Rug",
  room_lighting: "Lighting",
  room_decor: "Accents",
};

export interface FrameVisualStyle {
  containerClass: string;
  style?: CSSProperties;
  badgeText?: string;
}

/**
 * Returns crisp, Sunlit-Oak-friendly avatar frame ring styling for an equipped `frame` ID.
 * Falls back gracefully to the standard warm oat ring when no frame is equipped.
 */
export function getAvatarFrameStyle(frameId?: string | null): FrameVisualStyle {
  switch (frameId) {
    case "sage-leaf":
      return {
        containerClass:
          "ring-[3px] ring-[#6D9E7A] shadow-[0_0_0_5px_#DCECE0] bg-gradient-to-b from-[#edf6ee] to-[#d4e9d8]",
        badgeText: "Sage Leaf",
      };
    case "espresso-gold":
      return {
        containerClass:
          "ring-[3px] ring-[#E5B454] shadow-[0_0_0_6px_#543423] bg-gradient-to-b from-[#fbf1df] to-[#e9d2b0]",
        badgeText: "Espresso Gold",
      };
    case "sakura-blossom":
      return {
        containerClass:
          "ring-[3px] ring-[#E88AA8] shadow-[0_0_0_5px_#FCE7EF] bg-gradient-to-b from-[#fff2f6] to-[#f8d7e4]",
        badgeText: "Sakura Blossom",
      };
    case "royal-velvet":
      return {
        containerClass:
          "ring-[3px] ring-[#F2C14E] shadow-[0_0_0_6px_#6D448A,0_4px_14px_rgba(109,68,138,0.3)] bg-gradient-to-b from-[#f3eaf9] to-[#e1d0f0]",
        badgeText: "Royal Velvet",
      };
    default:
      return {
        containerClass:
          "ring-4 ring-oat-100 bg-gradient-to-b from-[#f3f5d1] to-[#dbe8ce]",
      };
  }
}

/** Compact chip variant for small top-bar/visitor avatar circles. */
export function getCompactFrameClass(frameId?: string | null): string {
  switch (frameId) {
    case "sage-leaf":
      return "ring-2 ring-[#6D9E7A] bg-[#edf6ee]";
    case "espresso-gold":
      return "ring-2 ring-[#E5B454] shadow-[0_0_0_2px_#543423] bg-[#fbf1df]";
    case "sakura-blossom":
      return "ring-2 ring-[#E88AA8] bg-[#fff2f6]";
    case "royal-velvet":
      return "ring-2 ring-[#F2C14E] shadow-[0_0_0_2px_#6D448A] bg-[#f3eaf9]";
    default:
      return "ring-1 ring-oat-300 bg-oat-100";
  }
}

export interface TitleBadgeMeta {
  id: string;
  label: string;
  icon: string;
  style: CSSProperties;
}

const titleInk: Record<string, string> = {
  "master-baker": "#934422",
  "table-legend": "#805008",
  "coffee-regular": "#77512f",
};

export function getEquippedTitleMeta(
  titleId?: string | null
): TitleBadgeMeta | null {
  if (!titleId) return null;
  const item = getCosmeticById(titleId);
  if (!item || item.category !== "title") return null;
  return {
    id: item.id,
    label: item.preview.badgeText || item.name,
    icon: item.icon,
    style: {
      backgroundColor: item.preview.secondary || "#F5EAD8",
      color: titleInk[item.id] ?? item.preview.primary ?? "#665047",
      borderColor: `${item.preview.primary || "#8C6239"}40`,
    },
  };
}

/**
 * Merges equipped cosmetic overrides cleanly onto a base AvatarConfig for live previews.
 */
export function withPreviewCosmetic(
  base: AvatarConfig,
  slot: "hat" | "aura" | "frame" | "title",
  itemId: string | null
): AvatarConfig {
  const next: AvatarConfig = { ...base };
  if (itemId) {
    next[slot] = itemId;
  } else {
    delete next[slot];
  }
  return next;
}
