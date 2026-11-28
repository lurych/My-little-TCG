import type { MatchRewardsSummary } from '../game/progressionManager';
import type { DeckList } from '../types/card';
import type {
  AuthoritativeRewardAction,
  PlayerSaveState,
  PonyAvatar,
  ProfileCustomization,
  QuestRewardRecord,
  SecretBattleOutcomeSummary,
  SocialPrivacySettings,
} from '../types/rpg';
import { fetchWithTimeout } from '../utils/networkClient';

export interface AuthUser {
  id: string;
  identifier: string;
  displayName: string;
  createdAt: number;
  authProvider?: 'local' | 'firebase';
}

const LEGACY_TOKEN_STORAGE_KEY = 'legends_of_equestria_auth_token_v1';

// Security: Keep player bearer token strictly in JavaScript memory (never localStorage).
// Persistent browser sessions across reloads are maintained by the server's HttpOnly session cookie.
let inMemoryAuthToken: string | null = null;
let authenticatedSessionActive = false;

function purgeLegacyLocalStorageToken(): void {
  if (typeof window === 'undefined') return;
  try {
    const storage = window.localStorage;
    if (!storage) return;
    if (storage.getItem(LEGACY_TOKEN_STORAGE_KEY) !== null) {
      storage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage environments (e.g., cross-origin preview iframes)
  }
}

purgeLegacyLocalStorageToken();

export function getStoredAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setStoredAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
  if (inMemoryAuthToken) {
    authenticatedSessionActive = true;
  }
  purgeLegacyLocalStorageToken();
}

export function hasAuthenticatedSession(): boolean {
  return authenticatedSessionActive || Boolean(inMemoryAuthToken);
}

export function setAuthenticatedSession(active: boolean): void {
  authenticatedSessionActive = active;
  if (!active) {
    inMemoryAuthToken = null;
    purgeLegacyLocalStorageToken();
  }
}

function authHeaders(): HeadersInit {
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

let serverClockOffsetMs = 0;
let hasAuthoritativeServerClock = false;

export function recordAuthoritativeServerTime(serverNowMs: number | undefined): void {
  if (typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) && serverNowMs > 0) {
    serverClockOffsetMs = serverNowMs - Date.now();
    hasAuthoritativeServerClock = true;
  }
}

export function getEstimatedServerNowMs(): number {
  return hasAuthoritativeServerClock ? Date.now() + serverClockOffsetMs : Date.now();
}

export function isUsingAuthoritativeServerClock(): boolean {
  return hasAuthoritativeServerClock;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user?: AuthUser;
  save?: PlayerSaveState | null;
  serverNowMs?: number;
  networkError?: boolean;
  sessionExpired?: boolean;
}

export async function fetchCurrentUser(): Promise<AuthSessionResponse> {
  const hadSession = hasAuthenticatedSession();
  try {
    const resp = await fetchWithTimeout('/api/auth/me', {
      method: 'GET',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 5_500,
    });
    if (!resp.ok) {
      if (resp.status === 401) {
        setAuthenticatedSession(false);
      }
      return {
        authenticated: false,
        networkError: resp.status >= 500,
        sessionExpired: resp.status === 401 && hadSession,
      };
    }
    const data = (await resp.json()) as AuthSessionResponse;
    recordAuthoritativeServerTime(data.serverNowMs);
    if (data.authenticated && data.user) {
      setAuthenticatedSession(true);
      return data;
    }
    setAuthenticatedSession(false);
    if (hadSession) {
      return { authenticated: false, sessionExpired: true, serverNowMs: data.serverNowMs };
    }
    return data;
  } catch {
    return { authenticated: false, networkError: true };
  }
}

