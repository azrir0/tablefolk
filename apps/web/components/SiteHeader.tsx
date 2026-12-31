"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Armchair,
  BookOpen,
  Coffee,
  Dices,
  HelpCircle,
  Menu,
  Shield,
  Trophy,
  Tv,
  UserCircle2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { fetchEconomySummary, getStoredToken } from "@/lib/api";
import { Dialog } from "./Dialog";

export function SiteHeader({ page, onLogin }: {
  page: "home" | "games" | "leaderboard" | "profile" | "privacy" | "admin";
  onLogin?: () => void;
}) {
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setIsAdmin(false);
      return;
    }
    let cancelled = false;
    fetchEconomySummary()
      .then((summary) => {
        if (!cancelled) setIsAdmin(Boolean(summary.isAdmin));
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const links = (
    <>
      <Link onClick={() => setMenu(false)} href="/" aria-current={page === "home" ? "page" : undefined} className="nav-home">
        <Coffee /> <span>Café</span>
      </Link>
      <Link onClick={() => setMenu(false)} href="/games"
        aria-current={page === "games" ? "page" : undefined}
        aria-label="Game library"
      >
        <Dices /> <span>Game library</span>
      </Link>
      <Link onClick={() => setMenu(false)} href="/leaderboard"
        aria-current={page === "leaderboard" ? "page" : undefined}
        aria-label="Leaderboard"
      >
        <Trophy /> <span>Leaderboard</span>
      </Link>
      <Link onClick={() => setMenu(false)} href="/profile"
        aria-current={page === "profile" ? "page" : undefined}
        aria-label="Profile"
      >
        <UserCircle2 /> <span>Profile</span>
      </Link>
      <Link onClick={() => setMenu(false)} href="/tv"
        aria-label="Shared TV mode"
      >
        <Tv /> <span>TV Mode</span>
      </Link>
      {isAdmin && (
        <Link
          onClick={() => setMenu(false)}
          href="/admin"
          aria-current={page === "admin" ? "page" : undefined}
          aria-label="Admin dashboard"
        >
          <Shield /> <span>Admin</span>
        </Link>
      )}
      <button
        onClick={() => { setMenu(false); setHelp(true); }}
        aria-label="How to play"
      >
        <HelpCircle /> <span>Help</span>
      </button>
    </>
  );

  return (
    <header className="site-header">
      <div className="site-width">
        <Link href="/" className="wordmark"><span aria-hidden="true" />TableFolk</Link>
        <nav aria-label="Main">{links}</nav>
        {onLogin ? (
          <button onClick={onLogin} className="nav-action"><UserRound /> Sign in</button>
        ) : (
          <Link href="/cafe" className="nav-action" aria-label="Enter café"><span>Enter café</span><span className="small-cafe-link">Café</span> <ArrowRight /></Link>
        )}
        <button className="site-menu-trigger" aria-label="Open menu" aria-haspopup="dialog"
          aria-expanded={menu} onClick={() => setMenu(true)}><Menu /></button>
      </div>
      {menu && (
        <Dialog label="Site menu" onClose={() => setMenu(false)}>
          <section className="site-menu-sheet">
            <div><h2>TableFolk</h2>
              <button className="icon-action" aria-label="Close menu" onClick={() => setMenu(false)}><X /></button>
            </div>
            <nav aria-label="Site menu">{links}</nav>
          </section>
        </Dialog>
      )}
      {help && (
        <Dialog label="How to play" onClose={() => setHelp(false)}>
          <div className="welcome-help">
            <div className="flex items-center justify-between">
              <h2>How to play</h2>
              <button className="icon-action" aria-label="Close instructions" onClick={() => setHelp(false)}><X /></button>
            </div>
            {([
              [Users, "Meet in the café", "Enter as a guest or sign in. Use Invite to bring friends, or select the café name to create a private room."],
              [Armchair, "Take a seat", "Tap the floor to move, or use the arrow keys. Walk up to a table and select a glowing chair."],
              [Dices, "Pick a game", "The host chooses the game and can fill seats with bots. When everyone is ready, the host starts the match."],
            ] as const).map(([Icon, heading, text]) => (
              <div key={heading} className="my-5 flex gap-4">
                <Icon className="mt-1 shrink-0 text-sage-700" />
                <div><h3 className="font-bold">{heading}</h3><p className="mt-1 text-sm text-espresso-soft">{text}</p></div>
              </div>
            ))}
            <Link href="/games" className="primary-action" onClick={() => setHelp(false)}>
              <BookOpen /> Browse games and rules
            </Link>
          </div>
        </Dialog>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-width site-footer">
      <span>TableFolk · Public beta</span>
      <Link href="/privacy">Privacy &amp; café guidelines</Link>
    </footer>
  );
}
