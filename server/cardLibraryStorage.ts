import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CardImageStorageProviderId,
  PermanentStorageProviderStatus,
} from '../types/cardLibraryPreservation.ts';

export interface DetectedImageHeader {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  ext: 'png' | 'jpg' | 'webp' | 'gif';
  formatLabel: 'PNG' | 'JPEG' | 'WEBP' | 'GIF';
  width: number | null;
  height: number | null;
}

export interface RemoteUploadResult {
  ok: true;
  objectPath: string;
  permanentUrl: string;
  sha256: string;
  byteSize: number;
}

export interface RemoteStorageFailure {
  ok: false;
  error: string;
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;
let lastConnectionError: string | null = null;

/**
 * Pure magic-byte validation + fast binary dimension parser for PNG, JPEG, GIF, and WebP.
 * Strictly rejects non-image binaries and SVG payloads.
 */
export function inspectImageBuffer(buf: Buffer): DetectedImageHeader | null {
  if (!buf || buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offset 16..24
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
    let width: number | null = null;
    let height: number | null = null;
    if (buf.length >= 24) {
      width = buf.readUInt32BE(16);
      height = buf.readUInt32BE(20);
    }
    return { mimeType: 'image/png', ext: 'png', formatLabel: 'PNG', width, height };
  }

  // JPEG: FF D8 FF, scan SOF0/SOF1/SOF2 markers for dimensions
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let width: number | null = null;
    let height: number | null = null;
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
        continue;
      }
      const segLen = buf.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > buf.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 9 < buf.length) {
        height = buf.readUInt16BE(offset + 5);
        width = buf.readUInt16BE(offset + 7);
        break;
      }
      offset += 2 + segLen;
    }
    return { mimeType: 'image/jpeg', ext: 'jpg', formatLabel: 'JPEG', width, height };
  }

  // GIF: GIF87a or GIF89a, width/height at 6..10 little-endian
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    const width = buf.length >= 10 ? buf.readUInt16LE(6) : null;
    const height = buf.length >= 10 ? buf.readUInt16LE(8) : null;
    return { mimeType: 'image/gif', ext: 'gif', formatLabel: 'GIF', width, height };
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
    let width: number | null = null;
    let height: number | null = null;
    if (buf.length >= 30) {
      const chunk = buf.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X') {
        width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      } else if (chunk === 'VP8 ' && buf.length >= 30) {
        width = buf.readUInt16LE(26) & 0x3fff;
        height = buf.readUInt16LE(28) & 0x3fff;
      } else if (chunk === 'VP8L' && buf.length >= 25) {
        const b0 = buf[21];
        const b1 = buf[22];
        const b2 = buf[23];
        const b3 = buf[24];
        width = 1 + (((b1 & 0x3f) << 8) | b0);
        height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      }
    }
    return { mimeType: 'image/webp', ext: 'webp', formatLabel: 'WEBP', width, height };
  }

  return null;
}

