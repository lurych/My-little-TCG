import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const GOOGLE_CERT_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const UID_PATTERN = /^[a-zA-Z0-9_-]{4,128}$/;

export interface VerifiedFirebaseClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

export type FirebaseTokenVerifyResult =
  | { ok: true; claims: VerifiedFirebaseClaims }
  | { ok: false; error: string };

interface CachedCerts {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CachedCerts | null = null;
let cachedProjectId: string | null = null;
let testVerifierOverride:
  | ((idToken: string) => Promise<FirebaseTokenVerifyResult> | FirebaseTokenVerifyResult)
  | null = null;

export function setFirebaseTokenVerifierForTests(
  fn: ((idToken: string) => Promise<FirebaseTokenVerifyResult> | FirebaseTokenVerifyResult) | null
): void {
  testVerifierOverride = fn;
}

export function getConfiguredFirebaseProjectId(): string | null {
  if (cachedProjectId) return cachedProjectId;
  const envId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envId) {
    cachedProjectId = envId;
    return cachedProjectId;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: unknown };
      if (typeof raw.projectId === 'string' && raw.projectId.trim().length > 0) {
        cachedProjectId = raw.projectId.trim();
        return cachedProjectId;
      }
    }
  } catch {
    // Fall through
  }
  return null;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as T;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7_000);
    const resp = await fetch(GOOGLE_CERT_URL, {
      method: 'GET',
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!resp.ok) return certCache?.certs ?? null;
    const certs = (await resp.json()) as Record<string, string>;
    if (!certs || typeof certs !== 'object' || Object.keys(certs).length === 0) {
      return certCache?.certs ?? null;
    }
    const cacheControl = resp.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(86_400, Math.max(60, Number(maxAgeMatch[1]))) : 3_600;
    certCache = {
      certs,
      expiresAtMs: now + maxAgeSec * 1000,
    };
    return certs;
  } catch {
    return certCache?.certs ?? null;
  }
}

/**
 * Cryptographically verifies a Firebase Auth RS256 ID token against a supplied PEM/public key map.
 * Exported directly so automated tests can validate RSA-SHA256 verification and claim checks offline.
 */
export function verifyFirebaseIdTokenWithKeys(
  idToken: string,
  keysByKid: Record<string, string>,
  expectedProjectId: string,
  nowSec = Math.floor(Date.now() / 1000)
): FirebaseTokenVerifyResult {
  if (typeof idToken !== 'string' || idToken.length < 40 || idToken.length > 8192) {
    return { ok: false, error: 'Missing or malformed Firebase ID token.' };
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed JWT structure.' };
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown; typ?: unknown }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
  }>(payloadB64);

  if (!header || !payload) {
    return { ok: false, error: 'Could not decode Firebase token payload.' };
  }
  if (header.alg !== 'RS256') {
    return { ok: false, error: 'Unsupported Firebase token algorithm.' };
  }
  if (typeof header.kid !== 'string' || !header.kid.trim()) {
    return { ok: false, error: 'Missing Firebase token signing key ID.' };
  }

  const keyPem = Object.prototype.hasOwnProperty.call(keysByKid, header.kid) ? keysByKid[header.kid] : undefined;
  if (typeof keyPem !== 'string' || !keyPem) {
    return { ok: false, error: 'Unknown Firebase signing key.' };
  }

  // Verify RS256 cryptographic signature
  let signatureValid = false;
  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureBuf = Buffer.from(signatureB64, 'base64url');
    signatureValid = verifier.verify(keyPem, signatureBuf);
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) {
    return { ok: false, error: 'Invalid Firebase token signature.' };
  }

  // Validate required Firebase Auth JWT claims
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  if (payload.aud !== expectedProjectId) {
    return { ok: false, error: 'Firebase token audience mismatch.' };
  }
  if (payload.iss !== expectedIssuer) {
    return { ok: false, error: 'Firebase token issuer mismatch.' };
  }
  if (typeof payload.sub !== 'string' || !UID_PATTERN.test(payload.sub)) {
    return { ok: false, error: 'Invalid Firebase user ID claim.' };
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    return { ok: false, error: 'Firebase session token has expired. Please sign in again.' };
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + 300) {
    return { ok: false, error: 'Invalid Firebase token issue time.' };
  }
  if (
    typeof payload.auth_time === 'number' &&
    (!Number.isFinite(payload.auth_time) || payload.auth_time > nowSec + 300)
  ) {
    return { ok: false, error: 'Invalid Firebase authentication time.' };
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  const fallbackName = email ? email.split('@')[0] : 'Equestria Player';
  const rawName = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : fallbackName;
  const displayName = rawName.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40) || 'Equestria Player';

  return {
    ok: true,
    claims: {
      uid: payload.sub,
      email,
      emailVerified,
      displayName,
    },
  };
}

export async function verifyFirebaseIdToken(idToken: string): Promise<FirebaseTokenVerifyResult> {
  if (testVerifierOverride) {
    return await testVerifierOverride(idToken);
  }
  const projectId = getConfiguredFirebaseProjectId();
  if (!projectId) {
    return { ok: false, error: 'Firebase authentication is not configured on this server.' };
  }

  const parts = typeof idToken === 'string' ? idToken.split('.') : [];
  if (parts.length !== 3) {
    return { ok: false, error: 'Missing or malformed Firebase ID token.' };
  }
  const header = decodeBase64UrlJson<{ kid?: unknown }>(parts[0]);
  const kid = typeof header?.kid === 'string' ? header.kid : '';

  let certs = await fetchGooglePublicCerts(false);
  if (!certs || (kid && !Object.prototype.hasOwnProperty.call(certs, kid))) {
    // Key rotation fallback: force refresh once if kid is not in cache
    certs = await fetchGooglePublicCerts(true);
  }
  if (!certs) {
    return { ok: false, error: 'Unable to reach Google authentication keys right now.' };
  }

  return verifyFirebaseIdTokenWithKeys(idToken, certs, projectId);
}
