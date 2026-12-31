"use client";

import { TrialLesson } from "./NightTrialIntro";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Highlighter,
  Lightbulb,
  MessageCircle,
  RotateCw,
  Scale,
  Shuffle,
  Sparkles,
  Swords,
  ZoomIn,
} from "lucide-react";
import type { TileRotation } from "@tablefolk/game-hearthvale";
import {
  getGameQuickTour,
  markQuickTourCompleted,
  type QuickTourStep,
  type QuickTourVisualId,
} from "@/lib/gameQuickTours";
import type { SupportedGameSlug } from "@/lib/gameTutorials";
import { GameIcon, ToolCardArt, ToolSlotIcon } from "./GameIcons";
import { HearthvaleTileSvg } from "./HearthvaleTileSvg";
import { PathTileSvg } from "./TreasureTrailsTileSvg";
import { VelvetMasqueCardSvg } from "./VelvetMasqueCardSvg";

interface QuickTutorialStepperProps {
  gameSlug: SupportedGameSlug;
  onComplete?: () => void;
}

function renderBoldText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-extrabold text-espresso">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function accentBadgeClasses(accent: QuickTourStep["accent"]): string {
  if (accent === "terracotta") {
    return "bg-terracotta-100 text-terracotta-700 border-terracotta-500/30";
  }
  if (accent === "amber") {
    return "bg-amberwarm-100 text-amberwarm-600 border-amberwarm-400/50";
  }
  return "bg-sage-100 text-sage-700 border-sage-300";
}

/**
 * Interactive mini-playground for each step using real TableFolk tiles, tools & masks
 * so players can *try* each core mechanic hands-on before entering a live match!
 */
