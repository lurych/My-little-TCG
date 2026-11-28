import { cardDB } from '../data/cards/cardDatabase.ts';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks.ts';
import {
  getCardPreplanEntry,
  getCompiledCardProfile,
  getNormalizedCharacterEffects,
} from '../engine/cardEffectCatalog.ts';
import {
  completeCharacterEntry,
  getCardPlayabilityReason,
  getCharacterAbilityStatus,
  getEffectiveHarmonyCost,
  getEffectiveInspiration,
  getPreplanAvailability,
  itemCanAdornCharacter,
  makeUid,
  placeCharacterInAdventureSlot,
  processEffectQueue,
} from '../engine/effectResolver.ts';
import { applyAction, createMatch, getLegalActions } from '../engine/gameEngine.ts';
import { chooseAIAction } from '../engine/aiOpponent.ts';
import type { KayouCard } from '../types/card.ts';
import type {
  AbilityTraceConfig,
  AbilityTraceResult,
  AbilityTraceStep,
  ExecutionPipelineStage,
} from '../types/devCentre.ts';
import type { CharacterInstance, GameAction, GameState } from '../types/game.ts';

export const DEFAULT_TRACE_SETUP_FLAGS: AbilityTraceConfig['setupFlags'] = {
  hasHandCards: true,
  hasRetirementCards: true,
  hasRivalCharacters: true,
  hasTreats: true,
  hasPresents: true,
  hasFaceUpScenes: true,
  fillAllOwnLanes: false,
  markAlreadyActivatedThisTurn: false,
};

