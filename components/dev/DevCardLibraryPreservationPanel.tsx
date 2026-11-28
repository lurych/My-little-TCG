import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  FileSpreadsheet,
  FileJson,
  HardDrive,
  History,
  ImagePlus,
  Link2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  cancelCardLibraryBackupJobApi,
  correctCardImageMappingApi,
  executeCardLibraryRestoreApi,
  fetchCardLibraryBackupHistory,
  fetchCardLibraryInventory,
  fetchCardLibraryStorageStatus,
  fetchCentralCardImageRegistry,
  fetchPublicPublishedCms,
  getCardLibraryBackupDownloadUrl,
  getCardLibraryManifestExportUrl,
  pollCardLibraryBackupJobApi,
  previewCardLibraryRestoreUpload,
  retryFailedCardLibraryMigrationsApi,
  runVerifyCompleteCardLibrary,
  startCardLibraryBackupApi,
  startCardLibraryStorageMigration,
} from '../../dev/devApiClient';
import { setCentralCardImageRegistrySnapshot } from '../../data/cards/cardArtworkManifest';
import { applyPublishedCmsBundle } from '../../game/cmsRuntimeRegistry';
import type { DevAuthStatus } from '../../types/devCentre';
import type {
  CardImageInventoryRecord,
  CardLibraryBackupHistoryRecord,
  CardLibraryBackupJob,
  CardLibraryBackupMode,
  CardLibraryInventoryReport,
  CardLibraryMigrationJob,
  CardLibraryRestoreConflictPolicy,
  CardLibraryRestoreMode,
  CardLibraryRestorePreview,
  CardLibraryRestoreReport,
  CardLibraryVerificationReport,
  PermanentStorageProviderStatus,
} from '../../types/cardLibraryPreservation';

interface DevCardLibraryPreservationPanelProps {
  authStatus: DevAuthStatus | null;
  onOpenArtworkImporter?: (initialCardNumber?: string) => void;
  initialSubTab?: PreservationSubTab;
}

