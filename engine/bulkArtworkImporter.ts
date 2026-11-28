import {
  OFFICIAL_CARD_ARTWORK_MANIFEST,
  resolveCardArtwork,
} from '../data/cards/cardArtworkManifest.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import {
  clearImportBatchHistory,
  computeBlobSha256,
  deleteCardArtworkFromStorage,
  deleteImportJobRecords,
  deleteImportSessionAndJobs,
  listImportBatchHistory,
  loadImportJobsForSession,
  loadLatestImportSessionRecord,
  putCardArtworkBlob,
  saveBatchImportRecord,
  saveImportJobsBatch,
  saveImportSessionRecord,
} from '../storage/cardArtworkStorage.ts';
import { getInMemoryDevToken, uploadDevSharedCardArtwork } from '../dev/devApiClient.ts';
import type {
  BulkCandidateSummary,
  BulkImportHistoryEntry,
  BulkImportLiveStats,
  BulkImportSessionRecord,
  BulkQueueJobRecord,
} from '../types/artworkImporter.ts';
import type { CmsDeveloperStateResponse } from '../types/devCentre.ts';
import type { CardImageOverride, KayouCard } from '../types/card.ts';
import {
  getCardsMissingArtwork,
  matchFilenameToDatabase,
  type CardMatchCandidate,
} from './artworkMatchingEngine.ts';
import {
  optimizeArtworkForGameplay,
  probeImageDimensions,
  type ArtworkDimensionProbe,
  type OptimizedArtworkResult,
} from './artworkOptimizer.ts';

export interface BulkImporterControlSignal {
  paused: boolean;
  cancelled: boolean;
}

export interface BulkArtworkPersistenceAdapter {
  computeHash(blob: Blob): Promise<string>;
  probeDimensions(
    blob: Blob,
    fallbackOrientation?: 'portrait' | 'landscape'
  ): Promise<ArtworkDimensionProbe | null>;
  optimizeForGameplay(
    blob: Blob,
    options: { optimizeImages: boolean; preserveOriginals: boolean },
    fallbackOrientation?: 'portrait' | 'landscape'
  ): Promise<OptimizedArtworkResult>;
  putArtwork(
    card: KayouCard,
    optimized: OptimizedArtworkResult,
    meta: {
      fileName: string;
      contentHash: string;
      matchMethod: CardImageOverride['matchMethod'];
      matchConfidence: CardImageOverride['matchConfidence'];
      verified: boolean;
      updatedAt: number;
      allowReplace?: boolean;
    }
  ): Promise<CardImageOverride>;
  saveSession(session: BulkImportSessionRecord): Promise<void>;
  loadLatestSession(): Promise<BulkImportSessionRecord | null>;
  deleteSessionAndJobs(sessionId: string): Promise<void>;
  saveJobs(jobs: BulkQueueJobRecord[]): Promise<void>;
  loadJobsForSession(sessionId: string): Promise<BulkQueueJobRecord[]>;
  deleteJobs(jobIds: string[]): Promise<void>;
  saveHistoryEntry(entry: BulkImportHistoryEntry): Promise<void>;
  listHistory(limit?: number): Promise<BulkImportHistoryEntry[]>;
  clearHistory(): Promise<void>;
}

export function createIndexedDbArtworkAdapter(): BulkArtworkPersistenceAdapter {
  return {
    computeHash: (blob) => computeBlobSha256(blob),
    probeDimensions: (blob, fallbackOrientation) => probeImageDimensions(blob, fallbackOrientation),
    optimizeForGameplay: (blob, opts, fallbackOrientation) =>
      optimizeArtworkForGameplay(blob, opts, fallbackOrientation),
    putArtwork: async (card, optimized, meta) =>
      putCardArtworkBlob(card.id, optimized.displayBlob, {
        cardId: card.id,
        cardNumber: card.cardNumber,
        setCode: card.setCode,
        fileName: meta.fileName,
        thumbBlob: optimized.thumbBlob,
        originalBlob: optimized.originalBlob,
        mimeType: optimized.displayBlob.type || 'image/jpeg',
        optimizedByteSize: optimized.optimizedByteSize,
        originalByteSize: optimized.originalByteSize,
        width: optimized.width,
        height: optimized.height,
        originalWidth: optimized.originalWidth,
        originalHeight: optimized.originalHeight,
        orientation: optimized.orientation,
        matchMethod: meta.matchMethod,
        matchConfidence: meta.matchConfidence,
        verified: meta.verified,
        updatedAt: meta.updatedAt,
        contentHash: meta.contentHash,
      }),
    saveSession: saveImportSessionRecord,
    loadLatestSession: loadLatestImportSessionRecord,
    deleteSessionAndJobs: deleteImportSessionAndJobs,
    saveJobs: saveImportJobsBatch,
    loadJobsForSession: loadImportJobsForSession,
    deleteJobs: deleteImportJobRecords,
    saveHistoryEntry: (entry) => saveBatchImportRecord(entry),
    listHistory: listImportBatchHistory,
    clearHistory: clearImportBatchHistory,
  };
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed encoding image blob for upload.'));
      };
      reader.onerror = () => reject(new Error('Failed reading image blob for upload.'));
      reader.readAsDataURL(blob);
    });
  }
  const ab = await blob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(ab).toString('base64');
  return `data:${blob.type || 'image/jpeg'};base64,${b64}`;
}