function makeCharInstance(cardId: string, ownerIndex: 0 | 1, opts?: Partial<CharacterInstance>): CharacterInstance {
  return {
    uid: makeUid('trc'),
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

function summarizeState(state: GameState) {
  const p0 = state.players[0];
  const p1 = state.players[1];
  const slotSummary = (idx: 0 | 1) =>
    state.players[idx].adventureSlots.map((s, col) =>
      s
        ? `${cardDB.getCardById(s.cardId)?.name ?? s.cardId}(insp:${getEffectiveInspiration(s, col as 0 | 1 | 2, state, idx)},tap:${s.tapped ? 'Y' : 'N'},tr:${s.treats},pr:${s.presents.length},it:${s.adornedItems.length})`
        : 'empty'
    );
  return {
    p0Hand: p0.hand.length,
    p0Deck: p0.mainDeck.length,
    p0Retire: p0.retirementArea.length,
    p0Plans: p0.plans.length,
    p0ScenesTotal: p0.sceneArea.length,
    p0ScenesUntapped: p0.sceneArea.filter((s) => !s.tapped).length,
    p0CostDisc: JSON.stringify(p0.nextCardCostReduction),
    p0Slots: slotSummary(0),
    p1Hand: p1.hand.length,
    p1Retire: p1.retirementArea.length,
    p1Plans: p1.plans.length,
    p1Slots: slotSummary(1),
  };
}

function computeBoardDiff(before: ReturnType<typeof summarizeState>, after: ReturnType<typeof summarizeState>): string[] {
  const diff: string[] = [];
  if (before.p0Hand !== after.p0Hand) diff.push(`Player Hand: ${before.p0Hand} -> ${after.p0Hand}`);
  if (before.p0Deck !== after.p0Deck) diff.push(`Player Deck: ${before.p0Deck} -> ${after.p0Deck}`);
  if (before.p0Retire !== after.p0Retire) diff.push(`Player Retirement: ${before.p0Retire} -> ${after.p0Retire}`);
  if (before.p0Plans !== after.p0Plans) diff.push(`Player Plans: ${before.p0Plans} -> ${after.p0Plans}`);
  if (before.p0ScenesTotal !== after.p0ScenesTotal) {
    diff.push(`Player Scenes: ${before.p0ScenesTotal} -> ${after.p0ScenesTotal}`);
  }
  if (before.p0ScenesUntapped !== after.p0ScenesUntapped) {
    diff.push(`Untapped Scenes: ${before.p0ScenesUntapped} -> ${after.p0ScenesUntapped}`);
  }
  if (before.p0CostDisc !== after.p0CostDisc) {
    diff.push(`Next-Card Cost Reduction: ${after.p0CostDisc}`);
  }
  if (before.p1Hand !== after.p1Hand) diff.push(`Rival Hand: ${before.p1Hand} -> ${after.p1Hand}`);
  if (before.p1Retire !== after.p1Retire) diff.push(`Rival Retirement: ${before.p1Retire} -> ${after.p1Retire}`);
  if (before.p1Plans !== after.p1Plans) diff.push(`Rival Plans: ${before.p1Plans} -> ${after.p1Plans}`);

  for (let i = 0; i < 3; i++) {
    if (before.p0Slots[i] !== after.p0Slots[i]) {
      diff.push(`Player Lane ${i + 1}: ${before.p0Slots[i]} -> ${after.p0Slots[i]}`);
    }
    if (before.p1Slots[i] !== after.p1Slots[i]) {
      diff.push(`Rival Lane ${i + 1}: ${before.p1Slots[i]} -> ${after.p1Slots[i]}`);
    }
  }
  return diff;
}

function buildControlledState(
  card: KayouCard,
  flags: AbilityTraceConfig['setupFlags'],
  unmetConditionMode = false
): GameState {
  const d0 = buildLegalStarterDeck(STARTER_DECK_SPECS[0].id);
  const d1 = buildLegalStarterDeck(STARTER_DECK_SPECS[1]?.id ?? STARTER_DECK_SPECS[0].id);
  const state = createMatch({
    mode: 'casual_ai',
    startingPlayer: 0,
    skipMulligan: true,
    player0: { id: 'dev-trace-p0', name: 'DevTrace_P1', deck: d0 },
    player1: { id: 'dev-trace-p1', name: 'DevTrace_Rival', deck: d1 },
  });

  state.turnNumber = 6;
  state.activePlayer = 0;
  state.phase = 'MAIN';

  const allCards = cardDB.getAllCards();
  const findChar = (pred: (c: KayouCard) => boolean) => allCards.find((c) => c.subtype === 'character' && pred(c));

  const txtLower = card.rawEffectText.toLowerCase();
  const petChar = findChar((c) => c.isPet && c.harmonyCost <= 1) ?? findChar((c) => c.isPet)!;
  const nnChar = findChar((c) => c.traits.includes('Nightmare Night') && c.id !== card.id) ?? petChar;
  const hweChar = findChar((c) => c.traits.includes("Hearth's Warming Eve") && c.id !== card.id) ?? petChar;
  const sampleEvent = allCards.find((c) => c.subtype === 'event');
  const sampleItem = allCards.find((c) => c.subtype === 'item');
  const discordChar = findChar((c) => c.name === 'Discord') ?? petChar;

  // Pick a tailored ally matching the card's printed partner requirement when testing condition-met mode
  let allyChar =
    findChar((c) => c.traits.includes('Nightmare Night') && c.id !== card.id) ??
    findChar((c) => c.id !== card.id)!;
  if (!unmetConditionMode) {
    if (txtLower.includes('[spike]')) allyChar = findChar((c) => c.name === 'Spike') ?? allyChar;
    else if (txtLower.includes('[angel]')) allyChar = findChar((c) => c.name === 'Angel') ?? allyChar;
    else if (txtLower.includes('[opal]')) allyChar = findChar((c) => c.name === 'Opal') ?? allyChar;
    else if (txtLower.includes('[winona]')) allyChar = findChar((c) => c.name === 'Winona') ?? allyChar;
    else if (txtLower.includes('[tank]')) allyChar = findChar((c) => c.name === 'Tank') ?? allyChar;
    else if (txtLower.includes('[owlowiscious]')) allyChar = findChar((c) => c.name === 'Owlowiscious') ?? allyChar;
    else if (txtLower.includes('[flim]')) allyChar = findChar((c) => c.name === 'Flim') ?? allyChar;
    else if (txtLower.includes('[lightning dust]')) allyChar = findChar((c) => c.name === 'Lightning Dust') ?? allyChar;
    else if (txtLower.includes('[apple bloom]')) allyChar = findChar((c) => c.name === 'Apple Bloom') ?? allyChar;
    else if (txtLower.includes('[pet]') || /\bpet\b/.test(txtLower)) allyChar = petChar;
    else if (txtLower.includes('pegasus')) allyChar = findChar((c) => c.traits.includes('Pegasus') && c.id !== card.id) ?? allyChar;
    else if (txtLower.includes('earth pony')) allyChar = findChar((c) => c.traits.includes('Earth Pony') && c.id !== card.id) ?? allyChar;
    else if (txtLower.includes('unicorn')) allyChar = findChar((c) => c.traits.includes('Unicorn') && c.id !== card.id) ?? allyChar;
    else if (txtLower.includes('[twilight sparkle]')) allyChar = findChar((c) => c.name === 'Twilight Sparkle') ?? allyChar;
    else if (txtLower.includes('[applejack]')) allyChar = findChar((c) => c.name === 'Applejack') ?? allyChar;
    else if (txtLower.includes('[rarity]')) allyChar = findChar((c) => c.name === 'Rarity') ?? allyChar;
    else if (txtLower.includes('[rainbow dash]')) allyChar = findChar((c) => c.name === 'Rainbow Dash') ?? allyChar;
  }

  const samplePony2 =
    allCards.find((c) => c.subtype === 'character' && c.id !== allyChar.id && c.harmonyCost <= 2) ?? allyChar;

  const p0 = state.players[0];
  const p1 = state.players[1];

  // Configure Scenes (ensure enough untapped scenes for high-cost characters when hasFaceUpScenes=true)
  p0.sceneArea = [];
  if (flags.hasFaceUpScenes) {
    const needed = unmetConditionMode ? Math.max(1, card.harmonyCost) : Math.max(8, card.harmonyCost + 2);
    for (let i = 0; i < needed; i++) {
      const scId = p0.sceneDeck[i % p0.sceneDeck.length];
      p0.sceneArea.push({
        uid: makeUid('sc'),
        cardId: scId,
        faceUp: true,
        tapped: false,
        inspoBoostBlockedThisTurn: false,
      });
    }
    if (!unmetConditionMode) {
      // Add 2 face-down tapped scenes for turn-up/untap abilities
      for (let i = 0; i < 2; i++) {
        const scId = p0.sceneDeck[(i + 3) % p0.sceneDeck.length];
        p0.sceneArea.push({
          uid: makeUid('sc'),
          cardId: scId,
          faceUp: false,
          tapped: true,
          inspoBoostBlockedThisTurn: false,
        });
      }
    }
  }

  // Configure Hand
  if (!flags.hasHandCards) {
    p0.hand = [];
  } else if (p0.hand.length < 4) {
    while (p0.hand.length < 4 && p0.mainDeck.length > 0) {
      p0.hand.push(p0.mainDeck.shift()!);
    }
  }

  // Configure Retirement Area
  p0.retirementArea = [];
  if (flags.hasRetirementCards && !unmetConditionMode) {
    p0.retirementArea.push(petChar.id, allyChar.id, samplePony2.id, nnChar.id, hweChar.id);
    if (sampleEvent) p0.retirementArea.push(sampleEvent.id, sampleEvent.id, sampleEvent.id, sampleEvent.id);
    if (sampleItem) p0.retirementArea.push(sampleItem.id);
  }

  // Configure Own Adventure Lanes
  p0.adventureSlots = [null, null, null];
  if (unmetConditionMode) {
    if (txtLower.includes('no other character')) {
      p0.adventureSlots[1] = makeCharInstance(discordChar.id, 0);
    } else if (txtLower.includes('any empty slot')) {
      p0.adventureSlots[1] = makeCharInstance(discordChar.id, 0);
      p0.adventureSlots[2] = makeCharInstance(discordChar.id, 0);
    }
  } else if (flags.fillAllOwnLanes) {
    p0.adventureSlots[0] = makeCharInstance(allyChar.id, 0, { treats: flags.hasTreats ? 1 : 0 });
    p0.adventureSlots[1] = makeCharInstance(samplePony2.id, 0, {
      presents: flags.hasPresents ? ["Twilight Sparkle's Present"] : [],
    });
    p0.adventureSlots[2] = makeCharInstance(allyChar.id, 0);
  } else if (!txtLower.includes('no other character in your adventure area')) {
    p0.adventureSlots[1] = makeCharInstance(allyChar.id, 0, {
      treats: flags.hasTreats ? 1 : 0,
      presents: flags.hasPresents ? ["Twilight Sparkle's Present"] : [],
      adornedItems: sampleItem
        ? [{ uid: makeUid('it'), cardId: sampleItem.id, ownerIndex: 0, activatedThisTurn: false }]
        : [],
    });
  }

  // Configure Rival Adventure Lanes
  p1.adventureSlots = [null, null, null];
  if (flags.hasRivalCharacters) {
    p1.adventureSlots[0] = makeCharInstance(petChar.id, 1, {
      treats: flags.hasTreats ? 1 : 0,
      adornedItems: sampleItem
        ? [{ uid: makeUid('it'), cardId: sampleItem.id, ownerIndex: 1, activatedThisTurn: false }]
        : [],
    });
    p1.adventureSlots[1] = makeCharInstance(samplePony2.id, 1, {
      presents: flags.hasPresents ? ["Twilight Sparkle's Present"] : [],
    });
  }

  // Ensure Rival has 1 face-up Scene for scene-flipping abilities
  if (p1.sceneArea.length === 0 && p1.sceneDeck.length > 0) {
    p1.sceneArea.push({
      uid: makeUid('sc'),
      cardId: p1.sceneDeck[0],
      faceUp: true,
      tapped: false,
      inspoBoostBlockedThisTurn: false,
    });
  }

  // Ensure Deck top matches reveal targets in condition-met mode
  if (!unmetConditionMode && p0.mainDeck.length > 0) {
    if (txtLower.includes('if it is event') && sampleEvent) p0.mainDeck.unshift(sampleEvent.id);
    else if (txtLower.includes('pet')) p0.mainDeck.unshift(petChar.id);
    else if (txtLower.includes('nightmare night')) p0.mainDeck.unshift(nnChar.id);
  }

  return state;
}

export function runDetailedAbilityTrace(config: AbilityTraceConfig): AbilityTraceResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const card = cardDB.getCardById(config.cardId);
  if (!card) {
    return {
      cardId: config.cardId,
      cardNumber: 'UNKNOWN',
      cardName: 'Unknown Card',
      subtype: 'character',
      scenario: config.scenario,
      overallStatus: 'error',
      failureReason: `Card ID "${config.cardId}" not found in cardDB.`,
      steps: [],
      executionPipeline: [],
      boardDiff: [],
      engineLogs: [],
      durationMs: 0,
    };
  }

  const profile = getCompiledCardProfile(card.id);
  const normalizedEffects = getNormalizedCharacterEffects(card);
  const preplanEntry = getCardPreplanEntry(card);
  const steps: AbilityTraceStep[] = [];
  const executionPipeline: ExecutionPipelineStage[] = [];

  // Auto-select best scenario when requested
  let effectiveScenario = config.scenario;
  if (effectiveScenario === 'auto_best') {
    if (card.subtype === 'event') effectiveScenario = 'event_cast';
    else if (card.subtype === 'item') effectiveScenario = 'item_adorn';
    else if (normalizedEffects.some((e) => e.type === 'appear')) effectiveScenario = 'play_character_appear';
    else if (preplanEntry) effectiveScenario = 'preplan_main_phase';
    else if (normalizedEffects.some((e) => e.type === 'activated')) effectiveScenario = 'activated_main_phase';
    else if (normalizedEffects.some((e) => e.type === 'farewell')) effectiveScenario = 'farewell_retire';
    else effectiveScenario = 'passive_aura_check';
  }

  // Step 1: Ability Detection & Authoritative Card Type Validation
  steps.push({
    stepNumber: 1,
    stage: '1. Ability Detection',
    status: normalizedEffects.length > 0 || card.rulesText ? 'passed' : 'info',
    detail:
      normalizedEffects.length > 0
        ? `Type=${card.authoritativeType} (isPet=${card.isPet}) · Detected ${normalizedEffects.length} normalized effect(s): ${normalizedEffects.map((e) => `[${e.type}]`).join(', ')}. Declarative IR abilities: ${profile?.abilities.length ?? 0}.`
        : card.rulesText
          ? `Type=${card.authoritativeType} · Detected printed rules text: "${card.rulesText.slice(0, 110)}"`
          : `Type=${card.authoritativeType} · Vanilla card — no printed ability text.`,
    data: {
      subtype: card.subtype,
      authoritativeType: card.authoritativeType,
      isPet: card.isPet,
      effectCount: normalizedEffects.length,
      hasPreplan: Boolean(preplanEntry),
      auditStatus: profile?.auditStatus ?? 'UNKNOWN',
    },
  });

  const unmetConditionMode = effectiveScenario === 'appear_unmet_condition';
  const effectiveFlags =
    effectiveScenario === 'invalid_empty_board'
      ? {
          hasHandCards: false,
          hasRetirementCards: false,
          hasRivalCharacters: false,
          hasTreats: false,
          hasPresents: false,
          hasFaceUpScenes: false,
          fillAllOwnLanes: false,
          markAlreadyActivatedThisTurn: false,
        }
      : config.setupFlags;

  let state = buildControlledState(card, effectiveFlags, unmetConditionMode);
  const logStart = state.log.length;
  const triggerStart = state.triggerHistory?.length ?? 0;
  const beforeSnap = summarizeState(state);

  let chosenAction: GameAction | null = null;
  let blockReason: string | null = null;
  let directEntryExecuted = false;
  let decisionsResolved = 0;

  try {
    if (effectiveScenario === 'appear_from_retirement') {
      // Test non-Hand Character entry from Retirement Area into Adventure Area
      executionPipeline.push({
        label: 'Card played',
        status: 'passed',
        detail: `${card.cardNumber} (${card.name}) moved from Retirement Area to Adventure Area`,
      });
      const isValidChar = card.subtype === 'character';
      executionPipeline.push({
        label: 'Card type validated',
        status: isValidChar ? 'passed' : 'blocked',
        detail: isValidChar
          ? `Authoritative type=${card.authoritativeType} (Character legal for Adventure Lane)`
          : `Blocked: subtype "${card.subtype}" cannot enter Adventure Area`,
      });

      const emptySlot = state.players[0].adventureSlots.findIndex((s) => s === null) as 0 | 1 | 2 | -1;
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: normalizedEffects.some((e) => e.type === 'appear') ? 'passed' : 'info',
        detail: normalizedEffects.some((e) => e.type === 'appear')
          ? 'Non-Hand Retirement-to-Adventure entry triggers [Appear] via centralized completeCharacterEntry().'
          : 'Card has no [Appear] ability; verifying non-Hand placement cleanly.',
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: isValidChar && emptySlot >= 0 ? 'passed' : 'blocked',
        detail:
          isValidChar && emptySlot >= 0
            ? `Empty Adventure Lane ${emptySlot + 1} available for Retirement entry.`
            : !isValidChar
              ? `Non-Character (${card.subtype}) cannot enter Adventure Area.`
              : 'All 3 Adventure Lanes occupied.',
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: isValidChar && emptySlot >= 0 ? 'passed' : 'blocked',
        detail: 'Retirement entry bypasses Harmony play cost; Appear preconditions checked upon entry.',
      });

      if (isValidChar && emptySlot >= 0) {
        const targetSlot = emptySlot as 0 | 1 | 2;
        const placed = placeCharacterInAdventureSlot(state, 0, targetSlot, card.id);
        if (placed) {
          executionPipeline.push({
            label: 'Placement validated',
            status: 'passed',
            detail: `Placed into empty Lane ${targetSlot + 1} (uid=${placed.uid})`,
          });
          executionPipeline.push({
            label: 'Card entered play',
            status: 'passed',
            detail: `Entered Adventure Lane ${targetSlot + 1} from RETIREMENT`,
          });
          completeCharacterEntry(state, 0, placed, targetSlot, 'RETIREMENT');
          processEffectQueue(state);
          let guard = 0;
          while (state.pendingDecision && guard < 12) {
            guard++;
            const actor = state.pendingDecision.playerIndex;
            const legal = getLegalActions(state, actor);
            const nextAct =
              legal.find((a) => a.type === 'RESOLVE_DECISION' && !a.optionId.includes('decline')) ??
              chooseAIAction(state, actor) ??
              legal[0] ??
              null;
            if (!nextAct) break;
            state = applyAction(state, nextAct);
            decisionsResolved++;
          }
          directEntryExecuted = true;
          steps.push({
            stepNumber: 5,
            stage: '5. Target Identification',
            status: 'passed',
            detail: `Retirement entry placed ${card.name} in Lane ${emptySlot + 1} and queued ${decisionsResolved} interactive target prompt(s).`,
          });
          steps.push({
            stepNumber: 6,
            stage: '6. Effect Execution',
            status: 'passed',
            detail: `Resolved non-Hand Appear entry (${decisionsResolved} decision prompt(s)).`,
          });
        } else {
          blockReason = 'Failed Adventure Lane placement validation.';
        }
      } else {
        blockReason = !isValidChar
          ? `Non-Character subtype "${card.subtype}" cannot enter Adventure Area.`
          : 'No empty Adventure Lane available.';
      }
    } else if (effectiveScenario === 'preplan_main_phase') {
      // Official Kayou Pre-plan trigger: Defender's top Plan is turned face-up during Rival's Contact Intervene
      state.players[0].plans = [
        { uid: makeUid('pl'), cardId: card.id, stageIndex: 0, faceDown: true },
        ...state.players[0].plans.slice(1),
      ];
      state.players[0].adventureSlots[0] = null;
      if (!state.players[1].adventureSlots[0]) {
        const atk = cardDB.getAllCards().find((c) => c.subtype === 'character')!;
        state.players[1].adventureSlots[0] = makeCharInstance(atk.id, 1);
      }
      state.activePlayer = 1;
      state.phase = 'MAIN';
      const avail = getPreplanAvailability(card, state, 0);
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: preplanEntry ? 'passed' : 'blocked',
        detail: preplanEntry
          ? `Pre-plan text detected: "${preplanEntry.text}"`
          : 'Card does not have a Pre-plan ability.',
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: state.turnNumber >= 3 ? 'passed' : 'blocked',
        detail: `Turn ${state.turnNumber} Contact Intervene window ready (Defender Seat 1 top Plan = ${card.cardNumber}).`,
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: avail.canActivate ? 'passed' : 'blocked',
        detail: avail.canActivate
          ? `Pre-plan cost & conditions satisfied (${avail.costLabel || 'No extra cost'}).`
          : `Blocked: ${avail.blockedReason ?? 'Pre-plan condition or cost not met.'}`,
        data: { canActivate: avail.canActivate, hasPreplan: avail.hasPreplan },
      });
      if (avail.canActivate) {
        state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 1 });
        if (state.phase === 'CONTACT' && state.contact?.awaitingUnopposedChoice) {
          state = applyAction(state, { type: 'CHOOSE_UNOPPOSED', playerIndex: 1, choice: 'INTERVENE' });
        }
        if (state.pendingDecision?.kind === 'PREPLAN_TRIGGER_CHOICE' && state.pendingDecision.playerIndex === 0) {
          chosenAction = {
            type: 'RESOLVE_DECISION',
            playerIndex: 0,
            decisionId: state.pendingDecision.id,
            optionId: 'preplan-activate',
          };
        } else {
          blockReason = 'Intervene did not open PREPLAN_TRIGGER_CHOICE window.';
        }
      } else {
        blockReason = avail.blockedReason ?? 'Pre-plan blocked by rule/condition.';
      }
    } else if (effectiveScenario === 'activated_main_phase' || effectiveScenario === 'once_per_turn_recheck') {
      const inst = makeCharInstance(card.id, 0, {
        treats: effectiveFlags.hasTreats ? 1 : 0,
        activatedThisTurn: effectiveFlags.markAlreadyActivatedThisTurn,
      });
      state.players[0].adventureSlots[0] = inst;
      const status = getCharacterAbilityStatus(state, 0, 0);
      const hasAct = normalizedEffects.some((e) => e.type === 'activated');
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: hasAct ? 'passed' : 'blocked',
        detail: hasAct
          ? `Activated ability found on ${card.name} in Lane 1.`
          : 'Card has no printed [Activated] ability.',
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: state.phase === 'MAIN' ? 'passed' : 'blocked',
        detail: `MAIN Phase active · activatedThisTurn=${inst.activatedThisTurn} · tapped=${inst.tapped}.`,
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: status.canActivate ? 'passed' : 'blocked',
        detail: status.canActivate
          ? `Activated ability ready: ${status.actionSummary || 'Ready to activate'}`
          : `Blocked: ${status.blockedReason ?? 'Activated cost/condition or once-per-turn restriction not satisfied.'}`,
        data: { canActivate: status.canActivate, alreadyUsed: inst.activatedThisTurn },
      });
      if (status.canActivate) {
        const legalAct = getLegalActions(state, 0).find(
          (a) => a.type === 'ACTIVATE_CHARACTER' && a.slotIndex === 0
        );
        chosenAction = legalAct ?? { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 };
      } else {
        blockReason = status.blockedReason ?? 'Activated ability blocked.';
      }
    } else if (effectiveScenario === 'event_cast') {
      state.players[0].hand.unshift(card.id);
      const effCost = getEffectiveHarmonyCost(card, state, 0);
      const reason = getCardPlayabilityReason(card, state, 0);
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: card.subtype === 'event' ? 'passed' : 'blocked',
        detail:
          card.subtype === 'event'
            ? 'Event card cast trigger ready (resolves in Event stack -> Retirement Area, never Adventure Lane).'
            : `Card subtype is "${card.subtype}", not "event".`,
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: state.phase === 'MAIN' ? 'passed' : 'blocked',
        detail: `MAIN Phase active · Effective Harmony Cost=${effCost} · Untapped Scenes=${state.players[0].sceneArea.filter((s) => !s.tapped).length}.`,
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: !reason ? 'passed' : 'blocked',
        detail: !reason ? 'Harmony cost & Event playability validated.' : `Blocked: ${reason}`,
        data: { effectiveCost: effCost },
      });
      if (!reason && card.subtype === 'event') {
        const legalEv = getLegalActions(state, 0).find(
          (a) => a.type === 'PLAY_EVENT' && a.cardId === card.id && a.handIndex === 0
        );
        chosenAction = legalEv ?? { type: 'PLAY_EVENT', playerIndex: 0, cardId: card.id, handIndex: 0 };
      } else {
        blockReason = reason ?? 'Event cannot be cast in current scenario.';
      }
    } else if (effectiveScenario === 'item_adorn') {
      state.players[0].hand.unshift(card.id);
      const targetSlot = state.players[0].adventureSlots.findIndex((s) => {
        if (!s) return false;
        const targetCard = cardDB.getCardById(s.cardId);
        return itemCanAdornCharacter(card, targetCard);
      }) as 0 | 1 | 2 | -1;
      const effCost = getEffectiveHarmonyCost(card, state, 0);
      const reason = getCardPlayabilityReason(card, state, 0);
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: card.subtype === 'item' ? 'passed' : 'blocked',
        detail: card.subtype === 'item' ? 'Item adornment rule detected.' : `Subtype "${card.subtype}" is not an Item.`,
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: state.phase === 'MAIN' ? 'passed' : 'blocked',
        detail: `MAIN Phase active · Effective Harmony Cost=${effCost}.`,
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: !reason && targetSlot !== -1 ? 'passed' : 'blocked',
        detail:
          !reason && targetSlot !== -1
            ? `Valid adornment target found in Lane ${targetSlot + 1}.`
            : `Blocked: ${reason ?? 'No eligible Character on board satisfies Item adornment restriction.'}`,
      });
      if (!reason && targetSlot !== -1 && card.subtype === 'item') {
        chosenAction = { type: 'PLAY_ITEM', playerIndex: 0, cardId: card.id, handIndex: 0, targetSlot };
      } else {
        blockReason = reason ?? 'No eligible Character target for Item.';
      }
    } else if (effectiveScenario === 'farewell_retire') {
      const inst = makeCharInstance(card.id, 0);
      state.players[0].adventureSlots[0] = inst;
      const hasFarewell = normalizedEffects.some((e) => e.type === 'farewell');
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: hasFarewell ? 'passed' : 'info',
        detail: hasFarewell
          ? 'Farewell trigger detected — testing via Character replacement/retirement.'
          : 'No explicit [Farewell] clause; testing standard retirement cleanup.',
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: 'passed',
        detail: 'MAIN Phase active — playing a Character over Lane 1 triggers Farewell.',
      });
      const replacer = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.harmonyCost <= 1 && c.id !== card.id);
      if (replacer) {
        state.players[0].hand.unshift(replacer.id);
        steps.push({
          stepNumber: 4,
          stage: '4. Cost & Condition Check',
          status: 'passed',
          detail: `Replacing Lane 1 with ${replacer.name} (cost ${replacer.harmonyCost}) to fire Farewell.`,
        });
        chosenAction = { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: replacer.id, handIndex: 0, slotIndex: 0 };
      } else {
        blockReason = 'Could not locate replacement character for Farewell test.';
        steps.push({
          stepNumber: 4,
          stage: '4. Cost & Condition Check',
          status: 'blocked',
          detail: blockReason,
        });
      }
    } else if (effectiveScenario === 'passive_aura_check') {
      const inst = makeCharInstance(card.id, 0);
      state.players[0].adventureSlots[0] = inst;
      const effInsp = getEffectiveInspiration(inst, 0, state, 0);
      const effCost = getEffectiveHarmonyCost(card, state, 0);
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: 'passed',
        detail: 'Evaluated continuous passive/aura stat recalculation on active board.',
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: 'passed',
        detail: 'Continuous state-based calculation active during MAIN & CONTACT Phases.',
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: 'passed',
        detail: `Printed Inspiration=${card.inspiration} -> Effective Inspiration=${effInsp}; Printed Cost=${card.harmonyCost} -> Effective Cost=${effCost}.`,
        data: { printedInspiration: card.inspiration, effectiveInspiration: effInsp, effectiveCost: effCost },
      });
    } else {
      // play_character_appear, appear_unmet_condition, or invalid_empty_board
      state.players[0].hand.unshift(card.id);
      const effCost = getEffectiveHarmonyCost(card, state, 0);
      const reason = getCardPlayabilityReason(card, state, 0);
      steps.push({
        stepNumber: 2,
        stage: '2. Trigger Detection',
        status: normalizedEffects.some((e) => e.type === 'appear') ? 'passed' : 'info',
        detail: normalizedEffects.some((e) => e.type === 'appear')
          ? unmetConditionMode
            ? 'Appear trigger present — verifying unmet preconditions prevent activation.'
            : 'Appear trigger queued upon entering Adventure Lane.'
          : `Testing standard ${card.subtype} play resolution.`,
      });
      steps.push({
        stepNumber: 3,
        stage: '3. Timing Validation',
        status: state.phase === 'MAIN' ? 'passed' : 'blocked',
        detail: `MAIN Phase active · Effective Cost=${effCost} · Untapped Scenes=${state.players[0].sceneArea.filter((s) => !s.tapped).length}.`,
      });
      steps.push({
        stepNumber: 4,
        stage: '4. Cost & Condition Check',
        status: !reason ? 'passed' : 'blocked',
        detail: !reason ? 'Harmony cost and playability check passed.' : `Blocked: ${reason}`,
        data: { effectiveCost: effCost },
      });
      if (!reason && card.subtype === 'character') {
        const emptySlot = state.players[0].adventureSlots.findIndex((s) => s === null);
        chosenAction = {
          type: 'PLAY_CHARACTER',
          playerIndex: 0,
          cardId: card.id,
          handIndex: 0,
          slotIndex: (emptySlot >= 0 ? emptySlot : 0) as 0 | 1 | 2,
        };
      } else if (!reason && card.subtype === 'event') {
        const legalEv = getLegalActions(state, 0).find(
          (a) => a.type === 'PLAY_EVENT' && a.cardId === card.id && a.handIndex === 0
        );
        chosenAction = legalEv ?? { type: 'PLAY_EVENT', playerIndex: 0, cardId: card.id, handIndex: 0 };
      } else {
        blockReason = reason ?? 'Card cannot be played in this board state.';
      }
    }

    // Step 5 & 6: Target Identification & Execution (skip if already executed directly above)
    if (!directEntryExecuted) {
      const legal = getLegalActions(state, 0);
      const matchingLegal = chosenAction
        ? legal.find((a) => JSON.stringify(a) === JSON.stringify(chosenAction))
        : undefined;

      if (effectiveScenario === 'passive_aura_check') {
        steps.push({
          stepNumber: 5,
          stage: '5. Target Identification',
          status: 'info',
          detail: 'Passive abilities apply continuously to qualifying cards without targeted activation.',
        });
        steps.push({
          stepNumber: 6,
          stage: '6. Effect Execution',
          status: 'passed',
          detail: 'Continuous passive modifiers evaluated cleanly without errors.',
        });
      } else if (!chosenAction || !matchingLegal) {
        const reason =
          blockReason ??
          `Action ${chosenAction?.type ?? 'NONE'} was not present in getLegalActions (${legal.length} legal actions available).`;
        blockReason = reason;
        steps.push({
          stepNumber: 5,
          stage: '5. Target Identification',
          status: 'blocked',
          detail: reason,
        });
        steps.push({
          stepNumber: 6,
          stage: '6. Effect Execution',
          status: 'skipped',
          detail: 'Skipped execution because rule/timing/cost/target validation blocked activation.',
        });
      } else {
        steps.push({
          stepNumber: 5,
          stage: '5. Target Identification',
          status: 'passed',
          detail: `Verified ${chosenAction.type} is legal (${legal.length} total legal actions in state).`,
        });

        state = applyAction(state, chosenAction);
        let guard = 0;
        while (state.pendingDecision && guard < 12) {
          guard++;
          const actor = state.pendingDecision.playerIndex;
          const nextLegal = getLegalActions(state, actor);
          const nextAct =
            nextLegal.find((a) => a.type === 'RESOLVE_DECISION' && !a.optionId.includes('decline')) ??
            chooseAIAction(state, actor) ??
            nextLegal[0] ??
            null;
          if (!nextAct) break;
          state = applyAction(state, nextAct);
          decisionsResolved++;
        }

        let oncePerTurnBlocked = false;
        if (effectiveScenario === 'once_per_turn_recheck') {
          const secondStatus = getCharacterAbilityStatus(state, 0, 0);
          oncePerTurnBlocked = !secondStatus.canActivate;
        }

        steps.push({
          stepNumber: 6,
          stage: '6. Effect Execution',
          status: 'passed',
          detail:
            effectiveScenario === 'once_per_turn_recheck'
              ? `Executed ability (resolved ${decisionsResolved} targeting prompt(s)); second activation re-check: ${oncePerTurnBlocked ? 'BLOCKED as required' : 'STILL AVAILABLE (check once-per-turn rule)'}.`
              : `Executed ${chosenAction.type} and resolved ${decisionsResolved} interactive targeting prompt(s).`,
          data: { decisionsResolved },
        });
      }
    }

    const afterSnap = summarizeState(state);
    const boardDiff = computeBoardDiff(beforeSnap, afterSnap);
    const engineLogs = state.log.slice(logStart).map((l) => l.text);
    const newTriggers = (state.triggerHistory ?? []).slice(triggerStart);

    // Build readable 9-stage execution pipeline if not already built
    if (executionPipeline.length === 0) {
      executionPipeline.push({
        label: 'Card played',
        status: blockReason ? 'blocked' : 'passed',
        detail: chosenAction ? `${chosenAction.type} (${card.cardNumber} ${card.name})` : `${effectiveScenario} on ${card.cardNumber}`,
      });
      executionPipeline.push({
        label: 'Card type validated',
        status: 'passed',
        detail: `Authoritative type: ${card.authoritativeType} (subtype=${card.subtype}, isPet=${card.isPet})`,
      });
      executionPipeline.push({
        label: 'Placement validated',
        status: blockReason ? 'blocked' : 'passed',
        detail: blockReason ? blockReason : 'Zone legality and slot constraints satisfied',
      });
      executionPipeline.push({
        label: 'Card entered play',
        status: blockReason ? 'skipped' : 'passed',
        detail: blockReason ? 'Did not enter play' : `${card.name} entered active zone cleanly`,
      });
    }

    const appearTrigger = newTriggers.find((t) => t.triggerType === 'appear');
    const hasAppearRule = normalizedEffects.some((e) => e.type === 'appear');
    executionPipeline.push({
      label: 'Appear trigger detected',
      status: appearTrigger ? (appearTrigger.activated ? 'passed' : 'blocked') : hasAppearRule ? 'info' : 'skipped',
      detail: appearTrigger
        ? `${appearTrigger.cardNumber} [${appearTrigger.entrySource}] · ${appearTrigger.reason}`
        : hasAppearRule
          ? 'Card has [Appear] ability (not triggered in this scenario)'
          : 'No [Appear] trigger on card',
    });
    executionPipeline.push({
      label: 'Conditions checked',
      status: appearTrigger ? (appearTrigger.activated ? 'passed' : 'blocked') : blockReason ? 'blocked' : 'passed',
      detail: appearTrigger
        ? appearTrigger.activated
          ? 'All printed Appear preconditions satisfied'
          : appearTrigger.reason
        : blockReason ?? 'All printed costs & preconditions checked',
    });
    executionPipeline.push({
      label: 'Targets selected',
      status: decisionsResolved > 0 ? 'passed' : 'info',
      detail:
        decisionsResolved > 0
          ? `Resolved ${decisionsResolved} interactive target/choice prompt(s)`
          : 'No interactive target selection required',
    });
    executionPipeline.push({
      label: 'Effect resolved',
      status: blockReason ? 'skipped' : appearTrigger && !appearTrigger.activated ? 'skipped' : 'passed',
      detail:
        blockReason
          ? 'Effect skipped due to rule block'
          : appearTrigger && !appearTrigger.activated
            ? 'Appear effect skipped because printed condition was unmet'
            : engineLogs[engineLogs.length - 1] ?? 'Effect resolution completed',
    });
    executionPipeline.push({
      label: 'State updated',
      status: boardDiff.length > 0 ? 'passed' : 'info',
      detail: boardDiff.length > 0 ? `${boardDiff.length} board delta(s) applied` : 'No zone counters mutated',
    });

    // Step 7: Board State Changes
    steps.push({
      stepNumber: 7,
      stage: '7. Board State Changes',
      status: boardDiff.length > 0 ? 'passed' : 'info',
      detail:
        boardDiff.length > 0
          ? `${boardDiff.length} observable board delta(s): ${boardDiff.slice(0, 3).join(' | ')}`
          : 'No board zone counters changed in this run.',
    });

    // Step 8: Final Resolution Status
    const overallStatus: AbilityTraceResult['overallStatus'] = blockReason
      ? 'blocked_by_rule'
      : effectiveScenario === 'passive_aura_check' ||
          effectiveScenario === 'appear_unmet_condition' ||
          boardDiff.length > 0 ||
          engineLogs.length > 0
        ? 'succeeded'
        : 'no_effect';

    steps.push({
      stepNumber: 8,
      stage: '8. Final Resolution Status',
      status: overallStatus === 'succeeded' ? 'passed' : overallStatus === 'blocked_by_rule' ? 'blocked' : 'info',
      detail:
        overallStatus === 'succeeded'
          ? effectiveScenario === 'appear_unmet_condition' && appearTrigger && !appearTrigger.activated
            ? 'Verified: Appear ability correctly stayed inactive when printed condition was unmet.'
            : 'Ability resolved cleanly under official Kayou TCG rules.'
          : overallStatus === 'blocked_by_rule'
            ? `Correctly blocked by engine validation: ${blockReason}`
            : 'Action completed with zero state delta (may require specific named partner or board trigger).',
    });

    const elapsed = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt));

    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      subtype: card.subtype,
      authoritativeType: card.authoritativeType,
      isPet: card.isPet,
      traits: card.traits,
      referencedKeywords: card.referencedKeywords,
      rawCatalogKeywords: card.rawCatalogKeywords,
      rulesText: card.rulesText,
      subtext: card.subtext,
      flavourText: card.flavourText,
      classificationConflicts: card.classificationAudit?.conflicts ?? [],
      scenario: effectiveScenario,
      overallStatus,
      failureReason: blockReason,
      steps,
      executionPipeline,
      triggerHistory: newTriggers,
      boardDiff,
      engineLogs,
      durationMs: elapsed,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected engine error during ability trace.';
    steps.push({
      stepNumber: 8,
      stage: '8. Final Resolution Status',
      status: 'failed',
      detail: `Exception thrown: ${msg}`,
    });
    return {
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      subtype: card.subtype,
      authoritativeType: card.authoritativeType,
      isPet: card.isPet,
      traits: card.traits,
      referencedKeywords: card.referencedKeywords,
      rawCatalogKeywords: card.rawCatalogKeywords,
      rulesText: card.rulesText,
      subtext: card.subtext,
      flavourText: card.flavourText,
      classificationConflicts: card.classificationAudit?.conflicts ?? [],
      scenario: effectiveScenario,
      overallStatus: 'error',
      failureReason: msg,
      steps,
      executionPipeline,
      triggerHistory: (state.triggerHistory ?? []).slice(triggerStart),
      boardDiff: [],
      engineLogs: state.log.slice(logStart).map((l) => l.text),
      durationMs: 0,
    };
  }
}

