import React, { useEffect, useState } from 'react';
import { Clock, History, RefreshCw, Swords, User } from 'lucide-react';
import { fetchMultiplayerMatchHistory } from '../../multiplayer/multiplayerApiClient';
import type { VerifiedMatchMode, VerifiedMatchRecord } from '../../types/multiplayerHub';

interface MatchHistoryPanelProps {
  currentUserId?: string;
  onViewProfile: (userId: string) => void;
  onInviteRematch?: (opponentUserId: string) => Promise<boolean>;
}

const MODE_TABS: Array<{ id: VerifiedMatchMode | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'ranked', label: 'Ranked' },
  { id: 'casual', label: 'Casual' },
  { id: 'custom', label: 'Custom' },
  { id: 'private', label: 'Private' },
  { id: 'tournament', label: 'Tournament' },
];

function formatDuration(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

export const MatchHistoryPanel: React.FC<MatchHistoryPanelProps> = ({
  currentUserId,
  onViewProfile,
  onInviteRematch,
}) => {
  const [mode, setMode] = useState<VerifiedMatchMode | 'all'>('all');
  const [matches, setMatches] = useState<VerifiedMatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const loadHistory = async (selectedMode: VerifiedMatchMode | 'all') => {
    setLoading(true);
    setError(null);
    const res = await fetchMultiplayerMatchHistory({ mode: selectedMode, limit: 40 });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMatches(res.matches);
  };

  useEffect(() => {
    void loadHistory(mode);
  }, [mode]);

  return (
    <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <History className="h-4 w-4 text-sky-400" />
          <span>Verified Match History</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {MODE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                mode === t.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-white/10 bg-white/5 text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadHistory(mode)}
            className="flex min-h-[32px] items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] text-slate-300 hover:bg-white/10"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!loading && matches.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/45 p-6 text-center space-y-1">
          <div className="text-xs font-semibold text-white">No Verified Online Matches Yet</div>
          <p className="text-[11px] text-slate-400">
            Completed Casual, Ranked, Custom, and Tournament matches are automatically recorded here by the server.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {matches.map((m) => {
            const mySeatIdx = currentUserId
              ? m.players.findIndex((p) => p.userId === currentUserId)
              : -1;
            const me = mySeatIdx >= 0 ? m.players[mySeatIdx] : m.players[0];
            const opp = mySeatIdx >= 0 ? m.players[mySeatIdx === 0 ? 1 : 0] : m.players[1];
            const isWin = mySeatIdx >= 0 && m.winnerSeat === mySeatIdx;
            const isLoss = mySeatIdx >= 0 && m.winnerSeat !== null && m.winnerSeat !== mySeatIdx;
            const outcomeLabel =
              mySeatIdx < 0
                ? m.winnerSeat !== null
                  ? `${m.players[m.winnerSeat].displayName} Won`
                  : 'Draw'
                : isWin
                  ? 'Victory'
                  : isLoss
                    ? 'Defeat'
                    : 'Draw';

            return (
              <div
                key={m.matchId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/75 p-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isWin
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : isLoss
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-sky-500/20 text-sky-200'
                      }`}
                    >
                      {outcomeLabel}
                    </span>
                    <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] font-semibold capitalize text-amber-200">
                      {m.mode}
                    </span>
                    {m.tournamentName && (
                      <span className="rounded bg-purple-500/20 px-2 py-0.5 text-[10px] font-semibold text-purple-200">
                        {m.tournamentName}
                      </span>
                    )}
                    <span className="font-bold text-white">
                      {mySeatIdx >= 0 ? `vs ${opp.displayName}` : `${m.players[0].displayName} vs ${m.players[1].displayName}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400">
                    <span>Deck: {me.deckName}</span>
                    <span>· {m.turns} turns</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {formatDuration(m.durationSec)}
                    </span>
                    <span>· {new Date(m.endedAt).toLocaleString()}</span>
                    {me.eloDelta !== undefined && me.eloDelta !== 0 && (
                      <span
                        className={`font-mono-num font-bold ${
                          me.eloDelta > 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {me.eloDelta > 0 ? `+${me.eloDelta}` : me.eloDelta} ELO ({me.eloAfter})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {opp.userId && (
                    <button
                      type="button"
                      onClick={() => onViewProfile(opp.userId!)}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                    >
                      <User className="h-3.5 w-3.5" />
                      <span>Profile</span>
                    </button>
                  )}
                  {opp.userId && onInviteRematch && mySeatIdx >= 0 && (
                    <button
                      type="button"
                      disabled={invitingId === opp.userId}
                      onClick={async () => {
                        setInvitingId(opp.userId!);
                        await onInviteRematch(opp.userId!);
                        setInvitingId(null);
                      }}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>Challenge</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
