import { describe, expect, it } from "vitest";
import {
  censorChatMessage,
  containsSevereSlur,
  normalizeForModeration,
  validateDisplayName,
  validateSafeText,
} from "../src/moderation.js";

describe("Moderation — Normalization & Evasion Defeat", () => {
  it("normalizes diacritics, zero-width chars, Cyrillic/Greek confusables, leetspeak, and repeats", () => {
    expect(normalizeForModeration("F\u00FCck")).toBe("fuck");
    expect(normalizeForModeration("f\u200Bu\u200Cc\uFEFFk")).toBe("fuck");
    expect(normalizeForModeration("fu\u0441k")).toBe("fuck"); // Cyrillic с
    expect(normalizeForModeration("\u039D\u0456gg\u0435r")).toBe("nigger"); // Greek Ν + Cyrillic і, е
    expect(normalizeForModeration("F4gg0t")).toBe("faggot");
    expect(normalizeForModeration("Phuck")).toBe("fuck");
    expect(normalizeForModeration("a$$h0l3")).toBe("asshole");
    expect(normalizeForModeration("fuuuuuuuuck")).toBe("fuuck");
    expect(normalizeForModeration("shiiiiiiit")).toBe("shiit");
    expect(normalizeForModeration("7357")).toBe("test");
  });
});

describe("Moderation — Severe Slurs & Hate Speech (Zero Tolerance)", () => {
  const severeSamples = [
    "nigger",
    "nigga",
    "N1gg3r",
    "n.i.g.g.e.r",
    "n_i_g_g_a",
    "n i g g e r",
    "n - i - g - g - e - r",
    "n\u200Big\u200Bger",
    "\u039D\u0456gg\u0435r",
    "niiiiggggeeer",
    "n i g",
    "faggot",
    "f4gg0t",
    "f@ggot",
    "f.a.g.g.o.t",
    "f a g",
    "kike",
    "k1ke",
    "chink",
    "ch1nk",
    "spic",
    "sp1c",
    "wetback",
    "coon",
    "gook",
    "paki",
    "dyke",
    "tranny",
    "tr4nny",
    "retard",
    "r3t4rd",
    "retarded",
    "nazi",
    "naz!",
    "hitler",
    "heil hitler",
    "kkk",
    "k k k",
    "1488",
    "kill yourself",
    "kys",
    "pedophile",
    "childporn",
  ];

  it("detects every severe slur and evasion via containsSevereSlur", () => {
    for (const sample of severeSamples) {
      expect(containsSevereSlur(sample), `expected severe slur match for "${sample}"`).toBe(true);
    }
  });

  it("blocks every severe slur in chat without leaking the message", () => {
    for (const sample of severeSamples) {
      const res = censorChatMessage(`hey ${sample} player`);
      expect(res.blocked, `expected blocked=true for "${sample}"`).toBe(true);
      expect(res.censored, `expected empty censored text for "${sample}"`).toBe("");
      expect(res.reason).toBeTruthy();
    }
  });

  it("rejects severe slurs in display names and safe text", () => {
    for (const name of ["N1gg3rKing", "F4gg0t99", "K1keHater", "HitlerFan", "R3tardBoy", "NaziBoss"]) {
      const nameRes = validateDisplayName(name);
      expect(nameRes.ok, `expected display name "${name}" rejected`).toBe(false);
      expect(nameRes.reason).toMatch(/hate speech|slurs/i);

      const bioRes = validateSafeText(`My bio has ${name}`, "Bio");
      expect(bioRes.ok, `expected bio with "${name}" rejected`).toBe(false);
      expect(bioRes.reason).toContain("Bio");
    }
  });
});

