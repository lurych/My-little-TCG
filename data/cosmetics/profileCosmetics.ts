import type { PlayerSaveState, ProfileCustomization, SocialPrivacySettings } from '../../types/rpg.ts';
import type { CosmeticRarity } from './cosmeticTypes.ts';

export type ProfileCosmeticKind = 'banner' | 'frame' | 'effect' | 'pattern' | 'title';

export interface ProfileCosmeticUnlockRule {
  source: 'starter' | 'level' | 'achievement' | 'npc_defeat' | 'location' | 'collection' | 'wins' | 'explorer' | 'packs' | 'poi' | 'friendship' | 'boutique_bits';
  targetId?: string;
  requiredCount?: number;
  bitsCost?: number;
}

export interface ProfileBannerSpec {
  id: string;
  kind: 'banner';
  label: string;
  rarity: CosmeticRarity;
  description: string;
  unlockHint: string;
  unlockRule: ProfileCosmeticUnlockRule;
  starterFree?: boolean;
  available?: boolean;
  archived?: boolean;
  imageUrl?: string | null;
  gradientClass: string;
  accentColor: string;
  borderColor: string;
  glowColor: string;
  crestEmoji?: string;
}

export interface ProfileFrameSpec {
  id: string;
  kind: 'frame';
  label: string;
  rarity: CosmeticRarity;
  description: string;
  unlockHint: string;
  unlockRule: ProfileCosmeticUnlockRule;
  starterFree?: boolean;
  available?: boolean;
  archived?: boolean;
  ringClass: string;
  cornerColor: string;
  glowClass: string;
}

export interface ProfilePatternSpec {
  id: ProfileCustomization['bannerPattern'];
  kind: 'pattern';
  label: string;
  rarity: CosmeticRarity;
  description: string;
  unlockHint: string;
  unlockRule: ProfileCosmeticUnlockRule;
  starterFree?: boolean;
  available?: boolean;
  archived?: boolean;
}

export interface ProfileEffectSpec {
  id: ProfileCustomization['bannerEffect'];
  kind: 'effect';
  label: string;
  rarity: CosmeticRarity;
  description: string;
  unlockHint: string;
  unlockRule: ProfileCosmeticUnlockRule;
  starterFree?: boolean;
  available?: boolean;
  archived?: boolean;
}

export interface ProfileTitleSpec {
  id: string;
  kind: 'title';
  label: string;
  rarity: CosmeticRarity;
  description: string;
  unlockHint: string;
  unlockRule: ProfileCosmeticUnlockRule;
  starterFree?: boolean;
  available?: boolean;
  archived?: boolean;
}

export type AnyProfileCosmeticSpec =
  | ProfileBannerSpec
  | ProfileFrameSpec
  | ProfilePatternSpec
  | ProfileEffectSpec
  | ProfileTitleSpec;

export const DEFAULT_PROFILE_CUSTOMIZATION: ProfileCustomization = {
  bannerId: 'banner_royal_twilight',
  frameId: 'frame_royal_brass',
  titleId: 'title_new_archivist',
  bannerEffect: 'shimmer',
  bannerPattern: 'starfield',
  titlePlacement: 'below_name',
  avatarPosition: 'left',
  featuredAchievementIds: [],
  featuredCardIds: [],
  featuredDeckId: null,
  bio: '',
};

export const DEFAULT_SOCIAL_PRIVACY: SocialPrivacySettings = {
  showOnlineStatus: true,
  profileVisibility: 'public',
  allowFriendRequests: 'everyone',
};

