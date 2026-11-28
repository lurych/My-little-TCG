import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Crown,
  Edit2,
  Eye,
  FolderHeart,
  Lock,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { CosmeticThumbnailSvg } from '../components/cosmetics/CosmeticVectorLayers';
import { PonyAvatarSvg } from '../components/PonyAvatarSvg';
import { STARTER_DECK_SPECS } from '../data/cards/starterDecks';
import {
  COSMETIC_CATALOG,
  COSMETIC_COLLECTIONS,
  getCollectionItems,
  getCollectionProgress,
  getCollectionSpec,
  getCosmeticById,
  getCosmeticsBySlot,
  getSkinSpec,
  isCosmeticUnlockedInList,
  isCosmeticVisibleToPlayer,
  RARITY_ORDER,
  SKIN_CATALOG,
} from '../data/cosmetics/cosmeticCatalog';
import { subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';
import type { CosmeticCollectionId, CosmeticItemSpec, PonySkinSpec } from '../data/cosmetics/cosmeticTypes';
import {
  AccessoryId,
  CapeId,
  CosmeticSlot,
  CutieMarkId,
  ManeCosmeticId,
  ManeStyle,
  NeckwearId,
  OrnamentId,
  OutfitId,
  PonyAvatar,
  PonySkinId,
  PonyType,
  SavedOutfit,
  TailCosmeticId,
  TailStyle,
} from '../types/rpg';

interface CharacterCreatorScreenProps {
  initialAvatar: PonyAvatar;
  isFirstRun: boolean;
  unlockedCosmetics: string[];
  bits?: number;
  savedOutfits?: SavedOutfit[];
  activeSavedOutfitId?: string | null;
  initialTab?: 'appearance' | 'wardrobe' | 'outfits';
  onPurchaseCosmetic?: (cosmeticId: string) => Promise<boolean> | boolean | void;
  onSaveOutfitPreset?: (name: string, currentAvatar: PonyAvatar) => void;
  onRenameOutfitPreset?: (outfitId: string, nextName: string) => void;
  onDeleteOutfitPreset?: (outfitId: string) => void;
  onApplyOutfitPreset?: (preset: SavedOutfit) => void;
  onComplete: (avatar: PonyAvatar, chosenStarterId?: string) => void;
  onCancel?: () => void;
}

export interface ColorSwatch {
  hex: string;
  label: string;
}

export const COAT_PRESETS: ColorSwatch[] = [
  { hex: '#ddd6fe', label: 'Lavender Mist' },
  { hex: '#fef08a', label: 'Buttercream Gold' },
  { hex: '#fbcfe8', label: 'Rose Petal' },
  { hex: '#bae6fd', label: 'Sky Cerulean' },
  { hex: '#fed7aa', label: 'Peach Apricot' },
  { hex: '#bbf7d0', label: 'Mint Sage' },
  { hex: '#f8fafc', label: 'Pearl Ivory' },
  { hex: '#94a3b8', label: 'Silver Slate' },
];

export const MANE_PRESETS: ColorSwatch[] = [
  { hex: '#4f46e5', label: 'Royal Indigo' },
  { hex: '#ec4899', label: 'Raspberry Pink' },
  { hex: '#0284c7', label: 'Azure Sky' },
  { hex: '#f59e0b', label: 'Sunburst Amber' },
  { hex: '#10b981', label: 'Emerald Jade' },
  { hex: '#dc2626', label: 'Crimson Flame' },
  { hex: '#9333ea', label: 'Amethyst Plum' },
  { hex: '#1e293b', label: 'Midnight Obsidian' },
];

export const HIGHLIGHT_PRESETS: ColorSwatch[] = [
  { hex: '#f472b6', label: 'Magenta Spark' },
  { hex: '#22d3ee', label: 'Electric Cyan' },
  { hex: '#facc15', label: 'Lemon Gold' },
  { hex: '#34d399', label: 'Mint Glow' },
  { hex: '#fb7185', label: 'Coral Sunset' },
  { hex: '#a78bfa', label: 'Violet Prism' },
  { hex: '#e2e8f0', label: 'Silver Frost' },
  { hex: '#fb923c', label: 'Tangerine Flame' },
];

export const EYE_PRESETS: ColorSwatch[] = [
  { hex: '#0ea5e9', label: 'Cerulean Blue' },
  { hex: '#8b5cf6', label: 'Amethyst Violet' },
  { hex: '#10b981', label: 'Forest Emerald' },
  { hex: '#e11d48', label: 'Ruby Rose' },
  { hex: '#d97706', label: 'Topaz Gold' },
  { hex: '#14b8a6', label: 'Teal Mint' },
  { hex: '#2563eb', label: 'Cobalt Navy' },
  { hex: '#a21caf', label: 'Plum Berry' },
];

export const PONY_TYPES: PonyType[] = ['Earth Pony', 'Pegasus', 'Unicorn', 'Alicorn'];
export const MANE_STYLES: Array<{ id: ManeStyle; label: string }> = [
  { id: 'classic', label: 'Classic Trim' },
  { id: 'flowing', label: 'Flowing Cascade' },
  { id: 'spiky', label: 'Spiky Dash' },
  { id: 'curled', label: 'Curled Coiffure' },
  { id: 'braided', label: 'Woven Braid' },
  { id: 'royal', label: 'Royal Crest' },
];
export const TAIL_STYLES: Array<{ id: TailStyle; label: string }> = [
  { id: 'classic', label: 'Classic Sweep' },
  { id: 'fluffy', label: 'Fluffy Cloud' },
  { id: 'lightning', label: 'Lightning Bolt' },
  { id: 'curled', label: 'Spiral Ringlets' },
  { id: 'ribbon', label: 'Ribbon Streamer' },
];
export const CUTIE_MARKS: Array<{ id: CutieMarkId; label: string }> = [
  { id: 'harmony_star', label: 'Harmony Star' },
  { id: 'sunburst', label: 'Solar Sunburst' },
  { id: 'quill_scroll', label: 'Quill & Scroll' },
  { id: 'apple_crest', label: 'Orchard Apple' },
  { id: 'lightning_cloud', label: 'Storm Bolt' },
  { id: 'crystal_gem', label: 'Crystal Diamond' },
  { id: 'butterfly_heart', label: 'Meadow Butterfly' },
  { id: 'moon_crescent', label: 'Lunar Crescent' },
];
const PERSONALITIES: PonyAvatar['personality'][] = [
  'Curious Scholar',
  'Bold Adventurer',
  'Warm Caregiver',
  'Joyful Spark',
  'Clever Strategist',
];

const SLOT_LABELS: Record<CosmeticSlot, string> = {
  outfit: 'Dresses & Outfits',
  accessory: 'Hats & Tiaras',
  mane: 'Manes',
  tail: 'Tails',
  cape: 'Capes & Shawls',
  neckwear: 'Scarves & Jewelry',
  ornament: 'Wing & Hoof Ornaments',
  skin: 'Coat Skins',
};

const RARITY_COLOR_CLASS: Record<string, string> = {
  Standard: 'text-slate-400',
  Common: 'text-slate-300',
  Uncommon: 'text-emerald-300',
  Rare: 'text-sky-300',
  Epic: 'text-purple-300',
  Legendary: 'text-amber-300',
};

export const CharacterCreatorScreen: React.FC<CharacterCreatorScreenProps> = ({
  initialAvatar,
  isFirstRun,
  unlockedCosmetics,
  bits = 0,
  savedOutfits = [],
  activeSavedOutfitId = null,
  initialTab,
  onPurchaseCosmetic,
  onSaveOutfitPreset,
  onRenameOutfitPreset,
  onDeleteOutfitPreset,
  onApplyOutfitPreset,
  onComplete,
  onCancel,
}) => {
  const [studioTab, setStudioTab] = useState<'appearance' | 'wardrobe' | 'outfits'>(
    initialTab ?? (isFirstRun ? 'appearance' : 'wardrobe')
  );
  const [avatar, setAvatar] = useState<PonyAvatar>({
    ...initialAvatar,
    cape: initialAvatar.cape ?? 'none',
    neckwear: initialAvatar.neckwear ?? 'none',
    ornament: initialAvatar.ornament ?? 'none',
    mane: initialAvatar.mane ?? 'none',
    tail: initialAvatar.tail ?? 'none',
    skin: initialAvatar.skin ?? 'classic',
  });
  const [previewSlots, setPreviewSlots] = useState<Partial<Record<CosmeticSlot, string>>>({});
  const [starterId, setStarterId] = useState('starter-twilight');
  const [error, setError] = useState('');

  // Wardrobe filters
  const [slotFilter, setSlotFilter] = useState<CosmeticSlot | 'all'>('outfit');
  const [collectionFilter, setCollectionFilter] = useState<CosmeticCollectionId | 'all'>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'unlocked' | 'boutique' | 'locked'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [purchasingId, setPurchasingId] = useState<string | null>(null);

  // Saved Outfit form state
  const [newOutfitName, setNewOutfitName] = useState('');
  const [renamingOutfitId, setRenamingOutfitId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const isCosmeticUnlocked = (id: string) => isCosmeticUnlockedInList(unlockedCosmetics, id);

  // Effective preview pony merges saved equipped avatar + any temporary locked-item previews
  const previewAvatar: PonyAvatar = useMemo(
    () => ({
      ...avatar,
      accessory: ((previewSlots.accessory ?? avatar.accessory) as AccessoryId) || 'none',
      outfit: ((previewSlots.outfit ?? avatar.outfit) as OutfitId) || 'none',
      cape: ((previewSlots.cape ?? avatar.cape) as CapeId) || 'none',
      neckwear: ((previewSlots.neckwear ?? avatar.neckwear) as NeckwearId) || 'none',
      ornament: ((previewSlots.ornament ?? avatar.ornament) as OrnamentId) || 'none',
      mane: ((previewSlots.mane ?? avatar.mane) as ManeCosmeticId) || 'none',
      tail: ((previewSlots.tail ?? avatar.tail) as TailCosmeticId) || 'none',
      skin: ((previewSlots.skin ?? avatar.skin) as PonySkinId) || 'classic',
    }),
    [avatar, previewSlots]
  );

  const hasPreviewOverrides = Object.keys(previewSlots).length > 0;
  const previewLockedItems = useMemo(() => {
    return (Object.entries(previewSlots) as Array<[CosmeticSlot, string]>)
      .map(([slot, id]) => {
        if (!id || isCosmeticUnlocked(id)) return null;
        if (slot === 'skin') {
          const s = getSkinSpec(id);
          return s ? { slot, id, label: s.label, hint: s.unlockHint, bitsCost: s.unlockRule.bitsCost } : null;
        }
        const item = getCosmeticById(id);
        return item ? { slot, id, label: item.label, hint: item.unlockHint, bitsCost: item.unlockRule.bitsCost } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [previewSlots, unlockedCosmetics]);

  const [cmsTick, setCmsTick] = useState(0);
  useEffect(() => subscribeCmsRuntime(() => setCmsTick((t) => t + 1)), []);

  const totalCollectibles = useMemo(
    () =>
      COSMETIC_CATALOG.filter(
        (c) => c.id !== 'none' && isCosmeticVisibleToPlayer(c, unlockedCosmetics, avatar[c.slot])
      ).length +
      SKIN_CATALOG.filter(
        (s) => s.id !== 'classic' && isCosmeticVisibleToPlayer(s, unlockedCosmetics, avatar.skin)
      ).length,
    [unlockedCosmetics, avatar, cmsTick]
  );
  const totalUnlockedCount = useMemo(
    () =>
      COSMETIC_CATALOG.filter(
        (c) =>
          c.id !== 'none' &&
          isCosmeticVisibleToPlayer(c, unlockedCosmetics, avatar[c.slot]) &&
          isCosmeticUnlocked(c.id)
      ).length +
      SKIN_CATALOG.filter(
        (s) =>
          s.id !== 'classic' &&
          isCosmeticVisibleToPlayer(s, unlockedCosmetics, avatar.skin) &&
          isCosmeticUnlocked(s.id)
      ).length,
    [unlockedCosmetics, avatar, cmsTick]
  );

  const handleEquipOrPreview = (slot: CosmeticSlot, id: string) => {
    const unlocked = isCosmeticUnlocked(id);
    if (!unlocked) {
      setPreviewSlots((prev) => (prev[slot] === id ? (() => {
        const copy = { ...prev };
        delete copy[slot];
        return copy;
      })() : { ...prev, [slot]: id }));
      return;
    }

    // Clear preview override for this slot and equip (or toggle off back to none/classic)
    setPreviewSlots((prev) => {
      if (!(slot in prev)) return prev;
      const copy = { ...prev };
      delete copy[slot];
      return copy;
    });

    const resetId = slot === 'skin' ? 'classic' : 'none';
    const currentId = (avatar[slot] ?? resetId) as string;
    const nextId = currentId === id && id !== resetId ? resetId : id;
    setAvatar((prev) => ({ ...prev, [slot]: nextId }));
  };

  const handleClearSlot = (slot: CosmeticSlot) => {
    setPreviewSlots((prev) => {
      if (!(slot in prev)) return prev;
      const copy = { ...prev };
      delete copy[slot];
      return copy;
    });
    const resetId = slot === 'skin' ? 'classic' : 'none';
    setAvatar((prev) => ({ ...prev, [slot]: resetId }));
  };

  const handleClearAllCosmetics = () => {
    setPreviewSlots({});
    setAvatar((prev) => ({
      ...prev,
      accessory: 'none',
      outfit: 'none',
      cape: 'none',
      neckwear: 'none',
      ornament: 'none',
      mane: 'none',
      tail: 'none',
      skin: 'classic',
    }));
  };

  const handlePurchaseAndEquip = async (slot: CosmeticSlot, id: string) => {
    if (!onPurchaseCosmetic || purchasingId) return;
    setPurchasingId(id);
    try {
      const result = await onPurchaseCosmetic(id);
      if (result !== false) {
        setPreviewSlots((prev) => {
          const copy = { ...prev };
          delete copy[slot];
          return copy;
        });
        setAvatar((prev) => ({ ...prev, [slot]: id }));
      }
    } finally {
      setPurchasingId(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!avatar.name.trim()) {
      setError('Please enter a name for your pony.');
      setStudioTab('appearance');
      return;
    }
    // Always commit strictly unlocked equipped items (previewSlots never get saved if locked)
    const sanitized: PonyAvatar = {
      ...avatar,
      name: avatar.name.trim(),
      accessory: (isCosmeticUnlocked(avatar.accessory) ? avatar.accessory : 'none') as AccessoryId,
      outfit: (isCosmeticUnlocked(avatar.outfit) ? avatar.outfit : 'none') as OutfitId,
      cape: (isCosmeticUnlocked(avatar.cape ?? 'none') ? avatar.cape ?? 'none' : 'none') as CapeId,
      neckwear: (isCosmeticUnlocked(avatar.neckwear ?? 'none') ? avatar.neckwear ?? 'none' : 'none') as NeckwearId,
      ornament: (isCosmeticUnlocked(avatar.ornament ?? 'none') ? avatar.ornament ?? 'none' : 'none') as OrnamentId,
      mane: (isCosmeticUnlocked(avatar.mane ?? 'none') ? avatar.mane ?? 'none' : 'none') as ManeCosmeticId,
      tail: (isCosmeticUnlocked(avatar.tail ?? 'none') ? avatar.tail ?? 'none' : 'none') as TailCosmeticId,
      skin: (isCosmeticUnlocked(avatar.skin ?? 'classic') ? avatar.skin ?? 'classic' : 'classic') as PonySkinId,
    };
    onComplete(sanitized, isFirstRun ? starterId : undefined);
  };

  const randomizePony = () => {
    const unlockedAcc = getCosmeticsBySlot('accessory').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedOut = getCosmeticsBySlot('outfit').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedCapes = getCosmeticsBySlot('cape').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedNeck = getCosmeticsBySlot('neckwear').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedOrn = getCosmeticsBySlot('ornament').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedManes = getCosmeticsBySlot('mane').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedTails = getCosmeticsBySlot('tail').filter((c) => isCosmeticUnlocked(c.id));
    const unlockedSkins = SKIN_CATALOG.filter((s) => isCosmeticUnlocked(s.id));
    setPreviewSlots({});
    setAvatar((prev) => ({
      ...prev,
      ponyType: PONY_TYPES[Math.floor(Math.random() * PONY_TYPES.length)],
      coatColor: COAT_PRESETS[Math.floor(Math.random() * COAT_PRESETS.length)].hex,
      maneColor: MANE_PRESETS[Math.floor(Math.random() * MANE_PRESETS.length)].hex,
      maneAccentColor: HIGHLIGHT_PRESETS[Math.floor(Math.random() * HIGHLIGHT_PRESETS.length)].hex,
      eyeColor: EYE_PRESETS[Math.floor(Math.random() * EYE_PRESETS.length)].hex,
      maneStyle: MANE_STYLES[Math.floor(Math.random() * MANE_STYLES.length)].id,
      tailStyle: TAIL_STYLES[Math.floor(Math.random() * TAIL_STYLES.length)].id,
      cutieMark: CUTIE_MARKS[Math.floor(Math.random() * CUTIE_MARKS.length)].id,
      accessory: (unlockedAcc[Math.floor(Math.random() * unlockedAcc.length)]?.id ?? 'none') as AccessoryId,
      outfit: (unlockedOut[Math.floor(Math.random() * unlockedOut.length)]?.id ?? 'none') as OutfitId,
      cape: (unlockedCapes[Math.floor(Math.random() * unlockedCapes.length)]?.id ?? 'none') as CapeId,
      neckwear: (unlockedNeck[Math.floor(Math.random() * unlockedNeck.length)]?.id ?? 'none') as NeckwearId,
      ornament: (unlockedOrn[Math.floor(Math.random() * unlockedOrn.length)]?.id ?? 'none') as OrnamentId,
      mane: (unlockedManes[Math.floor(Math.random() * unlockedManes.length)]?.id ?? 'none') as ManeCosmeticId,
      tail: (unlockedTails[Math.floor(Math.random() * unlockedTails.length)]?.id ?? 'none') as TailCosmeticId,
      skin: (unlockedSkins[Math.floor(Math.random() * unlockedSkins.length)]?.id ?? 'classic') as PonySkinId,
    }));
  };

  type UnifiedCardEntry =
    | { kind: 'item'; spec: CosmeticItemSpec; slot: Exclude<CosmeticSlot, 'skin'> }
    | { kind: 'skin'; spec: PonySkinSpec; slot: 'skin' };

  const filteredWardrobeEntries: UnifiedCardEntry[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: UnifiedCardEntry[] = [];

    if (slotFilter !== 'skin') {
      for (const item of COSMETIC_CATALOG) {
        if (item.id === 'none' && slotFilter === 'all') continue;
        if (slotFilter !== 'all' && item.slot !== slotFilter) continue;
        if (!isCosmeticVisibleToPlayer(item, unlockedCosmetics, avatar[item.slot])) continue;
        if (collectionFilter !== 'all' && item.collectionId !== collectionFilter) continue;
        const unlocked = isCosmeticUnlocked(item.id);
        if (ownershipFilter === 'unlocked' && !unlocked) continue;
        if (ownershipFilter === 'locked' && unlocked) continue;
        if (ownershipFilter === 'boutique' && (unlocked || !item.unlockRule.bitsCost)) continue;
        if (
          q &&
          !item.label.toLowerCase().includes(q) &&
          !item.category.toLowerCase().includes(q) &&
          !item.theme.toLowerCase().includes(q) &&
          !item.description.toLowerCase().includes(q)
        ) {
          continue;
        }
        list.push({ kind: 'item', spec: item, slot: item.slot });
      }
    }

    if (slotFilter === 'all' || slotFilter === 'skin') {
      for (const skin of SKIN_CATALOG) {
        if (skin.id === 'classic' && slotFilter === 'all') continue;
        if (!isCosmeticVisibleToPlayer(skin, unlockedCosmetics, avatar.skin)) continue;
        if (collectionFilter !== 'all' && skin.collectionId !== collectionFilter) continue;
        const unlocked = isCosmeticUnlocked(skin.id);
        if (ownershipFilter === 'unlocked' && !unlocked) continue;
        if (ownershipFilter === 'locked' && unlocked) continue;
        if (ownershipFilter === 'boutique' && (unlocked || !skin.unlockRule.bitsCost)) continue;
        if (
          q &&
          !skin.label.toLowerCase().includes(q) &&
          !skin.description.toLowerCase().includes(q) &&
          !skin.rarity.toLowerCase().includes(q)
        ) {
          continue;
        }
        list.push({ kind: 'skin', spec: skin, slot: 'skin' });
      }
    }

    return list.sort((a, b) => {
      const aNone = a.spec.id === 'none' || a.spec.id === 'classic';
      const bNone = b.spec.id === 'none' || b.spec.id === 'classic';
      if (aNone !== bNone) return aNone ? -1 : 1;
      const aUnlocked = isCosmeticUnlocked(a.spec.id);
      const bUnlocked = isCosmeticUnlocked(b.spec.id);
      if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1;
      const aRar = a.kind === 'item' ? RARITY_ORDER[a.spec.rarity] : a.spec.rarity === 'Legendary' ? 5 : a.spec.rarity === 'Rare' ? 3 : 1;
      const bRar = b.kind === 'item' ? RARITY_ORDER[b.spec.rarity] : b.spec.rarity === 'Legendary' ? 5 : b.spec.rarity === 'Rare' ? 3 : 1;
      return aRar - bRar || a.spec.label.localeCompare(b.spec.label);
    });
  }, [slotFilter, collectionFilter, ownershipFilter, searchQuery, unlockedCosmetics, avatar, cmsTick]);

  const activeCollectionSpec = collectionFilter === 'all' ? null : getCollectionSpec(collectionFilter);
  const activeCollectionProgress = collectionFilter === 'all' ? null : getCollectionProgress(collectionFilter, unlockedCosmetics);
  const activeCollectionBundle = collectionFilter === 'all' ? null : getCollectionItems(collectionFilter);

  const equippedSlotSummaries: Array<{ slot: CosmeticSlot; title: string; valueLabel: string; isSet: boolean }> = [
    {
      slot: 'mane',
      title: 'Mane Style',
      valueLabel: getCosmeticById(previewAvatar.mane ?? 'none')?.label ?? 'Natural Base',
      isSet: (previewAvatar.mane ?? 'none') !== 'none',
    },
    {
      slot: 'tail',
      title: 'Tail Style',
      valueLabel: getCosmeticById(previewAvatar.tail ?? 'none')?.label ?? 'Natural Base',
      isSet: (previewAvatar.tail ?? 'none') !== 'none',
    },
    {
      slot: 'outfit',
      title: 'Outfit / Dress',
      valueLabel: getCosmeticById(previewAvatar.outfit)?.label ?? 'None',
      isSet: (previewAvatar.outfit ?? 'none') !== 'none',
    },
    {
      slot: 'accessory',
      title: 'Headwear',
      valueLabel: getCosmeticById(previewAvatar.accessory)?.label ?? 'None',
      isSet: (previewAvatar.accessory ?? 'none') !== 'none',
    },
    {
      slot: 'cape',
      title: 'Cape / Shawl',
      valueLabel: getCosmeticById(previewAvatar.cape ?? 'none')?.label ?? 'None',
      isSet: (previewAvatar.cape ?? 'none') !== 'none',
    },
    {
      slot: 'neckwear',
      title: 'Neckwear',
      valueLabel: getCosmeticById(previewAvatar.neckwear ?? 'none')?.label ?? 'None',
      isSet: (previewAvatar.neckwear ?? 'none') !== 'none',
    },
    {
      slot: 'ornament',
      title: 'Ornaments',
      valueLabel: getCosmeticById(previewAvatar.ornament ?? 'none')?.label ?? 'None',
      isSet: (previewAvatar.ornament ?? 'none') !== 'none',
    },
    {
      slot: 'skin',
      title: 'Coat Skin',
      valueLabel: getSkinSpec(previewAvatar.skin ?? 'classic')?.label ?? 'Classic Coat',
      isSet: (previewAvatar.skin ?? 'classic') !== 'classic',
    },
  ];

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-6xl space-y-5 pb-12">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
            {isFirstRun ? 'Create Your Equestria Pony' : 'Pony Studio & Cosmetic Wardrobe'}
          </h1>
          <p className="text-xs text-slate-300 sm:text-sm">
            Mix &amp; match {totalCollectibles} bespoke dresses, outfits, headwear, capes, jewelry, ornaments, and coat skins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isFirstRun && (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-[#171436] px-3 py-2 text-xs font-semibold text-amber-200">
              <Coins className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-mono-num">{bits} Bits</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-num text-sky-300">
                {totalUnlockedCount}/{totalCollectibles} Unlocked
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={randomizePony}
            className="flex min-h-[44px] items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            <Wand2 className="h-4 w-4" />
            <span>Randomize</span>
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#141130] p-1.5">
        <button
          type="button"
          onClick={() => setStudioTab('appearance')}
          className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg px-4 text-xs font-bold transition ${
            studioTab === 'appearance' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Appearance &amp; Heritage</span>
        </button>

        <button
          type="button"
          onClick={() => setStudioTab('wardrobe')}
          className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg px-4 text-xs font-bold transition ${
            studioTab === 'wardrobe' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`}
        >
          <Crown className="h-3.5 w-3.5" />
          <span>Wardrobe &amp; Collections ({totalUnlockedCount}/{totalCollectibles})</span>
        </button>

        <button
          type="button"
          onClick={() => setStudioTab('outfits')}
          className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg px-4 text-xs font-bold transition ${
            studioTab === 'outfits' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`}
        >
          <FolderHeart className="h-3.5 w-3.5" />
          <span>Saved Outfits ({savedOutfits.length})</span>
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[315px_1fr] lg:items-start">
        {/* Live Preview Studio Column */}
        <aside className="flex flex-col items-center rounded-2xl border border-white/10 bg-[#171436] p-4 sm:p-5 text-center shadow-xl lg:sticky lg:top-4 space-y-3.5">
          <div className="relative flex w-full items-center justify-center rounded-2xl border border-white/10 bg-slate-950/75 py-3">
            <PonyAvatarSvg avatar={previewAvatar} size={190} />
          </div>

          <div className="w-full">
            <div className="font-display text-xl font-bold text-white truncate">
              {avatar.name || 'Unnamed Pony'}
            </div>
            <div className="text-xs text-amber-300">
              {avatar.ponyType} · {avatar.personality}
            </div>
          </div>

          {/* Previewing Locked Item Notice */}
          {previewLockedItems.length > 0 && (
            <div className="w-full rounded-xl border border-sky-400/40 bg-sky-950/50 p-3 text-left text-[11px] space-y-2">
              <div className="flex items-center justify-between gap-2 font-bold text-sky-200">
                <span className="flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5" />
                  <span>Previewing Locked Item{previewLockedItems.length > 1 ? 's' : ''}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewSlots({})}
                  className="flex items-center gap-1 rounded-md border border-sky-400/35 px-2 py-0.5 text-[10px] font-semibold text-sky-100 hover:bg-sky-500/20"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Reset</span>
                </button>
              </div>
              {previewLockedItems.map((pli) => (
                <div key={`${pli.slot}-${pli.id}`} className="border-t border-white/10 pt-1.5 text-slate-200">
                  <div className="font-semibold text-white">{pli.label}</div>
                  <div className="text-slate-300">{pli.hint}</div>
                  {pli.bitsCost && onPurchaseCosmetic && (
                    <button
                      type="button"
                      disabled={bits < pli.bitsCost || purchasingId === pli.id}
                      onClick={() => void handlePurchaseAndEquip(pli.slot, pli.id)}
                      className="mt-1.5 flex min-h-[32px] w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-45"
                    >
                      <Coins className="h-3 w-3" />
                      <span>
                        {purchasingId === pli.id
                          ? 'Unlocking...'
                          : bits >= pli.bitsCost
                            ? `Unlock & Wear (${pli.bitsCost} Bits)`
                            : `Need ${pli.bitsCost} Bits`}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Active Loadout Per Slot */}
          <div className="w-full space-y-1.5 border-t border-white/10 pt-3 text-left">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Equipped Layers</span>
              <button
                type="button"
                onClick={handleClearAllCosmetics}
                className="text-[11px] font-medium normal-case text-slate-300 hover:text-amber-300"
              >
                Clear All
              </button>
            </div>
            {equippedSlotSummaries.map((entry) => {
              const isLockedPreview =
                Boolean(previewSlots[entry.slot]) && !isCosmeticUnlocked(previewSlots[entry.slot]!);
              return (
                <div
                  key={entry.slot}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-slate-950/60 px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setStudioTab('wardrobe');
                      setSlotFilter(entry.slot);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-[10px] text-slate-400">{entry.title}</div>
                    <div className={`truncate font-semibold ${isLockedPreview ? 'text-sky-300' : 'text-white'}`}>
                      {entry.valueLabel}
                      {isLockedPreview ? ' (Preview)' : ''}
                    </div>
                  </button>
                  {entry.isSet && (
                    <button
                      type="button"
                      onClick={() => handleClearSlot(entry.slot)}
                      aria-label={`Remove ${entry.title}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 text-slate-400 hover:bg-white/10 hover:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="w-full space-y-2 border-t border-white/10 pt-3">
            <button
              type="submit"
              className="min-h-[46px] w-full rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
            >
              {isFirstRun ? 'Confirm Pony & Enter Ponyville' : 'Save Pony & Wardrobe'}
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[40px] w-full rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
              >
                Cancel
              </button>
            )}
          </div>
        </aside>

        {/* Right Main Studio Area */}
        <div className="min-w-0 space-y-5 rounded-2xl border border-white/10 bg-[#171436] p-4 sm:p-6">
          {/* TAB 1: APPEARANCE & HERITAGE */}
          {studioTab === 'appearance' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-200">Pony Name</label>
                  <input
                    type="text"
                    maxLength={28}
                    value={avatar.name}
                    onChange={(e) => {
                      setError('');
                      setAvatar({ ...avatar, name: e.target.value });
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-sm text-white"
                    placeholder="Enter pony name"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200">Pony Heritage</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    {PONY_TYPES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAvatar({ ...avatar, ponyType: t })}
                        className={`min-h-[40px] rounded-lg border px-2 text-xs font-medium ${
                          avatar.ponyType === t
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-slate-950 text-slate-300'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="text-xs font-semibold text-slate-200">Coat Color</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {COAT_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => setAvatar({ ...avatar, coatColor: c.hex })}
                        style={{ backgroundColor: c.hex }}
                        aria-label={`Coat color ${c.label}`}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          avatar.coatColor === c.hex ? 'scale-110 border-white ring-2 ring-amber-400/60' : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-200">Mane Base Color</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {MANE_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => setAvatar({ ...avatar, maneColor: c.hex })}
                        style={{ backgroundColor: c.hex }}
                        aria-label={`Mane color ${c.label}`}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          avatar.maneColor === c.hex ? 'scale-110 border-white ring-2 ring-amber-400/60' : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-200">Mane &amp; Tail Highlight</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {HIGHLIGHT_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => setAvatar({ ...avatar, maneAccentColor: c.hex })}
                        style={{ backgroundColor: c.hex }}
                        aria-label={`Highlight color ${c.label}`}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          avatar.maneAccentColor === c.hex ? 'scale-110 border-white ring-2 ring-amber-400/60' : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-200">Eye Color</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {EYE_PRESETS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => setAvatar({ ...avatar, eyeColor: c.hex })}
                        style={{ backgroundColor: c.hex }}
                        aria-label={`Eye color ${c.label}`}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          avatar.eyeColor === c.hex ? 'scale-110 border-white ring-2 ring-amber-400/60' : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-200">Base Mane Style</label>
                  <select
                    value={avatar.maneStyle}
                    onChange={(e) => setAvatar({ ...avatar, maneStyle: e.target.value as ManeStyle, mane: 'none' })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                  >
                    {MANE_STYLES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200">Base Tail Style</label>
                  <select
                    value={avatar.tailStyle}
                    onChange={(e) => setAvatar({ ...avatar, tailStyle: e.target.value as TailStyle, tail: 'none' })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                  >
                    {TAIL_STYLES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200">Cutie Mark</label>
                  <select
                    value={avatar.cutieMark}
                    onChange={(e) => setAvatar({ ...avatar, cutieMark: e.target.value as CutieMarkId })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                  >
                    {CUTIE_MARKS.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200">Coat Marking</label>
                  <select
                    value={avatar.marking}
                    onChange={(e) => setAvatar({ ...avatar, marking: e.target.value as PonyAvatar['marking'] })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                  >
                    <option value="none">Clean Coat</option>
                    <option value="star_blaze">Forehead Star Blaze</option>
                    <option value="dappled">Dappled Flank Spots</option>
                    <option value="hoof_socks">Accent Hoof Socks</option>
                  </select>
                </div>
              </div>

              {/* Signature Pony Manes & Tails (in-place access matching Wardrobe Manes & Tails slots) */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">Signature Manes</span>
                    {(avatar.mane ?? 'none') !== 'none' && (
                      <button
                        type="button"
                        onClick={() => handleClearSlot('mane')}
                        className="text-[11px] font-semibold text-amber-300 hover:underline"
                      >
                        Use Base Mane
                      </button>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {getCosmeticsBySlot('mane')
                      .filter((item) => item.id !== 'none' && isCosmeticVisibleToPlayer(item, unlockedCosmetics, avatar.mane))
                      .map((item) => {
                        const active = (avatar.mane ?? 'none') === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleEquipOrPreview('mane', item.id)}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${
                              active
                                ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                                : 'border-white/10 bg-[#0d0b1e] text-slate-300 hover:border-amber-300/45 hover:text-white'
                            }`}
                          >
                            <CosmeticThumbnailSvg itemId={item.id} slot="mane" size={40} />
                            <span className="line-clamp-1 text-[10px] font-semibold">{item.label.replace(/ Mane$/, '')}</span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">Signature Tails</span>
                    {(avatar.tail ?? 'none') !== 'none' && (
                      <button
                        type="button"
                        onClick={() => handleClearSlot('tail')}
                        className="text-[11px] font-semibold text-amber-300 hover:underline"
                      >
                        Use Base Tail
                      </button>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {getCosmeticsBySlot('tail')
                      .filter((item) => item.id !== 'none' && isCosmeticVisibleToPlayer(item, unlockedCosmetics, avatar.tail))
                      .map((item) => {
                        const active = (avatar.tail ?? 'none') === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleEquipOrPreview('tail', item.id)}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${
                              active
                                ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                                : 'border-white/10 bg-[#0d0b1e] text-slate-300 hover:border-amber-300/45 hover:text-white'
                            }`}
                          >
                            <CosmeticThumbnailSvg itemId={item.id} slot="tail" size={40} />
                            <span className="line-clamp-1 text-[10px] font-semibold">{item.label.replace(/ Tail$/, '')}</span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-200">Personality</label>
                  <select
                    value={avatar.personality}
                    onChange={(e) => setAvatar({ ...avatar, personality: e.target.value as PonyAvatar['personality'] })}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                  >
                    {PERSONALITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end gap-4 pb-2">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={avatar.freckles}
                      onChange={(e) => setAvatar({ ...avatar, freckles: e.target.checked })}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <span>Freckles</span>
                  </label>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={avatar.blush}
                      onChange={(e) => setAvatar({ ...avatar, blush: e.target.checked })}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <span>Rosy Blush</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200">Short Backstory</label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={avatar.backstory}
                  onChange={(e) => setAvatar({ ...avatar, backstory: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 p-3 text-xs text-white"
                />
              </div>

              {isFirstRun && (
                <div className="border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                    <Sparkles className="h-4 w-4" />
                    <span>Choose Your Official 70-Card Kayou Starter Deck</span>
                  </div>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {STARTER_DECK_SPECS.slice(0, 6).map((spec) => {
                      const active = starterId === spec.id;
                      return (
                        <button
                          key={spec.id}
                          type="button"
                          onClick={() => setStarterId(spec.id)}
                          className={`rounded-xl border p-3 text-left transition ${
                            active
                              ? 'border-amber-400 bg-amber-500/15'
                              : 'border-white/10 bg-slate-950/70 hover:bg-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-white">
                            <span>{spec.name}</span>
                            {active && <Check className="h-4 w-4 text-amber-300" />}
                          </div>
                          <div className="mt-0.5 text-[11px] text-amber-300/90">{spec.characterFocus}</div>
                          <p className="mt-1 text-[11px] leading-snug text-slate-300">{spec.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: WARDROBE & COLLECTIONS */}
          {studioTab === 'wardrobe' && (
            <div className="space-y-4">
              {/* Slot Filters */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSlotFilter('all')}
                  className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg border px-3 text-xs font-semibold transition ${
                    slotFilter === 'all'
                      ? 'border-amber-400 bg-amber-500 text-slate-950'
                      : 'border-white/10 bg-slate-950/70 text-slate-300 hover:text-white'
                  }`}
                >
                  All Slots ({totalCollectibles})
                </button>
                {(['outfit', 'accessory', 'mane', 'tail', 'cape', 'neckwear', 'ornament', 'skin'] as CosmeticSlot[]).map((slotKey) => (
                  <button
                    key={slotKey}
                    type="button"
                    onClick={() => setSlotFilter(slotKey)}
                    className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg border px-3 text-xs font-semibold transition ${
                      slotFilter === slotKey
                        ? 'border-amber-400 bg-amber-500 text-slate-950'
                        : 'border-white/10 bg-slate-950/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    {SLOT_LABELS[slotKey]}
                  </button>
                ))}
              </div>

              {/* Collection, Ownership & Search Controls */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                <select
                  aria-label="Filter by Cosmetic Collection"
                  value={collectionFilter}
                  onChange={(e) => setCollectionFilter(e.target.value as CosmeticCollectionId | 'all')}
                  className="min-h-[42px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                >
                  <option value="all">All 10 Cosmetic Collections</option>
                  {COSMETIC_COLLECTIONS.map((col) => {
                    const prog = getCollectionProgress(col.id, unlockedCosmetics);
                    return (
                      <option key={col.id} value={col.id}>
                        {col.name} ({prog.earned}/{prog.total})
                      </option>
                    );
                  })}
                </select>

                <select
                  aria-label="Filter by Ownership"
                  value={ownershipFilter}
                  onChange={(e) => setOwnershipFilter(e.target.value as 'all' | 'unlocked' | 'boutique' | 'locked')}
                  className="min-h-[42px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
                >
                  <option value="all">All Items</option>
                  <option value="unlocked">Owned / Unlocked</option>
                  <option value="boutique">Available in Boutique (Bits)</option>
                  <option value="locked">Locked (Previewable)</option>
                </select>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search dress, cape, crown..."
                    className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 pl-9 pr-3 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Selected Collection Completion Banner */}
              {activeCollectionSpec && activeCollectionProgress && activeCollectionBundle && (
                <div className="rounded-xl border border-amber-400/30 bg-slate-950/75 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-bold text-white">{activeCollectionSpec.name}</div>
                      <div className="text-[11px] text-slate-300">{activeCollectionSpec.description}</div>
                    </div>
                    <div className="font-mono-num text-xs font-bold text-amber-300">
                      {activeCollectionProgress.earned}/{activeCollectionProgress.total} ({activeCollectionProgress.percent}%)
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${activeCollectionProgress.percent}%`,
                        backgroundColor: activeCollectionSpec.themeColor,
                      }}
                    />
                  </div>
                  {activeCollectionBundle.completionReward && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-300">{activeCollectionSpec.completionBonusSummary}</span>
                      <span
                        className={`font-semibold ${
                          activeCollectionProgress.rewardUnlocked ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {activeCollectionProgress.rewardUnlocked
                          ? `Unlocked: ${activeCollectionBundle.completionReward.label}`
                          : `Milestone Reward: ${activeCollectionBundle.completionReward.label}`}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Cosmetic Cards Grid */}
              {filteredWardrobeEntries.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
                  No cosmetics match your current filters. Clear search or switch collection filters to see more styles.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredWardrobeEntries.map((entry) => {
                    const spec = entry.spec;
                    const slot = entry.slot;
                    const unlocked = isCosmeticUnlocked(spec.id);
                    const equipped =
                      slot === 'skin'
                        ? (avatar.skin ?? 'classic') === spec.id
                        : (avatar[slot] ?? 'none') === spec.id;
                    const isPreviewing = previewSlots[slot] === spec.id;
                    const bitsCost = spec.unlockRule.bitsCost;
                    const rarity = spec.rarity;
                    const colSpec = getCollectionSpec(spec.collectionId);
                    const subline =
                      entry.kind === 'item'
                        ? `${rarity} · ${entry.spec.category} · ${colSpec?.name ?? entry.spec.theme}`
                        : `${rarity} Skin · ${colSpec?.name ?? 'Equestria'}`;

                    return (
                      <div
                        key={`${slot}-${spec.id}`}
                        className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                          equipped
                            ? 'border-amber-400 bg-amber-500/15 shadow'
                            : isPreviewing
                              ? 'border-sky-400 bg-sky-500/15'
                              : unlocked
                                ? 'border-white/10 bg-slate-950/75 hover:border-amber-300/45'
                                : 'border-white/10 bg-slate-950/45'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleEquipOrPreview(slot, spec.id)}
                          className="flex items-start gap-3 text-left"
                        >
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#120f2d]">
                            <CosmeticThumbnailSvg itemId={spec.id} slot={slot} size={48} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className={`truncate text-[10px] font-bold uppercase tracking-wider ${RARITY_COLOR_CLASS[rarity] ?? 'text-slate-300'}`}>
                              {subline}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-1.5">
                              <span className="truncate text-xs font-bold text-white">{spec.label}</span>
                              {equipped ? (
                                <Check className="h-4 w-4 shrink-0 text-amber-300" />
                              ) : !unlocked ? (
                                <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              ) : null}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300">
                              {unlocked ? spec.description : spec.unlockHint}
                            </p>
                          </div>
                        </button>

                        {/* Action Footer */}
                        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
                          {unlocked ? (
                            <button
                              type="button"
                              onClick={() => handleEquipOrPreview(slot, spec.id)}
                              className={`min-h-[32px] w-full rounded-lg px-2.5 font-semibold transition ${
                                equipped
                                  ? 'border border-amber-400/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                                  : 'bg-white/10 text-white hover:bg-amber-500 hover:text-slate-950'
                              }`}
                            >
                              {equipped ? (spec.id === 'none' || spec.id === 'classic' ? 'Active' : 'Unequip') : 'Equip'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleEquipOrPreview(slot, spec.id)}
                                className={`flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 font-semibold ${
                                  isPreviewing
                                    ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                                }`}
                              >
                                <Eye className="h-3 w-3" />
                                <span>{isPreviewing ? 'Previewing' : 'Preview'}</span>
                              </button>

                              {bitsCost && onPurchaseCosmetic ? (
                                <button
                                  type="button"
                                  disabled={bits < bitsCost || purchasingId === spec.id}
                                  onClick={() => void handlePurchaseAndEquip(slot, spec.id)}
                                  className="flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-lg bg-amber-500 px-2 font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  <Coins className="h-3 w-3" />
                                  <span>{purchasingId === spec.id ? '...' : `Unlock ${bitsCost} Bits`}</span>
                                </button>
                              ) : (
                                <span className="truncate text-[10px] text-slate-400">Unlock via Quest/Explore</span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SAVED OUTFITS */}
          {studioTab === 'outfits' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-slate-950/75 p-4 space-y-3">
                <div>
                  <h2 className="text-sm font-bold text-white">Save Current Outfit Combination</h2>
                  <p className="text-xs text-slate-300">
                    Snapshot your currently equipped dress/outfit, headwear, cape, neckwear, ornaments, and coat skin for one-tap switching.
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    maxLength={32}
                    value={newOutfitName}
                    onChange={(e) => setNewOutfitName(e.target.value)}
                    placeholder="e.g., Grand Gala Rose Gown"
                    className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-[#0c0a1d] px-3 text-xs text-white placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={!onSaveOutfitPreset}
                    onClick={() => {
                      if (!onSaveOutfitPreset) return;
                      onSaveOutfitPreset(newOutfitName.trim() || `Outfit ${savedOutfits.length + 1}`, avatar);
                      setNewOutfitName('');
                    }}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save Current Look</span>
                  </button>
                </div>
              </div>

              {savedOutfits.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
                  No Saved Outfits yet. Dress your pony in the Wardrobe tab and save your favorite combinations above!
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {savedOutfits.map((preset) => {
                    const isActive = activeSavedOutfitId === preset.id;
                    const presetAvatar: PonyAvatar = {
                      ...avatar,
                      accessory: preset.slots.accessory,
                      outfit: preset.slots.outfit,
                      cape: preset.slots.cape,
                      neckwear: preset.slots.neckwear,
                      ornament: preset.slots.ornament,
                      mane: preset.slots.mane ?? 'none',
                      tail: preset.slots.tail ?? 'none',
                      skin: preset.slots.skin,
                    };
                    const isRenaming = renamingOutfitId === preset.id;

                    return (
                      <div
                        key={preset.id}
                        className={`flex items-center gap-3 rounded-xl border p-3 ${
                          isActive ? 'border-amber-400 bg-amber-500/15' : 'border-white/10 bg-slate-950/70'
                        }`}
                      >
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#120f2d]">
                          <PonyAvatarSvg avatar={presetAvatar} size={74} />
                        </div>

                        <div className="min-w-0 flex-1 space-y-2">
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                maxLength={32}
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-amber-400/50 bg-[#0b0a1c] px-2 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onRenameOutfitPreset?.(preset.id, renameDraft);
                                  setRenamingOutfitId(null);
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-950"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              <div className="truncate text-xs font-bold text-white">{preset.name}</div>
                              <div className="truncate text-[10px] text-slate-400">
                                {[
                                  getCosmeticById(preset.slots.outfit)?.label,
                                  getCosmeticById(preset.slots.accessory)?.label,
                                  getCosmeticById(preset.slots.cape)?.label,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Custom Coat Look'}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewSlots({});
                                setAvatar(presetAvatar);
                                onApplyOutfitPreset?.(preset);
                              }}
                              className="min-h-[32px] rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                            >
                              {isActive ? 'Equipped' : 'Wear Outfit'}
                            </button>
                            {onRenameOutfitPreset && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingOutfitId(preset.id);
                                  setRenameDraft(preset.name);
                                }}
                                aria-label={`Rename ${preset.name}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {onDeleteOutfitPreset && (
                              <button
                                type="button"
                                onClick={() => onDeleteOutfitPreset(preset.id)}
                                aria-label={`Delete ${preset.name}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {error && <div className="text-xs font-medium text-rose-300">{error}</div>}
        </div>
      </div>
    </form>
  );
};
