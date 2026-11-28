import { KayouCard } from '../types/card';

export type ElementalThemeId =
  | 'starlight'
  | 'lightning'
  | 'laughter'
  | 'nature'
  | 'crystal'
  | 'celestial'
  | 'chaos'
  | 'harmony';

export interface ElementalThemeSpec {
  id: ElementalThemeId;
  label: string;
  artBg: string;
  haloBg: string;
  crestColor: string;
  sparkPrimary: string;
  sparkSecondary: string;
  accentHex: string;
}

export const ELEMENTAL_THEMES: Record<ElementalThemeId, ElementalThemeSpec> = {
  starlight: {
    id: 'starlight',
    label: 'Arcane Starlight',
    artBg: 'from-purple-900/70 via-indigo-950 to-[#110c2e]',
    haloBg: 'from-purple-500/25 via-fuchsia-500/10 to-transparent',
    crestColor: 'text-fuchsia-300',
    sparkPrimary: '#d946ef',
    sparkSecondary: '#818cf8',
    accentHex: '#c084fc',
  },
  lightning: {
    id: 'lightning',
    label: 'Skybound Lightning',
    artBg: 'from-sky-800/65 via-blue-950 to-[#0a1733]',
    haloBg: 'from-sky-400/25 via-amber-400/10 to-transparent',
    crestColor: 'text-sky-300',
    sparkPrimary: '#38bdf8',
    sparkSecondary: '#facc15',
    accentHex: '#38bdf8',
  },
  laughter: {
    id: 'laughter',
    label: 'Party Sparkle',
    artBg: 'from-pink-900/65 via-rose-950 to-[#240b24]',
    haloBg: 'from-pink-500/25 via-amber-400/10 to-transparent',
    crestColor: 'text-pink-300',
    sparkPrimary: '#f472b6',
    sparkSecondary: '#fde047',
    accentHex: '#f472b6',
  },
  nature: {
    id: 'nature',
    label: 'Everfree & Meadow',
    artBg: 'from-emerald-900/60 via-teal-950 to-[#0b1f1c]',
    haloBg: 'from-emerald-500/25 via-lime-400/10 to-transparent',
    crestColor: 'text-emerald-300',
    sparkPrimary: '#34d399',
    sparkSecondary: '#fbbf24',
    accentHex: '#34d399',
  },
  crystal: {
    id: 'crystal',
    label: 'Crystal Prism',
    artBg: 'from-violet-800/60 via-cyan-950 to-[#151238]',
    haloBg: 'from-cyan-400/25 via-violet-400/15 to-transparent',
    crestColor: 'text-cyan-200',
    sparkPrimary: '#67e8f9',
    sparkSecondary: '#c4b5fd',
    accentHex: '#a5f3fc',
  },
  celestial: {
    id: 'celestial',
    label: 'Astral Crown',
    artBg: 'from-indigo-900/75 via-amber-950/55 to-[#0b0d29]',
    haloBg: 'from-amber-400/25 via-indigo-400/15 to-transparent',
    crestColor: 'text-amber-300',
    sparkPrimary: '#fbbf24',
    sparkSecondary: '#818cf8',
    accentHex: '#fcd34d',
  },
  chaos: {
    id: 'chaos',
    label: 'Chaotic Rift',
    artBg: 'from-stone-800/75 via-amber-950/60 to-[#1a131c]',
    haloBg: 'from-amber-500/25 via-teal-500/15 to-transparent',
    crestColor: 'text-amber-300',
    sparkPrimary: '#f59e0b',
    sparkSecondary: '#2dd4bf',
    accentHex: '#fbbf24',
  },
  harmony: {
    id: 'harmony',
    label: 'Equestrian Harmony',
    artBg: 'from-indigo-900/65 via-[#18163a] to-[#0b0e24]',
    haloBg: 'from-amber-400/20 via-purple-400/15 to-transparent',
    crestColor: 'text-amber-200',
    sparkPrimary: '#fbbf24',
    sparkSecondary: '#a78bfa',
    accentHex: '#fcd34d',
  },
};

