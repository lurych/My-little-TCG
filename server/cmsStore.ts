import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign.ts';
import { OFFICIAL_CARD_ARTWORK_MANIFEST } from '../data/cards/cardArtworkManifest.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import { EQUESTRIA_NPCS } from '../data/characters/npcs.ts';
import { EQUESTRIA_LOCATIONS, EQUESTRIA_REGIONS } from '../data/locations/equestriaLocations.ts';
import { appendDevAuditLog } from './devCentreStore.ts';
import type { CardArtworkMatchMethod } from '../types/card.ts';
import type {
  CmsAssetCategory,
  CmsAssetRecord,
  CmsBannerBackgroundEntry,
  CmsCardArtworkEntry,
  CmsContentMap,
  CmsCosmeticEntry,
  CmsDeveloperStateResponse,
  CmsDraftBundle,
  CmsNpcEntry,
  CmsPublishDiffItem,
  CmsPublishDiffSummary,
  CmsPublishedBundle,
  CmsPublishVersionRecord,
  CmsQuestEntry,
  CmsStoryArcEntry,
  CmsStoryChapterEntry,
  CmsUnlockableEntry,
  CmsValidationIssue,
  CmsValidationReport,
  SharedArtworkCardSyncRecord,
  SharedArtworkConflictRecord,
  SharedArtworkMirrorEnvironmentStatus,
  SharedCardArtworkSyncAuditReport,
} from '../types/devCentre.ts';

const MAX_ASSET_BYTES = 5 * 1024 * 1024; // 5 MB per uploaded image
const MAX_VERSIONS_KEPT = 50;

const ALLOWED_ASSET_CATEGORIES = new Set<CmsAssetCategory>([
  'card_artwork',
  'character_cosmetic',
  'dress_outfit',
  'accessory',
  'hairstyle',
  'character_portrait',
  'npc_portrait',
  'player_profile_image',
  'player_banner',
  'banner_background',
  'menu_background',
  'loading_screen',
  'location_background',
  'quest_artwork',
  'story_illustration',
  'playmat_artwork',
  'ui_icon',
  'other',
]);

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
  const baseDataDir = process.env.LOE_DATA_DIR
    ? path.resolve(process.env.LOE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
  const cmsDir = path.join(baseDataDir, 'cms');
  if (!fs.existsSync(cmsDir)) {
    fs.mkdirSync(cmsDir, { recursive: true });
  }
  return cmsDir;
}

