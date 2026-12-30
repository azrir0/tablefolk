"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown, HeadphoneOff, Headphones, Mic, MicOff, PhoneOff,
  Radio, Volume2, VolumeX, X,
} from "lucide-react";
import {
  VOICE_CHAT_ENABLED,
  type TableFolkVoiceEngine,
  type VoiceStateSnapshot,
} from "@/lib/voiceEngine";
import { Dialog } from "./Dialog";

interface VoiceSession {
  engine: TableFolkVoiceEngine;
  snapshot: VoiceStateSnapshot;
  myUserId: string;
  targetChannelId: string;
  channelLabel: string;
  isProximity: boolean;
}

const VoiceContext = createContext<VoiceSession | null>(null);

// The café, toolbar and results can coexist. Only one listener should own the mic.
export function VoiceProvider({ session, children }: {
  session: VoiceSession | null;
  children: React.ReactNode;
}) {
  const effectiveSession = VOICE_CHAT_ENABLED ? session : null;
  const engine = effectiveSession?.engine;
  const active = effectiveSession?.snapshot.joined && effectiveSession?.snapshot.pushToTalk;
  useEffect(() => {
    if (!active || !engine) return;
    const release = () => engine.setPttHeld(false);
    const keyDown = (event: KeyboardEvent) => {
      if (event.code !== "KeyV" || event.repeat || event.ctrlKey || event.metaKey ||
        event.altKey || event.isComposing || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest("textarea, input, select, [role=textbox]")) return;
      engine.setPttHeld(true);
    };
    const keyUp = (event: KeyboardEvent) => { if (event.code === "KeyV") release(); };
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    document.addEventListener("focusin", release);
    return () => {
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
      document.removeEventListener("focusin", release);
      release();
    };
  }, [engine, active]);
  return <VoiceContext.Provider value={effectiveSession}>{children}</VoiceContext.Provider>;
}

function TalkButton({ session, compact = false }: { session: VoiceSession; compact?: boolean }) {
  const { engine, snapshot } = session;
  const release = () => engine.setPttHeld(false);
  useEffect(() => () => engine.setPttHeld(false), [engine]);
  return (
    <button type="button" className="voice-talk" disabled={snapshot.muted || snapshot.deafened}
      title="Hold to talk or hold V" aria-label="Hold to talk" aria-keyshortcuts="V"
      aria-pressed={snapshot.pttHeld}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        engine.setPttHeld(true);
      }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          if (!event.repeat) engine.setPttHeld(true);
        }
      }}
      onKeyUp={event => { if (event.key === " " || event.key === "Enter") release(); }}
      onBlur={release}>
      <Radio />
      {compact ? <span>{snapshot.pttHeld ? "Live" : "Hold"}</span>
        : snapshot.pttHeld ? "Talking · Release to stop" : "Hold to talk or hold V"}
    </button>
  );
}

