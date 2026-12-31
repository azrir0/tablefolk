import {
  nextRandom,
  shuffleDeterministic,
  type ActionApplyResult,
  type ActionValidationResult,
  type GameModule,
  type GamePlayerSeed,
  type GameResultSummary,
} from "@tablefolk/game-engine";
import {
  ALL_EVENT_CARDS,
  BOARD_SIZE,
  DISTRICT_META,
  GAZETTE_CARDS,
  GO_TO_JAIL_TILE_ID,
  JAIL_BAIL_COST,
  JAIL_TILE_ID,
  LAND_START_BONUS,
  MAX_SHOPS_PER_TILE,
  MIN_AUCTION_BID,
  PASS_START_BONUS,
  PLAZA_STIPEND,
  PLAZA_TILE_ID,
  PROMENADE_TILES,
  START_TILE_ID,
  TOWN_CHEST_CARDS,
  TRAM_TILE_IDS,
  canBuildShopOnTile,
  canMortgageTile,
  canSellBuildingOnTile,
  canUnmortgageTile,
  computeMaxLiquidatableCash,
  computePlayerNetWorth,
  computeTileRent,
  getBuildingSellValue,
  getPlayerCompleteDistricts,
  getTileById,
  getUnmortgageCost,
  isPurchasableTile,
  tileHasDistrictBuildings,
} from "./board.js";
import type {
  AuctionResultReveal,
  EventDeckKind,
  GrandPromenadeAction,
  GrandPromenadeConfig,
  GrandPromenadeDisplayState,
  GrandPromenadeEvent,
  GrandPromenadeMode,
  GrandPromenadePrivateState,
  GrandPromenadePublicState,
  GrandPromenadeState,
  GrandPromenadeWinReason,
  PromenadeLogEntry,
  PromenadePlayer,
  ResolvedGrandPromenadeConfig,
  TileOwnershipState,
} from "./types.js";

function appendLog(
  state: GrandPromenadeState,
  text: string,
  tone: PromenadeLogEntry["tone"] = "neutral"
): PromenadeLogEntry[] {
  const lastId = state.log[state.log.length - 1]?.id ?? "";
  const match = /(\d+)$/.exec(lastId);
  const nextSeq = match ? Number(match[1]) + 1 : state.log.length + 1;
  const entry: PromenadeLogEntry = {
    id: `gp_log_${nextSeq}`,
    round: state.round,
    text,
    tone,
  };
  return [...state.log.slice(-49), entry];
}

function getActivePlayer(state: GrandPromenadeState): PromenadePlayer {
  return state.players[state.activePlayerIndex]!;
}

function getPlayer(state: GrandPromenadeState, userId: string): PromenadePlayer | undefined {
  return state.players.find((p) => p.userId === userId);
}

function updatePlayer(
  players: PromenadePlayer[],
  userId: string,
  updater: (p: PromenadePlayer) => PromenadePlayer
): PromenadePlayer[] {
  return players.map((p) => (p.userId === userId ? updater(p) : p));
}

function roll2d6(seed: number): { dice: [number, number]; nextSeed: number } {
  const r1 = nextRandom(seed);
  const r2 = nextRandom(r1.nextSeed);
  const d1 = Math.floor(r1.value * 6) + 1;
  const d2 = Math.floor(r2.value * 6) + 1;
  return { dice: [d1, d2], nextSeed: r2.nextSeed };
}

function rankPlayersForStanding(
  players: PromenadePlayer[],
  tiles: Record<number, TileOwnershipState>
): PromenadePlayer[] {
  return [...players].sort((a, b) => {
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    const nwDiff = computePlayerNetWorth(b, tiles) - computePlayerNetWorth(a, tiles);
    if (nwDiff !== 0) return nwDiff;
    if (b.cash !== a.cash) return b.cash - a.cash;
    const deedsA = Object.values(tiles).filter((t) => t.ownerId === a.userId).length;
    const deedsB = Object.values(tiles).filter((t) => t.ownerId === b.userId).length;
    if (deedsB !== deedsA) return deedsB - deedsA;
    return a.seatIndex - b.seatIndex;
  });
}

function finishGame(
  state: GrandPromenadeState,
  winnerId: string,
  winReason: GrandPromenadeWinReason,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  const winner = getPlayer(state, winnerId)!;
  const nw = computePlayerNetWorth(winner, state.tiles);
  const reasonText =
    winReason === "LAST_TYCOON"
      ? `${winner.displayName} is the Last Tycoon Standing with $${nw.toLocaleString()} Net Worth!`
      : winReason === "NET_WORTH_TARGET"
        ? `${winner.displayName} reached the $${state.config.targetNetWorth.toLocaleString()} Net Worth goal ($${nw.toLocaleString()}) and wins Rent King!`
        : `Round ${state.config.maxRounds} concluded — ${winner.displayName} leads the boulevard with $${nw.toLocaleString()} Net Worth!`;

  events.push({ type: "GAME_FINISHED", winnerId, winReason });
  return {
    ...state,
    phase: "FINISHED",
    winnerId,
    winReason,
    activeTrade: null,
    pendingEvent: null,
    pendingDebt: null,
    auction: null,
    landingTileId: null,
    hasExtraRoll: false,
    log: appendLog(state, reasonText, "gold"),
  };
}

function maybeFinishByStanding(
  state: GrandPromenadeState,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  if (state.phase === "FINISHED") return state;

  const active = state.players.filter((p) => !p.bankrupt);
  if (active.length === 1) {
    return finishGame(state, active[0]!.userId, "LAST_TYCOON", events);
  }

  // Only check Net Worth target when no mid-action debt/auction/event is unresolved
  if (
    state.phase !== "DEBT_SETTLEMENT" &&
    state.phase !== "AUCTION" &&
    state.phase !== "EVENT_CHOICE" &&
    state.pendingDebt === null
  ) {
    const qualifiers = active.filter(
      (p) => computePlayerNetWorth(p, state.tiles) >= state.config.targetNetWorth
    );
    if (qualifiers.length > 0) {
      const top = rankPlayersForStanding(qualifiers, state.tiles)[0]!;
      return finishGame(state, top.userId, "NET_WORTH_TARGET", events);
    }
  }

  return state;
}

function advanceTurn(
  state: GrandPromenadeState,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  const checked = maybeFinishByStanding(state, events);
  if (checked.phase === "FINISHED") return checked;

  const n = checked.players.length;
  let nextIdx = (checked.activePlayerIndex + 1) % n;
  let wrapped = nextIdx <= checked.activePlayerIndex;
  let guard = 0;
  while (checked.players[nextIdx]!.bankrupt && guard < n) {
    const prev = nextIdx;
    nextIdx = (nextIdx + 1) % n;
    if (nextIdx <= prev) wrapped = true;
    guard++;
  }

  const nextRound = wrapped ? checked.round + 1 : checked.round;
  if (nextRound > checked.config.maxRounds) {
    const top = rankPlayersForStanding(checked.players, checked.tiles)[0]!;
    return finishGame(checked, top.userId, "ROUND_CAP", events);
  }

  const nextPlayer = checked.players[nextIdx]!;
  events.push({
    type: "TURN_ENDED",
    nextPlayerId: nextPlayer.userId,
    round: nextRound,
  });

  return {
    ...checked,
    phase: "ROLL_OR_JAIL",
    round: nextRound,
    turnNumber: checked.turnNumber + 1,
    activePlayerIndex: nextIdx,
    doublesStreak: 0,
    hasExtraRoll: false,
    landingTileId: null,
    activeTrade: null,
    pendingEvent: null,
    auction: null,
    tradesProposedThisTurn: 0,
  };
}

function startMandatoryAuction(
  state: GrandPromenadeState,
  tileId: number,
  triggeredByUserId: string,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  const tile = getTileById(tileId);
  const eligibleBidderIds = state.players
    .filter((p) => !p.bankrupt)
    .map((p) => p.userId);

  events.push({ type: "AUCTION_STARTED", tileId, triggeredByUserId });
  return {
    ...state,
    phase: "AUCTION",
    landingTileId: tileId,
    activeTrade: null,
    auction: {
      tileId,
      triggeredByUserId,
      eligibleBidderIds,
      sealedBids: {},
    },
    log: appendLog(
      state,
      `Sealed-bid Auction opened for ${tile.name} (List $${tile.price ?? 0})!`,
      "gold"
    ),
  };
}

function chargePlayerOrDebt(
  state: GrandPromenadeState,
  debtorId: string,
  creditorId: string | null,
  amount: number,
  reason: string,
  resumePhase: "TURN_END_MANAGE" | "ROLL_OR_JAIL",
  events: GrandPromenadeEvent[],
  pendingJailReleaseRoll?: [number, number]
): GrandPromenadeState {
  if (amount <= 0) {
    return { ...state, phase: resumePhase };
  }
  const debtor = getPlayer(state, debtorId)!;
  if (debtor.cash >= amount) {
    let players = updatePlayer(state.players, debtorId, (p) => ({
      ...p,
      cash: p.cash - amount,
    }));
    if (creditorId) {
      players = updatePlayer(players, creditorId, (p) => ({
        ...p,
        cash: p.cash + amount,
        totalRentCollected:
          reason.startsWith("Rent") ? p.totalRentCollected + amount : p.totalRentCollected,
      }));
    }
    return {
      ...state,
      players,
      phase: resumePhase,
      pendingDebt: null,
    };
  }

  events.push({ type: "DEBT_TRIGGERED", debtorId, creditorId, amount });
  return {
    ...state,
    phase: "DEBT_SETTLEMENT",
    activeTrade: null,
    pendingDebt: {
      debtorId,
      creditorId,
      amount,
      reason,
      resumePhase,
      pendingJailReleaseRoll,
    },
    log: appendLog(
      state,
      `${debtor.displayName} owes $${amount} (${reason}) — sell shops or mortgage deeds to raise funds!`,
      "terracotta"
    ),
  };
}

function drawEventCard(
  state: GrandPromenadeState,
  deck: EventDeckKind,
  playerId: string,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  let seed = state.rngSeed;
  let deckIds = deck === "gazette" ? [...state.gazetteDeck] : [...state.chestDeck];
  if (deckIds.length === 0) {
    const source = (deck === "gazette" ? GAZETTE_CARDS : TOWN_CHEST_CARDS).map((c) => c.id);
    const shuffled = shuffleDeterministic(source, seed);
    deckIds = shuffled.shuffled;
    seed = shuffled.nextSeed;
  }
  const cardId = deckIds.shift()!;
  const spec = ALL_EVENT_CARDS[cardId]!;
  const player = getPlayer(state, playerId)!;

  events.push({ type: "EVENT_DRAWN", playerId, deck, cardId });

  return {
    ...state,
    rngSeed: seed,
    gazetteDeck: deck === "gazette" ? deckIds : state.gazetteDeck,
    chestDeck: deck === "chest" ? deckIds : state.chestDeck,
    phase: "EVENT_CHOICE",
    pendingEvent: {
      cardId: spec.id,
      deck: spec.deck,
      title: spec.title,
      flavor: spec.flavor,
      choices: spec.choices,
      playerId,
    },
    log: appendLog(
      state,
      `${player.displayName} drew ${deck === "gazette" ? "Sunlit Gazette" : "Town Chest"}: "${spec.title}"!`,
      "gold"
    ),
  };
}

