import React, { useEffect, useState } from 'react';
import { Award, Calendar, Crown, RefreshCw, Shield, TrendingUp, Trophy } from 'lucide-react';
import { fetchMultiplayerLeaderboard } from '../../multiplayer/multiplayerApiClient';
import type {
  CompetitiveSeasonRecord,
  CompetitiveSeasonStanding,
  PlayerCompetitiveStats,
  RankedEloConfig,
} from '../../types/multiplayerHub';

interface RankingsSeasonPanelProps {
  currentUserId?: string;
  myCompetitive: PlayerCompetitiveStats | null;
  onViewProfile: (userId: string) => void;
}

export const RankingsSeasonPanel: React.FC<RankingsSeasonPanelProps> = ({
  currentUserId,
  myCompetitive,
  onViewProfile,
}) => {
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [seasons, setSeasons] = useState<CompetitiveSeasonRecord[]>([]);
  const [activeSeason, setActiveSeason] = useState<CompetitiveSeasonRecord | null>(null);
  const [eloConfig, setEloConfig] = useState<RankedEloConfig | null>(null);
  const [leaderboard, setLeaderboard] = useState<CompetitiveSeasonStanding[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRankings = async (seasonId?: string) => {
    setLoading(true);
    setError(null);
    const res = await fetchMultiplayerLeaderboard(seasonId || undefined);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSeasons(res.seasons);
    setActiveSeason(res.activeSeason);
    setEloConfig(res.eloConfig);
    setLeaderboard(res.leaderboard);
    if (!seasonId) {
      setSelectedSeasonId(res.activeSeason.id);
    }
  };

  useEffect(() => {
    void loadRankings(selectedSeasonId || undefined);
  }, [selectedSeasonId]);

  const viewingSeason = seasons.find((s) => s.id === selectedSeasonId) ?? activeSeason;
  const tiers = eloConfig?.tiers ?? [];
  const sortedTiers = [...tiers].sort((a, b) => a.minElo - b.minElo);
  const myElo = myCompetitive?.currentElo ?? eloConfig?.initialElo ?? 1000;
  const currentTier =
    [...sortedTiers].reverse().find((t) => myElo >= t.minElo) ?? sortedTiers[0];
  const nextTier = sortedTiers.find((t) => t.minElo > myElo) ?? null;

  return (
    <div className="space-y-4">
      {/* Season Header & Personal Standing */}
      <section className="rounded-2xl border border-amber-400/30 bg-[#171436] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Crown className="h-4 w-4" />
              <span>Competitive Season Ladder</span>
            </div>
            <h3 className="mt-1 font-display text-xl font-bold text-white">
              {viewingSeason?.name ?? 'Loading Season...'}
            </h3>
            {viewingSeason?.description && (
              <p className="mt-0.5 text-xs text-slate-300">{viewingSeason.description}</p>
            )}
            {viewingSeason && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-sky-400" />
                  {new Date(viewingSeason.startDate).toLocaleDateString()} —{' '}
                  {new Date(viewingSeason.endDate).toLocaleDateString()}
                </span>
                <span
                  className={`rounded px-2 py-0.5 font-bold uppercase text-[10px] ${
                    viewingSeason.status === 'active'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-600/30 text-slate-300'
                  }`}
                >
                  {viewingSeason.status}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {seasons.length > 1 && (
              <select
                value={selectedSeasonId}
                onChange={(e) => setSelectedSeasonId(e.target.value)}
                className="min-h-[38px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void loadRankings(selectedSeasonId || undefined)}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* My Ranked Standing Strip */}
        <div className="grid gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-amber-400/25 bg-slate-950/75 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Your ELO &amp; Tier</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-amber-300">
              {myElo}{' '}
              <span className="text-xs font-semibold text-white">
                ({currentTier?.name ?? 'Bronze'})
              </span>
            </div>
            {nextTier && (
              <div className="mt-0.5 text-[10px] text-slate-400">
                {nextTier.minElo - myElo} ELO to {nextTier.name}
              </div>
            )}
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Peak Rating</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-sky-300">
              {myCompetitive?.peakElo ?? myElo}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">Career Highest</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Ranked Record</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-emerald-300">
              {myCompetitive?.rankedWins ?? 0}W -{' '}
              {Math.max(0, (myCompetitive?.rankedMatches ?? 0) - (myCompetitive?.rankedWins ?? 0))}L
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">
              {myCompetitive?.rankedMatches ?? 0} verified ranked matches
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Streak (Now / Best)</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-purple-300">
              {myCompetitive?.currentWinStreak ?? 0} / {myCompetitive?.bestWinStreak ?? 0}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">Ranked &amp; Online</div>
          </div>
        </div>

        {/* Tier Thresholds Strip */}
        {sortedTiers.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {sortedTiers.map((tier, idx) => {
              const next = sortedTiers[idx + 1];
              return (
              <div
                key={tier.id}
                className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/70 px-2.5 py-1 text-[11px]"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: tier.colorHex }} />
                <span className="font-bold text-white">{tier.name}</span>
                <span className="font-mono-num text-slate-400">
                  {tier.minElo}
                  {next ? `–${next.minElo - 1}` : '+'}
                </span>
              </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Leaderboard Table */}
      <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span>Seasonal Leaderboard ({leaderboard.length})</span>
          </div>
          <span className="text-[11px] text-slate-400">
            ELO updates strictly from verified Ranked matches
          </span>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-400/35 bg-rose-950/30 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {!loading && leaderboard.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/45 p-6 text-center space-y-1.5">
            <TrendingUp className="mx-auto h-6 w-6 text-slate-400" />
            <div className="text-xs font-semibold text-white">No Ranked Standings Recorded Yet</div>
            <p className="text-[11px] text-slate-400">
              Complete a Ranked Queue match in the Arena to place on the {viewingSeason?.name ?? 'Season'} leaderboard.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Duelist</th>
                  <th className="py-2 pr-3">Tier</th>
                  <th className="py-2 pr-3 text-right">ELO</th>
                  <th className="py-2 pr-3 text-right">W-L</th>
                  <th className="py-2 text-right">Win %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {leaderboard.map((row) => {
                  const isMe = Boolean(currentUserId && row.userId === currentUserId);
                  return (
                    <tr
                      key={row.userId}
                      className={`transition hover:bg-white/5 ${isMe ? 'bg-amber-500/10' : ''}`}
                    >
                      <td className="py-2.5 pr-3 font-mono-num font-bold text-amber-300">
                        #{row.rank}
                      </td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => onViewProfile(row.userId)}
                          className="font-bold text-white hover:text-sky-300 hover:underline text-left"
                        >
                          {row.displayName}
                          {isMe && <span className="ml-1.5 text-[10px] text-amber-300">(You)</span>}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1 rounded bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                          <Shield className="h-3 w-3 text-amber-300" />
                          {row.rankTierName}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-num font-bold text-amber-200">
                        {row.elo}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-num text-slate-300">
                        {row.wins}-{row.losses}
                      </td>
                      <td className="py-2.5 text-right font-mono-num font-semibold text-emerald-300">
                        {row.winRate}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {viewingSeason?.championDisplayName && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-100">
            <Award className="h-4 w-4 text-amber-300" />
            <span>
              Season Champion: <strong className="text-white">{viewingSeason.championDisplayName}</strong>
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
