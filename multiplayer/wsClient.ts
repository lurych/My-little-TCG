import { getStoredAuthToken } from '../auth/authClient';
import type { DeckList } from '../types/card';
import type { BlockedChatUser, ChatChannelType, ChatMessage } from '../types/chat';
import type { GameAction, GameState } from '../types/game';
import type {
  ConnectionDiagnosticsSnapshot,
  CustomRoomFormat,
  CustomRoomSummary,
  CustomRoomVisibility,
  MatchResultSummaryPayload,
  RematchOfferPayload,
} from '../types/multiplayerHub';
import type { PonyAvatar } from '../types/rpg';
import type { MatchInviteRecord, PlayerPresenceInfo, PublicPlayerProfile, SocialNotification } from '../types/social';
import { type ConnectionFailureCategory, stabilityMonitor } from '../utils/stabilityMonitor';

export type MultiplayerStatus =
  | 'disconnected'
  | 'connecting'
  | 'reconnecting'
  | 'connected'
  | 'queued'
  | 'waiting_room'
  | 'in_match'
  | 'spectating'
  | 'server_unavailable'
  | 'error';

export interface ActiveMatchRecoverySession {
  roomCode: string;
  reconnectToken: string;
  savedAt: number;
}

const MATCH_RECOVERY_STORAGE_KEY = 'legends_of_equestria_active_match_v1';
const MATCH_RECOVERY_TTL_MS = 25 * 60_000;
const MAX_RECONNECT_ATTEMPTS = 8;
const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 15_000;
const HEARTBEAT_INTERVAL_MS = 20_000;
const PONG_TIMEOUT_MS = 10_000;

export function saveActiveMatchRecovery(roomCode: string, reconnectToken: string): void {
  if (typeof window === 'undefined') return;
  const payload: ActiveMatchRecoverySession = {
    roomCode,
    reconnectToken,
    savedAt: Date.now(),
  };
  const serialized = JSON.stringify(payload);
  try {
    window.sessionStorage?.setItem(MATCH_RECOVERY_STORAGE_KEY, serialized);
  } catch {
    // best-effort
  }
  try {
    window.localStorage?.setItem(MATCH_RECOVERY_STORAGE_KEY, serialized);
  } catch {
    // best-effort
  }
}