function getAssetsDir(): string {
  const dir = path.join(getCmsRootDir(), 'assets');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getVersionsDir(): string {
  const dir = path.join(getCmsRootDir(), 'versions');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Writable directory for mirroring ONLY published card artwork so static/shared
 * preview deployments (such as ais-pre-* share links) receive published scans
 * without ever exposing unpublished drafts.
 * When LOE_DATA_DIR is explicitly overridden (e.g., automated tests), mirror
 * writes are skipped unless LOE_PUBLISHED_MIRROR_DIR is also explicitly set.
 */
function getPublishedMirrorWriteDir(): string | null {
  const explicit = process.env.LOE_PUBLISHED_MIRROR_DIR?.trim();
  if (explicit) {
    return path.resolve(explicit);
  }
  if (process.env.LOE_DATA_DIR?.trim()) {
    return null;
  }
  return path.resolve(process.cwd(), 'public', 'assets', 'published-cards');
}

function getReadablePublishedMirrorDirs(): string[] {
  const explicit = process.env.LOE_PUBLISHED_MIRROR_DIR?.trim();
  if (explicit) {
    const p = path.resolve(explicit);
    return fs.existsSync(p) ? [p] : [];
  }
  if (process.env.LOE_DATA_DIR?.trim()) {
    return [];
  }
  const candidates = [
    path.resolve(process.cwd(), 'dist', 'assets', 'published-cards'),
    path.resolve(process.cwd(), 'public', 'assets', 'published-cards'),
  ];
  const unique: string[] = [];
  for (const dir of candidates) {
    if (!unique.includes(dir) && fs.existsSync(dir)) {
      unique.push(dir);
    }
  }
  return unique;
}

function safeResolveInDir(dir: string, fileName: string): string {
  const base = path.basename(fileName);
  const resolved = path.resolve(dir, base);
  const root = path.resolve(dir) + path.sep;
  if (!resolved.startsWith(root)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return resolved;
}

function resolveReadableAssetFilePath(storedFileName: string, allowMirrorFallback = true): string | null {
  try {
    const primary = safeResolveInDir(getAssetsDir(), storedFileName);
    if (fs.existsSync(primary) && fs.statSync(primary).size > 0) {
      return primary;
    }
  } catch {
    // Continue to mirror fallback
  }
  if (!allowMirrorFallback) return null;
  for (const mirrorDir of getReadablePublishedMirrorDirs()) {
    try {
      const candidate = safeResolveInDir(mirrorDir, storedFileName);
      if (fs.existsSync(candidate) && fs.statSync(candidate).size > 0) {
        return candidate;
      }
    } catch {
      // Ignore invalid paths
    }
  }
  return null;
}

function readBundledPublishedMirrorManifest(): Partial<CmsPublishedBundle> | null {
  for (const mirrorDir of getReadablePublishedMirrorDirs()) {
    try {
      const manifestPath = safeResolveInDir(mirrorDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<CmsPublishedBundle>;
      if (parsed && typeof parsed === 'object' && typeof parsed.version === 'number' && parsed.version >= 1) {
        return parsed;
      }
    } catch {
      // Ignore unreadable manifest
    }
  }
  return null;
}

export function syncPublishedCardArtworkMirror(published: CmsPublishedBundle): {
  mirrored: boolean;
  mirrorDir: string | null;
  mirroredFileCount: number;
  error?: string;
} {
  const mirrorDir = getPublishedMirrorWriteDir();
  if (!mirrorDir) {
    return { mirrored: false, mirrorDir: null, mirroredFileCount: 0 };
  }
  try {
    if (!fs.existsSync(mirrorDir)) {
      fs.mkdirSync(mirrorDir, { recursive: true });
    }

    const publishedCardArtworks = published.cardArtworks ?? {};
    const publishedAssets: Record<string, CmsAssetRecord> = {};
    const activeStoredFiles = new Set<string>();
    let mirroredFileCount = 0;

    for (const art of Object.values(publishedCardArtworks)) {
      if (!art || art.status === 'draft') continue;
      const rec = published.assets?.[art.assetId];
      if (!rec || rec.status === 'draft') continue;

      const srcPath = resolveReadableAssetFilePath(rec.storedFileName, true);
      if (!srcPath) continue;

      const destPath = safeResolveInDir(mirrorDir, rec.storedFileName);
      let needsWrite = true;
      if (fs.existsSync(destPath)) {
        try {
          const existingBuf = fs.readFileSync(destPath);
          const existingHash = crypto.createHash('sha256').update(existingBuf).digest('hex');
          if (existingHash === rec.sha256 && existingBuf.length > 0) {
            needsWrite = false;
          }
        } catch {
          needsWrite = true;
        }
      }
      if (needsWrite) {
        const buf = fs.readFileSync(srcPath);
        writeFileAtomic(destPath, buf);
      }

      publishedAssets[rec.id] = {
        ...rec,
        status: rec.status === 'archived' ? 'archived' : 'published',
      };
      activeStoredFiles.add(path.basename(rec.storedFileName));
      mirroredFileCount++;
    }

    // Write read-only public published manifest (NEVER includes unpublished drafts or dev secrets)
    const mirrorManifest = {
      version: published.version,
      publishedAt: published.publishedAt,
      publishedBy: published.publishedBy,
      releaseNotes: published.releaseNotes,
      rollbackFromVersion: published.rollbackFromVersion,
      assets: publishedAssets,
      cardArtworks: publishedCardArtworks,
    };
    const manifestPath = safeResolveInDir(mirrorDir, 'manifest.json');
    writeFileAtomic(manifestPath, JSON.stringify(mirrorManifest, null, 2));

    // Clean up stale mirrored asset files no longer referenced by published card artworks
    try {
      for (const entry of fs.readdirSync(mirrorDir)) {
        if (entry === 'manifest.json') continue;
        if (/^asset_[a-zA-Z0-9_-]+\.(png|jpg|webp|gif)$/.test(entry) && !activeStoredFiles.has(entry)) {
          fs.unlinkSync(safeResolveInDir(mirrorDir, entry));
        }
      }
    } catch {
      // Non-fatal cleanup error
    }

    return { mirrored: true, mirrorDir, mirroredFileCount };
  } catch (err) {
    return {
      mirrored: false,
      mirrorDir,
      mirroredFileCount: 0,
      error: err instanceof Error ? err.message : 'Mirror write failed',
    };
  }
}

export function getSharedArtworkMirrorEnvironmentStatus(): SharedArtworkMirrorEnvironmentStatus {
  const mirrorWriteDir = getPublishedMirrorWriteDir();
  const mirrorManifest = readBundledPublishedMirrorManifest();
  const runtimeServiceName = process.env.K_SERVICE?.trim() || null;
  return {
    mirrorEnabled: Boolean(mirrorWriteDir) || getReadablePublishedMirrorDirs().length > 0,
    mirrorManifestExists: Boolean(mirrorManifest),
    mirrorVersion: typeof mirrorManifest?.version === 'number' ? mirrorManifest.version : 0,
    mirroredAssetCount: Object.keys(mirrorManifest?.cardArtworks ?? {}).length,
    runtimeServiceName,
    isSplitDevPreviewService: Boolean(runtimeServiceName && runtimeServiceName.startsWith('ais-dev-')),
    firebaseStorageConfigured: Boolean(process.env.FIREBASE_STORAGE_BUCKET?.trim()),
  };
}

function writeFileAtomic(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, filePath);
}

function readJsonOrFallback<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeId(raw: unknown): string {
  const clean = sanitizeText(raw, 80)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return clean;
}

function emptyContentMap(): CmsContentMap {
  return {
    cardArtworks: {},
    cosmetics: {},
    playmats: {},
    banners: {},
    worldRegions: {},
    worldLocations: {},
    storyArcs: {},
    storyChapters: {},
    quests: {},
    npcs: {},
    unlockables: {},
  };
}

function createInitialPublishedBundle(): CmsPublishedBundle {
  return {
    version: 0,
    publishedAt: 0,
    publishedBy: 'system',
    releaseNotes: 'Initial base game catalog',
    assets: {},
    ...emptyContentMap(),
  };
}

function createInitialDraftBundle(baseVersion = 0): CmsDraftBundle {
  return {
    basePublishedVersion: baseVersion,
    updatedAt: 0,
    updatedBy: 'system',
    ...emptyContentMap(),
  };
}

function getAssetsIndexPath(): string {
  return path.join(getCmsRootDir(), 'assets-index.json');
}

function getDraftPath(): string {
  return path.join(getCmsRootDir(), 'draft.json');
}

function getPublishedPath(): string {
  return path.join(getCmsRootDir(), 'published.json');
}

function getVersionsIndexPath(): string {
  return path.join(getVersionsDir(), 'index.json');
}

// ============================================================================
// MAGIC-BYTE IMAGE DETECTION (PNG / JPEG / WebP / GIF ONLY — NO SVG XSS)
// ============================================================================

interface DetectedImageFormat {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  ext: 'png' | 'jpg' | 'webp' | 'gif';
}

function detectImageFormatFromMagicBytes(buf: Buffer): DetectedImageFormat | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { mimeType: 'image/gif', ext: 'gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

function extractImageDimensions(buf: Buffer, ext: 'png' | 'jpg' | 'webp' | 'gif'): { width: number; height: number } {
  try {
    if (ext === 'png' && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (ext === 'gif' && buf.length >= 10) {
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    }
    if (ext === 'jpg') {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) break;
        const marker = buf[offset + 1];
        const size = buf.readUInt16BE(offset + 2);
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return {
            height: buf.readUInt16BE(offset + 5),
            width: buf.readUInt16BE(offset + 7),
          };
        }
        if (size < 2) break;
        offset += 2 + size;
      }
    }
  } catch {
    // Fallback to client-reported or 0x0
  }
  return { width: 0, height: 0 };
}

function decodeBase64ImageData(dataUrlOrBase64: string): Buffer | null {
  const raw = String(dataUrlOrBase64 || '').trim();
  if (!raw) return null;
  let b64 = raw;
  const commaIdx = raw.indexOf(',');
  if (raw.startsWith('data:') && commaIdx > 0) {
    const header = raw.slice(0, commaIdx).toLowerCase();
    if (!header.includes(';base64') || header.includes('svg')) {
      return null;
    }
    b64 = raw.slice(commaIdx + 1);
  }
  // Quick size pre-check before allocating huge buffer
  const estBytes = Math.ceil((b64.length * 3) / 4);
  if (estBytes > MAX_ASSET_BYTES + 1024) {
    return null;
  }
  try {
    const buf = Buffer.from(b64, 'base64');
    return buf.length > 0 && buf.length <= MAX_ASSET_BYTES ? buf : null;
  } catch {
    return null;
  }
}

// ============================================================================
// CORE READ / WRITE LOADERS
// ============================================================================

export function loadCmsAssetsIndex(): Record<string, CmsAssetRecord> {
  return readJsonOrFallback<Record<string, CmsAssetRecord>>(getAssetsIndexPath(), {});
}

function saveCmsAssetsIndex(index: Record<string, CmsAssetRecord>): void {
  writeFileAtomic(getAssetsIndexPath(), JSON.stringify(index, null, 2));
}

export function getPublishedCmsBundle(): CmsPublishedBundle {
  const raw = readJsonOrFallback<CmsPublishedBundle>(getPublishedPath(), createInitialPublishedBundle());
  const localVersion = typeof raw.version === 'number' ? raw.version : 0;

  // Hydrate from bundled published-cards mirror if local runtime disk is empty/older
  // (e.g., fresh shared preview container ais-pre-* or post-restart container)
  const mirror = readBundledPublishedMirrorManifest();
  const useMirrorHydration =
    Boolean(mirror && typeof mirror.version === 'number' && mirror.version > localVersion);

  if (useMirrorHydration && mirror) {
    return {
      ...createInitialPublishedBundle(),
      ...raw,
      version: mirror.version ?? localVersion,
      publishedAt: mirror.publishedAt ?? raw.publishedAt ?? 0,
      publishedBy: mirror.publishedBy ?? raw.publishedBy ?? 'system',
      releaseNotes: mirror.releaseNotes ?? raw.releaseNotes ?? 'Published card artwork mirror',
      rollbackFromVersion: mirror.rollbackFromVersion ?? raw.rollbackFromVersion,
      assets: {
        ...(mirror.assets ?? {}),
        ...(raw.assets ?? {}),
      },
      cardArtworks: {
        ...(mirror.cardArtworks ?? {}),
        ...(raw.cardArtworks ?? {}),
      },
      cosmetics: raw.cosmetics ?? {},
      playmats: raw.playmats ?? {},
      banners: raw.banners ?? {},
      worldRegions: raw.worldRegions ?? {},
      worldLocations: raw.worldLocations ?? {},
      storyArcs: raw.storyArcs ?? {},
      storyChapters: raw.storyChapters ?? {},
      quests: raw.quests ?? {},
      npcs: raw.npcs ?? {},
      unlockables: raw.unlockables ?? {},
    };
  }

  return {
    ...createInitialPublishedBundle(),
    ...raw,
    assets: raw.assets ?? {},
    cardArtworks: raw.cardArtworks ?? {},
    cosmetics: raw.cosmetics ?? {},
    playmats: raw.playmats ?? {},
    banners: raw.banners ?? {},
    worldRegions: raw.worldRegions ?? {},
    worldLocations: raw.worldLocations ?? {},
    storyArcs: raw.storyArcs ?? {},
    storyChapters: raw.storyChapters ?? {},
    quests: raw.quests ?? {},
    npcs: raw.npcs ?? {},
    unlockables: raw.unlockables ?? {},
  };
}

export function getPublishedCmsVersionInfo(): {
  version: number;
  publishedAt: number;
  publishedBy: string;
  releaseNotes: string;
  rollbackFromVersion?: number;
  publishedCardArtworkCount: number;
} {
  const pub = getPublishedCmsBundle();
  return {
    version: pub.version,
    publishedAt: pub.publishedAt,
    publishedBy: pub.publishedBy,
    releaseNotes: pub.releaseNotes,
    rollbackFromVersion: pub.rollbackFromVersion,
    publishedCardArtworkCount: Object.keys(pub.cardArtworks ?? {}).length,
  };
}

export function getPublishedCardArtworkPayload(): {
  version: number;
  publishedAt: number;
  cardArtworks: Record<string, CmsCardArtworkEntry>;
} {
  const pub = getPublishedCmsBundle();
  return {
    version: pub.version,
    publishedAt: pub.publishedAt,
    cardArtworks: pub.cardArtworks ?? {},
  };
}

export function getCmsDraftBundle(): CmsDraftBundle {
  const pub = getPublishedCmsBundle();
  if (!fs.existsSync(getDraftPath())) {
    return {
      basePublishedVersion: pub.version,
      updatedAt: pub.publishedAt,
      updatedBy: pub.publishedBy,
      cardArtworks: structuredClone(pub.cardArtworks ?? {}),
      cosmetics: structuredClone(pub.cosmetics),
      playmats: structuredClone(pub.playmats ?? {}),
      banners: structuredClone(pub.banners),
      worldRegions: structuredClone(pub.worldRegions ?? {}),
      worldLocations: structuredClone(pub.worldLocations ?? {}),
      storyArcs: structuredClone(pub.storyArcs),
      storyChapters: structuredClone(pub.storyChapters),
      quests: structuredClone(pub.quests),
      npcs: structuredClone(pub.npcs),
      unlockables: structuredClone(pub.unlockables),
    };
  }
  const raw = readJsonOrFallback<CmsDraftBundle>(getDraftPath(), createInitialDraftBundle(pub.version));
  return {
    ...createInitialDraftBundle(pub.version),
    ...raw,
    cardArtworks: raw.cardArtworks ?? {},
    cosmetics: raw.cosmetics ?? {},
    playmats: raw.playmats ?? {},
    banners: raw.banners ?? {},
    worldRegions: raw.worldRegions ?? {},
    worldLocations: raw.worldLocations ?? {},
    storyArcs: raw.storyArcs ?? {},
    storyChapters: raw.storyChapters ?? {},
    quests: raw.quests ?? {},
    npcs: raw.npcs ?? {},
    unlockables: raw.unlockables ?? {},
  };
}

function saveCmsDraftBundle(draft: CmsDraftBundle): void {
  writeFileAtomic(getDraftPath(), JSON.stringify(draft, null, 2));
}

export function listCmsPublishVersions(): CmsPublishVersionRecord[] {
  const raw = readJsonOrFallback<CmsPublishVersionRecord[]>(getVersionsIndexPath(), []);
  return Array.isArray(raw) ? raw : [];
}

// ============================================================================
// ASSET MANAGEMENT (UPLOAD, REPLACE, ASSIGN, ARCHIVE / DELETE, SERVE)
// ============================================================================

export function uploadCmsAsset(
  input: {
    name: string;
    description?: string;
    category: CmsAssetCategory;
    fileName: string;
    dataUrl: string;
    width?: number;
    height?: number;
    assignedTargetType?: CmsAssetRecord['assignedTargetType'];
    assignedTargetId?: string;
  },
  actor: string
):
  | { ok: true; asset: CmsAssetRecord; duplicateOf?: CmsAssetRecord }
  | { ok: false; status: number; error: string } {
  const buf = decodeBase64ImageData(input.dataUrl);
  if (!buf) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid image payload or file exceeds 5 MB limit (PNG, JPEG, WebP, GIF only; SVG is blocked for security).',
    };
  }

  const format = detectImageFormatFromMagicBytes(buf);
  if (!format) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported image format. Only valid PNG, JPEG, WebP, or GIF images are permitted.',
    };
  }

  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const index = loadCmsAssetsIndex();
  const duplicateOf = Object.values(index).find((a) => a.sha256 === sha256 && a.status !== 'archived');

  const id = `asset_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const storedFileName = `${id}.${format.ext}`;
  const filePath = safeResolveInDir(getAssetsDir(), storedFileName);
  writeFileAtomic(filePath, buf);

  const parsedDims = extractImageDimensions(buf, format.ext);
  const width = parsedDims.width || Math.max(0, Math.round(Number(input.width) || 0));
  const height = parsedDims.height || Math.max(0, Math.round(Number(input.height) || 0));

  const category: CmsAssetCategory = ALLOWED_ASSET_CATEGORIES.has(input.category) ? input.category : 'other';
  const now = Date.now();
  const safeName = sanitizeText(input.name || input.fileName || id, 100) || id;

  const asset: CmsAssetRecord = {
    id,
    name: safeName,
    description: sanitizeText(input.description ?? '', 300),
    category,
    originalFileName: sanitizeText(input.fileName || storedFileName, 140) || storedFileName,
    storedFileName,
    mimeType: format.mimeType,
    width,
    height,
    byteSize: buf.length,
    sha256,
    status: 'draft',
    assignedTargetType: input.assignedTargetType,
    assignedTargetId: input.assignedTargetId ? sanitizeText(input.assignedTargetId, 90) : undefined,
    publicUrl: `/api/content/assets/${encodeURIComponent(id)}`,
    draftUrl: `/api/dev/cms/assets/${encodeURIComponent(id)}/file`,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor,
  };

  index[id] = asset;
  saveCmsAssetsIndex(index);

  appendDevAuditLog({
    actor,
    action: 'cms_asset_upload',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: id,
    summary: `Uploaded ${category} image "${safeName}" (${Math.round(buf.length / 1024)} KB, ${format.mimeType}) as draft.`,
    success: true,
  });

  return { ok: true, asset, duplicateOf };
}

export function updateOrReplaceCmsAsset(
  assetId: string,
  patch: {
    name?: string;
    description?: string;
    category?: CmsAssetCategory;
    assignedTargetType?: CmsAssetRecord['assignedTargetType'] | null;
    assignedTargetId?: string | null;
    replaceDataUrl?: string;
    replaceFileName?: string;
    width?: number;
    height?: number;
    unarchive?: boolean;
  },
  actor: string
): { ok: true; asset: CmsAssetRecord } | { ok: false; status: number; error: string } {
  const index = loadCmsAssetsIndex();
  const existing = index[assetId];
  if (!existing) {
    return { ok: false, status: 404, error: `Asset "${assetId}" not found.` };
  }

  const next: CmsAssetRecord = { ...existing };

  if (patch.replaceDataUrl) {
    const buf = decodeBase64ImageData(patch.replaceDataUrl);
    if (!buf) {
      return { ok: false, status: 400, error: 'Replacement image is invalid or exceeds 5 MB limit.' };
    }
    const format = detectImageFormatFromMagicBytes(buf);
    if (!format) {
      return { ok: false, status: 400, error: 'Replacement image must be a valid PNG, JPEG, WebP, or GIF.' };
    }
    const newStoredFileName = `${assetId}.${format.ext}`;
    const newPath = safeResolveInDir(getAssetsDir(), newStoredFileName);
    writeFileAtomic(newPath, buf);

    // Clean up old extension file if extension changed
    if (existing.storedFileName !== newStoredFileName) {
      const oldPath = safeResolveInDir(getAssetsDir(), existing.storedFileName);
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }

    const parsedDims = extractImageDimensions(buf, format.ext);
    next.storedFileName = newStoredFileName;
    next.originalFileName = sanitizeText(patch.replaceFileName || existing.originalFileName, 140) || newStoredFileName;
    next.mimeType = format.mimeType;
    next.byteSize = buf.length;
    next.sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    next.width = parsedDims.width || Math.max(0, Math.round(Number(patch.width) || existing.width));
    next.height = parsedDims.height || Math.max(0, Math.round(Number(patch.height) || existing.height));
  }

  if (patch.name !== undefined) {
    const clean = sanitizeText(patch.name, 100);
    if (clean) next.name = clean;
  }
  if (patch.description !== undefined) {
    next.description = sanitizeText(patch.description, 300);
  }
  if (patch.category && ALLOWED_ASSET_CATEGORIES.has(patch.category)) {
    next.category = patch.category;
  }
  if (patch.assignedTargetType !== undefined) {
    next.assignedTargetType = patch.assignedTargetType ?? undefined;
  }
  if (patch.assignedTargetId !== undefined) {
    next.assignedTargetId = patch.assignedTargetId ? sanitizeText(patch.assignedTargetId, 90) : undefined;
  }
  if (patch.unarchive && next.status === 'archived') {
    const pub = getPublishedCmsBundle();
    next.status = pub.assets[assetId] ? 'published' : 'draft';
  }

  next.updatedAt = Date.now();
  next.updatedBy = actor;
  // Append version query param on publicUrl when replaced so caches bust cleanly after publish
  next.publicUrl = `/api/content/assets/${encodeURIComponent(assetId)}?v=${next.updatedAt}`;
  next.draftUrl = `/api/dev/cms/assets/${encodeURIComponent(assetId)}/file?v=${next.updatedAt}`;

  index[assetId] = next;
  saveCmsAssetsIndex(index);

  appendDevAuditLog({
    actor,
    action: patch.replaceDataUrl ? 'cms_asset_replace' : 'cms_asset_update',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: assetId,
    summary: patch.replaceDataUrl
      ? `Replaced artwork binary for asset "${next.name}" (${assetId}) in-place without duplicating references.`
      : `Updated metadata for asset "${next.name}" (${assetId}).`,
    success: true,
  });

  return { ok: true, asset: next };
}

export function deleteOrArchiveCmsAsset(
  assetId: string,
  actor: string,
  forceDeleteDraft = false
): { ok: true; mode: 'deleted_draft' | 'archived_published'; assetId: string } | { ok: false; status: number; error: string } {
  const index = loadCmsAssetsIndex();
  const existing = index[assetId];
  if (!existing) {
    return { ok: false, status: 404, error: `Asset "${assetId}" not found.` };
  }

  const pub = getPublishedCmsBundle();
  const isPublishedOnLive = Boolean(pub.assets[assetId]) || existing.status === 'published';

  if (!isPublishedOnLive && (existing.status === 'draft' || forceDeleteDraft)) {
    const filePath = safeResolveInDir(getAssetsDir(), existing.storedFileName);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore
      }
    }
    delete index[assetId];
    saveCmsAssetsIndex(index);
    appendDevAuditLog({
      actor,
      action: 'cms_asset_delete_draft',
      category: 'import',
      safetyLevel: 'live-change',
      targetId: assetId,
      summary: `Deleted unpublished draft asset "${existing.name}" (${assetId}).`,
      success: true,
    });
    return { ok: true, mode: 'deleted_draft', assetId };
  }

  // Published asset: archive safely so players owning items referencing it never lose artwork
  index[assetId] = {
    ...existing,
    status: 'archived',
    updatedAt: Date.now(),
    updatedBy: actor,
  };
  saveCmsAssetsIndex(index);

  appendDevAuditLog({
    actor,
    action: 'cms_asset_archive',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: assetId,
    summary: `Archived published asset "${existing.name}" (${assetId}) while preserving binary for existing owners.`,
    success: true,
  });

  return { ok: true, mode: 'archived_published', assetId };
}

export function readCmsAssetBinary(
  assetId: string,
  allowDraft: boolean
): { ok: true; buffer: Buffer; mimeType: string; etag: string } | { ok: false; status: number; error: string } {
  const index = loadCmsAssetsIndex();
  const pub = getPublishedCmsBundle();
  let record: CmsAssetRecord | undefined = allowDraft ? index[assetId] ?? pub.assets[assetId] : pub.assets[assetId];

  // Self-healing public lookup: if a published card artwork references this assetId
  // and its index record is published/archived (never draft), allow serving it.
  if (!allowDraft && !record) {
    const referencedByPublishedCard = Object.values(pub.cardArtworks ?? {}).some(
      (entry) => entry && entry.assetId === assetId && entry.status !== 'draft'
    );
    const candidate = index[assetId];
    if (referencedByPublishedCard && candidate && candidate.status !== 'draft') {
      record = candidate;
    }
  }

  if (!record) {
    return { ok: false, status: 404, error: 'Asset not found.' };
  }
  if (!allowDraft && record.status === 'draft') {
    return { ok: false, status: 404, error: 'Asset is not published.' };
  }

  const filePath = resolveReadableAssetFilePath(record.storedFileName, true);
  if (!filePath) {
    return { ok: false, status: 404, error: 'Asset file missing on disk.' };
  }

  const buffer = fs.readFileSync(filePath);
  return {
    ok: true,
    buffer,
    mimeType: record.mimeType,
    etag: `"${record.sha256.slice(0, 16)}"`,
  };
}

// ============================================================================
// SHARED CARD ARTWORK STORAGE (PERMANENT SERVER DISK + DRAFT -> PUBLISH)
// ============================================================================

const ALLOWED_MATCH_METHODS = new Set<CardArtworkMatchMethod>([
  'OFFICIAL_CATALOG_ASSET',
  'EXACT_SET_AND_NUMBER',
  'EXACT_NUMBER_VERIFIED',
  'EXACT_NAME_AND_SET',
  'MANUAL_ASSIGNMENT',
  'LEGACY_NUMBER_OVERRIDE',
]);

export function uploadSharedCardArtwork(
  input: {
    cardId: string;
    fileName: string;
    dataUrl: string;
    width?: number;
    height?: number;
    orientation?: 'portrait' | 'landscape';
    matchMethod?: CardArtworkMatchMethod;
    matchConfidence?: 'exact' | 'verified' | 'manual';
    verified?: boolean;
    allowReplace?: boolean;
  },
  actor: string
):
  | {
      ok: true;
      entry: CmsCardArtworkEntry;
      asset: CmsAssetRecord;
      replacedExisting: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code?: 'INVALID_CARD' | 'CONFLICT_EXISTS' | 'INVALID_IMAGE';
    } {
  ensureCardDbLoaded();
  const cleanCardId = sanitizeText(input.cardId, 120);
  const card = cardDB.getCardById(cleanCardId);
  if (!card) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CARD',
      error: `Card ID "${cleanCardId}" does not exist in the official 1,022-card catalog. Uploads can never create duplicate or unknown card records.`,
    };
  }

  const draft = getCmsDraftBundle();
  const pub = getPublishedCmsBundle();
  const existingDraft = (draft.cardArtworks ?? {})[card.id];
  const existingPublished = (pub.cardArtworks ?? {})[card.id];
  const existingBuiltin = OFFICIAL_CARD_ARTWORK_MANIFEST[card.id];
  const hasExisting = Boolean(existingDraft || existingPublished || existingBuiltin);

  if (hasExisting && !input.allowReplace) {
    const existingName =
      existingDraft?.fileName || existingPublished?.fileName || existingBuiltin?.fileName || 'existing artwork';
    return {
      ok: false,
      status: 409,
      code: 'CONFLICT_EXISTS',
      error: `${card.cardNumber} (${card.name}) already has artwork (${existingName}). Confirm explicit replacement to overwrite.`,
    };
  }

  const buf = decodeBase64ImageData(input.dataUrl);
  if (!buf) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Invalid card image payload or file exceeds 5 MB limit (PNG, JPEG, WebP, or GIF only; SVG is blocked).',
    };
  }

  const format = detectImageFormatFromMagicBytes(buf);
  if (!format) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE',
      error: 'Unsupported image format. Only valid PNG, JPEG, WebP, or GIF card images are accepted.',
    };
  }

  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const shortHash = sha256.slice(0, 12);
  const assetId = `cardart_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const storedFileName = `${assetId}.${format.ext}`;
  const filePath = safeResolveInDir(getAssetsDir(), storedFileName);
  writeFileAtomic(filePath, buf);

  // Verify the file was persisted to disk and matches exact byte length before updating indexes
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size !== buf.length) {
    return {
      ok: false,
      status: 500,
      error: 'Server storage verification failed after writing card artwork binary.',
    };
  }

  const parsedDims = extractImageDimensions(buf, format.ext);
  const width = parsedDims.width || Math.max(0, Math.round(Number(input.width) || 0));
  const height = parsedDims.height || Math.max(0, Math.round(Number(input.height) || 0));
  const orientation: 'portrait' | 'landscape' =
    input.orientation === 'landscape' || input.orientation === 'portrait'
      ? input.orientation
      : width > 0 && height > 0
        ? width > height * 1.05
          ? 'landscape'
          : 'portrait'
        : card.artworkOrientation ?? (card.subtype === 'story' ? 'landscape' : 'portrait');

  const safeFileName = sanitizeText(input.fileName || `${card.cardNumber}.${format.ext}`, 160) || `${card.cardNumber}.${format.ext}`;
  const now = Date.now();
  const publicUrl = `/api/content/assets/${encodeURIComponent(assetId)}?v=${shortHash}`;
  const draftUrl = `/api/dev/cms/assets/${encodeURIComponent(assetId)}/file?v=${shortHash}`;

  const assetsIndex = loadCmsAssetsIndex();
  // Clean up any previous UNPUBLISHED draft asset for the same cardId to avoid orphan duplicates
  if (existingDraft && existingDraft.assetId && existingDraft.assetId !== existingPublished?.assetId) {
    const oldDraftAsset = assetsIndex[existingDraft.assetId];
    if (oldDraftAsset && oldDraftAsset.status === 'draft' && !pub.assets[oldDraftAsset.id]) {
      const oldPath = safeResolveInDir(getAssetsDir(), oldDraftAsset.storedFileName);
      if (fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
      delete assetsIndex[oldDraftAsset.id];
    }
  }

  const asset: CmsAssetRecord = {
    id: assetId,
    name: `${card.cardNumber} · ${card.name}`,
    description: `Card artwork scan for ${card.cardNumber} (${card.name}, ${card.setCode})`,
    category: 'card_artwork',
    originalFileName: safeFileName,
    storedFileName,
    mimeType: format.mimeType,
    width,
    height,
    byteSize: buf.length,
    sha256,
    status: 'draft',
    assignedTargetType: 'card',
    assignedTargetId: card.id,
    publicUrl,
    draftUrl,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor,
  };

  assetsIndex[assetId] = asset;
  saveCmsAssetsIndex(assetsIndex);

  const matchMethod: CardArtworkMatchMethod =
    input.matchMethod && ALLOWED_MATCH_METHODS.has(input.matchMethod)
      ? input.matchMethod
      : 'MANUAL_ASSIGNMENT';
  const matchConfidence: 'exact' | 'verified' | 'manual' =
    input.matchConfidence === 'exact' || input.matchConfidence === 'verified' || input.matchConfidence === 'manual'
      ? input.matchConfidence
      : 'verified';

  const entry: CmsCardArtworkEntry = {
    cardId: card.id,
    cardNumber: card.cardNumber,
    setCode: card.setCode,
    assetId,
    fileName: safeFileName,
    mimeType: format.mimeType,
    byteSize: buf.length,
    contentHash: sha256,
    width: width || undefined,
    height: height || undefined,
    orientation,
    matchMethod,
    matchConfidence,
    verified: input.verified ?? true,
    publicUrl,
    draftUrl,
    status: 'draft',
    updatedAt: now,
    updatedBy: actor,
  };

  const nextDraft: CmsDraftBundle = {
    ...draft,
    cardArtworks: {
      ...(draft.cardArtworks ?? {}),
      [card.id]: entry,
    },
    updatedAt: now,
    updatedBy: actor,
  };
  saveCmsDraftBundle(nextDraft);

  appendDevAuditLog({
    actor,
    action: 'cms_card_artwork_upload',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: card.id,
    summary: `${hasExisting ? 'Replaced' : 'Uploaded'} shared card artwork for ${card.cardNumber} (${card.name}) -> ${assetId} (${Math.round(buf.length / 1024)} KB, ${format.mimeType}) as draft.`,
    success: true,
  });

  return {
    ok: true,
    entry,
    asset,
    replacedExisting: hasExisting,
  };
}

