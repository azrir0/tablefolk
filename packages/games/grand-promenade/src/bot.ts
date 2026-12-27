import { nextRandom } from "@tablefolk/game-engine";
import {
  BOARD_SIZE,
  DISTRICT_META,
  DISTRICT_ORDER,
  JAIL_BAIL_COST,
  MAX_SHOPS_PER_TILE,
  MIN_AUCTION_BID,
  PLAZA_TILE_ID,
  PROMENADE_TILES,
  TRAM_TILE_IDS,
  canBuildShopOnTile,
  computeMaxLiquidatableCash,
  computePlayerNetWorth,
  computeTileRent,
  getTileById,
  isPurchasableTile,
  ownsCompleteDistrict,
  tileHasDistrictBuildings,
} from "./board.js";
import { GrandPromenadeModule } from "./engine.js";
import type {
  DistrictId,
  GrandPromenadeAction,
  GrandPromenadeState,
  TileOwnershipState,
} from "./types.js";

function districtOwnedCount(
  tiles: Record<number, TileOwnershipState>,
  userId: string,
  district: DistrictId
): number {
  return DISTRICT_META[district].tileIds.filter(
    (id) => tiles[id]?.ownerId === userId
  ).length;
}

function wouldCompleteDistrict(
  tiles: Record<number, TileOwnershipState>,
  userId: string,
  tileId: number
): boolean {
  const spec = getTileById(tileId);
  if (!spec.district) return false;
  const ids = DISTRICT_META[spec.district].tileIds;
  return ids.every((id) => id === tileId || tiles[id]?.ownerId === userId);
}

function anyRivalWouldComplete(
  state: GrandPromenadeState,
  excludeUserId: string,
  tileId: number
): boolean {
  return state.players.some(
    (p) =>
      !p.bankrupt &&
      p.userId !== excludeUserId &&
      wouldCompleteDistrict(state.tiles, p.userId, tileId)
  );
}

function evaluateDeedValueForPlayer(
  state: GrandPromenadeState,
  tiles: Record<number, TileOwnershipState>,
  userId: string,
  tileId: number,
  isReceiving: boolean
): number {
  const spec = getTileById(tileId);
  const st = tiles[tileId];
  const basePrice = spec.price ?? 120;
  let value = st?.mortgaged ? Math.round(basePrice * 0.55) : basePrice;

  if (spec.district) {
    const ids = DISTRICT_META[spec.district].tileIds;
    const owned = districtOwnedCount(tiles, userId, spec.district);
    if (isReceiving) {
      if (owned === ids.length - 1) {
        value *= 1.75; // Completes a color set!
      } else if (owned >= 1) {
        value *= 1.25;
      }
    } else {
      if (owned === ids.length) {
        value *= 2.4; // Breaking own complete set is painful
      } else if (owned === ids.length - 1 && ids.length === 3) {
        value *= 1.3;
      }
    }
  } else if (spec.kind === "tram") {
    const ownedTrams = TRAM_TILE_IDS.filter((id) => tiles[id]?.ownerId === userId).length;
    if (isReceiving && ownedTrams === 1) value *= 1.4;
    if (!isReceiving && ownedTrams === 2) value *= 1.5;
  }

  return Math.round(value);
}

/**
 * Evaluates an active trade offer from a Practice Bot's perspective.
 * Returns true if the offer is strategically beneficial (or a fair win-win set swap).
 */