describe("Moderation — Sexual / NSFW / Explicit Content", () => {
  const sexualNames = [
    "PornStar99",
    "P0rnKing",
    "BigDick69",
    "HotPussy",
    "AnalQueen",
    "An41Master",
    "CumLord",
    "CockMaster",
    "TittyKing",
    "BlowjobPro",
    "B1owjob99",
    "DildoLover",
    "MilfHunter",
    "SexyBabe",
    "HornyBoy",
    "HentaiGod",
    "ButtPlug99",
    "SemenDemon",
    "Rapist99",
    "SlutQueen",
    "S1utty99",
    "WhoreBag",
    "VaginaMan",
    "PenisBoy",
    "ClitMaster",
    "C1it99",
    "Orgasm69",
    "OnlyFansGirl",
    "XXXBabe",
    "BigTits",
    "DickHead",
    "p.o.r.n",
  ];

  it("strictly rejects sexual and explicit display names, bios, and café names", () => {
    for (const name of sexualNames) {
      const nameRes = validateDisplayName(name);
      expect(nameRes.ok, `expected sexual display name "${name}" rejected`).toBe(false);

      const cafeRes = validateSafeText(`${name} Lounge`, "Café name");
      expect(cafeRes.ok, `expected café name "${name} Lounge" rejected`).toBe(false);
    }
  });

  it("censors sexual terms in chat with asterisks without hard-blocking", () => {
    const res = censorChatMessage("Stop talking about porn and horny stuff!");
    expect(res.blocked).toBe(false);
    expect(res.wasCensored).toBe(true);
    expect(res.censored).toBe("Stop talking about **** and ***** stuff!");
  });
});

describe("Moderation — Profanity & Vulgar Insults", () => {
  const profaneNames = [
    "FuckYou",
    "Fuuuuck",
    "PhuckOff",
    "P.h.u.c.k",
    "F.u.c.k",
    "S_h_i_t",
    "Sh1tHead",
    "Shiiiit",
    "B!tchBoy",
    "AssHole99",
    "A$$h0le",
    "A55ho1e",
    "CuntFace",
    "Bastard99",
    "DumbAss",
    "JackAss",
    "BullShit",
    "Wanker99",
    "TwatFace",
    "PissOff",
    "MotherFucker",
    "CrapFace",
    "TurdMan",
  ];

  it("rejects profanity in display names and bios", () => {
    for (const name of profaneNames) {
      const res = validateDisplayName(name);
      expect(res.ok, `expected profane display name "${name}" rejected`).toBe(false);
    }
    const bioRes = validateSafeText("What a bullshit bio", "Bio");
    expect(bioRes.ok).toBe(false);
  });

  it("censors profanity in chat matching word length and preserving punctuation", () => {
    const basic = censorChatMessage("What the fuck is this shit!");
    expect(basic.blocked).toBe(false);
    expect(basic.wasCensored).toBe(true);
    expect(basic.censored).toBe("What the **** is this ****!");

    const leet = censorChatMessage("Total bullsh1t and b!tch moves, a$$!");
    expect(leet.blocked).toBe(false);
    expect(leet.wasCensored).toBe(true);
    expect(leet.censored).toBe("Total ******** and ***** moves, ***!");

    const sep = censorChatMessage("Hey f.u.c.k and s_h_i_t and fuuuuck");
    expect(sep.blocked).toBe(false);
    expect(sep.wasCensored).toBe(true);
    expect(sep.censored).toBe("Hey ******* and ******* and *******");

    const spaced = censorChatMessage("Hey f u c k you and sh it!");
    expect(spaced.blocked).toBe(false);
    expect(spaced.wasCensored).toBe(true);
    expect(spaced.censored).not.toMatch(/f u c k|sh it/i);
    expect(spaced.censored).toContain("****");
  });
});

