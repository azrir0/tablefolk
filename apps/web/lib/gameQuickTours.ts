import type { GameIconName } from "@/components/GameIcons";
import type { SupportedGameSlug } from "./gameTutorials";

export type QuickTourVisualId =
  | "tt-roles"
  | "tt-board-flip"
  | "tt-tools"
  | "tt-actions"
  | "tt-quickfix"
  | "tt-table-tools"
  | "hv-goal"
  | "hv-folk"
  | "hv-match-rotate"
  | "hv-architect-hand"
  | "hv-scoring"
  | "hv-table-tools"
  | "vm-goal"
  | "vm-curtain"
  | "vm-stage-fine"
  | "vm-cloak-swap"
  | "vm-challenge"
  | "vm-table-tools"
  | "sg-goal"
  | "sg-bank"
  | "sg-market"
  | "sg-engine"
  | "sg-reserve"
  | "sg-patrons"
  | "hr-goal"
  | "hr-island"
  | "hr-hand"
  | "hr-build"
  | "hr-scrolls"
  | "hr-awards"
  | "ds-goal"
  | "ds-wonder"
  | "ds-hand"
  | "ds-actions"
  | "ds-neighbors"
  | "ds-kingdoms"
  | "lw-goal"
  | "lw-council"
  | "lw-actions"
  | "lw-dossier"
  | "lw-ledger"
  | "lw-chronicle"
  | "gp-goal"
  | "gp-board"
  | "gp-auction"
  | "gp-build"
  | "gp-trade"
  | "gp-players"
  | "gd-goal"
  | "gd-hand"
  | "gd-bank"
  | "gd-sets"
  | "gd-counter"
  | "gd-payment"
  | "cf-goal"
  | "cf-pile"
  | "cf-stack"
  | "cf-challenge"
  | "cf-chroma"
  | "cf-rules"
  | "sr-modes"
  | "sr-prompt"
  | "sr-canvas"
  | "sr-tools"
  | "sr-onion"
  | "sr-album"
  | "bp-goal"
  | "bp-ticket"
  | "bp-pass"
  | "bp-prep"
  | "bp-ring"
  | "bp-stars"
  | "srush-blueprint"
  | "srush-orders"
  | "srush-cook"
  | "srush-throw"
  | "srush-fire"
  | "srush-modes"
  | "ch-crowd"
  | "ch-blend"
  | "ch-jail"
  | "ch-venues"
  | "nt-roles"
  | "nt-night"
  | "nt-casebook"
  | "nt-trial";

export interface QuickTourFeatureBullet {
  label: string;
  detail: string;
}

export interface QuickTourStep {
  id: string;
  /** Matches `data-tour="..."` on the live game UI for spotlight coachmarks */
  targetId: string;
  badge: string;
  title: string;
  icon: GameIconName;
  accent: "sage" | "amber" | "terracotta";
  summary: string;
  features: QuickTourFeatureBullet[];
  tryItHint: string;
  visualId: QuickTourVisualId;
}

export interface GameQuickTourConfig {
  slug: SupportedGameSlug;
  title: string;
  subtitle: string;
  estimatedSec: number;
  icon: GameIconName;
  steps: QuickTourStep[];
}

