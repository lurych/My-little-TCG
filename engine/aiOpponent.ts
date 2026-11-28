import { cardDB } from '../data/cards/cardDatabase';
import { DeckList } from '../types/card';
import { AIDifficulty, AIPersonality, GameAction, GameState } from '../types/game';
import { cardMatchesKeyword, getEffectiveHarmonyCost, getEffectiveInspiration } from './effectResolver';
import { getNormalizedCharacterEffects } from './cardEffectCatalog';
import { applyAction, createMatch, getLegalActions } from './gameEngine';
import { getContactSlotForPlayer, getOpposingLaneIndex } from './laneSystem';

export function shouldAIMulligan(state: GameState, aiIndex: 0 | 1): boolean {
  if (state.mulliganState[aiIndex].usedMulligan) return false;
  const hand = state.players[aiIndex].hand;
  let lowCostChars = 0;
  let midCostChars = 0;
  for (const cid of hand) {
    const c = cardDB.getCardById(cid);
    if (c?.subtype === 'character') {
      if (c.harmonyCost <= 2) lowCostChars++;
      if (c.harmonyCost <= 3) midCostChars++;
    }
  }
  return lowCostChars === 0 && midCostChars < 2;
}

function computeInspoBoostBonus(state: GameState, aiIndex: 0 | 1, sceneUid: string): { bonus: number; grantsTreat: boolean } {
  const player = state.players[aiIndex];
  const activeCol = state.contact?.currentColumn ?? 0;
  const myContactSlot = getContactSlotForPlayer(state, aiIndex, activeCol);
  const char = player.adventureSlots[myContactSlot];
  const charCard = char ? cardDB.getCardById(char.cardId) : undefined;
  const scene = player.sceneArea.find((s) => s.uid === sceneUid);
  const sCard = scene ? cardDB.getCardById(scene.cardId) : undefined;
  const inspireLower = (sCard?.inspireEffect || '').toLowerCase();

  let bonus = 1;
  const kwMatch = inspireLower.match(/your \[([^\]]+)\]/);
  if (kwMatch && charCard && !cardMatchesKeyword(charCard, kwMatch[1])) {
    bonus = 0;
  }
  let grantsTreat = false;
  if (inspireLower.includes('<treat>') && char && charCard && cardMatchesKeyword(charCard, 'Nightmare Night')) {
    grantsTreat = true;
    bonus = 0;
  }
  return { bonus, grantsTreat };
}

