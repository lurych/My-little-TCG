import type {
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
import type { GameAction } from '../types/game.ts';

// Developer session bearer token is stored STRICTLY in memory — never localStorage or sessionStorage.
let devSessionToken: string | null = null;

export function getInMemoryDevToken(): string | null {
  return devSessionToken;
}

export function setInMemoryDevToken(token: string | null): void {
  devSessionToken = token;
}

async function devFetch<T>(
  url: string,
  options: { method?: string; body?: unknown; skipAuthHeader?: boolean } = {}
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (!options.skipAuthHeader && devSessionToken) {
      headers['X-Dev-Token'] = devSessionToken;
    }

    const res = await fetch(url, {
      method: options.method ?? 'GET',
      cache: 'no-store',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      if (res.status === 401 && devSessionToken) {
        // Token expired or revoked server-side
        devSessionToken = null;
      }
      return {
        ok: false,
        status: res.status,
        error: typeof json.error === 'string' ? json.error : `Server returned HTTP ${res.status}`,
      };
    }
    return { ok: true, data: json as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network request failed.',
    };
  }
}

export async function fetchPublicCardOverrides(): Promise<{
  overrides: Record<string, DevCardOverride>;
  contentOverrides: DevContentOverrides;
} | null> {
  const res = await devFetch<{
    overrides: Record<string, DevCardOverride>;
    contentOverrides: DevContentOverrides;
  }>('/api/config/card-overrides', { skipAuthHeader: true });
  return res.ok ? res.data : null;
}

export async function fetchDevAuthStatus() {
  return devFetch<DevAuthStatus>('/api/dev/auth/status');
}

export async function claimDevPasscode(passcode: string, actorLabel: string) {
  const res = await devFetch<{ ok: true; token: string; actorLabel: string; expiresAt: number }>(
    '/api/dev/auth/claim',
    { method: 'POST', body: { passcode, actorLabel }, skipAuthHeader: true }
  );
  if (res.ok) {
    setInMemoryDevToken(res.data.token);
  }
  return res;
}

export async function loginDevSession(passcode: string, actorLabel?: string) {
  const res = await devFetch<{ ok: true; token: string; actorLabel: string; expiresAt: number }>(
    '/api/dev/auth/login',
    { method: 'POST', body: { passcode, actorLabel }, skipAuthHeader: true }
  );
  if (res.ok) {
    setInMemoryDevToken(res.data.token);
  }
  return res;
}

export async function logoutDevSession() {
  await devFetch('/api/dev/auth/logout', { method: 'POST' });
  setInMemoryDevToken(null);
}

export async function rotateDevPasscode(currentPasscode: string, newPasscode: string) {
  return devFetch<{ ok: true }>('/api/dev/auth/rotate-passcode', {
    method: 'POST',
    body: { currentPasscode, newPasscode },
  });
}

export async function fetchDevCardOverrides() {
  return devFetch<{ overrides: Record<string, DevCardOverride> }>('/api/dev/cards/overrides');
}

export async function saveDevCardOverride(cardId: string, patch: Partial<DevCardOverride>) {
  return devFetch<{
    ok: true;
    override: DevCardOverride;
    autoBackup: DevBackupRecord;
    overrides: Record<string, DevCardOverride>;
  }>(`/api/dev/cards/overrides/${encodeURIComponent(cardId)}`, {
    method: 'PUT',
    body: patch,
  });
}

export async function revertDevCardOverride(cardId: string) {
  return devFetch<{
    ok: true;
    removed: boolean;
    autoBackup: DevBackupRecord;
    overrides: Record<string, DevCardOverride>;
  }>(`/api/dev/cards/overrides/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
  });
}

export async function fetchDevContentOverrides() {
  return devFetch<{ overrides: DevContentOverrides }>('/api/dev/content/overrides');
}

export async function saveDevContentOverrides(payload: {
  cosmetics?: DevContentOverrides['cosmetics'];
  quests?: DevContentOverrides['quests'];
  reason?: string;
}) {
  return devFetch<{
    ok: true;
    overrides: DevContentOverrides;
    autoBackup: DevBackupRecord;
  }>('/api/dev/content/overrides', {
    method: 'PUT',
    body: payload,
  });
}

export async function fetchDevBackups() {
  return devFetch<{ backups: DevBackupRecord[] }>('/api/dev/backups');
}

export async function createManualDevBackup(scope: DevBackupScope, description: string) {
  return devFetch<{ ok: true; backup: DevBackupRecord; backups: DevBackupRecord[] }>('/api/dev/backups', {
    method: 'POST',
    body: { scope, description },
  });
}

export async function previewBackupRestore(backupId: string) {
  return devFetch<{ ok: true; preview: DevRestorePreview }>(
    `/api/dev/backups/${encodeURIComponent(backupId)}/preview`
  );
}

export async function executeBackupRestore(backupId: string, confirmAccountOverwrite = false) {
  return devFetch<{
    ok: true;
    restoredScope: DevBackupScope;
    safetyBackup: DevBackupRecord;
    cardOverrides: Record<string, DevCardOverride>;
    contentOverrides: DevContentOverrides;
    backups: DevBackupRecord[];
  }>(`/api/dev/backups/${encodeURIComponent(backupId)}/restore`, {
    method: 'POST',
    body: { confirmAccountOverwrite },
  });
}

export async function fetchDevImportHistory() {
  return devFetch<{ imports: DevImportHistoryRecord[] }>('/api/dev/imports');
}

export async function recordCentralImportHistory(
  entry: Omit<DevImportHistoryRecord, 'id' | 'timestamp' | 'actor'>
) {
  return devFetch<{ ok: true; record: DevImportHistoryRecord; imports: DevImportHistoryRecord[] }>(
    '/api/dev/imports',
    { method: 'POST', body: entry }
  );
}

export async function revertCentralImportHistory(importId: string) {
  return devFetch<{ ok: true; record: DevImportHistoryRecord; imports: DevImportHistoryRecord[] }>(
    `/api/dev/imports/${encodeURIComponent(importId)}/revert`,
    { method: 'POST' }
  );
}

export async function fetchDevAuditLog(limit = 200) {
  return devFetch<{ entries: DevAuditLogEntry[] }>(`/api/dev/audit?limit=${limit}`);
}

export async function listDevSandboxes() {
  return devFetch<{ sandboxes: DevSandboxRoomSummary[] }>('/api/dev/mp/sandboxes');
}

export async function createDevSandbox(options: {
  player0Name?: string;
  player1Name?: string;
  deck0TemplateId?: string;
  deck1TemplateId?: string;
}) {
  return devFetch<{ ok: true; inspection: DevSandboxInspection; sandboxes: DevSandboxRoomSummary[] }>(
    '/api/dev/mp/sandboxes',
    { method: 'POST', body: options }
  );
}

export async function inspectDevSandbox(sandboxId: string) {
  return devFetch<{ ok: true; inspection: DevSandboxInspection }>(
    `/api/dev/mp/sandboxes/${encodeURIComponent(sandboxId)}`
  );
}

export async function stepDevSandbox(
  sandboxId: string,
  payload: {
    seatIndex: 0 | 1;
    mode: 'auto_legal' | 'custom_action' | 'invalid_probe' | 'simultaneous_race' | 'disconnect' | 'reconnect';
    action?: GameAction;
    clientActionId?: string;
  }
) {
  return devFetch<{ ok: true; inspection: DevSandboxInspection; outcome: string }>(
    `/api/dev/mp/sandboxes/${encodeURIComponent(sandboxId)}/step`,
    { method: 'POST', body: payload }
  );
}

export async function deleteDevSandbox(sandboxId: string) {
  return devFetch<{ ok: true; removed: boolean; sandboxes: DevSandboxRoomSummary[] }>(
    `/api/dev/mp/sandboxes/${encodeURIComponent(sandboxId)}`,
    { method: 'DELETE' }
  );
}

// ============================================================================
// GLOBAL CMS CLIENT API (PUBLIC SYNC + AUTHENTICATED DEV CMS)
// ============================================================================

export function getCmsAssetPreviewUrl(asset: {
  status: string;
  publicUrl: string;
  draftUrl: string;
}): string {
  if (asset.status === 'published') {
    return asset.publicUrl;
  }
  const tok = getInMemoryDevToken();
  if (!tok) return asset.publicUrl;
  const sep = asset.draftUrl.includes('?') ? '&' : '?';
  return `${asset.draftUrl}${sep}devToken=${encodeURIComponent(tok)}`;
}

export async function fetchPublicPublishedVersion() {
  return devFetch<{
    version: number;
    publishedAt: number;
    publishedBy: string;
    releaseNotes: string;
    rollbackFromVersion?: number;
    publishedCardArtworkCount?: number;
  }>('/api/content/version', { skipAuthHeader: true });
}

export async function fetchPublicPublishedCms() {
  return devFetch<import('../types/devCentre.ts').CmsPublishedBundle>('/api/content/published', {
    skipAuthHeader: true,
  });
}

/**
 * Fetches the authoritative published CMS bundle for any player (zero auth required),
 * retrying transient boot/cold-start errors and falling back to the bundled published
 * card artwork mirror (`/assets/published-cards/manifest.json`) if the live endpoint
 * returns v0 while static mirrored published scans are available.
 */
export async function fetchPublicPublishedCmsWithFallback(
  maxRetries = 2
): Promise<
  | { ok: true; data: import('../types/devCentre.ts').CmsPublishedBundle; source: 'live_api' | 'published_mirror' }
  | { ok: false; status: number; error: string }
> {
  let lastErr: { ok: false; status: number; error: string } = {
    ok: false,
    status: 0,
    error: 'Unable to fetch published game content.',
  };

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetchPublicPublishedCms();
    if (res.ok) {
      const hasPublishedCardArt = Object.keys(res.data.cardArtworks ?? {}).length > 0;
      if (res.data.version > 0 || hasPublishedCardArt) {
        return { ok: true, data: res.data, source: 'live_api' };
      }
      // Server returned v0 with no card artworks: check if a bundled published-cards mirror exists
      try {
        const mirrorRes = await fetch('/assets/published-cards/manifest.json', { cache: 'no-store' });
        if (mirrorRes.ok) {
          const mirror = (await mirrorRes.json().catch(() => null)) as Partial<
            import('../types/devCentre.ts').CmsPublishedBundle
          > | null;
          if (mirror && typeof mirror.version === 'number' && mirror.version > 0 && mirror.cardArtworks) {
            const rewrittenArtworks: Record<string, import('../types/devCentre.ts').CmsCardArtworkEntry> = {};
            for (const [cid, entry] of Object.entries(mirror.cardArtworks)) {
              const assetRec = mirror.assets?.[entry.assetId];
              const staticUrl = assetRec?.storedFileName
                ? `/assets/published-cards/${encodeURIComponent(assetRec.storedFileName)}?v=${mirror.version}-${(entry.contentHash || '').slice(0, 8)}`
                : entry.publicUrl;
              rewrittenArtworks[cid] = {
                ...entry,
                publicUrl: staticUrl,
              };
            }
            return {
              ok: true,
              source: 'published_mirror',
              data: {
                ...res.data,
                version: mirror.version,
                publishedAt: mirror.publishedAt ?? res.data.publishedAt,
                publishedBy: mirror.publishedBy ?? res.data.publishedBy,
                releaseNotes: mirror.releaseNotes ?? res.data.releaseNotes,
                assets: {
                  ...(mirror.assets ?? {}),
                  ...(res.data.assets ?? {}),
                },
                cardArtworks: rewrittenArtworks,
              },
            };
          }
        }
      } catch {
        // No mirror manifest present — return live v0 bundle cleanly
      }
      return { ok: true, data: res.data, source: 'live_api' };
    }

    lastErr = res;
    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }

  return lastErr;
}

export async function fetchDevCmsState() {
  return devFetch<import('../types/devCentre.ts').CmsDeveloperStateResponse>('/api/dev/cms/state');
}

export async function uploadDevCmsAsset(payload: {
  name: string;
  description?: string;
  category: import('../types/devCentre.ts').CmsAssetCategory;
  fileName: string;
  dataUrl: string;
  width?: number;
  height?: number;
  assignedTargetType?: import('../types/devCentre.ts').CmsAssetRecord['assignedTargetType'];
  assignedTargetId?: string;
}) {
  return devFetch<{
    ok: true;
    asset: import('../types/devCentre.ts').CmsAssetRecord;
    duplicateOf: import('../types/devCentre.ts').CmsAssetRecord | null;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>('/api/dev/cms/assets/upload', {
    method: 'POST',
    body: payload,
  });
}

export async function updateDevCmsAsset(
  assetId: string,
  patch: {
    name?: string;
    description?: string;
    category?: import('../types/devCentre.ts').CmsAssetCategory;
    assignedTargetType?: import('../types/devCentre.ts').CmsAssetRecord['assignedTargetType'] | null;
    assignedTargetId?: string | null;
    replaceDataUrl?: string;
    replaceFileName?: string;
    width?: number;
    height?: number;
    unarchive?: boolean;
  }
) {
  return devFetch<{
    ok: true;
    asset: import('../types/devCentre.ts').CmsAssetRecord;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>(`/api/dev/cms/assets/${encodeURIComponent(assetId)}`, {
    method: 'PUT',
    body: patch,
  });
}

export async function deleteOrArchiveDevCmsAsset(assetId: string) {
  return devFetch<{
    ok: true;
    mode: 'deleted_draft' | 'archived_published';
    assetId: string;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>(`/api/dev/cms/assets/${encodeURIComponent(assetId)}`, {
    method: 'DELETE',
  });
}

export async function saveDevCmsDraft(
  patch: Partial<import('../types/devCentre.ts').CmsContentMap> & { reason?: string }
) {
  return devFetch<{
    ok: true;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>('/api/dev/cms/draft', {
    method: 'PUT',
    body: patch,
  });
}

export async function discardDevCmsDraft() {
  return devFetch<{
    ok: true;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>('/api/dev/cms/draft/discard', {
    method: 'POST',
  });
}

export async function validateDevCmsDraft() {
  return devFetch<{
    ok: true;
    validation: import('../types/devCentre.ts').CmsValidationReport;
    diff: import('../types/devCentre.ts').CmsPublishDiffSummary;
  }>('/api/dev/cms/validate', {
    method: 'POST',
  });
}

export async function publishDevCmsToGame(releaseNotes: string) {
  return devFetch<{
    ok: true;
    published: import('../types/devCentre.ts').CmsPublishedBundle;
    versionRecord: import('../types/devCentre.ts').CmsPublishVersionRecord;
    diff: import('../types/devCentre.ts').CmsPublishDiffSummary;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>('/api/dev/cms/publish', {
    method: 'POST',
    body: { releaseNotes },
  });
}

export async function rollbackDevCmsVersion(version: number) {
  return devFetch<{
    ok: true;
    published: import('../types/devCentre.ts').CmsPublishedBundle;
    versionRecord: import('../types/devCentre.ts').CmsPublishVersionRecord;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>(`/api/dev/cms/rollback/${version}`, {
    method: 'POST',
  });
}

export async function uploadDevSharedCardArtwork(payload: {
  cardId: string;
  fileName: string;
  dataUrl: string;
  width?: number;
  height?: number;
  orientation?: 'portrait' | 'landscape';
  matchMethod?: import('../types/card.ts').CardArtworkMatchMethod;
  matchConfidence?: 'exact' | 'verified' | 'manual';
  verified?: boolean;
  allowReplace?: boolean;
}) {
  return devFetch<{
    ok: true;
    entry: import('../types/devCentre.ts').CmsCardArtworkEntry;
    asset: import('../types/devCentre.ts').CmsAssetRecord;
    replacedExisting: boolean;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>('/api/dev/card-artwork/upload', {
    method: 'POST',
    body: payload,
  });
}

export async function deleteDevSharedCardArtwork(cardId: string) {
  return devFetch<{
    ok: true;
    cardId: string;
    removed: boolean;
    state: import('../types/devCentre.ts').CmsDeveloperStateResponse;
  }>(`/api/dev/card-artwork/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
  });
}

