"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Client as ColyseusClient, type Room } from "colyseus.js";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  EyeOff,
  FileText,
  Gamepad2,
  Gavel,
  Hand,
  KeyRound,
  LogOut,
  Maximize2,
  Moon,
  Shield,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  NIGHT_TRIAL_ROLES,
  type NightTrialAction,
  type NightTrialChatEntry,
  type NightTrialEvent,
  type NightTrialPublicState,
  type NightTrialPrivateState,
  type NightTrialPublicPlayer,
} from "@tablefolk/game-night-trial";
import type { GameResultSummary } from "@tablefolk/game-engine";
import { DEFAULT_AVATAR_CONFIG } from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import { phaseNames, phasePrompt, seatChoice } from "@/lib/nightTrial";
import { RoleSeal, SquareSky, deckRole } from "./NightTrialArt";
import {
  factionName,
  narration,
  panelIcons,
  privateChannel,
  TrialCasebook,
  TrialChat,
  TrialDeck,
  TrialDossier,
} from "./NightTrialPanels";
import { Dialog } from "./Dialog";
import type { TvOverlayModeProps } from "./TvControllerShell";
import { WS_BASE_URL, getStoredToken } from "@/lib/api";
import { bgmEngine } from "@/lib/bgm";
import { buildNightTrialGuide } from "@/lib/guidedTutorials";
import { NIGHT_TRIAL_PRELOAD_KEYS, soundEngine } from "@/lib/sound";
import { FullscreenToggleButton } from "./FullscreenControls";
import { GameStamp } from "./GameStamp";
import { GuidedTutorialCoach } from "./GuidedTutorialCoach";
import { ConnectionLost, LeaveMatchButton, MatchResults } from "./MatchPanels";
interface NightTrialOverlayProps extends TvOverlayModeProps {
  gameRoomId: string;
  myUserId: string;
  isSpectator?: boolean;
  tutorialMode?: boolean;
  onOpenTutorial?: () => void;
  onExitGame: (info?: { finished?: boolean; notice?: string }) => void;
}

interface ServerStatePayload {
  publicState: NightTrialPublicState;
  privateState: NightTrialPrivateState | null;
  results: GameResultSummary | null;
  phaseEndsAt: number;
  isSpectator: boolean;
  botUserIds: string[];
  botControlledUserIds: string[];
}

type Tab = keyof typeof panelIcons;
const tabs = Object.keys(panelIcons) as Tab[];

