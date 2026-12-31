import {
  NIGHT_TRIAL_ROLES,
  type NightTrialAction,
  type NightTrialPhase,
  type NightTrialRoleId,
  type NightTrialPrivateState as Private,
  type NightTrialPublicPlayer as Player,
  type NightTrialPublicState as Board,
} from "@tablefolk/game-night-trial";

// Shared between the private briefing, the role deck and the café rulebook.
export const roleBrief: Record<NightTrialRoleId, string> = {
  inspector: "Check one player each night. The Boss looks innocent, and a framed player looks suspicious.",
  tracker: "Watch one doorstep tonight. At dawn you’ll see who visited that player.",
  healer:
    "Protect someone from an ambush. You can heal yourself once per match, but a revealed Mayor can’t be healed.",
  bodyguard:
    "Guard another player. Intercepting a lethal ambush costs you your life and takes the attacker down with you.",
  warden:
    "Choose a prisoner during discussion or voting. At night, question them in the Lantern Cell and decide whether to spare or banish them.",
  distractor: "Invite someone to tea to interrupt their night action. The Lone Wolf will strike back.",
  mayor:
    "Reveal yourself during discussion or voting to give your votes triple weight. You’ll lose the Healer’s protection.",
  boss: "Choose the Syndicate’s ambush target. You survive a basic attack and look innocent to the Inspector.",
  enforcer: "Carry out the Boss’s ambush. Pick a backup target in case the Boss can’t give the order.",
  framer: "Frame someone to make them look suspicious tonight, or hush them to stop them speaking tomorrow.",
  trickster:
    "Convince the Square to exile you. If you succeed, choose one guilty voter to haunt the next night.",
  lone_wolf:
    "Hunt one player each night. You survive basic attacks and strike back if the Distractor visits.",
};

export const phaseNames: Record<NightTrialPhase, string> = {
  ROLE_REVEAL: "Secret roles",
  NIGHT: "Night falls",
  DAWN_REVEAL: "Morning Gazette",
  DISCUSSION: "Town discussion",
  VOTING: "Accusations",
  TRIAL_DEFENSE: "Trial defense",
  JUDGEMENT: "Town verdict",
  LAST_WORDS: "Last words",
  EXILE_REVEAL: "Exile",
  FINISHED: "Trial complete",
};

type Choice = { label: string; action: NightTrialAction; selected: boolean };
const powers: Partial<Record<NightTrialRoleId, string>> = {
  inspector: "Inspect",
  tracker: "Watch",
  healer: "Heal",
  bodyguard: "Guard",
  distractor: "Distract",
  boss: "Ambush",
  enforcer: "Ambush",
  lone_wolf: "Hunt",
};

export function seatChoice(
  board: Board,
  me: Private | null,
  target: Player,
  detain: boolean,
  hush: boolean
): Choice | null {
  if (!me || !target.alive || board.phase === "FINISHED") return null;
  const id = target.userId;
  const self = id === me.userId;
  const nightTarget = (label: string): Choice => ({
    label,
    selected: me.nightTargetId === id,
    action: {
      type: "SET_NIGHT_TARGET",
      targetUserId: me.nightTargetId === id ? null : id,
      ...(me.role === "framer" ? { subAction: hush ? "hush" : "frame" } : {}),
    },
  });
  if (!me.alive) {
    if (board.phase === "NIGHT" && me.hauntCandidates.some((p) => p.userId === id))
      return nightTarget("Haunt");
    const selected = me.ghostBetIds.includes(id);
    const targetUserIds = selected
      ? me.ghostBetIds.filter((t) => t !== id)
      : [...me.ghostBetIds.slice(-1), id];
    return { label: "Ghost bet", selected, action: { type: "SET_GHOST_BET", targetUserIds } };
  }
  if (
    !self &&
    me.role === "warden" &&
    (board.phase === "DISCUSSION" || (board.phase === "VOTING" && detain))
  ) {
    const selected = me.dayDetainTargetId === id;
    return {
      label: "Detain",
      selected,
      action: { type: "WARDEN_SELECT_DETAINEE", targetUserId: selected ? null : id },
    };
  }
  if (!self && board.phase === "VOTING") {
    const selected = me.myAccusationTargetId === id;
    return { label: "Accuse", selected, action: { type: "ACCUSE_VOTE", targetUserId: selected ? null : id } };
  }
  const role = NIGHT_TRIAL_ROLES[me.role];
  if (board.phase !== "NIGHT" || me.isJailedTonight || !role.hasNightTarget) return null;
  if (self && (!role.canSelfTarget || (me.role === "healer" && !me.selfHealsLeft))) return null;
  if (me.role === "healer" && target.mayorRevealed) return null;
  if (!role.canTargetAllies && me.syndicateTeammates.some((m) => m.userId === id)) return null;
  return nightTarget(me.role === "framer" ? (hush ? "Hush" : "Frame") : powers[me.role] ?? "Select");
}