export async function fetchDevCardArtworkSyncAudit() {
  return devFetch<{
    ok: true;
    report: import('../types/devCentre.ts').SharedCardArtworkSyncAuditReport;
  }>('/api/dev/card-artwork/sync-audit');
}

export async function runDevCardArtworkLivePlayerTest() {
  return devFetch<{
    ok: true;
    report: import('../types/devCentre.ts').SharedArtworkLivePlayerTestReport;
  }>('/api/dev/card-artwork/diagnostics/live-player-test', {
    method: 'POST',
  });
}

export async function fetchPublicCardArtwork(): Promise<
  | {
      ok: true;
      data: {
        version: number;
        publishedAt: number;
        cardArtworks: Record<string, import('../types/devCentre.ts').CmsCardArtworkEntry>;
      };
    }
  | { ok: false; error: string }
> {
  try {
    const res = await fetch('/api/content/card-artwork', { cache: 'no-store' });
    const data = (await res.json().catch(() => ({}))) as {
      version?: number;
      publishedAt?: number;
      cardArtworks?: Record<string, import('../types/devCentre.ts').CmsCardArtworkEntry>;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      data: {
        version: Number(data.version ?? 0),
        publishedAt: Number(data.publishedAt ?? 0),
        cardArtworks: data.cardArtworks ?? {},
      },
    };
  } catch {
    return { ok: false, error: 'Unable to reach shared card artwork server.' };
  }
}

