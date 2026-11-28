import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cardDB } from '../data/cards/cardDatabase.ts';
import type {
  CompetitiveSeasonRecord,
  CompetitiveSeasonStanding,
  MultiplayerErrorLogEntry,
  PlayerCompetitiveStats,
  RankedEloConfig,
  RankTierDef,
  TournamentChampionHistoryEntry,
  TournamentFormat,
  TournamentMatchNode,
  TournamentParticipant,
  TournamentRecord,
  TournamentStanding,
  TournamentStatus,
  VerifiedMatchMode,
  VerifiedMatchPlayerSnapshot,
  VerifiedMatchRecord,
} from '../types/multiplayerHub.ts';

export const DEFAULT_RANK_TIERS: RankTierDef[] = [
  { id: 'bronze', name: 'Bronze', minElo: 0, colorHex: '#cd7f32', badgeClass: 'border-amber-700/60 bg-amber-950/60 text-amber-300' },
  { id: 'silver', name: 'Silver', minElo: 1050, colorHex: '#cbd5e1', badgeClass: 'border-slate-300/45 bg-slate-800/70 text-slate-100' },
  { id: 'gold', name: 'Gold', minElo: 1200, colorHex: '#fbbf24', badgeClass: 'border-amber-400/60 bg-amber-500/20 text-amber-200' },
  { id: 'platinum', name: 'Platinum', minElo: 1350, colorHex: '#38bdf8', badgeClass: 'border-sky-400/60 bg-sky-500/20 text-sky-200' },
  { id: 'diamond', name: 'Diamond', minElo: 1500, colorHex: '#a78bfa', badgeClass: 'border-violet-400/60 bg-violet-500/20 text-violet-200' },
  { id: 'master', name: 'Master', minElo: 1700, colorHex: '#f472b6', badgeClass: 'border-pink-400/60 bg-pink-500/20 text-pink-200' },
  { id: 'grandmaster', name: 'Grandmaster', minElo: 1900, colorHex: '#fde047', badgeClass: 'border-yellow-300/75 bg-yellow-500/25 text-yellow-100' },
];

export const DEFAULT_RANKED_ELO_CONFIG: RankedEloConfig = {
  initialElo: 1000,
  kFactor: 32,
  floorElo: 100,
  softResetFactor: 0.5,
  disconnectGraceMs: 90_000,
  queueTimeoutMs: 5 * 60_000,
  tiers: DEFAULT_RANK_TIERS,
};

interface StoredPlayerCompetitiveRecord {
  userId: string;
  displayName: string;
  currentElo: number;
  peakElo: number;
  seasonId: string;
  seasonElo: number;
  seasonPeakElo: number;
  seasonWins: number;
  seasonLosses: number;
  seasonDraws: number;
  totalMpMatches: number;
  mpWins: number;
  mpLosses: number;
  mpDraws: number;
  rankedMatches: number;
  rankedWins: number;
  currentWinStreak: number;
  currentLossStreak: number;
  bestWinStreak: number;
  deckUsageCounts: Record<string, number>;
  cardUsageCounts: Record<string, number>;
  tournamentsEntered: number;
  tournamentsWon: number;
  updatedAt: number;
}

interface MultiplayerDatabaseShape {
  version: number;
  eloConfig: RankedEloConfig;
  seasons: CompetitiveSeasonRecord[];
  activeSeasonId: string;
  players: Record<string, StoredPlayerCompetitiveRecord>;
  matches: VerifiedMatchRecord[];
  processedMatchIds: string[];
  tournaments: TournamentRecord[];
  pastChampions: TournamentChampionHistoryEntry[];
  recentErrors: MultiplayerErrorLogEntry[];
}

let customDataDir: string | null = null;
let dbCache: MultiplayerDatabaseShape | null = null;

function getDataPaths(): { dir: string; file: string } {
  const envDir = process.env.LOE_DATA_DIR ? path.resolve(process.env.LOE_DATA_DIR) : null;
  const dir = customDataDir ?? envDir ?? path.resolve(process.cwd(), '.data');
  return { dir, file: path.join(dir, 'multiplayer-hub.json') };
}

export function setMultiplayerStoreDataDirForTests(dir: string | null): void {
  customDataDir = dir;
  dbCache = null;
}

function createDefaultSeason(now = Date.now()): CompetitiveSeasonRecord {
  const ninetyDays = 90 * 24 * 60 * 60 * 1000;
  return {
    id: 'season-1',
    number: 1,
    name: 'Season 1: Dawn of Harmony',
    description: 'Inaugural Legends of Equestria competitive ranked ladder season.',
    startDate: now,
    endDate: now + ninetyDays,
    status: 'active',
    createdAt: now,
  };
}

function createInitialDb(): MultiplayerDatabaseShape {
  const season = createDefaultSeason();
  return {
    version: 1,
    eloConfig: structuredClone(DEFAULT_RANKED_ELO_CONFIG),
    seasons: [season],
    activeSeasonId: season.id,
    players: {},
    matches: [],
    processedMatchIds: [],
    tournaments: [],
    pastChampions: [],
    recentErrors: [],
  };
}

