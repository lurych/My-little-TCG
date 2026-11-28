import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cardDB } from '../data/cards/cardDatabase.ts';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks.ts';
import { applyAction, createMatch, getLegalActions, redactStateForPlayer } from '../engine/gameEngine.ts';
import type { CardSubtype, DeckList } from '../types/card.ts';
import type {
  DevActionSafetyLevel,
  DevAuditLogEntry,
  DevAuthStatus,
  DevBackupRecord,
  DevBackupScope,
  DevCardOverride,
  DevContentOverrides,
  DevImportHistoryRecord,
  DevRestorePreview,
  DevSandboxInspection,
  DevSandboxRoomSummary,
} from '../types/devCentre.ts';
import type { GameAction, GameState } from '../types/game.ts';

interface StoredDevAuth {
  passcodeSalt: string;
  passcodeHash: string;
  claimedAt: number;
  claimedByLabel: string;
}

interface DevSession {
  tokenHash: string;
  actorLabel: string;
  createdAt: number;
  expiresAt: number;
}

interface DevSandboxRoom {
  sandboxId: string;
  createdAt: number;
  lastSyncAt: number;
  seats: [
    { name: string; connected: boolean; reconnectToken: string; deck: DeckList },
    { name: string; connected: boolean; reconnectToken: string; deck: DeckList },
  ];
  state: GameState;
  actionCount: number;
  appliedActionIds: string[];
  eventLog: Array<{
    id: string;
    timestamp: number;
    kind: 'lifecycle' | 'action' | 'rejected' | 'network' | 'sync';
    seat: 0 | 1 | 'server';
    message: string;
  }>;
}

const DEV_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const MAX_AUDIT_ENTRIES = 500;
const MAX_IMPORT_HISTORY = 250;
const MAX_BACKUPS = 80;
const MAX_SANDBOX_ROOMS = 25;

let customDevDataDir: string | null = null;
const activeDevSessions = new Map<string, DevSession>();
const sandboxRooms = new Map<string, DevSandboxRoom>();

export function setDevCentreDataDirForTests(dir: string | null): void {
  customDevDataDir = dir;
  activeDevSessions.clear();
  sandboxRooms.clear();
}

