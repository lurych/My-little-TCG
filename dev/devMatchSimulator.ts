import { cardDB } from '../data/cards/cardDatabase.ts';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks.ts';
import { chooseAIAction } from '../engine/aiOpponent.ts';
import { validateDeck } from '../engine/deckValidation.ts';
import { applyAction, createMatch, getLegalActions } from '../engine/gameEngine.ts';
import type { DeckList, KayouCard } from '../types/card.ts';
import type { AIDifficulty, AIPersonality, GameAction, GameState } from '../types/game.ts';

export interface TestDeckFilterCriteria {
  name?: string;
  setCode?: string; // 'ALL' or e.g. 'BP04'
  characterName?: string; // 'ALL' or e.g. 'Twilight Sparkle'
  abilityKeyword?: string; // 'ALL' | 'preplan' | 'activated' | 'appear' | 'farewell' | 'passive' | 'event' | 'item'
  maxHarmonyCost?: number;
}

/**
 * Generates a fully legal 1+50+15+4 test deck matching developer filter criteria
 * (respecting 4-copy limits per printedNumber and matching Story title stages I-IV).
 * Completely isolated — never touches player saves or real decks.
 */
export function generateDeveloperTestDeck(criteria: TestDeckFilterCriteria): {
  deck: DeckList;
  matchedCount: number;
  validationIssues: ReturnType<typeof validateDeck>;
} {
  const all = cardDB.getAllCards();
  const setFilter = criteria.setCode && criteria.setCode !== 'ALL' ? criteria.setCode : null;
  const charFilter = criteria.characterName && criteria.characterName !== 'ALL' ? criteria.characterName.toLowerCase() : null;
  const abFilter = criteria.abilityKeyword && criteria.abilityKeyword !== 'ALL' ? criteria.abilityKeyword.toLowerCase() : null;

  const matchesPref = (c: KayouCard): boolean => {
    if (setFilter && c.setCode !== setFilter) return false;
    if (charFilter && !c.name.toLowerCase().includes(charFilter) && c.primaryCharacter.toLowerCase() !== charFilter) {
      return false;
    }
    if (criteria.maxHarmonyCost !== undefined && c.harmonyCost > criteria.maxHarmonyCost) return false;
    if (abFilter) {
      if (abFilter === 'event' || abFilter === 'item') return c.subtype === abFilter;
      const inEffects = c.effects.some((e) => e.type.toLowerCase() === abFilter);
      const inText = c.rawEffectText.toLowerCase().includes(abFilter);
      if (!inEffects && !inText) return false;
    }
    return true;
  };

  // 1. Main Character
  const mainChars = all.filter((c) => c.subtype === 'main-character');
  const mainChar =
    mainChars.find((c) => matchesPref(c)) ??
    (charFilter ? mainChars.find((c) => c.name.toLowerCase().includes(charFilter)) : undefined) ??
    mainChars[0];

  // 2. Main Deck (50 cards: Characters, Events, Items, max 4 per printedNumber)
  const mainPool = all.filter((c) => c.subtype === 'character' || c.subtype === 'event' || c.subtype === 'item');
  const preferredMain = mainPool.filter(matchesPref);
  const fallbackMain = mainPool.filter((c) => !matchesPref(c));

  const mainDeckIds: string[] = [];
  const copiesByPrinted = new Map<string, number>();
  let matchedCount = 0;

  const addFromPool = (pool: KayouCard[], countMatches: boolean) => {
    for (const c of pool) {
      if (mainDeckIds.length >= 50) break;
      const cur = copiesByPrinted.get(c.printedNumber) ?? 0;
      const take = Math.min(4 - cur, 50 - mainDeckIds.length, countMatches ? 3 : 2);
      if (take <= 0) continue;
      for (let i = 0; i < take; i++) {
        mainDeckIds.push(c.id);
        if (countMatches) matchedCount++;
      }
      copiesByPrinted.set(c.printedNumber, cur + take);
    }
  };

  addFromPool(preferredMain, true);
  if (mainDeckIds.length < 50) addFromPool(fallbackMain, false);

  // 3. Scene Deck (15 cards, max 4 per printedNumber)
  const scenePool = all.filter((c) => c.subtype === 'scene');
  const prefScenes = scenePool.filter((c) => (!setFilter || c.setCode === setFilter) && c.isEveryday);
  const otherScenes = scenePool.filter((c) => !prefScenes.includes(c));
  const sceneDeckIds: string[] = [];
  const sceneCopies = new Map<string, number>();
  for (const s of [...prefScenes, ...otherScenes]) {
    if (sceneDeckIds.length >= 15) break;
    const cur = sceneCopies.get(s.printedNumber) ?? 0;
    const take = Math.min(4 - cur, 15 - sceneDeckIds.length, 3);
    if (take <= 0) continue;
    for (let i = 0; i < take; i++) sceneDeckIds.push(s.id);
    sceneCopies.set(s.printedNumber, cur + take);
  }

  // 4. Story Deck (4 stages I, II, III, IV sharing mainTitle)
  const storyCards = all.filter((c) => c.subtype === 'story' && c.mainTitle && c.storyStage);
  const byTitle = new Map<string, Map<string, KayouCard>>();
  for (const sc of storyCards) {
    if (!byTitle.has(sc.mainTitle!)) byTitle.set(sc.mainTitle!, new Map());
    const stageMap = byTitle.get(sc.mainTitle!)!;
    if (!stageMap.has(sc.storyStage!)) stageMap.set(sc.storyStage!, sc);
  }
  let storyDeckIds: string[] = [];
  for (const stageMap of byTitle.values()) {
    if (stageMap.has('I') && stageMap.has('II') && stageMap.has('III') && stageMap.has('IV')) {
      storyDeckIds = [
        stageMap.get('I')!.id,
        stageMap.get('II')!.id,
        stageMap.get('III')!.id,
        stageMap.get('IV')!.id,
      ];
      break;
    }
  }

  const now = Date.now();
  const deck: DeckList = {
    id: `dev-sim-deck-${now}`,
    name: criteria.name?.trim() || `Dev Test Deck (${setFilter || 'All Sets'})`,
    mainCharacterId: mainChar.id,
    mainDeckIds,
    sceneDeckIds,
    storyDeckIds,
    createdAt: now,
    updatedAt: now,
  };

  const validationIssues = validateDeck(deck);
  if (validationIssues.length > 0) {
    // Fallback to guaranteed legal starter deck if custom filter left a gap
    const fallback = buildLegalStarterDeck(STARTER_DECK_SPECS[0].id);
    return {
      deck: { ...fallback, name: `${deck.name} (Fallback Legal)` },
      matchedCount,
      validationIssues: validateDeck(fallback),
    };
  }

  return { deck, matchedCount, validationIssues };
}

