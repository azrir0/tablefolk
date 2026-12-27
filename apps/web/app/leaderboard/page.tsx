import React from "react";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { LeaderboardPageClient } from "@/components/LeaderboardModal";

export const metadata = {
  title: "Leaderboard — TableFolk",
  description:
    "Explore the top registered players across all 13 TableFolk board games — Gold Mole, Tile Town, Mask Swap, Gem Craft, Hex Island, Wonder Draft, Spy Vote, Rent King, Deal Steal, One Card, Draw Chain, Chef Pass, and Cook Rush.",
};

export default function LeaderboardPage() {
  return (
    <div className="site flex min-h-dvh flex-col">
      <SiteHeader page="leaderboard" />
      <main className="site-width flex-1 py-8 sm:py-10">
        <LeaderboardPageClient />
      </main>
      <SiteFooter />
    </div>
  );
}
