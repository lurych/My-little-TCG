import type {
  BulkImportHistoryEntry,
  BulkImportSessionRecord,
  BulkQueueJobRecord,
} from '../types/artworkImporter.ts';
import type { CardImageOverride } from '../types/card.ts';

export const CUSTOM_IMAGES_STORAGE_KEY = 'legends_of_equestria_card_images_v1';
export const ARTWORK_IDB_NAME = 'legends_of_equestria_artwork_db_v1';
export const ARTWORK_IDB_VERSION = 2;
export const ARTWORK_STORE_NAME = 'artworks';
export const BATCH_REPORT_STORE_NAME = 'import_batches';
export const IMPORT_SESSIONS_STORE_NAME = 'import_sessions';
export const IMPORT_JOBS_STORE_NAME = 'import_jobs';

export interface StoredArtworkRecord {
  key: string; // Prefer unique card.id (e.g. `SD01::SD01-RR06`), or legacy cardNumber
  cardId: string;
  cardNumber: string;
  setCode?: string;
  blob: Blob;
  thumbBlob?: Blob;
  originalBlob?: Blob;
  mimeType: string;
  byteSize: number;
  optimizedByteSize?: number;
  originalByteSize?: number;
  contentHash: string;
  fileName: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  orientation?: 'portrait' | 'landscape';
  matchMethod?: CardImageOverride['matchMethod'];
  matchConfidence?: CardImageOverride['matchConfidence'];
  verified: boolean;
  updatedAt: number;
}

export interface CompactArtworkIndexEntry {
  cardId?: string;
  cardNumber: string;
  setCode?: string;
  fileName: string;
  verified: boolean;
  updatedAt: number;
  contentHash?: string;
  byteSize?: number;
  optimizedByteSize?: number;
  originalByteSize?: number;
  mimeType?: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  orientation?: 'portrait' | 'landscape';
  hasOriginalStored?: boolean;
  matchMethod?: CardImageOverride['matchMethod'];
  matchConfidence?: CardImageOverride['matchConfidence'];
  source: 'indexeddb_blob' | 'local_override';
}

// Keep Object URLs cached per key so React re-renders never flicker or leak Blob URLs
const activeObjectUrls = new Map<string, { url: string; updatedAt: number; hash?: string }>();
const activeThumbObjectUrls = new Map<string, { url: string; updatedAt: number; hash?: string }>();

function hasIndexedDb(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
  } catch {
    return false;
  }
}

function openArtworkDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = window.indexedDB.open(ARTWORK_IDB_NAME, ARTWORK_IDB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Failed to open artwork IndexedDB.'));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ARTWORK_STORE_NAME)) {
        const store = db.createObjectStore(ARTWORK_STORE_NAME, { keyPath: 'key' });
        store.createIndex('cardId', 'cardId', { unique: false });
        store.createIndex('cardNumber', 'cardNumber', { unique: false });
        store.createIndex('contentHash', 'contentHash', { unique: false });
      }
      if (!db.objectStoreNames.contains(BATCH_REPORT_STORE_NAME)) {
        db.createObjectStore(BATCH_REPORT_STORE_NAME, { keyPath: 'batchId' });
      }
      if (!db.objectStoreNames.contains(IMPORT_SESSIONS_STORE_NAME)) {
        db.createObjectStore(IMPORT_SESSIONS_STORE_NAME, { keyPath: 'sessionId' });
      }
      if (!db.objectStoreNames.contains(IMPORT_JOBS_STORE_NAME)) {
        const jobStore = db.createObjectStore(IMPORT_JOBS_STORE_NAME, { keyPath: 'jobId' });
        jobStore.createIndex('sessionId', 'sessionId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open artwork IndexedDB.'));
  });
}