function movePlayerForwardTo(
  state: GrandPromenadeState,
  playerId: string,
  targetTileId: number,
  collectStartSalary: boolean
): { state: GrandPromenadeState; passedStart: boolean; landedStart: boolean } {
  const player = getPlayer(state, playerId)!;
  const fromPos = player.position;
  const landedStart = targetTileId === START_TILE_ID;
  const passedStart =
    collectStartSalary && !landedStart && targetTileId < fromPos;
  const startBonus = collectStartSalary
    ? landedStart
      ? LAND_START_BONUS
      : passedStart
        ? PASS_START_BONUS
        : 0
    : 0;

  let nextLog = state.log;
  if (landedStart && collectStartSalary) {
    nextLog = appendLog(
      state,
      `${player.displayName} landed directly on Promenade Start for +$${LAND_START_BONUS}!`,
      "sage"
    );
  } else if (passedStart && collectStartSalary) {
    nextLog = appendLog(
      state,
      `${player.displayName} passed Promenade Start and collected +$${PASS_START_BONUS}.`,
      "sage"
    );
  }

  const nextPlayers = updatePlayer(state.players, playerId, (p) => ({
    ...p,
    position: targetTileId,
    cash: p.cash + startBonus,
    lapsCompleted: p.lapsCompleted + (landedStart || passedStart ? 1 : 0),
  }));

  return {
    state: {
      ...state,
      players: nextPlayers,
      log: nextLog,
    },
    passedStart,
    landedStart,
  };
}

function resolveLandingTile(
  state: GrandPromenadeState,
  playerId: string,
  diceSum: number,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  const player = getPlayer(state, playerId)!;
  const tile = getTileById(player.position);

  if (tile.kind === "start") {
    return maybeFinishByStanding(
      { ...state, phase: "TURN_END_MANAGE", landingTileId: tile.id },
      events
    );
  }

  if (tile.kind === "jail") {
    return maybeFinishByStanding(
      {
        ...state,
        phase: "TURN_END_MANAGE",
        landingTileId: tile.id,
        log: appendLog(state, `${player.displayName} stopped by Cozy Jail for tea (Just Visiting).`),
      },
      events
    );
  }

  if (tile.kind === "plaza") {
    const active = state.players.filter((p) => !p.bankrupt);
    let minNw = Infinity;
    for (const p of active) {
      const nw = computePlayerNetWorth(p, state.tiles);
      if (nw < minNw) minNw = nw;
    }
    const lowestCandidates = active.filter(
      (p) => computePlayerNetWorth(p, state.tiles) === minNw
    );
    const recipient =
      lowestCandidates.find((p) => p.userId === playerId) ?? lowestCandidates[0]!;

    const nextPlayers = updatePlayer(state.players, recipient.userId, (p) => ({
      ...p,
      cash: p.cash + PLAZA_STIPEND,
    }));
    events.push({
      type: "PLAZA_STIPEND",
      recipientId: recipient.userId,
      amount: PLAZA_STIPEND,
    });

    const msg =
      recipient.userId === playerId
        ? `${player.displayName} visited Market Plaza and claimed the +$${PLAZA_STIPEND} Civic Stipend!`
        : `${player.displayName} visited Market Plaza — +$${PLAZA_STIPEND} Civic Stipend awarded to ${recipient.displayName} (lowest Net Worth)!`;

    return maybeFinishByStanding(
      {
        ...state,
        players: nextPlayers,
        phase: "TURN_END_MANAGE",
        landingTileId: tile.id,
        log: appendLog(state, msg, "sage"),
      },
      events
    );
  }

  if (tile.kind === "go_to_jail") {
    const nextPlayers = updatePlayer(state.players, playerId, (p) => ({
      ...p,
      position: JAIL_TILE_ID,
      inJail: true,
      jailTurns: 0,
    }));
    events.push({
      type: "JAIL_UPDATE",
      playerId,
      entered: true,
      reason: "Landed on Go To Jail",
    });
    return {
      ...state,
      players: nextPlayers,
      phase: "TURN_END_MANAGE",
      landingTileId: JAIL_TILE_ID,
      doublesStreak: 0,
      hasExtraRoll: false,
      log: appendLog(
        state,
        `${player.displayName} was escorted to Cozy Jail for tea and reflection!`,
        "terracotta"
      ),
    };
  }

  if (tile.kind === "gazette" || tile.kind === "chest") {
    return drawEventCard(
      { ...state, landingTileId: tile.id },
      tile.kind,
      playerId,
      events
    );
  }

  if (isPurchasableTile(tile)) {
    const ownership = state.tiles[tile.id]!;
    const price = tile.price ?? 0;

    if (!ownership.ownerId) {
      if (player.cash >= price) {
        return {
          ...state,
          phase: "BUY_OR_AUCTION",
          landingTileId: tile.id,
          log: appendLog(
            state,
            `${player.displayName} arrived at ${tile.name} ($${price}) — Buy or send to Auction!`
          ),
        };
      }
      // Cannot afford list price: mandatory auction triggers immediately
      return startMandatoryAuction(state, tile.id, playerId, events);
    }

    if (ownership.ownerId === playerId) {
      return maybeFinishByStanding(
        {
          ...state,
          phase: "TURN_END_MANAGE",
          landingTileId: tile.id,
          log: appendLog(state, `${player.displayName} strolled past their own ${tile.name}.`),
        },
        events
      );
    }

    if (ownership.mortgaged) {
      return maybeFinishByStanding(
        {
          ...state,
          phase: "TURN_END_MANAGE",
          landingTileId: tile.id,
          log: appendLog(
            state,
            `${player.displayName} landed on ${tile.name} (Mortgaged — $0 rent).`
          ),
        },
        events
      );
    }

    const owner = getPlayer(state, ownership.ownerId)!;
    const rent = computeTileRent(tile.id, state.tiles, diceSum);
    const afterRent = chargePlayerOrDebt(
      {
        ...state,
        landingTileId: tile.id,
      },
      playerId,
      owner.userId,
      rent,
      `Rent at ${tile.name}`,
      "TURN_END_MANAGE",
      events
    );

    if (afterRent.phase !== "DEBT_SETTLEMENT") {
      events.push({
        type: "RENT_PAID",
        fromId: playerId,
        toId: owner.userId,
        tileId: tile.id,
        amount: rent,
      });
      return maybeFinishByStanding(
        {
          ...afterRent,
          log: appendLog(
            afterRent,
            `${player.displayName} paid $${rent} rent to ${owner.displayName} at ${tile.name}.`,
            "terracotta"
          ),
        },
        events
      );
    }
    return afterRent;
  }

  return maybeFinishByStanding({ ...state, phase: "TURN_END_MANAGE" }, events);
}

function findNextTileForward(
  fromPos: number,
  predicate: (tileId: number) => boolean
): number | null {
  for (let offset = 1; offset <= BOARD_SIZE; offset++) {
    const candidate = (fromPos + offset) % BOARD_SIZE;
    if (predicate(candidate)) return candidate;
  }
  return null;
}

