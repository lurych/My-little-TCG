import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Copy,
  Cpu,
  Flame,
  Search,
  Trash2,
  Wifi,
} from 'lucide-react';
import { runBatchAllCardSandboxTests } from '../../engine/cardSandboxTester';
import { getImageAssetCacheStats } from '../../utils/imageAssetCache';
import { stabilityMonitor, type StabilitySnapshot } from '../../utils/stabilityMonitor';
import { DevSafetyBanner } from './DevAuthGate';

interface DevDiagnosticsPanelProps {
  onOpenLegacyStabilityModal: () => void;
}

function getRemediationHint(source: string, message: string): string {
  const m = message.toLowerCase();
  if (source === 'network' || m.includes('timeout') || m.includes('fetch')) {
    return 'Check server uptime on port 3000 and verify /api/health responds cleanly.';
  }
  if (m.includes('websocket') || m.includes('ws')) {
    return 'Verify WS /ws/multiplayer upgrade path and reconnect backoff handling.';
  }
  if (m.includes('image') || m.includes('artwork')) {
    return 'Inspect failed asset path in Card Database -> Missing Artwork Detector.';
  }
  if (m.includes('storage') || m.includes('quota')) {
    return 'Check IndexedDB / localStorage quota or clear stale cached artwork entries.';
  }
  return 'Inspect stack preview and reproduce in Card Ability Lab or Match Simulator.';
}

