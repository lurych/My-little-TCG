import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Check,
  Crown,
  Eye,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  Trash2,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { ACHIEVEMENTS } from '../../data/campaign/storyCampaign';
import { PROFILE_TITLES } from '../../data/cosmetics/profileCosmetics';
import {
  createDevTournamentApi,
  fetchDevMultiplayerMonitor,
  fetchDevMultiplayerPlayers,
  fetchDevTournamentsApi,
  forceCloseDevRoomApi,
  startDevNewSeasonApi,
  updateDevRankedConfigApi,
  updateDevTournamentApi,
} from '../../multiplayer/multiplayerApiClient';
import type { DevAuthStatus } from '../../types/devCentre';
import type {
  DevMultiplayerMonitorSnapshot,
  RankedEloConfig,
  TournamentFormat,
  TournamentRecord,
} from '../../types/multiplayerHub';

interface DevMultiplayerAdminPanelProps {
  authStatus: DevAuthStatus | null;
}

type AdminSubTab = 'monitor' | 'players' | 'ranked' | 'tournaments' | 'achievements';

export const DevMultiplayerAdminPanel: React.FC<DevMultiplayerAdminPanelProps> = ({ authStatus }) => {
  const [subTab, setSubTab] = useState<AdminSubTab>('monitor');
  const [monitor, setMonitor] = useState<DevMultiplayerMonitorSnapshot | null>(null);
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [players, setPlayers] = useState<
    Array<{
      userId: string;
      displayName: string;
      publicTag: string;
      level: number;
      elo: number;
      mpWins: number;
      mpMatches: number;
      rankTierName: string;
      createdAt: number;
    }>
  >([]);
  const [reports, setReports] = useState<
    Array<{
      id: string;
      reportedDisplayName: string;
      reason: string;
      messageText: string;
      createdAt: number;
    }>
  >([]);
  const [playerQuery, setPlayerQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Ranked config form state
  const [eloForm, setEloForm] = useState<Partial<RankedEloConfig>>({});

  // New Season form state
  const [seasonName, setSeasonName] = useState('');
  const [seasonDesc, setSeasonDesc] = useState('');
  const [seasonDurationDays, setSeasonDurationDays] = useState(30);
  const [seasonSoftReset, setSeasonSoftReset] = useState(true);

  // New Tournament form state
  const [tName, setTName] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tFormat, setTFormat] = useState<TournamentFormat>('single_elimination');
  const [tMaxPlayers, setTMaxPlayers] = useState(8);
  const [tMinPlayers, setTMinPlayers] = useState(2);
  const [tRewardFirst, setTRewardFirst] = useState(500);
  const [tRewardPart, setTRewardPart] = useState(75);
  const [tPublishNow, setTPublishNow] = useState(false);

  const isAuthed = Boolean(authStatus?.authenticated);

  const loadMonitor = useCallback(async () => {
    if (!isAuthed) return;
    setLoading(true);
    const res = await fetchDevMultiplayerMonitor();
    setLoading(false);
    if (res.ok) {
      setMonitor(res.data);
      setEloForm({
        initialElo: res.data.eloConfig.initialElo,
        kFactor: res.data.eloConfig.kFactor,
        floorElo: res.data.eloConfig.floorElo,
        disconnectGraceMs: res.data.eloConfig.disconnectGraceMs,
        queueTimeoutMs: res.data.eloConfig.queueTimeoutMs,
      });
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  }, [isAuthed]);

  const loadPlayers = useCallback(async () => {
    if (!isAuthed) return;
    setLoading(true);
    const res = await fetchDevMultiplayerPlayers(playerQuery);
    setLoading(false);
    if (res.ok) {
      setPlayers(res.players);
      setReports(res.reports);
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  }, [isAuthed, playerQuery]);

  const loadTournaments = useCallback(async () => {
    if (!isAuthed) return;
    setLoading(true);
    const res = await fetchDevTournamentsApi();
    setLoading(false);
    if (res.ok) {
      setTournaments(res.tournaments);
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  }, [isAuthed]);

  useEffect(() => {
    if (!isAuthed) return;
    if (subTab === 'monitor' || subTab === 'ranked') {
      void loadMonitor();
    } else if (subTab === 'players') {
      void loadPlayers();
    } else if (subTab === 'tournaments') {
      void loadTournaments();
    }
  }, [isAuthed, subTab, loadMonitor, loadPlayers, loadTournaments]);

  const handleCloseRoom = async (roomCode: string) => {
    setStatusMsg(null);
    const res = await forceCloseDevRoomApi(roomCode);
    if (res.ok) {
      setStatusMsg({ ok: true, text: `Closed room ${roomCode}.` });
      void loadMonitor();
    } else {
      setStatusMsg({ ok: false, text: res.error ?? 'Failed to close room.' });
    }
  };

  const handleSaveRankedConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const res = await updateDevRankedConfigApi(eloForm);
    if (res.ok) {
      setStatusMsg({ ok: true, text: 'Ranked ELO & matchmaking configuration saved.' });
      void loadMonitor();
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  };

  const handleStartNewSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seasonName.trim()) {
      setStatusMsg({ ok: false, text: 'Enter a season name.' });
      return;
    }
    setStatusMsg(null);
    const res = await startDevNewSeasonApi({
      name: seasonName.trim(),
      description: seasonDesc.trim() || 'Competitive Harmony Season',
      durationDays: seasonDurationDays,
      softReset: seasonSoftReset,
    });
    if (res.ok) {
      setStatusMsg({
        ok: true,
        text: `Started new season "${res.newSeason.name}"${seasonSoftReset ? ' with ELO soft-reset (career stats preserved).' : '.'}`,
      });
      setSeasonName('');
      setSeasonDesc('');
      void loadMonitor();
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) {
      setStatusMsg({ ok: false, text: 'Enter a tournament name.' });
      return;
    }
    setStatusMsg(null);
    const res = await createDevTournamentApi({
      name: tName.trim(),
      description: tDesc.trim() || 'Official Harmony Cup Online Tournament',
      format: tFormat,
      maxParticipants: tMaxPlayers,
      minParticipants: tMinPlayers,
      rewardBitsFirst: tRewardFirst,
      rewardBitsParticipant: tRewardPart,
      publishImmediately: tPublishNow,
    });
    if (res.ok) {
      setStatusMsg({
        ok: true,
        text: `Created tournament "${res.tournament.name}" (${res.tournament.status}).`,
      });
      setTName('');
      setTDesc('');
      void loadTournaments();
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  };

  const handleTournamentAction = async (
    tournamentId: string,
    payload: { status?: 'draft' | 'upcoming' | 'active' | 'cancelled' | 'archived'; startBracket?: boolean },
    label: string
  ) => {
    setStatusMsg(null);
    const res = await updateDevTournamentApi(tournamentId, payload);
    if (res.ok) {
      setStatusMsg({ ok: true, text: `${label} succeeded for "${res.tournament.name}".` });
      void loadTournaments();
    } else {
      setStatusMsg({ ok: false, text: res.error });
    }
  };

  if (!isAuthed) {
    return (
      <div className="rounded-2xl border border-amber-400/35 bg-amber-950/25 p-5 text-xs text-amber-100">
        Sign in to Developer Mode (top bar) to access Multiplayer Operations, Ranked/Season configuration, and Tournament Management.
      </div>
    );
  }

  const mpAchievements = ACHIEVEMENTS.filter((a) => a.id.startsWith('ach-mp-'));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Multiplayer Control Centre</h2>
          <p className="text-xs text-slate-400">
            Authoritative WebSocket telemetry, active room moderation, Ranked ELO &amp; Season controls, and Online Tournament lifecycle.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (subTab === 'players') void loadPlayers();
            else if (subTab === 'tournaments') void loadTournaments();
            else void loadMonitor();
          }}
          className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#0d1025] p-1.5">
        {(
          [
            { id: 'monitor', label: 'Live Monitor', icon: Activity },
            { id: 'players', label: 'Players & Reports', icon: Users },
            { id: 'ranked', label: 'Ranked ELO & Seasons', icon: Sliders },
            { id: 'tournaments', label: 'Tournament Manager', icon: Trophy },
            { id: 'achievements', label: 'MP Achievements', icon: Award },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubTab(tab.id);
                setStatusMsg(null);
              }}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                active
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            statusMsg.ok
              ? 'border-emerald-400/40 bg-emerald-950/35 text-emerald-200'
              : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* SUB-TAB 1: LIVE MONITOR */}
      {subTab === 'monitor' && monitor && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Sockets', value: monitor.connectedSockets, color: 'text-sky-300' },
              { label: 'Online Users', value: monitor.onlineAuthenticatedUsers, color: 'text-emerald-300' },
              { label: 'Active Rooms', value: monitor.activeRooms.length, color: 'text-amber-300' },
              { label: 'Live Matches', value: monitor.activeMatchesCount, color: 'text-white' },
              { label: 'Spectators', value: monitor.totalSpectators, color: 'text-purple-300' },
              {
                label: 'Queued (C/R)',
                value: `${monitor.queueStats.queuedCasual}/${monitor.queueStats.queuedRanked}`,
                color: 'text-sky-200',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-white/10 bg-[#121633] p-3 text-center"
              >
                <div className={`font-mono-num text-xl font-bold ${card.color}`}>{card.value}</div>
                <div className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                  {card.label}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Active Rooms &amp; Matches ({monitor.activeRooms.length})
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Uptime: {monitor.uptimeSec}s · Season: {monitor.activeSeason.name}
              </div>
            </div>
            {monitor.activeRooms.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">No active rooms right now.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] uppercase text-slate-400">
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 pr-3">Room / Format</th>
                      <th className="py-2 pr-3">Players</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Spectators</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {monitor.activeRooms.map((r) => {
                      const guest = r.players.find((p) => p.seatIndex === 1);
                      return (
                      <tr key={r.roomCode}>
                        <td className="py-2 pr-3 font-mono-num font-bold text-amber-300">
                          {r.roomCode}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-white">{r.roomName}</div>
                          <div className="text-[10px] text-slate-400">
                            {r.format} · {r.visibility} {r.hasPassword ? '· Password' : ''}
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-slate-200">
                          {r.hostDisplayName}
                          {guest ? ` vs ${guest.displayName}` : ' (Waiting)'}
                        </td>
                        <td className="py-2 pr-3">
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-200">
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono-num text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="h-3 w-3" /> {r.spectatorCount}
                          </span>
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void handleCloseRoom(r.roomCode)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                          >
                            <Trash2 className="h-3 w-3" /> Force Close
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-rose-300">
              Recent Server Multiplayer Errors ({monitor.recentErrors.length})
            </div>
            {monitor.recentErrors.length === 0 ? (
              <div className="text-xs text-slate-400">No recent multiplayer errors recorded.</div>
            ) : (
              <div className="max-h-48 space-y-1.5 overflow-y-auto text-xs font-mono-num">
                {monitor.recentErrors.map((err, i) => (
                  <div
                    key={`${err.id}-${i}`}
                    className="rounded-lg border border-rose-400/20 bg-rose-950/20 px-2.5 py-1.5 text-rose-200"
                  >
                    <span className="text-slate-400">
                      [{new Date(err.timestamp).toLocaleTimeString()}]
                    </span>{' '}
                    <span className="font-bold text-amber-300">{err.scope}</span>: {err.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: PLAYERS & REPORTS */}
      {subTab === 'players' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={playerQuery}
              onChange={(e) => setPlayerQuery(e.target.value)}
              placeholder="Search players by username or display name…"
              className="min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0d1025] px-3 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => void loadPlayers()}
              className="min-h-[40px] rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              Search
            </button>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
              Registered Accounts &amp; Competitive Ratings ({players.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] uppercase text-slate-400">
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Rank Tier</th>
                    <th className="py-2 pr-3">ELO</th>
                    <th className="py-2 pr-3">MP W-L</th>
                    <th className="py-2">Verified Matches</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono-num">
                  {players.map((p) => (
                    <tr key={p.userId}>
                      <td className="py-2 pr-3 font-sans">
                        <div className="font-bold text-white">{p.displayName}</div>
                        <div className="text-[10px] text-slate-400">{p.publicTag} · Lv.{p.level}</div>
                      </td>
                      <td className="py-2 pr-3 text-amber-200">{p.rankTierName}</td>
                      <td className="py-2 pr-3 font-bold text-white">{p.elo}</td>
                      <td className="py-2 pr-3 text-emerald-300">
                        {p.mpWins}W - {Math.max(0, p.mpMatches - p.mpWins)}L
                      </td>
                      <td className="py-2 text-slate-300">{p.mpMatches}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-rose-300">
              Moderation &amp; Chat Reports ({reports.length})
            </div>
            {reports.length === 0 ? (
              <div className="text-xs text-slate-400">No moderation reports logged.</div>
            ) : (
              <div className="space-y-1.5 text-xs">
                {reports.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-rose-200">{r.reportedDisplayName}</span> —{' '}
                      <span className="text-amber-200">{r.reason}</span>
                      {r.messageText ? <span className="text-slate-400"> (“{r.messageText}”)</span> : null}
                    </div>
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: RANKED ELO & COMPETITIVE SEASONS */}
      {subTab === 'ranked' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form
            onSubmit={handleSaveRankedConfig}
            className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Shield className="h-4 w-4" />
              <span>Server-Authoritative ELO &amp; Timing Rules</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-300">Initial ELO</span>
                <input
                  type="number"
                  min={100}
                  max={3000}
                  value={eloForm.initialElo ?? 1000}
                  onChange={(e) => setEloForm((f) => ({ ...f, initialElo: Number(e.target.value) }))}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300">K-Factor</span>
                <input
                  type="number"
                  min={8}
                  max={64}
                  value={eloForm.kFactor ?? 32}
                  onChange={(e) => setEloForm((f) => ({ ...f, kFactor: Number(e.target.value) }))}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300">ELO Floor</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={eloForm.floorElo ?? 100}
                  onChange={(e) => setEloForm((f) => ({ ...f, floorElo: Number(e.target.value) }))}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300">Disconnect Grace (ms)</span>
                <input
                  type="number"
                  min={1000}
                  max={180000}
                  step={1000}
                  value={eloForm.disconnectGraceMs ?? 45000}
                  onChange={(e) =>
                    setEloForm((f) => ({ ...f, disconnectGraceMs: Number(e.target.value) }))
                  }
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-300">Queue Timeout (ms)</span>
                <input
                  type="number"
                  min={15000}
                  max={600000}
                  step={5000}
                  value={eloForm.queueTimeoutMs ?? 120000}
                  onChange={(e) =>
                    setEloForm((f) => ({ ...f, queueTimeoutMs: Number(e.target.value) }))
                  }
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
                />
              </label>
            </div>
            <button
              type="submit"
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Save className="h-3.5 w-3.5" /> Save Ranked Config
            </button>
          </form>

          <form
            onSubmit={handleStartNewSeason}
            className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Crown className="h-4 w-4" />
              <span>Start New Competitive Season</span>
            </div>
            {monitor && (
              <div className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
                Active Season: <span className="font-bold text-white">{monitor.activeSeason.name}</span>
              </div>
            )}
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-300">New Season Name</span>
                <input
                  type="text"
                  value={seasonName}
                  onChange={(e) => setSeasonName(e.target.value)}
                  placeholder="e.g. Season 2: Crystal Aurora"
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300">Description</span>
                <input
                  type="text"
                  value={seasonDesc}
                  onChange={(e) => setSeasonDesc(e.target.value)}
                  placeholder="Seasonal theme & champion reward overview"
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-300">Duration (Days)</span>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={seasonDurationDays}
                  onChange={(e) => setSeasonDurationDays(Number(e.target.value))}
                  className="min-h-[38px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
                />
              </label>
              <label className="flex items-center gap-2 pt-1 text-slate-200">
                <input
                  type="checkbox"
                  checked={seasonSoftReset}
                  onChange={(e) => setSeasonSoftReset(e.target.checked)}
                />
                <span>Apply ELO soft-reset toward baseline (career stats &amp; peak ELO preserved)</span>
              </label>
            </div>
            <button
              type="submit"
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              <Plus className="h-3.5 w-3.5" /> Launch New Season
            </button>
          </form>
        </div>
      )}

      {/* SUB-TAB 4: TOURNAMENT MANAGER */}
      {subTab === 'tournaments' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTournament}
            className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-3"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Create Online Tournament (Draft / Publish Gated)
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <input
                type="text"
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Tournament Name"
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950 px-3 text-white sm:col-span-2"
              />
              <select
                value={tFormat}
                onChange={(e) => setTFormat(e.target.value as TournamentFormat)}
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950 px-3 text-white"
              >
                <option value="single_elimination">Single Elimination</option>
                <option value="double_elimination">Double Elimination</option>
                <option value="round_robin">Round Robin</option>
              </select>
              <input
                type="number"
                min={2}
                max={32}
                value={tMaxPlayers}
                onChange={(e) => setTMaxPlayers(Number(e.target.value))}
                placeholder="Max Players"
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
              />
              <input
                type="text"
                value={tDesc}
                onChange={(e) => setTDesc(e.target.value)}
                placeholder="Description"
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950 px-3 text-white sm:col-span-2"
              />
              <input
                type="number"
                min={0}
                value={tRewardFirst}
                onChange={(e) => setTRewardFirst(Number(e.target.value))}
                placeholder="Champion Bits"
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
              />
              <input
                type="number"
                min={0}
                value={tRewardPart}
                onChange={(e) => setTRewardPart(Number(e.target.value))}
                placeholder="Participant Bits"
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-white"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={tPublishNow}
                  onChange={(e) => setTPublishNow(e.target.checked)}
                />
                <span>Publish immediately (otherwise saved as hidden Draft)</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Min Players:</span>
                <input
                  type="number"
                  min={2}
                  max={tMaxPlayers}
                  value={tMinPlayers}
                  onChange={(e) => setTMinPlayers(Number(e.target.value))}
                  className="min-h-[34px] w-16 rounded-lg border border-white/15 bg-slate-950 px-2 font-mono-num text-xs text-white"
                />
                <button
                  type="submit"
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" /> Create Tournament
                </button>
              </div>
            </div>
          </form>

          <div className="space-y-2.5">
            {tournaments.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121633] p-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{t.name}</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                      {t.status}
                    </span>
                    <span className="text-[10px] text-slate-400">{t.format}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
                    Participants: {t.participants.length}/{t.maxParticipants} (min {t.minParticipants}) · Prize: {t.rewardBitsFirst} Bits
                    {t.championDisplayName ? ` · Champion: ${t.championDisplayName}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {t.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleTournamentAction(t.id, { status: 'upcoming' }, 'Publish')
                      }
                      className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <Check className="h-3 w-3" /> Publish
                    </button>
                  )}
                  {t.status === 'upcoming' && (
                    <button
                      type="button"
                      disabled={t.participants.length < t.minParticipants}
                      onClick={() =>
                        void handleTournamentAction(t.id, { startBracket: true }, 'Start Bracket')
                      }
                      className="flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                    >
                      <Trophy className="h-3 w-3" /> Start Bracket
                    </button>
                  )}
                  {t.status !== 'cancelled' && t.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleTournamentAction(t.id, { status: 'cancelled' }, 'Cancel')
                      }
                      className="flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                    >
                      <XCircle className="h-3 w-3" /> Cancel
                    </button>
                  )}
                  {t.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleTournamentAction(t.id, { status: 'archived' }, 'Archive')
                      }
                      className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10"
                    >
                      Archive
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 5: MULTIPLAYER ACHIEVEMENTS CATALOG */}
      {subTab === 'achievements' && (
        <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Server-Authoritative Multiplayer Achievements ({mpAchievements.length})
          </div>
          <p className="text-xs text-slate-400">
            Evaluated and granted idempotently on verified match completion, tournament victory, and rank milestones.
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {mpAchievements.map((ach) => {
              const linkedTitle = PROFILE_TITLES.find((t) =>
                t.unlockHint.toLowerCase().includes(ach.title.toLowerCase())
              );
              return (
                <div
                  key={ach.id}
                  className="rounded-xl border border-white/10 bg-slate-950/65 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white">{ach.title}</span>
                    <span className="font-mono-num text-[11px] font-bold text-amber-300">
                      +{ach.rewardBits} Bits
                    </span>
                  </div>
                  <div className="text-slate-300">{ach.description}</div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-mono-num">{ach.id}</span>
                    {linkedTitle && (
                      <span className="text-sky-300">Unlocks Title: {linkedTitle.label}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
