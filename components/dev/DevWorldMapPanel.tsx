import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  GitBranch,
  MapPin,
  Plus,
  Rocket,
  Save,
  Trash2,
} from 'lucide-react';
import { CAMPAIGN_CHAPTERS, QUESTS } from '../../data/campaign/storyCampaign';
import { EQUESTRIA_NPCS } from '../../data/characters/npcs';
import {
  EQUESTRIA_LOCATIONS,
  EQUESTRIA_REGIONS,
  UNLABELED_MAP_FEATURES,
  WORLD_MAP_IMAGE_URL,
} from '../../data/locations/equestriaLocations';
import { saveDevCmsDraft } from '../../dev/devApiClient';
import type {
  CmsDeveloperStateResponse,
  CmsWorldLocationEntry,
  CmsWorldLocationPoiEntry,
  CmsWorldRegionEntry,
  DevAuthStatus,
} from '../../types/devCentre';

interface DevWorldMapPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
  onJumpToPublish?: () => void;
}

type WorldTab = 'locations' | 'regions' | 'relationships';

function toLocationEntry(loc: (typeof EQUESTRIA_LOCATIONS)[number]): CmsWorldLocationEntry {
  return {
    id: loc.id,
    isCustom: false,
    name: loc.name,
    mapPrintedName: loc.mapPrintedName,
    regionId: loc.regionId,
    region: loc.region,
    tagline: loc.tagline,
    description: loc.description,
    mapX: loc.mapX,
    mapY: loc.mapY,
    mapPlacement: loc.mapPlacement,
    parentLocationId: loc.parentLocationId,
    unlockChapter: loc.unlockChapter,
    storyOrder: loc.storyOrder,
    unlockHint: loc.unlockHint ?? '',
    connectedLocationIds: [...loc.connectedLocationIds],
    geographicalFeatures: [...loc.geographicalFeatures],
    npcIds: [...loc.npcIds],
    duelOpponentId: loc.duelOpponentId,
    pois: loc.pois.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      rewardBits: p.rewardBits,
      rewardXp: p.rewardXp,
      rewardCardId: p.rewardCardId,
      loreEntry: p.loreEntry,
      isHiddenDiscovery: p.isHiddenDiscovery,
    })),
    archived: false,
    updatedAt: Date.now(),
  };
}

function toRegionEntry(reg: (typeof EQUESTRIA_REGIONS)[number]): CmsWorldRegionEntry {
  return {
    id: reg.id,
    isCustom: false,
    name: reg.name,
    mapPrintedLabel: reg.mapPrintedLabel,
    tagline: reg.tagline,
    description: reg.description,
    geographicalBoundaries: reg.geographicalBoundaries,
    unlockChapter: reg.unlockChapter,
    unlockRequirementText: reg.unlockRequirementText,
    locationIds: [...reg.locationIds],
    primaryStoryChapter: reg.primaryStoryChapter,
    accentColor: reg.accentColor,
    badgeX: reg.badgeX,
    badgeY: reg.badgeY,
    archived: false,
    updatedAt: Date.now(),
  };
}

