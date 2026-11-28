import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  FileDiff,
  GitBranch,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  compareProjectVersionsApi,
  createPreservationDataBackupApi,
  createProjectChangeLogApi,
  createProjectCheckpointApi,
  exportProjectCheckpointApi,
  fetchPreservationDataBackups,
  fetchProjectChangeLog,
  fetchProjectCheckpoints,
  fetchProjectPreservationStatus,
  fetchProjectRulebookAndInventory,
  previewProjectRestoreApi,
  refreshProjectInventoryApi,
  restoreProjectSourceCodeApi,
  verifyPreservationDataBackupApi,
  verifyProjectCheckpointApi,
} from '../../dev/devApiClient';
import type {
  DevAuthStatus,
  PreservationDataBackupRecord,
  PreservationDataBackupScope,
  ProjectChangeLogEntry,
  ProjectCheckpointKind,
  ProjectCheckpointRecord,
  ProjectCheckpointVerification,
  ProjectInventorySummary,
  ProjectPreservationStatus,
  ProjectRestorePreview,
  ProjectVersionComparison,
} from '../../types/devCentre';
import { DevConfirmDialog, DevSafetyBanner } from './DevAuthGate';

interface DevProjectPreservationPanelProps {
  authStatus: DevAuthStatus | null;
}

type PreservationTab = 'checkpoints' | 'compare' | 'changelog' | 'data-backups' | 'rulebook';

const CHECKPOINT_KIND_LABELS: Record<ProjectCheckpointKind, string> = {
  baseline: 'Baseline',
  'pre-change': 'Pre-Change',
  'post-change': 'Post-Change',
  manual: 'Manual',
  'safety-pre-restore': 'Safety Pre-Restore',
};

