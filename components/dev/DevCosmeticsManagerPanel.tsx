import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  COSMETIC_CATALOG,
  SKIN_CATALOG,
  validateCosmeticRegistry,
} from '../../data/cosmetics/cosmeticCatalog';
import {
  runCosmeticValidationAudit,
  type CosmeticAuditSeverity,
} from '../../data/cosmetics/cosmeticAuditEngine';
import { PLAYMAT_CATALOG } from '../../data/cosmetics/playmatCatalog';
import {
  PROFILE_BANNERS,
  PROFILE_EFFECTS,
  PROFILE_FRAMES,
  PROFILE_PATTERNS,
  PROFILE_TITLES,
} from '../../data/cosmetics/profileCosmetics';
import { SLEEVE_CATALOG, validateUniqueSleeves } from '../../data/cosmetics/sleeveCatalog';
import { UNIFIED_UNLOCKABLES_CATALOG } from '../../data/progression/unlockablesRegistry';
import {
  getCmsAssetPreviewUrl,
  saveDevCmsDraft,
  uploadDevCmsAsset,
} from '../../dev/devApiClient';
import type {
  CmsCosmeticEntry,
  CmsCosmeticSlot,
  CmsDeveloperStateResponse,
  DevAuthStatus,
  DevContentOverrides,
} from '../../types/devCentre';
import type { PonyAvatar } from '../../types/rpg';
import { CardSleeveArt } from '../CardSleeveArt';
import { CosmeticThumbnailSvg } from '../cosmetics/CosmeticVectorLayers';
import { PonyAvatarSvg } from '../PonyAvatarSvg';
import { prepareImageFileForUpload } from './cmsImageUploadHelper';

interface DevCosmeticsManagerPanelProps {
  authStatus: DevAuthStatus | null;
  contentOverrides: DevContentOverrides;
  cmsState: CmsDeveloperStateResponse | null;
  onContentOverridesUpdated: (overrides: DevContentOverrides) => void;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
}

const PREVIEW_BASE_AVATAR: PonyAvatar = {
  name: 'Preview Model',
  ponyType: 'Alicorn',
  coatColor: '#a855f7',
  maneColor: '#312e81',
  maneAccentColor: '#f472b6',
  eyeColor: '#ec4899',
  maneStyle: 'flowing',
  tailStyle: 'classic',
  freckles: false,
  blush: false,
  marking: 'none',
  cutieMark: 'harmony_star',
  accessory: 'none',
  outfit: 'none',
  cape: 'none',
  neckwear: 'none',
  ornament: 'none',
  mane: 'none',
  tail: 'none',
  skin: 'classic',
  personality: 'Clever Strategist',
  backstory: 'Developer Centre cosmetic preview model.',
};

const SLOT_OPTIONS: Array<{ value: CmsCosmeticSlot; label: string }> = [
  { value: 'outfit', label: 'Dresses & Outfits' },
  { value: 'accessory', label: 'Accessories & Hats' },
  { value: 'mane', label: 'Manes' },
  { value: 'tail', label: 'Tails' },
  { value: 'hairstyle', label: 'Hairstyles' },
  { value: 'cape', label: 'Capes & Cloaks' },
  { value: 'neckwear', label: 'Neckwear' },
  { value: 'ornament', label: 'Ornaments' },
  { value: 'skin', label: 'Pony Skins' },
  { value: 'sleeve', label: 'Card Sleeves' },
];

