import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileImage,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { CardSleeveArt } from '../CardSleeveArt';
import type { DevAuthStatus } from '../../types/devCentre';

interface CharacterSleeveDiskAudit {
  sleeveId: string;
  sleeveName: string;
  characterId: string;
  characterName: string;
  npcExists: boolean;
  npcTitle: string;
  homeLocation: string;
  imageUrl: string;
  assetPath: string;
  fileExists: boolean;
  validImage: boolean;
  width: number;
  height: number;
  byteSize: number;
  unlockCondition: string;
  rewardConfig: {
    trigger: string;
    duplicatePrevented: boolean;
    retroactiveEnabled: boolean;
    persistentAccountSync: boolean;
  };
  unlockedByCount: number;
  equippedByCount: number;
}

interface DevCharacterSleeveAccountRecord {
  userId: string;
  displayName: string;
  activeSleeveId: string;
  unlockedCharacterSleeveIds: string[];
  totalUnlockedSleeves: number;
  defeatedTargetCharacters: string[];
}

interface CharacterSleevesAdminOverview {
  generatedAt: number;
  totalCharacterSleeves: number;
  totalCatalogSleeves: number;
  filesVerifiedOnDisk: number;
  validImagesCount: number;
  totalPlayerAccounts: number;
  totalCharacterSleeveUnlocks: number;
  sleeves: CharacterSleeveDiskAudit[];
  playerRecords: DevCharacterSleeveAccountRecord[];
}

