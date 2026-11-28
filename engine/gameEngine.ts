import { cardDB } from '../data/cards/cardDatabase.ts';
import type { DeckList } from '../types/card.ts';
import type {
  AIDifficulty,
  AIPersonality,
  CharacterInstance,
  DiceRollResult,
  GameAction,
  GameState,
  PlayerBattleState,
} from '../types/game.ts';
import {
  activateAdornedItem,
  adornCharacterWithItem,
  appendLog,
  canPlayEventCard,
  canUseSceneInspoBoost,
  cardMatchesKeyword,
  checkConditionText,
  completeCharacterEntry,
  drawCards,
  emitGameEvent,
  enqueueEffectStep,
  enqueueTextInstructions,
  executePreplanResolution,
  getCharacterAbilityStatus,
  getEffectiveHarmonyCost,
  getEffectiveInspiration,
  getEventTargetSpec,
  getLegalItemActivations,
  getPreplanAvailability,
  itemCanAdornCharacter,
  makeUid,
  placeCharacterInAdventureSlot,
  processEffectQueue,
  resolvePendingDecision,
  resolvePresentUnwrap,
  retireCharacterAtSlot,
  secureRandomInt,
} from './effectResolver.ts';
import {
  getContactSlotForPlayer,
  getLaneLabel,
  getOpposingLaneIndex,
  isValidLaneIndex,
  LANE_DISPLAY_ORDER,
} from './laneSystem.ts';
import type { PendingDecisionOption } from '../types/game.ts';
import { getNormalizedCharacterEffects } from './cardEffectCatalog.ts';
import { validateDeck } from './deckValidation.ts';

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface PredeterminedSetup {
  hand: string[];
  plans: string[];
  mainDeck: string[];
  sceneDeck: string[];
}

export interface CreateMatchOptions {
  matchId?: string;
  mode: GameState['mode'];
  player0: {
    id: string;
    name: string;
    deck: DeckList;
    sleeveId?: string;
    playmatId?: string;
    isAI?: boolean;
    aiDifficulty?: AIDifficulty;
    aiPersonality?: AIPersonality;
    predetermined?: Partial<PredeterminedSetup>;
  };
  player1: {
    id: string;
    name: string;
    deck: DeckList;
    sleeveId?: string;
    playmatId?: string;
    isAI?: boolean;
    aiDifficulty?: AIDifficulty;
    aiPersonality?: AIPersonality;
    predetermined?: Partial<PredeterminedSetup>;
  };
  startingPlayer?: 0 | 1;
  skipLegalityCheck?: boolean;
  skipMulligan?: boolean;
}

function initPlayerState(
  p: CreateMatchOptions['player0'],
  skipLegalityCheck?: boolean,
  skipMulligan?: boolean
): PlayerBattleState {
  if (!skipLegalityCheck) {
    const issues = validateDeck(p.deck);
    if (issues.length > 0) {
      throw new Error(`Illegal deck "${p.deck.name}": ${issues[0].message}`);
    }
  }

  let hand: string[];
  let planCards: string[] = [];
  let mainDeck: string[];
  let sceneDeck: string[];

  if (p.predetermined?.hand && p.predetermined?.mainDeck) {
    hand = [...p.predetermined.hand];
    mainDeck = [...p.predetermined.mainDeck];
    sceneDeck = p.predetermined.sceneDeck ? [...p.predetermined.sceneDeck] : [...p.deck.sceneDeckIds];
    if (skipMulligan && p.predetermined.plans) {
      planCards = [...p.predetermined.plans];
    }
  } else {
    mainDeck = shuffle(p.deck.mainDeckIds);
    sceneDeck = shuffle(p.deck.sceneDeckIds);
    hand = mainDeck.splice(0, 5);
  }

  // Order story deck I -> II -> III -> IV
  const stageOrder = ['I', 'II', 'III', 'IV'];
  const orderedStory = [...p.deck.storyDeckIds].sort((a, b) => {
    const ca = cardDB.getCardById(a);
    const cb = cardDB.getCardById(b);
    return stageOrder.indexOf(ca?.storyStage ?? 'I') - stageOrder.indexOf(cb?.storyStage ?? 'I');
  });

  return {
    playerId: p.id,
    name: p.name,
    isAI: Boolean(p.isAI),
    aiDifficulty: p.aiDifficulty,
    aiPersonality: p.aiPersonality,
    sleeveId: p.sleeveId ?? p.deck.sleeveId,
    playmatId: p.playmatId,
    mainCharacterId: p.deck.mainCharacterId,
    storyDeckIds: orderedStory,
    storyStage: 0,
    plans: planCards.map((cid, idx) => ({
      uid: makeUid('plan'),
      cardId: cid,
      stageIndex: idx as 0 | 1 | 2 | 3,
      faceDown: true,
    })),
    hand,
    mainDeck,
    sceneDeck,
    adventureSlots: [null, null, null],
    sceneArea: [],
    retirementArea: [],
    nextCardCostReduction: {},
    drawOnContactRetireThisTurn: false,
    drawOnRivalContactRetireThisTurn: false,
    preventContactRetireThisTurn: false,
    preventAllContactRetireThisTurn: false,
    returnRemovedPlanToHandInsteadOfPreplan: false,
    sceneTurnedUpThisTurn: false,
    turnTemporaryBuffs: [],
  };
}

function rollFirstPlayerDice(): DiceRollResult {
  const p0Rolls: number[] = [];
  const p1Rolls: number[] = [];
  let winner: 0 | 1 = 0;

  for (let attempt = 0; attempt < 12; attempt++) {
    const r0 = secureRandomInt(6) + 1;
    const r1 = secureRandomInt(6) + 1;
    p0Rolls.push(r0);
    p1Rolls.push(r1);
    if (r0 !== r1) {
      winner = r0 > r1 ? 0 : 1;
      return { p0Rolls, p1Rolls, winner };
    }
  }

  const tieBreak: 0 | 1 = secureRandomInt(2) as 0 | 1;
  p0Rolls.push(tieBreak === 0 ? 6 : 1);
  p1Rolls.push(tieBreak === 1 ? 6 : 1);
  return { p0Rolls, p1Rolls, winner: tieBreak };
}

function finalizeSetupAfterMulligan(state: GameState): void {
  const starter = state.startingPlayer;
  const second: 0 | 1 = starter === 0 ? 1 : 0;

  // Step 6 (103.4.2): After both players finish Mulligan, place top 4 Main Deck cards face-down as Plans (Stages I-IV)
  for (const pIdx of [starter, second] as const) {
    const player = state.players[pIdx];
    if (player.plans.length === 0) {
      const dealtPlans = player.mainDeck.splice(0, 4);
      player.plans = dealtPlans.map((cid, idx) => ({
        uid: makeUid('plan'),
        cardId: cid,
        stageIndex: idx as 0 | 1 | 2 | 3,
        faceDown: true,
      }));
    }
  }

  // Step 7 (103.4.3): First player puts top Scene Deck card face-down; Second player puts top Scene Deck card face-up
  for (const pIdx of [starter, second] as const) {
    const player = state.players[pIdx];
    if (player.sceneArea.length === 0 && player.sceneDeck.length > 0) {
      const sceneId = player.sceneDeck.shift()!;
      const sceneCard = cardDB.getCardById(sceneId);
      const isStarter = pIdx === starter;
      player.sceneArea.push({
        uid: makeUid('scene'),
        cardId: sceneId,
        tapped: false,
        faceUp: !isStarter,
        inspoBoostBlockedThisTurn: false,
      });
      appendLog(
        state,
        pIdx,
        `Setup Step 7: ${player.name} placed starting Scene (${isStarter ? 'face-down' : `"${sceneCard?.name ?? 'Scene'}" face-up`}).`,
        'phase'
      );
    }
  }
}