function scorePendingDecisionOption(state: GameState, aiIndex: 0 | 1, optionId: string): number {
  const dec = state.pendingDecision;
  if (!dec) return 0;
  const opt = dec.options.find((o) => o.id === optionId);
  if (!opt) return -100;
  const rivalIndex: 0 | 1 = aiIndex === 0 ? 1 : 0;

  if (dec.kind === 'PREPLAN_TRIGGER_CHOICE') {
    return opt.id === 'preplan-activate' ? 85 : -10;
  }

  if (
    opt.id === 'rev-decline' ||
    opt.id === 'som-decline' ||
    opt.id === 'bake-no' ||
    opt.id === 'optdisc-decline' ||
    opt.id === 'slot-skip' ||
    opt.id === 'move-decline'
  ) {
    if (opt.id === 'bake-no') {
      return state.players[aiIndex].hand.length >= 4 ? 20 : -20;
    }
    if (opt.id === 'optdisc-decline' && state.players[aiIndex].hand.length <= 2) {
      return 35;
    }
    return -25;
  }
  if (opt.id === 'discard-done') {
    const discarded = (dec.context?.discardedSoFar as number) ?? 0;
    return discarded > 0 ? 15 : -20;
  }

  if (dec.kind === 'REVEAL_TOP_PICK' || dec.kind === 'CHOOSE_RETIREMENT_CARD') {
    const c = opt.cardId ? cardDB.getCardById(opt.cardId) : undefined;
    return c ? 40 + (c.subtype === 'character' ? c.inspiration * 5 : 15) : 10;
  }

  if (dec.kind === 'CHOOSE_TARGET_SLOT' && opt.slotIndex !== undefined && opt.ownerIndex !== undefined) {
    const ch = state.players[opt.ownerIndex].adventureSlots[opt.slotIndex];
    const insp = ch ? getEffectiveInspiration(ch, opt.slotIndex, state, opt.ownerIndex) : 0;
    if (opt.ownerIndex === rivalIndex) return 50 + insp * 6;
    const contestedBonus = state.players[rivalIndex].adventureSlots[getOpposingLaneIndex(opt.slotIndex, state)] ? 25 : 5;
    return 40 + insp * 3 + contestedBonus;
  }

  if (dec.kind === 'CHOOSE_EMPTY_SLOT' && opt.slotIndex !== undefined) {
    // Prefer moving to an unopposed empty slot
    return state.players[rivalIndex].adventureSlots[getOpposingLaneIndex(opt.slotIndex, state)] === null ? 65 : 25;
  }

  if (dec.kind === 'CHOOSE_HAND_CARD' && opt.handIndex !== undefined) {
    const cid = state.players[aiIndex].hand[opt.handIndex];
    const c = cid ? cardDB.getCardById(cid) : undefined;
    // When discarding or tucking, prefer parting with the highest-cost card we can't cast soon
    return c ? 20 + c.harmonyCost * 5 : 15;
  }

  if (dec.kind === 'CHOOSE_ITEM_TARGET' && opt.ownerIndex !== undefined) {
    const c = opt.cardId ? cardDB.getCardById(opt.cardId) : undefined;
    return (opt.ownerIndex === rivalIndex ? 60 : 30) + (c?.harmonyCost ?? 0) * 5;
  }

  if (dec.kind === 'CHOOSE_PLAN_TARGET' && opt.ownerIndex !== undefined && opt.planUid) {
    const planObj = state.players[opt.ownerIndex].plans.find((p) => p.uid === opt.planUid);
    const stageIdx = planObj?.stageIndex ?? 0;
    // Prefer removing rival's lowest blocking stage plan, or sacrificing own highest stage plan
    return opt.ownerIndex === rivalIndex ? 65 - stageIdx * 8 : 35 + stageIdx * 6;
  }

  if (dec.kind === 'CHOOSE_MODAL_OPTION') {
    if (opt.id === 'bake-yes') return state.players[aiIndex].hand.length < 4 ? 60 : -10;
    if (opt.id === 'scene-top') return 30;
    if (opt.id === 'topdeck-keep') return 45;
    if (opt.id === 'topdeck-bottom') return 25;
    if (opt.id.startsWith('unw-')) return 55;
    return 40;
  }

  if (dec.kind === 'UNWRAP_PRESENT_START') {
    return opt.id === 'upkeep-done' ? 5 : 55;
  }

  return 25;
}

