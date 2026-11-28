import React, { useEffect, useState } from 'react';
import { Award, Check, Crown, Play, RefreshCw, Swords, Trophy, Users } from 'lucide-react';
import {
  fetchTournamentsList,
  launchTournamentMatchRoomApi,
  registerForTournamentApi,
  withdrawFromTournamentApi,
} from '../../multiplayer/multiplayerApiClient';
import { getNpcById } from '../../data/characters/npcs';
import { NpcPortrait } from '../NpcPortrait';
import type {
  TournamentChampionHistoryEntry,
  TournamentMatchNode,
  TournamentRecord,
} from '../../types/multiplayerHub';

interface LocalCupBracketSlot {
  id: string;
  round: 1 | 2 | 3;
  opponentName: string;
  opponentNpcId: string;
  difficulty: string;
  won: boolean | null;
}

interface TournamentsHubPanelProps {
  currentUserId?: string;
  isSignedIn: boolean;
  hasLegalDeck: boolean;
  localCupBracket: LocalCupBracketSlot[];
  canClaimLocalCupPrize: boolean;
  isClaimingLocalCupPrize?: boolean;
  onStartLocalCupRound: (opponentNpcId: string, difficulty: string) => void;
  onClaimLocalCupPrize: () => void;
  onJoinTournamentRoom: (roomCode: string) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onViewProfile: (userId: string) => void;
}

const FORMAT_LABELS: Record<TournamentRecord['format'], string> = {
  single_elimination: 'Single Elimination',
  double_elimination: 'Double Elimination',
  round_robin: 'Round Robin',
};