export function createMatch(options: CreateMatchOptions): GameState {
  const diceRoll = options.startingPlayer === undefined ? rollFirstPlayerDice() : undefined;
  const startingPlayer: 0 | 1 = options.startingPlayer ?? diceRoll?.winner ?? 0;
  const skipMulligan = Boolean(options.skipMulligan);
  const p0 = initPlayerState(options.player0, options.skipLegalityCheck, skipMulligan);
  const p1 = initPlayerState(options.player1, options.skipLegalityCheck, skipMulligan);

  const state: GameState = {
    matchId: options.matchId ?? makeUid('match'),
    mode: options.mode,
    turnNumber: 1,
    activePlayer: startingPlayer,
    startingPlayer,
    diceRoll,
    phase: skipMulligan ? 'START' : 'MULLIGAN',
    mulliganState: [
      { completed: skipMulligan, usedMulligan: false },
      { completed: skipMulligan, usedMulligan: false },
    ],
    players: [p0, p1],
    contact: null,
    pendingDecision: null,
    pendingEffects: [],
    winnerIndex: null,
    winReason: null,
    log: [],
    actionCount: 0,
  };

  if (diceRoll) {
    const lastIdx = diceRoll.p0Rolls.length - 1;
    appendLog(
      state,
      startingPlayer,
      `Dice Roll-Off: ${p0.name} rolled ${diceRoll.p0Rolls[lastIdx]} vs ${p1.name} rolled ${diceRoll.p1Rolls[lastIdx]} — ${state.players[startingPlayer].name} goes first!`,
      'phase'
    );
  } else {
    appendLog(
      state,
      startingPlayer,
      `Match setup complete (${state.players[startingPlayer].name} will go first).`,
      'phase'
    );
  }

  if (skipMulligan) {
    finalizeSetupAfterMulligan(state);
    executeStartPhase(state);
  } else {
    appendLog(
      state,
      startingPlayer,
      `Opening Hand Mulligan: ${state.players[startingPlayer].name} (First Player) decides first.`,
      'phase'
    );
  }
  return state;
}

function buildUpkeepPresentOptions(state: GameState, playerIndex: 0 | 1): PendingDecisionOption[] {
  const player = state.players[playerIndex];
  const opts: PendingDecisionOption[] = [];
  ([0, 1, 2] as const).forEach((slotIndex) => {
    const ch = player.adventureSlots[slotIndex];
    if (!ch || ch.presents.length === 0) return;
    const chCard = cardDB.getCardById(ch.cardId);
    ch.presents.forEach((pres, pIdx) => {
      opts.push({
        id: `unwrap-${slotIndex}-${pIdx}`,
        label: `Unwrap ${pres}`,
        description: `On ${chCard?.name ?? 'Character'} · Lane ${slotIndex + 1}`,
        cardId: ch.cardId,
        slotIndex,
        ownerIndex: playerIndex,
      });
    });
  });
  return opts;
}

export function startOrAdvanceUpkeep(state: GameState): void {
  if (state.winnerIndex !== null) {
    state.phase = 'GAME_OVER';
    return;
  }
  if (state.pendingDecision) return;

  const active = state.activePlayer;
  const rival: 0 | 1 = active === 0 ? 1 : 0;

  if (!state.upkeepState) {
    const anyPresents = state.players.some((p) => p.adventureSlots.some((s) => s && s.presents.length > 0));
    if (!anyPresents) {
      state.phase = 'MAIN';
      return;
    }
    state.upkeepState = { step: 'ACTIVE_CHOOSE', activePicks: [], rivalPicks: [] };
  }

  while (state.upkeepState && !state.pendingDecision && state.winnerIndex === null) {
    if (state.upkeepState.step === 'ACTIVE_CHOOSE') {
      const opts = buildUpkeepPresentOptions(state, active);
      if (opts.length === 0) {
        state.upkeepState.step = 'RIVAL_CHOOSE';
        continue;
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: active,
        kind: 'UNWRAP_PRESENT_START',
        sourceCardName: 'Upkeep Step — Presents',
        prompt: 'Upkeep Step: Choose a Present to unwrap, or finish.',
        options: [...opts, { id: 'upkeep-done', label: 'Finish Unwrapping Presents', description: 'Proceed to Rival / Main Phase' }],
      };
      return;
    }

    if (state.upkeepState.step === 'RIVAL_CHOOSE') {
      const opts = buildUpkeepPresentOptions(state, rival);
      if (opts.length === 0) {
        state.upkeepState.step = 'RESOLVE';
        continue;
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: rival,
        kind: 'UNWRAP_PRESENT_START',
        sourceCardName: 'Upkeep Step — Presents',
        prompt: 'Upkeep Step (Rival): Choose a Present to unwrap, or finish.',
        options: [...opts, { id: 'upkeep-done', label: 'Finish Unwrapping Presents', description: 'Resolve queued Presents' }],
      };
      return;
    }

    // Rule 402.4.0: Resolve Rival's chosen Upkeep effects first, then Active Player's
    if (state.upkeepState.rivalPicks.length > 0) {
      const pick = state.upkeepState.rivalPicks.shift()!;
      const liveIdx = state.players[rival].adventureSlots.findIndex((s) => s?.uid === pick.charUid);
      const slot = (liveIdx >= 0 ? liveIdx : pick.slotIndex) as 0 | 1 | 2;
      resolvePresentUnwrap(state, rival, slot, pick.presentName);
      processEffectQueue(state);
      continue;
    }
    if (state.upkeepState.activePicks.length > 0) {
      const pick = state.upkeepState.activePicks.shift()!;
      const liveIdx = state.players[active].adventureSlots.findIndex((s) => s?.uid === pick.charUid);
      const slot = (liveIdx >= 0 ? liveIdx : pick.slotIndex) as 0 | 1 | 2;
      resolvePresentUnwrap(state, active, slot, pick.presentName);
      processEffectQueue(state);
      continue;
    }

    state.upkeepState = undefined;
    state.phase = 'MAIN';
    return;
  }

  if (state.winnerIndex !== null) {
    state.phase = 'GAME_OVER';
  }
}

