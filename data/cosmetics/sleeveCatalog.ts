export type SleeveRarity = 'Starter' | 'Rare' | 'Epic' | 'Legendary';

export type SleeveMotif =
  | 'velvet_compass'
  | 'library_arch'
  | 'orchard_barn'
  | 'frosting_confetti'
  | 'willow_trellis'
  | 'quilted_couture'
  | 'wonderbolt_chevron'
  | 'stained_sunburst'
  | 'lunar_phases'
  | 'arcane_totem'
  | 'chaos_warp'
  | 'crusader_shield'
  | 'crystal_mosaic'
  | 'astrolabe_map'
  | 'tournament_laurel'
  | 'alicorn_sovereign'
  | 'char_victory_twilight'
  | 'char_victory_rainbow'
  | 'char_victory_applejack'
  | 'char_victory_fluttershy'
  | 'char_victory_pinkie'
  | 'char_victory_rarity'
  | 'char_victory_spike';

export type SleeveCategory = 'standard' | 'character_victory';

export interface CardSleeveSpec {
  id: string;
  name: string;
  rarity: SleeveRarity;
  category?: SleeveCategory;
  characterId?: string;
  characterName?: string;
  assetPath?: string;
  imageCropScale?: number;
  theme: string;
  motif: SleeveMotif;
  frameStyle: string;
  emblemType: string;
  designSignature: string;
  description: string;
  unlockHint: string;
  starterFree?: boolean;
  available?: boolean;
  archived?: boolean;
  imageUrl?: string | null;
  palette: {
    base: string;
    secondary: string;
    accent: string;
    trim: string;
    glow: string;
  };
}

export const STARTER_SLEEVE_ID = 'Harmony Velvet Sleeve';

