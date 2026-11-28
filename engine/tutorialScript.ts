import { cardDB } from '../data/cards/cardDatabase';
import { getContactSlotForPlayer, getOpposingLaneIndex } from './laneSystem';
import { buildLegalStarterDeck } from '../data/cards/starterDecks';
import { DeckList, KayouCard } from '../types/card';
import { GameAction, GameState } from '../types/game';
import {
  getCardPlayabilityReason,
  getEffectiveHarmonyCost,
  getEffectiveInspiration,
  itemCanAdornCharacter,
} from './effectResolver';
import { applyAction, createMatch, getLegalActions } from './gameEngine';

export type TutorialFocusZone =
  | 'battlefield'
  | 'story'
  | 'scenes'
  | 'hand_lanes'
  | 'clash'
  | 'mulligan'
  | null;

export type TutorialTourZoneId = 'player_story' | 'opponent_story' | 'harmony_scenes';

export type TutorialDeckArchetype =
  | 'magic_events'
  | 'pet_synergy'
  | 'tempo_items'
  | 'sturdy_scenes'
  | 'speed_intervene'
  | 'control_recovery'
  | 'nightmare_treats'
  | 'presents_unwrap'
  | 'custom_balanced';

export interface TutorialLessonSpec {
  lessonNumber: number; // 1..8
  title: string;
  subtitle: string;
  focusZone: TutorialFocusZone;
  explanation: string;
  taskPrompt: string;
  highlightActionHint?: string;
}

export interface TutorialDeckProfile {
  deckId: string;
  deckName: string;
  mainCharacterId: string;
  mainCharacterName: string;
  storyTitle: string;
  primarySceneName: string;
  archetype: TutorialDeckArchetype;
  archetypeLabel: string;
  deckSummary: string;
  archetypeTip: string;
  defenseTip: string;
  turn1CharId: string;
  turn1CharName: string;
  turn1CharCost: number;
  turn1CharInspo: number;
  synergyCharId: string;
  synergyCharName: string;
  synergyCharCost: number;
  synergyCharText: string;
  featuredEventId: string | null;
  featuredEventName: string | null;
  featuredEventCost: number;
  featuredItemId: string | null;
  featuredItemName: string | null;
  featuredItemCost: number;
  highCostCardId: string;
  highCostCardName: string;
  highCostCardCost: number;
}

export type TutorialRecommendedButton =
  | 'end_turn'
  | 'enter_contact'
  | 'resolve_lane'
  | 'pass_boost'
  | 'inspo_boost'
  | 'promote'
  | 'intervene'
  | 'cast_event'
  | null;

export interface TutorialContextualGuidance {
  liveCue: string;
  hintText: string;
  highlightZone:
    | 'tour_zones'
    | 'mulligan'
    | 'hand'
    | 'lanes'
    | 'event_zone'
    | 'scenes'
    | 'controls'
    | 'story'
    | null;
  recommendedHandIndex: number | null;
  recommendedSlotIndex: 0 | 1 | 2 | null;
  recommendedButton: TutorialRecommendedButton;
}

export interface TutorialValidationResult {
  allowed: boolean;
  friendlyMessage?: string;
}

export const TUTORIAL_TOUR_ZONES: Array<{
  id: TutorialTourZoneId;
  label: string;
  shortLabel: string;
  explanation: string;
}> = [
  {
    id: 'player_story',
    label: 'Your Story & 4 Defense Plans',
    shortLabel: 'Your Story & Plans',
    explanation:
      'Your Story Track climbs from Stage I to Stage IV — reaching Stage IV wins the match! Your 4 face-down Plans act as shields that protect your Story and can trigger Pre-Plan effects if intervened.',
  },
  {
    id: 'opponent_story',
    label: 'Rival Story & Defense Plans',
    shortLabel: 'Rival Story & Plans',
    explanation:
      'Spike has his own Story Track and 4 Defense Plans across the table. Winning unopposed Lanes lets you either Intervene one of Spike’s Plans or Promote your own Story Stage.',
  },
  {
    id: 'harmony_scenes',
    label: 'Your Harmony Scenes (Energy)',
    shortLabel: 'Harmony Scenes',
    explanation:
      'Each turn you add a new Scene card to your Scene Area. Ready (untapped) Scenes provide Harmony energy to play cards, and face-up Ready Scenes can also flip face-down during Contact for +1 Inspo Boost!',
  },
];

export const TUTORIAL_LESSONS: TutorialLessonSpec[] = [
  {
    lessonNumber: 1,
    title: 'Lesson 1 — Understanding the Battlefield',
    subtitle: 'Interactive Board Tour: Story, Plans & Harmony',
    focusZone: 'battlefield',
    explanation:
      'Your playmat mirrors Spike’s side above: your Main Character anchors your identity, Story & 4 Plans track your path to Stage IV victory, Scenes generate Harmony energy, Decks/Retirement hold draw and used cards, and the 3 Adventure Lanes are where Characters clash.',
    taskPrompt:
      'Click each highlighted area on the board (Your Story & Plans, Rival Story & Plans, and Your Harmony Scenes) to complete the tour.',
  },
  {
    lessonNumber: 2,
    title: 'Lesson 2 — Card Types & Opening Mulligan',
    subtitle: 'Your Deck Cards, Costs, Inspiration & Opening Hand',
    focusZone: 'mulligan',
    explanation:
      'Characters fight in Adventure Lanes (amber = Harmony cost, blue = Inspiration power). Events cast one-time effects then retire. Items attach onto Characters. Right now in Opening Mulligan, Kayou rules let you Keep your 5 cards or take 1 Mulligan (put all 5 on the bottom of your Deck and draw 5 replacements).',
    taskPrompt:
      'Tap any card in your opening 5 to inspect its details, then Keep your opening hand (or test 1 Mulligan and Confirm) to start Turn 1.',
  },
  {
    lessonNumber: 3,
    title: 'Lesson 3 — Playing Your First Card & Harmony',
    subtitle: 'Selecting a Card, Paying Harmony & Ending Turn 1',
    focusZone: 'hand_lanes',
    explanation:
      'On Turn 1, the starting player begins with 1 face-down Scene + 1 Turn-1 face-up Scene (2 Ready Harmony) and skips Draw & Contact (no Contact occurs on Turns 1–2). Higher-cost cards (Cost 3+) cannot be played yet! Select or drag your highlighted Cost 1–2 Character into Adventure Lane 1.',
    taskPrompt:
      'Select your highlighted playable Character, place it into Adventure Lane 1, then click End Turn 1 so Spike takes his turn.',
  },
  {
    lessonNumber: 4,
    title: 'Lesson 4 — Opponent’s Turn & Deck Synergy',
    subtitle: 'Reading Rival Plays & Growing Your Board',
    focusZone: 'hand_lanes',
    explanation:
      'Spike just added a face-up Scene and deployed a Character into Lane 2. Now on Turn 3 you drew a card, untapped all Scenes, and gained a 3rd Ready Harmony! Deploy another Character from your hand to build synergy and pressure multiple Lanes.',
    taskPrompt:
      'Play a second Character from your hand into an open Adventure Lane and watch how your deck’s Characters support each other.',
  },
  {
    lessonNumber: 5,
    title: 'Lesson 5 — Events & Special Deck Actions',
    subtitle: 'Meeting Conditions, Resolving Effects & Retirement',
    focusZone: 'hand_lanes',
    explanation:
      'Event cards deliver tactical bursts once their Harmony cost and condition are met. Select a glowing Event card in your hand to cast it via the Event Cast Zone (or onto a highlighted target) — after resolving, Events move to your Retirement Area.',
    taskPrompt:
      'Cast a playable Event card from your hand (or trigger a deck action) and watch it resolve into your Retirement Area.',
  },
  {
    lessonNumber: 6,
    title: 'Lesson 6 — Items & Defensive Strategy',
    subtitle: 'Adorning Characters, Blocking Lanes & Protecting Plans',
    focusZone: 'hand_lanes',
    explanation:
      'Item cards attach directly onto an eligible Character (max 1 Item per Character; check “Only adorn [...]” rules) to boost Inspiration or unlock abilities. Defensively, placing a sturdy Character opposite Spike’s attacker blocks them from promoting Story or intervening your Plans!',
    taskPrompt:
      'Attach an Item to an eligible Character in your Adventure Area (or strengthen your blocking Lanes), then prepare for Contact Phase.',
  },
  {
    lessonNumber: 7,
    title: 'Lesson 7 — Contact Phase & Tactical Clash',
    subtitle: 'Lane Clashes, Inspo Boost & Retirement',
    focusZone: 'clash',
    explanation:
      'During Contact Phase, Lanes 1 → 3 clash left-to-right. Higher Inspiration wins and retires the opposing Character (ties retire both!). During a contested clash, you can flip a face-up Ready Scene face-down for +1 Inspo Boost, or Pass to save your Scene.',
    taskPrompt:
      'Enter Contact Phase, use Inspo Boost on a glowing face-up Scene (or Pass), and resolve the Lane clashes!',
  },
  {
    lessonNumber: 8,
    title: 'Lesson 8 — Complete the Beginner Battle',
    subtitle: 'Intervene vs Promote Story & Stage IV Victory',
    focusZone: 'story',
    explanation:
      'When your Character controls an unopposed Lane during Contact, choose Intervene Rival Plan (remove 1 of Spike’s defense Plans) or Promote Story! You now have full control of your deck — use Hints anytime and promote to Stage IV to win the battle!',
    taskPrompt:
      'Play out the rest of the match with your deck and Promote your Story to Stage IV to claim tutorial victory!',
  },
];

