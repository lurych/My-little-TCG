import { cardDB } from './cardDatabase.ts';
import type { DeckList, KayouCard } from '../../types/card.ts';

export interface StarterDeckSpec {
  id: string;
  name: string;
  characterFocus: string;
  setHint: string;
  description: string;
  mainCharacterNumber: string;
  storyTitle: string;
  everydaySceneNumber: string;
  preferredKeywords: string[];
}

export const STARTER_DECK_SPECS: StarterDeckSpec[] = [
  {
    id: 'starter-twilight',
    name: 'Elements of Magic',
    characterFocus: 'Twilight Sparkle',
    setHint: 'SD01 & BP01',
    description: 'Balanced Unicorn and Event synergy deck led by Twilight Sparkle.',
    mainCharacterNumber: 'SD01-RR01',
    storyTitle: 'Searching for Elements of Harmony',
    everydaySceneNumber: 'SD01-ER01',
    preferredKeywords: ['Twilight Sparkle', 'Unicorn', 'Spike', 'Owlowiscious'],
  },
  {
    id: 'starter-fluttershy',
    name: 'Woodland Sanctuary',
    characterFocus: 'Fluttershy',
    setHint: 'SD01 & BP01',
    description: 'Pegasus and loyal Pet companions that empower each other in Adventure lanes.',
    mainCharacterNumber: 'SD01-RR02',
    storyTitle: 'Dragonshy',
    everydaySceneNumber: 'SD01-ER02',
    preferredKeywords: ['Fluttershy', 'Pet', 'Angel', 'Pegasus'],
  },
  {
    id: 'starter-pinkie',
    name: 'Sugarcube Celebration',
    characterFocus: 'Pinkie Pie',
    setHint: 'SD01 & BP01',
    description: 'Fast Earth Pony tempo with playful Items and Scene manipulation.',
    mainCharacterNumber: 'SD01-RR03',
    storyTitle: 'Feeling Pinkie Keen',
    everydaySceneNumber: 'SD01-ER03',
    preferredKeywords: ['Pinkie Pie', 'Gummy', 'Earth Pony'],
  },
  {
    id: 'starter-applejack',
    name: 'Sweet Apple Harvest',
    characterFocus: 'Applejack',
    setHint: 'SD01 & BP01',
    description: 'Sturdy Earth Pony defenders that untap Scenes to keep Harmony flowing.',
    mainCharacterNumber: 'SD01-RR04',
    storyTitle: 'Applebuck Season',
    everydaySceneNumber: 'SD01-ER04',
    preferredKeywords: ['Applejack', 'Winona', 'Apple Bloom', 'Earth Pony'],
  },
  {
    id: 'starter-rainbow',
    name: 'Sonic Rainboom',
    characterFocus: 'Rainbow Dash',
    setHint: 'SD01 & BP01',
    description: 'Agile Pegasus flyers that intervene Plans and switch lanes.',
    mainCharacterNumber: 'SD01-RR05',
    storyTitle: 'The Best Young Flyer',
    everydaySceneNumber: 'SD01-ER05',
    preferredKeywords: ['Rainbow Dash', 'Tank', 'Scootaloo', 'Pegasus'],
  },
  {
    id: 'starter-rarity',
    name: 'Carousel Couture',
    characterFocus: 'Rarity',
    setHint: 'SD01 & BP01',
    description: 'Resourceful Unicorn control with Retirement recovery and gem elegance.',
    mainCharacterNumber: 'SD01-RR06',
    storyTitle: 'A Dog and Pony Show',
    everydaySceneNumber: 'SD01-ER06',
    preferredKeywords: ['Rarity', 'Opal', 'Sweetie Belle', 'Unicorn'],
  },
  {
    id: 'boss-nightmare-night',
    name: 'Nightmare Night Trickery',
    characterFocus: 'Nightmare Moon',
    setHint: 'BP03',
    description: 'BP03 Nightmare Night Treat-counter deck with Princess Luna and Zecora.',
    mainCharacterNumber: 'BP03-RR01',
    storyTitle: "Twilight's Royal Trickery",
    everydaySceneNumber: 'BP03-ER01',
    preferredKeywords: ['Nightmare Night', 'Princess Luna', 'Nightmare Moon', 'Zecora'],
  },
  {
    id: 'boss-hearthwarming',
    name: "Hearth's Warming Gifts",
    characterFocus: 'Twilight Sparkle',
    setHint: 'BP04',
    description: "BP04 Hearth's Warming Eve Present-delivery and Unwrap synergy deck.",
    mainCharacterNumber: 'BP04-RR01',
    storyTitle: "Twilight Sparkle's New Tradition",
    everydaySceneNumber: 'BP04-ER01',
    preferredKeywords: ["Hearth's Warming Eve", 'Twilight Sparkle', 'Shining Armor', 'Princess Cadance'],
  },
];