export function removeSharedCardArtworkDraft(
  cardId: string,
  actor: string
): { ok: true; cardId: string; removed: boolean } | { ok: false; status: number; error: string } {
  const cleanCardId = sanitizeText(cardId, 120);
  const draft = getCmsDraftBundle();
  const pub = getPublishedCmsBundle();
  const existing = (draft.cardArtworks ?? {})[cleanCardId];
  if (!existing) {
    return { ok: true, cardId: cleanCardId, removed: false };
  }

  // Delete orphan binary ONLY if this asset was never published
  const assetsIndex = loadCmsAssetsIndex();
  const assetRec = assetsIndex[existing.assetId];
  if (assetRec && assetRec.status === 'draft' && !pub.assets[assetRec.id]) {
    const filePath = safeResolveInDir(getAssetsDir(), assetRec.storedFileName);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore
      }
    }
    delete assetsIndex[assetRec.id];
    saveCmsAssetsIndex(assetsIndex);
  }

  const nextMap = { ...(draft.cardArtworks ?? {}) };
  delete nextMap[cleanCardId];
  saveCmsDraftBundle({
    ...draft,
    cardArtworks: nextMap,
    updatedAt: Date.now(),
    updatedBy: actor,
  });

  appendDevAuditLog({
    actor,
    action: 'cms_card_artwork_remove',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: cleanCardId,
    summary: `Removed shared card artwork mapping for ${existing.cardNumber} from draft (pending IMPORT TO GAME).`,
    success: true,
  });

  return { ok: true, cardId: cleanCardId, removed: true };
}

