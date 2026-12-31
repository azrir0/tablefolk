"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  Check,
  Clock,
  Coffee,
  Edit3,
  Flame,
  Gamepad2,
  KeyRound,
  LoaderCircle,
  LogOut,
  Palette,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  getGameDisplayName,
  validateDisplayName,
  validateSafeText,
  type FriendPresenceDTO,
  type PlayerAchievementsSummaryDTO,
  type PlayerProfileStatsDTO,
  type UserProfileDTO,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import {
  acceptFriendRequest,
  changeAccountPassword,
  clearStoredToken,
  deleteMyAccount,
  fetchEconomySummary,
  fetchMyAchievements,
  fetchMyProfile,
  fetchPlayerAchievements,
  fetchPlayerProfileStats,
  getStoredToken,
  removeFriend,
  revokeAllSessions,
  saveMyAvatar,
  sendFriendRequest,
  updateMyProfile,
} from "@/lib/api";
import {
  getAvatarFrameStyle,
  getEquippedTitleMeta,
} from "@/lib/cosmeticVisuals";
import { TrophyShowcase } from "./AchievementRewards";
import { AchievementsModal } from "./AchievementsModal";
import { AvatarCustomizerModal } from "./AvatarCustomizerModal";
import { Dialog } from "./Dialog";
import { GameIcon, gameSlugToIconName } from "./GameIcons";
import { useSearchParams } from "next/navigation";

function formatMemberSince(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Recently joined";
  return `Member since ${date.toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  })}`;
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function LiveStatusPill({ presence }: { presence: FriendPresenceDTO }) {
  if (presence.status === "in-game") {
    const gameName = presence.gameSlug
      ? getGameDisplayName(presence.gameSlug, presence.gameTitle ?? undefined)
      : presence.gameTitle || "a game";
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amberwarm-100 px-2.5 py-1 text-xs font-extrabold text-amberwarm-600">
        <Gamepad2 className="h-3.5 w-3.5 shrink-0" />
        <span>Playing {gameName}</span>
      </span>
    );
  }
  if (presence.status === "in-cafe") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-sage-100 px-2.5 py-1 text-xs font-extrabold text-sage-700">
        <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-200" />
        <span>Online · {presence.cafeName || "Sunlit Oak Café"}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-oat-200 px-2.5 py-1 text-xs font-bold text-espresso-muted">
      <span className="h-2 w-2 rounded-full bg-espresso-muted/50" />
      <span>Offline</span>
    </span>
  );
}

export interface ProfileStatsViewProps {
  userId: string;
  viewer: UserProfileDTO | null;
  currentCafeRoomId?: string;
  onEconomyChanged?: () => void;
  onProfileUpdated?: (updated: UserProfileDTO) => void;
  onCustomizeAvatar?: () => void;
  onJoinFriendCafe?: (presence: FriendPresenceDTO) => void;
  onOpenUpgradeModal?: () => void;
  onAccountSignedOut?: () => void;
  onAccountDeleted?: () => void;
  onClose?: () => void;
  standalone?: boolean;
}