export function executeStartPhase(state: GameState): void {
  const idx = state.activePlayer;
  const player = state.players[idx];

  // 1. Untap step (402.1.0)
  for (const s of player.adventureSlots) {
    if (s) {
      s.tapped = false;
      s.movedThisTurn = false;
      s.activatedThisTurn = false;
      for (const it of s.adornedItems) {
        it.activatedThisTurn = false;
      }
    }
  }
  for (const sc of player.sceneArea) {
    sc.tapped = false;
    sc.inspoBoostBlockedThisTurn = false;
  }

  // 2. Draw step (402.2.0: Skipped only on Global Turn 1; empty Main Deck loses immediately)
  if (state.turnNumber > 1) {
    drawCards(state, idx, 1);
    if (state.winnerIndex !== null) {
      state.phase = 'GAME_OVER';
      return;
    }
  }

  // 3. Add a Scene step (402.3.0: Add 1 face-up Scene from Scene Deck; skip if empty)
  if (player.sceneDeck.length > 0) {
    const sceneId = player.sceneDeck.shift()!;
    const sceneCard = cardDB.getCardById(sceneId);
    player.sceneArea.push({
      uid: makeUid('scene'),
      cardId: sceneId,
      tapped: false,
      faceUp: true,
      inspoBoostBlockedThisTurn: false,
    });
    appendLog(
      state,
      idx,
      `${player.name} added Scene "${sceneCard?.name ?? 'Scene'}" (face-up).`,
      'phase'
    );
  }

  // 4. Upkeep step (402.4.0) -> transitions to MAIN phase once Upkeep finishes
  startOrAdvanceUpkeep(state);
}

function getAvailableHarmony(player: PlayerBattleState): number {
  return player.sceneArea.filter((s) => !s.tapped).length;
}

function payHarmonyCost(player: PlayerBattleState, cost: number): boolean {
  const untapped = player.sceneArea.filter((s) => !s.tapped);
  if (untapped.length < cost) return false;
  // Prefer tapping face-down Scenes first so face-up Scenes stay ready for Inspo Boost
  const ordered = [...untapped].sort((a, b) => Number(a.faceUp) - Number(b.faceUp));
  for (let i = 0; i < cost; i++) {
    ordered[i].tapped = true;
  }
  return true;
}

export function getLegalActions(state: GameState, forPlayerIndex: 0 | 1): GameAction[] {
  if (state.phase === 'GAME_OVER' || state.winnerIndex !== null) return [];

  const actions: GameAction[] = [];

  // Sequential Opening-Hand Mulligan Phase (First Player decides first per Rule 103.4.1b)
  if (state.phase === 'MULLIGAN') {
    const secondPlayer: 0 | 1 = state.startingPlayer === 0 ? 1 : 0;
    const expectedDecider: 0 | 1 | null = !state.mulliganState[state.startingPlayer].completed
      ? state.startingPlayer
      : !state.mulliganState[secondPlayer].completed
        ? secondPlayer
        : null;
    if (expectedDecider === forPlayerIndex) {
      const mState = state.mulliganState[forPlayerIndex];
      actions.push({ type: 'MULLIGAN_DECISION', playerIndex: forPlayerIndex, keep: true });
      if (!mState.usedMulligan) {
        actions.push({ type: 'MULLIGAN_DECISION', playerIndex: forPlayerIndex, keep: false });
      }
    }
    return actions;
  }

  // Active PendingDecision blocks other actions until the deciding player resolves it
  if (state.pendingDecision) {
    if (state.pendingDecision.playerIndex === forPlayerIndex) {
      return state.pendingDecision.options.map((opt) => ({
        type: 'RESOLVE_DECISION',
        playerIndex: forPlayerIndex,
        decisionId: state.pendingDecision!.id,
        optionId: opt.id,
      }));
    }
    return [];
  }

  if (state.phase === 'MAIN' && state.activePlayer === forPlayerIndex) {
    const player = state.players[forPlayerIndex];
    const harmony = getAvailableHarmony(player);

    // Play cards from hand
    player.hand.forEach((cid, handIndex) => {
      const card = cardDB.getCardById(cid);
      if (!card) return;
      const cost = getEffectiveHarmonyCost(card, state, forPlayerIndex);
      if (cost > harmony) return;

      if (card.subtype === 'character') {
        LANE_DISPLAY_ORDER.forEach((slotIndex) => {
          if (player.adventureSlots[slotIndex] === null) {
            actions.push({ type: 'PLAY_CHARACTER', playerIndex: forPlayerIndex, cardId: cid, handIndex, slotIndex });
          }
        });
      } else if (card.subtype === 'event') {
        if (canPlayEventCard(card, state, forPlayerIndex)) {
          const targetSpec = getEventTargetSpec(card, state, forPlayerIndex);
          if (targetSpec) {
            for (const targetSlot of targetSpec.validSlots) {
              actions.push({
                type: 'PLAY_EVENT',
                playerIndex: forPlayerIndex,
                cardId: cid,
                handIndex,
                targetSlot,
                targetOwner: targetSpec.targetOwner,
              });
            }
          } else {
            actions.push({ type: 'PLAY_EVENT', playerIndex: forPlayerIndex, cardId: cid, handIndex });
          }
        }
      } else if (card.subtype === 'item') {
        LANE_DISPLAY_ORDER.forEach((slotIndex) => {
          const targetChar = player.adventureSlots[slotIndex];
          if (!targetChar) return;
          const targetCard = cardDB.getCardById(targetChar.cardId);
          if (!targetCard || targetCard.subtype !== 'character') return;
          if (!itemCanAdornCharacter(card, targetCard)) return;
          actions.push({ type: 'PLAY_ITEM', playerIndex: forPlayerIndex, cardId: cid, handIndex, targetSlot: slotIndex });
        });
      }
    });

    // Activated Character abilities (printed + item/token-granted)
    LANE_DISPLAY_ORDER.forEach((slotIndex) => {
      const char = player.adventureSlots[slotIndex];
      if (!char) return;
      const card = cardDB.getCardById(char.cardId);
      if (!card) return;

      if (getCharacterAbilityStatus(state, forPlayerIndex, slotIndex).canActivate) {
        actions.push({ type: 'ACTIVATE_CHARACTER', playerIndex: forPlayerIndex, slotIndex });
      }

      for (const ga of char.grantedActivatedAbilities ?? []) {
        if (ga.used) continue;
        if (ga.requiresTap && char.tapped) continue;
        if (checkConditionText(ga.effectText, state, forPlayerIndex, char)) {
          actions.push({
            type: 'ACTIVATE_CHARACTER',
            playerIndex: forPlayerIndex,
            slotIndex,
            grantedAbilityId: ga.id,
          });
        }
      }
    });

    // Activated Adorned Item abilities
    actions.push(...getLegalItemActivations(state, forPlayerIndex));

    // BP04 Explore Scenes
    for (const sc of player.sceneArea) {
      if (!sc.faceUp) continue;
      const sCard = cardDB.getCardById(sc.cardId);
      const expLower = (sCard?.inspireEffect || '').toLowerCase();
      if (!expLower.includes('{explore}')) continue;
      if (!player.adventureSlots.some(Boolean)) continue;
      if (expLower.includes('has a present') && !player.adventureSlots.some((s) => s && s.presents.length > 0)) {
        continue;
      }
      actions.push({ type: 'EXPLORE_SCENE', playerIndex: forPlayerIndex, sceneUid: sc.uid });
    }

    actions.push({ type: 'ADVANCE_PHASE', playerIndex: forPlayerIndex });
  }

  if (state.phase === 'CONTACT' && state.contact) {
    if (state.contact.awaitingUnopposedChoice && state.activePlayer === forPlayerIndex) {
      const rival = state.players[forPlayerIndex === 0 ? 1 : 0];
      if (rival.plans.length > 0) {
        actions.push({ type: 'CHOOSE_UNOPPOSED', playerIndex: forPlayerIndex, choice: 'INTERVENE' });
      }
      const nextStageIndex = state.players[forPlayerIndex].storyStage;
      const hasBlockingPlan = rival.plans.some((p) => p.stageIndex === nextStageIndex);
      if (!hasBlockingPlan) {
        actions.push({ type: 'CHOOSE_UNOPPOSED', playerIndex: forPlayerIndex, choice: 'PROMOTE' });
      }
    } else if (state.contact.awaitingInspoBoostDecision && state.contact.inspoBoostActivePlayer === forPlayerIndex) {
      const p = state.players[forPlayerIndex];
      const contactSlot = getContactSlotForPlayer(state, forPlayerIndex, state.contact.currentColumn);
      const contactChar = p.adventureSlots[contactSlot];
      for (const sc of p.sceneArea) {
        if (sc.faceUp && !sc.inspoBoostBlockedThisTurn) {
          const sCard = cardDB.getCardById(sc.cardId);
          if (canUseSceneInspoBoost(sCard, contactChar)) {
            actions.push({ type: 'INSPO_BOOST', playerIndex: forPlayerIndex, sceneUid: sc.uid });
          }
        }
      }
      actions.push({ type: 'PASS_INSPO_BOOST', playerIndex: forPlayerIndex });
    } else if (
      state.activePlayer === forPlayerIndex &&
      !state.contact.awaitingInspoBoostDecision &&
      !state.contact.awaitingUnopposedChoice
    ) {
      actions.push({ type: 'RESOLVE_CONTACT_COLUMN', playerIndex: forPlayerIndex });
    }
  }

  return actions;
}

