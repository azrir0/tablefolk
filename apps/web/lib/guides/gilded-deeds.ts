import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";
import type { SupportedGameSlug } from "../gameTutorials";

export const GILDED_DEEDS_TUTORIAL_META = {
  title: "Gilded Deeds",
  botCount: 2,
  botSummary: "1 vs 2 Café Bots · Fast 3-Set Card Duel",
  quickPitch:
    "Draw 2 (or 5 if empty!), play up to 3 cards, block attacks with No Deal!, and race to 3 complete property sets!",
} as const;

export interface GildedDeedsGuideInput {
  phase: string;
  isMyTurn: boolean;
  playsRemaining: number;
  handCount: number;
  bankTotal: number;
  myPropertyCount: number;
  myCompleteSetCount: number;
  setsToWin: number;
  hasSelectedCard: boolean;
  selectedCardKind: string | null;
  isMyReaction: boolean;
  hasNoDeal: boolean;
  isMyPayment: boolean;
  paymentAmountOwed: number;
  mustDiscardCount: number;
  roundNumber: number;
  turnNumber: number;
}

export function buildGildedDeedsGuide(ctx: GildedDeedsGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const hasBankedOrPlaced = ctx.bankTotal > 0 || ctx.myPropertyCount > 0;
  const hasBuiltSet = ctx.myCompleteSetCount >= 1;
  const pastRoundOne = ctx.roundNumber >= 2;

  const steps: GuidedCoachStep[] = [
    {
      id: "gd-1",
      shortTitle: "3 Plays / Turn",
      done: hasBankedOrPlaced || ctx.playsRemaining < 3,
      targetId: "gd-hand",
      title: "Draw 2 (or 5 if Empty!) & Play up to 3 Cards",
      instruction:
        "Every turn starts with 2 fresh cards (or 5 if your hand is empty!). Tap any card in your hand below — you can play up to 3 cards per turn!",
      actionChip: "Tap a card in your hand below",
      tip: "End your turn with 7 or fewer cards — any extras above 7 must be discarded.",
    },
    {
      id: "gd-2",
      shortTitle: "Build Bank",
      done: ctx.bankTotal > 0,
      targetId: "gd-bank",
      title: "Bank Cash & Spare Actions for Defense",
      instruction:
        "Tap Cash notes ($1M–$10M) — or ANY Action/Rent card you don't need right now — and click Bank! Bank money pays rent without sacrificing your precious properties.",
      actionChip: "Bank a Cash or spare Action card",
      tip: "Property deeds & Wilds cannot be banked, and paying rent never gives change — stock small bills too!",
    },
    {
      id: "gd-3",
      shortTitle: "Complete Sets",
      done: hasBuiltSet || ctx.myPropertyCount >= 2,
      targetId: "gd-sets",
      title: "Place Deeds & Rearrange Wilds for Free!",
      instruction:
        "Lay Property Deeds and Wilds onto your Estate. Complete sets need at least 1 real colored deed (so pure-Rainbow sets don't count!) — and moving Wilds on your turn is 100% FREE!",
      actionChip: "Place a Property or Wild onto your Estate",
      tip: "Add a Boutique (+$3M) and Grand Villa (+$4M) to any complete set for huge Rent combos!",
    },
    {
      id: "gd-4",
      shortTitle: "Rent & Counters",
      done: pastRoundOne && ctx.turnNumber >= 4,
      targetId: "gd-actions",
      title: "Charge Rent, Steal Deeds & Counter with No Deal!",
      instruction:
        "Use Rent (+ Double The Rent!), Debt Collector ($5M), Gala Birthday ($2M from all), Sly Deal, and Forced Deal. Keep a 'No Deal!' card in hand to cancel rival attacks — you can even counter a counter!",
      actionChip: "Play an Action/Rent card or keep No Deal! ready",
      tip: "When paying rent, click Auto-Select Minimum to pay the cleanest exact amount without losing big bills!",
    },
    {
      id: "gd-5",
      shortTitle: `Win ${ctx.setsToWin} Sets`,
      done: isComplete,
      targetId: "gd-rivals",
      title: `First to ${ctx.setsToWin} Different Complete Sets Wins!`,
      instruction:
        "Watch rivals' estates at the top! Starting in Round 2, Deal Breaker unlocks so you can steal an entire complete set — protect your sets with No Deal! and race to 3 full colors!",
      actionChip: `Complete ${ctx.setsToWin} distinct property sets to win!`,
      tip: "2-card sets (Chestnut Row, Sapphire Heights, Guild Works) finish fastest!",
    },
  ];

  const waitingOnRivalResolution =
    (ctx.phase === "AWAITING_REACTION" || ctx.phase === "AWAITING_PAYMENT") &&
    !ctx.isMyReaction &&
    !ctx.isMyPayment;

  const isYourTurn =
    !isComplete &&
    !waitingOnRivalResolution &&
    (ctx.isMyTurn ||
      ctx.isMyReaction ||
      ctx.isMyPayment ||
      ctx.mustDiscardCount > 0);

  let liveStepIndex = 0;
  let liveTitle = steps[0]!.title;
  let liveInstruction = steps[0]!.instruction;
  let liveActionChip = steps[0]!.actionChip;
  let liveTip = steps[0]!.tip;
  let liveTargetId = steps[0]!.targetId;

  if (isComplete) {
    liveStepIndex = 4;
    liveTitle = "Gilded Deeds Practice Complete!";
    liveInstruction =
      "Well dealt! You now know the 3-play rhythm, Bank defense, free Wild moves, No Deal! counter chains, and exact minimum payments.";
    liveActionChip = "Play Again or Exit Tutorial";
    liveTip = "Try 3–5 player tables in Sunlit Oak Café for wild Gala Birthday & Deal Breaker showdowns!";
    liveTargetId = "gd-rivals";
  } else if (ctx.isMyReaction) {
    liveStepIndex = 3;
    liveTitle = ctx.hasNoDeal
      ? "Counter Window Open — Play 'No Deal!' or Accept!"
      : "Incoming Action — Review & Accept!";
    liveInstruction = ctx.hasNoDeal
      ? "A rival targeted you! Play your 'No Deal!' card to block the action completely — or tap Accept to save 'No Deal!' for a bigger threat like Deal Breaker!"
      : "You don't hold a 'No Deal!' card right now — tap Accept in the pop-up to resolve this action cleanly.";
    liveActionChip = ctx.hasNoDeal ? "Play No Deal! or Accept" : "Tap Accept to continue";
    liveTip = "Counter chains stack — attackers can answer your No Deal! with their own No Deal!";
    liveTargetId = "gd-actions";
  } else if (ctx.isMyPayment) {
    liveStepIndex = 3;
    liveTitle = `Payment Due: $${ctx.paymentAmountOwed}M — Try Auto-Select Minimum!`;
    liveInstruction =
      "Choose cards from your Bank (or table deeds if Bank runs short) totaling at least the debt. Tap 'Auto-Select Minimum' for the smart no-waste pick, then Confirm Payment!";
    liveActionChip = "Tap Auto-Select Minimum → Confirm Payment";
    liveTip = "No change is ever returned — and $0 Rainbow Wilds can never be used to pay rent!";
    liveTargetId = "gd-bank";
  } else if (waitingOnRivalResolution) {
    liveStepIndex = 3;
    liveTitle =
      ctx.phase === "AWAITING_REACTION"
        ? "Waiting on Rival's Counter Decision..."
        : "Waiting on Rival's Payment...";
    liveInstruction =
      ctx.phase === "AWAITING_REACTION"
        ? "Your targeted action opened a Counter Window! Wait a moment to see if the rival accepts or slams down a 'No Deal!' card."
        : "Your target accepted the charge and is selecting cards from their Bank or Estate to pay you!";
    liveActionChip =
      ctx.phase === "AWAITING_REACTION"
        ? "Watch for a No Deal! counter"
        : "Collecting your payment...";
    liveTip =
      "If a rival plays No Deal! against you, you can counter right back if you hold your own No Deal!";
    liveTargetId = "gd-actions";
  } else if (ctx.mustDiscardCount > 0) {
    liveStepIndex = 0;
    liveTitle = `Hand Limit 7 — Discard ${ctx.mustDiscardCount} Card(s)`;
    liveInstruction = `You finished with ${ctx.handCount} cards. Tap ${ctx.mustDiscardCount} card(s) in your hand below to discard down to 7 and pass the turn!`;
    liveActionChip = `Tap ${ctx.mustDiscardCount} card(s) → Confirm Discard`;
    liveTip = "Keep No Deal!, Deal Breaker, and cards that complete your sets!";
    liveTargetId = "gd-hand";
  } else if (!ctx.isMyTurn) {
    liveStepIndex = hasBuiltSet ? 4 : 3;
    liveTitle = "Café Bots Are Making Deals...";
    liveInstruction =
      "Watch the rivals' estates at the top! Keep an eye on who reaches 2 complete sets and whether they're lining up a big Rent or Deal Breaker.";
    liveActionChip = "Watch the bots' plays";
    liveTip = "If a bot targets you, a Reaction pop-up will immediately let you answer!";
    liveTargetId = "gd-rivals";
  } else if (ctx.playsRemaining === 0) {
    liveStepIndex = 2;
    liveTitle = "3 Plays Used — Rearrange Wilds (Free!) or End Turn";
    liveInstruction =
      "You've played all 3 cards this turn! You can still freely move any Wild on your Estate, or tap End Turn in the action bar.";
    liveActionChip = "Tap End Turn (or Move a Wild for free)";
    liveTip = "Emptying your hand lets you draw 5 cards at the start of your next turn!";
    liveTargetId = "gd-actions";
  } else if (ctx.hasSelectedCard) {
    liveStepIndex =
      ctx.selectedCardKind === "CASH"
        ? 1
        : ctx.selectedCardKind === "PROPERTY" ||
            ctx.selectedCardKind === "WILD_DUAL" ||
            ctx.selectedCardKind === "WILD_RAINBOW"
          ? 2
          : 3;
    liveTitle = "Choose How to Play Your Selected Card!";
    liveInstruction =
      ctx.selectedCardKind === "PROPERTY" ||
      ctx.selectedCardKind === "WILD_DUAL" ||
      ctx.selectedCardKind === "WILD_RAINBOW"
        ? "Use the action dock above your hand to place this deed onto your Estate!"
        : "Use the action dock above your hand to play this card's effect — OR click Bank to turn it into safe cash!";
    liveActionChip = "Pick Play or Bank in the Action Dock";
    liveTip = "Remember: any Action or Rent card can be Banked for its $M value instead!";
    liveTargetId = "gd-actions";
  } else {
    liveStepIndex = !hasBankedOrPlaced ? 0 : ctx.bankTotal === 0 ? 1 : !hasBuiltSet ? 2 : 4;
    liveTitle = `Your Turn — ${ctx.playsRemaining} Play${ctx.playsRemaining === 1 ? "" : "s"} Remaining!`;
    liveInstruction =
      ctx.bankTotal === 0
        ? "Tap a Cash note to build your Bank defense, or lay down a Property Deed to start your first set!"
        : "Tap any card in your hand below to place a Property, Bank money, draw with Pass Go, or charge Rent!";
    liveActionChip = "Tap a card in your hand below";
    liveTip =
      ctx.roundNumber <= 1
        ? "Deal Breaker is locked during Round 1 so everyone gets a fair opening turn!"
        : "Deal Breaker is UNLOCKED — protect your completed sets with No Deal!";
    liveTargetId = "gd-hand";
  }

  return {
    gameSlug: "gilded-deeds" as SupportedGameSlug,
    gameTitle: "Gilded Deeds",
    botSummary: GILDED_DEEDS_TUTORIAL_META.botSummary,
    isYourTurn,
    isComplete,
    liveStepIndex,
    statusLabel: isComplete
      ? "TUTORIAL COMPLETE"
      : ctx.isMyReaction
        ? "REACT NOW!"
        : ctx.isMyPayment
          ? `PAY $${ctx.paymentAmountOwed}M`
          : waitingOnRivalResolution
            ? ctx.phase === "AWAITING_REACTION"
              ? "RIVAL REACTING"
              : "RIVAL PAYING"
            : ctx.mustDiscardCount > 0
              ? `DISCARD ${ctx.mustDiscardCount}`
              : ctx.isMyTurn
                ? `YOUR TURN · ${ctx.playsRemaining} LEFT`
                : "BOTS ACTING",
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