export const TournamentsHubPanel: React.FC<TournamentsHubPanelProps> = ({
  currentUserId,
  isSignedIn,
  hasLegalDeck,
  localCupBracket,
  canClaimLocalCupPrize,
  isClaimingLocalCupPrize = false,
  onStartLocalCupRound,
  onClaimLocalCupPrize,
  onJoinTournamentRoom,
  onOpenAuth,
  onViewProfile,
}) => {
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [pastChampions, setPastChampions] = useState<TournamentChampionHistoryEntry[]>([]);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'active' | 'completed'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = async () => {
    setLoading(true);
    const res = await fetchTournamentsList();
    setLoading(false);
    if (res.ok) {
      setTournaments(res.tournaments);
      setPastChampions(res.pastChampions);
      if (!selectedId && res.tournaments.length > 0) {
        setSelectedId(res.tournaments[0].id);
      }
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const filtered = tournaments.filter((t) => (filter === 'all' ? true : t.status === filter));
  const selected = filtered.find((t) => t.id === selectedId) ?? filtered[0] ?? null;

  const handleRegister = async (tournamentId: string) => {
    setBusyId(tournamentId);
    setFeedback(null);
    const res = await registerForTournamentApi(tournamentId);
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? res.tournament : t)));
    setFeedback({ ok: true, text: `Registered for ${res.tournament.name}!` });
  };

  const handleWithdraw = async (tournamentId: string) => {
    setBusyId(tournamentId);
    setFeedback(null);
    const res = await withdrawFromTournamentApi(tournamentId);
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? res.tournament : t)));
    setFeedback({ ok: true, text: `Withdrew from ${res.tournament.name}.` });
  };

  const handleLaunchMatch = async (tournament: TournamentRecord, match: TournamentMatchNode) => {
    setBusyId(match.id);
    setFeedback(null);
    const res = await launchTournamentMatchRoomApi(tournament.id, match.id);
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setTournaments((prev) => prev.map((t) => (t.id === tournament.id ? res.tournament : t)));
    onJoinTournamentRoom(res.roomCode);
  };

  const groupedRounds = selected
    ? Array.from(new Set(selected.matches.map((m) => m.round)))
        .sort((a, b) => a - b)
        .map((round) => ({
          round,
          matches: selected.matches.filter((m) => m.round === round),
        }))
    : [];

  return (
    <div className="space-y-5">
      {/* Preserved Local 3-Round AI Harmony Cup */}
      <section className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#1b1642] to-[#141030] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Trophy className="h-4 w-4" />
              <span>Equestria Grand Harmony Cup (Local 3-Round AI Ladder)</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-300">
              Defeat all three escalating Equestrian champions to claim 250 Bits + 2 Booster Packs (zero Ranked ELO impact).
            </p>
          </div>
          {canClaimLocalCupPrize && (
            <button
              type="button"
              disabled={isClaimingLocalCupPrize}
              onClick={onClaimLocalCupPrize}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Award className="h-4 w-4" />
              <span>{isClaimingLocalCupPrize ? 'Claiming...' : 'Claim 250 Bits + 2 Packs!'}</span>
            </button>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {localCupBracket.map((slot) => {
            const slotNpc = getNpcById(slot.opponentNpcId);
            return (
              <div
                key={slot.id}
                className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
                  slot.won
                    ? 'border-emerald-400/40 bg-emerald-950/25'
                    : 'border-white/10 bg-slate-950/65'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-[10px] font-bold uppercase text-amber-300">
                      Round {slot.round}
                    </span>
                    {slot.won && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                        <Check className="h-3 w-3" /> Defeated
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2.5">
                    {slotNpc && <NpcPortrait npc={slotNpc} size="sm" />}
                    <div className="min-w-0">
                      <div className="truncate font-bold text-white">{slot.opponentName}</div>
                      <div className="text-[11px] text-slate-400">Difficulty: {slot.difficulty}</div>
                    </div>
                  </div>
                </div>
              {!slot.won && (
                <button
                  type="button"
                  disabled={!hasLegalDeck}
                  onClick={() => onStartLocalCupRound(slot.opponentNpcId, slot.difficulty)}
                  className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <Swords className="h-3.5 w-3.5" />
                  <span>Battle</span>
                </button>
              )}
            </div>
            );
          })}
        </div>
      </section>

      {/* Online Multiplayer Tournaments */}
      <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Crown className="h-4 w-4 text-amber-400" />
            <span>Online Harmony Cup Tournaments</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'upcoming', 'active', 'completed'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold capitalize transition ${
                  filter === f
                    ? 'bg-sky-500 text-slate-950'
                    : 'border border-white/10 bg-white/5 text-slate-300 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void refresh()}
              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] text-slate-300 hover:bg-white/10"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              feedback.ok
                ? 'border-emerald-400/35 bg-emerald-950/30 text-emerald-200'
                : 'border-rose-400/35 bg-rose-950/30 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-slate-950/45 p-6 text-center text-xs text-slate-400">
            No {filter === 'all' ? 'published' : filter} online tournaments right now. Check back soon or create one in Developer Mode!
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            {/* Tournament Selector List */}
            <div className="space-y-2">
              {filtered.map((t) => {
                const isSelected = selected?.id === t.id;
                const registered = Boolean(currentUserId && t.participants.some((p) => p.userId === currentUserId));
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-amber-400/55 bg-amber-500/15'
                        : 'border-white/10 bg-slate-950/65 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-white">{t.name}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          t.status === 'active'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : t.status === 'upcoming'
                              ? 'bg-sky-500/20 text-sky-200'
                              : 'bg-slate-600/30 text-slate-300'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{FORMAT_LABELS[t.format]}</span>
                      <span className="font-mono-num">
                        {t.participants.length}/{t.maxParticipants}
                      </span>
                    </div>
                    {registered && (
                      <div className="mt-1 text-[10px] font-semibold text-emerald-300">Registered</div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Tournament Details & Interactive Bracket */}
            {selected && (
              <div className="rounded-xl border border-white/10 bg-slate-950/75 p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="font-display text-lg font-bold text-white">{selected.name}</h4>
                    <p className="mt-0.5 text-xs text-slate-300">{selected.description}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded bg-white/5 px-2 py-0.5 text-slate-200">
                        {FORMAT_LABELS[selected.format]}
                      </span>
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono-num text-amber-200">
                        1st Prize: {selected.rewardBitsFirst} Bits
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-white/5 px-2 py-0.5 font-mono-num text-slate-300">
                        <Users className="h-3 w-3" />
                        {selected.participants.length}/{selected.maxParticipants} Duelists
                      </span>
                    </div>
                  </div>

                  {selected.status === 'upcoming' && (
                    <div>
                      {!isSignedIn ? (
                        <button
                          type="button"
                          onClick={() => onOpenAuth('login')}
                          className="min-h-[40px] rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          Sign In to Register
                        </button>
                      ) : selected.participants.some((p) => p.userId === currentUserId) ? (
                        <button
                          type="button"
                          disabled={busyId === selected.id}
                          onClick={() => void handleWithdraw(selected.id)}
                          className="min-h-[40px] rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                        >
                          Withdraw
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            busyId === selected.id || selected.participants.length >= selected.maxParticipants
                          }
                          onClick={() => void handleRegister(selected.id)}
                          className="min-h-[40px] rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
                        >
                          {selected.participants.length >= selected.maxParticipants
                            ? 'Tournament Full'
                            : 'Register Now'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {selected.championDisplayName && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
                    <Award className="h-4 w-4 text-amber-300" />
                    <span>
                      Champion Crowned: <strong className="text-white">{selected.championDisplayName}</strong>
                    </span>
                  </div>
                )}

                {/* Participants */}
                {selected.participants.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Registered Duelists ({selected.participants.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selected.participants.map((p) => (
                        <button
                          key={p.userId}
                          type="button"
                          onClick={() => onViewProfile(p.userId)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:border-sky-400/50 ${
                            p.eliminated
                              ? 'border-white/5 bg-white/5 text-slate-500 line-through'
                              : 'border-white/10 bg-[#171436] text-white'
                          }`}
                        >
                          #{p.seed ?? '—'} {p.displayName}{' '}
                          <span className="font-mono-num text-[10px] text-amber-300">({p.eloAtEntry})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bracket / Match Schedule */}
                {groupedRounds.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                      Tournament Bracket &amp; Matches
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {groupedRounds.map(({ round, matches }) => (
                        <div key={round} className="space-y-2 rounded-xl border border-white/10 bg-[#171436]/80 p-3">
                          <div className="text-[11px] font-bold text-amber-300">Round {round}</div>
                          {matches.map((m) => {
                            const isMyMatch =
                              Boolean(currentUserId) &&
                              (m.player0UserId === currentUserId || m.player1UserId === currentUserId);
                            const canPlay =
                              selected.status === 'active' &&
                              isMyMatch &&
                              m.status !== 'completed' &&
                              Boolean(m.player0UserId && m.player1UserId) &&
                              hasLegalDeck;

                            return (
                              <div
                                key={m.id}
                                className="rounded-lg border border-white/10 bg-slate-950/80 p-2.5 text-xs space-y-1.5"
                              >
                                <div className="flex items-center justify-between text-[10px] text-slate-400">
                                  <span>
                                    Match #{m.position + 1} ({m.bracket})
                                  </span>
                                  <span className="uppercase">{m.status}</span>
                                </div>
                                <div className="space-y-0.5">
                                  <div
                                    className={`flex items-center justify-between ${
                                      m.winnerUserId && m.winnerUserId === m.player0UserId
                                        ? 'font-bold text-emerald-300'
                                        : 'text-slate-200'
                                    }`}
                                  >
                                    <span>{m.player0Name ?? 'TBD'}</span>
                                    {m.winnerUserId === m.player0UserId && <Check className="h-3 w-3" />}
                                  </div>
                                  <div
                                    className={`flex items-center justify-between ${
                                      m.winnerUserId && m.winnerUserId === m.player1UserId
                                        ? 'font-bold text-emerald-300'
                                        : 'text-slate-200'
                                    }`}
                                  >
                                    <span>{m.player1Name ?? (m.status === 'completed' || m.status === 'bye' ? 'BYE' : 'TBD')}</span>
                                    {m.winnerUserId === m.player1UserId && <Check className="h-3 w-3" />}
                                  </div>
                                </div>
                                {canPlay && (
                                  <button
                                    type="button"
                                    disabled={busyId === m.id}
                                    onClick={() => void handleLaunchMatch(selected, m)}
                                    className="mt-1 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                                  >
                                    <Play className="h-3.5 w-3.5" />
                                    <span>
                                      {m.roomCode ? `Join Match Room (${m.roomCode})` : 'Launch Bracket Match'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Past Tournament Champions Hall of Fame */}
      {pastChampions.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <Award className="h-4 w-4" />
            <span>Past Harmony Cup Champions</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {pastChampions.slice(0, 6).map((c) => (
              <div
                key={`${c.tournamentId}-${c.completedAt}`}
                className="rounded-xl border border-amber-400/20 bg-slate-950/75 p-3 text-xs"
              >
                <div className="font-bold text-amber-200">{c.tournamentName}</div>
                <button
                  type="button"
                  onClick={() => onViewProfile(c.championUserId)}
                  className="mt-0.5 font-display text-sm font-bold text-white hover:underline"
                >
                  {c.championDisplayName}
                </button>
                <div className="mt-1 text-[10px] text-slate-400">
                  {FORMAT_LABELS[c.format]} · {c.participantCount} players ·{' '}
                  {new Date(c.completedAt).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
