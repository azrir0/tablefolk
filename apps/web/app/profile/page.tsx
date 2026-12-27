import React, { Suspense } from "react";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";
import { ProfilePageClient } from "@/components/ProfileStatsModal";

export const metadata = {
  title: "Profile & Stats — TableFolk",
  description:
    "View player profiles, win rates, streaks, per-game breakdowns, and recent matches across TableFolk.",
};

export default function ProfilePage() {
  return (
    <div className="site flex min-h-dvh flex-col">
      <SiteHeader page="profile" />
      <main className="site-width flex-1 py-8 sm:py-10">
        <Suspense
          fallback={
            <div className="py-20 text-center font-display text-base font-bold text-espresso-muted">
              Loading profile...
            </div>
          }
        >
          <ProfilePageClient />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
