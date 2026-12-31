import crypto from "node:crypto";
import {
  executeRawQuery,
  withRawTransaction,
  type RawQueryFn,
} from "@tablefolk/db";
import {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENT_CATALOG,
  DUPLICATE_COSMETIC_REFUND_BEANS,
  MIN_MATCH_DURATION_FOR_BEANS_SEC,
  getAchievementGameTitle,
  getCosmeticById,
  type AchievementDefinition,
  type PlayerAchievementItemDTO,
  type PlayerAchievementsSummaryDTO,
  type UnlockedAchievementNoticeDTO,
} from "@tablefolk/shared";
import { ensureWalletTx, type RawWalletRow } from "./economy.js";

export interface MatchAchievementFeats {
  score?: number;
  isWinner?: boolean;
  // Gold Mole (treasure-trails)
  clutchPlay?: boolean;
  // Tile Town (hearthvale)
  completedFeatures?: number;
  // Mask Swap (velvet-masque)
  bluffsWon?: number;
  finesPaid?: number;
  // Gem Craft (sunstone-guild)
  patronsCount?: number;
  prestige?: number;
  // Hex Island (harborreach)
  hasLongestRoad?: boolean;
  hasLargestWatch?: boolean;
  // Wonder Draft (dawnspire)
  wonderStagesBuilt?: number;
  // Spy Vote (lantern-watch)
  loyalWins?: number;
  shadowWins?: number;
  faction?: string;
  assassinationSuccess?: boolean;
  // Rent King (grand-promenade)
  totalRentCollected?: number;
  winReason?: string | null;
  // Deal Steal (gilded-deeds)
  bankTotal?: number;
  // Draw Chain (sketch-relay)
  hasAward?: boolean;
  reactionsReceived?: number;
  totalStrokesDrawn?: number;
  // Chef Pass (bistro-pass)
  bistroOutcome?: string | null;
  michelinStars?: number;
  // Cook Rush (skillet-rush)
  skilletWinnerTeam?: string | null;
  coopStars?: number;
  dishesServed?: number;
  // Crowd Hunt (crowd-hunt)
  captures?: number;
  falseArrests?: number;
  escapes?: number;
  timesJailed?: number;
  // Night Trial (night-trial)
  cluesFound?: number;
  savesMade?: number;
  eliminationsCaused?: number;
  correctAccusations?: number;
  tricksterExiled?: boolean;
  roleLabel?: string;
}

interface RawMatchRow extends Record<string, unknown> {
  game_slug: string;
  score: number | string;
  is_winner: boolean;
}

interface RawUnlockedRow extends Record<string, unknown> {
  achievement_id: string;
  beans_awarded: number | string;
  cosmetic_awarded: string | null;
  unlocked_at: Date | string;
}

interface RawUserGuestRow extends Record<string, unknown> {
  id: string;
  is_guest: boolean;
}

export interface CareerStatsSnapshot {
  gamesPlayed: number;
  wins: number;
  bestWinStreak: number;
  currentWinStreak: number;
  distinctGamesPlayed: number;
  distinctGamesWon: number;
  playsByGame: Map<string, number>;
  winsByGame: Map<string, number>;
  bestScoreByGame: Map<string, number>;
  bestWinScoreByGame: Map<string, number>;
}