type PreservationSubTab = 'backup' | 'restore' | 'inventory' | 'storage';
type InventoryCategoryFilter =
  | 'active_images'
  | 'published_shared_art'
  | 'builtin_official_scan'
  | 'unpublished_shared_draft'
  | 'unregistered_disk_file'
  | 'issues'
  | 'placeholder'
  | 'all';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function triggerFileDownload(url: string, suggestedName?: string): void {
  const link = document.createElement('a');
  link.href = url;
  if (suggestedName) link.download = suggestedName;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const DevCardLibraryPreservationPanel: React.FC<DevCardLibraryPreservationPanelProps> = ({
  authStatus,
  onOpenArtworkImporter,
  initialSubTab = 'backup',
}) => {
  const [subTab, setSubTab] = useState<PreservationSubTab>(initialSubTab);
  const [inventory, setInventory] = useState<CardLibraryInventoryReport | null>(null);
  const [verification, setVerification] = useState<CardLibraryVerificationReport | null>(null);
  const [backups, setBackups] = useState<CardLibraryBackupHistoryRecord[]>([]);
  const [storageStatus, setStorageStatus] = useState<PermanentStorageProviderStatus | null>(null);
  const [lastMigrationJob, setLastMigrationJob] = useState<CardLibraryMigrationJob | null>(null);
  const [migratedCount, setMigratedCount] = useState(0);
  const [migrationFailedCount, setMigrationFailedCount] = useState(0);

  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Backup job controls
  const [backupMode, setBackupMode] = useState<CardLibraryBackupMode>('single');
  const [maxPartSizeMb, setMaxPartSizeMb] = useState<number>(80);
  const [backupReason, setBackupReason] = useState('');
  const [activeJob, setActiveJob] = useState<CardLibraryBackupJob | null>(null);
  const autoDownloadedJobIds = useRef<Set<string>>(new Set());

  // Restore controls
  const [restoreUploading, setRestoreUploading] = useState(false);
  const [restoreExecuting, setRestoreExecuting] = useState(false);
  const [restorePreview, setRestorePreview] = useState<CardLibraryRestorePreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<CardLibraryRestoreMode>('missing_images_only');
  const [conflictPolicy, setConflictPolicy] = useState<CardLibraryRestoreConflictPolicy>('keep_existing');
  const [selectedRestoreIds, setSelectedRestoreIds] = useState<Record<string, boolean>>({});
  const [restoreReport, setRestoreReport] = useState<CardLibraryRestoreReport | null>(null);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);

  // Inventory filters + mapping editor
  const [invFilter, setInvFilter] = useState<InventoryCategoryFilter>('active_images');
  const [invSearch, setInvSearch] = useState('');
  const [invSetFilter, setInvSetFilter] = useState('ALL');
  const [invRarityFilter, setInvRarityFilter] = useState('ALL');
  const [invPage, setInvPage] = useState(0);
  const [remapSourceCardId, setRemapSourceCardId] = useState<string | null>(null);
  const [remapTargetCardId, setRemapTargetCardId] = useState('');
  const [remapBusy, setRemapBusy] = useState(false);

  // Migration controls
  const [migrating, setMigrating] = useState(false);
  const [includeBuiltinInMigration, setIncludeBuiltinInMigration] = useState(true);

  const isAuthed = Boolean(authStatus?.authenticated);

  const refreshAll = useCallback(async () => {
    if (!isAuthed) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [invRes, bkpRes, storRes] = await Promise.all([
        fetchCardLibraryInventory(),
        fetchCardLibraryBackupHistory(),
        fetchCardLibraryStorageStatus(),
      ]);
      if (invRes.ok) {
        setInventory(invRes.data.inventory);
      } else {
        setErrorMsg(invRes.error);
      }
      if (bkpRes.ok) {
        setBackups(bkpRes.data.backups);
      }
      if (storRes.ok) {
        setStorageStatus(storRes.data.storageStatus);
        setLastMigrationJob(storRes.data.lastJob);
        setMigratedCount(storRes.data.migratedRecordsCount);
        setMigrationFailedCount(storRes.data.failedRecordsCount);
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthed]);

  useEffect(() => {
    if (isAuthed) {
      void refreshAll();
    }
  }, [isAuthed, refreshAll]);

  // Poll running backup job until finished/cancelled/failed
  useEffect(() => {
    if (!activeJob || activeJob.status !== 'running' || !isAuthed) return;
    const timer = window.setInterval(async () => {
      const res = await pollCardLibraryBackupJobApi(activeJob.jobId);
      if (!res.ok) return;
      const nextJob = res.data.job;
      setActiveJob(nextJob);
      if (nextJob.status !== 'running') {
        void refreshAll();
        if (
          nextJob.status === 'completed' &&
          nextJob.backupRecord &&
          nextJob.backupRecord.verificationPassed &&
          !autoDownloadedJobIds.current.has(nextJob.jobId)
        ) {
          autoDownloadedJobIds.current.add(nextJob.jobId);
          // Auto-start browser download for part 1 immediately once verified
          const firstPart = nextJob.backupRecord.parts[0];
          if (firstPart) {
            triggerFileDownload(
              getCardLibraryBackupDownloadUrl(nextJob.backupRecord.id, firstPart.partNumber),
              nextJob.backupRecord.parts.length > 1
                ? `${nextJob.backupRecord.name}_part_01_of_${String(nextJob.backupRecord.parts.length).padStart(2, '0')}.zip`
                : `${nextJob.backupRecord.name}.zip`
            );
          }
        }
      }
    }, 650);
    return () => window.clearInterval(timer);
  }, [activeJob, isAuthed, refreshAll]);

  const handleStartBackup = async () => {
    if (!isAuthed) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    const res = await startCardLibraryBackupApi({
      mode: backupMode,
      maxPartSizeMb,
      reason: backupReason.trim() || 'Manual Complete Card Library Backup',
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setActiveJob(res.data.job);
    setSubTab('backup');
  };

  const handleCancelBackup = async () => {
    if (!activeJob) return;
    const res = await cancelCardLibraryBackupJobApi(activeJob.jobId);
    if (res.ok) {
      setActiveJob(res.data.job);
      setNoticeMsg('Backup cancelled safely. No card library files were altered or deleted.');
    }
  };

  const handleVerifyLibrary = async () => {
    if (!isAuthed) return;
    setVerifying(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await runVerifyCompleteCardLibrary();
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setVerification(res.data.report);
      void refreshAll();
      setNoticeMsg(
        res.data.report.overallPassed
          ? `Verification PASSED in ${res.data.report.durationMs}ms: ${res.data.report.publishedSharedArt.verifiedOnStorage}/${res.data.report.publishedSharedArt.expectedRegistered} Published Shared Art + ${res.data.report.builtinOfficialScans.verifiedOnDisk}/${res.data.report.builtinOfficialScans.expectedRegistered} Built-In Official Scans verified on storage.`
          : `Verification found ${res.data.report.failures.length} failure(s). Inspect exact failure details below.`
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleRestoreFileSelected = async (file: File | null) => {
    if (!file || !isAuthed) return;
    setRestoreUploading(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setRestoreReport(null);
    setRestorePreview(null);
    try {
      const res = await previewCardLibraryRestoreUpload(file);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      const prev = res.data.preview;
      setRestorePreview(prev);
      const initialSel: Record<string, boolean> = {};
      for (const item of prev.items) {
        if (item.status === 'missing_image' || item.status === 'missing_metadata') {
          initialSel[item.cardId] = true;
        }
      }
      setSelectedRestoreIds(initialSel);
    } finally {
      setRestoreUploading(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!restorePreview || !restorePreview.valid || !isAuthed) return;
    setRestoreExecuting(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const selectedCardIds =
        restoreMode === 'selected_items'
          ? Object.entries(selectedRestoreIds)
              .filter(([, checked]) => checked)
              .map(([id]) => id)
          : undefined;
      const res = await executeCardLibraryRestoreApi({
        uploadToken: restorePreview.uploadToken,
        mode: restoreMode,
        conflictPolicy,
        selectedCardIds,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setRestoreReport(res.data.report);
      setRestorePreview(null);
      setVerification(res.data.report.postRestoreVerification);
      setNoticeMsg(
        `Restore complete: ${res.data.report.restoredImagesCount} restored, ${res.data.report.skippedExistingCount} skipped, ${res.data.report.overwrittenCount} overwritten. Mandatory pre-restore safety backup: ${res.data.report.safetyBackupId}.`
      );
      // Re-hydrate live CMS bundle + Central Card Image Registry so every screen immediately sees restored art
      const [cmsRes, regRes] = await Promise.all([
        fetchPublicPublishedCms(),
        fetchCentralCardImageRegistry(),
      ]);
      if (cmsRes.ok) applyPublishedCmsBundle(cmsRes.data);
      if (regRes.ok) setCentralCardImageRegistrySnapshot(regRes.data);
      void refreshAll();
    } finally {
      setRestoreExecuting(false);
    }
  };

  const handleRunMigration = async (onlyFailed = false) => {
    if (!isAuthed) return;
    setMigrating(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = onlyFailed
        ? await retryFailedCardLibraryMigrationsApi()
        : await startCardLibraryStorageMigration(includeBuiltinInMigration);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setLastMigrationJob(res.data.job);
      setStorageStatus(res.data.storageStatus);
      setMigratedCount(res.data.migratedRecordsCount);
      setMigrationFailedCount(res.data.failedRecordsCount);
      void refreshAll();
      if (res.data.job.status === 'completed') {
        setNoticeMsg(
          `Migration completed: ${res.data.job.migratedCount} migrated & SHA-256 verified. Originals preserved safely.`
        );
      } else {
        setErrorMsg(res.data.job.errors[0] || `Migration finished with status: ${res.data.job.status}`);
      }
    } finally {
      setMigrating(false);
    }
  };

  const handleConfirmRemap = async () => {
    if (!remapSourceCardId || !remapTargetCardId.trim()) return;
    setRemapBusy(true);
    setErrorMsg(null);
    try {
      const res = await correctCardImageMappingApi(remapSourceCardId, remapTargetCardId.trim());
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setNoticeMsg(`Re-mapped artwork from ${res.data.sourceCardId} to ${res.data.targetCardId} (Live v${res.data.publishedVersion}).`);
      setRemapSourceCardId(null);
      setRemapTargetCardId('');
      const cmsRes = await fetchPublicPublishedCms();
      if (cmsRes.ok) applyPublishedCmsBundle(cmsRes.data);
      void refreshAll();
    } finally {
      setRemapBusy(false);
    }
  };

  const availableSets = useMemo(() => {
    if (!inventory) return ['ALL'];
    const setCodes = Array.from(new Set(inventory.records.map((r) => r.setCode).filter(Boolean))).sort();
    return ['ALL', ...setCodes];
  }, [inventory]);

  const availableRarities = useMemo(() => {
    if (!inventory) return ['ALL'];
    const rarities = Array.from(new Set(inventory.records.map((r) => r.rarity).filter((r) => r && r !== '-'))).sort();
    return ['ALL', ...rarities];
  }, [inventory]);

  const filteredInventory = useMemo(() => {
    if (!inventory) return [];
    const q = invSearch.trim().toLowerCase();
    return inventory.records.filter((r: CardImageInventoryRecord) => {
      if (invFilter === 'active_images' && r.storageCategory !== 'published_shared_art' && r.storageCategory !== 'builtin_official_scan') return false;
      if (invFilter === 'published_shared_art' && r.storageCategory !== 'published_shared_art') return false;
      if (invFilter === 'builtin_official_scan' && r.storageCategory !== 'builtin_official_scan') return false;
      if (invFilter === 'unpublished_shared_draft' && r.storageCategory !== 'unpublished_shared_draft') return false;
      if (invFilter === 'unregistered_disk_file' && r.storageCategory !== 'unregistered_disk_file') return false;
      if (invFilter === 'placeholder' && r.storageCategory !== 'placeholder') return false;
      if (invFilter === 'issues' && r.issues.length === 0 && (r.verificationStatus === 'verified' || r.verificationStatus === 'placeholder')) return false;

      if (invSetFilter !== 'ALL' && r.setCode !== invSetFilter) return false;
      if (invRarityFilter !== 'ALL' && r.rarity !== invRarityFilter) return false;
      if (!q) return true;
      return (
        (r.cardId ?? '').toLowerCase().includes(q) ||
        r.cardNumber.toLowerCase().includes(q) ||
        r.cardName.toLowerCase().includes(q) ||
        r.setCode.toLowerCase().includes(q) ||
        r.originalFileName.toLowerCase().includes(q) ||
        (r.sha256 ?? '').toLowerCase().includes(q)
      );
    });
  }, [inventory, invFilter, invSetFilter, invRarityFilter, invSearch]);

  const INV_PAGE_SIZE = 40;
  const totalInvPages = Math.max(1, Math.ceil(filteredInventory.length / INV_PAGE_SIZE));
  const clampedInvPage = Math.min(invPage, totalInvPages - 1);
  const pagedInventory = filteredInventory.slice(
    clampedInvPage * INV_PAGE_SIZE,
    (clampedInvPage + 1) * INV_PAGE_SIZE
  );

  if (!isAuthed) {
    return (
      <div className="rounded-xl border border-amber-400/35 bg-[#121530] p-6 text-xs text-amber-200">
        Sign in with your Server Developer Session to inspect the complete card image inventory, download verified ZIP backups, restore archives, or manage permanent storage migration.
      </div>
    );
  }

  const sum = inventory?.summary;
  const activeStorage = storageStatus ?? inventory?.storageStatus ?? null;

  return (
    <div className="space-y-4">
      {/* Header + Primary Actions */}
      <div className="rounded-xl border border-amber-400/25 bg-[#121530] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Database className="h-4 w-4 text-amber-300" />
              <span>Card Library Preservation, Verified ZIP Backup, Restore &amp; Permanent Storage</span>
            </div>
            <p className="text-xs text-slate-300">
              Protects every Published Shared Art scan and all 42 Built-In Official Scans with SHA-256 verification, streaming single or multi-part ZIP backups, safe pre-backed-up restoration, and permanent storage migration.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={activeJob?.status === 'running'}
              onClick={() => void handleStartBackup()}
              className="flex min-h-[40px] items-center gap-2 rounded-lg bg-amber-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              <span>DOWNLOAD COMPLETE CARD LIBRARY BACKUP</span>
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerifyLibrary()}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
            >
              <ShieldCheck className={`h-4 w-4 ${verifying ? 'animate-spin' : ''}`} />
              <span>{verifying ? 'Verifying Disk & SHA-256...' : 'VERIFY COMPLETE CARD LIBRARY'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('restore')}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>RESTORE CARD LIBRARY FROM BACKUP</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll()}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-slate-200 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Honest Storage Persistence Warning */}
        {activeStorage?.persistenceWarning && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-400/40 bg-amber-950/30 p-3 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="space-y-1">
              <div className="font-bold text-amber-200">Storage Persistence Notice ({activeStorage.activeProvider})</div>
              <p className="text-[11px] leading-relaxed text-amber-100/90">{activeStorage.persistenceWarning}</p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-400/45 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {noticeMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-400/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{noticeMsg}</span>
          </div>
        )}
      </div>

      {/* Live Library Metrics Grid (Real Verified Counts — Never Fabricated) */}
      {sum && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs tabular-nums">
          <div className="rounded-xl border border-emerald-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-emerald-300">Published Shared Art</div>
            <div className="mt-1 text-lg font-bold text-emerald-300">
              {sum.publishedSharedArtVerified} / {sum.publishedSharedArtCount}
            </div>
            <div className="text-[11px] text-slate-400">Disk + SHA-256 verified</div>
          </div>

          <div className="rounded-xl border border-teal-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-teal-300">Built-In Official Scans</div>
            <div className="mt-1 text-lg font-bold text-teal-300">
              {sum.builtinOfficialScansVerified} / {sum.builtinOfficialScansCount}
            </div>
            <div className="text-[11px] text-slate-400">Registered in central registry</div>
          </div>

          <div className="rounded-xl border border-sky-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-sky-300">Combined Verified Library</div>
            <div className="mt-1 text-lg font-bold text-white">
              {sum.totalVerifiedImages} / {sum.totalActiveImages}
            </div>
            <div className="text-[11px] text-slate-400">{formatBytes(sum.totalBytesOnDisk)} total on disk</div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-slate-400">Catalog Coverage</div>
            <div className="mt-1 text-lg font-bold text-white">
              {sum.cardsWithArtwork} / {sum.totalCatalogCards}
            </div>
            <div className="text-[11px] text-slate-400">
              {sum.unpublishedDraftsCount} draft · {sum.cardsUsingPlaceholder} fallback
            </div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              sum.brokenOrMissingCount > 0 || sum.unregisteredDiskFilesCount > 0
                ? 'border-amber-400/45 bg-amber-950/20'
                : 'border-white/10 bg-[#121530]'
            }`}
          >
            <div className="font-mono text-[10px] uppercase text-slate-400">Issues / Duplicates</div>
            <div
              className={`mt-1 text-lg font-bold ${
                sum.brokenOrMissingCount > 0 ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {sum.brokenOrMissingCount} err · {sum.unregisteredDiskFilesCount} unreg
            </div>
            <div className="text-[11px] text-slate-400">{sum.duplicateSha256GroupsCount} duplicate hash group(s)</div>
          </div>
        </div>
      )}

      {/* Live Streaming Backup Progress Banner */}
      {activeJob && (
        <div className="rounded-xl border border-sky-400/35 bg-[#0e1330] p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-white">
              <Archive className="h-4 w-4 text-sky-300" />
              <span>
                Card Library Backup Job ({activeJob.mode === 'multipart' ? 'Multi-Part ZIP' : 'Single Complete ZIP'}) —{' '}
                <span className="uppercase text-amber-300">{activeJob.phase}</span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {activeJob.status === 'running' && (
                <button
                  type="button"
                  onClick={() => void handleCancelBackup()}
                  className="rounded-lg border border-rose-400/45 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  Cancel Safely
                </button>
              )}
              {activeJob.status === 'failed' && (
                <button
                  type="button"
                  onClick={() => void handleStartBackup()}
                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  Retry Backup
                </button>
              )}
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-300 ${
                activeJob.status === 'failed'
                  ? 'bg-rose-500'
                  : activeJob.status === 'cancelled'
                    ? 'bg-slate-500'
                    : activeJob.status === 'completed'
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
              }`}
              style={{ width: `${Math.max(2, Math.min(100, activeJob.percent))}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-300 tabular-nums">
            <span>{activeJob.currentOperation}</span>
            <span>
              {activeJob.percent}% · Packaged {activeJob.packagedFiles}/{activeJob.totalFiles} · Verified{' '}
              {activeJob.verifiedFiles}/{activeJob.totalFiles} · {formatBytes(activeJob.packagedBytes)} /{' '}
              {formatBytes(activeJob.totalBytes)}
            </span>
          </div>
          {activeJob.currentFile && (
            <div className="truncate font-mono text-[10px] text-slate-400">Current file: {activeJob.currentFile}</div>
          )}

          {activeJob.backupRecord && activeJob.backupRecord.parts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {activeJob.backupRecord.parts.map((part) => (
                <button
                  key={part.partNumber}
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      getCardLibraryBackupDownloadUrl(activeJob.backupRecord!.id, part.partNumber),
                      activeJob.backupRecord!.parts.length > 1
                        ? `${activeJob.backupRecord!.name}_part_${String(part.partNumber).padStart(2, '0')}_of_${String(activeJob.backupRecord!.parts.length).padStart(2, '0')}.zip`
                        : `${activeJob.backupRecord!.name}.zip`
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {activeJob.backupRecord!.parts.length > 1
                      ? `Download Part ${part.partNumber}/${part.totalParts} (${formatBytes(part.byteSize)})`
                      : `Download Verified ZIP (${formatBytes(part.byteSize)})`}
                  </span>
                </button>
              ))}
            </div>
          )}

          {activeJob.errors.length > 0 && (
            <div className="rounded-lg border border-rose-400/40 bg-rose-950/35 p-2.5 font-mono text-[11px] text-rose-200 space-y-1">
              {activeJob.errors.map((e, i) => (
                <div key={i}>• {e}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Latest Verification Report Summary */}
      {verification && (
        <div
          className={`rounded-xl border p-4 space-y-2 text-xs ${
            verification.overallPassed
              ? 'border-emerald-400/35 bg-emerald-950/20'
              : 'border-rose-400/45 bg-rose-950/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-white">
              {verification.overallPassed ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-400" />
              )}
              <span>
                Complete Card Library Verification — {verification.overallPassed ? 'PASSED' : 'FAILURES DETECTED'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-300 tabular-nums">
              {new Date(verification.verifiedAt).toLocaleString()} · {verification.durationMs} ms
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 font-mono text-[11px] tabular-nums">
            <div className="rounded-lg border border-white/10 bg-[#0b0d1f] px-3 py-2">
              Published Shared Art:{' '}
              <strong className="text-emerald-300">
                {verification.publishedSharedArt.verifiedOnStorage} / {verification.publishedSharedArt.expectedRegistered}
              </strong>{' '}
              ({verification.publishedSharedArt.failedCount} failed)
            </div>
            <div className="rounded-lg border border-white/10 bg-[#0b0d1f] px-3 py-2">
              Built-In Official Scans:{' '}
              <strong className="text-teal-300">
                {verification.builtinOfficialScans.verifiedOnDisk} / {verification.builtinOfficialScans.expectedRegistered}
              </strong>{' '}
              ({verification.builtinOfficialScans.failedCount} failed)
            </div>
            <div className="rounded-lg border border-white/10 bg-[#0b0d1f] px-3 py-2">
              Combined Verified:{' '}
              <strong className="text-white">
                {verification.totalImagesVerified} / {verification.totalImagesChecked}
              </strong>{' '}
              ({formatBytes(verification.totalBytesVerified)})
            </div>
          </div>
          {verification.failures.length > 0 && (
            <div className="max-h-36 overflow-y-auto rounded-lg border border-rose-400/35 bg-[#0b0d1f] p-2.5 font-mono text-[11px] text-rose-200 space-y-1">
              {verification.failures.map((f, idx) => (
                <div key={`${f.cardId ?? idx}-${idx}`}>
                  [{f.storageCategory}] {f.cardNumber} ({f.cardName}) — {f.fileName}: {f.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'backup', label: `Backup & History (${backups.length})` },
              { id: 'restore', label: 'Restore from Backup ZIP' },
              { id: 'inventory', label: `Complete Image Inventory (${sum?.totalActiveImages ?? 0})` },
              { id: 'storage', label: 'Permanent Storage & 10-Step Migration' },
            ] as Array<{ id: PreservationSubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition ${
                subTab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-white/10 bg-[#141734] text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => triggerFileDownload(getCardLibraryManifestExportUrl('json'))}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
          >
            <FileJson className="h-3.5 w-3.5 text-sky-300" />
            <span>Export Manifest JSON</span>
          </button>
          <button
            type="button"
            onClick={() => triggerFileDownload(getCardLibraryManifestExportUrl('csv'))}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-300" />
            <span>Export Manifest CSV</span>
          </button>
          {onOpenArtworkImporter && (
            <button
              type="button"
              onClick={() => onOpenArtworkImporter()}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Upload Card Images</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: BACKUP & HISTORY */}
      {subTab === 'backup' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
            <div className="font-bold text-white">Configure Streaming Complete Card Library ZIP Backup</div>
            <p className="text-[11px] text-slate-300">
              Packages all Published Shared Art, all 42 Built-In Official Scans, complete JSON &amp; CSV manifests, card-to-image mappings, artwork import history, SHA-256 verification checksums, and backup metadata inside <code className="text-amber-300">Legends_of_Equestria_Card_Library_Backup/</code>. Streams directly to disk without holding all images in browser memory.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <select
                value={backupMode}
                onChange={(e) => setBackupMode(e.target.value as CardLibraryBackupMode)}
                className="sm:col-span-3 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
              >
                <option value="single">Single Complete ZIP Archive</option>
                <option value="multipart">Multi-Part Split ZIP (Large Libraries)</option>
              </select>
              {backupMode === 'multipart' && (
                <select
                  value={maxPartSizeMb}
                  onChange={(e) => setMaxPartSizeMb(Number(e.target.value))}
                  className="sm:col-span-2 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
                >
                  <option value={25}>Max 25 MB / part</option>
                  <option value={50}>Max 50 MB / part</option>
                  <option value={80}>Max 80 MB / part</option>
                  <option value={150}>Max 150 MB / part</option>
                </select>
              )}
              <input
                type="text"
                value={backupReason}
                onChange={(e) => setBackupReason(e.target.value)}
                placeholder="Optional note (e.g., Full 931-card preservation archive before deployment)"
                className={`${backupMode === 'multipart' ? 'sm:col-span-4' : 'sm:col-span-6'} rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white`}
              />
              <button
                type="button"
                disabled={activeJob?.status === 'running'}
                onClick={() => void handleStartBackup()}
                className="sm:col-span-3 flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                <span>Generate &amp; Download ZIP</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] overflow-hidden text-xs">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 font-bold text-white">
                <History className="h-4 w-4 text-sky-300" />
                <span>Card Library Backup History ({backups.length})</span>
              </div>
              <span className="text-[11px] text-slate-400">
                Local disk archives may clear on container rebuild — always keep downloaded ZIPs offline.
              </span>
            </div>
            {backups.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                No card library ZIP backups created yet. Click &quot;DOWNLOAD COMPLETE CARD LIBRARY BACKUP&quot; above to package and verify your entire card library.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {backups.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{b.name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            b.verificationPassed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {b.verificationPassed ? 'VERIFIED' : 'FAILED'}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          v{b.formatVersion} · {b.automatic ? 'AUTO' : 'MANUAL'} · {b.mode}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                        {new Date(b.createdAt).toLocaleString()} · Published {b.publishedCount} + Built-In {b.builtinCount} ={' '}
                        <strong className="text-white">{b.totalImageCount} images</strong> · {formatBytes(b.totalBytes)} ·{' '}
                        Downloads: {b.downloadCount}
                      </div>
                      <div className="text-[11px] text-slate-400">{b.storageNote}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {b.localFileAvailable ? (
                        b.parts.map((part) => (
                          <button
                            key={part.partNumber}
                            type="button"
                            onClick={() =>
                              triggerFileDownload(
                                getCardLibraryBackupDownloadUrl(b.id, part.partNumber),
                                b.parts.length > 1
                                  ? `${b.name}_part_${String(part.partNumber).padStart(2, '0')}_of_${String(b.parts.length).padStart(2, '0')}.zip`
                                  : `${b.name}.zip`
                              )
                            }
                            className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>
                              {b.parts.length > 1
                                ? `Part ${part.partNumber}/${part.totalParts}`
                                : 'Download ZIP'}
                            </span>
                          </button>
                        ))
                      ) : (
                        <span className="rounded border border-slate-600/50 bg-slate-800/50 px-2.5 py-1 text-[11px] text-slate-400">
                          Local file cleared (use offline copy)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: RESTORE FROM BACKUP ZIP */}
      {subTab === 'restore' && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-sky-400/30 bg-[#121530] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-white">Restore Card Library From Backup ZIP</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  Upload any previously downloaded Legends of Equestria Card Library Backup ZIP. The server validates format version, manifests, magic bytes, and SHA-256 checksums, shows a conflict preview, and automatically creates a verified pre-restore safety backup before writing any files.
                </p>
              </div>
              <input
                ref={restoreFileInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void handleRestoreFileSelected(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={restoreUploading || restoreExecuting}
                onClick={() => restoreFileInputRef.current?.click()}
                className="flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-500 px-4 font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
              >
                <Upload className="h-4 w-4" />
                <span>{restoreUploading ? 'Streaming & Inspecting ZIP...' : 'Select Backup ZIP to Inspect'}</span>
              </button>
            </div>
          </div>

          {restorePreview && (
            <div className="rounded-xl border border-amber-400/35 bg-[#121530] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-bold text-white">
                    Restore Preview: {restorePreview.archiveFileName} ({formatBytes(restorePreview.archiveByteSize)})
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                    Format v{restorePreview.formatVersion ?? 'unknown'} · Created{' '}
                    {restorePreview.backupTimestamp ? new Date(restorePreview.backupTimestamp).toLocaleString() : 'unknown'} ·{' '}
                    SHA-256 Verified {restorePreview.checksumVerifiedCount} / {restorePreview.manifestImageCount}
                  </div>
                </div>
                <span
                  className={`rounded px-2 py-1 font-mono text-[11px] font-bold ${
                    restorePreview.valid ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {restorePreview.valid ? 'ARCHIVE VALID' : 'INVALID ARCHIVE'}
                </span>
              </div>

              {restorePreview.validationErrors.length > 0 && (
                <div className="rounded-lg border border-rose-400/45 bg-rose-950/35 p-3 font-mono text-[11px] text-rose-200 space-y-1">
                  {restorePreview.validationErrors.map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono text-[11px] tabular-nums">
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-2.5">
                  Already Present: <strong className="text-slate-200">{restorePreview.summary.alreadyPresent}</strong>
                </div>
                <div className="rounded-lg border border-emerald-400/30 bg-[#0b0d1f] p-2.5">
                  Missing Images: <strong className="text-emerald-300">{restorePreview.summary.missingImages}</strong>
                </div>
                <div className="rounded-lg border border-sky-400/30 bg-[#0b0d1f] p-2.5">
                  Missing Metadata: <strong className="text-sky-300">{restorePreview.summary.missingMetadata}</strong>
                </div>
                <div className="rounded-lg border border-amber-400/35 bg-[#0b0d1f] p-2.5">
                  Conflicts: <strong className="text-amber-300">{restorePreview.summary.conflicts}</strong>
                </div>
                <div className="rounded-lg border border-rose-400/35 bg-[#0b0d1f] p-2.5">
                  Corrupted: <strong className="text-rose-300">{restorePreview.summary.corrupted}</strong>
                </div>
              </div>

              {restorePreview.valid && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-200">Restore Mode</span>
                      <select
                        value={restoreMode}
                        onChange={(e) => setRestoreMode(e.target.value as CardLibraryRestoreMode)}
                        className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
                      >
                        <option value="missing_images_only">Restore Missing Images Only (Safest)</option>
                        <option value="missing_metadata_only">Restore Missing Metadata / Mappings Only</option>
                        <option value="complete_library">Restore Complete Card Library</option>
                        <option value="selected_items">Restore Selected Items Only</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-200">Conflict Resolution (Different Image for Same Card)</span>
                      <select
                        value={conflictPolicy}
                        onChange={(e) => setConflictPolicy(e.target.value as CardLibraryRestoreConflictPolicy)}
                        className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-white"
                      >
                        <option value="keep_existing">Keep Existing Live Image (Skip Conflicts)</option>
                        <option value="overwrite_from_backup">Overwrite Existing With Backup Image</option>
                      </select>
                    </label>
                  </div>

                  <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/25 p-3 text-[11px] text-emerald-100">
                    <strong>Mandatory Pre-Restore Safety Backup:</strong> Executing restore automatically creates and verifies a complete ZIP backup of your current library first. If that safety backup fails, restore aborts immediately without modifying a single file.
                  </div>

                  <div className="max-h-60 overflow-y-auto divide-y divide-white/5 rounded-lg border border-white/10 bg-[#0b0d1f]">
                    {restorePreview.items.slice(0, 120).map((item) => (
                      <div key={`${item.storageCategory}:${item.cardId}`} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {restoreMode === 'selected_items' && item.status !== 'corrupted' && (
                            <input
                              type="checkbox"
                              checked={Boolean(selectedRestoreIds[item.cardId])}
                              onChange={(e) =>
                                setSelectedRestoreIds((prev) => ({ ...prev, [item.cardId]: e.target.checked }))
                              }
                            />
                          )}
                          <span className="font-mono font-bold text-amber-300">{item.cardNumber}</span>
                          <span className="truncate text-white">{item.cardName}</span>
                          <span className="truncate font-mono text-[10px] text-slate-400">{item.fileName}</span>
                        </div>
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            item.status === 'missing_image'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : item.status === 'conflict'
                                ? 'bg-amber-500/20 text-amber-300'
                                : item.status === 'corrupted'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {item.status.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRestorePreview(null)}
                      className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-slate-300 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={restoreExecuting}
                      onClick={() => void handleExecuteRestore()}
                      className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>{restoreExecuting ? 'Creating Safety Backup & Restoring...' : 'Create Safety Backup & Execute Restore'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {restoreReport && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/20 p-4 space-y-2">
              <div className="font-bold text-emerald-200">Restore Execution Report</div>
              <div className="grid gap-2 sm:grid-cols-3 font-mono text-[11px] tabular-nums">
                <div>Safety Backup: <strong className="text-white">{restoreReport.safetyBackupId}</strong></div>
                <div>Restored Images: <strong className="text-emerald-300">{restoreReport.restoredImagesCount}</strong></div>
                <div>Overwritten: <strong className="text-amber-300">{restoreReport.overwrittenCount}</strong></div>
                <div>Skipped Existing: <strong className="text-slate-200">{restoreReport.skippedExistingCount}</strong></div>
                <div>Import History Merged: <strong className="text-sky-300">{restoreReport.restoredImportHistoryCount}</strong></div>
                <div>Live Version After Restore: <strong className="text-white">v{restoreReport.publishedVersionAfterRestore}</strong></div>
              </div>
              {restoreReport.failedItems.length > 0 && (
                <div className="rounded-lg border border-rose-400/35 bg-rose-950/30 p-2 font-mono text-[11px] text-rose-200">
                  {restoreReport.failedItems.map((f, i) => (
                    <div key={i}>• {f.cardId} ({f.fileName}): {f.error}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COMPLETE IMAGE INVENTORY & MAPPING MANAGER */}
      {subTab === 'inventory' && inventory && (
        <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'active_images', label: `Active Images (${inventory.summary.totalActiveImages})` },
                { id: 'published_shared_art', label: `Published Shared (${inventory.summary.publishedSharedArtCount})` },
                { id: 'builtin_official_scan', label: `Built-In Official (${inventory.summary.builtinOfficialScansCount})` },
                { id: 'unpublished_shared_draft', label: `Drafts (${inventory.summary.unpublishedDraftsCount})` },
                { id: 'unregistered_disk_file', label: `Unregistered Disk (${inventory.summary.unregisteredDiskFilesCount})` },
                { id: 'issues', label: `Issues (${inventory.issues.length})` },
                { id: 'placeholder', label: `Fallback (${inventory.summary.cardsUsingPlaceholder})` },
                { id: 'all', label: `All (${inventory.records.length})` },
              ] as Array<{ id: InventoryCategoryFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setInvFilter(f.id);
                  setInvPage(0);
                }}
                className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold ${
                  invFilter === f.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/10 bg-[#0b0d1f] text-slate-300 hover:bg-white/5'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={invSearch}
                onChange={(e) => {
                  setInvSearch(e.target.value);
                  setInvPage(0);
                }}
                placeholder="Search card name, ID, set, filename, or SHA-256..."
                className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] py-1.5 pl-8 pr-3 text-xs text-white"
              />
            </div>
            <select
              value={invSetFilter}
              onChange={(e) => {
                setInvSetFilter(e.target.value);
                setInvPage(0);
              }}
              className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
            >
              {availableSets.map((s) => (
                <option key={s} value={s}>Set: {s}</option>
              ))}
            </select>
            <select
              value={invRarityFilter}
              onChange={(e) => {
                setInvRarityFilter(e.target.value);
                setInvPage(0);
              }}
              className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
            >
              {availableRarities.map((r) => (
                <option key={r} value={r}>Rarity: {r}</option>
              ))}
            </select>
          </div>

          {/* Remap Modal Inline Bar */}
          {remapSourceCardId && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-950/30 p-3">
              <Link2 className="h-4 w-4 text-amber-300 shrink-0" />
              <span className="text-amber-100">
                Re-map shared image from <strong>{remapSourceCardId}</strong> to Card ID:
              </span>
              <input
                type="text"
                value={remapTargetCardId}
                onChange={(e) => setRemapTargetCardId(e.target.value)}
                placeholder="e.g. BP01::BP01-CR01"
                className="rounded border border-white/20 bg-[#0b0d1f] px-2.5 py-1 font-mono text-xs text-white"
              />
              <button
                type="button"
                disabled={remapBusy}
                onClick={() => void handleConfirmRemap()}
                className="rounded bg-amber-500 px-3 py-1 font-bold text-slate-950 hover:bg-amber-400"
              >
                {remapBusy ? 'Saving...' : 'Apply Re-Map'}
              </button>
              <button
                type="button"
                onClick={() => setRemapSourceCardId(null)}
                className="rounded border border-white/15 px-2.5 py-1 text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="max-h-[460px] overflow-y-auto divide-y divide-white/5 rounded-lg border border-white/10 bg-[#0b0d1f]">
            {pagedInventory.length === 0 ? (
              <div className="p-6 text-center text-slate-400">No card image records match these filters.</div>
            ) : (
              pagedInventory.map((rec) => (
                <div key={rec.recordKey} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="h-12 w-9 shrink-0 overflow-hidden rounded border border-white/15 bg-slate-900 flex items-center justify-center">
                      {rec.imageUrl ? (
                        <img
                          src={rec.imageUrl}
                          alt={rec.cardName}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-[9px] text-slate-500">N/A</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-amber-300">{rec.cardNumber}</span>
                        <span className="truncate font-semibold text-white">{rec.cardName}</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {rec.setCode} · {rec.rarity} · {rec.variantEdition}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
                        {rec.originalFileName && <span className="truncate max-w-[200px]">{rec.originalFileName}</span>}
                        <span>· {rec.storageProvider}</span>
                        {rec.fileSize > 0 && <span>· {rec.fileFormat} {formatBytes(rec.fileSize)}</span>}
                        {rec.width && rec.height && <span>· {rec.width}×{rec.height}</span>}
                        {rec.sha256 && <span>· SHA {rec.sha256.slice(0, 10)}…</span>}
                      </div>
                      {rec.issues.length > 0 && (
                        <div className="text-[10px] text-amber-300">{rec.issues.join(' | ')}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                        rec.verificationStatus === 'verified'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : rec.verificationStatus === 'placeholder'
                            ? 'bg-white/10 text-slate-400'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {rec.verificationStatus.toUpperCase()}
                    </span>
                    <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {rec.migrationStatus}
                    </span>
                    {rec.storageCategory === 'published_shared_art' && rec.cardId && (
                      <button
                        type="button"
                        onClick={() => {
                          setRemapSourceCardId(rec.cardId);
                          setRemapTargetCardId(rec.cardId ?? '');
                        }}
                        className="rounded border border-sky-400/35 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        Re-Map
                      </button>
                    )}
                    {onOpenArtworkImporter && rec.cardNumber && rec.cardNumber !== 'UNMAPPED' && (
                      <button
                        type="button"
                        onClick={() => onOpenArtworkImporter(rec.cardNumber)}
                        className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/10"
                      >
                        Upload
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
            <span>
              Showing {pagedInventory.length} of {filteredInventory.length} matching records (Page {clampedInvPage + 1} /{' '}
              {totalInvPages})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={clampedInvPage === 0}
                onClick={() => setInvPage((p) => Math.max(0, p - 1))}
                className="rounded border border-white/15 px-2.5 py-1 text-slate-200 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={clampedInvPage + 1 >= totalInvPages}
                onClick={() => setInvPage((p) => Math.min(totalInvPages - 1, p + 1))}
                className="rounded border border-white/15 px-2.5 py-1 text-slate-200 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PERMANENT STORAGE ARCHITECTURE & 10-STEP SAFE MIGRATION */}
      {subTab === 'storage' && activeStorage && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Cloud className="h-4 w-4 text-sky-300" />
                <span>Permanent Storage Architecture Status</span>
              </div>
              <span
                className={`rounded px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                  activeStorage.connectionStatus === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : activeStorage.connectionStatus === 'local_disk_only'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {activeStorage.connectionStatus.toUpperCase()}
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 font-mono text-[11px]">
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <HardDrive className="h-3.5 w-3.5 text-amber-300" />
                  <span>Local / Mounted Volume</span>
                </div>
                <div className="text-slate-300">Data Dir: {activeStorage.localDataDir}</div>
                <div className="text-slate-400">
                  Custom Mounted Volume: {activeStorage.localDataDirIsCustomMount ? 'YES (LOE_DATA_DIR set)' : 'NO (ephemeral .data)'}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <CloudUpload className="h-3.5 w-3.5 text-sky-300" />
                  <span>Firebase / Google Cloud Storage</span>
                </div>
                <div className="text-slate-300">
                  Configured: {activeStorage.firebaseStorageConfigured ? 'YES' : 'NOT CONFIGURED'}
                </div>
                <div className="text-slate-400">
                  Bucket: {activeStorage.firebaseBucket ?? '(unset)'} · Auth: {activeStorage.firebaseAuthMethod}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1.5">
              <div className="font-semibold text-white">Setup &amp; Permanent Preservation Instructions</div>
              {activeStorage.setupInstructions.map((line, i) => (
                <div key={i} className="text-[11px] text-slate-300">{line}</div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-white">Controlled 10-Step Safe Storage Migration</div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  Runs pre-migration backup → discovers images → copies to permanent provider → verifies SHA-256 &amp; retrieval → updates central registry → retains all original files untouched.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeBuiltinInMigration}
                    onChange={(e) => setIncludeBuiltinInMigration(e.target.checked)}
                  />
                  <span>Include 42 Built-In Official Scans</span>
                </label>
                <button
                  type="button"
                  disabled={migrating}
                  onClick={() => void handleRunMigration(false)}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45"
                >
                  <CloudUpload className="h-4 w-4" />
                  <span>{migrating ? 'Running Migration...' : 'Run 10-Step Safe Migration'}</span>
                </button>
                {migrationFailedCount > 0 && (
                  <button
                    type="button"
                    disabled={migrating}
                    onClick={() => void handleRunMigration(true)}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Retry Failed ({migrationFailedCount})</span>
                  </button>
                )}
              </div>
            </div>

            <div className="font-mono text-[11px] text-slate-300 tabular-nums">
              Permanent Ledger: <strong className="text-emerald-300">{migratedCount}</strong> verified migrated ·{' '}
              <strong className={migrationFailedCount > 0 ? 'text-rose-300' : 'text-slate-300'}>
                {migrationFailedCount}
              </strong>{' '}
              failed (retryable)
            </div>

            {lastMigrationJob && (
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2 font-mono text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-white">Last Migration Job: {lastMigrationJob.jobId}</span>
                  <span className="uppercase text-amber-300">{lastMigrationJob.status}</span>
                </div>
                <div className="text-slate-300">{lastMigrationJob.stepLabel}</div>
                <div className="text-slate-400 tabular-nums">
                  Candidates: {lastMigrationJob.totalCandidates} · Migrated: {lastMigrationJob.migratedCount} · Verified:{' '}
                  {lastMigrationJob.verifiedCount} · Skipped: {lastMigrationJob.skippedCount} · Failed:{' '}
                  {lastMigrationJob.failedCount}
                </div>
                {lastMigrationJob.errors.length > 0 && (
                  <div className="text-rose-300 space-y-0.5">
                    {lastMigrationJob.errors.slice(0, 10).map((e, i) => (
                      <div key={i}>• {e}</div>
                    ))}
                  </div>
                )}
                <div className="pt-1 text-slate-400 space-y-0.5">
                  <div className="font-semibold text-slate-200">Rollback Plan:</div>
                  {lastMigrationJob.rollbackPlan.map((step, i) => (
                    <div key={i}>• {step}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