function playerHasLegalInspoBoost(state: GameState, playerIndex: 0 | 1, col: 0 | 1 | 2): boolean {
  const player = state.players[playerIndex];
  const contactSlot = getContactSlotForPlayer(state, playerIndex, col);
  const contactChar = player.adventureSlots[contactSlot];
  return player.sceneArea.some((s) => {
    if (!s.faceUp || s.inspoBoostBlockedThisTurn) return false;
    return canUseSceneInspoBoost(cardDB.getCardById(s.cardId), contactChar);
  });
}

function advanceContactColumn(state: GameState): void {
  if (!state.contact || state.pendingDecision) return;
  const active = state.activePlayer;
  const rival: 0 | 1 = active === 0 ? 1 : 0;

  while (state.contact.currentColumn <= 2) {
    const col = state.contact.currentColumn;
    if (state.contact.resolvedColumns[col]) {
      if (col === 2) break;
      state.contact.currentColumn = (col + 1) as 0 | 1 | 2;
      continue;
    }

    const myChar = state.players[active].adventureSlots[col];
    const oppCol = getOpposingLaneIndex(col, state);
    const oppChar = state.players[rival].adventureSlots[oppCol];

    if (!myChar) {
      state.contact.resolvedColumns[col] = true;
      if (col === 2) break;
      state.contact.currentColumn = (col + 1) as 0 | 1 | 2;
      continue;
    }

    if (oppChar) {
      state.contact.columnBonus = [0, 0];
      state.contact.inspoBoostPassed = [false, false];
      const activeHasBoost = playerHasLegalInspoBoost(state, active, col);
      const rivalHasBoost = playerHasLegalInspoBoost(state, rival, col);
      if (activeHasBoost) {
        state.contact.awaitingInspoBoostDecision = true;
        state.contact.inspoBoostActivePlayer = active;
        return;
      } else if (rivalHasBoost) {
        state.contact.awaitingInspoBoostDecision = true;
        state.contact.inspoBoostPassed[active] = true;
        state.contact.inspoBoostActivePlayer = rival;
        return;
      } else {
        resolveContestedColumn(state, col);
        if (state.phase === 'GAME_OVER' || state.pendingDecision) return;
        continue;
      }
    } else {
      const nextStageIndex = state.players[active].storyStage;
      const blocked = state.players[rival].plans.some((p) => p.stageIndex === nextStageIndex);
      if (!blocked || state.players[rival].plans.length > 0) {
        state.contact.awaitingUnopposedChoice = true;
        return;
      }
      state.contact.resolvedColumns[col] = true;
    }
  }

  finishTurn(state);
}

function resolveContestedColumn(state: GameState, col: 0 | 1 | 2): void {
  const active = state.activePlayer;
  const rival: 0 | 1 = active === 0 ? 1 : 0;
  const oppCol = getOpposingLaneIndex(col, state);
  const myChar = state.players[active].adventureSlots[col];
  const oppChar = state.players[rival].adventureSlots[oppCol];

  if (myChar && oppChar) {
    const myInsp = getEffectiveInspiration(myChar, col, state, active);
    const oppInsp = getEffectiveInspiration(oppChar, oppCol, state, rival);
    const myCard = cardDB.getCardById(myChar.cardId);
    const oppCard = cardDB.getCardById(oppChar.cardId);

    appendLog(
      state,
      active,
      `${getLaneLabel(col)} Contact${oppCol !== col ? ` (vs ${getLaneLabel(oppCol, true)})` : ''}: ${myCard?.name} (${myInsp} Insp) vs ${oppCard?.name} (${oppInsp} Insp).`,
      'contact'
    );

    if (myInsp > oppInsp) {
      retireCharacterAtSlot(state, rival, oppCol, 'contact');
    } else if (oppInsp > myInsp) {
      retireCharacterAtSlot(state, active, col, 'contact');
    } else {
      appendLog(state, active, `${getLaneLabel(col)} Contact tie at ${myInsp} Inspiration — both Characters retire!`, 'contact');
      retireCharacterAtSlot(state, active, col, 'contact');
      retireCharacterAtSlot(state, rival, oppCol, 'contact');
    }
  }

  if (state.contact) {
    state.contact.resolvedColumns[col] = true;
    state.contact.awaitingInspoBoostDecision = false;
    state.contact.columnBonus = [0, 0];
  }
  processEffectQueue(state);

  // Rule 404.3.5a: Clear "until the end of Contact" modifiers at the end of each Contact
  for (const p of state.players) {
    for (const s of p.adventureSlots) {
      if (s) {
        s.modifiers = s.modifiers.filter((m) => m.expiresAt !== 'END_OF_CONTACT');
      }
    }
  }
}

