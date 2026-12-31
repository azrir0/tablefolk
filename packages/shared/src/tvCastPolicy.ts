/**
 * Canonical Shared-TV / Phone-Controller Casting Policy for ALL TableFolk games.
 *
 * Architectural Rule (MUST be updated whenever a new game is added to TableFolk):
 * Every game explicitly declares a `tvCastCategory` so the app automatically knows
 * whether a phone casting to a living-room TV should become a dedicated board-free
 * Jackbox/AirConsole controller (`hideBoardOnPhoneController: true`) OR keep its
 * interactive board (`hideBoardOnPhoneController: false`).
 *
 * Categories:
 * 1. "airconsole-gamepad"  -> Real-time action games: 100% arena/world on TV; full-screen
 *                             thumbstick + tactile action buttons (+ secret role/compass) on phone.
 * 2. "jackbox-hand"        -> Party / card / social-deduction / drawing games: shared stage,
 *                             reveal theater, discard/tableau on TV; private hand, hold-to-peek
 *                             role, drawing canvas, or giant vote buttons on phone.
 * 3. "personal-station"    -> Personal tabletop / wallet games: shared order rail or main board
 *                             on TV; personal prep station or cash/deeds/roll/auction paddle on phone.
 * 4. "shared-board"        -> Dense spatial-placement or multi-card cost-comparison strategy games
 *                             (Carcassonne, Catan, Saboteur, Splendor): TV casts big spectator overview;
 *                             phones keep their interactive board so hex/tile/cost taps stay effortless.
 */

export type TvCastCategory =
  | "airconsole-gamepad"
  | "jackbox-hand"
  | "personal-station"
  | "shared-board";

export interface TvCastGamePolicy {
  slug: string;
  category: TvCastCategory;
  /**
   * When true, phones connected to a TV-cast table hide the shared board/map and render
   * a dedicated Jackbox/AirConsole controller UI (with an optional 1-tap "Full View" override).
   * When false, phones keep their normal board UI while the TV casts a shared spectator view.
   */
  hideBoardOnPhoneController: boolean;
  /** Concise pill label displayed in TV Lobby & Phone Lobby game pickers. */
  badgeLabel: "AirConsole Pad" | "TV Controller" | "Shared Board";
  /** One-line description of what renders on the Living Room TV. */
  tvSummary: string;
  /** One-line description of what renders on each player's phone. */
  phoneSummary: string;
}