const DATA_SCOPE_LABELS: Record<PreservationDataBackupScope, string> = {
  full_data_and_assets: 'Full Data & Uploaded Assets (Accounts + CMS + Asset Manifest)',
  accounts_and_saves: 'Player Accounts, Profiles, Saves & Overrides Only',
  published_cms_and_assets: 'Published CMS Content & Uploaded Image Assets Only',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DevProjectPreservationPanel: React.FC<DevProjectPreservationPanelProps> = ({
  authStatus,
}) => {
  const [tab, setTab] = useState<PreservationTab>('checkpoints');
  const [status, setStatus] = useState<ProjectPreservationStatus | null>(null);
  const [checkpoints, setCheckpoints] = useState<ProjectCheckpointRecord[]>([]);
  const [changelog, setChangelog] = useState<ProjectChangeLogEntry[]>([]);
  const [dataBackups, setDataBackups] = useState<PreservationDataBackupRecord[]>([]);
  const [rulebookMd, setRulebookMd] = useState('');
  const [inventory, setInventory] = useState<ProjectInventorySummary | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Create checkpoint state
  const [cpKind, setCpKind] = useState<ProjectCheckpointKind>('pre-change');
  const [cpLabel, setCpLabel] = useState('');
  const [cpSystems, setCpSystems] = useState('');

  // Integrity verification results map
  const [verifications, setVerifications] = useState<Record<string, ProjectCheckpointVerification>>({});
  const [dataBackupVerifications, setDataBackupVerifications] = useState<
    Record<string, { ok: boolean; error?: string }>
  >({});

  // Restore preview modal state
  const [restorePreview, setRestorePreview] = useState<ProjectRestorePreview | null>(null);

  // Version comparison state
  const [compareFrom, setCompareFrom] = useState('');
  const [compareTo, setCompareTo] = useState('WORKING_TREE');
  const [comparison, setComparison] = useState<ProjectVersionComparison | null>(null);

  // Separate data backup state
  const [dataScope, setDataScope] = useState<PreservationDataBackupScope>('full_data_and_assets');
  const [dataDesc, setDataDesc] = useState('');

  // New Change Log form state
  const [logVersion, setLogVersion] = useState('');
  const [logTask, setLogTask] = useState('');
  const [logSystems, setLogSystems] = useState('');
  const [logNewFeatures, setLogNewFeatures] = useState('');
  const [logTestsSummary, setLogTestsSummary] = useState('');

  const loadAll = useCallback(async () => {
    if (!authStatus?.authenticated) return;
    setBusy(true);
    try {
      const [statusRes, cpRes, logRes, dataRes, ruleRes] = await Promise.all([
        fetchProjectPreservationStatus(),
        fetchProjectCheckpoints(),
        fetchProjectChangeLog(200),
        fetchPreservationDataBackups(),
        fetchProjectRulebookAndInventory(),
      ]);
      if (statusRes.ok) setStatus(statusRes.data.status);
      if (cpRes.ok) {
        setCheckpoints(cpRes.data.checkpoints);
        if (!compareFrom && cpRes.data.checkpoints.length > 0) {
          setCompareFrom(cpRes.data.checkpoints[0].id);
        }
      }
      if (logRes.ok) setChangelog(logRes.data.entries);
      if (dataRes.ok) setDataBackups(dataRes.data.backups);
      if (ruleRes.ok) {
        setRulebookMd(ruleRes.data.rulebookMarkdown);
        setInventory(ruleRes.data.inventory);
      }
    } finally {
      setBusy(false);
    }
  }, [authStatus?.authenticated, compareFrom]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateCheckpoint = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await createProjectCheckpointApi({
        kind: cpKind,
        label: cpLabel.trim() || `${CHECKPOINT_KIND_LABELS[cpKind]} checkpoint`,
        plannedSystems: cpSystems
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      if (res.ok) {
        setCheckpoints(res.data.checkpoints);
        setStatus(res.data.status);
        setCpLabel('');
        setCpSystems('');
        setNotice({
          ok: true,
          text: `Saved verified checkpoint v${res.data.checkpoint.versionNumber} (${res.data.checkpoint.id}) covering ${res.data.checkpoint.fileCount} tracked project files.`,
        });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCheckpoint = async (checkpointId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await verifyProjectCheckpointApi(checkpointId);
      if (res.ok) {
        setVerifications((prev) => ({ ...prev, [checkpointId]: res.data.verification }));
        setNotice({
          ok: res.data.verification.ok,
          text: res.data.verification.ok
            ? `Checkpoint ${checkpointId} passed full SHA-256 manifest & object integrity verification.`
            : `Integrity check FAILED for ${checkpointId}: ${res.data.verification.issues.join(' | ')}`,
        });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportCheckpoint = async (checkpointId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await exportProjectCheckpointApi(checkpointId);
      if (res.ok) {
        const blob = new Blob([JSON.stringify(res.data.bundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = res.data.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setNotice({ ok: true, text: `Exported verified checkpoint manifest bundle: ${res.data.fileName}` });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewRestore = async (checkpointId: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await previewProjectRestoreApi(checkpointId);
      if (res.ok) {
        setRestorePreview(res.data.preview);
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await restoreProjectSourceCodeApi(restorePreview.checkpoint.id, 'RESTORE SOURCE CODE');
      if (res.ok) {
        setCheckpoints(res.data.checkpoints);
        setChangelog(res.data.changelog);
        setStatus(res.data.status);
        setNotice({
          ok: true,
          text: `Restored source code to v${res.data.restoredCheckpoint.versionNumber} (${res.data.restoredFileCount} restored, ${res.data.removedFileCount} removed). Safety checkpoint ${res.data.safetyCheckpoint.id} saved automatically. Live player saves & uploaded assets untouched.`,
        });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
      setRestorePreview(null);
    }
  };

  const handleCompare = async () => {
    if (!compareFrom) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await compareProjectVersionsApi(compareFrom, compareTo);
      if (res.ok) {
        setComparison(res.data.comparison);
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDataBackup = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await createPreservationDataBackupApi(
        dataScope,
        dataDesc.trim() || `Manual ${DATA_SCOPE_LABELS[dataScope]}`
      );
      if (res.ok) {
        setDataBackups(res.data.backups);
        setStatus(res.data.status);
        setDataDesc('');
        setNotice({
          ok: true,
          text: `Created separate verified data/asset backup ${res.data.backup.id} (${formatBytes(res.data.backup.byteSize)}).`,
        });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyDataBackup = async (backupId: string) => {
    setBusy(true);
    try {
      const res = await verifyPreservationDataBackupApi(backupId);
      if (res.ok) {
        setDataBackupVerifications((prev) => ({
          ...prev,
          [backupId]: { ok: res.data.verification.ok, error: res.data.verification.error },
        }));
        setNotice({
          ok: res.data.verification.ok,
          text: res.data.verification.ok
            ? `Data backup ${backupId} passed SHA-256 verification.`
            : `Data backup verification FAILED: ${res.data.verification.error ?? 'Unknown error'}`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecordChangeLog = async () => {
    if (!logTask.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await createProjectChangeLogApi({
        versionLabel: logVersion.trim() || `v${status?.latestCheckpoint?.versionNumber ?? 1}`,
        taskDescription: logTask.trim(),
        systemsAffected: logSystems
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        newFunctionality: logNewFeatures
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        testsPerformed: logTestsSummary.trim() ? [logTestsSummary.trim()] : [],
        testResults: {
          passed: 1,
          total: 1,
          summary: logTestsSummary.trim() || 'Recorded via Developer Mode',
        },
        checkpointAfterId: status?.latestCheckpoint?.id ?? null,
        status: 'completed',
      });
      if (res.ok) {
        setChangelog(res.data.entries);
        setLogVersion('');
        setLogTask('');
        setLogSystems('');
        setLogNewFeatures('');
        setLogTestsSummary('');
        setNotice({ ok: true, text: `Recorded Change Log entry ${res.data.entry.id}.` });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshInventory = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await refreshProjectInventoryApi();
      if (res.ok) {
        setInventory(res.data.inventory);
        setStatus(res.data.status);
        setNotice({
          ok: true,
          text: `Refreshed docs/PROJECT_INVENTORY.json (${res.data.inventory.totalTrackedFiles} tracked files).`,
        });
      } else {
        setNotice({ ok: false, text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  if (!authStatus?.authenticated) {
    return (
      <div className="space-y-4">
        <DevSafetyBanner
          level="destructive"
          description="Permanent Git + SHA-256 source checkpoints, version diffs, separate database/asset backups, and safe rollback."
        />
        <div className="rounded-xl border border-amber-400/35 bg-[#121530] p-6 text-xs text-amber-200">
          Authorize your server Developer Session above to inspect checkpoints, compare versions, manage the change log, or run safe restores.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      <DevSafetyBanner
        level="live-change"
        description="Dual-layer Git + SHA-256 content-addressed source checkpoints. Restoring source code NEVER overwrites player accounts, saves, or uploaded CMS assets."
      />

      {/* Interrupted Task / Uncheckpointed Drift Alert */}
      {status?.interruptedTaskWarning && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-400/45 bg-rose-950/35 p-3.5 text-rose-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <div className="space-y-0.5">
            <div className="font-bold text-rose-200">Recovery Attention Required</div>
            <div className="text-[11px] leading-relaxed">{status.interruptedTaskWarning}</div>
          </div>
        </div>
      )}

      {/* Top Status Metrics Bar */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Version Control</span>
            <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="text-sm font-bold text-white">
            {status?.gitInitialized ? `Git Active (${status.gitBranch ?? 'main'})` : 'Snapshot Store Active'}
          </div>
          <div className="font-mono text-[10px] text-slate-400">
            {status?.gitHeadCommit ? `HEAD ${status.gitHeadCommit.slice(0, 10)}` : 'Local manifest + blob store'} ·{' '}
            {status?.checkpointCount ?? 0} checkpoint(s)
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Latest Baseline / Version</span>
            <History className="h-3.5 w-3.5 text-amber-300" />
          </div>
          <div className="truncate text-sm font-bold text-white">
            {status?.latestCheckpoint
              ? `v${status.latestCheckpoint.versionNumber} · ${status.latestCheckpoint.label}`
              : 'No checkpoint yet'}
          </div>
          <div className="font-mono text-[10px] text-slate-400">
            {status?.workingTreeDrift.hasChangesSinceLatestCheckpoint
              ? `Drift: +${status.workingTreeDrift.addedCount} ~${status.workingTreeDrift.modifiedCount} -${status.workingTreeDrift.removedCount}`
              : 'Working tree matches latest checkpoint'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Protected Live Data</span>
            <Database className="h-3.5 w-3.5 text-sky-300" />
          </div>
          <div className="text-sm font-bold text-white tabular-nums">
            {status?.protectedDataStatus.playerAccountCount ?? 0} Account(s) · Save v
            {status?.protectedDataStatus.saveSchemaVersion ?? 5}
          </div>
          <div className="font-mono text-[10px] text-slate-400">
            CMS Live v{status?.protectedDataStatus.cmsPublishedVersion ?? 0} ·{' '}
            {status?.protectedDataStatus.cmsAssetCount ?? 0} uploaded /{' '}
            {status?.protectedDataStatus.staticPublicAssetCount ?? 0} static assets
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
            <span>Rulebook & Backups</span>
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="text-sm font-bold text-white tabular-nums">
            {status?.dataBackupCount ?? 0} Data Backup(s) · {status?.changeLogCount ?? 0} Log(s)
          </div>
          <div className="font-mono text-[10px] text-slate-400">
            Rulebook: {status?.rulebookExists ? 'ACTIVE' : 'MISSING'} · Inventory:{' '}
            {status?.inventoryExists ? 'ACTIVE' : 'MISSING'}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'checkpoints', label: 'Checkpoints & Safe Restore', icon: History },
              { id: 'compare', label: 'Compare Versions', icon: FileDiff },
              { id: 'changelog', label: 'Development Change Log', icon: ClipboardList },
              { id: 'data-backups', label: 'Separate DB & Asset Backups', icon: Archive },
              { id: 'rulebook', label: 'Rulebook & Inventory', icon: BookOpen },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 font-semibold transition ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/10 bg-[#121530] text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void loadAll()}
          className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#121530] px-3 text-slate-300 hover:text-white disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 ${
            notice.ok
              ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-200'
              : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
          }`}
        >
          {notice.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* TAB 1: Checkpoints & Safe Restore */}
      {tab === 'checkpoints' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="font-bold text-white">Create Recoverable Source-Code Checkpoint</div>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <select
                value={cpKind}
                onChange={(e) => setCpKind(e.target.value as ProjectCheckpointKind)}
                className="sm:col-span-3 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              >
                <option value="pre-change">Pre-Change Checkpoint</option>
                <option value="post-change">Post-Change Milestone</option>
                <option value="manual">Manual Snapshot</option>
                <option value="baseline">Authoritative Baseline</option>
              </select>
              <input
                type="text"
                value={cpLabel}
                onChange={(e) => setCpLabel(e.target.value)}
                placeholder="Checkpoint label (e.g., Before adding new Story Arc)"
                className="sm:col-span-4 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <input
                type="text"
                value={cpSystems}
                onChange={(e) => setCpSystems(e.target.value)}
                placeholder="Planned systems (comma-separated)"
                className="sm:col-span-3 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateCheckpoint()}
                className="sm:col-span-2 min-h-[38px] whitespace-nowrap rounded-lg bg-amber-500 px-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Save Checkpoint
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
            <div className="border-b border-white/10 px-4 py-3 font-bold text-white">
              Saved Project Checkpoints ({checkpoints.length})
            </div>
            {checkpoints.length === 0 ? (
              <div className="p-6 text-center text-slate-400">
                No project checkpoints recorded yet. Create an Authoritative Baseline above.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {checkpoints.map((cp) => {
                  const ver = verifications[cp.id];
                  return (
                    <div key={cp.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-amber-300">
                            v{cp.versionNumber}
                          </span>
                          <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                            {CHECKPOINT_KIND_LABELS[cp.kind]}
                          </span>
                          <span className="font-semibold text-white">{cp.label}</span>
                          {ver && (
                            <span
                              className={`font-mono text-[10px] font-bold ${
                                ver.ok ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {ver.ok ? 'SHA-256 VERIFIED' : 'INTEGRITY FAILED'}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {new Date(cp.createdAt).toLocaleString()} · by {cp.createdBy} · {cp.fileCount} files (
                          {formatBytes(cp.totalBytes)}) · SHA {cp.manifestSha256.slice(0, 12)}
                          {cp.gitCommitHash ? ` · Git ${cp.gitCommitHash.slice(0, 9)}` : ''}
                        </div>
                        {cp.plannedSystems.length > 0 && (
                          <div className="text-[11px] text-slate-300">
                            Systems: {cp.plannedSystems.join(', ')}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleVerifyCheckpoint(cp.id)}
                          className="flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Verify</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleExportCheckpoint(cp.id)}
                          className="flex min-h-[32px] items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 disabled:opacity-40"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePreviewRestore(cp.id)}
                          className="flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Preview & Restore</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Compare Versions */}
      {tab === 'compare' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="font-bold text-white">Compare Any Two Checkpoints (or Working Tree)</div>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <select
                value={compareFrom}
                onChange={(e) => setCompareFrom(e.target.value)}
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              >
                <option value="">Select Base Version…</option>
                {checkpoints.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    v{cp.versionNumber} · {cp.label} ({cp.kind})
                  </option>
                ))}
              </select>
              <select
                value={compareTo}
                onChange={(e) => setCompareTo(e.target.value)}
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              >
                <option value="WORKING_TREE">Current Live Working Tree</option>
                {checkpoints.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    v{cp.versionNumber} · {cp.label} ({cp.kind})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !compareFrom}
                onClick={() => void handleCompare()}
                className="sm:col-span-2 min-h-[38px] rounded-lg bg-amber-500 px-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Compare
              </button>
            </div>
          </div>

          {comparison && (
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-white">
                  {comparison.fromLabel} → {comparison.toLabel}
                </div>
                <div className="font-mono text-[11px] tabular-nums space-x-3">
                  <span className="text-emerald-400">+{comparison.addedCount} added</span>
                  <span className="text-amber-300">~{comparison.modifiedCount} modified</span>
                  <span className="text-rose-400">-{comparison.removedCount} removed</span>
                  <span className="text-slate-400">{comparison.unchangedCount} unchanged</span>
                </div>
              </div>
              {comparison.affectedSystems.length > 0 && (
                <div className="text-[11px] text-slate-300">
                  <span className="font-semibold text-white">Affected Systems:</span>{' '}
                  {comparison.affectedSystems.join(' · ')}
                </div>
              )}
              {comparison.files.length === 0 ? (
                <div className="rounded-lg border border-emerald-400/25 bg-emerald-950/20 p-3 text-emerald-200">
                  Zero file differences between these two versions.
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto rounded-lg border border-white/10 bg-[#0b0d1f] divide-y divide-white/5 font-mono text-[11px]">
                  {comparison.files.map((f) => (
                    <div key={f.path} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`uppercase font-bold ${
                            f.status === 'added'
                              ? 'text-emerald-400'
                              : f.status === 'removed'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {f.status.slice(0, 3)}
                        </span>
                        <span className="truncate text-slate-100">{f.path}</span>
                      </div>
                      <span className="text-[10px] text-slate-400">{f.system}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Development Change Log */}
      {tab === 'changelog' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="font-bold text-white">Record Development Change Log Entry</div>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                value={logVersion}
                onChange={(e) => setLogVersion(e.target.value)}
                placeholder="Version (e.g. v1.17)"
                className="sm:col-span-2 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <input
                type="text"
                value={logTask}
                onChange={(e) => setLogTask(e.target.value)}
                placeholder="Task description"
                className="sm:col-span-4 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <input
                type="text"
                value={logSystems}
                onChange={(e) => setLogSystems(e.target.value)}
                placeholder="Affected systems (comma-separated)"
                className="sm:col-span-3 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <input
                type="text"
                value={logTestsSummary}
                onChange={(e) => setLogTestsSummary(e.target.value)}
                placeholder="Test results summary"
                className="sm:col-span-3 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <input
                type="text"
                value={logNewFeatures}
                onChange={(e) => setLogNewFeatures(e.target.value)}
                placeholder="New functionality added (comma-separated)"
                className="sm:col-span-9 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <button
                type="button"
                disabled={busy || !logTask.trim()}
                onClick={() => void handleRecordChangeLog()}
                className="sm:col-span-3 min-h-[38px] rounded-lg bg-amber-500 px-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Add Change Entry
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
            <div className="border-b border-white/10 px-4 py-3 font-bold text-white">
              Permanent Development Change Log ({changelog.length})
            </div>
            {changelog.length === 0 ? (
              <div className="p-6 text-center text-slate-400">No change log entries recorded yet.</div>
            ) : (
              <div className="divide-y divide-white/5">
                {changelog.map((entry) => (
                  <div key={entry.id} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-amber-300">{entry.versionLabel}</span>
                        <span className="font-bold text-white">{entry.taskDescription}</span>
                        <span
                          className={`font-mono text-[10px] font-bold uppercase ${
                            entry.status === 'completed'
                              ? 'text-emerald-400'
                              : entry.status === 'failed'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {entry.status}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">
                        {new Date(entry.timestamp).toLocaleString()} · {entry.actor}
                      </span>
                    </div>
                    {entry.systemsAffected.length > 0 && (
                      <div className="text-[11px] text-slate-300">
                        <span className="text-slate-400">Systems:</span> {entry.systemsAffected.join(', ')}
                      </div>
                    )}
                    {entry.newFunctionality.length > 0 && (
                      <div className="text-[11px] text-emerald-200">
                        <span className="text-slate-400">Added:</span> {entry.newFunctionality.join(' · ')}
                      </div>
                    )}
                    {entry.filesModified.length > 0 && (
                      <div className="font-mono text-[10px] text-slate-400">
                        Files ({entry.filesModified.length}): {entry.filesModified.slice(0, 8).join(', ')}
                        {entry.filesModified.length > 8 ? ` +${entry.filesModified.length - 8} more` : ''}
                      </div>
                    )}
                    <div className="font-mono text-[10px] text-slate-400">
                      Tests: {entry.testResults.passed}/{entry.testResults.total} {entry.testResults.summary}
                      {entry.checkpointAfterId ? ` · Checkpoint ${entry.checkpointAfterId}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Separate Database & Uploaded Asset Backups */}
      {tab === 'data-backups' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="font-bold text-white">
              Separate Database, Player Saves & Uploaded Asset Storage Backups
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Source-code checkpoints never touch live player data or uploaded CMS artwork. Use these dedicated backups before schema migrations or major content operations.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <select
                value={dataScope}
                onChange={(e) => setDataScope(e.target.value as PreservationDataBackupScope)}
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              >
                {(Object.keys(DATA_SCOPE_LABELS) as PreservationDataBackupScope[]).map((k) => (
                  <option key={k} value={k}>
                    {DATA_SCOPE_LABELS[k]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={dataDesc}
                onChange={(e) => setDataDesc(e.target.value)}
                placeholder="Backup reason (e.g., Pre-migration v5 -> v6 safety archive)"
                className="sm:col-span-5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreateDataBackup()}
                className="sm:col-span-2 min-h-[38px] whitespace-nowrap rounded-lg bg-amber-500 px-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Backup Data
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
            <div className="border-b border-white/10 px-4 py-3 font-bold text-white">
              Verified Data & Asset Archives ({dataBackups.length})
            </div>
            {dataBackups.length === 0 ? (
              <div className="p-6 text-center text-slate-400">No separate database/asset backups yet.</div>
            ) : (
              <div className="divide-y divide-white/5">
                {dataBackups.map((b) => {
                  const ver = dataBackupVerifications[b.id];
                  return (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-sky-300">{b.scope}</span>
                          <span className="font-semibold text-white">{b.description}</span>
                          {ver && (
                            <span
                              className={`font-mono text-[10px] font-bold ${
                                ver.ok ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {ver.ok ? 'VERIFIED' : 'FAILED'}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {new Date(b.createdAt).toLocaleString()} · {formatBytes(b.byteSize)} · Save Schema v
                          {b.saveSchemaVersion} · Accounts: {b.counts.playerAccounts} · CMS v
                          {b.counts.cmsPublishedVersion} · CMS Assets: {b.counts.cmsUploadedAssets} · Static Assets:{' '}
                          {b.counts.staticPublicAssets} · SHA {b.sha256.slice(0, 12)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleVerifyDataBackup(b.id)}
                        className="flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Verify SHA-256</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Rulebook & Project Baseline Inventory */}
      {tab === 'rulebook' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-white">Structured Project Baseline Inventory</div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRefreshInventory()}
                className="flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh Inventory</span>
              </button>
            </div>
            {inventory ? (
              <div className="space-y-3">
                <div className="font-mono text-[11px] text-slate-300">
                  {inventory.totalTrackedFiles} tracked files · {formatBytes(inventory.totalTrackedBytes)} · Save Schema v
                  {inventory.saveSchemaVersion}
                </div>
                <div className="space-y-1.5">
                  {inventory.implementedSystems.map((sys) => (
                    <div key={sys.name} className="rounded-lg border border-white/10 bg-[#0b0d1f] p-2.5 space-y-0.5">
                      <div className="font-semibold text-white">{sys.name}</div>
                      <div className="text-[11px] text-emerald-300">{sys.regressionCoverage}</div>
                      <div className="font-mono text-[10px] text-slate-400">{sys.keyFiles.join(' · ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-slate-400">Click Refresh Inventory to generate docs/PROJECT_INVENTORY.json.</div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="font-bold text-white">Permanent Development Rulebook (PROJECT_DEVELOPMENT_RULEBOOK.md)</div>
            <pre className="max-h-[540px] overflow-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-[#0b0d1f] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              {rulebookMd || 'Rulebook file not loaded.'}
            </pre>
          </div>
        </div>
      )}

      {/* Safe Source-Code Restore Confirmation Modal */}
      {restorePreview && (
        <DevConfirmDialog
          title={`Safe Source-Code Restore → v${restorePreview.checkpoint.versionNumber}`}
          safetyLevel="destructive"
          summary={`Integrity: ${restorePreview.verification.ok ? 'VERIFIED' : 'FAILED'}. Will restore ${restorePreview.filesToRestore.length} file(s) and remove ${restorePreview.filesToRemove.length} post-checkpoint source file(s). A safety checkpoint of the current working tree is saved automatically first.`}
          details={[
            `Affected systems: ${restorePreview.affectedSystems.join(', ') || 'None (already matches)'}`,
            ...restorePreview.protectedLiveResources,
            ...restorePreview.warnings,
          ]}
          confirmLabel="Restore Source Code"
          requireTypedPhrase="RESTORE SOURCE CODE"
          busy={busy || !restorePreview.canRestore}
          onConfirm={() => void handleConfirmRestore()}
          onCancel={() => setRestorePreview(null)}
        />
      )}
    </div>
  );
};
