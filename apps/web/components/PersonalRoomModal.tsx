"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  DoorOpen,
  Palette,
  Settings2,
  RotateCcw,
  Globe,
  Home,
  LoaderCircle,
  Lock,
  ShoppingBag,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  COSMETIC_CATALOG,
  DEFAULT_PERSONAL_ROOM_CONFIG,
  getCosmeticById,
  type CosmeticCatalogItem,
  type PersonalRoomAccessMode,
  type PersonalRoomConfig,
  type PersonalRoomDTO,
  type PersonalRoomUpdatePayload,
  type UserProfileDTO,
} from "@tablefolk/shared";
import {
  fetchMyPersonalRoom,
  joinPersonalRoomByCode,
  updateMyPersonalRoom,
} from "@/lib/api";
import { ArtPreview, ItemTile } from "./CosmeticPreview";
import { soundEngine } from "@/lib/sound";
import { Dialog } from "./Dialog";

export interface PersonalRoomModalProps {
  profile: UserProfileDTO;
  ownedItemIds: string[];
  isInsideOwnPersonalRoom?: boolean;
  currentPersonalRoomCode?: string;
  currentPersonalRoomName?: string;
  onEnterPersonalRoom: (
    roomId: string,
    roomCode: string,
    room: PersonalRoomDTO
  ) => void;
  onLiveRoomUpdated?: (
    patch: PersonalRoomUpdatePayload,
    updatedRoom: PersonalRoomDTO
  ) => void;
  onReturnToPublicCafe?: () => void;
  suggestion?: { itemId: string };
  onOpenBoutique?: (tab: "room", draft: { name: string; config: PersonalRoomConfig; itemId?: string }) => void;
  onOpenUpgradeModal?: () => void;
  onClose: () => void;
}

type DecorSlotKey = "theme" | "floor" | "rug" | "lighting" | "decor";

const DECOR_SLOTS: ReadonlyArray<{
  key: DecorSlotKey;
  category:
    | "room_theme"
    | "room_floor"
    | "room_rug"
    | "room_lighting"
    | "room_decor";
  label: string;
}> = [
  { key: "theme", category: "room_theme", label: "Theme" },
  { key: "floor", category: "room_floor", label: "Floor" },
  { key: "rug", category: "room_rug", label: "Rug" },
  { key: "lighting", category: "room_lighting", label: "Lighting" },
  { key: "decor", category: "room_decor", label: "Accents" },
];

const ACCESS_MODES: ReadonlyArray<{
  id: PersonalRoomAccessMode;
  label: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "open",
    label: "Open Link",
    description: "Anyone with your room code or link can drop in.",
    Icon: Globe,
  },
  {
    id: "friends",
    label: "Friends Only",
    description: "Only accepted TableFolk friends can enter.",
    Icon: Users,
  },
  {
    id: "locked",
    label: "Locked",
    description: "Private to you until you open the door.",
    Icon: Lock,
  },
];

