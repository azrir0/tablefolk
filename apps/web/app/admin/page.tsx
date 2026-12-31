"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Ban,
  Check,
  ClipboardList,
  Coffee,
  Gift,
  Home,
  LoaderCircle,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Ticket,
  UserCheck,
  X,
} from "lucide-react";
import {
  COSMETIC_CATALOG,
  getCosmeticById,
  type AdminAuditLogDTO,
  type AdminUserInspectDTO,
  type AdminUserSummaryDTO,
  type PromoCodeDTO,
} from "@tablefolk/shared";
import {
  adminCreatePromoApi,
  adminDeactivatePromoApi,
  adminInspectUserApi,
  adminListAuditLogsApi,
  adminListPromosApi,
  adminSearchUsersApi,
  adminSendGiftApi,
  fetchEconomySummary,
  getStoredToken,
} from "@/lib/api";
import { COSMETIC_CATEGORY_LABELS, RARITY_STYLES } from "@/lib/cosmeticVisuals";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";

type AdminTab = "users" | "promos" | "audit";

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const GIFT_MAX_ITEMS = 5;

export default function AdminPage() {
  const [authState, setAuthState] = useState<
    "checking" | "unauthorized" | "authorized"
  >("checking");
  const [tab, setTab] = useState<AdminTab>("users");

  // User search & inspection
  const [searchQuery, setSearchQuery] = useState("");
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [users, setUsers] = useState<AdminUserSummaryDTO[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [inspectedUser, setInspectedUser] = useState<AdminUserInspectDTO | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Direct Gift form
  const [giftBeans, setGiftBeans] = useState("100");
  const [giftItemIds, setGiftItemIds] = useState<string[]>([]);
  const [giftNote, setGiftNote] = useState("");
  const [giftSenderLabel, setGiftSenderLabel] = useState("TableFolk Admin");
  const [giftItemFilter, setGiftItemFilter] = useState("");
  const [sendingGift, setSendingGift] = useState(false);

  // Promo Code Studio
  const [promos, setPromos] = useState<PromoCodeDTO[]>([]);
  const [loadingPromos, setLoadingPromos] = useState(false);
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoLabel, setPromoLabel] = useState("");
  const [promoBeans, setPromoBeans] = useState("100");
  const [promoMaxUses, setPromoMaxUses] = useState("50");
  const [promoExpiresAt, setPromoExpiresAt] = useState("");
  const [promoItemIds, setPromoItemIds] = useState<string[]>([]);
  const [promoItemFilter, setPromoItemFilter] = useState("");
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [deactivatingCode, setDeactivatingCode] = useState<string | null>(null);

  // Audit Log
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogDTO[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Global feedback
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showTempNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  // Verify admin status via authoritative GET /api/economy/me before fetching any admin data
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthState("unauthorized");
      return;
    }
    let cancelled = false;
    fetchEconomySummary()
      .then((summary) => {
        if (cancelled) return;
        setAuthState(summary.isAdmin ? "authorized" : "unauthorized");
      })
      .catch(() => {
        if (!cancelled) setAuthState("unauthorized");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadUsers = useCallback(async (query = "") => {
    setSearchingUsers(true);
    setError(null);
    try {
      const list = await adminSearchUsersApi(query);
      setUsers(list);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearchingUsers(false);
    }
  }, []);

  const loadInspect = useCallback(async (userId: string) => {
    setSelectedUserId(userId);
    setInspectLoading(true);
    setError(null);
    try {
      const details = await adminInspectUserApi(userId);
      setInspectedUser(details);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setInspectLoading(false);
    }
  }, []);

  const loadPromos = useCallback(async () => {
    setLoadingPromos(true);
    setError(null);
    try {
      const list = await adminListPromosApi();
      setPromos(list);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingPromos(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setLoadingAudit(true);
    setError(null);
    try {
      const logs = await adminListAuditLogsApi(80);
      setAuditLogs(logs);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    if (authState !== "authorized") return;
    void loadUsers("");
    void loadPromos();
    void loadAuditLogs();
  }, [authState, loadUsers, loadPromos, loadAuditLogs]);

  const giftableCatalog = useMemo(
    () => COSMETIC_CATALOG.filter((item) => !item.isStarter),
    []
  );

  const filteredGiftCatalog = useMemo(() => {
    const q = giftItemFilter.trim().toLowerCase();
    if (!q) return giftableCatalog;
    return giftableCatalog.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        COSMETIC_CATEGORY_LABELS[i.category].toLowerCase().includes(q)
    );
  }, [giftableCatalog, giftItemFilter]);

  const filteredPromoCatalog = useMemo(() => {
    const q = promoItemFilter.trim().toLowerCase();
    if (!q) return giftableCatalog;
    return giftableCatalog.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        COSMETIC_CATEGORY_LABELS[i.category].toLowerCase().includes(q)
    );
  }, [giftableCatalog, promoItemFilter]);

  function toggleGiftItem(itemId: string) {
    setGiftItemIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((id) => id !== itemId);
      }
      if (prev.length >= GIFT_MAX_ITEMS) return prev;
      return [...prev, itemId];
    });
  }

  function togglePromoItem(itemId: string) {
    setPromoItemIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((id) => id !== itemId);
      }
      if (prev.length >= GIFT_MAX_ITEMS) return prev;
      return [...prev, itemId];
    });
  }

  async function handleSearchUsersSubmit(e: React.FormEvent) {
    e.preventDefault();
    await loadUsers(searchQuery);
  }

  async function handleSendGift(e: React.FormEvent) {
    e.preventDefault();
    if (!inspectedUser || sendingGift) return;
    const beansNum = Math.max(0, Math.floor(Number(giftBeans) || 0));
    if (beansNum <= 0 && giftItemIds.length === 0) {
      setError("Include at least some Café Beans or 1 cosmetic item in the gift.");
      return;
    }
    setSendingGift(true);
    setError(null);
    try {
      const sent = await adminSendGiftApi({
        recipientUserId: inspectedUser.userId,
        beansAmount: beansNum,
        itemIds: giftItemIds,
        note: giftNote.trim(),
        senderLabel: giftSenderLabel.trim() || "TableFolk Admin",
      });
      setGiftBeans("100");
      setGiftItemIds([]);
      setGiftNote("");
      showTempNotice(
        `Sent gift (${sent.beansAmount > 0 ? `+${sent.beansAmount} Beans` : ""}${
          sent.beansAmount > 0 && sent.itemIds.length > 0 ? " + " : ""
        }${sent.itemIds.length > 0 ? `${sent.itemIds.length} cosmetic(s)` : ""}) to ${
          inspectedUser.displayName
        }!`
      );
      await Promise.all([loadInspect(inspectedUser.userId), loadAuditLogs()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSendingGift(false);
    }
  }

  async function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    if (creatingPromo) return;
    const beansNum = Math.max(0, Math.floor(Number(promoBeans) || 0));
    const maxUsesNum = Math.max(1, Math.floor(Number(promoMaxUses) || 1));
    if (!promoLabel.trim()) {
      setError("Enter a short label for this promo code.");
      return;
    }
    if (beansNum <= 0 && promoItemIds.length === 0) {
      setError("Promo code must grant Café Beans or at least one cosmetic item.");
      return;
    }

    let expiresIso: string | null = null;
    if (promoExpiresAt.trim()) {
      const parsed = new Date(promoExpiresAt);
      if (Number.isNaN(parsed.getTime())) {
        setError("Enter a valid expiry date/time or leave blank.");
        return;
      }
      expiresIso = parsed.toISOString();
    }

    setCreatingPromo(true);
    setError(null);
    try {
      const created = await adminCreatePromoApi({
        ...(promoCodeInput.trim()
          ? { code: promoCodeInput.trim().toUpperCase() }
          : {}),
        label: promoLabel.trim(),
        beansAmount: beansNum,
        itemIds: promoItemIds,
        maxUses: maxUsesNum,
        expiresAt: expiresIso,
      });
      setPromoCodeInput("");
      setPromoLabel("");
      setPromoBeans("100");
      setPromoMaxUses("50");
      setPromoExpiresAt("");
      setPromoItemIds([]);
      showTempNotice(`Promo code ${created.code} created and live!`);
      await Promise.all([loadPromos(), loadAuditLogs()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreatingPromo(false);
    }
  }

  async function handleDeactivatePromo(code: string) {
    if (deactivatingCode) return;
    setDeactivatingCode(code);
    setError(null);
    try {
      await adminDeactivatePromoApi(code);
      showTempNotice(`Deactivated promo code ${code}.`);
      await Promise.all([loadPromos(), loadAuditLogs()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeactivatingCode(null);
    }
  }

  return (
    <div className="site flex min-h-dvh flex-col">
      <SiteHeader page="admin" />
      <main className="site-width flex-1 py-8 sm:py-10">
        {authState === "checking" ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm font-bold text-espresso-muted">
            <LoaderCircle className="h-8 w-8 animate-spin text-sage-500" />
            Verifying admin credentials...
          </div>
        ) : authState === "unauthorized" ? (
          <div className="mx-auto max-w-lg rounded-3xl border-2 border-oat-300 bg-white p-8 text-center shadow-cozy">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-100 text-terracotta-700">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold text-espresso">
              Admin access required
            </h1>
            <p className="mt-2 text-sm font-semibold text-espresso-soft">
              This dashboard is restricted to verified TableFolk administrators. Sign in with an
              authorized admin account to manage gifts and promo codes.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/cafe"
                className="inline-flex items-center gap-2 rounded-2xl bg-sage-500 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-sage-700"
              >
                <Coffee className="h-4 w-4" /> Return to Café
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-2xl bg-oat-200 px-5 py-2.5 text-sm font-extrabold text-espresso hover:bg-oat-300"
              >
                Home
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Page Heading */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-sage-300 bg-sage-100 px-3 py-1 text-xs font-extrabold text-sage-700">
                  <Shield className="h-3.5 w-3.5" /> TableFolk Admin Studio
                </div>
                <h1 className="mt-2 font-display text-3xl font-bold text-espresso sm:text-4xl">
                  Admin Gifting &amp; Promo Codes
                </h1>
                <p className="mt-1 text-sm font-semibold text-espresso-soft">
                  Inspect players, send Café Beans or cosmetic gift parcels, create promo codes, and
                  review immutable audit logs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void loadUsers(searchQuery);
                  void loadPromos();
                  void loadAuditLogs();
                }}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-oat-300 bg-white px-4 py-2.5 text-xs font-extrabold text-espresso shadow-sm hover:bg-oat-100"
              >
                <RefreshCw className="h-4 w-4 text-sage-700" /> Refresh All
              </button>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-2 rounded-2xl border border-oat-300 bg-white p-1.5 shadow-sm">
              {(
                [
                  ["users", "User Inspector & Direct Gifts", Gift],
                  ["promos", `Promo Code Studio (${promos.length})`, Ticket],
                  ["audit", `Audit Log (${auditLogs.length})`, ClipboardList],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex flex-1 min-w-[180px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                    tab === id
                      ? "bg-sage-500 text-white shadow-sm"
                      : "text-espresso-soft hover:bg-oat-100"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Feedback Banners */}
            {notice && (
              <div
                role="status"
                className="rounded-2xl border border-sage-300 bg-sage-100 px-4 py-3 text-xs font-extrabold text-sage-700"
              >
                {notice}
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="rounded-2xl border border-terracotta-500/30 bg-terracotta-100 px-4 py-3 text-xs font-extrabold text-terracotta-700"
              >
                {error}
              </div>
            )}

            {/* TAB 1: User Search & Inspector + Direct Gift Sender */}
            {tab === "users" && (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left Column: Search & Results */}
                <section className="space-y-3 rounded-3xl border border-oat-300 bg-white p-5 shadow-sm lg:col-span-5">
                  <h2 className="font-display text-lg font-bold text-espresso">
                    Player Search
                  </h2>
                  <form onSubmit={handleSearchUsersSubmit} className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-muted" />
                      <input
                        type="text"
                        aria-label="Search users by name, email, userId, or room code"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Display name, email, ID, or code..."
                        className="w-full rounded-xl border border-oat-300 bg-oat-50 py-2 pl-9 pr-3 text-xs font-bold text-espresso outline-none focus:border-sage-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searchingUsers}
                      className="rounded-xl bg-espresso px-4 py-2 text-xs font-extrabold text-oat-50 hover:bg-espresso-soft disabled:opacity-50"
                    >
                      {searchingUsers ? "..." : "Search"}
                    </button>
                  </form>

                  <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
                    {searchingUsers ? (
                      <div className="py-10 text-center text-xs font-bold text-espresso-muted">
                        <LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-sage-500" />
                        Searching players...
                      </div>
                    ) : users.length === 0 ? (
                      <p className="rounded-2xl bg-oat-100 p-4 text-center text-xs font-semibold text-espresso-muted">
                        No matching players found.
                      </p>
                    ) : (
                      users.map((u) => {
                        const selected = selectedUserId === u.userId;
                        return (
                          <button
                            key={u.userId}
                            type="button"
                            onClick={() => void loadInspect(u.userId)}
                            className={`flex w-full items-center justify-between gap-2 rounded-2xl border p-3 text-left transition ${
                              selected
                                ? "border-sage-500 bg-sage-100/50 ring-2 ring-sage-100"
                                : "border-oat-200 bg-oat-50/70 hover:border-oat-300 hover:bg-oat-100"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-display text-sm font-bold text-espresso">
                                  {u.displayName}
                                </span>
                                {u.isAdmin && (
                                  <span className="rounded-full bg-sage-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                                    ADMIN
                                  </span>
                                )}
                                {u.isGuest && (
                                  <span className="rounded-full bg-amberwarm-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amberwarm-600">
                                    GUEST
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-[11px] font-semibold text-espresso-muted">
                                {u.email || u.userId}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-2 text-[10px] font-extrabold text-espresso-soft">
                                <span>☕ {u.beans.toLocaleString()}</span>
                                <span>🎨 {u.ownedCount} items</span>
                                {u.roomCode && <span>🏠 {u.roomCode}</span>}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-extrabold text-sage-700 shadow-sm">
                              Inspect
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>

                {/* Right Column: Inspector + Direct Gift Sender */}
                <section className="space-y-5 lg:col-span-7">
                  {inspectLoading ? (
                    <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-oat-300 bg-white py-20 text-xs font-bold text-espresso-muted shadow-sm">
                      <LoaderCircle className="h-6 w-6 animate-spin text-sage-500" />
                      Loading player dossier...
                    </div>
                  ) : !inspectedUser ? (
                    <div className="rounded-3xl border border-dashed border-oat-300 bg-white/80 p-12 text-center">
                      <UserCheck className="mx-auto h-10 w-10 text-oat-300" />
                      <h3 className="mt-3 font-display text-lg font-bold text-espresso">
                        Select a player to inspect &amp; gift
                      </h3>
                      <p className="mt-1 text-xs font-semibold text-espresso-muted">
                        Choose any account from the list on the left to view their Café Beans,
                        cosmetics, Personal Room code, and send direct gifts.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* User Inspector Card */}
                      <div className="rounded-3xl border border-oat-300 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-display text-xl font-bold text-espresso">
                                {inspectedUser.displayName}
                              </h2>
                              {inspectedUser.isAdmin && (
                                <span className="rounded-full bg-sage-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                                  Admin
                                </span>
                              )}
                              {inspectedUser.isGuest && (
                                <span className="rounded-full bg-amberwarm-100 px-2 py-0.5 text-[10px] font-extrabold text-amberwarm-600">
                                  Guest (cannot receive gifts)
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-espresso-muted">
                              {inspectedUser.email || "No email"} · ID:{" "}
                              <span className="font-mono">{inspectedUser.userId}</span>
                            </div>
                          </div>
                          <div className="rounded-2xl border border-amberwarm-400 bg-amberwarm-100 px-3.5 py-2 text-right">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-600">
                              Café Beans
                            </div>
                            <div className="font-display text-xl font-bold text-espresso">
                              ☕ {inspectedUser.wallet.beans.toLocaleString()}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 grid gap-3 sm:grid-cols-3">
                          <div className="rounded-2xl bg-oat-50 p-3">
                            <div className="text-[10px] font-extrabold uppercase text-espresso-muted">
                              Lifetime Earned
                            </div>
                            <div className="mt-0.5 text-sm font-extrabold text-espresso">
                              {inspectedUser.wallet.lifetimeEarned.toLocaleString()} Beans
                            </div>
                          </div>
                          <div className="rounded-2xl bg-oat-50 p-3">
                            <div className="text-[10px] font-extrabold uppercase text-espresso-muted">
                              Owned Cosmetics
                            </div>
                            <div className="mt-0.5 text-sm font-extrabold text-espresso">
                              {inspectedUser.ownedCosmetics.length} unlocked
                            </div>
                          </div>
                          <div className="rounded-2xl bg-oat-50 p-3">
                            <div className="text-[10px] font-extrabold uppercase text-espresso-muted">
                              Personal Room
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-sm font-extrabold text-espresso">
                              <Home className="h-3.5 w-3.5 text-sage-700" />
                              {inspectedUser.personalRoom ? (
                                <span className="font-mono">
                                  {inspectedUser.personalRoom.roomCode} (
                                  {inspectedUser.personalRoom.accessMode})
                                </span>
                              ) : (
                                <span className="text-xs text-espresso-muted">Not opened yet</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {inspectedUser.ownedCosmetics.length > 0 && (
                          <div className="mt-4">
                            <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                              Owned Inventory
                            </div>
                            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                              {inspectedUser.ownedCosmetics.map((oc) => {
                                const meta = getCosmeticById(oc.itemId);
                                return (
                                  <span
                                    key={oc.itemId}
                                    className="inline-flex items-center gap-1 rounded-xl border border-oat-200 bg-oat-50 px-2.5 py-1 text-[11px] font-bold text-espresso"
                                  >
                                    <span>{meta?.icon ?? "✨"}</span>
                                    <span>{meta?.name ?? oc.itemId}</span>
                                    <span className="text-[9px] uppercase text-espresso-muted">
                                      ({oc.source})
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Direct Gift Sender */}
                      <form
                        onSubmit={handleSendGift}
                        className="space-y-4 rounded-3xl border-2 border-amberwarm-400/70 bg-white p-5 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-espresso">
                            <Gift className="h-5 w-5 text-amberwarm-600" /> Send Direct Gift to{" "}
                            {inspectedUser.displayName}
                          </h3>
                          <span className="text-[11px] font-extrabold text-espresso-muted">
                            {giftItemIds.length}/{GIFT_MAX_ITEMS} items selected
                          </span>
                        </div>

                        {inspectedUser.isGuest ? (
                          <p className="rounded-2xl bg-amberwarm-100 p-3 text-xs font-bold text-amberwarm-600">
                            Guest accounts cannot receive permanent gifts. Ask the player to save
                            their account first.
                          </p>
                        ) : (
                          <>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label
                                  htmlFor="admin-gift-beans"
                                  className="mb-1 block text-xs font-extrabold text-espresso-muted"
                                >
                                  Café Beans Amount (optional)
                                </label>
                                <input
                                  id="admin-gift-beans"
                                  type="number"
                                  min={0}
                                  max={100000}
                                  value={giftBeans}
                                  onChange={(e) => setGiftBeans(e.target.value)}
                                  className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-sm font-bold text-espresso outline-none focus:border-sage-500"
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor="admin-gift-sender"
                                  className="mb-1 block text-xs font-extrabold text-espresso-muted"
                                >
                                  Sender Label
                                </label>
                                <input
                                  id="admin-gift-sender"
                                  type="text"
                                  maxLength={48}
                                  value={giftSenderLabel}
                                  onChange={(e) => setGiftSenderLabel(e.target.value)}
                                  placeholder="TableFolk Admin"
                                  className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-sm font-bold text-espresso outline-none focus:border-sage-500"
                                />
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor="admin-gift-note"
                                className="mb-1 block text-xs font-extrabold text-espresso-muted"
                              >
                                Custom Gift Note (shown in player&apos;s Gift Inbox)
                              </label>
                              <textarea
                                id="admin-gift-note"
                                rows={2}
                                maxLength={240}
                                value={giftNote}
                                onChange={(e) => setGiftNote(e.target.value)}
                                placeholder="Thanks for being an awesome regular at Sunlit Oak Café!"
                                className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-xs font-semibold text-espresso outline-none focus:border-sage-500"
                              />
                            </div>

                            {/* Cosmetic Picker (0–5 items) */}
                            <div>
                              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                <label
                                  htmlFor="admin-gift-catalog-filter"
                                  className="text-xs font-extrabold text-espresso-muted"
                                >
                                  Attach Cosmetics (0–{GIFT_MAX_ITEMS} items)
                                </label>
                                <input
                                  id="admin-gift-catalog-filter"
                                  type="text"
                                  value={giftItemFilter}
                                  onChange={(e) => setGiftItemFilter(e.target.value)}
                                  placeholder="Filter catalog..."
                                  className="rounded-lg border border-oat-300 bg-oat-50 px-2.5 py-1 text-xs font-semibold text-espresso outline-none focus:border-sage-500"
                                />
                              </div>

                              {giftItemIds.length > 0 && (
                                <div className="mb-2 flex flex-wrap gap-1.5">
                                  {giftItemIds.map((id) => {
                                    const meta = getCosmeticById(id);
                                    return (
                                      <button
                                        key={id}
                                        type="button"
                                        onClick={() => toggleGiftItem(id)}
                                        className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-terracotta-500"
                                      >
                                        <span>{meta?.icon}</span>
                                        <span>{meta?.name ?? id}</span>
                                        <X className="h-3 w-3" />
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-oat-200 bg-oat-50 p-2 sm:grid-cols-2">
                                {filteredGiftCatalog.map((item) => {
                                  const selected = giftItemIds.includes(item.id);
                                  const alreadyOwned = inspectedUser.ownedCosmetics.some(
                                    (c) => c.itemId === item.id
                                  );
                                  const disabled =
                                    !selected && giftItemIds.length >= GIFT_MAX_ITEMS;
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      disabled={disabled}
                                      onClick={() => toggleGiftItem(item.id)}
                                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition disabled:opacity-45 ${
                                        selected
                                          ? "border-sage-500 bg-sage-100 text-sage-700"
                                          : "border-oat-200 bg-white text-espresso hover:bg-oat-100"
                                      }`}
                                    >
                                      <span className="truncate">
                                        {item.icon} {item.name}
                                      </span>
                                      <span className="shrink-0 text-[9px] uppercase text-espresso-muted">
                                        {alreadyOwned
                                          ? "owned"
                                          : COSMETIC_CATEGORY_LABELS[item.category]}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={sendingGift}
                                className="inline-flex items-center gap-2 rounded-2xl bg-sage-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700 disabled:opacity-50"
                              >
                                {sendingGift ? (
                                  <>
                                    <LoaderCircle className="h-4 w-4 animate-spin" /> Sending
                                    Gift...
                                  </>
                                ) : (
                                  <>
                                    <Send className="h-4 w-4" /> Send Gift Immediately
                                  </>
                                )}
                              </button>
                            </div>
                          </>
                        )}
                      </form>
                    </>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: Promo Code Studio */}
            {tab === "promos" && (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Create Promo Form */}
                <form
                  onSubmit={handleCreatePromo}
                  className="space-y-4 rounded-3xl border border-oat-300 bg-white p-5 shadow-sm lg:col-span-5"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-amberwarm-600" />
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Create Promo Code
                    </h2>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="promo-code-custom"
                        className="mb-1 block text-xs font-extrabold text-espresso-muted"
                      >
                        Custom Code (blank = auto)
                      </label>
                      <input
                        id="promo-code-custom"
                        type="text"
                        value={promoCodeInput}
                        onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                        maxLength={24}
                        placeholder="e.g. SPRING2026"
                        className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 font-mono text-xs font-extrabold uppercase tracking-wider text-espresso outline-none focus:border-sage-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="promo-max-uses"
                        className="mb-1 block text-xs font-extrabold text-espresso-muted"
                      >
                        Max Redemptions
                      </label>
                      <input
                        id="promo-max-uses"
                        type="number"
                        min={1}
                        max={100000}
                        required
                        value={promoMaxUses}
                        onChange={(e) => setPromoMaxUses(e.target.value)}
                        className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-xs font-bold text-espresso outline-none focus:border-sage-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="promo-label"
                      className="mb-1 block text-xs font-extrabold text-espresso-muted"
                    >
                      Campaign Label
                    </label>
                    <input
                      id="promo-label"
                      type="text"
                      required
                      maxLength={80}
                      value={promoLabel}
                      onChange={(e) => setPromoLabel(e.target.value)}
                      placeholder="e.g. Weekend Café Night Treat"
                      className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-xs font-bold text-espresso outline-none focus:border-sage-500"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="promo-beans"
                        className="mb-1 block text-xs font-extrabold text-espresso-muted"
                      >
                        Café Beans Reward
                      </label>
                      <input
                        id="promo-beans"
                        type="number"
                        min={0}
                        max={100000}
                        value={promoBeans}
                        onChange={(e) => setPromoBeans(e.target.value)}
                        className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-xs font-bold text-espresso outline-none focus:border-sage-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="promo-expires"
                        className="mb-1 block text-xs font-extrabold text-espresso-muted"
                      >
                        Expires At (optional)
                      </label>
                      <input
                        id="promo-expires"
                        type="datetime-local"
                        value={promoExpiresAt}
                        onChange={(e) => setPromoExpiresAt(e.target.value)}
                        className="w-full rounded-xl border border-oat-300 bg-oat-50 px-3 py-2 text-xs font-bold text-espresso outline-none focus:border-sage-500"
                      />
                    </div>
                  </div>

                  {/* Optional Cosmetics */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="promo-catalog-filter"
                        className="text-xs font-extrabold text-espresso-muted"
                      >
                        Bonus Cosmetics ({promoItemIds.length}/{GIFT_MAX_ITEMS})
                      </label>
                      <input
                        id="promo-catalog-filter"
                        type="text"
                        value={promoItemFilter}
                        onChange={(e) => setPromoItemFilter(e.target.value)}
                        placeholder="Filter items..."
                        className="rounded-lg border border-oat-300 bg-oat-50 px-2.5 py-1 text-xs font-semibold text-espresso outline-none focus:border-sage-500"
                      />
                    </div>
                    {promoItemIds.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {promoItemIds.map((id) => {
                          const meta = getCosmeticById(id);
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => togglePromoItem(id)}
                              className="inline-flex items-center gap-1 rounded-xl bg-sage-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-terracotta-500"
                            >
                              {meta?.icon} {meta?.name ?? id} <X className="h-3 w-3" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-oat-200 bg-oat-50 p-2">
                      {filteredPromoCatalog.map((item) => {
                        const selected = promoItemIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!selected && promoItemIds.length >= GIFT_MAX_ITEMS}
                            onClick={() => togglePromoItem(item.id)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition disabled:opacity-45 ${
                              selected
                                ? "border-sage-500 bg-sage-100 text-sage-700"
                                : "border-oat-200 bg-white text-espresso hover:bg-oat-100"
                            }`}
                          >
                            <span className="truncate">
                              {item.icon} {item.name}
                            </span>
                            <span
                              className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ${
                                RARITY_STYLES[item.rarity].pillClass
                              }`}
                            >
                              {RARITY_STYLES[item.rarity].label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={creatingPromo}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-sage-500 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700 disabled:opacity-50"
                  >
                    {creatingPromo ? (
                      <>
                        <LoaderCircle className="h-4 w-4 animate-spin" /> Creating...
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" /> Create Promo Code
                      </>
                    )}
                  </button>
                </form>

                {/* Active & Past Promo Codes Table */}
                <section className="rounded-3xl border border-oat-300 bg-white p-5 shadow-sm lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Promo Codes ({promos.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => void loadPromos()}
                      className="rounded-xl bg-oat-100 px-3 py-1.5 text-xs font-bold text-espresso hover:bg-oat-200"
                    >
                      Refresh
                    </button>
                  </div>

                  {loadingPromos ? (
                    <div className="py-12 text-center text-xs font-bold text-espresso-muted">
                      <LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-sage-500" />
                      Loading promo codes...
                    </div>
                  ) : promos.length === 0 ? (
                    <p className="rounded-2xl bg-oat-100 p-6 text-center text-xs font-semibold text-espresso-muted">
                      No promo codes created yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {promos.map((p) => {
                        const exhausted = p.usesCount >= p.maxUses;
                        return (
                          <div
                            key={p.code}
                            className={`rounded-2xl border p-3.5 ${
                              p.isActive && !exhausted
                                ? "border-oat-300 bg-oat-50/70"
                                : "border-oat-200 bg-oat-50/40 opacity-70"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-lg bg-espresso px-2.5 py-0.5 font-mono text-xs font-extrabold tracking-wider text-amberwarm-100">
                                    {p.code}
                                  </span>
                                  <span className="font-display text-sm font-bold text-espresso">
                                    {p.label}
                                  </span>
                                  {p.isActive ? (
                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-sage-100 px-2 py-0.5 text-[10px] font-extrabold text-sage-700">
                                      <Check className="h-3 w-3" /> Active
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-terracotta-100 px-2 py-0.5 text-[10px] font-extrabold text-terracotta-700">
                                      Inactive
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-bold text-espresso-soft">
                                  {p.beansAmount > 0 && (
                                    <span>☕ +{p.beansAmount.toLocaleString()} Beans</span>
                                  )}
                                  {p.itemIds.length > 0 && (
                                    <span className="inline-flex items-center gap-1">
                                      <Package className="h-3 w-3" />
                                      {p.itemIds
                                        .map((id) => getCosmeticById(id)?.name ?? id)
                                        .join(", ")}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 text-[10px] font-semibold text-espresso-muted">
                                  Redemptions: <strong>{p.usesCount}</strong> / {p.maxUses} ·
                                  Expires: {formatDateTime(p.expiresAt)}
                                </div>
                              </div>

                              {p.isActive && (
                                <button
                                  type="button"
                                  disabled={deactivatingCode === p.code}
                                  onClick={() => void handleDeactivatePromo(p.code)}
                                  className="inline-flex items-center gap-1 rounded-xl bg-terracotta-100 px-3 py-1.5 text-[11px] font-extrabold text-terracotta-700 hover:bg-terracotta-500 hover:text-white disabled:opacity-50"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  {deactivatingCode === p.code ? "..." : "Deactivate"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 3: Recent Admin Audit Log */}
            {tab === "audit" && (
              <section className="rounded-3xl border border-oat-300 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-espresso">
                    Recent Admin Audit Log
                  </h2>
                  <button
                    type="button"
                    onClick={() => void loadAuditLogs()}
                    className="rounded-xl bg-oat-100 px-3 py-1.5 text-xs font-bold text-espresso hover:bg-oat-200"
                  >
                    Refresh
                  </button>
                </div>

                {loadingAudit ? (
                  <div className="py-12 text-center text-xs font-bold text-espresso-muted">
                    <LoaderCircle className="mx-auto mb-2 h-5 w-5 animate-spin text-sage-500" />
                    Loading audit log...
                  </div>
                ) : auditLogs.length === 0 ? (
                  <p className="rounded-2xl bg-oat-100 p-6 text-center text-xs font-semibold text-espresso-muted">
                    No admin actions recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-oat-200 text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                          <th className="py-2 pr-3">Time</th>
                          <th className="px-2 py-2">Admin</th>
                          <th className="px-2 py-2">Action</th>
                          <th className="px-2 py-2">Target</th>
                          <th className="pl-2 py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-oat-100">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="align-top font-semibold text-espresso">
                            <td className="whitespace-nowrap py-2.5 pr-3 text-[11px] text-espresso-muted">
                              {formatDateTime(log.createdAt)}
                            </td>
                            <td className="px-2 py-2.5 font-bold">
                              {log.adminDisplayName || log.adminUserId}
                            </td>
                            <td className="px-2 py-2.5">
                              <span className="rounded-lg bg-oat-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-espresso">
                                {log.action}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 font-mono text-[11px] text-espresso-soft">
                              {log.targetUserId || "—"}
                            </td>
                            <td className="max-w-md break-words pl-2 py-2.5 font-mono text-[11px] text-espresso-soft">
                              {JSON.stringify(log.details)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
