import React, { useEffect, useMemo, useState } from 'react';
import { Check, Eye, Lock, Maximize2, Search, Sparkles, Swords, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  canEquipPlaymat,
  DEFAULT_PLAYMAT_ID,
  getPlaymatSpec,
  isPlaymatUnlocked,
  PLAYMAT_CATALOG,
  PLAYMAT_UNLOCK_RULE_LABELS,
  PlaymatRarity,
  PlaymatSpec,
  preloadPlaymatArtwork,
  resolveEffectivePlaymatId,
} from '../data/cosmetics/playmatCatalog';
import { subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';
import type { PlayerSaveState } from '../types/rpg';

interface PlaymatCollectionSectionProps {
  save: PlayerSaveState;
  onSelectPlaymat: (playmatId: string) => void;
  onNavigateToBattle: () => void;
}

const RARITY_ACCENT: Record<PlaymatRarity, string> = {
  Starter: 'text-slate-300',
  Rare: 'text-sky-300',
  Epic: 'text-fuchsia-300',
  Legendary: 'text-amber-300',
};

const PlaymatArtworkPreview: React.FC<{
  spec: PlaymatSpec;
  locked?: boolean;
  showZoneGuides?: boolean;
  useFullResolution?: boolean;
  className?: string;
  lazy?: boolean;
}> = ({
  spec,
  locked = false,
  showZoneGuides = false,
  useFullResolution = false,
  className = '',
  lazy = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [spec.artworkUrl, spec.thumbnailUrl]);

  const imgSrc = useFullResolution ? spec.artworkUrl : spec.thumbnailUrl || spec.artworkUrl;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-white/15 ${className}`}
      style={{ background: spec.fallbackGradient }}
    >
      {imgSrc && !imgFailed ? (
        <img
          src={imgSrc}
          alt={spec.name}
          loading={lazy ? 'lazy' : 'eager'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{ objectPosition: spec.objectPosition || '50% 50%' }}
          className={`h-full w-full object-cover transition-transform duration-300 ${
            locked ? 'brightness-60 saturate-50' : ''
          }`}
        />
      ) : (
        /* Built-in Equestria Harmony Classic woven lavender-orchid surface preview */
        <div className="relative h-full w-full">
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, #653f7f 0%, #8e61a8 32%, #be8fd0 62%, #d5a7de 100%)',
            }}
          />
          <svg
            viewBox="0 0 640 360"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 h-full w-full opacity-35"
            fill="none"
          >
            <path d="M -20 270 C 110 215, 165 315, 290 345" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
            <path d="M 660 270 C 530 215, 475 315, 350 345" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
            <ellipse cx="320" cy="170" rx="170" ry="74" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="5 6" />
          </svg>
          <div className="absolute inset-2 rounded-lg border border-white/45" />
          <div className="absolute inset-3 rounded-md border border-dashed border-white/30" />
        </div>
      )}

      {/* Subtle readability veil */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: spec.surfaceOverlayTint }}
      />

      {/* Optional subtle battlefield zone silhouettes for live proportion preview */}
      {showZoneGuides && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
          <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-widest text-white/85 drop-shadow">
            <span>Your Side of the Battlefield</span>
            <span>3 Adventure Lanes · Story · Scene</span>
          </div>
          <div className="mx-auto grid w-[62%] grid-cols-3 gap-2">
            {[0, 1, 2].map((lane) => (
              <div
                key={lane}
                className="aspect-[5/7] rounded border border-white/55 bg-white/10 backdrop-blur-[1px]"
              />
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5 px-4">
            {['I', 'II', 'III', 'IV'].map((stage) => (
              <div
                key={stage}
                className="flex h-6 items-center justify-center rounded border border-white/40 bg-slate-950/35 font-mono-num text-[10px] font-bold text-white/90"
              >
                {stage}
              </div>
            ))}
          </div>
        </div>
      )}

      {locked && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/35">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-slate-950/85 text-slate-200 shadow-lg">
            <Lock className="h-4 w-4" />
          </div>
        </div>
      )}
    </div>
  );
};

export const PlaymatCollectionSection: React.FC<PlaymatCollectionSectionProps> = ({
  save,
  onSelectPlaymat,
  onNavigateToBattle,
}) => {
  const [cmsTick, setCmsTick] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | PlaymatRarity>('all');
  const [search, setSearch] = useState('');
  const effectiveEquippedId = resolveEffectivePlaymatId(save.activePlaymatId, save);
  const [previewId, setPreviewId] = useState<string>(effectiveEquippedId);
  const [fullPreviewOpen, setFullPreviewOpen] = useState(false);

  useEffect(() => {
    return subscribeCmsRuntime(() => setCmsTick((t) => t + 1));
  }, []);

  // Visible playmats: always show available non-archived playmats PLUS any archived playmat this player already owns
  const visibleCatalog = useMemo(() => {
    void cmsTick;
    return PLAYMAT_CATALOG.filter((pm) => {
      if (pm.isDefault) return true;
      const owned = isPlaymatUnlocked(pm.id, save);
      if (pm.archived || !pm.available) return owned;
      return true;
    });
  }, [cmsTick, save]);

  const equippedSpec = useMemo(() => getPlaymatSpec(effectiveEquippedId), [effectiveEquippedId, cmsTick]);
  const inspectedSpec = useMemo(() => {
    const found = visibleCatalog.find((p) => p.id === previewId);
    return found ?? equippedSpec;
  }, [visibleCatalog, previewId, equippedSpec]);

  const inspectedUnlocked = isPlaymatUnlocked(inspectedSpec.id, save);
  const inspectedEquipped = effectiveEquippedId === inspectedSpec.id;

  // Preload full image when user clicks to inspect a playmat
  useEffect(() => {
    void preloadPlaymatArtwork(inspectedSpec.id);
  }, [inspectedSpec.id]);

  const unlockedCount = useMemo(
    () => visibleCatalog.filter((pm) => isPlaymatUnlocked(pm.id, save)).length,
    [visibleCatalog, save]
  );

  const filteredPlaymats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleCatalog.filter((pm) => {
      const unlocked = isPlaymatUnlocked(pm.id, save);
      if (statusFilter === 'unlocked' && !unlocked) return false;
      if (statusFilter === 'locked' && unlocked) return false;
      if (rarityFilter !== 'all' && pm.rarity !== rarityFilter) return false;
      if (
        q &&
        !pm.name.toLowerCase().includes(q) &&
        !pm.theme.toLowerCase().includes(q) &&
        !pm.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [visibleCatalog, save, statusFilter, rarityFilter, search]);

  const handleEquip = (playmatId: string) => {
    if (!canEquipPlaymat(playmatId, save)) return;
    soundEngine.playCardSelect();
    onSelectPlaymat(playmatId);
    setPreviewId(playmatId);
  };

  return (
    <div className="space-y-5">
      {/* Header Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#1d1847] via-[#151234] to-[#0f0c24] p-4 sm:p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-4 w-4" />
            <span>Battlefield Customization</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Playmat Collection
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-300">
            Choose the playmat rendered on your side of the battlefield in AI, Campaign, and Online Multiplayer matches. Your opponent displays their own selected playmat on their side.
          </p>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Unlocked</div>
            <div className="font-mono-num text-xl font-bold tabular-nums text-amber-300">
              {unlockedCount} / {visibleCatalog.length}
            </div>
          </div>

          <div className="hidden items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 sm:flex">
            <PlaymatArtworkPreview spec={equippedSpec} className="h-11 w-20 shrink-0 border-amber-300/60" />
            <div className="text-left">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/85">Active Playmat</div>
              <div className="max-w-[150px] truncate text-xs font-bold text-white">{equippedSpec.name}</div>
              {effectiveEquippedId !== DEFAULT_PLAYMAT_ID && (
                <button
                  type="button"
                  onClick={() => handleEquip(DEFAULT_PLAYMAT_ID)}
                  className="mt-0.5 text-[10px] font-semibold text-amber-300 underline decoration-amber-300/50 hover:text-amber-200"
                >
                  Unequip (Default)
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px] lg:items-start">
        {/* Left: Filters + Responsive Playmat Gallery */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#171436] p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: `All (${visibleCatalog.length})` },
                { id: 'unlocked', label: `Unlocked (${unlockedCount})` },
                { id: 'locked', label: `Locked (${visibleCatalog.length - unlockedCount})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setStatusFilter(tab.id);
                  }}
                  className={`min-h-[38px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                    statusFilter === tab.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'border border-white/10 bg-slate-950/60 text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value as 'all' | PlaymatRarity)}
                aria-label="Filter playmat rarity"
                className="min-h-[38px] rounded-lg border border-white/15 bg-slate-950/80 px-2.5 text-xs font-medium text-slate-200 focus:border-amber-400 focus:outline-none"
              >
                <option value="all">All Tiers</option>
                <option value="Starter">Starter</option>
                <option value="Rare">Rare</option>
                <option value="Epic">Epic</option>
                <option value="Legendary">Legendary</option>
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search playmat..."
                  className="min-h-[38px] w-44 rounded-lg border border-white/15 bg-slate-950/80 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {filteredPlaymats.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#171436] p-8 text-center text-xs text-slate-400">
              No playmats match your current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {filteredPlaymats.map((spec) => {
                const unlocked = isPlaymatUnlocked(spec.id, save);
                const equipped = effectiveEquippedId === spec.id;
                const selected = inspectedSpec.id === spec.id;

                return (
                  <div
                    key={spec.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      soundEngine.playClick();
                      setPreviewId(spec.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPreviewId(spec.id);
                      }
                    }}
                    className={`group flex cursor-pointer flex-col justify-between rounded-2xl border p-3 transition ${
                      equipped
                        ? 'border-amber-400 bg-amber-500/10 shadow-lg shadow-amber-500/10'
                        : selected
                          ? 'border-sky-400 bg-sky-500/10'
                          : unlocked
                            ? 'border-white/10 bg-[#171436] hover:border-amber-300/45'
                            : 'border-white/10 bg-[#121029]/85 hover:border-slate-500/50'
                    }`}
                  >
                    <div>
                      <div className="relative">
                        <PlaymatArtworkPreview
                          spec={spec}
                          locked={!unlocked}
                          lazy
                          className={`aspect-video w-full transition-transform duration-200 group-hover:scale-[1.01] ${
                            equipped ? 'border-amber-300/80' : 'border-white/15'
                          }`}
                        />
                        {equipped ? (
                          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                            <Check className="h-3 w-3 stroke-[3]" />
                            <span>Equipped</span>
                          </div>
                        ) : unlocked ? (
                          <div className="absolute right-2 top-2 rounded-md border border-emerald-400/40 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-bold text-emerald-200 shadow">
                            {spec.archived ? 'Owned (Legacy)' : 'Owned'}
                          </div>
                        ) : (
                          <div className="absolute right-2 top-2 rounded-md border border-white/15 bg-slate-950/85 px-2 py-0.5 text-[10px] font-semibold text-slate-300 shadow">
                            {PLAYMAT_UNLOCK_RULE_LABELS[spec.unlockRuleType]}
                          </div>
                        )}
                      </div>

                      <div className="mt-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="truncate text-sm font-bold text-white">{spec.name}</h3>
                          <span className={`shrink-0 text-[11px] font-semibold ${RARITY_ACCENT[spec.rarity]}`}>
                            {spec.rarity}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {spec.theme} · {unlocked ? (equipped ? 'Active on your battlefield' : 'Owned & Ready') : 'Locked'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          soundEngine.playClick();
                          setPreviewId(spec.id);
                          setFullPreviewOpen(true);
                        }}
                        className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </button>

                      {unlocked ? (
                        <button
                          type="button"
                          disabled={equipped}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEquip(spec.id);
                          }}
                          className={`min-h-[38px] flex-1 whitespace-nowrap rounded-lg text-xs font-bold transition ${
                            equipped
                              ? 'cursor-default bg-amber-400/20 text-amber-200'
                              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          }`}
                        >
                          {equipped ? 'Equipped' : 'Equip Playmat'}
                        </button>
                      ) : (
                        <div className="flex min-h-[38px] flex-1 items-center justify-end text-right text-[10px] leading-snug text-slate-400">
                          {spec.unlockHint}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Battlefield Proportion Preview Stage (Preview Before Equipping) */}
        <aside className="space-y-4 rounded-2xl border border-amber-300/25 bg-[#171436] p-4 sm:p-5 lg:sticky lg:top-6">
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                Battlefield Preview Stage
              </div>
              <h2 className="truncate font-display text-lg font-bold text-white">{inspectedSpec.name}</h2>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {inspectedSpec.theme} · <span className={RARITY_ACCENT[inspectedSpec.rarity]}>{inspectedSpec.rarity}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setFullPreviewOpen(true);
              }}
              title="Expand full-screen preview"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:bg-white/10"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2">
            <PlaymatArtworkPreview
              spec={inspectedSpec}
              locked={!inspectedUnlocked}
              showZoneGuides
              className="aspect-video w-full border-amber-200/35 shadow-xl"
            />
            <div className="text-center text-[11px] text-slate-400">
              Previewing does not change your equipped playmat until you confirm below.
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="leading-relaxed text-slate-300">{inspectedSpec.description}</p>

            <div
              className={`rounded-xl border p-3 ${
                inspectedUnlocked
                  ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-100'
                  : 'border-amber-400/30 bg-amber-950/30 text-amber-100'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">
                {inspectedUnlocked ? 'Unlocked & Ready for Battle' : 'Unlock Requirement'}
              </div>
              <div className="mt-0.5 text-xs">{inspectedSpec.unlockHint}</div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {inspectedUnlocked ? (
              <button
                type="button"
                disabled={inspectedEquipped}
                onClick={() => handleEquip(inspectedSpec.id)}
                className={`min-h-[46px] w-full whitespace-nowrap rounded-xl text-sm font-bold transition ${
                  inspectedEquipped
                    ? 'cursor-default border border-amber-400/40 bg-amber-500/20 text-amber-200'
                    : 'bg-amber-500 text-slate-950 shadow-lg hover:bg-amber-400'
                }`}
              >
                {inspectedEquipped ? 'Currently Equipped on Your Battlefield' : `Confirm & Equip ${inspectedSpec.name}`}
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex min-h-[46px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-900/80 text-xs font-semibold text-slate-400"
              >
                <Lock className="h-4 w-4" />
                <span>Complete Requirement to Unlock</span>
              </button>
            )}

            {effectiveEquippedId !== DEFAULT_PLAYMAT_ID && (
              <button
                type="button"
                onClick={() => handleEquip(DEFAULT_PLAYMAT_ID)}
                className="min-h-[40px] w-full rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                Unequip &amp; Return to Default Playmat
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigateToBattle();
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <Swords className="h-4 w-4 text-amber-300" />
              <span>Enter Battle Arena</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Full-Screen Playmat Preview Modal */}
      {fullPreviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${inspectedSpec.name}`}
          onClick={() => setFullPreviewOpen(false)}
        >
          <div
            className="w-full max-w-4xl space-y-4 rounded-2xl border border-amber-300/35 bg-[#141130] p-4 shadow-2xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Full Battlefield Playmat Preview
                </div>
                <h3 className="font-display text-lg font-bold text-white sm:text-xl">
                  {inspectedSpec.name}
                </h3>
                <div className="text-xs text-slate-400">
                  {inspectedSpec.theme} · {inspectedSpec.rarity}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFullPreviewOpen(false)}
                aria-label="Close playmat preview"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <PlaymatArtworkPreview
              spec={inspectedSpec}
              locked={!inspectedUnlocked}
              showZoneGuides
              useFullResolution
              className="aspect-video w-full border-amber-200/40 shadow-2xl"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-xs text-slate-300">{inspectedSpec.description}</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFullPreviewOpen(false)}
                  className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  Close Preview
                </button>
                {inspectedUnlocked ? (
                  <button
                    type="button"
                    disabled={inspectedEquipped}
                    onClick={() => {
                      handleEquip(inspectedSpec.id);
                      setFullPreviewOpen(false);
                    }}
                    className={`min-h-[42px] whitespace-nowrap rounded-xl px-5 text-xs font-bold transition ${
                      inspectedEquipped
                        ? 'cursor-default border border-amber-400/40 bg-amber-500/20 text-amber-200'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    {inspectedEquipped ? 'Already Equipped' : 'Confirm & Equip'}
                  </button>
                ) : (
                  <span className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/90 px-4 text-xs text-slate-400">
                    <Lock className="h-3.5 w-3.5" />
                    <span>{inspectedSpec.unlockHint}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
