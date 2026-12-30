"use client";

import React, { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  LoaderCircle,
  ShieldCheck,
  Shuffle,
  Smartphone,
  Tv,
  UserRound,
} from "lucide-react";
import {
  generateRandomAvatarConfig,
  validateDisplayName,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import {
  fetchMyProfile,
  getStoredToken,
  loginAsGuest,
  signInWithGoogle,
  warmUpGameServer,
} from "@/lib/api";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { markJustRegistered } from "@/components/MobileShortcutModal";

function formatCode(raw: string): string {
  const clean = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return clean.length === 6 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
}

function PhoneJoinInner() {
  const router = useRouter();
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();

  const rawCode = String(params?.code || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  const tableId = searchParams.get("table")?.trim() || "table_party_16";

  const [checkingExisting, setCheckingExisting] = useState(true);
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState(() => generateRandomAvatarConfig(2026));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const destinationUrl = `/cafe?code=${encodeURIComponent(rawCode)}&table=${encodeURIComponent(tableId)}&controller=1`;

  useEffect(() => {
    setAvatar(generateRandomAvatarConfig());
    void warmUpGameServer();

    const token = getStoredToken();
    if (!token) {
      setCheckingExisting(false);
      return;
    }

    fetchMyProfile()
      .then(() => {
        router.replace(destinationUrl);
      })
      .catch(() => {
        setCheckingExisting(false);
      });
  }, [destinationUrl, router]);

  async function handleGuestJoin(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const cleanName = nickname.trim();
    if (cleanName.length < 2) {
      setError("Enter a name with at least 2 characters.");
      return;
    }
    const nameCheck = validateDisplayName(cleanName);
    if (!nameCheck.ok) {
      setError(
        nameCheck.reason || "Please choose a family-friendly display name."
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await loginAsGuest(cleanName, avatar);
      router.replace(destinationUrl);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function handleGoogleJoin(credential: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { profile, isNewUser } = await signInWithGoogle(credential, avatar);
      if (isNewUser) {
        markJustRegistered(profile.userId);
      }
      router.replace(destinationUrl);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (checkingExisting) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-oat-100 p-6 text-center">
        <LoaderCircle className="h-9 w-9 animate-spin text-sage-500" />
        <p className="font-display text-lg font-bold text-espresso">
          Connecting your phone to TV Room {formatCode(rawCode)}...
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-oat-100 px-4 py-8">
      <div className="w-full max-w-sm rounded-3xl border-2 border-oat-300 bg-oat-50 p-6 shadow-cozy">
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-espresso px-3 py-1 text-[11px] font-extrabold text-amberwarm-400">
            <Tv className="h-3.5 w-3.5" /> TV Room {formatCode(rawCode)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2.5 py-1 text-[11px] font-extrabold text-sage-700">
            <Smartphone className="h-3 w-3" /> Controller
          </span>
        </div>

        <h1 className="font-display text-2xl font-bold text-espresso">
          Join the Living Room Table
        </h1>
        <p className="mt-1 text-xs font-semibold text-espresso-soft">
          Your phone becomes your private hand while the live board stays on the TV.
        </p>

        <form onSubmit={handleGuestJoin} className="mt-4 space-y-3" aria-busy={busy}>
          <div className="flex items-center justify-center gap-3 py-1">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-b from-[#f3f5d1] to-[#dbe8ce] ring-4 ring-oat-200">
              <AvatarSvg config={avatar} size={84} />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAvatar(generateRandomAvatarConfig())}
              className="inline-flex items-center gap-1.5 rounded-xl border border-oat-300 bg-white px-3 py-2 text-xs font-extrabold text-espresso hover:bg-oat-200"
            >
              <Shuffle className="h-3.5 w-3.5 text-sage-700" /> Shuffle
            </button>
          </div>

          <div>
            <label
              htmlFor="phone-nickname"
              className="mb-1 block text-xs font-extrabold text-espresso"
            >
              Your Display Name
            </label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-muted" />
              <input
                id="phone-nickname"
                type="text"
                autoComplete="nickname"
                autoFocus
                placeholder="e.g. Alex"
                minLength={2}
                maxLength={24}
                required
                disabled={busy}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="h-12 w-full rounded-xl border-2 border-oat-300 bg-white pl-10 pr-3.5 text-base font-bold text-espresso outline-none focus:border-sage-500"
              />
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-terracotta-100 px-3 py-2 text-xs font-extrabold text-terracotta-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="primary-action flex items-center justify-center gap-2"
          >
            {busy ? (
              <>
                Joining table <LoaderCircle className="h-4 w-4 animate-spin" />
              </>
            ) : (
              <>
                Sit at TV Table <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <GoogleSignInButton
          mode="continue"
          disabled={busy}
          onCredential={handleGoogleJoin}
          onError={(msg) => setError(msg)}
        />

        <div className="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-sage-100/80 px-3 py-2 text-[11px] font-bold text-sage-700">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          Phone music auto-mutes so the TV plays room audio.
        </div>

        <div className="mt-4 text-center text-xs font-bold text-espresso-muted">
          Have a TableFolk account?{" "}
          <Link
            href={destinationUrl}
            className="font-extrabold text-sage-700 hover:underline"
          >
            Sign in with email
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function PhoneJoinPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-oat-100 font-display text-lg font-bold text-espresso">
          Preparing your phone controller...
        </div>
      }
    >
      <PhoneJoinInner />
    </Suspense>
  );
}