export async function computeBlobSha256(blobOrBuffer: Blob | ArrayBuffer | Uint8Array): Promise<string> {
  let bytes: Uint8Array;
  if (blobOrBuffer instanceof Uint8Array) {
    bytes = blobOrBuffer;
  } else if (blobOrBuffer instanceof ArrayBuffer) {
    bytes = new Uint8Array(blobOrBuffer);
  } else {
    const ab = await blobOrBuffer.arrayBuffer();
    bytes = new Uint8Array(ab);
  }

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    try {
      const digestInput = new Uint8Array(bytes.byteLength);
      digestInput.set(bytes);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', digestInput);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }

  // Deterministic FNV-1a 64-bit style fallback for restricted insecure contexts
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const body = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);?/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  if (header.includes(';base64')) {
    const binary = atob(body);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

function getOrCreateCachedUrl(
  cache: Map<string, { url: string; updatedAt: number; hash?: string }>,
  key: string,
  blob: Blob,
  updatedAt: number,
  hash?: string
): string {
  const existing = cache.get(key);
  if (existing && existing.updatedAt === updatedAt && existing.hash === hash) {
    return existing.url;
  }
  if (existing && existing.url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(existing.url);
    } catch {
      // ignore
    }
  }
  const url = URL.createObjectURL(blob);
  cache.set(key, { url, updatedAt, hash });
  return url;
}

function revokeObjectUrlIfPresent(key: string): void {
  for (const cache of [activeObjectUrls, activeThumbObjectUrls]) {
    const existing = cache.get(key);
    if (existing && existing.url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(existing.url);
      } catch {
        // ignore
      }
    }
    cache.delete(key);
  }
}

function writeCompactLocalStorageIndex(images: Record<string, CardImageOverride>): void {
  if (typeof window === 'undefined') return;
  try {
    if (!window.localStorage) return;
    const compact: Record<string, CompactArtworkIndexEntry> = {};
    for (const [k, v] of Object.entries(images)) {
      compact[k] = {
        cardId: v.cardId,
        cardNumber: v.cardNumber,
        setCode: v.setCode,
        fileName: v.fileName,
        verified: v.verified,
        updatedAt: v.updatedAt,
        contentHash: v.contentHash,
        byteSize: v.byteSize,
        optimizedByteSize: v.optimizedByteSize,
        originalByteSize: v.originalByteSize,
        mimeType: v.mimeType,
        width: v.width,
        height: v.height,
        originalWidth: v.originalWidth,
        originalHeight: v.originalHeight,
        orientation: v.orientation,
        hasOriginalStored: v.hasOriginalStored,
        matchMethod: v.matchMethod,
        matchConfidence: v.matchConfidence,
        source: v.source === 'indexeddb_blob' ? 'indexeddb_blob' : 'local_override',
      };
    }
    window.localStorage.setItem(CUSTOM_IMAGES_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // localStorage index is strictly best-effort; IndexedDB holds authoritative Blobs
  }
}

async function blobToObjectOrDataUrl(
  cache: Map<string, { url: string; updatedAt: number; hash?: string }>,
  key: string,
  blob: Blob,
  updatedAt: number,
  hash?: string
): Promise<string> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return getOrCreateCachedUrl(cache, key, blob, updatedAt, hash);
  }
  return new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsDataURL(blob);
  });
}

