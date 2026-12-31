import type {
  ActionValidationResult,
  GameModule,
  GamePlayerSeed,
  GameResultSummary,
} from "@tablefolk/game-engine";
import { nextRandom } from "@tablefolk/game-engine";
import { censorChatMessage, type AvatarConfig } from "@tablefolk/shared";
import {
  NIGHT_TRIAL_ROLES,
  buildNightTrialRoleDeck,
  summarizeRoleDeck,
} from "./roles.js";
import type {
  DawnEliminationRecord,
  EliminationReason,
  NightFeedbackItem,
  NightTrialAction,
  NightTrialConfig,
  NightTrialDisplayState,
  NightTrialEvent,
  NightTrialFaction,
  NightTrialPlayer,
  NightTrialPrivateState,
  NightTrialPublicState,
  NightTrialRoleId,
  NightTrialState,
  VerdictChoice,
} from "./types.js";

export type NightTrialPlayerInit = GamePlayerSeed & {
  avatarConfig?: AvatarConfig;
};

const MAX_TRIALS_PER_DAY = 2;
const MAX_DAYS_STALEMATE = 10;

export function getPhaseDurationSec(
  phase: NightTrialState["phase"],
  config: NightTrialConfig
): number {
  switch (phase) {
    case "ROLE_REVEAL":
      return 5;
    case "NIGHT":
      return Math.min(45, Math.max(18, config.nightSeconds || 28));
    case "DAWN_REVEAL":
      return 7;
    case "DISCUSSION":
      return Math.min(55, Math.max(18, config.discussionSeconds || 30));
    case "VOTING":
      return 28;
    case "TRIAL_DEFENSE":
      return 18;
    case "JUDGEMENT":
      return 15;
    case "LAST_WORDS":
      return 6;
    case "EXILE_REVEAL":
      return 7;
    case "FINISHED":
      return 0;
  }
}

function cloneState(state: NightTrialState): NightTrialState {
  return structuredClone(state);
}

function addLog(
  state: NightTrialState,
  text: string,
  tone: NightTrialState["log"][number]["tone"] = "neutral"
) {
  state.log.push({
    id: `ntlog_${state.dayNumber}_${state.log.length + 1}`,
    day: state.dayNumber,
    phase: state.phase,
    text,
    tone,
  });
  if (state.log.length > 60) {
    state.log = state.log.slice(-60);
  }
}

function pushFeedback(
  player: NightTrialPlayer,
  night: number,
  text: string,
  tone: NightFeedbackItem["tone"],
  suggestedCasebookLine?: string
) {
  player.nightFeedback.push({
    id: `fb_${night}_${player.nightFeedback.length + 1}`,
    night,
    text,
    tone,
    suggestedCasebookLine,
  });
  if (player.nightFeedback.length > 30) {
    player.nightFeedback = player.nightFeedback.slice(-30);
  }
}

function getAlivePlayers(state: NightTrialState): NightTrialPlayer[] {
  return state.players.filter((p) => p.alive);
}

function getPlayer(state: NightTrialState, userId: string): NightTrialPlayer | undefined {
  return state.players.find((p) => p.userId === userId);
}

function getVoteWeight(player: NightTrialPlayer): number {
  return player.alive && player.mayorRevealed ? 3 : 1;
}

export function getVotesNeededForTrial(state: NightTrialState): number {
  const alive = getAlivePlayers(state);
  // Count standard alive players (Mayor's 3x helps reach threshold faster!)
  return Math.floor(alive.length / 2) + 1;
}

function countAccusationsByTarget(state: NightTrialState): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [voterId, targetId] of Object.entries(state.accusationVotes)) {
    const voter = getPlayer(state, voterId);
    const target = getPlayer(state, targetId);
    if (!voter?.alive || !target?.alive) continue;
    counts.set(targetId, (counts.get(targetId) ?? 0) + getVoteWeight(voter));
  }
  return counts;
}

function buildEliminationRecord(
  player: NightTrialPlayer,
  reason: EliminationReason
): DawnEliminationRecord {
  const meta = NIGHT_TRIAL_ROLES[player.role];
  const reasonLabel: Record<EliminationReason, string> = {
    syndicate_ambush: `${player.displayName} was ambushed in the dark by the Syndicate!`,
    lone_wolf_ambush: `${player.displayName} was ambushed by a Lone Wolf!`,
    bodyguard_intercept: `${player.displayName} fell during a Bodyguard showdown!`,
    warden_banish: `${player.displayName} was banished by the Warden overnight!`,
    exiled: `${player.displayName} was exiled from the Square by Town verdict!`,
    trickster_haunt: `${player.displayName} was haunted out of the Square by a Trickster!`,
  };
  return {
    userId: player.userId,
    displayName: player.displayName,
    role: player.role,
    faction: player.faction,
    reason,
    headline: `${reasonLabel[reason]} They were ${meta.emoji} ${meta.name}.`,
    publicCasebook: [...player.casebookLines],
    customNote: player.customNote,
  };
}

function maybePromoteSyndicateBoss(state: NightTrialState) {
  const aliveSyndicate = state.players.filter((p) => p.alive && p.faction === "syndicate");
  if (aliveSyndicate.length === 0) return;
  if (aliveSyndicate.some((p) => p.role === "boss")) return;

  const promoted =
    aliveSyndicate.find((p) => p.role === "enforcer") ??
    aliveSyndicate.find((p) => p.role === "framer") ??
    aliveSyndicate[0];
  if (!promoted) return;

  promoted.role = "boss";
  pushFeedback(
    promoted,
    state.dayNumber,
    "The Syndicate Boss has fallen — you have been promoted to 🎩 Syndicate Boss (Basic Defense & Innocent to Inspector)!",
    "secret"
  );
}

function computeGhostBetCredit(state: NightTrialState) {
  const evilIds = new Set(
    state.players
      .filter((p) => p.faction === "syndicate" || p.role === "lone_wolf")
      .map((p) => p.userId)
  );
  for (const p of state.players) {
    if (p.ghostBetIds.length === 0) continue;
    let hits = 0;
    for (const betId of p.ghostBetIds) {
      if (evilIds.has(betId)) hits += 1;
    }
    p.stats.correctGhostBets = hits;
  }
}

