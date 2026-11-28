export type CardImageStorageCategory =
  | 'published_shared_art'
  | 'builtin_official_scan'
  | 'unpublished_shared_draft'
  | 'unregistered_disk_file'
  | 'placeholder';

export type CardImageStorageProviderId =
  | 'local_cms_disk'
  | 'firebase_storage'
  | 'builtin_public_assets';

export type CardImageMappingStatus =
  | 'mapped_verified'
  | 'mapped_unverified'
  | 'unmapped_storage_file'
  | 'broken_mapping'
  | 'missing_artwork';

export type CardImageVerificationStatus =
  | 'verified'
  | 'failed_missing_file'
  | 'failed_checksum_mismatch'
  | 'failed_invalid_format'
  | 'failed_zero_bytes'
  | 'failed_unreadable'
  | 'unverified'
  | 'placeholder';

export type CardImageMigrationStatus =
  | 'not_migrated'
  | 'migrated_verified'
  | 'migration_failed'
  | 'builtin_registered'
  | 'pending';

export type CardLibraryIssueKind =
  | 'missing_file'
  | 'duplicate_sha256'
  | 'broken_reference'
  | 'missing_mapping'
  | 'incorrect_mapping'
  | 'unregistered_disk_file'
  | 'db_without_storage'
  | 'storage_without_db'
  | 'checksum_mismatch'
  | 'invalid_image_format'
  | 'zero_byte_file';

export interface CardImageInventoryRecord {
  recordKey: string;
  cardId: string | null;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  variantEdition: string;
  subtype: string;
  originalFileName: string;
  storedFileName: string;
  assetId: string | null;
  storageCategory: CardImageStorageCategory;
  storageProvider: CardImageStorageProviderId;
  storageLocation: string;
  imageUrl: string | null;
  permanentUrl: string | null;
  fileFormat: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  sha256: string | null;
  mappingStatus: CardImageMappingStatus;
  verificationStatus: CardImageVerificationStatus;
  migrationStatus: CardImageMigrationStatus;
  publishedVersion: number | null;
  updatedAt: number;
  issues: string[];
}

export interface CardLibraryIssueRecord {
  kind: CardLibraryIssueKind;
  severity: 'error' | 'warning';
  cardId?: string | null;
  assetId?: string | null;
  fileName?: string;
  sha256?: string;
  detail: string;
}

export interface PermanentStorageProviderStatus {
  activeProvider: CardImageStorageProviderId;
  preferredPermanentProvider: 'firebase_storage' | 'persistent_volume';
  localDataDir: string;
  localDataDirIsCustomMount: boolean;
  firebaseStorageConfigured: boolean;
  firebaseProjectId: string | null;
  firebaseBucket: string | null;
  firebasePrefix: string;
  firebaseAuthMethod: 'service_account_json' | 'adc_metadata' | 'none';
  connectionStatus: 'connected' | 'local_disk_only' | 'degraded' | 'error';
  lastCheckedAt: number;
  lastError: string | null;
  persistenceWarning: string | null;
  setupInstructions: string[];
}

export interface CardLibraryInventorySummary {
  totalCatalogCards: number;
  publishedSharedArtCount: number;
  publishedSharedArtVerified: number;
  builtinOfficialScansCount: number;
  builtinOfficialScansVerified: number;
  unpublishedDraftsCount: number;
  totalActiveImages: number;
  totalVerifiedImages: number;
  cardsWithArtwork: number;
  cardsUsingPlaceholder: number;
  unregisteredDiskFilesCount: number;
  duplicateSha256GroupsCount: number;
  brokenOrMissingCount: number;
  migratedToPermanentCount: number;
  migrationFailedCount: number;
  totalBytesOnDisk: number;
}

export interface CardLibraryInventoryReport {
  generatedAt: number;
  publishedVersion: number;
  formatVersion: string;
  storageStatus: PermanentStorageProviderStatus;
  summary: CardLibraryInventorySummary;
  records: CardImageInventoryRecord[];
  issues: CardLibraryIssueRecord[];
}