export function PersonalRoomModal({
  profile,
  ownedItemIds,
  isInsideOwnPersonalRoom = false,
  currentPersonalRoomCode = "",
  currentPersonalRoomName = "",
  onEnterPersonalRoom,
  onLiveRoomUpdated,
  onReturnToPublicCafe,
  suggestion,
  onOpenBoutique,
  onOpenUpgradeModal,
  onClose,
}: PersonalRoomModalProps) {
  const [page, setPage] = useState<"style" | "settings" | "visit">(profile.isGuest ? "visit" : "style");
  const [peekId, setPeekId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [manualCopy, setManualCopy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [room, setRoom] = useState<PersonalRoomDTO | null>(null);
  const [loading, setLoading] = useState(!profile.isGuest);
  const [draftName, setDraftName] = useState("");
  const [draftAccess, setDraftAccess] = useState<PersonalRoomAccessMode>("open");
  const [draftConfig, setDraftConfig] = useState<PersonalRoomConfig>({
    ...DEFAULT_PERSONAL_ROOM_CONFIG,
  });
  const [activeSlot, setActiveSlot] = useState<DecorSlotKey>("theme");

  const [saving, setSaving] = useState(false);
  const [enteringOwn, setEnteringOwn] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [visitCode, setVisitCode] = useState("");
  const [visitingFriend, setVisitingFriend] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const item = getCosmeticById(suggestion?.itemId);
    const slot = DECOR_SLOTS.find(s => s.category === item?.category);
    if (!slot || !item) return;
    setPage("style");
    setActiveSlot(slot.key);
    setPeekId(item.id);
  }, [suggestion]);

  const ownedSet = useMemo(() => new Set(ownedItemIds), [ownedItemIds]);

  const showTempNotice = useCallback((msg: string) => {
    setNotice(msg);
    setError(null);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  useEffect(() => {
    if (profile.isGuest) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setError(null);
    setLoading(true);
    fetchMyPersonalRoom()
      .then((myRoom) => {
        if (cancelled) return;
        setRoom(myRoom);
        setDraftName(myRoom.name);
        setDraftAccess(myRoom.accessMode);
        setDraftConfig({ ...myRoom.config });
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.userId, profile.isGuest, reload]);

  const slotItemsByCategory = useMemo(() => {
    const map: Record<string, CosmeticCatalogItem[]> = {};
    for (const slot of DECOR_SLOTS) {
      map[slot.key] = COSMETIC_CATALOG.filter(
        (item) => item.category === slot.category
      );
    }
    return map;
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!room) return false;
    if (draftName.trim() !== room.name) return true;
    if (draftAccess !== room.accessMode) return true;
    return (
      draftConfig.theme !== room.config.theme ||
      draftConfig.floor !== room.config.floor ||
      draftConfig.rug !== room.config.rug ||
      draftConfig.lighting !== room.config.lighting ||
      draftConfig.decor !== room.config.decor
    );
  }, [room, draftName, draftAccess, draftConfig]);

  const persistPatch = useCallback(
    async (
      patch: PersonalRoomUpdatePayload,
      successMsg?: string
    ): Promise<PersonalRoomDTO | null> => {
      setSaving(true);
      setError(null);
      try {
        const updated = await updateMyPersonalRoom(patch);
        setRoom(updated);
        if (patch.name !== undefined) setDraftName(updated.name);
        if (patch.accessMode !== undefined) setDraftAccess(updated.accessMode);
        if (patch.config) setDraftConfig({ ...updated.config });
        if (isInsideOwnPersonalRoom) {
          onLiveRoomUpdated?.(patch, updated);
        }
        soundEngine.playEmotePop();
        if (successMsg) showTempNotice(successMsg);
        return updated;
      } catch (err) {
        setError((err as Error).message);
        return null;
      } finally {
        setSaving(false);
      }
    },
    [isInsideOwnPersonalRoom, onLiveRoomUpdated, showTempNotice]
  );

  async function handleSelectDecor(slotKey: DecorSlotKey, item: CosmeticCatalogItem) {
    const owned = item.isStarter || ownedSet.has(item.id);
    if (!owned) {
      return;
    }
    setPeekId(null);
    if (item.id === draftConfig[slotKey]) return;
    const nextConfig: PersonalRoomConfig = {
      ...draftConfig,
      [slotKey]: item.id,
    };
    setDraftConfig(nextConfig);

    // Only owned selections in a hosted room go live.
    if (isInsideOwnPersonalRoom) {
      const saved = await persistPatch({ config: nextConfig });
      if (!saved && room) setDraftConfig(room.config);
    }
  }

  async function handleSelectAccess(mode: PersonalRoomAccessMode) {
    setDraftAccess(mode);
    if (isInsideOwnPersonalRoom) {
      const saved = await persistPatch({ accessMode: mode });
      if (!saved && room) setDraftAccess(room.accessMode);
    }
  }

  async function handleSaveSettings(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = draftName.trim();
    if (trimmed.length < 2) {
      setPage("settings");
      setError("Enter at least two characters for the room name.");
      return;
    }
    await persistPatch(
      {
        name: trimmed,
        accessMode: draftAccess,
        config: draftConfig,
      },
      isInsideOwnPersonalRoom
        ? "Personal Room saved and updated live!"
        : "Personal Room settings saved!"
    );
  }

  async function handleEnterOwnRoom() {
    if (!room || enteringOwn) return;
    setEnteringOwn(true);
    setError(null);
    try {
      let latest = room;
      if (hasUnsavedChanges) {
        const trimmed = draftName.trim();
        if (trimmed.length < 2) {
          setPage("settings");
          setError("Enter at least two characters for the room name.");
          setEnteringOwn(false);
          return;
        }
        const saved = await persistPatch({
          name: trimmed,
          accessMode: draftAccess,
          config: draftConfig,
        });
        if (!saved) {
          setEnteringOwn(false);
          return;
        }
        latest = saved;
      }

      const joined = await joinPersonalRoomByCode(latest.roomCode);
      soundEngine.playTurnChime();
      onEnterPersonalRoom(joined.roomId, joined.roomCode, joined.room);
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setEnteringOwn(false);
    }
  }

  async function handleCopyInviteLink() {
    if (!room || typeof window === "undefined") return;
    const url = `${window.location.origin}/cafe?room=${encodeURIComponent(room.roomCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showTempNotice("Invite link copied.");
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setManualCopy(true);
      showTempNotice("Select the invite link to copy it.");
    }
  }

  async function handleVisitFriendRoom(e: React.FormEvent) {
    e.preventDefault();
    const clean = visitCode.trim().toUpperCase();
    if (visitingFriend || hasUnsavedChanges) return;
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      setError("Enter a six-character code or paste the full invite link.");
      return;
    }
    setVisitingFriend(true);
    setError(null);
    try {
      const joined = await joinPersonalRoomByCode(clean);
      soundEngine.playTurnChime();
      onEnterPersonalRoom(joined.roomId, joined.roomCode, joined.room);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setVisitingFriend(false);
    }
  }

  const currentSlotItems = slotItemsByCategory[activeSlot] ?? [];
  const busy = saving || enteringOwn || visitingFriend;
  const inRoom = Boolean(currentPersonalRoomCode || isInsideOwnPersonalRoom);
  const selection = getCosmeticById(peekId ?? draftConfig[activeSlot]);
  const owned = selection && (selection.isStarter || ownedSet.has(selection.id));
  const preview = useMemo(() => peekId ? { ...draftConfig, [activeSlot]: peekId } : draftConfig,
    [peekId, activeSlot, draftConfig]);
  const tabs = [["style", "Decorate", Palette], ["settings", "Settings", Settings2], ["visit", "Visit", DoorOpen]] as const;
  const close = () => {
    if (busy) return;
    if (hasUnsavedChanges) setConfirmClose(true);
    else onClose();
  };
  const roomLink = room && typeof window !== "undefined"
    ? `${window.location.origin}/cafe?room=${room.roomCode}` : "";

  const invite = room && (
    <div className="room-invite">
      <span>Room code <b>{room.roomCode}</b></span>
      <button className="atelier-secondary" disabled={room.accessMode === "locked" || draftAccess === "locked"}
        onClick={handleCopyInviteLink}>
        {copiedLink ? <Check size={16} /> : <Copy size={16} />}{copiedLink ? "Copied" : "Copy invite"}
      </button>
      {manualCopy && <input readOnly aria-label="Invite link" onFocus={e => e.target.select()} value={roomLink} />}
    </div>
  );

  return (
    <Dialog label="Personal Room" onClose={close}>
      <div className="atelier personal-studio" onKeyDown={e => {
        if (e.key === "Escape") {
          e.preventDefault();
          if (confirmClose) setConfirmClose(false);
          else close();
        }
      }}>
        <header className="atelier-bar">
          <h2><Home size={22} />Personal Room</h2>
          {inRoom && onReturnToPublicCafe && (
            <button className="atelier-secondary" disabled={busy || hasUnsavedChanges} onClick={() => {
              onReturnToPublicCafe(); onClose();
            }}>Public café</button>
          )}
          <button aria-label="Close Personal Room" disabled={busy} onClick={close}><X size={20} /></button>
        </header>
        {!profile.isGuest && <div className="atelier-tabs" role="group" aria-label="Personal room sections">
          {tabs.map(([id, label, Icon]) => (
            <button key={id} aria-pressed={page === id} onClick={() => {
              setPage(id); setNotice(null); setConfirmClose(false);
              if (room) setError(null);
            }}>
              <Icon size={17} />{label}
            </button>
          ))}
        </div>}
        {confirmClose && hasUnsavedChanges ? (
          <div className="atelier-note discard" role="alert">
            Discard unsaved changes?
            <button onClick={() => setConfirmClose(false)}>Keep editing</button>
            <button onClick={onClose}>Discard</button>
          </div>
        ) : (error || notice) && (
          <div className="atelier-note" role={error ? "alert" : "status"}>
            {error || notice}
            <button onClick={() => { setError(null); setNotice(null); }} aria-label="Dismiss message"><X size={16} /></button>
          </div>
        )}
        {page === "visit" ? (
          <div className="atelier-scroll">
            <form className="atelier-code" onSubmit={handleVisitFriendRoom}>
              <DoorOpen size={34} />
              <h3>Visit a friend</h3>
              {inRoom && <p>You’re in <strong>{currentPersonalRoomName || currentPersonalRoomCode}</strong> · {currentPersonalRoomCode}</p>}
              <label htmlFor="visit-room">Enter a six-character room code or paste an invite link.</label>
              <input id="visit-room" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                placeholder="Room code or link" value={visitCode} disabled={busy} maxLength={512}
                onChange={e => {
                  const raw = e.target.value;
                  const linkCode = raw.match(/[?&]room=([a-z0-9]{6})(?:[&#]|$)/i)?.[1];
                  setVisitCode((linkCode ?? raw).toUpperCase());
                }} />
              <button className="atelier-primary" disabled={busy || !visitCode.trim() || hasUnsavedChanges}>
                {visitingFriend ? "Joining…" : "Visit room"}
              </button>
              {hasUnsavedChanges && <p>Save your room before visiting.</p>}
              {profile.isGuest && onOpenUpgradeModal && (
                <button type="button" className="atelier-secondary" onClick={() => { onClose(); onOpenUpgradeModal(); }}>
                  <UserCheck size={17} />Save account to host a room
                </button>
              )}
            </form>
          </div>
        ) : loading ? (
          <p className="atelier-empty" role="status"><LoaderCircle className="animate-spin" />Opening your room…</p>
        ) : !room ? (
          <p className="atelier-empty">Room unavailable.
            <button className="atelier-secondary" onClick={() => setReload(v => v + 1)}>Try again</button>
          </p>
        ) : (
          <div className="atelier-workspace">
            <aside className="atelier-preview">
              <ArtPreview name={draftName || "My café"} room={page === "style" ? preview : draftConfig}
                item={page === "style" ? selection : undefined} />
              <div className="atelier-info" aria-live="polite">
                {page === "style" && selection ? (
                  <>
                    <div>
                      <span className="atelier-kicker">{peekId ? "Preview only" : isInsideOwnPersonalRoom ? "Live in your room" : "Selected"}</span>
                      <h3>{selection.name}</h3>
                      <p>{selection.description}</p>
                    </div>
                    {peekId && <div className="atelier-actions">
                      {owned ? (
                        <button className="atelier-primary" disabled={busy} onClick={() => void handleSelectDecor(activeSlot, selection)}>
                          Apply to room
                        </button>
                      ) : onOpenBoutique && (
                        <button className="atelier-primary" disabled={busy}
                          onClick={() => onOpenBoutique("room", { name: draftName, config: draftConfig, itemId: selection.id })}>
                          <ShoppingBag size={16} />Shop · {selection.priceBeans} Beans
                        </button>
                      )}
                      <button className="atelier-secondary" aria-label="Reset preview" onClick={() => setPeekId(null)}><RotateCcw size={17} /></button>
                    </div>}
                  </>
                ) : (
                  <div>
                    <span className="atelier-kicker">{room.visitsCount} {room.visitsCount === 1 ? "visit" : "visits"}</span>
                    <h3>{draftName || "My café"}</h3>
                    <p>{ACCESS_MODES.find(mode => mode.id === draftAccess)?.description}</p>
                  </div>
                )}
              </div>
              {invite}
            </aside>
            {page === "style" ? (
              <section className="atelier-catalog" aria-label="Room finishes">
                <div className="atelier-filters" role="group" aria-label="Décor category">
                  {DECOR_SLOTS.map(slot => (
                    <button key={slot.key} aria-pressed={slot.key === activeSlot}
                      onClick={() => { setActiveSlot(slot.key); setPeekId(null); }}>
                      {slot.label}
                    </button>
                  ))}
                </div>
                <div className="atelier-scroll" key={activeSlot}>
                  <div className="atelier-grid">
                    {currentSlotItems.map(item => {
                      const unlocked = item.isStarter || ownedSet.has(item.id);
                      return <ItemTile key={item.id} item={item} owned={unlocked} disabled={busy}
                        selected={selection?.id === item.id} active={draftConfig[activeSlot] === item.id}
                        onSelect={() => {
                          if (unlocked) void handleSelectDecor(activeSlot, item);
                          else setPeekId(item.id);
                        }} />;
                    })}
                  </div>
                  <div className="room-tip">
                    <p>{isInsideOwnPersonalRoom ? "Owned pieces update your room immediately." : "Choose a piece to see it in your room."} Locked items are free to preview.</p>
                    {onOpenBoutique && <button className="atelier-secondary" disabled={busy}
                      onClick={() => onOpenBoutique("room", { name: draftName, config: draftConfig })}>
                      <ShoppingBag size={16} />Boutique
                    </button>}
                  </div>
                </div>
              </section>
            ) : (
              <div className="atelier-scroll room-settings">
                <label htmlFor="personal-name">Room name <span>{draftName.length}/40</span></label>
                <input id="personal-name" value={draftName} maxLength={40} disabled={busy}
                  onChange={e => setDraftName(e.target.value)} />
                <fieldset disabled={busy}>
                  <legend>Who can enter?</legend>
                  {ACCESS_MODES.map(({ id, label, description, Icon }) => (
                    <label key={id}>
                      <Icon className="h-5 w-5" />
                      <span>{label}<small>{description}</small></span>
                      <input type="radio" name="access" value={id} checked={draftAccess === id}
                        onChange={() => void handleSelectAccess(id)} />
                    </label>
                  ))}
                </fieldset>
                {isInsideOwnPersonalRoom && <p>Access changes apply immediately.</p>}
                <div className="mobile-invite">{invite}</div>
              </div>
            )}
          </div>
        )}
        {room && (page !== "visit" || hasUnsavedChanges) && <footer className="atelier-footer">
          <button className="atelier-secondary" disabled={busy || !hasUnsavedChanges} onClick={() => void handleSaveSettings()}>
            {saving ? "Saving…" : hasUnsavedChanges ? "Save changes" : "Saved"}
          </button>
          {isInsideOwnPersonalRoom ? (
            <button className="atelier-primary" disabled={busy} onClick={close}>Back to room</button>
          ) : (
            <button className="atelier-primary" disabled={busy} onClick={handleEnterOwnRoom}>
              <DoorOpen size={17} />{enteringOwn ? "Entering…" : hasUnsavedChanges ? "Save & enter" : "Enter my room"}
            </button>
          )}
        </footer>}
      </div>
    </Dialog>
  );
}
