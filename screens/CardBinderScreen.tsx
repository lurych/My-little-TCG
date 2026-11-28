import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FolderPlus,
  Grid2X2,
  Grid3X3,
  LayoutGrid,
  Layers,
  Library,
  Lock,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { EquestriaCornerFiligree, HarmonyStarIcon } from '../components/EquestriaThemeDecor';
import { KayouCardView } from '../components/KayouCardView';
import { resolveDirectCardArtwork, resolveStaticCardArtworkFallback } from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import { getRarityPresentation } from '../game/cardTheme';
import { CardImageOverride, CardSubtype, KayouCard } from '../types/card';
import { PlayerSaveState } from '../types/rpg';
import {
  isImageUrlKnownFailed,
  markImageUrlFailed,
  markImageUrlLoaded,
} from '../utils/imageAssetCache';

export const MLP_BINDER_COVER_ART = '/assets/binder-cover.jpg';

const HIGH_RARITIES = new Set(['CR', 'RR', 'GR', 'SPR', 'UR', 'SR', 'ER', 'SEC', 'LGR', 'SC', 'SGR', 'MR']);

const RARITY_ORDER: Record<string, number> = {
  CR: 100,
  SEC: 98,
  LGR: 96,
  UR: 94,
  SGR: 92,
  MR: 90,
  SC: 88,
  RR: 86,
  SPR: 82,
  GR: 78,
  ER: 70,
  SR: 62,
  PR: 55,
  HR: 50,
  R: 40,
  U: 25,
  C: 10,
};

const SUBTYPE_LABELS: Array<{ value: CardSubtype; label: string }> = [
  { value: 'main-character', label: 'Main Character' },
  { value: 'character', label: 'Character' },
  { value: 'event', label: 'Event' },
  { value: 'item', label: 'Item' },
  { value: 'scene', label: 'Scene' },
  { value: 'story', label: 'Story' },
  { value: 'token', label: 'Token' },
];

type BinderAccent = 'violet' | 'sky' | 'amber' | 'rose' | 'emerald' | 'fuchsia';
type OwnershipFilter = 'owned' | 'all' | 'missing';
type BinderPocketGrid = 4 | 6 | 9;
type BinderSortMode = 'number' | 'rarity' | 'name' | 'copies';
type BinderViewMode = 'book' | 'shelf';
type ViewportTier = 'mobile' | 'tablet' | 'desktop';

interface CustomBinderRecord {
  id: string;
  name: string;
  accent: BinderAccent;
  cardIds: string[];
  createdAt: number;
}

interface BinderShelfItem {
  id: string;
  title: string;
  subtitle: string;
  kind: 'collected_all' | 'rare_showcase' | 'set' | 'custom';
  setCode?: string;
  accent: BinderAccent;
  ownedCount: number;
  totalCount: number;
  customRecord?: CustomBinderRecord;
}

interface FlipSession {
  fromSpread: number; // -1 = closed front cover, 0..totalSpreads-1 = open card spreads
  toSpread: number;
  direction: 'next' | 'prev';
  progress: number; // 0..1
  isDragging: boolean;
}

interface SpreadPagesData {
  leftCards: Array<KayouCard | null>;
  rightCards: Array<KayouCard | null>;
  leftPageNum: number;
  rightPageNum: number;
}

const ACCENT_STYLES: Record<
  BinderAccent,
  { spine: string; ring: string; badgeText: string; tint: string }
> = {
  violet: {
    spine: 'from-violet-600 via-purple-700 to-indigo-950',
    ring: 'border-violet-300/45 hover:border-amber-300/75',
    badgeText: 'text-violet-200',
    tint: 'from-violet-500/18 via-transparent to-purple-950/72',
  },
  sky: {
    spine: 'from-sky-500 via-blue-700 to-indigo-950',
    ring: 'border-sky-300/45 hover:border-amber-300/75',
    badgeText: 'text-sky-200',
    tint: 'from-sky-400/20 via-transparent to-indigo-950/72',
  },
  amber: {
    spine: 'from-amber-400 via-amber-600 to-purple-950',
    ring: 'border-amber-300/50 hover:border-amber-200',
    badgeText: 'text-amber-200',
    tint: 'from-amber-400/20 via-transparent to-purple-950/72',
  },
  rose: {
    spine: 'from-rose-400 via-pink-600 to-purple-950',
    ring: 'border-rose-300/45 hover:border-amber-300/75',
    badgeText: 'text-rose-200',
    tint: 'from-rose-400/20 via-transparent to-purple-950/72',
  },
  emerald: {
    spine: 'from-emerald-400 via-teal-600 to-indigo-950',
    ring: 'border-emerald-300/45 hover:border-amber-300/75',
    badgeText: 'text-emerald-200',
    tint: 'from-emerald-400/18 via-transparent to-indigo-950/72',
  },
  fuchsia: {
    spine: 'from-fuchsia-500 via-purple-600 to-indigo-950',
    ring: 'border-fuchsia-300/45 hover:border-amber-300/75',
    badgeText: 'text-fuchsia-200',
    tint: 'from-fuchsia-400/20 via-transparent to-purple-950/72',
  },
};

const SET_ACCENT_CYCLE: BinderAccent[] = ['sky', 'rose', 'amber', 'emerald', 'fuchsia', 'violet'];

function getViewportTier(): ViewportTier {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth >= 1180) return 'desktop';
  if (window.innerWidth >= 640) return 'tablet';
  return 'mobile';
}

function defaultGridForTier(tier: ViewportTier): BinderPocketGrid {
  if (tier === 'mobile') return 4;
  if (tier === 'tablet') return 6;
  return 9;
}

function getCustomBindersStorageKey(profileId: string): string {
  return `loe_custom_binders_v1:${profileId || 'local'}`;
}

function loadCustomBinders(profileId: string): CustomBinderRecord[] {
  try {
    const raw = window.localStorage.getItem(getCustomBindersStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is CustomBinderRecord =>
        b &&
        typeof b.id === 'string' &&
        typeof b.name === 'string' &&
        Array.isArray(b.cardIds)
    );
  } catch {
    return [];
  }
}