export const PROFILE_BANNERS: ProfileBannerSpec[] = [
  {
    id: 'banner_royal_twilight',
    kind: 'banner',
    label: 'Twilight Archive Royal',
    rarity: 'Common',
    description: 'Deep royal blue and midnight indigo washed in warm Canterlot lamplight.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
    gradientClass: 'from-[#1e1b52] via-[#151842] to-[#0b102d]',
    accentColor: '#f59e0b',
    borderColor: 'border-amber-300/30',
    glowColor: 'rgba(245, 158, 11, 0.18)',
  },
  {
    id: 'banner_ponyville_dawn',
    kind: 'banner',
    label: 'Ponyville Harmony Dawn',
    rarity: 'Common',
    description: 'Crisp sapphire twilight warmed by golden morning sunbeams over Ponyville.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
    gradientClass: 'from-[#172554] via-[#1e2968] to-[#11173b]',
    accentColor: '#38bdf8',
    borderColor: 'border-sky-300/35',
    glowColor: 'rgba(56, 189, 248, 0.2)',
  },
  {
    id: 'banner_sweet_apple_orchard',
    kind: 'banner',
    label: 'Sweet Apple Harvest Horizon',
    rarity: 'Uncommon',
    description: 'Indigo dusk brushed with crimson orchard warmth and gilded autumn borders.',
    unlockHint: 'Defeat Applejack or Boutique Unlock (140 Bits)',
    unlockRule: { source: 'npc_defeat', targetId: 'applejack', bitsCost: 140 },
    gradientClass: 'from-[#331a47] via-[#1c1a49] to-[#0f1636]',
    accentColor: '#fb923c',
    borderColor: 'border-orange-300/35',
    glowColor: 'rgba(251, 146, 60, 0.2)',
  },
  {
    id: 'banner_sugarcube_festival',
    kind: 'banner',
    label: 'Sugarcube Gala Lanterns',
    rarity: 'Uncommon',
    description: 'Festive sapphire night illuminated by rose-gold party lanterns and shimmer.',
    unlockHint: 'Defeat Pinkie Pie, Open 5 Packs, or Boutique Unlock (150 Bits)',
    unlockRule: { source: 'npc_defeat', targetId: 'pinkie_pie', bitsCost: 150 },
    gradientClass: 'from-[#2e1650] via-[#1d184d] to-[#101336]',
    accentColor: '#f472b6',
    borderColor: 'border-pink-300/35',
    glowColor: 'rgba(244, 114, 182, 0.2)',
  },
  {
    id: 'banner_wonderbolts_sky',
    kind: 'banner',
    label: 'Wonderbolts Skyway',
    rarity: 'Rare',
    description: 'Streamlined cobalt upper-sky gradient laced with supersonic lightning gold.',
    unlockHint: 'Defeat Rainbow Dash or Spitfire, or Boutique Unlock (200 Bits)',
    unlockRule: { source: 'npc_defeat', targetId: 'rainbow_dash', bitsCost: 200 },
    gradientClass: 'from-[#0c2d6b] via-[#142357] to-[#0b1332]',
    accentColor: '#facc15',
    borderColor: 'border-amber-300/45',
    glowColor: 'rgba(250, 204, 21, 0.22)',
  },
  {
    id: 'banner_carousel_atelier',
    kind: 'banner',
    label: 'Carousel Boutique Velvet',
    rarity: 'Rare',
    description: 'Deep royal amethyst & sapphire satin framed with cut-diamond filigree.',
    unlockHint: 'Defeat Rarity or Boutique Unlock (220 Bits)',
    unlockRule: { source: 'npc_defeat', targetId: 'rarity', bitsCost: 220 },
    gradientClass: 'from-[#281654] via-[#171645] to-[#0f1030]',
    accentColor: '#c084fc',
    borderColor: 'border-purple-300/40',
    glowColor: 'rgba(192, 132, 252, 0.22)',
  },
  {
    id: 'banner_everfree_lanterns',
    kind: 'banner',
    label: 'Everfree Starlight Canopy',
    rarity: 'Rare',
    description: 'Moonlit deep-teal midnight canopy lit by glowing potion fireflies.',
    unlockHint: 'Unlock Everfree Forest, Defeat Zecora, or Boutique Unlock (220 Bits)',
    unlockRule: { source: 'location', targetId: 'everfree_forest', bitsCost: 220 },
    gradientClass: 'from-[#0d2f45] via-[#121e47] to-[#0a102b]',
    accentColor: '#2dd4bf',
    borderColor: 'border-teal-300/40',
    glowColor: 'rgba(45, 212, 191, 0.22)',
  },
  {
    id: 'banner_canterlot_gala',
    kind: 'banner',
    label: 'Canterlot Sovereign Citadels',
    rarity: 'Epic',
    description: 'Ceremonial royal indigo silk inlaid with gleaming golden balustrade arches.',
    unlockHint: 'Reach Chapter 3, Defeat Celestia, or Boutique Unlock (280 Bits)',
    unlockRule: { source: 'npc_defeat', targetId: 'princess_celestia', bitsCost: 280 },
    gradientClass: 'from-[#231d59] via-[#181a4a] to-[#0e1233]',
    accentColor: '#fbbf24',
    borderColor: 'border-amber-400/50',
    glowColor: 'rgba(251, 191, 36, 0.28)',
  },
  {
    id: 'banner_crystal_aurora',
    kind: 'banner',
    label: 'Crystal Empire Aurora',
    rarity: 'Epic',
    description: 'Glacier-sapphire sky rippling with northern prismatic ribbons.',
    unlockHint: 'Unlock Crystal Empire, Defeat Princess Luna, or Boutique Unlock (280 Bits)',
    unlockRule: { source: 'location', targetId: 'crystal_empire', bitsCost: 280 },
    gradientClass: 'from-[#0e2d5c] via-[#1b1f54] to-[#0c1233]',
    accentColor: '#67e8f9',
    borderColor: 'border-cyan-300/50',
    glowColor: 'rgba(103, 232, 249, 0.26)',
  },
  {
    id: 'banner_harmony_apex',
    kind: 'banner',
    label: 'Elements of Harmony Cosmos',
    rarity: 'Legendary',
    description: 'Grand royal cosmos crowned with golden Harmonic constellations.',
    unlockHint: 'Complete Explorer Mode, Collect 150 Cards, or Win 10 Matches',
    unlockRule: { source: 'explorer' },
    gradientClass: 'from-[#2a175e] via-[#152059] to-[#0b0e2e]',
    accentColor: '#fde047',
    borderColor: 'border-amber-300/65',
    glowColor: 'rgba(253, 224, 71, 0.32)',
  },
];