export function NightTrialOverlay(props: NightTrialOverlayProps) {
  const { gameRoomId, onExitGame } = props;
  const roomRef = useRef<Room | null>(null);
  const [state, setState] = useState<ServerStatePayload | null>(null);
  const [round, setRound] = useState(0);
  const [chat, setChat] = useState<NightTrialChatEntry[]>([]);
  const [rematch, setRematch] = useState({ votes: [] as string[], needed: 1 });
  const [connectionFailed, setConnectionFailed] = useState(false);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 3600);
    return () => clearTimeout(timer);
  }, [error]);

  // Connect to NightTrialRoom
  useEffect(() => {
    let active = true;
    setConnectionFailed(false);

    setChat([]);
    setError("");
    const token = getStoredToken();
    if (!token) {
      setConnectionFailed(true);
      return;
    }

    const client = new ColyseusClient(WS_BASE_URL);
    soundEngine.preload(NIGHT_TRIAL_PRELOAD_KEYS);
    const warmOnGesture = () => soundEngine.preload(NIGHT_TRIAL_PRELOAD_KEYS);
    window.addEventListener("pointerdown", warmOnGesture, { once: true, passive: true });
    client
      .joinById(gameRoomId, { token })
      .then((room) => {
        if (!active) {
          void room.leave();
          return;
        }
        roomRef.current = room;
        let finished = false;

        room.onMessage("game.state", (payload: ServerStatePayload) => {
          if (!active) return;
          if (finished && payload.publicState.phase !== "FINISHED") {
            setRound((n) => n + 1);
            setChat([]);
            setError("");
          }
          finished = payload.publicState.phase === "FINISHED";
          setState(payload);
        });

        room.onMessage("game.events", ({ events }: { events: NightTrialEvent[] }) => {
          for (const ev of events) {
            if (ev.type === "PHASE_CHANGED") {
              if (ev.phase === "ROLE_REVEAL") soundEngine.playCasebookOpen();
              else if (ev.phase === "NIGHT") soundEngine.playNightBell();
              else if (ev.phase === "DAWN_REVEAL") soundEngine.playDawnBell();
              else if (ev.phase === "VOTING") soundEngine.playVoteCast();
              else if (ev.phase === "JUDGEMENT") soundEngine.playGavel();
            } else if (ev.type === "DAWN_RESOLVED") {
              if (ev.eliminations.length > 0) soundEngine.playDeathToll(0.45);
              else soundEngine.playMissionSuccess();
            } else if (ev.type === "TRIAL_STARTED") {
              soundEngine.playTrialGavel();
            } else if (ev.type === "VERDICT_RESOLVED") {
              if (ev.outcome === "guilty") soundEngine.playGavel();
              else soundEngine.playMissionSuccess();
            } else if (ev.type === "MAYOR_REVEALED") {
              soundEngine.playMayorFanfare();
            } else if (ev.type === "PLAYER_EXILED") {
              if (ev.tricksterWon) soundEngine.playTricksterLaugh();
              else soundEngine.playDeathToll();
            } else if (ev.type === "GAME_FINISHED") {
              const won =
                props.tvMode || props.isSpectator || ev.winnerIds.includes(props.myUserId);
              if (won) soundEngine.playVictory();
              else soundEngine.playDefeat();
            }
          }
        });

        room.onMessage("game.chat", (entry: NightTrialChatEntry) => {
          if (active && (!props.tvMode || entry.channel === "square")) {
            setChat((prev) => [...prev.slice(-99), entry]);
            if (!entry.isSystem && entry.senderUserId !== props.myUserId) {
              soundEngine.playNightTrialChatPing(entry.channel);
            }
          }
        });
        room.onMessage("game.error", (err: { message?: string }) => {
          if (active && err?.message) setError(err.message);
        });
        room.onMessage("game.rematchUpdate", (value: typeof rematch) => {
          if (active) setRematch(value);
        });
        room.onLeave(() => {
          if (active) setConnectionFailed(true);
        });
      })
      .catch(() => {
        if (active) setConnectionFailed(true);
      });
    return () => {
      active = false;
      window.removeEventListener("pointerdown", warmOnGesture);
      const room = roomRef.current;
      roomRef.current = null;
      if (room) void room.leave();
    };
  }, [gameRoomId, reconnectNonce, props.tvMode, props.isSpectator, props.myUserId]);

  const send = useCallback((action: NightTrialAction) => roomRef.current?.send("game.action", action), []);
  if (connectionFailed)
    return (
      <ConnectionLost
        retry={() => {
          setState(null);
          setConnectionFailed(false);
          setReconnectNonce((n) => n + 1);
        }}
        leave={() => onExitGame()}
      />
    );
  if (!state)
    return (
      <div className="nt-loading" role="status">
        <GameStamp slug="night-trial" /> Lighting the Square…
      </div>
    );

  return (
    <TrialTable
      key={round}
      {...props}
      state={state}
      chat={chat}
      error={error}
      rematch={rematch}
      send={send}
      message={(type, payload) => roomRef.current?.send(type, payload)}
    />
  );
}

interface TableProps extends NightTrialOverlayProps {
  state: ServerStatePayload;
  chat: NightTrialChatEntry[];
  error: string;
  rematch: { votes: string[]; needed: number };
  send: (action: NightTrialAction) => void;
  message: (type: string, payload?: unknown) => void;
}

