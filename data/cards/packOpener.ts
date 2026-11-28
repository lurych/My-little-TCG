import { cardDB } from './cardDatabase';
import { KayouCard } from '../../types/card';

export interface PackTypeDefinition {
  setCode: string;
  name: string;
  subtitle: string;
  costBits: number;
  cardsPerPack: number;
  accentColor: string;
  oddsNote: string;
  /** Game-designed probabilities (explicitly labeled as game-designed, not official factory SKU odds) */
  hitRates: {
    commonUncommon: number;
    srOrEr: number;
    grOrSpr: number;
    crOrRrOrFoil: number;
  };
}

export const PACK_CATALOG: PackTypeDefinition[] = [
  {
    setCode: 'SD01',
    name: 'Friendship Begins',
    subtitle: 'Series 1 Starter Archive',
    costBits: 100,
    cardsPerPack: 5,
    accentColor: '#8b5cf6',
    oddsNote: 'Game-designed pack odds: 3 C/U · 1 SR/ER · 1 GR/SPR/CR/RR slot.',
    hitRates: { commonUncommon: 0.60, srOrEr: 0.20, grOrSpr: 0.14, crOrRrOrFoil: 0.06 },
  },
  {
    setCode: 'BP01',
    name: 'Fantasy Wonderland',
    subtitle: 'Booster Series 01',
    costBits: 120,
    cardsPerPack: 5,
    accentColor: '#ec4899',
    oddsNote: 'Game-designed pack odds: 3 C/U · 1 SR/ER · 1 GR/SPR/CR/RR slot.',
    hitRates: { commonUncommon: 0.58, srOrEr: 0.21, grOrSpr: 0.14, crOrRrOrFoil: 0.07 },
  },
  {
    setCode: 'BP02',
    name: 'Discord',
    subtitle: 'Booster Series 02',
    costBits: 130,
    cardsPerPack: 5,
    accentColor: '#f59e0b',
    oddsNote: 'Game-designed pack odds: 3 C/U · 1 SR/ER · 1 GR/SPR/CR/RR slot.',
    hitRates: { commonUncommon: 0.58, srOrEr: 0.21, grOrSpr: 0.14, crOrRrOrFoil: 0.07 },
  },
  {
    setCode: 'BP03',
    name: 'Nightmare Night',
    subtitle: 'Booster Series 03 · Treat Mechanics',
    costBits: 140,
    cardsPerPack: 5,
    accentColor: '#6366f1',
    oddsNote: 'Game-designed pack odds: 3 C/U · 1 SR/ER · 1 GR/SPR/CR/RR slot.',
    hitRates: { commonUncommon: 0.56, srOrEr: 0.22, grOrSpr: 0.14, crOrRrOrFoil: 0.08 },
  },
  {
    setCode: 'BP04',
    name: "Hearth's Warming Eve",
    subtitle: 'Booster Series 04 · Present & Explore',
    costBits: 150,
    cardsPerPack: 5,
    accentColor: '#10b981',
    oddsNote: 'Game-designed pack odds: 3 C/U · 1 SR/ER · 1 GR/SPR/CR/RR slot.',
    hitRates: { commonUncommon: 0.56, srOrEr: 0.22, grOrSpr: 0.14, crOrRrOrFoil: 0.08 },
  },
];

export interface OpenedPackCard {
  card: KayouCard;
  isNew: boolean;
  previousCount: number;
  duplicateBitsValue: number;
}

function pickRandom<T>(arr: T[]): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[Math.floor(Math.random() * arr.length)];
}

export function openBoosterPack(
  setCode: string,
  ownedCollection: Record<string, number>
): OpenedPackCard[] {
  const setCards = cardDB.getAllCards().filter((c) => c.setCode === setCode && c.subtype !== 'token');
  const pool = setCards.length > 0 ? setCards : cardDB.getAllCards().filter((c) => c.subtype !== 'token');

  const commons = pool.filter((c) => c.rarity === 'C' || c.rarity === 'U');
  const srEr = pool.filter((c) => c.rarity === 'SR' || c.rarity === 'ER' || c.rarity === '※ER');
  const grSpr = pool.filter((c) => c.rarity === 'GR' || c.rarity === 'SPR' || c.rarity === '※GR' || c.rarity === '※SPR');
  const chase = pool.filter((c) => c.rarity === 'CR' || c.rarity === 'RR' || c.rarity === '※CR' || c.rarity === '※RR');

  const chosen: KayouCard[] = [];

  // Slots 1-3: C/U
  for (let i = 0; i < 3; i++) {
    const c = pickRandom(commons) ?? pickRandom(pool);
    if (c) chosen.push(c);
  }

  // Slot 4: SR/ER
  const s4 = pickRandom(srEr) ?? pickRandom(commons) ?? pickRandom(pool);
  if (s4) chosen.push(s4);

  // Slot 5: Hit Slot (Game-designed probabilities)
  const roll = Math.random();
  let s5: KayouCard | undefined;
  if (roll < 0.28 && chase.length > 0) {
    s5 = pickRandom(chase);
  } else if (roll < 0.72 && grSpr.length > 0) {
    s5 = pickRandom(grSpr);
  } else {
    s5 = pickRandom(srEr) ?? pickRandom(grSpr) ?? pickRandom(pool);
  }
  if (s5) chosen.push(s5);

  return chosen.map((card) => {
    const prev = ownedCollection[card.id] ?? 0;
    const isDuplicateOverPlayset = prev >= 4 && !card.isEveryday;
    const dupBits = isDuplicateOverPlayset ? (card.isSpecialFoil ? 25 : 10) : 0;
    return {
      card,
      isNew: prev === 0,
      previousCount: prev,
      duplicateBitsValue: dupBits,
    };
  });
}
