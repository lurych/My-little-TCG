/**
 * Safe, sanitized share-to-a-friend deep link utilities for Legends of Equestria.
 * Supports:
 *   - Private match invite links: /multiplayer/join/<ROOM_ID>?invite=<TOKEN>&from=<Name>
 *   - Legacy room invite links:   /?room=<CODE>&invite=<TOKEN>&from=<Name>
 *   - Game invite links:          /?invite=play&from=<Name> or /?invite=play&friend=<UserId>&from=<Name>
 *   - Live spectate links:        /?spectate=<CODE>&from=<Name>
 *
 * Security invariants:
 *   - Room passwords and auth/session tokens are NEVER placed in shareable URLs.
 *   - All incoming pathname/query/hash parameters are strictly validated and sanitized as plain text.
 *   - Automatically resolves private AI Studio preview origins (ais-dev-*) to their public
 *     Shared App origin (ais-pre-*) and detects localhost so users always get honest URL guidance.
 */

export interface ParsedShareDeepLink {
  roomCode: string | null;
  inviteToken: string | null;
  spectateRoomCode: string | null;
  inviteFrom: string | null;
  friendUserId: string | null;
  isGameInvite: boolean;
}

export interface PendingRoomInviteRecord {
  roomCode: string;
  inviteToken: string | null;
  inviteFrom: string | null;
  savedAt: number;
}

export interface ShareOriginResolution {
  currentOrigin: string;
  publicOrigin: string;
  isPrivateDevPreview: boolean;
  isLocalhost: boolean;
}

const ROOM_CODE_REGEX = /^[A-Z0-9]{4,12}$/;
const INVITE_TOKEN_REGEX = /^[A-Za-z0-9_-]{8,128}$/;
const FRIEND_USER_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const PENDING_INVITE_STORAGE_KEY = 'loe_pending_mp_invite_v1';
const PENDING_INVITE_TTL_MS = 30 * 60 * 1000;