export const PROFILE_FRAMES: ProfileFrameSpec[] = [
  {
    id: 'frame_royal_brass',
    kind: 'frame',
    label: 'Royal Brass Seal',
    rarity: 'Common',
    description: 'Clean gilded brass frame etched for Ponyville archivists.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
    ringClass: 'ring-2 ring-amber-300/60 border-amber-200/50',
    cornerColor: '#fbbf24',
    glowClass: 'shadow-[0_0_20px_rgba(245,158,11,0.22)]',
  },
  {
    id: 'frame_unicorn_arcane',
    kind: 'frame',
    label: 'Arcane Sapphire Rim',
    rarity: 'Common',
    description: 'Royal sapphire & astral blue trim infused with gentle spellglow.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
    ringClass: 'ring-2 ring-sky-400/60 border-indigo-300/50',
    cornerColor: '#38bdf8',
    glowClass: 'shadow-[0_0_20px_rgba(56,189,248,0.22)]',
  },
  {
    id: 'frame_pegasus_wings',
    kind: 'frame',
    label: 'Cloudsdale Winged Crest',
    rarity: 'Uncommon',
    description: 'Bright sky-gold aero frame earned after your first victory or Level 2.',
    unlockHint: 'Win 1 Match, Reach Level 2, or Boutique Unlock (140 Bits)',
    unlockRule: { source: 'wins', requiredCount: 1, bitsCost: 140 },
    ringClass: 'ring-2 ring-amber-400/80 border-sky-300/70',
    cornerColor: '#38bdf8',
    glowClass: 'shadow-[0_0_24px_rgba(56,189,248,0.3)]',
  },
  {
    id: 'frame_crystal_prism',
    kind: 'frame',
    label: 'Crystal Facet Frame',
    rarity: 'Rare',
    description: 'Refractive diamond-cut sapphire border reflecting the Crystal Heart.',
    unlockHint: 'Collect 50+ Unique Cards, Unlock Crystal Empire, or Boutique Unlock (200 Bits)',
    unlockRule: { source: 'collection', requiredCount: 50, bitsCost: 200 },
    ringClass: 'ring-2 ring-cyan-300/85 border-fuchsia-300/65',
    cornerColor: '#67e8f9',
    glowClass: 'shadow-[0_0_26px_rgba(103,232,249,0.34)]',
  },
  {
    id: 'frame_gala_sovereign',
    kind: 'frame',
    label: 'Grand Gala Filigree',
    rarity: 'Epic',
    description: 'Ornate Canterlot gold filigree encrusted with royal violet gemstones.',
    unlockHint: 'Reach Level 5 or Boutique Unlock (260 Bits)',
    unlockRule: { source: 'level', requiredCount: 5, bitsCost: 260 },
    ringClass: 'ring-[3px] ring-amber-300/90 border-purple-300/80',
    cornerColor: '#fde047',
    glowClass: 'shadow-[0_0_28px_rgba(251,191,36,0.38)]',
  },
  {
    id: 'frame_alicorn_ascendant',
    kind: 'frame',
    label: 'Alicorn Sovereign Halo',
    rarity: 'Legendary',
    description: 'Crowned celestial gold & prismatic aura reserved for true Harmony champions.',
    unlockHint: 'Complete Explorer Mode, Reach Friendship Lv.5, or Win a Hard/Expert Duel',
    unlockRule: { source: 'explorer' },
    ringClass: 'ring-[3px] ring-amber-300 border-pink-300/80',
    cornerColor: '#f472b6',
    glowClass: 'shadow-[0_0_32px_rgba(244,114,182,0.42)]',
  },
];

