"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Crown,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  X,
} from "lucide-react";
import {
  getGameDisplayName,
  type FriendPresenceDTO,
  type LeaderboardEntryDTO,
  type LeaderboardResponseDTO,
  type UserProfileDTO,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import {
  fetchLeaderboard,
  fetchMyProfile,
  getStoredToken,
} from "@/lib/api";
import { Dialog } from "./Dialog";
import { GameIcon, gameSlugToIconName } from "./GameIcons";
import { ProfileStatsModal } from "./ProfileStatsModal";

export const LEADERBOARD_GAME_SLUGS = [
  "treasure-trails",
  "hearthvale",
  "velvet-masque",
  "sunstone-guild",
  "harborreach",
  "dawnspire",
  "lantern-watch",
  "grand-promenade",
  "gilded-deeds",
  "chroma-flip",
  "sketch-relay",
  "bistro-pass",
  "skillet-rush",
  "crowd-hunt",
  "night-trial",
] as const;

const PODIUM_META = [
  {
    medal: "🥇",
    label: "1st Place",
    cardClass:
      "border-amberwarm-400 bg-gradient-to-b from-[#FFF9E6] to-white shadow-cozy",
    badgeClass: "bg-amberwarm-400 text-espresso",
  },
  {
    medal: "🥈",
    label: "2nd Place",
    cardClass:
      "border-slate-300 bg-gradient-to-b from-[#F7F9FB] to-white shadow-sm",
    badgeClass: "bg-slate-200 text-slate-800",
  },
  {
    medal: "🥉",
    label: "3rd Place",
    cardClass:
      "border-[#D59B6A] bg-gradient-to-b from-[#FDF3EA] to-white shadow-sm",
    badgeClass: "bg-[#F0D3B8] text-[#6E3D16]",
  },
] as const;

export interface LeaderboardViewProps {
  viewer: UserProfileDTO | null;
  onSelectPlayer: (userId: string) => void;
  onOpenUpgradeModal?: () => void;
  standalone?: boolean;
}

export function LeaderboardView({
  viewer,
  onSelectPlayer,
  onOpenUpgradeModal,
  standalone = false,
}: LeaderboardViewProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>("all");
  const [data, setData] = useState<LeaderboardResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBoard = useCallback(async (slug: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLeaderboard(slug, 50);
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBoard(selectedSlug);
  }, [selectedSlug, loadBoard]);

  const topThree = data?.entries.slice(0, 3) ?? [];
  const restEntries = data?.entries.slice(3) ?? [];

  const renderPodiumCard = (entry: LeaderboardEntryDTO, idx: number) => {
    const meta = PODIUM_META[idx] ?? PODIUM_META[2];
    const isMe = viewer?.userId === entry.userId;
    return (
      <button
        key={entry.userId}
        type="button"
        onClick={() => onSelectPlayer(entry.userId)}
        className={`group flex flex-col items-center rounded-3xl border-2 p-4 text-center transition hover:-translate-y-0.5 ${meta.cardClass} ${
          isMe ? "ring-2 ring-sage-500 ring-offset-2" : ""
        }`}
      >
        <div className="flex w-full items-center justify-between">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${meta.badgeClass}`}
          >
            <span aria-hidden="true">{meta.medal}</span> #{entry.rank}
          </span>
          <span className="text-[11px] font-extrabold text-sage-700">
            {Math.round(entry.winRate)}% Win
          </span>
        </div>

        <div className="mt-2 flex h-16 w-16 items-center justify-center rounded-full bg-oat-100 ring-2 ring-oat-200 transition group-hover:scale-105">
          <AvatarSvg config={entry.avatarConfig} size={58} />
        </div>

        <div className="mt-2 w-full truncate font-display text-base font-bold text-espresso group-hover:text-sage-700">
          {entry.displayName}
          {isMe && (
            <span className="ml-1 text-xs font-extrabold text-sage-700">
              (You)
            </span>
          )}
        </div>

        <div className="mt-2 grid w-full grid-cols-3 gap-1 rounded-2xl bg-oat-50/90 p-2 text-[11px]">
          <div>
            <div className="font-extrabold text-sage-700">{entry.wins}</div>
            <div className="text-[10px] font-bold text-espresso-muted">Wins</div>
          </div>
          <div>
            <div className="font-extrabold text-espresso">{entry.gamesPlayed}</div>
            <div className="text-[10px] font-bold text-espresso-muted">Played</div>
          </div>
          <div>
            <div className="font-extrabold text-amberwarm-600">
              {entry.bestScore.toLocaleString()}
            </div>
            <div className="text-[10px] font-bold text-espresso-muted">Best</div>
          </div>
        </div>
        <div className="mt-1.5 text-[10px] font-bold text-espresso-muted">
          Total: {entry.totalScore.toLocaleString()} pts
        </div>
      </button>
    );
  };

  return (
    <div className={standalone ? "space-y-5" : "space-y-4"}>
      {/* Registered Players Only Banner + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage-300/70 bg-sage-100/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-sage-700">
          <span className="inline-flex items-center gap-1 rounded-full bg-sage-500 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
            <ShieldCheck className="h-3.5 w-3.5" /> Registered Players Only
          </span>
          <span className="text-espresso-soft">
            Guests &amp; solo bot tutorials are excluded from competitive ranks.
          </span>
        </div>
        <button
          type="button"
          onClick={() => void loadBoard(selectedSlug)}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-espresso shadow-sm hover:bg-oat-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Game Filter Pills */}
      <div
        role="tablist"
        aria-label="Filter leaderboard by game"
        className="flex flex-wrap gap-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedSlug === "all"}
          onClick={() => setSelectedSlug("all")}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
            selectedSlug === "all"
              ? "bg-sage-500 text-white shadow-sm"
              : "border border-oat-300 bg-white text-espresso-soft hover:bg-oat-100"
          }`}
        >
          <Trophy className="h-3.5 w-3.5" /> All Games
        </button>

        {LEADERBOARD_GAME_SLUGS.map((slug) => {
          const active = selectedSlug === slug;
          return (
            <button
              key={slug}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedSlug(slug)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? "bg-sage-500 text-white shadow-sm"
                  : "border border-oat-300 bg-white text-espresso-soft hover:bg-oat-100"
              }`}
            >
              <GameIcon
                name={gameSlugToIconName(slug)}
                className="h-3.5 w-3.5 shrink-0"
              />
              <span>{getGameDisplayName(slug)}</span>
            </button>
          );
        })}
      </div>

      {/* Pinned Your Rank Card OR Cozy Guest CTA */}
      {viewer && !viewer.isGuest ? (
        <div className="rounded-2xl border-2 border-sage-300 bg-white p-3.5 shadow-sm">
          {data?.myRank ? (
            <button
              type="button"
              onClick={() => onSelectPlayer(viewer.userId)}
              className="flex w-full flex-wrap items-center justify-between gap-3 text-left"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 min-w-[44px] items-center justify-center rounded-xl bg-sage-500 px-2 font-display text-sm font-bold text-white">
                  #{data.myRank.rank}
                </span>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-oat-100">
                  <AvatarSvg config={data.myRank.avatarConfig} size={36} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-sage-700">
                    Your Rank
                  </div>
                  <div className="truncate font-display text-sm font-bold text-espresso">
                    {data.myRank.displayName}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs font-extrabold">
                <div className="text-right">
                  <div className="text-sage-700">{data.myRank.wins} W</div>
                  <div className="text-[10px] font-semibold text-espresso-muted">
                    {data.myRank.gamesPlayed} played
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-espresso">
                    {Math.round(data.myRank.winRate)}%
                  </div>
                  <div className="text-[10px] font-semibold text-espresso-muted">
                    Win rate
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-amberwarm-600">
                    {data.myRank.totalScore.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-semibold text-espresso-muted">
                    Total pts
                  </div>
                </div>
              </div>
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-espresso">
                <Sparkles className="h-4 w-4 shrink-0 text-amberwarm-600" />
                <span>
                  You&apos;re registered! Finish a match in{" "}
                  <strong>
                    {selectedSlug === "all"
                      ? "any game"
                      : getGameDisplayName(selectedSlug)}
                  </strong>{" "}
                  to claim your leaderboard spot.
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectPlayer(viewer.userId)}
                className="shrink-0 rounded-xl bg-oat-100 px-3 py-1.5 font-extrabold text-sage-700 hover:bg-oat-200"
              >
                View My Stats
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amberwarm-400/70 bg-amberwarm-100/80 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-display text-sm font-bold text-espresso">
              <Crown className="h-4 w-4 shrink-0 text-amberwarm-600" />
              Create a free account to compete on the Leaderboard!
            </div>
            <p className="mt-0.5 text-xs font-semibold text-espresso-soft">
              Guest matches aren&apos;t ranked. Register to save your wins, streaks, and
              climb all {LEADERBOARD_GAME_SLUGS.length} game leaderboards.
            </p>
          </div>
          {onOpenUpgradeModal ? (
            <button
              type="button"
              onClick={onOpenUpgradeModal}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
            >
              <UserCheck className="h-4 w-4" /> Save Account
            </button>
          ) : (
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
            >
              <UserCheck className="h-4 w-4" /> Create Free Account
            </Link>
          )}
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm font-bold text-espresso-muted">
          <LoaderCircle className="h-7 w-7 animate-spin text-sage-500" />
          Loading rankings...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-terracotta-500/30 bg-terracotta-100 p-5 text-center text-xs font-bold text-terracotta-700">
          {error}
        </div>
      ) : !data || data.entries.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-oat-300 bg-white/80 p-8 text-center">
          <Trophy className="mx-auto h-10 w-10 text-amberwarm-400" />
          <h3 className="mt-2 font-display text-lg font-bold text-espresso">
            No ranked champions yet
          </h3>
          <p className="mt-1 text-xs font-semibold text-espresso-soft">
            Be the first registered player to finish a{" "}
            {selectedSlug === "all"
              ? "café tabletop"
              : getGameDisplayName(selectedSlug)}{" "}
            match and claim the #1 gold crown!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {topThree.map((entry, idx) => renderPodiumCard(entry, idx))}
          </div>

          {/* Ranks #4+ Table */}
          {restEntries.length > 0 && (
            <div className="overflow-hidden rounded-3xl border border-oat-300 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[440px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-oat-200 bg-oat-50 text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                      <th className="py-2.5 pl-4 pr-2">Rank</th>
                      <th className="px-2 py-2.5">Player</th>
                      <th className="px-2 py-2.5 text-right">Wins</th>
                      <th className="px-2 py-2.5 text-right">Played</th>
                      <th className="px-2 py-2.5 text-right">Win %</th>
                      <th className="px-2 py-2.5 text-right">Best</th>
                      <th className="pl-2 pr-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-oat-100">
                    {restEntries.map((entry) => {
                      const isMe = viewer?.userId === entry.userId;
                      return (
                        <tr
                          key={entry.userId}
                          onClick={() => onSelectPlayer(entry.userId)}
                          className={`cursor-pointer font-bold text-espresso transition hover:bg-sage-100/50 ${
                            isMe ? "bg-sage-100/40" : ""
                          }`}
                        >
                          <td className="py-2.5 pl-4 pr-2 font-display text-sm text-espresso-muted">
                            #{entry.rank}
                          </td>
                          <td className="px-2 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-oat-100">
                                <AvatarSvg config={entry.avatarConfig} size={30} />
                              </div>
                              <span className="max-w-[160px] truncate font-display text-sm text-espresso">
                                {entry.displayName}
                                {isMe && (
                                  <span className="ml-1 text-[11px] font-extrabold text-sage-700">
                                    (You)
                                  </span>
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-right text-sage-700">
                            {entry.wins}
                          </td>
                          <td className="px-2 py-2.5 text-right text-espresso-soft">
                            {entry.gamesPlayed}
                          </td>
                          <td className="px-2 py-2.5 text-right">
                            {Math.round(entry.winRate)}%
                          </td>
                          <td className="px-2 py-2.5 text-right text-amberwarm-600">
                            {entry.bestScore.toLocaleString()}
                          </td>
                          <td className="pl-2 pr-4 py-2.5 text-right text-espresso-soft">
                            {entry.totalScore.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <p className="text-center text-[11px] font-semibold text-espresso-muted">
            Showing {data.entries.length} of {data.totalRankedPlayers} ranked registered
            players · Click any player to inspect their full stats.
          </p>
        </div>
      )}
    </div>
  );
}

export interface LeaderboardModalProps {
  viewer: UserProfileDTO | null;
  onSelectPlayer: (userId: string) => void;
  onOpenUpgradeModal?: () => void;
  onClose: () => void;
}

export function LeaderboardModal({
  viewer,
  onSelectPlayer,
  onOpenUpgradeModal,
  onClose,
}: LeaderboardModalProps) {
  return (
    <Dialog label="Leaderboard" onClose={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy">
        <div className="flex items-center justify-between border-b border-oat-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amberwarm-100 text-amberwarm-600">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold leading-tight text-espresso">
                Café Leaderboard
              </h2>
              <p className="text-xs font-semibold text-espresso-muted">
                Top registered players across all {LEADERBOARD_GAME_SLUGS.length} games
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="rounded-xl p-1.5 text-espresso-muted hover:bg-oat-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <LeaderboardView
            viewer={viewer}
            onSelectPlayer={(uid) => {
              onClose();
              onSelectPlayer(uid);
            }}
            onOpenUpgradeModal={
              onOpenUpgradeModal
                ? () => {
                    onClose();
                    onOpenUpgradeModal();
                  }
                : undefined
            }
          />
        </div>
      </div>
    </Dialog>
  );
}

export function LeaderboardPageClient() {
  const router = useRouter();
  const [viewer, setViewer] = useState<UserProfileDTO | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!getStoredToken()) return;
    fetchMyProfile()
      .then(setViewer)
      .catch(() => setViewer(null));
  }, []);

  const handleJoinCafe = useCallback(
    (presence: FriendPresenceDTO) => {
      if (presence.isPrivateCafe && presence.accessCode) {
        router.push(`/cafe?code=${encodeURIComponent(presence.accessCode)}`);
      } else if (presence.cafeRoomId) {
        router.push(`/cafe?room=${encodeURIComponent(presence.cafeRoomId)}`);
      } else {
        router.push("/cafe");
      }
    },
    [router]
  );

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold text-espresso sm:text-4xl">
            <Trophy className="h-8 w-8 text-amberwarm-600" />
            Café Leaderboard
          </h1>
          <p className="mt-1.5 text-sm font-semibold text-espresso-soft">
            Compare top registered players across all {LEADERBOARD_GAME_SLUGS.length} TableFolk games. Click any player
            to view their profile, win streaks, and recent matches.
          </p>
        </div>
        <Link
          href="/cafe"
          className="inline-flex items-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
        >
          Play a Match
        </Link>
      </div>

      <LeaderboardView
        viewer={viewer}
        standalone
        onSelectPlayer={(uid) => setSelectedUserId(uid)}
      />

      {selectedUserId && (
        <ProfileStatsModal
          userId={selectedUserId}
          viewer={viewer}
          onProfileUpdated={(updated) => setViewer(updated)}
          onJoinFriendCafe={handleJoinCafe}
          onOpenUpgradeModal={() => router.push("/cafe")}
          onClose={() => setSelectedUserId(null)}
        />
      )}
    </div>
  );
}