function evaluateWinConditions(
  state: NightTrialState,
  events: NightTrialEvent[]
): boolean {
  const alive = getAlivePlayers(state);
  const aliveTown = alive.filter((p) => p.faction === "town");
  const aliveSyndicate = alive.filter((p) => p.faction === "syndicate");
  const aliveWolves = alive.filter((p) => p.role === "lone_wolf");
  const aliveOthers = alive.filter((p) => p.faction !== "syndicate");

  let winningFaction: NightTrialFaction | "draw" | null = null;
  let headline = "";

  if (alive.length === 0) {
    winningFaction = "draw";
    headline = "Everyone fell in the fog — the Square stands silent in a Draw!";
  } else if (aliveSyndicate.length === 0 && aliveWolves.length === 0) {
    if (aliveTown.length > 0) {
      winningFaction = "town";
      headline = "Townfolk Victory! Every hidden threat has been exiled from the Square.";
    } else {
      winningFaction = "draw";
      headline = "No threats or Townfolk remain — the match ends in a Draw!";
    }
  } else if (aliveWolves.length > 0 && aliveSyndicate.length === 0 && aliveTown.length === 0) {
    winningFaction = "neutral";
    headline = "Lone Wolf Victory! The nocturnal hunter outlasted the entire Square.";
  } else if (
    aliveWolves.length === 1 &&
    aliveSyndicate.length === 0 &&
    alive.length <= 2 &&
    !aliveTown.some((p) => p.role === "warden" && !p.banishLocked && p.banishesLeft > 0)
  ) {
    winningFaction = "neutral";
    headline = "Lone Wolf Victory! Nobody left can stop the Lone Wolf.";
  } else if (aliveWolves.length === 0 && aliveSyndicate.length > 0) {
    // Compare voting power so a revealed Mayor (3x vote) can still turn the tide in a 1v1!
    const syndicateVotes = aliveSyndicate.reduce((acc, p) => acc + getVoteWeight(p), 0);
    const nonSyndicateVotes = aliveOthers.reduce((acc, p) => acc + getVoteWeight(p), 0);
    const townHasKiller = aliveTown.some(
      (p) =>
        (p.role === "warden" && !p.banishLocked && p.banishesLeft > 0) ||
        p.role === "bodyguard"
    );
    if (
      aliveTown.length === 0 ||
      (syndicateVotes > nonSyndicateVotes) ||
      (syndicateVotes === nonSyndicateVotes && !townHasKiller && aliveSyndicate.length >= aliveOthers.length)
    ) {
      winningFaction = "syndicate";
      headline = "Syndicate Victory! The shadows have seized control of the Square.";
    }
  }

  if (!winningFaction && state.dayNumber > MAX_DAYS_STALEMATE) {
    winningFaction = "draw";
    headline = "Dawn broke ten times without a clear victor — the Square declares a Stalemate!";
  }

  if (!winningFaction) return false;

  computeGhostBetCredit(state);

  const winners = new Set<string>(state.tricksterWinnerIds);
  if (winningFaction === "town") {
    for (const p of state.players) {
      if (p.faction === "town") winners.add(p.userId);
    }
  } else if (winningFaction === "syndicate") {
    for (const p of state.players) {
      if (p.faction === "syndicate") winners.add(p.userId);
    }
  } else if (winningFaction === "neutral") {
    for (const p of state.players) {
      if (p.role === "lone_wolf" && p.alive) winners.add(p.userId);
    }
  }

  if (state.tricksterWinnerIds.length > 0) {
    const names = state.tricksterWinnerIds
      .map((id) => getPlayer(state, id)?.displayName ?? "Trickster")
      .join(" & ");
    headline += ` (🃏 ${names} also won as Trickster!)`;
  }

  state.phase = "FINISHED";
  state.phaseDurationSec = 0;
  state.winningFaction = winningFaction;
  state.winnerIds = Array.from(winners);
  state.winHeadline = headline;
  state.activeTrial = null;
  state.readyNextIds = [];

  addLog(state, headline, "gold");
  events.push({
    type: "GAME_FINISHED",
    winningFaction,
    winnerIds: state.winnerIds,
    headline,
  });
  return true;
}

function transitionToPhase(
  state: NightTrialState,
  nextPhase: NightTrialState["phase"],
  events: NightTrialEvent[],
  overrideDurationSec?: number
) {
  state.phase = nextPhase;
  state.phaseDurationSec = overrideDurationSec ?? getPhaseDurationSec(nextPhase, state.config);
  state.readyNextIds = [];

  if (nextPhase === "NIGHT") {
    state.accusationVotes = {};
    state.activeTrial = null;
    state.trialsToday = 0;
    state.lastExiled = null;
    state.jailedUserId = null;
    state.jailerUserId = null;

    // Reset per-night action selections and activate Warden's chosen detainee
    for (const p of state.players) {
      p.nightTargetId = null;
      p.nightSubAction = null;
    }

    const warden = state.players.find((p) => p.alive && p.role === "warden");
    if (warden && warden.dayDetainTargetId) {
      const detainee = getPlayer(state, warden.dayDetainTargetId);
      if (detainee && detainee.alive && detainee.userId !== warden.userId) {
        state.jailedUserId = detainee.userId;
        state.jailerUserId = warden.userId;
        warden.nightSubAction = "spare";
        pushFeedback(
          detainee,
          state.dayNumber,
          "You were hauled into the Warden's lantern cell for questioning tonight!",
          "alert"
        );
        pushFeedback(
          warden,
          state.dayNumber,
          `You detained ${detainee.displayName} in your cell tonight. Chat privately and choose Spare or Banish.`,
          "secret"
        );
      }
      warden.dayDetainTargetId = null;
    }

    addLog(state, `Night ${state.dayNumber} falls over the Square. Lock in your night action!`, "neutral");
  }

  events.push({
    type: "PHASE_CHANGED",
    phase: nextPhase,
    dayNumber: state.dayNumber,
  });
}

