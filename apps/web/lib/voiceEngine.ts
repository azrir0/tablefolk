"use client";

import type { Room } from "colyseus.js";
import { fetchVoiceIceServers, type VoiceTurnProvider } from "./api";
import { soundEngine } from "./sound";

/**
 * Built-in WebRTC voice chat is hidden by default until a high-quota TURN relay is desired.
 * Set `NEXT_PUBLIC_VOICE_CHAT_ENABLED=true` in the web environment to re-enable it everywhere.
 */
export const VOICE_CHAT_ENABLED = process.env.NEXT_PUBLIC_VOICE_CHAT_ENABLED === "true";

export interface VoicePeerDTO {
  sessionId: string;
  userId: string;
  displayName: string;
  channelId: string;
  muted: boolean;
  speaking: boolean;
  connectionState?: RTCPeerConnectionState;
}

export interface VoiceStateSnapshot {
  joined: boolean;
  connecting: boolean;
  reconnecting: boolean;
  channelId: string | null;
  muted: boolean;
  deafened: boolean;
  pushToTalk: boolean;
  pttHeld: boolean;
  selfSpeaking: boolean;
  hasTurn: boolean;
  turnProvider: VoiceTurnProvider;
  audioPlaybackBlocked: boolean;
  error: string | null;
  peers: VoicePeerDTO[];
  localMutedUserIds: string[];
  countsByChannel: Record<string, number>;
}

interface RemotePeerHandle {
  sessionId: string;
  userId: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  signalChain: Promise<void>;
  audioEl: HTMLAudioElement;
  remoteStream: MediaStream | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  gainNode: GainNode | null;
  pannerNode: StereoPannerNode | null;
  pendingIce: RTCIceCandidateInit[];
  iceRestartAttempts: number;
  restarting: boolean;
  forcedFailed: boolean;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  connectWatchdog: ReturnType<typeof setTimeout> | null;
  restartCooldownUntil: number;
}

type VoiceSignalPayload =
  | { kind: "offer"; sdp: RTCSessionDescriptionInit }
  | { kind: "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit }
  | { kind: "renegotiate" };

const MAX_ICE_RESTARTS = 2;
const CONNECT_WATCHDOG_MS = 12_000;
const DISCONNECT_GRACE_MS = 2_500;
const MAX_PENDING_ICE = 128;

function detectMobileOrSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(ua)) return true;
  return false;
}

/**
 * WebRTC P2P Mesh Voice Engine signaled over TableFolk's existing Colyseus CafeRoom.
 * Supports:
 * - Seamless Table / Team / Café Floor channel switching without re-prompting mic permission
 * - Mobile & Bluetooth-safe direct `<audio>` playback with OS hardware AEC + desktop spatial panning
 * - Per-peer serialized Perfect Negotiation signaling + automatic ICE restart recovery
 * - Push-to-Talk (`V`) & Open Mic with browser AEC/NS/AGC + AnalyserNode speaking detection
 * - Per-peer local mute, master deafen, and dynamic Cloudflare / Metered / static TURN via /api/voice/ice-servers
 */
export class TableFolkVoiceEngine {
  private room: Room | null = null;
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private audioHost: HTMLDivElement | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private vadTimer: ReturnType<typeof setInterval> | null = null;
  private lastSpokeAt = 0;

