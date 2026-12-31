"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RotateCcw,
  Coffee,
  Gift,
  Home,
  LoaderCircle,
  Package,
  Palette,
  ShoppingBag,
  Ticket,
  X,
} from "lucide-react";
import {
  AVATAR_COSMETIC_CATEGORIES,
  DAILY_LOGIN_BONUS_BEANS,
  ROOM_COSMETIC_CATEGORIES,
  getCosmeticById,
  isAvatarCosmeticCategory,
  isRoomCosmeticCategory,
  type AvatarConfig,
  type AvatarCosmeticSlot,
  type CosmeticItemDTO,
  type EquippedCosmeticsDTO,
  type CosmeticCategory,
  type PersonalRoomConfig,
  MATCH_BASE_BEANS,
  MATCH_WINNER_BONUS_BEANS,
  DEFAULT_PERSONAL_ROOM_CONFIG,
  type UserProfileDTO,
  type WalletDTO,
} from "@tablefolk/shared";
import { ArtPreview, ItemTile } from "./CosmeticPreview";
import {
  buyCosmetic,
  claimDailyBonus,
  equipCosmeticItem,
  fetchShopCatalog,
  redeemPromoCodeApi,
  type RedeemPromoResponseDTO,
} from "@/lib/api";
import {
  COSMETIC_CATEGORY_LABELS,
  RARITY_STYLES,
  withPreviewCosmetic,
} from "@/lib/cosmeticVisuals";
import { soundEngine } from "@/lib/sound";
import { Dialog } from "./Dialog";

export type BoutiqueTab = "avatar" | "room" | "wardrobe" | "promo";

export interface CosmeticShopModalProps {
  profile: UserProfileDTO;
  initialTab?: BoutiqueTab;
  onEconomyUpdated?: (patch: {
    wallet?: WalletDTO;
    equipped?: EquippedCosmeticsDTO;
    ownedItemIds?: string[];
  }) => void;
  onAvatarUpdated?: (avatarConfig: AvatarConfig) => void;
  roomDraft?: { itemId?: string; config: PersonalRoomConfig; name: string };
  onOpenPersonalRoom?: (itemId: string) => void;
  onOpenUpgradeModal?: () => void;
  onClose: () => void;
}

