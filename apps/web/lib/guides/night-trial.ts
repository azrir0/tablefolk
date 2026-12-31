import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const NIGHT_TRIAL_TUTORIAL_META = {
  title: "Night Trial",
  botCount: 5,
  botSummary: "1 + 5 Bots · 6p Classic Trial Square",
  quickPitch:
    "Practice secret Night powers, logging clues in your Casebook, cross-examining suspects in Square Chat, and voting Guilty or Innocent on the Trial Stand!",
} as const;

export interface NightTrialGuideInput {
  phase: string;
  dayNumber: number;
  roleName: string;
  faction: "town" | "syndicate" | "neutral";
  alive: boolean;
  hasPickedNightTarget: boolean;
  nightPrompt: string;
  casebookLines: number;
  inJail: boolean;
  isOnStand: boolean;
  hasVotedVerdict: boolean;
}

export function buildNightTrialGuide(ctx: NightTrialGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const pastReveal = ctx.phase !== "ROLE_REVEAL";
  const pastNight1 =
    ctx.dayNumber >= 2 || (ctx.dayNumber === 1 && ctx.phase !== "ROLE_REVEAL" && ctx.phase !== "NIGHT");

  const steps: GuidedCoachStep[] = [
    {
      id: "nt-1",
      shortTitle: "Secret Role",
      done: pastReveal,
      targetId: "nt-header",
      title: `Your Secret Role: ${ctx.roleName}`,
      instruction:
        ctx.faction === "syndicate"
          ? "You belong to the Shadow Syndicate! Blend in by day, pick a fake Town claim in your Casebook, and coordinate a Night Strike in Syndicate Chat!"
          : ctx.faction === "neutral"
          ? "You play for your own Neutral victory! Read your secret win goal carefully — Tricksters win by getting exiled, while Lone Wolves eliminate everyone else!"
          : "You defend the Townfolk! Use your private Night ability each night, log your findings in your Casebook, and unmask every Syndicate & Neutral threat!",
      actionChip: "Check your secret role badge & faction goal",
      tip: "Never leak your private screen — if you cast to a TV, your role stays safely hidden on your phone!",
    },
    {
      id: "nt-2",
      shortTitle: "Night Action",
      done: ctx.hasPickedNightTarget || pastNight1,
      targetId: "nt-square",
      title: "Use Your Secret Night Power",
      instruction: ctx.nightPrompt,
      actionChip: "Check your available actions in the Square",
      tip: "The Warden chooses a prisoner during the day. At night they can speak privately in Chat.",
    },
    {
      id: "nt-3",
      shortTitle: "Casebook",
      done: ctx.casebookLines > 0 || ctx.dayNumber >= 2,
      targetId: "nt-casebook",
      title: "Record a clue",
      instruction:
        "Select a suggested clue to save it, or use Build a role claim to draft your own version. Saved notes become public if you fall.",
      actionChip: "Open Casebook and select a clue to save it",
      tip: "Use Preview post to check the excerpt. Post to Square shares it with everyone.",
    },
    {
      id: "nt-4",
      shortTitle: "Accuse & Trial",
      done: ctx.phase === "JUDGEMENT" || ctx.phase === "LAST_WORDS" || ctx.dayNumber >= 2,
      targetId: "nt-square",
      title: "Accuse Suspects & Vote the Verdict",
      instruction:
        "During Accusation Vote, tap a suspect to nominate them for the Trial Stand. Once on trial, hear their defense, then vote Guilty, Innocent, or Abstain!",
      actionChip: "Tap a suspect during Voting, then cast your Verdict",
      tip: "Watch out for the Trickster (Jester)! Exiling a Trickster hands them a win and lets them haunt 1 Guilty voter!",
    },
    {
      id: "nt-5",
      shortTitle: "Win the Square",
      done: isComplete,
      targetId: "nt-header",
      title: "Outwit the Bots & Claim Victory",
      instruction:
        "Cross-check every bot's claims against Morning Gazette kills and revealed Casebooks! Even if eliminated, you can hang out in the Ghost Lounge and place Ghost Bets for bonus points.",
      actionChip: "Finish the match to see every secret role revealed",
      tip: "Try Chaos Square (6–16 players) at the Grand Party Banquet table to unlock the Lone Wolf!",
    },
  ];

  let liveStepIndex = 0;
  let liveTitle = steps[0]!.title;
  let liveInstruction = steps[0]!.instruction;
  let liveActionChip = steps[0]!.actionChip;
  let liveTip = steps[0]!.tip;
  let liveTargetId = steps[0]!.targetId;

  if (isComplete) {
    liveStepIndex = 4;
    liveTitle = "Night Trial Practice Complete!";
    liveInstruction =
      "Well played! Every player's true role and Casebook is now revealed. Jump to a 5–16 player café table to outwit real friends!";
    liveActionChip = "Review roles, Rematch, or Return to Café";
    liveTip =
      "Night Trial also supports Living Room TV Cast — put the Town Square on your TV while phones act as secret role & Casebook controllers!";
    liveTargetId = "nt-header";
  } else if (!ctx.alive) {
    liveStepIndex = 4;
    liveTitle = "Ghost Lounge — Watch & Place Ghost Bets!";
    liveInstruction =
      "You've been eliminated, but your published Casebook lives on! Chat in the Ghost Lounge and tap up to 2 living suspects to place Ghost Bets (+10 bonus pts each if they're Syndicate or Lone Wolf!).";
    liveActionChip = "Tap living suspects to lock Ghost Bets";
    liveTip = "If you were exiled as the Trickster, pick a Guilty voter to Haunt during the next Night!";
    liveTargetId = "nt-square";
  } else if (ctx.phase === "ROLE_REVEAL") {
    liveStepIndex = 0;
    liveTitle = `Secret Role Dealt: ${ctx.roleName}!`;
    liveInstruction = "Read your role, then tap Ready";
    liveActionChip = "Tap Ready";
    liveTip = "Tap your badge to check your ability and goal.";
    liveTargetId = "nt-role";
  } else if (ctx.phase === "NIGHT") {
    liveStepIndex = 1;
    liveTitle = ctx.inJail
      ? "Inside the Lantern Cell — Speak to the Warden!"
      : ctx.hasPickedNightTarget
      ? "Target selected"
      : `Night ${ctx.dayNumber}: Choose Your Target!`;
    liveInstruction = ctx.inJail
      ? "The Warden pulled you into the Lantern Cell! Claim your role honestly in Jail Chat — you are safe from night attacks while jailed."
      : ctx.hasPickedNightTarget
      ? "Your target is selected. You can change it before dawn or open the Casebook to write a note."
      : ctx.nightPrompt;
    liveActionChip = ctx.inJail
      ? "Type in Lantern Cell Chat to convince the Warden"
      : ctx.hasPickedNightTarget
      ? "Update your Casebook before Dawn"
      : "Check the actions in the Square";
    liveTip =
      "Healer heals, Bodyguard intercepts lethal attacks, and Inspector checks if a suspect seems Suspicious!";
    liveTargetId = ctx.inJail ? "nt-chat" : "nt-square";
  } else if (ctx.phase === "DAWN_REVEAL") {
    liveStepIndex = 2;
    liveTitle = `Morning Gazette — Day ${ctx.dayNumber}`;
    liveInstruction =
      "Check who fell overnight and tap their Casebook icon to read their final clues! Log any private Night result you received into your own Casebook.";
    liveActionChip = "Open Casebook and select a clue to save it";
    liveTip =
      "Pay attention to missing night kills — a Healer save, Warden jail, or Lone Wolf Basic Defense may have stopped a strike!";
    liveTargetId = "nt-casebook";
  } else if (ctx.phase === "DISCUSSION") {
    liveStepIndex = 2;
    liveTitle = "Town Discussion — Compare Clues & Casebooks";
    liveInstruction =
      "Share your findings in Square Chat, tap Post to Square from your Casebook, or watch which bots contradict each other!";
    liveActionChip = "Use Square Chat or Post to Square from Casebook";
    liveTip = "If you're the Mayor, you can Reveal anytime during the day to gain 3× Voting Power!";
    liveTargetId = "nt-casebook";
  } else if (ctx.phase === "VOTING") {
    liveStepIndex = 3;
    liveTitle = "Accusation Vote — Put a Suspect on Trial!";
    liveInstruction =
      "Tap any suspicious player in the Town Square to cast your accusation vote. Once a suspect reaches majority votes, they take the Trial Stand!";
    liveActionChip = "Tap a suspect seat to cast an Accusation vote";
    liveTip = "You can change or cancel your vote anytime before majority is reached.";
    liveTargetId = "nt-square";
  } else if (ctx.phase === "TRIAL_DEFENSE") {
    liveStepIndex = 3;
    liveTitle = ctx.isOnStand
      ? "You're on the Trial Stand — Defend Yourself!"
      : "Trial Defense — Hear the Accused's Case";
    liveInstruction = ctx.isOnStand
      ? "Post your Casebook to Square Chat immediately and explain your night visits so the Town votes Innocent!"
      : "Read the accused player's defense and Casebook carefully before Judgement begins.";
    liveActionChip = ctx.isOnStand
      ? "Tap Post to Square & plead your case in Chat"
      : "Inspect the accused's claims in Square Chat";
    liveTip = "A fake Casebook that contradicts a Tracker's sighting is the fastest way to catch Syndicate!";
    liveTargetId = "nt-chat";
  } else if (ctx.phase === "JUDGEMENT") {
    liveStepIndex = 3;
    liveTitle = ctx.hasVotedVerdict
      ? "Verdict Cast — Awaiting Tallies!"
      : "Town Verdict — Vote Guilty, Innocent, or Abstain!";
    liveInstruction =
      "Cast your verdict in the Judge's Dock! If Guilty outnumbers Innocent, the accused is exiled after Last Words.";
    liveActionChip = "Tap Guilty, Innocent, or Abstain";
    liveTip =
      "Be careful voting Guilty on someone acting strangely on purpose — they might be the Trickster!";
    liveTargetId = "nt-square";
  } else {
    liveStepIndex = 3;
    liveTitle = "Last Words — Exile Pending";
    liveInstruction =
      "The Square has reached a Guilty verdict! Watch for their revealed role and Casebook as Dusk approaches.";
    liveActionChip = "Watch the role reveal before Night falls";
    liveTip = "Every revealed role narrows down who is still hiding in the shadows!";
    liveTargetId = "nt-square";
  }

  return {
    gameSlug: "night-trial",
    gameTitle: NIGHT_TRIAL_TUTORIAL_META.title,
    botSummary: NIGHT_TRIAL_TUTORIAL_META.botSummary,
    isYourTurn:
      ctx.alive &&
      (ctx.phase === "NIGHT" ||
        ctx.phase === "VOTING" ||
        ctx.phase === "JUDGEMENT" ||
        (ctx.phase === "TRIAL_DEFENSE" && ctx.isOnStand)),
    isComplete,
    liveStepIndex,
    statusLabel: isComplete ? "TRIAL COMPLETE" : `DAY ${ctx.dayNumber} · ${ctx.roleName.toUpperCase()}`,
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
