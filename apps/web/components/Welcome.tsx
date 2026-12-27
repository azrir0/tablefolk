"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { ArrowRight, ChevronDown, Eye, EyeOff, LoaderCircle, Pencil, Shuffle, Ticket, UserRound } from "lucide-react";
import {
  generateRandomAvatarConfig,
  validateDisplayName,
  type UserProfileDTO,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import { getStoredToken, loginAccount, loginAsGuest, registerAccount, warmUpGameServer } from "@/lib/api";
import { games, GameShelf } from "./GameShelf";
import { markJustRegistered } from "./MobileShortcutModal";
import { SiteFooter, SiteHeader } from "./SiteHeader";

const AvatarCustomizer = dynamic(() => import("./AvatarCustomizerModal").then(m => m.AvatarCustomizerModal));

type Mode = "guest" | "login" | "register";
type WelcomeProps = {
  onAuthenticated?: (profile: UserProfileDTO) => void;
  inviteCode?: string;
  roomId?: string;
  tutorial?: string | null;
  initialError?: string | null;
};

export function Welcome({ onAuthenticated, inviteCode, roomId, tutorial, initialError }: WelcomeProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("guest");
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [avatar, setAvatar] = useState(() => generateRandomAvatarConfig(2026));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [waking, setWaking] = useState(false);
  const [returning, setReturning] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const practice = games.find(g => g.slug === tutorial);

  useEffect(() => {
    setAvatar(generateRandomAvatarConfig());
    setReturning(!onAuthenticated && !!getStoredToken());
    void warmUpGameServer();
  }, [onAuthenticated]);

  function switchMode(next: Mode) {
    if (busy) return;
    setMode(next);
    setError(null);
    setVisible(false);
    setPassword("");
    requestAnimationFrame(() => {
      form.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      form.current?.scrollIntoView({ block: "nearest" });
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const name = nickname.trim();
    if (mode !== "login") {
      if (name.length < 2) {
        setError("Choose a display name with at least two characters.");
        form.current?.querySelector<HTMLInputElement>("#nickname")?.focus();
        return;
      }
      const nameCheck = validateDisplayName(name);
      if (!nameCheck.ok) {
        setError(
          nameCheck.reason ||
            "Please choose a welcoming, family-friendly display name."
        );
        form.current?.querySelector<HTMLInputElement>("#nickname")?.focus();
        return;
      }
    }
    setBusy(true);
    setError(null);
    const timer = setTimeout(() => setWaking(true), 3500);
    try {
      const { profile } = mode === "guest"
        ? await loginAsGuest(name, avatar)
        : mode === "login"
          ? await loginAccount(email.trim(), password)
          : await registerAccount(email.trim(), password, name, avatar);
      if (mode === "register") {
        markJustRegistered(profile.userId);
      }
      if (onAuthenticated) {
        onAuthenticated(profile);
      } else {
        const target = showCode ? code.trim() : "";
        router.push(target ? `/cafe?code=${encodeURIComponent(target)}` : "/cafe");
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    } finally {
      clearTimeout(timer);
      setWaking(false);
    }
  }

  return (
    <div className="site">
      <SiteHeader page="home" onLogin={returning ? undefined : () => switchMode("login")} />
      <main>
        <section className="cafe-hero">
          <div className="site-width hero-inner">
            <div className="hero-message">
              <h1>Pull up a chair.<svg viewBox="0 0 43 48" aria-hidden="true">
                <path d="M5 22Q8 10 16 3Q20 0 20 6Q17 12 5 22M13 30Q25 18 37 17Q42 18 38 22Q30 27 13 30M15 38Q26 36 34 41Q37 45 32 46Q22 43 15 38" fill="currentColor" />
              </svg></h1>
              <p>Play board games with friends or practice solo in a cozy virtual café.</p>
            </div>

            <form ref={form} className="entry-card" onSubmit={submit} aria-labelledby="entry-heading" aria-busy={busy}>
              <h2 id="entry-heading">
                {mode === "guest" ? "Join the café" : mode === "login" ? "Welcome back" : "Create an account"}
              </h2>
              {(practice || inviteCode || roomId) && (
                <p className="entry-destination">
                  {practice ? `Guided practice · ${practice.title}` : inviteCode ? `Private café · ${inviteCode}` : "You’ve been invited to a café"}
                </p>
              )}
              <fieldset disabled={busy}>
                {mode !== "login" && (
                  <>
                    <div className="avatar-picker">
                      <button type="button" className="icon-action" title="Shuffle avatar" aria-label="Shuffle avatar"
                        onClick={() => setAvatar(generateRandomAvatarConfig())}><Shuffle /></button>
                      <div className="avatar-preview">
                        <AvatarSvg config={avatar} size={108} />
                      </div>
                      <button type="button" className="icon-action" title="Customize avatar" aria-label="Customize avatar"
                        onClick={() => setEditing(true)}><Pencil /></button>
                    </div>
                    <label htmlFor="nickname">Display name</label>
                    <div className="entry-input">
                      <UserRound />
                      <input id="nickname" name="nickname" autoComplete="nickname" value={nickname} onChange={e => setNickname(e.target.value)}
                        placeholder="Enter your name" minLength={2} maxLength={24} required />
                    </div>
                  </>
                )}
                {mode !== "guest" && (
                  <>
                    <label htmlFor="email">Email</label>
                    <input type="email" name="email" id="email" value={email} autoComplete="email" required
                      placeholder="you@example.com" onChange={e => setEmail(e.target.value)} />
                    <label htmlFor="password">Password</label>
                    <div className="entry-input password-field">
                      <input type={visible ? "text" : "password"} id="password" name="password" required
                        autoComplete={mode === "login" ? "current-password" : "new-password"}
                        placeholder={mode === "login" ? "Your password" : "At least 6 characters"}
                        minLength={mode === "login" ? 1 : 6} maxLength={100} value={password} onChange={e => setPassword(e.target.value)} />
                      <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(v => !v)}>
                        {visible ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  </>
                )}
                {!onAuthenticated && (
                  <button type="button" className="code-toggle" aria-expanded={showCode} onClick={() => setShowCode(!showCode)}>
                    <Ticket /> Have an invite code? <ChevronDown />
                  </button>
                )}
                {showCode && <input autoFocus aria-label="Private café code" pattern=".*\S.*" autoComplete="off" placeholder="Private café code"
                  value={code} maxLength={10} onChange={e => setCode(e.target.value.toUpperCase())} required />}
                {error && <p className="entry-error" role="alert">{error}</p>}
                {waking && <p role="status" className="mb-3 text-sm">Waking up the café. This can take up to 50 seconds.</p>}
                <button type="submit" className="primary-action">
                  {busy ? <>Opening the café <LoaderCircle className="animate-spin" /></> :
                    <>{mode === "register" ? "Create account & enter" : mode === "login" ? "Sign in & enter" : practice ? "Start practice" : "Enter café"} <ArrowRight /></>}
                </button>
              </fieldset>
              <div className="entry-options">
                {mode === "guest" ? (
                  <>
                    {returning ? <button type="button" onClick={() => switchMode("login")}>Sign in</button> : "Playing as a guest"}
                    <span>·</span>
                    <button type="button" onClick={() => switchMode("register")}>Create account</button>
                  </>
                ) : (
                  <><button type="button" onClick={() => switchMode("guest")}>Play as guest</button><span>·</span>
                    <button type="button" onClick={() => switchMode(mode === "login" ? "register" : "login")}>
                      {mode === "login" ? "Create account" : "Sign in"}
                    </button></>
                )}
              </div>
            </form>
          </div>
        </section>
        <GameShelf />
      </main>
      <SiteFooter />
      {editing && (
        <AvatarCustomizer initialConfig={avatar} initialDisplayName={nickname}
          onSave={async (config, name) => { setAvatar(config); setNickname(name); }}
          onClose={() => setEditing(false)} />
      )}
    </div>
  );
}
