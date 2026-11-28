import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  PlaytestConnectionDiagnostics,
  PlaytestReportCategory,
  PlaytestReportPayload,
} from '../data/playtestConfig.ts';

export interface StoredPlaytestReport {
  id: string;
  category: PlaytestReportCategory;
  title: string;
  details: string;
  stepsToReproduce?: string;
  rating?: number;
  contactNote?: string;
  reporterUserId: string | null;
  reporterDisplayName: string;
  diagnostics?: PlaytestConnectionDiagnostics;
  createdAt: number;
}

interface PlaytestDatabaseShape {
  reports: StoredPlaytestReport[];
}

const MAX_STORED_REPORTS = 5000;
let customPlaytestDataDir: string | null = null;
let reportsCache: PlaytestDatabaseShape | null = null;

function getReportPaths(): { dir: string; file: string } {
  const envDir = process.env.LOE_DATA_DIR ? path.resolve(process.env.LOE_DATA_DIR) : null;
  const dir = customPlaytestDataDir ?? envDir ?? path.resolve(process.cwd(), '.data');
  return { dir, file: path.join(dir, 'playtest-reports.json') };
}

export function setPlaytestStoreDataDirForTests(dir: string | null): void {
  customPlaytestDataDir = dir;
  reportsCache = null;
}

function ensureReportsLoaded(): PlaytestDatabaseShape {
  if (reportsCache) return reportsCache;
  const { dir, file } = getReportPaths();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<PlaytestDatabaseShape>;
      reportsCache = {
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      };
    } else {
      reportsCache = { reports: [] };
      persistReports(reportsCache);
    }
  } catch (err) {
    console.error('[PlaytestStore] Failed reading playtest reports, resetting empty file:', err);
    reportsCache = { reports: [] };
  }
  return reportsCache;
}

function persistReports(data: PlaytestDatabaseShape): void {
  const { dir, file } = getReportPaths();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpFile = `${file}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

function containsSensitiveSecretPattern(text: string): boolean {
  return /\bBearer\s+[a-f0-9]{32,}\b/i.test(text) || /\bloe_session=/i.test(text);
}

function sanitizeDiagnostics(raw: unknown): PlaytestConnectionDiagnostics | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const d = raw as Record<string, unknown>;
  const roomRaw = typeof d.roomCode === 'string' ? d.roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
  const latencyRaw = typeof d.serverHealthLatencyMs === 'number' && Number.isFinite(d.serverHealthLatencyMs)
    ? Math.max(0, Math.min(60_000, Math.round(d.serverHealthLatencyMs)))
    : null;
  return {
    playtestVersion: sanitizeText(d.playtestVersion, 48) || 'unknown',
    currentScreen: sanitizeText(d.currentScreen, 48) || 'unknown',
    wsStatus: d.wsStatus ? sanitizeText(d.wsStatus, 32) : undefined,
    wsDetail: d.wsDetail ? sanitizeText(d.wsDetail, 120) : undefined,
    roomCode: roomRaw || null,
    navigatorOnline: Boolean(d.navigatorOnline),
    viewport: d.viewport ? sanitizeText(d.viewport, 24) : undefined,
    userAgentShort: d.userAgentShort ? sanitizeText(d.userAgentShort, 180) : undefined,
    serverHealthOk: typeof d.serverHealthOk === 'boolean' ? d.serverHealthOk : null,
    serverHealthLatencyMs: latencyRaw,
    clientTimestamp:
      typeof d.clientTimestamp === 'number' && Number.isFinite(d.clientTimestamp)
        ? Math.round(d.clientTimestamp)
        : Date.now(),
  };
}

export function submitPlaytestReport(params: {
  payload: Partial<PlaytestReportPayload>;
  reporterUserId: string | null;
  reporterDisplayName: string;
}): { ok: true; reportId: string; createdAt: number } | { ok: false; status: number; error: string } {
  const raw = params.payload;
  if (!raw || typeof raw !== 'object') {
    return { ok: false, status: 400, error: 'Invalid playtest report payload.' };
  }

  const category: PlaytestReportCategory | null =
    raw.category === 'bug' || raw.category === 'feedback' || raw.category === 'multiplayer_connection'
      ? raw.category
      : null;
  if (!category) {
    return { ok: false, status: 400, error: 'Choose a valid report category.' };
  }

  const title = sanitizeText(raw.title, 120);
  if (title.length < 4) {
    return { ok: false, status: 400, error: 'Please enter a short summary (at least 4 characters).' };
  }

  const details = sanitizeText(raw.details, 2000);
  if (details.length < 10) {
    return { ok: false, status: 400, error: 'Please describe the issue or feedback (at least 10 characters).' };
  }

  const stepsToReproduce = sanitizeText(raw.stepsToReproduce, 1000);
  const contactNote = sanitizeText(raw.contactNote, 120);

  if (
    containsSensitiveSecretPattern(title) ||
    containsSensitiveSecretPattern(details) ||
    containsSensitiveSecretPattern(stepsToReproduce)
  ) {
    return { ok: false, status: 400, error: 'Do not include session tokens or cookies inside reports.' };
  }

  let rating: number | undefined;
  if (raw.rating !== undefined && raw.rating !== null) {
    if (typeof raw.rating !== 'number' || !Number.isInteger(raw.rating) || raw.rating < 1 || raw.rating > 5) {
      return { ok: false, status: 400, error: 'Rating must be between 1 and 5.' };
    }
    rating = raw.rating;
  }

  const db = ensureReportsLoaded();
  const now = Date.now();
  const report: StoredPlaytestReport = {
    id: `rep_${crypto.randomUUID()}`,
    category,
    title,
    details,
    stepsToReproduce: stepsToReproduce || undefined,
    rating,
    contactNote: contactNote || undefined,
    reporterUserId: params.reporterUserId,
    reporterDisplayName: sanitizeText(params.reporterDisplayName, 40) || 'Guest',
    diagnostics: sanitizeDiagnostics(raw.diagnostics),
    createdAt: now,
  };

  db.reports = [...db.reports, report].slice(-MAX_STORED_REPORTS);
  persistReports(db);
  return { ok: true, reportId: report.id, createdAt: now };
}