export const PROFILE_PATTERNS: ProfilePatternSpec[] = [
  {
    id: 'none',
    kind: 'pattern',
    label: 'Solid Royal Velvet',
    rarity: 'Common',
    description: 'Clean uninterrupted banner backdrop.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'starfield',
    kind: 'pattern',
    label: 'Astral Constellation Grid',
    rarity: 'Common',
    description: 'Subtle golden constellation lines and distant Equestria stars.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'filigree',
    kind: 'pattern',
    label: 'Canterlot Corner Filigree',
    rarity: 'Common',
    description: 'Classic royal scrollwork framing the banner edges.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'diamonds',
    kind: 'pattern',
    label: 'Rarity Diamond Lattice',
    rarity: 'Uncommon',
    description: 'Fine diagonal diamond-cut tessellation.',
    unlockHint: 'Reach Level 2, Open 3 Packs, or Boutique Unlock (80 Bits)',
    unlockRule: { source: 'level', requiredCount: 2, bitsCost: 80 },
  },
  {
    id: 'waves',
    kind: 'pattern',
    label: 'Cloudsdale Sky Ribbons',
    rarity: 'Rare',
    description: 'Layered harmonic arcs drifting behind your identity nameplate.',
    unlockHint: 'Discover 4 Landmarks, Reach Level 3, or Boutique Unlock (110 Bits)',
    unlockRule: { source: 'poi', requiredCount: 4, bitsCost: 110 },
  },
];

export const PROFILE_EFFECTS: ProfileEffectSpec[] = [
  {
    id: 'none',
    kind: 'effect',
    label: 'Still Sky',
    rarity: 'Common',
    description: 'Calm static banner lighting.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'shimmer',
    kind: 'effect',
    label: 'Golden Harmony Sheen',
    rarity: 'Common',
    description: 'Soft diagonal warm-gold ambient gleam.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'sparkles',
    kind: 'effect',
    label: 'Twilight Stardust Motes',
    rarity: 'Uncommon',
    description: 'Twinkling magic sparks hovering across the royal banner.',
    unlockHint: 'Reach Level 2 or Boutique Unlock (120 Bits)',
    unlockRule: { source: 'level', requiredCount: 2, bitsCost: 120 },
  },
  {
    id: 'aurora',
    kind: 'effect',
    label: 'Crystal Aurora Veil',
    rarity: 'Rare',
    description: 'Luminous blue-gold northern ribbon glow.',
    unlockHint: 'Open 5 Packs, Reach Level 4, or Boutique Unlock (180 Bits)',
    unlockRule: { source: 'packs', requiredCount: 5, bitsCost: 180 },
  },
  {
    id: 'petals',
    kind: 'effect',
    label: 'Meadow Blossom Drift',
    rarity: 'Rare',
    description: 'Gentle spring blossom glints across the corner crest.',
    unlockHint: 'Reach Friendship Lv.2 with Fluttershy, Reach Level 4, or Boutique Unlock (180 Bits)',
    unlockRule: { source: 'friendship', targetId: 'fluttershy', requiredCount: 2, bitsCost: 180 },
  },
];