export const SLEEVE_CATALOG: CardSleeveSpec[] = [
  {
    id: 'Harmony Velvet Sleeve',
    name: 'Harmony Velvet Sleeve',
    rarity: 'Starter',
    theme: 'Ponyville Archive',
    motif: 'velvet_compass',
    frameStyle: 'corner_studs',
    emblemType: 'six_point_harmony_star',
    designSignature: 'velvet_compass::corner_studs::six_point_harmony_star',
    description: 'Deep twilight velvet card back embossed with the six-point Harmony compass.',
    unlockHint: 'Unlocked from the start for every new Archivist.',
    starterFree: true,
    palette: {
      base: '#1e164a',
      secondary: '#110c2e',
      accent: '#fbbf24',
      trim: '#fde68a',
      glow: 'rgba(251, 191, 36, 0.35)',
    },
  },
  {
    id: 'Twilight Starlight Sleeve',
    name: 'Twilight Starlight Sleeve',
    rarity: 'Rare',
    theme: "Twilight's Castle",
    motif: 'library_arch',
    frameStyle: 'gothic_bookshelf',
    emblemType: 'open_tome_spark',
    designSignature: 'library_arch::gothic_bookshelf::open_tome_spark',
    description: "Crystalline castle archway framing Twilight's radiant open grimoire and starlight quill.",
    unlockHint: 'Complete Chapter 1 or defeat Twilight Sparkle.',
    palette: {
      base: '#3b1c6e',
      secondary: '#1b1140',
      accent: '#f472b6',
      trim: '#c4b5fd',
      glow: 'rgba(196, 181, 253, 0.4)',
    },
  },
  {
    id: 'Sweet Apple Harvest Sleeve',
    name: 'Sweet Apple Harvest Sleeve',
    rarity: 'Rare',
    theme: 'Sweet Apple Acres',
    motif: 'orchard_barn',
    frameStyle: 'braided_lasso',
    emblemType: 'crimson_apple_crest',
    designSignature: 'orchard_barn::braided_lasso::crimson_apple_crest',
    description: 'Warm cedar barn slats bordered by braided orchard rope and a polished Crimson Gala emblem.',
    unlockHint: 'Defeat Applejack or reach Friendship Lv.3 with her.',
    palette: {
      base: '#7c2d12',
      secondary: '#431407',
      accent: '#fbbf24',
      trim: '#fdba74',
      glow: 'rgba(251, 146, 60, 0.38)',
    },
  },
  {
    id: 'Sugarcube Party Confetti Sleeve',
    name: 'Sugarcube Party Confetti Sleeve',
    rarity: 'Rare',
    theme: 'Sugarcube Corner',
    motif: 'frosting_confetti',
    frameStyle: 'scalloped_awning',
    emblemType: 'balloon_trio_seal',
    designSignature: 'frosting_confetti::scalloped_awning::balloon_trio_seal',
    description: 'Scalloped bakery icing canopy showered with swirling ribbons and Pinkie Pie balloon crests.',
    unlockHint: 'Defeat Pinkie Pie or open 8 Booster Packs.',
    palette: {
      base: '#9d174d',
      secondary: '#500724',
      accent: '#38bdf8',
      trim: '#f9a8d4',
      glow: 'rgba(244, 114, 182, 0.42)',
    },
  },
  {
    id: 'Fluttershy Meadow Sanctuary Sleeve',
    name: 'Fluttershy Meadow Sanctuary Sleeve',
    rarity: 'Rare',
    theme: "Fluttershy's Cottage",
    motif: 'willow_trellis',
    frameStyle: 'botanical_vines',
    emblemType: 'monarch_butterflies',
    designSignature: 'willow_trellis::botanical_vines::monarch_butterflies',
    description: 'Woven willow leaf lattice sheltering three golden-winged meadow butterflies.',
    unlockHint: 'Defeat Fluttershy or reach Friendship Lv.3 with her.',
    palette: {
      base: '#065f46',
      secondary: '#042f2e',
      accent: '#fef08a',
      trim: '#6ee7b7',
      glow: 'rgba(52, 211, 153, 0.38)',
    },
  },
  {
    id: 'Carousel Couture Sapphire Sleeve',
    name: 'Carousel Couture Sapphire Sleeve',
    rarity: 'Rare',
    theme: 'Carousel Boutique',
    motif: 'quilted_couture',
    frameStyle: 'pearl_stitching',
    emblemType: 'tri_diamond_gems',
    designSignature: 'quilted_couture::pearl_stitching::tri_diamond_gems',
    description: 'Haute-couture diamond-tufted silk set with pearl piping and three faceted sapphires.',
    unlockHint: 'Defeat Rarity or save 2 legal custom decks.',
    palette: {
      base: '#1e3a8a',
      secondary: '#0f172a',
      accent: '#67e8f9',
      trim: '#e0e7ff',
      glow: 'rgba(56, 189, 248, 0.4)',
    },
  },
  {
    id: 'Wonderbolt Wing Sleeve',
    name: 'Wonderbolt Wing Sleeve',
    rarity: 'Rare',
    theme: 'Cloudsdale Skyways',
    motif: 'wonderbolt_chevron',
    frameStyle: 'aerodynamic_stripes',
    emblemType: 'winged_bolt_insignia',
    designSignature: 'wonderbolt_chevron::aerodynamic_stripes::winged_bolt_insignia',
    description: 'Supersonic cobalt flight chevrons crowned with the golden Wonderbolt Winged Bolt.',
    unlockHint: 'Complete Chapter 2 or defeat Rainbow Dash.',
    palette: {
      base: '#0369a1',
      secondary: '#082f49',
      accent: '#facc15',
      trim: '#7dd3fc',
      glow: 'rgba(14, 165, 233, 0.44)',
    },
  },
  {
    id: 'Canterlot Solar Crest Sleeve',
    name: 'Canterlot Solar Crest Sleeve',
    rarity: 'Epic',
    theme: 'Canterlot Royal Citadel',
    motif: 'stained_sunburst',
    frameStyle: 'cathedral_spire',
    emblemType: 'radiant_sun_medallion',
    designSignature: 'stained_sunburst::cathedral_spire::radiant_sun_medallion',
    description: 'Lead-lined Canterlot stained-glass dome casting crimson and gold rays around the Royal Sun.',
    unlockHint: 'Pass Princess Celestia’s Chapter 2 Trial or claim Canterlot Scrolls quest.',
    palette: {
      base: '#78350f',
      secondary: '#291509',
      accent: '#fde047',
      trim: '#fed7aa',
      glow: 'rgba(245, 158, 11, 0.44)',
    },
  },
  {
    id: 'Lunar Eclipse Sleeve',
    name: 'Lunar Eclipse Sleeve',
    rarity: 'Epic',
    theme: 'Nightmare Night Watch',
    motif: 'lunar_phases',
    frameStyle: 'celestial_filigree',
    emblemType: 'crescent_moon_eclipse',
    designSignature: 'lunar_phases::celestial_filigree::crescent_moon_eclipse',
    description: 'Deep indigo night sky charting waxing & waning moons around Luna’s silver crescent.',
    unlockHint: 'Complete Chapter 3 or defeat Princess Luna.',
    palette: {
      base: '#1e1b4b',
      secondary: '#09091f',
      accent: '#a5b4fc',
      trim: '#c084fc',
      glow: 'rgba(129, 140, 248, 0.45)',
    },
  },
  {
    id: 'Everfree Arcane Potion Sleeve',
    name: 'Everfree Arcane Potion Sleeve',
    rarity: 'Rare',
    theme: 'Everfree Sanctuary',
    motif: 'arcane_totem',
    frameStyle: 'twisted_brambles',
    emblemType: 'alchemy_cauldron_sigil',
    designSignature: 'arcane_totem::twisted_brambles::alchemy_cauldron_sigil',
    description: 'Carved wooden totem rings entwined with glowing vines and Zecora’s alchemy cauldron.',
    unlockHint: 'Defeat Zecora or complete Everfree Remedies quest.',
    palette: {
      base: '#134e4a',
      secondary: '#04201f',
      accent: '#2dd4bf',
      trim: '#a7f3d0',
      glow: 'rgba(45, 212, 191, 0.4)',
    },
  },
  {
    id: 'Chaos Draconequus Grid Sleeve',
    name: 'Chaos Draconequus Grid Sleeve',
    rarity: 'Epic',
    theme: 'Rainbow Falls',
    motif: 'chaos_warp',
    frameStyle: 'mismatched_checker',
    emblemType: 'floating_umbrella_spiral',
    designSignature: 'chaos_warp::mismatched_checker::floating_umbrella_spiral',
    description: 'Bent reality checkerboard warping around Discord’s upside-down parasol and snapping sigil.',
    unlockHint: 'Defeat Discord at Rainbow Falls.',
    palette: {
      base: '#44403c',
      secondary: '#1c1917',
      accent: '#ef4444',
      trim: '#fbbf24',
      glow: 'rgba(239, 68, 68, 0.42)',
    },
  },
  {
    id: 'Cutie Mark Crusaders Shield Sleeve',
    name: 'Cutie Mark Crusaders Shield Sleeve',
    rarity: 'Rare',
    theme: 'Crusader Clubhouse',
    motif: 'crusader_shield',
    frameStyle: 'timber_planks',
    emblemType: 'tripartite_cmc_crest',
    designSignature: 'crusader_shield::timber_planks::tripartite_cmc_crest',
    description: 'Timber clubhouse shield bearing a united tripartite crest of apple, song-note, and wing.',
    unlockHint: 'Befriend Apple Bloom, Sweetie Belle, and Scootaloo (or finish Grand Clubhouse Showcase).',
    palette: {
      base: '#7f1d1d',
      secondary: '#3b0a0a',
      accent: '#facc15',
      trim: '#fecaca',
      glow: 'rgba(248, 113, 113, 0.4)',
    },
  },
  {
    id: 'Crystal Heart Prism Sleeve',
    name: 'Crystal Heart Prism Sleeve',
    rarity: 'Epic',
    theme: 'Crystal Empire',
    motif: 'crystal_mosaic',
    frameStyle: 'faceted_bevel',
    emblemType: 'refraction_heart_spire',
    designSignature: 'crystal_mosaic::faceted_bevel::refraction_heart_spire',
    description: 'Iridescent arctic crystal facets refracting light into a luminous Crystal Heart core.',
    unlockHint: 'Complete Chapter 4 or reach Friendship Lv.3 with Princess Cadance.',
    palette: {
      base: '#0e7490',
      secondary: '#164e63',
      accent: '#f9a8d4',
      trim: '#bae6fd',
      glow: 'rgba(103, 232, 249, 0.45)',
    },
  },
  {
    id: 'Constellation Mapkeeper Sleeve',
    name: 'Constellation Mapkeeper Sleeve',
    rarity: 'Epic',
    theme: 'Cartographer Archive',
    motif: 'astrolabe_map',
    frameStyle: 'compass_rhumb_lines',
    emblemType: 'brass_astrolabe_ring',
    designSignature: 'astrolabe_map::compass_rhumb_lines::brass_astrolabe_ring',
    description: 'Aged brass astrolabe rings and Equestria rhumb-line bearings plotted across star charts.',
    unlockHint: 'Discover 15 Landmarks across Equestria.',
    palette: {
      base: '#1e293b',
      secondary: '#090d16',
      accent: '#38bdf8',
      trim: '#fcd34d',
      glow: 'rgba(56, 189, 248, 0.4)',
    },
  },
  {
    id: 'Grand Tournament Emerald Sleeve',
    name: 'Grand Tournament Emerald Sleeve',
    rarity: 'Legendary',
    theme: 'Equestria Arena',
    motif: 'tournament_laurel',
    frameStyle: 'double_gilded_bezel',
    emblemType: 'crossed_duel_banners',
    designSignature: 'tournament_laurel::double_gilded_bezel::crossed_duel_banners',
    description: 'Championship emerald laurel wreath crowning crossed tournament banners and a gemmed chalice.',
    unlockHint: 'Win 10 total matches or win a Hard/Expert challenge duel.',
    palette: {
      base: '#064e3b',
      secondary: '#022c22',
      accent: '#fde047',
      trim: '#a7f3d0',
      glow: 'rgba(250, 204, 21, 0.45)',
    },
  },
  {
    id: 'Royal Alicorn Gold Sleeve',
    name: 'Royal Alicorn Gold Sleeve',
    rarity: 'Legendary',
    theme: 'Grand Harmony Summit',
    motif: 'alicorn_sovereign',
    frameStyle: 'royal_filigree_crown',
    emblemType: 'double_wing_alicorn_seal',
    designSignature: 'alicorn_sovereign::royal_filigree_crown::double_wing_alicorn_seal',
    description: 'Gilded Canterlot sovereign card back sculpted with twin alicorn wings and the Crown of Harmony.',
    unlockHint: 'Beat Explorer Mode (Defeat the Chapter 5 Grand Harmony Summit Finale).',
    palette: {
      base: '#451a03',
      secondary: '#1c0a00',
      accent: '#fef08a',
      trim: '#fbbf24',
      glow: 'rgba(251, 191, 36, 0.52)',
    },
  },
  // =========================================================================
  // SEVEN CHARACTER VICTORY SLEEVES (Exact supplied character artwork)
  // =========================================================================
  {
    id: 'Twilight Sparkle Character Sleeve',
    name: 'Twilight Sparkle Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'twilight_sparkle',
    characterName: 'Twilight Sparkle',
    assetPath: 'public/assets/sleeves/character-victory/twilight-sparkle-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/twilight-sparkle-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Element of Magic',
    motif: 'char_victory_twilight',
    frameStyle: 'celestial_starlight_filigree',
    emblemType: 'twilight_sparkle_portrait',
    designSignature: 'char_victory_twilight::celestial_starlight_filigree::twilight_sparkle_portrait',
    description:
      'Ornate gilded starlight card sleeve featuring Twilight Sparkle soaring amidst cosmic scrolls, open grimoires, and her Element of Magic crest.',
    unlockHint: 'Defeat Twilight Sparkle in an in-game battle to unlock.',
    palette: {
      base: '#2b1854',
      secondary: '#120b2e',
      accent: '#c084fc',
      trim: '#fbbf24',
      glow: 'rgba(192, 132, 252, 0.5)',
    },
  },
  {
    id: 'Rainbow Dash Character Sleeve',
    name: 'Rainbow Dash Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'rainbow_dash',
    characterName: 'Rainbow Dash',
    assetPath: 'public/assets/sleeves/character-victory/rainbow-dash-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/rainbow-dash-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Element of Loyalty',
    motif: 'char_victory_rainbow',
    frameStyle: 'prismatic_sky_filigree',
    emblemType: 'rainbow_dash_portrait',
    designSignature: 'char_victory_rainbow::prismatic_sky_filigree::rainbow_dash_portrait',
    description:
      'Radiant star-framed card sleeve featuring Rainbow Dash streaking across a vibrant Sonic Rainboom arc above Cloudsdale.',
    unlockHint: 'Defeat Rainbow Dash in an in-game battle to unlock.',
    palette: {
      base: '#16356b',
      secondary: '#0b183a',
      accent: '#38bdf8',
      trim: '#f472b6',
      glow: 'rgba(56, 189, 248, 0.5)',
    },
  },
  {
    id: 'Applejack Character Sleeve',
    name: 'Applejack Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'applejack',
    characterName: 'Applejack',
    assetPath: 'public/assets/sleeves/character-victory/applejack-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/applejack-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Element of Honesty',
    motif: 'char_victory_applejack',
    frameStyle: 'orchard_gold_filigree',
    emblemType: 'applejack_portrait',
    designSignature: 'char_victory_applejack::orchard_gold_filigree::applejack_portrait',
    description:
      'Warm gilded orchard card sleeve featuring Applejack framed by golden horseshoes, ripe Sweet Apple Acres harvests, and twilight embers.',
    unlockHint: 'Defeat Applejack in an in-game battle to unlock.',
    palette: {
      base: '#5c280e',
      secondary: '#261006',
      accent: '#fb923c',
      trim: '#fbbf24',
      glow: 'rgba(251, 146, 60, 0.48)',
    },
  },
  {
    id: 'Fluttershy Character Sleeve',
    name: 'Fluttershy Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'fluttershy',
    characterName: 'Fluttershy',
    assetPath: 'public/assets/sleeves/character-victory/fluttershy-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/fluttershy-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Element of Kindness',
    motif: 'char_victory_fluttershy',
    frameStyle: 'blossom_vine_filigree',
    emblemType: 'fluttershy_portrait',
    designSignature: 'char_victory_fluttershy::blossom_vine_filigree::fluttershy_portrait',
    description:
      'Enchanted floral-vine card sleeve featuring Fluttershy surrounded by butterflies, woodland songbirds, Angel Bunny, and blooming meadow daisies.',
    unlockHint: 'Defeat Fluttershy in an in-game battle to unlock.',
    palette: {
      base: '#3b3319',
      secondary: '#1c180b',
      accent: '#fef08a',
      trim: '#f9a8d4',
      glow: 'rgba(249, 168, 212, 0.48)',
    },
  },
  {
    id: 'Pinkie Pie Character Sleeve',
    name: 'Pinkie Pie Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'pinkie_pie',
    characterName: 'Pinkie Pie',
    assetPath: 'public/assets/sleeves/character-victory/pinkie-pie-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/pinkie-pie-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Element of Laughter',
    motif: 'char_victory_pinkie',
    frameStyle: 'party_ribbon_filigree',
    emblemType: 'pinkie_pie_portrait',
    designSignature: 'char_victory_pinkie::party_ribbon_filigree::pinkie_pie_portrait',
    description:
      'Festive ribbon-trimmed card sleeve featuring Pinkie Pie leaping amid balloons, Sugarcube cupcakes, party hats, and glittering confetti.',
    unlockHint: 'Defeat Pinkie Pie in an in-game battle to unlock.',
    palette: {
      base: '#5c183c',
      secondary: '#26091a',
      accent: '#f472b6',
      trim: '#fde047',
      glow: 'rgba(244, 114, 182, 0.5)',
    },
  },
  {
    id: 'Rarity Character Sleeve',
    name: 'Rarity Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'rarity',
    characterName: 'Rarity',
    assetPath: 'public/assets/sleeves/character-victory/rarity-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/rarity-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Element of Generosity',
    motif: 'char_victory_rarity',
    frameStyle: 'sapphire_couture_filigree',
    emblemType: 'rarity_portrait',
    designSignature: 'char_victory_rarity::sapphire_couture_filigree::rarity_portrait',
    description:
      'Crystal-faceted sapphire card sleeve featuring Rarity casting unicorn gem magic amid floating diamonds and a jeweled Carousel tiara.',
    unlockHint: 'Defeat Rarity in an in-game battle to unlock.',
    palette: {
      base: '#1e2c5c',
      secondary: '#0d1433',
      accent: '#7dd3fc',
      trim: '#e2e8f0',
      glow: 'rgba(125, 211, 252, 0.5)',
    },
  },
  {
    id: 'Spike Character Sleeve',
    name: 'Spike Character Sleeve',
    rarity: 'Epic',
    category: 'character_victory',
    characterId: 'spike',
    characterName: 'Spike',
    assetPath: 'public/assets/sleeves/character-victory/spike-sleeve.jpg',
    imageUrl: '/assets/sleeves/character-victory/spike-sleeve.jpg',
    imageCropScale: 1.09,
    theme: 'Character Victory · Royal Chronicler',
    motif: 'char_victory_spike',
    frameStyle: 'dragonfire_gem_filigree',
    emblemType: 'spike_portrait',
    designSignature: 'char_victory_spike::dragonfire_gem_filigree::spike_portrait',
    description:
      'Gem-encrusted dragonfire card sleeve featuring Spike clutching a glowing crimson ruby amidst royal scrolls, stacked tomes, and emerald flames.',
    unlockHint: 'Defeat Spike in an in-game battle to unlock.',
    palette: {
      base: '#381b52',
      secondary: '#180c26',
      accent: '#4ade80',
      trim: '#f43f5e',
      glow: 'rgba(74, 222, 128, 0.48)',
    },
  },
];