export function getCardElementalTheme(card?: KayouCard | null): ElementalThemeSpec {
  if (!card) return ELEMENTAL_THEMES.harmony;

  const ch = (card.primaryCharacter || '').toLowerCase();
  const name = (card.name || '').toLowerCase();
  const kws = card.keywords.map((k) => k.toLowerCase()).join(' ');

  if (ch.includes('discord') || kws.includes('chaos') || name.includes('discord')) {
    return ELEMENTAL_THEMES.chaos;
  }
  if (
    ch.includes('celestia') ||
    ch.includes('luna') ||
    ch.includes('nightmare') ||
    ch.includes('daybreaker') ||
    kws.includes('royal') ||
    kws.includes('night')
  ) {
    return ELEMENTAL_THEMES.celestial;
  }
  if (
    ch.includes('twilight') ||
    ch.includes('starlight') ||
    ch.includes('sunset') ||
    ch.includes('trixie') ||
    kws.includes('magic') ||
    kws.includes('unicorn')
  ) {
    return ELEMENTAL_THEMES.starlight;
  }
  if (
    ch.includes('rainbow') ||
    ch.includes('spitfire') ||
    ch.includes('soarin') ||
    kws.includes('wonderbolt') ||
    kws.includes('pegasus')
  ) {
    return ELEMENTAL_THEMES.lightning;
  }
  if (ch.includes('pinkie') || ch.includes('cheese') || kws.includes('party') || kws.includes('laughter')) {
    return ELEMENTAL_THEMES.laughter;
  }
  if (
    ch.includes('rarity') ||
    ch.includes('cadance') ||
    ch.includes('shining') ||
    ch.includes('flurry') ||
    kws.includes('crystal') ||
    kws.includes('gem')
  ) {
    return ELEMENTAL_THEMES.crystal;
  }
  if (
    ch.includes('fluttershy') ||
    ch.includes('applejack') ||
    ch.includes('apple') ||
    ch.includes('big mac') ||
    ch.includes('granny') ||
    kws.includes('pet') ||
    kws.includes('animal') ||
    kws.includes('earth pony')
  ) {
    return ELEMENTAL_THEMES.nature;
  }
  return ELEMENTAL_THEMES.harmony;
}

export type RarityTier = 'ultra' | 'foil' | 'rare' | 'standard';

export interface RarityPresentation {
  baseRarity: string;
  tier: RarityTier;
  borderClass: string;
  innerFrameClass: string;
  headerBg: string;
  accentClass: string;
  badgeBgClass: string;
  hasHoloFoil: boolean;
  hasCornerGems: boolean;
  glowShadowClass: string;
}

