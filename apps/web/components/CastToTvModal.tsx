"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  Tv,
  X,
} from "lucide-react";
import { Dialog } from "./Dialog";
import { QrCodeSvg } from "./QrCodeSvg";

export interface CastToTvModalProps {
  open: boolean;
  onClose: () => void;
  cafeName: string;
  roomId: string;
  isPrivate: boolean;
  accessCode?: string | null;
  tableId?: string;
  tableName?: string;
}

export function CastToTvModal({
  open,
  onClose,
  cafeName,
  roomId,
  isPrivate,
  accessCode,
  tableId = "table_large_1",
  tableName = "Grand Lantern Table",
}: CastToTvModalProps) {
  const [copiedKey, setCopiedKey] = useState<"phone" | "tv" | "code" | null>(null);

  const urls = useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://tablefolk-iota.vercel.app";
    const cleanCode = accessCode?.trim().toUpperCase() || "";

    const phoneJoinUrl =
      isPrivate && cleanCode
        ? tableId && tableId !== "table_large_1"
          ? `${origin}/join/${encodeURIComponent(cleanCode)}?table=${encodeURIComponent(tableId)}`
          : `${origin}/join/${encodeURIComponent(cleanCode)}`
        : `${origin}/cafe?room=${encodeURIComponent(roomId)}&table=${encodeURIComponent(tableId)}&controller=1`;

    const tvUrl =
      isPrivate && cleanCode
        ? `${origin}/tv?code=${encodeURIComponent(cleanCode)}&table=${encodeURIComponent(tableId)}`
        : `${origin}/tv?room=${encodeURIComponent(roomId)}&table=${encodeURIComponent(tableId)}`;

    return { phoneJoinUrl, tvUrl, cleanCode };
  }, [accessCode, isPrivate, roomId, tableId]);

  if (!open) return null;

  async function copyText(text: string, key: "phone" | "tv" | "code") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
    } catch {
      // Clipboard fallback unavailable
    }
  }

  return (
    <Dialog label="Cast to TV & QR Join" onClose={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy">
        <div className="flex items-center justify-between border-b border-oat-200 bg-espresso px-5 py-4 text-oat-50">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amberwarm-400 text-espresso">
              <Tv className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold leading-tight">
                Shared TV &amp; QR Join
              </h2>
              <p className="text-[11px] font-semibold text-oat-200">
                {cafeName} · {tableName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cast to TV"
            className="rounded-xl p-1.5 text-oat-200 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[82dvh] space-y-4 overflow-y-auto p-5">
          {/* Privacy Assurance Pill */}
          <div className="flex items-start gap-2.5 rounded-2xl border border-sage-300 bg-sage-100 px-3.5 py-2.5 text-xs font-bold text-sage-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Zero secret leaks:</strong> The TV screen casts only the public board,
              dice, timers, and scores while every player&apos;s cards &amp; hidden roles stay
              private on their own phone.
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Phone QR Join Card */}
            <div className="flex flex-col items-center rounded-2xl border border-oat-300 bg-white p-4 text-center shadow-sm">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-amberwarm-100 px-3 py-1 text-[11px] font-extrabold text-amberwarm-600">
                <Smartphone className="h-3.5 w-3.5" /> Scan on Phone to Play
              </div>
              <div className="rounded-2xl border-2 border-oat-200 bg-white p-2 shadow-inner">
                <QrCodeSvg
                  value={urls.phoneJoinUrl}
                  size={168}
                  label="Scan with your phone camera to join this TableFolk table"
                />
              </div>
              {urls.cleanCode && (
                <button
                  type="button"
                  onClick={() => void copyText(urls.cleanCode, "code")}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-oat-100 px-3 py-1 font-mono text-sm font-black tracking-[0.2em] text-espresso hover:bg-oat-200"
                >
                  {urls.cleanCode}
                  {copiedKey === "code" ? (
                    <Check className="h-3.5 w-3.5 text-sage-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-espresso-muted" />
                  )}
                </button>
              )}
              <p className="mt-1.5 text-[11px] font-semibold text-espresso-muted">
                Phones auto-seat directly at <strong>{tableName}</strong> as private controllers.
              </p>
              <button
                type="button"
                onClick={() => void copyText(urls.phoneJoinUrl, "phone")}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-oat-200 px-3 py-2 text-xs font-extrabold text-espresso hover:bg-oat-300"
              >
                {copiedKey === "phone" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-sage-700" /> Phone Link Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Phone Join Link
                  </>
                )}
              </button>
            </div>

            {/* TV Display Casting Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-oat-300 bg-white p-4 shadow-sm">
              <div>
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-sage-100 px-3 py-1 text-[11px] font-extrabold text-sage-700">
                  <Tv className="h-3.5 w-3.5" /> Cast to TV / Second Monitor
                </div>
                <h3 className="font-display text-base font-bold text-espresso">
                  Big-Screen Board View
                </h3>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-espresso-soft">
                  Open this link on a Smart TV browser, AirPlay/Chromecast tab, or a second
                  window dragged onto your HDMI TV. No sign-in required on the TV!
                </p>
                <div className="mt-3 rounded-xl border border-oat-200 bg-oat-50 p-2.5 text-[11px] font-bold text-espresso-muted break-all">
                  {urls.tvUrl}
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <a
                  href={urls.tvUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sage-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
                >
                  <ExternalLink className="h-4 w-4" /> Open Big-Screen TV View
                </a>
                <button
                  type="button"
                  onClick={() => void copyText(urls.tvUrl, "tv")}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-oat-200 px-3 py-2 text-xs font-extrabold text-espresso hover:bg-oat-300"
                >
                  {copiedKey === "tv" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-sage-700" /> TV Link Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy TV Link
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
