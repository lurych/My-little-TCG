import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { OFFICIAL_CARD_ARTWORK_MANIFEST } from '../data/cards/cardArtworkManifest.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import {
  getCmsDraftBundle,
  getPublishedCmsBundle,
  loadCmsAssetsIndex,
  readCmsAssetBinary,
  syncPublishedCardArtworkMirror,
} from './cmsStore.ts';
import { appendDevAuditLog, recordDevImportHistory } from './devCentreStore.ts';
import {
  computeBufferSha256,
  getPermanentStorageStatus,
  getResolvedDataRoot,
  inspectImageBuffer,
  uploadObjectToFirebaseStorage,
  verifyObjectInFirebaseStorage,
} from './cardLibraryStorage.ts';
import {
  buildCentralCardImageRegistryPayload,
  createVerifiedCardLibraryBackupSync,
} from './cardLibraryPreservationStore.ts';
import {
  loadRecoveryAttributionMap,
  saveRecoveryAttributionRecord,
} from './cardArtworkAttributionStore.ts';
import {
  buildKayouWikiUrls,
  canonicalizeCardCode,
  downloadAllowedExternalImage,
  evaluateCardMatchPriority,
  normalizeCardName,
  normalizeRarity,
  normalizeSetCode,
  searchAllExternalSourcesForCard,
} from './externalCardSources.ts';
import type { KayouCard } from '../types/card.ts';
import type {
  CmsAssetRecord,
  CmsCardArtworkEntry,
} from '../types/devCentre.ts';
import type {
  ArtworkOriginSource,
  BulkRecoveryJob,
  CardExternalSearchResult,
  CardRecoveryAuditIssue,
  ExternalSourceCandidate,
  ImportApprovedArtworkResult,
  InGameArtworkVerificationItem,
  InGameArtworkVerificationReport,
  PcFileClassification,
  PcImportRestoreMode,
  PcRecoveryFileEntry,
  PcRecoverySession,
  RecoveryCandidateReviewItem,
  RecoveryCardAuditItem,
  RecoveryConfidenceLevel,
  RecoveryDatabaseScanReport,
  RecoveryIntegrationStatus,
  RecoverySetSummary,
  RecoverySourceAttributionRecord,
} from '../types/cardArtworkRecovery.ts';

const MAX_SINGLE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB per image
const MAX_ZIP_ENTRIES = 6000;
const MAX_PC_SESSIONS_KEPT = 25;

interface StoredCardReviewState {
  cardId: string;
  lastSearch: CardExternalSearchResult | null;
  rejectedCandidateIds: string[];
  intentionallyUnavailable: boolean;
  unavailableReason: string | null;
  updatedAt: number;
}

interface StoredReviewLedger {
  updatedAt: number;
  byCardId: Record<string, StoredCardReviewState>;
}

interface ActiveBulkJobControl {
  job: BulkRecoveryJob;
  pauseRequested: boolean;
  cancelRequested: boolean;
  running: boolean;
}

const activeBulkJobs = new Map<string, ActiveBulkJobControl>();

