import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  Gift,
  Image as ImageIcon,
  Lock,
  Plus,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { ACHIEVEMENTS, CAMPAIGN_CHAPTERS, QUESTS } from '../../data/campaign/storyCampaign';
import {
  DEFAULT_PLAYMAT_ID,
  PLAYMAT_CATALOG,
  PLAYMAT_UNLOCK_RULE_LABELS,
  type PlaymatUnlockRuleType,
} from '../../data/cosmetics/playmatCatalog';
import {
  fetchDevAccountSummaries,
  getCmsAssetPreviewUrl,
  grantDevPlaymatToAccount,
  saveDevCmsDraft,
  uploadDevCmsAsset,
  type DevAccountPlaymatSummary,
} from '../../dev/devApiClient';
import type {
  CmsDeveloperStateResponse,
  CmsPlaymatEntry,
  DevAuthStatus,
} from '../../types/devCentre';
import { prepareImageFileForUpload } from './cmsImageUploadHelper';

interface DevPlaymatsPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
  onJumpToPublish: () => void;
}

const UNLOCK_RULE_OPTIONS: Array<{ value: PlaymatUnlockRuleType; label: string }> = [
  { value: 'main_story', label: 'Story Progression / Main Quest' },
  { value: 'side_quest', label: 'Side Quest Reward' },
  { value: 'achievement', label: 'Achievement Reward' },
  { value: 'milestone', label: 'Player Milestone (Level / Wins)' },
  { value: 'event', label: 'Special Event Reward' },
  { value: 'limited_event', label: 'Future Limited-Time Event' },
  { value: 'developer_grant', label: 'Developer-Granted Reward' },
  { value: 'bits', label: 'Bits Boutique Purchase' },
  { value: 'starter', label: 'Starter / Unlocked for All' },
];

function parseObjectPosition(pos?: string): { x: number; y: number } {
  if (!pos) return { x: 50, y: 50 };
  const parts = pos.trim().split(/\s+/);
  const x = Number.parseFloat(parts[0] ?? '50');
  const y = Number.parseFloat(parts[1] ?? '50');
  return {
    x: Number.isFinite(x) ? Math.max(0, Math.min(100, Math.round(x))) : 50,
    y: Number.isFinite(y) ? Math.max(0, Math.min(100, Math.round(y))) : 50,
  };
}