export function runSharedCardArtworkSyncAudit(): SharedCardArtworkSyncAuditReport {
  ensureCardDbLoaded();
  const allCards = cardDB.getAllCards();
  const cardById = new Map(allCards.map((c) => [c.id, c]));
  const pub = getPublishedCmsBundle();
  const draft = getCmsDraftBundle();
  const assetsIndex = loadCmsAssetsIndex();
  const pubMap = pub.cardArtworks ?? {};
  const draftMap = draft.cardArtworks ?? {};

  const conflicts: SharedArtworkConflictRecord[] = [];
  const brokenCards: SharedArtworkCardSyncRecord[] = [];
  const sharedAndOfficialCards: SharedArtworkCardSyncRecord[] = [];

  // 1. Audit all shared storage card_artwork assets on disk
  const activeCardAssets = Object.values(assetsIndex).filter(
    (a) => a.category === 'card_artwork' && a.status !== 'archived'
  );
  let sharedAssetsVerifiedOnDisk = 0;
  const activeAssetsByCardId = new Map<string, string[]>();

  for (const asset of activeCardAssets) {
    let exists = false;
    let integrityOk = false;
    try {
      const filePath = safeResolveInDir(getAssetsDir(), asset.storedFileName);
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        exists = buf.length > 0;
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        integrityOk = exists && hash === asset.sha256;
        if (integrityOk) sharedAssetsVerifiedOnDisk++;
        else {
          conflicts.push({
            kind: 'hash_mismatch',
            cardId: asset.assignedTargetId,
            assetIds: [asset.id],
            detail: `Stored file for asset ${asset.id} failed SHA-256 integrity verification.`,
          });
        }
      } else {
        conflicts.push({
          kind: 'missing_disk_file',
          cardId: asset.assignedTargetId,
          assetIds: [asset.id],
          detail: `Asset ${asset.id} (${asset.originalFileName}) is indexed in shared storage but binary file is missing on disk.`,
        });
      }
    } catch {
      conflicts.push({
        kind: 'missing_disk_file',
        cardId: asset.assignedTargetId,
        assetIds: [asset.id],
        detail: `Asset ${asset.id} has an invalid file path.`,
      });
    }

    if (asset.assignedTargetId) {
      if (!cardById.has(asset.assignedTargetId)) {
        conflicts.push({
          kind: 'orphan_unknown_card',
          cardId: asset.assignedTargetId,
          assetIds: [asset.id],
          detail: `Asset ${asset.id} targets unknown card ID "${asset.assignedTargetId}" not in the 1,022-card database.`,
        });
      }
      // Track active assets assigned to the same card (ignore historical superseded published asset when draft replaces it)
      const isReferencedByPub = pubMap[asset.assignedTargetId]?.assetId === asset.id;
      const isReferencedByDraft = draftMap[asset.assignedTargetId]?.assetId === asset.id;
      if (isReferencedByPub || isReferencedByDraft) {
        const list = activeAssetsByCardId.get(asset.assignedTargetId) ?? [];
        list.push(asset.id);
        activeAssetsByCardId.set(asset.assignedTargetId, list);
      }
    }
  }

  // Detect any orphaned cardArtwork keys pointing to unknown card IDs
  for (const key of new Set([...Object.keys(pubMap), ...Object.keys(draftMap)])) {
    if (!cardById.has(key)) {
      const assetId = draftMap[key]?.assetId ?? pubMap[key]?.assetId ?? 'unknown';
      conflicts.push({
        kind: 'orphan_unknown_card',
        cardId: key,
        assetIds: [assetId],
        detail: `Card artwork map references unknown card ID "${key}".`,
      });
    }
  }

  // Helper to verify a shared entry's disk/mirror binary + asset record
  const extractCacheVersionTag = (url?: string): string | undefined => {
    if (!url) return undefined;
    const match = /[?&]v=([^&#]+)/.exec(url);
    return match ? decodeURIComponent(match[1]) : undefined;
  };

  const checkMirrorFileExists = (storedFileName?: string): boolean => {
    if (!storedFileName) return false;
    for (const mirrorDir of getReadablePublishedMirrorDirs()) {
      try {
        const candidate = safeResolveInDir(mirrorDir, storedFileName);
        if (fs.existsSync(candidate) && fs.statSync(candidate).size > 0) {
          return true;
        }
      } catch {
        // Ignore
      }
    }
    return false;
  };

  const verifySharedEntry = (
    entry: CmsCardArtworkEntry,
    requirePublished: boolean
  ): { exists: boolean; integrityOk: boolean; mirrorFileExists: boolean; issueDetail?: string } => {
    const assetRec = requirePublished ? pub.assets[entry.assetId] ?? assetsIndex[entry.assetId] : assetsIndex[entry.assetId];
    if (!assetRec) {
      return {
        exists: false,
        integrityOk: false,
        mirrorFileExists: false,
        issueDetail: `Missing CMS asset record "${entry.assetId}".`,
      };
    }
    if (requirePublished && assetRec.status === 'draft') {
      return {
        exists: false,
        integrityOk: false,
        mirrorFileExists: false,
        issueDetail: `Asset "${entry.assetId}" is still in draft and blocked from public serving.`,
      };
    }
    try {
      const mirrorExists = checkMirrorFileExists(assetRec.storedFileName);
      const filePath = resolveReadableAssetFilePath(assetRec.storedFileName, requirePublished);
      if (!filePath) {
        return {
          exists: false,
          integrityOk: false,
          mirrorFileExists: mirrorExists,
          issueDetail: `Binary file "${assetRec.storedFileName}" missing on server disk.`,
        };
      }
      const stat = fs.statSync(filePath);
      if (stat.size <= 0) {
        return {
          exists: false,
          integrityOk: false,
          mirrorFileExists: mirrorExists,
          issueDetail: `Binary file "${assetRec.storedFileName}" is 0 bytes.`,
        };
      }
      const buf = fs.readFileSync(filePath);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      if (hash !== assetRec.sha256) {
        return {
          exists: false,
          integrityOk: false,
          mirrorFileExists: mirrorExists,
          issueDetail: `SHA-256 mismatch on server disk for "${assetRec.storedFileName}".`,
        };
      }
      return { exists: true, integrityOk: true, mirrorFileExists: mirrorExists };
    } catch {
      return {
        exists: false,
        integrityOk: false,
        mirrorFileExists: false,
        issueDetail: `Unable to read file for "${entry.assetId}".`,
      };
    }
  };

  // Helper to verify built-in public/assets/aistudio official scan exists on disk
  const publicRoot = path.resolve(process.cwd(), 'public');
  const verifyBuiltinFile = (imageUrl: string): boolean => {
    const rel = imageUrl.replace(/^\/+/, '');
    const full = path.resolve(publicRoot, rel);
    if (!full.startsWith(publicRoot + path.sep)) return false;
    try {
      return fs.existsSync(full) && fs.statSync(full).size > 0;
    } catch {
      return false;
    }
  };

  let cardsPublishedShared = 0;
  let cardsBuiltinOfficial = 0;
  let cardsWithUnpublishedDraft = 0;
  let cardsUsingPlaceholder = 0;
  let matchedToValidCardRecords = 0;

  for (const card of allCards) {
    const pubEntry = pubMap[card.id];
    const draftEntry = draftMap[card.id];
    const builtin = OFFICIAL_CARD_ARTWORK_MANIFEST[card.id];

    if (pubEntry || draftEntry) {
      matchedToValidCardRecords++;
    }

    // Check if draft differs from published (new upload or replacement waiting IMPORT TO GAME)
    const hasUnpublishedDraft = Boolean(
      draftEntry && (!pubEntry || draftEntry.assetId !== pubEntry.assetId || draftEntry.contentHash !== pubEntry.contentHash)
    );
    if (hasUnpublishedDraft) {
      cardsWithUnpublishedDraft++;
    }

    if (pubEntry) {
      const check = verifySharedEntry(pubEntry, true);
      if (check.exists && check.integrityOk) {
        cardsPublishedShared++;
        sharedAndOfficialCards.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          state: 'published_global',
          assetId: pubEntry.assetId,
          fileName: pubEntry.fileName,
          publicUrl: pubEntry.publicUrl,
          draftUrl: pubEntry.draftUrl,
          byteSize: pubEntry.byteSize,
          contentHash: pubEntry.contentHash,
          publishedVersion: pubEntry.publishedVersion ?? pub.version,
          cacheVersionTag: extractCacheVersionTag(pubEntry.publicUrl) ?? `v${pubEntry.publishedVersion ?? pub.version}`,
          cardReferenceValid: true,
          mirrorFileExists: check.mirrorFileExists,
          diskFileExists: true,
          diskIntegrityOk: true,
        });
      } else {
        const rec: SharedArtworkCardSyncRecord = {
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          state: 'broken_reference',
          assetId: pubEntry.assetId,
          fileName: pubEntry.fileName,
          publicUrl: pubEntry.publicUrl,
          draftUrl: pubEntry.draftUrl,
          publishedVersion: pubEntry.publishedVersion ?? pub.version,
          cacheVersionTag: extractCacheVersionTag(pubEntry.publicUrl),
          cardReferenceValid: true,
          mirrorFileExists: check.mirrorFileExists,
          diskFileExists: check.exists,
          diskIntegrityOk: check.integrityOk,
          issueDetail: check.issueDetail,
        };
        brokenCards.push(rec);
        sharedAndOfficialCards.push(rec);
      }
      continue;
    }

    if (draftEntry) {
      const check = verifySharedEntry(draftEntry, false);
      if (check.exists && check.integrityOk) {
        sharedAndOfficialCards.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          state: 'shared_draft_unpublished',
          assetId: draftEntry.assetId,
          fileName: draftEntry.fileName,
          publicUrl: draftEntry.publicUrl,
          draftUrl: draftEntry.draftUrl,
          byteSize: draftEntry.byteSize,
          contentHash: draftEntry.contentHash,
          cacheVersionTag: 'draft-unpublished',
          cardReferenceValid: true,
          mirrorFileExists: false,
          diskFileExists: true,
          diskIntegrityOk: true,
          issueDetail: 'Uploaded to permanent shared storage as draft — press IMPORT TO GAME to publish globally.',
        });
      } else {
        const rec: SharedArtworkCardSyncRecord = {
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          state: 'broken_reference',
          assetId: draftEntry.assetId,
          fileName: draftEntry.fileName,
          draftUrl: draftEntry.draftUrl,
          cacheVersionTag: 'draft-broken',
          cardReferenceValid: true,
          mirrorFileExists: false,
          diskFileExists: check.exists,
          diskIntegrityOk: check.integrityOk,
          issueDetail: check.issueDetail,
        };
        brokenCards.push(rec);
        sharedAndOfficialCards.push(rec);
      }
      // If card also has a built-in official scan, it's globally covered by official scan until draft publishes
      if (builtin && verifyBuiltinFile(builtin.imageUrl)) {
        cardsBuiltinOfficial++;
      } else {
        cardsUsingPlaceholder++;
      }
      continue;
    }

    if (builtin) {
      const ok = verifyBuiltinFile(builtin.imageUrl);
      if (ok) {
        cardsBuiltinOfficial++;
        sharedAndOfficialCards.push({
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          state: 'builtin_official',
          fileName: builtin.fileName,
          publicUrl: builtin.imageUrl,
          cacheVersionTag: 'bundled-static',
          cardReferenceValid: true,
          mirrorFileExists: true,
          diskFileExists: true,
          diskIntegrityOk: true,
        });
      } else {
        const rec: SharedArtworkCardSyncRecord = {
          cardId: card.id,
          cardNumber: card.cardNumber,
          cardName: card.name,
          setCode: card.setCode,
          state: 'broken_reference',
          fileName: builtin.fileName,
          publicUrl: builtin.imageUrl,
          cacheVersionTag: 'bundled-static',
          cardReferenceValid: true,
          mirrorFileExists: false,
          diskFileExists: false,
          diskIntegrityOk: false,
          issueDetail: `Built-in official scan "${builtin.imageUrl}" not found in public/assets/.`,
        };
        brokenCards.push(rec);
        sharedAndOfficialCards.push(rec);
      }
      continue;
    }

    cardsUsingPlaceholder++;
  }

  return {
    auditedAt: Date.now(),
    publishedVersion: pub.version,
    publishedAt: pub.publishedAt,
    storageRoot: getAssetsDir(),
    mirrorStatus: getSharedArtworkMirrorEnvironmentStatus(),
    summary: {
      totalCards: allCards.length,
      cardsWithGlobalArtwork: cardsPublishedShared + cardsBuiltinOfficial,
      cardsPublishedShared,
      cardsBuiltinOfficial,
      cardsWithUnpublishedDraft,
      cardsUsingPlaceholder,
      totalSharedStorageAssets: activeCardAssets.length,
      sharedAssetsVerifiedOnDisk,
      matchedToValidCardRecords,
      brokenOrInaccessibleCount: brokenCards.length,
      duplicateOrConflictingCount: conflicts.length,
    },
    conflicts,
    brokenCards,
    sharedAndOfficialCards,
  };
}

