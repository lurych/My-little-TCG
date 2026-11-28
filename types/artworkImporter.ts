import type { CardArtworkMatchMethod, KayouCard } from './card.ts';

export type BulkQueueJobStatus =
  | 'matched_ready'
  | 'conflict'
  | 'needs_review'
  | 'unmatched'
  | 'duplicate'
  | 'approved'
  | 'importing'
  | 'imported'
  | 'skipped'
  | 'rejected'
  | 'failed';

export type BulkImportSessionStatus =
  | 'staging'
  | 'ready_for_review'
  | 'importing'
  | 'paused'
  | 'completed'
  | 'cancelled';

export interface BulkCandidateSummary {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  harmonyCost: number;
  priority: 1 | 2 | 3 | 4;
  method: CardArtworkMatchMethod;
  confidence: 'exact' | 'verified' | 'manual';
  reason: string;
}

export interface BulkQueueJobRecord {
  jobId: string;
  sessionId: string;
  orderIndex: number;
  fileName: string;
  mimeType: string;
  sourceBlob: Blob;
  sourceByteSize: number;
  contentHash: string;
  width?: number;
  height?: number;
  orientation?: 'portrait' | 'landscape';

  // Automatic evaluation & target assignment
  initialEvaluation: 'matched' | 'uncertain' | 'unmatched' | 'duplicate' | 'conflict';
  status: BulkQueueJobStatus;
  proposedCardId: string | null;
  assignedCardId: string | null;
  assignedCardNumber: string | null;
  assignedCardName: string | null;
  assignedSetCode: string | null;
  candidates: BulkCandidateSummary[];
  matchPriority?: 1 | 2 | 3 | 4;
  matchMethod?: CardArtworkMatchMethod;
  matchConfidence?: 'exact' | 'verified' | 'manual';
  matchReason: string;

  // Conflict metadata (never auto-overwritten without explicit approval)
  conflictExistingUrl?: string;
  conflictExistingFileName?: string;
  conflictExistingSource?:
    | 'builtin_asset'
    | 'shared_published'
    | 'shared_draft'
    | 'indexeddb_blob'
    | 'local_override';
  explicitReplaceApproved?: boolean;

  // Shared storage upload state (clearly distinguishes local staging vs permanent shared server storage)
  storageSyncState?: 'local_only' | 'shared_draft' | 'published_global' | 'failed';
  sharedAssetId?: string;

  // Result metrics
  optimizedByteSize?: number;
  errorMessage?: string;
  updatedAt: number;
  importedAt?: number;
}

export interface BulkImportSessionRecord {
  sessionId: string;
  createdAt: number;
  updatedAt: number;
  status: BulkImportSessionStatus;
  chunkSize: number;
  optimizeImages: boolean;
  preserveOriginals: boolean;
  totalSelected: number;
  stagedCount: number;
  lastMessage: string;
}

export interface BulkImportLiveStats {
  totalSelected: number;
  filesProcessed: number;
  successfullyMatched: number;
  successfullyImported: number;
  alreadyImported: number;
  unmatched: number;
  awaitingReview: number;
  conflicts: number;
  failed: number;
  skippedOrRejected: number;
  approvedReadyToImport: number;
  duplicates: number;
}

export interface BulkImportHistoryEntry {
  batchId: string;
  createdAt: number;
  summary: {
    batchId: string;
    createdAt: number;
    filesReceived: number;
    successfullyMatched: number;
    successfullyImported: number;
    alreadyImportedOrConflicts: number;
    unmatchedCount: number;
    uncertainCount: number;
    duplicateCount: number;
    failedCount: number;
    totalDatabaseCards?: number;
    cardsWithArtworkAfter?: number;
    cardsStillMissingArtwork?: number;
    items: Array<{
      fileName: string;
      matchedCardId: string | null;
      matchedCardNumber?: string | null;
      matchedCardName?: string | null;
      result: string;
      reason: string;
    }>;
  };
}

export interface BulkResolvedJobPreview {
  job: BulkQueueJobRecord;
  assignedCard: KayouCard | null;
}
