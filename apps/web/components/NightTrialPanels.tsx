import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  FileText,
  Ghost,
  KeyRound,
  LockKeyhole,
  MessageCircle,
  Plus,
  ScrollText,
  Send,
  Trash2,
  Users,
  VenetianMask,
  X,
} from "lucide-react";
import {
  FAKE_CLAIM_PRESETS,
  NIGHT_TRIAL_QUICK_LINES,
  NIGHT_TRIAL_ROLES,
  type NightTrialAction,
  type NightTrialChatChannel as Channel,
  type NightTrialChatEntry,
  type NightTrialPrivateState as Private,
  type NightTrialPublicState as Board,
  type NightTrialPublicPlayer as Player,
  type NightTrialRoleId,
} from "@tablefolk/game-night-trial";
import { roleBrief } from "@/lib/nightTrial";
import { soundEngine } from "@/lib/sound";
import { RoleSeal, deckRole } from "./NightTrialArt";
import { Dialog } from "./Dialog";

export const factionName = { town: "Townfolk", syndicate: "Syndicate", neutral: "Neutral" };
const channels = {
  square: { label: "Square", icon: Users, hint: "Everyone can read this conversation." },
  jail: {
    label: "Lantern Cell",
    icon: KeyRound,
    hint: "Only the prisoner and the anonymous Warden can read this.",
  },
  ghost: { label: "Ghost Lounge", icon: Ghost, hint: "Only eliminated players can read this." },
  syndicate: { label: "Syndicate", icon: VenetianMask, hint: "Only your Syndicate teammates can read this." },
};

// Keep names and user messages intact. The engine embeds pictograms in its narrations.
export function narration(text: string) {
  return text.replace(/\p{Extended_Pictographic}\uFE0F? */gu, "");
}

export function privateChannel(board: Board, me: Private | null): Channel {
  if (!me || board.phase === "FINISHED") return "square";
  if (!me.alive) return "ghost";
  if (board.phase !== "NIGHT") return "square";
  if (me.isJailedTonight || me.jailedPrisoner) return "jail";
  return me.faction === "syndicate" ? "syndicate" : "square";
}

function squareRestriction(board: Board, me: Private) {
  if (board.phase === "FINISHED") return "";
  if (!me.alive) return "Use Ghost Lounge to chat.";
  if (board.phase === "NIGHT") return "The Square opens at dawn.";
  if (me.isHushedToday) return "You’re hushed today. You can still vote.";
  if (["TRIAL_DEFENSE", "LAST_WORDS"].includes(board.phase) && board.activeTrial?.accusedId !== me.userId)
    return "Only the accused can speak right now.";
  return "";
}