function finishTurn(state: GameState): void {
  if (state.winnerIndex !== null) {
    state.phase = 'GAME_OVER';
    return;
  }
  state.phase = 'END';

  // Step 1 (405.1.0): At the start of End Phase triggers
  if (state.endStepStage?.turn !== state.turnNumber) {
    state.endStepStage = { turn: state.turnNumber, stage: 'EOT_TRIGGERED' };
    emitGameEvent(state, 'ON_END_OF_TURN', { playerIndex: state.activePlayer });
    processEffectQueue(state);
    if (state.winnerIndex !== null) {
      state.phase = 'GAME_OVER';
      return;
    }
    if (state.pendingDecision) return;
  }

  // Step 2 (405.2.0): Erase Step — clear temporary until-end-of-turn buffs and flags
  if (state.endStepStage?.stage === 'EOT_TRIGGERED') {
    for (const p of state.players) {
      p.nextCardCostReduction = {};
      p.drawOnContactRetireThisTurn = false;
      p.drawOnRivalContactRetireThisTurn = false;
      p.preventContactRetireThisTurn = false;
      p.preventAllContactRetireThisTurn = false;
      p.returnRemovedPlanToHandInsteadOfPreplan = false;
      p.sceneTurnedUpThisTurn = false;
      for (const sc of p.sceneArea) {
        sc.inspoBoostBlockedThisTurn = false;
      }
      for (const s of p.adventureSlots) {
        if (s) {
          s.movedThisTurn = false;
          s.activatedThisTurn = false;
          s.modifiers = s.modifiers.filter((m) => m.expiresAt === 'PERMANENT');
          s.grantedActivatedAbilities = (s.grantedActivatedAbilities ?? []).filter(
            (g) => g.expiresAt === 'PERMANENT'
          );
          for (const it of s.adornedItems) {
            it.activatedThisTurn = false;
          }
        }
      }
    }
    state.endStepStage.stage = 'ERASED';
  }

  // Step 3 (405.3.0 & 602.3.0): End Phase Hand Size Limit (10 cards max; discards do NOT trigger discard abilities)
  const activePlayer = state.players[state.activePlayer];
  if (activePlayer.hand.length > 10) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'DISCARD_CHOICE',
      playerIndex: state.activePlayer,
      sourceCardName: 'End Phase Hand Limit',
      payload: { count: activePlayer.hand.length - 10, handLimitDiscard: true },
    });
    processEffectQueue(state);
    return;
  }

  state.endStepStage = undefined;
  state.contact = null;
  const nextPlayer: 0 | 1 = state.activePlayer === 0 ? 1 : 0;
  state.turnNumber += 1;
  state.activePlayer = nextPlayer;
  state.phase = 'START';
  appendLog(state, nextPlayer, `Turn ${state.turnNumber} — ${state.players[nextPlayer].name}'s turn.`, 'phase');
  executeStartPhase(state);
}