export const PROFILE_TITLES: ProfileTitleSpec[] = [
  {
    id: 'title_new_archivist',
    kind: 'title',
    label: 'Ponyville Archivist',
    rarity: 'Common',
    description: 'Trusted apprentice steward of the Harmony Archive.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'title_duelist',
    kind: 'title',
    label: 'Kayou Card Duelist',
    rarity: 'Common',
    description: 'Ready challenger at Ponyville and Canterlot tables.',
    unlockHint: 'Available from the start',
    unlockRule: { source: 'starter' },
    starterFree: true,
  },
  {
    id: 'title_friend_maker',
    kind: 'title',
    label: 'Friend of Equestria',
    rarity: 'Uncommon',
    description: 'Earned by building bonds in Equestria.',
    unlockHint: 'Reach Friendship Lv.2 with any character or Win 1 Match',
    unlockRule: { source: 'wins', requiredCount: 1, bitsCost: 90 },
  },
  {
    id: 'title_first_page',
    kind: 'title',
    label: 'Tactician of Harmony',
    rarity: 'Uncommon',
    description: 'Earned upon winning your first official Kayou TCG duel.',
    unlockHint: 'Achievement: First Page Turned (Win 1 Match)',
    unlockRule: { source: 'achievement', targetId: 'ach-first-victory' },
  },
  {
    id: 'title_foil_seeker',
    kind: 'title',
    label: 'Foil Seeker',
    rarity: 'Rare',
    description: 'Awarded to dedicated pack openers of Equestria.',
    unlockHint: 'Achievement: Foil Enthusiast (Open 10 Packs)',
    unlockRule: { source: 'achievement', targetId: 'ach-pack-10' },
  },
  {
    id: 'title_card_curator',
    kind: 'title',
    label: 'Budding Collector',
    rarity: 'Rare',
    description: 'Awarded for cataloging 50 unique official Kayou cards.',
    unlockHint: 'Achievement: Budding Archivist (Collect 50 Unique Cards)',
    unlockRule: { source: 'achievement', targetId: 'ach-collector-50' },
  },
  {
    id: 'title_pathfinder',
    kind: 'title',
    label: 'Equestria Pathfinder',
    rarity: 'Rare',
    description: 'Awarded for charting 5 landmarks across the realm.',
    unlockHint: 'Achievement: Equestria Pathfinder (Discover 5 POIs)',
    unlockRule: { source: 'achievement', targetId: 'ach-explorer-5' },
  },
  {
    id: 'title_wonderbolt_ace',
    kind: 'title',
    label: 'Skyway Ace',
    rarity: 'Epic',
    description: 'Awarded for outflying Cloudsdale champions.',
    unlockHint: 'Defeat Rainbow Dash or Spitfire in Explore Mode',
    unlockRule: { source: 'npc_defeat', targetId: 'rainbow_dash' },
  },
  {
    id: 'title_crystal_guardian',
    kind: 'title',
    label: 'Crystal Guardian',
    rarity: 'Epic',
    description: 'Sworn protector of the northern Crystal Heart.',
    unlockHint: 'Defeat Princess Luna or Princess Cadance',
    unlockRule: { source: 'npc_defeat', targetId: 'princess_luna' },
  },
  {
    id: 'title_royal_curator',
    kind: 'title',
    label: 'Royal Card Curator',
    rarity: 'Epic',
    description: 'Prestigious Canterlot archive rank for gathering 150 unique cards.',
    unlockHint: 'Achievement: Royal Card Curator (Collect 150 Unique Cards)',
    unlockRule: { source: 'achievement', targetId: 'ach-collector-150' },
  },
  {
    id: 'title_element_bearer',
    kind: 'title',
    label: 'Bearer of Harmony',
    rarity: 'Legendary',
    description: 'Honored title for deep Friendship Lv.5 devotion.',
    unlockHint: 'Achievement: True Element of Harmony (Reach Friendship Lv.5)',
    unlockRule: { source: 'achievement', targetId: 'ach-friendship-max' },
  },
  {
    id: 'title_champion_equestria',
    kind: 'title',
    label: 'Champion of Equestria',
    rarity: 'Legendary',
    description: 'Supreme ceremonial title of the Grand Harmony Summit.',
    unlockHint: 'Complete Explorer Mode or Win 10 Matches',
    unlockRule: { source: 'explorer' },
  },
  {
    id: 'title_arena_contender',
    kind: 'title',
    label: 'Arena Contender',
    rarity: 'Uncommon',
    description: 'Awarded upon earning your first verified online multiplayer victory.',
    unlockHint: 'Achievement: First Online Victory',
    unlockRule: { source: 'achievement', targetId: 'ach-mp-first-win' },
  },
  {
    id: 'title_arena_veteran',
    kind: 'title',
    label: 'Arena Veteran',
    rarity: 'Rare',
    description: 'Awarded for winning 10 verified online multiplayer matches.',
    unlockHint: 'Achievement: 10 Multiplayer Wins',
    unlockRule: { source: 'achievement', targetId: 'ach-mp-wins-10' },
  },
  {
    id: 'title_ranked_duelist',
    kind: 'title',
    label: 'Ranked Competitor',
    rarity: 'Rare',
    description: 'Awarded for completing your first Ranked ELO duel in the Harmony Arena.',
    unlockHint: 'Achievement: Ranked Competitor',
    unlockRule: { source: 'achievement', targetId: 'ach-mp-ranked-competitor' },
  },
  {
    id: 'title_harmony_cup_victor',
    kind: 'title',
    label: 'Harmony Cup Champion',
    rarity: 'Epic',
    description: 'Crowned champion of an official Harmony Cup tournament.',
    unlockHint: 'Achievement: Harmony Cup Champion',
    unlockRule: { source: 'achievement', targetId: 'ach-mp-harmony-cup-champion' },
  },
  {
    id: 'title_season_sovereign',
    kind: 'title',
    label: 'Season Sovereign',
    rarity: 'Legendary',
    description: 'Reserved for top seasonal champions of the Equestria Ranked Ladder.',
    unlockHint: 'Achievement: Season Champion',
    unlockRule: { source: 'achievement', targetId: 'ach-mp-season-champion' },
  },
];

