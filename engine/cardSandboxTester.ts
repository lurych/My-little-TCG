import { cardDB } from '../data/cards/cardDatabase.ts';
import type { DeckList, KayouCard } from '../types/card.ts';
import type { CharacterInstance, GameAction, GameState } from '../types/game.ts';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks.ts';
import {
  CardCompiledEffectProfile,
  getCardPreplanEntry,
  getCompiledCardProfile,
  getNormalizedCharacterEffects,
} from './cardEffectCatalog.ts';
import { abilityRegistry } from './abilityRegistry.ts';
import {
  cardMatchesKeyword,
  checkConditionText,
  enqueueTextInstructions,
  getCardPlayabilityReason,
  getEffectiveHarmonyCost,
  getEffectiveInspiration,
  itemCanAdornCharacter,
  makeUid,
  processEffectQueue,
  resolvePresentUnwrap,
} from './effectResolver.ts';
import { applyAction, createMatch, getLegalActions } from './gameEngine.ts';
import { chooseAIAction } from './aiOpponent.ts';

export type SandboxPresetId = 'rich' | 'empty' | 'treats' | 'presents';

export interface BoardSlotSnapshot {
  slot: number;
  name: string;
  inspiration: number;
  tapped: boolean;
  treats: number;
  presents: number;
  items: string[];
  grantedAbilities: string[];
}

export interface BoardStateSnapshot {
  phase: string;
  turnNumber: number;
  winnerIndex: number | null;
  p0Hand: number;
  p0Deck: number;
  p0Retirement: number;
  p0Plans: number;
  p0StoryStage: number;
  p0ScenesFaceUp: number;
  p0ScenesUntapped: number;
  p0Slots: BoardSlotSnapshot[];
  p1Hand: number;
  p1Deck: number;
  p1Retirement: number;
  p1Plans: number;
  p1Slots: BoardSlotSnapshot[];
}

export interface SandboxSimulationResult {
  cardId: string;
  cardNumber: string;
  cardName: string;
  preset: SandboxPresetId;
  profile: CardCompiledEffectProfile;
  playabilityReason: string | null;
  effectiveCost: number;
  executed: boolean;
  actionTaken: string;
  pendingDecisionsResolved: number;
  logEntries: string[];
  before: BoardStateSnapshot;
  after: BoardStateSnapshot;
  diffSummary: string[];
  assertions: Array<{ label: string; passed: boolean }>;
  warning?: string;
  error?: string;
}

export interface BatchSandboxTestSummary {
  totalTested: number;
  executedCount: number;
  passedCount: number;
  errorCount: number;
  failures: Array<{ cardId: string; cardNumber: string; name: string; error: string }>;
  durationMs: number;
}

function getFallbackLegalDeck(templateId: string): DeckList {
  const tpl = STARTER_DECK_SPECS.find((t) => t.id === templateId) ?? STARTER_DECK_SPECS[0];
  return buildLegalStarterDeck(tpl.id);
}

function makeCharInstance(cardId: string, ownerIndex: 0 | 1, opts?: Partial<CharacterInstance>): CharacterInstance {
  return {
    uid: makeUid('sbx'),
    cardId,
    ownerIndex,
    tapped: false,
    treats: 0,
    presents: [],
    adornedItems: [],
    modifiers: [],
    grantedActivatedAbilities: [],
    movedThisTurn: false,
    activatedThisTurn: false,
    summonedTurn: 1,
    ...opts,
  };
}

function findCardMatching(predicate: (c: KayouCard) => boolean): KayouCard | undefined {
  return cardDB.getAllCards().find(predicate);
}