function VoicePanel({ session, close }: { session: VoiceSession; close: () => void }) {
  const { engine, snapshot: s, myUserId, targetChannelId, channelLabel, isProximity } = session;
  const team = /:(red|blue)$/.test(targetChannelId);
  const failed = s.peers.some(p => p.connectionState === "failed");
  const cancel = () => {
    if (s.connecting) engine.leave();
    engine.setPttHeld(false);
    close();
  };
  return createPortal(
    <Dialog label="Voice chat" className="voice-dialog" onClose={cancel}>
      <section className="voice-panel">
        <header>
          <div className="voice-symbol"><Headphones /></div>
          <div>
            <small>
              Voice chat{s.joined ? (s.hasTurn ? " · Relay ready" : " · Direct P2P") : ""}
            </small>
            <h2>{channelLabel}</h2>
          </div>
          <button type="button" aria-label="Close voice controls" onClick={cancel}><X /></button>
        </header>
        <div className="voice-body">
          <p>{isProximity
            ? "Everyone in café voice can hear you. Nearby voices sound louder."
            : team ? "Your team hears you during the shift. Everyone at the table rejoins at results."
            : "Everyone in this voice channel can hear you at full volume."}</p>
          {s.error && <p className="voice-error" role="alert">{s.error}</p>}
          <div className="voice-mode" role="group" aria-label="Microphone mode">
            <button type="button" aria-pressed={!s.pushToTalk} disabled={s.connecting}
              onClick={() => engine.setPushToTalk(false)}><Mic /> Open mic</button>
            <button type="button" aria-pressed={s.pushToTalk} disabled={s.connecting}
              onClick={() => engine.setPushToTalk(true)}><Radio /> Push to talk</button>
          </div>
          {s.joined ? (
            <>
              <div className="voice-switches">
                <button type="button" disabled={s.deafened} aria-pressed={s.muted}
                  onClick={() => engine.setMuted(!s.muted)}>
                  {s.muted || s.deafened ? <MicOff /> : <Mic />}
                  {s.deafened ? "Mic off" : s.muted ? "Unmute" : "Mute"}
                </button>
                <button type="button" aria-pressed={s.deafened}
                  onClick={() => engine.setDeafened(!s.deafened)}>
                  {s.deafened ? <HeadphoneOff /> : <Headphones />}
                  {s.deafened ? "Undeafen" : "Deafen"}
                </button>
              </div>
              {s.reconnecting ? <p role="status">Reconnecting · Your microphone is paused.</p>
                : s.deafened ? <p>Deafened · Microphone and incoming voices are off.</p>
                : s.muted ? <p>Muted · You can still hear others.</p>
                : s.pushToTalk ? <TalkButton session={session} /> : null}
              {s.audioPlaybackBlocked && (
                <div className="voice-warn" role="alert">
                  <p>Your browser paused incoming voices. Tap below to enable audio.</p>
                  <button type="button" onClick={() => engine.unlockAudio()}>Tap to hear voices</button>
                </div>
              )}
              {failed && (
                <div className="voice-error" role="status">
                  <p>
                    {s.hasTurn
                      ? "Some voices couldn’t connect. Tap Retry audio to reconnect."
                      : "Some voices couldn’t connect — mobile data or strict Wi-Fi often blocks direct audio until a TURN relay is configured."}
                  </p>
                  <button type="button" onClick={() => void engine.retryAudio()}>Retry audio</button>
                </div>
              )}
              <h3>In voice ({s.peers.length})</h3>
              <ul>
                {s.peers.map(peer => {
                  const me = peer.userId === myUserId;
                  const local = s.localMutedUserIds.includes(peer.userId);
                  const off = me ? s.deafened || s.muted || (s.pushToTalk && !s.pttHeld) : peer.muted;
                  const connection = peer.connectionState;
                  const audioStatus = connection === "failed" ? "Audio unavailable"
                    : connection === "disconnected" ? "Reconnecting"
                    : connection === "new" || connection === "connecting" ? "Connecting audio" : null;
                  const speaking = !off && !local && (me ? s.selfSpeaking : peer.speaking);
                  return (
                    <li key={peer.sessionId} data-speaking={speaking}>
                      <div>
                        <strong>{peer.displayName}{me && " (you)"}</strong>
                        <small>{local ? "Muted for you" : audioStatus ?? (off ? "Mic off" : speaking ? "Speaking" : "Mic on")}</small>
                      </div>
                      {!me && (
                        <button type="button" aria-pressed={local}
                          aria-label={`${local ? "Unmute" : "Mute"} ${peer.displayName} for you`}
                          onClick={() => engine.toggleLocalMutePeer(peer.userId)}>
                          {local ? <VolumeX /> : <Volume2 />}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p role="status">{s.connecting ? "Allow microphone access in your browser to continue."
              : s.muted || s.deafened ? "You’ll join with your microphone off."
              : s.pushToTalk ? "After joining, hold the talk button or V to speak."
              : "Your microphone turns on when you join. You’ll stay connected as you change tables."}</p>
          )}
        </div>
        <footer>
          {s.joined ? (
            <button type="button" className="voice-leave" onClick={() => { engine.leave(); close(); }}>
              <PhoneOff /> Leave voice
            </button>
          ) : s.connecting ? (
            <button type="button" onClick={cancel}>Cancel joining</button>
          ) : (
            <button type="button" className="voice-join" onClick={() => void engine.join(targetChannelId)}>
              <Headphones /> Join voice{s.countsByChannel[targetChannelId] ? ` · ${s.countsByChannel[targetChannelId]} inside` : ""}
            </button>
          )}
        </footer>
      </section>
    </Dialog>, document.body
  );
}

export function VoiceChatDock({ variant = "match" }: { variant?: "cafe" | "match" | "results" }) {
  const session = useContext(VoiceContext);
  const [open, setOpen] = useState(false);
  if (!VOICE_CHAT_ENABLED || !session) return null;
  const { engine, snapshot: s, targetChannelId, channelLabel } = session;
  const off = s.reconnecting || s.deafened || s.muted;
  const hold = s.joined && !off && s.pushToTalk;
  const count = s.countsByChannel[targetChannelId] ?? 0;
  const team = targetChannelId.endsWith(":red") ? "Red" : targetChannelId.endsWith(":blue") ? "Blue" : "";
  const status = !s.joined ? (s.connecting ? "Joining" : s.error ? "Retry" : count ? `Voice · ${count}` : "Voice")
    : s.reconnecting ? "Reconnecting" : s.deafened ? "Deafened" : s.muted ? "Muted" : s.selfSpeaking ? "Speaking" : team || "Mic on";
  const action = s.reconnecting ? "Reconnecting · Microphone paused" : s.deafened ? "Undeafen" : s.muted ? "Unmute microphone" : "Mute microphone";
  const failed = s.peers.some(p => p.connectionState === "failed") || s.audioPlaybackBlocked;
  const description = `${channelLabel} · ${status}`;
  return (
    <div className={`voice-dock voice-${variant}`} data-team={team}
      data-state={!s.joined ? s.error ? "error" : "idle" : off ? "muted" : hold && !s.pttHeld ? "hold" : s.selfSpeaking ? "live" : "on"}>
      {hold ? <TalkButton session={session} compact /> : (
        <button type="button" className="voice-main" disabled={s.reconnecting} aria-haspopup={s.joined ? undefined : "dialog"}
          aria-label={s.joined ? `${action} · ${channelLabel}` : `Open voice chat · ${description}`}
          title={s.joined ? `${action} · ${description}` : description}
          onClick={() => {
            if (!s.joined) setOpen(true);
            else if (s.deafened) engine.setDeafened(false);
            else engine.setMuted(!s.muted);
          }}>
          {s.joined ? off ? s.deafened ? <HeadphoneOff /> : <MicOff /> : <Mic /> : <Headphones />}
          <span>{status}</span>
        </button>
      )}
      {s.joined && (
        <button type="button" className="voice-settings" data-audio-error={failed} aria-haspopup="dialog" aria-expanded={open}
          title={description} aria-label={`Voice settings · ${channelLabel}${failed ? " · Some voices unavailable" : ""}`} onClick={() => setOpen(true)}>
          {failed ? "!" : <ChevronDown />}
        </button>
      )}
      {open && <VoicePanel session={session} close={() => setOpen(false)} />}
    </div>
  );
}
