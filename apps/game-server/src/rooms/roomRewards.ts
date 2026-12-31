import type { Client } from "colyseus";
import { getGameDisplayName, type MatchRewardsSummaryDTO } from "@tablefolk/shared";
import {
  evaluateAndGrantMatchAchievements,
  type MatchAchievementFeats,
} from "../services/achievements.js";
import { awardMatchBeans } from "../services/economy.js";
import { notifyCafeUserRewards } from "../services/roomRegistry.js";

export type { MatchAchievementFeats };

export interface MatchBeanPlayerResult {
  userId: string;
  isWinner: boolean;
  score?: number;
}

export interface DistributeMatchBeansParams {
  sessionId: string;
  gameSlug: string;
  cafeRoomId?: string;
  isTutorial: boolean;
  matchStartedAt: number;
  players: readonly MatchBeanPlayerResult[];
  botUserIds: ReadonlySet<string>;
  userIdToClient: ReadonlyMap<string, Client>;
  /** Optional server-verified game-specific feats keyed by userId. */
  matchFeatsByUser?: Readonly<Record<string, MatchAchievementFeats>>;
}

/**
 * Awards free earnable Café Beans AND evaluates/grants Achievements & milestone
 * rewards for every eligible registered human player after a completed non-tutorial
 * match. Pushes real-time reward summaries to both the game room socket and the
 * player's live Café socket so MatchResults and the Café HUD update immediately.
 */
export async function distributeMatchBeans(
  params: DistributeMatchBeansParams
): Promise<void> {
  const {
    sessionId,
    gameSlug,
    cafeRoomId,
    isTutorial,
    matchStartedAt,
    players,
    botUserIds,
    userIdToClient,
    matchFeatsByUser,
  } = params;

  const durationSec = Math.max(0, Math.round((Date.now() - matchStartedAt) / 1000));
  const playerCount = players.length;
  const gameTitle = getGameDisplayName(gameSlug);

  for (const player of players) {
    if (!player.userId || botUserIds.has(player.userId) || player.userId.startsWith("bot_")) {
      continue;
    }
    try {
      const award = await awardMatchBeans({
        userId: player.userId,
        gameSlug,
        isWinner: Boolean(player.isWinner),
        isTutorial,
        durationSec,
        playerCount,
        sessionId,
      });

      const mergedFeats: MatchAchievementFeats = {
        score: player.score,
        isWinner: Boolean(player.isWinner),
        ...(matchFeatsByUser?.[player.userId] ?? {}),
      };

      const achResult = await evaluateAndGrantMatchAchievements({
        userId: player.userId,
        gameSlug,
        sessionId,
        isTutorial,
        durationSec,
        playerCount,
        feats: mergedFeats,
      });

      const finalBalance = achResult.newBalance ?? award.newBalance;
      const summary: MatchRewardsSummaryDTO = {
        sessionId,
        gameSlug,
        gameTitle,
        isWinner: Boolean(player.isWinner),
        beansEarned: award.beansEarned,
        newBalance: finalBalance,
        dailyEarnedBeans: award.dailyEarnedBeans,
        dailyCap: award.dailyCap,
        beansReason: award.reason,
        achievementsUnlocked: achResult.unlocked,
        totalAchievementBeans: achResult.totalAchievementBeans,
        timestamp: Date.now(),
      };

      const shouldNotify =
        award.beansEarned > 0 ||
        achResult.unlocked.length > 0 ||
        award.reason === "daily_cap_reached" ||
        award.reason === "guest_account";

      if (shouldNotify) {
        const client = userIdToClient.get(player.userId);
        if (client) {
          client.send("game.beansAwarded", {
            beansEarned: award.beansEarned,
            newBalance: finalBalance,
            dailyEarnedBeans: award.dailyEarnedBeans,
            dailyCap: award.dailyCap,
            reason: award.reason,
            isWinner: Boolean(player.isWinner),
            gameSlug,
            achievementsUnlocked: achResult.unlocked,
            totalAchievementBeans: achResult.totalAchievementBeans,
          });
          client.send("game.matchRewards", summary);
        }
        notifyCafeUserRewards(cafeRoomId, player.userId, summary);
      }
    } catch (err) {
      console.error(`[roomRewards] Failed to award match rewards for ${gameSlug}:`, err);
    }
  }
}
