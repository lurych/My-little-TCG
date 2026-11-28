import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ACHIEVEMENTS } from '../data/campaign/storyCampaign.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import { getCosmeticSpec, getSkinSpec } from '../data/cosmetics/cosmeticCatalog.ts';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  DEFAULT_SOCIAL_PRIVACY,
  getProfileCosmeticById,
  getProfileTitleSpec,
  isProfileCosmeticUnlocked,
  normalizeProfileCustomization,
  normalizeSocialPrivacySettings,
} from '../data/cosmetics/profileCosmetics.ts';
import { getSleeveSpec } from '../data/cosmetics/sleeveCatalog.ts';
import {
  applyDialogueChoiceToSave,
  applyMatchOutcomeToSave,
  claimDailyMissionInSave,
  claimDailyNpcInteractionInSave,
  claimMapEasterEggInSave,
  claimQuestReward,
  claimTournamentPrizeInSave,
  discoverPoiInSave,
  evaluateAchievements,
  evaluateCosmeticUnlocks,
  evaluateSleeveUnlocks,
  purchaseCosmeticWithBits,
  xpForNextLevel,
  type MatchRewardsSummary,
} from '../game/progressionManager.ts';
import {
  claimMysteryChapterRewardInSave,
  claimRegionCompletionRewardInSave,
  discoverMysteryClueInSave,
  discoverSecretPathInSave,
  settleSecretBattleInSave,
  startSecretBattleStakeInSave,
  visitMysteryHubInSave,
} from '../game/mysteryAdventureManager.ts';
import {
  getAuthoritativeNowMs,
  mergeClientDailyStateAuthoritatively,
  syncDailyTaskCycle,
} from '../game/dailyTaskManager.ts';
import { createInitialSaveState, validateAndMigrateSave } from '../storage/saveManager.ts';
import { getPlayerCompetitiveStats, getPlayerElo } from './multiplayerStore.ts';
import type { BlockedChatUser, ChatChannelType, ChatMessage, ChatReportRecord } from '../types/chat.ts';
import type { DeckList } from '../types/card.ts';
import type {
  AuthoritativeRewardAction,
  PlayerSaveState,
  PonyAvatar,
  ProfileCustomization,
  QuestRewardRecord,
  SecretBattleOutcomeSummary,
  SocialPrivacySettings,
} from '../types/rpg.ts';
import type {
  FriendEntry,
  FriendRequestEntry,
  FriendshipRelationStatus,
  PlayerPresenceInfo,
  PublicAchievementSummary,
  PublicCardShowcaseItem,
  PublicPlayerProfile,
  SocialNotification,
} from '../types/social.ts';

export interface PublicAccountUser {
  id: string;
  identifier: string;
  displayName: string;
  createdAt: number;
  authProvider?: 'local' | 'firebase';
}

interface StoredAccount {
  id: string;
  identifier: string; // normalized lowercase email or username
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  firebaseUid?: string;
  authProvider?: 'local' | 'firebase';
  createdAt: number;
  updatedAt: number;
  save: PlayerSaveState | null;
  blockedUsers?: BlockedChatUser[];
  notifications?: SocialNotification[];
  favoriteFriendIds?: string[];
}

interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface StoredFriendship {
  id: string;
  users: [string, string];
  createdAt: number;
}

interface StoredFriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: number;
  respondedAt?: number;
}

interface ChatStoreShape {
  lobbyMessages: ChatMessage[];
  matchMessages: Record<string, ChatMessage[]>;
  reports: ChatReportRecord[];
}

interface AccountDatabaseShape {
  accounts: Record<string, StoredAccount>;
  sessions: Record<string, StoredSession>;
  chat?: ChatStoreShape;
  friendships?: StoredFriendship[];
  friendRequests?: StoredFriendRequest[];
}

let customDataDir: string | null = null;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CHAT_MAX_LENGTH = 280;
const CHAT_LOBBY_HISTORY_LIMIT = 100;
const CHAT_MATCH_HISTORY_LIMIT = 120;
const CHAT_RATE_WINDOW_MS = 6000;
const CHAT_RATE_MAX_MSGS = 5;
const CHAT_MIN_INTERVAL_MS = 450;

let dbCache: AccountDatabaseShape | null = null;
const chatRateTimestamps = new Map<string, number[]>();

function getDataPaths(): { dir: string; file: string } {
  const envDir = process.env.LOE_DATA_DIR ? path.resolve(process.env.LOE_DATA_DIR) : null;
  const dir = customDataDir ?? envDir ?? path.resolve(process.cwd(), '.data');
  return { dir, file: path.join(dir, 'accounts.json') };
}

export function setAccountStoreDataDirForTests(dir: string | null): void {
  customDataDir = dir;
  dbCache = null;
  chatRateTimestamps.clear();
}

function ensureChatShape(db: AccountDatabaseShape): ChatStoreShape {
  if (!db.chat || typeof db.chat !== 'object') {
    db.chat = { lobbyMessages: [], matchMessages: {}, reports: [] };
  }
  if (!Array.isArray(db.chat.lobbyMessages)) db.chat.lobbyMessages = [];
  if (!db.chat.matchMessages || typeof db.chat.matchMessages !== 'object') db.chat.matchMessages = {};
  if (!Array.isArray(db.chat.reports)) db.chat.reports = [];
  return db.chat;
}

function ensureSocialShape(db: AccountDatabaseShape): {
  friendships: StoredFriendship[];
  friendRequests: StoredFriendRequest[];
} {
  if (!Array.isArray(db.friendships)) db.friendships = [];
  if (!Array.isArray(db.friendRequests)) db.friendRequests = [];
  return { friendships: db.friendships, friendRequests: db.friendRequests };
}

function ensureLoaded(): AccountDatabaseShape {
  if (dbCache) return dbCache;
  const { dir, file } = getDataPaths();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<AccountDatabaseShape>;
      dbCache = {
        accounts: parsed.accounts ?? {},
        sessions: parsed.sessions ?? {},
        chat: parsed.chat,
        friendships: parsed.friendships ?? [],
        friendRequests: parsed.friendRequests ?? [],
      };
    } else {
      dbCache = {
        accounts: {},
        sessions: {},
        chat: { lobbyMessages: [], matchMessages: {}, reports: [] },
        friendships: [],
        friendRequests: [],
      };
      persistToDisk(dbCache);
    }
  } catch (err) {
    console.error('[AccountStore] Failed reading disk store, resetting empty store:', err);
    dbCache = {
      accounts: {},
      sessions: {},
      chat: { lobbyMessages: [], matchMessages: {}, reports: [] },
      friendships: [],
      friendRequests: [],
    };
  }
  ensureChatShape(dbCache);
  ensureSocialShape(dbCache);
  pruneExpiredSessions(dbCache);
  return dbCache;
}