export function CosmeticShopModal({
  profile,
  initialTab = "avatar",
  roomDraft,
  onEconomyUpdated,
  onAvatarUpdated,
  onOpenPersonalRoom,
  onOpenUpgradeModal,
  onClose,
}: CosmeticShopModalProps) {
  const [tab, setTab] = useState<BoutiqueTab>(initialTab);
  const [filter, setFilter] = useState<CosmeticCategory | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(roomDraft?.itemId ?? null);
  const [closet, setCloset] = useState<"avatar" | "room">("avatar");
  const [reload, setReload] = useState(0);
  const roomTab = tab === "room" || (tab === "wardrobe" && closet === "room");
  const catalogRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<CosmeticItemDTO[]>([]);
  const [wallet, setWallet] = useState<WalletDTO | null>(null);
  const [equipped, setEquipped] = useState<EquippedCosmeticsDTO>({
    hat: profile.avatarConfig.hat ?? null,
    aura: profile.avatarConfig.aura ?? null,
    frame: profile.avatarConfig.frame ?? null,
    title: profile.avatarConfig.title ?? "coffee-regular",
  });

  // Action states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Promo redemption state
  const [promoCode, setPromoCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemCelebration, setRedeemCelebration] =
    useState<RedeemPromoResponseDTO | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  // The café supplies an inline callback. Updating the HUD must never re-fetch the catalog.
  const report = useRef(onEconomyUpdated);
  useEffect(() => { report.current = onEconomyUpdated; }, [onEconomyUpdated]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchShopCatalog().then(data => {
      if (cancelled) return;
      setItems(data.items);
      setWallet(data.wallet);
      setEquipped(data.equipped);
      report.current?.({
        wallet: data.wallet ?? undefined,
        equipped: data.equipped,
        ownedItemIds: data.items.filter(i => i.owned).map(i => i.id),
      });
    }).catch((err: Error) => {
      if (!cancelled) setError(err.message);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [reload, profile.userId]);

  const avatar = useMemo(() => {
    let config = profile.avatarConfig;
    for (const slot of AVATAR_COSMETIC_CATEGORIES) {
      config = withPreviewCosmetic(config, slot, equipped[slot]);
    }
    return config;
  }, [profile.avatarConfig, equipped]);

  const filtered = items.filter(item =>
    (tab !== "wardrobe" || item.owned) && isRoomCosmeticCategory(item.category) === roomTab &&
    (filter === "all" || item.category === filter)
  );
  const selected = filtered.find(i => i.id === selectedId);
  const slot = selected && isAvatarCosmeticCategory(selected.category) ? selected.category : null;
  const portrait = selected && slot ? withPreviewCosmetic(avatar, slot, selected.id) : avatar;
  const roomConfig = roomDraft?.config ?? DEFAULT_PERSONAL_ROOM_CONFIG;
  const previewConfig = useMemo(() => selected && isRoomCosmeticCategory(selected.category)
    ? { ...roomConfig, [selected.category.slice(5)]: selected.id }
    : roomConfig, [roomConfig, selected]);
  const busy = Boolean(busyId || claimingDaily || redeeming);

  function changeTab(next: BoutiqueTab) {
    setTab(next);
    setSelectedId(null);
    setFilter("all");
    setError(null);
    setNotice(null);
    catalogRef.current?.scrollTo(0, 0);
  }

  async function handleClaimDaily() {
    if (profile.isGuest || claimingDaily) return;
    setClaimingDaily(true);
    setError(null);
    try {
      const res = await claimDailyBonus();
      setWallet(res.wallet);
      onEconomyUpdated?.({ wallet: res.wallet });
      soundEngine.playTurnChime();
      showNotice(`Collected ${res.awarded} Café Beans.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setClaimingDaily(false);
    }
  }

  async function handleBuy(item: CosmeticItemDTO) {
    if (profile.isGuest) {
      onClose();
      onOpenUpgradeModal?.();
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      const res = await buyCosmetic(item.id);
      setWallet(res.wallet);
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, owned: true, source: "shop" }
            : it
        )
      );
      onEconomyUpdated?.({
        wallet: res.wallet,
        ownedItemIds: res.ownedItemIds,
      });
      soundEngine.playTurnChime();
      showNotice(`${item.name} added to your wardrobe.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleEquip(slot: AvatarCosmeticSlot, itemId: string | null) {
    if (profile.isGuest) {
      onClose();
      onOpenUpgradeModal?.();
      return;
    }
    const actionKey = itemId ?? `unequip:${slot}`;
    setBusyId(actionKey);
    setError(null);
    try {
      const res = await equipCosmeticItem(slot, itemId);
      setEquipped(res.equipped);
      setItems((prev) =>
        prev.map((it) => {
          if (it.category !== slot) return it;
          return { ...it, equipped: res.equipped[slot] === it.id };
        })
      );
      onEconomyUpdated?.({ equipped: res.equipped });
      onAvatarUpdated?.(res.avatarConfig);
      soundEngine.playEmotePop();
      if (itemId) {
        const meta = getCosmeticById(itemId);
        showNotice(`Equipped ${meta?.name ?? "item"}!`);
      } else {
        setSelectedId(null);
        showNotice("Item unequipped.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRedeemPromo(e: React.FormEvent) {
    e.preventDefault();
    if (profile.isGuest) {
      onClose();
      onOpenUpgradeModal?.();
      return;
    }
    const clean = promoCode.trim().toUpperCase();
    if (!clean) return;
    setRedeeming(true);
    setError(null);
    setRedeemCelebration(null);
    try {
      const res = await redeemPromoCodeApi(clean);
      setWallet(res.wallet);
      setRedeemCelebration(res);
      setPromoCode("");
      const unlockedSet = new Set(res.ownedItemIds);
      setItems((prev) =>
        prev.map((it) =>
          unlockedSet.has(it.id) && !it.owned
            ? { ...it, owned: true, source: "promo" }
            : it
        )
      );
      onEconomyUpdated?.({
        wallet: res.wallet,
        ownedItemIds: res.ownedItemIds,
      });
      soundEngine.playVictory();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRedeeming(false);
    }
  }

  const balance = wallet?.beans ?? 0;
  const missing = (selected?.priceBeans ?? 0) - balance;
  const equippedNow = Boolean(selected && slot && equipped[slot] === selected.id);
  const guestUpgrade = () => { onClose(); onOpenUpgradeModal?.(); };
  const filters = roomTab ? ROOM_COSMETIC_CATEGORIES : AVATAR_COSMETIC_CATEGORIES;
  const tabs = [
    ["avatar", "Avatar", Palette], ["room", "Room", Home],
    ["wardrobe", "Wardrobe", Package], ["promo", "Codes", Ticket],
  ] as const;

  return (
    <Dialog label="Café Boutique" onClose={onClose}>
      <div className="atelier" onKeyDown={e => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}>
        <header className="atelier-bar">
          <h2><ShoppingBag size={22} />Café Boutique</h2>
          {profile.isGuest ? (
            <button className="atelier-secondary" onClick={guestUpgrade}>Save account</button>
          ) : wallet && (
            <div className="bean-total">
              <span aria-label={`${balance} Café Beans`}><Coffee size={18} />{balance.toLocaleString()}</span>
              {wallet.canClaimDailyBonus && (
                <button disabled={busy} onClick={handleClaimDaily} aria-label={`Claim daily bonus of ${DAILY_LOGIN_BONUS_BEANS} Beans`}>
                  <Gift size={16} />+{DAILY_LOGIN_BONUS_BEANS}
                </button>
              )}
            </div>
          )}
          <button aria-label="Close boutique" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="atelier-tabs" role="group" aria-label="Boutique sections">
          {tabs.map(([id, label, Icon]) => (
            <button key={id} aria-pressed={tab === id} onClick={() => changeTab(id)}>
              <Icon size={17} />{label}
            </button>
          ))}
        </div>
        {(error || notice) && (
          <div className="atelier-note" role={error ? "alert" : "status"}>
            {error || notice}
            <button onClick={() => { setError(null); setNotice(null); }} aria-label="Dismiss message"><X size={16} /></button>
          </div>
        )}
        {loading ? <p className="atelier-empty" role="status"><LoaderCircle className="animate-spin" /> Opening boutique…</p>
          : !items.length ? <p className="atelier-empty">Catalogue unavailable.
              <button className="atelier-secondary" onClick={() => setReload(n => n + 1)}>Try again</button>
            </p>
          : tab === "promo" ? (
          <div className="atelier-scroll">
            <form className="atelier-code" onSubmit={handleRedeemPromo}>
              <Gift size={36} />
              <h3>Redeem a code</h3>
              <p>Enter your gift or event code to collect Café Beans and cosmetics. Try <strong>WELCOME</strong> for a starter gift.</p>
              <input aria-label="Promo code" value={promoCode} placeholder="WELCOME" maxLength={32} disabled={busy}
                onChange={e => setPromoCode(e.target.value.toUpperCase())} />
              <button disabled={busy || promoCode.trim().length < 3} className="atelier-primary">
                {redeeming ? "Redeeming…" : profile.isGuest ? "Save account to redeem" : "Redeem"}
              </button>
              {redeemCelebration && <div role="status">
                <strong>{redeemCelebration.code} redeemed</strong>
                <p>{redeemCelebration.label}</p>
                {redeemCelebration.beansAwarded > 0 && <p>+{redeemCelebration.beansAwarded} Café Beans</p>}
                {redeemCelebration.unlockedItemIds.map(id => <p key={id}>{getCosmeticById(id)?.name ?? id}</p>)}
                {redeemCelebration.unlockedItemIds.length > 0 && (
                  <button type="button" className="atelier-secondary" onClick={() => {
                    const first = getCosmeticById(redeemCelebration.unlockedItemIds[0]);
                    changeTab("wardrobe");
                    setCloset(first && isRoomCosmeticCategory(first.category) ? "room" : "avatar");
                    setSelectedId(first?.id ?? null);
                  }}>View in wardrobe</button>
                )}
              </div>}
            </form>
          </div>
        ) : (
          <div className="atelier-workspace">
            <aside className="atelier-preview">
              <ArtPreview room={roomTab ? previewConfig : undefined} avatar={roomTab ? undefined : portrait}
                name={roomTab ? roomDraft?.name ?? "TableFolk" : profile.displayName} item={selected} />
              <div className="atelier-info">
                <div aria-live="polite">
                  <span className="atelier-kicker">
                    {selected ? `${RARITY_STYLES[selected.rarity].label} · ${COSMETIC_CATEGORY_LABELS[selected.category]}${tab === "wardrobe" && selected.source ? " · " + selected.source : ""}`
                      : roomTab ? roomDraft ? "Your room" : "Sample room" : "Wearing now"}
                  </span>
                  <h3>{selected?.name ?? (roomTab ? roomDraft?.name || "Sunlit Oak" : profile.displayName)}</h3>
                  <p>{selected?.description ?? (roomTab ? "Choose a finish or an accent to see it in the café."
                    : "Select a piece to try it on with your outfit.")}</p>
                </div>
                {selected ? (
                  <div className="atelier-actions">
                    {profile.isGuest ? (
                      <button className="atelier-primary" onClick={guestUpgrade}>Save account</button>
                    ) : !selected.owned ? (
                      <button className="atelier-primary" disabled={busy || missing > 0} onClick={() => void handleBuy(selected)}>
                        {busyId === selected.id ? "Buying…" : missing > 0 ? `Need ${missing} more Beans` : `Buy · ${selected.priceBeans} Beans`}
                      </button>
                    ) : slot ? (
                      <button className="atelier-primary" disabled={busy}
                        onClick={() => void handleEquip(slot, equippedNow ? null : selected.id)}>
                        {busyId ? "Saving…" : equippedNow ? "Unequip" : "Equip"}
                      </button>
                    ) : onOpenPersonalRoom && (
                      <button className="atelier-primary" onClick={() => { onClose(); onOpenPersonalRoom(selected.id); }}>
                        {roomDraft ? "Back to room" : "Style room"}
                      </button>
                    )}
                    <button className="atelier-secondary" aria-label="Reset preview" title="Reset preview" onClick={() => setSelectedId(null)}>
                      <RotateCcw size={17} />
                    </button>
                  </div>
                ) : profile.isGuest ? <p>Save your account to collect Beans and keep your items.</p> : null}
              </div>
              {wallet && !profile.isGuest && (
                <div className="bean-progress">
                  <span>Match Beans today <b>{wallet.dailyEarnedBeans} / {wallet.dailyMatchBeansCap}</b></span>
                  <progress value={wallet.dailyEarnedBeans} max={wallet.dailyMatchBeansCap} />
                  <small>+{MATCH_BASE_BEANS} per completed match · +{MATCH_WINNER_BONUS_BEANS} for a win</small>
                </div>
              )}
            </aside>
            <section className="atelier-catalog" aria-label="Catalogue">
              <div className="atelier-filters" role="group" aria-label="Filter items">
                {tab === "wardrobe" ? (["avatar", "room"] as const).map(kind => (
                  <button key={kind} aria-pressed={closet === kind} onClick={() => { setCloset(kind); changeTab("wardrobe"); }}>
                    {kind === "avatar" ? "My avatar" : "Room décor"}
                  </button>
                )) : (["all", ...filters] as const).map(key => (
                  <button key={key} aria-pressed={filter === key} onClick={() => {
                    setFilter(key); setSelectedId(null); catalogRef.current?.scrollTo(0, 0);
                  }}>
                    {key === "all" ? "All" : COSMETIC_CATEGORY_LABELS[key]}
                  </button>
                ))}
              </div>
              <div className="atelier-scroll" ref={catalogRef}>
                <div className="atelier-grid">
                  {filtered.map(item => (
                    <ItemTile key={item.id} item={item} avatar={roomTab ? undefined : avatar} selected={item.id === selectedId}
                      active={item.equipped} owned={item.owned} onSelect={() => setSelectedId(item.id)} />
                  ))}
                </div>
                {!filtered.length && <p className="atelier-empty">Your collection will appear here.</p>}
              </div>
            </section>
          </div>
        )}
      </div>
    </Dialog>
  );
}