export function buildLegalStarterDeck(specId: string): DeckList {
  const spec = STARTER_DECK_SPECS.find((s) => s.id === specId) ?? STARTER_DECK_SPECS[0];
  const all = cardDB.getAllCards();

  const mc = cardDB.findFirstByCardNumber(spec.mainCharacterNumber)
    ?? all.find((c) => c.subtype === 'main-character')!;

  // Pick 4 Story cards sharing exact mainTitle, one for each stage I..IV
  const stageOrder: Array<'I' | 'II' | 'III' | 'IV'> = ['I', 'II', 'III', 'IV'];
  const storyDeckIds: string[] = [];
  for (const st of stageOrder) {
    const found = all.find(
      (c) => c.subtype === 'story' && c.mainTitle === spec.storyTitle && c.storyStage === st
    );
    if (found) storyDeckIds.push(found.id);
  }

  // Pick 15 Scene cards: 11 Everyday primary scene + 4 complementary scenes
  const sceneDeckIds: string[] = [];
  const primaryScene = cardDB.findFirstByCardNumber(spec.everydaySceneNumber)
    ?? all.find((c) => c.subtype === 'scene' && c.isEveryday)!;

  // Include non-everyday or matching set scenes if available (max 4 per printedNumber)
  const bonusScenes = all.filter(
    (c) =>
      c.subtype === 'scene' &&
      !c.isSpecialFoil &&
      c.cardNumber !== primaryScene.cardNumber &&
      c.keywords.some((k) => spec.preferredKeywords.includes(k))
  );
  for (const bs of bonusScenes.slice(0, 2)) {
    for (let i = 0; i < 2 && sceneDeckIds.length < 4; i++) {
      sceneDeckIds.push(bs.id);
    }
  }
  while (sceneDeckIds.length < 15) {
    sceneDeckIds.push(primaryScene.id);
  }

  // Build 50-card Main Deck strictly respecting max 4 copies per printedNumber
  const candidates = all.filter((c) => {
    if (c.subtype !== 'character' && c.subtype !== 'event' && c.subtype !== 'item') return false;
    if (c.rarity.startsWith('※')) return false; // Prefer standard printings in starters
    return true;
  });

  const scoreCard = (c: KayouCard): number => {
    let score = 0;
    for (const kw of spec.preferredKeywords) {
      if (c.keywords.includes(kw) || c.name.includes(kw)) score += 12;
    }
    if (c.setCode === 'SD01' || (spec.setHint.includes(c.setCode))) score += 6;
    if (c.harmonyCost >= 1 && c.harmonyCost <= 4) score += 5;
    if (c.subtype === 'character') score += 4;
    if (c.subtype === 'event') score += 2;
    return score;
  };

  const ranked = [...candidates].sort((a, b) => scoreCard(b) - scoreCard(a) || a.harmonyCost - b.harmonyCost);

  const mainDeckIds: string[] = [];
  const usedPrinted = new Map<string, number>();

  const addCopies = (card: KayouCard, targetCopies: number) => {
    const used = usedPrinted.get(card.printedNumber) ?? 0;
    const room = Math.min(4 - used, 50 - mainDeckIds.length, targetCopies);
    for (let i = 0; i < room; i++) {
      mainDeckIds.push(card.id);
    }
    usedPrinted.set(card.printedNumber, used + room);
  };

  // Aim for ~34 Characters, ~10 Events, ~6 Items
  const chars = ranked.filter((c) => c.subtype === 'character');
  const events = ranked.filter((c) => c.subtype === 'event');
  const items = ranked.filter((c) => c.subtype === 'item');

  for (const c of chars) {
    if (mainDeckIds.length >= 34) break;
    addCopies(c, c.harmonyCost <= 3 ? 3 : 2);
  }
  for (const e of events) {
    if (mainDeckIds.length >= 44) break;
    addCopies(e, 2);
  }
  for (const it of items) {
    if (mainDeckIds.length >= 50) break;
    addCopies(it, 2);
  }
  for (const c of ranked) {
    if (mainDeckIds.length >= 50) break;
    addCopies(c, 2);
  }

  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    mainCharacterId: mc.id,
    mainDeckIds,
    sceneDeckIds,
    storyDeckIds,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}
