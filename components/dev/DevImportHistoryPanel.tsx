import React, { useEffect, useMemo, useState } from 'react';
import { FolderSync, ImagePlus, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { listImportBatchHistory } from '../../storage/cardArtworkStorage';
import {
  fetchDevImportHistory,
  recordCentralImportHistory,
  revertCentralImportHistory,
} from '../../dev/devApiClient';
import type { BulkImportHistoryEntry } from '../../types/artworkImporter';
import type { CardImageOverride } from '../../types/card';
import type { DevAuthStatus, DevImportHistoryRecord } from '../../types/devCentre';
import { DevConfirmDialog, DevSafetyBanner } from './DevAuthGate';

interface DevImportHistoryPanelProps {
  authStatus: DevAuthStatus | null;
  customImages: Record<string, CardImageOverride>;
  onOpenArtworkImporter: () => void;
}

export const DevImportHistoryPanel: React.FC<DevImportHistoryPanelProps> = ({
  authStatus,
  customImages,
  onOpenArtworkImporter,
}) => {
  const [localHistory, setLocalHistory] = useState<BulkImportHistoryEntry[]>([]);
  const [serverHistory, setServerHistory] = useState<DevImportHistoryRecord[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [revertTarget, setRevertTarget] = useState<DevImportHistoryRecord | null>(null);

  const loadAll = async () => {
    try {
      const local = await listImportBatchHistory(60);
      setLocalHistory(local);
    } catch {
      setLocalHistory([]);
    }
    if (authStatus?.authenticated) {
      const srv = await fetchDevImportHistory();
      if (srv.ok) setServerHistory(srv.data.imports);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [authStatus?.authenticated]);

  const handleSyncLocalBatchToServer = async (entry: BulkImportHistoryEntry) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await recordCentralImportHistory({
        assetType: 'card_artwork_batch',
        sourceLabel: `Local Bulk Batch ${entry.batchId}`,
        totalFiles: entry.summary.filesReceived,
        matchedCount: entry.summary.successfullyMatched,
        importedCount: entry.summary.successfullyImported,
        replacedCount: entry.summary.alreadyImportedOrConflicts,
        failedCount: entry.summary.failedCount,
        unmatchedCount: entry.summary.unmatchedCount,
        sampleFiles: [],
        notes: `Synced from IndexedDB bulk importer (${new Date(entry.createdAt).toISOString()})`,
      });
      if (res.ok) {
        setServerHistory(res.data.imports);
        setNotice(`Synced batch ${entry.batchId} to central server import history.`);
      } else {
        setNotice(`Error: ${res.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRevert = async () => {
    if (!revertTarget) return;
    setBusy(true);
    try {
      const res = await revertCentralImportHistory(revertTarget.id);
      if (res.ok) {
        setServerHistory(res.data.imports);
        setNotice(`Marked import record ${revertTarget.id} as rolled back in audit & import history.`);
      } else {
        setNotice(`Error: ${res.error}`);
      }
    } finally {
      setBusy(false);
      setRevertTarget(null);
    }
  };

  const filteredServer = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return serverHistory;
    return serverHistory.filter(
      (r) =>
        r.sourceLabel.toLowerCase().includes(q) ||
        r.assetType.toLowerCase().includes(q) ||
        r.actor.toLowerCase().includes(q)
    );
  }, [serverHistory, search]);

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="live-change"
        description="Centralized asset & artwork import history. Preserves both the existing Bulk Card Artwork Importer (IndexedDB) and official public/assets/aistudio/ card assets."
      />

      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 text-xs tabular-nums">
        <div className="text-slate-300">
          Browser IndexedDB Overrides <strong className="text-white">{Object.keys(customImages).length}</strong> ·
          Local Batch Logs <strong className="text-white">{localHistory.length}</strong> · Server History Records{' '}
          <strong className="text-amber-300">{serverHistory.length}</strong>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenArtworkImporter}
            className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Open Bulk Card Artwork Importer</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#121530] px-3 text-xs text-slate-200 hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12 text-xs">
        {/* Local IndexedDB Bulk Artwork Batches */}
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
          <div className="border-b border-white/10 px-4 py-3 font-bold text-white">
            Browser Bulk Artwork Batches ({localHistory.length})
          </div>
          {localHistory.length === 0 ? (
            <div className="p-6 text-center text-slate-400">
              No bulk artwork batches recorded in IndexedDB yet. Launch the Bulk Card Artwork Importer to import card scans.
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto divide-y divide-white/5">
              {localHistory.map((h) => (
                <div key={h.batchId} className="p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-amber-300">{h.batchId}</span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {new Date(h.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                    Total {h.summary.filesReceived} · Imported {h.summary.successfullyImported} · Conflicts{' '}
                    {h.summary.alreadyImportedOrConflicts} · Failed {h.summary.failedCount} · Unmatched{' '}
                    {h.summary.unmatchedCount}
                  </div>
                  {authStatus?.authenticated && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSyncLocalBatchToServer(h)}
                      className="flex items-center gap-1 rounded border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                    >
                      <FolderSync className="h-3 w-3" />
                      <span>Archive to Central Server Log</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Central Server Import History */}
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
            <span className="font-bold text-white">Central Server Import History ({filteredServer.length})</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search imports..."
                className="rounded-lg border border-white/15 bg-[#0b0d1f] py-1.5 pl-8 pr-3 text-xs text-white"
              />
            </div>
          </div>

          {!authStatus?.authenticated ? (
            <div className="p-6 text-center text-amber-200">
              Authorize your Server Developer Session to view and manage central import history and rollbacks.
            </div>
          ) : filteredServer.length === 0 ? (
            <div className="p-6 text-center text-slate-400">
              No central import records yet. Sync a local batch or import artwork while authorized.
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto divide-y divide-white/5">
              {filteredServer.map((rec) => (
                <div key={rec.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{rec.sourceLabel}</span>
                      <span className="font-mono text-[10px] text-slate-400">{rec.assetType}</span>
                      {rec.revertedAt && (
                        <span className="font-mono text-[10px] font-bold text-rose-400">ROLLED BACK</span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {new Date(rec.timestamp).toLocaleString()} · by {rec.actor} · {rec.importedCount} imported /{' '}
                      {rec.replacedCount} replaced / {rec.failedCount} failed
                    </div>
                  </div>
                  {!rec.revertedAt && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRevertTarget(rec)}
                      className="flex min-h-[32px] items-center gap-1 rounded border border-rose-400/35 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Mark Rollback</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {revertTarget && (
        <DevConfirmDialog
          title={`Rollback Import Record (${revertTarget.sourceLabel})`}
          safetyLevel="destructive"
          summary="Mark this import batch as rolled back in the central audit trail? To remove individual browser-cached images, you can also clear specific cards in the Bulk Artwork Importer."
          confirmLabel="Confirm Rollback"
          busy={busy}
          onConfirm={() => void handleConfirmRevert()}
          onCancel={() => setRevertTarget(null)}
        />
      )}
    </div>
  );
};
