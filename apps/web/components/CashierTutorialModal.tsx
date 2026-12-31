"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Film,
  GraduationCap,
  HelpCircle,
  Layers,
  PackageCheck,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import type { GameTutorialDTO } from "@tablefolk/shared";
import { fetchGameTutorial } from "@/lib/api";
import {
  getOnboardingCurriculum,
  type SupportedGameSlug,
} from "@/lib/gameTutorials";
import { GUIDED_TUTORIAL_META } from "@/lib/guidedTutorials";
import { GameIcon, TutorialCardIcon, type GameIconName } from "./GameIcons";
import {
  GameShortClipsPlayer,
  GameWalkthroughPlayer,
} from "./GameWalkthroughPlayer";
import { Dialog } from "./Dialog";
import { QuickTutorialStepper } from "./QuickTutorialStepper";

export type TutorialModalTab = "tour" | "rules" | "clips" | "cards" | "faq";

interface CashierTutorialModalProps {
  gameSlug?: string;
  initialTab?: TutorialModalTab;
  /** Optional Wardrobe round-trip props so users can inspect rules and carry the box seamlessly */
  carryingSlug?: string;
  onCarryGame?: (slug: string | null) => void;
  onBackToWardrobe?: () => void;
  /** Launch a real interactive bot match with live step-by-step coaching! */
  onStartGuidedTutorial?: (slug: SupportedGameSlug) => void;
  onClose: () => void;
}

const AVAILABLE_RULEBOOKS: Array<{
  slug: SupportedGameSlug;
  label: string;
  icon: GameIconName;
}> = [
  { slug: "night-trial", label: "Night Trial", icon: "game-night" },
  { slug: "crowd-hunt", label: "Crowd Hunt", icon: "game-crowd" },
  { slug: "skillet-rush", label: "Cook Rush", icon: "game-skillet" },
  { slug: "bistro-pass", label: "Chef Pass", icon: "game-bistro" },
  { slug: "sketch-relay", label: "Draw Chain", icon: "game-sketch" },
  { slug: "chroma-flip", label: "One Card", icon: "game-chroma" },
  { slug: "gilded-deeds", label: "Deal Steal", icon: "game-deeds" },
  { slug: "grand-promenade", label: "Rent King", icon: "game-promenade" },
  { slug: "lantern-watch", label: "Spy Vote", icon: "game-lantern" },
  { slug: "dawnspire", label: "Wonder Draft", icon: "game-dawnspire" },
  { slug: "harborreach", label: "Hex Island", icon: "game-harbor" },
  { slug: "sunstone-guild", label: "Gem Craft", icon: "game-sunstone" },
  { slug: "velvet-masque", label: "Mask Swap", icon: "game-masque" },
  { slug: "hearthvale", label: "Tile Town", icon: "game-hearthvale" },
  { slug: "treasure-trails", label: "Gold Mole", icon: "game-trails" },
];

function normalizeSlug(slug?: string): SupportedGameSlug {
  if (slug === "night-trial") return "night-trial";
  if (slug === "crowd-hunt") return "crowd-hunt";
  if (slug === "skillet-rush") return "skillet-rush";
  if (slug === "bistro-pass") return "bistro-pass";
  if (slug === "sketch-relay") return "sketch-relay";
  if (slug === "chroma-flip") return "chroma-flip";
  if (slug === "gilded-deeds") return "gilded-deeds";
  if (slug === "grand-promenade") return "grand-promenade";
  if (slug === "hearthvale") return "hearthvale";
  if (slug === "velvet-masque") return "velvet-masque";
  if (slug === "sunstone-guild") return "sunstone-guild";
  if (slug === "harborreach") return "harborreach";
  if (slug === "dawnspire") return "dawnspire";
  if (slug === "lantern-watch") return "lantern-watch";
  return "treasure-trails";
}