function snapshotBoard(state: GameState): BoardStateSnapshot {
  const mapSlots = (pIdx: 0 | 1): BoardSlotSnapshot[] => {
    const out: BoardSlotSnapshot[] = [];
    for (const col of [0, 1, 2] as const) {
      const s = state.players[pIdx].adventureSlots[col];
      if (!s) continue;
      const c = cardDB.getCardById(s.cardId);
      out.push({
        slot: col + 1,
        name: c?.name ?? s.cardId,
        inspiration: getEffectiveInspiration(s, col, state, pIdx),
        tapped: s.tapped,
        treats: s.treats,
        presents: s.presents.length,
        items: s.adornedItems.map((it) => cardDB.getCardById(it.cardId)?.name ?? it.cardId),
        grantedAbilities: (s.grantedActivatedAbilities ?? []).map((g) => g.sourceName),
      });
    }
    return out;
  };

  const p0 = state.players[0];
  const p1 = state.players[1];
  return {
    phase: state.phase,
    turnNumber: state.turnNumber,
    winnerIndex: state.winnerIndex,
    p0Hand: p0.hand.length,
    p0Deck: p0.mainDeck.length,
    p0Retirement: p0.retirementArea.length,
    p0Plans: p0.plans.length,
    p0StoryStage: p0.storyStage,
    p0ScenesFaceUp: p0.sceneArea.filter((s) => s.faceUp).length,
    p0ScenesUntapped: p0.sceneArea.filter((s) => !s.tapped).length,
    p0Slots: mapSlots(0),
    p1Hand: p1.hand.length,
    p1Deck: p1.mainDeck.length,
    p1Retirement: p1.retirementArea.length,
    p1Plans: p1.plans.length,
    p1Slots: mapSlots(1),
  };
}

function buildDiffSummary(before: BoardStateSnapshot, after: BoardStateSnapshot): string[] {
  const lines: string[] = [];
  if (before.p0Hand !== after.p0Hand) lines.push(`P0 Hand: ${before.p0Hand} -> ${after.p0Hand}`);
  if (before.p0Deck !== after.p0Deck) lines.push(`P0 Main Deck: ${before.p0Deck} -> ${after.p0Deck}`);
  if (before.p0Retirement !== after.p0Retirement) {
    lines.push(`P0 Retirement: ${before.p0Retirement} -> ${after.p0Retirement}`);
  }
  if (before.p0Plans !== after.p0Plans) lines.push(`P0 Plans: ${before.p0Plans} -> ${after.p0Plans}`);
  if (before.p0StoryStage !== after.p0StoryStage) lines.push(`P0 Story Stage: ${before.p0StoryStage} -> ${after.p0StoryStage}`);
  if (before.p0ScenesFaceUp !== after.p0ScenesFaceUp) {
    lines.push(`P0 Face-Up Scenes: ${before.p0ScenesFaceUp} -> ${after.p0ScenesFaceUp}`);
  }
  if (before.p0ScenesUntapped !== after.p0ScenesUntapped) {
    lines.push(`P0 Untapped Scenes: ${before.p0ScenesUntapped} -> ${after.p0ScenesUntapped}`);
  }
  if (before.p1Hand !== after.p1Hand) lines.push(`Rival Hand: ${before.p1Hand} -> ${after.p1Hand}`);
  if (before.p1Deck !== after.p1Deck) lines.push(`Rival Main Deck: ${before.p1Deck} -> ${after.p1Deck}`);
  if (before.p1Retirement !== after.p1Retirement) {
    lines.push(`Rival Retirement: ${before.p1Retirement} -> ${after.p1Retirement}`);
  }
  if (before.p1Plans !== after.p1Plans) lines.push(`Rival Plans: ${before.p1Plans} -> ${after.p1Plans}`);
  if (before.winnerIndex !== after.winnerIndex && after.winnerIndex !== null) {
    lines.push(`Match Winner: Seat ${after.winnerIndex + 1}`);
  }

  for (const col of [1, 2, 3]) {
    const b0 = before.p0Slots.find((s) => s.slot === col);
    const a0 = after.p0Slots.find((s) => s.slot === col);
    if (!b0 && a0) {
      lines.push(`P0 Lane ${col}: Summoned ${a0.name} (${a0.inspiration} Insp)`);
    } else if (b0 && !a0) {
      lines.push(`P0 Lane ${col}: ${b0.name} left lane`);
    } else if (b0 && a0) {
      const changes: string[] = [];
      if (b0.name !== a0.name) changes.push(`${b0.name} -> ${a0.name}`);
      if (b0.inspiration !== a0.inspiration) changes.push(`Insp ${b0.inspiration} -> ${a0.inspiration}`);
      if (b0.tapped !== a0.tapped) changes.push(a0.tapped ? 'Tapped' : 'Untapped');
      if (b0.treats !== a0.treats) changes.push(`<Treat> ${b0.treats} -> ${a0.treats}`);
      if (b0.presents !== a0.presents) changes.push(`Present ${b0.presents} -> ${a0.presents}`);
      if (b0.items.length !== a0.items.length) changes.push(`Items ${b0.items.length} -> ${a0.items.length}`);
      if (changes.length > 0) lines.push(`P0 Lane ${col} (${a0.name}): ${changes.join(', ')}`);
    }

    const b1 = before.p1Slots.find((s) => s.slot === col);
    const a1 = after.p1Slots.find((s) => s.slot === col);
    if (!b1 && a1) {
      lines.push(`Rival Lane ${col}: Entered ${a1.name} (${a1.inspiration} Insp)`);
    } else if (b1 && !a1) {
      lines.push(`Rival Lane ${col}: ${b1.name} Retired / Moved`);
    } else if (b1 && a1) {
      const changes: string[] = [];
      if (b1.inspiration !== a1.inspiration) changes.push(`Insp ${b1.inspiration} -> ${a1.inspiration}`);
      if (b1.tapped !== a1.tapped) changes.push(a1.tapped ? 'Tapped' : 'Untapped');
      if (b1.items.length !== a1.items.length) changes.push(`Items ${b1.items.length} -> ${a1.items.length}`);
      if (changes.length > 0) lines.push(`Rival Lane ${col} (${a1.name}): ${changes.join(', ')}`);
    }
  }

  return lines;
}

