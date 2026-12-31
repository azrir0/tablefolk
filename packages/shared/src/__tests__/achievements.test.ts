import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENT_CATALOG,
  ALL_PLAYABLE_GAME_SLUGS,
  COSMETIC_BY_ID,
  DUPLICATE_COSMETIC_REFUND_BEANS,
  getAchievementById,
  getAchievementsForGame,
} from "../index.js";

describe("Achievements & Rewards Catalog (All 14 Games + Café)", () => {
  it("contains unique IDs, valid rewards, and covers all 15 playable games", () => {
    expect(ACHIEVEMENT_CATALOG.length).toBe(38);
    expect(ACHIEVEMENT_BY_ID.size).toBe(ACHIEVEMENT_CATALOG.length);
    expect(ALL_PLAYABLE_GAME_SLUGS.length).toBe(15);
    expect(DUPLICATE_COSMETIC_REFUND_BEANS).toBeGreaterThan(0);

    // 8 cross-game Café career milestones
    const cafeMilestones = ACHIEVEMENT_CATALOG.filter((a) => a.category === "cafe");
    expect(cafeMilestones.length).toBe(8);
    for (const m of cafeMilestones) {
      expect(m.gameSlug).toBeNull();
    }

    // Every single one of the 14 games has exactly 2 achievements (victory + signature feat)
    for (const slug of ALL_PLAYABLE_GAME_SLUGS) {
      const gameAchs = getAchievementsForGame(slug);
      expect(gameAchs.length).toBe(2);
      for (const a of gameAchs) {
        expect(a.category).toBe("game");
        expect(a.gameSlug).toBe(slug);
      }
    }
  });

  it("validates every achievement's Café Beans reward and linked cosmetic reference", () => {
    let cosmeticRewardsCount = 0;

    for (const ach of ACHIEVEMENT_CATALOG) {
      expect(ach.id.trim()).toBe(ach.id);
      expect(ach.title.trim().length).toBeGreaterThan(1);
      expect(ach.description.trim().length).toBeGreaterThan(5);
      expect(Number.isInteger(ach.rewardBeans)).toBe(true);
      expect(ach.rewardBeans).toBeGreaterThanOrEqual(40);
      expect(ach.targetValue).toBeGreaterThanOrEqual(1);
      expect(getAchievementById(ach.id)).toEqual(ach);

      if (ach.rewardCosmeticId) {
        cosmeticRewardsCount += 1;
        const cosmetic = COSMETIC_BY_ID.get(ach.rewardCosmeticId);
        expect(cosmetic).toBeDefined();
        expect(cosmetic?.isStarter).toBe(false);
      }
    }

    expect(cosmeticRewardsCount).toBe(6);
  });
});
