import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Plus,
  Save,
  Upload,
} from 'lucide-react';
import { PROFILE_BANNERS } from '../../data/cosmetics/profileCosmetics';
import { EQUESTRIA_LOCATIONS } from '../../data/locations/equestriaLocations';
import {
  getCmsAssetPreviewUrl,
  saveDevCmsDraft,
  uploadDevCmsAsset,
} from '../../dev/devApiClient';
import type {
  CmsBannerBackgroundEntry,
  CmsBannerTargetType,
  CmsDeveloperStateResponse,
  DevAuthStatus,
} from '../../types/devCentre';
import { prepareImageFileForUpload } from './cmsImageUploadHelper';

interface DevBannerBackgroundPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
}

const TARGET_TYPE_OPTIONS: Array<{ value: CmsBannerTargetType; label: string }> = [
  { value: 'player_banner', label: 'Player Profile Banner' },
  { value: 'banner_background', label: 'Banner Background' },
  { value: 'main_menu_background', label: 'Main Menu Background' },
  { value: 'interface_background', label: 'Game Interface Background' },
  { value: 'loading_screen', label: 'Loading Screen' },
  { value: 'location_background', label: 'Location Background' },
];

export const DevBannerBackgroundPanel: React.FC<DevBannerBackgroundPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
}) => {
  const [targetFilter, setTargetFilter] = useState<'ALL' | CmsBannerTargetType>('ALL');
  const [selectedId, setSelectedId] = useState<string>(PROFILE_BANNERS[0]?.id ?? 'banner_royal_twilight');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const draftBanners = useMemo(() => cmsState?.draft.banners ?? {}, [cmsState]);
  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);

  // Unified list: all baseline profile banners + all CMS draft/published banners & backgrounds
  const allEntries = useMemo(() => {
    const map = new Map<string, CmsBannerBackgroundEntry>();
    for (const base of PROFILE_BANNERS) {
      map.set(base.id, {
        id: base.id,
        isCustom: false,
        label: base.label,
        description: base.description,
        targetType: 'player_banner',
        accentColor: base.accentColor,
        gradientClass: base.gradientClass,
        objectFit: 'cover',
        objectPositionX: 50,
        objectPositionY: 50,
        aspectRatio: '3:1',
        rarity: base.rarity,
        unlockHint: base.unlockHint,
        bitsCost: base.unlockRule.bitsCost ?? 0,
        starterFree: Boolean(base.starterFree),
        active: true,
        archived: false,
        updatedAt: 0,
      });
    }
    for (const entry of Object.values(draftBanners)) {
      map.set(entry.id, entry);
    }
    return Array.from(map.values()).filter((e) =>
      targetFilter === 'ALL' ? true : e.targetType === targetFilter
    );
  }, [draftBanners, targetFilter]);

  const currentEntry = useMemo(
    () => allEntries.find((e) => e.id === selectedId) ?? allEntries[0] ?? null,
    [allEntries, selectedId]
  );

  const [form, setForm] = useState<CmsBannerBackgroundEntry | null>(null);
  const activeForm = form && currentEntry && form.id === currentEntry.id ? form : currentEntry;

  const selectEntry = (entry: CmsBannerBackgroundEntry) => {
    setSelectedId(entry.id);
    setForm({ ...entry });
    setFeedback(null);
  };

  const handleCreateNew = () => {
    const id = `banner_custom_${Date.now().toString(36)}`;
    const fresh: CmsBannerBackgroundEntry = {
      id,
      isCustom: true,
      label: 'New Royal Banner',
      description: 'Custom banner artwork uploaded via Developer Mode.',
      targetType: targetFilter === 'ALL' ? 'player_banner' : targetFilter,
      locationId: targetFilter === 'location_background' ? EQUESTRIA_LOCATIONS[0]?.id : undefined,
      accentColor: '#f59e0b',
      gradientClass: 'from-[#1e1b52] via-[#151842] to-[#0b102d]',
      objectFit: 'cover',
      objectPositionX: 50,
      objectPositionY: 50,
      aspectRatio: targetFilter === 'player_banner' || targetFilter === 'ALL' ? '3:1' : '16:9',
      rarity: 'Rare',
      unlockHint: 'Available from the start',
      bitsCost: 0,
      starterFree: true,
      active: true,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedId(id);
    setForm(fresh);
    setFeedback('Created unsaved banner draft — upload or attach artwork and click Save Draft.');
  };

  const handleUploadBannerImage = async (file: File) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const prepared = await prepareImageFileForUpload(file);
      const assetCat =
        activeForm.targetType === 'player_banner'
          ? 'player_banner'
          : activeForm.targetType === 'banner_background'
            ? 'banner_background'
            : activeForm.targetType === 'main_menu_background'
              ? 'menu_background'
              : activeForm.targetType === 'loading_screen'
                ? 'loading_screen'
                : 'location_background';

      const res = await uploadDevCmsAsset({
        name: `${activeForm.label} Artwork`,
        category: assetCat,
        fileName: prepared.fileName,
        dataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        assignedTargetType: 'banner',
        assignedTargetId: activeForm.id,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm({ ...activeForm, imageAssetId: res.data.asset.id });
        setFeedback(`Uploaded "${res.data.asset.name}" and linked to "${activeForm.label}". Click Save Draft to keep.`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } catch (err) {
      setFeedback(`Error: ${err instanceof Error ? err.message : 'Upload failed.'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async (archiveOverride?: boolean) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextEntry: CmsBannerBackgroundEntry = {
        ...activeForm,
        archived: archiveOverride !== undefined ? archiveOverride : activeForm.archived,
        updatedAt: Date.now(),
      };
      const nextBanners = {
        ...draftBanners,
        [nextEntry.id]: nextEntry,
      };
      const res = await saveDevCmsDraft({
        banners: nextBanners,
        reason: archiveOverride
          ? `Archived banner/background "${nextEntry.label}"`
          : `Saved banner/background draft "${nextEntry.label}"`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(nextEntry);
        setFeedback(`Saved "${nextEntry.label}" to draft. Use IMPORT TO GAME to publish live to all players.`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const linkedAsset = useMemo(
    () => (activeForm?.imageAssetId ? assets.find((a) => a.id === activeForm.imageAssetId) ?? null : null),
    [activeForm, assets]
  );

  const previewAspectClass =
    activeForm?.aspectRatio === '3:1'
      ? 'aspect-[3/1]'
      : activeForm?.aspectRatio === '4:3'
        ? 'aspect-[4/3]'
        : activeForm?.aspectRatio === '1:1'
          ? 'aspect-square max-w-[260px]'
          : 'aspect-video';

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value as 'ALL' | CmsBannerTargetType)}
            className="min-h-[40px] rounded-lg border border-white/15 bg-[#121530] px-3 text-xs text-white"
          >
            <option value="ALL">All Banners & Backgrounds ({allEntries.length})</option>
            {TARGET_TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleCreateNew}
          className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          <Plus className="h-4 w-4" />
          <span>New Banner / Background</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
          <div className="border-b border-white/10 px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Banners & Screen Backgrounds ({allEntries.length})
          </div>
          <div className="max-h-[540px] divide-y divide-white/5 overflow-y-auto">
            {allEntries.map((item) => {
              const isSel = activeForm?.id === item.id;
              const thumb = item.imageAssetId ? assets.find((a) => a.id === item.imageAssetId) : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectEntry(item)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs ${
                    isSel ? 'bg-amber-500/15 text-white' : 'hover:bg-white/5 text-slate-200'
                  }`}
                >
                  <div
                    className={`h-9 w-14 shrink-0 overflow-hidden rounded border border-white/15 bg-gradient-to-br ${item.gradientClass}`}
                  >
                    {thumb && (
                      <img
                        src={getCmsAssetPreviewUrl(thumb)}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{item.label}</div>
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {item.targetType.replace(/_/g, ' ')} {item.archived ? '· ARCHIVED' : ''}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Live Preview & Visual Editor */}
        <div className="lg:col-span-8 space-y-4">
          {activeForm && (
            <>
              {/* Live In-Game Preview */}
              <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-white">
                    <Layers className="h-4 w-4 text-amber-300" />
                    <span>Live In-Game Preview ({activeForm.aspectRatio})</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    Focal Point: {activeForm.objectPositionX}% × {activeForm.objectPositionY}% · {activeForm.objectFit}
                  </span>
                </div>

                <div
                  className={`relative mx-auto w-full overflow-hidden rounded-xl border border-white/15 bg-gradient-to-br ${activeForm.gradientClass} ${previewAspectClass}`}
                >
                  {linkedAsset ? (
                    <img
                      src={getCmsAssetPreviewUrl(linkedAsset)}
                      alt={activeForm.label}
                      className="h-full w-full"
                      style={{
                        objectFit: activeForm.objectFit,
                        objectPosition: `${activeForm.objectPositionX}% ${activeForm.objectPositionY}%`,
                      }}
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center text-xs text-slate-300/80">
                      <ImageIcon className="mb-1 h-6 w-6 opacity-70" />
                      <span>Gradient Preview — Upload custom artwork below</span>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/60 via-transparent to-slate-950/40" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
                    <div>
                      <div className="text-sm font-bold text-white drop-shadow">{activeForm.label}</div>
                      <div className="text-[11px] text-slate-200/90 drop-shadow">
                        {activeForm.targetType === 'player_banner'
                          ? 'Lv. 12 · Ponyville Archivist'
                          : activeForm.description}
                      </div>
                    </div>
                    <span
                      className="h-3 w-3 rounded-full border border-white/40"
                      style={{ backgroundColor: activeForm.accentColor }}
                    />
                  </div>
                </div>
              </div>

              {/* Editor Form */}
              <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-300">Display Name</label>
                    <input
                      type="text"
                      value={activeForm.label}
                      onChange={(e) => setForm({ ...activeForm, label: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Screen / Placement Target</label>
                    <select
                      value={activeForm.targetType}
                      onChange={(e) =>
                        setForm({ ...activeForm, targetType: e.target.value as CmsBannerTargetType })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      {TARGET_TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {activeForm.targetType === 'location_background' && (
                  <div>
                    <label className="block text-[11px] text-slate-300">Assigned Equestria Location</label>
                    <select
                      value={activeForm.locationId ?? EQUESTRIA_LOCATIONS[0]?.id ?? ''}
                      onChange={(e) => setForm({ ...activeForm, locationId: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      {EQUESTRIA_LOCATIONS.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({loc.region})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-slate-300">Description</label>
                  <input
                    type="text"
                    value={activeForm.description}
                    onChange={(e) => setForm({ ...activeForm, description: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>

                {/* Artwork Picker + Direct Upload */}
                <div className="grid gap-3 sm:grid-cols-12 items-end">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] text-slate-300">Linked Artwork Asset</label>
                    <select
                      value={activeForm.imageAssetId ?? ''}
                      onChange={(e) =>
                        setForm({ ...activeForm, imageAssetId: e.target.value || undefined })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      <option value="">No custom image (use theme gradient)</option>
                      {assets
                        .filter((a) => a.status !== 'archived')
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.category})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadBannerImage(file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={!authStatus?.authenticated || saving}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Image</span>
                    </button>
                  </div>
                </div>

                {/* Crop / Scaling / Focal Position Controls */}
                <div className="grid gap-3 sm:grid-cols-4 border-t border-white/10 pt-3">
                  <div>
                    <label className="block text-[11px] text-slate-300">Scaling / Fit</label>
                    <select
                      value={activeForm.objectFit}
                      onChange={(e) =>
                        setForm({ ...activeForm, objectFit: e.target.value as 'cover' | 'contain' })
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2 text-xs text-white"
                    >
                      <option value="cover">Cover (Fill Frame)</option>
                      <option value="contain">Contain (No Crop)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Aspect Preview</label>
                    <select
                      value={activeForm.aspectRatio}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          aspectRatio: e.target.value as CmsBannerBackgroundEntry['aspectRatio'],
                        })
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2 text-xs text-white"
                    >
                      <option value="3:1">3:1 Profile Banner</option>
                      <option value="16:9">16:9 Widescreen BG</option>
                      <option value="4:3">4:3 Panel</option>
                      <option value="1:1">1:1 Square</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Horizontal Focus ({activeForm.objectPositionX}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeForm.objectPositionX}
                      onChange={(e) => setForm({ ...activeForm, objectPositionX: Number(e.target.value) })}
                      className="mt-2 w-full accent-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Vertical Focus ({activeForm.objectPositionY}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activeForm.objectPositionY}
                      onChange={(e) => setForm({ ...activeForm, objectPositionY: Number(e.target.value) })}
                      className="mt-2 w-full accent-amber-400"
                    />
                  </div>
                </div>

                {/* Unlock & Availability */}
                <div className="grid gap-3 sm:grid-cols-3 border-t border-white/10 pt-3">
                  <div>
                    <label className="block text-[11px] text-slate-300">Rarity</label>
                    <select
                      value={activeForm.rarity}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          rarity: e.target.value as CmsBannerBackgroundEntry['rarity'],
                        })
                      }
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2 text-xs text-white"
                    >
                      <option value="Common">Common</option>
                      <option value="Uncommon">Uncommon</option>
                      <option value="Rare">Rare</option>
                      <option value="Epic">Epic</option>
                      <option value="Legendary">Legendary</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Bits Cost (0 = free/reward)</label>
                    <input
                      type="number"
                      min={0}
                      value={activeForm.bitsCost}
                      onChange={(e) => setForm({ ...activeForm, bitsCost: Math.max(0, Number(e.target.value) || 0) })}
                      className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 font-mono text-xs text-white tabular-nums"
                    />
                  </div>
                  <div className="flex items-end gap-3 pb-1.5">
                    <label className="flex items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={activeForm.starterFree}
                        onChange={(e) => setForm({ ...activeForm, starterFree: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Starter Unlocked</span>
                    </label>
                    <label className="flex items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={activeForm.active}
                        onChange={(e) => setForm({ ...activeForm, active: e.target.checked })}
                        className="accent-amber-400"
                      />
                      <span>Active</span>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={() => void handleSaveDraft(!activeForm.archived)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-40"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>{activeForm.archived ? 'Unarchive' : 'Archive Banner'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={() => void handleSaveDraft()}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Banner Draft'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