function persistToDisk(data: AccountDatabaseShape): void {
  const { dir, file } = getDataPaths();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpFile = `${file}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
}

function pruneExpiredSessions(data: AccountDatabaseShape): void {
  const now = Date.now();
  let changed = false;
  for (const [tokenHash, sess] of Object.entries(data.sessions)) {
    if (!sess || sess.expiresAt < now || !data.accounts[sess.userId]) {
      delete data.sessions[tokenHash];
      changed = true;
    }
  }
  if (changed) {
    persistToDisk(data);
  }
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const actualBuf = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function toPublicUser(acc: StoredAccount): PublicAccountUser {
  return {
    id: acc.id,
    identifier: acc.identifier,
    displayName: acc.displayName,
    createdAt: acc.createdAt,
    authProvider: acc.authProvider ?? 'local',
  };
}

export function normalizeIdentifier(raw: string): string {
  return raw.trim().toLowerCase();
}

export function registerUser(params: {
  identifier: string;
  displayName: string;
  password: string;
  initialSave?: PlayerSaveState | null;
}): { ok: true; user: PublicAccountUser; token: string; save: PlayerSaveState | null } | { ok: false; status: number; error: string } {
  const identifier = normalizeIdentifier(params.identifier);
  const displayName = params.displayName.trim();
  const password = params.password;

  if (identifier.length < 3 || identifier.length > 100 || /\s/.test(identifier)) {
    return { ok: false, status: 400, error: 'Email or username must be 3–100 characters with no spaces.' };
  }
  if (displayName.length < 2 || displayName.length > 40) {
    return { ok: false, status: 400, error: 'Display name must be 2–40 characters.' };
  }
  if (password.length < 6 || password.length > 128) {
    return { ok: false, status: 400, error: 'Password must be at least 6 characters.' };
  }

  const db = ensureLoaded();
  const duplicate = Object.values(db.accounts).some((a) => a.identifier === identifier);
  if (duplicate) {
    return { ok: false, status: 409, error: 'An account with that email or username already exists.' };
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const now = getAuthoritativeNowMs();

  let saveToStore: PlayerSaveState | null = null;
  if (params.initialSave && typeof params.initialSave === 'object') {
    try {
      const sleeveMigrated = evaluateSleeveUnlocks(validateAndMigrateSave(params.initialSave)).save;
      const migrated = evaluateCosmeticUnlocks(sleeveMigrated).save;
      const anchored = mergeClientDailyStateAuthoritatively(null, migrated, now);
      saveToStore = {
        ...anchored,
        profileId: userId,
        updatedAt: now,
      };
    } catch {
      saveToStore = null;
    }
  }

  const account: StoredAccount = {
    id: userId,
    identifier,
    displayName,
    passwordSalt: salt,
    passwordHash,
    createdAt: now,
    updatedAt: now,
    save: saveToStore,
  };

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);

  db.accounts[userId] = account;
  db.sessions[tokenHash] = {
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  persistToDisk(db);

  return { ok: true, user: toPublicUser(account), token, save: saveToStore };
}

export function loginUser(params: {
  identifier: string;
  password: string;
}): { ok: true; user: PublicAccountUser; token: string; save: PlayerSaveState | null } | { ok: false; status: number; error: string } {
  const identifier = normalizeIdentifier(params.identifier);
  const password = params.password;
  if (!identifier || !password) {
    return { ok: false, status: 400, error: 'Enter both your email/username and password.' };
  }

  const db = ensureLoaded();
  const account = Object.values(db.accounts).find((a) => a.identifier === identifier);
  if (account?.authProvider === 'firebase') {
    return {
      ok: false,
      status: 401,
      error: 'This account uses Google Sign-In. Click "Continue with Google" to sign in.',
    };
  }
  if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
    return { ok: false, status: 401, error: 'Invalid email/username or password.' };
  }

  const now = getAuthoritativeNowMs();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  db.sessions[tokenHash] = {
    tokenHash,
    userId: account.id,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  const syncedSave = account.save ? ensureMigratedAccountSave(account, db, now) : null;
  persistToDisk(db);

  return {
    ok: true,
    user: toPublicUser(account),
    token,
    save: syncedSave,
  };
}

export function loginOrCreateFirebaseUser(params: {
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  initialSave?: PlayerSaveState | null;
}):
  | { ok: true; user: PublicAccountUser; token: string; save: PlayerSaveState | null; created: boolean }
  | { ok: false; status: number; error: string } {
  const uid = params.firebaseUid.trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(uid)) {
    return { ok: false, status: 400, error: 'Invalid Firebase user identifier.' };
  }

  const db = ensureLoaded();
  const now = getAuthoritativeNowMs();
  const normalizedEmail = params.email ? normalizeIdentifier(params.email) : '';

  // 1. Look up existing account linked to this exact Firebase UID
  let account: StoredAccount | undefined = Object.values(db.accounts).find((a) => a.firebaseUid === uid);
  let created = false;

  // 2. If not linked yet and email is verified by Google, safely link to an unlinked local account with matching email
  if (!account && params.emailVerified && normalizedEmail) {
    const emailMatch = Object.values(db.accounts).find(
      (a) => a.identifier === normalizedEmail && (!a.firebaseUid || a.firebaseUid === uid)
    );
    if (emailMatch) {
      emailMatch.firebaseUid = uid;
      emailMatch.updatedAt = now;
      account = emailMatch;
    }
  }

  // 3. Otherwise create a full server-backed account for this Google player so Friends, Chat, Ranked & Tournaments work seamlessly
  if (!account) {
    created = true;
    const deterministicSuffix = crypto.createHash('sha256').update(uid).digest('hex').slice(0, 16);
    const userId = `usr_fb_${deterministicSuffix}`;

    const identifierTaken = (candidate: string) =>
      Object.values(db.accounts).some((a) => a.identifier === candidate);
    let identifier =
      params.emailVerified && normalizedEmail && !identifierTaken(normalizedEmail)
        ? normalizedEmail
        : `google_${deterministicSuffix}`;
    if (identifierTaken(identifier)) {
      identifier = `google_${deterministicSuffix}_${crypto.randomBytes(3).toString('hex')}`;
    }

    const rawName = (params.displayName || params.initialSave?.avatar?.name || 'Equestria Player')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 40);
    const safeDisplayName = rawName.length >= 2 ? rawName : 'Equestria Player';

    let saveToStore: PlayerSaveState | null = null;
    if (params.initialSave && typeof params.initialSave === 'object') {
      try {
        const sleeveMigrated = evaluateSleeveUnlocks(validateAndMigrateSave(params.initialSave)).save;
        const migrated = evaluateCosmeticUnlocks(sleeveMigrated).save;
        const anchored = mergeClientDailyStateAuthoritatively(null, migrated, now);
        saveToStore = {
          ...anchored,
          profileId: userId,
          updatedAt: now,
        };
      } catch {
        saveToStore = null;
      }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const unguessableSecret = crypto.randomBytes(32).toString('hex');
    account = {
      id: userId,
      identifier,
      displayName: safeDisplayName,
      passwordSalt: salt,
      passwordHash: hashPassword(unguessableSecret, salt),
      firebaseUid: uid,
      authProvider: 'firebase',
      createdAt: now,
      updatedAt: now,
      save: saveToStore,
    };
    db.accounts[userId] = account;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  db.sessions[tokenHash] = {
    tokenHash,
    userId: account.id,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  const syncedSave = account.save ? ensureMigratedAccountSave(account, db, now) : null;
  persistToDisk(db);

  return {
    ok: true,
    user: toPublicUser(account),
    token,
    save: syncedSave,
    created,
  };
}

export function getUserByToken(token: string | null | undefined): { user: PublicAccountUser; save: PlayerSaveState | null } | null {
  if (!token) return null;
  const db = ensureLoaded();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions[tokenHash];
  const now = getAuthoritativeNowMs();
  if (!session || session.expiresAt < now) {
    if (session) {
      delete db.sessions[tokenHash];
      persistToDisk(db);
    }
    return null;
  }
  const account = db.accounts[session.userId];
  if (!account) return null;
  const prevCycleId = account.save?.dailyTaskState?.cycleId;
  const syncedSave = account.save ? ensureMigratedAccountSave(account, db, now) : null;
  if (syncedSave && syncedSave.dailyTaskState?.cycleId !== prevCycleId) {
    persistToDisk(db);
  }
  return { user: toPublicUser(account), save: syncedSave };
}

export function logoutToken(token: string | null | undefined): void {
  if (!token) return;
  const db = ensureLoaded();
  const tokenHash = hashSessionToken(token);
  if (db.sessions[tokenHash]) {
    delete db.sessions[tokenHash];
    persistToDisk(db);
  }
}

export function changeUserPasswordByToken(
  token: string | null | undefined,
  currentPassword: string,
  newPassword: string
): { ok: true; token: string; user: PublicAccountUser } | { ok: false; status: number; error: string } {
  if (!token) {
    return { ok: false, status: 401, error: 'Not signed in.' };
  }
  const db = ensureLoaded();
  const currentTokenHash = hashSessionToken(token);
  const session = db.sessions[currentTokenHash];
  const now = getAuthoritativeNowMs();
  if (!session || session.expiresAt < now) {
    if (session) {
      delete db.sessions[currentTokenHash];
      persistToDisk(db);
    }
    return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
  }
  const account = db.accounts[session.userId];
  if (!account) {
    return { ok: false, status: 401, error: 'Account not found.' };
  }
  if (account.authProvider === 'firebase') {
    return {
      ok: false,
      status: 400,
      error: 'Google Sign-In accounts manage their password directly through Google Account settings.',
    };
  }
  if (!currentPassword) {
    return { ok: false, status: 400, error: 'Enter your current password.' };
  }
  if (!verifyPassword(currentPassword, account.passwordSalt, account.passwordHash)) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return { ok: false, status: 400, error: 'New password must be between 6 and 128 characters.' };
  }
  if (newPassword === currentPassword) {
    return { ok: false, status: 400, error: 'New password must be different from your current password.' };
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  account.passwordSalt = newSalt;
  account.passwordHash = hashPassword(newPassword, newSalt);
  account.updatedAt = now;

  // Revoke all existing sessions for this account (prevents stolen token reuse) and issue a fresh rotated token
  for (const [k, s] of Object.entries(db.sessions)) {
    if (s.userId === account.id) {
      delete db.sessions[k];
    }
  }
  const rotatedToken = crypto.randomBytes(32).toString('hex');
  const rotatedHash = hashSessionToken(rotatedToken);
  db.sessions[rotatedHash] = {
    tokenHash: rotatedHash,
    userId: account.id,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  persistToDisk(db);

  return { ok: true, token: rotatedToken, user: toPublicUser(account) };
}

function ensureMigratedAccountSave(
  account: StoredAccount,
  _db?: AccountDatabaseShape,
  nowMs: number = getAuthoritativeNowMs()
): PlayerSaveState {
  if (account.save) {
    try {
      const migratedRaw = validateAndMigrateSave(account.save);
      const sleeveEval = evaluateSleeveUnlocks(migratedRaw);
      const migrated = evaluateCosmeticUnlocks(sleeveEval.save).save;
      const dailySynced = syncDailyTaskCycle(migrated, nowMs, { isAuthoritativeServer: true });
      const finalSave: PlayerSaveState = {
        ...dailySynced.save,
        profileId: account.id,
        updatedAt: dailySynced.refreshed ? Math.max(migrated.updatedAt || 0, nowMs) : migrated.updatedAt,
      };
      const sleeveRetroChanged =
        sleeveEval.newlyUnlockedSleeves.length > 0 ||
        (finalSave.unlockedSleeves.length !== (account.save.unlockedSleeves?.length ?? 0)) ||
        (!account.save.sleeveUnlockRecords && Boolean(finalSave.sleeveUnlockRecords));
      if (dailySynced.refreshed || !account.save.dailyTaskState || sleeveRetroChanged) {
        account.save = finalSave;
        if (_db) persistToDisk(_db);
      }
      return finalSave;
    } catch {
      // Fallback safely if corrupted
    }
  }
  const fresh = createInitialSaveState('starter-twilight');
  fresh.profileId = account.id;
  fresh.avatar = { ...fresh.avatar, name: account.displayName };
  const dailySynced = syncDailyTaskCycle(fresh, nowMs, { isAuthoritativeServer: true });
  return dailySynced.save;
}

function hasDroppedServerClaims(
  serverSave: PlayerSaveState,
  incomingSave: PlayerSaveState,
  nowMs: number = getAuthoritativeNowMs()
): boolean {
  const missingClaimedReward = (serverSave.claimedRewardIds ?? []).some(
    (id) => !(incomingSave.claimedRewardIds ?? []).includes(id)
  );
  if (missingClaimedReward) return true;

  const missingDialogue = (serverSave.claimedDialogueChoices ?? []).some(
    (id) => !(incomingSave.claimedDialogueChoices ?? []).includes(id)
  );
  if (missingDialogue) return true;

  const missingQuest = (serverSave.claimedQuestRewards ?? []).some(
    (id) => !(incomingSave.claimedQuestRewards ?? []).includes(id)
  );
  if (missingQuest) return true;

  const missingMatch = (serverSave.processedMatchIds ?? []).some(
    (id) => !(incomingSave.processedMatchIds ?? []).includes(id)
  );
  if (missingMatch) return true;

  const missingPoi = serverSave.discoveredPois.some((id) => !incomingSave.discoveredPois.includes(id));
  if (missingPoi) return true;

  if ((serverSave.lastTournamentClaimAt ?? 0) > (incomingSave.lastTournamentClaimAt ?? 0)) {
    return true;
  }

  if (
    serverSave.dailyTaskState &&
    incomingSave.dailyTaskState &&
    serverSave.dailyTaskState.cycleId === incomingSave.dailyTaskState.cycleId &&
    serverSave.dailyTaskState.activeTasks.some(
      (t) => t.claimed && !incomingSave.dailyTaskState!.activeTasks.some((it) => it.id === t.id && it.claimed)
    )
  ) {
    return true;
  }

  if (
    serverSave.dailyMissionsDate === incomingSave.dailyMissionsDate &&
    serverSave.dailyMissionsClaimed.some((id) => !incomingSave.dailyMissionsClaimed.includes(id))
  ) {
    return true;
  }

  // Protect authoritative rolling 24h NPC daily cooldowns from being erased or rolled back by a stale/tampered client
  const serverNpcDailies = serverSave.dailyNpcInteractions ?? {};
  const incomingNpcDailies = incomingSave.dailyNpcInteractions ?? {};
  for (const [npcId, sRec] of Object.entries(serverNpcDailies)) {
    if (!sRec) continue;
    const cRec = incomingNpcDailies[npcId];
    if (!cRec) {
      if (sRec.nextAvailableAt > nowMs || sRec.totalDailyInteractions > 0) return true;
      continue;
    }
    if (cRec.lastInteractionAt < sRec.lastInteractionAt) return true;
    if (cRec.nextAvailableAt < sRec.nextAvailableAt) return true;
    if (cRec.totalDailyInteractions < sRec.totalDailyInteractions) return true;
  }

  return false;
}

export function updateAccountSave(
  token: string,
  save: PlayerSaveState,
  options?: { forceReplace?: boolean }
):
  | { ok: true; updatedAt: number; save: PlayerSaveState; serverNowMs: number }
  | { ok: false; status: number; error: string; serverSave?: PlayerSaveState } {
  const db = ensureLoaded();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions[tokenHash];
  const now = getAuthoritativeNowMs();
  if (!session || session.expiresAt < now) {
    return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
  }
  const account = db.accounts[session.userId];
  if (!account) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  if (!save || typeof save !== 'object' || !Array.isArray(save.decks) || !save.avatar) {
    return { ok: false, status: 400, error: 'Invalid save payload.' };
  }

  const existing = account.save ? ensureMigratedAccountSave(account, db, now) : null;
  const originalIncomingDailyState = save.dailyTaskState;
  const originalIncomingDailyProgress = save.dailyMissionProgress;
  const originalIncomingNpcDailies = save.dailyNpcInteractions;

  let validatedIncoming: PlayerSaveState;
  try {
    // Anchor validation to server's existing daily cycle so a skewed or tampered client clock
    // cannot trigger an unauthorized early reset during validateAndMigrateSave.
    const preValidatedPayload: PlayerSaveState =
      existing && existing.createdAt === save.createdAt && !options?.forceReplace
        ? {
            ...save,
            dailyTaskState: existing.dailyTaskState,
            dailyMissionsDate: existing.dailyMissionsDate,
            dailyNpcInteractions: existing.dailyNpcInteractions,
          }
        : save;
    validatedIncoming = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(validateAndMigrateSave(preValidatedPayload)).save).save;
  } catch {
    return { ok: false, status: 400, error: 'Invalid save payload structure.' };
  }

  if (!options?.forceReplace && existing) {
    const incomingForClaimCheck: PlayerSaveState = {
      ...validatedIncoming,
      dailyNpcInteractions: originalIncomingNpcDailies ?? {},
    };
    if (
      existing.createdAt === validatedIncoming.createdAt &&
      (hasDroppedServerClaims(existing, incomingForClaimCheck, now) || validatedIncoming.updatedAt < existing.updatedAt)
    ) {
      return {
        ok: false,
        status: 409,
        error: 'Account progress was updated in another session.',
        serverSave: existing,
      };
    }
  }

  // Enforce authoritative server clock & rolling 24h cycle so client clock/timezone tampering cannot reset dailies,
  // while legitimately merging monotonic task progress from the matching active cycle.
  const authoritativeDailyMerged = mergeClientDailyStateAuthoritatively(
    existing,
    {
      ...validatedIncoming,
      dailyTaskState: originalIncomingDailyState,
      dailyMissionProgress: originalIncomingDailyProgress ?? validatedIncoming.dailyMissionProgress,
      dailyNpcInteractions: originalIncomingNpcDailies,
    },
    now
  );

  const nextSave: PlayerSaveState = {
    ...authoritativeDailyMerged,
    profileId: account.id,
    updatedAt: Math.max(now, validatedIncoming.updatedAt || now),
  };
  account.save = nextSave;
  account.updatedAt = now;
  persistToDisk(db);
  return { ok: true, updatedAt: nextSave.updatedAt, save: nextSave, serverNowMs: now };
}

export function syncAccountDailyTasksByToken(
  token: string | null | undefined
):
  | { ok: true; refreshed: boolean; save: PlayerSaveState; serverNowMs: number }
  | { ok: false; status: number; error: string } {
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const db = ensureLoaded();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions[tokenHash];
  const now = getAuthoritativeNowMs();
  if (!session || session.expiresAt < now) {
    return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
  }
  const account = db.accounts[session.userId];
  if (!account) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  const prevCycleId = account.save?.dailyTaskState?.cycleId;
  const syncedSave = ensureMigratedAccountSave(account, db, now);
  const refreshed = Boolean(prevCycleId && syncedSave.dailyTaskState?.cycleId !== prevCycleId);
  if (refreshed || !account.save) {
    account.save = syncedSave;
    account.updatedAt = now;
    persistToDisk(db);
  }
  return { ok: true, refreshed, save: syncedSave, serverNowMs: now };
}

export type AuthoritativeRewardActionResult =
  | {
      ok: true;
      applied: boolean;
      alreadyClaimed: boolean;
      save: PlayerSaveState;
      notifications: string[];
      record?: QuestRewardRecord | null;
      rewards?: MatchRewardsSummary | null;
      awardedFriendship?: number;
      awardedBits?: number;
      completedTitles?: string[];
      readyToClaimIds?: string[];
      secretBattleOutcome?: SecretBattleOutcomeSummary;
      stakeLocked?: number;
      isFirstClearEligible?: boolean;
    }
  | { ok: false; status: number; error: string };

export function executeAuthoritativeRewardAction(
  token: string,
  action: AuthoritativeRewardAction
): AuthoritativeRewardActionResult {
  const db = ensureLoaded();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions[tokenHash];
  const now = getAuthoritativeNowMs();
  if (!session || session.expiresAt < now) {
    return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
  }
  const account = db.accounts[session.userId];
  if (!account) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
    return { ok: false, status: 400, error: 'Invalid reward action payload.' };
  }

  const currentSave = ensureMigratedAccountSave(account, db, now);

  const commitSave = (nextSave: PlayerSaveState): PlayerSaveState => {
    const finalized: PlayerSaveState = {
      ...evaluateCosmeticUnlocks(evaluateSleeveUnlocks(nextSave).save).save,
      profileId: account.id,
      updatedAt: now,
    };
    account.save = finalized;
    account.updatedAt = now;
    persistToDisk(db);
    return finalized;
  };

  if (action.type === 'claim_quest') {
    const alreadyClaimed =
      currentSave.claimedRewardIds?.includes(`quest:${action.questId}`) ||
      currentSave.claimedQuestRewards?.includes(action.questId) ||
      currentSave.completedQuests.includes(action.questId);
    const res = claimQuestReward(currentSave, action.questId);
    if (!res.record) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: Boolean(alreadyClaimed),
        save: currentSave,
        notifications: [],
        record: null,
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
      record: res.record,
    };
  }

  if (action.type === 'dialogue_choice') {
    const res = applyDialogueChoiceToSave(currentSave, {
      npcId: action.npcId,
      fromNodeId: action.fromNodeId,
      choice: action.choice,
      rewardBits: action.rewardBits,
    });
    if (!res.applied) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: res.alreadyClaimed,
        save: currentSave,
        notifications: res.notifications,
        awardedFriendship: 0,
        awardedBits: 0,
        completedTitles: [],
        readyToClaimIds: [],
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
      awardedFriendship: res.awardedFriendship,
      awardedBits: res.awardedBits,
      completedTitles: res.completedTitles,
      readyToClaimIds: res.readyToClaimIds,
    };
  }

  if (action.type === 'daily_npc_interact') {
    if (typeof action.npcId !== 'string' || action.npcId.trim().length === 0) {
      return { ok: false, status: 400, error: 'Invalid NPC ID for daily conversation.' };
    }
    const topicId = typeof action.topicId === 'string' ? action.topicId.trim() : undefined;
    const res = claimDailyNpcInteractionInSave(currentSave, action.npcId.trim(), topicId, now);
    if (!res.applied) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: res.alreadyClaimed,
        save: currentSave,
        notifications: res.notifications,
        awardedFriendship: 0,
        awardedBits: 0,
        completedTitles: [],
        readyToClaimIds: [],
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
      awardedFriendship: res.awardedFriendship,
      awardedBits: res.awardedBits,
      completedTitles: res.completedTitles,
      readyToClaimIds: res.readyToClaimIds,
    };
  }

  if (action.type === 'discover_poi') {
    const res = discoverPoiInSave(currentSave, action.poiId);
    if (!res.applied) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: res.alreadyClaimed,
        save: currentSave,
        notifications: [],
        completedTitles: [],
        readyToClaimIds: [],
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
      completedTitles: res.completedTitles,
      readyToClaimIds: res.readyToClaimIds,
    };
  }

  if (action.type === 'claim_easter_egg') {
    const res = claimMapEasterEggInSave(currentSave, action.easterEggId);
    if (!res.applied) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: res.alreadyClaimed,
        save: currentSave,
        notifications: [],
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
    };
  }

  if (action.type === 'claim_daily') {
    const res = claimDailyMissionInSave(currentSave, action.missionId, now);
    if (!res.applied) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: res.alreadyClaimed,
        save: res.save,
        notifications: [],
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
    };
  }

  if (action.type === 'claim_tournament') {
    const res = claimTournamentPrizeInSave(currentSave, action.matchIds);
    if (!res.applied) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: res.alreadyClaimed,
        save: currentSave,
        notifications: [],
      };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
    };
  }

  if (action.type === 'match_finished') {
    const res = applyMatchOutcomeToSave(currentSave, action.result, action.npcId);
    const alreadyProcessed = Boolean(
      action.result?.matchId &&
        (currentSave.processedMatchIds?.includes(action.result.matchId) ||
          currentSave.matchHistory.some((m) => m.matchId === action.result.matchId))
    );
    if (alreadyProcessed) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: true,
        save: currentSave,
        notifications: [],
        rewards: res.rewards,
      };
    }
    let next = res.save;
    if (!next.tutorialCompleted && (action.result?.mode !== 'tutorial' || action.result?.won)) {
      next = {
        ...next,
        tutorialCompleted: true,
        tutorialLessonsCompleted:
          action.result?.mode === 'tutorial' && action.result?.won
            ? [1, 2, 3, 4, 5, 6, 7, 8]
            : next.tutorialLessonsCompleted,
      };
    }
    const saved = commitSave(next);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
      rewards: res.rewards,
    };
  }

  if (action.type === 'purchase_cosmetic') {
    const res = purchaseCosmeticWithBits(currentSave, action.cosmeticId);
    if (!res.applied) {
      if (res.alreadyOwned) {
        return {
          ok: true,
          applied: false,
          alreadyClaimed: true,
          save: currentSave,
          notifications: [],
        };
      }
      return { ok: false, status: 400, error: res.error || 'Could not unlock cosmetic.' };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      notifications: res.notifications,
    };
  }

  if (action.type === 'visit_mystery_hub') {
    const res = visitMysteryHubInSave(currentSave);
    const ach = evaluateAchievements(res.save);
    const saved = commitSave(ach.save);
    const notifications: string[] = [];
    if (res.firstVisit) notifications.push('Discovered the Mysteries of Equestria Hub!');
    if (res.newlyDiscoveredClueIds.length > 0) notifications.push('New Mystery Clue recorded in your Journal!');
    if (res.newlyDiscoveredPathIds.length > 0) notifications.push('Hidden Secret Path revealed on the World Map!');
    ach.newlyUnlocked.forEach((t) => notifications.push(`Achievement Unlocked: ${t}!`));
    return {
      ok: true,
      applied: res.firstVisit || res.newlyDiscoveredClueIds.length > 0 || res.newlyDiscoveredPathIds.length > 0,
      alreadyClaimed: !res.firstVisit && res.newlyDiscoveredClueIds.length === 0,
      save: saved,
      notifications,
    };
  }

  if (action.type === 'discover_mystery_clue') {
    const res = discoverMysteryClueInSave(currentSave, action.clueId);
    if (res.error) return { ok: false, status: 400, error: res.error };
    if (res.alreadyDiscovered) {
      return { ok: true, applied: false, alreadyClaimed: true, save: currentSave, notifications: [] };
    }
    const ach = evaluateAchievements(res.save);
    const saved = commitSave(ach.save);
    const notifications = ['Mystery Clue recorded in your Explorer’s Journal!'];
    if (res.newlyDiscoveredPathIds.length > 0) notifications.push('Hidden Secret Path revealed on the World Map!');
    ach.newlyUnlocked.forEach((t) => notifications.push(`Achievement Unlocked: ${t}!`));
    return { ok: true, applied: true, alreadyClaimed: false, save: saved, notifications };
  }

  if (action.type === 'discover_secret_path') {
    const res = discoverSecretPathInSave(currentSave, action.pathId);
    if (res.error) return { ok: false, status: 400, error: res.error };
    if (res.alreadyDiscovered) {
      return { ok: true, applied: false, alreadyClaimed: true, save: currentSave, notifications: [] };
    }
    const ach = evaluateAchievements(res.save);
    const saved = commitSave(ach.save);
    const notifications = ['Hidden Secret Path revealed on the World Map!'];
    ach.newlyUnlocked.forEach((t) => notifications.push(`Achievement Unlocked: ${t}!`));
    return { ok: true, applied: true, alreadyClaimed: false, save: saved, notifications };
  }

  if (action.type === 'claim_mystery_chapter') {
    const res = claimMysteryChapterRewardInSave(currentSave, action.chapterId);
    if (res.error) return { ok: false, status: 400, error: res.error };
    if (res.alreadyClaimed) {
      return { ok: true, applied: false, alreadyClaimed: true, save: currentSave, notifications: [] };
    }
    const ach = evaluateAchievements(res.save);
    const saved = commitSave(ach.save);
    const notifications = ['Mystery Chapter reward claimed!'];
    ach.newlyUnlocked.forEach((t) => notifications.push(`Achievement Unlocked: ${t}!`));
    return { ok: true, applied: true, alreadyClaimed: false, save: saved, notifications };
  }

  if (action.type === 'claim_region_completion') {
    const res = claimRegionCompletionRewardInSave(currentSave, action.regionId);
    if (res.error) return { ok: false, status: 400, error: res.error };
    if (res.alreadyClaimed) {
      return { ok: true, applied: false, alreadyClaimed: true, save: currentSave, notifications: [] };
    }
    const ach = evaluateAchievements(res.save);
    const saved = commitSave(ach.save);
    const notifications = ['Region Completion Mastery reward claimed!'];
    ach.newlyUnlocked.forEach((t) => notifications.push(`Achievement Unlocked: ${t}!`));
    return { ok: true, applied: true, alreadyClaimed: false, save: saved, notifications };
  }

  if (action.type === 'start_secret_battle') {
    const res = startSecretBattleStakeInSave(currentSave, action.challengeId, action.attemptId);
    if (!res.started) {
      return { ok: false, status: 400, error: res.error || 'Cannot start Secret Challenge.' };
    }
    const saved = commitSave(res.save);
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      stakeLocked: res.stakeLocked,
      isFirstClearEligible: res.isFirstClearEligible,
      notifications:
        res.stakeLocked > 0
          ? [`Secret Challenge Stake locked: ${res.stakeLocked} Harmony Bits.`]
          : ['Secret Challenge Mastery Rematch started!'],
    };
  }

  if (action.type === 'settle_secret_battle') {
    const res = settleSecretBattleInSave(currentSave, {
      challengeId: action.challengeId,
      attemptId: action.attemptId,
      won: Boolean(action.won),
      turns: Number(action.turns) || 1,
      matchId: String(action.matchId || ''),
    });
    if (res.error) {
      return { ok: false, status: 400, error: res.error };
    }
    if (res.alreadySettled) {
      return {
        ok: true,
        applied: false,
        alreadyClaimed: true,
        save: currentSave,
        secretBattleOutcome: res.outcome,
        notifications: [],
      };
    }
    const ach = evaluateAchievements(res.save);
    const saved = commitSave(ach.save);
    const notifications: string[] = [];
    if (res.outcome?.won) {
      if (res.outcome.packsAwarded > 0) {
        notifications.push(
          `Secret Victory! Awarded ${res.outcome.packsAwarded} ${res.outcome.packSetCode} Card Packs!`
        );
      } else {
        notifications.push(`Secret Challenge Victory over ${res.outcome.opponentName}!`);
      }
    } else if (res.outcome) {
      notifications.push(
        res.outcome.bitsLost > 0
          ? `Secret Challenge Defeat — Lost ${res.outcome.bitsLost} Harmony Bits.`
          : `Secret Challenge Defeat against ${res.outcome.opponentName}.`
      );
    }
    ach.newlyUnlocked.forEach((t) => notifications.push(`Achievement Unlocked: ${t}!`));
    return {
      ok: true,
      applied: true,
      alreadyClaimed: false,
      save: saved,
      secretBattleOutcome: res.outcome,
      notifications,
    };
  }

  return { ok: false, status: 400, error: 'Unsupported reward action type.' };
}

export function upsertAccountDeck(
  token: string,
  deck: DeckList,
  setActive?: boolean
): { ok: true; decks: DeckList[]; activeDeckId: string } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions[tokenHash];
  if (!session || session.expiresAt < Date.now()) {
    return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
  }
  const account = db.accounts[session.userId];
  if (!account) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  if (
    !deck ||
    typeof deck !== 'object' ||
    typeof deck.id !== 'string' ||
    typeof deck.name !== 'string' ||
    typeof deck.mainCharacterId !== 'string' ||
    !Array.isArray(deck.mainDeckIds) ||
    !Array.isArray(deck.sceneDeckIds) ||
    !Array.isArray(deck.storyDeckIds)
  ) {
    return { ok: false, status: 400, error: 'Invalid deck payload.' };
  }
  if (!account.save) {
    const fresh = createInitialSaveState('starter-twilight');
    fresh.profileId = account.id;
    fresh.avatar = { ...fresh.avatar, name: account.displayName };
    fresh.avatarCreated = true;
    const add = (id: string) => {
      if (id) fresh.collection[id] = Math.max(1, fresh.collection[id] ?? 0);
    };
    add(deck.mainCharacterId);
    deck.mainDeckIds.forEach(add);
    deck.sceneDeckIds.forEach(add);
    deck.storyDeckIds.forEach(add);
    fresh.decks = [deck];
    fresh.activeDeckId = deck.id;
    fresh.stats.cardsCollectedUnique = Object.keys(fresh.collection).length;
    account.save = fresh;
  } else {
    account.save = ensureMigratedAccountSave(account);
  }
  const exists = account.save.decks.some((d) => d.id === deck.id);
  const decks = exists
    ? account.save.decks.map((d) => (d.id === deck.id ? deck : d))
    : [...account.save.decks, deck];
  const activeDeckId = setActive ? deck.id : account.save.activeDeckId;
  account.save = {
    ...account.save,
    decks,
    activeDeckId,
    updatedAt: Date.now(),
  };
  account.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, decks, activeDeckId };
}

// ============================================================================
// AUTHORITATIVE MULTIPLAYER CHAT, BLOCKING & MODERATION
// ============================================================================

function resolveAccountFromToken(
  db: AccountDatabaseShape,
  token: string | null | undefined
): StoredAccount | null {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const session = db.sessions[tokenHash];
  if (!session || session.expiresAt < Date.now()) {
    if (session) {
      delete db.sessions[tokenHash];
      persistToDisk(db);
    }
    return null;
  }
  return db.accounts[session.userId] ?? null;
}

export function sanitizeChatMessageText(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Message text must be a string.' };
  }
  // Remove ASCII control characters (except spaces) and collapse whitespace runs cleanly while preserving emojis
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return { ok: false, error: 'Cannot send an empty message.' };
  }
  if (cleaned.length > CHAT_MAX_LENGTH) {
    return { ok: false, error: `Message exceeds ${CHAT_MAX_LENGTH} characters.` };
  }
  return { ok: true, text: cleaned };
}

function checkAndRecordChatRateLimit(userId: string): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  const prev = (chatRateTimestamps.get(userId) ?? []).filter((ts) => now - ts < CHAT_RATE_WINDOW_MS);
  const lastTs = prev[prev.length - 1];
  if (lastTs !== undefined && now - lastTs < CHAT_MIN_INTERVAL_MS) {
    return { ok: false, error: 'Please wait a moment before sending another message.' };
  }
  if (prev.length >= CHAT_RATE_MAX_MSGS) {
    return { ok: false, error: 'Slow down! You reached the chat rate limit. Try again in a few seconds.' };
  }
  prev.push(now);
  chatRateTimestamps.set(userId, prev);
  return { ok: true };
}

export function hasMatchChatHistory(roomCode: string): boolean {
  const db = ensureLoaded();
  const chat = ensureChatShape(db);
  const code = roomCode.trim().toUpperCase();
  return Boolean(chat.matchMessages[code]?.length);
}

export function isUserBlockedByAccount(recipientUserId: string, senderUserId: string): boolean {
  const db = ensureLoaded();
  const acc = db.accounts[recipientUserId];
  if (!acc || !Array.isArray(acc.blockedUsers)) return false;
  return acc.blockedUsers.some((b) => b.userId === senderUserId);
}

export function getBlockedUsersByToken(
  token: string | null | undefined
): { ok: true; blockedUsers: BlockedChatUser[] } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  return { ok: true, blockedUsers: [...(account.blockedUsers ?? [])] };
}

function extractPublicAvatarSnapshot(avatar: PonyAvatar | null | undefined): Partial<PonyAvatar> | null {
  if (!avatar || typeof avatar !== 'object') return null;
  return {
    name: avatar.name,
    ponyType: avatar.ponyType,
    coatColor: avatar.coatColor,
    maneColor: avatar.maneColor,
    maneAccentColor: avatar.maneAccentColor,
    eyeColor: avatar.eyeColor,
    maneStyle: avatar.maneStyle,
    tailStyle: avatar.tailStyle,
    freckles: avatar.freckles,
    blush: avatar.blush,
    marking: avatar.marking,
    cutieMark: avatar.cutieMark,
    accessory: avatar.accessory,
    outfit: avatar.outfit,
    cape: avatar.cape ?? 'none',
    neckwear: avatar.neckwear ?? 'none',
    ornament: avatar.ornament ?? 'none',
    mane: avatar.mane ?? 'none',
    tail: avatar.tail ?? 'none',
    skin: avatar.skin,
  };
}

function enrichChatMessagesWithAvatars(db: AccountDatabaseShape, messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => {
    const acc = db.accounts[m.senderId];
    const liveAvatar = extractPublicAvatarSnapshot(acc?.save?.avatar);
    const liveName = acc?.displayName || m.senderName;
    if (!liveAvatar && liveName === m.senderName) return m;
    return {
      ...m,
      senderName: liveName,
      senderAvatar: liveAvatar ?? m.senderAvatar ?? null,
    };
  });
}

export function getLobbyChatHistoryForUser(
  token: string | null | undefined
): { ok: true; messages: ChatMessage[]; blockedUsers: BlockedChatUser[] } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required to view lobby chat.' };
  }
  const chat = ensureChatShape(db);
  const blockedIds = new Set((account.blockedUsers ?? []).map((b) => b.userId));
  const messages = enrichChatMessagesWithAvatars(
    db,
    chat.lobbyMessages.filter((m) => !blockedIds.has(m.senderId))
  );
  return { ok: true, messages, blockedUsers: [...(account.blockedUsers ?? [])] };
}

export function appendLobbyChatMessage(
  token: string | null | undefined,
  rawText: unknown
): { ok: true; message: ChatMessage } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Please sign in to send chat messages.' };
  }
  const sanitized = sanitizeChatMessageText(rawText);
  if (!sanitized.ok) {
    return { ok: false, status: 400, error: sanitized.error };
  }
  const rate = checkAndRecordChatRateLimit(account.id);
  if (!rate.ok) {
    return { ok: false, status: 429, error: rate.error };
  }

  const chat = ensureChatShape(db);
  const message: ChatMessage = {
    id: `msg_${crypto.randomUUID()}`,
    channelType: 'lobby',
    senderId: account.id,
    senderName: account.displayName,
    senderAvatar: extractPublicAvatarSnapshot(account.save?.avatar),
    text: sanitized.text,
    createdAt: Date.now(),
  };
  chat.lobbyMessages = [...chat.lobbyMessages, message].slice(-CHAT_LOBBY_HISTORY_LIMIT);
  persistToDisk(db);
  return { ok: true, message };
}

export function getMatchChatHistoryForUser(
  token: string | null | undefined,
  roomCode: string,
  isParticipant: boolean
): { ok: true; messages: ChatMessage[]; blockedUsers: BlockedChatUser[] } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required to access match chat.' };
  }
  if (!isParticipant) {
    return { ok: false, status: 403, error: 'Unauthorized: only match participants can read this match chat.' };
  }
  const code = roomCode.trim().toUpperCase();
  const chat = ensureChatShape(db);
  const blockedIds = new Set((account.blockedUsers ?? []).map((b) => b.userId));
  const messages = enrichChatMessagesWithAvatars(
    db,
    (chat.matchMessages[code] ?? []).filter((m) => !blockedIds.has(m.senderId))
  );
  return { ok: true, messages, blockedUsers: [...(account.blockedUsers ?? [])] };
}

export function appendMatchChatMessage(
  token: string | null | undefined,
  roomCode: string,
  rawText: unknown,
  isParticipant: boolean
): { ok: true; message: ChatMessage } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Please sign in to send match chat messages.' };
  }
  if (!isParticipant) {
    return { ok: false, status: 403, error: 'Unauthorized: only match participants can chat in this match.' };
  }
  const sanitized = sanitizeChatMessageText(rawText);
  if (!sanitized.ok) {
    return { ok: false, status: 400, error: sanitized.error };
  }
  const rate = checkAndRecordChatRateLimit(account.id);
  if (!rate.ok) {
    return { ok: false, status: 429, error: rate.error };
  }

  const code = roomCode.trim().toUpperCase();
  const chat = ensureChatShape(db);
  const message: ChatMessage = {
    id: `msg_${crypto.randomUUID()}`,
    channelType: 'match',
    roomCode: code,
    senderId: account.id,
    senderName: account.displayName,
    senderAvatar: extractPublicAvatarSnapshot(account.save?.avatar),
    text: sanitized.text,
    createdAt: Date.now(),
  };
  const existing = chat.matchMessages[code] ?? [];
  chat.matchMessages[code] = [...existing, message].slice(-CHAT_MATCH_HISTORY_LIMIT);
  persistToDisk(db);
  return { ok: true, message };
}

export function deleteMatchChatRoom(roomCode: string): void {
  const code = roomCode.trim().toUpperCase();
  if (!code) return;
  const db = ensureLoaded();
  const chat = ensureChatShape(db);
  if (chat.matchMessages[code]) {
    delete chat.matchMessages[code];
    persistToDisk(db);
  }
}

export function blockChatUserByToken(
  token: string | null | undefined,
  targetUserId: string,
  targetDisplayName?: string
): { ok: true; blockedUsers: BlockedChatUser[] } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required to block players.' };
  }
  const cleanId = targetUserId.trim();
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Missing player ID to block.' };
  }
  if (cleanId === account.id) {
    return { ok: false, status: 400, error: 'You cannot block yourself.' };
  }

  const targetAccount = db.accounts[cleanId];
  const resolvedName = targetAccount?.displayName || targetDisplayName?.trim() || 'Player';
  const current = account.blockedUsers ?? [];
  let changed = false;
  if (!current.some((b) => b.userId === cleanId)) {
    account.blockedUsers = [...current, { userId: cleanId, displayName: resolvedName, blockedAt: Date.now() }];
    changed = true;
  }

  const social = ensureSocialShape(db);
  const prevFriendLen = social.friendships.length;
  db.friendships = social.friendships.filter(
    (f) => !(f.users.includes(account.id) && f.users.includes(cleanId))
  );
  if (db.friendships.length !== prevFriendLen) changed = true;

  for (const req of social.friendRequests) {
    if (
      req.status === 'pending' &&
      ((req.fromUserId === account.id && req.toUserId === cleanId) ||
        (req.fromUserId === cleanId && req.toUserId === account.id))
    ) {
      req.status = 'cancelled';
      req.respondedAt = Date.now();
      changed = true;
    }
  }

  if (Array.isArray(account.notifications)) {
    const filtered = account.notifications.filter((n) => n.userId !== cleanId);
    if (filtered.length !== account.notifications.length) {
      account.notifications = filtered;
      changed = true;
    }
  }

  if (changed) {
    account.updatedAt = Date.now();
    persistToDisk(db);
  }
  return { ok: true, blockedUsers: [...(account.blockedUsers ?? [])] };
}

export function unblockChatUserByToken(
  token: string | null | undefined,
  targetUserId: string
): { ok: true; blockedUsers: BlockedChatUser[] } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const cleanId = targetUserId.trim();
  account.blockedUsers = (account.blockedUsers ?? []).filter((b) => b.userId !== cleanId);
  account.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, blockedUsers: [...account.blockedUsers] };
}

export function submitChatReportByToken(
  token: string | null | undefined,
  params: {
    messageId: string;
    channelType: ChatChannelType;
    roomCode?: string;
    reason: string;
    isMatchParticipant?: boolean;
  }
): { ok: true; reportId: string } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required to report a message.' };
  }
  const reason = params.reason.trim().slice(0, 120) || 'Inappropriate message';
  const chat = ensureChatShape(db);

  let targetMsg: ChatMessage | undefined;
  if (params.channelType === 'lobby') {
    targetMsg = chat.lobbyMessages.find((m) => m.id === params.messageId);
  } else {
    if (!params.isMatchParticipant) {
      return { ok: false, status: 403, error: 'Unauthorized: not a participant in this match.' };
    }
    const code = (params.roomCode || '').trim().toUpperCase();
    targetMsg = (chat.matchMessages[code] ?? []).find((m) => m.id === params.messageId);
  }

  if (!targetMsg) {
    return { ok: false, status: 404, error: 'Message not found.' };
  }
  if (targetMsg.senderId === account.id) {
    return { ok: false, status: 400, error: 'You cannot report your own message.' };
  }

  const duplicate = chat.reports.find(
    (r) => r.reporterUserId === account.id && r.messageId === targetMsg!.id
  );
  if (duplicate) {
    return { ok: true, reportId: duplicate.id };
  }

  const report: ChatReportRecord = {
    id: `rep_${crypto.randomUUID()}`,
    reporterUserId: account.id,
    reportedUserId: targetMsg.senderId,
    reportedDisplayName: targetMsg.senderName,
    channelType: params.channelType,
    roomCode: targetMsg.roomCode,
    messageId: targetMsg.id,
    messageText: targetMsg.text,
    reason,
    createdAt: Date.now(),
  };
  chat.reports = [...chat.reports, report].slice(-500);
  persistToDisk(db);
  return { ok: true, reportId: report.id };
}

export function getPrivateReportsCountForTests(): number {
  const db = ensureLoaded();
  return ensureChatShape(db).reports.length;
}

export function submitPlayerReportByToken(
  token: string | null | undefined,
  params: {
    targetUserId: string;
    reason: string;
    details?: string;
  }
): { ok: true; reportId: string } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const actor = resolveAccountFromToken(db, token);
  if (!actor) {
    return { ok: false, status: 401, error: 'Sign in required to report a player.' };
  }
  const targetId = params.targetUserId.trim();
  if (!targetId) {
    return { ok: false, status: 400, error: 'Specify a player to report.' };
  }
  if (targetId === actor.id) {
    return { ok: false, status: 400, error: 'You cannot report yourself.' };
  }
  const target = db.accounts[targetId];
  if (!target) {
    return { ok: false, status: 404, error: 'Player not found.' };
  }
  const reason = params.reason.trim().slice(0, 120) || 'Inappropriate profile or conduct';
  const details = (params.details ?? '').trim().slice(0, 240);
  const chat = ensureChatShape(db);
  const cutoff = Date.now() - 60 * 60 * 1000;
  const recentDup = chat.reports.find(
    (r) =>
      r.reporterUserId === actor.id &&
      r.reportedUserId === target.id &&
      r.messageId === 'profile' &&
      r.createdAt > cutoff
  );
  if (recentDup) {
    return { ok: true, reportId: recentDup.id };
  }
  const report: ChatReportRecord = {
    id: `rep_${crypto.randomUUID()}`,
    reporterUserId: actor.id,
    reportedUserId: target.id,
    reportedDisplayName: target.displayName,
    channelType: 'lobby',
    messageId: 'profile',
    messageText: details ? `${reason}: ${details}` : reason,
    reason,
    createdAt: Date.now(),
  };
  chat.reports = [...chat.reports, report].slice(-500);
  persistToDisk(db);
  return { ok: true, reportId: report.id };
}

// ---------------------------------------------------------------------------
// Account Profile, Notifications & Persistent Social Friends System
// ---------------------------------------------------------------------------

const MAX_STORED_NOTIFICATIONS = 50;

function appendNotificationToAccount(
  account: StoredAccount,
  input: Omit<SocialNotification, 'id' | 'createdAt' | 'read'> & { id?: string; createdAt?: number; read?: boolean }
): SocialNotification {
  const current = Array.isArray(account.notifications) ? [...account.notifications] : [];
  if (input.dedupKey) {
    const existingIdx = current.findIndex((n) => n.dedupKey === input.dedupKey);
    if (existingIdx >= 0) {
      const updated: SocialNotification = {
        ...current[existingIdx],
        ...input,
        id: current[existingIdx].id,
        createdAt: input.createdAt ?? Date.now(),
        read: input.read ?? false,
      };
      current[existingIdx] = updated;
      account.notifications = current.slice(0, MAX_STORED_NOTIFICATIONS);
      return updated;
    }
  }
  const entry: SocialNotification = {
    id: input.id ?? `ntf_${crypto.randomUUID()}`,
    kind: input.kind,
    title: input.title,
    message: input.message,
    createdAt: input.createdAt ?? Date.now(),
    read: input.read ?? false,
    dedupKey: input.dedupKey,
    userId: input.userId,
    roomCode: input.roomCode,
    inviteId: input.inviteId,
    requestId: input.requestId,
    avatar: input.avatar ?? null,
  };
  account.notifications = [entry, ...current].slice(0, MAX_STORED_NOTIFICATIONS);
  return entry;
}

export function addSocialNotificationForUser(
  targetUserId: string,
  input: Omit<SocialNotification, 'id' | 'createdAt' | 'read'> & { id?: string; createdAt?: number; read?: boolean }
): SocialNotification | null {
  const db = ensureLoaded();
  const acc = db.accounts[targetUserId];
  if (!acc) return null;
  const created = appendNotificationToAccount(acc, input);
  persistToDisk(db);
  return created;
}

export function markNotificationsReadByToken(
  token: string | null | undefined,
  options: { notificationId?: string; all?: boolean }
): { ok: true; notifications: SocialNotification[]; unreadNotificationsCount: number } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const list = Array.isArray(account.notifications) ? [...account.notifications] : [];
  let changed = false;
  const next = list.map((n) => {
    if (options.all || (options.notificationId && n.id === options.notificationId)) {
      if (!n.read) changed = true;
      return { ...n, read: true };
    }
    return n;
  });
  if (changed) {
    account.notifications = next;
    persistToDisk(db);
  }
  return {
    ok: true,
    notifications: next,
    unreadNotificationsCount: next.filter((n) => !n.read).length,
  };
}

export function isPlayerStatusVisibleToOther(targetUserId: string): boolean {
  const db = ensureLoaded();
  const target = db.accounts[targetUserId];
  if (!target) return true;
  const privacy = normalizeSocialPrivacySettings(target.save?.privacy);
  return privacy.showOnlineStatus;
}

export function derivePublicTag(account: StoredAccount): string {
  // Never expose email addresses in public handles or search results
  if (account.identifier && !account.identifier.includes('@')) {
    return `@${account.identifier}`;
  }
  return `#${account.id.slice(-8).toUpperCase()}`;
}

