import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ExternalLink,
  FileArchive,
  FolderUp,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import { cardDB } from '../../data/cards/cardDatabase';
import {
  bulkApproveExactMatchesApi,
  controlBulkRecoveryJobApi,
  executePcRecoverySessionApi,
  fetchPcRecoverySessionApi,
  fetchRecoveryRegistryMetadataApi,
  fetchRecoveryReviewCardApi,
  fetchRecoveryReviewQueueApi,
  importApprovedCardArtworkApi,
  listPcRecoverySessionsApi,
  pollBulkRecoveryJobApi,
  rejectRecoveryCandidateApi,
  repairBrokenInGameArtworkApi,
  scanEntireCardDatabaseApi,
  searchExternalSourcesForCardApi,
  setCardIntentionallyUnavailableApi,
  startBulkRecoveryJobApi,
  updatePcRecoveryEntryMappingApi,
  uploadPcRecoveryFilesChunkApi,
  uploadPcRecoveryZipApi,
  verifyInGameCardArtworkApi,
  withDevTokenOnUrl,
} from '../../dev/devApiClient';
import type { CardImageOverride } from '../../types/card';
import type { DevAuthStatus } from '../../types/devCentre';
import type { CentralCardImageRegistryPayload } from '../../types/cardLibraryPreservation';
import type {
  ArtworkOriginSource,
  BulkRecoveryJob,
  ImportApprovedArtworkResult,
  InGameArtworkVerificationReport,
  PcImportRestoreMode,
  PcRecoverySession,
  RecoveryCandidateReviewItem,
  RecoveryDatabaseScanReport,
  RecoverySourceAttributionRecord,
} from '../../types/cardArtworkRecovery';
import { CardThumbnail } from '../CardThumbnail';
import { KayouCardView } from '../KayouCardView';

interface DevCardArtworkRecoveryPanelProps {
  authStatus: DevAuthStatus | null;
  customImages: Record<string, CardImageOverride>;
  onArtworkUpdated?: () => Promise<void> | void;
}

type RecoverySubTab = 'scan' | 'pc-restore' | 'review' | 'verify' | 'registry';

const ORIGIN_LABELS: Record<ArtworkOriginSource, string> = {
  builtin_official_scan: 'Built-In Official Scan',
  published_shared_art: 'Published Shared Art',
  pc_folder_restored: 'PC Folder Restored',
  ponyrec_recovered: 'PonyRec Recovered',
  kayou_wiki_recovered: 'Kayou Wiki Recovered',
  manual_upload: 'Manual Upload',
};