export const DevWorldMapPanel: React.FC<DevWorldMapPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
  onJumpToPublish,
}) => {
  const [tab, setTab] = useState<WorldTab>('locations');
  const [clickToPlace, setClickToPlace] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const mergedRegions = useMemo<CmsWorldRegionEntry[]>(() => {
    const draftMap = cmsState?.draft.worldRegions ?? {};
    const out: CmsWorldRegionEntry[] = [];
    const seen = new Set<string>();
    for (const base of EQUESTRIA_REGIONS) {
      seen.add(base.id);
      const ov = draftMap[base.id];
      out.push(ov ? { ...toRegionEntry(base), ...ov, id: base.id } : toRegionEntry(base));
    }
    for (const [id, ov] of Object.entries(draftMap)) {
      if (!seen.has(id)) out.push({ ...ov, id });
    }
    return out;
  }, [cmsState]);

  const mergedLocations = useMemo<CmsWorldLocationEntry[]>(() => {
    const draftMap = cmsState?.draft.worldLocations ?? {};
    const out: CmsWorldLocationEntry[] = [];
    const seen = new Set<string>();
    for (const base of EQUESTRIA_LOCATIONS) {
      seen.add(base.id);
      const ov = draftMap[base.id];
      out.push(ov ? { ...toLocationEntry(base), ...ov, id: base.id } : toLocationEntry(base));
    }
    for (const [id, ov] of Object.entries(draftMap)) {
      if (!seen.has(id)) out.push({ ...ov, id });
    }
    return out;
  }, [cmsState]);

  const [selectedLocId, setSelectedLocId] = useState<string>(() => EQUESTRIA_LOCATIONS[0]?.id ?? 'ponyville');
  const [selectedRegId, setSelectedRegId] = useState<string>(() => EQUESTRIA_REGIONS[0]?.id ?? 'heartlands');

  const [locForm, setLocForm] = useState<CmsWorldLocationEntry | null>(null);
  const [regForm, setRegForm] = useState<CmsWorldRegionEntry | null>(null);

  const activeLoc = useMemo(
    () =>
      (locForm && locForm.id === selectedLocId ? locForm : null) ??
      mergedLocations.find((l) => l.id === selectedLocId) ??
      mergedLocations[0] ??
      null,
    [locForm, selectedLocId, mergedLocations]
  );

  const activeReg = useMemo(
    () =>
      (regForm && regForm.id === selectedRegId ? regForm : null) ??
      mergedRegions.find((r) => r.id === selectedRegId) ??
      mergedRegions[0] ??
      null,
    [regForm, selectedRegId, mergedRegions]
  );

  const selectLocation = (loc: CmsWorldLocationEntry) => {
    setSelectedLocId(loc.id);
    setLocForm({
      ...loc,
      connectedLocationIds: [...(loc.connectedLocationIds ?? [])],
      geographicalFeatures: [...(loc.geographicalFeatures ?? [])],
      npcIds: [...(loc.npcIds ?? [])],
      pois: (loc.pois ?? []).map((p) => ({ ...p })),
    });
    setFeedback(null);
  };

  const selectRegion = (reg: CmsWorldRegionEntry) => {
    setSelectedRegId(reg.id);
    setRegForm({ ...reg, locationIds: [...(reg.locationIds ?? [])] });
    setFeedback(null);
  };

  const patchLocForm = (patch: Partial<CmsWorldLocationEntry>) => {
    if (!activeLoc) return;
    setLocForm({
      ...activeLoc,
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const patchRegForm = (patch: Partial<CmsWorldRegionEntry>) => {
    if (!activeReg) return;
    setRegForm({
      ...activeReg,
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!clickToPlace || !activeLoc) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
    const clampedX = Math.max(2, Math.min(98, x));
    const clampedY = Math.max(4, Math.min(96, y));
    patchLocForm({ mapX: clampedX, mapY: clampedY });
    setFeedback({
      kind: 'ok',
      text: `Moved "${activeLoc.name}" marker to (${clampedX}%, ${clampedY}%). Click Save Draft to persist.`,
    });
  };

  const handleCreateCustomLocation = () => {
    const slug = `custom_loc_${Date.now().toString(36).slice(-4)}`;
    const firstReg = mergedRegions[0];
    const fresh: CmsWorldLocationEntry = {
      id: slug,
      isCustom: true,
      name: 'New Equestria Landmark',
      mapPrintedName: 'New Equestria Landmark',
      regionId: firstReg?.id ?? 'heartlands',
      region: firstReg?.name ?? 'Heartlands',
      tagline: 'Newly charted frontier location',
      description: 'Describe this location, its geographical traits, and why players travel here.',
      mapX: 50,
      mapY: 50,
      mapPlacement: 'primary_banner',
      unlockChapter: 1,
      unlockHint: 'Available in Chapter 1',
      connectedLocationIds: ['ponyville'],
      geographicalFeatures: ['Open Trail'],
      npcIds: [],
      pois: [],
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedLocId(slug);
    setLocForm(fresh);
    setTab('locations');
    setFeedback({ kind: 'ok', text: `Created draft location "${slug}". Edit details and Save Draft.` });
  };

  const handleCreateCustomRegion = () => {
    const slug = `custom_region_${Date.now().toString(36).slice(-4)}`;
    const fresh: CmsWorldRegionEntry = {
      id: slug,
      isCustom: true,
      name: 'New Frontier Region',
      mapPrintedLabel: 'NEW FRONTIER',
      tagline: 'Uncharted territories beyond the known borders',
      description: 'Describe the geography, climate, and story role of this new region.',
      geographicalBoundaries: 'Bordering the outer edges of Equestria.',
      unlockChapter: 5,
      unlockRequirementText: 'Unlocks after Chapter 5.',
      locationIds: [],
      primaryStoryChapter: 5,
      accentColor: '#38bdf8',
      badgeX: 50,
      badgeY: 50,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedRegId(slug);
    setRegForm(fresh);
    setTab('regions');
    setFeedback({ kind: 'ok', text: `Created draft region "${slug}". Edit details and Save Draft.` });
  };

  const handleSaveLocationDraft = async () => {
    if (!authStatus?.authenticated || !activeLoc || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const regionMatch = mergedRegions.find((r) => r.id === activeLoc.regionId);
      const entryToSave: CmsWorldLocationEntry = {
        ...activeLoc,
        region: regionMatch?.name ?? activeLoc.region,
        updatedAt: Date.now(),
      };
      const nextLocations = {
        ...(cmsState?.draft.worldLocations ?? {}),
        [entryToSave.id]: entryToSave,
      };
      const res = await saveDevCmsDraft({
        worldLocations: nextLocations,
        reason: `Updated world location "${entryToSave.name}" (${entryToSave.id})`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setLocForm(entryToSave);
        setFeedback({
          kind: 'ok',
          text: `Saved draft for "${entryToSave.name}". Publish via IMPORT TO GAME to push live to all players.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRegionDraft = async () => {
    if (!authStatus?.authenticated || !activeReg || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const entryToSave: CmsWorldRegionEntry = {
        ...activeReg,
        updatedAt: Date.now(),
      };
      const nextRegions = {
        ...(cmsState?.draft.worldRegions ?? {}),
        [entryToSave.id]: entryToSave,
      };
      const res = await saveDevCmsDraft({
        worldRegions: nextRegions,
        reason: `Updated world region "${entryToSave.name}" (${entryToSave.id})`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setRegForm(entryToSave);
        setFeedback({
          kind: 'ok',
          text: `Saved draft for region "${entryToSave.name}". Publish via IMPORT TO GAME to apply globally.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setSaving(false);
    }
  };

  const addPoi = () => {
    if (!activeLoc) return;
    const nextPoi: CmsWorldLocationPoiEntry = {
      id: `poi-${activeLoc.id}-${Date.now().toString(36).slice(-3)}`,
      name: 'New Landmark Discovery',
      description: 'Inspect this landmark for lore and rewards.',
      rewardBits: 40,
      rewardXp: 25,
      loreEntry: '',
      isHiddenDiscovery: false,
    };
    patchLocForm({ pois: [...(activeLoc.pois ?? []), nextPoi] });
  };

  const updatePoi = (idx: number, patch: Partial<CmsWorldLocationPoiEntry>) => {
    if (!activeLoc) return;
    const list = (activeLoc.pois ?? []).map((p, i) => (i === idx ? { ...p, ...patch } : p));
    patchLocForm({ pois: list });
  };

  const removePoi = (idx: number) => {
    if (!activeLoc) return;
    patchLocForm({ pois: (activeLoc.pois ?? []).filter((_, i) => i !== idx) });
  };

  const toggleNeighbor = (neighborId: string) => {
    if (!activeLoc || neighborId === activeLoc.id) return;
    const existing = activeLoc.connectedLocationIds ?? [];
    const next = existing.includes(neighborId)
      ? existing.filter((id) => id !== neighborId)
      : [...existing, neighborId];
    patchLocForm({ connectedLocationIds: next });
  };

  const flaggedLocations = EQUESTRIA_LOCATIONS.filter((l) => l.flaggedForReview);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121530] p-4">
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <Compass className="h-5 w-5 text-amber-400" />
            <span>World Map &amp; Regions Manager</span>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            {mergedRegions.length} Regions · {mergedLocations.length} Mapped Locations ·{' '}
            {UNLABELED_MAP_FEATURES.length} Unlabeled Area Flagged · Authoritative 16:9 Equestria Map
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateCustomLocation}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-100 hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Location</span>
          </button>
          <button
            type="button"
            onClick={handleCreateCustomRegion}
            className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-100 hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Region</span>
          </button>
          {onJumpToPublish && (
            <button
              type="button"
              onClick={onJumpToPublish}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Rocket className="h-3.5 w-3.5" />
              <span>IMPORT TO GAME</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'locations', label: `Locations & Pin Placement (${mergedLocations.length})` },
            { id: 'regions', label: `World Regions (${mergedRegions.length})` },
            {
              id: 'relationships',
              label: `World Graph & Review Flags (${flaggedLocations.length + UNLABELED_MAP_FEATURES.length})`,
            },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition ${
              tab === item.id
                ? 'bg-indigo-600 text-white'
                : 'border border-white/10 bg-[#121530] text-slate-300 hover:bg-white/5'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-400/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB 1: LOCATIONS & INTERACTIVE 16:9 PIN EDITOR */}
      {tab === 'locations' && (
        <div className="space-y-4">
          {/* Interactive 16:9 Authoritative Map Canvas */}
          <div className="rounded-xl border border-white/10 bg-[#0d1026] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-200">
                Authoritative World Map Preview (16:9) ·{' '}
                {activeLoc ? `${activeLoc.name} (${activeLoc.mapX}%, ${activeLoc.mapY}%)` : 'Select a location'}
              </div>
              <button
                type="button"
                onClick={() => setClickToPlace((v) => !v)}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  clickToPlace
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>{clickToPlace ? 'Click Map to Place Active Pin (ON)' : 'Click-to-Move Pin (OFF)'}</span>
              </button>
            </div>

            <div
              onClick={handleMapClick}
              className={`relative w-full overflow-hidden rounded-lg border border-white/15 bg-slate-950 aspect-[16/9] ${
                clickToPlace ? 'cursor-crosshair ring-2 ring-amber-400/60' : ''
              }`}
            >
              <img
                src={WORLD_MAP_IMAGE_URL}
                alt="Legends of Equestria Authoritative World Map"
                className="h-full w-full select-none object-cover"
                draggable={false}
              />

              {/* Connected route lines for active location */}
              <svg
                viewBox="0 0 1000 562.5"
                className="pointer-events-none absolute inset-0 h-full w-full"
                preserveAspectRatio="none"
              >
                {activeLoc &&
                  (activeLoc.connectedLocationIds ?? []).map((nid) => {
                    const target = mergedLocations.find((l) => l.id === nid);
                    if (!target) return null;
                    return (
                      <line
                        key={`${activeLoc.id}-${target.id}`}
                        x1={activeLoc.mapX * 10}
                        y1={activeLoc.mapY * 5.625}
                        x2={target.mapX * 10}
                        y2={target.mapY * 5.625}
                        stroke="#fbbf24"
                        strokeWidth="3.5"
                        strokeDasharray="8 6"
                        opacity="0.9"
                      />
                    );
                  })}
              </svg>

              {/* Location markers */}
              {mergedLocations.map((loc) => {
                const isSelected = activeLoc?.id === loc.id;
                const displayX = isSelected && activeLoc ? activeLoc.mapX : loc.mapX;
                const displayY = isSelected && activeLoc ? activeLoc.mapY : loc.mapY;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={(ev) => {
                      if (clickToPlace) return;
                      ev.stopPropagation();
                      selectLocation(loc);
                    }}
                    style={{ left: `${displayX}%`, top: `${displayY}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold shadow-lg transition ${
                      isSelected
                        ? 'z-20 border-amber-300 bg-amber-500 text-slate-950 scale-105'
                        : loc.archived
                          ? 'z-10 border-rose-400/60 bg-slate-900/85 text-rose-200 opacity-75'
                          : 'z-10 border-white/40 bg-slate-950/85 text-white hover:border-amber-300'
                    }`}
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="whitespace-nowrap">{loc.name}</span>
                  </button>
                );
              })}

              {/* Unlabeled flagged map areas */}
              {UNLABELED_MAP_FEATURES.map((feat) => (
                <div
                  key={feat.id}
                  style={{ left: `${feat.mapX}%`, top: `${feat.mapY}%` }}
                  title={feat.notes}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md border border-amber-400/70 bg-amber-950/85 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
                >
                  ? {feat.provisionalLabel}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Location Selector List */}
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#121530] p-3 lg:col-span-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Mapped Locations
              </div>
              {mergedLocations.map((loc) => {
                const selected = activeLoc?.id === loc.id;
                const hasDraft = Boolean(cmsState?.draft.worldLocations?.[loc.id]);
                const baseFlagged = EQUESTRIA_LOCATIONS.find((b) => b.id === loc.id)?.flaggedForReview;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => selectLocation(loc)}
                    className={`w-full rounded-lg border p-2.5 text-left transition ${
                      selected
                        ? 'border-amber-400/60 bg-amber-500/15 text-white'
                        : 'border-white/10 bg-[#0d1026] text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{loc.name}</span>
                      <span className="text-[11px] text-slate-400">Ch.{loc.unlockChapter}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {loc.region} · ({loc.mapX}%, {loc.mapY}%)
                      {baseFlagged ? ' · Sub-location' : ''}
                      {hasDraft ? ' · Draft' : ''}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Location Form */}
            {activeLoc && (
              <div className="space-y-4 rounded-xl border border-white/10 bg-[#121530] p-4 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">{activeLoc.name}</h3>
                    <p className="text-xs text-slate-400">
                      ID: {activeLoc.id} · Placement: {activeLoc.mapPlacement}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={handleSaveLocationDraft}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Location Draft'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Location Name</span>
                    <input
                      type="text"
                      value={activeLoc.name}
                      onChange={(e) => patchLocForm({ name: e.target.value })}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">World Region</span>
                    <select
                      value={activeLoc.regionId}
                      onChange={(e) => {
                        const reg = mergedRegions.find((r) => r.id === e.target.value);
                        patchLocForm({
                          regionId: e.target.value,
                          region: reg?.name ?? activeLoc.region,
                        });
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    >
                      {mergedRegions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.mapPrintedLabel ?? 'Primary Banner'})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Map X % (0–100)</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={activeLoc.mapX}
                      onChange={(e) => patchLocForm({ mapX: Number(e.target.value) })}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Map Y % (0–100)</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={activeLoc.mapY}
                      onChange={(e) => patchLocForm({ mapY: Number(e.target.value) })}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Unlock Chapter (1–5)</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={activeLoc.unlockChapter}
                      onChange={(e) => patchLocForm({ unlockChapter: Number(e.target.value) })}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Tagline</span>
                    <input
                      type="text"
                      value={activeLoc.tagline}
                      onChange={(e) => patchLocForm({ tagline: e.target.value })}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-300">Geographical Description</span>
                  <textarea
                    rows={3}
                    value={activeLoc.description}
                    onChange={(e) => patchLocForm({ description: e.target.value })}
                    className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Unlock Hint (Locked Modal)</span>
                    <input
                      type="text"
                      value={activeLoc.unlockHint ?? ''}
                      onChange={(e) => patchLocForm({ unlockHint: e.target.value })}
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Map Placement Classification</span>
                    <select
                      value={activeLoc.mapPlacement}
                      onChange={(e) =>
                        patchLocForm({
                          mapPlacement: e.target.value as 'primary_banner' | 'sublocation',
                        })
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                    >
                      <option value="primary_banner">Primary Printed Map Banner</option>
                      <option value="sublocation">District / Sub-location</option>
                    </select>
                  </label>
                </div>

                {/* Connected Map Routes */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-200">Connected Travel Routes</div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {mergedLocations
                      .filter((l) => l.id !== activeLoc.id)
                      .map((cand) => {
                        const checked = (activeLoc.connectedLocationIds ?? []).includes(cand.id);
                        return (
                          <label
                            key={cand.id}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                              checked
                                ? 'border-amber-400/50 bg-amber-500/10 text-amber-100'
                                : 'border-white/10 bg-[#0b0e21] text-slate-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleNeighbor(cand.id)}
                            />
                            <span className="truncate">{cand.name}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>

                {/* Exploration POIs & Landmarks */}
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      Points of Interest &amp; Landmarks ({activeLoc.pois?.length ?? 0})
                    </span>
                    <button
                      type="button"
                      onClick={addPoi}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add POI</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(activeLoc.pois ?? []).map((poi, idx) => (
                      <div
                        key={poi.id}
                        className="space-y-2 rounded-lg border border-white/10 bg-[#0b0e21] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            type="text"
                            value={poi.name}
                            onChange={(e) => updatePoi(idx, { name: e.target.value })}
                            className="flex-1 rounded border border-white/15 bg-[#121530] px-2.5 py-1.5 text-xs font-semibold text-white"
                          />
                          <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                            <input
                              type="checkbox"
                              checked={Boolean(poi.isHiddenDiscovery)}
                              onChange={(e) => updatePoi(idx, { isHiddenDiscovery: e.target.checked })}
                            />
                            <span>Hidden Discovery</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => removePoi(idx)}
                            className="rounded border border-rose-400/30 bg-rose-500/10 p-1.5 text-rose-200 hover:bg-rose-500/20"
                            aria-label="Remove POI"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={poi.description}
                          onChange={(e) => updatePoi(idx, { description: e.target.value })}
                          placeholder="Discovery description"
                          className="w-full rounded border border-white/10 bg-[#121530] px-2.5 py-1.5 text-xs text-slate-200"
                        />
                        <input
                          type="text"
                          value={poi.loreEntry ?? ''}
                          onChange={(e) => updatePoi(idx, { loreEntry: e.target.value })}
                          placeholder="Optional lore entry unlocked when discovered"
                          className="w-full rounded border border-white/10 bg-[#121530] px-2.5 py-1.5 text-xs text-slate-300"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: WORLD REGIONS EDITOR */}
      {tab === 'regions' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#121530] p-3 lg:col-span-4">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Authoritative Regions
            </div>
            {mergedRegions.map((reg) => {
              const locCount = mergedLocations.filter((l) => l.regionId === reg.id).length;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => selectRegion(reg)}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    activeReg?.id === reg.id
                      ? 'border-amber-400/60 bg-amber-500/15 text-white'
                      : 'border-white/10 bg-[#0d1026] text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{reg.name}</span>
                    <span className="text-[11px] text-slate-400">Ch.{reg.unlockChapter}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {reg.mapPrintedLabel ?? 'Primary Banner'} · {locCount} locations
                  </div>
                </button>
              );
            })}
          </div>

          {activeReg && (
            <div className="space-y-4 rounded-xl border border-white/10 bg-[#121530] p-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white">{activeReg.name}</h3>
                  <p className="text-xs text-slate-400">
                    ID: {activeReg.id} · Map Label: {activeReg.mapPrintedLabel ?? 'Primary Banner'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || saving}
                  onClick={handleSaveRegionDraft}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Region Draft'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Region Display Name</span>
                  <input
                    type="text"
                    value={activeReg.name}
                    onChange={(e) => patchRegForm({ name: e.target.value })}
                    className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Printed Map Subtitle</span>
                  <input
                    type="text"
                    value={activeReg.mapPrintedLabel ?? ''}
                    onChange={(e) => patchRegForm({ mapPrintedLabel: e.target.value || null })}
                    placeholder="None (banner-only region)"
                    className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Tagline</span>
                  <input
                    type="text"
                    value={activeReg.tagline}
                    onChange={(e) => patchRegForm({ tagline: e.target.value })}
                    className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Unlock Chapter</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={activeReg.unlockChapter}
                    onChange={(e) => patchRegForm({ unlockChapter: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Region Lore &amp; Geography Summary</span>
                <textarea
                  rows={3}
                  value={activeReg.description}
                  onChange={(e) => patchRegForm({ description: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Geographical Boundaries</span>
                <input
                  type="text"
                  value={activeReg.geographicalBoundaries}
                  onChange={(e) => patchRegForm({ geographicalBoundaries: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Unlock Requirement Text</span>
                <input
                  type="text"
                  value={activeReg.unlockRequirementText}
                  onChange={(e) => patchRegForm({ unlockRequirementText: e.target.value })}
                  className="w-full rounded-lg border border-white/15 bg-[#0b0e21] px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: WORLD RELATIONSHIP GRAPH & MANUAL REVIEW FLAGS */}
      {tab === 'relationships' && (
        <div className="space-y-4">
          {/* Manual Review Flags (Unlabeled features + Sub-locations) */}
          <div className="rounded-xl border border-amber-400/35 bg-amber-950/20 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
              <AlertTriangle className="h-4 w-4" />
              <span>Flagged for Manual Review (No Invented Names)</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {UNLABELED_MAP_FEATURES.map((feat) => (
                <div
                  key={feat.id}
                  className="rounded-lg border border-amber-400/25 bg-[#0d1026] p-3 text-xs space-y-1"
                >
                  <div className="font-bold text-amber-200">
                    {feat.provisionalLabel} ({feat.mapX}%, {feat.mapY}%)
                  </div>
                  <p className="text-slate-300">{feat.visualDescription}</p>
                  <p className="text-[11px] text-slate-400">{feat.notes}</p>
                </div>
              ))}
              {flaggedLocations.map((loc) => (
                <div
                  key={loc.id}
                  className="rounded-lg border border-amber-400/25 bg-[#0d1026] p-3 text-xs space-y-1"
                >
                  <div className="font-bold text-amber-200">
                    {loc.name} (Sub-location of {loc.parentLocationId ?? loc.region})
                  </div>
                  <p className="text-slate-300">
                    {loc.reviewNote ?? 'Legacy sub-location without a printed map banner.'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Region -> Location -> NPC -> Quest -> Chapter Hierarchy */}
          <div className="space-y-3">
            {mergedRegions.map((reg) => {
              const locs = mergedLocations.filter((l) => l.regionId === reg.id);
              const chapters = CAMPAIGN_CHAPTERS.filter((c) => c.regionIds?.includes(reg.id as never));
              return (
                <div
                  key={reg.id}
                  className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-bold text-white">
                        <GitBranch className="h-4 w-4 text-amber-400" />
                        <span>{reg.name}</span>
                        <span className="text-xs font-normal text-slate-400">
                          ({reg.mapPrintedLabel ?? 'Primary Banner'})
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        Chapters:{' '}
                        {chapters.length > 0
                          ? chapters.map((c) => `Ch.${c.number} ${c.title}`).join(' · ')
                          : 'Optional / Frontier'}
                      </p>
                    </div>
                    <span className="text-xs text-slate-300">{locs.length} locations</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {locs.map((loc) => {
                      const npcsHere = EQUESTRIA_NPCS.filter((n) => n.homeLocation === loc.id);
                      const questsHere = QUESTS.filter((q) => q.locationId === loc.id);
                      return (
                        <div
                          key={loc.id}
                          className="rounded-lg border border-white/10 bg-[#0d1026] p-3 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white">{loc.name}</span>
                            <span className="text-[11px] text-slate-400">
                              Ch.{loc.unlockChapter} · {loc.pois?.length ?? 0} POIs
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300">
                            NPCs ({npcsHere.length}):{' '}
                            {npcsHere.map((n) => n.name).join(', ') || 'None'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Quests ({questsHere.length}):{' '}
                            {questsHere.map((q) => q.title).join(' · ') || 'None'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
