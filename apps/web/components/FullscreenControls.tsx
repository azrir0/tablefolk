"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { isStandalonePwa } from "./MobileShortcutModal";

type FullscreenDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as FullscreenDoc;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export function isFullscreenApiSupported(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as FullscreenDoc;
  const root = document.documentElement as FullscreenEl | null;
  if (!root) return false;
  const hasRequest =
    typeof root.requestFullscreen === "function" ||
    typeof root.webkitRequestFullscreen === "function";
  if (!hasRequest) return false;
  // On iPhone Safari, fullscreenEnabled is false (or undefined without webkit support)
  if (typeof doc.fullscreenEnabled === "boolean") {
    return doc.fullscreenEnabled || Boolean(doc.webkitFullscreenEnabled);
  }
  if (typeof doc.webkitFullscreenEnabled === "boolean") {
    return doc.webkitFullscreenEnabled;
  }
  return true;
}

export function useFullscreenState() {
  const [mounted, setMounted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    setMounted(true);
    setCanFullscreen(isFullscreenApiSupported());
    setIsStandalone(isStandalonePwa());
    setIsFullscreen(Boolean(getFullscreenElement()));
    setIsTouchDevice(
      Boolean(
        window.matchMedia?.("(pointer: coarse)")?.matches ||
          (navigator.maxTouchPoints ?? 0) > 0
      )
    );

    const sync = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
      setIsStandalone(isStandalonePwa());
    };

    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync as EventListener);
    window.addEventListener("resize", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync as EventListener);
      window.removeEventListener("resize", sync);
    };
  }, []);

  const toggleFullscreen = useCallback(async (): Promise<boolean> => {
    if (typeof document === "undefined") return false;
    const doc = document as FullscreenDoc;
    const root = document.documentElement as FullscreenEl;
    try {
      if (getFullscreenElement()) {
        if (typeof doc.exitFullscreen === "function") {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === "function") {
          await doc.webkitExitFullscreen();
        }
        return true;
      }

      if (typeof root.requestFullscreen === "function") {
        // Hide Android navigation bar alongside the browser URL bar when supported
        try {
          await root.requestFullscreen({ navigationUI: "hide" });
        } catch {
          await root.requestFullscreen();
        }
        return true;
      }

      if (typeof root.webkitRequestFullscreen === "function") {
        await root.webkitRequestFullscreen();
        return true;
      }
    } catch {
      // Browser rejected or user dismissed fullscreen request
    }
    return false;
  }, []);

  return {
    mounted,
    isFullscreen,
    canFullscreen,
    isStandalone,
    isTouchDevice,
    toggleFullscreen,
  };
}

export interface FullscreenToggleButtonProps {
  /** Visual variant matching either the warm cream Café toolbar or dark in-match toolbars. */
  variant?: "cafe" | "match";
  /**
   * Optional fallback callback for browsers without Fullscreen API (e.g. iPhone Safari)
   * so tapping opens the Add-to-Home-Screen fullscreen guide instead of doing nothing.
   */
  onOpenInstallGuide?: () => void;
  /** Restrict button visibility to touch / mobile viewports when desired. */
  mobileOnly?: boolean;
  className?: string;
}

export function FullscreenToggleButton({
  variant = "match",
  onOpenInstallGuide,
  mobileOnly = false,
  className = "",
}: FullscreenToggleButtonProps) {
  const {
    mounted,
    isFullscreen,
    canFullscreen,
    isStandalone,
    isTouchDevice,
    toggleFullscreen,
  } = useFullscreenState();

  if (!mounted || isStandalone) return null;
  if (mobileOnly && !isTouchDevice) return null;

  const iosFallbackOnly = !canFullscreen && isTouchDevice && Boolean(onOpenInstallGuide);
  if (!canFullscreen && !iosFallbackOnly) return null;

  const handleClick = () => {
    if (canFullscreen) {
      void toggleFullscreen();
    } else if (onOpenInstallGuide) {
      onOpenInstallGuide();
    }
  };

  const label = iosFallbackOnly
    ? "Hide URL bar (Add to Home Screen)"
    : isFullscreen
      ? "Exit fullscreen"
      : "Enter fullscreen";

  if (variant === "cafe") {
    return (
      <button
        type="button"
        data-testid="mobile-fullscreen-toggle"
        onClick={handleClick}
        aria-label={label}
        aria-pressed={canFullscreen ? isFullscreen : undefined}
        title={label}
        className={`inline-flex items-center justify-center rounded-2xl border border-[#dac5ac] bg-[#fffaf1fa] px-2.5 text-espresso shadow-[0_3px_14px_#42282024] transition hover:bg-[#efdfc7] ${
          isFullscreen ? "!border-sage-500 !bg-[#e5eedf] !text-sage-700" : ""
        } ${className}`.trim()}
      >
        {isFullscreen ? (
          <Minimize2 className="h-[18px] w-[18px]" />
        ) : (
          <Maximize2 className="h-[18px] w-[18px]" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid="match-fullscreen-toggle"
      onClick={handleClick}
      aria-label={label}
      aria-pressed={canFullscreen ? isFullscreen : undefined}
      title={label}
      className={`rounded-xl p-1.5 transition ${
        isFullscreen
          ? "bg-amberwarm-400/25 text-amberwarm-200 ring-1 ring-amberwarm-400/45 hover:bg-amberwarm-400/35"
          : "bg-white/10 text-oat-100 hover:bg-white/20"
      } ${className}`.trim()}
    >
      {isFullscreen ? (
        <Minimize2 className="h-3.5 w-3.5" />
      ) : (
        <Maximize2 className="h-3.5 w-3.5" />
      )}
    </button>
  );
}