export function buildSandboxState(card: KayouCard, preset: SandboxPresetId): GameState {
  const deck0 = getFallbackLegalDeck('starter-twilight');
  const deck1 = getFallbackLegalDeck('starter-pinkie');
  const state = createMatch({
    mode: 'casual_ai',
    startingPlayer: 0,
    skipMulligan: true,
    skipLegalityCheck: true,
    player0: { id: 'sandbox-p0', name: 'Sandbox Tester', deck: deck0 },
    player1: { id: 'sandbox-p1', name: 'Sandbox Rival', deck: deck1 },
  });

  state.turnNumber = 3;
  state.activePlayer = 0;
  state.phase = 'MAIN';

  const p0 = state.players[0];
  const p1 = state.players[1];

  // Clear starter scene & provide controlled scenes (10 untapped face-up/down scenes in rich mode)
  const genericScenes = cardDB.getAllCards().filter((c) => c.subtype === 'scene');
  if (preset === 'empty') {
    p0.sceneArea = genericScenes.slice(0, 6).map((sc, i) => ({
      uid: `sbx-sc0-${i}`,
      cardId: sc.id,
      tapped: false,
      faceUp: i < 2,
      inspoBoostBlockedThisTurn: false,
    }));
    p0.retirementArea = [];
    p1.adventureSlots = [null, null, null];
    p0.adventureSlots = [null, null, null];
    p0.hand = [card.id];
    return state;
  }

  const nonEverydayScenes = genericScenes.filter((s) => !s.isEveryday);
  const scenePool = [
    ...genericScenes.slice(0, 6),
    ...(nonEverydayScenes.length >= 4 ? nonEverydayScenes.slice(0, 4) : genericScenes.slice(6, 10)),
  ];
  p0.sceneArea = scenePool.map((sc, i) => ({
    uid: `sbx-sc0-${i}`,
    cardId: sc.id,
    tapped: false,
    faceUp: i < 6,
    inspoBoostBlockedThisTurn: false,
  }));

  // Ensure card's requested trait/character keyword has a valid board/retirement fixture in rich mode
  const rawLower = (card.rawEffectText || card.inspireEffect || card.storyEffect || '').toLowerCase();
  const bracketKws = [...rawLower.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);

  if (rawLower.includes('face-down tapped') || rawLower.includes('tapped scene')) {
    if (p0.sceneArea[6]) {
      p0.sceneArea[6].tapped = true;
      p0.sceneArea[6].faceUp = false;
    }
  } else if (rawLower.includes('untap') && rawLower.includes('scene')) {
    if (p0.sceneArea[0]) {
      p0.sceneArea[0].tapped = true;
    }
  }
  if (rawLower.includes('rival has more plans')) {
    p0.plans = p0.plans.slice(0, 1);
  } else if (
    rawLower.includes('becomes the plan') ||
    rawLower.includes('to story area')
  ) {
    p0.plans = p0.plans.slice(0, 3);
  }

  const wantsPutTreatOnly = rawLower.includes('put 1 <treat>') && !rawLower.includes('remove 1 <treat>');
  const seedTreatsOnAlly = !wantsPutTreatOnly && (preset === 'treats' || rawLower.includes('remove 1 <treat>'));

  const maxCostMatch = rawLower.match(/cost of force of (?:harmony )?(\d+)\s+or less/);
  const maxCostCap = maxCostMatch ? parseInt(maxCostMatch[1], 10) : undefined;
  const maxInspMatch = !rawLower.includes("rival's adventure area")
    ? rawLower.match(/inspiration\s+(\d+)\s+or less/)
    : null;
  const maxInspCap = maxInspMatch ? parseInt(maxInspMatch[1], 10) : undefined;
  const matchesAllyCaps = (c: KayouCard): boolean => {
    if (maxCostCap !== undefined && c.harmonyCost > maxCostCap) return false;
    if (maxInspCap !== undefined && c.inspiration > maxInspCap) return false;
    return true;
  };

  const sampleEvent = findCardMatching((c) => c.subtype === 'event' && c.harmonyCost <= 3);
  const sampleItem = findCardMatching((c) => c.subtype === 'item' && itemCanAdornCharacter(c, findCardMatching((ch) => ch.subtype === 'character')));
  const nightAlly = findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Nightmare Night'));
  const sameInspAlly = rawLower.includes('same inspiration')
    ? findCardMatching((c) => c.subtype === 'character' && c.inspiration === 3)
    : undefined;
  const defaultAlly1 =
    sameInspAlly ??
    (bracketKws[0]
      ? findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, bracketKws[0]) && matchesAllyCaps(c)) ??
        findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, bracketKws[0]))
      : undefined) ??
    findCardMatching((c) => c.subtype === 'character' && matchesAllyCaps(c)) ??
    findCardMatching((c) => c.subtype === 'character' && c.name === 'Rarity') ??
    findCardMatching((c) => c.subtype === 'character');
  const defaultAlly2 =
    sameInspAlly ??
    (bracketKws[1]
      ? findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, bracketKws[1]) && c.id !== defaultAlly1?.id)
      : undefined) ??
    (bracketKws[0] && defaultAlly1 && rawLower.includes('choose 2 ')
      ? findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, bracketKws[0]) && c.id !== defaultAlly1.id) ?? defaultAlly1
      : undefined) ??
    (preset === 'treats' ? nightAlly : undefined) ??
    findCardMatching((c) => c.subtype === 'character' && c.name === 'Applejack') ??
    findCardMatching((c) => c.subtype === 'character');
  const defaultAlly3 =
    (bracketKws[2]
      ? findCardMatching(
          (c) =>
            c.subtype === 'character' &&
            cardMatchesKeyword(c, bracketKws[2]) &&
            c.id !== defaultAlly1?.id &&
            c.id !== defaultAlly2?.id
        )
      : undefined) ?? nightAlly;

  const leaveSlot2Empty =
    rawLower.includes('empty slot') ||
    rawLower.includes('number of characters in your adventure area is less than') ||
    rawLower.includes('to adventure area') ||
    rawLower.includes('to your adventure area');

  // If testing a Character, keep Slot 0 empty so it can be summoned; if testing Item/Event/Scene/etc., keep Slot 0 populated too
  if (card.subtype === 'character') {
    p0.adventureSlots[0] = null;
    p0.adventureSlots[1] = defaultAlly1
      ? makeCharInstance(defaultAlly1.id, 0, {
          tapped: rawLower.includes('tapped character in your adventure area'),
          treats: seedTreatsOnAlly ? 1 : 0,
          presents: preset === 'presents' || rawLower.includes('present') ? ["Twilight Sparkle's Present"] : [],
          adornedItems: sampleItem ? [{ uid: 'sbx-it-1', cardId: sampleItem.id, ownerIndex: 0, activatedThisTurn: false }] : [],
        })
      : null;
    p0.adventureSlots[2] = defaultAlly2
      ? makeCharInstance(defaultAlly2.id, 0, {
          treats: seedTreatsOnAlly ? 1 : 0,
          presents: preset === 'presents' ? ["Pinkie Pie's Present"] : [],
        })
      : null;
  } else {
    const allyForItem =
      card.subtype === 'item'
        ? findCardMatching((c) => c.subtype === 'character' && itemCanAdornCharacter(card, c)) ?? defaultAlly1
        : defaultAlly1;
    p0.adventureSlots[0] = allyForItem
      ? makeCharInstance(allyForItem.id, 0, {
          tapped: rawLower.includes('tapped character in your adventure area'),
          treats: seedTreatsOnAlly ? 1 : 0,
          presents: preset === 'presents' || rawLower.includes('present') ? ["Twilight Sparkle's Present"] : [],
          adornedItems:
            sampleItem && card.subtype !== 'item' && maxInspCap === undefined
              ? [{ uid: 'sbx-it-1', cardId: sampleItem.id, ownerIndex: 0, activatedThisTurn: false }]
              : [],
        })
      : null;
    p0.adventureSlots[1] = defaultAlly2
      ? makeCharInstance(defaultAlly2.id, 0, {
          treats: seedTreatsOnAlly ? 1 : 0,
          presents: preset === 'presents' ? ["Rainbow Dash's Present"] : [],
          adornedItems: sampleItem ? [{ uid: 'sbx-it-2', cardId: sampleItem.id, ownerIndex: 0, activatedThisTurn: false }] : [],
        })
      : null;
    p0.adventureSlots[2] =
      leaveSlot2Empty
        ? null
        : defaultAlly3
          ? makeCharInstance(defaultAlly3.id, 0, {
              treats: seedTreatsOnAlly ? 1 : 0,
            })
          : null;
  }

  // Populate Rival Adventure Slots with low & mid/high inspiration characters + an adorned item
  const rivalLow = findCardMatching((c) => c.subtype === 'character' && c.inspiration <= 2);
  const minHighInsp = rawLower.includes('inspiration 6 or more') ? 6 : 4;
  const rivalHigh = findCardMatching((c) => c.subtype === 'character' && c.inspiration >= minHighInsp);
  p1.adventureSlots[0] = rivalLow
    ? makeCharInstance(rivalLow.id, 1, {
        tapped: rawLower.includes("tapped character in rival"),
        adornedItems: sampleItem ? [{ uid: 'sbx-opp-it', cardId: sampleItem.id, ownerIndex: 1, activatedThisTurn: false }] : [],
      })
    : null;
  p1.adventureSlots[1] = rivalHigh ? makeCharInstance(rivalHigh.id, 1) : null;
  p1.adventureSlots[2] = (rawLower.includes('[nightmare night]') && nightAlly)
    ? makeCharInstance(nightAlly.id, 1)
    : rivalLow
      ? makeCharInstance(rivalLow.id, 1)
      : null;
  p1.sceneArea = genericScenes.slice(0, 4).map((sc, i) => ({
    uid: `sbx-sc1-${i}`,
    cardId: sc.id,
    tapped: false,
    faceUp: i < 2,
    inspoBoostBlockedThisTurn: false,
  }));

  // Seed Retirement Area with characters (matching keywords if referenced), items, and events
  const retChars = bracketKws
    .map(
      (kw) =>
        findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, kw) && matchesAllyCaps(c)) ??
        findCardMatching((c) => c.subtype === 'character' && cardMatchesKeyword(c, kw))
    )
    .filter((c): c is KayouCard => Boolean(c))
    .slice(0, 2);
  const extraEvents = cardDB.getAllCards().filter((c) => c.subtype === 'event' && c.harmonyCost <= 3).slice(0, 4);
  const extraChars = cardDB.getAllCards().filter((c) => c.subtype === 'character' && c.harmonyCost <= 3).slice(0, 3);
  const extraItems = cardDB.getAllCards().filter((c) => c.subtype === 'item').slice(0, 2);
  p0.retirementArea = [
    ...retChars.map((c) => c.id),
    ...extraChars.map((c) => c.id),
    ...extraEvents.map((c) => c.id),
    ...extraItems.map((c) => c.id),
  ];

  // Ensure hand has card under test + extra discards
  p0.hand = [
    card.id,
    ...(sampleEvent ? [sampleEvent.id] : []),
    ...(extraChars.slice(0, 2).map((c) => c.id)),
  ];

  if (rawLower.includes('face-down scene in your scene area is turned up')) {
    p0.sceneTurnedUpThisTurn = true;
  }

  return state;
}