function findCardId(cardNumber: string, fallbackSubtype: 'character' | 'event' | 'item' | 'scene'): string {
  return (
    cardDB.findFirstByCardNumber(cardNumber)?.id ??
    cardDB.getAllCards().find((c) => c.subtype === fallbackSubtype)!.id
  );
}

function detectArchetype(deck: DeckList, mc: KayouCard | undefined): {
  archetype: TutorialDeckArchetype;
  label: string;
  summary: string;
  tip: string;
  defenseTip: string;
} {
  const idLower = (deck.id ?? '').toLowerCase();
  const mcName = (mc?.name ?? '').toLowerCase();
  const allCards = deck.mainDeckIds
    .map((id) => cardDB.getCardById(id))
    .filter((c): c is KayouCard => Boolean(c));

  const hasTreatCards = allCards.some((c) => /<treat>|nightmare night/i.test(c.rawEffectText) || c.keywords.includes('Nightmare Night'));
  const hasPresentCards = allCards.some((c) => /<present>|unwrap/i.test(c.rawEffectText) || c.keywords.includes("Hearth's Warming Eve"));

  if (idLower.includes('nightmare') || mcName.includes('nightmare') || mcName.includes('luna') || hasTreatCards) {
    return {
      archetype: 'nightmare_treats',
      label: 'Nightmare Night Trickery',
      summary: 'Your deck uses spooky Characters and Treat counters to out-value opponents in contested Lanes.',
      tip: 'Build Treat counters and deploy Nightmare Night Characters together so their abilities amplify each clash.',
      defenseTip: 'Defend by matching Spike’s strongest Lane and saving a face-up Scene for a surprise +1 Inspo Boost.',
    };
  }
  if (idLower.includes('hearthwarming') || hasPresentCards) {
    return {
      archetype: 'presents_unwrap',
      label: "Hearth's Warming Gifts",
      summary: 'Your deck delivers Present tokens to Characters and unwraps them during Start Phase for extra value.',
      tip: 'Keep Characters with Presents safe in Adventure Lanes so they survive until your next Start Phase to unwrap!',
      defenseTip: 'Place high-Inspiration defenders across from Spike’s attackers so your Present holders stay protected.',
    };
  }
  if (idLower.includes('fluttershy') || mcName.includes('fluttershy')) {
    return {
      archetype: 'pet_synergy',
      label: 'Woodland Pet Synergy',
      summary: 'Your deck pairs Pegasus Characters and loyal Pets that empower one another when sharing the Adventure Area.',
      tip: 'Pair Fluttershy with Pet allies (like Angel) across Lanes — many Woodland cards gain bonus Inspiration when friends are already in play!',
      defenseTip: 'Hold a sturdy Pet or Fluttershy opposite Spike’s attacker to block Rival Story promotions, and keep 1 face-up Scene ready for +1 Inspo Boost defense.',
    };
  }
  if (idLower.includes('pinkie') || mcName.includes('pinkie')) {
    return {
      archetype: 'tempo_items',
      label: 'Sugarcube Tempo & Items',
      summary: 'Your deck floods Lanes quickly with playful Earth Ponies, fun Items, and tempo Events.',
      tip: 'Fill open Lanes early with low-cost allies and adorn Items to swing contested clashes in your favor!',
      defenseTip: 'Use defensive Items (like Funny Glasses or party gear) and Scene Inspo Boosts to keep your tempo attackers alive through Contact.',
    };
  }
  if (idLower.includes('applejack') || mcName.includes('applejack')) {
    return {
      archetype: 'sturdy_scenes',
      label: 'Sweet Apple Harvest Defense',
      summary: 'Your deck features sturdy Earth Ponies that hold contested Lanes and untap Scenes to keep Harmony flowing.',
      tip: 'Anchor contested Lanes with dependable Earth Ponies and look for abilities that untap Scenes for extra plays or Inspo Boosts.',
      defenseTip: 'Your deck excels at defense: place sturdy Characters directly across from Spike’s threats so they win Contact cleanly without losing your board.',
    };
  }
  if (idLower.includes('rainbow') || mcName.includes('rainbow')) {
    return {
      archetype: 'speed_intervene',
      label: 'Sonic Rainboom Speed',
      summary: 'Your deck deploys agile Pegasus flyers that win open Lanes quickly and pressure Rival Plans.',
      tip: 'Use fast Pegasus Characters to claim unopposed Lanes early so you can Intervene Spike’s Plans or race to Story Stage IV!',
      defenseTip: 'When defending, switch or place a fast flyer opposite Spike’s threat and flip a face-up Scene for +1 Inspo Boost to win close clashes.',
    };
  }
  if (idLower.includes('rarity') || mcName.includes('rarity')) {
    return {
      archetype: 'control_recovery',
      label: 'Carousel Couture Control',
      summary: 'Your deck blends refined Unicorn control, elegant Items, and Retirement Area recovery.',
      tip: 'Watch your Retirement Area — Rarity’s Unicorn Events and Characters can recycle key cards and outlast aggressive opponents.',
      defenseTip: 'Control the pace by blocking Spike’s attackers with buffed Unicorns and using Events or Inspo Boosts to retire threats cleanly.',
    };
  }
  if (idLower.includes('twilight') || mcName.includes('twilight')) {
    return {
      archetype: 'magic_events',
      label: 'Elements of Magic & Events',
      summary: 'Your deck pairs smart Unicorn Characters with card-drawing Events and study Items.',
      tip: 'Play Twilight Sparkle or Unicorn allies first so your Magic Events and synergy companions unlock their bonus effects!',
      defenseTip: 'Keep a Character in contested Lanes and hold a face-up Ready Scene so you can flip it for +1 Inspo Boost if Spike ties your Inspiration.',
    };
  }

  return {
    archetype: 'custom_balanced',
    label: 'Custom Deck Strategy',
    summary: `Your custom deck “${deck.name}” combines your chosen Characters, Events, and Items around ${mc?.name ?? 'your Main Character'}.`,
    tip: 'Play low-cost Characters on early turns to claim Adventure Lanes, then follow up with Events, Items, and synergy abilities as your Scenes grow.',
    defenseTip: 'Protect your 4 Defense Plans by placing Characters across from Spike’s attackers and saving face-up Ready Scenes for +1 Inspo Boost.',
  };
}

/**
 * Checks whether an Event's activation condition text is plausibly satisfiable by the chosen Characters.
 */
function scoreEventPlayability(eventCard: KayouCard, openingChars: KayouCard[], mc?: KayouCard): number {
  let score = 0;
  if (eventCard.harmonyCost <= 1) score += 14;
  else if (eventCard.harmonyCost <= 2) score += 10;
  else if (eventCard.harmonyCost <= 3) score += 4;
  else score -= 6;

  const text = eventCard.rawEffectText || '';
  const hasCondition = /\[CONDITION\]|if you have|only play if|you control/i.test(text);
  if (!hasCondition) {
    score += 12;
  } else {
    // Check if any bracketed name/trait in the condition matches our opening chars or MC
    const bracketMatches = [...text.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].toLowerCase());
    const pool = [...openingChars, ...(mc ? [mc] : [])];
    const matched = bracketMatches.some((tok) =>
      pool.some(
        (c) =>
          c.name.toLowerCase().includes(tok) ||
          c.keywords.some((k) => k.toLowerCase() === tok)
      )
    );
    score += matched ? 16 : -14;
  }
  // Prefer draw / buff / straightforward events for beginners over retirement-only events
  if (/from your retirement/i.test(text)) score -= 8;
  if (/draw 1 card|\+1 inspiration|\+2 inspiration/i.test(text)) score += 6;
  return score;
}

/**
 * Strictly partitions `deck.mainDeckIds` into curated opening hand, mulligan/deck order, and plans
 * WITHOUT adding, modifying, or removing a single card from the player's actual owned deck.
 */