export function applyAction(state: GameState, action: GameAction): GameState {
  if (state.phase === 'GAME_OVER') return state;

  const next: GameState = structuredClone(state);
  next.actionCount += 1;
  const pIdx = action.playerIndex;
  const player = next.players[pIdx];
  const rivalIdx: 0 | 1 = pIdx === 0 ? 1 : 0;
  const rival = next.players[rivalIdx];

  if (action.type === 'CONCEDE') {
    next.winnerIndex = rivalIdx;
    next.winReason = `${player.name} conceded the match.`;
    next.phase = 'GAME_OVER';
    appendLog(next, rivalIdx, next.winReason, 'victory');
    return next;
  }

  if (action.type === 'MULLIGAN_DECISION') {
    if (next.phase !== 'MULLIGAN') return state;
    const secondPlayer: 0 | 1 = next.startingPlayer === 0 ? 1 : 0;
    const expectedDecider: 0 | 1 = !next.mulliganState[next.startingPlayer].completed
      ? next.startingPlayer
      : secondPlayer;
    if (pIdx !== expectedDecider) return state;

    const mState = next.mulliganState[pIdx];
    if (mState.completed) return state;

    if (!action.keep) {
      if (mState.usedMulligan) return state; // Official rule 103.4.1c: at most 1 mulligan
      const len = player.hand.length;
      let orderedReturn: string[];
      if (action.bottomOrder !== undefined) {
        if (
          !Array.isArray(action.bottomOrder) ||
          action.bottomOrder.length !== len ||
          new Set(action.bottomOrder).size !== len ||
          action.bottomOrder.some((idx) => !Number.isInteger(idx) || idx < 0 || idx >= len)
        ) {
          return state;
        }
        orderedReturn = action.bottomOrder.map((idx) => player.hand[idx]);
        player.hand = [];
      } else {
        orderedReturn = player.hand.splice(0, len);
      }
      player.mainDeck.push(...orderedReturn); // Place opening cards on bottom of Main Deck in chosen order
      const redrawn = drawCards(next, pIdx, 5);
      mState.usedMulligan = true;
      appendLog(
        next,
        pIdx,
        `${player.name} took a Mulligan: placed ${orderedReturn.length} card(s) on the bottom of Main Deck and drew ${redrawn} replacement cards.`,
        'phase'
      );
      return next;
    }

    mState.completed = true;
    appendLog(next, pIdx, `${player.name} kept their opening hand (${player.hand.length} cards).`, 'phase');

    if (next.mulliganState[0].completed && next.mulliganState[1].completed) {
      finalizeSetupAfterMulligan(next);
      next.phase = 'START';
      appendLog(next, next.startingPlayer, `Mulligan complete! ${next.players[next.startingPlayer].name} starts Turn 1.`, 'phase');
      executeStartPhase(next);
    } else {
      appendLog(next, expectedDecider === 0 ? 1 : 0, `${rival.name} now decides Opening Mulligan.`, 'phase');
    }
    return next;
  }

  if (action.type === 'RESOLVE_DECISION') {
    if (!next.pendingDecision) return state;
    const ok = resolvePendingDecision(next, pIdx, action.decisionId, action.optionId);
    if (!ok) return state;
    if (!next.pendingDecision && next.winnerIndex === null) {
      if (next.phase === 'START') {
        startOrAdvanceUpkeep(next);
      } else if (next.phase === 'CONTACT' && next.contact && !next.contact.awaitingInspoBoostDecision && !next.contact.awaitingUnopposedChoice) {
        advanceContactColumn(next);
      } else if (next.phase === 'END') {
        finishTurn(next);
      }
    }
    return next;
  }

  if (next.pendingDecision) {
    return state; // Reject normal actions while a PendingDecision awaits resolution
  }

  switch (action.type) {
    case 'PLAY_CHARACTER': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      if (!isValidLaneIndex(action.slotIndex)) return state;
      const card = cardDB.getCardById(action.cardId);
      if (!card || card.subtype !== 'character') return state;
      if (player.hand[action.handIndex] !== action.cardId) return state;
      if (player.adventureSlots[action.slotIndex] !== null) return state;

      const cost = getEffectiveHarmonyCost(card, next, pIdx);
      if (!payHarmonyCost(player, cost)) return state;

      player.hand.splice(action.handIndex, 1);
      const newChar = placeCharacterInAdventureSlot(next, pIdx, action.slotIndex, card.id);
      if (!newChar) return state;
      appendLog(next, pIdx, `${player.name} played ${card.name} (Cost ${cost}) into ${getLaneLabel(action.slotIndex)}.`, 'play');

      player.nextCardCostReduction.all = 0;
      if (cardMatchesKeyword(card, 'Pet')) player.nextCardCostReduction.pet = 0;
      if (cardMatchesKeyword(card, 'Nightmare Night')) player.nextCardCostReduction.nightmareNight = 0;

      const firedIds = new Set<string>();
      completeCharacterEntry(next, pIdx, newChar, action.slotIndex, 'HAND', firedIds);
      processEffectQueue(next);
      return next;
    }

    case 'PLAY_EVENT': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      const card = cardDB.getCardById(action.cardId);
      if (!card || card.subtype !== 'event') return state;
      if (player.hand[action.handIndex] !== action.cardId) return state;
      if (!canPlayEventCard(card, next, pIdx)) return state;

      const targetSpec = getEventTargetSpec(card, next, pIdx);
      if (targetSpec) {
        if (action.targetSlot === undefined || !targetSpec.validSlots.includes(action.targetSlot)) {
          return state;
        }
        if (action.targetOwner !== undefined && action.targetOwner !== targetSpec.targetOwner) {
          return state;
        }
        const occupant = next.players[targetSpec.targetOwner].adventureSlots[action.targetSlot];
        if (!occupant || cardDB.getCardById(occupant.cardId)?.subtype !== 'character') {
          return state;
        }
      }

      const cost = getEffectiveHarmonyCost(card, next, pIdx);
      if (!payHarmonyCost(player, cost)) return state;

      player.nextCardCostReduction.all = 0;
      if (cardMatchesKeyword(card, 'Nightmare Night')) player.nextCardCostReduction.nightmareNight = 0;

      player.hand.splice(action.handIndex, 1);
      const targetedChar =
        targetSpec && action.targetSlot !== undefined
          ? next.players[targetSpec.targetOwner].adventureSlots[action.targetSlot]
          : null;
      const targetedCard = targetedChar ? cardDB.getCardById(targetedChar.cardId) : undefined;
      appendLog(
        next,
        pIdx,
        targetedCard
          ? `${player.name} cast Event "${card.name}" on ${targetedCard.name} (Cost ${cost}) → resolves to Retirement Area.`
          : `${player.name} cast Event "${card.name}" (Cost ${cost}) → resolves to Retirement Area.`,
        'play'
      );

      enqueueTextInstructions(card.rawEffectText, next, pIdx, {
        sourceCard: card,
        preferredTargetSlot: action.targetSlot,
        preferredTargetOwner: targetSpec?.targetOwner ?? action.targetOwner,
        sendEventToRetirement: true,
      });
      processEffectQueue(next);
      return next;
    }

    case 'PLAY_ITEM': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      if (!isValidLaneIndex(action.targetSlot)) return state;
      const card = cardDB.getCardById(action.cardId);
      const targetChar = player.adventureSlots[action.targetSlot];
      if (!card || card.subtype !== 'item' || !targetChar) return state;
      if (player.hand[action.handIndex] !== action.cardId) return state;

      const targetCard = cardDB.getCardById(targetChar.cardId);
      if (!targetCard || targetCard.subtype !== 'character') return state;
      if (!itemCanAdornCharacter(card, targetCard)) return state;

      const cost = getEffectiveHarmonyCost(card, next, pIdx);
      if (!payHarmonyCost(player, cost)) return state;

      player.hand.splice(action.handIndex, 1);
      const firedIds = new Set<string>();
      if (!adornCharacterWithItem(next, pIdx, action.targetSlot, card.id, firedIds)) return state;
      player.nextCardCostReduction.all = 0;
      player.nextCardCostReduction.item = 0;
      if (cardMatchesKeyword(card, 'Nightmare Night')) player.nextCardCostReduction.nightmareNight = 0;

      appendLog(next, pIdx, `${player.name} adorned ${targetCard.name} (${getLaneLabel(action.targetSlot)}) with ${card.name}.`, 'play');
      emitGameEvent(next, 'ON_ITEM_ADORNED', { ownerIndex: pIdx, targetChar, itemCardId: card.id }, firedIds);
      processEffectQueue(next);
      return next;
    }

    case 'ACTIVATE_CHARACTER': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      if (!isValidLaneIndex(action.slotIndex)) return state;
      const char = player.adventureSlots[action.slotIndex];
      if (!char) return state;
      const card = cardDB.getCardById(char.cardId);
      if (!card) return state;

      const firedIds = new Set<string>();

      if (action.grantedAbilityId) {
        const ga = char.grantedActivatedAbilities?.find((g) => g.id === action.grantedAbilityId && !g.used);
        if (!ga) return state;
        if (ga.requiresTap && char.tapped) return state;
        if (!checkConditionText(ga.effectText, next, pIdx, char)) return state;

        if (ga.requiresTap) char.tapped = true;
        ga.used = true;
        appendLog(next, pIdx, `${player.name} activated ${ga.sourceName} ability on ${card.name}.`, 'effect');
        enqueueTextInstructions(ga.effectText, next, pIdx, {
          sourceCard: card,
          selfChar: char,
          preferredTargetSlot: action.targetSlot,
          preferredTargetOwner: action.targetOwner,
          firedIds,
        });
        processEffectQueue(next);
        return next;
      }

      const abilityStatus = getCharacterAbilityStatus(next, pIdx, action.slotIndex);
      if (!abilityStatus.canActivate) return state;
      const actEff = getNormalizedCharacterEffects(card).find((e) => e.type === 'activated');
      if (!actEff) return state;

      const costStr = (actEff.cost || '').toLowerCase();
      if (costStr.includes('tap')) char.tapped = true;
      if (costStr.includes('treat')) {
        char.treats = 0;
        emitGameEvent(next, 'ON_TREAT_REMOVED', { ownerIndex: pIdx, char }, firedIds);
      }
      char.activatedThisTurn = true;
      appendLog(next, pIdx, `${player.name} activated ${card.name}'s ability.`, 'effect');

      if (costStr.includes('discard')) {
        enqueueEffectStep(next, {
          id: makeUid('step'),
          type: 'DISCARD_CHOICE',
          playerIndex: pIdx,
          sourceCardId: card.id,
          sourceCardName: card.name,
          payload: {
            count: 1,
            thenEnqueueText: actEff.text,
            selfCharUid: char.uid,
            preferredTargetSlot: action.targetSlot,
            preferredTargetOwner: action.targetOwner,
          },
        });
      } else if (costStr.includes('move 1 plan')) {
        enqueueEffectStep(next, {
          id: makeUid('step'),
          type: 'TARGET_PLAN_PICK',
          playerIndex: pIdx,
          sourceCardId: card.id,
          sourceCardName: card.name,
          payload: {
            targetOwner: pIdx,
            op: 'REMOVE',
            remainingPicks: 1,
            thenEnqueueText: actEff.text,
            selfCharUid: char.uid,
            preferredTargetSlot: action.targetSlot,
            preferredTargetOwner: action.targetOwner,
          },
        });
      } else {
        enqueueTextInstructions(actEff.text, next, pIdx, {
          sourceCard: card,
          selfChar: char,
          preferredTargetSlot: action.targetSlot,
          preferredTargetOwner: action.targetOwner,
          firedIds,
        });
      }
      processEffectQueue(next);
      return next;
    }

    case 'ACTIVATE_ITEM': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      const ok = activateAdornedItem(next, pIdx, action.slotIndex, action.itemUid);
      return ok ? next : state;
    }

    case 'EXPLORE_SCENE': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      if (!player.adventureSlots.some(Boolean)) return state;
      const scene = player.sceneArea.find((s) => s.uid === action.sceneUid && s.faceUp);
      if (!scene) return state;
      const sCard = cardDB.getCardById(scene.cardId);
      const expLower = (sCard?.inspireEffect || '').toLowerCase();
      if (!sCard || !expLower.includes('{explore}')) return state;
      if (expLower.includes('has a present') && !player.adventureSlots.some((s) => s && s.presents.length > 0)) {
        return state;
      }
      scene.faceUp = false;
      appendLog(next, pIdx, `${player.name} flipped ${sCard.name} face-down to Explore!`, 'effect');
      enqueueTextInstructions(sCard.inspireEffect ?? '', next, pIdx, {
        sourceCard: sCard,
        preferredTargetSlot: action.targetSlot,
      });
      processEffectQueue(next);
      return next;
    }

    case 'ADVANCE_PHASE': {
      if (next.phase !== 'MAIN' || next.activePlayer !== pIdx) return state;
      // Rule 404.1.0: Both players skip Contact Phase on Turns 1 and 2 of the match
      if (next.turnNumber <= 2) {
        appendLog(next, pIdx, `Turn ${next.turnNumber} complete — Contact Phase is skipped on the first two turns of the match.`, 'phase');
        finishTurn(next);
        return next;
      }
      next.phase = 'CONTACT';
      next.contact = {
        currentColumn: 0,
        resolvedColumns: [false, false, false],
        awaitingUnopposedChoice: false,
        awaitingInspoBoostDecision: false,
        inspoBoostActivePlayer: pIdx,
        inspoBoostPassed: [false, false],
        columnBonus: [0, 0],
      };
      appendLog(next, pIdx, `${player.name} enters Contact Phase.`, 'phase');
      advanceContactColumn(next);
      return next;
    }

    case 'INSPO_BOOST': {
      if (next.phase !== 'CONTACT' || !next.contact?.awaitingInspoBoostDecision) return state;
      if (next.contact.inspoBoostActivePlayer !== pIdx) return state;
      const scene = player.sceneArea.find((s) => s.uid === action.sceneUid && s.faceUp && !s.inspoBoostBlockedThisTurn);
      if (!scene) return state;

      const sCard = cardDB.getCardById(scene.cardId);
      const contactSlot = getContactSlotForPlayer(next, pIdx, next.contact.currentColumn);
      const char = player.adventureSlots[contactSlot];
      if (!canUseSceneInspoBoost(sCard, char)) return state;

      scene.faceUp = false;
      const charCard = char ? cardDB.getCardById(char.cardId) : undefined;
      const inspireLower = (sCard?.inspireEffect || '').toLowerCase();

      let bonus = 1;
      const kwMatch = inspireLower.match(/your \[([^\]]+)\]/);
      if (kwMatch && charCard && !cardMatchesKeyword(charCard, kwMatch[1])) {
        bonus = 0;
      }
      if (inspireLower.includes('<treat>') && char && charCard && cardMatchesKeyword(charCard, 'Nightmare Night')) {
        char.treats = 1;
        emitGameEvent(next, 'ON_TREAT_PLACED', { ownerIndex: pIdx, char });
        bonus = 0;
      }

      next.contact.columnBonus[pIdx] += bonus;
      appendLog(next, pIdx, `${player.name} used Inspo Boost (${sCard?.name}) -> ${inspireLower.includes('<treat>') ? '+1 <Treat>' : `+${bonus} Inspiration`}.`, 'contact');

      // Rule 404.3.1 / 404.3.2: Current step player keeps priority to use additional Inspo Boosts until passing
      return next;
    }

    case 'PASS_INSPO_BOOST': {
      if (next.phase !== 'CONTACT' || !next.contact?.awaitingInspoBoostDecision) return state;
      if (next.contact.inspoBoostActivePlayer !== pIdx) return state;

      next.contact.inspoBoostPassed[pIdx] = true;
      const col = next.contact.currentColumn;
      if (pIdx === next.activePlayer && !next.contact.inspoBoostPassed[rivalIdx]) {
        if (playerHasLegalInspoBoost(next, rivalIdx, col)) {
          next.contact.inspoBoostActivePlayer = rivalIdx;
          return next;
        }
        next.contact.inspoBoostPassed[rivalIdx] = true;
      }

      resolveContestedColumn(next, col);
      if (next.winnerIndex === null && !next.pendingDecision) {
        advanceContactColumn(next);
      }
      return next;
    }

    case 'CHOOSE_UNOPPOSED': {
      if (next.phase !== 'CONTACT' || !next.contact?.awaitingUnopposedChoice || next.activePlayer !== pIdx) return state;
      const col = next.contact.currentColumn;
      const myChar = player.adventureSlots[col];
      const myCharCard = myChar ? cardDB.getCardById(myChar.cardId) : undefined;

      if (action.choice === 'INTERVENE') {
        if (rival.plans.length === 0) return state;
        rival.plans.sort((a, b) => a.stageIndex - b.stageIndex);
        const removedPlan = rival.plans.shift()!;
        const planCard = cardDB.getCardById(removedPlan.cardId);
        appendLog(
          next,
          pIdx,
          `${myCharCard?.name ?? 'Character'} intervened Rival's Stage ${removedPlan.stageIndex + 1} Plan (${planCard?.name})!`,
          'story'
        );

        const firedIds = new Set<string>();
        emitGameEvent(next, 'ON_PLAN_REMOVED', { ownerIndex: rivalIdx, planUid: removedPlan.uid, cardId: removedPlan.cardId }, firedIds);
        emitGameEvent(next, 'ON_INTERVENE_PLAN', { playerIndex: pIdx, char: myChar ?? undefined }, firedIds);

        const ppAvail = getPreplanAvailability(planCard, next, rivalIdx);
        if (ppAvail.hasPreplan && planCard) {
          if (ppAvail.canActivate) {
            if (!rival.isAI) {
              enqueueEffectStep(next, {
                id: makeUid('step'),
                type: 'PREPLAN_TRIGGER_CHOICE',
                playerIndex: rivalIdx,
                sourceCardId: planCard.id,
                sourceCardName: planCard.name,
                payload: {
                  planCardId: removedPlan.cardId,
                  costLabel: ppAvail.costLabel,
                  effectText: ppAvail.effectText,
                },
              });
            } else {
              executePreplanResolution(next, rivalIdx, planCard, firedIds);
            }
          } else if (ppAvail.isUnconditionalEvent && rival.isAI && !player.returnRemovedPlanToHandInsteadOfPreplan) {
            executePreplanResolution(next, rivalIdx, planCard, firedIds);
          } else {
            rival.hand.push(removedPlan.cardId);
            appendLog(
              next,
              rivalIdx,
              `Pre-plan on ${planCard.name} could not activate (${ppAvail.blockedReason ?? 'conditions not met'}) — returned to ${rival.name}'s Hand.`,
              'effect'
            );
          }
        } else {
          rival.hand.push(removedPlan.cardId);
          appendLog(next, rivalIdx, `${planCard?.name} returned to ${rival.name}'s hand.`, 'effect');
        }
      } else if (action.choice === 'PROMOTE') {
        const nextStageIdx = player.storyStage;
        const blocked = rival.plans.some((p) => p.stageIndex === nextStageIdx);
        if (blocked) return state;

        player.storyStage = Math.min(4, player.storyStage + 1) as 0 | 1 | 2 | 3 | 4;
        const storyCardId = player.storyDeckIds[player.storyStage - 1];
        const storyCard = cardDB.getCardById(storyCardId);
        appendLog(
          next,
          pIdx,
          `${player.name} promoted to Story Stage ${storyCard?.storyStage ?? player.storyStage}: "${storyCard?.subtitle ?? storyCard?.name}"!`,
          'story'
        );

        if (storyCard?.storyEffect) {
          enqueueTextInstructions(storyCard.storyEffect, next, pIdx, { sourceCard: storyCard });
        }

        if (player.storyStage >= 4) {
          next.winnerIndex = pIdx;
          next.winReason = `${player.name} reached Story Stage IV ("${storyCard?.subtitle ?? storyCard?.mainTitle}")!`;
          next.phase = 'GAME_OVER';
          appendLog(next, pIdx, next.winReason, 'victory');
          return next;
        }
      }

      next.contact.awaitingUnopposedChoice = false;
      next.contact.resolvedColumns[col] = true;
      processEffectQueue(next);
      if (!next.pendingDecision && next.winnerIndex === null) {
        advanceContactColumn(next);
      }
      return next;
    }

    case 'RESOLVE_CONTACT_COLUMN': {
      if (next.phase !== 'CONTACT' || !next.contact) return state;
      advanceContactColumn(next);
      return next;
    }

    case 'UNWRAP_PRESENT': {
      if (next.phase !== 'START') return state;
      if (!isValidLaneIndex(action.slotIndex)) return state;
      const char = player.adventureSlots[action.slotIndex];
      if (!char || !char.presents[action.presentIndex]) return state;
      const [pres] = char.presents.splice(action.presentIndex, 1);
      resolvePresentUnwrap(next, pIdx, action.slotIndex, pres);
      processEffectQueue(next);
      return next;
    }

    default:
      return next;
  }
}

