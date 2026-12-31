import { NIGHT_TRIAL_ROLES } from "@tablefolk/game-night-trial";
import { roleBrief } from "./nightTrial";
import type { GameTutorialDTO } from "@tablefolk/shared";
import type { GameIconName } from "@/components/GameIcons";

export type SupportedGameSlug =
  | "treasure-trails"
  | "hearthvale"
  | "velvet-masque"
  | "sunstone-guild"
  | "harborreach"
  | "dawnspire"
  | "lantern-watch"
  | "grand-promenade"
  | "gilded-deeds"
  | "chroma-flip"
  | "sketch-relay"
  | "bistro-pass"
  | "skillet-rush"
  | "crowd-hunt"
  | "night-trial";

export interface WalkthroughChapter {
  id: string;
  title: string;
  badge: string;
  startSec: number;
  endSec: number;
  caption: string;
  narration: string;
}

export interface ShortClipDefinition {
  id: string;
  title: string;
  durationSec: number;
  tag: string;
  icon: GameIconName;
  explanation: string;
  proTip: string;
}

export interface TurnStepDefinition {
  step: number;
  title: string;
  icon: GameIconName;
  accent: "sage" | "amber" | "terracotta";
  summary: string;
}

export interface ScoringPillar {
  label: string;
  value: string;
  detail: string;
  icon: GameIconName;
  tone: "sage" | "amber" | "terracotta";
}

export interface OnboardingTip {
  kind: "do" | "watch";
  text: string;
}

export interface GameOnboardingCurriculum {
  slug: SupportedGameSlug;
  title: string;
  icon: GameIconName;
  accentBg: string;
  accentBorder: string;
  atAGlance: {
    players: string;
    duration: string;
    category: string;
    difficulty: string;
    winGoal: string;
    signatureTwist: string;
  };
  turnSteps: TurnStepDefinition[];
  scoringPillars: ScoringPillar[];
  firstMatchTips: OnboardingTip[];
  walkthroughDurationSec: number;
  walkthroughChapters: WalkthroughChapter[];
  shortClips: ShortClipDefinition[];
  fallbackTutorial: GameTutorialDTO;
}