/** Properly renders **bold** and *italic* inline segments cleanly without raw asterisks */
function renderInlineRichText(text: string): React.ReactNode {
  const tokens = text.split(/(\*\*.*?\*\*|\*[^*]+?\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-extrabold text-espresso">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={idx} className="italic text-espresso-soft">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function CashierTutorialModal({
  gameSlug = "treasure-trails",
  initialTab = "rules",
  carryingSlug,
  onCarryGame,
  onBackToWardrobe,
  onStartGuidedTutorial,
  onClose,
}: CashierTutorialModalProps) {
  const [selectedSlug, setSelectedSlug] = useState<SupportedGameSlug>(() =>
    normalizeSlug(gameSlug)
  );
  const curriculum = useMemo(
    () => getOnboardingCurriculum(selectedSlug),
    [selectedSlug]
  );

  // Instant fallback so rules, video walkthrough & clips render in 0ms
  const [tutorial, setTutorial] = useState<GameTutorialDTO>(
    curriculum.fallbackTutorial
  );
  const [tab, setTab] = useState<TutorialModalTab>(initialTab);

  useEffect(() => {
    setSelectedSlug(normalizeSlug(gameSlug));
  }, [gameSlug]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setTutorial(curriculum.fallbackTutorial);
    fetchGameTutorial(selectedSlug)
      .then((data) => {
        if (!cancelled && data) setTutorial(data);
      })
      .catch(() => {
        // Fallback curriculum is already displayed seamlessly
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSlug, curriculum]);

  const isCarryingThis = carryingSlug === selectedSlug;
  const guidedMeta = GUIDED_TUTORIAL_META[selectedSlug];

  return (
    <Dialog label="Game rulebook" onClose={onClose}>
      <div className="rulebook flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-oat-300 bg-oat-50 shadow-cozy short:max-h-[95dvh] short:rounded-2xl">
        <div className="rulebook-header">
          <GameIcon name={curriculum.icon} className="h-7 w-7 shrink-0" />
          <select aria-label="Choose a game" value={selectedSlug}
            onChange={event => setSelectedSlug(normalizeSlug(event.target.value))}>
            {AVAILABLE_RULEBOOKS.map(book => (
              <option key={book.slug} value={book.slug}>{book.label}</option>
            ))}
          </select>
          <button type="button" onClick={onClose} aria-label="Close rulebook" className="ml-auto">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="rulebook-nav">
          <div className="flex gap-1">
            {(
              [
                ["tour", "Tour", Compass],
                ["rules", "Rules", BookOpen],
                ["clips", "Clips", Film],
                ["cards", "Guide", Layers],
                ["faq", "FAQ", HelpCircle],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 transition ${
                  tab === id
                    ? "bg-sage-500 text-white shadow-sm"
                    : "bg-oat-50 text-espresso-soft hover:bg-oat-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div key={selectedSlug + tab} className="rulebook-content min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-6">
          {/* Playable Guided Bot Practice Banner */}
          <div className="practice-banner mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#232D47]/20 bg-gradient-to-r from-[#232D47] via-[#2D3A59] to-[#232D47] px-4 py-3 text-oat-50 shadow-sm">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FDE68A]">
                <GraduationCap className="h-3.5 w-3.5" />
                {guidedMeta.botSummary}
              </div>
              <p className="mt-0.5 text-xs font-semibold text-oat-100">
                {guidedMeta.quickPitch}
              </p>
            </div>
            {onStartGuidedTutorial ? (
              <button
                type="button"
                onClick={() => onStartGuidedTutorial(selectedSlug)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F2B749] px-4 py-2 text-xs font-black text-espresso shadow-sm transition hover:brightness-105"
              >
                <GraduationCap className="h-4 w-4" /> Practice with bots
              </button>
            ) : (
              <Link
                href={`/cafe?tutorial=${selectedSlug}`}
                onClick={onClose}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F2B749] px-4 py-2 text-xs font-black text-espresso shadow-sm transition hover:brightness-105"
              >
                <GraduationCap className="h-4 w-4" /> Practice with bots
              </Link>
            )}
          </div>

          {tab === "tour" ? (
            <QuickTutorialStepper
              gameSlug={selectedSlug}
              onComplete={onClose}
            />
          ) : tab === "rules" ? (
            <div className="space-y-5">
              {/* 1. At-a-Glance Hero Strip */}
              <div
                className={`rounded-2xl border ${curriculum.accentBorder} bg-gradient-to-br ${curriculum.accentBg} p-4 shadow-sm`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold text-espresso">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 shadow-sm">
                      <Users className="h-3.5 w-3.5 text-sage-700" />
                      {curriculum.atAGlance.players}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 shadow-sm">
                      <Clock className="h-3.5 w-3.5 text-amberwarm-600" />
                      {curriculum.atAGlance.duration}
                    </span>
                    <span className="rounded-full bg-white/85 px-2.5 py-1 text-espresso-soft shadow-sm">
                      {curriculum.atAGlance.category} · {curriculum.atAGlance.difficulty}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("tour")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sage-500 px-3 py-1 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-sage-700"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    6-Step Interactive Tour →
                  </button>
                </div>

                <p className="mt-2.5 text-sm font-bold leading-relaxed text-espresso">
                  {curriculum.atAGlance.winGoal}
                </p>

                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-white/75 px-3 py-2 text-xs font-semibold text-espresso-soft">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amberwarm-600" />
                  <span>
                    <strong className="text-espresso">TableFolk Twist:</strong>{" "}
                    {curriculum.atAGlance.signatureTwist}
                  </span>
                </div>
              </div>

              {/* 2. Embedded 55s Guided Video Walkthrough */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-espresso">
                    <Film className="h-4 w-4 text-sage-700" />
                    Guided Video Walkthrough
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab("clips")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-sage-700 hover:text-espresso"
                  >
                    Watch {curriculum.shortClips.length} Short Mechanic Clips →
                  </button>
                </div>

                <GameWalkthroughPlayer
                  gameSlug={selectedSlug}
                  onOpenClipsTab={() => setTab("clips")}
                />
              </section>

              {/* 3. Visual Turn Flow (Numbered Step Cards) */}
              <section className="space-y-2.5">
                <h3 className="font-display text-base font-bold text-espresso">
                  On Your Turn
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {curriculum.turnSteps.map((step) => {
                    const accentBadge =
                      step.accent === "sage"
                        ? "bg-sage-500 text-white"
                        : step.accent === "amber"
                          ? "bg-amberwarm-400 text-espresso"
                          : "bg-terracotta-500 text-white";
                    return (
                      <div
                        key={step.step}
                        className="flex flex-col rounded-2xl border border-oat-300 bg-white p-3.5 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${accentBadge}`}
                          >
                            {step.step}
                          </span>
                          <GameIcon name={step.icon} className="h-6 w-6" />
                        </div>
                        <h4 className="mt-2 font-display text-sm font-bold text-espresso">
                          {step.title}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-espresso-soft">
                          {renderInlineRichText(step.summary)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 4. Scoring & Win Breakdown */}
              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-espresso">
                  <Trophy className="h-4 w-4 text-amberwarm-600" />
                  Scoring &amp; Win Conditions
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {curriculum.scoringPillars.map((pillar) => {
                    const toneCls =
                      pillar.tone === "sage"
                        ? "border-sage-300 bg-sage-100/60"
                        : pillar.tone === "amber"
                          ? "border-amberwarm-400/60 bg-amberwarm-100/65"
                          : "border-terracotta-500/45 bg-terracotta-100/60";
                    return (
                      <div
                        key={pillar.label}
                        className={`rounded-2xl border p-3.5 ${toneCls}`}
                      >
                        <div className="flex items-center gap-2">
                          <GameIcon name={pillar.icon} className="h-5 w-5" />
                          <span className="text-xs font-extrabold text-espresso">
                            {pillar.label}
                          </span>
                        </div>
                        <div className="mt-1.5 font-display text-base font-black text-espresso">
                          {pillar.value}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-espresso-soft">
                          {pillar.detail}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 5. First-Match Tips (Do / Watch Out) */}
              <section className="space-y-2">
                <h3 className="font-display text-base font-bold text-espresso">
                  First-Match Tips from Sage
                </h3>
                <div className="space-y-2">
                  {curriculum.firstMatchTips.map((tip, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2.5 rounded-2xl border border-oat-300 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-espresso-soft"
                    >
                      {tip.kind === "do" ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage-700" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amberwarm-600" />
                      )}
                      <span>{renderInlineRichText(tip.text)}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* 6. Complete Written Rulebook Reference (expandable so main view stays clean) */}
              <details className="rounded-2xl border border-oat-300 bg-white/80 p-4">
                <summary className="cursor-pointer font-display text-sm font-bold text-espresso select-none">
                  Full Written Rulebook Reference
                </summary>
                <div className="mt-3 space-y-2 text-xs leading-relaxed text-espresso-soft">
                  {tutorial.rulesMarkdown.split("\n").map((line, i) => {
                    if (line.startsWith("### ")) {
                      return (
                        <h4
                          key={i}
                          className="pt-2 font-display text-sm font-bold text-espresso"
                        >
                          {line.replace("### ", "")}
                        </h4>
                      );
                    }
                    if (line.startsWith("- ") || /^\d+\./.test(line)) {
                      return (
                        <p key={i} className="pl-3">
                          {renderInlineRichText(line)}
                        </p>
                      );
                    }
                    if (!line.trim()) return null;
                    return <p key={i}>{renderInlineRichText(line)}</p>;
                  })}
                </div>
              </details>
            </div>
          ) : tab === "clips" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-espresso">
                    Short Mechanic Clips with Explanations
                  </h3>
                  <p className="text-xs text-espresso-muted">
                    Tap any 10-second looping clip to master a key rule before your first turn!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("rules")}
                  className="text-xs font-bold text-sage-700 hover:text-espresso"
                >
                  ← Full Walkthrough &amp; Rules
                </button>
              </div>
              <GameShortClipsPlayer gameSlug={selectedSlug} />
            </div>
          ) : tab === "cards" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {tutorial.cardReference.map((card) => (
                <div
                  key={card.name}
                  className="rounded-2xl border border-oat-300 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-oat-200 bg-oat-50">
                      <TutorialCardIcon
                        icon={card.icon}
                        gameSlug={selectedSlug}
                        className="h-8 w-8"
                      />
                    </div>
                    <div>
                      <div className="font-display text-sm font-bold text-espresso">
                        {card.name}
                      </div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-sage-700">
                        {card.category}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-espresso-soft">
                    {renderInlineRichText(card.description)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {tutorial.faq.map((item) => (
                <div
                  key={item.q}
                  className="rounded-2xl border border-oat-300 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start gap-2 font-display text-sm font-bold text-espresso">
                    <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-sage-700" />
                    <span>{item.q}</span>
                  </div>
                  <p className="mt-1.5 pl-6 text-xs leading-relaxed text-espresso-soft">
                    {renderInlineRichText(item.a)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Optional Wardrobe Action Footer (when opened from the Game Wardrobe!) */}
        {(onBackToWardrobe || onCarryGame) && (
          <div className="rulebook-footer flex items-center justify-between gap-2 border-t border-oat-200 bg-oat-100/90 p-2 sm:px-6">
            {onBackToWardrobe ? (
              <button
                type="button"
                onClick={onBackToWardrobe}
                className="inline-flex items-center gap-1.5 rounded-xl border border-oat-300 bg-oat-50 px-3.5 py-2 text-xs font-bold text-espresso transition hover:bg-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Wardrobe
              </button>
            ) : (
              <div />
            )}

            {onCarryGame && (
              <button
                type="button"
                onClick={() => {
                  onCarryGame(isCarryingThis ? null : selectedSlug);
                  onClose();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition ${
                  isCarryingThis
                    ? "bg-terracotta-100 text-terracotta-700 hover:bg-terracotta-500 hover:text-white"
                    : "bg-sage-500 text-white hover:bg-sage-700"
                }`}
              >
                <PackageCheck className="h-4 w-4" />
                {isCarryingThis
                  ? "Return box"
                  : "Carry to table"}
              </button>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
