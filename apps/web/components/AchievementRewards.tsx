"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Coffee, Gift, Trophy, X } from "lucide-react";
import {
  DUPLICATE_COSMETIC_REFUND_BEANS, getAchievementById, getCosmeticById, type MatchRewardsSummaryDTO,
  type PlayerAchievementsSummaryDTO, type UnlockedAchievementNoticeDTO,
} from "@tablefolk/shared";
import { duplicateReward, recentFirst } from "@/lib/achievementDisplay";
import { AchievementMedal } from "./AchievementMedal";

export function TrophyShowcase({ summary, own, onOpen }: {
  summary: PlayerAchievementsSummaryDTO | null;
  own: boolean;
  onOpen: () => void;
}) {
  const recent = summary?.achievements.filter(a => a.unlocked).sort(recentFirst).slice(0, 3) ?? [];
  return (
    <section className="profile-trophies">
      <div className="profile-trophy-header">
        <h3><Trophy size={18}/>Trophies {summary && <span>{summary.unlockedCount} / {summary.totalCount}</span>}</h3>
        <button type="button" onClick={onOpen}>View all <ChevronRight size={16}/></button>
      </div>
      {summary && <>
        <progress aria-label="Trophies unlocked" max={summary.totalCount || 1} value={summary.unlockedCount}/>
        {recent.length ? (
          <>
            <p>{own && summary.newlyUnlockedIds.length ? "New rewards from match history" : "Latest unlocks"}</p>
            <div className="profile-medals">
              {recent.map(item => (
                <div key={item.id}>
                  <AchievementMedal id={item.id} tier={item.tier} />
                  <div><strong>{item.title}</strong><span>{item.gameTitle || "Café milestone"}</span></div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p>{!own ? "No trophies unlocked yet." : summary.isGuest
            ? "Save your account to start collecting trophies."
            : "Finish a match to earn your first trophy, First Pour."}</p>
        )}
      </>}
    </section>
  );
}

function UnlockedRow({ trophy }: { trophy: UnlockedAchievementNoticeDTO }) {
  const definition = getAchievementById(trophy.id);
  return (
    <div className="reward-row">
      <AchievementMedal id={trophy.id} tier={trophy.tier} />
      <div>
        <strong>{trophy.title}</strong>
        <span>{trophy.description}</span>
        {trophy.cosmeticAwardedName && <b><Gift size={14}/>{trophy.cosmeticAwardedName} unlocked</b>}
        {trophy.duplicateCosmeticRefunded && (
          <b><Gift size={14}/>{duplicateReward(getCosmeticById(definition?.rewardCosmeticId)?.name,
            definition ? trophy.beansAwarded - definition.rewardBeans : DUPLICATE_COSMETIC_REFUND_BEANS)}</b>
        )}
      </div>
      <strong className="trophy-beans">+{trophy.beansAwarded}<span className="sr-only"> Beans</span></strong>
    </div>
  );
}

function TrophyBreakdown({ trophies }: { trophies: UnlockedAchievementNoticeDTO[] }) {
  // Leave the scores visible on short screens. Keep the player's choice on subsequent updates.
  const [expanded, setExpanded] = useState(() => trophies.length <= 2 &&
    typeof window !== "undefined" && window.matchMedia("(min-height: 760px) and (min-width: 375px)").matches);
  return (
    <details className="reward-trophies" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary>
        <span className="reward-medals">
          {trophies.slice(0, 3).map(t => <AchievementMedal key={t.id} id={t.id} tier={t.tier}/>)}
        </span>
        {trophies.length === 1 ? `${trophies[0].title} unlocked` : `${trophies.length} trophies unlocked`}
        <ChevronDown size={18} aria-hidden="true"/>
      </summary>
      {trophies.map(t => <UnlockedRow key={t.id} trophy={t}/>)}
    </details>
  );
}

export function MatchRewards({ rewards }: { rewards: MatchRewardsSummaryDTO }) {
  const trophies = rewards.achievementsUnlocked;
  if (rewards.beansReason === "guest_account") {
    return <div className="reward-strip" role="status"><Trophy size={18}/>Save your account in the café to earn Beans and trophies.</div>;
  }
  const total = rewards.beansEarned + rewards.totalAchievementBeans;
  const capped = rewards.beansReason === "daily_cap_reached";
  return (
    <div className="reward-panel" role="status">
      <div className="reward-summary">
        <strong><Coffee size={17}/>{total ? `+${total.toLocaleString()} Café Beans` :
          capped ? "Daily match limit reached" : "Match complete"}</strong>
        {rewards.dailyCap > 0 && <span>Daily {rewards.dailyEarnedBeans} / {rewards.dailyCap}</span>}
      </div>
      {trophies.length > 0 && <>
        <div className="reward-breakdown">
          {capped ? "Daily match limit reached" : `+${rewards.beansEarned} from the match`}
          {" · "}+{rewards.totalAchievementBeans} from {trophies.length === 1 ? "a trophy" : "trophies"}
        </div>
        <TrophyBreakdown key={rewards.sessionId} trophies={trophies} />
      </>}
    </div>
  );
}

/** Players can open the collection after leaving the results, including late rewards. */
export function TrophyToast({ rewards, onOpen, onDismiss }: {
  rewards: MatchRewardsSummaryDTO;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(onDismiss, 7000);
    return () => window.clearTimeout(timer);
  }, [onDismiss, paused, rewards]);
  const [first, ...rest] = rewards.achievementsUnlocked;
  if (!first) return null;
  return (
    <div className="trophy-toast" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}>
      <button type="button" onClick={onOpen}>
        <AchievementMedal id={first.id} tier={first.tier} />
        <span role="status">
          <strong>{rest.length ? `${rest.length + 1} trophies unlocked` : first.title}</strong>
          <span>+{rewards.beansEarned + rewards.totalAchievementBeans} Beans · View trophies</span>
        </span>
      </button>
      <button type="button" onClick={onDismiss} aria-label="Dismiss trophy notification"><X size={18}/></button>
    </div>
  );
}