export const DevCosmeticsManagerPanel: React.FC<DevCosmeticsManagerPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
}) => {
  const [panelTab, setPanelTab] = useState<'editor' | 'audit'>('editor');
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<'all' | CosmeticAuditSeverity | 'manual'>('all');
  const [auditRunTick, setAuditRunTick] = useState(0);
  const [query, setQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<'ALL' | CmsCosmeticSlot>('ALL');
  const [selectedId, setSelectedId] = useState<string>(
    () => COSMETIC_CATALOG.find((c) => c.id !== 'none')?.id ?? ''
  );
  const [previewAvatar, setPreviewAvatar] = useState<PonyAvatar>(PREVIEW_BASE_AVATAR);
  const [testUnlockedIds, setTestUnlockedIds] = useState<string[]>([]);
  const [form, setForm] = useState<CmsCosmeticEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const auditReport = useMemo(() => {
    const assetMap = cmsState?.assets
      ? Object.fromEntries(cmsState.assets.map((a) => [a.id, a]))
      : null;
    return runCosmeticValidationAudit({
      cmsDraft: cmsState?.draft ?? null,
      cmsAssets: assetMap,
    });
  }, [cmsState?.draft, cmsState?.assets, auditRunTick]);

  const cosmeticCheck = useMemo(() => validateCosmeticRegistry(COSMETIC_CATALOG, SKIN_CATALOG), []);
  const sleeveCheck = useMemo(() => validateUniqueSleeves(), []);
  const draftCosmetics = useMemo(() => cmsState?.draft.cosmetics ?? {}, [cmsState]);
  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);

  const allCosmetics = useMemo(() => {
    const map = new Map<string, CmsCosmeticEntry>();

    for (const item of COSMETIC_CATALOG) {
      if (item.id === 'none') continue;
      map.set(item.id, {
        id: item.id,
        isCustom: false,
        label: item.label,
        description: item.description,
        slot: item.slot,
        category: item.category,
        rarity: item.rarity,
        previewColor: item.previewColor,
        secondaryColor: item.secondaryColor,
        unlockHint: item.unlockHint,
        unlockSource: item.unlockRule?.source ?? 'quest',
        bitsCost: item.unlockRule?.bitsCost ?? 0,
        starterFree: Boolean(item.starterFree),
        available: true,
        archived: false,
        updatedAt: 0,
      });
    }

    for (const sk of SKIN_CATALOG) {
      map.set(sk.id, {
        id: sk.id,
        isCustom: false,
        label: sk.label,
        description: sk.description,
        slot: 'skin',
        category: 'Skin',
        rarity: sk.rarity === 'Legendary' ? 'Legendary' : sk.rarity === 'Rare' ? 'Rare' : 'Common',
        previewColor: sk.previewColor,
        secondaryColor: sk.accentColor,
        unlockHint: sk.unlockHint,
        unlockSource: sk.unlockRule?.source ?? 'quest',
        bitsCost: sk.unlockRule?.bitsCost ?? 0,
        starterFree: Boolean(sk.starterFree),
        available: true,
        archived: false,
        updatedAt: 0,
      });
    }

    for (const sl of SLEEVE_CATALOG) {
      const mappedRarity: CmsCosmeticEntry['rarity'] =
        sl.rarity === 'Legendary'
          ? 'Legendary'
          : sl.rarity === 'Epic'
            ? 'Epic'
            : sl.rarity === 'Rare'
              ? 'Rare'
              : 'Common';
      map.set(sl.id, {
        id: sl.id,
        isCustom: false,
        label: sl.name,
        description: sl.description,
        slot: 'sleeve',
        category: sl.theme,
        rarity: mappedRarity,
        previewColor: sl.palette.base,
        secondaryColor: sl.palette.accent,
        unlockHint: sl.unlockHint,
        unlockSource: sl.starterFree ? 'starter' : 'quest',
        bitsCost: 0,
        starterFree: Boolean(sl.starterFree),
        available: true,
        archived: false,
        updatedAt: 0,
      });
    }

    // Apply CMS draft overrides & custom creations
    for (const entry of Object.values(draftCosmetics)) {
      map.set(entry.id, entry);
    }

    return Array.from(map.values());
  }, [draftCosmetics]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCosmetics.filter((c) => {
      if (slotFilter !== 'ALL' && c.slot !== slotFilter) return false;
      if (!q) return true;
      return (
        c.label.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.unlockHint.toLowerCase().includes(q)
      );
    });
  }, [allCosmetics, query, slotFilter]);

  const currentItem = useMemo(
    () => allCosmetics.find((c) => c.id === selectedId) ?? filteredItems[0] ?? allCosmetics[0] ?? null,
    [allCosmetics, filteredItems, selectedId]
  );

  const activeForm = form && currentItem && form.id === currentItem.id ? form : currentItem;

  const selectCosmetic = (item: CmsCosmeticEntry) => {
    setSelectedId(item.id);
    setForm({ ...item });
    setFeedback(null);
    if (
      item.slot === 'outfit' ||
      item.slot === 'accessory' ||
      item.slot === 'cape' ||
      item.slot === 'neckwear' ||
      item.slot === 'ornament' ||
      item.slot === 'mane' ||
      item.slot === 'tail' ||
      item.slot === 'skin'
    ) {
      setPreviewAvatar((prev) => ({
        ...prev,
        [item.slot]: item.id,
      }));
    }
  };

  const handleCreateCosmetic = () => {
    const id = `cos_custom_${Date.now().toString(36)}`;
    const slot: CmsCosmeticSlot = slotFilter === 'ALL' ? 'outfit' : slotFilter;
    const fresh: CmsCosmeticEntry = {
      id,
      isCustom: true,
      label: slot === 'outfit' ? 'New Gala Dress' : `New Custom ${slot}`,
      description: 'Custom cosmetic crafted in Developer Mode.',
      slot,
      category:
        slot === 'outfit'
          ? 'Dress'
          : slot === 'mane'
            ? 'Mane'
            : slot === 'tail'
              ? 'Tail'
              : slot === 'hairstyle'
                ? 'Hairstyle'
                : 'Accessory',
      rarity: 'Rare',
      previewColor: '#a855f7',
      secondaryColor: '#f59e0b',
      unlockHint: 'Available in Carousel Boutique (150 Bits)',
      unlockSource: 'boutique_bits',
      bitsCost: 150,
      starterFree: false,
      available: true,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedId(id);
    setForm(fresh);
    setFeedback('Created unsaved cosmetic draft — upload artwork and press Save Draft.');
  };

  const handleUploadCosmeticImage = async (file: File) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const prepared = await prepareImageFileForUpload(file);
      const assetCat =
        activeForm.slot === 'outfit'
          ? 'dress_outfit'
          : activeForm.slot === 'hairstyle' || activeForm.slot === 'mane' || activeForm.slot === 'tail'
            ? 'hairstyle'
            : activeForm.slot === 'accessory'
              ? 'accessory'
              : 'character_cosmetic';
      const res = await uploadDevCmsAsset({
        name: `${activeForm.label} Artwork`,
        category: assetCat,
        fileName: prepared.fileName,
        dataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        assignedTargetType: 'cosmetic',
        assignedTargetId: activeForm.id,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm({ ...activeForm, imageAssetId: res.data.asset.id });
        setFeedback(`Uploaded "${res.data.asset.name}" and attached to "${activeForm.label}". Click Save Draft to keep.`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } catch (err) {
      setFeedback(`Error: ${err instanceof Error ? err.message : 'Upload failed.'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async (archiveToggle?: boolean) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextEntry: CmsCosmeticEntry = {
        ...activeForm,
        archived: archiveToggle !== undefined ? archiveToggle : activeForm.archived,
        updatedAt: Date.now(),
      };
      const nextMap = {
        ...draftCosmetics,
        [nextEntry.id]: nextEntry,
      };
      const res = await saveDevCmsDraft({
        cosmetics: nextMap,
        reason: archiveToggle
          ? `Archived cosmetic "${nextEntry.label}" (existing owners preserved)`
          : `Saved cosmetic draft "${nextEntry.label}"`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(nextEntry);
        setFeedback(
          archiveToggle
            ? `Archived "${nextEntry.label}" in draft. Existing players who already own it will keep it.`
            : `Saved "${nextEntry.label}" to draft. Use IMPORT TO GAME when ready to publish globally.`
        );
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

  return (
    <div className="space-y-4">
      {/* Catalog Integrity & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span>All Cosmetics <strong className="text-white">{auditReport.totalCosmetics}</strong></span>
          <span>·</span>
          <span>Playmats <strong className="text-fuchsia-300">{PLAYMAT_CATALOG.length}</strong></span>
          <span>·</span>
          <span>Draft Edits <strong className="text-amber-300">{Object.keys(draftCosmetics).length}</strong></span>
          <span>·</span>
          <span>Unlockables <strong className="text-white">{UNIFIED_UNLOCKABLES_CATALOG.length}</strong></span>
          <span>·</span>
          <span>
            Profile Items{' '}
            <strong className="text-white">
              {PROFILE_BANNERS.length +
                PROFILE_FRAMES.length +
                PROFILE_PATTERNS.length +
                PROFILE_EFFECTS.length +
                PROFILE_TITLES.length}
            </strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-white/10 bg-[#0b0d1f] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setPanelTab('editor')}
              className={`min-h-[34px] rounded-md px-3 transition ${
                panelTab === 'editor' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Cosmetics Editor
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelTab('audit');
                setAuditRunTick((t) => t + 1);
              }}
              className={`flex min-h-[34px] items-center gap-1.5 rounded-md px-3 transition ${
                panelTab === 'audit' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Validation Audit</span>
              {auditReport.errorCount > 0 ? (
                <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
                  {auditReport.errorCount}
                </span>
              ) : auditReport.warningCount > 0 ? (
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                  {auditReport.warningCount}
                </span>
              ) : (
                <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-200">OK</span>
              )}
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-300 text-[11px]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{cosmeticCheck.valid && sleeveCheck.ok && auditReport.passed ? '0 Integrity Errors' : 'Review Needed'}</span>
          </div>
          {panelTab === 'editor' && (
            <button
              type="button"
              onClick={handleCreateCosmetic}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              <span>Create Cosmetic</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {panelTab === 'audit' ? (
        <div className="space-y-4">
          {/* Automated Cosmetic Validation Tool Header */}
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <ClipboardCheck className="h-4 w-4 text-amber-300" />
                  <span>Automated Cosmetic Validation Tool</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-300">
                  Audits all {auditReport.totalCosmetics} cosmetics across {auditReport.totalByCategory.length} categories for
                  missing/mismatched categories, broken image links, duplicate IDs, unlock references, and archived-owner safety.
                  Ambiguous items are flagged for manual review and never auto-deleted.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditRunTick((t) => t + 1)}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-Run Audit</span>
              </button>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Status</div>
                <div className={`mt-1 text-base font-bold ${auditReport.passed ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {auditReport.passed ? 'PASSED (0 Errors)' : `${auditReport.errorCount} Error(s)`}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Warnings</div>
                <div className="mt-1 font-mono text-base font-bold text-amber-300">{auditReport.warningCount}</div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Manual Review</div>
                <div className="mt-1 font-mono text-base font-bold text-sky-300">{auditReport.manualReviewCount}</div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Checks Executed</div>
                <div className="mt-1 font-mono text-base font-bold text-white">{auditReport.checksRun.length}</div>
              </div>
            </div>

            {/* Category Inventory & Preview Type Matrix */}
            <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Complete Category Inventory &amp; Preview Mode Verification
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {auditReport.totalByCategory.map((cat) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0b0d1f] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">{cat.label}</div>
                      <div className="text-[10px] text-slate-400">
                        Preview: {cat.previewType.replace('_', ' ')} · {cat.archived} archived
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-xs font-bold text-amber-200">
                      {cat.total}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Findings List */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Audit Findings ({auditReport.findings.length})
                </div>
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'error', label: `Errors (${auditReport.errorCount})` },
                      { id: 'warning', label: `Warnings (${auditReport.warningCount})` },
                      { id: 'manual', label: `Manual Review (${auditReport.manualReviewCount})` },
                      { id: 'info', label: `Info (${auditReport.infoCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAuditSeverityFilter(f.id)}
                      className={`min-h-[30px] rounded-md px-2.5 font-semibold ${
                        auditSeverityFilter === f.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'border border-white/10 bg-[#0b0d1f] text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const visibleFindings = auditReport.findings.filter((f) => {
                  if (auditSeverityFilter === 'all') return true;
                  if (auditSeverityFilter === 'manual') return f.requiresManualReview;
                  return f.severity === auditSeverityFilter;
                });
                if (visibleFindings.length === 0) {
                  return (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/25 p-4 text-xs text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        All {auditReport.checksRun.length} cosmetic validation checks passed with no findings in this filter.
                      </span>
                    </div>
                  );
                }
                return (
                  <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {visibleFindings.map((finding) => (
                      <div
                        key={finding.id}
                        className={`rounded-xl border p-3 text-xs ${
                          finding.severity === 'error'
                            ? 'border-rose-400/35 bg-rose-950/25'
                            : finding.severity === 'warning'
                              ? 'border-amber-400/35 bg-amber-950/20'
                              : 'border-sky-400/25 bg-sky-950/20'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2 font-bold text-white">
                            {finding.severity === 'error' ? (
                              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                            ) : finding.severity === 'warning' ? (
                              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                            ) : (
                              <Info className="h-4 w-4 shrink-0 text-sky-300" />
                            )}
                            <span>{finding.title}</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-[10px]">
                            <span className="rounded border border-white/15 bg-black/30 px-1.5 py-0.5 text-slate-200">
                              {finding.cosmeticId}
                            </span>
                            {finding.requiresManualReview && (
                              <span className="rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                                MANUAL REVIEW
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 text-slate-200">{finding.message}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Recommended: {finding.recommendedAction}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      ) : (
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Visual Cosmetics Gallery List */}
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] overflow-hidden flex flex-col">
          <div className="space-y-2 border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dresses, outfits, hairstyles, accessories, sleeves..."
                className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] pl-8 pr-3 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <select
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value as 'ALL' | CmsCosmeticSlot)}
              className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-xs text-white"
            >
              <option value="ALL">All Cosmetic Categories ({allCosmetics.length})</option>
              {SLOT_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="max-h-[540px] flex-1 overflow-y-auto divide-y divide-white/5">
            {filteredItems.map((item) => {
              const sel = activeForm?.id === item.id;
              const simOwned = item.starterFree || testUnlockedIds.includes(item.id);
              const thumb = item.imageAssetId ? assets.find((a) => a.id === item.imageAssetId) : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectCosmetic(item)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs ${
                    sel ? 'bg-amber-500/15 text-white' : 'hover:bg-white/5 text-slate-200'
                  }`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-[#0b0d1f]">
                    {thumb ? (
                      <img src={getCmsAssetPreviewUrl(thumb)} alt="" className="h-full w-full object-contain" />
                    ) : item.slot === 'sleeve' ? (
                      <CardSleeveArt sleeveId={item.id} className="h-9 w-6 border-white/25" compact />
                    ) : item.slot === 'hairstyle' ? (
                      <Palette className="h-4 w-4 text-fuchsia-300" />
                    ) : (
                      <CosmeticThumbnailSvg itemId={item.id} slot={item.slot} size={36} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-white">
                      {item.label} {item.isCustom ? '(Custom)' : ''}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {item.slot} · {item.category} · {item.rarity} · {item.bitsCost > 0 ? `${item.bitsCost} Bits` : item.unlockSource}
                      {item.archived ? ' · ARCHIVED' : ''}
                      {!item.available ? ' · HIDDEN' : ''}
                    </div>
                  </div>
                  <span className={`font-mono text-[10px] ${simOwned ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {simOwned ? 'OWNED' : 'LOCKED'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Category-Accurate Preview + Full Visual Cosmetic Editor */}
        <div className="lg:col-span-7 space-y-4">
          {activeForm && (
            <>
              <div className="rounded-xl border border-white/10 bg-[#121530] p-4 grid gap-4 sm:grid-cols-12 items-center">
                <div className="sm:col-span-5 flex flex-col items-center justify-center rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                  {activeForm.slot === 'sleeve' ? (
                    /* Non-wearable Card Sleeve: show dedicated Card Sleeve preview (never fake character model) */
                    <div className="flex flex-col items-center gap-2 py-2">
                      {linkedAsset ? (
                        <div className="relative h-44 w-32 overflow-hidden rounded-lg border-2 border-amber-300/60 bg-slate-950 shadow-lg">
                          <img
                            src={getCmsAssetPreviewUrl(linkedAsset)}
                            alt={activeForm.label}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <CardSleeveArt
                          sleeveId={activeForm.id}
                          interactiveTilt
                          className="h-44 w-32 border-2 border-amber-300/60"
                        />
                      )}
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        Standalone Card Sleeve Preview
                      </span>
                    </div>
                  ) : (
                    /* Wearable Character Item: show live Character Model preview */
                    <>
                      <div className="relative flex items-center justify-center">
                        <PonyAvatarSvg avatar={previewAvatar} size={148} />
                        {linkedAsset && (
                          <div className="absolute -bottom-1 -right-1 h-14 w-14 overflow-hidden rounded-lg border-2 border-amber-400 bg-slate-950 shadow-lg">
                            <img
                              src={getCmsAssetPreviewUrl(linkedAsset)}
                              alt={activeForm.label}
                              className="h-full w-full object-contain"
                            />
                          </div>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap justify-center gap-1">
                        {SKIN_CATALOG.slice(0, 4).map((sk) => (
                          <button
                            key={sk.id}
                            type="button"
                            onClick={() => setPreviewAvatar((prev) => ({ ...prev, skin: sk.id }))}
                            className={`rounded border px-2 py-0.5 text-[10px] ${
                              previewAvatar.skin === sk.id
                                ? 'border-amber-400 text-amber-200'
                                : 'border-white/10 text-slate-400'
                            }`}
                          >
                            {sk.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="sm:col-span-7 space-y-2 text-xs">
                  <div className="font-mono text-[11px] text-amber-300">
                    {activeForm.id} · {activeForm.slot.toUpperCase()} {activeForm.archived ? '· ARCHIVED' : ''}
                  </div>
                  <h3 className="text-base font-bold text-white">{activeForm.label}</h3>
                  <p className="text-slate-300">{activeForm.description}</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTestUnlockedIds((prev) =>
                          prev.includes(activeForm.id)
                            ? prev.filter((x) => x !== activeForm.id)
                            : [...prev, activeForm.id]
                        )
                      }
                      className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {testUnlockedIds.includes(activeForm.id)
                          ? 'Revoke Test Unlock'
                          : 'Test Unlock'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewAvatar(PREVIEW_BASE_AVATAR)}
                      className="min-h-[36px] rounded-lg border border-white/15 px-3 text-xs text-slate-300 hover:bg-white/5"
                    >
                      Reset Model
                    </button>
                  </div>
                </div>
              </div>

              {/* Editor Form */}
              <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-300">Cosmetic Name</label>
                    <input
                      type="text"
                      value={activeForm.label}
                      onChange={(e) => setForm({ ...activeForm, label: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Equipment Slot / Category</label>
                    <select
                      value={activeForm.slot}
                      onChange={(e) =>
                        setForm({ ...activeForm, slot: e.target.value as CmsCosmeticSlot })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      {SLOT_OPTIONS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-300">Sub-Category / Theme Tag</label>
                    <input
                      type="text"
                      value={activeForm.category}
                      onChange={(e) => setForm({ ...activeForm, category: e.target.value })}
                      placeholder="e.g. Dress, Hat, Cape, Scarf, Wing Ornament"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Unlock Source</label>
                    <input
                      type="text"
                      value={activeForm.unlockSource}
                      onChange={(e) => setForm({ ...activeForm, unlockSource: e.target.value })}
                      placeholder="e.g. starter, quest, achievement, boutique_bits"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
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

                {/* Direct Artwork Upload / Picker */}
                <div className="grid gap-3 sm:grid-cols-12 items-end">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] text-slate-300">Custom Artwork Image</label>
                    <select
                      value={activeForm.imageAssetId ?? ''}
                      onChange={(e) =>
                        setForm({ ...activeForm, imageAssetId: e.target.value || undefined })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      <option value="">Default Vector Model Art</option>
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
                          void handleUploadCosmeticImage(file);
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
                      <span>Upload Art</span>
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] text-slate-300">Rarity</label>
                    <select
                      value={activeForm.rarity}
                      onChange={(e) =>
                        setForm({ ...activeForm, rarity: e.target.value as CmsCosmeticEntry['rarity'] })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-xs text-white"
                    >
                      <option value="Common">Common</option>
                      <option value="Uncommon">Uncommon</option>
                      <option value="Rare">Rare</option>
                      <option value="Epic">Epic</option>
                      <option value="Legendary">Legendary</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Boutique Bits Cost</label>
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      value={activeForm.bitsCost}
                      onChange={(e) =>
                        setForm({ ...activeForm, bitsCost: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 font-mono text-xs text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Unlock Requirement Text</label>
                    <input
                      type="text"
                      value={activeForm.unlockHint}
                      onChange={(e) => setForm({ ...activeForm, unlockHint: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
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
                      checked={activeForm.available}
                      onChange={(e) => setForm({ ...activeForm, available: e.target.checked })}
                      className="accent-amber-400"
                    />
                    <span>Available in Game</span>
                  </label>
                </div>

                <div className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={() => void handleSaveDraft(!activeForm.archived)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-40"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>{activeForm.archived ? 'Restore from Archive' : 'Archive Safely'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={() => void handleSaveDraft()}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Cosmetic Draft'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      )}
    </div>
  );
};