export function computeBufferSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function getResolvedDataRoot(): string {
  return process.env.LOE_DATA_DIR
    ? path.resolve(process.env.LOE_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
}

function loadServiceAccountFromEnv(): ServiceAccountCreds | null {
  try {
    const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawJson) {
      const parsed = JSON.parse(rawJson) as Partial<ServiceAccountCreds>;
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: parsed.client_email,
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
          project_id: parsed.project_id,
          token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
        };
      }
    }
    const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
    if (keyPath && fs.existsSync(keyPath)) {
      const parsed = JSON.parse(fs.readFileSync(keyPath, 'utf8')) as Partial<ServiceAccountCreds>;
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: parsed.client_email,
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
          project_id: parsed.project_id,
          token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getFirebaseStorageConfig(): {
  bucket: string | null;
  projectId: string | null;
  prefix: string;
  serviceAccount: ServiceAccountCreds | null;
} {
  const bucket = process.env.FIREBASE_STORAGE_BUCKET?.trim() || null;
  const serviceAccount = loadServiceAccountFromEnv();
  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    serviceAccount?.project_id ||
    null;
  const rawPrefix = process.env.FIREBASE_STORAGE_PREFIX?.trim() || 'legends-of-equestria/card-library';
  const prefix = rawPrefix.replace(/^\/+|\/+$/g, '');
  return { bucket, projectId, prefix, serviceAccount };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function fetchGoogleAccessToken(sa: ServiceAccountCreds | null): Promise<string> {
  const now = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAt - 60_000 > now) {
    return cachedAccessToken.token;
  }

  if (sa) {
    const iat = Math.floor(now / 1000);
    const exp = iat + 3600;
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64UrlEncode(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/devstorage.read_write',
        aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
        iat,
        exp,
      })
    );
    const signingInput = `${header}.${claims}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    const sig = base64UrlEncode(signer.sign(sa.private_key));
    const assertion = `${signingInput}.${sig}`;

    const resp = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };
    if (!resp.ok || !json.access_token) {
      throw new Error(json.error_description || json.error || `OAuth token request failed (HTTP ${resp.status})`);
    }
    cachedAccessToken = {
      token: json.access_token,
      expiresAt: now + (Number(json.expires_in) || 3600) * 1000,
    };
    return json.access_token;
  }

  // Fallback: Cloud Run / GCE Metadata Server Application Default Credentials
  const metaResp = await fetch(
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    { headers: { 'Metadata-Flavor': 'Google' } }
  );
  if (!metaResp.ok) {
    throw new Error(
      'No Firebase/Google Cloud Storage credentials found (neither FIREBASE_SERVICE_ACCOUNT_JSON/GOOGLE_APPLICATION_CREDENTIALS nor Cloud Run ADC).'
    );
  }
  const metaJson = (await metaResp.json()) as { access_token?: string; expires_in?: number };
  if (!metaJson.access_token) {
    throw new Error('Metadata server returned no access token.');
  }
  cachedAccessToken = {
    token: metaJson.access_token,
    expiresAt: now + (Number(metaJson.expires_in) || 1800) * 1000,
  };
  return metaJson.access_token;
}

export function getPermanentStorageStatus(): PermanentStorageProviderStatus {
  const dataRoot = getResolvedDataRoot();
  const isCustomMount = Boolean(process.env.LOE_DATA_DIR && process.env.LOE_DATA_DIR !== '.data');
  const fb = getFirebaseStorageConfig();
  const firebaseConfigured = Boolean(fb.bucket);
  const requestedProvider = (process.env.LOE_STORAGE_PROVIDER?.trim() || '') as CardImageStorageProviderId | '';

  const activeProvider: CardImageStorageProviderId =
    firebaseConfigured && requestedProvider !== 'local_cms_disk'
      ? 'firebase_storage'
      : 'local_cms_disk';

  let diskWritable = false;
  let diskError: string | null = null;
  try {
    if (!fs.existsSync(dataRoot)) {
      fs.mkdirSync(dataRoot, { recursive: true });
    }
    fs.accessSync(dataRoot, fs.constants.R_OK | fs.constants.W_OK);
    diskWritable = true;
  } catch (err) {
    diskError = err instanceof Error ? err.message : 'Local data directory is not readable/writable.';
  }

  let connectionStatus: PermanentStorageProviderStatus['connectionStatus'] = 'local_disk_only';
  if (!diskWritable) {
    connectionStatus = 'error';
  } else if (activeProvider === 'firebase_storage') {
    connectionStatus = lastConnectionError ? 'degraded' : 'connected';
  } else if (isCustomMount) {
    connectionStatus = 'connected';
  }

  const persistenceWarning = !firebaseConfigured && !isCustomMount
    ? 'Card artwork is currently stored on local server disk (.data/cms/assets). Container rebuilds or redeployments can wipe ephemeral local disk unless you download a verified ZIP backup OR connect Firebase Storage (FIREBASE_STORAGE_BUCKET) / mount a persistent Cloud Run volume (LOE_DATA_DIR=/mnt/data).'
    : null;

  const setupInstructions: string[] = [
    '1. Immediate protection: Click "DOWNLOAD COMPLETE CARD LIBRARY BACKUP" to save a SHA-256 verified ZIP copy of all Published Shared Art, all 42 Built-In Official Scans, manifests, and import history to your computer.',
    '2. Permanent Cloud Storage (Firebase Storage / GCS): Enable Storage in your Firebase/Google Cloud project, create a bucket, and set FIREBASE_STORAGE_BUCKET (plus FIREBASE_PROJECT_ID and either Cloud Run service account Storage Object Admin IAM or FIREBASE_SERVICE_ACCOUNT_JSON) in AI Studio Secrets — never paste private keys into chat or frontend code.',
    '3. Persistent Disk Alternative: On Cloud Run, attach a persistent GCS FUSE / Filestore volume at /mnt/data and set LOE_DATA_DIR=/mnt/data.',
    '4. Once configured, run the 10-step Safe Storage Migration tool below to copy and SHA-256 verify every card image without deleting originals.',
  ];

  return {
    activeProvider,
    preferredPermanentProvider: firebaseConfigured ? 'firebase_storage' : 'persistent_volume',
    localDataDir: dataRoot,
    localDataDirIsCustomMount: isCustomMount,
    firebaseStorageConfigured: firebaseConfigured,
    firebaseProjectId: fb.projectId,
    firebaseBucket: fb.bucket,
    firebasePrefix: fb.prefix,
    firebaseAuthMethod: fb.serviceAccount ? 'service_account_json' : firebaseConfigured ? 'adc_metadata' : 'none',
    connectionStatus,
    lastCheckedAt: Date.now(),
    lastError: diskError ?? lastConnectionError,
    persistenceWarning,
    setupInstructions,
  };
}

export async function uploadObjectToFirebaseStorage(
  relativeObjectPath: string,
  buffer: Buffer,
  mimeType: string,
  metadata: Record<string, string> = {}
): Promise<RemoteUploadResult | RemoteStorageFailure> {
  const fb = getFirebaseStorageConfig();
  if (!fb.bucket) {
    return {
      ok: false,
      error:
        'Firebase Storage is not configured. Set FIREBASE_STORAGE_BUCKET (and server credentials / Cloud Run ADC) in environment secrets first.',
    };
  }
  const cleanRel = relativeObjectPath.replace(/^\/+/, '').replace(/\.\./g, '');
  const fullObjectName = `${fb.prefix}/${cleanRel}`;
  const sha256 = computeBufferSha256(buffer);

  try {
    const token = await fetchGoogleAccessToken(fb.serviceAccount);
    const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(fb.bucket)}/o?uploadType=media&name=${encodeURIComponent(fullObjectName)}`;
    const resp = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType,
        'x-goog-meta-sha256': sha256,
        ...Object.fromEntries(
          Object.entries(metadata).map(([k, v]) => [`x-goog-meta-${k.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`, v])
        ),
      },
      body: new Uint8Array(buffer),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const msg = `Firebase Storage upload failed (HTTP ${resp.status}): ${errText.slice(0, 220)}`;
      lastConnectionError = msg;
      return { ok: false, error: msg };
    }

    lastConnectionError = null;
    const permanentUrl = `https://storage.googleapis.com/${encodeURIComponent(fb.bucket)}/${fullObjectName
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/')}`;
    return {
      ok: true,
      objectPath: fullObjectName,
      permanentUrl,
      sha256,
      byteSize: buffer.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Firebase Storage upload request failed.';
    lastConnectionError = msg;
    return { ok: false, error: msg };
  }
}