export function evaluatePromenadeBotTrade(
  state: GrandPromenadeState,
  botUserId: string
): boolean {
  const offer = state.activeTrade;
  if (!offer || offer.toUserId !== botUserId) return false;
  const bot = state.players.find((p) => p.userId === botUserId);
  const proposer = state.players.find((p) => p.userId === offer.fromUserId);
  if (!bot || !proposer || bot.bankrupt || proposer.bankrupt) return false;
  if (offer.requestCash > bot.cash || offer.offerCash > proposer.cash) return false;
  for (const tid of offer.offerTileIds) {
    if (state.tiles[tid]?.ownerId !== proposer.userId || tileHasDistrictBuildings(state.tiles, tid)) {
      return false;
    }
  }
  for (const tid of offer.requestTileIds) {
    if (state.tiles[tid]?.ownerId !== botUserId || tileHasDistrictBuildings(state.tiles, tid)) {
      return false;
    }
  }

  // Compute simulated post-trade ownership to detect set completions accurately
  const postTiles: Record<number, TileOwnershipState> = { ...state.tiles };
  for (const tid of offer.offerTileIds) {
    postTiles[tid] = { ...postTiles[tid]!, ownerId: botUserId };
  }
  for (const tid of offer.requestTileIds) {
    postTiles[tid] = { ...postTiles[tid]!, ownerId: offer.fromUserId };
  }

  let botGain = offer.offerCash;
  for (const tid of offer.offerTileIds) {
    botGain += evaluateDeedValueForPlayer(state, state.tiles, botUserId, tid, true);
  }

  let botCost = offer.requestCash;
  for (const tid of offer.requestTileIds) {
    botCost += evaluateDeedValueForPlayer(state, state.tiles, botUserId, tid, false);
  }

  // Check if trade completes a set for bot vs for proposer
  const botGainedSet = DISTRICT_ORDER.some(
    (d) =>
      !ownsCompleteDistrict(state.tiles, botUserId, d, false) &&
      ownsCompleteDistrict(postTiles, botUserId, d, false)
  );
  const proposerGainedSet = DISTRICT_ORDER.some(
    (d) =>
      !ownsCompleteDistrict(state.tiles, offer.fromUserId, d, false) &&
      ownsCompleteDistrict(postTiles, offer.fromUserId, d, false)
  );

  if (botGainedSet) {
    botGain += 160;
  }
  if (proposerGainedSet && !botGainedSet) {
    // Demand a noticeable premium before gifting a rival a monopoly without getting one back
    botCost += 190;
  }

  // Keep a small liquidity buffer unless receiving a monopoly
  if (!botGainedSet && bot.cash - offer.requestCash + offer.offerCash < 100) {
    return false;
  }

  return botGain >= botCost * 0.98;
}

function chooseBestEventOption(
  state: GrandPromenadeState,
  botUserId: string
): 0 | 1 {
  const pending = state.pendingEvent;
  if (!pending) return 0;
  const bot = state.players.find((p) => p.userId === botUserId)!;
  const activeRivals = state.players.filter((p) => !p.bankrupt && p.userId !== botUserId);

  const landingDanger = (tileId: number): number => {
    const spec = getTileById(tileId);
    if (!isPurchasableTile(spec)) return 0;
    const st = state.tiles[tileId];
    if (!st || !st.ownerId || st.ownerId === botUserId || st.mortgaged) return 0;
    return computeTileRent(tileId, state.tiles, 7);
  };

  switch (pending.cardId) {
    case "gz_express_tram": {
      // +$300 direct on Start is almost always stronger unless an unowned key deed completes a set
      const nextUnowned = PROMENADE_TILES.find(
        (t) =>
          isPurchasableTile(t) &&
          !state.tiles[t.id]?.ownerId &&
          wouldCompleteDistrict(state.tiles, botUserId, t.id)
      );
      if (nextUnowned && bot.cash >= (nextUnowned.price ?? 0)) return 1;
      return 0;
    }
    case "gz_lantern_parade":
      // Option 0 nets 40*rivals - 50 vs Option 1 = +90
      return activeRivals.length * 40 - 50 > 90 ? 0 : 1;
    case "gz_architect_grant":
      return bot.escapePasses === 0 && bot.cash > 350 ? 0 : 1;
    case "gz_midnight_courier": {
      const fwd = (bot.position + 3) % BOARD_SIZE;
      const back = (bot.position - 2 + BOARD_SIZE) % BOARD_SIZE;
      const fwdDanger = landingDanger(fwd);
      const backDanger = landingDanger(back);
      if (fwd === 0) return 0; // Direct Start +$300!
      if (fwdDanger > backDanger + 25) return 1;
      if (backDanger > fwdDanger + 25) return 0;
      const fwdUnowned = isPurchasableTile(getTileById(fwd)) && !state.tiles[fwd]?.ownerId;
      return fwdUnowned ? 0 : 1;
    }
    case "gz_reappraisal": {
      let buildingFee = 0;
      for (const spec of PROMENADE_TILES) {
        const st = state.tiles[spec.id];
        if (!st || st.ownerId !== botUserId || st.shops <= 0) continue;
        buildingFee += st.shops === MAX_SHOPS_PER_TILE ? 75 : st.shops * 30;
      }
      return buildingFee <= 75 ? 0 : 1;
    }
    case "gz_grand_gala": {
      const gpTile = state.tiles[23]!;
      if (!gpTile.ownerId && bot.cash >= 400) return 0;
      if (gpTile.ownerId && gpTile.ownerId !== botUserId && !gpTile.mortgaged) return 1;
      return 1;
    }
    case "gz_harbor_windfall": {
      const anyUnownedTram = TRAM_TILE_IDS.some((id) => !state.tiles[id]?.ownerId);
      return anyUnownedTram && bot.cash >= 200 ? 0 : 1;
    }
    case "gz_civic_goodwill":
      return bot.escapePasses === 0 ? 0 : 1;
    case "tc_bakeoff":
      return bot.escapePasses === 0 && bot.cash > 450 ? 1 : 0;
    case "tc_tea_dividend":
      return activeRivals.length * 35 > 100 ? 1 : 0;
    case "tc_guild_rebate": {
      const hasBuildable = PROMENADE_TILES.some(
        (t) => canBuildShopOnTile(state, bot, t.id, false).ok
      );
      return hasBuildable ? 0 : 1;
    }
    case "tc_tax_audit": {
      const tithe = Math.round((bot.cash * 0.1) / 5) * 5;
      return tithe < 80 ? 1 : 0;
    }
    case "tc_street_market": {
      const passesStart = PLAZA_TILE_ID < bot.position;
      const myNw = computePlayerNetWorth(bot, state.tiles);
      const minNw = Math.min(
        ...state.players
          .filter((p) => !p.bankrupt)
          .map((p) => computePlayerNetWorth(p, state.tiles))
      );
      return passesStart || myNw <= minNw ? 0 : 1;
    }
    case "tc_antiques":
      return 0;
    case "tc_roof_repair": {
      const ownedCount = Object.values(state.tiles).filter(
        (t) => t.ownerId === botUserId
      ).length;
      return ownedCount * 20 <= 90 ? 0 : 1;
    }
    case "tc_tip_jar":
      // Jumping directly to Start for +$300 beats +$95!
      return 1;
    default:
      return 0;
  }
}