export function partitionOwnedDeckForTutorial(deck: DeckList): {
  profile: TutorialDeckProfile;
  openingHand: string[];
  mulliganReserve45: string[];
  plans4: string[];
  remainingAfterPlans41: string[];
} {
  const mc = cardDB.getCardById(deck.mainCharacterId);
  const storyFirst = deck.storyDeckIds[0] ? cardDB.getCardById(deck.storyDeckIds[0]) : undefined;
  const primaryScene = deck.sceneDeckIds[0] ? cardDB.getCardById(deck.sceneDeckIds[0]) : undefined;
  const arch = detectArchetype(deck, mc);

  // Work from an exact copy of the player's owned mainDeckIds
  const pool: string[] = [...deck.mainDeckIds];

  const takeBest = (
    predicate: (card: KayouCard) => boolean,
    scorer: (card: KayouCard) => number
  ): string | null => {
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const c = cardDB.getCardById(pool[i]);
      if (!c || !predicate(c)) continue;
      const sc = scorer(c);
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return null;
    const [picked] = pool.splice(bestIdx, 1);
    return picked;
  };

  const mcNameLower = (mc?.name ?? '').toLowerCase();

  // 1. Turn 1 playable Character (prefer Cost 1-2, matching Main Character name so synergy & items work)
  const turn1CharId =
    takeBest(
      (c) => c.subtype === 'character',
      (c) => {
        let s = 0;
        if (c.harmonyCost === 1) s += 30;
        else if (c.harmonyCost === 2) s += 24;
        else s -= c.harmonyCost * 8;
        if (mcNameLower && (c.name.toLowerCase().includes(mcNameLower) || c.keywords.some((k) => k.toLowerCase() === mcNameLower))) {
          s += 15;
        }
        s += Math.min(4, c.inspiration);
        return s;
      }
    ) ?? pool.shift()!;

  const turn1Char = cardDB.getCardById(turn1CharId)!;

  // 2. Second Character (prefer Cost 1-2 with an ability or Pet/synergy, distinct from turn1Char if possible)
  const synergyCharId =
    takeBest(
      (c) => c.subtype === 'character',
      (c) => {
        let s = 0;
        if (c.harmonyCost <= 2) s += 26;
        else if (c.harmonyCost === 3) s += 10;
        else s -= c.harmonyCost * 5;
        if (c.id !== turn1CharId && c.name !== turn1Char.name) s += 10;
        if (c.rawEffectText && c.rawEffectText.trim().length > 6) s += 12;
        if (/\[appear\]|\[active\]/i.test(c.rawEffectText)) s += 8;
        if (mcNameLower && c.rawEffectText.toLowerCase().includes(mcNameLower)) s += 14;
        if (c.keywords.includes('Pet')) s += 6;
        return s;
      }
    ) ?? pool.shift()!;

  const synergyChar = cardDB.getCardById(synergyCharId)!;
  const openingChars = [turn1Char, synergyChar].filter(Boolean);

  // 3. Featured Event card from player's deck (if deck has any)
  const featuredEventId = takeBest(
    (c) => c.subtype === 'event',
    (c) => scoreEventPlayability(c, openingChars, mc)
  );

  // 4. Featured Item card from player's deck that can adorn turn1Char or synergyChar
  const featuredItemId = takeBest(
    (c) => c.subtype === 'item',
    (c) => {
      let s = 0;
      const canAdorn1 = itemCanAdornCharacter(c, turn1Char);
      const canAdorn2 = itemCanAdornCharacter(c, synergyChar);
      if (canAdorn1) s += 30;
      else if (canAdorn2) s += 24;
      else s -= 20;
      if (c.harmonyCost <= 1) s += 14;
      else if (c.harmonyCost <= 2) s += 10;
      else s -= c.harmonyCost * 3;
      return s;
    }
  );

  // 5. Higher-cost card (Cost 3+ preferred) so Turn 1 demonstrates Harmony gating naturally
  const highCostCardId =
    takeBest(
      (c) => c.harmonyCost >= 3,
      (c) => {
        let s = 0;
        if (c.subtype === 'character') s += 16;
        if (c.harmonyCost === 3) s += 14;
        else if (c.harmonyCost === 4) s += 10;
        else s += 4;
        return s;
      }
    ) ??
    takeBest(
      () => true,
      (c) => c.harmonyCost * 5 + (c.subtype === 'character' ? 4 : 0)
    ) ??
    pool.shift()!;

  // Build exact 5-card opening hand (if deck had no events or items, fill remaining slots with owned Characters/cards)
  const openingHand: string[] = [turn1CharId, synergyCharId];
  if (featuredEventId) openingHand.push(featuredEventId);
  if (featuredItemId) openingHand.push(featuredItemId);
  openingHand.push(highCostCardId);
  while (openingHand.length < 5 && pool.length > 0) {
    const filler =
      takeBest(
        (c) => c.subtype === 'character',
        (c) => (c.harmonyCost <= 2 ? 20 : 8)
      ) ?? pool.shift()!;
    openingHand.push(filler);
  }

  // Now order the remaining 45 owned cards carefully:
  // - If player Mulligans in Lesson 2, gameEngine draws top 5 of mainDeck, then deals next 4 as Plans!
  // - If player Keeps in Lesson 2, gameEngine deals top 4 of mainDeck as Plans, then draws index 4+ on Turn 3+!
  // So we place a smooth playable mix right at the top of the remaining pool (both indices 0..4 and 4..9 have low-cost characters + playable utility).
  const curatedTop: string[] = [];
  const takeLowChar = () =>
    takeBest(
      (c) => c.subtype === 'character',
      (c) => (c.harmonyCost <= 2 ? 30 - c.harmonyCost * 4 : 10 - c.harmonyCost)
    );
  const takeUtility = () =>
    takeBest(
      (c) => c.subtype === 'event' || c.subtype === 'item',
      (c) => (c.harmonyCost <= 2 ? 20 : 5)
    );

  // First 5 cards of mainDeck (used as Mulligan replacement hand if player mulligans, or 4 Plans + Turn 3 draw if they keep)
  for (let i = 0; i < 3; i++) {
    const ch = takeLowChar();
    if (ch) curatedTop.push(ch);
  }
  const util1 = takeUtility();
  if (util1) curatedTop.push(util1);
  const ch4 = takeLowChar();
  if (ch4) curatedTop.push(ch4);

  // Next 5 cards of mainDeck (drawn on Turns 3-7 if player kept, or become Plans + Turn 3 draw if player mulliganed)
  for (let i = 0; i < 3; i++) {
    const ch = takeLowChar();
    if (ch) curatedTop.push(ch);
  }
  const util2 = takeUtility();
  if (util2) curatedTop.push(util2);
  const ch5 = takeLowChar();
  if (ch5) curatedTop.push(ch5);

  const mulliganReserve45 = [...curatedTop, ...pool];
  // For skipMulligan (lesson jumps 3..8), split the exact same 45 cards into 4 Plans + 41 remaining Main Deck
  const plans4 = mulliganReserve45.slice(0, 4);
  const remainingAfterPlans41 = mulliganReserve45.slice(4);

  const featuredEvent = featuredEventId ? cardDB.getCardById(featuredEventId) : null;
  const featuredItem = featuredItemId ? cardDB.getCardById(featuredItemId) : null;
  const highCostCard = cardDB.getCardById(highCostCardId) ?? turn1Char;

  const profile: TutorialDeckProfile = {
    deckId: deck.id,
    deckName: deck.name,
    mainCharacterId: deck.mainCharacterId,
    mainCharacterName: mc?.name ?? 'Main Character',
    storyTitle: storyFirst?.mainTitle ?? storyFirst?.name ?? 'Equestria Adventure',
    primarySceneName: primaryScene?.name ?? 'Harmony Scene',
    archetype: arch.archetype,
    archetypeLabel: arch.label,
    deckSummary: arch.summary,
    archetypeTip: arch.tip,
    defenseTip: arch.defenseTip,
    turn1CharId,
    turn1CharName: turn1Char.name,
    turn1CharCost: turn1Char.harmonyCost,
    turn1CharInspo: turn1Char.inspiration,
    synergyCharId,
    synergyCharName: synergyChar.name,
    synergyCharCost: synergyChar.harmonyCost,
    synergyCharText: synergyChar.rawEffectText || '',
    featuredEventId,
    featuredEventName: featuredEvent?.name ?? null,
    featuredEventCost: featuredEvent?.harmonyCost ?? 0,
    featuredItemId,
    featuredItemName: featuredItem?.name ?? null,
    featuredItemCost: featuredItem?.harmonyCost ?? 0,
    highCostCardId,
    highCostCardName: highCostCard.name,
    highCostCardCost: highCostCard.harmonyCost,
  };

  return {
    profile,
    openingHand,
    mulliganReserve45,
    plans4,
    remainingAfterPlans41,
  };
}

export function analyzePlayerTutorialDeck(deck: DeckList): TutorialDeckProfile {
  return partitionOwnedDeckForTutorial(deck).profile;
}

/**
 * Generates all 8 interactive tutorial lesson specs tailored directly to the player's actual account deck.
 */