export interface SimulatorStepResult {
  nextState: GameState;
  actionApplied: GameAction | null;
  actorIndex: 0 | 1 | null;
  stepsExecuted: number;
}

export function createIsolatedDevMatch(options: {
  deck0: DeckList;
  deck1: DeckList;
  player0Name?: string;
  player1Name?: string;
  p0Difficulty?: AIDifficulty;
  p0Personality?: AIPersonality;
  p1Difficulty?: AIDifficulty;
  p1Personality?: AIPersonality;
}): GameState {
  return createMatch({
    mode: 'casual_ai',
    player0: {
      id: 'dev-sim-p0',
      name: options.player0Name || 'Dev Simulator P1',
      deck: options.deck0,
      isAI: true,
      aiDifficulty: options.p0Difficulty ?? 'Advanced',
      aiPersonality: options.p0Personality ?? 'Balanced',
    },
    player1: {
      id: 'dev-sim-p1',
      name: options.player1Name || 'Dev Simulator P2',
      deck: options.deck1,
      isAI: true,
      aiDifficulty: options.p1Difficulty ?? 'Intermediate',
      aiPersonality: options.p1Personality ?? 'Aggressive',
    },
  });
}

export function stepSingleSimulatorAction(
  state: GameState,
  aiConfig: {
    p0Difficulty: AIDifficulty;
    p0Personality: AIPersonality;
    p1Difficulty: AIDifficulty;
    p1Personality: AIPersonality;
  }
): SimulatorStepResult {
  if (state.phase === 'GAME_OVER') {
    return { nextState: state, actionApplied: null, actorIndex: null, stepsExecuted: 0 };
  }

  // Apply selected AI difficulty/personality for this isolated simulation step
  state.players[0].aiDifficulty = aiConfig.p0Difficulty;
  state.players[0].aiPersonality = aiConfig.p0Personality;
  state.players[1].aiDifficulty = aiConfig.p1Difficulty;
  state.players[1].aiPersonality = aiConfig.p1Personality;

  // Determine who needs to act next (handles sequential Mulligan, PendingDecision, Contact Inspo Boost, or ActivePlayer)
  let actor: 0 | 1 = state.activePlayer;
  if (state.phase === 'MULLIGAN') {
    const first = state.startingPlayer;
    const second: 0 | 1 = first === 0 ? 1 : 0;
    if (!state.mulliganState[first].completed) actor = first;
    else if (!state.mulliganState[second].completed) actor = second;
  } else if (state.pendingDecision) {
    actor = state.pendingDecision.playerIndex;
  } else if (state.phase === 'CONTACT' && state.contact?.awaitingInspoBoostDecision) {
    actor = state.contact.inspoBoostActivePlayer;
  } else {
    const legalActive = getLegalActions(state, state.activePlayer);
    if (legalActive.length === 0) {
      const other: 0 | 1 = state.activePlayer === 0 ? 1 : 0;
      if (getLegalActions(state, other).length > 0) actor = other;
    }
  }

  const action = chooseAIAction(state, actor) ?? getLegalActions(state, actor)[0] ?? null;

  if (!action) {
    return { nextState: state, actionApplied: null, actorIndex: actor, stepsExecuted: 0 };
  }

  const nextState = applyAction(state, action);
  return { nextState, actionApplied: action, actorIndex: actor, stepsExecuted: 1 };
}

export function stepFullSimulatorTurn(
  state: GameState,
  aiConfig: {
    p0Difficulty: AIDifficulty;
    p0Personality: AIPersonality;
    p1Difficulty: AIDifficulty;
    p1Personality: AIPersonality;
  },
  maxActions = 40
): SimulatorStepResult {
  const startTurn = state.turnNumber;
  const startActive = state.activePlayer;
  let cur = state;
  let lastAction: GameAction | null = null;
  let lastActor: 0 | 1 | null = null;
  let count = 0;

  while (count < maxActions && cur.phase !== 'GAME_OVER') {
    const res = stepSingleSimulatorAction(cur, aiConfig);
    if (!res.actionApplied) break;
    cur = res.nextState;
    lastAction = res.actionApplied;
    lastActor = res.actorIndex;
    count++;
    if (cur.turnNumber > startTurn || (cur.phase !== 'MULLIGAN' && cur.activePlayer !== startActive && startTurn > 0)) {
      break;
    }
  }

  return { nextState: cur, actionApplied: lastAction, actorIndex: lastActor, stepsExecuted: count };
}