export const ALL_PROFILE_COSMETICS: AnyProfileCosmeticSpec[] = [
  ...PROFILE_BANNERS,
  ...PROFILE_FRAMES,
  ...PROFILE_PATTERNS,
  ...PROFILE_EFFECTS,
  ...PROFILE_TITLES,
];

/**
 * Refreshes ALL_PROFILE_COSMETICS in-place when CMS publishes custom/edited profile banners.
 */
export function refreshAllProfileCosmetics(): void {
  ALL_PROFILE_COSMETICS.splice(
    0,
    ALL_PROFILE_COSMETICS.length,
    ...PROFILE_BANNERS,
    ...PROFILE_FRAMES,
    ...PROFILE_PATTERNS,
    ...PROFILE_EFFECTS,
    ...PROFILE_TITLES
  );
}

export function getProfileBannerSpec(id?: string | null): ProfileBannerSpec {
  return PROFILE_BANNERS.find((b) => b.id === id) ?? PROFILE_BANNERS[0];
}

export function getProfileFrameSpec(id?: string | null): ProfileFrameSpec {
  return PROFILE_FRAMES.find((f) => f.id === id) ?? PROFILE_FRAMES[0];
}

export function getProfilePatternSpec(id?: string | null): ProfilePatternSpec {
  return PROFILE_PATTERNS.find((p) => p.id === id) ?? PROFILE_PATTERNS[1];
}

export function getProfileEffectSpec(id?: string | null): ProfileEffectSpec {
  return PROFILE_EFFECTS.find((e) => e.id === id) ?? PROFILE_EFFECTS[1];
}

export function getProfileTitleSpec(id?: string | null): ProfileTitleSpec {
  return PROFILE_TITLES.find((t) => t.id === id) ?? PROFILE_TITLES[0];
}

export function getProfileCosmeticById(id: string): AnyProfileCosmeticSpec | undefined {
  return (
    PROFILE_BANNERS.find((item) => item.id === id) ??
    PROFILE_FRAMES.find((item) => item.id === id) ??
    PROFILE_PATTERNS.find((item) => item.id === id) ??
    PROFILE_EFFECTS.find((item) => item.id === id) ??
    PROFILE_TITLES.find((item) => item.id === id)
  );
}

export function isProfileCosmeticVisibleToPlayer(
  spec: AnyProfileCosmeticSpec,
  save: PlayerSaveState,
  equippedId?: string | null
): boolean {
  if (equippedId === spec.id || save.unlockedCosmetics?.includes(spec.id)) return true;
  if (spec.archived || spec.available === false) return false;
  return true;
}