export function ProfileStatsView({
  userId,
  viewer,
  currentCafeRoomId,
  onEconomyChanged,
  onProfileUpdated,
  onCustomizeAvatar,
  onJoinFriendCafe,
  onOpenUpgradeModal,
  onAccountSignedOut,
  onAccountDeleted,
  onClose,
  standalone = false,
}: ProfileStatsViewProps) {
  const [data, setData] = useState<PlayerProfileStatsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftBio, setDraftBio] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Account & Security states (own profile only)
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [ownBeans, setOwnBeans] = useState<number | null>(null);
  const [achievements, setAchievements] = useState<PlayerAchievementsSummaryDTO | null>(null);
  const [showTrophyCase, setShowTrophyCase] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const profile = await fetchPlayerProfileStats(userId);
      setData(profile);
      setDraftName(profile.displayName);
      setDraftBio(profile.bio || "");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const isOwnProfile = Boolean(
    data && (data.friendshipStatus === "self" || viewer?.userId === data.userId)
  );

  const notifyEconomy = useRef(onEconomyChanged);
  useEffect(() => { notifyEconomy.current = onEconomyChanged; }, [onEconomyChanged]);
  const playerId = data?.userId;
  const guest = data?.isGuest;
  useEffect(() => {
    setAchievements(null);
    setOwnBeans(null);
    setShowTrophyCase(false);
    if (!playerId) return;
    let cancelled = false;
    const sync = isOwnProfile && !guest && Boolean(getStoredToken());
    const request = sync ? fetchMyAchievements() : fetchPlayerAchievements(playerId);
    request.then(result => {
      if (cancelled) return;
      setAchievements(result);
      if (sync && result.newlyUnlockedIds.length) notifyEconomy.current?.();
    }).catch(() => {
      // The full case offers a retry even if the showcase is unavailable.
    }).finally(() => {
      // History sync can award Beans. Read the wallet only after that transaction.
      if (!sync || cancelled) return;
      fetchEconomySummary().then(wallet => {
        if (!cancelled) setOwnBeans(wallet.wallet.beans);
      }).catch(() => {});
    });
    return () => { cancelled = true; };
  }, [isOwnProfile, playerId, guest]);

  function showTempNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3200);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = draftName.trim();
    const nameCheck = validateDisplayName(trimmedName);
    if (!nameCheck.ok) {
      setFormError(
        nameCheck.reason || "Please choose a family-friendly display name (2–24 characters)."
      );
      return;
    }

    const trimmedBio = draftBio.trim();
    if (trimmedBio.length > 0) {
      const bioCheck = validateSafeText(trimmedBio, "Bio");
      if (!bioCheck.ok) {
        setFormError(
          bioCheck.reason || "Please keep your bio welcoming and family-friendly."
        );
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await updateMyProfile({
        displayName: trimmedName,
        bio: trimmedBio,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              displayName: updated.displayName,
              bio: updated.bio ?? trimmedBio,
              avatarConfig: updated.avatarConfig,
            }
          : prev
      );
      onProfileUpdated?.(updated);
      setEditing(false);
      showTempNotice("Profile updated!");
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddFriend() {
    if (!data) return;
    setActionBusy(true);
    setFormError(null);
    try {
      const res = await sendFriendRequest(data.userId);
      setData((prev) =>
        prev
          ? {
              ...prev,
              friendshipStatus: res.autoAccepted ? "friends" : "outgoing",
              friendshipId: res.friendship.friendshipId,
            }
          : prev
      );
      showTempNotice(
        res.autoAccepted
          ? `You and ${data.displayName} are now friends!`
          : `Friend request sent to ${data.displayName}!`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleAcceptFriend() {
    if (!data?.friendshipId) return;
    setActionBusy(true);
    try {
      await acceptFriendRequest(data.friendshipId);
      setData((prev) =>
        prev ? { ...prev, friendshipStatus: "friends" } : prev
      );
      showTempNotice(`You and ${data.displayName} are now friends!`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCancelOrUnfriend() {
    if (!data?.friendshipId) return;
    setActionBusy(true);
    try {
      await removeFriend(data.friendshipId);
      setData((prev) =>
        prev ? { ...prev, friendshipStatus: "none", friendshipId: null } : prev
      );
      showTempNotice("Friend status updated.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setSecurityError(null);
    if (newPassword.length < 6) {
      setSecurityError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecurityError("New passwords do not match.");
      return;
    }
    setSecurityBusy(true);
    try {
      const res = await changeAccountPassword(
        newPassword,
        viewer?.hasPassword ? currentPassword : undefined
      );
      onProfileUpdated?.(res.profile);
      setShowPasswordForm(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      showTempNotice("Password updated and all other sessions signed out.");
    } catch (err) {
      setSecurityError((err as Error).message);
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleRevokeSessions() {
    setSecurityError(null);
    setSecurityBusy(true);
    try {
      const res = await revokeAllSessions();
      onProfileUpdated?.(res.profile);
      showTempNotice("Signed out on all other browsers and devices.");
    } catch (err) {
      setSecurityError((err as Error).message);
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setSecurityError(null);
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      setSecurityError('Please type "DELETE" to permanently remove your account.');
      return;
    }
    setSecurityBusy(true);
    try {
      await deleteMyAccount(
        deleteConfirmText.trim(),
        !data?.isGuest && viewer?.hasPassword ? deletePassword : undefined
      );
      onClose?.();
      onAccountDeleted?.();
    } catch (err) {
      setSecurityError((err as Error).message);
      setSecurityBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm font-bold text-espresso-muted">
        <LoaderCircle className="h-7 w-7 animate-spin text-sage-500" />
        Loading player profile...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 text-center">
        <p className="font-display text-lg font-bold text-espresso">
          Couldn&apos;t load profile
        </p>
        <p className="mt-1 text-xs font-semibold text-terracotta-700">
          {error || "Player not found."}
        </p>
        <button
          type="button"
          onClick={() => void loadProfile()}
          className="mt-4 rounded-xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-sage-700"
        >
          Try Again
        </button>
      </div>
    );
  }

  const favoriteGameLabel = data.overall.favoriteGameSlug
    ? getGameDisplayName(
        data.overall.favoriteGameSlug,
        data.overall.favoriteGameTitle ?? undefined
      )
    : "None yet";

  const sameCafe = Boolean(
    currentCafeRoomId &&
      data.presence.cafeRoomId &&
      data.presence.cafeRoomId === currentCafeRoomId
  );
  const canJoinCafe = Boolean(
    !isOwnProfile &&
      !sameCafe &&
      data.presence.status !== "offline" &&
      onJoinFriendCafe &&
      (data.presence.isPrivateCafe
        ? Boolean(data.presence.accessCode)
        : Boolean(data.presence.cafeRoomId))
  );

  const avatarFrame = getAvatarFrameStyle(data.avatarConfig.frame);
  const equippedTitle = getEquippedTitleMeta(data.avatarConfig.title);

  return (
    <div className={standalone ? "space-y-6" : "space-y-5"}>
      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-sage-300 bg-sage-100 px-4 py-2.5 text-xs font-extrabold text-sage-700"
        >
          {notice}
        </div>
      )}

      {/* Hero Profile Card */}
      <div className="rounded-3xl border border-oat-300 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {/* Avatar Medallion (with equipped cosmetic Frame) */}
          <div className="flex flex-col items-center gap-2 sm:shrink-0">
            <div
              className={`relative flex h-24 w-24 items-center justify-center rounded-full transition-all ${avatarFrame.containerClass}`}
            >
              <AvatarSvg config={data.avatarConfig} size={86} />
            </div>
            {avatarFrame.badgeText && (
              <span className="rounded-full bg-oat-100 px-2.5 py-0.5 text-[10px] font-extrabold text-espresso-muted">
                {avatarFrame.badgeText}
              </span>
            )}
            {isOwnProfile && onCustomizeAvatar && (
              <button
                type="button"
                onClick={onCustomizeAvatar}
                className="inline-flex items-center gap-1 rounded-xl bg-oat-100 px-3 py-1.5 text-xs font-extrabold text-espresso transition hover:bg-oat-200"
              >
                <Palette className="h-3.5 w-3.5 text-sage-700" /> Customize Avatar
              </button>
            )}
          </div>

          {/* Info & Actions */}
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h2 className="truncate font-display text-2xl font-bold text-espresso">
                {data.displayName}
              </h2>
              {equippedTitle && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold shadow-sm"
                  style={equippedTitle.style}
                >
                  <span>{equippedTitle.icon}</span>
                  <span>{equippedTitle.label}</span>
                </span>
              )}
              {data.isGuest ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amberwarm-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amberwarm-600">
                  Guest
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2.5 py-0.5 text-[11px] font-extrabold text-sage-700">
                  <ShieldCheck className="h-3.5 w-3.5" /> Registered
                </span>
              )}
              {isOwnProfile && ownBeans !== null && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amberwarm-400 bg-amberwarm-100 px-2.5 py-0.5 text-[11px] font-extrabold text-espresso">
                  <Coffee className="h-3 w-3 text-amberwarm-600" />
                  {ownBeans.toLocaleString()} Beans
                </span>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-espresso-muted sm:justify-start">
              <LiveStatusPill presence={data.presence} />
              <span>· {formatMemberSince(data.createdAt)}</span>
            </div>

            {!editing ? (
              <div className="mt-3">
                <p className="text-sm font-semibold text-espresso-soft">
                  {data.bio
                    ? data.bio
                    : isOwnProfile
                      ? "Add a short bio so other café regulars know your favorite games!"
                      : "No bio written yet."}
                </p>

                <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  {isOwnProfile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftName(data.displayName);
                          setDraftBio(data.bio || "");
                          setFormError(null);
                          setEditing(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-oat-200 px-3.5 py-2 text-xs font-extrabold text-espresso transition hover:bg-oat-300"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit Name &amp; Bio
                      </button>
                      {data.isGuest && onOpenUpgradeModal && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose?.();
                            onOpenUpgradeModal();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-sage-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sage-700"
                        >
                          <UserCheck className="h-3.5 w-3.5" /> Save Account for Leaderboard
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {!data.isGuest && viewer && !viewer.isGuest && (
                        <>
                          {data.friendshipStatus === "friends" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-xl bg-sage-100 px-3.5 py-2 text-xs font-extrabold text-sage-700">
                              <Check className="h-3.5 w-3.5" /> Friends
                            </span>
                          ) : data.friendshipStatus === "outgoing" ? (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleCancelOrUnfriend()}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-oat-200 px-3.5 py-2 text-xs font-extrabold text-espresso hover:bg-terracotta-100 hover:text-terracotta-700 disabled:opacity-50"
                            >
                              <Clock className="h-3.5 w-3.5" /> Pending · Cancel
                            </button>
                          ) : data.friendshipStatus === "incoming" ? (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleAcceptFriend()}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-sage-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" /> Accept Friend Request
                            </button>
                          ) : data.friendshipStatus === "none" ? (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleAddFriend()}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-sage-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700 disabled:opacity-50"
                            >
                              <UserPlus className="h-3.5 w-3.5" /> Add Friend
                            </button>
                          ) : null}
                        </>
                      )}

                      {!data.isGuest && (!viewer || viewer.isGuest) && onOpenUpgradeModal && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose?.();
                            onOpenUpgradeModal();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-100 px-3.5 py-2 text-xs font-extrabold text-amberwarm-600 hover:bg-amberwarm-400 hover:text-espresso"
                        >
                          <UserPlus className="h-3.5 w-3.5" /> Save account to add friends
                        </button>
                      )}

                      {canJoinCafe && (
                        <button
                          type="button"
                          onClick={() => {
                            onJoinFriendCafe?.(data.presence);
                            onClose?.();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3.5 py-2 text-xs font-extrabold text-espresso shadow-sm hover:brightness-95"
                        >
                          <Coffee className="h-3.5 w-3.5" /> Join Café
                        </button>
                      )}
                      {sameCafe && (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-sage-100 px-3 py-2 text-xs font-bold text-sage-700">
                          <Coffee className="h-3.5 w-3.5" /> In your café
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveEdit} className="mt-3 space-y-2.5 text-left">
                <div>
                  <label
                    htmlFor="profile-edit-name"
                    className="mb-1 block text-xs font-extrabold text-espresso-muted"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-edit-name"
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    minLength={2}
                    maxLength={24}
                    required
                    className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-sm font-bold text-espresso outline-none focus:border-sage-500"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-extrabold text-espresso-muted">
                    <label htmlFor="profile-edit-bio">Bio</label>
                    <span>{draftBio.length}/180</span>
                  </div>
                  <textarea
                    id="profile-edit-bio"
                    value={draftBio}
                    onChange={(e) => setDraftBio(e.target.value)}
                    maxLength={180}
                    rows={2}
                    placeholder="Share your favorite café games or table vibe..."
                    className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-sm font-semibold text-espresso outline-none focus:border-sage-500"
                  />
                </div>
                {formError && (
                  <p
                    role="alert"
                    className="rounded-xl bg-terracotta-100 px-3 py-2 text-xs font-extrabold text-terracotta-700"
                  >
                    {formError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setEditing(false);
                      setFormError(null);
                    }}
                    className="rounded-xl px-3.5 py-2 text-xs font-bold text-espresso-soft hover:bg-oat-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700 disabled:opacity-60"
                  >
                    {saving ? (
                      <>
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Saving...
                      </>
                    ) : (
                      "Save Profile"
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Stat Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-2xl border border-oat-300 bg-white p-3.5 text-center shadow-sm">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-espresso-muted">
            Matches
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-espresso">
            {data.overall.gamesPlayed}
          </div>
        </div>

        <div className="rounded-2xl border border-oat-300 bg-white p-3.5 text-center shadow-sm">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-espresso-muted">
            Wins
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-sage-700">
            {data.overall.wins}
          </div>
        </div>

        <div className="rounded-2xl border border-oat-300 bg-white p-3.5 text-center shadow-sm">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-espresso-muted">
            Win Rate
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-espresso">
            {Math.round(data.overall.winRate)}%
          </div>
        </div>

        <div className="rounded-2xl border border-oat-300 bg-white p-3.5 text-center shadow-sm">
          <div className="flex items-center justify-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-espresso-muted">
            <Flame className="h-3.5 w-3.5 text-amberwarm-600" /> Best Streak
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-amberwarm-600">
            {data.overall.bestWinStreak}
          </div>
          {data.overall.currentWinStreak > 0 && (
            <div className="text-[10px] font-bold text-sage-700">
              Current: {data.overall.currentWinStreak}
            </div>
          )}
        </div>

        <div className="col-span-2 rounded-2xl border border-oat-300 bg-white p-3.5 text-center shadow-sm sm:col-span-1">
          <div className="flex items-center justify-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-espresso-muted">
            <Award className="h-3.5 w-3.5 text-sage-700" /> Favorite
          </div>
          <div className="mt-1 truncate font-display text-base font-bold text-espresso sm:text-sm">
            {favoriteGameLabel}
          </div>
        </div>
      </div>

      <TrophyShowcase summary={achievements} own={isOwnProfile} onOpen={() => setShowTrophyCase(true)} />
      {showTrophyCase && (
        <AchievementsModal
          profile={viewer}
          targetUserId={data.userId}
          targetDisplayName={data.displayName}
          initialSummary={achievements ?? undefined}
          onEconomyChanged={onEconomyChanged}
          onOpenUpgradeModal={onOpenUpgradeModal}
          onClose={() => setShowTrophyCase(false)}
        />
      )}

      {/* Per-Game Stats Table */}
      <section className="rounded-3xl border border-oat-300 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
            <Trophy className="h-4 w-4 text-amberwarm-600" /> Game Breakdown
          </h3>
          <span className="text-[11px] font-bold text-espresso-muted">
            Competitive matches only
          </span>
        </div>

        {data.perGame.length === 0 ? (
          <p className="rounded-2xl bg-oat-100 px-4 py-5 text-center text-xs font-semibold text-espresso-muted">
            No finished matches yet. Sit at any café table to record your game stats!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-oat-200 text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                  <th className="py-2 pr-3">Game</th>
                  <th className="px-2 py-2 text-right">Played</th>
                  <th className="px-2 py-2 text-right">Wins</th>
                  <th className="px-2 py-2 text-right">Win %</th>
                  <th className="pl-2 py-2 text-right">Best</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-oat-100">
                {data.perGame.map((g) => (
                  <tr key={g.gameSlug} className="font-bold text-espresso">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <GameIcon
                          name={gameSlugToIconName(g.gameSlug)}
                          className="h-4 w-4 shrink-0"
                        />
                        <span className="truncate">
                          {getGameDisplayName(g.gameSlug, g.gameTitle)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right text-espresso-soft">
                      {g.gamesPlayed}
                    </td>
                    <td className="px-2 py-2.5 text-right text-sage-700">
                      {g.wins}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {Math.round(g.winRate)}%
                    </td>
                    <td className="pl-2 py-2.5 text-right text-amberwarm-600">
                      {g.bestScore.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Matches Feed */}
      <section className="rounded-3xl border border-oat-300 bg-white p-4 shadow-sm sm:p-5">
        <h3 className="mb-3 flex items-center gap-2 font-display text-base font-bold text-espresso">
          <Sparkles className="h-4 w-4 text-sage-700" /> Recent Matches
        </h3>

        {data.recentMatches.length === 0 ? (
          <p className="rounded-2xl bg-oat-100 px-4 py-5 text-center text-xs font-semibold text-espresso-muted">
            Your last 10 completed café matches will appear here.
          </p>
        ) : (
          <div className="space-y-2">
            {data.recentMatches.map((m) => (
              <div
                key={m.sessionId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-oat-200 bg-oat-50/70 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`inline-flex w-12 shrink-0 items-center justify-center rounded-lg py-1 text-[10px] font-extrabold uppercase ${
                      m.isWinner
                        ? "bg-sage-500 text-white"
                        : "bg-oat-200 text-espresso-soft"
                    }`}
                  >
                    {m.isWinner ? "Win" : "Loss"}
                  </span>
                  <GameIcon
                    name={gameSlugToIconName(m.gameSlug)}
                    className="h-4 w-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-espresso">
                      {getGameDisplayName(m.gameSlug, m.gameTitle)}
                    </div>
                    <div className="text-[11px] font-semibold text-espresso-muted">
                      {m.playerCount} players
                      {m.roleRevealed ? ` · ${m.roleRevealed}` : ""}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-xs font-extrabold text-espresso">
                    {m.score.toLocaleString()} pts
                  </div>
                  <div className="text-[10px] font-semibold text-espresso-muted">
                    {formatRelativeTime(m.playedAt)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Account & Security (Own Profile Only) */}
      {isOwnProfile && (
        <section className="rounded-3xl border border-oat-300 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-espresso">
              <KeyRound className="h-4 w-4 text-sage-700" /> Account &amp; Security
            </h3>
            <span className="text-[11px] font-bold text-espresso-muted">
              {data.isGuest
                ? "Guest session"
                : viewer?.hasGoogle && viewer?.hasPassword
                  ? "Email & Google linked"
                  : viewer?.hasGoogle
                    ? "Google account"
                    : "Email & Password"}
            </span>
          </div>

          {viewer?.email && (
            <p className="mb-3 text-xs font-semibold text-espresso-soft">
              Signed in as <strong className="text-espresso">{viewer.email}</strong>
            </p>
          )}

          {securityError && (
            <p
              role="alert"
              className="mb-3 rounded-xl bg-terracotta-100 px-3 py-2 text-xs font-extrabold text-terracotta-700"
            >
              {securityError}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {!data.isGuest && (
              <button
                type="button"
                disabled={securityBusy}
                onClick={() => {
                  setSecurityError(null);
                  setShowDeleteConfirm(false);
                  setShowPasswordForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-oat-200 px-3.5 py-2 text-xs font-extrabold text-espresso hover:bg-oat-300 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {viewer?.hasPassword ? "Change Password" : "Set a Password"}
              </button>
            )}

            <button
              type="button"
              disabled={securityBusy}
              onClick={() => void handleRevokeSessions()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-oat-200 px-3.5 py-2 text-xs font-extrabold text-espresso hover:bg-oat-300 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out Other Devices
            </button>

            {onAccountSignedOut && (
              <button
                type="button"
                disabled={securityBusy}
                onClick={() => {
                  clearStoredToken();
                  onClose?.();
                  onAccountSignedOut();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-oat-300 bg-oat-50 px-3.5 py-2 text-xs font-extrabold text-espresso-soft hover:bg-oat-200 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            )}

            <button
              type="button"
              disabled={securityBusy}
              onClick={() => {
                setSecurityError(null);
                setShowPasswordForm(false);
                setShowDeleteConfirm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-terracotta-100 px-3.5 py-2 text-xs font-extrabold text-terracotta-700 hover:bg-terracotta-500 hover:text-white disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Account
            </button>
          </div>

          {showPasswordForm && !data.isGuest && (
            <form
              onSubmit={handleChangePassword}
              className="mt-4 space-y-2.5 rounded-2xl border border-oat-200 bg-oat-50 p-3.5"
            >
              {viewer?.hasPassword && (
                <div>
                  <label
                    htmlFor="sec-cur-pass"
                    className="mb-1 block text-xs font-extrabold text-espresso-muted"
                  >
                    Current Password
                  </label>
                  <input
                    id="sec-cur-pass"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full rounded-xl border border-oat-300 bg-white px-3 py-2 text-sm font-semibold text-espresso outline-none focus:border-sage-500"
                  />
                </div>
              )}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sec-new-pass"
                    className="mb-1 block text-xs font-extrabold text-espresso-muted"
                  >
                    New Password (6+ chars)
                  </label>
                  <input
                    id="sec-new-pass"
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    maxLength={100}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-oat-300 bg-white px-3 py-2 text-sm font-semibold text-espresso outline-none focus:border-sage-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sec-confirm-pass"
                    className="mb-1 block text-xs font-extrabold text-espresso-muted"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="sec-confirm-pass"
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    maxLength={100}
                    required
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full rounded-xl border border-oat-300 bg-white px-3 py-2 text-sm font-semibold text-espresso outline-none focus:border-sage-500"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswordForm(false)}
                  className="rounded-xl px-3 py-1.5 text-xs font-bold text-espresso-soft hover:bg-oat-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={securityBusy}
                  className="rounded-xl bg-sage-500 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700 disabled:opacity-50"
                >
                  {securityBusy ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          )}

          {showDeleteConfirm && (
            <form
              onSubmit={handleDeleteAccount}
              className="mt-4 space-y-2.5 rounded-2xl border border-terracotta-500/40 bg-terracotta-100/70 p-3.5"
            >
              <div className="flex items-start gap-2 text-xs font-bold text-terracotta-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  This permanently deletes your profile, avatar, friends list, and private cafés.
                  Past match logs will be anonymized. This cannot be undone.
                </span>
              </div>
              {!data.isGuest && viewer?.hasPassword && (
                <div>
                  <label
                    htmlFor="sec-del-pass"
                    className="mb-1 block text-xs font-extrabold text-terracotta-700"
                  >
                    Enter your password
                  </label>
                  <input
                    id="sec-del-pass"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full rounded-xl border border-terracotta-500/40 bg-white px-3 py-2 text-sm font-semibold text-espresso outline-none focus:border-terracotta-700"
                  />
                </div>
              )}
              <div>
                <label
                  htmlFor="sec-del-confirm"
                  className="mb-1 block text-xs font-extrabold text-terracotta-700"
                >
                  Type DELETE to confirm
                </label>
                <input
                  id="sec-del-confirm"
                  type="text"
                  autoComplete="off"
                  placeholder="DELETE"
                  required
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="w-full rounded-xl border border-terracotta-500/40 bg-white px-3 py-2 text-sm font-bold text-espresso outline-none focus:border-terracotta-700"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setDeleteConfirmText("");
                    setDeletePassword("");
                  }}
                  className="rounded-xl px-3 py-1.5 text-xs font-bold text-espresso-soft hover:bg-oat-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={securityBusy || deleteConfirmText.trim().toUpperCase() !== "DELETE"}
                  className="rounded-xl bg-terracotta-500 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-terracotta-700 disabled:opacity-50"
                >
                  {securityBusy ? "Deleting..." : "Permanently Delete Account"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}

export interface ProfileStatsModalProps {
  userId: string;
  viewer: UserProfileDTO | null;
  currentCafeRoomId?: string;
  onEconomyChanged?: () => void;
  onProfileUpdated?: (updated: UserProfileDTO) => void;
  onCustomizeAvatar?: () => void;
  onJoinFriendCafe?: (presence: FriendPresenceDTO) => void;
  onOpenUpgradeModal?: () => void;
  onAccountSignedOut?: () => void;
  onAccountDeleted?: () => void;
  onClose: () => void;
}

export function ProfileStatsModal({
  userId,
  viewer,
  currentCafeRoomId,
  onEconomyChanged,
  onProfileUpdated,
  onCustomizeAvatar,
  onJoinFriendCafe,
  onOpenUpgradeModal,
  onAccountSignedOut,
  onAccountDeleted,
  onClose,
}: ProfileStatsModalProps) {
  return (
    <Dialog label="Player Profile & Stats" onClose={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy">
        <div className="flex items-center justify-between border-b border-oat-200 px-5 py-4">
          <h2 className="font-display text-xl font-bold text-espresso">
            Player Profile &amp; Stats
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="rounded-xl p-1.5 text-espresso-muted hover:bg-oat-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <ProfileStatsView
            userId={userId}
            viewer={viewer}
            currentCafeRoomId={currentCafeRoomId}
            onEconomyChanged={onEconomyChanged}
            onProfileUpdated={onProfileUpdated}
            onCustomizeAvatar={onCustomizeAvatar}
            onJoinFriendCafe={onJoinFriendCafe}
            onOpenUpgradeModal={onOpenUpgradeModal}
            onAccountSignedOut={onAccountSignedOut}
            onAccountDeleted={onAccountDeleted}
            onClose={onClose}
          />
        </div>
      </div>
    </Dialog>
  );
}

export function ProfilePageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryUserId = searchParams.get("user")?.trim() || "";

  const [viewer, setViewer] = useState<UserProfileDTO | null>(null);
  const [checkedAuth, setCheckedAuth] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckedAuth(true);
      return;
    }
    fetchMyProfile()
      .then((p) => setViewer(p))
      .catch(() => setViewer(null))
      .finally(() => setCheckedAuth(true));
  }, []);

  const targetUserId = queryUserId || viewer?.userId || "";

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

  if (!checkedAuth && !queryUserId) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-20 text-sm font-bold text-espresso-muted">
        <LoaderCircle className="h-7 w-7 animate-spin text-sage-500" />
        Loading your profile...
      </div>
    );
  }

  if (!targetUserId) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-oat-300 bg-white p-8 text-center shadow-cozy">
        <Trophy className="mx-auto h-11 w-11 text-amberwarm-600" />
        <h1 className="mt-3 font-display text-2xl font-bold text-espresso">
          Your Café Profile &amp; Stats
        </h1>
        <p className="mt-2 text-sm text-espresso-soft">
          Sign in or enter Sunlit Oak Café to track your wins, win streaks, favorite
          games, and climb the registered leaderboard!
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-2xl bg-sage-500 px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-sage-700"
          >
            <Coffee className="h-4 w-4" /> Sign In / Enter Café
          </Link>
          <Link
            href="/leaderboard"
            className="inline-flex items-center gap-2 rounded-2xl bg-oat-200 px-5 py-3 text-sm font-extrabold text-espresso hover:bg-oat-300"
          >
            <Trophy className="h-4 w-4 text-amberwarm-600" /> View Leaderboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-espresso sm:text-4xl">
            {queryUserId && viewer?.userId !== queryUserId
              ? "Player Profile"
              : "My Profile & Stats"}
          </h1>
          <p className="mt-1 text-sm font-semibold text-espresso-soft">
            Stats update automatically after every finished tabletop match.
          </p>
        </div>
        <Link
          href="/leaderboard"
          className="inline-flex items-center gap-1.5 rounded-2xl border border-oat-300 bg-white px-4 py-2.5 text-xs font-extrabold text-espresso shadow-sm hover:bg-oat-100"
        >
          <Trophy className="h-4 w-4 text-amberwarm-600" /> Leaderboard
        </Link>
      </div>

      <ProfileStatsView
        key={`${targetUserId}-${refreshKey}`}
        userId={targetUserId}
        viewer={viewer}
        standalone
        onProfileUpdated={(updated) => setViewer(updated)}
        onCustomizeAvatar={
          viewer && viewer.userId === targetUserId
            ? () => setShowAvatarModal(true)
            : undefined
        }
        onJoinFriendCafe={handleJoinCafe}
        onOpenUpgradeModal={() => router.push("/cafe")}
        onAccountSignedOut={() => {
          setViewer(null);
          router.push("/");
        }}
        onAccountDeleted={() => {
          setViewer(null);
          router.push("/");
        }}
      />

      {showAvatarModal && viewer && (
        <AvatarCustomizerModal
          initialConfig={viewer.avatarConfig}
          initialDisplayName={viewer.displayName}
          onSave={async (cfg, name) => {
            const updated = await saveMyAvatar(cfg, name);
            setViewer(updated);
            setRefreshKey((k) => k + 1);
          }}
          onClose={() => setShowAvatarModal(false)}
        />
      )}
    </div>
  );
}