  private peers = new Map<string, RemotePeerHandle>();
  private roster = new Map<string, VoicePeerDTO>();
  private localMutedUsers = new Set<string>();
  private countsByChannel: Record<string, number> = {};
  private iceServers: RTCIceServer[] = [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun.cloudflare.com:3478",
      ],
    },
  ];
  private hasTurn = false;
  private turnProvider: VoiceTurnProvider = "stun-only";
  private audioPlaybackBlocked = false;

  private joined = false;
  private connecting = false;
  private joinVersion = 0;
  private channelId: string | null = null;
  private muted = false;
  private deafened = false;
  private pushToTalk = false;
  private pttHeld = false;
  private selfSpeaking = false;
  private error: string | null = null;

  private unlockListenerAttached = false;
  private readonly handleUserGestureUnlock = () => {
    if (!this.joined) return;
    const needsResume =
      this.audioPlaybackBlocked ||
      (this.audioCtx !== null && this.audioCtx.state !== "running") ||
      Array.from(this.peers.values()).some((h) => Boolean(h.audioEl.srcObject) && h.audioEl.paused);
    if (needsResume) {
      this.unlockAudio();
    }
  };
  private readonly handleVisibilityChange = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible" && this.joined) {
      this.unlockAudio();
    }
  };

  private listeners = new Set<(snap: VoiceStateSnapshot) => void>();
  private lastSpatial: {
    localPos: { x: number; y: number } | null;
    peerPos: Map<string, { x: number; y: number }>;
    proximity: boolean;
  } = { localPos: null, peerPos: new Map(), proximity: false };

  public subscribe(fn: (snap: VoiceStateSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  private getEffectivePeerState(handle: RemotePeerHandle | undefined): RTCPeerConnectionState {
    if (!handle) return "connecting";
    if (handle.forcedFailed) return "failed";
    const pcState = handle.pc.connectionState;
    const iceState = handle.pc.iceConnectionState;

    if (pcState === "closed" || iceState === "closed") return "closed";
    if (pcState === "connected" || iceState === "connected" || iceState === "completed") {
      return "connected";
    }
    if (handle.restarting) return "connecting";
    if (pcState === "failed" || iceState === "failed") return "failed";
    if (pcState === "disconnected" || iceState === "disconnected") return "disconnected";
    return "connecting";
  }

  public getSnapshot(): VoiceStateSnapshot {
    return {
      joined: this.joined,
      connecting: this.connecting,
      reconnecting: this.joined && !this.room,
      channelId: this.channelId,
      muted: this.muted,
      deafened: this.deafened,
      pushToTalk: this.pushToTalk,
      pttHeld: this.pttHeld,
      selfSpeaking: this.selfSpeaking,
      hasTurn: this.hasTurn,
      turnProvider: this.turnProvider,
      audioPlaybackBlocked: this.audioPlaybackBlocked,
      error: this.error,
      peers: Array.from(this.roster.values(), (peer) => {
        if (peer.sessionId === this.room?.sessionId) return peer;
        const handle = this.peers.get(peer.sessionId);
        const connectionState = this.getEffectivePeerState(handle);
        return {
          ...peer,
          connectionState,
          speaking: connectionState === "connected" && peer.speaking,
        };
      }),
      localMutedUserIds: Array.from(this.localMutedUsers),
      countsByChannel: { ...this.countsByChannel },
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  /** Attach signaling listeners to the active Colyseus CafeRoom. */
  public attachRoom(room: Room | null) {
    if (this.room === room) return;
    if (this.connecting) this.leave();
    this.pttHeld = false;
    this.selfSpeaking = false;
    if (this.joined) {
      this.closeAllPeers();
      this.roster.clear();
    }
    this.room = room;
    if (this.joined) this.applyMicTrackState(false);
    this.countsByChannel = {};

    if (!room) {
      this.emit();
      return;
    }

    room.onMessage(
      "voice.summary",
      (payload: { countsByChannel?: Record<string, number> }) => {
        if (this.room !== room) return;
        this.countsByChannel = payload?.countsByChannel ?? {};
        this.emit();
      }
    );

    room.onMessage(
      "voice.channelPeers",
      (payload: { channelId: string; peers: VoicePeerDTO[] }) => {
        if (this.room !== room || !this.joined || payload.channelId !== this.channelId) return;
        const nextIds = new Set<string>();
        this.roster.clear();
        for (const p of payload.peers) {
          this.roster.set(p.sessionId, p);
          nextIds.add(p.sessionId);
          if (p.sessionId !== room.sessionId) {
            this.createOrGetPeerConnection(p);
          }
        }
        for (const sid of Array.from(this.peers.keys())) {
          if (!nextIds.has(sid)) this.closePeer(sid);
        }
        this.emit();
      }
    );

    room.onMessage(
      "voice.peerJoined",
      (payload: { channelId: string; peer: VoicePeerDTO }) => {
        if (this.room !== room || !this.joined || payload.channelId !== this.channelId) return;
        this.roster.set(payload.peer.sessionId, payload.peer);
        if (payload.peer.sessionId !== room.sessionId) {
          // If the peer rejoined (e.g. after Retry audio), replace any stale PC cleanly.
          if (this.peers.has(payload.peer.sessionId)) {
            this.closePeer(payload.peer.sessionId);
          }
          this.createOrGetPeerConnection(payload.peer);
        }
        this.emit();
      }
    );

    room.onMessage(
      "voice.peerLeft",
      (payload: { channelId: string; sessionId: string }) => {
        if (this.room !== room || payload.channelId !== this.channelId) return;
        this.roster.delete(payload.sessionId);
        this.closePeer(payload.sessionId);
        this.emit();
      }
    );

    room.onMessage(
      "voice.roster",
      (payload: { channelId: string; peers: VoicePeerDTO[] }) => {
        if (this.room !== room || !this.joined || payload.channelId !== this.channelId) return;
        const nextIds = new Set<string>();
        this.roster.clear();
        for (const p of payload.peers) {
          this.roster.set(p.sessionId, p);
          nextIds.add(p.sessionId);
          if (p.sessionId !== room.sessionId && !this.peers.has(p.sessionId)) {
            this.createOrGetPeerConnection(p);
          }
        }
        for (const sid of Array.from(this.peers.keys())) {
          if (!nextIds.has(sid)) this.closePeer(sid);
        }
        this.emit();
      }
    );

    room.onMessage(
      "voice.signal",
      (payload: {
        fromSessionId: string;
        fromUserId: string;
        fromDisplayName: string;
        channelId: string;
        data: VoiceSignalPayload;
      }) => {
        if (this.room !== room || !this.joined || payload.channelId !== this.channelId) return;
        this.handleIncomingSignal(payload);
      }
    );

    room.onMessage("voice.unavailable", (payload: { channelId: string }) => {
      if (this.room !== room || payload.channelId !== this.channelId) return;
      this.leave();
      this.error = "This voice channel changed. Check your team or table and join again.";
      this.emit();
    });

    // If we were already in voice and reconnected to the café room, rejoin seamlessly!
    if (this.joined && this.channelId) {
      room.send("voice.join", {
        channelId: this.channelId,
        muted: this.isEffectivelyMuted(),
      });
    }

    this.emit();
  }

  private isEffectivelyMuted(): boolean {
    if (!this.room || this.muted || this.deafened) return true;
    if (this.pushToTalk && !this.pttHeld) return true;
    return false;
  }

  private applyMicTrackState(notifyRoom = true) {
    const effMuted = this.isEffectivelyMuted();
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !effMuted;
      }
    }
    if (effMuted && this.selfSpeaking) {
      this.selfSpeaking = false;
    }
    if (notifyRoom && this.joined && this.room) {
      this.room.send("voice.status", {
        muted: effMuted,
        speaking: effMuted ? false : this.selfSpeaking,
      });
    }
    this.emit();
  }

  /**
   * Synchronously resume AudioContext and replay any blocked remote <audio> elements.
   * Safe to call directly inside button taps, pointer gestures, or Retry audio.
   */
  public unlockAudio() {
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state !== "running") {
      void ctx
        .resume()
        .then(() => {
          this.refreshAllRemoteGains();
          this.emit();
        })
        .catch(() => {});
    }

    let hadAnyBlocked = false;
    for (const handle of this.peers.values()) {
      if (handle.audioEl.srcObject) {
        this.applyGainForPeer(handle);
        const playPromise = handle.audioEl.play();
        if (playPromise && typeof playPromise.then === "function") {
          void playPromise
            .then(() => {
              if (this.audioPlaybackBlocked) {
                this.audioPlaybackBlocked = false;
                this.emit();
              }
            })
            .catch((err) => {
              if (err instanceof Error && err.name === "NotAllowedError") {
                hadAnyBlocked = true;
                this.audioPlaybackBlocked = true;
                this.emit();
              }
            });
        }
      }
    }

    if (!hadAnyBlocked && this.audioPlaybackBlocked && this.peers.size === 0) {
      this.audioPlaybackBlocked = false;
      this.emit();
    }
  }

  private attachUnlockListeners() {
    if (this.unlockListenerAttached || typeof window === "undefined") return;
    this.unlockListenerAttached = true;
    window.addEventListener("pointerdown", this.handleUserGestureUnlock, { passive: true });
    window.addEventListener("touchstart", this.handleUserGestureUnlock, { passive: true });
    window.addEventListener("keydown", this.handleUserGestureUnlock, { passive: true });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private detachUnlockListeners() {
    if (!this.unlockListenerAttached || typeof window === "undefined") return;
    this.unlockListenerAttached = false;
    window.removeEventListener("pointerdown", this.handleUserGestureUnlock);
    window.removeEventListener("touchstart", this.handleUserGestureUnlock);
    window.removeEventListener("keydown", this.handleUserGestureUnlock);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  private ensureAudioHost(): HTMLDivElement | null {
    if (typeof document === "undefined" || !document.body) return null;
    if (this.audioHost && this.audioHost.isConnected) return this.audioHost;
    const host = document.createElement("div");
    host.setAttribute("data-tablefolk-voice-audio", "true");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText =
      "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;opacity:0;";
    document.body.appendChild(host);
    this.audioHost = host;
    return host;
  }

  private removeAudioHost() {
    if (this.audioHost) {
      try {
        this.audioHost.remove();
      } catch {
        // ignore
      }
      this.audioHost = null;
    }
  }

  public async join(channelId: string): Promise<boolean> {
    if (!this.room) {
      this.error = "Connect to the café first before joining voice.";
      this.emit();
      return false;
    }
    if (this.joined && this.channelId === channelId) return true;

    if (this.connecting) return false;
    const version = ++this.joinVersion;
    this.connecting = true;
    this.error = null;
    this.audioPlaybackBlocked = false;

    // CRITICAL for mobile Chrome / iOS Safari: unlock AudioContext synchronously inside
    // the user tap gesture BEFORE awaiting network or getUserMedia prompts!
    this.unlockAudio();
    this.emit();

    try {
      const iceCfg = await fetchVoiceIceServers();
      if (version !== this.joinVersion) return false;
      this.iceServers = iceCfg.iceServers;
      this.hasTurn = iceCfg.hasTurn;
      this.turnProvider = iceCfg.provider ?? (iceCfg.hasTurn ? "static" : "stun-only");

      if (!this.localStream) {
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
          throw new Error("Microphone access is unavailable in this browser context.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        // The permission prompt may outlive the dialog, channel or page.
        if (version !== this.joinVersion) {
          stream.getTracks().forEach((track) => track.stop());
          return false;
        }
        this.localStream = stream;
        for (const track of stream.getAudioTracks()) {
          track.addEventListener(
            "ended",
            () => {
              if (this.localStream !== stream) return;
              this.leave();
              this.error = "Microphone disconnected. Check the device and join again.";
              this.emit();
            },
            { once: true }
          );
        }
      }

      this.ensureAudioContext();
      this.ensureAudioHost();
      this.attachUnlockListeners();
      this.startLocalSpeakingMonitor();

      this.closeAllPeers();
      this.roster.clear();
      this.joined = true;
      this.connecting = false;
      this.channelId = channelId;

      this.lastSpatial.proximity = channelId.startsWith("cafe:");
      this.applyMicTrackState(false);
      this.room.send("voice.join", {
        channelId,
        muted: this.isEffectivelyMuted(),
      });
      soundEngine.playVoiceJoin();
      this.emit();
      return true;
    } catch (err) {
      if (version !== this.joinVersion) return false;
      this.leave();
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone permission denied — allow mic access in your browser bar."
          : err instanceof Error && err.name === "NotFoundError"
            ? "No microphone detected on this device."
            : err instanceof Error
              ? err.message
              : "Could not start voice chat.";
      this.error = msg;
      this.emit();
      return false;
    }
  }

  /** Switch seamlessly to another channel (e.g. Café Floor -> Table -> Red Team) without dropping mic! */
  public switchChannel(nextChannelId: string) {
    if (!this.joined || !this.room || !nextChannelId) return;
    if (this.channelId === nextChannelId) return;
    this.closeAllPeers();
    this.roster.clear();
    this.channelId = nextChannelId;
    this.pttHeld = false;
    this.selfSpeaking = false;
    this.lastSpokeAt = 0;
    this.lastSpatial.proximity = nextChannelId.startsWith("cafe:");
    this.applyMicTrackState(false);
    this.room.send("voice.join", {
      channelId: nextChannelId,
      muted: this.isEffectivelyMuted(),
    });
    this.emit();
  }

  public async retryAudio(): Promise<void> {
    if (!this.room || !this.joined || !this.channelId) return;
    const version = this.joinVersion;
    const activeChannel = this.channelId;

    // Immediately unlock audio playback inside the Retry button tap gesture.
    this.audioPlaybackBlocked = false;
    this.unlockAudio();

    // Refresh ICE/TURN credentials in case ephemeral TURN tokens expired.
    try {
      const iceCfg = await fetchVoiceIceServers();
      if (version !== this.joinVersion || !this.joined || !this.room) return;
      this.iceServers = iceCfg.iceServers;
      this.hasTurn = iceCfg.hasTurn;
      this.turnProvider = iceCfg.provider ?? (iceCfg.hasTurn ? "static" : "stun-only");
    } catch {
      // Keep existing iceServers
    }

    // Leave briefly so remote peers tear down stale PeerConnections before fresh offers arrive.
    try {
      this.room.send("voice.leave");
    } catch {
      // ignore
    }
    this.closeAllPeers();
    this.roster.clear();
    this.pttHeld = false;
    this.applyMicTrackState(false);

    await new Promise<void>((resolve) => setTimeout(resolve, 150));
    if (version !== this.joinVersion || !this.joined || !this.room || this.channelId !== activeChannel) {
      return;
    }

    this.room.send("voice.join", {
      channelId: activeChannel,
      muted: this.isEffectivelyMuted(),
    });
    this.emit();
  }

  public leave() {
    this.joinVersion++;
    this.lastSpokeAt = 0;
    const wasJoined = this.joined;
    this.joined = false;
    this.connecting = false;
    this.channelId = null;
    this.selfSpeaking = false;
    this.pttHeld = false;
    this.audioPlaybackBlocked = false;
    this.error = null;

    if (this.room && wasJoined) {
      try {
        this.room.send("voice.leave");
      } catch {
        // ignore closed socket
      }
    }

    this.detachUnlockListeners();
    this.closeAllPeers();
    this.removeAudioHost();
    this.roster.clear();
    this.stopLocalSpeakingMonitor();

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    if (wasJoined) {
      soundEngine.playVoiceLeave();
    }
    this.emit();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.pttHeld = false;
    this.applyMicTrackState();
  }

  public setDeafened(deafened: boolean) {
    this.deafened = deafened;
    if (deafened) this.pttHeld = false;
    if (!deafened) this.unlockAudio();
    this.applyMicTrackState();
    this.refreshAllRemoteGains();
  }

  public setPushToTalk(enabled: boolean) {
    this.pushToTalk = enabled;
    if (!enabled) this.pttHeld = false;
    this.applyMicTrackState();
  }

  public setPttHeld(held: boolean) {
    if (!this.pushToTalk || this.pttHeld === held) return;
    if (held && (!this.joined || !this.room || this.muted || this.deafened)) return;
    this.pttHeld = held;
    this.applyMicTrackState();
  }

  public toggleLocalMutePeer(userId: string) {
    if (this.localMutedUsers.has(userId)) {
      this.localMutedUsers.delete(userId);
    } else {
      this.localMutedUsers.add(userId);
    }
    this.refreshAllRemoteGains();
    this.emit();
  }

  /** Update spatial Café Floor coordinates (or disable proximity inside tables/games). */
  public updateSpatialPositions(
    localPos: { x: number; y: number } | null,
    peerPos: Map<string, { x: number; y: number }>,
    proximityEnabled: boolean
  ) {
    this.lastSpatial = { localPos, peerPos, proximity: proximityEnabled };
    this.refreshAllRemoteGains();
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (this.audioCtx && this.audioCtx.state === "closed") {
      this.audioCtx = null;
    }
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
        this.audioCtx.onstatechange = () => {
          // If OS suspends/interrupts AudioContext (e.g. Bluetooth SCO switch), fail safe to <audio>
          this.refreshAllRemoteGains();
        };
      }
    }
    if (this.audioCtx && this.audioCtx.state !== "running") {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private startLocalSpeakingMonitor() {
    this.stopLocalSpeakingMonitor();
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.localStream) return;

    try {
      this.localSource = ctx.createMediaStreamSource(this.localStream);
      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      this.localSource.connect(this.localAnalyser);
    } catch {
      return;
    }

    const buf = new Uint8Array(this.localAnalyser.fftSize);
    this.vadTimer = setInterval(() => {
      if (!this.joined || !this.localAnalyser) return;
      const effMuted = this.isEffectivelyMuted();
      if (effMuted) {
        if (this.selfSpeaking) {
          this.selfSpeaking = false;
          this.room?.send("voice.status", { muted: true, speaking: false });
          this.emit();
        }
        return;
      }

      this.localAnalyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i]! - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      const now = Date.now();
      if (rms > 0.028) {
        this.lastSpokeAt = now;
      }
      const speaking = now - this.lastSpokeAt < 320;
      if (speaking !== this.selfSpeaking) {
        this.selfSpeaking = speaking;
        this.room?.send("voice.status", { muted: false, speaking });
        this.emit();
      }
    }, 120);
  }

  private stopLocalSpeakingMonitor() {
    if (this.vadTimer) {
      clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    try {
      this.localSource?.disconnect();
    } catch {
      // ignore
    }
    this.localSource = null;
    this.localAnalyser = null;
  }

  private sendSignal(targetSessionId: string, data: VoiceSignalPayload) {
    if (!this.room || !this.joined) return;
    try {
      this.room.send("voice.signal", { targetSessionId, data });
    } catch {
      // ignore closed socket
    }
  }

  private shouldUseWebAudioSpatial(): boolean {
    if (!this.lastSpatial.proximity) return false;
    if (detectMobileOrSafari()) return false;
    return Boolean(this.audioCtx && this.audioCtx.state === "running");
  }

  private tryPlayRemoteAudio(handle: RemotePeerHandle) {
    if (!handle.audioEl.srcObject) return;
    const playPromise = handle.audioEl.play();
    if (playPromise && typeof playPromise.then === "function") {
      void playPromise
        .then(() => {
          if (this.audioPlaybackBlocked) {
            this.audioPlaybackBlocked = false;
            this.emit();
          }
        })
        .catch((err) => {
          if (err instanceof Error && err.name === "NotAllowedError") {
            if (!this.audioPlaybackBlocked) {
              this.audioPlaybackBlocked = true;
              this.emit();
            }
          }
        });
    }
  }

  private ensureWebAudioNodes(handle: RemotePeerHandle) {
    if (handle.sourceNode || !handle.remoteStream) return;
    if (!this.shouldUseWebAudioSpatial()) return;
    const ctx = this.audioCtx;
    if (!ctx || ctx.state !== "running") return;

    try {
      const src = ctx.createMediaStreamSource(handle.remoteStream);
      const gain = ctx.createGain();
      const panner =
        typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
      if (panner) {
        src.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        src.connect(gain);
        gain.connect(ctx.destination);
      }
      handle.sourceNode = src;
      handle.gainNode = gain;
      handle.pannerNode = panner;
    } catch {
      // Stay safely on direct HTMLAudioElement playback
    }
  }

  private clearPeerTimers(handle: RemotePeerHandle) {
    if (handle.disconnectTimer) {
      clearTimeout(handle.disconnectTimer);
      handle.disconnectTimer = null;
    }
    if (handle.connectWatchdog) {
      clearTimeout(handle.connectWatchdog);
      handle.connectWatchdog = null;
    }
  }

  private armConnectWatchdog(handle: RemotePeerHandle) {
    if (handle.connectWatchdog) clearTimeout(handle.connectWatchdog);
    handle.connectWatchdog = setTimeout(() => {
      handle.connectWatchdog = null;
      if (this.peers.get(handle.sessionId) !== handle) return;
      if (this.getEffectivePeerState(handle) === "connected") return;
      this.attemptIceRecovery(handle);
    }, CONNECT_WATCHDOG_MS);
  }

  private attemptIceRecovery(handle: RemotePeerHandle) {
    if (this.peers.get(handle.sessionId) !== handle || !this.joined || !this.room) return;
    if (this.getEffectivePeerState(handle) === "connected") return;

    const now = Date.now();
    if (now < handle.restartCooldownUntil) return;

    if (handle.iceRestartAttempts >= MAX_ICE_RESTARTS) {
      handle.restarting = false;
      handle.forcedFailed = true;
      this.clearPeerTimers(handle);
      this.emit();
      return;
    }

    handle.restartCooldownUntil = now + 2000;
    handle.iceRestartAttempts += 1;
    handle.restarting = true;
    handle.forcedFailed = false;
    this.armConnectWatchdog(handle);
    this.emit();

    if (!handle.polite) {
      this.enqueueSignalWork(handle, async () => {
        await this.sendOffer(handle, true);
      });
    } else {
      // Ask the impolite peer to initiate a clean ICE-restart offer.
      this.sendSignal(handle.sessionId, { kind: "renegotiate" });
    }
  }

  private handlePeerStateChange(handle: RemotePeerHandle) {
    if (this.peers.get(handle.sessionId) !== handle) return;
    const pcState = handle.pc.connectionState;
    const iceState = handle.pc.iceConnectionState;

    if (pcState === "connected" || iceState === "connected" || iceState === "completed") {
      this.clearPeerTimers(handle);
      handle.iceRestartAttempts = 0;
      handle.restarting = false;
      handle.forcedFailed = false;
      this.tryPlayRemoteAudio(handle);
      this.applyGainForPeer(handle);
      this.emit();
      return;
    }

    if (pcState === "closed" || iceState === "closed") {
      this.clearPeerTimers(handle);
      this.emit();
      return;
    }

    if (pcState === "failed" || iceState === "failed") {
      if (handle.disconnectTimer) {
        clearTimeout(handle.disconnectTimer);
        handle.disconnectTimer = null;
      }
      this.attemptIceRecovery(handle);
      return;
    }

    if (pcState === "disconnected" || iceState === "disconnected") {
      if (!handle.disconnectTimer) {
        handle.disconnectTimer = setTimeout(() => {
          handle.disconnectTimer = null;
          if (this.peers.get(handle.sessionId) !== handle) return;
          const st = this.getEffectivePeerState(handle);
          if (st === "disconnected" || st === "failed") {
            this.attemptIceRecovery(handle);
          }
        }, DISCONNECT_GRACE_MS);
      }
      this.emit();
      return;
    }

    this.emit();
  }

  private enqueueSignalWork(handle: RemotePeerHandle, work: () => Promise<void>) {
    handle.signalChain = handle.signalChain
      .then(async () => {
        if (this.peers.get(handle.sessionId) !== handle) return;
        await work();
      })
      .catch(() => {
        // Keep peer signaling chain alive after transient SDP/ICE races
      });
  }

  private async sendOffer(handle: RemotePeerHandle, iceRestart: boolean) {
    if (this.peers.get(handle.sessionId) !== handle || !this.room || !this.joined) return;
    const { pc } = handle;
    if (pc.signalingState === "closed") return;

    handle.makingOffer = true;
    try {
      if (iceRestart && typeof pc.restartIce === "function") {
        pc.restartIce();
      }
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (this.peers.get(handle.sessionId) !== handle) return;
      await pc.setLocalDescription(offer);
      if (this.peers.get(handle.sessionId) !== handle) return;
      this.sendSignal(handle.sessionId, {
        kind: "offer",
        sdp: pc.localDescription?.toJSON() ?? offer,
      });
    } catch {
      // Ignored; watchdog will retry if needed
    } finally {
      handle.makingOffer = false;
    }
  }

  private async flushPendingIce(handle: RemotePeerHandle) {
    if (handle.pendingIce.length === 0) return;
    const queued = handle.pendingIce.splice(0, handle.pendingIce.length);
    for (const ice of queued) {
      if (this.peers.get(handle.sessionId) !== handle) return;
      try {
        await handle.pc.addIceCandidate(new RTCIceCandidate(ice));
      } catch {
        // Skip stale or incompatible individual candidate without dropping remaining ones
      }
    }
  }

  /**
   * Synchronously registers the PeerConnection handle so concurrent signaling messages
   * never spawn duplicate PeerConnections for the same remote peer.
   */
  private createOrGetPeerConnection(peer: VoicePeerDTO): RemotePeerHandle | null {
    if (!this.room || !this.localStream) return null;
    const existing = this.peers.get(peer.sessionId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 2,
    });

    const audioEl = document.createElement("audio");
    audioEl.autoplay = true;
    audioEl.muted = false;
    audioEl.preload = "auto";
    audioEl.setAttribute("playsinline", "true");
    audioEl.setAttribute("webkit-playsinline", "true");
    this.ensureAudioHost()?.appendChild(audioEl);

    // Deterministic Perfect Negotiation roles: smaller sessionId is impolite (initiator).
    const polite = this.room.sessionId > peer.sessionId;

    const handle: RemotePeerHandle = {
      sessionId: peer.sessionId,
      userId: peer.userId,
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      signalChain: Promise.resolve(),
      audioEl,
      remoteStream: null,
      sourceNode: null,
      gainNode: null,
      pannerNode: null,
      pendingIce: [],
      iceRestartAttempts: 0,
      restarting: false,
      forcedFailed: false,
      disconnectTimer: null,
      connectWatchdog: null,
      restartCooldownUntil: 0,
    };
    this.peers.set(peer.sessionId, handle);
    this.armConnectWatchdog(handle);

    for (const track of this.localStream.getTracks()) {
      pc.addTrack(track, this.localStream);
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.room && this.joined && this.peers.get(peer.sessionId) === handle) {
        this.sendSignal(peer.sessionId, {
          kind: "ice",
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      if (this.peers.get(peer.sessionId) !== handle) return;
      const stream = ev.streams[0] ?? (ev.track ? new MediaStream([ev.track]) : null);
      if (!stream) return;

      handle.remoteStream = stream;
      if (handle.audioEl.srcObject !== stream) {
        handle.audioEl.srcObject = stream;
      }

      if (ev.track) {
        ev.track.onunmute = () => {
          if (this.peers.get(peer.sessionId) !== handle) return;
          this.tryPlayRemoteAudio(handle);
          this.applyGainForPeer(handle);
        };
      }

      this.ensureWebAudioNodes(handle);
      this.applyGainForPeer(handle);
      this.tryPlayRemoteAudio(handle);
    };

    pc.onconnectionstatechange = () => this.handlePeerStateChange(handle);
    pc.oniceconnectionstatechange = () => this.handlePeerStateChange(handle);

    if (!polite) {
      this.enqueueSignalWork(handle, async () => {
        await this.sendOffer(handle, false);
      });
    }

    return handle;
  }

  private handleIncomingSignal(payload: {
    fromSessionId: string;
    fromUserId: string;
    fromDisplayName: string;
    channelId: string;
    data: VoiceSignalPayload;
  }) {
    const peerInfo: VoicePeerDTO = this.roster.get(payload.fromSessionId) ?? {
      sessionId: payload.fromSessionId,
      userId: payload.fromUserId,
      displayName: payload.fromDisplayName,
      channelId: payload.channelId,
      muted: false,
      speaking: false,
    };
    const handle = this.createOrGetPeerConnection(peerInfo);
    if (!handle) return;

    const data = payload.data;
    this.enqueueSignalWork(handle, async () => {
      const { pc } = handle;
      if (pc.signalingState === "closed") return;

      if (data.kind === "renegotiate") {
        if (!handle.polite && Date.now() >= handle.restartCooldownUntil) {
          handle.restartCooldownUntil = Date.now() + 2000;
          handle.restarting = true;
          handle.forcedFailed = false;
          this.armConnectWatchdog(handle);
          await this.sendOffer(handle, true);
        }
        return;
      }

      if (data.kind === "offer") {
        const readyForOffer =
          !handle.makingOffer &&
          (pc.signalingState === "stable" || handle.isSettingRemoteAnswerPending);
        const offerCollision = !readyForOffer;
        handle.ignoreOffer = !handle.polite && offerCollision;
        if (handle.ignoreOffer) return;

        if (offerCollision) {
          try {
            await pc.setLocalDescription({ type: "rollback" });
          } catch {
            // Continue with setRemoteDescription if rollback isn't supported
          }
        }

        handle.forcedFailed = false;
        handle.restarting = false;
        this.armConnectWatchdog(handle);

        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        await this.flushPendingIce(handle);

        const answer = await pc.createAnswer();
        if (this.peers.get(handle.sessionId) !== handle) return;
        await pc.setLocalDescription(answer);
        if (this.peers.get(handle.sessionId) !== handle) return;
        this.sendSignal(handle.sessionId, {
          kind: "answer",
          sdp: pc.localDescription?.toJSON() ?? answer,
        });
      } else if (data.kind === "answer") {
        if (pc.signalingState === "have-local-offer") {
          handle.isSettingRemoteAnswerPending = true;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          } finally {
            handle.isSettingRemoteAnswerPending = false;
          }
          await this.flushPendingIce(handle);
        }
      } else if (data.kind === "ice" && data.candidate) {
        if (handle.ignoreOffer) return;
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } catch {
            // Ignore stale or unsupported candidate
          }
        } else if (handle.pendingIce.length < MAX_PENDING_ICE) {
          handle.pendingIce.push(data.candidate);
        }
      }
    });
  }

  private applyGainForPeer(handle: RemotePeerHandle) {
    const mutedLocally = this.deafened || this.localMutedUsers.has(handle.userId);
    let targetGain = mutedLocally ? 0 : 1;
    let targetPan = 0;

    if (!mutedLocally && this.lastSpatial.proximity && this.lastSpatial.localPos) {
      const otherPos = this.lastSpatial.peerPos.get(handle.userId);
      if (otherPos) {
        const dx = otherPos.x - this.lastSpatial.localPos.x;
        const dy = otherPos.y - this.lastSpatial.localPos.y;
        const dist = Math.hypot(dx, dy);
        // Full volume within 220px, gentle fade to 22% across the room so everyone stays audible.
        const nearDist = 220;
        const farDist = 820;
        if (dist <= nearDist) {
          targetGain = 1;
        } else if (dist >= farDist) {
          targetGain = 0.22;
        } else {
          const t = (dist - nearDist) / (farDist - nearDist);
          targetGain = 0.22 + 0.78 * (0.5 * (1 + Math.cos(Math.PI * t)));
        }
        targetPan = Math.max(-0.7, Math.min(0.7, dx / 400));
      }
    }

    const useWebAudio = this.shouldUseWebAudioSpatial();
    if (useWebAudio) {
      this.ensureWebAudioNodes(handle);
    }

    if (useWebAudio && handle.gainNode && this.audioCtx && this.audioCtx.state === "running") {
      // Desktop spatial Web Audio path (mute <audio> so we don't double-play).
      handle.audioEl.muted = true;
      handle.gainNode.gain.setTargetAtTime(targetGain, this.audioCtx.currentTime, 0.06);
      if (handle.pannerNode) {
        handle.pannerNode.pan.setTargetAtTime(targetPan, this.audioCtx.currentTime, 0.06);
      }
    } else {
      // Direct <audio> path: mobile/Bluetooth/Safari safe, preserves native OS echo cancellation!
      if (handle.gainNode && this.audioCtx && this.audioCtx.state !== "closed") {
        try {
          handle.gainNode.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.02);
        } catch {
          // ignore
        }
      }
      handle.audioEl.muted = mutedLocally;
      try {
        handle.audioEl.volume = Math.max(0, Math.min(1, targetGain));
      } catch {
        // iOS Safari treats HTMLAudioElement.volume as read-only; stays at 1.0 (audible!)
      }
    }
  }

  private refreshAllRemoteGains() {
    for (const handle of this.peers.values()) {
      this.applyGainForPeer(handle);
    }
  }

  private closePeer(sessionId: string) {
    const h = this.peers.get(sessionId);
    if (!h) return;
    this.peers.delete(sessionId);
    this.clearPeerTimers(h);
    try {
      h.sourceNode?.disconnect();
      h.gainNode?.disconnect();
      h.pannerNode?.disconnect();
      h.audioEl.pause();
      h.audioEl.srcObject = null;
      h.audioEl.remove();
      h.pc.onicecandidate = null;
      h.pc.ontrack = null;
      h.pc.onconnectionstatechange = null;
      h.pc.oniceconnectionstatechange = null;
      h.pc.close();
    } catch {
      // ignore
    }
  }

  private closeAllPeers() {
    for (const sid of Array.from(this.peers.keys())) {
      this.closePeer(sid);
    }
  }

  public dispose() {
    this.leave();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.listeners.clear();
  }
}
