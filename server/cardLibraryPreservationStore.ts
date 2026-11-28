import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive, type Archiver, type ArchiverError, type EntryData } from 'archiver';
import AdmZip from 'adm-zip';
import { OFFICIAL_CARD_ARTWORK_MANIFEST } from '../data/cards/cardArtworkManifest.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import {
  getCmsDraftBundle,
  getPublishedCmsBundle,
  listCmsPublishVersions,
  loadCmsAssetsIndex,
} from './cmsStore.ts';
import {
  appendDevAuditLog,
  listDevImportHistory,
  recordDevImportHistory,
} from './devCentreStore.ts';
import {
  computeBufferSha256,
  getPermanentStorageStatus,
  getResolvedDataRoot,
  inspectImageBuffer,
  uploadObjectToFirebaseStorage,
  verifyObjectInFirebaseStorage,
} from './cardLibraryStorage.ts';
import {
  loadRecoveryAttributionMap,
  mergeRestoredRecoveryAttributionMap,
} from './cardArtworkAttributionStore.ts';
import type { RecoverySourceAttributionRecord } from '../types/cardArtworkRecovery.ts';
import type { KayouCard } from '../types/card.ts';
import type {
  CmsAssetRecord,
  CmsCardArtworkEntry,
  CmsDraftBundle,
  CmsPublishedBundle,
} from '../types/devCentre.ts';
import type {
  CardImageInventoryRecord,
  CardImageMigrationStatus,
  CardLibraryBackupHistoryRecord,
  CardLibraryBackupJob,
  CardLibraryBackupMode,
  CardLibraryBackupPart,
  CardLibraryInventoryReport,
  CardLibraryIssueRecord,
  CardLibraryMigrationJob,
  CardLibraryMigrationRecord,
  CardLibraryRestoreConflictPolicy,
  CardLibraryRestoreItemPreview,
  CardLibraryRestoreMode,
  CardLibraryRestorePreview,
  CardLibraryRestoreReport,
  CardLibraryVerificationReport,
  CentralCardImageRegistryEntry,
  CentralCardImageRegistryPayload,
} from '../types/cardLibraryPreservation.ts';

const BACKUP_FORMAT_VERSION = '1.0.0';
const BACKUP_ROOT_FOLDER = 'Legends_of_Equestria_Card_Library_Backup';
const MAX_RESTORE_ARCHIVE_BYTES = 1024 * 1024 * 1024; // 1 GB safety cap
const MAX_SINGLE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB per image
const MAX_BACKUP_HISTORY = 40;
const UPLOAD_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface StoredMigrationLedger {
  updatedAt: number;
  lastJob: CardLibraryMigrationJob | null;
  recordsByCardId: Record<string, CardLibraryMigrationRecord>;
}

interface PendingRestoreUpload {
  token: string;
  tempFilePath: string;
  archiveFileName: string;
  archiveByteSize: number;
  createdAt: number;
  preview: CardLibraryRestorePreview;
}

interface ActiveBackupJobControl {
  job: CardLibraryBackupJob;
  cancelRequested: boolean;
  activeArchive?: Archiver;
  tempFiles: string[];
}

const activeBackupJobs = new Map<string, ActiveBackupJobControl>();
const pendingRestoreUploads = new Map<string, PendingRestoreUpload>();

function getAppVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
      return pkg.version || '1.0.0';
    }
  } catch {
    // fallback
  }
  return '1.0.0';
}

function ensureCardDbLoaded(): void {
  if (!cardDB.isInitialized() || cardDB.getAllCards().length === 0) {
    const catalogPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'kayou-mlp-tcg-cards_3e4f834c.json');
    if (fs.existsSync(catalogPath)) {
      const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
      cardDB.loadFromCatalog(raw);
    }
  }
}