export type PresenceLookupFn = (userId: string) => PlayerPresenceInfo;
export type EloLookupFn = (userId: string) => number;

const DEFAULT_OFFLINE_PRESENCE: PlayerPresenceInfo = {
  status: 'offline',
  activityLabel: 'Offline',
  updatedAt: 0,
};

function getFriendshipBetween(db: AccountDatabaseShape, userA: string, userB: string): StoredFriendship | undefined {
  const social = ensureSocialShape(db);
  return social.friendships.find((f) => f.users.includes(userA) && f.users.includes(userB));
}

function getFriendIdsFromDb(db: AccountDatabaseShape, userId: string): string[] {
  const social = ensureSocialShape(db);
  const out: string[] = [];
  for (const f of social.friendships) {
    if (f.users[0] === userId) out.push(f.users[1]);
    else if (f.users[1] === userId) out.push(f.users[0]);
  }
  return out;
}

function computeRelationStatus(
  db: AccountDatabaseShape,
  viewerUserId: string,
  targetAccount: StoredAccount
): { status: FriendshipRelationStatus; pendingRequestId?: string } {
  if (viewerUserId === targetAccount.id) {
    return { status: 'self' };
  }
  const viewerAccount = db.accounts[viewerUserId];
  if (viewerAccount?.blockedUsers?.some((b) => b.userId === targetAccount.id)) {
    return { status: 'blocked_by_me' };
  }
  if (targetAccount.blockedUsers?.some((b) => b.userId === viewerUserId)) {
    return { status: 'blocked_me' };
  }
  if (getFriendshipBetween(db, viewerUserId, targetAccount.id)) {
    return { status: 'friends' };
  }
  const social = ensureSocialShape(db);
  const incoming = social.friendRequests.find(
    (r) => r.status === 'pending' && r.fromUserId === targetAccount.id && r.toUserId === viewerUserId
  );
  if (incoming) {
    return { status: 'incoming_pending', pendingRequestId: incoming.id };
  }
  const outgoing = social.friendRequests.find(
    (r) => r.status === 'pending' && r.fromUserId === viewerUserId && r.toUserId === targetAccount.id
  );
  if (outgoing) {
    return { status: 'outgoing_pending', pendingRequestId: outgoing.id };
  }
  return { status: 'none' };
}

