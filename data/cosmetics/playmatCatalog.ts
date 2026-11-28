import type { PlayerSaveState } from '../../types/rpg.ts';

export type PlaymatRarity = 'Starter' | 'Rare' | 'Epic' | 'Legendary';

export type PlaymatUnlockRuleType =
  | 'starter'
  | 'main_story'
  | 'side_quest'
  | 'event'
  | 'limited_event'
  | 'achievement'
  | 'milestone'
  | 'developer_grant'
  | 'bits';

export interface PlaymatSpec {
  id: string;
  name: string;
  theme: string;
  rarity: PlaymatRarity;
  description: string;
  /** Full-resolution artwork path/URL, or null for the built-in woven lavender-orchid classic surface */
  artworkUrl: string | null;
  /** Lightweight thumbnail URL for gallery cards (defaults to artworkUrl when omitted) */
  thumbnailUrl?: string | null;
  /** True for the built-in default woven playmat that every account always owns */
  isDefault?: boolean;
  /** Automatically unlocked for all players when available */
  starterFree: boolean;
  /** Controls whether non-owners can see/unlock/select this playmat */
  available: boolean;
  /** Preserves existing ownership while hiding from unowned new unlocks */
  archived?: boolean;
  unlockRuleType: PlaymatUnlockRuleType;
  unlockHint: string;
  requiredChapter?: number;
  requiredQuestId?: string;
  requiredAchievementId?: string;
  requiredLevel?: number;
  requiredWins?: number;
  eventTag?: string;
  bitsCost?: number;
  /** CSS object-position focal alignment for responsive framing */
  objectPosition: string;
  /** Subtle surface contrast veil so live cards & text stay crisp across all themes */
  surfaceOverlayTint: string;
  /** Accent border/highlight color harmonized with the artwork palette */
  accentColor: string;
  /** Fallback gradient background while image loads or if image fails */
  fallbackGradient: string;
  /** True if created in Developer CMS */
  isCustom?: boolean;
}

export const PLAYMAT_UNLOCK_RULE_LABELS: Record<PlaymatUnlockRuleType, string> = {
  starter: 'Starter / Free',
  main_story: 'Story / Main Quest',
  side_quest: 'Side Quest Reward',
  achievement: 'Achievement Reward',
  milestone: 'Player Milestone',
  event: 'Special Event',
  limited_event: 'Limited-Time Event',
  developer_grant: 'Developer-Granted Reward',
  bits: 'Bits Boutique',
};

export const DEFAULT_PLAYMAT_ID = 'playmat_equestria_classic';