export interface CardLibraryVerificationReport {
  verifiedAt: number;
  durationMs: number;
  publishedVersion: number;
  overallPassed: boolean;
  publishedSharedArt: {
    expectedRegistered: number;
    verifiedOnStorage: number;
    failedCount: number;
  };
  builtinOfficialScans: {
    expectedRegistered: number;
    verifiedOnDisk: number;
    failedCount: number;
  };
  unpublishedDrafts: {
    expectedRegistered: number;
    verifiedOnStorage: number;
    failedCount: number;
  };
  unregisteredDiskFiles: number;
  duplicateChecksumGroups: number;
  totalImagesChecked: number;
  totalImagesVerified: number;
  totalBytesVerified: number;
  storageHealth: PermanentStorageProviderStatus;
  failures: Array<{
    cardId: string | null;
    cardNumber: string;
    cardName: string;
    storageCategory: CardImageStorageCategory;
    fileName: string;
    reason: string;
  }>;
  issues: CardLibraryIssueRecord[];
}

export type CardLibraryBackupMode = 'single' | 'multipart';

export interface CardLibraryBackupPart {
  partNumber: number;
  totalParts: number;
  fileName: string;
  byteSize: number;
  sha256: string;
  imageCount: number;
}

export interface CardLibraryBackupHistoryRecord {
  id: string;
  name: string;
  formatVersion: string;
  appVersion: string;
  createdAt: number;
  createdBy: string;
  reason: string;
  automatic: boolean;
  mode: CardLibraryBackupMode;
  maxPartSizeMb: number;
  publishedCount: number;
  builtinCount: number;
  draftCount: number;
  totalImageCount: number;
  totalBytes: number;
  verificationPassed: boolean;
  verificationSummary: string;
  downloadCount: number;
  lastDownloadedAt: number | null;
  localFileAvailable: boolean;
  storageNote: string;
  parts: CardLibraryBackupPart[];
  warnings: string[];
}

export type CardLibraryBackupPhase =
  | 'preparing'
  | 'discovering'
  | 'packaging'
  | 'verifying'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface CardLibraryBackupJob {
  jobId: string;
  status: 'running' | 'completed' | 'cancelled' | 'failed';
  phase: CardLibraryBackupPhase;
  mode: CardLibraryBackupMode;
  maxPartSizeMb: number;
  discoveredFiles: number;
  packagedFiles: number;
  verifiedFiles: number;
  totalFiles: number;
  packagedBytes: number;
  totalBytes: number;
  percent: number;
  currentOperation: string;
  currentFile: string | null;
  warnings: string[];
  errors: string[];
  startedAt: number;
  updatedAt: number;
  completedAt: number | null;
  cancelled: boolean;
  backupRecord: CardLibraryBackupHistoryRecord | null;
}

export type CardLibraryRestoreMode =
  | 'missing_images_only'
  | 'missing_metadata_only'
  | 'complete_library'
  | 'selected_items';

export type CardLibraryRestoreConflictPolicy = 'keep_existing' | 'overwrite_from_backup';

export interface CardLibraryRestoreItemPreview {
  cardId: string;
  cardNumber: string;
  cardName: string;
  storageCategory: 'published_shared_art' | 'builtin_official_scan';
  archiveEntryPath: string;
  fileName: string;
  byteSize: number;
  backupSha256: string;
  existingSha256: string | null;
  status: 'already_present' | 'missing_image' | 'missing_metadata' | 'conflict' | 'corrupted';
  detail: string;
}

export interface CardLibraryRestorePreview {
  uploadToken: string;
  archiveFileName: string;
  archiveByteSize: number;
  formatVersion: string | null;
  backupTimestamp: string | null;
  valid: boolean;
  validationErrors: string[];
  warnings: string[];
  manifestImageCount: number;
  publishedInArchive: number;
  builtinInArchive: number;
  importHistoryEntriesInArchive: number;
  checksumVerifiedCount: number;
  checksumFailedCount: number;
  summary: {
    alreadyPresent: number;
    missingImages: number;
    missingMetadata: number;
    conflicts: number;
    corrupted: number;
  };
  items: CardLibraryRestoreItemPreview[];
}

