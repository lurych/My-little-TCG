export type ArtworkOriginSource =
  | 'builtin_official_scan'
  | 'published_shared_art'
  | 'pc_folder_restored'
  | 'ponyrec_recovered'
  | 'kayou_wiki_recovered'
  | 'manual_upload';

export type RecoveryConfidenceLevel =
  | 'exact_match'
  | 'high_confidence'
  | 'possible_match'
  | 'unverified_match';

export type RecoveryIntegrationStatus =
  | 'IMPORTED — VERIFIED IN GAME'
  | 'UPLOADED — IN-GAME INTEGRATION FAILED'
  | 'UNVERIFIED'
  | 'INTENTIONALLY_UNAVAILABLE';

export type RecoveryApprovalStatus =
  | 'approved'
  | 'pending_review'
  | 'rejected'
  | 'intentionally_unavailable';

export interface RecoverySourceAttributionRecord {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  variant: string;
  originSource: ArtworkOriginSource;
  originalFileName: string;
  originalFolderPath: string | null;
  storageProvider: 'local_cms_disk' | 'firebase_storage' | 'builtin_public_assets';
  storagePath: string;
  imageUrl: string | null;
  permanentUrl: string | null;
  assetId: string | null;
  sourceWebsite: string;
  sourcePageUrl: string | null;
  sourceImageUrl: string | null;
  attributionNote: string | null;
  licenseOrTermsNote: string | null;
  retrievedAt: number | null;
  importedAt: number;
  sha256: string | null;
  byteSize: number;
  width: number | null;
  height: number | null;
  mimeType: string;
  verificationStatus: RecoveryIntegrationStatus;
  approvalStatus: RecoveryApprovalStatus;
  migrationStatus: 'not_migrated' | 'migrated_verified' | 'migration_failed' | 'builtin_registered' | 'pending';
  integrationError: string | null;
  lastInGameVerifiedAt: number | null;
  updatedBy: string;
}

export type CardRecoveryAuditIssue =
  | 'no_artwork'
  | 'broken_reference'
  | 'missing_file'
  | 'invalid_storage_path'
  | 'unverified_artwork'
  | 'incorrect_mapping'
  | 'duplicate_artwork'
  | 'placeholder_only'
  | 'integration_failed';

export interface RecoveryCardAuditItem {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  subtype: string;
  variant: string;
  status:
    | 'verified'
    | 'missing'
    | 'awaiting_recovery'
    | 'awaiting_manual_review'
    | 'recovered_verified'
    | 'unresolved_problem'
    | 'intentionally_unavailable';
  originSource: ArtworkOriginSource | 'none';
  currentImageUrl: string | null;
  currentFileName: string | null;
  currentSha256: string | null;
  width: number | null;
  height: number | null;
  integrationStatus: RecoveryIntegrationStatus | null;
  issues: CardRecoveryAuditIssue[];
  issueDetails: string[];
  sourceWebsite: string | null;
  sourcePageUrl: string | null;
  originalFolderPath: string | null;
  hasPcCandidate: boolean;
  hasPonyRecCandidate: boolean;
  hasWikiCandidate: boolean;
}

export interface RecoverySetSummary {
  setCode: string;
  totalCards: number;
  verifiedCount: number;
  missingCount: number;
  recoveredCount: number;
  problemCount: number;
  unavailableCount: number;
}

export interface RecoveryDatabaseScanReport {
  scannedAt: number;
  durationMs: number;
  publishedVersion: number;
  storageLocationsChecked: string[];
  summary: {
    totalCards: number;
    verifiedArtwork: number;
    missingArtwork: number;
    awaitingRecovery: number;
    awaitingManualReview: number;
    successfullyRecovered: number;
    unresolvedProblems: number;
    intentionallyUnavailable: number;
    brokenReferences: number;
    missingFiles: number;
    invalidStoragePaths: number;
    unverifiedArtwork: number;
    incorrectMappings: number;
    duplicateArtworkCards: number;
    placeholderCards: number;
  };
  bySet: RecoverySetSummary[];
  cards: RecoveryCardAuditItem[];
}

export type PcFileClassification =
  | 'already_present'
  | 'missing_from_game'
  | 'incorrect_mapping'
  | 'no_matching_card'
  | 'unregistered_new_card'
  | 'needs_manual_id'
  | 'duplicate_in_batch'
  | 'invalid_file';

export type PcImportRestoreMode =
  | 'restore_missing_only'
  | 'restore_missing_mappings'
  | 'rebuild_image_registry'
  | 'recover_complete_library'
  | 'import_additional_cards';

export interface PcRecoveryFileEntry {
  entryId: string;
  originalFileName: string;
  relativePath: string;
  folderPath: string;
  byteSize: number;
  mimeType: string;
  width: number | null;
  height: number | null;
  sha256: string;
  classification: PcFileClassification;
  confidence: RecoveryConfidenceLevel;
  matchPriority: 1 | 2 | 3 | 4 | 5;
  matchReason: string;
  matchedCardId: string | null;
  matchedCardNumber: string | null;
  matchedCardName: string | null;
  matchedSetCode: string | null;
  matchedRarity: string | null;
  existingCardSha256: string | null;
  existingCardImageUrl: string | null;
  candidateCardIds: Array<{
    cardId: string;
    cardNumber: string;
    cardName: string;
    setCode: string;
    rarity: string;
    confidence: RecoveryConfidenceLevel;
    reason: string;
  }>;
  imported: boolean;
  importStatus: RecoveryIntegrationStatus | 'skipped' | 'failed' | null;
  importError: string | null;
  stagedPreviewUrl: string | null;
}