export const PLAYMAT_CATALOG: PlaymatSpec[] = [
  {
    id: DEFAULT_PLAYMAT_ID,
    name: 'Equestria Harmony Classic',
    theme: 'Woven Lavender Orchid',
    rarity: 'Starter',
    description:
      'The signature pastel lavender-orchid woven neoprene battle mat with Harmony ribbon flourishes and stitched plum edges.',
    artworkUrl: null,
    thumbnailUrl: null,
    isDefault: true,
    starterFree: true,
    available: true,
    archived: false,
    unlockRuleType: 'starter',
    unlockHint: 'Default Playmat — Unlocked for all players',
    objectPosition: '50% 50%',
    surfaceOverlayTint: 'rgba(42, 18, 60, 0.14)',
    accentColor: '#d99ce8',
    fallbackGradient: 'linear-gradient(135deg, #6d4588 0%, #a572bc 52%, #d5a5de 100%)',
  },
  {
    id: 'playmat_daybreak_ponyville',
    name: 'Daybreak in Ponyville',
    theme: 'Ponyville Daybreak',
    rarity: 'Rare',
    description:
      'A radiant morning across Ponyville featuring Sugarcube Corner, Sweet Apple orchards, twin rainbows, and Canterlot gleaming on the mountainside.',
    artworkUrl: '/assets/aistudio/619885092_1795295392134018_6ce719f2.jpg',
    thumbnailUrl: '/assets/aistudio/619885092_1795295392134018_6ce719f2.jpg',
    starterFree: true,
    available: true,
    archived: false,
    unlockRuleType: 'starter',
    unlockHint: 'Included in the Equestria Playmat Collection',
    objectPosition: '50% 48%',
    surfaceOverlayTint: 'rgba(34, 22, 64, 0.24)',
    accentColor: '#f472b6',
    fallbackGradient: 'linear-gradient(135deg, #5691d4 0%, #c084fc 50%, #4ade80 100%)',
  },
  {
    id: 'playmat_hearths_warming_night',
    name: "Hearth's Warming Night",
    theme: "Hearth's Warming Eve",
    rarity: 'Epic',
    description:
      "Snowy Ponyville cottages, glowing Hearth's Warming pines, emerald northern auroras, and a frost-crowned Canterlot framed in holly trim.",
    artworkUrl: '/assets/aistudio/419682197_1795295398893879_679c680b.jpg',
    thumbnailUrl: '/assets/aistudio/419682197_1795295398893879_679c680b.jpg',
    starterFree: true,
    available: true,
    archived: false,
    unlockRuleType: 'starter',
    unlockHint: 'Included in the Equestria Playmat Collection',
    objectPosition: '50% 46%',
    surfaceOverlayTint: 'rgba(12, 26, 54, 0.26)',
    accentColor: '#38bdf8',
    fallbackGradient: 'linear-gradient(135deg, #0b2545 0%, #1d5b8a 52%, #7dd3fc 100%)',
  },
  {
    id: 'playmat_starlight_canterlot',
    name: 'Starlight Over Canterlot',
    theme: 'Canterlot Twilight',
    rarity: 'Legendary',
    description:
      'A shimmering cosmic aurora sweeping behind Canterlot Castle under midnight stars, trimmed with stitched royal plum borders and horseshoe filigree.',
    artworkUrl: '/assets/aistudio/88581133_1795295382387521_e3e515f4.jpg',
    thumbnailUrl: '/assets/aistudio/88581133_1795295382387521_e3e515f4.jpg',
    starterFree: true,
    available: true,
    archived: false,
    unlockRuleType: 'starter',
    unlockHint: 'Included in the Equestria Playmat Collection',
    objectPosition: '50% 44%',
    surfaceOverlayTint: 'rgba(18, 12, 46, 0.24)',
    accentColor: '#c084fc',
    fallbackGradient: 'linear-gradient(135deg, #1b103f 0%, #58287f 52%, #2dd4bf 100%)',
  },
  // ============================================================================
  // 10 UNLOCKABLE GLOBAL PLAYMAT COLLECTION BACKGROUNDS
  // ============================================================================
  {
    id: 'playmat_everfree_bridge_expedition',
    name: 'Forest Bridge Expedition',
    theme: 'Wilderness Trail',
    rarity: 'Epic',
    description:
      'A mossy woodland trail leading to a wooden rope bridge above a rushing waterfall river, with ancient stone castle ruins perched on misty mountain cliffs.',
    artworkUrl: '/assets/aistudio/1008722968_1795379612008108_3541d9a9.jpg',
    thumbnailUrl: '/assets/aistudio/1008722968_1795379612008108_3541d9a9.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'main_story',
    unlockHint: 'Story Progression Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 48%',
    surfaceOverlayTint: 'rgba(14, 24, 28, 0.28)',
    accentColor: '#4ade80',
    fallbackGradient: 'linear-gradient(135deg, #1b3a2d 0%, #3d6b5e 52%, #7cc4d9 100%)',
  },
  {
    id: 'playmat_rainbow_cloud_citadel',
    name: 'Rainbow Cloud Citadel',
    theme: 'Sky Kingdom',
    rarity: 'Legendary',
    description:
      'A winged white-and-gold castle perched atop pastel clouds, surrounded by glowing rainbows, cascading rainbow waterfalls, floating islands, and a sparkling cloud-stone walkway.',
    artworkUrl: '/assets/aistudio/548005417_1795379217078406_be8a4a9d.jpg',
    thumbnailUrl: '/assets/aistudio/548005417_1795379217078406_be8a4a9d.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'achievement',
    unlockHint: 'Achievement Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 46%',
    surfaceOverlayTint: 'rgba(34, 22, 58, 0.24)',
    accentColor: '#f472b6',
    fallbackGradient: 'linear-gradient(135deg, #8b7ec8 0%, #f3a6c8 50%, #93c5fd 100%)',
  },
  {
    id: 'playmat_ponyville_festival_square',
    name: 'Ponyville Festival Square',
    theme: 'Village Market',
    rarity: 'Rare',
    description:
      'A sunlit village square strung with colorful bunting flags, thatched cottages, a gem boutique stall, blooming flowerbeds, a cupcake stand with balloons, and an apple cart.',
    artworkUrl: '/assets/aistudio/29815677_1795379537842638_43d1ed3c.jpg',
    thumbnailUrl: '/assets/aistudio/29815677_1795379537842638_43d1ed3c.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'side_quest',
    unlockHint: 'Side Quest Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 50%',
    surfaceOverlayTint: 'rgba(28, 22, 46, 0.28)',
    accentColor: '#fbbf24',
    fallbackGradient: 'linear-gradient(135deg, #38bdf8 0%, #86efac 52%, #fb923c 100%)',
  },
  {
    id: 'playmat_cosmic_starlight_nebula',
    name: 'Cosmic Starlight Nebula',
    theme: 'Celestial Cosmos',
    rarity: 'Legendary',
    description:
      'A pastel starry sky featuring a crescent moon draped in golden stars, ringed planets, glowing pegasus constellations, shooting stars, and a swirling rainbow galaxy.',
    artworkUrl: '/assets/aistudio/859871372_1795379348414632_ee77d26e.jpg',
    thumbnailUrl: '/assets/aistudio/859871372_1795379348414632_ee77d26e.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'event',
    unlockHint: 'Special Event Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 48%',
    surfaceOverlayTint: 'rgba(18, 12, 44, 0.24)',
    accentColor: '#c084fc',
    fallbackGradient: 'linear-gradient(135deg, #2e1065 0%, #6d28d9 52%, #f472b6 100%)',
  },
  {
    id: 'playmat_crystal_cavern_sanctuary',
    name: 'Crystal Cavern Sanctuary',
    theme: 'Subterranean Grotto',
    rarity: 'Epic',
    description:
      'An illuminated underground cavern brimming with violet, sapphire, and golden crystal clusters, glowing mushrooms, a flowing turquoise stream, and a distant cave castle.',
    artworkUrl: '/assets/aistudio/367961774_1795379137701797_4fd99f31.jpg',
    thumbnailUrl: '/assets/aistudio/367961774_1795379137701797_4fd99f31.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'milestone',
    unlockHint: 'Player Milestone Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 48%',
    surfaceOverlayTint: 'rgba(10, 16, 36, 0.26)',
    accentColor: '#22d3ee',
    fallbackGradient: 'linear-gradient(135deg, #0f172a 0%, #3b1d6a 52%, #06b6d4 100%)',
  },
  {
    id: 'playmat_storybook_koi_village',
    name: 'Storybook Koi Pond Village',
    theme: 'Enchanted Meadow',
    rarity: 'Rare',
    description:
      'A vine-bordered sunlit meadow village with a treehouse cottage, apple and mushroom homes, an arched bridge over lily-filled koi ponds, and a distant castle under a rainbow.',
    artworkUrl: '/assets/aistudio/622119321_1795378977630722_88a1c8d4.jpg',
    thumbnailUrl: '/assets/aistudio/622119321_1795378977630722_88a1c8d4.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'side_quest',
    unlockHint: 'Side Quest Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 50%',
    surfaceOverlayTint: 'rgba(18, 30, 44, 0.26)',
    accentColor: '#38bdf8',
    fallbackGradient: 'linear-gradient(135deg, #38bdf8 0%, #4ade80 54%, #a78bfa 100%)',
  },
  {
    id: 'playmat_dreamscape_rainbow_road',
    name: 'Dreamscape Rainbow Road',
    theme: 'Starlight Clouds',
    rarity: 'Legendary',
    description:
      'A pastel twilight cloudscape with a star-strung crescent moon, crystal-framed clouds, a sweeping rainbow bridge, cloud waterfalls beneath a castle, and sparkling constellations.',
    artworkUrl: '/assets/aistudio/669553223_1795379438246162_a2c3d54f.jpg',
    thumbnailUrl: '/assets/aistudio/669553223_1795379438246162_a2c3d54f.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'limited_event',
    unlockHint: 'Limited-Time Event Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 48%',
    surfaceOverlayTint: 'rgba(26, 16, 52, 0.24)',
    accentColor: '#f9a8d4',
    fallbackGradient: 'linear-gradient(135deg, #3b1d6a 0%, #a855f7 52%, #fbcfe8 100%)',
  },
  {
    id: 'playmat_frostpeak_winter_valley',
    name: 'Frostpeak Winter Valley',
    theme: 'Alpine Frost',
    rarity: 'Epic',
    description:
      'An icicle-framed snowy alpine valley with snow-laden pine trees, jagged mountain peaks, glowing blue winter mushrooms, and an ice castle beneath a bright sun and rainbow.',
    artworkUrl: '/assets/aistudio/84228393_1795379060162200_10822d57.jpg',
    thumbnailUrl: '/assets/aistudio/84228393_1795379060162200_10822d57.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'event',
    unlockHint: 'Special Event Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 46%',
    surfaceOverlayTint: 'rgba(14, 28, 52, 0.26)',
    accentColor: '#7dd3fc',
    fallbackGradient: 'linear-gradient(135deg, #1e3a5f 0%, #60a5fa 52%, #e0f2fe 100%)',
  },
  {
    id: 'playmat_aurora_enchanted_woodland',
    name: 'Aurora Enchanted Woodland',
    theme: 'Twilight Grove',
    rarity: 'Epic',
    description:
      'A vine-framed twilight woodland with lantern-lit treehouses, pink and emerald trees, a flower-lamped stream bridge, a cliffside waterfall castle, and northern lights overhead.',
    artworkUrl: '/assets/aistudio/813217018_1795378665560158_c68bcd0a.jpg',
    thumbnailUrl: '/assets/aistudio/813217018_1795378665560158_c68bcd0a.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'milestone',
    unlockHint: 'Player Milestone Reward — Unlock condition configurable in Developer Mode.',
    objectPosition: '50% 46%',
    surfaceOverlayTint: 'rgba(14, 18, 42, 0.26)',
    accentColor: '#34d399',
    fallbackGradient: 'linear-gradient(135deg, #1e1b4b 0%, #0f766e 52%, #c084fc 100%)',
  },
  {
    id: 'playmat_sunlit_meadow_crossing',
    name: 'Sunlit Rainbow Meadow Crossing',
    theme: 'Countryside Horizon',
    rarity: 'Rare',
    description:
      'A vine-bordered sunlit countryside panorama with rolling green hills, wildflowers, glowing mushrooms, an arched flower-lamp bridge over a clear creek, and a distant castle under a full rainbow.',
    artworkUrl: '/assets/aistudio/558902943_1795378841440213_15254efc.jpg',
    thumbnailUrl: '/assets/aistudio/558902943_1795378841440213_15254efc.jpg',
    starterFree: false,
    available: true,
    archived: false,
    unlockRuleType: 'developer_grant',
    unlockHint: 'Developer-Granted Reward — Assign an unlock requirement or grant in Developer Mode.',
    objectPosition: '50% 48%',
    surfaceOverlayTint: 'rgba(20, 32, 46, 0.26)',
    accentColor: '#a3e635',
    fallbackGradient: 'linear-gradient(135deg, #38bdf8 0%, #86efac 52%, #fde047 100%)',
  },
];

