import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, ImagePlus, Search } from 'lucide-react';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { KayouCardView } from '../components/KayouCardView';
import { resolveCardArtwork } from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import { CardImageOverride, KayouCard } from '../types/card';
import { PlayerSaveState } from '../types/rpg';

interface CollectionScreenProps {
  save: PlayerSaveState;
  customImages: Record<string, CardImageOverride>;
  developerMode?: boolean;
  onInspectCard: (card: KayouCard) => void;
  onOpenBinder?: () => void;
  onOpenArtworkImporter: () => void;
}

const PAGE_SIZE = 24;

const CollectionScreenInner: React.FC<CollectionScreenProps> = ({
  save,
  customImages,
  developerMode = false,
  onInspectCard,
  onOpenBinder,
  onOpenArtworkImporter,
}) => {
  const [search, setSearch] = useState('');
  const [setFilter, setSetFilter] = useState('ALL');
  const [subtypeFilter, setSubtypeFilter] = useState('ALL');
  const [rarityFilter, setRarityFilter] = useState('ALL');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [page, setPage] = useState(1);

  const allCards = useMemo(() => cardDB.getAllCards(), []);
  const sets = useMemo(() => cardDB.getSets(), []);
  const rarities = useMemo(() => cardDB.getUniqueRarities(), []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCards.filter((c) => {
      if (setFilter !== 'ALL' && c.setCode !== setFilter) return false;
      if (subtypeFilter !== 'ALL' && c.subtype !== subtypeFilter) return false;
      if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
      if (ownedOnly && !(save.collection[c.id] > 0)) return false;
      if (q) {
        const match =
          c.name.toLowerCase().includes(q) ||
          c.cardNumber.toLowerCase().includes(q) ||
          c.primaryCharacter.toLowerCase().includes(q) ||
          c.keywords.some((k) => k.toLowerCase().includes(q)) ||
          c.rawEffectText.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [allCards, search, setFilter, subtypeFilter, rarityFilter, ownedOnly, save.collection]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageCards = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const { uniqueOwned, totalCopies } = useMemo(() => {
    let unique = 0;
    let copies = 0;
    for (const count of Object.values(save.collection)) {
      if (count > 0) {
        unique += 1;
        copies += count;
      }
    }
    return { uniqueOwned: unique, totalCopies: copies };
  }, [save.collection]);

  const setStatsByCode = useMemo(() => {
    const map = new Map<string, { total: number; owned: number }>();
    for (const c of allCards) {
      const entry = map.get(c.setCode) ?? { total: 0, owned: 0 };
      entry.total += 1;
      if ((save.collection[c.id] ?? 0) > 0) entry.owned += 1;
      map.set(c.setCode, entry);
    }
    return map;
  }, [allCards, save.collection]);

  const artworkCovered = useMemo(
    () => allCards.filter((c) => resolveCardArtwork(c, customImages) !== null).length,
    [allCards, customImages]
  );

  return (
    <div className="space-y-5">
      <EquestriaScreenBanner
        eyebrow="Harmony Card Archive"
        title="Kayou Card Album"
        subtitle={`Owned ${uniqueOwned}/${allCards.length} unique cards (${totalCopies} total copies) · Artwork ${artworkCovered}/${allCards.length} across ${sets.length} sets`}
        variant="archive"
        compact
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            {onOpenBinder && (
              <button
                type="button"
                onClick={onOpenBinder}
                className="equestria-gold-btn flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <BookOpen className="h-4 w-4" />
                <span>Open Card Binder</span>
              </button>
            )}
            {developerMode && (
              <button
                type="button"
                onClick={onOpenArtworkImporter}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300/45 bg-amber-400/18 px-4 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/28"
              >
                <ImagePlus className="h-4 w-4 text-amber-300" />
                <span>Bulk Artwork Importer (Dev)</span>
              </button>
            )}
          </div>
        }
      />

      {/* Set Completion Progress */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        {sets.map((s) => {
          const stat = setStatsByCode.get(s.setCode) ?? { total: 0, owned: 0 };
          const pct = stat.total > 0 ? Math.round((stat.owned / stat.total) * 100) : 0;
          const active = setFilter === s.setCode;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSetFilter(active ? 'ALL' : s.setCode);
                setPage(1);
              }}
              className={`rounded-xl border p-2.5 text-left transition ${
                active
                  ? 'border-amber-300 bg-amber-400/18 shadow-[0_0_18px_rgba(245,196,81,0.22)]'
                  : 'equestria-tile'
              }`}
            >
              <div className="flex items-center justify-between font-mono-num text-xs font-bold text-amber-50">
                <span>{s.setCode}</span>
                <span className="text-amber-300">{pct}%</span>
              </div>
              <div className="mt-0.5 truncate text-[10px] text-violet-200/75">{s.name}</div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#120b2c]">
                <div className="h-full bg-gradient-to-r from-amber-300 to-fuchsia-300" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1 font-mono-num text-[10px] text-violet-200/75">
                {stat.owned}/{stat.total}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="equestria-panel grid gap-2.5 rounded-2xl p-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-300/70" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, card #, trait, or text..."
            className="min-h-[44px] w-full rounded-xl border border-amber-300/25 bg-[#120b2c]/85 pl-9 pr-3 text-xs text-amber-50 focus:border-amber-300 focus:outline-none"
          />
        </div>

        <select
          value={subtypeFilter}
          onChange={(e) => {
            setSubtypeFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
        >
          <option value="ALL">All Types</option>
          <option value="main-character">Main Character</option>
          <option value="character">Character</option>
          <option value="event">Event</option>
          <option value="item">Item</option>
          <option value="scene">Scene</option>
          <option value="story">Story</option>
          <option value="token">Token</option>
        </select>

        <select
          value={rarityFilter}
          onChange={(e) => {
            setRarityFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[44px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
        >
          <option value="ALL">All Rarities</option>
          {rarities.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>

        <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-950 px-3 text-xs font-medium text-slate-200">
          <input
            type="checkbox"
            checked={ownedOnly}
            onChange={(e) => {
              setOwnedOnly(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 accent-amber-400"
          />
          <span>Owned Only</span>
        </label>
      </div>

      {/* Results Grid */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Showing {filtered.length} matching cards</span>
        <span className="font-mono-num">
          Page {safePage} of {totalPages}
        </span>
      </div>

      {pageCards.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#171436] p-8 text-center text-sm text-slate-300">
          No Kayou cards matched your filters.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {pageCards.map((card) => (
            <KayouCardView
              key={card.id}
              card={card}
              customImages={customImages}
              ownedCount={save.collection[card.id] ?? 0}
              showPlaceholderLabel={save.settings.showPlaceholdersLabel}
              onClick={() => onInspectCard(card)}
              onInspect={() => onInspectCard(card)}
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/15 bg-[#171436] px-4 text-xs font-semibold text-white disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Prev</span>
          </button>
          <span className="font-mono-num text-xs text-slate-300">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/15 bg-[#171436] px-4 text-xs font-semibold text-white disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};

export const CollectionScreen = React.memo(CollectionScreenInner);

