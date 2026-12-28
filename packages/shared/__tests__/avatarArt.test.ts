import { describe, expect, it } from "vitest";
import {
  ACCESSORIES, BOTTOM_STYLES, DEFAULT_AVATAR_CONFIG, HAIR_STYLES,
  SHOE_STYLES, TOP_STYLES, type AvatarConfig,
} from "../src/avatar.js";
import { avatarArt } from "../src/avatarArt.js";
import { EMOTE_LIST } from "../src/events.js";
import { GAME_STAMPS } from "../src/gameMarks.js";

const base: AvatarConfig = { ...DEFAULT_AVATAR_CONFIG, accessory: "none" };

describe("shared character artwork", () => {
  it("gives every wardrobe style a distinct drawing with the same colours", () => {
    const choices = { hairStyle: HAIR_STYLES, topStyle: TOP_STYLES, bottomStyle: BOTTOM_STYLES,
      shoeStyle: SHOE_STYLES, accessory: ACCESSORIES };
    for (const [field, styles] of Object.entries(choices)) {
      const drawings = styles.map(({ id }) => {
        const art = avatarArt({ ...base, [field]: id });
        return JSON.stringify(Object.values(art).flat().map(({ d }) => d));
      });
      expect(new Set(drawings).size, field).toBe(styles.length);
    }
  });

  it("blinks only on the visible face and keeps the feet and arms still", () => {
    for (const view of ["front", "side", "back"] as const) {
      const { doll: open, ...body } = avatarArt(base, view);
      const { doll: closed, ...blinkingBody } = avatarArt(base, view, true);
      expect(blinkingBody).toEqual(body);
      if (view === "back") expect(closed).toEqual(open);
      else expect(closed).not.toEqual(open);
    }
  });

  it("shows every reaction on visible faces only", () => {
    for (const { id } of EMOTE_LIST) {
      for (const view of ["front", "side", "back"] as const) {
        const neutral = avatarArt(base, view).doll;
        const reacting = avatarArt(base, view, false, "", id).doll;
        if (view === "back") expect(reacting, id).toEqual(neutral);
        else expect(reacting, id).not.toEqual(neutral);
      }
    }
  });

  it("keeps white result labels legible on every game ink", () => {
    for (const [slug, { ink }] of Object.entries(GAME_STAMPS)) {
      expect(ink, slug).toMatch(/^#[a-f0-9]{6}$/i);
      const [r, g, b] = [1, 3, 5].map(offset => {
        const value = parseInt(ink.slice(offset, offset + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      expect(1.05 / (luminance + 0.05), slug).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses the selected box colour and hides the box from behind", () => {
    for (const [slug, mark] of Object.entries(GAME_STAMPS)) {
      const front = avatarArt(base, "front", false, slug);
      expect(front.doll.some(layer => layer.fill === mark.ink), slug).toBe(true);
      expect(avatarArt(base, "back", false, slug)).toEqual(avatarArt(base, "back"));
    }
  });
});