export function buildPublicPlayerProfile(
  db: AccountDatabaseShape,
  viewerUserId: string,
  targetAccount: StoredAccount,
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
): PublicPlayerProfile {
  const rel = computeRelationStatus(db, viewerUserId, targetAccount);
  const rawSave = targetAccount.save;
  const save = rawSave ? ensureMigratedAccountSave(targetAccount) : null;
  const privacy = normalizeSocialPrivacySettings(save?.privacy);
  const isSelf = rel.status === 'self';
  const isBlocked = rel.status === 'blocked_by_me' || rel.status === 'blocked_me';
  const isPrivacyRestricted =
    isBlocked ||
    (!isSelf &&
      (privacy.profileVisibility === 'private' ||
        (privacy.profileVisibility === 'friends' && rel.status !== 'friends')));

  const matchesPlayed = save?.stats?.matchesPlayed ?? 0;
  const matchesWon = save?.stats?.matchesWon ?? 0;
  const winRate = matchesPlayed > 0 ? Math.round((matchesWon / matchesPlayed) * 100) : 0;
  const rawPresence = presenceLookup
    ? presenceLookup(targetAccount.id)
    : { ...DEFAULT_OFFLINE_PRESENCE, updatedAt: targetAccount.updatedAt };

  const visiblePresence: PlayerPresenceInfo = isBlocked
    ? { status: 'offline', activityLabel: 'Offline', updatedAt: 0 }
    : !isSelf && !privacy.showOnlineStatus
      ? { status: 'offline', activityLabel: 'Status Hidden', updatedAt: 0 }
      : rawPresence;

  // Mutual friends (excluding self & blocked users)
  let mutualFriendsCount = 0;
  const mutualFriendsPreview: Array<{ userId: string; displayName: string; avatar: PonyAvatar | null }> = [];
  if (!isSelf && !isBlocked) {
    const viewerFriends = new Set(getFriendIdsFromDb(db, viewerUserId));
    const targetFriends = getFriendIdsFromDb(db, targetAccount.id);
    for (const fid of targetFriends) {
      if (fid === viewerUserId || fid === targetAccount.id) continue;
      if (!viewerFriends.has(fid)) continue;
      const mAcc = db.accounts[fid];
      if (!mAcc) continue;
      mutualFriendsCount += 1;
      if (mutualFriendsPreview.length < 3) {
        mutualFriendsPreview.push({
          userId: mAcc.id,
          displayName: mAcc.displayName,
          avatar: mAcc.save?.avatar ? { ...mAcc.save.avatar, name: mAcc.displayName } : null,
        });
      }
    }
  }

  const customization = save
    ? normalizeProfileCustomization(save.profileCustomization, save)
    : { ...DEFAULT_PROFILE_CUSTOMIZATION };
  const titleLabel = getProfileTitleSpec(customization.titleId).label;

  if (isPrivacyRestricted) {
    return {
      userId: targetAccount.id,
      displayName: targetAccount.displayName,
      publicTag: derivePublicTag(targetAccount),
      avatar: save?.avatar ? { ...save.avatar, name: targetAccount.displayName } : null,
      level: save?.level ?? 1,
      titleLabel: isBlocked ? undefined : titleLabel,
      customization: isBlocked
        ? undefined
        : {
            ...DEFAULT_PROFILE_CUSTOMIZATION,
            bannerId: customization.bannerId,
            frameId: customization.frameId,
            titleId: customization.titleId,
            bannerPattern: customization.bannerPattern,
            bannerEffect: customization.bannerEffect,
            titlePlacement: customization.titlePlacement,
            avatarPosition: customization.avatarPosition,
          },
      privacyRestricted: true,
      canReceiveFriendRequests: !isBlocked && privacy.allowFriendRequests !== 'none',
      mutualFriendsCount,
      mutualFriendsPreview,
      stats: {
        matchesPlayed: 0,
        matchesWon: 0,
        winRate: 0,
        elo: 1000,
        activeCompanionId: null,
      },
      presence: visiblePresence,
      friendshipStatus: rel.status,
      pendingRequestId: rel.pendingRequestId,
      createdAt: targetAccount.createdAt,
    };
  }

  // Full allowed profile details (never leak private identifiers/email/settings)
  const level = save?.level ?? 1;
  const totalCatalogSize = Math.max(1, cardDB.getAllCards().length || 1022);
  const collectionMap = save?.collection ?? {};
  const uniqueCardsCollected = Object.keys(collectionMap).length;
  const totalCardsCollected = Object.values(collectionMap).reduce((sum, n) => sum + (n || 0), 0);
  const collectionCompletionPct = Math.min(100, Math.round((uniqueCardsCollected / totalCatalogSize) * 100));

  const unlockedAchIds = save?.unlockedAchievements ?? [];
  const achDates = save?.achievementUnlockedAt ?? {};
  const unlockedAchievements: PublicAchievementSummary[] = [];
  for (const achId of unlockedAchIds) {
    const def = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!def) continue;
    unlockedAchievements.push({
      id: def.id,
      title: def.title,
      description: def.description,
      unlockedAt: achDates[def.id] ?? save?.updatedAt ?? targetAccount.updatedAt,
    });
  }

  const featuredAchievements = customization.featuredAchievementIds
    .map((fid) => unlockedAchievements.find((a) => a.id === fid))
    .filter((x): x is PublicAchievementSummary => Boolean(x));

  const featuredCards: PublicCardShowcaseItem[] = [];
  for (const cid of customization.featuredCardIds) {
    if ((collectionMap[cid] ?? 0) <= 0) continue;
    const card = cardDB.getCardById(cid);
    if (!card) continue;
    featuredCards.push({
      id: card.id,
      name: card.name,
      cardNumber: card.cardNumber,
      rarity: card.rarity,
      setCode: card.setCode,
      cardType: card.subtype,
    });
  }

  const deckObj = customization.featuredDeckId
    ? save?.decks.find((d) => d.id === customization.featuredDeckId)
    : save?.decks.find((d) => d.id === save.activeDeckId) ?? save?.decks[0];

  const featuredDeck = deckObj
    ? {
        id: deckObj.id,
        name: deckObj.name,
        mainCharacterId: deckObj.mainCharacterId,
        mainDeckCount: deckObj.mainDeckIds.length,
        sleeveId: deckObj.sleeveId ?? save?.activeSleeveId,
      }
    : null;

  const av = save?.avatar;
  const equippedCosmetics = av
    ? {
        accessoryLabel: getCosmeticSpec('accessory', av.accessory)?.label ?? 'None',
        outfitLabel: getCosmeticSpec('outfit', av.outfit)?.label ?? 'None',
        capeLabel: getCosmeticSpec('cape', av.cape ?? 'none')?.label ?? 'None',
        neckwearLabel: getCosmeticSpec('neckwear', av.neckwear ?? 'none')?.label ?? 'None',
        ornamentLabel: getCosmeticSpec('ornament', av.ornament ?? 'none')?.label ?? 'None',
        maneLabel: av.mane && av.mane !== 'none' ? getCosmeticSpec('mane', av.mane)?.label ?? 'None' : 'None',
        tailLabel: av.tail && av.tail !== 'none' ? getCosmeticSpec('tail', av.tail)?.label ?? 'None' : 'None',
        skinLabel: getSkinSpec(av.skin ?? 'classic')?.label ?? 'Classic Natural Coat',
        sleeveName: getSleeveSpec(save?.activeSleeveId).name,
      }
    : undefined;

  const compStats = getPlayerCompetitiveStats(targetAccount.id, targetAccount.displayName);
  const resolvedElo = eloLookup ? eloLookup(targetAccount.id) : compStats.currentElo;

  return {
    userId: targetAccount.id,
    displayName: targetAccount.displayName,
    publicTag: derivePublicTag(targetAccount),
    avatar: save?.avatar ? { ...save.avatar, name: targetAccount.displayName } : null,
    level,
    xp: save?.xp ?? 0,
    xpNext: xpForNextLevel(level),
    titleLabel,
    customization,
    privacyRestricted: false,
    canReceiveFriendRequests: privacy.allowFriendRequests !== 'none',
    mutualFriendsCount,
    mutualFriendsPreview,
    stats: {
      matchesPlayed,
      matchesWon,
      winRate,
      elo: resolvedElo,
      activeCompanionId: save?.activeCompanionId ?? null,
      uniqueCardsCollected,
      totalCardsCollected,
      collectionCompletionPct,
      completedQuestsCount: save?.completedQuests?.length ?? 0,
      unlockedAchievementsCount: unlockedAchievements.length,
      unlockedCosmeticsCount: save?.unlockedCosmetics?.length ?? 0,
    },
    competitive: {
      currentElo: compStats.currentElo,
      peakElo: compStats.peakElo,
      rankTierName: compStats.rankTier.name,
      rankTierColorHex: compStats.rankTier.colorHex,
      peakRankTierName: compStats.peakRankTier.name,
      seasonName: compStats.seasonName,
      seasonWins: compStats.seasonWins,
      seasonLosses: compStats.seasonLosses,
      mpMatches: compStats.totalMpMatches,
      mpWins: compStats.mpWins,
      mpLosses: compStats.mpLosses,
      mpDraws: compStats.mpDraws,
      mpWinRate: compStats.winRate,
      currentWinStreak: compStats.currentWinStreak,
      currentLossStreak: compStats.currentLossStreak,
      bestWinStreak: compStats.bestWinStreak,
      favouriteDeckName: compStats.favouriteDeckName,
      favouriteCardId: compStats.favouriteCardId,
      favouriteCardName: compStats.favouriteCardName,
      tournamentsEntered: compStats.tournamentsEntered,
      tournamentsWon: compStats.tournamentsWon,
      recentMatches: compStats.recentMatches.slice(0, 8).map((m) => {
        const myIdx = m.players[0].userId === targetAccount.id ? 0 : 1;
        const oppIdx = myIdx === 0 ? 1 : 0;
        const meSnap = m.players[myIdx];
        const oppSnap = m.players[oppIdx];
        return {
          matchId: m.matchId,
          mode: m.mode,
          won: m.winnerSeat === null ? null : m.winnerSeat === myIdx,
          opponentName: oppSnap.displayName,
          eloDelta: meSnap.eloDelta,
          durationSec: m.durationSec,
          endedAt: m.endedAt,
          deckName: meSnap.deckName,
        };
      }),
    },
    unlockedAchievements,
    featuredAchievements,
    featuredCards,
    featuredDeck,
    equippedCosmetics,
    presence: visiblePresence,
    friendshipStatus: rel.status,
    pendingRequestId: rel.pendingRequestId,
    createdAt: targetAccount.createdAt,
    ...(isSelf ? { privacy } : {}),
  };
}