function scoreAction(
  state: GameState,
  action: GameAction,
  aiIndex: 0 | 1,
  difficulty: AIDifficulty,
  personality: AIPersonality
): number {
  const player = state.players[aiIndex];
  const rivalIndex: 0 | 1 = aiIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];

  if (action.type === 'MULLIGAN_DECISION') {
    const wantMulligan = shouldAIMulligan(state, aiIndex);
    if (wantMulligan && !action.keep) return 100;
    if (!wantMulligan && action.keep) return 100;
    return -100;
  }

  if (action.type === 'RESOLVE_DECISION') {
    return scorePendingDecisionOption(state, aiIndex, action.optionId);
  }

  if (action.type === 'CHOOSE_UNOPPOSED') {
    if (action.choice === 'PROMOTE') return 1000;
    return 900; // Intervene Plan
  }

  if (action.type === 'INSPO_BOOST') {
    const activeCol = state.contact?.currentColumn ?? 0;
    const mySlot = getContactSlotForPlayer(state, aiIndex, activeCol);
    const oppSlot = getContactSlotForPlayer(state, rivalIndex, activeCol);
    const myChar = player.adventureSlots[mySlot];
    const oppChar = rival.adventureSlots[oppSlot];
    if (!myChar || !oppChar) return -100;

    const { bonus, grantsTreat } = computeInspoBoostBonus(state, aiIndex, action.sceneUid);
    if (bonus === 0 && !grantsTreat) return -100;

    const myInsp = getEffectiveInspiration(myChar, mySlot, state, aiIndex);
    const oppInsp = getEffectiveInspiration(oppChar, oppSlot, state, rivalIndex);
    if (grantsTreat) return myChar.treats === 0 ? 110 : -80;

    if (myInsp <= oppInsp && myInsp + bonus >= oppInsp) return 180;
    if (myInsp < oppInsp && difficulty === 'Beginner') return 35;
    return -30;
  }

  if (action.type === 'PASS_INSPO_BOOST') {
    return 50;
  }

  if (action.type === 'PLAY_CHARACTER') {
    const card = cardDB.getCardById(action.cardId);
    if (!card) return 0;
    const cost = getEffectiveHarmonyCost(card, state, aiIndex);
    const oppCol = getOpposingLaneIndex(action.slotIndex, state);
    const oppChar = rival.adventureSlots[oppCol];
    const oppInsp = oppChar ? getEffectiveInspiration(oppChar, oppCol, state, rivalIndex) : 0;

    let score = 40 + card.inspiration * 8 - cost * 2;
    if (!oppChar) {
      score += personality === 'Aggressive' ? 45 : 30;
    } else if (card.inspiration > oppInsp) {
      score += 35;
    } else if (card.inspiration < oppInsp) {
      score -= personality === 'Defensive' ? 10 : 25;
    }

    if (getNormalizedCharacterEffects(card).some((e) => e.type === 'appear')) score += 15;
    if (personality === 'Synergy') {
      const sameTrait = player.adventureSlots.some(
        (s) => s && cardDB.getCardById(s.cardId)?.primaryCharacter === card.primaryCharacter
      );
      if (sameTrait) score += 20;
    }
    return score;
  }

  if (action.type === 'PLAY_EVENT') {
    const card = cardDB.getCardById(action.cardId);
    if (!card) return 0;
    let score = 30;
    const t = card.rawEffectText.toLowerCase();
    const rivalHasChars = rival.adventureSlots.some(Boolean);
    const myHasChars = player.adventureSlots.some(Boolean);
    if (t.includes('retire') && !t.includes("won't retire")) {
      if (!rivalHasChars) return -50;
      score += personality === 'Control' ? 65 : 45;
      if (action.targetSlot !== undefined && action.targetOwner === rivalIndex) {
        const oppTarget = rival.adventureSlots[action.targetSlot];
        if (oppTarget) {
          score += getEffectiveInspiration(oppTarget, action.targetSlot, state, rivalIndex) * 4;
          if (player.adventureSlots[getOpposingLaneIndex(action.targetSlot, state)]) score += 15;
        }
      }
    }
    if (t.includes('draw') || t.includes('reveal the top')) score += 35;
    if (t.includes('+')) {
      score += myHasChars ? 30 : -40;
      if (action.targetSlot !== undefined && action.targetOwner === aiIndex) {
        const myTarget = player.adventureSlots[action.targetSlot];
        const oppCol = getOpposingLaneIndex(action.targetSlot, state);
        const oppTarget = rival.adventureSlots[oppCol];
        if (myTarget && oppTarget) {
          const myInsp = getEffectiveInspiration(myTarget, action.targetSlot, state, aiIndex);
          const oppInsp = getEffectiveInspiration(oppTarget, oppCol, state, rivalIndex);
          if (myInsp <= oppInsp) score += 22;
        }
      }
    }
    if (t.includes('gets -') && action.targetSlot !== undefined && action.targetOwner === rivalIndex) {
      const oppTarget = rival.adventureSlots[action.targetSlot];
      if (oppTarget) {
        score += getEffectiveInspiration(oppTarget, action.targetSlot, state, rivalIndex) * 3;
        if (player.adventureSlots[getOpposingLaneIndex(action.targetSlot, state)]) score += 18;
      }
    }
    return score;
  }

  if (action.type === 'PLAY_ITEM') {
    const targetChar = player.adventureSlots[action.targetSlot];
    if (!targetChar) return -50;
    const oppChar = rival.adventureSlots[getOpposingLaneIndex(action.targetSlot, state)];
    return oppChar ? 38 : 22;
  }

  if (action.type === 'ACTIVATE_CHARACTER') {
    if (action.grantedAbilityId) return 38;
    return personality === 'Synergy' || personality === 'Control' ? 42 : 28;
  }

  if (action.type === 'ACTIVATE_ITEM') {
    return 44;
  }

  if (action.type === 'EXPLORE_SCENE') {
    return 32;
  }

  if (action.type === 'ADVANCE_PHASE') {
    return 1;
  }

  return 10;
}

