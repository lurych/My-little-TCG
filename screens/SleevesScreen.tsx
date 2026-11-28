import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, LayoutGrid, Lock, RotateCcw, Search, Sparkles, Swords, Trophy } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { CardSleeveArt } from '../components/CardSleeveArt';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { PlaymatCollectionSection } from '../components/PlaymatCollectionSection';
import {
  CardSleeveSpec,
  CHARACTER_VICTORY_SLEEVES,
  getSleeveSpec,
  isSleeveOwned,
  isSleeveVisibleToPlayer,
  SLEEVE_CATALOG,
  SleeveRarity,
  STARTER_SLEEVE_ID,
} from '../data/cosmetics/sleeveCatalog';
import { PLAYMAT_CATALOG } from '../data/cosmetics/playmatCatalog';
import { subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';
import { PlayerSaveState } from '../types/rpg';

interface SleevesScreenProps {
  save: PlayerSaveState;
  onSelectSleeve: (sleeveId: string) => void;
  onSelectPlaymat: (playmatId: string) => void;
  onNavigateToBattle: () => void;
  onChallengeCharacter?: (npcId: string) => void;
  initialMode?: 'sleeves' | 'playmats';
}

const RARITY_STYLES: Record<SleeveRarity, { text: string; border: string; bg: string }> = {
  Starter: { text: 'text-slate-200', border: 'border-slate-400/40', bg: 'bg-slate-800/70' },
  Rare: { text: 'text-sky-200', border: 'border-sky-400/45', bg: 'bg-sky-950/60' },
  Epic: { text: 'text-fuchsia-200', border: 'border-fuchsia-400/45', bg: 'bg-fuchsia-950/60' },
  Legendary: { text: 'text-amber-200', border: 'border-amber-400/60', bg: 'bg-amber-950/60' },
};

export const SleevesScreen: React.FC<SleevesScreenProps> = ({
  save,
  onSelectSleeve,
  onSelectPlaymat,
  onNavigateToBattle,
  onChallengeCharacter,
  initialMode = 'playmats',
}) => {
  const [activeMode, setActiveMode] = useState<'sleeves' | 'playmats'>(initialMode);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | SleeveRarity>('all');
  const [search, setSearch] = useState('');
  const [inspectedId, setInspectedId] = useState<string>(save.activeSleeveId);
  const [cmsTick, setCmsTick] = useState(0);

  useEffect(() => subscribeCmsRuntime(() => setCmsTick((t) => t + 1)), []);
  useEffect(() => {
    setActiveMode(initialMode);
  }, [initialMode]);

  const unlockedSet = useMemo(() => new Set(save.unlockedSleeves), [save.unlockedSleeves]);
  const visibleSleeves = useMemo(
    () =>
      SLEEVE_CATALOG.filter((s) =>
        isSleeveVisibleToPlayer(s, save.unlockedSleeves, save.activeSleeveId)
      ),
    [save.unlockedSleeves, save.activeSleeveId, cmsTick]
  );
  const characterVictorySleeves = useMemo(
    () =>
      CHARACTER_VICTORY_SLEEVES.filter((s) =>
        isSleeveVisibleToPlayer(s, save.unlockedSleeves, save.activeSleeveId)
      ),
    [save.unlockedSleeves, save.activeSleeveId, cmsTick]
  );
  const characterVictoryUnlockedCount = useMemo(
    () =>
      characterVictorySleeves.filter((s) => isSleeveOwned(s.id, save.unlockedSleeves)).length,
    [characterVictorySleeves, save.unlockedSleeves]
  );
  const equippedSpec = getSleeveSpec(save.activeSleeveId);
  const inspectedSpec: CardSleeveSpec = getSleeveSpec(inspectedId);
  const inspectedUnlocked = isSleeveOwned(inspectedSpec.id, save.unlockedSleeves);
  const inspectedEquipped = save.activeSleeveId === inspectedSpec.id;

  const filteredSleeves = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleSleeves.filter((s) => {
      const isUnlocked = isSleeveOwned(s.id, save.unlockedSleeves);
      if (statusFilter === 'unlocked' && !isUnlocked) return false;
      if (statusFilter === 'locked' && isUnlocked) return false;
      if (rarityFilter !== 'all' && s.rarity !== rarityFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.theme.toLowerCase().includes(q) &&
        !s.description.toLowerCase().includes(q) &&
        !(s.characterName ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [statusFilter, rarityFilter, search, visibleSleeves, save.unlockedSleeves]);

  const unlockedCount = visibleSleeves.filter((s) => isSleeveOwned(s.id, save.unlockedSleeves)).length;

  return (
    <div className="space-y-5">
      <EquestriaScreenBanner
        eyebrow="Carousel Boutique · Royal Workshop"
        title="Playmats & Card Sleeves"
        subtitle="Customize your duel playmat and deck card backs. Defeat the Mane Six & Spike in battle to earn their exclusive collector sleeves."
        variant="archive"
        compact
      />

      {/* Workshop Switcher: Battle Playmats | Card Sleeves */}
      <div className="equestria-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Battlefield & Deck Cosmetics">
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'playmats'}
            onClick={() => {
              soundEngine.playClick();
              setActiveMode('playmats');
            }}
            className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
              activeMode === 'playmats'
                ? 'equestria-gold-btn'
                : 'text-violet-100/80 hover:bg-white/8 hover:text-amber-50'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
            <span>Battle Playmats ({PLAYMAT_CATALOG.filter((p) => !p.archived).length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'sleeves'}
            onClick={() => {
              soundEngine.playClick();
              setActiveMode('sleeves');
            }}
            className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
              activeMode === 'sleeves'
                ? 'equestria-gold-btn'
                : 'text-violet-100/80 hover:bg-white/8 hover:text-amber-50'
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>Card Sleeves ({visibleSleeves.length})</span>
          </button>
        </div>
        <div className="flex items-center gap-2 pr-1">
          {activeMode === 'sleeves' && save.activeSleeveId !== STARTER_SLEEVE_ID && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onSelectSleeve(STARTER_SLEEVE_ID);
                setInspectedId(STARTER_SLEEVE_ID);
              }}
              className="flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-slate-900/70 px-3 text-[11px] font-semibold text-slate-200 hover:border-amber-300/45 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset to Default</span>
            </button>
          )}
          <div className="hidden pr-1 text-[11px] text-slate-400 sm:block">
            Deck &amp; Battlefield Cosmetics
          </div>
        </div>
      </div>

      {activeMode === 'playmats' ? (
        <PlaymatCollectionSection
          save={save}
          onSelectPlaymat={onSelectPlaymat}
          onNavigateToBattle={onNavigateToBattle}
        />
      ) : (
        <>
      {/* Header Banner */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/25 bg-gradient-to-br from-[#1d1847] via-[#151234] to-[#0f0c24] p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-4 w-4" />
            <span>Deck Customization Workshop</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Card Sleeve Collection
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            Every sleeve features an original Equestria-crafted back design displayed on your Deck, Scene Deck, and face-down cards in battle.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Collected</div>
            <div className="font-mono-num text-xl font-bold tabular-nums text-amber-300">
              {unlockedCount} / {visibleSleeves.length}
            </div>
          </div>
          <div className="hidden items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 sm:flex">
            <CardSleeveArt sleeveId={equippedSpec.id} className="h-12 w-9 border-amber-300/60" compact />
            <div className="text-left">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/85">Equipped</div>
              <div className="max-w-[160px] truncate text-xs font-bold text-white">{equippedSpec.name}</div>
            </div>
          </div>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px] lg:items-start">
        {/* Left: Character Victory Sleeves Showcase + Full Catalog */}
        <div className="space-y-5">
          {/* Dedicated CHARACTER VICTORY SLEEVES Section */}
          <section
            aria-labelledby="character-victory-sleeves-heading"
            className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#1d1642] via-[#151133] to-[#110e29] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                  <Trophy className="h-4 w-4 shrink-0" />
                  <h2 id="character-victory-sleeves-heading">CHARACTER VICTORY SLEEVES</h2>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Defeat each of the Mane Six and Spike in an in-game battle to permanently unlock their signature illustrated card sleeve.
                </p>
              </div>
              <div className="rounded-xl border border-amber-300/25 bg-slate-950/65 px-3.5 py-2 text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Earned
                </div>
                <div className="font-mono-num text-base font-bold tabular-nums text-amber-300">
                  {characterVictoryUnlockedCount} / {characterVictorySleeves.length}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {characterVictorySleeves.map((spec) => {
                const isUnlocked = isSleeveOwned(spec.id, save.unlockedSleeves);
                const isEquipped = save.activeSleeveId === spec.id;
                const isSelected = inspectedSpec.id === spec.id;
                const unlockRec = save.sleeveUnlockRecords?.[spec.id];

                return (
                  <div
                    key={spec.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      soundEngine.playClick();
                      setInspectedId(spec.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setInspectedId(spec.id);
                      }
                    }}
                    className={`group flex cursor-pointer flex-col justify-between rounded-xl border p-3 transition ${
                      isEquipped
                        ? 'border-amber-400 bg-amber-500/14 shadow-lg shadow-amber-500/10'
                        : isSelected
                          ? 'border-sky-400 bg-sky-500/12'
                          : isUnlocked
                            ? 'border-amber-300/25 bg-[#19153c] hover:border-amber-300/60'
                            : 'border-white/10 bg-[#110e28]/85 hover:border-slate-500/50'
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <div className="relative mb-2.5">
                        <CardSleeveArt
                          sleeveId={spec.id}
                          locked={!isUnlocked}
                          className={`h-[154px] w-[110px] border-2 transition-transform duration-150 group-hover:-translate-y-1 ${
                            isEquipped
                              ? 'border-amber-300'
                              : isUnlocked
                                ? 'border-amber-200/45'
                                : 'border-white/15'
                          }`}
                        />
                        {!isUnlocked && (
                          <div
                            title="Locked"
                            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-white/20 bg-slate-950/90 text-slate-300"
                          >
                            <Lock className="h-3.5 w-3.5" />
                          </div>
                        )}
                        {isEquipped && (
                          <div
                            title="Equipped"
                            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow"
                          >
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </div>
                        )}
                      </div>

                      <div className="w-full text-center">
                        <div className="text-xs font-bold text-white">
                          {spec.characterName ?? spec.name}
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-slate-300">
                          Character Sleeve
                        </div>
                        <div className="mt-1.5 flex items-center justify-center">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              isEquipped
                                ? 'border-amber-300/60 bg-amber-400/20 text-amber-200'
                                : isUnlocked
                                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                  : 'border-slate-500/40 bg-slate-900/75 text-slate-300'
                            }`}
                          >
                            {isEquipped ? 'Equipped' : isUnlocked ? 'Unlocked' : 'Locked'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 border-t border-white/10 pt-2">
                      {isUnlocked ? (
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              soundEngine.playCardSelect();
                              onSelectSleeve(spec.id);
                              setInspectedId(spec.id);
                            }}
                            disabled={isEquipped}
                            className={`min-h-[38px] w-full whitespace-nowrap rounded-lg px-2 text-xs font-bold transition ${
                              isEquipped
                                ? 'cursor-default bg-amber-400/20 text-amber-200'
                                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            }`}
                          >
                            {isEquipped ? 'Equipped' : 'Equip Sleeve'}
                          </button>
                          {unlockRec?.unlockedAt && (
                            <div className="text-center text-[9px] text-slate-400">
                              Earned {new Date(unlockRec.unlockedAt).toLocaleDateString()}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="min-h-[28px] text-center text-[10px] leading-snug text-slate-300">
                            Defeat {spec.characterName} to unlock.
                          </div>
                          {onChallengeCharacter && spec.characterId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                soundEngine.playClick();
                                onChallengeCharacter(spec.characterId!);
                              }}
                              className="flex min-h-[34px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300/35 bg-amber-500/10 px-2 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20"
                            >
                              <Swords className="h-3.5 w-3.5 shrink-0" />
                              <span>Battle {spec.characterName}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Controls for Full Sleeve Catalog */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#171436] p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: `All (${visibleSleeves.length})` },
                { id: 'unlocked', label: `Unlocked (${unlockedCount})` },
                { id: 'locked', label: `Locked (${visibleSleeves.length - unlockedCount})` },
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
                onChange={(e) => setRarityFilter(e.target.value as 'all' | SleeveRarity)}
                aria-label="Filter sleeve rarity"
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
                  placeholder="Search sleeve..."
                  className="min-h-[38px] w-44 rounded-lg border border-white/15 bg-slate-950/80 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Sleeve Album Grid */}
          {filteredSleeves.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#171436] p-8 text-center text-xs text-slate-400">
              No card sleeves match your current filter.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {filteredSleeves.map((spec) => {
                const isUnlocked = unlockedSet.has(spec.id);
                const isEquipped = save.activeSleeveId === spec.id;
                const isSelected = inspectedSpec.id === spec.id;
                const tier = RARITY_STYLES[spec.rarity];

                return (
                  <div
                    key={spec.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      soundEngine.playClick();
                      setInspectedId(spec.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setInspectedId(spec.id);
                      }
                    }}
                    className={`group flex cursor-pointer flex-col justify-between rounded-2xl border p-3 transition ${
                      isEquipped
                        ? 'border-amber-400 bg-amber-500/12 shadow-lg shadow-amber-500/10'
                        : isSelected
                          ? 'border-sky-400 bg-sky-500/10'
                          : isUnlocked
                            ? 'border-white/10 bg-[#171436] hover:border-amber-300/45'
                            : 'border-white/10 bg-[#121029]/80 hover:border-slate-500/50'
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <div className="relative mb-2.5">
                        <CardSleeveArt
                          sleeveId={spec.id}
                          locked={!isUnlocked}
                          className={`h-36 w-[102px] border-2 transition-transform duration-150 group-hover:-translate-y-1 ${
                            isEquipped ? 'border-amber-300' : 'border-white/25'
                          }`}
                        />
                        {!isUnlocked && (
                          <div className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-white/20 bg-slate-950/90 text-slate-300">
                            <Lock className="h-3.5 w-3.5" />
                          </div>
                        )}
                        {isEquipped && (
                          <div className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-amber-400 text-slate-950 shadow">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </div>
                        )}
                      </div>

                      <div className="w-full text-center">
                        <div className="line-clamp-2 text-xs font-bold leading-snug text-white">{spec.name}</div>
                        <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${tier.border} ${tier.bg} ${tier.text}`}>
                            {spec.rarity}
                          </span>
                          {spec.archived && (
                            <span className="rounded border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                              Archived · Owned
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-white/10">
                      {isUnlocked ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            soundEngine.playCardSelect();
                            onSelectSleeve(spec.id);
                            setInspectedId(spec.id);
                          }}
                          disabled={isEquipped}
                          className={`min-h-[36px] w-full whitespace-nowrap rounded-lg text-xs font-bold transition ${
                            isEquipped
                              ? 'bg-amber-400/20 text-amber-200 cursor-default'
                              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          }`}
                        >
                          {isEquipped ? 'Equipped' : 'Equip Sleeve'}
                        </button>
                      ) : (
                        <div className="line-clamp-2 min-h-[36px] flex items-center justify-center text-center text-[10px] leading-snug text-slate-400">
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

        {/* Right: Interactive 3D Sleeve Inspection Stage */}
        <aside className="rounded-2xl border border-amber-300/25 bg-[#171436] p-5 lg:sticky lg:top-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                Sleeve Preview Stage
              </div>
              <h2 className="font-display text-lg font-bold text-white">{inspectedSpec.name}</h2>
            </div>
            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${RARITY_STYLES[inspectedSpec.rarity].border} ${RARITY_STYLES[inspectedSpec.rarity].bg} ${RARITY_STYLES[inspectedSpec.rarity].text}`}
            >
              {inspectedSpec.rarity}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-gradient-to-b from-[#0b0e24] to-[#131836] py-6">
            <CardSleeveArt
              sleeveId={inspectedSpec.id}
              locked={!inspectedUnlocked}
              interactiveTilt
              className="h-60 w-[172px] border-2 border-amber-200/50"
            />
            <div className="mt-3 text-[11px] text-slate-400">Move pointer over sleeve to tilt &amp; inspect sheen</div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2">
              <span className="text-slate-400">Equestria Theme</span>
              <span className="font-semibold text-white">{inspectedSpec.theme}</span>
            </div>
            <p className="leading-relaxed text-slate-300">{inspectedSpec.description}</p>

            <div
              className={`rounded-xl border p-3 ${
                inspectedUnlocked
                  ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-100'
                  : 'border-amber-400/30 bg-amber-950/30 text-amber-100'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">
                {inspectedUnlocked ? 'Unlocked & Ready' : 'Unlock Requirement'}
              </div>
              <div className="mt-0.5 text-xs">{inspectedSpec.unlockHint}</div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {inspectedUnlocked ? (
              <button
                type="button"
                disabled={inspectedEquipped}
                onClick={() => {
                  soundEngine.playCardSelect();
                  onSelectSleeve(inspectedSpec.id);
                }}
                className={`min-h-[46px] w-full whitespace-nowrap rounded-xl text-sm font-bold transition ${
                  inspectedEquipped
                    ? 'border border-amber-400/40 bg-amber-500/20 text-amber-200 cursor-default'
                    : 'bg-amber-500 text-slate-950 shadow-lg hover:bg-amber-400'
                }`}
              >
                {inspectedEquipped ? 'Currently Equipped on All Decks' : `Equip ${inspectedSpec.name}`}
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

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigateToBattle();
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <Swords className="h-4 w-4 text-amber-300" />
              <span>Preview on Battle Playmat</span>
            </button>
          </div>
        </aside>
      </div>
        </>
      )}
    </div>
  );
};