export function getPublicProfileForUsers(
  viewerUserId: string,
  targetUserId: string,
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
): PublicPlayerProfile | null {
  const db = ensureLoaded();
  const target = db.accounts[targetUserId];
  if (!target) return null;
  return buildPublicPlayerProfile(db, viewerUserId, target, presenceLookup, eloLookup);
}

export function getAccountPublicAvatar(userId: string): Partial<PonyAvatar> | null {
  const db = ensureLoaded();
  const acc = db.accounts[userId];
  return extractPublicAvatarSnapshot(acc?.save?.avatar);
}

export function areUsersFriends(userA: string, userB: string): boolean {
  const db = ensureLoaded();
  if (isUserBlockedByAccount(userA, userB) || isUserBlockedByAccount(userB, userA)) return false;
  return Boolean(getFriendshipBetween(db, userA, userB));
}

export function getFriendUserIds(userId: string): string[] {
  const db = ensureLoaded();
  return getFriendIdsFromDb(db, userId);
}

export function updateAccountProfileByToken(
  token: string | null | undefined,
  params: {
    displayName?: string;
    avatar?: PonyAvatar | null;
    customization?: Partial<ProfileCustomization> | null;
    privacy?: Partial<SocialPrivacySettings> | null;
  }
): { ok: true; user: PublicAccountUser; save: PlayerSaveState | null } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const account = resolveAccountFromToken(db, token);
  if (!account) {
    return { ok: false, status: 401, error: 'Sign in required to update your profile.' };
  }

  let nextName = account.displayName;
  if (typeof params.displayName === 'string') {
    const cleaned = params.displayName.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2 || cleaned.length > 36) {
      return { ok: false, status: 400, error: 'Display name must be 2–36 characters.' };
    }
    nextName = cleaned;
  }

  // Ensure account has a baseline save before validating profile cosmetics/achievements/cards
  let currentSave = ensureMigratedAccountSave(account);

  // Authoritatively verify customization ownership if customization payload is supplied
  if (params.customization && typeof params.customization === 'object') {
    const c = params.customization;
    const checks: Array<{ key: keyof ProfileCustomization; val: unknown; label: string }> = [
      { key: 'bannerId', val: c.bannerId, label: 'banner background' },
      { key: 'frameId', val: c.frameId, label: 'profile frame' },
      { key: 'titleId', val: c.titleId, label: 'title' },
      { key: 'bannerEffect', val: c.bannerEffect, label: 'banner effect' },
      { key: 'bannerPattern', val: c.bannerPattern, label: 'banner pattern' },
    ];
    for (const chk of checks) {
      if (typeof chk.val === 'string') {
        const spec = getProfileCosmeticById(chk.val);
        if (!spec || !isProfileCosmeticUnlocked(chk.val, currentSave)) {
          return {
            ok: false,
            status: 403,
            error: `You have not unlocked that ${chk.label} yet.`,
          };
        }
      }
    }
    if (Array.isArray(c.featuredAchievementIds)) {
      for (const achId of c.featuredAchievementIds) {
        if (typeof achId !== 'string' || !currentSave.unlockedAchievements.includes(achId)) {
          return {
            ok: false,
            status: 403,
            error: 'Cannot feature an achievement you have not earned yet.',
          };
        }
      }
    }
    if (Array.isArray(c.featuredCardIds)) {
      for (const cid of c.featuredCardIds) {
        if (typeof cid !== 'string' || (currentSave.collection[cid] ?? 0) <= 0) {
          return {
            ok: false,
            status: 403,
            error: 'Cannot showcase a card you do not own.',
          };
        }
      }
    }
    if (typeof c.featuredDeckId === 'string' && c.featuredDeckId.length > 0) {
      if (!currentSave.decks.some((d) => d.id === c.featuredDeckId)) {
        return { ok: false, status: 404, error: 'Selected featured deck was not found.' };
      }
    }
  }

  const now = Date.now();
  account.displayName = nextName;
  account.updatedAt = now;

  const baseAvatar = params.avatar && typeof params.avatar === 'object' ? params.avatar : currentSave.avatar;
  const mergedCustomization = params.customization
    ? normalizeProfileCustomization(
        {
          ...(currentSave.profileCustomization ?? DEFAULT_PROFILE_CUSTOMIZATION),
          ...params.customization,
        },
        currentSave
      )
    : normalizeProfileCustomization(currentSave.profileCustomization, currentSave);
  const mergedPrivacy = params.privacy
    ? normalizeSocialPrivacySettings({
        ...(currentSave.privacy ?? DEFAULT_SOCIAL_PRIVACY),
        ...params.privacy,
      })
    : normalizeSocialPrivacySettings(currentSave.privacy);

  currentSave = {
    ...currentSave,
    avatar: {
      ...baseAvatar,
      name: nextName,
    },
    profileCustomization: mergedCustomization,
    privacy: mergedPrivacy,
    updatedAt: now,
  };
  account.save = currentSave;

  persistToDisk(db);
  return {
    ok: true,
    user: toPublicUser(account),
    save: ensureMigratedAccountSave(account),
  };
}

