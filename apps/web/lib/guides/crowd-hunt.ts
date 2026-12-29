import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const CROWD_HUNT_TUTORIAL_META = {
  title: "Crowd Hunt",
  botCount: 3,
  botSummary: "1 + 3 Bots · 3 Rotating Venues & Seekers",
  quickPitch:
    "Hide in plain sight among 35+ bustling NPCs and finish 3 secret room tasks, or patrol as a Seeker with 5 Strikes — every real capture adds +20s to the hunt!",
} as const;

export interface CrowdHuntGuideInput {
  phase: string;
  roundNumber: number;
  totalRounds: number;
  venueName: string;
  myRole: "seeker" | "hider";
  myJailed: boolean;
  myActivity: string;
  strikesRemaining: number;
  maxStrikes: number;
  hidersJailed: number;
  hidersTotal: number;
  /** Private: local Hider's own task progress (0/0 for Seekers). */
  myTasksCompleted?: number;
  myTasksTotal?: number;
  nextTaskLabel?: string | null;
  /** Public aggregate: whole Hider team task progress. */
  teamTasksCompleted?: number;
  teamTasksTotal?: number;
}

export function buildCrowdHuntGuide(ctx: CrowdHuntGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const blendedOnce = ctx.myActivity !== "none";
  const round2Plus = ctx.roundNumber >= 2;
  const myTasksDone = ctx.myTasksCompleted ?? 0;
  const myTasksTotal = ctx.myTasksTotal ?? 0;
  const teamDone = ctx.teamTasksCompleted ?? 0;
  const teamTotal = ctx.teamTasksTotal ?? 0;
  const taskProgressSeen = myTasksDone > 0 || teamDone > 0;

  const steps: GuidedCoachStep[] = [
    {
      id: "ch-1",
      shortTitle: "Disguise",
      done: ctx.phase !== "HEAD_START" || round2Plus,
      targetId: "ch-hud",
      title: "Spot Your Role & 7-Second Head Start",
      instruction:
        "Every round assigns Hiders random guest disguises shared by dozens of NPCs across partitioned rooms! Hiders get 7 seconds to blend in while Seekers wait in the Guard Post.",
      actionChip: "Look for the green/gold ring marking YOU on the map",
      tip: "Player names stay hidden during the hunt — only movement & behavior give real players away!",
    },
    {
      id: "ch-2",
      shortTitle: "Blend / Hunt",
      done: blendedOnce || ctx.hidersJailed > 0 || round2Plus,
      targetId: "ch-controls",
      title: "Act Like an NPC — or Spot Weird Movement",
      instruction:
        "As a Hider, walk at normal speed and press E (or Blend) near seats, counters, or shelves to Sit, Sip, Browse, or Wave like an NPC! As a Seeker, watch closely for unnatural turns or sudden sprints.",
      actionChip: "Move with WASD/Joystick · Press E to Blend or Space to Capture",
      tip: "Sprinting (Shift) is fast, but NPCs NEVER sprint — use it only in emergencies or chases!",
    },
    {
      id: "ch-tasks",
      shortTitle: "Hider Tasks",
      done: taskProgressSeen || ctx.hidersJailed > 0 || round2Plus,
      targetId: "ch-hud",
      title: "Finish 3 Secret Room Tasks — or Get Noticed",
      instruction:
        "Every Hider gets 3 private tasks in 3 different rooms (like Sip at the Espresso Bar). Follow the gold beacon and edge arrow only YOU can see, then hold the matching activity for 2.4s. If every free Hider finishes their tasks, Hiders win instantly!",
      actionChip: "Watch the Tasks chip · press E (Do Task!) on a glowing beacon",
      tip: "Camping in one spot for 32s with tasks left makes you *ahem* and *fidget* — a tell Seekers can spot!",
    },
    {
      id: "ch-3",
      shortTitle: "Strikes, Jail & +20s",
      done: ctx.hidersJailed > 0 || ctx.strikesRemaining < ctx.maxStrikes || round2Plus,
      targetId: "ch-strikes",
      title: "5 Shared Strikes, Jail & +20s Capture Bonus",
      instruction:
        "Capturing a real Hider sends them behind bars in the Jail Cell AND adds +20 seconds to the hunt clock! Grabbing an innocent NPC costs 1 of 5 shared Strikes (no time bonus) — hit 0 and Hiders win immediately!",
      actionChip: "Keep an eye on the Strikes hearts, Jailed & Tasks counters up top",
      tip: "If you're put in Jail, tap Watch Cam to follow the action until the next round!",
    },
    {
      id: "ch-4",
      shortTitle: "3 Venues",
      done: isComplete,
      targetId: "ch-hud",
      title: "Rotate Across 3 Illustrated Venues!",
      instruction:
        "Crowd Hunt plays 3 rotating rounds across different partitioned maps (Grand Bistro, Sunlit Library, Night Market, Art Gallery) with fresh Seekers each round!",
      actionChip: "Score points by escaping as Hider and capturing as Seeker",
      tip: "With 6–8 friends at a café table, 2 Seekers team up together!",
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
    liveTitle = "3-Round Hunt Complete!";
    liveInstruction =
      "Nice detective work and disguises! Check the scoreboard for captures, escapes, and survival scores — then invite friends to a café table for up to 8 players!";
    liveActionChip = "Review Standings, Rematch, or Return to Café";
    liveTip = "Crowd Hunt gets even wilder with 6–8 friends and 2 Seekers on Voice Chat!";
    liveTargetId = "ch-hud";
  } else if (ctx.phase === "ROUND_END") {
    liveStepIndex = 4;
    liveTitle = "Identity Reveal — Next Venue Incoming!";
    liveInstruction =
      "Every disguised Hider's real name is revealed on the map right now! Get ready to switch venues and rotate Seekers for the next round.";
    liveActionChip = "See who was hiding where before the next round starts";
    liveTip = "Every player earns points across all 3 rounds — escaping pays +150 pts, capturing pays +120 pts!";
    liveTargetId = "ch-hud";
  } else if (ctx.phase === "HEAD_START") {
    liveStepIndex = 0;
    liveTitle =
      ctx.myRole === "seeker"
        ? `Guard Post Locked — Prepare to Hunt (${ctx.venueName})`
        : `7-Second Head Start! Blend into ${ctx.venueName}!`;
    liveInstruction =
      ctx.myRole === "seeker"
        ? "You're the Seeker this round! As soon as the gate opens, patrol rooms, watch guest behavior, and press Space (or click a nearby guest) to Capture suspects."
        : "You're a Hider! Stroll casually into a room with other NPCs and press E (Blend) near a seat, counter, or display to fit right in! Your 3 secret task beacons glow gold on your screen only.";
    liveActionChip =
      ctx.myRole === "seeker"
        ? "Wait for the Guard Post barrier to open"
        : "Walk into a room and press E to Blend";
    liveTip = "You share your outfit with several NPCs — act calm and never panic-sprint unless spotted!";
    liveTargetId = "ch-controls";
  } else if (ctx.myRole === "seeker") {
    liveStepIndex = 3;
    liveTitle = `Seeker Duty · ${ctx.strikesRemaining}/${ctx.maxStrikes} Strikes Left`;
    liveInstruction =
      "Patrol through the partitioned rooms and watch for sudden sprints, awkward turns, or a guest who keeps *fidgeting* in one spot. Walk next to a suspect and press Space (or click them) to send them to Jail — every real capture adds +20s to your clock!";
    liveActionChip = "Approach a suspect and press Space or click to Capture";
    liveTip =
      teamTotal > 0
        ? `Hiders have finished ${teamDone}/${teamTotal} tasks — if they finish them all, they win! Don't guess blindly though: 5 wrong grabs also hands them the round.`
        : "Don't guess blindly — 5 wrong grabs on innocent NPCs hands the round to the Hiders!";
    liveTargetId = "ch-strikes";
  } else if (ctx.myJailed) {
    liveStepIndex = 3;
    liveTitle = "You're in Jail — Spectate Until Next Round!";
    liveInstruction =
      "You've been caught and locked in the venue's Jail Cell for this round! You can stroll inside the bars, drop an emote, or tap Watch Cam to follow the remaining chase!";
    liveActionChip = "Click Watch Cam to follow Seekers or Full Map";
    liveTip = "You keep every survival point earned before capture — next round starts fresh!";
    liveTargetId = "ch-controls";
  } else {
    liveStepIndex = myTasksTotal > 0 ? 2 : 1;
    if (myTasksTotal > 0 && myTasksDone < myTasksTotal) {
      liveTitle = `Hider Tasks ${myTasksDone}/${myTasksTotal} — Stay Hidden While You Work!`;
      liveInstruction = ctx.nextTaskLabel
        ? `Next task: ${ctx.nextTaskLabel}. Follow the gold edge arrow, stand on the glowing beacon, and press E (Do Task!) to hold the activity for 2.4s — NPCs do the same activities there, so you blend right in.`
        : "Follow the gold edge arrow to your next glowing beacon and press E (Do Task!) to hold the activity for 2.4s.";
      liveActionChip = "Walk to the beacon · press E to Do Task";
      liveTip = "Lingering 32s in one spot with tasks left triggers an *ahem* tell — keep moving between rooms!";
    } else {
      liveTitle = "Stay Hidden Until the Timer Hits Zero!";
      liveInstruction =
        myTasksTotal > 0
          ? `All your tasks are done! Team progress: ${teamDone}/${teamTotal}. Blend in with the NPCs — if every free Hider finishes, you win instantly.`
          : "Blend in with the 35+ NPCs! Press E near furniture to Sit, Sip, Browse, or Wave — or stroll smoothly between rooms through doorways when the Seeker looks away.";
      liveActionChip = "Walk naturally & press E to match nearby NPC activities";
      liveTip = "Hold Shift to Sprint only if a Seeker is closing in on you — sprinting blows your cover!";
    }
    liveTargetId = "ch-controls";
  }

  return {
    gameSlug: "crowd-hunt" as unknown as GuidedCoachModel["gameSlug"],
    gameTitle: CROWD_HUNT_TUTORIAL_META.title,
    botSummary: CROWD_HUNT_TUTORIAL_META.botSummary,
    isYourTurn: ctx.phase === "HEAD_START" || ctx.phase === "HUNTING",
    isComplete,
    liveStepIndex,
    statusLabel: isComplete
      ? "MATCH COMPLETE"
      : `ROUND ${ctx.roundNumber}/${ctx.totalRounds} · ${ctx.myRole.toUpperCase()}`,
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