function resolveNight(state: NightTrialState, events: NightTrialEvent[]) {
  const nightNum = state.dayNumber;
  const alive = getAlivePlayers(state);

  const jailedId =
    state.jailedUserId &&
    state.jailerUserId &&
    getPlayer(state, state.jailedUserId)?.alive &&
    getPlayer(state, state.jailerUserId)?.alive
      ? state.jailedUserId
      : null;
  const jailerId = jailedId ? state.jailerUserId : null;

  const blockedIds = new Set<string>();
  const framedIds = new Set<string>();
  const healedBy = new Map<string, string[]>(); // targetId -> healerIds
  const guardedBy = new Map<string, string[]>(); // targetId -> bodyguardIds
  const visitorsByTarget = new Map<string, Set<string>>();

  const addVisitor = (targetId: string, visitorId: string) => {
    if (targetId === visitorId) return;
    let set = visitorsByTarget.get(targetId);
    if (!set) {
      set = new Set<string>();
      visitorsByTarget.set(targetId, set);
    }
    set.add(visitorId);
  };

  interface PendingAttack {
    attackerId: string;
    targetId: string;
    strength: 1 | 2 | 3; // 1=Basic, 2=Powerful, 3=Unstoppable
    reason: EliminationReason;
    canBeGuarded: boolean;
  }
  const attacks: PendingAttack[] = [];

  // --- TIER 1: Detain (Warden) ---
  if (jailedId) {
    blockedIds.add(jailedId);
  }

  // --- TIER 2: Roleblock (Distractor) ---
  for (const p of alive) {
    if (p.role !== "distractor" || !p.nightTargetId || blockedIds.has(p.userId)) continue;
    const target = getPlayer(state, p.nightTargetId);
    if (!target || !target.alive || target.userId === p.userId) continue;

    if (target.userId === jailedId) {
      pushFeedback(
        p,
        nightNum,
        `Your visit to ${target.displayName} failed — they were detained in the Warden's cell!`,
        "info",
        `N${nightNum}: Visited ${target.displayName} (jailed)`
      );
      continue;
    }

    addVisitor(target.userId, p.userId);
    if (target.role === "lone_wolf") {
      // Classic Serial Killer vs Escort counter-strike!
      attacks.push({
        attackerId: target.userId,
        targetId: p.userId,
        strength: 1,
        reason: "lone_wolf_ambush",
        canBeGuarded: false,
      });
      pushFeedback(
        p,
        nightNum,
        `You tried to distract ${target.displayName}, but they were the Lone Wolf and struck back!`,
        "alert",
        `N${nightNum}: Distracted ${target.displayName} — LONE WOLF!`
      );
      pushFeedback(
        target,
        nightNum,
        `${p.displayName} tried to distract you, so you ambushed them instead!`,
        "secret"
      );
    } else if (NIGHT_TRIAL_ROLES[target.role].roleblockImmune) {
      pushFeedback(
        p,
        nightNum,
        `${target.displayName} was immune to your distraction tonight.`,
        "info",
        `N${nightNum}: Distracted ${target.displayName} (immune)`
      );
    } else {
      blockedIds.add(target.userId);
      pushFeedback(
        target,
        nightNum,
        "You were distracted by late-night tea and couldn't complete your night action!",
        "alert"
      );
      pushFeedback(
        p,
        nightNum,
        `You successfully kept ${target.displayName} busy all night.`,
        "good",
        `N${nightNum}: Distracted ${target.displayName}`
      );
    }
  }

  // --- TIER 3: Deception (Framer: Frame or Hush) ---
  for (const p of alive) {
    if (p.role !== "framer" || !p.nightTargetId || blockedIds.has(p.userId)) continue;
    const target = getPlayer(state, p.nightTargetId);
    if (!target || !target.alive || target.faction === "syndicate") continue;

    if (target.userId === jailedId) {
      pushFeedback(
        p,
        nightNum,
        `${target.displayName} was in the Warden's cell — your trick failed!`,
        "info"
      );
      continue;
    }

    addVisitor(target.userId, p.userId);
    if (p.nightSubAction === "hush") {
      target.hushedUntilEndOfDay = nightNum + 1;
      pushFeedback(
        target,
        nightNum,
        "A Framer hushed you in the fog! You cannot speak in square chat tomorrow.",
        "alert"
      );
      pushFeedback(
        p,
        nightNum,
        `You hushed ${target.displayName} — they won't be able to speak during Day ${nightNum + 1}.`,
        "secret"
      );
    } else {
      framedIds.add(target.userId);
      pushFeedback(
        p,
        nightNum,
        `You planted fake evidence on ${target.displayName} — they will read Suspicious tonight.`,
        "secret"
      );
    }
  }

  // --- TIER 4: Protection (Healer & Bodyguard) ---
  for (const p of alive) {
    if (p.role === "healer" && p.nightTargetId && !blockedIds.has(p.userId)) {
      const target = getPlayer(state, p.nightTargetId);
      if (!target || !target.alive) continue;
      if (target.mayorRevealed) {
        pushFeedback(p, nightNum, "Revealed Mayors cannot be healed.", "info");
        continue;
      }
      if (target.userId === p.userId) {
        if (p.selfHealsLeft <= 0) continue;
        p.selfHealsLeft -= 1;
      } else if (target.userId === jailedId) {
        pushFeedback(
          p,
          nightNum,
          `${target.displayName} was already safely detained in the Warden's cell.`,
          "info",
          `N${nightNum}: Visited ${target.displayName} (jailed)`
        );
        continue;
      } else {
        addVisitor(target.userId, p.userId);
      }

      const list = healedBy.get(target.userId) ?? [];
      list.push(p.userId);
      healedBy.set(target.userId, list);
      pushFeedback(
        p,
        nightNum,
        target.userId === p.userId
          ? "You patched yourself up for the night."
          : `You stood by to heal ${target.displayName} tonight.`,
        "good",
        `N${nightNum}: Healed ${target.userId === p.userId ? "myself" : target.displayName}`
      );
    }

    if (p.role === "bodyguard" && p.nightTargetId && !blockedIds.has(p.userId)) {
      const target = getPlayer(state, p.nightTargetId);
      if (!target || !target.alive || target.userId === p.userId) continue;
      if (target.userId === jailedId) {
        pushFeedback(
          p,
          nightNum,
          `${target.displayName} was detained in the Warden's cell tonight.`,
          "info",
          `N${nightNum}: Guarded ${target.displayName} (jailed)`
        );
        continue;
      }
      addVisitor(target.userId, p.userId);
      const list = guardedBy.get(target.userId) ?? [];
      list.push(p.userId);
      guardedBy.set(target.userId, list);
      pushFeedback(
        p,
        nightNum,
        `You stood guard outside ${target.displayName}'s door tonight.`,
        "good",
        `N${nightNum}: Guarded ${target.displayName}`
      );
    }
  }

  // --- TIER 5: Attacks (Syndicate Strike, Lone Wolf, Warden Banish, Trickster Haunt) ---
  // 5a. Syndicate Strike
  const aliveBoss = alive.find((p) => p.role === "boss" && !blockedIds.has(p.userId));
  const aliveEnforcers = alive.filter((p) => p.role === "enforcer" && !blockedIds.has(p.userId));
  const activeEnforcer = aliveEnforcers[0];

  let syndicateTargetId: string | null = null;
  let syndicateStriker: NightTrialPlayer | null = null;

  if (aliveBoss?.nightTargetId) {
    syndicateTargetId = aliveBoss.nightTargetId;
    syndicateStriker = activeEnforcer ?? aliveBoss;
  } else if (activeEnforcer?.nightTargetId) {
    syndicateTargetId = activeEnforcer.nightTargetId;
    syndicateStriker = activeEnforcer;
  } else if (!aliveBoss && aliveEnforcers.length === 0) {
    // Fallback: if Boss & Enforcer are both down/jailed and only Framer can act with no boss
    const soleFramer = alive.find(
      (p) => p.role === "framer" && !blockedIds.has(p.userId) && p.nightTargetId
    );
    if (soleFramer && !alive.some((p) => p.role === "boss" || p.role === "enforcer")) {
      syndicateTargetId = soleFramer.nightTargetId;
      syndicateStriker = soleFramer;
    }
  }

  if (syndicateStriker && syndicateTargetId) {
    const target = getPlayer(state, syndicateTargetId);
    if (target && target.alive && target.faction !== "syndicate") {
      if (target.userId === jailedId) {
        pushFeedback(
          syndicateStriker,
          nightNum,
          `Your Syndicate ambush on ${target.displayName} failed — they were locked safely in the Warden's cell!`,
          "info"
        );
      } else {
        addVisitor(target.userId, syndicateStriker.userId);
        attacks.push({
          attackerId: syndicateStriker.userId,
          targetId: target.userId,
          strength: 1,
          reason: "syndicate_ambush",
          canBeGuarded: true,
        });
      }
    }
  }

  // 5b. Lone Wolf Attack
  for (const wolf of alive) {
    if (wolf.role !== "lone_wolf" || !wolf.nightTargetId || blockedIds.has(wolf.userId)) continue;
    const target = getPlayer(state, wolf.nightTargetId);
    if (!target || !target.alive || target.userId === wolf.userId) continue;
    if (target.userId === jailedId) {
      pushFeedback(
        wolf,
        nightNum,
        `Your hunt on ${target.displayName} failed — they were detained in the Warden's cell!`,
        "info"
      );
      continue;
    }
    addVisitor(target.userId, wolf.userId);
    attacks.push({
      attackerId: wolf.userId,
      targetId: target.userId,
      strength: 1,
      reason: "lone_wolf_ambush",
      canBeGuarded: true,
    });
  }

  // 5c. Warden Banish
  if (jailerId && jailedId) {
    const warden = getPlayer(state, jailerId);
    const prisoner = getPlayer(state, jailedId);
    if (
      warden &&
      prisoner &&
      warden.nightSubAction === "banish" &&
      warden.banishesLeft > 0 &&
      !warden.banishLocked
    ) {
      warden.banishesLeft -= 1;
      attacks.push({
        attackerId: warden.userId,
        targetId: prisoner.userId,
        strength: 3,
        reason: "warden_banish",
        canBeGuarded: false,
      });
      if (prisoner.faction === "town") {
        warden.banishLocked = true;
        pushFeedback(
          warden,
          nightNum,
          `Oh no! ${prisoner.displayName} was innocent Townfolk — your remaining Banish charges are now locked.`,
          "alert"
        );
      } else {
        pushFeedback(
          warden,
          nightNum,
          `Justice served! You banished ${prisoner.displayName} from the Square.`,
          "good",
          `N${nightNum}: Banished ${prisoner.displayName}`
        );
      }
    }
  }

  // 5d. Trickster Haunt (for previously exiled Tricksters)
  for (const [tricksterId, candidateIds] of Object.entries(state.pendingHaunts)) {
    const trickster = getPlayer(state, tricksterId);
    const aliveCandidates = candidateIds.filter((id) => getPlayer(state, id)?.alive);
    if (aliveCandidates.length === 0) {
      delete state.pendingHaunts[tricksterId];
      continue;
    }
    let chosenTargetId =
      trickster?.nightTargetId && aliveCandidates.includes(trickster.nightTargetId)
        ? trickster.nightTargetId
        : null;
    if (!chosenTargetId) {
      const rand = nextRandom(state.rngSeed);
      state.rngSeed = rand.nextSeed;
      chosenTargetId = aliveCandidates[Math.floor(rand.value * aliveCandidates.length)]!;
    }
    attacks.push({
      attackerId: tricksterId,
      targetId: chosenTargetId,
      strength: 3,
      reason: "trickster_haunt",
      canBeGuarded: false,
    });
    delete state.pendingHaunts[tricksterId];
  }

  // 5e. Resolve Bodyguard Intercepts before applying final damage
  const resolvedAttacks: PendingAttack[] = [];
  const consumedBodyguards = new Set<string>();

  for (const atk of attacks) {
    if (atk.canBeGuarded) {
      const bgs = (guardedBy.get(atk.targetId) ?? []).filter(
        (bgId) => !consumedBodyguards.has(bgId)
      );
      if (bgs.length > 0) {
        const bgId = bgs[0]!;
        consumedBodyguards.add(bgId);
        const bg = getPlayer(state, bgId);
        const target = getPlayer(state, atk.targetId);
        const attacker = getPlayer(state, atk.attackerId);
        if (bg) bg.stats.savesMade += 1;
        if (target) {
          pushFeedback(
            target,
            nightNum,
            "Someone tried to ambush you tonight, but a Bodyguard fought them off!",
            "good"
          );
        }
        if (bg && attacker) {
          pushFeedback(
            bg,
            nightNum,
            `You intercepted an ambush on ${target?.displayName ?? "your charge"} and clashed with the attacker!`,
            "alert"
          );
          // Attacker takes Powerful counter-strike; Bodyguard takes Basic counter-strike (healable!)
          resolvedAttacks.push({
            attackerId: bg.userId,
            targetId: attacker.userId,
            strength: 2,
            reason: "bodyguard_intercept",
            canBeGuarded: false,
          });
          resolvedAttacks.push({
            attackerId: attacker.userId,
            targetId: bg.userId,
            strength: 1,
            reason: "bodyguard_intercept",
            canBeGuarded: false,
          });
        }
        continue;
      }
    }
    resolvedAttacks.push(atk);
  }

  // 5f. Apply Final Attack vs Defense Calculations
  const eliminatedTonight = new Map<string, EliminationReason>();

  for (const atk of resolvedAttacks) {
    const target = getPlayer(state, atk.targetId);
    if (!target || !target.alive) continue;

    const healers = healedBy.get(target.userId) ?? [];
    const baseDef = NIGHT_TRIAL_ROLES[target.role].baseDefense;
    const isJailedTarget = target.userId === jailedId;
    const effectiveDefense = Math.max(
      baseDef,
      healers.length > 0 ? 2 : 0,
      isJailedTarget && atk.reason !== "warden_banish" ? 2 : 0
    );

    if (atk.strength > effectiveDefense) {
      if (!eliminatedTonight.has(target.userId)) {
        eliminatedTonight.set(target.userId, atk.reason);
      }
      const attacker = getPlayer(state, atk.attackerId);
      if (attacker) {
        attacker.stats.eliminationsCaused += 1;
      }
    } else {
      // Survived!
      if (healers.length > 0) {
        pushFeedback(
          target,
          nightNum,
          "You were ambushed tonight, but a Healer patched you up in time!",
          "good"
        );
        for (const hId of healers) {
          const healer = getPlayer(state, hId);
          if (healer) {
            healer.stats.savesMade += 1;
            pushFeedback(
              healer,
              nightNum,
              `Your patient (${target.displayName}) was ambushed tonight — you saved their life!`,
              "good",
              `N${nightNum}: Saved ${target.displayName} from an ambush!`
            );
          }
        }
      } else {
        pushFeedback(
          target,
          nightNum,
          "Someone tried to ambush you tonight, but your defense held strong!",
          "good"
        );
      }
      const attacker = getPlayer(state, atk.attackerId);
      if (attacker) {
        pushFeedback(
          attacker,
          nightNum,
          `Your target (${target.displayName}) survived — their defense was too strong!`,
          "info"
        );
      }
    }
  }

  // --- TIER 6: Investigations (Inspector & Tracker) ---
  for (const p of alive) {
    if (blockedIds.has(p.userId) || !p.nightTargetId) continue;

    if (p.role === "inspector") {
      const target = getPlayer(state, p.nightTargetId);
      if (!target || !target.alive || target.userId === p.userId) continue;
      if (target.userId === jailedId) {
        pushFeedback(
          p,
          nightNum,
          `${target.displayName} was detained in the Warden's cell — couldn't inspect them.`,
          "info",
          `N${nightNum}: Checked ${target.displayName} (jailed)`
        );
        continue;
      }
      addVisitor(target.userId, p.userId);
      const isSuspicious =
        NIGHT_TRIAL_ROLES[target.role].suspiciousToInspector || framedIds.has(target.userId);
      p.stats.cluesFound += 1;
      const line = `N${nightNum}: Inspected ${target.displayName} — ${isSuspicious ? "SUSPICIOUS!" : "Seems Innocent"}`;
      pushFeedback(
        p,
        nightNum,
        isSuspicious
          ? `🔍 Your inspection of ${target.displayName} turned up SUSPICIOUS!`
          : `🔍 ${target.displayName} seems Innocent.`,
        isSuspicious ? "alert" : "good",
        line
      );
    }

    if (p.role === "tracker") {
      const target = getPlayer(state, p.nightTargetId);
      if (!target || !target.alive || target.userId === p.userId) continue;
      if (target.userId === jailedId) {
        pushFeedback(
          p,
          nightNum,
          `${target.displayName} was held in the Warden's cell all night.`,
          "info",
          `N${nightNum}: Watched ${target.displayName} (jailed)`
        );
        continue;
      }
      const visitors = Array.from(visitorsByTarget.get(target.userId) ?? [])
        .filter((vid) => vid !== p.userId)
        .map((vid) => getPlayer(state, vid)?.displayName ?? "Someone");
      p.stats.cluesFound += 1;
      const line =
        visitors.length > 0
          ? `N${nightNum}: Watched ${target.displayName} — visited by ${visitors.join(", ")}`
          : `N${nightNum}: Watched ${target.displayName} — no visitors`;
      pushFeedback(
        p,
        nightNum,
        visitors.length > 0
          ? `🦉 You watched ${target.displayName}'s doorstep: visited by ${visitors.join(", ")}!`
          : `🦉 You watched ${target.displayName}'s doorstep — nobody visited tonight.`,
        visitors.length > 0 ? "alert" : "info",
        line
      );
    }
  }

  // --- Commit Eliminations & Dawn Records ---
  const dawnRecords: DawnEliminationRecord[] = [];
  for (const [uid, reason] of eliminatedTonight.entries()) {
    const p = getPlayer(state, uid);
    if (!p || !p.alive) continue;
    p.alive = false;
    p.eliminatedDay = nightNum + 1;
    p.eliminatedReason = reason;
    dawnRecords.push(buildEliminationRecord(p, reason));
  }

  maybePromoteSyndicateBoss(state);

  state.dayNumber = nightNum + 1;
  state.jailedUserId = null;
  state.jailerUserId = null;
  state.lastDawnEliminations = dawnRecords;

  for (const p of state.players) {
    if (p.alive) p.stats.nightsSurvived += 1;
    // Clear expired Hush flags from prior days
    if (p.hushedUntilEndOfDay !== null && p.hushedUntilEndOfDay < state.dayNumber) {
      p.hushedUntilEndOfDay = null;
    }
  }

  if (dawnRecords.length === 0) {
    addLog(state, `Dawn of Day ${state.dayNumber}: Peaceful night — everyone survived!`, "dawn");
  } else {
    for (const rec of dawnRecords) {
      addLog(state, rec.headline, "dawn");
    }
  }

  events.push({ type: "DAWN_RESOLVED", eliminations: dawnRecords });

  if (evaluateWinConditions(state, events)) return;

  transitionToPhase(state, "DAWN_REVEAL", events, dawnRecords.length === 0 ? 5 : 8);
}

