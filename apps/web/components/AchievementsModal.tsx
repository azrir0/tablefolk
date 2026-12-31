"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Coffee, Gift, LoaderCircle, LockKeyhole, SlidersHorizontal, X } from "lucide-react";
import {
  DEFAULT_AVATAR_CONFIG, DUPLICATE_COSMETIC_REFUND_BEANS, getCosmeticById, getGameDisplayName,
  isAvatarCosmeticCategory, type AvatarConfig,
  type PlayerAchievementItemDTO, type PlayerAchievementsSummaryDTO, type UserProfileDTO,
} from "@tablefolk/shared";
import { fetchMyAchievements, fetchPlayerAchievements } from "@/lib/api";
import { duplicateReward, recentFirst } from "@/lib/achievementDisplay";
import { AchievementMedal, TrophyCup } from "./AchievementMedal";
import { ArtPreview } from "./CosmeticPreview";
import { Dialog } from "./Dialog";

export interface AchievementsModalProps {
  profile: UserProfileDTO | null;
  targetUserId?: string;
  targetDisplayName?: string;
  initialSummary?: PlayerAchievementsSummaryDTO;
  onEconomyChanged?: () => void;
  onOpenUpgradeModal?: () => void;
  onClose: () => void;
}

type Status = "all" | "unlocked" | "locked";
type Trophy = PlayerAchievementItemDTO;

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function AchievementsModal({
  profile, targetUserId, targetDisplayName, initialSummary,
  onEconomyChanged, onOpenUpgradeModal, onClose,
}: AchievementsModalProps) {
  const userId = targetUserId || profile?.userId;
  const isOwn = Boolean(profile && profile.userId === userId);
  const existing = initialSummary?.userId === userId ? initialSummary : undefined;
  const [data, setData] = useState(existing);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const notify = useRef(onEconomyChanged);
  useEffect(() => { notify.current = onEconomyChanged; }, [onEconomyChanged]);

  useEffect(() => {
    if (existing || !userId) return;
    let cancelled = false;
    const request = isOwn ? fetchMyAchievements() : fetchPlayerAchievements(userId);
    request.then(result => {
      if (cancelled) return;
      setData(result);
      if (isOwn && result.newlyUnlockedIds.length) notify.current?.();
    }).catch((err: Error) => {
      if (!cancelled) setError(err.message || "Could not load trophies.");
    });
    return () => { cancelled = true; };
  }, [isOwn, userId, existing, attempt]);

  const summary = existing ?? (data?.userId === userId ? data : undefined);
  const heading = isOwn ? "Café Trophy Case" : `${targetDisplayName || "Player"}’s trophies`;
  return (
    <Dialog label={heading} onClose={onClose} className="trophy-dialog">
      <section className="trophy-case" onKeyDown={event => {
        // Escape in a case opened from a profile must leave the underlying profile open.
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}>
        <header className="trophy-heading">
          <TrophyCup />
          <div className="trophy-intro">
            <h2>{heading}</h2>
            {summary && <div className="trophy-numbers">
              <span><b>{summary.unlockedCount}</b> / {summary.totalCount} unlocked</span>
              <span><Coffee size={16}/>{summary.totalBeansEarned.toLocaleString()} Beans earned</span>
            </div>}
            {summary && <progress max={summary.totalCount || 1} value={summary.unlockedCount} aria-label="Trophies unlocked" />}
          </div>
          <button type="button" aria-label="Close achievements" onClick={onClose}><X size={20} /></button>
        </header>
        {summary ? (
          <Collection key={summary.userId} summary={summary} own={isOwn} avatar={profile?.avatarConfig ?? DEFAULT_AVATAR_CONFIG}
            onSaveAccount={onOpenUpgradeModal && (() => { onClose(); onOpenUpgradeModal(); })} />
        ) : error ? (
          <div className="trophy-empty" role="alert">
            <p>{error}</p>
            <button onClick={() => { setError(""); setAttempt(n => n + 1); }}>Try again</button>
          </div>
        ) : (
          <div className="trophy-empty" role="status"><LoaderCircle className="animate-spin"/>Loading trophies…</div>
        )}
      </section>
    </Dialog>
  );
}

function Collection({ summary, own, avatar, onSaveAccount }: {
  summary: PlayerAchievementsSummaryDTO;
  own: boolean;
  avatar: AvatarConfig;
  onSaveAccount?: () => void;
}) {
  const [scope, setScope] = useState("all");
  const [status, setStatus] = useState<Status>("all");
  const { achievements, isGuest } = summary;
  const games = useMemo(() => Array.from(new Set(achievements.flatMap(a => a.gameSlug ? [a.gameSlug] : [])))
    .sort((a, b) => getGameDisplayName(a).localeCompare(getGameDisplayName(b))), [achievements]);
  const fresh = useMemo(() => new Set(own ? summary.newlyUnlockedIds : []), [own, summary.newlyUnlockedIds]);
  const scoped = useMemo(() => achievements.filter(item => {
    switch (scope) {
      case "all": return true;
      case "games": return item.category === "game";
      case "cafe": return item.category === "cafe";
      case "rewards": return Boolean(item.rewardCosmeticId);
      case "new": return fresh.has(item.id);
      default: return item.gameSlug === scope;
    }
  }), [achievements, fresh, scope]);

  const earned = scoped.filter(a => a.unlocked).sort(recentFirst);
  const locked = scoped.filter(a => !a.unlocked);
  const groups: Array<[string, Trophy[]]> = [];
  if (status !== "locked") {
    groups.push(["Newly unlocked", earned.filter(a => fresh.has(a.id))]);
    groups.push(["Unlocked", earned.filter(a => !fresh.has(a.id))]);
  }
  if (status !== "unlocked") {
    const underway = locked.filter(a => a.progress > 0)
      .sort((a, b) => b.progress / b.targetValue - a.progress / a.targetValue);
    groups.push(["In progress", underway]);
    groups.push(["Locked", locked.filter(a => !a.progress)]);
  }

  const visible = groups.filter(([, items]) => items.length);
  const filters = [["all", "All", scoped.length], ["unlocked", "Unlocked", earned.length],
    ["locked", "Locked", locked.length]] as const;
  const reset = () => { setStatus("all"); setScope("all"); };

  return (
    <>
      <div className="trophy-controls">
        <div role="group" aria-label="Filter trophies" className="trophy-status">
          {filters.map(([value, label, count]) => (
            <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>
              {label} <span>{count}</span>
            </button>
          ))}
        </div>
        <label className="trophy-scope">
          <SlidersHorizontal size={16} aria-hidden="true"/>
          <select value={scope} aria-label="Filter trophies by game or collection" onChange={e => setScope(e.target.value)}>
            <option value="all">All collections</option>
            <option value="cafe">Café milestones</option>
            <option value="games">All games</option>
            <option value="rewards">Cosmetic rewards</option>
            {fresh.size > 0 && <option value="new">Newly unlocked</option>}
            <optgroup label="By game">
              {games.map(slug => <option key={slug} value={slug}>{getGameDisplayName(slug)}</option>)}
            </optgroup>
          </select>
          <ChevronDown size={16} aria-hidden="true"/>
        </label>
      </div>
      <div className="trophy-scroll" key={scope + status} role="region" tabIndex={0} aria-label="Trophy collection">
        {isGuest && (
          <div className="trophy-message">
            <span>{own ? "Save your account to earn trophies, Beans and cosmetics." : "Guest accounts don’t collect trophies."}</span>
            {own && onSaveAccount && <button onClick={onSaveAccount}>Save account</button>}
          </div>
        )}
        {fresh.size > 0 && scope === "all" && status === "all" && (
          <div className="trophy-message" role="status">
            <span>{fresh.size === 1 ? "One new trophy" : `${fresh.size} new trophies`} from your match history. Rewards added automatically.</span>
            <button onClick={() => setScope("new")}>View new</button>
          </div>
        )}
        {visible.length ? visible.map(([label, items]) => (
          <section className="trophy-group" key={label}>
            <h3>{label} <span>{items.length}</span></h3>
            <div className="trophy-grid">
              {items.map(item => <AchievementCard key={item.id} item={item} avatar={avatar} />)}
            </div>
          </section>
        )) : (
          <div className="trophy-empty" role="status">
            <p>{status === "locked" && scoped.length ? "Every trophy in this collection is unlocked."
              : status === "unlocked" ? "No trophies unlocked in this collection yet." : "No matching trophies."}</p>
            <button onClick={reset}>Show all trophies</button>
          </div>
        )}
        <p className="trophy-footnote">Tutorials don’t count toward trophies. Trophy Beans are added automatically and don’t count toward the daily match limit.</p>
      </div>
    </>
  );
}

function AchievementCard({ item, avatar }: { item: Trophy; avatar: AvatarConfig }) {
  const cosmetic = getCosmeticById(item.rewardCosmeticId);
  const duplicate = item.unlocked && cosmetic && !item.cosmeticAwarded && item.beansAwarded > item.rewardBeans;
  const date = item.unlockedAt && formatDate(item.unlockedAt);
  const progress = `${item.progress} / ${item.targetValue}`;
  return (
    <article className="trophy-card" data-tier={item.tier} data-earned={item.unlocked}>
      <AchievementMedal id={item.id} tier={item.tier} locked={!item.unlocked}/>
      <div className="trophy-description">
        <div className="trophy-category">
          <span>{item.gameTitle || (item.gameSlug ? getGameDisplayName(item.gameSlug) : "Café milestone")}</span>
          <b>{item.tier}</b>
        </div>
        <h4>{item.title}</h4>
        <p>{item.description}</p>
      </div>
      {!item.unlocked && item.targetValue > 1 && (
        <div className="trophy-progress">
          <progress aria-label={`${item.title} progress`} value={item.progress} max={item.targetValue} />
          <span>{item.progressUnit === "win streak" ? `Best streak · ${progress}` : `${progress} ${item.progressUnit}`}</span>
        </div>
      )}
      <footer>
        <span className="trophy-beans"><Coffee size={15}/>+{(item.unlocked ? item.beansAwarded : item.rewardBeans).toLocaleString()} Beans</span>
        {item.unlocked ? (
          <span className="trophy-complete"><Check size={15}/><span className="sr-only">Unlocked </span>
            {date ? <time dateTime={item.unlockedAt!}>{date}</time> : "Unlocked"}
          </span>
        ) : <span><LockKeyhole size={13}/>Locked</span>}
        {cosmetic && <div className="trophy-extra">
          <span><Gift size={15}/>
            {duplicate ? duplicateReward(cosmetic.name, item.beansAwarded - item.rewardBeans)
              : item.unlocked ? `${cosmetic.name} unlocked`
              : `${cosmetic.name} or ${DUPLICATE_COSMETIC_REFUND_BEANS} extra Beans if owned`}
          </span>
          {isAvatarCosmeticCategory(cosmetic.category) && (
            <ArtPreview compact name={cosmetic.name} item={cosmetic}
              avatar={{ ...avatar, [cosmetic.category]: cosmetic.id }} />
          )}
        </div>}
      </footer>
    </article>
  );
}