function getCmsRootDir(): string {
  const dir = path.join(getResolvedDataRoot(), 'cms');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getCmsAssetsDir(): string {
  const dir = path.join(getCmsRootDir(), 'assets');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getCardLibraryBackupsDir(): string {
  const dir = path.join(getResolvedDataRoot(), 'card-library-backups');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getCardLibraryTempUploadDir(): string {
  const dir = path.join(getCardLibraryBackupsDir(), 'tmp-uploads');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getBackupHistoryPath(): string {
  return path.join(getCardLibraryBackupsDir(), 'history.json');
}

function getMigrationLedgerPath(): string {
  return path.join(getCardLibraryBackupsDir(), 'migration-state.json');
}

function safeResolveInDir(dir: string, fileName: string): string {
  const clean = path.basename(fileName);
  if (!clean || clean === '.' || clean === '..') {
    throw new Error('Invalid file name.');
  }
  const root = path.resolve(dir);
  const resolved = path.resolve(root, clean);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return resolved;
}

function writeFileAtomic(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, filePath);
}

function readJsonOrFallback<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function sanitizeFileSegment(raw: string, maxLen = 80): string {
  return String(raw || 'file')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, maxLen) || 'file';
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function loadMigrationLedger(): StoredMigrationLedger {
  return readJsonOrFallback<StoredMigrationLedger>(getMigrationLedgerPath(), {
    updatedAt: 0,
    lastJob: null,
    recordsByCardId: {},
  });
}

function saveMigrationLedger(ledger: StoredMigrationLedger): void {
  writeFileAtomic(getMigrationLedgerPath(), JSON.stringify(ledger, null, 2));
}

function inferVariantEdition(card: KayouCard): string {
  const num = card.cardNumber || card.id;
  if (num.startsWith('※') || card.id.includes('_alt') || card.id.includes('alt')) return 'Alt-Art / Parallel';
  if (card.setCode === 'PR') return 'Promotional';
  if (card.setCode === 'SD01') return 'Starter Edition';
  if (card.setCode === 'TK') return 'Token';
  return 'Standard';
}

function resolveBuiltinDiskPath(imageUrl: string): string | null {
  const publicRoot = path.resolve(process.cwd(), 'public');
  const rel = imageUrl.replace(/^\/+/, '');
  const full = path.resolve(publicRoot, rel);
  if (!full.startsWith(publicRoot + path.sep)) return null;
  return full;
}

function inspectDiskImageFile(fullPath: string): {
  exists: boolean;
  byteSize: number;
  sha256: string | null;
  mimeType: string;
  fileFormat: string;
  width: number | null;
  height: number | null;
  validImage: boolean;
  error: string | null;
} {
  try {
    if (!fs.existsSync(fullPath)) {
      return {
        exists: false,
        byteSize: 0,
        sha256: null,
        mimeType: '',
        fileFormat: 'UNKNOWN',
        width: null,
        height: null,
        validImage: false,
        error: 'File does not exist on disk.',
      };
    }
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) {
      return {
        exists: false,
        byteSize: 0,
        sha256: null,
        mimeType: '',
        fileFormat: 'UNKNOWN',
        width: null,
        height: null,
        validImage: false,
        error: 'Path is not a regular file.',
      };
    }
    if (stat.size <= 0) {
      return {
        exists: true,
        byteSize: 0,
        sha256: null,
        mimeType: '',
        fileFormat: 'EMPTY',
        width: null,
        height: null,
        validImage: false,
        error: 'Image file is 0 bytes.',
      };
    }
    const buf = fs.readFileSync(fullPath);
    const sha256 = computeBufferSha256(buf);
    const detected = inspectImageBuffer(buf);
    if (!detected) {
      return {
        exists: true,
        byteSize: buf.length,
        sha256,
        mimeType: 'application/octet-stream',
        fileFormat: 'INVALID',
        width: null,
        height: null,
        validImage: false,
        error: 'File failed PNG/JPEG/WebP/GIF magic-byte verification.',
      };
    }
    return {
      exists: true,
      byteSize: buf.length,
      sha256,
      mimeType: detected.mimeType,
      fileFormat: detected.formatLabel,
      width: detected.width,
      height: detected.height,
      validImage: true,
      error: null,
    };
  } catch (err) {
    return {
      exists: false,
      byteSize: 0,
      sha256: null,
      mimeType: '',
      fileFormat: 'UNREADABLE',
      width: null,
      height: null,
      validImage: false,
      error: err instanceof Error ? err.message : 'Unable to read image file.',
    };
  }
}

// ============================================================================
// 1. COMPLETE CARD LIBRARY INVENTORY (ALL 1,022 CARDS + DISK + BUILT-IN SCANS)
// ============================================================================

export function buildCardLibraryInventory(): CardLibraryInventoryReport {
  ensureCardDbLoaded();
  const allCards = cardDB.getAllCards();
  const cardById = new Map<string, KayouCard>();
  for (const c of allCards) cardById.set(c.id, c);

  const pub = getPublishedCmsBundle();
  const draft = getCmsDraftBundle();
  const assetsIndex = loadCmsAssetsIndex();
  const migrationLedger = loadMigrationLedger();
  const storageStatus = getPermanentStorageStatus();
  const assetsDir = getCmsAssetsDir();

  const pubMap = pub.cardArtworks ?? {};
  const draftMap = draft.cardArtworks ?? {};
  const issues: CardLibraryIssueRecord[] = [];
  const records: CardImageInventoryRecord[] = [];

  const referencedStoredFileNames = new Set<string>();
  const sha256ToRecordKeys = new Map<string, string[]>();

  let publishedSharedArtCount = 0;
  let publishedSharedArtVerified = 0;
  let builtinOfficialScansCount = 0;
  let builtinOfficialScansVerified = 0;
  let unpublishedDraftsCount = 0;
  let cardsWithArtwork = 0;
  let cardsUsingPlaceholder = 0;
  let migratedToPermanentCount = 0;
  let migrationFailedCount = 0;
  let totalBytesOnDisk = 0;

  const trackSha = (sha: string | null, recordKey: string) => {
    if (!sha) return;
    const list = sha256ToRecordKeys.get(sha) ?? [];
    list.push(recordKey);
    sha256ToRecordKeys.set(sha, list);
  };

  // Detect DB references pointing to unknown card IDs (never auto-delete)
  for (const key of new Set([...Object.keys(pubMap), ...Object.keys(draftMap)])) {
    if (!cardById.has(key)) {
      const entry = pubMap[key] ?? draftMap[key];
      issues.push({
        kind: 'incorrect_mapping',
        severity: 'error',
        cardId: key,
        assetId: entry?.assetId ?? null,
        fileName: entry?.fileName,
        detail: `Shared artwork mapping references unknown card ID "${key}" not present in the 1,022-card catalog.`,
      });
    }
  }

  for (const card of allCards) {
    const pubEntry: CmsCardArtworkEntry | undefined = pubMap[card.id];
    const draftEntry: CmsCardArtworkEntry | undefined = draftMap[card.id];
    const builtin = OFFICIAL_CARD_ARTWORK_MANIFEST[card.id];
    const migRec = migrationLedger.recordsByCardId[card.id];
    const variantEdition = inferVariantEdition(card);

    let cardHasVerifiedPrimary = false;

    // A. Published Shared Art record (if present for this card)
    if (pubEntry && !pubEntry.archived) {
      publishedSharedArtCount++;
      const assetRec = pub.assets[pubEntry.assetId] ?? assetsIndex[pubEntry.assetId];
      const itemIssues: string[] = [];
      let verificationStatus: CardImageInventoryRecord['verificationStatus'] = 'unverified';
      let mappingStatus: CardImageInventoryRecord['mappingStatus'] = 'mapped_unverified';
      let fileSize = pubEntry.byteSize || assetRec?.byteSize || 0;
      let width: number | null = pubEntry.width ?? assetRec?.width ?? null;
      let height: number | null = pubEntry.height ?? assetRec?.height ?? null;
      let sha256: string | null = assetRec?.sha256 ?? pubEntry.contentHash ?? null;
      let fileFormat = (pubEntry.mimeType || assetRec?.mimeType || '').replace('image/', '').toUpperCase() || 'UNKNOWN';
      let mimeType: string = pubEntry.mimeType || assetRec?.mimeType || 'image/jpeg';
      let storedFileName = assetRec?.storedFileName || '';
      let storageLocation = storedFileName ? path.join(assetsDir, storedFileName) : '(missing asset record)';

      if (!assetRec) {
        verificationStatus = 'failed_missing_file';
        mappingStatus = 'broken_mapping';
        const msg = `Published mapping references missing CMS asset "${pubEntry.assetId}".`;
        itemIssues.push(msg);
        issues.push({
          kind: 'db_without_storage',
          severity: 'error',
          cardId: card.id,
          assetId: pubEntry.assetId,
          fileName: pubEntry.fileName,
          detail: msg,
        });
      } else {
        referencedStoredFileNames.add(assetRec.storedFileName);
        if (assetRec.status === 'draft') {
          itemIssues.push(`Asset "${assetRec.id}" is still marked draft while mapped in published.json.`);
          issues.push({
            kind: 'broken_reference',
            severity: 'error',
            cardId: card.id,
            assetId: assetRec.id,
            fileName: assetRec.originalFileName,
            detail: `Published card "${card.id}" points to draft asset "${assetRec.id}".`,
          });
        }
        try {
          const fullPath = safeResolveInDir(assetsDir, assetRec.storedFileName);
          storageLocation = fullPath;
          const disk = inspectDiskImageFile(fullPath);
          if (!disk.exists) {
            verificationStatus = 'failed_missing_file';
            mappingStatus = 'broken_mapping';
            const msg = `Published image binary "${assetRec.storedFileName}" missing on disk.`;
            itemIssues.push(msg);
            issues.push({
              kind: 'missing_file',
              severity: 'error',
              cardId: card.id,
              assetId: assetRec.id,
              fileName: assetRec.storedFileName,
              detail: msg,
            });
          } else if (disk.byteSize === 0) {
            verificationStatus = 'failed_zero_bytes';
            mappingStatus = 'broken_mapping';
            itemIssues.push('Image file is 0 bytes.');
            issues.push({
              kind: 'zero_byte_file',
              severity: 'error',
              cardId: card.id,
              assetId: assetRec.id,
              fileName: assetRec.storedFileName,
              detail: `Published image "${assetRec.storedFileName}" is 0 bytes.`,
            });
          } else if (!disk.validImage) {
            verificationStatus = 'failed_invalid_format';
            mappingStatus = 'broken_mapping';
            itemIssues.push(disk.error || 'Invalid image format.');
            issues.push({
              kind: 'invalid_image_format',
              severity: 'error',
              cardId: card.id,
              assetId: assetRec.id,
              fileName: assetRec.storedFileName,
              detail: disk.error || 'Invalid image magic bytes.',
            });
          } else if (assetRec.sha256 && disk.sha256 && disk.sha256 !== assetRec.sha256) {
            verificationStatus = 'failed_checksum_mismatch';
            mappingStatus = 'broken_mapping';
            fileSize = disk.byteSize;
            sha256 = disk.sha256;
            const msg = `SHA-256 mismatch (indexed ${assetRec.sha256.slice(0, 12)}, disk ${disk.sha256.slice(0, 12)}).`;
            itemIssues.push(msg);
            issues.push({
              kind: 'checksum_mismatch',
              severity: 'error',
              cardId: card.id,
              assetId: assetRec.id,
              fileName: assetRec.storedFileName,
              sha256: disk.sha256,
              detail: msg,
            });
          } else {
            verificationStatus = 'verified';
            mappingStatus = 'mapped_verified';
            fileSize = disk.byteSize;
            width = disk.width ?? width;
            height = disk.height ?? height;
            sha256 = disk.sha256;
            fileFormat = disk.fileFormat;
            mimeType = disk.mimeType;
            publishedSharedArtVerified++;
            totalBytesOnDisk += disk.byteSize;
            cardHasVerifiedPrimary = true;
          }
        } catch (err) {
          verificationStatus = 'failed_unreadable';
          mappingStatus = 'broken_mapping';
          itemIssues.push(err instanceof Error ? err.message : 'Unable to resolve asset path.');
        }
      }

      const migStatus: CardImageMigrationStatus =
        migRec?.status === 'migrated_verified' && migRec.sourceSha256 === sha256
          ? 'migrated_verified'
          : migRec?.status === 'migration_failed'
            ? 'migration_failed'
            : 'not_migrated';
      if (migStatus === 'migrated_verified') migratedToPermanentCount++;
      if (migStatus === 'migration_failed') migrationFailedCount++;

      const recKey = `published:${card.id}`;
      trackSha(sha256, recKey);

      records.push({
        recordKey: recKey,
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        rarity: card.rarity,
        variantEdition,
        subtype: card.subtype,
        originalFileName: pubEntry.fileName || assetRec?.originalFileName || storedFileName,
        storedFileName,
        assetId: pubEntry.assetId,
        storageCategory: 'published_shared_art',
        storageProvider: migStatus === 'migrated_verified' && migRec ? migRec.destinationProvider : 'local_cms_disk',
        storageLocation: migStatus === 'migrated_verified' && migRec?.destinationPath ? migRec.destinationPath : storageLocation,
        imageUrl: pubEntry.publicUrl || assetRec?.publicUrl || null,
        permanentUrl: migRec?.permanentUrl ?? null,
        fileFormat,
        mimeType,
        fileSize,
        width,
        height,
        sha256,
        mappingStatus,
        verificationStatus,
        migrationStatus: migStatus,
        publishedVersion: pubEntry.publishedVersion ?? pub.version,
        updatedAt: pubEntry.updatedAt || assetRec?.updatedAt || assetRec?.createdAt || 0,
        issues: itemIssues,
      });
    }

    // B. Built-In Official Scan record (always registered cleanly in unified inventory — all 42!)
    if (builtin) {
      builtinOfficialScansCount++;
      const fullPath = resolveBuiltinDiskPath(builtin.imageUrl);
      const itemIssues: string[] = [];
      let verificationStatus: CardImageInventoryRecord['verificationStatus'] = 'failed_missing_file';
      let mappingStatus: CardImageInventoryRecord['mappingStatus'] = 'broken_mapping';
      let fileSize = 0;
      let width: number | null = null;
      let height: number | null = null;
      let sha256: string | null = null;
      let fileFormat = 'UNKNOWN';
      let mimeType = 'image/jpeg';

      if (fullPath) {
        const disk = inspectDiskImageFile(fullPath);
        if (disk.exists && disk.validImage) {
          verificationStatus = 'verified';
          mappingStatus = 'mapped_verified';
          fileSize = disk.byteSize;
          width = disk.width;
          height = disk.height;
          sha256 = disk.sha256;
          fileFormat = disk.fileFormat;
          mimeType = disk.mimeType;
          builtinOfficialScansVerified++;
          totalBytesOnDisk += disk.byteSize;
          cardHasVerifiedPrimary = true;
        } else {
          verificationStatus = !disk.exists
            ? 'failed_missing_file'
            : disk.byteSize === 0
              ? 'failed_zero_bytes'
              : 'failed_invalid_format';
          const msg = disk.error || `Built-in official scan "${builtin.imageUrl}" missing or unreadable.`;
          itemIssues.push(msg);
          issues.push({
            kind: !disk.exists ? 'missing_file' : 'invalid_image_format',
            severity: 'error',
            cardId: card.id,
            fileName: builtin.fileName,
            detail: msg,
          });
        }
      } else {
        itemIssues.push('Built-in image URL escaped public/ directory.');
      }

      const migStatus: CardImageMigrationStatus =
        migRec?.storageCategory === 'builtin_official_scan' && migRec.status === 'migrated_verified'
          ? 'migrated_verified'
          : 'builtin_registered';
      if (migStatus === 'migrated_verified') migratedToPermanentCount++;

      const recKey = `builtin:${card.id}`;
      trackSha(sha256, recKey);

      records.push({
        recordKey: recKey,
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        rarity: card.rarity,
        variantEdition,
        subtype: card.subtype,
        originalFileName: builtin.fileName,
        storedFileName: path.basename(builtin.imageUrl),
        assetId: null,
        storageCategory: 'builtin_official_scan',
        storageProvider: 'builtin_public_assets',
        storageLocation: fullPath || builtin.imageUrl,
        imageUrl: builtin.imageUrl,
        permanentUrl: migRec?.permanentUrl ?? builtin.imageUrl,
        fileFormat,
        mimeType,
        fileSize,
        width,
        height,
        sha256,
        mappingStatus,
        verificationStatus,
        migrationStatus: migStatus,
        publishedVersion: null,
        updatedAt: 0,
        issues: itemIssues,
      });
    }

    // C. Unpublished Shared Draft (if distinct from Published)
    const hasDistinctDraft = Boolean(
      draftEntry &&
        !draftEntry.archived &&
        (!pubEntry || draftEntry.assetId !== pubEntry.assetId || draftEntry.contentHash !== pubEntry.contentHash)
    );
    if (hasDistinctDraft && draftEntry) {
      unpublishedDraftsCount++;
      const assetRec = assetsIndex[draftEntry.assetId];
      const itemIssues: string[] = ['Unpublished shared draft — press IMPORT TO GAME to publish globally.'];
      let verificationStatus: CardImageInventoryRecord['verificationStatus'] = 'failed_missing_file';
      let fileSize = draftEntry.byteSize || assetRec?.byteSize || 0;
      let width: number | null = draftEntry.width ?? assetRec?.width ?? null;
      let height: number | null = draftEntry.height ?? assetRec?.height ?? null;
      let sha256: string | null = assetRec?.sha256 ?? draftEntry.contentHash ?? null;
      let fileFormat = 'UNKNOWN';
      let mimeType: string = draftEntry.mimeType || assetRec?.mimeType || 'image/jpeg';
      let storedFileName = assetRec?.storedFileName || '';
      let storageLocation = '(missing asset record)';

      if (assetRec) {
        referencedStoredFileNames.add(assetRec.storedFileName);
        try {
          const fullPath = safeResolveInDir(assetsDir, assetRec.storedFileName);
          storageLocation = fullPath;
          const disk = inspectDiskImageFile(fullPath);
          if (disk.exists && disk.validImage) {
            verificationStatus = 'verified';
            fileSize = disk.byteSize;
            width = disk.width ?? width;
            height = disk.height ?? height;
            sha256 = disk.sha256;
            fileFormat = disk.fileFormat;
            mimeType = disk.mimeType;
          } else {
            verificationStatus = !disk.exists ? 'failed_missing_file' : 'failed_invalid_format';
            itemIssues.push(disk.error || 'Draft binary missing or invalid.');
          }
        } catch {
          verificationStatus = 'failed_unreadable';
        }
      }

      records.push({
        recordKey: `draft:${card.id}`,
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        rarity: card.rarity,
        variantEdition,
        subtype: card.subtype,
        originalFileName: draftEntry.fileName || assetRec?.originalFileName || storedFileName,
        storedFileName,
        assetId: draftEntry.assetId,
        storageCategory: 'unpublished_shared_draft',
        storageProvider: 'local_cms_disk',
        storageLocation,
        imageUrl: draftEntry.draftUrl || assetRec?.draftUrl || null,
        permanentUrl: null,
        fileFormat,
        mimeType,
        fileSize,
        width,
        height,
        sha256,
        mappingStatus: verificationStatus === 'verified' ? 'mapped_unverified' : 'broken_mapping',
        verificationStatus,
        migrationStatus: 'pending',
        publishedVersion: null,
        updatedAt: draftEntry.updatedAt || 0,
        issues: itemIssues,
      });
    }

    if (cardHasVerifiedPrimary) {
      cardsWithArtwork++;
    } else if (!pubEntry && !builtin) {
      cardsUsingPlaceholder++;
      records.push({
        recordKey: `placeholder:${card.id}`,
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        rarity: card.rarity,
        variantEdition,
        subtype: card.subtype,
        originalFileName: '',
        storedFileName: '',
        assetId: null,
        storageCategory: 'placeholder',
        storageProvider: 'local_cms_disk',
        storageLocation: 'Procedural fallback card face',
        imageUrl: null,
        permanentUrl: null,
        fileFormat: 'NONE',
        mimeType: '',
        fileSize: 0,
        width: null,
        height: null,
        sha256: null,
        mappingStatus: 'missing_artwork',
        verificationStatus: 'placeholder',
        migrationStatus: 'not_migrated',
        publishedVersion: null,
        updatedAt: 0,
        issues: [],
      });
    }
  }

  // D. Scan `.data/cms/assets/` for unregistered or unmapped card-artwork disk files (NEVER auto-delete!)
  const indexedCardAssetsByFile = new Map<string, CmsAssetRecord>();
  const indexedNonCardFileNames = new Set<string>();
  for (const asset of Object.values(assetsIndex)) {
    if (asset.category === 'card_artwork') {
      indexedCardAssetsByFile.set(asset.storedFileName, asset);
    } else {
      indexedNonCardFileNames.add(asset.storedFileName);
    }
  }

  let unregisteredDiskFilesCount = 0;
  try {
    const diskEntries = fs.readdirSync(assetsDir);
    for (const fileName of diskEntries) {
      if (fileName.endsWith('.tmp')) continue;
      if (referencedStoredFileNames.has(fileName) || indexedNonCardFileNames.has(fileName)) continue;

      const fullPath = safeResolveInDir(assetsDir, fileName);
      const indexedAsset = indexedCardAssetsByFile.get(fileName);
      const disk = inspectDiskImageFile(fullPath);
      if (!disk.exists) continue;

      unregisteredDiskFilesCount++;
      const isIndexedUnmapped = Boolean(indexedAsset);
      const issueDetail = isIndexedUnmapped
        ? `CMS card artwork asset "${indexedAsset!.id}" (${indexedAsset!.originalFileName}) exists on disk but is not mapped in published.json or draft.json.`
        : `File "${fileName}" exists in cms/assets/ on disk but is not registered in assets-index.json.`;

      issues.push({
        kind: isIndexedUnmapped ? 'storage_without_db' : 'unregistered_disk_file',
        severity: 'warning',
        cardId: indexedAsset?.assignedTargetId ?? null,
        assetId: indexedAsset?.id ?? null,
        fileName,
        sha256: disk.sha256 ?? undefined,
        detail: issueDetail,
      });

      const recKey = `unregistered:${fileName}`;
      trackSha(disk.sha256, recKey);

      records.push({
        recordKey: recKey,
        cardId: indexedAsset?.assignedTargetId ?? null,
        cardNumber: indexedAsset?.assignedTargetId ?? 'UNMAPPED',
        cardName: indexedAsset?.name || fileName,
        setCode: 'UNMAPPED',
        rarity: '-',
        variantEdition: 'Unmapped Storage File',
        subtype: 'unmapped',
        originalFileName: indexedAsset?.originalFileName || fileName,
        storedFileName: fileName,
        assetId: indexedAsset?.id ?? null,
        storageCategory: 'unregistered_disk_file',
        storageProvider: 'local_cms_disk',
        storageLocation: fullPath,
        imageUrl: indexedAsset?.publicUrl ?? null,
        permanentUrl: null,
        fileFormat: disk.fileFormat,
        mimeType: disk.mimeType,
        fileSize: disk.byteSize,
        width: disk.width,
        height: disk.height,
        sha256: disk.sha256,
        mappingStatus: 'unmapped_storage_file',
        verificationStatus: disk.validImage ? 'verified' : 'failed_invalid_format',
        migrationStatus: 'not_migrated',
        publishedVersion: null,
        updatedAt: indexedAsset?.updatedAt ?? indexedAsset?.createdAt ?? 0,
        issues: [issueDetail],
      });
    }
  } catch {
    // ignore unreadable directory edge case
  }

  // E. Flag duplicate SHA-256 checksums across distinct image records (warning only, never auto-delete)
  let duplicateSha256GroupsCount = 0;
  for (const [sha, keys] of sha256ToRecordKeys.entries()) {
    if (keys.length > 1) {
      duplicateSha256GroupsCount++;
      issues.push({
        kind: 'duplicate_sha256',
        severity: 'warning',
        sha256: sha,
        detail: `Duplicate image content (SHA-256 ${sha.slice(0, 12)}…) shared across ${keys.length} records: ${keys.slice(0, 5).join(', ')}${keys.length > 5 ? '…' : ''}.`,
      });
    }
  }

  const brokenOrMissingCount = records.filter(
    (r) =>
      r.storageCategory !== 'placeholder' &&
      r.verificationStatus !== 'verified' &&
      r.verificationStatus !== 'unverified'
  ).length;

  return {
    generatedAt: Date.now(),
    publishedVersion: pub.version,
    formatVersion: BACKUP_FORMAT_VERSION,
    storageStatus,
    summary: {
      totalCatalogCards: allCards.length,
      publishedSharedArtCount,
      publishedSharedArtVerified,
      builtinOfficialScansCount,
      builtinOfficialScansVerified,
      unpublishedDraftsCount,
      totalActiveImages: publishedSharedArtCount + builtinOfficialScansCount,
      totalVerifiedImages: publishedSharedArtVerified + builtinOfficialScansVerified,
      cardsWithArtwork,
      cardsUsingPlaceholder,
      unregisteredDiskFilesCount,
      duplicateSha256GroupsCount,
      brokenOrMissingCount,
      migratedToPermanentCount,
      migrationFailedCount,
      totalBytesOnDisk,
    },
    records,
    issues,
  };
}

// ============================================================================
// 2. AUTOMATED COMPLETE LIBRARY VERIFICATION ("VERIFY COMPLETE CARD LIBRARY")
// ============================================================================

export function verifyCompleteCardLibrary(): CardLibraryVerificationReport {
  const started = Date.now();
  const inv = buildCardLibraryInventory();

  const publishedRecs = inv.records.filter((r) => r.storageCategory === 'published_shared_art');
  const builtinRecs = inv.records.filter((r) => r.storageCategory === 'builtin_official_scan');
  const draftRecs = inv.records.filter((r) => r.storageCategory === 'unpublished_shared_draft');

  const failures: CardLibraryVerificationReport['failures'] = [];
  for (const rec of [...publishedRecs, ...builtinRecs, ...draftRecs]) {
    if (rec.verificationStatus !== 'verified') {
      failures.push({
        cardId: rec.cardId,
        cardNumber: rec.cardNumber,
        cardName: rec.cardName,
        storageCategory: rec.storageCategory,
        fileName: rec.originalFileName || rec.storedFileName || '(none)',
        reason: rec.issues.join(' ') || rec.verificationStatus,
      });
    }
  }

  const pubFailed = publishedRecs.filter((r) => r.verificationStatus !== 'verified').length;
  const builtinFailed = builtinRecs.filter((r) => r.verificationStatus !== 'verified').length;
  const draftFailed = draftRecs.filter((r) => r.verificationStatus !== 'verified').length;
  const draftVerified = draftRecs.length - draftFailed;

  const overallPassed =
    pubFailed === 0 &&
    builtinFailed === 0 &&
    inv.summary.builtinOfficialScansVerified === Object.keys(OFFICIAL_CARD_ARTWORK_MANIFEST).length &&
    inv.storageStatus.connectionStatus !== 'error';

  return {
    verifiedAt: Date.now(),
    durationMs: Date.now() - started,
    publishedVersion: inv.publishedVersion,
    overallPassed,
    publishedSharedArt: {
      expectedRegistered: publishedRecs.length,
      verifiedOnStorage: inv.summary.publishedSharedArtVerified,
      failedCount: pubFailed,
    },
    builtinOfficialScans: {
      expectedRegistered: Object.keys(OFFICIAL_CARD_ARTWORK_MANIFEST).length,
      verifiedOnDisk: inv.summary.builtinOfficialScansVerified,
      failedCount: builtinFailed,
    },
    unpublishedDrafts: {
      expectedRegistered: draftRecs.length,
      verifiedOnStorage: draftVerified,
      failedCount: draftFailed,
    },
    unregisteredDiskFiles: inv.summary.unregisteredDiskFilesCount,
    duplicateChecksumGroups: inv.summary.duplicateSha256GroupsCount,
    totalImagesChecked: publishedRecs.length + builtinRecs.length,
    totalImagesVerified: inv.summary.publishedSharedArtVerified + inv.summary.builtinOfficialScansVerified,
    totalBytesVerified: inv.summary.totalBytesOnDisk,
    storageHealth: inv.storageStatus,
    failures,
    issues: inv.issues,
  };
}

// ============================================================================
// 3. CENTRAL CARD IMAGE REGISTRY PAYLOAD (SINGLE SOURCE OF TRUTH)
// ============================================================================

export function buildCentralCardImageRegistryPayload(): CentralCardImageRegistryPayload {
  const inv = buildCardLibraryInventory();
  const attributionMap = loadRecoveryAttributionMap();
  const entries: Record<string, CentralCardImageRegistryEntry> = {};

  // Register all 42 Built-In Official Scans first
  for (const rec of inv.records) {
    if (rec.storageCategory !== 'builtin_official_scan' || !rec.cardId || !rec.imageUrl) continue;
    entries[rec.cardId] = {
      cardId: rec.cardId,
      cardNumber: rec.cardNumber,
      setCode: rec.setCode,
      storageCategory: 'builtin_official_scan',
      storageProvider: rec.storageProvider,
      imageUrl: rec.imageUrl,
      fallbackUrl: null,
      fileName: rec.originalFileName,
      mimeType: rec.mimeType,
      byteSize: rec.fileSize,
      width: rec.width,
      height: rec.height,
      sha256: rec.sha256,
      verified: rec.verificationStatus === 'verified',
      migrationStatus: rec.migrationStatus,
      publishedVersion: null,
      updatedAt: rec.updatedAt,
      originSource: 'builtin_official_scan',
      originalFolderPath: 'public/assets/aistudio',
      sourceWebsite: 'Built-In Official Scan',
      sourcePageUrl: null,
      attributionNote: 'Official built-in high-resolution card scan bundled with Legends of Equestria.',
      retrievedAt: null,
      importedAt: rec.updatedAt,
      approvalStatus: 'approved',
      integrationStatus: rec.verificationStatus === 'verified' ? 'IMPORTED — VERIFIED IN GAME' : 'UNVERIFIED',
    };
  }

  // Published Shared Art takes authoritative precedence while keeping built-in scan as fallbackUrl if present
  for (const rec of inv.records) {
    if (rec.storageCategory !== 'published_shared_art' || !rec.cardId || !rec.imageUrl) continue;
    const prevBuiltin = entries[rec.cardId];
    const attr = attributionMap[rec.cardId];
    const originSource = attr?.originSource || 'published_shared_art';
    entries[rec.cardId] = {
      cardId: rec.cardId,
      cardNumber: rec.cardNumber,
      setCode: rec.setCode,
      storageCategory: 'published_shared_art',
      storageProvider: rec.storageProvider,
      imageUrl: rec.imageUrl,
      fallbackUrl: prevBuiltin?.imageUrl ?? null,
      fileName: rec.originalFileName,
      mimeType: rec.mimeType,
      byteSize: rec.fileSize,
      width: rec.width,
      height: rec.height,
      sha256: rec.sha256,
      verified: rec.verificationStatus === 'verified',
      migrationStatus: rec.migrationStatus,
      publishedVersion: rec.publishedVersion,
      updatedAt: rec.updatedAt,
      originSource,
      originalFolderPath: attr?.originalFolderPath ?? null,
      sourceWebsite: attr?.sourceWebsite ?? 'Published Shared Art Library',
      sourcePageUrl: attr?.sourcePageUrl ?? null,
      attributionNote: attr?.attributionNote ?? null,
      retrievedAt: attr?.retrievedAt ?? null,
      importedAt: attr?.importedAt ?? rec.updatedAt,
      approvalStatus: attr?.approvalStatus ?? 'approved',
      integrationStatus:
        attr?.verificationStatus ??
        (rec.verificationStatus === 'verified' ? 'IMPORTED — VERIFIED IN GAME' : 'UNVERIFIED'),
    };
  }

  const originCounts = {
    builtin_official_scan: 0,
    published_shared_art: 0,
    pc_folder_restored: 0,
    ponyrec_recovered: 0,
    kayou_wiki_recovered: 0,
    manual_upload: 0,
  };
  for (const entry of Object.values(entries)) {
    const src = entry.originSource || 'published_shared_art';
    if (src in originCounts) {
      originCounts[src as keyof typeof originCounts]++;
    }
  }

  const storageStatus: CentralCardImageRegistryPayload['storageStatus'] =
    inv.storageStatus.connectionStatus === 'error'
      ? 'error'
      : inv.storageStatus.connectionStatus === 'degraded'
        ? 'degraded'
        : inv.storageStatus.connectionStatus === 'local_disk_only'
          ? 'local_disk_only'
          : 'healthy';

  return {
    publishedVersion: inv.publishedVersion,
    generatedAt: inv.generatedAt,
    storageStatus,
    storageError: inv.storageStatus.lastError,
    summary: {
      totalCatalogCards: inv.summary.totalCatalogCards,
      publishedSharedArt: inv.summary.publishedSharedArtCount,
      builtinOfficialScans: inv.summary.builtinOfficialScansCount,
      totalRegisteredImages: Object.keys(entries).length,
      originCounts,
    },
    entries,
  };
}

// ============================================================================
// 4. MANIFEST EXPORT (JSON & CSV)
// ============================================================================

export function buildCardLibraryManifestExport(format: 'json' | 'csv'): {
  fileName: string;
  mimeType: string;
  content: string;
} {
  const inv = buildCardLibraryInventory();
  const stamp = new Date(inv.generatedAt).toISOString().replace(/[:.]/g, '-');
  if (format === 'csv') {
    const headers = [
      'recordKey',
      'cardId',
      'cardNumber',
      'cardName',
      'setCode',
      'rarity',
      'variantEdition',
      'subtype',
      'storageCategory',
      'storageProvider',
      'originalFileName',
      'storedFileName',
      'imageUrl',
      'fileFormat',
      'fileSize',
      'width',
      'height',
      'sha256',
      'mappingStatus',
      'verificationStatus',
      'migrationStatus',
      'publishedVersion',
      'issues',
    ];
    const lines = [headers.join(',')];
    for (const r of inv.records) {
      lines.push(
        [
          r.recordKey,
          r.cardId,
          r.cardNumber,
          r.cardName,
          r.setCode,
          r.rarity,
          r.variantEdition,
          r.subtype,
          r.storageCategory,
          r.storageProvider,
          r.originalFileName,
          r.storedFileName,
          r.imageUrl,
          r.fileFormat,
          r.fileSize,
          r.width,
          r.height,
          r.sha256,
          r.mappingStatus,
          r.verificationStatus,
          r.migrationStatus,
          r.publishedVersion,
          r.issues.join(' | '),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    return {
      fileName: `legends-of-equestria-card-library-manifest-${stamp}.csv`,
      mimeType: 'text/csv; charset=utf-8',
      content: lines.join('\n'),
    };
  }

  return {
    fileName: `legends-of-equestria-card-library-manifest-${stamp}.json`,
    mimeType: 'application/json; charset=utf-8',
    content: JSON.stringify(inv, null, 2),
  };
}

// ============================================================================
// 5. STREAMING / CHUNKED DOWNLOADABLE ZIP BACKUP ENGINE (SINGLE & MULTI-PART)
// ============================================================================

interface BackupPackagedFileSpec {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  rarity: string;
  variantEdition: string;
  storageCategory: 'published_shared_art' | 'builtin_official_scan';
  assetId: string | null;
  originalFileName: string;
  storedFileName: string;
  diskPath: string;
  archiveRelPath: string; // e.g. Published_Shared_Art/BP01-CR01__scan.jpg
  mimeType: string;
  fileFormat: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  sha256: string;
  publishedVersion: number | null;
  updatedAt: number;
}

function readBackupHistoryRaw(): CardLibraryBackupHistoryRecord[] {
  return readJsonOrFallback<CardLibraryBackupHistoryRecord[]>(getBackupHistoryPath(), []);
}

function saveBackupHistoryRaw(records: CardLibraryBackupHistoryRecord[]): void {
  writeFileAtomic(getBackupHistoryPath(), JSON.stringify(records.slice(0, MAX_BACKUP_HISTORY), null, 2));
}

export function listCardLibraryBackups(): CardLibraryBackupHistoryRecord[] {
  const dir = getCardLibraryBackupsDir();
  return readBackupHistoryRaw().map((rec) => {
    const allPartsPresent =
      rec.parts.length > 0 &&
      rec.parts.every((p) => {
        try {
          const full = safeResolveInDir(dir, p.fileName);
          return fs.existsSync(full) && fs.statSync(full).size > 0;
        } catch {
          return false;
        }
      });
    return {
      ...rec,
      localFileAvailable: allPartsPresent,
    };
  });
}

export function getCardLibraryBackupJob(jobId: string): CardLibraryBackupJob | null {
  return activeBackupJobs.get(jobId)?.job ?? null;
}

export function cancelCardLibraryBackupJob(jobId: string): { ok: boolean; job: CardLibraryBackupJob | null } {
  const ctrl = activeBackupJobs.get(jobId);
  if (!ctrl) return { ok: false, job: null };
  if (ctrl.job.status !== 'running') return { ok: true, job: ctrl.job };

  ctrl.cancelRequested = true;
  ctrl.job.cancelled = true;
  ctrl.job.status = 'cancelled';
  ctrl.job.phase = 'cancelled';
  ctrl.job.currentOperation = 'Cancelled safely by developer — zero card library files were modified or deleted.';
  ctrl.job.updatedAt = Date.now();
  ctrl.job.completedAt = Date.now();

  try {
    ctrl.activeArchive?.abort();
  } catch {
    // ignore abort error
  }
  for (const tmp of ctrl.tempFiles) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      // ignore cleanup
    }
  }
  return { ok: true, job: ctrl.job };
}

function buildManifestFilesForArchive(
  inventory: CardLibraryInventoryReport,
  verification: CardLibraryVerificationReport,
  packagedFiles: BackupPackagedFileSpec[],
  meta: {
    backupId: string;
    backupName: string;
    createdAt: number;
    createdBy: string;
    reason: string;
    mode: CardLibraryBackupMode;
    partNumber: number;
    totalParts: number;
    warnings: string[];
  }
): Array<{ zipPath: string; content: string }> {
  ensureCardDbLoaded();
  const allCards = cardDB.getAllCards();
  const importHistory = listDevImportHistory();
  const cmsVersions = listCmsPublishVersions();

  const completeManifest = {
    formatVersion: BACKUP_FORMAT_VERSION,
    backupId: meta.backupId,
    backupName: meta.backupName,
    createdAt: new Date(meta.createdAt).toISOString(),
    createdAtEpoch: meta.createdAt,
    createdBy: meta.createdBy,
    appVersion: getAppVersion(),
    publishedVersion: inventory.publishedVersion,
    mode: meta.mode,
    partNumber: meta.partNumber,
    totalParts: meta.totalParts,
    counts: {
      totalCatalogCards: allCards.length,
      publishedSharedArtInLibrary: inventory.summary.publishedSharedArtCount,
      builtinOfficialScansInLibrary: inventory.summary.builtinOfficialScansCount,
      packagedImagesInThisPart: packagedFiles.length,
      packagedPublishedInThisPart: packagedFiles.filter((f) => f.storageCategory === 'published_shared_art').length,
      packagedBuiltinInThisPart: packagedFiles.filter((f) => f.storageCategory === 'builtin_official_scan').length,
    },
    files: packagedFiles.map((f) => ({
      cardId: f.cardId,
      cardNumber: f.cardNumber,
      cardName: f.cardName,
      setCode: f.setCode,
      rarity: f.rarity,
      variantEdition: f.variantEdition,
      storageCategory: f.storageCategory,
      assetId: f.assetId,
      originalFileName: f.originalFileName,
      storedFileName: f.storedFileName,
      archiveEntryPath: `${BACKUP_ROOT_FOLDER}/${f.archiveRelPath}`,
      relativePath: f.archiveRelPath,
      mimeType: f.mimeType,
      fileFormat: f.fileFormat,
      byteSize: f.byteSize,
      width: f.width,
      height: f.height,
      sha256: f.sha256,
      publishedVersion: f.publishedVersion,
      updatedAt: f.updatedAt,
    })),
  };

  const manifestCsvLines = [
    'cardId,cardNumber,cardName,setCode,rarity,variantEdition,storageCategory,originalFileName,relativePath,fileFormat,byteSize,width,height,sha256,publishedVersion',
    ...packagedFiles.map((f) =>
      [
        f.cardId,
        f.cardNumber,
        f.cardName,
        f.setCode,
        f.rarity,
        f.variantEdition,
        f.storageCategory,
        f.originalFileName,
        f.archiveRelPath,
        f.fileFormat,
        f.byteSize,
        f.width,
        f.height,
        f.sha256,
        f.publishedVersion,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const mappings = packagedFiles.reduce<Record<string, {
    cardId: string;
    cardNumber: string;
    storageCategory: string;
    relativePath: string;
    originalFileName: string;
    sha256: string;
    assetId: string | null;
  }>>((acc, f) => {
    const key = f.storageCategory === 'published_shared_art' ? f.cardId : `builtin:${f.cardId}`;
    acc[key] = {
      cardId: f.cardId,
      cardNumber: f.cardNumber,
      storageCategory: f.storageCategory,
      relativePath: f.archiveRelPath,
      originalFileName: f.originalFileName,
      sha256: f.sha256,
      assetId: f.assetId,
    };
    return acc;
  }, {});

  const cardMetaCsvLines = [
    'id,cardNumber,name,setCode,rarity,subtype,harmonyCost,inspiration,keywords',
    ...allCards.map((c) =>
      [c.id, c.cardNumber, c.name, c.setCode, c.rarity, c.subtype, c.harmonyCost, c.inspiration, c.keywords.join('; ')]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const checksumsJson = packagedFiles.reduce<Record<string, { sha256: string; byteSize: number; cardId: string; storageCategory: string }>>(
    (acc, f) => {
      acc[f.archiveRelPath] = {
        sha256: f.sha256,
        byteSize: f.byteSize,
        cardId: f.cardId,
        storageCategory: f.storageCategory,
      };
      return acc;
    },
    {}
  );

  const checksumsTxt = packagedFiles
    .map((f) => `${f.sha256}  ${BACKUP_ROOT_FOLDER}/${f.archiveRelPath}`)
    .join('\n');

  const backupInfo = {
    formatVersion: BACKUP_FORMAT_VERSION,
    backupId: meta.backupId,
    backupName: meta.backupName,
    createdAt: new Date(meta.createdAt).toISOString(),
    createdBy: meta.createdBy,
    reason: meta.reason,
    appVersion: getAppVersion(),
    storageProvider: inventory.storageStatus.activeProvider,
    storageConnectionStatus: inventory.storageStatus.connectionStatus,
    mode: meta.mode,
    partNumber: meta.partNumber,
    totalParts: meta.totalParts,
    expectedCounts: {
      publishedSharedArt: inventory.summary.publishedSharedArtCount,
      builtinOfficialScans: inventory.summary.builtinOfficialScansCount,
      totalActiveImages: inventory.summary.totalActiveImages,
    },
    actualPackagedCounts: {
      totalInPart: packagedFiles.length,
      publishedInPart: packagedFiles.filter((f) => f.storageCategory === 'published_shared_art').length,
      builtinInPart: packagedFiles.filter((f) => f.storageCategory === 'builtin_official_scan').length,
    },
    warnings: meta.warnings,
    restoreInstructions:
      'Upload this ZIP file inside Legends of Equestria -> Developer Mode -> Config Backups & Restore -> Restore Card Library From Backup.',
  };

  return [
    { zipPath: `${BACKUP_ROOT_FOLDER}/manifests/complete_manifest.json`, content: JSON.stringify(completeManifest, null, 2) },
    { zipPath: `${BACKUP_ROOT_FOLDER}/manifests/complete_manifest.csv`, content: manifestCsvLines.join('\n') },
    { zipPath: `${BACKUP_ROOT_FOLDER}/manifests/card_to_image_mappings.json`, content: JSON.stringify(mappings, null, 2) },
    {
      zipPath: `${BACKUP_ROOT_FOLDER}/manifests/card_metadata_export.json`,
      content: JSON.stringify(
        allCards.map((c) => ({
          id: c.id,
          cardNumber: c.cardNumber,
          name: c.name,
          setCode: c.setCode,
          rarity: c.rarity,
          subtype: c.subtype,
          harmonyCost: c.harmonyCost,
          inspiration: c.inspiration,
          keywords: c.keywords,
          rawEffectText: c.rawEffectText,
        })),
        null,
        2
      ),
    },
    { zipPath: `${BACKUP_ROOT_FOLDER}/manifests/card_metadata_export.csv`, content: cardMetaCsvLines.join('\n') },
    { zipPath: `${BACKUP_ROOT_FOLDER}/manifests/image_inventory.json`, content: JSON.stringify(inventory, null, 2) },
    {
      zipPath: `${BACKUP_ROOT_FOLDER}/manifests/recovery_attribution_records.json`,
      content: JSON.stringify(
        {
          exportedAt: new Date(meta.createdAt).toISOString(),
          recordsByCardId: loadRecoveryAttributionMap(),
        },
        null,
        2
      ),
    },
    {
      zipPath: `${BACKUP_ROOT_FOLDER}/import_history/artwork_import_history.json`,
      content: JSON.stringify(
        {
          exportedAt: new Date(meta.createdAt).toISOString(),
          importBatches: importHistory,
          originalFileNames: packagedFiles.map((f) => ({
            cardId: f.cardId,
            storageCategory: f.storageCategory,
            originalFileName: f.originalFileName,
            storedFileName: f.storedFileName,
            sha256: f.sha256,
          })),
        },
        null,
        2
      ),
    },
    {
      zipPath: `${BACKUP_ROOT_FOLDER}/import_history/cms_publish_versions.json`,
      content: JSON.stringify(cmsVersions, null, 2),
    },
    { zipPath: `${BACKUP_ROOT_FOLDER}/verification/sha256_checksums.json`, content: JSON.stringify(checksumsJson, null, 2) },
    { zipPath: `${BACKUP_ROOT_FOLDER}/verification/sha256_checksums.txt`, content: checksumsTxt },
    { zipPath: `${BACKUP_ROOT_FOLDER}/verification/verification_report.json`, content: JSON.stringify(verification, null, 2) },
    { zipPath: `${BACKUP_ROOT_FOLDER}/backup_info/backup_info.json`, content: JSON.stringify(backupInfo, null, 2) },
  ];
}

async function writeStreamingZipPart(
  targetZipPath: string,
  files: BackupPackagedFileSpec[],
  metadataFiles: Array<{ zipPath: string; content: string }>,
  ctrl: ActiveBackupJobControl | null,
  basePackagedCount: number,
  basePackagedBytes: number
): Promise<{ byteSize: number; sha256: string }> {
  const tmpPath = `${targetZipPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  if (ctrl) ctrl.tempFiles.push(tmpPath);

  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(tmpPath);
    // Images (JPEG/PNG/WebP) are already compressed; store level 1 gives fast streaming with minimal RAM/CPU overhead
    const archive = new ZipArchive({ zlib: { level: 1 } });
    if (ctrl) ctrl.activeArchive = archive;

    let finished = false;
    const fail = (err: Error) => {
      if (finished) return;
      finished = true;
      try {
        out.destroy();
      } catch {
        // ignore
      }
      reject(err);
    };

    out.on('close', () => {
      if (!finished) {
        finished = true;
        resolve();
      }
    });
    out.on('error', fail);
    archive.on('error', fail);
    archive.on('warning', (warn: ArchiverError) => {
      if (warn.code !== 'ENOENT') {
        ctrl?.job.warnings.push(warn.message);
      }
    });

    archive.pipe(out);

    let localCount = 0;
    let localBytes = 0;
    archive.on('entry', (entryData: EntryData) => {
      if (
        entryData.name.startsWith(`${BACKUP_ROOT_FOLDER}/Published_Shared_Art/`) ||
        entryData.name.startsWith(`${BACKUP_ROOT_FOLDER}/Built_In_Official_Scans/`)
      ) {
        localCount++;
        const f = files[localCount - 1];
        localBytes += f?.byteSize ?? 0;
        if (ctrl) {
          ctrl.job.packagedFiles = basePackagedCount + localCount;
          ctrl.job.packagedBytes = basePackagedBytes + localBytes;
          ctrl.job.currentFile = f?.originalFileName ?? entryData.name;
          ctrl.job.percent = Math.min(
            85,
            Math.round(10 + (ctrl.job.packagedFiles / Math.max(1, ctrl.job.totalFiles)) * 75)
          );
          ctrl.job.updatedAt = Date.now();
        }
      }
    });

    for (const f of files) {
      if (ctrl?.cancelRequested) {
        archive.abort();
        fail(new Error('CANCELLED'));
        return;
      }
      archive.file(f.diskPath, { name: `${BACKUP_ROOT_FOLDER}/${f.archiveRelPath}` });
    }

    for (const mf of metadataFiles) {
      archive.append(mf.content, { name: mf.zipPath });
    }

    void archive.finalize();
  });

  if (ctrl?.cancelRequested) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    throw new Error('CANCELLED');
  }

  fs.renameSync(tmpPath, targetZipPath);
  const stat = fs.statSync(targetZipPath);

  // Stream-hash the completed ZIP so large archives don't consume unnecessary RAM
  const sha256 = await new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fs.createReadStream(targetZipPath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', () => resolve(hash.digest('hex')));
    rs.on('error', reject);
  });

  return { byteSize: stat.size, sha256 };
}

function verifyGeneratedZipPart(
  zipPath: string,
  expectedFiles: BackupPackagedFileSpec[]
): { ok: boolean; verifiedImageCount: number; errors: string[] } {
  const errors: string[] = [];
  let verifiedImageCount = 0;
  try {
    const zip = new AdmZip(zipPath);
    const entriesByName = new Map<string, AdmZip.IZipEntry>();
    for (const e of zip.getEntries()) {
      entriesByName.set(e.entryName, e);
    }

    const requiredMeta = [
      `${BACKUP_ROOT_FOLDER}/manifests/complete_manifest.json`,
      `${BACKUP_ROOT_FOLDER}/manifests/complete_manifest.csv`,
      `${BACKUP_ROOT_FOLDER}/manifests/card_to_image_mappings.json`,
      `${BACKUP_ROOT_FOLDER}/manifests/card_metadata_export.json`,
      `${BACKUP_ROOT_FOLDER}/manifests/image_inventory.json`,
      `${BACKUP_ROOT_FOLDER}/import_history/artwork_import_history.json`,
      `${BACKUP_ROOT_FOLDER}/verification/sha256_checksums.json`,
      `${BACKUP_ROOT_FOLDER}/verification/verification_report.json`,
      `${BACKUP_ROOT_FOLDER}/backup_info/backup_info.json`,
    ];
    for (const reqPath of requiredMeta) {
      const entry = entriesByName.get(reqPath);
      if (!entry || entry.header.size <= 0) {
        errors.push(`Missing or empty required metadata file in ZIP: ${reqPath}`);
      }
    }

    for (const f of expectedFiles) {
      const zipName = `${BACKUP_ROOT_FOLDER}/${f.archiveRelPath}`;
      const entry = entriesByName.get(zipName);
      if (!entry) {
        errors.push(`Missing image file in ZIP: ${f.archiveRelPath}`);
        continue;
      }
      if (entry.header.size !== f.byteSize) {
        errors.push(`Byte size mismatch in ZIP for ${f.archiveRelPath} (expected ${f.byteSize}, got ${entry.header.size}).`);
        continue;
      }
      verifiedImageCount++;
    }

    return { ok: errors.length === 0, verifiedImageCount, errors };
  } catch (err) {
    errors.push(`ZIP integrity check failed: ${err instanceof Error ? err.message : 'Corrupted ZIP archive.'}`);
    return { ok: false, verifiedImageCount, errors };
  }
}

async function executeBackupJobInternal(
  ctrl: ActiveBackupJobControl,
  options: {
    mode: CardLibraryBackupMode;
    maxPartSizeMb: number;
    reason: string;
    automatic: boolean;
    actor: string;
  }
): Promise<CardLibraryBackupHistoryRecord> {
  const { job } = ctrl;
  try {
    job.phase = 'discovering';
    job.currentOperation = 'Scanning Published Shared Art and all 42 Built-In Official Scans on disk...';
    job.percent = 5;
    job.updatedAt = Date.now();

    const inventory = buildCardLibraryInventory();
    const verification = verifyCompleteCardLibrary();

    if (ctrl.cancelRequested) throw new Error('CANCELLED');

    const packagedFiles: BackupPackagedFileSpec[] = [];
    const seenZipPaths = new Set<string>();

    for (const rec of inventory.records) {
      if (rec.storageCategory !== 'published_shared_art' && rec.storageCategory !== 'builtin_official_scan') {
        continue;
      }
      if (!rec.cardId) continue;
      if (rec.verificationStatus !== 'verified' || !rec.sha256) {
        job.warnings.push(
          `Skipped unverified ${rec.storageCategory} image for ${rec.cardNumber} (${rec.cardName}): ${rec.issues.join(' ') || rec.verificationStatus}`
        );
        continue;
      }
      const folder = rec.storageCategory === 'published_shared_art' ? 'Published_Shared_Art' : 'Built_In_Official_Scans';
      const safeBase = sanitizeFileSegment(rec.originalFileName || rec.storedFileName || `${rec.cardId}.jpg`, 96);
      let candidateRel = `${folder}/${sanitizeFileSegment(rec.cardId, 48)}__${safeBase}`;
      let suffix = 2;
      while (seenZipPaths.has(candidateRel)) {
        candidateRel = `${folder}/${sanitizeFileSegment(rec.cardId, 48)}__${suffix}_${safeBase}`;
        suffix++;
      }
      seenZipPaths.add(candidateRel);

      packagedFiles.push({
        cardId: rec.cardId,
        cardNumber: rec.cardNumber,
        cardName: rec.cardName,
        setCode: rec.setCode,
        rarity: rec.rarity,
        variantEdition: rec.variantEdition,
        storageCategory: rec.storageCategory,
        assetId: rec.assetId,
        originalFileName: rec.originalFileName || safeBase,
        storedFileName: rec.storedFileName || safeBase,
        diskPath: rec.storageLocation,
        archiveRelPath: candidateRel,
        mimeType: rec.mimeType,
        fileFormat: rec.fileFormat,
        byteSize: rec.fileSize,
        width: rec.width,
        height: rec.height,
        sha256: rec.sha256,
        publishedVersion: rec.publishedVersion,
        updatedAt: rec.updatedAt,
      });
    }

    job.discoveredFiles = packagedFiles.length;
    job.totalFiles = packagedFiles.length;
    job.totalBytes = packagedFiles.reduce((acc, f) => acc + f.byteSize, 0);
    job.percent = 10;
    job.phase = 'packaging';
    job.updatedAt = Date.now();

    // Partition files if multi-part mode is selected
    const maxPartBytes = Math.max(5, Math.min(500, options.maxPartSizeMb || 80)) * 1024 * 1024;
    const chunks: BackupPackagedFileSpec[][] = [];
    if (options.mode === 'multipart' && packagedFiles.length > 0) {
      let currentChunk: BackupPackagedFileSpec[] = [];
      let currentBytes = 0;
      for (const f of packagedFiles) {
        if (currentChunk.length > 0 && currentBytes + f.byteSize > maxPartBytes) {
          chunks.push(currentChunk);
          currentChunk = [];
          currentBytes = 0;
        }
        currentChunk.push(f);
        currentBytes += f.byteSize;
      }
      if (currentChunk.length > 0) chunks.push(currentChunk);
    } else {
      chunks.push(packagedFiles);
    }

    const now = Date.now();
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupId = `clb-${now}-${crypto.randomBytes(3).toString('hex')}`;
    const backupName = `Legends_of_Equestria_Card_Library_Backup_${stamp}`;
    const backupsDir = getCardLibraryBackupsDir();

    const parts: CardLibraryBackupPart[] = [];
    const createdPaths: string[] = [];
    let packagedSoFar = 0;
    let bytesSoFar = 0;

    for (let i = 0; i < chunks.length; i++) {
      if (ctrl.cancelRequested) throw new Error('CANCELLED');
      const partNum = i + 1;
      const chunk = chunks[i];
      const partFileName =
        chunks.length > 1
          ? `${backupId}_part_${String(partNum).padStart(2, '0')}_of_${String(chunks.length).padStart(2, '0')}.zip`
          : `${backupId}.zip`;
      const targetZipPath = safeResolveInDir(backupsDir, partFileName);

      job.currentOperation =
        chunks.length > 1
          ? `Streaming ZIP part ${partNum} of ${chunks.length} (${chunk.length} images)...`
          : `Streaming complete backup ZIP (${chunk.length} images + manifests + checksums)...`;
      job.updatedAt = Date.now();

      const metaFiles = buildManifestFilesForArchive(inventory, verification, chunk, {
        backupId,
        backupName,
        createdAt: now,
        createdBy: options.actor,
        reason: options.reason,
        mode: options.mode,
        partNumber: partNum,
        totalParts: chunks.length,
        warnings: [...job.warnings],
      });

      const written = await writeStreamingZipPart(targetZipPath, chunk, metaFiles, ctrl, packagedSoFar, bytesSoFar);
      createdPaths.push(targetZipPath);
      packagedSoFar += chunk.length;
      bytesSoFar += chunk.reduce((s, f) => s + f.byteSize, 0);

      parts.push({
        partNumber: partNum,
        totalParts: chunks.length,
        fileName: partFileName,
        byteSize: written.byteSize,
        sha256: written.sha256,
        imageCount: chunk.length,
      });
    }

    // Post-generation ZIP Verification BEFORE marking completed
    job.phase = 'verifying';
    job.currentOperation = 'Verifying ZIP structure, manifests, import history, and every packaged image count/size...';
    job.percent = 88;
    job.updatedAt = Date.now();

    let totalVerifiedInZip = 0;
    const verificationErrors: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const zipPath = createdPaths[i];
      const vRes = verifyGeneratedZipPart(zipPath, chunks[i]);
      totalVerifiedInZip += vRes.verifiedImageCount;
      verificationErrors.push(...vRes.errors);
      job.verifiedFiles = totalVerifiedInZip;
      job.percent = Math.min(99, 88 + Math.round(((i + 1) / Math.max(1, parts.length)) * 11));
      job.updatedAt = Date.now();
    }

    const expectedPublished = inventory.summary.publishedSharedArtCount;
    const expectedBuiltin = inventory.summary.builtinOfficialScansCount;
    const actualPublished = packagedFiles.filter((f) => f.storageCategory === 'published_shared_art').length;
    const actualBuiltin = packagedFiles.filter((f) => f.storageCategory === 'builtin_official_scan').length;

    if (actualPublished !== expectedPublished) {
      verificationErrors.push(
        `Published Shared Art mismatch: expected ${expectedPublished}, packaged ${actualPublished}.`
      );
    }
    if (actualBuiltin !== expectedBuiltin) {
      verificationErrors.push(
        `Built-In Official Scans mismatch: expected ${expectedBuiltin}, packaged ${actualBuiltin}.`
      );
    }

    const verificationPassed = verificationErrors.length === 0;
    if (!verificationPassed) {
      job.errors.push(...verificationErrors);
    }

    const totalArchiveBytes = parts.reduce((sum, p) => sum + p.byteSize, 0);
    const historyRecord: CardLibraryBackupHistoryRecord = {
      id: backupId,
      name: backupName,
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: getAppVersion(),
      createdAt: now,
      createdBy: options.actor,
      reason: options.reason,
      automatic: options.automatic,
      mode: options.mode,
      maxPartSizeMb: options.maxPartSizeMb,
      publishedCount: actualPublished,
      builtinCount: actualBuiltin,
      draftCount: inventory.summary.unpublishedDraftsCount,
      totalImageCount: packagedFiles.length,
      totalBytes: totalArchiveBytes,
      verificationPassed,
      verificationSummary: verificationPassed
        ? `VERIFIED: ${actualPublished} Published Shared Art + ${actualBuiltin} Built-In Official Scans (${packagedFiles.length} total images) + manifests, import history & SHA-256 checksums confirmed inside ZIP.`
        : `INCOMPLETE / FAILED VERIFICATION: ${verificationErrors.join(' | ')}`,
      downloadCount: 0,
      lastDownloadedAt: null,
      localFileAvailable: true,
      storageNote: inventory.storageStatus.localDataDirIsCustomMount
        ? `Stored on persistent mounted volume (${inventory.storageStatus.localDataDir}). Still recommended to keep an offline downloaded copy.`
        : 'Stored on local server disk (.data/card-library-backups) which may be cleared on container rebuild — download the ZIP file to your computer immediately for permanent offline preservation.',
      parts,
      warnings: [...job.warnings],
    };

    const existingHistory = readBackupHistoryRaw();
    saveBackupHistoryRaw([historyRecord, ...existingHistory]);

    appendDevAuditLog({
      actor: options.actor,
      action: 'CARD_LIBRARY_BACKUP_CREATED',
      category: 'backup',
      safetyLevel: 'read-only',
      targetId: backupId,
      summary: `${options.automatic ? 'Automatic' : 'Manual'} Card Library ZIP backup (${actualPublished} published + ${actualBuiltin} built-in scans, ${parts.length} part(s), ${verificationPassed ? 'VERIFIED' : 'FAILED'}).`,
      success: verificationPassed,
    });

    job.backupRecord = historyRecord;
    job.status = verificationPassed ? 'completed' : 'failed';
    job.phase = verificationPassed ? 'completed' : 'failed';
    job.percent = 100;
    job.currentFile = null;
    job.currentOperation = historyRecord.verificationSummary;
    job.completedAt = Date.now();
    job.updatedAt = Date.now();
    return historyRecord;
  } catch (err) {
    if (err instanceof Error && err.message === 'CANCELLED') {
      job.status = 'cancelled';
      job.phase = 'cancelled';
      job.completedAt = Date.now();
      job.updatedAt = Date.now();
      throw err;
    }
    const msg = err instanceof Error ? err.message : 'Card library backup failed unexpectedly.';
    job.status = 'failed';
    job.phase = 'failed';
    job.errors.push(msg);
    job.currentOperation = `Backup failed: ${msg}`;
    job.completedAt = Date.now();
    job.updatedAt = Date.now();
    throw err;
  }
}

export function startCardLibraryBackupJob(options: {
  mode?: CardLibraryBackupMode;
  maxPartSizeMb?: number;
  reason?: string;
  automatic?: boolean;
  actor: string;
}): CardLibraryBackupJob {
  const mode: CardLibraryBackupMode = options.mode === 'multipart' ? 'multipart' : 'single';
  const maxPartSizeMb = Math.max(5, Math.min(500, Number(options.maxPartSizeMb) || 80));
  const jobId = `job-clb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = Date.now();

  const job: CardLibraryBackupJob = {
    jobId,
    status: 'running',
    phase: 'preparing',
    mode,
    maxPartSizeMb,
    discoveredFiles: 0,
    packagedFiles: 0,
    verifiedFiles: 0,
    totalFiles: 0,
    packagedBytes: 0,
    totalBytes: 0,
    percent: 2,
    currentOperation: 'Preparing streaming card library backup...',
    currentFile: null,
    warnings: [],
    errors: [],
    startedAt: now,
    updatedAt: now,
    completedAt: null,
    cancelled: false,
    backupRecord: null,
  };

  const ctrl: ActiveBackupJobControl = { job, cancelRequested: false, tempFiles: [] };
  activeBackupJobs.set(jobId, ctrl);

  // Prune old completed jobs from memory (keep last 20)
  if (activeBackupJobs.size > 20) {
    const oldest = Array.from(activeBackupJobs.entries())
      .filter(([, c]) => c.job.status !== 'running')
      .sort((a, b) => a[1].job.startedAt - b[1].job.startedAt);
    for (const [oldId] of oldest.slice(0, Math.max(0, activeBackupJobs.size - 20))) {
      activeBackupJobs.delete(oldId);
    }
  }

  void executeBackupJobInternal(ctrl, {
    mode,
    maxPartSizeMb,
    reason: options.reason || 'Manual complete card library backup',
    automatic: Boolean(options.automatic),
    actor: options.actor,
  }).catch(() => {
    // Error already captured on ctrl.job
  });

  return job;
}

export async function createVerifiedCardLibraryBackupSync(options: {
  mode?: CardLibraryBackupMode;
  maxPartSizeMb?: number;
  reason: string;
  automatic: boolean;
  actor: string;
}): Promise<CardLibraryBackupHistoryRecord> {
  const jobId = `job-clb-sync-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = Date.now();
  const mode: CardLibraryBackupMode = options.mode === 'multipart' ? 'multipart' : 'single';
  const maxPartSizeMb = Math.max(5, Math.min(500, Number(options.maxPartSizeMb) || 100));
  const ctrl: ActiveBackupJobControl = {
    job: {
      jobId,
      status: 'running',
      phase: 'preparing',
      mode,
      maxPartSizeMb,
      discoveredFiles: 0,
      packagedFiles: 0,
      verifiedFiles: 0,
      totalFiles: 0,
      packagedBytes: 0,
      totalBytes: 0,
      percent: 0,
      currentOperation: 'Running safety backup...',
      currentFile: null,
      warnings: [],
      errors: [],
      startedAt: now,
      updatedAt: now,
      completedAt: null,
      cancelled: false,
      backupRecord: null,
    },
    cancelRequested: false,
    tempFiles: [],
  };
  return executeBackupJobInternal(ctrl, {
    mode,
    maxPartSizeMb,
    reason: options.reason,
    automatic: options.automatic,
    actor: options.actor,
  });
}

export function resolveCardLibraryBackupDownload(
  backupId: string,
  partNumber = 1
): { ok: true; filePath: string; downloadFileName: string; byteSize: number } | { ok: false; status: number; error: string } {
  const history = readBackupHistoryRaw();
  const idx = history.findIndex((b) => b.id === backupId);
  if (idx < 0) {
    return { ok: false, status: 404, error: 'Card library backup record not found.' };
  }
  const rec = history[idx];
  const part = rec.parts.find((p) => p.partNumber === partNumber) ?? rec.parts[0];
  if (!part) {
    return { ok: false, status: 404, error: 'Requested backup archive part not found.' };
  }
  let fullPath: string;
  try {
    fullPath = safeResolveInDir(getCardLibraryBackupsDir(), part.fileName);
  } catch {
    return { ok: false, status: 400, error: 'Invalid backup archive filename.' };
  }
  if (!fs.existsSync(fullPath)) {
    return {
      ok: false,
      status: 410,
      error:
        'Backup archive file is no longer present on local server disk (server container may have been rebuilt). Create a new backup or restore from your downloaded copy.',
    };
  }
  const stat = fs.statSync(fullPath);
  history[idx] = {
    ...rec,
    downloadCount: (rec.downloadCount || 0) + 1,
    lastDownloadedAt: Date.now(),
  };
  saveBackupHistoryRaw(history);

  const downloadFileName =
    rec.parts.length > 1
      ? `${rec.name}_part_${String(part.partNumber).padStart(2, '0')}_of_${String(rec.parts.length).padStart(2, '0')}.zip`
      : `${rec.name}.zip`;

  return { ok: true, filePath: fullPath, downloadFileName, byteSize: stat.size };
}

// ============================================================================
// 6. FULL SAFE RESTORE ENGINE (VALIDATE -> PREVIEW -> AUTO-BACKUP -> RESTORE)
// ============================================================================

function pruneExpiredRestoreUploads(): void {
  const now = Date.now();
  for (const [token, pending] of pendingRestoreUploads.entries()) {
    if (now - pending.createdAt > UPLOAD_TOKEN_TTL_MS) {
      pendingRestoreUploads.delete(token);
      try {
        if (fs.existsSync(pending.tempFilePath)) fs.unlinkSync(pending.tempFilePath);
      } catch {
        // ignore
      }
    }
  }
}

function isSafeZipEntryName(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return false;
  if (entryName.startsWith('/') || entryName.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(entryName)) return false;
  const normalized = entryName.replace(/\\/g, '/');
  const parts = normalized.split('/');
  if (parts.some((p) => p === '..')) return false;
  return true;
}

interface ParsedBackupManifestFile {
  cardId: string;
  cardNumber?: string;
  cardName?: string;
  storageCategory: 'published_shared_art' | 'builtin_official_scan';
  assetId?: string | null;
  originalFileName: string;
  archiveEntryPath?: string;
  relativePath?: string;
  mimeType?: string;
  byteSize?: number;
  width?: number | null;
  height?: number | null;
  sha256: string;
}

export function inspectUploadedBackupZip(
  tempFilePath: string,
  originalFileName: string
): CardLibraryRestorePreview {
  pruneExpiredRestoreUploads();
  ensureCardDbLoaded();

  const stat = fs.statSync(tempFilePath);
  const validationErrors: string[] = [];
  const warnings: string[] = [];

  if (stat.size <= 22 || stat.size > MAX_RESTORE_ARCHIVE_BYTES) {
    validationErrors.push(`Archive size (${stat.size} bytes) is outside safe limits.`);
  }

  // Verify ZIP magic bytes (PK\x03\x04 or PK\x05\x06)
  const fd = fs.openSync(tempFilePath, 'r');
  const magic = Buffer.alloc(4);
  fs.readSync(fd, magic, 0, 4, 0);
  fs.closeSync(fd);
  const isZipMagic =
    magic[0] === 0x50 &&
    magic[1] === 0x4b &&
    ((magic[2] === 0x03 && magic[3] === 0x04) || (magic[2] === 0x05 && magic[3] === 0x06));
  if (!isZipMagic) {
    validationErrors.push('Uploaded file is not a valid ZIP archive (failed PK magic-byte check).');
  }

  const uploadToken = `rst-${Date.now()}-${crypto.randomBytes(12).toString('hex')}`;
  if (validationErrors.length > 0) {
    try {
      fs.unlinkSync(tempFilePath);
    } catch {
      // ignore
    }
    return {
      uploadToken,
      archiveFileName: sanitizeFileSegment(originalFileName, 140),
      archiveByteSize: stat.size,
      formatVersion: null,
      backupTimestamp: null,
      valid: false,
      validationErrors,
      warnings,
      manifestImageCount: 0,
      publishedInArchive: 0,
      builtinInArchive: 0,
      importHistoryEntriesInArchive: 0,
      checksumVerifiedCount: 0,
      checksumFailedCount: 0,
      summary: { alreadyPresent: 0, missingImages: 0, missingMetadata: 0, conflicts: 0, corrupted: 0 },
      items: [],
    };
  }

  let zip: AdmZip;
  try {
    zip = new AdmZip(tempFilePath);
  } catch (err) {
    try {
      fs.unlinkSync(tempFilePath);
    } catch {
      // ignore
    }
    return {
      uploadToken,
      archiveFileName: sanitizeFileSegment(originalFileName, 140),
      archiveByteSize: stat.size,
      formatVersion: null,
      backupTimestamp: null,
      valid: false,
      validationErrors: [`Failed to open ZIP archive: ${err instanceof Error ? err.message : 'Invalid ZIP'}`],
      warnings,
      manifestImageCount: 0,
      publishedInArchive: 0,
      builtinInArchive: 0,
      importHistoryEntriesInArchive: 0,
      checksumVerifiedCount: 0,
      checksumFailedCount: 0,
      summary: { alreadyPresent: 0, missingImages: 0, missingMetadata: 0, conflicts: 0, corrupted: 0 },
      items: [],
    };
  }

  const entries = zip.getEntries();
  const entryMap = new Map<string, AdmZip.IZipEntry>();
  for (const e of entries) {
    if (!isSafeZipEntryName(e.entryName)) {
      validationErrors.push(`Blocked unsafe path traversal entry inside ZIP: "${e.entryName}".`);
      continue;
    }
    entryMap.set(e.entryName.replace(/\\/g, '/'), e);
  }

  if (validationErrors.length > 0) {
    try {
      fs.unlinkSync(tempFilePath);
    } catch {
      // ignore
    }
    return {
      uploadToken,
      archiveFileName: sanitizeFileSegment(originalFileName, 140),
      archiveByteSize: stat.size,
      formatVersion: null,
      backupTimestamp: null,
      valid: false,
      validationErrors,
      warnings,
      manifestImageCount: 0,
      publishedInArchive: 0,
      builtinInArchive: 0,
      importHistoryEntriesInArchive: 0,
      checksumVerifiedCount: 0,
      checksumFailedCount: 0,
      summary: { alreadyPresent: 0, missingImages: 0, missingMetadata: 0, conflicts: 0, corrupted: 0 },
      items: [],
    };
  }

  const manifestEntry =
    entryMap.get(`${BACKUP_ROOT_FOLDER}/manifests/complete_manifest.json`) ??
    Array.from(entryMap.values()).find((e) => e.entryName.endsWith('/manifests/complete_manifest.json'));
  const importHistoryEntry =
    entryMap.get(`${BACKUP_ROOT_FOLDER}/import_history/artwork_import_history.json`) ??
    Array.from(entryMap.values()).find((e) => e.entryName.endsWith('/import_history/artwork_import_history.json'));

  if (!manifestEntry) {
    validationErrors.push('Backup archive is missing manifests/complete_manifest.json.');
  }

  let parsedManifest: {
    formatVersion?: string;
    createdAt?: string;
    files?: ParsedBackupManifestFile[];
  } | null = null;

  if (manifestEntry) {
    try {
      parsedManifest = JSON.parse(manifestEntry.getData().toString('utf8'));
    } catch {
      validationErrors.push('manifests/complete_manifest.json is not valid JSON.');
    }
  }

  let importHistoryCount = 0;
  if (importHistoryEntry) {
    try {
      const parsedHist = JSON.parse(importHistoryEntry.getData().toString('utf8')) as {
        importBatches?: unknown[];
      };
      importHistoryCount = Array.isArray(parsedHist.importBatches) ? parsedHist.importBatches.length : 0;
    } catch {
      warnings.push('import_history/artwork_import_history.json could not be parsed.');
    }
  }

  const formatVersion = parsedManifest?.formatVersion ?? null;
  if (formatVersion && !formatVersion.startsWith('1.')) {
    validationErrors.push(`Unsupported backup format version "${formatVersion}".`);
  }

  const manifestFiles = Array.isArray(parsedManifest?.files) ? parsedManifest!.files : [];
  const currentInv = buildCardLibraryInventory();
  const existingPublishedByCard = new Map<string, CardImageInventoryRecord>();
  const existingBuiltinByCard = new Map<string, CardImageInventoryRecord>();
  for (const r of currentInv.records) {
    if (r.storageCategory === 'published_shared_art' && r.cardId) existingPublishedByCard.set(r.cardId, r);
    if (r.storageCategory === 'builtin_official_scan' && r.cardId) existingBuiltinByCard.set(r.cardId, r);
  }

  const items: CardLibraryRestoreItemPreview[] = [];
  let publishedInArchive = 0;
  let builtinInArchive = 0;
  let checksumVerifiedCount = 0;
  let checksumFailedCount = 0;
  let alreadyPresent = 0;
  let missingImages = 0;
  let missingMetadata = 0;
  let conflicts = 0;
  let corrupted = 0;

  for (const mf of manifestFiles) {
    if (!mf.cardId) continue;
    if (mf.storageCategory === 'published_shared_art') publishedInArchive++;
    else builtinInArchive++;

    const card = cardDB.getCardById(mf.cardId);
    const entryPath = mf.archiveEntryPath || `${BACKUP_ROOT_FOLDER}/${mf.relativePath || ''}`;
    const zipEntry = entryMap.get(entryPath);

    if (!zipEntry) {
      corrupted++;
      checksumFailedCount++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: mf.byteSize || 0,
        backupSha256: mf.sha256,
        existingSha256: null,
        status: 'corrupted',
        detail: `Image file "${entryPath}" declared in manifest is missing from ZIP archive.`,
      });
      continue;
    }

    if (zipEntry.header.size > MAX_SINGLE_IMAGE_BYTES) {
      corrupted++;
      checksumFailedCount++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: zipEntry.header.size,
        backupSha256: mf.sha256,
        existingSha256: null,
        status: 'corrupted',
        detail: `Image exceeds max permitted size (${MAX_SINGLE_IMAGE_BYTES} bytes).`,
      });
      continue;
    }

    const buf = zipEntry.getData();
    const actualSha = computeBufferSha256(buf);
    const detected = inspectImageBuffer(buf);

    if (!detected) {
      corrupted++;
      checksumFailedCount++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: buf.length,
        backupSha256: mf.sha256,
        existingSha256: null,
        status: 'corrupted',
        detail: 'Image failed PNG/JPEG/WebP/GIF magic-byte validation inside ZIP.',
      });
      continue;
    }

    if (mf.sha256 && actualSha !== mf.sha256) {
      corrupted++;
      checksumFailedCount++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: buf.length,
        backupSha256: mf.sha256,
        existingSha256: null,
        status: 'corrupted',
        detail: `SHA-256 mismatch inside ZIP (manifest ${mf.sha256.slice(0, 12)}, actual ${actualSha.slice(0, 12)}).`,
      });
      continue;
    }

    checksumVerifiedCount++;

    const existing =
      mf.storageCategory === 'published_shared_art'
        ? existingPublishedByCard.get(mf.cardId)
        : existingBuiltinByCard.get(mf.cardId);

    if (!existing) {
      missingImages++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: buf.length,
        backupSha256: actualSha,
        existingSha256: null,
        status: 'missing_image',
        detail: 'Missing from current live library — ready to restore.',
      });
    } else if (existing.verificationStatus !== 'verified') {
      missingImages++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: buf.length,
        backupSha256: actualSha,
        existingSha256: existing.sha256,
        status: 'missing_image',
        detail: `Existing entry is broken (${existing.verificationStatus}) — backup can repair it.`,
      });
    } else if (existing.sha256 === actualSha) {
      if (existing.mappingStatus !== 'mapped_verified') {
        missingMetadata++;
        items.push({
          cardId: mf.cardId,
          cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
          cardName: card?.name || mf.cardName || 'Unknown Card',
          storageCategory: mf.storageCategory,
          archiveEntryPath: entryPath,
          fileName: mf.originalFileName,
          byteSize: buf.length,
          backupSha256: actualSha,
          existingSha256: existing.sha256,
          status: 'missing_metadata',
          detail: 'Image binary matches, metadata mapping needs restoration.',
        });
      } else {
        alreadyPresent++;
        items.push({
          cardId: mf.cardId,
          cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
          cardName: card?.name || mf.cardName || 'Unknown Card',
          storageCategory: mf.storageCategory,
          archiveEntryPath: entryPath,
          fileName: mf.originalFileName,
          byteSize: buf.length,
          backupSha256: actualSha,
          existingSha256: existing.sha256,
          status: 'already_present',
          detail: 'Identical verified image already present in live library.',
        });
      }
    } else {
      conflicts++;
      items.push({
        cardId: mf.cardId,
        cardNumber: card?.cardNumber || mf.cardNumber || mf.cardId,
        cardName: card?.name || mf.cardName || 'Unknown Card',
        storageCategory: mf.storageCategory,
        archiveEntryPath: entryPath,
        fileName: mf.originalFileName,
        byteSize: buf.length,
        backupSha256: actualSha,
        existingSha256: existing.sha256,
        status: 'conflict',
        detail: `Different image already exists for ${card?.cardNumber || mf.cardId} (existing SHA ${existing.sha256?.slice(0, 10) ?? 'none'} vs backup ${actualSha.slice(0, 10)}).`,
      });
    }
  }

  const valid = validationErrors.length === 0 && parsedManifest !== null;
  const preview: CardLibraryRestorePreview = {
    uploadToken,
    archiveFileName: sanitizeFileSegment(originalFileName, 140),
    archiveByteSize: stat.size,
    formatVersion,
    backupTimestamp: parsedManifest?.createdAt ?? null,
    valid,
    validationErrors,
    warnings,
    manifestImageCount: manifestFiles.length,
    publishedInArchive,
    builtinInArchive,
    importHistoryEntriesInArchive: importHistoryCount,
    checksumVerifiedCount,
    checksumFailedCount,
    summary: {
      alreadyPresent,
      missingImages,
      missingMetadata,
      conflicts,
      corrupted,
    },
    items,
  };

  if (valid) {
    pendingRestoreUploads.set(uploadToken, {
      token: uploadToken,
      tempFilePath,
      archiveFileName: preview.archiveFileName,
      archiveByteSize: stat.size,
      createdAt: Date.now(),
      preview,
    });
  } else {
    try {
      fs.unlinkSync(tempFilePath);
    } catch {
      // ignore
    }
  }

  return preview;
}

export async function executeCardLibraryRestore(options: {
  uploadToken: string;
  mode: CardLibraryRestoreMode;
  conflictPolicy: CardLibraryRestoreConflictPolicy;
  selectedCardIds?: string[];
  actor: string;
  simulateSafetyBackupFailureForTests?: boolean;
}): Promise<{ ok: true; report: CardLibraryRestoreReport } | { ok: false; status: number; error: string }> {
  pruneExpiredRestoreUploads();
  ensureCardDbLoaded();

  const pending = pendingRestoreUploads.get(options.uploadToken);
  if (!pending || !fs.existsSync(pending.tempFilePath)) {
    return {
      ok: false,
      status: 404,
      error: 'Restore upload session expired or not found. Please re-upload and inspect the backup ZIP first.',
    };
  }

  // MANDATORY STEP 1: Create & verify automatic pre-restore safety backup BEFORE any write!
  let safetyBackup: CardLibraryBackupHistoryRecord;
  try {
    if (options.simulateSafetyBackupFailureForTests) {
      throw new Error('Simulated pre-restore safety backup failure.');
    }
    safetyBackup = await createVerifiedCardLibraryBackupSync({
      mode: 'single',
      reason: `Mandatory pre-restore safety backup before restoring ${pending.archiveFileName} (${options.mode})`,
      automatic: true,
      actor: options.actor,
    });
    if (!safetyBackup.verificationPassed) {
      throw new Error(`Safety backup failed integrity verification: ${safetyBackup.verificationSummary}`);
    }
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: `Restore ABORTED before modifying any files because mandatory pre-restore safety backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }

  const zip = new AdmZip(pending.tempFilePath);
  const entryMap = new Map<string, AdmZip.IZipEntry>();
  for (const e of zip.getEntries()) {
    if (isSafeZipEntryName(e.entryName)) {
      entryMap.set(e.entryName.replace(/\\/g, '/'), e);
    }
  }

  const assetsIndex = loadCmsAssetsIndex();
  const pub: CmsPublishedBundle = getPublishedCmsBundle();
  const draft: CmsDraftBundle = getCmsDraftBundle();
  const assetsDir = getCmsAssetsDir();

  const selectedSet =
    options.mode === 'selected_items' && Array.isArray(options.selectedCardIds)
      ? new Set(options.selectedCardIds)
      : null;

  let restoredImagesCount = 0;
  let skippedExistingCount = 0;
  let overwrittenCount = 0;
  let restoredMetadataCount = 0;
  let restoredImportHistoryCount = 0;
  const failedItems: Array<{ cardId: string; fileName: string; error: string }> = [];

  const now = Date.now();
  const nextVersion = Math.max(1, (pub.version || 0) + 1);
  let mutatedPublished = false;

  for (const item of pending.preview.items) {
    if (item.status === 'corrupted') {
      failedItems.push({ cardId: item.cardId, fileName: item.fileName, error: item.detail });
      continue;
    }

    if (selectedSet && !selectedSet.has(item.cardId)) {
      continue;
    }

    if (options.mode === 'missing_images_only' && item.status !== 'missing_image') {
      if (item.status === 'already_present' || item.status === 'conflict') skippedExistingCount++;
      continue;
    }

    if (options.mode === 'missing_metadata_only' && item.status !== 'missing_metadata') {
      if (item.status === 'already_present' || item.status === 'conflict') skippedExistingCount++;
      continue;
    }

    if (item.status === 'already_present' && options.mode !== 'complete_library') {
      skippedExistingCount++;
      continue;
    }

    if (item.status === 'conflict' && options.conflictPolicy === 'keep_existing') {
      skippedExistingCount++;
      continue;
    }

    // Built-In Official Scans live in public/assets/aistudio — only restore if missing on disk
    if (item.storageCategory === 'builtin_official_scan') {
      const builtin = OFFICIAL_CARD_ARTWORK_MANIFEST[item.cardId];
      if (!builtin) {
        skippedExistingCount++;
        continue;
      }
      const targetPath = resolveBuiltinDiskPath(builtin.imageUrl);
      if (!targetPath) {
        failedItems.push({ cardId: item.cardId, fileName: item.fileName, error: 'Unsafe built-in path.' });
        continue;
      }
      if (fs.existsSync(targetPath) && item.status === 'already_present') {
        skippedExistingCount++;
        continue;
      }
      const zipEntry = entryMap.get(item.archiveEntryPath);
      if (!zipEntry) {
        failedItems.push({ cardId: item.cardId, fileName: item.fileName, error: 'Archive entry missing.' });
        continue;
      }
      const buf = zipEntry.getData();
      if (computeBufferSha256(buf) !== item.backupSha256) {
        failedItems.push({ cardId: item.cardId, fileName: item.fileName, error: 'SHA-256 verification failed during extract.' });
        continue;
      }
      writeFileAtomic(targetPath, buf);
      restoredImagesCount++;
      if (item.status === 'conflict') overwrittenCount++;
      continue;
    }

    // Published Shared Art restore into LOE_DATA_DIR/cms/assets/ + assets-index.json + published.json + draft.json
    const card = cardDB.getCardById(item.cardId);
    if (!card) {
      failedItems.push({
        cardId: item.cardId,
        fileName: item.fileName,
        error: `Card ID "${item.cardId}" not found in 1,022-card database.`,
      });
      continue;
    }

    const zipEntry = entryMap.get(item.archiveEntryPath);
    if (!zipEntry) {
      failedItems.push({ cardId: item.cardId, fileName: item.fileName, error: 'Archive entry missing.' });
      continue;
    }

    const buf = zipEntry.getData();
    const detected = inspectImageBuffer(buf);
    const actualSha = computeBufferSha256(buf);
    if (!detected || actualSha !== item.backupSha256) {
      failedItems.push({
        cardId: item.cardId,
        fileName: item.fileName,
        error: 'Image failed magic-byte or SHA-256 verification during extraction.',
      });
      continue;
    }

    const assetId = `asset_card_${sanitizeFileSegment(card.id, 36)}_${actualSha.slice(0, 12)}`;
    const storedFileName = `${assetId}.${detected.ext}`;
    const fullDiskPath = safeResolveInDir(assetsDir, storedFileName);

    writeFileAtomic(fullDiskPath, buf);

    const publicUrl = `/api/content/assets/${encodeURIComponent(assetId)}?v=${actualSha.slice(0, 12)}`;
    const draftUrl = `/api/dev/cms/assets/${encodeURIComponent(assetId)}/file?v=${actualSha.slice(0, 12)}`;
    const orientation: 'portrait' | 'landscape' =
      detected.width && detected.height && detected.width > detected.height ? 'landscape' : 'portrait';

    const safeOriginalFileName = sanitizeFileSegment(item.fileName || `${card.cardNumber}.${detected.ext}`, 120);
    const assetRecord: CmsAssetRecord = {
      id: assetId,
      name: `${card.cardNumber} — ${card.name}`,
      description: `Restored from Card Library Backup (${pending.archiveFileName})`,
      category: 'card_artwork',
      originalFileName: safeOriginalFileName,
      storedFileName,
      mimeType: detected.mimeType,
      byteSize: buf.length,
      width: detected.width ?? 0,
      height: detected.height ?? 0,
      sha256: actualSha,
      createdAt: now,
      updatedAt: now,
      updatedBy: options.actor,
      status: 'published',
      publicUrl,
      draftUrl,
      assignedTargetType: 'card',
      assignedTargetId: card.id,
    };

    assetsIndex[assetId] = assetRecord;
    pub.assets[assetId] = assetRecord;

    const artworkEntry: CmsCardArtworkEntry = {
      cardId: card.id,
      cardNumber: card.cardNumber,
      setCode: card.setCode,
      assetId,
      fileName: safeOriginalFileName,
      mimeType: detected.mimeType,
      byteSize: buf.length,
      width: detected.width ?? undefined,
      height: detected.height ?? undefined,
      orientation,
      contentHash: actualSha,
      publicUrl,
      draftUrl,
      matchMethod: 'MANUAL_ASSIGNMENT',
      matchConfidence: 'verified',
      verified: true,
      status: 'published',
      publishedVersion: nextVersion,
      updatedAt: now,
      updatedBy: options.actor,
      archived: false,
    };

    pub.cardArtworks = pub.cardArtworks ?? {};
    draft.cardArtworks = draft.cardArtworks ?? {};
    pub.cardArtworks[card.id] = artworkEntry;
    draft.cardArtworks[card.id] = { ...artworkEntry };

    mutatedPublished = true;
    restoredImagesCount++;
    restoredMetadataCount++;
    if (item.status === 'conflict') overwrittenCount++;
  }

  // Restore import history records non-destructively (append if not already recorded)
  const importHistoryEntry =
    entryMap.get(`${BACKUP_ROOT_FOLDER}/import_history/artwork_import_history.json`) ??
    Array.from(entryMap.values()).find((e) => e.entryName.endsWith('/import_history/artwork_import_history.json'));
  if (importHistoryEntry && (options.mode === 'complete_library' || options.mode === 'missing_metadata_only')) {
    try {
      const parsedHist = JSON.parse(importHistoryEntry.getData().toString('utf8')) as {
        importBatches?: Array<{
          assetType?: string;
          sourceLabel?: string;
          totalFiles?: number;
          matchedCount?: number;
          importedCount?: number;
          replacedCount?: number;
          failedCount?: number;
          unmatchedCount?: number;
          notes?: string;
        }>;
      };
      const existingHist = listDevImportHistory();
      const existingLabels = new Set(existingHist.map((h) => `${h.sourceLabel}::${h.importedCount}`));
      for (const batch of parsedHist.importBatches ?? []) {
        const key = `${batch.sourceLabel || ''}::${batch.importedCount || 0}`;
        if (!existingLabels.has(key) && batch.sourceLabel) {
          recordDevImportHistory(
            {
              assetType: 'card_artwork_batch',
              sourceLabel: batch.sourceLabel,
              totalFiles: Number(batch.totalFiles) || 0,
              matchedCount: Number(batch.matchedCount) || 0,
              importedCount: Number(batch.importedCount) || 0,
              replacedCount: Number(batch.replacedCount) || 0,
              failedCount: Number(batch.failedCount) || 0,
              unmatchedCount: Number(batch.unmatchedCount) || 0,
              sampleFiles: [],
              notes: batch.notes || `Restored from backup ${pending.archiveFileName}`,
            },
            options.actor
          );
          restoredImportHistoryCount++;
        }
      }
    } catch {
      // ignore non-critical import history parse issue
    }
  }

  // Restore recovery attribution & source metadata non-destructively
  const recoveryAttrEntry =
    entryMap.get(`${BACKUP_ROOT_FOLDER}/manifests/recovery_attribution_records.json`) ??
    Array.from(entryMap.values()).find((e) => e.entryName.endsWith('/manifests/recovery_attribution_records.json'));
  if (recoveryAttrEntry) {
    try {
      const parsedAttr = JSON.parse(recoveryAttrEntry.getData().toString('utf8')) as {
        recordsByCardId?: Record<string, RecoverySourceAttributionRecord>;
      };
      if (parsedAttr?.recordsByCardId) {
        const mergedCount = mergeRestoredRecoveryAttributionMap(
          parsedAttr.recordsByCardId,
          options.conflictPolicy === 'overwrite_from_backup'
        );
        restoredMetadataCount += mergedCount;
      }
    } catch {
      // ignore non-critical attribution parse issue
    }
  }

  if (mutatedPublished) {
    pub.version = nextVersion;
    pub.publishedAt = now;
    pub.publishedBy = options.actor;
    pub.releaseNotes = `Restored ${restoredImagesCount} card image(s) from ${pending.archiveFileName} (${options.mode})`;
    draft.basePublishedVersion = nextVersion;
    draft.updatedAt = now;
    draft.updatedBy = options.actor;

    writeFileAtomic(path.join(getCmsRootDir(), 'assets-index.json'), JSON.stringify(assetsIndex, null, 2));
    writeFileAtomic(path.join(getCmsRootDir(), 'published.json'), JSON.stringify(pub, null, 2));
    writeFileAtomic(path.join(getCmsRootDir(), 'draft.json'), JSON.stringify(draft, null, 2));
  }

  // Clean up temporary uploaded restore ZIP after execution
  pendingRestoreUploads.delete(options.uploadToken);
  try {
    if (fs.existsSync(pending.tempFilePath)) fs.unlinkSync(pending.tempFilePath);
  } catch {
    // ignore cleanup
  }

  const postRestoreVerification = verifyCompleteCardLibrary();

  appendDevAuditLog({
    actor: options.actor,
    action: 'CARD_LIBRARY_RESTORED',
    category: 'backup',
    safetyLevel: 'destructive',
    targetId: safetyBackup.id,
    summary: `Restored card library from ${pending.archiveFileName} (mode=${options.mode}, restored=${restoredImagesCount}, skipped=${skippedExistingCount}, overwritten=${overwrittenCount}, safetyBackup=${safetyBackup.id}).`,
    success: failedItems.length === 0,
  });

  return {
    ok: true,
    report: {
      restoredAt: Date.now(),
      mode: options.mode,
      conflictPolicy: options.conflictPolicy,
      safetyBackupId: safetyBackup.id,
      safetyBackupVerified: safetyBackup.verificationPassed,
      publishedVersionAfterRestore: pub.version,
      restoredImagesCount,
      skippedExistingCount,
      overwrittenCount,
      restoredMetadataCount,
      restoredImportHistoryCount,
      failedItems,
      postRestoreVerification,
    },
  };
}

// ============================================================================
// 7. CONTROLLED 10-STEP SAFE STORAGE MIGRATION ENGINE (NEVER DELETES ORIGINALS)
// ============================================================================

export function getCardLibraryMigrationStatus(): {
  storageStatus: ReturnType<typeof getPermanentStorageStatus>;
  lastJob: CardLibraryMigrationJob | null;
  migratedRecordsCount: number;
  failedRecordsCount: number;
} {
  const ledger = loadMigrationLedger();
  const records = Object.values(ledger.recordsByCardId);
  return {
    storageStatus: getPermanentStorageStatus(),
    lastJob: ledger.lastJob,
    migratedRecordsCount: records.filter((r) => r.status === 'migrated_verified').length,
    failedRecordsCount: records.filter((r) => r.status === 'migration_failed').length,
  };
}

export async function runControlledStorageMigration(options: {
  actor: string;
  onlyFailed?: boolean;
  includeBuiltinScans?: boolean;
}): Promise<CardLibraryMigrationJob> {
  const startedAt = Date.now();
  const storageStatus = getPermanentStorageStatus();
  const ledger = loadMigrationLedger();

  const job: CardLibraryMigrationJob = {
    jobId: `mig-${startedAt}-${crypto.randomBytes(3).toString('hex')}`,
    status: 'running',
    currentStep: 1,
    totalSteps: 10,
    stepLabel: 'Step 1/10: Creating mandatory pre-migration verified backup',
    destinationProvider: storageStatus.firebaseStorageConfigured ? 'firebase_storage' : 'local_cms_disk',
    preMigrationBackupId: null,
    totalCandidates: 0,
    migratedCount: 0,
    verifiedCount: 0,
    failedCount: 0,
    skippedCount: 0,
    startedAt,
    completedAt: null,
    errors: [],
    rollbackPlan: [
      'Original local files in LOE_DATA_DIR/cms/assets/ and public/assets/aistudio/ are NEVER deleted during migration.',
      'To roll back, set LOE_STORAGE_PROVIDER="local_cms_disk" or restore from the pre-migration ZIP backup.',
    ],
    records: [],
  };

  // Step 1: Mandatory pre-migration backup
  try {
    const preBackup = await createVerifiedCardLibraryBackupSync({
      mode: 'single',
      reason: `Pre-migration safety backup (${job.jobId})`,
      automatic: true,
      actor: options.actor,
    });
    job.preMigrationBackupId = preBackup.id;
    job.rollbackPlan.unshift(`Pre-migration verified ZIP backup ID: ${preBackup.id}`);
  } catch (err) {
    job.status = 'failed';
    job.errors.push(`Step 1 failed — pre-migration backup failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    job.completedAt = Date.now();
    ledger.lastJob = job;
    ledger.updatedAt = Date.now();
    saveMigrationLedger(ledger);
    return job;
  }

  // Step 2: Discover all Published Shared Art & Built-In Official Scans
  job.currentStep = 2;
  job.stepLabel = 'Step 2/10: Discovering Published Shared Art and Built-In Official Scans';
  const inventory = buildCardLibraryInventory();

  const candidates = inventory.records.filter((r) => {
    if (!r.cardId || r.verificationStatus !== 'verified' || !r.sha256) return false;
    if (r.storageCategory === 'published_shared_art') return true;
    if (options.includeBuiltinScans && r.storageCategory === 'builtin_official_scan') return true;
    return false;
  });

  const filteredCandidates = options.onlyFailed
    ? candidates.filter((c) => ledger.recordsByCardId[c.cardId!]?.status === 'migration_failed')
    : candidates;

  job.totalCandidates = filteredCandidates.length;

  // Step 3: Validate permanent destination storage provider
  job.currentStep = 3;
  job.stepLabel = 'Step 3/10: Validating permanent destination storage provider';
  if (!storageStatus.firebaseStorageConfigured) {
    job.status = 'failed';
    job.errors.push(
      'Firebase Storage / Cloud Storage destination is not configured (FIREBASE_STORAGE_BUCKET is empty). Original files remain completely untouched on local disk, and your pre-migration ZIP backup is verified and ready to download.'
    );
    job.completedAt = Date.now();
    ledger.lastJob = job;
    ledger.updatedAt = Date.now();
    saveMigrationLedger(ledger);
    return job;
  }

  // Steps 4–8: Copy -> Checksum Verify -> Retrieval Verify -> Mapping Verify -> Update Registry Ledger
  job.currentStep = 4;
  job.stepLabel = 'Step 4–8/10: Copying images to Firebase Storage, verifying SHA-256 & retrieval, updating registry';

  for (const rec of filteredCandidates) {
    const cardId = rec.cardId!;
    const existingMig = ledger.recordsByCardId[cardId];
    if (
      !options.onlyFailed &&
      existingMig?.status === 'migrated_verified' &&
      existingMig.sourceSha256 === rec.sha256 &&
      existingMig.destinationProvider === 'firebase_storage'
    ) {
      job.skippedCount++;
      job.verifiedCount++;
      job.records.push(existingMig);
      continue;
    }

    const migRecord: CardLibraryMigrationRecord = {
      cardId,
      cardNumber: rec.cardNumber,
      cardName: rec.cardName,
      storageCategory: rec.storageCategory as 'published_shared_art' | 'builtin_official_scan',
      assetId: rec.assetId,
      fileName: rec.originalFileName || rec.storedFileName,
      sourcePath: rec.storageLocation,
      destinationProvider: 'firebase_storage',
      destinationPath: null,
      permanentUrl: null,
      sourceSha256: rec.sha256!,
      verifiedSha256: null,
      status: 'pending',
      error: null,
      migratedAt: null,
    };

    try {
      const buf = fs.readFileSync(rec.storageLocation);
      const folder = rec.storageCategory === 'published_shared_art' ? 'Published_Shared_Art' : 'Built_In_Official_Scans';
      const relDest = `${folder}/${sanitizeFileSegment(cardId, 48)}_${rec.sha256!.slice(0, 12)}_${sanitizeFileSegment(rec.originalFileName || 'card.jpg', 72)}`;

      // Step 4: Upload copy (never delete original)
      const upRes = await uploadObjectToFirebaseStorage(relDest, buf, rec.mimeType || 'image/jpeg', {
        cardId,
        cardNumber: rec.cardNumber,
        storageCategory: rec.storageCategory,
      });
      if (!upRes.ok) {
        throw new Error(upRes.error);
      }

      // Step 5 & 6: Re-download and verify SHA-256 checksum & retrieval
      const verRes = await verifyObjectInFirebaseStorage(upRes.objectPath, rec.sha256!);
      if (!verRes.ok) {
        throw new Error(verRes.error);
      }

      migRecord.destinationPath = upRes.objectPath;
      migRecord.permanentUrl = upRes.permanentUrl;
      migRecord.verifiedSha256 = verRes.sha256;
      migRecord.status = 'migrated_verified';
      migRecord.migratedAt = Date.now();

      job.migratedCount++;
      job.verifiedCount++;
    } catch (err) {
      migRecord.status = 'migration_failed';
      migRecord.error = err instanceof Error ? err.message : 'Migration failed.';
      job.failedCount++;
      job.errors.push(`${rec.cardNumber} (${cardId}): ${migRecord.error}`);
    }

    ledger.recordsByCardId[cardId] = migRecord;
    job.records.push(migRecord);
  }

  // Step 9 & 10: Final verification & retain originals
  job.currentStep = 10;
  job.stepLabel = 'Step 10/10: Originals retained safely; migration ledger & rollback plan finalized';
  job.status =
    job.failedCount === 0
      ? 'completed'
      : job.migratedCount > 0 || job.skippedCount > 0
        ? 'partial_failure'
        : 'failed';
  job.completedAt = Date.now();

  ledger.lastJob = job;
  ledger.updatedAt = Date.now();
  saveMigrationLedger(ledger);

  appendDevAuditLog({
    actor: options.actor,
    action: 'CARD_LIBRARY_STORAGE_MIGRATION',
    category: 'content',
    safetyLevel: 'live-change',
    targetId: job.jobId,
    summary: `Storage migration finished (${job.status}): ${job.migratedCount} migrated, ${job.skippedCount} already verified, ${job.failedCount} failed. Originals preserved.`,
    success: job.failedCount === 0,
  });

  return job;
}

// ============================================================================
// 8. SAFE CARD-TO-IMAGE MAPPING CORRECTION
// ============================================================================

export function correctCardImageMapping(options: {
  sourceCardId: string;
  targetCardId: string;
  actor: string;
}): { ok: true; sourceCardId: string; targetCardId: string; publishedVersion: number } | { ok: false; status: number; error: string } {
  ensureCardDbLoaded();
  const targetCard = cardDB.getCardById(options.targetCardId);
  if (!targetCard) {
    return { ok: false, status: 400, error: `Target card ID "${options.targetCardId}" does not exist in the 1,022-card catalog.` };
  }
  if (options.sourceCardId === options.targetCardId) {
    return { ok: false, status: 400, error: 'Source and target card IDs are identical.' };
  }

  const pub = getPublishedCmsBundle();
  const draft = getCmsDraftBundle();
  const assetsIndex = loadCmsAssetsIndex();

  const pubArtworks = (pub.cardArtworks = pub.cardArtworks ?? {});
  const draftArtworks = (draft.cardArtworks = draft.cardArtworks ?? {});
  const existingEntry = pubArtworks[options.sourceCardId] ?? draftArtworks[options.sourceCardId];
  if (!existingEntry) {
    return { ok: false, status: 404, error: `No shared artwork mapping found for card "${options.sourceCardId}".` };
  }

  const now = Date.now();
  const nextVersion = Math.max(1, (pub.version || 0) + 1);
  const remapped: CmsCardArtworkEntry = {
    ...existingEntry,
    cardId: targetCard.id,
    cardNumber: targetCard.cardNumber,
    setCode: targetCard.setCode,
    matchMethod: 'MANUAL_ASSIGNMENT',
    matchConfidence: 'verified',
    verified: true,
    status: 'published',
    publishedVersion: nextVersion,
    updatedAt: now,
    updatedBy: options.actor,
  };

  if (assetsIndex[existingEntry.assetId]) {
    assetsIndex[existingEntry.assetId] = {
      ...assetsIndex[existingEntry.assetId],
      name: `${targetCard.cardNumber} — ${targetCard.name}`,
      assignedTargetType: 'card',
      assignedTargetId: targetCard.id,
    };
    pub.assets[existingEntry.assetId] = assetsIndex[existingEntry.assetId];
  }

  delete pubArtworks[options.sourceCardId];
  delete draftArtworks[options.sourceCardId];
  pubArtworks[targetCard.id] = remapped;
  draftArtworks[targetCard.id] = { ...remapped };
  pub.version = nextVersion;
  pub.publishedAt = now;
  pub.publishedBy = options.actor;
  pub.releaseNotes = `Corrected card-to-image mapping: ${options.sourceCardId} -> ${targetCard.id}`;
  draft.basePublishedVersion = nextVersion;
  draft.updatedAt = now;
  draft.updatedBy = options.actor;

  writeFileAtomic(path.join(getCmsRootDir(), 'assets-index.json'), JSON.stringify(assetsIndex, null, 2));
  writeFileAtomic(path.join(getCmsRootDir(), 'published.json'), JSON.stringify(pub, null, 2));
  writeFileAtomic(path.join(getCmsRootDir(), 'draft.json'), JSON.stringify(draft, null, 2));

  appendDevAuditLog({
    actor: options.actor,
    action: 'CARD_ARTWORK_MAPPING_CORRECTED',
    category: 'content',
    safetyLevel: 'live-change',
    targetId: targetCard.id,
    summary: `Re-mapped shared card image ${existingEntry.assetId} from ${options.sourceCardId} to ${targetCard.id} (${targetCard.name}).`,
    success: true,
  });

  return { ok: true, sourceCardId: options.sourceCardId, targetCardId: targetCard.id, publishedVersion: nextVersion };
}