function resolveJudgement(state: NightTrialState, events: NightTrialEvent[]) {
  const trial = state.activeTrial;
  if (!trial) {
    transitionToPhase(state, "NIGHT", events);
    return;
  }

  let guiltyVotes = 0;
  let innocentVotes = 0;
  let abstainVotes = 0;
  const guiltyVoterIds: string[] = [];

  for (const p of getAlivePlayers(state)) {
    if (p.userId === trial.accusedId) continue;
    const choice: VerdictChoice = trial.verdicts[p.userId] ?? "abstain";
    const weight = getVoteWeight(p);
    if (choice === "guilty") {
      guiltyVotes += weight;
      guiltyVoterIds.push(p.userId);
    } else if (choice === "innocent") {
      innocentVotes += weight;
    } else {
      abstainVotes += weight;
    }
  }

  trial.guiltyVotes = guiltyVotes;
  trial.innocentVotes = innocentVotes;
  trial.abstainVotes = abstainVotes;
  trial.guiltyVoterIds = guiltyVoterIds;
  trial.outcome = guiltyVotes > innocentVotes ? "guilty" : "innocent";

  events.push({
    type: "VERDICT_RESOLVED",
    accusedId: trial.accusedId,
    outcome: trial.outcome,
    guilty: guiltyVotes,
    innocent: innocentVotes,
  });

  if (trial.outcome === "guilty") {
    addLog(
      state,
      `Guilty (${guiltyVotes}–${innocentVotes})! ${trial.accusedName} has a moment for Last Words.`,
      "trial"
    );
    transitionToPhase(state, "LAST_WORDS", events);
  } else {
    addLog(
      state,
      `Innocent (${innocentVotes}–${guiltyVotes})! ${trial.accusedName} steps down from the stand.`,
      "trial"
    );
    state.activeTrial = null;
    state.accusationVotes = {};
    if (state.trialsToday < MAX_TRIALS_PER_DAY) {
      transitionToPhase(state, "VOTING", events, 18);
    } else {
      transitionToPhase(state, "NIGHT", events);
    }
  }
}