export interface DevAccountPlaymatSummary {
  id: string;
  identifier: string;
  displayName: string;
  activePlaymatId: string;
  ownedPlaymatIds: string[];
}

export async function fetchDevAccountSummaries() {
  return devFetch<{ ok: true; accounts: DevAccountPlaymatSummary[] }>('/api/dev/accounts/summary');
}

export async function grantDevPlaymatToAccount(targetIdentifier: string, playmatId: string) {
  return devFetch<{
    ok: true;
    alreadyOwned: boolean;
    userId: string;
    identifier: string;
    displayName: string;
    playmatId: string;
    playmatName: string;
  }>('/api/dev/playmats/grant', {
    method: 'POST',
    body: JSON.stringify({ targetIdentifier, playmatId }),
  });
}

// ---------------------------------------------------------------------------
// Permanent Project Preservation, Version Control & Safe Recovery API Client
// ---------------------------------------------------------------------------

export async function fetchProjectPreservationStatus() {
  return devFetch<{ ok: true; status: import('../types/devCentre.ts').ProjectPreservationStatus }>(
    '/api/dev/preservation/status'
  );
}

export async function fetchProjectCheckpoints() {
  return devFetch<{ ok: true; checkpoints: import('../types/devCentre.ts').ProjectCheckpointRecord[] }>(
    '/api/dev/preservation/checkpoints'
  );
}