function saveCustomBinders(profileId: string, binders: CustomBinderRecord[]): void {
  try {
    window.localStorage.setItem(getCustomBindersStorageKey(profileId), JSON.stringify(binders));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/** Smooth paper-weight cubic easing for realistic page lifts and cushioned landings */
function easePaperTurn(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/* =========================================================================
   Authentic Collector Pocket Card Component
   Displays uncropped original card scans in a uniform 5:7 sleeve pocket
   ========================================================================= */
interface BinderPocketCardProps {
  card: KayouCard;
  ownedQty: number;
  customImages: Record<string, CardImageOverride>;
  showPlaceholderLabel: boolean;
  interactive?: boolean;
  onInspect: () => void;
}

const BinderPocketCard: React.FC<BinderPocketCardProps> = React.memo(
  ({ card, ownedQty, customImages, showPlaceholderLabel, interactive = true, onInspect }) => {
    const resolvedArt = resolveDirectCardArtwork(card, customImages);
    const staticFallbackArt = resolveStaticCardArtworkFallback(card);
    const primaryUrl = resolvedArt?.url ?? null;
    const fallbackUrl =
      staticFallbackArt && staticFallbackArt.url !== primaryUrl ? staticFallbackArt.url : null;

    const [primaryFailed, setPrimaryFailed] = useState<boolean>(() =>
      primaryUrl ? isImageUrlKnownFailed(primaryUrl) : false
    );
    const [fallbackFailed, setFallbackFailed] = useState<boolean>(() =>
      fallbackUrl ? isImageUrlKnownFailed(fallbackUrl) : false
    );

    useEffect(() => {
      setPrimaryFailed(primaryUrl ? isImageUrlKnownFailed(primaryUrl) : false);
      setFallbackFailed(fallbackUrl ? isImageUrlKnownFailed(fallbackUrl) : false);
    }, [primaryUrl, fallbackUrl]);

    const usableArt =
      resolvedArt && !primaryFailed
        ? resolvedArt
        : staticFallbackArt && fallbackUrl && !fallbackFailed
          ? staticFallbackArt
          : null;
    const usingFallback = Boolean(usableArt && usableArt.url === fallbackUrl);
    const isLandscape = (usableArt?.orientation ?? card.artworkOrientation) === 'landscape';
    const rarity = getRarityPresentation(card);

    if (usableArt) {
      return (
        <button
          type="button"
          tabIndex={interactive ? 0 : -1}
          onClick={interactive ? onInspect : undefined}
          title={interactive ? `Inspect ${card.name} (${card.cardNumber})` : undefined}
          className="relative flex aspect-[5/7] w-full flex-col items-center justify-center overflow-hidden rounded-[9px] bg-[#080514] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <img
            src={usableArt.url}
            alt={`${card.name} (${card.cardNumber})`}
            loading="lazy"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            onLoad={() => markImageUrlLoaded(usableArt.url)}
            onError={() => {
              markImageUrlFailed(usableArt.url, card.id, card.cardNumber);
              if (usingFallback) {
                setFallbackFailed(true);
              } else {
                setPrimaryFailed(true);
              }
            }}
            className={`h-full w-full select-none object-contain transition-transform duration-200 ease-out group-hover:scale-[1.02] ${
              isLandscape ? 'px-1' : ''
            }`}
          />

          {isLandscape && (
            <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 z-[4] flex items-center justify-between rounded bg-[#0c0720]/82 px-1.5 py-0.5 text-[9.5px] text-amber-100/90">
              <span className="truncate font-medium">{card.name}</span>
              {card.storyStage && (
                <span className="ml-1 shrink-0 font-mono-num text-amber-300">Stg {card.storyStage}</span>
              )}
            </div>
          )}

          {ownedQty > 1 && (
            <span
              className="pointer-events-none absolute bottom-1.5 right-1.5 z-[7] rounded-md border border-amber-300/55 bg-[#0e0824]/92 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-200 shadow-md"
              aria-label={`${ownedQty} copies owned`}
            >
              ×{ownedQty}
            </span>
          )}

          {card.isSpecialFoil && (
            <span className="pointer-events-none absolute left-1.5 top-1.5 z-[7] rounded bg-[#0e0824]/82 px-1 py-0.5 font-mono-num text-[8.5px] font-bold tracking-wide text-amber-200/95">
              {card.rarity}
            </span>
          )}
        </button>
      );
    }

    return (
      <div className="relative aspect-[5/7] w-full overflow-hidden rounded-[9px]">
        <div className="h-full w-full [&>div]:h-full [&>div]:min-h-0">
          <KayouCardView
            card={card}
            customImages={customImages}
            compact
            showPlaceholderLabel={showPlaceholderLabel}
            onClick={interactive ? onInspect : undefined}
          />
        </div>
        {ownedQty > 1 && (
          <span className="pointer-events-none absolute bottom-1.5 right-1.5 z-20 rounded-md border border-amber-300/55 bg-[#0e0824]/92 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-200 shadow-md">
            ×{ownedQty}
          </span>
        )}
        <span className={`sr-only ${rarity.accentClass}`}>{card.rarity}</span>
      </div>
    );
  }
);

interface CardBinderScreenProps {
  save: PlayerSaveState;
  customImages: Record<string, CardImageOverride>;
  isInspectingCard?: boolean;
  onInspectCard: (card: KayouCard, contextCards?: KayouCard[]) => void;
  onOpenAlbumView?: () => void;
  onNavigateToPacks?: () => void;
}

export const CardBinderScreen: React.FC<CardBinderScreenProps> = ({
  save,
  customImages,
  isInspectingCard = false,
  onInspectCard,
  onOpenAlbumView,
  onNavigateToPacks,
}) => {
  const allCards = useMemo(() => cardDB.getAllCards(), []);
  const sets = useMemo(() => cardDB.getSets(), []);
  const rarities = useMemo(
    () =>
      [...cardDB.getUniqueRarities()].sort(
        (a, b) =>
          (RARITY_ORDER[b.replace(/^※/, '').toUpperCase()] ?? 20) -
          (RARITY_ORDER[a.replace(/^※/, '').toUpperCase()] ?? 20)
      ),
    []
  );
  const characters = useMemo(() => cardDB.getUniqueCharacters().slice(0, 60), []);

  const [viewportTier, setViewportTier] = useState<ViewportTier>(getViewportTier);
  const [customBinders, setCustomBinders] = useState<CustomBinderRecord[]>(() =>
    loadCustomBinders(save.profileId)
  );
  const [selectedBinderId, setSelectedBinderId] = useState<string>('binder-collected-all');
  const [viewMode, setViewMode] = useState<BinderViewMode>('book');
  const [userChosenGrid, setUserChosenGrid] = useState<BinderPocketGrid | null>(null);

  // -1 = Closed Physical Front Cover (supplied MLP binder art); 0..totalSpreads-1 = Open Card Spreads
  const [spreadIndex, setSpreadIndex] = useState<number>(-1);
  const [flipSession, setFlipSession] = useState<FlipSession | null>(null);

  // Organization & filter state (real database dimensions only)
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('all');
  const [search, setSearch] = useState('');
  const [setFilter, setSetFilter] = useState('ALL');
  const [rarityFilter, setRarityFilter] = useState('ALL');
  const [characterFilter, setCharacterFilter] = useState('ALL');
  const [subtypeFilter, setSubtypeFilter] = useState<'ALL' | CardSubtype>('ALL');
  const [sortMode, setSortMode] = useState<BinderSortMode>('number');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showProgressPanel, setShowProgressPanel] = useState(false);
  const [pageJumpInput, setPageJumpInput] = useState('');
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  // Custom binder modals
  const [showNewBinderModal, setShowNewBinderModal] = useState(false);
  const [newBinderName, setNewBinderName] = useState('');
  const [newBinderAccent, setNewBinderAccent] = useState<BinderAccent>('fuchsia');
  const [showAddCardsModal, setShowAddCardsModal] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  // Flip-book physics & drag refs
  const pageMemoryRef = useRef<Record<string, number>>({});
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const flipSessionRef = useRef<FlipSession | null>(null);
  const suppressClickUntilRef = useRef<number>(0);
  const pointerDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    engaged: boolean;
    direction: 'next' | 'prev' | null;
    fromSpread: number;
    toSpread: number;
  } | null>(null);

  const isDesktopSpread = viewportTier === 'desktop';
  const pocketsPerPage: BinderPocketGrid = userChosenGrid ?? defaultGridForTier(viewportTier);
  const effectivePocketsPerPage: BinderPocketGrid =
    isDesktopSpread && pocketsPerPage === 6 ? 9 : pocketsPerPage;

  const prefersReducedMotion =
    save.settings.reducedMotion ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    setCustomBinders(loadCustomBinders(save.profileId));
  }, [save.profileId]);

  useEffect(() => {
    const onResize = () => setViewportTier(getViewportTier());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const cancelActiveAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelActiveAnimation();
    };
  }, [cancelActiveAnimation]);

  const setFlipState = useCallback((next: FlipSession | null) => {
    flipSessionRef.current = next;
    setFlipSession(next);
  }, []);

  const updateCustomBinders = useCallback(
    (updater: (prev: CustomBinderRecord[]) => CustomBinderRecord[]) => {
      setCustomBinders((prev) => {
        const next = updater(prev);
        saveCustomBinders(save.profileId, next);
        return next;
      });
    },
    [save.profileId]
  );

  const ownedCards = useMemo(
    () => allCards.filter((c) => (save.collection[c.id] ?? 0) > 0),
    [allCards, save.collection]
  );

  const rareAllCards = useMemo(
    () => allCards.filter((c) => HIGH_RARITIES.has(c.rarity.replace(/^※/, '').toUpperCase())),
    [allCards]
  );

  const rareOwnedCards = useMemo(
    () => rareAllCards.filter((c) => (save.collection[c.id] ?? 0) > 0),
    [rareAllCards, save.collection]
  );

  const totalCopiesOwned = useMemo(
    () => Object.values(save.collection).reduce((sum, n) => sum + (n > 0 ? n : 0), 0),
    [save.collection]
  );

  const setProgressStats = useMemo(() => {
    const byCode = new Map<string, { owned: number; total: number }>();
    for (const c of allCards) {
      const entry = byCode.get(c.setCode) ?? { owned: 0, total: 0 };
      entry.total += 1;
      if ((save.collection[c.id] ?? 0) > 0) entry.owned += 1;
      byCode.set(c.setCode, entry);
    }
    return sets.map((s) => {
      const stat = byCode.get(s.setCode) ?? { owned: 0, total: 0 };
      const pct = stat.total > 0 ? Math.round((stat.owned / stat.total) * 100) : 0;
      return { set: s, owned: stat.owned, total: stat.total, pct };
    });
  }, [allCards, save.collection, sets]);

  const rarityProgressStats = useMemo(() => {
    const byRarity = new Map<string, { owned: number; total: number }>();
    for (const c of allCards) {
      const entry = byRarity.get(c.rarity) ?? { owned: 0, total: 0 };
      entry.total += 1;
      if ((save.collection[c.id] ?? 0) > 0) entry.owned += 1;
      byRarity.set(c.rarity, entry);
    }
    return rarities.map((r) => {
      const stat = byRarity.get(r) ?? { owned: 0, total: 0 };
      const pct = stat.total > 0 ? Math.round((stat.owned / stat.total) * 100) : 0;
      return { rarity: r, owned: stat.owned, total: stat.total, pct };
    });
  }, [allCards, rarities, save.collection]);

  const shelfBinders: BinderShelfItem[] = useMemo(() => {
    const items: BinderShelfItem[] = [
      {
        id: 'binder-collected-all',
        title: 'Master Collection',
        subtitle: 'All My Little Pony TCG Sets',
        kind: 'collected_all',
        accent: 'violet',
        ownedCount: ownedCards.length,
        totalCount: allCards.length,
      },
      {
        id: 'binder-rare-holo',
        title: 'Rare & Holo Showcase',
        subtitle: 'High-Rarity Collector Folio',
        kind: 'rare_showcase',
        accent: 'amber',
        ownedCount: rareOwnedCards.length,
        totalCount: rareAllCards.length,
      },
    ];

    for (const cb of customBinders) {
      const validIds = cb.cardIds.filter((id) => Boolean(cardDB.getCardById(id)));
      const ownedInCustom = validIds.filter((id) => (save.collection[id] ?? 0) > 0).length;
      items.push({
        id: cb.id,
        title: cb.name,
        subtitle: 'Custom Personal Binder',
        kind: 'custom',
        accent: cb.accent,
        ownedCount: ownedInCustom,
        totalCount: Math.max(validIds.length, ownedInCustom),
        customRecord: cb,
      });
    }

    setProgressStats.forEach(({ set, owned, total }, idx) => {
      items.push({
        id: `binder-set-${set.setCode}`,
        title: `${set.setCode} · ${set.name}`,
        subtitle: 'Official Set Collector Binder',
        kind: 'set',
        setCode: set.setCode,
        accent: SET_ACCENT_CYCLE[idx % SET_ACCENT_CYCLE.length],
        ownedCount: owned,
        totalCount: total,
      });
    });

    return items;
  }, [
    allCards.length,
    customBinders,
    ownedCards.length,
    rareAllCards.length,
    rareOwnedCards.length,
    save.collection,
    setProgressStats,
  ]);

  const activeBinder =
    shelfBinders.find((b) => b.id === selectedBinderId) ?? shelfBinders[0];

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (activeBinder.kind !== 'set' && setFilter !== 'ALL') count += 1;
    if (rarityFilter !== 'ALL') count += 1;
    if (characterFilter !== 'ALL') count += 1;
    if (subtypeFilter !== 'ALL') count += 1;
    if (sortMode !== 'number') count += 1;
    return count;
  }, [activeBinder.kind, characterFilter, rarityFilter, setFilter, sortMode, subtypeFilter]);

  const binderCards: KayouCard[] = useMemo(() => {
    let base: KayouCard[] = [];
    if (activeBinder.kind === 'collected_all') {
      base = allCards;
    } else if (activeBinder.kind === 'rare_showcase') {
      base = rareAllCards;
    } else if (activeBinder.kind === 'set' && activeBinder.setCode) {
      base = allCards.filter((c) => c.setCode === activeBinder.setCode);
    } else if (activeBinder.kind === 'custom' && activeBinder.customRecord) {
      base = activeBinder.customRecord.cardIds
        .map((id) => cardDB.getCardById(id))
        .filter((c): c is KayouCard => Boolean(c));
    }

    const q = search.trim().toLowerCase();
    const filtered = base.filter((c) => {
      const qty = save.collection[c.id] ?? 0;
      if (activeBinder.kind !== 'custom') {
        if (ownershipFilter === 'owned' && qty <= 0) return false;
        if (ownershipFilter === 'missing' && qty > 0) return false;
      }
      if (activeBinder.kind !== 'set' && setFilter !== 'ALL' && c.setCode !== setFilter) return false;
      if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
      if (characterFilter !== 'ALL' && c.primaryCharacter !== characterFilter) return false;
      if (subtypeFilter !== 'ALL' && c.subtype !== subtypeFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.cardNumber.toLowerCase().includes(q) ||
          c.primaryCharacter.toLowerCase().includes(q) ||
          c.setCode.toLowerCase().includes(q) ||
          c.keywords.some((k) => k.toLowerCase().includes(q))
        );
      }
      return true;
    });

    if (activeBinder.kind === 'custom' && sortMode === 'number') {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      if (sortMode === 'rarity') {
        const diff =
          (RARITY_ORDER[b.rarity.replace(/^※/, '').toUpperCase()] ?? 20) -
          (RARITY_ORDER[a.rarity.replace(/^※/, '').toUpperCase()] ?? 20);
        if (diff !== 0) return diff;
      } else if (sortMode === 'name') {
        const diff = a.name.localeCompare(b.name);
        if (diff !== 0) return diff;
      } else if (sortMode === 'copies') {
        const diff = (save.collection[b.id] ?? 0) - (save.collection[a.id] ?? 0);
        if (diff !== 0) return diff;
      }
      const setCmp = a.setCode.localeCompare(b.setCode);
      if (setCmp !== 0) return setCmp;
      return a.cardNumber.localeCompare(b.cardNumber, undefined, { numeric: true });
    });
  }, [
    activeBinder,
    allCards,
    characterFilter,
    ownershipFilter,
    rareAllCards,
    rarityFilter,
    save.collection,
    search,
    setFilter,
    sortMode,
    subtypeFilter,
  ]);

  const cardsPerSpread = isDesktopSpread ? effectivePocketsPerPage * 2 : effectivePocketsPerPage;
  const totalSpreads = Math.max(1, Math.ceil(binderCards.length / cardsPerSpread));
  const safeSpread = spreadIndex < 0 ? -1 : Math.min(spreadIndex, totalSpreads - 1);
  const totalSinglePages = Math.max(1, Math.ceil(binderCards.length / effectivePocketsPerPage));

  useEffect(() => {
    setSpreadIndex((prev) => (prev < 0 ? -1 : Math.min(prev, Math.max(0, totalSpreads - 1))));
  }, [totalSpreads]);

  // Remember exact open page per binder section when switching binders
  useEffect(() => {
    if (safeSpread >= 0) {
      pageMemoryRef.current[activeBinder.id] = safeSpread;
    }
  }, [activeBinder.id, safeSpread]);

  const getSpreadPages = useCallback(
    (sIdx: number): SpreadPagesData => {
      const clamped = Math.max(0, Math.min(totalSpreads - 1, sIdx));
      const leftStart = clamped * cardsPerSpread;
      const leftCards: Array<KayouCard | null> = Array.from(
        { length: effectivePocketsPerPage },
        (_, idx) => binderCards[leftStart + idx] ?? null
      );
      const rightCards: Array<KayouCard | null> = isDesktopSpread
        ? Array.from(
            { length: effectivePocketsPerPage },
            (_, idx) => binderCards[leftStart + effectivePocketsPerPage + idx] ?? null
          )
        : [];
      return {
        leftCards,
        rightCards,
        leftPageNum: isDesktopSpread ? clamped * 2 + 1 : clamped + 1,
        rightPageNum: clamped * 2 + 2,
      };
    },
    [binderCards, cardsPerSpread, effectivePocketsPerPage, isDesktopSpread, totalSpreads]
  );

  // =========================================================================
  // REALISTIC 3D FLIP-BOOK ANIMATION ENGINE (Click, Keyboard, Scrubber & Drag)
  // =========================================================================
  const animateFlipProgress = useCallback(
    (
      session: FlipSession,
      targetProgress: 0 | 1,
      durationMs: number,
      onComplete: () => void
    ) => {
      cancelActiveAnimation();
      const startProgress = session.progress;
      const delta = targetProgress - startProgress;
      if (Math.abs(delta) < 0.002 || durationMs <= 0) {
        onComplete();
        return;
      }

      const startTime = performance.now();
      const step = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const eased = easePaperTurn(rawT);
        const nextProgress = startProgress + delta * eased;
        const updated: FlipSession = {
          ...session,
          progress: nextProgress,
          isDragging: false,
        };
        setFlipState(updated);

        if (rawT < 1) {
          rafRef.current = window.requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          onComplete();
        }
      };

      rafRef.current = window.requestAnimationFrame(step);
    },
    [cancelActiveAnimation, setFlipState]
  );

  const flipToSpread = useCallback(
    (rawTarget: number, forceInstant = false) => {
      const clampedTarget = Math.max(-1, Math.min(totalSpreads - 1, rawTarget));

      // If a flip is already mid-flight, commit it cleanly first so rapid turns chain effortlessly
      let baseSpread = safeSpread;
      if (flipSessionRef.current) {
        cancelActiveAnimation();
        baseSpread = flipSessionRef.current.toSpread;
        setSpreadIndex(baseSpread);
        setFlipState(null);
      }

      if (clampedTarget === baseSpread) return;

      const involvesCover = baseSpread === -1 || clampedTarget === -1;
      if (involvesCover) {
        soundEngine.playBinderOpen();
      } else {
        soundEngine.playPageTurn();
      }

      if (prefersReducedMotion || forceInstant || binderCards.length === 0) {
        setSpreadIndex(clampedTarget);
        setFlipState(null);
        return;
      }

      const direction: 'next' | 'prev' = clampedTarget > baseSpread ? 'next' : 'prev';
      const initial: FlipSession = {
        fromSpread: baseSpread,
        toSpread: clampedTarget,
        direction,
        progress: 0,
        isDragging: false,
      };
      setFlipState(initial);

      const duration = involvesCover ? 540 : 460;
      animateFlipProgress(initial, 1, duration, () => {
        setSpreadIndex(clampedTarget);
        setFlipState(null);
      });
    },
    [
      animateFlipProgress,
      binderCards.length,
      cancelActiveAnimation,
      prefersReducedMotion,
      safeSpread,
      setFlipState,
      totalSpreads,
    ]
  );

  const turnPage = useCallback(
    (direction: 'next' | 'prev') => {
      const currentBase = flipSessionRef.current ? flipSessionRef.current.toSpread : safeSpread;
      if (direction === 'next') {
        if (currentBase < totalSpreads - 1) {
          flipToSpread(currentBase + 1);
        }
      } else {
        if (currentBase > -1) {
          flipToSpread(currentBase - 1);
        }
      }
    },
    [flipToSpread, safeSpread, totalSpreads]
  );

  // Interactive Pointer Drag / Peel-to-Flip Handler (Desktop Mouse + Mobile Touch)
  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (binderCards.length === 0) return;
      if (flipSessionRef.current && !flipSessionRef.current.isDragging) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('input, select, textarea')) return;

      pointerDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocityX: 0,
        engaged: false,
        direction: null,
        fromSpread: safeSpread,
        toSpread: safeSpread,
      };
    },
    [binderCards.length, safeSpread]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const drag = pointerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const now = performance.now();
      const dt = Math.max(8, now - drag.lastTime);
      drag.velocityX = (e.clientX - drag.lastX) / dt;
      drag.lastX = e.clientX;
      drag.lastTime = now;

      if (!drag.engaged) {
        // Vertical gesture — let the browser scroll normally
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          pointerDragRef.current = null;
          return;
        }
        // Horizontal drag threshold reached — engage real-time 3D page peel!
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          const dir: 'next' | 'prev' = dx < 0 ? 'next' : 'prev';
          const candidateTarget =
            dir === 'next'
              ? Math.min(totalSpreads - 1, drag.fromSpread + 1)
              : Math.max(-1, drag.fromSpread - 1);

          if (candidateTarget === drag.fromSpread) {
            pointerDragRef.current = null;
            return;
          }

          drag.engaged = true;
          drag.direction = dir;
          drag.toSpread = candidateTarget;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Pointer capture optional on synthetic events
          }
        } else {
          return;
        }
      }

      if (!drag.engaged || !drag.direction) return;

      const stageWidth = stageRef.current?.clientWidth ?? 760;
      const travelDistance = Math.max(160, stageWidth * (isDesktopSpread ? 0.44 : 0.62));
      const signedDx = drag.direction === 'next' ? -dx : dx;
      const progress = Math.max(0, Math.min(0.98, signedDx / travelDistance));

      if (prefersReducedMotion) {
        // Keep minimal preview without rotation under reduced motion
        setFlipState({
          fromSpread: drag.fromSpread,
          toSpread: drag.toSpread,
          direction: drag.direction,
          progress: progress > 0.25 ? 0.5 : 0.05,
          isDragging: true,
        });
      } else {
        setFlipState({
          fromSpread: drag.fromSpread,
          toSpread: drag.toSpread,
          direction: drag.direction,
          progress,
          isDragging: true,
        });
      }
    },
    [isDesktopSpread, prefersReducedMotion, setFlipState, totalSpreads]
  );

  const finishPointerDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, cancelled = false) => {
      const drag = pointerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      pointerDragRef.current = null;

      if (!drag.engaged || !drag.direction) return;

      // Prevent the mouseup/touchend from accidentally clicking a card right after dragging
      suppressClickUntilRef.current = Date.now() + 280;

      const active = flipSessionRef.current;
      if (!active) return;

      const flickVelocity = drag.direction === 'next' ? -drag.velocityX : drag.velocityX;
      const shouldCommit = !cancelled && (active.progress > 0.22 || flickVelocity > 0.32);
      const involvesCover = active.fromSpread === -1 || active.toSpread === -1;

      if (prefersReducedMotion) {
        if (shouldCommit) {
          if (involvesCover) soundEngine.playBinderOpen();
          else soundEngine.playPageTurn();
          setSpreadIndex(active.toSpread);
        }
        setFlipState(null);
        return;
      }

      if (shouldCommit) {
        if (involvesCover) soundEngine.playBinderOpen();
        else soundEngine.playPageTurn();
        const remainingDuration = Math.max(
          160,
          Math.round((involvesCover ? 480 : 400) * (1 - active.progress))
        );
        animateFlipProgress(active, 1, remainingDuration, () => {
          setSpreadIndex(active.toSpread);
          setFlipState(null);
        });
      } else {
        const snapBackDuration = Math.max(130, Math.round(280 * active.progress));
        animateFlipProgress(active, 0, snapBackDuration, () => {
          setFlipState(null);
        });
      }
    },
    [animateFlipProgress, prefersReducedMotion, setFlipState]
  );

  // Keyboard navigation (ArrowLeft, ArrowRight, Home, End, Enter/Space on cover)
  useEffect(() => {
    if (viewMode !== 'book' || showNewBinderModal || showAddCardsModal || isInspectingCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        turnPage('next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        turnPage('prev');
      } else if (e.key === 'Home') {
        e.preventDefault();
        flipToSpread(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        flipToSpread(totalSpreads - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    flipToSpread,
    isInspectingCard,
    showAddCardsModal,
    showNewBinderModal,
    totalSpreads,
    turnPage,
    viewMode,
  ]);

  const handleSelectBinder = (binderId: string, openTo: 'cover' | 'pages' = 'pages') => {
    cancelActiveAnimation();
    setFlipState(null);
    const sameBinder = binderId === selectedBinderId && viewMode === 'book';
    setSelectedBinderId(binderId);
    setViewMode('book');

    if (openTo === 'cover') {
      if (sameBinder && safeSpread >= 0) {
        flipToSpread(-1);
      } else {
        soundEngine.playClick();
        setSpreadIndex(-1);
      }
      return;
    }

    const remembered = pageMemoryRef.current[binderId] ?? 0;
    if (sameBinder && safeSpread === -1) {
      flipToSpread(remembered);
    } else {
      soundEngine.playBinderOpen();
      setSpreadIndex(remembered);
    }
  };

  const ensureBookOpenOnFilterChange = useCallback(() => {
    cancelActiveAnimation();
    setFlipState(null);
    setSpreadIndex(0);
  }, [cancelActiveAnimation, setFlipState]);

  const handleResetFilters = () => {
    setSearch('');
    setSetFilter('ALL');
    setRarityFilter('ALL');
    setCharacterFilter('ALL');
    setSubtypeFilter('ALL');
    setSortMode('number');
    ensureBookOpenOnFilterChange();
  };

  const handleCreateCustomBinder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBinderName.trim();
    if (!trimmed) return;
    const created: CustomBinderRecord = {
      id: `custom-binder-${Date.now()}`,
      name: trimmed,
      accent: newBinderAccent,
      cardIds: [],
      createdAt: Date.now(),
    };
    updateCustomBinders((prev) => [created, ...prev]);
    setNewBinderName('');
    setShowNewBinderModal(false);
    setSelectedBinderId(created.id);
    setSpreadIndex(0);
    setViewMode('book');
    setShowAddCardsModal(true);
  };

  const handleDeleteCustomBinder = (binderId: string) => {
    updateCustomBinders((prev) => prev.filter((b) => b.id !== binderId));
    if (selectedBinderId === binderId) {
      setSelectedBinderId('binder-collected-all');
      setSpreadIndex(-1);
    }
  };

  const handleToggleCardInCustomBinder = (cardId: string) => {
    if (activeBinder.kind !== 'custom') return;
    updateCustomBinders((prev) =>
      prev.map((b) => {
        if (b.id !== activeBinder.id) return b;
        const exists = b.cardIds.includes(cardId);
        return {
          ...b,
          cardIds: exists ? b.cardIds.filter((id) => id !== cardId) : [...b.cardIds, cardId],
        };
      })
    );
  };

  const handleMoveCardInCustomBinder = (cardId: string, delta: -1 | 1) => {
    if (activeBinder.kind !== 'custom') return;
    updateCustomBinders((prev) =>
      prev.map((b) => {
        if (b.id !== activeBinder.id) return b;
        const idx = b.cardIds.indexOf(cardId);
        const target = idx + delta;
        if (idx < 0 || target < 0 || target >= b.cardIds.length) return b;
        const nextIds = [...b.cardIds];
        const [item] = nextIds.splice(idx, 1);
        nextIds.splice(target, 0, item);
        return { ...b, cardIds: nextIds };
      })
    );
  };

  const handleInspectWithDragGuard = useCallback(
    (card: KayouCard) => {
      if (Date.now() < suppressClickUntilRef.current) return;
      soundEngine.playCardSelect();
      onInspectCard(card, binderCards);
    },
    [binderCards, onInspectCard]
  );

  // Active binder completion stats
  const activeOwnedPct =
    activeBinder.totalCount > 0
      ? Math.min(100, Math.round((activeBinder.ownedCount / activeBinder.totalCount) * 100))
      : 0;
  const activeMissingCount = Math.max(0, activeBinder.totalCount - activeBinder.ownedCount);

  // Effective displayed spread for HUD indicators (switches midway through a flip for natural readout)
  const displaySpread = flipSession
    ? flipSession.progress >= 0.5
      ? flipSession.toSpread
      : flipSession.fromSpread
    : safeSpread;

  const isCoverCurrentlyClosed = displaySpread === -1;

  // Dynamic physical stacked page-edge thickness (in px, 2..14)
  const effectiveOpenSpread = Math.max(0, displaySpread);
  const leftStackWidth =
    isDesktopSpread && !isCoverCurrentlyClosed
      ? Math.min(
          14,
          Math.max(2, Math.round((effectiveOpenSpread / Math.max(1, totalSpreads - 1)) * 12) + 2)
        )
      : 0;
  const rightStackWidth =
    isDesktopSpread && !isCoverCurrentlyClosed
      ? Math.min(
          14,
          Math.max(
            2,
            Math.round(((totalSpreads - 1 - effectiveOpenSpread) / Math.max(1, totalSpreads - 1)) * 12) + 2
          )
        )
      : 0;

  const pickerPool = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return ownedCards
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.cardNumber.toLowerCase().includes(q) ||
          c.primaryCharacter.toLowerCase().includes(q) ||
          c.setCode.toLowerCase().includes(q)
        );
      })
      .slice(0, 80);
  }, [ownedCards, pickerSearch]);

  const handlePageJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageJumpInput, 10);
    if (Number.isNaN(parsed)) return;
    const targetSpread = isDesktopSpread ? Math.floor((parsed - 1) / 2) : parsed - 1;
    flipToSpread(Math.max(0, targetSpread));
    setPageJumpInput('');
  };

  // =========================================================================
  // RENDER HELPER: PHYSICAL COLLECTOR POCKET SHEET (Used statically & on 3D turning leaf)
  // =========================================================================
  const renderPocketSheet = (
    cards: Array<KayouCard | null>,
    pageNum: number,
    side: 'left' | 'right' | 'single',
    options?: { interactive?: boolean; hideCorners?: boolean; className?: string }
  ) => {
    const interactive = options?.interactive ?? true;
    const hideCorners = options?.hideCorners ?? false;
    const gridCols =
      effectivePocketsPerPage === 4
        ? 'grid-cols-2'
        : effectivePocketsPerPage === 6
          ? viewportTier === 'mobile'
            ? 'grid-cols-2'
            : 'grid-cols-3'
          : 'grid-cols-3';
    const slotBaseIdx = (pageNum - 1) * effectivePocketsPerPage;
    const sideClass =
      side === 'left'
        ? 'mlp-binder-page-left rounded-l-2xl'
        : side === 'right'
          ? 'mlp-binder-page-right rounded-r-2xl'
          : 'rounded-r-2xl rounded-l-md';
    const canFlipPrevHere = interactive && !hideCorners && (side === 'left' || side === 'single');
    const canFlipNextHere =
      interactive &&
      !hideCorners &&
      (side === 'right' || side === 'single') &&
      safeSpread < totalSpreads - 1;

    return (
      <div
        className={`mlp-binder-page ${sideClass} relative flex h-full w-full flex-col p-2 sm:p-2.5 lg:p-3 ${
          options?.className ?? ''
        }`}
      >
        {/* Subtle punched binder holes near the inner spine */}
        {side === 'left' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-10 right-1 z-10 flex flex-col justify-between"
          >
            {[0, 1, 2].map((h) => (
              <span key={h} className="mlp-binder-punch-hole h-2.5 w-2.5 rounded-full" />
            ))}
          </div>
        )}
        {(side === 'right' || side === 'single') && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-10 left-1 z-10 flex flex-col justify-between"
          >
            {[0, 1, 2].map((h) => (
              <span key={h} className="mlp-binder-punch-hole h-2.5 w-2.5 rounded-full" />
            ))}
          </div>
        )}

        {/* Archival sheet header */}
        <div
          className={`mb-1.5 flex items-center justify-between text-[11px] ${
            side === 'left' ? 'pr-3 pl-1' : 'pl-3 pr-1'
          }`}
        >
          <span className="font-display font-semibold tracking-wide text-amber-200/90">
            Page {pageNum}
          </span>
          <span className="font-mono-num text-[10px] text-violet-300/65">
            Slots {slotBaseIdx + 1}–{slotBaseIdx + effectivePocketsPerPage}
          </span>
        </div>

        {/* Heat-Welded Transparent Collector Pockets Grid */}
        <div
          className={`grid ${gridCols} gap-1.5 sm:gap-2 ${
            side === 'left' ? 'pr-2.5' : 'pl-2.5'
          }`}
        >
          {cards.map((card, slotIdx) => {
            const absoluteSlot = slotBaseIdx + slotIdx + 1;

            if (!card) {
              return (
                <div
                  key={`empty-${side}-${slotIdx}`}
                  className="mlp-binder-pocket mlp-binder-pocket-empty flex aspect-[5/7] flex-col items-center justify-center rounded-xl p-2 text-center"
                >
                  <HarmonyStarIcon className="h-5 w-5 text-violet-300/18" />
                  <span className="mt-1.5 font-mono-num text-[10px] text-violet-300/35">
                    #{absoluteSlot}
                  </span>
                </div>
              );
            }

            const ownedQty = save.collection[card.id] ?? 0;
            const isMissing = ownedQty <= 0;

            return (
              <div
                key={`${card.id}-${slotIdx}`}
                className={`mlp-binder-pocket group relative flex flex-col justify-center rounded-xl p-1 ${
                  isMissing ? 'mlp-binder-pocket-empty' : ''
                }`}
              >
                {isMissing ? (
                  (() => {
                    const previewArt = resolveDirectCardArtwork(card, customImages);
                    const previewLandscape = (previewArt?.orientation ?? card.artworkOrientation) === 'landscape';
                    return (
                      <button
                        type="button"
                        tabIndex={interactive ? 0 : -1}
                        onClick={interactive ? () => handleInspectWithDragGuard(card) : undefined}
                        className="relative flex aspect-[5/7] w-full flex-col items-center justify-between overflow-hidden rounded-[9px] border border-violet-300/20 bg-[#0a061b]/75 p-1.5 text-center transition hover:border-amber-300/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                        title={
                          interactive
                            ? `Uncollected card — click to inspect ${card.name} (${card.cardNumber})`
                            : undefined
                        }
                      >
                        {previewArt && (
                          <img
                            src={previewArt.url}
                            alt={`${card.name} (${card.cardNumber})`}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            onLoad={() => markImageUrlLoaded(previewArt.url)}
                            onError={(e) => {
                              markImageUrlFailed(previewArt.url, card.id, card.cardNumber);
                              e.currentTarget.style.display = 'none';
                            }}
                            className={`pointer-events-none absolute inset-0 h-full w-full select-none object-contain opacity-45 grayscale-[30%] transition duration-200 group-hover:opacity-75 group-hover:grayscale-0 ${
                              previewLandscape ? 'px-1' : ''
                            }`}
                          />
                        )}
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0a061b]/75 via-[#0a061b]/25 to-[#0a061b]/82" />

                        <div className="relative z-10 flex w-full items-center justify-between font-mono-num text-[9px] text-violet-200/90 drop-shadow">
                          <span className="truncate">{card.cardNumber}</span>
                          <span className="shrink-0 font-bold text-amber-300/90">{card.rarity}</span>
                        </div>

                        <div className="relative z-10 flex flex-col items-center px-0.5">
                          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-violet-200/35 bg-[#0a061b]/80 shadow">
                            <Lock className="h-3 w-3 text-violet-200/85" />
                          </div>
                          {!previewArt && (
                            <>
                              <span className="mt-1.5 line-clamp-2 font-display text-[10.5px] font-semibold leading-tight text-violet-100/80">
                                {card.name}
                              </span>
                              {card.primaryCharacter && card.primaryCharacter !== card.name && (
                                <span className="mt-0.5 line-clamp-1 text-[9px] text-violet-300/65">
                                  {card.primaryCharacter}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        <div className="relative z-10 w-full rounded bg-[#0a061b]/75 px-1 py-0.5 text-[8.5px] font-semibold tracking-wide text-violet-200/85">
                          Uncollected · {card.setCode}
                        </div>
                      </button>
                    );
                  })()
                ) : (
                  <div className="relative">
                    <BinderPocketCard
                      card={card}
                      ownedQty={ownedQty}
                      customImages={customImages}
                      showPlaceholderLabel={save.settings.showPlaceholdersLabel}
                      interactive={interactive}
                      onInspect={() => handleInspectWithDragGuard(card)}
                    />

                    {interactive && activeBinder.kind === 'custom' && (
                      <div className="absolute left-1 top-1 z-20 flex items-center gap-0.5 rounded-lg bg-[#0d0722]/92 p-0.5 opacity-0 shadow-lg transition group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveCardInCustomBinder(card.id, -1);
                          }}
                          title="Move Earlier"
                          aria-label={`Move ${card.name} earlier`}
                          className="flex h-7 w-7 items-center justify-center rounded text-violet-200 hover:bg-white/15 hover:text-white"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveCardInCustomBinder(card.id, 1);
                          }}
                          title="Move Later"
                          aria-label={`Move ${card.name} later`}
                          className="flex h-7 w-7 items-center justify-center rounded text-violet-200 hover:bg-white/15 hover:text-white"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleCardInCustomBinder(card.id);
                          }}
                          title="Remove from Custom Binder"
                          aria-label={`Remove ${card.name} from binder`}
                          className="flex h-7 w-7 items-center justify-center rounded text-rose-300 hover:bg-rose-500/25"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Clickable curled bottom corners to flip pages like a physical collector sheet */}
        {canFlipPrevHere && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (Date.now() < suppressClickUntilRef.current) return;
              turnPage('prev');
            }}
            aria-label={safeSpread === 0 ? 'Close binder cover' : 'Turn to previous page'}
            title={safeSpread === 0 ? 'Close Front Cover (Left Arrow)' : 'Previous Page (Left Arrow)'}
            className="mlp-binder-corner-prev cursor-pointer"
          />
        )}
        {canFlipNextHere && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (Date.now() < suppressClickUntilRef.current) return;
              turnPage('next');
            }}
            aria-label="Turn to next page"
            title="Next Page (Right Arrow)"
            className="mlp-binder-corner-next cursor-pointer"
          />
        )}
      </div>
    );
  };

  // =========================================================================
  // RENDER HELPER: SUPPLIED MLP BINDER ART FRONT COVER (Shelf + Live 3D Flip Cover)
  // =========================================================================
  const renderFlipBookCoverFace = (
    binder: BinderShelfItem,
    opts?: { showPeelHint?: boolean; fillHeight?: boolean }
  ) => {
    const accent = ACCENT_STYLES[binder.accent];
    const pct =
      binder.totalCount > 0
        ? Math.min(100, Math.round((binder.ownedCount / binder.totalCount) * 100))
        : 0;

    return (
      <div
        className={`relative overflow-hidden rounded-2xl border-2 bg-[#1c123f] shadow-[0_24px_54px_-12px_rgba(3,1,14,0.95)] ${
          accent.ring
        } ${opts?.fillHeight ? 'h-full w-full' : 'aspect-[4/5] w-full'}`}
      >
        {/* Gold Metallic Zipper Pull Tab */}
        <div
          aria-hidden="true"
          className="absolute right-0 top-10 z-20 h-8 w-2 rounded-l-sm bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 shadow"
        />

        {/* Authentic User-Supplied My Little Pony Zip Binder Artwork */}
        {!coverImgFailed ? (
          <img
            src={MLP_BINDER_COVER_ART}
            alt={`${binder.title} — My Little Pony Trading Card Binder Cover`}
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setCoverImgFailed(true)}
            className="h-full w-full select-none object-cover object-center"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#372074] via-[#21124c] to-[#130a2e] p-6 text-center">
            <BookOpen className="h-12 w-12 text-amber-300" />
            <div className="mt-3 font-display text-lg font-bold text-amber-100">{binder.title}</div>
          </div>
        )}

        {/* Color-coded spine glaze for non-violet binders while keeping real stitched texture */}
        {binder.accent !== 'violet' && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 z-10 w-3.5 bg-gradient-to-b opacity-65 mix-blend-color sm:w-4 ${accent.spine}`}
          />
        )}

        {/* Measured bottom scrim for crisp collector title & completion contrast */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%] bg-gradient-to-t from-[#0b051e]/96 via-[#140a32]/76 to-transparent"
        />

        <div className="absolute inset-x-0 bottom-0 z-20 p-3.5 sm:p-4">
          <div className={`text-[10.5px] font-semibold tracking-wide ${accent.badgeText}`}>
            {binder.subtitle}
          </div>
          <div className="mt-0.5 truncate font-display text-base font-bold text-amber-50 sm:text-lg">
            {binder.title}
          </div>
          <div className="mt-1.5 flex items-center justify-between font-mono-num text-[11px] text-violet-100/90">
            <span>
              {binder.kind === 'custom'
                ? `${binder.ownedCount} cards sleeved`
                : `${binder.ownedCount} / ${binder.totalCount} collected`}
            </span>
            {binder.kind !== 'custom' && <span className="font-bold text-amber-300">{pct}%</span>}
          </div>
          {binder.kind !== 'custom' && (
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0a051b]/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-300 via-fuchsia-300 to-sky-300 transition-[width] duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>

        {/* Interactive corner peel cue when resting closed */}
        {opts?.showPeelHint && <div aria-hidden="true" className="mlp-cover-peel-corner" />}
      </div>
    );
  };

  // Shelf card cover wrapper with realistic page-block side edge
  const renderShelfCoverCard = (binder: BinderShelfItem) => (
    <div className="relative flex w-full items-stretch">
      <div className="flex-1">{renderFlipBookCoverFace(binder)}</div>
      <div
        aria-hidden="true"
        className="mlp-closed-binder-pages my-2.5 w-2 shrink-0 rounded-r-md"
      />
    </div>
  );

  // =========================================================================
  // RENDER THE LIVE 3D FLIP-BOOK STAGE (Desktop 2-Page & Mobile Single-Page)
  // =========================================================================
  const renderDesktopFlipBook = () => {
    const activeFlip = flipSession;
    const p = activeFlip?.progress ?? 0;
    const arcIntensity = Math.sin(p * Math.PI); // 0 at flat, 1 at 90deg mid-turn

    const isIdleClosed = !activeFlip && safeSpread === -1;
    const isOpeningCover = activeFlip?.fromSpread === -1 && activeFlip.direction === 'next';
    const isClosingCover = activeFlip?.toSpread === -1 && activeFlip.direction === 'prev';

    // Physical horizontal glide: centered when closed (-25%), centered open spread (0%)
    let bookTranslateX = 0;
    if (isIdleClosed) {
      bookTranslateX = -25;
    } else if (isOpeningCover) {
      bookTranslateX = -25 * (1 - p);
    } else if (isClosingCover) {
      bookTranslateX = -25 * p;
    }

    // Determine which real card sheets sit underneath statically during static & flipping states
    const currentPages = getSpreadPages(Math.max(0, safeSpread));
    const fromPages = activeFlip ? getSpreadPages(Math.max(0, activeFlip.fromSpread)) : currentPages;
    const toPages = activeFlip ? getSpreadPages(Math.max(0, activeFlip.toSpread)) : currentPages;

    const staticLeftPages =
      activeFlip && activeFlip.direction === 'prev' ? toPages : fromPages;
    const staticRightPages =
      activeFlip && activeFlip.direction === 'next' ? toPages : fromPages;

    const showStaticLeft = !isIdleClosed && !isOpeningCover && !isClosingCover;
    const showSpine = !isIdleClosed;
    const spineOpacity = isOpeningCover ? 0.25 + 0.75 * p : isClosingCover ? 1 - 0.75 * p : 1;

    // Right page is visible whenever open OR mid-flip (revealed underneath lifting cover!)
    const showStaticRight = !isIdleClosed;

    return (
      <div className="mlp-binder-stage-perspective relative py-1">
        <div
          className="mlp-flipbook-book relative flex items-stretch"
          style={{
            transform: `translateX(${bookTranslateX}%)`,
          }}
        >
          {/* Fixed 14px Left Outer Rail (prevents any horizontal width shift during flips) */}
          <div className="flex w-3.5 shrink-0 items-stretch justify-end">
            <button
              type="button"
              disabled={safeSpread <= -1 || Boolean(activeFlip)}
              onClick={() => turnPage('prev')}
              title={safeSpread === 0 ? 'Close Front Cover' : 'Previous Spread'}
              aria-label={safeSpread === 0 ? 'Close front cover' : 'Previous spread'}
              className="mlp-binder-edge-left my-2 cursor-pointer rounded-l-md transition-[width,opacity] duration-200 disabled:cursor-default"
              style={{
                width: `${leftStackWidth}px`,
                opacity: showStaticLeft ? 1 : 0,
                pointerEvents: showStaticLeft ? 'auto' : 'none',
              }}
            />
          </div>

          {/* Core 2-Page Spread + Center 3-Ring Spine + Double-Sided 3D Turning Leaf */}
          <div className="relative flex-1" style={{ transformStyle: 'preserve-3d' }}>
            <div className="grid grid-cols-[minmax(0,1fr)_32px_minmax(0,1fr)] items-stretch gap-0">
              {/* LEFT STATIC COLLECTOR SHEET (hidden while cover is closed/opening/closing) */}
              <div
                className="relative"
                style={{
                  opacity: showStaticLeft ? 1 : 0,
                  pointerEvents: showStaticLeft && !activeFlip ? 'auto' : 'none',
                }}
              >
                {renderPocketSheet(staticLeftPages.leftCards, staticLeftPages.leftPageNum, 'left', {
                  interactive: showStaticLeft && !activeFlip,
                })}
                {/* Soft cast shadow when a leaf lands onto or lifts off the left side */}
                {activeFlip && showStaticLeft && (
                  <div
                    aria-hidden="true"
                    className="mlp-flip-cast-shadow rounded-l-2xl"
                    style={{
                      background:
                        'linear-gradient(270deg, rgba(4,1,16,0.58) 0%, rgba(4,1,16,0.18) 45%, transparent 100%)',
                      opacity:
                        activeFlip.direction === 'next'
                          ? Math.max(0, (p - 0.35) * 1.4) * (1 - (p - 0.5) * 0.7)
                          : (1 - p) * arcIntensity * 0.9,
                    }}
                  />
                )}
              </div>

              {/* BRUSHED METALLIC 3-RING SPINE MECHANISM */}
              <div
                className="mlp-binder-spine relative flex flex-col items-center justify-around py-10"
                style={{ opacity: showSpine ? spineOpacity : 0 }}
                aria-hidden="true"
              >
                <div className="mlp-binder-spine-plate absolute inset-y-4 left-1/2 w-2.5 -translate-x-1/2 rounded-full opacity-75" />
                {[0, 1, 2].map((ringIdx) => (
                  <div key={ringIdx} className="relative z-10 flex flex-col items-center gap-1.5">
                    <div className="mlp-binder-ring h-4 w-7 rounded-full" />
                    <div className="h-1.5 w-1.5 rounded-full bg-slate-950/85 ring-1 ring-white/25" />
                  </div>
                ))}
              </div>

              {/* RIGHT STATIC SLOT: Either Idle Closed Front Cover OR Open Right Collector Sheet */}
              <div className="relative">
                {isIdleClosed ? (
                  <div className="relative flex h-full w-full items-stretch">
                    {/* Invisible reference pocket sheet preserves exact open-book height so cover-open has zero layout shift */}
                    <div aria-hidden="true" className="invisible pointer-events-none w-full">
                      {renderPocketSheet(currentPages.rightCards, currentPages.rightPageNum, 'right', {
                        interactive: false,
                        hideCorners: true,
                      })}
                    </div>

                    {/* Interactive Supplied MLP Binder Front Cover (exact 1:1 width match with turning leaf) */}
                    <button
                      type="button"
                      onClick={() => {
                        if (Date.now() < suppressClickUntilRef.current) return;
                        flipToSpread(0);
                      }}
                      aria-label={`Open ${activeBinder.title} binder`}
                      title="Click or drag left to flip open binder"
                      className="group absolute inset-0 cursor-grab rounded-2xl text-left transition-transform duration-200 hover:-translate-y-0.5 active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      {renderFlipBookCoverFace(activeBinder, {
                        showPeelHint: true,
                        fillHeight: true,
                      })}
                    </button>
                  </div>
                ) : (
                  <div
                    className="relative h-full w-full"
                    style={{
                      opacity: showStaticRight ? 1 : 0,
                      pointerEvents: !activeFlip ? 'auto' : 'none',
                    }}
                  >
                    {renderPocketSheet(
                      staticRightPages.rightCards,
                      staticRightPages.rightPageNum,
                      'right',
                      { interactive: !activeFlip }
                    )}
                    {/* Cast shadow cast by lifting/landing leaf onto the right page */}
                    {activeFlip && (
                      <div
                        aria-hidden="true"
                        className="mlp-flip-cast-shadow rounded-r-2xl"
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(4,1,16,0.62) 0%, rgba(4,1,16,0.22) 48%, transparent 100%)',
                          opacity:
                            activeFlip.direction === 'next'
                              ? (1 - p) * Math.min(1, 0.35 + arcIntensity * 0.9)
                              : Math.max(0, (p - 0.3) * 1.25),
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ============================================================= */}
            {/* DOUBLE-SIDED 3D TURNING LEAF (Real Cards & Real Cover Art!)   */}
            {/* ============================================================= */}
            {activeFlip && (
              <div
                aria-hidden="true"
                className="mlp-flip-leaf"
                style={
                  activeFlip.direction === 'next'
                    ? {
                        left: '50%',
                        width: '50%',
                        transformOrigin: 'left center',
                        transform: `rotateY(${-180 * p}deg)`,
                      }
                    : {
                        left: '0%',
                        width: '50%',
                        transformOrigin: 'right center',
                        transform: `rotateY(${180 * p}deg)`,
                      }
                }
              >
                {/* FRONT FACE (0deg) — Outgoing Sheet or Opening MLP Front Cover */}
                <div
                  className="mlp-flip-face mlp-flip-face-front"
                  style={
                    activeFlip.direction === 'next'
                      ? { paddingLeft: '16px' }
                      : { paddingRight: '16px' }
                  }
                >
                  <div className="relative h-full w-full">
                    {isOpeningCover
                      ? renderFlipBookCoverFace(activeBinder, { fillHeight: true })
                      : activeFlip.direction === 'next'
                        ? renderPocketSheet(
                            fromPages.rightCards,
                            fromPages.rightPageNum,
                            'right',
                            { interactive: false, hideCorners: true }
                          )
                        : renderPocketSheet(
                            fromPages.leftCards,
                            fromPages.leftPageNum,
                            'left',
                            { interactive: false, hideCorners: true }
                          )}
                    <div
                      className="mlp-flip-sheen"
                      style={{ opacity: 0.15 + arcIntensity * 0.85 }}
                    />
                  </div>
                </div>

                {/* BACK FACE (180deg) — Incoming Opposite Sheet or Closing MLP Front Cover */}
                <div
                  className="mlp-flip-face mlp-flip-face-back"
                  style={
                    activeFlip.direction === 'next'
                      ? { paddingLeft: '16px' }
                      : { paddingRight: '16px' }
                  }
                >
                  <div className="relative h-full w-full">
                    {isClosingCover
                      ? renderFlipBookCoverFace(activeBinder, { fillHeight: true })
                      : activeFlip.direction === 'next'
                        ? renderPocketSheet(
                            toPages.leftCards,
                            toPages.leftPageNum,
                            'left',
                            { interactive: false, hideCorners: true }
                          )
                        : renderPocketSheet(
                            toPages.rightCards,
                            toPages.rightPageNum,
                            'right',
                            { interactive: false, hideCorners: true }
                          )}
                    <div
                      className="mlp-flip-sheen"
                      style={{ opacity: 0.15 + arcIntensity * 0.85 }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Fixed 14px Right Outer Rail (Closed Page-Block Edge / Open Right Stack Edge) */}
          <div className="flex w-3.5 shrink-0 items-stretch justify-start">
            {isIdleClosed ? (
              <div
                aria-hidden="true"
                className="mlp-closed-binder-pages my-2.5 w-3.5 rounded-r-md"
              />
            ) : (
              <button
                type="button"
                disabled={safeSpread >= totalSpreads - 1 || Boolean(activeFlip)}
                onClick={() => turnPage('next')}
                title="Next Spread"
                aria-label="Next spread"
                className="mlp-binder-edge-right my-2 cursor-pointer rounded-r-md transition-[width,opacity] duration-200 disabled:cursor-default"
                style={{
                  width: `${Math.max(2, rightStackWidth)}px`,
                  opacity: isOpeningCover ? 0.5 + 0.5 * p : isClosingCover ? 1 - 0.3 * p : 1,
                  pointerEvents: !activeFlip && safeSpread < totalSpreads - 1 ? 'auto' : 'none',
                }}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // RENDER MOBILE / TABLET SINGLE-PAGE 3D FLIP-BOOK (Hinged Left Spine)
  // =========================================================================
  const renderSinglePageFlipBook = () => {
    const activeFlip = flipSession;
    const p = activeFlip?.progress ?? 0;
    const arcIntensity = Math.sin(p * Math.PI);

    const isIdleClosed = !activeFlip && safeSpread === -1;
    const currentPages = getSpreadPages(Math.max(0, safeSpread));
    const fromPages = activeFlip ? getSpreadPages(Math.max(0, activeFlip.fromSpread)) : currentPages;
    const toPages = activeFlip ? getSpreadPages(Math.max(0, activeFlip.toSpread)) : currentPages;

    if (isIdleClosed) {
      return (
        <div className="mlp-binder-stage-perspective mx-auto flex max-w-[390px] items-stretch py-1">
          <button
            type="button"
            onClick={() => {
              if (Date.now() < suppressClickUntilRef.current) return;
              flipToSpread(0);
            }}
            aria-label={`Open ${activeBinder.title} binder`}
            className="group relative flex-1 cursor-pointer rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            {renderFlipBookCoverFace(activeBinder, { showPeelHint: true })}
          </button>
          <div
            aria-hidden="true"
            className="mlp-closed-binder-pages my-3 w-3 shrink-0 rounded-r-md"
          />
        </div>
      );
    }

    // Static underneath layer during single-page flip
    const staticPageData =
      activeFlip && activeFlip.direction === 'next' ? toPages : fromPages;

    // Turning leaf content & angle
    const leafShowsCover =
      (activeFlip?.direction === 'next' && activeFlip.fromSpread === -1) ||
      (activeFlip?.direction === 'prev' && activeFlip.toSpread === -1);

    const leafPageData =
      activeFlip?.direction === 'next' ? fromPages : toPages;

    const leafAngleDeg = activeFlip
      ? activeFlip.direction === 'next'
        ? -165 * p
        : -165 * (1 - p)
      : 0;

    const leafOpacity = activeFlip
      ? activeFlip.direction === 'next'
        ? p > 0.78
          ? Math.max(0, 1 - (p - 0.78) / 0.22)
          : 1
        : p < 0.2
          ? Math.max(0, p / 0.2)
          : 1
      : 1;

    return (
      <div className="mlp-binder-stage-perspective relative mx-auto max-w-[560px]">
        <div className="relative flex items-stretch">
          {/* Slim Left 3-Ring Spine Strip */}
          <div
            aria-hidden="true"
            className="mlp-mobile-spine-strip flex w-3.5 shrink-0 flex-col items-center justify-around rounded-l-xl py-10"
          >
            {[0, 1, 2].map((r) => (
              <span key={r} className="mlp-binder-ring h-3 w-4 -mr-1.5 rounded-full" />
            ))}
          </div>

          <div className="relative flex-1" style={{ transformStyle: 'preserve-3d' }}>
            {/* Underneath Static Collector Page */}
            <div className="relative">
              {renderPocketSheet(staticPageData.leftCards, staticPageData.leftPageNum, 'single', {
                interactive: !activeFlip,
              })}
              {activeFlip && (
                <div
                  aria-hidden="true"
                  className="mlp-flip-cast-shadow rounded-r-2xl"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(4,1,16,0.55) 0%, rgba(4,1,16,0.16) 55%, transparent 100%)',
                    opacity: activeFlip.direction === 'next' ? (1 - p) * 0.85 : p * 0.85,
                  }}
                />
              )}
            </div>

            {/* Single-Page 3D Turning Leaf (Hinged at Left Spine) */}
            {activeFlip && (
              <div
                aria-hidden="true"
                className="mlp-flip-leaf inset-x-0"
                style={{
                  transformOrigin: 'left center',
                  transform: `rotateY(${leafAngleDeg}deg)`,
                  opacity: leafOpacity,
                }}
              >
                <div className="mlp-flip-face mlp-flip-face-front">
                  <div className="relative h-full w-full">
                    {leafShowsCover
                      ? renderFlipBookCoverFace(activeBinder, { fillHeight: true })
                      : renderPocketSheet(
                          leafPageData.leftCards,
                          leafPageData.leftPageNum,
                          'single',
                          { interactive: false, hideCorners: true }
                        )}
                    <div
                      className="mlp-flip-sheen"
                      style={{ opacity: 0.15 + arcIntensity * 0.85 }}
                    />
                  </div>
                </div>
                <div className="mlp-flip-face mlp-flip-face-back">
                  <div className="mlp-inner-cover-liner flex h-full w-full flex-col items-center justify-center rounded-2xl p-6 text-center">
                    <HarmonyStarIcon className="h-10 w-10 text-amber-300/45" />
                    <div className="mt-2 font-display text-sm font-semibold text-amber-100/65">
                      {activeBinder.title}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const activeLeftPageNum = isDesktopSpread
    ? Math.max(0, displaySpread) * 2 + 1
    : Math.max(0, displaySpread) + 1;
  const activeRightPageNum = Math.max(0, displaySpread) * 2 + 2;

  return (
    <div className="mx-auto max-w-[1260px] space-y-2.5 sm:space-y-3">
      {/* =================================================================== */}
      {/* STREAMLINED COLLECTOR BINDER HEADER & PROGRESS STRIP                */}
      {/* =================================================================== */}
      <header className="equestria-panel-royal relative overflow-hidden rounded-2xl px-4 py-3 sm:px-5">
        <EquestriaCornerFiligree />
        <div className="relative z-10 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-violet-200/80">
              <span className="font-semibold text-amber-300">Collector’s Flip-Book</span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span className="font-mono-num">
                {ownedCards.length}/{allCards.length} unique (
                {Math.round((ownedCards.length / Math.max(1, allCards.length)) * 100)}%)
              </span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span className="font-mono-num">{totalCopiesOwned} copies</span>
            </div>
            <h1 className="mt-0.5 font-display text-lg font-bold text-amber-50 sm:text-xl">
              {viewMode === 'shelf' ? 'My Little Pony Binder Shelf' : activeBinder.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setShowProgressPanel((v) => !v);
              }}
              className={`flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition ${
                showProgressPanel
                  ? 'border-amber-300/75 bg-amber-400/18 text-amber-100'
                  : 'border-amber-300/25 bg-[#140c32]/85 text-violet-100 hover:border-amber-300/55 hover:text-amber-50'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 text-amber-300" />
              <span>Progress</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setViewMode(viewMode === 'shelf' ? 'book' : 'shelf');
              }}
              className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/35 bg-[#18103c]/90 px-3 text-xs font-semibold text-amber-100 transition hover:border-amber-300/70 hover:bg-amber-400/15"
            >
              <Layers className="h-3.5 w-3.5 text-amber-300" />
              <span>{viewMode === 'shelf' ? 'Return to Binder' : `Binders (${shelfBinders.length})`}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNewBinderModal(true)}
              className="equestria-gold-btn flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>New Binder</span>
            </button>

            {onOpenAlbumView && (
              <button
                type="button"
                onClick={onOpenAlbumView}
                className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-violet-300/25 bg-[#120b2c]/80 px-3 text-xs font-semibold text-violet-100 hover:border-amber-300/45 hover:text-amber-50"
              >
                <Library className="h-3.5 w-3.5 text-violet-300" />
                <span>Card List</span>
              </button>
            )}
          </div>
        </div>

        {/* Integrated Completion Progress Bar */}
        {viewMode !== 'shelf' && activeBinder.kind !== 'custom' && (
          <div className="relative z-10 mt-2.5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-num text-[11px] text-violet-200/85">
              <span className="font-bold text-amber-200">{activeOwnedPct}% complete</span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span>{activeBinder.ownedCount} owned</span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span>{activeMissingCount} missing</span>
            </div>
            <div className="h-1.5 min-w-[140px] flex-1 overflow-hidden rounded-full bg-[#0d0722]/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-300 via-fuchsia-300 to-sky-300 transition-[width] duration-300"
                style={{ width: `${activeOwnedPct}%` }}
              />
            </div>
          </div>
        )}
      </header>

      {/* =================================================================== */}
      {/* COLLAPSIBLE COLLECTOR PROGRESS & RARITY BREAKDOWN                   */}
      {/* =================================================================== */}
      {showProgressPanel && (
        <section className="equestria-panel space-y-4 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-amber-50">
                Collection Progress by Set &amp; Rarity
              </h2>
              <p className="text-xs text-violet-200/75">
                Select any set to open its collector binder, or select a rarity to filter your current pages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowProgressPanel(false)}
              aria-label="Close progress breakdown"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-violet-200 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {setProgressStats.map(({ set, owned, total, pct }) => {
              const isCurrentSet = activeBinder.setCode === set.setCode;
              return (
                <button
                  key={set.id}
                  type="button"
                  onClick={() => {
                    handleSelectBinder(`binder-set-${set.setCode}`, 'pages');
                    setShowProgressPanel(false);
                  }}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    isCurrentSet
                      ? 'border-amber-300 bg-amber-400/15'
                      : 'border-white/10 bg-[#120b2c]/75 hover:border-amber-300/45'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono-num text-xs font-bold text-amber-50">
                    <span>{set.setCode}</span>
                    <span className="text-amber-300">{pct}%</span>
                  </div>
                  <div className="mt-0.5 truncate text-[10.5px] text-violet-200/75">{set.name}</div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#090518]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-300 to-fuchsia-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1 font-mono-num text-[10px] text-violet-300/75">
                    {owned} / {total}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 text-xs font-semibold text-violet-200">Rarity Breakdown</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {rarityProgressStats.map(({ rarity, owned, total, pct }) => {
                const isSelected = rarityFilter === rarity;
                return (
                  <button
                    key={rarity}
                    type="button"
                    onClick={() => {
                      setRarityFilter(isSelected ? 'ALL' : rarity);
                      setViewMode('book');
                      ensureBookOpenOnFilterChange();
                      setShowProgressPanel(false);
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      isSelected
                        ? 'border-amber-300 bg-amber-400/18'
                        : 'border-white/10 bg-[#100926]/80 hover:border-amber-300/40'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono-num text-xs">
                      <span className="font-bold text-amber-100">{rarity}</span>
                      <span className="text-[11px] text-violet-200/80">
                        {owned}/{total}
                      </span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#090518]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-300 to-amber-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* BINDER SECTION SWITCHER RIBBON                                      */}
      {/* =================================================================== */}
      <nav
        aria-label="Binder sections"
        className="equestria-panel flex items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5"
      >
        {shelfBinders.map((b) => {
          const active = b.id === activeBinder.id && viewMode !== 'shelf';
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => handleSelectBinder(b.id, 'pages')}
              className={`flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition ${
                active
                  ? 'equestria-gold-btn'
                  : 'border border-amber-300/12 bg-[#140d30]/75 text-violet-100/85 hover:border-amber-300/45 hover:text-amber-50'
              }`}
            >
              <BookOpen className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#241242]' : 'text-amber-300'}`} />
              <span>{b.title}</span>
              <span
                className={`font-mono-num text-[11px] ${
                  active ? 'text-[#2b174f]' : 'text-violet-300/75'
                }`}
              >
                {b.kind === 'custom' ? b.ownedCount : `${b.ownedCount}/${b.totalCount}`}
              </span>
            </button>
          );
        })}
      </nav>

      {/* =================================================================== */}
      {/* VIEW A: BINDER SHELF                                                */}
      {/* =================================================================== */}
      {viewMode === 'shelf' && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {shelfBinders.map((binder) => (
              <div key={binder.id} className="group flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectBinder(binder.id, 'cover')}
                  className="mlp-binder-cover-card rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  {renderShelfCoverCard(binder)}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectBinder(binder.id, 'pages')}
                    className="equestria-gold-btn flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Open Binder</span>
                  </button>
                  {binder.kind === 'custom' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomBinder(binder.id)}
                      title="Delete custom binder"
                      aria-label={`Delete ${binder.title}`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/12 text-rose-200 hover:bg-rose-500/25"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* VIEW B: INTERACTIVE 3D FLIP-BOOK (Cover + Real Turning Card Pages)  */}
      {/* =================================================================== */}
      {viewMode === 'book' && (
        <div className="space-y-2.5">
          {/* Compact Single-Row Collector Toolbar */}
          <div className="equestria-panel space-y-2 rounded-2xl p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Left: Mini Cover Flip Toggle + Ownership Mode */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isCoverCurrentlyClosed) {
                      flipToSpread(pageMemoryRef.current[activeBinder.id] ?? 0);
                    } else {
                      flipToSpread(-1);
                    }
                  }}
                  title={isCoverCurrentlyClosed ? 'Flip binder open' : 'Flip front cover closed'}
                  aria-label={isCoverCurrentlyClosed ? 'Flip binder open' : 'Flip front cover closed'}
                  className="relative h-9 w-7 shrink-0 overflow-hidden rounded-md border border-amber-300/55 shadow-md transition hover:scale-105"
                >
                  <img
                    src={MLP_BINDER_COVER_ART}
                    alt="Binder cover"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>

                {activeBinder.kind !== 'custom' ? (
                  <div
                    className="equestria-inset flex items-center rounded-xl p-0.5"
                    role="group"
                    aria-label="Filter by ownership"
                  >
                    {(
                      [
                        { id: 'all', label: 'All Slots' },
                        { id: 'owned', label: 'Owned' },
                        { id: 'missing', label: 'Missing' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setOwnershipFilter(opt.id);
                          ensureBookOpenOnFilterChange();
                        }}
                        className={`min-h-[32px] whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition ${
                          ownershipFilter === opt.id
                            ? 'bg-amber-400/22 text-amber-100 shadow-xs'
                            : 'text-violet-300/80 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAddCardsModal(true)}
                    className="equestria-gold-btn flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add / Manage Cards</span>
                  </button>
                )}
              </div>

              {/* Middle: Quick Search */}
              <div className="relative min-w-[170px] max-w-sm flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-violet-300/70" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    ensureBookOpenOnFilterChange();
                  }}
                  placeholder="Search card name, pony, or #..."
                  className="min-h-[36px] w-full rounded-xl border border-amber-300/22 bg-[#100926]/90 pl-8 pr-8 text-xs text-amber-50 focus:border-amber-300 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      ensureBookOpenOnFilterChange();
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-violet-300 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Right: Pocket Grid Selector + Filters Toggle + Flip Cover Button */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="equestria-inset flex items-center rounded-xl p-0.5"
                  role="group"
                  aria-label="Pocket layout per page"
                >
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setUserChosenGrid(4);
                      if (safeSpread >= 0) setSpreadIndex(0);
                    }}
                    className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                      effectivePocketsPerPage === 4
                        ? 'bg-amber-400/22 text-amber-100'
                        : 'text-violet-300/75 hover:text-white'
                    }`}
                    title="4-Pocket Showcase Sheet (2×2)"
                  >
                    <Grid2X2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">4</span>
                  </button>
                  {!isDesktopSpread && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setUserChosenGrid(6);
                        if (safeSpread >= 0) setSpreadIndex(0);
                      }}
                      className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                        effectivePocketsPerPage === 6
                          ? 'bg-amber-400/22 text-amber-100'
                          : 'text-violet-300/75 hover:text-white'
                      }`}
                      title="6-Pocket Sheet"
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">6</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setUserChosenGrid(9);
                      if (safeSpread >= 0) setSpreadIndex(0);
                    }}
                    className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                      effectivePocketsPerPage === 9
                        ? 'bg-amber-400/22 text-amber-100'
                        : 'text-violet-300/75 hover:text-white'
                    }`}
                    title="9-Pocket Collector Sheet (3×3)"
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">9</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setShowFiltersPanel((v) => !v);
                  }}
                  className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition ${
                    showFiltersPanel || activeFilterCount > 0
                      ? 'border-amber-300/65 bg-amber-400/18 text-amber-100'
                      : 'border-amber-300/22 bg-[#120b2c]/85 text-violet-100 hover:border-amber-300/50'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
                  <span>Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="font-mono-num text-[11px] font-bold text-amber-300">
                      ({activeFilterCount})
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isCoverCurrentlyClosed) {
                      flipToSpread(pageMemoryRef.current[activeBinder.id] ?? 0);
                    } else {
                      flipToSpread(-1);
                    }
                  }}
                  className="hidden sm:flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/22 bg-[#120b2c]/85 px-3 text-xs font-semibold text-amber-100 hover:border-amber-300/55"
                >
                  <BookOpen className="h-3.5 w-3.5 text-amber-300" />
                  <span>{isCoverCurrentlyClosed ? 'Open Cover' : 'Close Cover'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Category Organization Drawer */}
            {showFiltersPanel && (
              <div className="grid gap-2 border-t border-white/10 pt-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {activeBinder.kind !== 'set' && (
                  <select
                    aria-label="Filter by card set"
                    value={setFilter}
                    onChange={(e) => {
                      setSetFilter(e.target.value);
                      ensureBookOpenOnFilterChange();
                    }}
                    className="min-h-[36px] rounded-xl border border-amber-300/22 bg-[#100926] px-3 text-xs text-amber-50"
                  >
                    <option value="ALL">All Sets</option>
                    {sets.map((s) => (
                      <option key={s.id} value={s.setCode}>
                        {s.setCode} · {s.name}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Filter by rarity"
                  value={rarityFilter}
                  onChange={(e) => {
                    setRarityFilter(e.target.value);
                    ensureBookOpenOnFilterChange();
                  }}
                  className="min-h-[36px] rounded-xl border border-amber-300/22 bg-[#100926] px-3 text-xs text-amber-50"
                >
                  <option value="ALL">All Rarities</option>
                  {rarities.map((r) => (
                    <option key={r} value={r}>
                      Rarity: {r}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by character"
                  value={characterFilter}
                  onChange={(e) => {
                    setCharacterFilter(e.target.value);
                    ensureBookOpenOnFilterChange();
                  }}
                  className="min-h-[36px] rounded-xl border border-amber-300/22 bg-[#100926] px-3 text-xs text-amber-50"
                >
                  <option value="ALL">All Characters</option>
                  {characters.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by card type"
                  value={subtypeFilter}
                  onChange={(e) => {
                    setSubtypeFilter(e.target.value as 'ALL' | CardSubtype);
                    ensureBookOpenOnFilterChange();
                  }}
                  className="min-h-[36px] rounded-xl border border-amber-300/22 bg-[#100926] px-3 text-xs text-amber-50"
                >
                  <option value="ALL">All Card Types</option>
                  {SUBTYPE_LABELS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Sort binder pages"
                    value={sortMode}
                    onChange={(e) => {
                      setSortMode(e.target.value as BinderSortMode);
                      ensureBookOpenOnFilterChange();
                    }}
                    className="min-h-[36px] flex-1 rounded-xl border border-amber-300/22 bg-[#100926] px-3 text-xs text-amber-50"
                  >
                    <option value="number">Sort: Set &amp; Number</option>
                    <option value="rarity">Sort: Highest Rarity</option>
                    <option value="name">Sort: Name (A–Z)</option>
                    <option value="copies">Sort: Most Copies</option>
                  </select>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      title="Reset filters"
                      aria-label="Reset filters"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-white/15 bg-white/5 text-violet-200 hover:bg-white/12 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {activeBinder.kind === 'custom' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomBinder(activeBinder.id)}
                    className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Binder</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* =============================================================== */}
          {/* PHYSICAL PADDED LEATHERETTE 3D FLIP-BOOK STAGE                  */}
          {/* =============================================================== */}
          <section
            ref={stageRef}
            className="mlp-binder-shell relative select-none rounded-[26px] p-2 sm:p-3 lg:p-4"
            style={{ touchAction: 'pan-y' }}
            aria-label={`${activeBinder.title} interactive flip-book`}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={(e) => finishPointerDrag(e, false)}
            onPointerCancel={(e) => finishPointerDrag(e, true)}
          >
            {/* Subtle Metallic Zipper Perimeter Trim */}
            <div
              aria-hidden="true"
              className="mlp-binder-zip-trim pointer-events-none absolute inset-x-6 top-0.5 h-[2px] opacity-70"
            />
            <div
              aria-hidden="true"
              className="mlp-binder-zip-trim pointer-events-none absolute inset-x-6 bottom-0.5 h-[2px] opacity-70"
            />

            {/* Stitched Leatherette Inner Liner */}
            <div className="mlp-binder-stitch relative rounded-[20px] p-1.5 sm:p-2.5">
              {/* Top Status Line */}
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-violet-200/80">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold text-amber-200">{activeBinder.title}</span>
                  <span aria-hidden="true" className="text-violet-400/50">·</span>
                  <span className="font-mono-num">
                    {binderCards.length} {binderCards.length === 1 ? 'card' : 'cards'}
                  </span>
                </div>
                <div className="flex items-center gap-x-2 font-mono-num text-[11px] text-violet-200/80">
                  <span className="hidden md:inline text-violet-300/65">
                    {isCoverCurrentlyClosed
                      ? 'Click or drag cover left to open'
                      : 'Drag pages, click corners, or use ← / →'}
                  </span>
                  <span className="hidden md:inline text-violet-400/40" aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-200/95">
                    {isCoverCurrentlyClosed
                      ? 'Front Cover'
                      : isDesktopSpread
                        ? `Pages ${activeLeftPageNum}–${Math.min(activeRightPageNum, Math.max(2, totalSinglePages))} of ${Math.max(2, totalSpreads * 2)}`
                        : `Page ${activeLeftPageNum} of ${totalSinglePages}`}
                  </span>
                </div>
              </div>

              {/* Viewport-Fitted Flip-Book Stage */}
              <div className="mlp-flipbook-frame">
                {binderCards.length === 0 ? (
                  <div className="mlp-binder-page flex min-h-[340px] flex-col items-center justify-center rounded-2xl p-8 text-center">
                    <Sparkles className="h-9 w-9 text-amber-300/80" />
                    <h3 className="mt-3 font-display text-xl font-bold text-amber-50">
                      {activeBinder.kind === 'custom'
                        ? 'This Custom Binder Has Empty Pages'
                        : 'No Cards Match Your Current View'}
                    </h3>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-violet-200/80">
                      {activeBinder.kind === 'custom'
                        ? 'Select “Add / Manage Cards” to sleeve your collected My Little Pony cards into these collector pages.'
                        : 'Clear your active filters, switch to “All Slots” to view uncollected binder pockets, or open Booster Packs to grow your collection.'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {activeBinder.kind === 'custom' ? (
                        <button
                          type="button"
                          onClick={() => setShowAddCardsModal(true)}
                          className="equestria-gold-btn flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Add Collected Cards</span>
                        </button>
                      ) : (
                        <>
                          {(search || activeFilterCount > 0) && (
                            <button
                              type="button"
                              onClick={handleResetFilters}
                              className="equestria-gold-btn min-h-[40px] rounded-xl px-4 text-xs font-bold"
                            >
                              Reset Filters
                            </button>
                          )}
                          {ownershipFilter !== 'all' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOwnershipFilter('all');
                                ensureBookOpenOnFilterChange();
                              }}
                              className="min-h-[40px] rounded-xl border border-amber-300/35 bg-white/5 px-4 text-xs font-semibold text-amber-100 hover:bg-white/10"
                            >
                              Show All Slots
                            </button>
                          )}
                          {onNavigateToPacks && (
                            <button
                              type="button"
                              onClick={onNavigateToPacks}
                              className="min-h-[40px] rounded-xl border border-rose-300/35 bg-rose-500/15 px-4 text-xs font-semibold text-rose-100 hover:bg-rose-500/25"
                            >
                              Open Booster Packs
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ) : isDesktopSpread ? (
                  renderDesktopFlipBook()
                ) : (
                  renderSinglePageFlipBook()
                )}
              </div>
            </div>

            {/* ============================================================= */}
            {/* TACTILE FLIP-BOOK NAVIGATION & QUICK JUMP BAR                 */}
            {/* ============================================================= */}
            {binderCards.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
                {/* Left Turn Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={displaySpread <= -1}
                    onClick={() => flipToSpread(-1)}
                    aria-label="Close to front cover"
                    title="Front Cover"
                    className="flex min-h-[42px] min-w-[40px] items-center justify-center rounded-xl border border-amber-300/25 bg-[#120b2c]/88 text-amber-100 transition hover:border-amber-300/60 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronsLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={displaySpread <= -1}
                    onClick={() => turnPage('prev')}
                    className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/35 bg-[#18103c]/92 px-3.5 text-xs font-bold text-amber-100 transition hover:border-amber-300/75 hover:bg-amber-400/15 disabled:cursor-not-allowed disabled:opacity-35 sm:px-4"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>{displaySpread === 0 ? 'Front Cover' : 'Previous'}</span>
                  </button>
                </div>

                {/* Center Spread Scrubber + Direct Page Jump */}
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <span className="font-mono-num text-xs font-semibold text-amber-200">
                    {isCoverCurrentlyClosed
                      ? 'Cover'
                      : isDesktopSpread
                        ? `Spread ${displaySpread + 1} / ${totalSpreads}`
                        : `Page ${displaySpread + 1} / ${totalSpreads}`}
                  </span>

                  <input
                    type="range"
                    aria-label="Flip through binder pages"
                    min={-1}
                    max={totalSpreads - 1}
                    value={displaySpread}
                    onChange={(e) => flipToSpread(Number(e.target.value))}
                    className="w-24 accent-amber-400 sm:w-44"
                  />

                  {totalSpreads > 2 && (
                    <form onSubmit={handlePageJumpSubmit} className="hidden sm:flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={isDesktopSpread ? totalSpreads * 2 : totalSinglePages}
                        value={pageJumpInput}
                        onChange={(e) => setPageJumpInput(e.target.value)}
                        placeholder="Go to pg"
                        aria-label="Jump to page number"
                        className="h-9 w-20 rounded-lg border border-amber-300/25 bg-[#100926] px-2 font-mono-num text-xs text-amber-50 focus:border-amber-300 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-9 rounded-lg border border-amber-300/30 bg-white/5 px-2.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/15"
                      >
                        Go
                      </button>
                    </form>
                  )}
                </div>

                {/* Right Turn Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={displaySpread >= totalSpreads - 1}
                    onClick={() => turnPage('next')}
                    className="equestria-gold-btn flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-35 sm:px-4"
                  >
                    <span>{isCoverCurrentlyClosed ? 'Open Binder' : 'Next Page'}</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={displaySpread >= totalSpreads - 1}
                    onClick={() => flipToSpread(totalSpreads - 1)}
                    aria-label="Last page"
                    title="Last page (End)"
                    className="flex min-h-[42px] min-w-[40px] items-center justify-center rounded-xl border border-amber-300/25 bg-[#120b2c]/88 text-amber-100 transition hover:border-amber-300/60 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronsRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 1: CREATE NEW CUSTOM BINDER                                   */}
      {/* =================================================================== */}
      {showNewBinderModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowNewBinderModal(false)}
        >
          <div
            className="equestria-panel-royal animate-modal-pop relative w-full max-w-md rounded-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-amber-50">Create Personal Binder</h3>
              <button
                type="button"
                onClick={() => setShowNewBinderModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-violet-200 hover:bg-white/10"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-violet-200/80">
              Create a custom collector binder to arrange your favorite owned cards in your own page order.
            </p>
            <form onSubmit={handleCreateCustomBinder} className="mt-4 space-y-4">
              <div>
                <label htmlFor="new-binder-name" className="block text-xs font-semibold text-amber-200">
                  Binder Name
                </label>
                <input
                  id="new-binder-name"
                  type="text"
                  maxLength={36}
                  required
                  value={newBinderName}
                  onChange={(e) => setNewBinderName(e.target.value)}
                  placeholder="e.g. Twilight Favorites, Holo Showcase..."
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-amber-300/30 bg-[#120b2c] px-3 text-sm text-amber-50 focus:border-amber-300 focus:outline-none"
                />
              </div>

              <div>
                <div className="text-xs font-semibold text-amber-200">Spine &amp; Trim Color</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(['violet', 'fuchsia', 'sky', 'amber', 'rose', 'emerald'] as const).map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewBinderAccent(color)}
                      className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold capitalize transition ${
                        newBinderAccent === color
                          ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                          : 'border-white/15 bg-[#120b2c]/70 text-violet-200 hover:bg-white/10'
                      }`}
                    >
                      {newBinderAccent === color && <Check className="h-3.5 w-3.5 text-amber-300" />}
                      <span>{color}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewBinderModal(false)}
                  className="min-h-[40px] rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-violet-100 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="equestria-gold-btn min-h-[40px] rounded-xl px-5 text-xs font-bold"
                >
                  Create &amp; Add Cards
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: ADD / REMOVE COLLECTED CARDS IN CUSTOM BINDER              */}
      {/* =================================================================== */}
      {showAddCardsModal && activeBinder.kind === 'custom' && activeBinder.customRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setShowAddCardsModal(false)}
        >
          <div
            className="equestria-panel-royal animate-modal-pop flex max-h-[86dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl p-4 sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/20 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-amber-50">
                  Manage Cards in “{activeBinder.title}”
                </h3>
                <p className="text-xs text-violet-200/80">
                  Tap any collected card to sleeve or unsleeve it ({activeBinder.customRecord.cardIds.length} currently in binder).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddCardsModal(false)}
                className="equestria-gold-btn min-h-[38px] rounded-xl px-4 text-xs font-bold"
              >
                Done
              </button>
            </div>

            <div className="relative my-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-300/70" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search your collected cards by name, character, or set..."
                className="min-h-[42px] w-full rounded-xl border border-amber-300/25 bg-[#120b2c] pl-9 pr-3 text-xs text-amber-50 focus:border-amber-300 focus:outline-none"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {pickerPool.length === 0 ? (
                <div className="py-12 text-center text-xs text-violet-200/75">
                  No collected cards matched your search.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                  {pickerPool.map((card) => {
                    const included = activeBinder.customRecord?.cardIds.includes(card.id) ?? false;
                    return (
                      <div
                        key={card.id}
                        className={`relative rounded-xl border p-1.5 transition ${
                          included
                            ? 'border-emerald-400/75 bg-emerald-500/15'
                            : 'border-white/10 bg-[#120b2c]/70 hover:border-amber-300/45'
                        }`}
                      >
                        <KayouCardView
                          card={card}
                          customImages={customImages}
                          ownedCount={save.collection[card.id] ?? 0}
                          compact
                          showPlaceholderLabel={save.settings.showPlaceholdersLabel}
                          onClick={() => handleToggleCardInCustomBinder(card.id)}
                        />
                        <button
                          type="button"
                          onClick={() => handleToggleCardInCustomBinder(card.id)}
                          className={`mt-1.5 flex min-h-[34px] w-full items-center justify-center gap-1 rounded-lg text-[11px] font-bold transition ${
                            included
                              ? 'bg-emerald-400 text-[#140d2b] hover:bg-emerald-300'
                              : 'border border-amber-300/30 bg-white/5 text-amber-100 hover:bg-amber-400/15'
                          }`}
                        >
                          {included ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>In Binder</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3 w-3" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