export async function registerAccount(params: {
  identifier: string;
  displayName: string;
  password: string;
  initialSave?: PlayerSaveState | null;
}): Promise<{ user: AuthUser; token: string; save: PlayerSaveState | null; serverNowMs?: number }> {
  const resp = await fetchWithTimeout('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    credentials: 'include',
    timeoutMs: 12_000,
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    user?: AuthUser;
    token?: string;
    save?: PlayerSaveState | null;
    serverNowMs?: number;
    error?: string;
  };
  if (!resp.ok || !data.user || !data.token) {
    throw new Error(data.error || 'Could not create account.');
  }
  recordAuthoritativeServerTime(data.serverNowMs);
  setStoredAuthToken(data.token);
  setAuthenticatedSession(true);
  return { user: data.user, token: data.token, save: data.save ?? null, serverNowMs: data.serverNowMs };
}

export async function loginAccount(params: {
  identifier: string;
  password: string;
}): Promise<{ user: AuthUser; token: string; save: PlayerSaveState | null; serverNowMs?: number }> {
  const resp = await fetchWithTimeout('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    credentials: 'include',
    timeoutMs: 12_000,
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    user?: AuthUser;
    token?: string;
    save?: PlayerSaveState | null;
    serverNowMs?: number;
    error?: string;
  };
  if (!resp.ok || !data.user || !data.token) {
    throw new Error(data.error || 'Invalid credentials.');
  }
  recordAuthoritativeServerTime(data.serverNowMs);
  setStoredAuthToken(data.token);
  setAuthenticatedSession(true);
  return { user: data.user, token: data.token, save: data.save ?? null, serverNowMs: data.serverNowMs };
}

export async function loginWithFirebaseToken(params: {
  idToken: string;
  initialSave?: PlayerSaveState | null;
}): Promise<{ user: AuthUser; token: string; save: PlayerSaveState | null; created: boolean; serverNowMs?: number }> {
  const resp = await fetchWithTimeout('/api/auth/firebase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    credentials: 'include',
    timeoutMs: 12_000,
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    user?: AuthUser;
    token?: string;
    save?: PlayerSaveState | null;
    created?: boolean;
    serverNowMs?: number;
    error?: string;
  };
  if (!resp.ok || !data.user || !data.token) {
    throw new Error(data.error || 'Could not establish online session for your Google account.');
  }
  recordAuthoritativeServerTime(data.serverNowMs);
  setStoredAuthToken(data.token);
  setAuthenticatedSession(true);
  return {
    user: data.user,
    token: data.token,
    save: data.save ?? null,
    created: Boolean(data.created),
    serverNowMs: data.serverNowMs,
  };
}

export async function logoutAccount(): Promise<void> {
  try {
    await fetchWithTimeout('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 5_000,
    });
  } catch {
    // Still clear local session cleanly if server is temporarily unreachable
  } finally {
    setAuthenticatedSession(false);
  }
}

export async function changeAccountPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; error?: string; user?: AuthUser; sessionExpired?: boolean }> {
  try {
    const resp = await fetchWithTimeout('/api/auth/change-password', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 12_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      user?: AuthUser;
      serverNowMs?: number;
      error?: string;
    };
    if (!resp.ok || !data.ok) {
      return {
        ok: false,
        sessionExpired: resp.status === 401 && data.error?.toLowerCase().includes('session'),
        error: data.error || 'Could not update password.',
      };
    }
    recordAuthoritativeServerTime(data.serverNowMs);
    if (data.token) {
      setStoredAuthToken(data.token);
      setAuthenticatedSession(true);
    }
    return { ok: true, user: data.user };
  } catch {
    return { ok: false, error: 'Network error while updating password.' };
  }
}

export interface SyncSaveResult {
  ok: boolean;
  status?: number;
  save?: PlayerSaveState;
  serverNowMs?: number;
  conflictSave?: PlayerSaveState;
  networkError?: boolean;
  sessionExpired?: boolean;
}

