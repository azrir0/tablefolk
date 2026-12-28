import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const BISTRO_PASS_TUTORIAL_META = {
  title: "Chef Pass",
  botCount: 3,
  botSummary: "1 + 3 Sous-Chef Bots · 3-Wave Cozy Service",
  quickPitch:
    "Flick ingredients Left & Right across your shared wooden table, slash/stir/sizzle on the Prep Board, and earn 3 Michelin Stars!",
} as const;

export interface BistroPassGuideInput {
  phase: string;
  wave: 1 | 2 | 3;
  hearts: number;
  maxHearts: number;
  totalDishesServed: number;
  myDishesCompleted: number;
  myItemsPassed: number;
  myPrepsDone: number;
  myCounterCount: number;
  hasReadyToPlate: boolean;
  hasNeedsPrep: boolean;
  hasTeammateRelayItem: boolean;
  hasCompostableClutter: boolean;
  firstMissingIngredientName: string | null;
  compassEnabled: boolean;
  outcome: "victory" | "defeat" | null;
  michelinStars: 0 | 1 | 2 | 3;
}

export function buildBistroPassGuide(ctx: BistroPassGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const platedOrCompleted = ctx.myDishesCompleted > 0 || ctx.totalDishesServed >= 1;
  const passedAny = ctx.myItemsPassed > 0;
  const reachedWave2 = ctx.wave >= 2 || ctx.myPrepsDone > 0;

  const steps: GuidedCoachStep[] = [
    {
      id: "bp-1",
      shortTitle: "Serving Plate",
      done: platedOrCompleted || passedAny,
      targetId: "bp-ticket",
      title: "Check Your Ceramic Serving Plate & Timer",
      instruction:
        "Your active timed Dish sits right on your oak table! Watch the countdown bar and missing ingredients — your pantry mostly drops ingredients needed by OTHER chefs around the ring.",
      actionChip: "Read the needed items on your Plate above",
      tip: "Tap any missing ingredient medallion on your plate to shout an instant request!",
    },
    {
      id: "bp-2",
      shortTitle: "Flick ← / →",
      done: passedAny,
      targetId: "bp-pass",
      title: "Flick Ingredients Left (←) or Right (→) Off Your Table",
      instruction:
        "Grab any loose ingredient on your wooden table and flick or drag it across the Left or Right pass edge to slide it straight onto a neighbor's table!",
      actionChip: "Drag or flick a teammate's item off the ← or → table edge",
      tip: "Passing along the shortest path around the ring earns extra Relay Hero points!",
    },
    {
      id: "bp-3",
      shortTitle: "Prep & Plate",
      done: platedOrCompleted,
      targetId: "bp-counter",
      title: "Prep on the Board & Drag onto Your Plate!",
      instruction:
        "When an ingredient matching your dish lands on your table, drag it up onto your Ceramic Plate! In Waves 2 & 3, drop amber items onto the Prep Board (or tap them) to Slash, Stir, or Sizzle first.",
      actionChip: "Drag a glowing green match up onto your Plate",
      tip: "Keep fewer than 6 items on your table — drag unneeded clutter into the corner Compost crock so incoming passes never bounce!",
    },
    {
      id: "bp-4",
      shortTitle: "Ring & Shouts",
      done: reachedWave2 || ctx.totalDishesServed >= 3,
      targetId: "bp-ring",
      title: "Watch the Kitchen Ring & Shout Pills",
      instruction:
        "Glance at the Kitchen Ring up top to see every chef's timer, counter fill, and needed ingredients — and tap 1-click Shout Pills below your counter to coordinate fast!",
      actionChip: "Watch neighbor bubbles & try a Shout Pill",
      tip: "Sous-Chef Bots listen to the ring too and will relay your missing ingredients right to your counter!",
    },
    {
      id: "bp-5",
      shortTitle: "3 Waves & ★",
      done: isComplete,
      targetId: "bp-hud",
      title: "Clear All 3 Waves & Protect Your 5 Hearts!",
      instruction:
        "Serve Appetizers (Wave 1), Main Courses (Wave 2), and Grand Dessert Rush (Wave 3) together! Expired tickets cost 1 Heart — finish with 4–5 Hearts for 3 Michelin Stars!",
      actionChip: "Serve dishes fast to build Combo Streaks!",
      tip: "Switch to Chaos Mode at café tables to hide Compass arrows for an extra-spicy challenge!",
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
    liveTitle =
      ctx.outcome === "victory"
        ? `Service Complete! ${"★".repeat(ctx.michelinStars)} Michelin Rating!`
        : "Dinner Rush Complete — Ready for Rematch!";
    liveInstruction =
      ctx.outcome === "victory"
        ? "Bravo, Chef! You mastered tabletop flick passing, tactile Prep gestures, table space management, and 3-wave teamwork."
        : "Great warm-up! Keep your table clear under 6/6 items and flick urgent ingredients early — try a rematch or invite friends!";
    liveActionChip = "Check MVP Awards, Play Again, or Exit Tutorial";
    liveTip = "Chef Pass shines with 3–8 friends at the café — try Chaos Mode once you're warmed up!";
    liveTargetId = "bp-hud";
  } else if (ctx.phase === "WAVE_INTERMISSION") {
    liveStepIndex = 4;
    liveTitle = `Wave ${ctx.wave} Cleared! Next Course Coming Up!`;
    liveInstruction =
      ctx.wave === 1
        ? "Get ready for Wave 2 (Main Courses): dishes need 3 ingredients and introduce hands-on Prep gestures (Slash, Stir, or Sizzle) before plating!"
        : "Get ready for Wave 3 (Grand Dessert Rush): 3–4 ingredient desserts and brisk timers — keep combos rolling!";
    liveActionChip = "Catch your breath — fresh dishes incoming!";
    liveTip = "Your table clears automatically between waves so you start every course spotless!";
    liveTargetId = "bp-hud";
  } else if (ctx.myCounterCount >= 6) {
    liveStepIndex = 2;
    liveTitle = "Table Full (6/6)! Clear Space Right Away!";
    liveInstruction =
      "When 6 items crowd your table, neighbors CANNOT pass ingredients to you! Drag a match onto your Plate, flick an item Left/Right, or drag clutter into the corner Compost crock right now!";
    liveActionChip = "Plate, Flick ←/→, or drag clutter to Compost";
    liveTip = "Keeping 1–2 free spaces on your wood keeps the whole kitchen ring flowing smoothly!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasReadyToPlate) {
    liveStepIndex = 2;
    liveTitle = "Match Ready! Drag It onto Your Plate!";
    liveInstruction =
      "A glowing green ingredient on your wooden table matches your active Dish — drag or flick it up onto your Ceramic Serving Plate right now!";
    liveActionChip = "Drag the green-ringed ingredient up onto your Plate";
    liveTip = "Completing dishes back-to-back builds a fiery Kitchen Combo Streak!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasNeedsPrep) {
    liveStepIndex = 2;
    liveTitle = "Hands-On Prep Required Before Plating!";
    liveInstruction =
      "An amber-ringed ingredient on your table matches your dish, but needs prep first! Drag it to the Prep Board (or tap it) to Slash, Stir, or Sizzle — then drag it onto your Plate!";
    liveActionChip = "Drop amber item on Prep Board (or tap), then Plate";
    liveTip = "You can even prep an ingredient on your Prep Board before flicking it to a teammate!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasTeammateRelayItem) {
    liveStepIndex = 1;
    liveTitle = "Relay Time! Flick That Ingredient Across the Table!";
    liveInstruction = ctx.compassEnabled
      ? "Look for the ← or → Supply Compass ribbon on your table items! Grab and flick Left or Right across the open table edge to slide it down the shortest path."
      : "Check the Left & Right table edges to see what your neighbors need, then grab and flick matching ingredients across!";
    liveActionChip = "Grab & flick an ingredient off the ← or → table edge";
    liveTip = "Even if a chef is 2 seats away, your adjacent neighbor will flick it right along!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasCompostableClutter && ctx.myCounterCount >= 4) {
    liveStepIndex = 2;
    liveTitle = "Compost Unneeded Clutter to Stay Open!";
    liveInstruction =
      "Nobody around the table currently needs one of your items — drag it into the bottom-right Compost crock so your table stays open for incoming passes!";
    liveActionChip = "Drag unneeded clutter into the corner Compost bin";
    liveTip = "Staying tidy earns the Cleanest Counter MVP award at the end of service!";
    liveTargetId = "bp-counter";
  } else {
    liveStepIndex = platedOrCompleted ? 3 : 0;
    liveTitle = ctx.firstMissingIngredientName
      ? `Call Out for ${ctx.firstMissingIngredientName} & Watch Your Lanes!`
      : "Watch Incoming Passes from Left & Right!";
    liveInstruction = ctx.firstMissingIngredientName
      ? `Your teammates are relaying ${ctx.firstMissingIngredientName} around the ring! Tap the "Need ${ctx.firstMissingIngredientName}!" Shout Pill below (or directly on your Dish Ticket) to alert the crew.`
      : "Your Sous-Chef Bots are passing ingredients around the kitchen ring — get ready to Plate or Relay the next drop!";
    liveActionChip = ctx.firstMissingIngredientName
      ? `Tap "Need ${ctx.firstMissingIngredientName}!" or watch incoming lanes`
      : "Watch the Kitchen Ring & Pass Lanes";
    liveTip = "The Anti-Softlock Pantry always drops missing ingredients onto other chefs' counters!";
    liveTargetId = platedOrCompleted ? "bp-ring" : "bp-ticket";
  }

  return {
    gameSlug: "bistro-pass" as unknown as GuidedCoachModel["gameSlug"],
    gameTitle: BISTRO_PASS_TUTORIAL_META.title,
    botSummary: BISTRO_PASS_TUTORIAL_META.botSummary,
    isYourTurn: ctx.phase === "SERVING",
    isComplete,
    liveStepIndex,
    statusLabel: isComplete
      ? "SERVICE COMPLETE"
      : ctx.phase === "WAVE_INTERMISSION"
        ? `WAVE ${ctx.wave} CLEARED`
        : `WAVE ${ctx.wave}/3 · LIVE`,
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