export function buildDynamicTutorialSteps(profile: TutorialDeckProfile): TutorialLessonSpec[] {
  const eventStepExplanation = profile.featuredEventName
    ? `Event cards trigger one-time tactical bursts when their Harmony cost and requirements are met. Your deck includes “${profile.featuredEventName}” (Cost ${profile.featuredEventCost}) — cast it via the Event Cast Zone or onto a glowing target, then see it move to your Retirement Area.`
    : `Your deck “${profile.deckName}” focuses heavily on Characters and board pressure! Use your extra Harmony on Turn 3+ to deploy another Character or activate a Character ability on the mat.`;

  const eventStepPrompt = profile.featuredEventName
    ? `Select “${profile.featuredEventName}” in your hand and cast it (or play another glowing card from your deck).`
    : `Deploy another Character or activate an ability on your mat to press your advantage.`;

  const itemDefenseExplanation = profile.featuredItemName
    ? `Item cards like “${profile.featuredItemName}” (Cost ${profile.featuredItemCost}) adorn an eligible Character in your Adventure Area (max 1 Item per Character). ${profile.defenseTip}`
    : `${profile.defenseTip} Strengthen your Adventure Lanes with Characters so Spike cannot push through unopposed!`;

  const itemDefensePrompt = profile.featuredItemName
    ? `Attach “${profile.featuredItemName}” onto an eligible Character on your mat (or reinforce your blocking Lanes), then enter Contact Phase.`
    : `Reinforce your Adventure Lanes to block Spike’s attackers, then click Enter Contact Phase.`;

  return [
    {
      lessonNumber: 1,
      title: 'Step 1 — Battle Screen Interactive Tour',
      subtitle: `${profile.deckName} · Zones, Story, Plans & Harmony`,
      focusZone: 'battlefield',
      explanation: `Welcome! You are battling with your chosen deck “${profile.deckName}”, led by ${profile.mainCharacterName}. Before drawing into Turn 1, click each of the 3 glowing zones on the battlefield to see how Story Stages, Defense Plans, and Harmony Scenes work.`,
      taskPrompt:
        'Click all 3 glowing battlefield zones: Your Story & Plans, Rival Story & Plans, and Your Harmony Scenes.',
    },
    {
      lessonNumber: 2,
      title: 'Step 2 — Your Deck & Opening Hand',
      subtitle: `${profile.archetypeLabel} · Inspect Cards & Mulligan`,
      focusZone: 'mulligan',
      explanation: `${profile.deckSummary} Amber numbers show Harmony Cost; blue numbers show Inspiration (combat power). Tap any of your 5 opening cards to inspect its full text, then Keep your hand (or test 1 Mulligan) to begin Turn 1.`,
      taskPrompt:
        'Tap any card in your opening hand to inspect it, then click Keep Hand & Begin Match (or try 1 Mulligan).',
    },
    {
      lessonNumber: 3,
      title: 'Step 3 — Play Your First Card',
      subtitle: `Harmony Cost & Deploying ${profile.turn1CharName}`,
      focusZone: 'hand_lanes',
      explanation: `On Turn 1 you have 2 Ready Harmony Scenes (1 face-down + 1 face-up “${profile.primarySceneName}”) and skip Draw & Contact. Higher-cost cards like “${profile.highCostCardName}” (Cost ${profile.highCostCardCost}) must wait for more Scenes, so select “${profile.turn1CharName}” (Cost ${profile.turn1CharCost}, Inspo ${profile.turn1CharInspo}) and play it into Adventure Lane 1!`,
      taskPrompt: `Click “${profile.turn1CharName}” in your hand, place it into Lane 1, then press End Turn 1.`,
    },
    {
      lessonNumber: 4,
      title: 'Step 4 — Opponent’s Turn & Deck Synergy',
      subtitle: `Responding to Spike with ${profile.synergyCharName}`,
      focusZone: 'hand_lanes',
      explanation: `Spike played a Character into Lane 2 on Turn 2. On Turn 3 you drew a card, refreshed all Scenes, and gained a 3rd Ready Harmony! ${profile.archetypeTip}`,
      taskPrompt: `Play “${profile.synergyCharName}” (or another glowing Character) into an open Adventure Lane to build board control.`,
    },
    {
      lessonNumber: 5,
      title: 'Step 5 — Special Cards & Deck Actions',
      subtitle: profile.featuredEventName ? `Casting ${profile.featuredEventName} & Retirement` : 'Pressing Your Deck Advantage',
      focusZone: 'hand_lanes',
      explanation: eventStepExplanation,
      taskPrompt: eventStepPrompt,
    },
    {
      lessonNumber: 6,
      title: 'Step 6 — Defense, Items & Archetype Strategy',
      subtitle: profile.featuredItemName ? `Adorning ${profile.featuredItemName} & Blocking Lanes` : 'Blocking Lanes & Holding Harmony',
      focusZone: 'hand_lanes',
      explanation: itemDefenseExplanation,
      taskPrompt: itemDefensePrompt,
    },
    {
      lessonNumber: 7,
      title: 'Step 7 — Contact Phase & Tactical Clash',
      subtitle: 'Lane Combat, Inspo Boost & Retirement',
      focusZone: 'clash',
      explanation:
        'Now enter Contact Phase! Adventure Lanes 1 → 3 clash left-to-right. Higher Inspiration wins and retires the opposing Character (ties retire both!). During a contested clash, you can click a glowing face-up Scene for +1 Inspo Boost or Pass.',
      taskPrompt:
        'Click Enter Contact Phase, decide whether to Inspo Boost or Pass in contested Lanes, and resolve each clash!',
    },
    {
      lessonNumber: 8,
      title: 'Step 8 — Complete the Beginner Battle',
      subtitle: `Guide ${profile.mainCharacterName} to Story Stage IV Victory`,
      focusZone: 'story',
      explanation:
        'Unopposed Characters win their Lane and let you choose Intervene Rival Plan (weaken Spike’s 4 defense Plans) or Promote Story! Keep playing full turns with your real deck — use Hint anytime — and reach Story Stage IV to win the battle!',
      taskPrompt:
        'Control unopposed Lanes, choose Promote Story (or Intervene), and finish the match by reaching Story Stage IV!',
    },
  ];
}

function buildLegacyTwilightTutorialDecks(playerName: string): {
  p0Deck: DeckList;
  p1Deck: DeckList;
  p0MainOrdered: string[];
  p0Opening: string[];
  p0Plans: string[];
  p1MainOrdered: string[];
  p1Opening: string[];
  p1Plans: string[];
} {
  const base0 = buildLegalStarterDeck('starter-twilight');
  const base1 = buildLegalStarterDeck('starter-applejack');

  const twilightCost1 = findCardId('SD01-C01', 'character');
  const owlowiscious = findCardId('BP01-SR07', 'character');
  const deliverLetters = findCardId('BP01-SPR03', 'event');
  const todaysHomework = findCardId('SD01-SPR08', 'item');
  const pinkieCost3 = findCardId('SD01-C03', 'character');
  const twilightCost2 = findCardId('BP01-C01', 'character');
  const fieldReference = findCardId('SD01A-SPR01', 'event');
  const rainbowCost1 = findCardId('SD01-C05', 'character');
  const pillowFight = findCardId('BP01-SPR08', 'event');

  const p0Opening = [twilightCost1, owlowiscious, deliverLetters, todaysHomework, pinkieCost3];
  const p0Plans = [rainbowCost1, pillowFight, twilightCost2, fieldReference];
  const p0MulliganAndPlansAndDraws = [
    twilightCost1,
    owlowiscious,
    deliverLetters,
    todaysHomework,
    pinkieCost3,
    ...p0Plans,
    twilightCost2,
    fieldReference,
    pillowFight,
    rainbowCost1,
  ];
  const p0MainOrdered = [...p0MulliganAndPlansAndDraws, ...base0.mainDeckIds.slice(0, 45 - p0MulliganAndPlansAndDraws.length)];

  const appleBloom = findCardId('BP01-C15', 'character');
  const bigMac = findCardId('BP01-C18', 'character');
  const applejackCost3 = findCardId('SD01-C04', 'character');
  const ropeTrick = findCardId('SD01D-SPR02', 'event');
  const appleBucket = findCardId('SD01D-SPR04', 'item');

  const p1Opening = [appleBloom, bigMac, applejackCost3, ropeTrick, appleBucket];
  const p1Plans = [appleBloom, bigMac, applejackCost3, ropeTrick];
  const p1MainOrdered = [...p1Opening, ...p1Plans, ...base1.mainDeckIds.slice(0, 45 - p1Opening.length - p1Plans.length)];

  return {
    p0Deck: { ...base0, name: `${playerName}'s Tutorial Deck` },
    p1Deck: { ...base1, name: "Spike's Lesson Deck" },
    p0MainOrdered,
    p0Opening,
    p0Plans,
    p1MainOrdered,
    p1Opening,
    p1Plans,
  };
}

function buildSpikeTutorialOpponentDeck(playerDeck?: DeckList): {
  p1Deck: DeckList;
  p1Opening: string[];
  p1Plans: string[];
  p1MainReserve45: string[];
  p1Remaining41: string[];
  lane2StarterCharId: string;
} {
  // Choose a friendly non-mirror beginner opponent deck for Spike
  const oppSpecId =
    playerDeck?.id === 'starter-applejack' ? 'starter-fluttershy' : 'starter-applejack';
  const base1 = buildLegalStarterDeck(oppSpecId);
  const part = partitionOwnedDeckForTutorial(base1);

  return {
    p1Deck: { ...base1, name: "Spike's Practice Deck" },
    p1Opening: part.openingHand,
    p1Plans: part.plans4,
    p1MainReserve45: part.mulliganReserve45,
    p1Remaining41: part.remainingAfterPlans41,
    lane2StarterCharId: part.profile.turn1CharId,
  };
}