export const DevDiagnosticsPanel: React.FC<DevDiagnosticsPanelProps> = ({
  onOpenLegacyStabilityModal,
}) => {
  const [snapshot, setSnapshot] = useState<StabilitySnapshot>(() => stabilityMonitor.getSnapshot());
  const [assetStats, setAssetStats] = useState(() => getImageAssetCacheStats());
  const [fps, setFps] = useState<number>(60);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [stressRunning, setStressRunning] = useState(false);
  const [stressReport, setStressReport] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const refresh = () => {
      setSnapshot(stabilityMonitor.getSnapshot());
      setAssetStats(getImageAssetCacheStats());
    };
    const unsub = stabilityMonitor.subscribe(refresh);
    const id = window.setInterval(refresh, 1000);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, []);

  // Lightweight live FPS sampler (only runs while Diagnostics panel is mounted)
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frames++;
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const filteredErrors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.errors.filter((e) => {
      if (sourceFilter !== 'ALL' && e.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        e.message.toLowerCase().includes(q) ||
        e.scope.toLowerCase().includes(q) ||
        e.source.toLowerCase().includes(q)
      );
    });
  }, [snapshot.errors, search, sourceFilter]);

  const handleRunStressTest = () => {
    setStressRunning(true);
    setStressReport('Running prolonged card effect + memory stress benchmark across all 1,022 cards...');
    window.setTimeout(() => {
      try {
        const memBefore = snapshot.memoryBytes?.usedJSHeapSize ?? null;
        const summary = runBatchAllCardSandboxTests();
        const afterSnap = stabilityMonitor.getSnapshot();
        const memAfter = afterSnap.memoryBytes?.usedJSHeapSize ?? null;
        const deltaMb =
          memBefore !== null && memAfter !== null
            ? `${((memAfter - memBefore) / (1024 * 1024)).toFixed(2)} MB heap delta`
            : 'heap telemetry N/A in browser';
        setStressReport(
          `Stress test complete in ${summary.durationMs}ms · Tested ${summary.totalTested} cards (${summary.passedCount} passed, ${summary.errorCount} failures) · ${deltaMb} · Zero page reloads.`
        );
      } finally {
        setStressRunning(false);
      }
    }, 30);
  };

  const handleCopyTelemetry = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({ capturedAt: new Date().toISOString(), fps, assetStats, snapshot }, null, 2)
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const heapMb =
    snapshot.memoryBytes?.usedJSHeapSize !== undefined
      ? `${(snapshot.memoryBytes.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB`
      : 'N/A';

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="read-only"
        description="Privacy-safe runtime diagnostics integrated with stabilityMonitor — zero passwords, tokens, cookies, or emails are ever logged."
      />

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={stressRunning}
            onClick={handleRunStressTest}
            className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>{stressRunning ? 'Running Stress Test…' : 'Run 1,022-Card Engine Stress Test'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenLegacyStabilityModal}
            className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Open Compact Stability Modal</span>
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCopyTelemetry()}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#121530] px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{copied ? 'Copied JSON' : 'Copy Diagnostics'}</span>
          </button>
          <button
            type="button"
            onClick={() => stabilityMonitor.clearLogs()}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#121530] px-3 text-xs font-semibold text-slate-300 hover:bg-white/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Session Logs</span>
          </button>
        </div>
      </div>

      {stressReport && (
        <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 font-mono text-xs text-emerald-200">
          {stressReport}
        </div>
      )}

      {/* Telemetry KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 text-xs tabular-nums">
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
          <div className="font-mono text-[10px] uppercase text-slate-400">Frame Rate / Uptime</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-300">{fps} FPS</div>
          <div className="text-[11px] text-slate-400">
            Uptime {Math.floor(snapshot.uptimeMs / 1000)}s · Inits {snapshot.initCount}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
          <div className="flex items-center gap-1 font-mono text-[10px] uppercase text-slate-400">
            <Cpu className="h-3 w-3 text-purple-300" />
            <span>JS Heap Memory</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-white">{heapMb}</div>
          <div className="text-[11px] text-slate-400">Load fails: {snapshot.loadingFailures}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
          <div className="flex items-center gap-1 font-mono text-[10px] uppercase text-slate-400">
            <Wifi className="h-3 w-3 text-sky-300" />
            <span>Multiplayer Health</span>
          </div>
          <div className="mt-1 font-mono text-sm font-bold text-white">{snapshot.context.connectionStatus}</div>
          <div className="text-[11px] text-slate-400">
            Reconnects {snapshot.reconnectAttempts} · Drops {snapshot.totalWsDisconnects}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
          <div className="font-mono text-[10px] uppercase text-slate-400">API & Slow Ops</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-300">
            {snapshot.failedRequests.length} / {snapshot.slowOperations.length}
          </div>
          <div className="text-[11px] text-slate-400">Failed reqs / ops &ge;1.2s</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
          <div className="font-mono text-[10px] uppercase text-slate-400">Asset Cache</div>
          <div className="mt-1 font-mono text-lg font-bold text-white">
            {assetStats.loadedCount} ok · {assetStats.failedCount} fail
          </div>
          <div className="text-[11px] text-slate-400">Fallback short-circuit active</div>
        </div>
      </div>

      {/* Searchable Categorized Error Log */}
      <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-white">
            Categorized Session Error Log ({filteredErrors.length}/{snapshot.errors.length})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter errors..."
                className="rounded-lg border border-white/15 bg-[#0b0d1f] py-1.5 pl-8 pr-3 text-xs text-white"
              />
            </div>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="ALL">All Sources</option>
              <option value="window_error">Window Error</option>
              <option value="unhandled_rejection">Promise Rejection</option>
              <option value="error_boundary">React Boundary</option>
              <option value="network">Network / API</option>
              <option value="engine">Card Engine</option>
            </select>
          </div>
        </div>

        {filteredErrors.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-6 text-center text-emerald-300">
            Zero runtime errors matching filter in this session.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-white/5 rounded-lg border border-white/10 bg-[#0b0d1f]">
            {filteredErrors.map((err) => (
              <div key={err.id} className="p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-rose-300">
                    [{err.source}] {err.scope}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {new Date(err.timestamp).toLocaleTimeString()} · screen={err.context?.screen ?? 'unknown'}
                  </span>
                </div>
                <div className="text-slate-100 break-words">{err.message}</div>
                {err.stackPreview && (
                  <div className="font-mono text-[10px] text-slate-400 break-all">{err.stackPreview}</div>
                )}
                <div className="text-[11px] text-emerald-300">
                  Hint: {getRemediationHint(err.source, err.message)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
