import { getStoredAuthToken } from '../auth/authClient';
import { getInMemoryDevToken } from '../dev/devApiClient';
import type {
  CompetitiveSeasonRecord,
  CompetitiveSeasonStanding,
  CustomRoomSummary,
  DevMultiplayerMonitorSnapshot,
  InviteValidationResult,
  MatchmakingQueueStatus,
  PlayerCompetitiveStats,
  RankedEloConfig,
  ServerMultiplayerDiagnostics,
  SpectatableMatchSummary,
  TournamentChampionHistoryEntry,
  TournamentFormat,
  TournamentRecord,
  TournamentStatus,
  VerifiedMatchMode,
  VerifiedMatchRecord,
} from '../types/multiplayerHub';
import { fetchJsonSafe, fetchWithTimeout } from '../utils/networkClient';

function authHeaders(withJson = false): HeadersInit {
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (withJson) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function devAuthHeaders(withJson = false): HeadersInit {
  const devToken = getInMemoryDevToken();
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (withJson) headers['Content-Type'] = 'application/json';
  if (devToken) headers['X-Dev-Token'] = devToken;
  return headers;
}

export interface MultiplayerHubOverview {
  queueStats: MatchmakingQueueStatus;
  publicRooms: CustomRoomSummary[];
  invitedRooms: CustomRoomSummary[];
  liveMatches: SpectatableMatchSummary[];
  activeSeason: CompetitiveSeasonRecord;
  eloConfig: RankedEloConfig;
  leaderboard: CompetitiveSeasonStanding[];
  myCompetitive: PlayerCompetitiveStats | null;
  upcomingTournamentsCount?: number;
}

export async function fetchMultiplayerHubOverview(): Promise<
  { ok: true; data: MultiplayerHubOverview } | { ok: false; error: string }
> {
  const res = await fetchJsonSafe<MultiplayerHubOverview & { error?: string }>('/api/multiplayer/hub', {
    method: 'GET',
    headers: authHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
    dedupKey: 'GET:/api/multiplayer/hub',
  });
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Could not load multiplayer hub data.' };
  }
  return { ok: true, data: res.data };
}

export async function validateRoomInvite(params: {
  roomCode: string;
  inviteToken?: string | null;
  playerId?: string;
}): Promise<{ ok: true; data: InviteValidationResult } | { ok: false; error: string }> {
  const res = await fetchJsonSafe<InviteValidationResult & { error?: string }>(
    '/api/multiplayer/rooms/validate-invite',
    {
      method: 'POST',
      headers: authHeaders(true),
      credentials: 'include',
      body: JSON.stringify({
        roomCode: params.roomCode,
        inviteToken: params.inviteToken ?? undefined,
        playerId: params.playerId ?? undefined,
      }),
      timeoutMs: 8_000,
    }
  );
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Could not reach multiplayer server to validate invitation.' };
  }
  return { ok: true, data: res.data };
}

export async function fetchServerMultiplayerDiagnostics(): Promise<
  { ok: true; data: ServerMultiplayerDiagnostics } | { ok: false; error: string }
> {
  const res = await fetchJsonSafe<ServerMultiplayerDiagnostics & { error?: string }>(
    '/api/multiplayer/diagnostics',
    {
      method: 'GET',
      headers: authHeaders(false),
      credentials: 'include',
      timeoutMs: 6_000,
    }
  );
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Multiplayer backend diagnostics unavailable.' };
  }
  return { ok: true, data: res.data };
}

export async function fetchMultiplayerLeaderboard(seasonId?: string): Promise<
  { ok: true; leaderboard: CompetitiveSeasonStanding[]; seasons: CompetitiveSeasonRecord[]; activeSeason: CompetitiveSeasonRecord; eloConfig: RankedEloConfig } | { ok: false; error: string }
> {
  const qs = seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : '';
  const res = await fetchJsonSafe<{
    leaderboard: CompetitiveSeasonStanding[];
    seasons: CompetitiveSeasonRecord[];
    activeSeason: CompetitiveSeasonRecord;
    eloConfig: RankedEloConfig;
    error?: string;
  }>(`/api/multiplayer/leaderboard${qs}`, {
    method: 'GET',
    headers: authHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
  });
  if (!res.ok || !res.data) return { ok: false, error: res.error || 'Could not load rankings.' };
  return { ok: true, ...res.data };
}