const CONFIDENCE_STYLES: Record<string, string> = {
  exact_match: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  high_confidence: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
  possible_match: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  unverified_match: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DevCardArtworkRecoveryPanel: React.FC<DevCardArtworkRecoveryPanelProps> = ({
  authStatus,
  customImages,
  onArtworkUpdated,
}) => {
  const [subTab, setSubTab] = useState<RecoverySubTab>('scan');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [lastImportResult, setLastImportResult] = useState<ImportApprovedArtworkResult | null>(null);

  // Tab 1: Scan state
  const [scanReport, setScanReport] = useState<RecoveryDatabaseScanReport | null>(null);
  const [scanSetFilter, setScanSetFilter] = useState('ALL');
  const [scanStatusFilter, setScanStatusFilter] = useState<string>('NEEDS_ATTENTION');
  const [scanQuery, setScanQuery] = useState('');

  // Tab 2: PC Recovery state
  const [pcSessions, setPcSessions] = useState<PcRecoverySession[]>([]);
  const [activePcSession, setActivePcSession] = useState<PcRecoverySession | null>(null);
  const [pcRestoreMode, setPcRestoreMode] = useState<PcImportRestoreMode>('restore_missing_only');
  const [pcOverwriteExisting, setPcOverwriteExisting] = useState(false);
  const [pcApprovedIds, setPcApprovedIds] = useState<Record<string, boolean>>({});
  const [pcUploadProgress, setPcUploadProgress] = useState<{ sent: number; total: number; label: string } | null>(null);
  const [mappingDraftByEntry, setMappingDraftByEntry] = useState<Record<string, string>>({});
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 3: Review & Bulk Job state
  const [reviewQueue, setReviewQueue] = useState<RecoveryCandidateReviewItem[]>([]);
  const [selectedReviewCardId, setSelectedReviewCardId] = useState<string>('');
  const [selectedReview, setSelectedReview] = useState<RecoveryCandidateReviewItem | null>(null);
  const [reviewSetFilter, setReviewSetFilter] = useState('ALL');
  const [manualSourceOrigin, setManualSourceOrigin] = useState<ArtworkOriginSource>('kayou_wiki_recovered');
  const [manualSourcePageUrl, setManualSourcePageUrl] = useState('');
  const [manualOverwrite, setManualOverwrite] = useState(false);
  const [bulkJob, setBulkJob] = useState<BulkRecoveryJob | null>(null);
  const [bulkIncludePonyRec, setBulkIncludePonyRec] = useState(true);
  const [bulkIncludeWiki, setBulkIncludeWiki] = useState(true);
  const [bulkMaxCards, setBulkMaxCards] = useState(25);

  // Tab 4: Verify In-Game state
  const [verifyScope, setVerifyScope] = useState<'complete_library' | 'recovered_only' | 'set' | 'single_card'>(
    'complete_library'
  );
  const [verifyScopeValue, setVerifyScopeValue] = useState('');
  const [verifyReport, setVerifyReport] = useState<InGameArtworkVerificationReport | null>(null);
  const [verifyFilter, setVerifyFilter] = useState<'ALL' | 'ISSUES' | 'VERIFIED'>('ALL');

  // Tab 5: Registry & Attribution state
  const [attributionRecords, setAttributionRecords] = useState<Record<string, RecoverySourceAttributionRecord>>({});
  const [centralRegistry, setCentralRegistry] = useState<CentralCardImageRegistryPayload | null>(null);
  const [registryOriginFilter, setRegistryOriginFilter] = useState<string>('ALL');
  const [registryQuery, setRegistryQuery] = useState('');

  const allCards = useMemo(() => cardDB.getAllCards(), []);
  const allSets = useMemo(
    () => ['ALL', ...Array.from(new Set(allCards.map((c) => c.setCode))).sort()],
    [allCards]
  );

  const notifyLiveArtworkChange = useCallback(async () => {
    if (onArtworkUpdated) {
      await onArtworkUpdated();
    }
  }, [onArtworkUpdated]);

  const runDatabaseScan = useCallback(async () => {
    setBusyMessage('Scanning entire card database, Central Image Registry, and all storage locations...');
    setBanner(null);
    try {
      const res = await scanEntireCardDatabaseApi();
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      setScanReport(res.data.report);
      setBanner({
        kind: 'ok',
        text: `Scan complete in ${res.data.report.durationMs}ms — ${res.data.report.summary.verifiedArtwork}/${res.data.report.summary.totalCards} verified, ${res.data.report.summary.missingArtwork} missing, ${res.data.report.summary.unresolvedProblems} problem(s).`,
      });
    } finally {
      setBusyMessage(null);
    }
  }, []);

  const loadPcSessions = useCallback(async () => {
    const res = await listPcRecoverySessionsApi();
    if (res.ok) {
      setPcSessions(res.data.sessions);
      if (!activePcSession && res.data.sessions.length > 0) {
        const full = await fetchPcRecoverySessionApi(res.data.sessions[0].sessionId);
        if (full.ok) setActivePcSession(full.data.session);
      }
    }
  }, [activePcSession]);

  const loadReviewQueue = useCallback(async () => {
    const res = await fetchRecoveryReviewQueueApi({
      setCode: reviewSetFilter === 'ALL' ? null : reviewSetFilter,
      pcSessionId: activePcSession?.sessionId ?? null,
      onlyMissing: true,
      limit: 80,
    });
    if (res.ok) {
      setReviewQueue(res.data.items);
      if (res.data.items.length > 0 && !selectedReviewCardId) {
        setSelectedReviewCardId(res.data.items[0].cardId);
        setSelectedReview(res.data.items[0]);
      }
    }
  }, [reviewSetFilter, activePcSession?.sessionId, selectedReviewCardId]);

  const loadRegistryMetadata = useCallback(async () => {
    const res = await fetchRecoveryRegistryMetadataApi();
    if (res.ok) {
      setAttributionRecords(res.data.records);
      setCentralRegistry(res.data.centralRegistry);
    }
  }, []);

  useEffect(() => {
    if (!authStatus?.authenticated) return;
    void runDatabaseScan();
    void loadPcSessions();
    void loadRegistryMetadata();
  }, [authStatus?.authenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (subTab === 'review' && authStatus?.authenticated) {
      void loadReviewQueue();
    } else if (subTab === 'registry' && authStatus?.authenticated) {
      void loadRegistryMetadata();
    }
  }, [subTab, authStatus?.authenticated, loadReviewQueue, loadRegistryMetadata]);

  // Poll bulk recovery job while running
  useEffect(() => {
    if (!bulkJob || bulkJob.status !== 'running') return;
    const timer = window.setInterval(async () => {
      const res = await pollBulkRecoveryJobApi(bulkJob.jobId);
      if (res.ok) {
        setBulkJob(res.data.job);
        if (res.data.job.status !== 'running') {
          void loadReviewQueue();
          void runDatabaseScan();
        }
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [bulkJob, loadReviewQueue, runDatabaseScan]);

  // Handle PC multi-file or multi-folder resumable upload
  const handlePcFileSelection = async (fileList: FileList | null, sourceType: 'files' | 'folders') => {
    if (!fileList || fileList.length === 0) return;
    const allSelected = Array.from(fileList).filter((f) =>
      /\.(png|jpe?g|webp|gif)$/i.test(f.name)
    );
    if (allSelected.length === 0) {
      setBanner({ kind: 'warn', text: 'No supported image files (PNG, JPEG, WebP, GIF) found in selection.' });
      return;
    }

    const CHUNK_SIZE = 12;
    const firstRel = (allSelected[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const rootFolder = firstRel.includes('/') ? firstRel.split('/')[0] : allSelected[0].name;
    const sourceLabel =
      sourceType === 'folders'
        ? `PC Folder: ${rootFolder} (${allSelected.length} images)`
        : `PC Files (${allSelected.length} images)`;

    let currentSessionId: string | null = null;
    setBanner(null);
    setPcUploadProgress({ sent: 0, total: allSelected.length, label: sourceLabel });

    try {
      for (let i = 0; i < allSelected.length; i += CHUNK_SIZE) {
        const slice = allSelected.slice(i, i + CHUNK_SIZE);
        const encoded = await Promise.all(
          slice.map(async (f) => ({
            originalFileName: f.name,
            relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
            dataBase64: await fileToBase64(f),
          }))
        );

        const res = await uploadPcRecoveryFilesChunkApi({
          sessionId: currentSessionId,
          sourceLabel,
          sourceType,
          files: encoded,
        });
        if (!res.ok) {
          setBanner({ kind: 'err', text: `Upload paused at ${i}/${allSelected.length}: ${res.error}` });
          break;
        }
        currentSessionId = res.data.session.sessionId;
        setActivePcSession(res.data.session);
        setPcUploadProgress({
          sent: Math.min(allSelected.length, i + slice.length),
          total: allSelected.length,
          label: sourceLabel,
        });
      }
      await loadPcSessions();
      setBanner({
        kind: 'ok',
        text: `Staged & analyzed ${allSelected.length} PC card images while preserving folder paths. Review matches below before importing.`,
      });
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to stage PC folder images.',
      });
    } finally {
      setPcUploadProgress(null);
    }
  };

  const handlePcZipSelection = async (file: File | null) => {
    if (!file) return;
    setBusyMessage(`Streaming & analyzing PC card library ZIP "${file.name}" (${formatBytes(file.size)})...`);
    setBanner(null);
    try {
      const res = await uploadPcRecoveryZipApi(file);
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      setActivePcSession(res.data.session);
      await loadPcSessions();
      setBanner({
        kind: 'ok',
        text: `ZIP analyzed (${res.data.session.totalFiles} images, ${res.data.session.summary.exactMatches} exact matches, ${res.data.session.summary.missingFromGame} missing from game). Review and execute below.`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExecutePcSession = async () => {
    if (!activePcSession) return;
    setBusyMessage('Creating mandatory safety backup & importing approved PC card images into live game...');
    setBanner(null);
    try {
      const approvedEntryIds = Object.entries(pcApprovedIds)
        .filter(([, checked]) => checked)
        .map(([id]) => id);
      const res = await executePcRecoverySessionApi(activePcSession.sessionId, {
        mode: pcRestoreMode,
        overwriteExisting: pcOverwriteExisting,
        approvedEntryIds,
      });
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      setActivePcSession(res.data.session);
      const verifiedOk = res.data.importedResults.filter((r) => r.ok).length;
      if (res.data.importedResults.length > 0) {
        setLastImportResult(res.data.importedResults[res.data.importedResults.length - 1]);
      }
      await notifyLiveArtworkChange();
      await runDatabaseScan();
      await loadRegistryMetadata();
      setBanner({
        kind: res.data.failedCount > 0 ? 'warn' : 'ok',
        text: `PC Recovery complete: ${verifiedOk} IMPORTED — VERIFIED IN GAME, ${res.data.skippedCount} skipped, ${res.data.failedCount} failed.${res.data.preImportBackupId ? ` Pre-import safety backup: ${res.data.preImportBackupId}.` : ''}`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleManualMappingSave = async (entryId: string) => {
    if (!activePcSession) return;
    const targetCardId = (mappingDraftByEntry[entryId] || '').trim();
    if (!targetCardId) return;
    setBusyMessage('Updating manual card mapping...');
    try {
      const res = await updatePcRecoveryEntryMappingApi(activePcSession.sessionId, entryId, targetCardId);
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      setActivePcSession(res.data.session);
      setBanner({ kind: 'ok', text: `Updated manual card mapping to ${targetCardId}.` });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSelectReviewCard = async (cardId: string, triggerSearch = false) => {
    setSelectedReviewCardId(cardId);
    setSubTab('review');
    setBusyMessage(triggerSearch ? `Searching PonyRec & Kayou Wiki for ${cardId}...` : `Loading review details for ${cardId}...`);
    try {
      const res = triggerSearch
        ? await searchExternalSourcesForCardApi(cardId, {
            includePonyRec: true,
            includeKayouWiki: true,
            pcSessionId: activePcSession?.sessionId ?? null,
          })
        : await fetchRecoveryReviewCardApi(cardId, activePcSession?.sessionId ?? null);
      if (res.ok) {
        setSelectedReview(res.data.review);
        setManualSourcePageUrl(res.data.review.wikiDirectPageUrl || '');
      } else {
        setBanner({ kind: 'err', text: res.error });
      }
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportCandidate = async (payload: Parameters<typeof importApprovedCardArtworkApi>[0]) => {
    setBusyMessage(`Importing & verifying in-game artwork for ${payload.cardId}...`);
    setBanner(null);
    try {
      const res = await importApprovedCardArtworkApi(payload);
      if (!res.ok) {
        setBanner({ kind: 'err', text: `UPLOADED — IN-GAME INTEGRATION FAILED: ${res.error}` });
        return;
      }
      setLastImportResult(res.data.result);
      await notifyLiveArtworkChange();
      const updatedRev = await fetchRecoveryReviewCardApi(payload.cardId, activePcSession?.sessionId ?? null);
      if (updatedRev.ok) setSelectedReview(updatedRev.data.review);
      await loadReviewQueue();
      await runDatabaseScan();
      await loadRegistryMetadata();
      setBanner({
        kind: 'ok',
        text: `${res.data.result.integrationStatus}: ${res.data.result.cardNumber} ${res.data.result.cardName} (v${res.data.result.publishedVersion}, SHA-256 ${res.data.result.sha256?.slice(0, 12)}). Live in-game caches refreshed automatically.`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleManualUploadForCard = async (file: File | null) => {
    if (!file || !selectedReview) return;
    const b64 = await fileToBase64(file);
    await handleImportCandidate({
      cardId: selectedReview.cardId,
      originSource: manualSourceOrigin,
      manualFileBase64: b64,
      manualFileName: file.name,
      originalFileName: file.name,
      sourceWebsite:
        manualSourceOrigin === 'kayou_wiki_recovered'
          ? 'My Little Pony Kayou Wiki (Manual Verified Upload)'
          : manualSourceOrigin === 'ponyrec_recovered'
            ? 'PonyRec (Manual Verified Upload)'
            : manualSourceOrigin === 'pc_folder_restored'
              ? 'PC Local Card Library'
              : 'Manual Developer Upload',
      sourcePageUrl: manualSourcePageUrl.trim() || selectedReview.wikiDirectPageUrl || null,
      attributionNote: manualSourcePageUrl.trim()
        ? `Manually verified and uploaded from ${manualSourcePageUrl.trim()}`
        : `Manually verified upload (${ORIGIN_LABELS[manualSourceOrigin]})`,
      overwriteExisting: manualOverwrite,
      confidenceLevel: 'exact_match',
      confidenceConfirmed: true,
    });
  };

  const handleRejectCandidate = async (cardId: string, candidateId: string) => {
    const res = await rejectRecoveryCandidateApi(cardId, candidateId);
    if (res.ok) {
      setSelectedReview(res.data.review);
      setBanner({ kind: 'ok', text: 'Candidate rejected and hidden from suggestions.' });
    }
  };

  const handleToggleUnavailable = async (cardId: string, nextVal: boolean) => {
    const res = await setCardIntentionallyUnavailableApi(
      cardId,
      nextVal,
      nextVal ? 'Confirmed artwork is currently unavailable across PC, PonyRec, and Kayou Wiki.' : undefined
    );
    if (res.ok) {
      setSelectedReview(res.data.review);
      await runDatabaseScan();
      setBanner({
        kind: 'ok',
        text: nextVal ? 'Card marked as intentionally unavailable.' : 'Cleared intentionally unavailable status.',
      });
    }
  };

  const handleStartBulkJob = async () => {
    setBanner(null);
    const res = await startBulkRecoveryJobApi({
      setFilter: reviewSetFilter === 'ALL' ? null : reviewSetFilter,
      includePonyRec: bulkIncludePonyRec,
      includeKayouWiki: bulkIncludeWiki,
      pcSessionId: activePcSession?.sessionId ?? null,
      maxCards: bulkMaxCards,
    });
    if (!res.ok) {
      setBanner({ kind: 'err', text: res.error });
      return;
    }
    setBulkJob(res.data.job);
  };

  const handleControlBulkJob = async (action: 'pause' | 'resume' | 'cancel') => {
    if (!bulkJob) return;
    const res = await controlBulkRecoveryJobApi(bulkJob.jobId, action);
    if (res.ok) setBulkJob(res.data.job);
  };

  const handleBulkApproveExact = async () => {
    setBusyMessage('Creating pre-import safety backup & importing all verified exact matches...');
    setBanner(null);
    try {
      const res = await bulkApproveExactMatchesApi({
        pcSessionId: activePcSession?.sessionId ?? null,
      });
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      await notifyLiveArtworkChange();
      await runDatabaseScan();
      await loadReviewQueue();
      await loadRegistryMetadata();
      setBanner({
        kind: res.data.failedCount > 0 ? 'warn' : 'ok',
        text: `Bulk Exact Approval finished: ${res.data.approvedCount} IMPORTED — VERIFIED IN GAME, ${res.data.skippedUncertainCount} uncertain skipped for manual review, ${res.data.failedCount} failed.${res.data.preImportBackupId ? ` Backup: ${res.data.preImportBackupId}.` : ''}`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleVerifyInGame = async (
    scopeOverride?: 'complete_library' | 'recovered_only' | 'set' | 'single_card',
    scopeValueOverride?: string
  ) => {
    const scope = scopeOverride ?? verifyScope;
    const scopeValue = scopeValueOverride ?? verifyScopeValue;
    setBusyMessage(`Running live in-game card artwork verification (${scope})...`);
    setBanner(null);
    try {
      const res = await verifyInGameCardArtworkApi({
        scope,
        scopeValue: scope === 'set' || scope === 'single_card' ? scopeValue : null,
      });
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      setVerifyReport(res.data.report);
      setSubTab('verify');
      setBanner({
        kind: res.data.report.brokenImagePaths + res.data.report.missingDbReferences > 0 ? 'warn' : 'ok',
        text: `Verified ${res.data.report.totalChecked} cards: ${res.data.report.correctlyConnected} connected & verified, ${res.data.report.stillPlaceholders} placeholders, ${res.data.report.repairableCount} repairable broken reference(s).`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRepairBrokenReferences = async () => {
    setBusyMessage('Repairing broken in-game card artwork references without altering gameplay data...');
    setBanner(null);
    try {
      const res = await repairBrokenInGameArtworkApi();
      if (!res.ok) {
        setBanner({ kind: 'err', text: res.error });
        return;
      }
      await notifyLiveArtworkChange();
      await handleVerifyInGame(verifyScope, verifyScopeValue);
      await runDatabaseScan();
      setBanner({
        kind: 'ok',
        text: `Repaired ${res.data.repairedCount} broken card reference(s) (v${res.data.publishedVersion}). Gameplay stats & decks untouched.`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const filteredScanCards = useMemo(() => {
    if (!scanReport) return [];
    const q = scanQuery.trim().toLowerCase();
    return scanReport.cards.filter((c) => {
      if (scanSetFilter !== 'ALL' && c.setCode !== scanSetFilter) return false;
      if (scanStatusFilter === 'NEEDS_ATTENTION') {
        if (c.status === 'verified' || c.status === 'recovered_verified') return false;
      } else if (scanStatusFilter !== 'ALL' && c.status !== scanStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.cardId.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.cardName.toLowerCase().includes(q) ||
        c.setCode.toLowerCase().includes(q)
      );
    });
  }, [scanReport, scanSetFilter, scanStatusFilter, scanQuery]);

  const filteredVerifyItems = useMemo(() => {
    if (!verifyReport) return [];
    return verifyReport.items.filter((it) => {
      if (verifyFilter === 'VERIFIED') return it.status === 'connected_verified';
      if (verifyFilter === 'ISSUES') return it.status !== 'connected_verified';
      return true;
    });
  }, [verifyReport, verifyFilter]);

  const filteredRegistryEntries = useMemo(() => {
    if (!centralRegistry) return [];
    const q = registryQuery.trim().toLowerCase();
    return Object.values(centralRegistry.entries)
      .filter((e) => {
        if (registryOriginFilter !== 'ALL' && (e.originSource || 'published_shared_art') !== registryOriginFilter) {
          return false;
        }
        if (!q) return true;
        return (
          e.cardId.toLowerCase().includes(q) ||
          e.cardNumber.toLowerCase().includes(q) ||
          (e.fileName || '').toLowerCase().includes(q) ||
          (e.sourceWebsite || '').toLowerCase().includes(q) ||
          (e.originalFolderPath || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 120);
  }, [centralRegistry, registryOriginFilter, registryQuery]);

  const selectedLiveCard = useMemo(
    () => (selectedReview ? cardDB.getCardById(selectedReview.cardId) : undefined),
    [selectedReview]
  );

  if (!authStatus?.authenticated) {
    return (
      <div className="rounded-xl border border-amber-400/35 bg-amber-950/25 p-5 text-sm text-amber-100">
        <div className="flex items-center gap-2 font-bold text-amber-200">
          <ShieldAlert className="h-5 w-5" />
          <span>COMPLETE CARD ARTWORK RECOVERY — Developer Authentication Required</span>
        </div>
        <p className="mt-2 text-xs text-amber-100/80">
          Sign in with your Developer Centre passcode above to scan the card database, restore images from your PC folders or ZIP archives, search PonyRec &amp; Kayou Wiki, and verify in-game card integration.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Primary Action */}
      <div className="rounded-xl border border-amber-400/30 bg-[#121633] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-black tracking-wide text-white uppercase">
                COMPLETE CARD ARTWORK RECOVERY
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Combines your organized PC card image library, PonyRec (robots.txt-compliant), and My Little Pony Kayou Wiki into Legends of Equestria&apos;s Central Card Image Registry with automatic in-game cache refresh and verification.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busyMessage)}
              onClick={() => void runDatabaseScan()}
              className="flex min-h-[38px] items-center gap-2 rounded-lg bg-amber-500 px-3.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              <span>SCAN ENTIRE CARD DATABASE</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyMessage)}
              onClick={() => void handleVerifyInGame('complete_library')}
              className="flex min-h-[38px] items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>VERIFY IN-GAME CARD ARTWORK</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {scanReport && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {[
              { label: 'Total Cards', value: scanReport.summary.totalCards, tone: 'text-white' },
              { label: 'Verified Art', value: scanReport.summary.verifiedArtwork, tone: 'text-emerald-300' },
              { label: 'Missing Art', value: scanReport.summary.missingArtwork, tone: 'text-amber-300' },
              { label: 'Awaiting Recovery', value: scanReport.summary.awaitingRecovery, tone: 'text-amber-200' },
              { label: 'Manual Review', value: scanReport.summary.awaitingManualReview, tone: 'text-sky-300' },
              { label: 'Recovered', value: scanReport.summary.successfullyRecovered, tone: 'text-violet-300' },
              { label: 'Problems', value: scanReport.summary.unresolvedProblems, tone: 'text-rose-300' },
              { label: 'Unavailable', value: scanReport.summary.intentionallyUnavailable, tone: 'text-slate-400' },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-lg border border-white/10 bg-[#0c1026] px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {kpi.label}
                </div>
                <div className={`mt-0.5 text-lg font-black tabular-nums ${kpi.tone}`}>{kpi.value}</div>
              </div>
            ))}
          </div>
        )}

        {/* Busy / Feedback / Last Import Status */}
        {busyMessage && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-400/35 bg-sky-950/35 px-3 py-2 text-xs text-sky-200">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
            <span>{busyMessage}</span>
          </div>
        )}

        {banner && (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              banner.kind === 'ok'
                ? 'border-emerald-400/40 bg-emerald-950/30 text-emerald-200'
                : banner.kind === 'warn'
                  ? 'border-amber-400/40 bg-amber-950/30 text-amber-200'
                  : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
            }`}
          >
            {banner.kind === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {lastImportResult && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
              lastImportResult.ok
                ? 'border-emerald-400/40 bg-emerald-950/25 text-emerald-200'
                : 'border-rose-400/45 bg-rose-950/30 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {lastImportResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-400" />
              )}
              <span>{lastImportResult.integrationStatus}</span>
              <span className="font-normal text-slate-300">
                — {lastImportResult.cardNumber} ({lastImportResult.cardName}) · {ORIGIN_LABELS[lastImportResult.originSource]}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 tabular-nums">
              v{lastImportResult.publishedVersion} · {lastImportResult.width ?? '?'}x{lastImportResult.height ?? '?'} ·{' '}
              {formatBytes(lastImportResult.byteSize)}
            </div>
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2">
        {(
          [
            { id: 'scan', label: '1. Database Scan & Issues', icon: Search },
            { id: 'pc-restore', label: '2. PC Folders & ZIP Restore', icon: FolderUp },
            { id: 'review', label: '3. Candidate Review, PonyRec & Wiki', icon: Globe },
            { id: 'verify', label: '4. Verify In-Game Artwork', icon: ShieldCheck },
            { id: 'registry', label: '5. Central Registry & Attribution', icon: Layers },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                subTab === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-white/10 bg-[#141734] text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DATABASE SCAN */}
      {subTab === 'scan' && scanReport && (
        <div className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#121530] p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Storage Locations Audited
              </div>
              <ul className="space-y-1 text-[11px] text-slate-300 font-mono">
                {scanReport.storageLocationsChecked.map((loc) => (
                  <li key={loc} className="truncate" title={loc}>
                    ✓ {loc}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121530] p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Detected Issue Breakdown
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <div className="text-slate-300">Broken references: <strong className="text-rose-300">{scanReport.summary.brokenReferences}</strong></div>
                <div className="text-slate-300">Missing files: <strong className="text-rose-300">{scanReport.summary.missingFiles}</strong></div>
                <div className="text-slate-300">Invalid paths: <strong className="text-rose-300">{scanReport.summary.invalidStoragePaths}</strong></div>
                <div className="text-slate-300">Unverified art: <strong className="text-amber-300">{scanReport.summary.unverifiedArtwork}</strong></div>
                <div className="text-slate-300">Incorrect mapping: <strong className="text-rose-300">{scanReport.summary.incorrectMappings}</strong></div>
                <div className="text-slate-300">Duplicate SHA-256: <strong className="text-amber-300">{scanReport.summary.duplicateArtworkCards}</strong></div>
                <div className="text-slate-300">Placeholder only: <strong className="text-amber-200">{scanReport.summary.placeholderCards}</strong></div>
                <div className="text-slate-300">Published CMS: <strong className="text-emerald-300">v{scanReport.publishedVersion}</strong></div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121530] p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Coverage By Set
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1 text-xs">
                {scanReport.bySet.map((s) => (
                  <div key={s.setCode} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setScanSetFilter(s.setCode)}
                      className="font-bold text-slate-200 hover:text-amber-300"
                    >
                      {s.setCode}
                    </button>
                    <span className="text-[11px] tabular-nums text-slate-400">
                      <strong className="text-emerald-300">{s.verifiedCount}</strong>/{s.totalCards} verified ·{' '}
                      <strong className="text-amber-300">{s.missingCount}</strong> missing
                      {s.problemCount > 0 ? (
                        <>
                          {' '}· <strong className="text-rose-300">{s.problemCount}</strong> err
                        </>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#121530] p-3">
            <input
              type="text"
              value={scanQuery}
              onChange={(e) => setScanQuery(e.target.value)}
              placeholder="Filter by card code, ID, or name..."
              className="min-w-[220px] flex-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
            />
            <select
              value={scanSetFilter}
              onChange={(e) => setScanSetFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
            >
              {allSets.map((s) => (
                <option key={s} value={s}>
                  Set: {s}
                </option>
              ))}
            </select>
            <select
              value={scanStatusFilter}
              onChange={(e) => setScanStatusFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="NEEDS_ATTENTION">Needs Recovery / Attention</option>
              <option value="missing">Missing Artwork</option>
              <option value="awaiting_manual_review">Awaiting Manual Review</option>
              <option value="unresolved_problem">Unresolved Problems</option>
              <option value="recovered_verified">Successfully Recovered</option>
              <option value="verified">All Verified</option>
              <option value="intentionally_unavailable">Intentionally Unavailable</option>
              <option value="ALL">All 1,022 Cards</option>
            </select>
            <span className="text-xs text-slate-400 tabular-nums">
              Showing {Math.min(100, filteredScanCards.length)} of {filteredScanCards.length}
            </span>
          </div>

          {/* Scan Results Table */}
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#121530]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-[#0d1028] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2">Card</th>
                  <th className="px-3 py-2">Set / Rarity</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Origin / Issues</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredScanCards.slice(0, 100).map((c) => (
                  <tr key={c.cardId} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-2">
                      <div className="font-bold text-white">{c.cardNumber}</div>
                      <div className="text-[11px] text-slate-300">{c.cardName}</div>
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {c.setCode} · {c.rarity}
                      <div className="text-[10px] text-slate-400">{c.variant}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          c.status === 'verified' || c.status === 'recovered_verified'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : c.status === 'unresolved_problem'
                              ? 'bg-rose-500/20 text-rose-200'
                              : c.status === 'intentionally_unavailable'
                                ? 'bg-slate-600/30 text-slate-300'
                                : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {c.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-300">
                      <div>
                        {c.originSource === 'none'
                          ? 'No artwork'
                          : ORIGIN_LABELS[c.originSource]}
                      </div>
                      {c.issueDetails.length > 0 && (
                        <div className="text-amber-300/90">{c.issueDetails[0]}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleSelectReviewCard(c.cardId, true)}
                          className="rounded border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                        >
                          Recover / Review
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVerifyScope('single_card');
                            setVerifyScopeValue(c.cardId);
                            void handleVerifyInGame('single_card', c.cardId);
                          }}
                          className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                        >
                          Verify
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredScanCards.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                      No cards match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PC FOLDERS & ZIP RESTORATION */}
      {subTab === 'pc-restore' && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            {/* Folder upload */}
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <FolderUp className="h-4 w-4" />
                <span>Upload Organized PC Folder(s)</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Preserves subfolders (set/rarity/variant folder names) and uploads in resumable chunks for automatic matching before import.
              </p>
              <input
                ref={folderInputRef}
                type="file"
                multiple
                // @ts-expect-error webkitdirectory is standard in Chromium/Firefox/Safari desktop browsers
                webkitdirectory=""
                className="hidden"
                onChange={(e) => {
                  void handlePcFileSelection(e.target.files, 'folders');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={Boolean(pcUploadProgress || busyMessage)}
                onClick={() => folderInputRef.current?.click()}
                className="w-full rounded-lg bg-amber-500 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                Select PC Card Folder
              </button>
            </div>

            {/* Multiple Files */}
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                <Upload className="h-4 w-4" />
                <span>Upload Multiple Card Images</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Select one or hundreds of PNG/JPG/WebP/GIF scans. Matched by card ID, set + number, SHA-256 checksum, or card name.
              </p>
              <input
                ref={filesInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  void handlePcFileSelection(e.target.files, 'files');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={Boolean(pcUploadProgress || busyMessage)}
                onClick={() => filesInputRef.current?.click()}
                className="w-full rounded-lg border border-sky-400/40 bg-sky-500/15 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
              >
                Select Multiple Image Files
              </button>
            </div>

            {/* ZIP Upload */}
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <FileArchive className="h-4 w-4" />
                <span>Upload Organized PC Library ZIP</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Streams a ZIP of your PC card folders directly to the server with Zip-Slip protection while keeping exact internal folder paths.
              </p>
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  void handlePcZipSelection(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={Boolean(pcUploadProgress || busyMessage)}
                onClick={() => zipInputRef.current?.click()}
                className="w-full rounded-lg border border-emerald-400/40 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                Select PC Library ZIP
              </button>
            </div>
          </div>

          {pcUploadProgress && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-950/25 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-amber-200">
                <span>Staging {pcUploadProgress.label}...</span>
                <span className="tabular-nums font-bold">
                  {pcUploadProgress.sent} / {pcUploadProgress.total}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                <div
                  className="h-full bg-amber-400 transition-all"
                  style={{
                    width: `${Math.round((pcUploadProgress.sent / Math.max(1, pcUploadProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Resumable Session Picker */}
          {pcSessions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121530] p-3">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <HardDrive className="h-4 w-4 text-amber-400" />
                <span className="font-bold text-white">Resumable PC Recovery Sessions:</span>
                <select
                  value={activePcSession?.sessionId || ''}
                  onChange={async (e) => {
                    const res = await fetchPcRecoverySessionApi(e.target.value);
                    if (res.ok) setActivePcSession(res.data.session);
                  }}
                  className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
                >
                  {pcSessions.map((s) => (
                    <option key={s.sessionId} value={s.sessionId}>
                      {s.sourceLabel} ({s.totalFiles} files · {s.importedCount} imported · {s.status})
                    </option>
                  ))}
                </select>
              </div>
              {activePcSession?.preImportBackupId && (
                <span className="text-[11px] text-emerald-300">
                  Safety Backup: {activePcSession.preImportBackupId}
                </span>
              )}
            </div>
          )}

          {/* Active PC Session Preview & Execute Controls */}
          {activePcSession && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#121530] p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10">
                {[
                  { k: 'Total Files', v: activePcSession.totalFiles, c: 'text-white' },
                  { k: 'Exact Match', v: activePcSession.summary.exactMatches, c: 'text-emerald-300' },
                  { k: 'Missing In Game', v: activePcSession.summary.missingFromGame, c: 'text-amber-300' },
                  { k: 'Already Present', v: activePcSession.summary.alreadyPresent, c: 'text-slate-300' },
                  { k: 'Needs Manual ID', v: activePcSession.summary.needsManualId, c: 'text-sky-300' },
                  { k: 'No Match', v: activePcSession.summary.noMatchingCard, c: 'text-slate-400' },
                  { k: 'Unregistered', v: activePcSession.summary.unregisteredNewCards, c: 'text-violet-300' },
                  { k: 'Duplicates', v: activePcSession.summary.duplicatesInBatch, c: 'text-amber-200' },
                  { k: 'Invalid', v: activePcSession.summary.invalidFiles, c: 'text-rose-300' },
                  { k: 'Imported', v: activePcSession.importedCount, c: 'text-emerald-400' },
                ].map((m) => (
                  <div key={m.k} className="rounded-lg border border-white/10 bg-[#0c1026] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">{m.k}</div>
                    <div className={`text-sm font-black tabular-nums ${m.c}`}>{m.v}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0c1026] p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs text-slate-300">
                    <span className="mr-2 font-bold text-white">Restore Mode:</span>
                    <select
                      value={pcRestoreMode}
                      onChange={(e) => setPcRestoreMode(e.target.value as PcImportRestoreMode)}
                      className="rounded-lg border border-white/15 bg-[#141734] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="restore_missing_only">Restore Missing Images Only (Safest)</option>
                      <option value="restore_missing_mappings">Restore Missing Mappings Only</option>
                      <option value="rebuild_image_registry">Rebuild Image Registry</option>
                      <option value="recover_complete_library">Recover Complete Library</option>
                      <option value="import_additional_cards">Import Additional Cards</option>
                    </select>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={pcOverwriteExisting}
                      onChange={(e) => setPcOverwriteExisting(e.target.checked)}
                    />
                    <span>Overwrite already-verified artwork (off by default)</span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={Boolean(busyMessage)}
                  onClick={() => void handleExecutePcSession()}
                  className="flex min-h-[38px] items-center gap-2 rounded-lg bg-emerald-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Import Approved Matches (Auto Safety Backup)</span>
                </button>
              </div>

              {/* Staged PC Entries Preview Table */}
              <div className="max-h-[420px] overflow-auto rounded-lg border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#0d1028] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2">Preview</th>
                      <th className="px-2.5 py-2">PC Folder &amp; File</th>
                      <th className="px-2.5 py-2">Matched Card</th>
                      <th className="px-2.5 py-2">Confidence &amp; Status</th>
                      <th className="px-2.5 py-2">Manual Mapping / Approve</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {activePcSession.entries.slice(0, 120).map((e) => (
                      <tr key={e.entryId} className="hover:bg-white/[0.02]">
                        <td className="px-2.5 py-2">
                          {e.stagedPreviewUrl ? (
                            <img
                              src={withDevTokenOnUrl(e.stagedPreviewUrl) || ''}
                              alt={e.originalFileName}
                              className="h-14 w-10 rounded border border-white/15 object-cover"
                            />
                          ) : (
                            <div className="flex h-14 w-10 items-center justify-center rounded border border-rose-500/30 bg-rose-950/30 text-[10px] text-rose-300">
                              ERR
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-bold text-white">{e.originalFileName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{e.relativePath}</div>
                          <div className="text-[10px] text-slate-500">
                            {e.width ?? '?'}x{e.height ?? '?'} · {formatBytes(e.byteSize)}
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          {e.matchedCardId ? (
                            <div>
                              <div className="font-bold text-emerald-200">
                                {e.matchedCardNumber} — {e.matchedCardName}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {e.matchedSetCode} · {e.matchedRarity} · {e.matchReason}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">{e.matchReason}</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 space-y-1">
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              CONFIDENCE_STYLES[e.confidence] || ''
                            }`}
                          >
                            P{e.matchPriority} · {e.confidence.replace(/_/g, ' ')}
                          </span>
                          <div className="text-[10px] text-slate-300">
                            {e.importStatus || e.classification.replace(/_/g, ' ')}
                          </div>
                          {e.importError && <div className="text-[10px] text-rose-300">{e.importError}</div>}
                        </td>
                        <td className="px-2.5 py-2 space-y-1.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={mappingDraftByEntry[e.entryId] ?? e.matchedCardId ?? ''}
                              onChange={(ev) =>
                                setMappingDraftByEntry((prev) => ({
                                  ...prev,
                                  [e.entryId]: ev.target.value,
                                }))
                              }
                              placeholder="Card ID (e.g. SD01-RR01)"
                              className="w-32 rounded border border-white/15 bg-[#0b0d1f] px-2 py-1 text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={() => void handleManualMappingSave(e.entryId)}
                              className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/25"
                            >
                              Map
                            </button>
                          </div>
                          {e.matchedCardId && e.confidence !== 'exact_match' && !e.imported && (
                            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-amber-200">
                              <input
                                type="checkbox"
                                checked={Boolean(pcApprovedIds[e.entryId])}
                                onChange={(ev) =>
                                  setPcApprovedIds((prev) => ({
                                    ...prev,
                                    [e.entryId]: ev.target.checked,
                                  }))
                                }
                              />
                              <span>Manually approve uncertain match</span>
                            </label>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SIDE-BY-SIDE CANDIDATE REVIEW, PONYREC, KAYOU WIKI & BULK JOB */}
      {subTab === 'review' && (
        <div className="space-y-4">
          {/* Bulk Recovery Job Control Strip */}
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Bulk Recovery Search (PC Library + PonyRec + Kayou Wiki)
                </div>
                <p className="text-[11px] text-slate-400">
                  Searches missing cards politely in set order. Respects PonyRec robots.txt and never bypasses Kayou Wiki anti-bot checks. Only verified exact matches are eligible for bulk approval.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reviewSetFilter}
                  onChange={(e) => setReviewSetFilter(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
                >
                  {allSets.map((s) => (
                    <option key={s} value={s}>
                      Set: {s}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={bulkIncludePonyRec}
                    onChange={(e) => setBulkIncludePonyRec(e.target.checked)}
                  />
                  <span>PonyRec</span>
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={bulkIncludeWiki}
                    onChange={(e) => setBulkIncludeWiki(e.target.checked)}
                  />
                  <span>Kayou Wiki</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={bulkMaxCards}
                  onChange={(e) => setBulkMaxCards(Number(e.target.value) || 25)}
                  className="w-16 rounded-lg border border-white/15 bg-[#0b0d1f] px-2 py-1.5 text-xs text-white"
                  title="Max cards per bulk search run"
                />
                <button
                  type="button"
                  disabled={bulkJob?.status === 'running'}
                  onClick={() => void handleStartBulkJob()}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Start Bulk Search</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyMessage)}
                  onClick={() => void handleBulkApproveExact()}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Bulk Approve Verified Exact Matches</span>
                </button>
              </div>
            </div>

            {bulkJob && (
              <div className="rounded-lg border border-white/10 bg-[#0c1026] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-white">
                    Bulk Job <span className="font-mono text-amber-300">{bulkJob.jobId}</span> ·{' '}
                    <span className="uppercase">{bulkJob.status}</span>
                    {bulkJob.currentCardLabel ? ` — ${bulkJob.currentCardLabel}` : ''}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {bulkJob.status === 'running' && (
                      <button
                        type="button"
                        onClick={() => void handleControlBulkJob('pause')}
                        className="flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200"
                      >
                        <Pause className="h-3 w-3" /> Pause
                      </button>
                    )}
                    {bulkJob.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => void handleControlBulkJob('resume')}
                        className="flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200"
                      >
                        <Play className="h-3 w-3" /> Resume
                      </button>
                    )}
                    {(bulkJob.status === 'running' || bulkJob.status === 'paused') && (
                      <button
                        type="button"
                        onClick={() => void handleControlBulkJob('cancel')}
                        className="flex items-center gap-1 rounded border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200"
                      >
                        <Square className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-6 tabular-nums">
                  <div className="text-slate-300">Searched: <strong className="text-white">{bulkJob.cardsSearched}/{bulkJob.totalCardsToSearch}</strong></div>
                  <div className="text-slate-300">Matches Found: <strong className="text-sky-300">{bulkJob.matchesFound}</strong></div>
                  <div className="text-slate-300">Exact Matches: <strong className="text-emerald-300">{bulkJob.exactMatches}</strong></div>
                  <div className="text-slate-300">Uncertain: <strong className="text-amber-300">{bulkJob.uncertainMatches}</strong></div>
                  <div className="text-slate-300">Still Missing: <strong className="text-rose-300">{bulkJob.cardsStillMissing}</strong></div>
                  <div className="text-slate-300">Already Verified: <strong className="text-emerald-200">{bulkJob.alreadyPresent}</strong></div>
                </div>
                {bulkJob.warnings.length > 0 && (
                  <div className="text-[11px] text-amber-300">
                    {bulkJob.warnings.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Side-by-Side Workspace */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Queue List */}
            <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
                <span className="text-xs font-bold text-white">
                  Missing / Review Queue ({reviewQueue.length})
                </span>
                <button
                  type="button"
                  onClick={() => void loadReviewQueue()}
                  className="text-[11px] font-semibold text-amber-300 hover:text-amber-200"
                >
                  Refresh
                </button>
              </div>
              <div className="max-h-[560px] divide-y divide-white/5 overflow-y-auto">
                {reviewQueue.map((item) => (
                  <button
                    key={item.cardId}
                    type="button"
                    onClick={() => void handleSelectReviewCard(item.cardId, false)}
                    className={`w-full px-3 py-2.5 text-left transition hover:bg-white/5 ${
                      selectedReview?.cardId === item.cardId ? 'bg-amber-500/15' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{item.cardNumber}</span>
                      <span className="text-[10px] text-slate-400">
                        {item.setCode} · {item.rarity}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-slate-300">{item.cardName}</div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                      {item.pcCandidate && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">PC Match</span>
                      )}
                      {item.ponyRecCandidates.length > 0 && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                          PonyRec ({item.ponyRecCandidates.length})
                        </span>
                      )}
                      {item.wikiCandidates.length > 0 && (
                        <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-violet-200">
                          Wiki ({item.wikiCandidates.length})
                        </span>
                      )}
                      {item.intentionallyUnavailable && (
                        <span className="rounded bg-slate-600/40 px-1.5 py-0.5 text-slate-300">Unavailable</span>
                      )}
                    </div>
                  </button>
                ))}
                {reviewQueue.length === 0 && (
                  <div className="p-4 text-center text-xs text-emerald-300">
                    All cards in this filter have verified artwork!
                  </div>
                )}
              </div>
            </div>

            {/* Side-by-Side Comparison Panel */}
            <div className="lg:col-span-8 space-y-4">
              {selectedReview ? (
                <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <div className="text-sm font-black text-white">
                        {selectedReview.cardNumber} — {selectedReview.cardName}
                      </div>
                      <div className="text-xs text-slate-400">
                        Card ID: <span className="font-mono text-slate-200">{selectedReview.cardId}</span> · Set{' '}
                        {selectedReview.setCode} · Rarity {selectedReview.rarity} · {selectedReview.variant}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={() => void handleSelectReviewCard(selectedReview.cardId, true)}
                        className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                      >
                        <Search className="h-3.5 w-3.5" />
                        <span>Search Sources Again</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleUnavailable(
                            selectedReview.cardId,
                            !selectedReview.intentionallyUnavailable
                          )
                        }
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                      >
                        {selectedReview.intentionallyUnavailable
                          ? 'Clear Unavailable'
                          : 'Mark Intentionally Unavailable'}
                      </button>
                    </div>
                  </div>

                  {/* 3-Column Comparison: Current In-Game vs PC vs External */}
                  <div className="grid gap-4 md:grid-cols-3">
                    {/* Column 1: Current In-Game Card */}
                    <div className="rounded-lg border border-white/10 bg-[#0c1026] p-3 space-y-2">
                      <div className="text-xs font-bold text-slate-200">Current In-Game Card</div>
                      <div className="flex justify-center">
                        {selectedLiveCard ? (
                          <div className="w-40">
                            <KayouCardView
                              card={selectedLiveCard}
                              customImages={customImages}
                              compact
                            />
                          </div>
                        ) : (
                          <div className="flex h-44 w-32 items-center justify-center rounded border border-white/10 text-xs text-slate-500">
                            No preview
                          </div>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 break-all">
                        Status: <strong className="text-white">{selectedReview.currentStatus.replace(/_/g, ' ')}</strong>
                        {selectedReview.existingImageUrl ? (
                          <div className="mt-0.5 text-emerald-300 truncate" title={selectedReview.existingImageUrl}>
                            {selectedReview.existingImageUrl}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-amber-300">Currently showing placeholder</div>
                        )}
                      </div>
                    </div>

                    {/* Column 2: PC Folder Candidate */}
                    <div className="rounded-lg border border-white/10 bg-[#0c1026] p-3 space-y-2">
                      <div className="text-xs font-bold text-emerald-300">PC Folder Candidate</div>
                      {selectedReview.pcCandidate ? (
                        <>
                          <div className="flex justify-center">
                            <img
                              src={withDevTokenOnUrl(selectedReview.pcCandidate.stagedPreviewUrl) || ''}
                              alt={selectedReview.pcCandidate.originalFileName}
                              className="h-44 w-32 rounded border border-white/15 object-contain bg-black/40"
                            />
                          </div>
                          <div className="text-[11px] text-slate-300">
                            <div className="font-bold text-white truncate">
                              {selectedReview.pcCandidate.originalFileName}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {selectedReview.pcCandidate.relativePath}
                            </div>
                            <span
                              className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                CONFIDENCE_STYLES[selectedReview.pcCandidate.confidence]
                              }`}
                            >
                              {selectedReview.pcCandidate.confidence.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(busyMessage)}
                            onClick={() =>
                              void handleImportCandidate({
                                cardId: selectedReview.cardId,
                                originSource: 'pc_folder_restored',
                                pcSessionId: activePcSession?.sessionId || pcSessions[0]?.sessionId,
                                pcEntryId: selectedReview.pcCandidate!.entryId,
                                originalFileName: selectedReview.pcCandidate!.originalFileName,
                                originalFolderPath: selectedReview.pcCandidate!.folderPath,
                                overwriteExisting: Boolean(selectedReview.existingImageUrl),
                                confidenceLevel: selectedReview.pcCandidate!.confidence,
                                confidenceConfirmed: true,
                              })
                            }
                            className="w-full rounded-lg bg-emerald-500 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                          >
                            Approve &amp; Import PC Image
                          </button>
                        </>
                      ) : (
                        <div className="flex h-44 flex-col items-center justify-center rounded border border-dashed border-white/15 p-3 text-center text-[11px] text-slate-400">
                          <FolderUp className="mb-1.5 h-5 w-5 text-slate-500" />
                          No staged PC folder image matched this card yet. Upload your PC folder in Tab 2.
                        </div>
                      )}
                    </div>

                    {/* Column 3: Manual Upload Replacement + Kayou Wiki Direct Links */}
                    <div className="rounded-lg border border-white/10 bg-[#0c1026] p-3 space-y-2">
                      <div className="text-xs font-bold text-violet-300">
                        Kayou Wiki &amp; Manual Replacement
                      </div>
                      <div
                        className={`rounded border px-2 py-1.5 text-[10px] ${
                          selectedReview.wikiAccessStatus === 'bot_protection_403'
                            ? 'border-amber-400/35 bg-amber-950/30 text-amber-200'
                            : 'border-white/10 bg-white/5 text-slate-300'
                        }`}
                      >
                        <div className="font-bold uppercase">
                          Wiki Status: {selectedReview.wikiAccessStatus.replace(/_/g, ' ')}
                        </div>
                        <div className="mt-0.5">{selectedReview.wikiAccessNote}</div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <a
                          href={selectedReview.wikiDirectPageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-violet-400/40 bg-violet-500/15 px-2 py-1 text-[11px] font-bold text-violet-200 hover:bg-violet-500/25"
                        >
                          <ExternalLink className="h-3 w-3" /> Open Wiki Card Page
                        </a>
                        <a
                          href={selectedReview.wikiSearchPageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                        >
                          <ExternalLink className="h-3 w-3" /> Wiki Search
                        </a>
                        <a
                          href={selectedReview.ponyRecSearchPageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                        >
                          <ExternalLink className="h-3 w-3" /> PonyRec Search
                        </a>
                      </div>

                      <div className="border-t border-white/10 pt-2 space-y-1.5">
                        <div className="text-[11px] font-bold text-white">Manual Upload With Attribution</div>
                        <select
                          value={manualSourceOrigin}
                          onChange={(e) => setManualSourceOrigin(e.target.value as ArtworkOriginSource)}
                          className="w-full rounded border border-white/15 bg-[#141734] px-2 py-1 text-[11px] text-white"
                        >
                          <option value="kayou_wiki_recovered">Source: My Little Pony Kayou Wiki</option>
                          <option value="ponyrec_recovered">Source: PonyRec</option>
                          <option value="pc_folder_restored">Source: PC Card Library</option>
                          <option value="manual_upload">Source: Manual Upload</option>
                        </select>
                        <input
                          type="url"
                          value={manualSourcePageUrl}
                          onChange={(e) => setManualSourcePageUrl(e.target.value)}
                          placeholder="Source page URL (optional attribution)"
                          className="w-full rounded border border-white/15 bg-[#141734] px-2 py-1 text-[11px] text-white"
                        />
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={manualOverwrite}
                            onChange={(e) => setManualOverwrite(e.target.checked)}
                          />
                          <span>Allow overwriting existing verified image</span>
                        </label>
                        <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25">
                          <Upload className="h-3.5 w-3.5" />
                          <span>Upload &amp; Integrate Card Image</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => {
                              void handleManualUploadForCard(e.target.files?.[0] ?? null);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* PonyRec & Wiki External Candidates Grid */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-sky-300">
                        PonyRec &amp; Kayou Wiki Candidate Matches (
                        {selectedReview.ponyRecCandidates.length + selectedReview.wikiCandidates.length})
                      </span>
                      <span className="text-[11px] text-slate-400">
                        PonyRec: {selectedReview.ponyRecAccessNote}
                      </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {[...selectedReview.ponyRecCandidates, ...selectedReview.wikiCandidates].map((cand) => (
                        <div
                          key={cand.candidateId}
                          className="rounded-lg border border-white/10 bg-[#0c1026] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold uppercase text-sky-300">
                              {cand.source === 'ponyrec' ? 'PonyRec' : 'Kayou Wiki'}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                CONFIDENCE_STYLES[cand.confidence]
                              }`}
                            >
                              P{cand.matchPriority} · {cand.confidence.replace(/_/g, ' ')}
                            </span>
                          </div>
                          {cand.previewProxyUrl ? (
                            <div className="flex justify-center">
                              <img
                                src={withDevTokenOnUrl(cand.previewProxyUrl) || ''}
                                alt={cand.externalCardName}
                                className="h-44 w-32 rounded border border-white/15 object-contain bg-black/40"
                              />
                            </div>
                          ) : (
                            <div className="flex h-44 items-center justify-center rounded border border-white/10 text-xs text-slate-500">
                              No direct image preview
                            </div>
                          )}
                          <div className="text-[11px] text-slate-300">
                            <div className="font-bold text-white">
                              {cand.externalCardNumber || 'No Code'} — {cand.externalCardName}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {cand.externalSetCode || '—'} · {cand.externalRarity || '—'} ·{' '}
                              {cand.externalVariant || 'Standard'}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-400">{cand.matchReason}</div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {cand.downloadPermitted && cand.imageUrl && (
                              <button
                                type="button"
                                disabled={Boolean(busyMessage)}
                                onClick={() =>
                                  void handleImportCandidate({
                                    cardId: selectedReview.cardId,
                                    originSource:
                                      cand.source === 'ponyrec'
                                        ? 'ponyrec_recovered'
                                        : 'kayou_wiki_recovered',
                                    externalImageUrl: cand.imageUrl,
                                    sourceWebsite: cand.sourceWebsite,
                                    sourcePageUrl: cand.sourcePageUrl,
                                    attributionNote: cand.attributionNote,
                                    retrievedAt: cand.retrievedAt,
                                    overwriteExisting: Boolean(selectedReview.existingImageUrl),
                                    confidenceLevel: cand.confidence,
                                    confidenceConfirmed: true,
                                  })
                                }
                                className="flex-1 rounded bg-emerald-500 px-2 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                              >
                                Approve &amp; Import
                              </button>
                            )}
                            <a
                              href={cand.sourcePageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
                            >
                              <ExternalLink className="h-3 w-3" /> Source
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleRejectCandidate(selectedReview.cardId, cand.candidateId)}
                              className="rounded border border-rose-400/35 bg-rose-500/15 px-2 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#121530] p-8 text-center text-xs text-slate-400">
                  Select a card from the review queue on the left (or click &ldquo;Recover / Review&rdquo; from Tab 1) to inspect side-by-side artwork candidates.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: VERIFY IN-GAME CARD ARTWORK */}
      {subTab === 'verify' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121530] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={verifyScope}
                onChange={(e) =>
                  setVerifyScope(
                    e.target.value as 'complete_library' | 'recovered_only' | 'set' | 'single_card'
                  )
                }
                className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white"
              >
                <option value="complete_library">Complete Library (All 1,022 Cards)</option>
                <option value="recovered_only">Recovered Artwork Only</option>
                <option value="set">Specific Card Set</option>
                <option value="single_card">Single Card ID</option>
              </select>
              {verifyScope === 'set' && (
                <select
                  value={verifyScopeValue}
                  onChange={(e) => setVerifyScopeValue(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white"
                >
                  {allSets
                    .filter((s) => s !== 'ALL')
                    .map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                </select>
              )}
              {verifyScope === 'single_card' && (
                <input
                  type="text"
                  value={verifyScopeValue}
                  onChange={(e) => setVerifyScopeValue(e.target.value)}
                  placeholder="Card ID (e.g. SD01-RR01)"
                  className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white"
                />
              )}
              <button
                type="button"
                disabled={Boolean(busyMessage)}
                onClick={() => void handleVerifyInGame()}
                className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>VERIFY IN-GAME CARD ARTWORK</span>
              </button>
            </div>

            <button
              type="button"
              disabled={Boolean(busyMessage)}
              onClick={() => void handleRepairBrokenReferences()}
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Repair Broken References (Safe)</span>
            </button>
          </div>

          {verifyReport && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                {[
                  { label: 'Checked', val: verifyReport.totalChecked, cls: 'text-white' },
                  { label: 'Connected OK', val: verifyReport.correctlyConnected, cls: 'text-emerald-300' },
                  { label: 'Missing DB Ref', val: verifyReport.missingDbReferences, cls: 'text-rose-300' },
                  { label: 'Broken Path', val: verifyReport.brokenImagePaths, cls: 'text-rose-300' },
                  { label: 'Wrong Mapping', val: verifyReport.incorrectMappings, cls: 'text-rose-300' },
                  { label: 'Load Failed', val: verifyReport.failingToLoad, cls: 'text-rose-300' },
                  { label: 'Placeholders', val: verifyReport.stillPlaceholders, cls: 'text-amber-300' },
                  { label: 'Repairable', val: verifyReport.repairableCount, cls: 'text-sky-300' },
                ].map((k) => (
                  <div key={k.label} className="rounded-lg border border-white/10 bg-[#121530] px-2.5 py-2">
                    <div className="text-[10px] text-slate-400">{k.label}</div>
                    <div className={`text-base font-black tabular-nums ${k.cls}`}>{k.val}</div>
                  </div>
                ))}
              </div>

              {/* Live In-Game Renderer Proof Strip (KayouCardView + CardThumbnail) */}
              {verifyReport.items.some((i) => i.status === 'connected_verified') && (
                <div className="rounded-xl border border-emerald-400/30 bg-[#121530] p-4 space-y-2">
                  <div className="text-xs font-bold text-emerald-300">
                    Live In-Game Component Preview (Actual KayouCardView &amp; CardThumbnail Renderers)
                  </div>
                  <div className="flex gap-4 overflow-x-auto pb-2">
                    {verifyReport.items
                      .filter((i) => i.status === 'connected_verified')
                      .slice(0, 8)
                      .map((item) => {
                        const card = cardDB.getCardById(item.cardId);
                        if (!card) return null;
                        return (
                          <div key={item.cardId} className="shrink-0 w-36 space-y-1.5 text-center">
                            <KayouCardView card={card} customImages={customImages} compact />
                            <div className="flex items-center justify-center gap-1.5">
                              <CardThumbnail card={card} customImages={customImages} size="xs" />
                              <span className="text-[10px] font-bold text-emerald-300">
                                {item.cardNumber}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                {(['ALL', 'ISSUES', 'VERIFIED'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setVerifyFilter(f)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      verifyFilter === f
                        ? 'bg-amber-500 text-slate-950'
                        : 'border border-white/10 bg-[#121530] text-slate-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#121530]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 bg-[#0d1028] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Card</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Origin</th>
                      <th className="px-3 py-2">In-Game Verification Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredVerifyItems.slice(0, 100).map((it) => (
                      <tr key={it.cardId}>
                        <td className="px-3 py-2 font-bold text-white">
                          {it.cardNumber}{' '}
                          <span className="font-normal text-slate-300">{it.cardName}</span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              it.status === 'connected_verified'
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : it.status === 'placeholder'
                                  ? 'bg-amber-500/20 text-amber-200'
                                  : 'bg-rose-500/20 text-rose-200'
                            }`}
                          >
                            {it.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-300">
                          {it.originSource === 'none' ? 'None' : ORIGIN_LABELS[it.originSource]}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-300">{it.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 5: UNIFIED CENTRAL REGISTRY & ATTRIBUTION */}
      {subTab === 'registry' && centralRegistry && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                'builtin_official_scan',
                'published_shared_art',
                'pc_folder_restored',
                'ponyrec_recovered',
                'kayou_wiki_recovered',
                'manual_upload',
              ] as ArtworkOriginSource[]
            ).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setRegistryOriginFilter(registryOriginFilter === src ? 'ALL' : src)}
                className={`rounded-xl border p-3 text-left transition ${
                  registryOriginFilter === src
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-white/10 bg-[#121530] hover:bg-white/5'
                }`}
              >
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {ORIGIN_LABELS[src]}
                </div>
                <div className="mt-1 text-lg font-black tabular-nums text-white">
                  {centralRegistry.summary.originCounts?.[src] ?? 0}
                </div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121530] p-3">
            <input
              type="text"
              value={registryQuery}
              onChange={(e) => setRegistryQuery(e.target.value)}
              placeholder="Search registry by card code, file name, PC folder path, or source website..."
              className="min-w-[240px] flex-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white"
            />
            <span className="text-xs text-slate-400">
              Total Registered: <strong className="text-emerald-300">{centralRegistry.summary.totalRegisteredImages}</strong> · Attribution Records:{' '}
              <strong className="text-amber-300">{Object.keys(attributionRecords).length}</strong>
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#121530]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-[#0d1028] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2">Card</th>
                  <th className="px-3 py-2">Origin Source</th>
                  <th className="px-3 py-2">Original File / Folder</th>
                  <th className="px-3 py-2">Source &amp; Attribution</th>
                  <th className="px-3 py-2">Checksum &amp; Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredRegistryEntries.map((entry) => (
                  <tr key={entry.cardId}>
                    <td className="px-3 py-2 font-bold text-white">
                      {entry.cardNumber}
                      <div className="text-[10px] font-normal text-slate-400">{entry.setCode}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        {ORIGIN_LABELS[entry.originSource || 'published_shared_art']}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-300">
                      <div className="truncate max-w-[220px]" title={entry.fileName}>
                        {entry.fileName}
                      </div>
                      {entry.originalFolderPath && (
                        <div className="font-mono text-[10px] text-slate-400 truncate max-w-[220px]">
                          {entry.originalFolderPath}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-300">
                      <div>{entry.sourceWebsite || 'Published Shared Art Library'}</div>
                      {entry.sourcePageUrl && (
                        <a
                          href={entry.sourcePageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" /> Source Page
                        </a>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[10px]">
                      <div className="font-mono text-slate-400">
                        {entry.sha256 ? entry.sha256.slice(0, 14) : '—'}
                      </div>
                      <div className={entry.verified ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                        {entry.integrationStatus || (entry.verified ? 'IMPORTED — VERIFIED IN GAME' : 'UNVERIFIED')}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