export const GAME_ONBOARDING: Record<SupportedGameSlug, GameOnboardingCurriculum> = {
  "treasure-trails": {
    slug: "treasure-trails",
    title: "Gold Mole",
    icon: "game-trails",
    accentBg: "from-amber-100/90 via-oat-50 to-emerald-100/75",
    accentBorder: "border-sage-300",
    atAGlance: {
      players: "3–8 Players",
      duration: "10–20 min",
      category: "Hidden-Role",
      difficulty: "Medium",
      winGoal:
        "Explorers connect an unbroken open trail from Base Camp to the hidden Treasure Chest. Impostors stall until the deck and hands run empty.",
      signatureTwist:
        "1-to-1 Tool Icons (Lantern, Compass, Pickaxe) plus Quick Fix Self-Rescue so you are never permanently soft-locked.",
    },
    turnSteps: [
      {
        step: 1,
        title: "Place a Path Tile",
        icon: "game-trails",
        accent: "sage",
        summary:
          "If all 3 of your tools are working, drop a Path Tile onto any glowing green spot connected to **Base Camp**. Tap **Flip 180°** anytime before placing!",
      },
      {
        step: 2,
        title: "Or Play an Action Card",
        icon: "action-peek-vault",
        accent: "amber",
        summary:
          "**Break** a rival's tool, **Fix** a teammate's matching tool, secretly scout a vault with **Peek Vault**, or clear a boulder with **Blast Tile**.",
      },
      {
        step: 3,
        title: "Or Discard / Quick Fix",
        icon: "quick-fix",
        accent: "terracotta",
        summary:
          "Discard **1 card** face-down to pass quietly — or discard **2 cards** with **Quick Fix** to repair 1 of your own broken tools on the spot!",
      },
    ],
    scoringPillars: [
      {
        label: "Explorers Win",
        value: "+2 Stars each",
        detail: "Plus +1 Clutch Star to the Explorer who connects the Treasure Chest!",
        icon: "vault-treasure",
        tone: "sage",
      },
      {
        label: "Impostors Win",
        value: "+2 to +4 Stars",
        detail: "+4 Stars (1 Impostor), +3 each (2 Impostors), or +2 each (3 Impostors).",
        icon: "role-impostor",
        tone: "terracotta",
      },
      {
        label: "3 Sealed Vaults",
        value: "1 Chest · 2 Empty",
        detail: "Connecting an Empty Ruins flips it open and the round keeps going!",
        icon: "action-peek-vault",
        tone: "amber",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Match tool icons 1-to-1: a **Break Pickaxe** card breaks the Pickaxe slot, and only a **Fix Pickaxe** (or **Dual Fix** with Pickaxe) repairs it.",
      },
      {
        kind: "do",
        text: "Use **Peek Vault** early — then decide whether to guide your team to the true Treasure Chest or mislead them as an Impostor!",
      },
      {
        kind: "watch",
        text: "Don't waste turns sitting broken: if nobody fixes your tool, tap **Quick Fix** and discard 2 cards to repair yourself immediately.",
      },
    ],
    walkthroughDurationSec: 55,
    walkthroughChapters: [
      {
        id: "tt-ch-1",
        title: "Secret Roles & Goal",
        badge: "GOAL",
        startSec: 0,
        endSec: 11,
        caption:
          "Everyone gets a secret role: Explorers race to connect Base Camp to the hidden Treasure Chest while Impostors try to run the deck dry.",
        narration:
          "Welcome to Gold Mole! Each player secretly becomes an Explorer or an Impostor. Explorers must connect Base Camp to the hidden Treasure Chest among three Sealed Vaults, while Impostors stall until the deck runs out.",
      },
      {
        id: "tt-ch-2",
        title: "Place & Flip Path Tiles",
        badge: "YOUR TURN",
        startSec: 11,
        endSec: 23,
        caption:
          "Pick an open Path Tile, tap Flip 180° if you want to spin it, and drop it on a glowing green cell attached to the active trail.",
        narration:
          "On your turn, pick a Path Tile from your hand. You can tap Flip 180 degrees to match the turn you need, then place it on any highlighted green square linked back to Base Camp.",
      },
      {
        id: "tt-ch-3",
        title: "Break & Fix Tools (1-to-1)",
        badge: "SABOTAGE",
        startSec: 23,
        endSec: 35,
        caption:
          "Break cards slash a matching Lantern, Compass, or Pickaxe so that player cannot lay paths. Match the exact icon with a Fix or Dual Fix card to repair!",
        narration:
          "Watch the three tool icons next to every player: Lantern, Compass, and Pickaxe. Playing a red Break card disables that exact tool and blocks path placement until a matching green Fix or Dual Fix card clears the slash.",
      },
      {
        id: "tt-ch-4",
        title: "Peek, Blast & Quick Fix",
        badge: "ACTIONS",
        startSec: 35,
        endSec: 45,
        caption:
          "Peek Vault reveals a private Chest or Empty badge for your eyes only. Blast Tile clears dead-end boulders, and Quick Fix swaps 2 discards to self-repair!",
        narration:
          "Need intel or a rescue? Peek Vault secretly labels one vault for your eyes only. Blast Tile clears blocked dead-end boulders, and Quick Fix lets you discard any two cards to fix one of your own broken tools.",
      },
      {
        id: "tt-ch-5",
        title: "Vault Reveal & Victory",
        badge: "WIN",
        startSec: 45,
        endSec: 55,
        caption:
          "Connect a Sealed Vault to flip it dramatically! Empty Ruins keep the hunt alive — uncover the Treasure Chest to win Stars for the Explorers!",
        narration:
          "The moment an unbroken path touches a Sealed Vault, it flips open! Empty Ruins keep the round alive, while uncovering the Treasure Chest wins the round with bonus Stars for the Explorers!",
      },
    ],
    shortClips: [
      {
        id: "tt-connect-flip",
        title: "Connecting & Flipping Paths",
        durationSec: 9,
        tag: "Core Rule",
        icon: "game-trails",
        explanation:
          "Every Path Tile must match all touching edges and connect along an unbroken open route back to Base Camp. Tap Flip 180° to rotate a corner or T-fork before dropping it — Dead-Ends legally attach but stop the route cold!",
        proTip:
          "As an Explorer, avoid leaving single narrow corridors that one Dead-End boulder can choke off — fork your trail into two lanes!",
      },
      {
        id: "tt-tools-match",
        title: "1-to-1 Tool Icons: Break vs. Fix",
        durationSec: 10,
        tag: "1-to-1 Match",
        icon: "tool-pickaxe",
        explanation:
          "Each player has three tool slots: Lantern, Compass, and Pickaxe. A red Break card slashes the exact same tool icon and blocks path-laying until a matching green Fix (or 2-icon Dual Fix) repairs it.",
        proTip:
          "Notice someone refusing to fix a teammate's broken tool when they had plenty of cards? They might be a hidden Impostor!",
      },
      {
        id: "tt-peek-blast",
        title: "Peek Vault & Blast Tile",
        durationSec: 10,
        tag: "Intel & Clear",
        icon: "action-peek-vault",
        explanation:
          "Peek Vault reveals a private badge (★ CHEST or ✕ EMPTY) visible ONLY on your screen — you can call it out honestly or bluff. Blast Tile vaporizes any placed path or Dead-End boulder blocking the expedition.",
        proTip:
          "Hold a Blast Tile for the final stretch! Impostors often save their nastiest Dead-End boulders for the square right next to the Treasure Chest.",
      },
      {
        id: "tt-quick-fix",
        title: "Quick Fix: Never Get Soft-Locked",
        durationSec: 9,
        tag: "TableFolk Twist",
        icon: "quick-fix",
        explanation:
          "Stuck with a broken tool and nobody fixing you? Click Quick Fix, select which broken tool to mend, and discard 2 cards face-down to immediately restore it on your turn.",
        proTip:
          "Use Quick Fix when you hold Dead-Ends or unneeded Break cards — you clear junk from your hand AND get back to laying paths!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "treasure-trails",
      title: "Gold Mole",
      summary:
        "Explorers build an unbroken trail from Base Camp to the hidden Treasure Chest among 3 Sealed Vaults. Secret Impostors break tools, drop Dead-Ends, and bluff Peek Vault intel to run the deck dry.",
      rulesMarkdown: `### Goal of the Game
- **Explorers** win the round the instant an unbroken open trail connects **Base Camp (0,2)** to the hidden **Treasure Chest** among the 3 Sealed Vaults.
- **Impostors** win if the **Expedition Deck** and all player hands run empty without reaching the Treasure Chest.

### On Your Turn (Choose 1 Action)
1. **Place a Path Tile:** Requires all 3 tools working (**Lantern**, **Compass**, **Pickaxe**). Tap **Flip 180°** before dropping onto a glowing green cell linked to Base Camp.
2. **Play an Action Card:** **Break** or **Fix** a matching tool icon, privately scout a vault with **Peek Vault**, or clear a blocking tile with **Blast Tile**.
3. **Discard 1 Card:** Toss 1 card face-down to pass quietly and draw a fresh card.
4. **Quick Fix (Self-Rescue):** Discard **2 cards** face-down to immediately repair 1 of your own broken tools!

### Scoring
- **Explorers Win:** **+2 Stars** each, plus **+1 Clutch Star** to the Explorer who connects the Treasure Chest.
- **Impostors Win:** **+4 Stars** (1 Impostor), **+3 Stars** each (2 Impostors), or **+2 Stars** each (3 Impostors).`,
      cardReference: [
        {
          name: "Open Path Tiles (31)",
          category: "Path",
          icon: "game-trails",
          description:
            "Crossroads, T-forks, straights, and corners that extend the open route from Base Camp toward the Vaults.",
        },
        {
          name: "Blocked Dead-Ends (9)",
          category: "Sabotage Path",
          icon: "boulder",
          description:
            "Rockfalls and blocked corners that legally snap to paths and halt progress until cleared by Blast Tile.",
        },
        {
          name: "Break Tool Cards (9)",
          category: "Sabotage",
          icon: "break-pickaxe",
          description:
            "Break a rival's Lantern, Compass, or Pickaxe (exact matching tool icon). Broken players cannot lay path tiles.",
        },
        {
          name: "Fix Tool & Dual Fix (9)",
          category: "Support",
          icon: "fix-lantern",
          description:
            "Repair 1 broken tool on yourself or an ally. Dual Fix cards mend either of the 2 icons shown.",
        },
        {
          name: "Peek Vault (5)",
          category: "Intel",
          icon: "action-peek-vault",
          description:
            "Privately inspect 1 unrevealed Sealed Vault to learn whether it hides the Treasure Chest or Empty Ruins.",
        },
        {
          name: "Blast Tile (3)",
          category: "Clear",
          icon: "action-blast-tile",
          description:
            "Destroy any placed Path or Dead-End tile on the board (Base Camp and Vaults stay protected).",
        },
      ],
      faq: [
        {
          q: "Can I place a path tile next to a Dead-End to go past it?",
          a: "No! Every new tile must connect to an unbroken Open Path traceable back to Base Camp. Clear Dead-Ends with Blast Tile or route around them.",
        },
        {
          q: "What happens if we connect an Empty Ruins decoy vault?",
          a: "The decoy flips open into a regular connector and the round keeps going! Now the whole table knows the Treasure Chest is in one of the remaining vaults.",
        },
        {
          q: "What if I have 2 broken tools and use Quick Fix?",
          a: "Quick Fix lets you pick which broken tool to repair in exchange for discarding 2 cards face-down. You can still be fixed by teammates too!",
        },
        {
          q: "Can an Impostor use Peek Vault and lie in chat?",
          a: "100% yes! Peek Vault badges only appear on the caster's screen, so bluffing vault locations is a classic Impostor move.",
        },
      ],
      videoUrl: null,
    },
  },

  hearthvale: {
    slug: "hearthvale",
    title: "Tile Town",
    icon: "game-hearthvale",
    accentBg: "from-amber-100/90 via-oat-50 to-lime-100/75",
    accentBorder: "border-amberwarm-400/70",
    atAGlance: {
      players: "2–5 Players",
      duration: "5–10 min",
      category: "Tile Strategy",
      difficulty: "Easy",
      winGoal:
        "Lay valley tiles to complete Walled Towns, Lantern Roads, and Hilltop Windmills — score the most Stars by the final tile!",
      signatureTwist:
        "Always hold a 2-Tile Architect Hand, double entire roads with Roadside Lanterns, and contest Towns with your Strength-2 Mayor.",
    },
    turnSteps: [
      {
        step: 1,
        title: "Pick & Rotate 1 of 2 Tiles",
        icon: "game-hearthvale",
        accent: "sage",
        summary:
          "Choose either tile in your **2-Tile Hand**, tap **Rotate 90°** so roads match roads, towns match towns, and fields match fields, then place on a glowing green spot.",
      },
      {
        step: 2,
        title: "Claim with a Villager or Mayor",
        icon: "hv-mayor",
        accent: "amber",
        summary:
          "Optionally drop 1 available Folk (**Villager = 1**, **Mayor = 2**) onto any **unclaimed** Town, Road, or Windmill on the tile you just placed — or tap **Skip**.",
      },
      {
        step: 3,
        title: "Score Completed Features",
        icon: "star-gold",
        accent: "terracotta",
        summary:
          "Whenever a Town closes, a Road ends, or a Windmill hits 8 neighbors, the highest Folk strength scores **immediately** and all Folk return to your supply!",
      },
    ],
    scoringPillars: [
      {
        label: "Walled Towns",
        value: "2 ★ / tile (+2 Crest)",
        detail: "Quick 2-tile mini-towns score 3 Stars (+2/Crest). Ties share full points!",
        icon: "hv-town",
        tone: "terracotta",
      },
      {
        label: "Lantern Roads",
        value: "2× Road Score",
        detail: "Normal roads = 1 Star/tile. Even ONE Roadside Lantern doubles every tile to 2 Stars!",
        icon: "hv-lantern",
        tone: "amber",
      },
      {
        label: "Hilltop Windmill",
        value: "9 Stars Instant",
        detail: "Fill all 8 surrounding spots (9/9) for a massive 9-Star burst + Folk return!",
        icon: "hv-windmill",
        tone: "sage",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Save your **Mayor (Strength 2)** for a big multi-Crest Town — claim a separate nearby town piece and connect them to steal majority!",
      },
      {
        kind: "do",
        text: "Never run out of Folk! Completing quick 2-tile towns and short Lantern roads keeps points flowing AND returns your Villagers.",
      },
      {
        kind: "watch",
        text: "You can only claim a feature on the tile you **just laid**, and only if nobody already occupies that connected Town or Road.",
      },
    ],
    walkthroughDurationSec: 55,
    walkthroughChapters: [
      {
        id: "hv-ch-1",
        title: "Build the Sunlit Valley",
        badge: "GOAL",
        startSec: 0,
        endSec: 11,
        caption:
          "Start from Valley Gate in the center. Hold 2 tiles at all times and earn the most Stars before all 36 Cozy (or 54 Grand) tiles are placed!",
        narration:
          "Welcome to Tile Town! Every player holds a two-tile Architect Hand so you can always plan ahead. Build towns, lantern roads, and windmills to score the most Stars when the valley is complete.",
      },
      {
        id: "hv-ch-2",
        title: "Rotate 90° & Match Edges",
        badge: "STEP 1",
        startSec: 11,
        endSec: 23,
        caption:
          "Tap Rotate 90° until terracotta towns meet towns, cobble roads meet roads, and green meadows meet meadows — then confirm on any glowing frontier square.",
        narration:
          "Step one on your turn: choose one of your two tiles, tap Rotate 90 degrees so every touching edge matches seamlessly, and place it onto a highlighted green square.",
      },
      {
        id: "hv-ch-3",
        title: "Claim with Villagers & Mayor",
        badge: "STEP 2",
        startSec: 23,
        endSec: 35,
        caption:
          "Deploy 1 Villager (Strength 1) or your Mayor (Strength 2) onto an unclaimed feature on that tile. When the feature completes, your Folk pop right back!",
        narration:
          "Step two is optional: drop a Villager of strength one, or your golden Mayor of strength two, onto any unclaimed town, road, or windmill on the tile you just laid. Completed features instantly return your Folk!",
      },
      {
        id: "hv-ch-4",
        title: "Lantern Roads & Windmills",
        badge: "BIG POINTS",
        startSec: 35,
        endSec: 45,
        caption:
          "One glowing Roadside Lantern doubles the ENTIRE completed road to 2 Stars per tile! Surround a Hilltop Windmill on all 8 sides for an instant 9 Stars!",
        narration:
          "Keep an eye out for power bonuses! A single Roadside Lantern doubles every tile of a completed road to two Stars each, and surrounding a Hilltop Windmill on all eight sides awards nine Stars immediately.",
      },
      {
        id: "hv-ch-5",
        title: "Mayor Mergers & Endgame",
        badge: "STRATEGY",
        startSec: 45,
        endSec: 55,
        caption:
          "Can't drop onto a rival's town? Claim a separate town nearby with your Mayor and merge them to steal majority! Unfinished features still score bonus Stars at game end.",
        narration:
          "Want to steal a huge rival town? Claim a nearby disconnected town with your strength-two Mayor, then bridge them together to seize majority! Even unfinished features award endgame bonus Stars.",
      },
    ],
    shortClips: [
      {
        id: "hv-hand-rotate",
        title: "2-Tile Hand & Edge Matching",
        durationSec: 9,
        tag: "Core Rule",
        icon: "game-hearthvale",
        explanation:
          "You always hold 2 tiles in hand, play 1 per turn, and immediately draw back to 2. Rotate 90° so every touching side matches (Town-to-Town, Road-to-Road, Field-to-Field) on any green square.",
        proTip:
          "Use rivals' turns to preview both tiles in your hand — holding a handy cap or road curve lets you react the second an opening appears!",
      },
      {
        id: "hv-mayor-merge",
        title: "Stealing Towns with the Mayor (Str 2)",
        durationSec: 10,
        tag: "Power Play",
        icon: "hv-mayor",
        explanation:
          "You cannot place a Folk directly onto an already-claimed Town. Instead, claim a separate nearby town edge with your Mayor (Strength 2) and connect the two towns on a later turn to outnumber a single Villager!",
        proTip:
          "Even tying strength (e.g. 2 vs 2) gives BOTH players the FULL point payout — sharing a massive 14-Star town with a rival is often better than fighting alone!",
      },
      {
        id: "hv-lantern-road",
        title: "Roadside Lanterns Double Roads",
        durationSec: 9,
        tag: "2× Bonus",
        icon: "hv-lantern",
        explanation:
          "Standard completed roads score 1 Star per tile. If a completed road passes even ONE glowing Roadside Lantern, EVERY tile along that entire road doubles to 2 Stars each!",
        proTip:
          "Lanterns only double COMPLETED roads! Make sure you close both ends before the deck runs out — unfinished roads score 1 Star/tile at game end.",
      },
      {
        id: "hv-windmill-ring",
        title: "Hilltop Windmill 9-Star Ring",
        durationSec: 9,
        tag: "Landmark",
        icon: "hv-windmill",
        explanation:
          "Place a Folk on a Hilltop Windmill and watch its counter climb as ANY player lays tiles in the 8 surrounding spaces. Hit 9/9 for an instant 9 Stars and get your Folk right back!",
        proTip:
          "Drop Windmills near busy town/road hubs so OTHER players accidentally help fill your 8 surrounding spaces for you!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "hearthvale",
      title: "Tile Town",
      summary:
        "Lay scenic valley tiles from a 2-tile hand to build Walled Towns, double-scoring Lantern Roads, and 9-Star Hilltop Windmills. Deploy Villagers and your Strength-2 Mayor to claim the most Stars!",
      rulesMarkdown: `### Goal of the Game
- Score the most **Stars** by placing tiles and claiming **Walled Towns**, **Cobble Roads**, and **Hilltop Windmills**.
- Pick **Cozy (36 tiles, ~5m)** for a fast café match or **Grand (54 tiles, ~9m)** for sprawling shared kingdoms!

### On Your Turn (2 Quick Steps)
1. **Place 1 of Your 2 Tiles:** You always hold a **2-tile Architect Hand**. Tap a glowing green spot, spin **Rotate 90°** to match every touching edge, and confirm!
2. **Claim a Feature (Optional):** Place 1 available Folk (**Villager = 1** or **Mayor = 2**) onto an **unclaimed** Town, Road, or Windmill on the tile you just placed — or tap **Skip**.

### Scoring & Folk Return
- **Completed Town:** 2-tile mini-town = **3 Stars** (+2/Crest); 3+ tile town = **2 Stars/tile + 2 Stars/Crest**.
- **Completed Road:** **1 Star/tile** — doubled to **2 Stars/tile** if the road includes any glowing **Roadside Lantern**!
- **Hilltop Windmill:** **9 Stars** as soon as all 8 surrounding spots are filled (9/9).
- **Majorities & Ties:** Highest total Folk strength wins full points (**ties share full points!**), and all Folk return to your supply immediately.
- **Game End:** Unfinished Towns (1/tile + 1/Crest), unfinished Roads (1/tile), and unfinished Windmills (1 + neighbors) award final Stars!`,
      cardReference: [
        {
          name: "Walled Towns & Crests",
          category: "Feature",
          icon: "hv-town",
          description:
            "Close every town wall to score 3 Stars (2 tiles) or 2 Stars/tile + 2 Stars per golden Crest Shield (3+ tiles).",
        },
        {
          name: "Cobble & Lantern Roads",
          category: "Feature",
          icon: "hv-lantern",
          description:
            "Close both ends (or loop) for 1 Star/tile — doubled to 2 Stars/tile if the road contains a glowing Lantern!",
        },
        {
          name: "Hilltop Windmills",
          category: "Landmark",
          icon: "hv-windmill",
          description:
            "Claim the Windmill and fill all 8 surrounding squares (9/9) for an instant 9-Star payout.",
        },
        {
          name: "5 Villagers + 1 Mayor",
          category: "Your Folk",
          icon: "hv-mayor",
          description:
            "Villagers have Strength 1; your golden Mayor has Strength 2. Merge separate towns or roads to steal or tie majority!",
        },
        {
          name: "2-Tile Architect Hand",
          category: "Twist",
          icon: "game-hearthvale",
          description:
            "Always choose between 2 valley tiles so you can plan ahead on rivals' turns and avoid dead draws.",
        },
        {
          name: "Twin Walls (Split Towns)",
          category: "Tactical Tile",
          icon: "hv-wall",
          description:
            "Two separate town edges on opposite sides — perfect for capping one town while launching a sneaky merger!",
        },
      ],
      faq: [
        {
          q: "Can I place a Folk onto a Town or Road someone already claimed?",
          a: "Not directly — you can only place on an unclaimed feature. However, you CAN claim a separate nearby town/road and later bridge them together to merge and contest majority!",
        },
        {
          q: "What happens if two players tie for the highest Folk strength?",
          a: "Both tied players earn the FULL score for that feature, and all Folk immediately return to their owners!",
        },
        {
          q: "Do I lose my Mayor forever after placing them?",
          a: "Never! Your Mayor returns to your supply the instant their Town, Road, or Windmill is completed.",
        },
        {
          q: "Do two Lanterns on the same road make it 4× points?",
          a: "No — having 1 or more Roadside Lanterns activates the 2× Lantern Road bonus (2 Stars per tile) once the road is completed.",
        },
      ],
      videoUrl: null,
    },
  },

  "velvet-masque": {
    slug: "velvet-masque",
    title: "Mask Swap",
    icon: "game-masque",
    accentBg: "from-rose-100/90 via-oat-50 to-amber-100/75",
    accentBorder: "border-terracotta-500/70",
    atAGlance: {
      players: "3–8 Players",
      duration: "8–12 min",
      category: "Bluff & Memory",
      difficulty: "Easy",
      winGoal:
        "Memorize masks, juggle cards under the crimson curtain, bluff powers boldly, and be first to reach 13 Gold (or 10 Gold in Blitz)!",
      signatureTwist:
        "You can announce ANY mask even if you forgot your own card — and hitting 0 Gold never eliminates you abruptly!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Under the Cloak (Swap or Fake-Swap)",
        icon: "game-masque",
        accent: "terracotta",
        summary:
          "Pull any rival or **Velvet Stage** card behind the crimson curtain and secretly choose **Really Swap** or **Fake Swap**. Everyone sees the exact same swirl!",
      },
      {
        step: 2,
        title: "Or Peek Your Mask",
        icon: "vm-patron",
        accent: "amber",
        summary:
          "Privately flip your own card face-up for **3.5 seconds** to refresh your memory (unlocks after the 2-turn Opening Shuffle).",
      },
      {
        step: 3,
        title: "Or Announce Any Mask!",
        icon: "vm-monarch",
        accent: "sage",
        summary:
          "Claim ANY active Mask without peeking! Rivals get **7s simultaneously** to **Let It Slide** (you score hidden!) or **Challenge** into a Showdown!",
      },
    ],
    scoringPillars: [
      {
        label: "Victory Target",
        value: "13 Gold (10 Blitz)",
        detail: "Everyone begins with 6 Gold and 1 face-up Mask for 6s Curtain Call.",
        icon: "coin-gold",
        tone: "amber",
      },
      {
        label: "Showdown Fines",
        value: "1 Gold → Fine Box",
        detail: "Wrong claimants pay 1g to the Fine Box; the true holder activates immediately!",
        icon: "vm-magistrate",
        tone: "terracotta",
      },
      {
        label: "Zero Bankruptcy",
        value: "Always In Play",
        detail: "At 0 Gold you can't Challenge, but you can still Announce, Swap, or Peek to rally!",
        icon: "vm-illusionist",
        tone: "sage",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "During the **6s Curtain Call**, memorize your own Mask plus the **Monarch (+3g)** and **Magistrate** — those drive the biggest gold swings!",
      },
      {
        kind: "do",
        text: "Mix in **Fake Swaps**! Making a confident rival doubt whether they still hold the Monarch stops them from challenging your bluff.",
      },
      {
        kind: "watch",
        text: "Remember **Turns 1 & 2** are Opening Shuffle (Swap / Fake-Swap only). Starting **Turn 3**, all 3 actions — including bold bluffs — unlock!",
      },
    ],
    walkthroughDurationSec: 55,
    walkthroughChapters: [
      {
        id: "vm-ch-1",
        title: "6-Second Curtain Call",
        badge: "SETUP",
        startSec: 0,
        endSec: 11,
        caption:
          "Every guest starts with 6 Gold and 1 Mask face-up for 6 seconds. Study the table fast — then every Mask flips face-down!",
        narration:
          "Welcome to Mask Swap! Every guest begins with six Gold and one Venetian Mask face-up for six seconds during Curtain Call. Memorize who holds what before the masks flip face-down!",
      },
      {
        id: "vm-ch-2",
        title: "Swap or Fake-Swap",
        badge: "THE CLOAK",
        startSec: 11,
        endSec: 23,
        caption:
          "Pull any rival or Velvet Stage card under the crimson curtain. Secretly pick Really Swap or Fake Swap — rivals see the exact same swirl!",
        narration:
          "Turns one and two kick off with Under the Cloak. Pull any rival or Velvet Stage card behind the crimson curtain and secretly choose Really Swap or Fake Swap. Everyone else sees the exact same juggled swirl!",
      },
      {
        id: "vm-ch-3",
        title: "Peek or Announce Boldly",
        badge: "3 ACTIONS",
        startSec: 23,
        endSec: 35,
        caption:
          "From Turn 3 onward, Swap, Peek privately for 3.5 seconds, or Announce ANY active Mask without peeking — even if you're bluffing!",
        narration:
          "From turn three onward, you can Swap, privately Peek at your own mask for three and a half seconds, or Announce any active Mask power without looking—even if you are completely bluffing!",
      },
      {
        id: "vm-ch-4",
        title: "7s Simultaneous Showdown",
        badge: "CHALLENGE",
        startSec: 35,
        endSec: 45,
        caption:
          "Every rival with 1+ Gold chooses Let It Slide or Challenge at once! Unchallenged bluffs stay hidden; Challenges flip all claimants and fine every wrong guess 1 Gold!",
        narration:
          "When you announce a Mask, rivals have seven seconds simultaneously to Let It Slide or Challenge. If nobody challenges, your card stays hidden and you trigger the power! If challenged, claimants flip—the true holder triggers immediately and every wrong guess pays one Gold into the Fine Box!",
      },
      {
        id: "vm-ch-5",
        title: "Fine Box & Race to 13 Gold",
        badge: "WIN",
        startSec: 45,
        endSec: 55,
        caption:
          "Use Magistrate to scoop up to 4 Gold from the Fine Box or Illusionist to swap fortunes — first guest to hit 13 Gold (10 in Blitz) claims the Velvet Crown!",
        narration:
          "Hitting zero Gold never knocks you out! Claim Magistrate to scoop up to four Gold from the Fine Box, or Illusionist to swap fortunes, and race to thirteen Gold to claim the Velvet Crown!",
      },
    ],
    shortClips: [
      {
        id: "vm-cloak-swap",
        title: "Really Swap vs. Fake Swap",
        durationSec: 10,
        tag: "Signature Move",
        icon: "game-masque",
        explanation:
          "When you select Under the Cloak, both cards glide behind the crimson curtain and only YOU choose whether they actually trade. To every other guest, both cards display the exact same JUGGLED animation!",
        proTip:
          "Fake-Swap with whoever holds the Monarch right before their turn — they may waste their turn Peeking instead of grabbing +3 Gold!",
      },
      {
        id: "vm-bluff-slide",
        title: "Unchallenged Bluffs Stay Hidden",
        durationSec: 9,
        tag: "Bluffing",
        icon: "vm-monarch",
        explanation:
          "You never have to reveal your Mask unless someone challenges you! If you announce Monarch (+3g) while secretly holding Jester and everyone clicks Let It Slide, you pocket +3 Gold with your card still face-down.",
        proTip:
          "Best time to bluff a big role is right after two players juggle cards — nobody is 100% sure who actually holds that Mask!",
      },
      {
        id: "vm-showdown-fines",
        title: "Simultaneous Showdowns & Fine Box",
        durationSec: 10,
        tag: "Showdown",
        icon: "vm-magistrate",
        explanation:
          "Multiple rivals can Challenge the same claim within the 7-second window. All claimants flip together: the single true holder triggers the Mask immediately (even out of turn!), and every wrong claimant pays 1 Gold into the Fine Box.",
        proTip:
          "If nobody at the table truly holds the announced Mask (because it's sitting on the Velvet Stage!), EVERY claimant pays 1 Gold — feeding a huge Magistrate payday!",
      },
      {
        id: "vm-comeback-masks",
        title: "Zero Bankruptcy & Comeback Masks",
        durationSec: 9,
        tag: "Balance Twist",
        icon: "vm-illusionist",
        explanation:
          "Dropping to 0 Gold never ends the match early — you simply can't Challenge until you earn Gold again. Use Magistrate (up to 4g Fine Box), Illusionist (swap Gold up to ±4g), or Trickster (±1g neighbors) to surge back!",
        proTip:
          "In 8-player Galas, watch the Smuggler! Anyone holding 10+ Gold (8+ in Blitz) who triggers Smuggler wins the match on the spot!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "velvet-masque",
      title: "Mask Swap",
      summary:
        "Memorize every Mask during 6s Curtain Call, swap (or fake-swap!) cards under the crimson curtain, announce bold powers without peeking, and race to 13 Gold (10 in Blitz)!",
      rulesMarkdown: `### Goal of the Game
- Every guest begins with **6 Gold** and **1 Secret Mask**.
- First player to reach **13 Gold** *(or **10 Gold** in Quick Blitz)* wins the Velvet Crown immediately!

### Curtain Call & Opening Shuffle
- All Masks start **face-up for 6 seconds** so you can memorize who holds what — then flip face-down!
- In 3–5 player games, extra Masks sit on the **Velvet Stage** so 6 Masks are always in play.
- **Turns 1 & 2** are Opening Shuffle turns *(Swap / Fake-Swap only)* to stir instant mystery. From **Turn 3 onward**, all 3 actions unlock!

### On Your Turn — Pick 1 of 3 Actions
1. **Under the Cloak (Swap or Fake-Swap):** Pull any rival or Velvet Stage card behind the crimson curtain and secretly choose **Really Swap** or **Fake Swap**. Everyone sees the exact same swirl!
2. **Peek at Your Mask:** Privately flip your own card face-up for **3.5 seconds** to refresh your memory.
3. **Announce a Mask:** Claim ANY active Mask without peeking! All rivals with 1+ Gold get **7 seconds** simultaneously to click **Let It Slide** or **Challenge**:
   - **Unchallenged:** Your mask stays hidden and you trigger its power!
   - **Challenged (Showdown!):** All claimants flip at once. Whoever **truly holds** the Mask triggers its power immediately *(even out of turn!)* — every wrong claimant pays **1 Gold** into the **Fine Box**!

### Balance Upgrades
- **Zero Bankruptcy Anti-Climax:** Hitting 0 Gold never ends the match abruptly — you simply can't Challenge while broke until you earn Gold back.
- **Capped Swings:** Magistrate collects up to **4 Gold** from the Fine Box (+1g from Bank if empty), and Illusionist swaps fortunes capped at **±4 Gold**.`,
      cardReference: [
        {
          name: "Monarch (3–8p)",
          category: "Gold Engine",
          icon: "vm-monarch",
          description:
            "Collect +3 Gold from the Royal Bank. Huge payout — and a magnet for Showdowns!",
        },
        {
          name: "Patron (3–8p)",
          category: "Gold + Intel",
          icon: "vm-patron",
          description:
            "Collect +2 Gold from the Bank AND secretly peek at any 1 rival or Velvet Stage mask.",
        },
        {
          name: "Magistrate (3–8p)",
          category: "Fine Box",
          icon: "vm-magistrate",
          description:
            "Scoop up to 4 Gold from the Fine Box (or +1 Gold stipend from the Bank if empty).",
        },
        {
          name: "Trickster (3–8p)",
          category: "Steal",
          icon: "vm-trickster",
          description:
            "Steal 1 Gold from your left neighbor and 1 Gold from your right neighbor.",
        },
        {
          name: "Illusionist (3–8p)",
          category: "Comeback",
          icon: "vm-illusionist",
          description:
            "Choose any rival and swap Gold totals — capped at ±4 Gold transferred.",
        },
        {
          name: "Jester (3–8p)",
          category: "Chaos",
          icon: "vm-jester",
          description:
            "Gain +1 Gold AND secretly swap (or fake-swap!) any 2 OTHER masks on the table!",
        },
        {
          name: "Taxmaster (7–8p)",
          category: "Anti-Leader",
          icon: "vm-taxmaster",
          description:
            "Steal 2 Gold directly from the richest rival (choose if tied).",
        },
        {
          name: "Smuggler (8p)",
          category: "Heist Win",
          icon: "vm-smuggler",
          description:
            "Hold 10+ Gold (8+ in Blitz) to WIN IMMEDIATELY! Otherwise gain +1 Gold & Peek your mask.",
        },
      ],
      faq: [
        {
          q: "Can I bluff a Mask even if I genuinely forgot what card I'm holding?",
          a: "YES! That's the heart of Mask Swap. If nobody challenges you, your card stays face-down and you trigger the power anyway — and sometimes you accidentally hold the exact Mask you claimed!",
        },
        {
          q: "What happens if multiple players challenge the same announcement?",
          a: "All claimants flip together in a Showdown! At most one guest truly holds that Mask — they immediately trigger its power (even out of turn), and EVERY other claimant pays 1 Gold into the Fine Box!",
        },
        {
          q: "What if nobody in the Showdown holds the claimed Mask?",
          a: "Every claimant — including the announcer — pays 1 Gold into the Fine Box, and no power triggers. Great news for whoever claims Magistrate next!",
        },
        {
          q: "What happens if I drop to 0 Gold?",
          a: "You stay in the gala! You cannot Challenge while at 0 Gold, but on your turn you can Announce any Mask, Swap, or Peek to bounce straight back.",
        },
      ],
      videoUrl: null,
    },
  },

  "sunstone-guild": {
    slug: "sunstone-guild",
    title: "Gem Craft",
    icon: "game-sunstone",
    accentBg: "from-indigo-100/85 via-oat-50 to-amber-100/85",
    accentBorder: "border-amberwarm-400/70",
    atAGlance: {
      players: "2–4 Players",
      duration: "6–10 min",
      category: "Engine Builder",
      difficulty: "Easy",
      winGoal:
        "Reach 15 Prestige (or 12 in Quick mode) by crafting Artisan Relics & attracting Royal Guild Patrons, then hold the highest score at the end of the Final Round!",
      signatureTwist:
        "Tier I ⚡ Catalyst cards refund +1 matching gem immediately, and select Tier III Grand Masterworks grant 2× permanent gem discounts!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Draft Gems from the Bank",
        icon: "sg-ruby",
        accent: "sage",
        summary:
          "Take **3 different base gems**, OR take **2 of the same color** when **4+ remain** in that bank stack. Keep at most 10 gems at end of turn.",
      },
      {
        step: 2,
        title: "Or Craft an Artisan Relic",
        icon: "sg-emerald",
        accent: "amber",
        summary:
          "Pay a Relic's cost minus your **permanent Engine Discounts** *(Sunstone Gold auto-fills gaps)*. You gain its **Prestige** & a permanent gem discount forever!",
      },
      {
        step: 3,
        title: "Or Reserve (+1 Wild Gold)",
        icon: "sg-gold",
        accent: "terracotta",
        summary:
          "Lock any face-up Relic *(or blind Tier deck card)* into your private Reserve Tray *(max 3)* and take **+1 Sunstone Gold Wild** from the bank!",
      },
    ],
    scoringPillars: [
      {
        label: "Workshop & Atelier Relics",
        value: "0–3★",
        detail: "Build permanent gem discounts that make later Relics cheap or completely free.",
        icon: "sg-sapphire",
        tone: "sage",
      },
      {
        label: "Grand Masterworks (2×)",
        value: "3–5★",
        detail: "Tier III crown jewels pack huge Prestige — and select cards grant 2× permanent discounts!",
        icon: "sg-amethyst",
        tone: "amber",
      },
      {
        label: "Royal Guild Patrons",
        value: "+3★ Free",
        detail: "Auto-visit your guild the instant your permanent discounts match their requirements!",
        icon: "sg-crown",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Watch the Royal Patrons on Turn 1 — building toward two overlapping Patron colors can net +6 free Prestige!",
      },
      {
        kind: "do",
        text: "Grab Tier I ⚡ Catalyst Relics early: they refund +1 matching gem immediately to accelerate your engine.",
      },
      {
        kind: "watch",
        text: "If a rival is 1 turn from a 5★ Masterwork, Reserve it before they do — you block them AND score a Wild Gold!",
      },
    ],
    walkthroughDurationSec: 48,
    walkthroughChapters: [
      {
        id: "sg-intro",
        title: "Welcome to Gem Craft",
        badge: "0:00",
        startSec: 0,
        endSec: 10,
        caption: "Draft gems, forge permanent Relic discounts, and race to 15 Prestige!",
        narration:
          "Welcome to Gem Craft! Draft radiant gems to craft Relics that permanently discount future purchases, and race to 15 Prestige!",
      },
      {
        id: "sg-bank",
        title: "Gem Bank & 10-Gem Limit",
        badge: "0:10",
        startSec: 10,
        endSec: 20,
        caption: "Take 3 different colors OR 2 of the same color (if 4+ remain in stock).",
        narration:
          "Tap three different gem colors, or tap one color twice when at least four remain in the bank. Hold up to ten gems at turn end.",
      },
      {
        id: "sg-engine",
        title: "Permanent Engine & Catalysts",
        badge: "0:20",
        startSec: 20,
        endSec: 30,
        caption: "Crafted Relics stay forever — reducing costs & sparking ⚡ bonus gems!",
        narration:
          "Every crafted Relic permanently discounts its gem color. Watch for Tier One Catalyst cards that immediately refund a free matching gem!",
      },
      {
        id: "sg-reserve",
        title: "Reserving & Wild Sunstone Gold",
        badge: "0:30",
        startSec: 30,
        endSec: 39,
        caption: "Reserve up to 3 Relics (face-up or blind) to claim Wild Sunstone Gold!",
        narration:
          "Reserve any Market card or blind Tier deck card to hold it safely and collect a Wild Sunstone Gold coin that bridges any shortfall.",
      },
      {
        id: "sg-patrons",
        title: "Royal Patrons & Final Round",
        badge: "0:39",
        startSec: 39,
        endSec: 48,
        caption: "Match Patron discounts for +3★ — hit the goal to trigger the Final Round!",
        narration:
          "Match a Royal Patron's permanent discounts to earn three free Prestige! Hitting the Prestige target triggers the equal-turns Final Round.",
      },
    ],
    shortClips: [
      {
        id: "sg-bank",
        title: "3-Different vs 2-Same Gems",
        durationSec: 10,
        tag: "Drafting",
        icon: "sg-ruby",
        explanation:
          "Take 1 each of 3 different base colors, OR take 2 of the same color ONLY when 4+ remain in that stack.",
        proTip: "Taking 2 of a scarce color early can starve a rival aiming for the same Tier II Relic.",
      },
      {
        id: "sg-engine",
        title: "⚡ Catalysts & 2× Masterworks",
        durationSec: 10,
        tag: "Signature Twist",
        icon: "sg-emerald",
        explanation:
          "Tier I Catalyst cards refund +1 matching gem immediately on craft. Select Tier III Masterworks grant 2× permanent discounts!",
        proTip: "A single 2× Grand Masterwork can leap you across a Royal Patron threshold in one turn.",
      },
      {
        id: "sg-reserve",
        title: "Tactical Reserve & Wild Gold",
        durationSec: 10,
        tag: "Blocking",
        icon: "sg-gold",
        explanation:
          "Reserving lets you lock away up to 3 Relics AND claim +1 Sunstone Gold Wild, which auto-fills any missing gem cost.",
        proTip: "Reserve blind from a Tier deck top to hide your target from rival artisans!",
      },
      {
        id: "sg-patrons",
        title: "Royal Patrons & Tiebreakers",
        durationSec: 10,
        tag: "Endgame",
        icon: "sg-crown",
        explanation:
          "Patrons visit automatically for +3★ when your permanent discounts match (max 1 per turn). Ties break by fewest crafted Relics!",
        proTip: "Efficiency wins ties — crafting fewer high-Prestige Masterworks beats bloating on 0★ Tier I cards.",
      },
    ],
    fallbackTutorial: {
      gameSlug: "sunstone-guild",
      title: "Gem Craft",
      summary:
        "Draft radiant gems, craft Artisan Relics for permanent discounts, spark Tier I Catalysts & 2× Masterworks, welcome Royal Patrons (+3★), and race to 15 Prestige!",
      rulesMarkdown: `### Goal of the Game
- Race to **15 Prestige** *(or **12 Prestige** in Quick mode)* by crafting **Artisan Relics** and welcoming **Royal Guild Patrons**.
- Reaching the target triggers the **Final Round** so every artisan finishes an equal number of turns. Ties break by **fewest crafted Relics**, then **most gems**.

### On Your Turn — Pick 1 Action
1. **Take 3 Different Gems:** Pick **1 each** of up to 3 different base colors *(Ruby, Sapphire, Emerald, Amethyst, Pearl — never Gold directly)*.
2. **Take 2 Matching Gems:** Pick **2 of the same base color**, ONLY if that bank stack currently has **4 or more** gems remaining.
3. **Reserve a Relic (+1 Wild Gold):** Lock any **face-up Market card** *(or draw blind from a Tier I / II / III deck)* into your Reserve Tray *(max 3)* and gain **+1 Sunstone Gold Wild** if available!
4. **Craft a Relic:** Spend gems matching the card's cost minus your **permanent Engine Discounts** *(Sunstone Gold automatically covers any shortfall)*.

### Cozy Signature Twists & End-of-Turn Rules
- **⚡ Tier I Catalysts:** Crafting a spark-badged Tier I Relic immediately refunds **+1 free gem** of its color from the bank!
- **2× Grand Masterworks:** Select Tier III Relics grant **double (+2) permanent gem discounts**!
- **10-Gem Hand Cap:** Hold at most **10 gems** at the end of your turn — if over, return excess gems of your choice.
- **Royal Guild Patrons (+3★):** The instant your permanent discounts match a face-up Patron's requirements, they visit your guild permanently for **+3 Prestige** *(max 1 Patron per turn)*!`,
      cardReference: [
        {
          name: "5 Base Gems (Ruby, Sapphire, Emerald, Amethyst, Pearl)",
          category: "Gem Bank",
          icon: "sg-ruby",
          description:
            "Take 3 different colors OR 2 of one color (when 4+ remain in stock). Max 10 total gems in hand.",
        },
        {
          name: "Sunstone Gold (Wild)",
          category: "Wild Token",
          icon: "sg-gold",
          description:
            "Earned ONLY when Reserving a Relic. Counts as any gem color automatically when crafting!",
        },
        {
          name: "Tier I — Workshop & ⚡ Catalysts",
          category: "Engine Starters",
          icon: "sg-emerald",
          description:
            "Low-cost relics (0–1★) that build permanent discounts. ⚡ Catalyst cards refund +1 matching gem immediately!",
        },
        {
          name: "Tier II — Atelier Relics",
          category: "Mid-Game",
          icon: "sg-sapphire",
          description:
            "Balanced 1–3★ relics that bridge your engine toward Royal Patrons and Tier III crown jewels.",
        },
        {
          name: "Tier III — Grand Masterworks (2×)",
          category: "High Prestige",
          icon: "sg-amethyst",
          description:
            "Worth 3–5 Prestige! Select Masterworks grant 2× permanent gem discounts to unlock Patrons fast.",
        },
        {
          name: "Royal Guild Patrons (+3★)",
          category: "Bonus Milestone",
          icon: "sg-patron",
          description:
            "Automatically visit your guild when your permanent discounts match their requirement — free +3 Prestige!",
        },
      ],
      faq: [
        {
          q: "Do permanent Engine Discounts get spent when I craft a new Relic?",
          a: "Never! Every Relic you craft stays in your workshop forever, permanently lowering future costs — eventually making Tier I Relics completely FREE!",
        },
        {
          q: "Why can't I take 2 of the same gem sometimes?",
          a: "Taking 2 matching gems requires at least 4 gems of that color in the bank BEFORE you take them (leaving 2+ behind).",
        },
        {
          q: "Can opponents see cards I reserve?",
          a: "Face-up Market reserves remain visible as mini chips to rivals. Blind reserves from a Tier deck top stay strictly hidden until you craft them!",
        },
        {
          q: "How do ties break at the end of the Final Round?",
          a: "Highest Prestige wins. If tied, the artisan with FEWER crafted Relic cards wins (rewarding a leaner engine!), then most remaining gems.",
        },
      ],
      videoUrl: null,
    },
  },

  harborreach: {
    slug: "harborreach",
    title: "Hex Island",
    icon: "game-harbor",
    accentBg: "from-teal-100/90 via-oat-50 to-amber-100/75",
    accentBorder: "border-[#1E7D74]/60",
    atAGlance: {
      players: "2–4 Players",
      duration: "10–18 min",
      category: "Trading & Strategy",
      difficulty: "Medium",
      winGoal:
        "Settle the coastal hex island, harvest & trade resources, build Roads, Cottages & Towns, and be the first Pioneer to reach 10 Victory Points (8 VP in Quick mode)!",
      signatureTwist:
        "Dry-Spell Harbor Compass (+1 charge whenever non-7 dice miss you; spend 3 charges for any 1 resource) plus structured instant trading with humans & Practice Bots!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Roll 2d6 & Harvest",
        icon: "hr-grain",
        accent: "sage",
        summary:
          "Roll **2d6**! Every Cottage touching a matching number harvests **+1 resource** *(Towns harvest **+2**!)*. Miss completely on a non-7 roll? Gain **+1 Harbor Compass** charge *(3 charges = any 1 resource!)*.",
      },
      {
        step: 2,
        title: "Watch for the Bandit Fox (7)",
        icon: "hr-bandit",
        accent: "terracotta",
        summary:
          "Rolling **7** makes anyone holding **8+ cards** discard half, then moves the **Bandit Fox** onto a hex to block its harvest and steal **1 random card** from an adjacent rival!",
      },
      {
        step: 3,
        title: "Trade, Build & Play Scrolls",
        icon: "hr-cottage",
        accent: "amber",
        summary:
          "Trade via **4:1 Bank**, **3:1 / 2:1 Harbors**, or **Player Offers**, build **Roads**, **Cottages (+1★)**, **Towns (+2★)**, or buy **Guild Scrolls** — then tap **End Turn**!",
      },
    ],
    scoringPillars: [
      {
        label: "Cottages & Towns",
        value: "1★ / 2★ each",
        detail: "Cottages earn 1★ & harvest 1 resource; Towns earn 2★ & harvest 2!",
        icon: "hr-town",
        tone: "amber",
      },
      {
        label: "Island Awards",
        value: "+2★ Each",
        detail: "Longest Trade Route (5+ unbroken Roads) & Largest Harbor Watch (3+ Scouts).",
        icon: "hr-harbor",
        tone: "sage",
      },
      {
        label: "Landmark Charters",
        value: "+1★ Secret",
        detail: "Hidden +1★ Victory Point Scrolls count immediately toward winning on your turn!",
        icon: "hr-scroll",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "During **Founding Setup**, aim your 2 starting Cottages at high-probability red **6** and **8** tokens — and remember your **2nd Cottage** harvests all 3 touching terrains immediately!",
      },
      {
        kind: "do",
        text: "Settle on a coastal **2:1** or **3:1 Harbor** early if you produce tons of one resource so you can convert surplus into whatever you need without waiting on rivals.",
      },
      {
        kind: "watch",
        text: "Stay at **7 or fewer cards** before ending your turn when possible — holding 8+ risks losing half your hand if the next player rolls a **7**!",
      },
    ],
    walkthroughDurationSec: 55,
    walkthroughChapters: [
      {
        id: "hr-ch-1",
        title: "Founding the Coastal Island",
        badge: "SETUP",
        startSec: 0,
        endSec: 11,
        caption:
          "Snake-draft 2 free Cottages and 2 Roads on the 19-hex island (stay 2 edges apart!). Your 2nd Cottage immediately harvests every touching terrain!",
        narration:
          "Welcome to Hex Island! Before round one, every pioneer places two free Cottages and two Roads in snake-draft order. Stay two edges away from other buildings, and collect starting resources from your second Cottage immediately!",
      },
      {
        id: "hr-ch-2",
        title: "2d6 Harvest & Harbor Compass",
        badge: "HARVEST",
        startSec: 11,
        endSec: 23,
        caption:
          "Roll 2d6 every turn — matching hexes shower adjacent Cottages (+1) and Towns (+2). Unlucky dry roll? Your Harbor Compass gains +1 charge (redeem 3 for any resource!).",
        narration:
          "Start every turn by rolling two dice. Every Cottage on a matching hex harvests one resource, and Towns harvest two! Whenever a non-seven roll misses you completely, your Harbor Compass charges up—spend three charges for any one resource!",
      },
      {
        id: "hr-ch-3",
        title: "Harbors & Player Trading",
        badge: "TRADE",
        startSec: 23,
        endSec: 34,
        caption:
          "Swap 4:1 with the Bank, unlock 3:1 or 2:1 Specialty Harbors along the coast, or pitch 1-click Trade Offers to both humans and Practice Bots!",
        narration:
          "Missing Clay or Ore? Trade four-to-one with the Bank, settle coastal harbors for three-to-one or two-to-one specialty swaps, or send structured trade offers directly to other pioneers and Practice Bots!",
      },
      {
        id: "hr-ch-4",
        title: "Build, Upgrade & Guild Scrolls",
        badge: "BUILD",
        startSec: 34,
        endSec: 45,
        caption:
          "Spend resources to lay Roads, expand Cottages (+1★), upgrade Towns (+2★), or draw Guild Scrolls for Ranger Scouts, Road Builders, Plenty, Monopoly, or secret +1★ Charters!",
        narration:
          "Turn resources into victory points by laying Roads, settling new Cottages, and upgrading Cottages into double-harvest Towns. You can also buy Guild Scrolls for powerful action plays and secret Landmark Charter points!",
      },
      {
        id: "hr-ch-5",
        title: "Bandit Fox, Awards & Victory",
        badge: "WIN",
        startSec: 45,
        endSec: 55,
        caption:
          "Rolling 7 triggers the Bandit Fox (8+ cards discard half, block a hex & steal 1). Claim Longest Route (+2★) and Largest Watch (+2★) to reach 10★ first!",
        narration:
          "Watch out for sevens—anyone holding eight or more cards discards half while the Bandit Fox blocks a hex and steals a resource. Race for Longest Trade Route, Largest Harbor Watch, and ten victory points to win Hex Island!",
      },
    ],
    shortClips: [
      {
        id: "hr-setup-harvest",
        title: "Snake-Draft Setup & 2d6 Harvests",
        durationSec: 10,
        tag: "Core Loop",
        icon: "hr-cottage",
        explanation:
          "Cottages must sit at least 2 road-edges apart from any other building. Red 6 and 8 tokens never sit next to each other — target corners touching 3 rich terrains and high pip dots!",
        proTip:
          "Because your 2nd Cottage immediately grants its touching resources, pick a corner with Timber + Clay or Wool + Grain to jump-start Turn 1!",
      },
      {
        id: "hr-compass-twist",
        title: "Dry-Spell Harbor Compass",
        durationSec: 9,
        tag: "TableFolk Twist",
        icon: "hr-harbor",
        explanation:
          "Whenever any non-7 roll gives you 0 resources, your Harbor Compass gains +1 charge. On your turn, spend 3 charges to claim ANY 1 resource straight from the island supply!",
        proTip:
          "Hold 3 Compass charges until you're ready to build — Compass charges can't be stolen by the Bandit Fox and don't count toward the 7-card discard limit!",
      },
      {
        id: "hr-trading",
        title: "Harbor Ports & Player Trades",
        durationSec: 10,
        tag: "Economy",
        icon: "hr-timber",
        explanation:
          "Trade 4:1 with the Island Bank anytime, unlock coastal 3:1 Wild or 2:1 Specialty Harbors by settling on their pier corners, or offer direct trades to other players & Practice Bots.",
        proTip:
          "Practice Bots gladly accept fair 1:1 trades when you offer a resource they lack in exchange for their surplus!",
      },
      {
        id: "hr-bandit-scrolls",
        title: "Bandit Fox & Guild Scrolls",
        durationSec: 10,
        tag: "Tactics",
        icon: "hr-bandit",
        explanation:
          "Rolling 7 or playing a Ranger Scout moves the Bandit Fox onto any hex to silence its production and steal 1 random card from an adjacent rival. Play 3+ Scouts for Largest Harbor Watch (+2★)!",
        proTip:
          "You can play a Ranger Scout BEFORE rolling dice to chase the Bandit Fox off your own 6 or 8 hex before harvest!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "harborreach",
      title: "Hex Island",
      summary:
        "Settle a sunlit 19-hex coastal island, harvest Timber, Clay, Wool, Grain & Ore on 2d6 rolls, trade across Harbors & Pioneers, command the Bandit Fox, and race to 10 Victory Points!",
      rulesMarkdown: `### Goal of the Game
- Be the first Pioneer to reach **10 Victory Points** *(or **8 VP** in Quick mode)* on your turn!
- Earn VP from **Cottages (1★)**, **Towns (2★)**, **Longest Trade Route (+2★, 5+ Roads)**, **Largest Harbor Watch (+2★, 3+ Ranger Scouts)**, and secret **Landmark Charter (+1★)** scrolls.

### Founding Setup (Snake Draft)
- Place **2 free Cottages** and **2 adjacent Roads** in snake-draft order *(1 → N, then N → 1)*.
- **Distance Rule:** Every Cottage must stay at least **2 edges away** from all other buildings.
- Your **2nd Cottage** immediately harvests **1 resource** from each terrain hex it touches!

### On Your Turn
1. **Roll 2d6:** All Pioneers with Cottages (+1) or Towns (+2) touching matching hex numbers harvest immediately.
   - **Dry-Spell Harbor Compass:** Whenever a non-7 roll gives you 0 resources, gain **+1 Compass charge** *(spend **3 charges** on your turn for ANY 1 resource!)*.
   - **Rolled a 7 (Bandit Fox):** Anyone with **8+ cards** discards half, then the roller moves the **Bandit Fox** onto a hex to block its harvest and steals **1 random card** from an adjacent rival.
2. **Trade & Build (Any Order):**
   - **Harbor / Bank Swap:** 4:1 Bank default, **3:1 Wild Harbor**, or **2:1 Specialty Harbor** when settled on a pier corner.
   - **Player Trade:** Pitch structured trade offers to humans & Practice Bots!
   - **Build:** Road *(1 Timber, 1 Clay)* · Cottage *(1T, 1C, 1W, 1G)* · Town *(2G, 3O)* · Guild Scroll *(1W, 1G, 1O)*.
   - **Play 1 Guild Scroll per turn** *(bought on a previous turn; Landmark Charter VP scrolls score passively!)*.
3. **End Turn:** Victory triggers immediately the instant you hit the VP goal on your turn!`,
      cardReference: [
        {
          name: "5 Island Resources",
          category: "Harvest",
          icon: "hr-timber",
          description:
            "Timber (Forest), Clay (Quarry), Wool (Pasture), Grain (Fields), and Ore (Peaks) — harvested on matching 2d6 rolls.",
        },
        {
          name: "Road · Cottage (+1★) · Town (+2★)",
          category: "Building",
          icon: "hr-cottage",
          description:
            "Roads (1T 1C) expand your network; Cottages (1T 1C 1W 1G) harvest 1 & score 1★; Towns (2G 3O) upgrade Cottages to harvest 2 & score 2★!",
        },
        {
          name: "Coastal Harbors (3:1 & 2:1)",
          category: "Trade Ports",
          icon: "hr-harbor",
          description:
            "Settle on either pier corner of a coastal Harbor to unlock permanent 3:1 wild swaps or 2:1 single-resource swaps!",
        },
        {
          name: "Harbor Compass (3 Charges → Wild)",
          category: "Cozy Twist",
          icon: "game-harbor",
          description:
            "Missed completely on a non-7 roll? Gain +1 Compass charge. Spend 3 charges on your turn to claim ANY 1 resource!",
        },
        {
          name: "Bandit Fox (7-Roll & Ranger Scout)",
          category: "Disruption",
          icon: "hr-bandit",
          description:
            "Blocks harvest on its hex and steals 1 random card from an adjacent rival when moved on a 7-roll or Ranger Scout.",
        },
        {
          name: "Guild Scrolls (5 Types)",
          category: "Action Deck",
          icon: "hr-scroll",
          description:
            "Ranger Scout (14), Landmark Charter +1★ (5), Road Builder +2 free Roads (2), Harvest Plenty +2 free resources (2), Guild Monopoly (2).",
        },
      ],
      faq: [
        {
          q: "Why can't I place a Cottage right next to another Cottage?",
          a: "Hex Island uses the classic Distance Rule: every Cottage must sit at least 2 road edges away from any existing Cottage or Town (yours or a rival's).",
        },
        {
          q: "Can I play a Guild Scroll on the same turn I buy it?",
          a: "Action Scrolls (Ranger Scout, Road Builder, Harvest Plenty, Guild Monopoly) unlock on your next turn (1 per turn). Secret +1★ Landmark Charters count toward victory immediately!",
        },
        {
          q: "Does the Bandit Fox steal my Harbor Compass charges?",
          a: "Never! Compass charges stay safely on your compass meter and do NOT count toward the 8-card discard penalty when a 7 is rolled.",
        },
        {
          q: "How do Longest Trade Route and Largest Harbor Watch change hands?",
          a: "First player to build 5+ continuous Roads claims Longest Trade Route (+2★), and 3+ Ranger Scouts claims Largest Harbor Watch (+2★). A rival must STRICTLY beat your count to steal the badge!",
        },
      ],
      videoUrl: null,
    },
  },

  dawnspire: {
    slug: "dawnspire",
    title: "Wonder Draft",
    icon: "game-dawnspire",
    accentBg: "from-fuchsia-100/90 via-oat-50 to-amber-100/80",
    accentBorder: "border-[#8B3A62]/55",
    atAGlance: {
      players: "2–7 Players",
      duration: "6–10 min",
      category: "Card Drafting",
      difficulty: "Medium",
      winGoal:
        "Draft 3 Eras of cards simultaneously, raise your Wonder, trade with neighbors, clash Shields each Era, and earn the highest 7-Category Victory Point total!",
      signatureTwist:
        "Zero-downtime simultaneous play with instant auto-trade math, Sunlit vs Starlit Wonder sides, plus the Sunlit Caravan Bonus (+4g when selling while lowest on Gold)!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Draft 1 Card Simultaneously",
        icon: "game-dawnspire",
        accent: "sage",
        summary:
          "Every kingdom picks **1 card at the same time** from their hand of 7, then passes the rest **Left** (Era I), **Right** (Era II), and **Left** (Era III)!",
      },
      {
        step: 2,
        title: "Build, Raise Wonder, or Sell",
        icon: "ds-wonder",
        accent: "amber",
        summary:
          "**Build** the card into your tableau (auto-borrowing neighbor resources or using **Free Chains**!), tuck it under your **Wonder Stage**, or **Sell** it for **+3g** (+4g Caravan Bonus!).",
      },
      {
        step: 3,
        title: "Era Military Clashes & 7-Path Score",
        icon: "ds-military",
        accent: "terracotta",
        summary:
          "After Turn 6 of each Era, compare **Shields** vs Left & Right neighbors (**+1★ / +3★ / +5★** win, **−1★** loss). After Era III, tally all **7 categories**!",
      },
    ],
    scoringPillars: [
      {
        label: "Military & Wonders",
        value: "+1 / +3 / +5★ · 10★+",
        detail: "Win Era border clashes and complete 2–3 iconic Wonder stages.",
        icon: "ds-military",
        tone: "terracotta",
      },
      {
        label: "Civic, Commerce & Guilds",
        value: "Blue · Yel · Purp",
        detail: "Direct Blue monuments (up to 8★), Yellow bonuses, and Era III Grand Guilds.",
        icon: "ds-civic",
        tone: "amber",
      },
      {
        label: "Science Academies",
        value: "n² + 7★ / Set",
        detail: "Tablets, Compasses & Gears score n² each PLUS +7★ per complete trio!",
        icon: "ds-science",
        tone: "sage",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Draft **Raw Materials (Brown)** and **Fine Crafts (Silver)** early in Era I so you don't pay Gold to neighbors all game — and they'll pay YOU!",
      },
      {
        kind: "do",
        text: "Watch for **Free Chain** icons (like **Altar → Sun Temple → Pantheon** or **Scriptorium → Library → University**) to score massive Era II & III buildings for 0 Gold!",
      },
      {
        kind: "watch",
        text: "Peek at your **Left & Right Neighbors' Shields** before Turn 6 of each Era — adding just 1 Military card can turn a −1★ defeat into a +3★ or +5★ win!",
      },
    ],
    walkthroughDurationSec: 55,
    walkthroughChapters: [
      {
        id: "ds-ch-1",
        title: "Simultaneous Drafting Across 3 Eras",
        badge: "ZERO WAIT",
        startSec: 0,
        endSec: 11,
        caption:
          "Every kingdom starts with 3 Gold, a unique Wonder, and 7 cards. Everyone chooses simultaneously and passes remaining hands Left (Era I), Right (Era II), Left (Era III)!",
        narration:
          "Welcome to Wonder Draft! Every kingdom gets a unique Wonder, three Gold, and seven cards. Everyone drafts simultaneously—so even a seven-player match finishes in under ten minutes!",
      },
      {
        id: "ds-ch-2",
        title: "Build, Free Chain & Auto-Trade",
        badge: "ECONOMY",
        startSec: 11,
        endSec: 23,
        caption:
          "Build Brown Raw & Silver Craft resources for your engine, chain upgrades for FREE, or borrow missing neighbor resources automatically (2g, or 1g with Markets!).",
        narration:
          "Every card shows its exact status automatically: Free, Free Chain, or the cheapest neighbor trade split. Borrowing a neighbor's resource never takes it from them—you simply pay them Gold!",
      },
      {
        id: "ds-ch-3",
        title: "Raise Your Sunlit or Starlit Wonder",
        badge: "WONDERS",
        startSec: 23,
        endSec: 34,
        caption:
          "Tuck ANY card in your hand under your Wonder to raise its next Stage—paying the Stage's cost instead of the card's! Unlock big VP, Shields, Wild Science, or Free Builds!",
        narration:
          "You can always tuck any card under your Wonder to build the next Stage, paying the Wonder's cost instead of the card's. Choose Sunlit Wonders for balanced play or Starlit Wonders for bold asymmetric powers!",
      },
      {
        id: "ds-ch-4",
        title: "End-of-Era Military Clashes",
        badge: "MILITARY",
        startSec: 34,
        endSec: 44,
        caption:
          "At the end of each Era, compare Red Shields against your Left & Right neighbors: earn +1★ (Era I), +3★ (Era II), or +5★ (Era III) for each win, or −1★ for defeat!",
        narration:
          "After turn six of each Era, your Shields clash with your immediate Left and Right neighbors! Victories grow from one point in Era One to five points in Era Three!",
      },
      {
        id: "ds-ch-5",
        title: "Science Sets, Guilds & 7-Path Victory",
        badge: "SCORING",
        startSec: 44,
        endSec: 55,
        caption:
          "After Era III, score Military, Gold (3g=1★), Wonders, Blue Civic, Yellow Commerce, Purple Guilds, and exponential Green Science (n² + 7 per set) to crown the ruler!",
        narration:
          "When Era Three ends, Wonder Draft tallies all seven scoring paths—including explosive Science sets and Purple Grand Guilds—to crown the grandest realm!",
      },
    ],
    shortClips: [
      {
        id: "ds-simultaneous",
        title: "Simultaneous Drafting & Passing",
        durationSec: 9,
        tag: "Core Loop",
        icon: "game-dawnspire",
        explanation:
          "Pick 1 card and lock in Build, Wonder Stage, or Sell at the same time as everyone else. Pass remaining hands Left (Era I), Right (Era II), and Left (Era III)!",
        proTip:
          "Remember what cards you pass in Era I — in 3–4 player games, you'll see that same hand come back around a few turns later!",
      },
      {
        id: "ds-trade-chain",
        title: "Auto Neighbor Trade & Free Chains",
        durationSec: 10,
        tag: "Economy",
        icon: "ds-commerce",
        explanation:
          "Borrow Brown/Silver resources from Left or Right neighbors for 2g (1g with Markets) — never removing them from your neighbor! Prerequisite structures unlock Era II/III upgrades for FREE!",
        proTip:
          "Look at the '↳ Free:' hint on Era I cards — building Altar or Scriptorium early unlocks 5–7★ monuments completely free later!",
      },
      {
        id: "ds-wonder-caravan",
        title: "Wonder Stages & Sunlit Caravan (+4g)",
        durationSec: 9,
        tag: "TableFolk Twist",
        icon: "ds-wonder",
        explanation:
          "Use any unneeded card to raise your next Wonder Stage, or Sell it for +3 Gold (+4 Gold with the Sunlit Caravan Bonus whenever you hold the lowest Gold at the table!).",
        proTip:
          "Tucking a rival's coveted Science or Military card under your Wonder denies it from passing to your neighbor!",
      },
      {
        id: "ds-science-guilds",
        title: "Science Combos & Era III Guilds",
        durationSec: 10,
        tag: "Big Points",
        icon: "ds-science",
        explanation:
          "Green Science scores n² for each matching symbol (Tablet, Compass, Gear) PLUS +7★ for every full set of all 3! Wild Science automatically picks your optimal symbol!",
        proTip:
          "Even 1 complete Science set (1 of each) is worth 10★ — and 2 of each explodes to 26★!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "dawnspire",
      title: "Wonder Draft",
      summary:
        "Draft 3 Eras of sunlit wonders simultaneously! Build structures, chain upgrades for free, borrow neighbor resources automatically, clash Shields each Era, and score across 7 paths!",
      rulesMarkdown: `### Goal of the Game
- Build the grandest ancient kingdom across **3 Eras** *(18 simultaneous drafting turns)* and finish with the highest **7-Category Victory Point** total!
- Choose **Sunlit Wonders (Balanced)** or **Starlit Wonders (Asymmetric Powers)** before starting.

### Simultaneous Turn Loop
1. **Pick 1 Card from Your Hand** and choose **1 of 3 Actions** simultaneously:
   - **Build Structure:** Pay its resource/coin cost, use a **Free Chain** prerequisite *(0 Gold!)*, or borrow missing neighbor resources (**2g**, or **1g** with Trade Markets!).
   - **Raise Wonder Stage:** Tuck any card under your Wonder to build its next Stage *(pays the Stage's cost, NOT the card's!)*.
   - **Sell Card:** Discard face-down for **+3 Gold** *(or **+4 Gold** with the **Sunlit Caravan Bonus** if lowest on Gold!)*.
2. **Pass Remaining Hand:** **Left** in Era I, **Right** in Era II, **Left** in Era III.
3. **End-of-Era Military Clashes:** Compare **Shields** against Left & Right neighbors (**+1★ / +3★ / +5★** per win, **−1★** per defeat).`,
      cardReference: [
        {
          name: "Raw Materials (Brown) & Fine Crafts (Silver)",
          category: "Production",
          icon: "ds-wonder",
          description:
            "Produce Timber, Stone, Clay, Ore, Glass & Silk every turn — neighbors can also pay you Gold to borrow them!",
        },
        {
          name: "Civic Monuments (Blue)",
          category: "Direct VP",
          icon: "ds-civic",
          description:
            "Reliable Victory Points (+2★ to +8★) — many unlock FREE via Era I → II → III chains!",
        },
        {
          name: "Commerce & Markets (Yellow)",
          category: "Trade & Gold",
          icon: "ds-commerce",
          description:
            "Cut neighbor trade costs to 1g, add Wild resources, gain Gold bursts, and score Era III bonuses!",
        },
        {
          name: "Military Garrisons (Red)",
          category: "Shields ⚔",
          icon: "ds-military",
          description:
            "Beat Left & Right neighbors' Shields at the end of each Era for +1★, +3★, and +5★ tokens!",
        },
        {
          name: "Science Academies (Green)",
          category: "Exponential VP",
          icon: "ds-science",
          description:
            "Tablets, Compasses & Gears score n² each PLUS +7★ for every complete set of all 3!",
        },
        {
          name: "Grand Guilds (Purple — Era III)",
          category: "Endgame Combos",
          icon: "ds-guild",
          description:
            "Era III powerhouses scoring off neighboring cards, Wonder stages, defeats, or Wild Science!",
        },
      ],
      faq: [
        {
          q: "Does borrowing a neighbor's resource remove it from them?",
          a: "Never! Resources refresh every turn — you simply pay them 2 Gold (or 1 Gold with a Market) and both players still use their resources simultaneously!",
        },
        {
          q: "Can I build two copies of the exact same card?",
          a: "No — every structure name can only be built once in your kingdom (duplicates are clearly labeled 'Built Already', though you can still tuck them for your Wonder or Sell them!).",
        },
        {
          q: "How does 2-Player Wonder Draft work?",
          a: "In 2-player Caravan Duel mode, 3 hands rotate around the table and the neutral Caravan drops 1 card each turn while you clash and trade directly with your opponent!",
        },
        {
          q: "How do ties break at the end of Era III?",
          a: "Highest total Victory Points wins. Ties break by most remaining Gold, then most built structures!",
        },
      ],
      videoUrl: null,
    },
  },

  "lantern-watch": {
    slug: "lantern-watch",
    title: "Spy Vote",
    icon: "game-lantern",
    accentBg: "from-slate-200/90 via-indigo-100/75 to-amber-100/85",
    accentBorder: "border-[#2D3A59]/50",
    atAGlance: {
      players: "4–8 Players",
      duration: "8–12 min",
      category: "Social Deduction",
      difficulty: "Medium",
      winGoal:
        "Loyal Watch lights 3 of 5 Coastal Beacons (and keeps The Oracle hidden). Shadow Moles extinguish 3 Beacons, force 5 rejected votes, or unmask The Oracle!",
      signatureTwist:
        "Zero player elimination, an always-visible Council Vote Ledger, Brass Spyglass private inspections, and a dramatic Nightblade Oracle Unmasking!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Propose a Courier Crew",
        icon: "lw-commander",
        accent: "amber",
        summary:
          "The rotating **Lantern Commander** picks the exact number of couriers required for the current Coastal Beacon.",
      },
      {
        step: 2,
        title: "Public Council Vote",
        icon: "lw-warden",
        accent: "sage",
        summary:
          "Everyone simultaneously casts **Approve (✓)** or **Reject (✕)**. Strict majority sends the crew; ties reject and push Chaos (+1) toward 5!",
      },
      {
        step: 3,
        title: "Secret Beacon Action",
        icon: "lw-beacon",
        accent: "terracotta",
        summary:
          "Selected couriers secretly play **Light Beacon** (Loyal only) or **Extinguish** (Shadow option). Cards shuffle anonymously before reveal!",
      },
    ],
    scoringPillars: [
      {
        label: "Loyal Watch Victory",
        value: "3 Lit Beacons",
        detail:
          "Light 3 coastal beacons — and in Oracle & Shade mode, ensure the Nightblade misses The Oracle!",
        icon: "lw-beacon",
        tone: "amber",
      },
      {
        label: "Shadow Sabotage",
        value: "3 Extinguished",
        detail:
          "Slip onto missions and play Extinguish (Mission 4 at 7–8p requires TWO Extinguish cards to fail!).",
        icon: "lw-sabotage",
        tone: "terracotta",
      },
      {
        label: "Council Collapse",
        value: "5 Rejected Votes",
        detail:
          "Reject 5 proposals in a row and the harbor council collapses into instant Shadow victory!",
        icon: "lw-mole",
        tone: "terracotta",
      },
      {
        label: "Oracle Unmasking",
        value: "Final Shot",
        detail:
          "In Oracle & Shade mode, if Loyal reaches 3 Lit Beacons, the Nightblade gets 1 shot to name The Oracle and steal victory!",
        icon: "lw-nightblade",
        tone: "sage",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Check the **Council Vote Ledger** after every failed mission — Shadow Moles often approve teams containing their hidden ally!",
      },
      {
        kind: "do",
        text: "If you are **The Oracle**, avoid voting identically against every Shadow on Mission 1 — stay subtle so the Nightblade cannot spot you!",
      },
      {
        kind: "watch",
        text: "At **Chaos 4/5**, Loyal Watch MUST approve the 5th proposal — rejecting hands instant Council Collapse victory to Shadow Moles!",
      },
      {
        kind: "watch",
        text: "In **7–8 player** matches, **Beacon 4 (Tidegate Spire)** requires **2 Extinguish** cards to fail — a single Mole cannot sink it alone!",
      },
    ],
    walkthroughDurationSec: 55,
    walkthroughChapters: [
      {
        id: "lw-ch-1",
        title: "Hidden Factions & Zero Elimination",
        badge: "GOAL",
        startSec: 0,
        endSec: 11,
        caption:
          "Loyal Watch aims to light 3 Coastal Beacons while hidden Shadow Moles try to extinguish 3 — nobody is ever eliminated!",
        narration:
          "Welcome to Spy Vote! Secretly split into the Loyal Watch and hidden Shadow Moles. Nobody is ever eliminated — first side to 3 Coastal Beacons claims the harbor!",
      },
      {
        id: "lw-ch-2",
        title: "Propose & Public Council Vote",
        badge: "VOTE",
        startSec: 11,
        endSec: 22,
        caption:
          "The rotating Commander proposes a crew, then everyone votes Approve or Reject together. All votes flip publicly and log to the Ledger!",
        narration:
          "Each round, the Lantern Commander picks a courier team. Everyone votes Approve or Reject at once. A strict majority sends them out, while 5 rejections in a row gives Shadow a Collapse win!",
      },
      {
        id: "lw-ch-3",
        title: "Secret Mission Cards & 2-Fail Beacon 4",
        badge: "MISSION",
        startSec: 22,
        endSec: 33,
        caption:
          "Couriers secretly play Light or Extinguish. Cards shuffle anonymously so nobody knows who sabotaged — read the Ledger to deduce!",
        narration:
          "Selected couriers secretly submit Light Beacon or Extinguish. Loyal couriers can only play Light, while Shadow Moles can sabotage or bluff Light. Cards shuffle anonymously before reveal!",
      },
      {
        id: "lw-ch-4",
        title: "Oracle, Warden & Brass Spyglass",
        badge: "INTEL",
        startSec: 33,
        endSec: 44,
        caption:
          "In Oracle & Shade mode, The Oracle sees Shadow Moles, The Warden sees Oracle + Mirage, and the Brass Spyglass privately inspects couriers!",
        narration:
          "Play Oracle and Shade mode to unlock The Oracle, The Warden, Mirage, and the Brass Spyglass — activating after Missions 2, 3, and 4 to privately verify one unchecked courier!",
      },
      {
        id: "lw-ch-5",
        title: "The Nightblade's Final Unmasking",
        badge: "CLIMAX",
        startSec: 44,
        endSec: 55,
        caption:
          "Even if the Loyal Watch lights 3 Beacons, the Nightblade gets ONE last chance to name The Oracle and steal victory for Shadow!",
        narration:
          "When Loyal Watch lights a third beacon in Oracle and Shade mode, hold your breath — the Nightblade names one Loyal courier as The Oracle. A direct hit steals victory for the Shadows!",
      },
    ],
    shortClips: [
      {
        id: "lw-ch-2",
        title: "Reading the Council Vote Ledger",
        durationSec: 10,
        tag: "Deduction",
        icon: "lw-commander",
        explanation:
          "Every proposed team and every player's public Approve/Reject vote stays pinned in the Council Ledger. Compare who approved failed crews!",
        proTip:
          "At Chaos 4/5, Loyal players must Approve to stop a Shadow Council Collapse victory.",
      },
      {
        id: "lw-ch-3",
        title: "Anonymous Mission Cards & Bluffs",
        durationSec: 10,
        tag: "Missions",
        icon: "lw-beacon",
        explanation:
          "Selected couriers submit Light or Extinguish simultaneously. Cards shuffle anonymously before reveal so deduction relies on crew overlap.",
        proTip:
          "As a Shadow Mole on Mission 1, occasionally bluffing Light earns huge trust for Mission 3 or 5!",
      },
      {
        id: "lw-ch-4",
        title: "Brass Spyglass Inspection",
        durationSec: 10,
        tag: "Oracle Mode",
        icon: "lw-spyglass",
        explanation:
          "In 5–8 player Oracle & Shade matches, the Brass Spyglass activates after Missions 2, 3, and 4 — privately revealing one unchecked courier's faction!",
        proTip:
          "Remember: you hand the Spyglass to whoever you inspect, and nobody can be inspected twice.",
      },
      {
        id: "lw-ch-5",
        title: "Protecting The Oracle from Nightblade",
        durationSec: 10,
        tag: "Endgame",
        icon: "lw-nightblade",
        explanation:
          "If the Loyal Watch lights 3 Beacons, the Nightblade studies the Ledger and names 1 Loyal player as The Oracle to steal victory!",
        proTip:
          "Warden should subtly mirror The Oracle's confident calls to draw the Nightblade's guess onto themselves!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "lantern-watch",
      title: "Spy Vote",
      summary:
        "Form covert courier teams, read every vote in the Council Ledger, and light 3 coastal beacons before hidden Shadow Moles extinguish them — with zero player elimination!",
      rulesMarkdown: `### Goal of the Game
- **Loyal Watch:** Light **3 of 5 Coastal Beacons** *(and keep **The Oracle** hidden in Oracle & Shade mode!)*.
- **Shadow Moles:** Extinguish **3 Beacons**, force **5 Rejected Proposals** in a row *(Council Collapse)*, OR unmask **The Oracle** after 3 beacons are lit!

### Round Loop (Zero Elimination!)
1. **Propose Team:** The rotating **Lantern Commander** selects the exact courier count required for the current Beacon.
2. **Council Vote:** Everyone casts a simultaneous **public Approve (✓) or Reject (✕)** vote logged forever in the **Council Vote Ledger**.
3. **Secret Mission:** Selected couriers secretly play **Light Beacon (✓)** *(Loyal only)* or **Extinguish (✕)** *(Shadow option)*. Cards shuffle anonymously before reveal!
4. **Brass Spyglass *(Oracle Mode 5–8p)*:** After Missions 2, 3 & 4, privately inspect one unchecked courier and hand them the Spyglass.
5. **Final Unmasking *(Oracle Mode)*:** At 3 Lit Beacons, the **Nightblade** names 1 Loyal player as **The Oracle** for a last-second steal!`,
      cardReference: [
        {
          name: "Light Beacon / Extinguish",
          category: "Secret Mission Cards",
          icon: "lw-beacon",
          description:
            "Loyal Couriers only play Light. Shadow Moles may play Extinguish or bluff Light! Beacon 4 at 7–8p requires 2 Extinguish cards to fail!",
        },
        {
          name: "The Oracle (Loyal Seer)",
          category: "Oracle & Shade",
          icon: "lw-oracle",
          description:
            "Secretly sees Shadow Moles (except Veiled Mole at 7–8p). Guide the council without revealing yourself!",
        },
        {
          name: "The Warden (6–8p)",
          category: "Oracle & Shade",
          icon: "lw-warden",
          description:
            "Sees TWO silhouettes — the true Oracle and the Mirage decoy — and must deduce who to protect!",
        },
        {
          name: "Nightblade & Shadow Moles",
          category: "Shadow Faction",
          icon: "lw-nightblade",
          description:
            "Know fellow Moles from Turn 1. If Loyal hits 3 Beacons, Nightblade gets 1 shot to unmask The Oracle!",
        },
        {
          name: "Brass Spyglass (5–8p)",
          category: "Private Inspection",
          icon: "lw-spyglass",
          description:
            "Activates after Missions 2, 3 & 4 in Oracle mode — privately inspects one unchecked courier's faction!",
        },
        {
          name: "Council Vote Ledger",
          category: "Deduction Engine",
          icon: "lw-commander",
          description:
            "Tracks every Commander proposal, every public Approve/Reject dot, and every shuffled Beacon tally!",
        },
      ],
      faq: [
        {
          q: "Does anyone get eliminated during Spy Vote?",
          a: "Never! Every player votes on every proposal and stays active through the final reveal.",
        },
        {
          q: "What happens if a Council Vote ties?",
          a: "Approval requires a strict majority. A tie counts as REJECTED, raises Chaos (+1), and passes the Commander Seal clockwise!",
        },
        {
          q: "Why does Mission 4 say 2✕ in 7–8 player games?",
          a: "Beacon 4 (Tidegate Spire) in 7–8p requires TWO Extinguish cards to fail — a single sabotage still lights the beacon!",
        },
        {
          q: "Classic Watch vs Oracle & Shade?",
          a: "Classic Watch is pure Resistance deduction (Couriers vs Moles). Oracle & Shade adds Oracle, Warden, Nightblade, Mirage, Veiled Mole, Brass Spyglass, and the Final Oracle Unmasking!",
        },
      ],
      videoUrl: null,
    },
  },
  "grand-promenade": {
    slug: "grand-promenade",
    title: "Rent King",
    icon: "game-promenade",
    accentBg: "from-emerald-100/90 via-oat-50 to-amber-100/80",
    accentBorder: "border-[#2B6E5B]/45",
    atAGlance: {
      players: "2–6 Players",
      duration: "8–15 min",
      category: "Property & Trading",
      difficulty: "Medium",
      winGoal:
        "Reach the Net Worth target ($2,500 Quick or $4,000 Classic), be Last Tycoon Standing, or hold the highest Net Worth at Round 20!",
      signatureTwist:
        "Compact 24-space Sunlit Boulevard with instant simultaneous Sealed-Bid Auctions, two-choice Gazette cards, and Market Plaza catch-up stipends!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Roll 2d6 & Stroll",
        icon: "game-promenade",
        accent: "sage",
        summary:
          "Advance around the 24-space loop! Pass **Promenade Start** for **+$200** (or land directly on Start for **+$300**). Doubles grant an extra roll!",
      },
      {
        step: 2,
        title: "Buy or Sealed Auction",
        icon: "gp-auction",
        accent: "amber",
        summary:
          "Land on an unowned deed to **Buy** at list price — or **Decline** to open a fast simultaneous **Sealed-Bid Auction** across all players!",
      },
      {
        step: 3,
        title: "Build Shops & Trade",
        icon: "gp-hotel",
        accent: "terracotta",
        summary:
          "Complete a color district to **double rent** and build evenly up to **3 Shops + 1 Grand Hotel**, mortgage deeds, or send **1-Click Trades**!",
      },
    ],
    scoringPillars: [
      {
        label: "Net Worth Target",
        value: "$2,500 / $4,000",
        detail:
          "Cash + Deeds + Buildings count toward Net Worth — hit the goal in Quick or Classic mode to win cleanly!",
        icon: "coin-gold",
        tone: "sage",
      },
      {
        label: "Grand Hotels",
        value: "3 Shops → Hotel",
        detail:
          "Complete any 2–3 property color district to unlock even development and huge rent payouts.",
        icon: "gp-hotel",
        tone: "amber",
      },
      {
        label: "20-Round Cap",
        value: "No 3-Hour Drag",
        detail:
          "Last Tycoon Standing or highest Net Worth at Round 20 claims the Boulevard trophy!",
        icon: "trophy",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Even when low on cash, sending a deed to **Sealed-Bid Auction** can snag properties below list price and boost Net Worth!",
      },
      {
        kind: "do",
        text: "Use **1-Click Trade Offers** to complete a color district — Practice Bots evaluate fair trades intelligently!",
      },
      {
        kind: "watch",
        text: "Landing on **Market Plaza** pays **+$100** to whoever has the **lowest Net Worth**, keeping trailing tycoons in contention!",
      },
      {
        kind: "watch",
        text: "Rolling **3 doubles in a row** sends you to **Cozy Jail** — keep $50 or an Escape Pass handy!",
      },
    ],
    walkthroughDurationSec: 50,
    walkthroughChapters: [
      {
        id: "gp-ch-1",
        title: "24-Space Sunlit Boulevard",
        badge: "BOARD",
        startSec: 0,
        endSec: 10,
        caption:
          "A brisk 24-space loop with 6 color districts, 2 Tram Stations, Guild Exchange, and Net Worth victory targets ($2.5k / $4k).",
        narration:
          "Welcome to Rent King! Stroll the compact 24-space Sunlit Boulevard and race to the Net Worth target in just 8 to 15 minutes.",
      },
      {
        id: "gp-ch-2",
        title: "Buy or Sealed-Bid Auctions",
        badge: "AUCTION",
        startSec: 10,
        endSec: 20,
        caption:
          "Declining an unowned deed launches a simultaneous Sealed-Bid Auction — everyone submits 1 hidden bid at once!",
        narration:
          "Land on an unowned property to buy it directly, or decline to launch a simultaneous sealed-bid auction so deeds distribute fast.",
      },
      {
        id: "gp-ch-3",
        title: "Shops, Grand Hotels & Rent",
        badge: "BUILD",
        startSec: 20,
        endSec: 30,
        caption:
          "Own every deed in a district to double base rent and build evenly up to 3 Shops and 1 Grand Hotel!",
        narration:
          "Completing a color district doubles base rent and lets you develop evenly up to three Shops and a gleaming Grand Hotel.",
      },
      {
        id: "gp-ch-4",
        title: "1-Click Trades & Events",
        badge: "DEALS",
        startSec: 30,
        endSec: 40,
        caption:
          "Propose cash + deed trades with humans or Bots, and pick tactical choices on Sunlit Gazette & Town Chest cards!",
        narration:
          "Strike structured cash and deed trades with rivals or smart Practice Bots, and pick your favorite option on Gazette and Chest cards.",
      },
      {
        id: "gp-ch-5",
        title: "Debt Settlement & Victory",
        badge: "WIN",
        startSec: 40,
        endSec: 50,
        caption:
          "Mortgage or sell buildings to cover surprise rent — hit the Net Worth target, outlast rivals, or lead at Round 20!",
        narration:
          "Manage your cash with instant mortgaging, cross the Net Worth goal first, or lead at Round 20 to become Boulevard Tycoon!",
      },
    ],
    shortClips: [
      {
        id: "gp-ch-2",
        title: "Simultaneous Sealed-Bid Auctions",
        durationSec: 10,
        tag: "Auctions",
        icon: "gp-auction",
        explanation:
          "When any player declines an unowned property, every active player submits 1 hidden bid simultaneously. Highest bid wins!",
        proTip: "Ties break clockwise starting after the player who declined the deed.",
      },
      {
        id: "gp-ch-3",
        title: "Even Building & Grand Hotels",
        durationSec: 10,
        tag: "Development",
        icon: "gp-hotel",
        explanation:
          "Once you own a full color district, build Shops evenly across all deeds (up to 3 each), then crown them with a Grand Hotel!",
        proTip: "Even 1 Shop per deed skyrockets rent while raising your Net Worth toward victory.",
      },
      {
        id: "gp-ch-4",
        title: "1-Click Cash & Deed Trading",
        durationSec: 10,
        tag: "Trading",
        icon: "gp-gazette",
        explanation:
          "Open the Trade composer on your turn to bundle cash and deeds in one click — Practice Bots weigh set synergy before answering!",
        proTip: "Offer a rival the last deed of a cheaper district in exchange for your high-value district deed.",
      },
      {
        id: "gp-ch-5",
        title: "Market Plaza & Start Bonuses",
        durationSec: 10,
        tag: "Pacing",
        icon: "coin-gold",
        explanation:
          "Passing Start pays +$200, landing directly on Start pays +$300, and Market Plaza awards +$100 to the lowest-net-worth player!",
        proTip: "In Cozy Jail, pay $50 early to keep buying deeds, or roll for doubles late to dodge expensive hotel rows!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "grand-promenade",
      title: "Rent King",
      summary:
        "Roll 2d6 around the 24-space Sunlit Boulevard, buy deeds or trigger simultaneous Sealed-Bid Auctions, build 3 Shops + 1 Grand Hotel, and hit the Net Worth target first!",
      rulesMarkdown: `### Goal of the Game
- Reach the **Net Worth target** (**$2,500** Quick / **$4,000** Classic), be **Last Tycoon Standing**, or lead Net Worth after **20 Rounds**.
### On Your Turn
1. **Roll 2d6:** Pass Start for **+$200** (land directly on Start for **+$300**).
2. **Buy or Sealed-Bid Auction:** Buy unowned deeds or open simultaneous sealed bidding.
3. **Build, Mortgage & Trade:** Complete districts for 2× rent and even Shops/Hotels.`,
      cardReference: [
        {
          name: "6 Colored Districts",
          category: "Properties",
          icon: "game-promenade",
          description: "Complete 2–3 deed districts to double rent and unlock Shops & Grand Hotels.",
        },
        {
          name: "Shops & Grand Hotels",
          category: "Development",
          icon: "gp-hotel",
          description: "Build evenly up to 3 Shops + 1 Grand Hotel per full district.",
        },
        {
          name: "Sealed-Bid Auctions",
          category: "Fast Bidding",
          icon: "gp-auction",
          description: "Declined deeds go immediately to 1-shot simultaneous hidden bids!",
        },
        {
          name: "Trams & Exchange",
          category: "Transit & Utility",
          icon: "gp-tram",
          description: "Own both Tram Stations for 2× fare; Guild Exchange scales with dice roll.",
        },
      ],
      faq: [
        {
          q: "How do Sealed-Bid Auctions break ties?",
          a: "The tied bidder earliest clockwise after the player who declined the deed wins!",
        },
        {
          q: "What counts toward Net Worth?",
          a: "Cash + Property purchase values (half if mortgaged) + Shops & Grand Hotel value.",
        },
      ],
      videoUrl: null,
    },
  },
  "gilded-deeds": {
    slug: "gilded-deeds",
    title: "Deal Steal",
    icon: "game-deeds",
    accentBg: "from-amber-100/90 via-oat-50 to-orange-100/80",
    accentBorder: "border-[#A85D1F]/45",
    atAGlance: {
      players: "2–5 Players",
      duration: "6–12 min",
      category: "Action Cards",
      difficulty: "Easy",
      winGoal:
        "Be the first mogul to assemble 3 complete different-colored Property Sets (or 2 Sets in Quick mode) on your Estate!",
      signatureTwist:
        "Crystal-clear No Deal! counter chains, Auto-Select Minimum payments (no accidental $10M overpays!), free Wild rearranging, and Turn-1 Deal Breaker guard!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Draw 2 (or 5 Empty!)",
        icon: "game-deeds",
        accent: "sage",
        summary:
          "Start every turn drawing **2 cards** — or draw **5 fresh cards** if your hand starts completely empty!",
      },
      {
        step: 2,
        title: "Play up to 3 Cards",
        icon: "gd-wild",
        accent: "amber",
        summary:
          "**Bank** cash/spare actions, lay **Property Deeds & Wilds**, or unleash **Rent & Action** attacks. Moving Wilds is **100% FREE**!",
      },
      {
        step: 3,
        title: "Counter & Settle Cleanly",
        icon: "gd-nodeal",
        accent: "terracotta",
        summary:
          "Cancel rival steals with **No Deal!** chains, pay debts via **Auto-Select Minimum**, and end your turn with **≤ 7 cards**!",
      },
    ],
    scoringPillars: [
      {
        label: "3 Complete Sets",
        value: "Instant Win!",
        detail:
          "3 different colors (2 in Quick mode). Every complete set must include at least 1 real colored deed!",
        icon: "trophy",
        tone: "sage",
      },
      {
        label: "No Deal! Stack",
        value: "Counter Chains",
        detail:
          "Negate Rent, Sly/Forced Deal, or Deal Breaker — and attackers can counter back with their own No Deal!",
        icon: "gd-nodeal",
        tone: "terracotta",
      },
      {
        label: "Rent Combos",
        value: "2× + Villa",
        detail:
          "Stack Double The Rent (2 plays) with Boutique (+$3M) & Grand Villa (+$4M) upgrades!",
        icon: "gd-bank",
        tone: "amber",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Stock **small $1M–$3M bills** in your Bank early — payments never give change, so small notes protect big assets!",
      },
      {
        kind: "do",
        text: "Use **Auto-Select Minimum** in the Payment Picker to pay debts cleanly without accidentally surrendering a $10M note!",
      },
      {
        kind: "watch",
        text: "**Deal Breaker** is locked during **Round 1** — from Round 2 onward, keep a **No Deal!** card in hand when holding complete sets!",
      },
      {
        kind: "watch",
        text: "Rearranging Wild cards (`Move Wild`) on your turn costs **0 plays** — shift Wilds to finish sets or maximize Rent!",
      },
    ],
    walkthroughDurationSec: 50,
    walkthroughChapters: [
      {
        id: "gd-ch-1",
        title: "Race to 3 Complete Sets",
        badge: "GOAL",
        startSec: 0,
        endSec: 10,
        caption:
          "Draw 2 cards (or 5 if empty!), play up to 3 cards a turn, and be first to finish 3 different-colored Property Sets!",
        narration:
          "Welcome to Deal Steal! Draw two cards, play up to three cards per turn, and race to complete three different property sets.",
      },
      {
        id: "gd-ch-2",
        title: "Bank Cash & Free Wild Moves",
        badge: "ESTATE",
        startSec: 10,
        endSec: 20,
        caption:
          "Bank Cash or spare Action cards for defense, lay Property Deeds, and freely slide Dual or Rainbow Wilds across sets!",
        narration:
          "Bank cash and spare actions to protect your deeds. Remember: moving Wild cards between sets on your turn is completely free!",
      },
      {
        id: "gd-ch-3",
        title: "Rent, Double Rent & Actions",
        badge: "ATTACK",
        startSec: 20,
        endSec: 30,
        caption:
          "Trigger Pass Go (+2 cards), Debt Collector ($5M), Gala Birthday, Sly/Forced Deal, Deal Breaker, or Rent + Double The Rent!",
        narration:
          "Spend your plays on Pass Go, Debt Collector, Sly Deal, Deal Breaker, or devastating Double Rent combos enhanced by Boutiques and Villas.",
      },
      {
        id: "gd-ch-4",
        title: "No Deal! Counter Chains",
        badge: "COUNTER",
        startSec: 30,
        endSec: 40,
        caption:
          "Every targeted attack opens a clean Counter Window — slam No Deal! to block it (or counter a counter!).",
        narration:
          "Targeted by a steal or huge rent bill? Play No Deal during the counter window to cancel it — and watch out for counter-counters!",
      },
      {
        id: "gd-ch-5",
        title: "Auto-Select Minimum Payment",
        badge: "SETTLE",
        startSec: 40,
        endSec: 50,
        caption:
          "Payments never give change — tap Auto-Select Minimum to pick the exact cheapest mix from your Bank and Estate!",
        narration:
          "When paying rent, payments never give change. Tap Auto-Select Minimum to pay the cleanest mix from your Bank without misclicking!",
      },
    ],
    shortClips: [
      {
        id: "gd-ch-2",
        title: "Free Wild Moves & Rainbow Rule",
        durationSec: 10,
        tag: "Estate",
        icon: "gd-wild",
        explanation:
          "Move Dual or Rainbow Wilds anytime on your turn for 0 plays! Every complete set needs at least 1 real colored deed.",
        proTip: "Move a Wild onto your biggest set right before playing Rent, then shift it back if needed!",
      },
      {
        id: "gd-ch-3",
        title: "Deal Breaker Guard & Set Steals",
        durationSec: 10,
        tag: "Actions",
        icon: "gd-dealbreaker",
        explanation:
          "Deal Breaker steals an entire completed set (locked during Round 1!). Sly Deal steals 1 incomplete deed; Forced Deal swaps deeds.",
        proTip: "Delay completing your 2nd set until you have No Deal! in hand or can win on the same turn!",
      },
      {
        id: "gd-ch-4",
        title: "No Deal! Counter Chains",
        durationSec: 10,
        tag: "Reaction",
        icon: "gd-nodeal",
        explanation:
          "When targeted, play No Deal! to cancel the effect. The attacker can counter back with their own No Deal! until someone passes.",
        proTip: "Save No Deal! for Deal Breakers or massive $8M+ Double Rent hits — let small $2M Birthdays pass!",
      },
      {
        id: "gd-ch-5",
        title: "Auto-Select Minimum Payments",
        durationSec: 10,
        tag: "Payments",
        icon: "gd-bank",
        explanation:
          "Payments come only from your Bank and Table Properties (never your hand) and never give change. Auto-Select Minimum picks optimally!",
        proTip: "If you have $0 on the table, you owe nothing — dumping your hand down to 0 also lets you Draw 5 next turn!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "gilded-deeds",
      title: "Deal Steal",
      summary:
        "Draw 2 cards (or 5 if empty!), play up to 3 cards per turn, counter attacks with No Deal! chains, and assemble 3 complete different-colored property sets first!",
      rulesMarkdown: `### Goal of the Game
- First player to **3 Complete Property Sets** of different colors wins!
### Turn Structure
1. **Draw 2** (or **Draw 5** if hand is empty).
2. **Play up to 3 cards** (Bank, Property/Wild, Action/Rent). Moving Wilds is FREE!
3. **Discard down to 7** at end of turn.`,
      cardReference: [
        {
          name: "Property Deeds & Wilds",
          category: "Estate",
          icon: "gd-wild",
          description: "10 color sets + Dual/Rainbow Wilds. Complete sets require ≥1 real colored deed.",
        },
        {
          name: "Bank Cash ($1M–$10M)",
          category: "Defense",
          icon: "gd-bank",
          description: "Bank cash or spare actions so you don't lose properties when paying rent.",
        },
        {
          name: "No Deal! Counter",
          category: "Reaction",
          icon: "gd-nodeal",
          description: "Cancel any targeted Rent, steal, or Deal Breaker — even counter another No Deal!",
        },
        {
          name: "Deal Breaker & Rent",
          category: "Attacks",
          icon: "gd-dealbreaker",
          description: "Steal complete sets (Round 2+) or stack Double The Rent with Boutiques & Villas!",
        },
      ],
      faq: [
        {
          q: "Does moving a Wild cost 1 of my 3 plays?",
          a: "Never! Rearranging Wilds during your turn is completely free.",
        },
        {
          q: "Why is Deal Breaker disabled on Round 1?",
          a: "Our Turn-1 Guard ensures everyone gets a fair opening turn before full sets can be stolen.",
        },
      ],
      videoUrl: null,
    },
  },
  "chroma-flip": {
    slug: "chroma-flip",
    title: "One Card",
    icon: "game-chroma",
    accentBg: "from-rose-100/90 via-amber-50 to-sky-100/80",
    accentBorder: "border-[#C93B3B]/45",
    atAGlance: {
      players: "2–8 Players",
      duration: "4–10 min",
      category: "Card Party",
      difficulty: "Easy",
      winGoal:
        "Empty your hand first in Quick Single Round — or reach 150 points from rivals' remaining cards in Classic 150-Pt Match!",
      signatureTwist:
        "100% colorblind-safe symbols (◆ ● ▲ ★), server-enforced +12 max stacking, real Wild +4 Bluff Challenges, Smart Draw 1, and Arm CHROMA! / CATCH (+2)!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Match Color or Symbol",
        icon: "game-chroma",
        accent: "sage",
        summary:
          "Play any glowing card matching the center pile's **Color & Shape** (**◆ ● ▲ ★**), **Number/Action**, or drop a **Wild**!",
      },
      {
        step: 2,
        title: "Smart Draw & Stack (+12)",
        icon: "cf-stack",
        accent: "amber",
        summary:
          "Stuck? **Draw 1** — if playable, click **Play Drawn** or **Keep & Pass**! Stack **+2/+4** penalties cleanly capped at **+12**!",
      },
      {
        step: 3,
        title: "Bluff, CHROMA! & Catch",
        icon: "cf-megaphone",
        accent: "terracotta",
        summary:
          "Challenge opening **Wild +4** bluffs, **Arm CHROMA!** at 2 cards, and smash **CATCH! (+2)** on forgetful rivals!",
      },
    ],
    scoringPillars: [
      {
        label: "Quick or 150-Pt",
        value: "Empty Hand Wins",
        detail:
          "Quick Round wins on first empty hand; Classic 150 scores Number (face), Action (20), and Wild (50)!",
        icon: "trophy",
        tone: "sage",
      },
      {
        label: "Capped Stacking",
        value: "Max +12 Cards",
        detail:
          "Deflect +2 on +2 and +4 on +4 without ever spiraling into unfun +24 card traps!",
        icon: "cf-stack",
        tone: "amber",
      },
      {
        label: "Wild +4 Challenge",
        value: "Guilty +4 / Miss +6",
        detail:
          "Catch a rival playing Wild +4 while holding the active color — they draw 4 and you play!",
        icon: "cf-wild",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "When down to **2 cards**, tap **Arm CHROMA!** before playing so you shout CHROMA! automatically with zero lag!",
      },
      {
        kind: "do",
        text: "Watch rival card counts — if someone drops to **1 card** without shouting CHROMA!, smash **CATCH! (+2)** before the next play!",
      },
      {
        kind: "watch",
        text: "In **2-player** matches, **Reverse** acts canonically as a **Skip** so you immediately take another turn!",
      },
      {
        kind: "watch",
        text: "Enable **7-0 Chaos** in Host Settings for wild hand-swaps (**7**) and full-table hand rotations (**0**)!",
      },
    ],
    walkthroughDurationSec: 50,
    walkthroughChapters: [
      {
        id: "cf-ch-1",
        title: "Colorblind-Safe Suits & Direction",
        badge: "BASICS",
        startSec: 0,
        endSec: 10,
        caption:
          "Match ◆ Crimson, ● Cobalt, ▲ Emerald, or ★ Amber — or match the top number/action. Reverse flips the glowing direction ring!",
        narration:
          "Welcome to One Card! Match the center pile by color, shape, or value. Every suit carries a unique symbol for total clarity.",
      },
      {
        id: "cf-ch-2",
        title: "Smart Draw 1 & Stacking (+12 Cap)",
        badge: "STACK",
        startSec: 10,
        endSec: 20,
        caption:
          "Draw 1 playable card to play it instantly — and stack +2 on +2 or +4 on +4 cleanly capped at +12!",
        narration:
          "Can't match? Tap Draw 1 — if it fits, play it in one click! And deflect incoming draw penalties up to a balanced plus twelve cap.",
      },
      {
        id: "cf-ch-3",
        title: "Wild +4 Bluff & Challenge",
        badge: "BLUFF",
        startSec: 20,
        endSec: 30,
        caption:
          "Hit by an opening Wild +4? Accept (+4) or Challenge Bluff! Guilty bluffers draw 4 instead; innocent makes you draw 6!",
        narration:
          "Think a rival bluffed Wild Plus Four while holding the active color? Hit Challenge! Guilty bluffers draw four instead of you.",
      },
      {
        id: "cf-ch-4",
        title: "Arm CHROMA! & CATCH (+2)",
        badge: "SHOUT",
        startSec: 30,
        endSec: 40,
        caption:
          "Pre-arm CHROMA! at 2 cards or shout it at 1 card — catch anyone who forgets for an instant +2 penalty!",
        narration:
          "Before dropping to your last card, tap Arm Chroma so you shout automatically — and catch forgetful rivals for two penalty cards!",
      },
      {
        id: "cf-ch-5",
        title: "7-0 Chaos & 150-Pt Scoring",
        badge: "MODES",
        startSec: 40,
        endSec: 50,
        caption:
          "Toggle 7-0 Chaos to swap hands on 7 and rotate all hands on 0, in Quick Single Round or Classic 150-Point matches!",
        narration:
          "Spice up party tables with optional Seven Zero Chaos swaps and rotations, playing Quick rounds or Classic 150-point matches!",
      },
    ],
    shortClips: [
      {
        id: "cf-ch-2",
        title: "Capped +12 Draw Stacking",
        durationSec: 10,
        tag: "Stacking",
        icon: "cf-stack",
        explanation:
          "Stack +2 onto +2 and Wild +4 onto Wild +4 to deflect penalties down the table — strictly capped at +12 max!",
        proTip: "Holding a +2 in reserve is your best insurance policy against late-game stacks.",
      },
      {
        id: "cf-ch-3",
        title: "Wild +4 Bluff & Challenge",
        durationSec: 10,
        tag: "Bluffing",
        icon: "cf-wild",
        explanation:
          "The server privately checks whether the Wild +4 player held the previous active color — without leaking their hand!",
        proTip: "A rival with 5+ cards playing Wild +4 is very often bluffing — challenge boldly!",
      },
      {
        id: "cf-ch-4",
        title: "Arm CHROMA! & Catch Window",
        durationSec: 10,
        tag: "Endgame",
        icon: "cf-megaphone",
        explanation:
          "Pre-arm CHROMA! when holding 2 cards. If someone forgets to shout at 1 card, anyone can hit CATCH (+2) before the next card plays!",
        proTip: "Even bots occasionally forget CHROMA! — keep an eye on the orange CATCH banner!",
      },
      {
        id: "cf-ch-5",
        title: "2p Reverse = Skip & 7-0 Chaos",
        durationSec: 10,
        tag: "House Rules",
        icon: "cf-reverse",
        explanation:
          "In 2-player duels, Reverse skips your opponent immediately. In 7-0 mode, 7 swaps hands with any rival and 0 rotates all hands!",
        proTip: "In 7-0 Chaos, save a 7 to steal a 1-card hand right before your rival wins!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "chroma-flip",
      title: "One Card",
      summary:
        "Match colorblind-safe colors & symbols (◆ ● ▲ ★), stack +2/+4 capped at +12, challenge Wild +4 bluffs, toggle 7-0 Chaos, and shout CHROMA!",
      rulesMarkdown: `### Goal of the Game
- Empty your hand first in **Quick Single Round**, or reach **150 Points** across rounds!
### Core Rules
1. Match active **Color & Symbol (◆ ● ▲ ★)**, **Value**, or play **Wild / Wild +4**.
2. **Smart Draw 1:** Play a matching drawn card in 1 click or Keep & Pass.
3. **Stacking (+12 Max), Wild +4 Challenge, Arm CHROMA! & CATCH (+2).**`,
      cardReference: [
        {
          name: "4 Colorblind-Safe Suits",
          category: "0–9 Cards",
          icon: "game-chroma",
          description: "◆ Crimson, ● Cobalt, ▲ Emerald, ★ Amber — distinct shapes on every corner.",
        },
        {
          name: "+2 & Wild +4 Stacking",
          category: "Max +12",
          icon: "cf-stack",
          description: "Stack +2 on +2 and +4 on +4 up to a +12 cap.",
        },
        {
          name: "Wild +4 Bluff Challenge",
          category: "Mind Game",
          icon: "cf-wild",
          description: "Challenge opening Wild +4: guilty draws 4, innocent challenger draws 6!",
        },
        {
          name: "CHROMA! & CATCH (+2)",
          category: "Last Card",
          icon: "cf-megaphone",
          description: "Pre-arm at 2 cards or catch forgetful rivals for +2 cards!",
        },
      ],
      faq: [
        {
          q: "What does Reverse do with 2 players?",
          a: "In 2-player games, Reverse acts canonically as a Skip so you go right again!",
        },
        {
          q: "How high can draw stacks go?",
          a: "Stacking is strictly capped at +12 cards so matches stay fast and joyful.",
        },
      ],
      videoUrl: null,
    },
  },
  "sketch-relay": {
    slug: "sketch-relay",
    title: "Draw Chain",
    icon: "game-sketch",
    accentBg: "from-violet-100/90 via-oat-50 to-pink-100/80",
    accentBorder: "border-[#6E46A8]/45",
    atAGlance: {
      players: "2–8 Players",
      duration: "6–15 min",
      category: "Drawing Party",
      difficulty: "Easy",
      winGoal:
        "Create hilarious telephone chains, speed knock-offs, collaborative doodles, or looping flipbooks — then react & export Comic Strips in the Album Showcase!",
      signatureTwist:
        "Real Flood-Fill Bucket, Onion-Skin Flipbooks, Dynamic Timer, 5 always-visible modes, and hilarious Café Practice Bots that actually draw & guess!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Pick 1 of 5 Modes",
        icon: "game-sketch",
        accent: "sage",
        summary:
          "Choose **Classic Telephone**, **Speed Knock-Off**, **Sandwich**, **Finish the Doodle**, or **Flipbook Studio** — with live Estimated Duration!",
      },
      {
        step: 2,
        title: "Write, Paint & Guess",
        icon: "sr-bucket",
        accent: "amber",
        summary:
          "Use **Inspire Me** for prompts, then paint with **Pen (B)**, **Flood-Fill (G)**, **Shapes**, **Onion-Skin (H)** & **20-step Undo**. **DONE!** unlocks after 1 stroke!",
      },
      {
        step: 3,
        title: "Album Showcase & Strip",
        icon: "sr-album",
        accent: "terracotta",
        summary:
          "Step through every chain (or looping Flipbook!), spam **😂 🔥 🤯 🎨** reactions, win Superlatives & **Download Comic Strip PNG**!",
      },
    ],
    scoringPillars: [
      {
        label: "5 Studio Modes",
        value: "Telephone → Flipbook",
        detail:
          "Alternate prompts & art, redraw faster in Knock-Off, draw over locked starters, or animate frames!",
        icon: "sr-flipbook",
        tone: "sage",
      },
      {
        label: "Full Studio Canvas",
        value: "Flood-Fill + Hotkeys",
        detail:
          "Pen, Eraser, Flood-Fill Bucket, Line, Rect, Ellipse, Eyedropper, Onion-Skin, 18 colors + Recent row!",
        icon: "sr-bucket",
        tone: "amber",
      },
      {
        label: "Album Showcase",
        value: "Reactions + PNG",
        detail:
          "Synchronized reveal with emoji reactions, Fun Superlative Awards, and 1-click Comic Strip PNG!",
        icon: "sr-album",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Draw bold closed outlines first, then press **G** (**Flood-Fill Bucket**) to color huge areas in 1 click!",
      },
      {
        kind: "do",
        text: "Blank mind on a Write round? Tap **Inspire Me** for an instant cozy café prompt!",
      },
      {
        kind: "watch",
        text: "**DONE!** stays safely locked until you paint at least **1 stroke** so nobody accidentally submits an empty page!",
      },
      {
        kind: "watch",
        text: "In **Flipbook Studio** & **Finish the Doodle**, press **H** to toggle translucent **Onion-Skin** ghosting!",
      },
    ],
    walkthroughDurationSec: 50,
    walkthroughChapters: [
      {
        id: "sr-ch-1",
        title: "5 Always-Visible Studio Modes",
        badge: "MODES",
        startSec: 0,
        endSec: 10,
        caption:
          "Pick Telephone, Speed Knock-Off, Sandwich, Finish the Doodle, or Flipbook Studio — with clear subtitles & Estimated Duration!",
        narration:
          "Welcome to Draw Chain! Pick from five creative modes right in Studio Setup, with clear flow summaries and a Dynamic Timer option.",
      },
      {
        id: "sr-ch-2",
        title: "Prompts & Inspire Me Helper",
        badge: "WRITE",
        startSec: 10,
        endSec: 20,
        caption:
          "Write a funny phrase for the next artist to illustrate — or click Inspire Me for a quirky café prompt!",
        narration:
          "Start by writing a playful visual prompt — or tap Inspire Me for instant inspiration — then hit Done to pass your sketchbook along!",
      },
      {
        id: "sr-ch-3",
        title: "Spiral Sketchbook & Flood-Fill",
        badge: "DRAW",
        startSec: 20,
        endSec: 30,
        caption:
          "Paint with Pen (B), real Flood-Fill Bucket (G), Shapes, Eyedropper, 18 colors + Recent Colors & 20-step Undo/Redo!",
        narration:
          "Draw right on the spiral sketchbook using Pen, Shapes, Eraser, and a real Flood-Fill Bucket tool. Done unlocks after your first stroke!",
      },
      {
        id: "sr-ch-4",
        title: "Onion-Skin & Flipbook Animation",
        badge: "ANIMATE",
        startSec: 30,
        endSec: 40,
        caption:
          "In Flipbook Studio & Finish the Doodle, toggle Onion-Skin (H) to trace and evolve the previous artist's frame!",
        narration:
          "Turn on Onion-Skin ghosting in Flipbook Studio to animate frame by frame into a real looping group animation!",
      },
      {
        id: "sr-ch-5",
        title: "Album Showcase & Comic Strip PNG",
        badge: "SHOWCASE",
        startSec: 40,
        endSec: 50,
        caption:
          "Step through every chain together, fire 😂 🔥 🤯 🎨 reactions, crown Superlatives & export a 1-click Comic Strip PNG!",
        narration:
          "Laugh together during the Album Showcase! Drop live emoji reactions, celebrate Superlative Awards, and download your Comic Strip PNG!",
      },
    ],
    shortClips: [
      {
        id: "sr-ch-1",
        title: "Choosing From 5 Studio Modes",
        durationSec: 10,
        tag: "Modes",
        icon: "game-sketch",
        explanation:
          "Try Classic Telephone for prompt-draw-guess twists, Speed Knock-Off for frantic redraws, or Flipbook Studio for group animations!",
        proTip: "Turn on Dynamic Timer so the countdown waits calmly until the majority clicks DONE!",
      },
      {
        id: "sr-ch-3",
        title: "Flood-Fill Bucket & Shortcuts",
        durationSec: 10,
        tag: "Canvas",
        icon: "sr-bucket",
        explanation:
          "Every tool shows its label and hotkey: B Pen, E Eraser, G Fill Bucket, L Line, R Rect, O Ellipse, I Eyedropper, Ctrl+Z Undo.",
        proTip: "Works seamlessly with touch/stylus on phones and tablets with zero accidental page scrolling!",
      },
      {
        id: "sr-ch-4",
        title: "Onion-Skin Flipbook & Doodle Twists",
        durationSec: 10,
        tag: "Creative",
        icon: "sr-flipbook",
        explanation:
          "Onion-Skin overlays a faint ghost of the previous frame (H) so each player nudges the character forward smoothly!",
        proTip: "In Album Showcase, toggle Flipbook speed between 2, 4, and 6 FPS!",
      },
      {
        id: "sr-ch-5",
        title: "Album Showcase & Comic Strip PNG",
        durationSec: 10,
        tag: "Showcase",
        icon: "sr-album",
        explanation:
          "Host steps through each book (or toggles Auto-Advance) while everyone reacts with 😂 🔥 🤯 🎨 and downloads Comic Strip PNGs!",
        proTip: "Even solo with Café Bots, bots sketch charming vector cats, pizzas, rockets & dragons!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "sketch-relay",
      title: "Draw Chain",
      summary:
        "Choose from 5 creative drawing modes, paint with Flood-Fill & Onion-Skin, and laugh together through the synchronized Album Showcase!",
      rulesMarkdown: `### 5 Playable Studio Modes
1. **Classic Telephone:** Write → Draw → Guess → Draw!
2. **Speed Knock-Off:** Redraw faster and faster!
3. **Sandwich:** Write → Draw → Draw → Guess!
4. **Finish the Doodle:** Draw on top of locked starter lines!
5. **Flipbook Studio:** Collaborative Onion-Skin looping animations!`,
      cardReference: [
        {
          name: "Drawing Studio + Flood-Fill",
          category: "Canvas Tools",
          icon: "sr-bucket",
          description: "Pen (B), Eraser (E), Fill Bucket (G), Shapes (L/R/O), Eyedropper (I), 20-step Undo.",
        },
        {
          name: "Onion-Skin & Flipbooks",
          category: "Animation",
          icon: "sr-flipbook",
          description: "Ghost the previous frame (H) to build looping 2/4/6 FPS group animations!",
        },
        {
          name: "Dynamic Timer & Inspire Me",
          category: "Pacing",
          icon: "sr-brush",
          description: "Wait calmly until majority clicks DONE!, or tap Inspire Me for instant prompts.",
        },
        {
          name: "Album Showcase & PNG",
          category: "Finale",
          icon: "sr-album",
          description: "Live 😂 🔥 🤯 🎨 reactions, Fun Superlatives & 1-click Comic Strip download!",
        },
      ],
      faq: [
        {
          q: "Can I play Draw Chain with Practice Bots?",
          a: "Yes! Bots write prompts, draw 16 recognizable vector doodles, guess your sketches, and react in the Showcase!",
        },
        {
          q: "Why is DONE! locked until I draw?",
          a: "At least 1 stroke is required before clicking DONE! to prevent accidental blank submissions.",
        },
      ],
      videoUrl: null,
    },
  },
  "bistro-pass": {
    slug: "bistro-pass",
    title: "Chef Pass",
    icon: "game-bistro",
    accentBg: "from-orange-100/90 via-amber-50 to-rose-100/80",
    accentBorder: "border-[#C85A32]/45",
    atAGlance: {
      players: "2–8 Chefs (Co-op)",
      duration: "5–10 min",
      category: "Co-op Kitchen",
      difficulty: "Easy",
      winGoal:
        "Clear all 3 Dinner Service Waves (Appetizers → Main Courses → Grand Desserts) before losing all 5 shared Kitchen Hearts to earn 1–3 Michelin Café Stars!",
      signatureTwist:
        "Physical Family Style wooden tabletop! Flick ingredients Left ↔ Right off your table edges, Slash/Stir/Sizzle on the Prep Board, toggle Cozy Compass vs Chaos Rush, and team up with AI Sous-Chef Bots!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Flick Across the Table",
        icon: "bp-pass",
        accent: "sage",
        summary:
          "Ingredients sit loose on your wooden table! Grab & **flick Left (←) or Right (→)** off the table edges to slide items straight onto your neighbors' tables!",
      },
      {
        step: 2,
        title: "Prep Gestures & Plate",
        icon: "bp-prep",
        accent: "amber",
        summary:
          "Drag matching ingredients onto your **Ceramic Plate**! In Waves 2 & 3, drop raw amber items on the **Prep Board** (or tap) to **Slash, Stir, or Sizzle** first!",
      },
      {
        step: 3,
        title: "Compost & Save Hearts",
        icon: "bp-heart",
        accent: "terracotta",
        summary:
          "Keep fewer than **6 items on your table** by dragging clutter to the corner **Compost** bin — protect all **5 Kitchen Hearts** for **3 Michelin Stars**!",
      },
    ],
    scoringPillars: [
      {
        label: "3 Dinner Waves",
        value: "App → Main → Dessert",
        detail:
          "Complete team dish targets across 3 escalating waves with combo streaks!",
        icon: "bp-dish",
        tone: "sage",
      },
      {
        label: "Michelin Café Rating",
        value: "1–3 ★ Stars",
        detail:
          "5 Hearts = 3 Stars · 4 Hearts = 2 Stars · 1–3 Hearts = 1 Star!",
        icon: "bp-heart",
        tone: "amber",
      },
      {
        label: "MVP Chef Awards",
        value: "4 Team Titles",
        detail:
          "Top Plater, Relay Hero, Cleanest Counter & Prep Virtuoso celebrated at service end!",
        icon: "trophy",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Follow the **← / → Supply Compass** badges in Cozy Service to send ingredients down the shortest path around the ring!",
      },
      {
        kind: "do",
        text: "Tap any missing ingredient pill directly on your **Dish Ticket** to fire a live **Shout** above your chef!",
      },
      {
        kind: "watch",
        text: "Never leave your counter at **6/6 FULL** — incoming passes from neighbors bounce until you **Compost** or **Plate**!",
      },
      {
        kind: "watch",
        text: "In Waves 2 & 3, you can even **pre-Prep (Chop/Sear)** an ingredient before passing it to save a busy teammate time!",
      },
    ],
    walkthroughDurationSec: 50,
    walkthroughChapters: [
      {
        id: "bp-ch-1",
        title: "Circular Kitchen Ring & 5 Hearts",
        badge: "CO-OP",
        startSec: 0,
        endSec: 10,
        caption:
          "Every chef sits in a ring (Left ↔ You ↔ Right) with a timed Dish Ticket and 5 shared Kitchen Hearts across 3 Waves!",
        narration:
          "Welcome to Chef Pass! Sit in a circular kitchen with 2 to 8 chefs and clear three waves of timed dishes before losing your five shared hearts.",
      },
      {
        id: "bp-ch-2",
        title: "Pass Left (←) & Pass Right (→)",
        badge: "RELAY",
        startSec: 10,
        endSec: 20,
        caption:
          "Your Pantry Chute drops ingredients needed by OTHER chefs — follow the Supply Compass arrows to slide them Left or Right!",
        narration:
          "Your pantry drops ingredients for other chefs around the table. Tap Left or Right along the Supply Compass to relay them down the ring!",
      },
      {
        id: "bp-ch-3",
        title: "1-Tap Prep & Plating Dishes",
        badge: "COOK",
        startSec: 20,
        endSec: 30,
        caption:
          "Tap green Plate when a needed item arrives! In Waves 2 & 3, tap amber Prep (Chop/Sear) once before plating!",
        narration:
          "When your ingredient arrives, tap green Plate! Starting in Wave 2, give amber ingredients a quick one-tap Chop or Sear first.",
      },
      {
        id: "bp-ch-4",
        title: "Compost Clutter & Shout Pills",
        badge: "FLOW",
        startSec: 30,
        endSec: 40,
        caption:
          "A 6/6 full counter blocks incoming passes! Compost unneeded clutter quickly and tap Shout Pills to coordinate!",
        narration:
          "Keep your six-slot prep counter clear by composting clutter so passes never jam — and use one-click Shout Pills to call out requests!",
      },
      {
        id: "bp-ch-5",
        title: "Michelin Stars & MVP Awards",
        badge: "WIN",
        startSec: 40,
        endSec: 50,
        caption:
          "Clear Wave 3 Grand Desserts with Hearts intact to earn up to 3 Michelin Café Stars and fun Chef MVP titles!",
        narration:
          "Finish all three dinner waves together to earn up to three Michelin Café Stars plus Top Plater and Relay Hero MVP awards!",
      },
    ],
    shortClips: [
      {
        id: "bp-ch-2",
        title: "Supply Compass & Circular Relay",
        durationSec: 10,
        tag: "Relay",
        icon: "bp-pass",
        explanation:
          "In Cozy Service, every item needed by a teammate displays ← or → showing the shortest route around the ring!",
        proTip: "Switch to Chaos Rush in Host Settings to hide compass arrows for pure kitchen mayhem!",
      },
      {
        id: "bp-ch-3",
        title: "Wave 2–3 One-Tap Prep & Plate",
        durationSec: 10,
        tag: "Cooking",
        icon: "bp-prep",
        explanation:
          "Amber-badged ingredients require one quick tap to Chop or Sear before clicking Plate onto your Dish Ticket.",
        proTip: "Plating back-to-back dishes builds Combo Streaks across the whole kitchen!",
      },
      {
        id: "bp-ch-4",
        title: "Preventing 6/6 Counter Jams",
        durationSec: 10,
        tag: "Counters",
        icon: "game-bistro",
        explanation:
          "Each counter holds 6 items. If yours hits 6/6, neighbors cannot pass to you until you Plate, Pass, or Compost!",
        proTip: "Composting unneeded spares quickly keeps traffic flowing and earns Cleanest Counter MVP!",
      },
      {
        id: "bp-ch-5",
        title: "Michelin Rating & Sous-Chef Bots",
        durationSec: 10,
        tag: "Teamwork",
        icon: "bp-heart",
        explanation:
          "Anti-Softlock Pantry drops missing ingredients onto teammates' counters, and AI Sous-Chef Bots actively relay them right to you!",
        proTip: "Protect all 5 Hearts for the sparkling 3-Star Michelin Café rating!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "bistro-pass",
      title: "Chef Pass",
      summary:
        "Flick loose ingredients Left & Right across your shared wooden table, Slash/Stir/Sizzle on the Prep Board, drag onto your Ceramic Plate, and earn 3 Michelin Stars!",
      rulesMarkdown: `### Goal of the Game
- Cooperatively clear **3 Dinner Service Waves** before losing all **5 Shared Kitchen Hearts**!
### Core Family Style Tabletop Controls
1. **Drag to Plate / Prep Board:** Drag matching items onto your Ceramic Plate. In Waves 2 & 3, drop raw items on the **Prep Board** (or tap) to **Slash**, **Stir**, or **Sizzle** first!
2. **Flick Left (←) / Right (→):** Grab any ingredient on your wooden table and flick or drag it off the Left or Right edge to slide it to your neighbor!
3. **Compost:** Drag unneeded clutter into the bottom-right Compost crock to stay under 6/6 items (you can also switch between **Table** and **Tap** modes in the top bar anytime!).`,
      cardReference: [
        {
          name: "Timed Dish Tickets",
          category: "3 Waves",
          icon: "bp-dish",
          description: "Appetizers → Main Courses → Grand Desserts. Expired dishes cost 1 shared Heart!",
        },
        {
          name: "Circular Pass Lanes",
          category: "Supply Chain",
          icon: "bp-pass",
          description: "Slide items Left or Right around the ring using Supply Compass hints.",
        },
        {
          name: "1-Tap Prep (Chop/Sear)",
          category: "Waves 2–3",
          icon: "bp-prep",
          description: "Tap amber Prep once before plating — or pre-prep for teammates!",
        },
        {
          name: "Kitchen Hearts & Stars",
          category: "Co-op Rating",
          icon: "bp-heart",
          description: "Finish with 5/4/1+ Hearts for 3/2/1 Michelin Stars + MVP awards!",
        },
      ],
      faq: [
        {
          q: "What happens if my counter hits 6/6?",
          a: "Neighbors can't pass items to you until you Plate, Pass, or Compost at least 1 slot!",
        },
        {
          q: "Cozy Service vs Chaos Rush?",
          a: "Cozy turns ON Supply-Chain Compass arrows (←/→); Chaos disables them for frantic communication!",
        },
      ],
      videoUrl: null,
    },
  },
  "skillet-rush": {
    slug: "skillet-rush",
    title: "Cook Rush",
    icon: "game-skillet",
    accentBg: "from-orange-100/90 via-amber-50 to-red-100/80",
    accentBorder: "border-[#D94826]/45",
    atAGlance: {
      players: "2–4 Chefs (Co-op or 1v1 / 2v2 Versus)",
      duration: "2–3 min",
      category: "Co-op & Versus Kitchen",
      difficulty: "Easy",
      winGoal:
        "Cook, plate, and serve orders in procedurally randomized kitchens — beat path-normalized 1–3★ targets in Co-op Kitchen, or outscore your rival side in Mirrored Versus!",
      signatureTwist:
        "Every match rolls 1 of 6 spatial archetypes × 4 cuisines verified for fairness, opens with a 6s Blueprint Preview, triggers 1 Halfway Twist, and lets you Replay Same Kitchen (Seed Code) or roll a New Kitchen!",
    },
    turnSteps: [
      {
        step: 1,
        title: "Study 6s Blueprint & Dash",
        icon: "srush-dash",
        accent: "sage",
        summary:
          "Use the **6-second Blueprint Preview** to spot Crates, Boards, Stoves, Sink & Pass! Move smoothly with **WASD / Arrows** (or mobile joystick) and **Shift** to **Dash**!",
      },
      {
        step: 2,
        title: "Chop, Cook, Throw & Plate",
        icon: "srush-skillet",
        accent: "amber",
        summary:
          "**Space** grabs/drops/plates/serves; **E** chops, washes dirty plates, extinguishes fires, or **Throws** raw/chopped ingredients across counters and gaps!",
      },
      {
        step: 3,
        title: "Keep Tips, Wash & Stop Fires",
        icon: "srush-fire",
        accent: "terracotta",
        summary:
          "Serve the **leftmost order** first to climb to **×4 Tip Multiplier**, wash returning dirty plates at the Sink, and rescue bubbling pots before they ignite!",
      },
    ],
    scoringPillars: [
      {
        label: "Leftmost Tip Streak",
        value: "×1 → ×4 Tips",
        detail:
          "Serving the leftmost ticket climbs your Tip Streak for massive bonus points — VIP Golden Orders pay 2×!",
        icon: "srush-plate",
        tone: "sage",
      },
      {
        label: "Fair Path Normalization",
        value: "1–3 ★ Stars",
        detail:
          "Co-op Star thresholds scale mathematically from BFS walking distance so tight & spread layouts are equally fair!",
        icon: "game-skillet",
        tone: "amber",
      },
      {
        label: "Mirrored Versus",
        value: "Red vs Blue",
        detail:
          "Identical horizontally mirrored kitchens, shared order deck, auto-Bot balancing on 3p, and Replay Same Seed rematches!",
        icon: "trophy",
        tone: "terracotta",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "During the **6s Blueprint Preview**, split roles with teammates (or let your AI Sous-Chef wash & chop) before the whistle blows!",
      },
      {
        kind: "do",
        text: "Press **E** while holding a raw or chopped ingredient facing an open space to **Throw** it over center islands and straight onto cutting boards!",
      },
      {
        kind: "watch",
        text: "Pull cooked food out of simmering Pots, Pans, or Ovens before the red warning ring fills — if a fire starts, grab the **Fire Extinguisher** and hold **E**!",
      },
      {
        kind: "watch",
        text: "Watch the **Halfway Shift Twist** banner! Conveyors can reverse, VIP 2× orders arrive, or the Sliding Pass shifts lanes mid-match!",
      },
    ],
    walkthroughDurationSec: 50,
    walkthroughChapters: [
      {
        id: "srush-ch-1",
        title: "Fair Random Kitchens & 6s Blueprint",
        badge: "FAIR RNG",
        startSec: 0,
        endSec: 10,
        caption:
          "Every shift rolls 1 of 6 archetypes × 4 cuisines verified by BFS reachability, with a 6s labeled Blueprint Preview & Seed Code!",
        narration:
          "Welcome to Cook Rush! Every shift generates a fresh fair kitchen from six spatial archetypes and four cuisines, opening with a six-second Blueprint Preview.",
      },
      {
        id: "srush-ch-2",
        title: "Grab, Chop, Cook & Plate Loop",
        badge: "COOK",
        startSec: 10,
        endSec: 20,
        caption:
          "Move smoothly with WASD/Arrows + Shift Dash. Space grabs, plates, and serves; E chops on cutting boards and cooks on stoves!",
        narration:
          "Grab ingredients from crates with Space, chop on boards with E, cook in pots, pans, or ovens, then scoop onto a clean plate and deliver to the Serve Pass!",
      },
      {
        id: "srush-ch-3",
        title: "Throwing, Dirty Plates & Fires",
        badge: "ACTION",
        startSec: 20,
        endSec: 30,
        caption:
          "Throw raw or chopped items across counters with E! Wash returning dirty plates at the Sink and douse overcook fires with the Extinguisher!",
        narration:
          "Throw raw or chopped ingredients across islands using E, wash returning dirty plates at the sink, and extinguish burning pans before flames spread!",
      },
      {
        id: "srush-ch-4",
        title: "Leftmost Tip Streak & Halfway Twist",
        badge: "TWIST",
        startSec: 30,
        endSec: 40,
        caption:
          "Serve the leftmost ticket first to climb to ×4 Tips — and adapt when the Halfway Shift Twist triggers (VIP 2×, Conveyor Reverse, Dinner Rush, or Sliding Pass)!",
        narration:
          "Serve the leftmost order first to stack tips up to four times! At halfway, adapt to one fair shift twist like Conveyor Reverse or VIP Double Tip.",
      },
      {
        id: "srush-ch-5",
        title: "Co-op Stars, Mirrored Versus & Seed Rematch",
        badge: "MODES",
        startSec: 40,
        endSec: 50,
        caption:
          "Earn normalized 1–3★ in Co-op or battle side-by-side in Mirrored Versus — then Replay Same Kitchen (Seed Code) or roll a New Kitchen!",
        narration:
          "Chase fair path-normalized stars in Co-op or race rivals in identically Mirrored Versus kitchens — then replay the exact seed or roll a brand new layout!",
      },
    ],
    shortClips: [
      {
        id: "srush-ch-1",
        title: "6s Blueprint Preview & Fair Seeds",
        durationSec: 10,
        tag: "Fairness",
        icon: "game-skillet",
        explanation:
          "Every kitchen layout passes BFS reachability & path-length scoring, shows all station labels for 6 seconds, and displays a shareable Seed Code!",
        proTip: "Use Replay Same Kitchen on the Results screen to master a tricky seed and beat your old star score!",
      },
      {
        id: "srush-ch-2",
        title: "Space Grab/Plate & E Chop/Cook",
        durationSec: 10,
        tag: "Controls",
        icon: "srush-skillet",
        explanation:
          "The glowing golden floor tile always shows which station Space or E will target — press Shift to Dash across wide aisles!",
        proTip: "You can scoop finished food directly out of a Pot or Pan while holding a Clean Plate with Space!",
      },
      {
        id: "srush-ch-3",
        title: "Throwing, Sink Washing & Fires",
        durationSec: 10,
        tag: "Chaos",
        icon: "srush-fire",
        explanation:
          "Press E facing open space to throw raw/chopped ingredients over islands! Watch red overcook rings and wash returning dirty plates early.",
        proTip: "Never let all plates pile up dirty — one quick Sink wash keeps your whole brigade plating!",
      },
      {
        id: "srush-ch-5",
        title: "Mirrored Versus & Tip Streaks",
        durationSec: 10,
        tag: "Scoring",
        icon: "srush-plate",
        explanation:
          "In Mirrored Versus, Red & Blue teams get identical mirrored kitchens and synchronized orders. Leftmost orders climb ×1 → ×4 Tip Streaks!",
        proTip: "On 3-player Versus tables, an AI Sous-Chef automatically balances the 1-chef kitchen to 2v2!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "skillet-rush",
      title: "Cook Rush",
      summary:
        "Procedurally fair real-time cooking across 6 kitchen archetypes & 4 random cuisines! Play Co-op Star Shifts or Mirrored Versus (1v1 / 2v2) with throws, fires, dirty plates & halfway twists.",
      rulesMarkdown: `### Goal of the Game
- **Co-op Kitchen (1–4p + Bots):** Score points before the 2:00 or 3:00 shift ends to earn path-normalized **1–3 Stars**!
- **Mirrored Versus (1v1 / 2v2):** Outscore the rival team inside identically mirrored random kitchens sharing the exact same order queue!

### Controls & Full Kitchen Loop
1. **Move & Dash:** WASD / Arrows (or touch joystick) + **Shift** to Dash.
2. **Space (Grab / Plate / Serve):** Pick up or drop ingredients, plates, pots, pans, and extinguisher; assemble plates and deliver to the Serve Pass!
3. **E (Chop / Wash / Extinguish / Throw):** Chop on cutting boards, wash dirty plates at the Sink, spray burning fires, or **Throw** raw/chopped items across islands!`,
      cardReference: [
        {
          name: "6 Kitchen Archetypes & Seed",
          category: "Fair RNG",
          icon: "game-skillet",
          description:
            "Central Island, Pass-Through, Twin Wings, Conveyor Hall, Split Counter & Corner Flow — every seed BFS-validated!",
        },
        {
          name: "4 Random Cuisine Packs",
          category: "Menus",
          icon: "srush-skillet",
          description:
            "Café Burgers, Hearth Soups, Sushi Bar, and Bistro Pasta & Pizza — fresh recipes each shift!",
        },
        {
          name: "Dirty Plates & Overcook Fires",
          category: "Hazards",
          icon: "srush-fire",
          description:
            "Served plates return dirty — wash them at the Sink! Rescue sizzling cookware before flames ignite!",
        },
        {
          name: "Dash, Throw & Tip Streaks",
          category: "Speed Tech",
          icon: "srush-dash",
          description:
            "Shift-Dash past bottlenecks, E-Throw ingredients over counters, and serve leftmost orders for ×4 Tips!",
        },
      ],
      faq: [
        {
          q: "How are random kitchens kept fair for everyone?",
          a: "In Co-op, Star thresholds scale automatically using BFS walking distances between key stations. In Mirrored Versus, both teams get mathematically mirrored kitchens and identical order decks!",
        },
        {
          q: "Can we rematch the exact same random kitchen?",
          a: "Yes! Results show both Replay Same Kitchen (keeping your Seed Code) and New Random Kitchen buttons.",
        },
      ],
      videoUrl: null,
    },
  },
  "crowd-hunt": {
    slug: "crowd-hunt",
    title: "Crowd Hunt",
    icon: "game-crowd",
    accentBg: "from-sky-100/90 via-teal-50 to-amber-100/80",
    accentBorder: "border-[#264E68]/45",
    atAGlance: {
      players: "2–16 Players (1–4 Seekers)",
      duration: "5–8 min",
      category: "Hide & Seek Party",
      difficulty: "Easy",
      winGoal:
        "Across 3 rotating rounds and venues, blend into 18–38 NPCs and finish 3 secret room tasks (or outlast the clock) as a Hider — or patrol as a Seeker with Café Callout and 6–7 personal Hearts to jail every Hider!",
      signatureTwist:
        "Scales 2–16 players (1–4 Seekers with individual Hearts), Café Callout emote freeze test, permanent ✓ Cleared innocent NPCs, room-level Task & Final 30s Last Call clues, sprint dust trails, and locked Jail cells!",
    },
    turnSteps: [
      {
        step: 1,
        title: "7s Head Start & Disguise",
        icon: "game-masque",
        accent: "sage",
        summary:
          "Hiders spawn scattered across rooms sharing random guest outfits with **18–38 NPCs** and get **7 seconds** to blend in while **1–4 Seekers** wait in the Guard Post!",
      },
      {
        step: 2,
        title: "Blend In, Callout & Room Clues",
        icon: "game-crowd",
        accent: "amber",
        summary:
          "**Hiders** walk at NPC speed and hold **E** for **4s** on **3 secret room tasks** (finishing one rings a room-level clue!). **Seekers** press **Q** for **Café Callout** — freezing nearby NPCs to emote while Hiders inside the ring have **2.2s** to match the shuffled emote or bolt!",
      },
      {
        step: 3,
        title: "Personal Hearts, ✓ Cleared & Jail",
        icon: "bp-heart",
        accent: "terracotta",
        summary:
          "Caught Hiders warp to **Jail** and reward that Seeker **+20s** and **+1 ♥**! Wrong NPC grabs cost **only that Seeker 1 ♥** and permanently mark the NPC **✓ Cleared**. Hit 0 ♥ to go **Off-Duty** while surviving Seekers clutch!",
      },
    ],
    scoringPillars: [
      {
        label: "Capture Bonus",
        value: "+120 pts · +20s · +1♥",
        detail: "Seekers score +120, +20s hunt time, and +1 restored Heart per jailed Hider, plus +100 Clean Sweep and +20 per unused Heart!",
        icon: "game-crowd",
        tone: "terracotta",
      },
      {
        label: "Hider Tasks & Survival",
        value: "+45/task · +150",
        detail: "Hiders score +45 per completed 4s room task, +1 pt/s free, and +150 Escape Bonus — finishing all living tasks wins early!",
        icon: "game-masque",
        tone: "sage",
      },
      {
        label: "Scales 2–16 Players",
        value: "3 Map Sizes",
        detail: "Auto-scales Cozy (3 rooms, 2–4p), Standard (4 rooms, 5–8p), and Grand (6 rooms, 9–16p) with 1–4 Seekers & 18–38 NPCs!",
        icon: "game-trails",
        tone: "amber",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Follow your private gold beacons to finish **3 room tasks** (4s each — progress is saved if you step away!). Watch out: finishing a task rings a **room-level clue** so stroll out smoothly!",
      },
      {
        kind: "watch",
        text: "When a Seeker triggers **Café Callout (Q)** nearby, tap the matching emote in the **shuffled 4-button pop-up** within **2.2s** — picking the wrong emote pops **💦** and starts a chase!",
      },
      {
        kind: "do",
        text: "As a Seeker, follow **sprint dust trails**, **Task/Last Call room clues**, and use **Café Callout (Q)** in crowded rooms to flush out nervous Hiders!",
      },
      {
        kind: "watch",
        text: "Each Seeker owns **6–7 personal Hearts** (not shared!). Wrong NPC grabs permanently mark that guest **✓ Cleared** so no Seeker ever wastes two Hearts on the same NPC.",
      },
      {
        kind: "do",
        text: "Don't camp within 3 tiles for **20s** with unfinished tasks — fidgeting emits a room clue! And in the **Final 30s (Last Call)**, a random free Hider's room pings every 10s!",
      },
    ],
    walkthroughDurationSec: 40,
    walkthroughChapters: [
      {
        id: "ch-ch-1",
        title: "Random Disguises & 7s Head Start",
        badge: "DISGUISE",
        startSec: 0,
        endSec: 10,
        caption: "Hiders share random guest outfits with 35+ NPCs and get 7 seconds to blend into rooms!",
        narration:
          "Welcome to Crowd Hunt! Every round disguises Hiders in random outfits shared by dozens of café NPCs. Take seven seconds to stroll into a room and blend in before the Guard Post opens.",
      },
      {
        id: "ch-ch-2",
        title: "Secret Tasks & Anti-Camp Tells",
        badge: "TASKS",
        startSec: 10,
        endSec: 20,
        caption: "Follow private gold beacons to finish 3 room tasks (2.4s each) — camping 32s triggers *ahem* tells!",
        narration:
          "Every Hider gets three private room tasks shown only on their screen. Press E on a glowing beacon to sit, sip, browse, or wave for two point four seconds just like an NPC. Don't camp in one spot too long or you'll fidget and give yourself away!",
      },
      {
        id: "ch-ch-3",
        title: "5 Shared Strikes, Jail & +20s Bonus",
        badge: "JAIL",
        startSec: 20,
        endSec: 30,
        caption: "Real captures warp Hiders to Jail and add +20s! Wrong NPC grabs burn 1 of 5 shared Strikes!",
        narration:
          "Seekers press Space or click a nearby guest to arrest them. Every real Hider captured goes straight to Jail and adds twenty bonus seconds to the hunt timer, while grabbing an innocent NPC burns one of five shared strikes.",
      },
      {
        id: "ch-ch-4",
        title: "3 Rotating Rounds & 4 Venues",
        badge: "ROTATE",
        startSec: 30,
        endSec: 40,
        caption: "Rotate Seekers and switch maps across Grand Bistro, Library, Night Market & Art Gallery!",
        narration:
          "Play three rotating rounds across four multi-room partitioned venues — with two Seekers teaming up in six-to-eight player matches!",
      },
    ],
    shortClips: [
      {
        id: "ch-ch-1",
        title: "Shared Disguises & 7s Head Start",
        durationSec: 10,
        tag: "Hiders",
        icon: "game-masque",
        explanation: "Every Hider matches a random 8-outfit guest pool shared by 34–38 NPCs, keeping identities secret!",
        proTip: "Only YOU see the subtle green ring at your feet — never lose yourself in the crowd!",
      },
      {
        id: "ch-ch-2",
        title: "3 Private Tasks & Anti-Camp Tells",
        durationSec: 10,
        tag: "Tasks",
        icon: "game-trails",
        explanation: "Hiders get 3 cross-room tasks visible ONLY on their own screen. Completing all living Hiders' tasks wins the round early, while camping 32s triggers *ahem* tells!",
        proTip: "NPCs perform the exact same coffee, book, chair, and wave activities at task spots — time your task with nearby guests!",
      },
      {
        id: "ch-ch-3",
        title: "5 Shared Strikes & +20s Capture Bonus",
        durationSec: 10,
        tag: "Seekers",
        icon: "game-crowd",
        explanation: "Each real Hider capture jails them and adds +20s to the hunt timer! Wrong grabs on NPCs add no time and burn 1 of 5 shared Strikes.",
        proTip: "Watch the team Tasks counter up top and patrol busy activity spots to catch Hiders working!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "crowd-hunt",
      title: "Crowd Hunt",
      summary:
        "Top-down hide & seek in 4 partitioned venues packed with 35+ NPCs! Finish 3 secret room tasks or survive the clock as a Hider — or patrol as a Seeker with 5 Strikes and +20s per real capture!",
      rulesMarkdown: `### Goal of the Game
- **Hiders:** Blend into 35+ NPCs using matching walk speed & room activities (*Sit*, *Sip*, *Browse*, *Wave*) while completing **3 private cross-room tasks** (+45 pts each, 2.4s hold). Win if every free Hider finishes their tasks, at least one Hider survives the 135s clock, or Seekers hit 0 Strikes!
- **Anti-Camp Tell:** Lingering in the same room for **32s** with tasks left pops subtle ***ahem*** / ***checks watch*** / ***fidgets*** speech bubbles until you switch rooms or progress a task.
- **Seekers (1 for 2–5p · 2 for 6–8p):** Spot real players by behavior alone and Capture them straight into the **Jail Cell**. Every real capture awards **+20s bonus hunt time**, while false arrests on innocent NPCs cost **1 of 5 shared Strikes**!`,
      cardReference: [
        {
          name: "3 Private Room Tasks",
          category: "Hider Goal",
          icon: "game-trails",
          description: "Private glowing beacons & edge arrow across 3 rooms (2.4s hold, +45 pts). All living tasks done = instant Hider win!",
        },
        {
          name: "Shared Guest Pool",
          category: "Disguise",
          icon: "vm-mask",
          description: "Random outfits shared across Hiders & 34–38 NPCs — NPCs do the exact same room activities.",
        },
        {
          name: "5 Strikes & +20s Bonus",
          category: "Seeker Stakes",
          icon: "bp-heart",
          description: "Real captures add +20s to the hunt timer; wrong NPC arrests cost 1 Strike with no time bonus!",
        },
        {
          name: "Locked Jail Cell",
          category: "Capture",
          icon: "game-crowd",
          description: "Jailed Hiders stay behind bars until round end and can use Watch Cam!",
        },
      ],
      faq: [
        {
          q: "Can Seekers see my Hider task beacons?",
          a: "Never! Task spots, floor beacons, and the edge pointer are strictly private to each Hider — Seekers only see the aggregate team Tasks X/Y counter.",
        },
        {
          q: "What happens if a Hider camps in one corner all round?",
          a: "After 32 seconds without changing rooms or progressing a task (while tasks remain), subtle *ahem*, *checks watch*, or *fidgets* speech bubbles appear every 12 seconds.",
        },
        {
          q: "How do Seekers gain extra hunt time?",
          a: "The default hunt timer is 135 seconds (configurable to 120s / 135s / 150s), and every real Hider captured during the hunt adds +20s!",
        },
        {
          q: "How do Seekers scale with player count?",
          a: "Matches with 2–5 players have 1 Seeker; matches with 6–8 players have 2 Seekers, rotating every round!",
        },
        {
          q: "Can jailed Hiders still watch the game?",
          a: "Yes! Jailed Hiders can walk inside the cell, drop emotes, or toggle Watch Cam to follow Seekers or the full map.",
        },
      ],
      videoUrl: null,
    },
  },
  "night-trial": {
    slug: "night-trial",
    title: "Night Trial",
    icon: "game-night",
    accentBg: "from-indigo-100/90 via-slate-100 to-amber-100/80",
    accentBorder: "border-[#2A3363]/45",
    atAGlance: {
      players: "5–16 Players (Bots Fill Seats)",
      duration: "8–15 min",
      category: "Social Deduction",
      difficulty: "Medium",
      winGoal:
        "The Town must eliminate the Syndicate and the Lone Wolf. The Syndicate wants control of the vote. The Lone Wolf hunts both sides, while the Trickster wants to be exiled.",
      signatureTwist:
        "Everyone has a secret role. The Casebook you leave behind becomes public when you fall. Will it give the Town a lead or send them after the wrong player?",
    },
    turnSteps: [
      {
        step: 1,
        title: "Choose a night action",
        icon: "game-night",
        accent: "sage",
        summary:
          "Check your role before choosing a target. **Inspectors** look for suspicious players, **Healers** protect them, and the **Syndicate** plans a strike in private. Some roles act only during the day.",
      },
      {
        step: 2,
        title: "Read the Morning Gazette",
        icon: "lw-spyglass",
        accent: "amber",
        summary:
          "Open a fallen player’s Casebook to read their notes. Add your own findings under **Clues to add**, or use **Build a role claim** to draft a bluff. **Preview post** shows what the Square will see.",
      },
      {
        step: 3,
        title: "Accuse, Defend & Cast the Verdict",
        icon: "vm-magistrate",
        accent: "terracotta",
        summary:
          "Accuse a suspect and listen to their defense. Vote **Guilty**, **Innocent** or **Abstain**. A revealed Mayor has three votes. A Trickster wins if the Square votes to exile them.",
      },
    ],
    scoringPillars: [
      {
        label: "12 roles",
        value: "Town, Syndicate & neutrals",
        detail:
          "Classic Trial starts at five players. Chaos Square adds a Lone Wolf from six players. Check Roles to see the exact mix at your table.",
        icon: "game-night",
        tone: "terracotta",
      },
      {
        label: "Casebooks",
        value: "Notes and claims",
        detail:
          "Save up to 12 entries and a final note. Share up to five recent entries with the Square, including the final note if you wrote one.",
        icon: "lw-spyglass",
        tone: "amber",
      },
      {
        label: "Ghost Lounge Bets",
        value: "+10 pts / Correct Bet",
        detail:
          "After elimination, talk to other ghosts and bet on up to two living players you suspect belong to the Syndicate or are the Lone Wolf.",
        icon: "trophy",
        tone: "sage",
      },
    ],
    firstMatchTips: [
      {
        kind: "do",
        text: "Write down who you checked and on which night. If you fall, others can pick up your investigation.",
      },
      {
        kind: "do",
        text: "An innocent result can hide the **Boss**. A suspicious result can come from the **Framer**. Compare notes before accusing anyone.",
      },
      {
        kind: "watch",
        text: "The **Trickster** wants a guilty verdict. After exile, they can haunt someone who voted Guilty.",
      },
      {
        kind: "do",
        text: "Planning a bluff? Use **Build a role claim** in the Casebook and check the names and dates before you save it.",
      },
      {
        kind: "watch",
        text: "If the **Warden** banishes a Town member, they lose the power to banish for the rest of the match.",
      },
    ],
    walkthroughDurationSec: 44,
    walkthroughChapters: [
      {
        id: "nt-ch-1",
        title: "Know your role",
        badge: "ROLES",
        startSec: 0,
        endSec: 11,
        caption: "Check your role and your goal before the first night.",
        narration:
          "Your role tells you how to win. An Inspector works for the Town. A Framer protects the Syndicate. A Trickster wants the Town to vote them out.",
      },
      {
        id: "nt-ch-2",
        title: "Choose a target",
        badge: "NIGHT",
        startSec: 11,
        endSec: 22,
        caption: "Only players you can target have action buttons.",
        narration:
          "As the Inspector, select a player to check tonight. You can change your mind before dawn. If the Warden detains you, open the Lantern Cell in Chat to explain yourself.",
      },
      {
        id: "nt-ch-3",
        title: "Record a clue",
        badge: "CLUES",
        startSec: 22,
        endSec: 33,
        caption: "Keep a record of who you investigated and when.",
        narration:
          "At dawn, check the Morning Gazette. Save your findings in your Casebook. Preview a post before sharing it with the Square. If you fall, all your saved notes become public.",
      },
      {
        id: "nt-ch-4",
        title: "Vote on the verdict",
        badge: "TRIAL",
        startSec: 33,
        endSec: 44,
        caption: "Listen to the accused before you vote.",
        narration:
          "Choose Guilty to exile the accused, Innocent to spare them, or Abstain to sit out. Watch for the Trickster, who wins if exiled and can haunt a guilty voter.",
      },
    ],
    shortClips: [
      {
        id: "nt-ch-1",
        title: "12 secret roles",
        durationSec: 11,
        tag: "Roles",
        icon: "game-night",
        explanation:
          "7 Townfolk (Inspector, Tracker, Healer, Bodyguard, Warden, Distractor, Mayor), 3 Syndicate (Boss, Enforcer, Framer), plus Trickster & Lone Wolf!",
        proTip: "Boss & Lone Wolf have Basic Defense against standard strikes — only Trial Exile, Warden Banish, Bodyguard counter, or Trickster Haunt pierce it!",
      },
      {
        id: "nt-ch-3",
        title: "Keeping a Casebook",
        durationSec: 11,
        tag: "Casebook",
        icon: "lw-spyglass",
        explanation:
          "Add a clue or draft a role claim. Use Preview post to check the excerpt before sharing it in Square Chat.",
        proTip: "Save your notes before dawn. The Town can read them after you fall.",
      },
      {
        id: "nt-ch-4",
        title: "Trial Stand & Trickster Haunt",
        durationSec: 11,
        tag: "Trials",
        icon: "vm-magistrate",
        explanation:
          "Majority accusations trigger a 20s Defense followed by Guilty/Innocent/Abstain votes. Exiling a Trickster lets them haunt 1 Guilty voter!",
        proTip: "Vote Abstain if you suspect a Trickster — only Guilty voters can be haunted!",
      },
    ],
    fallbackTutorial: {
      gameSlug: "night-trial",
      title: "Night Trial",
      summary:
        "Investigate the Square by night, compare notes at dawn and put a suspect on trial. Your secret role determines who you can trust.",
      rulesMarkdown: `### Goal of the Game
- **Townfolk (7 Roles):** Unmask and eliminate every Shadow Syndicate member and any Lone Wolf before they outnumber the Town.
- **Shadow Syndicate (3 Roles):** Coordinate in secret Night Chat, plant fake alibis, and take control of the vote once the Lone Wolf is gone. A revealed Mayor, an armed Warden or a Bodyguard can prevent a win at equal numbers.
- **Neutrals (2 Roles):** **Trickster** wins the instant they are exiled on Trial (and haunts 1 Guilty voter!). **Lone Wolf** (Chaos Square, 6–16 players) wins when nobody can stop them.

### Night → Dawn → Discussion → Trial Loop
1. **Night Falls:** Choose your secret target in the Town Square. Actions resolve in strict priority: *Warden Jail → Distractor → Framer → Healer & Bodyguard → Syndicate & Lone Wolf → Inspector & Tracker*.
2. **Morning Gazette:** Fallen players reveal their **Role** and **Public Casebook**.
3. **Discussion & Voting:** Share clues or post your Casebook in Square Chat, then vote a suspect onto the **Trial Stand**.
4. **Defense & Judgement:** Hear the accused's 20s defense, then vote **Guilty**, **Innocent**, or **Abstain**!`,
      cardReference: Object.values(NIGHT_TRIAL_ROLES).map((role) => ({
        name: role.name,
        category: role.shortTag,
        icon: role.id,
        description: roleBrief[role.id],
      })),
      faq: [
        {
          q: "How many players can play Night Trial?",
          a: "Five to sixteen. Choose a table with enough seats for everyone. You can add bots to reach the minimum.",
        },
        {
          q: "What is the difference between Classic Trial and Chaos Square?",
          a: "Classic Trial starts at five players. Chaos Square adds a Lone Wolf from six. The Trickster joins Classic at seven and Chaos at eight.",
        },
        {
          q: "Can other players see my Syndicate or Warden Lantern Cell chat?",
          a: "Syndicate chat is for the team at night. Only the prisoner and Warden can read the Lantern Cell chat. The prisoner sees the name Warden.",
        },
        {
          q: "Does Night Trial work with Living Room TV Cast?",
          a: "Yes. The TV shows the Square and public chat. Use Peek on your TV Pad to see your role and take actions. Hide it before passing your phone.",
        },
        {
          q: "What do I do if I'm eliminated early?",
          a: "Your saved Casebook becomes public. Chat with other ghosts and bet on up to two living players. Each Syndicate member or Lone Wolf you identify earns you 10 points.",
        },
      ],
      videoUrl: null,
    },
  },
};

export function getOnboardingCurriculum(slug: string): GameOnboardingCurriculum {
  if (slug === "hearthvale") return GAME_ONBOARDING.hearthvale;
  if (slug === "velvet-masque") return GAME_ONBOARDING["velvet-masque"];
  if (slug === "sunstone-guild") return GAME_ONBOARDING["sunstone-guild"];
  if (slug === "harborreach") return GAME_ONBOARDING.harborreach;
  if (slug === "dawnspire") return GAME_ONBOARDING.dawnspire;
  if (slug === "lantern-watch") return GAME_ONBOARDING["lantern-watch"];
  if (slug === "grand-promenade") return GAME_ONBOARDING["grand-promenade"];
  if (slug === "gilded-deeds") return GAME_ONBOARDING["gilded-deeds"];
  if (slug === "chroma-flip") return GAME_ONBOARDING["chroma-flip"];
  if (slug === "sketch-relay") return GAME_ONBOARDING["sketch-relay"];
  if (slug === "bistro-pass") return GAME_ONBOARDING["bistro-pass"];
  if (slug === "skillet-rush") return GAME_ONBOARDING["skillet-rush"];
  if (slug === "crowd-hunt") return GAME_ONBOARDING["crowd-hunt"];
  if (slug === "night-trial") return GAME_ONBOARDING["night-trial"];
  return GAME_ONBOARDING["treasure-trails"];
}
