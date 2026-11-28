import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Globe,
  HardDrive,
  ImagePlus,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { cardDB } from '../../data/cards/cardDatabase';
import { fetchDevCardArtworkSyncAudit, runDevCardArtworkLivePlayerTest } from '../../dev/devApiClient';
import type { CardImageOverride } from '../../types/card';
import type {
  DevAuthStatus,
  SharedArtworkCardSyncRecord,
  SharedArtworkLivePlayerTestReport,
  SharedCardArtworkSyncAuditReport,
} from '../../types/devCentre';

interface DevSharedArtworkSyncPanelProps {
  authStatus: DevAuthStatus | null;
  customImages: Record<string, CardImageOverride>;
  localOnlyImages?: Record<string, CardImageOverride>;
  onOpenArtworkImporter: (initialCardNumber?: string) => void;
  onJumpToPublish?: () => void;
}

type SyncFilter =
  | 'all'
  | 'published_global'
  | 'shared_draft_unpublished'
  | 'builtin_official'
  | 'local_only'
  | 'broken'
  | 'placeholder';

interface LiveHttpCheckResult {
  cardId: string;
  url: string;
  ok: boolean;
  status: number;
  contentType: string;
  byteSize: number;
  error?: string;
}

export const DevSharedArtworkSyncPanel: React.FC<DevSharedArtworkSyncPanelProps> = ({
  authStatus,
  localOnlyImages = {},
  onOpenArtworkImporter,
  onJumpToPublish,
}) => {
  const [report, setReport] = useState<SharedCardArtworkSyncAuditReport | null>(null);
  const [livePlayerReport, setLivePlayerReport] = useState<SharedArtworkLivePlayerTestReport | null>(null);
  const [httpResults, setHttpResults] = useState<Record<string, LiveHttpCheckResult>>({});
  const [loading, setLoading] = useState(false);
  const [livePlayerTesting, setLivePlayerTesting] = useState(false);
  const [httpProgress, setHttpProgress] = useState<{ checked: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<SyncFilter>('all');
  const [search, setSearch] = useState('');

  const allCards = useMemo(() => cardDB.getAllCards(), []);

  // Identify cards that exist ONLY in this browser's IndexedDB (never published to shared server storage)
  const localOnlyByCardId = useMemo(() => {
    const map = new Map<string, CardImageOverride>();
    for (const [key, item] of Object.entries(localOnlyImages)) {
      if (item.source === 'shared_published' || item.source === 'shared_draft') continue;
      const cid = item.cardId || key;
      map.set(cid, item);
    }
    return map;
  }, [localOnlyImages]);

  const runLiveSyncVerification = useCallback(async () => {
    if (!authStatus?.authenticated) {
      setErrorMsg('Sign in with Server Developer Authorization first to run the live shared storage audit.');
      return;
    }
    setLoading(true);
    setLivePlayerTesting(true);
    setErrorMsg(null);
    setHttpResults({});
    setHttpProgress(null);

    try {
      const [res, liveRes] = await Promise.all([
        fetchDevCardArtworkSyncAudit(),
        runDevCardArtworkLivePlayerTest(),
      ]);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      const audit = res.data.report;
      setReport(audit);
      if (liveRes.ok) {
        setLivePlayerReport(liveRes.data.report);
      }

      // Run real unauthenticated HTTP fetch verification against EVERY published shared image
      // plus all built-in official scans so we never report "globally synchronized" without proving live HTTP retrieval.
      const toVerify = audit.sharedAndOfficialCards.filter(
        (r) =>
          (r.state === 'published_global' || r.state === 'builtin_official') &&
          Boolean(r.publicUrl)
      );

      setHttpProgress({ checked: 0, total: toVerify.length });
      const resultsMap: Record<string, LiveHttpCheckResult> = {};
      const CONCURRENCY = 6;
      let cursor = 0;

      const worker = async () => {
        while (cursor < toVerify.length) {
          const idx = cursor++;
          const rec = toVerify[idx];
          const url = rec.publicUrl!;
          try {
            const response = await fetch(url, {
              method: 'GET',
              cache: 'no-store',
              credentials: 'omit',
            });
            const ct = response.headers.get('content-type') || '';
            if (!response.ok) {
              resultsMap[rec.cardId] = {
                cardId: rec.cardId,
                url,
                ok: false,
                status: response.status,
                contentType: ct,
                byteSize: 0,
                error: `HTTP ${response.status} ${response.statusText}`,
              };
            } else if (!ct.toLowerCase().startsWith('image/')) {
              resultsMap[rec.cardId] = {
                cardId: rec.cardId,
                url,
                ok: false,
                status: response.status,
                contentType: ct,
                byteSize: 0,
                error: `Non-image Content-Type "${ct || 'none'}"`,
              };
            } else {
              const blob = await response.blob();
              if (blob.size === 0) {
                resultsMap[rec.cardId] = {
                  cardId: rec.cardId,
                  url,
                  ok: false,
                  status: response.status,
                  contentType: ct,
                  byteSize: 0,
                  error: 'Empty 0-byte response body',
                };
              } else {
                resultsMap[rec.cardId] = {
                  cardId: rec.cardId,
                  url,
                  ok: true,
                  status: response.status,
                  contentType: ct,
                  byteSize: blob.size,
                };
              }
            }
          } catch (err) {
            resultsMap[rec.cardId] = {
              cardId: rec.cardId,
              url,
              ok: false,
              status: 0,
              contentType: '',
              byteSize: 0,
              error: err instanceof Error ? err.message : 'Network fetch error',
            };
          }
          setHttpProgress({
            checked: Math.min(toVerify.length, Object.keys(resultsMap).length),
            total: toVerify.length,
          });
        }
      };

      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, toVerify.length)) }, () => worker()));
      setHttpResults({ ...resultsMap });
    } finally {
      setLoading(false);
      setLivePlayerTesting(false);
    }
  }, [authStatus?.authenticated]);

  useEffect(() => {
    if (authStatus?.authenticated && !report && !loading) {
      void runLiveSyncVerification();
    }
  }, [authStatus?.authenticated, report, loading, runLiveSyncVerification]);

  // Combine server audit records + full 1,022 card catalog + local-only browser IndexedDB detection
  const enrichedRecords = useMemo(() => {
    if (!report) return [];
    const byId = new Map<string, SharedArtworkCardSyncRecord>();
    for (const r of report.sharedAndOfficialCards) byId.set(r.cardId, r);
    for (const r of report.brokenCards) byId.set(r.cardId, r);

    const liveByCardId = new Map((livePlayerReport?.cards ?? []).map((c) => [c.cardId, c]));

    return allCards.map((card) => {
      const serverRec: SharedArtworkCardSyncRecord = byId.get(card.id) ?? {
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        setCode: card.setCode,
        state: 'placeholder',
        cardReferenceValid: true,
        diskFileExists: false,
        diskIntegrityOk: false,
      };
      const httpCheck = httpResults[card.id];
      const livePlayerCheck = liveByCardId.get(card.id);
      const localOverride = localOnlyByCardId.get(card.id);
      const isLocalOnlyUnshared =
        Boolean(localOverride) &&
        serverRec.state !== 'published_global' &&
        serverRec.state !== 'shared_draft_unpublished';
      const isBroken =
        serverRec.state === 'broken_reference' ||
        (httpCheck ? !httpCheck.ok : false) ||
        (livePlayerCheck ? !livePlayerCheck.playerAccessible : false);

      return {
        ...serverRec,
        httpCheck,
        livePlayerCheck,
        localOverride,
        isLocalOnlyUnshared,
        isBroken,
      };
    });
  }, [report, livePlayerReport, allCards, httpResults, localOnlyByCardId]);

  const summary = useMemo(() => {
    const publishedRecords = enrichedRecords.filter((r) => r.state === 'published_global');
    const publishedHttpVerified = publishedRecords.filter((r) => r.httpCheck?.ok).length;
    const builtinRecords = enrichedRecords.filter((r) => r.state === 'builtin_official');
    const builtinHttpVerified = builtinRecords.filter((r) => r.httpCheck?.ok).length;
    const draftRecords = enrichedRecords.filter((r) => r.state === 'shared_draft_unpublished');
    const localOnlyRecords = enrichedRecords.filter((r) => r.isLocalOnlyUnshared);
    const brokenRecords = enrichedRecords.filter((r) => r.isBroken);
    const placeholderRecords = enrichedRecords.filter(
      (r) => r.state === 'placeholder' && !r.isLocalOnlyUnshared
    );
    return {
      totalCards: report?.summary.totalCards ?? allCards.length,
      publishedCount: publishedRecords.length,
      publishedHttpVerified,
      builtinCount: builtinRecords.length,
      builtinHttpVerified,
      draftCount: draftRecords.length,
      localOnlyCount: localOnlyRecords.length,
      brokenCount: brokenRecords.length,
      placeholderCount: placeholderRecords.length,
      conflictsCount: report?.conflicts.length ?? 0,
      sharedAssetsVerifiedOnDisk: report?.summary.sharedAssetsVerifiedOnDisk ?? 0,
      totalSharedStorageAssets: report?.summary.totalSharedStorageAssets ?? 0,
    };
  }, [enrichedRecords, report, allCards.length]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRecords.filter((r) => {
      if (filter === 'published_global' && r.state !== 'published_global') return false;
      if (filter === 'shared_draft_unpublished' && r.state !== 'shared_draft_unpublished') return false;
      if (filter === 'builtin_official' && r.state !== 'builtin_official') return false;
      if (filter === 'local_only' && !r.isLocalOnlyUnshared) return false;
      if (filter === 'broken' && !r.isBroken) return false;
      if (filter === 'placeholder' && (r.state !== 'placeholder' || r.isLocalOnlyUnshared)) return false;

      if (!q) return true;
      return (
        r.cardId.toLowerCase().includes(q) ||
        r.cardNumber.toLowerCase().includes(q) ||
        r.cardName.toLowerCase().includes(q) ||
        r.setCode.toLowerCase().includes(q) ||
        (r.fileName ?? '').toLowerCase().includes(q)
      );
    });
  }, [enrichedRecords, filter, search]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Globe className="h-4 w-4 text-emerald-400" />
              <span>Shared Artwork Synchronization Test &amp; Live Audit</span>
            </div>
            <p className="text-xs text-slate-300">
              Verifies permanent server disk files, SHA-256 checksums, card ID mappings, built-in AI Studio scans, and live unauthenticated HTTP retrieval (as seen by mobile phones &amp; other player accounts).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading || !authStatus?.authenticated}
              onClick={() => void runLiveSyncVerification()}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-45"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Verifying...' : 'Run Live Sync Test'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenArtworkImporter()}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Open Artwork Importer</span>
            </button>
            {onJumpToPublish && summary.draftCount > 0 && (
              <button
                type="button"
                onClick={onJumpToPublish}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Rocket className="h-3.5 w-3.5" />
                <span>IMPORT TO GAME ({summary.draftCount})</span>
              </button>
            )}
          </div>
        </div>

        {httpProgress && loading && (
          <div className="rounded-lg border border-sky-400/30 bg-sky-950/30 px-3 py-2 font-mono text-[11px] text-sky-200 tabular-nums">
            Live public HTTP image check: {httpProgress.checked} / {httpProgress.total} verified...
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {report && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-white/10 bg-[#0b0d1f] px-3 py-2 font-mono text-[11px] text-slate-300 tabular-nums">
              <span>
                Live Global CMS Version <strong className="text-white">v{report.publishedVersion}</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                Disk Verified{' '}
                <strong className="text-emerald-300">
                  {summary.sharedAssetsVerifiedOnDisk}/{summary.totalSharedStorageAssets}
                </strong>
              </span>
              {report.mirrorStatus && (
                <>
                  <span className="text-slate-600">·</span>
                  <span>
                    Share-Link Mirror{' '}
                    <strong className={report.mirrorStatus.mirrorManifestExists ? 'text-emerald-300' : 'text-amber-300'}>
                      {report.mirrorStatus.mirrorManifestExists
                        ? `v${report.mirrorStatus.mirrorVersion} (${report.mirrorStatus.mirroredAssetCount} cards)`
                        : 'Pending first publish'}
                    </strong>
                  </span>
                </>
              )}
              <span className="text-slate-600">·</span>
              <span>
                Audited <strong className="text-slate-200">{new Date(report.auditedAt).toLocaleTimeString()}</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                Status{' '}
                {summary.brokenCount === 0 && summary.conflictsCount === 0 && summary.localOnlyCount === 0 ? (
                  <strong className="text-emerald-300">ALL SHARED ARTWORK VERIFIED</strong>
                ) : (
                  <strong className="text-amber-300">ATTENTION NEEDED</strong>
                )}
              </span>
            </div>

            {livePlayerReport && (
              <div className="rounded-lg border border-emerald-400/25 bg-emerald-950/20 px-3 py-2.5 text-[11px] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-emerald-200">
                    Non-Developer Player Access Probe (Zero Auth / Share-Link Simulation)
                  </span>
                  <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                    {livePlayerTesting ? 'Running...' : `Tested ${new Date(livePlayerReport.testedAt).toLocaleTimeString()}`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-slate-200">
                  <span>
                    /api/content/version:{' '}
                    <strong className={livePlayerReport.publicEndpointsOk.versionEndpoint.ok ? 'text-emerald-300' : 'text-rose-300'}>
                      HTTP {livePlayerReport.publicEndpointsOk.versionEndpoint.status} (v{livePlayerReport.publicEndpointsOk.versionEndpoint.version ?? 0})
                    </strong>
                  </span>
                  <span>
                    /api/content/published:{' '}
                    <strong className={livePlayerReport.publicEndpointsOk.publishedEndpoint.ok ? 'text-emerald-300' : 'text-rose-300'}>
                      HTTP {livePlayerReport.publicEndpointsOk.publishedEndpoint.status} ({livePlayerReport.publicEndpointsOk.publishedEndpoint.cardArtworkCount ?? 0} cards)
                    </strong>
                  </span>
                  <span>
                    Player Accessible:{' '}
                    <strong className={livePlayerReport.summary.failedCount === 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {livePlayerReport.summary.playerAccessibleCount}/{livePlayerReport.summary.totalPublishedCustomCards}
                    </strong>
                  </span>
                  <span>
                    Draft Isolation:{' '}
                    <strong
                      className={
                        livePlayerReport.draftSecurityCheck.allDraftsBlockedFromPublic &&
                        livePlayerReport.draftSecurityCheck.allDraftsRequireDevAuth
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }
                    >
                      {livePlayerReport.draftSecurityCheck.checkedDraftCount === 0
                        ? 'PASS (0 pending drafts)'
                        : livePlayerReport.draftSecurityCheck.allDraftsBlockedFromPublic &&
                            livePlayerReport.draftSecurityCheck.allDraftsRequireDevAuth
                          ? `PASS (${livePlayerReport.draftSecurityCheck.checkedDraftCount} draft(s) blocked from players)`
                          : 'WARNING — CHECK DRAFT ACCESS'}
                    </strong>
                  </span>
                </div>
                {livePlayerReport.mirrorStatus.isSplitDevPreviewService &&
                  !livePlayerReport.mirrorStatus.firebaseStorageConfigured && (
                    <div className="rounded border border-sky-400/30 bg-sky-950/35 px-2.5 py-1.5 text-[11px] text-sky-100">
                      <strong>Share-Link Deployment Sync:</strong> Published artwork is automatically mirrored to{' '}
                      <code className="font-mono text-sky-200">public/assets/published-cards/</code> when you press{' '}
                      <strong>IMPORT TO GAME</strong>. When inviting other players via the shared{' '}
                      <code className="font-mono text-sky-200">ais-pre-*</code> link, ensure the shared app preview has been updated/re-shared after publishing (or configure a shared cloud storage bucket for instant cross-instance sync).
                    </div>
                  )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 8-Metric Dashboard Grid */}
      {report && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs tabular-nums">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-slate-400">Total Cards in DB</div>
            <div className="mt-1 text-lg font-bold text-white">{summary.totalCards}</div>
            <div className="text-[11px] text-slate-400">Official Kayou catalog</div>
          </div>

          <div className="rounded-xl border border-emerald-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-emerald-300">Published Shared Art</div>
            <div className="mt-1 text-lg font-bold text-emerald-300">
              {summary.publishedHttpVerified} / {summary.publishedCount}
            </div>
            <div className="text-[11px] text-slate-400">Live HTTP 200 verified</div>
          </div>

          <div className="rounded-xl border border-teal-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-teal-300">Built-In Official Scans</div>
            <div className="mt-1 text-lg font-bold text-teal-300">
              {summary.builtinHttpVerified} / {summary.builtinCount}
            </div>
            <div className="text-[11px] text-slate-400">AI Studio bundled files</div>
          </div>

          <div className="rounded-xl border border-amber-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-amber-300">Unpublished Shared Drafts</div>
            <div className="mt-1 text-lg font-bold text-amber-300">{summary.draftCount}</div>
            <div className="text-[11px] text-slate-400">Saved on server · Needs IMPORT TO GAME</div>
          </div>

          <div className="rounded-xl border border-orange-400/30 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-orange-300">Local-Only (This Device)</div>
            <div className="mt-1 text-lg font-bold text-orange-300">{summary.localOnlyCount}</div>
            <div className="text-[11px] text-slate-400">NOT visible on phones / other players</div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] p-3">
            <div className="font-mono text-[10px] uppercase text-slate-400">Using Fallback Art</div>
            <div className="mt-1 text-lg font-bold text-slate-200">{summary.placeholderCount}</div>
            <div className="text-[11px] text-slate-400">Placeholder card face</div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              summary.brokenCount > 0 ? 'border-rose-400/45 bg-rose-950/25' : 'border-white/10 bg-[#121530]'
            }`}
          >
            <div className="font-mono text-[10px] uppercase text-rose-300">Failed / Broken URLs</div>
            <div className={`mt-1 text-lg font-bold ${summary.brokenCount > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
              {summary.brokenCount}
            </div>
            <div className="text-[11px] text-slate-400">Missing disk file or HTTP error</div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              summary.conflictsCount > 0 ? 'border-amber-400/45 bg-amber-950/25' : 'border-white/10 bg-[#121530]'
            }`}
          >
            <div className="font-mono text-[10px] uppercase text-slate-400">Conflicts / Orphans</div>
            <div
              className={`mt-1 text-lg font-bold ${
                summary.conflictsCount > 0 ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {summary.conflictsCount}
            </div>
            <div className="text-[11px] text-slate-400">Duplicate mappings or unknown card IDs</div>
          </div>
        </div>
      )}

      {/* Warning Callouts for Local-Only Images or Conflicts */}
      {summary.localOnlyCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-400/40 bg-orange-950/30 p-3.5 text-xs">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" />
            <div>
              <div className="font-bold text-orange-200">
                {summary.localOnlyCount} image(s) are stored ONLY on this device (Browser IndexedDB)
              </div>
              <p className="mt-0.5 text-[11px] text-orange-100/80">
                Other devices, mobile phones, and other player accounts CANNOT see local-only images. Open the Artwork Importer and click &quot;Migrate Local-Only Images to Shared Storage&quot;, then press IMPORT TO GAME.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenArtworkImporter()}
            className="min-h-[36px] shrink-0 rounded-lg bg-orange-500 px-3 text-xs font-bold text-slate-950 hover:bg-orange-400"
          >
            Migrate Now
          </button>
        </div>
      )}

      {report && report.conflicts.length > 0 && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-950/20 p-3.5 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Detected Artwork Conflicts &amp; Issues ({report.conflicts.length})</span>
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto font-mono text-[11px] text-amber-100">
            {report.conflicts.map((cf, i) => (
              <div key={`${cf.cardId ?? 'global'}-${i}`}>
                [{cf.kind}] {cf.cardId ?? cf.assetIds.join(',')}: {cf.detail}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-Card Synchronization Table */}
      {report && (
        <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  { id: 'all', label: `All (${enrichedRecords.length})` },
                  { id: 'published_global', label: `Published Global (${summary.publishedCount})` },
                  { id: 'shared_draft_unpublished', label: `Shared Draft (${summary.draftCount})` },
                  { id: 'builtin_official', label: `Built-In Official (${summary.builtinCount})` },
                  { id: 'local_only', label: `Local Only (${summary.localOnlyCount})` },
                  { id: 'broken', label: `Broken (${summary.brokenCount})` },
                  { id: 'placeholder', label: `Fallback (${summary.placeholderCount})` },
                ] as Array<{ id: SyncFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[32px] rounded-lg px-2.5 font-semibold transition ${
                    filter === tab.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-white/10 bg-[#0b0d1f] text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search card #, name, or file..."
                className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] py-1.5 pl-8 pr-3 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[440px] divide-y divide-white/5 overflow-y-auto rounded-lg border border-white/10 bg-[#0b0d1f] text-xs">
            {filteredRecords.length === 0 ? (
              <div className="p-6 text-center text-slate-400">No cards match this synchronization filter.</div>
            ) : (
              filteredRecords.slice(0, 150).map((rec) => {
                const httpOk = rec.httpCheck?.ok;
                const httpFailed = rec.httpCheck && !rec.httpCheck.ok;

                return (
                  <div
                    key={rec.cardId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 hover:bg-white/[0.03]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-amber-300 tabular-nums">{rec.cardNumber}</span>
                        <span className="truncate font-semibold text-white">{rec.cardName}</span>
                        <span className="font-mono text-[10px] text-slate-400">{rec.setCode}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-400">
                        {rec.fileName && <span className="truncate max-w-[200px]">{rec.fileName}</span>}
                        <span>
                          · Stored:{' '}
                          <strong className={rec.diskFileExists && rec.diskIntegrityOk ? 'text-emerald-300' : 'text-slate-500'}>
                            {rec.diskFileExists && rec.diskIntegrityOk ? 'YES' : 'NO'}
                          </strong>
                        </span>
                        <span>
                          · Published:{' '}
                          <strong className={rec.state === 'published_global' || rec.state === 'builtin_official' ? 'text-emerald-300' : 'text-amber-300'}>
                            {rec.state === 'published_global' || rec.state === 'builtin_official' ? 'YES' : 'NO'}
                          </strong>
                        </span>
                        <span>
                          · Player Accessible:{' '}
                          <strong
                            className={
                              rec.livePlayerCheck?.playerAccessible || httpOk
                                ? 'text-emerald-300'
                                : rec.state === 'published_global' || rec.state === 'builtin_official'
                                  ? 'text-rose-300'
                                  : 'text-slate-500'
                            }
                          >
                            {rec.livePlayerCheck?.playerAccessible || httpOk
                              ? 'YES'
                              : rec.state === 'shared_draft_unpublished'
                                ? 'BLOCKED (DRAFT)'
                                : rec.state === 'placeholder'
                                  ? 'N/A'
                                  : 'NO'}
                          </strong>
                        </span>
                        <span>
                          · Card Ref:{' '}
                          <strong className={rec.cardReferenceValid !== false ? 'text-emerald-300' : 'text-rose-300'}>
                            {rec.cardReferenceValid !== false ? 'VALID' : 'INVALID'}
                          </strong>
                        </span>
                        {rec.cacheVersionTag && (
                          <span>
                            · Cache: <strong className="text-sky-300">{rec.cacheVersionTag}</strong>
                          </span>
                        )}
                        {rec.state === 'published_global' && (
                          <span>
                            · Mirror:{' '}
                            <strong className={rec.mirrorFileExists ? 'text-emerald-300' : 'text-amber-300'}>
                              {rec.mirrorFileExists ? 'SYNCED' : 'DISK ONLY'}
                            </strong>
                          </span>
                        )}
                        {rec.httpCheck && (
                          <span className={httpOk ? 'text-emerald-300' : 'text-rose-300'}>
                            · HTTP {rec.httpCheck.status || 'ERR'}{' '}
                            {httpOk
                              ? `(${(rec.httpCheck.byteSize / 1024).toFixed(1)} KB)`
                              : rec.httpCheck.error}
                          </span>
                        )}
                        {(rec.livePlayerCheck?.error || rec.issueDetail) && (
                          <span className="text-rose-300">
                            · Error: {rec.livePlayerCheck?.error || rec.issueDetail}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {rec.isBroken ? (
                        <span className="inline-flex items-center gap-1 rounded border border-rose-400/45 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                          <XCircle className="h-3 w-3" />
                          <span>{httpFailed ? 'HTTP BROKEN' : 'DISK BROKEN'}</span>
                        </span>
                      ) : rec.state === 'published_global' ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{httpOk ? 'PUBLISHED · HTTP OK' : 'PUBLISHED GLOBAL'}</span>
                        </span>
                      ) : rec.state === 'shared_draft_unpublished' ? (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-400/45 bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                          <Cloud className="h-3 w-3" />
                          <span>SHARED DRAFT</span>
                        </span>
                      ) : rec.state === 'builtin_official' ? (
                        <span className="inline-flex items-center gap-1 rounded border border-teal-400/40 bg-teal-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-200">
                          <ShieldCheck className="h-3 w-3" />
                          <span>{httpOk ? 'OFFICIAL · HTTP OK' : 'OFFICIAL SCAN'}</span>
                        </span>
                      ) : rec.isLocalOnlyUnshared ? (
                        <span className="inline-flex items-center gap-1 rounded border border-orange-400/45 bg-orange-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-200">
                          <HardDrive className="h-3 w-3" />
                          <span>LOCAL ONLY</span>
                        </span>
                      ) : (
                        <span className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                          FALLBACK
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenArtworkImporter(rec.cardNumber)}
                        className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/10"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            {filteredRecords.length > 150 && (
              <div className="p-3 text-center text-[11px] text-slate-400">
                Showing first 150 of {filteredRecords.length} matching cards. Use the search box or filter tabs to narrow down.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
