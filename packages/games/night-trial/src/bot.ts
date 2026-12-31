import { NIGHT_TRIAL_ROLES } from "./roles.js";
import type {
  NightTrialAction,
  NightTrialPlayer,
  NightTrialState,
  VerdictChoice,
} from "./types.js";

function deterministicIndex(seed: number, salt: number, length: number): number {
  if (length <= 1) return 0;
  const mixed = Math.abs((seed * 1664525 + salt * 1013904223) | 0);
  return mixed % length;
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Inspects a bot's own private feedback & revealed casebooks to identify
 * players it personally knows are suspicious or cleared.
 */
function analyzeBotKnowledge(state: NightTrialState, bot: NightTrialPlayer) {
  const knownSuspects = new Set<string>();
  const knownCleared = new Set<string>();

  for (const fb of bot.nightFeedback) {
    for (const p of state.players) {
      if (!p.alive || p.userId === bot.userId) continue;
      if (fb.text.includes(p.displayName)) {
        if (fb.text.includes("SUSPICIOUS") || fb.text.includes("LONE WOLF")) {
          knownSuspects.add(p.userId);
        } else if (fb.text.includes("Seems Innocent") || fb.text.includes("saved their life")) {
          knownCleared.add(p.userId);
        }
      }
    }
  }

  for (const p of state.players) {
    if (p.alive && p.mayorRevealed) {
      knownCleared.add(p.userId);
    }
  }

  return { knownSuspects, knownCleared };
}

export interface BotTurnPlan {
  actions: NightTrialAction[];
  /** Optional 1-line chat message the bot can share in square/syndicate/jail chat. */
  chatMessage?: { channel: "square" | "syndicate" | "jail"; text: string };
}

/**
 * Smart Practice & Substitute Bot AI for Night Trial.
 * Handles night targeting, Warden detention/banishing, realistic Casebook writing,
 * crisp 1-line Day clue sharing, Mayor reveals, accusations, and Trial verdicts.
 */
export function buildNightTrialBotPlan(
  state: NightTrialState,
  botId: string
): BotTurnPlan {
  const bot = state.players.find((p) => p.userId === botId);
  if (!bot || state.phase === "FINISHED") return { actions: [] };

  const salt = hashStr(botId) + state.dayNumber * 37 + state.log.length;
  const aliveOthers = state.players.filter((p) => p.alive && p.userId !== botId);
  const { knownSuspects, knownCleared } = analyzeBotKnowledge(state, bot);

  // Eliminated bot: if exiled Trickster with pending Haunt during NIGHT, pick a Guilty voter!
  if (!bot.alive) {
    if (state.phase === "NIGHT" && state.pendingHaunts[botId]?.length && !bot.nightTargetId) {
      const aliveCands = state.pendingHaunts[botId]!.filter((id) =>
        state.players.some((p) => p.userId === id && p.alive)
      );
      if (aliveCands.length > 0) {
        const pick = aliveCands[deterministicIndex(state.rngSeed, salt, aliveCands.length)]!;
        return { actions: [{ type: "SET_NIGHT_TARGET", targetUserId: pick }] };
      }
    }
    return { actions: [] };
  }

  // Fast-forward non-decision reveal phases cleanly
  if (
    state.phase === "ROLE_REVEAL" ||
    state.phase === "DAWN_REVEAL" ||
    state.phase === "EXILE_REVEAL"
  ) {
    return state.readyNextIds.includes(botId) ? { actions: [] } : { actions: [{ type: "READY_NEXT" }] };
  }

  // --- NIGHT PHASE ---
  if (state.phase === "NIGHT") {
    const actions: NightTrialAction[] = [];

    // Update Casebook with any suggested clue lines (or forge a plausible Town line if evil)
    const suggestedLines = bot.nightFeedback
      .map((f) => f.suggestedCasebookLine)
      .filter((l): l is string => Boolean(l));

    if (bot.faction === "town" && suggestedLines.length > bot.casebookLines.length) {
      actions.push({
        type: "UPDATE_CASEBOOK",
        lines: suggestedLines.slice(-10),
        customNote: `${NIGHT_TRIAL_ROLES[bot.role].name} notes`,
      });
    } else if (
      (bot.faction === "syndicate" || bot.role === "lone_wolf") &&
      bot.casebookLines.length < state.dayNumber &&
      aliveOthers.length > 0
    ) {
      const fakeTarget =
        aliveOthers[deterministicIndex(state.rngSeed, salt + 11, aliveOthers.length)]!;
      const nextLines = [
        ...bot.casebookLines,
        `N${state.dayNumber}: Healed ${fakeTarget.displayName}`,
      ].slice(-10);
      actions.push({
        type: "UPDATE_CASEBOOK",
        lines: nextLines,
        customNote: "Healer notes",
      });
    }

    // If jailed tonight, bot cannot use normal night power; ready up after optional defense line
    if (state.jailedUserId === botId) {
      if (!state.readyNextIds.includes(botId)) {
        actions.push({ type: "READY_NEXT" });
      }
      return {
        actions,
        chatMessage: {
          channel: "jail",
          text:
            bot.faction === "town"
              ? `I'm ${NIGHT_TRIAL_ROLES[bot.role].name} — please spare me, Warden!`
              : "I'm a Town Healer, I've been keeping people safe! Spare me!",
        },
      };
    }

    // Warden deciding Spare vs Banish
    if (bot.role === "warden") {
      if (state.jailerUserId === botId && state.jailedUserId) {
        const prisoner = state.players.find((p) => p.userId === state.jailedUserId);
        const shouldBanish =
          prisoner &&
          !bot.banishLocked &&
          bot.banishesLeft > 0 &&
          (knownSuspects.has(prisoner.userId) ||
            (state.dayNumber >= 2 && prisoner.faction !== "town" && deterministicIndex(state.rngSeed, salt, 10) < 6));
        actions.push({
          type: "SET_NIGHT_TARGET",
          targetUserId: prisoner?.userId ?? null,
          subAction: shouldBanish ? "banish" : "spare",
        });
      }
      if (!state.readyNextIds.includes(botId)) actions.push({ type: "READY_NEXT" });
      return { actions };
    }

    const meta = NIGHT_TRIAL_ROLES[bot.role];
    if (meta.hasNightTarget && !bot.nightTargetId && aliveOthers.length > 0) {
      let pool = aliveOthers;

      if (bot.faction === "syndicate") {
        const nonSyndicate = aliveOthers.filter((p) => p.faction !== "syndicate");
        // Prioritize revealed Mayor or known Town
        const mayor = nonSyndicate.find((p) => p.mayorRevealed);
        pool = mayor ? [mayor] : nonSyndicate;
      } else if (bot.role === "healer" || bot.role === "bodyguard") {
        const mayor = aliveOthers.find((p) => p.mayorRevealed && bot.role === "bodyguard");
        const cleared = aliveOthers.filter((p) => knownCleared.has(p.userId) && !(bot.role === "healer" && p.mayorRevealed));
        const healable = aliveOthers.filter((p) => !(bot.role === "healer" && p.mayorRevealed));
        pool = mayor ? [mayor] : cleared.length > 0 ? cleared : healable;
      } else if (bot.role === "inspector" || bot.role === "tracker") {
        const unchecked = aliveOthers.filter(
          (p) => !knownSuspects.has(p.userId) && !knownCleared.has(p.userId)
        );
        pool = unchecked.length > 0 ? unchecked : aliveOthers;
      } else if (bot.role === "distractor") {
        const suspects = aliveOthers.filter((p) => knownSuspects.has(p.userId));
        pool = suspects.length > 0 ? suspects : aliveOthers;
      }

      if (pool.length > 0) {
        const target = pool[deterministicIndex(state.rngSeed, salt + 3, pool.length)]!;
        const subAction =
          bot.role === "framer"
            ? deterministicIndex(state.rngSeed, salt + 5, 2) === 0
              ? "frame"
              : "hush"
            : undefined;
        actions.push({
          type: "SET_NIGHT_TARGET",
          targetUserId: target.userId,
          subAction,
        });
      }
    }

    if (!state.readyNextIds.includes(botId)) {
      actions.push({ type: "READY_NEXT" });
    }
    return { actions };
  }

  // --- DISCUSSION PHASE ---
  if (state.phase === "DISCUSSION") {
    const actions: NightTrialAction[] = [];
    let chatMessage: BotTurnPlan["chatMessage"] | undefined;

    // Warden chooses detainee for tonight
    if (bot.role === "warden" && !bot.dayDetainTargetId && aliveOthers.length > 0) {
      const suspects = aliveOthers.filter((p) => knownSuspects.has(p.userId));
      const pool = suspects.length > 0 ? suspects : aliveOthers;
      const target = pool[deterministicIndex(state.rngSeed, salt + 7, pool.length)]!;
      actions.push({ type: "WARDEN_SELECT_DETAINEE", targetUserId: target.userId });
    }

    // Mayor reveals on Day 2+ when stakes rise
    if (bot.role === "mayor" && !bot.mayorRevealed && (state.dayNumber >= 2 || aliveOthers.length <= 5)) {
      actions.push({ type: "MAYOR_REVEAL" });
    }

    // Share one crisp, natural deduction line if not hushed
    const isHushed = bot.hushedUntilEndOfDay === state.dayNumber;
    if (!isHushed && !state.readyNextIds.includes(botId)) {
      const latestClue = [...bot.nightFeedback]
        .reverse()
        .find((f) => f.night === state.dayNumber - 1 && f.suggestedCasebookLine);

      if (bot.faction === "town" && latestClue?.suggestedCasebookLine) {
        chatMessage = {
          channel: "square",
          text: `${NIGHT_TRIAL_ROLES[bot.role].emoji} ${latestClue.suggestedCasebookLine}`,
        };
      } else if (bot.role === "trickster" && aliveOthers.length > 0) {
        const randomTarget = aliveOthers[deterministicIndex(state.rngSeed, salt + 19, aliveOthers.length)]!;
        chatMessage = {
          channel: "square",
          text: `Trust me, ${randomTarget.displayName} is totally suspicious... wait, don't ask my role!`,
        };
      }
    }

    if (!state.readyNextIds.includes(botId)) {
      actions.push({ type: "READY_NEXT" });
    }
    return { actions, chatMessage };
  }

  // --- VOTING PHASE ---
  if (state.phase === "VOTING") {
    if (state.accusationVotes[botId]) return { actions: [] };

    let candidates = aliveOthers;
    if (bot.faction === "syndicate") {
      candidates = aliveOthers.filter((p) => p.faction !== "syndicate");
    } else if (bot.faction === "town") {
      const suspects = aliveOthers.filter((p) => knownSuspects.has(p.userId));
      const nonCleared = aliveOthers.filter((p) => !knownCleared.has(p.userId));
      candidates = suspects.length > 0 ? suspects : nonCleared.length > 0 ? nonCleared : aliveOthers;
    }

    // Follow existing momentum if someone already has accusation votes!
    const existingCounts = new Map<string, number>();
    for (const targetId of Object.values(state.accusationVotes)) {
      if (candidates.some((c) => c.userId === targetId)) {
        existingCounts.set(targetId, (existingCounts.get(targetId) ?? 0) + 1);
      }
    }
    let chosen: NightTrialPlayer | undefined;
    let bestVotes = 0;
    for (const c of candidates) {
      const v = existingCounts.get(c.userId) ?? 0;
      if (v > bestVotes) {
        bestVotes = v;
        chosen = c;
      }
    }

    if (!chosen && candidates.length > 0) {
      chosen = candidates[deterministicIndex(state.rngSeed, salt + 23, candidates.length)];
    }

    if (chosen) {
      return { actions: [{ type: "ACCUSE_VOTE", targetUserId: chosen.userId }] };
    }
    return { actions: [] };
  }

  // --- TRIAL DEFENSE / LAST WORDS ---
  if (state.phase === "TRIAL_DEFENSE" || state.phase === "LAST_WORDS") {
    if (state.activeTrial?.accusedId === botId && !state.readyNextIds.includes(botId)) {
      const isHushed = bot.hushedUntilEndOfDay === state.dayNumber;
      const line = isHushed
        ? "..."
        : bot.role === "trickster"
          ? "Go ahead and vote Guilty, see what happens!"
          : bot.faction === "town"
            ? `I'm ${NIGHT_TRIAL_ROLES[bot.role].name}! ${bot.casebookLines.slice(-2).join(" | ") || "Check my notes!"}`
            : "I'm a Town Healer — you're exiling the wrong person!";
      return {
        actions: [{ type: "READY_NEXT" }],
        chatMessage: { channel: "square", text: line },
      };
    }
    return { actions: [] };
  }

  // --- JUDGEMENT PHASE ---
  if (state.phase === "JUDGEMENT" && state.activeTrial) {
    if (state.activeTrial.accusedId === botId) return { actions: [] };
    if (state.activeTrial.verdicts[botId]) return { actions: [] };

    const accused = state.players.find((p) => p.userId === state.activeTrial!.accusedId);
    let verdict: VerdictChoice = "guilty";

    if (!accused) {
      verdict = "abstain";
    } else if (accused.mayorRevealed && bot.faction === "town") {
      verdict = "innocent";
    } else if (bot.faction === "syndicate" && accused.faction === "syndicate") {
      verdict = "innocent";
    } else if (bot.faction === "town" && knownCleared.has(accused.userId)) {
      verdict = "innocent";
    } else if (bot.faction === "town" && knownSuspects.has(accused.userId)) {
      verdict = "guilty";
    } else {
      const roll = deterministicIndex(state.rngSeed, salt + 31, 10);
      verdict = roll < 6 ? "guilty" : roll < 9 ? "innocent" : "abstain";
    }

    return { actions: [{ type: "CAST_VERDICT", verdict }] };
  }

  return { actions: [] };
}
