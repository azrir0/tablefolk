"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Coffee,
  Gamepad2,
  LoaderCircle,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  getGameDisplayName,
  type AvatarConfig,
  type FriendItemDTO,
  type FriendPresenceDTO,
  type FriendsOverviewDTO,
  type PlayerSearchResultDTO,
  type UserProfileDTO,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import {
  acceptFriendRequest,
  declineFriendRequest,
  fetchFriends,
  removeFriend,
  searchPlayers,
  sendFriendRequest,
} from "@/lib/api";
import { Dialog } from "./Dialog";

export interface CafeVisitorPreview {
  userId: string;
  displayName: string;
  avatarConfig: AvatarConfig;
  inGameSessionId?: string;
  seatedTableId?: string;
}

interface FriendsModalProps {
  profile: UserProfileDTO;
  currentCafeRoomId?: string;
  cafeVisitors?: CafeVisitorPreview[];
  onJoinFriendCafe?: (presence: FriendPresenceDTO) => void;
  onOpenProfile: (userId: string) => void;
  onOpenUpgradeModal?: () => void;
  onPendingCountChange?: (count: number) => void;
  onClose: () => void;
}

type FriendsTab = "friends" | "requests" | "add";

function PresenceBadge({ presence }: { presence: FriendPresenceDTO }) {
  if (presence.status === "in-game") {
    const gameLabel = presence.gameSlug
      ? getGameDisplayName(presence.gameSlug, presence.gameTitle ?? undefined)
      : presence.gameTitle || "a game";
    return (
      <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-amberwarm-100 px-2 py-0.5 text-[11px] font-bold text-amberwarm-600">
        <Gamepad2 className="h-3 w-3 shrink-0" />
        <span className="truncate">Playing {gameLabel}</span>
      </span>
    );
  }
  if (presence.status === "in-cafe") {
    return (
      <span className="inline-flex max-w-full items-center gap-1.5 text-[11px] font-bold text-sage-700">
        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 ring-2 ring-emerald-200" />
        <span className="truncate">
          Online · {presence.cafeName || "Sunlit Oak Café"}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-espresso-muted">
      <span className="h-2 w-2 shrink-0 rounded-full bg-oat-300" />
      <span>Offline</span>
    </span>
  );
}

export function FriendsModal({
  profile,
  currentCafeRoomId,
  cafeVisitors = [],
  onJoinFriendCafe,
  onOpenProfile,
  onOpenUpgradeModal,
  onPendingCountChange,
  onClose,
}: FriendsModalProps) {
  const [tab, setTab] = useState<FriendsTab>("friends");
  const [overview, setOverview] = useState<FriendsOverviewDTO>({
    friends: [],
    incoming: [],
    outgoing: [],
  });
  const [loading, setLoading] = useState(!profile.isGuest);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmUnfriendId, setConfirmUnfriendId] = useState<string | null>(null);

  // Add Friend search state
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PlayerSearchResultDTO[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const loadFriends = useCallback(
    async (silent = false) => {
      if (profile.isGuest) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const data = await fetchFriends();
        setOverview(data);
        onPendingCountChange?.(data.incoming.length);
        setError(null);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [profile.isGuest, onPendingCountChange]
  );

  useEffect(() => {
    void loadFriends(false);
    if (profile.isGuest) return;
    const interval = setInterval(() => {
      void loadFriends(true);
    }, 15_000);
    return () => clearInterval(interval);
  }, [loadFriends, profile.isGuest]);

  // Debounced player search
  useEffect(() => {
    if (tab !== "add" || profile.isGuest) return;
    const trimmed = query.trim();
    if (trimmed.length < 1) {
      setResults([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      searchPlayers(trimmed)
        .then((users) => {
          if (cancelled) return;
          setResults(users);
          setHasSearched(true);
          setError(null);
        })
        .catch((err) => {
          if (cancelled) return;
          setError((err as Error).message);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, tab, profile.isGuest]);

  const sortedFriends = useMemo(() => {
    const order = { "in-game": 0, "in-cafe": 1, offline: 2 } as const;
    return [...overview.friends].sort((a, b) => {
      const diff = order[a.presence.status] - order[b.presence.status];
      if (diff !== 0) return diff;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [overview.friends]);

  const onlineCount = useMemo(
    () => overview.friends.filter((f) => f.presence.status !== "offline").length,
    [overview.friends]
  );

  const otherCafeVisitors = useMemo(
    () => cafeVisitors.filter((v) => v.userId !== profile.userId),
    [cafeVisitors, profile.userId]
  );

  const showTempNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  async function handleAccept(item: FriendItemDTO) {
    setBusyId(item.friendshipId);
    setError(null);
    try {
      await acceptFriendRequest(item.friendshipId);
      showTempNotice(`You and ${item.displayName} are now friends!`);
      await loadFriends(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecline(item: FriendItemDTO) {
    setBusyId(item.friendshipId);
    setError(null);
    try {
      await declineFriendRequest(item.friendshipId);
      showTempNotice(`Declined request from ${item.displayName}.`);
      await loadFriends(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(friendshipId: string, label: string) {
    setBusyId(friendshipId);
    setError(null);
    try {
      await removeFriend(friendshipId);
      setConfirmUnfriendId(null);
      showTempNotice(label);
      await loadFriends(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendRequest(targetUserId: string, targetName: string) {
    setBusyId(targetUserId);
    setError(null);
    try {
      const res = await sendFriendRequest(targetUserId);
      setResults((prev) =>
        prev.map((u) =>
          u.userId === targetUserId
            ? {
                ...u,
                relationship: res.autoAccepted ? "friends" : "outgoing",
                friendshipId: res.friendship.friendshipId,
              }
            : u
        )
      );
      showTempNotice(
        res.autoAccepted
          ? `${targetName} had already requested you — you're now friends!`
          : `Friend request sent to ${targetName}!`
      );
      await loadFriends(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleAcceptSearchResult(user: PlayerSearchResultDTO) {
    if (!user.friendshipId) return;
    setBusyId(user.userId);
    setError(null);
    try {
      await acceptFriendRequest(user.friendshipId);
      setResults((prev) =>
        prev.map((u) =>
          u.userId === user.userId ? { ...u, relationship: "friends" } : u
        )
      );
      showTempNotice(`You and ${user.displayName} are now friends!`);
      await loadFriends(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  function canJoinPresence(presence: FriendPresenceDTO): boolean {
    if (presence.status === "offline") return false;
    if (!onJoinFriendCafe) return false;
    if (presence.isPrivateCafe) return Boolean(presence.accessCode);
    return Boolean(presence.cafeRoomId);
  }

  function isSameCafe(presence: FriendPresenceDTO): boolean {
    return Boolean(
      currentCafeRoomId &&
        presence.cafeRoomId &&
        presence.cafeRoomId === currentCafeRoomId
    );
  }

  return (
    <Dialog label="Friends" onClose={onClose}>
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-oat-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sage-100 text-sage-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold leading-tight text-espresso">
                Friends
              </h2>
              <p className="text-xs font-semibold text-espresso-muted">
                {profile.isGuest
                  ? "Save your account to keep a café friendlist"
                  : `${onlineCount} online · ${overview.friends.length} total`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!profile.isGuest && (
              <button
                type="button"
                onClick={() => void loadFriends(true)}
                disabled={refreshing}
                aria-label="Refresh friends"
                title="Refresh live status"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-oat-100 text-espresso-soft transition hover:bg-oat-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close friends"
              className="rounded-xl p-1.5 text-espresso-muted hover:bg-oat-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Guest Callout Banner */}
        {profile.isGuest && (
          <div className="border-b border-amberwarm-400/40 bg-amberwarm-100/85 px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-display text-sm font-bold text-espresso">
                  <Sparkles className="h-4 w-4 shrink-0 text-amberwarm-600" />
                  Friendlists require a free TableFolk account
                </div>
                <p className="mt-0.5 text-xs font-semibold text-espresso-soft">
                  Save your guest profile in 10 seconds to add friends, see when they&apos;re
                  playing, and hop straight into their café.
                </p>
              </div>
              {onOpenUpgradeModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUpgradeModal();
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sage-700"
                >
                  <UserCheck className="h-4 w-4" /> Save Account
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-oat-200 bg-oat-100/60 px-4 py-2.5">
          {(
            [
              ["friends", "Friends", overview.friends.length, false],
              ["requests", "Requests", overview.incoming.length, overview.incoming.length > 0],
              ["add", "Add Friend", 0, false],
            ] as const
          ).map(([id, label, count, highlight]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                tab === id
                  ? "bg-sage-500 text-white shadow-sm"
                  : "bg-white text-espresso-soft hover:bg-oat-200"
              }`}
            >
              <span>{label}</span>
              {count > 0 && (
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold ${
                    highlight
                      ? "bg-terracotta-500 text-white"
                      : tab === id
                        ? "bg-white/25 text-white"
                        : "bg-oat-200 text-espresso"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Inline Feedback */}
        {notice && (
          <div
            role="status"
            className="mx-4 mt-3 rounded-xl border border-sage-300 bg-sage-100 px-3.5 py-2 text-xs font-bold text-sage-700"
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mx-4 mt-3 rounded-xl border border-terracotta-500/30 bg-terracotta-100 px-3.5 py-2 text-xs font-bold text-terracotta-700"
          >
            {error}
          </div>
        )}

        {/* Tab Body */}
        <div className="min-h-[260px] flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {tab === "friends" && (
            <>
              {loading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs font-bold text-espresso-muted">
                  <LoaderCircle className="h-6 w-6 animate-spin text-sage-500" />
                  Loading friends...
                </div>
              ) : profile.isGuest ? (
                <div className="rounded-2xl border border-dashed border-oat-300 bg-white/70 p-6 text-center">
                  <Users className="mx-auto h-9 w-9 text-espresso-muted/60" />
                  <p className="mt-2 font-display text-base font-bold text-espresso">
                    Playing as a Guest
                  </p>
                  <p className="mt-1 text-xs text-espresso-soft">
                    Create your free account to start adding TableFolk friends!
                  </p>
                </div>
              ) : sortedFriends.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-oat-300 bg-white/70 p-6 text-center">
                  <Users className="mx-auto h-9 w-9 text-sage-500/70" />
                  <p className="mt-2 font-display text-base font-bold text-espresso">
                    No café friends yet
                  </p>
                  <p className="mt-1 text-xs text-espresso-soft">
                    Search by player name to send a friend request and jump into matches together.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("add")}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-sage-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Find Friends
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sortedFriends.map((f) => {
                    const sameCafe = isSameCafe(f.presence);
                    const joinable = !sameCafe && canJoinPresence(f.presence);
                    const confirming = confirmUnfriendId === f.friendshipId;
                    return (
                      <div
                        key={f.friendshipId}
                        className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-oat-300 bg-white p-3 shadow-sm transition hover:border-sage-300"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenProfile(f.userId);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="relative shrink-0">
                            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-oat-100 ring-2 ring-oat-200">
                              <AvatarSvg config={f.avatarConfig} size={40} />
                            </div>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${
                                f.presence.status === "in-cafe"
                                  ? "bg-emerald-500"
                                  : f.presence.status === "in-game"
                                    ? "bg-amberwarm-400"
                                    : "bg-oat-300"
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-display text-sm font-bold text-espresso hover:text-sage-700">
                              {f.displayName}
                            </div>
                            <div className="mt-0.5">
                              <PresenceBadge presence={f.presence} />
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {sameCafe && (
                            <span className="inline-flex items-center gap-1 rounded-xl bg-sage-100 px-2.5 py-1.5 text-[11px] font-bold text-sage-700">
                              <Coffee className="h-3.5 w-3.5" /> Here
                            </span>
                          )}
                          {joinable && (
                            <button
                              type="button"
                              onClick={() => {
                                onJoinFriendCafe?.(f.presence);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-sage-700"
                            >
                              <Coffee className="h-3.5 w-3.5" /> Join Café
                            </button>
                          )}
                          {confirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyId === f.friendshipId}
                                onClick={() =>
                                  void handleRemove(
                                    f.friendshipId,
                                    `Removed ${f.displayName} from friends.`
                                  )
                                }
                                className="rounded-xl bg-terracotta-500 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-terracotta-700 disabled:opacity-50"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmUnfriendId(null)}
                                className="rounded-xl bg-oat-200 px-2 py-1.5 text-[11px] font-bold text-espresso"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title={`Unfriend ${f.displayName}`}
                              aria-label={`Unfriend ${f.displayName}`}
                              onClick={() => setConfirmUnfriendId(f.friendshipId)}
                              className="rounded-xl p-2 text-espresso-muted transition hover:bg-terracotta-100 hover:text-terracotta-700"
                            >
                              <UserMinus className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === "requests" && (
            <>
              {profile.isGuest ? (
                <div className="rounded-2xl border border-dashed border-oat-300 bg-white/70 p-6 text-center text-xs font-semibold text-espresso-soft">
                  Save your account to send and receive friend requests.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Incoming Requests */}
                  <div>
                    <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-espresso-muted">
                      Incoming ({overview.incoming.length})
                    </h3>
                    {overview.incoming.length === 0 ? (
                      <p className="rounded-2xl bg-oat-100 px-4 py-3 text-xs font-semibold text-espresso-muted">
                        No incoming friend requests right now.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {overview.incoming.map((req) => (
                          <div
                            key={req.friendshipId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-oat-300 bg-white p-3"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProfile(req.userId);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-oat-100">
                                <AvatarSvg config={req.avatarConfig} size={36} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-display text-sm font-bold text-espresso">
                                  {req.displayName}
                                </div>
                                <PresenceBadge presence={req.presence} />
                              </div>
                            </button>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === req.friendshipId}
                                onClick={() => void handleAccept(req)}
                                className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" /> Accept
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.friendshipId}
                                onClick={() => void handleDecline(req)}
                                className="inline-flex items-center gap-1 rounded-xl bg-oat-200 px-3 py-1.5 text-xs font-bold text-espresso hover:bg-terracotta-100 hover:text-terracotta-700 disabled:opacity-50"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Outgoing Requests */}
                  <div>
                    <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-espresso-muted">
                      Sent ({overview.outgoing.length})
                    </h3>
                    {overview.outgoing.length === 0 ? (
                      <p className="rounded-2xl bg-oat-100 px-4 py-3 text-xs font-semibold text-espresso-muted">
                        No outgoing pending requests.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {overview.outgoing.map((req) => (
                          <div
                            key={req.friendshipId}
                            className="flex items-center justify-between gap-2 rounded-2xl border border-oat-300 bg-white p-3"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProfile(req.userId);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-oat-100">
                                <AvatarSvg config={req.avatarConfig} size={36} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-display text-sm font-bold text-espresso">
                                  {req.displayName}
                                </div>
                                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-espresso-muted">
                                  <Clock className="h-3 w-3" /> Pending response
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.friendshipId}
                              onClick={() =>
                                void handleRemove(
                                  req.friendshipId,
                                  `Canceled request to ${req.displayName}.`
                                )
                              }
                              className="shrink-0 rounded-xl bg-oat-200 px-3 py-1.5 text-xs font-bold text-espresso hover:bg-terracotta-100 hover:text-terracotta-700 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "add" && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-muted" />
                <input
                  type="text"
                  aria-label="Search registered players by display name"
                  value={query}
                  disabled={profile.isGuest}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    profile.isGuest
                      ? "Save your account to search players..."
                      : "Search players by display name..."
                  }
                  maxLength={32}
                  className="w-full rounded-2xl border border-oat-300 bg-white py-2.5 pl-10 pr-4 text-sm font-semibold text-espresso outline-none focus:border-sage-500 disabled:bg-oat-100 disabled:text-espresso-muted"
                />
                {searching && (
                  <LoaderCircle className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-sage-500" />
                )}
              </div>

              {!profile.isGuest && query.trim().length > 0 && (
                <div className="space-y-2">
                  {results.map((u) => (
                    <div
                      key={u.userId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-oat-300 bg-white p-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProfile(u.userId);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-oat-100">
                          <AvatarSvg config={u.avatarConfig} size={36} />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-display text-sm font-bold text-espresso hover:text-sage-700">
                            {u.displayName}
                          </div>
                          {u.bio ? (
                            <div className="truncate text-[11px] text-espresso-soft">
                              {u.bio}
                            </div>
                          ) : (
                            <PresenceBadge presence={u.presence} />
                          )}
                        </div>
                      </button>

                      <div className="shrink-0">
                        {u.relationship === "friends" ? (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-sage-100 px-3 py-1.5 text-xs font-extrabold text-sage-700">
                            <Check className="h-3.5 w-3.5" /> Friends
                          </span>
                        ) : u.relationship === "outgoing" ? (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-oat-200 px-3 py-1.5 text-xs font-bold text-espresso-soft">
                            <Clock className="h-3.5 w-3.5" /> Pending
                          </span>
                        ) : u.relationship === "incoming" ? (
                          <button
                            type="button"
                            disabled={busyId === u.userId}
                            onClick={() => void handleAcceptSearchResult(u)}
                            className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" /> Accept
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === u.userId}
                            onClick={() => void handleSendRequest(u.userId, u.displayName)}
                            className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700 disabled:opacity-50"
                          >
                            <UserPlus className="h-3.5 w-3.5" /> Send Request
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {hasSearched && !searching && results.length === 0 && (
                    <p className="rounded-2xl bg-oat-100 px-4 py-4 text-center text-xs font-semibold text-espresso-muted">
                      No registered players found matching &ldquo;{query.trim()}&rdquo;.
                    </p>
                  )}
                </div>
              )}

              {/* People currently in the same café */}
              {query.trim().length === 0 && otherCafeVisitors.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-espresso-muted">
                    In this Café right now ({otherCafeVisitors.length})
                  </h3>
                  <div className="space-y-2">
                    {otherCafeVisitors.map((v) => {
                      const alreadyFriend = overview.friends.some(
                        (f) => f.userId === v.userId
                      );
                      const alreadySent = overview.outgoing.some(
                        (f) => f.userId === v.userId
                      );
                      return (
                        <div
                          key={v.userId}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-oat-300 bg-white p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProfile(v.userId);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-oat-100">
                              <AvatarSvg config={v.avatarConfig} size={34} />
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-display text-sm font-bold text-espresso hover:text-sage-700">
                                {v.displayName}
                              </div>
                              <div className="text-[11px] font-semibold text-sage-700">
                                {v.inGameSessionId
                                  ? "In a match"
                                  : v.seatedTableId
                                    ? "Seated at a table"
                                    : "Hanging out here"}
                              </div>
                            </div>
                          </button>

                          {!profile.isGuest && !alreadyFriend && !alreadySent ? (
                            <button
                              type="button"
                              disabled={busyId === v.userId}
                              onClick={() => void handleSendRequest(v.userId, v.displayName)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700 disabled:opacity-50"
                            >
                              <UserPlus className="h-3.5 w-3.5" /> Add
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProfile(v.userId);
                              }}
                              className="shrink-0 rounded-xl bg-oat-100 px-3 py-1.5 text-xs font-bold text-espresso hover:bg-oat-200"
                            >
                              Profile
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {query.trim().length === 0 && otherCafeVisitors.length === 0 && !profile.isGuest && (
                <div className="rounded-2xl bg-oat-100 p-5 text-center text-xs font-semibold text-espresso-muted">
                  Type a registered player&apos;s display name above to send a friend request.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