export async function createProjectCheckpointApi(payload: {
  label: string;
  kind?: import('../types/devCentre.ts').ProjectCheckpointKind;
  plannedSystems?: string[];
  plannedFiles?: string[];
}) {
  return devFetch<{
    ok: true;
    checkpoint: import('../types/devCentre.ts').ProjectCheckpointRecord;
    checkpoints: import('../types/devCentre.ts').ProjectCheckpointRecord[];
    status: import('../types/devCentre.ts').ProjectPreservationStatus;
  }>('/api/dev/preservation/checkpoints', {
    method: 'POST',
    body: payload,
  });
}

export async function verifyProjectCheckpointApi(checkpointId: string) {
  return devFetch<{ ok: true; verification: import('../types/devCentre.ts').ProjectCheckpointVerification }>(
    `/api/dev/preservation/checkpoints/${encodeURIComponent(checkpointId)}/verify`
  );
}

export async function compareProjectVersionsApi(fromId: string, toId: string) {
  return devFetch<{ ok: true; comparison: import('../types/devCentre.ts').ProjectVersionComparison }>(
    `/api/dev/preservation/compare?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}`
  );
}

export async function previewProjectRestoreApi(checkpointId: string) {
  return devFetch<{ ok: true; preview: import('../types/devCentre.ts').ProjectRestorePreview }>(
    `/api/dev/preservation/checkpoints/${encodeURIComponent(checkpointId)}/preview-restore`
  );
}

