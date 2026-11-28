import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { cardDB } from '../data/cards/cardDatabase';
import {
  analyzeCardEffectCoverage,
  EffectAuditStatus,
  getAllCompiledCardProfiles,
} from '../engine/cardEffectCatalog';
import {
  BatchSandboxTestSummary,
  runBatchAllCardSandboxTests,
  runCardSandboxTest,
  SandboxPresetId,
  SandboxSimulationResult,
} from '../engine/cardSandboxTester';
import { CardImageOverride } from '../types/card';
import { KayouCardView } from './KayouCardView';

interface DeveloperCardEffectLabModalProps {
  customImages: Record<string, CardImageOverride>;
  onLockDeveloperMode: () => void;
  onClose: () => void;
}

const STATUS_BADGE: Record<EffectAuditStatus, string> = {
  IMPLEMENTED_VERIFIED: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  IMPLEMENTED_NEEDS_TEST: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  PARTIALLY_IMPLEMENTED: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  MISSING_IMPLEMENTATION: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  AMBIGUOUS_TEXT: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
  UNSUPPORTED: 'bg-red-500/20 text-red-200 border-red-400/40',
};

const PRESET_LABELS: Array<{ id: SandboxPresetId; label: string }> = [
  { id: 'rich', label: 'Rich Board' },
  { id: 'empty', label: 'Empty Board (Fail-Check)' },
  { id: 'treats', label: 'Treats & Nightmare Night' },
  { id: 'presents', label: 'Presents & Unwrap' },
];