function StepInteractiveStage({ visualId }: { visualId: QuickTourVisualId }) {
  // Interactive mini-states (reset automatically when visualId changes via key!)
  const [roleView, setRoleView] = useState<"explorer" | "impostor">("explorer");
  const [ttFlipped, setTtFlipped] = useState(false);
  const [ttPlaced, setTtPlaced] = useState(false);
  const [pickaxeBroken, setPickaxeBroken] = useState(true);
  const [vaultPeeked, setVaultPeeked] = useState(false);
  const [hvRotation, setHvRotation] = useState<TileRotation>(0);
  const [hvSelectedIdx, setHvSelectedIdx] = useState<0 | 1>(0);
  const [vmCurtainClosed, setVmCurtainClosed] = useState(false);
  const [vmCloakMode, setVmCloakMode] = useState<"swap" | "keep">("swap");
  const [vmChallenged, setVmChallenged] = useState(false);

  switch (visualId) {
    /* ========================= TREASURE TRAILS ========================= */
    case "tt-roles":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-oat-300 bg-gradient-to-br from-[#3E3026] to-[#2B211A] p-3.5 text-oat-50">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRoleView("explorer")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                roleView === "explorer"
                  ? "bg-sage-500 text-white shadow-sm ring-2 ring-white/50"
                  : "bg-white/10 text-oat-200 hover:bg-white/20"
              }`}
            >
              <GameIcon name="role-explorer" className="h-4 w-4" /> Explorer
            </button>
            <button
              type="button"
              onClick={() => setRoleView("impostor")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                roleView === "impostor"
                  ? "bg-terracotta-500 text-white shadow-sm ring-2 ring-white/50"
                  : "bg-white/10 text-oat-200 hover:bg-white/20"
              }`}
            >
              <GameIcon name="role-impostor" className="h-4 w-4" /> Impostor
            </button>
          </div>
          <div className="flex w-full items-center gap-3 rounded-xl bg-oat-50/95 px-3 py-2.5 text-left text-espresso">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                roleView === "explorer" ? "bg-sage-100" : "bg-terracotta-100"
              }`}
            >
              <GameIcon
                name={roleView === "explorer" ? "vault-treasure" : "action-blast-tile"}
                className="h-7 w-7"
              />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-espresso-muted">
                {roleView === "explorer" ? "Explorer Win Goal" : "Impostor Win Goal"}
              </div>
              <p className="text-xs font-bold leading-snug text-espresso">
                {roleView === "explorer"
                  ? "Link Base Camp to the hidden Treasure Chest Vault (+2 Stars each +1 Clutch Star!)."
                  : "Break tools, lay dead ends, and drain the deck before the Chest is reached (+2 to +4 Stars!)."}
              </p>
            </div>
          </div>
        </div>
      );

    case "tt-board-flip": {
      const tileEdges = ttFlipped
        ? { N: false, E: true, S: true, W: true }
        : { N: true, E: true, S: false, W: false };
      const connectsWest = tileEdges.W;
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#594436] bg-[#3E3026] p-3.5 text-oat-50">
          <div className="flex items-center gap-2">
            {/* Base Camp */}
            <div className="flex flex-col items-center gap-1">
              <div className="h-[68px] w-[52px]">
                <PathTileSvg
                  kind="BASE_CAMP"
                  edges={{ N: true, E: true, S: true, W: true }}
                  connectedCenter
                  compact
                />
              </div>
              <span className="text-[9px] font-bold text-amberwarm-400">Base Camp</span>
            </div>

            {/* Target Slot */}
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (connectsWest) setTtPlaced(true);
                }}
                className={`flex h-[68px] w-[52px] items-center justify-center rounded-lg border-2 transition ${
                  ttPlaced
                    ? "border-amberwarm-400 bg-transparent"
                    : connectsWest
                      ? "animate-pulse border-sage-300 bg-sage-500/35 hover:bg-sage-500/50"
                      : "border-dashed border-oat-300/40 bg-black/25"
                }`}
              >
                {ttPlaced ? (
                  <PathTileSvg edges={tileEdges} connectedCenter compact />
                ) : (
                  <span className="text-center text-[10px] font-extrabold text-oat-50">
                    {connectsWest ? "Tap!" : "No W"}
                  </span>
                )}
              </button>
              <span className="text-[9px] font-bold text-sage-300">
                {ttPlaced ? "Connected!" : connectsWest ? "Glowing Slot" : "Flip First"}
              </span>
            </div>

            {/* Sealed Vault */}
            <div className="flex flex-col items-center gap-1">
              <div className="h-[68px] w-[52px]">
                <PathTileSvg
                  kind="VAULT"
                  edges={{ N: true, E: true, S: true, W: true }}
                  connectedCenter
                  compact
                />
              </div>
              <span className="text-[9px] font-bold text-oat-200">Sealed Vault</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTtFlipped((v) => !v);
                setTtPlaced(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amberwarm-400 px-3 py-1 text-[11px] font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-600 hover:text-white"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Try Flip 180°
            </button>
            <span className="text-[11px] font-bold text-oat-200">
              {ttPlaced
                ? "Nice! Path links straight out of Base Camp."
                : connectsWest
                  ? "West edge open — tap the green slot!"
                  : "Tap Flip 180° to align the West edge."}
            </span>
          </div>
        </div>
      );
    }

    case "tt-tools":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-oat-300 bg-oat-100 p-3.5">
          <div className="flex items-center gap-3 rounded-2xl border border-oat-300 bg-white px-4 py-2.5 shadow-sm">
            <span className="text-xs font-extrabold text-espresso">Your Tools:</span>
            <div className="flex items-center gap-2">
              {(["lantern", "compass", "grapple"] as const).map((g) => {
                const broken = g === "grapple" && pickaxeBroken;
                return (
                  <div
                    key={g}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border-2 transition ${
                      broken
                        ? "border-terracotta-500 bg-terracotta-100"
                        : "border-sage-300 bg-sage-100"
                    }`}
                  >
                    <ToolSlotIcon gear={g} broken={broken} className="h-5 w-5" />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <div className="scale-90">
              <ToolCardArt kind="REPAIR" gears={["grapple"]} size="sm" />
            </div>
            <button
              type="button"
              onClick={() => setPickaxeBroken((v) => !v)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition ${
                pickaxeBroken
                  ? "bg-sage-500 hover:bg-sage-700"
                  : "bg-terracotta-500 hover:bg-terracotta-700"
              }`}
            >
              {pickaxeBroken ? "Tap to Play Fix Pickaxe!" : "Repaired! (Break Again)"}
            </button>
          </div>
          <p className="text-[11px] font-bold text-espresso-soft">
            {pickaxeBroken
              ? "Slashed Pickaxe blocks Path Tiles until repaired with a matching Fix card."
              : "All 3 tools intact — you can lay Path Tiles again!"}
          </p>
        </div>
      );

    case "tt-actions":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#594436] bg-[#3E3026] p-3.5 text-oat-50">
          <div className="flex items-center gap-4">
            <div className="h-[74px] w-[56px]">
              <PathTileSvg
                kind="VAULT"
                edges={{ N: true, E: true, S: true, W: true }}
                connectedCenter
                privateScoutHint={vaultPeeked ? "TRUE_RELIC" : undefined}
                compact
              />
            </div>
            <div className="space-y-1.5 text-left">
              <button
                type="button"
                onClick={() => setVaultPeeked((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3 py-1.5 text-xs font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-600 hover:text-white"
              >
                <GameIcon name="action-peek-vault" className="h-4 w-4" />
                {vaultPeeked ? "Hide Private Intel" : "Try Peek Vault!"}
              </button>
              <p className="max-w-[200px] text-[11px] font-semibold text-oat-200">
                {vaultPeeked
                  ? "Only YOU see the private Chest badge — teammates still see '?'!"
                  : "Tap to secretly scout whether this vault holds the Treasure Chest."}
              </p>
            </div>
          </div>
        </div>
      );

    case "tt-quickfix":
      return (
        <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-terracotta-500/30 bg-terracotta-100/50 p-3.5">
          <div className="flex items-center gap-1.5">
            <div className="flex h-12 w-9 items-center justify-center rounded-lg border-2 border-oat-300 bg-white text-[10px] font-extrabold text-espresso shadow-sm">
              Card 1
            </div>
            <span className="text-xs font-black text-espresso-muted">+</span>
            <div className="flex h-12 w-9 items-center justify-center rounded-lg border-2 border-oat-300 bg-white text-[10px] font-extrabold text-espresso shadow-sm">
              Card 2
            </div>
          </div>
          <span className="text-sm font-black text-terracotta-700">→</span>
          <div className="inline-flex items-center gap-2 rounded-2xl border border-sage-300 bg-white px-3 py-2 shadow-sm">
            <GameIcon name="quick-fix" className="h-5 w-5" />
            <div className="text-left">
              <div className="text-[11px] font-extrabold text-espresso">Quick Fix!</div>
              <div className="text-[10px] font-semibold text-sage-700">
                Repairs 1 of your own broken tools
              </div>
            </div>
          </div>
        </div>
      );

    /* ========================= HEARTHVALE ========================= */
    case "hv-goal":
      return (
        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-amberwarm-400/50 bg-amberwarm-100/60 p-3.5">
          <div className="rounded-xl bg-white p-2.5 shadow-sm">
            <div className="inline-flex items-center gap-1 rounded-full bg-sage-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
              Step 1
            </div>
            <div className="mt-1.5 font-display text-xs font-bold text-espresso">
              Place 1 Valley Tile
            </div>
            <p className="mt-0.5 text-[10.5px] font-medium text-espresso-soft">
              Match touching Towns, Roads, and Meadows seamlessly.
            </p>
          </div>
          <div className="rounded-xl bg-white p-2.5 shadow-sm">
            <div className="inline-flex items-center gap-1 rounded-full bg-amberwarm-400 px-2 py-0.5 text-[10px] font-extrabold text-espresso">
              Step 2 (Optional)
            </div>
            <div className="mt-1.5 font-display text-xs font-bold text-espresso">
              Drop 1 Villager / Mayor
            </div>
            <p className="mt-0.5 text-[10.5px] font-medium text-espresso-soft">
              Claim an unclaimed feature on that tile — or Skip to save Folk!
            </p>
          </div>
        </div>
      );

    case "hv-folk":
      return (
        <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-sage-300 bg-sage-100/60 p-3.5">
          <div className="flex items-center gap-2 rounded-xl border border-oat-300 bg-white px-3 py-2 shadow-sm">
            <GameIcon name="hv-villager" className="h-6 w-6" />
            <div>
              <div className="text-xs font-extrabold text-espresso">6 Villagers</div>
              <div className="text-[10px] font-bold text-espresso-muted">Strength ×1</div>
            </div>
          </div>
          <span className="rounded-full bg-espresso px-2 py-0.5 text-[10px] font-extrabold text-amberwarm-400">
            VS
          </span>
          <div className="flex items-center gap-2 rounded-xl border-2 border-amberwarm-400 bg-amberwarm-100/90 px-3 py-2 shadow-sm">
            <GameIcon name="hv-mayor" className="h-6 w-6" />
            <div>
              <div className="text-xs font-extrabold text-espresso">1 Mayor</div>
              <div className="text-[10px] font-bold text-amberwarm-600">
                Strength ×2 (Wins Ties!)
              </div>
            </div>
          </div>
        </div>
      );

    case "hv-match-rotate": {
      // start_town_road has E = ROAD. road_straight_lantern has N & S = ROAD at rot 0, E & W = ROAD at rot 90/270!
      const matches = hvRotation === 90 || hvRotation === 270;
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-oat-300 bg-[#3B3028] p-3.5 text-oat-50">
          <div className="flex items-center gap-1">
            <div className="h-16 w-16 overflow-hidden rounded-lg border-2 border-oat-200">
              <HearthvaleTileSvg templateId="start_town_road" rotation={0} compact />
            </div>
            <div
              className={`h-16 w-16 overflow-hidden rounded-lg border-2 transition ${
                matches
                  ? "border-sage-300 ring-2 ring-sage-500/60"
                  : "border-terracotta-500/80 ring-2 ring-terracotta-500/40"
              }`}
            >
              <HearthvaleTileSvg
                templateId="road_straight_lantern"
                rotation={hvRotation}
                compact
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setHvRotation(((hvRotation + 90) % 360) as TileRotation)}
              className="inline-flex items-center gap-1 rounded-xl bg-amberwarm-400 px-3 py-1 text-[11px] font-extrabold text-espresso shadow-sm hover:bg-amberwarm-600 hover:text-white"
            >
              <RotateCw className="h-3.5 w-3.5" /> Try Rotate 90° ({hvRotation}°)
            </button>
            <span
              className={`text-[11px] font-extrabold ${
                matches ? "text-sage-300" : "text-amberwarm-400"
              }`}
            >
              {matches ? "✓ Roads connect cleanly!" : "Rotate to connect the Road →"}
            </span>
          </div>
        </div>
      );
    }

    case "hv-architect-hand": {
      const tiles = [
        {
          id: "town_corner_crest",
          title: "Crested Corner",
          badge: "+2 Crest Bonus",
          spots: "5 spots",
        },
        {
          id: "windmill_meadow",
          title: "Sunlit Windmill",
          badge: "9 pts surrounded",
          spots: "4 spots",
        },
      ] as const;
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <div className="grid w-full grid-cols-2 gap-2">
            {tiles.map((t, idx) => {
              const active = hvSelectedIdx === idx;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setHvSelectedIdx(idx as 0 | 1)}
                  className={`flex items-center gap-2 rounded-xl border-2 p-2 text-left transition ${
                    active
                      ? "border-sage-500 bg-sage-100 shadow-sm"
                      : "border-oat-300 bg-white hover:border-amberwarm-400"
                  }`}
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-oat-300">
                    <HearthvaleTileSvg templateId={t.id} rotation={0} compact />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-extrabold text-espresso">
                      {t.title}
                    </div>
                    <div className="text-[9.5px] font-bold text-amberwarm-600">{t.badge}</div>
                    <div className="text-[9.5px] font-bold text-espresso-muted">{t.spots}</div>
                  </div>
                </button>
              );
            })}
          </div>
          <span className="text-[10.5px] font-bold text-espresso-soft">
            Tap either tile to compare bonuses &amp; valid spots before placing!
          </span>
        </div>
      );
    }

    case "hv-scoring":
      return (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-center">
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <div className="h-10 w-10 overflow-hidden rounded-lg border border-oat-200">
              <HearthvaleTileSvg templateId="town_corner_crest" rotation={0} compact />
            </div>
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Town</div>
            <div className="text-[9.5px] font-bold text-sage-700">2/tile + 2 Crest</div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <div className="h-10 w-10 overflow-hidden rounded-lg border border-oat-200">
              <HearthvaleTileSvg templateId="road_straight_lantern" rotation={90} compact />
            </div>
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Road</div>
            <div className="text-[9.5px] font-bold text-amberwarm-600">1/tile (×2 Lantern)</div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <div className="h-10 w-10 overflow-hidden rounded-lg border border-oat-200">
              <HearthvaleTileSvg templateId="windmill_meadow" rotation={0} compact />
            </div>
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Windmill</div>
            <div className="text-[9.5px] font-bold text-terracotta-700">9 pts (all 8)</div>
          </div>
        </div>
      );

    /* ========================= VELVET MASQUE ========================= */
    case "vm-goal":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#7A3548] bg-gradient-to-br from-[#491927] to-[#2B0E18] p-3.5 text-oat-50">
          <div className="flex w-full items-center justify-between text-xs font-extrabold">
            <span className="inline-flex items-center gap-1 text-oat-200">
              <GameIcon name="coin-gold" className="h-4 w-4" /> Start: 6g
            </span>
            <span className="inline-flex items-center gap-1 text-amberwarm-400">
              <GameIcon name="trophy" className="h-4 w-4" /> Goal: 13g Win!
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-black/40 p-0.5">
            <div className="h-full w-[48%] rounded-full bg-gradient-to-r from-amberwarm-400 to-amberwarm-600" />
          </div>
          <p className="text-[11px] font-semibold text-oat-200">
            Hit the Gold Goal first — OR if any rival hits <strong className="text-amberwarm-400">0g</strong>, the richest guest wins!
          </p>
        </div>
      );

    case "vm-curtain":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#7A3548] bg-[#3A1320] p-3.5 text-oat-50">
          <div className="flex items-center gap-3">
            {(["monarch", "magistrate", "trickster"] as const).map((mId) => (
              <div key={mId} className="h-[74px] w-[54px]">
                <VelvetMasqueCardSvg
                  maskId={vmCurtainClosed ? undefined : mId}
                  highlight={vmCurtainClosed ? "none" : "gold"}
                  compact
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setVmCurtainClosed((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amberwarm-400 px-3.5 py-1.5 text-xs font-extrabold text-espresso shadow-sm transition hover:bg-amberwarm-600 hover:text-white"
          >
            {vmCurtainClosed ? (
              <>
                <Eye className="h-3.5 w-3.5" /> Re-Open Curtain
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" /> Close the Curtain!
              </>
            )}
          </button>
          <span className="text-[10.5px] font-semibold text-oat-200">
            {vmCurtainClosed
              ? "Curtain closed! Remember where Monarch, Magistrate & Trickster sit?"
              : "Memorize every face-up mask before the curtain drops!"}
          </span>
        </div>
      );

    case "vm-stage-fine":
      return (
        <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#7A3548] bg-[#3A1320] p-3.5 text-oat-50">
          <div className="flex items-center gap-2 rounded-xl border border-amberwarm-400/50 bg-[#2A0D16] px-3 py-2">
            <Scale className="h-4 w-4 text-amberwarm-400" />
            <div>
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-oat-200/75">
                Fine Box
              </div>
              <div className="inline-flex items-center gap-1 font-display text-sm font-bold text-amberwarm-400">
                <GameIcon name="coin-gold" className="h-4 w-4" /> 3 Gold
              </div>
            </div>
          </div>
          <span className="text-xs font-extrabold text-amberwarm-400">→</span>
          <div className="flex items-center gap-2">
            <div className="h-14 w-10">
              <VelvetMasqueCardSvg maskId="magistrate" highlight="gold" compact />
            </div>
            <div className="h-14 w-10">
              <VelvetMasqueCardSvg compact />
            </div>
          </div>
        </div>
      );

    case "vm-cloak-swap":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#7A3548] bg-[#3A1320] p-3.5 text-oat-50">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVmCloakMode("swap")}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                vmCloakMode === "swap"
                  ? "bg-sage-500 text-white shadow-sm"
                  : "bg-white/10 text-oat-200 hover:bg-white/20"
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" /> Actually Swap
            </button>
            <button
              type="button"
              onClick={() => setVmCloakMode("keep")}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                vmCloakMode === "keep"
                  ? "bg-amberwarm-400 text-espresso shadow-sm"
                  : "bg-white/10 text-oat-200 hover:bg-white/20"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Fake-Swap (Keep!)
            </button>
          </div>
          <p className="text-center text-[11px] font-semibold text-oat-200">
            {vmCloakMode === "swap"
              ? "Both masks silently trade seats under the Velvet Cloak — rivals can only guess!"
              : "You juggle both cards under the cloak and put them RIGHT BACK — ultimate mind game!"}
          </p>
        </div>
      );

    case "vm-challenge":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#7A3548] bg-[#3A1320] p-3.5 text-oat-50">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVmChallenged(false)}
              className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                !vmChallenged
                  ? "bg-sage-500 text-white shadow-sm"
                  : "bg-white/10 text-oat-200 hover:bg-white/20"
              }`}
            >
              Everyone Passes
            </button>
            <button
              type="button"
              onClick={() => setVmChallenged(true)}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                vmChallenged
                  ? "bg-terracotta-500 text-white shadow-sm"
                  : "bg-white/10 text-oat-200 hover:bg-white/20"
              }`}
            >
              <Swords className="h-3.5 w-3.5" /> Someone Challenges!
            </button>
          </div>
          <div className="w-full rounded-xl bg-oat-50/95 px-3 py-2 text-center text-xs font-bold text-espresso">
            {vmChallenged
              ? "Claimed cards flip face-up! The true Mask holder activates the power — every fake pays 1 Gold into the Fine Box."
              : "No cards flip! The announced Mask power triggers immediately — even if it was a total bluff!"}
          </div>
        </div>
      );

    /* ========================= SHARED TABLE TOOLS ========================= */
    case "tt-table-tools":
    case "hv-table-tools":
    case "vm-table-tools":
      return (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-center">
          <div className="flex flex-col items-center rounded-xl bg-white p-2.5 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amberwarm-100 text-amberwarm-600">
              <Highlighter className="h-4 w-4" />
            </span>
            <div className="mt-1.5 text-[11px] font-extrabold text-espresso">Board Marker</div>
            <div className="text-[9.5px] font-semibold text-espresso-muted">
              Draw &amp; ping live
            </div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2.5 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sage-100 text-sage-700">
              <MessageCircle className="h-4 w-4" />
            </span>
            <div className="mt-1.5 text-[11px] font-extrabold text-espresso">Quick Chat</div>
            <div className="text-[9.5px] font-semibold text-espresso-muted">
              1-tap table banter
            </div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2.5 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-terracotta-100 text-terracotta-700">
              <ZoomIn className="h-4 w-4" />
            </span>
            <div className="mt-1.5 text-[11px] font-extrabold text-espresso">Zoom &amp; Tour</div>
            <div className="text-[9.5px] font-semibold text-espresso-muted">
              Replay anytime
            </div>
          </div>
        </div>
      );

    /* ========================= SUNSTONE GUILD ========================= */
    case "sg-goal":
      return (
        <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-amberwarm-400/50 bg-gradient-to-br from-[#2B5096] to-[#1E3B73] p-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <GameIcon name="game-sunstone" className="h-9 w-9" />
            <div className="text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-100">
                Prestige Goal
              </div>
              <div className="font-display text-sm font-black">
                12★ Quick · 15★ Classic
              </div>
            </div>
          </div>
          <div className="flex w-full items-center justify-between rounded-xl bg-white/95 px-3 py-2 text-xs font-bold text-espresso">
            <span>Hit Target → Final Round!</span>
            <span className="rounded-full bg-amberwarm-100 px-2 py-0.5 text-[10px] font-black text-amberwarm-600">
              Tiebreak: Fewer Relics
            </span>
          </div>
        </div>
      );

    case "sg-bank":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <div className="flex items-center gap-1.5">
            {(["sg-ruby", "sg-sapphire", "sg-emerald", "sg-amethyst", "sg-pearl"] as const).map(
              (icon, idx) => (
                <div
                  key={icon}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border-2 bg-white shadow-sm ${
                    idx < 3 ? "border-emerald-500 ring-2 ring-emerald-400/40" : "border-oat-300"
                  }`}
                >
                  <GameIcon name={icon} className="h-5 w-5" />
                </div>
              )
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-1.5 text-[10px] font-extrabold text-espresso">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
              ✓ 3 Different Colors
            </span>
            <span className="rounded-full bg-amberwarm-100 px-2.5 py-0.5 text-amberwarm-600">
              OR 2 Same (if 4+ in bank)
            </span>
          </div>
        </div>
      );

    case "sg-market":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <div className="rounded-xl border-2 border-[#79CFA0] bg-white p-2 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-amberwarm-400 px-1.5 py-0.5 text-[9px] font-black text-espresso">
                ⚡ +1 Gem
              </span>
              <GameIcon name="sg-emerald" className="h-4 w-4" />
            </div>
            <div className="mt-1 font-display text-xs font-bold text-espresso">Tier I Catalyst</div>
            <p className="text-[10px] font-semibold text-espresso-soft">
              Refunds +1 matching gem immediately!
            </p>
          </div>
          <div className="rounded-xl border-2 border-[#BA92E3] bg-white p-2 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-amberwarm-400 px-1.5 py-0.5 text-[9px] font-black text-espresso">
                3★ · 2×
              </span>
              <GameIcon name="sg-amethyst" className="h-4 w-4" />
            </div>
            <div className="mt-1 font-display text-xs font-bold text-espresso">
              Tier III Masterwork
            </div>
            <p className="text-[10px] font-semibold text-espresso-soft">
              Grants double permanent discount!
            </p>
          </div>
        </div>
      );

    case "sg-reserve":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amberwarm-400/60 bg-amberwarm-100/60 p-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-amberwarm-400 bg-white shadow-sm">
            <GameIcon name="sg-gold" className="h-7 w-7" />
          </div>
          <div className="min-w-0 text-left">
            <div className="font-display text-xs font-extrabold text-espresso">
              Reserve Any Relic → +1 ★ Wild Gold
            </div>
            <p className="mt-0.5 text-[11px] font-semibold text-espresso-soft">
              Hold up to 3 reserved Relics (face-up or blind from a deck). Wild Gold auto-fills any
              gem shortfall when crafting!
            </p>
          </div>
        </div>
      );

    case "sg-patrons":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-amberwarm-400 bg-gradient-to-r from-[#FFFDF7] to-[#FEF3D5] p-3">
          <div className="flex items-center gap-2">
            <GameIcon name="sg-crown" className="h-8 w-8 shrink-0" />
            <div className="text-left">
              <div className="font-display text-xs font-black text-espresso">
                Grand Lapidary (+3★)
              </div>
              <div className="mt-1 flex items-center gap-1">
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">
                  <GameIcon name="sg-ruby" className="h-3 w-3" /> 3/3
                </span>
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">
                  <GameIcon name="sg-sapphire" className="h-3 w-3" /> 3/3
                </span>
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-800">
                  <GameIcon name="sg-emerald" className="h-3 w-3" /> 3/3
                </span>
              </div>
            </div>
          </div>
          <span className="rounded-full bg-amberwarm-600 px-2.5 py-1 text-[10px] font-black text-white shadow-sm">
            Auto-Visits!
          </span>
        </div>
      );

    case "sg-engine":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-sage-300 bg-sage-100/70 p-3 text-center">
          <div className="flex items-center gap-1.5">
            {(
              [
                ["sg-ruby", "−2"],
                ["sg-sapphire", "−3"],
                ["sg-emerald", "−1"],
                ["sg-amethyst", "−2"],
                ["sg-pearl", "−1"],
              ] as const
            ).map(([icon, disc]) => (
              <div
                key={icon}
                className="flex flex-col items-center rounded-xl border border-oat-300 bg-white px-2 py-1 shadow-sm"
              >
                <GameIcon name={icon} className="h-4 w-4" />
                <span className="mt-0.5 text-[10px] font-black text-sage-700">{disc}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] font-bold text-espresso">
            Engine discounts stay forever — watch rivals&apos; chips to block their big Masterworks!
          </p>
        </div>
      );

    /* ========================= HARBORREACH ========================= */
    case "hr-goal":
      return (
        <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#1E7D74]/40 bg-gradient-to-br from-[#195E59] to-[#124340] p-3.5 text-white">
          <div className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2">
            <GameIcon name="hr-cottage" className="h-6 w-6" />
            <div className="text-left">
              <div className="text-xs font-extrabold">Cottage = 1★</div>
              <div className="text-[10px] text-amberwarm-100">Harvests +1</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2">
            <GameIcon name="hr-town" className="h-6 w-6" />
            <div className="text-left">
              <div className="text-xs font-extrabold">Town = 2★</div>
              <div className="text-[10px] text-amberwarm-100">Harvests +2</div>
            </div>
          </div>
          <span className="rounded-full bg-amberwarm-400 px-3 py-1 text-[11px] font-black text-espresso shadow">
            First to 10★ Wins!
          </span>
        </div>
      );

    case "hr-island":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#3C7B8A]/45 bg-[#5BA9B9]/25 p-3">
          <div className="flex items-center gap-2">
            {(
              [
                ["hr-timber", "6", true],
                ["hr-grain", "8", true],
                ["hr-ore", "9", false],
                ["hr-harbor", "2:1", false],
              ] as const
            ).map(([icon, num, isRed]) => (
              <div
                key={icon}
                className="flex flex-col items-center gap-1 rounded-2xl border border-oat-300 bg-white px-2.5 py-1.5 shadow-sm"
              >
                <GameIcon name={icon} className="h-5 w-5" />
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    isRed
                      ? "bg-terracotta-100 text-terracotta-700"
                      : "bg-oat-100 text-espresso"
                  }`}
                >
                  {num}
                </span>
              </div>
            ))}
          </div>
          <p className="text-[11px] font-bold text-espresso">
            Red 6 &amp; 8 tokens roll most often — settle coastal piers for 2:1 &amp; 3:1 Harbors!
          </p>
        </div>
      );

    case "hr-hand":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-amberwarm-400/55 bg-amberwarm-100/55 p-3">
          <div className="flex items-center gap-1.5">
            {(["hr-timber", "hr-clay", "hr-wool", "hr-grain", "hr-ore"] as const).map((icon) => (
              <div
                key={icon}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-oat-300 bg-white shadow-sm"
              >
                <GameIcon name={icon} className="h-5 w-5" />
              </div>
            ))}
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/60 bg-white px-3 py-1.5 text-[11px] font-extrabold text-espresso shadow-sm">
            <Compass className="h-4 w-4 text-emerald-600" />
            <span>Dry non-7 roll → +1 Compass Charge · 3/3 = Any 1 Wild Resource!</span>
          </div>
        </div>
      );

    case "hr-build":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-left">
          <div className="rounded-xl border border-oat-300 bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-espresso">Road · Cottage</div>
            <div className="mt-0.5 text-[10px] font-semibold text-espresso-soft">
              Road: 1T 1C · Cottage: 1T 1C 1W 1G
            </div>
          </div>
          <div className="rounded-xl border border-amberwarm-400/70 bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-espresso">Town · Trade</div>
            <div className="mt-0.5 text-[10px] font-semibold text-espresso-soft">
              Town: 2G 3O · Swap 4:1 / 3:1 / 2:1 or Players!
            </div>
          </div>
        </div>
      );

    case "hr-scrolls":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#2B5096]/40 bg-[#2B5096]/10 p-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#2B5096]/40 bg-white shadow-sm">
            <GameIcon name="hr-scroll" className="h-6 w-6" />
          </div>
          <div className="min-w-0 text-left">
            <div className="font-display text-xs font-extrabold text-espresso">
              Guild Scrolls (1 Wool · 1 Grain · 1 Ore)
            </div>
            <p className="mt-0.5 text-[10.5px] font-semibold text-espresso-soft">
              Ranger Scout (move Bandit Fox), Road Builder (+2 Roads), Harvest Plenty (+2 Wild),
              Monopoly, or secret +1★ Landmark Charters!
            </p>
          </div>
        </div>
      );

    case "hr-awards":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-400/60 bg-white p-2 shadow-sm">
            <GameIcon name="hr-harbor" className="h-6 w-6 shrink-0" />
            <div className="text-left">
              <div className="text-[11px] font-extrabold text-espresso">Longest Route</div>
              <div className="text-[10px] font-bold text-emerald-700">5+ Roads → +2★</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-terracotta-500/45 bg-white p-2 shadow-sm">
            <GameIcon name="hr-bandit" className="h-6 w-6 shrink-0" />
            <div className="text-left">
              <div className="text-[11px] font-extrabold text-espresso">Largest Watch</div>
              <div className="text-[10px] font-bold text-terracotta-700">3+ Scouts → +2★</div>
            </div>
          </div>
        </div>
      );

    /* ========================= DAWNSPIRE ========================= */
    case "ds-goal":
      return (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#8B3A62]/40 bg-gradient-to-br from-[#6D2A4B] to-[#4A1B33] p-3.5 text-white">
          {(
            [
              ["Era I", "Pass ⬅ Left"],
              ["Era II", "Pass ➡ Right"],
              ["Era III", "Pass ⬅ Left"],
            ] as const
          ).map(([era, dir]) => (
            <div key={era} className="rounded-xl bg-white/15 px-3 py-1.5 text-center">
              <div className="font-display text-xs font-black text-amberwarm-100">{era}</div>
              <div className="text-[10px] font-bold">{dir}</div>
            </div>
          ))}
        </div>
      );

    case "ds-wonder":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amberwarm-400/60 bg-amberwarm-100/60 p-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-amberwarm-400 bg-white shadow-sm">
            <GameIcon name="ds-wonder" className="h-7 w-7" />
          </div>
          <div className="min-w-0 text-left">
            <div className="font-display text-xs font-black text-espresso">
              7 Iconic Wonders · Sunlit &amp; Starlit Sides
            </div>
            <p className="mt-0.5 text-[10.5px] font-semibold text-espresso-soft">
              Start with 1 permanent Resource and raise 2–3 Stages for VP, Shields, Wild Science, or
              Free Builds!
            </p>
          </div>
        </div>
      );

    case "ds-hand":
      return (
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white">
            FREE CHAIN!
          </span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-black text-emerald-800">
            Ready · Free
          </span>
          <span className="rounded-full bg-amberwarm-100 px-2.5 py-1 text-[10px] font-black text-amberwarm-600">
            Buy · 2g (1← 1→)
          </span>
          <span className="rounded-full bg-[#8B3A62] px-2.5 py-1 text-[10px] font-black text-white">
            Wonder Free!
          </span>
        </div>
      );

    case "ds-actions":
      return (
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-oat-300 bg-oat-100 p-2.5 text-center">
          <div className="rounded-xl bg-emerald-600 p-2 text-white shadow-sm">
            <div className="text-[11px] font-black">Build</div>
            <div className="text-[9.5px] opacity-90">Add to Realm</div>
          </div>
          <div className="rounded-xl bg-amberwarm-600 p-2 text-white shadow-sm">
            <div className="text-[11px] font-black">Wonder</div>
            <div className="text-[9.5px] opacity-90">Raise Stage</div>
          </div>
          <div className="rounded-xl border border-amberwarm-400 bg-amberwarm-100 p-2 text-espresso shadow-sm">
            <div className="text-[11px] font-black">Sell +3/4g</div>
            <div className="text-[9.5px] text-espresso-soft">Caravan Bonus</div>
          </div>
        </div>
      );

    case "ds-neighbors":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-terracotta-500/35 bg-terracotta-100/45 p-3">
          <div className="flex items-center gap-2 rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="ds-commerce" className="h-5 w-5 shrink-0" />
            <div className="text-left">
              <div className="text-[11px] font-extrabold text-espresso">Auto-Trade</div>
              <div className="text-[10px] font-bold text-amberwarm-600">2g (or 1g Market)</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="ds-military" className="h-5 w-5 shrink-0" />
            <div className="text-left">
              <div className="text-[11px] font-extrabold text-espresso">Era Clashes</div>
              <div className="text-[10px] font-bold text-terracotta-700">+1 / +3 / +5★</div>
            </div>
          </div>
        </div>
      );

    case "ds-kingdoms":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-sage-300 bg-sage-100/70 p-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                "ds-military",
                "coin-gold",
                "ds-wonder",
                "ds-civic",
                "ds-commerce",
                "ds-guild",
                "ds-science",
              ] as const
            ).map((icon) => (
              <div
                key={icon}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-oat-300 bg-white shadow-sm"
              >
                <GameIcon name={icon} className="h-4 w-4" />
              </div>
            ))}
          </div>
          <p className="text-[11px] font-bold text-espresso">
            7 Scoring Paths: Military · Gold · Wonder · Blue · Yellow · Guilds · Science!
          </p>
        </div>
      );

    /* ========================= LANTERN WATCH ========================= */
    case "lw-goal":
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#2D3A59]/40 bg-gradient-to-br from-[#232D47] to-[#1A2236] p-3 text-oat-50">
          <div className="flex items-center gap-2">
            {[
              { n: 1, res: "loyal", size: 2 },
              { n: 2, res: "shadow", size: 3 },
              { n: 3, res: "loyal", size: 4 },
              { n: 4, res: "open", size: 3 },
              { n: 5, res: "open", size: 4 },
            ].map((b) => (
              <div
                key={b.n}
                className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-black shadow ${
                  b.res === "loyal"
                    ? "border-[#FDE68A] bg-amber-500 text-espresso"
                    : b.res === "shadow"
                      ? "border-rose-400 bg-rose-700 text-white"
                      : "border-white/30 bg-white/10 text-oat-200"
                }`}
              >
                {b.res === "loyal" ? "✓" : b.res === "shadow" ? "✕" : b.size}
              </div>
            ))}
          </div>
          <p className="text-[11px] font-bold text-[#FDE68A]">
            First to 3 Coastal Beacons Wins · 5 Rejected Votes = Shadow Collapse!
          </p>
        </div>
      );

    case "lw-council":
      return (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#2D3A59]/35 bg-[#232D47] p-3 text-oat-50">
          {[
            { name: "Mira", tag: "Commander", badge: "✓ Approved", tone: "emerald" },
            { name: "Kaito", tag: "On Crew", badge: "Spyglass", tone: "amber" },
            { name: "Sora", tag: "Shadow Mole?", badge: "✕ Rejected", tone: "rose" },
          ].map((p) => (
            <div key={p.name} className="rounded-xl border border-white/15 bg-white/10 p-2 text-center">
              <div className="text-xs font-extrabold text-white">{p.name}</div>
              <div className="text-[9.5px] font-bold text-[#FDE68A]">{p.tag}</div>
              <span
                className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                  p.tone === "emerald"
                    ? "bg-emerald-500/30 text-emerald-200"
                    : p.tone === "amber"
                      ? "bg-cyan-500/30 text-cyan-200"
                      : "bg-rose-500/35 text-rose-200"
                }`}
              >
                {p.badge}
              </span>
            </div>
          ))}
        </div>
      );

    case "lw-actions":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-center">
          <div className="flex flex-col items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 p-2.5 shadow-sm">
            <GameIcon name="lw-beacon" className="h-7 w-7" />
            <div className="text-xs font-black text-espresso">Light Beacon (✓)</div>
            <div className="text-[10px] font-semibold text-espresso-soft">
              Required for Loyal Watch
            </div>
          </div>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 p-2.5 shadow-sm">
            <GameIcon name="lw-sabotage" className="h-7 w-7" />
            <div className="text-xs font-black text-rose-800">Extinguish (✕)</div>
            <div className="text-[10px] font-semibold text-rose-700">
              Shadow Sabotage (Shuffled!)
            </div>
          </div>
        </div>
      );

    case "lw-dossier":
      return (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-2.5 text-center">
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="lw-oracle" className="h-6 w-6" />
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Oracle</div>
            <div className="text-[9.5px] font-semibold text-espresso-soft">Sees Moles</div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="lw-warden" className="h-6 w-6" />
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Warden</div>
            <div className="text-[9.5px] font-semibold text-espresso-soft">Sees 2 Clues</div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="lw-spyglass" className="h-6 w-6" />
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Spyglass</div>
            <div className="text-[9.5px] font-semibold text-espresso-soft">Checks 1 Seat</div>
          </div>
        </div>
      );

    case "lw-ledger":
      return (
        <div className="rounded-2xl border border-oat-300 bg-white p-2.5 text-[10.5px] shadow-sm">
          <div className="flex items-center justify-between border-b border-oat-200 pb-1 font-extrabold text-[#2D3A59]">
            <span>M1·1 · Crew: Mira + Kaito</span>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">LIT (2✓)</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between font-bold text-espresso-soft">
            <span>M2·1 · Crew: Mira + Kaito + Sora</span>
            <span className="rounded bg-rose-700 px-1.5 py-0.5 text-white">FAIL (1✕)</span>
          </div>
        </div>
      );

    case "lw-chronicle":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-400/50 bg-gradient-to-r from-[#2B1B28] to-[#1E1929] p-3 text-oat-50">
          <GameIcon name="lw-nightblade" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-rose-200">
              Nightblade&apos;s Final Unmasking!
            </div>
            <p className="text-[10.5px] text-oat-200">
              At 3 Lit Beacons, Nightblade picks 1 Loyal courier as The Oracle — hit to steal victory!
            </p>
          </div>
        </div>
      );

    /* ========================= GRAND PROMENADE ========================= */
    case "gp-goal":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#2B6E5B]/40 bg-gradient-to-r from-[#1E5245] to-[#2B6E5B] p-3.5 text-oat-50">
          <div className="flex items-center gap-2.5">
            <GameIcon name="game-promenade" className="h-9 w-9 shrink-0" />
            <div className="text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-100">
                24-Space Sunlit Boulevard
              </div>
              <div className="font-display text-sm font-black">
                $2,500 Quick · $4,000 Classic · 20-Rd Cap
              </div>
            </div>
          </div>
          <span className="rounded-xl bg-amberwarm-400 px-2.5 py-1 text-[10px] font-black text-espresso">
            +$300 Direct Start
          </span>
        </div>
      );

    case "gp-board":
      return (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-center">
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="coin-gold" className="h-6 w-6" />
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Start +$300</div>
            <div className="text-[9.5px] font-semibold text-sage-700">+$200 Passing</div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="gp-gazette" className="h-6 w-6" />
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Gazette / Chest</div>
            <div className="text-[9.5px] font-semibold text-amberwarm-600">Pick Choice A or B</div>
          </div>
          <div className="flex flex-col items-center rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="gp-tram" className="h-6 w-6" />
            <div className="mt-1 text-[11px] font-extrabold text-espresso">Market Plaza</div>
            <div className="text-[9.5px] font-semibold text-terracotta-700">+$100 Catch-Up</div>
          </div>
        </div>
      );

    case "gp-auction":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/60 bg-amberwarm-100/70 p-3">
          <GameIcon name="gp-auction" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">
              Simultaneous Sealed-Bid Auction!
            </div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Decline an unowned deed → every tycoon submits 1 hidden bid at once → highest bidder claims it!
            </p>
          </div>
        </div>
      );

    case "gp-build":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <div className="rounded-xl border border-emerald-300 bg-white p-2.5 text-left shadow-sm">
            <div className="text-[11px] font-extrabold text-[#2B6E5B]">1–3 Even Shops</div>
            <p className="text-[10px] font-semibold text-espresso-soft">
              Full color district doubles rent &amp; unlocks even Shop building!
            </p>
          </div>
          <div className="rounded-xl border border-rose-300 bg-white p-2.5 text-left shadow-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-terracotta-700">
              <GameIcon name="gp-hotel" className="h-4 w-4" /> Grand Hotel
            </div>
            <p className="text-[10px] font-semibold text-espresso-soft">
              Crown any 3-Shop deed with a gleaming Grand Hotel!
            </p>
          </div>
        </div>
      );

    case "gp-trade":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-sage-300 bg-sage-100/65 p-3">
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">1-Click Cash + Deed Trades</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Swap deeds &amp; cash to complete color districts — Practice Bots weigh set value fairly!
            </p>
          </div>
          <GameIcon name="gp-tram" className="h-8 w-8 shrink-0" />
        </div>
      );

    case "gp-players":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-oat-300 bg-white p-3 shadow-sm">
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Net Worth Tracker</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Cash + Deeds + Buildings count live toward your $2,500 / $4,000 win goal!
            </p>
          </div>
          <span className="rounded-xl bg-[#2B6E5B] px-3 py-1.5 text-xs font-black text-amberwarm-100">
            $2,500 ★
          </span>
        </div>
      );

    /* ========================= GILDED DEEDS ========================= */
    case "gd-goal":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#A85D1F]/40 bg-gradient-to-r from-[#7C3F12] to-[#B86B22] p-3.5 text-oat-50">
          <div className="flex items-center gap-2.5">
            <GameIcon name="game-deeds" className="h-9 w-9 shrink-0" />
            <div className="text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-100">
                Draw 2 (or 5 Empty!) · Play 3
              </div>
              <div className="font-display text-sm font-black">
                First to 3 Complete Property Sets Wins!
              </div>
            </div>
          </div>
        </div>
      );

    case "gd-hand":
      return (
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-center">
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="gd-bank" className="mx-auto h-6 w-6" />
            <div className="mt-1 text-[10.5px] font-extrabold text-espresso">Bank Cash</div>
          </div>
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="gd-wild" className="mx-auto h-6 w-6" />
            <div className="mt-1 text-[10.5px] font-extrabold text-espresso">Lay Deeds</div>
          </div>
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <GameIcon name="gd-dealbreaker" className="mx-auto h-6 w-6" />
            <div className="mt-1 text-[10.5px] font-extrabold text-espresso">Play Action</div>
          </div>
        </div>
      );

    case "gd-bank":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-sage-300 bg-sage-100/70 p-3">
          <GameIcon name="gd-bank" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Bank Shield ($1M–$10M)</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Bank cash &amp; spare Actions so rent never forces you to give up prized deeds!
            </p>
          </div>
        </div>
      );

    case "gd-sets":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/60 bg-amberwarm-100/70 p-3">
          <GameIcon name="gd-wild" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">
              Free Wild Rearranging (0 Plays!)
            </div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Slide Dual/Rainbow Wilds freely on your turn — every complete set needs ≥1 real deed!
            </p>
          </div>
        </div>
      );

    case "gd-counter":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-400/50 bg-rose-50 p-3">
          <GameIcon name="gd-nodeal" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-rose-900">
              No Deal! Counter Chains
            </div>
            <p className="text-[10.5px] font-semibold text-rose-800/80">
              Block Rent, Sly Deal, or Deal Breaker out of turn — attackers can even counter back!
            </p>
          </div>
        </div>
      );

    case "gd-payment":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-oat-300 bg-white p-3 shadow-sm">
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Auto-Select Minimum</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              1-click optimal bill selection enforces no-change payments with zero accidental overpay!
            </p>
          </div>
          <span className="rounded-xl bg-[#A85D1F] px-2.5 py-1 text-[10px] font-black text-white">
            Auto-Pay ✓
          </span>
        </div>
      );

    /* ========================= CHROMA FLIP ========================= */
    case "cf-goal":
      return (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-oat-300 bg-[#251A2B] p-3 text-white">
          {(
            [
              ["◆ Crimson", "bg-[#E04F45]"],
              ["● Cobalt", "bg-[#3B82F6]"],
              ["▲ Emerald", "bg-[#28965A]"],
              ["★ Amber", "bg-[#F4B93B] text-espresso"],
            ] as const
          ).map(([label, cls]) => (
            <span key={label} className={`rounded-xl px-2.5 py-1 text-xs font-black shadow-sm ${cls}`}>
              {label}
            </span>
          ))}
        </div>
      );

    case "cf-pile":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-sage-300 bg-sage-100/65 p-3">
          <GameIcon name="cf-reverse" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Smart Draw 1 + 2p Reverse = Skip</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Draw 1 playable card → choose Play Drawn or Keep &amp; Pass in 1 click!
            </p>
          </div>
        </div>
      );

    case "cf-stack":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/60 bg-amberwarm-100/75 p-3">
          <GameIcon name="cf-stack" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Capped Stacking (+12 Max!)</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Stack +2 on +2 and +4 on +4 cleanly up to +12 so matches stay thrilling!
            </p>
          </div>
        </div>
      );

    case "cf-challenge":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-400/50 bg-[#2A1B2E] p-3 text-oat-50">
          <GameIcon name="cf-wild" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-amberwarm-400">Wild +4 Bluff Challenge!</div>
            <p className="text-[10.5px] text-oat-200">
              Guilty bluffer draws 4 &amp; you play · Innocent play makes challenger draw 6!
            </p>
          </div>
        </div>
      );

    case "cf-chroma":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-terracotta-500/40 bg-terracotta-100/70 p-3">
          <GameIcon name="cf-megaphone" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Arm CHROMA! or CATCH (+2)</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Pre-arm at 2 cards for automatic callout — catch rivals who forget before the next card!
            </p>
          </div>
        </div>
      );

    case "cf-rules":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-left">
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-[#C93B3B]">7-0 Chaos (Optional)</div>
            <div className="text-[10px] font-semibold text-espresso-soft">7 swaps hands · 0 rotates all!</div>
          </div>
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-sage-700">Quick or 150-Pt</div>
            <div className="text-[10px] font-semibold text-espresso-soft">Single round or multi-round score!</div>
          </div>
        </div>
      );

    /* ========================= SKETCH RELAY ========================= */
    case "sr-modes":
      return (
        <div className="flex flex-wrap justify-center gap-1.5 rounded-2xl border border-[#6E46A8]/35 bg-[#4A2C7A] p-3 text-[10.5px] font-extrabold text-white">
          {["Telephone", "Speed Knock-Off", "Sandwich", "Finish the Doodle", "Flipbook Studio"].map(
            (m) => (
              <span key={m} className="rounded-lg bg-white/15 px-2.5 py-1">
                {m}
              </span>
            )
          )}
        </div>
      );

    case "sr-prompt":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/50 bg-amberwarm-100/70 p-3">
          <GameIcon name="sr-brush" className="h-8 w-8 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Write Prompt or Tap Inspire Me!</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Short funny scenes spark the wildest telephone transformations!
            </p>
          </div>
        </div>
      );

    case "sr-canvas":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-oat-300 bg-white p-3 shadow-sm">
          <GameIcon name="game-sketch" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Spiral Sketchbook Canvas</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Touch-friendly drawing studio — DONE! unlocks safely after your first stroke!
            </p>
          </div>
        </div>
      );

    case "sr-tools":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-sky-300 bg-sky-50 p-3">
          <GameIcon name="sr-bucket" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Flood-Fill (G) + Full Hotkeys</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              B Pen · E Eraser · G Fill · L Line · R Rect · O Ellipse · I Eyedropper · Ctrl+Z Undo!
            </p>
          </div>
        </div>
      );

    case "sr-onion":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-violet-300 bg-violet-50 p-3">
          <GameIcon name="sr-flipbook" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Onion-Skin (H) &amp; Flipbooks</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Trace faint previous-frame ghosts to animate looping 2/4/6 FPS group Flipbooks!
            </p>
          </div>
        </div>
      );

    case "sr-album":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <div className="flex items-center gap-2.5 text-left">
            <GameIcon name="sr-album" className="h-9 w-9 shrink-0" />
            <div>
              <div className="text-xs font-extrabold text-espresso">Album Showcase + Comic Strip</div>
              <div className="text-[10.5px] font-semibold text-espresso-soft">
                React with 😂 🔥 🤯 🎨 &amp; download PNG strips!
              </div>
            </div>
          </div>
        </div>
      );

    /* ========================= BISTRO PASS ========================= */
    case "bp-goal":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#C85A32]/40 bg-gradient-to-r from-[#9A3B1E] to-[#C85A32] p-3.5 text-oat-50">
          <div className="flex items-center gap-2.5">
            <GameIcon name="bp-heart" className="h-9 w-9 shrink-0" />
            <div className="text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-100">
                Co-op 3-Wave Service
              </div>
              <div className="font-display text-sm font-black">
                5 Shared Hearts → Up to 3 Michelin Stars!
              </div>
            </div>
          </div>
        </div>
      );

    case "bp-ticket":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/50 bg-amberwarm-100/70 p-3">
          <GameIcon name="bp-dish" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Timed Dish Ticket</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Tap any missing ingredient right on your ticket to shout a request around the ring!
            </p>
          </div>
        </div>
      );

    case "bp-pass":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-sage-300 bg-sage-100/70 p-3">
          <GameIcon name="bp-pass" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Pass Left (←) &amp; Pass Right (→)</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Follow the Supply-Chain Compass arrows to relay ingredients down the shortest route!
            </p>
          </div>
        </div>
      );

    case "bp-prep":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-oat-300 bg-white p-3 shadow-sm">
          <GameIcon name="bp-prep" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">1-Tap Prep &amp; Keep Counter &lt; 6/6</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Chop/Sear amber items in 1 click, Plate green matches, and Compost clutter fast!
            </p>
          </div>
        </div>
      );

    case "bp-ring":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-oat-300 bg-oat-100 p-3">
          <GameIcon name="game-bistro" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Kitchen Ring &amp; Shout Pills</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              See every chef&apos;s timer &amp; needs at a glance — Sous-Chef Bots relay items right to you!
            </p>
          </div>
        </div>
      );

    case "bp-stars":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amberwarm-400 bg-gradient-to-r from-[#FFFDF7] to-[#FEF3D5] p-3">
          <div className="flex items-center gap-2 text-left">
            <GameIcon name="trophy" className="h-8 w-8 shrink-0" />
            <div>
              <div className="text-xs font-extrabold text-espresso">3-Star Michelin Rating &amp; MVPs</div>
              <div className="text-[10.5px] font-semibold text-espresso-soft">
                Top Plater · Relay Hero · Cleanest Counter · Prep Virtuoso!
              </div>
            </div>
          </div>
        </div>
      );

    /* ========================= SKILLET RUSH ========================= */
    case "srush-blueprint":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#D94826]/40 bg-gradient-to-r from-[#8A2411] to-[#D94826] p-3.5 text-oat-50">
          <div className="flex items-center gap-2.5">
            <GameIcon name="game-skillet" className="h-9 w-9 shrink-0" />
            <div className="text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-100">
                6s Blueprint Preview · Seed SR-XXXX
              </div>
              <div className="font-display text-sm font-black">
                6 Fair Archetypes × 4 Random Cuisines!
              </div>
            </div>
          </div>
        </div>
      );

    case "srush-orders":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/60 bg-amberwarm-100/75 p-3">
          <GameIcon name="srush-plate" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Leftmost Tip Streak (×1 → ×4) &amp; VIP 2×</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Deliver the NEXT leftmost ticket in sequence to stack tip bonuses on every dish!
            </p>
          </div>
        </div>
      );

    case "srush-cook":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-sage-300 bg-sage-100/70 p-3">
          <GameIcon name="srush-skillet" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">WASD + Shift Dash · Space Grab · E Chop</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Follow the glowing floor target tile — scoop cooked dishes straight onto a Clean Plate!
            </p>
          </div>
        </div>
      );

    case "srush-throw":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-amberwarm-400/50 bg-white p-3 shadow-sm">
          <GameIcon name="srush-dash" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Throw Across Counters &amp; Islands (E)</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Press E facing open space while holding raw/chopped ingredients to toss them over gaps!
            </p>
          </div>
        </div>
      );

    case "srush-fire":
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-red-400/50 bg-red-50 p-3">
          <GameIcon name="srush-fire" className="h-9 w-9 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-espresso">Sink Washing, Overcook Fires &amp; Halfway Twist</div>
            <p className="text-[10.5px] font-semibold text-espresso-soft">
              Wash returning dirty plates at the Sink, spray burning pots with the Extinguisher, and adapt at halfway!
            </p>
          </div>
        </div>
      );

    case "srush-modes":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-left">
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-[#D94826]">Co-op Kitchen (1–4p)</div>
            <div className="text-[10px] font-semibold text-espresso-soft">BFS-normalized 1–3★ stars + Seed replay!</div>
          </div>
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-sky-700">Mirrored Versus (1v1 / 2v2)</div>
            <div className="text-[10px] font-semibold text-espresso-soft">Identical mirrored sides + auto-Bot 3p balance!</div>
          </div>
        </div>
      );

    /* ========================= CROWD HUNT ========================= */
    case "ch-crowd":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#264E68]/40 bg-gradient-to-r from-[#1D354A] to-[#2B5876] p-3.5 text-oat-50">
          <div className="flex items-center gap-2.5">
            <GameIcon name="game-crowd" className="h-9 w-9 shrink-0" />
            <div className="text-left">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amberwarm-100">
                7s Head Start · 35+ Lively NPCs
              </div>
              <div className="font-display text-sm font-black">
                Random Shared Guest Disguises!
              </div>
            </div>
          </div>
        </div>
      );

    case "ch-blend":
      return (
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-oat-300 bg-oat-100 p-3 text-left">
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-sage-700">Hiders · Press E</div>
            <div className="text-[10px] font-semibold text-espresso-soft">Sit, Sip, Browse, or Wave like NPCs!</div>
          </div>
          <div className="rounded-xl bg-white p-2 shadow-sm">
            <div className="text-[11px] font-extrabold text-[#264E68]">Seekers · Pure Eye</div>
            <div className="text-[10px] font-semibold text-espresso-soft">Spot weird turns &amp; sudden sprints!</div>
          </div>
        </div>
      );

    case "ch-jail":
      return (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-terracotta-500/40 bg-terracotta-100/70 p-3 text-left">
          <div>
            <div className="text-xs font-black text-terracotta-700">5 Shared Strikes · Locked Jail Cell</div>
            <div className="text-[10.5px] font-semibold text-espresso-soft">
              Real Hiders warp straight to Jail (Watch Cam inside). Wrong NPC grabs cost 1 Strike!
            </div>
          </div>
        </div>
      );

    case "ch-venues":
      return (
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-oat-300 bg-oat-100 p-2.5 text-left text-[10.5px] font-extrabold text-espresso">
          <div className="rounded-xl bg-white px-2.5 py-1.5 shadow-sm">Grand Bistro &amp; Patio</div>
          <div className="rounded-xl bg-white px-2.5 py-1.5 shadow-sm">Sunlit Library</div>
          <div className="rounded-xl bg-white px-2.5 py-1.5 shadow-sm">Night Market Plaza</div>
          <div className="rounded-xl bg-white px-2.5 py-1.5 shadow-sm">Botanical Art Gallery</div>
        </div>
      );

    /* ========================= NIGHT TRIAL ========================= */
    case "nt-roles":
    case "nt-night":
    case "nt-casebook":
    case "nt-trial":
      return <TrialLesson step={["nt-roles", "nt-night", "nt-casebook", "nt-trial"].indexOf(visualId) + 1} />;
  }
}

/**
 * Interactive Pre-Match Step-by-Step Quick Tutorial Stepper.
 * Lets players interactively step through all 6 core features of any game
 * right from the Wardrobe, Cashier Rulebook, Table Lobby, or /games page.
 */
export function QuickTutorialStepper({
  gameSlug,
  onComplete,
}: QuickTutorialStepperProps) {
  const tour = useMemo(() => getGameQuickTour(gameSlug), [gameSlug]);
  const [stepIdx, setStepIdx] = useState(0);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    setStepIdx(0);
    setCompleted(false);
  }, [gameSlug]);

  const step = tour.steps[stepIdx] ?? tour.steps[0]!;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === tour.steps.length - 1;

  const handleNext = () => {
    if (!isLast) {
      setStepIdx((i) => i + 1);
    } else {
      markQuickTourCompleted(gameSlug);
      setCompleted(true);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Progress Header & Clickable Step Pills */}
      <div className="rounded-2xl border border-oat-300 bg-white px-3.5 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2.5 py-0.5 text-[11px] font-extrabold text-sage-700">
              <Compass className="h-3.5 w-3.5" />
              Interactive Quick Tour (~{tour.estimatedSec}s)
            </span>
            <span className="text-xs font-bold text-espresso-muted">
              Step {stepIdx + 1} of {tour.steps.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {tour.steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setStepIdx(idx);
                  setCompleted(false);
                }}
                title={`${idx + 1}. ${s.title}`}
                aria-current={idx === stepIdx ? "step" : undefined}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-extrabold transition ${
                  idx === stepIdx
                    ? "bg-sage-500 text-white shadow-sm ring-2 ring-sage-300"
                    : idx < stepIdx || completed
                      ? "bg-amberwarm-100 text-amberwarm-600 hover:bg-amberwarm-400 hover:text-espresso"
                      : "bg-oat-200 text-espresso-muted hover:bg-oat-300"
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </div>

        {/* Continuous Progress Bar */}
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-oat-200">
          <div
            style={{
              width: `${completed ? 100 : ((stepIdx + 1) / tour.steps.length) * 100}%`,
            }}
            className="h-full rounded-full bg-gradient-to-r from-sage-500 to-amberwarm-400 transition-all duration-300"
          />
        </div>
      </div>

      {/* Main Active Step Card */}
      <div className="rounded-3xl border-2 border-oat-300 bg-white p-3.5 shadow-sm sm:p-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-oat-200 bg-oat-50 shadow-sm">
            <GameIcon name={step.icon} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider ${accentBadgeClasses(step.accent)}`}
            >
              {step.badge}
            </span>
            <h3 className="font-display text-base font-bold text-espresso sm:text-lg">
              {step.title}
            </h3>
          </div>
        </div>

        <p className="mt-2 text-xs font-medium leading-relaxed text-espresso-soft sm:text-[13px]">
          {renderBoldText(step.summary)}
        </p>

        {/* Interactive Hands-On Visual Playground */}
        <div className="mt-2.5">
          <StepInteractiveStage key={step.visualId} visualId={step.visualId} />
        </div>

        {/* Core Features Breakdown */}
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          {step.features.map((feat) => (
            <div
              key={feat.label}
              className="rounded-xl border border-oat-200 bg-oat-50 px-3 py-2 text-xs leading-snug text-espresso-soft"
            >
              <div className="font-extrabold text-espresso">{feat.label}</div>
              <p className="mt-0.5">{feat.detail}</p>
            </div>
          ))}
        </div>

        {/* Pro Tip Strip */}
        <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-amberwarm-100/80 px-3 py-2 text-xs font-semibold text-espresso">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amberwarm-600" />
          <span>{step.tryItHint}</span>
        </div>

        {/* Stepper Footer Controls */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-oat-200 pt-2.5">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => {
              setStepIdx((i) => Math.max(0, i - 1));
              setCompleted(false);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-oat-200 px-3.5 py-1.5 text-xs font-bold text-espresso transition hover:bg-oat-300 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>

          {completed ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sage-100 px-3 py-1 text-xs font-extrabold text-sage-700">
                <CheckCircle2 className="h-4 w-4" /> Ready to play {tour.title}!
              </span>
              {onComplete && (
                <button
                  type="button"
                  onClick={onComplete}
                  className="rounded-xl bg-sage-500 px-4 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-sage-700"
                >
                  Done
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              className={`inline-flex items-center gap-1 rounded-xl px-4 py-1.5 text-xs font-extrabold text-white shadow-sm transition ${
                isLast
                  ? "bg-sage-500 hover:bg-sage-700"
                  : "bg-espresso hover:bg-espresso-soft"
              }`}
            >
              {isLast ? (
                <>
                  <CheckCircle2 className="h-4 w-4" /> Finish Quick Tour
                </>
              ) : (
                <>
                  Next Step <ChevronRight className="h-4 w-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
