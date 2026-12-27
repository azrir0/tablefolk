import {
  CHROMA_COLOR_META,
  type ChromaColor,
  type ChromaPhase,
} from "@tablefolk/game-chroma-flip";
import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const CHROMA_FLIP_TUTORIAL_META = {
  title: "Chroma Flip",
  botCount: 3,
  botSummary: "1 vs 3 Café Bots · Quick Round + Stack (+12)",
  quickPitch:
    "Match colorblind-safe colors & symbols, stack +2/+4 up to +12, call Wild +4 bluffs & shout CHROMA!",
} as const;

export interface ChromaFlipGuideInput {
  phase: ChromaPhase;
  isMyTurn: boolean;
  activeColor: ChromaColor;
  myCardCount: number;
  playableCount: number;
  pendingDrawCount: number;
  canCallChroma: boolean;
  canArmChroma: boolean;
  chromaArmed: boolean;
  canCatchChroma: boolean;
  canChallengeWild4: boolean;
  canStackWild4: boolean;
  canPlayDrawnCard: boolean;
  canChooseSwapTarget: boolean;
  stackingEnabled: boolean;
  sevenZeroEnabled: boolean;
  turnNumber: number;
  hasPlayedACard: boolean;
}

export function buildChromaFlipGuide(ctx: ChromaFlipGuideInput): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const colorMeta = CHROMA_COLOR_META[ctx.activeColor];
  const sawActionTurn = ctx.turnNumber >= 4;
  const approachedEndgame = ctx.myCardCount <= 2 || ctx.canCallChroma || ctx.canCatchChroma || isComplete;

  const steps: GuidedCoachStep[] = [
    {
      id: "cf-1",
      shortTitle: "Match Pile",
      done: ctx.hasPlayedACard || ctx.turnNumber > 2,
      targetId: "cf-pile",
      title: "Match Color, Symbol, or Value",
      instruction: `Every card matches the center Discard Pile by color (${colorMeta.symbol} ${colorMeta.name}), number/action symbol, or by playing a Wild! Every color also carries its own shape (◆ ● ▲ ★) for 100% colorblind clarity.`,
      actionChip: `Match ${colorMeta.symbol} ${colorMeta.name}, top value, or Wild`,
      tip: "Watch the glowing direction ring around the felt — Reverse flips play order (and acts as Skip in 2-player duels!).",
    },
    {
      id: "cf-2",
      shortTitle: "Hand & Smart Draw",
      done: ctx.hasPlayedACard,
      targetId: "cf-hand",
      title: "Play Glowing Cards — or Smart Draw 1",
      instruction:
        "Legal cards lift and glow in your hand below! No match? Tap Draw 1 — if the card you draw is playable, you get a 1-click choice to Play Drawn immediately or Keep & Pass (zero draw-15 stalling!).",
      actionChip: "Tap a glowing card in your hand (or Draw 1)",
      tip: "Save Wild and Wild +4 cards for tight spots or to steer the pile into your dominant color!",
    },
    {
      id: "cf-3",
      shortTitle: "Actions & Bluffs",
      done: sawActionTurn,
      targetId: "cf-rivals",
      title: "Stacking (+12 Cap) & Wild +4 Challenges",
      instruction:
        "Watch rival card counts around the oval! Stack +2 on +2 and +4 on +4 (strictly capped at +12 max). Hit by an opening Wild +4? Choose Accept (+4) or Challenge Bluff — guilty bluffers draw 4 instead, innocent makes you draw 6!",
      actionChip: "Watch rival hand counts & action cards",
      tip: "If a rival has 5+ cards when dropping Wild +4, there's a strong chance they're bluffing!",
    },
    {
      id: "cf-4",
      shortTitle: "CHROMA! & Catch",
      done: approachedEndgame,
      targetId: "cf-chroma",
      title: 'Shout "CHROMA!" at 1 Card — or Catch Rivals (+2)!',
      instruction:
        'At 2 cards, tap "Arm CHROMA!" before playing (or smash "SHOUT CHROMA!" immediately after). If ANY player forgets, smash "CATCH! (+2)" before the next card hits the pile!',
      actionChip: "Arm CHROMA! at 2 cards · Smash CATCH! on rivals",
      tip: "Practice Bots occasionally forget to call CHROMA! — stay alert to slam them with +2!",
    },
    {
      id: "cf-5",
      shortTitle: "Rules & Win",
      done: isComplete,
      targetId: "cf-rules",
      title: "House Rules & Empty Your Hand First!",
      instruction:
        "Check active house rules in the top bar anytime (Stack +12, 7-0 Chaos swaps/rotations, 2P Reverse=Skip, Quick Round vs 150-Pt Match). Empty your hand first to win!",
      actionChip: "Play your last card to claim victory!",
      tip: "In 7-0 Chaos mode, playing 7 swaps hands with any rival and playing 0 rotates EVERY hand around the table!",
    },
  ];

  const isYourTurn =
    ctx.isMyTurn || ctx.canCallChroma || ctx.canCatchChroma || ctx.phase === "ROUND_END";

  let liveStepIndex = 0;
  let liveTitle = steps[0]!.title;
  let liveInstruction = steps[0]!.instruction;
  let liveActionChip = steps[0]!.actionChip;
  let liveTip = steps[0]!.tip;
  let liveTargetId = steps[0]!.targetId;

  if (isComplete) {
    liveStepIndex = 4;
    liveTitle = "Chroma Flip Practice Complete!";
    liveInstruction =
      "Fantastic round! You've mastered colorblind-safe matching, Smart Draw, capped +12 stacking, Wild +4 challenges, and CHROMA! call-outs.";
    liveActionChip = "Play Again or Exit Tutorial";
    liveTip = "Try 7-0 Chaos or Classic 150-Point Match with friends at any café table!";
    liveTargetId = "cf-rules";
  } else if (ctx.canCallChroma) {
    liveStepIndex = 3;
    liveTitle = 'Quick! Smash "SHOUT CHROMA!" Right Now!';
    liveInstruction =
      "You're down to 1 card and haven't called CHROMA yet — tap the glowing CHROMA! button before a bot catches you for +2 penalty cards!";
    liveActionChip = 'Tap "SHOUT CHROMA!" immediately!';
    liveTip = 'Next time, tap "Arm CHROMA!" while holding 2 cards so it shouts automatically!';
    liveTargetId = "cf-chroma";
  } else if (ctx.canCatchChroma) {
    liveStepIndex = 3;
    liveTitle = 'Rival Forgot CHROMA! — Smash "CATCH! (+2)"!';
    liveInstruction =
      "A rival just dropped to 1 card without calling CHROMA! Tap CATCH! (+2) before the next card hits the discard pile to force them to draw 2 cards!";
    liveActionChip = 'Tap "CATCH! (+2)" right now!';
    liveTip = "Catching rivals at 1 card is the #1 comeback weapon in Chroma Flip!";
    liveTargetId = "cf-chroma";
  } else if (ctx.phase === "ROUND_END") {
    liveStepIndex = 4;
    liveTitle = "Round Complete — Check the Score Tally!";
    liveInstruction =
      "The round winner collects points from every rival's remaining cards (0–9 face value, 20 for Actions, 50 for Wilds). Start the next round when ready!";
    liveActionChip = "Tap Start Next Round";
    liveTip = "Dump high-point Action (20) and Wild (50) cards early when a rival drops to 2 cards!";
    liveTargetId = "cf-rules";
  } else if (ctx.phase === "WILD4_CHALLENGE" && ctx.isMyTurn) {
    liveStepIndex = 2;
    liveTitle = "Wild +4 Incoming! Accept, Challenge Bluff, or Stack!";
    liveInstruction = ctx.canChallengeWild4
      ? "Do you think they secretly held the previous color? Challenge Bluff! If guilty, THEY draw 4 and you play; if innocent, you draw 6! Or tap Accept (or Stack your own Wild +4 if you hold one!)."
      : "A stacked Wild +4 is incoming! Tap Accept Penalty to draw the cards, or play your own Wild +4 to deflect it (capped at +12)!";
    liveActionChip = ctx.canStackWild4
      ? "Stack Wild +4, Challenge Bluff, or Accept"
      : ctx.canChallengeWild4
        ? "Choose Challenge Bluff! or Accept (+4)"
        : "Accept Penalty";
    liveTip = "Check the offender's hand size — the more cards they hold, the likelier a bluff!";
    liveTargetId = "cf-pile";
  } else if (ctx.canChooseSwapTarget) {
    liveStepIndex = 4;
    liveTitle = "7-0 Chaos! Pick a Rival to Swap Hands With!";
    liveInstruction =
      "You played a 7 in 7-0 Chaos mode! Tap the rival with the FEWEST cards above to trade your entire hand with theirs!";
    liveActionChip = "Tap a highlighted rival seat to swap hands";
    liveTip = "Stealing a 1- or 2-card hand right before a rival wins is pure tabletop glory!";
    liveTargetId = "cf-rivals";
  } else if (ctx.canPlayDrawnCard) {
    liveStepIndex = 1;
    liveTitle = "Smart Draw Hit! Play It Now or Keep & Pass!";
    liveInstruction =
      "The card you just drew is immediately playable! Tap Play Drawn Card to drop it onto the pile right now, or tap Keep & Pass to hold it.";
    liveActionChip = "Tap Play Drawn Card or Keep & Pass";
    liveTip = "Playing immediately keeps tempo up — only Keep & Pass if you want to save a Wild or 7!";
    liveTargetId = "cf-chroma";
  } else if (ctx.isMyTurn && ctx.pendingDrawCount > 0) {
    liveStepIndex = 2;
    liveTitle = `+${ctx.pendingDrawCount} Draw Stack Facing You!`;
    liveInstruction =
      ctx.playableCount > 0
        ? `You hold a matching +2! Play it below to deflect & stack the penalty up to +${Math.min(12, ctx.pendingDrawCount + 2)} (max +12), or tap Accept +${ctx.pendingDrawCount}!`
        : `No matching +2 in hand — tap Accept +${ctx.pendingDrawCount} in the action bar to draw and continue!`;
    liveActionChip =
      ctx.playableCount > 0
        ? "Play +2 to stack — or Accept Penalty"
        : `Tap Accept +${ctx.pendingDrawCount}`;
    liveTip = "Stacking caps cleanly at +12 so nobody ever gets buried under 24 cards!";
    liveTargetId = ctx.playableCount > 0 ? "cf-hand" : "cf-chroma";
  } else if (ctx.isMyTurn && ctx.canArmChroma && !ctx.chromaArmed && ctx.playableCount > 0) {
    liveStepIndex = 3;
    liveTitle = '2 Cards Left — Tap "Arm CHROMA!" Before Playing!';
    liveInstruction =
      'Pre-arming "Arm CHROMA!" automatically shouts CHROMA! the instant you play your second-to-last card so rivals can\'t hit you with CATCH (+2)!';
    liveActionChip = 'Tap "Arm CHROMA!" → Play a glowing card';
    liveTip = "You can also play first and smash SHOUT CHROMA! quickly — pre-arming is stress-free!";
    liveTargetId = "cf-chroma";
  } else if (ctx.isMyTurn) {
    liveStepIndex = ctx.hasPlayedACard ? 1 : 0;
    liveTitle =
      ctx.playableCount > 0
        ? `Your Turn! Match ${colorMeta.symbol} ${colorMeta.name} or Top Symbol`
        : "No Match in Hand — Tap Draw 1 Card!";
    liveInstruction =
      ctx.playableCount > 0
        ? `Tap any glowing card in your hand below to play it onto the Discard Pile! (${ctx.playableCount} legal move${ctx.playableCount === 1 ? "" : "s"} available.)`
        : "None of your cards match the active color or symbol. Tap the Draw Stack (or Draw 1 Card) — if you draw a match, you can play it immediately!";
    liveActionChip =
      ctx.playableCount > 0 ? "Tap a glowing card in your hand" : "Tap Draw 1 Card";
    liveTip = "Try to hold onto a Wild card as your backup escape hatch!";
    liveTargetId = ctx.playableCount > 0 ? "cf-hand" : "cf-pile";
  } else {
    liveStepIndex = sawActionTurn ? 2 : 0;
    liveTitle = "Café Bots Are Taking Their Turn...";
    liveInstruction =
      "Watch the center pile, play-direction ring, and rival card counts! Stay ready — if a bot drops to 1 card without calling CHROMA, smash CATCH! (+2)!";
    liveActionChip = "Watch the table & stay ready for CATCH!";
    liveTip = "Plan your next color match while the bots play.";
    liveTargetId = "cf-rivals";
  }

  return {
    gameSlug: "chroma-flip" as unknown as GuidedCoachModel["gameSlug"],
    gameTitle: "Chroma Flip",
    botSummary: CHROMA_FLIP_TUTORIAL_META.botSummary,
    isYourTurn,
    isComplete,
    liveStepIndex,
    statusLabel: isComplete
      ? "TUTORIAL COMPLETE"
      : ctx.canCallChroma
        ? "SHOUT CHROMA!"
        : ctx.canCatchChroma
          ? "CATCH (+2)!"
          : ctx.isMyTurn
            ? "YOUR TURN"
            : "BOTS PLAYING",
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
