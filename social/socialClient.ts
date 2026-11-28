import { getStoredAuthToken } from '../auth/authClient';
import { DEFAULT_SOCIAL_PRIVACY } from '../data/cosmetics/profileCosmetics';
import type { DeckList } from '../types/card';
import type {
  MatchInviteRecord,
  PublicPlayerProfile,
  SocialNotification,
  SocialStateSnapshot,
} from '../types/social';
import { fetchJsonSafe, fetchWithTimeout } from '../utils/networkClient';

function socialHeaders(withJson = false): HeadersInit {
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (withJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchSocialState(): Promise<
  { ok: true; state: SocialStateSnapshot } | { ok: false; status: number; error: string }
> {
  const res = await fetchJsonSafe<Partial<SocialStateSnapshot> & { error?: string }>('/api/social/state', {
    method: 'GET',
    headers: socialHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
    dedupKey: 'GET:/api/social/state',
  });
  if (!res.ok || !res.data) {
    return { ok: false, status: res.status, error: res.error || 'Could not load social data.' };
  }
  const data = res.data;
  return {
    ok: true,
    state: {
      friends: data.friends ?? [],
      incomingRequests: data.incomingRequests ?? [],
      outgoingRequests: data.outgoingRequests ?? [],
      incomingInvites: data.incomingInvites ?? [],
      outgoingInvites: data.outgoingInvites ?? [],
      blockedUsers: data.blockedUsers ?? [],
      notifications: data.notifications ?? [],
      unreadNotificationsCount:
        typeof data.unreadNotificationsCount === 'number'
          ? data.unreadNotificationsCount
          : (data.notifications ?? []).filter((n) => !n.read).length,
      privacy: data.privacy ?? DEFAULT_SOCIAL_PRIVACY,
      myPresence: data.myPresence ?? { status: 'offline', activityLabel: 'Offline', updatedAt: Date.now() },
    },
  };
}

export async function searchSocialPlayers(
  query: string
): Promise<{ ok: true; players: PublicPlayerProfile[] } | { ok: false; error: string }> {
  const res = await fetchJsonSafe<{ players?: PublicPlayerProfile[]; error?: string }>(
    `/api/social/search?q=${encodeURIComponent(query)}`,
    {
      method: 'GET',
      headers: socialHeaders(false),
      credentials: 'include',
      timeoutMs: 8_000,
      dedupKey: `GET:/api/social/search:${query}`,
    }
  );
  if (!res.ok) {
    return { ok: false, error: res.error || 'Search failed.' };
  }
  return { ok: true, players: res.data?.players ?? [] };
}

export async function fetchPublicPlayerProfile(
  userId: string
): Promise<{ ok: true; profile: PublicPlayerProfile } | { ok: false; error: string }> {
  const res = await fetchJsonSafe<{ profile?: PublicPlayerProfile; error?: string }>(
    `/api/social/profile/${encodeURIComponent(userId)}`,
    {
      method: 'GET',
      headers: socialHeaders(false),
      credentials: 'include',
      timeoutMs: 8_000,
      dedupKey: `GET:/api/social/profile:${userId}`,
    }
  );
  if (!res.ok || !res.data?.profile) {
    return { ok: false, error: res.error || 'Could not load player profile.' };
  }
  return { ok: true, profile: res.data.profile };
}

export async function sendFriendRequest(
  targetUserId: string
): Promise<{ ok: boolean; autoAccepted?: boolean; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/friends/request', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ targetUserId }),
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; autoAccepted?: boolean; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not send friend request.' };
    }
    return { ok: true, autoAccepted: Boolean(data.autoAccepted) };
  } catch {
    return { ok: false, error: 'Network error sending friend request.' };
  }
}

export async function respondFriendRequest(
  requestId: string,
  action: 'accept' | 'decline' | 'cancel'
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/friends/respond', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ requestId, action }),
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not update friend request.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error responding to friend request.' };
  }
}

export async function removeFriend(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/friends/remove', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ targetUserId }),
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not remove friend.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error removing friend.' };
  }
}

export async function toggleFavoriteFriend(
  targetUserId: string
): Promise<{ ok: boolean; isFavorite?: boolean; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/friends/favorite', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ targetUserId }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      isFavorite?: boolean;
      error?: string;
    };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not update favourite friend.' };
    }
    return { ok: true, isFavorite: Boolean(data.isFavorite) };
  } catch {
    return { ok: false, error: 'Network error updating favourite friend.' };
  }
}

export async function sendMatchInviteViaHttp(params: {
  targetUserId: string;
  deck?: DeckList;
  roomCode?: string;
  playmatId?: string;
}): Promise<{ ok: boolean; invite?: MatchInviteRecord; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/invites/send', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as { invite?: MatchInviteRecord; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not send match invitation.' };
    }
    return { ok: true, invite: data.invite };
  } catch {
    return { ok: false, error: 'Network error sending invitation.' };
  }
}

export async function respondMatchInviteViaHttp(
  inviteId: string,
  action: 'accept' | 'decline' | 'cancel'
): Promise<{ ok: boolean; roomCode?: string; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/invites/respond', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ inviteId, action }),
    });
    const data = (await resp.json().catch(() => ({}))) as { roomCode?: string; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not respond to invitation.' };
    }
    return { ok: true, roomCode: data.roomCode };
  } catch {
    return { ok: false, error: 'Network error responding to invitation.' };
  }
}

export async function markSocialNotificationsRead(options: {
  notificationId?: string;
  all?: boolean;
}): Promise<{ ok: boolean; notifications?: SocialNotification[]; unreadNotificationsCount?: number; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/notifications/read', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 8_000,
      body: JSON.stringify(options),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      notifications?: SocialNotification[];
      unreadNotificationsCount?: number;
      error?: string;
    };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not mark notifications read.' };
    }
    return {
      ok: true,
      notifications: data.notifications,
      unreadNotificationsCount: data.unreadNotificationsCount,
    };
  } catch {
    return { ok: false, error: 'Network error updating notifications.' };
  }
}

export async function reportPlayerProfile(params: {
  targetUserId: string;
  reason: string;
  details?: string;
}): Promise<{ ok: boolean; reportId?: string; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/social/report', {
      method: 'POST',
      headers: socialHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as { reportId?: string; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not submit report.' };
    }
    return { ok: true, reportId: data.reportId };
  } catch {
    return { ok: false, error: 'Network error submitting report.' };
  }
}
