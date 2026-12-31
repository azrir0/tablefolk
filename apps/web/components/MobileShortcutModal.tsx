"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, ExternalLink, Laptop, Smartphone, Sparkles, X } from "lucide-react";
import { Dialog } from "./Dialog";

const JUST_REGISTERED_SESSION_KEY = "tablefolk_just_registered_uid";
const SHORTCUT_SEEN_PREFIX = "tablefolk_pwa_shortcut_seen_";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

// Capture `beforeinstallprompt` eagerly on the client so even if it fires before
// the modal opens, the 1-Tap install button is immediately available.
let cachedInstallPrompt: BeforeInstallPromptEvent | null = null;
const installPromptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();
let installListenerInitialized = false;

function initInstallPromptCapture() {
  if (installListenerInitialized || typeof window === "undefined") return;
  installListenerInitialized = true;

  window.addEventListener("beforeinstallprompt", (event: Event) => {
    event.preventDefault();
    cachedInstallPrompt = event as BeforeInstallPromptEvent;
    for (const cb of installPromptListeners) cb(cachedInstallPrompt);
  });

  window.addEventListener("appinstalled", () => {
    cachedInstallPrompt = null;
    for (const cb of installPromptListeners) cb(null);
  });
}

if (typeof window !== "undefined") {
  initInstallPromptCapture();
}

/**
 * Mark a brand-new registered account in sessionStorage so the café can show
 * the one-time Mobile Home Screen Shortcut tutorial right after sign-up.
 * NEVER call this for guests or returning logins.
 */
export function markJustRegistered(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.sessionStorage.setItem(JUST_REGISTERED_SESSION_KEY, userId);
  } catch {
    // Ignore storage restrictions.
  }
}

/**
 * Returns true if the app is already launched as an installed standalone PWA.
 */
export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(display-mode: standalone)")?.matches) return true;
    if (window.matchMedia?.("(display-mode: fullscreen)")?.matches) return true;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
    if (typeof document !== "undefined" && document.referrer.startsWith("android-app://")) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors.
  }
  return false;
}

/**
 * STRICT RULE: Returns true ONLY for a brand-new registered user (never guests,
 * never returning logins, never standalone PWA) who has not dismissed this prompt.
 */
export function shouldShowMobileShortcutPrompt(
  profile: { userId: string; isGuest: boolean } | null
): boolean {
  if (typeof window === "undefined") return false;
  if (!profile || !profile.userId || profile.isGuest) return false;
  if (isStandalonePwa()) return false;
  try {
    const justRegisteredUid = window.sessionStorage.getItem(JUST_REGISTERED_SESSION_KEY);
    if (justRegisteredUid !== profile.userId) return false;
    const seen = window.localStorage.getItem(`${SHORTCUT_SEEN_PREFIX}${profile.userId}`);
    if (seen) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears the temporary sign-up session flag and records a permanent per-user
 * dismissed flag in localStorage so the prompt never nags again.
 */
export function dismissMobileShortcutPrompt(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(JUST_REGISTERED_SESSION_KEY);
    if (userId) {
      window.localStorage.setItem(`${SHORTCUT_SEEN_PREFIX}${userId}`, "1");
    }
  } catch {
    // Ignore storage restrictions.
  }
}

type TutorialTab = "ios" | "android";

interface DetectedDevice {
  platform: "ios" | "android" | "desktop";
  inAppBrowser: boolean;
  iosNonSafari: boolean;
}

function detectDevice(): DetectedDevice {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { platform: "desktop", inAppBrowser: false, iosNonSafari: false };
  }
  const ua = navigator.userAgent || "";
  const isIpadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const isIos = /iPad|iPhone|iPod/i.test(ua) || isIpadOs;
  const isAndroid = !isIos && /Android/i.test(ua);
  const inAppBrowser =
    /Instagram|FBAN|FBAV|FB_IAB|Messenger|WhatsApp|Line\/|MicroMessenger|Snapchat|TikTok|BytedanceWebview|Twitter|LinkedInApp/i.test(
      ua
    );
  const iosNonSafari = isIos && /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);

  return {
    platform: isIos ? "ios" : isAndroid ? "android" : "desktop",
    inAppBrowser,
    iosNonSafari,
  };
}

/* ---------- Crisp Inline SVG Visual Step Diagrams ---------- */