export async function restoreProjectSourceCodeApi(checkpointId: string, confirmPhrase: string) {
  return devFetch<{
    ok: true;
    restoredCheckpoint: import('../types/devCentre.ts').ProjectCheckpointRecord;
    safetyCheckpoint: import('../types/devCentre.ts').ProjectCheckpointRecord;
    restoredFileCount: number;
    removedFileCount: number;
    gitCommitHash: string | null;
    checkpoints: import('../types/devCentre.ts').ProjectCheckpointRecord[];
    changelog: import('../types/devCentre.ts').ProjectChangeLogEntry[];
    status: import('../types/devCentre.ts').ProjectPreservationStatus;
  }>(`/api/dev/preservation/checkpoints/${encodeURIComponent(checkpointId)}/restore`, {
    method: 'POST',
    body: { confirmPhrase },
  });
}

export async function exportProjectCheckpointApi(checkpointId: string) {
  return devFetch<{
    ok: true;
    fileName: string;
    bundle: Record<string, unknown>;
  }>(`/api/dev/preservation/checkpoints/${encodeURIComponent(checkpointId)}/export`);
}

export async function fetchProjectChangeLog(limit = 200) {
  return devFetch<{ ok: true; entries: import('../types/devCentre.ts').ProjectChangeLogEntry[] }>(
    `/api/dev/preservation/changelog?limit=${limit}`
  );
}