export function searchPlayersByToken(
  token: string | null | undefined,
  rawQuery: string,
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
): { ok: true; players: PublicPlayerProfile[] } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const viewer = resolveAccountFromToken(db, token);
  if (!viewer) {
    return { ok: false, status: 401, error: 'Sign in required to search players.' };
  }

  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) {
    return { ok: false, status: 400, error: 'Enter at least 2 characters to search players.' };
  }

  const normalizedTagQuery = q.startsWith('@') || q.startsWith('#') ? q.slice(1) : q;
  const matches: Array<{ score: number; profile: PublicPlayerProfile }> = [];

  for (const acc of Object.values(db.accounts)) {
    if (acc.id === viewer.id) continue;
    // Never reveal users who blocked the viewer in general search
    if (acc.blockedUsers?.some((b) => b.userId === viewer.id)) continue;

    const idLower = acc.id.toLowerCase();
    const idShortLower = acc.id.slice(-8).toLowerCase();
    const identLower = acc.identifier.toLowerCase();
    const nameLower = acc.displayName.toLowerCase();
    const isEmailAccount = identLower.includes('@');

    let score = 0;
    if (idLower === q || idShortLower === normalizedTagQuery) {
      score = 100;
    } else if (identLower === q) {
      // Allow exact match by email/username on server without ever returning email
      score = 95;
    } else if (nameLower === q) {
      score = 90;
    } else if (!isEmailAccount && identLower.includes(normalizedTagQuery)) {
      score = identLower.startsWith(normalizedTagQuery) ? 80 : 60;
    } else if (nameLower.includes(q)) {
      score = nameLower.startsWith(q) ? 75 : 50;
    } else if (idLower.includes(normalizedTagQuery) && normalizedTagQuery.length >= 4) {
      score = 40;
    }

    if (score > 0) {
      matches.push({
        score,
        profile: buildPublicPlayerProfile(db, viewer.id, acc, presenceLookup, eloLookup),
      });
    }
  }

  matches.sort((a, b) => b.score - a.score || a.profile.displayName.localeCompare(b.profile.displayName));
  return { ok: true, players: matches.slice(0, 15).map((m) => m.profile) };
}

