"use client";

import type { Room } from "colyseus.js";
import { fetchVoiceIceServers } from "./api";
import { soundEngine } from "./sound";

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
  error: string | null;
  peers: VoicePeerDTO[];
  localMutedUserIds: string[];
  countsByChannel: Record<string, number>;
}

interface RemotePeerHandle {
  sessionId: string;
  userId: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  sourceNode: MediaStreamAudioSourceNode | null;
  gainNode: GainNode | null;
  pannerNode: StereoPannerNode | null;
  pendingIce: RTCIceCandidateInit[];
}

type VoiceSignalPayload =
  | { kind: "offer"; sdp: RTCSessionDescriptionInit }
  | { kind: "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit };

/**
 * Pure $0/mo WebRTC P2P Mesh Voice Engine signaled over TableFolk's existing Colyseus CafeRoom.
 * Supports:
 * - Seamless Table / Team / Café Floor channel switching without re-prompting mic permission
 * - Spatial Proximity Audio (cosine volume falloff + gentle stereo pan) on the Café Floor
 * - Push-to-Talk (`V`) & Open Mic with browser AEC/NS/AGC + AnalyserNode speaking detection
 * - Per-peer local mute, master deafen, and optional TURN relay via GET /api/voice/ice-servers
 */
export class TableFolkVoiceEngine {
  private room: Room | null = null;
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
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
      error: this.error,
      peers: Array.from(this.roster.values(), peer => {
        if (peer.sessionId === this.room?.sessionId) return peer;
        const connectionState = this.peers.get(peer.sessionId)?.pc.connectionState ?? "failed";
        return { ...peer, connectionState, speaking: connectionState === "connected" && peer.speaking };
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
        this.roster.clear();
        for (const p of payload.peers) {
          this.roster.set(p.sessionId, p);
          if (p.sessionId !== room.sessionId) {
            void this.ensurePeerConnection(p);
          }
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
          void this.ensurePeerConnection(payload.peer);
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
        this.roster.clear();
        for (const p of payload.peers) {
          this.roster.set(p.sessionId, p);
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
        void this.handleIncomingSignal(payload);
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
    this.emit();

    try {
      const iceCfg = await fetchVoiceIceServers();
      if (version !== this.joinVersion) return false;
      this.iceServers = iceCfg.iceServers;
      this.hasTurn = iceCfg.hasTurn;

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
          stream.getTracks().forEach(track => track.stop());
          return false;
        }
        this.localStream = stream;
        for (const track of stream.getAudioTracks()) {
          track.addEventListener("ended", () => {
            if (this.localStream !== stream) return;
            this.leave();
            this.error = "Microphone disconnected. Check the device and join again.";
            this.emit();
          }, { once: true });
        }
      }

      this.ensureAudioContext();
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

  public retryAudio() {
    if (!this.room || !this.joined || !this.channelId) return;
    // Re-enter signaling so both ends recreate their peer connections. Keep mic preferences.
    this.room.send("voice.leave");
    this.closeAllPeers();
    this.roster.clear();
    this.pttHeld = false;
    this.applyMicTrackState(false);
    this.room.send("voice.join", { channelId: this.channelId, muted: this.isEffectivelyMuted() });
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
    this.error = null;

    if (this.room && wasJoined) {
      try {
        this.room.send("voice.leave");
      } catch {
        // ignore closed socket
      }
    }

    this.closeAllPeers();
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
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.audioCtx = new Ctx();
    }
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  private startLocalSpeakingMonitor() {
    this.stopLocalSpeakingMonitor();
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.localStream) return;

    this.localSource = ctx.createMediaStreamSource(this.localStream);
    this.localAnalyser = ctx.createAnalyser();
    this.localAnalyser.fftSize = 256;
    this.localSource.connect(this.localAnalyser);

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

  private async ensurePeerConnection(peer: VoicePeerDTO): Promise<RemotePeerHandle | null> {
    if (!this.room || !this.localStream) return null;
    const existing = this.peers.get(peer.sessionId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audioEl = document.createElement("audio");
    audioEl.autoplay = true;
    audioEl.muted = true; // Audio output is routed through Web Audio Gain + StereoPanner!
    audioEl.setAttribute("playsinline", "true");

    const handle: RemotePeerHandle = {
      sessionId: peer.sessionId,
      userId: peer.userId,
      pc,
      audioEl,
      sourceNode: null,
      gainNode: null,
      pannerNode: null,
      pendingIce: [],
    };
    this.peers.set(peer.sessionId, handle);

    for (const track of this.localStream.getTracks()) {
      pc.addTrack(track, this.localStream);
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.room && this.joined && this.peers.get(peer.sessionId) === handle) {
        this.room.send("voice.signal", {
          targetSessionId: peer.sessionId,
          data: { kind: "ice", candidate: ev.candidate.toJSON() },
        });
      }
    };

    pc.ontrack = (ev) => {
      if (this.peers.get(peer.sessionId) !== handle) return;
      const stream = ev.streams[0];
      if (!stream) return;
      handle.audioEl.srcObject = stream;
      void handle.audioEl.play().catch(() => {});

      const ctx = this.ensureAudioContext();
      if (!ctx) { this.applyGainForPeer(handle); return; }
      if (!handle.sourceNode) {
        try {
          const src = ctx.createMediaStreamSource(stream);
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
          handle.audioEl.muted = true;
          handle.sourceNode = src;
          handle.gainNode = gain;
          handle.pannerNode = panner;
          this.applyGainForPeer(handle);
        } catch {
          // Fallback to direct HTMLAudioElement playback if WebAudio graph fails
          this.applyGainForPeer(handle);
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.peers.get(peer.sessionId) !== handle) return;
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.closePeer(peer.sessionId);
      }
      this.emit();
    };

    // Deterministic initiator avoids SDP glare when two peers join simultaneously
    const isInitiator = this.room.sessionId < peer.sessionId;
    if (isInitiator) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (this.peers.get(peer.sessionId) !== handle) return null;
        this.room.send("voice.signal", {
          targetSessionId: peer.sessionId,
          data: { kind: "offer", sdp: pc.localDescription?.toJSON() ?? offer },
        });
      } catch {
        // Ignore transient negotiation errors
      }
    }

    return handle;
  }

  private async handleIncomingSignal(payload: {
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
    const handle = await this.ensurePeerConnection(peerInfo);
    if (!handle) return;

    const { pc } = handle;
    const data = payload.data;

    try {
      if (data.kind === "offer") {
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        for (const ice of handle.pendingIce) {
          await pc.addIceCandidate(new RTCIceCandidate(ice));
        }
        handle.pendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (this.peers.get(handle.sessionId) !== handle) return;
        this.room?.send("voice.signal", {
          targetSessionId: payload.fromSessionId,
          data: { kind: "answer", sdp: pc.localDescription?.toJSON() ?? answer },
        });
      } else if (data.kind === "answer") {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          for (const ice of handle.pendingIce) {
            await pc.addIceCandidate(new RTCIceCandidate(ice));
          }
          handle.pendingIce = [];
        }
      } else if (data.kind === "ice" && data.candidate) {
        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } else {
          handle.pendingIce.push(data.candidate);
        }
      }
    } catch {
      // Ignore stale ICE/SDP races during rapid channel switching
    }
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
        // Full volume within 160px, smooth cozy fade to quiet ambient whisper by 560px
        const nearDist = 160;
        const farDist = 560;
        if (dist <= nearDist) {
          targetGain = 1;
        } else if (dist >= farDist) {
          targetGain = 0.05;
        } else {
          const t = (dist - nearDist) / (farDist - nearDist);
          targetGain = 0.05 + 0.95 * (0.5 * (1 + Math.cos(Math.PI * t)));
        }
        targetPan = Math.max(-0.75, Math.min(0.75, dx / 360));
      }
    }

    if (handle.gainNode && this.audioCtx) {
      handle.gainNode.gain.setTargetAtTime(targetGain, this.audioCtx.currentTime, 0.06);
      if (handle.pannerNode) {
        handle.pannerNode.pan.setTargetAtTime(targetPan, this.audioCtx.currentTime, 0.06);
      }
    } else if (handle.audioEl.srcObject) {
      handle.audioEl.muted = mutedLocally;
      handle.audioEl.volume = targetGain;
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
    try {
      h.sourceNode?.disconnect();
      h.gainNode?.disconnect();
      h.pannerNode?.disconnect();
      h.audioEl.srcObject = null;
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