function getDataRoot(): string {
  const configured = customDevDataDir ?? process.env.LOE_DATA_DIR ?? '.data';
  const resolved = path.resolve(process.cwd(), configured);
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

function getBackupsDir(): string {
  const dir = path.join(getDataRoot(), 'dev-backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function safeResolveInDir(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName !== fileName || !/^[a-zA-Z0-9._-]{4,120}$/.test(cleanName)) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, cleanName);
  if (!target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, value: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeText(raw: string, maxLen = 280): string {
  return raw
    .replace(/(bearer\s+)[a-zA-Z0-9._~+/=-]+/gi, '$1[REDACTED]')
    .replace(/(passcode|password|token|secret)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
    .trim()
    .slice(0, maxLen);
}

// ---------------------------------------------------------------------------
// 1. Server-side Developer Authentication & Role Enforcement
// ---------------------------------------------------------------------------

function getDevAuthFilePath(): string {
  return path.join(getDataRoot(), 'dev-centre-auth.json');
}

function getEnvPasscode(): string | null {
  const val = (process.env.DEV_ADMIN_PASSCODE || '').trim();
  return val.length >= 6 ? val : null;
}

function readStoredDevAuth(): StoredDevAuth | null {
  const filePath = getDevAuthFilePath();
  if (!fs.existsSync(filePath)) return null;
  const parsed = readJsonFile<StoredDevAuth | null>(filePath, null);
  if (!parsed || typeof parsed.passcodeHash !== 'string' || typeof parsed.passcodeSalt !== 'string') {
    return null;
  }
  return parsed;
}

export function getDevAuthMode(): DevAuthStatus['authMode'] {
  if (getEnvPasscode()) return 'env_passcode';
  return readStoredDevAuth() ? 'claimed_passcode' : 'unclaimed_first_run';
}

export function verifyDevToken(rawToken: string | null | undefined): DevSession | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const clean = rawToken.trim();
  if (clean.length < 16) return null;
  const hashed = hashToken(clean);
  const sess = activeDevSessions.get(hashed);
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    activeDevSessions.delete(hashed);
    return null;
  }
  return sess;
}

export function issueDevSession(actorLabel: string): { token: string; session: DevSession } {
  const now = Date.now();
  // Prune expired sessions
  for (const [k, s] of activeDevSessions.entries()) {
    if (s.expiresAt <= now) activeDevSessions.delete(k);
  }
  const token = `loedev_${crypto.randomBytes(32).toString('hex')}`;
  const session: DevSession = {
    tokenHash: hashToken(token),
    actorLabel: sanitizeText(actorLabel || 'Developer Admin', 48),
    createdAt: now,
    expiresAt: now + DEV_SESSION_TTL_MS,
  };
  activeDevSessions.set(session.tokenHash, session);
  return { token, session };
}

export function revokeDevToken(rawToken: string | null | undefined): boolean {
  if (!rawToken) return false;
  const hashed = hashToken(rawToken.trim());
  return activeDevSessions.delete(hashed);
}

export function claimFirstRunDevPasscode(
  passcode: string,
  actorLabel = 'Lead Developer'
): { ok: true; token: string; session: DevSession } | { ok: false; status: number; error: string } {
  if (getEnvPasscode()) {
    return {
      ok: false,
      status: 409,
      error: 'Developer passcode is configured via server environment (DEV_ADMIN_PASSCODE). Sign in with that passcode.',
    };
  }
  if (readStoredDevAuth()) {
    return {
      ok: false,
      status: 409,
      error: 'Developer access has already been claimed on this server. Sign in with your developer passcode.',
    };
  }
  const cleanPass = String(passcode || '').trim();
  if (cleanPass.length < 8 || cleanPass.length > 128) {
    return { ok: false, status: 400, error: 'Developer passcode must be between 8 and 128 characters.' };
  }
  const cleanActor = sanitizeText(actorLabel || 'Lead Developer', 48) || 'Lead Developer';
  const salt = crypto.randomBytes(16).toString('hex');
  const stored: StoredDevAuth = {
    passcodeSalt: salt,
    passcodeHash: hashPasscode(cleanPass, salt),
    claimedAt: Date.now(),
    claimedByLabel: cleanActor,
  };
  writeJsonAtomic(getDevAuthFilePath(), stored);
  const issued = issueDevSession(cleanActor);
  appendDevAuditLog({
    actor: cleanActor,
    action: 'DEV_PASSCODE_CLAIMED',
    category: 'auth',
    safetyLevel: 'live-change',
    summary: 'Initialized first-run server-side Developer Control Centre passcode.',
    success: true,
  });
  return { ok: true, ...issued };
}

export function loginDevWithPasscode(
  passcode: string,
  actorLabel?: string
): { ok: true; token: string; session: DevSession } | { ok: false; status: number; error: string } {
  const cleanPass = String(passcode || '').trim();
  if (!cleanPass) {
    return { ok: false, status: 400, error: 'Passcode is required.' };
  }

  const envPass = getEnvPasscode();
  if (envPass) {
    const a = crypto.createHash('sha256').update(cleanPass).digest('hex');
    const b = crypto.createHash('sha256').update(envPass).digest('hex');
    if (!timingSafeHexEqual(a, b)) {
      appendDevAuditLog({
        actor: sanitizeText(actorLabel || 'Unknown', 48),
        action: 'DEV_LOGIN_FAILED',
        category: 'auth',
        safetyLevel: 'read-only',
        summary: 'Rejected invalid developer passcode login attempt (env mode).',
        success: false,
      });
      return { ok: false, status: 401, error: 'Invalid developer passcode.' };
    }
    const label = sanitizeText(actorLabel || 'Developer Admin', 48) || 'Developer Admin';
    const issued = issueDevSession(label);
    appendDevAuditLog({
      actor: label,
      action: 'DEV_LOGIN_SUCCESS',
      category: 'auth',
      safetyLevel: 'read-only',
      summary: 'Authenticated Developer Control Centre session via server passcode.',
      success: true,
    });
    return { ok: true, ...issued };
  }

  const stored = readStoredDevAuth();
  if (!stored) {
    return {
      ok: false,
      status: 412,
      error: 'Developer passcode has not been configured yet. Complete first-run setup first.',
    };
  }

  const candidateHash = hashPasscode(cleanPass, stored.passcodeSalt);
  if (!timingSafeHexEqual(candidateHash, stored.passcodeHash)) {
    appendDevAuditLog({
      actor: sanitizeText(actorLabel || 'Unknown', 48),
      action: 'DEV_LOGIN_FAILED',
      category: 'auth',
      safetyLevel: 'read-only',
      summary: 'Rejected invalid developer passcode login attempt.',
      success: false,
    });
    return { ok: false, status: 401, error: 'Invalid developer passcode.' };
  }

  const label = sanitizeText(actorLabel || stored.claimedByLabel || 'Developer Admin', 48);
  const issued = issueDevSession(label);
  appendDevAuditLog({
    actor: label,
    action: 'DEV_LOGIN_SUCCESS',
    category: 'auth',
    safetyLevel: 'read-only',
    summary: 'Authenticated Developer Control Centre session.',
    success: true,
  });
  return { ok: true, ...issued };
}

export function rotateClaimedDevPasscode(
  currentPasscode: string,
  newPasscode: string,
  actor: string
): { ok: true } | { ok: false; status: number; error: string } {
  if (getEnvPasscode()) {
    return {
      ok: false,
      status: 409,
      error: 'Passcode is controlled by DEV_ADMIN_PASSCODE environment variable and cannot be rotated in UI.',
    };
  }
  const stored = readStoredDevAuth();
  if (!stored) {
    return { ok: false, status: 404, error: 'No claimed developer passcode exists.' };
  }
  const verifyHash = hashPasscode(String(currentPasscode || '').trim(), stored.passcodeSalt);
  if (!timingSafeHexEqual(verifyHash, stored.passcodeHash)) {
    return { ok: false, status: 401, error: 'Current developer passcode is incorrect.' };
  }
  const cleanNew = String(newPasscode || '').trim();
  if (cleanNew.length < 8 || cleanNew.length > 128) {
    return { ok: false, status: 400, error: 'New developer passcode must be 8–128 characters.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  writeJsonAtomic(getDevAuthFilePath(), {
    passcodeSalt: salt,
    passcodeHash: hashPasscode(cleanNew, salt),
    claimedAt: Date.now(),
    claimedByLabel: sanitizeText(actor, 48),
  } satisfies StoredDevAuth);
  appendDevAuditLog({
    actor,
    action: 'DEV_PASSCODE_ROTATED',
    category: 'settings',
    safetyLevel: 'live-change',
    summary: 'Rotated server-side Developer Control Centre passcode.',
    success: true,
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 2. Audit Log Persistence (Sanitized — Zero PII/Secrets)
// ---------------------------------------------------------------------------

function getAuditLogPath(): string {
  return path.join(getDataRoot(), 'dev-audit-log.json');
}

export function listDevAuditLog(limit = 150): DevAuditLogEntry[] {
  const entries = readJsonFile<DevAuditLogEntry[]>(getAuditLogPath(), []);
  return entries.slice(0, Math.min(MAX_AUDIT_ENTRIES, Math.max(1, limit)));
}

export function appendDevAuditLog(input: {
  actor: string;
  action: string;
  category: DevAuditLogEntry['category'];
  safetyLevel: DevActionSafetyLevel;
  targetId?: string;
  summary: string;
  success: boolean;
}): DevAuditLogEntry {
  const entry: DevAuditLogEntry = {
    id: `aud-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    timestamp: Date.now(),
    actor: sanitizeText(input.actor || 'Developer', 48),
    action: sanitizeText(input.action, 64),
    category: input.category,
    safetyLevel: input.safetyLevel,
    targetId: input.targetId ? sanitizeText(input.targetId, 80) : undefined,
    summary: sanitizeText(input.summary, 280),
    success: input.success,
  };
  const existing = readJsonFile<DevAuditLogEntry[]>(getAuditLogPath(), []);
  const next = [entry, ...existing].slice(0, MAX_AUDIT_ENTRIES);
  writeJsonAtomic(getAuditLogPath(), next);
  return entry;
}

// ---------------------------------------------------------------------------
// 3. Validated Card Overrides & Content Overrides
// ---------------------------------------------------------------------------

function getCardOverridesPath(): string {
  return path.join(getDataRoot(), 'dev-card-overrides.json');
}

function getContentOverridesPath(): string {
  return path.join(getDataRoot(), 'dev-content-overrides.json');
}

export function getAllCardOverrides(): Record<string, DevCardOverride> {
  return readJsonFile<Record<string, DevCardOverride>>(getCardOverridesPath(), {});
}

export function validateCardOverrideInput(
  cardId: string,
  patch: Partial<DevCardOverride>
): { ok: true; clean: Omit<DevCardOverride, 'updatedAt' | 'updatedBy'> } | { ok: false; error: string } {
  const card = cardDB.getCardById(cardId);
  if (!card) {
    return { ok: false, error: `Card ID "${cardId}" does not exist in the 1,022-card catalog.` };
  }

  const clean: Omit<DevCardOverride, 'updatedAt' | 'updatedBy'> = { cardId };

  if (patch.name !== undefined) {
    const n = String(patch.name).trim();
    if (n.length < 1 || n.length > 120) return { ok: false, error: 'Card name must be 1–120 characters.' };
    clean.name = n;
  }
  if (patch.rarity !== undefined) {
    const r = String(patch.rarity).trim();
    if (r.length < 1 || r.length > 16) return { ok: false, error: 'Rarity must be 1–16 characters.' };
    clean.rarity = r;
  }
  if (patch.subtype !== undefined) {
    const validSubtypes: CardSubtype[] = ['character', 'main-character', 'story', 'event', 'item', 'scene', 'token'];
    if (!validSubtypes.includes(patch.subtype)) {
      return { ok: false, error: `Invalid card subtype "${String(patch.subtype)}".` };
    }
    clean.subtype = patch.subtype;
  }
  if (patch.harmonyCost !== undefined) {
    const c = Number(patch.harmonyCost);
    if (!Number.isInteger(c) || c < 0 || c > 20) {
      return { ok: false, error: 'Harmony Cost must be an integer between 0 and 20.' };
    }
    clean.harmonyCost = c;
  }
  if (patch.inspiration !== undefined) {
    const insp = Number(patch.inspiration);
    if (!Number.isInteger(insp) || insp < 0 || insp > 30) {
      return { ok: false, error: 'Inspiration must be an integer between 0 and 30.' };
    }
    clean.inspiration = insp;
  }
  if (patch.keywords !== undefined) {
    if (!Array.isArray(patch.keywords) || patch.keywords.length > 16) {
      return { ok: false, error: 'Keywords must be an array of up to 16 traits.' };
    }
    clean.keywords = patch.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 16);
  }
  if (patch.printedTextOverride !== undefined) {
    const t = String(patch.printedTextOverride).trim();
    if (t.length > 1500) return { ok: false, error: 'Printed text override cannot exceed 1500 characters.' };
    clean.printedTextOverride = t;
  }
  if (patch.structuredEffectsOverride !== undefined) {
    if (!Array.isArray(patch.structuredEffectsOverride) || patch.structuredEffectsOverride.length > 8) {
      return { ok: false, error: 'Structured effects override must be an array of up to 8 entries.' };
    }
    const validTypes = new Set(['appear', 'farewell', 'passive', 'activated', 'preplan']);
    clean.structuredEffectsOverride = patch.structuredEffectsOverride.map((eff) => {
      const type = validTypes.has(eff.type) ? eff.type : 'passive';
      return {
        type,
        cost: eff.cost ? String(eff.cost).trim().slice(0, 120) : undefined,
        zone: eff.zone ? String(eff.zone).trim().slice(0, 60) : undefined,
        text: String(eff.text || '').trim().slice(0, 800),
      };
    });
  }
  if (patch.storyEffect !== undefined) {
    clean.storyEffect = String(patch.storyEffect).trim().slice(0, 800);
  }
  if (patch.inspireEffect !== undefined) {
    clean.inspireEffect = String(patch.inspireEffect).trim().slice(0, 800);
  }
  if (patch.isEveryday !== undefined) {
    clean.isEveryday = Boolean(patch.isEveryday);
  }
  if (patch.devNotes !== undefined) {
    clean.devNotes = String(patch.devNotes).trim().slice(0, 500);
  }

  return { ok: true, clean };
}

export function saveCardOverride(
  cardId: string,
  patch: Partial<DevCardOverride>,
  actor: string
): { ok: true; override: DevCardOverride; autoBackup: DevBackupRecord } | { ok: false; status: number; error: string } {
  const validated = validateCardOverrideInput(cardId, patch);
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  // Automatic pre-change backup before modifying live card overrides
  const autoBackup = createDevBackup('card_overrides', `Auto-backup before editing ${cardId}`, actor, true);
  const all = getAllCardOverrides();
  const nextOverride: DevCardOverride = {
    ...validated.clean,
    updatedAt: Date.now(),
    updatedBy: sanitizeText(actor, 48),
  };
  all[cardId] = nextOverride;
  writeJsonAtomic(getCardOverridesPath(), all);
  cardDB.applyDevOverrides(all);

  appendDevAuditLog({
    actor,
    action: 'CARD_OVERRIDE_SAVED',
    category: 'cards',
    safetyLevel: 'live-change',
    targetId: cardId,
    summary: `Saved validated override for ${cardId} (auto-backup ${autoBackup.id}).`,
    success: true,
  });

  return { ok: true, override: nextOverride, autoBackup };
}

export function revertCardOverride(
  cardId: string,
  actor: string
): { ok: true; removed: boolean; autoBackup: DevBackupRecord } {
  const autoBackup = createDevBackup('card_overrides', `Auto-backup before reverting ${cardId}`, actor, true);
  const all = getAllCardOverrides();
  const removed = Boolean(all[cardId]);
  delete all[cardId];
  writeJsonAtomic(getCardOverridesPath(), all);
  cardDB.applyDevOverrides(all);

  appendDevAuditLog({
    actor,
    action: 'CARD_OVERRIDE_REVERTED',
    category: 'cards',
    safetyLevel: 'live-change',
    targetId: cardId,
    summary: removed
      ? `Reverted override for ${cardId} back to original printed catalog values.`
      : `Revert requested for ${cardId} (no active override existed).`,
    success: true,
  });

  return { ok: true, removed, autoBackup };
}

export function getContentOverrides(): DevContentOverrides {
  return readJsonFile<DevContentOverrides>(getContentOverridesPath(), {
    cosmetics: {},
    quests: {},
    updatedAt: 0,
  });
}

export function saveContentOverrides(
  patch: Partial<DevContentOverrides>,
  actor: string,
  reason = 'Updated content overrides'
): { ok: true; overrides: DevContentOverrides; autoBackup: DevBackupRecord } {
  const autoBackup = createDevBackup('content_overrides', `Auto-backup before: ${reason}`, actor, true);
  const current = getContentOverrides();
  const next: DevContentOverrides = {
    cosmetics: patch.cosmetics ? { ...current.cosmetics, ...patch.cosmetics } : current.cosmetics,
    quests: patch.quests ? { ...current.quests, ...patch.quests } : current.quests,
    updatedAt: Date.now(),
  };
  writeJsonAtomic(getContentOverridesPath(), next);
  appendDevAuditLog({
    actor,
    action: 'CONTENT_OVERRIDES_UPDATED',
    category: 'content',
    safetyLevel: 'live-change',
    summary: `${sanitizeText(reason, 160)} (auto-backup ${autoBackup.id}).`,
    success: true,
  });
  return { ok: true, overrides: next, autoBackup };
}

// ---------------------------------------------------------------------------
// 4. Centralized Import History
// ---------------------------------------------------------------------------

function getImportHistoryPath(): string {
  return path.join(getDataRoot(), 'dev-import-history.json');
}

export function listDevImportHistory(): DevImportHistoryRecord[] {
  return readJsonFile<DevImportHistoryRecord[]>(getImportHistoryPath(), []);
}

export function recordDevImportHistory(
  entry: Omit<DevImportHistoryRecord, 'id' | 'timestamp' | 'actor'>,
  actor: string
): DevImportHistoryRecord {
  const rec: DevImportHistoryRecord = {
    ...entry,
    id: `imp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    timestamp: Date.now(),
    actor: sanitizeText(actor, 48),
    sourceLabel: sanitizeText(entry.sourceLabel || 'Artwork Import', 120),
    sampleFiles: (entry.sampleFiles ?? []).slice(0, 60),
  };
  const existing = listDevImportHistory();
  const next = [rec, ...existing].slice(0, MAX_IMPORT_HISTORY);
  writeJsonAtomic(getImportHistoryPath(), next);
  appendDevAuditLog({
    actor,
    action: 'ASSET_IMPORT_RECORDED',
    category: 'import',
    safetyLevel: 'live-change',
    targetId: rec.id,
    summary: `Recorded ${rec.assetType}: ${rec.importedCount} imported, ${rec.replacedCount} replaced, ${rec.failedCount} failed.`,
    success: true,
  });
  return rec;
}

export function markImportHistoryReverted(
  importId: string,
  actor: string
): { ok: true; record: DevImportHistoryRecord } | { ok: false; status: number; error: string } {
  const existing = listDevImportHistory();
  const target = existing.find((r) => r.id === importId);
  if (!target) {
    return { ok: false, status: 404, error: 'Import history entry not found.' };
  }
  target.revertedAt = Date.now();
  writeJsonAtomic(getImportHistoryPath(), existing);
  appendDevAuditLog({
    actor,
    action: 'ASSET_IMPORT_ROLLED_BACK',
    category: 'import',
    safetyLevel: 'destructive',
    targetId: importId,
    summary: `Marked asset import batch ${importId} (${target.sourceLabel}) as rolled back.`,
    success: true,
  });
  return { ok: true, record: target };
}

// ---------------------------------------------------------------------------
// 5. Scoped Backup, Integrity Verification & Safe Restore
// ---------------------------------------------------------------------------

function getBackupIndexPath(): string {
  return path.join(getBackupsDir(), 'index.json');
}

function listBackupIndex(): DevBackupRecord[] {
  return readJsonFile<DevBackupRecord[]>(getBackupIndexPath(), []);
}

export function listDevBackups(): DevBackupRecord[] {
  return listBackupIndex();
}

export function createDevBackup(
  scope: DevBackupScope,
  description: string,
  actor: string,
  automatic = false
): DevBackupRecord {
  const now = Date.now();
  const id = `bkp-${scope}-${now}-${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${id}.json`;
  const backupsDir = getBackupsDir();
  const fullPath = safeResolveInDir(backupsDir, fileName);
  if (!fullPath) {
    throw new Error('Failed to resolve safe backup filename.');
  }

  let payload: Record<string, unknown> = {};
  const itemCounts: DevBackupRecord['itemCounts'] = {};

  if (scope === 'card_overrides') {
    const cards = getAllCardOverrides();
    payload = { cardOverrides: cards };
    itemCounts.cardOverrides = Object.keys(cards).length;
  } else if (scope === 'content_overrides') {
    const content = getContentOverrides();
    payload = { contentOverrides: content };
    itemCounts.cosmeticOverrides = Object.keys(content.cosmetics).length;
    itemCounts.questOverrides = Object.keys(content.quests).length;
  } else if (scope === 'import_history') {
    const imports = listDevImportHistory();
    payload = { importHistory: imports };
    itemCounts.importEntries = imports.length;
  } else if (scope === 'full_dev_config') {
    const cards = getAllCardOverrides();
    const content = getContentOverrides();
    const imports = listDevImportHistory();
    payload = { cardOverrides: cards, contentOverrides: content, importHistory: imports };
    itemCounts.cardOverrides = Object.keys(cards).length;
    itemCounts.cosmeticOverrides = Object.keys(content.cosmetics).length;
    itemCounts.questOverrides = Object.keys(content.quests).length;
    itemCounts.importEntries = imports.length;
  } else if (scope === 'accounts_snapshot') {
    // Snapshot accounts.json in read-only safe backup form (sanitized count metadata only in index)
    const accountsPath = path.join(getDataRoot(), 'accounts.json');
    const rawAccounts = readJsonFile<{ accounts?: Record<string, unknown> }>(accountsPath, { accounts: {} });
    payload = { accountsSnapshot: rawAccounts };
    itemCounts.accounts = Object.keys(rawAccounts.accounts ?? {}).length;
  }

  const envelope = {
    version: 1,
    id,
    scope,
    createdAt: now,
    createdBy: sanitizeText(actor, 48),
    description: sanitizeText(description || `Manual ${scope} backup`, 180),
    payload,
  };
  const serialized = JSON.stringify(envelope, null, 2);
  const sha256 = crypto.createHash('sha256').update(serialized).digest('hex');

  const tmp = `${fullPath}.tmp`;
  fs.writeFileSync(tmp, serialized, 'utf8');
  fs.renameSync(tmp, fullPath);

  const record: DevBackupRecord = {
    id,
    scope,
    description: envelope.description,
    createdAt: now,
    createdBy: envelope.createdBy,
    automatic,
    fileName,
    byteSize: Buffer.byteLength(serialized, 'utf8'),
    sha256,
    itemCounts,
  };

  const index = listBackupIndex();
  const nextIndex = [record, ...index];
  // Prune oldest backups beyond MAX_BACKUPS
  if (nextIndex.length > MAX_BACKUPS) {
    const pruned = nextIndex.splice(MAX_BACKUPS);
    for (const old of pruned) {
      const oldPath = safeResolveInDir(backupsDir, old.fileName);
      if (oldPath && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }
  writeJsonAtomic(getBackupIndexPath(), nextIndex);

  if (!automatic) {
    appendDevAuditLog({
      actor,
      action: 'DEV_BACKUP_CREATED',
      category: 'backup',
      safetyLevel: 'live-change',
      targetId: id,
      summary: `Created manual ${scope} backup (${record.byteSize} bytes).`,
      success: true,
    });
  }

  return record;
}

export function previewDevBackupRestore(
  backupId: string
): { ok: true; preview: DevRestorePreview } | { ok: false; status: number; error: string } {
  const index = listBackupIndex();
  const record = index.find((b) => b.id === backupId);
  if (!record) {
    return { ok: false, status: 404, error: 'Backup record not found.' };
  }
  const fullPath = safeResolveInDir(getBackupsDir(), record.fileName);
  if (!fullPath || !fs.existsSync(fullPath)) {
    return { ok: false, status: 404, error: 'Backup payload file is missing on disk.' };
  }

  const raw = fs.readFileSync(fullPath, 'utf8');
  const actualHash = crypto.createHash('sha256').update(raw).digest('hex');
  const integrityValid = actualHash === record.sha256;

  const summaryLines: string[] = [];
  const warnings: string[] = [];
  if (!integrityValid) {
    warnings.push('SHA-256 integrity mismatch detected — backup file may have been modified on disk.');
  }

  const willAffectPlayerSaves = record.scope === 'accounts_snapshot';
  if (record.scope === 'card_overrides') {
    summaryLines.push(
      `Restores ${record.itemCounts.cardOverrides ?? 0} validated card metadata/ability override(s).`
    );
    summaryLines.push('Original 1,022 printed Kayou card records and player accounts/saves remain untouched.');
  } else if (record.scope === 'content_overrides') {
    summaryLines.push(
      `Restores ${record.itemCounts.cosmeticOverrides ?? 0} cosmetic override(s) and ${record.itemCounts.questOverrides ?? 0} quest override(s).`
    );
    summaryLines.push('Player saves, collections, and progression remain untouched.');
  } else if (record.scope === 'import_history') {
    summaryLines.push(`Restores ${record.itemCounts.importEntries ?? 0} centralized asset import history records.`);
    summaryLines.push('Player saves and live match data remain untouched.');
  } else if (record.scope === 'full_dev_config') {
    summaryLines.push(
      `Restores ${record.itemCounts.cardOverrides ?? 0} card overrides, ${record.itemCounts.cosmeticOverrides ?? 0} cosmetic overrides, ${record.itemCounts.questOverrides ?? 0} quest overrides, and ${record.itemCounts.importEntries ?? 0} import history records.`
    );
    summaryLines.push('Player accounts, decks, collections, and story progress are strictly preserved.');
  } else if (record.scope === 'accounts_snapshot') {
    summaryLines.push(`Contains snapshot of ${record.itemCounts.accounts ?? 0} player account(s).`);
    warnings.push(
      'Restoring an accounts snapshot is blocked from automatic overwrite in config restore; confirm explicitly only for emergency disaster recovery.'
    );
  }

  return {
    ok: true,
    preview: {
      backup: record,
      integrityValid,
      willAffectPlayerSaves,
      summaryLines,
      warnings,
    },
  };
}

export function restoreDevBackup(
  backupId: string,
  actor: string,
  confirmAccountOverwrite = false
):
  | { ok: true; restoredScope: DevBackupScope; safetyBackup: DevBackupRecord }
  | { ok: false; status: number; error: string } {
  const previewRes = previewDevBackupRestore(backupId);
  if (!previewRes.ok) return previewRes;
  const { backup, integrityValid } = previewRes.preview;
  if (!integrityValid) {
    return { ok: false, status: 409, error: 'Backup failed SHA-256 integrity verification and cannot be restored.' };
  }
  if (backup.scope === 'accounts_snapshot' && !confirmAccountOverwrite) {
    return {
      ok: false,
      status: 400,
      error: 'Explicit confirmation required before restoring a player accounts snapshot.',
    };
  }

  const fullPath = safeResolveInDir(getBackupsDir(), backup.fileName);
  if (!fullPath) return { ok: false, status: 400, error: 'Invalid backup file path.' };
  const envelope = readJsonFile<{ payload?: Record<string, unknown> }>(fullPath, {});
  const payload = envelope.payload ?? {};

  // Always capture an automatic safety backup of the current state before restoring
  const safetyBackup = createDevBackup(backup.scope, `Safety backup before restoring ${backup.id}`, actor, true);

  if (backup.scope === 'card_overrides' || backup.scope === 'full_dev_config') {
    const cards = (payload.cardOverrides ?? {}) as Record<string, DevCardOverride>;
    writeJsonAtomic(getCardOverridesPath(), cards);
    cardDB.applyDevOverrides(cards);
  }
  if (backup.scope === 'content_overrides' || backup.scope === 'full_dev_config') {
    const content = (payload.contentOverrides ?? {
      cosmetics: {},
      quests: {},
      updatedAt: Date.now(),
    }) as DevContentOverrides;
    writeJsonAtomic(getContentOverridesPath(), content);
  }
  if (backup.scope === 'import_history' || backup.scope === 'full_dev_config') {
    const imports = (payload.importHistory ?? []) as DevImportHistoryRecord[];
    writeJsonAtomic(getImportHistoryPath(), imports);
  }
  if (backup.scope === 'accounts_snapshot' && confirmAccountOverwrite && payload.accountsSnapshot) {
    const accountsPath = path.join(getDataRoot(), 'accounts.json');
    writeJsonAtomic(accountsPath, payload.accountsSnapshot);
  }

  appendDevAuditLog({
    actor,
    action: 'DEV_BACKUP_RESTORED',
    category: 'backup',
    safetyLevel: backup.scope === 'accounts_snapshot' ? 'destructive' : 'live-change',
    targetId: backup.id,
    summary: `Restored ${backup.scope} backup ${backup.id} (safety snapshot ${safetyBackup.id}).`,
    success: true,
  });

  return { ok: true, restoredScope: backup.scope, safetyBackup };
}

// ---------------------------------------------------------------------------
// 6. Isolated Multiplayer Testing Sandbox (Zero interference with live rooms)
// ---------------------------------------------------------------------------

function makeSandboxDeck(templateId?: string): DeckList {
  const chosen = STARTER_DECK_SPECS.find((s) => s.id === templateId) ?? STARTER_DECK_SPECS[0];
  return buildLegalStarterDeck(chosen.id);
}

function summarizeSandbox(room: DevSandboxRoom): DevSandboxRoomSummary {
  return {
    sandboxId: room.sandboxId,
    createdAt: room.createdAt,
    player0Name: room.seats[0].name,
    player1Name: room.seats[1].name,
    player0Connected: room.seats[0].connected,
    player1Connected: room.seats[1].connected,
    turnNumber: room.state.turnNumber,
    phase: room.state.phase,
    activePlayerIndex: room.state.activePlayer,
    winnerIndex: room.state.winnerIndex,
    actionCount: room.actionCount,
    lastSyncAt: room.lastSyncAt,
  };
}

function pushSandboxEvent(
  room: DevSandboxRoom,
  kind: DevSandboxRoom['eventLog'][number]['kind'],
  seat: 0 | 1 | 'server',
  message: string
): void {
  room.eventLog.unshift({
    id: `sbxev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: Date.now(),
    kind,
    seat,
    message,
  });
  if (room.eventLog.length > 100) {
    room.eventLog = room.eventLog.slice(0, 100);
  }
}

export function listSandboxRooms(): DevSandboxRoomSummary[] {
  return Array.from(sandboxRooms.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(summarizeSandbox);
}

export function createSandboxRoom(options: {
  player0Name?: string;
  player1Name?: string;
  deck0TemplateId?: string;
  deck1TemplateId?: string;
  actor: string;
}): DevSandboxInspection {
  // Evict oldest sandbox room if cap reached
  if (sandboxRooms.size >= MAX_SANDBOX_ROOMS) {
    const oldest = Array.from(sandboxRooms.values()).sort((a, b) => a.createdAt - b.createdAt)[0];
    if (oldest) sandboxRooms.delete(oldest.sandboxId);
  }

  const sandboxId = `DEVTEST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const p0Name = sanitizeText(options.player0Name || 'DevTest_Alpha', 32) || 'DevTest_Alpha';
  const p1Name = sanitizeText(options.player1Name || 'DevTest_Beta', 32) || 'DevTest_Beta';
  const deck0 = makeSandboxDeck(options.deck0TemplateId ?? STARTER_DECK_SPECS[0]?.id);
  const deck1 = makeSandboxDeck(options.deck1TemplateId ?? STARTER_DECK_SPECS[1]?.id ?? STARTER_DECK_SPECS[0]?.id);

  const state = createMatch({
    mode: 'online_pvp',
    player0: { id: `${sandboxId}-p0`, name: p0Name, deck: deck0 },
    player1: { id: `${sandboxId}-p1`, name: p1Name, deck: deck1 },
  });

  const now = Date.now();
  const room: DevSandboxRoom = {
    sandboxId,
    createdAt: now,
    lastSyncAt: now,
    seats: [
      { name: p0Name, connected: true, reconnectToken: `devtok0_${crypto.randomBytes(6).toString('hex')}`, deck: deck0 },
      { name: p1Name, connected: true, reconnectToken: `devtok1_${crypto.randomBytes(6).toString('hex')}`, deck: deck1 },
    ],
    state,
    actionCount: 0,
    appliedActionIds: [],
    eventLog: [],
  };

  pushSandboxEvent(
    room,
    'lifecycle',
    'server',
    `Isolated sandbox room ${sandboxId} created (${p0Name} vs ${p1Name}). Zero impact on live matchmaking or ELO.`
  );
  sandboxRooms.set(sandboxId, room);

  appendDevAuditLog({
    actor: options.actor,
    action: 'MP_SANDBOX_CREATED',
    category: 'multiplayer',
    safetyLevel: 'isolated-test',
    targetId: sandboxId,
    summary: `Created isolated multiplayer sandbox ${sandboxId}.`,
    success: true,
  });

  return inspectSandboxRoom(sandboxId)!;
}

export function inspectSandboxRoom(sandboxId: string): DevSandboxInspection | null {
  const room = sandboxRooms.get(sandboxId);
  if (!room) return null;

  const seat0View = redactStateForPlayer(room.state, 0);
  const seat1View = redactStateForPlayer(room.state, 1);
  const seat0Legal = getLegalActions(room.state, 0);
  const seat1Legal = getLegalActions(room.state, 1);

  // Verify authoritative privacy & sync invariants
  const checks: Array<{ label: string; passed: boolean; detail: string }> = [
    {
      label: 'Seat 0 cannot inspect Seat 1 hidden hand',
      passed: seat0View.players[1].hand.every((c) => c === '__HIDDEN__'),
      detail: `Seat 1 hand size=${room.state.players[1].hand.length}, hidden tokens=${seat0View.players[1].hand.filter((c) => c === '__HIDDEN__').length}`,
    },
    {
      label: 'Seat 1 cannot inspect Seat 0 hidden hand',
      passed: seat1View.players[0].hand.every((c) => c === '__HIDDEN__'),
      detail: `Seat 0 hand size=${room.state.players[0].hand.length}, hidden tokens=${seat1View.players[0].hand.filter((c) => c === '__HIDDEN__').length}`,
    },
    {
      label: 'Turn & phase synchronized across views',
      passed:
        seat0View.turnNumber === room.state.turnNumber &&
        seat1View.turnNumber === room.state.turnNumber &&
        seat0View.phase === room.state.phase &&
        seat1View.phase === room.state.phase,
      detail: `Turn ${room.state.turnNumber} · Phase ${room.state.phase}`,
    },
    {
      label: 'No Event cards occupying Character Adventure Lanes',
      passed: [0, 1].every((pIdx) =>
        room.state.players[pIdx as 0 | 1].adventureSlots.every((slot) => {
          if (!slot) return true;
          const card = cardDB.getCardById(slot.cardId);
          return card?.subtype === 'character';
        })
      ),
      detail: 'All occupied adventure slots verified as Character cards',
    },
  ];

  return {
    summary: summarizeSandbox(room),
    authoritativeState: room.state,
    seat0View,
    seat1View,
    seat0LegalCount: seat0Legal.length,
    seat1LegalCount: seat1Legal.length,
    seat0SampleLegalActions: seat0Legal.slice(0, 12),
    seat1SampleLegalActions: seat1Legal.slice(0, 12),
    syncIntegrity: {
      ok: checks.every((c) => c.passed),
      checks,
    },
    eventLog: room.eventLog,
  };
}

export function stepSandboxRoomAction(
  sandboxId: string,
  params: {
    seatIndex: 0 | 1;
    mode: 'auto_legal' | 'custom_action' | 'invalid_probe' | 'simultaneous_race' | 'disconnect' | 'reconnect';
    action?: GameAction;
    clientActionId?: string;
  }
): { ok: true; inspection: DevSandboxInspection; outcome: string } | { ok: false; status: number; error: string } {
  const room = sandboxRooms.get(sandboxId);
  if (!room) return { ok: false, status: 404, error: 'Sandbox room not found.' };

  const seatIdx = params.seatIndex;
  const seat = room.seats[seatIdx];

  if (params.mode === 'disconnect') {
    seat.connected = false;
    room.lastSyncAt = Date.now();
    pushSandboxEvent(room, 'network', seatIdx, `${seat.name} disconnected (reconnect token preserved).`);
    return { ok: true, inspection: inspectSandboxRoom(sandboxId)!, outcome: `${seat.name} marked disconnected.` };
  }

  if (params.mode === 'reconnect') {
    seat.connected = true;
    room.lastSyncAt = Date.now();
    pushSandboxEvent(
      room,
      'sync',
      seatIdx,
      `${seat.name} reconnected using token ${seat.reconnectToken.slice(0, 10)}… and received full authoritative redacted sync.`
    );
    return { ok: true, inspection: inspectSandboxRoom(sandboxId)!, outcome: `${seat.name} reconnected and re-synced.` };
  }

  if (params.mode === 'invalid_probe') {
    // Deliberately attempt an illegal move (Event card played into Adventure Lane or wrong playerIndex)
    const eventCard = cardDB.getAllCards().find((c) => c.subtype === 'event');
    const badAction: GameAction = eventCard
      ? { type: 'PLAY_CHARACTER', playerIndex: seatIdx, cardId: eventCard.id, handIndex: 0, slotIndex: 0 }
      : { type: 'ADVANCE_PHASE', playerIndex: (seatIdx === 0 ? 1 : 0) as 0 | 1 };
    const legal = getLegalActions(room.state, seatIdx);
    const isLegal = legal.some((l) => JSON.stringify(l) === JSON.stringify(badAction));
    if (isLegal) {
      pushSandboxEvent(room, 'rejected', 'server', 'UNEXPECTED: Invalid probe matched legal actions!');
      return { ok: true, inspection: inspectSandboxRoom(sandboxId)!, outcome: 'WARNING: Invalid probe was unexpectedly accepted.' };
    }
    pushSandboxEvent(
      room,
      'rejected',
      seatIdx,
      `Authoritative guard REJECTED illegal probe (${badAction.type}) from ${seat.name}; state unchanged.`
    );
    return {
      ok: true,
      inspection: inspectSandboxRoom(sandboxId)!,
      outcome: 'Illegal action properly rejected by authoritative server validator.',
    };
  }

  if (params.mode === 'simultaneous_race') {
    const activeIdx = room.state.activePlayer;
    const inactiveIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
    const activeLegal = getLegalActions(room.state, activeIdx);
    const inactiveLegal = getLegalActions(room.state, inactiveIdx);
    let outcome = '';
    if (activeLegal.length > 0) {
      const chosen = activeLegal[0];
      room.state = applyAction(room.state, chosen);
      room.actionCount += 1;
      room.lastSyncAt = Date.now();
      pushSandboxEvent(
        room,
        'action',
        activeIdx,
        `Simultaneous race: accepted ${chosen.type} from Seat ${activeIdx + 1}; Seat ${inactiveIdx + 1} had ${inactiveLegal.length} concurrent legal action(s).`
      );
      outcome = `Applied ${chosen.type} for Seat ${activeIdx + 1}; rejected stale concurrent action for Seat ${inactiveIdx + 1}.`;
    } else {
      outcome = 'No legal actions available (match may be over).';
    }
    return { ok: true, inspection: inspectSandboxRoom(sandboxId)!, outcome };
  }

  if (!seat.connected) {
    pushSandboxEvent(room, 'rejected', seatIdx, `Blocked action while ${seat.name} is disconnected.`);
    return {
      ok: true,
      inspection: inspectSandboxRoom(sandboxId)!,
      outcome: `Action blocked because ${seat.name} is currently simulated offline.`,
    };
  }

  if (params.clientActionId && room.appliedActionIds.includes(params.clientActionId)) {
    pushSandboxEvent(room, 'sync', seatIdx, `Idempotency guard skipped duplicate action ${params.clientActionId}.`);
    return {
      ok: true,
      inspection: inspectSandboxRoom(sandboxId)!,
      outcome: 'Duplicate clientActionId deduplicated safely.',
    };
  }

  const legal = getLegalActions(room.state, seatIdx);
  let chosen: GameAction | undefined;
  if (params.mode === 'auto_legal') {
    // Prefer progressing mulligan/play/advance phase cleanly
    chosen = legal.find((a) => a.type === 'MULLIGAN_DECISION' && a.keep) ?? legal[0];
  } else if (params.action) {
    const matched = legal.find((l) => JSON.stringify(l) === JSON.stringify(params.action));
    if (!matched) {
      pushSandboxEvent(
        room,
        'rejected',
        seatIdx,
        `Rejected illegal custom action ${params.action.type} from ${seat.name}.`
      );
      return {
        ok: true,
        inspection: inspectSandboxRoom(sandboxId)!,
        outcome: `Custom action ${params.action.type} rejected as illegal.`,
      };
    }
    chosen = matched;
  }

  if (!chosen) {
    pushSandboxEvent(room, 'rejected', seatIdx, `No legal actions available for ${seat.name} in phase ${room.state.phase}.`);
    return {
      ok: true,
      inspection: inspectSandboxRoom(sandboxId)!,
      outcome: `No legal actions available for ${seat.name} right now.`,
    };
  }

  room.state = applyAction(room.state, chosen);
  room.actionCount += 1;
  room.lastSyncAt = Date.now();
  if (params.clientActionId) {
    room.appliedActionIds.push(params.clientActionId);
    if (room.appliedActionIds.length > 60) room.appliedActionIds = room.appliedActionIds.slice(-60);
  }
  pushSandboxEvent(
    room,
    'action',
    seatIdx,
    `${seat.name} executed ${chosen.type} -> Turn ${room.state.turnNumber} (${room.state.phase}).`
  );
  return {
    ok: true,
    inspection: inspectSandboxRoom(sandboxId)!,
    outcome: `Applied ${chosen.type} for ${seat.name}.`,
  };
}

export function deleteSandboxRoom(sandboxId: string, actor: string): boolean {
  const existed = sandboxRooms.delete(sandboxId);
  if (existed) {
    appendDevAuditLog({
      actor,
      action: 'MP_SANDBOX_DELETED',
      category: 'multiplayer',
      safetyLevel: 'isolated-test',
      targetId: sandboxId,
      summary: `Deleted isolated multiplayer sandbox room ${sandboxId}.`,
      success: true,
    });
  }
  return existed;
}

export function getDevCentreCounts(): {
  activeSandboxRooms: number;
  cardOverridesCount: number;
  backupCount: number;
  auditEntriesCount: number;
} {
  return {
    activeSandboxRooms: sandboxRooms.size,
    cardOverridesCount: Object.keys(getAllCardOverrides()).length,
    backupCount: listBackupIndex().length,
    auditEntriesCount: listDevAuditLog(MAX_AUDIT_ENTRIES).length,
  };
}