export async function verifyObjectInFirebaseStorage(
  fullObjectName: string,
  expectedSha256: string
): Promise<{ ok: true; byteSize: number; sha256: string } | RemoteStorageFailure> {
  const fb = getFirebaseStorageConfig();
  if (!fb.bucket) {
    return { ok: false, error: 'Firebase Storage bucket not configured.' };
  }
  try {
    const token = await fetchGoogleAccessToken(fb.serviceAccount);
    const downloadUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(fb.bucket)}/o/${encodeURIComponent(fullObjectName)}?alt=media`;
    const resp = await fetch(downloadUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      return { ok: false, error: `Firebase Storage verification fetch failed (HTTP ${resp.status}).` };
    }
    const arr = Buffer.from(await resp.arrayBuffer());
    const actualSha = computeBufferSha256(arr);
    if (actualSha !== expectedSha256) {
      return {
        ok: false,
        error: `SHA-256 mismatch after upload (expected ${expectedSha256.slice(0, 12)}, got ${actualSha.slice(0, 12)}).`,
      };
    }
    lastConnectionError = null;
    return { ok: true, byteSize: arr.length, sha256: actualSha };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Firebase Storage verification fetch failed.';
    lastConnectionError = msg;
    return { ok: false, error: msg };
  }
}

export async function downloadObjectFromFirebaseStorage(
  fullObjectName: string
): Promise<{ ok: true; buffer: Buffer; mimeType: string } | RemoteStorageFailure> {
  const fb = getFirebaseStorageConfig();
  if (!fb.bucket) {
    return { ok: false, error: 'Firebase Storage bucket not configured.' };
  }
  try {
    const token = await fetchGoogleAccessToken(fb.serviceAccount);
    const downloadUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(fb.bucket)}/o/${encodeURIComponent(fullObjectName)}?alt=media`;
    const resp = await fetch(downloadUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      return { ok: false, error: `Firebase Storage download failed (HTTP ${resp.status}).` };
    }
    const buffer = Buffer.from(await resp.arrayBuffer());
    const mimeType = resp.headers.get('content-type') || 'application/octet-stream';
    lastConnectionError = null;
    return { ok: true, buffer, mimeType };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Firebase Storage download failed.';
    lastConnectionError = msg;
    return { ok: false, error: msg };
  }
}