export async function putCardArtworkBlob(
  key: string,
  blob: Blob,
  meta: Omit<StoredArtworkRecord, 'key' | 'blob' | 'byteSize' | 'mimeType' | 'contentHash'> & {
    contentHash?: string;
    mimeType?: string;
    thumbBlob?: Blob;
    originalBlob?: Blob;
  }
): Promise<CardImageOverride> {
  const contentHash = meta.contentHash || (await computeBlobSha256(meta.originalBlob ?? blob));
  const mimeType = meta.mimeType || blob.type || 'image/jpeg';
  const record: StoredArtworkRecord = {
    key,
    cardId: meta.cardId,
    cardNumber: meta.cardNumber,
    setCode: meta.setCode,
    blob,
    thumbBlob: meta.thumbBlob,
    originalBlob: meta.originalBlob,
    mimeType,
    byteSize: blob.size,
    optimizedByteSize: meta.optimizedByteSize ?? blob.size,
    originalByteSize: meta.originalByteSize ?? meta.originalBlob?.size ?? blob.size,
    contentHash,
    fileName: meta.fileName,
    width: meta.width,
    height: meta.height,
    originalWidth: meta.originalWidth ?? meta.width,
    originalHeight: meta.originalHeight ?? meta.height,
    orientation: meta.orientation,
    matchMethod: meta.matchMethod,
    matchConfidence: meta.matchConfidence,
    verified: meta.verified,
    updatedAt: meta.updatedAt,
  };

  if (hasIndexedDb()) {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ARTWORK_STORE_NAME, 'readwrite');
        tx.objectStore(ARTWORK_STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed saving artwork blob to IndexedDB.'));
      });
    } finally {
      db.close();
    }
  }

  const dataUrl = await blobToObjectOrDataUrl(
    activeObjectUrls,
    key,
    blob,
    record.updatedAt,
    contentHash
  );
  const thumbDataUrl = meta.thumbBlob
    ? await blobToObjectOrDataUrl(
        activeThumbObjectUrls,
        key,
        meta.thumbBlob,
        record.updatedAt,
        contentHash
      )
    : undefined;

  return {
    cardId: record.cardId,
    cardNumber: record.cardNumber,
    setCode: record.setCode,
    dataUrl,
    thumbDataUrl,
    fileName: record.fileName,
    verified: record.verified,
    updatedAt: record.updatedAt,
    contentHash: record.contentHash,
    byteSize: record.byteSize,
    optimizedByteSize: record.optimizedByteSize,
    originalByteSize: record.originalByteSize,
    mimeType: record.mimeType,
    width: record.width,
    height: record.height,
    originalWidth: record.originalWidth,
    originalHeight: record.originalHeight,
    orientation: record.orientation,
    hasOriginalStored: Boolean(record.originalBlob),
    matchMethod: record.matchMethod,
    matchConfidence: record.matchConfidence,
    source: 'indexeddb_blob',
  };
}