export interface CardLibraryRestoreReport {
  restoredAt: number;
  mode: CardLibraryRestoreMode;
  conflictPolicy: CardLibraryRestoreConflictPolicy;
  safetyBackupId: string;
  safetyBackupVerified: boolean;
  publishedVersionAfterRestore: number;
  restoredImagesCount: number;
  skippedExistingCount: number;
  overwrittenCount: number;
  restoredMetadataCount: number;
  restoredImportHistoryCount: number;
  failedItems: Array<{ cardId: string; fileName: string; error: string }>;
  postRestoreVerification: CardLibraryVerificationReport;
}

export interface CardLibraryMigrationRecord {
  cardId: string;
  cardNumber: string;
  cardName: string;
  storageCategory: 'published_shared_art' | 'builtin_official_scan';
  assetId: string | null;
  fileName: string;
  sourcePath: string;
  destinationProvider: CardImageStorageProviderId;
  destinationPath: string | null;
  permanentUrl: string | null;
  sourceSha256: string;
  verifiedSha256: string | null;
  status: CardImageMigrationStatus;
  error: string | null;
  migratedAt: number | null;
}

export interface CardLibraryMigrationJob {
  jobId: string;
  status: 'idle' | 'running' | 'completed' | 'partial_failure' | 'failed';
  currentStep: number;
  totalSteps: number;
  stepLabel: string;
  destinationProvider: CardImageStorageProviderId;
  preMigrationBackupId: string | null;
  totalCandidates: number;
  migratedCount: number;
  verifiedCount: number;
  failedCount: number;
  skippedCount: number;
  startedAt: number;
  completedAt: number | null;
  errors: string[];
  rollbackPlan: string[];
  records: CardLibraryMigrationRecord[];
}

export interface CentralCardImageRegistryEntry {
  cardId: string;
  cardNumber: string;
  setCode: string;
  storageCategory: 'published_shared_art' | 'builtin_official_scan' | 'unpublished_shared_draft';
  storageProvider: CardImageStorageProviderId;
  imageUrl: string;
  fallbackUrl: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  sha256: string | null;
  verified: boolean;
  migrationStatus: CardImageMigrationStatus;
  publishedVersion: number | null;
  updatedAt: number;
  originSource?:
    | 'builtin_official_scan'
    | 'published_shared_art'
    | 'pc_folder_restored'
    | 'ponyrec_recovered'
    | 'kayou_wiki_recovered'
    | 'manual_upload';
  originalFolderPath?: string | null;
  sourceWebsite?: string | null;
  sourcePageUrl?: string | null;
  attributionNote?: string | null;
  retrievedAt?: number | null;
  importedAt?: number | null;
  approvalStatus?: 'approved' | 'pending_review' | 'rejected' | 'intentionally_unavailable' | null;
  integrationStatus?:
    | 'IMPORTED — VERIFIED IN GAME'
    | 'UPLOADED — IN-GAME INTEGRATION FAILED'
    | 'UNVERIFIED'
    | 'INTENTIONALLY_UNAVAILABLE'
    | null;
}

export interface CentralCardImageRegistryPayload {
  publishedVersion: number;
  generatedAt: number;
  storageStatus: 'healthy' | 'local_disk_only' | 'degraded' | 'error';
  storageError: string | null;
  summary: {
    totalCatalogCards: number;
    publishedSharedArt: number;
    builtinOfficialScans: number;
    totalRegisteredImages: number;
    originCounts?: {
      builtin_official_scan: number;
      published_shared_art: number;
      pc_folder_restored: number;
      ponyrec_recovered: number;
      kayou_wiki_recovered: number;
      manual_upload: number;
    };
  };
  entries: Record<string, CentralCardImageRegistryEntry>;
}