function maybeBuildBotTradeProposal(
  state: GrandPromenadeState,
  botUserId: string
): GrandPromenadeAction | null {
  if (state.tradesProposedThisTurn >= 1 || state.activeTrade) return null;
  const bot = state.players.find((p) => p.userId === botUserId)!;
  if (bot.cash < 180) return null;

  // Look for a district where bot is 1 deed away from completing the set!
  for (const d of DISTRICT_ORDER) {
    const ids = DISTRICT_META[d].tileIds;
    const missing = ids.filter((id) => state.tiles[id]?.ownerId !== botUserId);
    if (missing.length !== 1) continue;
    const wantedId = missing[0]!;
    const wantedSt = state.tiles[wantedId];
    if (!wantedSt?.ownerId || wantedSt.ownerId === botUserId) continue;
    if (tileHasDistrictBuildings(state.tiles, wantedId)) continue;

    const ownerId = wantedSt.ownerId;
    const owner = state.players.find((p) => p.userId === ownerId);
    if (!owner || owner.bankrupt) continue;

    const wantedSpec = getTileById(wantedId);
    // Try to find a deed bot owns that helps owner complete a set (win-win swap!)
    const botSwapTile = PROMENADE_TILES.find((t) => {
      if (!isPurchasableTile(t) || state.tiles[t.id]?.ownerId !== botUserId) return false;
      if (t.district === d) return false;
      if (tileHasDistrictBuildings(state.tiles, t.id)) return false;
      if (t.district && ownsCompleteDistrict(state.tiles, botUserId, t.district, false)) {
        return false;
      }
      return wouldCompleteDistrict(state.tiles, ownerId, t.id);
    });

    if (botSwapTile) {
      const diff = (wantedSpec.price ?? 0) - (botSwapTile.price ?? 0);
      const offerCash = diff > 0 ? Math.min(bot.cash - 100, diff + 20) : 0;
      const requestCash = diff < -40 ? Math.min(owner.cash, Math.abs(diff) - 20) : 0;
      if (offerCash >= 0 && requestCash >= 0) {
        return {
          type: "PROPOSE_TRADE",
          toUserId: ownerId,
          offerCash,
          offerTileIds: [botSwapTile.id],
          requestCash,
          requestTileIds: [wantedId],
        };
      }
    }

    // Or offer a generous cash buyout (1.45× list price) if bot is flush
    const cashOffer = Math.round(((wantedSpec.price ?? 150) * 1.45) / 10) * 10;
    if (bot.cash >= cashOffer + 180) {
      return {
        type: "PROPOSE_TRADE",
        toUserId: ownerId,
        offerCash: cashOffer,
        offerTileIds: [],
        requestCash: 0,
        requestTileIds: [wantedId],
      };
    }
  }

  return null;
}