/**
 * Redacts opponent hidden information (hand, decks, face-down Plans, and secret decisions) for multiplayer state sync.
 */
export function redactStateForPlayer(state: GameState, viewerIndex: 0 | 1): GameState {
  const copy = structuredClone(state);
  const oppIndex: 0 | 1 = viewerIndex === 0 ? 1 : 0;
  copy.players[oppIndex].hand = copy.players[oppIndex].hand.map(() => '__HIDDEN__');
  copy.players[oppIndex].mainDeck = copy.players[oppIndex].mainDeck.map(() => '__HIDDEN__');
  copy.players[oppIndex].sceneDeck = copy.players[oppIndex].sceneDeck.map(() => '__HIDDEN__');
  copy.players[oppIndex].plans = copy.players[oppIndex].plans.map((p) => ({
    ...p,
    cardId: p.faceDown ? '__HIDDEN_PLAN__' : p.cardId,
  }));

  if (copy.pendingDecision && copy.pendingDecision.playerIndex !== viewerIndex) {
    const isPreplanChoice = copy.pendingDecision.kind === 'PREPLAN_TRIGGER_CHOICE';
    if (isPreplanChoice) {
      copy.pendingDecision.sourceCardId = undefined;
      copy.pendingDecision.sourceCardName = 'Pre-plan';
      copy.pendingDecision.prompt = 'Opponent is deciding whether to trigger Pre-plan...';
    }
    if (copy.pendingDecision.revealedCards) {
      copy.pendingDecision.revealedCards = copy.pendingDecision.revealedCards.map(() => '__HIDDEN__');
    }
    copy.pendingDecision.options = copy.pendingDecision.options.map((opt) => ({
      ...opt,
      cardId: undefined,
      label: opt.cardId || isPreplanChoice ? 'Hidden Choice' : opt.label,
      description: undefined,
    }));
  }

  return copy;
}