export function sanitizeShareDisplayName(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  // Strip control chars, angle brackets, quotes, and URL scheme injection characters
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>`"'\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  if (!cleaned) return null;
  if (/^(javascript|data|vbscript):/i.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeRoomCodeParam(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase();
  return ROOM_CODE_REGEX.test(normalized) ? normalized : null;
}

export function sanitizeInviteTokenParam(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.toLowerCase() === 'play' || trimmed.toLowerCase() === 'friend') return null;
  return INVITE_TOKEN_REGEX.test(trimmed) ? trimmed : null;
}

export function sanitizeFriendUserIdParam(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return FRIEND_USER_ID_REGEX.test(trimmed) ? trimmed : null;
}

export function parseShareDeepLinksFromLocation(
  search: string,
  hash = '',
  pathname = ''
): ParsedShareDeepLink {
  const safeSearch = typeof search === 'string' ? search : '';
  const safeHash = typeof hash === 'string' ? hash.replace(/^#/, '') : '';
  const safePath = typeof pathname === 'string' ? pathname : '';
  const searchParams = new URLSearchParams(safeSearch);
  const hashParams = new URLSearchParams(safeHash.includes('=') ? safeHash : '');

  const getParam = (key: string): string | null => searchParams.get(key) ?? hashParams.get(key);

  // Support /multiplayer/join/ROOM_ID?invite=INVITE_TOKEN (and hash-routed variants)
  let pathRoomCode: string | null = null;
  const pathMatch = safePath.match(/^\/multiplayer\/join\/([A-Za-z0-9]{4,12})\/?$/i);
  if (pathMatch) {
    pathRoomCode = sanitizeRoomCodeParam(pathMatch[1]);
  }

  const roomCode = pathRoomCode ?? sanitizeRoomCodeParam(getParam('room'));
  const inviteToken = roomCode ? sanitizeInviteTokenParam(getParam('invite') ?? getParam('token')) : null;
  const spectateRoomCode = sanitizeRoomCodeParam(getParam('spectate'));
  const friendUserId = sanitizeFriendUserIdParam(getParam('friend'));
  const inviteFrom = sanitizeShareDisplayName(getParam('from'));
  const inviteFlag = (getParam('invite') ?? '').trim().toLowerCase();
  const isGameInvite = !roomCode && (inviteFlag === 'play' || inviteFlag === 'friend' || Boolean(friendUserId));

  return {
    roomCode,
    inviteToken,
    spectateRoomCode,
    inviteFrom,
    friendUserId,
    isGameInvite,
  };
}

export function savePendingRoomInvite(invite: {
  roomCode: string;
  inviteToken?: string | null;
  inviteFrom?: string | null;
}): void {
  const safeCode = sanitizeRoomCodeParam(invite.roomCode);
  if (!safeCode) return;
  const record: PendingRoomInviteRecord = {
    roomCode: safeCode,
    inviteToken: sanitizeInviteTokenParam(invite.inviteToken),
    inviteFrom: sanitizeShareDisplayName(invite.inviteFrom),
    savedAt: Date.now(),
  };
  const serialized = JSON.stringify(record);
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, serialized);
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_INVITE_STORAGE_KEY, serialized);
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

export function loadPendingRoomInvite(): PendingRoomInviteRecord | null {
  const readFrom = (getStore: () => Storage | undefined): PendingRoomInviteRecord | null => {
    try {
      const store = getStore();
      if (!store) return null;
      const raw = store.getItem(PENDING_INVITE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PendingRoomInviteRecord>;
      const safeCode = sanitizeRoomCodeParam(parsed.roomCode);
      if (!safeCode || typeof parsed.savedAt !== 'number') return null;
      if (Date.now() - parsed.savedAt > PENDING_INVITE_TTL_MS) {
        store.removeItem(PENDING_INVITE_STORAGE_KEY);
        return null;
      }
      return {
        roomCode: safeCode,
        inviteToken: sanitizeInviteTokenParam(parsed.inviteToken),
        inviteFrom: sanitizeShareDisplayName(parsed.inviteFrom),
        savedAt: parsed.savedAt,
      };
    } catch {
      return null;
    }
  };
  return (
    readFrom(() => (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined)) ??
    readFrom(() => (typeof localStorage !== 'undefined' ? localStorage : undefined))
  );
}

export function clearPendingRoomInvite(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function resolveShareOrigin(originOverride?: string): ShareOriginResolution {
  const fallbackOrigin =
    originOverride ?? (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  if (!fallbackOrigin) {
    return {
      currentOrigin: '',
      publicOrigin: '',
      isPrivateDevPreview: false,
      isLocalhost: false,
    };
  }
  try {
    const parsed = new URL(fallbackOrigin);
    const host = parsed.hostname.toLowerCase();
    const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
    const isPrivateDevPreview = /^ais-dev-/i.test(parsed.hostname);
    if (isPrivateDevPreview) {
      const publicUrl = new URL(parsed.toString());
      publicUrl.hostname = parsed.hostname.replace(/^ais-dev-/i, 'ais-pre-');
      return {
        currentOrigin: parsed.origin,
        publicOrigin: publicUrl.origin,
        isPrivateDevPreview: true,
        isLocalhost: false,
      };
    }
    return {
      currentOrigin: parsed.origin,
      publicOrigin: parsed.origin,
      isPrivateDevPreview: false,
      isLocalhost,
    };
  } catch {
    return {
      currentOrigin: fallbackOrigin,
      publicOrigin: fallbackOrigin,
      isPrivateDevPreview: false,
      isLocalhost: false,
    };
  }
}

export function buildGameInviteUrl(options?: {
  fromName?: string | null;
  friendUserId?: string | null;
  usePublicOrigin?: boolean;
  originOverride?: string;
}): string {
  const { currentOrigin, publicOrigin } = resolveShareOrigin(options?.originOverride);
  const base = options?.usePublicOrigin === false ? currentOrigin : publicOrigin || currentOrigin;
  const params = new URLSearchParams();
  params.set('invite', 'play');
  const safeFriendId = sanitizeFriendUserIdParam(options?.friendUserId);
  if (safeFriendId) {
    params.set('friend', safeFriendId);
  }
  const safeFrom = sanitizeShareDisplayName(options?.fromName);
  if (safeFrom) {
    params.set('from', safeFrom);
  }
  return `${base}/?${params.toString()}`;
}

export function buildPrivateMatchInviteUrl(
  roomCode: string,
  inviteToken: string | null | undefined,
  options?: {
    fromName?: string | null;
    usePublicOrigin?: boolean;
    originOverride?: string;
  }
): string {
  const safeCode = sanitizeRoomCodeParam(roomCode) ?? '';
  const { currentOrigin, publicOrigin } = resolveShareOrigin(options?.originOverride);
  const base = options?.usePublicOrigin === false ? currentOrigin : publicOrigin || currentOrigin;
  if (!safeCode) return buildGameInviteUrl(options);
  const safeToken = sanitizeInviteTokenParam(inviteToken);
  const params = new URLSearchParams();
  if (safeToken) {
    params.set('invite', safeToken);
  }
  const safeFrom = sanitizeShareDisplayName(options?.fromName);
  if (safeFrom) {
    params.set('from', safeFrom);
  }
  const qs = params.toString();
  return `${base}/multiplayer/join/${safeCode}${qs ? `?${qs}` : ''}`;
}

export function buildRoomInviteUrl(
  roomCode: string,
  options?: {
    fromName?: string | null;
    inviteToken?: string | null;
    usePublicOrigin?: boolean;
    originOverride?: string;
  }
): string {
  const safeCode = sanitizeRoomCodeParam(roomCode) ?? '';
  if (!safeCode) return buildGameInviteUrl(options);
  const safeToken = sanitizeInviteTokenParam(options?.inviteToken);
  if (safeToken) {
    return buildPrivateMatchInviteUrl(safeCode, safeToken, options);
  }
  const { currentOrigin, publicOrigin } = resolveShareOrigin(options?.originOverride);
  const base = options?.usePublicOrigin === false ? currentOrigin : publicOrigin || currentOrigin;
  const params = new URLSearchParams();
  params.set('room', safeCode);
  const safeFrom = sanitizeShareDisplayName(options?.fromName);
  if (safeFrom) {
    params.set('from', safeFrom);
  }
  return `${base}/?${params.toString()}`;
}

export function buildSpectateMatchUrl(
  roomCode: string,
  options?: {
    fromName?: string | null;
    usePublicOrigin?: boolean;
    originOverride?: string;
  }
): string {
  const safeCode = sanitizeRoomCodeParam(roomCode) ?? '';
  const { currentOrigin, publicOrigin } = resolveShareOrigin(options?.originOverride);
  const base = options?.usePublicOrigin === false ? currentOrigin : publicOrigin || currentOrigin;
  if (!safeCode) return buildGameInviteUrl(options);
  const params = new URLSearchParams();
  params.set('spectate', safeCode);
  const safeFrom = sanitizeShareDisplayName(options?.fromName);
  if (safeFrom) {
    params.set('from', safeFrom);
  }
  return `${base}/?${params.toString()}`;
}

export function buildShareMessage(
  kind: 'game' | 'room' | 'spectate',
  url: string,
  options?: {
    fromName?: string | null;
    roomCode?: string | null;
    hasPassword?: boolean;
  }
): string {
  const safeName = sanitizeShareDisplayName(options?.fromName);
  const safeCode = sanitizeRoomCodeParam(options?.roomCode);
  if (kind === 'room' && safeCode) {
    const pwNote = options?.hasPassword ? ' (Ask me for the room password!)' : '';
    return `${safeName ? `${safeName} invited` : 'Join'} you to a live Legends of Equestria duel! Room ${safeCode}${pwNote} — click to join: ${url}`;
  }
  if (kind === 'spectate' && safeCode) {
    return `Watch a live Legends of Equestria card battle in Room ${safeCode}: ${url}`;
  }
  return `${safeName ? `${safeName} wants to play` : 'Come play'} Legends of Equestria — the My Little Pony TCG RPG! Jump right in here: ${url}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export async function shareViaNativeOrClipboard(payload: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'failed';
      }
      // Fall through to clipboard copy
    }
  }
  const copied = await copyTextToClipboard(`${payload.text}`);
  return copied ? 'copied' : 'failed';
}