/**
 * Helper to pull an exact owned card from player 0's hand or mainDeck during lesson checkpoint jumps
 * without ever fabricating unowned cards.
 */
function pullOwnedCardFromPlayer(state: GameState, cardId: string): boolean {
  const p0 = state.players[0];
  const hIdx = p0.hand.indexOf(cardId);
  if (hIdx >= 0) {
    p0.hand.splice(hIdx, 1);
    return true;
  }
  const dIdx = p0.mainDeck.indexOf(cardId);
  if (dIdx >= 0) {
    p0.mainDeck.splice(dIdx, 1);
    return true;
  }
  return false;
}

/**
 * Creates a real `gameEngine` match pre-configured at Lesson 1 (full start) or jumped straight to any Lesson 1..8!
 * When `playerDeck` is provided, uses 100% of the player's actual owned account deck (zero injected/fake cards).
 */
export function createTutorialMatchAtLesson(
  lessonNumber: number,
  playerName = 'Adventurer',
  playerDeck?: DeckList,
  playerSleeveId?: string
): GameState {
  // Preserve exact legacy Twilight behavior ONLY when called with no playerDeck (e.g. legacy unit tests)
  if (!playerDeck) {
    const { p0Deck, p1Deck, p0MainOrdered, p0Opening, p0Plans, p1MainOrdered, p1Opening, p1Plans } =
      buildLegacyTwilightTutorialDecks(playerName);

    const twilightCost1 = p0Opening[0];
    const owlowiscious = p0Opening[1];
    const deliverLetters = p0Opening[2];
    const todaysHomework = p0Opening[3];
    const pinkieCost3 = p0Opening[4];
    const fieldReference = findCardId('SD01A-SPR01', 'event');
    const appleBloom = p1Opening[0];

    const state = createMatch({
      matchId: `tut-L${lessonNumber}-${Date.now()}`,
      mode: 'tutorial',
      startingPlayer: 0,
      skipMulligan: lessonNumber >= 3,
      player0: {
        id: 'tutorial-player',
        name: playerName,
        deck: p0Deck,
        sleeveId: playerSleeveId,
        predetermined: {
          hand: p0Opening,
          plans: p0Plans,
          mainDeck: p0MainOrdered,
          sceneDeck: p0Deck.sceneDeckIds,
        },
      },
      player1: {
        id: 'spike',
        name: 'Spike',
        deck: p1Deck,
        isAI: true,
        aiDifficulty: 'Beginner',
        aiPersonality: 'Balanced',
        predetermined: {
          hand: p1Opening,
          plans: p1Plans,
          mainDeck: p1MainOrdered,
          sceneDeck: p1Deck.sceneDeckIds,
        },
      },
    });

    if (lessonNumber <= 3) return state;

    const addScene = (pIdx: 0 | 1, faceUp: boolean) => {
      const scId = state.players[pIdx].sceneDeck.shift();
      if (scId) {
        state.players[pIdx].sceneArea.push({
          uid: `tut-sc-${pIdx}-${state.players[pIdx].sceneArea.length}`,
          cardId: scId,
          tapped: false,
          faceUp,
          inspoBoostBlockedThisTurn: false,
        });
      }
    };

    state.turnNumber = 3;
    state.activePlayer = 0;
    state.phase = 'MAIN';
    addScene(0, true);
    addScene(1, true);

    const twiIdx = state.players[0].hand.indexOf(twilightCost1);
    if (twiIdx >= 0) state.players[0].hand.splice(twiIdx, 1);
    state.players[0].adventureSlots[0] = {
      uid: 'tut-twi-1',
      cardId: twilightCost1,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    state.players[1].adventureSlots[1] = {
      uid: 'tut-spike-ab',
      cardId: appleBloom,
      ownerIndex: 1,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 2,
    };
    state.players[0].hand.push(fieldReference);

    if (lessonNumber === 4) return state;

    const owlIdx = state.players[0].hand.indexOf(owlowiscious);
    if (owlIdx >= 0) state.players[0].hand.splice(owlIdx, 1);
    state.players[0].adventureSlots[1] = {
      uid: 'tut-owl-2',
      cardId: owlowiscious,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [{ id: 'tut-mod-owl', inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: 'Owlowiscious' }],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 3,
    };
    state.players[0].sceneArea[0].tapped = true;
    if (!state.players[0].hand.includes(deliverLetters)) state.players[0].hand.unshift(deliverLetters);

    if (lessonNumber === 5) return state;

    state.turnNumber = 5;
    state.players[0].sceneArea.forEach((s) => (s.tapped = false));
    addScene(0, true);
    const delIdx = state.players[0].hand.indexOf(deliverLetters);
    if (delIdx >= 0) {
      state.players[0].hand.splice(delIdx, 1);
      state.players[0].retirementArea.push(deliverLetters);
    }
    if (!state.players[0].adventureSlots[2]) {
      const rainbowCost1 = findCardId('SD01-C05', 'character');
      state.players[0].adventureSlots[2] = {
        uid: 'tut-rd-3',
        cardId: rainbowCost1,
        ownerIndex: 0,
        tapped: false,
        treats: 0,
        presents: [],
        adornedItems: [],
        modifiers: [],
        movedThisTurn: false,
        activatedThisTurn: false,
        summonedTurn: 2,
      };
    }
    if (!state.players[0].hand.includes(todaysHomework)) state.players[0].hand.unshift(todaysHomework);
    if (!state.players[0].hand.includes(pinkieCost3)) state.players[0].hand.push(pinkieCost3);

    if (lessonNumber === 6) return state;

    state.players[0].adventureSlots[0]!.adornedItems.push({
      uid: 'tut-hw-item',
      cardId: todaysHomework,
      ownerIndex: 0,
      activatedThisTurn: false,
    });
    const hwIdx = state.players[0].hand.indexOf(todaysHomework);
    if (hwIdx >= 0) state.players[0].hand.splice(hwIdx, 1);
    state.players[0].adventureSlots[1]!.modifiers = [];
    state.players[0].sceneArea.forEach((s) => (s.tapped = false));

    if (lessonNumber === 7) return state;

    state.players[0].storyStage = 3;
    state.players[1].plans = [];
    state.players[1].adventureSlots = [null, null, null];
    return state;
  }

  // DYNAMIC PLAYER ACCOUNT DECK TUTORIAL (100% strictly owned cards from `playerDeck`)
  const p0Part = partitionOwnedDeckForTutorial(playerDeck);
  const oppSetup = buildSpikeTutorialOpponentDeck(playerDeck);
  const skipMulligan = lessonNumber >= 3;

  const state = createMatch({
    matchId: `tut-L${lessonNumber}-${Date.now()}`,
    mode: 'tutorial',
    startingPlayer: 0,
    skipMulligan,
    skipLegalityCheck: true,
    player0: {
      id: 'tutorial-player',
      name: playerName,
      deck: playerDeck,
      sleeveId: playerSleeveId ?? playerDeck.sleeveId,
      predetermined: {
        hand: p0Part.openingHand,
        plans: skipMulligan ? p0Part.plans4 : undefined,
        mainDeck: skipMulligan ? p0Part.remainingAfterPlans41 : p0Part.mulliganReserve45,
        sceneDeck: playerDeck.sceneDeckIds,
      },
    },
    player1: {
      id: 'spike',
      name: 'Spike',
      deck: oppSetup.p1Deck,
      isAI: true,
      aiDifficulty: 'Beginner',
      aiPersonality: 'Balanced',
      predetermined: {
        hand: oppSetup.p1Opening,
        plans: skipMulligan ? oppSetup.p1Plans : undefined,
        mainDeck: skipMulligan ? oppSetup.p1Remaining41 : oppSetup.p1MainReserve45,
        sceneDeck: oppSetup.p1Deck.sceneDeckIds,
      },
    },
  });

  if (lessonNumber <= 3) {
    return state;
  }

  const addScene = (pIdx: 0 | 1, faceUp: boolean) => {
    const scId = state.players[pIdx].sceneDeck.shift();
    if (scId) {
      state.players[pIdx].sceneArea.push({
        uid: `tut-sc-${pIdx}-${state.players[pIdx].sceneArea.length}`,
        cardId: scId,
        tapped: false,
        faceUp,
        inspoBoostBlockedThisTurn: false,
      });
    }
  };

  // Lesson 4 checkpoint: Turn 3 Player Main Phase
  state.turnNumber = 3;
  state.activePlayer = 0;
  state.phase = 'MAIN';
  addScene(0, true);
  addScene(1, true);

  if (pullOwnedCardFromPlayer(state, p0Part.profile.turn1CharId)) {
    state.players[0].adventureSlots[0] = {
      uid: 'tut-p0-lane1',
      cardId: p0Part.profile.turn1CharId,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
  }

  // Spike played his Turn-2 Character into Lane 2 from his own hand
  const spikeCharIdx = state.players[1].hand.indexOf(oppSetup.lane2StarterCharId);
  if (spikeCharIdx >= 0) state.players[1].hand.splice(spikeCharIdx, 1);
  state.players[1].adventureSlots[1] = {
    uid: 'tut-spike-lane2',
    cardId: oppSetup.lane2StarterCharId,
    ownerIndex: 1,
    tapped: false,
    treats: 0,
    presents: [],
    adornedItems: [],
    modifiers: [],
    movedThisTurn: false,
    activatedThisTurn: false,
    summonedTurn: 2,
  };
  // Player drew 1 owned card on Turn 3 Start Phase
  const turn3Draw = state.players[0].mainDeck.shift();
  if (turn3Draw) state.players[0].hand.push(turn3Draw);

  if (lessonNumber === 4) return state;

  // Lesson 5 checkpoint: Synergy Character entered Lane 2, Event ready to cast
  if (pullOwnedCardFromPlayer(state, p0Part.profile.synergyCharId)) {
    state.players[0].adventureSlots[1] = {
      uid: 'tut-p0-lane2',
      cardId: p0Part.profile.synergyCharId,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 3,
    };
  }
  state.players[0].sceneArea[0].tapped = true;

  if (lessonNumber === 5) return state;

  // Lesson 6 checkpoint: Turn 5 (4 Ready Scenes), featured Event resolved to Retirement if deck has one
  state.turnNumber = 5;
  state.players[0].sceneArea.forEach((s) => (s.tapped = false));
  addScene(0, true);
  if (p0Part.profile.featuredEventId && pullOwnedCardFromPlayer(state, p0Part.profile.featuredEventId)) {
    state.players[0].retirementArea.push(p0Part.profile.featuredEventId);
  }
  const turn5Draw = state.players[0].mainDeck.shift();
  if (turn5Draw) state.players[0].hand.push(turn5Draw);

  if (lessonNumber === 6) return state;

  // Lesson 7 checkpoint: Featured Item adorned onto eligible owned Character if available; ready for Contact Phase!
  if (p0Part.profile.featuredItemId) {
    const itemCard = cardDB.getCardById(p0Part.profile.featuredItemId);
    const slot0Card = state.players[0].adventureSlots[0]
      ? cardDB.getCardById(state.players[0].adventureSlots[0].cardId)
      : undefined;
    const slot1Card = state.players[0].adventureSlots[1]
      ? cardDB.getCardById(state.players[0].adventureSlots[1].cardId)
      : undefined;
    const targetSlot =
      itemCard && slot0Card && itemCanAdornCharacter(itemCard, slot0Card)
        ? 0
        : itemCard && slot1Card && itemCanAdornCharacter(itemCard, slot1Card)
          ? 1
          : null;
    if (targetSlot !== null && pullOwnedCardFromPlayer(state, p0Part.profile.featuredItemId)) {
      state.players[0].adventureSlots[targetSlot]!.adornedItems.push({
        uid: 'tut-p0-item',
        cardId: p0Part.profile.featuredItemId,
        ownerIndex: 0,
        activatedThisTurn: false,
      });
    }
  }
  state.players[0].sceneArea.forEach((s) => (s.tapped = false));

  if (lessonNumber === 7) return state;

  // Lesson 8 checkpoint: Story Stage III, Spike has 1 Plan left & open Lane 1 so player finishes the battle themselves!
  state.players[0].storyStage = 3;
  state.players[1].plans = [];
  state.players[1].adventureSlots = [null, null, null];
  return state;
}

/**
 * Controlled Spike opponent turn AI during Tutorial so lessons unfold reliably and remain fairly winnable
 * across ALL starter decks (including slower/defensive decks).
 */
export function chooseScriptedTutorialOpponentAction(state: GameState): GameAction | null {
  if (state.phase === 'MULLIGAN' && !state.mulliganState[1].completed) {
    return { type: 'MULLIGAN_DECISION', playerIndex: 1, keep: true };
  }
  if (state.pendingDecision && state.pendingDecision.playerIndex === 1) {
    const firstOpt = state.pendingDecision.options[0];
    if (firstOpt) {
      return {
        type: 'RESOLVE_DECISION',
        playerIndex: 1,
        decisionId: state.pendingDecision.id,
        optionId: firstOpt.id,
      };
    }
  }

  const legal = getLegalActions(state, 1);
  if (legal.length === 0) return null;

  if (state.phase === 'CONTACT' && state.contact?.awaitingInspoBoostDecision) {
    return legal.find((a) => a.type === 'PASS_INSPO_BOOST') ?? legal[0];
  }
  if (state.phase === 'CONTACT' && state.contact?.awaitingUnopposedChoice) {
    // Keep Spike from rushing Stage IV victory on a beginner player
    if (state.players[1].storyStage >= 3) {
      return legal.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'INTERVENE') ?? legal[0];
    }
    return legal.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'PROMOTE') ?? legal[0];
  }

  // Global Turn 2 (Spike's 1st turn): play 1 low-cost Character into Lane 2 so Lane 1 stays open & Lane 2 teaches clash later
  if (state.turnNumber <= 2) {
    const playLane2 = legal
      .filter((a): a is Extract<GameAction, { type: 'PLAY_CHARACTER' }> => a.type === 'PLAY_CHARACTER' && a.slotIndex === 1)
      .sort((a, b) => (cardDB.getCardById(a.cardId)?.harmonyCost ?? 9) - (cardDB.getCardById(b.cardId)?.harmonyCost ?? 9))[0];
    if (playLane2) return playLane2;
  }

  // On Global Turn 4+, play up to 1 modest Character in Lane 2 or 3 (max 2 active characters on Spike's board)
  // so beginners have real clashes without getting overwhelmed.
  const spikeBoardCount = state.players[1].adventureSlots.filter(Boolean).length;
  const hasTurnChar = state.players[1].adventureSlots.some((s) => s && s.summonedTurn === state.turnNumber);
  if (!hasTurnChar && spikeBoardCount < 2) {
    const laneCandidates = legal
      .filter((a): a is Extract<GameAction, { type: 'PLAY_CHARACTER' }> => a.type === 'PLAY_CHARACTER' && (a.slotIndex === 1 || a.slotIndex === 2))
      .sort((a, b) => (cardDB.getCardById(a.cardId)?.inspiration ?? 9) - (cardDB.getCardById(b.cardId)?.inspiration ?? 9));
    if (laneCandidates[0]) return laneCandidates[0];
  }

  return legal.find((a) => a.type === 'ADVANCE_PHASE') ?? legal[0];
}

