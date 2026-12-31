import { describe, expect, it } from "vitest";
import {
  AVATAR_COSMETIC_CATEGORIES,
  AdminCreatePromoPayloadSchema,
  AdminGiftPayloadSchema,
  AvatarConfigSchema,
  COSMETIC_BY_ID,
  COSMETIC_CATALOG,
  COSMETIC_CATEGORIES,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_EQUIPPED_COSMETICS,
  DEFAULT_PERSONAL_ROOM_CONFIG,
  EquipCosmeticPayloadSchema,
  PersonalRoomConfigSchema,
  PersonalRoomUpdatePayloadSchema,
  ROOM_COSMETIC_CATEGORIES,
  RedeemPromoPayloadSchema,
  STARTER_COSMETIC_IDS,
  ShopBuyPayloadSchema,
  getCosmeticById,
  isStarterCosmetic,
} from "../index.js";

describe("Cosmetics Catalog & Economy Contracts", () => {
  it("contains unique IDs across all 9 avatar & room categories with valid prices", () => {
    expect(COSMETIC_CATALOG.length).toBeGreaterThanOrEqual(28);
    expect(COSMETIC_BY_ID.size).toBe(COSMETIC_CATALOG.length);

    for (const category of COSMETIC_CATEGORIES) {
      const inCategory = COSMETIC_CATALOG.filter((item) => item.category === category);
      expect(inCategory.length).toBeGreaterThanOrEqual(4);
    }

    for (const item of COSMETIC_CATALOG) {
      expect(item.id.trim()).toBe(item.id);
      expect(item.name.trim().length).toBeGreaterThan(1);
      expect(Number.isInteger(item.priceBeans)).toBe(true);
      expect(item.priceBeans).toBeGreaterThanOrEqual(0);
      if (item.isStarter) {
        expect(item.priceBeans).toBe(0);
      } else {
        expect(item.priceBeans).toBeGreaterThan(0);
      }
      expect(item.preview.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("provides free starter defaults for every Personal Room slot and default title", () => {
    for (const roomCategory of ROOM_COSMETIC_CATEGORIES) {
      const starters = COSMETIC_CATALOG.filter(
        (item) => item.category === roomCategory && item.isStarter
      );
      expect(starters.length).toBeGreaterThanOrEqual(1);
      for (const s of starters) {
        expect(s.priceBeans).toBe(0);
        expect(isStarterCosmetic(s.id)).toBe(true);
      }
    }

    expect(getCosmeticById(DEFAULT_PERSONAL_ROOM_CONFIG.theme)?.category).toBe("room_theme");
    expect(getCosmeticById(DEFAULT_PERSONAL_ROOM_CONFIG.floor)?.category).toBe("room_floor");
    expect(getCosmeticById(DEFAULT_PERSONAL_ROOM_CONFIG.rug)?.category).toBe("room_rug");
    expect(getCosmeticById(DEFAULT_PERSONAL_ROOM_CONFIG.lighting)?.category).toBe("room_lighting");
    expect(getCosmeticById(DEFAULT_PERSONAL_ROOM_CONFIG.decor)?.category).toBe("room_decor");
    expect(isStarterCosmetic(DEFAULT_PERSONAL_ROOM_CONFIG.theme)).toBe(true);
    expect(isStarterCosmetic(DEFAULT_PERSONAL_ROOM_CONFIG.floor)).toBe(true);
    expect(isStarterCosmetic(DEFAULT_PERSONAL_ROOM_CONFIG.rug)).toBe(true);
    expect(isStarterCosmetic(DEFAULT_PERSONAL_ROOM_CONFIG.lighting)).toBe(true);
    expect(isStarterCosmetic(DEFAULT_PERSONAL_ROOM_CONFIG.decor)).toBe(true);

    expect(DEFAULT_EQUIPPED_COSMETICS.title).toBeTruthy();
    expect(isStarterCosmetic(DEFAULT_EQUIPPED_COSMETICS.title!)).toBe(true);
    expect(STARTER_COSMETIC_IDS.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps AvatarConfigSchema 100% backward compatible while supporting optional cosmetic slots", () => {
    // Legacy avatar without hat/aura/frame/title parses cleanly
    const legacy = AvatarConfigSchema.safeParse(DEFAULT_AVATAR_CONFIG);
    expect(legacy.success).toBe(true);

    // Avatar with equipped cosmetics parses cleanly
    const withCosmetics = AvatarConfigSchema.safeParse({
      ...DEFAULT_AVATAR_CONFIG,
      hat: "barista-beret",
      aura: "steam-swirl",
      frame: "espresso-gold",
      title: "table-legend",
    });
    expect(withCosmetics.success).toBe(true);
    if (withCosmetics.success) {
      expect(withCosmetics.data.hat).toBe("barista-beret");
      expect(withCosmetics.data.aura).toBe("steam-swirl");
      expect(withCosmetics.data.frame).toBe("espresso-gold");
      expect(withCosmetics.data.title).toBe("table-legend");
    }
  });

  it("validates Personal Room, Shop, Equip, Promo, and Admin Zod payloads strictly", () => {
    expect(PersonalRoomConfigSchema.parse({})).toEqual(DEFAULT_PERSONAL_ROOM_CONFIG);

    expect(
      PersonalRoomUpdatePayloadSchema.safeParse({
        name: "Maple's Cozy Loft",
        accessMode: "friends",
        config: { theme: "sakura-teahouse", lighting: "lantern-glow" },
      }).success
    ).toBe(true);

    expect(
      PersonalRoomUpdatePayloadSchema.safeParse({ accessMode: "public_invalid" }).success
    ).toBe(false);

    expect(ShopBuyPayloadSchema.safeParse({ itemId: "barista-beret" }).success).toBe(true);
    expect(ShopBuyPayloadSchema.safeParse({ itemId: "" }).success).toBe(false);

    for (const slot of AVATAR_COSMETIC_CATEGORIES) {
      expect(EquipCosmeticPayloadSchema.safeParse({ slot, itemId: null }).success).toBe(true);
    }
    expect(
      EquipCosmeticPayloadSchema.safeParse({ slot: "room_rug", itemId: "sage-woven" }).success
    ).toBe(false);

    expect(RedeemPromoPayloadSchema.safeParse({ code: "WELCOME" }).success).toBe(true);
    expect(RedeemPromoPayloadSchema.safeParse({ code: "AB" }).success).toBe(false);

    // Admin gift requires beans > 0 or at least one cosmetic item
    expect(
      AdminGiftPayloadSchema.safeParse({
        recipientUserId: "usr_123",
        beansAmount: 0,
        itemIds: [],
        note: "empty gift",
      }).success
    ).toBe(false);
    expect(
      AdminGiftPayloadSchema.safeParse({
        recipientUserId: "usr_123",
        beansAmount: 250,
        itemIds: ["crown-gold"],
        note: "Thanks for hosting!",
      }).success
    ).toBe(true);
    expect(
      AdminGiftPayloadSchema.safeParse({
        recipientUserId: "usr_123",
        beansAmount: -50,
      }).success
    ).toBe(false);

    // Admin promo requires beans > 0 or items, valid charset, maxUses >= 1
    expect(
      AdminCreatePromoPayloadSchema.safeParse({
        code: "LAUNCH-2026",
        label: "Launch Celebration",
        beansAmount: 200,
        itemIds: ["barista-beret"],
        maxUses: 500,
      }).success
    ).toBe(true);
    expect(
      AdminCreatePromoPayloadSchema.safeParse({
        code: "BAD CODE!",
        label: "Invalid",
        beansAmount: 100,
      }).success
    ).toBe(false);
    expect(
      AdminCreatePromoPayloadSchema.safeParse({
        label: "Empty Reward",
        beansAmount: 0,
        itemIds: [],
      }).success
    ).toBe(false);
  });
});