const RARITY_PRESENTATIONS: Record<string, RarityPresentation> = {
  CR: {
    baseRarity: 'CR',
    tier: 'ultra',
    borderClass: 'border-amber-300/90',
    innerFrameClass: 'ring-1 ring-inset ring-amber-200/45',
    headerBg: 'from-amber-900/95 via-[#321a4c] to-purple-950/95',
    accentClass: 'text-amber-200',
    badgeBgClass: 'bg-amber-400/20 text-amber-200 border-amber-300/60',
    hasHoloFoil: true,
    hasCornerGems: true,
    glowShadowClass: 'shadow-[0_8px_22px_rgba(251,191,36,0.22)]',
  },
  GR: {
    baseRarity: 'GR',
    tier: 'ultra',
    borderClass: 'border-yellow-300/90',
    innerFrameClass: 'ring-1 ring-inset ring-yellow-200/45',
    headerBg: 'from-yellow-900/95 via-[#302418] to-slate-900/95',
    accentClass: 'text-yellow-200',
    badgeBgClass: 'bg-yellow-400/20 text-yellow-200 border-yellow-300/60',
    hasHoloFoil: true,
    hasCornerGems: true,
    glowShadowClass: 'shadow-[0_8px_22px_rgba(250,204,21,0.22)]',
  },
  SPR: {
    baseRarity: 'SPR',
    tier: 'ultra',
    borderClass: 'border-fuchsia-300/90',
    innerFrameClass: 'ring-1 ring-inset ring-fuchsia-200/45',
    headerBg: 'from-fuchsia-950/95 via-[#2a154d] to-indigo-950/95',
    accentClass: 'text-fuchsia-200',
    badgeBgClass: 'bg-fuchsia-400/20 text-fuchsia-200 border-fuchsia-300/60',
    hasHoloFoil: true,
    hasCornerGems: true,
    glowShadowClass: 'shadow-[0_8px_22px_rgba(232,121,249,0.22)]',
  },
  RR: {
    baseRarity: 'RR',
    tier: 'foil',
    borderClass: 'border-rose-300/85',
    innerFrameClass: 'ring-1 ring-inset ring-rose-200/35',
    headerBg: 'from-rose-950/95 via-[#261642] to-indigo-950/95',
    accentClass: 'text-rose-200',
    badgeBgClass: 'bg-rose-400/20 text-rose-200 border-rose-300/50',
    hasHoloFoil: true,
    hasCornerGems: true,
    glowShadowClass: 'shadow-[0_6px_16px_rgba(251,113,133,0.18)]',
  },
  PR: {
    baseRarity: 'PR',
    tier: 'foil',
    borderClass: 'border-violet-300/85',
    innerFrameClass: 'ring-1 ring-inset ring-violet-200/35',
    headerBg: 'from-violet-950/95 via-[#1c1a42] to-slate-950/95',
    accentClass: 'text-violet-200',
    badgeBgClass: 'bg-violet-400/20 text-violet-200 border-violet-300/50',
    hasHoloFoil: true,
    hasCornerGems: true,
    glowShadowClass: 'shadow-[0_6px_16px_rgba(167,139,250,0.18)]',
  },
  SR: {
    baseRarity: 'SR',
    tier: 'rare',
    borderClass: 'border-sky-300/80',
    innerFrameClass: 'ring-1 ring-inset ring-sky-200/30',
    headerBg: 'from-sky-950/95 via-[#14223d] to-slate-950/95',
    accentClass: 'text-sky-200',
    badgeBgClass: 'bg-sky-400/15 text-sky-200 border-sky-300/45',
    hasHoloFoil: true,
    hasCornerGems: false,
    glowShadowClass: 'shadow-[0_4px_12px_rgba(56,189,248,0.14)]',
  },
  ER: {
    baseRarity: 'ER',
    tier: 'rare',
    borderClass: 'border-emerald-300/75',
    innerFrameClass: 'ring-1 ring-inset ring-emerald-200/30',
    headerBg: 'from-emerald-950/95 via-[#112829] to-slate-950/95',
    accentClass: 'text-emerald-200',
    badgeBgClass: 'bg-emerald-400/15 text-emerald-200 border-emerald-300/45',
    hasHoloFoil: false,
    hasCornerGems: false,
    glowShadowClass: 'shadow-[0_4px_12px_rgba(52,211,153,0.14)]',
  },
  U: {
    baseRarity: 'U',
    tier: 'standard',
    borderClass: 'border-indigo-300/55',
    innerFrameClass: 'ring-1 ring-inset ring-white/10',
    headerBg: 'from-indigo-950/95 to-slate-900/95',
    accentClass: 'text-indigo-200',
    badgeBgClass: 'bg-indigo-400/15 text-indigo-200 border-indigo-300/35',
    hasHoloFoil: false,
    hasCornerGems: false,
    glowShadowClass: 'shadow-md',
  },
  C: {
    baseRarity: 'C',
    tier: 'standard',
    borderClass: 'border-slate-400/55',
    innerFrameClass: 'ring-1 ring-inset ring-white/10',
    headerBg: 'from-slate-800/95 to-slate-950/95',
    accentClass: 'text-slate-200',
    badgeBgClass: 'bg-slate-400/15 text-slate-200 border-slate-400/35',
    hasHoloFoil: false,
    hasCornerGems: false,
    glowShadowClass: 'shadow-md',
  },
};

export function getRarityPresentation(card: KayouCard): RarityPresentation {
  const base = card.rarity.replace(/^※/, '');
  const basePres = RARITY_PRESENTATIONS[base] ?? RARITY_PRESENTATIONS.C;
  if (card.isSpecialFoil && !basePres.hasHoloFoil) {
    return {
      ...basePres,
      hasHoloFoil: true,
      hasCornerGems: true,
      innerFrameClass: 'ring-1 ring-inset ring-amber-200/35',
    };
  }
  return basePres;
}