export const CHARACTER_VICTORY_SLEEVES: CardSleeveSpec[] = SLEEVE_CATALOG.filter(
  (s) => s.category === 'character_victory'
);

export const CHARACTER_VICTORY_SLEEVE_BY_NPC_ID: Record<string, CardSleeveSpec> = Object.fromEntries(
  CHARACTER_VICTORY_SLEEVES.filter((s) => Boolean(s.characterId)).map((s) => [s.characterId!, s])
);

export function getCharacterVictorySleeveForNpc(npcId?: string | null): CardSleeveSpec | null {
  if (!npcId) return null;
  return CHARACTER_VICTORY_SLEEVE_BY_NPC_ID[npcId] ?? null;
}

export function isCharacterVictorySleeve(specOrId?: CardSleeveSpec | string | null): boolean {
  if (!specOrId) return false;
  if (typeof specOrId === 'string') {
    const found = SLEEVE_CATALOG.find((s) => s.id === specOrId || s.name === specOrId);
    return found?.category === 'character_victory';
  }
  return specOrId.category === 'character_victory';
}

export function isKnownSleeveId(sleeveId?: string | null): boolean {
  if (!sleeveId) return false;
  return SLEEVE_CATALOG.some((s) => s.id === sleeveId || s.name === sleeveId);
}

