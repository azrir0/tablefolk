"use client";

import React, { useState, useSyncExternalStore, type ReactNode } from "react";
import { Crown, Eye, LogOut, RotateCcw, Trophy } from "lucide-react";
import { VoiceChatDock } from "./VoiceChatDock";
import { Dialog } from "./Dialog";
import { GAME_STAMPS } from "@tablefolk/shared";
import { GameStamp } from "./GameStamp";
import { MatchRewards } from "./AchievementRewards";
import { matchRewardsStore } from "@/lib/matchRewardsStore";
import type { SupportedGameSlug } from "@/lib/gameTutorials";

interface ScoreLine {
  id: string;
  name: string;
  winner: boolean;
  score?: string;
  detail?: ReactNode;
  breakdown?: Record<string, number>;
}

interface MatchResultsProps {
  slug: SupportedGameSlug;
  title: string;
  summary?: string | null;
  rows: ScoreLine[];
  myUserId: string;
  isSpectator: boolean;
  votes: string[];
  needed: number;
  onRematch: () => void;
  onNewKitchen?: () => void;
  onExit: () => void;
  onInspect?: () => void;
  inspectLabel?: string;
  nextRound?: { number: number; start: () => void };
}

export function MatchResults({
  slug, title, summary, rows, myUserId, isSpectator, votes, needed, onRematch, onNewKitchen, onExit,
  inspectLabel = "View board", onInspect, nextRound,
}: MatchResultsProps) {
  const [reviewing, setReviewing] = useState(false);
  const latestRewards = useSyncExternalStore(
    matchRewardsStore.subscribe,
    matchRewardsStore.getSnapshot,
    () => null
  );
  const rewards =
    !isSpectator &&
    !nextRound &&
    latestRewards &&
    latestRewards.gameSlug === slug &&
    Date.now() - latestRewards.timestamp < 120_000
      ? latestRewards
      : null;
  const voted = votes.includes(myUserId);
  const review = onInspect ?? (() => setReviewing(true));
  if (reviewing) {
    return (
      <button type="button" className="return-results" onClick={() => setReviewing(false)}>
        <Trophy /> Show results
      </button>
    );
  }

  return (
    <Dialog label="Match results" className="match-dialog" onClose={review}>
      <section className="match-results" data-game={slug} style={{ "--accent": GAME_STAMPS[slug]?.ink } as React.CSSProperties}>
        <header>
          <GameStamp slug={slug} />
          <span>{nextRound ? `Round ${nextRound.number - 1}` : "Final results"}</span>
          <VoiceChatDock variant="results" />
          <button type="button" onClick={review}><Eye /> {inspectLabel}</button>
        </header>
        <div className="results-body" tabIndex={0} role="region" aria-label="Scores and player details">
          <h2>{title}</h2>
          {summary && <p>{summary}</p>}
          {rewards && <MatchRewards rewards={rewards} />}
          <ul>
            {rows.map(row => (
              <li key={row.id} data-winner={row.winner}>
                <div className="result-line">
                  <div>
                    <strong>
                      {row.winner && <Crown aria-label="Winner" />}
                      {row.name}{row.id === myUserId && <small> (you)</small>}
                    </strong>
                    {row.detail && <div className="result-details">{row.detail}</div>}
                  </div>
                  {row.score && <b>{row.score}</b>}
                </div>
                {row.breakdown && (
                  <details>
                    <summary>Score breakdown</summary>
                    <dl>{Object.entries(row.breakdown).map(([key, value]) => (
                      <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
                    ))}</dl>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </div>
        <footer>
          {isSpectator ? <span>Watching</span> : nextRound ? (
            <button type="button" className="primary-action" onClick={nextRound.start}>Start round {nextRound.number}</button>
          ) : (
            <button type="button" className="primary-action" onClick={onRematch} disabled={voted} aria-live="polite">
              <RotateCcw /> {voted ? "Waiting" : onNewKitchen ? "Same kitchen" : "Play again"}
              {votes.length > 0 && ` (${votes.length}/${Math.max(1, needed)})`}
            </button>
          )}
          {!isSpectator && onNewKitchen && (
            <button type="button" disabled={voted} onClick={onNewKitchen}>New kitchen</button>
          )}
          <button type="button" onClick={onExit}>Back to café</button>
        </footer>
      </section>
    </Dialog>
  );
}

export function LeaveMatchButton({
  active, practice, onLeave, children, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  active: boolean;
  practice: boolean;
  onLeave: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button {...props} aria-label="Leave game" onClick={() => active ? setConfirm(true) : onLeave()}>
        {children}
      </button>
      {confirm && active && (
        <Dialog label="Leave game" className="match-dialog" onClose={() => setConfirm(false)}>
          <section className="match-question">
            <h2>{practice ? "End practice?" : "Leave this match?"}</h2>
            <p>{practice ? "This will end your guided game." : "The game will continue while you’re away."}</p>
            <footer>
              <button type="button" className="primary-action" onClick={() => setConfirm(false)}>Keep playing</button>
              <button type="button" onClick={onLeave}><LogOut /> Leave</button>
            </footer>
          </section>
        </Dialog>
      )}
    </>
  );
}

export function ConnectionLost({ retry, leave }: { retry: () => void; leave: () => void }) {
  return (
    <Dialog label="Connection lost" className="match-dialog" onClose={retry}>
      <section className="match-question">
        <h2>Connection lost</h2>
        <p>The board has stopped updating. Rejoin to see the latest turn.</p>
        <footer>
          <button type="button" className="primary-action" onClick={retry}>Rejoin</button>
          <button type="button" onClick={leave}>Back to café</button>
        </footer>
      </section>
    </Dialog>
  );
}