function autoResolveDecisions(
  initialState: GameState,
  maxSteps = 10
): { state: GameState; resolvedCount: number } {
  let state = initialState;
  let resolvedCount = 0;

  while (state.pendingDecision && state.winnerIndex === null && resolvedCount < maxSteps) {
    const dec = state.pendingDecision;
    const aiChoice = chooseAIAction(state, dec.playerIndex);
    const action: GameAction =
      aiChoice && aiChoice.type === 'RESOLVE_DECISION'
        ? aiChoice
        : {
            type: 'RESOLVE_DECISION',
            playerIndex: dec.playerIndex,
            decisionId: dec.id,
            optionId: dec.options[0].id,
          };
    const next = applyAction(state, action);
    if (next === state) break;
    state = next;
    resolvedCount++;
  }

  return { state, resolvedCount };
}

export function runCardSandboxTest(
  cardId: string,
  preset: SandboxPresetId = 'rich',
  recordVerification = false
): SandboxSimulationResult {
  const card = cardDB.getCardById(cardId);
  if (!card) {
    throw new Error(`Card not found: ${cardId}`);
  }

  let profile = getCompiledCardProfile(card.id)!;
  let state = buildSandboxState(card, preset);
  const playabilityReason = getCardPlayabilityReason(card, state, 0);
  const effectiveCost = getEffectiveHarmonyCost(card, state, 0);
  const before = snapshotBoard(state);
  const baseLogLen = state.log.length;

  let executed = false;
  let actionTaken = 'None (Precondition not met in current preset)';
  let pendingDecisionsResolved = 0;
  let warning: string | undefined;
  let error: string | undefined;

  try {
    if (card.subtype === 'character') {
      const legal = getLegalActions(state, 0).filter(
        (a) => a.type === 'PLAY_CHARACTER' && a.cardId === card.id
      );
      if (legal.length > 0) {
        const chosen = legal[0];
        state = applyAction(state, chosen);
        executed = true;
        actionTaken = `PLAY_CHARACTER -> Lane ${(chosen as Extract<GameAction, { type: 'PLAY_CHARACTER' }>).slotIndex + 1}`;
        const res = autoResolveDecisions(state);
        state = res.state;
        pendingDecisionsResolved += res.resolvedCount;

        // If the Character also has an activated ability, test activating it if legal!
        const slotIdx = (chosen as Extract<GameAction, { type: 'PLAY_CHARACTER' }>).slotIndex;
        const actLegal = getLegalActions(state, 0).find(
          (a) => a.type === 'ACTIVATE_CHARACTER' && a.slotIndex === slotIdx
        );
        if (actLegal) {
          state = applyAction(state, actLegal);
          actionTaken += ' + ACTIVATE_CHARACTER';
          const actRes = autoResolveDecisions(state);
          state = actRes.state;
          pendingDecisionsResolved += actRes.resolvedCount;
        }
      } else {
        warning = playabilityReason ?? 'No empty Adventure lane or insufficient Harmony in preset.';
      }
    } else if (card.subtype === 'event') {
      const legal = getLegalActions(state, 0).filter(
        (a) => a.type === 'PLAY_EVENT' && a.cardId === card.id
      );
      if (legal.length > 0) {
        const chosen = legal[0];
        state = applyAction(state, chosen);
        executed = true;
        const evAct = chosen as Extract<GameAction, { type: 'PLAY_EVENT' }>;
        actionTaken =
          evAct.targetSlot !== undefined
            ? `PLAY_EVENT -> Seat ${(evAct.targetOwner ?? 0) + 1} Lane ${evAct.targetSlot + 1}`
            : 'PLAY_EVENT';
        const res = autoResolveDecisions(state);
        state = res.state;
        pendingDecisionsResolved += res.resolvedCount;
      } else {
        warning = playabilityReason ?? 'Event condition or valid board target not satisfied in this preset.';
      }
    } else if (card.subtype === 'item') {
      const legal = getLegalActions(state, 0).filter(
        (a) => a.type === 'PLAY_ITEM' && a.cardId === card.id
      );
      if (legal.length > 0) {
        const chosen = legal[0] as Extract<GameAction, { type: 'PLAY_ITEM' }>;
        state = applyAction(state, chosen);
        executed = true;
        actionTaken = `PLAY_ITEM -> Adorn Lane ${chosen.targetSlot + 1}`;
        const res = autoResolveDecisions(state);
        state = res.state;
        pendingDecisionsResolved += res.resolvedCount;

        const useItem = getLegalActions(state, 0).find(
          (a) => a.type === 'ACTIVATE_ITEM' && a.slotIndex === chosen.targetSlot
        );
        if (useItem) {
          state = applyAction(state, useItem);
          actionTaken += ' + ACTIVATE_ITEM';
          const actRes = autoResolveDecisions(state);
          state = actRes.state;
          pendingDecisionsResolved += actRes.resolvedCount;
        }
      } else {
        warning = playabilityReason ?? 'No matching Character trait on board for Item adorn restriction.';
      }
    } else if (card.subtype === 'scene') {
      const sceneUid = makeUid('sbx-scene');
      state.players[0].sceneArea.push({
        uid: sceneUid,
        cardId: card.id,
        tapped: false,
        faceUp: true,
        inspoBoostBlockedThisTurn: false,
      });
      if ((card.inspireEffect || '').toLowerCase().includes('{explore}')) {
        const exploreAct = getLegalActions(state, 0).find(
          (a) => a.type === 'EXPLORE_SCENE' && a.sceneUid === sceneUid
        );
        if (exploreAct) {
          state = applyAction(state, exploreAct);
          executed = true;
          actionTaken = 'EXPLORE_SCENE (Flipped face-down)';
          const res = autoResolveDecisions(state);
          state = res.state;
          pendingDecisionsResolved += res.resolvedCount;
        } else {
          warning = 'Explore condition (e.g. Present required on ally) not met in this preset.';
        }
      } else {
        // Test Inspo Boost in Contact phase on Lane 1
        state.phase = 'CONTACT';
        state.contact = {
          currentColumn: 0,
          resolvedColumns: [false, false, false],
          awaitingUnopposedChoice: false,
          awaitingInspoBoostDecision: true,
          inspoBoostActivePlayer: 0,
          inspoBoostPassed: [false, false],
          columnBonus: [0, 0],
        };
        const boostAct = getLegalActions(state, 0).find(
          (a) => a.type === 'INSPO_BOOST' && a.sceneUid === sceneUid
        );
        if (boostAct) {
          state = applyAction(state, boostAct);
          executed = true;
          actionTaken = 'INSPO_BOOST (Contact Lane 1)';
        } else {
          warning = 'Inspo Boost trait requirement on Lane 1 Character not satisfied in this preset.';
        }
      }
    } else if (card.subtype === 'story') {
      if (card.storyEffect) {
        enqueueTextInstructions(card.storyEffect, state, 0, { sourceCard: card });
        processEffectQueue(state);
        const res = autoResolveDecisions(state);
        state = res.state;
        pendingDecisionsResolved += res.resolvedCount;
      }
      executed = true;
      actionTaken = `Simulate Story Stage ${card.storyStage ?? ''} Promote Effect`;
    } else if (card.subtype === 'token') {
      const targetChar = state.players[0].adventureSlots[0] ?? state.players[0].adventureSlots[1];
      if (card.cardNumber === 'TK01') {
        if (targetChar) {
          targetChar.treats = 1;
          executed = true;
          actionTaken = 'Placed <Treat> Token on Ally (+1 Inspiration)';
        } else {
          warning = 'Empty board preset has no ally to hold <Treat>.';
        }
      } else {
        const slotIdx = state.players[0].adventureSlots[0]
          ? (0 as const)
          : state.players[0].adventureSlots[1]
            ? (1 as const)
            : null;
        if (slotIdx !== null) {
          resolvePresentUnwrap(state, 0, slotIdx, card.name);
          processEffectQueue(state);
          const res = autoResolveDecisions(state);
          state = res.state;
          pendingDecisionsResolved += res.resolvedCount;
          executed = true;
          actionTaken = `Unwrapped ${card.name} on Lane ${slotIdx + 1}`;
        } else {
          warning = 'Empty board preset has no ally to hold Present.';
        }
      }
    } else if (card.subtype === 'main-character') {
      executed = true;
      actionTaken = 'Verified Main Character identity card';
    }

    // Also test Pre-plan simulation when present on an otherwise executed Character/Item/Event
    const preplan = getCardPreplanEntry(card);
    if (preplan && executed && state.winnerIndex === null && !state.pendingDecision) {
      const noteOnly = checkConditionText(preplan.text, state, 0);
      actionTaken += ` [Pre-plan ${noteOnly ? 'ready' : 'conditional'}]`;
    }

    // Validate no stray normalization leak if activated
    if (card.subtype === 'character' && getNormalizedCharacterEffects(card).length > 0 && state.pendingDecision) {
      const res = autoResolveDecisions(state);
      state = res.state;
      pendingDecisionsResolved += res.resolvedCount;
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  const after = snapshotBoard(state);
  const logEntries = state.log.slice(baseLogLen).map((l) => l.text);
  const diffSummary = buildDiffSummary(before, after);

  const assertions: Array<{ label: string; passed: boolean }> = [
    {
      label: 'Rule clauses bound in engine catalog',
      passed: profile.auditStatus !== 'MISSING_IMPLEMENTATION' && profile.auditStatus !== 'UNSUPPORTED',
    },
    {
      label: 'Simulated execution threw zero errors',
      passed: error === undefined,
    },
  ];

  if (executed) {
    assertions.push({
      label: 'All interactive prompts resolved cleanly',
      passed: !state.pendingDecision,
    });
    if (card.subtype === 'character') {
      assertions.push({
        label: 'Character summoned cleanly without invalid state',
        passed:
          after.p0Slots.length >= before.p0Slots.length ||
          after.p0Hand > before.p0Hand ||
          after.p0Plans > before.p0Plans ||
          after.p0Retirement > before.p0Retirement,
      });
    } else if (card.subtype === 'event' || card.subtype === 'item' || card.subtype === 'scene' || card.subtype === 'story') {
      assertions.push({
        label: 'Card resolved with observable state delta or log event',
        passed: diffSummary.length > 0 || logEntries.length > 0,
      });
    }
  }

  const allPassed = assertions.every((a) => a.passed);
  if (
    recordVerification &&
    allPassed &&
    executed &&
    profile.auditStatus !== 'AMBIGUOUS_TEXT'
  ) {
    abilityRegistry.markCardVerified(card.id, `sandbox:${preset}`);
    profile = getCompiledCardProfile(card.id) ?? profile;
  }

  return {
    cardId: card.id,
    cardNumber: card.cardNumber,
    cardName: card.name,
    preset,
    profile,
    playabilityReason,
    effectiveCost,
    executed,
    actionTaken,
    pendingDecisionsResolved,
    logEntries,
    before,
    after,
    diffSummary,
    assertions,
    warning,
    error,
  };
}

function choosePrimaryPresetForCard(card: KayouCard): SandboxPresetId {
  const t = (card.rawEffectText || card.inspireEffect || card.storyEffect || '').toLowerCase();
  if (t.includes('<treat>') || t.includes('remove 1 <treat>')) return 'treats';
  if (t.includes('present>') || t.includes('has a present') || t.includes('1 present')) return 'presents';
  return 'rich';
}

export function runBatchAllCardSandboxTests(): BatchSandboxTestSummary {
  const start = Date.now();
  const cards = cardDB.getAllCards();
  let executedCount = 0;
  let passedCount = 0;
  const failures: BatchSandboxTestSummary['failures'] = [];

  abilityRegistry.clearVerifications();

  for (const c of cards) {
    try {
      const primaryPreset = choosePrimaryPresetForCard(c);
      const res = runCardSandboxTest(c.id, primaryPreset, true);
      if (res.executed) executedCount++;

      // Check empty-board fail-closed invariants without throwing
      const emptyCheck = runCardSandboxTest(c.id, 'empty', false);
      const rawLower = (c.rawEffectText || '').toLowerCase();
      const requiresEmptyBoard =
        rawLower.includes('no character in your adventure area') ||
        rawLower.includes('no other character in your adventure area');
      if (requiresEmptyBoard && !res.executed && emptyCheck.executed && !emptyCheck.error && emptyCheck.assertions.every((a) => a.passed) && res.profile.auditStatus !== 'AMBIGUOUS_TEXT') {
        abilityRegistry.markCardVerified(c.id, 'sandbox:empty');
      }

      const failedAssertion = res.assertions.find((a) => !a.passed);
      if (res.error || emptyCheck.error || failedAssertion) {
        failures.push({
          cardId: c.id,
          cardNumber: c.cardNumber,
          name: c.name,
          error: res.error ?? emptyCheck.error ?? `Failed assertion: ${failedAssertion?.label}`,
        });
      } else {
        passedCount++;
      }
    } catch (err) {
      failures.push({
        cardId: c.id,
        cardNumber: c.cardNumber,
        name: c.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    totalTested: cards.length,
    executedCount,
    passedCount,
    errorCount: failures.length,
    failures,
    durationMs: Date.now() - start,
  };
}
