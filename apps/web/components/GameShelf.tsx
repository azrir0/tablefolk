"use client";

import { NightTrialCover } from "./NightTrialArt";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Clock, Compass, Film, GraduationCap, UsersRound } from "lucide-react";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import type { TutorialModalTab } from "./CashierTutorialModal";

const Rulebook = dynamic(() => import("./CashierTutorialModal").then(m => m.CashierTutorialModal), {
  loading: () => <div className="fixed inset-0 z-50 grid place-items-center bg-espresso/75 font-bold text-white" role="status">Opening rulebook…</div>,
});

export const games = [
  { slug: "night-trial", title: "Night Trial", min: 5, max: 16, minutes: "8–15", genre: "Social deduction",
    cover: "/games/night-trial.svg",
    intro: "Investigate your neighbours by night. At dawn, compare Casebooks and decide whose story holds up." },
  { slug: "crowd-hunt", title: "Crowd Hunt", min: 2, max: 16, minutes: "5–7", genre: "Hide & seek",
    cover: "/games/crowd-hunt.svg",
    intro: "Blend into 35+ bustling NPCs across 4 multi-room venues, or patrol as a Seeker and lock fake guests in Jail." },
  { slug: "skillet-rush", title: "Cook Rush", min: 2, max: 4, minutes: "2–3", genre: "Kitchen race",
    cover: "/games/skillet-rush.webp",
    intro: "Work the same kitchen or split into rival teams. Get dinner out before the pans catch fire." },
  { slug: "bistro-pass", title: "Chef Pass", min: 2, max: 8, minutes: "5–10", genre: "Cooperative cooking",
    cover: "/games/bistro-pass.webp",
    intro: "Your neighbor has the eggs. You have their mushrooms. Pass ingredients around the counter to finish three courses." },
  { slug: "sketch-relay", title: "Draw Chain", min: 2, max: 8, minutes: "6–15", genre: "Drawing party",
    cover: "/games/sketch-relay.webp",
    intro: "Draw a friend’s prompt, then guess what the next sketch means. Flip through the whole chain together at the end." },
  { slug: "chroma-flip", title: "One Card", min: 2, max: 8, minutes: "4–10", genre: "Card party",
    cover: "/games/chroma-flip.webp",
    intro: "Match a color or symbol, stack draw cards and call a bluff. Remember to shout Chroma when you have one card left." },
  { slug: "gilded-deeds", title: "Deal Steal", min: 2, max: 5, minutes: "6–12", genre: "Action cards",
    cover: "/games/gilded-deeds.webp",
    intro: "Collect three property sets. Steal a missing deed or keep a defence card for the moment a rival comes calling." },
  { slug: "grand-promenade", title: "Rent King", min: 2, max: 6, minutes: "8–15", genre: "Property & trading",
    cover: "/games/grand-promenade.webp",
    intro: "Bid for a place on the boulevard, build shops and hotels, and collect rent from passing rivals." },
  { slug: "lantern-watch", title: "Spy Vote", min: 4, max: 8, minutes: "8–12", genre: "Social deduction",
    cover: "/games/lantern-watch.webp",
    intro: "Vote on a crew to light the beacons. Can you spot the moles before they put out the lights?" },
  { slug: "dawnspire", title: "Wonder Draft", min: 2, max: 7, minutes: "6–10", genre: "Card drafting",
    cover: "/games/dawnspire.webp",
    intro: "Choose a card, pass the rest, and build a wonder over three eras of trade and rivalry." },
  { slug: "harborreach", title: "Hex Island", min: 2, max: 4, minutes: "10–18", genre: "Trading",
    cover: "/games/harborreach.webp",
    intro: "Harvest resources, trade with neighbors, and grow a coastal settlement into a thriving port." },
  { slug: "sunstone-guild", title: "Gem Craft", min: 2, max: 4, minutes: "6–10", genre: "Engine building",
    cover: "/games/sunstone-guild.webp",
    intro: "Collect gems to craft relics, earn prestige, and win the favor of royal patrons." },
  { slug: "velvet-masque", title: "Mask Swap", min: 3, max: 8, minutes: "8–12", genre: "Bluffing",
    cover: "/games/velvet-masque.webp",
    intro: "Swap masks, bluff your way to a fortune, and catch a rival claiming the wrong power." },
  { slug: "hearthvale", title: "Tile Town", min: 2, max: 5, minutes: "5–10", genre: "Tile placement",
    cover: "/games/hearthvale.webp",
    intro: "Lay tiles to connect towns, lantern roads, and windmills across a sunlit valley." },
  { slug: "treasure-trails", title: "Gold Mole", min: 3, max: 8, minutes: "10–20", genre: "Hidden roles",
    cover: "/games/treasure-trails.webp",
    intro: "Carve a path through jungle ruins to the treasure before a secret impostor derails the expedition." },
] as const satisfies ReadonlyArray<{
  slug: SupportedGameSlug; title: string; min: number; max: number; minutes: string; genre: string; cover: string; intro: string;
}>;