// ============================================================================
// DRAFT EDITING (PRIVATE UNTIL IMPORT TO GAME)
// ============================================================================

export function saveCmsDraftPatch(
  patch: Partial<CmsContentMap>,
  actor: string,
  reason = 'Saved CMS draft'
): CmsDraftBundle {
  const current = getCmsDraftBundle();
  const next: CmsDraftBundle = {
    ...current,
    cardArtworks: patch.cardArtworks !== undefined ? patch.cardArtworks : (current.cardArtworks ?? {}),
    cosmetics: patch.cosmetics !== undefined ? patch.cosmetics : current.cosmetics,
    playmats: patch.playmats !== undefined ? patch.playmats : (current.playmats ?? {}),
    banners: patch.banners !== undefined ? patch.banners : current.banners,
    worldRegions: patch.worldRegions !== undefined ? patch.worldRegions : (current.worldRegions ?? {}),
    worldLocations: patch.worldLocations !== undefined ? patch.worldLocations : (current.worldLocations ?? {}),
    storyArcs: patch.storyArcs !== undefined ? patch.storyArcs : current.storyArcs,
    storyChapters: patch.storyChapters !== undefined ? patch.storyChapters : current.storyChapters,
    quests: patch.quests !== undefined ? patch.quests : current.quests,
    npcs: patch.npcs !== undefined ? patch.npcs : current.npcs,
    unlockables: patch.unlockables !== undefined ? patch.unlockables : current.unlockables,
    updatedAt: Date.now(),
    updatedBy: actor,
  };
  saveCmsDraftBundle(next);

  appendDevAuditLog({
    actor,
    action: 'cms_draft_save',
    category: 'content',
    safetyLevel: 'live-change',
    summary: sanitizeText(reason, 220) || 'Saved CMS draft changes (unpublished).',
    success: true,
  });

  return next;
}

export function discardCmsDraftChanges(actor: string): CmsDraftBundle {
  const pub = getPublishedCmsBundle();
  const reset: CmsDraftBundle = {
    basePublishedVersion: pub.version,
    updatedAt: Date.now(),
    updatedBy: actor,
    cardArtworks: structuredClone(pub.cardArtworks ?? {}),
    cosmetics: structuredClone(pub.cosmetics),
    playmats: structuredClone(pub.playmats ?? {}),
    banners: structuredClone(pub.banners),
    worldRegions: structuredClone(pub.worldRegions ?? {}),
    worldLocations: structuredClone(pub.worldLocations ?? {}),
    storyArcs: structuredClone(pub.storyArcs),
    storyChapters: structuredClone(pub.storyChapters),
    quests: structuredClone(pub.quests),
    npcs: structuredClone(pub.npcs),
    unlockables: structuredClone(pub.unlockables),
  };
  saveCmsDraftBundle(reset);

  appendDevAuditLog({
    actor,
    action: 'cms_draft_discard',
    category: 'content',
    safetyLevel: 'live-change',
    summary: `Reset unpublished draft workspace back to Live Published Version v${pub.version}.`,
    success: true,
  });

  return reset;
}

// ============================================================================
// AUTOMATIC CONTENT VALIDATION (BLOCKING ERRORS VS WARNINGS)
// ============================================================================