function resolveEventChoice(
  state: GrandPromenadeState,
  playerId: string,
  choiceIndex: 0 | 1,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  const pending = state.pendingEvent!;
  const player = getPlayer(state, playerId)!;
  const diceSum = state.lastDice ? state.lastDice[0] + state.lastDice[1] : 7;

  let next: GrandPromenadeState = {
    ...state,
    pendingEvent: null,
  };

  events.push({
    type: "EVENT_RESOLVED",
    playerId,
    cardId: pending.cardId,
    choiceIndex,
  });

  const grantCash = (amount: number, msg: string): GrandPromenadeState => {
    const players = updatePlayer(next.players, playerId, (p) => ({
      ...p,
      cash: p.cash + amount,
    }));
    return maybeFinishByStanding(
      {
        ...next,
        players,
        phase: "TURN_END_MANAGE",
        log: appendLog(next, msg, "sage"),
      },
      events
    );
  };

  const grantPassAndCash = (amount: number, msg: string): GrandPromenadeState => {
    const players = updatePlayer(next.players, playerId, (p) => ({
      ...p,
      cash: p.cash + amount,
      escapePasses: p.escapePasses + 1,
    }));
    return maybeFinishByStanding(
      {
        ...next,
        players,
        phase: "TURN_END_MANAGE",
        log: appendLog(next, msg, "sage"),
      },
      events
    );
  };

  switch (pending.cardId) {
    case "gz_express_tram": {
      if (choiceIndex === 0) {
        const moved = movePlayerForwardTo(next, playerId, START_TILE_ID, true);
        return resolveLandingTile(moved.state, playerId, diceSum, events);
      }
      const nextUnowned =
        findNextTileForward(player.position, (id) => {
          const spec = getTileById(id);
          return isPurchasableTile(spec) && !next.tiles[id]?.ownerId;
        }) ??
        findNextTileForward(player.position, (id) =>
          (TRAM_TILE_IDS as readonly number[]).includes(id)
        )!;
      const moved = movePlayerForwardTo(next, playerId, nextUnowned, true);
      return resolveLandingTile(moved.state, playerId, diceSum, events);
    }

    case "gz_lantern_parade": {
      if (choiceIndex === 0) {
        let collected = 0;
        let players = next.players.map((p) => {
          if (p.userId === playerId || p.bankrupt) return p;
          const paid = Math.min(p.cash, 40);
          collected += paid;
          return { ...p, cash: p.cash - paid };
        });
        const netGain = collected - 50;
        if (netGain >= 0) {
          players = updatePlayer(players, playerId, (p) => ({
            ...p,
            cash: p.cash + netGain,
          }));
          return maybeFinishByStanding(
            {
              ...next,
              players,
              phase: "TURN_END_MANAGE",
              log: appendLog(
                next,
                `${player.displayName} sponsored the Lantern Parade (+$${collected} from rivals, -$50 setup = +$${netGain})!`,
                "sage"
              ),
            },
            events
          );
        }
        return chargePlayerOrDebt(
          { ...next, players },
          playerId,
          null,
          -netGain,
          "Lantern Parade shortfall",
          "TURN_END_MANAGE",
          events
        );
      }
      return grantCash(90, `${player.displayName} ran a bustling Pastry Stand (+$90)!`);
    }

    case "gz_architect_grant": {
      if (choiceIndex === 0) {
        return grantPassAndCash(
          30,
          `${player.displayName} claimed a Jail Escape Pass + $30 Guild stipend!`
        );
      }
      return grantCash(100, `${player.displayName} collected the +$100 Guild Architect Grant!`);
    }

    case "gz_midnight_courier": {
      if (choiceIndex === 0) {
        const target = (player.position + 3) % BOARD_SIZE;
        const moved = movePlayerForwardTo(next, playerId, target, true);
        return resolveLandingTile(moved.state, playerId, diceSum, events);
      }
      const backTarget = (player.position - 2 + BOARD_SIZE) % BOARD_SIZE;
      const players = updatePlayer(next.players, playerId, (p) => ({
        ...p,
        position: backTarget,
      }));
      return resolveLandingTile(
        {
          ...next,
          players,
          log: appendLog(
            next,
            `${player.displayName} strolled back 2 spaces to ${getTileById(backTarget).name}.`
          ),
        },
        playerId,
        diceSum,
        events
      );
    }

    case "gz_reappraisal": {
      let buildingFee = 0;
      for (const spec of PROMENADE_TILES) {
        const st = next.tiles[spec.id];
        if (!st || st.ownerId !== playerId || st.shops <= 0) continue;
        buildingFee += st.shops === MAX_SHOPS_PER_TILE ? 75 : st.shops * 30;
      }
      const fee = choiceIndex === 0 ? buildingFee : 75;
      if (fee === 0) {
        return maybeFinishByStanding(
          {
            ...next,
            phase: "TURN_END_MANAGE",
            log: appendLog(
              next,
              `${player.displayName} passed District Reappraisal with $0 due!`,
              "sage"
            ),
          },
          events
        );
      }
      const res = chargePlayerOrDebt(
        next,
        playerId,
        null,
        fee,
        "District Reappraisal",
        "TURN_END_MANAGE",
        events
      );
      if (res.phase !== "DEBT_SETTLEMENT") {
        return maybeFinishByStanding(
          {
            ...res,
            log: appendLog(
              res,
              `${player.displayName} paid $${fee} for District Reappraisal.`,
              "terracotta"
            ),
          },
          events
        );
      }
      return res;
    }

    case "gz_grand_gala": {
      if (choiceIndex === 0) {
        const moved = movePlayerForwardTo(next, playerId, 23, true);
        return resolveLandingTile(moved.state, playerId, diceSum, events);
      }
      return grantCash(
        110,
        `${player.displayName} sold their Gala Invitation at the café (+$110)!`
      );
    }

    case "gz_harbor_windfall": {
      if (choiceIndex === 0) {
        const nextTram = findNextTileForward(player.position, (id) =>
          (TRAM_TILE_IDS as readonly number[]).includes(id)
        )!;
        const moved = movePlayerForwardTo(next, playerId, nextTram, true);
        return resolveLandingTile(moved.state, playerId, diceSum, events);
      }
      return grantCash(95, `${player.displayName} collected a +$95 Commuter Rebate!`);
    }

    case "gz_civic_goodwill": {
      if (choiceIndex === 0) {
        const rivals = next.players.filter((p) => !p.bankrupt && p.userId !== playerId);
        const lowestRival = rankPlayersForStanding(rivals, next.tiles).at(-1) ?? null;
        const withPass: GrandPromenadeState = {
          ...next,
          players: updatePlayer(next.players, playerId, (p) => ({
            ...p,
            escapePasses: p.escapePasses + 1,
          })),
        };
        const res = chargePlayerOrDebt(
          withPass,
          playerId,
          lowestRival?.userId ?? null,
          40,
          lowestRival ? `Goodwill gift to ${lowestRival.displayName}` : "Civic Goodwill",
          "TURN_END_MANAGE",
          events
        );
        if (res.phase !== "DEBT_SETTLEMENT") {
          return maybeFinishByStanding(
            {
              ...res,
              log: appendLog(
                res,
                `${player.displayName} gifted $40 to ${lowestRival?.displayName ?? "the Bank"} and earned a Jail Escape Pass!`,
                "gold"
              ),
            },
            events
          );
        }
        return res;
      }
      const res = chargePlayerOrDebt(
        next,
        playerId,
        null,
        60,
        "Civic Goodwill Levy",
        "TURN_END_MANAGE",
        events
      );
      if (res.phase !== "DEBT_SETTLEMENT") {
        return maybeFinishByStanding(
          {
            ...res,
            log: appendLog(res, `${player.displayName} paid $60 to the Civic Fund.`, "terracotta"),
          },
          events
        );
      }
      return res;
    }

    // ---- TOWN CHEST CARDS ----
    case "tc_bakeoff": {
      if (choiceIndex === 0) {
        return grantCash(135, `${player.displayName} won the Promenade Bake-Off (+$135)!`);
      }
      return grantPassAndCash(
        55,
        `${player.displayName} claimed the Honorary Key (+$55 & Jail Escape Pass)!`
      );
    }

    case "tc_tea_dividend": {
      if (choiceIndex === 0) {
        return grantCash(100, `${player.displayName} collected a +$100 Tea Cooperative dividend!`);
      }
      let collected = 0;
      let players = next.players.map((p) => {
        if (p.userId === playerId || p.bankrupt) return p;
        const paid = Math.min(p.cash, 35);
        collected += paid;
        return { ...p, cash: p.cash - paid };
      });
      players = updatePlayer(players, playerId, (p) => ({
        ...p,
        cash: p.cash + collected,
      }));
      return maybeFinishByStanding(
        {
          ...next,
          players,
          phase: "TURN_END_MANAGE",
          log: appendLog(
            next,
            `${player.displayName} shared a Neighborly Toast and collected +$${collected} from rivals!`,
            "sage"
          ),
        },
        events
      );
    }

    case "tc_guild_rebate": {
      if (choiceIndex === 0) {
        const buildable = PROMENADE_TILES.filter(
          (t) => canBuildShopOnTile(next, player, t.id, false).ok
        ).sort((a, b) => (b.buildCost ?? 0) - (a.buildCost ?? 0));

        if (buildable.length > 0) {
          const best = buildable[0]!;
          const curTile = next.tiles[best.id]!;
          const nextShops = curTile.shops + 1;
          const nextTiles: Record<number, TileOwnershipState> = {
            ...next.tiles,
            [best.id]: { ...curTile, shops: nextShops },
          };
          events.push({
            type: "BUILDING_CHANGED",
            playerId,
            tileId: best.id,
            shops: nextShops,
            delta: 1,
          });
          return maybeFinishByStanding(
            {
              ...next,
              tiles: nextTiles,
              phase: "TURN_END_MANAGE",
              log: appendLog(
                next,
                `${player.displayName} used the Guild Rebate for a FREE ${nextShops === MAX_SHOPS_PER_TILE ? "Grand Hotel" : "Shop"} on ${best.name}!`,
                "gold"
              ),
            },
            events
          );
        }
      }
      return grantCash(120, `${player.displayName} collected the +$120 Merchant Guild Rebate!`);
    }

    case "tc_tax_audit": {
      const tithe = Math.max(0, Math.round((player.cash * 0.1) / 5) * 5);
      const fee = choiceIndex === 0 ? 80 : tithe;
      if (fee === 0) {
        return maybeFinishByStanding(
          {
            ...next,
            phase: "TURN_END_MANAGE",
            log: appendLog(next, `${player.displayName} paid $0 on the 10% Cash Tithe!`, "sage"),
          },
          events
        );
      }
      const res = chargePlayerOrDebt(
        next,
        playerId,
        null,
        fee,
        "Streetlight Maintenance Levy",
        "TURN_END_MANAGE",
        events
      );
      if (res.phase !== "DEBT_SETTLEMENT") {
        return maybeFinishByStanding(
          {
            ...res,
            log: appendLog(
              res,
              `${player.displayName} paid $${fee} for Streetlight Maintenance.`,
              "terracotta"
            ),
          },
          events
        );
      }
      return res;
    }

    case "tc_street_market": {
      if (choiceIndex === 0) {
        const moved = movePlayerForwardTo(next, playerId, PLAZA_TILE_ID, true);
        return resolveLandingTile(moved.state, playerId, diceSum, events);
      }
      return grantCash(105, `${player.displayName} sold artisanal wares locally (+$105)!`);
    }

    case "tc_antiques": {
      if (choiceIndex === 0) {
        return grantCash(125, `${player.displayName} sold vintage tram tokens (+$125)!`);
      }
      return grantPassAndCash(
        60,
        `${player.displayName} donated antiques to the Museum (+$60 & Escape Pass)!`
      );
    }

    case "tc_roof_repair": {
      const ownedCount = Object.values(next.tiles).filter(
        (t) => t.ownerId === playerId
      ).length;
      const fee = choiceIndex === 0 ? ownedCount * 20 : 90;
      if (fee === 0) {
        return maybeFinishByStanding(
          {
            ...next,
            phase: "TURN_END_MANAGE",
            log: appendLog(next, `${player.displayName} had no storefronts needing repair ($0)!`, "sage"),
          },
          events
        );
      }
      const res = chargePlayerOrDebt(
        next,
        playerId,
        null,
        fee,
        "Spring Awning Repair",
        "TURN_END_MANAGE",
        events
      );
      if (res.phase !== "DEBT_SETTLEMENT") {
        return maybeFinishByStanding(
          {
            ...res,
            log: appendLog(res, `${player.displayName} paid $${fee} for Awning Repairs.`, "terracotta"),
          },
          events
        );
      }
      return res;
    }

    case "tc_tip_jar": {
      if (choiceIndex === 0) {
        return grantCash(95, `${player.displayName} collected +$95 from Café Regulars!`);
      }
      const moved = movePlayerForwardTo(next, playerId, START_TILE_ID, true);
      return resolveLandingTile(moved.state, playerId, diceSum, events);
    }

    default:
      return maybeFinishByStanding({ ...next, phase: "TURN_END_MANAGE" }, events);
  }
}