function IosShareStepSvg() {
  return (
    <svg
      viewBox="0 0 180 76"
      aria-hidden="true"
      className="h-[68px] w-full max-w-[180px] shrink-0 rounded-xl border border-oat-300/90 bg-oat-100/90"
    >
      {/* Mini Safari bottom bar */}
      <rect x="8" y="14" width="164" height="48" rx="14" fill="#FFFDF8" stroke="#E4D1B5" strokeWidth="1.5" />
      {/* Back chevron */}
      <path d="M27 33l-6 5 6 5" fill="none" stroke="#9B8878" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Forward chevron */}
      <path d="M47 33l6 5-6 5" fill="none" stroke="#C8B9A6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Highlighted Share button */}
      <circle cx="90" cy="38" r="18" fill="#E6F2EA" stroke="#215440" strokeWidth="2" />
      <g stroke="#215440" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M90 39V27" />
        <path d="M85.5 31.5L90 27l4.5 4.5" />
        <path d="M83 35.5h-1.5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h17a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H97" />
      </g>
      {/* Bookmarks icon */}
      <rect x="124" y="31" width="13" height="14" rx="2.5" fill="none" stroke="#9B8878" strokeWidth="1.8" />
      <path d="M130.5 31v14" stroke="#9B8878" strokeWidth="1.5" />
      {/* Tabs icon */}
      <rect x="148" y="33" width="11" height="11" rx="2" fill="none" stroke="#9B8878" strokeWidth="1.8" />
    </svg>
  );
}