/**
 * Redacts BOTH players' hidden information (hands, decks, face-down Plans, and secret decisions)
 * for read-only Spectator Mode synchronization.
 */
export function redactStateForSpectator(state: GameState): GameState {
  const copy = structuredClone(state);
  for (const seatIdx of [0, 1] as const) {
    copy.players[seatIdx].hand = copy.players[seatIdx].hand.map(() => '__HIDDEN__');
    copy.players[seatIdx].mainDeck = copy.players[seatIdx].mainDeck.map(() => '__HIDDEN__');
    copy.players[seatIdx].sceneDeck = copy.players[seatIdx].sceneDeck.map(() => '__HIDDEN__');
    copy.players[seatIdx].plans = copy.players[seatIdx].plans.map((p) => ({
      ...p,
      cardId: p.faceDown ? '__HIDDEN_PLAN__' : p.cardId,
    }));
  }

  if (copy.pendingDecision) {
    const actorName = copy.players[copy.pendingDecision.playerIndex]?.name ?? 'Player';
    const isPreplanChoice = copy.pendingDecision.kind === 'PREPLAN_TRIGGER_CHOICE';
    if (isPreplanChoice) {
      copy.pendingDecision.sourceCardId = undefined;
      copy.pendingDecision.sourceCardName = 'Pre-plan';
    }
    copy.pendingDecision.prompt = `${actorName} is making a tactical decision...`;
    if (copy.pendingDecision.revealedCards) {
      copy.pendingDecision.revealedCards = copy.pendingDecision.revealedCards.map(() => '__HIDDEN__');
    }
    copy.pendingDecision.options = copy.pendingDecision.options.map((opt) => ({
      ...opt,
      cardId: undefined,
      label: 'Hidden Choice',
      description: undefined,
    }));
  }

  return copy;
}