export function chooseAIAction(state: GameState, aiIndex: 0 | 1): GameAction | null {
  const legal = getLegalActions(state, aiIndex);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const aiPlayer = state.players[aiIndex];
  const difficulty = aiPlayer.aiDifficulty ?? 'Intermediate';
  const personality = aiPlayer.aiPersonality ?? 'Balanced';

  const scored = legal
    .map((action) => ({
      action,
      score: scoreAction(state, action, aiIndex, difficulty, personality),
    }))
    .sort((a, b) => b.score - a.score);

  if (state.phase === 'MULLIGAN' || state.pendingDecision) {
    return scored[0].action;
  }

  if (difficulty === 'Beginner') {
    const sensible = scored.filter(
      (s) => s.score > 1 && s.action.type !== 'ADVANCE_PHASE' && s.action.type !== 'PASS_INSPO_BOOST'
    );
    if (sensible.length > 1 && Math.random() < 0.4) {
      return sensible[Math.floor(Math.random() * sensible.length)].action;
    }
  }

  if (difficulty === 'Intermediate' && scored.length > 1 && scored[1].score > 1 && Math.random() < 0.15) {
    return scored[1].action;
  }

  return scored[0].action;
}

export interface SimulationSummary {
  matchesPlayed: number;
  p0Wins: number;
  p1Wins: number;
  avgTurns: number;
  avgActions: number;
  errors: number;
}

export function runMatchSimulation(
  deck0: DeckList,
  deck1: DeckList,
  matchCount: number,
  difficulty0: AIDifficulty = 'Advanced',
  difficulty1: AIDifficulty = 'Advanced'
): SimulationSummary {
  let p0Wins = 0;
  let p1Wins = 0;
  let totalTurns = 0;
  let totalActions = 0;
  let errors = 0;

  for (let i = 0; i < matchCount; i++) {
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: (i % 2) as 0 | 1,
      player0: { id: 'sim-0', name: 'Sim P0', deck: deck0, isAI: true, aiDifficulty: difficulty0, aiPersonality: 'Balanced' },
      player1: { id: 'sim-1', name: 'Sim P1', deck: deck1, isAI: true, aiDifficulty: difficulty1, aiPersonality: 'Balanced' },
    });

    let guard = 0;
    while (state.phase !== 'GAME_OVER' && guard < 450) {
      guard++;
      let actor: 0 | 1 = state.activePlayer;
      if (state.phase === 'MULLIGAN') {
        const second: 0 | 1 = state.startingPlayer === 0 ? 1 : 0;
        actor = !state.mulliganState[state.startingPlayer].completed ? state.startingPlayer : second;
      } else if (state.pendingDecision) {
        actor = state.pendingDecision.playerIndex;
      } else if (state.phase === 'CONTACT' && state.contact?.awaitingInspoBoostDecision) {
        actor = state.contact.inspoBoostActivePlayer;
      }

      const action = chooseAIAction(state, actor);
      if (!action) {
        errors++;
        break;
      }
      state = applyAction(state, action);
    }

    if (state.winnerIndex === 0) p0Wins++;
    else if (state.winnerIndex === 1) p1Wins++;
    totalTurns += state.turnNumber;
    totalActions += state.actionCount;
  }

  return {
    matchesPlayed: matchCount,
    p0Wins,
    p1Wins,
    avgTurns: Number((totalTurns / Math.max(1, matchCount)).toFixed(1)),
    avgActions: Number((totalActions / Math.max(1, matchCount)).toFixed(1)),
    errors,
  };
}