function IosAddRowStepSvg() {
  return (
    <svg
      viewBox="0 0 180 76"
      aria-hidden="true"
      className="h-[68px] w-full max-w-[180px] shrink-0 rounded-xl border border-oat-300/90 bg-oat-100/90"
    >
      {/* Mini iOS sheet row */}
      <rect x="10" y="16" width="160" height="44" rx="12" fill="#FFFDF8" stroke="#215440" strokeWidth="1.8" />
      <text x="22" y="42" fill="#3B2B26" fontSize="11.5" fontWeight="800" fontFamily="system-ui, sans-serif">
        Add to Home Screen
      </text>
      {/* Rounded square + icon */}
      <rect x="140" y="27" width="22" height="22" rx="5.5" fill="#E6F2EA" stroke="#215440" strokeWidth="1.8" />
      <path d="M151 33v10M146 38h10" stroke="#215440" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function IosConfirmStepSvg() {
  return (
    <svg
      viewBox="0 0 180 76"
      aria-hidden="true"
      className="h-[68px] w-full max-w-[180px] shrink-0 rounded-xl border border-oat-300/90 bg-oat-100/90"
    >
      <rect x="10" y="10" width="160" height="56" rx="12" fill="#FFFDF8" stroke="#E4D1B5" strokeWidth="1.5" />
      {/* Header row with Add pill */}
      <text x="20" y="26" fill="#8C7768" fontSize="9.5" fontWeight="700" fontFamily="system-ui, sans-serif">
        Cancel
      </text>
      <rect x="128" y="14" width="35" height="18" rx="9" fill="#215440" />
      <text x="145.5" y="26" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="800" fontFamily="system-ui, sans-serif">
        Add
      </text>
      {/* App icon preview */}
      <rect x="20" y="35" width="24" height="24" rx="6" fill="#FAF4EA" stroke="#D8C2A2" strokeWidth="1.2" />
      <path d="M25 43h14v4c0 4-2.8 6.5-7 6.5S25 51 25 47Z" fill="#215440" />
      <rect x="29.5" y="45" width="5" height="5" rx="1.2" fill="#FFF3D7" transform="rotate(-12 32 47.5)" />
      <text x="52" y="46" fill="#3B2B26" fontSize="11" fontWeight="800" fontFamily="system-ui, sans-serif">
        TableFolk
      </text>
      <text x="52" y="57" fill="#755E51" fontSize="8.5" fontWeight="600" fontFamily="system-ui, sans-serif">
        Virtual Board Game Café
      </text>
    </svg>
  );
}

function AndroidMenuStepSvg() {
  return (
    <svg
      viewBox="0 0 180 76"
      aria-hidden="true"
      className="h-[68px] w-full max-w-[180px] shrink-0 rounded-xl border border-oat-300/90 bg-oat-100/90"
    >
      {/* Mini Chrome address bar */}
      <rect x="8" y="14" width="164" height="48" rx="14" fill="#FFFDF8" stroke="#E4D1B5" strokeWidth="1.5" />
      {/* URL pill */}
      <rect x="18" y="25" width="104" height="26" rx="13" fill="#F2E6D2" />
      <circle cx="31" cy="38" r="4" fill="#215440" />
      <text x="41" y="41.5" fill="#5B4737" fontSize="10" fontWeight="700" fontFamily="system-ui, sans-serif">
        tablefolk
      </text>
      {/* Highlighted 3-dot vertical menu */}
      <circle cx="147" cy="38" r="16" fill="#E6F2EA" stroke="#215440" strokeWidth="2" />
      <circle cx="147" cy="31" r="2.2" fill="#215440" />
      <circle cx="147" cy="38" r="2.2" fill="#215440" />
      <circle cx="147" cy="45" r="2.2" fill="#215440" />
    </svg>
  );
}

function AndroidInstallRowStepSvg() {
  return (
    <svg
      viewBox="0 0 180 76"
      aria-hidden="true"
      className="h-[68px] w-full max-w-[180px] shrink-0 rounded-xl border border-oat-300/90 bg-oat-100/90"
    >
      <rect x="10" y="16" width="160" height="44" rx="12" fill="#FFFDF8" stroke="#215440" strokeWidth="1.8" />
      {/* Phone + download arrow icon */}
      <rect x="20" y="26" width="16" height="24" rx="3.5" fill="#E6F2EA" stroke="#215440" strokeWidth="1.8" />
      <path d="M28 32v9m0 0-3-3m3 3 3-3" fill="none" stroke="#215440" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <text x="44" y="36" fill="#3B2B26" fontSize="10.5" fontWeight="800" fontFamily="system-ui, sans-serif">
        Add to Home screen
      </text>
      <text x="44" y="49" fill="#665047" fontSize="9" fontWeight="700" fontFamily="system-ui, sans-serif">
        or &quot;Install app&quot;
      </text>
    </svg>
  );
}

function AndroidConfirmStepSvg() {
  return (
    <svg
      viewBox="0 0 180 76"
      aria-hidden="true"
      className="h-[68px] w-full max-w-[180px] shrink-0 rounded-xl border border-oat-300/90 bg-oat-100/90"
    >
      <rect x="10" y="10" width="160" height="56" rx="12" fill="#FFFDF8" stroke="#E4D1B5" strokeWidth="1.5" />
      {/* App icon + label */}
      <rect x="20" y="20" width="24" height="24" rx="6" fill="#FAF4EA" stroke="#D8C2A2" strokeWidth="1.2" />
      <path d="M25 28h14v4c0 4-2.8 6.5-7 6.5S25 36 25 32Z" fill="#215440" />
      <rect x="29.5" y="30" width="5" height="5" rx="1.2" fill="#FFF3D7" transform="rotate(-12 32 32.5)" />
      <text x="51" y="31" fill="#3B2B26" fontSize="10.5" fontWeight="800" fontFamily="system-ui, sans-serif">
        Install TableFolk?
      </text>
      {/* Install pill */}
      <rect x="108" y="41" width="52" height="19" rx="9.5" fill="#215440" />
      <text x="134" y="53.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="800" fontFamily="system-ui, sans-serif">
        Install
      </text>
    </svg>
  );
}

export interface MobileShortcutModalProps {
  open: boolean;
  onClose: () => void;
  userId?: string;
  /** When opened manually by any user from the Café menu or Fullscreen icon. */
  manual?: boolean;
}

export function MobileShortcutModal({
  open,
  onClose,
  userId,
  manual = false,
}: MobileShortcutModalProps) {
  const [device, setDevice] = useState<DetectedDevice>({
    platform: "desktop",
    inAppBrowser: false,
    iosNonSafari: false,
  });
  const [tab, setTab] = useState<TutorialTab>("ios");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedInstallPrompt
  );
  const [installing, setInstalling] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);

  useEffect(() => {
    const detected = detectDevice();
    setDevice(detected);
    setTab(detected.platform === "android" ? "android" : "ios");
  }, []);

  useEffect(() => {
    initInstallPromptCapture();
    setInstallPrompt(cachedInstallPrompt);
    const onPromptChange = (ev: BeforeInstallPromptEvent | null) => {
      setInstallPrompt(ev);
    };
    installPromptListeners.add(onPromptChange);
    return () => {
      installPromptListeners.delete(onPromptChange);
    };
  }, []);

  if (!open) return null;

  const handleDismiss = () => {
    if (!manual) {
      dismissMobileShortcutPrompt(userId ?? "");
    }
    onClose();
  };

  const handleOneTapInstall = async () => {
    if (!installPrompt || installing) return;
    setInstalling(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        cachedInstallPrompt = null;
        setInstallPrompt(null);
        setInstalledNow(true);
        dismissMobileShortcutPrompt(userId ?? "");
      }
    } catch {
      // Prompt was cancelled or unavailable — user still has step-by-step instructions below.
    } finally {
      setInstalling(false);
    }
  };

  const iosSteps = [
    {
      num: 1,
      title: "Tap the Share button in Safari",
      desc: "Look for the square-with-up-arrow icon in Safari’s bottom toolbar (or top-right on iPad).",
      diagram: <IosShareStepSvg />,
    },
    {
      num: 2,
      title: 'Scroll down & tap "Add to Home Screen"',
      desc: "Scroll the share sheet until you see the rounded + row labeled Add to Home Screen.",
      diagram: <IosAddRowStepSvg />,
    },
    {
      num: 3,
      title: 'Tap "Add" to finish',
      desc: "Confirm the TableFolk icon in the top-right corner — now launch the café in one tap!",
      diagram: <IosConfirmStepSvg />,
    },
  ];

  const androidSteps = [
    {
      num: 1,
      title: "Tap the Chrome menu (⋮)",
      desc: "Tap the three vertical dots in the top-right corner next to the address bar.",
      diagram: <AndroidMenuStepSvg />,
    },
    {
      num: 2,
      title: 'Tap "Add to Home screen" or "Install app"',
      desc: "Choose the install / home-screen option from Chrome’s dropdown menu.",
      diagram: <AndroidInstallRowStepSvg />,
    },
    {
      num: 3,
      title: 'Tap "Install" or "Add" to confirm',
      desc: "TableFolk appears right on your home screen and opens full-screen like a native app.",
      diagram: <AndroidConfirmStepSvg />,
    },
  ];

  const steps = tab === "ios" ? iosSteps : androidSteps;

  return (
    <Dialog label="Add TableFolk to your Home Screen" onClose={handleDismiss}>
      <div
        data-testid="mobile-shortcut-modal"
        className="flex w-full max-w-[560px] flex-col overflow-hidden rounded-3xl bg-oat-50 text-espresso"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-oat-200 bg-oat-100/90 px-5 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-oat-300 bg-oat-50 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/icon-192.png"
                alt="TableFolk app icon"
                width={56}
                height={56}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2.5 py-0.5 text-[11px] font-extrabold text-sage-700">
                <Sparkles className="h-3 w-3" />
                {manual ? "Full-Screen App Mode" : "Account Created!"}
              </div>
              <h2 className="mt-1 font-display text-xl font-bold leading-tight text-espresso sm:text-2xl">
                Add TableFolk to Your Home Screen
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close home screen shortcut tutorial"
            onClick={handleDismiss}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p className="text-sm font-semibold leading-relaxed text-espresso-soft">
            Pin TableFolk to your phone like an app to hide the browser URL bar completely for a
            full-screen portrait &amp; landscape game table and 1-tap returns.
          </p>

          {/* 1-Tap Native Install CTA (Android / supported Chrome) */}
          {installedNow ? (
            <div className="flex items-center gap-3 rounded-2xl border border-sage-300 bg-sage-100/90 px-4 py-3 text-sm font-bold text-sage-700">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>TableFolk is being added to your Home Screen! See you at the tables.</span>
            </div>
          ) : (
            installPrompt && (
              <div className="rounded-2xl border-2 border-sage-500/70 bg-sage-100/70 p-3.5">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-sage-700">
                      Instant Install Available
                    </div>
                    <p className="text-xs font-semibold text-espresso-soft">
                      Your browser supports one-tap Home Screen installation.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="pwa-one-tap-install"
                    disabled={installing}
                    onClick={() => void handleOneTapInstall()}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-sage-700 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-sage-500 disabled:opacity-60"
                  >
                    <Download className="h-4 w-4" />
                    {installing ? "Opening…" : "Install TableFolk (1-Tap)"}
                  </button>
                </div>
              </div>
            )
          )}

          {/* Contextual Tip: In-App Browser */}
          {device.inAppBrowser && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amberwarm-400 bg-amberwarm-100/90 px-3.5 py-2.5 text-xs font-bold text-espresso">
              <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-amberwarm-600" />
              <p className="leading-relaxed">
                Looks like you opened TableFolk inside an in-app browser (like Instagram, WhatsApp,
                or Messenger). Tap the browser menu (⋯ or ⋮) and pick{" "}
                <span className="underline">Open in Safari</span> or{" "}
                <span className="underline">Open in Chrome</span> first!
              </p>
            </div>
          )}

          {/* Contextual Tip: iOS Non-Safari */}
          {device.iosNonSafari && !device.inAppBrowser && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amberwarm-400 bg-amberwarm-100/80 px-3.5 py-2.5 text-xs font-bold text-espresso">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-amberwarm-600" />
              <p className="leading-relaxed">
                On iPhone &amp; iPad, open TableFolk in <strong>Safari</strong> for the cleanest
                full-screen Home Screen app experience.
              </p>
            </div>
          )}

          {/* Contextual Tip: Desktop Sign-Up */}
          {device.platform === "desktop" && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-oat-300 bg-oat-100/90 px-3.5 py-2.5 text-xs font-semibold text-espresso-soft">
              <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-sage-700" />
              <p className="leading-relaxed">
                <strong className="text-espresso">On a computer right now?</strong> Open TableFolk
                on your phone browser and follow these quick steps anytime!
              </p>
            </div>
          )}

          {/* Platform Tab Switcher */}
          <div
            role="tablist"
            aria-label="Choose your phone type"
            className="grid grid-cols-2 gap-1.5 rounded-2xl bg-oat-200/80 p-1"
          >
            <button
              type="button"
              role="tab"
              data-testid="shortcut-tab-ios"
              aria-selected={tab === "ios"}
              onClick={() => setTab("ios")}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition sm:text-sm ${
                tab === "ios"
                  ? "bg-oat-50 text-sage-700 shadow-sm"
                  : "text-espresso-soft hover:text-espresso"
              }`}
            >
              <Smartphone className="h-4 w-4 shrink-0" />
              <span>iPhone / iPad (Safari)</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="shortcut-tab-android"
              aria-selected={tab === "android"}
              onClick={() => setTab("android")}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition sm:text-sm ${
                tab === "android"
                  ? "bg-oat-50 text-sage-700 shadow-sm"
                  : "text-espresso-soft hover:text-espresso"
              }`}
            >
              <Smartphone className="h-4 w-4 shrink-0" />
              <span>Android (Chrome)</span>
            </button>
          </div>

          {/* Numbered Visual Step-by-Step Cards */}
          <ol className="space-y-2.5" aria-label={tab === "ios" ? "iOS Safari steps" : "Android Chrome steps"}>
            {steps.map((step) => (
              <li
                key={step.num}
                className="flex flex-col gap-3 rounded-2xl border border-oat-200 bg-white/85 p-3 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5 sm:flex-1">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sage-700 text-xs font-extrabold text-white">
                    {step.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-espresso">{step.title}</div>
                    <p className="mt-0.5 text-xs font-semibold leading-snug text-espresso-soft">
                      {step.desc}
                    </p>
                  </div>
                </div>
                <div className="flex justify-center sm:justify-end">{step.diagram}</div>
              </li>
            ))}
          </ol>

          {/* Subtle universal tip for in-app browsers if not already shown as big banner */}
          {!device.inAppBrowser && (
            <p className="rounded-xl bg-oat-100/80 px-3 py-2 text-[11px] font-semibold text-espresso-muted">
              <strong className="text-espresso-soft">Tip:</strong> If you opened a link from
              Instagram, WhatsApp, or Messenger, choose <em>Open in Safari</em> or{" "}
              <em>Open in Chrome</em> first so the Home Screen button appears.
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-oat-200 bg-oat-100/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end">
          {manual ? (
            <button
              type="button"
              data-testid="shortcut-got-it"
              onClick={handleDismiss}
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-sage-700 px-5 py-2 text-sm font-extrabold text-white shadow-sm transition hover:bg-sage-500"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                data-testid="shortcut-maybe-later"
                onClick={handleDismiss}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-oat-300 bg-oat-50 px-4 py-2 text-sm font-bold text-espresso-soft transition hover:bg-oat-200/70"
              >
                Maybe later
              </button>
              <button
                type="button"
                data-testid="shortcut-got-it"
                onClick={handleDismiss}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-sage-700 px-5 py-2 text-sm font-extrabold text-white shadow-sm transition hover:bg-sage-500"
              >
                Got it, don&apos;t show again
              </button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