export const BATCH_10_PLAYMAT_IDS = [
  'playmat_everfree_bridge_expedition',
  'playmat_rainbow_cloud_citadel',
  'playmat_ponyville_festival_square',
  'playmat_cosmic_starlight_nebula',
  'playmat_crystal_cavern_sanctuary',
  'playmat_storybook_koi_village',
  'playmat_dreamscape_rainbow_road',
  'playmat_frostpeak_winter_valley',
  'playmat_aurora_enchanted_woodland',
  'playmat_sunlit_meadow_crossing',
] as const;

export function getDefaultPlaymatSpec(): PlaymatSpec {
  return PLAYMAT_CATALOG.find((p) => p.id === DEFAULT_PLAYMAT_ID) ?? PLAYMAT_CATALOG[0];
}

export function getPlaymatSpec(id?: string | null): PlaymatSpec {
  if (!id) return getDefaultPlaymatSpec();
  return PLAYMAT_CATALOG.find((p) => p.id === id) ?? getDefaultPlaymatSpec();
}

export function findPlaymatSpec(id?: string | null): PlaymatSpec | undefined {
  if (!id) return undefined;
  return PLAYMAT_CATALOG.find((p) => p.id === id);
}

export function isPlaymatId(id?: string | null): boolean {
  return Boolean(id && PLAYMAT_CATALOG.some((p) => p.id === id));
}

