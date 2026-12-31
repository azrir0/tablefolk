import { shuffleDeterministic } from "@tablefolk/game-engine";
import type {
  NightTrialFaction,
  NightTrialMode,
  NightTrialRoleId,
  NightTrialRoleMeta,
} from "./types.js";

export const NIGHT_TRIAL_ROLES: Readonly<Record<NightTrialRoleId, NightTrialRoleMeta>> = {
  // --- TOWN (7) ---
  inspector: {
    id: "inspector",
    name: "Inspector",
    faction: "town",
    emoji: "🔍",
    shortTag: "Town Investigative",
    summary: "Check one townsfolk each night to learn whether they seem Suspicious or Innocent.",
    abilityHint: "Pick a suspect tonight to inspect their alignment (Boss reads Innocent; Framer can spoof Suspicious).",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: true,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: false,
  },
  tracker: {
    id: "tracker",
    name: "Tracker",
    faction: "town",
    emoji: "🦉",
    shortTag: "Town Investigative",
    summary: "Watch one player's doorstep each night to spot everyone who visits them.",
    abilityHint: "Watch a player tonight to learn every visitor who called on them.",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: true,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: false,
  },
  healer: {
    id: "healer",
    name: "Healer",
    faction: "town",
    emoji: "🩹",
    shortTag: "Town Protective",
    summary: "Protect one player each night from a basic ambush. You may self-heal once per match.",
    abilityHint: "Choose someone to heal tonight (1 self-heal allowed all game; cannot heal a revealed Mayor).",
    hasNightTarget: true,
    canSelfTarget: true,
    canTargetAllies: true,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: false,
  },
  bodyguard: {
    id: "bodyguard",
    name: "Bodyguard",
    faction: "town",
    emoji: "🛡️",
    shortTag: "Town Protective",
    summary: "Guard one player each night. If they are ambushed, you intercept and knock out the attacker too.",
    abilityHint: "Stand guard outside a target's door tonight to intercept any attacker.",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: true,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: false,
  },
  warden: {
    id: "warden",
    name: "Warden",
    faction: "town",
    emoji: "🗝️",
    shortTag: "Town Power",
    summary: "Pick someone during the Day to detain at Night for private chat, blocking and shielding them—with 2 Banish charges.",
    abilityHint: "During Day, select a detainee. At Night, chat privately and choose Spare or Banish (banishing Town locks future charges!).",
    hasNightTarget: false, // Uses dayDetainTargetId + nightSubAction ("banish"|"spare")
    canSelfTarget: false,
    canTargetAllies: true,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: true,
  },
  distractor: {
    id: "distractor",
    name: "Distractor",
    faction: "town",
    emoji: "☕",
    shortTag: "Town Support",
    summary: "Invite one player for late-night tea, roleblocking their night action.",
    abilityHint: "Pick someone to occupy tonight so their night ability fizzles (careful around a Lone Wolf!).",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: true,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: true,
  },
  mayor: {
    id: "mayor",
    name: "Mayor",
    faction: "town",
    emoji: "🏛️",
    shortTag: "Town Power",
    summary: "Reveal yourself during any Day phase to triple your vote weight (3×) on accusations and verdicts.",
    abilityHint: "Click Reveal as Mayor during Day or Voting to command 3× votes (Healers can no longer heal you once revealed).",
    hasNightTarget: false,
    canSelfTarget: false,
    canTargetAllies: false,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: true,
  },

  // --- SYNDICATE (3) ---
  boss: {
    id: "boss",
    name: "Syndicate Boss",
    faction: "syndicate",
    emoji: "🎩",
    shortTag: "Syndicate Leader",
    summary: "Command the Syndicate's nightly ambush. Has Basic night defense and reads Innocent to Inspectors.",
    abilityHint: "Choose a Townfolk to ambush tonight. Your Enforcer carries out your order while alive.",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: false,
    baseDefense: 1,
    suspiciousToInspector: false,
    roleblockImmune: false,
  },
  enforcer: {
    id: "enforcer",
    name: "Enforcer",
    faction: "syndicate",
    emoji: "🕶️",
    shortTag: "Syndicate Striker",
    summary: "Carry out the Boss's nightly ambush—or choose your own target if the Boss is absent. Promotes to Boss if the Boss falls.",
    abilityHint: "Coordinate with your Syndicate at Night and vote on a target to knock out.",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: false,
    baseDefense: 0,
    suspiciousToInspector: true,
    roleblockImmune: false,
  },
  framer: {
    id: "framer",
    name: "Framer",
    faction: "syndicate",
    emoji: "🎭",
    shortTag: "Syndicate Deception",
    summary: "Choose to either Frame a target (reads Suspicious tonight) OR Hush them (silenced next Day).",
    abilityHint: "Pick a non-Syndicate target and choose Frame (spoofs Inspector) or Hush (mutes them tomorrow).",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: false,
    baseDefense: 0,
    suspiciousToInspector: true,
    roleblockImmune: false,
  },

  // --- NEUTRALS (2) ---
  trickster: {
    id: "trickster",
    name: "Trickster",
    faction: "neutral",
    emoji: "🃏",
    shortTag: "Neutral Chaos",
    summary: "Trick the Town into exiling you by Trial vote! If exiled, you win immediately and haunt one Guilty voter that night.",
    abilityHint: "Act suspicious enough to get voted Guilty on the Trial stand—without getting knocked out at night!",
    hasNightTarget: false, // Gains haunt selection ONLY after being exiled
    canSelfTarget: false,
    canTargetAllies: false,
    baseDefense: 0,
    suspiciousToInspector: false,
    roleblockImmune: true,
  },
  lone_wolf: {
    id: "lone_wolf",
    name: "Lone Wolf",
    faction: "neutral",
    emoji: "🐺",
    shortTag: "Neutral Solo",
    summary: "Hunt independently each night with Basic Defense. Counter-strikes any Distractor who tries to block you. Win as last standing!",
    abilityHint: "Eliminate one target each night. You survive basic attacks and strike back if roleblocked.",
    hasNightTarget: true,
    canSelfTarget: false,
    canTargetAllies: false,
    baseDefense: 1,
    suspiciousToInspector: true,
    roleblockImmune: true,
  },
};

