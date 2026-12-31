import type {
  AvatarConfig,
  Direction,
  InteractableDefinition,
  PersonalRoomAccessMode,
  PersonalRoomConfig,
} from "@tablefolk/shared";

export interface SyncedPlayerSnapshot {
  sessionId: string;
  userId: string;
  displayName: string;
  avatarConfig: AvatarConfig;
  x: number;
  y: number;
  facing: Direction;
  isMoving: boolean;
  carryingGameSlug: string;
  seatedTableId: string;
  seatIndex: number;
  inGameSessionId: string;
  emote: string;
  emoteSeq: number;
  speechText: string;
  speechSeq: number;
}

export interface SyncedSeatSnapshot {
  seatIndex: number;
  status: string;
  occupantUserId: string;
  occupantName: string;
  isBot: boolean;
  isReady: boolean;
}

export interface SyncedTableSnapshot {
  tableId: string;
  name: string;
  category: string;
  capacity: number;
  status: string;
  selectedGameSlug: string;
  hostUserId: string;
  activeGameRoomId: string;
  hasTvDisplay?: boolean;
  seats: SyncedSeatSnapshot[];
}

export interface PersonalRoomThemeState {
  isPersonalRoom: boolean;
  roomName?: string;
  ownerDisplayName?: string;
  roomCode?: string;
  accessMode?: PersonalRoomAccessMode;
  config: PersonalRoomConfig;
}

export interface CafeEngineCallbacks {
  onLocalMove: (payload: {
    x: number;
    y: number;
    facing: Direction;
    isMoving: boolean;
  }) => void;
  onChairClick: (tableId: string, seatIndex: number) => void;
  onSpectateTable?: (tableId: string) => void;
  onInteract: (interactable: InteractableDefinition) => void;
  onNearbyPromptChange: (prompt: { label: string; subtitle: string; interactableId: string } | null) => void;
  onFrameRendered?: (nowMs: number) => void;
}

export interface CafeEngineOptions {
  maxFps?: number;
  personalRoomTheme?: PersonalRoomThemeState | null;
}

export type ChatBubbleScope = "cafe" | "table" | "game";

export interface FloatingChatBubbleInput {
  sessionId?: string;
  userId?: string;
  displayName: string;
  text: string;
  scope?: ChatBubbleScope;
  isLocal?: boolean;
}

export interface CafeEngineHandle {
  setLocalSessionId: (sessionId: string) => void;
  syncPlayers: (players: SyncedPlayerSnapshot[]) => void;
  syncTables: (tables: SyncedTableSnapshot[]) => void;
  setPersonalRoomTheme: (theme: PersonalRoomThemeState | null) => void;
  pushChatBubble: (bubble: FloatingChatBubbleInput) => void;
  setJoystickVector: (vx: number, vy: number) => void;
  triggerNearbyInteract: () => void;
  setPaused: (paused: boolean) => void;
  setMaxFps: (fps: number) => void;
  resetInput: () => void;
  destroy: () => void;
}