function TrialTable({
  state,
  chat,
  error,
  rematch,
  send,
  message,
  myUserId,
  controllerMode = false,
  tvMode = false,
  isSpectator = false,
  tutorialMode = false,
  onToggleControllerMode,
  onOpenTutorial,
  onExitGame,
}: TableProps) {
  const { publicState: board, results, phaseEndsAt } = state;
  const { phase, activeTrial: trial } = board;
  const spectator = tvMode || isSpectator || state.isSpectator;
  const [hidden, setHidden] = useState(controllerMode);
  const [tab, setTab] = useState<Tab>("square");
  const [sound, setSound] = useState(() => !soundEngine.isMuted());
  const [seconds, setSeconds] = useState(0);
  const [showRole, setShowRole] = useState(false);
  const [record, setRecord] = useState<NightTrialPublicPlayer | null>(null);
  const [revealMayor, setRevealMayor] = useState(false);
  const [detaining, setDetaining] = useState(false);
  const [mode, setMode] = useState<"frame" | "hush" | null>(null);
  const [seen, setSeen] = useState("");
  const finished = phase === "FINISHED";
  const night = phase === "NIGHT" || phase === "ROLE_REVEAL";
  const mine = !spectator && state.privateState?.userId === myUserId ? state.privateState : null;
  const masked = !!mine && hidden && !finished;
  const me = masked ? null : mine;
  const role = me && NIGHT_TRIAL_ROLES[me.role];
  const hush = (mode ?? me?.nightSubAction) === "hush";
  const speech = phase === "TRIAL_DEFENSE" || phase === "LAST_WORDS";
  const accused = trial?.accusedId === myUserId;
  const ready = me?.alive && !finished && phase !== "VOTING" && phase !== "JUDGEMENT" && (!speech || accused);
  const channel = privateChannel(board, me);
  const lastMessage = chat.filter((m) => m.channel === "square" || m.channel === channel).at(-1)?.id;
  const chatShown = tab === "chat" || (tab === "square" && !controllerMode);
  const chatPane = useRef<HTMLDivElement>(null);
  const [chatVisible, setChatVisible] = useState(false);
  useEffect(() => {
    if (!chatPane.current) return;
    const observer = new ResizeObserver(([entry]) => setChatVisible(entry.contentRect.width > 0));
    observer.observe(chatPane.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil((phaseEndsAt - Date.now()) / 1000)));
    tick();
    const interval = setInterval(tick, 350);
    return () => clearInterval(interval);
  }, [phaseEndsAt]);

  // Crossfade Night Trial BGM smoothly by scenario (Midnight / Town Square / On Trial)
  useEffect(() => {
    const track =
      phase === "ROLE_REVEAL" || phase === "NIGHT"
        ? "night-trial-night"
        : phase === "TRIAL_DEFENSE" ||
            phase === "JUDGEMENT" ||
            phase === "LAST_WORDS" ||
            phase === "EXILE_REVEAL"
          ? "night-trial-trial"
          : "night-trial-day";
    bgmEngine.setTrack(track);
  }, [phase]);

  // Play iron jail lock clank when detained inside the Warden's Lantern Cell at Night
  const prevJailedRef = useRef(false);
  useEffect(() => {
    const nowJailed = Boolean(mine?.isJailedTonight && phase === "NIGHT");
    if (nowJailed && !prevJailedRef.current) {
      soundEngine.playJailLock();
    }
    prevJailedRef.current = nowJailed;
  }, [mine?.isJailedTonight, phase, board.dayNumber]);

  // Subtle final 3-2-1 countdown tick when the player still has an active decision to make
  const lastCountdownTickRef = useRef("");
  useEffect(() => {
    if (finished || spectator || !mine?.alive || seconds < 1 || seconds > 3) return;
    const needsDecision =
      (phase === "JUDGEMENT" && !accused && !mine.myVerdict) ||
      (phase === "VOTING" && !mine.myAccusationTargetId) ||
      (phase === "NIGHT" && NIGHT_TRIAL_ROLES[mine.role].hasNightTarget && !mine.nightTargetId && !mine.isJailedTonight);
    if (!needsDecision) return;
    const key = `${board.dayNumber}:${phase}:${seconds}`;
    if (lastCountdownTickRef.current !== key) {
      lastCountdownTickRef.current = key;
      soundEngine.playCountdownTick(seconds);
    }
  }, [seconds, finished, spectator, mine, phase, accused, board.dayNumber]);
  useEffect(() => {
    setMode(null);
    setDetaining(false);
    setRevealMayor(false);
    if (phase === "JUDGEMENT" || phase === "VOTING" || phase === "NIGHT" || phase === "FINISHED") {
      setTab("square");
    } else if (speech && accused) setTab("chat");
  }, [phase, board.dayNumber, accused, speech]);
  useEffect(() => {
    if (!controllerMode) return;
    const conceal = () => {
      setHidden(true);
      setShowRole(false);
      setRevealMayor(false);
      setTab("square");
    };
    const onVisibility = () => {
      if (document.hidden) conceal();
    };
    conceal();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [controllerMode]);
  useEffect(() => {
    if (chatVisible && lastMessage) setSeen(lastMessage);
  }, [lastMessage, chatVisible]);

  const selectTab = (next: Tab) => {
    if (next !== tab) {
      if (next === "casebook" || next === "roles") soundEngine.playPageTurn();
      else soundEngine.playBrushClick();
    }
    setTab(next);
    if (next === "chat" && lastMessage) setSeen(lastMessage);
  };
  const phaseTitle = phaseNames[phase];
  const chapter = (night ? "Night " : "Day ") + board.dayNumber;
  const records =
    phase === "DAWN_REVEAL"
      ? board.lastDawnEliminations
      : phase === "EXILE_REVEAL" && board.lastExiled
      ? [board.lastExiled]
      : [];
  const openRecord = (id: string) => {
    const found = board.players.find((p) => p.userId === id) ?? null;
    if (found) soundEngine.playCasebookOpen();
    setRecord(found);
  };

  const seats = board.players.map((player) => ({
    player,
    choice: seatChoice(board, me, player, detaining, hush),
  }));
  const chosen = seats.filter((s) => s.choice?.selected);
  const selected = chosen.map((s) => s.player.displayName).join(", ");
  const pad = controllerMode && !tvMode;
  const leave = () => onExitGame({ finished });
  const togglePrivacy = () => {
    soundEngine.playCardFlip();
    setHidden(!hidden);
    setShowRole(false);
    setRevealMayor(false);
    setTab("square");
  };

  const nav = (
    <nav aria-label="Night Trial views" className="nt-tabs">
      {tabs.map((t) => {
        const Icon = panelIcons[t];
        const current = tab === t || (t === "chat" && chatVisible);
        return (
          <button
            type="button"
            key={t}
            data-view={t}
            data-tour={t === "casebook" ? "nt-casebook" : t === "chat" ? "nt-chat" : undefined}
            onClick={() => selectTab(t)}
            aria-pressed={current}
            disabled={t === "casebook" && masked}
          >
            <Icon />
            {t === "casebook" && spectator ? "Records" : t[0].toUpperCase() + t.slice(1)}
            {t === "chat" && lastMessage && seen !== lastMessage && <i aria-label="Unread messages" />}
          </button>
        );
      })}
    </nav>
  );

  const roleStrip = mine && !finished && (
    <div className="nt-private" data-side={me?.faction}>
      {me && role ? (
        <>
          <button
            className="nt-identity"
            onClick={() => {
              soundEngine.playCasebookOpen();
              setShowRole(true);
            }}
            aria-label={"Your role · " + role.name}
            aria-haspopup="dialog"
          >
            <RoleSeal role={me.role} />
            <span>
              <small>{!me.alive ? "Ghost Lounge" : factionName[me.faction]}</small>
              <strong>{role.name}</strong>
            </span>
            <ChevronRight />
          </button>
          <div className="nt-role-facts">
            {me.isHushedToday && <b>Hushed</b>}
            {me.isJailedTonight && <b>Detained</b>}
            {me.role === "healer" && <span>{me.selfHealsLeft} self-heal left</span>}
            {me.role === "warden" && (
              <span>{me.banishLocked ? "Banish locked" : me.banishesLeft + " banishes left"}</span>
            )}
            {me.faction === "syndicate" && (
              <span>
                {me.syndicateTeammates
                  .filter((p) => p.userId !== myUserId)
                  .map((p) => p.displayName)
                  .join(" · ")}
              </span>
            )}
          </div>
        </>
      ) : (
        <strong>
          <EyeOff /> Role hidden
        </strong>
      )}
      <button
        onClick={togglePrivacy}
        className="nt-privacy"
        aria-label={masked ? "Peek at private role" : "Hide private details"}
      >
        {masked ? (
          <>
            <Eye />
            Peek
          </>
        ) : (
          <>
            <EyeOff />
            <span>Hide</span>
          </>
        )}
      </button>
    </div>
  );

  const onReady = () => {
    soundEngine.playVoteCast();
    send({ type: "READY_NEXT" });
  };
  const publicNews = (
    <>
      {trial?.verdictsRevealed && (
        <div className="nt-tally">
          <b>Guilty {trial.guiltyVotes}</b>
          <b>Innocent {trial.innocentVotes}</b>
          <b>Abstain {trial.abstainVotes}</b>
        </div>
      )}
      {records.map((r) => (
        <button className="nt-news" key={r.userId} disabled={tvMode} onClick={() => openRecord(r.userId)}>
          <RoleSeal role={r.role} />
          <span>
            {narration(r.headline)}
            {tvMode && (
              <small>{[...r.publicCasebook, r.customNote].filter(Boolean).slice(-2).join(" · ")}</small>
            )}
          </span>
          {!tvMode && <FileText />}
        </button>
      ))}
    </>
  );

  const actions = me && !finished && (
    <>
      {phase === "JUDGEMENT" && trial && me.alive && !accused && (
        <div className="nt-verdict" role="group" aria-label={"Judge " + trial.accusedName}>
          {(
            [
              ["guilty", "Guilty", Gavel],
              ["innocent", "Innocent", Shield],
              ["abstain", "Abstain", Hand],
            ] as const
          ).map(([choice, label, Icon]) => (
            <button
              key={choice}
              data-vote={choice}
              aria-pressed={me.myVerdict === choice}
              onClick={() => {
                send({ type: "CAST_VERDICT", verdict: choice });
                if (choice === "guilty") soundEngine.playGavel();
                else if (choice === "innocent") soundEngine.playVoteCast();
                else soundEngine.playBrushClick();
              }}
            >
              {me.myVerdict === choice ? <Check /> : <Icon />}
              {label}
            </button>
          ))}
        </div>
      )}
      {me.alive && phase === "NIGHT" && me.jailedPrisoner && (
        <div className="nt-switch">
          {(["spare", "banish"] as const).map((a) => (
            <button
              key={a}
              disabled={a === "banish" && (me.banishLocked || !me.banishesLeft)}
              aria-pressed={a === "banish" ? me.nightSubAction === "banish" : me.nightSubAction !== "banish"}
              onClick={() => {
                send({ type: "SET_NIGHT_TARGET", targetUserId: me.jailedPrisoner!.userId, subAction: a });
                if (a === "banish") soundEngine.playSwordDraw();
                else soundEngine.playJailLock();
              }}
            >
              {a === "spare" ? "Spare" : "Banish · " + me.banishesLeft}
            </button>
          ))}
        </div>
      )}
      {me.alive && me.role === "framer" && phase === "NIGHT" && !me.isJailedTonight && (
        <div className="nt-switch">
          {(["frame", "hush"] as const).map((a) => (
            <button
              key={a}
              aria-pressed={a === "hush" ? hush : !hush}
              onClick={() => {
                soundEngine.playBrushClick();
                setMode(a);
                if (me.nightTargetId)
                  send({ type: "SET_NIGHT_TARGET", targetUserId: me.nightTargetId, subAction: a });
              }}
            >
              {a === "hush" ? "Hush" : "Frame"}
            </button>
          ))}
        </div>
      )}
      {me.alive && me.role === "warden" && phase === "VOTING" && (
        <div className="nt-switch">
          <button
            aria-pressed={!detaining}
            onClick={() => {
              soundEngine.playBrushClick();
              setDetaining(false);
            }}
          >
            Accuse
          </button>
          <button
            aria-pressed={detaining}
            onClick={() => {
              soundEngine.playJailLock();
              setDetaining(true);
            }}
          >
            <KeyRound />
            Detain
          </button>
        </div>
      )}
      {me.alive &&
        me.role === "mayor" &&
        !me.mayorRevealed &&
        (phase === "DISCUSSION" || phase === "VOTING") && (
          <button className="nt-reveal" onClick={() => setRevealMayor(true)}>
            <Crown />
            Reveal Mayor
          </button>
        )}
      {ready && (
        <button
          className="nt-ready"
          aria-pressed={me.hasReadiedNext}
          disabled={me.hasReadiedNext}
          onClick={onReady}
        >
          <Check />
          {speech ? "Finish speech" : `Ready ${board.readyNextCount}/${board.readyNextNeeded}`}
        </button>
      )}
    </>
  );

  return (
    <div
      className="nt-game"
      data-sky={night ? "night" : "day"}
      data-tv={tvMode}
      data-pad={pad}
      data-tab={tab}
    >
      <header className="nt-header match-toolbar" data-tour="nt-header">
        <div className="nt-brand">
          <GameStamp slug="night-trial" />
          <h1>Night Trial</h1>
          <span>
            {tvMode
              ? "Town Square"
              : pad
              ? "TV Pad"
              : spectator
              ? "Spectating"
              : tutorialMode
              ? "Practice"
              : board.config.mode === "classic"
              ? "Classic Trial"
              : "Chaos Square"}
          </span>
        </div>
        <div className="nt-clock" data-urgent={!finished && seconds <= 7}>
          {night ? <Moon /> : <Sun />}
          <span className="nt-when">
            {chapter}
            <span className="nt-current-phase">{phaseTitle}</span>
          </span>
          <strong role="timer">
            <Clock />
            {finished ? "Done" : seconds + "s"}
          </strong>
        </div>
        {!tvMode && (
          <div className="nt-tools">
            {onToggleControllerMode && (
              <button aria-label={pad ? "Show board" : "TV Pad mode"} onClick={onToggleControllerMode}>
                {pad ? <Maximize2 /> : <Gamepad2 />}
              </button>
            )}
            {onOpenTutorial && (
              <button onClick={onOpenTutorial} aria-label="Night Trial rules">
                <BookOpen />
                <span>Rules</span>
              </button>
            )}
            <FullscreenToggleButton variant="match" mobileOnly />
            <button
              onClick={() => {
                soundEngine.setMuted(sound);
                setSound(!sound);
              }}
              aria-label={sound ? "Mute sound" : "Unmute sound"}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
            <LeaveMatchButton
              active={!spectator && !finished}
              practice={tutorialMode}
              onLeave={leave}
              aria-label="Leave game"
            >
              <LogOut />
              <span>Leave</span>
            </LeaveMatchButton>
          </div>
        )}
        {!finished && (
          <div
            className="nt-sand"
            aria-hidden="true"
            style={{ transform: `scaleX(${Math.min(1, seconds / Math.max(1, board.phaseDurationSec))})` }}
          />
        )}
      </header>
      {error && !tvMode && (
        <div className="nt-error" role="alert">
          <AlertTriangle />
          {error}
        </div>
      )}
      <div className="nt-workspace">
        <section className="nt-square" aria-label="Town Square">
          <div className="nt-stage" key={phase + board.dayNumber}>
            <SquareSky night={night} />
            <div className="nt-headline">
              <h2 aria-live="polite">
                {finished && results
                  ? results.winningTeam
                  : phase === "ROLE_REVEAL" && role
                  ? "You’re the " + role.name
                  : phaseTitle}
              </h2>
              <p>
                {finished && results
                  ? narration(results.headline)
                  : masked
                  ? "Peek to use your private abilities."
                  : phasePrompt(board, me, detaining, hush)}
              </p>
            </div>
          </div>
          <div className="nt-command" data-tour="nt-role">
            {roleStrip}
            <div className="nt-actions">{actions}</div>
          </div>
          <section
            className="nt-board nt-scroll"
            data-tour="nt-square"
            tabIndex={0}
            aria-label="Players and actions"
          >
            {!tvMode && publicNews}
            {phase === "DAWN_REVEAL" && me?.nightFeedback.length ? (
              <button className="nt-news" onClick={() => selectTab("casebook")}>
                <FileText />
                <span>{narration(me.nightFeedback[me.nightFeedback.length - 1].text)}</span>
                <ChevronRight />
              </button>
            ) : null}
            <div className="nt-roster">
              <h3>Town Square</h3>
              <span>
                <Users />
                {board.aliveCount}/{board.players.length} alive
              </span>
              {phase === "VOTING" && (
                <span>
                  <Gavel />
                  {board.votesNeededForTrial} to trial
                </span>
              )}
              <b role="status">
                {selected &&
                  (me?.alive
                    ? `${chosen[0].choice?.label} · ${selected}`
                    : chosen.map((s) => s.choice!.label + " · " + s.player.displayName).join(" / "))}
              </b>
            </div>
            <div className="nt-seats" data-count={seats.length} data-large={seats.length > 12}>
              {seats.map(({ player: p, choice }) => {
                const self = !spectator && p.userId === myUserId;
                const ally = !self && me?.syndicateTeammates.find((a) => a.userId === p.userId);
                const publicRole = p.revealedRole;
                const verdict = trial?.verdictsRevealed?.[p.userId];
                const stand = trial?.accusedId === p.userId;
                const inspect = !tvMode && publicRole && p.publicCasebook;
                const votes = phase === "VOTING" && p.accusationCount;
                const bot =
                  state.botUserIds.includes(p.userId) || state.botControlledUserIds.includes(p.userId);
                return (
                  <button
                    key={p.userId}
                    className="nt-seat"
                    type="button"
                    data-out={!p.alive}
                    data-stand={stand}
                    data-self={self}
                    data-selected={choice?.selected}
                    disabled={!choice && !inspect}
                    aria-pressed={choice?.selected}
                    aria-haspopup={inspect ? "dialog" : undefined}
                    title={p.displayName + (inspect ? " · Read Casebook" : "")}
                    onClick={() => {
                      if (inspect) {
                        soundEngine.playCasebookOpen();
                        setRecord(p);
                      } else if (choice) {
                        send(choice.action);
                        const act = choice.action;
                        if (act.type === "ACCUSE_VOTE") {
                          soundEngine.playVoteCast();
                        } else if (act.type === "WARDEN_SELECT_DETAINEE") {
                          soundEngine.playJailLock();
                        } else if (act.type === "SET_GHOST_BET") {
                          soundEngine.playGhostWhisper();
                        } else if (act.type === "SET_NIGHT_TARGET") {
                          const r = me?.role;
                          if (r === "healer" || r === "bodyguard") soundEngine.playNightHeal();
                          else if (r === "inspector" || r === "tracker") soundEngine.playSpyglass();
                          else if (r === "warden") {
                            if (act.subAction === "banish") soundEngine.playSwordDraw();
                            else soundEngine.playJailLock();
                          } else if (
                            r === "boss" ||
                            r === "enforcer" ||
                            r === "lone_wolf" ||
                            r === "trickster"
                          ) {
                            soundEngine.playSwordDraw();
                          } else {
                            soundEngine.playCardWhoosh();
                          }
                        } else {
                          soundEngine.playCardFlip();
                        }
                      }
                    }}
                  >
                    <span className="nt-number">
                      {p.seatIndex + 1}
                      {bot && <Bot aria-label="Bot" />}
                    </span>
                    <span className="nt-flags">
                      {finished && board.winnerIds.includes(p.userId) ? (
                        <b>
                          <Crown />
                          Won
                        </b>
                      ) : (
                        p.mayorRevealed && (
                          <b>
                            <Crown />
                            3×
                          </b>
                        )
                      )}
                      {ally && <b className="nt-ally">Ally</b>}
                      {!!votes && (
                        <b className="nt-votes">
                          <Gavel />
                          {votes}
                        </b>
                      )}
                      {p.hasActed && p.alive && (
                        <Check aria-label={phase === "JUDGEMENT" || phase === "VOTING" ? "Voted" : "Ready"} />
                      )}
                    </span>
                    <span className="nt-portrait">
                      <AvatarSvg config={p.avatarConfig ?? DEFAULT_AVATAR_CONFIG} size={96} />
                      {publicRole && <RoleSeal role={publicRole} />}
                    </span>
                    <strong>{p.displayName}</strong>
                    <span className="nt-label" data-vote={verdict}>
                      {choice?.selected && <Check />}
                      {inspect && <FileText />}
                      {tvMode && finished
                        ? (results?.players.find((v) => v.userId === p.userId)?.score ?? 0) + " pts · "
                        : ""}
                      {choice
                        ? choice.label
                        : publicRole
                        ? NIGHT_TRIAL_ROLES[publicRole].name
                        : stand
                        ? "On trial"
                        : self
                        ? "You"
                        : ally
                        ? NIGHT_TRIAL_ROLES[ally.role].name
                        : !p.alive
                        ? "Eliminated"
                        : p.hasActed
                        ? phase === "JUDGEMENT" || phase === "VOTING"
                          ? "Voted"
                          : "Ready"
                        : "In play"}
                      {verdict && <b>{verdict}</b>}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </section>

        <aside className="nt-sidebar" aria-label="Trial information">
          {!tvMode ? (
            nav
          ) : records.length || trial?.verdictsRevealed ? (
            <div className="nt-tv-reports">
              <h3>Square report</h3>
              {publicNews}
            </div>
          ) : (
            <div className="nt-tv-deck">
              <h3>Roles in play</h3>
              {board.roleDeckSummary.map((r) => {
                const meta = deckRole(r.label);
                return (
                  meta && (
                    <span key={r.label}>
                      <RoleSeal role={meta.id} />
                      {meta.name} ×{r.count}
                    </span>
                  )
                );
              })}
            </div>
          )}
          <div className="nt-content" ref={chatPane} hidden={!chatShown}>
            <TrialChat
              board={board}
              me={me}
              chat={chat}
              active={chatVisible}
              finishSpeech={speech && accused && ready ? onReady : undefined}
              openNotes={() => selectTab("casebook")}
              send={(channel, text) => message("game.chat", { channel, message: text })}
            />
          </div>
          {tab === "casebook" && spectator && (
            <div className="nt-scroll nt-deck">
              <h3>Public Casebooks</h3>
              {seats.every((s) => !s.player.publicCasebook) && (
                <p>Casebooks open when players are eliminated or the trial ends.</p>
              )}
              {board.players
                .filter((p) => p.publicCasebook && p.revealedRole)
                .map((p) => (
                  <button
                    key={p.userId}
                    onClick={() => {
                      soundEngine.playCasebookOpen();
                      setRecord(p);
                    }}
                  >
                    <RoleSeal role={p.revealedRole!} />
                    {p.displayName}
                    <FileText />
                  </button>
                ))}
            </div>
          )}
          {mine && (
            <div className="nt-content" hidden={tab !== "casebook"}>
              <TrialCasebook
                board={board}
                me={me}
                send={send}
                post={() => {
                  message("game.postCasebook");
                  selectTab("chat");
                }}
              />
            </div>
          )}
          {tab === "roles" && <TrialDeck board={board} />}
        </aside>
      </div>

      {showRole && me && <TrialDossier role={me.role} me={me} close={() => setShowRole(false)} />}
      {record?.revealedRole && (
        <TrialDossier player={record} role={record.revealedRole} close={() => setRecord(null)} />
      )}
      {revealMayor && me && (
        <Dialog className="nt-dialog" label="Reveal Mayor" onClose={() => setRevealMayor(false)}>
          <div className="nt-sheet">
            <RoleSeal role="mayor" />
            <h3>Reveal yourself?</h3>
            <p>
              Everyone will know you’re the Mayor. Your votes count three times, and the Healer can no longer
              protect you.
            </p>
            <div className="nt-inline">
              <button onClick={() => setRevealMayor(false)}>Cancel</button>
              <button
                onClick={() => {
                  send({ type: "MAYOR_REVEAL" });
                  setRevealMayor(false);
                }}
              >
                Reveal Mayor
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {finished && results && !tvMode && (
        <MatchResults
          slug="night-trial"
          title={results.winningTeam}
          summary={narration(results.headline)}
          rows={results.players.map((p) => {
            const r = board.players.find((a) => a.userId === p.userId)?.revealedRole;
            return {
              id: p.userId,
              name: p.displayName,
              winner: p.isWinner,
              score: p.score + " pts",
              detail: r ? (
                <span className="nt-result">
                  <RoleSeal role={r} />
                  {NIGHT_TRIAL_ROLES[r].name}
                </span>
              ) : (
                p.roleLabel
              ),
            };
          })}
          myUserId={myUserId}
          isSpectator={spectator}
          votes={rematch.votes}
          needed={rematch.needed}
          onRematch={() => message("game.rematch")}
          onExit={leave}
        />
      )}
      {tutorialMode && me && !finished && (
        <GuidedTutorialCoach
          model={buildNightTrialGuide({
            phase,
            dayNumber: board.dayNumber,
            roleName: NIGHT_TRIAL_ROLES[me.role].name,
            faction: me.faction,
            alive: me.alive,
            nightPrompt: phasePrompt(board, me, detaining, hush),
            hasPickedNightTarget: !!me.nightTargetId,
            casebookLines: me.casebookLines.length,
            inJail: me.isJailedTonight,
            isOnStand: accused,
            hasVotedVerdict: !!me.myVerdict,
          })}
          onOpenRules={onOpenTutorial}
          onExitTutorial={leave}
        />
      )}
    </div>
  );
}