/**
 * Explains WHY an attempted card play or slot choice is currently illegal under Kayou TCG rules.
 */
export function explainTutorialIllegalAttempt(
  state: GameState,
  cardId: string,
  attemptedSlot?: number
): string | null {
  const card = cardDB.getCardById(cardId);
  if (!card) return null;
  const player = state.players[0];

  if (card.subtype === 'item' && attemptedSlot !== undefined) {
    const target = player.adventureSlots[attemptedSlot];
    if (!target) {
      return `Illegal Play: Items cannot be played into an empty Lane. Choose a Character in play that matches ${card.name}'s adornment rule.`;
    }
    const tCard = cardDB.getCardById(target.cardId);
    const clause = card.rawEffectText.match(/only adorn ([^.]+)/i)?.[1];
    if (clause && tCard && !itemCanAdornCharacter(card, tCard)) {
      return `Illegal Adornment: ${card.name} says "Only adorn ${clause}". ${tCard.name} is not an eligible recipient!`;
    }
  }

  const baseReason = getCardPlayabilityReason(card, state, 0);
  if (baseReason) {
    const cost = getEffectiveHarmonyCost(card, state, 0);
    const harmony = player.sceneArea.filter((s) => !s.tapped).length;
    if (cost > harmony) {
      return `Illegal Play — Not Enough Harmony: ${card.name} costs ${cost} Harmony, but you only have ${harmony} Ready Scene(s). Play a lower-cost card or wait until next turn when you add another Scene.`;
    }
    return `Illegal Play: ${baseReason}`;
  }

  return null;
}

/**
 * Determines which Tutorial Lesson (1..8) matches the current real engine progress.
 */
export function computeTutorialLessonFromState(state: GameState, userAckLesson1: boolean): number {
  if (state.phase === 'MULLIGAN') {
    return userAckLesson1 ? 2 : 1;
  }
  if (state.phase === 'GAME_OVER' || state.players[0].storyStage >= 3) {
    return 8;
  }
  if (state.phase === 'CONTACT') {
    if (state.contact?.awaitingUnopposedChoice) return 8;
    return 7;
  }
  const p0 = state.players[0];
  const charCount = p0.adventureSlots.filter(Boolean).length;
  const hasRetiredEvent = p0.retirementArea.some((id) => cardDB.getCardById(id)?.subtype === 'event');
  const hasAdornedItem = p0.adventureSlots.some((s) => s && s.adornedItems.length > 0);
  const hasPlayableEventInHand = p0.hand.some((id) => cardDB.getCardById(id)?.subtype === 'event');
  const hasItemInHand = p0.hand.some((id) => cardDB.getCardById(id)?.subtype === 'item');

  if (state.turnNumber <= 2) return 3;
  if (state.turnNumber >= 3 && charCount < 2) return 4;
  if (charCount >= 2 && !hasRetiredEvent && hasPlayableEventInHand && state.turnNumber <= 4) return 5;
  if (!hasAdornedItem && hasItemInHand && state.turnNumber >= 3 && state.turnNumber <= 6) return 6;
  if (state.turnNumber >= 5 && p0.storyStage >= 1) return 8;
  return 7;
}