export const DevPlaymatsPanel: React.FC<DevPlaymatsPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
  onJumpToPublish,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'locked' | 'starter' | 'archived'>('all');
  const [selectedId, setSelectedId] = useState<string>(PLAYMAT_CATALOG[0]?.id ?? DEFAULT_PLAYMAT_ID);
  const [form, setForm] = useState<CmsPlaymatEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showZoneGuides, setShowZoneGuides] = useState(true);

  // Developer Grant state
  const [accounts, setAccounts] = useState<DevAccountPlaymatSummary[]>([]);
  const [grantTarget, setGrantTarget] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const draftPlaymats = useMemo(() => cmsState?.draft.playmats ?? {}, [cmsState]);
  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);
  const playmatAssets = useMemo(
    () =>
      assets.filter(
        (a) =>
          a.status !== 'archived' &&
          (a.category === 'playmat_artwork' || a.category === 'banner_background' || a.category === 'location_background')
      ),
    [assets]
  );

  useEffect(() => {
    if (!authStatus?.authenticated) return;
    let active = true;
    void fetchDevAccountSummaries().then((res) => {
      if (active && res.ok) {
        setAccounts(res.data.accounts);
      }
    });
    return () => {
      active = false;
    };
  }, [authStatus?.authenticated]);

  const allPlaymats = useMemo(() => {
    const map = new Map<string, CmsPlaymatEntry>();
    for (const pm of PLAYMAT_CATALOG) {
      const pos = parseObjectPosition(pm.objectPosition);
      map.set(pm.id, {
        id: pm.id,
        isCustom: Boolean(pm.isCustom),
        name: pm.name,
        theme: pm.theme,
        description: pm.description,
        rarity: pm.rarity,
        artworkUrl: pm.artworkUrl,
        objectPositionX: pos.x,
        objectPositionY: pos.y,
        accentColor: pm.accentColor || '#c084fc',
        surfaceOverlayTint: pm.surfaceOverlayTint || 'rgba(20, 14, 46, 0.24)',
        unlockRuleType: pm.unlockRuleType,
        unlockHint: pm.unlockHint,
        requiredChapter: pm.requiredChapter,
        requiredQuestId: pm.requiredQuestId,
        requiredAchievementId: pm.requiredAchievementId,
        requiredLevel: pm.requiredLevel,
        requiredWins: pm.requiredWins,
        eventTag: pm.eventTag,
        bitsCost: pm.bitsCost ?? 0,
        starterFree: Boolean(pm.starterFree),
        available: pm.available !== false,
        archived: Boolean(pm.archived),
        updatedAt: 0,
      });
    }
    for (const entry of Object.values(draftPlaymats)) {
      map.set(entry.id, entry);
    }
    return Array.from(map.values());
  }, [draftPlaymats]);

  const filteredPlaymats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPlaymats.filter((pm) => {
      if (filterMode === 'locked' && (pm.starterFree || pm.id === DEFAULT_PLAYMAT_ID || pm.archived)) return false;
      if (filterMode === 'starter' && !(pm.starterFree || pm.id === DEFAULT_PLAYMAT_ID)) return false;
      if (filterMode === 'archived' && !pm.archived) return false;
      if (!q) return true;
      return (
        pm.name.toLowerCase().includes(q) ||
        pm.theme.toLowerCase().includes(q) ||
        pm.id.toLowerCase().includes(q) ||
        pm.unlockHint.toLowerCase().includes(q)
      );
    });
  }, [allPlaymats, filterMode, search]);

  const current = useMemo(
    () => allPlaymats.find((p) => p.id === selectedId) ?? filteredPlaymats[0] ?? allPlaymats[0] ?? null,
    [allPlaymats, filteredPlaymats, selectedId]
  );

  const activeForm = form && current && form.id === current.id ? form : current;
  const isDefaultMat = activeForm?.id === DEFAULT_PLAYMAT_ID;

  const resolvePreviewImageUrl = (entry: CmsPlaymatEntry | null): string | null => {
    if (!entry) return null;
    if (entry.imageAssetId) {
      const asset = assets.find((a) => a.id === entry.imageAssetId);
      if (asset) return getCmsAssetPreviewUrl(asset);
    }
    return entry.artworkUrl ?? null;
  };

  const activePreviewUrl = resolvePreviewImageUrl(activeForm);

  const handleSelectPlaymat = (pm: CmsPlaymatEntry) => {
    setSelectedId(pm.id);
    setForm(pm);
    setFeedback(null);
  };

  const handleCreateCustomPlaymat = () => {
    const id = `playmat_custom_${Date.now().toString(36)}`;
    const fresh: CmsPlaymatEntry = {
      id,
      isCustom: true,
      name: 'New Equestria Playmat',
      theme: 'Custom Realm',
      description: 'Custom battle playmat background managed in Developer Mode.',
      rarity: 'Epic',
      artworkUrl: null,
      objectPositionX: 50,
      objectPositionY: 50,
      accentColor: '#c084fc',
      surfaceOverlayTint: 'rgba(20, 14, 46, 0.26)',
      unlockRuleType: 'developer_grant',
      unlockHint: 'Special Reward — Unlock requirement configured in Developer Mode.',
      bitsCost: 0,
      starterFree: false,
      available: true,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedId(id);
    setForm(fresh);
    setFeedback({
      kind: 'ok',
      text: 'Created unsaved custom playmat draft — upload shared artwork, configure unlock rules, and click Save Playmat Draft.',
    });
  };

  const handleUploadPlaymatImage = async (file: File | undefined) => {
    if (!file || !activeForm || !authStatus?.authenticated) return;
    setUploading(true);
    setFeedback(null);
    try {
      const prepared = await prepareImageFileForUpload(file);
      const res = await uploadDevCmsAsset({
        name: `${activeForm.name} Playmat`,
        description: `Shared playmat background for ${activeForm.id}`,
        category: 'playmat_artwork',
        fileName: prepared.fileName,
        dataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        assignedTargetType: 'playmat',
        assignedTargetId: activeForm.id,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm({
          ...activeForm,
          imageAssetId: res.data.asset.id,
          updatedAt: Date.now(),
        });
        setFeedback({
          kind: 'ok',
          text: `Uploaded "${prepared.fileName}" to permanent shared server storage! Click Save Playmat Draft and IMPORT TO GAME to publish globally.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to read playmat image file.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (archiveOverride?: boolean) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const next: CmsPlaymatEntry = {
        ...activeForm,
        starterFree: isDefaultMat ? true : activeForm.unlockRuleType === 'starter' ? true : activeForm.starterFree,
        available: isDefaultMat ? true : activeForm.available,
        archived: isDefaultMat ? false : archiveOverride !== undefined ? archiveOverride : activeForm.archived,
        updatedAt: Date.now(),
      };
      const res = await saveDevCmsDraft({
        playmats: { ...draftPlaymats, [next.id]: next },
        reason:
          archiveOverride === true
            ? `Archived playmat "${next.name}" (existing player ownership preserved)`
            : `Saved playmat "${next.name}" draft`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(next);
        setFeedback({
          kind: 'ok',
          text:
            archiveOverride === true
              ? `Archived "${next.name}" in draft (existing player ownership is preserved). Click IMPORT TO GAME to publish globally.`
              : `Saved "${next.name}" to server CMS draft! Click IMPORT TO GAME to push this playmat update to all players & devices.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleGrantToPlayer = async () => {
    if (!activeForm || !authStatus?.authenticated || !grantTarget.trim()) return;
    setGrantBusy(true);
    setFeedback(null);
    try {
      const res = await grantDevPlaymatToAccount(grantTarget.trim(), activeForm.id);
      if (res.ok) {
        setFeedback({
          kind: 'ok',
          text: res.data.alreadyOwned
            ? `${res.data.displayName} (${res.data.identifier}) already owns "${res.data.playmatName}" — duplicate prevented.`
            : `Granted "${res.data.playmatName}" permanently to ${res.data.displayName} (${res.data.identifier})! It is now unlocked in their Playmat Collection without changing their equipped mat.`,
        });
        const refreshed = await fetchDevAccountSummaries();
        if (refreshed.ok) setAccounts(refreshed.data.accounts);
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setGrantBusy(false);
    }
  };

  const lockedCount = allPlaymats.filter((p) => !p.starterFree && p.id !== DEFAULT_PLAYMAT_ID && !p.archived).length;
  const archivedCount = allPlaymats.filter((p) => p.archived).length;

  return (
    <div className="space-y-4">
      {/* Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121530] p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-4 tabular-nums">
          <div>
            <span className="text-slate-400">Total Playmats: </span>
            <strong className="text-white">{allPlaymats.length}</strong>
          </div>
          <div>
            <span className="text-slate-400">Unlockable Rewards: </span>
            <strong className="text-amber-300">{lockedCount}</strong>
          </div>
          <div>
            <span className="text-slate-400">Draft Edits: </span>
            <strong className="text-sky-300">{Object.keys(draftPlaymats).length}</strong>
          </div>
          {archivedCount > 0 && (
            <div>
              <span className="text-slate-400">Archived: </span>
              <strong className="text-slate-300">{archivedCount}</strong>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateCustomPlaymat}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Custom Playmat</span>
          </button>
          <button
            type="button"
            onClick={onJumpToPublish}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>IMPORT TO GAME</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-100'
              : 'border-rose-400/40 bg-rose-950/40 text-rose-100'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        {/* Left List of All Playmats */}
        <div className="space-y-3 rounded-xl border border-white/10 bg-[#121530] p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search playmats..."
              className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-4 gap-1 text-[11px]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'locked', label: 'Locked' },
                { id: 'starter', label: 'Starter' },
                { id: 'archived', label: 'Archived' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`min-h-[32px] rounded-md font-semibold transition ${
                  filterMode === tab.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/10 bg-[#0b0d1f] text-slate-300 hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
            {filteredPlaymats.map((pm) => {
              const selected = activeForm?.id === pm.id;
              const thumbUrl = resolvePreviewImageUrl(pm);
              const hasDraft = Boolean(draftPlaymats[pm.id]);
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => handleSelectPlaymat(pm)}
                  className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                    selected
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-white/10 bg-[#0b0d1f] hover:border-white/25'
                  }`}
                >
                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-gradient-to-br from-purple-900 to-indigo-950">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={pm.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-purple-200">
                        Classic
                      </div>
                    )}
                    {!pm.starterFree && pm.id !== DEFAULT_PLAYMAT_ID && (
                      <span className="absolute bottom-1 right-1 flex h-4 w-4 items-center justify-center rounded bg-slate-950/85 text-amber-300">
                        <Lock className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-bold text-white">{pm.name}</span>
                      {hasDraft && (
                        <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-sky-300">
                          DRAFT
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-slate-400">
                      {pm.rarity} · {PLAYMAT_UNLOCK_RULE_LABELS[pm.unlockRuleType]}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[9.5px] font-semibold">
                      {pm.id === DEFAULT_PLAYMAT_ID ? (
                        <span className="text-emerald-300">Default Playmat</span>
                      ) : pm.archived ? (
                        <span className="text-slate-400">Archived (Owners Keep)</span>
                      ) : !pm.available ? (
                        <span className="text-rose-300">Disabled</span>
                      ) : pm.starterFree ? (
                        <span className="text-emerald-300">Unlocked for All</span>
                      ) : (
                        <span className="text-amber-300">Locked Reward</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Playmat Detail Editor */}
        {activeForm && (
          <div className="space-y-4 rounded-xl border border-white/10 bg-[#121530] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{activeForm.id}</span>
                </div>
                <h2 className="mt-0.5 text-lg font-bold text-white">{activeForm.name}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowZoneGuides((v) => !v)}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{showZoneGuides ? 'Hide Zone Guides' : 'Show Zone Guides'}</span>
                </button>
                {!isDefaultMat && (
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={() => void handleSave(!activeForm.archived)}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-400/35 bg-slate-800/70 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  >
                    {activeForm.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                    <span>{activeForm.archived ? 'Restore Playmat' : 'Archive Playmat'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || saving}
                  onClick={() => void handleSave()}
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Playmat Draft'}</span>
                </button>
              </div>
            </div>

            {/* Live Battlefield Surface Preview + Shared Image Upload */}
            <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
              <div className="space-y-2">
                <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-amber-300/35 bg-gradient-to-br from-[#2d1a52] to-[#120d29] shadow-xl">
                  {activePreviewUrl ? (
                    <img
                      src={activePreviewUrl}
                      alt={activeForm.name}
                      style={{
                        objectPosition: `${activeForm.objectPositionX}% ${activeForm.objectPositionY}%`,
                      }}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className="h-full w-full"
                      style={{
                        background:
                          'linear-gradient(180deg, #653f7f 0%, #8e61a8 34%, #be8fd0 66%, #d5a7de 100%)',
                      }}
                    />
                  )}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ background: activeForm.surfaceOverlayTint }}
                  />
                  {showZoneGuides && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
                      <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-white/90 drop-shadow">
                        <span>Battlefield Fit Preview</span>
                        <span>Focus {activeForm.objectPositionX}% × {activeForm.objectPositionY}%</span>
                      </div>
                      <div className="mx-auto grid w-[60%] grid-cols-3 gap-2">
                        {[0, 1, 2].map((i) => (
                          <div key={i} className="aspect-[5/7] rounded border border-white/55 bg-white/10" />
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 px-4">
                        {['I', 'II', 'III', 'IV'].map((s) => (
                          <div
                            key={s}
                            className="flex h-5 items-center justify-center rounded border border-white/40 bg-slate-950/40 font-mono text-[10px] font-bold text-white"
                          >
                            {s}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Focal Position Controls */}
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-white/10 bg-[#0b0d1f] p-2.5 text-[11px]">
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-300">
                      <span>Horizontal Focus</span>
                      <span className="font-mono text-amber-300">{activeForm.objectPositionX}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeForm.objectPositionX}
                      onChange={(e) =>
                        setForm({ ...activeForm, objectPositionX: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-300">
                      <span>Vertical Focus</span>
                      <span className="font-mono text-amber-300">{activeForm.objectPositionY}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeForm.objectPositionY}
                      onChange={(e) =>
                        setForm({ ...activeForm, objectPositionY: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400"
                    />
                  </label>
                </div>
              </div>

              {/* Shared Image Replacement + Availability Controls */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b0d1f] p-3 text-xs">
                <div className="font-semibold text-white">Shared Playmat Artwork</div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  Uploaded replacements are stored in permanent shared server storage and distributed globally on{' '}
                  <strong className="text-amber-300">IMPORT TO GAME</strong>.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadPlaymatImage(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploading ? 'Uploading to Shared Storage...' : 'Replace Playmat Image'}</span>
                </button>

                <div>
                  <label className="block text-[11px] text-slate-400">Or Pick Shared CMS Asset</label>
                  <select
                    value={activeForm.imageAssetId ?? ''}
                    onChange={(e) =>
                      setForm({
                        ...activeForm,
                        imageAssetId: e.target.value || undefined,
                      })
                    }
                    className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-xs text-white"
                  >
                    <option value="">Use Built-In Shared Artwork</option>
                    {playmatAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 border-t border-white/10 pt-2.5">
                  <label className="flex items-center justify-between gap-2 text-xs text-slate-200">
                    <span>Available in Collection</span>
                    <input
                      type="checkbox"
                      disabled={isDefaultMat}
                      checked={isDefaultMat ? true : activeForm.available}
                      onChange={(e) => setForm({ ...activeForm, available: e.target.checked })}
                      className="h-4 w-4 accent-amber-400"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs text-slate-200">
                    <span>Unlocked for Everyone (Starter)</span>
                    <input
                      type="checkbox"
                      disabled={isDefaultMat}
                      checked={isDefaultMat ? true : activeForm.starterFree}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          starterFree: e.target.checked,
                          unlockRuleType: e.target.checked ? 'starter' : activeForm.unlockRuleType === 'starter' ? 'developer_grant' : activeForm.unlockRuleType,
                        })
                      }
                      className="h-4 w-4 accent-amber-400"
                    />
                  </label>
                  {activeForm.archived && (
                    <div className="rounded-lg border border-slate-400/30 bg-slate-800/60 p-2 text-[11px] text-slate-300">
                      <ImageIcon className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
                      Archived: hidden from new players, while existing owners retain permanent access and can still equip it.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Metadata Fields */}
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-300">Display Name</label>
                <input
                  type="text"
                  value={activeForm.name}
                  onChange={(e) => setForm({ ...activeForm, name: e.target.value })}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300">Theme Subtitle</label>
                <input
                  type="text"
                  value={activeForm.theme}
                  onChange={(e) => setForm({ ...activeForm, theme: e.target.value })}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300">Rarity Tier</label>
                <select
                  value={activeForm.rarity}
                  onChange={(e) =>
                    setForm({ ...activeForm, rarity: e.target.value as CmsPlaymatEntry['rarity'] })
                  }
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-white"
                >
                  <option value="Starter">Starter</option>
                  <option value="Rare">Rare</option>
                  <option value="Epic">Epic</option>
                  <option value="Legendary">Legendary</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-[11px] text-slate-300">Description</label>
              <textarea
                rows={2}
                value={activeForm.description}
                onChange={(e) => setForm({ ...activeForm, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] p-2.5 text-white"
              />
            </div>

            {/* Flexible Unlock Condition Configuration */}
            <div className="space-y-3 rounded-xl border border-amber-400/25 bg-[#0b0d1f] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-amber-300">Unlock Category &amp; Requirements</div>
                <span className="font-mono text-[10px] text-slate-400">
                  {PLAYMAT_UNLOCK_RULE_LABELS[activeForm.unlockRuleType]}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-300">Unlock Category</label>
                  <select
                    disabled={isDefaultMat}
                    value={activeForm.unlockRuleType}
                    onChange={(e) => {
                      const nextType = e.target.value as PlaymatUnlockRuleType;
                      setForm({
                        ...activeForm,
                        unlockRuleType: nextType,
                        starterFree: nextType === 'starter',
                      });
                    }}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white disabled:opacity-50"
                  >
                    {UNLOCK_RULE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-300">Player-Facing Unlock Hint</label>
                  <input
                    type="text"
                    value={activeForm.unlockHint}
                    onChange={(e) => setForm({ ...activeForm, unlockHint: e.target.value })}
                    placeholder="e.g. Complete Chapter 3 or win 10 duels"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#121530] px-3 text-white"
                  />
                </div>
              </div>

              {/* Conditional Requirement Inputs */}
              <div className="grid gap-3 sm:grid-cols-3">
                {activeForm.unlockRuleType === 'main_story' && (
                  <div>
                    <label className="block text-[11px] text-slate-300">Required Story Chapter</label>
                    <select
                      value={activeForm.requiredChapter ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          requiredChapter: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                    >
                      <option value="">None (Quest-only or Locked)</option>
                      {CAMPAIGN_CHAPTERS.map((ch) => (
                        <option key={ch.number} value={ch.number}>
                          Chapter {ch.number}: {ch.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(activeForm.unlockRuleType === 'main_story' ||
                  activeForm.unlockRuleType === 'side_quest' ||
                  activeForm.unlockRuleType === 'event' ||
                  activeForm.unlockRuleType === 'limited_event') && (
                  <div>
                    <label className="block text-[11px] text-slate-300">Required Quest Completion</label>
                    <select
                      value={activeForm.requiredQuestId ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          requiredQuestId: e.target.value || undefined,
                        })
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                    >
                      <option value="">No specific quest (stays locked)</option>
                      {QUESTS.map((q) => (
                        <option key={q.id} value={q.id}>
                          [{q.type}] {q.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeForm.unlockRuleType === 'achievement' && (
                  <div>
                    <label className="block text-[11px] text-slate-300">Required Achievement</label>
                    <select
                      value={activeForm.requiredAchievementId ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          requiredAchievementId: e.target.value || undefined,
                        })
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                    >
                      <option value="">No specific achievement (stays locked)</option>
                      {ACHIEVEMENTS.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeForm.unlockRuleType === 'milestone' && (
                  <>
                    <div>
                      <label className="block text-[11px] text-slate-300">Required Player Level</label>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={activeForm.requiredLevel ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...activeForm,
                            requiredLevel: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        placeholder="e.g. 10"
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-300">Required Matches Won</label>
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={activeForm.requiredWins ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...activeForm,
                            requiredWins: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        placeholder="e.g. 15"
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                      />
                    </div>
                  </>
                )}

                {(activeForm.unlockRuleType === 'event' || activeForm.unlockRuleType === 'limited_event') && (
                  <div>
                    <label className="block text-[11px] text-slate-300">Event Name / Season Tag</label>
                    <input
                      type="text"
                      value={activeForm.eventTag ?? ''}
                      onChange={(e) => setForm({ ...activeForm, eventTag: e.target.value || undefined })}
                      placeholder="e.g. Summer Sun Celebration 2026"
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                    />
                  </div>
                )}

                {activeForm.unlockRuleType === 'bits' && (
                  <div>
                    <label className="block text-[11px] text-slate-300">Bits Cost</label>
                    <input
                      type="number"
                      min={0}
                      value={activeForm.bitsCost}
                      onChange={(e) => setForm({ ...activeForm, bitsCost: Math.max(0, Number(e.target.value) || 0) })}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#121530] px-2.5 text-white"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Developer-Granted Reward Section */}
            {!isDefaultMat && (
              <div className="space-y-2.5 rounded-xl border border-emerald-400/25 bg-emerald-950/20 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-emerald-300">
                  <Gift className="h-4 w-4" />
                  <span>Grant Playmat Reward Directly to a Player Account</span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Permanently unlocks <strong className="text-white">{activeForm.name}</strong> on the target player&apos;s account across all devices, prevents duplicates, sends an unlock notification, and never auto-equips over their current playmat.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    list="dev-playmat-grant-accounts"
                    value={grantTarget}
                    onChange={(e) => setGrantTarget(e.target.value)}
                    placeholder="Player username / identifier..."
                    className="min-h-[38px] flex-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                  <datalist id="dev-playmat-grant-accounts">
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.identifier}>
                        {acc.displayName} ({acc.ownedPlaymatIds.length} playmats)
                      </option>
                    ))}
                  </datalist>
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || !grantTarget.trim() || grantBusy}
                    onClick={() => void handleGrantToPlayer()}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    <span>{grantBusy ? 'Granting...' : 'Grant Playmat'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
