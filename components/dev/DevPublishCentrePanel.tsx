import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import {
  discardDevCmsDraft,
  getInMemoryDevToken,
  publishDevCmsToGame,
  rollbackDevCmsVersion,
} from '../../dev/devApiClient';
import {
  applyPublishedCmsBundle,
  disableCmsDraftPreview,
  enableCmsDraftPreview,
  isCmsDraftPreviewActive,
} from '../../game/cmsRuntimeRegistry';
import type {
  CmsDeveloperStateResponse,
  CmsPublishVersionRecord,
  DevAuthStatus,
  DevSectionId,
} from '../../types/devCentre';

interface DevPublishCentrePanelProps {
  mode: 'publishing' | 'versions';
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
  onJumpToSection: (section: DevSectionId) => void;
  onPreviewInGameAndClose?: () => void;
}

const SECTION_ROUTE_MAP: Record<string, DevSectionId> = {
  assets: 'cms-assets',
  cosmetics: 'cosmetics',
  playmats: 'cms-playmats',
  banners: 'cms-banners',
  world_map: 'cms-world-map',
  storyline: 'cms-storyline',
  quests: 'story-quests',
  npcs: 'cms-npcs',
  unlockables: 'cms-unlockables',
  card_artwork: 'card-database',
};

export const DevPublishCentrePanel: React.FC<DevPublishCentrePanelProps> = ({
  mode,
  authStatus,
  cmsState,
  onCmsStateUpdated,
  onJumpToSection,
  onPreviewInGameAndClose,
}) => {
  const [releaseNotes, setReleaseNotes] = useState('');
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [confirmRollbackVer, setConfirmRollbackVer] = useState<CmsPublishVersionRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewActive, setPreviewActive] = useState(() => isCmsDraftPreviewActive());
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const validation = cmsState?.validation;
  const diff = cmsState?.diff;
  const pubMeta = cmsState?.publishedMeta;
  const versions = cmsState?.versions ?? [];

  const handleToggleDraftPreview = (jumpToGame = false) => {
    if (!cmsState) return;
    if (previewActive && !jumpToGame) {
      disableCmsDraftPreview();
      setPreviewActive(false);
      setFeedback({ kind: 'ok', text: 'Exited Draft Preview Mode — live published game content restored.' });
      return;
    }
    enableCmsDraftPreview(cmsState.draft, cmsState.assets, getInMemoryDevToken());
    setPreviewActive(true);
    if (jumpToGame && onPreviewInGameAndClose) {
      onPreviewInGameAndClose();
    } else {
      setFeedback({
        kind: 'ok',
        text: 'Draft Preview Mode enabled privately in your browser. Close Control Centre to inspect changes live before publishing.',
      });
    }
  };

  const handlePublishToGame = async () => {
    if (!authStatus?.authenticated || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await publishDevCmsToGame(releaseNotes.trim());
      if (res.ok) {
        disableCmsDraftPreview();
        setPreviewActive(false);
        applyPublishedCmsBundle(res.data.published);
        onCmsStateUpdated(res.data.state);
        setReleaseNotes('');
        setConfirmPublishOpen(false);
        setFeedback({
          kind: 'ok',
          text: `IMPORT TO GAME complete! Live Global Content Version is now v${res.data.versionRecord.version}. All players and devices will receive this update automatically.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
        setConfirmPublishOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDiscardDraft = async () => {
    if (!authStatus?.authenticated || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await discardDevCmsDraft();
      if (res.ok) {
        disableCmsDraftPreview();
        setPreviewActive(false);
        onCmsStateUpdated(res.data.state);
        setFeedback({ kind: 'ok', text: 'Discarded unpublished draft changes and reset to current live version.' });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (ver: number) => {
    if (!authStatus?.authenticated || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await rollbackDevCmsVersion(ver);
      if (res.ok) {
        disableCmsDraftPreview();
        setPreviewActive(false);
        applyPublishedCmsBundle(res.data.published);
        onCmsStateUpdated(res.data.state);
        setConfirmRollbackVer(null);
        setFeedback({
          kind: 'ok',
          text: `Rolled back live game content to v${ver} (published globally as v${res.data.versionRecord.version}). Player saves and progression were not touched.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-4 text-xs tabular-nums">
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Live Global Version</div>
          <div className="mt-1 text-xl font-bold text-white">v{pubMeta?.version ?? 0}</div>
          <div className="mt-0.5 truncate text-[11px] text-slate-400">
            {pubMeta?.publishedAt ? new Date(pubMeta.publishedAt).toLocaleString() : 'Base Catalog Only'}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Unpublished Changes</div>
          <div className="mt-1 text-xl font-bold text-amber-300">{diff?.items.length ?? 0}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            +{diff?.addedCount ?? 0} added · {diff?.changedCount ?? 0} edited · {diff?.archivedCount ?? 0} archived
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Validation Status</div>
          <div
            className={`mt-1 text-xl font-bold ${
              (validation?.blockingCount ?? 0) === 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {(validation?.blockingCount ?? 0) === 0 ? 'READY' : `${validation?.blockingCount} BLOCKED`}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {validation?.warningCount ?? 0} non-blocking warning(s)
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Published Snapshots</div>
          <div className="mt-1 text-xl font-bold text-sky-300">{versions.length}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">Safe 1-click rollback history</div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/35 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-400/35 bg-rose-950/30 text-rose-200'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {mode === 'publishing' && (
        <>
          {/* Primary IMPORT TO GAME Action Card */}
          <div className="rounded-xl border border-amber-400/35 bg-[#121530] p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Rocket className="h-4 w-4 text-amber-300" />
                  <span>Global Publishing — IMPORT TO GAME</span>
                </div>
                <p className="text-xs text-slate-300">
                  Draft edits stay strictly private until published. Pressing IMPORT TO GAME validates everything, increments the live global content version, and syncs all players and devices without touching saves or active matches.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!cmsState}
                  onClick={() => handleToggleDraftPreview(!previewActive)}
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold ${
                    previewActive
                      ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                      : 'border-white/15 bg-[#0b0d1f] text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {previewActive ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  <span>{previewActive ? 'Exit Draft Preview' : 'Preview Draft in Game'}</span>
                </button>
                <button
                  type="button"
                  disabled={
                    !authStatus?.authenticated ||
                    busy ||
                    (validation?.blockingCount ?? 0) > 0
                  }
                  onClick={() => setConfirmPublishOpen(true)}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-amber-500 px-5 text-xs font-extrabold tracking-wide text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <Rocket className="h-4 w-4" />
                  <span>{busy ? 'Publishing...' : 'IMPORT TO GAME'}</span>
                </button>
              </div>
            </div>

            {diff && diff.hasChanges && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || busy}
                  onClick={() => void handleDiscardDraft()}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-300"
                >
                  <Undo2 className="h-3 w-3" />
                  <span>Discard all unpublished draft edits</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Validation Report */}
            <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Pre-Publish Validation Checks</span>
                {(validation?.blockingCount ?? 0) === 0 ? (
                  <span className="flex items-center gap-1 font-mono text-[11px] text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                    <span>0 Blocking Errors</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1 font-mono text-[11px] text-rose-300">
                    <ShieldAlert className="h-4 w-4" />
                    <span>{validation?.blockingCount} Blocking Error(s)</span>
                  </span>
                )}
              </div>

              {!validation || validation.issues.length === 0 ? (
                <div className="rounded-lg border border-emerald-400/25 bg-emerald-950/20 p-4 text-emerald-200">
                  All card artwork scans, cosmetics, banners, storylines, quests, NPCs, unlockables, and uploaded assets passed integrity validation.
                </div>
              ) : (
                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {validation.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`rounded-lg border p-3 space-y-1 ${
                        issue.severity === 'blocking'
                          ? 'border-rose-400/35 bg-rose-950/25 text-rose-100'
                          : 'border-amber-400/30 bg-amber-950/20 text-amber-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">
                          {issue.severity === 'blocking' ? 'BLOCKING: ' : 'WARNING: '}
                          {issue.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToSection(SECTION_ROUTE_MAP[issue.section] ?? 'cms-assets')}
                          className="shrink-0 rounded border border-white/20 px-2 py-0.5 text-[10px] font-semibold hover:bg-white/10"
                        >
                          Fix in {issue.section}
                        </button>
                      </div>
                      <p className="text-[11px] opacity-90">{issue.message}</p>
                      <p className="text-[10px] opacity-75">Fix: {issue.fixHint}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Unpublished Changes Summary */}
            <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Pending Draft Changes Summary</span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {diff?.items.length ?? 0} item(s)
                </span>
              </div>

              {!diff || !diff.hasChanges ? (
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-4 text-slate-400">
                  Your draft matches Live Global Version v{pubMeta?.version ?? 0}. Edit any asset, cosmetic, banner, story chapter, quest, or NPC to queue changes.
                </div>
              ) : (
                <div className="max-h-80 divide-y divide-white/5 overflow-y-auto rounded-lg border border-white/10 bg-[#0b0d1f]">
                  {diff.items.map((item, idx) => (
                    <div key={`${item.section}-${item.itemId}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">{item.label}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {item.section} · {item.detail}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[10px] font-bold uppercase ${
                          item.changeType === 'added'
                            ? 'text-emerald-300'
                            : item.changeType === 'archived'
                              ? 'text-slate-400'
                              : item.changeType === 'removed'
                                ? 'text-rose-300'
                                : 'text-amber-300'
                        }`}
                      >
                        {item.changeType}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Version History & Rollback Table (shown in both publishing & versions tabs, primary in versions) */}
      <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-white">
            <History className="h-4 w-4 text-amber-300" />
            <span>Published Version History & Safe Rollback</span>
          </div>
          <span className="text-[11px] text-slate-400">
            Rolling back restores game content only — player accounts & saves are never overwritten.
          </span>
        </div>

        {versions.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-4 text-slate-400">
            No global publications recorded yet. Press IMPORT TO GAME to create Version v1.
          </div>
        ) : (
          <div className="divide-y divide-white/5 overflow-hidden rounded-lg border border-white/10 bg-[#0b0d1f]">
            {versions.map((ver) => {
              const isCurrent = ver.version === pubMeta?.version;
              return (
                <div
                  key={ver.version}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-amber-300">v{ver.version}</span>
                      {isCurrent && (
                        <span className="rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                          LIVE NOW
                        </span>
                      )}
                      {ver.rollbackFromVersion && (
                        <span className="font-mono text-[10px] text-sky-300">
                          (Restored from v{ver.rollbackFromVersion})
                        </span>
                      )}
                      <span className="font-semibold text-white">{ver.releaseNotes}</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {new Date(ver.publishedAt).toLocaleString()} · By {ver.publishedBy} · +{ver.diffSummary.addedCount}{' '}
                      added, {ver.diffSummary.changedCount} changed, {ver.diffSummary.archivedCount} archived · SHA{' '}
                      {ver.sha256.slice(0, 10)}
                    </div>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      disabled={!authStatus?.authenticated || busy}
                      onClick={() => setConfirmRollbackVer(ver)}
                      className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Rollback to v{ver.version}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal for IMPORT TO GAME */}
      {confirmPublishOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-xl border border-amber-400/40 bg-[#121530] p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <Rocket className="h-5 w-5 text-amber-300" />
              <span>Confirm IMPORT TO GAME (Global Publish)</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              This will publish your validated draft globally as{' '}
              <strong className="text-amber-300">Version v{(pubMeta?.version ?? 0) + 1}</strong> for all player accounts and devices. Existing player saves, owned cosmetics, daily timers, and active matches remain protected.
            </p>
            <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 font-mono text-[11px] text-slate-200 tabular-nums space-y-1">
              <div>Items Added: <strong className="text-emerald-300">{diff?.addedCount ?? 0}</strong></div>
              <div>Items Changed: <strong className="text-amber-300">{diff?.changedCount ?? 0}</strong></div>
              <div>Items Archived: <strong className="text-slate-300">{diff?.archivedCount ?? 0}</strong></div>
              <div>
                Playmat Changes:{' '}
                <strong className="text-amber-300">
                  {diff?.items.filter((i) => i.section === 'playmats').length ?? 0}
                </strong>
              </div>
              <div>
                Card Artwork Changes:{' '}
                <strong className="text-sky-300">
                  {diff?.items.filter((i) => i.section === 'card_artwork').length ?? 0}
                </strong>
              </div>
              <div>Validation Warnings: <strong className="text-amber-200">{validation?.warningCount ?? 0}</strong></div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-300">Release Notes (Optional)</label>
              <input
                type="text"
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder="e.g. Added Gala Dress cosmetic & Chapter 6 side quest"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmPublishOpen(false)}
                className="min-h-[40px] rounded-lg border border-white/15 px-4 font-semibold text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePublishToGame()}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-5 font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
                <span>{busy ? 'Publishing...' : 'Confirm & Publish Globally'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Version Rollback */}
      {confirmRollbackVer && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-400/40 bg-[#121530] p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <AlertTriangle className="h-5 w-5 text-amber-300" />
              <span>Confirm Rollback to Version v{confirmRollbackVer.version}</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              This will restore the published content snapshot from <strong>v{confirmRollbackVer.version}</strong> ({confirmRollbackVer.releaseNotes}) and push it live globally as v{(pubMeta?.version ?? 0) + 1}. Player accounts and saves are never modified.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmRollbackVer(null)}
                className="min-h-[40px] rounded-lg border border-white/15 px-4 font-semibold text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRollback(confirmRollbackVer.version)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{busy ? 'Rolling back...' : `Rollback to v${confirmRollbackVer.version}`}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