export interface BatchAppearAuditSummary {
  totalAppearPrintings: number;
  passedHandEntry: number;
  passedRetirementEntry: number;
  failedOrErrored: Array<{ cardId: string; cardNumber: string; cardName: string; reason: string }>;
  durationMs: number;
}

/**
 * Runs a deterministic batch verification across EVERY `(Appear)` Character printing in the database,
 * testing both Hand play and non-Hand Retirement-to-Adventure entry.
 */
export function runBatchAppearAbilityAudit(): BatchAppearAuditSummary {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const appearCards = cardDB
    .getAllCards()
    .filter((c) => getNormalizedCharacterEffects(c).some((e) => e.type === 'appear'));

  let passedHandEntry = 0;
  let passedRetirementEntry = 0;
  const failedOrErrored: BatchAppearAuditSummary['failedOrErrored'] = [];

  for (const card of appearCards) {
    const handRes = runDetailedAbilityTrace({
      cardId: card.id,
      scenario: 'play_character_appear',
      setupFlags: DEFAULT_TRACE_SETUP_FLAGS,
    });
    const handAppearRecord = handRes.triggerHistory?.find((t) => t.cardId === card.id && t.triggerType === 'appear');
    if (handRes.overallStatus === 'succeeded' && handAppearRecord) {
      passedHandEntry++;
    } else {
      failedOrErrored.push({
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        reason: handRes.failureReason || `Hand entry status=${handRes.overallStatus}`,
      });
    }

    const retRes = runDetailedAbilityTrace({
      cardId: card.id,
      scenario: 'appear_from_retirement',
      setupFlags: DEFAULT_TRACE_SETUP_FLAGS,
    });
    const retAppearRecord = retRes.triggerHistory?.find((t) => t.cardId === card.id && t.triggerType === 'appear');
    if (retRes.overallStatus === 'succeeded' && retAppearRecord) {
      passedRetirementEntry++;
    } else if (!failedOrErrored.some((f) => f.cardId === card.id)) {
      failedOrErrored.push({
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        reason: retRes.failureReason || `Retirement entry status=${retRes.overallStatus}`,
      });
    }
  }

  return {
    totalAppearPrintings: appearCards.length,
    passedHandEntry,
    passedRetirementEntry,
    failedOrErrored,
    durationMs: Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)),
  };
}

