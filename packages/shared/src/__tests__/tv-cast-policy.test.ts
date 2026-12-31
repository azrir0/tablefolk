import { describe, expect, it } from "vitest";
import {
  TV_CAST_GAME_POLICIES,
  getTvCastPolicy,
  shouldUsePhoneController,
} from "../tvCastPolicy.js";

const CONTROLLER_SLUGS = [
  "skillet-rush",
  "crowd-hunt",
  "bistro-pass",
  "sketch-relay",
  "chroma-flip",
  "gilded-deeds",
  "lantern-watch",
  "night-trial",
  "velvet-masque",
  "dawnspire",
  "grand-promenade",
] as const;

const SHARED_BOARD_SLUGS = [
  "hearthvale",
  "harborreach",
  "treasure-trails",
  "sunstone-guild",
] as const;

describe("TV Cast Game Policy Registry", () => {
  it("classifies all 10 Jackbox/AirConsole games as board-free phone controllers", () => {
    for (const slug of CONTROLLER_SLUGS) {
      const policy = TV_CAST_GAME_POLICIES[slug];
      expect(policy, `missing policy for ${slug}`).toBeDefined();
      expect(shouldUsePhoneController(slug)).toBe(true);
      expect(policy!.hideBoardOnPhoneController).toBe(true);
      expect(policy!.category).not.toBe("shared-board");
      expect(policy!.tvSummary.length).toBeGreaterThan(10);
      expect(policy!.phoneSummary.length).toBeGreaterThan(10);
    }
  });

  it("classifies all 4 spatial/cost strategy games as shared-board", () => {
    for (const slug of SHARED_BOARD_SLUGS) {
      const policy = TV_CAST_GAME_POLICIES[slug];
      expect(policy, `missing policy for ${slug}`).toBeDefined();
      expect(shouldUsePhoneController(slug)).toBe(false);
      expect(policy!.hideBoardOnPhoneController).toBe(false);
      expect(policy!.category).toBe("shared-board");
      expect(policy!.badgeLabel).toBe("Shared Board");
    }
  });

  it("safely defaults unknown future game slugs to shared-board until classified", () => {
    const fallback = getTvCastPolicy("future-unclassified-game");
    expect(fallback.category).toBe("shared-board");
    expect(fallback.hideBoardOnPhoneController).toBe(false);
  });
});