export const GAME_QUICK_TOURS: Record<SupportedGameSlug, GameQuickTourConfig> = {
  "treasure-trails": {
    slug: "treasure-trails",
    title: "Gold Mole",
    subtitle: "6-step interactive walkthrough of hidden roles, paths & tools",
    estimatedSec: 45,
    icon: "game-trails",
    steps: [
      {
        id: "tt-step-1",
        targetId: "tt-header",
        badge: "GOAL & HUD",
        title: "Secret Role & Turn Clock",
        icon: "role-explorer",
        accent: "sage",
        summary:
          "Track the **Round**, remaining **Deck**, and live **Turn Timer** up top. Your private role pill sits on the right — tap it anytime to hide from shoulder-peekers!",
        features: [
          {
            label: "Explorers",
            detail: "Connect an open trail from Base Camp to the hidden Treasure Chest.",
          },
          {
            label: "Impostors",
            detail: "Stall and sabotage until the deck and all hands run empty.",
          },
        ],
        tryItHint: "Tap your Explorer / Impostor badge anytime to toggle privacy mode.",
        visualId: "tt-roles",
      },
      {
        id: "tt-step-2",
        targetId: "tt-board",
        badge: "THE BOARD",
        title: "9×5 Trail & 3 Sealed Vaults",
        icon: "game-trails",
        accent: "sage",
        summary:
          "All trails grow out of **Base Camp** on the left toward **3 Sealed Vaults** on the right — **1 Treasure Chest** and **2 Empty Ruins**.",
        features: [
          {
            label: "Glowing Green Cells",
            detail: "When you pick a Path Tile, every valid connected slot lights up automatically.",
          },
          {
            label: "Zoom / Fit All",
            detail: "Tap Zoom on mobile anytime to inspect tight junctions closely.",
          },
        ],
        tryItHint: "Reaching an Empty Ruins flips it open and the expedition keeps going!",
        visualId: "tt-board-flip",
      },
      {
        id: "tt-step-3",
        targetId: "tt-players",
        badge: "TOOL SLOTS",
        title: "1-to-1 Tools: Break & Fix",
        icon: "tool-pickaxe",
        accent: "terracotta",
        summary:
          "Every player shows **3 Tool Slots**: **Lantern**, **Compass**, and **Pickaxe**. A red slash blocks that player from placing Path Tiles!",
        features: [
          {
            label: "Red Break Cards",
            detail: "Target any player's intact matching tool icon to stall their progress.",
          },
          {
            label: "Green Fix / Dual Fix",
            detail: "Tap a slashed matching tool to repair yourself or a trusted teammate.",
          },
        ],
        tryItHint: "Icons always match 1-to-1 — look for bouncing rings when a target is valid.",
        visualId: "tt-tools",
      },
      {
        id: "tt-step-4",
        targetId: "tt-hand",
        badge: "YOUR HAND",
        title: "Paths, Flip 180° & Action Cards",
        icon: "action-peek-vault",
        accent: "amber",
        summary:
          "On your turn, select **1 card** from your hand to play onto the board or a player — you automatically draw back up afterward.",
        features: [
          {
            label: "Flip 180°",
            detail: "Spin any selected Path Tile before dropping it on a green cell.",
          },
          {
            label: "Peek Vault & Blast Tile",
            detail: "Secretly inspect 1 vault (private badge!) or blast dead-end boulders.",
          },
        ],
        tryItHint: "Only you see the badge after using Peek Vault — guide or bluff wisely!",
        visualId: "tt-actions",
      },
      {
        id: "tt-step-5",
        targetId: "tt-actions",
        badge: "SELF-RESCUE",
        title: "Discard & Quick Fix (2-for-1)",
        icon: "quick-fix",
        accent: "terracotta",
        summary:
          "Stuck with awkward cards or a broken tool? You are **never permanently locked out** of the round.",
        features: [
          {
            label: "Discard 1 Card",
            detail: "Pass quietly face-down to refresh your hand without revealing it.",
          },
          {
            label: "Quick Fix Rescue",
            detail: "Discard any 2 cards to repair 1 of your own broken tools immediately!",
          },
        ],
        tryItHint: "If nobody fixes your tool, tap Quick Fix as soon as it appears in your bar.",
        visualId: "tt-quickfix",
      },
      {
        id: "tt-step-6",
        targetId: "tt-tools",
        badge: "TABLE TOOLS",
        title: "Board Marker, Quick Bluffs & Rules",
        icon: "cafe-cup",
        accent: "amber",
        summary:
          "Coordinate routes — or sow chaos — using TableFolk's live social tools right in the top bar.",
        features: [
          {
            label: "Live Board Marker",
            detail: "Tap Mark to draw paths or ping suspicious vaults for everyone to see.",
          },
          {
            label: "Table Chat & Rules",
            detail: "Send 1-tap Quick Bluffs in Chat, or reopen Rules / Tour anytime.",
          },
        ],
        tryItHint: "You're ready! Watch who discards often or builds dead ends.",
        visualId: "tt-table-tools",
      },
    ],
  },

  hearthvale: {
    slug: "hearthvale",
    title: "Tile Town",
    subtitle: "6-step interactive walkthrough of tile-laying, Folk & scoring",
    estimatedSec: 45,
    icon: "game-hearthvale",
    steps: [
      {
        id: "hv-step-1",
        targetId: "hv-header",
        badge: "GOAL & HUD",
        title: "Valley Stack & Turn Phase",
        icon: "game-hearthvale",
        accent: "amber",
        summary:
          "Build the sunlit valley together and score the most **Victory Points** before the tile stack hits **0 left**.",
        features: [
          {
            label: "2-Step Turn Rhythm",
            detail: "Every turn is simple: (1) Place 1 Tile, then (2) optionally Claim with Folk.",
          },
          {
            label: "Final Scoring",
            detail: "When the last tile drops, incomplete Roads, Towns & Windmills still score!",
          },
        ],
        tryItHint: "Watch the pulsing turn badge — green means Place Tile, gold means Claim Folk.",
        visualId: "hv-goal",
      },
      {
        id: "hv-step-2",
        targetId: "hv-players",
        badge: "YOUR FOLK",
        title: "Scoreboard, Villagers & Mayor",
        icon: "hv-mayor",
        accent: "sage",
        summary:
          "Track everyone's score and remaining Folk supply. Claimed Folk **return to your hand** the moment their feature finishes!",
        features: [
          {
            label: "6 Villagers (Strength 1)",
            detail: "Your everyday builders for Roads, Towns, and Windmills.",
          },
          {
            label: "1 Mayor (Strength 2)",
            detail: "Counts as 2 Folk — breaks ties when two rivals merge into the same Town!",
          },
        ],
        tryItHint: "Don't burn all your Folk early — keep 1–2 free for surprise Windmills.",
        visualId: "hv-folk",
      },
      {
        id: "hv-step-3",
        targetId: "hv-board",
        badge: "THE VALLEY",
        title: "Matching Edges & Glowing Slots",
        icon: "hv-town",
        accent: "sage",
        summary:
          "Every touching edge must match cleanly: **Towns meet Towns**, **Roads meet Roads**, and **Meadows meet Meadows**.",
        features: [
          {
            label: "Glowing Green + Slots",
            detail: "Tap any glowing spot on the valley map to preview your tile right in place.",
          },
          {
            label: "Rotate 90° & Confirm",
            detail: "Tap the previewed tile again (or Rotate 90° / R) to spin before confirming.",
          },
        ],
        tryItHint: "Use the Zoom toggle anytime on mobile as the valley expands outward.",
        visualId: "hv-match-rotate",
      },
      {
        id: "hv-step-4",
        targetId: "hv-hand",
        badge: "ARCHITECT HAND",
        title: "2-Tile Choice Every Turn",
        icon: "card-deck",
        accent: "amber",
        summary:
          "You always hold **2 Tiles** in your Architect Hand — compare how many open spots each tile fits and pick the stronger play!",
        features: [
          {
            label: "Bonus Badges",
            detail: "Look for Crest (+2 Town pts), Lantern (×2 Road pts), and Windmill (9 pts).",
          },
          {
            label: "Zero Dead Turns",
            detail: "Tap between Tile 1 and Tile 2 to preview their valid spots instantly.",
          },
        ],
        tryItHint: "Hold onto a tricky Town Cap to close a rival's mega-town — or finish yours!",
        visualId: "hv-architect-hand",
      },
      {
        id: "hv-step-5",
        targetId: "hv-scoring",
        badge: "CLAIM & SCORE",
        title: "Towns, Roads & Windmills",
        icon: "hv-windmill",
        accent: "terracotta",
        summary:
          "After placing a tile, tap any glowing pin on that new tile to drop a **Villager** or **Mayor** — or tap **Skip Folk** to save supply.",
        features: [
          {
            label: "Towns",
            detail: "3 pts for a 2-tile town; 2 pts/tile + 2 per Crest for 3+ tile walled towns.",
          },
          {
            label: "Roads & Windmills",
            detail: "Roads score 1/tile (2/tile with a Lantern); Windmills score 9 when surrounded!",
          },
        ],
        tryItHint: "You can only claim an unclaimed feature — merge two towns later to contest!",
        visualId: "hv-scoring",
      },
      {
        id: "hv-step-6",
        targetId: "hv-tools",
        badge: "TABLE TOOLS",
        title: "Valley Marker, Chat & Rules",
        icon: "cafe-cup",
        accent: "amber",
        summary:
          "Point out shared town merges, celebrate clutch draws, or double-check scoring anytime from the top bar.",
        features: [
          {
            label: "Live Marker Pen",
            detail: "Tap Mark to circle prime windmill spots or sketch road plans on the valley.",
          },
          {
            label: "Quick Reactions & Rules",
            detail: "Cheer in Table Chat or tap Rules / Tour whenever you need a refresher.",
          },
        ],
        tryItHint: "You're all set — claim your first Road or Town to get on the board!",
        visualId: "hv-table-tools",
      },
    ],
  },

  "velvet-masque": {
    slug: "velvet-masque",
    title: "Mask Swap",
    subtitle: "6-step interactive walkthrough of Curtain Call, swaps & bluffs",
    estimatedSec: 45,
    icon: "game-masque",
    steps: [
      {
        id: "vm-step-1",
        targetId: "vm-header",
        badge: "GOAL & HUD",
        title: "Gold Goal & Gala Phase",
        icon: "trophy",
        accent: "amber",
        summary:
          "Every guest starts with **6 Gold**. Reach the **Gold Goal** (**13g** standard / **10g** quick) first to win the masquerade!",
        features: [
          {
            label: "Instant Victory",
            detail: "Hit the Gold Goal on any turn to claim the Gala crown immediately.",
          },
          {
            label: "Bankruptcy End",
            detail: "If any guest drops to 0 Gold, the match ends and the richest guest wins!",
          },
        ],
        tryItHint: "Keep an eye on the pulsing phase pill — red means it's time to Challenge or act!",
        visualId: "vm-goal",
      },
      {
        id: "vm-step-2",
        targetId: "vm-players",
        badge: "CURTAIN CALL",
        title: "Memorize, Then Face-Down!",
        icon: "game-masque",
        accent: "terracotta",
        summary:
          "At match start, all masks are briefly **face-up** during Curtain Call — then the curtain closes and every mask flips **face-down**!",
        features: [
          {
            label: "Memory Under Pressure",
            detail: "Even you don't see your own mask after swaps unless you spend a turn to Peek.",
          },
          {
            label: "Gold & Turn Highlight",
            detail: "Watch each guest's Gold stack to spot who's closing in on the win.",
          },
        ],
        tryItHint: "During Curtain Call, memorize your own mask and at least two neighbors!",
        visualId: "vm-curtain",
      },
      {
        id: "vm-step-3",
        targetId: "vm-stage",
        badge: "STAGE & FINES",
        title: "Velvet Stage & The Fine Box",
        icon: "coin-gold",
        accent: "amber",
        summary:
          "Extra unassigned masks rest face-down on the **Velvet Stage**, while failed bluffs and wrong challenges drop **1 Gold** into the **Fine Box**.",
        features: [
          {
            label: "Velvet Stage Swaps",
            detail: "Swap your card with a Stage mask to quietly steal an unclaimed power!",
          },
          {
            label: "Magistrate Jackpot",
            detail: "Claiming the Magistrate sweeps up to 4 Gold straight out of the Fine Box.",
          },
        ],
        tryItHint: "Watch the Fine Box — once it holds 3–4 Gold, someone will bluff Magistrate!",
        visualId: "vm-stage-fine",
      },
      {
        id: "vm-step-4",
        targetId: "vm-dock",
        badge: "YOUR TURN",
        title: "Swap, Secret Peek, or Announce",
        icon: "vm-jester",
        accent: "sage",
        summary:
          "The **first 4 turns** are Swap-only to scramble everyone's memory. After that, choose **1 of 3 Gala Moves** each turn:",
        features: [
          {
            label: "Velvet Cloak Swap",
            detail: "Pull 2 masks under the cloak — then secretly Actually Swap OR Fake-Swap (Keep)!",
          },
          {
            label: "Peek or Announce Mask",
            detail: "Privately check your own card, OR claim ANY of the 8 Masks (truth or bluff!).",
          },
        ],
        tryItHint: "Fake-swapping lets you keep your true mask while convincing rivals you traded it!",
        visualId: "vm-cloak-swap",
      },
      {
        id: "vm-step-5",
        targetId: "vm-roster",
        badge: "SHOWDOWN",
        title: "8-Mask Ribbon & Challenges",
        icon: "vm-monarch",
        accent: "terracotta",
        summary:
          "The top ribbon shows every **In-Play Mask** and its power. Whenever someone announces a Mask, every other guest chooses **Pass** or **Challenge**!",
        features: [
          {
            label: "Unchallenged Claim",
            detail: "Nobody challenges? The announced power fires automatically — even a bold bluff!",
          },
          {
            label: "Challenged Showdown",
            detail: "Claimed cards flip face-up: the true holder uses the power; every fake pays 1g Fine!",
          },
        ],
        tryItHint: "Even if you're bluffing, stay calm — hesitation gives away a fake claim!",
        visualId: "vm-challenge",
      },
      {
        id: "vm-step-6",
        targetId: "vm-tools",
        badge: "TABLE TOOLS",
        title: "Board Marker, Quick Bluffs & Rules",
        icon: "cafe-cup",
        accent: "amber",
        summary:
          "Use the salon's social tools to accuse rivals, track swaps, or inspect all 8 Mask powers at a glance.",
        features: [
          {
            label: "Salon Marker Pen",
            detail: "Tap Mark to circle suspicious guests or draw swap arrows on the velvet table.",
          },
          {
            label: "Quick Bluffs & Rules",
            detail: "Drop 1-tap theatrical bluffs in Chat, or tap Rules / Tour anytime.",
          },
        ],
        tryItHint: "You're ready for the Gala — trust nobody, not even your own memory!",
        visualId: "vm-table-tools",
      },
    ],
  },

  "sunstone-guild": {
    slug: "sunstone-guild",
    title: "Gem Craft",
    subtitle: "6-step interactive tour of gems, Relic engines, Catalysts & Patrons",
    estimatedSec: 45,
    icon: "game-sunstone",
    steps: [
      {
        id: "sg-step-1",
        targetId: "sg-header",
        badge: "GOAL & PACE",
        title: "Race to 15 Prestige (Final Round!)",
        icon: "game-sunstone",
        accent: "amber",
        summary:
          "Track the **Round**, **Prestige Goal** (12★ Quick or 15★ Classic), and **Turn Clock** up top. Reaching the goal triggers an equal-turns **Final Round**!",
        features: [
          {
            label: "Clean Tiebreaker",
            detail: "Tied at highest Prestige? The artisan with FEWER crafted Relics wins the Crown!",
          },
          {
            label: "Tour & Rules Anytime",
            detail: "Tap Tour or Rules in the top bar whenever you want a quick refresher.",
          },
        ],
        tryItHint: "Watch for the glowing FINAL ROUND badge once someone reaches the target!",
        visualId: "sg-goal",
      },
      {
        id: "sg-step-2",
        targetId: "sg-bank",
        badge: "GEM BANK",
        title: "Draft 3 Different or 2 Matching Gems",
        icon: "sg-ruby",
        accent: "sage",
        summary:
          "Tap gem chips in the **Gem Bank** to stage your pick, then tap **Take Gems**. You can hold up to **10 gems** at the end of your turn.",
        features: [
          {
            label: "3 Different Base Colors",
            detail: "Take 1 each of up to 3 distinct colors (Ruby, Sapphire, Emerald, Amethyst, Pearl).",
          },
          {
            label: "2 of the Same Color",
            detail: "Tap one color twice to take 2 — ONLY allowed when 4+ remain in that stack!",
          },
        ],
        tryItHint: "Try tapping gem chips in the bank — valid double-takes highlight automatically!",
        visualId: "sg-bank",
      },
      {
        id: "sg-step-3",
        targetId: "sg-market",
        badge: "ARTISAN MARKET",
        title: "3 Tiers of Relics, ⚡ Catalysts & 2× Masterworks",
        icon: "sg-emerald",
        accent: "sage",
        summary:
          "Every crafted **Relic** stays in your workshop forever, permanently discounting future cards of its color! Cards you can buy right now glow **emerald**.",
        features: [
          {
            label: "⚡ Tier I Catalysts",
            detail: "Spark-badged Tier I cards immediately refund +1 free matching gem from the bank!",
          },
          {
            label: "2× Tier III Masterworks",
            detail: "Select high-tier Masterworks award 2× permanent discounts to skyrocket toward Patrons!",
          },
        ],
        tryItHint: "Tap any Market card to inspect exact discounts & auto-Gold fill before crafting.",
        visualId: "sg-market",
      },
      {
        id: "sg-step-4",
        targetId: "sg-atelier",
        badge: "YOUR ATELIER",
        title: "Permanent Discounts & Wild Sunstone Gold",
        icon: "sg-gold",
        accent: "amber",
        summary:
          "Your **Atelier Panel** tracks held gems on top and permanent **−Discount** badges underneath — discounts are NEVER spent when crafting!",
        features: [
          {
            label: "Reserve (+1 ★ Wild Gold)",
            detail: "Lock up to 3 Relics (face-up OR blind from a Tier deck) to claim Wild Sunstone Gold!",
          },
          {
            label: "Auto-Gold Bridge",
            detail: "Sunstone Gold automatically covers any missing gem when you tap Craft Relic.",
          },
        ],
        tryItHint: "Tap any glowing card inside your Reserved Relics tray to craft it directly!",
        visualId: "sg-reserve",
      },
      {
        id: "sg-step-5",
        targetId: "sg-patrons",
        badge: "ROYAL PATRONS",
        title: "Attract Guild Patrons for Free +3★",
        icon: "sg-crown",
        accent: "terracotta",
        summary:
          "Royal **Guild Patrons** watch your permanent **Engine Discounts** (not loose gems in hand). Match a Patron's requirements to welcome them automatically!",
        features: [
          {
            label: "Instant +3 Prestige",
            detail: "Patrons visit automatically at the end of your turn — no extra action needed!",
          },
          {
            label: "Max 1 Per Turn",
            detail: "If you qualify for 2 Patrons on the same turn, tap whichever glowing Patron you prefer.",
          },
        ],
        tryItHint: "Check the green have/req pills on Patrons early to steer your Tier I picks!",
        visualId: "sg-patrons",
      },
      {
        id: "sg-step-6",
        targetId: "sg-players",
        badge: "GUILD STANDINGS",
        title: "Scout Rivals & Block Key Masterworks",
        icon: "sg-sapphire",
        accent: "sage",
        summary:
          "Keep an eye on **Guild Artisans** on the right — each chip shows Discounts / Held Gems, ★ Gold wilds, and locked Reserves!",
        features: [
          {
            label: "Spot Incoming Crafts",
            detail: "See which colors rivals are hoarding so you can Reserve a key Masterwork first!",
          },
          {
            label: "Blind Reserve Secrecy",
            detail: "Blind Tier deck reserves show only T1/T2/T3 to rivals — keeping your endgame secret!",
          },
        ],
        tryItHint: "You're ready to forge your legacy — may the Sunstone shine on your atelier!",
        visualId: "sg-engine",
      },
    ],
  },

  harborreach: {
    slug: "harborreach",
    title: "Hex Island",
    subtitle: "6-step interactive tour of hex harvests, Compass charges, Harbors & Scrolls",
    estimatedSec: 45,
    icon: "game-harbor",
    steps: [
      {
        id: "hr-step-1",
        targetId: "hr-header",
        badge: "GOAL & PACE",
        title: "Race to 10 Victory Points",
        icon: "game-harbor",
        accent: "amber",
        summary:
          "Track the **Round**, **2d6 Dice Roll**, **VP Goal** (8★ Quick or 10★ Classic), and **Turn Clock** up top. Hit the target VP on your turn to win instantly!",
        features: [
          {
            label: "Founding Snake Draft",
            detail: "Place 2 free Cottages + 2 Roads first — your 2nd Cottage harvests immediately!",
          },
          {
            label: "Instant Victory",
            detail: "Secret +1★ Landmark Charter Scrolls count automatically on your turn.",
          },
        ],
        tryItHint: "Watch the pulsing green status badge up top — it always tells you what to tap next!",
        visualId: "hr-goal",
      },
      {
        id: "hr-step-2",
        targetId: "hr-board",
        badge: "COASTAL ISLAND",
        title: "19 Hexes, Glowing Corners & 9 Harbors",
        icon: "hr-cottage",
        accent: "sage",
        summary:
          "Every Cottage touching a rolled hex number harvests **+1 resource** (Towns harvest **+2**!). Red **6** and **8** tokens roll most often and never sit adjacent!",
        features: [
          {
            label: "Tap-Safe Glowing Targets",
            detail: "Valid Road edges, Cottage corners, and Town upgrades pulse automatically on the map.",
          },
          {
            label: "Coastal Harbor Ports",
            detail: "Settle on a pier corner to unlock permanent 3:1 wild or 2:1 specialty swaps!",
          },
        ],
        tryItHint: "Tap glowing green corners during Founding Setup — pick spots touching 3 rich terrains!",
        visualId: "hr-island",
      },
      {
        id: "hr-step-3",
        targetId: "hr-hand",
        badge: "HAND & COMPASS",
        title: "5 Resources & Dry-Spell Compass",
        icon: "hr-grain",
        accent: "amber",
        summary:
          "Track your **Timber, Clay, Wool, Grain & Ore** here. Stay at **7 or fewer cards** when ending your turn to avoid discarding half if a **7** is rolled!",
        features: [
          {
            label: "Dry-Spell Harbor Compass",
            detail: "Miss a non-7 roll? Gain +1 Compass charge — spend 3 charges for ANY 1 resource!",
          },
          {
            label: "Bandit-Proof Charges",
            detail: "Compass charges never count toward the 7-card cap and can't be stolen!",
          },
        ],
        tryItHint: "Once your Compass reaches 3/3, tap Redeem Wild to grab the exact resource you need!",
        visualId: "hr-hand",
      },
      {
        id: "hr-step-4",
        targetId: "hr-build",
        badge: "BUILD & TRADE",
        title: "Roads, Cottages, Towns & Smart Trading",
        icon: "hr-town",
        accent: "sage",
        summary:
          "After rolling dice, trade and build in any order! Tap **Road**, **Cottage**, or **Town** to light up valid placements on the island, or tap **Trade** to swap!",
        features: [
          {
            label: "Harbor & Bank Swaps",
            detail: "Instant 4:1 Bank swaps — automatically upgraded to 3:1 or 2:1 at your Harbors.",
          },
          {
            label: "Player & Bot Offers",
            detail: "Propose 1-click deals to rivals — Practice Bots gladly accept fair 1:1 swaps!",
          },
        ],
        tryItHint: "Tap a build button once to activate targeting, then tap any glowing spot on the map!",
        visualId: "hr-build",
      },
      {
        id: "hr-step-5",
        targetId: "hr-scrolls",
        badge: "GUILD SCROLLS",
        title: "Scouts, Road Builders, Plenty & Monopoly",
        icon: "hr-scroll",
        accent: "terracotta",
        summary:
          "Spend **1 Wool · 1 Grain · 1 Ore** to draw from the 25-card **Guild Scroll** deck. Play 1 action Scroll per turn (bought on an earlier turn)!",
        features: [
          {
            label: "Ranger Scouts (14)",
            detail: "Move the Bandit Fox (even BEFORE rolling!) and steal 1 card — 3+ earns +2★ Watch!",
          },
          {
            label: "Big Swing Scrolls",
            detail: "Road Builder (+2 Roads), Harvest Plenty (+2 Wild), Monopoly, & secret +1★ Charters.",
          },
        ],
        tryItHint: "Got the Bandit Fox sitting on your 8 hex? Play a Ranger Scout before clicking Roll 2d6!",
        visualId: "hr-scrolls",
      },
      {
        id: "hr-step-6",
        targetId: "hr-players",
        badge: "ISLAND AWARDS",
        title: "Longest Route, Largest Watch & Standings",
        icon: "hr-bandit",
        accent: "amber",
        summary:
          "Track every Pioneer's public VP, cards in hand, continuous road length, and Ranger Scouts played — two **+2★ Island Awards** can swing any close race!",
        features: [
          {
            label: "Longest Trade Route (+2★)",
            detail: "Claimed at 5+ unbroken Roads (enemy Cottages split rival routes!).",
          },
          {
            label: "Largest Harbor Watch (+2★)",
            detail: "Claimed at 3+ played Ranger Scouts — rivals must strictly beat you to steal!",
          },
        ],
        tryItHint: "You're ready to settle Hex Island — pick a rich corner and chart your coastline!",
        visualId: "hr-awards",
      },
    ],
  },

  dawnspire: {
    slug: "dawnspire",
    title: "Wonder Draft",
    subtitle: "6-step interactive tour of simultaneous drafting, Wonders, auto-trade & 7-path scoring",
    estimatedSec: 45,
    icon: "game-dawnspire",
    steps: [
      {
        id: "ds-step-1",
        targetId: "ds-header",
        badge: "3 ERAS · ZERO WAIT",
        title: "Simultaneous Card Drafting",
        icon: "game-dawnspire",
        accent: "amber",
        summary:
          "Play across **3 Eras (I, II, III)** of **6 turns each**. Everyone drafts **at the exact same time** — then remaining hands pass **Left**, **Right**, and **Left**!",
        features: [
          {
            label: "Pass Direction Badge",
            detail: "Watch Pass Left / Pass Right up top so you know which neighbor receives your leftovers.",
          },
          {
            label: "Sunlit vs Starlit Wonders",
            detail: "Sunlit offers balanced wonders; Starlit unlocks bold asymmetric empire powers!",
          },
        ],
        tryItHint: "No waiting for slow turns — lock in your pick and the whole table flips together!",
        visualId: "ds-goal",
      },
      {
        id: "ds-step-2",
        targetId: "ds-wonder",
        badge: "YOUR WONDER & REALM",
        title: "Wonder Stages & 7-Color Tableau",
        icon: "ds-wonder",
        accent: "sage",
        summary:
          "Your **Wonder** grants a permanent **Starting Resource** and 2–3 iconic **Stages**. Every structure you build lines up underneath by color!",
        features: [
          {
            label: "Renewable Production",
            detail: "Brown Raw & Silver Craft resources produce fresh EVERY turn — they are never spent!",
          },
          {
            label: "Live VP & KPI Bar",
            detail: "Track your Gold (3g = +1★), Red Shields, and live Victory Point estimate anytime.",
          },
        ],
        tryItHint: "Aim to complete at least 2 Wonder Stages — they unlock massive points & unique powers!",
        visualId: "ds-wonder",
      },
      {
        id: "ds-step-3",
        targetId: "ds-hand",
        badge: "YOUR HAND",
        title: "Smart Cost Badges & Free Chains",
        icon: "ds-civic",
        accent: "sage",
        summary:
          "Every card in your hand automatically calculates your exact status: **Ready · Free**, **FREE CHAIN!**, **Buy · 2g (1← 1→)**, or missing resources!",
        features: [
          {
            label: "Free Chaining (0 Gold!)",
            detail: "Building Era I prerequisites unlocks powerful Era II & III structures completely FREE!",
          },
          {
            label: "No Duplicates",
            detail: "You can only build each structure name once — tuck extras under your Wonder or Sell them!",
          },
        ],
        tryItHint: "Tap any card in your hand to inspect its Auto-Trade split in the action bar below!",
        visualId: "ds-hand",
      },
      {
        id: "ds-step-4",
        targetId: "ds-actions",
        badge: "3 ACTIONS",
        title: "Build, Raise Wonder Stage, or Sell",
        icon: "ds-commerce",
        accent: "amber",
        summary:
          "With a card selected, choose **1 of 3 instant moves**: **Build** the card, tuck it to raise your **Next Wonder Stage**, or **Sell** it for Gold!",
        features: [
          {
            label: "Sunlit Caravan Bonus (+4g)",
            detail: "Selling always gives +3 Gold — or +4 Gold whenever you hold the lowest Gold at the table!",
          },
          {
            label: "Wonder Stage Tuck",
            detail: "Raising a Wonder Stage pays the Stage's cost (NOT the card's) — great for denying rival cards!",
          },
        ],
        tryItHint: "You can switch your choice before the final player locks in!",
        visualId: "ds-actions",
      },
      {
        id: "ds-step-5",
        targetId: "ds-neighbors",
        badge: "TRADE & BORDERS",
        title: "Neighbor Trade & Era Military Clashes",
        icon: "ds-military",
        accent: "terracotta",
        summary:
          "You only **Trade** and **Clash Shields** with your immediate **Left & Right Neighbors**! Borrowing costs **2g** (cut to **1g** by Markets!).",
        features: [
          {
            label: "Non-Blocking Trade",
            detail: "Paying a neighbor for Stone or Glass never removes it from them — both realms use it!",
          },
          {
            label: "Escalating Era Clashes",
            detail: "Beat a neighbor's Shields at Era end for +1★ (Era I), +3★ (Era II), or +5★ (Era III)!",
          },
        ],
        tryItHint: "Check your neighbors' Shields around Turn 5 of each Era to snatch easy Military wins!",
        visualId: "ds-neighbors",
      },
      {
        id: "ds-step-6",
        targetId: "ds-kingdoms",
        badge: "7 SCORING PATHS",
        title: "Science Combos, Grand Guilds & Standings",
        icon: "ds-science",
        accent: "sage",
        summary:
          "Tap any rival realm to inspect all their built cards! After Era III, score **Military, Gold, Wonders, Blue, Yellow, Purple Guilds & Green Science**!",
        features: [
          {
            label: "Exponential Science",
            detail: "Tablets, Compasses & Gears score n² each PLUS +7★ per complete set of all 3!",
          },
          {
            label: "Era III Grand Guilds",
            detail: "Purple Guilds score huge bonuses from your neighbors' cards, Wonders, or Wild Science!",
          },
        ],
        tryItHint: "You're ready to raise a timeless realm — tap a card in your Era I hand to begin!",
        visualId: "ds-kingdoms",
      },
    ],
  },

  "lantern-watch": {
    slug: "lantern-watch",
    title: "Spy Vote",
    subtitle: "6-step interactive guide to covert crews, public votes & secret roles",
    estimatedSec: 45,
    icon: "game-lantern",
    steps: [
      {
        id: "lw-step-1",
        targetId: "lw-header",
        badge: "GOAL & BEACONS",
        title: "5 Coastal Beacons & Chaos Track",
        icon: "game-lantern",
        accent: "amber",
        summary:
          "First faction to win **3 of 5 Coastal Beacons** claims the harbor — with **zero player elimination** so everyone stays in every vote!",
        features: [
          {
            label: "Beacon Crew Sizes",
            detail: "Each glowing circle shows how many couriers depart (7–8p Beacon 4 needs 2 Fails!).",
          },
          {
            label: "Chaos Track (0/5)",
            detail: "5 rejected proposals in a row collapses the Council — instant Shadow Mole win!",
          },
        ],
        tryItHint: "Tap the Role Privacy pill in the top bar anytime to hide your secret identity!",
        visualId: "lw-goal",
      },
      {
        id: "lw-step-2",
        targetId: "lw-council",
        badge: "HARBOR COUNCIL",
        title: "Commander Seal, Crew & Secret Sightings",
        icon: "lw-commander",
        accent: "sage",
        summary:
          "The **Lantern Commander** rotates clockwise after every vote. Watch for Commander badges, Brass Spyglass icons, and flipped public votes!",
        features: [
          {
            label: "Tap Seats to Nominate",
            detail: "When you hold the Commander Seal, tap any seats here to assemble your mission crew.",
          },
          {
            label: "Private Intel Halos",
            detail: "Oracle, Warden, Shadow Allies, and Spyglass checks mark seats privately for your eyes only.",
          },
        ],
        tryItHint: "Every player's most recent Approve or Reject vote appears right on their seat card.",
        visualId: "lw-council",
      },
      {
        id: "lw-step-3",
        targetId: "lw-actions",
        badge: "ROUND LOOP",
        title: "Propose, Vote Publicly & Execute Secretly",
        icon: "lw-beacon",
        accent: "amber",
        summary:
          "Every beacon follows **3 crisp steps**: Commander proposes a team, everyone votes **Approve** or **Reject**, then the crew plays secret cards!",
        features: [
          {
            label: "Strict Majority Vote",
            detail: "More Approves than Rejects launches the crew — ties count as Reject and raise Chaos.",
          },
          {
            label: "Anonymous Mission Shuffle",
            detail: "Loyal couriers can only play Light; Shadow Moles may Extinguish or bluff Light!",
          },
        ],
        tryItHint: "At Chaos 4/5, Loyal players must Approve to prevent Shadow Council Collapse!",
        visualId: "lw-actions",
      },
      {
        id: "lw-step-4",
        targetId: "lw-dossier",
        badge: "SECRET ROLES",
        title: "Your Dossier, Oracle & Brass Spyglass",
        icon: "lw-oracle",
        accent: "terracotta",
        summary:
          "Check your **Secret Dossier** for your faction, special role sightings, and any private **Brass Spyglass** inspections you perform!",
        features: [
          {
            label: "Oracle & Warden",
            detail: "Oracle sees Shadow Moles (except Veiled Mole at 7–8p); Warden sees Oracle + Mirage.",
          },
          {
            label: "Brass Spyglass (5–8p)",
            detail: "After Missions 2, 3, and 4 in Oracle mode, privately check 1 unchecked courier's faction!",
          },
        ],
        tryItHint: "Use the Hide button on your Dossier whenever playing side-by-side or sharing a screen.",
        visualId: "lw-dossier",
      },
      {
        id: "lw-step-5",
        targetId: "lw-ledger",
        badge: "CORE WEAPON",
        title: "Always-Visible Council Vote Ledger",
        icon: "lw-warden",
        accent: "sage",
        summary:
          "Deduction lives in the **Council Vote Ledger** — every proposed team, every player's **Approve/Reject** dot, and every shuffled Beacon tally!",
        features: [
          {
            label: "Spot Voting Blocs",
            detail: "Gold rings mark who was on each crew; see who pushed failed teams through!",
          },
          {
            label: "Nightblade Clues",
            detail: "Careful if you are The Oracle — voting too perfectly reveals you to the Nightblade!",
          },
        ],
        tryItHint: "Look for players who rejected clean teams or eagerly approved sabotaged crews.",
        visualId: "lw-ledger",
      },
      {
        id: "lw-step-6",
        targetId: "lw-chronicle",
        badge: "FINAL CLIMAX",
        title: "Watch Chronicle & Nightblade Unmasking",
        icon: "lw-nightblade",
        accent: "terracotta",
        summary:
          "Follow live Harbor Chronicle events and debate in **Table Chat**. In Oracle mode, 3 Lit Beacons triggers the **Nightblade's Final Shot**!",
        features: [
          {
            label: "One Final Call",
            detail: "The Nightblade names 1 Loyal courier as The Oracle — a direct hit steals Shadow victory!",
          },
          {
            label: "Full Role Reveal",
            detail: "Every identity reveals together at game end with instant 1-click Rematch!",
          },
        ],
        tryItHint: "You're ready to take the Watch — study your Secret Dossier and trust the Ledger!",
        visualId: "lw-chronicle",
      },
    ],
  },
  "grand-promenade": {
    slug: "grand-promenade",
    title: "Rent King",
    subtitle: "6-step interactive tour of Sunlit Boulevard, auctions & hotels",
    estimatedSec: 45,
    icon: "game-promenade",
    steps: [
      {
        id: "gp-step-1",
        targetId: "gp-board",
        badge: "GOAL & LOOP",
        title: "24-Space Sunlit Boulevard & Net Worth Goal",
        icon: "game-promenade",
        accent: "sage",
        summary:
          "Stroll a brisk **24-space loop**! Hit **$2,500** (Quick) or **$4,000** (Classic) Net Worth, be Last Tycoon Standing, or lead after **20 Rounds**!",
        features: [
          { label: "Start Payday", detail: "+$200 passing Start, or +$300 landing directly on Start!" },
          { label: "Market Plaza", detail: "Awards +$100 stipend to whichever player has the lowest Net Worth." },
        ],
        tryItHint: "Tap any tile on the board anytime to inspect its full rent ladder and build cost.",
        visualId: "gp-goal",
      },
      {
        id: "gp-step-2",
        targetId: "gp-actions",
        badge: "DICE & EVENTS",
        title: "Roll 2d6, Doubles & Two-Choice Events",
        icon: "gp-gazette",
        accent: "amber",
        summary:
          "Roll **2d6** to move! Doubles grant a bonus roll (3 in a row = Cozy Jail). **Sunlit Gazette** & **Town Chest** let you choose between 2 tactical rewards!",
        features: [
          { label: "Cozy Jail Escape", detail: "Pay $50 bail, use an Escape Pass, or roll doubles (max 3 turns)." },
          { label: "Trams & Exchange", detail: "Both Trams double fare; Guild Exchange scales rent with dice roll." },
        ],
        tryItHint: "You can build Shops, mortgage deeds, or propose trades before or after rolling!",
        visualId: "gp-board",
      },
      {
        id: "gp-step-3",
        targetId: "gp-actions",
        badge: "FAST BIDDING",
        title: "Buy Directly or Simultaneous Sealed Auction",
        icon: "gp-auction",
        accent: "terracotta",
        summary:
          "Declining an unowned property immediately launches a **1-shot Sealed-Bid Auction** where all players submit hidden bids at once!",
        features: [
          { label: "Hidden Bids", detail: "No one sees rival bids until everyone locks in — highest bid wins!" },
          { label: "Clockwise Tiebreak", detail: "Ties go to the bidder earliest clockwise after the decliner." },
        ],
        tryItHint: "Snagging a deed below list price at auction boosts your Net Worth immediately!",
        visualId: "gp-auction",
      },
      {
        id: "gp-step-4",
        targetId: "gp-deeds",
        badge: "DEVELOPMENT",
        title: "Color Districts, 3 Shops & Grand Hotels",
        icon: "gp-hotel",
        accent: "sage",
        summary:
          "Own all 2–3 deeds in a district to **double rent** and build evenly up to **3 Shops + 1 Grand Hotel** — or mortgage anytime for instant cash!",
        features: [
          { label: "Even Building", detail: "Add Shops evenly across the district before crowning a Grand Hotel." },
          { label: "Instant Mortgage", detail: "Flip deeds for quick cash and unmortgage anytime (+10%)." },
        ],
        tryItHint: "Even 1 Shop per deed dramatically spikes rent and counts toward Net Worth.",
        visualId: "gp-build",
      },
      {
        id: "gp-step-5",
        targetId: "gp-trade",
        badge: "1-CLICK DEALS",
        title: "Structured Cash + Deed Trade Offers",
        icon: "gp-tram",
        accent: "amber",
        summary:
          "Open **Trade** on your turn to bundle cash and deeds in 1 click — both humans and **Practice Bots** evaluate fair set swaps cleanly!",
        features: [
          { label: "Smart Bot Trades", detail: "Bots accept offers that help complete sets or deliver strong value." },
          { label: "No Building Loopholes", detail: "Sell district buildings before trading a deed in that color." },
        ],
        tryItHint: "Trading to finish a 2-deed district is often the fastest route to $2,500 Net Worth!",
        visualId: "gp-trade",
      },
      {
        id: "gp-step-6",
        targetId: "gp-players",
        badge: "STANDINGS",
        title: "Track Net Worth & Debt Settlement",
        icon: "coin-gold",
        accent: "sage",
        summary:
          "Watch every rival's **Cash**, **Deeds**, and **Net Worth** bar! Short on cash for rent? Liquidate Shops or Mortgage in Debt Settlement to stay alive!",
        features: [
          { label: "Live Net Worth Bar", detail: "See who is closing in on $2,500 or $4,000 at a glance." },
          { label: "20-Round Safety Cap", detail: "Guarantees crisp 8–15 min matches with zero endless stalling!" },
        ],
        tryItHint: "You're ready to stroll Sunlit Boulevard — roll 2d6 and claim your first district!",
        visualId: "gp-players",
      },
    ],
  },
  "gilded-deeds": {
    slug: "gilded-deeds",
    title: "Deal Steal",
    subtitle: "6-step interactive tour of 3-play turns, Wilds & No Deal! chains",
    estimatedSec: 45,
    icon: "game-deeds",
    steps: [
      {
        id: "gd-step-1",
        targetId: "gd-hand",
        badge: "CORE LOOP",
        title: "Draw 2 (or 5 Empty!) & Play up to 3 Cards",
        icon: "game-deeds",
        accent: "sage",
        summary:
          "Draw **2 cards** at turn start (or **5** if empty!), play up to **3 cards**, and finish with **≤ 7 cards**. First to **3 complete sets** wins!",
        features: [
          { label: "3 Flexible Plays", detail: "Mix Banking, Property Deeds, and Action/Rent cards in any order." },
          { label: "Empty-Hand Reload", detail: "Play your very last card to draw 5 fresh cards on your next turn!" },
        ],
        tryItHint: "Tap any card in your fanned hand below to choose Play or Bank.",
        visualId: "gd-goal",
      },
      {
        id: "gd-step-2",
        targetId: "gd-hand",
        badge: "YOUR HAND",
        title: "Multi-Use Action & Rent Cards",
        icon: "gd-dealbreaker",
        accent: "amber",
        summary:
          "Every **Action** and **Rent** card carries a **$M value** — play its effect OR click **Bank** to stash it safely as cash!",
        features: [
          { label: "Pass Go (+2)", detail: "Draw 2 extra cards right away to extend your turn combo." },
          { label: "Round-1 Guard", detail: "Deal Breaker unlocks from Round 2 onward for fair opening turns!" },
        ],
        tryItHint: "Property Deeds and Wilds go only on your Estate — Cash and Actions can be Banked.",
        visualId: "gd-hand",
      },
      {
        id: "gd-step-3",
        targetId: "gd-bank",
        badge: "DEFENSE",
        title: "Build Your Bank Shield",
        icon: "gd-bank",
        accent: "sage",
        summary:
          "Keep cash bills in your **Bank** to pay Rent, Debt Collector, and Gala Birthday demands without surrendering prized Property Deeds!",
        features: [
          { label: "Small Bills Matter", detail: "Payments never give change — banking $1M–$3M saves your $10M notes!" },
          { label: "Hand Is Safe", detail: "Cards in your hand can never be taken to pay rent!" },
        ],
        tryItHint: "Bank at least $3M–$5M early before rivals start dropping Rent cards.",
        visualId: "gd-bank",
      },
      {
        id: "gd-step-4",
        targetId: "gd-sets",
        badge: "YOUR ESTATE",
        title: "Complete Sets & Free Wild Moves",
        icon: "gd-wild",
        accent: "amber",
        summary:
          "Place Deeds & Wilds into colored columns. Moving Wilds on your turn is **100% FREE (0 plays)** — every complete set needs **≥ 1 real colored deed**!",
        features: [
          { label: "Boutique & Villa", detail: "Add +$3M Boutique then +$4M Grand Villa onto any full set!" },
          { label: "Rainbow Balance", detail: "Prevents cheesy pure-Rainbow instant sets without a real deed." },
        ],
        tryItHint: "Shift a Dual Wild onto a set right before playing Rent to maximize payout!",
        visualId: "gd-sets",
      },
      {
        id: "gd-step-5",
        targetId: "gd-actions",
        badge: "REACTION STACK",
        title: "No Deal! Counter Chains",
        icon: "gd-nodeal",
        accent: "terracotta",
        summary:
          "Every targeted steal or rent opens a live **Counter Window**. Play **No Deal!** to cancel it — and attackers can counter back with their own **No Deal!**",
        features: [
          { label: "Out-of-Turn Shield", detail: "Doesn't cost one of your turn plays — save it for Deal Breakers!" },
          { label: "Unlimited Chains", detail: "Odd No Deals block the attack; even No Deals push it back through!" },
        ],
        tryItHint: "Always check rival Estate threats before spending your last No Deal!",
        visualId: "gd-counter",
      },
      {
        id: "gd-step-6",
        targetId: "gd-rivals",
        badge: "SETTLEMENT",
        title: "Auto-Select Minimum Payments & Rivals",
        icon: "coin-gold",
        accent: "sage",
        summary:
          "Watch rival completed sets up top! When owing rent, tap **Auto-Select Minimum** to pick the optimal no-change combination with zero misclicks!",
        features: [
          { label: "No-Overpay Guard", detail: "Prevents accidentally bundling redundant cards when paying debts." },
          { label: "Track 2/3 Sets", detail: "Watch rivals sitting on 2 complete sets — save Deal Breaker or No Deal!" },
        ],
        tryItHint: "You're ready to deal — stack your Bank, move Wilds freely, and claim 3 sets!",
        visualId: "gd-payment",
      },
    ],
  },
  "chroma-flip": {
    slug: "chroma-flip",
    title: "One Card",
    subtitle: "6-step interactive tour of symbols, +12 stacking & Wild +4 bluffs",
    estimatedSec: 40,
    icon: "game-chroma",
    steps: [
      {
        id: "cf-step-1",
        targetId: "cf-pile",
        badge: "GOAL & SUITS",
        title: "4 Colorblind-Safe Suits & Direction Ring",
        icon: "game-chroma",
        accent: "sage",
        summary:
          "Be first to empty your hand! Every color pairs with a unique corner shape (**◆ Crimson**, **● Cobalt**, **▲ Emerald**, **★ Amber**) around the glowing direction ring.",
        features: [
          { label: "Match Any Dimension", detail: "Match active Color/Symbol, match Number/Action, or drop a Wild!" },
          { label: "2p Reverse = Skip", detail: "In 1v1 matches, Reverse immediately grants you another turn!" },
        ],
        tryItHint: "Legal cards automatically lift and glow in your hand below!",
        visualId: "cf-goal",
      },
      {
        id: "cf-step-2",
        targetId: "cf-hand",
        badge: "SMART DRAW",
        title: "Your Hand & 1-Click Smart Draw",
        icon: "cf-reverse",
        accent: "amber",
        summary:
          "No matching card? Tap **Draw 1**! If the drawn card is playable, choose **Play Drawn** immediately or **Keep & Pass** — zero draw-15 stalling!",
        features: [
          { label: "Auto-Reshuffle", detail: "Discard pile automatically reshuffles cleanly if the draw deck runs low." },
          { label: "Wild Escape Hatch", detail: "Keep a Wild card ready to steer the table into your strongest color!" },
        ],
        tryItHint: "Hover or tap glowing cards to see legal matches right away.",
        visualId: "cf-pile",
      },
      {
        id: "cf-step-3",
        targetId: "cf-pile",
        badge: "PENALTY STACK",
        title: "Capped +12 Draw Stacking",
        icon: "cf-stack",
        accent: "terracotta",
        summary:
          "When **Stacking** is enabled (default), deflect **+2 on +2** and **Wild +4 on Wild +4** — strictly capped at **+12 max** so nobody gets buried!",
        features: [
          { label: "Tiered Deflection", detail: "Stack matching +2s or +4s onto the next rival in turn order." },
          { label: "Fair +12 Ceiling", detail: "Once a stack hits +12, the victim draws 12 and play stays brisk!" },
        ],
        tryItHint: "Keep one +2 handy whenever a rival is low on cards!",
        visualId: "cf-stack",
      },
      {
        id: "cf-step-4",
        targetId: "cf-rivals",
        badge: "MIND GAMES",
        title: "Wild +4 Bluff & Server Challenge",
        icon: "cf-wild",
        accent: "terracotta",
        summary:
          "Hit by an opening **Wild +4**? Choose **Accept (+4)** or **Challenge Bluff!** The server privately verifies without leaking hands!",
        features: [
          { label: "Guilty Bluffer", detail: "If they held the active color, THEY draw 4 and YOU take your turn!" },
          { label: "Innocent Play", detail: "If they had no match, the challenger draws 6 and is skipped." },
        ],
        tryItHint: "Rivals holding 5+ cards when dropping Wild +4 are prime Challenge targets!",
        visualId: "cf-challenge",
      },
      {
        id: "cf-step-5",
        targetId: "cf-chroma",
        badge: "LAST CARD",
        title: "Arm CHROMA! & CATCH (+2) Window",
        icon: "cf-megaphone",
        accent: "amber",
        summary:
          "At **2 cards**, tap **Arm CHROMA!** so you shout automatically on play — or smash **CATCH! (+2)** whenever a rival forgets at 1 card!",
        features: [
          { label: "Stress-Free Pre-Arm", detail: "Arm before playing so network latency never costs you a +2 penalty!" },
          { label: "Live Catch Window", detail: "Stays open until the next card hits the discard pile!" },
        ],
        tryItHint: "Watch the glowing orange CATCH! button whenever a bot drops to 1 card!",
        visualId: "cf-chroma",
      },
      {
        id: "cf-step-6",
        targetId: "cf-rules",
        badge: "HOUSE RULES",
        title: "7-0 Chaos & Classic 150-Pt Matches",
        icon: "star-gold",
        accent: "sage",
        summary:
          "Check the active table rule badges anytime! Toggle **7-0 Chaos** (7 swaps hands, 0 rotates all hands) and **Quick vs 150-Pt** in Host Settings!",
        features: [
          { label: "Quick Single Round", detail: "First empty hand claims immediate victory — ideal for fast café play." },
          { label: "Classic 150-Pt", detail: "Score rivals' leftover cards across rounds until someone hits 150!" },
        ],
        tryItHint: "You're ready to flip — match symbols, stack smart, and shout CHROMA!",
        visualId: "cf-rules",
      },
    ],
  },
  "sketch-relay": {
    slug: "sketch-relay",
    title: "Draw Chain",
    subtitle: "6-step interactive tour of 5 modes, Flood-Fill & Album Showcase",
    estimatedSec: 45,
    icon: "game-sketch",
    steps: [
      {
        id: "sr-step-1",
        targetId: "sr-header",
        badge: "5 STUDIO MODES",
        title: "Preset-First Setup & Dynamic Timer",
        icon: "game-sketch",
        accent: "sage",
        summary:
          "Browse all **5 modes** with visible subtitles & **Estimated Duration**: Telephone, Knock-Off, Sandwich, Finish the Doodle, and Flipbook Studio!",
        features: [
          { label: "Dynamic Timer", detail: "Waits calmly until the majority clicks DONE!, then runs a brisk sprint!" },
          { label: "Café Practice Bots", detail: "Bots write prompts, draw 16 vector doodles & guess so solo play works!" },
        ],
        tryItHint: "Check the top progress dots to see who is still sketching or finished.",
        visualId: "sr-modes",
      },
      {
        id: "sr-step-2",
        targetId: "sr-prompt",
        badge: "WRITE & GUESS",
        title: "Wacky Prompts & Inspire Me Button",
        icon: "sr-brush",
        accent: "amber",
        summary:
          "Type a funny, visual phrase for the next artist — or tap **Inspire Me** for an instant café prompt! On Guess rounds, describe what you see!",
        features: [
          { label: "Secret Rotation", detail: "With 3+ players, nobody receives their own sketchbook back-to-back." },
          { label: "Short & Vivid Wins", detail: "'A penguin barista pouring latte art' makes unforgettable chains!" },
        ],
        tryItHint: "Click DONE! once your prompt or guess is ready.",
        visualId: "sr-prompt",
      },
      {
        id: "sr-step-3",
        targetId: "sr-canvas",
        badge: "SKETCHBOOK",
        title: "Spiral Sketchbook & Touch-Ready Canvas",
        icon: "sr-bucket",
        accent: "sage",
        summary:
          "Paint smoothly with mouse, stylus, or finger! **DONE!** stays safely locked until you draw at least **1 stroke** so nobody submits blank!",
        features: [
          { label: "Zero Scroll Drift", detail: "Touch pointer events lock cleanly inside the canvas on phones & tablets." },
          { label: "Crisp Vector Strokes", detail: "Tiny payloads render razor-sharp at any resolution and export to PNG!" },
        ],
        tryItHint: "Draw closed shapes first so Flood-Fill Bucket colors them in one click!",
        visualId: "sr-canvas",
      },
      {
        id: "sr-step-4",
        targetId: "sr-tools",
        badge: "PRO TOOLKIT",
        title: "Labeled Tools, Flood-Fill & 20-Step Undo",
        icon: "sr-bucket",
        accent: "amber",
        summary:
          "Every tool has a label & hotkey: **B** Pen, **E** Eraser, **G** Flood-Fill Bucket, **L** Line, **R** Rect, **O** Ellipse, **I** Eyedropper & **Ctrl+Z** Undo!",
        features: [
          { label: "18 Swatches + Recent", detail: "Curated studio palette, dynamic Recent Colors row & custom picker!" },
          { label: "5 Brush Dots + Slider", detail: "Fine detail lines to bold fill strokes at your fingertips." },
        ],
        tryItHint: "Press G to jump straight to Flood-Fill Bucket, or Ctrl+Z to undo!",
        visualId: "sr-tools",
      },
      {
        id: "sr-step-5",
        targetId: "sr-canvas",
        badge: "ANIMATION",
        title: "Onion-Skin Ghosting & Finish the Doodle",
        icon: "sr-flipbook",
        accent: "terracotta",
        summary:
          "Toggle **Onion-Skin (H)** to see a faint ghost of the previous frame in **Flipbook Studio**, or draw over locked starter lines in **Finish the Doodle**!",
        features: [
          { label: "Looping Flipbooks", detail: "Play back your group's collaborative animation at 2, 4, or 6 FPS!" },
          { label: "Copy-Forward Twists", detail: "Finish the Doodle requires adding new strokes onto the starter art!" },
        ],
        tryItHint: "Shift your character slightly each frame for hilarious smooth flipbooks!",
        visualId: "sr-onion",
      },
      {
        id: "sr-step-6",
        targetId: "sr-album",
        badge: "GRAND FINALE",
        title: "Album Showcase, Reactions & Comic Strip PNG",
        icon: "sr-album",
        accent: "sage",
        summary:
          "Reveal every chain synchronously! Fire **😂 🔥 🤯 🎨** reactions, celebrate **Superlative Awards**, and click **Download Comic Strip PNG**!",
        features: [
          { label: "Host or Auto-Advance", detail: "Step page by page or toggle hands-free Auto-Advance playback." },
          { label: "Keepsake Exports", detail: "Save individual drawings or the entire vertical comic strip in 1 click!" },
        ],
        tryItHint: "Grab your brush — the sketchbook is yours!",
        visualId: "sr-album",
      },
    ],
  },
  "bistro-pass": {
    slug: "bistro-pass",
    title: "Chef Pass",
    subtitle: "6-step interactive tour of the circular kitchen & Michelin Stars",
    estimatedSec: 40,
    icon: "game-bistro",
    steps: [
      {
        id: "bp-step-1",
        targetId: "bp-hud",
        badge: "CO-OP GOAL",
        title: "3 Dinner Waves & 5 Shared Kitchen Hearts",
        icon: "bp-heart",
        accent: "terracotta",
        summary:
          "Team up across **Wave 1 (Appetizers)**, **Wave 2 (Main Courses)**, and **Wave 3 (Grand Desserts)**! Every expired ticket costs **1 shared Heart**.",
        features: [
          { label: "All Together", detail: "Win or lose as one kitchen crew — combo streaks boost team rhythm!" },
          { label: "1–3 Michelin Stars", detail: "Keep all 5 Hearts for 3 Stars, 4 for 2 Stars, 1–3 for 1 Star!" },
        ],
        tryItHint: "Watch the top Wave progress bar and shared Hearts HUD throughout service!",
        visualId: "bp-goal",
      },
      {
        id: "bp-step-2",
        targetId: "bp-ticket",
        badge: "YOUR ORDER",
        title: "Timed Dish Ticket & 1-Tap Requests",
        icon: "bp-dish",
        accent: "amber",
        summary:
          "Each chef works on a **2–4 ingredient Dish Ticket** with a live timer bar. Your chute mostly drops ingredients needed by OTHER chefs!",
        features: [
          { label: "Tap Missing Items", detail: "Tap any empty slot on your ticket to shout an instant request!" },
          { label: "Anti-Softlock Pantry", detail: "Server guarantees missing ingredients spawn onto teammates' counters." },
        ],
        tryItHint: "Prioritize dishes whose timer bar is turning amber or red!",
        visualId: "bp-ticket",
      },
      {
        id: "bp-step-3",
        targetId: "bp-pass",
        badge: "SUPPLY CHAIN",
        title: "Pass Left (←) & Pass Right (→) Lanes",
        icon: "bp-pass",
        accent: "sage",
        summary:
          "Every chef sits in a circle (**Left ↔ You ↔ Right**). Check Neighbor Request Badges and **Supply Compass arrows** to pass items the shortest way!",
        features: [
          { label: "Cozy vs Chaos Mode", detail: "Cozy shows ←/→ shortest-path badges; Chaos turns them off!" },
          { label: "Relay Chain", detail: "Even if a chef is 3 seats away, your neighbor relays it right along!" },
        ],
        tryItHint: "Passing along the shortest direction earns Relay Hero MVP credit!",
        visualId: "bp-pass",
      },
      {
        id: "bp-step-4",
        targetId: "bp-counter",
        badge: "PREP COUNTER",
        title: "6-Slot Counter, 1-Tap Prep & Compost",
        icon: "bp-prep",
        accent: "amber",
        summary:
          "Tap **Plate (green)** on matching ingredients! In Waves 2 & 3, tap **Prep (amber)** once to Chop/Sear first — and **Compost** clutter before hitting **6/6 FULL**!",
        features: [
          { label: "6/6 Blocks Passes", detail: "A full counter rejects incoming passes until you free a slot!" },
          { label: "Hero Pre-Prep", detail: "You can even Chop/Sear an item before passing it to a busy ally!" },
        ],
        tryItHint: "Compost anything nobody around the ring needs to keep your counter breathing!",
        visualId: "bp-prep",
      },
      {
        id: "bp-step-5",
        targetId: "bp-ring",
        badge: "TEAM RADAR",
        title: "Kitchen Ring Minimap & Shout Pills",
        icon: "game-bistro",
        accent: "sage",
        summary:
          "Scan the **Kitchen Ring** to spot urgent timers, full counters, and missing ingredients across all 2–8 chefs — and fire **1-click Shout Pills**!",
        features: [
          { label: "Voice-Free Clarity", detail: "'Need Tomato!', 'Pass Left!', 'Counter Full!', 'Dish Up!' pop cleanly!" },
          { label: "Helpful Sous-Chef Bots", detail: "Bots read the ring, plate, prep, relay shortest-path, and compost!" },
        ],
        tryItHint: "Glance at the Ring whenever you have a spare second to spot a jammed neighbor!",
        visualId: "bp-ring",
      },
      {
        id: "bp-step-6",
        targetId: "bp-hud",
        badge: "SERVICE STARS",
        title: "Michelin Rating & Chef MVP Titles",
        icon: "trophy",
        accent: "amber",
        summary:
          "Clear Wave 3 to earn your **Michelin Café Star Rating** and celebrate **Top Plater**, **Relay Hero**, **Cleanest Counter**, and **Prep Virtuoso**!",
        features: [
          { label: "2–8p Scaled Waves", detail: "Dish targets scale smoothly from 2-chef duos up to 8-chef banquets!" },
          { label: "Instant Rematch", detail: "Vote Rematch right from Results to chase a spotless 3-Star run!" },
        ],
        tryItHint: "Apron on, chef — keep the passes flying and earn 3 Michelin Stars!",
        visualId: "bp-stars",
      },
    ],
  },
  "skillet-rush": {
    slug: "skillet-rush",
    title: "Cook Rush",
    subtitle: "6-step interactive tour of fair random kitchens, throwing, fires & Mirrored Versus",
    estimatedSec: 45,
    icon: "game-skillet",
    steps: [
      {
        id: "srush-step-1",
        targetId: "srush-kitchen",
        badge: "6S BLUEPRINT",
        title: "Procedural Fair Kitchens & Seed Code",
        icon: "game-skillet",
        accent: "amber",
        summary:
          "Every shift rolls **1 of 6 archetypes × 4 random cuisines**, verified by BFS reachability! Use the **6-second Blueprint Preview** to memorize Crates, Boards, Stoves & Sink!",
        features: [
          { label: "Zero Dead Layouts", detail: "Generator guarantees every station is reachable and fair." },
          { label: "Seed Code (SR-XXXX)", detail: "Replay the exact same kitchen on rematch or roll a fresh seed!" },
        ],
        tryItHint: "Watch the glowing golden floor highlight — it always marks which tile Space or E targets!",
        visualId: "srush-blueprint",
      },
      {
        id: "srush-step-2",
        targetId: "srush-orders",
        badge: "ORDER RAIL",
        title: "Leftmost Tip Streak (×4) & VIP Orders",
        icon: "srush-plate",
        accent: "sage",
        summary:
          "Check the top **Order Rail** for required ingredients & cook steps! Serve the **leftmost ticket (`NEXT`)** in sequence to climb from **×1 up to ×4 Tip Bonus**!",
        features: [
          { label: "4 Random Cuisines", detail: "Café Burgers, Hearth Soups, Sushi Bar & Bistro Pasta/Pizza!" },
          { label: "VIP 2× Tickets", detail: "Golden VIP tickets award double points and boost team momentum!" },
        ],
        tryItHint: "In Mirrored Versus, both teams receive the exact same synchronized order sequence!",
        visualId: "srush-orders",
      },
      {
        id: "srush-step-3",
        targetId: "srush-controls",
        badge: "CORE LOOP",
        title: "Move, Dash, Space (Grab/Plate) & E (Chop)",
        icon: "srush-skillet",
        accent: "amber",
        summary:
          "Move smoothly with **WASD / Arrows** (or mobile thumbstick), tap **Shift** to **Dash**, use **Space** to Grab/Drop/Plate/Serve, and **E** to Chop or Wash!",
        features: [
          { label: "Smart Auto-Plating", detail: "Walk up to a finished Pot/Pan holding a Clean Plate and hit Space to scoop!" },
          { label: "Soft Chef Bump-Past", detail: "Chefs smoothly slide past each other in narrow aisles — zero hallway softlocks!" },
        ],
        tryItHint: "Hold E at a Cutting Board to finish slicing in under 2 seconds!",
        visualId: "srush-cook",
      },
      {
        id: "srush-step-4",
        targetId: "srush-kitchen",
        badge: "SPEED TECH",
        title: "Throw Ingredients Across Counters & Gaps",
        icon: "srush-dash",
        accent: "sage",
        summary:
          "Holding a raw or chopped ingredient facing an open tile? Press **E** to **Throw** it over center islands, onto counters, or straight to a teammate!",
        features: [
          { label: "Cross-Island Passes", detail: "Skip long laps around Central Islands or Split Counters instantly!" },
          { label: "Conveyor Synergy", detail: "Toss onto Conveyor Belts to feed prep lines automatically!" },
        ],
        tryItHint: "Plates, pots, and cooked dishes stay safe in hand — only raw/chopped items fly!",
        visualId: "srush-throw",
      },
      {
        id: "srush-step-5",
        targetId: "srush-shouts",
        badge: "HAZARDS & TWISTS",
        title: "Wash Dirty Plates, Stop Fires & Halfway Twist",
        icon: "srush-fire",
        accent: "terracotta",
        summary:
          "Served plates return **dirty** — wash them at the **Sink (E)**! Pull cooked food before red warning rings ignite a **Fire** (grab the **Extinguisher** + **E**), and adapt to the **Halfway Twist**!",
        features: [
          { label: "4 Fair Halfway Twists", detail: "Conveyor Reverse, Dinner Rush, VIP Double Tip, or Sliding Pass!" },
          { label: "1-Click Shout Pills", detail: "Call 'Need Plate!', 'Wash Sink!', 'Fire!', or 'Throw!' right above your chef!" },
        ],
        tryItHint: "AI Sous-Chef Bots automatically wash dirty plates, chop, cook, and spray fires with you!",
        visualId: "srush-fire",
      },
      {
        id: "srush-step-6",
        targetId: "srush-hud",
        badge: "CO-OP & VERSUS",
        title: "Normalized Co-op Stars & Mirrored Versus",
        icon: "trophy",
        accent: "amber",
        summary:
          "Play **Co-op Kitchen (1–4p + Bots)** with BFS-normalized **1–3★** star targets, OR **Mirrored Versus (1v1 / 2v2)** with Red vs Blue mirrored kitchens!",
        features: [
          { label: "Auto-Bot Balance (3p)", detail: "On 3-player Versus tables, an AI Sous-Chef joins the 1-chef side automatically!" },
          { label: "Dual Rematch Buttons", detail: "Vote Replay Same Kitchen (SR-XXXX) OR New Random Kitchen right after Results!" },
        ],
        tryItHint: "Fire up the skillet — check the Blueprint Preview and chase 3 Stars!",
        visualId: "srush-modes",
      },
    ],
  },
  "crowd-hunt": {
    slug: "crowd-hunt",
    title: "Crowd Hunt",
    subtitle: "4-step tour of disguises, NPC blending, 5 Strikes & Jail across 4 venues",
    estimatedSec: 35,
    icon: "game-crowd",
    steps: [
      {
        id: "ch-step-1",
        targetId: "ch-hud",
        badge: "SHARED DISGUISES",
        title: "Random Disguise Pool & 7s Head Start",
        icon: "game-masque",
        accent: "sage",
        summary:
          "Every round disguises Hiders in random outfits shared by **34–38 lively NPCs** across partitioned rooms. Hiders get **7 seconds** to blend in before Seekers leave the Guard Post!",
        features: [
          { label: "Zero Nameplate Leaks", detail: "During the hunt, free Hiders look 100% identical to NPCs — only YOU see your private foot ring!" },
          { label: "Open Café Camera", detail: "Top-down zoomed-in camera just like Sunlit Oak Café, with walls & partitions creating chase corridors." },
        ],
        tryItHint: "Stroll casually into a busy room during the 7-second Head Start!",
        visualId: "ch-crowd",
      },
      {
        id: "ch-step-2",
        targetId: "ch-controls",
        badge: "BLEND & SPRINT",
        title: "Act Like an NPC — Zero Gadgets",
        icon: "game-crowd",
        accent: "amber",
        summary:
          "Walk at exact NPC pace and press **E (Blend)** near tables, bars, bookshelves, or fountains to *Sit*, *Sip*, *Browse*, or *Wave*! Hold **Shift** for an emergency Sprint burst.",
        features: [
          { label: "Pure Observation", detail: "No radar or gimmicks — Seekers read human movement, pauses, and risky sprints!" },
          { label: "Mobile + Desktop", detail: "Smooth WASD/Arrows or Virtual Touch Joystick + 1-tap Blend, Sprint, and Capture buttons." },
        ],
        tryItHint: "NPCs never sprint — save your Shift stamina for close calls!",
        visualId: "ch-blend",
      },
      {
        id: "ch-step-3",
        targetId: "ch-strikes",
        badge: "5 STRIKES & JAIL",
        title: "Arrest Real Hiders, Spare Innocent NPCs!",
        icon: "bp-heart",
        accent: "terracotta",
        summary:
          "Seekers press **Space** (or click a nearby guest) to **Capture** suspects! Real Hiders warp straight behind bars in the **Jail Cell** — wrong grabs burn **1 of 5 shared Strikes**!",
        features: [
          { label: "Locked Until Round End", detail: "Jailed Hiders walk inside the cell and can toggle Watch Cam to follow the remaining hunt!" },
          { label: "Instant Strike Loss", detail: "If Seekers burn all 5 Strikes on innocent NPCs, Hiders win the round immediately!" },
        ],
        tryItHint: "Watch a guest for 2 seconds before striking — don't waste Strikes!",
        visualId: "ch-jail",
      },
      {
        id: "ch-step-4",
        targetId: "ch-hud",
        badge: "3 ROTATING ROUNDS",
        title: "4 Illustrated Venues & Rotating Seekers",
        icon: "trophy",
        accent: "sage",
        summary:
          "Play **3 rotating rounds** across *Grand Bistro*, *Sunlit Library*, *Night Market Plaza*, and *Botanical Art Gallery*! **1 Seeker** for 2–5 players; **2 Seekers** for 6–8 players.",
        features: [
          { label: "Identity Reveal", detail: "After each round, every Hider's real name pops up over their disguise before rotating venues!" },
          { label: "AI Bots Included", detail: "Practice solo or fill empty seats with blending Hider bots and patrolling Seeker bots!" },
        ],
        tryItHint: "Score points as both Hider and Seeker across all 3 rounds to take the crown!",
        visualId: "ch-venues",
      },
    ],
  },
  "night-trial": {
    slug: "night-trial",
    title: "Night Trial",
    subtitle: "From your first night to the verdict",
    estimatedSec: 40,
    icon: "game-night",
    steps: [
      {
        id: "nt-step-1",
        targetId: "nt-header",
        badge: "Know your role",
        title: "Start with your secret role",
        icon: "game-night",
        accent: "sage",
        summary:
          "Check who you play for and how to win. The Town needs to find the Syndicate. The Syndicate needs to control the vote.",
        features: [
          {
            label: "Classic Trial",
            detail: "Five to sixteen players. Look under Roles for the exact mix at your table.",
          },
          {
            label: "Chaos Square",
            detail: "Six or more players can add a Lone Wolf who hunts both sides.",
          },
        ],
        tryItHint: "Select your role badge to check your power in private.",
        visualId: "nt-roles",
      },
      {
        id: "nt-step-2",
        targetId: "nt-square",
        badge: "Night",
        title: "Pick a target",
        icon: "lw-spyglass",
        accent: "amber",
        summary:
          "Check the action labels on the Square. As the Inspector, select Mae to learn whether she seems suspicious at dawn.",
        features: [
          {
            label: "Changing your mind",
            detail: "Select a different player before the night ends. Select the same player to cancel.",
          },
          {
            label: "Lantern Cell",
            detail: "The Warden picks a prisoner during the day. If detained at night, open Chat to speak privately with the Warden.",
          },
        ],
        tryItHint: "If your role has no night action, take notes or tap Ready.",
        visualId: "nt-night",
      },
      {
        id: "nt-step-3",
        targetId: "nt-casebook",
        badge: "Dawn",
        title: "Keep a Casebook",
        icon: "game-trails",
        accent: "sage",
        summary:
          "Read the Morning Gazette. Open a fallen player’s card to read their notes. In your own Casebook, select a suggested clue to save it.",
        features: [
          {
            label: "Private until you fall",
            detail: "Your saved entries and final note become public on elimination or when the match ends.",
          },
          {
            label: "Sharing a lead",
            detail: "Preview post shows up to five recent entries. Only Post to Square sends the excerpt to everyone.",
          },
        ],
        tryItHint: "Compare your result with another player’s story before sharing it.",
        visualId: "nt-casebook",
      },
      {
        id: "nt-step-4",
        targetId: "nt-square",
        badge: "Trial",
        title: "Hear the defense",
        icon: "vm-magistrate",
        accent: "terracotta",
        summary:
          "Accuse a suspect to put them on trial. Listen to their defense, then vote Guilty to exile them, Innocent to spare them or Abstain to sit out.",
        features: [
          {
            label: "Mayor",
            detail: "A Mayor can reveal in public to gain three votes but loses the Healer’s protection.",
          },
          {
            label: "Ghost Lounge",
            detail: "After elimination, chat with other ghosts and bet on up to two suspected Syndicate members or a Lone Wolf.",
          },
        ],
        tryItHint: "The Trickster wins by getting exiled. A guilty verdict may be exactly what they want.",
        visualId: "nt-trial",
      },
    ],
  },
};

