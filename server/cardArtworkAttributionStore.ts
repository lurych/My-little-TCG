import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RecoverySourceAttributionRecord } from '../types/cardArtworkRecovery.ts';
import { getResolvedDataRoot } from './cardLibraryStorage.ts';

interface StoredAttributionLedger {
  updatedAt: number;
  recordsByCardId: Record<string, RecoverySourceAttributionRecord>;
}

function getRecoveryDir(): string {
  const dir = path.join(getResolvedDataRoot(), 'card-library-recovery');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getAttributionLedgerPath(): string {
  return path.join(getRecoveryDir(), 'attribution-records.json');
}

function writeFileAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function loadRecoveryAttributionMap(): Record<string, RecoverySourceAttributionRecord> {
  try {
    const filePath = getAttributionLedgerPath();
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<StoredAttributionLedger>;
    if (!parsed || typeof parsed.recordsByCardId !== 'object' || !parsed.recordsByCardId) {
      return {};
    }
    return parsed.recordsByCardId;
  } catch {
    return {};
  }
}

export function saveRecoveryAttributionRecord(record: RecoverySourceAttributionRecord): void {
  const current = loadRecoveryAttributionMap();
  current[record.cardId] = record;
  const payload: StoredAttributionLedger = {
    updatedAt: Date.now(),
    recordsByCardId: current,
  };
  writeFileAtomic(getAttributionLedgerPath(), JSON.stringify(payload, null, 2));
}

export function saveRecoveryAttributionMap(records: Record<string, RecoverySourceAttributionRecord>): void {
  const payload: StoredAttributionLedger = {
    updatedAt: Date.now(),
    recordsByCardId: records,
  };
  writeFileAtomic(getAttributionLedgerPath(), JSON.stringify(payload, null, 2));
}

export function mergeRestoredRecoveryAttributionMap(
  incoming: Record<string, RecoverySourceAttributionRecord>,
  overwriteExisting: boolean
): number {
  const current = loadRecoveryAttributionMap();
  let merged = 0;
  for (const [cardId, rec] of Object.entries(incoming || {})) {
    if (!cardId || !rec || typeof rec !== 'object') continue;
    if (!current[cardId] || overwriteExisting) {
      current[cardId] = rec;
      merged++;
    }
  }
  if (merged > 0) {
    saveRecoveryAttributionMap(current);
  }
  return merged;
}
