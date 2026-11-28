import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  FileWarning,
  FolderOpen,
  Globe,
  HardDrive,
  History,
  ImagePlus,
  Layers,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  OFFICIAL_CARD_ARTWORK_MANIFEST,
  resolveCardArtwork,
} from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import {
  deleteDevSharedCardArtwork,
  fetchDevAuthStatus,
  fetchDevCmsState,
  getCmsAssetPreviewUrl,
  publishDevCmsToGame,
  uploadDevSharedCardArtwork,
} from '../dev/devApiClient';
import { getCardsMissingArtwork } from '../engine/artworkMatchingEngine';
import {
  approveAllHighConfidenceJobs,
  approveJobForImport,
  blobToDataUrl,
  clearFinishedJobsFromSession,
  computeBulkLiveStats,
  createSharedServerArtworkAdapter,
  executeApprovedImport,
  formatBulkSessionReportJson,
  formatBulkSessionReportMarkdown,
  isSupportedImageFile,
  loadSavedBulkQueueSession,
  reassignJobToCard,
  retryFailedJobs,
  stageFilesIntoSession,
  updateJobDecision,
  type BulkImporterControlSignal,
  type StagedFileInput,
} from '../engine/bulkArtworkImporter';
import {
  applyPublishedCmsBundle,
  disableCmsDraftPreview,
} from '../game/cmsRuntimeRegistry';
import {
  dataUrlToBlob,
  deleteCardArtworkFromStorage,
  getCardArtworkRawRecord,
  getStorageDiagnostics,
} from '../storage/cardArtworkStorage';
import type {
  BulkImportHistoryEntry,
  BulkImportSessionRecord,
  BulkQueueJobRecord,
  BulkQueueJobStatus,
} from '../types/artworkImporter';
import type { CardImageOverride, KayouCard } from '../types/card';
import type {
  CmsDeveloperStateResponse,
  CmsPublishedBundle,
  DevAuthStatus,
} from '../types/devCentre';
import { DevAuthPromptCard } from './dev/DevAuthGate';

interface CardImageImporterModalProps {
  customImages: Record<string, CardImageOverride>;
  localOnlyImages?: Record<string, CardImageOverride>;
  initialCardNumber?: string;
  onSaveImages: (updated: Record<string, CardImageOverride>) => void;
  onGlobalPublished?: (published: CmsPublishedBundle) => void;
  onLockDeveloperMode?: () => void;
  onClose: () => void;
}

type ModalTab = 'queue' | 'review' | 'single' | 'library' | 'missing' | 'history';
type ReviewFilter =
  | 'all'
  | 'pending'
  | 'matched_ready'
  | 'conflict'
  | 'needs_review'
  | 'unmatched'
  | 'duplicate'
  | 'approved'
  | 'imported';