export function getGameQuickTour(slug?: string): GameQuickTourConfig {
  if (slug === "hearthvale") return GAME_QUICK_TOURS.hearthvale;
  if (slug === "velvet-masque") return GAME_QUICK_TOURS["velvet-masque"];
  if (slug === "sunstone-guild") return GAME_QUICK_TOURS["sunstone-guild"];
  if (slug === "harborreach") return GAME_QUICK_TOURS.harborreach;
  if (slug === "dawnspire") return GAME_QUICK_TOURS.dawnspire;
  if (slug === "lantern-watch") return GAME_QUICK_TOURS["lantern-watch"];
  if (slug === "grand-promenade") return GAME_QUICK_TOURS["grand-promenade"];
  if (slug === "gilded-deeds") return GAME_QUICK_TOURS["gilded-deeds"];
  if (slug === "chroma-flip") return GAME_QUICK_TOURS["chroma-flip"];
  if (slug === "sketch-relay") return GAME_QUICK_TOURS["sketch-relay"];
  if (slug === "bistro-pass") return GAME_QUICK_TOURS["bistro-pass"];
  if (slug === "skillet-rush") return GAME_QUICK_TOURS["skillet-rush"];
  if (slug === "crowd-hunt") return GAME_QUICK_TOURS["crowd-hunt"];
  if (slug === "night-trial") return GAME_QUICK_TOURS["night-trial"];
  return GAME_QUICK_TOURS["treasure-trails"];
}

const TOUR_STORAGE_PREFIX = "tablefolk:quick-tour-done:v1:";

export function hasCompletedQuickTour(slug: SupportedGameSlug): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(`${TOUR_STORAGE_PREFIX}${slug}`) === "1";
  } catch {
    return false;
  }
}

export function markQuickTourCompleted(slug: SupportedGameSlug): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${TOUR_STORAGE_PREFIX}${slug}`, "1");
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function resetQuickTour(slug: SupportedGameSlug): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${TOUR_STORAGE_PREFIX}${slug}`);
  } catch {
    // Ignore
  }
}