export async function fetchMultiplayerMatchHistory(options?: {
  mode?: VerifiedMatchMode | 'all';
  userId?: string;
  limit?: number;
}): Promise<{ ok: true; matches: VerifiedMatchRecord[] } | { ok: false; error: string }> {
  const params = new URLSearchParams();
  if (options?.mode && options.mode !== 'all') params.set('mode', options.mode);
  if (options?.userId) params.set('userId', options.userId);
  if (options?.limit) params.set('limit', String(options.limit));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetchJsonSafe<{ matches: VerifiedMatchRecord[]; error?: string }>(
    `/api/multiplayer/history${qs}`,
    {
      method: 'GET',
      headers: authHeaders(false),
      credentials: 'include',
      timeoutMs: 8_000,
    }
  );
  if (!res.ok || !res.data) return { ok: false, error: res.error || 'Could not load match history.' };
  return { ok: true, matches: res.data.matches ?? [] };
}

export async function fetchTournamentsList(): Promise<
  { ok: true; tournaments: TournamentRecord[]; pastChampions: TournamentChampionHistoryEntry[] } | { ok: false; error: string }
> {
  const res = await fetchJsonSafe<{
    tournaments: TournamentRecord[];
    pastChampions: TournamentChampionHistoryEntry[];
    error?: string;
  }>('/api/multiplayer/tournaments', {
    method: 'GET',
    headers: authHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
  });
  if (!res.ok || !res.data) return { ok: false, error: res.error || 'Could not load tournaments.' };
  return {
    ok: true,
    tournaments: res.data.tournaments ?? [],
    pastChampions: res.data.pastChampions ?? [],
  };
}

export async function registerForTournamentApi(
  tournamentId: string
): Promise<{ ok: true; tournament: TournamentRecord } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout(`/api/multiplayer/tournaments/${encodeURIComponent(tournamentId)}/register`, {
      method: 'POST',
      headers: authHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({}),
    });
    const data = (await resp.json().catch(() => ({}))) as { tournament?: TournamentRecord; error?: string };
    if (!resp.ok || !data.tournament) return { ok: false, error: data.error || 'Registration failed.' };
    return { ok: true, tournament: data.tournament };
  } catch {
    return { ok: false, error: 'Network error during tournament registration.' };
  }
}

export async function withdrawFromTournamentApi(
  tournamentId: string
): Promise<{ ok: true; tournament: TournamentRecord } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout(`/api/multiplayer/tournaments/${encodeURIComponent(tournamentId)}/withdraw`, {
      method: 'POST',
      headers: authHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({}),
    });
    const data = (await resp.json().catch(() => ({}))) as { tournament?: TournamentRecord; error?: string };
    if (!resp.ok || !data.tournament) return { ok: false, error: data.error || 'Withdrawal failed.' };
    return { ok: true, tournament: data.tournament };
  } catch {
    return { ok: false, error: 'Network error withdrawing from tournament.' };
  }
}

export async function launchTournamentMatchRoomApi(
  tournamentId: string,
  tournamentMatchId: string
): Promise<{ ok: true; roomCode: string; tournament: TournamentRecord } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout(`/api/multiplayer/tournaments/${encodeURIComponent(tournamentId)}/start-match`, {
      method: 'POST',
      headers: authHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify({ tournamentMatchId }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      roomCode?: string;
      tournament?: TournamentRecord;
      error?: string;
    };
    if (!resp.ok || !data.roomCode || !data.tournament) {
      return { ok: false, error: data.error || 'Could not launch tournament room.' };
    }
    return { ok: true, roomCode: data.roomCode, tournament: data.tournament };
  } catch {
    return { ok: false, error: 'Network error launching tournament room.' };
  }
}

// ============================================================================
// DEVELOPER MODE MULTIPLAYER MANAGEMENT API
// ============================================================================

export async function fetchDevMultiplayerMonitor(): Promise<
  { ok: true; data: DevMultiplayerMonitorSnapshot } | { ok: false; error: string }
> {
  const res = await fetchJsonSafe<DevMultiplayerMonitorSnapshot & { error?: string }>('/api/dev/multiplayer/monitor', {
    method: 'GET',
    headers: devAuthHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
  });
  if (!res.ok || !res.data) return { ok: false, error: res.error || 'Could not load live monitor.' };
  return { ok: true, data: res.data };
}

export async function fetchDevMultiplayerPlayers(query = ''): Promise<
  {
    ok: true;
    players: Array<{
      userId: string;
      displayName: string;
      publicTag: string;
      level: number;
      elo: number;
      mpWins: number;
      mpMatches: number;
      rankTierName: string;
      createdAt: number;
    }>;
    reports: Array<{
      id: string;
      reportedDisplayName: string;
      reason: string;
      messageText: string;
      createdAt: number;
    }>;
  } | { ok: false; error: string }
> {
  const res = await fetchJsonSafe<{
    players: Array<{
      userId: string;
      displayName: string;
      publicTag: string;
      level: number;
      elo: number;
      mpWins: number;
      mpMatches: number;
      rankTierName: string;
      createdAt: number;
    }>;
    reports: Array<{
      id: string;
      reportedDisplayName: string;
      reason: string;
      messageText: string;
      createdAt: number;
    }>;
    error?: string;
  }>(`/api/dev/multiplayer/players?q=${encodeURIComponent(query)}`, {
    method: 'GET',
    headers: devAuthHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
  });
  if (!res.ok || !res.data) return { ok: false, error: res.error || 'Could not load players.' };
  return { ok: true, players: res.data.players ?? [], reports: res.data.reports ?? [] };
}

