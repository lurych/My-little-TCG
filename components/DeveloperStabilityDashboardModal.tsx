import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Cpu,
  ImageOff,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { getImageAssetCacheStats } from '../utils/imageAssetCache';
import { stabilityMonitor, type StabilitySnapshot } from '../utils/stabilityMonitor';

interface DeveloperStabilityDashboardModalProps {
  onLockDeveloperMode?: () => void;
  onClose: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

function formatMb(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return 'N/A';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type DashboardTab = 'overview' | 'errors' | 'network' | 'assets' | 'lifecycle';

export const DeveloperStabilityDashboardModal: React.FC<DeveloperStabilityDashboardModalProps> = ({
  onLockDeveloperMode,
  onClose,
}) => {
  const [snapshot, setSnapshot] = useState<StabilitySnapshot>(() => stabilityMonitor.getSnapshot());
  const [assetStats, setAssetStats] = useState(() => getImageAssetCacheStats());
  const [tab, setTab] = useState<DashboardTab>('overview');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setSnapshot(stabilityMonitor.getSnapshot());
      setAssetStats(getImageAssetCacheStats());
    };
    const unsubscribe = stabilityMonitor.subscribe(refresh);
    const ticker = window.setInterval(refresh, 1000);
    return () => {
      unsubscribe();
      window.clearInterval(ticker);
    };
  }, []);

  const handleCopyJson = async () => {
    try {
      const payload = {
        capturedAt: new Date().toISOString(),
        uptimeMs: snapshot.uptimeMs,
        initCount: snapshot.initCount,
        loadingFailures: snapshot.loadingFailures,
        reconnectAttempts: snapshot.reconnectAttempts,
        totalWsDisconnects: snapshot.totalWsDisconnects,
        context: snapshot.context,
        memoryBytes: snapshot.memoryBytes,
        imageCache: assetStats,
        initEvents: snapshot.initEvents,
        errors: snapshot.errors,
        failedRequests: snapshot.failedRequests,
        slowOperations: snapshot.slowOperations,
        assetFailures: snapshot.assetFailures,
      };
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const healthGood =
    snapshot.errors.length === 0 &&
    snapshot.loadingFailures === 0 &&
    snapshot.context.connectionFailure === 'none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Stability Dashboard"
    >
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-emerald-400/35 bg-[#121029] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#191538] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-white sm:text-lg">
                  Developer Stability & Performance Dashboard
                </h2>
                <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  Internal Only
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Privacy-safe runtime telemetry · Zero passwords, tokens, cookies, or emails stored
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied JSON' : 'Copy Diagnostics'}</span>
            </button>
            <button
              type="button"
              onClick={() => stabilityMonitor.clearLogs()}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Logs</span>
            </button>
            {onLockDeveloperMode && (
              <button
                type="button"
                onClick={onLockDeveloperMode}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Hide Dev Tools</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close Stability Dashboard"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-[#151231] px-4 py-2.5 sm:px-5">
          {([
            { id: 'overview', label: 'Overview' },
            { id: 'errors', label: `Errors (${snapshot.errors.length})` },
            { id: 'network', label: `Network & Slow (${snapshot.failedRequests.length + snapshot.slowOperations.length})` },
            { id: 'assets', label: `Artwork Assets (${snapshot.assetFailures.length})` },
            { id: 'lifecycle', label: `Init & WS (${snapshot.initEvents.length})` },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 sm:p-5">
          {tab === 'overview' && (
            <>
              {/* Status Strip */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
                  healthGood
                    ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-100'
                    : 'border-amber-400/40 bg-amber-950/35 text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {healthGood ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-300" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-300" />
                  )}
                  <span>
                    {healthGood
                      ? 'Runtime healthy — no uncaught errors, loading failures, or active connection faults.'
                      : 'Diagnostics detected logged warnings/faults — inspect tabs for details.'}
                  </span>
                </div>
                <span className="font-mono-num text-[11px] text-slate-300">
                  Screen: <strong className="text-white">{snapshot.context.screen}</strong>
                  {snapshot.context.inMatch ? ' · In Match' : ''}
                  {snapshot.context.roomCode ? ` · Room ${snapshot.context.roomCode}` : ''}
                </span>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-[#181537] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Session Uptime</span>
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-white">
                    {formatDuration(snapshot.uptimeMs)}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Init runs: {snapshot.initCount} · Load fails: {snapshot.loadingFailures}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#181537] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Wifi className="h-3.5 w-3.5 text-sky-300" />
                    <span>Multiplayer WS</span>
                  </div>
                  <div className="mt-1 font-mono-num text-sm font-bold text-white">
                    {snapshot.context.connectionStatus}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Fault: {snapshot.context.connectionFailure} · Reconnects: {snapshot.reconnectAttempts} (Drops:{' '}
                    {snapshot.totalWsDisconnects})
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#181537] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Cpu className="h-3.5 w-3.5 text-purple-300" />
                    <span>JS Heap Memory</span>
                  </div>
                  {snapshot.memoryBytes ? (
                    <>
                      <div className="mt-1 font-mono-num text-lg font-bold text-white">
                        {formatMb(snapshot.memoryBytes.usedJSHeapSize)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        Total: {formatMb(snapshot.memoryBytes.totalJSHeapSize)} / Limit:{' '}
                        {formatMb(snapshot.memoryBytes.jsHeapSizeLimit)}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-1 text-sm font-semibold text-slate-300">Unavailable</div>
                      <div className="mt-0.5 text-[10px] text-slate-400">Browser does not expose performance.memory</div>
                    </>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#181537] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <ImageOff className="h-3.5 w-3.5 text-amber-300" />
                    <span>Artwork Cache</span>
                  </div>
                  <div className="mt-1 font-mono-num text-lg font-bold text-white">
                    {assetStats.loadedCount} ok / {assetStats.failedCount} fail
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Failed URLs short-circuit to card fallback
                  </div>
                </div>
              </div>

              {/* Active Runtime Context */}
              <div className="rounded-xl border border-white/10 bg-[#181537] p-3.5 text-xs">
                <div className="mb-2 font-bold uppercase tracking-wider text-slate-300">Active Runtime Context</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div>
                    <span className="text-slate-400">Screen:</span>{' '}
                    <span className="font-mono-num text-white">{snapshot.context.screen}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">In Match:</span>{' '}
                    <span className="font-mono-num text-white">{snapshot.context.inMatch ? 'Yes' : 'No'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Room Code:</span>{' '}
                    <span className="font-mono-num text-white">{snapshot.context.roomCode ?? 'None'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Active Effect:</span>{' '}
                    <span className="font-mono-num text-white">{snapshot.context.activeEffect ?? 'Idle'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Sanitized Errors:</span>{' '}
                    <span className="font-mono-num text-white">{snapshot.errors.length}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Failed API Calls:</span>{' '}
                    <span className="font-mono-num text-white">{snapshot.failedRequests.length}</span>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'errors' && (
            <div className="space-y-2">
              {snapshot.errors.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#181537] p-6 text-center text-xs text-slate-400">
                  No runtime errors recorded in this session.
                </div>
              ) : (
                snapshot.errors.map((err) => (
                  <div key={err.id} className="rounded-xl border border-rose-400/25 bg-[#1b142d] p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-rose-300">
                        [{err.source}] {err.scope}
                      </span>
                      <span className="font-mono-num text-[10px] text-slate-400">
                        {formatTime(err.timestamp)} · screen={err.context?.screen ?? 'unknown'}
                        {err.context?.inMatch ? ' · inMatch' : ''}
                      </span>
                    </div>
                    <div className="text-slate-100 break-words">{err.message}</div>
                    {err.stackPreview && (
                      <div className="font-mono-num text-[10px] text-slate-400 break-all">{err.stackPreview}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'network' && (
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                  Failed Requests ({snapshot.failedRequests.length})
                </div>
                {snapshot.failedRequests.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#181537] p-4 text-center text-xs text-slate-400">
                    No failed API requests recorded.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {snapshot.failedRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-[#1c1836] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num font-bold text-amber-300">{req.method}</span>{' '}
                          <span className="font-mono-num text-white break-all">{req.endpoint}</span>
                          {req.error && <div className="text-[11px] text-rose-300">{req.error}</div>}
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-300 shrink-0">
                          {req.timedOut ? 'TIMEOUT' : `HTTP ${req.status}`} · {req.durationMs}ms ·{' '}
                          {formatTime(req.timestamp)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                  Slow Operations (&ge; 1200ms) ({snapshot.slowOperations.length})
                </div>
                {snapshot.slowOperations.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#181537] p-4 text-center text-xs text-slate-400">
                    No slow operations recorded.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {snapshot.slowOperations.map((op, i) => (
                      <div
                        key={`${op.timestamp}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#181537] px-3 py-2 text-xs"
                      >
                        <span className="font-mono-num text-white">{op.label}</span>
                        <span className="font-mono-num text-[11px] text-amber-300">
                          {op.durationMs}ms {op.detail ? `· ${op.detail}` : ''} · {formatTime(op.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'assets' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#181537] px-3.5 py-2.5 text-xs">
                <span>
                  Cached artwork status: <strong className="text-emerald-300">{assetStats.loadedCount} loaded</strong>,{' '}
                  <strong className="text-amber-300">{assetStats.failedCount} failed (using fallback)</strong>
                </span>
              </div>
              {snapshot.assetFailures.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#181537] p-6 text-center text-xs text-slate-400">
                  No card artwork asset load failures recorded.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {snapshot.assetFailures.map((a, i) => (
                    <div
                      key={`${a.url}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-[#1c1836] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono-num text-amber-200 break-all">{a.url}</div>
                        {(a.cardNumber || a.cardId) && (
                          <div className="text-[11px] text-slate-400">
                            Card: {a.cardNumber ?? a.cardId}
                          </div>
                        )}
                      </div>
                      <span className="font-mono-num text-[10px] text-slate-400">{formatTime(a.timestamp)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'lifecycle' && (
            <div className="space-y-2">
              {snapshot.initEvents.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#181537] p-6 text-center text-xs text-slate-400">
                  No lifecycle events recorded yet.
                </div>
              ) : (
                snapshot.initEvents.map((ev, i) => (
                  <div
                    key={`${ev.timestamp}-${i}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#181537] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <RefreshCw className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                      <span className="font-mono-num font-bold text-sky-200">{ev.stage}</span>
                      <span className="text-slate-200 truncate">{ev.detail}</span>
                    </div>
                    <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                      {typeof ev.durationMs === 'number' ? `${ev.durationMs}ms · ` : ''}
                      {formatTime(ev.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