export async function createProjectChangeLogApi(payload: {
  versionLabel: string;
  taskDescription: string;
  filesModified?: string[];
  systemsAffected?: string[];
  newFunctionality?: string[];
  existingFunctionalityChanged?: string[];
  databaseMigrations?: string[];
  assetsAddedOrReplaced?: string[];
  testsPerformed?: string[];
  testResults?: { passed: number; total: number; summary: string };
  checkpointBeforeId?: string | null;
  checkpointAfterId?: string | null;
  status?: 'completed' | 'in_progress' | 'failed' | 'rolled_back';
}) {
  return devFetch<{
    ok: true;
    entry: import('../types/devCentre.ts').ProjectChangeLogEntry;
    entries: import('../types/devCentre.ts').ProjectChangeLogEntry[];
  }>('/api/dev/preservation/changelog', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchPreservationDataBackups() {
  return devFetch<{ ok: true; backups: import('../types/devCentre.ts').PreservationDataBackupRecord[] }>(
    '/api/dev/preservation/data-backups'
  );
}

export async function createPreservationDataBackupApi(
  scope: import('../types/devCentre.ts').PreservationDataBackupScope,
  description: string
) {
  return devFetch<{
    ok: true;
    backup: import('../types/devCentre.ts').PreservationDataBackupRecord;
    backups: import('../types/devCentre.ts').PreservationDataBackupRecord[];
    status: import('../types/devCentre.ts').ProjectPreservationStatus;
  }>('/api/dev/preservation/data-backups', {
    method: 'POST',
    body: { scope, description },
  });
}

export async function verifyPreservationDataBackupApi(backupId: string) {
  return devFetch<{
    ok: true;
    verification: {
      ok: boolean;
      exists: boolean;
      sha256Matches: boolean;
      record: import('../types/devCentre.ts').PreservationDataBackupRecord | null;
      error?: string;
    };
  }>(`/api/dev/preservation/data-backups/${encodeURIComponent(backupId)}/verify`);
}

export async function fetchProjectRulebookAndInventory() {
  return devFetch<{
    ok: true;
    rulebookMarkdown: string;
    inventory: import('../types/devCentre.ts').ProjectInventorySummary | null;
  }>('/api/dev/preservation/rulebook');
}

export async function refreshProjectInventoryApi() {
  return devFetch<{
    ok: true;
    inventory: import('../types/devCentre.ts').ProjectInventorySummary;
    status: import('../types/devCentre.ts').ProjectPreservationStatus;
  }>('/api/dev/preservation/inventory/refresh', {
    method: 'POST',
  });
}

// ---------------------------------------------------------------------------
// Card Library Preservation, Streaming ZIP Backup, Safe Restore & Migration
// ---------------------------------------------------------------------------

export async function fetchCentralCardImageRegistry() {
  return devFetch<import('../types/cardLibraryPreservation.ts').CentralCardImageRegistryPayload>(
    '/api/content/card-library/registry',
    { skipAuthHeader: true }
  );
}

export async function fetchCardLibraryInventory() {
  return devFetch<{
    ok: true;
    inventory: import('../types/cardLibraryPreservation.ts').CardLibraryInventoryReport;
  }>('/api/dev/card-library/inventory');
}

export async function runVerifyCompleteCardLibrary() {
  return devFetch<{
    ok: true;
    report: import('../types/cardLibraryPreservation.ts').CardLibraryVerificationReport;
  }>('/api/dev/card-library/verify', { method: 'POST' });
}

export function getCardLibraryManifestExportUrl(format: 'json' | 'csv'): string {
  const tok = getInMemoryDevToken();
  const base = `/api/dev/card-library/manifest-export?format=${format}`;
  return tok ? `${base}&devToken=${encodeURIComponent(tok)}` : base;
}

export async function fetchCardLibraryBackupHistory() {
  return devFetch<{
    ok: true;
    backups: import('../types/cardLibraryPreservation.ts').CardLibraryBackupHistoryRecord[];
  }>('/api/dev/card-library/backups');
}

export async function startCardLibraryBackupApi(payload: {
  mode: import('../types/cardLibraryPreservation.ts').CardLibraryBackupMode;
  maxPartSizeMb?: number;
  reason?: string;
}) {
  return devFetch<{
    ok: true;
    job: import('../types/cardLibraryPreservation.ts').CardLibraryBackupJob;
  }>('/api/dev/card-library/backups/start', {
    method: 'POST',
    body: payload,
  });
}

export async function pollCardLibraryBackupJobApi(jobId: string) {
  return devFetch<{
    ok: true;
    job: import('../types/cardLibraryPreservation.ts').CardLibraryBackupJob;
  }>(`/api/dev/card-library/backups/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelCardLibraryBackupJobApi(jobId: string) {
  return devFetch<{
    ok: true;
    job: import('../types/cardLibraryPreservation.ts').CardLibraryBackupJob;
  }>(`/api/dev/card-library/backups/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
  });
}

export function getCardLibraryBackupDownloadUrl(backupId: string, partNumber = 1): string {
  const tok = getInMemoryDevToken();
  const base = `/api/dev/card-library/backups/${encodeURIComponent(backupId)}/download?part=${partNumber}`;
  return tok ? `${base}&devToken=${encodeURIComponent(tok)}` : base;
}

export async function previewCardLibraryRestoreUpload(
  file: File
): Promise<
  | { ok: true; data: { ok: true; preview: import('../types/cardLibraryPreservation.ts').CardLibraryRestorePreview } }
  | { ok: false; status: number; error: string }
> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/zip',
      'X-Backup-Filename': encodeURIComponent(file.name),
      Accept: 'application/json',
    };
    const tok = getInMemoryDevToken();
    if (tok) headers['X-Dev-Token'] = tok;

    const res = await fetch('/api/dev/card-library/restore/preview', {
      method: 'POST',
      headers,
      body: file,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof json.error === 'string' ? json.error : `Server returned HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      data: json as { ok: true; preview: import('../types/cardLibraryPreservation.ts').CardLibraryRestorePreview },
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Failed to upload backup ZIP for inspection.',
    };
  }
}

export async function executeCardLibraryRestoreApi(payload: {
  uploadToken: string;
  mode: import('../types/cardLibraryPreservation.ts').CardLibraryRestoreMode;
  conflictPolicy: import('../types/cardLibraryPreservation.ts').CardLibraryRestoreConflictPolicy;
  selectedCardIds?: string[];
}) {
  return devFetch<{
    ok: true;
    report: import('../types/cardLibraryPreservation.ts').CardLibraryRestoreReport;
  }>('/api/dev/card-library/restore/execute', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchCardLibraryStorageStatus() {
  return devFetch<{
    ok: true;
    storageStatus: import('../types/cardLibraryPreservation.ts').PermanentStorageProviderStatus;
    lastJob: import('../types/cardLibraryPreservation.ts').CardLibraryMigrationJob | null;
    migratedRecordsCount: number;
    failedRecordsCount: number;
  }>('/api/dev/card-library/storage/status');
}

export async function startCardLibraryStorageMigration(includeBuiltinScans = false) {
  return devFetch<{
    ok: true;
    job: import('../types/cardLibraryPreservation.ts').CardLibraryMigrationJob;
    storageStatus: import('../types/cardLibraryPreservation.ts').PermanentStorageProviderStatus;
    lastJob: import('../types/cardLibraryPreservation.ts').CardLibraryMigrationJob | null;
    migratedRecordsCount: number;
    failedRecordsCount: number;
  }>('/api/dev/card-library/storage/migrate', {
    method: 'POST',
    body: { includeBuiltinScans },
  });
}

export async function retryFailedCardLibraryMigrationsApi() {
  return devFetch<{
    ok: true;
    job: import('../types/cardLibraryPreservation.ts').CardLibraryMigrationJob;
    storageStatus: import('../types/cardLibraryPreservation.ts').PermanentStorageProviderStatus;
    lastJob: import('../types/cardLibraryPreservation.ts').CardLibraryMigrationJob | null;
    migratedRecordsCount: number;
    failedRecordsCount: number;
  }>('/api/dev/card-library/storage/retry-failed', {
    method: 'POST',
  });
}

export async function correctCardImageMappingApi(sourceCardId: string, targetCardId: string) {
  return devFetch<{
    ok: true;
    sourceCardId: string;
    targetCardId: string;
    publishedVersion: number;
  }>(`/api/dev/card-library/mappings/${encodeURIComponent(sourceCardId)}`, {
    method: 'PUT',
    body: { targetCardId },
  });
}

// ---------------------------------------------------------------------------
// Complete Card Artwork Recovery, PC Library Restoration & In-Game Integration
// ---------------------------------------------------------------------------

export function withDevTokenOnUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const tok = getInMemoryDevToken();
  if (!tok) return url;
  if (url.includes('devToken=')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}devToken=${encodeURIComponent(tok)}`;
}

export async function scanEntireCardDatabaseApi() {
  return devFetch<{
    ok: true;
    report: import('../types/cardArtworkRecovery.ts').RecoveryDatabaseScanReport;
  }>('/api/dev/card-recovery/scan', { method: 'POST' });
}

export async function fetchRecoveryRegistryMetadataApi() {
  return devFetch<{
    ok: true;
    records: Record<string, import('../types/cardArtworkRecovery.ts').RecoverySourceAttributionRecord>;
    centralRegistry: import('../types/cardLibraryPreservation.ts').CentralCardImageRegistryPayload;
  }>('/api/dev/card-recovery/registry-metadata');
}

export async function listPcRecoverySessionsApi() {
  return devFetch<{
    ok: true;
    sessions: import('../types/cardArtworkRecovery.ts').PcRecoverySession[];
  }>('/api/dev/card-recovery/pc-sessions');
}

export async function fetchPcRecoverySessionApi(sessionId: string) {
  return devFetch<{
    ok: true;
    session: import('../types/cardArtworkRecovery.ts').PcRecoverySession;
  }>(`/api/dev/card-recovery/pc-sessions/${encodeURIComponent(sessionId)}`);
}

export async function uploadPcRecoveryFilesChunkApi(payload: {
  sessionId?: string | null;
  sourceLabel?: string;
  sourceType?: 'files' | 'folders';
  files: Array<{ originalFileName: string; relativePath?: string; dataBase64: string }>;
}) {
  return devFetch<{
    ok: true;
    session: import('../types/cardArtworkRecovery.ts').PcRecoverySession;
  }>('/api/dev/card-recovery/pc-sessions/files', {
    method: 'POST',
    body: payload,
  });
}

export async function uploadPcRecoveryZipApi(
  file: File
): Promise<
  | { ok: true; data: { ok: true; session: import('../types/cardArtworkRecovery.ts').PcRecoverySession } }
  | { ok: false; status: number; error: string }
> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/zip',
      'X-Archive-Filename': encodeURIComponent(file.name),
      Accept: 'application/json',
    };
    const tok = getInMemoryDevToken();
    if (tok) headers['X-Dev-Token'] = tok;

    const res = await fetch('/api/dev/card-recovery/pc-sessions/zip', {
      method: 'POST',
      headers,
      body: file,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof json.error === 'string' ? json.error : `Server returned HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      data: json as { ok: true; session: import('../types/cardArtworkRecovery.ts').PcRecoverySession },
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Failed to upload PC library ZIP.',
    };
  }
}

export async function updatePcRecoveryEntryMappingApi(
  sessionId: string,
  entryId: string,
  targetCardId: string
) {
  return devFetch<{
    ok: true;
    session: import('../types/cardArtworkRecovery.ts').PcRecoverySession;
  }>(
    `/api/dev/card-recovery/pc-sessions/${encodeURIComponent(sessionId)}/entries/${encodeURIComponent(entryId)}`,
    {
      method: 'PUT',
      body: { targetCardId },
    }
  );
}

export async function executePcRecoverySessionApi(
  sessionId: string,
  payload: {
    mode: import('../types/cardArtworkRecovery.ts').PcImportRestoreMode;
    overwriteExisting?: boolean;
    approvedEntryIds?: string[];
  }
) {
  return devFetch<{
    ok: true;
    session: import('../types/cardArtworkRecovery.ts').PcRecoverySession;
    preImportBackupId: string | null;
    importedResults: import('../types/cardArtworkRecovery.ts').ImportApprovedArtworkResult[];
    skippedCount: number;
    failedCount: number;
  }>(`/api/dev/card-recovery/pc-sessions/${encodeURIComponent(sessionId)}/execute`, {
    method: 'POST',
    body: payload,
  });
}

export async function searchExternalSourcesForCardApi(
  cardId: string,
  options: {
    includePonyRec?: boolean;
    includeKayouWiki?: boolean;
    bypassCache?: boolean;
    pcSessionId?: string | null;
  } = {}
) {
  return devFetch<{
    ok: true;
    review: import('../types/cardArtworkRecovery.ts').RecoveryCandidateReviewItem;
  }>(`/api/dev/card-recovery/external-search/${encodeURIComponent(cardId)}`, {
    method: 'POST',
    body: options,
  });
}

export async function fetchRecoveryReviewQueueApi(params: {
  setCode?: string | null;
  pcSessionId?: string | null;
  onlyMissing?: boolean;
  limit?: number;
} = {}) {
  const qs = new URLSearchParams();
  if (params.setCode && params.setCode !== 'ALL') qs.set('setCode', params.setCode);
  if (params.pcSessionId) qs.set('pcSessionId', params.pcSessionId);
  if (params.onlyMissing === false) qs.set('onlyMissing', 'false');
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return devFetch<{
    ok: true;
    items: import('../types/cardArtworkRecovery.ts').RecoveryCandidateReviewItem[];
  }>(`/api/dev/card-recovery/review-queue${suffix}`);
}

export async function fetchRecoveryReviewCardApi(cardId: string, pcSessionId?: string | null) {
  const suffix = pcSessionId ? `?pcSessionId=${encodeURIComponent(pcSessionId)}` : '';
  return devFetch<{
    ok: true;
    review: import('../types/cardArtworkRecovery.ts').RecoveryCandidateReviewItem;
  }>(`/api/dev/card-recovery/review/${encodeURIComponent(cardId)}${suffix}`);
}

export async function rejectRecoveryCandidateApi(cardId: string, candidateId: string) {
  return devFetch<{
    ok: true;
    review: import('../types/cardArtworkRecovery.ts').RecoveryCandidateReviewItem;
  }>(`/api/dev/card-recovery/review/${encodeURIComponent(cardId)}/reject`, {
    method: 'POST',
    body: { candidateId },
  });
}

export async function setCardIntentionallyUnavailableApi(
  cardId: string,
  unavailable: boolean,
  reason?: string
) {
  return devFetch<{
    ok: true;
    review: import('../types/cardArtworkRecovery.ts').RecoveryCandidateReviewItem;
  }>(`/api/dev/card-recovery/review/${encodeURIComponent(cardId)}/unavailable`, {
    method: 'POST',
    body: { unavailable, reason },
  });
}

export async function importApprovedCardArtworkApi(payload: {
  cardId: string;
  originSource: import('../types/cardArtworkRecovery.ts').ArtworkOriginSource;
  pcSessionId?: string | null;
  pcEntryId?: string | null;
  externalImageUrl?: string | null;
  manualFileBase64?: string | null;
  manualFileName?: string | null;
  originalFileName?: string | null;
  originalFolderPath?: string | null;
  sourceWebsite?: string | null;
  sourcePageUrl?: string | null;
  attributionNote?: string | null;
  licenseOrTermsNote?: string | null;
  retrievedAt?: number | null;
  overwriteExisting?: boolean;
  confidenceConfirmed?: boolean;
  confidenceLevel?: import('../types/cardArtworkRecovery.ts').RecoveryConfidenceLevel;
}) {
  return devFetch<{
    ok: true;
    result: import('../types/cardArtworkRecovery.ts').ImportApprovedArtworkResult;
  }>('/api/dev/card-recovery/import', {
    method: 'POST',
    body: payload,
  });
}

export async function bulkApproveExactMatchesApi(payload: {
  cardIds?: string[];
  pcSessionId?: string | null;
} = {}) {
  return devFetch<{
    ok: true;
    preImportBackupId: string | null;
    approvedCount: number;
    skippedUncertainCount: number;
    failedCount: number;
    results: import('../types/cardArtworkRecovery.ts').ImportApprovedArtworkResult[];
  }>('/api/dev/card-recovery/bulk-approve', {
    method: 'POST',
    body: payload,
  });
}

export async function startBulkRecoveryJobApi(payload: {
  setFilter?: string | null;
  includePonyRec?: boolean;
  includeKayouWiki?: boolean;
  pcSessionId?: string | null;
  maxCards?: number;
}) {
  return devFetch<{
    ok: true;
    job: import('../types/cardArtworkRecovery.ts').BulkRecoveryJob;
  }>('/api/dev/card-recovery/bulk-job/start', {
    method: 'POST',
    body: payload,
  });
}

export async function pollBulkRecoveryJobApi(jobId: string) {
  return devFetch<{
    ok: true;
    job: import('../types/cardArtworkRecovery.ts').BulkRecoveryJob;
  }>(`/api/dev/card-recovery/bulk-job/${encodeURIComponent(jobId)}`);
}

export async function controlBulkRecoveryJobApi(
  jobId: string,
  action: 'pause' | 'resume' | 'cancel'
) {
  return devFetch<{
    ok: true;
    job: import('../types/cardArtworkRecovery.ts').BulkRecoveryJob;
  }>(`/api/dev/card-recovery/bulk-job/${encodeURIComponent(jobId)}/control`, {
    method: 'POST',
    body: { action },
  });
}

export async function verifyInGameCardArtworkApi(payload: {
  scope: 'single_card' | 'set' | 'recovered_only' | 'complete_library';
  scopeValue?: string | null;
}) {
  return devFetch<{
    ok: true;
    report: import('../types/cardArtworkRecovery.ts').InGameArtworkVerificationReport;
  }>('/api/dev/card-recovery/verify-in-game', {
    method: 'POST',
    body: payload,
  });
}

export async function repairBrokenInGameArtworkApi(cardIds?: string[]) {
  return devFetch<{
    ok: true;
    repairedCount: number;
    unrepairableCount: number;
    publishedVersion: number;
    repairedCardIds: string[];
    details: string[];
  }>('/api/dev/card-recovery/repair-references', {
    method: 'POST',
    body: { cardIds },
  });
}






