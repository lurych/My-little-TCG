import type { PonyAvatar } from './rpg.ts';

export type MultiplayerHubTab = 'arena' | 'friends' | 'rankings' | 'tournaments' | 'ai_practice' | 'history';
export type CustomRoomVisibility = 'public' | 'private';
export type CustomRoomFormat = 'casual' | 'ranked_unrated' | 'tournament';

export interface CustomRoomParticipant {
  seatIndex: 0 | 1;
  userId?: string;
  playerId: string;
  displayName: string;
  deckName: string;
  mainCharacterId: string;
  elo: number;
  rankTierName: string;
  ready: boolean;
  connected: boolean;
  playmatId?: string;
  sleeveId?: string;
  avatar?: Partial<PonyAvatar> | null;
}

export interface CustomRoomSummary {
  roomCode: string;
  roomName: string;
  visibility: CustomRoomVisibility;
  hasPassword: boolean;
  format: CustomRoomFormat;
  deckRequirement: 'official_70';
  allowSpectators: boolean;
  maxPlayers: 2;
  hostUserId?: string;
  hostPlayerId: string;
  hostDisplayName: string;
  status: 'waiting' | 'in_match' | 'finished';
  players: CustomRoomParticipant[];
  spectatorCount: number;
  createdAt: number;
  startedAt?: number;
  tournamentId?: string;
  tournamentMatchId?: string;
  tournamentName?: string;
  isInvited?: boolean;
  /** Secure invitation token — ONLY included for authorized room participants (never public room listings). */
  inviteToken?: string;
  inviteExpiresAt?: number;
  requireInviteToken?: boolean;
  autoStartOnJoin?: boolean;
}

export interface InviteValidationResult {
  valid: boolean;
  reason:
    | 'ok'
    | 'not_found'
    | 'expired'
    | 'invalid_token'
    | 'room_full'
    | 'in_progress'
    | 'already_seated';
  message: string;
  room?: {
    roomCode: string;
    roomName: string;
    hostName: string;
    hostConnected: boolean;
    hasPassword: boolean;
    requireInviteToken: boolean;
    format: CustomRoomFormat;
    allowSpectators: boolean;
    playersCount: number;
    status: 'waiting' | 'in_match' | 'finished';
    inviteExpiresAt?: number;
  };
}

export interface ServerMultiplayerDiagnostics {
  ok: boolean;
  serverTime: number;
  uptimeSec: number;
  websocketServerReady: boolean;
  connectedSockets: number;
  activeRooms: number;
  waitingRooms: number;
  activeMatches: number;
  persistence: {
    writable: boolean;
    fileExists: boolean;
    lastSavedAt: number | null;
    lastError: string | null;
  };
  auth: {
    authenticated: boolean;
    userId: string | null;
    displayName: string | null;
  };
  security: {
    inviteTokenEnforcement: boolean;
    serverAuthoritativeEngine: boolean;
    privateZoneRedaction: boolean;
    duplicateSeatGuard: boolean;
  };
}

export interface MatchmakingQueueStatus {
  queuedCasual: number;
  queuedRanked: number;
  activeMatches: number;
  activePublicRooms: number;
  spectatableMatches: number;
  onlinePlayers: number;
  avgWaitSecCasual: number | null;
  avgWaitSecRanked: number | null;
}

export interface RankTierDef {
  id: string;
  name: string;
  minElo: number;
  colorHex: string;
  badgeClass: string;
}

export interface RankedEloConfig {
  initialElo: number;
  kFactor: number;
  floorElo: number;
  softResetFactor: number;
  disconnectGraceMs: number;
  queueTimeoutMs: number;
  tiers: RankTierDef[];
}

export interface CompetitiveSeasonStanding {
  rank: number;
  userId: string;
  displayName: string;
  elo: number;
  peakElo: number;
  rankTierName: string;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
}

export interface CompetitiveSeasonRecord {
  id: string;
  number: number;
  name: string;
  description: string;
  startDate: number;
  endDate: number;
  status: 'upcoming' | 'active' | 'completed';
  championUserId?: string;
  championDisplayName?: string;
  topStandings?: CompetitiveSeasonStanding[];
  rewardsDistributed?: boolean;
  createdAt: number;
}

export interface VerifiedMatchPlayerSnapshot {
  seatIndex: 0 | 1;
  userId?: string;
  playerId: string;
  displayName: string;
  deckName: string;
  mainCharacterId: string;
  storyStage: number;
  eloBefore?: number;
  eloDelta?: number;
  eloAfter?: number;
  rankTierAfter?: string;
}

export type VerifiedMatchMode = 'casual' | 'ranked' | 'private' | 'custom' | 'tournament';

export interface VerifiedMatchRecord {
  matchId: string;
  roomCode: string;
  mode: VerifiedMatchMode;
  status: 'completed' | 'abandoned' | 'cancelled';
  seasonId?: string;
  tournamentId?: string;
  tournamentName?: string;
  tournamentMatchId?: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  turns: number;
  winnerSeat: 0 | 1 | null;
  winnerUserId?: string;
  winReason: string;
  players: [VerifiedMatchPlayerSnapshot, VerifiedMatchPlayerSnapshot];
}

