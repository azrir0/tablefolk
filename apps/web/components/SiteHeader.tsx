"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Armchair,
  BookOpen,
  Coffee,
  Dices,
  HelpCircle,
  Trophy,
  Tv,
  UserCircle2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Dialog } from "./Dialog";

export function SiteHeader({ page, onLogin }: {
  page: "home" | "games" | "leaderboard" | "profile" | "privacy";
  onLogin?: () => void;
}) {
  const [help, setHelp] = useState(false);

  return (
    <header className="site-header">
      <style>{`
        @media (max-width: 800px) {
          .site-header nav > * { width: 40px; }
        }
        @media (max-width: 480px) {
          .site-header nav { gap: 0; }
          .site-header nav > * { width: 30px; }
        }
        @media (max-width: 370px) {
          .site-header nav > * { width: 28px; }
        }
      `}</style>
      <div className="site-width">
        <Link href="/" className="wordmark"><span aria-hidden="true" />TableFolk</Link>
        <nav aria-label="Main">
          <Link href="/" aria-current={page === "home" ? "page" : undefined} className="nav-home">
            <Coffee /> Café
          </Link>
          <Link
            href="/games"
            aria-current={page === "games" ? "page" : undefined}
            aria-label="Game library"
          >
            <Dices /> <span>Game library</span>
          </Link>
          <Link
            href="/leaderboard"
            aria-current={page === "leaderboard" ? "page" : undefined}
            aria-label="Leaderboard"
          >
            <Trophy /> <span>Leaderboard</span>
          </Link>
          <Link
            href="/profile"
            aria-current={page === "profile" ? "page" : undefined}
            aria-label="Profile"
          >
            <UserCircle2 /> <span>Profile</span>
          </Link>
          <Link
            href="/tv"
            aria-label="Shared TV Mode"
          >
            <Tv /> <span>TV Mode</span>
          </Link>
          <button
            onClick={() => setHelp(true)}
            aria-label="How to play"
          >
            <HelpCircle /> <span>How to play</span>
          </button>
        </nav>
        {onLogin ? (
          <button onClick={onLogin} className="nav-action"><UserRound /> Sign in</button>
        ) : (
          <Link href="/cafe" className="nav-action" aria-label="Enter café"><span>Enter café</span><span className="small-cafe-link">Café</span> <ArrowRight /></Link>
        )}
      </div>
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
