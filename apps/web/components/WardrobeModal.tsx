"use client";

import { Dialog } from "./Dialog";

import React, { useEffect, useState } from "react";
import { BookOpen, Clock, Compass, Film, PackageCheck, Users, X } from "lucide-react";
import { getGameDisplayName, type GameCatalogueItemDTO } from "@tablefolk/shared";
import { fetchGameCatalogue } from "@/lib/api";
import { GameCover } from "./GameShelf";
import { GameIcon, gameSlugToIconName } from "./GameIcons";

interface WardrobeModalProps {
  carryingSlug: string;
  onCarryGame: (slug: string | null) => void;
  onOpenTutorial: (slug: string, initialTab?: "tour" | "rules" | "clips") => void;
  onClose: () => void;
}

export function WardrobeModal({
  carryingSlug,
  onCarryGame,
  onOpenTutorial,
  onClose,
}: WardrobeModalProps) {
  const [games, setGames] = useState<GameCatalogueItemDTO[]>([]);
  const [category, setCategory] = useState("All");
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoading(true);
    setFailed(false);
    fetchGameCatalogue()
      .then(setGames)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [attempt]);

  const categories = ["All", ...Array.from(new Set(games.map((g) => g.category)))];
  const filtered =
    category === "All" ? games : games.filter((g) => g.category === category);

  return (
    <Dialog label="Game wardrobe" onClose={onClose}>
      <div className="wardrobe flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy short:max-h-[95dvh] short:rounded-2xl">
        <div className="flex items-center justify-between border-b border-oat-200 px-6 py-4 short:px-4 short:py-2">
          <div>
            <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold text-espresso short:text-base">
              <GameIcon name="bookshelf" className="h-6 w-6 short:h-5 short:w-5" />
              Game Wardrobe
            </h2>
            <p className="text-xs text-espresso-muted short:hidden">
              Pick a box to bring to your table.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close game wardrobe"
            className="rounded-xl p-1.5 text-espresso-muted hover:bg-oat-200 short:p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-oat-200 bg-oat-100/70 px-4 py-2">
          {categories.map((cat) => (
            <button
              key={cat}
              aria-pressed={category === cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-9 shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition short:px-2.5 short:py-0.5 short:text-[11px] ${
                category === cat
                  ? "bg-espresso text-oat-50"
                  : "bg-oat-50 text-espresso-soft hover:bg-oat-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid min-h-0 flex-1 auto-rows-max gap-4 overflow-y-auto p-3 sm:grid-cols-2 sm:p-5 short:gap-2.5 short:p-3">
          {loading && (
            <div role="status" className="col-span-full py-12 text-center text-sm font-bold text-espresso-muted">
              Opening the wooden shelves...
            </div>
          )}

          {!loading && (failed || !games.length) && (
            <div className="col-span-full p-5 text-center text-sm" role="alert">
              The games couldn’t load.
              <button className="ml-3 rounded-xl bg-sage-100 p-3 font-bold text-sage-700" onClick={() => setAttempt(n => n + 1)}>Try again</button>
            </div>
          )}
          {filtered.map((game) => {
            const isCarrying = carryingSlug === game.slug;
            const canOpenRules = game.isAvailable || game.tutorialAvailable;
            return (
              <div
                key={game.id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-oat-300 bg-white shadow-sm"
              >
                <GameCover slug={game.slug} />
                <div className={`bg-gradient-to-br ${game.coverTheme} p-4`}>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-bold text-espresso">
                      {game.category}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        game.isAvailable
                          ? "bg-sage-500 text-white"
                          : "bg-espresso/15 text-espresso-soft"
                      }`}
                    >
                      {game.isAvailable ? "Playable Now" : "Coming Soon"}
                    </span>
                  </div>
                  <h3 className="mt-3 flex items-center gap-2 font-display text-xl font-bold text-espresso">
                    {game.isAvailable && (
                      <GameIcon
                        name={gameSlugToIconName(game.slug)}
                        className="h-6 w-6"
                      />
                    )}
                    {getGameDisplayName(game.slug, game.title)}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-espresso-soft">
                    {game.tagline}
                  </p>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <p className="text-xs leading-relaxed text-espresso-soft">
                      {game.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold text-espresso-muted">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-oat-100 px-2 py-1">
                        <Users className="h-3.5 w-3.5 text-sage-700" />
                        {game.minPlayers}–{game.maxPlayers} Players
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-oat-100 px-2 py-1">
                        <Clock className="h-3.5 w-3.5 text-amberwarm-600" />~
                        {game.estimatedMinutes}m
                      </span>
                      <span className="rounded-lg bg-oat-100 px-2 py-1">
                        {game.difficulty}
                      </span>
                      {canOpenRules && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenTutorial(game.slug, "tour");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-sage-100 px-2 py-1 text-sage-700 transition hover:bg-sage-300/60"
                          >
                            <Compass className="h-3 w-3" />
                            Quick Tour
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenTutorial(game.slug, "clips");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-amberwarm-100 px-2 py-1 text-espresso transition hover:bg-amberwarm-400/35"
                          >
                            <Film className="h-3 w-3 text-amberwarm-600" />
                            Video &amp; Clips
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    {game.isAvailable ? (
                      <button
                        type="button"
                        onClick={() => {
                          onCarryGame(isCarrying ? null : game.slug);
                          if (!isCarrying) onClose();
                        }}
                        className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl py-2 text-xs font-bold transition ${
                          isCarrying
                            ? "bg-terracotta-100 text-terracotta-700 hover:bg-terracotta-500 hover:text-white"
                            : "bg-sage-500 text-white hover:bg-sage-700"
                        }`}
                      >
                        <PackageCheck className="h-4 w-4" />
                        {isCarrying ? "Return box" : "Carry box"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="flex-1 cursor-not-allowed rounded-2xl bg-oat-200 py-2 text-xs font-bold text-espresso-muted"
                      >
                        Arriving in Wave 2
                      </button>
                    )}

                    {canOpenRules && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenTutorial(game.slug, "rules");
                        }}
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl border border-oat-300 bg-oat-50 px-3.5 py-2 text-xs font-bold text-espresso shadow-sm transition hover:bg-oat-100"
                      >
                        <BookOpen className="h-3.5 w-3.5 text-sage-700" /> Rules
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
