import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Gift,
  Plus,
  Save,
  Search,
} from 'lucide-react';
import { UNIFIED_UNLOCKABLES_CATALOG } from '../../data/progression/unlockablesRegistry';
import { saveDevCmsDraft } from '../../dev/devApiClient';
import type {
  CmsDeveloperStateResponse,
  CmsUnlockableEntry,
  DevAuthStatus,
} from '../../types/devCentre';

interface DevUnlockablesPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
}

export const DevUnlockablesPanel: React.FC<DevUnlockablesPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string>(UNIFIED_UNLOCKABLES_CATALOG[0]?.id ?? '');
  const [form, setForm] = useState<CmsUnlockableEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const draftUnlockables = useMemo(() => cmsState?.draft.unlockables ?? {}, [cmsState]);
  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);

  const allUnlockables = useMemo(() => {
    const map = new Map<string, CmsUnlockableEntry>();
    for (const u of UNIFIED_UNLOCKABLES_CATALOG) {
      const cat: CmsUnlockableEntry['targetCategory'] =
        u.category === 'playmat'
          ? 'playmat'
          : u.category === 'banner'
            ? 'banner'
            : u.category === 'title'
              ? 'title'
              : u.category === 'friend'
                ? 'character'
                : u.category === 'location'
                  ? 'location'
                  : u.category === 'sleeve'
                    ? 'sleeve'
                    : 'cosmetic';
      map.set(u.id, {
        id: u.id,
        isCustom: false,
        targetId: u.id,
        targetCategory: cat,
        label: u.name,
        description: u.description,
        rarity: (['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'].includes(u.rarity)
          ? u.rarity
          : 'Rare') as CmsUnlockableEntry['rarity'],
        unlockRuleType:
          u.sourceType === 'starter'
            ? 'starter'
            : u.sourceType === 'boutique'
              ? 'bits'
              : u.sourceType === 'achievement'
                ? 'achievement'
                : 'quest',
        requirementText: u.requirementText,
        available: true,
        archived: false,
        updatedAt: 0,
      });
    }
    for (const entry of Object.values(draftUnlockables)) {
      map.set(entry.id, entry);
    }
    return Array.from(map.values());
  }, [draftUnlockables]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allUnlockables.filter((u) => {
      if (catFilter !== 'ALL' && u.targetCategory !== catFilter) return false;
      if (!q) return true;
      return (
        u.label.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        u.requirementText.toLowerCase().includes(q)
      );
    });
  }, [allUnlockables, catFilter, search]);

  const current = useMemo(
    () => allUnlockables.find((u) => u.id === selectedId) ?? filtered[0] ?? allUnlockables[0] ?? null,
    [allUnlockables, filtered, selectedId]
  );

  const activeForm = form && current && form.id === current.id ? form : current;

  const handleCreateUnlockable = () => {
    const id = `unlock_custom_${Date.now().toString(36)}`;
    const fresh: CmsUnlockableEntry = {
      id,
      isCustom: true,
      targetId: id,
      targetCategory: 'title',
      label: 'New Special Title',
      description: 'Custom unlockable reward managed via Developer Mode.',
      rarity: 'Epic',
      unlockRuleType: 'event',
      requirementText: 'Complete special Equestria event quest.',
      available: true,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedId(id);
    setForm(fresh);
    setFeedback('Created unsaved unlockable draft — configure rules and click Save Unlockable Draft.');
  };

  const handleSave = async (archiveOverride?: boolean) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const next: CmsUnlockableEntry = {
        ...activeForm,
        archived: archiveOverride !== undefined ? archiveOverride : activeForm.archived,
        updatedAt: Date.now(),
      };
      const res = await saveDevCmsDraft({
        unlockables: { ...draftUnlockables, [next.id]: next },
        reason: `Saved unlockable "${next.label}" draft`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(next);
        setFeedback(`Saved unlockable "${next.label}" to draft (existing player unlocks remain intact).`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 text-xs">
        <div className="text-slate-300 tabular-nums">
          Total Unlockables <strong className="text-white">{allUnlockables.length}</strong> · Draft Customizations{' '}
          <strong className="text-amber-300">{Object.keys(draftUnlockables).length}</strong>
        </div>
        <button
          type="button"
          onClick={handleCreateUnlockable}
          className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          <Plus className="h-4 w-4" />
          <span>Create Unlockable</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] overflow-hidden flex flex-col">
          <div className="space-y-2 border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search unlockables, requirements..."
                className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] pl-8 pr-3 text-xs text-white"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
            >
              <option value="ALL">All Categories ({allUnlockables.length})</option>
              <option value="cosmetic">Cosmetics & Outfits</option>
              <option value="banner">Banners & Backgrounds</option>
              <option value="title">Player Titles</option>
              <option value="character">Characters & Friends</option>
              <option value="location">Locations</option>
              <option value="sleeve">Card Sleeves</option>
              <option value="feature">Features</option>
            </select>
          </div>
          <div className="max-h-[520px] flex-1 divide-y divide-white/5 overflow-y-auto">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setForm({ ...item });
                  setFeedback(null);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs ${
                  activeForm?.id === item.id ? 'bg-amber-500/15 text-white' : 'hover:bg-white/5 text-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-white">{item.label}</div>
                  <div className="truncate font-mono text-[10px] text-slate-400">
                    {item.targetCategory} · {item.rarity} · {item.unlockRuleType}
                  </div>
                </div>
                {item.archived && <span className="font-mono text-[10px] text-slate-500">ARCHIVED</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
          {activeForm && (
            <>
              <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                <Gift className="h-4 w-4 text-amber-300" />
                <span className="font-bold text-white">{activeForm.label}</span>
                <span className="font-mono text-[10px] text-slate-400">({activeForm.id})</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-300">Unlockable Name</label>
                  <input
                    type="text"
                    value={activeForm.label}
                    onChange={(e) => setForm({ ...activeForm, label: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Category</label>
                  <select
                    value={activeForm.targetCategory}
                    onChange={(e) =>
                      setForm({
                        ...activeForm,
                        targetCategory: e.target.value as CmsUnlockableEntry['targetCategory'],
                      })
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  >
                    <option value="cosmetic">Cosmetic / Outfit</option>
                    <option value="banner">Banner / Background</option>
                    <option value="title">Title</option>
                    <option value="character">Character / Friend</option>
                    <option value="location">Location</option>
                    <option value="sleeve">Card Sleeve</option>
                    <option value="feature">Feature</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300">Description</label>
                <textarea
                  rows={2}
                  value={activeForm.description}
                  onChange={(e) => setForm({ ...activeForm, description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-300">Unlock Rule Type</label>
                  <select
                    value={activeForm.unlockRuleType}
                    onChange={(e) =>
                      setForm({
                        ...activeForm,
                        unlockRuleType: e.target.value as CmsUnlockableEntry['unlockRuleType'],
                      })
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  >
                    <option value="starter">Starter Free</option>
                    <option value="quest">Quest Completion</option>
                    <option value="level">Player Level</option>
                    <option value="bits">Boutique Bits Purchase</option>
                    <option value="npc_defeat">Defeat NPC</option>
                    <option value="location">Location Discovery</option>
                    <option value="achievement">Achievement</option>
                    <option value="event">Special Event</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Rarity</label>
                  <select
                    value={activeForm.rarity}
                    onChange={(e) =>
                      setForm({ ...activeForm, rarity: e.target.value as CmsUnlockableEntry['rarity'] })
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  >
                    <option value="Common">Common</option>
                    <option value="Uncommon">Uncommon</option>
                    <option value="Rare">Rare</option>
                    <option value="Epic">Epic</option>
                    <option value="Legendary">Legendary</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300">Player-Facing Unlock Requirement Text</label>
                <input
                  type="text"
                  value={activeForm.requirementText}
                  onChange={(e) => setForm({ ...activeForm, requirementText: e.target.value })}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-300">Preview Image Asset (Optional)</label>
                <select
                  value={activeForm.previewAssetId ?? ''}
                  onChange={(e) =>
                    setForm({ ...activeForm, previewAssetId: e.target.value || undefined })
                  }
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                >
                  <option value="">Default In-Game Icon</option>
                  {assets
                    .filter((a) => a.status !== 'archived')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || saving}
                  onClick={() => void handleSave(!activeForm.archived)}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-40"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>{activeForm.archived ? 'Restore Unlockable' : 'Archive Unlockable'}</span>
                </button>
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || saving}
                  onClick={() => void handleSave()}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Unlockable Draft'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