export async function syncSaveToServer(
  save: PlayerSaveState,
  keepalive = false,
  forceReplace = false
): Promise<SyncSaveResult> {
  try {
    const body = JSON.stringify({ save, forceReplace });
    // Chromium silently drops keepalive fetches >= 64KB, so only use keepalive for small payloads
    const useKeepalive = keepalive && body.length < 60000;
    const resp = await fetchWithTimeout('/api/account/save', {
      method: 'PUT',
      headers: authHeaders(),
      credentials: 'include',
      keepalive: useKeepalive,
      timeoutMs: keepalive ? 4_000 : 10_000,
      silentTelemetry: keepalive,
      body,
    });
    if (resp.status === 401) {
      return { ok: false, status: 401, sessionExpired: true };
    }
    if (resp.status === 409) {
      const data = (await resp.json().catch(() => ({}))) as { serverSave?: PlayerSaveState };
      return { ok: false, status: 409, conflictSave: data.serverSave };
    }
    const data = (await resp.json().catch(() => ({}))) as { save?: PlayerSaveState; serverNowMs?: number };
    recordAuthoritativeServerTime(data.serverNowMs);
    return { ok: resp.ok, status: resp.status, save: data.save, serverNowMs: data.serverNowMs };
  } catch {
    return { ok: false, status: 0, networkError: true };
  }
}

export async function syncDailyTasksOnServer(): Promise<{
  ok: boolean;
  refreshed?: boolean;
  save?: PlayerSaveState;
  serverNowMs?: number;
  sessionExpired?: boolean;
}> {
  try {
    const resp = await fetchWithTimeout('/api/account/daily-tasks/sync', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 8_000,
    });
    if (resp.status === 401) return { ok: false, sessionExpired: true };
    if (!resp.ok) return { ok: false };
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      refreshed?: boolean;
      save?: PlayerSaveState;
      serverNowMs?: number;
    };
    recordAuthoritativeServerTime(data.serverNowMs);
    return { ok: Boolean(data.ok), refreshed: data.refreshed, save: data.save, serverNowMs: data.serverNowMs };
  } catch {
    return { ok: false };
  }
}

export interface ServerRewardActionResponse {
  ok: boolean;
  networkError?: boolean;
  sessionExpired?: boolean;
  status?: number;
  error?: string;
  applied?: boolean;
  alreadyClaimed?: boolean;
  save?: PlayerSaveState;
  serverNowMs?: number;
  notifications?: string[];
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

export async function claimRewardActionOnServer(
  action: AuthoritativeRewardAction
): Promise<ServerRewardActionResponse> {
  try {
    const resp = await fetchWithTimeout('/api/account/reward-action', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ action }),
    });
    const data = (await resp.json().catch(() => ({}))) as ServerRewardActionResponse;
    recordAuthoritativeServerTime(data.serverNowMs);
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        sessionExpired: resp.status === 401,
        error: data.error || 'Could not claim reward on server.',
      };
    }
    return data;
  } catch {
    return { ok: false, status: 0, networkError: true, error: 'Network error contacting server.' };
  }
}

export async function saveDeckToServer(
  deck: DeckList,
  setActive?: boolean
): Promise<{ ok: boolean; status?: number; sessionExpired?: boolean; decks?: DeckList[]; activeDeckId?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/account/decks', {
      method: 'POST',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ deck, setActive }),
    });
    if (resp.status === 401) return { ok: false, status: 401, sessionExpired: true };
    if (!resp.ok) return { ok: false, status: resp.status };
    const data = (await resp.json()) as { ok: boolean; decks?: DeckList[]; activeDeckId?: string };
    return data;
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function updateAccountProfileOnServer(params: {
  displayName?: string;
  avatar?: PonyAvatar;
  customization?: Partial<ProfileCustomization>;
  privacy?: Partial<SocialPrivacySettings>;
}): Promise<{ ok: boolean; status?: number; sessionExpired?: boolean; error?: string; user?: AuthUser; save?: PlayerSaveState | null }> {
  try {
    const resp = await fetchWithTimeout('/api/account/profile', {
      method: 'PATCH',
      headers: authHeaders(),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      user?: AuthUser;
      save?: PlayerSaveState | null;
    };
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        sessionExpired: resp.status === 401,
        error: data.error || 'Could not update profile.',
      };
    }
    return { ok: true, status: resp.status, user: data.user, save: data.save ?? null };
  } catch {
    return { ok: false, status: 0, error: 'Network error updating profile.' };
  }
}