function resolveExile(state: NightTrialState, events: NightTrialEvent[]) {
  const trial = state.activeTrial;
  if (!trial) {
    transitionToPhase(state, "NIGHT", events);
    return;
  }

  const accused = getPlayer(state, trial.accusedId);
  if (!accused || !accused.alive) {
    state.activeTrial = null;
    transitionToPhase(state, "NIGHT", events);
    return;
  }

  accused.alive = false;
  accused.eliminatedDay = state.dayNumber;
  accused.eliminatedReason = "exiled";

  // Credit Town voters who accurately exiled a Syndicate or Lone Wolf player
  if (accused.faction === "syndicate" || accused.role === "lone_wolf") {
    for (const voterId of trial.guiltyVoterIds) {
      const voter = getPlayer(state, voterId);
      if (voter && voter.faction === "town") {
        voter.stats.correctAccusations += 1;
      }
    }
  }

  let tricksterWon = false;
  if (accused.role === "trickster") {
    tricksterWon = true;
    accused.stats.tricksterExiled = true;
    if (!state.tricksterWinnerIds.includes(accused.userId)) {
      state.tricksterWinnerIds.push(accused.userId);
    }
    const aliveGuiltyVoters = trial.guiltyVoterIds.filter(
      (id) => getPlayer(state, id)?.alive
    );
    if (aliveGuiltyVoters.length > 0) {
      state.pendingHaunts[accused.userId] = aliveGuiltyVoters;
      pushFeedback(
        accused,
        state.dayNumber,
        "🃏 The Town fell for your act! You WIN as Trickster — pick one Guilty voter to haunt tonight!",
        "good"
      );
    }
  }

  const record = buildEliminationRecord(accused, "exiled");
  state.lastExiled = record;
  maybePromoteSyndicateBoss(state);

  addLog(
    state,
    tricksterWon
      ? `${record.headline} 🃏 Trickster Victory! They will haunt a Guilty voter tonight!`
      : record.headline,
    "exile"
  );

  events.push({ type: "PLAYER_EXILED", record, tricksterWon });

  if (evaluateWinConditions(state, events)) return;

  transitionToPhase(state, "EXILE_REVEAL", events);
}

function advancePhaseInternal(state: NightTrialState, events: NightTrialEvent[]) {
  switch (state.phase) {
    case "ROLE_REVEAL":
      transitionToPhase(state, "NIGHT", events);
      break;
    case "NIGHT":
      resolveNight(state, events);
      break;
    case "DAWN_REVEAL":
      transitionToPhase(state, "DISCUSSION", events);
      break;
    case "DISCUSSION":
      state.accusationVotes = {};
      transitionToPhase(state, "VOTING", events);
      break;
    case "VOTING":
      transitionToPhase(state, "NIGHT", events);
      break;
    case "TRIAL_DEFENSE":
      transitionToPhase(state, "JUDGEMENT", events);
      break;
    case "JUDGEMENT":
      resolveJudgement(state, events);
      break;
    case "LAST_WORDS":
      resolveExile(state, events);
      break;
    case "EXILE_REVEAL":
      state.activeTrial = null;
      transitionToPhase(state, "NIGHT", events);
      break;
    case "FINISHED":
      break;
  }
}

export function getReadyNeededCount(state: NightTrialState): number {
  const aliveCount = getAlivePlayers(state).length;
  if (state.phase === "TRIAL_DEFENSE" || state.phase === "LAST_WORDS") {
    return 1; // Only the accused player on the stand can skip remaining speech time
  }
  return Math.max(1, aliveCount);
}

function checkAllActedFastForward(state: NightTrialState, events: NightTrialEvent[]) {
  if (state.phase === "FINISHED") return;

  if (state.phase === "JUDGEMENT" && state.activeTrial) {
    const eligibleVoters = getAlivePlayers(state).filter(
      (p) => p.userId !== state.activeTrial!.accusedId
    );
    const allVoted =
      eligibleVoters.length > 0 &&
      eligibleVoters.every((p) => Boolean(state.activeTrial!.verdicts[p.userId]));
    if (allVoted) {
      resolveJudgement(state, events);
    }
    return;
  }

  if (
    state.phase === "NIGHT" ||
    state.phase === "DISCUSSION" ||
    state.phase === "DAWN_REVEAL" ||
    state.phase === "EXILE_REVEAL" ||
    state.phase === "ROLE_REVEAL" ||
    state.phase === "TRIAL_DEFENSE" ||
    state.phase === "LAST_WORDS"
  ) {
    const needed = getReadyNeededCount(state);
    if (state.readyNextIds.length >= needed) {
      advancePhaseInternal(state, events);
    }
  }
}