/**
 * Production Developer Mode adapter:
 * - Uses IndexedDB ONLY for temporary resumable staging queue & batch history.
 * - Uploads every approved card image binary directly to permanent shared server storage (`/api/dev/card-artwork/upload`).
 * - NEVER silently falls back to local IndexedDB and NEVER marks an item uploaded if the server rejects it.
 */
export function createSharedServerArtworkAdapter(options?: {
  onServerStateUpdated?: (state: CmsDeveloperStateResponse) => void;
}): BulkArtworkPersistenceAdapter {
  const base = createIndexedDbArtworkAdapter();
  return {
    ...base,
    putArtwork: async (card, optimized, meta) => {
      const dataUrl = await blobToDataUrl(optimized.displayBlob);
      const res = await uploadDevSharedCardArtwork({
        cardId: card.id,
        fileName: meta.fileName,
        dataUrl,
        width: optimized.width,
        height: optimized.height,
        orientation: optimized.orientation,
        matchMethod: meta.matchMethod,
        matchConfidence: meta.matchConfidence,
        verified: meta.verified,
        allowReplace: Boolean(meta.allowReplace),
      });

      if (!res.ok) {
        throw new Error(res.error || 'Failed to upload card artwork to permanent shared storage.');
      }

      options?.onServerStateUpdated?.(res.data.state);

      // Clean up any stale local-only IndexedDB copy for this card so shared storage is the single source of truth
      void deleteCardArtworkFromStorage(card.id);

      const entry = res.data.entry;
      const devToken = getInMemoryDevToken();
      const previewUrl =
        devToken && entry.draftUrl
          ? `${entry.draftUrl}${entry.draftUrl.includes('?') ? '&' : '?'}devToken=${encodeURIComponent(devToken)}`
          : entry.publicUrl;

      return {
        cardId: entry.cardId,
        cardNumber: entry.cardNumber,
        setCode: entry.setCode,
        dataUrl: previewUrl,
        thumbDataUrl: previewUrl,
        fileName: entry.fileName,
        mimeType: entry.mimeType,
        byteSize: entry.byteSize,
        optimizedByteSize: entry.byteSize,
        originalByteSize: optimized.originalByteSize,
        width: entry.width ?? optimized.width,
        height: entry.height ?? optimized.height,
        orientation: entry.orientation,
        matchMethod: entry.matchMethod,
        matchConfidence: entry.matchConfidence,
        verified: entry.verified,
        updatedAt: entry.updatedAt,
        contentHash: entry.contentHash,
        assetId: entry.assetId,
        publicUrl: entry.publicUrl,
        draftUrl: entry.draftUrl,
        syncStatus: 'shared_draft',
        source: 'shared_draft',
      };
    },
  };
}

export async function retryFailedJobs(
  jobs: BulkQueueJobRecord[],
  adapter: BulkArtworkPersistenceAdapter
): Promise<{ jobs: BulkQueueJobRecord[]; retriedCount: number }> {
  const updatedBatch: BulkQueueJobRecord[] = [];
  const next = jobs.map((job) => {
    if (job.status === 'failed' && job.assignedCardId) {
      const reset: BulkQueueJobRecord = {
        ...job,
        status: 'approved',
        errorMessage: undefined,
        storageSyncState: undefined,
        updatedAt: Date.now(),
      };
      updatedBatch.push(reset);
      return reset;
    }
    return job;
  });
  if (updatedBatch.length > 0) {
    await adapter.saveJobs(updatedBatch);
  }
  return { jobs: next, retriedCount: updatedBatch.length };
}