interface VerificationReport {
  checkedAt: number;
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  checks: Array<{
    id: string;
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

interface DevCharacterSleevesPanelProps {
  authStatus: DevAuthStatus | null;
}

export const DevCharacterSleevesPanel: React.FC<DevCharacterSleevesPanelProps> = ({ authStatus }) => {
  const [overview, setOverview] = useState<CharacterSleevesAdminOverview | null>(null);
  const [verification, setVerification] = useState<VerificationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAuthed = Boolean(authStatus?.authenticated);

  const loadOverview = useCallback(async () => {
    if (!isAuthed) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/dev/character-sleeves/overview', {
        credentials: 'include',
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data?.error || 'Failed to load character sleeve overview.');
      } else {
        setOverview(data.overview);
      }
    } catch {
      setError('Network error loading character sleeve overview.');
    } finally {
      setLoading(false);
    }
  }, [isAuthed]);

  const runVerification = useCallback(async () => {
    if (!isAuthed) return;
    setVerifying(true);
    setError(null);
    try {
      const resp = await fetch('/api/dev/character-sleeves/verify', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data?.error || 'Verification failed.');
      } else {
        setVerification(data.report);
        if (data.overview) setOverview(data.overview);
      }
    } catch {
      setError('Network error executing verification suite.');
    } finally {
      setVerifying(false);
    }
  }, [isAuthed]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!isAuthed) {
    return (
      <div className="rounded-2xl border border-amber-400/30 bg-[#141130] p-6 text-sm text-amber-200">
        Sign in to Developer Mode above to inspect the Seven Character Victory Sleeves, player unlock records, and run the 9-point verification suite.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#1b1642] via-[#13102f] to-[#0d0a21] p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <Trophy className="h-4 w-4" />
            <span>Character Victory Sleeves Administration</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-white">
            Seven Character Card Sleeves &amp; Victory Unlock Audit
          </h2>
          <p className="mt-1 text-xs text-slate-300">
            Inspect imported Mane Six + Spike sleeve artwork, verify character reward bindings, audit player unlock records, and run live 9-point verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Audit</span>
          </button>

          <button
            type="button"
            onClick={() => void runVerification()}
            disabled={verifying}
            className="flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 shadow hover:bg-amber-400 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{verifying ? 'Running 9 Checks...' : 'Run 9-Point Verification'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Summary KPIs */}
      {overview && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#141130] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Imported Sleeves
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-white">
              {overview.totalCharacterSleeves} / 7
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Catalog total: {overview.totalCatalogSleeves} sleeves
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#141130] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Disk &amp; JPEG Valid
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-emerald-300">
              {overview.validImagesCount} / {overview.totalCharacterSleeves}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              On disk: {overview.filesVerifiedOnDisk} / 7
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#141130] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Player Accounts
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-sky-300">
              {overview.totalPlayerAccounts}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Synced persistent profiles
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#141130] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Character Sleeves Earned
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-amber-300">
              {overview.totalCharacterSleeveUnlocks}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Across all registered players
            </div>
          </div>
        </div>
      )}

      {/* Verification Suite Report */}
      {verification && (
        <section className="rounded-2xl border border-white/10 bg-[#141130] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              {verification.allPassed ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              ) : (
                <XCircle className="h-5 w-5 text-rose-400" />
              )}
              <h3 className="text-sm font-bold text-white">
                9-Point Verification Report ({verification.passedCount}/{verification.totalCount} Passed)
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Checked {new Date(verification.checkedAt).toLocaleTimeString()}
            </span>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            {verification.checks.map((chk) => (
              <div
                key={chk.id}
                className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                  chk.passed
                    ? 'border-emerald-400/25 bg-emerald-950/25'
                    : 'border-rose-400/35 bg-rose-950/35'
                }`}
              >
                {chk.passed ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{chk.name}</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-slate-300">{chk.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7 Imported Character Sleeves Asset & Assignment Grid */}
      {overview && (
        <section className="rounded-2xl border border-white/10 bg-[#141130] p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <FileImage className="h-4 w-4" />
            <span>Imported Character Sleeve Assets &amp; Reward Bindings</span>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {overview.sleeves.map((s) => (
              <div
                key={s.sleeveId}
                className="flex gap-3.5 rounded-xl border border-white/10 bg-slate-950/60 p-3.5"
              >
                <CardSleeveArt
                  sleeveId={s.sleeveId}
                  className="h-36 w-[102px] shrink-0 border-amber-300/50"
                />
                <div className="min-w-0 flex-1 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-white">{s.characterName}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        s.fileExists && s.validImage
                          ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                      }`}
                    >
                      {s.fileExists && s.validImage ? 'Verified' : 'Error'}
                    </span>
                  </div>
                  <div className="text-slate-300">{s.sleeveName}</div>
                  <div className="text-slate-400">
                    NPC ID: <code className="text-amber-200">{s.characterId}</code> · {s.homeLocation}
                  </div>
                  <div className="truncate text-slate-400" title={s.assetPath}>
                    Asset: <code className="text-sky-200">{s.imageUrl}</code>
                  </div>
                  <div className="font-mono-num text-slate-300">
                    {s.width}×{s.height}px · {(s.byteSize / 1024).toFixed(1)} KB
                  </div>
                  <div className="text-amber-200/90">{s.unlockCondition}</div>
                  <div className="flex items-center gap-3 pt-1 text-[10px] text-slate-400">
                    <span>Unlocked by: <strong className="text-white">{s.unlockedByCount}</strong></span>
                    <span>Equipped by: <strong className="text-white">{s.equippedByCount}</strong></span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Player Unlock & Equipped Records */}
      {overview && (
        <section className="rounded-2xl border border-white/10 bg-[#141130] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Users className="h-4 w-4" />
              <span>Player Sleeve Unlock &amp; Equipped Records</span>
            </div>
            <span className="text-[11px] text-slate-400">
              Showing {overview.playerRecords.length} account(s)
            </span>
          </div>

          {overview.playerRecords.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-slate-950/50 p-4 text-xs text-slate-400">
              No persistent player accounts registered on this server yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Equipped Sleeve</th>
                    <th className="py-2 pr-3">Character Sleeves</th>
                    <th className="py-2 pr-3">Defeated Targets</th>
                    <th className="py-2">Total Sleeves</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {overview.playerRecords.map((p) => (
                    <tr key={p.userId}>
                      <td className="py-2.5 pr-3 font-semibold text-white">{p.displayName}</td>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1.5 text-amber-200">
                          <Sparkles className="h-3.5 w-3.5 shrink-0" />
                          <span>{p.activeSleeveId}</span>
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num">
                        {p.unlockedCharacterSleeveIds.length} / 7
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] text-slate-400">
                        {p.defeatedTargetCharacters.length > 0
                          ? p.defeatedTargetCharacters.join(', ')
                          : 'None yet'}
                      </td>
                      <td className="py-2.5 font-mono-num">{p.totalUnlockedSleeves}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