export function validateCmsDraft(
  draftInput?: CmsDraftBundle,
  assetsInput?: Record<string, CmsAssetRecord>
): CmsValidationReport {
  const draft = draftInput ?? getCmsDraftBundle();
  const assets = assetsInput ?? loadCmsAssetsIndex();
  const issues: CmsValidationIssue[] = [];

  const knownNpcIds = new Set<string>([
    ...EQUESTRIA_NPCS.map((n) => n.id),
    ...Object.keys(draft.npcs),
  ]);
  const knownRegionIds = new Set<string>([
    ...EQUESTRIA_REGIONS.map((r) => r.id),
    ...Object.keys(draft.worldRegions ?? {}),
  ]);
  const knownLocationIds = new Set<string>([
    ...EQUESTRIA_LOCATIONS.map((l) => l.id),
    ...Object.keys(draft.worldLocations ?? {}),
  ]);

  // Validate World Regions & World Locations
  for (const r of Object.values(draft.worldRegions ?? {})) {
    if (r.archived) continue;
    if (!sanitizeText(r.name, 80)) {
      issues.push({
        id: `world-region-name-${r.id}`,
        severity: 'blocking',
        section: 'world_map',
        itemId: r.id,
        itemLabel: r.id,
        title: 'World region missing display name',
        message: `Region "${r.id}" requires a non-empty name before publishing.`,
        fixHint: 'Enter a Region Name in Developer Mode -> World Map & Regions.',
      });
    }
  }
  for (const loc of Object.values(draft.worldLocations ?? {})) {
    if (loc.archived) continue;
    if (!sanitizeText(loc.name, 80)) {
      issues.push({
        id: `world-loc-name-${loc.id}`,
        severity: 'blocking',
        section: 'world_map',
        itemId: loc.id,
        itemLabel: loc.id,
        title: 'World location missing display name',
        message: `Location "${loc.id}" requires a non-empty name before publishing.`,
        fixHint: 'Enter a Location Name in Developer Mode -> World Map & Regions.',
      });
    }
    if (!knownRegionIds.has(loc.regionId)) {
      issues.push({
        id: `world-loc-region-${loc.id}`,
        severity: 'blocking',
        section: 'world_map',
        itemId: loc.id,
        itemLabel: loc.name || loc.id,
        title: 'Location references unknown region',
        message: `Location "${loc.name || loc.id}" points to region "${loc.regionId}" which does not exist.`,
        fixHint: 'Assign one of the valid World Map regions before publishing.',
      });
    }
    if (!Number.isFinite(loc.mapX) || loc.mapX < 0 || loc.mapX > 100 || !Number.isFinite(loc.mapY) || loc.mapY < 0 || loc.mapY > 100) {
      issues.push({
        id: `world-loc-coords-${loc.id}`,
        severity: 'blocking',
        section: 'world_map',
        itemId: loc.id,
        itemLabel: loc.name || loc.id,
        title: 'Location map coordinates out of bounds',
        message: `Location "${loc.name || loc.id}" has coordinates (${loc.mapX}, ${loc.mapY}) outside 0..100%.`,
        fixHint: 'Click on the World Map canvas to set valid marker coordinates.',
      });
    }
    for (const connId of loc.connectedLocationIds ?? []) {
      if (!knownLocationIds.has(connId)) {
        issues.push({
          id: `world-loc-conn-${loc.id}-${connId}`,
          severity: 'warning',
          section: 'world_map',
          itemId: loc.id,
          itemLabel: loc.name || loc.id,
          title: 'Connected route points to unknown location',
          message: `Location "${loc.name || loc.id}" connects to "${connId}" which is not defined.`,
          fixHint: 'Update connected routes in World Map & Regions.',
        });
      }
    }
  }
  const knownQuestIds = new Set<string>([
    ...QUESTS.map((q) => q.id),
    ...Object.keys(draft.quests),
  ]);
  const knownChapterNumbers = new Set<number>([
    ...CAMPAIGN_CHAPTERS.map((c) => c.number),
    ...Object.values(draft.storyChapters).map((c) => c.number),
  ]);

  const referencedAssetIds = new Set<string>();

  const checkAssetRef = (
    assetId: string | undefined,
    section: CmsValidationIssue['section'],
    itemId: string,
    itemLabel: string,
    fieldLabel: string
  ) => {
    if (!assetId) return;
    referencedAssetIds.add(assetId);
    const rec = assets[assetId];
    if (!rec) {
      issues.push({
        id: `missing-asset-${section}-${itemId}-${assetId}`,
        severity: 'blocking',
        section,
        itemId,
        itemLabel,
        title: `Missing ${fieldLabel} image asset`,
        message: `"${itemLabel}" references image asset "${assetId}", which does not exist in Asset Manager.`,
        fixHint: 'Upload a replacement image or clear the broken image link before publishing.',
      });
      return;
    }
    const filePath = safeResolveInDir(getAssetsDir(), rec.storedFileName);
    if (!fs.existsSync(filePath)) {
      issues.push({
        id: `missing-file-${assetId}`,
        severity: 'blocking',
        section: 'assets',
        itemId: assetId,
        itemLabel: rec.name,
        title: 'Asset binary file missing from server disk',
        message: `Asset "${rec.name}" (${assetId}) has no image file stored on disk.`,
        fixHint: 'Use "Replace Image" in Asset Manager to re-upload the image.',
      });
    }
  };

  // 0. Validate Shared Card Artworks
  ensureCardDbLoaded();
  for (const [cardKey, art] of Object.entries(draft.cardArtworks ?? {})) {
    const dbCard = cardDB.getCardById(art.cardId || cardKey);
    if (!dbCard) {
      issues.push({
        id: `cardart-unknown-${cardKey}`,
        severity: 'blocking',
        section: 'card_artwork',
        itemId: cardKey,
        itemLabel: art.cardNumber || cardKey,
        title: 'Card artwork targets unknown card ID',
        message: `Uploaded card artwork "${art.fileName}" points to "${art.cardId || cardKey}", which does not exist in the 1,022-card catalog.`,
        fixHint: 'Remove or reassign this artwork in Bulk Card Artwork Importer before publishing.',
      });
    }
    checkAssetRef(
      art.assetId,
      'card_artwork',
      art.cardId || cardKey,
      `${art.cardNumber} (${art.fileName})`,
      'card artwork'
    );
  }

  // 1. Validate Cosmetics
  for (const c of Object.values(draft.cosmetics)) {
    if (!c.id || !sanitizeId(c.id)) {
      issues.push({
        id: `cos-id-${c.id}`,
        severity: 'blocking',
        section: 'cosmetics',
        itemId: c.id || '(blank)',
        itemLabel: c.label || '(unnamed)',
        title: 'Invalid cosmetic ID',
        message: 'Cosmetic entry has an empty or invalid identifier.',
        fixHint: 'Provide a valid alphanumeric cosmetic ID.',
      });
    }
    if (!c.label?.trim()) {
      issues.push({
        id: `cos-label-${c.id}`,
        severity: 'blocking',
        section: 'cosmetics',
        itemId: c.id,
        itemLabel: c.id,
        title: 'Cosmetic missing display name',
        message: `Cosmetic "${c.id}" cannot be published without a visible name.`,
        fixHint: 'Enter a name in Cosmetics Manager.',
      });
    }
    if (c.bitsCost < 0 || !Number.isFinite(c.bitsCost)) {
      issues.push({
        id: `cos-cost-${c.id}`,
        severity: 'blocking',
        section: 'cosmetics',
        itemId: c.id,
        itemLabel: c.label || c.id,
        title: 'Negative Bits price',
        message: `Cosmetic "${c.label}" has an invalid Bits cost (${c.bitsCost}).`,
        fixHint: 'Set Boutique Bits Cost to 0 or a positive integer.',
      });
    }
    checkAssetRef(c.imageAssetId, 'cosmetics', c.id, c.label || c.id, 'cosmetic artwork');
    if (c.isCustom && !c.archived && !c.imageAssetId) {
      issues.push({
        id: `cos-noimg-${c.id}`,
        severity: 'warning',
        section: 'cosmetics',
        itemId: c.id,
        itemLabel: c.label || c.id,
        title: 'Custom cosmetic has no uploaded image',
        message: `"${c.label}" will use vector color swatches until custom artwork is uploaded.`,
        fixHint: 'Upload or pick an image in Cosmetics Manager for a bespoke preview.',
      });
    }
  }

  // 1b. Validate Playmats
  for (const pm of Object.values(draft.playmats ?? {})) {
    if (!pm.id || !sanitizeId(pm.id)) {
      issues.push({
        id: `pm-id-${pm.id}`,
        severity: 'blocking',
        section: 'playmats',
        itemId: pm.id || '(blank)',
        itemLabel: pm.name || '(unnamed)',
        title: 'Invalid playmat ID',
        message: 'Playmat entry has an empty or invalid identifier.',
        fixHint: 'Provide a valid alphanumeric playmat ID.',
      });
    }
    if (!pm.name?.trim()) {
      issues.push({
        id: `pm-name-${pm.id}`,
        severity: 'blocking',
        section: 'playmats',
        itemId: pm.id,
        itemLabel: pm.id,
        title: 'Playmat missing display name',
        message: `Playmat "${pm.id}" cannot be published without a visible name.`,
        fixHint: 'Enter a Playmat Name in Playmat Manager.',
      });
    }
    if (pm.bitsCost < 0 || !Number.isFinite(pm.bitsCost)) {
      issues.push({
        id: `pm-cost-${pm.id}`,
        severity: 'blocking',
        section: 'playmats',
        itemId: pm.id,
        itemLabel: pm.name || pm.id,
        title: 'Negative playmat Bits cost',
        message: `Playmat "${pm.name}" has an invalid Bits cost (${pm.bitsCost}).`,
        fixHint: 'Set Bits Cost to 0 or a positive integer.',
      });
    }
    if (pm.requiredQuestId && !knownQuestIds.has(pm.requiredQuestId)) {
      issues.push({
        id: `pm-quest-${pm.id}`,
        severity: 'blocking',
        section: 'playmats',
        itemId: pm.id,
        itemLabel: pm.name || pm.id,
        title: 'Playmat requires missing quest',
        message: `Playmat "${pm.name}" is gated on unknown quest "${pm.requiredQuestId}".`,
        fixHint: 'Select an existing quest or switch the unlock rule.',
      });
    }
    checkAssetRef(pm.imageAssetId, 'playmats', pm.id, pm.name || pm.id, 'playmat artwork');
    if (pm.isCustom && !pm.archived && !pm.imageAssetId && !pm.artworkUrl) {
      issues.push({
        id: `pm-noimg-${pm.id}`,
        severity: 'warning',
        section: 'playmats',
        itemId: pm.id,
        itemLabel: pm.name || pm.id,
        title: 'Custom playmat has no uploaded artwork',
        message: `"${pm.name}" will fall back to the default lavender playmat surface until artwork is uploaded.`,
        fixHint: 'Upload playmat artwork in Playmat Manager before publishing.',
      });
    }
  }

  // 2. Validate Banners & Backgrounds
  for (const b of Object.values(draft.banners)) {
    if (!b.label?.trim()) {
      issues.push({
        id: `ban-label-${b.id}`,
        severity: 'blocking',
        section: 'banners',
        itemId: b.id,
        itemLabel: b.id,
        title: 'Banner/Background missing name',
        message: `Banner "${b.id}" requires a display title before publishing.`,
        fixHint: 'Add a label in Banners & Backgrounds.',
      });
    }
    if (b.targetType === 'location_background' && b.locationId && !knownLocationIds.has(b.locationId)) {
      issues.push({
        id: `ban-loc-${b.id}`,
        severity: 'blocking',
        section: 'banners',
        itemId: b.id,
        itemLabel: b.label || b.id,
        title: 'Unknown location assignment',
        message: `Background "${b.label}" targets unknown location "${b.locationId}".`,
        fixHint: 'Choose a valid Equestria location.',
      });
    }
    checkAssetRef(b.imageAssetId, 'banners', b.id, b.label || b.id, 'banner/background');
    if (b.isCustom && !b.archived && !b.imageAssetId) {
      issues.push({
        id: `ban-noimg-${b.id}`,
        severity: 'warning',
        section: 'banners',
        itemId: b.id,
        itemLabel: b.label || b.id,
        title: 'Custom banner has no uploaded artwork',
        message: `"${b.label}" currently falls back to gradient styling without a custom image.`,
        fixHint: 'Attach an uploaded banner/background image in Banners & Backgrounds.',
      });
    }
  }

  // 3. Validate NPCs
  for (const npc of Object.values(draft.npcs)) {
    if (!npc.name?.trim()) {
      issues.push({
        id: `npc-name-${npc.id}`,
        severity: 'blocking',
        section: 'npcs',
        itemId: npc.id,
        itemLabel: npc.id,
        title: 'NPC missing name',
        message: `NPC "${npc.id}" cannot be published without a character name.`,
        fixHint: 'Fill in the NPC Name field.',
      });
    }
    if (npc.homeLocation && !knownLocationIds.has(npc.homeLocation)) {
      issues.push({
        id: `npc-loc-${npc.id}`,
        severity: 'blocking',
        section: 'npcs',
        itemId: npc.id,
        itemLabel: npc.name || npc.id,
        title: 'NPC assigned to unknown location',
        message: `NPC "${npc.name}" references non-existent location "${npc.homeLocation}".`,
        fixHint: 'Select a valid Equestria location in Characters & NPC Manager.',
      });
    }
    checkAssetRef(npc.portraitAssetId, 'npcs', npc.id, npc.name || npc.id, 'NPC portrait');
    for (const qid of npc.assignedQuestIds ?? []) {
      if (!knownQuestIds.has(qid)) {
        issues.push({
          id: `npc-q-${npc.id}-${qid}`,
          severity: 'blocking',
          section: 'npcs',
          itemId: npc.id,
          itemLabel: npc.name || npc.id,
          title: 'NPC links to missing quest',
          message: `NPC "${npc.name}" references unknown quest ID "${qid}".`,
          fixHint: 'Remove the broken quest link or create the missing quest.',
        });
      }
    }
    // Check dialogue tree broken nextNodeId
    const nodeIds = new Set(Object.keys(npc.dialogueTree ?? {}));
    for (const node of Object.values(npc.dialogueTree ?? {})) {
      for (const ch of node.choices ?? []) {
        if (ch.nextNodeId && !nodeIds.has(ch.nextNodeId)) {
          issues.push({
            id: `npc-dlg-${npc.id}-${node.id}-${ch.nextNodeId}`,
            severity: 'blocking',
            section: 'npcs',
            itemId: npc.id,
            itemLabel: npc.name || npc.id,
            title: 'Broken NPC dialogue branch',
            message: `Dialogue choice "${ch.text}" on "${npc.name}" points to missing node "${ch.nextNodeId}".`,
            fixHint: 'Create the target dialogue node or select an existing destination node.',
          });
        }
      }
    }
    if (!npc.archived && nodeIds.size === 0) {
      issues.push({
        id: `npc-nodlg-${npc.id}`,
        severity: 'warning',
        section: 'npcs',
        itemId: npc.id,
        itemLabel: npc.name || npc.id,
        title: 'NPC has no dialogue nodes',
        message: `"${npc.name}" has an empty dialogue tree and will only display their default greeting.`,
        fixHint: 'Add at least a "root" dialogue node in Characters & NPC Manager.',
      });
    }
  }

  // 4. Validate Quests & Detect Circular Prerequisites
  const mergedQuestDeps = new Map<string, string[]>();
  for (const baseQ of QUESTS) {
    mergedQuestDeps.set(baseQ.id, baseQ.unlockRequirements?.requiredQuestIds ?? []);
  }
  for (const q of Object.values(draft.quests)) {
    mergedQuestDeps.set(q.id, q.prerequisites?.requiredQuestIds ?? []);
    if (!q.title?.trim()) {
      issues.push({
        id: `q-title-${q.id}`,
        severity: 'blocking',
        section: 'quests',
        itemId: q.id,
        itemLabel: q.id,
        title: 'Quest missing title',
        message: `Quest "${q.id}" cannot be published without a title.`,
        fixHint: 'Enter a clear Quest Name in Quest & Side Quest Manager.',
      });
    }
    if (!q.archived && (!Array.isArray(q.objectives) || q.objectives.length === 0)) {
      issues.push({
        id: `q-noobj-${q.id}`,
        severity: 'blocking',
        section: 'quests',
        itemId: q.id,
        itemLabel: q.title || q.id,
        title: 'Quest has no objectives',
        message: `Active quest "${q.title || q.id}" has 0 objectives and cannot be completed by players.`,
        fixHint: 'Add at least one completion objective.',
      });
    }
    if (q.giverNpcId && !knownNpcIds.has(q.giverNpcId)) {
      issues.push({
        id: `q-npc-${q.id}`,
        severity: 'blocking',
        section: 'quests',
        itemId: q.id,
        itemLabel: q.title || q.id,
        title: 'Quest references missing NPC',
        message: `Quest "${q.title}" assigns giver NPC "${q.giverNpcId}", which does not exist.`,
        fixHint: 'Assign an existing NPC in Quest & Side Quest Manager.',
      });
    }
    if (q.locationId && !knownLocationIds.has(q.locationId)) {
      issues.push({
        id: `q-loc-${q.id}`,
        severity: 'blocking',
        section: 'quests',
        itemId: q.id,
        itemLabel: q.title || q.id,
        title: 'Quest references unknown location',
        message: `Quest "${q.title}" references unknown location "${q.locationId}".`,
        fixHint: 'Choose a valid location or leave location optional.',
      });
    }
    for (const reqId of q.prerequisites?.requiredQuestIds ?? []) {
      if (!knownQuestIds.has(reqId)) {
        issues.push({
          id: `q-prereq-${q.id}-${reqId}`,
          severity: 'blocking',
          section: 'quests',
          itemId: q.id,
          itemLabel: q.title || q.id,
          title: 'Missing prerequisite quest',
          message: `Quest "${q.title}" requires unknown quest "${reqId}".`,
          fixHint: 'Remove the broken prerequisite or create the required quest.',
        });
      }
    }
    checkAssetRef(q.artworkAssetId, 'quests', q.id, q.title || q.id, 'quest artwork');
    if (!q.archived && (q.rewards?.bits ?? 0) === 0 && (q.rewards?.xp ?? 0) === 0 && (q.rewards?.packs ?? 0) === 0) {
      issues.push({
        id: `q-noreward-${q.id}`,
        severity: 'warning',
        section: 'quests',
        itemId: q.id,
        itemLabel: q.title || q.id,
        title: 'Quest awards 0 Bits, XP, and Packs',
        message: `Quest "${q.title}" has no currency or pack rewards configured.`,
        fixHint: 'Assign Bits, XP, Packs, or a Cosmetic unlock reward.',
      });
    }
  }

  // Circular prerequisite check across all quests
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const checkCycle = (qid: string) => {
    if (visited.has(qid)) return;
    if (visiting.has(qid)) {
      const qObj = draft.quests[qid];
      issues.push({
        id: `q-cycle-${qid}`,
        severity: 'blocking',
        section: 'quests',
        itemId: qid,
        itemLabel: qObj?.title || qid,
        title: 'Circular quest prerequisite loop',
        message: `Quest "${qObj?.title || qid}" forms a circular prerequisite loop that players can never unlock.`,
        fixHint: 'Remove one prerequisite edge in the quest chain.',
      });
      return;
    }
    visiting.add(qid);
    for (const dep of mergedQuestDeps.get(qid) ?? []) {
      if (mergedQuestDeps.has(dep)) checkCycle(dep);
    }
    visiting.delete(qid);
    visited.add(qid);
  };
  for (const qid of Object.keys(draft.quests)) {
    checkCycle(qid);
  }

  // 5. Validate Story Chapters & Arcs
  for (const ch of Object.values(draft.storyChapters)) {
    const chKey = String(ch.number);
    if (!ch.title?.trim()) {
      issues.push({
        id: `ch-title-${chKey}`,
        severity: 'blocking',
        section: 'storyline',
        itemId: chKey,
        itemLabel: `Chapter ${ch.number}`,
        title: 'Story chapter missing title',
        message: `Chapter ${ch.number} requires a title before publishing.`,
        fixHint: 'Enter a chapter title in Storyline Editor.',
      });
    }
    if (ch.bossNpcId && !knownNpcIds.has(ch.bossNpcId)) {
      issues.push({
        id: `ch-boss-${chKey}`,
        severity: 'blocking',
        section: 'storyline',
        itemId: chKey,
        itemLabel: ch.title || `Chapter ${ch.number}`,
        title: 'Story chapter references missing boss NPC',
        message: `Chapter "${ch.title}" references unknown boss NPC "${ch.bossNpcId}".`,
        fixHint: 'Select a valid NPC as the chapter boss.',
      });
    }
    for (const qid of ch.questIds ?? []) {
      if (!knownQuestIds.has(qid)) {
        issues.push({
          id: `ch-q-${chKey}-${qid}`,
          severity: 'blocking',
          section: 'storyline',
          itemId: chKey,
          itemLabel: ch.title || `Chapter ${ch.number}`,
          title: 'Story chapter links missing main mission',
          message: `Chapter "${ch.title}" includes non-existent mission "${qid}".`,
          fixHint: 'Remove the missing mission ID or create the quest first.',
        });
      }
    }
    checkAssetRef(ch.illustrationAssetId, 'storyline', chKey, ch.title || `Chapter ${ch.number}`, 'story illustration');
    if (!ch.archived && (ch.questIds?.length ?? 0) === 0) {
      issues.push({
        id: `ch-empty-${chKey}`,
        severity: 'warning',
        section: 'storyline',
        itemId: chKey,
        itemLabel: ch.title || `Chapter ${ch.number}`,
        title: 'Story chapter has no main missions assigned',
        message: `Chapter "${ch.title}" has 0 main quests linked.`,
        fixHint: 'Link at least one main mission in Storyline Editor.',
      });
    }
  }

  for (const arc of Object.values(draft.storyArcs)) {
    for (const chNum of arc.chapterNumbers ?? []) {
      if (!knownChapterNumbers.has(chNum)) {
        issues.push({
          id: `arc-ch-${arc.id}-${chNum}`,
          severity: 'blocking',
          section: 'storyline',
          itemId: arc.id,
          itemLabel: arc.title || arc.id,
          title: 'Story arc references missing chapter',
          message: `Story Arc "${arc.title}" includes Chapter ${chNum}, which does not exist.`,
          fixHint: 'Remove the missing chapter number from this arc.',
        });
      }
    }
  }

  // 6. Validate Unlockables
  for (const u of Object.values(draft.unlockables)) {
    if (!u.label?.trim()) {
      issues.push({
        id: `unl-label-${u.id}`,
        severity: 'blocking',
        section: 'unlockables',
        itemId: u.id,
        itemLabel: u.id,
        title: 'Unlockable missing label',
        message: `Unlockable "${u.id}" must have a display name.`,
        fixHint: 'Enter a name in Unlockables Manager.',
      });
    }
    if (u.requiredQuestId && !knownQuestIds.has(u.requiredQuestId)) {
      issues.push({
        id: `unl-q-${u.id}`,
        severity: 'blocking',
        section: 'unlockables',
        itemId: u.id,
        itemLabel: u.label || u.id,
        title: 'Unlockable requires missing quest',
        message: `Unlockable "${u.label}" is gated on non-existent quest "${u.requiredQuestId}".`,
        fixHint: 'Select a valid prerequisite quest.',
      });
    }
    checkAssetRef(u.previewAssetId, 'unlockables', u.id, u.label || u.id, 'unlockable preview');
  }

  // 7. Non-blocking warning for unused draft assets
  for (const a of Object.values(assets)) {
    if (a.status === 'draft' && !referencedAssetIds.has(a.id) && !a.assignedTargetId) {
      issues.push({
        id: `asset-unused-${a.id}`,
        severity: 'warning',
        section: 'assets',
        itemId: a.id,
        itemLabel: a.name,
        title: 'Unassigned draft image',
        message: `Image "${a.name}" is uploaded as a draft and not yet assigned to any cosmetic, banner, NPC, quest, or chapter.`,
        fixHint: 'Assign it in Asset Manager or link it from an editor.',
      });
    }
  }

  const blockingCount = issues.filter((i) => i.severity === 'blocking').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: blockingCount === 0,
    blockingCount,
    warningCount,
    issues,
    checkedAt: Date.now(),
  };
}