function ensureCardDbLoaded(): void {
  if (!cardDB.isInitialized() || cardDB.getAllCards().length === 0) {
    const catalogPath = path.resolve(
      process.cwd(),
      'public',
      'assets',
      'aistudio',
      'kayou-mlp-tcg-cards_3e4f834c.json'
    );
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

function getRecoveryRootDir(): string {
  const dir = path.join(getResolvedDataRoot(), 'card-library-recovery');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getPcSessionsDir(): string {
  const dir = path.join(getRecoveryRootDir(), 'pc-sessions');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getPcStagingDir(sessionId: string): string {
  const safeId = sanitizeIdSegment(sessionId, 64);
  const root = path.resolve(getRecoveryRootDir(), 'staging');
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
  const dir = path.resolve(root, safeId);
  if (!dir.startsWith(root + path.sep)) {
    throw new Error('Invalid session staging path.');
  }
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getReviewLedgerPath(): string {
  return path.join(getRecoveryRootDir(), 'review-state.json');
}

function sanitizeIdSegment(raw: string, maxLen = 64): string {
  return (
    String(raw || 'item')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .slice(0, maxLen) || 'item'
  );
}

function sanitizeFileSegment(raw: string, maxLen = 96): string {
  return (
    String(raw || 'image')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^\.+/, '')
      .slice(0, maxLen) || 'image'
  );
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

function loadReviewLedger(): StoredReviewLedger {
  return readJsonOrFallback<StoredReviewLedger>(getReviewLedgerPath(), {
    updatedAt: 0,
    byCardId: {},
  });
}

function saveReviewLedger(ledger: StoredReviewLedger): void {
  ledger.updatedAt = Date.now();
  writeFileAtomic(getReviewLedgerPath(), JSON.stringify(ledger, null, 2));
}

function inferCardVariant(card: KayouCard): string {
  const num = card.cardNumber || card.id;
  if (num.startsWith('※') || card.id.toLowerCase().includes('_alt')) return 'Alt-Art / Parallel';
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

function inspectDiskImage(fullPath: string): {
  exists: boolean;
  valid: boolean;
  byteSize: number;
  sha256: string | null;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | '';
  width: number | null;
  height: number | null;
  error: string | null;
} {
  try {
    if (!fs.existsSync(fullPath)) {
      return {
        exists: false,
        valid: false,
        byteSize: 0,
        sha256: null,
        mimeType: '',
        width: null,
        height: null,
        error: 'File not found on disk.',
      };
    }
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size <= 0) {
      return {
        exists: true,
        valid: false,
        byteSize: stat.size,
        sha256: null,
        mimeType: '',
        width: null,
        height: null,
        error: 'File is empty or not a regular file.',
      };
    }
    const buf = fs.readFileSync(fullPath);
    const header = inspectImageBuffer(buf);
    if (!header) {
      return {
        exists: true,
        valid: false,
        byteSize: buf.length,
        sha256: computeBufferSha256(buf),
        mimeType: '',
        width: null,
        height: null,
        error: 'Invalid or corrupted image header.',
      };
    }
    return {
      exists: true,
      valid: true,
      byteSize: buf.length,
      sha256: computeBufferSha256(buf),
      mimeType: header.mimeType,
      width: header.width,
      height: header.height,
      error: null,
    };
  } catch (err) {
    return {
      exists: false,
      valid: false,
      byteSize: 0,
      sha256: null,
      mimeType: '',
      width: null,
      height: null,
      error: err instanceof Error ? err.message : 'Unable to inspect disk file.',
    };
  }
}

function getAllPcSessionsInternal(): PcRecoverySession[] {
  const dir = getPcSessionsDir();
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const sessions: PcRecoverySession[] = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as PcRecoverySession;
      if (parsed && parsed.sessionId) sessions.push(parsed);
    } catch {
      // ignore corrupted session file
    }
  }
  sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  return sessions;
}

function savePcSession(session: PcRecoverySession): void {
  session.updatedAt = Date.now();
  const filePath = safeResolveInDir(getPcSessionsDir(), `${sanitizeIdSegment(session.sessionId, 64)}.json`);
  writeFileAtomic(filePath, JSON.stringify(session, null, 2));

  // Prune very old sessions beyond retention cap (keep staging tidy)
  const all = getAllPcSessionsInternal();
  if (all.length > MAX_PC_SESSIONS_KEPT) {
    for (const old of all.slice(MAX_PC_SESSIONS_KEPT)) {
      try {
        const oldJson = safeResolveInDir(getPcSessionsDir(), `${sanitizeIdSegment(old.sessionId, 64)}.json`);
        if (fs.existsSync(oldJson)) fs.unlinkSync(oldJson);
        const oldStage = path.resolve(getRecoveryRootDir(), 'staging', sanitizeIdSegment(old.sessionId, 64));
        if (fs.existsSync(oldStage)) fs.rmSync(oldStage, { recursive: true, force: true });
      } catch {
        // non-critical cleanup
      }
    }
  }
}

function findLatestPcCandidateForCard(cardId: string, preferredSessionId?: string | null): PcRecoveryFileEntry | null {
  if (preferredSessionId) {
    const sess = getPcRecoverySession(preferredSessionId);
    if (sess) {
      const match = sess.entries.find((e) => e.matchedCardId === cardId && e.stagedPreviewUrl);
      if (match) return match;
    }
  }
  const sessions = getAllPcSessionsInternal().slice(0, 5);
  for (const s of sessions) {
    const match = s.entries.find((e) => e.matchedCardId === cardId && e.stagedPreviewUrl);
    if (match) return match;
  }
  return null;
}

function getPcCandidateCardIdSet(): Set<string> {
  const set = new Set<string>();
  const sessions = getAllPcSessionsInternal().slice(0, 5);
  for (const s of sessions) {
    for (const e of s.entries) {
      if (e.matchedCardId && e.stagedPreviewUrl) {
        set.add(e.matchedCardId);
      }
    }
  }
  return set;
}

// ============================================================================
// A. SCAN ENTIRE CARD DATABASE (ALL EXISTING STORAGE LOCATIONS)
// ============================================================================

export function scanEntireCardDatabase(): RecoveryDatabaseScanReport {
  const startedAt = Date.now();
  ensureCardDbLoaded();

  const allCards = cardDB.getAllCards();
  const pub = getPublishedCmsBundle();
  const draft = getCmsDraftBundle();
  const assetsIndex = loadCmsAssetsIndex();
  const attributionMap = loadRecoveryAttributionMap();
  const reviewLedger = loadReviewLedger();
  const pcCandidateIds = getPcCandidateCardIdSet();
  const assetsDir = getCmsAssetsDir();
  const cmsRoot = getCmsRootDir();

  const storageLocationsChecked = [
    path.join(cmsRoot, 'published.json'),
    path.join(cmsRoot, 'draft.json'),
    path.join(cmsRoot, 'assets-index.json'),
    assetsDir,
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio'),
    path.join(getRecoveryRootDir(), 'attribution-records.json'),
    getReviewLedgerPath(),
  ];

  // Track SHA-256 -> cardIds to detect duplicate artwork assigned to different cards
  const shaToCardIds = new Map<string, string[]>();

  // First pass: inspect every card across all storage locations
  const rawAudits: Array<{
    card: KayouCard;
    originSource: ArtworkOriginSource | 'none';
    imageUrl: string | null;
    fileName: string | null;
    sha256: string | null;
    width: number | null;
    height: number | null;
    verified: boolean;
    integrationStatus: RecoveryIntegrationStatus | null;
    issues: CardRecoveryAuditIssue[];
    issueDetails: string[];
    sourceWebsite: string | null;
    sourcePageUrl: string | null;
    originalFolderPath: string | null;
    isRecovered: boolean;
  }> = [];

  for (const card of allCards) {
    const pubEntry = pub.cardArtworks?.[card.id];
    const draftEntry = draft.cardArtworks?.[card.id];
    const builtinUrl =
      OFFICIAL_CARD_ARTWORK_MANIFEST[card.id]?.imageUrl ||
      OFFICIAL_CARD_ARTWORK_MANIFEST[card.cardNumber]?.imageUrl ||
      null;
    const attr = attributionMap[card.id] || null;
    const review = reviewLedger.byCardId[card.id] || null;

    const issues: CardRecoveryAuditIssue[] = [];
    const issueDetails: string[] = [];

    let originSource: ArtworkOriginSource | 'none' = 'none';
    let imageUrl: string | null = null;
    let fileName: string | null = null;
    let sha256: string | null = null;
    let width: number | null = null;
    let height: number | null = null;
    let verified = false;
    let integrationStatus: RecoveryIntegrationStatus | null = attr?.verificationStatus ?? null;
    let isRecovered = false;

    if (pubEntry && !pubEntry.archived) {
      imageUrl = pubEntry.publicUrl || null;
      fileName = pubEntry.fileName || null;
      const asset = pubEntry.assetId ? assetsIndex[pubEntry.assetId] : undefined;

      if (!pubEntry.assetId || !asset) {
        issues.push('broken_reference');
        issueDetails.push(`Published card artwork references missing assetId (${pubEntry.assetId || 'none'}).`);
      } else {
        try {
          const diskPath = safeResolveInDir(assetsDir, asset.storedFileName);
          const insp = inspectDiskImage(diskPath);
          if (!insp.exists) {
            issues.push('missing_file');
            issueDetails.push(`Published asset file "${asset.storedFileName}" is missing on disk.`);
          } else if (!insp.valid) {
            issues.push('broken_reference');
            issueDetails.push(insp.error || 'Published asset file is corrupted.');
          } else {
            sha256 = insp.sha256;
            width = insp.width;
            height = insp.height;
            verified = Boolean(pubEntry.verified !== false);
            if (!verified) {
              issues.push('unverified_artwork');
              issueDetails.push('Published artwork is present on disk but marked unverified.');
            }
          }
        } catch {
          issues.push('invalid_storage_path');
          issueDetails.push(`Published asset storage path "${asset.storedFileName}" failed path validation.`);
        }
      }

      if (pubEntry.cardId && pubEntry.cardId !== card.id) {
        issues.push('incorrect_mapping');
        issueDetails.push(`Published entry cardId "${pubEntry.cardId}" does not match "${card.id}".`);
      }

      if (attr && ['pc_folder_restored', 'ponyrec_recovered', 'kayou_wiki_recovered', 'manual_upload'].includes(attr.originSource)) {
        originSource = attr.originSource;
        isRecovered = true;
      } else {
        originSource = 'published_shared_art';
      }

      if (attr?.verificationStatus === 'UPLOADED — IN-GAME INTEGRATION FAILED') {
        issues.push('integration_failed');
        issueDetails.push(attr.integrationError || 'Previous import failed in-game integration check.');
      }
    } else if (builtinUrl) {
      originSource = 'builtin_official_scan';
      imageUrl = builtinUrl;
      fileName = path.basename(builtinUrl);
      const diskPath = resolveBuiltinDiskPath(builtinUrl);
      if (!diskPath) {
        issues.push('invalid_storage_path');
        issueDetails.push(`Built-in official scan path "${builtinUrl}" is invalid.`);
      } else {
        const insp = inspectDiskImage(diskPath);
        if (!insp.exists) {
          issues.push('missing_file');
          issueDetails.push(`Built-in official scan "${builtinUrl}" is missing on disk.`);
        } else if (!insp.valid) {
          issues.push('broken_reference');
          issueDetails.push(insp.error || 'Built-in scan image failed header validation.');
        } else {
          sha256 = insp.sha256;
          width = insp.width;
          height = insp.height;
          verified = true;
          integrationStatus = integrationStatus || 'IMPORTED — VERIFIED IN GAME';
        }
      }
    } else if (draftEntry && !draftEntry.archived) {
      // Unpublished draft exists in storage — do not ignore!
      originSource = attr?.originSource || 'published_shared_art';
      imageUrl = draftEntry.draftUrl || draftEntry.publicUrl || null;
      fileName = draftEntry.fileName || null;
      issues.push('unverified_artwork');
      issueDetails.push('Artwork exists only in CMS draft (not published to live game yet).');
      const asset = draftEntry.assetId ? assetsIndex[draftEntry.assetId] : undefined;
      if (asset) {
        try {
          const insp = inspectDiskImage(safeResolveInDir(assetsDir, asset.storedFileName));
          sha256 = insp.sha256;
          width = insp.width;
          height = insp.height;
          if (!insp.exists || !insp.valid) {
            issues.push('missing_file');
            issueDetails.push('Draft artwork asset file is missing or unreadable on disk.');
          }
        } catch {
          issues.push('invalid_storage_path');
          issueDetails.push('Draft asset storage path is invalid.');
        }
      }
    } else {
      if (!review?.intentionallyUnavailable) {
        issues.push('no_artwork');
        issues.push('placeholder_only');
        issueDetails.push('No published shared artwork or built-in official scan found; card displays fallback placeholder.');
      }
    }

    if (sha256) {
      const list = shaToCardIds.get(sha256) || [];
      list.push(card.id);
      shaToCardIds.set(sha256, list);
    }

    rawAudits.push({
      card,
      originSource,
      imageUrl,
      fileName,
      sha256,
      width,
      height,
      verified,
      integrationStatus,
      issues,
      issueDetails,
      sourceWebsite: attr?.sourceWebsite ?? (originSource === 'builtin_official_scan' ? 'Built-In Official Scan' : originSource === 'published_shared_art' ? 'Published Shared Art Library' : null),
      sourcePageUrl: attr?.sourcePageUrl ?? null,
      originalFolderPath: attr?.originalFolderPath ?? null,
      isRecovered,
    });
  }

  // Second pass: flag duplicate artwork SHA-256 across different cards & compute statuses
  const setMap = new Map<string, RecoverySetSummary>();
  const cards: RecoveryCardAuditItem[] = [];

  let verifiedArtwork = 0;
  let missingArtwork = 0;
  let awaitingRecovery = 0;
  let awaitingManualReview = 0;
  let successfullyRecovered = 0;
  let unresolvedProblems = 0;
  let intentionallyUnavailable = 0;
  let brokenReferences = 0;
  let missingFiles = 0;
  let invalidStoragePaths = 0;
  let unverifiedArtwork = 0;
  let incorrectMappings = 0;
  let duplicateArtworkCards = 0;
  let placeholderCards = 0;

  for (const row of rawAudits) {
    const review = reviewLedger.byCardId[row.card.id] || null;
    const isUnavailable = Boolean(review?.intentionallyUnavailable);

    if (row.sha256) {
      const dupList = shaToCardIds.get(row.sha256) || [];
      if (dupList.length > 1) {
        row.issues.push('duplicate_artwork');
        row.issueDetails.push(
          `Same image checksum shared with ${dupList.length - 1} other card(s): ${dupList
            .filter((id) => id !== row.card.id)
            .slice(0, 3)
            .join(', ')}.`
        );
      }
    }

    const hasPcCandidate = pcCandidateIds.has(row.card.id);
    const hasPonyRecCandidate = Boolean(review?.lastSearch?.ponyRec?.candidates?.length);
    const hasWikiCandidate = Boolean(review?.lastSearch?.kayouWiki?.candidates?.length);

    let status: RecoveryCardAuditItem['status'];
    const fatalProblem = row.issues.some((iss) =>
      ['broken_reference', 'missing_file', 'invalid_storage_path', 'incorrect_mapping', 'integration_failed'].includes(iss)
    );

    if (isUnavailable && row.originSource === 'none') {
      status = 'intentionally_unavailable';
      intentionallyUnavailable++;
    } else if (fatalProblem) {
      status = 'unresolved_problem';
      unresolvedProblems++;
    } else if (row.originSource === 'none') {
      if (hasPcCandidate || hasPonyRecCandidate || hasWikiCandidate) {
        status = 'awaiting_manual_review';
        awaitingManualReview++;
      } else {
        status = 'missing';
        awaitingRecovery++;
      }
      missingArtwork++;
    } else if (row.issues.includes('unverified_artwork')) {
      status = 'awaiting_manual_review';
      awaitingManualReview++;
    } else if (row.isRecovered && row.verified) {
      status = 'recovered_verified';
      verifiedArtwork++;
      successfullyRecovered++;
    } else {
      status = 'verified';
      verifiedArtwork++;
    }

    if (row.issues.includes('broken_reference')) brokenReferences++;
    if (row.issues.includes('missing_file')) missingFiles++;
    if (row.issues.includes('invalid_storage_path')) invalidStoragePaths++;
    if (row.issues.includes('unverified_artwork')) unverifiedArtwork++;
    if (row.issues.includes('incorrect_mapping')) incorrectMappings++;
    if (row.issues.includes('duplicate_artwork')) duplicateArtworkCards++;
    if (row.issues.includes('placeholder_only')) placeholderCards++;

    const setCode = row.card.setCode || 'OTHER';
    const setSum = setMap.get(setCode) || {
      setCode,
      totalCards: 0,
      verifiedCount: 0,
      missingCount: 0,
      recoveredCount: 0,
      problemCount: 0,
      unavailableCount: 0,
    };
    setSum.totalCards++;
    if (status === 'verified' || status === 'recovered_verified') setSum.verifiedCount++;
    if (status === 'recovered_verified') setSum.recoveredCount++;
    if (status === 'missing' || status === 'awaiting_manual_review') {
      if (row.originSource === 'none') setSum.missingCount++;
    }
    if (status === 'unresolved_problem') setSum.problemCount++;
    if (status === 'intentionally_unavailable') setSum.unavailableCount++;
    setMap.set(setCode, setSum);

    cards.push({
      cardId: row.card.id,
      cardNumber: row.card.cardNumber,
      cardName: row.card.name,
      setCode: row.card.setCode,
      rarity: row.card.rarity,
      subtype: row.card.subtype,
      variant: inferCardVariant(row.card),
      status,
      originSource: row.originSource,
      currentImageUrl: row.imageUrl,
      currentFileName: row.fileName,
      currentSha256: row.sha256,
      width: row.width,
      height: row.height,
      integrationStatus: row.integrationStatus,
      issues: row.issues,
      issueDetails: row.issueDetails,
      sourceWebsite: row.sourceWebsite,
      sourcePageUrl: row.sourcePageUrl,
      originalFolderPath: row.originalFolderPath,
      hasPcCandidate,
      hasPonyRecCandidate,
      hasWikiCandidate,
    });
  }

  return {
    scannedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    publishedVersion: pub.version,
    storageLocationsChecked,
    summary: {
      totalCards: allCards.length,
      verifiedArtwork,
      missingArtwork,
      awaitingRecovery,
      awaitingManualReview,
      successfullyRecovered,
      unresolvedProblems,
      intentionallyUnavailable,
      brokenReferences,
      missingFiles,
      invalidStoragePaths,
      unverifiedArtwork,
      incorrectMappings,
      duplicateArtworkCards,
      placeholderCards,
    },
    bySet: Array.from(setMap.values()).sort((a, b) => a.setCode.localeCompare(b.setCode)),
    cards,
  };
}

// ============================================================================
// B. PC FOLDER & ZIP RECOVERY (RESUMABLE, FOLDER-PATH AWARE)
// ============================================================================

interface CardLookupContext {
  allCards: KayouCard[];
  byIdCanon: Map<string, KayouCard>;
  byNumCanon: Map<string, KayouCard[]>;
  byBaseNum: Map<string, KayouCard[]>;
  byNameNorm: Map<string, KayouCard[]>;
  existingByCardId: Map<string, { sha256: string | null; imageUrl: string | null; verified: boolean; fileName: string | null }>;
  existingCardIdBySha: Map<string, string[]>;
}

function buildCardLookupContext(): CardLookupContext {
  ensureCardDbLoaded();
  const allCards = cardDB.getAllCards();
  const byIdCanon = new Map<string, KayouCard>();
  const byNumCanon = new Map<string, KayouCard[]>();
  const byBaseNum = new Map<string, KayouCard[]>();
  const byNameNorm = new Map<string, KayouCard[]>();

  for (const c of allCards) {
    byIdCanon.set(canonicalizeCardCode(c.id), c);
    const numCanon = canonicalizeCardCode(c.cardNumber);
    const numArr = byNumCanon.get(numCanon) || [];
    numArr.push(c);
    byNumCanon.set(numCanon, numArr);

    const baseNum = numCanon.replace(/^ALT:/, '');
    const baseArr = byBaseNum.get(baseNum) || [];
    baseArr.push(c);
    byBaseNum.set(baseNum, baseArr);

    const nameNorm = normalizeCardName(c.name);
    const nameArr = byNameNorm.get(nameNorm) || [];
    nameArr.push(c);
    byNameNorm.set(nameNorm, nameArr);
  }

  const registry = buildCentralCardImageRegistryPayload();
  const existingByCardId = new Map<
    string,
    { sha256: string | null; imageUrl: string | null; verified: boolean; fileName: string | null }
  >();
  const existingCardIdBySha = new Map<string, string[]>();

  for (const [cardId, entry] of Object.entries(registry.entries)) {
    existingByCardId.set(cardId, {
      sha256: entry.sha256,
      imageUrl: entry.imageUrl,
      verified: entry.verified,
      fileName: entry.fileName,
    });
    if (entry.sha256) {
      const list = existingCardIdBySha.get(entry.sha256) || [];
      list.push(cardId);
      existingCardIdBySha.set(entry.sha256, list);
    }
  }

  return {
    allCards,
    byIdCanon,
    byNumCanon,
    byBaseNum,
    byNameNorm,
    existingByCardId,
    existingCardIdBySha,
  };
}

function extractFolderSetAndRarityHints(relativePath: string): {
  folderPath: string;
  setHint: string | null;
  rarityHint: string | null;
  isAltHint: boolean;
} {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  const folderParts = parts.slice(0, -1);
  const folderPath = folderParts.join('/');
  const upperPath = normalized.toUpperCase();

  let setHint: string | null = null;
  const setMatch = upperPath.match(/(?:^|[/_\-\s])(BP\d{2}|SD\d{2}|S\d+|PR|TK|EX\d{2})(?:$|[/_\-\s])/);
  if (setMatch) setHint = setMatch[1];

  let rarityHint: string | null = null;
  const rarMatch = upperPath.match(/(?:^|[/_\-\s])(SC|SGR|UR|SSR|SR|RR|R|N|PR|LGR|CR|SP|HR)(?:$|[/_\-\s])/);
  if (rarMatch) rarityHint = rarMatch[1];

  const isAltHint =
    normalized.includes('※') ||
    /(?:^|[/_\-\s])(alt|parallel|secret)(?:$|[/_\-\s.])/i.test(normalized);

  return { folderPath, setHint, rarityHint, isAltHint };
}

function matchPcFileToCards(
  originalFileName: string,
  relativePath: string,
  sha256: string,
  ctx: CardLookupContext
): {
  matchedCard: KayouCard | null;
  confidence: RecoveryConfidenceLevel;
  matchPriority: 1 | 2 | 3 | 4 | 5;
  matchReason: string;
  candidates: PcRecoveryFileEntry['candidateCardIds'];
  looksLikeCardCode: boolean;
} {
  const stem = originalFileName.replace(/\.[^.]+$/, '').trim();
  const { folderPath, setHint, rarityHint, isAltHint } = extractFolderSetAndRarityHints(relativePath);
  const stemWithAlt = isAltHint && !stem.startsWith('※') ? `※${stem}` : stem;

  // Extract explicit card code tokens from filename or path (e.g., SD01-RR-001, BP01-UR01, S1-SR-005, ※S1-UR-01)
  const codePattern = /(※?[A-Z]{1,4}\d{0,2}[_-]?[A-Z]{1,4}[_-]?\d{1,4}(?:[_-]alt)?)/gi;
  const rawCodes: string[] = [];
  for (const m of stem.matchAll(codePattern)) {
    if (m[1]) rawCodes.push(m[1]);
  }
  const looksLikeCardCode = rawCodes.length > 0;

  // Priority 1a: Exact filename stem == card ID
  const directIdMatch = ctx.byIdCanon.get(canonicalizeCardCode(stemWithAlt)) || ctx.byIdCanon.get(canonicalizeCardCode(stem));
  if (directIdMatch) {
    return {
      matchedCard: directIdMatch,
      confidence: 'exact_match',
      matchPriority: 1,
      matchReason: `Priority 1: Exact card ID match from filename "${originalFileName}"${folderPath ? ` (folder: ${folderPath})` : ''}.`,
      candidates: [
        {
          cardId: directIdMatch.id,
          cardNumber: directIdMatch.cardNumber,
          cardName: directIdMatch.name,
          setCode: directIdMatch.setCode,
          rarity: directIdMatch.rarity,
          confidence: 'exact_match',
          reason: 'Exact card ID match',
        },
      ],
      looksLikeCardCode: true,
    };
  }

  // Priority 1b: Exact extracted code == card ID or setCode + cardNumber
  for (const code of rawCodes) {
    const codeCanon = canonicalizeCardCode(isAltHint && !code.startsWith('※') ? `※${code}` : code);
    const idHit = ctx.byIdCanon.get(codeCanon);
    if (idHit) {
      return {
        matchedCard: idHit,
        confidence: 'exact_match',
        matchPriority: 1,
        matchReason: `Priority 1: Exact card ID "${idHit.id}" extracted from "${originalFileName}".`,
        candidates: [
          {
            cardId: idHit.id,
            cardNumber: idHit.cardNumber,
            cardName: idHit.name,
            setCode: idHit.setCode,
            rarity: idHit.rarity,
            confidence: 'exact_match',
            reason: 'Exact card ID extracted',
          },
        ],
        looksLikeCardCode: true,
      };
    }

    const numHits = ctx.byNumCanon.get(codeCanon);
    if (numHits && numHits.length === 1) {
      const hit = numHits[0];
      return {
        matchedCard: hit,
        confidence: 'exact_match',
        matchPriority: 2,
        matchReason: `Priority 2: Exact set (${hit.setCode}) & card number (${hit.cardNumber}) extracted from "${originalFileName}".`,
        candidates: [
          {
            cardId: hit.id,
            cardNumber: hit.cardNumber,
            cardName: hit.name,
            setCode: hit.setCode,
            rarity: hit.rarity,
            confidence: 'exact_match',
            reason: 'Exact set & card number',
          },
        ],
        looksLikeCardCode: true,
      };
    }
    if (numHits && numHits.length > 1) {
      const filtered = setHint ? numHits.filter((c) => normalizeSetCode(c.setCode) === setHint) : numHits;
      if (filtered.length === 1) {
        const hit = filtered[0];
        return {
          matchedCard: hit,
          confidence: 'exact_match',
          matchPriority: 2,
          matchReason: `Priority 2: Exact card number (${hit.cardNumber}) disambiguated by folder set (${setHint}).`,
          candidates: filtered.map((c) => ({
            cardId: c.id,
            cardNumber: c.cardNumber,
            cardName: c.name,
            setCode: c.setCode,
            rarity: c.rarity,
            confidence: 'exact_match',
            reason: 'Number + folder set match',
          })),
          looksLikeCardCode: true,
        };
      }
      return {
        matchedCard: filtered[0] || numHits[0],
        confidence: 'possible_match',
        matchPriority: 4,
        matchReason: `Multiple cards share code "${code}" — manual disambiguation required.`,
        candidates: numHits.slice(0, 6).map((c) => ({
          cardId: c.id,
          cardNumber: c.cardNumber,
          cardName: c.name,
          setCode: c.setCode,
          rarity: c.rarity,
          confidence: 'possible_match',
          reason: 'Shared card number candidate',
        })),
        looksLikeCardCode: true,
      };
    }
  }

  // Priority 2b: Combine folder set hint + filename number (e.g., folder "SD01/RR/" + file "001.png" -> SD01-RR-001)
  if (setHint) {
    const shortNumMatch = stem.match(/(?:^|[_\-\s])([A-Z]{1,4})?[_\-]?0*(\d{1,4})(?:$|[_\-\s])/i);
    if (shortNumMatch) {
      const rarPart = (shortNumMatch[1] || rarityHint || '').toUpperCase();
      const numPart = shortNumMatch[2];
      if (rarPart && numPart) {
        const synthesized = `${isAltHint ? '※' : ''}${setHint}-${rarPart}-${numPart.padStart(3, '0')}`;
        const synthCanon = canonicalizeCardCode(synthesized);
        const hits = ctx.byNumCanon.get(synthCanon) || [];
        if (hits.length === 1) {
          const hit = hits[0];
          return {
            matchedCard: hit,
            confidence: 'exact_match',
            matchPriority: 2,
            matchReason: `Priority 2: Exact set/rarity/number reconstructed from folder path "${folderPath}/${originalFileName}" -> ${hit.cardNumber}.`,
            candidates: [
              {
                cardId: hit.id,
                cardNumber: hit.cardNumber,
                cardName: hit.name,
                setCode: hit.setCode,
                rarity: hit.rarity,
                confidence: 'exact_match',
                reason: 'Folder structure + filename code match',
              },
            ],
            looksLikeCardCode: true,
          };
        }
      }
    }
  }

  // Priority 2c: Check existing SHA-256 fingerprint match in Central Card Image Registry
  const shaCardIds = ctx.existingCardIdBySha.get(sha256) || [];
  if (shaCardIds.length === 1) {
    const existingCard = ctx.allCards.find((c) => c.id === shaCardIds[0]);
    if (existingCard) {
      return {
        matchedCard: existingCard,
        confidence: 'exact_match',
        matchPriority: 2,
        matchReason: `Priority 2: Exact SHA-256 binary fingerprint match with existing card "${existingCard.cardNumber} ${existingCard.name}".`,
        candidates: [
          {
            cardId: existingCard.id,
            cardNumber: existingCard.cardNumber,
            cardName: existingCard.name,
            setCode: existingCard.setCode,
            rarity: existingCard.rarity,
            confidence: 'exact_match',
            reason: 'Exact SHA-256 fingerprint match',
          },
        ],
        looksLikeCardCode,
      };
    }
  }

  // Priority 3/4: Card Name + Folder Set + Rarity matching
  const cleanedName = normalizeCardName(
    stem
      .replace(/(?:^|[_\-\s])(BP\d{2}|SD\d{2}|S\d+|PR|TK|EX\d{2})(?:$|[_\-\s])/gi, ' ')
      .replace(/(?:^|[_\-\s])(SC|SGR|UR|SSR|SR|RR|R|N|LGR|CR|SP|HR)(?:$|[_\-\s])/gi, ' ')
      .replace(/\b0*\d{1,4}\b/g, ' ')
  );

  if (cleanedName.length >= 3) {
    const scored: Array<{ card: KayouCard; score: number; confidence: RecoveryConfidenceLevel; priority: 1 | 2 | 3 | 4 | 5; reason: string }> = [];
    for (const c of ctx.allCards) {
      const cName = normalizeCardName(c.name);
      if (cName !== cleanedName && !cName.includes(cleanedName) && !cleanedName.includes(cName)) {
        continue;
      }
      const ev = evaluateCardMatchPriority(c, {
        cardName: cleanedName,
        setCode: setHint,
        rarity: rarityHint,
        variant: isAltHint ? 'alt' : 'standard',
      });
      scored.push({
        card: c,
        score: ev.score,
        confidence: ev.confidence,
        priority: ev.matchPriority,
        reason: ev.matchReason,
      });
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length > 0) {
      const top = scored[0];
      const ambiguousTop = scored.length > 1 && scored[1].score >= top.score - 5;
      const finalConfidence: RecoveryConfidenceLevel = ambiguousTop
        ? 'possible_match'
        : top.confidence === 'exact_match'
          ? 'high_confidence'
          : top.confidence;
      return {
        matchedCard: top.card,
        confidence: finalConfidence,
        matchPriority: top.priority,
        matchReason: ambiguousTop
          ? `Multiple cards match name "${cleanedName}"${setHint ? ` in set ${setHint}` : ''} — manual confirmation required.`
          : top.reason,
        candidates: scored.slice(0, 6).map((s) => ({
          cardId: s.card.id,
          cardNumber: s.card.cardNumber,
          cardName: s.card.name,
          setCode: s.card.setCode,
          rarity: s.card.rarity,
          confidence: s.confidence,
          reason: s.reason,
        })),
        looksLikeCardCode,
      };
    }
  }

  return {
    matchedCard: null,
    confidence: 'unverified_match',
    matchPriority: 5,
    matchReason: looksLikeCardCode
      ? 'Filename resembles a card code not present in the current 1,022-card catalog.'
      : 'No matching card found by ID, set/number, folder path, SHA-256, or name — assign manually.',
    candidates: [],
    looksLikeCardCode,
  };
}

function classifyPcEntry(
  matchRes: ReturnType<typeof matchPcFileToCards>,
  sha256: string,
  seenShaInBatch: Set<string>,
  ctx: CardLookupContext
): PcFileClassification {
  if (seenShaInBatch.has(sha256)) {
    return 'duplicate_in_batch';
  }
  if (!matchRes.matchedCard) {
    return matchRes.looksLikeCardCode ? 'unregistered_new_card' : 'no_matching_card';
  }
  if (matchRes.confidence !== 'exact_match') {
    return 'needs_manual_id';
  }
  const existing = ctx.existingByCardId.get(matchRes.matchedCard.id);
  if (!existing || !existing.verified) {
    return 'missing_from_game';
  }
  if (existing.sha256 && existing.sha256 === sha256) {
    return 'already_present';
  }
  // Card already has verified artwork with a different image checksum
  return 'already_present';
}

function recomputePcSessionSummary(session: PcRecoverySession): void {
  const s = {
    alreadyPresent: 0,
    missingFromGame: 0,
    incorrectMappings: 0,
    noMatchingCard: 0,
    unregisteredNewCards: 0,
    needsManualId: 0,
    duplicatesInBatch: 0,
    invalidFiles: 0,
    exactMatches: 0,
    uncertainMatches: 0,
  };

  let importedCount = 0;
  let failedCount = 0;
  for (const e of session.entries) {
    if (e.classification === 'already_present') s.alreadyPresent++;
    else if (e.classification === 'missing_from_game') s.missingFromGame++;
    else if (e.classification === 'incorrect_mapping') s.incorrectMappings++;
    else if (e.classification === 'no_matching_card') s.noMatchingCard++;
    else if (e.classification === 'unregistered_new_card') s.unregisteredNewCards++;
    else if (e.classification === 'needs_manual_id') s.needsManualId++;
    else if (e.classification === 'duplicate_in_batch') s.duplicatesInBatch++;
    else if (e.classification === 'invalid_file') s.invalidFiles++;

    if (e.confidence === 'exact_match' && e.matchedCardId) s.exactMatches++;
    else if (e.matchedCardId) s.uncertainMatches++;

    if (e.imported) importedCount++;
    if (e.importStatus === 'failed' || e.importStatus === 'UPLOADED — IN-GAME INTEGRATION FAILED') {
      failedCount++;
    }
  }

  session.totalFiles = session.entries.length;
  session.importedCount = importedCount;
  session.failedCount = failedCount;
  session.summary = s;
}

export function listPcRecoverySessions(): PcRecoverySession[] {
  return getAllPcSessionsInternal().map((s) => ({
    ...s,
    entries: s.entries.slice(0, 200),
  }));
}

export function getPcRecoverySession(sessionId: string): PcRecoverySession | null {
  try {
    const filePath = safeResolveInDir(getPcSessionsDir(), `${sanitizeIdSegment(sessionId, 64)}.json`);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as PcRecoverySession;
  } catch {
    return null;
  }
}

export function readPcStagedEntryImage(
  sessionId: string,
  entryId: string
): { buffer: Buffer; mimeType: string; fileName: string } | null {
  const session = getPcRecoverySession(sessionId);
  if (!session) return null;
  const entry = session.entries.find((e) => e.entryId === entryId);
  if (!entry) return null;
  const stageDir = getPcStagingDir(session.sessionId);
  const candidates = fs.readdirSync(stageDir).filter((f) => f.startsWith(`${sanitizeIdSegment(entryId, 40)}.`));
  if (candidates.length === 0) return null;
  const filePath = safeResolveInDir(stageDir, candidates[0]);
  if (!fs.existsSync(filePath)) return null;
  return {
    buffer: fs.readFileSync(filePath),
    mimeType: entry.mimeType || 'image/png',
    fileName: entry.originalFileName,
  };
}

export interface IncomingPcFilePayload {
  originalFileName: string;
  relativePath?: string;
  dataBase64: string;
}

function ingestPcFilesIntoSession(
  session: PcRecoverySession,
  files: IncomingPcFilePayload[]
): PcRecoverySession {
  const ctx = buildCardLookupContext();
  const stageDir = getPcStagingDir(session.sessionId);
  const seenShaInBatch = new Set<string>(session.entries.map((e) => e.sha256).filter(Boolean));
  const seenPathInBatch = new Set<string>(session.entries.map((e) => e.relativePath));

  for (const rawFile of files) {
    const origName = sanitizeFileSegment(path.basename(rawFile.originalFileName || 'card.png'), 120);
    const relPath = String(rawFile.relativePath || origName)
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.\./g, '_');

    // Resumable batch idempotency: skip exact same relativePath already staged in this session
    if (seenPathInBatch.has(relPath)) continue;
    seenPathInBatch.add(relPath);

    const { folderPath } = extractFolderSetAndRarityHints(relPath);
    const entryId = `pce_${crypto.randomBytes(6).toString('hex')}`;

    const cleanB64 = String(rawFile.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');

    if (!buf || buf.length === 0 || buf.length > MAX_SINGLE_IMAGE_BYTES) {
      session.entries.push({
        entryId,
        originalFileName: origName,
        relativePath: relPath,
        folderPath,
        byteSize: buf?.length ?? 0,
        mimeType: 'application/octet-stream',
        width: null,
        height: null,
        sha256: '',
        classification: 'invalid_file',
        confidence: 'unverified_match',
        matchPriority: 5,
        matchReason:
          buf.length > MAX_SINGLE_IMAGE_BYTES
            ? 'File exceeds 10 MB maximum image size.'
            : 'File is empty or unreadable.',
        matchedCardId: null,
        matchedCardNumber: null,
        matchedCardName: null,
        matchedSetCode: null,
        matchedRarity: null,
        existingCardSha256: null,
        existingCardImageUrl: null,
        candidateCardIds: [],
        imported: false,
        importStatus: 'failed',
        importError: 'Invalid file size.',
        stagedPreviewUrl: null,
      });
      continue;
    }

    const header = inspectImageBuffer(buf);
    if (!header) {
      session.entries.push({
        entryId,
        originalFileName: origName,
        relativePath: relPath,
        folderPath,
        byteSize: buf.length,
        mimeType: 'application/octet-stream',
        width: null,
        height: null,
        sha256: computeBufferSha256(buf),
        classification: 'invalid_file',
        confidence: 'unverified_match',
        matchPriority: 5,
        matchReason: 'Rejected: unsupported or corrupted image format (must be PNG, JPEG, WebP, or GIF).',
        matchedCardId: null,
        matchedCardNumber: null,
        matchedCardName: null,
        matchedSetCode: null,
        matchedRarity: null,
        existingCardSha256: null,
        existingCardImageUrl: null,
        candidateCardIds: [],
        imported: false,
        importStatus: 'failed',
        importError: 'Invalid image magic bytes.',
        stagedPreviewUrl: null,
      });
      continue;
    }

    const sha256 = computeBufferSha256(buf);
    const stagedPath = safeResolveInDir(stageDir, `${entryId}.${header.ext}`);
    writeFileAtomic(stagedPath, buf);

    const matchRes = matchPcFileToCards(origName, relPath, sha256, ctx);
    const classification = classifyPcEntry(matchRes, sha256, seenShaInBatch, ctx);
    seenShaInBatch.add(sha256);

    const existing = matchRes.matchedCard ? ctx.existingByCardId.get(matchRes.matchedCard.id) : null;

    session.entries.push({
      entryId,
      originalFileName: origName,
      relativePath: relPath,
      folderPath,
      byteSize: buf.length,
      mimeType: header.mimeType,
      width: header.width,
      height: header.height,
      sha256,
      classification,
      confidence: matchRes.confidence,
      matchPriority: matchRes.matchPriority,
      matchReason: matchRes.matchReason,
      matchedCardId: matchRes.matchedCard?.id ?? null,
      matchedCardNumber: matchRes.matchedCard?.cardNumber ?? null,
      matchedCardName: matchRes.matchedCard?.name ?? null,
      matchedSetCode: matchRes.matchedCard?.setCode ?? null,
      matchedRarity: matchRes.matchedCard?.rarity ?? null,
      existingCardSha256: existing?.sha256 ?? null,
      existingCardImageUrl: existing?.imageUrl ?? null,
      candidateCardIds: matchRes.candidates,
      imported: false,
      importStatus: null,
      importError: null,
      stagedPreviewUrl: `/api/dev/card-recovery/pc-sessions/${encodeURIComponent(session.sessionId)}/preview/${encodeURIComponent(entryId)}`,
    });
  }

  recomputePcSessionSummary(session);
  savePcSession(session);
  return session;
}

export function createOrAppendPcFilesSession(options: {
  sessionId?: string | null;
  sourceLabel?: string;
  sourceType?: 'files' | 'folders';
  files: IncomingPcFilePayload[];
  actor: string;
}): PcRecoverySession {
  let session: PcRecoverySession | null = options.sessionId
    ? getPcRecoverySession(options.sessionId)
    : null;

  if (!session) {
    const now = Date.now();
    const sessionId = `pcs-${now}-${crypto.randomBytes(3).toString('hex')}`;
    session = {
      sessionId,
      sourceLabel: options.sourceLabel?.trim() || 'PC Card Image Library Upload',
      sourceType: options.sourceType || 'folders',
      createdAt: now,
      updatedAt: now,
      createdBy: options.actor,
      status: 'preview_ready',
      preImportBackupId: null,
      totalFiles: 0,
      processedFiles: 0,
      importedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      summary: {
        alreadyPresent: 0,
        missingFromGame: 0,
        incorrectMappings: 0,
        noMatchingCard: 0,
        unregisteredNewCards: 0,
        needsManualId: 0,
        duplicatesInBatch: 0,
        invalidFiles: 0,
        exactMatches: 0,
        uncertainMatches: 0,
      },
      entries: [],
    };
  }

  return ingestPcFilesIntoSession(session, options.files);
}

export function createPcRecoverySessionFromZip(options: {
  tempZipPath: string;
  archiveFileName: string;
  actor: string;
}): PcRecoverySession {
  let zip: AdmZip;
  try {
    zip = new AdmZip(options.tempZipPath);
  } catch {
    throw new Error('Uploaded file is not a valid ZIP archive.');
  }

  const rawEntries = zip.getEntries();
  if (rawEntries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive contains ${rawEntries.length} entries, exceeding safety limit (${MAX_ZIP_ENTRIES}).`);
  }

  const now = Date.now();
  const sessionId = `pcs-${now}-${crypto.randomBytes(3).toString('hex')}`;
  const session: PcRecoverySession = {
    sessionId,
    sourceLabel: sanitizeFileSegment(options.archiveFileName || 'pc_library.zip', 120),
    sourceType: 'zip',
    createdAt: now,
    updatedAt: now,
    createdBy: options.actor,
    status: 'preview_ready',
    preImportBackupId: null,
    totalFiles: 0,
    processedFiles: 0,
    importedCount: 0,
    skippedCount: 0,
    failedCount: 0,
    summary: {
      alreadyPresent: 0,
      missingFromGame: 0,
      incorrectMappings: 0,
      noMatchingCard: 0,
      unregisteredNewCards: 0,
      needsManualId: 0,
      duplicatesInBatch: 0,
      invalidFiles: 0,
      exactMatches: 0,
      uncertainMatches: 0,
    },
    entries: [],
  };

  const ctx = buildCardLookupContext();
  const stageDir = getPcStagingDir(session.sessionId);
  const seenShaInBatch = new Set<string>();

  for (const zEntry of rawEntries) {
    if (zEntry.isDirectory) continue;
    const rawHeaderName = Buffer.isBuffer(zEntry.rawEntryName)
      ? zEntry.rawEntryName.toString('utf8')
      : String(zEntry.entryName || '');
    const rawName = String(zEntry.entryName || '').replace(/\\/g, '/');
    const rawHeaderNorm = rawHeaderName.replace(/\\/g, '/');
    // Strict Zip-Slip check on BOTH raw header bytes and normalized entryName
    const isUnsafePath = (p: string): boolean =>
      p.startsWith('/') ||
      /^[A-Za-z]:/.test(p) ||
      p.includes('\0') ||
      p.split('/').some((seg) => seg === '..');
    if (isUnsafePath(rawHeaderNorm) || isUnsafePath(rawName)) {
      throw new Error(`ZIP security check failed: unsafe entry path "${rawHeaderName}" blocked.`);
    }
    // Skip macOS metadata and non-image helper files silently
    if (rawName.startsWith('__MACOSX/') || path.basename(rawName).startsWith('._')) continue;
    const extLower = path.extname(rawName).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extLower)) {
      continue;
    }

    const buf = zEntry.getData();
    const origName = sanitizeFileSegment(path.basename(rawName), 120);
    const { folderPath } = extractFolderSetAndRarityHints(rawName);
    const entryId = `pce_${crypto.randomBytes(6).toString('hex')}`;

    if (!buf || buf.length === 0 || buf.length > MAX_SINGLE_IMAGE_BYTES) {
      session.entries.push({
        entryId,
        originalFileName: origName,
        relativePath: rawName,
        folderPath,
        byteSize: buf?.length ?? 0,
        mimeType: 'application/octet-stream',
        width: null,
        height: null,
        sha256: '',
        classification: 'invalid_file',
        confidence: 'unverified_match',
        matchPriority: 5,
        matchReason: 'Image file in ZIP is empty or exceeds 10 MB safety limit.',
        matchedCardId: null,
        matchedCardNumber: null,
        matchedCardName: null,
        matchedSetCode: null,
        matchedRarity: null,
        existingCardSha256: null,
        existingCardImageUrl: null,
        candidateCardIds: [],
        imported: false,
        importStatus: 'failed',
        importError: 'Invalid image size in ZIP.',
        stagedPreviewUrl: null,
      });
      continue;
    }

    const header = inspectImageBuffer(buf);
    if (!header) {
      session.entries.push({
        entryId,
        originalFileName: origName,
        relativePath: rawName,
        folderPath,
        byteSize: buf.length,
        mimeType: 'application/octet-stream',
        width: null,
        height: null,
        sha256: computeBufferSha256(buf),
        classification: 'invalid_file',
        confidence: 'unverified_match',
        matchPriority: 5,
        matchReason: 'Image file in ZIP failed PNG/JPEG/WebP/GIF magic-byte validation.',
        matchedCardId: null,
        matchedCardNumber: null,
        matchedCardName: null,
        matchedSetCode: null,
        matchedRarity: null,
        existingCardSha256: null,
        existingCardImageUrl: null,
        candidateCardIds: [],
        imported: false,
        importStatus: 'failed',
        importError: 'Invalid image format.',
        stagedPreviewUrl: null,
      });
      continue;
    }

    const sha256 = computeBufferSha256(buf);
    const stagedPath = safeResolveInDir(stageDir, `${entryId}.${header.ext}`);
    writeFileAtomic(stagedPath, buf);

    const matchRes = matchPcFileToCards(origName, rawName, sha256, ctx);
    const classification = classifyPcEntry(matchRes, sha256, seenShaInBatch, ctx);
    seenShaInBatch.add(sha256);

    const existing = matchRes.matchedCard ? ctx.existingByCardId.get(matchRes.matchedCard.id) : null;

    session.entries.push({
      entryId,
      originalFileName: origName,
      relativePath: rawName,
      folderPath,
      byteSize: buf.length,
      mimeType: header.mimeType,
      width: header.width,
      height: header.height,
      sha256,
      classification,
      confidence: matchRes.confidence,
      matchPriority: matchRes.matchPriority,
      matchReason: matchRes.matchReason,
      matchedCardId: matchRes.matchedCard?.id ?? null,
      matchedCardNumber: matchRes.matchedCard?.cardNumber ?? null,
      matchedCardName: matchRes.matchedCard?.name ?? null,
      matchedSetCode: matchRes.matchedCard?.setCode ?? null,
      matchedRarity: matchRes.matchedCard?.rarity ?? null,
      existingCardSha256: existing?.sha256 ?? null,
      existingCardImageUrl: existing?.imageUrl ?? null,
      candidateCardIds: matchRes.candidates,
      imported: false,
      importStatus: null,
      importError: null,
      stagedPreviewUrl: `/api/dev/card-recovery/pc-sessions/${encodeURIComponent(session.sessionId)}/preview/${encodeURIComponent(entryId)}`,
    });
  }

  recomputePcSessionSummary(session);
  savePcSession(session);
  return session;
}

export function updatePcRecoveryEntryMapping(options: {
  sessionId: string;
  entryId: string;
  targetCardId: string;
  actor: string;
}): PcRecoverySession {
  ensureCardDbLoaded();
  const session = getPcRecoverySession(options.sessionId);
  if (!session) throw new Error('PC recovery session not found.');
  const entry = session.entries.find((e) => e.entryId === options.entryId);
  if (!entry) throw new Error('PC recovery entry not found.');

  const card = cardDB.getCardById(options.targetCardId);
  if (!card) throw new Error(`Card "${options.targetCardId}" does not exist in the card database.`);

  const registry = buildCentralCardImageRegistryPayload();
  const existing = registry.entries[card.id];

  entry.matchedCardId = card.id;
  entry.matchedCardNumber = card.cardNumber;
  entry.matchedCardName = card.name;
  entry.matchedSetCode = card.setCode;
  entry.matchedRarity = card.rarity;
  entry.existingCardSha256 = existing?.sha256 ?? null;
  entry.existingCardImageUrl = existing?.imageUrl ?? null;
  entry.confidence = 'exact_match';
  entry.matchPriority = 1;
  entry.matchReason = `Manually confirmed mapping to ${card.cardNumber} ${card.name} by ${options.actor}.`;
  entry.classification = existing && existing.verified ? 'already_present' : 'missing_from_game';

  recomputePcSessionSummary(session);
  savePcSession(session);
  return session;
}

// ============================================================================
// G & H. 12-STEP IMPORT & IN-GAME INTEGRATION PIPELINE
// ============================================================================

export interface ImportApprovedArtworkInput {
  cardId: string;
  originSource: ArtworkOriginSource;
  actor: string;
  // Exactly one of these 3 image sources must be provided:
  pcSessionId?: string | null;
  pcEntryId?: string | null;
  externalImageUrl?: string | null;
  manualFileBase64?: string | null;
  manualFileName?: string | null;
  // Provenance & safety controls
  originalFileName?: string | null;
  originalFolderPath?: string | null;
  sourceWebsite?: string | null;
  sourcePageUrl?: string | null;
  attributionNote?: string | null;
  licenseOrTermsNote?: string | null;
  retrievedAt?: number | null;
  overwriteExisting?: boolean;
  confidenceConfirmed?: boolean;
  confidenceLevel?: RecoveryConfidenceLevel;
}

export async function importApprovedCardArtwork(
  input: ImportApprovedArtworkInput
): Promise<ImportApprovedArtworkResult> {
  ensureCardDbLoaded();

  const verifiedSteps: ImportApprovedArtworkResult['verifiedSteps'] = {
    cardFound: false,
    formatValidated: false,
    dimensionsChecked: false,
    checksumGenerated: false,
    storedPermanently: false,
    retrievalVerified: false,
    registryUpdated: false,
    databaseUpdated: false,
    inGameResolved: false,
    unrelatedCardsUnchanged: false,
  };

  // Step 1: Locate target card in the card database (never create duplicates or modify stats)
  const card = cardDB.getCardById(input.cardId);
  if (!card) {
    return {
      ok: false,
      cardId: input.cardId,
      cardNumber: input.cardId,
      cardName: 'Unknown Card',
      integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
      publishedVersion: getPublishedCmsBundle().version,
      imageUrl: null,
      permanentUrl: null,
      assetId: null,
      sha256: null,
      width: null,
      height: null,
      byteSize: 0,
      originSource: input.originSource,
      verifiedSteps,
      error: `Card "${input.cardId}" not found in card database.`,
    };
  }
  verifiedSteps.cardFound = true;

  // Enforce strict approval rule: uncertain matches require explicit manual confirmation
  if (
    input.confidenceLevel &&
    input.confidenceLevel !== 'exact_match' &&
    !input.confidenceConfirmed
  ) {
    return {
      ok: false,
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      integrationStatus: 'UNVERIFIED',
      publishedVersion: getPublishedCmsBundle().version,
      imageUrl: null,
      permanentUrl: null,
      assetId: null,
      sha256: null,
      width: null,
      height: null,
      byteSize: 0,
      originSource: input.originSource,
      verifiedSteps,
      error:
        'Uncertain match cannot be imported without explicit manual approval (confidenceConfirmed=true).',
    };
  }

  // Protect verified existing artwork from accidental overwrite
  const existingRegistry = buildCentralCardImageRegistryPayload();
  const existingEntry = existingRegistry.entries[card.id];
  if (existingEntry?.verified && !input.overwriteExisting) {
    return {
      ok: false,
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      integrationStatus: 'UNVERIFIED',
      publishedVersion: existingRegistry.publishedVersion,
      imageUrl: existingEntry.imageUrl,
      permanentUrl: existingEntry.imageUrl,
      assetId: null,
      sha256: existingEntry.sha256,
      width: existingEntry.width,
      height: existingEntry.height,
      byteSize: existingEntry.byteSize,
      originSource: input.originSource,
      verifiedSteps,
      error:
        'Card already has verified artwork. Enable explicit overwrite to replace an existing verified card image.',
    };
  }

  // Step 2: Obtain image binary & validate format via magic bytes
  let imageBuffer: Buffer | null = null;
  let origFileName = input.originalFileName || `${card.cardNumber}.png`;
  let originalFolderPath = input.originalFolderPath ?? null;
  let sourceWebsite = input.sourceWebsite || 'Manual Upload';
  let sourcePageUrl = input.sourcePageUrl ?? null;
  let sourceImageUrl = input.externalImageUrl ?? null;

  if (input.pcSessionId && input.pcEntryId) {
    const staged = readPcStagedEntryImage(input.pcSessionId, input.pcEntryId);
    const session = getPcRecoverySession(input.pcSessionId);
    const entry = session?.entries.find((e) => e.entryId === input.pcEntryId);
    if (!staged || !entry) {
      return {
        ok: false,
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
        publishedVersion: existingRegistry.publishedVersion,
        imageUrl: null,
        permanentUrl: null,
        assetId: null,
        sha256: null,
        width: null,
        height: null,
        byteSize: 0,
        originSource: input.originSource,
        verifiedSteps,
        error: 'Staged PC image entry not found.',
      };
    }
    imageBuffer = staged.buffer;
    origFileName = entry.originalFileName;
    originalFolderPath = entry.folderPath || originalFolderPath;
    sourceWebsite = `PC Local Card Library (${session?.sourceLabel || 'Local Folder'})`;
  } else if (input.externalImageUrl) {
    const dl = await downloadAllowedExternalImage(input.externalImageUrl);
    if (!dl.ok) {
      return {
        ok: false,
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
        publishedVersion: existingRegistry.publishedVersion,
        imageUrl: null,
        permanentUrl: null,
        assetId: null,
        sha256: null,
        width: null,
        height: null,
        byteSize: 0,
        originSource: input.originSource,
        verifiedSteps,
        error: dl.error,
      };
    }
    imageBuffer = dl.buffer;
    sourceImageUrl = dl.finalUrl;
    origFileName =
      input.originalFileName ||
      sanitizeFileSegment(`${card.cardNumber}_${card.name}.${dl.ext}`, 100);
    if (!input.sourceWebsite) {
      sourceWebsite =
        input.originSource === 'ponyrec_recovered'
          ? 'PonyRec (ponyrec.net)'
          : input.originSource === 'kayou_wiki_recovered'
            ? 'My Little Pony Kayou Wiki (Miraheze)'
            : 'External Card Source';
    }
  } else if (input.manualFileBase64) {
    const cleanB64 = input.manualFileBase64.replace(/^data:[^;]+;base64,/, '');
    imageBuffer = Buffer.from(cleanB64, 'base64');
    origFileName = sanitizeFileSegment(input.manualFileName || origFileName, 120);
  }

  if (!imageBuffer || imageBuffer.length === 0 || imageBuffer.length > MAX_SINGLE_IMAGE_BYTES) {
    return {
      ok: false,
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
      publishedVersion: existingRegistry.publishedVersion,
      imageUrl: null,
      permanentUrl: null,
      assetId: null,
      sha256: null,
      width: null,
      height: null,
      byteSize: imageBuffer?.length ?? 0,
      originSource: input.originSource,
      verifiedSteps,
      error: 'Image binary is empty or exceeds 10 MB safety limit.',
    };
  }

  const header = inspectImageBuffer(imageBuffer);
  if (!header) {
    return {
      ok: false,
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
      publishedVersion: existingRegistry.publishedVersion,
      imageUrl: null,
      permanentUrl: null,
      assetId: null,
      sha256: null,
      width: null,
      height: null,
      byteSize: imageBuffer.length,
      originSource: input.originSource,
      verifiedSteps,
      error: 'Unsupported or corrupted image format (PNG, JPEG, WebP, or GIF required).',
    };
  }
  verifiedSteps.formatValidated = true;

  // Step 3: Check image dimensions
  if (
    header.width !== null &&
    header.height !== null &&
    (header.width <= 0 || header.height <= 0)
  ) {
    return {
      ok: false,
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
      publishedVersion: existingRegistry.publishedVersion,
      imageUrl: null,
      permanentUrl: null,
      assetId: null,
      sha256: null,
      width: header.width,
      height: header.height,
      byteSize: imageBuffer.length,
      originSource: input.originSource,
      verifiedSteps,
      error: 'Image dimensions are invalid (0x0).',
    };
  }
  verifiedSteps.dimensionsChecked = true;

  // Step 4: Generate SHA-256 checksum
  const sha256 = computeBufferSha256(imageBuffer);
  verifiedSteps.checksumGenerated = true;

  // Step 5: Store image permanently in CMS assets storage (and Firebase Storage if configured)
  const now = Date.now();
  const assetId = `asset_${now}_${crypto.randomBytes(4).toString('hex')}`;
  const storedFileName = `${assetId}.${header.ext}`;
  const assetsDir = getCmsAssetsDir();
  const storedPath = safeResolveInDir(assetsDir, storedFileName);

  writeFileAtomic(storedPath, imageBuffer);

  let storageProvider: RecoverySourceAttributionRecord['storageProvider'] = 'local_cms_disk';
  let permanentUrl = `/api/content/assets/${assetId}?v=${sha256.slice(0, 12)}`;
  let migrationStatus: RecoverySourceAttributionRecord['migrationStatus'] = 'not_migrated';

  const storageStatus = getPermanentStorageStatus();
  if (storageStatus.firebaseStorageConfigured) {
    const remoteRel = `recovered/${sanitizeFileSegment(card.setCode || 'OTHER', 24)}/${sanitizeFileSegment(card.id, 60)}_${sha256.slice(0, 12)}.${header.ext}`;
    const up = await uploadObjectToFirebaseStorage(remoteRel, imageBuffer, header.mimeType, {
      cardId: card.id,
      cardNumber: card.cardNumber,
      originSource: input.originSource,
    });
    if (up.ok) {
      const ver = await verifyObjectInFirebaseStorage(up.objectPath, sha256);
      if (ver.ok) {
        storageProvider = 'firebase_storage';
        permanentUrl = up.permanentUrl;
        migrationStatus = 'migrated_verified';
      }
    }
  }
  verifiedSteps.storedPermanently = true;

  // Step 6: Verify uploaded image can be retrieved & checksum matches
  const readBack = inspectDiskImage(storedPath);
  if (!readBack.exists || !readBack.valid || readBack.sha256 !== sha256 || readBack.byteSize !== imageBuffer.length) {
    return {
      ok: false,
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      integrationStatus: 'UPLOADED — IN-GAME INTEGRATION FAILED',
      publishedVersion: existingRegistry.publishedVersion,
      imageUrl: null,
      permanentUrl: null,
      assetId,
      sha256,
      width: header.width,
      height: header.height,
      byteSize: imageBuffer.length,
      originSource: input.originSource,
      verifiedSteps,
      error: 'Stored image read-back checksum verification failed.',
    };
  }
  verifiedSteps.retrievalVerified = true;

  // Snapshot unrelated card artwork count & hashes before writing DB
  const pub = getPublishedCmsBundle();
  const draft = getCmsDraftBundle();
  const assetsIndex = loadCmsAssetsIndex();
  const otherCardIdsBefore = Object.keys(pub.cardArtworks || {}).filter((id) => id !== card.id);
  const sampleBeforeHashes = otherCardIdsBefore.slice(0, 20).map((id) => ({
    id,
    url: pub.cardArtworks?.[id]?.publicUrl,
  }));

  const nextVersion = Math.max(1, (pub.version || 0) + 1);
  const cacheBustedUrl = `/api/content/assets/${assetId}?v=${sha256.slice(0, 12)}`;
  const orientation: 'portrait' | 'landscape' =
    header.width && header.height && header.width > header.height ? 'landscape' : 'portrait';

  // Step 7 & 8: Update CMS asset index, published.json, draft.json & recovery attribution ledger
  const assetRecord: CmsAssetRecord = {
    id: assetId,
    name: `${card.cardNumber} ${card.name}`,
    description: `Recovered card artwork (${input.originSource})`,
    category: 'card_artwork',
    originalFileName: sanitizeFileSegment(origFileName, 120),
    storedFileName,
    mimeType: header.mimeType,
    width: header.width ?? 0,
    height: header.height ?? 0,
    byteSize: imageBuffer.length,
    sha256,
    status: 'published',
    assignedTargetType: 'card',
    assignedTargetId: card.id,
    publicUrl: cacheBustedUrl,
    draftUrl: cacheBustedUrl,
    createdAt: now,
    updatedAt: now,
    updatedBy: input.actor,
  };
  assetsIndex[assetId] = assetRecord;

  const artworkEntry: CmsCardArtworkEntry = {
    cardId: card.id,
    cardNumber: card.cardNumber,
    setCode: card.setCode,
    assetId,
    fileName: assetRecord.originalFileName,
    mimeType: header.mimeType,
    byteSize: imageBuffer.length,
    width: header.width ?? undefined,
    height: header.height ?? undefined,
    orientation,
    contentHash: sha256,
    publicUrl: cacheBustedUrl,
    draftUrl: cacheBustedUrl,
    matchMethod:
      input.originSource === 'pc_folder_restored'
        ? 'EXACT_SET_AND_NUMBER'
        : 'MANUAL_ASSIGNMENT',
    matchConfidence: 'verified',
    verified: true,
    status: 'published',
    publishedVersion: nextVersion,
    updatedAt: now,
    updatedBy: input.actor,
    archived: false,
  };

  pub.cardArtworks = pub.cardArtworks ?? {};
  draft.cardArtworks = draft.cardArtworks ?? {};
  pub.cardArtworks[card.id] = artworkEntry;
  draft.cardArtworks[card.id] = { ...artworkEntry };
  pub.assets = pub.assets ?? {};
  pub.assets[assetId] = assetRecord;
  pub.version = nextVersion;
  pub.publishedAt = now;
  pub.publishedBy = input.actor;
  pub.releaseNotes = `Card artwork recovery (${input.originSource}): ${card.cardNumber} ${card.name}`;
  draft.basePublishedVersion = nextVersion;
  draft.updatedAt = now;
  draft.updatedBy = input.actor;

  const cmsRoot = getCmsRootDir();
  writeFileAtomic(path.join(cmsRoot, 'assets-index.json'), JSON.stringify(assetsIndex, null, 2));
  writeFileAtomic(path.join(cmsRoot, 'published.json'), JSON.stringify(pub, null, 2));
  syncPublishedCardArtworkMirror(pub);
  writeFileAtomic(path.join(cmsRoot, 'draft.json'), JSON.stringify(draft, null, 2));
  verifiedSteps.databaseUpdated = true;

  // Save attribution record (initially UNVERIFIED until Step 10/11 confirm in-game resolution)
  const attrRecord: RecoverySourceAttributionRecord = {
    cardId: card.id,
    cardNumber: card.cardNumber,
    cardName: card.name,
    setCode: card.setCode,
    rarity: card.rarity,
    variant: inferCardVariant(card),
    originSource: input.originSource,
    originalFileName: assetRecord.originalFileName,
    originalFolderPath,
    storageProvider,
    storagePath: storedPath,
    imageUrl: cacheBustedUrl,
    permanentUrl,
    assetId,
    sourceWebsite,
    sourcePageUrl,
    sourceImageUrl,
    attributionNote:
      input.attributionNote ||
      (sourcePageUrl
        ? `Recovered from ${sourceWebsite} (${sourcePageUrl})`
        : `Imported via ${sourceWebsite}`),
    licenseOrTermsNote:
      input.licenseOrTermsNote ||
      (input.originSource === 'ponyrec_recovered'
        ? 'Retrieved via robots.txt-compliant PonyRec /cards lookup with source attribution.'
        : input.originSource === 'kayou_wiki_recovered'
          ? 'Attributed to My Little Pony Kayou Wiki (Miraheze).'
          : 'User-owned PC card artwork archive / manual upload.'),
    retrievedAt: input.retrievedAt ?? now,
    importedAt: now,
    sha256,
    byteSize: imageBuffer.length,
    width: header.width,
    height: header.height,
    mimeType: header.mimeType,
    verificationStatus: 'UNVERIFIED',
    approvalStatus: 'approved',
    migrationStatus,
    integrationError: null,
    lastInGameVerifiedAt: null,
    updatedBy: input.actor,
  };
  saveRecoveryAttributionRecord(attrRecord);

  // Step 9 & 10: Verify Central Card Image Registry + live asset serving + unrelated cards unchanged
  const postRegistry = buildCentralCardImageRegistryPayload();
  const regEntry = postRegistry.entries[card.id];
  const binaryCheck = readCmsAssetBinary(assetId, false);
  const unrelatedIntact = sampleBeforeHashes.every(
    (s) => getPublishedCmsBundle().cardArtworks?.[s.id]?.publicUrl === s.url
  );
  verifiedSteps.unrelatedCardsUnchanged = unrelatedIntact;

  const registryOk = Boolean(
    regEntry &&
      regEntry.verified &&
      regEntry.sha256 === sha256 &&
      regEntry.imageUrl === cacheBustedUrl
  );
  verifiedSteps.registryUpdated = registryOk;

  const binaryOk = Boolean(
    binaryCheck.ok &&
      binaryCheck.buffer.length === imageBuffer.length &&
      computeBufferSha256(binaryCheck.buffer) === sha256
  );
  verifiedSteps.inGameResolved = registryOk && binaryOk;

  const integrationOk =
    verifiedSteps.registryUpdated &&
    verifiedSteps.databaseUpdated &&
    verifiedSteps.inGameResolved &&
    verifiedSteps.unrelatedCardsUnchanged;

  const finalStatus: RecoveryIntegrationStatus = integrationOk
    ? 'IMPORTED — VERIFIED IN GAME'
    : 'UPLOADED — IN-GAME INTEGRATION FAILED';

  const integrationError = integrationOk
    ? null
    : !registryOk
      ? 'Central Card Image Registry did not resolve the newly imported image URL/SHA-256.'
      : !binaryOk
        ? 'Live asset endpoint binary verification failed.'
        : 'Unrelated card integrity check failed.';

  attrRecord.verificationStatus = finalStatus;
  attrRecord.integrationError = integrationError;
  attrRecord.lastInGameVerifiedAt = integrationOk ? Date.now() : null;
  saveRecoveryAttributionRecord(attrRecord);

  // Clear intentionallyUnavailable flag if card now has verified artwork
  if (integrationOk) {
    const rev = loadReviewLedger();
    if (rev.byCardId[card.id]?.intentionallyUnavailable) {
      rev.byCardId[card.id].intentionallyUnavailable = false;
      rev.byCardId[card.id].unavailableReason = null;
      saveReviewLedger(rev);
    }
  }

  appendDevAuditLog({
    actor: input.actor,
    action: 'CARD_ARTWORK_RECOVERED',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: card.id,
    summary: `${finalStatus}: ${card.cardNumber} ${card.name} (${input.originSource}, sha256=${sha256.slice(0, 12)}, v${nextVersion}).`,
    success: integrationOk,
  });

  return {
    ok: integrationOk,
    cardId: card.id,
    cardNumber: card.cardNumber,
    cardName: card.name,
    integrationStatus: finalStatus,
    publishedVersion: nextVersion,
    imageUrl: cacheBustedUrl,
    permanentUrl,
    assetId,
    sha256,
    width: header.width,
    height: header.height,
    byteSize: imageBuffer.length,
    originSource: input.originSource,
    verifiedSteps,
    error: integrationError,
  };
}

export async function executePcRecoverySession(options: {
  sessionId: string;
  mode: PcImportRestoreMode;
  overwriteExisting?: boolean;
  approvedEntryIds?: string[];
  actor: string;
}): Promise<{
  session: PcRecoverySession;
  preImportBackupId: string | null;
  importedResults: ImportApprovedArtworkResult[];
  skippedCount: number;
  failedCount: number;
}> {
  const session = getPcRecoverySession(options.sessionId);
  if (!session) throw new Error('PC recovery session not found.');

  const approvedSet = new Set(options.approvedEntryIds || []);
  const existingRegistry = buildCentralCardImageRegistryPayload();

  // Select eligible entries for this mode
  const eligible = session.entries.filter((entry) => {
    if (entry.imported) return false; // resumable: never re-import completed entries
    if (!entry.matchedCardId || !entry.stagedPreviewUrl) return false;
    if (entry.classification === 'invalid_file' || entry.classification === 'duplicate_in_batch') {
      return false;
    }
    // Uncertain matches ONLY allowed if explicitly approved by the user
    if (entry.confidence !== 'exact_match' && !approvedSet.has(entry.entryId)) {
      return false;
    }

    const existing = existingRegistry.entries[entry.matchedCardId];
    const hasVerifiedExisting = Boolean(existing && existing.verified);

    if (options.mode === 'restore_missing_only') {
      return !hasVerifiedExisting;
    }
    if (options.mode === 'restore_missing_mappings') {
      return !hasVerifiedExisting || !existing?.imageUrl;
    }
    if (options.mode === 'import_additional_cards') {
      return !hasVerifiedExisting || Boolean(options.overwriteExisting);
    }
    // rebuild_image_registry / recover_complete_library
    if (hasVerifiedExisting && !options.overwriteExisting) {
      // Never overwrite verified artwork unless explicitly confirmed
      return false;
    }
    return true;
  });

  // Mandatory verified safety backup before large or full-library imports
  let preImportBackupId = session.preImportBackupId;
  const requiresSafetyBackup =
    !preImportBackupId &&
    (eligible.length >= 2 ||
      options.mode === 'recover_complete_library' ||
      options.mode === 'rebuild_image_registry');

  if (requiresSafetyBackup) {
    const backup = await createVerifiedCardLibraryBackupSync({
      actor: options.actor,
      reason: `Automatic pre-import safety backup before PC recovery (${session.sourceLabel}, mode=${options.mode})`,
      automatic: true,
    });
    if (!backup.verificationPassed) {
      throw new Error('Mandatory pre-import safety backup failed verification. Import aborted safely.');
    }
    preImportBackupId = backup.id;
    session.preImportBackupId = backup.id;
  }

  session.status = 'importing';
  savePcSession(session);

  const importedResults: ImportApprovedArtworkResult[] = [];
  let skippedCount = 0;
  let failedCount = 0;

  for (const entry of session.entries) {
    if (entry.imported) continue;
    if (!eligible.includes(entry)) {
      if (!entry.importStatus) {
        entry.importStatus = 'skipped';
      }
      skippedCount++;
      continue;
    }

    const res = await importApprovedCardArtwork({
      cardId: entry.matchedCardId!,
      originSource: 'pc_folder_restored',
      actor: options.actor,
      pcSessionId: session.sessionId,
      pcEntryId: entry.entryId,
      originalFileName: entry.originalFileName,
      originalFolderPath: entry.folderPath,
      sourceWebsite: `PC Local Card Library (${session.sourceLabel})`,
      attributionNote: `Restored from PC folder "${entry.relativePath}"`,
      overwriteExisting: Boolean(options.overwriteExisting),
      confidenceLevel: entry.confidence,
      confidenceConfirmed: entry.confidence === 'exact_match' || approvedSet.has(entry.entryId),
    });

    importedResults.push(res);
    session.processedFiles++;
    if (res.ok) {
      entry.imported = true;
      entry.importStatus = res.integrationStatus;
      entry.importError = null;
    } else {
      entry.importStatus = res.integrationStatus;
      entry.importError = res.error;
      failedCount++;
    }
  }

  session.skippedCount = skippedCount;
  recomputePcSessionSummary(session);
  session.status = failedCount > 0 ? 'completed_with_errors' : 'completed';
  savePcSession(session);

  recordDevImportHistory(
    {
      assetType: 'card_artwork_batch',
      sourceLabel: `PC Recovery: ${session.sourceLabel} (${options.mode})`,
      totalFiles: session.totalFiles,
      matchedCount: session.summary.exactMatches,
      importedCount: importedResults.filter((r) => r.ok).length,
      replacedCount: options.overwriteExisting ? importedResults.filter((r) => r.ok).length : 0,
      failedCount,
      unmatchedCount: session.summary.noMatchingCard + session.summary.unregisteredNewCards,
      sampleFiles: importedResults.slice(0, 8).map((r) => ({
        fileName: `${r.cardNumber}`,
        cardId: r.cardId,
        cardNumber: r.cardNumber,
        status: r.ok ? (options.overwriteExisting ? 'replaced' : 'imported') : 'failed',
        reason: r.error ?? r.integrationStatus,
      })),
      notes: `Pre-import safety backup: ${preImportBackupId || 'n/a'}`,
    },
    options.actor
  );

  return {
    session,
    preImportBackupId,
    importedResults,
    skippedCount,
    failedCount,
  };
}

// ============================================================================
// C, D, F. CANDIDATE REVIEW, EXTERNAL SEARCH & BULK APPROVAL
// ============================================================================

export async function searchExternalSourcesForCardAndStore(options: {
  cardId: string;
  includePonyRec?: boolean;
  includeKayouWiki?: boolean;
  bypassCache?: boolean;
  pcSessionId?: string | null;
}): Promise<RecoveryCandidateReviewItem> {
  ensureCardDbLoaded();
  const card = cardDB.getCardById(options.cardId);
  if (!card) throw new Error(`Card "${options.cardId}" not found.`);

  const searchRes = await searchAllExternalSourcesForCard(card, {
    includePonyRec: options.includePonyRec,
    includeKayouWiki: options.includeKayouWiki,
    bypassCache: options.bypassCache,
  });

  const ledger = loadReviewLedger();
  const prev = ledger.byCardId[card.id] || {
    cardId: card.id,
    lastSearch: null,
    rejectedCandidateIds: [],
    intentionallyUnavailable: false,
    unavailableReason: null,
    updatedAt: 0,
  };
  prev.lastSearch = searchRes;
  prev.updatedAt = Date.now();
  ledger.byCardId[card.id] = prev;
  saveReviewLedger(ledger);

  return getCandidateReviewItem(card.id, options.pcSessionId);
}

export function getCandidateReviewItem(
  cardId: string,
  pcSessionId?: string | null
): RecoveryCandidateReviewItem {
  ensureCardDbLoaded();
  const card = cardDB.getCardById(cardId);
  if (!card) throw new Error(`Card "${cardId}" not found.`);

  const ledger = loadReviewLedger();
  const rev = ledger.byCardId[card.id];
  const registry = buildCentralCardImageRegistryPayload();
  const existing = registry.entries[card.id];
  const pcCandidate = findLatestPcCandidateForCard(card.id, pcSessionId);
  const rejected = new Set(rev?.rejectedCandidateIds || []);

  const ponyRecCandidates = (rev?.lastSearch?.ponyRec?.candidates || []).filter(
    (c) => !rejected.has(c.candidateId)
  );
  const wikiCandidates = (rev?.lastSearch?.kayouWiki?.candidates || []).filter(
    (c) => !rejected.has(c.candidateId)
  );

  const knownWiki =
    ponyRecCandidates.find((c) => c.wikiPageUrl)?.wikiPageUrl ?? null;
  const wikiUrls = buildKayouWikiUrls(card, knownWiki);

  let currentStatus: RecoveryCardAuditItem['status'] = 'missing';
  if (rev?.intentionallyUnavailable && !existing) {
    currentStatus = 'intentionally_unavailable';
  } else if (existing?.verified) {
    currentStatus =
      existing.originSource &&
      ['pc_folder_restored', 'ponyrec_recovered', 'kayou_wiki_recovered', 'manual_upload'].includes(
        existing.originSource
      )
        ? 'recovered_verified'
        : 'verified';
  } else if (pcCandidate || ponyRecCandidates.length > 0 || wikiCandidates.length > 0) {
    currentStatus = 'awaiting_manual_review';
  }

  return {
    cardId: card.id,
    cardNumber: card.cardNumber,
    cardName: card.name,
    setCode: card.setCode,
    rarity: card.rarity,
    variant: inferCardVariant(card),
    currentStatus,
    existingImageUrl: existing?.imageUrl ?? null,
    pcCandidate,
    ponyRecCandidates,
    wikiCandidates,
    wikiDirectPageUrl: rev?.lastSearch?.kayouWiki?.directPageUrl || wikiUrls.directPageUrl,
    wikiSearchPageUrl: rev?.lastSearch?.kayouWiki?.searchPageUrl || wikiUrls.searchPageUrl,
    wikiAccessStatus: rev?.lastSearch?.kayouWiki?.accessStatus || 'manual_only',
    wikiAccessNote:
      rev?.lastSearch?.kayouWiki?.accessNote ||
      'Click "Search Sources" to check Kayou Wiki or open the direct Wiki page in your browser.',
    ponyRecSearchPageUrl:
      rev?.lastSearch?.ponyRec?.searchPageUrl ||
      `https://ponyrec.net/cards?q=${encodeURIComponent(card.cardNumber || card.name)}`,
    ponyRecAccessStatus: rev?.lastSearch?.ponyRec?.accessStatus || 'manual_only',
    ponyRecAccessNote:
      rev?.lastSearch?.ponyRec?.accessNote ||
      'Click "Search Sources" to search PonyRec (robots.txt compliant /cards?q= lookup).',
    rejectedCandidateIds: rev?.rejectedCandidateIds || [],
    intentionallyUnavailable: Boolean(rev?.intentionallyUnavailable),
    unavailableReason: rev?.unavailableReason ?? null,
    lastSearchedAt: rev?.lastSearch?.searchedAt ?? null,
  };
}

export function listCandidateReviewQueue(options: {
  setCode?: string | null;
  onlyMissingOrProblem?: boolean;
  pcSessionId?: string | null;
  limit?: number;
} = {}): RecoveryCandidateReviewItem[] {
  const scan = scanEntireCardDatabase();
  const filtered = scan.cards.filter((c) => {
    if (options.setCode && options.setCode !== 'ALL' && c.setCode !== options.setCode) {
      return false;
    }
    if (options.onlyMissingOrProblem !== false) {
      return c.status !== 'verified' && c.status !== 'recovered_verified';
    }
    return true;
  });

  const limit = Math.max(1, Math.min(200, options.limit || 60));
  return filtered.slice(0, limit).map((c) => getCandidateReviewItem(c.cardId, options.pcSessionId));
}

export function rejectCandidateForCard(options: {
  cardId: string;
  candidateId: string;
  actor: string;
}): RecoveryCandidateReviewItem {
  const ledger = loadReviewLedger();
  const prev = ledger.byCardId[options.cardId] || {
    cardId: options.cardId,
    lastSearch: null,
    rejectedCandidateIds: [],
    intentionallyUnavailable: false,
    unavailableReason: null,
    updatedAt: 0,
  };
  if (!prev.rejectedCandidateIds.includes(options.candidateId)) {
    prev.rejectedCandidateIds.push(options.candidateId);
  }
  prev.updatedAt = Date.now();
  ledger.byCardId[options.cardId] = prev;
  saveReviewLedger(ledger);
  return getCandidateReviewItem(options.cardId);
}

export function markCardIntentionallyUnavailable(options: {
  cardId: string;
  unavailable: boolean;
  reason?: string | null;
  actor: string;
}): RecoveryCandidateReviewItem {
  ensureCardDbLoaded();
  const card = cardDB.getCardById(options.cardId);
  if (!card) throw new Error(`Card "${options.cardId}" not found.`);

  const ledger = loadReviewLedger();
  const prev = ledger.byCardId[card.id] || {
    cardId: card.id,
    lastSearch: null,
    rejectedCandidateIds: [],
    intentionallyUnavailable: false,
    unavailableReason: null,
    updatedAt: 0,
  };
  prev.intentionallyUnavailable = options.unavailable;
  prev.unavailableReason = options.unavailable
    ? options.reason?.trim() || 'Marked intentionally unavailable by developer.'
    : null;
  prev.updatedAt = Date.now();
  ledger.byCardId[card.id] = prev;
  saveReviewLedger(ledger);

  appendDevAuditLog({
    actor: options.actor,
    action: 'CARD_ARTWORK_UNAVAILABLE_FLAG',
    category: 'cards',
    safetyLevel: 'live-change',
    targetId: card.id,
    summary: `${options.unavailable ? 'Marked' : 'Cleared'} intentionally unavailable on ${card.cardNumber} ${card.name}.`,
    success: true,
  });

  return getCandidateReviewItem(card.id);
}

export async function bulkApproveExactMatches(options: {
  cardIds?: string[];
  pcSessionId?: string | null;
  actor: string;
}): Promise<{
  preImportBackupId: string | null;
  approvedCount: number;
  skippedUncertainCount: number;
  failedCount: number;
  results: ImportApprovedArtworkResult[];
}> {
  const queue =
    options.cardIds && options.cardIds.length > 0
      ? options.cardIds.map((id) => getCandidateReviewItem(id, options.pcSessionId))
      : listCandidateReviewQueue({ onlyMissingOrProblem: true, pcSessionId: options.pcSessionId, limit: 200 });

  const exactPlans: Array<ImportApprovedArtworkInput> = [];
  let skippedUncertainCount = 0;

  for (const item of queue) {
    if (item.existingImageUrl && (item.currentStatus === 'verified' || item.currentStatus === 'recovered_verified')) {
      continue;
    }
    // Priority: PC exact match -> PonyRec exact match -> Kayou Wiki exact match
    if (item.pcCandidate && item.pcCandidate.confidence === 'exact_match') {
      exactPlans.push({
        cardId: item.cardId,
        originSource: 'pc_folder_restored',
        actor: options.actor,
        pcSessionId: options.pcSessionId || getAllPcSessionsInternal()[0]?.sessionId,
        pcEntryId: item.pcCandidate.entryId,
        originalFileName: item.pcCandidate.originalFileName,
        originalFolderPath: item.pcCandidate.folderPath,
        confidenceLevel: 'exact_match',
        confidenceConfirmed: true,
      });
      continue;
    }

    const ponyExact = item.ponyRecCandidates.find(
      (c) => c.confidence === 'exact_match' && c.downloadPermitted && c.imageUrl
    );
    if (ponyExact) {
      exactPlans.push({
        cardId: item.cardId,
        originSource: 'ponyrec_recovered',
        actor: options.actor,
        externalImageUrl: ponyExact.imageUrl,
        sourceWebsite: ponyExact.sourceWebsite,
        sourcePageUrl: ponyExact.sourcePageUrl,
        attributionNote: ponyExact.attributionNote,
        retrievedAt: ponyExact.retrievedAt,
        confidenceLevel: 'exact_match',
        confidenceConfirmed: true,
      });
      continue;
    }

    const wikiExact = item.wikiCandidates.find(
      (c) => c.confidence === 'exact_match' && c.downloadPermitted && c.imageUrl
    );
    if (wikiExact) {
      exactPlans.push({
        cardId: item.cardId,
        originSource: 'kayou_wiki_recovered',
        actor: options.actor,
        externalImageUrl: wikiExact.imageUrl,
        sourceWebsite: wikiExact.sourceWebsite,
        sourcePageUrl: wikiExact.sourcePageUrl,
        attributionNote: wikiExact.attributionNote,
        retrievedAt: wikiExact.retrievedAt,
        confidenceLevel: 'exact_match',
        confidenceConfirmed: true,
      });
      continue;
    }

    if (item.pcCandidate || item.ponyRecCandidates.length > 0 || item.wikiCandidates.length > 0) {
      skippedUncertainCount++;
    }
  }

  let preImportBackupId: string | null = null;
  if (exactPlans.length >= 2) {
    const backup = await createVerifiedCardLibraryBackupSync({
      actor: options.actor,
      reason: `Automatic pre-import safety backup before bulk approving ${exactPlans.length} exact card artwork matches`,
      automatic: true,
    });
    if (!backup.verificationPassed) {
      throw new Error('Mandatory pre-import safety backup failed verification. Bulk approval aborted.');
    }
    preImportBackupId = backup.id;
  }

  const results: ImportApprovedArtworkResult[] = [];
  for (const plan of exactPlans) {
    const res = await importApprovedCardArtwork(plan);
    results.push(res);
  }

  return {
    preImportBackupId,
    approvedCount: results.filter((r) => r.ok).length,
    skippedUncertainCount,
    failedCount: results.filter((r) => !r.ok).length,
    results,
  };
}

// ============================================================================
// J & K. BULK RECOVERY JOB WITH LIVE PROGRESS, PAUSE / CANCEL / RESUME
// ============================================================================

async function runBulkRecoveryLoop(ctrl: ActiveBulkJobControl): Promise<void> {
  if (ctrl.running) return;
  ctrl.running = true;
  const { job } = ctrl;

  try {
    ensureCardDbLoaded();
    const pcSession = job.pcSessionId ? getPcRecoverySession(job.pcSessionId) : null;
    if (pcSession) {
      job.filesDiscovered = pcSession.totalFiles;
    }

    while (job.nextIndex < job.targetCardIds.length) {
      if (ctrl.cancelRequested) {
        job.status = 'cancelled';
        job.phase = 'cancelled';
        job.completedAt = Date.now();
        job.updatedAt = Date.now();
        return;
      }
      if (ctrl.pauseRequested) {
        job.status = 'paused';
        job.updatedAt = Date.now();
        return;
      }

      const cardId = job.targetCardIds[job.nextIndex];
      const card = cardDB.getCardById(cardId);
      job.nextIndex++;

      if (!card) continue;
      job.currentCardLabel = `${card.cardNumber} — ${card.name} (${card.setCode})`;
      job.cardsSearched++;
      job.updatedAt = Date.now();

      // Check PC session candidate first
      job.phase = 'checking_pc_session';
      const pcMatch = findLatestPcCandidateForCard(card.id, job.pcSessionId);
      if (pcMatch) {
        job.matchesFound++;
        if (pcMatch.confidence === 'exact_match') job.exactMatches++;
        else job.uncertainMatches++;
        job.updatedAt = Date.now();
        continue;
      }

      // Search PonyRec & Kayou Wiki respectfully
      if (job.includePonyRec || job.includeKayouWiki) {
        job.phase = job.includePonyRec ? 'searching_ponyrec' : 'searching_wiki';
        try {
          const rev = await searchExternalSourcesForCardAndStore({
            cardId: card.id,
            includePonyRec: job.includePonyRec,
            includeKayouWiki: job.includeKayouWiki,
            pcSessionId: job.pcSessionId,
          });

          if (
            rev.wikiAccessStatus === 'bot_protection_403' &&
            !job.warnings.some((w) => w.includes('Kayou Wiki'))
          ) {
            job.warnings.push(
              'Kayou Wiki (Miraheze) returned HTTP 403 anti-bot challenge for automated API requests; direct Wiki links remain available for manual upload.'
            );
          }

          if (rev.ponyRecAccessStatus === 'rate_limited') {
            job.warnings.push('PonyRec rate limit encountered; pausing bulk search safely.');
            ctrl.pauseRequested = true;
            job.status = 'paused';
            job.updatedAt = Date.now();
            return;
          }

          const allCands = [...rev.ponyRecCandidates, ...rev.wikiCandidates];
          if (allCands.length > 0) {
            job.matchesFound++;
            if (allCands.some((c) => c.confidence === 'exact_match')) {
              job.exactMatches++;
            } else {
              job.uncertainMatches++;
            }
          } else {
            job.cardsStillMissing++;
          }
        } catch (err) {
          job.errors.push(
            `${card.cardNumber}: ${err instanceof Error ? err.message : 'External search error'}`
          );
          job.cardsStillMissing++;
        }
      } else {
        job.cardsStillMissing++;
      }

      job.updatedAt = Date.now();
    }

    job.status = 'completed';
    job.phase = 'completed';
    job.currentCardLabel = null;
    job.completedAt = Date.now();
    job.updatedAt = Date.now();
  } catch (err) {
    job.status = 'failed';
    job.phase = 'failed';
    job.errors.push(err instanceof Error ? err.message : 'Bulk recovery job failed unexpectedly.');
    job.completedAt = Date.now();
    job.updatedAt = Date.now();
  } finally {
    ctrl.running = false;
  }
}

export function startBulkRecoveryJob(options: {
  setFilter?: string | null;
  includePonyRec?: boolean;
  includeKayouWiki?: boolean;
  pcSessionId?: string | null;
  maxCards?: number;
  actor: string;
}): BulkRecoveryJob {
  const scan = scanEntireCardDatabase();
  const missingCards = scan.cards.filter((c) => {
    if (options.setFilter && options.setFilter !== 'ALL' && c.setCode !== options.setFilter) {
      return false;
    }
    return (
      c.status === 'missing' ||
      c.status === 'awaiting_recovery' ||
      c.status === 'awaiting_manual_review' ||
      c.status === 'unresolved_problem'
    );
  });

  // Group by set code for clean batch processing
  missingCards.sort((a, b) => a.setCode.localeCompare(b.setCode) || a.cardNumber.localeCompare(b.cardNumber));
  const cap = Math.max(1, Math.min(300, options.maxCards || 50));
  const targetCardIds = missingCards.slice(0, cap).map((c) => c.cardId);

  const now = Date.now();
  const jobId = `brj-${now}-${crypto.randomBytes(3).toString('hex')}`;
  const job: BulkRecoveryJob = {
    jobId,
    status: targetCardIds.length > 0 ? 'running' : 'completed',
    phase: targetCardIds.length > 0 ? 'scanning_db' : 'completed',
    setFilter: options.setFilter && options.setFilter !== 'ALL' ? options.setFilter : null,
    includePonyRec: options.includePonyRec !== false,
    includeKayouWiki: options.includeKayouWiki !== false,
    pcSessionId: options.pcSessionId || null,
    targetCardIds,
    nextIndex: 0,
    filesDiscovered: 0,
    cardsSearched: 0,
    totalCardsToSearch: targetCardIds.length,
    matchesFound: 0,
    exactMatches: 0,
    uncertainMatches: 0,
    alreadyPresent: scan.summary.verifiedArtwork,
    imagesUploaded: 0,
    imagesVerified: 0,
    failedUploads: 0,
    cardsStillMissing: 0,
    currentCardLabel: null,
    warnings: [],
    errors: [],
    startedAt: now,
    updatedAt: now,
    completedAt: targetCardIds.length === 0 ? now : null,
  };

  const ctrl: ActiveBulkJobControl = {
    job,
    pauseRequested: false,
    cancelRequested: false,
    running: false,
  };
  activeBulkJobs.set(jobId, ctrl);

  if (targetCardIds.length > 0) {
    void runBulkRecoveryLoop(ctrl);
  }

  return job;
}

export function getBulkRecoveryJob(jobId: string): BulkRecoveryJob | null {
  return activeBulkJobs.get(jobId)?.job ?? null;
}

export function controlBulkRecoveryJob(
  jobId: string,
  action: 'pause' | 'resume' | 'cancel'
): BulkRecoveryJob | null {
  const ctrl = activeBulkJobs.get(jobId);
  if (!ctrl) return null;

  if (action === 'pause') {
    ctrl.pauseRequested = true;
    if (ctrl.job.status === 'running') {
      ctrl.job.status = 'paused';
      ctrl.job.updatedAt = Date.now();
    }
  } else if (action === 'cancel') {
    ctrl.cancelRequested = true;
    ctrl.pauseRequested = false;
    ctrl.job.status = 'cancelled';
    ctrl.job.phase = 'cancelled';
    ctrl.job.completedAt = Date.now();
    ctrl.job.updatedAt = Date.now();
  } else if (action === 'resume') {
    if (ctrl.job.status === 'paused' && ctrl.job.nextIndex < ctrl.job.targetCardIds.length) {
      ctrl.pauseRequested = false;
      ctrl.cancelRequested = false;
      ctrl.job.status = 'running';
      ctrl.job.updatedAt = Date.now();
      void runBulkRecoveryLoop(ctrl);
    }
  }
  return ctrl.job;
}

// ============================================================================
// M. VERIFY IN-GAME CARD ARTWORK & REPAIR BROKEN REFERENCES
// ============================================================================

export function verifyInGameCardArtwork(options: {
  scope: 'single_card' | 'set' | 'recovered_only' | 'complete_library';
  scopeValue?: string | null;
}): InGameArtworkVerificationReport {
  ensureCardDbLoaded();
  const allCards = cardDB.getAllCards();
  const pub = getPublishedCmsBundle();
  const assetsIndex = loadCmsAssetsIndex();
  const attributionMap = loadRecoveryAttributionMap();
  const registry = buildCentralCardImageRegistryPayload();

  let targetCards: KayouCard[] = [];
  if (options.scope === 'single_card') {
    const c = options.scopeValue ? cardDB.getCardById(options.scopeValue) : undefined;
    targetCards = c ? [c] : [];
  } else if (options.scope === 'set') {
    targetCards = allCards.filter((c) => c.setCode === options.scopeValue);
  } else if (options.scope === 'recovered_only') {
    targetCards = allCards.filter((c) => {
      const a = attributionMap[c.id];
      return (
        a &&
        ['pc_folder_restored', 'ponyrec_recovered', 'kayou_wiki_recovered', 'manual_upload'].includes(
          a.originSource
        )
      );
    });
  } else {
    targetCards = allCards;
  }

  let correctlyConnected = 0;
  let missingDbReferences = 0;
  let brokenImagePaths = 0;
  let incorrectMappings = 0;
  let failingToLoad = 0;
  let stillPlaceholders = 0;
  let repairableCount = 0;

  const items: InGameArtworkVerificationItem[] = [];

  for (const card of targetCards) {
    const pubEntry = pub.cardArtworks?.[card.id];
    const regEntry = registry.entries[card.id];
    const builtinUrl =
      OFFICIAL_CARD_ARTWORK_MANIFEST[card.id]?.imageUrl ||
      OFFICIAL_CARD_ARTWORK_MANIFEST[card.cardNumber]?.imageUrl ||
      null;
    const attr = attributionMap[card.id];
    const originSource: ArtworkOriginSource | 'none' =
      attr?.originSource ??
      (pubEntry && !pubEntry.archived
        ? 'published_shared_art'
        : builtinUrl
          ? 'builtin_official_scan'
          : 'none');

    // Check if an unlinked asset exists in assetsIndex for this card (repairable!)
    const orphanAsset = Object.values(assetsIndex).find(
      (a) => a.category === 'card_artwork' && a.status !== 'archived' && a.assignedTargetId === card.id
    );

    if (pubEntry && !pubEntry.archived) {
      if (pubEntry.cardId !== card.id) {
        incorrectMappings++;
        repairableCount++;
        items.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          status: 'incorrect_mapping',
          originSource,
          imageUrl: pubEntry.publicUrl || null,
          sha256: pubEntry.contentHash || null,
          detail: `Published mapping cardId "${pubEntry.cardId}" mismatches "${card.id}".`,
          repairable: true,
        });
        continue;
      }

      const bin = pubEntry.assetId ? readCmsAssetBinary(pubEntry.assetId, false) : null;
      if (!bin || !bin.ok) {
        brokenImagePaths++;
        const canRepair = Boolean(orphanAsset || builtinUrl);
        if (canRepair) repairableCount++;
        items.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          status: 'broken_image_path',
          originSource,
          imageUrl: pubEntry.publicUrl || null,
          sha256: pubEntry.contentHash || null,
          detail: `Published assetId "${pubEntry.assetId || 'none'}" cannot be loaded from storage.`,
          repairable: canRepair,
        });
        continue;
      }

      const header = inspectImageBuffer(bin.buffer);
      if (!header) {
        failingToLoad++;
        items.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          status: 'failing_to_load',
          originSource,
          imageUrl: pubEntry.publicUrl || null,
          sha256: computeBufferSha256(bin.buffer),
          detail: 'Stored file failed image magic-byte decode check.',
          repairable: Boolean(builtinUrl),
        });
        continue;
      }

      if (!regEntry || !regEntry.verified || !regEntry.imageUrl) {
        missingDbReferences++;
        repairableCount++;
        items.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          status: 'missing_db_reference',
          originSource,
          imageUrl: pubEntry.publicUrl || null,
          sha256: computeBufferSha256(bin.buffer),
          detail: 'Asset exists on disk but Central Card Image Registry entry is unverified or missing.',
          repairable: true,
        });
        continue;
      }

      correctlyConnected++;
      items.push({
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        status: 'connected_verified',
        originSource,
        imageUrl: regEntry.imageUrl,
        sha256: regEntry.sha256,
        detail: `Verified in-game resolution (${header.formatLabel} ${header.width ?? '?'}x${header.height ?? '?'}, ${bin.buffer.length} bytes).`,
        repairable: false,
      });
    } else if (builtinUrl) {
      const diskPath = resolveBuiltinDiskPath(builtinUrl);
      const insp = diskPath ? inspectDiskImage(diskPath) : null;
      if (insp && insp.exists && insp.valid && regEntry?.verified) {
        correctlyConnected++;
        items.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          status: 'connected_verified',
          originSource: 'builtin_official_scan',
          imageUrl: builtinUrl,
          sha256: insp.sha256,
          detail: `Verified built-in official scan (${insp.width ?? '?'}x${insp.height ?? '?'}).`,
          repairable: false,
        });
      } else {
        brokenImagePaths++;
        items.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          status: 'broken_image_path',
          originSource: 'builtin_official_scan',
          imageUrl: builtinUrl,
          sha256: null,
          detail: insp?.error || 'Built-in official scan file is missing or corrupted.',
          repairable: Boolean(orphanAsset),
        });
      }
    } else if (orphanAsset) {
      missingDbReferences++;
      repairableCount++;
      items.push({
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        status: 'missing_db_reference',
        originSource,
        imageUrl: orphanAsset.publicUrl || null,
        sha256: orphanAsset.sha256 || null,
        detail: `Uploaded asset "${orphanAsset.id}" exists in CMS assets index but is not linked in published cardArtworks.`,
        repairable: true,
      });
    } else {
      stillPlaceholders++;
      items.push({
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        status: 'placeholder',
        originSource: 'none',
        imageUrl: null,
        sha256: null,
        detail: 'Card currently renders placeholder fallback because no artwork is assigned.',
        repairable: false,
      });
    }
  }

  return {
    verifiedAt: Date.now(),
    scope: options.scope,
    scopeValue: options.scopeValue ?? null,
    publishedVersion: pub.version,
    totalChecked: targetCards.length,
    correctlyConnected,
    missingDbReferences,
    brokenImagePaths,
    incorrectMappings,
    failingToLoad,
    stillPlaceholders,
    repairableCount,
    items,
  };
}