const NPC_SLEEVE_MAP: Record<string, string> = {
  spike: 'Spike Character Sleeve',
  twilight_sparkle: 'Twilight Sparkle Character Sleeve',
  applejack: 'Applejack Character Sleeve',
  pinkie_pie: 'Pinkie Pie Character Sleeve',
  fluttershy: 'Fluttershy Character Sleeve',
  rarity: 'Rarity Character Sleeve',
  rainbow_dash: 'Rainbow Dash Character Sleeve',
  spitfire: 'Wonderbolt Wing Sleeve',
  princess_celestia: 'Canterlot Solar Crest Sleeve',
  princess_luna: 'Lunar Eclipse Sleeve',
  zecora: 'Everfree Arcane Potion Sleeve',
  discord: 'Chaos Draconequus Grid Sleeve',
  apple_bloom: 'Cutie Mark Crusaders Shield Sleeve',
  sweetie_belle: 'Cutie Mark Crusaders Shield Sleeve',
  scootaloo: 'Cutie Mark Crusaders Shield Sleeve',
  princess_cadance: 'Crystal Heart Prism Sleeve',
  shining_armor: 'Crystal Heart Prism Sleeve',
  starlight_glimmer: 'Twilight Starlight Sleeve',
  daring_do: 'Constellation Mapkeeper Sleeve',
  trixie: 'Lunar Eclipse Sleeve',
  mayor_mare: 'Harmony Velvet Sleeve',
  mrs_cake: 'Sugarcube Party Confetti Sleeve',
  big_mcintosh: 'Sweet Apple Harvest Sleeve',
  granny_smith: 'Sweet Apple Harvest Sleeve',
};

