import { getStoredAuthToken } from '../auth/authClient';
import type { BlockedChatUser, ChatChannelType, ChatMessage } from '../types/chat';
import { fetchJsonSafe, fetchWithTimeout } from '../utils/networkClient';

function chatHeaders(includeJson = false): HeadersInit {
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export interface ChatHistoryResponse {
  ok: boolean;
  messages: ChatMessage[];
  blockedUsers: BlockedChatUser[];
  requiresAuth?: boolean;
  error?: string;
}

export async function fetchLobbyChat(): Promise<ChatHistoryResponse> {
  const res = await fetchJsonSafe<{
    messages?: ChatMessage[];
    blockedUsers?: BlockedChatUser[];
    error?: string;
  }>('/api/chat/lobby', {
    method: 'GET',
    headers: chatHeaders(),
    credentials: 'include',
    timeoutMs: 8_000,
    dedupKey: 'GET:/api/chat/lobby',
  });
  if (res.status === 401) {
    return { ok: false, messages: [], blockedUsers: [], requiresAuth: true, error: res.error };
  }
  if (!res.ok) {
    return { ok: false, messages: [], blockedUsers: [], error: res.error || 'Could not load lobby chat.' };
  }
  return {
    ok: true,
    messages: res.data?.messages ?? [],
    blockedUsers: res.data?.blockedUsers ?? [],
  };
}

export async function fetchMatchChat(roomCode: string): Promise<ChatHistoryResponse> {
  const res = await fetchJsonSafe<{
    messages?: ChatMessage[];
    blockedUsers?: BlockedChatUser[];
    error?: string;
  }>(`/api/chat/match/${encodeURIComponent(roomCode)}`, {
    method: 'GET',
    headers: chatHeaders(),
    credentials: 'include',
    timeoutMs: 8_000,
    dedupKey: `GET:/api/chat/match:${roomCode}`,
  });
  if (res.status === 401) {
    return { ok: false, messages: [], blockedUsers: [], requiresAuth: true, error: res.error };
  }
  if (!res.ok) {
    return { ok: false, messages: [], blockedUsers: [], error: res.error || 'Could not load match chat.' };
  }
  return {
    ok: true,
    messages: res.data?.messages ?? [],
    blockedUsers: res.data?.blockedUsers ?? [],
  };
}

export async function sendChatViaHttp(params: {
  channelType: ChatChannelType;
  roomCode?: string;
  text: string;
}): Promise<{ ok: boolean; message?: ChatMessage; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/chat/send', {
      method: 'POST',
      headers: chatHeaders(true),
      credentials: 'include',
      timeoutMs: 8_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: ChatMessage;
      error?: string;
    };
    if (!resp.ok || !data.message) {
      return { ok: false, error: data.error || 'Could not send message.' };
    }
    return { ok: true, message: data.message };
  } catch {
    return { ok: false, error: 'Network error sending message.' };
  }
}

export async function fetchBlockedUsers(): Promise<{ ok: boolean; blockedUsers: BlockedChatUser[] }> {
  const res = await fetchJsonSafe<{ blockedUsers?: BlockedChatUser[] }>('/api/chat/blocks', {
    method: 'GET',
    headers: chatHeaders(),
    credentials: 'include',
    timeoutMs: 8_000,
    dedupKey: 'GET:/api/chat/blocks',
  });
  if (!res.ok) return { ok: false, blockedUsers: [] };
  return { ok: true, blockedUsers: res.data?.blockedUsers ?? [] };
}

export async function blockChatUser(
  userId: string,
  displayName: string
): Promise<{ ok: boolean; blockedUsers?: BlockedChatUser[]; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/chat/block', {
      method: 'POST',
      headers: chatHeaders(true),
      credentials: 'include',
      timeoutMs: 8_000,
      body: JSON.stringify({ userId, displayName }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      blockedUsers?: BlockedChatUser[];
      error?: string;
    };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not mute player.' };
    }
    return { ok: true, blockedUsers: data.blockedUsers ?? [] };
  } catch {
    return { ok: false, error: 'Network error muting player.' };
  }
}

export async function unblockChatUser(
  userId: string
): Promise<{ ok: boolean; blockedUsers?: BlockedChatUser[]; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/chat/unblock', {
      method: 'POST',
      headers: chatHeaders(true),
      credentials: 'include',
      timeoutMs: 8_000,
      body: JSON.stringify({ userId }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      blockedUsers?: BlockedChatUser[];
      error?: string;
    };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not unmute player.' };
    }
    return { ok: true, blockedUsers: data.blockedUsers ?? [] };
  } catch {
    return { ok: false, error: 'Network error unmuting player.' };
  }
}

export async function reportChatMessage(params: {
  messageId: string;
  channelType: ChatChannelType;
  roomCode?: string;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetchWithTimeout('/api/chat/report', {
      method: 'POST',
      headers: chatHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Could not submit report.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error submitting report.' };
  }
}