export function evaluateSingleProfileCosmeticRule(spec: AnyProfileCosmeticSpec, save: PlayerSaveState): boolean {
  // Existing owners ALWAYS retain archived/unavailable profile cosmetics
  if (save.unlockedCosmetics?.includes(spec.id)) return true;
  // Non-owners cannot unlock archived or unavailable profile cosmetics
  if (spec.archived || spec.available === false) return false;
  if (spec.starterFree || spec.unlockRule.source === 'starter') return true;

  const defeated = save.defeatedNpcIds ?? [];
  const ach = save.unlockedAchievements ?? [];
  const uniqueCards = Object.keys(save.collection ?? {}).length;
  const matchesWon = save.stats?.matchesWon ?? 0;
  const packsOpened = save.stats?.packsOpened ?? 0;
  const pois = save.discoveredPois?.length ?? 0;
  const friendship = save.friendship ?? {};

  // Additional thematic alternates matching unlockHint descriptions
  switch (spec.id) {
    case 'banner_sugarcube_festival':
      if (defeated.includes('pinkie_pie') || packsOpened >= 5) return true;
      break;
    case 'banner_wonderbolts_sky':
      if (defeated.includes('rainbow_dash') || defeated.includes('spitfire')) return true;
      break;
    case 'banner_everfree_lanterns':
      if (save.unlockedLocations?.includes('everfree_forest') || defeated.includes('zecora') || defeated.includes('discord')) return true;
      break;
    case 'banner_canterlot_gala':
      if ((save.campaignChapter ?? 1) >= 3 || defeated.includes('princess_celestia')) return true;
      break;
    case 'banner_crystal_aurora':
      if (save.unlockedLocations?.includes('crystal_empire') || defeated.includes('princess_luna') || defeated.includes('princess_cadance')) return true;
      break;
    case 'banner_harmony_apex':
      if (save.explorerCompleted || uniqueCards >= 150 || matchesWon >= 10) return true;
      break;
    case 'frame_pegasus_wings':
      if (matchesWon >= 1 || (save.level ?? 1) >= 2) return true;
      break;
    case 'frame_crystal_prism':
      if (uniqueCards >= 50 || save.unlockedLocations?.includes('crystal_empire')) return true;
      break;
    case 'frame_alicorn_ascendant':
      if (save.explorerCompleted || ach.includes('ach-friendship-max') || (save.stats?.hardChallengeWins ?? 0) >= 1) return true;
      break;
    case 'diamonds':
      if ((save.level ?? 1) >= 2 || packsOpened >= 3) return true;
      break;
    case 'waves':
      if (pois >= 4 || (save.level ?? 1) >= 3) return true;
      break;
    case 'aurora':
      if (packsOpened >= 5 || (save.level ?? 1) >= 4 || save.unlockedLocations?.includes('crystal_empire')) return true;
      break;
    case 'petals':
      if ((friendship.fluttershy ?? 0) >= 100 || (save.level ?? 1) >= 4) return true;
      break;
    case 'title_friend_maker':
      if (matchesWon >= 1 || Object.values(friendship).some((pts) => pts >= 100) || (save.playerFriends?.length ?? 0) >= 1) return true;
      break;
    case 'title_wonderbolt_ace':
      if (defeated.includes('rainbow_dash') || defeated.includes('spitfire')) return true;
      break;
    case 'title_crystal_guardian':
      if (defeated.includes('princess_luna') || defeated.includes('princess_cadance')) return true;
      break;
    case 'title_champion_equestria':
      if (save.explorerCompleted || matchesWon >= 10) return true;
      break;
  }

  const rule = spec.unlockRule;
  const req = rule.requiredCount ?? 1;
  switch (rule.source) {
    case 'level':
      return (save.level ?? 1) >= req;
    case 'wins':
      return matchesWon >= req;
    case 'packs':
      return packsOpened >= req;
    case 'poi':
      return pois >= req;
    case 'collection':
      return uniqueCards >= req;
    case 'achievement':
      return Boolean(rule.targetId && ach.includes(rule.targetId));
    case 'npc_defeat':
      return Boolean(rule.targetId && defeated.includes(rule.targetId));
    case 'location':
      return Boolean(rule.targetId && save.unlockedLocations?.includes(rule.targetId as PlayerSaveState['currentLocation']));
    case 'explorer':
      return Boolean(save.explorerCompleted);
    case 'friendship':
      return Boolean(rule.targetId && (friendship[rule.targetId] ?? 0) >= Math.max(0, (req - 1) * 100));
    default:
      return false;
  }
}

export function isProfileCosmeticUnlocked(id: string, save: PlayerSaveState): boolean {
  const spec = getProfileCosmeticById(id);
  if (!spec) return false;
  return evaluateSingleProfileCosmeticRule(spec, save);
}

