import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Info,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  runStorylineIntegrityScan,
  type StorylineDiagnosticSeverity,
} from '../../game/storylineIntegrityScanner';
import type { PlayerSaveState } from '../../types/rpg';

interface DevStoryDiagnosticsPanelProps {
  save?: PlayerSaveState | null;
  onReconcileSave?: () => void;
}

export const DevStoryDiagnosticsPanel: React.FC<DevStoryDiagnosticsPanelProps> = ({
  save,
  onReconcileSave,
}) => {
  const [scanTick, setScanTick] = useState(0);
  const [severityFilter, setSeverityFilter] = useState<'all' | StorylineDiagnosticSeverity>('all');
  const [activeTab, setActiveTab] = useState<'findings' | 'progression' | 'npcs'>('findings');
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);

  const report = useMemo(
    () => runStorylineIntegrityScan({ save: save ?? null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [save, scanTick]
  );

  const visibleFindings = useMemo(
    () =>
      severityFilter === 'all'
        ? report.findings
        : report.findings.filter((f) => f.severity === severityFilter),
    [report.findings, severityFilter]
  );

  const handleReconcile = () => {
    if (!onReconcileSave) return;
    onReconcileSave();
    setScanTick((t) => t + 1);
    setReconcileMessage('Active player save reconciled safely — no progress was reset.');
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary Strip */}
      <div className="rounded-2xl border border-white/10 bg-[#121633] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Compass className="h-4 w-4" />
              <span>Storyline Integrity &amp; Daily Refresh Diagnostics</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-white">
              Storyline Progression, Quest Flow &amp; NPC Audit
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              Audits every chapter, quest prerequisite, redirect target, POI reward card, NPC dialogue tree, contextual dialogue state, and rolling 24h daily refresh policy.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {save && onReconcileSave && (
              <button
                type="button"
                onClick={handleReconcile}
                className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>Reconcile Active Save</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setReconcileMessage(null);
                setScanTick((t) => t + 1);
              }}
              className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Re-run Scan</span>
            </button>
          </div>
        </div>

        {reconcileMessage && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{reconcileMessage}</span>
          </div>
        )}

        {/* Metrics Row */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Health Score</div>
            <div
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                report.healthScore >= 95
                  ? 'text-emerald-400'
                  : report.healthScore >= 75
                    ? 'text-amber-300'
                    : 'text-rose-400'
              }`}
            >
              {report.healthScore}%
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Main Story Sim</div>
            <div
              className={`mt-1 text-sm font-bold ${
                report.metrics.mainStorySimulationPassed ? 'text-emerald-300' : 'text-rose-400'
              }`}
            >
              {report.metrics.mainStorySimulationPassed ? 'Ch.1→Ch.5 Pass' : 'Blocked'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Quests Audited</div>
            <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
              {report.metrics.questsCount} ({report.metrics.mainQuestsCount}M / {report.metrics.sideQuestsCount}S)
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">NPCs &amp; Map</div>
            <div className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
              {report.metrics.npcsCount} NPCs · {report.metrics.locationsCount} Areas
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Errors / Warns</div>
            <div className="mt-1 font-mono text-sm font-bold tabular-nums">
              <span className={report.counts.error > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {report.counts.error}E
              </span>
              <span className="text-slate-500"> · </span>
              <span className={report.counts.warning > 0 ? 'text-amber-300' : 'text-slate-300'}>
                {report.counts.warning}W
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Scan Time</div>
            <div className="mt-1 font-mono text-sm font-bold text-sky-300 tabular-nums">{report.durationMs} ms</div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#10132c] p-1">
          {(
            [
              { id: 'findings', label: `Findings (${report.findings.length})` },
              { id: 'progression', label: `Progression Map (${report.progressionMap.length})` },
              { id: 'npcs', label: `NPC Dialogue & Daily (${report.npcSummaries.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                activeTab === tab.id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'findings' && (
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#10132c] p-1 text-[11px]">
            {(['all', 'error', 'warning', 'info'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`min-h-[32px] whitespace-nowrap rounded-lg px-2.5 font-semibold capitalize ${
                  severityFilter === sev ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab 1: Diagnostic Findings */}
      {activeTab === 'findings' && (
        <div className="rounded-2xl border border-white/10 bg-[#121633] p-4">
          {visibleFindings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <ShieldCheck className="h-10 w-10 text-emerald-400" />
              <div className="mt-2 font-display text-base font-bold text-white">
                All Storyline, Quest &amp; Daily Refresh Checks Passed
              </div>
              <p className="mt-1 max-w-md text-xs text-slate-300">
                Zero broken progression chains, zero invalid redirects, zero broken card reward IDs, and 100% verified Ch.1–Ch.5 completion flow.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleFindings.map((f) => (
                <div
                  key={f.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    f.severity === 'error'
                      ? 'border-rose-400/40 bg-rose-500/10'
                      : f.severity === 'warning'
                        ? 'border-amber-400/35 bg-amber-500/10'
                        : 'border-sky-400/30 bg-sky-500/10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-white">
                      {f.severity === 'error' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                      ) : f.severity === 'warning' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                      ) : (
                        <Info className="h-4 w-4 shrink-0 text-sky-300" />
                      )}
                      <span>{f.itemLabel}</span>
                      <span className="font-mono text-[10px] text-slate-400">· {f.code}</span>
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300">
                      {f.domain} · {f.severity}
                    </span>
                  </div>
                  <p className="mt-1.5 text-slate-100">{f.message}</p>
                  <p className="mt-1 text-[11px] text-slate-300">Recommendation: {f.recommendation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Progression Chain Map */}
      {activeTab === 'progression' && (
        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#121633] p-4">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Ch</th>
                <th className="py-2 pr-3">Quest</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Giver</th>
                <th className="py-2 pr-3">Target Area</th>
                <th className="py-2 pr-3">Redirect Route</th>
                {save && <th className="py-2">Active Save</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {report.progressionMap.map((row) => (
                <tr key={row.questId} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 font-mono font-bold text-amber-300">Ch.{row.chapter}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-white">{row.questTitle}</div>
                    <div className="font-mono text-[10px] text-slate-400">{row.questId}</div>
                  </td>
                  <td className="py-2.5 pr-3 capitalize text-slate-300">{row.category}</td>
                  <td className="py-2.5 pr-3 text-slate-200">{row.giverNpcName}</td>
                  <td className="py-2.5 pr-3 text-sky-300">{row.targetLocationName}</td>
                  <td className="py-2.5 pr-3 text-slate-300">
                    <span className="font-mono text-[10px] text-emerald-300">{row.redirectKind}</span> ·{' '}
                    {row.redirectLabel}
                  </td>
                  {save && (
                    <td className="py-2.5 font-mono text-[11px] text-amber-200">{row.activeSaveStatus}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: NPC Dialogue & Daily Refresh Table */}
      {activeTab === 'npcs' && (
        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#121633] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs text-slate-300">
            <Sparkles className="h-4 w-4 text-amber-300" />
            <span>Every NPC supports rolling 24-hour authoritative Daily Conversations plus progression-aware contextual greetings.</span>
          </div>
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">NPC</th>
                <th className="py-2 pr-3">Locations</th>
                <th className="py-2 pr-3">Quests</th>
                <th className="py-2 pr-3">Dialogue Nodes</th>
                <th className="py-2 pr-3">Daily Topics</th>
                {save && <th className="py-2 pr-3">Active Dialogue State</th>}
                {save && <th className="py-2">Daily Check-In</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {report.npcSummaries.map((npc) => (
                <tr key={npc.npcId} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 font-semibold text-white">{npc.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-sky-300">
                    {[npc.homeLocation, ...npc.travelLocations].join(', ')}
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-200">{npc.questCount}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-200">{npc.dialogueNodeCount}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-emerald-300">{npc.dailyTopicCount}</td>
                  {save && <td className="py-2.5 pr-3 text-amber-200">{npc.dialogueStateLabel ?? '—'}</td>}
                  {save && <td className="py-2.5 font-mono text-[11px] text-emerald-300">{npc.dailyStatusLabel ?? '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