function resolveSealedAuction(
  state: GrandPromenadeState,
  events: GrandPromenadeEvent[]
): GrandPromenadeState {
  const auction = state.auction!;
  const tile = getTileById(auction.tileId);

  // Tiebreak order: clockwise starting AFTER the decliner, decliner last (prevents risk-free lowball pass)
  const triggerIdx = state.players.findIndex((p) => p.userId === auction.triggeredByUserId);
  const n = state.players.length;
  const tieOrder: string[] = [];
  for (let offset = 1; offset <= n; offset++) {
    const p = state.players[(triggerIdx + offset) % n]!;
    if (auction.eligibleBidderIds.includes(p.userId)) {
      tieOrder.push(p.userId);
    }
  }

  let bestBid = 0;
  let winnerId: string | null = null;
  for (const uid of tieOrder) {
    const bid = auction.sealedBids[uid] ?? 0;
    const bidder = getPlayer(state, uid);
    if (!bidder || bidder.bankrupt) continue;
    const validBid = Math.min(bid, bidder.cash);
    if (validBid >= MIN_AUCTION_BID && validBid > bestBid) {
      bestBid = validBid;
      winnerId = uid;
    }
  }

  const revealedBids = auction.eligibleBidderIds.map((uid) => {
    const p = getPlayer(state, uid)!;
    return {
      userId: uid,
      displayName: p.displayName,
      amount: auction.sealedBids[uid] ?? 0,
    };
  });

  if (!winnerId) {
    const reveal: AuctionResultReveal = {
      tileId: tile.id,
      tileName: tile.name,
      winnerId: null,
      winnerName: null,
      winningBid: 0,
      bids: revealedBids,
    };
    events.push({ type: "AUCTION_RESOLVED", tileId: tile.id, winnerId: null, winningBid: 0 });
    return maybeFinishByStanding(
      {
        ...state,
        phase: "TURN_END_MANAGE",
        auction: null,
        lastAuctionReveal: reveal,
        log: appendLog(
          state,
          `No bids placed for ${tile.name} — deed remains available from the Bank.`
        ),
      },
      events
    );
  }

  const winner = getPlayer(state, winnerId)!;
  const nextPlayers = updatePlayer(state.players, winnerId, (p) => ({
    ...p,
    cash: p.cash - bestBid,
  }));
  const nextTiles: Record<number, TileOwnershipState> = {
    ...state.tiles,
    [tile.id]: {
      ownerId: winnerId,
      shops: 0,
      mortgaged: false,
    },
  };
  const reveal: AuctionResultReveal = {
    tileId: tile.id,
    tileName: tile.name,
    winnerId,
    winnerName: winner.displayName,
    winningBid: bestBid,
    bids: revealedBids,
  };

  events.push({
    type: "AUCTION_RESOLVED",
    tileId: tile.id,
    winnerId,
    winningBid: bestBid,
  });

  return maybeFinishByStanding(
    {
      ...state,
      players: nextPlayers,
      tiles: nextTiles,
      phase: "TURN_END_MANAGE",
      auction: null,
      lastAuctionReveal: reveal,
      log: appendLog(
        state,
        `${winner.displayName} won ${tile.name} at Auction for $${bestBid} (List $${tile.price ?? 0})!`,
        "gold"
      ),
    },
    events
  );
}

export function clearPromenadeAfk(
  state: GrandPromenadeState,
  userId: string
): GrandPromenadeState {
  if (!state.players.some((p) => p.userId === userId && p.consecutiveTimeouts > 0)) {
    return state;
  }
  return {
    ...state,
    players: updatePlayer(state.players, userId, (p) => ({
      ...p,
      consecutiveTimeouts: 0,
    })),
  };
}

export const GrandPromenadeModule: GameModule<
  GrandPromenadeState,
  GrandPromenadeAction,
  GrandPromenadePublicState,
  GrandPromenadePrivateState,
  GrandPromenadeDisplayState,
  GrandPromenadeEvent,
  GrandPromenadeConfig
