"use client";

import React, { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, Mail } from "lucide-react";
import { completePasswordReset, requestPasswordReset } from "@/lib/api";
import { SiteFooter, SiteHeader } from "@/components/SiteHeader";

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);
  const [resetComplete, setResetComplete] = useState(false);

  async function handleRequestReset(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    setDevResetUrl(null);
    try {
      const res = await requestPasswordReset(email.trim());
      setSuccessMsg(res.message);
      if (res.devResetUrl) setDevResetUrl(res.devResetUrl);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteReset(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (newPassword.length < 6) {
      setError("Please choose a password with at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await completePasswordReset(token, newPassword);
      setResetComplete(true);
      setTimeout(() => {
        router.push("/cafe");
      }, 1100);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md py-6 sm:py-12">
      <div className="entry-card">
        {resetComplete ? (
          <div className="py-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-sage-500" />
            <h1 className="mt-3 font-display text-2xl font-bold text-espresso">
              Password updated!
            </h1>
            <p className="mt-2 text-sm font-semibold text-espresso-soft">
              All other sessions have been signed out for your security. Heading into Sunlit Oak Café...
            </p>
            <Link
              href="/cafe"
              className="primary-action mt-5 inline-flex items-center justify-center"
            >
              Enter Café <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : token ? (
          <form onSubmit={handleCompleteReset} aria-busy={busy}>
            <div className="mb-2 flex items-center gap-2 text-sage-700">
              <KeyRound className="h-5 w-5" />
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Account Recovery
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-espresso">
              Choose a new password
            </h1>
            <p className="mt-1 mb-4 text-xs font-semibold text-espresso-soft">
              Updating your password will sign out any other active devices.
            </p>

            <fieldset disabled={busy}>
              <label htmlFor="new-password">New password</label>
              <div className="entry-input password-field">
                <input
                  id="new-password"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  minLength={6}
                  maxLength={100}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={showPass ? "Hide password" : "Show password"}
                  onClick={() => setShowPass((v) => !v)}
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <label htmlFor="confirm-password">Confirm new password</label>
              <input
                id="confirm-password"
                type={showPass ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                minLength={6}
                maxLength={100}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />

              {error && (
                <p className="entry-error" role="alert">
                  {error}
                </p>
              )}

              <button type="submit" className="primary-action mt-4">
                {busy ? (
                  <>
                    Updating password <LoaderCircle className="h-4 w-4 animate-spin" />
                  </>
                ) : (
                  <>
                    Update password &amp; sign in <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </fieldset>

            <div className="entry-options">
              <Link
                href="/reset-password"
                className="text-xs font-extrabold text-sage-700 hover:underline"
              >
                Need a new reset link?
              </Link>
              <span>·</span>
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs font-extrabold text-espresso-soft hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
              </Link>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRequestReset} aria-busy={busy}>
            <div className="mb-2 flex items-center gap-2 text-sage-700">
              <Mail className="h-5 w-5" />
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Account Recovery
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-espresso">
              Reset your password
            </h1>
            <p className="mt-1 mb-4 text-xs font-semibold text-espresso-soft">
              Enter your registered email address and we&apos;ll prepare a 30-minute reset link.
            </p>

            <fieldset disabled={busy}>
              <label htmlFor="reset-email">Email address</label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              {error && (
                <p className="entry-error" role="alert">
                  {error}
                </p>
              )}

              {successMsg && (
                <div className="entry-success" role="status">
                  <p>{successMsg}</p>
                  {devResetUrl && (
                    <a
                      href={devResetUrl}
                      className="mt-2 inline-block font-extrabold underline"
                    >
                      Open local dev reset link →
                    </a>
                  )}
                </div>
              )}

              <button type="submit" className="primary-action mt-4">
                {busy ? (
                  <>
                    Sending link <LoaderCircle className="h-4 w-4 animate-spin" />
                  </>
                ) : (
                  <>
                    Send reset link <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </fieldset>

            <div className="entry-options">
              <Link
                href="/"
                className="inline-flex items-center gap-1 text-xs font-extrabold text-sage-700 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="site flex min-h-dvh flex-col">
      <SiteHeader page="home" />
      <main className="site-width flex-1">
        <Suspense
          fallback={
            <div className="py-20 text-center font-display text-base font-bold text-espresso-muted">
              Loading account recovery...
            </div>
          }
        >
          <ResetPasswordInner />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