export const DeveloperCardEffectLabModal: React.FC<DeveloperCardEffectLabModalProps> = ({
  customImages,
  onLockDeveloperMode,
  onClose,
}) => {
  const [testRevision, setTestRevision] = useState(0);
  const coverage = useMemo(() => {
    void testRevision;
    return analyzeCardEffectCoverage();
  }, [testRevision]);
  const allProfiles = useMemo(() => {
    void testRevision;
    return getAllCompiledCardProfiles();
  }, [testRevision]);

  const sets = useMemo(() => {
    const s = new Set(allProfiles.map((p) => p.setCode).filter(Boolean));
    return ['ALL', ...Array.from(s).sort()];
  }, [allProfiles]);

  const subtypes = useMemo(() => {
    const s = new Set(allProfiles.map((p) => p.subtype));
    return ['ALL', ...Array.from(s).sort()];
  }, [allProfiles]);

  const [query, setQuery] = useState('');
  const [setFilter, setSetFilter] = useState('ALL');
  const [subtypeFilter, setSubtypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<EffectAuditStatus | 'ALL'>('ALL');
  const [anomaliesOnly, setAnomaliesOnly] = useState(false);

  const [selectedCardId, setSelectedCardId] = useState<string>(() => allProfiles[0]?.cardId ?? '');
  const [preset, setPreset] = useState<SandboxPresetId>('rich');
  const [simResult, setSimResult] = useState<SandboxSimulationResult | null>(null);
  const [batchSummary, setBatchSummary] = useState<BatchSandboxTestSummary | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allProfiles.filter((p) => {
      if (setFilter !== 'ALL' && p.setCode !== setFilter) return false;
      if (subtypeFilter !== 'ALL' && p.subtype !== subtypeFilter) return false;
      if (statusFilter !== 'ALL' && p.auditStatus !== statusFilter) return false;
      if (anomaliesOnly && !p.hasAnomaly) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.cardNumber.toLowerCase().includes(q) ||
        p.rawText.toLowerCase().includes(q) ||
        p.categories.some((c) => c.includes(q))
      );
    });
  }, [allProfiles, query, setFilter, subtypeFilter, statusFilter, anomaliesOnly]);

  const selectedProfile = useMemo(
    () => allProfiles.find((p) => p.cardId === selectedCardId) ?? filteredProfiles[0] ?? allProfiles[0],
    [allProfiles, filteredProfiles, selectedCardId]
  );

  const selectedCard = useMemo(
    () => (selectedProfile ? cardDB.getCardById(selectedProfile.cardId) : undefined),
    [selectedProfile]
  );

  const handleRunSingleTest = (targetId = selectedProfile?.cardId, targetPreset = preset) => {
    if (!targetId) return;
    const res = runCardSandboxTest(targetId, targetPreset, true);
    setSimResult(res);
    setTestRevision((v) => v + 1);
  };

  const handleRunBatch = () => {
    const summary = runBatchAllCardSandboxTests();
    setBatchSummary(summary);
    setTestRevision((v) => v + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Developer Card Effect Audit & Testing Lab"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4"
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-[#121028] text-slate-100 shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#181438] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-display text-base font-bold text-white sm:text-lg">
                Developer Card Effect Audit & Sandbox Testing Lab
              </h2>
              <p className="text-[11px] text-slate-300">
                Internal tooling only — audits all {coverage.totalCards} Kayou MLP cards against normalized engine rules.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunBatch}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Activity className="h-3.5 w-3.5" />
              <span>Test All {coverage.totalCards} Cards</span>
            </button>
            <button
              type="button"
              onClick={onLockDeveloperMode}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-300 hover:bg-white/10"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Hide Dev Tools</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close Effect Lab"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {/* Coverage Summary */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <div className="rounded-xl border border-white/10 bg-[#19163a] p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Cards</div>
              <div className="font-mono-num text-lg font-bold text-white">{coverage.totalCards}</div>
            </div>
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/30 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-emerald-300">Verified</div>
              <div className="font-mono-num text-lg font-bold text-emerald-200">
                {coverage.byStatus.IMPLEMENTED_VERIFIED}
              </div>
            </div>
            <div className="rounded-xl border border-sky-400/30 bg-sky-950/30 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-sky-300">Needs Test</div>
              <div className="font-mono-num text-lg font-bold text-sky-200">
                {coverage.byStatus.IMPLEMENTED_NEEDS_TEST}
              </div>
            </div>
            <div className="rounded-xl border border-purple-400/30 bg-purple-950/30 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-purple-300">Ambiguous</div>
              <div className="font-mono-num text-lg font-bold text-purple-200">
                {coverage.byStatus.AMBIGUOUS_TEXT}
              </div>
            </div>
            <div className="rounded-xl border border-amber-400/30 bg-amber-950/30 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-amber-300">Partial</div>
              <div className="font-mono-num text-lg font-bold text-amber-200">
                {coverage.byStatus.PARTIALLY_IMPLEMENTED}
              </div>
            </div>
            <div className="rounded-xl border border-rose-400/30 bg-rose-950/30 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-rose-300">Missing / Unsup</div>
              <div className="font-mono-num text-lg font-bold text-rose-200">
                {coverage.byStatus.MISSING_IMPLEMENTATION + coverage.byStatus.UNSUPPORTED}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-400/30 bg-indigo-950/30 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-indigo-300">Anomalies Fixed</div>
              <div className="font-mono-num text-lg font-bold text-indigo-200">{coverage.anomalies.length}</div>
            </div>
          </div>

          {batchSummary && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/35 p-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-emerald-200">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  Batch Simulation Complete ({batchSummary.durationMs}ms)
                </span>
                <span className="font-mono-num">
                  {batchSummary.passedCount}/{batchSummary.totalTested} Passed · {batchSummary.executedCount} Executed ·{' '}
                  {batchSummary.errorCount} Failures
                </span>
              </div>
              {batchSummary.failures.length > 0 && (
                <div className="max-h-28 overflow-y-auto text-rose-200 space-y-0.5 pt-1">
                  {batchSummary.failures.map((f) => (
                    <div key={f.cardId}>
                      {f.cardNumber} ({f.name}): {f.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#171436] p-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search card name, number (e.g. BP04-GR12), or rule text..."
                className="w-full rounded-lg border border-white/15 bg-slate-950/80 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <select
              value={setFilter}
              onChange={(e) => setSetFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-xs text-white"
            >
              {sets.map((s) => (
                <option key={s} value={s}>
                  Set: {s}
                </option>
              ))}
            </select>
            <select
              value={subtypeFilter}
              onChange={(e) => setSubtypeFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-xs text-white"
            >
              {subtypes.map((s) => (
                <option key={s} value={s}>
                  Type: {s}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as EffectAuditStatus | 'ALL')}
              className="rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="ALL">Status: ALL</option>
              <option value="IMPLEMENTED_VERIFIED">Verified (Tested)</option>
              <option value="IMPLEMENTED_NEEDS_TEST">Needs Behavioral Test</option>
              <option value="AMBIGUOUS_TEXT">Ambiguous Text</option>
              <option value="PARTIALLY_IMPLEMENTED">Partially Implemented</option>
              <option value="MISSING_IMPLEMENTATION">Missing</option>
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={anomaliesOnly}
                onChange={(e) => setAnomaliesOnly(e.target.checked)}
                className="rounded"
              />
              <span>Anomalies Only</span>
            </label>
          </div>

          {/* Main 2-column Workspace */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left: Filtered Card List */}
            <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#161333] overflow-hidden">
              <div className="border-b border-white/10 px-3 py-2 text-[11px] font-semibold text-slate-300">
                Matching Cards ({filteredProfiles.length})
              </div>
              <div className="max-h-[420px] overflow-y-auto divide-y divide-white/5">
                {filteredProfiles.slice(0, 200).map((p) => {
                  const selected = selectedProfile?.cardId === p.cardId;
                  return (
                    <button
                      key={p.cardId}
                      type="button"
                      onClick={() => {
                        setSelectedCardId(p.cardId);
                        handleRunSingleTest(p.cardId, preset);
                      }}
                      className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left transition ${
                        selected ? 'bg-amber-500/20 border-l-2 border-amber-400' : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-bold text-amber-300">{p.cardNumber}</span>
                          <span className="truncate text-xs font-semibold text-white">{p.name}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {p.rawText ? p.rawText.replace(/\n/g, ' ') : '(Vanilla / No text effect)'}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold ${STATUS_BADGE[p.auditStatus]}`}
                      >
                        {p.auditStatus === 'AMBIGUOUS_TEXT'
                          ? 'AMBIGUOUS'
                          : p.auditStatus === 'IMPLEMENTED_VERIFIED'
                            ? 'VERIFIED'
                            : p.auditStatus === 'IMPLEMENTED_NEEDS_TEST'
                              ? 'NEEDS TEST'
                              : p.subtype.toUpperCase()}
                      </span>
                    </button>
                  );
                })}
                {filteredProfiles.length > 200 && (
                  <div className="px-3 py-2 text-center text-[11px] text-slate-400">
                    Showing first 200 of {filteredProfiles.length} matches — narrow filter to inspect more.
                  </div>
                )}
              </div>
            </div>

            {/* Right: Inspector + Sandbox Simulator */}
            <div className="lg:col-span-7 space-y-3">
              {selectedProfile && selectedCard && (
                <div className="rounded-xl border border-white/10 bg-[#171436] p-3 sm:p-4 space-y-3">
                  <div className="flex flex-wrap gap-3">
                    <div className="w-24 shrink-0">
                      <KayouCardView
                        card={selectedCard}
                        customImages={customImages}
                        compact
                        showPlaceholderLabel={false}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-xs font-bold text-amber-300">
                          {selectedProfile.cardNumber}
                        </span>
                        <h3 className="text-base font-bold text-white">{selectedProfile.name}</h3>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                            STATUS_BADGE[selectedProfile.auditStatus]
                          }`}
                        >
                          {selectedProfile.auditStatusLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Subtype: <strong className="text-white">{selectedProfile.subtype}</strong> · Cost:{' '}
                        <strong className="text-white">{selectedCard.harmonyCost}</strong> · Insp:{' '}
                        <strong className="text-white">{selectedCard.inspiration}</strong> · Traits:{' '}
                        <span className="text-sky-200">{selectedCard.keywords.join(', ') || 'None'}</span>
                      </div>
                      <div className="rounded-lg bg-slate-950/70 p-2 text-xs text-slate-200 whitespace-pre-wrap">
                        {selectedProfile.rawText || '(Vanilla card — no effect text)'}
                      </div>
                      <div className="text-[11px] text-emerald-200/90">{selectedProfile.auditNotes}</div>
                    </div>
                  </div>

                  {/* Normalized Compiled Metadata */}
                  <div className="grid gap-2 sm:grid-cols-2 text-[11px]">
                    <div className="rounded-lg border border-white/10 bg-slate-950/50 p-2">
                      <div className="font-bold text-amber-300 uppercase text-[10px]">Normalized Effects</div>
                      {selectedProfile.normalizedEffects.length === 0 ? (
                        <div className="text-slate-400 mt-1">None (Vanilla)</div>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {selectedProfile.normalizedEffects.map((ne, idx) => (
                            <li key={idx} className="text-slate-200">
                              <span className="font-mono-num font-bold text-sky-300">[{ne.type}]</span>{' '}
                              {ne.cost ? <span className="text-amber-200">({ne.cost}) </span> : null}
                              {ne.text}
                              {ne.wasNormalized && (
                                <div className="text-[10px] text-purple-300">Note: {ne.normalizationNote}</div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/50 p-2 space-y-1">
                      <div className="font-bold text-amber-300 uppercase text-[10px]">Compiled Rule Clauses</div>
                      <div>
                        <span className="text-slate-400">Triggers:</span>{' '}
                        <span className="text-slate-100">{selectedProfile.triggerTimings.join(', ') || 'None'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Conditions:</span>{' '}
                        <span className="text-slate-100">{selectedProfile.conditions.join(' | ') || 'None'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Costs:</span>{' '}
                        <span className="text-slate-100">{selectedProfile.costs.join(' | ') || 'Harmony only'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Targets:</span>{' '}
                        <span className="text-slate-100">{selectedProfile.targetRequirements.join(' | ') || 'None'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Declarative Ability IR */}
                  {selectedProfile.abilities.length > 0 && (
                    <div className="rounded-lg border border-white/10 bg-slate-950/50 p-2.5 text-[11px] space-y-1.5">
                      <div className="font-bold text-sky-300 uppercase text-[10px]">
                        Declarative Engine Abilities ({selectedProfile.abilities.length})
                      </div>
                      <div className="space-y-1.5 max-h-32 overflow-y-auto">
                        {selectedProfile.abilities.map((ab) => (
                          <div key={ab.id} className="rounded border border-white/10 bg-black/30 p-1.5 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-num font-bold text-amber-300">[{ab.kind}]</span>
                              {ab.triggerEvent && (
                                <span className="rounded bg-purple-500/20 px-1 text-[10px] text-purple-200">
                                  {ab.triggerEvent}
                                </span>
                              )}
                              <span className="rounded bg-white/10 px-1 text-[10px] text-slate-300">{ab.duration}</span>
                            </div>
                            <div className="text-[10px] text-slate-300">
                              Cond: <span className="font-mono-num text-slate-100">{ab.condition.type}</span> · Cost:{' '}
                              <span className="font-mono-num text-slate-100">{ab.cost.type}</span> · Ops:{' '}
                              <span className="font-mono-num text-emerald-200">
                                {ab.instructions.map((ins) => ins.op).join(', ') || (ab.continuous ? 'CONTINUOUS' : 'NONE')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sandbox Runner Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PRESET_LABELS.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            setPreset(pl.id);
                            handleRunSingleTest(selectedProfile.cardId, pl.id);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                            preset === pl.id
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {pl.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRunSingleTest(selectedProfile.cardId, preset)}
                      className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-purple-500 px-3.5 text-xs font-bold text-white hover:bg-purple-400"
                    >
                      {simResult?.cardId === selectedProfile.cardId ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      <span>Run Controlled Simulation</span>
                    </button>
                  </div>

                  {/* Sandbox Simulation Output */}
                  {simResult && simResult.cardId === selectedProfile.cardId && (
                    <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-bold text-white">
                          {simResult.error ? (
                            <AlertTriangle className="h-4 w-4 text-rose-400" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          )}
                          {simResult.actionTaken}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400">
                          Effective Cost: {simResult.effectiveCost} · Decisions Resolved:{' '}
                          {simResult.pendingDecisionsResolved}
                        </span>
                      </div>
                      {simResult.playabilityReason && (
                        <div className="text-[11px] text-amber-300">
                          Playability Diagnostic: {simResult.playabilityReason}
                        </div>
                      )}
                      {simResult.warning && (
                        <div className="text-[11px] text-amber-200">Notice: {simResult.warning}</div>
                      )}
                      {simResult.error && <div className="text-[11px] text-rose-300">Error: {simResult.error}</div>}

                      {simResult.assertions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {simResult.assertions.map((a, idx) => (
                            <span
                              key={idx}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                a.passed
                                  ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                                  : 'border-rose-400/30 bg-rose-500/15 text-rose-200'
                              }`}
                            >
                              {a.passed ? '✓' : '✗'} {a.label}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-sky-300">Board Diff</div>
                          {simResult.diffSummary.length === 0 ? (
                            <div className="text-[11px] text-slate-400 mt-1">No state delta in this run.</div>
                          ) : (
                            <ul className="mt-1 space-y-0.5 text-[11px] text-emerald-200">
                              {simResult.diffSummary.map((d, i) => (
                                <li key={i}>• {d}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-sky-300">Execution Log</div>
                          {simResult.logEntries.length === 0 ? (
                            <div className="text-[11px] text-slate-400 mt-1">No log entries emitted.</div>
                          ) : (
                            <ul className="mt-1 max-h-36 overflow-y-auto space-y-0.5 text-[11px] text-slate-200">
                              {simResult.logEntries.map((l, i) => (
                                <li key={i}>• {l}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
