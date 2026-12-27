import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const BISTRO_PASS_TUTORIAL_META = {
  title: "Bistro Pass",
  botCount: 3,
  botSummary: "1 + 3 Sous-Chef Bots · 3-Wave Cozy Service",
  quickPitch:
    "Pass ingredients Left & Right around the kitchen ring, 1-tap Prep Wave 2 dishes & earn 3 Michelin Stars!",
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
      shortTitle: "Dish Ticket",
      done: platedOrCompleted || passedAny,
      targetId: "bp-ticket",
      title: "Check Your Active Dish Ticket & Timer",
      instruction:
        "Every chef has their own timed Dish Order! Watch the countdown bar and needed ingredients — your pantry chute mostly drops items for OTHER chefs around the ring.",
      actionChip: "Read your active dish slots above",
      tip: "Tap any missing ingredient pill right on your ticket to shout an instant request!",
    },
    {
      id: "bp-2",
      shortTitle: "Pass ← / →",
      done: passedAny,
      targetId: "bp-pass",
      title: "Slide Needed Ingredients Left (←) or Right (→)",
      instruction:
        "Check your Left & Right Neighbor Pass Lanes (and the Supply Compass arrow on each counter item) to relay ingredients around the table to whoever needs them!",
      actionChip: "Tap ← or → on an item needed by a teammate",
      tip: "Passing along the shortest path around the ring earns extra Relay Hero points!",
    },
    {
      id: "bp-3",
      shortTitle: "Prep & Plate",
      done: platedOrCompleted,
      targetId: "bp-counter",
      title: "1-Tap Prep & Plate onto Your Dish!",
      instruction:
        "When an ingredient matching your ticket lands on your 6-slot Prep Counter, tap Plate (green)! In Wave 2 & 3, tap Chop/Sear (amber) first to Prep it in 1 click.",
      actionChip: "Tap Plate (or Prep → Plate) on a glowing match",
      tip: "Keep your counter under 6/6 slots — compost unneeded clutter so teammates' passes never get blocked!",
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
        ? "Bravo, Chef! You mastered circular supply-chain passing, 1-tap Prep, counter management, and 3-wave teamwork."
        : "Great warm-up! Keep counters clear under 6/6 and pass urgent ingredients early — try a rematch or invite friends!";
    liveActionChip = "Check MVP Awards, Play Again, or Exit Tutorial";
    liveTip = "Bistro Pass shines with 3–8 friends at the café — try Chaos Mode once you're warmed up!";
    liveTargetId = "bp-hud";
  } else if (ctx.phase === "WAVE_INTERMISSION") {
    liveStepIndex = 4;
    liveTitle = `Wave ${ctx.wave} Cleared! Next Course Coming Up!`;
    liveInstruction =
      ctx.wave === 1
        ? "Get ready for Wave 2 (Main Courses): dishes need 3 ingredients and introduce 1-tap Prep (Chop/Sear/Boil) before plating!"
        : "Get ready for Wave 3 (Grand Dessert Rush): 3–4 ingredient desserts and brisk timers — keep combos rolling!";
    liveActionChip = "Catch your breath — fresh dishes incoming!";
    liveTip = "Your counter clears automatically between waves so you start every course spotless!";
    liveTargetId = "bp-hud";
  } else if (ctx.myCounterCount >= 6) {
    liveStepIndex = 2;
    liveTitle = "Counter Full (6/6)! Clear a Slot Right Away!";
    liveInstruction =
      "When your counter hits 6/6, neighbors CANNOT pass ingredients to you! Plate a match, pass an item Left/Right, or tap the Compost (🗑️) button on clutter right now!";
    liveActionChip = "Plate, Pass, or Compost (🗑️) an item below";
    liveTip = "Keeping 1–2 open counter slots keeps the whole kitchen ring flowing smoothly!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasReadyToPlate) {
    liveStepIndex = 2;
    liveTitle = "Match Ready! Plate It onto Your Dish!";
    liveInstruction =
      "A glowing green ingredient on your Prep Counter matches your active Dish Ticket — tap its Plate button right now to fill your order!";
    liveActionChip = "Tap green Plate on your Prep Counter";
    liveTip = "Completing dishes back-to-back builds a fiery Kitchen Combo Streak!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasNeedsPrep) {
    liveStepIndex = 2;
    liveTitle = "1-Tap Prep Required Before Plating!";
    liveInstruction =
      "A glowing amber ingredient on your counter matches your dish, but needs quick Prep first! Tap its amber Prep (🔪) button, then tap Plate!";
    liveActionChip = "Tap amber Prep (🔪), then green Plate";
    liveTip = "You can even pre-prep an ingredient before passing it to a teammate to be a hero!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasTeammateRelayItem) {
    liveStepIndex = 1;
    liveTitle = "Relay Time! Pass That Ingredient to Your Team!";
    liveInstruction = ctx.compassEnabled
      ? "Look for the ← or → Supply Compass badge on your counter items! Tap ← (Pass Left) or → (Pass Right) to slide it down the shortest path to a chef who needs it."
      : "Check the Left & Right Neighbor Request Badges to see who needs your counter items, then tap ← or → to slide them along!";
    liveActionChip = "Tap ← or → on an item on your counter";
    liveTip = "Even if a chef is 2 seats away, your adjacent neighbor will relay it right along!";
    liveTargetId = "bp-counter";
  } else if (ctx.hasCompostableClutter && ctx.myCounterCount >= 4) {
    liveStepIndex = 2;
    liveTitle = "Compost Unneeded Clutter to Stay Open!";
    liveInstruction =
      "Nobody around the table currently needs one of your items — tap its Compost (🗑️) icon so your counter stays open for incoming passes!";
    liveActionChip = "Tap 🗑️ Compost on an unneeded item";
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