export const NightTrialModule: GameModule<
  NightTrialState,
  NightTrialAction,
  NightTrialPublicState,
  NightTrialPrivateState,
  NightTrialDisplayState,
  NightTrialEvent,
  NightTrialConfig
> = {
  slug: "night-trial",
  title: "Night Trial",
  minPlayers: 5,
  maxPlayers: 16,

  createInitialState(
    players: GamePlayerSeed[],
    config: NightTrialConfig,
    rngSeed: number
  ): NightTrialState {
    const resolvedConfig: NightTrialConfig = {
      mode: config.mode === "chaos" && players.length >= 6 ? "chaos" : "classic",
      discussionSeconds: config.discussionSeconds ?? 30,
      nightSeconds: config.nightSeconds ?? 28,
      isTutorial: Boolean(config.isTutorial),
    };

    const { roles, nextSeed } = buildNightTrialRoleDeck(
      players.length,
      resolvedConfig.mode,
      rngSeed
    );

    const initializedPlayers: NightTrialPlayer[] = players.map((p, idx) => {
      const role = roles[idx] ?? "inspector";
      const meta = NIGHT_TRIAL_ROLES[role];
      return {
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        avatarConfig: p.avatarConfig as AvatarConfig | undefined,
        role,
        faction: meta.faction,
        alive: true,
        eliminatedDay: null,
        eliminatedReason: null,
        mayorRevealed: false,
        hushedUntilEndOfDay: null,
        selfHealsLeft: role === "healer" ? 1 : 0,
        banishesLeft: role === "warden" ? 2 : 0,
        banishLocked: false,
        casebookLines: [],
        customNote: "",
        nightFeedback: [],
        nightTargetId: null,
        nightSubAction: null,
        dayDetainTargetId: null,
        ghostBetIds: [],
        stats: {
          nightsSurvived: 0,
          cluesFound: 0,
          savesMade: 0,
          eliminationsCaused: 0,
          correctAccusations: 0,
          correctGhostBets: 0,
          tricksterExiled: false,
        },
      };
    });

    const state: NightTrialState = {
      config: resolvedConfig,
      rngSeed: nextSeed,
      dayNumber: 1,
      phase: "ROLE_REVEAL",
      phaseDurationSec: getPhaseDurationSec("ROLE_REVEAL", resolvedConfig),
      players: initializedPlayers,
      jailedUserId: null,
      jailerUserId: null,
      accusationVotes: {},
      trialsToday: 0,
      activeTrial: null,
      lastDawnEliminations: [],
      lastExiled: null,
      tricksterWinnerIds: [],
      pendingHaunts: {},
      readyNextIds: [],
      winningFaction: null,
      winnerIds: [],
      winHeadline: null,
      log: [],
    };

    addLog(
      state,
      `Welcome to Night Trial (${resolvedConfig.mode === "chaos" ? "Chaos Square" : "Classic Trial"}) — ${players.length} suspects gather in the Square!`,
      "gold"
    );
    return state;
  },

  validateAction(
    state: NightTrialState,
    actorId: string,
    action: NightTrialAction
  ): ActionValidationResult {
    if (state.phase === "FINISHED") {
      return { valid: false, code: "MATCH_FINISHED", message: "The trial has already ended." };
    }
    const actor = getPlayer(state, actorId);
    if (!actor) {
      return { valid: false, code: "UNKNOWN_PLAYER", message: "You are not seated at this trial." };
    }

    switch (action.type) {
      case "SET_NIGHT_TARGET": {
        if (state.phase !== "NIGHT") {
          return { valid: false, code: "NOT_NIGHT", message: "Night abilities can only be used at Night." };
        }
        // Exiled Trickster choosing Haunt target
        const hauntCandidates = state.pendingHaunts[actorId];
        if (!actor.alive) {
          if (!hauntCandidates || hauntCandidates.length === 0) {
            return { valid: false, code: "ELIMINATED", message: "Eliminated players cannot act at night." };
          }
          if (action.targetUserId !== null && !hauntCandidates.includes(action.targetUserId)) {
            return { valid: false, code: "INVALID_HAUNT", message: "Pick one of the living Guilty voters to haunt." };
          }
          return { valid: true };
        }

        // Warden choosing Spare/Banish on their jailed prisoner
        if (actor.role === "warden") {
          if (state.jailerUserId !== actorId || !state.jailedUserId) {
            return { valid: false, code: "NO_PRISONER", message: "You did not detain anyone for tonight." };
          }
          if (action.subAction === "banish") {
            if (actor.banishLocked) {
              return { valid: false, code: "BANISH_LOCKED", message: "Your Banish charges are locked after banishing Townfolk." };
            }
            if (actor.banishesLeft <= 0) {
              return { valid: false, code: "NO_BANISHES", message: "No Banish charges left." };
            }
          }
          return { valid: true };
        }

        const meta = NIGHT_TRIAL_ROLES[actor.role];
        if (!meta.hasNightTarget) {
          return { valid: false, code: "NO_NIGHT_POWER", message: `${meta.name} does not pick a night target.` };
        }
        if (state.jailedUserId === actorId) {
          return { valid: false, code: "JAILED", message: "You are detained in the Warden's cell tonight!" };
        }
        if (action.targetUserId === null) return { valid: true };

        const target = getPlayer(state, action.targetUserId);
        if (!target || !target.alive) {
          return { valid: false, code: "INVALID_TARGET", message: "Choose a living player." };
        }
        if (target.userId === actorId) {
          if (!meta.canSelfTarget) {
            return { valid: false, code: "NO_SELF_TARGET", message: "You cannot target yourself." };
          }
          if (actor.role === "healer" && actor.selfHealsLeft <= 0) {
            return { valid: false, code: "NO_SELF_HEAL", message: "You already used your 1 self-heal." };
          }
        }
        if (actor.role === "healer" && target.mayorRevealed) {
          return { valid: false, code: "MAYOR_NO_HEAL", message: "A revealed Mayor cannot be healed." };
        }
        if (!meta.canTargetAllies && actor.faction === "syndicate" && target.faction === "syndicate") {
          return { valid: false, code: "NO_ALLY_TARGET", message: "You cannot target a fellow Syndicate member." };
        }
        return { valid: true };
      }

      case "WARDEN_SELECT_DETAINEE": {
        if (!actor.alive || actor.role !== "warden") {
          return { valid: false, code: "NOT_WARDEN", message: "Only the living Warden can detain someone." };
        }
        if (state.phase !== "DISCUSSION" && state.phase !== "VOTING") {
          return { valid: false, code: "NOT_DAY", message: "Pick your detainee during Discussion or Voting." };
        }
        if (action.targetUserId !== null) {
          const target = getPlayer(state, action.targetUserId);
          if (!target || !target.alive || target.userId === actorId) {
            return { valid: false, code: "INVALID_DETAINEE", message: "Pick another living player to detain tonight." };
          }
        }
        return { valid: true };
      }

      case "MAYOR_REVEAL": {
        if (!actor.alive || actor.role !== "mayor") {
          return { valid: false, code: "NOT_MAYOR", message: "Only the living Mayor can reveal." };
        }
        if (actor.mayorRevealed) {
          return { valid: false, code: "ALREADY_REVEALED", message: "You already revealed as Mayor!" };
        }
        if (state.phase !== "DISCUSSION" && state.phase !== "VOTING") {
          return { valid: false, code: "NOT_DAY", message: "You can reveal during Discussion or Voting." };
        }
        return { valid: true };
      }

      case "ACCUSE_VOTE": {
        if (!actor.alive) {
          return { valid: false, code: "ELIMINATED", message: "Eliminated players cannot accuse." };
        }
        if (state.phase !== "VOTING") {
          return { valid: false, code: "NOT_VOTING", message: "Accusations are only open during Voting." };
        }
        if (action.targetUserId !== null) {
          const target = getPlayer(state, action.targetUserId);
          if (!target || !target.alive || target.userId === actorId) {
            return { valid: false, code: "INVALID_ACCUSED", message: "Pick another living suspect." };
          }
        }
        return { valid: true };
      }

      case "CAST_VERDICT": {
        if (!actor.alive) {
          return { valid: false, code: "ELIMINATED", message: "Eliminated players cannot vote on verdicts." };
        }
        if (state.phase !== "JUDGEMENT" || !state.activeTrial) {
          return { valid: false, code: "NOT_JUDGEMENT", message: "Verdicts can only be cast during Judgement." };
        }
        if (state.activeTrial.accusedId === actorId) {
          return { valid: false, code: "ACCUSED_CANNOT_VOTE", message: "You cannot vote on your own trial." };
        }
        return { valid: true };
      }

      case "UPDATE_CASEBOOK": {
        if (!actor.alive) {
          return { valid: false, code: "ELIMINATED", message: "Your Casebook is locked once you are eliminated." };
        }
        return { valid: true };
      }

      case "SET_GHOST_BET": {
        if (actor.alive) {
          return { valid: false, code: "MUST_BE_GHOST", message: "Ghost Bets are for eliminated players watching from the Spirit Lounge." };
        }
        for (const tid of action.targetUserIds) {
          const t = getPlayer(state, tid);
          if (!t || !t.alive) {
            return { valid: false, code: "INVALID_BET", message: "Ghost Bets must target living players." };
          }
        }
        return { valid: true };
      }

      case "READY_NEXT": {
        if (!actor.alive) {
          return { valid: false, code: "ELIMINATED", message: "Only living players can fast-forward phases." };
        }
        if (
          (state.phase === "TRIAL_DEFENSE" || state.phase === "LAST_WORDS") &&
          state.activeTrial?.accusedId !== actorId
        ) {
          return { valid: false, code: "ONLY_ACCUSED", message: "Only the accused can finish their speech early." };
        }
        if (state.phase === "VOTING" || state.phase === "JUDGEMENT") {
          return { valid: false, code: "NO_SKIP", message: "Cast your vote during Voting & Judgement." };
        }
        return { valid: true };
      }
    }
  },

  applyAction(state: NightTrialState, actorId: string, action: NightTrialAction) {
    const next = cloneState(state);
    const events: NightTrialEvent[] = [];
    const actor = getPlayer(next, actorId)!;

    switch (action.type) {
      case "SET_NIGHT_TARGET": {
        if (!actor.alive && next.pendingHaunts[actorId]) {
          actor.nightTargetId = action.targetUserId;
        } else if (actor.role === "warden") {
          actor.nightSubAction = action.subAction === "banish" ? "banish" : "spare";
        } else {
          actor.nightTargetId = action.targetUserId;
          if (actor.role === "framer") {
            actor.nightSubAction = action.subAction === "hush" ? "hush" : "frame";
          }
        }
        break;
      }

      case "WARDEN_SELECT_DETAINEE": {
        actor.dayDetainTargetId = action.targetUserId;
        break;
      }

      case "MAYOR_REVEAL": {
        actor.mayorRevealed = true;
        addLog(
          next,
          `🏛️ ${actor.displayName} has revealed themselves as the MAYOR! Their vote now counts 3×!`,
          "gold"
        );
        events.push({
          type: "MAYOR_REVEALED",
          userId: actor.userId,
          displayName: actor.displayName,
        });
        // Check if existing accusations now cross threshold with 3x weight!
        if (next.phase === "VOTING") {
          const needed = getVotesNeededForTrial(next);
          const counts = countAccusationsByTarget(next);
          for (const [tid, votes] of counts.entries()) {
            if (votes >= needed) {
              const accused = getPlayer(next, tid);
              if (accused?.alive) {
                next.trialsToday += 1;
                next.activeTrial = {
                  accusedId: accused.userId,
                  accusedName: accused.displayName,
                  verdicts: {},
                  guiltyVotes: 0,
                  innocentVotes: 0,
                  abstainVotes: 0,
                  outcome: null,
                  guiltyVoterIds: [],
                };
                addLog(
                  next,
                  `⚖️ ${accused.displayName} has been called to the Trial Stand!`,
                  "trial"
                );
                events.push({
                  type: "TRIAL_STARTED",
                  accusedId: accused.userId,
                  accusedName: accused.displayName,
                });
                transitionToPhase(next, "TRIAL_DEFENSE", events);
                break;
              }
            }
          }
        }
        break;
      }

      case "ACCUSE_VOTE": {
        if (action.targetUserId === null || next.accusationVotes[actorId] === action.targetUserId) {
          delete next.accusationVotes[actorId];
        } else {
          next.accusationVotes[actorId] = action.targetUserId;
        }

        const needed = getVotesNeededForTrial(next);
        const counts = countAccusationsByTarget(next);
        for (const [tid, votes] of counts.entries()) {
          if (votes >= needed) {
            const accused = getPlayer(next, tid);
            if (accused?.alive) {
              next.trialsToday += 1;
              next.activeTrial = {
                accusedId: accused.userId,
                accusedName: accused.displayName,
                verdicts: {},
                guiltyVotes: 0,
                innocentVotes: 0,
                abstainVotes: 0,
                outcome: null,
                guiltyVoterIds: [],
              };
              addLog(
                next,
                `⚖️ ${accused.displayName} has been called to the Trial Stand!`,
                "trial"
              );
              events.push({
                type: "TRIAL_STARTED",
                accusedId: accused.userId,
                accusedName: accused.displayName,
              });
              transitionToPhase(next, "TRIAL_DEFENSE", events);
              break;
            }
          }
        }
        break;
      }

      case "CAST_VERDICT": {
        if (next.activeTrial) {
          next.activeTrial.verdicts[actorId] = action.verdict;
          checkAllActedFastForward(next, events);
        }
        break;
      }

      case "UPDATE_CASEBOOK": {
        // Strictly sanitize all Casebook text with family-friendly profanity filter!
        const cleanedLines: string[] = [];
        for (const rawLine of action.lines.slice(0, 12)) {
          const trimmed = rawLine.trim().slice(0, 120);
          if (!trimmed) continue;
          const mod = censorChatMessage(trimmed);
          if (!mod.blocked && mod.censored.trim()) {
            cleanedLines.push(mod.censored.trim().slice(0, 120));
          }
        }
        actor.casebookLines = cleanedLines;
        if (action.customNote !== undefined) {
          const rawNote = action.customNote.trim().slice(0, 180);
          if (!rawNote) {
            actor.customNote = "";
          } else {
            const mod = censorChatMessage(rawNote);
            if (!mod.blocked) {
              actor.customNote = mod.censored.trim().slice(0, 180);
            }
          }
        }
        break;
      }

      case "SET_GHOST_BET": {
        actor.ghostBetIds = Array.from(new Set(action.targetUserIds)).slice(0, 2);
        break;
      }

      case "READY_NEXT": {
        if (!next.readyNextIds.includes(actorId)) {
          next.readyNextIds.push(actorId);
        }
        checkAllActedFastForward(next, events);
        break;
      }
    }

    return { state: next, events };
  },

  onTurnTimeout(state: NightTrialState) {
    const next = cloneState(state);
    const events: NightTrialEvent[] = [];
    if (next.phase !== "FINISHED") {
      advancePhaseInternal(next, events);
    }
    return { state: next, events };
  },

  getPublicState(state: NightTrialState): NightTrialPublicState {
    const isFinished = state.phase === "FINISHED";
    const counts = countAccusationsByTarget(state);
    const revealVerdicts =
      state.phase === "LAST_WORDS" || state.phase === "EXILE_REVEAL" || isFinished;

    return {
      config: state.config,
      dayNumber: state.dayNumber,
      phase: state.phase,
      phaseDurationSec: state.phaseDurationSec,
      roleDeckSummary: summarizeRoleDeck(state.players.map((p) => p.role)),
      players: state.players.map((p) => {
        const showSecret = !p.alive || p.mayorRevealed || isFinished;
        const showCasebook = !p.alive || isFinished;
        let hasActed = false;
        if (state.phase === "VOTING") {
          hasActed = Boolean(state.accusationVotes[p.userId]);
        } else if (state.phase === "JUDGEMENT" && state.activeTrial) {
          hasActed = Boolean(state.activeTrial.verdicts[p.userId]);
        } else if (
          state.phase === "NIGHT" ||
          state.phase === "DISCUSSION" ||
          state.phase === "DAWN_REVEAL" ||
          state.phase === "EXILE_REVEAL"
        ) {
          hasActed = state.readyNextIds.includes(p.userId);
        }

        return {
          userId: p.userId,
          displayName: p.displayName,
          seatIndex: p.seatIndex,
          avatarConfig: p.avatarConfig as AvatarConfig | undefined,
          alive: p.alive,
          eliminatedDay: p.eliminatedDay,
          eliminatedReason: p.eliminatedReason,
          mayorRevealed: p.mayorRevealed,
          revealedRole: showSecret ? p.role : null,
          revealedFaction: showSecret ? p.faction : null,
          publicCasebook: showCasebook ? [...p.casebookLines] : null,
          publicCustomNote: showCasebook ? p.customNote : null,
          accusationCount: counts.get(p.userId) ?? 0,
          hasActed,
        };
      }),
      aliveCount: getAlivePlayers(state).length,
      votesNeededForTrial: getVotesNeededForTrial(state),
      accusationVotes: { ...state.accusationVotes },
      trialsToday: state.trialsToday,
      activeTrial: state.activeTrial
        ? {
            accusedId: state.activeTrial.accusedId,
            accusedName: state.activeTrial.accusedName,
            votedUserIds: Object.keys(state.activeTrial.verdicts),
            verdictsRevealed: revealVerdicts ? { ...state.activeTrial.verdicts } : null,
            guiltyVotes: revealVerdicts ? state.activeTrial.guiltyVotes : 0,
            innocentVotes: revealVerdicts ? state.activeTrial.innocentVotes : 0,
            abstainVotes: revealVerdicts ? state.activeTrial.abstainVotes : 0,
            outcome: revealVerdicts ? state.activeTrial.outcome : null,
          }
        : null,
      lastDawnEliminations: state.lastDawnEliminations,
      lastExiled: state.lastExiled,
      readyNextCount: state.readyNextIds.length,
      readyNextNeeded: getReadyNeededCount(state),
      winningFaction: state.winningFaction,
      winnerIds: [...state.winnerIds],
      winHeadline: state.winHeadline,
      log: state.log.slice(-30),
    };
  },

  getPrivateState(state: NightTrialState, playerId: string): NightTrialPrivateState {
    const p = getPlayer(state, playerId);
    if (!p) {
      return {
        userId: playerId,
        role: "inspector",
        faction: "town",
        alive: false,
        isHushedToday: false,
        mayorRevealed: false,
        selfHealsLeft: 0,
        banishesLeft: 0,
        banishLocked: false,
        syndicateTeammates: [],
        casebookLines: [],
        customNote: "",
        nightFeedback: [],
        nightTargetId: null,
        nightSubAction: null,
        dayDetainTargetId: null,
        isJailedTonight: false,
        jailedPrisoner: null,
        hauntCandidates: [],
        ghostBetIds: [],
        myAccusationTargetId: null,
        myVerdict: null,
        hasReadiedNext: false,
      };
    }

    const syndicateTeammates =
      p.faction === "syndicate"
        ? state.players
            .filter((other) => other.faction === "syndicate")
            .map((other) => ({
              userId: other.userId,
              displayName: other.displayName,
              role: other.role,
              alive: other.alive,
            }))
        : [];

    const isJailedTonight = state.phase === "NIGHT" && state.jailedUserId === p.userId;
    const jailedPrisoner =
      state.phase === "NIGHT" && state.jailerUserId === p.userId && state.jailedUserId
        ? (() => {
            const target = getPlayer(state, state.jailedUserId);
            return target ? { userId: target.userId, displayName: target.displayName } : null;
          })()
        : null;

    const hauntCandidates = (state.pendingHaunts[p.userId] ?? [])
      .map((id) => getPlayer(state, id))
      .filter((cand): cand is NightTrialPlayer => Boolean(cand && cand.alive))
      .map((cand) => ({ userId: cand.userId, displayName: cand.displayName }));

    return {
      userId: p.userId,
      role: p.role,
      faction: p.faction,
      alive: p.alive,
      isHushedToday: p.hushedUntilEndOfDay === state.dayNumber,
      mayorRevealed: p.mayorRevealed,
      selfHealsLeft: p.selfHealsLeft,
      banishesLeft: p.banishesLeft,
      banishLocked: p.banishLocked,
      syndicateTeammates,
      casebookLines: [...p.casebookLines],
      customNote: p.customNote,
      nightFeedback: [...p.nightFeedback],
      nightTargetId: p.nightTargetId,
      nightSubAction: p.nightSubAction,
      dayDetainTargetId: p.dayDetainTargetId,
      isJailedTonight,
      jailedPrisoner,
      hauntCandidates,
      ghostBetIds: [...p.ghostBetIds],
      myAccusationTargetId: state.accusationVotes[p.userId] ?? null,
      myVerdict: state.activeTrial?.verdicts[p.userId] ?? null,
      hasReadiedNext: state.readyNextIds.includes(p.userId),
    };
  },

  getDisplayState(state: NightTrialState): NightTrialDisplayState {
    return {
      ...NightTrialModule.getPublicState(state),
      privateState: null,
    };
  },

  isGameCompleted(state: NightTrialState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: NightTrialState): GameResultSummary | null {
    if (state.phase !== "FINISHED") return null;
    const winnerSet = new Set(state.winnerIds);

    const scored = state.players
      .map((p) => {
        const isWinner = winnerSet.has(p.userId);
        const score =
          (isWinner ? 50 : 10) +
          p.stats.nightsSurvived * 6 +
          p.stats.cluesFound * 8 +
          p.stats.savesMade * 15 +
          p.stats.eliminationsCaused * 12 +
          p.stats.correctAccusations * 10 +
          p.stats.correctGhostBets * 10 +
          (p.stats.tricksterExiled ? 40 : 0);
        const meta = NIGHT_TRIAL_ROLES[p.role];
        return {
          userId: p.userId,
          displayName: p.displayName,
          score,
          isWinner,
          roleLabel: `${meta.emoji} ${meta.name}`,
        };
      })
      .sort((a, b) => Number(b.isWinner) - Number(a.isWinner) || b.score - a.score);

    const teamLabel =
      state.winningFaction === "town"
        ? "Townfolk"
        : state.winningFaction === "syndicate"
          ? "Syndicate"
          : state.winningFaction === "neutral"
            ? "Lone Wolf"
            : "Draw";

    return {
      winningTeam: teamLabel,
      headline: state.winHeadline ?? "The Night Trial has concluded!",
      players: scored,
    };
  },
};