function persistToDisk(data: MultiplayerDatabaseShape): void {
  const { dir, file } = getDataPaths();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpFile = `${file}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
}

function ensureLoaded(): MultiplayerDatabaseShape {
  if (dbCache) return dbCache;
  const { dir, file } = getDataPaths();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<MultiplayerDatabaseShape>;
      const fallback = createInitialDb();
      const tiers =
        Array.isArray(parsed.eloConfig?.tiers) && parsed.eloConfig.tiers.length > 0
          ? [...parsed.eloConfig.tiers].sort((a, b) => a.minElo - b.minElo)
          : fallback.eloConfig.tiers;
      const seasons =
        Array.isArray(parsed.seasons) && parsed.seasons.length > 0 ? parsed.seasons : fallback.seasons;
      const activeSeasonId =
        typeof parsed.activeSeasonId === 'string' && seasons.some((s) => s.id === parsed.activeSeasonId)
          ? parsed.activeSeasonId
          : seasons.find((s) => s.status === 'active')?.id ?? seasons[0].id;

      dbCache = {
        version: 1,
        eloConfig: {
          ...fallback.eloConfig,
          ...(parsed.eloConfig ?? {}),
          tiers,
        },
        seasons,
        activeSeasonId,
        players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
        matches: Array.isArray(parsed.matches) ? parsed.matches : [],
        processedMatchIds: Array.isArray(parsed.processedMatchIds) ? parsed.processedMatchIds : [],
        tournaments: Array.isArray(parsed.tournaments) ? parsed.tournaments : [],
        pastChampions: Array.isArray(parsed.pastChampions) ? parsed.pastChampions : [],
        recentErrors: Array.isArray(parsed.recentErrors) ? parsed.recentErrors : [],
      };
    } else {
      dbCache = createInitialDb();
      persistToDisk(dbCache);
    }
  } catch (err) {
    console.error('[MultiplayerStore] Failed reading disk store, initializing fresh store:', err);
    dbCache = createInitialDb();
  }
  return dbCache;
}

// ============================================================================
// RANK TIERS, ELO CALCULATION & CONFIGURATION
// ============================================================================

export function resolveRankTier(elo: number, tiers?: RankTierDef[]): RankTierDef {
  const sorted = [...(tiers && tiers.length > 0 ? tiers : ensureLoaded().eloConfig.tiers)].sort(
    (a, b) => a.minElo - b.minElo
  );
  let matched = sorted[0] ?? DEFAULT_RANK_TIERS[0];
  for (const t of sorted) {
    if (elo >= t.minElo) matched = t;
  }
  return matched;
}

export function calculateEloUpdate(params: {
  ratingA: number;
  ratingB: number;
  scoreA: 1 | 0.5 | 0;
  kFactor?: number;
  floorElo?: number;
}): { newRatingA: number; newRatingB: number; deltaA: number; deltaB: number } {
  const cfg = ensureLoaded().eloConfig;
  const k = Math.max(4, Math.min(100, params.kFactor ?? cfg.kFactor));
  const floor = Math.max(0, params.floorElo ?? cfg.floorElo);
  const expectedA = 1 / (1 + Math.pow(10, (params.ratingB - params.ratingA) / 400));
  const expectedB = 1 - expectedA;
  const scoreB = 1 - params.scoreA;

  const rawDeltaA = Math.round(k * (params.scoreA - expectedA));
  const rawDeltaB = Math.round(k * (scoreB - expectedB));

  const newRatingA = Math.max(floor, params.ratingA + rawDeltaA);
  const newRatingB = Math.max(floor, params.ratingB + rawDeltaB);
  return {
    newRatingA,
    newRatingB,
    deltaA: newRatingA - params.ratingA,
    deltaB: newRatingB - params.ratingB,
  };
}

export function getRankedEloConfig(): RankedEloConfig {
  return structuredClone(ensureLoaded().eloConfig);
}

export function updateRankedEloConfig(patch: Partial<RankedEloConfig>): { ok: true; config: RankedEloConfig } | { ok: false; error: string } {
  const db = ensureLoaded();
  const next: RankedEloConfig = { ...db.eloConfig };

  if (typeof patch.initialElo === 'number') {
    if (!Number.isFinite(patch.initialElo) || patch.initialElo < 100 || patch.initialElo > 4000) {
      return { ok: false, error: 'Initial ELO must be between 100 and 4000.' };
    }
    next.initialElo = Math.round(patch.initialElo);
  }
  if (typeof patch.kFactor === 'number') {
    if (!Number.isFinite(patch.kFactor) || patch.kFactor < 4 || patch.kFactor > 100) {
      return { ok: false, error: 'K-Factor must be between 4 and 100.' };
    }
    next.kFactor = Math.round(patch.kFactor);
  }
  if (typeof patch.floorElo === 'number') {
    if (!Number.isFinite(patch.floorElo) || patch.floorElo < 0 || patch.floorElo > next.initialElo) {
      return { ok: false, error: 'Floor ELO must be between 0 and Initial ELO.' };
    }
    next.floorElo = Math.round(patch.floorElo);
  }
  if (typeof patch.softResetFactor === 'number') {
    if (!Number.isFinite(patch.softResetFactor) || patch.softResetFactor < 0 || patch.softResetFactor > 1) {
      return { ok: false, error: 'Soft reset factor must be between 0 and 1.' };
    }
    next.softResetFactor = Number(patch.softResetFactor.toFixed(2));
  }
  if (typeof patch.disconnectGraceMs === 'number') {
    if (!Number.isFinite(patch.disconnectGraceMs) || patch.disconnectGraceMs < 5000 || patch.disconnectGraceMs > 600_000) {
      return { ok: false, error: 'Disconnect grace window must be between 5s and 600s.' };
    }
    next.disconnectGraceMs = Math.round(patch.disconnectGraceMs);
  }
  if (typeof patch.queueTimeoutMs === 'number') {
    if (!Number.isFinite(patch.queueTimeoutMs) || patch.queueTimeoutMs < 15_000 || patch.queueTimeoutMs > 1_800_000) {
      return { ok: false, error: 'Queue timeout must be between 15s and 30 minutes.' };
    }
    next.queueTimeoutMs = Math.round(patch.queueTimeoutMs);
  }
  if (Array.isArray(patch.tiers) && patch.tiers.length > 0) {
    const cleaned: RankTierDef[] = [];
    for (const t of patch.tiers) {
      const name = String(t.name ?? '').trim();
      const id = String(t.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '_')).trim();
      const minElo = Number(t.minElo);
      if (!name || !id || !Number.isFinite(minElo) || minElo < 0) {
        return { ok: false, error: 'Each rank tier must have a valid name, id, and non-negative minElo.' };
      }
      cleaned.push({
        id,
        name,
        minElo: Math.round(minElo),
        colorHex: typeof t.colorHex === 'string' && t.colorHex.startsWith('#') ? t.colorHex : '#fbbf24',
        badgeClass:
          typeof t.badgeClass === 'string' && t.badgeClass.trim()
            ? t.badgeClass.trim()
            : 'border-amber-400/60 bg-amber-500/20 text-amber-200',
      });
    }
    cleaned.sort((a, b) => a.minElo - b.minElo);
    next.tiers = cleaned;
  }

  db.eloConfig = next;
  persistToDisk(db);
  return { ok: true, config: structuredClone(next) };
}

function ensurePlayerRecord(
  db: MultiplayerDatabaseShape,
  userId: string,
  displayName?: string
): StoredPlayerCompetitiveRecord {
  const existing = db.players[userId];
  const initElo = db.eloConfig.initialElo;
  if (existing) {
    if (displayName && displayName.trim()) {
      existing.displayName = displayName.trim();
    }
    if (existing.seasonId !== db.activeSeasonId) {
      existing.seasonId = db.activeSeasonId;
      existing.seasonElo = existing.currentElo;
      existing.seasonPeakElo = existing.currentElo;
      existing.seasonWins = 0;
      existing.seasonLosses = 0;
      existing.seasonDraws = 0;
    }
    return existing;
  }
  const fresh: StoredPlayerCompetitiveRecord = {
    userId,
    displayName: displayName?.trim() || 'Duelist',
    currentElo: initElo,
    peakElo: initElo,
    seasonId: db.activeSeasonId,
    seasonElo: initElo,
    seasonPeakElo: initElo,
    seasonWins: 0,
    seasonLosses: 0,
    seasonDraws: 0,
    totalMpMatches: 0,
    mpWins: 0,
    mpLosses: 0,
    mpDraws: 0,
    rankedMatches: 0,
    rankedWins: 0,
    currentWinStreak: 0,
    currentLossStreak: 0,
    bestWinStreak: 0,
    deckUsageCounts: {},
    cardUsageCounts: {},
    tournamentsEntered: 0,
    tournamentsWon: 0,
    updatedAt: Date.now(),
  };
  db.players[userId] = fresh;
  return fresh;
}

export function getPlayerElo(userId: string): number {
  const db = ensureLoaded();
  return db.players[userId]?.currentElo ?? db.eloConfig.initialElo;
}

export function getActiveSeason(): CompetitiveSeasonRecord {
  const db = ensureLoaded();
  return structuredClone(
    db.seasons.find((s) => s.id === db.activeSeasonId) ?? db.seasons[db.seasons.length - 1]
  );
}

export function getAllSeasons(): CompetitiveSeasonRecord[] {
  return structuredClone(ensureLoaded().seasons).sort((a, b) => b.number - a.number);
}

export function getLeaderboard(options?: {
  seasonId?: string;
  limit?: number;
}): CompetitiveSeasonStanding[] {
  const db = ensureLoaded();
  const limit = Math.max(1, Math.min(200, options?.limit ?? 50));
  const targetSeasonId = options?.seasonId || db.activeSeasonId;

  if (targetSeasonId !== db.activeSeasonId) {
    const past = db.seasons.find((s) => s.id === targetSeasonId);
    if (past?.topStandings) {
      return structuredClone(past.topStandings.slice(0, limit));
    }
    return [];
  }

  const rows = Object.values(db.players)
    .filter((p) => p.rankedMatches > 0 || p.totalMpMatches > 0)
    .sort((a, b) => b.currentElo - a.currentElo || b.rankedWins - a.rankedWins || b.mpWins - a.mpWins);

  return rows.slice(0, limit).map((p, idx) => {
    const total = p.seasonWins + p.seasonLosses + p.seasonDraws;
    return {
      rank: idx + 1,
      userId: p.userId,
      displayName: p.displayName,
      elo: p.currentElo,
      peakElo: p.peakElo,
      rankTierName: resolveRankTier(p.currentElo, db.eloConfig.tiers).name,
      wins: p.seasonWins,
      losses: p.seasonLosses,
      draws: p.seasonDraws,
      winRate: total > 0 ? Math.round((p.seasonWins / total) * 100) : 0,
    };
  });
}

export function getPlayerCompetitiveStats(
  userId: string,
  displayName?: string
): PlayerCompetitiveStats {
  const db = ensureLoaded();
  const season = db.seasons.find((s) => s.id === db.activeSeasonId) ?? db.seasons[0];
  const rec = db.players[userId];
  const initElo = db.eloConfig.initialElo;

  if (!rec) {
    const tier = resolveRankTier(initElo, db.eloConfig.tiers);
    return {
      userId,
      displayName: displayName || 'Duelist',
      currentElo: initElo,
      peakElo: initElo,
      rankTier: tier,
      peakRankTier: tier,
      seasonId: season.id,
      seasonName: season.name,
      seasonElo: initElo,
      seasonPeakElo: initElo,
      seasonWins: 0,
      seasonLosses: 0,
      seasonDraws: 0,
      totalMpMatches: 0,
      mpWins: 0,
      mpLosses: 0,
      mpDraws: 0,
      rankedMatches: 0,
      rankedWins: 0,
      winRate: 0,
      currentWinStreak: 0,
      currentLossStreak: 0,
      bestWinStreak: 0,
      favouriteDeckName: null,
      favouriteCardId: null,
      favouriteCardName: null,
      tournamentsEntered: 0,
      tournamentsWon: 0,
      recentMatches: [],
    };
  }

  let favDeck: string | null = null;
  let favDeckCount = 0;
  for (const [dName, count] of Object.entries(rec.deckUsageCounts ?? {})) {
    if (count > favDeckCount) {
      favDeckCount = count;
      favDeck = dName;
    }
  }

  let favCardId: string | null = null;
  let favCardCount = 0;
  for (const [cid, count] of Object.entries(rec.cardUsageCounts ?? {})) {
    if (count > favCardCount) {
      favCardCount = count;
      favCardId = cid;
    }
  }
  const favCardName = favCardId ? cardDB.getCardById(favCardId)?.name ?? favCardId : null;

  const recentMatches = db.matches
    .filter((m) => m.players.some((p) => p.userId === userId))
    .slice(-15)
    .reverse();

  return {
    userId: rec.userId,
    displayName: displayName || rec.displayName,
    currentElo: rec.currentElo,
    peakElo: rec.peakElo,
    rankTier: resolveRankTier(rec.currentElo, db.eloConfig.tiers),
    peakRankTier: resolveRankTier(rec.peakElo, db.eloConfig.tiers),
    seasonId: season.id,
    seasonName: season.name,
    seasonElo: rec.seasonId === season.id ? rec.seasonElo : rec.currentElo,
    seasonPeakElo: rec.seasonId === season.id ? rec.seasonPeakElo : rec.currentElo,
    seasonWins: rec.seasonId === season.id ? rec.seasonWins : 0,
    seasonLosses: rec.seasonId === season.id ? rec.seasonLosses : 0,
    seasonDraws: rec.seasonId === season.id ? rec.seasonDraws : 0,
    totalMpMatches: rec.totalMpMatches,
    mpWins: rec.mpWins,
    mpLosses: rec.mpLosses,
    mpDraws: rec.mpDraws,
    rankedMatches: rec.rankedMatches,
    rankedWins: rec.rankedWins,
    winRate: rec.totalMpMatches > 0 ? Math.round((rec.mpWins / rec.totalMpMatches) * 100) : 0,
    currentWinStreak: rec.currentWinStreak,
    currentLossStreak: rec.currentLossStreak,
    bestWinStreak: rec.bestWinStreak,
    favouriteDeckName: favDeck,
    favouriteCardId: favCardId,
    favouriteCardName: favCardName,
    tournamentsEntered: rec.tournamentsEntered,
    tournamentsWon: rec.tournamentsWon,
    recentMatches,
  };
}

export function getVerifiedMatchHistory(options?: {
  userId?: string;
  mode?: VerifiedMatchMode | 'all';
  limit?: number;
}): VerifiedMatchRecord[] {
  const db = ensureLoaded();
  const limit = Math.max(1, Math.min(200, options?.limit ?? 50));
  let list = db.matches;
  if (options?.userId) {
    list = list.filter((m) => m.players.some((p) => p.userId === options.userId));
  }
  if (options?.mode && options.mode !== 'all') {
    list = list.filter((m) => m.mode === options.mode);
  }
  return structuredClone(list.slice(-limit).reverse());
}

// ============================================================================
// AUTHORITATIVE MATCH COMPLETION & ELO RECORDING
// ============================================================================

export function recordVerifiedMatchOutcome(params: {
  matchId: string;
  roomCode: string;
  mode: VerifiedMatchMode;
  status: 'completed' | 'abandoned' | 'cancelled';
  startedAt: number;
  endedAt: number;
  turns: number;
  winnerSeat: 0 | 1 | null;
  winReason: string;
  tournamentId?: string;
  tournamentName?: string;
  tournamentMatchId?: string;
  players: [
    {
      userId?: string;
      playerId: string;
      displayName: string;
      deckName: string;
      mainCharacterId: string;
      storyStage: number;
    },
    {
      userId?: string;
      playerId: string;
      displayName: string;
      deckName: string;
      mainCharacterId: string;
      storyStage: number;
    }
  ];
}): {
  applied: boolean;
  duplicate: boolean;
  record: VerifiedMatchRecord;
  playerStatsAfter: [PlayerCompetitiveStats | null, PlayerCompetitiveStats | null];
} {
  const db = ensureLoaded();
  const existing = db.matches.find((m) => m.matchId === params.matchId);
  if (existing || db.processedMatchIds.includes(params.matchId)) {
    const fallbackRec = existing ?? db.matches[db.matches.length - 1];
    return {
      applied: false,
      duplicate: true,
      record: fallbackRec,
      playerStatsAfter: [
        params.players[0].userId ? getPlayerCompetitiveStats(params.players[0].userId) : null,
        params.players[1].userId ? getPlayerCompetitiveStats(params.players[1].userId) : null,
      ],
    };
  }

  const p0 = params.players[0];
  const p1 = params.players[1];
  const rec0 = p0.userId ? ensurePlayerRecord(db, p0.userId, p0.displayName) : null;
  const rec1 = p1.userId ? ensurePlayerRecord(db, p1.userId, p1.displayName) : null;

  // Elo updates apply ONLY for valid completed/abandoned RANKED matches (never casual/private/custom/cancelled)
  const shouldUpdateRankedElo =
    params.mode === 'ranked' &&
    params.status !== 'cancelled' &&
    params.winnerSeat !== null &&
    Boolean(rec0 || rec1);

  const rating0Before = rec0?.currentElo ?? db.eloConfig.initialElo;
  const rating1Before = rec1?.currentElo ?? db.eloConfig.initialElo;

  let elo0Delta: number | undefined;
  let elo1Delta: number | undefined;
  let elo0After: number | undefined;
  let elo1After: number | undefined;

  if (shouldUpdateRankedElo) {
    const score0: 1 | 0.5 | 0 = params.winnerSeat === 0 ? 1 : params.winnerSeat === 1 ? 0 : 0.5;
    const calc = calculateEloUpdate({
      ratingA: rating0Before,
      ratingB: rating1Before,
      scoreA: score0,
    });
    elo0Delta = calc.deltaA;
    elo1Delta = calc.deltaB;
    elo0After = calc.newRatingA;
    elo1After = calc.newRatingB;
  }

  const applyPlayerStats = (
    rec: StoredPlayerCompetitiveRecord | null,
    seat: 0 | 1,
    snap: typeof p0,
    newElo?: number
  ) => {
    if (!rec || params.status === 'cancelled') return;
    rec.totalMpMatches += 1;
    if (params.mode === 'ranked') rec.rankedMatches += 1;
    const won = params.winnerSeat === seat;
    const lost = params.winnerSeat !== null && params.winnerSeat !== seat;
    if (won) {
      rec.mpWins += 1;
      if (params.mode === 'ranked') rec.rankedWins += 1;
      rec.seasonWins += 1;
      rec.currentWinStreak += 1;
      rec.currentLossStreak = 0;
      if (rec.currentWinStreak > rec.bestWinStreak) rec.bestWinStreak = rec.currentWinStreak;
    } else if (lost) {
      rec.mpLosses += 1;
      rec.seasonLosses += 1;
      rec.currentLossStreak += 1;
      rec.currentWinStreak = 0;
    } else {
      rec.mpDraws += 1;
      rec.seasonDraws += 1;
    }

    if (typeof newElo === 'number') {
      rec.currentElo = newElo;
      rec.seasonElo = newElo;
      if (newElo > rec.peakElo) rec.peakElo = newElo;
      if (newElo > rec.seasonPeakElo) rec.seasonPeakElo = newElo;
    }

    if (snap.deckName) {
      rec.deckUsageCounts[snap.deckName] = (rec.deckUsageCounts[snap.deckName] ?? 0) + 1;
    }
    if (snap.mainCharacterId) {
      rec.cardUsageCounts[snap.mainCharacterId] = (rec.cardUsageCounts[snap.mainCharacterId] ?? 0) + 1;
    }
    rec.updatedAt = params.endedAt;
  };

  applyPlayerStats(rec0, 0, p0, elo0After);
  applyPlayerStats(rec1, 1, p1, elo1After);

  const playerSnaps: [VerifiedMatchPlayerSnapshot, VerifiedMatchPlayerSnapshot] = [
    {
      seatIndex: 0,
      userId: p0.userId,
      playerId: p0.playerId,
      displayName: p0.displayName,
      deckName: p0.deckName,
      mainCharacterId: p0.mainCharacterId,
      storyStage: p0.storyStage,
      eloBefore: shouldUpdateRankedElo ? rating0Before : undefined,
      eloDelta: elo0Delta,
      eloAfter: elo0After,
      rankTierAfter:
        typeof elo0After === 'number' ? resolveRankTier(elo0After, db.eloConfig.tiers).name : undefined,
    },
    {
      seatIndex: 1,
      userId: p1.userId,
      playerId: p1.playerId,
      displayName: p1.displayName,
      deckName: p1.deckName,
      mainCharacterId: p1.mainCharacterId,
      storyStage: p1.storyStage,
      eloBefore: shouldUpdateRankedElo ? rating1Before : undefined,
      eloDelta: elo1Delta,
      eloAfter: elo1After,
      rankTierAfter:
        typeof elo1After === 'number' ? resolveRankTier(elo1After, db.eloConfig.tiers).name : undefined,
    },
  ];

  const record: VerifiedMatchRecord = {
    matchId: params.matchId,
    roomCode: params.roomCode,
    mode: params.mode,
    status: params.status,
    seasonId: db.activeSeasonId,
    tournamentId: params.tournamentId,
    tournamentName: params.tournamentName,
    tournamentMatchId: params.tournamentMatchId,
    startedAt: params.startedAt,
    endedAt: params.endedAt,
    durationSec: Math.max(1, Math.round((params.endedAt - params.startedAt) / 1000)),
    turns: params.turns,
    winnerSeat: params.winnerSeat,
    winnerUserId:
      params.winnerSeat === 0 ? p0.userId : params.winnerSeat === 1 ? p1.userId : undefined,
    winReason: params.winReason,
    players: playerSnaps,
  };

  db.processedMatchIds.push(params.matchId);
  if (db.processedMatchIds.length > 5000) {
    db.processedMatchIds = db.processedMatchIds.slice(-5000);
  }
  db.matches.push(record);
  if (db.matches.length > 2000) {
    db.matches = db.matches.slice(-2000);
  }
  persistToDisk(db);

  return {
    applied: true,
    duplicate: false,
    record: structuredClone(record),
    playerStatsAfter: [
      p0.userId ? getPlayerCompetitiveStats(p0.userId, p0.displayName) : null,
      p1.userId ? getPlayerCompetitiveStats(p1.userId, p1.displayName) : null,
    ],
  };
}

// ============================================================================
// COMPETITIVE SEASONS MANAGEMENT (SOFT RESET & ARCHIVE)
// ============================================================================

export function startNewCompetitiveSeason(params: {
  name: string;
  description?: string;
  durationDays?: number;
  softReset?: boolean;
}): {
  ok: true;
  previousSeason: CompetitiveSeasonRecord;
  newSeason: CompetitiveSeasonRecord;
  championUserId?: string;
} | { ok: false; error: string } {
  const name = params.name.trim();
  if (name.length < 3 || name.length > 80) {
    return { ok: false, error: 'Season name must be 3–80 characters.' };
  }
  const db = ensureLoaded();
  const now = Date.now();
  const prevSeason = db.seasons.find((s) => s.id === db.activeSeasonId);
  const topStandings = getLeaderboard({ limit: 50 });
  const champion = topStandings[0];

  if (prevSeason) {
    prevSeason.status = 'completed';
    prevSeason.endDate = now;
    prevSeason.topStandings = topStandings;
    prevSeason.championUserId = champion?.userId;
    prevSeason.championDisplayName = champion?.displayName;
    prevSeason.rewardsDistributed = true;
  }

  const nextNum = db.seasons.reduce((max, s) => Math.max(max, s.number), 0) + 1;
  const days = Math.max(7, Math.min(365, Math.round(params.durationDays ?? 90)));
  const newSeason: CompetitiveSeasonRecord = {
    id: `season-${nextNum}-${crypto.randomBytes(2).toString('hex')}`,
    number: nextNum,
    name,
    description: (params.description ?? '').trim() || `Competitive Season ${nextNum} of the Harmony Arena.`,
    startDate: now,
    endDate: now + days * 24 * 60 * 60 * 1000,
    status: 'active',
    createdAt: now,
  };

  db.seasons.push(newSeason);
  db.activeSeasonId = newSeason.id;

  const doSoftReset = params.softReset !== false;
  const base = db.eloConfig.initialElo;
  const factor = db.eloConfig.softResetFactor;
  for (const player of Object.values(db.players)) {
    // Permanent career stats (totalMpMatches, mpWins, peakElo, bestWinStreak, tournamentsWon) are PRESERVED!
    if (doSoftReset) {
      const resetElo = Math.max(db.eloConfig.floorElo, Math.round(base + (player.currentElo - base) * factor));
      player.currentElo = resetElo;
      player.seasonElo = resetElo;
      player.seasonPeakElo = resetElo;
    } else {
      player.seasonElo = player.currentElo;
      player.seasonPeakElo = player.currentElo;
    }
    player.seasonId = newSeason.id;
    player.seasonWins = 0;
    player.seasonLosses = 0;
    player.seasonDraws = 0;
    player.updatedAt = now;
  }

  persistToDisk(db);
  return {
    ok: true,
    previousSeason: structuredClone(prevSeason ?? newSeason),
    newSeason: structuredClone(newSeason),
    championUserId: champion?.userId,
  };
}

// ============================================================================
// PERSISTENT TOURNAMENT SYSTEM (SINGLE ELIM, DOUBLE ELIM, ROUND ROBIN)
// ============================================================================

export function listTournaments(options?: { includeDraftsAndArchived?: boolean }): TournamentRecord[] {
  const db = ensureLoaded();
  const list = options?.includeDraftsAndArchived
    ? db.tournaments
    : db.tournaments.filter((t) => t.status !== 'draft' && t.status !== 'archived');
  return structuredClone(list).sort((a, b) => b.createdAt - a.createdAt);
}

export function getTournamentById(tournamentId: string): TournamentRecord | null {
  const found = ensureLoaded().tournaments.find((t) => t.id === tournamentId);
  return found ? structuredClone(found) : null;
}

export function getPastTournamentChampions(limit = 30): TournamentChampionHistoryEntry[] {
  return structuredClone(ensureLoaded().pastChampions.slice(-limit).reverse());
}

export function createTournament(params: {
  name: string;
  description?: string;
  format: TournamentFormat;
  maxParticipants?: number;
  minParticipants?: number;
  registrationClosesAt?: number;
  startsAt?: number;
  rewardBitsFirst?: number;
  rewardBitsParticipant?: number;
  publishImmediately?: boolean;
  createdBy: string;
}): { ok: true; tournament: TournamentRecord } | { ok: false; error: string } {
  const name = params.name.trim();
  if (name.length < 3 || name.length > 80) {
    return { ok: false, error: 'Tournament name must be 3–80 characters.' };
  }
  if (!['single_elimination', 'double_elimination', 'round_robin'].includes(params.format)) {
    return { ok: false, error: 'Unsupported tournament format.' };
  }
  const maxParticipants = Math.max(2, Math.min(32, Math.round(params.maxParticipants ?? 8)));
  const minParticipants = Math.max(2, Math.min(maxParticipants, Math.round(params.minParticipants ?? 2)));
  const now = Date.now();

  const tournament: TournamentRecord = {
    id: `trn_${crypto.randomBytes(4).toString('hex')}`,
    name,
    description: (params.description ?? '').trim() || 'Official Harmony Cup Kayou TCG bracket tournament.',
    format: params.format,
    status: params.publishImmediately ? 'upcoming' : 'draft',
    maxParticipants,
    minParticipants,
    deckRules: 'official_70',
    registrationOpensAt: now,
    registrationClosesAt: params.registrationClosesAt ?? now + 24 * 60 * 60 * 1000,
    startsAt: params.startsAt ?? now + 24 * 60 * 60 * 1000,
    createdAt: now,
    updatedAt: now,
    createdBy: params.createdBy,
    rewardBitsFirst: Math.max(0, Math.min(5000, Math.round(params.rewardBitsFirst ?? 500))),
    rewardBitsParticipant: Math.max(0, Math.min(1000, Math.round(params.rewardBitsParticipant ?? 100))),
    participants: [],
    matches: [],
  };

  const db = ensureLoaded();
  db.tournaments.push(tournament);
  persistToDisk(db);
  return { ok: true, tournament: structuredClone(tournament) };
}

export function updateTournament(
  tournamentId: string,
  patch: Partial<{
    name: string;
    description: string;
    format: TournamentFormat;
    maxParticipants: number;
    minParticipants: number;
    registrationClosesAt: number;
    startsAt: number;
    rewardBitsFirst: number;
    rewardBitsParticipant: number;
    status: TournamentStatus;
  }>
): { ok: true; tournament: TournamentRecord } | { ok: false; error: string } {
  const db = ensureLoaded();
  const trn = db.tournaments.find((t) => t.id === tournamentId);
  if (!trn) return { ok: false, error: 'Tournament not found.' };

  if (typeof patch.name === 'string') {
    const clean = patch.name.trim();
    if (clean.length < 3 || clean.length > 80) return { ok: false, error: 'Tournament name must be 3–80 characters.' };
    trn.name = clean;
  }
  if (typeof patch.description === 'string') {
    trn.description = patch.description.trim().slice(0, 300);
  }
  if (patch.format && trn.status === 'draft') {
    trn.format = patch.format;
  }
  if (typeof patch.maxParticipants === 'number' && (trn.status === 'draft' || trn.status === 'upcoming')) {
    trn.maxParticipants = Math.max(trn.participants.length, Math.max(2, Math.min(32, Math.round(patch.maxParticipants))));
  }
  if (typeof patch.minParticipants === 'number' && (trn.status === 'draft' || trn.status === 'upcoming')) {
    trn.minParticipants = Math.max(2, Math.min(trn.maxParticipants, Math.round(patch.minParticipants)));
  }
  if (typeof patch.registrationClosesAt === 'number') trn.registrationClosesAt = patch.registrationClosesAt;
  if (typeof patch.startsAt === 'number') trn.startsAt = patch.startsAt;
  if (typeof patch.rewardBitsFirst === 'number') trn.rewardBitsFirst = Math.max(0, Math.min(5000, Math.round(patch.rewardBitsFirst)));
  if (typeof patch.rewardBitsParticipant === 'number') {
    trn.rewardBitsParticipant = Math.max(0, Math.min(1000, Math.round(patch.rewardBitsParticipant)));
  }
  if (patch.status) {
    if (patch.status === 'active') {
      return startTournamentBracket(tournamentId);
    }
    trn.status = patch.status;
  }

  trn.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, tournament: structuredClone(trn) };
}

export function registerForTournament(
  tournamentId: string,
  userId: string,
  displayName: string
): { ok: true; tournament: TournamentRecord } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const trn = db.tournaments.find((t) => t.id === tournamentId);
  if (!trn || trn.status === 'draft' || trn.status === 'archived') {
    return { ok: false, status: 404, error: 'Tournament not found.' };
  }
  if (trn.status !== 'upcoming') {
    return { ok: false, status: 400, error: 'Registration is closed for this tournament.' };
  }
  if (trn.participants.some((p) => p.userId === userId)) {
    return { ok: false, status: 409, error: 'You are already registered in this tournament.' };
  }
  if (trn.participants.length >= trn.maxParticipants) {
    return { ok: false, status: 409, error: 'This tournament has reached its maximum participant limit.' };
  }

  const playerRec = ensurePlayerRecord(db, userId, displayName);
  trn.participants.push({
    userId,
    displayName: displayName.trim() || playerRec.displayName,
    eloAtEntry: playerRec.currentElo,
    registeredAt: Date.now(),
    wins: 0,
    losses: 0,
    eliminated: false,
  });
  playerRec.tournamentsEntered += 1;
  trn.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, tournament: structuredClone(trn) };
}

export function withdrawFromTournament(
  tournamentId: string,
  userId: string
): { ok: true; tournament: TournamentRecord } | { ok: false; status: number; error: string } {
  const db = ensureLoaded();
  const trn = db.tournaments.find((t) => t.id === tournamentId);
  if (!trn) return { ok: false, status: 404, error: 'Tournament not found.' };
  if (trn.status !== 'upcoming') {
    return { ok: false, status: 400, error: 'Cannot withdraw after tournament brackets have started.' };
  }
  const idx = trn.participants.findIndex((p) => p.userId === userId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'You are not registered in this tournament.' };
  }
  trn.participants.splice(idx, 1);
  const playerRec = db.players[userId];
  if (playerRec && playerRec.tournamentsEntered > 0) {
    playerRec.tournamentsEntered -= 1;
  }
  trn.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, tournament: structuredClone(trn) };
}

function buildSingleEliminationMatches(participants: TournamentParticipant[]): TournamentMatchNode[] {
  const count = participants.length;
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(2, count))));
  const totalRounds = Math.log2(bracketSize);
  const matches: TournamentMatchNode[] = [];

  // Seed by ELO descending
  const seeded = [...participants].sort((a, b) => b.eloAtEntry - a.eloAtEntry);
  seeded.forEach((p, idx) => {
    p.seed = idx + 1;
  });

  // Round 1 pairings (1 vs N, 2 vs N-1, etc.)
  const r1Pairs = bracketSize / 2;
  for (let pos = 0; pos < r1Pairs; pos++) {
    const p0 = seeded[pos];
    const p1 = seeded[bracketSize - 1 - pos];
    const isBye = Boolean(p0 && !p1);
    matches.push({
      id: `r1-m${pos + 1}`,
      round: 1,
      bracket: 'winners',
      position: pos,
      player0UserId: p0?.userId,
      player0Name: p0?.displayName,
      player1UserId: p1?.userId,
      player1Name: p1?.displayName,
      winnerUserId: isBye ? p0.userId : undefined,
      status: isBye ? 'bye' : p0 && p1 ? 'ready' : 'pending',
      completedAt: isBye ? Date.now() : undefined,
    });
  }

  for (let round = 2; round <= totalRounds; round++) {
    const numMatches = bracketSize / Math.pow(2, round);
    for (let pos = 0; pos < numMatches; pos++) {
      matches.push({
        id: `r${round}-m${pos + 1}`,
        round,
        bracket: 'winners',
        position: pos,
        status: 'pending',
      });
    }
  }

  // Propagate any Round 1 byes immediately into Round 2
  for (const m of matches.filter((x) => x.round === 1 && x.status === 'bye' && x.winnerUserId)) {
    propagateWinnersAdvance(matches, m, participants);
  }
  return matches;
}

function buildRoundRobinMatches(participants: TournamentParticipant[]): TournamentMatchNode[] {
  const list = [...participants];
  list.forEach((p, idx) => {
    p.seed = idx + 1;
  });
  const matches: TournamentMatchNode[] = [];
  let matchNum = 1;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const round = ((i + j) % Math.max(1, list.length - 1)) + 1;
      matches.push({
        id: `rr-m${matchNum++}`,
        round,
        bracket: 'round_robin',
        position: matchNum - 2,
        player0UserId: list[i].userId,
        player0Name: list[i].displayName,
        player1UserId: list[j].userId,
        player1Name: list[j].displayName,
        status: 'ready',
      });
    }
  }
  return matches;
}

function propagateWinnersAdvance(
  matches: TournamentMatchNode[],
  completedMatch: TournamentMatchNode,
  participants: TournamentParticipant[]
): void {
  if (!completedMatch.winnerUserId) return;
  const winner = participants.find((p) => p.userId === completedMatch.winnerUserId);
  const nextRound = completedMatch.round + 1;
  const nextPos = Math.floor(completedMatch.position / 2);
  const nextMatch = matches.find(
    (m) => m.bracket === completedMatch.bracket && m.round === nextRound && m.position === nextPos
  );
  if (!nextMatch) return;

  const isTopSlot = completedMatch.position % 2 === 0;
  if (isTopSlot) {
    nextMatch.player0UserId = completedMatch.winnerUserId;
    nextMatch.player0Name = winner?.displayName ?? completedMatch.player0Name;
  } else {
    nextMatch.player1UserId = completedMatch.winnerUserId;
    nextMatch.player1Name = winner?.displayName ?? completedMatch.player1Name;
  }

  if (nextMatch.player0UserId && nextMatch.player1UserId && nextMatch.status === 'pending') {
    nextMatch.status = 'ready';
  }
}

export function startTournamentBracket(
  tournamentId: string
): { ok: true; tournament: TournamentRecord } | { ok: false; error: string } {
  const db = ensureLoaded();
  const trn = db.tournaments.find((t) => t.id === tournamentId);
  if (!trn) return { ok: false, error: 'Tournament not found.' };
  if (trn.status === 'active' || trn.status === 'completed') {
    return { ok: false, error: 'Tournament has already started or completed.' };
  }
  if (trn.participants.length < trn.minParticipants) {
    return {
      ok: false,
      error: `At least ${trn.minParticipants} registered players are required to start this tournament.`,
    };
  }

  if (trn.format === 'round_robin') {
    trn.matches = buildRoundRobinMatches(trn.participants);
  } else if (trn.format === 'double_elimination') {
    // Upper bracket + Losers final + Grand Final structure
    const upper = buildSingleEliminationMatches(trn.participants);
    const maxUpperRound = upper.reduce((m, x) => Math.max(m, x.round), 1);
    const grandFinal: TournamentMatchNode = {
      id: 'gf-1',
      round: maxUpperRound + 1,
      bracket: 'grand_final',
      position: 0,
      status: 'pending',
    };
    const losersMatch: TournamentMatchNode = {
      id: 'lb-final',
      round: maxUpperRound,
      bracket: 'losers',
      position: 0,
      status: 'pending',
    };
    trn.matches = [...upper, losersMatch, grandFinal];
  } else {
    trn.matches = buildSingleEliminationMatches(trn.participants);
  }

  trn.status = 'active';
  trn.startsAt = Date.now();
  trn.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, tournament: structuredClone(trn) };
}

export function bindRoomToTournamentMatch(
  tournamentId: string,
  tournamentMatchId: string,
  roomCode: string
): { ok: true; match: TournamentMatchNode; tournament: TournamentRecord } | { ok: false; error: string } {
  const db = ensureLoaded();
  const trn = db.tournaments.find((t) => t.id === tournamentId);
  if (!trn || trn.status !== 'active') return { ok: false, error: 'Active tournament not found.' };
  const node = trn.matches.find((m) => m.id === tournamentMatchId);
  if (!node) return { ok: false, error: 'Tournament match not found.' };
  if (node.status === 'completed' || node.status === 'bye') {
    return { ok: false, error: 'That tournament match is already completed.' };
  }
  if (!node.player0UserId || !node.player1UserId) {
    return { ok: false, error: 'Both competitors must be determined before starting this bracket match.' };
  }
  node.roomCode = roomCode;
  node.status = 'in_progress';
  trn.updatedAt = Date.now();
  persistToDisk(db);
  return { ok: true, match: structuredClone(node), tournament: structuredClone(trn) };
}

function finalizeTournamentStandings(db: MultiplayerDatabaseShape, trn: TournamentRecord, championUserId: string): void {
  const sorted = [...trn.participants].sort((a, b) => {
    if (a.userId === championUserId) return -1;
    if (b.userId === championUserId) return 1;
    return b.wins - a.wins || a.losses - b.losses || b.eloAtEntry - a.eloAtEntry;
  });
  const standings: TournamentStanding[] = sorted.map((p, idx) => ({
    placement: idx + 1,
    userId: p.userId,
    displayName: p.displayName,
    wins: p.wins,
    losses: p.losses,
  }));
  const champion = sorted[0];
  trn.status = 'completed';
  trn.championUserId = champion.userId;
  trn.championDisplayName = champion.displayName;
  trn.standings = standings;
  trn.updatedAt = Date.now();

  const champRec = ensurePlayerRecord(db, champion.userId, champion.displayName);
  champRec.tournamentsWon += 1;

  if (!db.pastChampions.some((c) => c.tournamentId === trn.id)) {
    db.pastChampions.push({
      tournamentId: trn.id,
      tournamentName: trn.name,
      format: trn.format,
      championUserId: champion.userId,
      championDisplayName: champion.displayName,
      participantCount: trn.participants.length,
      completedAt: Date.now(),
    });
  }
}

export function advanceTournamentMatchResult(params: {
  tournamentId: string;
  tournamentMatchId: string;
  winnerUserId: string;
  matchId?: string;
}): {
  ok: true;
  tournament: TournamentRecord;
  completedTournament: boolean;
  championUserId?: string;
  progressionNote: string;
} | { ok: false; error: string } {
  const db = ensureLoaded();
  const trn = db.tournaments.find((t) => t.id === params.tournamentId);
  if (!trn) return { ok: false, error: 'Tournament not found.' };
  const node = trn.matches.find((m) => m.id === params.tournamentMatchId);
  if (!node) return { ok: false, error: 'Tournament match node not found.' };
  if (node.status === 'completed') {
    return {
      ok: true,
      tournament: structuredClone(trn),
      completedTournament: trn.status === 'completed',
      championUserId: trn.championUserId,
      progressionNote: 'Tournament match result already recorded.',
    };
  }
  if (params.winnerUserId !== node.player0UserId && params.winnerUserId !== node.player1UserId) {
    return { ok: false, error: 'Winner is not a participant in this tournament match.' };
  }

  const loserUserId = params.winnerUserId === node.player0UserId ? node.player1UserId : node.player0UserId;
  node.winnerUserId = params.winnerUserId;
  node.loserUserId = loserUserId;
  node.status = 'completed';
  node.matchId = params.matchId;
  node.completedAt = Date.now();

  const winPart = trn.participants.find((p) => p.userId === params.winnerUserId);
  const losePart = trn.participants.find((p) => p.userId === loserUserId);
  if (winPart) winPart.wins += 1;
  if (losePart) {
    losePart.losses += 1;
    if (trn.format === 'single_elimination' || (trn.format === 'double_elimination' && losePart.losses >= 2)) {
      losePart.eliminated = true;
    }
  }

  let progressionNote = `${winPart?.displayName ?? 'Winner'} won Round ${node.round}.`;
  let completedTournament = false;

  if (trn.format === 'round_robin') {
    const allDone = trn.matches.every((m) => m.status === 'completed' || m.status === 'bye');
    if (allDone) {
      const top = [...trn.participants].sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.eloAtEntry - a.eloAtEntry)[0];
      if (top) {
        finalizeTournamentStandings(db, trn, top.userId);
        completedTournament = true;
        progressionNote = `${top.displayName} won ${trn.name} (Round Robin Champion)!`;
      }
    }
  } else if (trn.format === 'single_elimination') {
    const maxRound = trn.matches.reduce((mx, m) => Math.max(mx, m.round), 1);
    if (node.round === maxRound) {
      finalizeTournamentStandings(db, trn, params.winnerUserId);
      completedTournament = true;
      progressionNote = `${winPart?.displayName ?? 'Champion'} won the ${trn.name} Finals!`;
    } else {
      propagateWinnersAdvance(trn.matches, node, trn.participants);
      progressionNote = `${winPart?.displayName ?? 'Winner'} advanced to Round ${node.round + 1}!`;
    }
  } else if (trn.format === 'double_elimination') {
    const gf = trn.matches.find((m) => m.bracket === 'grand_final');
    const lb = trn.matches.find((m) => m.bracket === 'losers');
    const upperMaxRound = trn.matches
      .filter((m) => m.bracket === 'winners')
      .reduce((mx, m) => Math.max(mx, m.round), 1);

    if (node.bracket === 'grand_final') {
      finalizeTournamentStandings(db, trn, params.winnerUserId);
      completedTournament = true;
      progressionNote = `${winPart?.displayName ?? 'Champion'} won the Double Elimination Grand Final!`;
    } else if (node.bracket === 'losers') {
      if (gf) {
        gf.player1UserId = params.winnerUserId;
        gf.player1Name = winPart?.displayName;
        if (gf.player0UserId && gf.player1UserId) gf.status = 'ready';
      }
      progressionNote = `${winPart?.displayName ?? 'Winner'} advanced from Losers Bracket to the Grand Final!`;
    } else {
      // Winners bracket
      if (losePart && lb && !lb.player0UserId) {
        lb.player0UserId = losePart.userId;
        lb.player0Name = losePart.displayName;
      } else if (losePart && lb && !lb.player1UserId && lb.player0UserId !== losePart.userId) {
        lb.player1UserId = losePart.userId;
        lb.player1Name = losePart.displayName;
        lb.status = 'ready';
      }
      if (node.round === upperMaxRound && gf) {
        gf.player0UserId = params.winnerUserId;
        gf.player0Name = winPart?.displayName;
        // If only 2 participants or losers bracket only has 1 player, advance loser into GF
        if (lb && lb.player0UserId && !lb.player1UserId) {
          lb.status = 'bye';
          lb.winnerUserId = lb.player0UserId;
          gf.player1UserId = lb.player0UserId;
          gf.player1Name = lb.player0Name;
        }
        if (gf.player0UserId && gf.player1UserId) gf.status = 'ready';
        progressionNote = `${winPart?.displayName ?? 'Winner'} reached the Grand Final!`;
      } else {
        propagateWinnersAdvance(trn.matches, node, trn.participants);
        progressionNote = `${winPart?.displayName ?? 'Winner'} advanced in Upper Bracket (Round ${node.round + 1}).`;
      }
    }
  }

  trn.updatedAt = Date.now();
  persistToDisk(db);
  return {
    ok: true,
    tournament: structuredClone(trn),
    completedTournament,
    championUserId: trn.championUserId,
    progressionNote,
  };
}

// ============================================================================
// ERROR RING BUFFER FOR DEV LIVE MONITOR
// ============================================================================

export function recordMultiplayerError(scope: string, message: string, meta?: { roomCode?: string; userId?: string }): void {
  const db = ensureLoaded();
  db.recentErrors.push({
    id: `mpe_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: Date.now(),
    scope,
    message: message.slice(0, 260),
    roomCode: meta?.roomCode,
    userId: meta?.userId,
  });
  if (db.recentErrors.length > 100) {
    db.recentErrors = db.recentErrors.slice(-100);
  }
  persistToDisk(db);
}

export function getRecentMultiplayerErrors(limit = 40): MultiplayerErrorLogEntry[] {
  return structuredClone(ensureLoaded().recentErrors.slice(-limit).reverse());
}

export function listAllCompetitivePlayersForDev(): PlayerCompetitiveStats[] {
  const db = ensureLoaded();
  return Object.keys(db.players)
    .map((uid) => getPlayerCompetitiveStats(uid))
    .sort((a, b) => b.currentElo - a.currentElo);
}