export function getSleeveSpec(id?: string | null): CardSleeveSpec {
  if (!id) return SLEEVE_CATALOG[0];
  return SLEEVE_CATALOG.find((s) => s.id === id || s.name === id) ?? SLEEVE_CATALOG[0];
}

export function getNpcSleeveId(npcId?: string): string {
  if (!npcId) return STARTER_SLEEVE_ID;
  return NPC_SLEEVE_MAP[npcId] ?? STARTER_SLEEVE_ID;
}

export function validateUniqueSleeves(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  const sigs = new Set<string>();
  const motifs = new Set<string>();

  for (const s of SLEEVE_CATALOG) {
    if (ids.has(s.id)) errors.push(`Duplicate sleeve id: ${s.id}`);
    ids.add(s.id);
    if (names.has(s.name)) errors.push(`Duplicate sleeve name: ${s.name}`);
    names.add(s.name);
    if (sigs.has(s.designSignature)) errors.push(`Duplicate design signature on ${s.id}`);
    sigs.add(s.designSignature);
    if (motifs.has(s.motif)) errors.push(`Duplicate motif ${s.motif} on ${s.id}`);
    motifs.add(s.motif);
  }
  return { ok: errors.length === 0, errors };
}

export function isSleeveOwned(sleeveId: string, unlockedSleeves: string[] | undefined): boolean {
  if (!sleeveId || sleeveId === STARTER_SLEEVE_ID) return true;
  if (Array.isArray(unlockedSleeves) && unlockedSleeves.includes(sleeveId)) return true;
  const spec = SLEEVE_CATALOG.find((s) => s.id === sleeveId);
  return Boolean(spec?.starterFree && !spec.archived && spec.available !== false);
}

export function isSleeveVisibleToPlayer(
  spec: CardSleeveSpec,
  unlockedSleeves: string[] | undefined,
  activeSleeveId?: string | null
): boolean {
  if (spec.id === STARTER_SLEEVE_ID) return true;
  if (activeSleeveId === spec.id || isSleeveOwned(spec.id, unlockedSleeves)) return true;
  if (spec.archived || spec.available === false) return false;
  return true;
}