/**
 * Guardrail validator that prevents accidental unrelated actions during early guided steps
 * and returns a clear, friendly explanation when a player makes a mistake.
 */
export function validateTutorialGuidedAction(
  state: GameState,
  activeLesson: number,
  action: GameAction,
  context: {
    touredAllZones: boolean;
    inspectedOpeningCard: boolean;
    profile?: TutorialDeckProfile | null;
  }
): TutorialValidationResult {
  if (action.type === 'CONCEDE') return { allowed: true };

  // Step 1: Tour must be acknowledged before Mulligan decision
  if (activeLesson === 1 && action.type === 'MULLIGAN_DECISION' && !context.touredAllZones) {
    return {
      allowed: false,
      friendlyMessage:
        'First finish Step 1 by clicking each highlighted area on the battlefield (Your Story & Plans, Rival Story & Plans, and Your Harmony Scenes).',
    };
  }

  // Step 3 (Turn 1): Encourage playing a Character before ending Turn 1
  if (
    activeLesson === 3 &&
    state.turnNumber === 1 &&
    state.phase === 'MAIN' &&
    action.type === 'ADVANCE_PHASE'
  ) {
    const p0 = state.players[0];
    const hasCharOnBoard = p0.adventureSlots.some(Boolean);
    const legal = getLegalActions(state, 0);
    const playableChar = legal.find((a) => a.type === 'PLAY_CHARACTER');
    if (!hasCharOnBoard && playableChar) {
      const cName = cardDB.getCardById(playableChar.cardId)?.name ?? 'a Character';
      return {
        allowed: false,
        friendlyMessage: `Hold on! Before ending Turn 1, select your glowing “${cName}” card in hand and play it into an Adventure Lane first.`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Computes exact live cue, Hint text, and glowing highlight targets based on the real board & player's actual hand.
 */
export function getTutorialContextualGuidance(
  state: GameState,
  activeLesson: number,
  profile: TutorialDeckProfile | null,
  context: {
    mySeatIndex: 0 | 1;
    isMyTurnToAct: boolean;
    selectedHandIdx: number | null;
    touredZones: TutorialTourZoneId[];
    inspectedOpeningCard: boolean;
  }
): TutorialContextualGuidance {
  const me = state.players[context.mySeatIndex];
  const opp = state.players[context.mySeatIndex === 0 ? 1 : 0];
  const legal = context.isMyTurnToAct ? getLegalActions(state, context.mySeatIndex) : [];

  if (state.phase === 'GAME_OVER') {
    const won = state.winnerIndex === context.mySeatIndex;
    return {
      liveCue: won
        ? `Victory! You completed the beginner battle using your “${profile?.deckName ?? 'deck'}”.`
        : 'That match ended — click Retry Tutorial to try again with your deck!',
      hintText: won
        ? 'You mastered every step of the tutorial. Click Enter Normal Gameplay or Replay Tutorial in the modal.'
        : 'Try deploying Characters on Turn 1 and using Scene Inspo Boosts during close clashes.',
      highlightZone: null,
      recommendedHandIndex: null,
      recommendedSlotIndex: null,
      recommendedButton: null,
    };
  }

  if (activeLesson === 1 && state.phase === 'MULLIGAN') {
    const remaining = TUTORIAL_TOUR_ZONES.filter((z) => !context.touredZones.includes(z.id));
    if (remaining.length > 0) {
      return {
        liveCue: `Click the glowing zone: ${remaining[0].label} (${context.touredZones.length}/3 inspected).`,
        hintText: `Look for the glowing amber outline around “${remaining[0].label}” on the playmat and click it to learn what it does.`,
        highlightZone: 'tour_zones',
        recommendedHandIndex: null,
        recommendedSlotIndex: null,
        recommendedButton: null,
      };
    }
    return {
      liveCue: 'Awesome! All 3 battlefield zones toured. Click “Continue to Step 2: Inspect Opening Hand”.',
      hintText: 'Click the bright amber “Continue to Step 2” button in the tutorial bar above.',
      highlightZone: null,
      recommendedHandIndex: null,
      recommendedSlotIndex: null,
      recommendedButton: null,
    };
  }

  if (activeLesson === 2 && state.phase === 'MULLIGAN') {
    const usedMull = state.mulliganState[context.mySeatIndex].usedMulligan;
    if (!context.inspectedOpeningCard) {
      return {
        liveCue: 'Tap any of the 5 cards in your opening hand to inspect its Cost, Inspiration, and ability text.',
        hintText: `Click on “${profile?.turn1CharName ?? 'your first card'}” in the Opening Hand window to zoom in and read its card details.`,
        highlightZone: 'mulligan',
        recommendedHandIndex: 0,
        recommendedSlotIndex: null,
        recommendedButton: null,
      };
    }
    return {
      liveCue: usedMull
        ? 'Great inspection! Click “Confirm Final Hand & Begin Match” to enter Turn 1.'
        : 'Great inspection! Click “Keep Hand & Begin Match” (or try 1 Mulligan) to start Turn 1.',
      hintText: 'Click the amber Keep Hand button at the bottom-right of the Opening Hand window.',
      highlightZone: 'mulligan',
      recommendedHandIndex: null,
      recommendedSlotIndex: null,
      recommendedButton: null,
    };
  }

  if (!context.isMyTurnToAct && state.phase !== 'MULLIGAN') {
    return {
      liveCue: `Watch ${opp.name} take his turn — notice how he adds a Scene and deploys a Character.`,
      hintText: `Wait a moment while ${opp.name} finishes his turn; your Scenes will untap automatically on your next turn.`,
      highlightZone: null,
      recommendedHandIndex: null,
      recommendedSlotIndex: null,
      recommendedButton: null,
    };
  }

  if (state.pendingDecision && state.pendingDecision.playerIndex === context.mySeatIndex) {
    return {
      liveCue: `Resolve card effect: ${state.pendingDecision.prompt}`,
      hintText: 'Choose one of the glowing options or targets highlighted on the playmat to finish resolving your card effect.',
      highlightZone: 'lanes',
      recommendedHandIndex: null,
      recommendedSlotIndex: null,
      recommendedButton: null,
    };
  }

  if (state.phase === 'CONTACT') {
    if (state.contact?.awaitingUnopposedChoice) {
      return {
        liveCue:
          me.storyStage >= 3
            ? 'Unopposed Lane! Click “Promote Story (IV)” right now to win the tutorial battle!'
            : 'Unopposed Lane! Click “Promote Story” to advance toward Stage IV (or “Intervene Rival Plan” to remove Spike’s shields).',
        hintText:
          me.storyStage >= 3
            ? 'Click the green “Promote Story (IV)” button on the center action bar to claim immediate victory!'
            : 'Click the green “Promote Story” button on the center bar to climb closer to Stage IV victory.',
        highlightZone: 'story',
        recommendedHandIndex: null,
        recommendedSlotIndex: null,
        recommendedButton: 'promote',
      };
    }
    if (state.contact?.awaitingInspoBoostDecision) {
      const col = state.contact.currentColumn;
      const mySlot = getContactSlotForPlayer(state, 0, col);
      const oppSlot = getContactSlotForPlayer(state, 1, col);
      const myChar = me.adventureSlots[mySlot];
      const oppChar = opp.adventureSlots[oppSlot];
      const canBoost = legal.some((a) => a.type === 'INSPO_BOOST');
      const myEff = myChar ? getEffectiveInspiration(myChar, mySlot, state, 0) : 0;
      const oppEff = oppChar ? getEffectiveInspiration(oppChar, oppSlot, state, 1) : 0;
      const shouldBoost = canBoost && myEff <= oppEff;
      return {
        liveCue: shouldBoost
          ? 'Contested clash! Click a glowing face-up Ready Scene below for +1 Inspo Boost to win this Lane (or click Pass).'
          : 'Your Character already leads in Inspiration — click “Pass Inspo Boost” to save your Scenes (or Boost to push even higher).',
        hintText: shouldBoost
          ? 'Look at your Scene Area row and click any glowing face-up Scene card to add +1 Inspiration for this clash.'
          : 'Click “Pass Inspo Boost” on the center bar to resolve the clash without spending a Scene.',
        highlightZone: shouldBoost ? 'scenes' : 'controls',
        recommendedHandIndex: null,
        recommendedSlotIndex: null,
        recommendedButton: shouldBoost ? 'inspo_boost' : 'pass_boost',
      };
    }
    return {
      liveCue: `Click “Resolve Lane ${(state.contact?.currentColumn ?? 0) + 1}” to compare Inspiration and resolve this Lane.`,
      hintText: `Click the amber “Resolve Lane ${(state.contact?.currentColumn ?? 0) + 1}” button on the center bar.`,
      highlightZone: 'controls',
      recommendedHandIndex: null,
      recommendedSlotIndex: null,
      recommendedButton: 'resolve_lane',
    };
  }

  // MAIN PHASE guidance — dynamically inspects the player's REAL hand & legal actions!
  const playCharActions = legal.filter(
    (a): a is Extract<GameAction, { type: 'PLAY_CHARACTER' }> => a.type === 'PLAY_CHARACTER'
  );
  const playEventActions = legal.filter(
    (a): a is Extract<GameAction, { type: 'PLAY_EVENT' }> => a.type === 'PLAY_EVENT'
  );
  const playItemActions = legal.filter(
    (a): a is Extract<GameAction, { type: 'PLAY_ITEM' }> => a.type === 'PLAY_ITEM'
  );

  // Step 3 (Turn 1): Play first Character -> End Turn 1
  if (state.turnNumber <= 2) {
    if (me.adventureSlots.some(Boolean)) {
      const placedCard = me.adventureSlots.find(Boolean);
      const placedName = placedCard ? cardDB.getCardById(placedCard.cardId)?.name ?? 'Your Character' : 'Your Character';
      return {
        liveCue: `Nice! ${placedName} entered the Adventure Area and tapped your Harmony Scene(s). Click “End Turn 1” to see Spike respond.`,
        hintText: 'Click the bright amber “End Turn 1 (No Contact)” button on the center bar.',
        highlightZone: 'controls',
        recommendedHandIndex: null,
        recommendedSlotIndex: null,
        recommendedButton: 'end_turn',
      };
    }

    const bestTurn1 =
      playCharActions.find((a) => profile && a.cardId === profile.turn1CharId && a.slotIndex === 0) ??
      playCharActions.find((a) => a.slotIndex === 0) ??
      playCharActions[0];

    if (bestTurn1) {
      const cName = cardDB.getCardById(bestTurn1.cardId)?.name ?? 'your Character';
      if (context.selectedHandIdx === bestTurn1.handIndex) {
        return {
          liveCue: `Great! Now click the glowing Adventure Lane ${bestTurn1.slotIndex + 1} to deploy “${cName}”.`,
          hintText: `Click the highlighted empty box labeled “Lane ${bestTurn1.slotIndex + 1}” in the center Adventure Zone.`,
          highlightZone: 'lanes',
          recommendedHandIndex: bestTurn1.handIndex,
          recommendedSlotIndex: bestTurn1.slotIndex,
          recommendedButton: null,
        };
      }
      return {
        liveCue: `Click “${cName}” in your hand (glowing amber), then click Lane ${bestTurn1.slotIndex + 1} to play it.`,
        hintText: `Tap the glowing card “${cName}” at the bottom of the screen to select it, then click Lane ${bestTurn1.slotIndex + 1}.`,
        highlightZone: 'hand',
        recommendedHandIndex: bestTurn1.handIndex,
        recommendedSlotIndex: bestTurn1.slotIndex,
        recommendedButton: null,
      };
    }
  }

  // Step 4: Deploy a second Character if board has < 2 characters and one is playable
  if (activeLesson === 4 && playCharActions.length > 0) {
    const preferred =
      playCharActions.find((a) => profile && a.cardId === profile.synergyCharId) ??
      playCharActions.find((a) => a.slotIndex === 1) ??
      playCharActions[0];
    const cName = cardDB.getCardById(preferred.cardId)?.name ?? 'a Character';
    if (context.selectedHandIdx === preferred.handIndex) {
      return {
        liveCue: `Now click glowing Lane ${preferred.slotIndex + 1} to summon “${cName}” beside your ally!`,
        hintText: `Click Lane ${preferred.slotIndex + 1} in the center Adventure Zone to deploy “${cName}”.`,
        highlightZone: 'lanes',
        recommendedHandIndex: preferred.handIndex,
        recommendedSlotIndex: preferred.slotIndex,
        recommendedButton: null,
      };
    }
    return {
      liveCue: `Select “${cName}” from your hand and play it into an open Adventure Lane.`,
      hintText: `Click the glowing “${cName}” card in your hand, then click Lane ${preferred.slotIndex + 1}.`,
      highlightZone: 'hand',
      recommendedHandIndex: preferred.handIndex,
      recommendedSlotIndex: preferred.slotIndex,
      recommendedButton: null,
    };
  }

  // Step 5: Cast a playable Event if available
  if (activeLesson === 5 && playEventActions.length > 0) {
    const ev =
      playEventActions.find((a) => profile && a.cardId === profile.featuredEventId) ??
      playEventActions[0];
    const evName = cardDB.getCardById(ev.cardId)?.name ?? 'your Event';
    if (context.selectedHandIdx === ev.handIndex) {
      return {
        liveCue:
          ev.targetSlot !== undefined
            ? `Click the highlighted Character target to resolve “${evName}”.`
            : `Click “Cast Event → Retirement” in the glowing Event Cast Zone to resolve “${evName}”!`,
        hintText:
          ev.targetSlot !== undefined
            ? `Click the highlighted target button for “${evName}” to resolve its effect.`
            : `Click the bright blue “Cast Event” button just above your hand to resolve “${evName}”.`,
        highlightZone: ev.targetSlot !== undefined ? 'lanes' : 'event_zone',
        recommendedHandIndex: ev.handIndex,
        recommendedSlotIndex: ev.targetSlot ?? null,
        recommendedButton: ev.targetSlot !== undefined ? null : 'cast_event',
      };
    }
    return {
      liveCue: `Select Event “${evName}” in your hand to cast its deck effect!`,
      hintText: `Click the glowing Event card “${evName}” in your hand, then cast it.`,
      highlightZone: 'hand',
      recommendedHandIndex: ev.handIndex,
      recommendedSlotIndex: ev.targetSlot ?? null,
      recommendedButton: null,
    };
  }

  // Step 6: Adorn a playable Item if available
  if (activeLesson === 6 && playItemActions.length > 0) {
    const it =
      playItemActions.find((a) => profile && a.cardId === profile.featuredItemId) ??
      playItemActions[0];
    const itName = cardDB.getCardById(it.cardId)?.name ?? 'your Item';
    const hostCard = me.adventureSlots[it.targetSlot]
      ? cardDB.getCardById(me.adventureSlots[it.targetSlot]!.cardId)
      : null;
    if (context.selectedHandIdx === it.handIndex) {
      return {
        liveCue: `Click “${hostCard?.name ?? `Lane ${it.targetSlot + 1}`}” (or Attach Item Here) to adorn “${itName}”!`,
        hintText: `Click the green “Attach Item Here” button under Lane ${it.targetSlot + 1} to attach “${itName}”.`,
        highlightZone: 'lanes',
        recommendedHandIndex: it.handIndex,
        recommendedSlotIndex: it.targetSlot,
        recommendedButton: null,
      };
    }
    return {
      liveCue: `Select Item “${itName}” in your hand and attach it to ${hostCard?.name ?? 'an eligible Character'} in Lane ${it.targetSlot + 1}.`,
      hintText: `Click “${itName}” in your hand, then click ${hostCard?.name ?? `Lane ${it.targetSlot + 1}`} to adorn it.`,
      highlightZone: 'hand',
      recommendedHandIndex: it.handIndex,
      recommendedSlotIndex: it.targetSlot,
      recommendedButton: null,
    };
  }

  // General Main Phase guidance for Step 7-8 (Free play with optional smart Hint!)
  if (playCharActions.length > 0 && me.adventureSlots.filter(Boolean).length < 3) {
    // Prefer blocking Spike's unopposed attacker first, else claim an open lane
    const blocking = playCharActions.find((a) => opp.adventureSlots[getOpposingLaneIndex(a.slotIndex, state)] !== null);
    const chosen = blocking ?? playCharActions[0];
    const cName = cardDB.getCardById(chosen.cardId)?.name ?? 'a Character';
    return {
      liveCue:
        me.adventureSlots.some(Boolean)
          ? `Play more cards from your hand (like “${cName}”) or click “Enter Contact Phase” to clash and promote your Story!`
          : `Deploy “${cName}” into Lane ${chosen.slotIndex + 1} to build your battlefield presence.`,
      hintText: blocking
        ? `Defensive tip: Click “${cName}” and place it in Lane ${blocking.slotIndex + 1} to block Spike’s attacker, or click Enter Contact Phase.`
        : `Click “${cName}” in your hand and place it in Lane ${chosen.slotIndex + 1}, then click Enter Contact Phase!`,
      highlightZone: me.adventureSlots.some(Boolean) ? 'controls' : 'hand',
      recommendedHandIndex: chosen.handIndex,
      recommendedSlotIndex: chosen.slotIndex,
      recommendedButton: me.adventureSlots.some(Boolean) ? 'enter_contact' : null,
    };
  }

  return {
    liveCue: 'Your board is ready! Click “Enter Contact Phase” to battle in the Adventure Lanes and advance your Story.',
    hintText: 'Click the bright amber “Enter Contact Phase” button on the center bar.',
    highlightZone: 'controls',
    recommendedHandIndex: null,
    recommendedSlotIndex: null,
    recommendedButton: 'enter_contact',
  };
}

/**
 * Helper used in tests to confirm tutorial jump actions work cleanly through the real game engine.
 */
export function stepTutorialState(state: GameState, action: GameAction): GameState {
  return applyAction(state, action);
}
