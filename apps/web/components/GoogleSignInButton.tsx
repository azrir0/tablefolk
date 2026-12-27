"use client";

import { useEffect, useRef, useState } from "react";
import { fetchAuthProviders } from "@/lib/api";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: "standard" | "icon";
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              shape?: "rectangular" | "pill" | "circle" | "square";
              width?: number;
            }
          ) => void;
        };
      };
    };
  }
}

let gsiLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiLoadPromise) {
    gsiLoadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]'
      );
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Failed to load Google script")), {
          once: true,
        });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Google Sign-In"));
      document.head.appendChild(script);
    });
  }
  return gsiLoadPromise;
}

export interface GoogleSignInButtonProps {
  mode?: "signin" | "signup" | "continue";
  disabled?: boolean;
  onCredential: (credential: string) => void | Promise<void>;
  onError?: (message: string) => void;
  showDivider?: boolean;
}

export function GoogleSignInButton({
  mode = "continue",
  disabled = false,
  onCredential,
  onError,
  showDivider = true,
}: GoogleSignInButtonProps) {
  const [clientId, setClientId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const buttonRef = useRef<HTMLDivElement | null>(null);
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  useEffect(() => {
    let active = true;
    fetchAuthProviders()
      .then((providers) => {
        if (!active) return;
        if (providers.google.enabled && providers.google.clientId) {
          setClientId(providers.google.clientId);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!clientId || !buttonRef.current) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !buttonRef.current || !window.google?.accounts?.id) return;
        buttonRef.current.innerHTML = "";
        window.google.accounts.id.initialize({
          client_id: clientId,
          auto_select: false,
          callback: (resp) => {
            if (resp.credential) {
              void onCredentialRef.current(resp.credential);
            } else {
              onError?.("Google Sign-In did not return a credential.");
            }
          },
        });
        window.google.accounts.id.renderButton(buttonRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text:
            mode === "signup"
              ? "signup_with"
              : mode === "signin"
                ? "signin_with"
                : "continue_with",
          width: Math.min(340, Math.max(240, buttonRef.current.offsetWidth || 300)),
        });
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, mode, onError]);

  if (!clientId) return null;

  return (
    <div className={disabled ? "pointer-events-none opacity-60" : ""}>
      {showDivider && (
        <div className="oauth-divider" aria-hidden="true">
          <span>or</span>
        </div>
      )}
      <div
        ref={buttonRef}
        className="flex min-h-[44px] w-full items-center justify-center"
        aria-label="Sign in with Google"
      />
      {!ready && (
        <p className="mt-1 text-center text-[11px] font-semibold text-espresso-muted">
          Loading Google Sign-In...
        </p>
      )}
    </div>
  );
}
