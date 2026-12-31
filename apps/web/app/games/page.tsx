import { RoleSeal } from "@/components/NightTrialArt";
import React from "react";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { BookOpen, Compass, Crown, Map } from "lucide-react";
import { GameIcon } from "@/components/GameIcons";
import { GameShelf } from "@/components/GameShelf";

export const metadata = {
  title: "Game Collection & Rules — TableFolk",
  description:
    "Explore all 15 playable TableFolk games — including Night Trial, Crowd Hunt, Cook Rush, Chef Pass, Draw Chain, One Card, Deal Steal, Rent King, Spy Vote, Wonder Draft, Hex Island, Gem Craft, Mask Swap, Tile Town, and Gold Mole inside Sunlit Oak Café.",
};

export default function GamesCataloguePage() {
  return (
    <div className="site">
      <SiteHeader page="games" />
      <main>
        <GameShelf highlights={{
          "night-trial": (
            <div className="mt-3">
              <h3 className="font-display text-base font-bold text-espresso">Whose story do you believe?</h3>
              <div className="nt-highlights">
                <RoleSeal role="inspector" />
                <p><strong>Classic Trial · 5–16 players</strong><br />
                  Investigate as the Town or cover your tracks as the Syndicate. Keep a Casebook so
                  others can follow your clues if you fall.</p>
                <RoleSeal role="lone_wolf" />
                <p><strong>Chaos Square · 6–16 players</strong><br />
                  A Lone Wolf hunts both sides. Listen to the defense and decide whether to exile the accused.</p>
              </div>
            </div>
          ),
          "crowd-hunt": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#264E68]" /> Top-Down Crowd Hide &amp; Seek
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>4 Illustrated Partitioned Venues (2–16 Players, Auto-Scaled Maps):</strong>{" "}
                  Rotate across <em>Grand Bistro &amp; Patio</em>, <em>Sunlit Library</em>,{" "}
                  <em>Night Market Plaza</em>, and <em>Botanical Art Gallery</em> — auto-scaling{" "}
                  <strong>map size</strong> (Cozy 3-Room for 2–4p, Standard 4-Room for 5–8p, Grand
                  6-Room 36×22 for 9–16p), <strong>1–4 Seekers</strong>, and{" "}
                  <strong>18–38 NPCs</strong>!
                </li>
                <li>
                  <strong>Café Callout &amp; Room Clues:</strong> Seekers trigger{" "}
                  <strong>Café Callout</strong> to freeze nearby NPCs and force Hiders to match a
                  shuffled 4-emote prompt in 2.2s, while task completions, sprint dust trails, and
                  Final 30s Last Call drop room-level clues!
                </li>
                <li>
                  <strong>Individual Seeker Hearts &amp; ✓ Cleared NPCs:</strong> Each Seeker gets{" "}
                  <strong>6–7 personal Hearts</strong> (+1♥ &amp; +20s per real capture; wrong NPC
                  grabs permanently clear that guest with ✓ — hit 0♥ to go Off-Duty while teammates
                  clutch!).
                </li>
              </ul>
            </div>
            </>
          ),
          "skillet-rush": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#D94826]" /> Procedurally Fair Random Kitchens
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>6 Archetypes × 4 Random Cuisines:</strong> Every shift rolls a fresh
                  validated kitchen (Burgers, Soups, Sushi, or Pasta &amp; Pizza) with a{" "}
                  <strong>6-second Blueprint Preview</strong> and shareable <strong>Seed Code</strong>!
                </li>
                <li>
                  <strong>Full Classic Cooking Loop:</strong> Smooth 2D movement + Dash, Grab →
                  Chop → Cook → Plate → Serve, Dirty Plate Sink Washing, Overcook Fires +
                  Extinguisher, and raw/chopped ingredient Throwing!
                </li>
                <li>
                  <strong>Halfway Mid-Match Twist:</strong> At the midpoint, a fair shift twist
                  fires — Conveyor Reversal, Dinner Rush, VIP Double Tip, or Sliding Pass!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Co-op Stars &amp; Mirrored Versus
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Path-Normalized Co-op Stars:</strong> Star targets scale mathematically
                  from the kitchen&apos;s measured walking distance so every seed is fair!
                </li>
                <li>
                  <strong>Mirrored Versus (1v1 / 2v2):</strong> Side-by-side identically mirrored
                  kitchens with synchronized order queues, Replay Same Kitchen vs New Random
                  Kitchen rematches, and smart AI Sous-Chef Bots!
                </li>
              </ul>
            </div>
            </>
          ),
          "bistro-pass": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#C85A32]" /> Circular Kitchen Supply Chain
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Pass Left &amp; Right Around the Ring:</strong> Your chute mostly drops
                  ingredients for OTHER chefs — slide items clockwise or counter-clockwise before
                  your 6-slot counter hits FULL!
                </li>
                <li>
                  <strong>3 Dinner Service Waves:</strong> Appetizers, Main Courses with 1-tap
                  Chop/Sear Prep, and Grand Dessert Rush with 5 shared Kitchen Hearts!
                </li>
                <li>
                  <strong>Zero-Softlock Co-op Polish:</strong> Toggleable Supply-Chain Compass
                  (Cozy vs Chaos), 1-click Shout Pills, Anti-Softlock Pantry Spawner &amp; helpful
                  AI Sous-Chef Bots!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Michelin Stars &amp; MVP Awards
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>1–3 Michelin Café Stars:</strong> Finish all 3 waves with Hearts to spare
                  to earn a coveted 3-Star rating!
                </li>
                <li>
                  <strong>End-of-Service MVPs:</strong> Celebrate Top Plater, Relay Hero, Cleanest
                  Counter, and Prep Virtuoso across 2–8 players!
                </li>
              </ul>
            </div>
            </>
          ),
          "sketch-relay": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#6E46A8]" /> 5 Studio Modes &amp; Real Tools
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>5 Curated Modes:</strong> Classic Telephone, Speed Knock-Off, Sandwich,
                  Finish the Doodle (copy-forward), and Flipbook Studio (looping animations)!
                </li>
                <li>
                  <strong>Accessible Drawing Studio:</strong> Pen, Eraser, real Flood-Fill Bucket,
                  Shapes, Eyedropper, Onion-Skin ghosting, 20-step Undo/Redo, and touch support!
                </li>
                <li>
                  <strong>Dynamic Timer &amp; Practice Bots:</strong> Countdown sprints only once
                  the majority clicks DONE — and Café Bots sketch recognizable doodles for solo play!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Album Showcase &amp; Exports
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Synchronized Reveal + Reactions:</strong> Step through chains or looping
                  Flipbooks together with 😂 🔥 🤯 🎨 reactions &amp; Superlative Awards!
                </li>
                <li>
                  <strong>1-Click Comic Strip PNG:</strong> Download any hilarious sketchbook chain
                  right after the show!
                </li>
              </ul>
            </div>
            </>
          ),
          "chroma-flip": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#C93B3B]" /> Upgraded Color &amp; Action Rules
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>100% Colorblind-Safe 108-Card Deck:</strong> Four bold suits paired with
                  corner shapes (◆ Crimson, ● Cobalt, ▲ Emerald, ★ Amber) plus Wild &amp; Wild +4!
                </li>
                <li>
                  <strong>Capped +12 Stacking &amp; Smart Draw:</strong> Stack +2 on +2 and +4 on
                  +4 cleanly capped at +12, with 1-click Play Drawn or Keep &amp; Pass!
                </li>
                <li>
                  <strong>2p Reverse = Skip &amp; Optional 7-0 Chaos:</strong> Canonical 1v1
                  Reverse plus toggleable 7 hand-swap &amp; 0 full-table rotation!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Bluffs, CHROMA! &amp; Modes
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Wild +4 Bluff Challenges:</strong> Challenge an opening Wild +4 — guilty
                  bluffers draw 4 instead, innocent challengers draw 6!
                </li>
                <li>
                  <strong>Pre-Arm CHROMA! &amp; CATCH (+2):</strong> Arm CHROMA at 2 cards or catch
                  forgetful rivals before the next play in Quick Round or Classic 150-Pt matches!
                </li>
              </ul>
            </div>
            </>
          ),
          "gilded-deeds": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#A85D1F]" /> Crisp 3-Play Card Engine
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Draw 2 (or 5 if Empty!) &amp; Play 3:</strong> Bank cash/actions, lay
                  colored sets &amp; freely rearrange Wilds (0 plays!) across 106 balanced cards!
                </li>
                <li>
                  <strong>No Deal! Counter Chains:</strong> Every Rent, Debt Collector, Sly/Forced
                  Deal, or Deal Breaker opens a clean reaction window — counter a counter!
                </li>
                <li>
                  <strong>Auto-Select Minimum Payments:</strong> 1-click optimal bill picker
                  transparently enforces no-change payments so you never overpay by accident!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Fair Balance Polish
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Deal Breaker Turn-1 Guard:</strong> Locked during Round 1 so every mogul
                  gets a fair opening turn before full sets can be stolen!
                </li>
                <li>
                  <strong>Rainbow Wild Rule:</strong> Complete sets require at least 1 real colored
                  deed — add Boutiques (+$3M) &amp; Grand Villas (+$4M) for massive Rent combos!
                </li>
              </ul>
            </div>
            </>
          ),
          "grand-promenade": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Map className="h-5 w-5 text-[#2B6E5B]" /> Compact 24-Space Sunlit Boulevard
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Brisk 8–15 Min Matches:</strong> Race to $2,500 Quick or $4,000 Classic
                  Net Worth (plus Last Tycoon Standing &amp; 20-Round safety cap)!
                </li>
                <li>
                  <strong>Simultaneous Sealed-Bid Auctions:</strong> Declining an unowned deed
                  immediately opens 1-shot hidden bidding across all players so deeds fly fast!
                </li>
                <li>
                  <strong>Balanced Catch-Up &amp; Choices:</strong> Direct Start pays +$300, Market
                  Plaza grants +$100 to the lowest Net Worth player, and 16 Gazette/Chest cards
                  offer real two-option choices!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Shops, Hotels &amp; 1-Click Trades
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Even District Development:</strong> Complete 2–3 deed color districts to
                  double base rent and build up to 3 Shops + 1 Grand Hotel!
                </li>
                <li>
                  <strong>Smart Bot Trading &amp; Mortgaging:</strong> Propose Cash + Deed trades
                  that Practice Bots evaluate intelligently, plus instant Mortgage/Unmortgage!
                </li>
              </ul>
            </div>
            </>
          ),
          "lantern-watch": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#2D3A59]" /> Public Votes, Secret Missions
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Always-Visible Council Ledger:</strong> Every proposed team, public
                  Approve/Reject dot, and shuffled Beacon outcome stays logged for pure deduction!
                </li>
                <li>
                  <strong>Zero Player Elimination:</strong> Every player proposes, debates, and
                  votes all match — 5 consecutive rejections triggers a Shadow Council Collapse win!
                </li>
                <li>
                  <strong>Canonical 4–8p Balance:</strong> Features exact 5–8p crew tables (with
                  2-Fail Beacon 4 at 7–8p) plus cozy 4p Mini-Watch and fair Deduction Practice Bots!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Two Playable Modes
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Classic Watch:</strong> Pure Resistance deduction — Loyal Couriers vs
                  Shadow Moles who know each other from Turn 1.
                </li>
                <li>
                  <strong>Oracle &amp; Shade:</strong> Unlocks The Oracle, The Warden, Mirage,
                  Veiled Mole (7–8p), and the Brass Spyglass after Missions 2, 3 &amp; 4!
                </li>
                <li>
                  <strong>Nightblade Unmasking Climax:</strong> If the Loyal Watch lights 3 Beacons,
                  the Nightblade gets ONE dramatic shot to name The Oracle and steal victory!
                </li>
              </ul>
            </div>
            </>
          ),
          "dawnspire": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#8B3A62]" /> Zero-Downtime Drafting
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Simultaneous 3-Era Draft:</strong> Everyone chooses at once and passes
                  hands Left → Right → Left — a 7-player match plays just as fast as 3!
                </li>
                <li>
                  <strong>Smart Auto-Trade &amp; Free Chains:</strong> Instant badges show exact
                  cheapest Left/Right trade splits and 0g Era II/III chain upgrades.
                </li>
                <li>
                  <strong>7 Scoring Paths:</strong> Military Clashes, Treasury, Wonders, Blue
                  Civic, Yellow Markets, Purple Grand Guilds, and exponential Green Science!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Dual-Sided Wonders &amp; Twist
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>☀ Sunlit &amp; ✦ Starlit Sides:</strong> Pick balanced Sunlit Wonders
                  or bold asymmetric Starlit powers (Free Builds, Wild Science, Copy Guild!).
                </li>
                <li>
                  <strong>Sunlit Caravan Bonus (+4g):</strong> Selling a card gives +3 Gold — or
                  +4 Gold whenever you hold the lowest Gold at the table!
                </li>
                <li>
                  <strong>2–7 Players Everywhere:</strong> Supports 3–7p neighbor circles PLUS a
                  crisp 2-player Caravan Duel mode at the cozy Window Nook!
                </li>
              </ul>
            </div>
            </>
          ),
          "harborreach": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Map className="h-5 w-5 text-[#1E7D74]" /> Living Coastal Island
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Balanced 19-Hex Island:</strong> Fair random generation guaranteeing
                  zero adjacent red 6/8 tokens, plus 9 coastal 3:1 &amp; 2:1 Harbors!
                </li>
                <li>
                  <strong>Build &amp; Upgrade:</strong> Snake-draft 2 founding Cottages, expand
                  with Roads, upgrade to double-harvest Towns (+2★), and draw Guild Scrolls!
                </li>
                <li>
                  <strong>Structured Live Trading:</strong> Trade 4:1 Bank, coastal Harbors, or
                  send 1-click Trade Offers to humans &amp; responsive Practice Bots!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Cozy Signature Twists
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Dry-Spell Harbor Compass:</strong> Missed a non-7 roll? Gain +1 Compass
                  charge — spend 3 bandit-proof charges for ANY 1 resource!
                </li>
                <li>
                  <strong>Bandit Fox &amp; 5 Guild Scrolls:</strong> Move the Fox on 7-rolls or
                  Ranger Scouts, claim Longest Trade Route (5+) &amp; Largest Watch (3+) for +2★!
                </li>
                <li>
                  <strong>Quick (8★) or Classic (10★):</strong> Play head-to-head in the cozy
                  Window Nook or up to 4 Pioneers around any café table.
                </li>
              </ul>
            </div>
            </>
          ),
          "sunstone-guild": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-[#2B5096]" /> Tactile Gem Engine
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Draft 3 Different or 2 Same:</strong> Pick 1 each of 3 base gems, or 2
                  matching gems when 4+ remain in stock (10-gem pouch cap).
                </li>
                <li>
                  <strong>Permanent Discounts:</strong> Every Relic you craft stays forever,
                  lowering future costs — plus automatic Wild Sunstone Gold fill!
                </li>
                <li>
                  <strong>Reserve Face-Up or Blind:</strong> Hold up to 3 Relics and claim +1
                  Wild Sunstone Gold — blind deck reserves stay secret from rivals!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Cozy Signature Twists
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>⚡ Tier I Catalysts:</strong> Spark-badged Workshop cards refund +1
                  matching gem immediately on craft for snappy opening turns!
                </li>
                <li>
                  <strong>2× Grand Masterworks:</strong> Select Tier III relics award double
                  permanent discounts to leap straight into Royal Patrons (+3★)!
                </li>
                <li>
                  <strong>Quick (12★) or Classic (15★):</strong> Plays head-to-head in the cozy
                  Window Nook or up to 4 artisans around any café table.
                </li>
              </ul>
            </div>
            </>
          ),
          "velvet-masque": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Compass className="h-5 w-5 text-terracotta-700" /> Under the Velvet Cloak
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>6s Curtain Call + Fast Opening:</strong> Study every mask face-up,
                  then after just 2 shuffle turns, full bluffing &amp; peeking unlock!
                </li>
                <li>
                  <strong>Swap or Fake-Swap:</strong> Pull any rival or Velvet Stage card
                  under the crimson curtain — everyone sees the same swirl, only you know
                  whether the masks actually traded!
                </li>
                <li>
                  <strong>Simultaneous 8s Showdowns:</strong> Announce any mask without
                  peeking; everyone chooses <em>Let It Slide</em> or <em>Challenge</em> at once!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-amberwarm-600" /> Balanced 8-Mask Troupe
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Core 6 (3–6p):</strong> Monarch (+3g), Patron (+2g &amp; peek),
                  Magistrate (up to 4g Fine Box), Trickster (±1g neighbors), Illusionist
                  (fortune swap ≤4g), and Jester (+1g &amp; swap 2 masks!).
                </li>
                <li>
                  <strong>Big Gala Extras (7–8p):</strong> Taxmaster (tax richest +2g) &amp;
                  Smuggler (instant win heist at 10+ Gold!).
                </li>
                <li>
                  <strong>Zero Bankruptcy Anti-Climax:</strong> Hitting 0 Gold never ends
                  the match abruptly — bounce back on your turn!
                </li>
              </ul>
            </div>
            </>
          ),
          "hearthvale": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Map className="h-5 w-5 text-amberwarm-600" /> Modernized Tile Rules
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>2-Tile Architect Hand:</strong> Hold 2 valley tiles at all
                  times — play 1 each turn and refill back to 2 for tactical choice
                  with zero dead draws.
                </li>
                <li>
                  <strong className="inline-flex items-center gap-1">
                    <GameIcon name="hv-lantern" className="h-4 w-4" /> Roadside Lanterns:
                  </strong>{" "}
                  Complete a road with at least 1 Lantern to double the entire road from
                  1 pt to <strong>2 pts per tile</strong>!
                </li>
                <li>
                  <strong className="inline-flex items-center gap-1">
                    <GameIcon name="hv-windmill" className="h-4 w-4" /> Hilltop Windmills:
                  </strong>{" "}
                  Surround a Windmill on all 8 neighboring tiles for an instant{" "}
                  <strong>9 points</strong>.
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <Crown className="h-5 w-5 text-sage-700" /> Villagers &amp; The Mayor
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>5 Villagers (Strength 1) + 1 Mayor (Strength 2):</strong>{" "}
                  Merge separate towns or roads to outnumber rivals and take over the
                  payout!
                </li>
                <li>
                  <strong>Balanced Town Scoring:</strong> Completed 2-tile mini-towns
                  score 3 pts (+2/Crest); 3+ tile towns score 2 pts/tile + 2/Crest.
                </li>
                <li>
                  <strong>Cozy (36 tiles) or Grand (54 tiles):</strong> Great at both
                  the 2-seat Window Nook and 4–8 seat café tables.
                </li>
              </ul>
            </div>
            </>
          ),
          "treasure-trails": (
            <>
            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <GameIcon name="role-explorer" className="h-5 w-5" /> Roles &amp; Win Conditions
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Explorers:</strong> Build an unbroken open trail from{" "}
                  <strong>Base Camp</strong> to the hidden{" "}
                  <strong>Treasure Chest Vault</strong> among 3 Sealed Vaults.
                </li>
                <li>
                  <strong>Impostors:</strong> Secretly break explorer tools, drop
                  dead-ends, and stall routes until the Expedition Deck and hands
                  run dry!
                </li>
              </ul>
            </div>

            <div className="mt-3">
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
                <BookOpen className="h-5 w-5 text-amberwarm-600" /> Turn Actions
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-espresso-soft">
                <li>
                  <strong>Place Path Tile:</strong> Extend the connected trail (Flip
                  180° anytime!).
                </li>
                <li>
                  <strong>Action Cards:</strong> Break or Fix a{" "}
                  <strong>Lantern</strong>, <strong>Compass</strong>, or{" "}
                  <strong>Pickaxe</strong>; scout a sealed vault with{" "}
                  <strong>Peek Vault</strong>; remove a blocker with{" "}
                  <strong>Blast Tile</strong>.
                </li>
                <li>
                  <strong>Quick Fix Twist:</strong> Discard 2 cards face-down to fix 1
                  of your own broken tools — never get soft-locked!
                </li>
              </ul>
            </div>
            </>
          ),
        }} />
        <aside className="site-width my-8 text-sm text-espresso-soft">
          <strong>Coming soon</strong> · Tea Tiles for 2–4 players and Bluff Duel for two.
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}
