import type { PlayerAchievementItemDTO } from "@tablefolk/shared";

export function recentFirst(a: PlayerAchievementItemDTO, b: PlayerAchievementItemDTO) {
  return (Date.parse(b.unlockedAt ?? "") || 0) - (Date.parse(a.unlockedAt ?? "") || 0);
}

export function duplicateReward(name: string | undefined, bonus: number) {
  return `${name ? name + " already owned" : "Already owned"} · ${bonus} bonus Beans included`;
}
