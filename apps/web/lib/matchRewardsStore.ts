import type { MatchRewardsSummaryDTO } from "@tablefolk/shared";

type Listener = () => void;

let latestRewards: MatchRewardsSummaryDTO | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const fn of listeners) {
    fn();
  }
}

export const matchRewardsStore = {
  getSnapshot(): MatchRewardsSummaryDTO | null {
    return latestRewards;
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  setLatest(summary: MatchRewardsSummaryDTO) {
    latestRewards = summary;
    emit();
  },
  clear() {
    if (latestRewards === null) return;
    latestRewards = null;
    emit();
  },
};