> = {
  slug: "grand-promenade",
  title: "Rent King",
  minPlayers: 2,
  maxPlayers: 6,

  createInitialState(
    players: GamePlayerSeed[],
    config: GrandPromenadeConfig = {},
    rngSeed: number
  ): GrandPromenadeState {
    if (players.length < 2 || players.length > 6) {
      throw new Error(
        `Rent King supports 2 to 6 players (received ${players.length}).`
      );
    }

    const mode: GrandPromenadeMode =
      config.mode === "classic" || config.targetNetWorth === 4000 ? "classic" : "quick";
    const resolvedConfig: ResolvedGrandPromenadeConfig = {
      mode,
      targetNetWorth: Math.max(
        1500,
        Math.min(10000, Number(config.targetNetWorth ?? (mode === "classic" ? 4000 : 2500)))
      ),
      maxRounds: Math.max(5, Math.min(40, Number(config.maxRounds ?? 20))),
      turnSeconds: Math.max(20, Math.min(180, Number(config.turnSeconds ?? 45))),
      startingCash: Math.max(500, Math.min(3000, Number(config.startingCash ?? 1000))),
    };

    const ordered = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const shufGazette = shuffleDeterministic(
      GAZETTE_CARDS.map((c) => c.id),
      rngSeed
    );
    const shufChest = shuffleDeterministic(
      TOWN_CHEST_CARDS.map((c) => c.id),
      shufGazette.nextSeed
    );

    const tiles: Record<number, TileOwnershipState> = {};
    for (const spec of PROMENADE_TILES) {
      if (isPurchasableTile(spec)) {
        tiles[spec.id] = { ownerId: null, shops: 0, mortgaged: false };
      }
    }

    const promenadePlayers: PromenadePlayer[] = ordered.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      seatIndex: p.seatIndex,
      cash: resolvedConfig.startingCash,
      position: START_TILE_ID,
      inJail: false,
      jailTurns: 0,
      escapePasses: 0,
      bankrupt: false,
      consecutiveTimeouts: 0,
      lapsCompleted: 0,
      totalRentCollected: 0,
    }));

    const first = promenadePlayers[0]!;
    return {
      config: resolvedConfig,
      rngSeed: shufChest.nextSeed,
      phase: "ROLL_OR_JAIL",
      round: 1,
      turnNumber: 1,
      players: promenadePlayers,
      activePlayerIndex: 0,
      tiles,
      lastDice: null,
      doublesStreak: 0,
      hasExtraRoll: false,
      landingTileId: START_TILE_ID,
      auction: null,
      lastAuctionReveal: null,
      pendingEvent: null,
      pendingDebt: null,
      activeTrade: null,
      tradesProposedThisTurn: 0,
      gazetteDeck: shufGazette.shuffled,
      chestDeck: shufChest.shuffled,
      winnerId: null,
      winReason: null,
      log: [
        {
          id: "gp_log_0",
          round: 1,
          text: `Welcome to Rent King! First to $${resolvedConfig.targetNetWorth.toLocaleString()} Net Worth (or highest after ${resolvedConfig.maxRounds} rounds) wins!`,
          tone: "gold",
        },
        {
          id: "gp_log_1",
          round: 1,
          text: `${first.displayName} takes the opening stroll along Sunlit Boulevard.`,
          tone: "neutral",
        },
      ],
    };
  },

  validateAction(
    state: GrandPromenadeState,
    playerId: string,
    action: GrandPromenadeAction
  ): ActionValidationResult {
    if (state.phase === "FINISHED") {
      return { valid: false, code: "GAME_FINISHED", message: "Match has already finished." };
    }

    const player = getPlayer(state, playerId);
    if (!player) {
      return { valid: false, code: "UNKNOWN_PLAYER", message: "You are not seated in this match." };
    }
    if (player.bankrupt) {
      return { valid: false, code: "BANKRUPT", message: "Bankrupt players cannot act." };
    }

    const active = getActivePlayer(state);
    const isActive = active.userId === playerId;

    if (action.type === "SUBMIT_BID") {
      if (state.phase !== "AUCTION" || !state.auction) {
        return { valid: false, code: "NO_AUCTION", message: "No auction is currently active." };
      }
      if (!state.auction.eligibleBidderIds.includes(playerId)) {
        return { valid: false, code: "NOT_ELIGIBLE", message: "You are not eligible for this auction." };
      }
      if (state.auction.sealedBids[playerId] !== undefined) {
        return { valid: false, code: "ALREADY_BID", message: "You already sealed your bid." };
      }
      if (!Number.isInteger(action.amount) || action.amount < 0) {
        return {
          valid: false,
          code: "INVALID_BID",
          message: "Bid must be a whole non-negative dollar amount.",
        };
      }
      if (action.amount !== 0 && action.amount < MIN_AUCTION_BID) {
        return {
          valid: false,
          code: "BID_TOO_LOW",
          message: `Bid $0 to pass or at least $${MIN_AUCTION_BID}.`,
        };
      }
      if (action.amount > player.cash) {
        return { valid: false, code: "INSUFFICIENT_FUNDS", message: "Bid exceeds your available cash." };
      }
      return { valid: true };
    }

    if (action.type === "RESPOND_TRADE") {
      if (!state.activeTrade || state.activeTrade.id !== action.tradeId) {
        return { valid: false, code: "NO_TRADE", message: "That trade offer is no longer active." };
      }
      if (state.activeTrade.toUserId !== playerId) {
        return { valid: false, code: "NOT_RECIPIENT", message: "Only the trade recipient can respond." };
      }
      if (action.accept) {
        const from = getPlayer(state, state.activeTrade.fromUserId);
        if (!from || from.bankrupt) {
          return { valid: false, code: "INVALID_PARTY", message: "Trade proposer is unavailable." };
        }
        if (from.cash < state.activeTrade.offerCash) {
          return { valid: false, code: "PROPOSER_FUNDS", message: "Proposer no longer has enough cash." };
        }
        if (player.cash < state.activeTrade.requestCash) {
          return { valid: false, code: "INSUFFICIENT_FUNDS", message: "You do not have enough cash for this trade." };
        }
        for (const tid of state.activeTrade.offerTileIds) {
          if (state.tiles[tid]?.ownerId !== from.userId || tileHasDistrictBuildings(state.tiles, tid)) {
            return { valid: false, code: "INVALID_DEED", message: "Offered deed is no longer eligible." };
          }
        }
        for (const tid of state.activeTrade.requestTileIds) {
          if (state.tiles[tid]?.ownerId !== playerId || tileHasDistrictBuildings(state.tiles, tid)) {
            return { valid: false, code: "INVALID_DEED", message: "Requested deed is no longer eligible." };
          }
        }
      }
      return { valid: true };
    }

    if (action.type === "CANCEL_TRADE") {
      if (!state.activeTrade || state.activeTrade.id !== action.tradeId) {
        return { valid: false, code: "NO_TRADE", message: "No matching active trade to cancel." };
      }
      if (state.activeTrade.fromUserId !== playerId) {
        return { valid: false, code: "NOT_PROPOSER", message: "Only the proposer can cancel this trade." };
      }
      return { valid: true };
    }

    if (action.type === "PAY_DEBT" || action.type === "DECLARE_BANKRUPTCY") {
      if (state.phase !== "DEBT_SETTLEMENT" || !state.pendingDebt) {
        return { valid: false, code: "NO_DEBT", message: "No outstanding debt to settle." };
      }
      if (state.pendingDebt.debtorId !== playerId) {
        return { valid: false, code: "NOT_DEBTOR", message: "Only the debtor can settle this debt." };
      }
      if (action.type === "PAY_DEBT" && player.cash < state.pendingDebt.amount) {
        return {
          valid: false,
          code: "STILL_SHORT",
          message: `Need $${state.pendingDebt.amount - player.cash} more to pay this debt.`,
        };
      }
      return { valid: true };
    }

    // Debt-settlement liquidation actions
    if (state.phase === "DEBT_SETTLEMENT") {
      if (state.pendingDebt?.debtorId !== playerId) {
        return { valid: false, code: "WAIT_DEBT", message: "Waiting for debtor to settle balance." };
      }
      if (action.type === "SELL_BUILDING") {
        const res = canSellBuildingOnTile(state, player, action.tileId);
        return res.ok
          ? { valid: true }
          : { valid: false, code: "CANNOT_SELL", message: res.reason ?? "Cannot sell building." };
      }
      if (action.type === "MORTGAGE_PROPERTY") {
        const res = canMortgageTile(state, player, action.tileId);
        return res.ok
          ? { valid: true }
          : { valid: false, code: "CANNOT_MORTGAGE", message: res.reason ?? "Cannot mortgage deed." };
      }
      return {
        valid: false,
        code: "SETTLE_DEBT_FIRST",
        message: "Sell buildings, mortgage deeds, pay your debt, or declare bankruptcy.",
      };
    }

    if (!isActive) {
      return {
        valid: false,
        code: "NOT_YOUR_TURN",
        message: `It is currently ${active.displayName}'s turn.`,
      };
    }

    switch (action.type) {
      case "ROLL_DICE": {
        const canRollStart = state.phase === "ROLL_OR_JAIL";
        const canRollDoubles = state.phase === "TURN_END_MANAGE" && state.hasExtraRoll;
        if (!canRollStart && !canRollDoubles) {
          return { valid: false, code: "WRONG_PHASE", message: "Cannot roll dice right now." };
        }
        return { valid: true };
      }

      case "PAY_BAIL": {
        if (state.phase !== "ROLL_OR_JAIL" || !player.inJail) {
          return { valid: false, code: "NOT_IN_JAIL", message: "You are not currently in Cozy Jail." };
        }
        if (player.cash < JAIL_BAIL_COST) {
          return { valid: false, code: "INSUFFICIENT_FUNDS", message: `Need $${JAIL_BAIL_COST} to pay bail.` };
        }
        return { valid: true };
      }

      case "USE_ESCAPE_PASS": {
        if (state.phase !== "ROLL_OR_JAIL" || !player.inJail) {
          return { valid: false, code: "NOT_IN_JAIL", message: "You are not currently in Cozy Jail." };
        }
        if (player.escapePasses <= 0) {
          return { valid: false, code: "NO_PASS", message: "You do not hold a Jail Escape Pass." };
        }
        return { valid: true };
      }

      case "BUY_PROPERTY": {
        if (state.phase !== "BUY_OR_AUCTION" || state.landingTileId === null) {
          return { valid: false, code: "WRONG_PHASE", message: "No property purchase is pending." };
        }
        const tile = getTileById(state.landingTileId);
        const price = tile.price ?? 0;
        if (state.tiles[tile.id]?.ownerId !== null) {
          return { valid: false, code: "ALREADY_OWNED", message: "This deed is already owned." };
        }
        if (player.cash < price) {
          return { valid: false, code: "INSUFFICIENT_FUNDS", message: `Need $${price} to buy ${tile.name}.` };
        }
        return { valid: true };
      }

      case "START_AUCTION": {
        if (state.phase !== "BUY_OR_AUCTION" || state.landingTileId === null) {
          return { valid: false, code: "WRONG_PHASE", message: "No property available to auction." };
        }
        return { valid: true };
      }

      case "CHOOSE_EVENT_OPTION": {
        if (state.phase !== "EVENT_CHOICE" || !state.pendingEvent) {
          return { valid: false, code: "NO_EVENT", message: "No Gazette or Town Chest choice is active." };
        }
        if (state.pendingEvent.playerId !== playerId) {
          return { valid: false, code: "NOT_EVENT_PLAYER", message: "Not your event card." };
        }
        if (action.choiceIndex !== 0 && action.choiceIndex !== 1) {
          return { valid: false, code: "INVALID_CHOICE", message: "Select a valid event option." };
        }
        return { valid: true };
      }

      case "BUILD_SHOP": {
        if (state.phase !== "ROLL_OR_JAIL" && state.phase !== "TURN_END_MANAGE") {
          return { valid: false, code: "WRONG_PHASE", message: "Finish the current step before building." };
        }
        if (state.activeTrade) {
          return {
            valid: false,
            code: "TRADE_PENDING",
            message: "Wait for or cancel the pending trade before building.",
          };
        }
        const res = canBuildShopOnTile(state, player, action.tileId, true);
        return res.ok
          ? { valid: true }
          : { valid: false, code: "CANNOT_BUILD", message: res.reason ?? "Cannot build here." };
      }

      case "SELL_BUILDING": {
        if (state.phase !== "ROLL_OR_JAIL" && state.phase !== "TURN_END_MANAGE") {
          return { valid: false, code: "WRONG_PHASE", message: "Cannot sell buildings in this phase." };
        }
        if (state.activeTrade) {
          return {
            valid: false,
            code: "TRADE_PENDING",
            message: "Wait for or cancel the pending trade before selling buildings.",
          };
        }
        const res = canSellBuildingOnTile(state, player, action.tileId);
        return res.ok
          ? { valid: true }
          : { valid: false, code: "CANNOT_SELL", message: res.reason ?? "Cannot sell building." };
      }

      case "MORTGAGE_PROPERTY": {
        if (state.phase !== "ROLL_OR_JAIL" && state.phase !== "TURN_END_MANAGE") {
          return { valid: false, code: "WRONG_PHASE", message: "Cannot mortgage deeds in this phase." };
        }
        if (state.activeTrade) {
          return {
            valid: false,
            code: "TRADE_PENDING",
            message: "Wait for or cancel the pending trade before mortgaging deeds.",
          };
        }
        const res = canMortgageTile(state, player, action.tileId);
        return res.ok
          ? { valid: true }
          : { valid: false, code: "CANNOT_MORTGAGE", message: res.reason ?? "Cannot mortgage deed." };
      }

      case "UNMORTGAGE_PROPERTY": {
        if (state.phase !== "ROLL_OR_JAIL" && state.phase !== "TURN_END_MANAGE") {
          return { valid: false, code: "WRONG_PHASE", message: "Cannot unmortgage deeds in this phase." };
        }
        if (state.activeTrade) {
          return {
            valid: false,
            code: "TRADE_PENDING",
            message: "Wait for or cancel the pending trade before unmortgaging deeds.",
          };
        }
        const res = canUnmortgageTile(state, player, action.tileId);
        return res.ok
          ? { valid: true }
          : { valid: false, code: "CANNOT_UNMORTGAGE", message: res.reason ?? "Cannot unmortgage deed." };
      }

      case "PROPOSE_TRADE": {
        if (state.phase !== "ROLL_OR_JAIL" && state.phase !== "TURN_END_MANAGE") {
          return { valid: false, code: "WRONG_PHASE", message: "Propose trades before rolling or before ending your turn." };
        }
        if (state.activeTrade) {
          return { valid: false, code: "TRADE_PENDING", message: "Cancel or wait for the current trade offer first." };
        }
        if (action.toUserId === playerId) {
          return { valid: false, code: "SELF_TRADE", message: "Cannot trade with yourself." };
        }
        const target = getPlayer(state, action.toUserId);
        if (!target || target.bankrupt) {
          return { valid: false, code: "INVALID_TARGET", message: "Trade partner is unavailable." };
        }
        if (
          !Number.isInteger(action.offerCash) ||
          action.offerCash < 0 ||
          !Number.isInteger(action.requestCash) ||
          action.requestCash < 0
        ) {
          return {
            valid: false,
            code: "INVALID_CASH",
            message: "Trade cash amounts must be whole non-negative numbers.",
          };
        }
        if (!Array.isArray(action.offerTileIds) || !Array.isArray(action.requestTileIds)) {
          return { valid: false, code: "INVALID_DEED", message: "Invalid trade deed list." };
        }
        const offerUnique = new Set(action.offerTileIds);
        const requestUnique = new Set(action.requestTileIds);
        if (
          offerUnique.size !== action.offerTileIds.length ||
          requestUnique.size !== action.requestTileIds.length
        ) {
          return { valid: false, code: "DUPLICATE_DEED", message: "Duplicate deed listed in trade." };
        }
        const offeringSomething = action.offerCash > 0 || action.offerTileIds.length > 0;
        const requestingSomething = action.requestCash > 0 || action.requestTileIds.length > 0;
        if (!offeringSomething && !requestingSomething) {
          return { valid: false, code: "EMPTY_TRADE", message: "Include cash or at least one deed in your trade." };
        }
        if (action.offerCash > player.cash) {
          return { valid: false, code: "INSUFFICIENT_FUNDS", message: "You do not have that much cash to offer." };
        }
        if (action.requestCash > target.cash) {
          return { valid: false, code: "TARGET_FUNDS", message: `${target.displayName} does not have $${action.requestCash} cash.` };
        }
        for (const tid of action.offerTileIds) {
          if (state.tiles[tid]?.ownerId !== playerId) {
            return { valid: false, code: "NOT_OWNER", message: "You can only offer deeds you own." };
          }
          if (tileHasDistrictBuildings(state.tiles, tid)) {
            return {
              valid: false,
              code: "HAS_BUILDINGS",
              message: "Sell all shops in a district before trading its deeds.",
            };
          }
        }
        for (const tid of action.requestTileIds) {
          if (state.tiles[tid]?.ownerId !== target.userId) {
            return { valid: false, code: "TARGET_NOT_OWNER", message: `${target.displayName} does not own that deed.` };
          }
          if (tileHasDistrictBuildings(state.tiles, tid)) {
            return {
              valid: false,
              code: "TARGET_HAS_BUILDINGS",
              message: "Cannot request deeds from a district with built shops.",
            };
          }
        }
        return { valid: true };
      }

      case "END_TURN": {
        if (state.phase !== "TURN_END_MANAGE") {
          return { valid: false, code: "WRONG_PHASE", message: "Complete your current move before ending turn." };
        }
        if (state.hasExtraRoll) {
          return {
            valid: false,
            code: "EXTRA_ROLL_PENDING",
            message: "You rolled doubles — roll again before ending your turn!",
          };
        }
        return { valid: true };
      }
    }
  },

  applyAction(
    state: GrandPromenadeState,
    playerId: string,
    action: GrandPromenadeAction
  ): ActionApplyResult<GrandPromenadeState, GrandPromenadeEvent> {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.message);
    }

    const events: GrandPromenadeEvent[] = [];
    const baseState: GrandPromenadeState = {
      ...state,
      players: updatePlayer(state.players, playerId, (p) =>
        p.consecutiveTimeouts > 0 ? { ...p, consecutiveTimeouts: 0 } : p
      ),
    };
    const player = getPlayer(baseState, playerId)!;

    if (action.type === "PAY_BAIL") {
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash - JAIL_BAIL_COST,
        inJail: false,
        jailTurns: 0,
      }));
      events.push({
        type: "JAIL_UPDATE",
        playerId,
        entered: false,
        reason: `Paid $${JAIL_BAIL_COST} bail`,
      });
      return {
        state: {
          ...baseState,
          players: nextPlayers,
          log: appendLog(
            baseState,
            `${player.displayName} paid $${JAIL_BAIL_COST} bail and stepped out of Cozy Jail!`,
            "sage"
          ),
        },
        events,
      };
    }

    if (action.type === "USE_ESCAPE_PASS") {
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        escapePasses: p.escapePasses - 1,
        inJail: false,
        jailTurns: 0,
      }));
      events.push({
        type: "JAIL_UPDATE",
        playerId,
        entered: false,
        reason: "Used Jail Escape Pass",
      });
      return {
        state: {
          ...baseState,
          players: nextPlayers,
          log: appendLog(
            baseState,
            `${player.displayName} presented a Jail Escape Pass and left Cozy Jail for free!`,
            "gold"
          ),
        },
        events,
      };
    }

    if (action.type === "ROLL_DICE") {
      const { dice, nextSeed } = roll2d6(baseState.rngSeed);
      const [d1, d2] = dice;
      const sum = d1 + d2;
      const isDoubles = d1 === d2;

      let working: GrandPromenadeState = {
        ...baseState,
        rngSeed: nextSeed,
        lastDice: dice,
        activeTrade: null,
        hasExtraRoll: false,
      };

      // Handle rolling from inside Cozy Jail
      if (player.inJail) {
        if (isDoubles) {
          const targetPos = (player.position + sum) % BOARD_SIZE;
          working = {
            ...working,
            players: updatePlayer(working.players, playerId, (p) => ({
              ...p,
              inJail: false,
              jailTurns: 0,
            })),
            doublesStreak: 0,
            hasExtraRoll: false,
            log: appendLog(
              working,
              `${player.displayName} rolled doubles (${d1}+${d2}) to stroll right out of Cozy Jail!`,
              "gold"
            ),
          };
          events.push({
            type: "JAIL_UPDATE",
            playerId,
            entered: false,
            reason: `Rolled doubles (${d1}+${d2})`,
          });
          const moved = movePlayerForwardTo(working, playerId, targetPos, true);
          events.push({
            type: "DICE_ROLLED",
            playerId,
            dice,
            isDoubles: true,
            fromPosition: player.position,
            toPosition: targetPos,
            passedStart: moved.passedStart,
            landedStart: moved.landedStart,
          });
          return {
            state: resolveLandingTile(moved.state, playerId, sum, events),
            events,
          };
        }

        // Did NOT roll doubles in jail
        if (player.jailTurns >= 2) {
          // 3rd attempt: mandatory $50 bail, then move!
          if (player.cash >= JAIL_BAIL_COST) {
            const targetPos = (player.position + sum) % BOARD_SIZE;
            working = {
              ...working,
              players: updatePlayer(working.players, playerId, (p) => ({
                ...p,
                cash: p.cash - JAIL_BAIL_COST,
                inJail: false,
                jailTurns: 0,
              })),
              log: appendLog(
                working,
                `${player.displayName} rolled ${d1}+${d2} on Turn 3 in Jail — paid $${JAIL_BAIL_COST} bail and moved ${sum} spaces.`,
                "neutral"
              ),
            };
            events.push({
              type: "JAIL_UPDATE",
              playerId,
              entered: false,
              reason: `3rd-turn bail ($${JAIL_BAIL_COST})`,
            });
            const moved = movePlayerForwardTo(working, playerId, targetPos, true);
            events.push({
              type: "DICE_ROLLED",
              playerId,
              dice,
              isDoubles: false,
              fromPosition: player.position,
              toPosition: targetPos,
              passedStart: moved.passedStart,
              landedStart: moved.landedStart,
            });
            return {
              state: resolveLandingTile(moved.state, playerId, sum, events),
              events,
            };
          }

          // Cannot immediately pay $50 3rd-turn bail -> debt settlement before moving!
          const debtState = chargePlayerOrDebt(
            working,
            playerId,
            null,
            JAIL_BAIL_COST,
            "3rd-turn Cozy Jail bail",
            "TURN_END_MANAGE",
            events,
            dice
          );
          return { state: debtState, events };
        }

        // Still jailed (turn 1 or 2)
        const nextJailTurns = player.jailTurns + 1;
        events.push({
          type: "DICE_ROLLED",
          playerId,
          dice,
          isDoubles: false,
          fromPosition: player.position,
          toPosition: player.position,
          passedStart: false,
          landedStart: false,
        });
        return {
          state: {
            ...working,
            players: updatePlayer(working.players, playerId, (p) => ({
              ...p,
              jailTurns: nextJailTurns,
            })),
            phase: "TURN_END_MANAGE",
            log: appendLog(
              working,
              `${player.displayName} rolled ${d1}+${d2} — enjoying another cozy cup of tea in Jail (Try ${nextJailTurns}/3).`
            ),
          },
          events,
        };
      }

      // Normal movement roll (not in jail)
      const nextStreak = isDoubles ? baseState.doublesStreak + 1 : 0;
      if (nextStreak >= 3) {
        const jailedPlayers = updatePlayer(working.players, playerId, (p) => ({
          ...p,
          position: JAIL_TILE_ID,
          inJail: true,
          jailTurns: 0,
        }));
        events.push({
          type: "DICE_ROLLED",
          playerId,
          dice,
          isDoubles: true,
          fromPosition: player.position,
          toPosition: JAIL_TILE_ID,
          passedStart: false,
          landedStart: false,
        });
        events.push({
          type: "JAIL_UPDATE",
          playerId,
          entered: true,
          reason: "Rolled 3 consecutive doubles",
        });
        return {
          state: {
            ...working,
            players: jailedPlayers,
            phase: "TURN_END_MANAGE",
            doublesStreak: 0,
            hasExtraRoll: false,
            landingTileId: JAIL_TILE_ID,
            log: appendLog(
              working,
              `${player.displayName} rolled 3 doubles in a row (${d1}+${d2}) — speeding straight to Cozy Jail!`,
              "terracotta"
            ),
          },
          events,
        };
      }

      const targetPos = (player.position + sum) % BOARD_SIZE;
      const moved = movePlayerForwardTo(working, playerId, targetPos, true);
      events.push({
        type: "DICE_ROLLED",
        playerId,
        dice,
        isDoubles,
        fromPosition: player.position,
        toPosition: targetPos,
        passedStart: moved.passedStart,
        landedStart: moved.landedStart,
      });

      const withRoll: GrandPromenadeState = {
        ...moved.state,
        doublesStreak: nextStreak,
        hasExtraRoll: isDoubles,
        log: appendLog(
          moved.state,
          `${player.displayName} rolled ${d1}+${d2} (${sum}${isDoubles ? " · Doubles!" : ""}) to ${getTileById(targetPos).name}.`
        ),
      };

      return {
        state: resolveLandingTile(withRoll, playerId, sum, events),
        events,
      };
    }

    if (action.type === "BUY_PROPERTY") {
      const tile = getTileById(baseState.landingTileId!);
      const price = tile.price ?? 0;
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash - price,
      }));
      const nextTiles: Record<number, TileOwnershipState> = {
        ...baseState.tiles,
        [tile.id]: {
          ownerId: playerId,
          shops: 0,
          mortgaged: false,
        },
      };
      events.push({ type: "PROPERTY_BOUGHT", playerId, tileId: tile.id, price });

      const nextState = maybeFinishByStanding(
        {
          ...baseState,
          players: nextPlayers,
          tiles: nextTiles,
          phase: "TURN_END_MANAGE",
          log: appendLog(
            baseState,
            `${player.displayName} purchased ${tile.name} for $${price}!`,
            "sage"
          ),
        },
        events
      );
      return { state: nextState, events };
    }

    if (action.type === "START_AUCTION") {
      return {
        state: startMandatoryAuction(baseState, baseState.landingTileId!, playerId, events),
        events,
      };
    }

    if (action.type === "SUBMIT_BID") {
      const auction = baseState.auction!;
      const nextSealed = { ...auction.sealedBids, [playerId]: action.amount };
      const updated: GrandPromenadeState = {
        ...baseState,
        auction: { ...auction, sealedBids: nextSealed },
      };

      const allSubmitted = auction.eligibleBidderIds.every(
        (uid) => nextSealed[uid] !== undefined
      );
      if (!allSubmitted) {
        return { state: updated, events };
      }

      return { state: resolveSealedAuction(updated, events), events };
    }

    if (action.type === "CHOOSE_EVENT_OPTION") {
      return {
        state: resolveEventChoice(baseState, playerId, action.choiceIndex, events),
        events,
      };
    }

    if (action.type === "BUILD_SHOP") {
      const tile = getTileById(action.tileId);
      const cost = tile.buildCost!;
      const cur = baseState.tiles[tile.id]!;
      const nextShops = cur.shops + 1;
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash - cost,
      }));
      const nextTiles: Record<number, TileOwnershipState> = {
        ...baseState.tiles,
        [tile.id]: { ...cur, shops: nextShops },
      };
      events.push({
        type: "BUILDING_CHANGED",
        playerId,
        tileId: tile.id,
        shops: nextShops,
        delta: 1,
      });
      const label =
        nextShops === MAX_SHOPS_PER_TILE ? "a Grand Hotel" : `Shop #${nextShops}`;
      return {
        state: maybeFinishByStanding(
          {
            ...baseState,
            players: nextPlayers,
            tiles: nextTiles,
            log: appendLog(
              baseState,
              `${player.displayName} built ${label} on ${tile.name} (-$${cost})!`,
              "gold"
            ),
          },
          events
        ),
        events,
      };
    }

    if (action.type === "SELL_BUILDING") {
      const tile = getTileById(action.tileId);
      const refund = getBuildingSellValue(tile);
      const cur = baseState.tiles[tile.id]!;
      const nextShops = cur.shops - 1;
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash + refund,
      }));
      const nextTiles: Record<number, TileOwnershipState> = {
        ...baseState.tiles,
        [tile.id]: { ...cur, shops: nextShops },
      };
      events.push({
        type: "BUILDING_CHANGED",
        playerId,
        tileId: tile.id,
        shops: nextShops,
        delta: -1,
      });
      return {
        state: {
          ...baseState,
          players: nextPlayers,
          tiles: nextTiles,
          log: appendLog(
            baseState,
            `${player.displayName} sold a building on ${tile.name} (+$${refund}).`
          ),
        },
        events,
      };
    }

    if (action.type === "MORTGAGE_PROPERTY") {
      const tile = getTileById(action.tileId);
      const value = tile.mortgageValue ?? Math.floor((tile.price ?? 0) / 2);
      const cur = baseState.tiles[tile.id]!;
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash + value,
      }));
      const nextTiles: Record<number, TileOwnershipState> = {
        ...baseState.tiles,
        [tile.id]: { ...cur, mortgaged: true },
      };
      events.push({
        type: "MORTGAGE_CHANGED",
        playerId,
        tileId: tile.id,
        mortgaged: true,
      });
      return {
        state: {
          ...baseState,
          players: nextPlayers,
          tiles: nextTiles,
          log: appendLog(
            baseState,
            `${player.displayName} mortgaged ${tile.name} for +$${value}.`
          ),
        },
        events,
      };
    }

    if (action.type === "UNMORTGAGE_PROPERTY") {
      const tile = getTileById(action.tileId);
      const cost = getUnmortgageCost(tile);
      const cur = baseState.tiles[tile.id]!;
      const nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash - cost,
      }));
      const nextTiles: Record<number, TileOwnershipState> = {
        ...baseState.tiles,
        [tile.id]: { ...cur, mortgaged: false },
      };
      events.push({
        type: "MORTGAGE_CHANGED",
        playerId,
        tileId: tile.id,
        mortgaged: false,
      });
      return {
        state: maybeFinishByStanding(
          {
            ...baseState,
            players: nextPlayers,
            tiles: nextTiles,
            log: appendLog(
              baseState,
              `${player.displayName} unmortgaged ${tile.name} (-$${cost})!`,
              "sage"
            ),
          },
          events
        ),
        events,
      };
    }

    if (action.type === "PROPOSE_TRADE") {
      const target = getPlayer(baseState, action.toUserId)!;
      const tradeId = `tr_${baseState.turnNumber}_${baseState.tradesProposedThisTurn + 1}`;
      const offer = {
        id: tradeId,
        fromUserId: playerId,
        toUserId: action.toUserId,
        offerCash: action.offerCash,
        offerTileIds: [...action.offerTileIds],
        requestCash: action.requestCash,
        requestTileIds: [...action.requestTileIds],
      };
      events.push({
        type: "TRADE_PROPOSED",
        tradeId,
        fromUserId: playerId,
        toUserId: action.toUserId,
      });
      return {
        state: {
          ...baseState,
          activeTrade: offer,
          tradesProposedThisTurn: baseState.tradesProposedThisTurn + 1,
          log: appendLog(
            baseState,
            `${player.displayName} proposed a trade to ${target.displayName}.`,
            "gold"
          ),
        },
        events,
      };
    }

    if (action.type === "CANCEL_TRADE") {
      const offer = baseState.activeTrade!;
      events.push({ type: "TRADE_RESOLVED", tradeId: offer.id, accepted: false });
      return {
        state: {
          ...baseState,
          activeTrade: null,
          log: appendLog(baseState, `${player.displayName} withdrew their trade offer.`),
        },
        events,
      };
    }

    if (action.type === "RESPOND_TRADE") {
      const offer = baseState.activeTrade!;
      const from = getPlayer(baseState, offer.fromUserId)!;
      events.push({ type: "TRADE_RESOLVED", tradeId: offer.id, accepted: action.accept });

      if (!action.accept) {
        return {
          state: {
            ...baseState,
            activeTrade: null,
            log: appendLog(
              baseState,
              `${player.displayName} declined ${from.displayName}'s trade offer.`
            ),
          },
          events,
        };
      }

      let nextPlayers = updatePlayer(baseState.players, from.userId, (p) => ({
        ...p,
        cash: p.cash - offer.offerCash + offer.requestCash,
      }));
      nextPlayers = updatePlayer(nextPlayers, playerId, (p) => ({
        ...p,
        cash: p.cash + offer.offerCash - offer.requestCash,
      }));

      const nextTiles: Record<number, TileOwnershipState> = { ...baseState.tiles };
      for (const tid of offer.offerTileIds) {
        nextTiles[tid] = { ...nextTiles[tid]!, ownerId: playerId };
      }
      for (const tid of offer.requestTileIds) {
        nextTiles[tid] = { ...nextTiles[tid]!, ownerId: from.userId };
      }

      return {
        state: maybeFinishByStanding(
          {
            ...baseState,
            players: nextPlayers,
            tiles: nextTiles,
            activeTrade: null,
            log: appendLog(
              baseState,
              `Deal struck! ${from.displayName} & ${player.displayName} completed a boulevard trade!`,
              "gold"
            ),
          },
          events
        ),
        events,
      };
    }

    if (action.type === "PAY_DEBT") {
      const debt = baseState.pendingDebt!;
      let nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: p.cash - debt.amount,
        ...(debt.pendingJailReleaseRoll ? { inJail: false, jailTurns: 0 } : {}),
      }));
      if (debt.creditorId) {
        nextPlayers = updatePlayer(nextPlayers, debt.creditorId, (p) => ({
          ...p,
          cash: p.cash + debt.amount,
          totalRentCollected: debt.reason.startsWith("Rent")
            ? p.totalRentCollected + debt.amount
            : p.totalRentCollected,
        }));
        if (debt.reason.startsWith("Rent") && baseState.landingTileId !== null) {
          events.push({
            type: "RENT_PAID",
            fromId: playerId,
            toId: debt.creditorId,
            tileId: baseState.landingTileId,
            amount: debt.amount,
          });
        }
      }

      const settled: GrandPromenadeState = {
        ...baseState,
        players: nextPlayers,
        pendingDebt: null,
        phase: debt.resumePhase,
        log: appendLog(
          baseState,
          `${player.displayName} raised funds and paid $${debt.amount} (${debt.reason}).`,
          "sage"
        ),
      };

      if (debt.pendingJailReleaseRoll) {
        const [d1, d2] = debt.pendingJailReleaseRoll;
        const sum = d1 + d2;
        const targetPos = (player.position + sum) % BOARD_SIZE;
        events.push({
          type: "JAIL_UPDATE",
          playerId,
          entered: false,
          reason: `Paid 3rd-turn bail ($${JAIL_BAIL_COST})`,
        });
        const moved = movePlayerForwardTo(settled, playerId, targetPos, true);
        events.push({
          type: "DICE_ROLLED",
          playerId,
          dice: debt.pendingJailReleaseRoll,
          isDoubles: false,
          fromPosition: player.position,
          toPosition: targetPos,
          passedStart: moved.passedStart,
          landedStart: moved.landedStart,
        });
        return {
          state: resolveLandingTile(moved.state, playerId, sum, events),
          events,
        };
      }

      return { state: maybeFinishByStanding(settled, events), events };
    }

    if (action.type === "DECLARE_BANKRUPTCY") {
      const debt = baseState.pendingDebt!;
      let liquidatedCash = player.cash;
      const nextTiles: Record<number, TileOwnershipState> = { ...baseState.tiles };

      for (const spec of PROMENADE_TILES) {
        if (!isPurchasableTile(spec)) continue;
        const st = nextTiles[spec.id];
        if (!st || st.ownerId !== playerId) continue;
        if (st.shops > 0) {
          liquidatedCash += st.shops * getBuildingSellValue(spec);
        }
        if (debt.creditorId) {
          nextTiles[spec.id] = {
            ownerId: debt.creditorId,
            shops: 0,
            mortgaged: st.mortgaged,
          };
        } else {
          nextTiles[spec.id] = {
            ownerId: null,
            shops: 0,
            mortgaged: false,
          };
        }
      }

      let nextPlayers = updatePlayer(baseState.players, playerId, (p) => ({
        ...p,
        cash: 0,
        bankrupt: true,
        inJail: false,
        escapePasses: 0,
      }));

      if (debt.creditorId) {
        nextPlayers = updatePlayer(nextPlayers, debt.creditorId, (p) => ({
          ...p,
          cash: p.cash + liquidatedCash,
        }));
      }

      const creditorName = debt.creditorId
        ? (getPlayer(baseState, debt.creditorId)?.displayName ?? "Creditor")
        : "the Bank";

      events.push({
        type: "PLAYER_BANKRUPT",
        playerId,
        creditorId: debt.creditorId,
      });

      const afterBankrupt: GrandPromenadeState = {
        ...baseState,
        phase: "TURN_END_MANAGE",
        players: nextPlayers,
        tiles: nextTiles,
        pendingDebt: null,
        hasExtraRoll: false,
        doublesStreak: 0,
        log: appendLog(
          baseState,
          `${player.displayName} declared bankruptcy — remaining assets transferred to ${creditorName}.`,
          "terracotta"
        ),
      };

      const checked = maybeFinishByStanding(afterBankrupt, events);
      if (checked.phase === "FINISHED") {
        return { state: checked, events };
      }

      return { state: advanceTurn(checked, events), events };
    }

    if (action.type === "END_TURN") {
      return { state: advanceTurn(baseState, events), events };
    }

    throw new Error("Unhandled Rent King action.");
  },

  onTurnTimeout(
    state: GrandPromenadeState
  ): ActionApplyResult<GrandPromenadeState, GrandPromenadeEvent> {
    if (state.phase === "FINISHED") {
      return { state, events: [] };
    }

    const markTimeout = (s: GrandPromenadeState, uid: string): GrandPromenadeState => ({
      ...s,
      players: updatePlayer(s.players, uid, (p) => ({
        ...p,
        consecutiveTimeouts: p.consecutiveTimeouts + 1,
      })),
    });

    if (state.activeTrade) {
      const trade = state.activeTrade;
      const res = this.applyAction(state, trade.toUserId, {
        type: "RESPOND_TRADE",
        tradeId: trade.id,
        accept: false,
      });
      return { state: res.state, events: res.events };
    }

    if (state.phase === "AUCTION" && state.auction) {
      let cur = state;
      const allEvents: GrandPromenadeEvent[] = [];
      for (const uid of state.auction.eligibleBidderIds) {
        if (cur.phase !== "AUCTION" || !cur.auction) break;
        if (cur.auction.sealedBids[uid] === undefined) {
          const res = this.applyAction(cur, uid, { type: "SUBMIT_BID", amount: 0 });
          cur = res.state;
          allEvents.push(...res.events);
        }
      }
      return { state: cur, events: allEvents };
    }

    if (state.phase === "DEBT_SETTLEMENT" && state.pendingDebt) {
      const debtorId = state.pendingDebt.debtorId;
      let cur = state;
      const allEvents: GrandPromenadeEvent[] = [];

      // Try auto-liquidating buildings & mortgaging lowest-value deeds to survive timeout
      let guard = 0;
      while (cur.phase === "DEBT_SETTLEMENT" && cur.pendingDebt && guard < 40) {
        guard++;
        const debtor = getPlayer(cur, debtorId)!;
        if (debtor.cash >= cur.pendingDebt.amount) {
          const res = this.applyAction(cur, debtorId, { type: "PAY_DEBT" });
          return { state: markTimeout(res.state, debtorId), events: [...allEvents, ...res.events] };
        }
        const sellTile = PROMENADE_TILES.find(
          (t) => canSellBuildingOnTile(cur, debtor, t.id).ok
        );
        if (sellTile) {
          const res = this.applyAction(cur, debtorId, {
            type: "SELL_BUILDING",
            tileId: sellTile.id,
          });
          cur = res.state;
          allEvents.push(...res.events);
          continue;
        }
        const mortTile = PROMENADE_TILES.find(
          (t) => canMortgageTile(cur, debtor, t.id).ok
        );
        if (mortTile) {
          const res = this.applyAction(cur, debtorId, {
            type: "MORTGAGE_PROPERTY",
            tileId: mortTile.id,
          });
          cur = res.state;
          allEvents.push(...res.events);
          continue;
        }
        const res = this.applyAction(cur, debtorId, { type: "DECLARE_BANKRUPTCY" });
        return { state: markTimeout(res.state, debtorId), events: [...allEvents, ...res.events] };
      }

      return { state: cur, events: allEvents };
    }

    const active = getActivePlayer(state);
    if (state.phase === "ROLL_OR_JAIL") {
      const res = this.applyAction(state, active.userId, { type: "ROLL_DICE" });
      return { state: markTimeout(res.state, active.userId), events: res.events };
    }

    if (state.phase === "BUY_OR_AUCTION") {
      const res = this.applyAction(state, active.userId, { type: "START_AUCTION" });
      return { state: markTimeout(res.state, active.userId), events: res.events };
    }

    if (state.phase === "EVENT_CHOICE" && state.pendingEvent) {
      const res = this.applyAction(state, state.pendingEvent.playerId, {
        type: "CHOOSE_EVENT_OPTION",
        choiceIndex: 0,
      });
      return { state: markTimeout(res.state, active.userId), events: res.events };
    }

    if (state.phase === "TURN_END_MANAGE") {
      if (state.hasExtraRoll) {
        const res = this.applyAction(state, active.userId, { type: "ROLL_DICE" });
        return { state: markTimeout(res.state, active.userId), events: res.events };
      }
      const res = this.applyAction(state, active.userId, { type: "END_TURN" });
      return { state: markTimeout(res.state, active.userId), events: res.events };
    }

    return { state, events: [] };
  },

  getPublicState(state: GrandPromenadeState): GrandPromenadePublicState {
    const active = getActivePlayer(state);
    return {
      config: state.config,
      phase: state.phase,
      round: state.round,
      turnNumber: state.turnNumber,
      activePlayerId: active.userId,
      players: state.players.map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        seatIndex: p.seatIndex,
        cash: p.cash,
        netWorth: computePlayerNetWorth(p, state.tiles),
        position: p.position,
        inJail: p.inJail,
        jailTurns: p.jailTurns,
        escapePasses: p.escapePasses,
        bankrupt: p.bankrupt,
        deedCount: Object.values(state.tiles).filter((t) => t.ownerId === p.userId).length,
        completeDistricts: getPlayerCompleteDistricts(state.tiles, p.userId, false),
        totalRentCollected: p.totalRentCollected,
        isAfk: p.consecutiveTimeouts >= 2,
      })),
      tiles: state.tiles,
      lastDice: state.lastDice,
      doublesStreak: state.doublesStreak,
      hasExtraRoll: state.hasExtraRoll,
      landingTileId: state.landingTileId,
      auction: state.auction
        ? {
            tileId: state.auction.tileId,
            triggeredByUserId: state.auction.triggeredByUserId,
            eligibleBidderIds: state.auction.eligibleBidderIds,
            submittedBidderIds: Object.keys(state.auction.sealedBids),
          }
        : null,
      lastAuctionReveal: state.lastAuctionReveal,
      pendingEvent: state.pendingEvent,
      pendingDebt: state.pendingDebt,
      activeTrade: state.activeTrade,
      winnerId: state.winnerId,
      winReason: state.winReason,
      log: state.log,
    };
  },

  getPrivateState(
    state: GrandPromenadeState,
    playerId: string
  ): GrandPromenadePrivateState {
    const player = getPlayer(state, playerId);
    if (!player || player.bankrupt || state.phase === "FINISHED") {
      return {
        playerId,
        isMyTurn: false,
        canRoll: false,
        canPayBail: false,
        canUseEscapePass: false,
        canBuyLandingTile: false,
        canDeclineLandingTile: false,
        canSubmitAuctionBid: false,
        myAuctionBid: null,
        canChooseEvent: false,
        canRespondTrade: false,
        canCancelTrade: false,
        canProposeTrade: false,
        canPayDebt: false,
        canDeclareBankruptcy: false,
        canEndTurn: false,
        buildableTileIds: [],
        sellableTileIds: [],
        mortgageableTileIds: [],
        unmortgageableTileIds: [],
        maxLiquidatableCash: 0,
      };
    }

    const active = getActivePlayer(state);
    const isMyTurn = active.userId === playerId;
    const isDebtor =
      state.phase === "DEBT_SETTLEMENT" && state.pendingDebt?.debtorId === playerId;
    const canManage =
      isMyTurn &&
      !state.activeTrade &&
      (state.phase === "ROLL_OR_JAIL" || state.phase === "TURN_END_MANAGE");

    const buildableTileIds = canManage
      ? PROMENADE_TILES.filter((t) => canBuildShopOnTile(state, player, t.id, true).ok).map(
          (t) => t.id
        )
      : [];

    const sellableTileIds =
      canManage || isDebtor
        ? PROMENADE_TILES.filter((t) => canSellBuildingOnTile(state, player, t.id).ok).map(
            (t) => t.id
          )
        : [];

    const mortgageableTileIds =
      canManage || isDebtor
        ? PROMENADE_TILES.filter((t) => canMortgageTile(state, player, t.id).ok).map(
            (t) => t.id
          )
        : [];

    const unmortgageableTileIds = canManage
      ? PROMENADE_TILES.filter((t) => canUnmortgageTile(state, player, t.id).ok).map(
          (t) => t.id
        )
      : [];

    const landingTile =
      state.landingTileId !== null ? PROMENADE_TILES[state.landingTileId] : undefined;

    return {
      playerId,
      isMyTurn,
      canRoll:
        isMyTurn &&
        (state.phase === "ROLL_OR_JAIL" ||
          (state.phase === "TURN_END_MANAGE" && state.hasExtraRoll)),
      canPayBail:
        isMyTurn &&
        state.phase === "ROLL_OR_JAIL" &&
        player.inJail &&
        player.cash >= JAIL_BAIL_COST,
      canUseEscapePass:
        isMyTurn &&
        state.phase === "ROLL_OR_JAIL" &&
        player.inJail &&
        player.escapePasses > 0,
      canBuyLandingTile:
        isMyTurn &&
        state.phase === "BUY_OR_AUCTION" &&
        Boolean(landingTile) &&
        player.cash >= (landingTile?.price ?? Infinity),
      canDeclineLandingTile: isMyTurn && state.phase === "BUY_OR_AUCTION",
      canSubmitAuctionBid:
        state.phase === "AUCTION" &&
        Boolean(state.auction?.eligibleBidderIds.includes(playerId)) &&
        state.auction?.sealedBids[playerId] === undefined,
      myAuctionBid: state.auction?.sealedBids[playerId] ?? null,
      canChooseEvent:
        state.phase === "EVENT_CHOICE" && state.pendingEvent?.playerId === playerId,
      canRespondTrade: Boolean(state.activeTrade && state.activeTrade.toUserId === playerId),
      canCancelTrade: Boolean(state.activeTrade && state.activeTrade.fromUserId === playerId),
      canProposeTrade: canManage && !state.activeTrade,
      canPayDebt: isDebtor && player.cash >= (state.pendingDebt?.amount ?? Infinity),
      canDeclareBankruptcy: isDebtor,
      canEndTurn: isMyTurn && state.phase === "TURN_END_MANAGE" && !state.hasExtraRoll,
      buildableTileIds,
      sellableTileIds,
      mortgageableTileIds,
      unmortgageableTileIds,
      maxLiquidatableCash: computeMaxLiquidatableCash(player, state.tiles),
    };
  },

  getDisplayState(state: GrandPromenadeState): GrandPromenadeDisplayState {
    return {
      phase: state.phase,
      mode: state.config.mode,
      round: state.round,
      maxRounds: state.config.maxRounds,
      targetNetWorth: state.config.targetNetWorth,
      activePlayerId: getActivePlayer(state).userId,
      winnerId: state.winnerId,
    };
  },

  isGameCompleted(state: GrandPromenadeState): boolean {
    return state.phase === "FINISHED";
  },

  getResults(state: GrandPromenadeState): GameResultSummary | null {
    if (state.phase !== "FINISHED" || !state.winnerId) {
      return null;
    }

    const ranked = rankPlayersForStanding(state.players, state.tiles);
    const winner = getPlayer(state, state.winnerId)!;
    const winNw = computePlayerNetWorth(winner, state.tiles);

    const headline =
      state.winReason === "LAST_TYCOON"
        ? `${winner.displayName} is the Last Tycoon Standing ($${winNw.toLocaleString()} Net Worth)!`
        : state.winReason === "NET_WORTH_TARGET"
          ? `${winner.displayName} reached $${winNw.toLocaleString()} Net Worth to win Rent King!`
          : `Round ${state.config.maxRounds} Cap — ${winner.displayName} wins with $${winNw.toLocaleString()} Net Worth!`;

    return {
      winningTeam: winner.displayName,
      headline,
      players: ranked.map((p) => {
        const nw = computePlayerNetWorth(p, state.tiles);
        const sets = getPlayerCompleteDistricts(state.tiles, p.userId, false);
        const deeds = Object.values(state.tiles).filter((t) => t.ownerId === p.userId).length;
        const setLabel =
          sets.length > 0
            ? `${sets.map((d) => DISTRICT_META[d].name.split(" ")[0]).join(", ")} Set`
            : `${deeds} Deeds`;
        return {
          userId: p.userId,
          displayName: p.displayName,
          score: nw,
          isWinner: p.userId === state.winnerId,
          roleLabel: p.bankrupt ? "Bankrupt" : `$${p.cash} Cash · ${setLabel}`,
        };
      }),
    };
  },
};