export function TrialChat({
  board,
  me,
  chat,
  send,
  openNotes,
  active,
  finishSpeech,
}: {
  board: Board;
  me: Private | null;
  chat: NightTrialChatEntry[];
  active: boolean;
  send: (channel: Channel, message: string) => void;
  openNotes: () => void;
  finishSpeech?: () => void;
}) {
  const preferred = privateChannel(board, me);
  const [choice, setChoice] = useState<Channel>(preferred);
  const channel = choice === preferred ? choice : "square";
  const [drafts, setDrafts] = useState<Partial<Record<Channel, string>>>({});
  const [quick, setQuick] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const draft = drafts[channel] ?? "";
  const history = chat.filter(
    (m) => m.channel === channel && (channel !== "jail" || m.day === board.dayNumber)
  );
  const blocked = me && channel === "square" ? squareRestriction(board, me) : "";
  const info = channels[channel];
  const latest = history.at(-1)?.id;
  useEffect(() => {
    setChoice(preferred);
    setQuick(false);
    // Each interrogation has a different audience.
    setDrafts((d) => ({ ...d, jail: "" }));
  }, [preferred, board.dayNumber]);
  useEffect(() => {
    follow.current = true;
  }, [active, channel]);
  useEffect(() => {
    if (scroll.current && follow.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [latest, channel, active, quick]);
  function submit(message: string) {
    if (!me || blocked || !message.trim()) return;
    follow.current = true;
    soundEngine.playBrushClick();
    send(channel, message.trim());
    setQuick(false);
  }
  return (
    <div className="nt-chat" data-channel={channel}>
      {preferred !== "square" && (
        <div className="nt-channels">
          {([preferred, "square"] as const).map((c) => {
            const Icon = channels[c].icon;
            return (
              <button
                key={c}
                aria-pressed={channel === c}
                onClick={() => {
                  if (c !== channel) soundEngine.playBrushClick();
                  setChoice(c);
                }}
              >
                <Icon />
                {channels[c].label}
              </button>
            );
          })}
        </div>
      )}
      {finishSpeech && me ? (
        <div className="nt-audience nt-speaker">
          <strong>
            {board.phase === "LAST_WORDS" ? "Your last words" : "You’re on trial"}
            <small>Everyone can read your reply.</small>
          </strong>
          <button disabled={me.hasReadiedNext} onClick={finishSpeech}>
            Finish speech
          </button>
        </div>
      ) : (
        <div className="nt-audience">
          <info.icon />
          {info.hint}
        </div>
      )}
      <div
        className="nt-messages"
        ref={scroll}
        role="log"
        aria-label={info.label + " chat"}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 45;
        }}
      >
        {!history.length && (
          <div className="nt-quiet">
            <MessageCircle />
            <h3>{info.label}</h3>
            <p>
              {finishSpeech
                ? "Give your side of the story or share a clue from your Casebook."
                : channel === "square"
                ? "Discuss clues, question claims and hear the defense here."
                : "No messages yet."}
            </p>
          </div>
        )}
        {history.map((m) => (
          <div key={m.id} data-mine={m.senderUserId === me?.userId} data-system={m.isSystem}>
            <strong>{m.senderUserId === "warden_anonymous" ? "Warden" : m.senderName}</strong>
            <p>{m.isSystem ? narration(m.message) : m.message.replace(/^📒 Casebook: /, "Casebook · ")}</p>
          </div>
        ))}
      </div>
      {me &&
        (blocked ? (
          <div className="nt-muted">
            <LockKeyhole />
            {blocked}
          </div>
        ) : (
          <div className="nt-compose">
            {channel === "square" && (
              <>
                <div className="nt-inline">
                  <button aria-expanded={quick} onClick={() => setQuick(!quick)}>
                    Quick replies <ChevronDown />
                  </button>
                  {me.alive && board.phase !== "FINISHED" && (
                    <button onClick={openNotes}>
                      <BookOpen />
                      Casebook
                    </button>
                  )}
                </div>
                {quick && (
                  <div className="nt-replies">
                    {NIGHT_TRIAL_QUICK_LINES.map((line) => (
                      <button key={line} onClick={() => submit(line)}>
                        {line}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(draft);
                setDrafts({ ...drafts, [channel]: "" });
              }}
            >
              <input
                key={channel}
                aria-label={"Message " + info.label}
                maxLength={220}
                autoComplete="off"
                value={draft}
                onChange={(e) => setDrafts({ ...drafts, [channel]: e.target.value })}
                placeholder={"Message " + info.label + "…"}
              />
              <button className="nt-gold" aria-label={"Send to " + info.label} disabled={!draft.trim()}>
                <Send />
              </button>
            </form>
          </div>
        ))}
    </div>
  );
}

export function TrialCasebook({
  board,
  me,
  send,
  post,
}: {
  board: Board;
  me: Private | null;
  send: (action: NightTrialAction) => void;
  post: () => void;
}) {
  const [line, setLine] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [preset, setPreset] = useState(0);
  const [target, setTarget] = useState("");
  const [preview, setPreview] = useState(false);
  const entryInput = useRef<HTMLInputElement>(null);
  const concealed = !me;
  useEffect(() => setPreview(false), [board.phase, concealed]);
  // Keep unsent notes while Peek is closed, with no private fields in the DOM.
  if (!me) return null;
  const editable = me.alive && board.phase !== "FINISHED";
  const lines = me.casebookLines;
  const full = lines.length >= 12;
  const others = board.players.filter((p) => p.alive && p.userId !== me.userId);
  const subject = others.find((p) => p.userId === target) ?? others[0];
  const blocked = squareRestriction(board, me);
  const entries = [...lines, ...(me.customNote ? ["Note: " + me.customNote] : [])];
  const excerpt = ("📒 Casebook: " + entries.slice(-5).join(" | ")).slice(0, 220);
  const suggestions = me.nightFeedback.filter(
    (f) => f.suggestedCasebookLine && !lines.includes(f.suggestedCasebookLine)
  );
  const dirty = note !== null && note !== me.customNote;
  const save = (next: string[], customNote = me.customNote) => {
    send({ type: "UPDATE_CASEBOOK", lines: next, customNote });
  };
  function add(text: string) {
    if (!full && text.trim()) {
      soundEngine.playPencilStroke();
      save([...lines, text.trim().slice(0, 120)]);
    }
  }
  return (
    <div className="nt-paper nt-scroll">
      <div className="nt-inline">
        <h3>My Casebook</h3>
        <b>{lines.length} / 12</b>
      </div>
      <p>
        {editable
          ? "Your saved notes become public on elimination or at the end of the trial."
          : "Your Casebook is now public."}
      </p>
      {editable && !full && suggestions.length > 0 && (
        <section>
          <h4>Clues to add</h4>
          {suggestions.map((f) => (
            <button key={f.id} className="nt-clue" onClick={() => add(f.suggestedCasebookLine!)}>
              <Plus />
              {f.suggestedCasebookLine}
            </button>
          ))}
        </section>
      )}
      {lines.map((text, i) => (
        <div className="nt-line" key={i}>
          <span>{text}</span>
          {editable && (
            <button
              aria-label={"Remove entry " + (i + 1)}
              onClick={() => {
                soundEngine.playErase();
                save(lines.filter((_, j) => j !== i));
              }}
            >
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {editable ? (
        <>
          {full ? (
            <p role="status">Casebook full. Remove an entry to add another.</p>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  add(line);
                  setLine("");
                }}
              >
                <input
                  ref={entryInput}
                  value={line}
                  maxLength={120}
                  onChange={(e) => setLine(e.target.value)}
                  aria-label="New entry"
                  placeholder="Write a clue…"
                />
                <button disabled={!line.trim()}>Add</button>
              </form>
              {subject && (
                <details>
                  <summary>Build a role claim</summary>
                  <select
                    aria-label="Claim template"
                    value={preset}
                    onChange={(e) => setPreset(Number(e.target.value))}
                  >
                    {FAKE_CLAIM_PRESETS.map((p, i) => (
                      <option key={p.roleLabel} value={i}>
                        {p.roleLabel}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Claim about"
                    value={subject.userId}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    {others.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      soundEngine.playPageTurn();
                      setLine(
                        FAKE_CLAIM_PRESETS[preset]
                          .template(board.dayNumber, subject.displayName)
                          .slice(0, 120)
                      );
                      entryInput.current?.focus();
                    }}
                  >
                    Use as draft
                  </button>
                </details>
              )}
            </>
          )}
          <label>
            Final note
            <textarea
              maxLength={180}
              rows={2}
              placeholder="If I fall tonight…"
              value={note ?? me.customNote}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {dirty && (
            <button
              onClick={() => {
                soundEngine.playPencilStroke();
                save(lines, note!);
                setNote(null);
              }}
            >
              Save final note
            </button>
          )}
          <button
            className="nt-share"
            disabled={Boolean(blocked) || !entries.length || dirty}
            onClick={() => setPreview(true)}
          >
            <Send />
            Preview post
          </button>
          <p>
            {blocked ||
              (dirty
                ? "Save the final note before posting."
                : "Share up to five recent entries in the Square.")}
          </p>
          {preview && (
            <Dialog label="Post Casebook" className="nt-dialog" onClose={() => setPreview(false)}>
              <div className="nt-sheet">
                <h3>Post to the Square?</h3>
                <p>Everyone will see this excerpt.</p>
                <blockquote>{excerpt.replace(/^📒 /, "")}</blockquote>
                <div className="nt-inline">
                  <button onClick={() => setPreview(false)}>Cancel</button>
                  <button
                    disabled={Boolean(blocked)}
                    onClick={() => {
                      soundEngine.playCardWhoosh();
                      post();
                      setPreview(false);
                    }}
                  >
                    Post to Square
                  </button>
                </div>
              </div>
            </Dialog>
          )}
        </>
      ) : (
        <p>{me.customNote || (!lines.length && "No notes left behind.")}</p>
      )}
      {me.nightFeedback.length > 0 && (
        <section>
          <h4>Private night log</h4>
          {[...me.nightFeedback].reverse().map((f) => (
            <p className="nt-feedback" data-tone={f.tone} key={f.id}>
              <b>Night {f.night}</b> {narration(f.text)}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}

export function TrialDeck({ board }: { board: Board }) {
  return (
    <div className="nt-deck nt-scroll">
      <h3>Roles in play</h3>
      <p>Open a role to see its ability.</p>
      {board.roleDeckSummary.map((entry) => {
        const role = deckRole(entry.label);
        return (
          role && (
            <details
              key={role.id}
              data-side={role.faction}
              onToggle={(e) => {
                if (e.currentTarget.open) soundEngine.playCasebookOpen();
              }}
            >
              <summary>
                <RoleSeal role={role.id} />
                <span>
                  {role.name} ×{entry.count}
                  <small>{factionName[role.faction]}</small>
                </span>
                <ChevronDown />
              </summary>
              <p>{roleBrief[role.id]}</p>
            </details>
          )
        );
      })}
      <h3>Square log</h3>
      {[...board.log].reverse().map((entry) => (
        <p key={entry.id}>
          <b>Day {entry.day}</b> {narration(entry.text)}
        </p>
      ))}
    </div>
  );
}

export function TrialDossier({
  player,
  role,
  me,
  close,
}: {
  player?: Player;
  role: NightTrialRoleId;
  me?: Private;
  close: () => void;
}) {
  const meta = NIGHT_TRIAL_ROLES[role];
  const goal =
    meta.faction === "town"
      ? "Eliminate the Syndicate and the Lone Wolf."
      : meta.faction === "syndicate"
      ? "Take control of the vote and eliminate the Lone Wolf."
      : role === "lone_wolf"
      ? "Be the last player standing."
      : "Get voted guilty and exiled.";
  return (
    <Dialog
      label={player ? player.displayName + "’s Casebook" : "Your role"}
      className="nt-dialog"
      onClose={close}
    >
      <div className="nt-sheet">
        <div className="nt-inline">
          <strong>{player ? "Public Casebook" : "Private role"}</strong>
          <button aria-label="Close card" onClick={close}>
            <X />
          </button>
        </div>
        <RoleSeal role={role} />
        <h3>{player?.displayName || meta.name}</h3>
        <b>
          {player ? meta.name + " · " : ""}
          {factionName[meta.faction]}
        </b>
        {player ? (
          <>
            {player.publicCasebook?.map((line, i) => (
              <blockquote key={i}>{line}</blockquote>
            ))}
            {player.publicCustomNote && <p>{player.publicCustomNote}</p>}
            {!player.publicCasebook?.length && !player.publicCustomNote && <p>No notes left behind.</p>}
          </>
        ) : (
          <>
            <p>
              <strong>{goal}</strong>
            </p>
            <p>{roleBrief[role]}</p>
            {role === "warden" && (
              <p>You have {me?.banishesLeft} banishes left. Banishing a Town member locks this ability.</p>
            )}
            {me?.syndicateTeammates
              .filter((p) => p.userId !== me.userId)
              .map((p) => (
                <blockquote key={p.userId}>
                  {p.displayName} · {NIGHT_TRIAL_ROLES[p.role].name}
                  {!p.alive && " · Out"}
                </blockquote>
              ))}
          </>
        )}
      </div>
    </Dialog>
  );
}

export const panelIcons = { square: Users, chat: MessageCircle, casebook: FileText, roles: ScrollText };
