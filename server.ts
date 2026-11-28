import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { cardDB } from './src/data/cards/cardDatabase.ts';
import {
  DEFAULT_PLAYMAT_ID,
  findPlaymatSpec,
  isPlaymatUnlocked,
  PLAYMAT_CATALOG,
} from './src/data/cosmetics/playmatCatalog.ts';
import {
  isKnownSleeveId,
  isSleeveOwned,
  STARTER_SLEEVE_ID,
} from './src/data/cosmetics/sleeveCatalog.ts';
import {
  buildCharacterSleevesAdminOverview,
  runCharacterSleevesVerificationSuite,
} from './src/server/characterSleevesAdmin.ts';
import { verifyFirebaseIdToken } from './src/server/firebaseTokenVerifier.ts';
import {
  getRoomPersistenceHealth,
  loadActiveRoomsSnapshot,
  saveActiveRoomsSnapshot,
  WAITING_ROOM_TTL_MS,
  type PersistedMultiplayerRoom,
} from './src/server/multiplayerRoomPersistence.ts';
import { applyPublishedCmsBundle } from './src/game/cmsRuntimeRegistry.ts';
import { validateDeck } from './src/engine/deckValidation.ts';
import { applyAction, createMatch, getLegalActions, redactStateForPlayer, redactStateForSpectator } from './src/engine/gameEngine.ts';
import { isValidLaneIndex } from './src/engine/laneSystem.ts';
import {
  addSocialNotificationForUser,
  appendLobbyChatMessage,
  appendMatchChatMessage,
  areUsersFriends,
  blockChatUserByToken,
  changeUserPasswordByToken,
  deleteMatchChatRoom,
  executeAuthoritativeRewardAction,
  getAccountPublicAvatar,
  getAccountSaveByUserId,
  getAccountsForDevMultiplayer,
  getBlockedUsersByToken,
  getFriendUserIds,
  getLobbyChatHistoryForUser,
  getMatchChatHistoryForUser,
  getModerationReportsForDev,
  getPublicProfileByToken,
  getPublicProfileForUsers,
  getSocialSnapshotByToken,
  getUserByToken,
  grantMultiplayerAchievementsToAccount,
  grantPlaymatToAccount,
  hasMatchChatHistory,
  isPlayerStatusVisibleToOther,
  isUserBlockedByAccount,
  listAccountsSummaryForDev,
  loginOrCreateFirebaseUser,
  loginUser,
  logoutToken,
  markNotificationsReadByToken,
  registerUser,
  removeFriendByToken,
  respondFriendRequestByToken,
  searchPlayersByToken,
  sendFriendRequestByToken,
  submitChatReportByToken,
  submitPlayerReportByToken,
  syncAccountDailyTasksByToken,
  toggleFavoriteFriendByToken,
  unblockChatUserByToken,
  updateAccountProfileByToken,
  updateAccountSave,
  upsertAccountDeck,
} from './src/server/accountStore.ts';
import {
  advanceTournamentMatchResult,
  bindRoomToTournamentMatch,
  createTournament,
  getActiveSeason,
  getAllSeasons,
  getLeaderboard,
  getPastTournamentChampions,
  getPlayerCompetitiveStats,
  getPlayerElo,
  getRankedEloConfig,
  getRecentMultiplayerErrors,
  getTournamentById,
  getVerifiedMatchHistory,
  listTournaments,
  recordMultiplayerError,
  recordVerifiedMatchOutcome,
  registerForTournament,
  resolveRankTier,
  startNewCompetitiveSeason,
  startTournamentBracket,
  updateRankedEloConfig,
  updateTournament,
  withdrawFromTournament,
} from './src/server/multiplayerStore.ts';
import { getAuthoritativeNowMs } from './src/game/dailyTaskManager.ts';
import {
  PLAYTEST_ANNOUNCEMENTS,
  PLAYTEST_BUILD_DATE,
  PLAYTEST_VERSION,
  type PlaytestReportPayload,
} from './src/data/playtestConfig.ts';
import { submitPlaytestReport } from './src/server/playtestStore.ts';
import {
  buildCardLibraryInventory,
  buildCardLibraryManifestExport,
  buildCentralCardImageRegistryPayload,
  cancelCardLibraryBackupJob,
  correctCardImageMapping,
  executeCardLibraryRestore,
  getCardLibraryBackupJob,
  getCardLibraryMigrationStatus,
  getCardLibraryTempUploadDir,
  inspectUploadedBackupZip,
  listCardLibraryBackups,
  resolveCardLibraryBackupDownload,
  runControlledStorageMigration,
  startCardLibraryBackupJob,
  verifyCompleteCardLibrary,
} from './src/server/cardLibraryPreservationStore.ts';
import type {
  CardLibraryBackupMode,
  CardLibraryRestoreConflictPolicy,
  CardLibraryRestoreMode,
} from './src/types/cardLibraryPreservation.ts';
import {
  bulkApproveExactMatches,
  controlBulkRecoveryJob,
  createOrAppendPcFilesSession,
  createPcRecoverySessionFromZip,
  executePcRecoverySession,
  getBulkRecoveryJob,
  getCandidateReviewItem,
  getPcRecoverySession,
  importApprovedCardArtwork,
  listCandidateReviewQueue,
  listPcRecoverySessions,
  markCardIntentionallyUnavailable,
  readPcStagedEntryImage,
  rejectCandidateForCard,
  repairBrokenInGameArtworkReferences,
  scanEntireCardDatabase,
  searchExternalSourcesForCardAndStore,
  startBulkRecoveryJob,
  updatePcRecoveryEntryMapping,
  verifyInGameCardArtwork,
} from './src/server/cardArtworkRecoveryStore.ts';
import { loadRecoveryAttributionMap } from './src/server/cardArtworkAttributionStore.ts';
import { downloadAllowedExternalImage } from './src/server/externalCardSources.ts';
import type {
  ArtworkOriginSource,
  PcImportRestoreMode,
  RecoveryConfidenceLevel,
} from './src/types/cardArtworkRecovery.ts';
import {
  claimFirstRunDevPasscode,
  createDevBackup,
  createSandboxRoom,
  deleteSandboxRoom,
  getAllCardOverrides,
  getContentOverrides,
  getDevAuthMode,
  getDevCentreCounts,
  inspectSandboxRoom,
  listDevAuditLog,
  listDevBackups,
  listDevImportHistory,
  listSandboxRooms,
  loginDevWithPasscode,
  markImportHistoryReverted,
  previewDevBackupRestore,
  recordDevImportHistory,
  restoreDevBackup,
  revertCardOverride,
  revokeDevToken,
  rotateClaimedDevPasscode,
  saveCardOverride,
  saveContentOverrides,
  stepSandboxRoomAction,
  verifyDevToken,
} from './src/server/devCentreStore.ts';
import {
  computeCmsPublishDiff,
  deleteOrArchiveCmsAsset,
  discardCmsDraftChanges,
  getCmsDeveloperState,
  getCmsDraftBundle,
  getPublishedCardArtworkPayload,
  getPublishedCmsBundle,
  getPublishedCmsVersionInfo,
  getSharedArtworkMirrorEnvironmentStatus,
  listCmsPublishVersions,
  loadCmsAssetsIndex,
  publishCmsDraftToGame,
  readCmsAssetBinary,
  removeSharedCardArtworkDraft,
  rollbackCmsToVersion,
  runSharedCardArtworkSyncAudit,
  saveCmsDraftPatch,
  updateOrReplaceCmsAsset,
  uploadCmsAsset,
  uploadSharedCardArtwork,
  validateCmsDraft,
} from './src/server/cmsStore.ts';
import type {
  SharedArtworkLivePlayerCardCheck,
  SharedArtworkLivePlayerTestReport,
} from './src/types/devCentre.ts';
import {
  appendProjectChangeLog,
  compareProjectVersions,
  createPreservationDataBackup,
  createProjectCheckpoint,
  exportCheckpointBundle,
  generateAndSaveProjectInventory,
  getProjectPreservationStatus,
  listPreservationDataBackups,
  listProjectChangeLog,
  listProjectCheckpoints,
  previewProjectRestore,
  readProjectRulebookAndInventory,
  restoreProjectSourceCode,
  verifyCheckpointIntegrity,
  verifyPreservationDataBackup,
} from './src/server/projectPreservationStore.ts';
import { abilityRegistry } from './src/engine/abilityRegistry.ts';
import type { ChatChannelType, ChatMessage } from './src/types/chat.ts';
import type { CardArtworkMatchMethod, DeckList, RawKayouCatalog } from './src/types/card.ts';
import type {
  CmsAssetCategory,
  CmsAssetRecord,
  CmsContentMap,
  DevBackupScope,
  DevCardOverride,
  DevContentOverrides,
  DevImportHistoryRecord,
} from './src/types/devCentre.ts';
import type { GameAction, GameState } from './src/types/game.ts';
import type {
  AuthoritativeRewardAction,
  PlayerSaveState,
  PonyAvatar,
  ProfileCustomization,
  SocialPrivacySettings,
} from './src/types/rpg.ts';
import type { MatchInviteRecord, PlayerPresenceInfo, PlayerPresenceStatus } from './src/types/social.ts';
import type {
  CustomRoomFormat,
  CustomRoomSummary,
  CustomRoomVisibility,
  MatchmakingQueueStatus,
  MatchResultSummaryPayload,
  RankedEloConfig,
  RematchOfferPayload,
  SpectatableMatchSummary,
  TournamentFormat,
  TournamentStatus,
  VerifiedMatchMode,
} from './src/types/multiplayerHub.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load official Kayou card catalog into server memory for authoritative rules validation
const catalogPath = path.resolve(process.cwd(), 'public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json');
if (fs.existsSync(catalogPath)) {
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as RawKayouCatalog;
  cardDB.loadFromCatalog(raw);
  const persistedOverrides = getAllCardOverrides();
  if (Object.keys(persistedOverrides).length > 0) {
    cardDB.applyDevOverrides(persistedOverrides);
    abilityRegistry.clearCache();
  }
  console.log(
    `[Server] Loaded ${cardDB.getAllCards().length} official Kayou cards (${Object.keys(persistedOverrides).length} dev overrides active).`
  );
}
// Hydrate server-side catalog registries (including published playmats & unlock rules) from disk
applyPublishedCmsBundle(getPublishedCmsBundle());

interface SeatInfo {
  playerId: string;
  authUserId?: string | null;
  playerName: string;
  deck: DeckList;
  playmatId?: string;
  reconnectToken: string;
  ws: WebSocket | null;
  connected: boolean;
  ready?: boolean;
  disconnectedAt?: number | null;
  reconnectDeadlineAt?: number | null;
}

interface MultiplayerRoom {
  roomCode: string;
  roomName: string;
  mode: VerifiedMatchMode;
  visibility: CustomRoomVisibility;
  format: CustomRoomFormat;
  allowSpectators: boolean;
  autoStartOnJoin: boolean;
  requireInviteToken?: boolean;
  inviteToken?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: number;
  passwordSalt?: string;
  passwordHash?: string;
  seats: [SeatInfo | null, SeatInfo | null];
  spectators: Set<WebSocket>;
  state: GameState | null;
  createdAt: number;
  startedAt?: number;
  lastActivityAt?: number;
  appliedActionIds?: string[];
  matchOutcomeRecorded?: boolean;
  tournamentId?: string;
  tournamentMatchId?: string;
  tournamentName?: string;
  allowedUserIds?: string[];
  allowedTournamentUserIds?: [string, string];
  rematchOffer?: {
    fromSeat: 0 | 1;
    fromUserId?: string;
    fromPlayerId: string;
    fromDisplayName: string;
    status: 'pending' | 'accepted' | 'declined' | 'expired';
    expiresAt: number;
  } | null;
  disconnectTimers?: Partial<Record<0 | 1, NodeJS.Timeout>>;
}

interface SocketChatMeta {
  authToken: string | null;
  userId: string | null;
  inLobbyChat: boolean;
  inArenaHub: boolean;
  away: boolean;
  spectatingRoomCode?: string | null;
  activeRoomCode?: string | null;
  activeSeat?: 0 | 1 | null;
  isAlive: boolean;
  msgTimestamps: number[];
}

function setSocketActiveRoom(
  ws: WebSocket | null | undefined,
  roomCode: string | null,
  seat: 0 | 1 | null
): void {
  if (!ws) return;
  const m = socketMeta.get(ws);
  if (!m) return;
  m.activeRoomCode = roomCode;
  m.activeSeat = seat;
}

const INVITE_TTL_MS = 120_000;
const MAX_ACTIVE_ROOMS = 500;
const MAX_QUEUE_SIZE = 500;
const WS_MAX_PAYLOAD_BYTES = 256 * 1024;
const WS_RATE_WINDOW_MS = 5_000;
const WS_RATE_MAX_MSGS = 80;
const WS_RATE_DISCONNECT_MSGS = 220;

interface RateLimitBucket {
  timestamps: number[];
}

function getClientIp(req: express.Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '').slice(0, 64);
}

function createIpRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  errorMessage: string;
}): express.RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();
  let opsSincePrune = 0;

  return (req, res, next) => {
    const now = Date.now();
    const key = getClientIp(req);
    const bucket = buckets.get(key) ?? { timestamps: [] };
    const active = bucket.timestamps.filter((ts) => now - ts < options.windowMs);

    if (active.length >= options.maxRequests) {
      bucket.timestamps = active;
      buckets.set(key, bucket);
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - active[0])) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.errorMessage });
      return;
    }

    active.push(now);
    bucket.timestamps = active;
    buckets.set(key, bucket);

    opsSincePrune += 1;
    if (opsSincePrune >= 250) {
      opsSincePrune = 0;
      for (const [bKey, bVal] of buckets.entries()) {
        if (bVal.timestamps.every((ts) => now - ts >= options.windowMs)) {
          buckets.delete(bKey);
        }
      }
    }

    next();
  };
}

const rooms = new Map<string, MultiplayerRoom>();
const socketMeta = new Map<WebSocket, SocketChatMeta>();
const userSockets = new Map<string, Set<WebSocket>>();
const lastPresenceByUser = new Map<string, PlayerPresenceStatus>();
const lastPresenceUpdatedAt = new Map<string, number>();
const matchInvites = new Map<string, MatchInviteRecord>();
const casualQueue: Array<{
  playerId: string;
  authUserId?: string | null;
  playerName: string;
  deck: DeckList;
  playmatId?: string;
  ws: WebSocket;
  mode: 'casual' | 'ranked';
  elo: number;
  joinedAt: number;
}> = [];
const recentQueueWaitSecCasual: number[] = [];
const recentQueueWaitSecRanked: number[] = [];
const SERVER_BOOT_MS = Date.now();

function hashRoomPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 32).toString('hex');
}

function verifyRoomPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const actual = Buffer.from(hashRoomPassword(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

const INVITE_ROOM_TTL_MS = 60 * 60 * 1000; // 60 minutes

function makeInviteToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyInviteToken(room: MultiplayerRoom, supplied: string | undefined | null): boolean {
  if (!room.inviteTokenHash || typeof supplied !== 'string') return false;
  const trimmed = supplied.trim();
  if (!trimmed || trimmed.length > 128) return false;
  const actual = Buffer.from(hashInviteToken(trimmed), 'hex');
  const expected = Buffer.from(room.inviteTokenHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function isRoomInviteExpired(room: MultiplayerRoom, now = Date.now()): boolean {
  if (room.state) return false;
  if (typeof room.inviteExpiresAt === 'number' && now > room.inviteExpiresAt) return true;
  const lastAct = room.lastActivityAt ?? room.createdAt;
  return now - lastAct > WAITING_ROOM_TTL_MS && !room.seats.some((s) => Boolean(s?.connected));
}

function persistActiveRoomsToDisk(): void {
  const snapshot: PersistedMultiplayerRoom[] = [];
  for (const room of rooms.values()) {
    snapshot.push({
      roomCode: room.roomCode,
      roomName: room.roomName,
      mode: room.mode,
      visibility: room.visibility,
      format: room.format,
      allowSpectators: room.allowSpectators,
      autoStartOnJoin: room.autoStartOnJoin,
      requireInviteToken: room.requireInviteToken,
      inviteToken: room.inviteToken,
      inviteTokenHash: room.inviteTokenHash,
      inviteExpiresAt: room.inviteExpiresAt,
      passwordSalt: room.passwordSalt,
      passwordHash: room.passwordHash,
      seats: [
        room.seats[0]
          ? {
              playerId: room.seats[0].playerId,
              authUserId: room.seats[0].authUserId ?? null,
              playerName: room.seats[0].playerName,
              deck: room.seats[0].deck,
              playmatId: room.seats[0].playmatId,
              reconnectToken: room.seats[0].reconnectToken,
              ready: room.seats[0].ready,
              disconnectedAt: room.seats[0].disconnectedAt ?? null,
              reconnectDeadlineAt: room.seats[0].reconnectDeadlineAt ?? null,
            }
          : null,
        room.seats[1]
          ? {
              playerId: room.seats[1].playerId,
              authUserId: room.seats[1].authUserId ?? null,
              playerName: room.seats[1].playerName,
              deck: room.seats[1].deck,
              playmatId: room.seats[1].playmatId,
              reconnectToken: room.seats[1].reconnectToken,
              ready: room.seats[1].ready,
              disconnectedAt: room.seats[1].disconnectedAt ?? null,
              reconnectDeadlineAt: room.seats[1].reconnectDeadlineAt ?? null,
            }
          : null,
      ],
      state: room.state,
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      lastActivityAt: room.lastActivityAt,
      appliedActionIds: room.appliedActionIds,
      matchOutcomeRecorded: room.matchOutcomeRecorded,
      tournamentId: room.tournamentId,
      tournamentMatchId: room.tournamentMatchId,
      tournamentName: room.tournamentName,
      allowedUserIds: room.allowedUserIds,
      allowedTournamentUserIds: room.allowedTournamentUserIds,
    });
  }
  saveActiveRoomsSnapshot(snapshot);
}

function hydratePersistedRoomsOnBoot(): void {
  const persisted = loadActiveRoomsSnapshot();
  let restoredCount = 0;
  for (const p of persisted) {
    if (rooms.has(p.roomCode)) continue;
    const hydrated: MultiplayerRoom = {
      roomCode: p.roomCode,
      roomName: p.roomName,
      mode: p.mode,
      visibility: p.visibility,
      format: p.format,
      allowSpectators: p.allowSpectators,
      autoStartOnJoin: p.autoStartOnJoin,
      requireInviteToken: p.requireInviteToken,
      inviteToken: p.inviteToken,
      inviteTokenHash: p.inviteTokenHash,
      inviteExpiresAt: p.inviteExpiresAt,
      passwordSalt: p.passwordSalt,
      passwordHash: p.passwordHash,
      seats: [
        p.seats[0]
          ? {
              ...p.seats[0],
              ws: null,
              connected: false,
            }
          : null,
        p.seats[1]
          ? {
              ...p.seats[1],
              ws: null,
              connected: false,
            }
          : null,
      ],
      spectators: new Set(),
      state: p.state,
      createdAt: p.createdAt,
      startedAt: p.startedAt,
      lastActivityAt: p.lastActivityAt ?? p.createdAt,
      appliedActionIds: p.appliedActionIds,
      matchOutcomeRecorded: p.matchOutcomeRecorded,
      tournamentId: p.tournamentId,
      tournamentMatchId: p.tournamentMatchId,
      tournamentName: p.tournamentName,
      allowedUserIds: p.allowedUserIds,
      allowedTournamentUserIds: p.allowedTournamentUserIds,
    };
    rooms.set(p.roomCode, hydrated);
    restoredCount += 1;
  }
  if (restoredCount > 0) {
    console.log(`[Multiplayer] Restored ${restoredCount} active multiplayer room(s)/match(es) from disk.`);
  }
}

function makeReconnectToken(): string {
  return `tok-${crypto.randomBytes(18).toString('hex')}`;
}

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[crypto.randomInt(chars.length)];
    if (!rooms.has(out) && !hasMatchChatHistory(out)) {
      return out;
    }
  }
  return `M${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendToUser(userId: string, payload: Record<string, unknown>): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}

function getUserElo(userId: string): number {
  return getPlayerElo(userId);
}

function getUserPresence(userId: string): PlayerPresenceInfo {
  const updatedAt = lastPresenceUpdatedAt.get(userId) ?? Date.now();
  // 1. Check active match seat
  for (const room of rooms.values()) {
    if (room.state && room.state.phase !== 'GAME_OVER') {
      const seated = room.seats.some((s) => s?.connected && (s.authUserId === userId || s.playerId === userId));
      if (seated) {
        const label =
          room.mode === 'ranked'
            ? 'In Ranked Match'
            : room.mode === 'tournament'
              ? 'In Tournament Match'
              : room.mode === 'private' || room.mode === 'custom'
                ? 'In Custom Room Match'
                : 'In Casual Match';
        return {
          status: 'in_match',
          activityLabel: label,
          roomCode: room.roomCode,
          updatedAt,
        };
      }
    }
  }

  // 2. Check open authenticated sockets
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) {
    return { status: 'offline', activityLabel: 'Offline', updatedAt };
  }
  let hasOpen = false;
  let inLobby = false;
  let anyActive = false;
  let spectatingCode: string | null = null;
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      hasOpen = true;
      const m = socketMeta.get(ws);
      if (m?.spectatingRoomCode) {
        spectatingCode = m.spectatingRoomCode;
      }
      if (m?.inLobbyChat || m?.inArenaHub) {
        inLobby = true;
      }
      if (!m?.away) {
        anyActive = true;
      }
    }
  }
  if (!hasOpen) {
    return { status: 'offline', activityLabel: 'Offline', updatedAt };
  }

  if (spectatingCode) {
    return { status: 'spectating', activityLabel: 'Spectating Match', roomCode: spectatingCode, updatedAt };
  }

  const queueEntry = casualQueue.find((q) => q.authUserId === userId || q.playerId === userId);
  if (queueEntry) {
    return {
      status: 'searching_match',
      activityLabel: queueEntry.mode === 'ranked' ? 'Searching Ranked Match' : 'Searching Casual Match',
      updatedAt,
    };
  }

  const inWaitingRoom = Array.from(rooms.values()).some(
    (r) => !r.state && r.seats.some((s) => s?.connected && (s.authUserId === userId || s.playerId === userId))
  );
  if (inWaitingRoom) {
    return { status: 'in_lobby', activityLabel: 'In Custom Room', updatedAt };
  }
  if (inLobby && anyActive) {
    return { status: 'in_lobby', activityLabel: 'In Multiplayer Lobby', updatedAt };
  }
  if (!anyActive) {
    return { status: 'away', activityLabel: 'Away', updatedAt };
  }
  return { status: 'online', activityLabel: 'Online', updatedAt };
}

function syncUserPresenceBroadcast(userId: string, forceBroadcast = false): void {
  const prevStatus = lastPresenceByUser.get(userId) ?? 'offline';
  const next = getUserPresence(userId);
  lastPresenceByUser.set(userId, next.status);
  lastPresenceUpdatedAt.set(userId, Date.now());
  if (!forceBroadcast && prevStatus === next.status) return;

  const statusVisible = isPlayerStatusVisibleToOther(userId);
  const visiblePresence: PlayerPresenceInfo = statusVisible
    ? next
    : { status: 'offline', activityLabel: 'Status Hidden', updatedAt: next.updatedAt };

  const friendIds = getFriendUserIds(userId);
  for (const fid of friendIds) {
    if (isUserBlockedByAccount(fid, userId) || isUserBlockedByAccount(userId, fid)) continue;
    const friendProfileView = getPublicProfileForUsers(fid, userId, getUserPresence, getUserElo);
    if (!friendProfileView) continue;
    sendToUser(fid, {
      type: 'FRIEND_PRESENCE',
      userId,
      previousStatus: prevStatus,
      presence: visiblePresence,
      profile: friendProfileView,
    });
  }
}

function bindSocketToUser(ws: WebSocket, meta: SocketChatMeta, nextUserId: string | null): void {
  const prevUserId = meta.userId;
  if (prevUserId && prevUserId !== nextUserId) {
    const prevSet = userSockets.get(prevUserId);
    if (prevSet) {
      prevSet.delete(ws);
      if (prevSet.size === 0) userSockets.delete(prevUserId);
    }
    meta.userId = null;
    syncUserPresenceBroadcast(prevUserId);
  }
  if (nextUserId) {
    let set = userSockets.get(nextUserId);
    if (!set) {
      set = new Set();
      userSockets.set(nextUserId, set);
    }
    set.add(ws);
    meta.userId = nextUserId;
    syncUserPresenceBroadcast(nextUserId);
  }
}

function unbindSocket(ws: WebSocket, meta: SocketChatMeta | undefined): void {
  if (!meta?.userId) return;
  const uid = meta.userId;
  const set = userSockets.get(uid);
  if (set) {
    set.delete(ws);
    if (set.size === 0) userSockets.delete(uid);
  }
  meta.userId = null;
  syncUserPresenceBroadcast(uid);
}

function cancelInvitesForRoom(roomCode: string, reason: 'cancelled' | 'expired' = 'cancelled'): void {
  const now = Date.now();
  for (const inv of matchInvites.values()) {
    if (inv.roomCode === roomCode && inv.status === 'pending') {
      inv.status = reason;
      inv.respondedAt = now;
      sendToUser(inv.fromUserId, { type: 'MATCH_INVITE_UPDATE', event: reason, invite: inv });
      sendToUser(inv.toUserId, { type: 'MATCH_INVITE_UPDATE', event: reason, invite: inv });
    }
  }
}

function pruneExpiredInvites(): void {
  const now = Date.now();
  for (const inv of matchInvites.values()) {
    if (inv.status === 'pending' && inv.expiresAt <= now) {
      inv.status = 'expired';
      inv.respondedAt = now;
      sendToUser(inv.fromUserId, { type: 'MATCH_INVITE_UPDATE', event: 'expired', invite: inv });
      sendToUser(inv.toUserId, { type: 'MATCH_INVITE_UPDATE', event: 'expired', invite: inv });
    } else if (inv.status !== 'pending' && inv.respondedAt && now - inv.respondedAt > 5 * 60_000) {
      matchInvites.delete(inv.id);
    }
  }
}

function getPendingInvitesForUser(userId: string): {
  incomingInvites: MatchInviteRecord[];
  outgoingInvites: MatchInviteRecord[];
} {
  pruneExpiredInvites();
  const incomingInvites: MatchInviteRecord[] = [];
  const outgoingInvites: MatchInviteRecord[] = [];
  for (const inv of matchInvites.values()) {
    if (inv.status !== 'pending') continue;
    if (inv.toUserId === userId) {
      incomingInvites.push({
        ...inv,
        fromProfile: getPublicProfileForUsers(userId, inv.fromUserId, getUserPresence, getUserElo) ?? inv.fromProfile,
      });
    } else if (inv.fromUserId === userId) {
      outgoingInvites.push({
        ...inv,
        toProfile: getPublicProfileForUsers(userId, inv.toUserId, getUserPresence, getUserElo) ?? inv.toProfile,
      });
    }
  }
  return { incomingInvites, outgoingInvites };
}

function clearSeatDisconnectTimer(room: MultiplayerRoom, seatIdx: 0 | 1): void {
  const existing = room.disconnectTimers?.[seatIdx];
  if (existing) {
    clearTimeout(existing);
    if (room.disconnectTimers) delete room.disconnectTimers[seatIdx];
  }
  const seat = room.seats[seatIdx];
  if (seat) {
    seat.disconnectedAt = null;
    seat.reconnectDeadlineAt = null;
  }
}

function clearAllRoomTimers(room: MultiplayerRoom): void {
  clearSeatDisconnectTimer(room, 0);
  clearSeatDisconnectTimer(room, 1);
}

function cleanupFinishedOrAbandonedRoom(roomCode: string): void {
  const room = rooms.get(roomCode);
  if (!room) return;
  const anyConnected = room.seats.some((s) => Boolean(s?.connected));
  // Never destroy waiting rooms here — waiting rooms stay alive on the backend until explicitly cancelled or expired by TTL.
  if (!anyConnected && room.state && room.state.phase === 'GAME_OVER') {
    clearAllRoomTimers(room);
    for (const specWs of room.spectators) {
      const m = socketMeta.get(specWs);
      if (m && m.spectatingRoomCode === roomCode) m.spectatingRoomCode = null;
      sendJson(specWs, { type: 'SPECTATOR_ENDED', roomCode, reason: 'Room closed.' });
    }
    room.spectators.clear();
    rooms.delete(roomCode);
    deleteMatchChatRoom(roomCode);
    cancelInvitesForRoom(roomCode, 'cancelled');
    persistActiveRoomsToDisk();
  }
}

function serializeRoomSummary(
  room: MultiplayerRoom,
  viewerUserId?: string | null,
  includeInviteToken = false
): CustomRoomSummary {
  const players = ([0, 1] as const)
    .map((seatIdx) => {
      const s = room.seats[seatIdx];
      if (!s) return null;
      const elo = getPlayerElo(s.authUserId || s.playerId);
      return {
        seatIndex: seatIdx,
        userId: s.authUserId ?? undefined,
        playerId: s.playerId,
        displayName: s.playerName,
        deckName: s.deck.name,
        mainCharacterId: s.deck.mainCharacterId,
        elo,
        rankTierName: resolveRankTier(elo).name,
        ready: Boolean(s.ready),
        connected: s.connected,
        playmatId: s.playmatId,
        sleeveId: resolveServerSleeveId(s.deck.sleeveId, s.authUserId),
        avatar: s.authUserId ? getAccountPublicAvatar(s.authUserId) : null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const isInvited = Boolean(
    viewerUserId &&
      Array.from(matchInvites.values()).some(
        (inv) => inv.roomCode === room.roomCode && inv.status === 'pending' && inv.toUserId === viewerUserId
      )
  );

  return {
    roomCode: room.roomCode,
    roomName: room.roomName,
    visibility: room.visibility,
    hasPassword: Boolean(room.passwordHash),
    format: room.format,
    deckRequirement: 'official_70',
    allowSpectators: room.allowSpectators,
    maxPlayers: 2,
    hostUserId: room.seats[0]?.authUserId ?? undefined,
    hostPlayerId: room.seats[0]?.playerId ?? '',
    hostDisplayName: room.seats[0]?.playerName ?? 'Host',
    status: !room.state ? 'waiting' : room.state.phase === 'GAME_OVER' ? 'finished' : 'in_match',
    players,
    spectatorCount: room.spectators.size,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    tournamentId: room.tournamentId,
    tournamentMatchId: room.tournamentMatchId,
    tournamentName: room.tournamentName,
    isInvited,
    ...(includeInviteToken && room.inviteToken ? { inviteToken: room.inviteToken } : {}),
    inviteExpiresAt: room.inviteExpiresAt,
    requireInviteToken: Boolean(room.requireInviteToken),
    autoStartOnJoin: room.autoStartOnJoin,
  };
}

function broadcastRoomLobbyUpdate(room: MultiplayerRoom): void {
  for (const seat of room.seats) {
    if (seat?.ws && seat.ws.readyState === WebSocket.OPEN) {
      sendJson(seat.ws, {
        type: 'ROOM_LOBBY_UPDATE',
        room: serializeRoomSummary(room, seat.authUserId, true),
      });
    }
  }
}

function broadcastSpectatorState(room: MultiplayerRoom): void {
  if (!room.state || room.spectators.size === 0) return;
  const redacted = redactStateForSpectator(room.state);
  const summary = serializeRoomSummary(room);
  for (const specWs of Array.from(room.spectators)) {
    if (specWs.readyState !== WebSocket.OPEN) {
      room.spectators.delete(specWs);
      continue;
    }
    sendJson(specWs, {
      type: 'SPECTATOR_STATE',
      roomCode: room.roomCode,
      room: summary,
      state: redacted,
      spectatorCount: room.spectators.size,
    });
  }
}

function broadcastRoomState(room: MultiplayerRoom): void {
  if (!room.state) return;
  ([0, 1] as const).forEach((seatIdx) => {
    const seat = room.seats[seatIdx];
    const oppSeat = room.seats[seatIdx === 0 ? 1 : 0];
    if (seat?.ws) {
      sendJson(seat.ws, {
        type: 'MATCH_STATE',
        roomCode: room.roomCode,
        seatIndex: seatIdx,
        reconnectToken: seat.reconnectToken,
        state: redactStateForPlayer(room.state!, seatIdx),
        opponentConnected: Boolean(oppSeat?.connected),
        opponentReconnectDeadlineAt: oppSeat?.reconnectDeadlineAt ?? null,
        spectatorCount: room.spectators.size,
        allowSpectators: room.allowSpectators,
      });
    }
  });
  broadcastSpectatorState(room);
}

function finalizeMatchOutcome(room: MultiplayerRoom, status: 'completed' | 'abandoned' | 'cancelled' = 'completed'): void {
  if (!room.state || room.matchOutcomeRecorded) return;
  const s0 = room.seats[0];
  const s1 = room.seats[1];
  if (!s0 || !s1) return;
  room.matchOutcomeRecorded = true;
  clearAllRoomTimers(room);

  const now = Date.now();
  const winnerSeat = room.state.winnerIndex;
  const recorded = recordVerifiedMatchOutcome({
    matchId: room.state.matchId,
    roomCode: room.roomCode,
    mode: room.mode,
    status,
    startedAt: room.startedAt ?? room.createdAt,
    endedAt: now,
    turns: room.state.turnNumber,
    winnerSeat,
    winReason: room.state.winReason || (status === 'abandoned' ? 'Opponent disconnected.' : 'Match concluded.'),
    tournamentId: room.tournamentId,
    tournamentName: room.tournamentName,
    tournamentMatchId: room.tournamentMatchId,
    players: [
      {
        userId: s0.authUserId ?? undefined,
        playerId: s0.playerId,
        displayName: s0.playerName,
        deckName: s0.deck.name,
        mainCharacterId: s0.deck.mainCharacterId,
        storyStage: room.state.players[0].storyStage,
      },
      {
        userId: s1.authUserId ?? undefined,
        playerId: s1.playerId,
        displayName: s1.playerName,
        deckName: s1.deck.name,
        mainCharacterId: s1.deck.mainCharacterId,
        storyStage: room.state.players[1].storyStage,
      },
    ],
  });

  let tournamentProgressionNote: string | undefined;
  let tournamentChampionUserId: string | undefined;
  if (room.tournamentId && room.tournamentMatchId && winnerSeat !== null) {
    const winUserId = room.seats[winnerSeat]?.authUserId;
    if (winUserId) {
      const adv = advanceTournamentMatchResult({
        tournamentId: room.tournamentId,
        tournamentMatchId: room.tournamentMatchId,
        winnerUserId: winUserId,
        matchId: room.state.matchId,
      });
      if (adv.ok) {
        tournamentProgressionNote = adv.progressionNote;
        if (adv.completedTournament) {
          tournamentChampionUserId = adv.championUserId;
        }
      }
    }
  }

  // Server-authoritative Multiplayer Achievements & Rewards evaluation (idempotent)
  const areFriends = Boolean(s0.authUserId && s1.authUserId && areUsersFriends(s0.authUserId, s1.authUserId));
  const seatGrants: Array<{
    unlockedAchievements: Array<{ id: string; title: string; rewardBits: number }>;
    unlockedCosmetics: string[];
  }> = [
    { unlockedAchievements: [], unlockedCosmetics: [] },
    { unlockedAchievements: [], unlockedCosmetics: [] },
  ];

  ([0, 1] as const).forEach((seatIdx) => {
    const seat = room.seats[seatIdx];
    const oppSeatIdx: 0 | 1 = seatIdx === 0 ? 1 : 0;
    if (!seat?.authUserId || status === 'cancelled') return;

    const won = winnerSeat === seatIdx;
    const comp = recorded.playerStatsAfter[seatIdx];
    const achIds: string[] = [];

    if (won) {
      achIds.push('ach-mp-first-win');
      if ((comp?.mpWins ?? 0) >= 10) achIds.push('ach-mp-wins-10');
      if ((comp?.mpWins ?? 0) >= 25) achIds.push('ach-mp-wins-25');
      if ((comp?.mpWins ?? 0) >= 50) achIds.push('ach-mp-wins-50');
      if (room.state && room.state.players[oppSeatIdx].storyStage >= 3) {
        achIds.push('ach-mp-comeback-victory');
      }
    }
    if (room.mode === 'ranked') {
      achIds.push('ach-mp-ranked-competitor');
    }
    if (room.mode === 'tournament') {
      achIds.push('ach-mp-tournament-participant');
    }
    if ((room.mode === 'private' || room.mode === 'custom') && areFriends) {
      achIds.push('ach-mp-friendly-rival');
    }
    const isTournamentChampion = Boolean(tournamentChampionUserId && tournamentChampionUserId === seat.authUserId);
    if (isTournamentChampion) {
      achIds.push('ach-mp-harmony-cup-champion');
    }

    const trn = room.tournamentId ? getTournamentById(room.tournamentId) : null;
    const bonusBits = isTournamentChampion
      ? trn?.rewardBitsFirst ?? 500
      : room.mode === 'tournament'
        ? trn?.rewardBitsParticipant ?? 0
        : 0;

    if (achIds.length > 0 || won || isTournamentChampion || bonusBits > 0) {
      seatGrants[seatIdx] = grantMultiplayerAchievementsToAccount({
        userId: seat.authUserId,
        achievementIds: achIds,
        bonusBits,
        bonusOnlineWinsIncrement: won ? 1 : 0,
        bonusTournamentWinIncrement: isTournamentChampion ? 1 : 0,
      });
    }
  });

  // Push structured MATCH_RESULT_SUMMARY to both players & spectators
  ([0, 1] as const).forEach((seatIdx) => {
    const seat = room.seats[seatIdx];
    if (!seat?.ws || seat.ws.readyState !== WebSocket.OPEN) return;
    const payload: MatchResultSummaryPayload = {
      matchId: recorded.record.matchId,
      roomCode: room.roomCode,
      mode: room.mode,
      winnerSeat,
      winReason: recorded.record.winReason,
      durationSec: recorded.record.durationSec,
      turns: recorded.record.turns,
      players: recorded.record.players,
      tournamentId: room.tournamentId,
      tournamentName: room.tournamentName,
      tournamentProgressionNote,
      newlyUnlockedAchievements: seatGrants[seatIdx].unlockedAchievements,
      newlyUnlockedCosmetics: seatGrants[seatIdx].unlockedCosmetics,
    };
    sendJson(seat.ws, { type: 'MATCH_RESULT_SUMMARY', summary: payload });
  });

  for (const specWs of room.spectators) {
    if (specWs.readyState === WebSocket.OPEN) {
      sendJson(specWs, {
        type: 'MATCH_RESULT_SUMMARY',
        summary: {
          matchId: recorded.record.matchId,
          roomCode: room.roomCode,
          mode: room.mode,
          winnerSeat,
          winReason: recorded.record.winReason,
          durationSec: recorded.record.durationSec,
          turns: recorded.record.turns,
          players: recorded.record.players,
          tournamentId: room.tournamentId,
          tournamentName: room.tournamentName,
          tournamentProgressionNote,
        },
      });
    }
  }

  if (s0.authUserId) syncUserPresenceBroadcast(s0.authUserId);
  if (s1.authUserId) syncUserPresenceBroadcast(s1.authUserId);
}

function scheduleSeatDisconnectTimer(room: MultiplayerRoom, seatIdx: 0 | 1): void {
  if (!room.state || room.state.phase === 'GAME_OVER') return;
  const seat = room.seats[seatIdx];
  if (!seat) return;
  clearSeatDisconnectTimer(room, seatIdx);
  const graceMs = getRankedEloConfig().disconnectGraceMs;
  const now = Date.now();
  seat.disconnectedAt = now;
  seat.reconnectDeadlineAt = now + graceMs;
  room.disconnectTimers = room.disconnectTimers ?? {};
  room.disconnectTimers[seatIdx] = setTimeout(() => {
    const liveRoom = rooms.get(room.roomCode);
    if (!liveRoom || !liveRoom.state || liveRoom.state.phase === 'GAME_OVER') return;
    const liveSeat = liveRoom.seats[seatIdx];
    if (!liveSeat || liveSeat.connected) return;
    liveRoom.state = applyAction(liveRoom.state, { type: 'CONCEDE', playerIndex: seatIdx });
    liveRoom.state.winReason = `${liveSeat.playerName} disconnected and forfeited after the reconnection window expired.`;
    liveRoom.lastActivityAt = Date.now();
    finalizeMatchOutcome(liveRoom, 'abandoned');
    broadcastRoomState(liveRoom);
    cleanupFinishedOrAbandonedRoom(liveRoom.roomCode);
  }, graceMs);
}

function getQueueStatsSnapshot(): MatchmakingQueueStatus {
  const queuedCasual = casualQueue.filter((q) => q.mode === 'casual').length;
  const queuedRanked = casualQueue.filter((q) => q.mode === 'ranked').length;
  let activeMatches = 0;
  let activePublicRooms = 0;
  let spectatableMatches = 0;
  for (const r of rooms.values()) {
    if (r.state && r.state.phase !== 'GAME_OVER') {
      activeMatches += 1;
      if (r.allowSpectators) spectatableMatches += 1;
    } else if (!r.state && r.visibility === 'public') {
      activePublicRooms += 1;
    }
  }
  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.max(1, Math.round(arr.reduce((a, b) => a + b, 0) / arr.length)) : null;

  return {
    queuedCasual,
    queuedRanked,
    activeMatches,
    activePublicRooms,
    spectatableMatches,
    onlinePlayers: userSockets.size,
    avgWaitSecCasual: avg(recentQueueWaitSecCasual),
    avgWaitSecRanked: avg(recentQueueWaitSecRanked),
  };
}

function getSpectatableMatchesList(): SpectatableMatchSummary[] {
  const list: SpectatableMatchSummary[] = [];
  for (const r of rooms.values()) {
    if (!r.state || r.state.phase === 'GAME_OVER' || !r.allowSpectators) continue;
    const s0 = r.seats[0];
    const s1 = r.seats[1];
    if (!s0 || !s1) continue;
    list.push({
      roomCode: r.roomCode,
      roomName: r.roomName,
      mode: r.mode,
      player0Name: s0.playerName,
      player1Name: s1.playerName,
      player0Elo: getPlayerElo(s0.authUserId || s0.playerId),
      player1Elo: getPlayerElo(s1.authUserId || s1.playerId),
      player0UserId: s0.authUserId ?? undefined,
      player1UserId: s1.authUserId ?? undefined,
      storyStage0: r.state.players[0].storyStage,
      storyStage1: r.state.players[1].storyStage,
      turnNumber: r.state.turnNumber,
      phase: r.state.phase,
      spectatorCount: r.spectators.size,
      startedAt: r.startedAt ?? r.createdAt,
      tournamentName: r.tournamentName,
    });
  }
  return list.sort((a, b) => b.spectatorCount - a.spectatorCount || b.startedAt - a.startedAt);
}

function resolveServerPlaymatId(rawPlaymatId: unknown, authUserId?: string | null): string {
  const pub = getPublishedCmsBundle();
  const isKnownPlaymat = (id: string): boolean =>
    Boolean(findPlaymatSpec(id) || (pub.playmats && pub.playmats[id]));

  const requested = typeof rawPlaymatId === 'string' ? rawPlaymatId.trim() : '';

  // For authenticated accounts, always enforce persistent account ownership (never allow equipping a locked playmat)
  if (authUserId) {
    const accSave = getAccountSaveByUserId(authUserId);
    if (accSave) {
      if (requested && isKnownPlaymat(requested) && isPlaymatUnlocked(requested, accSave)) {
        return requested;
      }
      const savedMat = typeof accSave.activePlaymatId === 'string' ? accSave.activePlaymatId.trim() : '';
      if (savedMat && isKnownPlaymat(savedMat) && isPlaymatUnlocked(savedMat, accSave)) {
        return savedMat;
      }
      return DEFAULT_PLAYMAT_ID;
    }
  }

  if (!requested) return DEFAULT_PLAYMAT_ID;
  if (isKnownPlaymat(requested)) return requested;
  return DEFAULT_PLAYMAT_ID;
}

function resolveServerSleeveId(rawSleeveId: unknown, authUserId?: string | null): string {
  const requested = typeof rawSleeveId === 'string' ? rawSleeveId.trim() : '';

  if (authUserId) {
    const accSave = getAccountSaveByUserId(authUserId);
    const unlocked = accSave?.unlockedSleeves ?? [STARTER_SLEEVE_ID];
    if (requested && isKnownSleeveId(requested) && isSleeveOwned(requested, unlocked)) {
      return requested;
    }
    const savedSleeve = typeof accSave?.activeSleeveId === 'string' ? accSave.activeSleeveId.trim() : '';
    if (savedSleeve && isKnownSleeveId(savedSleeve) && isSleeveOwned(savedSleeve, unlocked)) {
      return savedSleeve;
    }
    return STARTER_SLEEVE_ID;
  }

  // Unauthenticated guests may only use starter-free sleeves (never locked unlockables)
  if (requested && isKnownSleeveId(requested) && isSleeveOwned(requested, [STARTER_SLEEVE_ID])) {
    return requested;
  }
  return STARTER_SLEEVE_ID;
}

function startRoomMatch(room: MultiplayerRoom): void {
  const s0 = room.seats[0];
  const s1 = room.seats[1];
  if (!s0 || !s1) return;

  room.startedAt = Date.now();
  room.lastActivityAt = room.startedAt;
  room.matchOutcomeRecorded = false;
  room.rematchOffer = null;
  room.state = createMatch({
    matchId: `mp-${room.roomCode}-${room.startedAt}`,
    mode: 'online_pvp',
    player0: {
      id: s0.playerId,
      name: s0.playerName,
      deck: s0.deck,
      sleeveId: resolveServerSleeveId(s0.deck.sleeveId, s0.authUserId),
      playmatId: resolveServerPlaymatId(s0.playmatId, s0.authUserId),
    },
    player1: {
      id: s1.playerId,
      name: s1.playerName,
      deck: s1.deck,
      sleeveId: resolveServerSleeveId(s1.deck.sleeveId, s1.authUserId),
      playmatId: resolveServerPlaymatId(s1.playmatId, s1.authUserId),
    },
  });
  setSocketActiveRoom(s0.ws, room.roomCode, 0);
  setSocketActiveRoom(s1.ws, room.roomCode, 1);
  persistActiveRoomsToDisk();
  broadcastRoomState(room);
  if (s0.authUserId) syncUserPresenceBroadcast(s0.authUserId);
  if (s1.authUserId) syncUserPresenceBroadcast(s1.authUserId);
}

function tryMatchQueuedPlayers(): void {
  const now = Date.now();
  const cfg = getRankedEloConfig();

  // Remove closed sockets or expired queue entries
  for (let i = casualQueue.length - 1; i >= 0; i--) {
    const q = casualQueue[i];
    if (q.ws.readyState !== WebSocket.OPEN) {
      casualQueue.splice(i, 1);
      if (q.authUserId) syncUserPresenceBroadcast(q.authUserId);
      continue;
    }
    if (now - q.joinedAt > cfg.queueTimeoutMs) {
      casualQueue.splice(i, 1);
      sendJson(q.ws, {
        type: 'QUEUE_TIMEOUT',
        mode: q.mode,
        message: 'Matchmaking timed out with no available opponent. You can re-queue anytime.',
      });
      if (q.authUserId) syncUserPresenceBroadcast(q.authUserId);
    }
  }

  // Pair compatible players per mode with gradual ELO range expansion for ranked
  for (const mode of ['ranked', 'casual'] as const) {
    let matchedAny = true;
    while (matchedAny) {
      matchedAny = false;
      const candidates = casualQueue.filter((q) => q.mode === mode && q.ws.readyState === WebSocket.OPEN);
      if (candidates.length < 2) break;

      let bestPair: [number, number] | null = null;
      let bestDiff = Number.POSITIVE_INFINITY;

      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          const a = candidates[i];
          const b = candidates[j];
          if (a.playerId === b.playerId) continue;
          if (a.authUserId && b.authUserId && a.authUserId === b.authUserId) continue;
          if (a.ws === b.ws) continue;

          const eloDiff = Math.abs(a.elo - b.elo);
          if (mode === 'ranked') {
            const maxWaitSec = Math.max((now - a.joinedAt) / 1000, (now - b.joinedAt) / 1000);
            const allowedRange = maxWaitSec >= 40 ? Number.POSITIVE_INFINITY : 150 + Math.floor(maxWaitSec / 10) * 125;
            if (eloDiff > allowedRange) continue;
          }
          if (eloDiff < bestDiff) {
            bestDiff = eloDiff;
            bestPair = [casualQueue.indexOf(a), casualQueue.indexOf(b)];
          }
        }
      }

      if (bestPair) {
        const [idxA, idxB] = bestPair[0] > bestPair[1] ? [bestPair[0], bestPair[1]] : [bestPair[1], bestPair[0]];
        const pA = casualQueue.splice(idxA, 1)[0];
        const pB = casualQueue.splice(idxB, 1)[0];
        if (!pA || !pB) break;

        const waitSec = Math.max(1, Math.round(((now - pA.joinedAt) + (now - pB.joinedAt)) / 2000));
        if (mode === 'ranked') {
          recentQueueWaitSecRanked.push(waitSec);
          if (recentQueueWaitSecRanked.length > 30) recentQueueWaitSecRanked.shift();
        } else {
          recentQueueWaitSecCasual.push(waitSec);
          if (recentQueueWaitSecCasual.length > 30) recentQueueWaitSecCasual.shift();
        }

        const code = makeCode();
        const tok0 = makeReconnectToken();
        const tok1 = makeReconnectToken();
        const room: MultiplayerRoom = {
          roomCode: code,
          roomName: mode === 'ranked' ? `Ranked Match (${code})` : `Casual Match (${code})`,
          mode,
          visibility: 'public',
          format: mode === 'ranked' ? 'ranked_unrated' : 'casual',
          allowSpectators: true,
          autoStartOnJoin: true,
          seats: [
            {
              playerId: pB.playerId,
              authUserId: pB.authUserId ?? null,
              playerName: pB.playerName,
              deck: pB.deck,
              playmatId: resolveServerPlaymatId(pB.playmatId, pB.authUserId ?? null),
              reconnectToken: tok0,
              ws: pB.ws,
              connected: true,
              ready: true,
            },
            {
              playerId: pA.playerId,
              authUserId: pA.authUserId ?? null,
              playerName: pA.playerName,
              deck: pA.deck,
              playmatId: resolveServerPlaymatId(pA.playmatId, pA.authUserId ?? null),
              reconnectToken: tok1,
              ws: pA.ws,
              connected: true,
              ready: true,
            },
          ],
          spectators: new Set(),
          state: null,
          createdAt: now,
        };
        rooms.set(code, room);
        sendJson(pB.ws, {
          type: 'MATCH_FOUND',
          roomCode: code,
          mode,
          opponentName: pA.playerName,
          opponentElo: pA.elo,
        });
        sendJson(pA.ws, {
          type: 'MATCH_FOUND',
          roomCode: code,
          mode,
          opponentName: pB.playerName,
          opponentElo: pB.elo,
        });
        startRoomMatch(room);
        matchedAny = true;
      }
    }
  }
}

function isSameActionShape(a: GameAction, b: GameAction): boolean {
  if (a.type !== b.type || a.playerIndex !== b.playerIndex) return false;
  if (a.type === 'MULLIGAN_DECISION' && b.type === 'MULLIGAN_DECISION') {
    if (a.keep !== b.keep) return false;
    if (b.bottomOrder !== undefined) {
      if (b.keep) return false;
      if (
        !Array.isArray(b.bottomOrder) ||
        b.bottomOrder.length !== 5 ||
        new Set(b.bottomOrder).size !== 5 ||
        b.bottomOrder.some((idx) => !Number.isInteger(idx) || idx < 0 || idx > 4)
      ) {
        return false;
      }
    }
    return true;
  }
  if (a.type === 'RESOLVE_DECISION' && b.type === 'RESOLVE_DECISION') {
    return a.decisionId === b.decisionId && a.optionId === b.optionId;
  }
  if (a.type === 'PLAY_CHARACTER' && b.type === 'PLAY_CHARACTER') {
    return a.cardId === b.cardId && a.handIndex === b.handIndex && a.slotIndex === b.slotIndex;
  }
  if (a.type === 'PLAY_EVENT' && b.type === 'PLAY_EVENT') {
    return (
      a.cardId === b.cardId &&
      a.handIndex === b.handIndex &&
      a.targetSlot === b.targetSlot &&
      a.targetOwner === b.targetOwner
    );
  }
  if (a.type === 'PLAY_ITEM' && b.type === 'PLAY_ITEM') {
    return a.cardId === b.cardId && a.handIndex === b.handIndex && a.targetSlot === b.targetSlot;
  }
  if (a.type === 'ACTIVATE_CHARACTER' && b.type === 'ACTIVATE_CHARACTER') {
    return (
      a.slotIndex === b.slotIndex &&
      a.targetSlot === b.targetSlot &&
      a.targetOwner === b.targetOwner &&
      a.grantedAbilityId === b.grantedAbilityId
    );
  }
  if (a.type === 'ACTIVATE_ITEM' && b.type === 'ACTIVATE_ITEM') {
    return a.slotIndex === b.slotIndex && a.itemUid === b.itemUid && a.targetSlot === b.targetSlot;
  }
  if (a.type === 'EXPLORE_SCENE' && b.type === 'EXPLORE_SCENE') {
    return a.sceneUid === b.sceneUid && a.targetSlot === b.targetSlot;
  }
  if (a.type === 'INSPO_BOOST' && b.type === 'INSPO_BOOST') {
    return a.sceneUid === b.sceneUid;
  }
  if (a.type === 'CHOOSE_UNOPPOSED' && b.type === 'CHOOSE_UNOPPOSED') {
    return a.choice === b.choice;
  }
  if (a.type === 'UNWRAP_PRESENT' && b.type === 'UNWRAP_PRESENT') {
    return a.slotIndex === b.slotIndex && a.presentIndex === b.presentIndex;
  }
  return true;
}

const SESSION_COOKIE_NAME = 'loe_session';

function extractTokenFromCookieHeader(cookieHeader: string | undefined): string | null {
  if (typeof cookieHeader !== 'string') return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === SESSION_COOKIE_NAME) {
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      if (val) return val;
    }
  }
  return null;
}

function extractAuthToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  return extractTokenFromCookieHeader(req.headers.cookie);
}

function isUserMatchParticipant(room: MultiplayerRoom | undefined, userId: string): boolean {
  if (!room) return false;
  return room.seats.some((s) => Boolean(s && (s.authUserId === userId || s.playerId === userId)));
}

function broadcastLobbyChatMessage(message: ChatMessage): void {
  for (const [clientWs, meta] of socketMeta.entries()) {
    if (!meta.inLobbyChat || clientWs.readyState !== WebSocket.OPEN) continue;
    const recipient = getUserByToken(meta.authToken);
    if (recipient && isUserBlockedByAccount(recipient.user.id, message.senderId)) {
      continue;
    }
    sendJson(clientWs, {
      type: 'CHAT_MESSAGE',
      channelType: 'lobby',
      message,
    });
  }
}

function broadcastMatchChatMessage(room: MultiplayerRoom, message: ChatMessage): void {
  for (const seat of room.seats) {
    if (!seat?.ws || seat.ws.readyState !== WebSocket.OPEN) continue;
    const recipientId = seat.authUserId || seat.playerId;
    if (recipientId && isUserBlockedByAccount(recipientId, message.senderId)) {
      continue;
    }
    sendJson(seat.ws, {
      type: 'CHAT_MESSAGE',
      channelType: 'match',
      roomCode: room.roomCode,
      message,
    });
  }
}

function broadcastCmsContentUpdated(): void {
  const info = getPublishedCmsVersionInfo();
  for (const clientWs of socketMeta.keys()) {
    if (clientWs.readyState !== WebSocket.OPEN) continue;
    sendJson(clientWs, {
      type: 'CMS_CONTENT_UPDATED',
      version: info.version,
      publishedAt: info.publishedAt,
      publishedCardArtworkCount: info.publishedCardArtworkCount,
    });
  }
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
    'Max-Age=2592000',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

const DEV_SESSION_COOKIE_NAME = 'loe_dev_session';

function extractCookieByName(cookieHeader: string | undefined, cookieName: string): string | null {
  if (typeof cookieHeader !== 'string') return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === cookieName) {
      try {
        const val = decodeURIComponent(part.slice(idx + 1).trim());
        if (val) return val;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function setDevSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${DEV_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/api/dev',
    'HttpOnly',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
    'Max-Age=14400',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearDevSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${DEV_SESSION_COOKIE_NAME}=`,
    'Path=/api/dev',
    'HttpOnly',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getExpectedRequestHost(headers: http.IncomingHttpHeaders): string {
  const forwarded = headers['x-forwarded-host'];
  const rawForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const rawHost = rawForwarded || headers.host || '';
  return rawHost.split(',')[0].trim().toLowerCase();
}

function isOriginSameHost(originHeader: string, headers: http.IncomingHttpHeaders): boolean {
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const expectedHost = getExpectedRequestHost(headers);
    if (!expectedHost) return false;
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

async function boot() {
  hydratePersistedRoomsOnBoot();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // CSRF protection for state-changing API routes:
  // 1. Block cross-site Origin headers on any mutating /api/* request.
  // 2. For cookie-authenticated mutations (without explicit Bearer/Dev header), require either a verified same-origin Origin or X-Requested-With.
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (origin && !isOriginSameHost(origin, req.headers)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
    const hasBearerOrDevHeader =
      (typeof req.headers.authorization === 'string' && req.headers.authorization.toLowerCase().startsWith('bearer ')) ||
      (typeof req.headers['x-dev-token'] === 'string' && req.headers['x-dev-token'].trim().length > 0);
    const hasSessionCookie = Boolean(extractTokenFromCookieHeader(req.headers.cookie));
    if (hasSessionCookie && !hasBearerOrDevHeader) {
      const hasXhrHeader =
        typeof req.headers['x-requested-with'] === 'string' &&
        req.headers['x-requested-with'].trim().length > 0;
      const hasVerifiedSameOrigin = Boolean(origin && isOriginSameHost(origin, req.headers));
      if (!hasVerifiedSameOrigin && !hasXhrHeader) {
        res.status(403).json({ error: 'CSRF check failed: missing same-origin or X-Requested-With header.' });
        return;
      }
    }
    next();
  });

  // Allow up to 8 MB JSON payloads ONLY on developer CMS & card artwork upload routes (5 MB binary base64-encoded)
  app.use('/api/dev/cms/assets', express.json({ limit: '8mb' }));
  app.use('/api/dev/card-artwork', express.json({ limit: '8mb' }));
  app.use('/api/dev/card-recovery', express.json({ limit: '25mb' }));
  app.use(express.json({ limit: '2mb' }));

  const authLoginLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 30,
    errorMessage: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
  });
  const authRegisterLimiter = createIpRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    errorMessage: 'Too many account registrations from this network. Please wait a few minutes.',
  });
  const accountMutationLimiter = createIpRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    errorMessage: 'Save sync rate limit exceeded. Retrying shortly.',
  });
  const socialAndChatHttpLimiter = createIpRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 80,
    errorMessage: 'Too many requests. Please slow down slightly.',
  });
  const playtestReportLimiter = createIpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 8,
    errorMessage: 'You have submitted several playtest reports recently. Please wait a few minutes before sending another.',
  });
  const ponyRecProxyLimiter = createIpRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 25,
    errorMessage: 'Too many deck import lookups. Wait a minute or paste plain text.',
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: PLAYTEST_VERSION,
      cardsLoaded: cardDB.getAllCards().length,
      activeRooms: rooms.size,
      queueSize: casualQueue.length,
    });
  });

  app.get('/api/playtest/info', (_req, res) => {
    res.json({
      version: PLAYTEST_VERSION,
      buildDate: PLAYTEST_BUILD_DATE,
      announcements: PLAYTEST_ANNOUNCEMENTS,
      serverTime: Date.now(),
      onlinePlayersCount: userSockets.size,
      activeRooms: rooms.size,
      queuedPlayers: casualQueue.length,
    });
  });

  app.post('/api/playtest/report', playtestReportLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const body = (req.body ?? {}) as Partial<PlaytestReportPayload>;
    const result = submitPlaytestReport({
      payload: body,
      reporterUserId: auth?.user.id ?? null,
      reporterDisplayName: auth?.user.displayName ?? 'Guest',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({
      ok: true,
      reportId: result.reportId,
      createdAt: result.createdAt,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractAuthToken(req);
    const result = getUserByToken(token);
    const serverNowMs = getAuthoritativeNowMs();
    if (!result) {
      res.json({ authenticated: false, serverNowMs });
      return;
    }
    res.json({ authenticated: true, user: result.user, save: result.save, serverNowMs });
  });

  app.post('/api/auth/register', authRegisterLimiter, (req, res) => {
    const body = req.body as {
      identifier?: string;
      displayName?: string;
      password?: string;
      initialSave?: PlayerSaveState | null;
    };
    const result = registerUser({
      identifier: String(body?.identifier ?? ''),
      displayName: String(body?.displayName ?? ''),
      password: String(body?.password ?? ''),
      initialSave: body?.initialSave ?? null,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setSessionCookie(req, res, result.token);
    res.status(201).json({
      user: result.user,
      token: result.token,
      save: result.save,
      serverNowMs: getAuthoritativeNowMs(),
    });
  });

  app.post('/api/auth/login', authLoginLimiter, (req, res) => {
    const body = req.body as { identifier?: string; password?: string };
    const result = loginUser({
      identifier: String(body?.identifier ?? ''),
      password: String(body?.password ?? ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setSessionCookie(req, res, result.token);
    res.json({
      user: result.user,
      token: result.token,
      save: result.save,
      serverNowMs: getAuthoritativeNowMs(),
    });
  });

  app.post('/api/auth/firebase', authLoginLimiter, async (req, res) => {
    const body = (req.body ?? {}) as { idToken?: unknown; initialSave?: PlayerSaveState | null };
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Missing Firebase ID token.' });
      return;
    }
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified.ok) {
      res.status(401).json({ error: verified.error });
      return;
    }
    const result = loginOrCreateFirebaseUser({
      firebaseUid: verified.claims.uid,
      email: verified.claims.email,
      emailVerified: verified.claims.emailVerified,
      displayName: verified.claims.displayName,
      initialSave: body.initialSave ?? null,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setSessionCookie(req, res, result.token);
    res.json({
      user: result.user,
      token: result.token,
      save: result.save,
      created: result.created,
      serverNowMs: getAuthoritativeNowMs(),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractAuthToken(req);
    const existing = getUserByToken(token);
    logoutToken(token);
    if (existing) {
      // Unbind any WS sockets tied to this token
      for (const [ws, meta] of socketMeta.entries()) {
        if (meta.authToken === token) {
          meta.authToken = null;
          unbindSocket(ws, meta);
        }
      }
      syncUserPresenceBroadcast(existing.user.id);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', authLoginLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const body = (req.body ?? {}) as { currentPassword?: string; newPassword?: string };
    const result = changeUserPasswordByToken(
      token,
      String(body.currentPassword ?? ''),
      String(body.newPassword ?? '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    // Rotate active WS sockets owned by this user so stale sessions are unbound cleanly
    for (const [ws, meta] of socketMeta.entries()) {
      if (meta.userId === result.user.id) {
        if (meta.authToken === token) {
          meta.authToken = result.token;
        } else {
          meta.authToken = null;
          unbindSocket(ws, meta);
        }
      }
    }
    setSessionCookie(req, res, result.token);
    res.json({
      ok: true,
      token: result.token,
      user: result.user,
      serverNowMs: getAuthoritativeNowMs(),
    });
  });

  app.put('/api/account/save', accountMutationLimiter, (req, res) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const body = req.body as { save?: PlayerSaveState; forceReplace?: boolean };
    if (!body?.save) {
      res.status(400).json({ error: 'Missing save payload.' });
      return;
    }
    const result = updateAccountSave(token, body.save, { forceReplace: Boolean(body.forceReplace) });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, serverSave: result.serverSave });
      return;
    }
    res.json({ ok: true, updatedAt: result.updatedAt, save: result.save, serverNowMs: result.serverNowMs });
  });

  app.post('/api/account/daily-tasks/sync', accountMutationLimiter, (req, res) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const result = syncAccountDailyTasksByToken(token);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.patch('/api/account/profile', accountMutationLimiter, (req, res) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const body = req.body as {
      displayName?: string;
      avatar?: PonyAvatar | null;
      customization?: Partial<ProfileCustomization> | null;
      privacy?: Partial<SocialPrivacySettings> | null;
    };
    const result = updateAccountProfileByToken(token, {
      displayName: body?.displayName,
      avatar: body?.avatar ?? undefined,
      customization: body?.customization ?? undefined,
      privacy: body?.privacy ?? undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (body?.privacy) {
      syncUserPresenceBroadcast(result.user.id, true);
    }
    for (const fid of getFriendUserIds(result.user.id)) {
      sendToUser(fid, { type: 'FRIEND_LIST_UPDATE', reason: 'profile_updated', userId: result.user.id });
    }
    res.json({ ok: true, user: result.user, save: result.save, serverNowMs: getAuthoritativeNowMs() });
  });

  app.post('/api/account/reward-action', accountMutationLimiter, (req, res) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const body = req.body as { action?: AuthoritativeRewardAction };
    if (!body?.action || typeof body.action !== 'object' || typeof body.action.type !== 'string') {
      res.status(400).json({ error: 'Missing valid reward action payload.' });
      return;
    }
    const result = executeAuthoritativeRewardAction(token, body.action);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ...result, serverNowMs: getAuthoritativeNowMs() });
  });

  app.post('/api/account/decks', accountMutationLimiter, (req, res) => {
    const token = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not signed in.' });
      return;
    }
    const body = req.body as { deck?: DeckList; setActive?: boolean };
    if (!body?.deck || !body.deck.id || !body.deck.name) {
      res.status(400).json({ error: 'Missing valid deck payload.' });
      return;
    }
    const result = upsertAccountDeck(token, body.deck, body.setActive);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, decks: result.decks, activeDeckId: result.activeDeckId });
  });

  app.get('/api/multiplayer/status', (_req, res) => {
    const leaderboard = getLeaderboard({ limit: 20 });
    res.json({
      onlineServerReady: true,
      activeRooms: rooms.size,
      queuedPlayers: casualQueue.length,
      queueStats: getQueueStatsSnapshot(),
      leaderboard: leaderboard.map((row) => ({
        id: row.userId,
        name: row.displayName,
        elo: row.elo,
        wins: row.wins,
        losses: row.losses,
        rankTierName: row.rankTierName,
      })),
    });
  });

  app.get('/api/multiplayer/room/:code', socialAndChatHttpLimiter, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.json({ exists: false, full: false, inProgress: false, expired: false });
      return;
    }
    const expired = isRoomInviteExpired(room);
    const playersCount = (room.seats[0] ? 1 : 0) + (room.seats[1] ? 1 : 0);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      exists: true,
      expired,
      roomCode: room.roomCode,
      roomName: room.roomName,
      full: Boolean(room.seats[1]),
      inProgress: Boolean(room.state),
      status: !room.state ? 'waiting' : room.state.phase === 'GAME_OVER' ? 'finished' : 'in_match',
      playersCount,
      hostName: room.seats[0]?.playerName ?? 'Player 1',
      hostConnected: Boolean(room.seats[0]?.connected),
      mode: room.mode,
      visibility: room.visibility,
      format: room.format,
      allowSpectators: room.allowSpectators,
      hasPassword: Boolean(room.passwordHash),
      requireInviteToken: Boolean(room.requireInviteToken),
      inviteExpiresAt: room.inviteExpiresAt,
      spectatorCount: room.spectators.size,
    });
  });

  app.post('/api/multiplayer/rooms/validate-invite', socialAndChatHttpLimiter, (req, res) => {
    const body = (req.body ?? {}) as { roomCode?: unknown; inviteToken?: unknown; playerId?: unknown };
    const code = String(body.roomCode ?? '').trim().toUpperCase();
    const suppliedToken = typeof body.inviteToken === 'string' ? body.inviteToken.trim() : '';
    const suppliedPlayerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
    const auth = getUserByToken(extractAuthToken(req));
    res.setHeader('Cache-Control', 'no-store');

    if (!code || !/^[A-Z0-9]{4,12}$/.test(code)) {
      res.json({
        valid: false,
        reason: 'not_found',
        message: 'Invalid invitation room code.',
      });
      return;
    }

    const room = rooms.get(code);
    if (!room) {
      res.json({
        valid: false,
        reason: 'not_found',
        message: `Match room "${code}" was not found or has already closed.`,
      });
      return;
    }

    const roomPreview = {
      roomCode: room.roomCode,
      roomName: room.roomName,
      hostName: room.seats[0]?.playerName ?? 'Player 1',
      hostConnected: Boolean(room.seats[0]?.connected),
      hasPassword: Boolean(room.passwordHash),
      requireInviteToken: Boolean(room.requireInviteToken),
      format: room.format,
      allowSpectators: room.allowSpectators,
      playersCount: (room.seats[0] ? 1 : 0) + (room.seats[1] ? 1 : 0),
      status: (!room.state ? 'waiting' : room.state.phase === 'GAME_OVER' ? 'finished' : 'in_match') as
        | 'waiting'
        | 'in_match'
        | 'finished',
      inviteExpiresAt: room.inviteExpiresAt,
    };

    if (isRoomInviteExpired(room)) {
      res.json({
        valid: false,
        reason: 'expired',
        message: `This invitation for room "${code}" has expired. Ask the host for a new match link.`,
        room: roomPreview,
      });
      return;
    }

    if (room.state) {
      res.json({
        valid: false,
        reason: 'in_progress',
        message: `Match room "${code}" is already in progress.`,
        room: roomPreview,
      });
      return;
    }

    // Check duplicate player slot (host opening their own invite link)
    const isAlreadySeated = Boolean(
      (room.seats[0] &&
        ((suppliedPlayerId && room.seats[0].playerId === suppliedPlayerId) ||
          (auth && room.seats[0].authUserId && room.seats[0].authUserId === auth.user.id))) ||
        (room.seats[1] &&
          ((suppliedPlayerId && room.seats[1].playerId === suppliedPlayerId) ||
            (auth && room.seats[1].authUserId && room.seats[1].authUserId === auth.user.id)))
    );
    if (isAlreadySeated) {
      res.json({
        valid: false,
        reason: 'already_seated',
        message: 'You are already seated in this match room.',
        room: roomPreview,
      });
      return;
    }

    if (room.seats[1]) {
      res.json({
        valid: false,
        reason: 'room_full',
        message: `Match room "${code}" is already full (2/2 players).`,
        room: roomPreview,
      });
      return;
    }

    // Validate secure invitation token when room requires one (or when caller supplies a token)
    const hasDirectFriendInvite = Boolean(
      auth &&
        Array.from(matchInvites.values()).some(
          (inv) => inv.roomCode === code && inv.status === 'pending' && inv.toUserId === auth.user.id
        )
    );
    const isAllowedUser = Boolean(auth && room.allowedUserIds?.includes(auth.user.id));

    if (room.requireInviteToken || suppliedToken.length > 0) {
      const tokenValid = verifyInviteToken(room, suppliedToken);
      if (!tokenValid && !hasDirectFriendInvite && !isAllowedUser) {
        res.json({
          valid: false,
          reason: 'invalid_token',
          message: 'Invalid or missing invitation link token. Ask your friend to copy the full match link again.',
          room: roomPreview,
        });
        return;
      }
    }

    res.json({
      valid: true,
      reason: 'ok',
      message: `Invitation verified! Ready to join ${roomPreview.hostName}'s match.`,
      room: roomPreview,
    });
  });

  app.get('/api/multiplayer/diagnostics', (_req, res) => {
    const auth = getUserByToken(extractAuthToken(_req));
    let waitingRooms = 0;
    let activeMatches = 0;
    for (const r of rooms.values()) {
      if (r.state && r.state.phase !== 'GAME_OVER') activeMatches += 1;
      else if (!r.state && !isRoomInviteExpired(r)) waitingRooms += 1;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      serverTime: Date.now(),
      uptimeSec: Math.max(0, Math.floor((Date.now() - SERVER_BOOT_MS) / 1000)),
      websocketServerReady: true,
      connectedSockets: socketMeta.size,
      activeRooms: rooms.size,
      waitingRooms,
      activeMatches,
      persistence: getRoomPersistenceHealth(),
      auth: {
        authenticated: Boolean(auth),
        userId: auth?.user.id ?? null,
        displayName: auth?.user.displayName ?? null,
      },
      security: {
        inviteTokenEnforcement: true,
        serverAuthoritativeEngine: true,
        privateZoneRedaction: true,
        duplicateSeatGuard: true,
      },
    });
  });

  app.get('/api/multiplayer/friend-invite/:userId', socialAndChatHttpLimiter, (req, res) => {
    const targetUserId = String(req.params.userId || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(targetUserId)) {
      res.status(400).json({ ok: false, error: 'Invalid invite identifier.' });
      return;
    }
    const profile = getPublicProfileForUsers('', targetUserId);
    if (!profile) {
      res.status(404).json({ ok: false, error: 'Player invite not found.' });
      return;
    }
    const sockets = userSockets.get(targetUserId);
    const isOnline = Boolean(sockets && sockets.size > 0);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      inviter: {
        userId: profile.userId,
        displayName: profile.displayName,
        avatar: profile.avatar ?? getAccountPublicAvatar(targetUserId),
        level: profile.level ?? 1,
        online: isOnline,
      },
    });
  });

  app.get('/api/multiplayer/hub', (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const publicRooms: CustomRoomSummary[] = [];
    const invitedRooms: CustomRoomSummary[] = [];
    const myInvites = auth ? getPendingInvitesForUser(auth.user.id).incomingInvites : [];
    const invitedCodes = new Set(myInvites.map((inv) => inv.roomCode));

    for (const room of rooms.values()) {
      if (room.state?.phase === 'GAME_OVER') continue;
      if (!room.state && room.visibility === 'public' && !room.seats[1]) {
        publicRooms.push(serializeRoomSummary(room));
      } else if (
        !room.state &&
        auth &&
        (invitedCodes.has(room.roomCode) ||
          (room.allowedUserIds && room.allowedUserIds.includes(auth.user.id)))
      ) {
        invitedRooms.push(serializeRoomSummary(room));
      }
    }

    publicRooms.sort((a, b) => b.createdAt - a.createdAt);
    invitedRooms.sort((a, b) => b.createdAt - a.createdAt);

    const visibleTournaments = listTournaments({ includeDraftsAndArchived: false });
    const upcomingTournamentsCount = visibleTournaments.filter(
      (t) => t.status === 'upcoming' || t.status === 'active'
    ).length;

    res.json({
      queueStats: getQueueStatsSnapshot(),
      publicRooms,
      invitedRooms,
      liveMatches: getSpectatableMatchesList(),
      activeSeason: getActiveSeason(),
      eloConfig: getRankedEloConfig(),
      leaderboard: getLeaderboard({ limit: 25 }),
      myCompetitive: auth ? getPlayerCompetitiveStats(auth.user.id) : null,
      upcomingTournamentsCount,
    });
  });

  app.get('/api/multiplayer/rooms', (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const myInvites = auth ? getPendingInvitesForUser(auth.user.id).incomingInvites : [];
    const invitedCodes = new Set(myInvites.map((inv) => inv.roomCode));
    const publicRooms: CustomRoomSummary[] = [];
    const invitedRooms: CustomRoomSummary[] = [];
    for (const room of rooms.values()) {
      if (room.state) continue;
      if (room.visibility === 'public' && !room.seats[1]) {
        publicRooms.push(serializeRoomSummary(room));
      } else if (
        auth &&
        (invitedCodes.has(room.roomCode) ||
          (room.allowedUserIds && room.allowedUserIds.includes(auth.user.id)))
      ) {
        invitedRooms.push(serializeRoomSummary(room));
      }
    }
    res.json({ publicRooms, invitedRooms });
  });

  app.get('/api/multiplayer/live-matches', (_req, res) => {
    res.json({ liveMatches: getSpectatableMatchesList() });
  });

  app.get('/api/multiplayer/leaderboard', (req, res) => {
    const seasonId = typeof req.query.seasonId === 'string' && req.query.seasonId.trim() ? req.query.seasonId.trim() : undefined;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    res.json({
      leaderboard: getLeaderboard({ seasonId, limit }),
      seasons: getAllSeasons(),
      activeSeason: getActiveSeason(),
      eloConfig: getRankedEloConfig(),
    });
  });

  app.get('/api/multiplayer/seasons', (_req, res) => {
    res.json({
      activeSeason: getActiveSeason(),
      seasons: getAllSeasons(),
      eloConfig: getRankedEloConfig(),
    });
  });

  app.get('/api/multiplayer/history', (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const requestedUserId = typeof req.query.userId === 'string' && req.query.userId.trim() ? req.query.userId.trim() : auth?.user.id;
    const rawMode = typeof req.query.mode === 'string' ? req.query.mode.trim() : 'all';
    const allowedModes = new Set<VerifiedMatchMode>(['casual', 'ranked', 'private', 'custom', 'tournament']);
    const modeFilter = allowedModes.has(rawMode as VerifiedMatchMode) ? (rawMode as VerifiedMatchMode) : 'all';
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const matches = getVerifiedMatchHistory({
      userId: requestedUserId || undefined,
      mode: modeFilter,
      limit,
    });
    res.json({ matches });
  });

  app.get('/api/multiplayer/tournaments', (_req, res) => {
    res.json({
      tournaments: listTournaments({ includeDraftsAndArchived: false }),
      pastChampions: getPastTournamentChampions(),
    });
  });

  app.post('/api/multiplayer/tournaments/:id/register', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to register for a tournament.' });
      return;
    }
    const result = registerForTournament(String(req.params.id || ''), auth.user.id, auth.user.displayName);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    grantMultiplayerAchievementsToAccount({
      userId: auth.user.id,
      achievementIds: ['ach-mp-tournament-participant'],
    });
    res.json({ ok: true, tournament: result.tournament });
  });

  app.post('/api/multiplayer/tournaments/:id/withdraw', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to withdraw from a tournament.' });
      return;
    }
    const result = withdrawFromTournament(String(req.params.id || ''), auth.user.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, tournament: result.tournament });
  });

  app.post('/api/multiplayer/tournaments/:id/start-match', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to launch a tournament match.' });
      return;
    }
    const tournamentId = String(req.params.id || '');
    const tournament = getTournamentById(tournamentId);
    if (!tournament || tournament.status !== 'active') {
      res.status(404).json({ error: 'Active tournament not found.' });
      return;
    }
    const body = (req.body ?? {}) as { tournamentMatchId?: string; matchSlotId?: string };
    const matchId = String(body.tournamentMatchId ?? body.matchSlotId ?? '').trim();
    const match = tournament.matches.find((m) => m.id === matchId);
    if (!match) {
      res.status(404).json({ error: 'Tournament bracket match not found.' });
      return;
    }
    if (match.status === 'completed') {
      res.status(409).json({ error: 'This tournament match has already been completed.' });
      return;
    }
    if (!match.player0UserId || !match.player1UserId) {
      res.status(409).json({ error: 'Both competitors must be assigned before starting this match.' });
      return;
    }
    if (auth.user.id !== match.player0UserId && auth.user.id !== match.player1UserId) {
      res.status(403).json({ error: 'Only assigned competitors can launch this tournament match.' });
      return;
    }

    // Reuse existing room if still active
    if (match.roomCode && rooms.has(match.roomCode)) {
      res.json({ ok: true, roomCode: match.roomCode, tournament });
      return;
    }

    const code = makeCode();
    const room: MultiplayerRoom = {
      roomCode: code,
      roomName: `${tournament.name} — R${match.round} M${match.position + 1}`,
      mode: 'tournament',
      visibility: 'private',
      format: 'tournament',
      allowSpectators: true,
      autoStartOnJoin: true,
      tournamentId: tournament.id,
      tournamentMatchId: match.id,
      tournamentName: tournament.name,
      allowedUserIds: [match.player0UserId, match.player1UserId],
      seats: [null, null],
      spectators: new Set(),
      state: null,
      createdAt: Date.now(),
    };
    rooms.set(code, room);
    const bound = bindRoomToTournamentMatch(tournament.id, match.id, code);
    const updated = bound.ok ? bound.tournament : tournament;

    const opponentId = auth.user.id === match.player0UserId ? match.player1UserId : match.player0UserId;
    addSocialNotificationForUser(opponentId, {
      kind: 'match_invite',
      title: `Tournament Match Ready`,
      message: `${auth.user.displayName} opened Room ${code} for ${tournament.name} (Round ${match.round}).`,
      dedupKey: `tmatch:${match.id}:${code}`,
      userId: auth.user.id,
      roomCode: code,
    });
    sendToUser(opponentId, { type: 'SOCIAL_NOTIFICATIONS_UPDATED' });

    res.status(200).json({ ok: true, roomCode: code, tournament: updated });
  });

  app.get('/api/ponyrec/deck/:code', ponyRecProxyLimiter, async (req, res) => {
    const rawCode = String(req.params.code || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(rawCode)) {
      res.status(400).json({ error: 'Invalid PonyRec deck code.' });
      return;
    }
    try {
      const upstream = await fetch(`https://ponyrec.net/api/decks/${encodeURIComponent(rawCode)}`, {
        signal: AbortSignal.timeout(6000),
        headers: {
          Accept: 'application/json',
          'User-Agent': 'LegendsOfEquestria-DeckBridge/1.0',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error:
            upstream.status === 404 || upstream.status === 403
              ? 'Deck not found or private on PonyRec. Make it Public/Unlisted on PonyRec, or paste Export -> Plain Text / DreamTCG.'
              : `PonyRec returned HTTP ${upstream.status}.`,
        });
        return;
      }
      const data = await upstream.json();
      res.json(data);
    } catch {
      res.status(502).json({
        error: 'Could not reach ponyrec.net in time. Please try again or paste plain text deck export.',
      });
    }
  });

  app.get('/api/chat/lobby', (req, res) => {
    const token = extractAuthToken(req);
    const result = getLobbyChatHistoryForUser(token);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ messages: result.messages, blockedUsers: result.blockedUsers });
  });

  app.get('/api/chat/match/:roomCode', (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to access match chat.' });
      return;
    }
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    const isParticipant = isUserMatchParticipant(room, auth.user.id);
    const result = getMatchChatHistoryForUser(token, code, isParticipant);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ messages: result.messages, blockedUsers: result.blockedUsers });
  });

  app.post('/api/chat/send', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Please sign in to send messages.' });
      return;
    }
    const body = req.body as { channelType?: ChatChannelType; roomCode?: string; text?: string };
    if (body?.channelType === 'match') {
      const code = String(body.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      const isParticipant = isUserMatchParticipant(room, auth.user.id);
      const result = appendMatchChatMessage(token, code, body.text, isParticipant);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      if (room) broadcastMatchChatMessage(room, result.message);
      res.status(201).json({ message: result.message });
      return;
    }
    const result = appendLobbyChatMessage(token, body?.text);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastLobbyChatMessage(result.message);
    res.status(201).json({ message: result.message });
  });

  app.get('/api/chat/blocks', (req, res) => {
    const token = extractAuthToken(req);
    const result = getBlockedUsersByToken(token);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ blockedUsers: result.blockedUsers });
  });

  app.post('/api/chat/block', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const body = req.body as { userId?: string; displayName?: string };
    const targetId = String(body?.userId ?? '').trim();
    const result = blockChatUserByToken(token, targetId, body?.displayName);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (auth) {
      const now = Date.now();
      for (const inv of matchInvites.values()) {
        if (
          inv.status === 'pending' &&
          ((inv.fromUserId === auth.user.id && inv.toUserId === targetId) ||
            (inv.fromUserId === targetId && inv.toUserId === auth.user.id))
        ) {
          inv.status = 'cancelled';
          inv.respondedAt = now;
          sendToUser(inv.fromUserId, { type: 'MATCH_INVITE_UPDATE', event: 'cancelled', invite: inv });
          sendToUser(inv.toUserId, { type: 'MATCH_INVITE_UPDATE', event: 'cancelled', invite: inv });
        }
      }
      sendToUser(auth.user.id, { type: 'FRIEND_LIST_UPDATE', reason: 'blocked', userId: targetId });
      sendToUser(targetId, { type: 'FRIEND_LIST_UPDATE', reason: 'blocked_by_other', userId: auth.user.id });
    }
    res.json({ ok: true, blockedUsers: result.blockedUsers });
  });

  app.post('/api/chat/unblock', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const body = req.body as { userId?: string };
    const targetId = String(body?.userId ?? '').trim();
    const result = unblockChatUserByToken(token, targetId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (auth) {
      sendToUser(auth.user.id, { type: 'FRIEND_LIST_UPDATE', reason: 'unblocked', userId: targetId });
    }
    res.json({ ok: true, blockedUsers: result.blockedUsers });
  });

  // -------------------------------------------------------------------------
  // Social: Persistent Friends, Search, Profiles & Direct Match Invitations
  // -------------------------------------------------------------------------

  const createOrReuseHostRoomForUser = (
    hostUserId: string,
    hostDisplayName: string,
    deck?: DeckList,
    playmatId?: string
  ): { ok: true; roomCode: string } | { ok: false; status: number; error: string } => {
    for (const room of rooms.values()) {
      if (
        !room.state &&
        !room.seats[1] &&
        room.seats[0]?.connected &&
        (room.seats[0].authUserId === hostUserId || room.seats[0].playerId === hostUserId)
      ) {
        if (playmatId) {
          room.seats[0].playmatId = resolveServerPlaymatId(playmatId, hostUserId);
        }
        return { ok: true, roomCode: room.roomCode };
      }
    }

    if (!deck) {
      return { ok: false, status: 400, error: 'Create or select a legal active deck before sending a match invite.' };
    }
    const issues = validateDeck(deck);
    if (issues.length > 0) {
      return { ok: false, status: 400, error: `Illegal deck rejected: ${issues[0].message}` };
    }

    const userSocketSet = userSockets.get(hostUserId);
    const hostWs = userSocketSet ? Array.from(userSocketSet).find((s) => s.readyState === WebSocket.OPEN) ?? null : null;
    if (!hostWs) {
      return { ok: false, status: 409, error: 'Active multiplayer socket required to host an invitation room.' };
    }

    const code = makeCode();
    const reconnectTok = makeReconnectToken();
    const room: MultiplayerRoom = {
      roomCode: code,
      roomName: `${hostDisplayName}'s Duel Room`,
      mode: 'private',
      visibility: 'private',
      format: 'casual',
      allowSpectators: false,
      autoStartOnJoin: true,
      seats: [
        {
          playerId: hostUserId,
          authUserId: hostUserId,
          playerName: hostDisplayName,
          deck,
          playmatId: resolveServerPlaymatId(playmatId, hostUserId),
          reconnectToken: reconnectTok,
          ws: hostWs,
          connected: true,
          ready: true,
        },
        null,
      ],
      spectators: new Set(),
      state: null,
      createdAt: Date.now(),
    };
    rooms.set(code, room);
    sendJson(hostWs, { type: 'ROOM_CREATED', roomCode: code, seatIndex: 0, reconnectToken: reconnectTok, room: serializeRoomSummary(room) });
    syncUserPresenceBroadcast(hostUserId);
    return { ok: true, roomCode: code };
  };

  const executeSendMatchInvite = (
    senderUserId: string,
    senderDisplayName: string,
    targetUserId: string,
    deck?: DeckList,
    preferredRoomCode?: string,
    playmatId?: string
  ): { ok: true; invite: MatchInviteRecord } | { ok: false; status: number; error: string } => {
    pruneExpiredInvites();
    const cleanTarget = targetUserId.trim();
    if (!cleanTarget || cleanTarget === senderUserId) {
      return { ok: false, status: 400, error: 'Choose a friend to invite.' };
    }
    if (isUserBlockedByAccount(senderUserId, cleanTarget) || isUserBlockedByAccount(cleanTarget, senderUserId)) {
      return { ok: false, status: 403, error: 'Cannot send match invitations to a blocked player.' };
    }
    if (!areUsersFriends(senderUserId, cleanTarget)) {
      return { ok: false, status: 403, error: 'You can only send direct match invitations to accepted friends.' };
    }

    const targetPresence = getUserPresence(cleanTarget);
    if (targetPresence.status === 'offline') {
      return { ok: false, status: 409, error: 'Friend is currently offline.' };
    }
    if (targetPresence.status === 'in_match') {
      return { ok: false, status: 409, error: 'Friend is already in a match and unavailable right now.' };
    }

    for (const inv of matchInvites.values()) {
      if (inv.status === 'pending' && inv.fromUserId === senderUserId && inv.toUserId === cleanTarget) {
        return { ok: false, status: 409, error: 'A pending match invitation has already been sent to this friend.' };
      }
    }

    let roomCodeToUse = '';
    if (preferredRoomCode) {
      const candidate = rooms.get(preferredRoomCode.trim().toUpperCase());
      if (
        candidate &&
        !candidate.state &&
        !candidate.seats[1] &&
        (candidate.seats[0]?.authUserId === senderUserId || candidate.seats[0]?.playerId === senderUserId)
      ) {
        if (playmatId && candidate.seats[0]) {
          candidate.seats[0].playmatId = resolveServerPlaymatId(playmatId, senderUserId);
        }
        roomCodeToUse = candidate.roomCode;
      }
    }
    if (!roomCodeToUse) {
      const roomRes = createOrReuseHostRoomForUser(senderUserId, senderDisplayName, deck, playmatId);
      if (!roomRes.ok) return roomRes;
      roomCodeToUse = roomRes.roomCode;
    }

    const now = Date.now();
    const invite: MatchInviteRecord = {
      id: `inv_${crypto.randomUUID()}`,
      fromUserId: senderUserId,
      toUserId: cleanTarget,
      roomCode: roomCodeToUse,
      status: 'pending',
      createdAt: now,
      expiresAt: now + INVITE_TTL_MS,
      fromProfile: getPublicProfileForUsers(cleanTarget, senderUserId, getUserPresence, getUserElo) ?? undefined,
      toProfile: getPublicProfileForUsers(senderUserId, cleanTarget, getUserPresence, getUserElo) ?? undefined,
    };
    matchInvites.set(invite.id, invite);

    const notification = addSocialNotificationForUser(cleanTarget, {
      kind: 'match_invite',
      title: 'Match Invitation',
      message: `${senderDisplayName} invited you to a 1v1 Duel (Room ${roomCodeToUse}).`,
      dedupKey: `inv:${invite.id}`,
      userId: senderUserId,
      roomCode: roomCodeToUse,
      inviteId: invite.id,
      avatar: getAccountPublicAvatar(senderUserId),
    });

    sendToUser(cleanTarget, { type: 'MATCH_INVITE_UPDATE', event: 'received', invite });
    if (notification) {
      sendToUser(cleanTarget, { type: 'SOCIAL_NOTIFICATION', notification });
    }
    sendToUser(senderUserId, { type: 'MATCH_INVITE_UPDATE', event: 'sent', invite });
    return { ok: true, invite };
  };

  const executeRespondMatchInvite = (
    actorUserId: string,
    actorDisplayName: string,
    inviteId: string,
    action: 'accept' | 'decline' | 'cancel'
  ): { ok: true; invite: MatchInviteRecord; roomCode?: string } | { ok: false; status: number; error: string } => {
    pruneExpiredInvites();
    const invite = matchInvites.get(inviteId.trim());
    if (!invite) {
      return { ok: false, status: 404, error: 'Match invitation not found or expired.' };
    }
    if (invite.status !== 'pending') {
      return { ok: false, status: 410, error: `Invitation is already ${invite.status}.` };
    }

    if (action === 'cancel') {
      if (invite.fromUserId !== actorUserId) {
        return { ok: false, status: 403, error: 'Only the sender can cancel this invitation.' };
      }
      invite.status = 'cancelled';
      invite.respondedAt = Date.now();
      addSocialNotificationForUser(invite.toUserId, {
        kind: 'match_invite',
        title: 'Match Invitation Cancelled',
        message: 'This match invitation was cancelled.',
        dedupKey: `inv:${invite.id}`,
        userId: invite.fromUserId,
        roomCode: invite.roomCode,
        inviteId: invite.id,
        read: true,
      });
      sendToUser(invite.toUserId, { type: 'MATCH_INVITE_UPDATE', event: 'cancelled', invite });
      sendToUser(invite.toUserId, { type: 'SOCIAL_NOTIFICATIONS_UPDATED' });
      sendToUser(invite.fromUserId, { type: 'MATCH_INVITE_UPDATE', event: 'cancelled', invite });
      return { ok: true, invite };
    }

    if (invite.toUserId !== actorUserId) {
      return { ok: false, status: 403, error: 'Only the invited friend can respond.' };
    }

    if (action === 'decline') {
      invite.status = 'declined';
      invite.respondedAt = Date.now();
      addSocialNotificationForUser(invite.toUserId, {
        kind: 'match_invite',
        title: 'Match Invitation',
        message: `Declined duel invite (Room ${invite.roomCode}).`,
        dedupKey: `inv:${invite.id}`,
        userId: invite.fromUserId,
        roomCode: invite.roomCode,
        inviteId: invite.id,
        read: true,
      });
      sendToUser(invite.fromUserId, {
        type: 'MATCH_INVITE_UPDATE',
        event: 'declined',
        invite,
        actorDisplayName,
      });
      sendToUser(invite.toUserId, { type: 'MATCH_INVITE_UPDATE', event: 'declined', invite });
      sendToUser(invite.toUserId, { type: 'SOCIAL_NOTIFICATIONS_UPDATED' });
      return { ok: true, invite };
    }

    // Accept
    const room = rooms.get(invite.roomCode);
    if (!room || room.state || room.seats[1]) {
      invite.status = 'expired';
      invite.respondedAt = Date.now();
      sendToUser(invite.fromUserId, { type: 'MATCH_INVITE_UPDATE', event: 'expired', invite });
      sendToUser(invite.toUserId, { type: 'MATCH_INVITE_UPDATE', event: 'expired', invite });
      return { ok: false, status: 410, error: 'Invitation room is no longer available.' };
    }
    invite.status = 'accepted';
    invite.respondedAt = Date.now();
    addSocialNotificationForUser(invite.toUserId, {
      kind: 'match_invite',
      title: 'Match Invitation',
      message: `Joined duel invite (Room ${invite.roomCode}).`,
      dedupKey: `inv:${invite.id}`,
      userId: invite.fromUserId,
      roomCode: invite.roomCode,
      inviteId: invite.id,
      read: true,
    });
    sendToUser(invite.fromUserId, {
      type: 'MATCH_INVITE_UPDATE',
      event: 'accepted',
      invite,
      actorDisplayName,
    });
    sendToUser(invite.toUserId, { type: 'MATCH_INVITE_UPDATE', event: 'accepted', invite });
    sendToUser(invite.toUserId, { type: 'SOCIAL_NOTIFICATIONS_UPDATED' });
    return { ok: true, invite, roomCode: invite.roomCode };
  };

  app.get('/api/social/state', (req, res) => {
    const token = extractAuthToken(req);
    const snap = getSocialSnapshotByToken(token, getUserPresence, getUserElo);
    if (!snap.ok) {
      res.status(snap.status).json({ error: snap.error });
      return;
    }
    const invites = getPendingInvitesForUser(snap.viewerUserId);
    res.json({
      friends: snap.friends,
      incomingRequests: snap.incomingRequests,
      outgoingRequests: snap.outgoingRequests,
      incomingInvites: invites.incomingInvites,
      outgoingInvites: invites.outgoingInvites,
      blockedUsers: snap.blockedUsers,
      notifications: snap.notifications,
      unreadNotificationsCount: snap.unreadNotificationsCount,
      privacy: snap.privacy,
      myPresence: getUserPresence(snap.viewerUserId),
    });
  });

  app.get('/api/social/search', (req, res) => {
    const token = extractAuthToken(req);
    const query = String(req.query.q ?? '');
    const result = searchPlayersByToken(token, query, getUserPresence, getUserElo);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ players: result.players });
  });

  app.get('/api/social/profile/:userId', (req, res) => {
    const token = extractAuthToken(req);
    const result = getPublicProfileByToken(token, String(req.params.userId ?? ''), getUserPresence, getUserElo);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ profile: result.profile });
  });

  app.post('/api/social/friends/request', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const body = req.body as { targetUserId?: string };
    const result = sendFriendRequestByToken(token, String(body?.targetUserId ?? ''), getUserPresence, getUserElo);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (result.autoAccepted) {
      sendToUser(result.toUserId, {
        type: 'FRIEND_LIST_UPDATE',
        reason: 'request_accepted',
        userId: result.fromUserId,
        displayName: result.fromDisplayName,
        avatar: getAccountPublicAvatar(result.fromUserId),
      });
      sendToUser(result.fromUserId, {
        type: 'FRIEND_LIST_UPDATE',
        reason: 'request_accepted',
        userId: result.toUserId,
        displayName: result.toDisplayName,
        avatar: getAccountPublicAvatar(result.toUserId),
      });
      sendToUser(result.toUserId, { type: 'SOCIAL_NOTIFICATION', notification: result.targetNotification });
      if (result.senderNotification) {
        sendToUser(result.fromUserId, { type: 'SOCIAL_NOTIFICATION', notification: result.senderNotification });
      }
    } else {
      sendToUser(result.toUserId, {
        type: 'FRIEND_REQUEST_UPDATE',
        event: 'received',
        requestId: result.requestId,
        fromUserId: result.fromUserId,
        fromDisplayName: result.fromDisplayName,
        profile: result.fromProfileForTarget,
      });
      sendToUser(result.toUserId, { type: 'SOCIAL_NOTIFICATION', notification: result.targetNotification });
      sendToUser(result.fromUserId, {
        type: 'FRIEND_REQUEST_UPDATE',
        event: 'sent',
        requestId: result.requestId,
        toUserId: result.toUserId,
      });
    }
    res.status(201).json({
      ok: true,
      autoAccepted: result.autoAccepted,
      requestId: result.requestId,
    });
  });

  app.post('/api/social/friends/respond', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const body = req.body as { requestId?: string; action?: 'accept' | 'decline' | 'cancel' };
    const action = body?.action === 'accept' || body?.action === 'decline' || body?.action === 'cancel' ? body.action : null;
    if (!action) {
      res.status(400).json({ error: 'Invalid friend request action.' });
      return;
    }
    const result = respondFriendRequestByToken(token, String(body?.requestId ?? ''), action, getUserPresence, getUserElo);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (result.action === 'accept') {
      sendToUser(result.fromUserId, {
        type: 'FRIEND_LIST_UPDATE',
        reason: 'request_accepted',
        userId: result.toUserId,
        displayName: result.actorDisplayName,
        avatar: getAccountPublicAvatar(result.toUserId),
      });
      if (result.senderNotification) {
        sendToUser(result.fromUserId, { type: 'SOCIAL_NOTIFICATION', notification: result.senderNotification });
      }
      sendToUser(result.toUserId, {
        type: 'FRIEND_LIST_UPDATE',
        reason: 'request_accepted',
        userId: result.fromUserId,
      });
      sendToUser(result.toUserId, { type: 'SOCIAL_NOTIFICATIONS_UPDATED' });
    } else {
      sendToUser(result.otherUserId, {
        type: 'FRIEND_REQUEST_UPDATE',
        event: result.action,
        requestId: result.requestId,
      });
      sendToUser(result.action === 'cancel' ? result.fromUserId : result.toUserId, {
        type: 'FRIEND_REQUEST_UPDATE',
        event: result.action,
        requestId: result.requestId,
      });
      sendToUser(result.toUserId, { type: 'SOCIAL_NOTIFICATIONS_UPDATED' });
    }
    res.json({ ok: true, action: result.action, requestId: result.requestId });
  });

  app.post('/api/social/friends/remove', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    const body = req.body as { targetUserId?: string };
    const result = removeFriendByToken(token, String(body?.targetUserId ?? ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (auth) {
      sendToUser(auth.user.id, { type: 'FRIEND_LIST_UPDATE', reason: 'removed', userId: result.removedUserId });
      sendToUser(result.removedUserId, { type: 'FRIEND_LIST_UPDATE', reason: 'removed', userId: auth.user.id });
    }
    res.json({ ok: true, removedUserId: result.removedUserId });
  });

  app.post('/api/social/friends/favorite', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const body = (req.body ?? {}) as { targetUserId?: string };
    const result = toggleFavoriteFriendByToken(token, String(body.targetUserId ?? ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, targetUserId: result.targetUserId, isFavorite: result.isFavorite });
  });

  app.post('/api/social/invites/send', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to send match invitations.' });
      return;
    }
    const body = req.body as { targetUserId?: string; deck?: DeckList; roomCode?: string; playmatId?: string };
    const result = executeSendMatchInvite(
      auth.user.id,
      auth.user.displayName,
      String(body?.targetUserId ?? ''),
      body?.deck,
      body?.roomCode,
      body?.playmatId
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, invite: result.invite });
  });

  app.post('/api/social/invites/respond', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to respond to invitations.' });
      return;
    }
    const body = req.body as { inviteId?: string; action?: 'accept' | 'decline' | 'cancel' };
    const action = body?.action === 'accept' || body?.action === 'decline' || body?.action === 'cancel' ? body.action : null;
    if (!action) {
      res.status(400).json({ error: 'Invalid invitation response action.' });
      return;
    }
    const result = executeRespondMatchInvite(auth.user.id, auth.user.displayName, String(body?.inviteId ?? ''), action);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, invite: result.invite, roomCode: result.roomCode });
  });

  app.post('/api/social/notifications/read', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const body = (req.body ?? {}) as { notificationId?: string; all?: boolean };
    const result = markNotificationsReadByToken(token, {
      notificationId: typeof body.notificationId === 'string' ? body.notificationId : undefined,
      all: Boolean(body.all),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    sendToUser(auth.user.id, {
      type: 'SOCIAL_NOTIFICATIONS_UPDATED',
      notifications: result.notifications,
      unreadNotificationsCount: result.unreadNotificationsCount,
    });
    res.json({
      ok: true,
      notifications: result.notifications,
      unreadNotificationsCount: result.unreadNotificationsCount,
    });
  });

  app.post('/api/social/report', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const body = (req.body ?? {}) as { targetUserId?: string; reason?: string; details?: string };
    const result = submitPlayerReportByToken(token, {
      targetUserId: String(body.targetUserId ?? ''),
      reason: String(body.reason ?? 'Inappropriate profile or conduct'),
      details: typeof body.details === 'string' ? body.details : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, reportId: result.reportId });
  });

  app.post('/api/chat/report', socialAndChatHttpLimiter, (req, res) => {
    const token = extractAuthToken(req);
    const auth = getUserByToken(token);
    if (!auth) {
      res.status(401).json({ error: 'Sign in required to report a message.' });
      return;
    }
    const body = req.body as {
      messageId?: string;
      channelType?: ChatChannelType;
      roomCode?: string;
      reason?: string;
    };
    const channelType: ChatChannelType = body?.channelType === 'match' ? 'match' : 'lobby';
    const roomCode = body?.roomCode ? String(body.roomCode).trim().toUpperCase() : undefined;
    const isMatchParticipant =
      channelType === 'match' && roomCode ? isUserMatchParticipant(rooms.get(roomCode), auth.user.id) : false;

    const result = submitChatReportByToken(token, {
      messageId: String(body?.messageId ?? ''),
      channelType,
      roomCode,
      reason: String(body?.reason ?? 'Inappropriate message'),
      isMatchParticipant,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, reportId: result.reportId });
  });

  // -------------------------------------------------------------------------
  // Public Read-Only Active Card Overrides (Non-sensitive gameplay data)
  // -------------------------------------------------------------------------
  app.get('/api/config/card-overrides', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ overrides: getAllCardOverrides(), contentOverrides: getContentOverrides() });
  });

  // -------------------------------------------------------------------------
  // Developer Control Centre API (Strict Server-Side Passcode & Session Auth)
  // -------------------------------------------------------------------------
  const devAuthLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    errorMessage: 'Too many developer authentication attempts. Please wait a minute.',
  });

  const devWriteLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 120,
    errorMessage: 'Developer API rate limit reached. Slow down briefly.',
  });

  const devBulkArtworkLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 600,
    errorMessage: 'Bulk artwork upload rate limit reached. Pausing briefly before retry.',
  });

  const extractDevToken = (req: express.Request): string | null => {
    const xDev = req.headers['x-dev-token'];
    if (typeof xDev === 'string' && xDev.trim()) return xDev.trim();
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
      const tok = auth.slice(7).trim();
      if (tok.startsWith('loedev_')) return tok;
    }
    const cookieTok = extractCookieByName(req.headers.cookie, DEV_SESSION_COOKIE_NAME);
    if (cookieTok && cookieTok.startsWith('loedev_')) return cookieTok;
    return null;
  };

  const requireDevSession = (
    req: express.Request,
    res: express.Response
  ): { actorLabel: string; expiresAt: number } | null => {
    const session = verifyDevToken(extractDevToken(req));
    if (!session) {
      res.status(401).json({
        error: 'Developer authorization required. Sign in with your server developer passcode.',
      });
      return null;
    }
    return { actorLabel: session.actorLabel, expiresAt: session.expiresAt };
  };

  app.get('/api/dev/auth/status', (req, res) => {
    const session = verifyDevToken(extractDevToken(req));
    const authMode = getDevAuthMode();
    const counts = getDevCentreCounts();
    res.json({
      authenticated: Boolean(session),
      authMode,
      requiresFirstRunSetup: authMode === 'unclaimed_first_run',
      actorLabel: session?.actorLabel ?? null,
      expiresAt: session?.expiresAt ?? null,
      liveStats: {
        activeRooms: rooms.size,
        ...counts,
      },
    });
  });

  app.post('/api/dev/auth/claim', devAuthLimiter, (req, res) => {
    const body = (req.body ?? {}) as { passcode?: string; actorLabel?: string };
    const result = claimFirstRunDevPasscode(String(body.passcode ?? ''), body.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setDevSessionCookie(req, res, result.token);
    res.status(201).json({
      ok: true,
      token: result.token,
      actorLabel: result.session.actorLabel,
      expiresAt: result.session.expiresAt,
    });
  });

  app.post('/api/dev/auth/login', devAuthLimiter, (req, res) => {
    const body = (req.body ?? {}) as { passcode?: string; actorLabel?: string };
    const result = loginDevWithPasscode(String(body.passcode ?? ''), body.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setDevSessionCookie(req, res, result.token);
    res.json({
      ok: true,
      token: result.token,
      actorLabel: result.session.actorLabel,
      expiresAt: result.session.expiresAt,
    });
  });

  app.post('/api/dev/auth/logout', (req, res) => {
    const tok = extractDevToken(req);
    revokeDevToken(tok);
    clearDevSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/dev/auth/rotate-passcode', devAuthLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { currentPasscode?: string; newPasscode?: string };
    const result = rotateClaimedDevPasscode(
      String(body.currentPasscode ?? ''),
      String(body.newPasscode ?? ''),
      dev.actorLabel
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/dev/cards/overrides', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ overrides: getAllCardOverrides() });
  });

  app.put('/api/dev/cards/overrides/:cardId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const body = (req.body ?? {}) as Partial<DevCardOverride>;
    const result = saveCardOverride(cardId, body, dev.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    abilityRegistry.clearCache();
    res.json({
      ok: true,
      override: result.override,
      autoBackup: result.autoBackup,
      overrides: getAllCardOverrides(),
    });
  });

  app.delete('/api/dev/cards/overrides/:cardId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const result = revertCardOverride(cardId, dev.actorLabel);
    abilityRegistry.clearCache();
    res.json({
      ok: true,
      removed: result.removed,
      autoBackup: result.autoBackup,
      overrides: getAllCardOverrides(),
    });
  });

  app.get('/api/dev/content/overrides', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ overrides: getContentOverrides() });
  });

  app.put('/api/dev/content/overrides', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      cosmetics?: DevContentOverrides['cosmetics'];
      quests?: DevContentOverrides['quests'];
      reason?: string;
    };
    const result = saveContentOverrides(
      { cosmetics: body.cosmetics, quests: body.quests },
      dev.actorLabel,
      body.reason || 'Updated content overrides'
    );
    res.json({
      ok: true,
      overrides: result.overrides,
      autoBackup: result.autoBackup,
    });
  });

  app.get('/api/dev/backups', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ backups: listDevBackups() });
  });

  app.post('/api/dev/backups', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { scope?: DevBackupScope; description?: string };
    const allowedScopes: DevBackupScope[] = [
      'card_overrides',
      'content_overrides',
      'import_history',
      'full_dev_config',
      'accounts_snapshot',
    ];
    const scope = allowedScopes.includes(body.scope as DevBackupScope)
      ? (body.scope as DevBackupScope)
      : 'full_dev_config';
    const record = createDevBackup(scope, String(body.description ?? ''), dev.actorLabel, false);
    res.status(201).json({ ok: true, backup: record, backups: listDevBackups() });
  });

  app.get('/api/dev/backups/:backupId/preview', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const backupId = String(req.params.backupId || '');
    const result = previewDevBackupRestore(backupId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, preview: result.preview });
  });

  app.post('/api/dev/backups/:backupId/restore', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const backupId = String(req.params.backupId || '');
    const body = (req.body ?? {}) as { confirmAccountOverwrite?: boolean };
    const result = restoreDevBackup(backupId, dev.actorLabel, Boolean(body.confirmAccountOverwrite));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    abilityRegistry.clearCache();
    res.json({
      ok: true,
      restoredScope: result.restoredScope,
      safetyBackup: result.safetyBackup,
      cardOverrides: getAllCardOverrides(),
      contentOverrides: getContentOverrides(),
      backups: listDevBackups(),
    });
  });

  app.get('/api/dev/imports', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ imports: listDevImportHistory() });
  });

  app.post('/api/dev/imports', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as Omit<DevImportHistoryRecord, 'id' | 'timestamp' | 'actor'>;
    const record = recordDevImportHistory(
      {
        assetType: body.assetType || 'card_artwork_batch',
        sourceLabel: String(body.sourceLabel || 'Artwork Import'),
        totalFiles: Math.max(0, Number(body.totalFiles || 0)),
        matchedCount: Math.max(0, Number(body.matchedCount || 0)),
        importedCount: Math.max(0, Number(body.importedCount || 0)),
        replacedCount: Math.max(0, Number(body.replacedCount || 0)),
        failedCount: Math.max(0, Number(body.failedCount || 0)),
        unmatchedCount: Math.max(0, Number(body.unmatchedCount || 0)),
        sampleFiles: Array.isArray(body.sampleFiles) ? body.sampleFiles : [],
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 300) : undefined,
      },
      dev.actorLabel
    );
    res.status(201).json({ ok: true, record, imports: listDevImportHistory() });
  });

  app.post('/api/dev/imports/:importId/revert', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const result = markImportHistoryReverted(String(req.params.importId || ''), dev.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, record: result.record, imports: listDevImportHistory() });
  });

  app.get('/api/dev/audit', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const limit = Number(req.query.limit || 200);
    res.json({ entries: listDevAuditLog(Number.isFinite(limit) ? limit : 200) });
  });

  app.get('/api/dev/mp/sandboxes', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ sandboxes: listSandboxRooms() });
  });

  app.post('/api/dev/mp/sandboxes', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      player0Name?: string;
      player1Name?: string;
      deck0TemplateId?: string;
      deck1TemplateId?: string;
    };
    const inspection = createSandboxRoom({ ...body, actor: dev.actorLabel });
    res.status(201).json({ ok: true, inspection, sandboxes: listSandboxRooms() });
  });

  app.get('/api/dev/mp/sandboxes/:sandboxId', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const inspection = inspectSandboxRoom(String(req.params.sandboxId || ''));
    if (!inspection) {
      res.status(404).json({ error: 'Sandbox room not found.' });
      return;
    }
    res.json({ ok: true, inspection });
  });

  app.post('/api/dev/mp/sandboxes/:sandboxId/step', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      seatIndex?: 0 | 1;
      mode?: 'auto_legal' | 'custom_action' | 'invalid_probe' | 'simultaneous_race' | 'disconnect' | 'reconnect';
      action?: GameAction;
      clientActionId?: string;
    };
    const seatIndex: 0 | 1 = body.seatIndex === 1 ? 1 : 0;
    const result = stepSandboxRoomAction(String(req.params.sandboxId || ''), {
      seatIndex,
      mode: body.mode || 'auto_legal',
      action: body.action,
      clientActionId: body.clientActionId,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, inspection: result.inspection, outcome: result.outcome });
  });

  app.delete('/api/dev/mp/sandboxes/:sandboxId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const removed = deleteSandboxRoom(String(req.params.sandboxId || ''), dev.actorLabel);
    res.json({ ok: true, removed, sandboxes: listSandboxRooms() });
  });

  // ============================================================================
  // DEVELOPER MODE — MULTIPLAYER CONTROL CENTRE
  // ============================================================================

  app.get('/api/dev/multiplayer/monitor', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    let activeMatches = 0;
    let totalSpectators = 0;
    const roomList: CustomRoomSummary[] = [];
    for (const room of rooms.values()) {
      if (room.state && room.state.phase !== 'GAME_OVER') activeMatches += 1;
      totalSpectators += room.spectators.size;
      roomList.push(serializeRoomSummary(room));
    }
    res.json({
      serverHealthy: true,
      uptimeSec: Math.round(process.uptime()),
      connectedSockets: wss.clients.size,
      onlineAuthenticatedUsers: userSockets.size,
      activeRoomsCount: rooms.size,
      activeMatchesCount: activeMatches,
      totalSpectators,
      queueStats: getQueueStatsSnapshot(),
      activeRooms: roomList.sort((a, b) => b.createdAt - a.createdAt),
      activeSeason: getActiveSeason(),
      eloConfig: getRankedEloConfig(),
      recentErrors: getRecentMultiplayerErrors(30),
    });
  });

  app.get('/api/dev/multiplayer/players', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const query = String(req.query.q ?? '').trim();
    const accounts = getAccountsForDevMultiplayer(query);
    const cfg = getRankedEloConfig();
    const players = accounts.map((acc) => {
      const stats = getPlayerCompetitiveStats(acc.userId);
      const tier = resolveRankTier(stats.currentElo, cfg.tiers);
      return {
        userId: acc.userId,
        displayName: acc.displayName,
        publicTag: acc.publicTag,
        level: acc.level,
        elo: stats.currentElo,
        mpWins: stats.mpWins,
        mpMatches: stats.totalMpMatches,
        rankTierName: tier.name,
        createdAt: acc.createdAt,
      };
    });
    res.json({
      players,
      reports: getModerationReportsForDev(),
    });
  });

  app.put('/api/dev/multiplayer/ranked-config', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as Partial<RankedEloConfig>;
    const updated = updateRankedEloConfig(body);
    if (!updated.ok) {
      res.status(400).json({ error: updated.error });
      return;
    }
    res.json({ ok: true, config: updated.config });
  });

  app.post('/api/dev/multiplayer/seasons', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      durationDays?: number;
      softReset?: boolean;
    };
    const result = startNewCompetitiveSeason({
      name: String(body.name ?? ''),
      description: typeof body.description === 'string' ? body.description : undefined,
      durationDays: typeof body.durationDays === 'number' ? body.durationDays : undefined,
      softReset: Boolean(body.softReset),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    if (result.championUserId) {
      grantMultiplayerAchievementsToAccount({
        userId: result.championUserId,
        achievementIds: ['ach-mp-season-champion'],
      });
    }
    res.status(201).json({
      ok: true,
      previousSeason: result.previousSeason,
      newSeason: result.newSeason,
      seasons: getAllSeasons(),
    });
  });

  app.get('/api/dev/multiplayer/tournaments', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({
      tournaments: listTournaments({ includeDraftsAndArchived: true }),
      pastChampions: getPastTournamentChampions(),
    });
  });

  app.post('/api/dev/multiplayer/tournaments', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      format?: TournamentFormat;
      maxParticipants?: number;
      minParticipants?: number;
      rewardBitsFirst?: number;
      rewardBitsParticipant?: number;
      publishImmediately?: boolean;
    };
    const allowedFormats: TournamentFormat[] = ['single_elimination', 'double_elimination', 'round_robin'];
    const format = allowedFormats.includes(body.format as TournamentFormat)
      ? (body.format as TournamentFormat)
      : 'single_elimination';
    const result = createTournament({
      name: String(body.name ?? ''),
      description: body.description,
      format,
      maxParticipants: body.maxParticipants,
      minParticipants: body.minParticipants,
      rewardBitsFirst: body.rewardBitsFirst,
      rewardBitsParticipant: body.rewardBitsParticipant,
      publishImmediately: Boolean(body.publishImmediately),
      createdBy: dev.actorLabel,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, tournament: result.tournament });
  });

  app.put('/api/dev/multiplayer/tournaments/:id', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const tournamentId = String(req.params.id || '');
    const body = (req.body ?? {}) as Partial<{
      name: string;
      description: string;
      format: TournamentFormat;
      maxParticipants: number;
      minParticipants: number;
      rewardBitsFirst: number;
      rewardBitsParticipant: number;
      status: TournamentStatus;
      startBracket: boolean;
    }>;
    if (body.startBracket || body.status === 'active') {
      const existing = getTournamentById(tournamentId);
      if (existing && (existing.status === 'upcoming' || existing.status === 'draft')) {
        const started = startTournamentBracket(tournamentId);
        if (!started.ok) {
          res.status(400).json({ error: started.error });
          return;
        }
        res.json({ ok: true, tournament: started.tournament });
        return;
      }
    }
    const result = updateTournament(tournamentId, body);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, tournament: result.tournament });
  });

  app.post('/api/dev/multiplayer/rooms/:roomCode/close', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: `Room "${code}" not found.` });
      return;
    }
    clearSeatDisconnectTimer(room, 0);
    clearSeatDisconnectTimer(room, 1);
    for (const seat of room.seats) {
      if (seat?.ws && seat.ws.readyState === WebSocket.OPEN) {
        sendJson(seat.ws, { type: 'ERROR', code: 'ROOM_CLOSED_BY_ADMIN', message: `Room ${code} was closed by a moderator.` });
      }
    }
    for (const specWs of room.spectators) {
      const specMeta = socketMeta.get(specWs);
      if (specMeta) specMeta.spectatingRoomCode = null;
      if (specWs.readyState === WebSocket.OPEN) {
        sendJson(specWs, { type: 'SPECTATOR_ENDED', roomCode: code, reason: 'Room closed by moderator.' });
      }
    }
    room.spectators.clear();
    rooms.delete(code);
    deleteMatchChatRoom(code);
    cancelInvitesForRoom(code, 'cancelled');
    res.json({ ok: true, closedRoomCode: code });
  });

  // ============================================================================
  // GLOBAL CMS — PUBLIC READ-ONLY PUBLISHED CONTENT (ALL PLAYERS / DEVICES)
  // ============================================================================

  app.get('/api/content/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(getPublishedCmsVersionInfo());
  });

  app.get('/api/content/published', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(getPublishedCmsBundle());
  });

  app.get('/api/content/card-artwork', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(getPublishedCardArtworkPayload());
  });

  app.get('/api/content/card-library/registry', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(buildCentralCardImageRegistryPayload());
  });

  const handlePublicContentAsset = (req: express.Request, res: express.Response, isHeadOnly: boolean): void => {
    const assetId = decodeURIComponent(String(req.params.assetId || ''));
    const result = readCmsAssetBinary(assetId, false);
    if (!result.ok) {
      res.setHeader('Cache-Control', 'no-store');
      if (isHeadOnly) {
        res.status(result.status).end();
      } else {
        res.status(result.status).json({ error: result.error });
      }
      return;
    }
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('ETag', result.etag);
    // Versioned/hashed URLs (`?v=...`) are immutable for fast CDN/browser caching while instantly busting on republish
    const hasVersionTag = typeof req.query.v === 'string' && req.query.v.trim().length > 0;
    res.setHeader(
      'Cache-Control',
      hasVersionTag ? 'public, max-age=31536000, immutable' : 'public, max-age=60, must-revalidate'
    );
    if (req.headers['if-none-match'] === result.etag) {
      res.status(304).end();
      return;
    }
    if (isHeadOnly) {
      res.status(200).end();
      return;
    }
    res.send(result.buffer);
  };

  app.get('/api/content/assets/:assetId', (req, res) => {
    handlePublicContentAsset(req, res, false);
  });

  app.head('/api/content/assets/:assetId', (req, res) => {
    handlePublicContentAsset(req, res, true);
  });

  // ============================================================================
  // GLOBAL CMS — AUTHENTICATED DEVELOPER DRAFT, ASSETS, VALIDATE, PUBLISH & ROLLBACK
  // ============================================================================

  app.get('/api/dev/cms/state', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json(getCmsDeveloperState());
  });

  app.get('/api/dev/cms/assets/:assetId/file', (req, res) => {
    // Support token in header OR query param only for <img> previews while keeping strict server verification
    const headerTok = extractDevToken(req);
    const queryTok = typeof req.query.devToken === 'string' ? req.query.devToken.trim() : null;
    const session = verifyDevToken(headerTok || queryTok);
    if (!session) {
      res.status(401).json({ error: 'Developer authorization required to view unpublished draft assets.' });
      return;
    }
    const assetId = decodeURIComponent(String(req.params.assetId || ''));
    const result = readCmsAssetBinary(assetId, true);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(result.buffer);
  });

  app.post('/api/dev/cms/assets/upload', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      category?: CmsAssetCategory;
      fileName?: string;
      dataUrl?: string;
      width?: number;
      height?: number;
      assignedTargetType?: CmsAssetRecord['assignedTargetType'];
      assignedTargetId?: string;
    };
    const result = uploadCmsAsset(
      {
        name: String(body.name ?? body.fileName ?? ''),
        description: body.description,
        category: (body.category as CmsAssetCategory) || 'other',
        fileName: String(body.fileName ?? 'image.png'),
        dataUrl: String(body.dataUrl ?? ''),
        width: body.width,
        height: body.height,
        assignedTargetType: body.assignedTargetType,
        assignedTargetId: body.assignedTargetId,
      },
      dev.actorLabel
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({
      ok: true,
      asset: result.asset,
      duplicateOf: result.duplicateOf ?? null,
      state: getCmsDeveloperState(),
    });
  });

  app.put('/api/dev/cms/assets/:assetId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const assetId = decodeURIComponent(String(req.params.assetId || ''));
    const body = (req.body ?? {}) as {
      name?: string;
      description?: string;
      category?: CmsAssetCategory;
      assignedTargetType?: CmsAssetRecord['assignedTargetType'] | null;
      assignedTargetId?: string | null;
      replaceDataUrl?: string;
      replaceFileName?: string;
      width?: number;
      height?: number;
      unarchive?: boolean;
    };
    const result = updateOrReplaceCmsAsset(assetId, body, dev.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      asset: result.asset,
      state: getCmsDeveloperState(),
    });
  });

  app.delete('/api/dev/cms/assets/:assetId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const assetId = decodeURIComponent(String(req.params.assetId || ''));
    const forceDeleteDraft = req.query.force === 'true';
    const result = deleteOrArchiveCmsAsset(assetId, dev.actorLabel, forceDeleteDraft);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      mode: result.mode,
      assetId: result.assetId,
      state: getCmsDeveloperState(),
    });
  });

  app.post('/api/dev/card-artwork/upload', devBulkArtworkLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      cardId?: string;
      fileName?: string;
      dataUrl?: string;
      width?: number;
      height?: number;
      orientation?: 'portrait' | 'landscape';
      matchMethod?: CardArtworkMatchMethod;
      matchConfidence?: 'exact' | 'verified' | 'manual';
      verified?: boolean;
      allowReplace?: boolean;
    };
    const result = uploadSharedCardArtwork(
      {
        cardId: String(body.cardId ?? ''),
        fileName: String(body.fileName ?? ''),
        dataUrl: String(body.dataUrl ?? ''),
        width: body.width,
        height: body.height,
        orientation: body.orientation,
        matchMethod: body.matchMethod,
        matchConfidence: body.matchConfidence,
        verified: body.verified,
        allowReplace: Boolean(body.allowReplace),
      },
      dev.actorLabel
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.status(201).json({
      ok: true,
      entry: result.entry,
      asset: result.asset,
      replacedExisting: result.replacedExisting,
      state: getCmsDeveloperState(),
    });
  });

  app.delete('/api/dev/card-artwork/:cardId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const result = removeSharedCardArtworkDraft(cardId, dev.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      cardId: result.cardId,
      removed: result.removed,
      state: getCmsDeveloperState(),
    });
  });

  app.get('/api/dev/card-artwork/sync-audit', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      report: runSharedCardArtworkSyncAudit(),
    });
  });

  app.post('/api/dev/card-artwork/diagnostics/live-player-test', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;

    const localPort = req.socket.localPort || PORT;
    const loopbackBase = `http://127.0.0.1:${localPort}`;
    const pub = getPublishedCmsBundle();
    const draft = getCmsDraftBundle();
    const assetsIndex = loadCmsAssetsIndex();
    const audit = runSharedCardArtworkSyncAudit();
    const auditByCardId = new Map(audit.sharedAndOfficialCards.map((r) => [r.cardId, r]));

    // 1. Probe public unauthenticated endpoints (ZERO cookies, ZERO auth headers, ZERO dev tokens)
    const probeJson = async (pathname: string) => {
      try {
        const resp = await fetch(`${loopbackBase}${pathname}`, {
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        const data = resp.ok ? ((await resp.json()) as Record<string, unknown>) : null;
        return { ok: resp.ok, status: resp.status, data };
      } catch {
        return { ok: false, status: 0, data: null };
      }
    };

    const [verProbe, pubProbe, artProbe] = await Promise.all([
      probeJson('/api/content/version'),
      probeJson('/api/content/published'),
      probeJson('/api/content/card-artwork'),
    ]);

    // 2. Probe every published custom card artwork binary as an unauthenticated non-developer player
    const publishedEntries = Object.values(pub.cardArtworks ?? {});
    const cards: SharedArtworkLivePlayerCardCheck[] = [];
    for (const entry of publishedEntries) {
      const cardMeta = cardDB.getCardById(entry.cardId);
      const auditRec = auditByCardId.get(entry.cardId);
      const cacheVersionMatch = /[?&]v=([^&#]+)/.exec(entry.publicUrl || '');
      const cacheVersion = cacheVersionMatch ? decodeURIComponent(cacheVersionMatch[1]) : `v${entry.publishedVersion ?? pub.version}`;

      const safePath = entry.publicUrl?.startsWith('/') ? entry.publicUrl : `/api/content/assets/${encodeURIComponent(entry.assetId)}`;
      let httpStatus = 0;
      let contentType = '';
      let byteSize = 0;
      let cacheControl = '';
      let etag = '';
      let playerAccessible = false;
      let errMsg: string | undefined;

      try {
        const imgResp = await fetch(`${loopbackBase}${safePath}`, {
          method: 'GET',
          cache: 'no-store',
        });
        httpStatus = imgResp.status;
        contentType = imgResp.headers.get('content-type') || '';
        cacheControl = imgResp.headers.get('cache-control') || '';
        etag = imgResp.headers.get('etag') || '';
        if (!imgResp.ok) {
          errMsg = `Public player fetch failed with HTTP ${imgResp.status}`;
        } else if (!contentType.toLowerCase().startsWith('image/')) {
          errMsg = `Unexpected Content-Type "${contentType || 'none'}"`;
        } else {
          const buf = Buffer.from(await imgResp.arrayBuffer());
          byteSize = buf.length;
          if (byteSize === 0) {
            errMsg = 'Public endpoint returned 0 bytes';
          } else {
            playerAccessible = true;
          }
        }
      } catch (err) {
        errMsg = err instanceof Error ? err.message : 'Loopback HTTP probe failed';
      }

      cards.push({
        cardId: entry.cardId,
        cardNumber: cardMeta?.cardNumber ?? entry.cardNumber,
        cardName: cardMeta?.name ?? entry.cardId,
        assetId: entry.assetId,
        publicUrl: entry.publicUrl,
        stored: Boolean(auditRec?.diskFileExists && auditRec?.diskIntegrityOk),
        published: entry.status === 'published',
        playerAccessible,
        cardReferenceValid: Boolean(cardMeta),
        cacheVersion,
        mirrorReady: Boolean(auditRec?.mirrorFileExists),
        httpStatus,
        contentType,
        byteSize,
        cacheControl,
        etag,
        error: errMsg ?? auditRec?.issueDetail,
      });
    }

    // 3. Non-destructive draft security check: ensure unpublished draft assets cannot be read by players
    const draftOnlyAssetIds = Object.values(draft.cardArtworks ?? {})
      .filter((d) => {
        const rec = assetsIndex[d.assetId];
        return rec && rec.status === 'draft';
      })
      .map((d) => d.assetId)
      .slice(0, 5);

    let allDraftsBlockedFromPublic = true;
    let allDraftsRequireDevAuth = true;
    const draftDetails: string[] = [];

    for (const draftAssetId of draftOnlyAssetIds) {
      try {
        const pubDraftResp = await fetch(`${loopbackBase}/api/content/assets/${encodeURIComponent(draftAssetId)}`, {
          method: 'GET',
          cache: 'no-store',
        });
        const devDraftResp = await fetch(`${loopbackBase}/api/dev/cms/assets/${encodeURIComponent(draftAssetId)}/file`, {
          method: 'GET',
          cache: 'no-store',
        });
        const blockedPub = pubDraftResp.status === 404 || pubDraftResp.status === 403;
        const blockedDev = devDraftResp.status === 401 || devDraftResp.status === 403;
        if (!blockedPub) allDraftsBlockedFromPublic = false;
        if (!blockedDev) allDraftsRequireDevAuth = false;
        draftDetails.push(
          `${draftAssetId}: public=${pubDraftResp.status} (${blockedPub ? 'BLOCKED' : 'EXPOSED'}), devUnauth=${devDraftResp.status} (${blockedDev ? 'PROTECTED' : 'EXPOSED'})`
        );
      } catch (err) {
        allDraftsBlockedFromPublic = false;
        draftDetails.push(`${draftAssetId}: probe error (${err instanceof Error ? err.message : 'unknown'})`);
      }
    }

    const playerAccessibleCount = cards.filter((c) => c.playerAccessible).length;
    const mirrorReadyCount = cards.filter((c) => c.mirrorReady).length;
    const report: SharedArtworkLivePlayerTestReport = {
      testedAt: Date.now(),
      publishedVersion: pub.version,
      publishedAt: pub.publishedAt,
      publicEndpointsOk: {
        versionEndpoint: {
          ok: verProbe.ok,
          status: verProbe.status,
          version: typeof verProbe.data?.version === 'number' ? verProbe.data.version : undefined,
        },
        publishedEndpoint: {
          ok: pubProbe.ok,
          status: pubProbe.status,
          cardArtworkCount:
            pubProbe.data && typeof pubProbe.data.cardArtworks === 'object' && pubProbe.data.cardArtworks !== null
              ? Object.keys(pubProbe.data.cardArtworks as Record<string, unknown>).length
              : undefined,
        },
        cardArtworkEndpoint: {
          ok: artProbe.ok,
          status: artProbe.status,
          cardArtworkCount:
            artProbe.data && typeof artProbe.data.cardArtworks === 'object' && artProbe.data.cardArtworks !== null
              ? Object.keys(artProbe.data.cardArtworks as Record<string, unknown>).length
              : undefined,
        },
      },
      draftSecurityCheck: {
        checkedDraftCount: draftOnlyAssetIds.length,
        allDraftsBlockedFromPublic,
        allDraftsRequireDevAuth,
        details: draftDetails,
      },
      mirrorStatus: getSharedArtworkMirrorEnvironmentStatus(),
      summary: {
        totalPublishedCustomCards: cards.length,
        playerAccessibleCount,
        failedCount: cards.length - playerAccessibleCount,
        mirrorReadyCount,
      },
      cards,
    };

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, report });
  });

  // ============================================================================
  // CARD LIBRARY PRESERVATION, STREAMING ZIP BACKUP, SAFE RESTORE & MIGRATION
  // ============================================================================

  app.get('/api/dev/card-library/inventory', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      inventory: buildCardLibraryInventory(),
    });
  });

  app.post('/api/dev/card-library/verify', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      report: verifyCompleteCardLibrary(),
    });
  });

  app.get('/api/dev/card-library/manifest-export', (req, res) => {
    const headerTok = extractDevToken(req);
    const queryTok = typeof req.query.devToken === 'string' ? req.query.devToken.trim() : null;
    const session = verifyDevToken(headerTok || queryTok);
    if (!session) {
      res.status(401).json({ error: 'Developer authorization required to export card library manifests.' });
      return;
    }
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const exported = buildCardLibraryManifestExport(format);
    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(exported.content);
  });

  app.get('/api/dev/card-library/backups', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      backups: listCardLibraryBackups(),
    });
  });

  app.post('/api/dev/card-library/backups/start', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      mode?: CardLibraryBackupMode;
      maxPartSizeMb?: number;
      reason?: string;
    };
    const job = startCardLibraryBackupJob({
      mode: body.mode === 'multipart' ? 'multipart' : 'single',
      maxPartSizeMb: body.maxPartSizeMb,
      reason: typeof body.reason === 'string' ? body.reason.slice(0, 180) : undefined,
      automatic: false,
      actor: dev.actorLabel,
    });
    res.status(202).json({ ok: true, job });
  });

  app.get('/api/dev/card-library/backups/jobs/:jobId', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const jobId = decodeURIComponent(String(req.params.jobId || ''));
    const job = getCardLibraryBackupJob(jobId);
    if (!job) {
      res.status(404).json({ error: 'Backup job not found or expired.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, job });
  });

  app.post('/api/dev/card-library/backups/jobs/:jobId/cancel', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const jobId = decodeURIComponent(String(req.params.jobId || ''));
    const result = cancelCardLibraryBackupJob(jobId);
    if (!result.ok || !result.job) {
      res.status(404).json({ error: 'Backup job not found.' });
      return;
    }
    res.json({ ok: true, job: result.job });
  });

  app.get('/api/dev/card-library/backups/:backupId/download', (req, res) => {
    const headerTok = extractDevToken(req);
    const queryTok = typeof req.query.devToken === 'string' ? req.query.devToken.trim() : null;
    const session = verifyDevToken(headerTok || queryTok);
    if (!session) {
      res.status(401).json({ error: 'Developer authorization required to download card library backups.' });
      return;
    }
    const backupId = decodeURIComponent(String(req.params.backupId || ''));
    const partNum = Math.max(1, Number(req.query.part) || 1);
    const resolved = resolveCardLibraryBackupDownload(backupId, partNum);
    if (!resolved.ok) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Length', String(resolved.byteSize));
    res.setHeader('Content-Disposition', `attachment; filename="${resolved.downloadFileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    const stream = fs.createReadStream(resolved.filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed while streaming backup archive.' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  });

  // Stream uploaded restore ZIP directly to disk (avoids buffering large ZIPs in Node RAM)
  app.post('/api/dev/card-library/restore/preview', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;

    const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB cap
    const rawFileName =
      typeof req.headers['x-backup-filename'] === 'string'
        ? decodeURIComponent(req.headers['x-backup-filename'])
        : 'card_library_backup.zip';
    const tmpName = `restore-upload-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.zip`;
    const tmpPath = path.join(getCardLibraryTempUploadDir(), tmpName);

    const out = fs.createWriteStream(tmpPath);
    let receivedBytes = 0;
    let aborted = false;

    const abortUpload = (status: number, error: string) => {
      if (aborted) return;
      aborted = true;
      try {
        out.destroy();
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      if (!res.headersSent) {
        res.status(status).json({ error });
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_UPLOAD_BYTES) {
        abortUpload(413, 'Uploaded backup ZIP exceeds maximum safe size (1 GB).');
        req.destroy();
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => req.resume());
      }
    });

    req.on('error', () => abortUpload(400, 'Upload stream interrupted before completion.'));
    out.on('error', () => abortUpload(500, 'Failed to write uploaded backup ZIP to temporary storage.'));

    req.on('end', () => {
      if (aborted) return;
      out.end(() => {
        if (aborted) return;
        if (receivedBytes === 0) {
          abortUpload(400, 'Empty upload body. Please select a valid Card Library Backup ZIP file.');
          return;
        }
        try {
          const preview = inspectUploadedBackupZip(tmpPath, rawFileName);
          res.json({ ok: true, preview });
        } catch (err) {
          abortUpload(400, err instanceof Error ? err.message : 'Failed to inspect backup ZIP.');
        }
      });
    });
  });

  app.post('/api/dev/card-library/restore/execute', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      uploadToken?: string;
      mode?: CardLibraryRestoreMode;
      conflictPolicy?: CardLibraryRestoreConflictPolicy;
      selectedCardIds?: string[];
    };
    const allowedModes = new Set<CardLibraryRestoreMode>([
      'missing_images_only',
      'missing_metadata_only',
      'complete_library',
      'selected_items',
    ]);
    const mode: CardLibraryRestoreMode =
      body.mode && allowedModes.has(body.mode) ? body.mode : 'missing_images_only';
    const conflictPolicy: CardLibraryRestoreConflictPolicy =
      body.conflictPolicy === 'overwrite_from_backup' ? 'overwrite_from_backup' : 'keep_existing';

    const result = await executeCardLibraryRestore({
      uploadToken: String(body.uploadToken ?? ''),
      mode,
      conflictPolicy,
      selectedCardIds: Array.isArray(body.selectedCardIds)
        ? body.selectedCardIds.map((s) => String(s))
        : undefined,
      actor: dev.actorLabel,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, report: result.report });
  });

  app.get('/api/dev/card-library/storage/status', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      ...getCardLibraryMigrationStatus(),
    });
  });

  app.post('/api/dev/card-library/storage/migrate', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { includeBuiltinScans?: boolean };
    const job = await runControlledStorageMigration({
      actor: dev.actorLabel,
      onlyFailed: false,
      includeBuiltinScans: Boolean(body.includeBuiltinScans),
    });
    res.json({ ok: true, job, ...getCardLibraryMigrationStatus() });
  });

  app.post('/api/dev/card-library/storage/retry-failed', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const job = await runControlledStorageMigration({
      actor: dev.actorLabel,
      onlyFailed: true,
      includeBuiltinScans: true,
    });
    res.json({ ok: true, job, ...getCardLibraryMigrationStatus() });
  });

  app.put('/api/dev/card-library/mappings/:cardId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const sourceCardId = decodeURIComponent(String(req.params.cardId || ''));
    const body = (req.body ?? {}) as { targetCardId?: string };
    const result = correctCardImageMapping({
      sourceCardId,
      targetCardId: String(body.targetCardId ?? ''),
      actor: dev.actorLabel,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // =========================================================================
  // CARD ARTWORK RECOVERY, PC LIBRARY RESTORATION & IN-GAME INTEGRATION
  // =========================================================================

  app.post('/api/dev/card-recovery/scan', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, report: scanEntireCardDatabase() });
  });

  app.get('/api/dev/card-recovery/registry-metadata', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      records: loadRecoveryAttributionMap(),
      centralRegistry: buildCentralCardImageRegistryPayload(),
    });
  });

  app.get('/api/dev/card-recovery/pc-sessions', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, sessions: listPcRecoverySessions() });
  });

  app.get('/api/dev/card-recovery/pc-sessions/:sessionId', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const session = getPcRecoverySession(String(req.params.sessionId || ''));
    if (!session) {
      res.status(404).json({ error: 'PC recovery session not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, session });
  });

  app.post('/api/dev/card-recovery/pc-sessions/files', devBulkArtworkLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      sessionId?: string;
      sourceLabel?: string;
      sourceType?: 'files' | 'folders';
      files?: Array<{ originalFileName: string; relativePath?: string; dataBase64: string }>;
    };
    if (!Array.isArray(body.files) || body.files.length === 0) {
      res.status(400).json({ error: 'Provide at least one image file in the batch.' });
      return;
    }
    if (body.files.length > 100) {
      res.status(400).json({ error: 'Send at most 100 files per resumable chunk.' });
      return;
    }
    try {
      const session = createOrAppendPcFilesSession({
        sessionId: body.sessionId,
        sourceLabel: body.sourceLabel,
        sourceType: body.sourceType === 'files' ? 'files' : 'folders',
        files: body.files,
        actor: dev.actorLabel,
      });
      res.json({ ok: true, session });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to process PC files.' });
    }
  });

  // Stream uploaded PC card library ZIP directly to disk (Zip-Slip & magic-byte hardened)
  app.post('/api/dev/card-recovery/pc-sessions/zip', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;

    const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB cap
    const rawFileName =
      typeof req.headers['x-archive-filename'] === 'string'
        ? decodeURIComponent(req.headers['x-archive-filename'])
        : 'pc_card_library.zip';
    const tmpName = `pc-recovery-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.zip`;
    const tmpPath = path.join(getCardLibraryTempUploadDir(), tmpName);

    const out = fs.createWriteStream(tmpPath);
    let receivedBytes = 0;
    let aborted = false;

    const cleanupTmp = () => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    };

    const abortUpload = (status: number, error: string) => {
      if (aborted) return;
      aborted = true;
      try {
        out.destroy();
      } catch {
        // ignore
      }
      cleanupTmp();
      if (!res.headersSent) {
        res.status(status).json({ error });
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_UPLOAD_BYTES) {
        abortUpload(413, 'Uploaded PC card library ZIP exceeds maximum safe size (1 GB).');
        req.destroy();
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => req.resume());
      }
    });

    req.on('error', () => abortUpload(400, 'Upload stream interrupted before completion.'));
    out.on('error', () => abortUpload(500, 'Failed to write uploaded ZIP to temporary storage.'));

    req.on('end', () => {
      if (aborted) return;
      out.end(() => {
        if (aborted) return;
        if (receivedBytes === 0) {
          abortUpload(400, 'Empty ZIP upload body.');
          return;
        }
        try {
          const session = createPcRecoverySessionFromZip({
            tempZipPath: tmpPath,
            archiveFileName: rawFileName,
            actor: dev.actorLabel,
          });
          cleanupTmp();
          res.json({ ok: true, session });
        } catch (err) {
          abortUpload(400, err instanceof Error ? err.message : 'Failed to inspect PC library ZIP.');
        }
      });
    });
  });

  app.get('/api/dev/card-recovery/pc-sessions/:sessionId/preview/:entryId', (req, res) => {
    const queryToken = typeof req.query.devToken === 'string' ? req.query.devToken.trim() : null;
    const sessionAuth = verifyDevToken(extractDevToken(req) || queryToken);
    if (!sessionAuth) {
      res.status(401).json({ error: 'Developer authorization required.' });
      return;
    }
    const staged = readPcStagedEntryImage(
      String(req.params.sessionId || ''),
      String(req.params.entryId || '')
    );
    if (!staged) {
      res.status(404).json({ error: 'Staged preview image not found.' });
      return;
    }
    res.setHeader('Content-Type', staged.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(staged.buffer);
  });

  app.put('/api/dev/card-recovery/pc-sessions/:sessionId/entries/:entryId', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { targetCardId?: string };
    try {
      const session = updatePcRecoveryEntryMapping({
        sessionId: String(req.params.sessionId || ''),
        entryId: String(req.params.entryId || ''),
        targetCardId: String(body.targetCardId || ''),
        actor: dev.actorLabel,
      });
      res.json({ ok: true, session });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update entry mapping.' });
    }
  });

  app.post('/api/dev/card-recovery/pc-sessions/:sessionId/execute', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      mode?: PcImportRestoreMode;
      overwriteExisting?: boolean;
      approvedEntryIds?: string[];
    };
    const allowedModes = new Set<PcImportRestoreMode>([
      'restore_missing_only',
      'restore_missing_mappings',
      'rebuild_image_registry',
      'recover_complete_library',
      'import_additional_cards',
    ]);
    const mode: PcImportRestoreMode =
      body.mode && allowedModes.has(body.mode) ? body.mode : 'restore_missing_only';
    try {
      const result = await executePcRecoverySession({
        sessionId: String(req.params.sessionId || ''),
        mode,
        overwriteExisting: Boolean(body.overwriteExisting),
        approvedEntryIds: Array.isArray(body.approvedEntryIds)
          ? body.approvedEntryIds.map((s) => String(s))
          : undefined,
        actor: dev.actorLabel,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to execute PC recovery session.' });
    }
  });

  app.get('/api/dev/card-recovery/external-image-proxy', async (req, res) => {
    const queryToken = typeof req.query.devToken === 'string' ? req.query.devToken.trim() : null;
    const sessionAuth = verifyDevToken(extractDevToken(req) || queryToken);
    if (!sessionAuth) {
      res.status(401).json({ error: 'Developer authorization required.' });
      return;
    }
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter.' });
      return;
    }
    const dl = await downloadAllowedExternalImage(rawUrl);
    if (!dl.ok) {
      res.status(dl.statusCode).json({ error: dl.error });
      return;
    }
    res.setHeader('Content-Type', dl.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.send(dl.buffer);
  });

  app.post('/api/dev/card-recovery/external-search/:cardId', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const body = (req.body ?? {}) as {
      includePonyRec?: boolean;
      includeKayouWiki?: boolean;
      bypassCache?: boolean;
      pcSessionId?: string | null;
    };
    try {
      const review = await searchExternalSourcesForCardAndStore({
        cardId,
        includePonyRec: body.includePonyRec !== false,
        includeKayouWiki: body.includeKayouWiki !== false,
        bypassCache: Boolean(body.bypassCache),
        pcSessionId: body.pcSessionId ?? null,
      });
      res.json({ ok: true, review });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'External search failed.' });
    }
  });

  app.get('/api/dev/card-recovery/review-queue', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const setCode = typeof req.query.setCode === 'string' ? req.query.setCode : null;
    const pcSessionId = typeof req.query.pcSessionId === 'string' ? req.query.pcSessionId : null;
    const onlyMissing = req.query.onlyMissing !== 'false';
    const limit = Number(req.query.limit) || 60;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      items: listCandidateReviewQueue({
        setCode,
        pcSessionId,
        onlyMissingOrProblem: onlyMissing,
        limit,
      }),
    });
  });

  app.get('/api/dev/card-recovery/review/:cardId', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const pcSessionId = typeof req.query.pcSessionId === 'string' ? req.query.pcSessionId : null;
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, review: getCandidateReviewItem(cardId, pcSessionId) });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Card review item not found.' });
    }
  });

  app.post('/api/dev/card-recovery/review/:cardId/reject', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const body = (req.body ?? {}) as { candidateId?: string };
    if (!body.candidateId) {
      res.status(400).json({ error: 'candidateId is required.' });
      return;
    }
    try {
      const review = rejectCandidateForCard({
        cardId,
        candidateId: String(body.candidateId),
        actor: dev.actorLabel,
      });
      res.json({ ok: true, review });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to reject candidate.' });
    }
  });

  app.post('/api/dev/card-recovery/review/:cardId/unavailable', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const cardId = decodeURIComponent(String(req.params.cardId || ''));
    const body = (req.body ?? {}) as { unavailable?: boolean; reason?: string };
    try {
      const review = markCardIntentionallyUnavailable({
        cardId,
        unavailable: Boolean(body.unavailable),
        reason: body.reason,
        actor: dev.actorLabel,
      });
      res.json({ ok: true, review });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update unavailable status.' });
    }
  });

  app.post('/api/dev/card-recovery/import', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      cardId?: string;
      originSource?: ArtworkOriginSource;
      pcSessionId?: string | null;
      pcEntryId?: string | null;
      externalImageUrl?: string | null;
      manualFileBase64?: string | null;
      manualFileName?: string | null;
      originalFileName?: string | null;
      originalFolderPath?: string | null;
      sourceWebsite?: string | null;
      sourcePageUrl?: string | null;
      attributionNote?: string | null;
      licenseOrTermsNote?: string | null;
      retrievedAt?: number | null;
      overwriteExisting?: boolean;
      confidenceConfirmed?: boolean;
      confidenceLevel?: RecoveryConfidenceLevel;
    };
    const allowedOrigins = new Set<ArtworkOriginSource>([
      'builtin_official_scan',
      'published_shared_art',
      'pc_folder_restored',
      'ponyrec_recovered',
      'kayou_wiki_recovered',
      'manual_upload',
    ]);
    const originSource: ArtworkOriginSource =
      body.originSource && allowedOrigins.has(body.originSource)
        ? body.originSource
        : 'manual_upload';

    const result = await importApprovedCardArtwork({
      cardId: String(body.cardId || ''),
      originSource,
      actor: dev.actorLabel,
      pcSessionId: body.pcSessionId,
      pcEntryId: body.pcEntryId,
      externalImageUrl: body.externalImageUrl,
      manualFileBase64: body.manualFileBase64,
      manualFileName: body.manualFileName,
      originalFileName: body.originalFileName,
      originalFolderPath: body.originalFolderPath,
      sourceWebsite: body.sourceWebsite,
      sourcePageUrl: body.sourcePageUrl,
      attributionNote: body.attributionNote,
      licenseOrTermsNote: body.licenseOrTermsNote,
      retrievedAt: body.retrievedAt,
      overwriteExisting: Boolean(body.overwriteExisting),
      confidenceConfirmed: Boolean(body.confidenceConfirmed),
      confidenceLevel: body.confidenceLevel,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error || 'Import failed.', result });
      return;
    }
    applyPublishedCmsBundle(getPublishedCmsBundle());
    broadcastCmsContentUpdated();
    res.json({ ok: true, result });
  });

  app.post('/api/dev/card-recovery/bulk-approve', devWriteLimiter, async (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { cardIds?: string[]; pcSessionId?: string | null };
    try {
      const report = await bulkApproveExactMatches({
        cardIds: Array.isArray(body.cardIds) ? body.cardIds.map((s) => String(s)) : undefined,
        pcSessionId: body.pcSessionId ?? null,
        actor: dev.actorLabel,
      });
      res.json({ ok: true, ...report });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk approve failed.' });
    }
  });

  app.post('/api/dev/card-recovery/bulk-job/start', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      setFilter?: string | null;
      includePonyRec?: boolean;
      includeKayouWiki?: boolean;
      pcSessionId?: string | null;
      maxCards?: number;
    };
    const job = startBulkRecoveryJob({
      setFilter: body.setFilter ?? null,
      includePonyRec: body.includePonyRec !== false,
      includeKayouWiki: body.includeKayouWiki !== false,
      pcSessionId: body.pcSessionId ?? null,
      maxCards: typeof body.maxCards === 'number' ? body.maxCards : 50,
      actor: dev.actorLabel,
    });
    res.json({ ok: true, job });
  });

  app.get('/api/dev/card-recovery/bulk-job/:jobId', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const job = getBulkRecoveryJob(String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ error: 'Bulk recovery job not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, job });
  });

  app.post('/api/dev/card-recovery/bulk-job/:jobId/control', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { action?: 'pause' | 'resume' | 'cancel' };
    if (!body.action || !['pause', 'resume', 'cancel'].includes(body.action)) {
      res.status(400).json({ error: 'Action must be pause, resume, or cancel.' });
      return;
    }
    const job = controlBulkRecoveryJob(String(req.params.jobId || ''), body.action);
    if (!job) {
      res.status(404).json({ error: 'Bulk recovery job not found.' });
      return;
    }
    res.json({ ok: true, job });
  });

  app.post('/api/dev/card-recovery/verify-in-game', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      scope?: 'single_card' | 'set' | 'recovered_only' | 'complete_library';
      scopeValue?: string | null;
    };
    const allowedScopes = new Set(['single_card', 'set', 'recovered_only', 'complete_library']);
    const scope =
      body.scope && allowedScopes.has(body.scope)
        ? body.scope
        : 'complete_library';
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      report: verifyInGameCardArtwork({
        scope,
        scopeValue: body.scopeValue ?? null,
      }),
    });
  });

  app.post('/api/dev/card-recovery/repair-references', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { cardIds?: string[] };
    const report = repairBrokenInGameArtworkReferences({
      cardIds: Array.isArray(body.cardIds) ? body.cardIds.map((s) => String(s)) : undefined,
      actor: dev.actorLabel,
    });
    res.json({ ok: true, ...report });
  });

  app.put('/api/dev/cms/draft', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as Partial<CmsContentMap> & { reason?: string };
    saveCmsDraftPatch(
      {
        cardArtworks: body.cardArtworks,
        cosmetics: body.cosmetics,
        playmats: body.playmats,
        banners: body.banners,
        worldRegions: body.worldRegions,
        worldLocations: body.worldLocations,
        storyArcs: body.storyArcs,
        storyChapters: body.storyChapters,
        quests: body.quests,
        npcs: body.npcs,
        unlockables: body.unlockables,
      },
      dev.actorLabel,
      body.reason || 'Updated CMS draft'
    );
    res.json({
      ok: true,
      state: getCmsDeveloperState(),
    });
  });

  app.post('/api/dev/cms/draft/discard', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    discardCmsDraftChanges(dev.actorLabel);
    res.json({
      ok: true,
      state: getCmsDeveloperState(),
    });
  });

  app.post('/api/dev/cms/validate', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({
      ok: true,
      validation: validateCmsDraft(),
      diff: computeCmsPublishDiff(),
    });
  });

  app.post('/api/dev/cms/publish', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { releaseNotes?: string };
    const result = publishCmsDraftToGame(dev.actorLabel, String(body.releaseNotes ?? ''));
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        validation: result.validation,
      });
      return;
    }
    applyPublishedCmsBundle(result.published);
    broadcastCmsContentUpdated();
    res.json({
      ok: true,
      published: result.published,
      versionRecord: result.versionRecord,
      diff: result.diff,
      state: getCmsDeveloperState(),
    });
  });

  app.get('/api/dev/cms/versions', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ versions: listCmsPublishVersions() });
  });

  app.post('/api/dev/cms/rollback/:version', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const ver = Number(req.params.version);
    const result = rollbackCmsToVersion(ver, dev.actorLabel);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    applyPublishedCmsBundle(result.published);
    broadcastCmsContentUpdated();
    res.json({
      ok: true,
      published: result.published,
      versionRecord: result.versionRecord,
      state: getCmsDeveloperState(),
    });
  });

  app.get('/api/dev/accounts/summary', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({
      ok: true,
      accounts: listAccountsSummaryForDev(PLAYMAT_CATALOG.map((p) => p.id)),
    });
  });

  app.post('/api/dev/playmats/grant', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { targetIdentifier?: string; playmatId?: string };
    const playmatId = String(body.playmatId ?? '').trim();
    const spec = findPlaymatSpec(playmatId);
    if (!spec) {
      res.status(400).json({ error: `Unknown playmat "${playmatId}". Publish custom playmats before granting.` });
      return;
    }
    const result = grantPlaymatToAccount({
      targetIdentifierOrId: String(body.targetIdentifier ?? ''),
      playmatId: spec.id,
      playmatName: spec.name,
      actorLabel: dev.actorLabel,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // ---------------------------------------------------------------------------
  // Seven Character Victory Sleeves Administration & 9-Point Verification Routes
  // ---------------------------------------------------------------------------

  app.get('/api/dev/character-sleeves/overview', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({
      ok: true,
      overview: buildCharacterSleevesAdminOverview(),
    });
  });

  app.post('/api/dev/character-sleeves/verify', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const report = runCharacterSleevesVerificationSuite();
    const overview = buildCharacterSleevesAdminOverview();
    res.json({
      ok: true,
      report,
      overview,
    });
  });

  // ---------------------------------------------------------------------------
  // Permanent Project Preservation, Version Control & Safe Recovery Routes
  // ---------------------------------------------------------------------------

  app.get('/api/dev/preservation/status', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ ok: true, status: getProjectPreservationStatus() });
  });

  app.get('/api/dev/preservation/checkpoints', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ ok: true, checkpoints: listProjectCheckpoints() });
  });

  app.post('/api/dev/preservation/checkpoints', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      label?: string;
      kind?: 'baseline' | 'pre-change' | 'post-change' | 'manual' | 'safety-pre-restore';
      plannedSystems?: string[];
      plannedFiles?: string[];
    };
    const allowedKinds = new Set(['baseline', 'pre-change', 'post-change', 'manual', 'safety-pre-restore']);
    const kind = allowedKinds.has(String(body.kind))
      ? (body.kind as 'baseline' | 'pre-change' | 'post-change' | 'manual' | 'safety-pre-restore')
      : 'manual';
    const checkpoint = createProjectCheckpoint({
      label: String(body.label || `Manual checkpoint by ${dev.actorLabel}`),
      kind,
      actor: dev.actorLabel,
      plannedSystems: Array.isArray(body.plannedSystems) ? body.plannedSystems.map(String) : [],
      plannedFiles: Array.isArray(body.plannedFiles) ? body.plannedFiles.map(String) : [],
    });
    res.status(201).json({
      ok: true,
      checkpoint,
      checkpoints: listProjectCheckpoints(),
      status: getProjectPreservationStatus(),
    });
  });

  app.get('/api/dev/preservation/checkpoints/:checkpointId/verify', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const verification = verifyCheckpointIntegrity(String(req.params.checkpointId || ''));
    res.json({ ok: true, verification });
  });

  app.get('/api/dev/preservation/compare', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const fromId = String(req.query.from ?? '').trim();
    const toId = String(req.query.to ?? 'WORKING_TREE').trim() || 'WORKING_TREE';
    if (!fromId) {
      res.status(400).json({ error: 'Query parameter "from" is required.' });
      return;
    }
    const result = compareProjectVersions(fromId, toId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, comparison: result.comparison });
  });

  app.get('/api/dev/preservation/checkpoints/:checkpointId/preview-restore', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const result = previewProjectRestore(String(req.params.checkpointId || ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, preview: result.preview });
  });

  app.post('/api/dev/preservation/checkpoints/:checkpointId/restore', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as { confirmPhrase?: string };
    const result = restoreProjectSourceCode(
      String(req.params.checkpointId || ''),
      dev.actorLabel,
      String(body.confirmPhrase ?? '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ...result,
      checkpoints: listProjectCheckpoints(),
      changelog: listProjectChangeLog(),
      status: getProjectPreservationStatus(),
    });
  });

  app.get('/api/dev/preservation/checkpoints/:checkpointId/export', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const result = exportCheckpointBundle(String(req.params.checkpointId || ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, fileName: result.fileName, bundle: result.bundle });
  });

  app.get('/api/dev/preservation/changelog', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    res.json({ ok: true, entries: listProjectChangeLog(limit) });
  });

  app.post('/api/dev/preservation/changelog', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const taskDescription = String(body.taskDescription ?? '').trim();
    if (!taskDescription) {
      res.status(400).json({ error: 'taskDescription is required.' });
      return;
    }
    const testResultsRaw = (body.testResults ?? {}) as { passed?: number; total?: number; summary?: string };
    const entry = appendProjectChangeLog({
      versionLabel: String(body.versionLabel ?? 'manual'),
      taskDescription,
      filesModified: Array.isArray(body.filesModified) ? body.filesModified.map(String) : [],
      systemsAffected: Array.isArray(body.systemsAffected) ? body.systemsAffected.map(String) : [],
      newFunctionality: Array.isArray(body.newFunctionality) ? body.newFunctionality.map(String) : [],
      existingFunctionalityChanged: Array.isArray(body.existingFunctionalityChanged)
        ? body.existingFunctionalityChanged.map(String)
        : [],
      databaseMigrations: Array.isArray(body.databaseMigrations) ? body.databaseMigrations.map(String) : [],
      assetsAddedOrReplaced: Array.isArray(body.assetsAddedOrReplaced)
        ? body.assetsAddedOrReplaced.map(String)
        : [],
      testsPerformed: Array.isArray(body.testsPerformed) ? body.testsPerformed.map(String) : [],
      testResults: {
        passed: Number(testResultsRaw.passed ?? 0),
        total: Number(testResultsRaw.total ?? 0),
        summary: String(testResultsRaw.summary ?? ''),
      },
      checkpointBeforeId: body.checkpointBeforeId ? String(body.checkpointBeforeId) : null,
      checkpointAfterId: body.checkpointAfterId ? String(body.checkpointAfterId) : null,
      gitCommitHash: body.gitCommitHash ? String(body.gitCommitHash) : null,
      status: (['completed', 'in_progress', 'failed', 'rolled_back'] as const).includes(
        body.status as 'completed' | 'in_progress' | 'failed' | 'rolled_back'
      )
        ? (body.status as 'completed' | 'in_progress' | 'failed' | 'rolled_back')
        : 'completed',
      actor: dev.actorLabel,
    });
    res.status(201).json({ ok: true, entry, entries: listProjectChangeLog() });
  });

  app.get('/api/dev/preservation/data-backups', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    res.json({ ok: true, backups: listPreservationDataBackups() });
  });

  app.post('/api/dev/preservation/data-backups', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const body = (req.body ?? {}) as {
      scope?: 'accounts_and_saves' | 'published_cms_and_assets' | 'full_data_and_assets';
      description?: string;
    };
    const allowedScopes = new Set(['accounts_and_saves', 'published_cms_and_assets', 'full_data_and_assets']);
    const scope = allowedScopes.has(String(body.scope))
      ? (body.scope as 'accounts_and_saves' | 'published_cms_and_assets' | 'full_data_and_assets')
      : 'full_data_and_assets';
    const backup = createPreservationDataBackup(
      scope,
      String(body.description ?? `Separate ${scope} backup`),
      dev.actorLabel
    );
    res.status(201).json({
      ok: true,
      backup,
      backups: listPreservationDataBackups(),
      status: getProjectPreservationStatus(),
    });
  });

  app.get('/api/dev/preservation/data-backups/:backupId/verify', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const result = verifyPreservationDataBackup(String(req.params.backupId || ''));
    res.json({ ok: true, verification: result });
  });

  app.get('/api/dev/preservation/rulebook', (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const data = readProjectRulebookAndInventory();
    res.json({ ok: true, ...data });
  });

  app.post('/api/dev/preservation/inventory/refresh', devWriteLimiter, (req, res) => {
    const dev = requireDevSession(req, res);
    if (!dev) return;
    const inventory = generateAndSaveProjectInventory();
    res.json({ ok: true, inventory, status: getProjectPreservationStatus() });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe JSON error handler for /api/* (prevents Express HTML stack-trace leaks on malformed JSON or oversized payloads)
  app.use(
    (
      err: { status?: number; statusCode?: number; type?: string; message?: string } | null,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!err) {
        next();
        return;
      }
      if (res.headersSent) {
        next(err);
        return;
      }
      const isApi = req.path.startsWith('/api');
      const status = typeof err.status === 'number' ? err.status : typeof err.statusCode === 'number' ? err.statusCode : 500;
      if (err.type === 'entity.parse.failed' || (status === 400 && err instanceof SyntaxError)) {
        res.status(400).json({ error: 'Malformed JSON request body.' });
        return;
      }
      if (err.type === 'entity.too.large' || status === 413) {
        res.status(413).json({ error: 'Request payload exceeds the allowed size limit.' });
        return;
      }
      if (isApi) {
        res.status(status >= 400 && status < 600 ? status : 500).json({
          error: status >= 500 ? 'Internal server error.' : 'Request could not be processed.',
        });
        return;
      }
      res.status(500).type('text/plain').send('Internal server error');
    }
  );

  const server = http.createServer(app);

  const STATIC_ASSET_EXT_RE =
    /\.(?:js|mjs|cjs|css|map|json|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|mp3|wav|ogg|webmanifest)$/i;

  if (IS_PROD) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets/aistudio',
      express.static(path.join(distPath, 'assets/aistudio'), {
        etag: true,
        maxAge: '7d',
      })
    );
    app.use(
      express.static(distPath, {
        etag: true,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base.endsWith('.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      // Never serve index.html for missing JS/CSS/image/JSON chunks — returning text/html breaks module scripts
      if (req.path.startsWith('/assets/') || STATIC_ASSET_EXT_RE.test(req.path)) {
        res.status(404).type('text/plain').send('Asset not found');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // In dev mode, serve a self-unregistering service worker so any stale production SW
    // previously installed on this origin clears its Workbox precache instead of serving stale HTML/JS
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.type('application/javascript').send(
        `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try { await self.registration.unregister(); } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        client.navigate(client.url);
      }
    } catch {}
  })());
});`
      );
    });

    app.get('/registerSW.js', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.type('application/javascript').send(
        `if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => r.unregister().catch(() => {}));
  }).catch(() => {});
}`
      );
    });

    // Return clean 404 for missing published-cards static mirror files instead of Vite SPA HTML
    const publicPublishedCardsDir = path.resolve(process.cwd(), 'public/assets/published-cards');
    app.use('/assets/published-cards', express.static(publicPublishedCardsDir, { fallthrough: true }));
    app.use('/assets/published-cards', (_req, res) => {
      res.status(404).json({ error: 'Published card mirror asset not found.' });
    });

    const disableHmr = process.env.DISABLE_HMR === 'true';
    const viteModule = await import('vite');
    const vite = await viteModule.createServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : { server },
        watch: disableHmr
          ? null
          : {
              ignored: ['**/.data/**', '**/*.tmp', '**/dist/**'],
            },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD_BYTES });

  wss.on('error', (err) => {
    console.error('[WS Server] Error:', err.message);
  });

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {
      // Ignore client abrupt socket errors during upgrade
    });
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/multiplayer') {
      const origin = typeof request.headers.origin === 'string' ? request.headers.origin.trim() : '';
      if (origin && !isOriginSameHost(origin, request.headers)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws, request) => {
    ws.on('error', () => {
      // Handled safely so oversized/malformed client frames never crash Node
    });
    const initialToken = extractTokenFromCookieHeader(request.headers.cookie);
    const initialAuth = getUserByToken(initialToken);
    const meta: SocketChatMeta = {
      authToken: initialToken,
      userId: null,
      inLobbyChat: false,
      inArenaHub: false,
      away: false,
      activeRoomCode: null,
      activeSeat: null,
      isAlive: true,
      msgTimestamps: [],
    };
    socketMeta.set(ws, meta);
    if (initialAuth) {
      bindSocketToUser(ws, meta, initialAuth.user.id);
    }

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', (rawBuf) => {
      meta.isAlive = true;
      const now = Date.now();
      meta.msgTimestamps = meta.msgTimestamps.filter((ts) => now - ts < WS_RATE_WINDOW_MS);
      meta.msgTimestamps.push(now);
      if (meta.msgTimestamps.length > WS_RATE_DISCONNECT_MSGS) {
        sendJson(ws, { type: 'ERROR', message: 'Connection closed due to excessive message flooding.' });
        ws.close(1008, 'Rate limit exceeded');
        return;
      }
      if (meta.msgTimestamps.length > WS_RATE_MAX_MSGS) {
        sendJson(ws, { type: 'ERROR', message: 'Too many WebSocket messages sent too quickly.' });
        return;
      }
      try {
        const msg = JSON.parse(rawBuf.toString()) as {
          type: string;
          playerId?: string;
          playerName?: string;
          deck?: DeckList;
          roomCode?: string;
          reconnectToken?: string;
          mode?: 'casual' | 'ranked';
          action?: GameAction;
          clientActionId?: string;
          token?: string | null;
          useCookie?: boolean;
          channelType?: ChatChannelType;
          text?: string;
          inArenaHub?: boolean;
          away?: boolean;
          targetUserId?: string;
          inviteId?: string;
          inviteAction?: 'accept' | 'decline' | 'cancel';
          playmatId?: string;
          roomName?: string;
          visibility?: CustomRoomVisibility;
          password?: string;
          format?: CustomRoomFormat;
          allowSpectators?: boolean;
          ready?: boolean;
          targetSeatIndex?: 0 | 1;
          rematchAction?: 'accept' | 'decline';
          inviteToken?: string;
          requireInviteToken?: boolean;
          lobbyMode?: boolean;
          hostStartsUnready?: boolean;
        };

        if (msg.type === 'PING') {
          sendJson(ws, { type: 'PONG', serverTime: Date.now() });
          return;
        }

        if (msg.type === 'AUTH_SESSION') {
          if (typeof msg.token === 'string' && msg.token.trim()) {
            meta.authToken = msg.token.trim();
          } else if (msg.token === null && !msg.useCookie) {
            meta.authToken = null;
          }
          const resolved = getUserByToken(meta.authToken);
          bindSocketToUser(ws, meta, resolved?.user.id ?? null);
          sendJson(ws, {
            type: 'AUTH_ACK',
            authenticated: Boolean(resolved),
            userId: resolved?.user.id ?? null,
          });
          return;
        }

        if (msg.type === 'PRESENCE_UPDATE') {
          if (typeof msg.inArenaHub === 'boolean') {
            meta.inArenaHub = msg.inArenaHub;
          }
          if (typeof msg.away === 'boolean') {
            meta.away = msg.away;
          }
          if (meta.userId) {
            syncUserPresenceBroadcast(meta.userId);
          }
          return;
        }

        if (msg.type === 'SEND_MATCH_INVITE') {
          const auth = getUserByToken(meta.authToken);
          if (!auth) {
            sendJson(ws, { type: 'SOCIAL_ERROR', message: 'Sign in required to invite friends.' });
            return;
          }
          const invRes = executeSendMatchInvite(
            auth.user.id,
            auth.user.displayName,
            String(msg.targetUserId ?? ''),
            msg.deck,
            msg.roomCode,
            msg.playmatId
          );
          if (!invRes.ok) {
            sendJson(ws, { type: 'SOCIAL_ERROR', message: invRes.error });
          }
          return;
        }

        if (msg.type === 'RESPOND_MATCH_INVITE') {
          const auth = getUserByToken(meta.authToken);
          if (!auth) {
            sendJson(ws, { type: 'SOCIAL_ERROR', message: 'Sign in required.' });
            return;
          }
          const action =
            msg.inviteAction === 'accept' || msg.inviteAction === 'decline' || msg.inviteAction === 'cancel'
              ? msg.inviteAction
              : null;
          if (!action) return;
          const resp = executeRespondMatchInvite(
            auth.user.id,
            auth.user.displayName,
            String(msg.inviteId ?? ''),
            action
          );
          if (!resp.ok) {
            sendJson(ws, { type: 'SOCIAL_ERROR', message: resp.error });
            return;
          }
          if (action === 'accept' && resp.roomCode) {
            sendJson(ws, { type: 'INVITE_JOIN_ROOM', roomCode: resp.roomCode, inviteId: resp.invite.id });
          }
          return;
        }

        if (msg.type === 'JOIN_LOBBY_CHAT') {
          meta.inLobbyChat = true;
          if (meta.userId) syncUserPresenceBroadcast(meta.userId);
          const history = getLobbyChatHistoryForUser(meta.authToken);
          if (history.ok) {
            sendJson(ws, {
              type: 'CHAT_HISTORY',
              channelType: 'lobby',
              messages: history.messages,
              blockedUsers: history.blockedUsers,
            });
          } else {
            sendJson(ws, {
              type: 'CHAT_HISTORY',
              channelType: 'lobby',
              messages: [],
              requiresAuth: true,
            });
          }
          return;
        }

        if (msg.type === 'LEAVE_LOBBY_CHAT') {
          meta.inLobbyChat = false;
          if (meta.userId) syncUserPresenceBroadcast(meta.userId);
          return;
        }

        if (msg.type === 'JOIN_MATCH_CHAT') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const auth = getUserByToken(meta.authToken);
          if (!auth) {
            sendJson(ws, { type: 'CHAT_ERROR', channelType: 'match', message: 'Sign in required for match chat.' });
            return;
          }
          const room = rooms.get(code);
          const isParticipant = isUserMatchParticipant(room, auth.user.id);
          const history = getMatchChatHistoryForUser(meta.authToken, code, isParticipant);
          if (!history.ok) {
            sendJson(ws, { type: 'CHAT_ERROR', channelType: 'match', message: history.error });
            return;
          }
          sendJson(ws, {
            type: 'CHAT_HISTORY',
            channelType: 'match',
            roomCode: code,
            messages: history.messages,
            blockedUsers: history.blockedUsers,
          });
          return;
        }

        if (msg.type === 'SEND_CHAT') {
          const channel: ChatChannelType = msg.channelType === 'match' ? 'match' : 'lobby';
          if (channel === 'lobby') {
            const res = appendLobbyChatMessage(meta.authToken, msg.text);
            if (!res.ok) {
              sendJson(ws, { type: 'CHAT_ERROR', channelType: 'lobby', message: res.error });
              return;
            }
            broadcastLobbyChatMessage(res.message);
            return;
          }
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const auth = getUserByToken(meta.authToken);
          if (!auth) {
            sendJson(ws, { type: 'CHAT_ERROR', channelType: 'match', message: 'Please sign in to send match messages.' });
            return;
          }
          const room = rooms.get(code);
          const isParticipant = isUserMatchParticipant(room, auth.user.id);
          const res = appendMatchChatMessage(meta.authToken, code, msg.text, isParticipant);
          if (!res.ok) {
            sendJson(ws, { type: 'CHAT_ERROR', channelType: 'match', message: res.error });
            return;
          }
          if (room) {
            broadcastMatchChatMessage(room, res.message);
          }
          return;
        }

        if (msg.type === 'CREATE_PRIVATE_ROOM' || msg.type === 'CREATE_CUSTOM_ROOM') {
          if (!msg.deck || !msg.playerId || !msg.playerName) {
            sendJson(ws, { type: 'ERROR', message: 'Missing player profile or deck.' });
            return;
          }
          const issues = validateDeck(msg.deck);
          if (issues.length > 0) {
            sendJson(ws, { type: 'ERROR', message: `Illegal deck rejected by server: ${issues[0].message}` });
            return;
          }
          // Prune stale unstarted waiting rooms older than 30 minutes
          const cutoff = Date.now() - 30 * 60 * 1000;
          for (const [existingCode, existingRoom] of rooms.entries()) {
            if (!existingRoom.state && existingRoom.createdAt < cutoff && !existingRoom.seats[0]?.connected) {
              clearSeatDisconnectTimer(existingRoom, 0);
              clearSeatDisconnectTimer(existingRoom, 1);
              rooms.delete(existingCode);
              deleteMatchChatRoom(existingCode);
              cancelInvitesForRoom(existingCode, 'expired');
            }
          }
          if (rooms.size >= MAX_ACTIVE_ROOMS) {
            sendJson(ws, { type: 'ERROR', message: 'Playtest server rooms are temporarily full. Try again shortly.' });
            return;
          }
          const isCustom = msg.type === 'CREATE_CUSTOM_ROOM';
          const useLobbyMode = isCustom || Boolean(msg.lobbyMode);
          const wsAuth = getUserByToken(meta.authToken);
          const code = makeCode();
          const token = makeReconnectToken();
          const inviteToken = makeInviteToken();
          const inviteTokenHash = hashInviteToken(inviteToken);
          const nowTs = Date.now();
          const inviteExpiresAt = nowTs + INVITE_ROOM_TTL_MS;
          const visibility: CustomRoomVisibility = isCustom && msg.visibility === 'public' ? 'public' : 'private';
          const format: CustomRoomFormat =
            msg.format === 'ranked_unrated' || msg.format === 'tournament' ? msg.format : 'casual';
          const allowSpectators = typeof msg.allowSpectators === 'boolean' ? msg.allowSpectators : visibility === 'public';
          const cleanRoomName =
            typeof msg.roomName === 'string' && msg.roomName.trim().length > 0
              ? msg.roomName.trim().slice(0, 48)
              : `${msg.playerName}'s ${visibility === 'public' ? 'Public' : 'Private'} Match`;
          const rawPassword = typeof msg.password === 'string' ? msg.password.trim() : '';
          const passwordSalt = rawPassword.length > 0 ? crypto.randomBytes(16).toString('hex') : undefined;
          const passwordHash =
            rawPassword.length > 0 && passwordSalt
              ? hashRoomPassword(rawPassword.slice(0, 40), passwordSalt)
              : undefined;
          const requireInviteToken =
            visibility === 'private' &&
            (Boolean(msg.requireInviteToken) || (!isCustom && Boolean(msg.lobbyMode)));
          const hostInitialReady = msg.hostStartsUnready ? false : true;

          const room: MultiplayerRoom = {
            roomCode: code,
            roomName: cleanRoomName,
            mode: isCustom ? 'custom' : 'private',
            visibility,
            format,
            allowSpectators,
            autoStartOnJoin: !useLobbyMode,
            requireInviteToken,
            inviteToken,
            inviteTokenHash,
            inviteExpiresAt,
            passwordSalt,
            passwordHash,
            seats: [
              {
                playerId: msg.playerId,
                authUserId: wsAuth?.user.id ?? null,
                playerName: msg.playerName,
                deck: msg.deck,
                playmatId: resolveServerPlaymatId(msg.playmatId, wsAuth?.user.id ?? null),
                reconnectToken: token,
                ws,
                connected: true,
                ready: hostInitialReady,
              },
              null,
            ],
            spectators: new Set(),
            state: null,
            createdAt: nowTs,
            lastActivityAt: nowTs,
          };
          rooms.set(code, room);
          setSocketActiveRoom(ws, code, 0);
          persistActiveRoomsToDisk();
          const summary = serializeRoomSummary(room, wsAuth?.user.id, true);
          sendJson(ws, {
            type: 'ROOM_CREATED',
            roomCode: code,
            seatIndex: 0,
            reconnectToken: token,
            inviteToken,
            room: summary,
          });
          if (useLobbyMode) {
            broadcastRoomLobbyUpdate(room);
          }
          if (wsAuth) syncUserPresenceBroadcast(wsAuth.user.id);
          return;
        }

        if (msg.type === 'UPDATE_ROOM_DECK') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || room.state) {
            sendJson(ws, { type: 'ERROR', message: 'Deck can only be changed while in the waiting lobby.' });
            return;
          }
          const seatIdx = room.seats.findIndex((s) => s?.ws === ws) as 0 | 1 | -1;
          if (seatIdx === -1 || !room.seats[seatIdx]) {
            sendJson(ws, { type: 'ERROR', message: 'You are not seated in this room.' });
            return;
          }
          if (!msg.deck) {
            sendJson(ws, { type: 'ERROR', message: 'Missing deck selection.' });
            return;
          }
          const issues = validateDeck(msg.deck);
          if (issues.length > 0) {
            sendJson(ws, { type: 'ERROR', message: `Illegal deck rejected by server: ${issues[0].message}` });
            return;
          }
          const seat = room.seats[seatIdx]!;
          seat.deck = msg.deck;
          if (msg.playmatId !== undefined) {
            seat.playmatId = resolveServerPlaymatId(msg.playmatId, seat.authUserId);
          }
          // Switching decks resets this player's readiness so both players verify decks before starting
          seat.ready = false;
          room.lastActivityAt = Date.now();
          persistActiveRoomsToDisk();
          broadcastRoomLobbyUpdate(room);
          return;
        }

        if (msg.type === 'UPDATE_ROOM_SETTINGS') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || room.state) {
            sendJson(ws, { type: 'ERROR', message: 'Room settings can only be changed before the match starts.' });
            return;
          }
          if (room.seats[0]?.ws !== ws) {
            sendJson(ws, { type: 'ERROR', message: 'Only the room host can update room settings.' });
            return;
          }
          if (typeof msg.roomName === 'string' && msg.roomName.trim()) {
            room.roomName = msg.roomName.trim().slice(0, 48);
          }
          if (msg.visibility === 'public' || msg.visibility === 'private') {
            room.visibility = msg.visibility;
            if (msg.visibility === 'public') {
              room.requireInviteToken = false;
            }
          }
          if (msg.format === 'casual' || msg.format === 'ranked_unrated' || msg.format === 'tournament') {
            room.format = msg.format;
          }
          if (typeof msg.allowSpectators === 'boolean') {
            room.allowSpectators = msg.allowSpectators;
          }
          if (typeof msg.password === 'string') {
            const pw = msg.password.trim();
            if (pw.length > 0) {
              const salt = crypto.randomBytes(16).toString('hex');
              room.passwordSalt = salt;
              room.passwordHash = hashRoomPassword(pw.slice(0, 40), salt);
            } else {
              room.passwordSalt = undefined;
              room.passwordHash = undefined;
            }
          }
          room.lastActivityAt = Date.now();
          persistActiveRoomsToDisk();
          broadcastRoomLobbyUpdate(room);
          return;
        }

        if (msg.type === 'SET_ROOM_READY') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || room.state) return;
          const seatIdx = room.seats.findIndex((s) => s?.ws === ws) as 0 | 1 | -1;
          if (seatIdx === -1 || !room.seats[seatIdx]) return;
          const nextReady = Boolean(msg.ready);
          if (nextReady) {
            const issues = validateDeck(room.seats[seatIdx]!.deck);
            if (issues.length > 0) {
              sendJson(ws, { type: 'ERROR', message: `Select a legal 70-card deck before marking Ready: ${issues[0].message}` });
              return;
            }
          }
          room.seats[seatIdx]!.ready = nextReady;
          room.lastActivityAt = Date.now();
          persistActiveRoomsToDisk();
          broadcastRoomLobbyUpdate(room);
          return;
        }

        if (msg.type === 'KICK_ROOM_PLAYER') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || room.state) {
            sendJson(ws, { type: 'ERROR', message: 'Cannot kick a player after the match has started.' });
            return;
          }
          if (room.seats[0]?.ws !== ws) {
            sendJson(ws, { type: 'ERROR', message: 'Only the room host can remove a guest.' });
            return;
          }
          const guest = room.seats[1];
          if (!guest) return;
          room.seats[1] = null;
          setSocketActiveRoom(guest.ws, null, null);
          if (guest.ws && guest.ws.readyState === WebSocket.OPEN) {
            sendJson(guest.ws, {
              type: 'ERROR',
              code: 'KICKED_FROM_ROOM',
              message: `You were removed from room ${room.roomCode} by the host.`,
            });
          }
          if (guest.authUserId) syncUserPresenceBroadcast(guest.authUserId);
          persistActiveRoomsToDisk();
          broadcastRoomLobbyUpdate(room);
          return;
        }

        if (msg.type === 'START_ROOM_MATCH') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || room.state) {
            sendJson(ws, { type: 'ERROR', message: 'Room is not ready to start.' });
            return;
          }
          if (room.seats[0]?.ws !== ws) {
            sendJson(ws, { type: 'ERROR', message: 'Only the room host can start the match.' });
            return;
          }
          if (!room.seats[0] || !room.seats[1]) {
            sendJson(ws, { type: 'ERROR', message: 'Waiting for a second player to join before starting.' });
            return;
          }
          if (!room.seats[0].connected || !room.seats[1].connected) {
            sendJson(ws, { type: 'ERROR', message: 'Both players must be connected before starting the match.' });
            return;
          }
          if (!room.seats[0].ready) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'PLAYERS_NOT_READY',
              message: 'Confirm your own Ready status before starting the match.',
            });
            return;
          }
          if (!room.seats[1].ready) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'PLAYERS_NOT_READY',
              message: 'Waiting for your opponent to mark Ready.',
            });
            return;
          }
          const hostDeckIssues = validateDeck(room.seats[0].deck);
          if (hostDeckIssues.length > 0) {
            sendJson(ws, { type: 'ERROR', message: `Host deck is not legal: ${hostDeckIssues[0].message}` });
            return;
          }
          const guestDeckIssues = validateDeck(room.seats[1].deck);
          if (guestDeckIssues.length > 0) {
            sendJson(ws, { type: 'ERROR', message: `Opponent deck is not legal: ${guestDeckIssues[0].message}` });
            return;
          }
          startRoomMatch(room);
          return;
        }

        if (msg.type === 'LEAVE_QUEUE') {
          const before = casualQueue.length;
          for (let i = casualQueue.length - 1; i >= 0; i--) {
            if (casualQueue[i].ws === ws || (meta.userId && casualQueue[i].authUserId === meta.userId)) {
              casualQueue.splice(i, 1);
            }
          }
          if (casualQueue.length !== before) {
            sendJson(ws, { type: 'QUEUE_LEFT' });
            if (meta.userId) syncUserPresenceBroadcast(meta.userId);
          }
          return;
        }

        if (msg.type === 'LEAVE_SPECTATE') {
          if (meta.spectatingRoomCode) {
            const sRoom = rooms.get(meta.spectatingRoomCode);
            if (sRoom) {
              sRoom.spectators.delete(ws);
              broadcastRoomState(sRoom);
            }
            meta.spectatingRoomCode = null;
            sendJson(ws, { type: 'SPECTATOR_ENDED', reason: 'Stopped spectating.' });
            if (meta.userId) syncUserPresenceBroadcast(meta.userId);
          }
          return;
        }

        if (msg.type === 'SPECTATE_ROOM') {
          const code = (msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || !room.state || room.state.phase === 'GAME_OVER') {
            sendJson(ws, { type: 'ERROR', code: 'SPECTATE_UNAVAILABLE', message: `Live match "${code}" was not found.` });
            return;
          }
          if (!room.allowSpectators) {
            sendJson(ws, { type: 'ERROR', code: 'SPECTATE_FORBIDDEN', message: 'Spectators are disabled for this room.' });
            return;
          }
          if (room.seats.some((s) => s?.ws === ws || (meta.userId && s?.authUserId === meta.userId))) {
            sendJson(ws, { type: 'ERROR', message: 'Match participants cannot join as spectators.' });
            return;
          }
          // Leave any prior spectated room
          if (meta.spectatingRoomCode && meta.spectatingRoomCode !== code) {
            const prev = rooms.get(meta.spectatingRoomCode);
            if (prev) prev.spectators.delete(ws);
          }
          room.spectators.add(ws);
          meta.spectatingRoomCode = code;
          broadcastSpectatorState(room);
          broadcastRoomState(room);
          if (meta.userId) syncUserPresenceBroadcast(meta.userId);
          return;
        }

        if (msg.type === 'LEAVE_ROOM') {
          for (let i = casualQueue.length - 1; i >= 0; i--) {
            if (casualQueue[i].ws === ws) casualQueue.splice(i, 1);
          }
          if (meta.spectatingRoomCode) {
            const sRoom = rooms.get(meta.spectatingRoomCode);
            if (sRoom) {
              sRoom.spectators.delete(ws);
              broadcastRoomState(sRoom);
            }
            meta.spectatingRoomCode = null;
          }
          const candidateCodes = new Set<string>();
          const explicitCode = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          if (explicitCode) candidateCodes.add(explicitCode);
          for (const [rCode, r] of rooms.entries()) {
            if (r.seats.some((s) => s?.ws === ws)) {
              candidateCodes.add(rCode);
            }
          }
          for (const codeToLeave of candidateCodes) {
            const room = rooms.get(codeToLeave);
            if (room && !room.state) {
              const leavingSeat = room.seats.findIndex((s) => s?.ws === ws) as 0 | 1 | -1;
              if (leavingSeat === 0 || !room.seats[1]) {
                // Host left pre-match room -> close room and notify guest if present
                const guest = room.seats[1];
                if (guest?.ws && guest.ws !== ws) {
                  setSocketActiveRoom(guest.ws, null, null);
                  if (guest.ws.readyState === WebSocket.OPEN) {
                    sendJson(guest.ws, {
                      type: 'ERROR',
                      code: 'HOST_CLOSED_ROOM',
                      message: `Host closed room ${codeToLeave}.`,
                    });
                  }
                }
                clearSeatDisconnectTimer(room, 0);
                clearSeatDisconnectTimer(room, 1);
                rooms.delete(codeToLeave);
                deleteMatchChatRoom(codeToLeave);
                cancelInvitesForRoom(codeToLeave, 'cancelled');
                persistActiveRoomsToDisk();
              } else if (leavingSeat === 1) {
                room.seats[1] = null;
                room.lastActivityAt = Date.now();
                persistActiveRoomsToDisk();
                broadcastRoomLobbyUpdate(room);
              }
            } else if (room) {
              const leavingSeat =
                meta.activeRoomCode === codeToLeave && meta.activeSeat !== null && meta.activeSeat !== undefined
                  ? meta.activeSeat
                  : (room.seats.findIndex((s) => s?.ws === ws || (meta.userId && s?.authUserId === meta.userId)) as 0 | 1 | -1);
              if (leavingSeat !== -1 && room.seats[leavingSeat]) {
                room.seats[leavingSeat]!.connected = false;
                room.seats[leavingSeat]!.ws = null;
                if (room.state && room.state.phase !== 'GAME_OVER') {
                  scheduleSeatDisconnectTimer(room, leavingSeat);
                }
                persistActiveRoomsToDisk();
                broadcastRoomState(room);
              }
              cleanupFinishedOrAbandonedRoom(codeToLeave);
            }
            if (meta.activeRoomCode === codeToLeave) {
              setSocketActiveRoom(ws, null, null);
            }
          }
          if (meta.userId) syncUserPresenceBroadcast(meta.userId);
          return;
        }

        if (msg.type === 'JOIN_PRIVATE_ROOM' || msg.type === 'JOIN_CUSTOM_ROOM') {
          const code = (msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'ERROR', code: 'ROOM_NOT_FOUND', message: `Room "${code}" not found.` });
            return;
          }
          if (isRoomInviteExpired(room)) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'INVITE_EXPIRED',
              message: `Room "${code}" invitation has expired. Ask the host to create a new room.`,
            });
            return;
          }
          if (room.state) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MATCH_IN_PROGRESS',
              message: `Room "${code}" is already in progress.`,
            });
            return;
          }
          if (!msg.deck || !msg.playerId || !msg.playerName) {
            sendJson(ws, { type: 'ERROR', message: 'Missing player profile or deck.' });
            return;
          }
          const issues = validateDeck(msg.deck);
          if (issues.length > 0) {
            sendJson(ws, { type: 'ERROR', message: `Illegal deck rejected by server: ${issues[0].message}` });
            return;
          }
          const wsAuth = getUserByToken(meta.authToken);
          // Enforce tournament room participant whitelist if present
          if (room.allowedUserIds && room.allowedUserIds.length > 0) {
            if (!wsAuth || !room.allowedUserIds.includes(wsAuth.user.id)) {
              sendJson(ws, { type: 'ERROR', message: 'This tournament room is reserved for assigned bracket competitors.' });
              return;
            }
          }
          // Enforce room password if configured
          let passwordMatched = false;
          if (room.passwordHash && room.passwordSalt) {
            const supplied = typeof msg.password === 'string' ? msg.password.trim() : '';
            if (!supplied || !verifyRoomPassword(supplied, room.passwordSalt, room.passwordHash)) {
              sendJson(ws, { type: 'ERROR', code: 'WRONG_ROOM_PASSWORD', message: 'Incorrect room password.' });
              return;
            }
            passwordMatched = true;
          }
          // Enforce cryptographic invite token on private invitation-protected rooms
          const hasDirectFriendInvite = Boolean(
            wsAuth &&
              Array.from(matchInvites.values()).some(
                (inv) => inv.roomCode === code && inv.status === 'pending' && inv.toUserId === wsAuth.user.id
              )
          );
          const isAllowedUser = Boolean(wsAuth && room.allowedUserIds?.includes(wsAuth.user.id));
          if (room.requireInviteToken) {
            const tokenMatched = verifyInviteToken(room, msg.inviteToken);
            if (!tokenMatched && !passwordMatched && !hasDirectFriendInvite && !isAllowedUser) {
              sendJson(ws, {
                type: 'ERROR',
                code: 'INVALID_INVITE_TOKEN',
                message: 'Valid invitation link required to join this private match room.',
              });
              return;
            }
          }

          // Determine target seat (tournament rooms start with both seats null so first joiner takes seat 0)
          let targetSeat: 0 | 1 | -1 = -1;
          if (!room.seats[0]) {
            targetSeat = 0;
          } else if (!room.seats[1]) {
            if (
              room.seats[0].playerId === msg.playerId ||
              (wsAuth && room.seats[0].authUserId && room.seats[0].authUserId === wsAuth.user.id)
            ) {
              sendJson(ws, { type: 'ERROR', code: 'DUPLICATE_SEAT', message: 'You are already seated in this room.' });
              return;
            }
            targetSeat = 1;
          } else {
            sendJson(ws, { type: 'ERROR', code: 'ROOM_FULL', message: `Room "${code}" is already full.` });
            return;
          }

          const token = makeReconnectToken();
          const nowTs = Date.now();
          room.seats[targetSeat] = {
            playerId: msg.playerId,
            authUserId: wsAuth?.user.id ?? null,
            playerName: msg.playerName,
            deck: msg.deck,
            playmatId: resolveServerPlaymatId(msg.playmatId, wsAuth?.user.id ?? null),
            reconnectToken: token,
            ws,
            connected: true,
            ready: room.autoStartOnJoin,
          };
          setSocketActiveRoom(ws, code, targetSeat);
          room.lastActivityAt = nowTs;
          room.inviteExpiresAt = nowTs + INVITE_ROOM_TTL_MS;
          persistActiveRoomsToDisk();

          if (targetSeat === 0) {
            sendJson(ws, {
              type: 'ROOM_CREATED',
              roomCode: code,
              seatIndex: 0,
              reconnectToken: token,
              inviteToken: room.inviteToken,
              room: serializeRoomSummary(room, wsAuth?.user.id, true),
            });
            broadcastRoomLobbyUpdate(room);
            if (wsAuth) syncUserPresenceBroadcast(wsAuth.user.id);
            return;
          }

          // Mark any pending invites targeting this room as accepted/consumed
          for (const inv of matchInvites.values()) {
            if (inv.roomCode === code && inv.status === 'pending') {
              inv.status = 'accepted';
              inv.respondedAt = nowTs;
            }
          }

          if (room.autoStartOnJoin) {
            startRoomMatch(room);
          } else {
            sendJson(ws, {
              type: 'ROOM_JOINED',
              roomCode: code,
              seatIndex: 1,
              reconnectToken: token,
              inviteToken: room.inviteToken,
              room: serializeRoomSummary(room, wsAuth?.user.id, true),
            });
            broadcastRoomLobbyUpdate(room);
            if (wsAuth) syncUserPresenceBroadcast(wsAuth.user.id);
          }
          return;
        }

        if (msg.type === 'JOIN_QUEUE') {
          if (!msg.deck || !msg.playerId || !msg.playerName) {
            sendJson(ws, { type: 'ERROR', message: 'Missing player profile or deck.' });
            return;
          }
          const issues = validateDeck(msg.deck);
          if (issues.length > 0) {
            sendJson(ws, { type: 'ERROR', message: `Illegal deck rejected by server: ${issues[0].message}` });
            return;
          }
          const wsAuth = getUserByToken(meta.authToken);
          const mode = msg.mode === 'ranked' ? 'ranked' : 'casual';

          // Prevent duplicate queue entries for the same socket, playerId, or authenticated user
          for (let i = casualQueue.length - 1; i >= 0; i--) {
            const q = casualQueue[i];
            if (
              q.ws === ws ||
              q.playerId === msg.playerId ||
              (wsAuth && q.authUserId && q.authUserId === wsAuth.user.id)
            ) {
              casualQueue.splice(i, 1);
            }
          }

          if (casualQueue.length >= MAX_QUEUE_SIZE) {
            sendJson(ws, { type: 'ERROR', message: 'Matchmaking queue is temporarily full. Try again in a moment.' });
            return;
          }

          const playerElo = wsAuth ? getPlayerElo(wsAuth.user.id) : getRankedEloConfig().initialElo;
          casualQueue.push({
            playerId: msg.playerId,
            authUserId: wsAuth?.user.id ?? null,
            playerName: msg.playerName,
            deck: msg.deck,
            playmatId: resolveServerPlaymatId(msg.playmatId, wsAuth?.user.id ?? null),
            ws,
            mode,
            elo: playerElo,
            joinedAt: Date.now(),
          });

          sendJson(ws, {
            type: 'QUEUED',
            mode,
            position: casualQueue.filter((q) => q.mode === mode).length,
            queueStats: getQueueStatsSnapshot(),
          });
          if (wsAuth) syncUserPresenceBroadcast(wsAuth.user.id);

          // Immediately attempt pairing (preserves instant matching for waiting opponents & regression tests)
          tryMatchQueuedPlayers();
          return;
        }

        if (msg.type === 'REQUEST_REMATCH') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || !room.state || room.state.phase !== 'GAME_OVER') {
            sendJson(ws, { type: 'ERROR', message: 'Rematch is only available after a completed match.' });
            return;
          }
          const seatIdx = room.seats.findIndex((s) => s?.ws === ws) as 0 | 1 | -1;
          if (seatIdx === -1 || !room.seats[seatIdx]) {
            sendJson(ws, { type: 'ERROR', message: 'Only match participants can request a rematch.' });
            return;
          }
          const otherIdx: 0 | 1 = seatIdx === 0 ? 1 : 0;
          const otherSeat = room.seats[otherIdx];
          if (!otherSeat || !otherSeat.connected || !otherSeat.ws) {
            sendJson(ws, { type: 'ERROR', message: 'Opponent has left the room and cannot accept a rematch.' });
            return;
          }
          const mySeatInfo = room.seats[seatIdx]!;
          const expiresAt = Date.now() + 60_000;
          const offer: RematchOfferPayload = {
            roomCode: room.roomCode,
            fromUserId: mySeatInfo.authUserId ?? undefined,
            fromPlayerId: mySeatInfo.playerId,
            fromDisplayName: mySeatInfo.playerName,
            status: 'pending',
            expiresAt,
          };
          room.rematchOffer = {
            fromSeat: seatIdx,
            fromUserId: mySeatInfo.authUserId ?? undefined,
            fromPlayerId: mySeatInfo.playerId,
            fromDisplayName: mySeatInfo.playerName,
            status: 'pending',
            expiresAt,
          };
          sendJson(ws, { type: 'REMATCH_UPDATE', offer });
          sendJson(otherSeat.ws, { type: 'REMATCH_UPDATE', offer });
          return;
        }

        if (msg.type === 'RESPOND_REMATCH') {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || !room.state || room.state.phase !== 'GAME_OVER' || !room.rematchOffer || room.rematchOffer.status !== 'pending') {
            sendJson(ws, { type: 'ERROR', message: 'No pending rematch request found.' });
            return;
          }
          const seatIdx = room.seats.findIndex((s) => s?.ws === ws) as 0 | 1 | -1;
          if (seatIdx === -1 || seatIdx === room.rematchOffer.fromSeat) {
            sendJson(ws, { type: 'ERROR', message: 'Only the opponent can respond to this rematch offer.' });
            return;
          }
          const requester = room.seats[room.rematchOffer.fromSeat];
          const responder = room.seats[seatIdx];
          if (!requester || !responder) return;

          if (msg.rematchAction === 'decline') {
            room.rematchOffer.status = 'declined';
            const declinedOffer: RematchOfferPayload = {
              roomCode: room.roomCode,
              fromUserId: room.rematchOffer.fromUserId,
              fromPlayerId: room.rematchOffer.fromPlayerId,
              fromDisplayName: requester.playerName,
              status: 'declined',
              expiresAt: room.rematchOffer.expiresAt,
            };
            if (requester.ws) sendJson(requester.ws, { type: 'REMATCH_UPDATE', offer: declinedOffer });
            if (responder.ws) sendJson(responder.ws, { type: 'REMATCH_UPDATE', offer: declinedOffer });
            return;
          }

          if (!requester.connected || !requester.ws || !responder.connected || !responder.ws) {
            sendJson(ws, { type: 'ERROR', message: 'Both players must be connected to start a rematch.' });
            return;
          }

          // Create a brand-new room & fresh matchId preserving decks & playmats (rematches run as non-tournament casual/ranked-safe rooms)
          room.rematchOffer.status = 'accepted';
          const newCode = makeCode();
          const tok0 = makeReconnectToken();
          const tok1 = makeReconnectToken();
          const rematchMode: VerifiedMatchMode = room.mode === 'ranked' ? 'casual' : room.mode === 'tournament' ? 'custom' : room.mode;
          const newRoom: MultiplayerRoom = {
            roomCode: newCode,
            roomName: `Rematch (${newCode})`,
            mode: rematchMode,
            visibility: 'private',
            format: 'casual',
            allowSpectators: room.allowSpectators,
            autoStartOnJoin: true,
            seats: [
              {
                playerId: responder.playerId,
                authUserId: responder.authUserId ?? null,
                playerName: responder.playerName,
                deck: responder.deck,
                playmatId: responder.playmatId,
                reconnectToken: tok0,
                ws: responder.ws,
                connected: true,
                ready: true,
              },
              {
                playerId: requester.playerId,
                authUserId: requester.authUserId ?? null,
                playerName: requester.playerName,
                deck: requester.deck,
                playmatId: requester.playmatId,
                reconnectToken: tok1,
                ws: requester.ws,
                connected: true,
                ready: true,
              },
            ],
            spectators: new Set(),
            state: null,
            createdAt: Date.now(),
          };
          rooms.set(newCode, newRoom);
          const acceptedOffer: RematchOfferPayload = {
            roomCode: room.roomCode,
            fromUserId: room.rematchOffer.fromUserId,
            fromPlayerId: room.rematchOffer.fromPlayerId,
            fromDisplayName: requester.playerName,
            status: 'accepted',
            expiresAt: room.rematchOffer.expiresAt,
            newRoomCode: newCode,
          };
          sendJson(requester.ws, { type: 'REMATCH_UPDATE', offer: acceptedOffer });
          sendJson(responder.ws, { type: 'REMATCH_UPDATE', offer: acceptedOffer });
          startRoomMatch(newRoom);
          return;
        }

        if (msg.type === 'RECONNECT') {
          const code = (msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'ERROR', message: 'Match room expired or not found.' });
            return;
          }
          const seatIdx = room.seats.findIndex((s) => s?.reconnectToken === msg.reconnectToken) as 0 | 1 | -1;
          if (seatIdx === -1) {
            sendJson(ws, { type: 'ERROR', message: 'Invalid reconnect token.' });
            return;
          }
          const seat = room.seats[seatIdx]!;
          const wsAuth = getUserByToken(meta.authToken);
          if (wsAuth && !seat.authUserId) {
            seat.authUserId = wsAuth.user.id;
          }
          clearSeatDisconnectTimer(room, seatIdx);
          seat.ws = ws;
          seat.connected = true;
          seat.disconnectedAt = null;
          seat.reconnectDeadlineAt = null;
          room.lastActivityAt = Date.now();
          setSocketActiveRoom(ws, code, seatIdx);
          persistActiveRoomsToDisk();
          if (wsAuth) syncUserPresenceBroadcast(wsAuth.user.id);
          if (!room.state) {
            sendJson(ws, {
              type: seatIdx === 0 ? 'ROOM_CREATED' : 'ROOM_JOINED',
              roomCode: room.roomCode,
              seatIndex: seatIdx,
              reconnectToken: seat.reconnectToken,
              inviteToken: room.inviteToken,
              room: serializeRoomSummary(room, seat.authUserId, true),
            });
            broadcastRoomLobbyUpdate(room);
            return;
          }
          broadcastRoomState(room);
          if (wsAuth && isUserMatchParticipant(room, wsAuth.user.id)) {
            const history = getMatchChatHistoryForUser(meta.authToken, room.roomCode, true);
            if (history.ok) {
              sendJson(ws, {
                type: 'CHAT_HISTORY',
                channelType: 'match',
                roomCode: room.roomCode,
                messages: history.messages,
                blockedUsers: history.blockedUsers,
              });
            }
          }
          return;
        }

        if (msg.type === 'GAME_ACTION' && msg.action) {
          const code = (msg.roomCode || meta.activeRoomCode || '').trim().toUpperCase();
          if (!code) return;
          const room = rooms.get(code);
          if (!room || !room.state) return;

          // Explicitly reject spectators attempting gameplay actions
          if (room.spectators.has(ws)) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'SPECTATOR_READ_ONLY',
              message: 'Spectators are strictly read-only and cannot perform match actions.',
            });
            return;
          }

          if (room.state.phase === 'GAME_OVER') {
            sendJson(ws, { type: 'ERROR', code: 'MATCH_ENDED', message: 'Match has already ended.' });
            return;
          }

          const seatIdx = room.seats.findIndex((s) => s?.ws === ws) as 0 | 1 | -1;
          if (seatIdx === -1) {
            sendJson(ws, { type: 'ERROR', code: 'NOT_SEATED', message: 'Unauthorized action: not seated in match.' });
            return;
          }
          if (msg.action.playerIndex !== seatIdx) {
            sendJson(ws, { type: 'ERROR', code: 'PLAYER_MISMATCH', message: 'Unauthorized action: playerIndex mismatch.' });
            return;
          }

          // Idempotency guard: if a retried/duplicate action arrives after reconnect, re-sync current state without replaying effects
          const clientActionId =
            typeof msg.clientActionId === 'string' && msg.clientActionId.trim().length > 0
              ? msg.clientActionId.trim().slice(0, 80)
              : null;
          if (clientActionId) {
            room.appliedActionIds = room.appliedActionIds ?? [];
            if (room.appliedActionIds.includes(clientActionId)) {
              sendJson(ws, {
                type: 'MATCH_STATE',
                roomCode: room.roomCode,
                seatIndex: seatIdx,
                reconnectToken: room.seats[seatIdx]?.reconnectToken,
                state: redactStateForPlayer(room.state, seatIdx),
                opponentConnected: Boolean(room.seats[seatIdx === 0 ? 1 : 0]?.connected),
                spectatorCount: room.spectators.size,
                allowSpectators: room.allowSpectators,
              });
              return;
            }
          }

          if (msg.action.type === 'PLAY_CHARACTER') {
            const playedCard = cardDB.getCardById(msg.action.cardId);
            if (!playedCard || playedCard.subtype !== 'character') {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: only Character cards can be placed into Adventure Lanes.',
              });
              return;
            }
            if (!isValidLaneIndex(msg.action.slotIndex)) {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: invalid Adventure Lane index.',
              });
              return;
            }
          } else if (msg.action.type === 'PLAY_EVENT') {
            const playedCard = cardDB.getCardById(msg.action.cardId);
            if (!playedCard || playedCard.subtype !== 'event') {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: only Event cards can be cast as Events.',
              });
              return;
            }
            if (msg.action.targetSlot !== undefined && !isValidLaneIndex(msg.action.targetSlot)) {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: invalid target Adventure Lane index.',
              });
              return;
            }
          } else if (msg.action.type === 'PLAY_ITEM') {
            const playedCard = cardDB.getCardById(msg.action.cardId);
            if (!playedCard || playedCard.subtype !== 'item') {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: only Item cards can adorn Characters.',
              });
              return;
            }
            if (!isValidLaneIndex(msg.action.targetSlot)) {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: invalid Character slot for Item.',
              });
              return;
            }
          } else if (
            msg.action.type === 'ACTIVATE_CHARACTER' ||
            msg.action.type === 'ACTIVATE_ITEM' ||
            msg.action.type === 'UNWRAP_PRESENT'
          ) {
            if (!isValidLaneIndex(msg.action.slotIndex)) {
              sendJson(ws, {
                type: 'ERROR',
                message: 'Illegal move rejected: invalid Adventure Lane index.',
              });
              return;
            }
          }

          if (msg.action.type !== 'CONCEDE') {
            const legal = getLegalActions(room.state, seatIdx);
            if (!legal.some((l) => isSameActionShape(l, msg.action!))) {
              sendJson(ws, { type: 'ERROR', message: 'Illegal move rejected by authoritative server.' });
              return;
            }
          }

          room.state = applyAction(room.state, msg.action);
          room.lastActivityAt = Date.now();
          if (clientActionId) {
            room.appliedActionIds = room.appliedActionIds ?? [];
            room.appliedActionIds.push(clientActionId);
            if (room.appliedActionIds.length > 80) {
              room.appliedActionIds = room.appliedActionIds.slice(-80);
            }
          }

          persistActiveRoomsToDisk();
          broadcastRoomState(room);

          // Record verified match history, ELO (Ranked only), tournament bracket progression & MP achievements
          if (room.state.phase === 'GAME_OVER') {
            finalizeMatchOutcome(room, 'completed');
            persistActiveRoomsToDisk();
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Server message error.';
        recordMultiplayerError('ws_message', message);
        sendJson(ws, { type: 'ERROR', message });
      }
    });

    ws.on('close', () => {
      // Remove from matchmaking queue if present
      for (let i = casualQueue.length - 1; i >= 0; i--) {
        if (casualQueue[i].ws === ws) casualQueue.splice(i, 1);
      }

      // Detach from any spectated room
      if (meta.spectatingRoomCode) {
        const sRoom = rooms.get(meta.spectatingRoomCode);
        if (sRoom) {
          sRoom.spectators.delete(ws);
          broadcastRoomState(sRoom);
        }
        meta.spectatingRoomCode = null;
      }

      // Update any room seats referencing this closed socket (handles host rooms, rematches & matchmaking too)
      const affectedRoomCodes = new Set<string>();
      if (meta.activeRoomCode) affectedRoomCodes.add(meta.activeRoomCode);
      for (const [rCode, r] of rooms.entries()) {
        if (r.seats.some((s) => s?.ws === ws)) {
          affectedRoomCodes.add(rCode);
        }
      }
      for (const rCode of affectedRoomCodes) {
        const room = rooms.get(rCode);
        if (!room) continue;
        room.seats.forEach((seat, idx) => {
          if (seat && seat.ws === ws) {
            seat.connected = false;
            seat.ws = null;
            seat.disconnectedAt = Date.now();
            if (room.state && room.state.phase !== 'GAME_OVER') {
              scheduleSeatDisconnectTimer(room, idx as 0 | 1);
            }
          }
        });
        if (!room.state) {
          // Keep waiting room persisted on backend so host tab refresh/app-switch NEVER breaks invite links!
          room.lastActivityAt = Date.now();
          persistActiveRoomsToDisk();
          broadcastRoomLobbyUpdate(room);
        } else {
          persistActiveRoomsToDisk();
          broadcastRoomState(room);
          cleanupFinishedOrAbandonedRoom(rCode);
        }
      }

      unbindSocket(ws, meta);
      socketMeta.delete(ws);
    });
  });

  // Keep idle waiting-room WebSockets alive, terminate dead stale connections & prune abandoned rooms
  const heartbeat = setInterval(() => {
    pruneExpiredInvites();
    const now = Date.now();
    let prunedAny = false;
    for (const [rCode, room] of rooms.entries()) {
      const lastAct = room.lastActivityAt ?? room.createdAt;
      const anyConnected = room.seats.some((s) => Boolean(s?.connected));
      const isExpiredWaiting = !room.state && isRoomInviteExpired(room, now);
      const isAbandonedMatch = Boolean(room.state) && !anyConnected && now - lastAct > 30 * 60_000;
      const isStaleFinished = room.state?.phase === 'GAME_OVER' && now - lastAct > 10 * 60_000;
      if (isExpiredWaiting || isAbandonedMatch || isStaleFinished) {
        clearSeatDisconnectTimer(room, 0);
        clearSeatDisconnectTimer(room, 1);
        for (const specWs of room.spectators) {
          const sm = socketMeta.get(specWs);
          if (sm) sm.spectatingRoomCode = null;
          if (specWs.readyState === WebSocket.OPEN) {
            sendJson(specWs, { type: 'SPECTATOR_ENDED', roomCode: rCode, reason: 'Match room closed.' });
          }
        }
        room.spectators.clear();
        rooms.delete(rCode);
        deleteMatchChatRoom(rCode);
        cancelInvitesForRoom(rCode, 'expired');
        prunedAny = true;
      }
    }
    if (prunedAny) {
      persistActiveRoomsToDisk();
    }
    wss.clients.forEach((client) => {
      const m = socketMeta.get(client);
      if (m && !m.isAlive) {
        client.terminate();
        return;
      }
      if (m) m.isAlive = false;
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    });
  }, 25_000);

  const inviteSweep = setInterval(() => {
    pruneExpiredInvites();
  }, 5_000);

  const matchmakerTick = setInterval(() => {
    if (casualQueue.length > 0) {
      tryMatchQueuedPlayers();
    }
  }, 2_000);

  server.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(inviteSweep);
    clearInterval(matchmakerTick);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Legends of Equestria running on http://0.0.0.0:${PORT}`);
  });
}

boot().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
