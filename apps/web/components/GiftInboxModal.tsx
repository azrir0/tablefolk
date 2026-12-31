"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Coffee,
  Gift,
  LoaderCircle,
  Package,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import {
  getCosmeticById,
  type GiftDTO,
  type UserProfileDTO,
  type WalletDTO,
} from "@tablefolk/shared";
import { claimMyGift, fetchMyGifts } from "@/lib/api";
import { COSMETIC_CATEGORY_LABELS, RARITY_STYLES } from "@/lib/cosmeticVisuals";
import { soundEngine } from "@/lib/sound";
import { Dialog } from "./Dialog";

export interface GiftInboxModalProps {
  profile: UserProfileDTO;
  onGiftClaimed?: (result: {
    wallet: WalletDTO;
    ownedItemIds: string[];
    unclaimedRemaining: number;
  }) => void;
  onOpenBoutique?: (tab?: "wardrobe") => void;
  onOpenUpgradeModal?: () => void;
  onClose: () => void;
}

function formatGiftDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function GiftInboxModal({
  profile,
  onGiftClaimed,
  onOpenBoutique,
  onOpenUpgradeModal,
  onClose,
}: GiftInboxModalProps) {
  const [gifts, setGifts] = useState<GiftDTO[]>([]);
  const [loading, setLoading] = useState(!profile.isGuest);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{
    beans: number;
    unlockedIds: string[];
    senderLabel: string;
  } | null>(null);

  const loadGifts = useCallback(async () => {
    if (profile.isGuest) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchMyGifts();
      setGifts(list);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [profile.isGuest]);

  useEffect(() => {
    void loadGifts();
  }, [loadGifts]);

  const unclaimedGifts = useMemo(
    () => gifts.filter((g) => !g.claimedAt),
    [gifts]
  );
  const claimedGifts = useMemo(
    () => gifts.filter((g) => Boolean(g.claimedAt)),
    [gifts]
  );

  async function handleClaim(gift: GiftDTO) {
    if (claimingId) return;
    setClaimingId(gift.id);
    setError(null);
    try {
      const res = await claimMyGift(gift.id);
      const nextGifts = gifts.map((g) => (g.id === gift.id ? res.gift : g));
      setGifts(nextGifts);
      const remaining = nextGifts.filter((g) => !g.claimedAt).length;
      setCelebration({
        beans: res.gift.beansAmount,
        unlockedIds: res.unlockedItemIds,
        senderLabel: res.gift.senderLabel,
      });
      soundEngine.playVictory();
      onGiftClaimed?.({
        wallet: res.wallet,
        ownedItemIds: res.ownedItemIds,
        unclaimedRemaining: remaining,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setClaimingId(null);
    }
  }

  return (
    <Dialog label="Gift Inbox" onClose={onClose}>
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-oat-200 bg-white/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amberwarm-100 text-amberwarm-600 shadow-sm">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold leading-tight text-espresso">
                Gift Inbox
              </h2>
              <p className="text-xs font-semibold text-espresso-muted">
                {profile.isGuest
                  ? "Save your account to receive TableFolk gifts"
                  : unclaimedGifts.length > 0
                    ? `${unclaimedGifts.length} wrapped gift${unclaimedGifts.length === 1 ? "" : "s"} waiting for you!`
                    : "All caught up on your café parcels"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gift Inbox"
            className="rounded-xl p-1.5 text-espresso-muted hover:bg-oat-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Celebration Banner */}
        {celebration && (
          <div
            role="status"
            className="mx-4 mt-3 rounded-2xl border-2 border-amberwarm-400 bg-amberwarm-100/90 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 font-display text-sm font-bold text-espresso">
                  <Sparkles className="h-4 w-4 text-amberwarm-600" />
                  Gift Unwrapped from {celebration.senderLabel}!
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs font-extrabold">
                  {celebration.beans > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-espresso shadow-sm">
                      <Coffee className="h-3.5 w-3.5 text-amberwarm-600" /> +
                      {celebration.beans} Café Beans
                    </span>
                  )}
                  {celebration.unlockedIds.map((id) => {
                    const meta = getCosmeticById(id);
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-sage-700 shadow-sm"
                      >
                        {meta?.icon ?? "✨"} {meta?.name ?? id}
                      </span>
                    );
                  })}
                </div>
              </div>
              {celebration.unlockedIds.length > 0 && onOpenBoutique && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBoutique("wardrobe");
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-sage-700"
                >
                  <Package className="h-3.5 w-3.5" /> Wardrobe
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mx-4 mt-3 rounded-xl border border-terracotta-500/30 bg-terracotta-100 px-3.5 py-2 text-xs font-extrabold text-terracotta-700"
          >
            {error}
          </div>
        )}

        {/* Body */}
        <div className="min-h-[260px] flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {profile.isGuest ? (
            <div className="rounded-3xl border border-dashed border-oat-300 bg-white p-7 text-center">
              <Gift className="mx-auto h-10 w-10 text-amberwarm-600" />
              <h3 className="mt-2 font-display text-lg font-bold text-espresso">
                Save your account for Gift Parcels
              </h3>
              <p className="mt-1 text-xs font-semibold text-espresso-soft">
                Registered regulars receive Café Beans, community event rewards, and special cosmetic
                gifts straight in their inbox!
              </p>
              {onOpenUpgradeModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUpgradeModal();
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-sage-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
                >
                  <UserCheck className="h-4 w-4" /> Save Free Account
                </button>
              )}
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs font-bold text-espresso-muted">
              <LoaderCircle className="h-7 w-7 animate-spin text-sage-500" />
              Checking your café parcel shelf...
            </div>
          ) : gifts.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-oat-300 bg-white p-8 text-center">
              <Gift className="mx-auto h-10 w-10 text-oat-300" />
              <p className="mt-2 font-display text-base font-bold text-espresso">
                No gifts in your inbox yet
              </p>
              <p className="mt-1 text-xs font-semibold text-espresso-soft">
                When TableFolk sends you Café Beans or special cosmetics, they&apos;ll appear right
                here ready to unwrap!
              </p>
            </div>
          ) : (
            <>
              {/* Unclaimed Gifts */}
              {unclaimedGifts.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amberwarm-600">
                    Ready to Unwrap ({unclaimedGifts.length})
                  </h3>
                  {unclaimedGifts.map((gift) => (
                    <div
                      key={gift.id}
                      className="rounded-3xl border-2 border-amberwarm-400 bg-white p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 font-display text-base font-bold text-espresso">
                            <span aria-hidden="true">🎁</span>
                            <span>From {gift.senderLabel}</span>
                          </div>
                          <div className="text-[11px] font-semibold text-espresso-muted">
                            Sent {formatGiftDate(gift.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={claimingId === gift.id}
                          onClick={() => void handleClaim(gift)}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-sage-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sage-700 disabled:opacity-50"
                        >
                          {claimingId === gift.id ? (
                            <>
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Claiming...
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-3.5 w-3.5" /> Claim Gift 🎁
                            </>
                          )}
                        </button>
                      </div>

                      {gift.note && (
                        <blockquote className="mt-3 rounded-2xl border border-oat-200 bg-oat-50 px-3.5 py-2.5 text-xs font-semibold italic text-espresso-soft">
                          &ldquo;{gift.note}&rdquo;
                        </blockquote>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        {gift.beansAmount > 0 && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-amberwarm-400/70 bg-amberwarm-100 px-3 py-1.5 text-xs font-extrabold text-espresso">
                            <Coffee className="h-3.5 w-3.5 text-amberwarm-600" />+
                            {gift.beansAmount.toLocaleString()} Café Beans
                          </span>
                        )}
                        {gift.items.map((item) => {
                          const rarity = RARITY_STYLES[item.rarity];
                          return (
                            <span
                              key={item.id}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${rarity.pillClass}`}
                            >
                              <span>{item.icon}</span>
                              <span>{item.name}</span>
                              <span className="text-[10px] opacity-75">
                                ({COSMETIC_CATEGORY_LABELS[item.category]})
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {/* Claimed History */}
              {claimedGifts.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-espresso-muted">
                    Claimed History ({claimedGifts.length})
                  </h3>
                  {claimedGifts.map((gift) => (
                    <div
                      key={gift.id}
                      className="rounded-2xl border border-oat-300 bg-white/80 p-3.5 opacity-90"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-display text-sm font-bold text-espresso">
                          From {gift.senderLabel}
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2.5 py-0.5 text-[10px] font-extrabold text-sage-700">
                          <Check className="h-3 w-3" /> Claimed{" "}
                          {gift.claimedAt ? formatGiftDate(gift.claimedAt) : ""}
                        </span>
                      </div>
                      {gift.note && (
                        <p className="mt-1.5 text-xs font-medium italic text-espresso-soft">
                          &ldquo;{gift.note}&rdquo;
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
                        {gift.beansAmount > 0 && (
                          <span className="rounded-lg bg-oat-100 px-2 py-0.5 text-espresso">
                            ☕ +{gift.beansAmount.toLocaleString()} Beans
                          </span>
                        )}
                        {gift.items.map((item) => (
                          <span
                            key={item.id}
                            className="rounded-lg bg-oat-100 px-2 py-0.5 text-espresso-soft"
                          >
                            {item.icon} {item.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