export function repairBrokenInGameArtworkReferences(options: {
  cardIds?: string[];
  actor: string;
}): {
  repairedCount: number;
  unrepairableCount: number;
  publishedVersion: number;
  repairedCardIds: string[];
  details: string[];
} {
  ensureCardDbLoaded();
  const pub = getPublishedCmsBundle();
  const draft = getCmsDraftBundle();
  const assetsIndex = loadCmsAssetsIndex();
  const assetsDir = getCmsAssetsDir();
  const attributionMap = loadRecoveryAttributionMap();

  const targetIds =
    options.cardIds && options.cardIds.length > 0
      ? options.cardIds
      : cardDB.getAllCards().map((c) => c.id);

  let repairedCount = 0;
  let unrepairableCount = 0;
  const repairedCardIds: string[] = [];
  const details: string[] = [];
  let mutated = false;
  const now = Date.now();
  const nextVersion = Math.max(1, (pub.version || 0) + 1);

  for (const cardId of targetIds) {
    const card = cardDB.getCardById(cardId);
    if (!card) continue;

    const pubEntry = pub.cardArtworks?.[card.id];
    const currentBin =
      pubEntry && !pubEntry.archived && pubEntry.assetId
        ? readCmsAssetBinary(pubEntry.assetId, false)
        : null;
    const currentHeader = currentBin && currentBin.ok ? inspectImageBuffer(currentBin.buffer) : null;

    // Already healthy and properly keyed? Skip.
    if (
      pubEntry &&
      !pubEntry.archived &&
      pubEntry.cardId === card.id &&
      pubEntry.verified &&
      currentHeader
    ) {
      continue;
    }

    // Attempt non-destructive repair from:
    // 1. Draft entry with valid disk asset
    // 2. Most recent valid asset in assets-index targeting this cardId
    // 3. Recovery attribution record pointing to a valid assetId
    const candidateAssetIds: string[] = [];
    const draftEntry = draft.cardArtworks?.[card.id];
    if (draftEntry?.assetId) candidateAssetIds.push(draftEntry.assetId);
    const attr = attributionMap[card.id];
    if (attr?.assetId) candidateAssetIds.push(attr.assetId);

    const matchingIndexAssets = Object.values(assetsIndex)
      .filter((a) => a.category === 'card_artwork' && a.status !== 'archived' && a.assignedTargetId === card.id)
      .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    for (const a of matchingIndexAssets) {
      candidateAssetIds.push(a.id);
    }

    let repaired = false;
    for (const candAssetId of Array.from(new Set(candidateAssetIds))) {
      const assetRec = assetsIndex[candAssetId];
      if (!assetRec) continue;
      let diskPath: string;
      try {
        diskPath = safeResolveInDir(assetsDir, assetRec.storedFileName);
      } catch {
        continue;
      }
      const insp = inspectDiskImage(diskPath);
      if (!insp.exists || !insp.valid || !insp.sha256 || !insp.mimeType) continue;

      const repairedUrl = `/api/content/assets/${assetRec.id}?v=${insp.sha256.slice(0, 12)}`;
      assetRec.publicUrl = repairedUrl;
      assetRec.draftUrl = repairedUrl;
      assetRec.status = 'published';
      assetRec.sha256 = insp.sha256;
      assetRec.updatedAt = now;

      const fixedEntry: CmsCardArtworkEntry = {
        cardId: card.id,
        cardNumber: card.cardNumber,
        setCode: card.setCode,
        assetId: assetRec.id,
        fileName: assetRec.originalFileName,
        mimeType: insp.mimeType,
        byteSize: insp.byteSize,
        width: insp.width ?? undefined,
        height: insp.height ?? undefined,
        orientation:
          insp.width && insp.height && insp.width > insp.height ? 'landscape' : 'portrait',
        contentHash: insp.sha256,
        publicUrl: repairedUrl,
        draftUrl: repairedUrl,
        matchMethod: pubEntry?.matchMethod || 'MANUAL_ASSIGNMENT',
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
      pub.cardArtworks[card.id] = fixedEntry;
      draft.cardArtworks[card.id] = { ...fixedEntry };
      pub.assets = pub.assets ?? {};
      pub.assets[assetRec.id] = assetRec;

      if (attr) {
        attr.assetId = assetRec.id;
        attr.imageUrl = repairedUrl;
        attr.sha256 = insp.sha256;
        attr.verificationStatus = 'IMPORTED — VERIFIED IN GAME';
        attr.integrationError = null;
        attr.lastInGameVerifiedAt = now;
        saveRecoveryAttributionRecord(attr);
      }

      mutated = true;
      repaired = true;
      repairedCount++;
      repairedCardIds.push(card.id);
      details.push(`Repaired ${card.cardNumber} (${card.name}) -> linked verified asset ${assetRec.id}.`);
      break;
    }

    // If published entry was broken and no valid shared asset exists, remove broken reference ONLY if a valid built-in scan exists to fall back to
    if (!repaired && pubEntry && !currentHeader) {
      const builtinUrl =
        OFFICIAL_CARD_ARTWORK_MANIFEST[card.id]?.imageUrl ||
        OFFICIAL_CARD_ARTWORK_MANIFEST[card.cardNumber]?.imageUrl ||
        null;
      const diskPath = builtinUrl ? resolveBuiltinDiskPath(builtinUrl) : null;
      const builtinInsp = diskPath ? inspectDiskImage(diskPath) : null;
      if (builtinInsp?.exists && builtinInsp.valid) {
        if (pub.cardArtworks) delete pub.cardArtworks[card.id];
        if (draft.cardArtworks?.[card.id]) {
          delete draft.cardArtworks[card.id];
        }
        mutated = true;
        repaired = true;
        repairedCount++;
        repairedCardIds.push(card.id);
        details.push(
          `Repaired ${card.cardNumber} (${card.name}) -> removed broken override so verified Built-In Official Scan resolves cleanly.`
        );
      } else {
        unrepairableCount++;
      }
    }
  }

  if (mutated) {
    pub.version = nextVersion;
    pub.publishedAt = now;
    pub.publishedBy = options.actor;
    pub.releaseNotes = `Repaired ${repairedCount} broken card artwork reference(s)`;
    draft.basePublishedVersion = nextVersion;
    draft.updatedAt = now;
    draft.updatedBy = options.actor;

    const cmsRoot = getCmsRootDir();
    writeFileAtomic(path.join(cmsRoot, 'assets-index.json'), JSON.stringify(assetsIndex, null, 2));
    writeFileAtomic(path.join(cmsRoot, 'published.json'), JSON.stringify(pub, null, 2));
    writeFileAtomic(path.join(cmsRoot, 'draft.json'), JSON.stringify(draft, null, 2));

    appendDevAuditLog({
      actor: options.actor,
      action: 'CARD_ARTWORK_REFERENCES_REPAIRED',
      category: 'cards',
      safetyLevel: 'live-change',
      targetId: `repaired:${repairedCount}`,
      summary: `Repaired ${repairedCount} broken card artwork reference(s) without modifying gameplay data.`,
      success: true,
    });
  }

  return {
    repairedCount,
    unrepairableCount,
    publishedVersion: pub.version,
    repairedCardIds,
    details,
  };
}
