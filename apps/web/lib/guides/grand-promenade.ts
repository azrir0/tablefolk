import type { GuidedCoachModel, GuidedCoachStep } from "../guidedTutorials";

export const GRAND_PROMENADE_TUTORIAL_META = {
  title: "Grand Promenade",
  botCount: 3,
  botSummary: "1 vs 3 Café Bots · Quick $2,500 Boulevard",
  quickPitch:
    "Stroll Sunlit Boulevard, bid in sealed auctions, build Shops & Grand Hotels, and strike deals with Bots!",
} as const;

export interface GrandPromenadeGuideInput {
  phase: string;
  isMyTurn: boolean;
  round: number;
  maxRounds: number;
  targetNetWorth: number;
  myCash: number;
  myNetWorth: number;
  myDeedCount: number;
  myCompleteDistrictCount: number;
  inJail: boolean;
  canRoll: boolean;
  canBuyLandingTile: boolean;
  canSubmitAuctionBid: boolean;
  canChooseEvent: boolean;
  canBuildAny: boolean;
  canRespondTrade: boolean;
  canPayDebt: boolean;
  hasExtraRoll: boolean;
  hasBuiltAnyShop: boolean;
  hasProposedOrDoneTrade: boolean;
}

export function buildGrandPromenadeGuide(
  ctx: GrandPromenadeGuideInput
): GuidedCoachModel {
  const isComplete = ctx.phase === "FINISHED";
  const hasRolledOnce = ctx.round > 1 || ctx.phase !== "ROLL_OR_JAIL" || ctx.myDeedCount > 0;
  const hasOwnedDeed = ctx.myDeedCount > 0;
  const hasBuiltOrMonopoly = ctx.hasBuiltAnyShop || ctx.myCompleteDistrictCount > 0;

  const steps: GuidedCoachStep[] = [
    {
      id: "gp-1",
      shortTitle: "Roll & Stroll",
      done: hasRolledOnce,
      targetId: "gp-board",
      title: "Roll 2d6 Along Sunlit Boulevard",
      instruction:
        "Tap Roll 2d6 to stroll the 24-space loop! Passing Promenade Start pays +$200, and landing directly on Start pays +$300!",
      actionChip: "Tap Roll 2d6 in the Action Dock",
      tip: "Market Plaza awards +$100 to whoever has the lowest Net Worth — keeping every match exciting and tight!",
    },
    {
      id: "gp-2",
      shortTitle: "Buy or Auction",
      done: hasOwnedDeed,
      targetId: "gp-actions",
      title: "Buy Deeds or Trigger Sealed Auctions",
      instruction:
        "Land on an unowned property to Buy it at list price — OR Decline to launch a fast simultaneous Sealed-Bid Auction where every rival bids once!",
      actionChip: "Buy an unowned deed or seal an Auction bid",
      tip: "Winning a property below list price at auction boosts your Net Worth on the spot!",
    },
    {
      id: "gp-3",
      shortTitle: "Build Sets",
      done: hasBuiltOrMonopoly,
      targetId: "gp-deeds",
      title: "Complete Color Districts & Build Shops",
      instruction:
        "Owning all 2–3 deeds in a color district DOUBLES base rent and unlocks even building up to 3 Shops + 1 Grand Hotel!",
      actionChip: "Check My Deeds to Build, Mortgage, or Unmortgage",
      tip: "Tap any tile on the board anytime to inspect its full rent ladder, build cost, and mortgage value.",
    },
    {
      id: "gp-4",
      shortTitle: "1-Click Trade",
      done: ctx.hasProposedOrDoneTrade || ctx.myCompleteDistrictCount > 0,
      targetId: "gp-trade",
      title: "Strike Smart Trades with Café Bots",
      instruction:
        "Missing one deed to complete a district? Open the Trade Desk to propose a 1-click Cash + Deed offer — Café Bots gladly accept fair win-win swaps!",
      actionChip: "Propose a 1-click Trade (or respond when offered)",
      tip: "Bots love trades that also help them finish a district, or generous cash buyouts!",
    },
    {
      id: "gp-5",
      shortTitle: `Hit $${ctx.targetNetWorth.toLocaleString()}`,
      done: isComplete,
      targetId: "gp-players",
      title: `Reach $${ctx.targetNetWorth.toLocaleString()} Net Worth (or Lead at Round ${ctx.maxRounds})`,
      instruction:
        "Your Net Worth equals Cash + Deed Values + Shops! First to reach the target, Last Tycoon Standing, or the Round 20 leader claims the Boulevard!",
      actionChip: `Grow Net Worth past $${ctx.targetNetWorth.toLocaleString()}!`,
      tip: "Gazette & Town Chest cards give you 2 tactical choices — pick the option that fits your board position!",
    },
  ];

  const isYourTurn =
    !isComplete &&
    (ctx.isMyTurn ||
      ctx.canSubmitAuctionBid ||
      ctx.canRespondTrade);

  let liveStepIndex = 0;
  let liveTitle = steps[0]!.title;
  let liveInstruction = steps[0]!.instruction;
  let liveActionChip = steps[0]!.actionChip;
  let liveTip = steps[0]!.tip;
  let liveTargetId = steps[0]!.targetId;

  if (isComplete) {
    liveStepIndex = 4;
    liveTitle = "Grand Promenade Practice Complete!";
    liveInstruction =
      "Splendid work, Tycoon! You've mastered sealed auctions, color districts, even Shop building, event choices, and 1-click trading.";
    liveActionChip = "Play Again or Exit Tutorial";
    liveTip = "Try Classic ($4,000 Net Worth) or 4–6 player café tables for heated bidding wars!";
    liveTargetId = "gp-players";
  } else if (ctx.canSubmitAuctionBid) {
    liveStepIndex = 1;
    liveTitle = "Sealed-Bid Auction Live — Lock Your Bid!";
    liveInstruction =
      "Everyone bids once secretly (or $0 to pass), then all bids flip open together! Highest bid wins the deed immediately.";
    liveActionChip = "Choose a bid amount → Lock Sealed Bid";
    liveTip = "Bid aggressively when a deed completes your color district or blocks a rival!";
    liveTargetId = "gp-actions";
  } else if (ctx.canRespondTrade) {
    liveStepIndex = 3;
    liveTitle = "Incoming Boulevard Trade Offer!";
    liveInstruction =
      "A rival proposed a trade! Check which deeds and cash swap hands in the Trade Desk, then tap Accept Deal or Decline.";
    liveActionChip = "Review & Accept or Decline the Trade";
    liveTip = "Accept trades that complete your color district — doubled rent and Shops snowball fast!";
    liveTargetId = "gp-trade";
  } else if (ctx.phase === "DEBT_SETTLEMENT" && ctx.isMyTurn) {
    liveStepIndex = 2;
    liveTitle = "Raise Cash to Settle Your Balance!";
    liveInstruction = ctx.canPayDebt
      ? "You now have enough cash! Tap Pay Debt in the Action Dock to stay in the match."
      : "Sell Shops or Mortgage deeds in My Deeds to raise enough cash — then tap Pay Debt (or Declare Bankruptcy if short).";
    liveActionChip = ctx.canPayDebt ? "Tap Pay Debt now" : "Sell Shops or Mortgage Deeds";
    liveTip = "Mortgaging keeps ownership of your deed — you can unmortgage it later for +10%!";
    liveTargetId = ctx.canPayDebt ? "gp-actions" : "gp-deeds";
  } else if (!ctx.isMyTurn) {
    liveStepIndex = hasOwnedDeed ? 4 : 0;
    liveTitle = "Café Bots Are Taking Their Turn...";
    liveInstruction =
      "Watch where the bots land and which districts they collect! Tap any tile on the board to check its rent and build cost.";
    liveActionChip = "Watch the boulevard & inspect deeds";
    liveTip = "Keep an eye on who is 1 deed away from a full set so you know what to bid on!";
    liveTargetId = "gp-board";
  } else if (ctx.canChooseEvent) {
    liveStepIndex = 4;
    liveTitle = "Event Card Choice — Pick Your Strategy!";
    liveInstruction =
      "Every Gazette & Town Chest card offers 2 meaningful choices! Read both options in the Action Dock and pick what helps most right now.";
    liveActionChip = "Pick Choice A or Choice B";
    liveTip = "Jumping directly to Promenade Start earns +$300, and Escape Passes save $50 bail later!";
    liveTargetId = "gp-actions";
  } else if (ctx.canBuyLandingTile) {
    liveStepIndex = 1;
    liveTitle = "Unowned Deed: Buy Now or Send to Auction!";
    liveInstruction =
      "Tap Buy Deed to claim it immediately at list price — OR tap Send to Auction to open simultaneous sealed bidding for everyone!";
    liveActionChip = "Tap Buy Deed or Send to Auction";
    liveTip = "Early in the match, buying deeds builds Net Worth fast and gives you trade leverage!";
    liveTargetId = "gp-actions";
  } else if (ctx.canRoll && ctx.inJail) {
    liveStepIndex = 0;
    liveTitle = "Visiting Cozy Jail — Choose Your Escape!";
    liveInstruction =
      "In Cozy Jail, you can Pay $50 Bail, use a free Escape Pass, or Roll for Doubles (free escape; 3rd miss auto-bails for $50)!";
    liveActionChip = "Roll Doubles, Pay $50 Bail, or Use Pass";
    liveTip = "Early game, paying $50 bail gets you back out claiming unowned deeds right away!";
    liveTargetId = "gp-actions";
  } else if (ctx.canRoll) {
    liveStepIndex = ctx.hasExtraRoll ? 0 : hasOwnedDeed ? 2 : 0;
    liveTitle = ctx.hasExtraRoll
      ? "Doubles Bonus! Roll 2d6 Again!"
      : "Your Turn — Roll 2d6 Along the Boulevard!";
    liveInstruction = ctx.hasExtraRoll
      ? "You rolled doubles! Manage any Shops/Trades you want, then tap Roll Doubles Again (watch out: 3 doubles in a row sends you to Cozy Jail!)."
      : "Tap Roll 2d6 in the Action Dock to advance your token around Sunlit Boulevard!";
    liveActionChip = ctx.hasExtraRoll ? "Tap Roll Doubles Again!" : "Tap Roll 2d6";
    liveTip = "You can also Build Shops, Mortgage, or propose Trades before rolling!";
    liveTargetId = "gp-actions";
  } else if (ctx.canBuildAny) {
    liveStepIndex = 2;
    liveTitle = "Full District Owned — Build a Shop!";
    liveInstruction =
      "You own a complete color district! Open My Deeds to add Shops evenly (up to 3 Shops + 1 Grand Hotel) for huge rent payouts, then End Turn.";
    liveActionChip = "Build a Shop in My Deeds, or End Turn";
    liveTip = "Even 1–2 Shops dramatically multiply rival rent while counting toward your Net Worth!";
    liveTargetId = "gp-deeds";
  } else {
    liveStepIndex = hasOwnedDeed ? 3 : 2;
    liveTitle = "Manage Deeds, Propose a Trade, or End Turn";
    liveInstruction =
      "Review your deeds, propose a 1-click Trade with a bot to finish a district, or tap End Turn to pass the dice!";
    liveActionChip = "Manage Deeds / Trade, or tap End Turn";
    liveTip = `Current Net Worth: $${ctx.myNetWorth.toLocaleString()} / $${ctx.targetNetWorth.toLocaleString()} goal!`;
    liveTargetId = "gp-actions";
  }

  return {
    gameSlug: "grand-promenade" as GuidedCoachModel["gameSlug"],
    gameTitle: GRAND_PROMENADE_TUTORIAL_META.title,
    botSummary: GRAND_PROMENADE_TUTORIAL_META.botSummary,
    isYourTurn,
    isComplete,
    liveStepIndex,
    statusLabel: isComplete
      ? "TUTORIAL COMPLETE"
      : ctx.canSubmitAuctionBid
        ? "SEALED AUCTION"
        : ctx.canRespondTrade
          ? "TRADE OFFER"
          : isYourTurn
            ? "YOUR TURN"
            : "BOTS ACTING",
    liveTitle,
    liveInstruction,
    liveActionChip,
    liveTip,
    liveTargetId,
    steps,
  };
}