export const NIGHT_TRIAL_QUICK_LINES = [
  "Posting my Casebook now!",
  "I claim Inspector — check my notes.",
  "I claim Healer — I protected tonight.",
  "I claim Tracker — I spotted a visitor!",
  "I was distracted last night!",
  "I was hushed yesterday!",
  "That claim doesn't add up — vote them up!",
  "Careful, they might be the Trickster!",
  "Let's hear their defense on the stand.",
  "Good match everyone!",
] as const;

export const FAKE_CLAIM_PRESETS: ReadonlyArray<{
  roleLabel: string;
  template: (night: number, targetName: string) => string;
}> = [
  { roleLabel: "Inspector (Clean)", template: (n, t) => `N${n}: Inspected ${t} — Innocent` },
  { roleLabel: "Inspector (Suspect)", template: (n, t) => `N${n}: Inspected ${t} — SUSPICIOUS!` },
  { roleLabel: "Healer", template: (n, t) => `N${n}: Healed ${t}` },
  { roleLabel: "Tracker (Quiet)", template: (n, t) => `N${n}: Watched ${t} — no visitors` },
  { roleLabel: "Bodyguard", template: (n, t) => `N${n}: Guarded ${t}` },
  { roleLabel: "Distractor", template: (n, t) => `N${n}: Distracted ${t}` },
];

/**
 * Builds a balanced, deterministic role list for any player count from 5 to 16
 * in either Classic Trial (Town vs Syndicate + Trickster) or Chaos Square
 * (adds Lone Wolf, Warden, Framer & Mayor for full Town-of-Salem depth).
 */
export function buildNightTrialRoleDeck(
  playerCount: number,
  mode: NightTrialMode,
  rngSeed: number
): { roles: NightTrialRoleId[]; nextSeed: number } {
  const n = Math.min(16, Math.max(5, Math.floor(playerCount)));
  const effectiveMode: NightTrialMode = n <= 5 ? "classic" : mode;
  const roles: NightTrialRoleId[] = [];

  if (effectiveMode === "classic") {
    // Syndicate scaling: 1 for 5p, 2 for 6-9p, 3 for 10-13p, 4 for 14-16p
    const syndicateCount = n === 5 ? 1 : n <= 9 ? 2 : n <= 13 ? 3 : 4;
    const neutralCount = n >= 7 ? 1 : 0;
    const townCount = n - syndicateCount - neutralCount;

    // Syndicate core
    roles.push("boss");
    if (syndicateCount >= 2) roles.push("enforcer");
    if (syndicateCount >= 3) roles.push("framer");
    if (syndicateCount >= 4) roles.push("enforcer");

    // Neutral
    if (neutralCount >= 1) roles.push("trickster");

    // Town core (always includes investigative + protective!)
    const townPool: NightTrialRoleId[] = [
      "inspector",
      "healer",
      "tracker",
      "distractor",
      "bodyguard",
      "mayor",
      "warden",
      "inspector",
      "healer",
      "tracker",
      "bodyguard",
    ];
    for (let i = 0; i < townCount; i++) {
      roles.push(townPool[i % townPool.length]!);
    }
  } else {
    // Chaos Square (6..16p): Town + Syndicate + Lone Wolf (+ Trickster at 8p+)
    const syndicateCount = n <= 8 ? 2 : n <= 12 ? 3 : 4;
    const hasTrickster = n >= 8;
    const neutralCount = 1 + (hasTrickster ? 1 : 0); // Lone Wolf + optional Trickster
    const townCount = Math.max(3, n - syndicateCount - neutralCount);

    roles.push("boss");
    if (syndicateCount >= 2) roles.push("enforcer");
    if (syndicateCount >= 3) roles.push("framer");
    if (syndicateCount >= 4) roles.push("framer");

    roles.push("lone_wolf");
    if (hasTrickster) roles.push("trickster");

    const chaosTownPool: NightTrialRoleId[] = [
      "warden",
      "inspector",
      "healer",
      "tracker",
      "bodyguard",
      "distractor",
      "mayor",
      "inspector",
      "healer",
      "tracker",
    ];
    for (let i = 0; i < townCount; i++) {
      roles.push(chaosTownPool[i % chaosTownPool.length]!);
    }
  }

  const trimmed = roles.slice(0, n);
  const { shuffled, nextSeed } = shuffleDeterministic(trimmed, rngSeed);
  return { roles: shuffled, nextSeed };
}

export function summarizeRoleDeck(
  roles: readonly NightTrialRoleId[]
): Array<{ label: string; faction: NightTrialFaction; count: number }> {
  const counts = new Map<string, { label: string; faction: NightTrialFaction; count: number }>();
  for (const r of roles) {
    const meta = NIGHT_TRIAL_ROLES[r];
    const key = meta.id;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { label: `${meta.emoji} ${meta.name}`, faction: meta.faction, count: 1 });
    }
  }

  const factionRank: Record<NightTrialFaction, number> = {
    town: 0,
    syndicate: 1,
    neutral: 2,
  };

  return Array.from(counts.values()).sort(
    (a, b) => factionRank[a.faction] - factionRank[b.faction] || b.count - a.count
  );
}