export function GameCover({ slug }: { slug: string }) {
  const found = games.find(g => g.slug === slug);
  if (!found) return null;
  if (found.slug === "night-trial") return <NightTrialCover />;
  return <span className="game-cover" data-cover={found.slug} aria-hidden="true" style={{ backgroundImage: `url(${found.cover})` }} />;
}

type Game = typeof games[number];

function GameMeta({ game }: { game: Game }) {
  return (
    <span className="game-meta">
      <span><UsersRound />{game.min}–{game.max}<span className="sr-only"> players</span></span>
      <span><Clock />{game.minutes} min</span>
    </span>
  );
}

export function GameShelf({ highlights }: { highlights?: Record<SupportedGameSlug, ReactNode> }) {
  const row = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    const shelf = row.current;
    if (highlights || !shelf) return;
    const measure = () => {
      setAtStart(shelf.scrollLeft <= 2);
      setAtEnd(shelf.scrollLeft + shelf.clientWidth >= shelf.scrollWidth - 2);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(shelf);
    shelf.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      shelf.removeEventListener("scroll", measure);
    };
  }, [highlights]);

  function page(direction: number) {
    const shelf = row.current;
    if (shelf) shelf.scrollBy({ left: direction * shelf.clientWidth * 0.85 });
  }

  const [size, setSize] = useState(0);
  const [book, setBook] = useState<{ slug: SupportedGameSlug; tab: TutorialModalTab } | null>(null);
  const filtered = games.filter(g => !size || (g.min <= size && size <= g.max));

  return (
    <section className="site-width shelf" aria-labelledby="shelf-title">
      {highlights ? (
        <div className="library-header">
          <div>
            <h1 id="shelf-title">Game library</h1>
            <p>Find a game for your table or try a guided match with bots.</p>
          </div>
          <label>
            <UsersRound />
            <select aria-label="Number of players" value={size} onChange={e => setSize(Number(e.target.value))}>
              <option value={0}>All group sizes</option>
              {[2, 3, 4, 5, 6, 7, 8, 12, 16].map(n => <option key={n} value={n}>{n} players</option>)}
            </select>
            <ChevronDown />
          </label>
        </div>
      ) : (
        <div className="shelf-heading">
          <h2 id="shelf-title">On the shelf</h2>
          <div className="shelf-controls">
            <Link href="/games">All {games.length} games <ArrowRight /></Link>
            <button aria-label="Previous games" disabled={atStart} onClick={() => page(-1)}><ChevronLeft /></button>
            <button aria-label="Next games" disabled={atEnd} onClick={() => page(1)}><ChevronRight /></button>
          </div>
        </div>
      )}
      <div ref={row} className={highlights ? "library-grid" : "shelf-row"}>
        {filtered.map(g => highlights ? (
          <article key={g.slug} className="game-box">
            <GameCover slug={g.slug} />
            <div className="game-info">
              <div className="game-genre">{g.genre}</div>
              <h2>{g.title}</h2>
              <GameMeta game={g} />
              <p>{g.intro}</p>
              <details><summary>Game highlights <ChevronDown /></summary>{highlights[g.slug]}</details>
              <div className="game-actions">
                <Link href={`/cafe?tutorial=${g.slug}`}><GraduationCap /> Guided practice</Link>
                <button onClick={() => setBook({slug: g.slug, tab: "tour"})}><Compass /> Quick tour</button>
                <button onClick={() => setBook({slug: g.slug, tab: "rules"})}><BookOpen /> Rules &amp; video</button>
                <button onClick={() => setBook({slug: g.slug, tab: "clips"})}><Film /> Short clips</button>
              </div>
            </div>
          </article>
        ) : (
          <button key={g.slug} className="game-box" aria-label={`View ${g.title} rules`}
            onClick={() => setBook({slug: g.slug, tab: "rules"})}>
            <GameCover slug={g.slug} />
            <span className="game-info">
              <strong>{g.title}</strong>
              <GameMeta game={g} />
            </span>
          </button>
        ))}
      </div>
      {book && <Rulebook gameSlug={book.slug} initialTab={book.tab} onClose={() => setBook(null)} />}
    </section>
  );
}