export interface PlayerCompetitiveStats {
  userId: string;
  displayName: string;
  currentElo: number;
  peakElo: number;
  rankTier: RankTierDef;
  peakRankTier: RankTierDef;
  seasonId: string;
  seasonName: string;
  seasonElo: number;
  seasonPeakElo: number;
  seasonWins: number;
  seasonLosses: number;
  seasonDraws: number;
  totalMpMatches: number;
  mpWins: number;
  mpLosses: number;
  mpDraws: number;
  rankedMatches: number;
  rankedWins: number;
  winRate: number;
  currentWinStreak: number;
  currentLossStreak: number;
  bestWinStreak: number;
  favouriteDeckName: string | null;
  favouriteCardId: string | null;
  favouriteCardName: string | null;
  tournamentsEntered: number;
  tournamentsWon: number;
  recentMatches: VerifiedMatchRecord[];
}

export type TournamentFormat = 'single_elimination' | 'double_elimination' | 'round_robin';
export type TournamentStatus = 'draft' | 'upcoming' | 'active' | 'completed' | 'cancelled' | 'archived';

export interface TournamentParticipant {
  userId: string;
  displayName: string;
  eloAtEntry: number;
  registeredAt: number;
  seed?: number;
  wins: number;
  losses: number;
  eliminated: boolean;
}

export interface TournamentMatchNode {
  id: string;
  round: number;
  bracket: 'winners' | 'losers' | 'grand_final' | 'round_robin';
  position: number;
  player0UserId?: string;
  player0Name?: string;
  player1UserId?: string;
  player1Name?: string;
  winnerUserId?: string;
  loserUserId?: string;
  status: 'pending' | 'ready' | 'in_progress' | 'completed' | 'bye';
  roomCode?: string;
  matchId?: string;
  completedAt?: number;
}

export interface TournamentStanding {
  placement: number;
  userId: string;
  displayName: string;
  wins: number;
  losses: number;
}

export interface TournamentRecord {
  id: string;
  name: string;
  description: string;
  format: TournamentFormat;
  status: TournamentStatus;
  maxParticipants: number;
  minParticipants: number;
  deckRules: 'official_70';
  registrationOpensAt: number;
  registrationClosesAt: number;
  startsAt: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  rewardBitsFirst: number;
  rewardBitsParticipant: number;
  participants: TournamentParticipant[];
  matches: TournamentMatchNode[];
  championUserId?: string;
  championDisplayName?: string;
  standings?: TournamentStanding[];
}

export interface TournamentChampionHistoryEntry {
  tournamentId: string;
  tournamentName: string;
  format: TournamentFormat;
  championUserId: string;
  championDisplayName: string;
  participantCount: number;
  completedAt: number;
}

export interface SpectatableMatchSummary {
  roomCode: string;
  roomName: string;
  mode: VerifiedMatchMode;
  player0Name: string;
  player1Name: string;
  player0Elo: number;
  player1Elo: number;
  player0UserId?: string;
  player1UserId?: string;
  storyStage0: number;
  storyStage1: number;
  turnNumber: number;
  phase: string;
  spectatorCount: number;
  startedAt: number;
  tournamentName?: string;
}

export interface MatchResultSummaryPayload {
  matchId: string;
  roomCode: string;
  mode: VerifiedMatchMode;
  winnerSeat: 0 | 1 | null;
  winReason: string;
  durationSec: number;
  turns: number;
  players: [VerifiedMatchPlayerSnapshot, VerifiedMatchPlayerSnapshot];
  tournamentId?: string;
  tournamentName?: string;
  tournamentProgressionNote?: string;
  newlyUnlockedAchievements?: Array<{ id: string; title: string; rewardBits: number }>;
  newlyUnlockedCosmetics?: string[];
}

export interface RematchOfferPayload {
  roomCode: string;
  fromUserId?: string;
  fromPlayerId: string;
  fromDisplayName: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  expiresAt: number;
  newRoomCode?: string;
}

export interface ConnectionDiagnosticsSnapshot {
  wsState: 'disconnected' | 'connecting' | 'reconnecting' | 'connected' | 'server_unavailable';
  serverAvailable: boolean;
  websocketReady?: boolean;
  lastHeartbeatAt: number | null;
  latencyMs: number | null;
  reconnectAttempts: number;
  activeRoomCode: string | null;
  activeInviteTokenPresent?: boolean;
  hasRecoveryToken?: boolean;
  isSpectating: boolean;
  queuedMode: 'casual' | 'ranked' | null;
  syncStatus: 'idle' | 'synced' | 'syncing' | 'stale';
  lastSyncAt: number | null;
  roomCreateStatus?: 'idle' | 'ok' | 'error';
  roomCreateDetail?: string;
  roomJoinStatus?: 'idle' | 'ok' | 'error';
  roomJoinDetail?: string;
  reconnectStatus?: 'idle' | 'ok' | 'reconnecting' | 'error';
  reconnectDetail?: string;
  detail?: string;
}

export interface MultiplayerErrorLogEntry {
  id: string;
  timestamp: number;
  scope: string;
  message: string;
  roomCode?: string;
  userId?: string;
}

export interface DevMultiplayerMonitorSnapshot {
  serverHealthy: boolean;
  uptimeSec: number;
  connectedSockets: number;
  onlineAuthenticatedUsers: number;
  activeRoomsCount: number;
  activeMatchesCount: number;
  totalSpectators: number;
  queueStats: MatchmakingQueueStatus;
  activeRooms: CustomRoomSummary[];
  recentErrors: MultiplayerErrorLogEntry[];
  activeSeason: CompetitiveSeasonRecord;
  eloConfig: RankedEloConfig;
}