export async function updateDevRankedConfigApi(
  patch: Partial<RankedEloConfig>
): Promise<{ ok: true; config: RankedEloConfig } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout('/api/dev/multiplayer/ranked-config', {
      method: 'PUT',
      headers: devAuthHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(patch),
    });
    const data = (await resp.json().catch(() => ({}))) as { config?: RankedEloConfig; error?: string };
    if (!resp.ok || !data.config) return { ok: false, error: data.error || 'Could not update ranked config.' };
    return { ok: true, config: data.config };
  } catch {
    return { ok: false, error: 'Network error saving ranked configuration.' };
  }
}

export async function startDevNewSeasonApi(params: {
  name: string;
  description?: string;
  durationDays?: number;
  softReset?: boolean;
}): Promise<{ ok: true; newSeason: CompetitiveSeasonRecord } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout('/api/dev/multiplayer/seasons', {
      method: 'POST',
      headers: devAuthHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as { newSeason?: CompetitiveSeasonRecord; error?: string };
    if (!resp.ok || !data.newSeason) return { ok: false, error: data.error || 'Could not start new season.' };
    return { ok: true, newSeason: data.newSeason };
  } catch {
    return { ok: false, error: 'Network error starting new season.' };
  }
}

export async function fetchDevTournamentsApi(): Promise<
  { ok: true; tournaments: TournamentRecord[]; pastChampions: TournamentChampionHistoryEntry[] } | { ok: false; error: string }
> {
  const res = await fetchJsonSafe<{
    tournaments: TournamentRecord[];
    pastChampions: TournamentChampionHistoryEntry[];
    error?: string;
  }>('/api/dev/multiplayer/tournaments', {
    method: 'GET',
    headers: devAuthHeaders(false),
    credentials: 'include',
    timeoutMs: 8_000,
  });
  if (!res.ok || !res.data) return { ok: false, error: res.error || 'Could not load tournaments.' };
  return {
    ok: true,
    tournaments: res.data.tournaments ?? [],
    pastChampions: res.data.pastChampions ?? [],
  };
}

export async function createDevTournamentApi(params: {
  name: string;
  description?: string;
  format: TournamentFormat;
  maxParticipants?: number;
  minParticipants?: number;
  rewardBitsFirst?: number;
  rewardBitsParticipant?: number;
  publishImmediately?: boolean;
}): Promise<{ ok: true; tournament: TournamentRecord } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout('/api/dev/multiplayer/tournaments', {
      method: 'POST',
      headers: devAuthHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(params),
    });
    const data = (await resp.json().catch(() => ({}))) as { tournament?: TournamentRecord; error?: string };
    if (!resp.ok || !data.tournament) return { ok: false, error: data.error || 'Could not create tournament.' };
    return { ok: true, tournament: data.tournament };
  } catch {
    return { ok: false, error: 'Network error creating tournament.' };
  }
}

export async function updateDevTournamentApi(
  tournamentId: string,
  patch: Partial<{
    name: string;
    description: string;
    format: TournamentFormat;
    maxParticipants: number;
    minParticipants: number;
    rewardBitsFirst: number;
    rewardBitsParticipant: number;
    status: TournamentStatus;
    startBracket: boolean;
  }>
): Promise<{ ok: true; tournament: TournamentRecord } | { ok: false; error: string }> {
  try {
    const resp = await fetchWithTimeout(`/api/dev/multiplayer/tournaments/${encodeURIComponent(tournamentId)}`, {
      method: 'PUT',
      headers: devAuthHeaders(true),
      credentials: 'include',
      timeoutMs: 10_000,
      body: JSON.stringify(patch),
    });
    const data = (await resp.json().catch(() => ({}))) as { tournament?: TournamentRecord; error?: string };
    if (!resp.ok || !data.tournament) return { ok: false, error: data.error || 'Could not update tournament.' };
    return { ok: true, tournament: data.tournament };
  } catch {
    return { ok: false, error: 'Network error updating tournament.' };
  }
}

export async function forceCloseDevRoomApi(roomCode: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetchWithTimeout(`/api/dev/multiplayer/rooms/${encodeURIComponent(roomCode)}/close`, {
      method: 'POST',
      headers: devAuthHeaders(true),
      credentials: 'include',
      timeoutMs: 8_000,
      body: JSON.stringify({}),
    });
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    if (!resp.ok) return { ok: false, error: data.error || 'Could not close room.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error closing room.' };
  }
}