export async function deleteCardArtworkFromStorage(key: string): Promise<void> {
  revokeObjectUrlIfPresent(key);
  if (!hasIndexedDb()) return;
  try {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(ARTWORK_STORE_NAME, 'readwrite');
        tx.objectStore(ARTWORK_STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed deleting artwork from IndexedDB.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export async function getCardArtworkRawRecord(key: string): Promise<StoredArtworkRecord | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openArtworkDb();
    try {
      return await new Promise<StoredArtworkRecord | null>((resolve) => {
        const tx = db.transaction(ARTWORK_STORE_NAME, 'readonly');
        const req = tx.objectStore(ARTWORK_STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as StoredArtworkRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function loadPersistentCardArtwork(): Promise<{
  images: Record<string, CardImageOverride>;
  migratedLegacyCount: number;
}> {
  const result: Record<string, CardImageOverride> = {};
  let migratedLegacyCount = 0;

  if (hasIndexedDb()) {
    try {
      const db = await openArtworkDb();
      const storedRows = await new Promise<StoredArtworkRecord[]>((resolve, reject) => {
        const tx = db.transaction(ARTWORK_STORE_NAME, 'readonly');
        const req = tx.objectStore(ARTWORK_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredArtworkRecord[]) ?? []);
        req.onerror = () => reject(req.error ?? new Error('Failed reading artwork IndexedDB.'));
      });
      db.close();

      for (const row of storedRows) {
        if (!row?.blob || row.blob.size === 0) continue;
        const url = getOrCreateCachedUrl(
          activeObjectUrls,
          row.key,
          row.blob,
          row.updatedAt,
          row.contentHash
        );
        const thumbUrl = row.thumbBlob
          ? getOrCreateCachedUrl(
              activeThumbObjectUrls,
              row.key,
              row.thumbBlob,
              row.updatedAt,
              row.contentHash
            )
          : undefined;
        result[row.key] = {
          cardId: row.cardId,
          cardNumber: row.cardNumber,
          setCode: row.setCode,
          dataUrl: url,
          thumbDataUrl: thumbUrl,
          fileName: row.fileName,
          verified: row.verified,
          updatedAt: row.updatedAt,
          contentHash: row.contentHash,
          byteSize: row.byteSize,
          optimizedByteSize: row.optimizedByteSize ?? row.byteSize,
          originalByteSize: row.originalByteSize ?? row.byteSize,
          mimeType: row.mimeType,
          width: row.width,
          height: row.height,
          originalWidth: row.originalWidth ?? row.width,
          originalHeight: row.originalHeight ?? row.height,
          orientation: row.orientation,
          hasOriginalStored: Boolean(row.originalBlob),
          matchMethod: row.matchMethod,
          matchConfidence: row.matchConfidence,
          source: 'indexeddb_blob',
        };
      }
    } catch {
      // Fall through to legacy check
    }
  }

  // Migrate any legacy Base64 dataUrl entries from localStorage into IndexedDB Blobs
  if (typeof window !== 'undefined') {
    try {
      const storage = window.localStorage;
      const raw = storage ? storage.getItem(CUSTOM_IMAGES_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, Partial<CardImageOverride>>;
        let sawBase64Legacy = false;
        for (const [key, entry] of Object.entries(parsed)) {
          if (entry && typeof entry.dataUrl === 'string' && entry.dataUrl.startsWith('data:')) {
            sawBase64Legacy = true;
            if (!result[key]) {
              try {
                const blob = dataUrlToBlob(entry.dataUrl);
                const saved = await putCardArtworkBlob(key, blob, {
                  cardId: entry.cardId ?? key,
                  cardNumber: entry.cardNumber ?? key,
                  setCode: entry.setCode,
                  fileName: entry.fileName ?? `${key}.jpg`,
                  width: entry.width,
                  height: entry.height,
                  orientation: entry.orientation,
                  matchMethod: entry.matchMethod ?? 'LEGACY_NUMBER_OVERRIDE',
                  matchConfidence: entry.matchConfidence ?? (entry.verified ? 'verified' : 'manual'),
                  verified: Boolean(entry.verified),
                  updatedAt: entry.updatedAt ?? Date.now(),
                });
                result[key] = saved;
                migratedLegacyCount++;
              } catch {
                // Keep in memory if conversion fails
                result[key] = {
                  cardId: entry.cardId,
                  cardNumber: entry.cardNumber ?? key,
                  dataUrl: entry.dataUrl,
                  fileName: entry.fileName ?? `${key}.jpg`,
                  verified: Boolean(entry.verified),
                  updatedAt: entry.updatedAt ?? Date.now(),
                  source: 'local_override',
                };
              }
            }
          }
        }
        if (sawBase64Legacy) {
          writeCompactLocalStorageIndex(result);
        }
      }
    } catch {
      // ignore corrupted legacy entry
    }
  }

  return { images: result, migratedLegacyCount };
}

export async function syncCustomArtworkState(nextImages: Record<string, CardImageOverride>): Promise<void> {
  if (hasIndexedDb()) {
    try {
      const db = await openArtworkDb();
      const existingKeys = await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(ARTWORK_STORE_NAME, 'readonly');
        const req = tx.objectStore(ARTWORK_STORE_NAME).getAllKeys();
        req.onsuccess = () => resolve(((req.result as unknown[]) ?? []).map(String));
        req.onerror = () => reject(req.error ?? new Error('Failed reading artwork keys.'));
      });
      const nextKeySet = new Set(Object.keys(nextImages));
      const removedKeys = existingKeys.filter((k) => !nextKeySet.has(k));
      if (removedKeys.length > 0) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(ARTWORK_STORE_NAME, 'readwrite');
          const store = tx.objectStore(ARTWORK_STORE_NAME);
          for (const rk of removedKeys) {
            store.delete(rk);
            revokeObjectUrlIfPresent(rk);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed pruning removed artwork keys.'));
        });
      }

      // Persist any entry whose underlying dataUrl wasn't already put via putCardArtworkBlob
      for (const [key, item] of Object.entries(nextImages)) {
        if (item.dataUrl.startsWith('data:')) {
          const blob = dataUrlToBlob(item.dataUrl);
          await putCardArtworkBlob(key, blob, {
            cardId: item.cardId ?? key,
            cardNumber: item.cardNumber,
            setCode: item.setCode,
            fileName: item.fileName,
            width: item.width,
            height: item.height,
            orientation: item.orientation,
            matchMethod: item.matchMethod,
            matchConfidence: item.matchConfidence,
            verified: item.verified,
            updatedAt: item.updatedAt,
            contentHash: item.contentHash,
          });
        } else {
          // Update mutable metadata (such as verified toggle) on existing IndexedDB record
          const existing = await new Promise<StoredArtworkRecord | undefined>((resolve) => {
            const tx = db.transaction(ARTWORK_STORE_NAME, 'readonly');
            const req = tx.objectStore(ARTWORK_STORE_NAME).get(key);
            req.onsuccess = () => resolve(req.result as StoredArtworkRecord | undefined);
            req.onerror = () => resolve(undefined);
          });
          if (existing && existing.verified !== item.verified) {
            await new Promise<void>((resolve) => {
              const tx = db.transaction(ARTWORK_STORE_NAME, 'readwrite');
              tx.objectStore(ARTWORK_STORE_NAME).put({
                ...existing,
                verified: item.verified,
                updatedAt: item.updatedAt,
              });
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
            });
          }
        }
      }
      db.close();
    } catch {
      // ignore IndexedDB failures cleanly
    }
  }

  writeCompactLocalStorageIndex(nextImages);
}

export async function saveBatchImportRecord(batch: {
  batchId: string;
  createdAt: number;
  summary: unknown;
}): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(BATCH_REPORT_STORE_NAME, 'readwrite');
        tx.objectStore(BATCH_REPORT_STORE_NAME).put(batch);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export async function listImportBatchHistory(limit = 25): Promise<BulkImportHistoryEntry[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openArtworkDb();
    try {
      const rows = await new Promise<BulkImportHistoryEntry[]>((resolve) => {
        const tx = db.transaction(BATCH_REPORT_STORE_NAME, 'readonly');
        const req = tx.objectStore(BATCH_REPORT_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as BulkImportHistoryEntry[]) ?? []);
        req.onerror = () => resolve([]);
      });
      return rows.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, limit);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function clearImportBatchHistory(): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(BATCH_REPORT_STORE_NAME, 'readwrite');
        tx.objectStore(BATCH_REPORT_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

// --- Persistent Refresh-Safe Bulk Import Session & Queue Stores ---

export async function saveImportSessionRecord(session: BulkImportSessionRecord): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IMPORT_SESSIONS_STORE_NAME, 'readwrite');
        tx.objectStore(IMPORT_SESSIONS_STORE_NAME).put(session);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed saving import session.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export async function loadLatestImportSessionRecord(): Promise<BulkImportSessionRecord | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openArtworkDb();
    try {
      const rows = await new Promise<BulkImportSessionRecord[]>((resolve) => {
        const tx = db.transaction(IMPORT_SESSIONS_STORE_NAME, 'readonly');
        const req = tx.objectStore(IMPORT_SESSIONS_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as BulkImportSessionRecord[]) ?? []);
        req.onerror = () => resolve([]);
      });
      if (rows.length === 0) return null;
      rows.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
      return rows[0] ?? null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteImportSessionAndJobs(sessionId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([IMPORT_SESSIONS_STORE_NAME, IMPORT_JOBS_STORE_NAME], 'readwrite');
        tx.objectStore(IMPORT_SESSIONS_STORE_NAME).delete(sessionId);
        const jobStore = tx.objectStore(IMPORT_JOBS_STORE_NAME);
        const idx = jobStore.index('sessionId');
        const req = idx.getAllKeys(sessionId);
        req.onsuccess = () => {
          const keys = (req.result as IDBValidKey[]) ?? [];
          for (const k of keys) jobStore.delete(k);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export async function saveImportJobsBatch(jobs: BulkQueueJobRecord[]): Promise<void> {
  if (!hasIndexedDb() || jobs.length === 0) return;
  const db = await openArtworkDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IMPORT_JOBS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IMPORT_JOBS_STORE_NAME);
      for (const j of jobs) store.put(j);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed saving queued artwork jobs.'));
    });
  } finally {
    db.close();
  }
}