export function phasePrompt(board: Board, me: Private | null, detain: boolean, hush: boolean) {
  const { phase, activeTrial: trial, votesNeededForTrial: votes } = board;
  const name = trial?.accusedName;
  const accused = trial?.accusedId === me?.userId;
  if (phase === "FINISHED") return "All roles and Casebooks are now public.";
  if (me && !me.alive && phase === "NIGHT" && me.hauntCandidates.length)
    return "Haunt one of the voters who found you guilty.";
  if (phase === "DAWN_REVEAL") {
    const n = board.lastDawnEliminations.length;
    return n
      ? `${n} ${n === 1 ? "player" : "players"} fell overnight. Their Casebooks are public.`
      : "Everyone survived the night.";
  }
  if (phase === "TRIAL_DEFENSE" || phase === "LAST_WORDS")
    return accused && me
      ? me.isHushedToday
        ? "You’re hushed and can’t address the Square."
        : "Speak to the Square in Chat before time runs out."
      : `${name} has the floor. Follow the speech in Chat.`;
  if (phase === "JUDGEMENT")
    return me?.alive && !accused ? `Should ${name} be exiled?` : `The Square is deciding ${name}’s fate.`;
  if (phase === "EXILE_REVEAL") return `${board.lastExiled?.displayName} was exiled from the Square.`;
  if (me && !me.alive)
    return "Bet on up to two Syndicate members or the Lone Wolf. Each hit earns 10 points.";
  if (phase === "ROLE_REVEAL")
    return me ? roleBrief[me.role] : "The players are checking their secret roles.";
  if (phase === "VOTING")
    return me?.role === "warden" && detain
      ? "Choose tonight’s prisoner. Your accusation stays separate."
      : `${votes} votes put a suspect on trial.${me?.mayorRevealed ? " Your vote counts three times." : ""}`;
  if (phase === "DISCUSSION") {
    if (me?.role === "warden") return "Choose a prisoner for tonight or question the Square in Chat.";
    if (me?.isHushedToday) return "You’re hushed. Follow the debate and prepare to vote.";
    return "Compare clues in Chat before the vote.";
  }
  if (!me) return "The Square is quiet while players use their abilities.";
  if (me.isJailedTonight) return "You’re detained. Talk to the Warden in Chat.";
  if (me.role === "warden")
    return me.jailedPrisoner
      ? `Question ${me.jailedPrisoner.displayName} in the Lantern Cell.`
      : "No prisoner tonight. Prepare your Casebook.";
  if (me.role === "framer")
    return hush ? "Silence a player for the next day." : "Make a player look suspicious tonight.";
  if (me.role === "healer")
    return `Protect one player. ${me.selfHealsLeft ? "You can still heal yourself." : "Self-heal spent."}`;
  if (me.role === "inspector") return "Check a suspect’s alignment. The Boss appears innocent.";
  if (me.role === "tracker") return "Watch one doorstep to see who visits tonight.";
  if (me.role === "trickster" || me.role === "mayor")
    return "No night action. Prepare your Casebook for dawn.";
  if (me.faction === "syndicate") return "Choose an ambush target and coordinate in Chat.";
  return roleBrief[me.role];
}