export function getStarterPlaymatIds(): string[] {
  return PLAYMAT_CATALOG.filter((p) => p.isDefault || (p.starterFree && p.available && !p.archived)).map(
    (p) => p.id
  );
}

export function isPlaymatUnlocked(
  playmatId: string,
  save?: Pick<
    PlayerSaveState,
    'unlockedCosmetics' | 'completedQuests' | 'unlockedAchievements' | 'level' | 'stats' | 'campaignChapter'
  > | null
): boolean {
  const spec = findPlaymatSpec(playmatId);
  if (!spec) return false;
  if (spec.isDefault) return true;
  // Permanent account ownership ALWAYS survives archiving or availability toggles
  if (save?.unlockedCosmetics?.includes(spec.id)) return true;
  if (spec.archived || !spec.available) return false;
  if (spec.starterFree || spec.unlockRuleType === 'starter') return true;
  if (!save) return false;
  if (
    spec.unlockRuleType === 'main_story' &&
    typeof spec.requiredChapter === 'number' &&
    spec.requiredChapter > 0 &&
    (save.campaignChapter ?? 1) >= spec.requiredChapter
  ) {
    return true;
  }
  if (spec.requiredQuestId && save.completedQuests?.includes(spec.requiredQuestId)) {
    return true;
  }
  if (spec.requiredAchievementId && save.unlockedAchievements?.includes(spec.requiredAchievementId)) {
    return true;
  }
  if (spec.unlockRuleType === 'milestone') {
    const levelOk = !spec.requiredLevel || (save.level ?? 1) >= spec.requiredLevel;
    const winsOk = !spec.requiredWins || (save.stats?.matchesWon ?? 0) >= spec.requiredWins;
    if ((spec.requiredLevel || spec.requiredWins) && levelOk && winsOk) {
      return true;
    }
  }
  return false;
}