/**
 * Deterministic, smart Practice Bot for Grand Promenade.
 * Handles auctions, buying, building, mortgaging, jail, events, debt, and trades!
 */
export function pickPromenadeBotAction(
  state: GrandPromenadeState,
  botUserId: string,
  rngSeed: number
): GrandPromenadeAction | null {
  if (state.phase === "FINISHED") return null;
  const bot = state.players.find((p) => p.userId === botUserId);
  if (!bot || bot.bankrupt) return null;

  let seed = rngSeed | 0;
  const rand = (): number => {
    const r = nextRandom(seed);
    seed = r.nextSeed;
    return r.value;
  };

  const priv = GrandPromenadeModule.getPrivateState(state, botUserId);

  // 1. Respond to an incoming trade offer targeting this bot
  if (priv.canRespondTrade && state.activeTrade) {
    const accept = evaluatePromenadeBotTrade(state, botUserId);
    return { type: "RESPOND_TRADE", tradeId: state.activeTrade.id, accept };
  }

  // 2. Simultaneous Sealed-Bid Auction
  if (priv.canSubmitAuctionBid && state.auction) {
    const tile = getTileById(state.auction.tileId);
    const listPrice = tile.price ?? 100;
    const completesMine = wouldCompleteDistrict(state.tiles, botUserId, tile.id);
    const blocksRival = anyRivalWouldComplete(state, botUserId, tile.id);

    let mult = 0.72 + rand() * 0.28; // 72%..100% baseline
    if (completesMine) mult = 1.15 + rand() * 0.25;
    else if (blocksRival) mult = 0.95 + rand() * 0.2;
    else if (tile.kind === "tram") {
      const myTrams = TRAM_TILE_IDS.filter((id) => state.tiles[id]?.ownerId === botUserId).length;
      if (myTrams >= 1) mult = 1.1 + rand() * 0.15;
    }

    const reserve = completesMine ? 40 : 100;
    const maxAffordable = Math.max(0, bot.cash - reserve);
    let desired = Math.round((listPrice * mult) / 5) * 5;
    if (desired > maxAffordable) desired = Math.floor(maxAffordable / 5) * 5;
    if (desired < MIN_AUCTION_BID) {
      // If bot has cash and tile is worth snagging cheaply, put in a modest $15–$30 bargain bid
      if (bot.cash >= 60 && listPrice >= 100) {
        desired = Math.min(bot.cash, Math.max(MIN_AUCTION_BID, Math.floor((bot.cash * 0.35) / 5) * 5));
      } else {
        desired = 0;
      }
    }
    const finalBid = Math.min(bot.cash, Math.max(0, desired));
    return {
      type: "SUBMIT_BID",
      amount: finalBid >= MIN_AUCTION_BID ? finalBid : 0,
    };
  }

  // 3. Debt Settlement
  if (state.phase === "DEBT_SETTLEMENT" && state.pendingDebt?.debtorId === botUserId) {
    if (priv.canPayDebt) {
      return { type: "PAY_DEBT" };
    }
    const maxLiq = computeMaxLiquidatableCash(bot, state.tiles);
    if (maxLiq < state.pendingDebt.amount) {
      return { type: "DECLARE_BANKRUPTCY" };
    }
    // Mortgage non-set deeds first, then sell buildings from cheapest districts
    if (priv.mortgageableTileIds.length > 0) {
      const sorted = [...priv.mortgageableTileIds].sort((a, b) => {
        const ta = getTileById(a);
        const tb = getTileById(b);
        const aComplete =
          ta.district && ownsCompleteDistrict(state.tiles, botUserId, ta.district, false) ? 1 : 0;
        const bComplete =
          tb.district && ownsCompleteDistrict(state.tiles, botUserId, tb.district, false) ? 1 : 0;
        if (aComplete !== bComplete) return aComplete - bComplete;
        return (ta.price ?? 0) - (tb.price ?? 0);
      });
      return { type: "MORTGAGE_PROPERTY", tileId: sorted[0]! };
    }
    if (priv.sellableTileIds.length > 0) {
      const sorted = [...priv.sellableTileIds].sort(
        (a, b) => (getTileById(a).buildCost ?? 0) - (getTileById(b).buildCost ?? 0)
      );
      return { type: "SELL_BUILDING", tileId: sorted[0]! };
    }
    return { type: "DECLARE_BANKRUPTCY" };
  }

  // Only active player acts for remaining phases
  if (!priv.isMyTurn) return null;

  // 4. Gazette / Town Chest 2-choice Event
  if (priv.canChooseEvent) {
    return {
      type: "CHOOSE_EVENT_OPTION",
      choiceIndex: chooseBestEventOption(state, botUserId),
    };
  }

  // 5. Buy vs Mandatory Auction
  if (state.phase === "BUY_OR_AUCTION" && state.landingTileId !== null) {
    const tile = getTileById(state.landingTileId);
    const price = tile.price ?? 0;
    const completesMine = wouldCompleteDistrict(state.tiles, botUserId, tile.id);
    const blocksRival = anyRivalWouldComplete(state, botUserId, tile.id);
    const cashAfter = bot.cash - price;

    if (
      priv.canBuyLandingTile &&
      (completesMine || blocksRival || cashAfter >= 110 || (cashAfter >= 40 && rand() < 0.65))
    ) {
      return { type: "BUY_PROPERTY" };
    }
    return { type: "START_AUCTION" };
  }

  // 6. Jail options before rolling
  if (state.phase === "ROLL_OR_JAIL" && bot.inJail) {
    const unownedCount = PROMENADE_TILES.filter(
      (t) => isPurchasableTile(t) && !state.tiles[t.id]?.ownerId
    ).length;
    const rivalHighRentCount = PROMENADE_TILES.filter((t) => {
      const st = state.tiles[t.id];
      return st && st.ownerId && st.ownerId !== botUserId && st.shops >= 2;
    }).length;

    // Early/mid game: get out immediately to scoop unowned deeds! Late game with rival hotels: roll for free!
    if (unownedCount >= 3 || rivalHighRentCount === 0) {
      if (priv.canUseEscapePass) return { type: "USE_ESCAPE_PASS" };
      if (priv.canPayBail && bot.cash >= JAIL_BAIL_COST + 160) {
        return { type: "PAY_BAIL" };
      }
    }
    return { type: "ROLL_DICE" };
  }

  // 7. Roll at start of turn
  if (state.phase === "ROLL_OR_JAIL" && priv.canRoll) {
    return { type: "ROLL_DICE" };
  }

  // 8. End-of-turn management: unmortgage, build evenly, optional smart trade, then roll doubles or end turn
  if (state.phase === "TURN_END_MANAGE") {
    // Unmortgage if cash buffer stays healthy
    if (priv.unmortgageableTileIds.length > 0 && bot.cash >= 280) {
      const sorted = [...priv.unmortgageableTileIds].sort(
        (a, b) => (getTileById(b).price ?? 0) - (getTileById(a).price ?? 0)
      );
      return { type: "UNMORTGAGE_PROPERTY", tileId: sorted[0]! };
    }

    // Build Shops / Grand Hotels while keeping a safe $140 rent cushion
    if (priv.buildableTileIds.length > 0) {
      const affordable = priv.buildableTileIds
        .map((id) => getTileById(id))
        .filter((t) => bot.cash - (t.buildCost ?? 0) >= 140)
        .sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
      if (affordable.length > 0) {
        return { type: "BUILD_SHOP", tileId: affordable[0]!.id };
      }
    }

    // Occasionally propose a helpful 1-click trade if it completes a district
    if (priv.canProposeTrade && state.tradesProposedThisTurn === 0 && rand() < 0.35) {
      const trade = maybeBuildBotTradeProposal(state, botUserId);
      if (trade && GrandPromenadeModule.validateAction(state, botUserId, trade).valid) {
        return trade;
      }
    }

    if (priv.canRoll && state.hasExtraRoll) {
      return { type: "ROLL_DICE" };
    }

    if (priv.canEndTurn) {
      return { type: "END_TURN" };
    }
  }

  return null;
}