const GAME_WIN_ACHIEVEMENT_BY_SLUG: Readonly<Record<string, string>> = {
  "treasure-trails": "tt_win",
  hearthvale: "hv_win",
  "velvet-masque": "vm_win",
  "sunstone-guild": "sg_win",
  harborreach: "hr_win",
  dawnspire: "ds_win",
  "lantern-watch": "lw_win",
  "grand-promenade": "gp_win",
  "gilded-deeds": "gd_win",
  "chroma-flip": "cf_win",
  "sketch-relay": "sr_play",
  "bistro-pass": "bp_win",
  "skillet-rush": "sk_win",
  "crowd-hunt": "ch_win",
  "night-trial": "nt_win",
};

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.length > 0) {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

export function computeCareerStatsFromHistory(
  rows: ReadonlyArray<{ gameSlug: string; score: number; isWinner: boolean }>
): CareerStatsSnapshot {
  let gamesPlayed = 0;
  let wins = 0;
  let runningStreak = 0;
  let bestWinStreak = 0;

  const playsByGame = new Map<string, number>();
  const winsByGame = new Map<string, number>();
  const bestScoreByGame = new Map<string, number>();
  const bestWinScoreByGame = new Map<string, number>();

  for (const row of rows) {
    const slug = row.gameSlug;
    const score = Number(row.score) || 0;
    const isWinner = Boolean(row.isWinner);

    gamesPlayed += 1;
    playsByGame.set(slug, (playsByGame.get(slug) ?? 0) + 1);

    const prevBest = bestScoreByGame.get(slug);
    if (prevBest === undefined || score > prevBest) {
      bestScoreByGame.set(slug, score);
    }

    if (isWinner) {
      wins += 1;
      runningStreak += 1;
      if (runningStreak > bestWinStreak) {
        bestWinStreak = runningStreak;
      }
      winsByGame.set(slug, (winsByGame.get(slug) ?? 0) + 1);
      const prevWinBest = bestWinScoreByGame.get(slug);
      if (prevWinBest === undefined || score > prevWinBest) {
        bestWinScoreByGame.set(slug, score);
      }
    } else {
      runningStreak = 0;
    }
  }

  return {
    gamesPlayed,
    wins,
    bestWinStreak,
    currentWinStreak: runningStreak,
    distinctGamesPlayed: playsByGame.size,
    distinctGamesWon: winsByGame.size,
    playsByGame,
    winsByGame,
    bestScoreByGame,
    bestWinScoreByGame,
  };
}

/**
 * Pure server-side rule evaluator: determines every achievement ID earned
 * from lifetime career stats plus optional current-match game-specific feats.
 */
export function evaluateEligibleAchievementIds(
  career: CareerStatsSnapshot,
  match?: { gameSlug: string; feats?: MatchAchievementFeats }
): string[] {
  const earned = new Set<string>();

  // 1. Café Career Milestones (8)
  if (career.gamesPlayed >= 1) earned.add("cafe_first_match");
  if (career.wins >= 1) earned.add("cafe_first_win");
  if (career.gamesPlayed >= 10) earned.add("cafe_regular_10");
  if (career.gamesPlayed >= 50) earned.add("cafe_veteran_50");
  if (career.bestWinStreak >= 3) earned.add("cafe_hot_streak");
  if (career.bestWinStreak >= 5) earned.add("cafe_unstoppable");
  if (career.distinctGamesPlayed >= 5) earned.add("cafe_sampler_5");
  if (career.distinctGamesWon >= 10) earned.add("cafe_grand_tour");

  // 2. Per-Game Victory / Completion Trophies (from lifetime history)
  for (const [slug, achId] of Object.entries(GAME_WIN_ACHIEVEMENT_BY_SLUG)) {
    if ((career.winsByGame.get(slug) ?? 0) >= 1) {
      earned.add(achId);
    }
  }

  // 3. Score-derivable signature feats (also support retroactive backfill!)
  if ((career.bestWinScoreByGame.get("treasure-trails") ?? -1) >= 5) {
    earned.add("tt_clutch_vault");
  }
  if ((career.bestScoreByGame.get("hearthvale") ?? -1) >= 60) {
    earned.add("hv_grand_architect");
  }
  if ((career.bestScoreByGame.get("sunstone-guild") ?? -1) >= 18) {
    earned.add("sg_royal_patron");
  }
  if ((career.bestWinScoreByGame.get("chroma-flip") ?? -1) >= 100) {
    earned.add("cf_big_finish");
  }

  // 4. Current-match server-verified feats across all 14 games
  if (match && match.feats) {
    const f = match.feats;
    const isWin = Boolean(f.isWinner);
    const score = Number(f.score ?? 0);

    switch (match.gameSlug) {
      case "treasure-trails":
        if (isWin) earned.add("tt_win");
        if (f.clutchPlay || (isWin && score >= 5)) {
          earned.add("tt_clutch_vault");
        }
        break;

      case "hearthvale":
        if (isWin) earned.add("hv_win");
        if ((f.completedFeatures ?? 0) >= 5 || score >= 60) {
          earned.add("hv_grand_architect");
        }
        break;

      case "velvet-masque":
        if (isWin) earned.add("vm_win");
        if (isWin && ((f.bluffsWon ?? 0) >= 2 || f.finesPaid === 0)) {
          earned.add("vm_master_bluffer");
        }
        break;

      case "sunstone-guild":
        if (isWin) earned.add("sg_win");
        if ((f.patronsCount ?? 0) >= 2 || (f.prestige ?? score) >= 18) {
          earned.add("sg_royal_patron");
        }
        break;

      case "harborreach":
        if (isWin) earned.add("hr_win");
        if (isWin && (Boolean(f.hasLongestRoad) || Boolean(f.hasLargestWatch))) {
          earned.add("hr_trade_baron");
        }
        break;

      case "dawnspire":
        if (isWin) earned.add("ds_win");
        if ((f.wonderStagesBuilt ?? 0) >= 3 && score >= 55) {
          earned.add("ds_full_wonder");
        }
        break;

      case "lantern-watch":
        if (isWin) earned.add("lw_win");
        if (
          isWin &&
          ((f.loyalWins === 3 && f.shadowWins === 0) ||
            (f.shadowWins === 3 && f.loyalWins === 0) ||
            (f.faction === "shadow" && f.assassinationSuccess === true))
        ) {
          earned.add("lw_perfect_sweep");
        }
        break;

      case "grand-promenade":
        if (isWin) earned.add("gp_win");
        if ((f.totalRentCollected ?? 0) >= 1200 || (isWin && f.winReason === "LAST_TYCOON")) {
          earned.add("gp_rent_empire");
        }
        break;

      case "gilded-deeds":
        if (isWin) earned.add("gd_win");
        if (isWin && (f.bankTotal ?? 0) >= 15) {
          earned.add("gd_vault_mogul");
        }
        break;

      case "chroma-flip":
        if (isWin) earned.add("cf_win");
        if (isWin && score >= 100) {
          earned.add("cf_big_finish");
        }
        break;

      case "sketch-relay":
        if (isWin || Boolean(f.hasAward)) earned.add("sr_play");
        if ((f.reactionsReceived ?? 0) >= 5 || (f.totalStrokesDrawn ?? 0) >= 40) {
          earned.add("sr_crowd_favorite");
        }
        break;

      case "bistro-pass":
        if (isWin || f.bistroOutcome === "victory") earned.add("bp_win");
        if (f.bistroOutcome === "victory" && (f.michelinStars ?? 0) >= 3) {
          earned.add("bp_three_stars");
        }
        break;

      case "skillet-rush":
        if (isWin) earned.add("sk_win");
        if (
          (f.skilletWinnerTeam === "coop" && (f.coopStars ?? 0) >= 3) ||
          (isWin && (f.dishesServed ?? 0) >= 6)
        ) {
          earned.add("sk_three_stars");
        }
        break;

      case "crowd-hunt":
        if (isWin) earned.add("ch_win");
        if (
          ((f.captures ?? 0) >= 3 && (f.falseArrests ?? 0) === 0) ||
          ((f.escapes ?? 0) >= 2 && (f.timesJailed ?? 0) === 0)
        ) {
          earned.add("ch_eagle_eye");
        }
        break;

      case "night-trial":
        if (isWin) earned.add("nt_win");
        if (
          isWin &&
          ((f.cluesFound ?? 0) >= 2 ||
            (f.savesMade ?? 0) >= 1 ||
            (f.eliminationsCaused ?? 0) >= 2 ||
            (f.correctAccusations ?? 0) >= 2 ||
            Boolean(f.tricksterExiled))
        ) {
          earned.add("nt_master_sleuth");
        }
        break;
    }
  }

  return Array.from(earned);
}

function computeProgressForAchievement(
  def: AchievementDefinition,
  career: CareerStatsSnapshot,
  unlocked: boolean
): number {
  if (unlocked) return def.targetValue;
  switch (def.id) {
    case "cafe_first_match":
    case "cafe_regular_10":
    case "cafe_veteran_50":
      return Math.min(def.targetValue, career.gamesPlayed);
    case "cafe_first_win":
      return Math.min(def.targetValue, career.wins);
    case "cafe_hot_streak":
    case "cafe_unstoppable":
      return Math.min(def.targetValue, career.bestWinStreak);
    case "cafe_sampler_5":
      return Math.min(def.targetValue, career.distinctGamesPlayed);
    case "cafe_grand_tour":
      return Math.min(def.targetValue, career.distinctGamesWon);
    default:
      if (def.gameSlug && GAME_WIN_ACHIEVEMENT_BY_SLUG[def.gameSlug] === def.id) {
        return Math.min(1, career.winsByGame.get(def.gameSlug) ?? 0);
      }
      return 0;
  }
}

async function loadCareerStats(
  userId: string,
  query: RawQueryFn = executeRawQuery
): Promise<CareerStatsSnapshot> {
  const rows = await query<RawMatchRow>(
    `
    SELECT gs.game_slug, gp.score, gp.is_winner
    FROM game_players gp
    JOIN game_sessions gs ON gs.id = gp.session_id
    WHERE gp.user_id = $1
      AND gs.status IN ('FINISHED', 'COMPLETED')
      AND COALESCE(LOWER(gs.config_json->>'isTutorial'), 'false') <> 'true'
      AND COALESCE(LOWER(gs.config_json->>'tutorialMode'), 'false') <> 'true'
      AND gs.table_id NOT LIKE 'tutorial_%'
    ORDER BY COALESCE(gs.ended_at, gs.started_at) ASC, gs.id ASC
    `,
    [userId]
  );

  return computeCareerStatsFromHistory(
    rows.map((r) => ({
      gameSlug: r.game_slug,
      score: Number(r.score) || 0,
      isWinner: Boolean(r.is_winner),
    }))
  );
}

/**
 * Atomically grants any newly earned achievements for a registered user,
 * crediting Café Beans (outside the daily match cap) and unlocking any linked
 * reward cosmetics (or awarding bonus Café Beans if already owned).
 */
async function grantCandidateAchievements(
  userId: string,
  candidateIds: readonly string[],
  metaContext: Record<string, unknown> = {}
): Promise<{
  unlocked: UnlockedAchievementNoticeDTO[];
  newBalance: number | null;
  totalAchievementBeans: number;
}> {
  const validIds = candidateIds.filter((id) => ACHIEVEMENT_BY_ID.has(id));
  if (validIds.length === 0) {
    return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
  }

  return withRawTransaction(async (query) => {
    const userRows = await query<RawUserGuestRow>(
      `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    const user = userRows[0];
    if (!user || user.is_guest) {
      return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
    }

    // Filter out already-unlocked achievements quickly before locking wallet
    const existingRows = await query<{ achievement_id: string }>(
      `SELECT achievement_id FROM user_achievements WHERE user_id = $1`,
      [userId]
    );
    const alreadyUnlocked = new Set(existingRows.map((r) => r.achievement_id));
    const toGrant = validIds.filter((id) => !alreadyUnlocked.has(id));
    if (toGrant.length === 0) {
      return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
    }

    await ensureWalletTx(query, userId);
    const lockedWallet = await query<RawWalletRow>(
      `SELECT * FROM user_wallets WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );
    let currentBeans = Number(lockedWallet[0]?.beans ?? 0);

    const unlocked: UnlockedAchievementNoticeDTO[] = [];
    let totalAchievementBeans = 0;

    for (const achId of toGrant) {
      const def = ACHIEVEMENT_BY_ID.get(achId);
      if (!def) continue;

      const rowId = `ach_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const inserted = await query<{ id: string }>(
        `
        INSERT INTO user_achievements (
          id, user_id, achievement_id, beans_awarded, cosmetic_awarded, meta_json, unlocked_at
        )
        VALUES ($1, $2, $3, $4, NULL, $5::jsonb, NOW())
        ON CONFLICT (user_id, achievement_id) DO NOTHING
        RETURNING id
        `,
        [rowId, userId, def.id, def.rewardBeans, JSON.stringify(metaContext)]
      );

      // Idempotent guard under concurrent requests
      if (inserted.length === 0) continue;

      let beansToGrant = def.rewardBeans;
      let cosmeticAwardedId: string | null = null;
      let cosmeticAwardedName: string | null = null;
      let duplicateCosmeticRefunded = false;

      if (def.rewardCosmeticId) {
        const cosmetic = getCosmeticById(def.rewardCosmeticId);
        if (cosmetic) {
          const ucId = `uc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
          const grantedCosmetic = await query<{ id: string }>(
            `
            INSERT INTO user_cosmetics (id, user_id, item_id, source, acquired_at)
            VALUES ($1, $2, $3, 'achievement', NOW())
            ON CONFLICT (user_id, item_id) DO NOTHING
            RETURNING id
            `,
            [ucId, userId, cosmetic.id]
          );

          if (grantedCosmetic.length > 0) {
            cosmeticAwardedId = cosmetic.id;
            cosmeticAwardedName = cosmetic.name;
          } else {
            // Already owned from Boutique or gift -> bonus Café Beans instead!
            beansToGrant += DUPLICATE_COSMETIC_REFUND_BEANS;
            duplicateCosmeticRefunded = true;
          }
        }
      }

      if (beansToGrant !== def.rewardBeans || cosmeticAwardedId) {
        await query(
          `
          UPDATE user_achievements
          SET beans_awarded = $1, cosmetic_awarded = $2
          WHERE user_id = $3 AND achievement_id = $4
          `,
          [beansToGrant, cosmeticAwardedId, userId, def.id]
        );
      }

      if (beansToGrant > 0) {
        const updatedWallet = await query<RawWalletRow>(
          `
          UPDATE user_wallets
          SET
            beans = beans + $1,
            lifetime_earned = lifetime_earned + $1,
            updated_at = NOW()
          WHERE user_id = $2
          RETURNING *
          `,
          [beansToGrant, userId]
        );
        currentBeans = Number(updatedWallet[0]?.beans ?? currentBeans + beansToGrant);
        totalAchievementBeans += beansToGrant;

        const ledgerId = `led_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
        await query(
          `
          INSERT INTO bean_ledger (id, user_id, delta, balance_after, reason, meta_json, created_at)
          VALUES ($1, $2, $3, $4, 'achievement_unlock', $5::jsonb, NOW())
          `,
          [
            ledgerId,
            userId,
            beansToGrant,
            currentBeans,
            JSON.stringify({
              achievementId: def.id,
              title: def.title,
              gameSlug: def.gameSlug,
              cosmeticAwardedId,
              duplicateCosmeticRefunded,
              ...metaContext,
            }),
          ]
        );
      }

      unlocked.push({
        id: def.id,
        title: def.title,
        description: def.description,
        icon: def.icon,
        tier: def.tier,
        gameSlug: def.gameSlug,
        gameTitle: getAchievementGameTitle(def.gameSlug),
        beansAwarded: beansToGrant,
        cosmeticAwardedId,
        cosmeticAwardedName,
        duplicateCosmeticRefunded,
      });
    }

    return {
      unlocked,
      newBalance: unlocked.length > 0 ? currentBeans : null,
      totalAchievementBeans,
    };
  });
}

export interface EvaluateMatchAchievementsParams {
  userId: string;
  gameSlug: string;
  sessionId: string;
  isTutorial: boolean;
  durationSec: number;
  playerCount: number;
  feats?: MatchAchievementFeats;
}

/**
 * Evaluates & atomically grants all newly unlocked achievements right after a
 * completed match (respecting the exact same anti-farm guards as match beans).
 */
export async function evaluateAndGrantMatchAchievements(
  params: EvaluateMatchAchievementsParams
): Promise<{
  unlocked: UnlockedAchievementNoticeDTO[];
  newBalance: number | null;
  totalAchievementBeans: number;
}> {
  const { userId, gameSlug, sessionId, isTutorial, durationSec, playerCount, feats } = params;

  if (!userId || userId.startsWith("bot_") || userId.startsWith("tv_")) {
    return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
  }
  if (isTutorial) {
    return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
  }
  if (!Number.isFinite(durationSec) || durationSec < MIN_MATCH_DURATION_FOR_BEANS_SEC) {
    return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
  }
  if (!Number.isFinite(playerCount) || playerCount < 2) {
    return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
  }

  const career = await loadCareerStats(userId);
  const eligibleIds = evaluateEligibleAchievementIds(career, { gameSlug, feats });
  if (eligibleIds.length === 0) {
    return { unlocked: [], newBalance: null, totalAchievementBeans: 0 };
  }

  return grantCandidateAchievements(userId, eligibleIds, {
    sessionId,
    gameSlug,
  });
}

/**
 * Returns a player's full 36-achievement trophy case with live progress.
 * When `syncRetroactive` is true (default for own profile fetch), registered
 * players automatically receive any retroactive career/per-game-win unlocks!
 */
export async function getPlayerAchievements(
  userId: string,
  options: { syncRetroactive?: boolean } = {}
): Promise<PlayerAchievementsSummaryDTO> {
  const userRows = await executeRawQuery<RawUserGuestRow>(
    `SELECT id, is_guest FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const user = userRows[0];
  const isGuest = !user || Boolean(user.is_guest);

  if (isGuest) {
    const achievements: PlayerAchievementItemDTO[] = ACHIEVEMENT_CATALOG.map((def) => ({
      ...def,
      gameTitle: getAchievementGameTitle(def.gameSlug),
      unlocked: false,
      unlockedAt: null,
      progress: 0,
      beansAwarded: 0,
      cosmeticAwarded: null,
    }));
    return {
      userId,
      isGuest: true,
      unlockedCount: 0,
      totalCount: ACHIEVEMENT_CATALOG.length,
      totalBeansEarned: 0,
      newlyUnlockedIds: [],
      achievements,
    };
  }

  const career = await loadCareerStats(userId);
  let newlyUnlockedIds: string[] = [];

  if (options.syncRetroactive) {
    const eligible = evaluateEligibleAchievementIds(career);
    if (eligible.length > 0) {
      const granted = await grantCandidateAchievements(userId, eligible, {
        retroactive: true,
      });
      newlyUnlockedIds = granted.unlocked.map((u) => u.id);
    }
  }

  const unlockedRows = await executeRawQuery<RawUnlockedRow>(
    `
    SELECT achievement_id, beans_awarded, cosmetic_awarded, unlocked_at
    FROM user_achievements
    WHERE user_id = $1
    `,
    [userId]
  );

  const unlockedById = new Map<string, RawUnlockedRow>();
  let totalBeansEarned = 0;
  for (const row of unlockedRows) {
    if (!ACHIEVEMENT_BY_ID.has(row.achievement_id)) continue;
    unlockedById.set(row.achievement_id, row);
    totalBeansEarned += Number(row.beans_awarded) || 0;
  }

  const achievements: PlayerAchievementItemDTO[] = ACHIEVEMENT_CATALOG.map((def) => {
    const rec = unlockedById.get(def.id);
    const unlocked = Boolean(rec);
    return {
      ...def,
      gameTitle: getAchievementGameTitle(def.gameSlug),
      unlocked,
      unlockedAt: rec ? toIsoString(rec.unlocked_at) : null,
      progress: computeProgressForAchievement(def, career, unlocked),
      beansAwarded: rec ? Number(rec.beans_awarded) || def.rewardBeans : 0,
      cosmeticAwarded: rec?.cosmetic_awarded ?? null,
    };
  });

  return {
    userId,
    isGuest: false,
    unlockedCount: unlockedById.size,
    totalCount: ACHIEVEMENT_CATALOG.length,
    totalBeansEarned,
    newlyUnlockedIds,
    achievements,
  };
}
