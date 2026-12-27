import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const SKILLET_RUSH_TUTORIAL_META = {
  title: "Skillet Rush",
  botCount: 1,
  botSummary: "1 + 1 Sous-Chef Bot · Random Procedural Kitchen",
  quickPitch:
    "Read the 6s blueprint, chop & sear orders, toss items across counters, wash plates, and survive the halfway twist!",
} as const;

export interface SkilletRushGuideInput {
  phase: "PREVIEW" | "SHIFT" | "FINISHED";
  mode: "coop" | "versus";
  seedCode: string;
  archetypeLabel: string;
  cuisineLabel: string;
  twistLabel: string;
  twistActive: boolean;
  myDishesServed: number;
  teamDishesServed: number;
  myChopsDone: number;
  myThrowsMade: number;
  myDishesWashed: number;
  hasHeldItem: boolean;
  hasFireActive: boolean;
  hasDirtyPlates: boolean;
  coopStars: 0 | 1 | 2 | 3;
}

export function buildSkilletRushGuide(ctx: SkilletRushGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const inShift = ctx.phase === "SHIFT" || isComplete;
  const didPrep = ctx.myChopsDone > 0 || ctx.hasHeldItem || ctx.teamDishesServed > 0;
  const servedOne = ctx.myDishesServed > 0 || ctx.teamDishesServed > 0;
  const usedExtra = ctx.myThrowsMade > 0 || ctx.myDishesWashed > 0 || ctx.twistActive;

  const steps: GuidedCoachStep[] = [
    {
      id: "srush-1",
      shortTitle: "Blueprint",
      done: inShift,
      targetId: "srush-kitchen",
      title: `Read Your Random Kitchen (${ctx.seedCode})`,
      instruction: `Every match generates a verified fair kitchen (${ctx.archetypeLabel} · ${ctx.cuisineLabel}). Use the 6-second Blueprint Preview to spot Crates, Chop Boards, Stoves, Sink & Serve!`,
      actionChip: "Spot Crates → Chop → Stove → Serve",
      tip: "Every random layout passes a BFS walkability & distance check, and scales 1–3★ stars to match path length!",
    },
    {
      id: "srush-2",
      shortTitle: "Orders",
      done: didPrep,
      targetId: "srush-orders",
      title: "Check the Leftmost Order Ticket",
      instruction:
        "Orders line up at the top! Serving the leftmost ticket first builds your Tip Streak Multiplier (×1 up to ×4) for huge tips.",
      actionChip: "Move with WASD/Joystick + Grab (Space)",
      tip: "Your Sous-Chef Bot teammate automatically helps chop, cook, wash plates & extinguish fires!",
    },
    {
      id: "srush-3",
      shortTitle: "Chop & Cook",
      done: servedOne,
      targetId: "srush-controls",
      title: "Grab, Chop, Cook & Plate Onto Clean Dishes",
      instruction:
        "Press Space (or Grab) to pick up / place items, and hold/tap E (or Action) to Chop on boards or Toss raw ingredients across counters! Pull pots/pans before they burn!",
      actionChip: "Space = Grab/Serve · E = Chop/Throw · Shift = Dash",
      tip: "Watch stoves closely — overcooked pans ignite fires! Grab the red Extinguisher and hold E to douse flames.",
    },
    {
      id: "srush-4",
      shortTitle: "Wash & Throw",
      done: usedExtra,
      targetId: "srush-shouts",
      title: "Wash Dirty Plates, Toss Ingredients & Call Shouts",
      instruction:
        "Served dishes return dirty at the Plate Return — drop them in the Sink and hold E to wash! Tap Shout Pills to coordinate with teammates.",
      actionChip: "Try E while holding a raw item to Toss it!",
      tip: "Press Shift (or Dash) to zip past teammates smoothly without ever getting stuck in a hallway.",
    },
    {
      id: "srush-5",
      shortTitle: "Mid Twist",
      done: isComplete,
      targetId: "srush-hud",
      title: `Survive the Halfway Twist (${ctx.twistLabel}) & Earn 3★!`,
      instruction:
        "Halfway through the shift, a Mid-Match Kitchen Twist activates! Finish strong to beat normalized star targets — then Replay Same Seed or roll a fresh random kitchen!",
      actionChip: "Beat the clock & earn 1–3★ stars!",
      tip: "Try Mirrored Versus (1v1 or 2v2) at café tables for identically mirrored random kitchens & synchronized orders!",
    },
  ];

  let liveStepIndex = 0;
  let liveTitle = steps[0]!.title;
  let liveInstruction = steps[0]!.instruction;
  let liveActionChip = steps[0]!.actionChip;
  let liveTip = steps[0]!.tip;
  let liveTargetId = steps[0]!.targetId;

  const syncFromStep = (idx: number) => {
    liveStepIndex = idx;
    const s = steps[idx]!;
    liveTitle = s.title;
    liveInstruction = s.instruction;
    liveActionChip = s.actionChip;
    liveTip = s.tip;
    liveTargetId = s.targetId;
  };

  if (isComplete) {
    liveStepIndex = 4;
    liveTitle =
      ctx.coopStars >= 2
        ? `Kitchen Service Complete! ${"★".repeat(ctx.coopStars)}`
        : "Shift Complete — Ready for Rematch!";
    liveInstruction = `Nice hustle on Seed ${ctx.seedCode}! Choose "Replay Same Kitchen" to beat your score on this exact layout, or "New Random Kitchen" for a fresh blueprint.`;
    liveActionChip = "Replay Same Seed, Roll New Kitchen, or Exit";
    liveTip = "In Mirrored Versus, both teams compete on exact mirror kitchens with the same order queue — 100% fair!";
    liveTargetId = "srush-hud";
  } else if (ctx.hasFireActive) {
    liveStepIndex = 2;
    liveTitle = "Fire Alert! Grab the Extinguisher!";
    liveInstruction =
      "A stove overcooked and caught fire! Pick up the red Fire Extinguisher with Space, face the burning tile, and hold/tap E to put it out before it spreads!";
    liveActionChip = "Space on Extinguisher → Hold E on Fire!";
    liveTip = "Pull simmering pots and seared patties onto clean plates as soon as the green bar fills!";
    liveTargetId = "srush-kitchen";
  } else if (ctx.phase === "PREVIEW") {
    syncFromStep(0);
  } else if (ctx.hasDirtyPlates && ctx.myDishesWashed === 0 && servedOne) {
    liveStepIndex = 3;
    liveTitle = "Dirty Plates Returned — Wash at the Sink!";
    liveInstruction =
      "Grab a dirty plate from the Return rack (Space), drop it into the blue Sink (Space), and hold/tap E with empty hands to wash it clean!";
    liveActionChip = "Return → Sink → Hold E to Wash";
    liveTip = "Clean plates stack right beside the sink once washed!";
    liveTargetId = "srush-kitchen";
  } else if (!didPrep) {
    syncFromStep(1);
  } else if (!servedOne) {
    syncFromStep(2);
  } else if (!usedExtra) {
    syncFromStep(3);
  } else {
    syncFromStep(4);
  }

  return {
    gameSlug: "skillet-rush",
    gameTitle: SKILLET_RUSH_TUTORIAL_META.title,
    botSummary: SKILLET_RUSH_TUTORIAL_META.botSummary,
    isYourTurn: !isComplete,
    isComplete,
    statusLabel: isComplete
      ? "SHIFT COMPLETE"
      : ctx.phase === "PREVIEW"
        ? "BLUEPRINT PREVIEW"
        : ctx.twistActive
          ? `TWIST · ${ctx.twistLabel.toUpperCase()}`
          : "SHIFT LIVE",
    steps,
    liveStepIndex,
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
  };
}