export const TV_CAST_GAME_POLICIES: Record<string, TvCastGamePolicy> = {
  // --- TIER 1: Pure AirConsole Gamepads (Real-Time Action · Zero Board on Phone) ---
  "skillet-rush": {
    slug: "skillet-rush",
    category: "airconsole-gamepad",
    hideBoardOnPhoneController: true,
    badgeLabel: "AirConsole Pad",
    tvSummary: "Full 16:9 kitchen(s), stoves, orders, timer & 3-2-1 countdown",
    phoneSummary: "Full-screen joystick + Grab, Chop/Wash, Dash, Throw & held-item bar",
  },
  "crowd-hunt": {
    slug: "crowd-hunt",
    category: "airconsole-gamepad",
    hideBoardOnPhoneController: true,
    badgeLabel: "AirConsole Pad",
    tvSummary: "Top-down crowd venue, visible Seekers, jail & team task bar (hiders hidden)",
    phoneSummary: "Full-screen joystick + Capture/Task/Sprint + Hider secret disguise & task compass",
  },

  // --- TIER 2: Pure Jackbox Party & Private Hand Controllers (Zero Board on Phone) ---
  "sketch-relay": {
    slug: "sketch-relay",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Live submission tracker during rounds & giant Living Room Theater Showcase",
    phoneSummary: "100% full-screen drawing canvas / prompt pad & showcase reaction remote",
  },
  "chroma-flip": {
    slug: "chroma-flip",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Giant discard pile, color aura, turn direction & player card counts",
    phoneSummary: "Private hand cards, Draw, pulsing ONE CARD! panic button & color picker",
  },
  "gilded-deeds": {
    slug: "gilded-deeds",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Everyone's property sets, bank totals, actions left & steal animations",
    phoneSummary: "Private hand cards, target picker & urgent full-screen PAY / NO DEAL! prompts",
  },
  "lantern-watch": {
    slug: "lantern-watch",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "5-mission lantern track, proposed team, public vote board & mission reveals",
    phoneSummary: "Hold-to-peek secret role, giant Approve/Reject votes & Pass/Sabotage cards",
  },
  "night-trial": {
    slug: "night-trial",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Illustrated Village Square, Day/Night sky, Dawn Gazette, Trial Stand & Casebook reveals",
    phoneSummary: "Hold-to-peek secret role, Night target picker, Smart Casebook, secret chat & Guilty/Innocent votes",
  },
  "velvet-masque": {
    slug: "velvet-masque",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Masquerade circle, face-down masks, coin piles, swaps & claim showdowns",
    phoneSummary: "Private mask peek, Swap/Bluff/Claim buttons & giant Challenge/Pass flash",
  },
  dawnspire: {
    slug: "dawnspire",
    category: "jackbox-hand",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Current Age, all cities & wonders, lock-in ticks & military clashes",
    phoneSummary: "Your resources & trade costs + giant draft hand with Build / Wonder / Sell",
  },

  // --- TIER 3: Personal Station / Wallet Controllers (Zero Shared Board on Phone) ---
  "bistro-pass": {
    slug: "bistro-pass",
    category: "personal-station",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Giant shared Order Rail, dish timers, wave stars & pass indicators",
    phoneSummary: "100% personal Oak Prep Tabletop with chop/whisk/sizzle gestures & Pass Left/Right",
  },
  "grand-promenade": {
    slug: "grand-promenade",
    category: "personal-station",
    hideBoardOnPhoneController: true,
    badgeLabel: "TV Controller",
    tvSummary: "Full district board, moving tokens, dice rolls, events & auction stage",
    phoneSummary: "Your Cash Wallet & Deeds, giant Roll Dice, Buy/Bail cards & live Auction Paddle",
  },

  // --- TIER 4: Shared-Board Spatial Strategy Games (Phone Keeps Interactive Board) ---
  hearthvale: {
    slug: "hearthvale",
    category: "shared-board",
    hideBoardOnPhoneController: false,
    badgeLabel: "Shared Board",
    tvSummary: "Big-screen shared tile map & live scores for everyone around the table",
    phoneSummary: "Interactive tile board so you can zoom, rotate & tap exact frontier slots",
  },
  harborreach: {
    slug: "harborreach",
    category: "shared-board",
    hideBoardOnPhoneController: false,
    badgeLabel: "Shared Board",
    tvSummary: "Big-screen 19-hex island overview, dice rolls & leaderboard",
    phoneSummary: "Interactive hex island + private resource hand for exact road/cottage taps",
  },
  "treasure-trails": {
    slug: "treasure-trails",
    category: "shared-board",
    hideBoardOnPhoneController: false,
    badgeLabel: "Shared Board",
    tvSummary: "Big-screen tunnel maze, vaults & player tool statuses (roles hidden)",
    phoneSummary: "Private Miner/Mole role & spyglass intel + interactive tunnel grid",
  },
  "sunstone-guild": {
    slug: "sunstone-guild",
    category: "shared-board",
    hideBoardOnPhoneController: false,
    badgeLabel: "Shared Board",
    tvSummary: "Big-screen gem market, nobles & prestige standings",
    phoneSummary: "Full market & gem bank up close to compare exact card costs quickly",
  },
};

const DEFAULT_TV_CAST_POLICY: TvCastGamePolicy = {
  slug: "unknown",
  category: "shared-board",
  hideBoardOnPhoneController: false,
  badgeLabel: "Shared Board",
  tvSummary: "Big-screen shared board view (private hands hidden)",
  phoneSummary: "Standard interactive controls with your private hand",
};

/** Returns the TV Cast policy for any game slug (defaults safely to shared-board). */
export function getTvCastPolicy(slug: string): TvCastGamePolicy {
  return TV_CAST_GAME_POLICIES[slug] ?? { ...DEFAULT_TV_CAST_POLICY, slug };
}

/** True when phones casting to a TV should hide the shared board and show a dedicated controller. */
export function shouldUsePhoneController(slug: string): boolean {
  return getTvCastPolicy(slug).hideBoardOnPhoneController;
}