export function canEquipPlaymat(playmatId: string, save: PlayerSaveState): boolean {
  const spec = findPlaymatSpec(playmatId);
  if (!spec) return false;
  if (spec.isDefault) return true;
  return isPlaymatUnlocked(playmatId, save);
}

/**
 * Safely resolves an equipped playmat ID to a valid playable playmat.
 * Falls back to the default playmat if missing, deleted, or unowned.
 */
export function resolveEffectivePlaymatId(
  requestedId?: string | null,
  save?: PlayerSaveState | null
): string {
  if (!requestedId) return DEFAULT_PLAYMAT_ID;
  const spec = findPlaymatSpec(requestedId);
  if (!spec) return DEFAULT_PLAYMAT_ID;
  if (save) {
    return isPlaymatUnlocked(spec.id, save) ? spec.id : DEFAULT_PLAYMAT_ID;
  }
  // When resolving an opponent's public playmat ID in battle, accept any catalog entry (including archived ones owned by them)
  return spec.id;
}

const NPC_PLAYMAT_MAP: Record<string, string> = {
  princess_luna: 'playmat_starlight_canterlot',
  princess_celestia: 'playmat_starlight_canterlot',
  starlight_glimmer: 'playmat_starlight_canterlot',
  trixie: 'playmat_starlight_canterlot',
  discord: 'playmat_starlight_canterlot',
  princess_cadance: 'playmat_hearths_warming_night',
  shining_armor: 'playmat_hearths_warming_night',
  rarity: 'playmat_hearths_warming_night',
  zecora: 'playmat_hearths_warming_night',
  twilight_sparkle: 'playmat_daybreak_ponyville',
  pinkie_pie: 'playmat_daybreak_ponyville',
  applejack: 'playmat_daybreak_ponyville',
  fluttershy: 'playmat_daybreak_ponyville',
  rainbow_dash: 'playmat_daybreak_ponyville',
  spike: DEFAULT_PLAYMAT_ID,
};

export function getNpcPlaymatId(npcId?: string | null): string {
  if (!npcId) return DEFAULT_PLAYMAT_ID;
  const mapped = NPC_PLAYMAT_MAP[npcId];
  if (mapped && findPlaymatSpec(mapped)) return mapped;
  return DEFAULT_PLAYMAT_ID;
}

// ============================================================================
// LIGHTWEIGHT IN-MEMORY PLAYMAT IMAGE PRELOADER / CACHE
// ============================================================================

const preloadedImageUrls = new Set<string>();
const inflightPreloads = new Map<string, Promise<void>>();

export function preloadPlaymatArtwork(playmatId?: string | null): Promise<void> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }
  const spec = getPlaymatSpec(playmatId);
  const url = spec.artworkUrl;
  if (!url || preloadedImageUrls.has(url)) {
    return Promise.resolve();
  }
  const existing = inflightPreloads.get(url);
  if (existing) return existing;

  const p = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      preloadedImageUrls.add(url);
      inflightPreloads.delete(url);
      resolve();
    };
    img.onerror = () => {
      inflightPreloads.delete(url);
      resolve();
    };
    img.src = url;
  });
  inflightPreloads.set(url, p);
  return p;
}