export interface PcRecoverySession {
  sessionId: string;
  sourceLabel: string;
  sourceType: 'files' | 'folders' | 'zip';
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  status: 'preview_ready' | 'importing' | 'paused' | 'completed' | 'completed_with_errors';
  preImportBackupId: string | null;
  totalFiles: number;
  processedFiles: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  summary: {
    alreadyPresent: number;
    missingFromGame: number;
    incorrectMappings: number;
    noMatchingCard: number;
    unregisteredNewCards: number;
    needsManualId: number;
    duplicatesInBatch: number;
    invalidFiles: number;
    exactMatches: number;
    uncertainMatches: number;
  };
  entries: PcRecoveryFileEntry[];
}

export type ExternalSourceId = 'ponyrec' | 'kayou_wiki';

export interface ExternalSourceCandidate {
  candidateId: string;
  source: ExternalSourceId;
  sourceWebsite: string;
  sourcePageUrl: string;
  imageUrl: string | null;
  thumbUrl: string | null;
  previewProxyUrl: string | null;
  externalCardId: string | null;
  externalCardNumber: string | null;
  externalCardName: string;
  externalSetCode: string | null;
  externalRarity: string | null;
  externalVariant: string | null;
  width: number | null;
  height: number | null;
  confidence: RecoveryConfidenceLevel;
  matchPriority: 1 | 2 | 3 | 4 | 5;
  matchReason: string;
  downloadPermitted: boolean;
  accessStatus: 'available' | 'manual_only' | 'bot_protection_403' | 'rate_limited' | 'network_error' | 'not_found';
  accessNote: string;
  attributionNote: string;
  retrievedAt: number;
  wikiPageUrl?: string | null;
}

export interface CardExternalSearchResult {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  searchedAt: number;
  ponyRec: {
    accessStatus: ExternalSourceCandidate['accessStatus'];
    accessNote: string;
    searchPageUrl: string;
    candidates: ExternalSourceCandidate[];
  };
  kayouWiki: {
    accessStatus: ExternalSourceCandidate['accessStatus'];
    accessNote: string;
    directPageUrl: string;
    searchPageUrl: string;
    candidates: ExternalSourceCandidate[];
  };
}

export interface RecoveryCandidateReviewItem {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  variant: string;
  currentStatus: RecoveryCardAuditItem['status'];
  existingImageUrl: string | null;
  pcCandidate: PcRecoveryFileEntry | null;
  ponyRecCandidates: ExternalSourceCandidate[];
  wikiCandidates: ExternalSourceCandidate[];
  wikiDirectPageUrl: string;
  wikiSearchPageUrl: string;
  wikiAccessStatus: ExternalSourceCandidate['accessStatus'];
  wikiAccessNote: string;
  ponyRecSearchPageUrl: string;
  ponyRecAccessStatus: ExternalSourceCandidate['accessStatus'];
  ponyRecAccessNote: string;
  rejectedCandidateIds: string[];
  intentionallyUnavailable: boolean;
  unavailableReason: string | null;
  lastSearchedAt: number | null;
}

export interface BulkRecoveryJob {
  jobId: string;
  status: 'running' | 'paused' | 'completed' | 'cancelled' | 'failed';
  phase:
    | 'scanning_db'
    | 'checking_storage'
    | 'checking_pc_session'
    | 'searching_ponyrec'
    | 'searching_wiki'
    | 'completed'
    | 'cancelled'
    | 'failed';
  setFilter: string | null;
  includePonyRec: boolean;
  includeKayouWiki: boolean;
  pcSessionId: string | null;
  targetCardIds: string[];
  nextIndex: number;
  filesDiscovered: number;
  cardsSearched: number;
  totalCardsToSearch: number;
  matchesFound: number;
  exactMatches: number;
  uncertainMatches: number;
  alreadyPresent: number;
  imagesUploaded: number;
  imagesVerified: number;
  failedUploads: number;
  cardsStillMissing: number;
  currentCardLabel: string | null;
  warnings: string[];
  errors: string[];
  startedAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface ImportApprovedArtworkResult {
  ok: boolean;
  cardId: string;
  cardNumber: string;
  cardName: string;
  integrationStatus: RecoveryIntegrationStatus;
  publishedVersion: number;
  imageUrl: string | null;
  permanentUrl: string | null;
  assetId: string | null;
  sha256: string | null;
  width: number | null;
  height: number | null;
  byteSize: number;
  originSource: ArtworkOriginSource;
  verifiedSteps: {
    cardFound: boolean;
    formatValidated: boolean;
    dimensionsChecked: boolean;
    checksumGenerated: boolean;
    storedPermanently: boolean;
    retrievalVerified: boolean;
    registryUpdated: boolean;
    databaseUpdated: boolean;
    inGameResolved: boolean;
    unrelatedCardsUnchanged: boolean;
  };
  error: string | null;
}

export interface InGameArtworkVerificationItem {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  status:
    | 'connected_verified'
    | 'missing_db_reference'
    | 'broken_image_path'
    | 'incorrect_mapping'
    | 'failing_to_load'
    | 'placeholder';
  originSource: ArtworkOriginSource | 'none';
  imageUrl: string | null;
  sha256: string | null;
  detail: string;
  repairable: boolean;
}

export interface InGameArtworkVerificationReport {
  verifiedAt: number;
  scope: 'single_card' | 'set' | 'recovered_only' | 'complete_library';
  scopeValue: string | null;
  publishedVersion: number;
  totalChecked: number;
  correctlyConnected: number;
  missingDbReferences: number;
  brokenImagePaths: number;
  incorrectMappings: number;
  failingToLoad: number;
  stillPlaceholders: number;
  repairableCount: number;
  items: InGameArtworkVerificationItem[];
}