export function getPublicProfileByToken(
  token: string | null | undefined,
  targetUserId: string,
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
): { ok: true; profile: PublicPlayerProfile } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const viewer = resolveAccountFromToken(db, token);
  if (!viewer) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const target = db.accounts[targetUserId.trim()];
  if (!target) {
    return { ok: false, status: 404, error: 'Player profile not found.' };
  }
  return {
    ok: true,
    profile: buildPublicPlayerProfile(db, viewer.id, target, presenceLookup, eloLookup),
  };
}

export function getSocialSnapshotByToken(
  token: string | null | undefined,
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
):
  | {
      ok: true;
      viewerUserId: string;
      friends: FriendEntry[];
      incomingRequests: FriendRequestEntry[];
      outgoingRequests: FriendRequestEntry[];
      blockedUsers: BlockedChatUser[];
      notifications: SocialNotification[];
      unreadNotificationsCount: number;
      privacy: SocialPrivacySettings;
    }
  | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const viewer = resolveAccountFromToken(db, token);
  if (!viewer) {
    return { ok: false, status: 401, error: 'Sign in required to view friends.' };
  }
  const social = ensureSocialShape(db);

  const presenceOrder = (status: PlayerPresenceInfo['status']) =>
    status === 'online'
      ? 0
      : status === 'in_lobby'
        ? 1
        : status === 'searching_match'
          ? 2
          : status === 'in_match'
            ? 3
            : status === 'spectating'
              ? 4
              : status === 'away'
                ? 5
                : 6;

  const favoriteSet = new Set(viewer.favoriteFriendIds ?? []);
  const friends: FriendEntry[] = [];
  for (const f of social.friendships) {
    const otherId = f.users[0] === viewer.id ? f.users[1] : f.users[1] === viewer.id ? f.users[0] : null;
    if (!otherId) continue;
    const otherAcc = db.accounts[otherId];
    if (!otherAcc) continue;
    friends.push({
      friendshipId: f.id,
      since: f.createdAt,
      isFavorite: favoriteSet.has(otherId),
      profile: buildPublicPlayerProfile(db, viewer.id, otherAcc, presenceLookup, eloLookup),
    });
  }

  friends.sort(
    (a, b) =>
      Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)) ||
      presenceOrder(a.profile.presence.status) - presenceOrder(b.profile.presence.status) ||
      a.profile.displayName.localeCompare(b.profile.displayName)
  );

  const incomingRequests: FriendRequestEntry[] = [];
  const outgoingRequests: FriendRequestEntry[] = [];
  for (const req of social.friendRequests) {
    if (req.status !== 'pending') continue;
    if (req.toUserId === viewer.id) {
      const fromAcc = db.accounts[req.fromUserId];
      if (!fromAcc) continue;
      incomingRequests.push({
        id: req.id,
        fromUserId: req.fromUserId,
        toUserId: req.toUserId,
        status: req.status,
        createdAt: req.createdAt,
        profile: buildPublicPlayerProfile(db, viewer.id, fromAcc, presenceLookup, eloLookup),
      });
    } else if (req.fromUserId === viewer.id) {
      const toAcc = db.accounts[req.toUserId];
      if (!toAcc) continue;
      outgoingRequests.push({
        id: req.id,
        fromUserId: req.fromUserId,
        toUserId: req.toUserId,
        status: req.status,
        createdAt: req.createdAt,
        profile: buildPublicPlayerProfile(db, viewer.id, toAcc, presenceLookup, eloLookup),
      });
    }
  }

  const blockedIds = new Set((viewer.blockedUsers ?? []).map((b) => b.userId));
  const notifications = (viewer.notifications ?? []).filter((n) => !n.userId || !blockedIds.has(n.userId));
  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;
  const privacy = normalizeSocialPrivacySettings(viewer.save?.privacy);

  return {
    ok: true,
    viewerUserId: viewer.id,
    friends,
    incomingRequests,
    outgoingRequests,
    blockedUsers: [...(viewer.blockedUsers ?? [])],
    notifications,
    unreadNotificationsCount,
    privacy,
  };
}

export function sendFriendRequestByToken(
  token: string | null | undefined,
  targetUserId: string,
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
):
  | {
      ok: true;
      autoAccepted: boolean;
      requestId: string;
      toUserId: string;
      fromUserId: string;
      fromDisplayName: string;
      toDisplayName: string;
      fromProfileForTarget: PublicPlayerProfile;
      toProfileForSender: PublicPlayerProfile;
      targetNotification: SocialNotification;
      senderNotification?: SocialNotification;
    }
  | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const sender = resolveAccountFromToken(db, token);
  if (!sender) {
    return { ok: false, status: 401, error: 'Sign in required to send friend requests.' };
  }
  const cleanTargetId = targetUserId.trim();
  if (!cleanTargetId) {
    return { ok: false, status: 400, error: 'Specify a player to add.' };
  }
  if (cleanTargetId === sender.id) {
    return { ok: false, status: 400, error: 'You cannot send a friend request to yourself.' };
  }
  const target = db.accounts[cleanTargetId];
  if (!target) {
    return { ok: false, status: 404, error: 'Player account not found.' };
  }
  if (
    sender.blockedUsers?.some((b) => b.userId === target.id) ||
    target.blockedUsers?.some((b) => b.userId === sender.id)
  ) {
    return { ok: false, status: 403, error: 'Cannot send a friend request because one of you has blocked the other.' };
  }
  if (getFriendshipBetween(db, sender.id, target.id)) {
    return { ok: false, status: 409, error: `You are already friends with ${target.displayName}.` };
  }

  const targetPrivacy = normalizeSocialPrivacySettings(target.save?.privacy);
  if (targetPrivacy.allowFriendRequests === 'none') {
    return { ok: false, status: 403, error: `${target.displayName} is not accepting friend requests right now.` };
  }

  const social = ensureSocialShape(db);
  const existingOutgoing = social.friendRequests.find(
    (r) => r.status === 'pending' && r.fromUserId === sender.id && r.toUserId === target.id
  );
  if (existingOutgoing) {
    return { ok: false, status: 409, error: `Friend request to ${target.displayName} is already pending.` };
  }

  // If the target already sent sender a pending request, accept it automatically!
  const reverseIncoming = social.friendRequests.find(
    (r) => r.status === 'pending' && r.fromUserId === target.id && r.toUserId === sender.id
  );
  const now = Date.now();
  if (reverseIncoming) {
    reverseIncoming.status = 'accepted';
    reverseIncoming.respondedAt = now;
    social.friendships.push({
      id: `fr_${crypto.randomUUID()}`,
      users: [sender.id, target.id],
      createdAt: now,
    });
    const targetNotification = appendNotificationToAccount(target, {
      kind: 'friend_accepted',
      title: 'Friend Request Accepted',
      message: `${sender.displayName} is now your friend!`,
      dedupKey: `fracc:${reverseIncoming.id}:${target.id}`,
      userId: sender.id,
      requestId: reverseIncoming.id,
      avatar: sender.save?.avatar ? { ...sender.save.avatar, name: sender.displayName } : null,
    });
    const senderNotification = appendNotificationToAccount(sender, {
      kind: 'friend_accepted',
      title: 'New Friend Added',
      message: `${target.displayName} is now your friend!`,
      dedupKey: `fracc:${reverseIncoming.id}:${sender.id}`,
      userId: target.id,
      requestId: reverseIncoming.id,
      avatar: target.save?.avatar ? { ...target.save.avatar, name: target.displayName } : null,
    });
    persistToDisk(db);
    return {
      ok: true,
      autoAccepted: true,
      requestId: reverseIncoming.id,
      toUserId: target.id,
      fromUserId: sender.id,
      fromDisplayName: sender.displayName,
      toDisplayName: target.displayName,
      fromProfileForTarget: buildPublicPlayerProfile(db, target.id, sender, presenceLookup, eloLookup),
      toProfileForSender: buildPublicPlayerProfile(db, sender.id, target, presenceLookup, eloLookup),
      targetNotification,
      senderNotification,
    };
  }

  const request: StoredFriendRequest = {
    id: `frq_${crypto.randomUUID()}`,
    fromUserId: sender.id,
    toUserId: target.id,
    status: 'pending',
    createdAt: now,
  };
  social.friendRequests.push(request);
  const targetNotification = appendNotificationToAccount(target, {
    kind: 'friend_request',
    title: 'New Friend Request',
    message: `${sender.displayName} wants to add you as a friend.`,
    dedupKey: `frq:${request.id}`,
    userId: sender.id,
    requestId: request.id,
    avatar: sender.save?.avatar ? { ...sender.save.avatar, name: sender.displayName } : null,
  });
  persistToDisk(db);

  return {
    ok: true,
    autoAccepted: false,
    requestId: request.id,
    toUserId: target.id,
    fromUserId: sender.id,
    fromDisplayName: sender.displayName,
    toDisplayName: target.displayName,
    fromProfileForTarget: buildPublicPlayerProfile(db, target.id, sender, presenceLookup, eloLookup),
    toProfileForSender: buildPublicPlayerProfile(db, sender.id, target, presenceLookup, eloLookup),
    targetNotification,
  };
}

export function respondFriendRequestByToken(
  token: string | null | undefined,
  requestId: string,
  action: 'accept' | 'decline' | 'cancel',
  presenceLookup?: PresenceLookupFn,
  eloLookup?: EloLookupFn
):
  | {
      ok: true;
      action: 'accept' | 'decline' | 'cancel';
      requestId: string;
      fromUserId: string;
      toUserId: string;
      actorDisplayName: string;
      otherUserId: string;
      senderNotification?: SocialNotification;
    }
  | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const actor = resolveAccountFromToken(db, token);
  if (!actor) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const social = ensureSocialShape(db);
  const req = social.friendRequests.find((r) => r.id === requestId.trim());
  if (!req || req.status !== 'pending') {
    return { ok: false, status: 404, error: 'Friend request is no longer active.' };
  }

  const markRequestNotifRead = (targetAcc: StoredAccount | undefined) => {
    if (!targetAcc || !Array.isArray(targetAcc.notifications)) return;
    targetAcc.notifications = targetAcc.notifications.map((n) =>
      n.dedupKey === `frq:${req.id}` ? { ...n, read: true } : n
    );
  };

  if (action === 'cancel') {
    if (req.fromUserId !== actor.id) {
      return { ok: false, status: 403, error: 'Only the sender can cancel a pending friend request.' };
    }
    req.status = 'cancelled';
    req.respondedAt = Date.now();
    const targetAcc = db.accounts[req.toUserId];
    if (targetAcc && Array.isArray(targetAcc.notifications)) {
      targetAcc.notifications = targetAcc.notifications.filter((n) => n.dedupKey !== `frq:${req.id}`);
    }
    persistToDisk(db);
    return {
      ok: true,
      action,
      requestId: req.id,
      fromUserId: req.fromUserId,
      toUserId: req.toUserId,
      actorDisplayName: actor.displayName,
      otherUserId: req.toUserId,
    };
  }

  if (req.toUserId !== actor.id) {
    return { ok: false, status: 403, error: 'Only the recipient can accept or decline this friend request.' };
  }

  const sender = db.accounts[req.fromUserId];
  if (!sender) {
    req.status = 'cancelled';
    req.respondedAt = Date.now();
    markRequestNotifRead(actor);
    persistToDisk(db);
    return { ok: false, status: 404, error: 'Sender account no longer exists.' };
  }

  if (action === 'decline') {
    req.status = 'declined';
    req.respondedAt = Date.now();
    markRequestNotifRead(actor);
    persistToDisk(db);
    return {
      ok: true,
      action,
      requestId: req.id,
      fromUserId: req.fromUserId,
      toUserId: req.toUserId,
      actorDisplayName: actor.displayName,
      otherUserId: req.fromUserId,
    };
  }

  if (
    actor.blockedUsers?.some((b) => b.userId === sender.id) ||
    sender.blockedUsers?.some((b) => b.userId === actor.id)
  ) {
    return { ok: false, status: 403, error: 'Cannot accept request because a player is blocked.' };
  }

  const now = Date.now();
  req.status = 'accepted';
  req.respondedAt = now;
  markRequestNotifRead(actor);
  if (!getFriendshipBetween(db, req.fromUserId, req.toUserId)) {
    social.friendships.push({
      id: `fr_${crypto.randomUUID()}`,
      users: [req.fromUserId, req.toUserId],
      createdAt: now,
    });
  }
  const senderNotification = appendNotificationToAccount(sender, {
    kind: 'friend_accepted',
    title: 'Friend Request Accepted',
    message: `${actor.displayName} accepted your friend request!`,
    dedupKey: `fracc:${req.id}`,
    userId: actor.id,
    requestId: req.id,
    avatar: actor.save?.avatar ? { ...actor.save.avatar, name: actor.displayName } : null,
  });
  persistToDisk(db);
  void presenceLookup;
  void eloLookup;

  return {
    ok: true,
    action,
    requestId: req.id,
    fromUserId: req.fromUserId,
    toUserId: req.toUserId,
    actorDisplayName: actor.displayName,
    otherUserId: req.fromUserId,
    senderNotification,
  };
}