const REVIEW_PAGE_SIZE = 10;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function getStatusBadgeMeta(status: BulkQueueJobStatus): { label: string; className: string } {
  switch (status) {
    case 'imported':
      return { label: 'UPLOADED (SHARED DRAFT)', className: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200' };
    case 'approved':
      return { label: 'APPROVED', className: 'border-sky-400/40 bg-sky-500/20 text-sky-200' };
    case 'matched_ready':
      return { label: 'MATCHED TO CARD', className: 'border-teal-400/40 bg-teal-500/20 text-teal-200' };
    case 'conflict':
      return { label: 'CONFLICT', className: 'border-amber-400/50 bg-amber-500/20 text-amber-200' };
    case 'needs_review':
      return { label: 'NEEDS REVIEW', className: 'border-orange-400/50 bg-orange-500/20 text-orange-200' };
    case 'unmatched':
      return { label: 'UNMATCHED', className: 'border-rose-400/40 bg-rose-500/20 text-rose-200' };
    case 'duplicate':
      return { label: 'DUPLICATE', className: 'border-slate-400/40 bg-slate-700/60 text-slate-200' };
    case 'importing':
      return { label: 'IMPORTING...', className: 'border-sky-300/60 bg-sky-400/25 text-white' };
    case 'skipped':
      return { label: 'SKIPPED', className: 'border-slate-500/40 bg-slate-800 text-slate-300' };
    case 'rejected':
      return { label: 'REJECTED', className: 'border-rose-500/40 bg-rose-950/60 text-rose-300' };
    case 'failed':
      return { label: 'FAILED', className: 'border-rose-400/60 bg-rose-600/25 text-rose-100' };
  }
}

export const CardImageImporterModal: React.FC<CardImageImporterModalProps> = ({
  customImages,
  localOnlyImages = {},
  initialCardNumber,
  onSaveImages,
  onGlobalPublished,
  onLockDeveloperMode,
  onClose,
}) => {
  const [authStatus, setAuthStatus] = useState<DevAuthStatus | null>(null);
  const [cmsState, setCmsState] = useState<CmsDeveloperStateResponse | null>(null);
  const [publishingGlobal, setPublishingGlobal] = useState(false);
  const [migratingLocal, setMigratingLocal] = useState(false);

  const adapter = useMemo(
    () =>
      createSharedServerArtworkAdapter({
        onServerStateUpdated: (nextState) => {
          setCmsState(nextState);
        },
      }),
    []
  );
  const allCards = useMemo(() => cardDB.getAllCards(), []);
  const officialEntries = useMemo(() => Object.values(OFFICIAL_CARD_ARTWORK_MANIFEST), []);

  const [activeTab, setActiveTab] = useState<ModalTab>(initialCardNumber ? 'single' : 'queue');
  const [targetQuery, setTargetQuery] = useState(initialCardNumber ?? 'BP01-C01');
  const [chunkSize, setChunkSize] = useState<number>(10);
  const [optimizeImages, setOptimizeImages] = useState<boolean>(true);
  const [preserveOriginals, setPreserveOriginals] = useState<boolean>(false);

  const [session, setSession] = useState<BulkImportSessionRecord | null>(null);
  const [jobs, setJobs] = useState<BulkQueueJobRecord[]>([]);
  const [recoveredNotice, setRecoveredNotice] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState<'ok' | 'err' | 'warn'>('ok');
  const [activityLogs, setActivityLogs] = useState<string[]>([]);

  // Visual Review state
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('pending');
  const [reviewPage, setReviewPage] = useState<number>(1);
  const [manualSearchByJob, setManualSearchByJob] = useState<Record<string, string>>({});
  const [selectedCardByJob, setSelectedCardByJob] = useState<Record<string, string>>({});
  const [pagePreviewUrls, setPagePreviewUrls] = useState<Record<string, string>>({});

  // Missing / Library / History state
  const [missingSetFilter, setMissingSetFilter] = useState<string>('ALL');
  const [missingSearch, setMissingSearch] = useState('');
  const [librarySubTab, setLibrarySubTab] = useState<'custom' | 'official'>('custom');
  const [historyEntries, setHistoryEntries] = useState<BulkImportHistoryEntry[]>([]);
  const [storageInfo, setStorageInfo] = useState<{
    backend: string;
    storedBlobCount: number;
    totalBytes: number;
    queuedBlobCount: number;
    quotaUsageBytes?: number;
    quotaAvailableBytes?: number;
  } | null>(null);

  const controlSignalRef = useRef<BulkImporterControlSignal>({ paused: false, cancelled: false });
  const singleFileInputRef = useRef<HTMLInputElement | null>(null);
  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Merge live CMS shared card artwork (both published & unpublished drafts) so the importer ALWAYS reflects server truth
  const effectiveImages = useMemo<Record<string, CardImageOverride>>(() => {
    const merged: Record<string, CardImageOverride> = { ...localOnlyImages, ...customImages };
    const draftCardArts = cmsState?.draft.cardArtworks ?? {};
    for (const [cardId, entry] of Object.entries(draftCardArts)) {
      const isPublished = entry.status === 'published' && Boolean(entry.publicUrl);
      const previewUrl = getCmsAssetPreviewUrl(entry);
      const url = isPublished ? entry.publicUrl : previewUrl;
      merged[cardId] = {
        cardId: entry.cardId,
        cardNumber: entry.cardNumber,
        setCode: entry.setCode,
        dataUrl: url,
        publicUrl: entry.publicUrl,
        draftUrl: previewUrl,
        assetId: entry.assetId,
        fileName: entry.fileName,
        verified: entry.verified,
        updatedAt: entry.updatedAt,
        contentHash: entry.contentHash,
        byteSize: entry.byteSize,
        optimizedByteSize: entry.byteSize,
        mimeType: entry.mimeType,
        width: entry.width,
        height: entry.height,
        orientation: entry.orientation,
        matchMethod: entry.matchMethod,
        matchConfidence: entry.matchConfidence,
        publishedVersion: entry.publishedVersion,
        syncStatus: isPublished ? 'published_global' : 'shared_draft',
        source: isPublished ? 'shared_published' : 'shared_draft',
      };
    }
    return merged;
  }, [localOnlyImages, customImages, cmsState]);

  const latestCustomImagesRef = useRef(effectiveImages);
  latestCustomImagesRef.current = effectiveImages;

  const refreshServerAuthAndCms = useCallback(async () => {
    const authRes = await fetchDevAuthStatus();
    if (authRes.ok) {
      setAuthStatus(authRes.data);
      if (authRes.data.authenticated) {
        const cmsRes = await fetchDevCmsState();
        if (cmsRes.ok) {
          setCmsState(cmsRes.data);
        }
      }
    }
  }, []);

  const appendLog = useCallback((msg?: string) => {
    if (!msg) return;
    const stamp = new Date().toLocaleTimeString();
    setActivityLogs((prev) => [`[${stamp}] ${msg}`, ...prev].slice(0, 120));
  }, []);

  const refreshDiagnosticsAndHistory = useCallback(async () => {
    const [diag, hist] = await Promise.all([
      getStorageDiagnostics(),
      adapter.listHistory(25),
    ]);
    setStorageInfo(diag);
    setHistoryEntries(hist);
  }, [adapter]);

  // Restore any interrupted / paused bulk queue session cleanly on mount + check Dev Server Auth
  useEffect(() => {
    let mounted = true;
    void refreshServerAuthAndCms();
    void loadSavedBulkQueueSession(adapter).then((restored) => {
      if (!mounted) return;
      if (restored.session && restored.jobs.length > 0) {
        setSession(restored.session);
        setJobs(restored.jobs);
        setChunkSize(restored.session.chunkSize || 10);
        setOptimizeImages(restored.session.optimizeImages);
        setPreserveOriginals(restored.session.preserveOriginals);
        setRecoveredNotice(true);
        setStatusKind('ok');
        setStatusMsg(restored.session.lastMessage);
      }
    });
    void refreshDiagnosticsAndHistory();
    return () => {
      mounted = false;
    };
  }, [adapter, refreshDiagnosticsAndHistory, refreshServerAuthAndCms]);

  useEffect(() => {
    void refreshDiagnosticsAndHistory();
  }, [effectiveImages, refreshDiagnosticsAndHistory]);

  const stats = useMemo(() => computeBulkLiveStats(jobs, session), [jobs, session]);
  const missingCards = useMemo(() => getCardsMissingArtwork(effectiveImages, allCards), [effectiveImages, allCards]);
  const coveredCount = allCards.length - missingCards.length;

  const filteredMissing = useMemo(() => {
    const q = missingSearch.trim().toLowerCase();
    return missingCards.filter((c) => {
      if (missingSetFilter !== 'ALL' && c.setCode !== missingSetFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });
  }, [missingCards, missingSetFilter, missingSearch]);

  const singleTargetCard = useMemo(() => {
    const q = targetQuery.trim();
    if (!q) return undefined;
    return cardDB.getCardById(q) ?? cardDB.findFirstByCardNumber(q);
  }, [targetQuery]);

  const customList = useMemo(
    () =>
      Object.entries(effectiveImages)
        .map(([key, item]) => ({ key, item }))
        .sort((a, b) => b.item.updatedAt - a.item.updatedAt),
    [effectiveImages]
  );

  // Detect any local-only IndexedDB entries on this PC that are NOT yet stored on the shared server
  const unmigratedLocalEntries = useMemo(() => {
    const sharedCardIds = new Set(Object.keys(cmsState?.draft.cardArtworks ?? {}));
    return Object.entries(localOnlyImages).filter(([key, item]) => {
      if (item.source === 'shared_published' || item.source === 'shared_draft') return false;
      const cid = item.cardId || key;
      return !sharedCardIds.has(cid);
    });
  }, [localOnlyImages, cmsState]);

  const pendingCardArtworkChanges = useMemo(
    () => (cmsState?.diff.items ?? []).filter((i) => i.section === 'card_artwork').length,
    [cmsState]
  );
  const sharedPublishedCount = useMemo(
    () =>
      Object.values(cmsState?.draft.cardArtworks ?? {}).filter((e) => e.status === 'published').length,
    [cmsState]
  );
  const sharedDraftCount = useMemo(
    () =>
      Object.values(cmsState?.draft.cardArtworks ?? {}).filter((e) => e.status === 'draft').length,
    [cmsState]
  );

  // Filtered Visual Review list
  const filteredReviewJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (reviewFilter === 'all') return true;
      if (reviewFilter === 'pending') {
        return (
          job.status === 'matched_ready' ||
          job.status === 'conflict' ||
          job.status === 'needs_review' ||
          job.status === 'unmatched' ||
          job.status === 'duplicate' ||
          job.status === 'failed'
        );
      }
      return job.status === reviewFilter;
    });
  }, [jobs, reviewFilter]);

  const totalReviewPages = Math.max(1, Math.ceil(filteredReviewJobs.length / REVIEW_PAGE_SIZE));
  const safeReviewPage = Math.min(reviewPage, totalReviewPages);
  const visibleReviewJobs = useMemo(
    () =>
      filteredReviewJobs.slice(
        (safeReviewPage - 1) * REVIEW_PAGE_SIZE,
        safeReviewPage * REVIEW_PAGE_SIZE
      ),
    [filteredReviewJobs, safeReviewPage]
  );

  // Lazy memory-safe preview URL generator ONLY for the currently visible page of 10 jobs!
  useEffect(() => {
    if (activeTab !== 'review') {
      setPagePreviewUrls((prev) => {
        Object.values(prev).forEach((u) => {
          if (u.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(u);
            } catch {
              // ignore
            }
          }
        });
        return {};
      });
      return;
    }

    const nextMap: Record<string, string> = {};
    for (const job of visibleReviewJobs) {
      if (job.sourceBlob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        nextMap[job.jobId] = URL.createObjectURL(job.sourceBlob);
      }
    }
    setPagePreviewUrls(nextMap);

    return () => {
      Object.values(nextMap).forEach((u) => {
        if (u.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(u);
          } catch {
            // ignore
          }
        }
      });
    };
  }, [activeTab, visibleReviewJobs]);

  const stageSelectedFiles = async (rawFiles: File[]) => {
    const validFiles = rawFiles.filter((f) => isSupportedImageFile(f.name, f.type));
    const ignoredCount = rawFiles.length - validFiles.length;
    if (validFiles.length === 0) {
      setStatusMsg('No supported image files found (.jpg, .png, .webp, .avif).');
      return;
    }
    if (ignoredCount > 0) {
      appendLog(`Ignored ${ignoredCount} unsupported non-image file(s).`);
    }

    controlSignalRef.current = { paused: false, cancelled: false };
    setIsBusy(true);
    setRecoveredNotice(false);
    setStatusMsg(`Staging ${validFiles.length} image(s) into IndexedDB review queue...`);

    try {
      const inputs: StagedFileInput[] = validFiles.map((file) => ({
        name: file.name,
        type: file.type,
        size: file.size,
        blob: file,
      }));

      const res = await stageFilesIntoSession(
        inputs,
        latestCustomImagesRef.current,
        adapter,
        {
          chunkSize,
          optimizeImages,
          preserveOriginals,
          existingSession:
            session && session.status !== 'completed' && session.status !== 'cancelled'
              ? session
              : null,
          existingJobs:
            session && session.status !== 'completed' && session.status !== 'cancelled'
              ? jobs
              : [],
          allCards,
          signal: controlSignalRef.current,
          onProgress: (nextSess, nextJobs, logMsg) => {
            setSession(nextSess);
            setJobs(nextJobs);
            setStatusMsg(nextSess.lastMessage);
            appendLog(logMsg);
          },
        }
      );

      setSession(res.session);
      setJobs(res.jobs);
      setStatusMsg(res.session.lastMessage);
      const nextStats = computeBulkLiveStats(res.jobs, res.session);
      appendLog(
        `Staging finished: ${res.jobs.length} queued (${nextStats.approvedReadyToImport} ready, ${nextStats.awaitingReview} review/conflict).`
      );
      if (nextStats.awaitingReview > 0 || nextStats.approvedReadyToImport > 0) {
        setReviewFilter(nextStats.awaitingReview > 0 ? 'pending' : 'all');
        setReviewPage(1);
      }
    } finally {
      setIsBusy(false);
      void refreshDiagnosticsAndHistory();
    }
  };

  const handleRunApprovedImport = async (includeMatchedReady = false, overrideJobs?: BulkQueueJobRecord[]) => {
    const activeJobs = overrideJobs ?? jobs;
    if (!session || activeJobs.length === 0 || isBusy) return;
    if (!authStatus?.authenticated) {
      setStatusKind('err');
      setStatusMsg('Server Developer Authorization is required before uploading card artwork to Permanent Shared Storage. Sign in above first.');
      appendLog('Blocked upload: Developer server session not authenticated.');
      return;
    }
    controlSignalRef.current = { paused: false, cancelled: false };
    setIsBusy(true);
    setRecoveredNotice(false);
    setStatusKind('ok');

    try {
      const res = await executeApprovedImport(
        session,
        activeJobs,
        latestCustomImagesRef.current,
        adapter,
        {
          chunkSize,
          optimizeImages,
          preserveOriginals,
          includeMatchedReady,
          allCards,
          signal: controlSignalRef.current,
          onItemProgress: (nextSess, nextJobs, nextImages, logMsg) => {
            setSession(nextSess);
            setJobs(nextJobs);
            onSaveImages(nextImages);
            setStatusMsg(nextSess.lastMessage);
            appendLog(logMsg);
          },
        }
      );

      setSession(res.session);
      setJobs(res.jobs);
      onSaveImages(res.customImages);
      const nextStats = computeBulkLiveStats(res.jobs, res.session);
      if (nextStats.failed > 0) {
        setStatusKind('warn');
        setStatusMsg(
          `Uploaded ${nextStats.successfullyImported} card(s) to Shared Server Storage (Draft), but ${nextStats.failed} failed. Click "Retry Failed Uploads" or inspect errors below.`
        );
      } else {
        setStatusKind('ok');
        setStatusMsg(
          `${res.session.lastMessage} — Uploaded to Shared Server Storage (Draft). Press "IMPORT TO GAME" to publish globally to all devices & players.`
        );
      }
      await refreshServerAuthAndCms();
    } catch (err) {
      setStatusKind('err');
      setStatusMsg(err instanceof Error ? err.message : 'Shared server upload failed.');
    } finally {
      setIsBusy(false);
      void refreshDiagnosticsAndHistory();
    }
  };

  const handleRetryFailedUploads = async () => {
    if (!session || isBusy) return;
    const retried = await retryFailedJobs(jobs, adapter);
    if (retried.retriedCount === 0) return;
    setJobs(retried.jobs);
    appendLog(`Retrying ${retried.retriedCount} failed upload job(s) to Shared Server Storage...`);
    await handleRunApprovedImport(false, retried.jobs);
  };

  const handlePublishToGame = async () => {
    if (!authStatus?.authenticated || publishingGlobal) {
      setStatusKind('err');
      setStatusMsg('Sign in with Server Developer Authorization before publishing globally.');
      return;
    }
    setPublishingGlobal(true);
    setStatusKind('ok');
    setStatusMsg('Validating & publishing card artwork globally via IMPORT TO GAME...');
    try {
      const res = await publishDevCmsToGame(
        `Published ${Math.max(1, pendingCardArtworkChanges || sharedDraftCount)} card artwork update(s) globally`
      );
      if (!res.ok) {
        setStatusKind('err');
        setStatusMsg(
          `IMPORT TO GAME blocked: ${res.error}. Your uploaded card scans remain safely stored in Shared Server Storage (Draft) — fix the issue and retry publish without re-uploading.`
        );
        appendLog(`Publish failed (files preserved on server): ${res.error}`);
        return;
      }
      disableCmsDraftPreview();
      applyPublishedCmsBundle(res.data.published);
      setCmsState(res.data.state);
      onGlobalPublished?.(res.data.published);
      setStatusKind('ok');
      setStatusMsg(
        `IMPORT TO GAME complete! Live Global Version is now v${res.data.versionRecord.version}. Every phone, browser, and player account will now load the published card images automatically.`
      );
      appendLog(`Published Live Version v${res.data.versionRecord.version} globally.`);
    } finally {
      setPublishingGlobal(false);
    }
  };

  const handleMigrateLocalOnlyImages = async () => {
    if (!authStatus?.authenticated) {
      setStatusKind('err');
      setStatusMsg('Sign in with Server Developer Authorization first to migrate local-only images to Shared Server Storage.');
      return;
    }
    if (unmigratedLocalEntries.length === 0 || migratingLocal) return;
    setMigratingLocal(true);
    setStatusKind('ok');
    let migrated = 0;
    let failed = 0;
    const nextLocal = { ...localOnlyImages };

    try {
      for (const [key, item] of unmigratedLocalEntries) {
        const card =
          (item.cardId ? cardDB.getCardById(item.cardId) : undefined) ??
          cardDB.findFirstByCardNumber(item.cardNumber);
        if (!card) {
          failed++;
          appendLog(`Migration skipped "${key}": card ID not found in 1,022-card catalog.`);
          continue;
        }
        try {
          const rawRec = await getCardArtworkRawRecord(key);
          let blob: Blob | null = rawRec?.blob ?? null;
          if (!blob && item.dataUrl.startsWith('data:')) {
            blob = dataUrlToBlob(item.dataUrl);
          } else if (!blob && item.dataUrl.startsWith('blob:')) {
            const resp = await fetch(item.dataUrl);
            if (resp.ok) blob = await resp.blob();
          }
          if (!blob || blob.size === 0) {
            throw new Error('Local browser blob is unreadable or empty — please re-upload the original image file.');
          }
          const dataUrl = await blobToDataUrl(blob);
          const upRes = await uploadDevSharedCardArtwork({
            cardId: card.id,
            fileName: item.fileName || `${card.cardNumber}.jpg`,
            dataUrl,
            width: item.width,
            height: item.height,
            orientation: item.orientation ?? card.artworkOrientation,
            matchMethod: item.matchMethod ?? 'LEGACY_NUMBER_OVERRIDE',
            matchConfidence: item.matchConfidence ?? 'verified',
            verified: Boolean(item.verified),
            allowReplace: true,
          });
          if (!upRes.ok) {
            throw new Error(upRes.error);
          }
          setCmsState(upRes.data.state);
          delete nextLocal[key];
          await deleteCardArtworkFromStorage(key);
          migrated++;
          appendLog(`Migrated ${card.cardNumber} (${card.name}) from local IndexedDB -> Shared Server Storage (Draft).`);
        } catch (err) {
          failed++;
          const msg = err instanceof Error ? err.message : 'Migration failed';
          appendLog(`Migration FAILED for ${card.cardNumber}: ${msg}`);
        }
      }

      onSaveImages(nextLocal);
      await refreshServerAuthAndCms();
      if (failed > 0) {
        setStatusKind('warn');
        setStatusMsg(
          `Migrated ${migrated} image(s) to Shared Server Storage (Draft); ${failed} failed (see log). Press IMPORT TO GAME to publish migrated scans globally.`
        );
      } else {
        setStatusKind('ok');
        setStatusMsg(
          `Migrated all ${migrated} local-only image(s) to Permanent Shared Server Storage (Draft)! Now press "IMPORT TO GAME" to publish them to phones & all players.`
        );
      }
    } finally {
      setMigratingLocal(false);
      void refreshDiagnosticsAndHistory();
    }
  };

  const handlePauseAction = () => {
    controlSignalRef.current.paused = true;
    setStatusMsg('Pausing cleanly after current card...');
    appendLog('Developer requested pause.');
  };

  const handleCancelAction = () => {
    controlSignalRef.current.cancelled = true;
    setStatusMsg('Cancelling after current item...');
    appendLog('Developer requested cancel.');
  };

  const handleDiscardQueue = async () => {
    if (session) {
      await adapter.deleteSessionAndJobs(session.sessionId);
    }
    setSession(null);
    setJobs([]);
    setRecoveredNotice(false);
    setStatusMsg('Cleared active import queue.');
    void refreshDiagnosticsAndHistory();
  };

  const handleClearFinished = async () => {
    if (!session) return;
    const res = await clearFinishedJobsFromSession(session, jobs, adapter);
    setSession(res.session);
    setJobs(res.jobs);
    setStatusMsg(res.session ? res.session.lastMessage : 'All completed queue items cleared.');
    void refreshDiagnosticsAndHistory();
  };

  const handleApproveAllHighConfidence = async () => {
    const res = await approveAllHighConfidenceJobs(jobs, adapter);
    setJobs(res.jobs);
    setStatusMsg(`Approved ${res.approvedCount} high-confidence exact match(es) for import.`);
    appendLog(`Bulk approved ${res.approvedCount} high-confidence cards.`);
  };

  const handleApproveOne = async (jobId: string, allowReplace: boolean) => {
    const next = await approveJobForImport(jobs, jobId, allowReplace, adapter);
    setJobs(next);
  };

  const handleDecision = async (jobId: string, decision: 'skipped' | 'rejected') => {
    const next = await updateJobDecision(jobs, jobId, decision, adapter);
    setJobs(next);
  };

  const handleReassignCard = async (jobId: string, card: KayouCard) => {
    const next = await reassignJobToCard(
      jobs,
      jobId,
      card,
      latestCustomImagesRef.current,
      adapter,
      true
    );
    setJobs(next);
    setStatusMsg(`Assigned queued scan to ${card.cardNumber} · ${card.name}.`);
  };

  const handleSingleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!authStatus?.authenticated) {
      setStatusKind('err');
      setStatusMsg('Server Developer Authorization is required to upload card artwork to Shared Server Storage. Sign in above first.');
      return;
    }
    if (!isSupportedImageFile(file.name, file.type)) {
      setStatusKind('err');
      setStatusMsg(`"${file.name}" is not a supported image format.`);
      return;
    }
    const card = singleTargetCard;
    if (!card) {
      setStatusKind('err');
      setStatusMsg(`Card "${targetQuery}" was not found in the 1,022-card database.`);
      return;
    }

    setIsBusy(true);
    setStatusKind('ok');
    try {
      const contentHash = await adapter.computeHash(file);
      const optimized = await adapter.optimizeForGameplay(
        file,
        { optimizeImages, preserveOriginals },
        card.artworkOrientation
      );
      const saved = await adapter.putArtwork(card, optimized, {
        fileName: file.name,
        contentHash,
        matchMethod: 'MANUAL_ASSIGNMENT',
        matchConfidence: 'verified',
        verified: true,
        updatedAt: Date.now(),
        allowReplace: true,
      });
      const next = { ...latestCustomImagesRef.current };
      if (next[card.cardNumber] && next[card.cardNumber].cardId === card.id) {
        delete next[card.cardNumber];
      }
      next[card.id] = saved;
      onSaveImages(next);
      setStatusKind('ok');
      setStatusMsg(
        `Uploaded "${file.name}" (${formatBytes(optimized.optimizedByteSize)}) to Shared Server Storage (Draft) for ${card.cardNumber} · ${card.name}. Press "IMPORT TO GAME" to publish globally.`
      );
      appendLog(`Uploaded ${card.cardNumber} to Shared Server Storage (Draft, assetId=${saved.assetId ?? 'ok'}).`);
      await refreshServerAuthAndCms();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload to Shared Server Storage failed.';
      setStatusKind('err');
      setStatusMsg(`Upload FAILED for ${card.cardNumber}: ${msg}`);
      appendLog(`Single upload FAILED for ${card.cardNumber}: ${msg}`);
    } finally {
      setIsBusy(false);
      void refreshDiagnosticsAndHistory();
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const getCandidateSearchMatches = (jobId: string): KayouCard[] => {
    const q = (manualSearchByJob[jobId] ?? '').trim().toLowerCase();
    if (!q) return allCards.slice(0, 20);
    return allCards
      .filter(
        (c) =>
          c.cardNumber.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q)
      )
      .slice(0, 25);
  };

  const toggleVerified = (key: string) => {
    const entry = effectiveImages[key];
    if (!entry) return;
    if (entry.source === 'shared_published' || entry.source === 'shared_draft') return;
    onSaveImages({
      ...localOnlyImages,
      [key]: { ...entry, verified: !entry.verified, updatedAt: Date.now() },
    });
  };

  const removeImage = async (key: string) => {
    const entry = effectiveImages[key];
    if (entry && (entry.source === 'shared_published' || entry.source === 'shared_draft')) {
      if (!authStatus?.authenticated) {
        setStatusKind('err');
        setStatusMsg('Sign in with Developer Auth to remove shared server card artwork.');
        return;
      }
      const res = await deleteDevSharedCardArtwork(entry.cardId || key);
      if (!res.ok) {
        setStatusKind('err');
        setStatusMsg(`Could not remove shared card artwork: ${res.error}`);
        return;
      }
      setCmsState(res.data.state);
      setStatusKind('ok');
      setStatusMsg(
        entry.source === 'shared_published'
          ? `Removed ${entry.cardNumber} from Shared Draft. Press IMPORT TO GAME to apply removal globally.`
          : `Removed unpublished shared draft for ${entry.cardNumber}.`
      );
      return;
    }

    const next = { ...localOnlyImages };
    delete next[key];
    onSaveImages(next);
    void deleteCardArtworkFromStorage(key);
  };

  const matchedReadyCount = jobs.filter((j) => j.status === 'matched_ready').length;
  const approvedQueuedCount = jobs.filter((j) => j.status === 'approved').length;
  const completedCount = stats.successfullyImported + stats.skippedOrRejected + stats.duplicates + stats.failed;
  const progressPct =
    jobs.length > 0 ? Math.min(100, Math.round((completedCount / Math.max(1, jobs.length)) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4">
      <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-400/25 bg-[#14112f] shadow-2xl">
        {/* Developer Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-amber-400/45 bg-amber-500/20 px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-amber-200">
                Developer Only
              </span>
              <h2 className="font-display text-lg font-semibold text-white sm:text-xl">
                Bulk Card Artwork Importer
              </h2>
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono-num text-[11px] font-bold text-emerald-300">
                {coveredCount} / {allCards.length} Cards Covered
              </span>
              <span className="rounded border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-sky-200">
                Shared Server Storage · v{cmsState?.publishedMeta.version ?? 0}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-300 sm:text-xs">
              Uploads save permanently to Shared Server Storage (Draft) and sync globally across all phones, PCs, and player accounts when you press IMPORT TO GAME.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onLockDeveloperMode && (
              <button
                type="button"
                onClick={onLockDeveloperMode}
                title="Hide developer tools from player UI"
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">Lock Dev Mode</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close Developer Artwork Importer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-slate-950/70 px-4 py-2 text-xs sm:px-5">
          {(
            [
              { id: 'queue', label: `Bulk Queue${jobs.length > 0 ? ` (${jobs.length})` : ''}` },
              {
                id: 'review',
                label: `Visual Review (${stats.awaitingReview + matchedReadyCount + approvedQueuedCount})`,
              },
              { id: 'single', label: 'Single Card' },
              { id: 'library', label: `Library (${officialEntries.length + customList.length})` },
              { id: 'missing', label: `Missing (${missingCards.length})` },
              { id: 'history', label: `History (${historyEntries.length})` },
            ] as Array<{ id: ModalTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3 font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
          {/* Server Developer Authorization Gate for Shared Server Uploads */}
          {authStatus && !authStatus.authenticated && (
            <div className="space-y-2 rounded-xl border border-amber-400/45 bg-amber-950/35 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-amber-200">
                <Lock className="h-4 w-4 shrink-0" />
                <span>Sign in with Server Developer Authorization to Upload to Shared Storage</span>
              </div>
              <p className="text-[11px] text-amber-100/85">
                Card images are saved permanently on the shared server (never browser-only) so every phone and player sees them. Authenticate below to upload or publish.
              </p>
              <DevAuthPromptCard
                authStatus={authStatus}
                compact
                onAuthenticated={() => {
                  void refreshServerAuthAndCms();
                }}
              />
            </div>
          )}

          {/* Persistent IMPORT TO GAME Global Publish Bar */}
          {authStatus?.authenticated && (pendingCardArtworkChanges > 0 || sharedDraftCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-amber-500/15 p-3.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-bold text-amber-200">
                  <Cloud className="h-4 w-4 shrink-0" />
                  <span>
                    {Math.max(pendingCardArtworkChanges, sharedDraftCount)} Card Artwork Change(s) Uploaded to Shared Storage (Draft)
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-200">
                  These images are safely stored on the server, but players &amp; mobile devices only see them after you press <strong>IMPORT TO GAME</strong>. ({sharedPublishedCount} currently live globally in v{cmsState?.publishedMeta.version ?? 0}.)
                </p>
              </div>
              <button
                type="button"
                disabled={publishingGlobal || isBusy}
                onClick={() => void handlePublishToGame()}
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-extrabold tracking-wide text-slate-950 hover:bg-amber-400 disabled:opacity-45"
              >
                {publishingGlobal ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Rocket className="h-4 w-4" />
                )}
                <span>{publishingGlobal ? 'Publishing...' : 'IMPORT TO GAME (Publish Globally)'}</span>
              </button>
            </div>
          )}

          {/* Pre-Existing PC Local-Only IndexedDB Artwork Migration Banner */}
          {unmigratedLocalEntries.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-400/45 bg-orange-950/35 p-3.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-bold text-orange-200">
                  <HardDrive className="h-4 w-4 shrink-0" />
                  <span>
                    {unmigratedLocalEntries.length} Local-Only Card Image(s) Found on This Device (Not Shared!)
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-orange-100/85">
                  These older images live only in this browser&apos;s IndexedDB and are invisible on phones or other player accounts. Migrate them to Permanent Shared Server Storage in one click.
                </p>
              </div>
              <button
                type="button"
                disabled={!authStatus?.authenticated || migratingLocal || isBusy}
                onClick={() => void handleMigrateLocalOnlyImages()}
                className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-orange-400 disabled:opacity-45"
              >
                {migratingLocal ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                <span>
                  {migratingLocal
                    ? 'Migrating...'
                    : `Migrate ${unmigratedLocalEntries.length} to Shared Storage`}
                </span>
              </button>
            </div>
          )}

          {/* Interrupted Session Recovery Banner */}
          {recoveredNotice && session && jobs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/45 bg-sky-950/60 p-3.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-bold text-sky-200">
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>Recovered Saved Queue Session ({jobs.length} items)</span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  {stats.successfullyImported} uploaded · {stats.approvedReadyToImport} ready/approved · {stats.awaitingReview} waiting review. No progress was lost.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {approvedQueuedCount > 0 && (
                  <button
                    type="button"
                    disabled={isBusy || !authStatus?.authenticated}
                    onClick={() => void handleRunApprovedImport(false)}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Resume ({approvedQueuedCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('review');
                    setRecoveredNotice(false);
                  }}
                  className="min-h-[38px] rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  Inspect Queue
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDiscardQueue()}
                  className="min-h-[38px] rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                statusKind === 'err'
                  ? 'border-rose-400/45 bg-rose-500/15 text-rose-100'
                  : statusKind === 'warn'
                    ? 'border-amber-400/45 bg-amber-500/15 text-amber-100'
                    : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
              }`}
            >
              {statusMsg}
            </div>
          )}

          {/* TAB 1: BULK QUEUE & IMPORT */}
          {activeTab === 'queue' && (
            <div className="space-y-4">
              {/* Upload Zone + Optimization Settings */}
              <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const files = Array.from(e.dataTransfer.files ?? []);
                    if (files.length > 0 && !isBusy) void stageSelectedFiles(files);
                  }}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                    isDragging ? 'border-sky-300 bg-sky-500/20' : 'border-white/15 bg-white/5'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Upload className="h-4 w-4 text-sky-400" />
                      <span>Upload Large Batches (Multi-File / Folder)</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      Select dozens or hundreds of physical Kayou card scans. Files are staged into IndexedDB in chunks, matched strictly by <code className="text-amber-300">Set + Card #</code> (preserving <code className="text-amber-300">※</code> alt-arts), and verified visually before committing.
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => multiFileInputRef.current?.click()}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Select Images (Multi-File)</span>
                    </button>
                    <input
                      ref={multiFileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        if (files.length > 0) void stageSelectedFiles(files);
                      }}
                      className="hidden"
                    />

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => folderInputRef.current?.click()}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-sky-400/50 bg-sky-500/15 px-4 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                    >
                      <FolderOpen className="h-4 w-4" />
                      <span>Select Folder (Desktop)</span>
                    </button>
                    <input
                      ref={(el) => {
                        folderInputRef.current = el;
                        if (el) {
                          el.setAttribute('webkitdirectory', '');
                          el.setAttribute('directory', '');
                        }
                      }}
                      type="file"
                      multiple
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        if (files.length > 0) void stageSelectedFiles(files);
                      }}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* Chunking & Optimization Controls */}
                <div className="space-y-3 rounded-xl border border-white/15 bg-white/5 p-4 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <SlidersHorizontal className="h-4 w-4 text-amber-300" />
                    <span>Processing &amp; Storage Options</span>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-300">Batch Chunk Size</label>
                    <select
                      value={chunkSize}
                      disabled={isBusy}
                      onChange={(e) => setChunkSize(Number(e.target.value))}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 text-xs text-white"
                    >
                      <option value={5}>5 images / chunk (Lowest RAM — Mobile Safe)</option>
                      <option value={10}>10 images / chunk (Balanced Default)</option>
                      <option value={25}>25 images / chunk (Fast Desktop)</option>
                    </select>
                  </div>

                  <label className="flex min-h-[40px] cursor-pointer items-start gap-2 rounded-lg border border-white/10 bg-slate-950/70 p-2.5 text-[11px] text-slate-200">
                    <input
                      type="checkbox"
                      checked={optimizeImages}
                      disabled={isBusy}
                      onChange={(e) => setOptimizeImages(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-amber-400"
                    />
                    <span>
                      <strong className="text-white">Optimize scans for gameplay</strong> (keeps crisp 1050px text readability + 360px thumbs, exact portrait/landscape ratio)
                    </span>
                  </label>

                  <label className="flex min-h-[40px] cursor-pointer items-start gap-2 rounded-lg border border-white/10 bg-slate-950/70 p-2.5 text-[11px] text-slate-200">
                    <input
                      type="checkbox"
                      checked={preserveOriginals}
                      disabled={isBusy}
                      onChange={(e) => setPreserveOriginals(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-amber-400"
                    />
                    <span>Preserve raw uploaded file alongside optimized copy (when ≤ 3 MB)</span>
                  </label>
                </div>
              </div>

              {/* Live Queue Counters & Controls */}
              {jobs.length > 0 && (
                <div className="space-y-3 rounded-xl border border-white/15 bg-slate-950/85 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">
                      Queue Status · <span className="font-mono-num text-amber-300">{session?.status.toUpperCase()}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          session &&
                          downloadFile(
                            formatBulkSessionReportMarkdown(session, jobs, {
                              totalCards: allCards.length,
                              coveredCards: coveredCount,
                            }),
                            `kayou-bulk-report-${session.sessionId}.md`,
                            'text/markdown;charset=utf-8'
                          )
                        }
                        className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-[11px] font-semibold text-white hover:bg-white/10"
                      >
                        <Download className="h-3.5 w-3.5 text-amber-300" />
                        <span>.md Report</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          session &&
                          downloadFile(
                            formatBulkSessionReportJson(session, jobs, {
                              totalCards: allCards.length,
                              coveredCards: coveredCount,
                            }),
                            `kayou-bulk-report-${session.sessionId}.json`,
                            'application/json;charset=utf-8'
                          )
                        }
                        className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-[11px] font-semibold text-white hover:bg-white/10"
                      >
                        <Download className="h-3.5 w-3.5 text-sky-300" />
                        <span>.json Report</span>
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between font-mono-num text-[11px] text-slate-300">
                      <span>Completed {completedCount} / {jobs.length} queued files</span>
                      <span>{progressPct}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* 9 Live Metrics Grid */}
                  <div className="grid grid-cols-3 gap-2 text-center font-mono-num text-[11px] sm:grid-cols-5 lg:grid-cols-9">
                    <div className="rounded-lg bg-white/5 p-2">
                      <div className="text-sm font-bold text-white">{stats.totalSelected}</div>
                      <div className="text-[10px] text-slate-400">Selected</div>
                    </div>
                    <div className="rounded-lg bg-white/5 p-2">
                      <div className="text-sm font-bold text-slate-200">{stats.filesProcessed}</div>
                      <div className="text-[10px] text-slate-400">Staged</div>
                    </div>
                    <div className="rounded-lg bg-sky-500/15 p-2">
                      <div className="text-sm font-bold text-sky-300">{stats.approvedReadyToImport}</div>
                      <div className="text-[10px] text-sky-200/80">Ready/Appr</div>
                    </div>
                    <div className="rounded-lg bg-emerald-500/15 p-2">
                      <div className="text-sm font-bold text-emerald-300">{stats.successfullyImported}</div>
                      <div className="text-[10px] text-emerald-200/80">Imported</div>
                    </div>
                    <div className="rounded-lg bg-amber-500/15 p-2">
                      <div className="text-sm font-bold text-amber-300">{stats.conflicts}</div>
                      <div className="text-[10px] text-amber-200/80">Conflicts</div>
                    </div>
                    <div className="rounded-lg bg-orange-500/15 p-2">
                      <div className="text-sm font-bold text-orange-300">{stats.awaitingReview}</div>
                      <div className="text-[10px] text-orange-200/80">Review</div>
                    </div>
                    <div className="rounded-lg bg-rose-500/15 p-2">
                      <div className="text-sm font-bold text-rose-300">{stats.unmatched}</div>
                      <div className="text-[10px] text-rose-200/80">Unmatched</div>
                    </div>
                    <div className="rounded-lg bg-slate-800 p-2">
                      <div className="text-sm font-bold text-slate-200">{stats.duplicates}</div>
                      <div className="text-[10px] text-slate-400">Duplicates</div>
                    </div>
                    <div className="rounded-lg bg-slate-800 p-2">
                      <div className="text-sm font-bold text-rose-200">
                        {stats.skippedOrRejected + stats.failed}
                      </div>
                      <div className="text-[10px] text-slate-400">Skip/Fail</div>
                    </div>
                  </div>

                  {/* Queue Controls */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {matchedReadyCount > 0 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApproveAllHighConfidence()}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-teal-400/45 bg-teal-500/20 px-3.5 text-xs font-bold text-teal-200 hover:bg-teal-500/30 disabled:opacity-45"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Approve All High-Confidence ({matchedReadyCount})</span>
                      </button>
                    )}

                    {(approvedQueuedCount > 0 || matchedReadyCount > 0) && !isBusy && (
                      <button
                        type="button"
                        disabled={!authStatus?.authenticated}
                        onClick={() => void handleRunApprovedImport(approvedQueuedCount === 0)}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
                      >
                        <Play className="h-4 w-4" />
                        <span>
                          {approvedQueuedCount > 0
                            ? `Upload ${approvedQueuedCount} Approved to Shared Storage`
                            : `Approve & Upload ${matchedReadyCount} Exact Match(es)`}
                        </span>
                      </button>
                    )}

                    {stats.failed > 0 && !isBusy && (
                      <button
                        type="button"
                        disabled={!authStatus?.authenticated}
                        onClick={() => void handleRetryFailedUploads()}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/20 px-4 text-xs font-bold text-rose-100 hover:bg-rose-500/30 disabled:opacity-45"
                      >
                        <RefreshCw className="h-4 w-4" />
                        <span>Retry Failed Uploads ({stats.failed})</span>
                      </button>
                    )}

                    {isBusy && (
                      <>
                        <button
                          type="button"
                          onClick={handlePauseAction}
                          className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-4 text-xs font-bold text-amber-200"
                        >
                          <Pause className="h-4 w-4" />
                          <span>Pause</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelAction}
                          className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/20 px-4 text-xs font-bold text-rose-200"
                        >
                          <Square className="h-4 w-4" />
                          <span>Cancel</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setReviewFilter('pending');
                        setReviewPage(1);
                        setActiveTab('review');
                      }}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                    >
                      <Layers className="h-4 w-4" />
                      <span>Open Visual Review</span>
                    </button>

                    {!isBusy && completedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearFinished()}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Clear Finished</span>
                      </button>
                    )}

                    {!isBusy && (
                      <button
                        type="button"
                        onClick={() => void handleDiscardQueue()}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                      >
                        <X className="h-4 w-4" />
                        <span>Discard Queue</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Activity & Warnings Log */}
              {activityLogs.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Errors, Conflicts &amp; Progress Log ({activityLogs.length})
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto font-mono-num text-[11px] text-slate-300">
                    {activityLogs.map((line, idx) => (
                      <div key={idx} className="truncate" title={line}>
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: VISUAL REVIEW (PAGINATED, MEMORY-SAFE PREVIEW) */}
          {activeTab === 'review' && (
            <div className="space-y-3">
              {/* Filter Pills + Batch Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-3">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      { id: 'pending', label: 'Needs Action' },
                      { id: 'all', label: `All (${jobs.length})` },
                      { id: 'matched_ready', label: `Ready (${matchedReadyCount})` },
                      { id: 'conflict', label: `Conflicts (${stats.conflicts})` },
                      {
                        id: 'needs_review',
                        label: `Uncertain (${jobs.filter((j) => j.status === 'needs_review').length})`,
                      },
                      { id: 'unmatched', label: `Unmatched (${stats.unmatched})` },
                      { id: 'duplicate', label: `Dup (${stats.duplicates})` },
                      { id: 'approved', label: `Approved (${approvedQueuedCount})` },
                      { id: 'imported', label: `Imported (${stats.successfullyImported})` },
                    ] as Array<{ id: ReviewFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setReviewFilter(f.id);
                        setReviewPage(1);
                      }}
                      className={`min-h-[32px] rounded-lg px-2.5 font-semibold transition ${
                        reviewFilter === f.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  {matchedReadyCount > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleApproveAllHighConfidence()}
                      className="min-h-[36px] rounded-lg border border-teal-400/45 bg-teal-500/20 px-3 text-[11px] font-bold text-teal-200 hover:bg-teal-500/30"
                    >
                      Approve Exact Matches ({matchedReadyCount})
                    </button>
                  )}
                  {approvedQueuedCount > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRunApprovedImport(false)}
                      className="min-h-[36px] rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Import {approvedQueuedCount} Approved
                    </button>
                  )}
                </div>
              </div>

              {visibleReviewJobs.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-8 text-center text-xs text-slate-300">
                  <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-400" />
                  <p>No queued images match this filter.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleReviewJobs.map((job) => {
                    const badge = getStatusBadgeMeta(job.status);
                    const assignedCard = job.assignedCardId
                      ? cardDB.getCardById(job.assignedCardId)
                      : undefined;
                    const searchMatches = getCandidateSearchMatches(job.jobId);
                    const chosenId =
                      selectedCardByJob[job.jobId] ??
                      job.assignedCardId ??
                      searchMatches[0]?.id ??
                      '';
                    const chosenCard = cardDB.getCardById(chosenId);
                    const previewUrl = pagePreviewUrls[job.jobId];
                    const isReadOnly = job.status === 'imported';

                    return (
                      <div
                        key={job.jobId}
                        className="rounded-xl border border-white/15 bg-slate-950/85 p-3.5 text-xs"
                      >
                        <div className="grid gap-3 md:grid-cols-[120px_1fr]">
                          {/* Uploaded Image Preview (Lazy ObjectURL on current page only) */}
                          <div className="flex flex-col items-center justify-center rounded-lg border border-white/10 bg-black/50 p-2">
                            {previewUrl ? (
                              <img
                                src={previewUrl}
                                alt={job.fileName}
                                className="max-h-36 w-full rounded object-contain"
                              />
                            ) : (
                              <div className="py-6 text-[10px] text-slate-500">Preview...</div>
                            )}
                            <span className="mt-1.5 text-center font-mono-num text-[10px] text-slate-400">
                              {job.width && job.height ? `${job.width}×${job.height}` : ''} ·{' '}
                              {formatBytes(job.sourceByteSize)}
                            </span>
                          </div>

                          <div className="min-w-0 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className="truncate font-mono-num font-bold text-white"
                                title={job.fileName}
                              >
                                {job.fileName}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                              >
                                {badge.label}
                                {job.matchConfidence ? ` · ${job.matchConfidence.toUpperCase()}` : ''}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-300">{job.matchReason}</p>
                            {job.status === 'failed' && job.errorMessage && (
                              <div className="rounded-lg border border-rose-400/45 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                                <strong>Upload Failed:</strong> {job.errorMessage}
                              </div>
                            )}

                            {/* Matched Card Summary */}
                            {assignedCard && (
                              <div className="rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-[11px]">
                                <span className="font-mono-num font-bold text-amber-300">
                                  {assignedCard.setCode} · {assignedCard.cardNumber}
                                </span>{' '}
                                · <strong className="text-white">{assignedCard.name}</strong>{' '}
                                {assignedCard.subtitle ? `(${assignedCard.subtitle}) ` : ''}
                                <span className="text-slate-400">
                                  · {assignedCard.rarity} · {assignedCard.subtype}
                                </span>
                              </div>
                            )}

                            {/* Side-by-side Existing Artwork Comparison on Conflict */}
                            {job.conflictExistingUrl && (
                              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-400/35 bg-amber-950/35 p-2.5 text-[11px]">
                                <img
                                  src={job.conflictExistingUrl}
                                  alt="Existing artwork"
                                  className="h-16 w-12 shrink-0 rounded border border-white/20 bg-black/50 object-contain"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1 font-bold text-amber-200">
                                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                      Existing{' '}
                                      {job.conflictExistingSource === 'builtin_asset'
                                        ? 'Official Bundled Scan'
                                        : job.conflictExistingSource === 'shared_published'
                                          ? 'Published Global Shared Artwork'
                                          : job.conflictExistingSource === 'shared_draft'
                                            ? 'Shared Server Draft Artwork'
                                            : 'Local-Only Custom Artwork'}
                                    </span>
                                  </div>
                                  <div className="truncate text-slate-300">
                                    {job.conflictExistingFileName ?? job.conflictExistingUrl}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Suggested Candidates */}
                            {!isReadOnly && job.candidates.length > 0 && job.status !== 'matched_ready' && (
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                                  Suggested Matches — Tap to Assign
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {job.candidates.slice(0, 6).map((cand) => {
                                    const candCard = cardDB.getCardById(cand.cardId);
                                    if (!candCard) return null;
                                    return (
                                      <button
                                        key={cand.cardId}
                                        type="button"
                                        onClick={() => void handleReassignCard(job.jobId, candCard)}
                                        className="min-h-[34px] rounded-lg border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-left text-[11px] text-sky-100 hover:bg-sky-500/25"
                                      >
                                        <span className="font-mono-num font-bold text-amber-300">
                                          {cand.cardNumber}
                                        </span>{' '}
                                        · {cand.cardName} ({cand.rarity})
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Manual Search & Reassign + Row Actions */}
                            {!isReadOnly && (
                              <div className="space-y-2 pt-1">
                                <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                                  <input
                                    type="text"
                                    value={manualSearchByJob[job.jobId] ?? ''}
                                    onChange={(e) =>
                                      setManualSearchByJob((prev) => ({
                                        ...prev,
                                        [job.jobId]: e.target.value,
                                      }))
                                    }
                                    placeholder="Change card: type # or name..."
                                    className="min-h-[40px] rounded-lg border border-white/15 bg-slate-900 px-2.5 text-[11px] text-white"
                                  />
                                  <select
                                    value={chosenId}
                                    onChange={(e) =>
                                      setSelectedCardByJob((prev) => ({
                                        ...prev,
                                        [job.jobId]: e.target.value,
                                      }))
                                    }
                                    className="min-h-[40px] rounded-lg border border-white/15 bg-slate-900 px-2.5 text-[11px] text-white"
                                  >
                                    {searchMatches.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.cardNumber} — {c.name} ({c.setCode}, {c.rarity})
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={!chosenCard}
                                    onClick={() =>
                                      chosenCard && void handleReassignCard(job.jobId, chosenCard)
                                    }
                                    className="min-h-[40px] rounded-lg border border-sky-400/45 bg-sky-500/20 px-3 text-[11px] font-bold text-sky-100 hover:bg-sky-500/30 disabled:opacity-40"
                                  >
                                    Assign Card
                                  </button>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                  {job.status === 'conflict' && job.assignedCardId && (
                                    <button
                                      type="button"
                                      onClick={() => void handleApproveOne(job.jobId, true)}
                                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                                    >
                                      <AlertTriangle className="h-3.5 w-3.5" />
                                      <span>Confirm Replace Artwork</span>
                                    </button>
                                  )}
                                  {job.status === 'matched_ready' && job.assignedCardId && (
                                    <button
                                      type="button"
                                      onClick={() => void handleApproveOne(job.jobId, false)}
                                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>Approve Match</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleDecision(job.jobId, 'skipped')}
                                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                                  >
                                    <SkipForward className="h-3.5 w-3.5" />
                                    <span>Skip</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDecision(job.jobId, 'rejected')}
                                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination */}
              {totalReviewPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={safeReviewPage <= 1}
                    onClick={() => setReviewPage((p) => Math.max(1, p - 1))}
                    className="flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Prev</span>
                  </button>
                  <span className="font-mono-num text-xs text-slate-300">
                    Page {safeReviewPage} / {totalReviewPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeReviewPage >= totalReviewPages}
                    onClick={() => setReviewPage((p) => Math.min(totalReviewPages, p + 1))}
                    className="flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SINGLE CARD DIRECT UPLOAD */}
          {activeTab === 'single' && (
            <div className="space-y-4 rounded-xl border border-white/15 bg-white/5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ImagePlus className="h-4 w-4 text-amber-400" />
                <span>Single Card Direct Assignment</span>
              </div>
              <div>
                <label className="block text-xs text-slate-300">
                  Target Card Number or Card ID (e.g. <code className="text-amber-200">SD01-RR06</code> or{' '}
                  <code className="text-amber-200">BP01::※BP01-CR01</code>)
                </label>
                <input
                  type="text"
                  value={targetQuery}
                  onChange={(e) => setTargetQuery(e.target.value)}
                  placeholder="e.g. BP01-C01 or ※SD01-RR06"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-white/15 bg-slate-950 px-3 font-mono-num text-xs text-white"
                />
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-950/75 p-3 text-xs">
                {singleTargetCard ? (
                  <div className="space-y-1">
                    <div className="text-emerald-200">
                      Matched: <strong>{singleTargetCard.name}</strong> ({singleTargetCard.cardNumber} ·{' '}
                      {singleTargetCard.rarity} · Set {singleTargetCard.setCode})
                    </div>
                    {(() => {
                      const ex = resolveCardArtwork(singleTargetCard, effectiveImages);
                      return ex ? (
                        <div className="text-[11px] text-amber-300">
                          Existing artwork active: {ex.fileName} (
                          {ex.source === 'shared_published'
                            ? `Published Globally v${ex.publishedVersion ?? ''}`
                            : ex.source === 'shared_draft'
                              ? 'Uploaded to Shared Storage (Draft)'
                              : ex.source === 'builtin_asset'
                                ? 'Official Bundled Scan'
                                : 'Local Only — Not Shared'}
                          ) — uploading a new scan here will replace it in Shared Storage (Draft).
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400">Currently missing card artwork.</div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="text-rose-300">No exact card record found matching "{targetQuery}".</div>
                )}
              </div>
              <button
                type="button"
                disabled={!singleTargetCard || isBusy || !authStatus?.authenticated}
                onClick={() => singleFileInputRef.current?.click()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45 sm:w-auto"
              >
                <Upload className="h-4 w-4" />
                <span>Upload to Shared Storage for {singleTargetCard?.cardNumber ?? 'Target'}</span>
              </button>
              <input
                ref={singleFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleSingleUpload(e)}
                className="hidden"
              />
            </div>
          )}

          {/* TAB 4: ARTWORK LIBRARY & QUOTA DIAGNOSTICS */}
          {activeTab === 'library' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setLibrarySubTab('custom')}
                    className={`min-h-[36px] rounded-lg px-3 font-semibold ${
                      librarySubTab === 'custom'
                        ? 'bg-sky-500 text-slate-950'
                        : 'border border-white/15 bg-slate-900 text-slate-300'
                    }`}
                  >
                    User Imported ({customList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibrarySubTab('official')}
                    className={`min-h-[36px] rounded-lg px-3 font-semibold ${
                      librarySubTab === 'official'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'border border-white/15 bg-slate-900 text-slate-300'
                    }`}
                  >
                    Official Bundled Scans ({officialEntries.length})
                  </button>
                </div>

                {storageInfo && (
                  <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-slate-300">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>
                      {storageInfo.backend.toUpperCase()} · {storageInfo.storedBlobCount} Committed ({formatBytes(storageInfo.totalBytes)}) · {storageInfo.queuedBlobCount} Queued
                      {storageInfo.quotaAvailableBytes
                        ? ` · Quota Used: ${formatBytes(storageInfo.quotaUsageBytes ?? 0)} / ${formatBytes(storageInfo.quotaAvailableBytes)}`
                        : ''}
                    </span>
                  </div>
                )}
              </div>

              {librarySubTab === 'official' ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                  {officialEntries.map((entry) => {
                    const card = cardDB.getCardById(entry.cardId);
                    return (
                      <div key={entry.cardId} className="flex flex-col rounded-lg border border-emerald-400/25 bg-slate-900 p-2">
                        <div className="flex h-36 items-center justify-center rounded bg-black/40 p-1">
                          <img
                            src={entry.imageUrl}
                            alt={card?.name ?? entry.cardNumber}
                            loading="lazy"
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="mt-1.5 truncate text-[11px] font-bold text-white">
                          {card?.name ?? entry.cardNumber}
                        </div>
                        <div className="flex items-center justify-between font-mono-num text-[10px] text-emerald-300">
                          <span>{entry.cardNumber}</span>
                          <span>{entry.orientation === 'landscape' ? 'Story 7:5' : '5:7'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : customList.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-6 text-center text-xs text-slate-300">
                  No developer-imported overrides stored yet; all {officialEntries.length} official bundled scans are active.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {customList.map(({ key, item }) => {
                    const card =
                      (item.cardId ? cardDB.getCardById(item.cardId) : undefined) ??
                      cardDB.findFirstByCardNumber(item.cardNumber);
                    const isPublished = item.source === 'shared_published';
                    const isDraft = item.source === 'shared_draft';
                    return (
                      <div key={key} className="flex flex-col rounded-lg border border-white/10 bg-slate-900 p-2">
                        <div className="relative flex h-32 items-center justify-center rounded bg-black/40 p-1">
                          <img
                            src={item.thumbDataUrl ?? item.dataUrl}
                            alt={card?.name ?? item.cardNumber}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain"
                          />
                          <span
                            className={`absolute left-1 top-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                              isPublished
                                ? 'bg-emerald-500/90 text-slate-950'
                                : isDraft
                                  ? 'bg-amber-400/90 text-slate-950'
                                  : 'bg-orange-500/90 text-slate-950'
                            }`}
                          >
                            {isPublished ? (
                              <>
                                <Globe className="h-2.5 w-2.5" />
                                <span>GLOBAL v{item.publishedVersion ?? ''}</span>
                              </>
                            ) : isDraft ? (
                              <>
                                <Cloud className="h-2.5 w-2.5" />
                                <span>SHARED DRAFT</span>
                              </>
                            ) : (
                              <>
                                <HardDrive className="h-2.5 w-2.5" />
                                <span>LOCAL ONLY</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1 text-xs">
                          <div className="min-w-0">
                            <div className="truncate font-mono-num text-[11px] font-bold text-white">
                              {item.cardNumber}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">
                              {card?.name ?? item.fileName}
                              {item.optimizedByteSize ? ` · ${formatBytes(item.optimizedByteSize)}` : ''}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {!isPublished && !isDraft && (
                              <button
                                type="button"
                                onClick={() => toggleVerified(key)}
                                title={item.verified ? 'Verified' : 'Mark Verified'}
                                className={`rounded p-1.5 ${item.verified ? 'text-emerald-400' : 'text-slate-400 hover:text-white'}`}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void removeImage(key)}
                              title="Remove custom scan"
                              className="rounded p-1.5 text-rose-400 hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: MISSING ARTWORK */}
          {activeTab === 'missing' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={missingSearch}
                    onChange={(e) => setMissingSearch(e.target.value)}
                    placeholder="Filter missing cards by name or card number..."
                    className="min-h-[40px] w-full rounded-lg border border-white/15 bg-slate-950 pl-8 pr-3 text-xs text-white"
                  />
                </div>
                <select
                  value={missingSetFilter}
                  onChange={(e) => setMissingSetFilter(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-white/15 bg-slate-950 px-3 text-xs text-white"
                >
                  <option value="ALL">All Sets ({missingCards.length} missing)</option>
                  {['SD01', 'BP01', 'BP02', 'BP03', 'BP04', 'PR', 'TK'].map((sc) => {
                    const cnt = missingCards.filter((c) => c.setCode === sc).length;
                    return (
                      <option key={sc} value={sc}>
                        {sc} ({cnt} missing)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="max-h-80 divide-y divide-white/10 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/80 text-xs">
                {filteredMissing.slice(0, 150).map((card) => (
                  <div key={card.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-mono-num font-bold text-amber-300">{card.cardNumber}</span>{' '}
                      <span className="font-semibold text-white">{card.name}</span>{' '}
                      <span className="text-[11px] text-slate-400">
                        · {card.setCode} · {card.rarity} · {card.subtype}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetQuery(card.id);
                        setActiveTab('single');
                      }}
                      className="min-h-[34px] shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      Upload Scan
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: IMPORT HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <History className="h-4 w-4 text-amber-300" />
                  <span>Committed Batch History ({historyEntries.length})</span>
                </div>
                {historyEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await adapter.clearHistory();
                      setHistoryEntries([]);
                    }}
                    className="min-h-[34px] rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                  >
                    Clear History
                  </button>
                )}
              </div>

              {historyEntries.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                  No bulk import sessions recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {historyEntries.map((entry) => (
                    <div
                      key={entry.batchId}
                      className="rounded-xl border border-white/10 bg-slate-950/80 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-num font-bold text-white">{entry.batchId}</div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(entry.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
                          <span className="text-emerald-300">
                            Imported: {entry.summary.successfullyImported}
                          </span>
                          <span className="text-amber-300">
                            Conflicts: {entry.summary.alreadyImportedOrConflicts}
                          </span>
                          <span className="text-rose-300">
                            Failed/Unmatched: {entry.summary.failedCount + entry.summary.unmatchedCount}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