describe("Moderation — Innocent Word Allowlist & False-Positive Protection", () => {
  const innocentWords = [
    "class",
    "pass",
    "grass",
    "grape",
    "night",
    "knight",
    "assassin",
    "assistant",
    "cocktail",
    "button",
    "title",
    "spice",
    "shell",
    "dish",
    "skill",
    "skillet",
    "harbor",
    "scunthorpe",
    "hello",
    "document",
    "peacock",
    "therapist",
    "snicker",
    "classic",
    "compass",
    "basement",
    "saturday",
    "scrap",
    "crape",
    "count",
    "country",
    "dickens",
    "hoover",
    "analysis",
    "canal",
    // Extra cozy café & Scunthorpe-problem words
    "shiitake",
    "muffin",
    "tart",
    "cracker",
    "butterscotch",
    "casserole",
    "cockpit",
    "raccoon",
    "tycoon",
    "balloon",
    "afternoon",
    "japan",
    "pakistan",
    "nigeria",
    "montenegro",
    "ashkenazi",
    "sussex",
    "essex",
    "unisex",
    "parse",
    "coarse",
    "arsenal",
    "rehearse",
    "swanky",
    "bismuth",
    "sclerotic",
    "horseshoe",
    "milford",
    "lollipop",
    "torpedo",
    "fukushima",
    "okkk",
  ];

  it("allows every innocent word in display names, safe text, slur checks, and chat", () => {
    for (const word of innocentWords) {
      expect(containsSevereSlur(word), `false positive slur on "${word}"`).toBe(false);

      const nameRes = validateDisplayName(word);
      expect(nameRes.ok, `false positive displayName on "${word}": ${nameRes.reason}`).toBe(true);

      const textRes = validateSafeText(`Cozy ${word} club`, "Bio");
      expect(textRes.ok, `false positive safeText on "${word}": ${textRes.reason}`).toBe(true);

      const chatRes = censorChatMessage(`Hello! Let's play ${word} tonight.`);
      expect(chatRes.blocked, `false positive chat block on "${word}"`).toBe(false);
      expect(chatRes.wasCensored, `false positive chat censor on "${word}"`).toBe(false);
      expect(chatRes.censored).toBe(`Hello! Let's play ${word} tonight.`);
    }
  });

  it("allows innocent compound names and multi-word phrases across spaces", () => {
    const safeNames = [
      "NightKnight",
      "ClassyChef",
      "GrassHopper",
      "GrapeJuice",
      "AssassinCreed",
      "CocktailMaster",
      "ButtonMasher",
      "SpiceGirl",
      "Seashell",
      "SkilletMaster",
      "HarborWatch",
      "HelloWorld",
      "PeacockKing",
      "ClassicPlayer",
      "CompassRose",
      "SaturdayChef",
      "ScrapMetal",
      "CountryBoy",
      "CharlesDickens",
      "HooverDam",
      "CanalBoat",
      "ScunthorpeFC",
      "SnickerDoodle",
      "DocumentPro",
      "BasementGamer",
      "AssistantChef",
      "TitleHolder",
      "DishWasher",
      "SkillIssue",
      "AnalysisPro",
      "CountDracula",
      "ShiitakeSoup",
      "Gold Mole",
      "Tile Town",
      "Cook Rush",
      "Chef Pass",
    ];
    for (const name of safeNames) {
      const res = validateDisplayName(name);
      expect(res.ok, `false positive compound name "${name}": ${res.reason}`).toBe(true);
    }

    const safeSentences = [
      "Push it to the limit and dish it out cleanly!",
      "Which ink did you use on that sketch?",
      "Welcome to Scunthorpe, pass the cocktail and skillet on Saturday night!",
      "Charles Dickens wrote classic stories in his basement near the canal.",
      "The therapist analyzed the document about the Peacock at Hoover Dam.",
      "Don't miss the shiitake mushroom tart and crackers!",
      "Hello! Good game, see you next round!",
    ];
    for (const sentence of safeSentences) {
      const res = censorChatMessage(sentence);
      expect(res.blocked, `false positive sentence block: "${sentence}"`).toBe(false);
      expect(res.wasCensored, `false positive sentence censor: "${sentence}" -> "${res.censored}"`).toBe(false);
      expect(res.censored).toBe(sentence);
    }
  });

  it("enforces display name length limits and allows empty bios in validateSafeText", () => {
    expect(validateDisplayName("a").ok).toBe(false);
    expect(validateDisplayName("   ").ok).toBe(false);
    expect(validateDisplayName("\u200B\u200B\u200B").ok).toBe(false);
    expect(validateDisplayName("A".repeat(25)).ok).toBe(false);
    expect(validateDisplayName("  Cozy   Chef  ")).toEqual({ ok: true, cleaned: "Cozy Chef" });
    expect(validateSafeText("", "Bio")).toEqual({ ok: true, cleaned: "" });
    expect(validateSafeText("   ", "Bio")).toEqual({ ok: true, cleaned: "" });
  });
});