export function loadActiveMatchRecovery(): ActiveMatchRecoverySession | null {
  if (typeof window === 'undefined') return null;
  const readStore = (getStore: () => Storage | undefined): ActiveMatchRecoverySession | null => {
    try {
      const store = getStore();
      if (!store) return null;
      const raw = store.getItem(MATCH_RECOVERY_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<ActiveMatchRecoverySession>;
      if (
        !parsed ||
        typeof parsed.roomCode !== 'string' ||
        typeof parsed.reconnectToken !== 'string' ||
        typeof parsed.savedAt !== 'number'
      ) {
        store.removeItem(MATCH_RECOVERY_STORAGE_KEY);
        return null;
      }
      if (Date.now() - parsed.savedAt > MATCH_RECOVERY_TTL_MS) {
        store.removeItem(MATCH_RECOVERY_STORAGE_KEY);
        return null;
      }
      return {
        roomCode: parsed.roomCode,
        reconnectToken: parsed.reconnectToken,
        savedAt: parsed.savedAt,
      };
    } catch {
      return null;
    }
  };
  return readStore(() => window.sessionStorage) ?? readStore(() => window.localStorage);
}

export function clearActiveMatchRecovery(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(MATCH_RECOVERY_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    window.localStorage?.removeItem(MATCH_RECOVERY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function computeReconnectDelayMs(attemptNumber: number): number {
  const safeAttempt = Math.max(1, attemptNumber);
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, safeAttempt - 1));
}

export interface MultiplayerCallbacks {
  onStatusChange: (status: MultiplayerStatus, detail?: string, failureCategory?: ConnectionFailureCategory) => void;
  onRoomCreated: (roomCode: string, room?: CustomRoomSummary) => void;
  onMatchState: (
    state: GameState,
    seatIndex: 0 | 1,
    roomCode: string,
    opponentConnected: boolean,
    meta?: { opponentReconnectDeadlineAt?: number | null; spectatorCount?: number; allowSpectators?: boolean }
  ) => void;
  onError: (message: string, code?: string) => void;
  onSessionExpired?: () => void;
  onCmsContentUpdated?: (payload: {
    version: number;
    publishedAt: number;
    publishedCardArtworkCount: number;
  }) => void;
  onRoomLobbyUpdate?: (room: CustomRoomSummary) => void;
  onMatchFound?: (payload: { roomCode: string; mode: string; opponentName: string; opponentElo: number }) => void;
  onQueueTimeout?: (message: string) => void;
  onSpectatorState?: (payload: {
    roomCode: string;
    state: GameState;
    room: CustomRoomSummary;
    spectatorCount: number;
  }) => void;
  onSpectatorEnded?: (reason: string) => void;
  onMatchResultSummary?: (summary: MatchResultSummaryPayload) => void;
  onRematchOffer?: (offer: RematchOfferPayload) => void;
  onChatHistory?: (payload: {
    channelType: ChatChannelType;
    roomCode?: string;
    messages: ChatMessage[];
    blockedUsers?: BlockedChatUser[];
    requiresAuth?: boolean;
  }) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onChatError?: (message: string, channelType?: ChatChannelType) => void;
  onChatConnectionChange?: (connected: boolean) => void;
  onFriendPresence?: (payload: {
    userId: string;
    previousStatus: string;
    presence: PlayerPresenceInfo;
    profile?: PublicPlayerProfile;
  }) => void;
  onFriendRequestUpdate?: (payload: {
    event: 'received' | 'sent' | 'decline' | 'cancel';
    requestId?: string;
    fromUserId?: string;
    fromDisplayName?: string;
    profile?: PublicPlayerProfile;
  }) => void;
  onFriendListUpdate?: (payload: {
    reason: string;
    userId?: string;
    displayName?: string;
    avatar?: PonyAvatar | null;
  }) => void;
  onMatchInviteUpdate?: (payload: {
    event: 'received' | 'sent' | 'accepted' | 'declined' | 'cancelled' | 'expired';
    invite: MatchInviteRecord;
    actorDisplayName?: string;
  }) => void;
  onInviteJoinRoom?: (roomCode: string, inviteId: string) => void;
  onSocialError?: (message: string) => void;
  onSocialNotification?: (notification: SocialNotification) => void;
  onSocialNotificationsUpdated?: (payload: {
    notifications?: SocialNotification[];
    unreadNotificationsCount?: number;
  }) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private roomCode: string | null = null;
  private reconnectToken: string | null = null;
  private activeInviteToken: string | null = null;
  private lastOpKind: 'idle' | 'create' | 'join' | 'reconnect' = 'idle';
  private roomCreateStatus: 'idle' | 'ok' | 'error' = 'idle';
  private roomCreateDetail: string | undefined = undefined;
  private roomJoinStatus: 'idle' | 'ok' | 'error' = 'idle';
  private roomJoinDetail: string | undefined = undefined;
  private reconnectStatus: 'idle' | 'ok' | 'reconnecting' | 'error' = 'idle';
  private reconnectDetail: string | undefined = undefined;
  private manualClose = false;
  private hasMatchIntent = false;
  private lobbyChatSubscribed = false;
  private inArenaHub = false;
  private manualAway = false;
  private tabHidden = false;
  private socialSessionDesired = false;
  private matchChatRoomCode: string | null = null;
  private authToken: string | null = getStoredAuthToken();
  private authenticatedSession = Boolean(this.authToken);
  private pendingOnOpen: Array<(ws: WebSocket) => void> = [];
  private heartbeatTimer: number | null = null;
  private pongWatchdogTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private lastFailureCategory: ConnectionFailureCategory = 'none';
  private actionSequence = 0;
  private lastActionFingerprint: { key: string; sentAt: number } | null = null;
  private visibilityListenerBound = false;
  private onlineListenerBound = false;
  private lastPingSentAt: number | null = null;
  private lastHeartbeatAt: number | null = null;
  private latencyMs: number | null = null;
  private queuedMode: 'casual' | 'ranked' | null = null;
  private isSpectating = false;
  private spectatingRoomCode: string | null = null;
  private lastSyncAt: number | null = null;
  private syncStatus: 'synced' | 'syncing' | 'stale' | 'idle' = 'idle';
  private serverAvailable = true;
  private lastStatusDetail: string | undefined = undefined;
  private currentStatus: MultiplayerStatus = 'disconnected';

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    if (typeof document !== 'undefined' && !this.visibilityListenerBound) {
      this.visibilityListenerBound = true;
      this.tabHidden = document.visibilityState === 'hidden';
      document.addEventListener('visibilitychange', this.handleVisibilityResume);
    }
    if (typeof window !== 'undefined' && !this.onlineListenerBound) {
      this.onlineListenerBound = true;
      window.addEventListener('online', this.handleBrowserOnline);
    }
  }

  private get effectiveAway(): boolean {
    return this.manualAway || this.tabHidden;
  }

  private emitStatus(status: MultiplayerStatus, detail?: string, failureCategory: ConnectionFailureCategory = 'none'): void {
    this.currentStatus = status;
    this.lastStatusDetail = detail;
    this.lastFailureCategory = failureCategory;
    if (status === 'server_unavailable') {
      this.serverAvailable = false;
    } else if (status === 'connected' || status === 'in_match' || status === 'waiting_room' || status === 'queued' || status === 'spectating') {
      this.serverAvailable = true;
    }
    stabilityMonitor.setContext({
      connectionStatus: status,
      connectionFailure: failureCategory,
      roomCode: this.roomCode,
    });
    this.callbacks.onStatusChange(status, detail, failureCategory);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearPongWatchdog(): void {
    if (this.pongWatchdogTimer !== null) {
      window.clearTimeout(this.pongWatchdogTimer);
      this.pongWatchdogTimer = null;
    }
  }

  private handleBrowserOnline = (): void => {
    if (this.manualClose) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    // Reset backoff budget when browser regains connectivity
    this.reconnectAttempts = 0;
    this.manualReconnect();
  };

  private handleVisibilityResume = (): void => {
    if (typeof document === 'undefined') return;
    const nextHidden = document.visibilityState === 'hidden';
    this.tabHidden = nextHidden;

    if (nextHidden) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.hasAuth()) {
        this.safeSend(this.ws, { type: 'PRESENCE_UPDATE', away: true });
      }
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.hasAuth()) {
      this.safeSend(this.ws, { type: 'PRESENCE_UPDATE', away: this.effectiveAway });
      // Verify connection liveness immediately upon tab wake
      this.sendHeartbeatPing(this.ws);
      return;
    }

    if (this.manualClose) return;
    this.reconnectAttempts = 0;
    if (this.roomCode && this.reconnectToken) {
      this.attemptReconnect();
      return;
    }
    if (this.lobbyChatSubscribed) {
      this.subscribeLobbyChat();
      return;
    }
    if (this.socialSessionDesired && this.hasAuth()) {
      this.connectSocialSession();
    }
  };

  private sendHeartbeatPing(ws: WebSocket): void {
    if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
    this.lastPingSentAt = Date.now();
    this.safeSend(ws, { type: 'PING' });
    this.clearPongWatchdog();
    this.pongWatchdogTimer = window.setTimeout(() => {
      if (this.ws === ws && ws.readyState === WebSocket.OPEN) {
        stabilityMonitor.recordError({
          source: 'multiplayer',
          scope: 'ws_heartbeat',
          error: 'WebSocket heartbeat timeout (no PONG received). Reconnecting cleanly.',
        });
        try {
          ws.close(4000, 'Heartbeat timeout');
        } catch {
          // ignore
        }
      }
    }, PONG_TIMEOUT_MS);
  }

  private startHeartbeat(ws: WebSocket): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendHeartbeatPing(ws);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    this.clearPongWatchdog();
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/multiplayer`;
  }

  private safeSend(ws: WebSocket | null, payload: unknown): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private hasAuth(): boolean {
    return Boolean(this.authToken || this.authenticatedSession);
  }

  private sendAuthSession(ws: WebSocket): void {
    const liveToken = getStoredAuthToken();
    if (liveToken) {
      this.authToken = liveToken;
      this.authenticatedSession = true;
    }
    if (this.authToken) {
      this.safeSend(ws, { type: 'AUTH_SESSION', token: this.authToken });
    } else if (this.authenticatedSession) {
      this.safeSend(ws, { type: 'AUTH_SESSION', useCookie: true });
    }
  }

  private scheduleControlledReconnect(kind: 'match' | 'social'): void {
    if (this.manualClose) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      stabilityMonitor.recordWsDisconnect('temporary_disconnect');
      if (this.hasMatchIntent || kind === 'match') {
        this.emitStatus(
          'error',
          'You appear to be offline. Connection will resume automatically once network returns.',
          'temporary_disconnect'
        );
      }
      return;
    }

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      stabilityMonitor.recordWsDisconnect('server_unavailable');
      this.serverAvailable = false;
      this.syncStatus = 'stale';
      if (this.hasMatchIntent || kind === 'match') {
        this.emitStatus(
          'server_unavailable',
          'Unable to reach the multiplayer server after multiple attempts. Tap Retry Connection when ready.',
          'server_unavailable'
        );
      }
      return;
    }

    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    const delayMs = computeReconnectDelayMs(this.reconnectAttempts);
    stabilityMonitor.recordReconnectAttempt(this.reconnectAttempts, kind);

    if (kind === 'match') {
      this.syncStatus = 'syncing';
      this.emitStatus(
        'reconnecting',
        `Connection interrupted — reconnecting (attempt ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`,
        'temporary_disconnect'
      );
    }

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualClose) return;
      if (kind === 'match' && this.roomCode && this.reconnectToken) {
        this.attemptReconnect();
      } else if (this.lobbyChatSubscribed) {
        this.subscribeLobbyChat();
      } else if (this.socialSessionDesired && this.hasAuth()) {
        this.connectSocialSession();
      }
    }, delayMs);
  }

  private ensureSocket(onOpen: (ws: WebSocket) => void, withMatchIntent = false): void {
    this.manualClose = false;
    this.clearReconnectTimer();
    if (withMatchIntent) {
      this.hasMatchIntent = true;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      onOpen(this.ws);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      // Reuse the in-flight WebSocket instead of spawning a duplicate socket
      this.pendingOnOpen.push(onOpen);
      if (withMatchIntent) {
        this.emitStatus('connecting', 'Connecting to multiplayer server...');
      }
      return;
    }

    this.pendingOnOpen = [onOpen];
    if (withMatchIntent) {
      this.emitStatus('connecting', 'Connecting to multiplayer server...');
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.getWsUrl());
    } catch (err) {
      stabilityMonitor.recordError({
        source: 'multiplayer',
        scope: 'ws_construct',
        error: err,
      });
      if (withMatchIntent) {
        this.emitStatus('error', 'Could not open multiplayer connection.', 'server_unavailable');
      }
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      this.reconnectAttempts = 0;
      this.lastFailureCategory = 'none';
      this.serverAvailable = true;
      this.lastHeartbeatAt = Date.now();
      this.clearReconnectTimer();
      this.startHeartbeat(ws);
      this.sendHeartbeatPing(ws);
      this.sendAuthSession(ws);
      this.callbacks.onChatConnectionChange?.(true);
      if (!this.hasMatchIntent && this.currentStatus === 'disconnected') {
        this.emitStatus('connected', 'Connected to server', 'none');
      }

      if (this.inArenaHub || this.effectiveAway) {
        this.safeSend(ws, {
          type: 'PRESENCE_UPDATE',
          inArenaHub: this.inArenaHub,
          away: this.effectiveAway,
        });
      }
      if (this.lobbyChatSubscribed) {
        this.safeSend(ws, { type: 'JOIN_LOBBY_CHAT' });
      }

      const queued = this.pendingOnOpen.splice(0);
      for (const fn of queued) {
        if (ws.readyState !== WebSocket.OPEN) break;
        fn(ws);
      }
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.clearPongWatchdog();
      try {
        const msg = JSON.parse(ev.data) as {
          type: string;
          code?: string;
          authenticated?: boolean;
          roomCode?: string;
          seatIndex?: 0 | 1;
          reconnectToken?: string;
          inviteToken?: string;
          state?: GameState;
          opponentConnected?: boolean;
          opponentReconnectDeadlineAt?: number | null;
          spectatorCount?: number;
          allowSpectators?: boolean;
          room?: CustomRoomSummary;
          opponentName?: string;
          opponentElo?: number;
          summary?: MatchResultSummaryPayload;
          offer?: RematchOfferPayload;
          message?: string | ChatMessage;
          mode?: string;
          channelType?: ChatChannelType;
          messages?: ChatMessage[];
          blockedUsers?: BlockedChatUser[];
          requiresAuth?: boolean;
          userId?: string;
          previousStatus?: string;
          presence?: PlayerPresenceInfo;
          profile?: PublicPlayerProfile;
          event?: string;
          requestId?: string;
          fromUserId?: string;
          fromDisplayName?: string;
          reason?: string;
          displayName?: string;
          avatar?: PonyAvatar | null;
          invite?: MatchInviteRecord;
          inviteId?: string;
          actorDisplayName?: string;
          notification?: SocialNotification;
          notifications?: SocialNotification[];
          unreadNotificationsCount?: number;
          version?: number;
          publishedAt?: number;
          publishedCardArtworkCount?: number;
        };

        if (msg.type === 'PONG') {
          const now = Date.now();
          this.lastHeartbeatAt = now;
          if (this.lastPingSentAt !== null) {
            this.latencyMs = Math.max(1, now - this.lastPingSentAt);
          }
          return;
        }
        if (msg.type === 'CMS_CONTENT_UPDATED') {
          this.callbacks.onCmsContentUpdated?.({
            version: Number(msg.version ?? 0),
            publishedAt: Number(msg.publishedAt ?? 0),
            publishedCardArtworkCount: Number(msg.publishedCardArtworkCount ?? 0),
          });
          return;
        }
        if (msg.type === 'AUTH_ACK') {
          if (this.hasAuth() && msg.authenticated === false) {
            this.lastFailureCategory = 'auth_failed';
            stabilityMonitor.setContext({ connectionFailure: 'auth_failed' });
            this.callbacks.onSessionExpired?.();
          }
          return;
        }
        if (msg.type === 'FRIEND_PRESENCE' && msg.userId && msg.presence) {
          this.callbacks.onFriendPresence?.({
            userId: msg.userId,
            previousStatus: msg.previousStatus ?? 'offline',
            presence: msg.presence,
            profile: msg.profile,
          });
          return;
        }
        if (msg.type === 'FRIEND_REQUEST_UPDATE' && msg.event) {
          this.callbacks.onFriendRequestUpdate?.({
            event: msg.event as 'received' | 'sent' | 'decline' | 'cancel',
            requestId: msg.requestId,
            fromUserId: msg.fromUserId,
            fromDisplayName: msg.fromDisplayName,
            profile: msg.profile,
          });
          return;
        }
        if (msg.type === 'FRIEND_LIST_UPDATE' && msg.reason) {
          this.callbacks.onFriendListUpdate?.({
            reason: msg.reason,
            userId: msg.userId,
            displayName: msg.displayName,
            avatar: msg.avatar,
          });
          return;
        }
        if (msg.type === 'MATCH_INVITE_UPDATE' && msg.event && msg.invite) {
          this.callbacks.onMatchInviteUpdate?.({
            event: msg.event as 'received' | 'sent' | 'accepted' | 'declined' | 'cancelled' | 'expired',
            invite: msg.invite,
            actorDisplayName: msg.actorDisplayName,
          });
          return;
        }
        if (msg.type === 'SOCIAL_NOTIFICATION' && msg.notification) {
          this.callbacks.onSocialNotification?.(msg.notification);
          return;
        }
        if (msg.type === 'SOCIAL_NOTIFICATIONS_UPDATED') {
          this.callbacks.onSocialNotificationsUpdated?.({
            notifications: msg.notifications,
            unreadNotificationsCount: msg.unreadNotificationsCount,
          });
          return;
        }
        if (msg.type === 'INVITE_JOIN_ROOM' && msg.roomCode) {
          this.callbacks.onInviteJoinRoom?.(msg.roomCode, msg.inviteId ?? '');
          return;
        }
        if (msg.type === 'SOCIAL_ERROR' && typeof msg.message === 'string') {
          this.callbacks.onSocialError?.(msg.message);
          return;
        }
        if (msg.type === 'CHAT_HISTORY' && msg.channelType) {
          this.callbacks.onChatHistory?.({
            channelType: msg.channelType,
            roomCode: msg.roomCode,
            messages: msg.messages ?? [],
            blockedUsers: msg.blockedUsers,
            requiresAuth: msg.requiresAuth,
          });
          return;
        }
        if (msg.type === 'CHAT_MESSAGE' && msg.message && typeof msg.message === 'object') {
          this.callbacks.onChatMessage?.(msg.message as ChatMessage);
          return;
        }
        if (msg.type === 'CHAT_ERROR') {
          const errText = typeof msg.message === 'string' ? msg.message : 'Unable to send chat message.';
          this.callbacks.onChatError?.(errText, msg.channelType);
          return;
        }
        if (msg.type === 'ROOM_CREATED' && msg.roomCode) {
          this.roomCode = msg.roomCode;
          this.reconnectToken = msg.reconnectToken ?? null;
          this.activeInviteToken = msg.inviteToken ?? msg.room?.inviteToken ?? this.activeInviteToken;
          this.queuedMode = null;
          this.isSpectating = false;
          this.spectatingRoomCode = null;
          this.lastSyncAt = Date.now();
          this.syncStatus = 'synced';
          if (this.lastOpKind === 'reconnect') {
            this.reconnectStatus = 'ok';
            this.reconnectDetail = `Restored waiting lobby ${msg.roomCode}`;
          } else {
            this.roomCreateStatus = 'ok';
            this.roomCreateDetail = `Created Room ${msg.roomCode}`;
          }
          if (this.roomCode && this.reconnectToken) {
            saveActiveMatchRecovery(this.roomCode, this.reconnectToken);
          }
          this.emitStatus('waiting_room', `Room ${msg.roomCode}`, 'none');
          this.callbacks.onRoomCreated(msg.roomCode, msg.room);
          if (msg.room) this.callbacks.onRoomLobbyUpdate?.(msg.room);
        } else if (msg.type === 'ROOM_JOINED' && msg.roomCode) {
          this.roomCode = msg.roomCode;
          this.reconnectToken = msg.reconnectToken ?? null;
          this.activeInviteToken = msg.inviteToken ?? msg.room?.inviteToken ?? this.activeInviteToken;
          this.queuedMode = null;
          this.isSpectating = false;
          this.spectatingRoomCode = null;
          this.lastSyncAt = Date.now();
          this.syncStatus = 'synced';
          if (this.lastOpKind === 'reconnect') {
            this.reconnectStatus = 'ok';
            this.reconnectDetail = `Rejoined lobby ${msg.roomCode}`;
          } else {
            this.roomJoinStatus = 'ok';
            this.roomJoinDetail = `Joined Room ${msg.roomCode}`;
          }
          if (this.roomCode && this.reconnectToken) {
            saveActiveMatchRecovery(this.roomCode, this.reconnectToken);
          }
          this.emitStatus('waiting_room', `Room ${msg.roomCode}`, 'none');
          if (msg.room) this.callbacks.onRoomLobbyUpdate?.(msg.room);
        } else if (msg.type === 'ROOM_LOBBY_UPDATE' && msg.room) {
          this.roomCode = msg.room.roomCode;
          if (msg.room.inviteToken) {
            this.activeInviteToken = msg.room.inviteToken;
          }
          this.lastSyncAt = Date.now();
          this.syncStatus = 'synced';
          this.callbacks.onRoomLobbyUpdate?.(msg.room);
        } else if (msg.type === 'QUEUED') {
          this.queuedMode = msg.mode === 'ranked' ? 'ranked' : 'casual';
          this.emitStatus('queued', `Searching ${msg.mode ?? 'casual'} opponent...`, 'none');
        } else if (msg.type === 'QUEUE_LEFT') {
          this.queuedMode = null;
          this.hasMatchIntent = false;
          this.emitStatus('connected', 'Matchmaking cancelled', 'none');
        } else if (msg.type === 'QUEUE_TIMEOUT') {
          this.queuedMode = null;
          this.hasMatchIntent = false;
          const tMsg = typeof msg.message === 'string' ? msg.message : 'Matchmaking timed out.';
          this.emitStatus('connected', tMsg, 'none');
          this.callbacks.onQueueTimeout?.(tMsg);
        } else if (msg.type === 'MATCH_FOUND' && msg.roomCode) {
          this.queuedMode = null;
          this.callbacks.onMatchFound?.({
            roomCode: msg.roomCode,
            mode: msg.mode ?? 'casual',
            opponentName: msg.opponentName ?? 'Opponent',
            opponentElo: msg.opponentElo ?? 1000,
          });
        } else if (msg.type === 'SPECTATOR_STATE' && msg.state && msg.roomCode && msg.room) {
          this.isSpectating = true;
          this.spectatingRoomCode = msg.roomCode;
          this.lastSyncAt = Date.now();
          this.syncStatus = 'synced';
          this.emitStatus('spectating', `Spectating ${msg.roomCode}`, 'none');
          this.callbacks.onSpectatorState?.({
            roomCode: msg.roomCode,
            state: msg.state,
            room: msg.room,
            spectatorCount: msg.spectatorCount ?? 1,
          });
        } else if (msg.type === 'SPECTATOR_ENDED') {
          this.isSpectating = false;
          this.spectatingRoomCode = null;
          this.syncStatus = 'idle';
          this.emitStatus('connected', msg.reason ?? 'Spectating ended', 'none');
          this.callbacks.onSpectatorEnded?.(msg.reason ?? 'Spectating ended.');
        } else if (msg.type === 'MATCH_RESULT_SUMMARY' && msg.summary) {
          this.callbacks.onMatchResultSummary?.(msg.summary);
        } else if (msg.type === 'REMATCH_UPDATE' && msg.offer) {
          this.callbacks.onRematchOffer?.(msg.offer);
        } else if (msg.type === 'MATCH_STATE' && msg.state && msg.seatIndex !== undefined && msg.roomCode) {
          const isNewMatchRoom = this.matchChatRoomCode !== msg.roomCode;
          this.roomCode = msg.roomCode;
          this.reconnectToken = msg.reconnectToken ?? this.reconnectToken;
          this.queuedMode = null;
          this.isSpectating = false;
          this.spectatingRoomCode = null;
          this.lastSyncAt = Date.now();
          this.syncStatus = 'synced';
          if (this.lastOpKind === 'reconnect') {
            this.reconnectStatus = 'ok';
            this.reconnectDetail = `Resumed live match in Room ${msg.roomCode}`;
            this.lastOpKind = 'idle';
          } else if (this.lastOpKind === 'join') {
            this.roomJoinStatus = 'ok';
            this.roomJoinDetail = `Entered live match in Room ${msg.roomCode}`;
            this.lastOpKind = 'idle';
          }
          if (msg.state.phase === 'GAME_OVER') {
            clearActiveMatchRecovery();
          } else if (this.roomCode && this.reconnectToken) {
            saveActiveMatchRecovery(this.roomCode, this.reconnectToken);
          }
          this.emitStatus('in_match', `Room ${msg.roomCode}`, 'none');
          this.callbacks.onMatchState(msg.state, msg.seatIndex, msg.roomCode, Boolean(msg.opponentConnected), {
            opponentReconnectDeadlineAt: msg.opponentReconnectDeadlineAt ?? null,
            spectatorCount: msg.spectatorCount ?? 0,
            allowSpectators: msg.allowSpectators !== false,
          });
          if (isNewMatchRoom && this.hasAuth()) {
            this.matchChatRoomCode = msg.roomCode;
            this.safeSend(ws, { type: 'JOIN_MATCH_CHAT', roomCode: msg.roomCode });
          }
        } else if (msg.type === 'ERROR') {
          const errMsg = typeof msg.message === 'string' ? msg.message : 'Multiplayer server error';
          if (this.lastOpKind === 'create') {
            this.roomCreateStatus = 'error';
            this.roomCreateDetail = errMsg;
          } else if (this.lastOpKind === 'join') {
            this.roomJoinStatus = 'error';
            this.roomJoinDetail = errMsg;
          } else if (this.lastOpKind === 'reconnect') {
            this.reconnectStatus = 'error';
            this.reconnectDetail = errMsg;
          }
          if (
            /expired or not found|invalid reconnect token/i.test(errMsg) ||
            msg.code === 'KICKED_FROM_ROOM' ||
            msg.code === 'HOST_CLOSED_ROOM' ||
            msg.code === 'ROOM_CLOSED_BY_ADMIN'
          ) {
            this.roomCode = null;
            this.reconnectToken = null;
            this.activeInviteToken = null;
            this.hasMatchIntent = false;
            this.queuedMode = null;
            clearActiveMatchRecovery();
            this.emitStatus('error', errMsg, 'match_expired');
          } else if (msg.code === 'SPECTATE_UNAVAILABLE' || msg.code === 'SPECTATE_FORBIDDEN') {
            this.isSpectating = false;
            this.spectatingRoomCode = null;
            this.hasMatchIntent = false;
            this.emitStatus(this.isConnected() ? 'connected' : 'disconnected', errMsg, 'none');
          } else if (!this.roomCode && this.hasMatchIntent) {
            this.emitStatus('error', errMsg, 'temporary_disconnect');
          }
          this.callbacks.onError(errMsg, msg.code);
        }
      } catch (err) {
        stabilityMonitor.recordError({
          source: 'multiplayer',
          scope: 'ws_parse',
          error: err,
        });
        this.callbacks.onError('Malformed server response.');
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.callbacks.onChatConnectionChange?.(false);
      if (this.hasMatchIntent && this.reconnectAttempts === 0) {
        this.emitStatus('error', 'Unable to reach multiplayer server.', 'server_unavailable');
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopHeartbeat();
      this.ws = null;
      this.pendingOnOpen = [];
      this.callbacks.onChatConnectionChange?.(false);

      if (this.manualClose) return;

      if (this.roomCode && this.reconnectToken) {
        stabilityMonitor.recordWsDisconnect('temporary_disconnect');
        this.scheduleControlledReconnect('match');
      } else {
        if (this.hasMatchIntent) {
          this.emitStatus('disconnected', 'Disconnected from multiplayer server.', 'temporary_disconnect');
        }
        if (this.lobbyChatSubscribed || (this.socialSessionDesired && this.hasAuth())) {
          this.scheduleControlledReconnect('social');
        }
      }
    };
  }

  public manualReconnect(): void {
    this.manualClose = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    if (this.roomCode && this.reconnectToken) {
      this.attemptReconnect();
      return;
    }
    if (this.lobbyChatSubscribed) {
      this.subscribeLobbyChat();
      return;
    }
    if (this.socialSessionDesired && this.hasAuth()) {
      this.connectSocialSession();
    }
  }

  public getFailureCategory(): ConnectionFailureCategory {
    return this.lastFailureCategory;
  }

  public getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  public restoreMatchSession(roomCode: string, reconnectToken: string): void {
    this.roomCode = roomCode;
    this.reconnectToken = reconnectToken;
    this.hasMatchIntent = true;
    this.reconnectAttempts = 0;
    this.attemptReconnect();
  }

  public setAuthSession(authenticated: boolean, token: string | null = getStoredAuthToken()): void {
    this.authToken = authenticated ? token : null;
    this.authenticatedSession = authenticated || Boolean(this.authToken);
    this.socialSessionDesired = this.authenticatedSession;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.authToken) {
        this.safeSend(this.ws, { type: 'AUTH_SESSION', token: this.authToken });
      } else if (this.authenticatedSession) {
        this.safeSend(this.ws, { type: 'AUTH_SESSION', useCookie: true });
      } else {
        this.safeSend(this.ws, { type: 'AUTH_SESSION', token: null });
      }
      if (this.lobbyChatSubscribed) {
        this.safeSend(this.ws, { type: 'JOIN_LOBBY_CHAT' });
      }
      if (this.roomCode && this.authenticatedSession) {
        this.matchChatRoomCode = this.roomCode;
        this.safeSend(this.ws, { type: 'JOIN_MATCH_CHAT', roomCode: this.roomCode });
      }
    } else if (this.authenticatedSession) {
      this.reconnectAttempts = 0;
      this.connectSocialSession();
    }
  }

  public setAuthToken(token: string | null): void {
    this.setAuthSession(Boolean(token), token);
  }

  public connectSocialSession(): void {
    this.socialSessionDesired = true;
    this.ensureSocket(() => {
      // Socket open already sends AUTH_SESSION
    }, false);
  }

  public updateArenaPresence(inArenaHub: boolean): void {
    this.inArenaHub = inArenaHub;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.safeSend(this.ws, { type: 'PRESENCE_UPDATE', inArenaHub, away: this.effectiveAway });
    } else if (inArenaHub && this.hasAuth()) {
      this.ensureSocket((ws) => {
        this.safeSend(ws, { type: 'PRESENCE_UPDATE', inArenaHub: true, away: this.effectiveAway });
      }, false);
    }
  }

  public setManualAway(away: boolean): void {
    this.manualAway = away;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.hasAuth()) {
      this.safeSend(this.ws, { type: 'PRESENCE_UPDATE', away: this.effectiveAway });
    }
  }

  public sendMatchInvite(targetUserId: string, deck?: DeckList, roomCode?: string, playmatId?: string): void {
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'SEND_MATCH_INVITE', targetUserId, deck, roomCode, playmatId });
    }, false);
  }

  public respondMatchInvite(inviteId: string, action: 'accept' | 'decline' | 'cancel'): void {
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'RESPOND_MATCH_INVITE', inviteId, inviteAction: action });
    }, false);
  }

  public subscribeLobbyChat(): void {
    this.lobbyChatSubscribed = true;
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'JOIN_LOBBY_CHAT' });
    }, false);
  }

  public unsubscribeLobbyChat(): void {
    this.lobbyChatSubscribed = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.safeSend(this.ws, { type: 'LEAVE_LOBBY_CHAT' });
    }
  }

  public subscribeMatchChat(roomCode: string): void {
    this.matchChatRoomCode = roomCode;
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'JOIN_MATCH_CHAT', roomCode });
    }, false);
  }

  public sendChat(channelType: ChatChannelType, text: string, roomCode?: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    return this.safeSend(this.ws, {
      type: 'SEND_CHAT',
      channelType,
      roomCode,
      text,
    });
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  public createPrivateRoom(
    playerId: string,
    playerName: string,
    deck: DeckList,
    playmatId?: string,
    options?: {
      lobbyMode?: boolean;
      requireInviteToken?: boolean;
      hostStartsUnready?: boolean;
      roomName?: string;
      allowSpectators?: boolean;
    }
  ): void {
    this.reconnectAttempts = 0;
    this.lastOpKind = 'create';
    this.ensureSocket((ws) => {
      this.safeSend(ws, {
        type: 'CREATE_PRIVATE_ROOM',
        playerId,
        playerName,
        deck,
        playmatId,
        lobbyMode: options?.lobbyMode ?? true,
        requireInviteToken: options?.requireInviteToken ?? true,
        hostStartsUnready: options?.hostStartsUnready ?? true,
        roomName: options?.roomName,
        allowSpectators: options?.allowSpectators,
      });
    }, true);
  }

  public joinPrivateRoom(
    roomCode: string,
    playerId: string,
    playerName: string,
    deck: DeckList,
    playmatId?: string,
    options?: { inviteToken?: string | null; password?: string }
  ): void {
    this.reconnectAttempts = 0;
    this.lastOpKind = 'join';
    this.ensureSocket((ws) => {
      this.safeSend(ws, {
        type: 'JOIN_PRIVATE_ROOM',
        roomCode,
        playerId,
        playerName,
        deck,
        playmatId,
        inviteToken: options?.inviteToken ?? undefined,
        password: options?.password ?? undefined,
      });
    }, true);
  }

  public createCustomRoom(params: {
    playerId: string;
    playerName: string;
    deck: DeckList;
    playmatId?: string;
    roomName: string;
    visibility: CustomRoomVisibility;
    password?: string;
    format: CustomRoomFormat;
    allowSpectators: boolean;
    requireInviteToken?: boolean;
    hostStartsUnready?: boolean;
  }): void {
    this.reconnectAttempts = 0;
    this.lastOpKind = 'create';
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'CREATE_CUSTOM_ROOM', ...params });
    }, true);
  }

  public joinCustomRoom(params: {
    roomCode: string;
    playerId: string;
    playerName: string;
    deck: DeckList;
    playmatId?: string;
    password?: string;
    inviteToken?: string | null;
  }): void {
    this.reconnectAttempts = 0;
    this.lastOpKind = 'join';
    this.ensureSocket((ws) => {
      this.safeSend(ws, {
        type: 'JOIN_CUSTOM_ROOM',
        ...params,
        inviteToken: params.inviteToken ?? undefined,
      });
    }, true);
  }

  public updateRoomDeck(deck: DeckList, playmatId?: string, roomCode?: string): void {
    const targetCode = roomCode ?? this.roomCode;
    if (!targetCode) return;
    this.safeSend(this.ws, {
      type: 'UPDATE_ROOM_DECK',
      roomCode: targetCode,
      deck,
      playmatId,
    });
  }

  public updateRoomSettings(params: {
    roomCode?: string;
    roomName?: string;
    visibility?: CustomRoomVisibility;
    password?: string;
    format?: CustomRoomFormat;
    allowSpectators?: boolean;
  }): void {
    this.safeSend(this.ws, { type: 'UPDATE_ROOM_SETTINGS', roomCode: params.roomCode ?? this.roomCode, ...params });
  }

  public setRoomReady(ready: boolean, roomCode?: string): void {
    this.safeSend(this.ws, { type: 'SET_ROOM_READY', roomCode: roomCode ?? this.roomCode, ready });
  }

  public startRoomMatch(roomCode?: string): void {
    this.safeSend(this.ws, { type: 'START_ROOM_MATCH', roomCode: roomCode ?? this.roomCode });
  }

  public kickRoomPlayer(roomCode?: string): void {
    this.safeSend(this.ws, { type: 'KICK_ROOM_PLAYER', roomCode: roomCode ?? this.roomCode });
  }

  public joinQueue(mode: 'casual' | 'ranked', playerId: string, playerName: string, deck: DeckList, playmatId?: string): void {
    this.reconnectAttempts = 0;
    this.queuedMode = mode;
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'JOIN_QUEUE', mode, playerId, playerName, deck, playmatId });
    }, true);
  }

  public leaveQueue(): void {
    this.queuedMode = null;
    this.hasMatchIntent = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.safeSend(this.ws, { type: 'LEAVE_QUEUE' });
    }
    this.emitStatus(this.isConnected() ? 'connected' : 'disconnected', undefined, 'none');
  }

  public spectateRoom(roomCode: string): void {
    this.reconnectAttempts = 0;
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'SPECTATE_ROOM', roomCode });
    }, true);
  }

  public leaveSpectate(): void {
    this.isSpectating = false;
    this.spectatingRoomCode = null;
    this.hasMatchIntent = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.safeSend(this.ws, { type: 'LEAVE_SPECTATE' });
    }
    this.emitStatus(this.isConnected() ? 'connected' : 'disconnected', undefined, 'none');
  }

  public requestRematch(roomCode?: string): void {
    const code = roomCode ?? this.roomCode;
    if (!code) return;
    this.safeSend(this.ws, { type: 'REQUEST_REMATCH', roomCode: code });
  }

  public respondRematch(action: 'accept' | 'decline', roomCode?: string): void {
    const code = roomCode ?? this.roomCode;
    if (!code) return;
    this.safeSend(this.ws, { type: 'RESPOND_REMATCH', roomCode: code, rematchAction: action });
  }

  public getDiagnosticsSnapshot(): ConnectionDiagnosticsSnapshot {
    const wsOpen = Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
    const wsConnecting = Boolean(this.ws && this.ws.readyState === WebSocket.CONNECTING);
    let wsState: ConnectionDiagnosticsSnapshot['wsState'] = 'disconnected';
    if (this.currentStatus === 'server_unavailable') {
      wsState = 'server_unavailable';
    } else if (wsOpen) {
      wsState = 'connected';
    } else if (this.reconnectAttempts > 0) {
      wsState = 'reconnecting';
    } else if (wsConnecting || this.currentStatus === 'connecting') {
      wsState = 'connecting';
    }
    return {
      wsState,
      serverAvailable: this.serverAvailable,
      websocketReady: wsOpen,
      latencyMs: this.latencyMs,
      lastHeartbeatAt: this.lastHeartbeatAt,
      reconnectAttempts: this.reconnectAttempts,
      activeRoomCode: this.isSpectating ? this.spectatingRoomCode : this.roomCode,
      activeInviteTokenPresent: Boolean(this.activeInviteToken),
      hasRecoveryToken: Boolean(this.reconnectToken || loadActiveMatchRecovery()),
      queuedMode: this.queuedMode,
      isSpectating: this.isSpectating,
      syncStatus: this.syncStatus,
      lastSyncAt: this.lastSyncAt,
      roomCreateStatus: this.roomCreateStatus,
      roomCreateDetail: this.roomCreateDetail,
      roomJoinStatus: this.roomJoinStatus,
      roomJoinDetail: this.roomJoinDetail,
      reconnectStatus: this.reconnectStatus,
      reconnectDetail: this.reconnectDetail,
      detail: this.lastStatusDetail,
    };
  }

  public sendAction(action: GameAction): void {
    if (!this.roomCode || this.isSpectating) return;
    // Prevent accidental rapid double-click duplicate submissions within 250ms
    const fingerprint = `${this.roomCode}:${JSON.stringify(action)}`;
    const now = Date.now();
    if (
      this.lastActionFingerprint &&
      this.lastActionFingerprint.key === fingerprint &&
      now - this.lastActionFingerprint.sentAt < 250
    ) {
      return;
    }
    this.lastActionFingerprint = { key: fingerprint, sentAt: now };
    this.actionSequence += 1;
    const clientActionId = `${this.roomCode}-${this.actionSequence}-${now}`;
    this.safeSend(this.ws, {
      type: 'GAME_ACTION',
      roomCode: this.roomCode,
      action,
      clientActionId,
    });
  }

  public attemptReconnect(): void {
    if (!this.roomCode || !this.reconnectToken) return;
    const roomCode = this.roomCode;
    const reconnectToken = this.reconnectToken;
    this.lastOpKind = 'reconnect';
    this.reconnectStatus = 'reconnecting';
    this.reconnectDetail = `Reconnecting to Room ${roomCode}...`;
    this.syncStatus = 'syncing';
    this.ensureSocket((ws) => {
      this.safeSend(ws, { type: 'RECONNECT', roomCode, reconnectToken });
    }, true);
  }

  public leaveMatch(): void {
    const activeRoom = this.roomCode;
    this.roomCode = null;
    this.reconnectToken = null;
    this.activeInviteToken = null;
    this.matchChatRoomCode = null;
    this.queuedMode = null;
    this.isSpectating = false;
    this.spectatingRoomCode = null;
    this.hasMatchIntent = false;
    this.reconnectAttempts = 0;
    this.syncStatus = 'idle';
    this.clearReconnectTimer();
    clearActiveMatchRecovery();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.safeSend(this.ws, { type: 'LEAVE_ROOM', roomCode: activeRoom });
    }
    this.emitStatus(this.isConnected() ? 'connected' : 'disconnected', undefined, 'none');
  }

  public disconnect(preserveRecovery = false): void {
    this.manualClose = true;
    this.hasMatchIntent = false;
    this.lobbyChatSubscribed = false;
    this.matchChatRoomCode = null;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.pendingOnOpen = [];
    const currentWs = this.ws;
    const activeRoom = this.roomCode;
    this.ws = null;
    this.roomCode = null;
    this.reconnectToken = null;
    this.activeInviteToken = null;
    if (!preserveRecovery) {
      clearActiveMatchRecovery();
    }
    this.callbacks.onChatConnectionChange?.(false);

    if (currentWs) {
      if (!preserveRecovery && currentWs.readyState === WebSocket.OPEN) {
        try {
          currentWs.send(JSON.stringify({ type: 'LEAVE_ROOM', roomCode: activeRoom }));
        } catch {
          // Ignore send errors on closing socket
        }
      }
      currentWs.onopen = null;
      currentWs.onmessage = null;
      currentWs.onerror = null;
      currentWs.onclose = null;
      if (currentWs.readyState === WebSocket.OPEN || currentWs.readyState === WebSocket.CONNECTING) {
        currentWs.close();
      }
    }
    this.emitStatus('disconnected', undefined, 'none');
  }

  public destroy(): void {
    // Preserve saved room/match recovery token on unmount/page reload so reopening resumes seamlessly
    this.disconnect(true);
    if (typeof document !== 'undefined' && this.visibilityListenerBound) {
      document.removeEventListener('visibilitychange', this.handleVisibilityResume);
      this.visibilityListenerBound = false;
    }
    if (typeof window !== 'undefined' && this.onlineListenerBound) {
      window.removeEventListener('online', this.handleBrowserOnline);
      this.onlineListenerBound = false;
    }
  }
}