export function removeFriendByToken(
  token: string | null | undefined,
  targetUserId: string
): { ok: true; removedUserId: string } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const viewer = resolveAccountFromToken(db, token);
  if (!viewer) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const cleanId = targetUserId.trim();
  const social = ensureSocialShape(db);
  const before = social.friendships.length;
  db.friendships = social.friendships.filter(
    (f) => !(f.users.includes(viewer.id) && f.users.includes(cleanId))
  );
  if (db.friendships.length === before) {
    return { ok: false, status: 404, error: 'Friend relationship not found.' };
  }
  persistToDisk(db);
  return { ok: true, removedUserId: cleanId };
}

export function getAccountSaveByUserId(userId: string | null | undefined): PlayerSaveState | null {
  if (!userId) return null;
  const db = ensureLoaded();
  const acc = db.accounts[userId];
  if (!acc || !acc.save) return null;
  return ensureMigratedAccountSave(acc, db, getAuthoritativeNowMs());
}

export interface DevAccountSummary {
  id: string;
  identifier: string;
  displayName: string;
  activePlaymatId: string;
  ownedPlaymatIds: string[];
}

export interface DevCharacterSleeveAccountRecord {
  userId: string;
  displayName: string;
  activeSleeveId: string;
  unlockedCharacterSleeveIds: string[];
  totalUnlockedSleeves: number;
  defeatedTargetCharacters: string[];
  sleeveUnlockRecords: Record<
    string,
    {
      sleeveId: string;
      characterId?: string;
      characterName?: string;
      unlockedAt: number;
      source: string;
    }
  >;
}

export function listCharacterSleeveAccountRecordsForDev(
  characterSleeveIds: string[],
  characterNpcIds: string[]
): DevCharacterSleeveAccountRecord[] {
  const db = ensureLoaded();
  const sleeveIdSet = new Set(characterSleeveIds);
  const npcIdSet = new Set(characterNpcIds);
  const now = getAuthoritativeNowMs();

  return Object.values(db.accounts)
    .map((acc) => {
      const save = acc.save ? ensureMigratedAccountSave(acc, db, now) : null;
      const unlockedCharSleeves = (save?.unlockedSleeves ?? []).filter((sid) => sleeveIdSet.has(sid));
      const defeatedTargets = (save?.defeatedNpcIds ?? []).filter((nid) => npcIdSet.has(nid));
      const filteredRecords: DevCharacterSleeveAccountRecord['sleeveUnlockRecords'] = {};
      for (const sid of unlockedCharSleeves) {
        const rec = save?.sleeveUnlockRecords?.[sid];
        if (rec) {
          filteredRecords[sid] = {
            sleeveId: rec.sleeveId,
            characterId: rec.characterId,
            characterName: rec.characterName,
            unlockedAt: rec.unlockedAt,
            source: rec.source,
          };
        }
      }
      return {
        userId: acc.id,
        displayName: acc.displayName,
        activeSleeveId: save?.activeSleeveId ?? 'Harmony Velvet Sleeve',
        unlockedCharacterSleeveIds: Array.from(new Set(unlockedCharSleeves)),
        totalUnlockedSleeves: save?.unlockedSleeves?.length ?? 1,
        defeatedTargetCharacters: Array.from(new Set(defeatedTargets)),
        sleeveUnlockRecords: filteredRecords,
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export function listAccountsSummaryForDev(allPlaymatIds: string[]): DevAccountSummary[] {
  const db = ensureLoaded();
  const idSet = new Set(allPlaymatIds);
  const now = getAuthoritativeNowMs();
  return Object.values(db.accounts)
    .map((acc) => {
      const save = acc.save ? ensureMigratedAccountSave(acc, db, now) : null;
      const owned = (save?.unlockedCosmetics ?? []).filter((cid) => idSet.has(cid));
      return {
        id: acc.id,
        identifier: acc.identifier,
        displayName: acc.displayName,
        activePlaymatId: save?.activePlaymatId ?? 'playmat_equestria_classic',
        ownedPlaymatIds: Array.from(new Set(owned)),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export function grantPlaymatToAccount(params: {
  targetIdentifierOrId: string;
  playmatId: string;
  playmatName: string;
  actorLabel?: string;
}):
  | {
      ok: true;
      alreadyOwned: boolean;
      userId: string;
      identifier: string;
      displayName: string;
      playmatId: string;
      playmatName: string;
    }
  | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const rawTarget = params.targetIdentifierOrId.trim();
  const normalizedTarget = normalizeIdentifier(rawTarget);
  if (!rawTarget) {
    return { ok: false, status: 400, error: 'Provide a player username/identifier or account ID.' };
  }

  const account =
    db.accounts[rawTarget] ??
    Object.values(db.accounts).find(
      (a) => a.identifier === normalizedTarget || a.displayName.toLowerCase() === normalizedTarget
    );
  if (!account) {
    return { ok: false, status: 404, error: `Player account "${rawTarget}" not found.` };
  }

  const now = getAuthoritativeNowMs();
  const baseSave = account.save
    ? ensureMigratedAccountSave(account, db, now)
    : (() => {
        const fresh = createInitialSaveState('starter-twilight');
        return {
          ...fresh,
          avatar: { ...fresh.avatar, name: account.displayName },
        };
      })();

  const existingCosmetics = Array.isArray(baseSave.unlockedCosmetics) ? baseSave.unlockedCosmetics : [];
  const alreadyOwned = existingCosmetics.includes(params.playmatId);

  if (!alreadyOwned) {
    // Permanently record ownership without duplicates and NEVER auto-equip activePlaymatId
    account.save = {
      ...baseSave,
      unlockedCosmetics: Array.from(new Set([...existingCosmetics, params.playmatId])),
      updatedAt: Math.max(now, (baseSave.updatedAt ?? 0) + 1),
    };
    appendNotificationToAccount(account, {
      kind: 'system_reward',
      title: 'Battle Playmat Unlocked!',
      message: `You received the "${params.playmatName}" playmat! Visit Playmat Collection to preview and equip it.`,
      dedupKey: `playmat_grant:${params.playmatId}`,
      avatar: account.save.avatar ? { ...account.save.avatar, name: account.displayName } : null,
    });
    persistToDisk(db);
  }

  return {
    ok: true,
    alreadyOwned,
    userId: account.id,
    identifier: account.identifier,
    displayName: account.displayName,
    playmatId: params.playmatId,
    playmatName: params.playmatName,
  };
}

export function toggleFavoriteFriendByToken(
  token: string | null | undefined,
  targetUserId: string
): { ok: true; targetUserId: string; isFavorite: boolean } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const viewer = resolveAccountFromToken(db, token);
  if (!viewer) {
    return { ok: false, status: 401, error: 'Sign in required.' };
  }
  const cleanId = targetUserId.trim();
  if (!cleanId || !getFriendshipBetween(db, viewer.id, cleanId)) {
    return { ok: false, status: 404, error: 'You can only favourite players who are on your friends list.' };
  }
  const cur = new Set(viewer.favoriteFriendIds ?? []);
  let isFavorite: boolean;
  if (cur.has(cleanId)) {
    cur.delete(cleanId);
    isFavorite = false;
  } else {
    cur.add(cleanId);
    isFavorite = true;
  }
  viewer.favoriteFriendIds = Array.from(cur);
  viewer.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, targetUserId: cleanId, isFavorite };
}

export function grantMultiplayerAchievementsToAccount(params: {
  userId: string;
  achievementIds: string[];
  bonusBits?: number;
  bonusOnlineWinsIncrement?: number;
  bonusTournamentWinIncrement?: number;
}): {
  unlockedAchievements: Array<{ id: string; title: string; rewardBits: number }>;
  unlockedCosmetics: string[];
} {
  const db = ensureLoaded();
  const account = db.accounts[params.userId];
  if (!account) {
    return { unlockedAchievements: [], unlockedCosmetics: [] };
  }
  const now = getAuthoritativeNowMs();
  const baseSave = ensureMigratedAccountSave(account, db, now);
  let nextSave: PlayerSaveState = structuredClone(baseSave);
  let changed = false;

  if (params.bonusOnlineWinsIncrement && params.bonusOnlineWinsIncrement > 0) {
    nextSave.stats = {
      ...nextSave.stats,
      onlineWins: (nextSave.stats.onlineWins ?? 0) + params.bonusOnlineWinsIncrement,
    };
    changed = true;
  }
  if (params.bonusTournamentWinIncrement && params.bonusTournamentWinIncrement > 0) {
    nextSave.stats = {
      ...nextSave.stats,
      tournamentsWon: (nextSave.stats.tournamentsWon ?? 0) + params.bonusTournamentWinIncrement,
    };
    changed = true;
  }
  if (params.bonusBits && params.bonusBits > 0) {
    nextSave.bits = (nextSave.bits ?? 0) + params.bonusBits;
    changed = true;
  }

  const unlockedAchievements: Array<{ id: string; title: string; rewardBits: number }> = [];
  const unlockedCosmetics: string[] = [];
  const achDates = { ...(nextSave.achievementUnlockedAt ?? {}) };

  for (const achId of params.achievementIds) {
    if (nextSave.unlockedAchievements.includes(achId)) continue;
    const def = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!def) continue;
    nextSave.unlockedAchievements = [...nextSave.unlockedAchievements, def.id];
    achDates[def.id] = now;
    nextSave.bits = (nextSave.bits ?? 0) + (def.rewardBits ?? 0);
    unlockedAchievements.push({ id: def.id, title: def.title, rewardBits: def.rewardBits ?? 0 });

    if (def.linkedTitleId && !nextSave.unlockedCosmetics.includes(def.linkedTitleId)) {
      nextSave.unlockedCosmetics = [...nextSave.unlockedCosmetics, def.linkedTitleId];
      unlockedCosmetics.push(def.linkedTitleId);
    }

    appendNotificationToAccount(account, {
      kind: 'system_reward',
      title: `Achievement Unlocked: ${def.title}`,
      message: `${def.description} (+${def.rewardBits} Bits${def.linkedTitleId ? ' + Profile Title' : ''})`,
      dedupKey: `mp_ach:${def.id}`,
      avatar: nextSave.avatar ? { ...nextSave.avatar, name: account.displayName } : null,
    });
    changed = true;
  }

  if (changed) {
    nextSave.achievementUnlockedAt = achDates;
    const evaluated = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(nextSave).save);
    for (const cid of evaluated.newlyUnlockedCosmetics) {
      if (!unlockedCosmetics.includes(cid)) unlockedCosmetics.push(cid);
    }
    account.save = {
      ...evaluated.save,
      profileId: account.id,
      updatedAt: Math.max(now, (baseSave.updatedAt ?? 0) + 1),
    };
    account.updatedAt = now;
    persistToDisk(db);
  }

  return { unlockedAchievements, unlockedCosmetics };
}

export function getAccountsForDevMultiplayer(query?: string): Array<{
  userId: string;
  displayName: string;
  publicTag: string;
  level: number;
  elo: number;
  mpWins: number;
  mpMatches: number;
  rankTierName: string;
  createdAt: number;
}> {
  const db = ensureLoaded();
  const q = (query ?? '').trim().toLowerCase();
  const list = Object.values(db.accounts)
    .filter((acc) => {
      if (!q) return true;
      return (
        acc.displayName.toLowerCase().includes(q) ||
        acc.id.toLowerCase().includes(q) ||
        derivePublicTag(acc).toLowerCase().includes(q)
      );
    })
    .map((acc) => {
      const comp = getPlayerCompetitiveStats(acc.id, acc.displayName);
      return {
        userId: acc.id,
        displayName: acc.displayName,
        publicTag: derivePublicTag(acc),
        level: acc.save?.level ?? 1,
        elo: getPlayerElo(acc.id),
        mpWins: comp.mpWins,
        mpMatches: comp.totalMpMatches,
        rankTierName: comp.rankTier.name,
        createdAt: acc.createdAt,
      };
    })
    .sort((a, b) => b.elo - a.elo || a.displayName.localeCompare(b.displayName));
  return list.slice(0, 100);
}

export function getModerationReportsForDev(): ChatReportRecord[] {
  const db = ensureLoaded();
  return [...ensureChatShape(db).reports].reverse().slice(0, 100);
}