export async function loadImportJobsForSession(sessionId: string): Promise<BulkQueueJobRecord[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openArtworkDb();
    try {
      const rows = await new Promise<BulkQueueJobRecord[]>((resolve) => {
        const tx = db.transaction(IMPORT_JOBS_STORE_NAME, 'readonly');
        const idx = tx.objectStore(IMPORT_JOBS_STORE_NAME).index('sessionId');
        const req = idx.getAll(sessionId);
        req.onsuccess = () => resolve((req.result as BulkQueueJobRecord[]) ?? []);
        req.onerror = () => resolve([]);
      });
      return rows.sort((a, b) => a.orderIndex - b.orderIndex);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function deleteImportJobRecords(jobIds: string[]): Promise<void> {
  if (!hasIndexedDb() || jobIds.length === 0) return;
  try {
    const db = await openArtworkDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IMPORT_JOBS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IMPORT_JOBS_STORE_NAME);
        for (const id of jobIds) store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export async function getStorageDiagnostics(): Promise<{
  backend: 'indexeddb' | 'memory';
  storedBlobCount: number;
  totalBytes: number;
  queuedBlobCount: number;
  quotaUsageBytes?: number;
  quotaAvailableBytes?: number;
}> {
  if (!hasIndexedDb()) {
    return { backend: 'memory', storedBlobCount: 0, totalBytes: 0, queuedBlobCount: 0 };
  }
  try {
    const db = await openArtworkDb();
    let rows: StoredArtworkRecord[] = [];
    let queuedCount = 0;
    try {
      rows = await new Promise<StoredArtworkRecord[]>((resolve) => {
        const tx = db.transaction(ARTWORK_STORE_NAME, 'readonly');
        const req = tx.objectStore(ARTWORK_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredArtworkRecord[]) ?? []);
        req.onerror = () => resolve([]);
      });
      if (db.objectStoreNames.contains(IMPORT_JOBS_STORE_NAME)) {
        queuedCount = await new Promise<number>((resolve) => {
          const tx = db.transaction(IMPORT_JOBS_STORE_NAME, 'readonly');
          const req = tx.objectStore(IMPORT_JOBS_STORE_NAME).count();
          req.onsuccess = () => resolve(Number(req.result ?? 0));
          req.onerror = () => resolve(0);
        });
      }
    } finally {
      db.close();
    }

    let quotaUsageBytes: number | undefined;
    let quotaAvailableBytes: number | undefined;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        quotaUsageBytes = est.usage;
        quotaAvailableBytes = est.quota;
      } catch {
        // ignore estimate error
      }
    }

    const totalBytes = rows.reduce(
      (sum, r) =>
        sum + (r.byteSize || 0) + (r.thumbBlob?.size || 0) + (r.originalBlob?.size || 0),
      0
    );

    return {
      backend: 'indexeddb',
      storedBlobCount: rows.length,
      totalBytes,
      queuedBlobCount: queuedCount,
      quotaUsageBytes,
      quotaAvailableBytes,
    };
  } catch {
    return { backend: 'memory', storedBlobCount: 0, totalBytes: 0, queuedBlobCount: 0 };
  }
}