export function normalizeProfileCustomization(
  raw: Partial<ProfileCustomization> | undefined | null,
  save: PlayerSaveState
): ProfileCustomization {
  const validEffects = new Set(['none', 'shimmer', 'sparkles', 'aurora', 'petals']);
  const validPatterns = new Set(['none', 'starfield', 'filigree', 'diamonds', 'waves']);
  const validPlacements = new Set(['below_name', 'above_name', 'badge']);
  const validPositions = new Set(['left', 'center', 'right']);

  const candidateBanner = typeof raw?.bannerId === 'string' ? raw.bannerId : DEFAULT_PROFILE_CUSTOMIZATION.bannerId;
  const candidateFrame = typeof raw?.frameId === 'string' ? raw.frameId : DEFAULT_PROFILE_CUSTOMIZATION.frameId;
  const candidateTitle = typeof raw?.titleId === 'string' ? raw.titleId : DEFAULT_PROFILE_CUSTOMIZATION.titleId;
  const candidateEffect =
    typeof raw?.bannerEffect === 'string' && validEffects.has(raw.bannerEffect)
      ? (raw.bannerEffect as ProfileCustomization['bannerEffect'])
      : DEFAULT_PROFILE_CUSTOMIZATION.bannerEffect;
  const candidatePattern =
    typeof raw?.bannerPattern === 'string' && validPatterns.has(raw.bannerPattern)
      ? (raw.bannerPattern as ProfileCustomization['bannerPattern'])
      : DEFAULT_PROFILE_CUSTOMIZATION.bannerPattern;

  const unlockedAch = new Set(save.unlockedAchievements ?? []);
  const featuredAchievementIds = Array.isArray(raw?.featuredAchievementIds)
    ? Array.from(new Set(raw.featuredAchievementIds.filter((id) => typeof id === 'string' && unlockedAch.has(id)))).slice(0, 4)
    : [];

  const featuredCardIds = Array.isArray(raw?.featuredCardIds)
    ? Array.from(new Set(raw.featuredCardIds.filter((id) => typeof id === 'string' && (save.collection?.[id] ?? 0) > 0))).slice(0, 4)
    : [];

  const candidateDeckId =
    typeof raw?.featuredDeckId === 'string' && save.decks?.some((d) => d.id === raw.featuredDeckId)
      ? raw.featuredDeckId
      : save.activeDeckId && save.decks?.some((d) => d.id === save.activeDeckId)
        ? save.activeDeckId
        : null;

  const cleanBio =
    typeof raw?.bio === 'string'
      ? raw.bio.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';

  return {
    bannerId: isProfileCosmeticUnlocked(candidateBanner, save)
      ? candidateBanner
      : DEFAULT_PROFILE_CUSTOMIZATION.bannerId,
    frameId: isProfileCosmeticUnlocked(candidateFrame, save)
      ? candidateFrame
      : DEFAULT_PROFILE_CUSTOMIZATION.frameId,
    titleId: isProfileCosmeticUnlocked(candidateTitle, save)
      ? candidateTitle
      : DEFAULT_PROFILE_CUSTOMIZATION.titleId,
    bannerEffect: isProfileCosmeticUnlocked(candidateEffect, save)
      ? candidateEffect
      : DEFAULT_PROFILE_CUSTOMIZATION.bannerEffect,
    bannerPattern: isProfileCosmeticUnlocked(candidatePattern, save)
      ? candidatePattern
      : DEFAULT_PROFILE_CUSTOMIZATION.bannerPattern,
    titlePlacement:
      typeof raw?.titlePlacement === 'string' && validPlacements.has(raw.titlePlacement)
        ? (raw.titlePlacement as ProfileCustomization['titlePlacement'])
        : DEFAULT_PROFILE_CUSTOMIZATION.titlePlacement,
    avatarPosition:
      typeof raw?.avatarPosition === 'string' && validPositions.has(raw.avatarPosition)
        ? (raw.avatarPosition as ProfileCustomization['avatarPosition'])
        : DEFAULT_PROFILE_CUSTOMIZATION.avatarPosition,
    featuredAchievementIds,
    featuredCardIds,
    featuredDeckId: candidateDeckId,
    bio: cleanBio,
  };
}

export function normalizeSocialPrivacySettings(raw: Partial<SocialPrivacySettings> | undefined | null): SocialPrivacySettings {
  const vis = raw?.profileVisibility;
  const req = raw?.allowFriendRequests;
  return {
    showOnlineStatus: typeof raw?.showOnlineStatus === 'boolean' ? raw.showOnlineStatus : DEFAULT_SOCIAL_PRIVACY.showOnlineStatus,
    profileVisibility: vis === 'friends' || vis === 'private' ? vis : 'public',
    allowFriendRequests: req === 'none' ? 'none' : 'everyone',
  };
}