export function isSupportedImageFile(name: string, mimeType = ''): boolean {
  if (mimeType && mimeType.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(name);
}

function toCandidateSummary(cand: CardMatchCandidate): BulkCandidateSummary {
  return {
    cardId: cand.card.id,
    cardNumber: cand.card.cardNumber,
    cardName: cand.card.name,
    setCode: cand.card.setCode,
    rarity: cand.card.rarity,
    harmonyCost: cand.card.harmonyCost,
    priority: cand.priority,
    method: cand.method,
    confidence: cand.confidence,
    reason: cand.reason,
  };
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function computeBulkLiveStats(
  jobs: BulkQueueJobRecord[],
  session?: BulkImportSessionRecord | null
): BulkImportLiveStats {
  let successfullyMatched = 0;
  let successfullyImported = 0;
  let alreadyImported = 0;
  let unmatched = 0;
  let awaitingReview = 0;
  let conflicts = 0;
  let failed = 0;
  let skippedOrRejected = 0;
  let approvedReadyToImport = 0;
  let duplicates = 0;

  for (const job of jobs) {
    if (job.assignedCardId) successfullyMatched++;

    switch (job.status) {
      case 'imported':
        successfullyImported++;
        break;
      case 'conflict':
        conflicts++;
        alreadyImported++;
        awaitingReview++;
        break;
      case 'needs_review':
        awaitingReview++;
        break;
      case 'unmatched':
        unmatched++;
        awaitingReview++;
        break;
      case 'duplicate':
        duplicates++;
        break;
      case 'matched_ready':
      case 'approved':
        approvedReadyToImport++;
        break;
      case 'importing':
        approvedReadyToImport++;
        break;
      case 'skipped':
      case 'rejected':
        skippedOrRejected++;
        break;
      case 'failed':
        failed++;
        break;
    }
  }

  return {
    totalSelected: session ? Math.max(session.totalSelected, jobs.length) : jobs.length,
    filesProcessed: jobs.length,
    successfullyMatched,
    successfullyImported,
    alreadyImported,
    unmatched,
    awaitingReview,
    conflicts,
    failed,
    skippedOrRejected,
    approvedReadyToImport,
    duplicates,
  };
}

export interface StagedFileInput {
  name: string;
  type: string;
  size: number;
  blob: Blob;
}

export interface StageFilesOptions {
  chunkSize?: number;
  optimizeImages?: boolean;
  preserveOriginals?: boolean;
  existingSession?: BulkImportSessionRecord | null;
  existingJobs?: BulkQueueJobRecord[];
  allCards?: KayouCard[];
  signal?: BulkImporterControlSignal;
  onProgress?: (session: BulkImportSessionRecord, jobs: BulkQueueJobRecord[], logMsg?: string) => void;
}

/**
 * Stage an arbitrary batch of files into IndexedDB in memory-safe chunks.
 * Runs deterministic matching, SHA-256 duplicate checks, and existing-artwork conflict detection
 * BEFORE committing any card artwork to the player's catalog.
 */
export async function stageFilesIntoSession(
  files: StagedFileInput[],
  customImages: Record<string, CardImageOverride>,
  adapter: BulkArtworkPersistenceAdapter,
  options: StageFilesOptions = {}
): Promise<{
  session: BulkImportSessionRecord;
  jobs: BulkQueueJobRecord[];
  warnings: string[];
}> {
  const allCards = options.allCards ?? cardDB.getAllCards();
  const chunkSize = Math.max(1, options.chunkSize ?? 10);
  const now = Date.now();
  const warnings: string[] = [];

  const session: BulkImportSessionRecord = options.existingSession
    ? {
        ...options.existingSession,
        totalSelected: (options.existingSession.totalSelected || 0) + files.length,
        status: 'staging',
        optimizeImages: options.optimizeImages ?? options.existingSession.optimizeImages,
        preserveOriginals: options.preserveOriginals ?? options.existingSession.preserveOriginals,
        chunkSize,
        updatedAt: now,
        lastMessage: `Staging ${files.length} image(s) for review...`,
      }
    : {
        sessionId: `bulk-${now}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: now,
        updatedAt: now,
        status: 'staging',
        chunkSize,
        optimizeImages: options.optimizeImages ?? true,
        preserveOriginals: options.preserveOriginals ?? false,
        totalSelected: files.length,
        stagedCount: 0,
        lastMessage: `Staging ${files.length} image(s) for review...`,
      };

  const jobs: BulkQueueJobRecord[] = [...(options.existingJobs ?? [])];
  const seenHashesInQueue = new Map<string, string>();
  const seenNamesInQueue = new Set<string>();
  const seenCardTargetsInQueue = new Map<string, string>();

  // Pre-seed lookup maps from already-committed artwork & existing queue items
  const existingStoredHashes = new Map<string, string>();
  for (const [key, item] of Object.entries(customImages)) {
    if (item.contentHash) {
      existingStoredHashes.set(item.contentHash, `${item.cardNumber} (${key})`);
    }
  }
  for (const existingJob of jobs) {
    seenHashesInQueue.set(existingJob.contentHash, existingJob.fileName);
    seenNamesInQueue.add(existingJob.fileName.toLowerCase());
    if (
      existingJob.assignedCardId &&
      existingJob.status !== 'skipped' &&
      existingJob.status !== 'rejected' &&
      existingJob.status !== 'duplicate'
    ) {
      seenCardTargetsInQueue.set(existingJob.assignedCardId, existingJob.fileName);
    }
  }

  await adapter.saveSession(session);

  let orderCursor = jobs.reduce((max, j) => Math.max(max, j.orderIndex + 1), 0);
  let pendingPersistChunk: BulkQueueJobRecord[] = [];

  for (let i = 0; i < files.length; i++) {
    if (options.signal?.cancelled) {
      session.status = 'cancelled';
      session.lastMessage = 'Staging cancelled by developer.';
      break;
    }
    if (options.signal?.paused) {
      session.status = 'paused';
      session.lastMessage = `Staging paused after ${session.stagedCount} / ${session.totalSelected} files.`;
      break;
    }

    const file = files[i];
    const jobId = `job-${session.sessionId}-${orderCursor}`;
    orderCursor++;

    try {
      const [contentHash, dims] = await Promise.all([
        adapter.computeHash(file.blob),
        adapter.probeDimensions(file.blob, 'portrait'),
      ]);

      const evaluation = matchFilenameToDatabase(file.name, allCards);
      const primaryCand = evaluation.candidates[0];
      const candidates = evaluation.candidates.map(toCandidateSummary);

      const lowerName = file.name.toLowerCase();
      const dupHashInQueue = seenHashesInQueue.get(contentHash);
      const dupHashInDb = existingStoredHashes.get(contentHash);
      const dupNameInQueue = seenNamesInQueue.has(lowerName);

      let initialEvaluation: BulkQueueJobRecord['initialEvaluation'] = 'unmatched';
      let status: BulkQueueJobRecord['status'] = 'unmatched';
      let assignedCard: KayouCard | null = evaluation.matchedCard;
      let matchReason = evaluation.reason;
      let conflictExistingUrl: string | undefined;
      let conflictExistingFileName: string | undefined;
      let conflictExistingSource: BulkQueueJobRecord['conflictExistingSource'];

      if (dupHashInQueue || dupHashInDb) {
        initialEvaluation = 'duplicate';
        status = 'duplicate';
        assignedCard = evaluation.matchedCard;
        matchReason = dupHashInQueue
          ? `Duplicate binary image (SHA-256 matches queued file "${dupHashInQueue}").`
          : `Duplicate binary image (already committed for ${dupHashInDb}).`;
        warnings.push(`${file.name}: ${matchReason}`);
      } else if (dupNameInQueue) {
        initialEvaluation = 'duplicate';
        status = 'needs_review';
        assignedCard = evaluation.matchedCard;
        matchReason = `Duplicate filename "${file.name}" detected in queue with different content hash — review manually.`;
        warnings.push(`${file.name}: ${matchReason}`);
      } else if (evaluation.status === 'matched' && evaluation.matchedCard) {
        // Guard against two different files in the same batch claiming the same card ID
        const priorCardTargetFile = seenCardTargetsInQueue.get(evaluation.matchedCard.id);
        const existingArt = resolveCardArtwork(evaluation.matchedCard, customImages, undefined, {
          includeGithubFallback: false,
        });

        if (existingArt) {
          initialEvaluation = 'conflict';
          status = 'conflict';
          conflictExistingUrl = existingArt.url;
          conflictExistingFileName = existingArt.fileName;
          conflictExistingSource = existingArt.source;
          matchReason =
            existingArt.source === 'builtin_asset'
              ? `Matched ${evaluation.matchedCard.cardNumber}, which already has an official bundled scan (${existingArt.fileName}). Confirm replacement to overwrite.`
              : `Matched ${evaluation.matchedCard.cardNumber}, which already has imported artwork (${existingArt.fileName}). Confirm replacement to overwrite.`;
          warnings.push(`${file.name}: Conflict on ${evaluation.matchedCard.cardNumber} (${existingArt.fileName}).`);
        } else if (priorCardTargetFile) {
          initialEvaluation = 'uncertain';
          status = 'needs_review';
          matchReason = `Another queued image ("${priorCardTargetFile}") already targets ${evaluation.matchedCard.cardNumber} (${evaluation.matchedCard.name}). Resolve manually.`;
          warnings.push(`${file.name}: ${matchReason}`);
        } else {
          initialEvaluation = 'matched';
          status = 'matched_ready';
          seenCardTargetsInQueue.set(evaluation.matchedCard.id, file.name);
        }
      } else if (evaluation.status === 'uncertain') {
        initialEvaluation = 'uncertain';
        status = 'needs_review';
        assignedCard = null;
        warnings.push(`${file.name}: ${evaluation.reason}`);
      } else {
        initialEvaluation = 'unmatched';
        status = 'unmatched';
        assignedCard = null;
        warnings.push(`${file.name}: ${evaluation.reason}`);
      }

      seenHashesInQueue.set(contentHash, file.name);
      seenNamesInQueue.add(lowerName);

      const job: BulkQueueJobRecord = {
        jobId,
        sessionId: session.sessionId,
        orderIndex: orderCursor - 1,
        fileName: file.name,
        mimeType: file.type || file.blob.type || 'image/jpeg',
        sourceBlob: file.blob,
        sourceByteSize: file.size || file.blob.size,
        contentHash,
        width: dims?.width,
        height: dims?.height,
        orientation: dims?.orientation ?? (assignedCard?.artworkOrientation ?? 'portrait'),
        initialEvaluation,
        status,
        proposedCardId: evaluation.matchedCard?.id ?? null,
        assignedCardId: assignedCard?.id ?? null,
        assignedCardNumber: assignedCard?.cardNumber ?? null,
        assignedCardName: assignedCard?.name ?? null,
        assignedSetCode: assignedCard?.setCode ?? null,
        candidates,
        matchPriority: primaryCand?.priority,
        matchMethod: primaryCand?.method,
        matchConfidence: primaryCand?.confidence,
        matchReason,
        conflictExistingUrl,
        conflictExistingFileName,
        conflictExistingSource,
        explicitReplaceApproved: false,
        updatedAt: Date.now(),
      };

      jobs.push(job);
      pendingPersistChunk.push(job);
      session.stagedCount = jobs.length;
      session.updatedAt = Date.now();
      session.lastMessage = `Staged ${i + 1} / ${files.length}: ${file.name}`;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed reading image file.';
      const failedJob: BulkQueueJobRecord = {
        jobId,
        sessionId: session.sessionId,
        orderIndex: orderCursor - 1,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        sourceBlob: file.blob,
        sourceByteSize: file.size || file.blob.size,
        contentHash: `err-${orderCursor}-${Date.now()}`,
        initialEvaluation: 'unmatched',
        status: 'failed',
        proposedCardId: null,
        assignedCardId: null,
        assignedCardNumber: null,
        assignedCardName: null,
        assignedSetCode: null,
        candidates: [],
        matchReason: errMsg,
        errorMessage: errMsg,
        updatedAt: Date.now(),
      };
      jobs.push(failedJob);
      pendingPersistChunk.push(failedJob);
      warnings.push(`${file.name}: ${errMsg}`);
    }

    if (pendingPersistChunk.length >= chunkSize || i === files.length - 1) {
      await adapter.saveJobs(pendingPersistChunk);
      await adapter.saveSession({ ...session });
      pendingPersistChunk = [];
      options.onProgress?.({ ...session }, [...jobs], warnings[warnings.length - 1]);
      await yieldToUi();
    }
  }

  if (pendingPersistChunk.length > 0) {
    await adapter.saveJobs(pendingPersistChunk);
  }

  if (session.status === 'staging') {
    session.status = 'ready_for_review';
    const stats = computeBulkLiveStats(jobs, session);
    const reviewOnlyCount = Math.max(0, stats.awaitingReview - stats.conflicts - stats.unmatched);
    session.lastMessage = `Staged ${jobs.length} file(s): ${stats.approvedReadyToImport} ready, ${stats.conflicts} conflicts, ${reviewOnlyCount} review, ${stats.unmatched} unmatched, ${stats.duplicates} duplicates.`;
  }
  session.updatedAt = Date.now();
  await adapter.saveSession({ ...session });
  options.onProgress?.({ ...session }, [...jobs]);

  return { session, jobs, warnings };
}

export async function approveJobForImport(
  jobs: BulkQueueJobRecord[],
  jobId: string,
  allowReplaceConflict: boolean,
  adapter: BulkArtworkPersistenceAdapter
): Promise<BulkQueueJobRecord[]> {
  let changed: BulkQueueJobRecord | null = null;
  const next = jobs.map((job) => {
    if (job.jobId !== jobId) return job;
    if (!job.assignedCardId) return job;
    if (job.status === 'conflict' && !allowReplaceConflict) return job;
    if (job.status === 'imported') return job;

    changed = {
      ...job,
      status: 'approved',
      explicitReplaceApproved: allowReplaceConflict ? true : job.explicitReplaceApproved,
      errorMessage: undefined,
      updatedAt: Date.now(),
    };
    return changed;
  });

  if (changed) {
    await adapter.saveJobs([changed]);
  }
  return next;
}

export async function approveAllHighConfidenceJobs(
  jobs: BulkQueueJobRecord[],
  adapter: BulkArtworkPersistenceAdapter
): Promise<{ jobs: BulkQueueJobRecord[]; approvedCount: number }> {
  const updatedBatch: BulkQueueJobRecord[] = [];
  const next = jobs.map((job) => {
    if (job.status === 'matched_ready' && job.assignedCardId) {
      const updated: BulkQueueJobRecord = {
        ...job,
        status: 'approved',
        updatedAt: Date.now(),
      };
      updatedBatch.push(updated);
      return updated;
    }
    return job;
  });

  if (updatedBatch.length > 0) {
    await adapter.saveJobs(updatedBatch);
  }
  return { jobs: next, approvedCount: updatedBatch.length };
}

export async function updateJobDecision(
  jobs: BulkQueueJobRecord[],
  jobId: string,
  decision: 'skipped' | 'rejected',
  adapter: BulkArtworkPersistenceAdapter
): Promise<BulkQueueJobRecord[]> {
  let changed: BulkQueueJobRecord | null = null;
  const next = jobs.map((job) => {
    if (job.jobId !== jobId || job.status === 'imported') return job;
    changed = {
      ...job,
      status: decision,
      updatedAt: Date.now(),
    };
    return changed;
  });
  if (changed) {
    await adapter.saveJobs([changed]);
  }
  return next;
}

export async function reassignJobToCard(
  jobs: BulkQueueJobRecord[],
  jobId: string,
  targetCard: KayouCard,
  customImages: Record<string, CardImageOverride>,
  adapter: BulkArtworkPersistenceAdapter,
  autoApproveIfNoConflict = true
): Promise<BulkQueueJobRecord[]> {
  let changed: BulkQueueJobRecord | null = null;
  const existingArt = resolveCardArtwork(targetCard, customImages, undefined, {
    includeGithubFallback: false,
  });

  const next = jobs.map((job) => {
    if (job.jobId !== jobId || job.status === 'imported') return job;

    if (existingArt) {
      changed = {
        ...job,
        assignedCardId: targetCard.id,
        assignedCardNumber: targetCard.cardNumber,
        assignedCardName: targetCard.name,
        assignedSetCode: targetCard.setCode,
        matchMethod: 'MANUAL_ASSIGNMENT',
        matchConfidence: 'manual',
        status: 'conflict',
        conflictExistingUrl: existingArt.url,
        conflictExistingFileName: existingArt.fileName,
        conflictExistingSource: existingArt.source,
        explicitReplaceApproved: false,
        matchReason: `Assigned manually to ${targetCard.cardNumber} (${targetCard.name}), which already has artwork (${existingArt.fileName}). Confirm replacement to overwrite.`,
        updatedAt: Date.now(),
      };
    } else {
      changed = {
        ...job,
        assignedCardId: targetCard.id,
        assignedCardNumber: targetCard.cardNumber,
        assignedCardName: targetCard.name,
        assignedSetCode: targetCard.setCode,
        matchMethod: 'MANUAL_ASSIGNMENT',
        matchConfidence: 'verified',
        status: autoApproveIfNoConflict ? 'approved' : 'matched_ready',
        conflictExistingUrl: undefined,
        conflictExistingFileName: undefined,
        conflictExistingSource: undefined,
        explicitReplaceApproved: false,
        matchReason: `Manually verified and assigned to ${targetCard.cardNumber} · ${targetCard.name}.`,
        updatedAt: Date.now(),
      };
    }
    return changed;
  });

  if (changed) {
    await adapter.saveJobs([changed]);
  }
  return next;
}

export async function clearFinishedJobsFromSession(
  session: BulkImportSessionRecord,
  jobs: BulkQueueJobRecord[],
  adapter: BulkArtworkPersistenceAdapter
): Promise<{ session: BulkImportSessionRecord | null; jobs: BulkQueueJobRecord[] }> {
  const removableStatuses = new Set<BulkQueueJobRecord['status']>([
    'imported',
    'skipped',
    'rejected',
    'duplicate',
  ]);
  const toDelete = jobs.filter((j) => removableStatuses.has(j.status)).map((j) => j.jobId);
  const remaining = jobs.filter((j) => !removableStatuses.has(j.status));

  if (toDelete.length > 0) {
    await adapter.deleteJobs(toDelete);
  }

  if (remaining.length === 0) {
    await adapter.deleteSessionAndJobs(session.sessionId);
    return { session: null, jobs: [] };
  }

  const nextSession: BulkImportSessionRecord = {
    ...session,
    totalSelected: remaining.length,
    stagedCount: remaining.length,
    updatedAt: Date.now(),
    lastMessage: `Cleared ${toDelete.length} finished item(s); ${remaining.length} item(s) remain in queue.`,
  };
  await adapter.saveSession(nextSession);
  return { session: nextSession, jobs: remaining };
}

export interface ExecuteImportOptions {
  chunkSize?: number;
  optimizeImages?: boolean;
  preserveOriginals?: boolean;
  includeMatchedReady?: boolean;
  allCards?: KayouCard[];
  signal?: BulkImporterControlSignal;
  onItemProgress?: (
    session: BulkImportSessionRecord,
    jobs: BulkQueueJobRecord[],
    customImages: Record<string, CardImageOverride>,
    logMsg?: string
  ) => void;
}

/**
 * Commit approved (and optionally matched_ready) queued jobs to IndexedDB safely in chunks.
 * Supports true Pause / Resume / Cancel and browser-refresh checkpoint recovery:
 * - Already-'imported' jobs are skipped cleanly on resume (never double-imported).
 * - Conflicting existing artwork is NEVER overwritten unless `explicitReplaceApproved === true`.
 */
export async function executeApprovedImport(
  sessionInput: BulkImportSessionRecord,
  jobsInput: BulkQueueJobRecord[],
  customImagesInput: Record<string, CardImageOverride>,
  adapter: BulkArtworkPersistenceAdapter,
  options: ExecuteImportOptions = {}
): Promise<{
  session: BulkImportSessionRecord;
  jobs: BulkQueueJobRecord[];
  customImages: Record<string, CardImageOverride>;
  importedThisRun: number;
  failedThisRun: number;
}> {
  const allCards = options.allCards ?? cardDB.getAllCards();
  const chunkSize = Math.max(1, options.chunkSize ?? sessionInput.chunkSize ?? 10);
  const optimizeImages = options.optimizeImages ?? sessionInput.optimizeImages;
  const preserveOriginals = options.preserveOriginals ?? sessionInput.preserveOriginals;

  const session: BulkImportSessionRecord = {
    ...sessionInput,
    status: 'importing',
    chunkSize,
    optimizeImages,
    preserveOriginals,
    updatedAt: Date.now(),
    lastMessage: 'Starting artwork commit batch...',
  };
  await adapter.saveSession(session);

  const jobs = [...jobsInput];
  let customImages = { ...customImagesInput };
  let importedThisRun = 0;
  let failedThisRun = 0;
  let processedInChunk = 0;

  const isEligible = (job: BulkQueueJobRecord): boolean => {
    if (job.status === 'approved') return true;
    if (options.includeMatchedReady && job.status === 'matched_ready') return true;
    return false;
  };

  for (let idx = 0; idx < jobs.length; idx++) {
    if (options.signal?.cancelled) {
      session.status = 'cancelled';
      session.lastMessage = `Import cancelled after committing ${importedThisRun} card(s).`;
      break;
    }
    if (options.signal?.paused) {
      session.status = 'paused';
      session.lastMessage = `Import paused after committing ${importedThisRun} card(s). Resume anytime.`;
      break;
    }

    const job = jobs[idx];
    if (!isEligible(job)) continue;

    // Idempotent guard: never import a job twice or overwrite without explicit permission
    if (!job.assignedCardId) {
      const failed: BulkQueueJobRecord = {
        ...job,
        status: 'failed',
        errorMessage: 'No target card assigned.',
        updatedAt: Date.now(),
      };
      jobs[idx] = failed;
      failedThisRun++;
      await adapter.saveJobs([failed]);
      continue;
    }

    const card =
      allCards.find((c) => c.id === job.assignedCardId) ?? cardDB.getCardById(job.assignedCardId);
    if (!card) {
      const failed: BulkQueueJobRecord = {
        ...job,
        status: 'failed',
        errorMessage: `Target card ID "${job.assignedCardId}" not found in database.`,
        updatedAt: Date.now(),
      };
      jobs[idx] = failed;
      failedThisRun++;
      await adapter.saveJobs([failed]);
      continue;
    }

    const existingArt = resolveCardArtwork(card, customImages, undefined, {
      includeGithubFallback: false,
    });
    if (existingArt && !job.explicitReplaceApproved) {
      // Defensive guard: downgrade to conflict instead of overwriting silently
      const conflicted: BulkQueueJobRecord = {
        ...job,
        status: 'conflict',
        conflictExistingUrl: existingArt.url,
        conflictExistingFileName: existingArt.fileName,
        conflictExistingSource: existingArt.source,
        matchReason: `Protected existing artwork (${existingArt.fileName}) — confirm replacement manually.`,
        updatedAt: Date.now(),
      };
      jobs[idx] = conflicted;
      await adapter.saveJobs([conflicted]);
      continue;
    }

    // Re-check hash against already-committed entry for this same card (resume safety)
    const currentCustom = customImages[card.id];
    if (
      currentCustom &&
      currentCustom.contentHash &&
      currentCustom.contentHash === job.contentHash &&
      !job.explicitReplaceApproved
    ) {
      const alreadyDone: BulkQueueJobRecord = {
        ...job,
        status: 'imported',
        importedAt: currentCustom.updatedAt,
        updatedAt: Date.now(),
      };
      jobs[idx] = alreadyDone;
      await adapter.saveJobs([alreadyDone]);
      continue;
    }

    try {
      jobs[idx] = { ...job, status: 'importing', updatedAt: Date.now() };
      const optimized = await adapter.optimizeForGameplay(
        job.sourceBlob,
        { optimizeImages, preserveOriginals },
        card.artworkOrientation ?? job.orientation ?? 'portrait'
      );

      const savedOverride = await adapter.putArtwork(card, optimized, {
        fileName: job.fileName,
        contentHash: job.contentHash,
        matchMethod: job.matchMethod ?? 'EXACT_SET_AND_NUMBER',
        matchConfidence: job.matchConfidence ?? 'verified',
        verified: job.matchConfidence === 'exact' || job.matchMethod === 'MANUAL_ASSIGNMENT',
        updatedAt: Date.now(),
        allowReplace: Boolean(job.explicitReplaceApproved),
      });

      const nextMap = { ...customImages };
      if (nextMap[card.cardNumber] && nextMap[card.cardNumber].cardId === card.id) {
        delete nextMap[card.cardNumber];
      }
      nextMap[card.id] = savedOverride;
      customImages = nextMap;

      const importedJob: BulkQueueJobRecord = {
        ...job,
        status: 'imported',
        storageSyncState:
          savedOverride.syncStatus === 'published_global'
            ? 'published_global'
            : savedOverride.syncStatus === 'shared_draft'
              ? 'shared_draft'
              : 'local_only',
        sharedAssetId: savedOverride.assetId,
        width: optimized.width ?? job.width,
        height: optimized.height ?? job.height,
        orientation: optimized.orientation,
        optimizedByteSize: optimized.optimizedByteSize,
        errorMessage: undefined,
        importedAt: Date.now(),
        updatedAt: Date.now(),
      };
      jobs[idx] = importedJob;
      importedThisRun++;

      session.updatedAt = Date.now();
      session.lastMessage =
        savedOverride.source === 'shared_draft'
          ? `Uploaded ${card.cardNumber} · ${card.name} to Permanent Shared Storage (Draft — press IMPORT TO GAME to publish)`
          : `Imported ${card.cardNumber} · ${card.name} (${fileSummarySize(optimized.optimizedByteSize)})`;

      await adapter.saveJobs([importedJob]);
      await adapter.saveSession({ ...session });
      options.onItemProgress?.({ ...session }, [...jobs], customImages, session.lastMessage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed uploading image to permanent shared storage.';
      const failedJob: BulkQueueJobRecord = {
        ...job,
        status: 'failed',
        storageSyncState: 'failed',
        errorMessage: msg,
        updatedAt: Date.now(),
      };
      jobs[idx] = failedJob;
      failedThisRun++;
      await adapter.saveJobs([failedJob]);
      options.onItemProgress?.({ ...session }, [...jobs], customImages, `Failed ${job.fileName}: ${msg}`);
    }

    processedInChunk++;
    if (processedInChunk >= chunkSize) {
      processedInChunk = 0;
      await yieldToUi();
    }
  }

  if (session.status === 'importing') {
    const remainingPending = jobs.some(
      (j) =>
        j.status === 'matched_ready' ||
        j.status === 'approved' ||
        j.status === 'conflict' ||
        j.status === 'needs_review' ||
        j.status === 'unmatched'
    );
    session.status = remainingPending ? 'ready_for_review' : 'completed';
    session.lastMessage =
      importedThisRun > 0
        ? `Committed ${importedThisRun} card scan(s)${failedThisRun > 0 ? ` (${failedThisRun} failed)` : ''}.`
        : 'No pending approved items were imported.';
  }
  session.updatedAt = Date.now();
  await adapter.saveSession({ ...session });

  if (importedThisRun > 0 || failedThisRun > 0) {
    const stats = computeBulkLiveStats(jobs, session);
    const missingAfter = getCardsMissingArtwork(customImages, allCards).length;
    const historyEntry: BulkImportHistoryEntry = {
      batchId: `${session.sessionId}-${Date.now()}`,
      createdAt: Date.now(),
      summary: {
        batchId: session.sessionId,
        createdAt: Date.now(),
        filesReceived: stats.filesProcessed,
        successfullyMatched: stats.successfullyMatched,
        successfullyImported: stats.successfullyImported,
        alreadyImportedOrConflicts: stats.conflicts,
        unmatchedCount: stats.unmatched,
        uncertainCount: Math.max(0, stats.awaitingReview - stats.conflicts - stats.unmatched),
        duplicateCount: stats.duplicates,
        failedCount: stats.failed,
        totalDatabaseCards: allCards.length,
        cardsWithArtworkAfter: allCards.length - missingAfter,
        cardsStillMissingArtwork: missingAfter,
        items: jobs.map((j) => ({
          fileName: j.fileName,
          matchedCardId: j.assignedCardId,
          matchedCardNumber: j.assignedCardNumber,
          matchedCardName: j.assignedCardName,
          result: j.status,
          reason: j.errorMessage || j.matchReason,
        })),
      },
    };
    await adapter.saveHistoryEntry(historyEntry);
  }

  options.onItemProgress?.({ ...session }, [...jobs], customImages);

  return {
    session,
    jobs,
    customImages,
    importedThisRun,
    failedThisRun,
  };
}

export async function loadSavedBulkQueueSession(
  adapter: BulkArtworkPersistenceAdapter
): Promise<{ session: BulkImportSessionRecord | null; jobs: BulkQueueJobRecord[] }> {
  const session = await adapter.loadLatestSession();
  if (!session) return { session: null, jobs: [] };
  const rawJobs = await adapter.loadJobsForSession(session.sessionId);
  // Any job that was mid-'importing' during a sudden page refresh should cleanly revert to 'approved' so Resume finishes it!
  const normalizedToSave: BulkQueueJobRecord[] = [];
  const jobs = rawJobs.map((j) => {
    if (j.status === 'importing') {
      const recovered: BulkQueueJobRecord = {
        ...j,
        status: 'approved',
        updatedAt: Date.now(),
      };
      normalizedToSave.push(recovered);
      return recovered;
    }
    return j;
  });
  if (normalizedToSave.length > 0) {
    await adapter.saveJobs(normalizedToSave);
  }
  const recoveredSession =
    session.status === 'importing' || session.status === 'staging'
      ? {
          ...session,
          status: 'paused' as const,
          lastMessage: `Recovered interrupted session (${jobs.length} queued items). Resume whenever ready.`,
          updatedAt: Date.now(),
        }
      : session;

  if (recoveredSession !== session) {
    await adapter.saveSession(recoveredSession);
  }

  return { session: recoveredSession, jobs };
}

function fileSummarySize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatBulkSessionReportMarkdown(
  session: BulkImportSessionRecord,
  jobs: BulkQueueJobRecord[],
  coverage: { totalCards: number; coveredCards: number }
): string {
  const stats = computeBulkLiveStats(jobs, session);
  const lines = [
    '# Kayou Bulk Card Artwork Import Report',
    '',
    `- **Session ID**: \`${session.sessionId}\``,
    `- **Status**: ${session.status}`,
    `- **Updated**: ${new Date(session.updatedAt).toISOString()}`,
    `- **Files Selected / Processed**: ${stats.totalSelected} / ${stats.filesProcessed}`,
    `- **Successfully Matched**: ${stats.successfullyMatched}`,
    `- **Successfully Imported**: ${stats.successfullyImported}`,
    `- **Existing Artwork Conflicts**: ${stats.conflicts}`,
    `- **Needs Review / Unmatched**: ${stats.awaitingReview}`,
    `- **Duplicates**: ${stats.duplicates}`,
    `- **Skipped / Rejected**: ${stats.skippedOrRejected}`,
    `- **Failed**: ${stats.failed}`,
    `- **Catalog Coverage**: ${coverage.coveredCards} / ${coverage.totalCards} cards (${coverage.totalCards - coverage.coveredCards} remaining)`,
    '',
    '| # | Filename | Assigned Card | Card ID | Status | Detail |',
    '|---|---|---|---|---|---|',
  ];

  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    const cardLabel = j.assignedCardNumber
      ? `${j.assignedCardName ?? ''} [${j.assignedCardNumber}]`
      : '—';
    const detail = (j.errorMessage || j.matchReason).replace(/\|/g, '/');
    lines.push(
      `| ${i + 1} | ${j.fileName} | ${cardLabel} | ${j.assignedCardId ?? '—'} | ${j.status} | ${detail} |`
    );
  }

  lines.push(
    '',
    `_Bundled official verified assets preserved: ${Object.keys(OFFICIAL_CARD_ARTWORK_MANIFEST).length}_`
  );
  return lines.join('\n');
}

export function formatBulkSessionReportJson(
  session: BulkImportSessionRecord,
  jobs: BulkQueueJobRecord[],
  coverage: { totalCards: number; coveredCards: number }
): string {
  const stats = computeBulkLiveStats(jobs, session);
  return JSON.stringify(
    {
      sessionId: session.sessionId,
      status: session.status,
      updatedAt: session.updatedAt,
      stats,
      coverage,
      items: jobs.map((j) => ({
        jobId: j.jobId,
        fileName: j.fileName,
        sourceByteSize: j.sourceByteSize,
        optimizedByteSize: j.optimizedByteSize,
        width: j.width,
        height: j.height,
        orientation: j.orientation,
        contentHash: j.contentHash,
        assignedCardId: j.assignedCardId,
        assignedCardNumber: j.assignedCardNumber,
        assignedCardName: j.assignedCardName,
        status: j.status,
        matchMethod: j.matchMethod,
        matchConfidence: j.matchConfidence,
        reason: j.errorMessage || j.matchReason,
      })),
    },
    null,
    2
  );
}