// ============================================================================
// DIFF SUMMARY (ADDED / CHANGED / ARCHIVED / REMOVED)
// ============================================================================

function normalizeForDiff<T extends Record<string, unknown>>(obj: T): string {
  const clone: Record<string, unknown> = { ...obj };
  delete clone.updatedAt;
  return JSON.stringify(clone);
}

export function computeCmsPublishDiff(
  draftInput?: CmsDraftBundle,
  publishedInput?: CmsPublishedBundle,
  assetsInput?: Record<string, CmsAssetRecord>
): CmsPublishDiffSummary {
  const draft = draftInput ?? getCmsDraftBundle();
  const pub = publishedInput ?? getPublishedCmsBundle();
  const assets = assetsInput ?? loadCmsAssetsIndex();
  const items: CmsPublishDiffItem[] = [];

  const diffRecordMap = <T extends { archived?: boolean }>(
    section: CmsPublishDiffItem['section'],
    draftMap: Record<string, T>,
    pubMap: Record<string, T>,
    getLabel: (item: T, id: string) => string
  ) => {
    const allKeys = new Set([...Object.keys(pubMap), ...Object.keys(draftMap)]);
    for (const key of allKeys) {
      const d = draftMap[key];
      const p = pubMap[key];
      if (d && !p) {
        items.push({
          section,
          changeType: d.archived ? 'archived' : 'added',
          itemId: key,
          label: getLabel(d, key),
          detail: d.archived ? 'Added as archived' : 'New or newly customized entry',
        });
      } else if (!d && p) {
        items.push({
          section,
          changeType: 'removed',
          itemId: key,
          label: getLabel(p, key),
          detail: 'Removed override/custom entry from draft',
        });
      } else if (d && p) {
        if (normalizeForDiff(d as unknown as Record<string, unknown>) !== normalizeForDiff(p as unknown as Record<string, unknown>)) {
          if (d.archived && !p.archived) {
            items.push({
              section,
              changeType: 'archived',
              itemId: key,
              label: getLabel(d, key),
              detail: 'Archived (existing player ownership preserved)',
            });
          } else {
            items.push({
              section,
              changeType: 'changed',
              itemId: key,
              label: getLabel(d, key),
              detail: 'Updated fields/settings',
            });
          }
        }
      }
    }
  };

  diffRecordMap(
    'card_artwork',
    draft.cardArtworks ?? {},
    pub.cardArtworks ?? {},
    (a, id) => `${a.cardNumber} · ${a.fileName || id}`
  );
  diffRecordMap('cosmetics', draft.cosmetics, pub.cosmetics, (c, id) => c.label || id);
  diffRecordMap('playmats', draft.playmats ?? {}, pub.playmats ?? {}, (p, id) => p.name || id);
  diffRecordMap('banners', draft.banners, pub.banners, (b, id) => b.label || id);
  diffRecordMap('world_map', draft.worldRegions ?? {}, pub.worldRegions ?? {}, (r, id) => `Region: ${r.name || id}`);
  diffRecordMap('world_map', draft.worldLocations ?? {}, pub.worldLocations ?? {}, (l, id) => `Location: ${l.name || id}`);
  diffRecordMap('storyline', draft.storyArcs, pub.storyArcs, (a, id) => `Arc: ${a.title || id}`);
  diffRecordMap('storyline', draft.storyChapters, pub.storyChapters, (c, id) => `Ch.${c.number}: ${c.title || id}`);
  diffRecordMap('quests', draft.quests, pub.quests, (q, id) => q.title || id);
  diffRecordMap('npcs', draft.npcs, pub.npcs, (n, id) => n.name || id);
  diffRecordMap('unlockables', draft.unlockables, pub.unlockables, (u, id) => u.label || id);

  // Asset changes (draft uploads, replaced binaries, or newly archived — skip card_artwork assets already tracked above)
  for (const a of Object.values(assets)) {
    if (a.category === 'card_artwork') continue;
    const pubA = pub.assets[a.id];
    if (!pubA && a.status === 'draft') {
      items.push({
        section: 'assets',
        changeType: 'added',
        itemId: a.id,
        label: a.name,
        detail: `New ${a.category} image (${Math.round(a.byteSize / 1024)} KB)`,
      });
    } else if (pubA) {
      if (a.status === 'archived' && pubA.status !== 'archived') {
        items.push({
          section: 'assets',
          changeType: 'archived',
          itemId: a.id,
          label: a.name,
          detail: 'Archived image asset',
        });
      } else if (a.sha256 !== pubA.sha256 || a.name !== pubA.name || a.category !== pubA.category) {
        items.push({
          section: 'assets',
          changeType: 'changed',
          itemId: a.id,
          label: a.name,
          detail: a.sha256 !== pubA.sha256 ? 'Replaced artwork image' : 'Updated asset metadata',
        });
      }
    }
  }

  const addedCount = items.filter((i) => i.changeType === 'added').length;
  const changedCount = items.filter((i) => i.changeType === 'changed').length;
  const archivedCount = items.filter((i) => i.changeType === 'archived').length;
  const removedCount = items.filter((i) => i.changeType === 'removed').length;

  return {
    hasChanges: items.length > 0,
    addedCount,
    changedCount,
    archivedCount,
    removedCount,
    items,
  };
}

// ============================================================================
// ATOMIC GLOBAL PUBLISHING ("IMPORT TO GAME") & SAFE ROLLBACK
// ============================================================================

export function publishCmsDraftToGame(
  actor: string,
  releaseNotes = ''
):
  | {
      ok: true;
      published: CmsPublishedBundle;
      versionRecord: CmsPublishVersionRecord;
      diff: CmsPublishDiffSummary;
    }
  | {
      ok: false;
      status: number;
      error: string;
      validation?: CmsValidationReport;
    } {
  const draft = getCmsDraftBundle();
  const currentPublished = getPublishedCmsBundle();
  const assetsIndex = loadCmsAssetsIndex();

  const validation = validateCmsDraft(draft, assetsIndex);
  if (!validation.valid) {
    return {
      ok: false,
      status: 400,
      error: `Cannot publish: ${validation.blockingCount} blocking validation error(s) must be fixed first.`,
      validation,
    };
  }

  const diff = computeCmsPublishDiff(draft, currentPublished, assetsIndex);
  const nextVersion = currentPublished.version + 1;
  const now = Date.now();
  const cleanNotes =
    sanitizeText(releaseNotes, 240) ||
    `Published v${nextVersion}: +${diff.addedCount} added, ${diff.changedCount} changed, ${diff.archivedCount} archived`;

  // Collect all asset IDs actively referenced by draft card artworks so even previously archived assets
  // that were re-assigned in draft are properly promoted to 'published'.
  const referencedCardAssetIds = new Set<string>();
  for (const art of Object.values(draft.cardArtworks ?? {})) {
    if (art?.assetId) referencedCardAssetIds.add(art.assetId);
  }

  // Promote all active draft assets (and any re-assigned card assets) to published while keeping previously published/archived assets intact
  const publishedAssetsSnapshot: Record<string, CmsAssetRecord> = {
    ...currentPublished.assets,
  };
  for (const [assetId, rec] of Object.entries(assetsIndex)) {
    if (rec.status === 'draft' || referencedCardAssetIds.has(assetId)) {
      const promoted: CmsAssetRecord = {
        ...rec,
        status: 'published',
        updatedAt: rec.status === 'published' ? rec.updatedAt : now,
        updatedBy: rec.status === 'published' ? rec.updatedBy : actor,
      };
      assetsIndex[assetId] = promoted;
      publishedAssetsSnapshot[assetId] = promoted;
    } else {
      publishedAssetsSnapshot[assetId] = { ...rec };
    }
  }
  saveCmsAssetsIndex(assetsIndex);

  // Promote all draft card artworks to published with live hash-verified, version-stamped cache-busting public URLs
  const publishedCardArtworks: Record<string, CmsCardArtworkEntry> = {};
  for (const [cardId, art] of Object.entries(draft.cardArtworks ?? {})) {
    const liveAsset = publishedAssetsSnapshot[art.assetId] ?? assetsIndex[art.assetId];
    const effectiveHash = liveAsset?.sha256 || art.contentHash || '';
    const prevPub = (currentPublished.cardArtworks ?? {})[cardId];
    const isUnchangedPublished =
      Boolean(
        prevPub &&
          prevPub.assetId === art.assetId &&
          prevPub.contentHash === effectiveHash &&
          prevPub.status === 'published' &&
          prevPub.publicUrl?.includes('?v=')
      );
    const stampedVersion = isUnchangedPublished ? prevPub!.publishedVersion ?? nextVersion : nextVersion;
    const shortHash = effectiveHash.slice(0, 8) || String(now);
    const cacheBustedPublicUrl = `/api/content/assets/${encodeURIComponent(art.assetId)}?v=${stampedVersion}-${shortHash}`;
    publishedCardArtworks[cardId] = {
      ...art,
      contentHash: effectiveHash,
      byteSize: liveAsset?.byteSize ?? art.byteSize,
      mimeType: liveAsset?.mimeType ?? art.mimeType,
      width: liveAsset?.width ?? art.width,
      height: liveAsset?.height ?? art.height,
      status: 'published',
      publishedVersion: stampedVersion,
      publicUrl: cacheBustedPublicUrl,
      updatedAt: isUnchangedPublished ? prevPub!.updatedAt : now,
      updatedBy: isUnchangedPublished ? prevPub!.updatedBy : actor,
    };
  }

  const published: CmsPublishedBundle = {
    version: nextVersion,
    publishedAt: now,
    publishedBy: actor,
    releaseNotes: cleanNotes,
    assets: publishedAssetsSnapshot,
    cardArtworks: publishedCardArtworks,
    cosmetics: structuredClone(draft.cosmetics),
    playmats: structuredClone(draft.playmats ?? {}),
    banners: structuredClone(draft.banners),
    worldRegions: structuredClone(draft.worldRegions ?? {}),
    worldLocations: structuredClone(draft.worldLocations ?? {}),
    storyArcs: structuredClone(draft.storyArcs),
    storyChapters: structuredClone(draft.storyChapters),
    quests: structuredClone(draft.quests),
    npcs: structuredClone(draft.npcs),
    unlockables: structuredClone(draft.unlockables),
  };

  const payloadJson = JSON.stringify(published, null, 2);
  const sha256 = crypto.createHash('sha256').update(payloadJson).digest('hex');

  // 1. Write immutable version snapshot first
  const versionFilePath = safeResolveInDir(getVersionsDir(), `v${nextVersion}.json`);
  writeFileAtomic(versionFilePath, payloadJson);

  // 2. Atomically publish live bundle
  writeFileAtomic(getPublishedPath(), payloadJson);

  // 2b. Mirror ONLY published card artwork & public manifest to public/assets/published-cards/
  // so shared preview / share-link builds receive published scans cleanly without exposing drafts.
  syncPublishedCardArtworkMirror(published);

  // 3. Update draft basePublishedVersion and promoted cardArtworks status
  saveCmsDraftBundle({
    ...draft,
    cardArtworks: structuredClone(publishedCardArtworks),
    basePublishedVersion: nextVersion,
    updatedAt: now,
    updatedBy: actor,
  });

  // 4. Record in version history index
  const versionRecord: CmsPublishVersionRecord = {
    version: nextVersion,
    publishedAt: now,
    publishedBy: actor,
    releaseNotes: cleanNotes,
    assetCount: Object.keys(publishedAssetsSnapshot).length,
    sha256,
    diffSummary: {
      addedCount: diff.addedCount,
      changedCount: diff.changedCount,
      archivedCount: diff.archivedCount,
      removedCount: diff.removedCount,
    },
  };
  const versions = listCmsPublishVersions();
  const nextVersions = [versionRecord, ...versions].slice(0, MAX_VERSIONS_KEPT);
  writeFileAtomic(getVersionsIndexPath(), JSON.stringify(nextVersions, null, 2));

  appendDevAuditLog({
    actor,
    action: 'cms_import_to_game_publish',
    category: 'content',
    safetyLevel: 'live-change',
    targetId: `v${nextVersion}`,
    summary: `IMPORT TO GAME v${nextVersion}: ${cleanNotes}`,
    success: true,
  });

  return { ok: true, published, versionRecord, diff };
}

export function rollbackCmsToVersion(
  targetVersion: number,
  actor: string
):
  | { ok: true; published: CmsPublishedBundle; versionRecord: CmsPublishVersionRecord }
  | { ok: false; status: number; error: string } {
  const verNum = Math.floor(Number(targetVersion));
  if (!Number.isFinite(verNum) || verNum < 1) {
    return { ok: false, status: 400, error: 'Invalid target version number.' };
  }

  const versions = listCmsPublishVersions();
  const targetMeta = versions.find((v) => v.version === verNum);
  const versionFilePath = safeResolveInDir(getVersionsDir(), `v${verNum}.json`);
  if (!targetMeta || !fs.existsSync(versionFilePath)) {
    return { ok: false, status: 404, error: `Published version v${verNum} snapshot not found.` };
  }

  const rawJson = fs.readFileSync(versionFilePath, 'utf8');
  const computedHash = crypto.createHash('sha256').update(rawJson).digest('hex');
  if (computedHash !== targetMeta.sha256) {
    return { ok: false, status: 409, error: `Version v${verNum} integrity check failed (SHA-256 mismatch).` };
  }

  const targetSnapshot = JSON.parse(rawJson) as CmsPublishedBundle;
  const currentPublished = getPublishedCmsBundle();
  const nextVersion = currentPublished.version + 1;
  const now = Date.now();
  const releaseNotes = `Rollback to published version v${verNum}`;

  // Merge assets so existing published/archived asset binaries remain safely addressable
  const mergedAssets: Record<string, CmsAssetRecord> = {
    ...currentPublished.assets,
    ...(targetSnapshot.assets ?? {}),
  };

  const restoredPublished: CmsPublishedBundle = {
    version: nextVersion,
    publishedAt: now,
    publishedBy: actor,
    releaseNotes,
    rollbackFromVersion: verNum,
    assets: mergedAssets,
    cardArtworks: structuredClone(targetSnapshot.cardArtworks ?? {}),
    cosmetics: structuredClone(targetSnapshot.cosmetics ?? {}),
    playmats: structuredClone(targetSnapshot.playmats ?? {}),
    banners: structuredClone(targetSnapshot.banners ?? {}),
    worldRegions: structuredClone(targetSnapshot.worldRegions ?? {}),
    worldLocations: structuredClone(targetSnapshot.worldLocations ?? {}),
    storyArcs: structuredClone(targetSnapshot.storyArcs ?? {}),
    storyChapters: structuredClone(targetSnapshot.storyChapters ?? {}),
    quests: structuredClone(targetSnapshot.quests ?? {}),
    npcs: structuredClone(targetSnapshot.npcs ?? {}),
    unlockables: structuredClone(targetSnapshot.unlockables ?? {}),
  };

  const nextJson = JSON.stringify(restoredPublished, null, 2);
  const sha256 = crypto.createHash('sha256').update(nextJson).digest('hex');

  writeFileAtomic(safeResolveInDir(getVersionsDir(), `v${nextVersion}.json`), nextJson);
  writeFileAtomic(getPublishedPath(), nextJson);
  syncPublishedCardArtworkMirror(restoredPublished);

  // Sync draft workspace to rolled-back content so developer sees exact live state
  saveCmsDraftBundle({
    basePublishedVersion: nextVersion,
    updatedAt: now,
    updatedBy: actor,
    cardArtworks: structuredClone(restoredPublished.cardArtworks ?? {}),
    cosmetics: structuredClone(restoredPublished.cosmetics),
    playmats: structuredClone(restoredPublished.playmats ?? {}),
    banners: structuredClone(restoredPublished.banners),
    worldRegions: structuredClone(restoredPublished.worldRegions ?? {}),
    worldLocations: structuredClone(restoredPublished.worldLocations ?? {}),
    storyArcs: structuredClone(restoredPublished.storyArcs),
    storyChapters: structuredClone(restoredPublished.storyChapters),
    quests: structuredClone(restoredPublished.quests),
    npcs: structuredClone(restoredPublished.npcs),
    unlockables: structuredClone(restoredPublished.unlockables),
  });

  const versionRecord: CmsPublishVersionRecord = {
    version: nextVersion,
    publishedAt: now,
    publishedBy: actor,
    releaseNotes,
    rollbackFromVersion: verNum,
    assetCount: Object.keys(mergedAssets).length,
    sha256,
    diffSummary: {
      addedCount: 0,
      changedCount: 1,
      archivedCount: 0,
      removedCount: 0,
    },
  };
  const nextVersions = [versionRecord, ...versions].slice(0, MAX_VERSIONS_KEPT);
  writeFileAtomic(getVersionsIndexPath(), JSON.stringify(nextVersions, null, 2));

  appendDevAuditLog({
    actor,
    action: 'cms_version_rollback',
    category: 'backup',
    safetyLevel: 'live-change',
    targetId: `v${verNum}->v${nextVersion}`,
    summary: `Rolled back live published content to snapshot v${verNum} (published globally as v${nextVersion}; player saves untouched).`,
    success: true,
  });

  return { ok: true, published: restoredPublished, versionRecord };
}

export function getCmsDeveloperState(): CmsDeveloperStateResponse {
  const draft = getCmsDraftBundle();
  const pub = getPublishedCmsBundle();
  const assetsMap = loadCmsAssetsIndex();
  const assets = Object.values(assetsMap).sort((a, b) => b.updatedAt - a.updatedAt);
  const validation = validateCmsDraft(draft, assetsMap);
  const diff = computeCmsPublishDiff(draft, pub, assetsMap);
  const versions = listCmsPublishVersions();

  return {
    draft,
    publishedMeta: {
      version: pub.version,
      publishedAt: pub.publishedAt,
      publishedBy: pub.publishedBy,
      releaseNotes: pub.releaseNotes,
      rollbackFromVersion: pub.rollbackFromVersion,
    },
    assets,
    validation,
    diff,
    versions,
  };
}
