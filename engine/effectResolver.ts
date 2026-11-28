import { cardDB } from '../data/cards/cardDatabase.ts';
import type { KayouCard } from '../types/card.ts';
import type {
  CharacterAbilityAvailability,
  CharacterEntrySource,
  CharacterInstance,
  GameAction,
  GameLogEntry,
  GameState,
  GrantedActivatedAbility,
  PendingDecision,
  PendingDecisionOption,
  PendingEffectStep,
  PlayerBattleState,
  PreplanAvailability,
  TriggerExecutionRecord,
} from '../types/game.ts';
import {
  cardMatchesOfficialKeyword,
  getCardPreplanEntry,
  getNormalizedCharacterEffects,
  stripPreplanTail,
} from './cardEffectCatalog.ts';
import { abilityRegistry } from './abilityRegistry.ts';
import type { ConditionNode } from '../types/effects.ts';
import {
  getContactSlotForPlayer,
  getEmptyLaneIndices,
  getLaneLabel,
  isValidLaneIndex,
  LANE_DISPLAY_ORDER,
} from './laneSystem.ts';

export function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      cryptoObj.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function makeUid(prefix: string): string {
  const r = secureRandomInt(0x100000000).toString(36).padStart(6, '0');
  return `${prefix}-${r}`;
}

export function appendLog(
  state: GameState,
  actorIndex: 0 | 1,
  text: string,
  kind: GameLogEntry['kind']
): void {
  state.log.push({
    id: makeUid('log'),
    turn: state.turnNumber,
    phase: state.phase,
    actorIndex,
    text,
    kind,
  });
  if (state.log.length > 160) {
    state.log = state.log.slice(-120);
  }
}

export function cardMatchesKeyword(card: KayouCard | undefined, keyword: string): boolean {
  return cardMatchesOfficialKeyword(card, keyword);
}

export function itemCanAdornCharacter(itemCard: KayouCard | undefined, targetCard: KayouCard | undefined): boolean {
  if (!itemCard || !targetCard) return false;
  const lower = stripPreplanTail(itemCard.rawEffectText).toLowerCase();
  const adornClause = lower.match(/only adorn ([^.]+)/);
  if (!adornClause) return true;
  const kws = [...adornClause[1].matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
  if (kws.length === 0) return true;
  return kws.some((kw) => cardMatchesKeyword(targetCard, kw));
}

export function canUseSceneInspoBoost(
  sceneCard: KayouCard | undefined,
  contactChar: CharacterInstance | null
): boolean {
  if (!sceneCard || sceneCard.subtype !== 'scene') return false;
  const inspireLower = (sceneCard.inspireEffect || '').toLowerCase();
  if (inspireLower.includes('{explore}')) return false;
  if (!contactChar) return false;
  const charCard = cardDB.getCardById(contactChar.cardId);
  if (!charCard) return false;
  if (inspireLower.includes('<treat>')) {
    return cardMatchesKeyword(charCard, 'Nightmare Night') && contactChar.treats === 0;
  }
  const kwMatch = inspireLower.match(/your \[([^\]]+)\]/);
  if (kwMatch) {
    return cardMatchesKeyword(charCard, kwMatch[1]);
  }
  return true;
}

export function adornCharacterWithItem(
  state: GameState,
  ownerIndex: 0 | 1,
  slotIndex: 0 | 1 | 2,
  itemCardId: string,
  firedIds: Set<string> = new Set()
): boolean {
  const owner = state.players[ownerIndex];
  const targetChar = owner.adventureSlots[slotIndex];
  if (!targetChar) return false;
  if (targetChar.adornedItems.length > 0) {
    const replaced = targetChar.adornedItems.splice(0, targetChar.adornedItems.length);
    for (const oldItem of replaced) {
      const oldCard = cardDB.getCardById(oldItem.cardId);
      owner.retirementArea.push(oldItem.cardId);
      appendLog(
        state,
        ownerIndex,
        `${oldCard?.name ?? 'Existing Item'} was replaced by a new Item and moved to Retirement Area.`,
        'effect'
      );
      emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex, itemCardId: oldItem.cardId }, firedIds);
    }
  }
  targetChar.adornedItems.push({
    uid: makeUid('item'),
    cardId: itemCardId,
    ownerIndex,
    activatedThisTurn: false,
  });
  return true;
}

export interface EventTargetSpec {
  targetOwner: 0 | 1;
  validSlots: Array<0 | 1 | 2>;
  label: string;
}

/**
 * Extracts trait/keyword filters from a targeting or search clause.
 * Prefers official `[Bracketed]` notation; when no bracketed trait is present, safely recognizes
 * unbracketed promo-card trait phrasing (e.g. PR08 "move 1 Pet", PR14 "move 1 Earth Pony", PR15 "other Pegasus")
 * while ignoring modal option labels like "Pegasus Costume".
 */
export function extractTraitKeywordsFromClause(clause: string): string[] {
  const bracketed = [...clause.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim()).filter(Boolean);
  if (bracketed.length > 0) return bracketed;

  const lower = clause.toLowerCase();
  if (lower.includes('costume')) return [];

  const unbracketedCandidates: Array<{ re: RegExp; trait: string }> = [
    { re: /\bhearth's warming eve\b/i, trait: "Hearth's Warming Eve" },
    { re: /\bnightmare night\b/i, trait: 'Nightmare Night' },
    { re: /\bearth pony\b/i, trait: 'Earth Pony' },
    { re: /\bpegasus\b/i, trait: 'Pegasus' },
    { re: /\bunicorn\b/i, trait: 'Unicorn' },
    { re: /\balicorn\b/i, trait: 'Alicorn' },
    { re: /\bdragon\b/i, trait: 'Dragon' },
    { re: /\bpet\b/i, trait: 'Pet' },
  ];

  const found: string[] = [];
  for (const cand of unbracketedCandidates) {
    if (cand.re.test(lower)) {
      found.push(cand.trait);
    }
  }
  return found;
}

export function slotMatchesTargetClause(
  clause: string,
  char: CharacterInstance,
  slotIdx: 0 | 1 | 2,
  state: GameState,
  ownerIndex: 0 | 1
): boolean {
  const c = cardDB.getCardById(char.cardId);
  if (!c) return false;
  const lower = clause.toLowerCase();

  const nonBracket = lower.match(/non\s+\[([^\]]+)\]/);
  if (nonBracket && cardMatchesKeyword(c, nonBracket[1])) return false;

  if (!nonBracket) {
    const kws = extractTraitKeywordsFromClause(clause);
    if (kws.length > 0 && !kws.some((kw) => cardMatchesKeyword(c, kw))) {
      return false;
    }
  }

  if (lower.includes('adorned with an item') && char.adornedItems.length === 0) return false;
  if ((lower.includes('has a present') || lower.includes('that has a present')) && char.presents.length === 0) {
    return false;
  }
  if (lower.includes('has no present') && char.presents.length > 0) return false;
  if ((lower.includes('has a <treat>') || lower.includes('that has a <treat>')) && char.treats === 0) return false;
  if (lower.includes('has no <treat>') && char.treats > 0) return false;

  const maxCost = lower.match(/cost of force of (?:harmony )?(\d+)\s+or less/);
  if (maxCost && c.harmonyCost > parseInt(maxCost[1], 10)) return false;

  const effInsp = getEffectiveInspiration(char, slotIdx, state, ownerIndex);
  const maxInsp = lower.match(/inspiration\s+(\d+)\s+or less/);
  if (maxInsp && effInsp > parseInt(maxInsp[1], 10)) return false;
  const minInsp = lower.match(/inspiration\s+(\d+)\s+or more/);
  if (minInsp && effInsp < parseInt(minInsp[1], 10)) return false;

  return true;
}

export function getEventTargetSpec(
  card: KayouCard | undefined,
  state: GameState,
  playerIndex: 0 | 1
): EventTargetSpec | null {
  if (!card || card.subtype !== 'event') return null;
  const lower = stripPreplanTail(card.rawEffectText).replace(/\n/g, ' ').toLowerCase();

  // Multi-choice, modal, multi-target, or non-character-slot targets use interactive PendingDecision after PLAY_EVENT
  if (
    lower.includes('choose 1:') ||
    lower.includes('choose 2 ') ||
    lower.includes('choose up to 2 ') ||
    /choose 1[^.,\n]*(?:adorning )?item/.test(lower) ||
    /choose 1[^.,\n]*in (?:your|rival's) retirement area/.test(lower) ||
    /choose 1[^.,\n]*in (?:your|rival's) scene area/.test(lower) ||
    /choose 1 (?:face-up|face-down)/.test(lower) ||
    /choose 1 \[applejack\] and 1 \[apple bloom\]/.test(lower) ||
    lower.includes('reveal the top')
  ) {
    return null;
  }

  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;

  const allyMatch = lower.match(/choose 1\s*([^.,\n]+?)\s+in your adventure area/);
  if (allyMatch) {
    const clause = allyMatch[1];
    const validSlots: Array<0 | 1 | 2> = [];
    for (const i of LANE_DISPLAY_ORDER) {
      const ch = state.players[playerIndex].adventureSlots[i];
      if (ch && slotMatchesTargetClause(clause, ch, i, state, playerIndex)) {
        validSlots.push(i);
      }
    }
    return { targetOwner: playerIndex, validSlots, label: 'Choose 1 of your Characters' };
  }

  const rivalMatch = lower.match(
    /choose 1\s*([^.,\n]+?)\s+in rival's adventure area|choose 1\s*rival's character in the adventure area(?:\s+with\s+([^.,\n]+))?/
  );
  if (rivalMatch) {
    const clause = (rivalMatch[1] || rivalMatch[2] || 'character').trim();
    const validSlots: Array<0 | 1 | 2> = [];
    for (const i of LANE_DISPLAY_ORDER) {
      const ch = state.players[rivalIndex].adventureSlots[i];
      if (ch && slotMatchesTargetClause(clause, ch, i, state, rivalIndex)) {
        validSlots.push(i);
      }
    }
    return { targetOwner: rivalIndex, validSlots, label: "Choose 1 of Rival's Characters" };
  }

  return null;
}

export function countCharsWithKeyword(player: PlayerBattleState, keyword: string, excludeUid?: string): number {
  let count = 0;
  for (const slot of player.adventureSlots) {
    if (!slot || slot.uid === excludeUid) continue;
    const card = cardDB.getCardById(slot.cardId);
    if (cardMatchesKeyword(card, keyword)) count++;
  }
  return count;
}

export function countAdventureChars(player: PlayerBattleState): number {
  return player.adventureSlots.filter(Boolean).length;
}

export function countRetirementMatches(
  player: PlayerBattleState,
  filter: 'event' | 'item' | 'character' | string,
  maxCost?: number
): number {
  let count = 0;
  for (const cid of player.retirementArea) {
    const c = cardDB.getCardById(cid);
    if (!c) continue;
    if (maxCost !== undefined && c.harmonyCost > maxCost) continue;
    if (filter === 'event' && c.subtype === 'event') count++;
    else if (filter === 'item' && c.subtype === 'item') count++;
    else if (filter === 'character' && c.subtype === 'character') count++;
    else if (cardMatchesKeyword(c, filter)) count++;
  }
  return count;
}

function getPairOfSameInspSlots(
  player: PlayerBattleState,
  state: GameState,
  playerIndex: 0 | 1
): Array<[0 | 1 | 2, 0 | 1 | 2]> {
  const insps: Array<{ slot: 0 | 1 | 2; insp: number }> = [];
  for (const s of [0, 1, 2] as const) {
    const ch = player.adventureSlots[s];
    if (ch) insps.push({ slot: s, insp: getEffectiveInspiration(ch, s, state, playerIndex) });
  }
  const pairs: Array<[0 | 1 | 2, 0 | 1 | 2]> = [];
  for (let i = 0; i < insps.length; i++) {
    for (let j = i + 1; j < insps.length; j++) {
      if (insps[i].insp === insps[j].insp) pairs.push([insps[i].slot, insps[j].slot]);
    }
  }
  return pairs;
}

export function parseRetirementDestination(lower: string): 'HAND' | 'ADVENTURE' | 'PLAN' {
  if (/(?:move\s+(?:it|them)|from\s+your\s+retirement\s+area)\s+to\s+(?:your\s+)?story\s+area/.test(lower)) {
    return 'PLAN';
  }
  if (/(?:move\s+(?:it|them)|from\s+your\s+retirement\s+area)\s+to\s+(?:your\s+)?adventure\s+area/.test(lower)) {
    return 'ADVENTURE';
  }
  return 'HAND';
}

/**
 * Centralized guard for placing a card into an Adventure Area slot.
 * Official Kayou MLP TCG rules: ONLY Character cards may occupy Adventure Area slots (Lanes 1–3).
 * Event, Item, Scene, Story, Main Character, and Token cards are strictly rejected.
 */
export function placeCharacterInAdventureSlot(
  state: GameState,
  ownerIndex: 0 | 1,
  slotIndex: number,
  cardId: string
): CharacterInstance | null {
  if (slotIndex !== 0 && slotIndex !== 1 && slotIndex !== 2) return null;
  const owner = state.players[ownerIndex];
  if (!owner || owner.adventureSlots[slotIndex] !== null) return null;
  const card = cardDB.getCardById(cardId);
  if (!card || card.subtype !== 'character') {
    return null;
  }
  const instance: CharacterInstance = {
    uid: makeUid('char'),
    cardId: card.id,
    ownerIndex,
    tapped: false,
    treats: 0,
    presents: [],
    adornedItems: [],
    modifiers: [],
    grantedActivatedAbilities: [],
    movedThisTurn: false,
    activatedThisTurn: false,
    summonedTurn: state.turnNumber,
  };
  owner.adventureSlots[slotIndex] = instance;
  return instance;
}

function recordTriggerHistory(state: GameState, record: TriggerExecutionRecord): void {
  if (!state.triggerHistory) state.triggerHistory = [];
  state.triggerHistory.push(record);
  if (state.triggerHistory.length > 80) {
    state.triggerHistory = state.triggerHistory.slice(-80);
  }
}

/**
 * Centralized, idempotent `(Appear)` ability dispatcher.
 * Guarantees:
 * 1. Only fires when a valid Character is actually occupying its Adventure Area slot (never on failed placement).
 * 2. Fires at most ONCE per CharacterInstance `uid` (blocks duplicate triggers from unrelated updates or multiplayer reconnects).
 * 3. Re-entering play after leaving play creates a new `uid`, so re-entry legitimately triggers `(Appear)` again.
 * 4. Evaluates leading preconditions so unmet conditions NEVER activate and records a clean trigger audit entry.
 */
export function triggerCharacterAppearAbilities(
  state: GameState,
  ownerIndex: 0 | 1,
  char: CharacterInstance,
  slotIndex: 0 | 1 | 2,
  entrySource: CharacterEntrySource,
  firedIds: Set<string> = new Set()
): boolean {
  const owner = state.players[ownerIndex];
  if (!owner || owner.adventureSlots[slotIndex]?.uid !== char.uid) {
    return false;
  }
  const card = cardDB.getCardById(char.cardId);
  if (!card || card.subtype !== 'character') {
    return false;
  }

  if (!state.firedAppearUids) state.firedAppearUids = [];
  const dedupeKey = `appear:${char.uid}`;
  if (firedIds.has(dedupeKey) || state.firedAppearUids.includes(char.uid)) {
    return false;
  }

  const appearEffects = getNormalizedCharacterEffects(card).filter((e) => e.type === 'appear');
  // Mark UID as processed immediately so re-entrant effects cannot double-fire this entry
  firedIds.add(dedupeKey);
  state.firedAppearUids.push(char.uid);
  if (state.firedAppearUids.length > 160) {
    state.firedAppearUids = state.firedAppearUids.slice(-160);
  }

  if (appearEffects.length === 0) {
    return false;
  }

  let anyActivated = false;
  for (const eff of appearEffects) {
    const cleanText = stripPreplanTail(eff.text).replace(/\n/g, ' ').trim();
    const precondStrip = cleanText
      .toLowerCase()
      .replace(/^when promoted to this stage,?\s*/i, '')
      .replace(/^\{[^}]+\}\s*/i, '')
      .trim();
    const hasLeadingCondition =
      precondStrip.startsWith('only use when ') ||
      (precondStrip.startsWith('if ') &&
        !POST_ACTION_IF_PREFIXES.some((pfx) => precondStrip.startsWith(pfx)) &&
        !precondStrip.includes('would retire in contact'));

    if (hasLeadingCondition && !checkConditionText(eff.text, state, ownerIndex, char)) {
      recordTriggerHistory(state, {
        id: makeUid('trg'),
        turn: state.turnNumber,
        actionCount: state.actionCount,
        triggerType: 'appear',
        cardId: card.id,
        cardNumber: card.cardNumber,
        cardName: card.name,
        charUid: char.uid,
        ownerIndex,
        slotIndex,
        entrySource,
        activated: false,
        reason: `Appear condition not met (${cleanText.slice(0, 90)})`,
      });
      continue;
    }

    anyActivated = true;
    recordTriggerHistory(state, {
      id: makeUid('trg'),
      turn: state.turnNumber,
      actionCount: state.actionCount,
      triggerType: 'appear',
      cardId: card.id,
      cardNumber: card.cardNumber,
      cardName: card.name,
      charUid: char.uid,
      ownerIndex,
      slotIndex,
      entrySource,
      activated: true,
      reason: `Appear triggered on ${entrySource} entry into Lane ${slotIndex + 1}`,
    });

    enqueueTextInstructions(eff.text, state, ownerIndex, {
      sourceCard: card,
      selfChar: char,
      firedIds,
    });
  }

  return anyActivated;
}

/**
 * Unified Character entry completion hook used by ALL legal entry paths:
 * Hand play, Pre-plan self-summon, Deck Reveal to Adventure, Retirement to Adventure, and Empty-Slot selection.
 */
export function completeCharacterEntry(
  state: GameState,
  ownerIndex: 0 | 1,
  char: CharacterInstance,
  slotIndex: 0 | 1 | 2,
  entrySource: CharacterEntrySource,
  firedIds: Set<string> = new Set()
): void {
  emitGameEvent(
    state,
    'ON_CHARACTER_ENTERED',
    { ownerIndex, char, slotIndex, fromHand: entrySource === 'HAND' },
    firedIds
  );
  triggerCharacterAppearAbilities(state, ownerIndex, char, slotIndex, entrySource, firedIds);
}

function getMatchingRetirementIndices(
  lower: string,
  player: PlayerBattleState,
  requireCharacterOnly = false
): number[] {
  if (/choose 1 event and 1 \[nightmare night\]/.test(lower)) {
    const a = getMatchingRetirementIndices('choose 1 event', player, requireCharacterOnly);
    const b = getMatchingRetirementIndices('choose 1 [nightmare night]', player, requireCharacterOnly);
    return Array.from(new Set([...a, ...b]));
  }
  if (/choose 1 event and 1 item/.test(lower)) {
    const a = getMatchingRetirementIndices('choose 1 event', player, requireCharacterOnly);
    const b = getMatchingRetirementIndices('choose 1 item', player, requireCharacterOnly);
    return Array.from(new Set([...a, ...b]));
  }
  // Isolate only the Retirement target sub-clause so leading condition keywords (e.g. "Only use when there is any [Rarity]...") do not pollute filtering
  const retClauseMatch =
    lower.match(/(?:choose\s+1|move\s+1)\s+[^.,\n]*?(?:in|from)\s+your\s+retirement\s+area/) ??
    lower.match(/(?:choose\s+1|move\s+1)\s+[^.,\n]*/);
  const scope = retClauseMatch ? retClauseMatch[0] : lower;

  const traitKws = extractTraitKeywordsFromClause(scope);
  const maxCost = scope.match(/cost of force of (?:harmony )?(\d+)\s+or less/);
  const maxInsp = scope.match(/inspiration\s+(\d+)\s+or less/);
  const needEventOrItem = /\bevent or item\b/.test(scope);
  const needItem = !needEventOrItem && /\b1 item\b/.test(scope);
  const needEvent = !needEventOrItem && /\b1 event\b/.test(scope);
  const needChar = requireCharacterOnly || /\b1 character\b/.test(scope);

  const out: number[] = [];
  player.retirementArea.forEach((cid, idx) => {
    const c = cardDB.getCardById(cid);
    if (!c) return;
    if (requireCharacterOnly && c.subtype !== 'character') return;
    if (needEventOrItem && c.subtype !== 'event' && c.subtype !== 'item') return;
    if (needItem && c.subtype !== 'item') return;
    if (needEvent && c.subtype !== 'event') return;
    if (needChar && c.subtype !== 'character') return;
    if (traitKws.length > 0 && !traitKws.some((kw) => cardMatchesKeyword(c, kw))) return;
    if (maxCost && c.harmonyCost > parseInt(maxCost[1], 10)) return;
    if (maxInsp && c.inspiration > parseInt(maxInsp[1], 10)) return;
    out.push(idx);
  });
  return out;
}

function hasRequiredRetirementTargets(
  lower: string,
  player: PlayerBattleState,
  requireCharacterOnly = false
): boolean {
  if (/choose 1 event and 1 \[nightmare night\]/.test(lower)) {
    const events = getMatchingRetirementIndices('choose 1 event', player, requireCharacterOnly);
    const nns = getMatchingRetirementIndices('choose 1 [nightmare night]', player, requireCharacterOnly);
    return events.some((i) => nns.some((j) => j !== i));
  }
  if (/choose 1 event and 1 item/.test(lower)) {
    return (
      getMatchingRetirementIndices('choose 1 event', player, requireCharacterOnly).length > 0 &&
      getMatchingRetirementIndices('choose 1 item', player, requireCharacterOnly).length > 0
    );
  }
  return getMatchingRetirementIndices(lower, player, requireCharacterOnly).length > 0;
}

function evaluateSingleConditionClause(
  cond: string,
  fullLower: string,
  state: GameState,
  playerIndex: 0 | 1,
  selfChar?: CharacterInstance
): boolean {
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const c = cond.toLowerCase().trim();

  // Compound Rival + Self Adventure Area empty check (BP01-GR11)
  if (c.includes("any character in rival's adventure area") && c.includes('no character in your adventure area')) {
    return countAdventureChars(rival) > 0 && countAdventureChars(player) === 0;
  }

  if (c.includes('no other character in your adventure area')) {
    const others = player.adventureSlots.filter((s) => s && s.uid !== selfChar?.uid).length;
    return others === 0;
  }
  if (c.includes('no character in your adventure area')) {
    return countAdventureChars(player) === 0;
  }
  if (c.includes('3 characters in your adventure area')) {
    return countAdventureChars(player) === 3;
  }
  if (c.includes('3 characters in rival')) {
    return countAdventureChars(rival) === 3;
  }
  if (c.includes('2 or more characters in your adventure area')) {
    return countAdventureChars(player) >= 2;
  }
  if (c.includes('2 or more characters in rival')) {
    return countAdventureChars(rival) >= 2;
  }
  if (c.includes('number of characters in your adventure area is less than')) {
    return countAdventureChars(player) < countAdventureChars(rival);
  }
  if (c.includes('any tapped character in your adventure area')) {
    return player.adventureSlots.some((s) => Boolean(s?.tapped));
  }
  if (c.includes('rival has more plans than you')) {
    return rival.plans.length > player.plans.length;
  }
  if (c.includes('cards in your hand are less than')) {
    return player.hand.length < rival.hand.length;
  }
  if (c.includes('2 or more cards in your hand')) {
    return player.hand.length >= 2;
  }

  // Scene Area checks
  if (c.includes('no more face-down scenes than face-up scenes')) {
    const down = player.sceneArea.filter((s) => !s.faceUp).length;
    const up = player.sceneArea.filter((s) => s.faceUp).length;
    return down <= up;
  }
  const sceneNumMatch = c.match(/(\d+)\s+or more\s+(face-up\s+|face-down\s+)?scenes in your scene area/);
  if (sceneNumMatch) {
    const req = parseInt(sceneNumMatch[1], 10);
    const mod = (sceneNumMatch[2] || '').trim();
    if (mod === 'face-up') return player.sceneArea.filter((s) => s.faceUp).length >= req;
    if (mod === 'face-down') return player.sceneArea.filter((s) => !s.faceUp).length >= req;
    return player.sceneArea.length >= req;
  }
  if (c.includes('face-down scene in your scene area is turned up in this turn')) {
    return Boolean(player.sceneTurnedUpThisTurn);
  }
  if (c.includes('any face-up scene in your scene area')) {
    return player.sceneArea.some((s) => s.faceUp);
  }
  if (c.includes('any face-down scene in your scene area')) {
    return player.sceneArea.some((s) => !s.faceUp);
  }
  if (c.includes('any untapped scene') || c.includes('untapped scene card')) {
    return player.sceneArea.some((s) => !s.tapped);
  }

  // Story / Plans checks
  const planNumMatch = c.match(/(\d+)\s+or more\s+plans in your story area/);
  if (planNumMatch) {
    return player.plans.length >= parseInt(planNumMatch[1], 10);
  }
  if (c.includes('any plan in your story area')) {
    return player.plans.length > 0;
  }

  // Adorned Item checks
  if (
    c.includes('this character is adorned with an item') ||
    c.includes('this character is adorned with item')
  ) {
    return Boolean(selfChar && selfChar.adornedItems.length > 0);
  }
  if (
    c.includes('any character adorned with an item') ||
    c.includes('any character adorned with item') ||
    c.includes('character is adorned with') ||
    c.includes('have a character with an adorned item')
  ) {
    if (selfChar && c.includes('this character')) return selfChar.adornedItems.length > 0;
    if (c.includes("rival's adventure area")) return rival.adventureSlots.some((s) => s && s.adornedItems.length > 0);
    return player.adventureSlots.some((s) => s && s.adornedItems.length > 0);
  }

  // Treat checks
  if (c.includes('this character has a <treat>')) {
    return Boolean(selfChar && selfChar.treats > 0);
  }
  if (c.includes('any character that has a <treat>')) {
    return player.adventureSlots.some((s) => s && s.treats > 0);
  }

  // Empty slot checks
  if (c.includes('any empty slot in your adventure area')) {
    return player.adventureSlots.some((s) => s === null);
  }

  // Inspiration / Cost stats in Adventure Area checks
  if (c.includes("rival's adventure area") && /inspiration (\d+) or more/.test(c)) {
    const req = parseInt(c.match(/inspiration (\d+) or more/)![1], 10);
    return rival.adventureSlots.some((s, idx) => s && getEffectiveInspiration(s, idx as 0 | 1 | 2, state, rivalIndex) >= req);
  }
  if (c.includes('your adventure area') && /cost of force of (?:harmony )?(\d+) or less/.test(c)) {
    const cap = parseInt(c.match(/cost of force of (?:harmony )?(\d+) or less/)![1], 10);
    const brk = [...c.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    return player.adventureSlots.some((s) => {
      if (!s) return false;
      const card = cardDB.getCardById(s.cardId);
      if (!card || card.harmonyCost > cap) return false;
      return brk.length === 0 || brk.some((kw) => cardMatchesKeyword(card, kw));
    });
  }

  // Retirement Area checks
  const retNumMatch = c.match(/(\d+)\s+or more\s+(events?|items?|\[[^\]]+\])\s+in your retirement area/);
  if (retNumMatch) {
    const req = parseInt(retNumMatch[1], 10);
    const what = retNumMatch[2].replace(/[[\]]/g, '').replace(/s$/, '');
    return countRetirementMatches(player, what) >= req;
  }
  if (c.includes('any event in your retirement area') || c.includes('an event in your retirement area')) {
    return countRetirementMatches(player, 'event') >= 1;
  }
  if (c.includes('any item in your retirement area') || c.includes('an item in your retirement area')) {
    return countRetirementMatches(player, 'item') >= 1;
  }
  const anyRetKw = c.match(/any\s+\[([^\]]+)\]\s+in your retirement area/);
  if (anyRetKw) {
    return countRetirementMatches(player, anyRetKw[1]) >= 1;
  }

  // Adventure area bracket keyword checks
  const advBrackets = [...c.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
  if (advBrackets.length > 0 && c.includes('adventure area')) {
    if (c.includes('at the same time') || c.includes(' and ')) {
      return advBrackets.every((kw) => countCharsWithKeyword(player, kw) > 0);
    }
    if (c.includes(' or ')) {
      return advBrackets.some((kw) => countCharsWithKeyword(player, kw) > 0);
    }
    const excludeUid = c.includes('other') ? selfChar?.uid : undefined;
    const hasKw = countCharsWithKeyword(player, advBrackets[0], excludeUid) > 0;
    if (!hasKw) return false;
    if (fullLower.includes('choose 1 non [' + advBrackets[0].toLowerCase() + ']')) {
      return player.adventureSlots.some(
        (s) => s && !cardMatchesKeyword(cardDB.getCardById(s.cardId), advBrackets[0])
      );
    }
    return true;
  }

  // Fail closed on any unrecognized explicit precondition!
  return false;
}

const POST_ACTION_IF_PREFIXES = [
  'if the discarded card',
  'if the pre-plan',
  'if it is ',
  'if that character has',
  'if rival does so',
  'if it has moved',
  'if you do so',
  "if you don't",
  'if there are 5 or more face-down scenes',
];

export function checkConditionText(
  text: string,
  state: GameState,
  playerIndex: 0 | 1,
  selfChar?: CharacterInstance
): boolean {
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const cleanNoTags = stripPreplanTail(text)
    .replace(/\[(?:PASSIVE|APPEAR|FAREWELL|PREPLAN[^\]]*|ACTIVATED[^\]]*)\]\s*/gi, '')
    .replace(/^when promoted to this stage,?\s*/i, '')
    .replace(/^\{[^}]+\}\s*/i, '')
    .replace(/\n/g, ' ')
    .trim();
  const lower = cleanNoTags.toLowerCase();

  // Required target/resource checks on Events & Activated abilities
  if (lower.includes('choose 1 [applejack] and 1 [apple bloom]')) {
    if (countCharsWithKeyword(player, 'Applejack') === 0 || countCharsWithKeyword(player, 'Apple Bloom') === 0) {
      return false;
    }
  }
  if (lower.includes('choose 2 characters that have the same inspiration')) {
    if (getPairOfSameInspSlots(player, state, playerIndex).length === 0) return false;
  }
  if (lower.includes("choose 2 characters in rival's adventure area")) {
    if (countAdventureChars(rival) < 2) return false;
  }
  if (lower.includes('choose 2 characters in your adventure area')) {
    if (countAdventureChars(player) < 2) return false;
  }
  if (lower.includes('choose 2 [nightmare night] in your adventure area')) {
    if (countCharsWithKeyword(player, 'Nightmare Night') < 2) return false;
  }
  if (lower.includes('choose up to 2 [nightmare night] in your adventure area')) {
    if (countCharsWithKeyword(player, 'Nightmare Night') < 1) return false;
  }
  if (lower.includes('choose 1 present on this character')) {
    if (!selfChar || selfChar.presents.length === 0) return false;
  }
  if (lower.includes('choose 1 present in your adventure area') || lower.includes('choose 1 character that has a present in your adventure area')) {
    if (!player.adventureSlots.some((s) => s && s.presents.length > 0)) return false;
  }
  if (/choose 1 adorning item in your adventure area/.test(lower)) {
    if (!player.adventureSlots.some((s) => s && s.adornedItems.length > 0)) return false;
  }
  if (/choose 1 adorning item in rival's adventure area/.test(lower)) {
    if (!rival.adventureSlots.some((s) => s && s.adornedItems.length > 0)) return false;
  }
  if (
    lower.includes('without "everyday" mark') &&
    !player.sceneArea.some((s) => !s.faceUp && !cardDB.getCardById(s.cardId)?.isEveryday)
  ) {
    return false;
  }
  if (/choose 1 face-up scene with \{inspo boost\} in rival's scene area/.test(lower)) {
    const hasEligible = rival.sceneArea.some((s) => {
      if (!s.faceUp || s.inspoBoostBlockedThisTurn) return false;
      const sc = cardDB.getCardById(s.cardId);
      return Boolean(sc && !sc.inspireEffect?.toLowerCase().includes('{explore}'));
    });
    if (!hasEligible) return false;
  }
  if (lower.includes('choose 1 item in your retirement area, move it to story area')) {
    if (countRetirementMatches(player, 'item') === 0 || player.plans.length >= 4) return false;
  }
  if (lower.includes('move 1 hand to story area')) {
    if (player.hand.length < (selfChar ? 1 : 2) || player.plans.length >= 4) return false;
  }
  if (lower.includes('move 1 hand to the bottom of your deck') && player.hand.length < (selfChar ? 1 : 2)) {
    return false;
  }
  if (lower.includes('move this character to story area') && player.plans.length >= 4) {
    return false;
  }
  if (lower.includes('this character switches positions with')) {
    const selfSlot = selfChar ? player.adventureSlots.findIndex((s) => s?.uid === selfChar.uid) : -1;
    const clause = lower.includes('[lightning dust]')
      ? '[Lightning Dust]'
      : lower.includes('[pegasus]')
        ? '[Pegasus]'
        : 'character';
    const hasPartner = ([0, 1, 2] as const).some((idx) => {
      if (idx === selfSlot) return false;
      const ch = player.adventureSlots[idx];
      return Boolean(ch && slotMatchesTargetClause(clause, ch, idx, state, playerIndex));
    });
    if (!hasPartner) return false;
  }

  // Extract explicit preconditions ("Only use when ..." to sentence end; "While ...", "As long as ...", or leading "If ..." to clause end)
  const condRegex = /(?:^|[.?!]\s*)(?:only use when\s+([^.?\n]+)|(?:while|as long as|if)\s+([^,.?\n]+))/gi;
  let checkedAny = false;
  for (const m of lower.matchAll(condRegex)) {
    const fullMatch = m[0].trim().replace(/^[.?!]\s*/, '');
    if (POST_ACTION_IF_PREFIXES.some((pfx) => fullMatch.startsWith(pfx))) {
      continue;
    }
    // Replacement effect on Mage Meadowbrook is evaluated during Retire, not as an activation gate
    if (fullMatch.includes('would retire in contact')) {
      continue;
    }
    checkedAny = true;
    const condBody = (m[1] ?? m[2] ?? '').trim();
    if (!evaluateSingleConditionClause(condBody, lower, state, playerIndex, selfChar)) {
      return false;
    }
  }

  if (checkedAny) return true;
  return true;
}

export function evaluateConditionNode(
  node: ConditionNode,
  state: GameState,
  playerIndex: 0 | 1,
  selfChar?: CharacterInstance
): boolean {
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  switch (node.type) {
    case 'NONE':
      return true;
    case 'ALL':
      return node.children.every((c) => evaluateConditionNode(c, state, playerIndex, selfChar));
    case 'ANY_KEYWORD_IN_AREA': {
      const owners: Array<PlayerBattleState> =
        node.owner === 'rival' ? [rival] : node.owner === 'either' ? [player, rival] : [player];
      let total = 0;
      for (const p of owners) {
        if (node.area === 'retirement') {
          for (const kw of node.keywords) {
            total += countRetirementMatches(p, kw);
          }
        } else {
          for (const kw of node.keywords) {
            total += countCharsWithKeyword(p, kw, node.excludeSelf ? selfChar?.uid : undefined);
          }
        }
      }
      return total >= (node.minCount ?? 1);
    }
    case 'NO_KEYWORD_IN_AREA': {
      const target = node.owner === 'rival' ? rival : player;
      return countCharsWithKeyword(target, node.keyword) === 0;
    }
    case 'ANY_CARD_TYPE_IN_RETIREMENT':
      return countRetirementMatches(player, node.cardType) >= node.minCount;
    case 'PLAN_COMPARE':
      if (node.op === 'rival_gt_self') return rival.plans.length > player.plans.length;
      return player.plans.length >= (node.count ?? 1);
    case 'SCENE_COUNT': {
      const scenes = player.sceneArea;
      let count = scenes.length;
      if (node.filter === 'face_up') count = scenes.filter((s) => s.faceUp).length;
      else if (node.filter === 'face_down') count = scenes.filter((s) => !s.faceUp).length;
      else if (node.filter === 'untapped') count = scenes.filter((s) => !s.tapped).length;
      else if (node.filter === 'tapped') count = scenes.filter((s) => s.tapped).length;
      else if (node.filter === 'face_down_tapped') count = scenes.filter((s) => !s.faceUp && s.tapped).length;
      return count >= node.minCount;
    }
    case 'FACE_DOWN_LEQ_FACE_UP': {
      const down = player.sceneArea.filter((s) => !s.faceUp).length;
      const up = player.sceneArea.filter((s) => s.faceUp).length;
      return down <= up;
    }
    case 'SCENE_TURNED_UP_THIS_TURN':
      return Boolean(player.sceneTurnedUpThisTurn);
    case 'CHAR_COUNT': {
      const target = node.owner === 'rival' ? rival : player;
      const chars = target.adventureSlots.filter((s): s is CharacterInstance => Boolean(s));
      if (node.minOtherChars !== undefined) {
        const others = chars.filter((s) => s.uid !== selfChar?.uid).length;
        if (others < node.minOtherChars) return false;
      }
      if (node.exactCount !== undefined && chars.length !== node.exactCount) return false;
      if (node.minCount !== undefined && chars.length < node.minCount) return false;
      if (node.hasPresent && !chars.some((s) => s.presents.length > 0)) return false;
      if (node.hasTreat && !chars.some((s) => s.treats > 0)) return false;
      if (node.adorned && !chars.some((s) => s.adornedItems.length > 0)) return false;
      if (node.minInspo !== undefined) {
        const tIdx = node.owner === 'rival' ? rivalIndex : playerIndex;
        const ok = target.adventureSlots.some(
          (s, idx) => s && getEffectiveInspiration(s, idx as 0 | 1 | 2, state, tIdx) >= node.minInspo!
        );
        if (!ok) return false;
      }
      return true;
    }
    case 'NO_CHAR_IN_AREA':
      return countAdventureChars(player) === 0;
    case 'HAND_SIZE':
      return (node.owner === 'rival' ? rival : player).hand.length >= node.minCount;
    case 'TARGET_EXISTS': {
      const sel = node.selector;
      if (sel.kind === 'SELF') return Boolean(selfChar);
      if (sel.kind === 'ALLY_CHAR') return countAdventureChars(player) > (sel.excludeSelf ? 1 : 0);
      if (sel.kind === 'RIVAL_CHAR') return countAdventureChars(rival) > 0;
      if (sel.kind === 'ANY_CHAR') return countAdventureChars(player) + countAdventureChars(rival) > 0;
      if (sel.kind === 'SELF_SCENE') return player.sceneArea.length > 0;
      if (sel.kind === 'RIVAL_SCENE') return rival.sceneArea.length > 0;
      if (sel.kind === 'RETIREMENT_CARD') return countRetirementMatches(player, sel.filter, sel.maxCost) > 0;
      if (sel.kind === 'RIVAL_ADORNED_ITEM') return rival.adventureSlots.some((s) => s && s.adornedItems.length > 0);
      if (sel.kind === 'SELF_PRESENT') return player.adventureSlots.some((s) => s && s.presents.length > 0);
      if (sel.kind === 'RIVAL_PLAN') return rival.plans.length > 0;
      return false;
    }
    case 'SELF_HAS_TREAT':
      return Boolean(selfChar && selfChar.treats >= (node.minCount ?? 1));
    case 'SELF_ADORNED':
      return Boolean(selfChar && selfChar.adornedItems.length > 0);
    case 'IS_YOUR_TURN':
      return state.activePlayer === playerIndex;
    case 'IS_RIVAL_TURN':
      return state.activePlayer !== playerIndex;
    case 'LEGACY_TEXT':
      return checkConditionText(node.expression, state, playerIndex, selfChar);
  }
}

void abilityRegistry;

/**
 * Validates Event-specific playability conditions (preconditions, required targets, zone capacity,
 * and hand costs) under Official Kayou MLP TCG rules.
 * Returns null if the Event can legally be played, or a player-facing reason string if blocked.
 */
export function getEventPlayabilityError(
  card: KayouCard | undefined,
  state: GameState,
  playerIndex: 0 | 1
): string | null {
  if (!card || card.subtype !== 'event') {
    return 'Only Event cards can be cast as Events.';
  }
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const cleanText = stripPreplanTail(card.rawEffectText);
  if (!checkConditionText(cleanText, state, playerIndex)) {
    return 'This Event’s activation condition or required board state is not met.';
  }

  const spec = getEventTargetSpec(card, state, playerIndex);
  if (spec && spec.validSlots.length === 0) {
    return `No valid targets currently exist (${spec.label}).`;
  }

  const lower = cleanText.replace(/\n/g, ' ').toLowerCase();

  // Retirement-picking Events (unless preceded by milling top cards to Retirement first)
  if (/(?:choose 1|move 1)[^.]*(?:in|from) your retirement area/.test(lower) && !lower.includes('move the top')) {
    const dest = parseRetirementDestination(lower);
    if (dest === 'ADVENTURE' && !player.adventureSlots.some((s) => s === null)) {
      return 'All 3 Adventure Lanes are full — no empty Lane to move a Character into.';
    }
    if (dest === 'PLAN' && player.plans.length >= 4) {
      return 'Your Story Area already holds the maximum of 4 Plans.';
    }
    if (!hasRequiredRetirementTargets(lower, player, dest === 'ADVENTURE')) {
      return dest === 'ADVENTURE'
        ? 'No eligible Character card is currently in your Retirement Area.'
        : 'No eligible matching card is currently in your Retirement Area.';
    }
  }

  // Hand-to-Story Plan (BP02-SPR02 Friendship Letter)
  if (lower.includes('move 1 hand to story area') || lower.includes('1 card from your hand to story area')) {
    if (player.plans.length >= 4) {
      return 'Your Story Area already holds the maximum of 4 Plans.';
    }
    if (player.hand.length < 2) {
      return 'Requires another card in your Hand to place as a Plan.';
    }
  }

  // Hand-to-Deck-Bottom (BP03-SPR14 Relaxing Reading)
  if (lower.includes('move 1 hand to the bottom of your deck')) {
    if (player.hand.length < 2) {
      return 'Requires another card in your Hand to move to the bottom of your Deck.';
    }
  }

  // Adorning Item targeting Events (BP03-SPR15, BP04-SPR07, BP04-SPR19)
  if (/choose 1 adorning item in (?:your|rival's) adventure area/.test(lower)) {
    const tPlayer = lower.includes("rival's adventure area") ? rival : player;
    const hasAdorned = tPlayer.adventureSlots.some((s) => s && s.adornedItems.length > 0);
    if (!hasAdorned) {
      return lower.includes("rival's adventure area")
        ? 'Rival has no adorning Item in their Adventure Area.'
        : 'You have no adorning Item in your Adventure Area.';
    }
  }

  // Scene targeting Events (skip modal "Choose 1:" events)
  if (!lower.includes('choose 1:')) {
    const sceneTargetMatch = lower.match(
      /choose\s+(1|2)\s+(face-up\s+|face-down\s+|tapped\s+|untapped\s+)?scenes?\s+in\s+(your|rival's)\s+scene area/
    );
    if (sceneTargetMatch) {
      const reqCount = parseInt(sceneTargetMatch[1], 10);
      const qualifier = (sceneTargetMatch[2] || '').trim();
      const targetPlayer = sceneTargetMatch[3] === "rival's" ? rival : player;
      const matchingScenes = targetPlayer.sceneArea.filter((sc) => {
        if (qualifier === 'face-up') return sc.faceUp;
        if (qualifier === 'face-down') return !sc.faceUp;
        if (qualifier === 'tapped') return sc.tapped;
        if (qualifier === 'untapped') return !sc.tapped;
        return true;
      });
      if (matchingScenes.length < reqCount) {
        return `Requires at least ${reqCount} matching ${qualifier ? `${qualifier} ` : ''}Scene${reqCount > 1 ? 's' : ''} in ${sceneTargetMatch[3]} Scene Area.`;
      }
    }
  }

  // Dual-Character targeting Events (skip modal "Choose 1:" and optional "choose up to 2")
  if (
    !lower.includes('choose 1:') &&
    !lower.includes('choose up to 2') &&
    !lower.includes('scene') &&
    !lower.includes('plan') &&
    !lower.includes('retirement area')
  ) {
    if (lower.includes('choose 1 [applejack] and 1 [apple bloom]')) {
      if (countCharsWithKeyword(player, 'Applejack') === 0 || countCharsWithKeyword(player, 'Apple Bloom') === 0) {
        return 'Requires both an [Applejack] and an [Apple Bloom] in your Adventure Area.';
      }
    } else if (lower.includes('choose 2 ')) {
      const chooseStart = lower.indexOf('choose 2 ');
      const choosePart = chooseStart >= 0 ? lower.slice(chooseStart) : lower;
      const targetOwner: 0 | 1 = choosePart.includes("rival's adventure area") ? rivalIndex : playerIndex;
      const targetPlayer = state.players[targetOwner];
      if (choosePart.includes('same inspiration')) {
        if (getPairOfSameInspSlots(targetPlayer, state, targetOwner).length === 0) {
          return 'Requires 2 Characters with the same Inspiration in the Adventure Area.';
        }
      } else {
        const clauseMatch = choosePart.match(/choose 2\s+([^.,\n]+?)\s+in\s+(?:your|rival's)\s+adventure area/);
        const clause = clauseMatch ? clauseMatch[1] : 'character';
        const eligibleCount = ([0, 1, 2] as const).filter((sIdx) => {
          const ch = targetPlayer.adventureSlots[sIdx];
          return ch && slotMatchesTargetClause(clause, ch, sIdx, state, targetOwner);
        }).length;
        if (eligibleCount < 2) {
          return `Requires at least 2 eligible Characters in ${targetOwner === rivalIndex ? "Rival's" : 'your'} Adventure Area.`;
        }
      }
    }
  }

  return null;
}

export function canPlayEventCard(card: KayouCard | undefined, state: GameState, playerIndex: 0 | 1): boolean {
  return getEventPlayabilityError(card, state, playerIndex) === null;
}

export function getCardPlayabilityReason(
  card: KayouCard,
  state: GameState,
  playerIndex: 0 | 1
): string | null {
  if (state.phase !== 'MAIN' || state.activePlayer !== playerIndex) {
    return 'Cards can only be played during your Main Phase.';
  }
  const player = state.players[playerIndex];
  const harmony = player.sceneArea.filter((s) => !s.tapped).length;
  const effCost = getEffectiveHarmonyCost(card, state, playerIndex);
  if (effCost > harmony) {
    return `Needs ${effCost} Ready Harmony (you currently have ${harmony}).`;
  }
  if (card.subtype === 'character') {
    if (!player.adventureSlots.some((s) => s === null)) {
      return 'All 3 Adventure Lanes are full.';
    }
    return null;
  }
  if (card.subtype === 'item') {
    if (!player.adventureSlots.some(Boolean)) {
      return 'Items must adorn an active Character in your Adventure Area.';
    }
    const hasEligible = player.adventureSlots.some(
      (s) => s && itemCanAdornCharacter(card, cardDB.getCardById(s.cardId))
    );
    if (!hasEligible) {
      const clause = card.rawEffectText.match(/only adorn ([^.]+)/i)?.[1] ?? 'a matching Character';
      return `No eligible recipient in play — this Item can only adorn ${clause}.`;
    }
    return null;
  }
  if (card.subtype === 'event') {
    return getEventPlayabilityError(card, state, playerIndex);
  }
  return 'This card type cannot be played directly from Hand.';
}

export function getEffectiveHarmonyCost(
  card: KayouCard,
  state: GameState,
  playerIndex: 0 | 1
): number {
  const player = state.players[playerIndex];
  const rival = state.players[playerIndex === 0 ? 1 : 0];
  let cost = card.harmonyCost;

  if (player.nextCardCostReduction.all) cost -= player.nextCardCostReduction.all;
  if (card.subtype === 'item' && player.nextCardCostReduction.item) cost -= player.nextCardCostReduction.item;
  if (cardMatchesKeyword(card, 'Pet') && player.nextCardCostReduction.pet) cost -= player.nextCardCostReduction.pet;
  if (cardMatchesKeyword(card, 'Nightmare Night') && player.nextCardCostReduction.nightmareNight) {
    cost -= player.nextCardCostReduction.nightmareNight;
  }

  for (const eff of getNormalizedCharacterEffects(card)) {
    if (eff.type !== 'passive') continue;
    const t = eff.text.toLowerCase();
    if (!t.includes('cost of force of harmony')) continue;
    const deltaMatch = t.match(/-(\d+)\s+cost/);
    const delta = deltaMatch ? parseInt(deltaMatch[1], 10) : 1;

    if (t.includes('for each plan in your story area')) {
      cost -= delta * player.plans.length;
    } else if (t.includes("for each plan in rival's story area")) {
      cost -= delta * rival.plans.length;
    } else if (t.includes('for each [pet] in your adventure area')) {
      cost -= delta * countCharsWithKeyword(player, 'Pet');
    } else if (t.includes('for each character that has a <treat>')) {
      cost -= delta * player.adventureSlots.filter((s) => s && s.treats > 0).length;
    } else if (t.includes('for each [sweetie belle] or [scootaloo]')) {
      cost -= delta * (countCharsWithKeyword(player, 'Sweetie Belle') + countCharsWithKeyword(player, 'Scootaloo'));
    } else if (t.includes('for each [apple bloom] or [scootaloo]')) {
      cost -= delta * (countCharsWithKeyword(player, 'Apple Bloom') + countCharsWithKeyword(player, 'Scootaloo'));
    } else if (t.includes('for each [apple bloom] or [sweetie belle]')) {
      cost -= delta * (countCharsWithKeyword(player, 'Apple Bloom') + countCharsWithKeyword(player, 'Sweetie Belle'));
    } else if (t.includes("any character in rival's adventure area and no character in your adventure area")) {
      if (countAdventureChars(rival) > 0 && countAdventureChars(player) === 0) cost -= delta;
    } else if (t.includes('no character in your adventure area')) {
      if (countAdventureChars(player) === 0) cost -= delta;
    } else if (t.includes('any [earth pony] in your adventure area')) {
      if (countCharsWithKeyword(player, 'Earth Pony') > 0) cost -= delta;
    } else if (t.includes('any [pet] in your adventure area')) {
      if (countCharsWithKeyword(player, 'Pet') > 0) cost -= delta;
    } else if (t.includes('any [applejack] in your retirement area')) {
      if (countRetirementMatches(player, 'Applejack') > 0) cost -= delta;
    } else if (t.includes('face-down scene in your scene area is turned up in this turn')) {
      if (player.sceneTurnedUpThisTurn) cost -= delta;
    }
  }

  if (card.subtype === 'item' && stripPreplanTail(card.rawEffectText).toLowerCase().includes('for each present')) {
    let presents = 0;
    for (const p of state.players) {
      for (const s of p.adventureSlots) {
        if (s) presents += s.presents.length;
      }
    }
    cost -= presents;
  }

  return Math.max(0, cost);
}

export function getEffectiveInspiration(
  char: CharacterInstance,
  slotIndex: 0 | 1 | 2,
  state: GameState,
  ownerIndex: 0 | 1
): number {
  const card = cardDB.getCardById(char.cardId);
  if (!card) return 0;
  const owner = state.players[ownerIndex];
  const rival = state.players[ownerIndex === 0 ? 1 : 0];
  const isOwnerTurn = state.activePlayer === ownerIndex;
  let insp = card.inspiration;

  for (const mod of char.modifiers) {
    insp += mod.inspirationDelta;
  }

  if (
    state.contact &&
    getContactSlotForPlayer(state, ownerIndex, state.contact.currentColumn) === slotIndex
  ) {
    insp += state.contact.columnBonus[ownerIndex];
  }

  // Self passive abilities (normalized)
  for (const eff of getNormalizedCharacterEffects(card)) {
    if (eff.type !== 'passive') continue;
    const t = eff.text.toLowerCase();
    // Skip triggered listeners ("When ...", "Each time ...", "At the end of ...") — they grant temporary modifiers on trigger, not continuous auras
    if (t.startsWith('when ') || t.startsWith('each time ') || t.startsWith('at the end of ')) continue;
    if (t.includes('in your turn') && !isOwnerTurn) continue;
    if (t.includes("in rival's turn") && isOwnerTurn) continue;

    if (t.includes('while this character is adorned with an item')) {
      const m = t.match(/\+(\d+)\s+inspiration/);
      if (m && char.adornedItems.length > 0) insp += parseInt(m[1], 10);
      continue;
    }
    if (
      t.includes('while there is any character adorned with item') &&
      owner.adventureSlots.some((s) => s && s.adornedItems.length > 0)
    ) {
      const m = t.match(/\+(\d+)\s+inspiration/);
      if (m) insp += parseInt(m[1], 10);
      continue;
    }
    if (t.includes('while there is any item in your retirement area') && countRetirementMatches(owner, 'item') > 0) {
      const m = t.match(/\+(\d+)\s+inspiration/);
      if (m) insp += parseInt(m[1], 10);
      continue;
    }
    if (t.includes('3 or more [pinkie pie] in your retirement area')) {
      if (countRetirementMatches(owner, 'Pinkie Pie') >= 3 && char.adornedItems.length > 0) insp += 3;
      continue;
    }
    // PR10: "as long as you have an untapped scene card, gain +2 inspiration"
    if (t.includes('gain +') && !t.includes('every unicorn')) {
      const m = t.match(/gain\s+\+(\d+)\s+inspiration/);
      if (m && checkConditionText(eff.text, state, ownerIndex, char)) {
        insp += parseInt(m[1], 10);
      }
      continue;
    }

    const isSelfBuffText =
      t.includes('this character gets') ||
      (t.includes('while this character') && t.includes('it gets'));
    if (!isSelfBuffText) continue;
    const plusMatch = t.match(/([+-]\d+)\s+inspiration/);
    if (!plusMatch) continue;
    const delta = parseInt(plusMatch[1], 10);

    if (t.includes('for each [pet]')) {
      insp += delta * countCharsWithKeyword(owner, 'Pet');
    } else if (t.includes('for each [earth pony]')) {
      insp += delta * countCharsWithKeyword(owner, 'Earth Pony');
    } else if (t.includes('for each [unicorn]')) {
      insp += delta * countCharsWithKeyword(owner, 'Unicorn');
    } else if (t.includes('for each [pegasus]')) {
      insp += delta * countCharsWithKeyword(owner, 'Pegasus');
    } else if (t.includes('for each [sweetie belle] or [scootaloo]')) {
      insp += delta * (countCharsWithKeyword(owner, 'Sweetie Belle') + countCharsWithKeyword(owner, 'Scootaloo'));
    } else if (t.includes('for each [apple bloom] or [scootaloo]')) {
      insp += delta * (countCharsWithKeyword(owner, 'Apple Bloom') + countCharsWithKeyword(owner, 'Scootaloo'));
    } else if (t.includes('for each [apple bloom] or [sweetie belle]')) {
      insp += delta * (countCharsWithKeyword(owner, 'Apple Bloom') + countCharsWithKeyword(owner, 'Sweetie Belle'));
    } else if (t.includes('for each character that has a <treat> in your and your rival')) {
      const ownerTreats = owner.adventureSlots.filter((s) => s && s.treats > 0).length;
      const rivalTreats = rival.adventureSlots.filter((s) => s && s.treats > 0).length;
      insp += delta * (ownerTreats + rivalTreats);
    } else if (t.includes('for each empty slot')) {
      insp += delta * owner.adventureSlots.filter((s) => s === null).length;
    } else if (t.includes('for each plan in your story area')) {
      insp += delta * owner.plans.length;
    } else if (t.includes('while this character has a <treat>')) {
      if (char.treats > 0) insp += delta;
    } else if (t.includes('adorned with an item')) {
      if (char.adornedItems.length > 0) insp += delta;
    } else if (checkConditionText(eff.text, state, ownerIndex, char)) {
      insp += delta;
    }
  }

  // Aura passives + Adorned Items across owner's Adventure Slots
  for (let i = 0; i < 3; i++) {
    const ally = owner.adventureSlots[i];
    if (!ally) continue;
    const allyCard = cardDB.getCardById(ally.cardId);
    if (!allyCard) continue;

    for (const eff of getNormalizedCharacterEffects(allyCard)) {
      if (eff.type !== 'passive') continue;
      const t = eff.text.toLowerCase();
      if (t.startsWith('when ') || t.startsWith('each time ') || t.startsWith('at the end of ')) continue;
      if (t.includes('in your turn') && !isOwnerTurn) continue;
      if (t.includes("in rival's turn") && isOwnerTurn) continue;

      if (t.includes('other characters in your adventure area get +1 inspiration') && ally.uid !== char.uid) {
        insp += 1;
      } else if (t.includes('all characters in your adventure area get +1 inspiration')) {
        if (checkConditionText(eff.text, state, ownerIndex, ally)) insp += 1;
      } else if (t.includes('each tapped character in your adventure area gets +1 inspiration') && char.tapped) {
        insp += 1;
      } else if (t.includes('each character that has a <treat> in your adventure area gets +1 inspiration') && char.treats > 0) {
        insp += 1;
      } else if (t.includes('each [pet] in your adventure area gets') && cardMatchesKeyword(card, 'Pet')) {
        const m = t.match(/\+(\d+)\s+inspiration/);
        if (m) insp += parseInt(m[1], 10);
      } else if (t.includes('every unicorn in your adventure area gains +1') && cardMatchesKeyword(card, 'Unicorn')) {
        insp += 1;
      } else if (
        t.includes('[sweetie belle] and [scootaloo] in your adventure area get +1 inspiration') &&
        (cardMatchesKeyword(card, 'Sweetie Belle') || cardMatchesKeyword(card, 'Scootaloo'))
      ) {
        insp += 1;
      }
    }

    for (const it of ally.adornedItems) {
      const itCard = cardDB.getCardById(it.cardId);
      if (!itCard) continue;
      const txt = stripPreplanTail(itCard.rawEffectText).replace(/\n/g, ' ').toLowerCase();

      if (ally.uid === char.uid) {
        const turnOk =
          (!txt.includes("in rival's turn") || !isOwnerTurn) &&
          (!txt.includes('in your turn') || isOwnerTurn);

        if (txt.includes('adorned character gets +2 inspiration') && turnOk) {
          if (!txt.includes('cost of force') && !txt.includes('while there is')) {
            insp += 2;
          } else if (txt.includes('cost of force of harmony 2 or less') && card.harmonyCost <= 2) {
            insp += 2;
          } else if (txt.includes('cost of force of harmony 4 or more') && card.harmonyCost >= 4) {
            insp += 2;
          } else if (txt.includes('untapped scene') && owner.sceneArea.some((s) => !s.tapped)) {
            insp += 2;
          } else if (txt.includes('event in your retirement') && countRetirementMatches(owner, 'event') > 0) {
            insp += 2;
          }
        } else if (txt.includes('adorned character gets +1 inspiration') && turnOk) {
          if (txt.includes('for each [party cart] in your retirement area')) {
            insp += 1 + countRetirementMatches(owner, 'Party Cart');
          } else if (!txt.includes('for each character')) {
            insp += 1;
          }
        } else if (txt.includes('adorned character gets +3 inspiration') && turnOk) {
          insp += 3;
        } else if (txt.includes('adorned character gets -1 inspiration')) {
          insp -= 1;
        }

        if (txt.includes('for each event in your retirement area in your turn') && isOwnerTurn) {
          insp += countRetirementMatches(owner, 'event');
        }
        if (txt.includes('for each character in your adventure area')) {
          insp += countAdventureChars(owner);
        }
        if (txt.includes('for each character in your and your rival')) {
          insp += countAdventureChars(owner) + countAdventureChars(rival);
        }
      } else {
        if (txt.includes('other characters in your adventure area get +1 inspiration')) {
          insp += 1;
        }
        if (txt.includes('characters next to adorned character get +1 inspiration') && Math.abs(i - slotIndex) === 1) {
          insp += 1;
        }
      }

      if (txt.includes('each character that has a present in your adventure area gets +2 inspiration') && char.presents.length > 0) {
        insp += 2;
      }
    }
  }

  // Rival debuff auras
  for (const enemy of rival.adventureSlots) {
    if (!enemy) continue;
    const eCard = cardDB.getCardById(enemy.cardId);
    if (!eCard) continue;
    for (const eff of getNormalizedCharacterEffects(eCard)) {
      if (eff.type !== 'passive') continue;
      const t = eff.text.toLowerCase();
      if (
        t.includes("all characters in rival's adventure area get -1 inspiration") &&
        checkConditionText(eff.text, state, ownerIndex === 0 ? 1 : 0, enemy)
      ) {
        insp -= 1;
      }
      if (t.includes("each character in rival's adventure area gets -1 inspiration") && enemy.treats > 0) {
        insp -= 1;
      }
      if (t.includes("each tapped character in rival's adventure area gets -1 inspiration") && char.tapped) {
        insp -= 1;
      }
    }
  }

  return Math.max(0, insp);
}

export function drawCards(state: GameState, playerIndex: 0 | 1, count: number): number {
  const player = state.players[playerIndex];
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (player.mainDeck.length === 0) {
      if (state.winnerIndex === null) {
        const winner: 0 | 1 = playerIndex === 0 ? 1 : 0;
        state.winnerIndex = winner;
        state.winReason = `${player.name} attempted to draw from an empty Main Deck.`;
        state.phase = 'GAME_OVER';
        appendLog(state, winner, state.winReason, 'victory');
      }
      break;
    }
    const top = player.mainDeck.shift()!;
    player.hand.push(top);
    drawn++;
  }
  return drawn;
}

export function discardCardAtIndex(
  state: GameState,
  playerIndex: 0 | 1,
  handIndex: number,
  firedIds: Set<string> = new Set(),
  triggerAbilities = true
): string | null {
  const player = state.players[playerIndex];
  if (handIndex < 0 || handIndex >= player.hand.length) return null;
  const [removed] = player.hand.splice(handIndex, 1);
  player.retirementArea.push(removed);
  const c = cardDB.getCardById(removed);
  appendLog(state, playerIndex, `${player.name} discarded ${c?.name ?? 'card'}.`, 'effect');
  if (triggerAbilities) {
    emitGameEvent(state, 'ON_CARD_DISCARDED', { actorIndex: playerIndex, cardId: removed }, firedIds);
  }
  return removed;
}

export function applyInspirationModifier(
  state: GameState,
  targetOwner: 0 | 1,
  targetSlot: 0 | 1 | 2,
  delta: number,
  sourceName: string,
  expiresAt: 'END_OF_TURN' | 'END_OF_CONTACT' | 'PERMANENT' = 'END_OF_TURN',
  firedIds: Set<string> = new Set()
): boolean {
  const ch = state.players[targetOwner].adventureSlots[targetSlot];
  if (!ch) return false;
  ch.modifiers.push({
    id: makeUid('mod'),
    inspirationDelta: delta,
    expiresAt,
    sourceCardName: sourceName,
  });
  if (delta < 0) {
    emitGameEvent(state, 'ON_RIVAL_INSPO_REDUCED', { victimOwner: targetOwner, slotIndex: targetSlot, delta }, firedIds);
  }
  return true;
}

export function grantActivatedAbilityToChar(
  char: CharacterInstance,
  ability: Omit<GrantedActivatedAbility, 'id'>
): void {
  if (!char.grantedActivatedAbilities) {
    char.grantedActivatedAbilities = [];
  }
  char.grantedActivatedAbilities.push({
    id: makeUid('ga'),
    ...ability,
    used: false,
  });
}

export function retireCharacterAtSlot(
  state: GameState,
  ownerIndex: 0 | 1,
  slotIndex: 0 | 1 | 2,
  reason: 'contact' | 'effect',
  firedIds: Set<string> = new Set(),
  sourceSubtype?: KayouCard['subtype']
): boolean {
  const owner = state.players[ownerIndex];
  const rivalIndex: 0 | 1 = ownerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const char = owner.adventureSlots[slotIndex];
  if (!char) return false;
  const card = cardDB.getCardById(char.cardId);

  if (reason === 'contact') {
    if (
      owner.preventContactRetireThisTurn ||
      owner.preventAllContactRetireThisTurn ||
      rival.preventAllContactRetireThisTurn
    ) {
      return false;
    }
    if (char.modifiers.some((m) => m.cannotRetireInContact)) return false;
    if (
      card &&
      getNormalizedCharacterEffects(card).some(
        (e) =>
          e.type === 'passive' &&
          e.text.toLowerCase().includes("this character won't retire in contact") &&
          checkConditionText(e.text, state, ownerIndex, char)
      )
    ) {
      appendLog(state, ownerIndex, `${card.name}'s passive ability prevented Retirement in Contact.`, 'effect');
      return false;
    }

    // Check replacement Items (Soda, Funny Glasses, Pinkie's Tent, Rarity's Tent)
    const replaceIdx = char.adornedItems.findIndex((it) => {
      const ic = cardDB.getCardById(it.cardId);
      const t = ic?.rawEffectText.toLowerCase() ?? '';
      return (t.includes('move this item to') || t.includes('if adorned character would retire')) && t.includes('instead');
    });
    if (replaceIdx >= 0) {
      const [sacrificed] = char.adornedItems.splice(replaceIdx, 1);
      const ic = cardDB.getCardById(sacrificed.cardId);
      owner.retirementArea.push(sacrificed.cardId);
      appendLog(state, ownerIndex, `${card?.name ?? 'Character'} was saved by ${ic?.name ?? 'Item'}!`, 'effect');
      emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex, itemCardId: sacrificed.cardId }, firedIds);
      if (ic?.rawEffectText.toLowerCase().includes('choose 1 character in rival')) {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_CHARACTER_PICK',
          playerIndex: ownerIndex,
          sourceCardId: ic.id,
          sourceCardName: ic.name,
          payload: {
            targetOwner: rivalIndex,
            clause: 'character',
            delta: -2,
            prompt: `${ic.name}: Choose 1 Rival Character for -2 Inspiration`,
          },
        });
      } else if (ic?.rawEffectText.toLowerCase().includes('choose 1 character in your adventure area')) {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_CHARACTER_PICK',
          playerIndex: ownerIndex,
          sourceCardId: ic.id,
          sourceCardName: ic.name,
          payload: {
            targetOwner: ownerIndex,
            clause: 'character',
            delta: 3,
            prompt: `${ic.name}: Choose 1 Ally Character for +3 Inspiration`,
          },
        });
      }
      return false;
    }

    // BP04-GR12 Mage Meadowbrook replacement: "If other Character in your Adventure Area would Retire in Contact, move that Character to your Hand instead."
    const protectorAlly = owner.adventureSlots.find((ally) => {
      if (!ally || ally.uid === char.uid) return false;
      const ac = cardDB.getCardById(ally.cardId);
      return Boolean(
        ac &&
          getNormalizedCharacterEffects(ac).some(
            (e) =>
              e.type === 'passive' &&
              e.text.toLowerCase().includes('other character in your adventure area would retire in contact, move that character to your hand instead')
          )
      );
    });
    if (protectorAlly) {
      for (const it of char.adornedItems) {
        owner.retirementArea.push(it.cardId);
        emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex, itemCardId: it.cardId }, firedIds);
      }
      owner.adventureSlots[slotIndex] = null;
      owner.hand.push(char.cardId);
      const protName = cardDB.getCardById(protectorAlly.cardId)?.name ?? 'Mage Meadowbrook';
      appendLog(
        state,
        ownerIndex,
        `${protName} saved ${card?.name ?? 'Character'} in Contact — moved back to Hand instead of Retirement!`,
        'effect'
      );
      return false;
    }
  } else {
    if (
      sourceSubtype === 'event' &&
      card &&
      getNormalizedCharacterEffects(card).some(
        (e) =>
          e.type === 'passive' &&
          e.text.toLowerCase().includes("this character won't retire by effects of events") &&
          checkConditionText(e.text, state, ownerIndex, char)
      )
    ) {
      appendLog(state, ownerIndex, `${card.name}'s passive ability prevented Retirement by Event effect.`, 'effect');
      return false;
    }
    // Check replacement Items protecting against ANY Retirement (e.g., BP04-SPR28 Rarity's Tent, BP03-SPR24 Pinkie's Tent)
    const tentIdx = char.adornedItems.findIndex((it) => {
      const ic = cardDB.getCardById(it.cardId);
      const t = ic?.rawEffectText.toLowerCase() ?? '';
      return (
        (t.includes('if adorned character would retire') || t.includes('when adorned character retires,')) &&
        !t.includes('retires in contact') &&
        !t.includes('retire in contact') &&
        t.includes('instead')
      );
    });
    if (tentIdx >= 0) {
      const [sacrificed] = char.adornedItems.splice(tentIdx, 1);
      const ic = cardDB.getCardById(sacrificed.cardId);
      owner.retirementArea.push(sacrificed.cardId);
      appendLog(state, ownerIndex, `${card?.name ?? 'Character'} was saved by ${ic?.name ?? 'Item'}!`, 'effect');
      emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex, itemCardId: sacrificed.cardId }, firedIds);
      if (ic?.rawEffectText.toLowerCase().includes("in rival's adventure area")) {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_CHARACTER_PICK',
          playerIndex: ownerIndex,
          sourceCardId: ic?.id,
          sourceCardName: ic?.name,
          payload: {
            targetOwner: rivalIndex,
            clause: 'character',
            delta: -2,
            prompt: `${ic?.name}: Choose 1 Rival Character for -2 Inspiration`,
          },
        });
      } else {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_CHARACTER_PICK',
          playerIndex: ownerIndex,
          sourceCardId: ic?.id,
          sourceCardName: ic?.name,
          payload: {
            targetOwner: ownerIndex,
            clause: 'character',
            delta: 3,
            prompt: `${ic?.name}: Choose 1 Ally Character for +3 Inspiration`,
          },
        });
      }
      return false;
    }
  }

  // Snapshot Presents before clearing slot (needed for BP04-CR09 Farewell)
  const savedPresents = [...char.presents];
  const savedItems = [...char.adornedItems];

  // Move adorned items + character to Retirement
  for (const it of savedItems) {
    owner.retirementArea.push(it.cardId);
    emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex, itemCardId: it.cardId }, firedIds);
  }
  owner.adventureSlots[slotIndex] = null;
  owner.retirementArea.push(char.cardId);
  appendLog(state, ownerIndex, `${card?.name ?? 'Character'} retired from Slot ${slotIndex + 1}.`, 'contact');

  // Trigger Farewell effects on character + adorned items
  if (card) {
    for (const eff of getNormalizedCharacterEffects(card)) {
      if (eff.type === 'farewell') {
        enqueueTextInstructions(eff.text, state, ownerIndex, {
          sourceCard: card,
          selfChar: char,
          savedPresents,
          firedIds,
        });
      }
    }
  }
  for (const it of savedItems) {
    const ic = cardDB.getCardById(it.cardId);
    if (ic?.rawEffectText.toLowerCase().includes('{farewell}')) {
      const fMatch = ic.rawEffectText.match(/\{Farewell\}\s*([^"]+)/i);
      enqueueTextInstructions(fMatch ? fMatch[1] : ic.rawEffectText, state, ownerIndex, {
        sourceCard: ic,
        selfChar: char,
        savedPresents,
        firedIds,
      });
    }
    if (
      reason === 'contact' &&
      (ic?.rawEffectText.toLowerCase().includes('cure for poison joke') || ic?.name === 'Cure for Poison Joke')
    ) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex: ownerIndex,
        sourceCardId: ic.id,
        sourceCardName: ic.name,
        payload: {
          targetOwner: ownerIndex,
          clause: 'character',
          delta: 3,
          prompt: `${ic.name}: Choose 1 Ally Character for +3 Inspiration`,
        },
      });
    }
  }

  emitGameEvent(
    state,
    'ON_CHARACTER_RETIRED',
    { ownerIndex, reason, slotIndex, charUid: char.uid, retiredCardId: char.cardId },
    firedIds
  );
  return true;
}

export type GameTriggerEvent =
  | 'ON_CHARACTER_ENTERED'
  | 'ON_EVENT_RESOLVED'
  | 'ON_ITEM_ADORNED'
  | 'ON_ITEM_RETIRED'
  | 'ON_CHARACTER_MOVED'
  | 'ON_CHARACTER_RETIRED'
  | 'ON_CARD_DISCARDED'
  | 'ON_TREAT_PLACED'
  | 'ON_TREAT_REMOVED'
  | 'ON_PRESENT_UNWRAPPED'
  | 'ON_SCENE_UNTAPPED'
  | 'ON_INTERVENE_PLAN'
  | 'ON_PLAN_REMOVED'
  | 'ON_PREPLAN_TRIGGERED'
  | 'ON_EVENT_TO_HAND_FROM_RETIREMENT'
  | 'ON_RIVAL_INSPO_REDUCED'
  | 'ON_END_OF_TURN';

/**
 * Centralized loop-safe Event/Trigger Dispatcher across Characters and Adorned Items.
 */
export function emitGameEvent(
  state: GameState,
  event: GameTriggerEvent,
  payload: Record<string, unknown>,
  firedIds: Set<string> = new Set(),
  depth = 0
): void {
  if (depth > 10) return;
  const once = (key: string): boolean => {
    if (firedIds.has(key)) return false;
    firedIds.add(key);
    return true;
  };

  if (event === 'ON_CHARACTER_ENTERED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const newChar = payload.char as CharacterInstance;
    const fromHand = payload.fromHand !== false;
    const owner = state.players[ownerIdx];
    for (const ally of owner.adventureSlots) {
      if (!ally || ally.uid === newChar.uid) continue;
      const ac = cardDB.getCardById(ally.cardId);
      if (
        fromHand &&
        ac &&
        getNormalizedCharacterEffects(ac).some((e) => e.type === 'passive' && e.text.includes("Fluttershy's Present"))
      ) {
        if (once(`enter-flut-${ally.uid}-${newChar.uid}`)) {
          newChar.presents.push("Fluttershy's Present");
          appendLog(state, ownerIdx, `${ac.name} delivered a Fluttershy's Present!`, 'effect');
        }
      }
    }
  } else if (event === 'ON_EVENT_RESOLVED') {
    const casterIdx = payload.playerIndex as 0 | 1;
    const caster = state.players[casterIdx];
    for (const s of caster.adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (sc && getNormalizedCharacterEffects(sc).some((e) => e.type === 'passive' && e.text.toLowerCase().includes('when you use an event'))) {
        if (once(`ev-res-${s.uid}-${state.actionCount}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
        }
      }
    }
  } else if (event === 'ON_ITEM_ADORNED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const targetChar = payload.targetChar as CharacterInstance;
    const owner = state.players[ownerIdx];
    for (const s of owner.adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (!sc) continue;
      for (const eff of getNormalizedCharacterEffects(sc)) {
        if (eff.type !== 'passive') continue;
        const t = eff.text.toLowerCase();
        if (t.includes('when you adorn a character with an item from hand')) {
          if (t.includes("<pinkie pie's present>") && once(`adorn-pres-${s.uid}-${targetChar.uid}`)) {
            targetChar.presents.push("Pinkie Pie's Present");
            appendLog(state, ownerIdx, `${sc.name} placed <Pinkie Pie's Present> on ${cardDB.getCardById(targetChar.cardId)?.name}!`, 'effect');
          } else if (t.includes('+1 inspiration') && once(`adorn-buff-${s.uid}-${state.actionCount}`)) {
            s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
          }
        } else if (t.includes('when you adorn this character with an item played from hand') && s.uid === targetChar.uid) {
          if (once(`adorn-untap-${s.uid}-${state.actionCount}`)) {
            s.tapped = false;
            appendLog(state, ownerIdx, `${sc.name} untapped from Item adornment!`, 'effect');
          }
        }
      }
    }
  } else if (event === 'ON_ITEM_RETIRED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const owner = state.players[ownerIdx];
    for (const s of owner.adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (sc && getNormalizedCharacterEffects(sc).some((e) => e.type === 'passive' && e.text.toLowerCase().includes('adorning item in your adventure area is moved to retirement'))) {
        if (once(`ahuizotl-${s.uid}-${state.actionCount}-${payload.itemCardId}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 2, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
          appendLog(state, ownerIdx, `${sc.name} gained +2 Inspiration from retired Item!`, 'effect');
        }
      }
    }
  } else if (event === 'ON_CHARACTER_MOVED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const movedChar = payload.char as CharacterInstance | undefined;
    const owner = state.players[ownerIdx];
    for (const s of owner.adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (sc) {
        for (const eff of getNormalizedCharacterEffects(sc)) {
          if (eff.type !== 'passive') continue;
          const t = eff.text.toLowerCase();
          if (t.includes('moves or switches positions')) {
            if (t.includes('draw 1 card') && once(`move-draw-${s.uid}-${state.actionCount}`)) {
              drawCards(state, ownerIdx, 1);
              appendLog(state, ownerIdx, `${sc.name} triggered: drew 1 card on Move!`, 'effect');
            } else if (
              t.includes('when this character moves or switches positions') &&
              movedChar &&
              s.uid === movedChar.uid &&
              t.includes('+2 inspiration')
            ) {
              const firstMoveKey = `BP02-CR11 First Move T${state.turnNumber}`;
              const alreadyTriggeredThisTurn = s.modifiers.some((m) => m.sourceCardName === firstMoveKey);
              if (!alreadyTriggeredThisTurn && once(`move-self2-${s.uid}-${state.turnNumber}`)) {
                s.modifiers.push({
                  id: makeUid('mod'),
                  inspirationDelta: 2,
                  expiresAt: 'END_OF_TURN',
                  sourceCardName: firstMoveKey,
                });
                appendLog(state, ownerIdx, `${sc.name} gained +2 Inspiration on first Move this turn!`, 'effect');
              }
            } else if (t.includes('+1 inspiration') && once(`move-buff-${s.uid}-${state.actionCount}`)) {
              s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
            }
          }
        }
      }
      if (movedChar && s.uid === movedChar.uid) {
        for (const it of s.adornedItems) {
          const ic = cardDB.getCardById(it.cardId);
          if (ic?.rawEffectText.toLowerCase().includes('moves or switches positions')) {
            if (once(`anemometer-${it.uid}-${state.actionCount}`)) {
              s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 2, expiresAt: 'END_OF_TURN', sourceCardName: ic.name });
              appendLog(state, ownerIdx, `${ic.name} boosted ${sc?.name} by +2 Inspiration on Move!`, 'effect');
            }
          }
        }
      }
    }
  } else if (event === 'ON_CARD_DISCARDED') {
    const actorIdx = payload.actorIndex as 0 | 1;
    const rivalIdx: 0 | 1 = actorIdx === 0 ? 1 : 0;
    for (const s of state.players[actorIdx].adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (
        sc &&
        getNormalizedCharacterEffects(sc).some(
          (e) => e.type === 'passive' && e.text.toLowerCase().includes('each time you discard a card')
        )
      ) {
        if (once(`disc-char-${s.uid}-${state.actionCount}-${payload.cardId}-${s.modifiers.length}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
          appendLog(state, actorIdx, `${sc.name} gained +1 Inspiration from discard!`, 'effect');
        }
      }
      for (const it of s.adornedItems) {
        const ic = cardDB.getCardById(it.cardId);
        if (ic?.rawEffectText.toLowerCase().includes('each time you discard a card') && once(`amulet-${it.uid}-${state.actionCount}-${payload.cardId}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: ic.name });
        }
      }
    }
    for (const s of state.players[rivalIdx].adventureSlots) {
      if (!s) continue;
      for (const it of s.adornedItems) {
        const ic = cardDB.getCardById(it.cardId);
        if (ic?.rawEffectText.toLowerCase().includes('each time rival discards a card') && once(`emblem-${it.uid}-${state.actionCount}-${payload.cardId}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: ic.name });
        }
      }
    }
  } else if (event === 'ON_TREAT_PLACED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const char = payload.char as CharacterInstance;
    const charCard = cardDB.getCardById(char.cardId);
    if (charCard) {
      for (const eff of getNormalizedCharacterEffects(charCard)) {
        if (eff.type === 'passive' && eff.text.toLowerCase().includes('when a <treat> is put on this character')) {
          const dm = eff.text.toLowerCase().match(/\+(\d+)\s+inspiration/);
          const treatDelta = dm ? parseInt(dm[1], 10) : 1;
          if (once(`treat-char-${char.uid}-${state.actionCount}`)) {
            char.modifiers.push({ id: makeUid('mod'), inspirationDelta: treatDelta, expiresAt: 'END_OF_TURN', sourceCardName: charCard.name });
            appendLog(state, ownerIdx, `${charCard.name} gained +${treatDelta} Inspiration from receiving <Treat>!`, 'effect');
          }
        }
      }
    }
    for (const it of char.adornedItems) {
      const ic = cardDB.getCardById(it.cardId);
      if (ic?.rawEffectText.toLowerCase().includes('when a <treat> is put on this character') && once(`candybowl-${it.uid}-${state.actionCount}`)) {
        char.modifiers.push({ id: makeUid('mod'), inspirationDelta: 2, expiresAt: 'END_OF_TURN', sourceCardName: ic.name });
      }
    }
    void ownerIdx;
  } else if (event === 'ON_TREAT_REMOVED') {
    const char = payload.char as CharacterInstance | undefined;
    if (char) {
      const charCard = cardDB.getCardById(char.cardId);
      if (charCard) {
        for (const eff of getNormalizedCharacterEffects(charCard)) {
          if (eff.type === 'passive' && eff.text.toLowerCase().includes('when a <treat> on this character is removed')) {
            if (once(`treat-rem-${char.uid}-${state.actionCount}`)) {
              char.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: charCard.name });
              appendLog(state, char.ownerIndex, `${charCard.name} gained +1 Inspiration when <Treat> was removed!`, 'effect');
            }
          }
        }
      }
    }
  } else if (event === 'ON_PRESENT_UNWRAPPED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const targetChar = payload.char as CharacterInstance | null;
    const targetCard = targetChar ? cardDB.getCardById(targetChar.cardId) : undefined;
    const owner = state.players[ownerIdx];
    for (const s of owner.adventureSlots) {
      if (!s) continue;
      const c = cardDB.getCardById(s.cardId);
      if (!c) continue;
      for (const eff of getNormalizedCharacterEffects(c)) {
        if (eff.type !== 'passive') continue;
        const t = eff.text.toLowerCase();
        if (!t.includes('unwrapped')) continue;
        if (t.includes('on this character') && targetChar?.uid !== s.uid) continue;
        if (t.includes('on your [earth pony]') && !cardMatchesKeyword(targetCard, 'Earth Pony')) continue;
        if (t.includes('on your [pegasus]') && !cardMatchesKeyword(targetCard, 'Pegasus')) continue;
        if (t.includes('on your [unicorn]') && !cardMatchesKeyword(targetCard, 'Unicorn')) continue;
        if (!once(`unwrap-${s.uid}-${state.actionCount}-${targetChar?.uid ?? 'x'}`)) continue;

        if (t.includes('choose 1 character in your adventure area')) {
          const delta = t.includes('+2') ? 2 : 1;
          enqueueEffectStep(state, {
            id: makeUid('step'),
            type: 'TARGET_CHARACTER_PICK',
            playerIndex: ownerIdx,
            sourceCardId: c.id,
            sourceCardName: c.name,
            payload: {
              targetOwner: ownerIdx,
              clause: 'character',
              delta,
              prompt: `${c.name}: Choose 1 Ally Character for +${delta} Inspiration`,
            },
          });
        } else {
          s.modifiers.push({
            id: makeUid('mod'),
            inspirationDelta: t.includes('+2') ? 2 : 1,
            expiresAt: 'END_OF_TURN',
            sourceCardName: c.name,
          });
        }
      }
    }
  } else if (event === 'ON_SCENE_UNTAPPED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    for (const s of state.players[ownerIdx].adventureSlots) {
      if (!s) continue;
      const c = cardDB.getCardById(s.cardId);
      if (c && getNormalizedCharacterEffects(c).some((e) => e.type === 'passive' && e.text.toLowerCase().includes('untap scene in your scene area'))) {
        if (once(`untap-sc-${s.uid}-${state.actionCount}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: c.name });
        }
      }
    }
  } else if (event === 'ON_RIVAL_INSPO_REDUCED') {
    const victimIdx = payload.victimOwner as 0 | 1;
    const beneficiaryIdx: 0 | 1 = victimIdx === 0 ? 1 : 0;
    for (const s of state.players[beneficiaryIdx].adventureSlots) {
      if (!s) continue;
      const c = cardDB.getCardById(s.cardId);
      if (
        c &&
        getNormalizedCharacterEffects(c).some(
          (e) => e.type === 'passive' && e.text.toLowerCase().includes("character in rival's adventure area has its inspiration reduced")
        )
      ) {
        if (once(`rar-reduce-${s.uid}-${state.actionCount}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: c.name });
        }
      }
    }
  } else if (event === 'ON_CHARACTER_RETIRED') {
    const victimIdx = payload.ownerIndex as 0 | 1;
    const rivalIdx: 0 | 1 = victimIdx === 0 ? 1 : 0;
    const reason = payload.reason as 'contact' | 'effect';
    if (reason === 'contact') {
      const retiredCard = payload.retiredCardId ? cardDB.getCardById(payload.retiredCardId as string) : undefined;
      if (state.players[victimIdx].drawOnContactRetireThisTurn) {
        drawCards(state, victimIdx, 1);
      }
      if (state.players[rivalIdx].drawOnRivalContactRetireThisTurn) {
        drawCards(state, rivalIdx, 1);
      }
      for (const pIdx of [0, 1] as const) {
        for (const s of state.players[pIdx].adventureSlots) {
          if (!s) continue;
          const sc = cardDB.getCardById(s.cardId);
          if (!sc) continue;
          if (
            getNormalizedCharacterEffects(sc).some(
              (e) => e.type === 'passive' && e.text.toLowerCase().includes('each time a character retires in contact')
            )
          ) {
            if (once(`retire-contact-buff-${s.uid}-${payload.charUid}`)) {
              s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
            }
          }
          if (
            pIdx === victimIdx &&
            retiredCard &&
            cardMatchesKeyword(retiredCard, 'Pet') &&
            getNormalizedCharacterEffects(sc).some(
              (e) =>
                e.type === 'passive' &&
                e.text.toLowerCase().includes('when a [pet] in your adventure area retires in contact')
            )
          ) {
            if (once(`retire-pet-buff-${s.uid}-${payload.charUid}`)) {
              s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
              appendLog(state, pIdx, `${sc.name} gained +1 Inspiration when [Pet] retired in Contact!`, 'effect');
            }
          }
        }
      }
    }
  } else if (event === 'ON_INTERVENE_PLAN') {
    const actorIdx = payload.playerIndex as 0 | 1;
    const myChar = payload.char as CharacterInstance | undefined;
    if (myChar) {
      const myCard = cardDB.getCardById(myChar.cardId);
      if (myCard) {
        for (const eff of getNormalizedCharacterEffects(myCard)) {
          const lower = eff.text.toLowerCase();
          if (eff.type === 'passive' && (lower.includes('intervenes the plan') || lower.includes("interferes with rival's plan"))) {
            enqueueTextInstructions(eff.text, state, actorIdx, {
              sourceCard: myCard,
              selfChar: myChar,
              firedIds,
              depth: depth + 1,
            });
          }
        }
      }
    }
  } else if (event === 'ON_PLAN_REMOVED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    for (const s of state.players[ownerIdx].adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (sc && getNormalizedCharacterEffects(sc).some((e) => e.type === 'passive' && e.text.toLowerCase().includes('when your plan is removed'))) {
        if (once(`plan-rem-${s.uid}-${state.actionCount}-${payload.planUid ?? 'x'}`)) {
          s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 1, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
          appendLog(state, ownerIdx, `${sc.name} gained +1 Inspiration when your Plan was Removed!`, 'effect');
        }
      }
    }
  } else if (event === 'ON_PREPLAN_TRIGGERED') {
    const ownerIdx = payload.ownerIndex as 0 | 1;
    const planCard = payload.planCard as KayouCard | undefined;
    for (const s of state.players[ownerIdx].adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (!sc) continue;
      for (const eff of getNormalizedCharacterEffects(sc)) {
        const lower = eff.text.toLowerCase();
        if (eff.type === 'passive' && lower.includes('when you trigger pre-plan effect')) {
          if (once(`pp-trig-${s.uid}-${state.actionCount}-${planCard?.id ?? 'x'}`)) {
            s.modifiers.push({ id: makeUid('mod'), inspirationDelta: 3, expiresAt: 'END_OF_TURN', sourceCardName: sc.name });
            appendLog(state, ownerIdx, `${sc.name} gained +3 Inspiration from triggered Pre-plan!`, 'effect');
            if (lower.includes('star swirl the bearded') && cardMatchesKeyword(planCard, 'Star Swirl the Bearded')) {
              drawCards(state, ownerIdx, 1);
              appendLog(state, ownerIdx, `${sc.name} drew 1 card because Pre-plan was [Star Swirl the Bearded]!`, 'effect');
            }
          }
        }
      }
    }
  } else if (event === 'ON_EVENT_TO_HAND_FROM_RETIREMENT') {
    const actorIdx = payload.playerIndex as 0 | 1;
    for (const s of state.players[actorIdx].adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (sc && getNormalizedCharacterEffects(sc).some((e) => e.type === 'passive' && e.text.toLowerCase().includes('add an event to hand from retirement'))) {
        if (once(`starswirl-${s.uid}-${state.actionCount}`)) {
          enqueueEffectStep(state, {
            id: makeUid('step'),
            type: 'TARGET_CHARACTER_PICK',
            playerIndex: actorIdx,
            sourceCardId: sc.id,
            sourceCardName: sc.name,
            payload: {
              targetOwner: actorIdx,
              clause: 'character',
              delta: 2,
              prompt: `${sc.name}: Choose 1 Character for +2 Inspiration`,
            },
          });
        }
      }
    }
  } else if (event === 'ON_END_OF_TURN') {
    const actorIdx = payload.playerIndex as 0 | 1;
    const actor = state.players[actorIdx];
    for (const s of actor.adventureSlots) {
      if (!s) continue;
      const sc = cardDB.getCardById(s.cardId);
      if (
        sc &&
        getNormalizedCharacterEffects(sc).some(
          (e) => e.type === 'passive' && e.text.toLowerCase().includes('at the end of your turn') && e.text.toLowerCase().includes('[gummy]')
        )
      ) {
        if (countCharsWithKeyword(actor, 'Gummy') > 0 && once(`eot-gummy-${s.uid}-${state.turnNumber}`)) {
          drawCards(state, actorIdx, 1);
          appendLog(state, actorIdx, `${sc.name} end-of-turn ability drew 1 card!`, 'effect');
        }
      }
    }
  }
}

/**
 * Evaluates whether a Plan card with a Pre-plan effect can legally activate when intervened.
 * Checks Rival's Pre-plan suppression flag, printed conditions, discard costs, empty slot requirements,
 * and legal targets (before the Plan card enters Retirement Area).
 */
export function getPreplanAvailability(
  planCard: KayouCard | undefined,
  state: GameState,
  defenderIndex: 0 | 1
): PreplanAvailability {
  const empty: PreplanAvailability = {
    hasPreplan: false,
    canActivate: false,
    costLabel: '',
    effectText: '',
    blockedReason: null,
    isSelfSummon: false,
    isSelfAdorn: false,
    isUnconditionalEvent: false,
  };
  if (!planCard) return empty;
  const pp = getCardPreplanEntry(planCard);
  if (!pp) return empty;

  const defender = state.players[defenderIndex];
  const attackerIdx: 0 | 1 = defenderIndex === 0 ? 1 : 0;
  const attacker = state.players[attackerIdx];

  const costLower = (pp.cost || '').toLowerCase();
  const bodyRaw = pp.text.replace(/\n/g, ' ').trim();
  const bodyLower = bodyRaw.toLowerCase();
  const requiresDiscardCost = costLower.includes('discard') || /^discard\s+1\s+card\b/.test(bodyLower);
  const ppBodyNoCost = requiresDiscardCost
    ? bodyRaw.replace(/^discard\s+1\s+card[,.]?\s*/i, '').trim()
    : bodyRaw;
  const ppLower = ppBodyNoCost.toLowerCase();

  const isSelfSummon = planCard.subtype === 'character' && ppLower.includes('move this character to adventure area');
  const isSelfAdorn = planCard.subtype === 'item' && ppLower.includes('adorn') && ppLower.includes('character');
  const hasExplicitCondition = ppLower.startsWith('if ') || ppLower.includes('only use when ');
  const isUnconditionalEvent = planCard.subtype === 'event' && !hasExplicitCondition && !requiresDiscardCost;

  const costLabel = requiresDiscardCost ? 'Discard 1 card' : pp.cost ? pp.cost : 'Free';

  if (attacker.returnRemovedPlanToHandInsteadOfPreplan) {
    return {
      hasPreplan: true,
      canActivate: false,
      costLabel,
      effectText: bodyRaw,
      blockedReason: 'Pre-plan suppressed by Rival effect (Arrange the Bookshelf).',
      isSelfSummon,
      isSelfAdorn,
      isUnconditionalEvent,
    };
  }

  if (requiresDiscardCost && defender.hand.length === 0) {
    return {
      hasPreplan: true,
      canActivate: false,
      costLabel,
      effectText: bodyRaw,
      blockedReason: 'Requires 1 card in Hand to discard.',
      isSelfSummon,
      isSelfAdorn,
      isUnconditionalEvent,
    };
  }

  if (hasExplicitCondition && !checkConditionText(ppBodyNoCost, state, defenderIndex)) {
    return {
      hasPreplan: true,
      canActivate: false,
      costLabel,
      effectText: bodyRaw,
      blockedReason: 'Pre-plan condition is not met.',
      isSelfSummon,
      isSelfAdorn,
      isUnconditionalEvent,
    };
  }

  if (isSelfSummon && !defender.adventureSlots.some((s) => s === null)) {
    return {
      hasPreplan: true,
      canActivate: false,
      costLabel,
      effectText: bodyRaw,
      blockedReason: 'Adventure Area has no empty Lane to summon this Character.',
      isSelfSummon,
      isSelfAdorn,
      isUnconditionalEvent,
    };
  }

  if (isSelfAdorn && !defender.adventureSlots.some(Boolean)) {
    return {
      hasPreplan: true,
      canActivate: false,
      costLabel,
      effectText: bodyRaw,
      blockedReason: 'No Character in your Adventure Area to adorn.',
      isSelfSummon,
      isSelfAdorn,
      isUnconditionalEvent,
    };
  }

  // Target validation for Character Pre-plan cards
  if (planCard.subtype === 'character') {
    if (ppLower.includes('choose 2 characters in your adventure area') && countAdventureChars(defender) < 2) {
      return {
        hasPreplan: true,
        canActivate: false,
        costLabel,
        effectText: bodyRaw,
        blockedReason: 'Requires at least 2 Characters in your Adventure Area.',
        isSelfSummon,
        isSelfAdorn,
        isUnconditionalEvent,
      };
    }

    const allyCharMatch = ppLower.match(/choose 1\s*([^.,\n]+?)\s+in your adventure area/);
    if (allyCharMatch) {
      const clause = allyCharMatch[1].trim();
      const hasAlly = ([0, 1, 2] as const).some((idx) => {
        const ch = defender.adventureSlots[idx];
        return Boolean(ch && slotMatchesTargetClause(clause, ch, idx, state, defenderIndex));
      });
      if (!hasAlly) {
        return {
          hasPreplan: true,
          canActivate: false,
          costLabel,
          effectText: bodyRaw,
          blockedReason: `No valid ${clause} in your Adventure Area.`,
          isSelfSummon,
          isSelfAdorn,
          isUnconditionalEvent,
        };
      }
    }

    const rivalCharMatch = ppLower.match(/choose 1\s*([^.,\n]+?)\s+in rival's adventure area/);
    if (rivalCharMatch) {
      const clause = rivalCharMatch[1].trim();
      const hasRival = ([0, 1, 2] as const).some((idx) => {
        const ch = attacker.adventureSlots[idx];
        return Boolean(ch && slotMatchesTargetClause(clause, ch, idx, state, attackerIdx));
      });
      if (!hasRival) {
        return {
          hasPreplan: true,
          canActivate: false,
          costLabel,
          effectText: bodyRaw,
          blockedReason: `No valid target (${clause}) in Rival's Adventure Area.`,
          isSelfSummon,
          isSelfAdorn,
          isUnconditionalEvent,
        };
      }
    }

    if (ppLower.includes('in your retirement area, add it to hand')) {
      const retMatches = getMatchingRetirementIndices(ppLower, defender, false);
      // BP03-U13 Spike discards 1 card as cost BEFORE picking 1 Event from Retirement Area,
      // so discarding an Event from Hand also makes Retirement recovery legal.
      const canDiscardEventToRet =
        requiresDiscardCost &&
        ppLower.includes('1 event') &&
        defender.hand.some((cid) => cardDB.getCardById(cid)?.subtype === 'event');
      if (retMatches.length === 0 && !canDiscardEventToRet) {
        return {
          hasPreplan: true,
          canActivate: false,
          costLabel,
          effectText: bodyRaw,
          blockedReason: 'No matching card in your Retirement Area.',
          isSelfSummon,
          isSelfAdorn,
          isUnconditionalEvent,
        };
      }
    }

    if (ppLower.includes('choose 1 face-down scene in your scene area')) {
      if (!defender.sceneArea.some((sc) => !sc.faceUp)) {
        return {
          hasPreplan: true,
          canActivate: false,
          costLabel,
          effectText: bodyRaw,
          blockedReason: 'No face-down Scene in your Scene Area.',
          isSelfSummon,
          isSelfAdorn,
          isUnconditionalEvent,
        };
      }
    }

    if (ppLower.includes("choose 1 plan in rival's story area")) {
      if (attacker.plans.length === 0) {
        return {
          hasPreplan: true,
          canActivate: false,
          costLabel,
          effectText: bodyRaw,
          blockedReason: "Rival has no Plans in Story Area.",
          isSelfSummon,
          isSelfAdorn,
          isUnconditionalEvent,
        };
      }
    }
  }

  return {
    hasPreplan: true,
    canActivate: true,
    costLabel,
    effectText: bodyRaw,
    blockedReason: null,
    isSelfSummon,
    isSelfAdorn,
    isUnconditionalEvent,
  };
}

/**
 * Executes a confirmed/triggered Pre-plan effect cleanly:
 * pays costs interactively, runs body instructions BEFORE retiring the Plan card (so Retirement picks
 * never falsely see the resolving Plan itself), and emits ON_PREPLAN_TRIGGERED only upon activation.
 */
export function executePreplanResolution(
  state: GameState,
  defenderIndex: 0 | 1,
  planCard: KayouCard,
  firedIds: Set<string> = new Set()
): void {
  const preplanEff = getCardPreplanEntry(planCard);
  if (!preplanEff) {
    state.players[defenderIndex].hand.push(planCard.id);
    return;
  }

  const defender = state.players[defenderIndex];
  const ppCostLower = (preplanEff.cost || '').toLowerCase();
  const bodyRaw = preplanEff.text.replace(/\n/g, ' ').trim();
  const requiresDiscardCost = ppCostLower.includes('discard') || /^discard\s+1\s+card\b/i.test(bodyRaw);
  const ppBodyText = requiresDiscardCost
    ? bodyRaw.replace(/^discard\s+1\s+card[,.]?\s*/i, '').trim()
    : bodyRaw;
  const ppLower = ppBodyText.toLowerCase();
  const isSelfSummon = planCard.subtype === 'character' && ppLower.includes('move this character to adventure area');
  const isSelfAdorn = planCard.subtype === 'item' && ppLower.includes('adorn') && ppLower.includes('character');

  appendLog(state, defenderIndex, `Pre-plan triggered on ${planCard.name}!`, 'effect');
  emitGameEvent(state, 'ON_PREPLAN_TRIGGERED', { ownerIndex: defenderIndex, planCard }, firedIds);

  if (requiresDiscardCost) {
    if (defender.hand.length === 0) {
      defender.hand.push(planCard.id);
      return;
    }
    if (isSelfAdorn) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'DISCARD_CHOICE',
        playerIndex: defenderIndex,
        sourceCardId: planCard.id,
        sourceCardName: planCard.name,
        payload: { count: 1, preplanAdornItemCardId: planCard.id },
      });
    } else {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'DISCARD_CHOICE',
        playerIndex: defenderIndex,
        sourceCardId: planCard.id,
        sourceCardName: planCard.name,
        payload: {
          count: 1,
          thenEnqueueText: ppBodyText,
          preplanRetireCardId: isSelfSummon ? undefined : planCard.id,
        },
      });
    }
    return;
  }

  if (isSelfAdorn) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'PREPLAN_ADORN_ITEM',
      playerIndex: defenderIndex,
      sourceCardId: planCard.id,
      sourceCardName: planCard.name,
      payload: { itemCardId: planCard.id },
    });
    return;
  }

  if (isSelfSummon) {
    enqueueTextInstructions(ppBodyText, state, defenderIndex, {
      sourceCard: planCard,
      firedIds,
    });
    return;
  }

  enqueueTextInstructions(ppBodyText, state, defenderIndex, {
    sourceCard: planCard,
    firedIds,
  });
  // Move resolving Pre-plan card to Retirement Area AFTER all queued effect steps resolve
  enqueueEffectStep(state, {
    id: makeUid('step'),
    type: 'FINISH_PREPLAN_TO_RETIREMENT',
    playerIndex: defenderIndex,
    sourceCardId: planCard.id,
    sourceCardName: planCard.name,
    payload: { cardId: planCard.id },
  });
}

/**
 * Centralized availability and diagnostic validator for printed Activated Character abilities.
 * Shared by getLegalActions, applyAction (ACTIVATE_CHARACTER), AI, and BattleArenaScreen UI.
 */
export function getCharacterAbilityStatus(
  state: GameState,
  playerIndex: 0 | 1,
  slotIndex: 0 | 1 | 2
): CharacterAbilityAvailability {
  const none: CharacterAbilityAvailability = {
    hasActivatedAbility: false,
    canActivate: false,
    costLabel: '',
    actionSummary: '',
    effectText: '',
    blockedReason: null,
    requiresHiddenDiscardInText: false,
  };
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const char = player.adventureSlots[slotIndex];
  if (!char) return none;
  const card = cardDB.getCardById(char.cardId);
  if (!card) return none;

  const actEff = getNormalizedCharacterEffects(card).find((e) => e.type === 'activated');
  if (!actEff) return none;

  const rawText = actEff.text.replace(/\n/g, ' ').trim();
  const lower = rawText.toLowerCase();
  const costStr = (actEff.cost || '').toLowerCase();
  const hasExplicitDiscardCost = costStr.includes('discard');
  const requiresHiddenDiscardInText = !hasExplicitDiscardCost && /^discard\s+1\s+card\b/.test(lower);
  const requiresAnyDiscard = hasExplicitDiscardCost || requiresHiddenDiscardInText;

  const costParts: string[] = [];
  if (costStr.includes('tap')) costParts.push('Tap');
  if (costStr.includes('treat')) costParts.push('Remove Treat');
  if (requiresAnyDiscard) costParts.push('Discard 1');
  if (costStr.includes('move 1 plan')) costParts.push('Retire 1 Plan');
  const costLabel = costParts.length > 0 ? costParts.join(' + ') : 'Activate';

  const summary = rawText.length > 72 ? `${rawText.slice(0, 69)}...` : rawText;

  const blocked = (reason: string): CharacterAbilityAvailability => ({
    hasActivatedAbility: true,
    canActivate: false,
    costLabel,
    actionSummary: summary,
    effectText: rawText,
    blockedReason: reason,
    requiresHiddenDiscardInText,
  });

  if (state.phase !== 'MAIN') return blocked('Can only activate during Main Phase.');
  if (state.activePlayer !== playerIndex) return blocked('Can only activate during your turn.');
  if (state.pendingDecision) return blocked('Finish the active effect decision first.');
  if (char.activatedThisTurn) return blocked('Already activated once this turn.');
  if (costStr.includes('tap') && char.tapped) return blocked('Character is already Tapped.');
  if (costStr.includes('treat') && char.treats === 0) return blocked('Requires a <Treat> on this Character.');
  if (requiresAnyDiscard && player.hand.length === 0) return blocked('Requires at least 1 card in Hand to discard.');
  if (costStr.includes('move 1 plan') && player.plans.length === 0) {
    return blocked('Requires at least 1 Plan in your Story Area.');
  }
  if (lower.includes('becomes the plan') && player.plans.length >= 4) {
    return blocked('Story Area already has the maximum of 4 Plans.');
  }
  if (!checkConditionText(rawText, state, playerIndex, char)) {
    const onlyMatch = rawText.match(/Only use when ([^.]+)\.?/i);
    return blocked(onlyMatch ? `Requirement not met: ${onlyMatch[1]}.` : 'Activation condition is not met.');
  }

  // Legal target / board-state checks so players & AI never waste costs on zero-effect activations
  if (lower.includes('move this character to an empty slot') && !player.adventureSlots.some((s) => s === null)) {
    return blocked('No empty Adventure Lane available to move into.');
  }
  if (lower.includes('this character switches positions with 1 other character') && countAdventureChars(player) < 2) {
    return blocked('Requires another Character in your Adventure Area to switch with.');
  }
  if (lower.includes('choose 1 present in your adventure area') && !player.adventureSlots.some((s) => s && s.presents.length > 0)) {
    return blocked('No Present in your Adventure Area to unwrap.');
  }
  if (lower.includes('all [rainbow dash] in your adventure area') && countCharsWithKeyword(player, 'Rainbow Dash') === 0) {
    return blocked('No [Rainbow Dash] in your Adventure Area.');
  }
  if (lower.includes('choose 1 scene in your scene area, untap it') && !player.sceneArea.some((s) => s.tapped)) {
    return blocked('No tapped Scene in your Scene Area to untap.');
  }
  if (
    lower.includes("choose 1 face-down scene in your and your rival's scene areas") &&
    !player.sceneArea.some((s) => !s.faceUp) &&
    !rival.sceneArea.some((s) => !s.faceUp)
  ) {
    return blocked('No face-down Scene in either Scene Area.');
  }
  if (lower.includes('rival reveals 1 card from hand') && rival.hand.length === 0) {
    return blocked('Rival has no cards in Hand to reveal.');
  }
  if (lower.includes('in your retirement area, add it to hand')) {
    const retMatches = getMatchingRetirementIndices(lower, player, false);
    if (retMatches.length === 0) {
      return blocked('No matching card in your Retirement Area.');
    }
  }
  if (lower.includes('choose up to 2 [nightmare night] in your adventure area') && countCharsWithKeyword(player, 'Nightmare Night') === 0) {
    return blocked('No [Nightmare Night] Character in your Adventure Area.');
  }
  if (lower.includes("choose 2 characters in rival's adventure area") && countAdventureChars(rival) === 0) {
    return blocked("No Characters in Rival's Adventure Area.");
  }

  const rivalTargetMatch = lower.match(/choose 1\s*([^.,\n]+?)\s+in rival's adventure area/);
  if (rivalTargetMatch) {
    const clause = rivalTargetMatch[1].trim();
    const hasRivalTarget = ([0, 1, 2] as const).some((idx) => {
      const ch = rival.adventureSlots[idx];
      return Boolean(ch && slotMatchesTargetClause(clause, ch, idx, state, rivalIndex));
    });
    if (!hasRivalTarget) {
      return blocked("No valid target Character in Rival's Adventure Area.");
    }
  }

  const allyTargetMatch = lower.match(/choose 1\s*([^.,\n]+?)\s+in your adventure area/);
  if (allyTargetMatch && !lower.includes('this character gets +')) {
    const clause = allyTargetMatch[1].trim();
    const excludeSelf = lower.includes('choose 1 other') ? slotIndex : undefined;
    const hasAllyTarget = ([0, 1, 2] as const).some((idx) => {
      if (excludeSelf !== undefined && idx === excludeSelf) return false;
      const ch = player.adventureSlots[idx];
      return Boolean(ch && slotMatchesTargetClause(clause, ch, idx, state, playerIndex));
    });
    if (!hasAllyTarget) {
      return blocked(`No valid ${clause} in your Adventure Area.`);
    }
  }

  return {
    hasActivatedAbility: true,
    canActivate: true,
    costLabel,
    actionSummary: summary,
    effectText: rawText,
    blockedReason: null,
    requiresHiddenDiscardInText,
  };
}

export function resolvePresentUnwrap(
  state: GameState,
  playerIndex: 0 | 1,
  slotIndex: 0 | 1 | 2,
  presentName: string,
  firedIds: Set<string> = new Set()
): void {
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const char = player.adventureSlots[slotIndex];
  const lower = presentName.toLowerCase();

  appendLog(state, playerIndex, `Unwrapped ${presentName}!`, 'effect');

  if (lower.includes('twilight sparkle')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'REVEAL_TOP_PICK',
      playerIndex,
      sourceCardName: presentName,
      payload: {
        count: 2,
        filterText: '',
        restDestination: 'BOTTOM',
        picksRemaining: 1,
        noDecline: true,
      },
    });
  } else if (lower.includes('fluttershy')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'RETIREMENT_PICK',
      playerIndex,
      sourceCardName: presentName,
      payload: {
        filterText: '1 character with cost of force of harmony 3 or less',
        destination: 'HAND',
      },
    });
  } else if (lower.includes('pinkie pie')) {
    if (char) {
      applyInspirationModifier(state, playerIndex, slotIndex, 1, presentName, 'END_OF_TURN', firedIds);
    }
  } else if (lower.includes('applejack')) {
    if (char) {
      grantActivatedAbilityToChar(char, {
        sourceName: presentName,
        requiresTap: true,
        effectText: 'Choose 1 Scene in your Scene Area, untap it.',
        expiresAt: 'END_OF_TURN',
      });
      appendLog(
        state,
        playerIndex,
        `${cardDB.getCardById(char.cardId)?.name ?? 'Character'} gained "{Adventure} Tap: Choose 1 Scene in your Scene Area, untap it." until end of turn.`,
        'effect'
      );
    }
  } else if (lower.includes('rainbow dash')) {
    if (char && player.adventureSlots.some((s) => s === null)) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'MOVE_CHAR_EMPTY_SLOT',
        playerIndex,
        sourceCardName: presentName,
        payload: { fromSlot: slotIndex, optional: true },
      });
    }
  } else if (lower.includes('rarity')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_CHARACTER_PICK',
      playerIndex,
      sourceCardName: presentName,
      payload: {
        targetOwner: rivalIndex,
        clause: 'character',
        delta: -1,
        prompt: `${presentName}: Choose 1 Rival Character for -1 Inspiration`,
      },
    });
  }

  emitGameEvent(state, 'ON_PRESENT_UNWRAPPED', { ownerIndex: playerIndex, char }, firedIds);
}

export function enqueueEffectStep(state: GameState, step: PendingEffectStep): void {
  state.pendingEffects.push(step);
}

/**
 * Enqueue interactive multi-step instructions for Event / Activated / Story / Item effects.
 */
export function enqueueTextInstructions(
  rawText: string,
  state: GameState,
  playerIndex: 0 | 1,
  opts: {
    sourceCard?: KayouCard;
    selfChar?: CharacterInstance;
    preferredTargetSlot?: 0 | 1 | 2;
    preferredTargetOwner?: 0 | 1;
    sendEventToRetirement?: boolean;
    savedPresents?: string[];
    firedIds?: Set<string>;
    depth?: number;
  } = {}
): void {
  const depth = opts.depth ?? 0;
  if (depth >= 16) return;
  const cleanRaw = stripPreplanTail(rawText);
  const text = cleanRaw.replace(/\n/g, ' ').trim();
  const lower = text.toLowerCase();
  const sourceCard = opts.sourceCard;
  const srcName = sourceCard?.name ?? 'Card Effect';
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const firedIds = opts.firedIds ?? new Set<string>();
  const selfSlotRaw = opts.selfChar
    ? player.adventureSlots.findIndex((s) => s?.uid === opts.selfChar?.uid)
    : -1;
  const selfSlot = selfSlotRaw >= 0 ? (selfSlotRaw as 0 | 1 | 2) : undefined;

  const maybePushFinishEvent = () => {
    if (opts.sendEventToRetirement && sourceCard) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'FINISH_EVENT_TO_RETIREMENT',
        playerIndex,
        sourceCardId: sourceCard.id,
        sourceCardName: srcName,
        payload: { cardId: sourceCard.id },
      });
    }
  };

  // Pre-check leading/inline preconditions on Story, Event, Triggered, or Activated abilities
  const precondStrip = lower
    .replace(/^when promoted to this stage,?\s*/i, '')
    .replace(/^\{[^}]+\}\s*/i, '')
    .trim();
  if (
    precondStrip.startsWith('only use when ') ||
    (precondStrip.startsWith('if ') &&
      !POST_ACTION_IF_PREFIXES.some((pfx) => precondStrip.startsWith(pfx)) &&
      !precondStrip.includes('would retire in contact'))
  ) {
    if (!checkConditionText(cleanRaw, state, playerIndex, opts.selfChar)) {
      maybePushFinishEvent();
      return;
    }
  }

  // 1. Modal "Choose 1: ..." Events (e.g., BP04-SPR03, BP04-SPR05)
  if (lower.startsWith('choose 1:')) {
    const lines = cleanRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.toLowerCase().startsWith('choose 1:'));
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'MODAL_BRANCH',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { branches: lines },
    });
    maybePushFinishEvent();
    return;
  }

  // 1b. Story Stage IV victory ("When promoted to this stage, you win the game.")
  if (lower.includes('you win the game')) {
    if (state.winnerIndex === null) {
      state.winnerIndex = playerIndex;
      state.winReason = `${player.name} promoted Story Stage IV (${srcName})!`;
      state.phase = 'GAME_OVER';
      appendLog(state, playerIndex, state.winReason, 'victory');
    }
    return;
  }

  // 2. BP03-GR07 Star Swirl the Bearded: "Move this Character to Story Area, it becomes the Plan."
  if (lower.includes('move this character to story area, it becomes the plan') && opts.selfChar && selfSlot !== undefined) {
    if (player.plans.length < 4) {
      for (const it of opts.selfChar.adornedItems) {
        player.retirementArea.push(it.cardId);
        emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex: playerIndex, itemCardId: it.cardId }, firedIds);
      }
      player.adventureSlots[selfSlot] = null;
      const nextStageIdx = (([0, 1, 2, 3] as const).find((idx) => !player.plans.some((p) => p.stageIndex === idx)) ??
        Math.min(3, player.plans.length)) as 0 | 1 | 2 | 3;
      player.plans.push({
        uid: makeUid('plan'),
        cardId: opts.selfChar.cardId,
        stageIndex: nextStageIdx,
        faceDown: true,
      });
      appendLog(state, playerIndex, `${srcName} moved from Adventure Lane ${selfSlot + 1} to Story Area as a Plan.`, 'effect');
    }
    maybePushFinishEvent();
    return;
  }

  // 3. BP02-C01 / C03 / C07 / C09 Pre-plan: "move this Character to Adventure Area."
  if (lower.includes('move this character to adventure area') && sourceCard) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'PREPLAN_SUMMON_TO_ADVENTURE',
      playerIndex,
      sourceCardId: sourceCard.id,
      sourceCardName: srcName,
      payload: { cardId: sourceCard.id },
    });
    return;
  }

  // 3b. BP02-CR11 Rainbow Dash Activated: "Move this Character to an empty Slot in your Adventure Area."
  if (lower.includes('move this character to an empty slot') && selfSlot !== undefined) {
    if (player.adventureSlots.some((s) => s === null)) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'MOVE_CHAR_EMPTY_SLOT',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { fromSlot: selfSlot },
      });
    }
    maybePushFinishEvent();
    return;
  }

  // 4. BP04-CR09 Pinkie Pie Farewell: "Move the Present on this Character to 1 Character in your Adventure Area, choose 1 Character in your Adventure Area, it gets +1 Inspiration until the end of turn."
  if (lower.includes('move the present on this character to 1 character')) {
    const presentsToMove = opts.savedPresents ?? opts.selfChar?.presents ?? [];
    if (presentsToMove.length > 0 && player.adventureSlots.some(Boolean)) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'MOVE_PRESENT_TO_ALLY',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { presentName: presentsToMove[0] },
      });
    }
    if (player.adventureSlots.some(Boolean)) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          targetOwner: playerIndex,
          clause: 'character',
          delta: 1,
          prompt: `${srcName}: Choose 1 Ally Character for +1 Inspiration`,
        },
      });
    }
    maybePushFinishEvent();
    return;
  }

  // 5. Explore Scenes (BP04-ER03..06)
  if (lower.includes('{explore}') && lower.includes('put 1 <')) {
    const presMatches = [...text.matchAll(/<([^>]+Present)>/gi)].map((m) => m[1]);
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_CHARACTER_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        targetOwner: playerIndex,
        clause: 'character',
        delta: 1,
        action: 'EXPLORE_DELIVER_PRESENT',
        presentChoices: presMatches,
        prompt: `${srcName}: Choose 1 Ally Character for +1 Inspiration & a Present`,
      },
    });
    maybePushFinishEvent();
    return;
  }

  // 6. Unwrap Present cards (BP04-CR01, BP04-CR08, BP04-CR11, BP04-SR07, BP04-C42, BP04-ER06)
  if (lower.includes('unwrap it') && !lower.includes('trigger the present')) {
    // Safety fallback handled below — normalize check:
  }
  if (lower.includes('unwrap it')) {
    if (lower.includes('choose 1 present in your adventure area')) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'UNWRAP_PRESENT_CHOICE',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {},
      });
      maybePushFinishEvent();
      return;
    }
    if (lower.includes('choose 1 character that has a present') || lower.includes('choose 1 present on that character')) {
      const deltaMatch = lower.match(/\+(\d+)\s+inspiration/);
      const delta = deltaMatch ? parseInt(deltaMatch[1], 10) : 0;
      const clause = lower.includes('that has a present') ? 'has a present' : 'character';
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          targetOwner: playerIndex,
          clause,
          delta,
          action: 'BUFF_AND_UNWRAP',
          prompt: `${srcName}: Choose 1 Character for +${delta} Inspiration & Unwrap Present`,
        },
      });
      maybePushFinishEvent();
      return;
    }
    if (lower.includes('choose 1 present on this character') && selfSlot !== undefined) {
      const m = lower.match(/\+(\d+)\s+inspiration/);
      if (m && opts.selfChar) {
        applyInspirationModifier(state, playerIndex, selfSlot, parseInt(m[1], 10), srcName, 'END_OF_TURN', firedIds);
      }
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'UNWRAP_PRESENT_CHOICE',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { slotIndex: selfSlot },
      });
      maybePushFinishEvent();
      return;
    }
  }

  // 7. Position Switching (BP04-C09, BP04-CR05, BP04-GR10, BP04-SR14, BP04-U17)
  if (lower.includes('this character switches positions with') && selfSlot !== undefined) {
    if (lower.startsWith('draw 1 card,')) {
      drawCards(state, playerIndex, 1);
    }
    const clause = lower.includes('[lightning dust]')
      ? '[Lightning Dust]'
      : lower.includes('[pegasus]')
        ? '[Pegasus]'
        : 'character';
    const extraDelta = lower.includes('these 2 characters get +2 inspiration') ? 2 : 0;
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_CHARACTER_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        targetOwner: playerIndex,
        clause,
        excludeSlot: selfSlot,
        selfSlot,
        action: 'SWITCH_WITH_SELF',
        delta: extraDelta,
        prompt: `${srcName}: Choose 1 Ally Character to switch positions with`,
      },
    });
    return;
  }

  // 8. Lightning Dust / BP02-C30 Pegasus / BP02-C42 Pet slot movement
  if (lower.includes('choose 1 [spitfire] in your adventure area, move it to 1 empty slot')) {
    drawCards(state, playerIndex, 1);
    if (player.adventureSlots.some((s) => s === null) && countCharsWithKeyword(player, 'Spitfire') > 0) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          targetOwner: playerIndex,
          clause: '[Spitfire]',
          action: 'MOVE_TO_EMPTY',
          prompt: `${srcName}: Choose 1 [Spitfire] to move to an empty Lane`,
        },
      });
    }
    maybePushFinishEvent();
    return;
  }

  if (lower.includes('choose 1 [pegasus] in your adventure area, move it to an empty slot')) {
    if (player.adventureSlots.some((s) => s === null) && countCharsWithKeyword(player, 'Pegasus') > 0) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          targetOwner: playerIndex,
          clause: '[Pegasus]',
          action: 'MOVE_TO_EMPTY',
          optional: lower.includes('you can'),
          prompt: `${srcName}: Choose 1 [Pegasus] to move to an empty Lane`,
        },
      });
    }
    maybePushFinishEvent();
    return;
  }

  if (lower.includes('choose 1 [pet] in your adventure area, it gets +1 inspiration until the end of turn, move it to an empty slot')) {
    if (countCharsWithKeyword(player, 'Pet') > 0) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          targetOwner: playerIndex,
          clause: '[Pet]',
          delta: 1,
          moveAfterToEmptySlot: true,
          prompt: `${srcName}: Choose 1 [Pet] for +1 Inspiration & Move to empty Lane`,
        },
      });
    }
    maybePushFinishEvent();
    return;
  }

  // 9. Optional discard costs: "You can discard 1 [X], if you do so, ..." (BP04-C14/15/16, BP04-SR11, BP04-SR12)
  if (lower.includes('you can discard 1')) {
    const millMatch = lower.match(/move the top (\d+) cards of your deck to retirement area/);
    if (millMatch) {
      const millN = parseInt(millMatch[1], 10);
      const milled = player.mainDeck.splice(0, millN);
      player.retirementArea.push(...milled);
      appendLog(state, playerIndex, `${srcName} moved top ${milled.length} card(s) to Retirement Area.`, 'effect');
    }
    const discClauseMatch = lower.match(/you can discard 1\s*([^,]+),\s*if you do so,\s*(.+)$/);
    const filterClause = discClauseMatch?.[1]?.trim() ?? 'card';
    const rewardText = discClauseMatch?.[2]?.trim() ?? '';
    const filterKws = [...filterClause.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'OPTIONAL_DISCARD_THEN',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { filterKws, rewardText },
    });
    maybePushFinishEvent();
    return;
  }

  // 10. BP04-GR06 Rarity: "Discard up to 2 cards, draw 1 card for each card discarded."
  if (lower.includes('discard up to 2 cards, draw 1 card for each card discarded')) {
    if (player.hand.length > 0) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'DISCARD_UP_TO',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { maxCount: 2, discardedSoFar: 0 },
      });
    }
    maybePushFinishEvent();
    return;
  }

  // 11. BP04-GR02 Fluttershy: "Draw 1 card, discard 1 card. If the discarded card is [Fluttershy] or [Pet], this Character gets +4 Inspiration..."
  if (lower.includes('draw 1 card, discard 1 card') && lower.includes('if the discarded card is')) {
    drawCards(state, playerIndex, 1);
    const kws = [...lower.slice(lower.indexOf('if the discarded card is')).matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'DISCARD_CHOICE',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        count: 1,
        conditionalSelfBuff: { keywords: kws, delta: 4, selfUid: opts.selfChar?.uid },
      },
    });
    return;
  }

  // 12. Adorning Item removal / sacrifice (BP03-SPR15, BP04-SPR07, BP04-SPR19)
  if (/choose 1 adorning item in (?:your|rival's) adventure area/.test(lower)) {
    const targetOwner = lower.includes("rival's adventure area") ? rivalIndex : playerIndex;
    const followup = lower.includes('draw cards equal to the cost')
      ? 'DRAW_BY_ITEM_COST'
      : lower.includes('each character in your adventure area gets +2')
        ? 'BUFF_ALL_PLUS_2'
        : 'NONE';
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_ITEM_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { targetOwner, followup },
    });
    maybePushFinishEvent();
    return;
  }

  // 13. Top-card peek / reveal effects
  // SD01A-C05 Owlowiscious / BP03-SR03 Pinkie Pie: "Look at the top card of the Deck / Reveal the top card of the Deck, put it at the top or the bottom of the Deck."
  if (lower.includes('put it at the top or the bottom of')) {
    const drawAfter = lower.includes('draw 1 card') ? 1 : 0;
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'LOOK_TOP_DECK_KEEP_OR_BOTTOM',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { drawAfter },
    });
    maybePushFinishEvent();
    return;
  }

  // Reveal top N cards of your Scene Deck & pick 1 (BP02-SR12 Daring Do)
  const revealSceneMatch = lower.match(/reveal the top (\d+) cards of (?:your |the )scene deck/);
  if (revealSceneMatch) {
    const n = parseInt(revealSceneMatch[1], 10);
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'REVEAL_SCENE_DECK_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        count: n,
        tapPicked: lower.includes('tap it'),
        faceUp: !lower.includes('face-down'),
      },
    });
    maybePushFinishEvent();
    return;
  }

  // Reveal top N cards of your Deck & interactive pick (SD01-SPR01, SD01-SPR04, BP02-SPR12, BP02-CR08, BP03-SPR20, BP03-SPR21, BP03-C30)
  const revealMatch = lower.match(/reveal the top (\d+) cards of (?:your |the )deck/);
  if (revealMatch) {
    const n = parseInt(revealMatch[1], 10);
    const dest = lower.includes('bottom of the deck')
      ? 'BOTTOM'
      : lower.includes('top of the deck')
        ? 'TOP'
        : 'RETIREMENT';
    const chooseIdx = lower.indexOf('choose ');
    const chooseClause = chooseIdx >= 0 ? lower.slice(chooseIdx) : lower;
    const wantPairItemAndChar = chooseClause.includes('1 item and 1 character');
    const pickDestination = chooseClause.includes('move it to adventure area') ? 'ADVENTURE' : 'HAND';
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'REVEAL_TOP_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        count: n,
        filterText: chooseClause,
        restDestination: dest,
        pickDestination,
        picksRemaining: wantPairItemAndChar || chooseClause.includes('choose 2') ? 2 : 1,
        wantItemAndChar: wantPairItemAndChar,
        noDecline: !lower.includes('you can'),
      },
    });
    maybePushFinishEvent();
    return;
  }

  // 14. BP04-CR10 Applejack: Rival Present + face-down tapped Scene turn-up/untap
  if (lower.includes("character that has no present in rival's adventure area") && lower.includes('face-down tapped scene')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_CHARACTER_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        targetOwner: rivalIndex,
        clause: 'has no present',
        action: 'PUT_PRESENT',
        presentName: "Applejack's Present",
        prompt: `${srcName}: Choose 1 Rival Character with no Present`,
      },
    });
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_SCENE_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        targetOwner: playerIndex,
        wantFaceDown: true,
        wantTapped: true,
        untapAlso: true,
        op: 'TURN_UP',
      },
    });
    return;
  }

  // 15. Dual-target Adventure Character picks:
  // BP01-SPR19, BP03-SPR08, BP04-SPR17, BP04-SPR21, SD01D-SPR02, BP03-SPR26, BP03-C15, BP03-C16, BP03-GR10, BP04-SR01
  if (
    lower.includes('choose 2 ') ||
    lower.includes('choose up to 2 ') ||
    lower.includes('choose 1 [applejack] and 1 [apple bloom]')
  ) {
    if (!lower.includes('scene') && !lower.includes('plan') && !lower.includes('retirement area') && !lower.includes('hand')) {
      const chooseStart = lower.indexOf('choose ');
      const choosePart = chooseStart >= 0 ? lower.slice(chooseStart) : lower;
      const targetOwner = choosePart.includes("rival's adventure area") ? rivalIndex : playerIndex;
      const isSwitch = choosePart.includes('switch positions');
      const isSameInsp = choosePart.includes('same inspiration');
      const isAjAb = choosePart.includes('choose 1 [applejack] and 1 [apple bloom]');
      const isTreat = choosePart.includes('put 1 <treat>');
      const isTap = choosePart.includes('tap them') || choosePart.includes('tap it');
      const presMatch = text.match(/<([^>]+Present)>/);
      const isPresent = Boolean(presMatch);
      const isOptional = choosePart.includes('choose up to 2');
      const baseClause = isAjAb
        ? '[Applejack]'
        : choosePart.includes('[nightmare night]')
          ? '[Nightmare Night]'
          : 'character';
      const secondClause = isAjAb ? '[Apple Bloom]' : baseClause;
      const deltaMatch = choosePart.match(/([+-]\d+)\s+inspiration/);
      const delta = deltaMatch ? parseInt(deltaMatch[1], 10) : 0;
      const actionType = isTap ? 'TAP' : isTreat ? 'PUT_TREAT' : isPresent ? 'PUT_PRESENT' : 'MODIFY';

      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          targetOwner,
          clause: baseClause,
          delta: isSwitch || isTap || isTreat || isPresent ? 0 : delta,
          action: actionType,
          presentName: presMatch?.[1],
          isSameInsp,
          optional: isOptional,
          secondPick: {
            targetOwner,
            clause: secondClause,
            delta: isSwitch || isTap || isTreat || isPresent ? 0 : delta,
            action: actionType,
            presentName: presMatch?.[1],
            isSwitch,
            isSameInsp,
            optional: isOptional,
          },
          prompt: `${srcName}: Choose 1st Character`,
        },
      });
      maybePushFinishEvent();
      return;
    }
  }

  // 16. BP02-U18 Discord: Choose 1 Scene in Rival's Scene Area -> bottom of Scene Deck, Rival adds 1 Scene
  if (lower.includes("choose 1 scene in rival's scene area, move it to the bottom of rival's scene deck")) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_SCENE_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        targetOwner: rivalIndex,
        op: 'BOUNCE_TO_DECK_AND_ADD',
      },
    });
    return;
  }

  // 17. Choose 1 or 2 Scenes in Scene Area (BP02-SPR06/08/10, BP03-CR09, BP03-U05, BP04-GR04, BP04-C07, BP01-CR10, etc.)
  if (
    /choose [12] (?:face-(?:down|up) )?(?:tapped )?scenes?/.test(lower) ||
    lower.includes('choose 1 face-up scene in each scene area')
  ) {
    if (lower.startsWith('draw 1 card,')) {
      drawCards(state, playerIndex, 1);
    }

    if (lower.includes('choose 1 face-up scene in each scene area')) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_SCENE_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { targetOwner: playerIndex, wantFaceUp: true, op: 'TURN_DOWN' },
      });
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_SCENE_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { targetOwner: rivalIndex, wantFaceUp: true, op: 'TURN_DOWN' },
      });
      maybePushFinishEvent();
      return;
    }

    const sceneClauseMatch = lower.match(/choose [12] (?:face-(?:down|up) )?(?:tapped )?scenes?[^.,\n]*/);
    const sceneScope = sceneClauseMatch ? sceneClauseMatch[0] : lower;
    const isBothOwners =
      sceneScope.includes("your and your rival's scene areas") ||
      sceneScope.includes("your and rival's scene areas");
    const targetOwners: Array<0 | 1> = isBothOwners
      ? [playerIndex, rivalIndex]
      : [sceneScope.includes("rival's scene area") ? rivalIndex : playerIndex];
    const wantFaceUp = sceneScope.includes('face-up');
    const wantFaceDown = sceneScope.includes('face-down');
    const wantTapped = sceneScope.includes('face-down tapped') || sceneScope.includes('tapped scene');
    const excludeEveryday = sceneScope.includes('without "everyday" mark');
    const op = lower.includes('can not use its {inspo boost}')
      ? 'BLOCK_BOOST'
      : lower.includes('turn it up') || lower.includes('turn them up')
        ? 'TURN_UP'
        : lower.includes('turn it down') || lower.includes('turn them down')
          ? 'TURN_DOWN'
          : 'UNTAP';
    // Handle BP03-CR09 bonus upgrade ("If there are 5 or more face-down Scenes in your Scene Area, choose 2 ... instead")
    let picks = lower.includes('choose 2') && !lower.includes('if there are 5 or more face-down scenes') ? 2 : 1;
    if (lower.includes('if there are 5 or more face-down scenes') && player.sceneArea.filter((s) => !s.faceUp).length >= 5) {
      picks = 2;
    }
    for (const targetOwner of targetOwners) {
      for (let k = 0; k < picks; k++) {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_SCENE_PICK',
          playerIndex,
          sourceCardId: sourceCard?.id,
          sourceCardName: srcName,
          payload: {
            targetOwner,
            wantFaceUp,
            wantFaceDown,
            wantTapped,
            excludeEveryday,
            untapAlso: lower.includes('untap'),
            tapAlso: lower.includes('tap it'),
            op,
          },
        });
      }
    }
    if (lower.includes('gets +3 inspiration')) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'TARGET_CHARACTER_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { targetOwner: playerIndex, clause: 'character', delta: 3, prompt: `${srcName}: Choose 1 Character for +3 Inspiration` },
      });
    } else if (lower.includes('draw 2 cards')) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'RESOLVE_RAW_TEXT',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { text: 'Draw 2 cards.' },
      });
    }
    maybePushFinishEvent();
    return;
  }

  // 18. Choose card(s) in Retirement Area (including BP01-C46 missing comma, BP03-C27/CR12 dual-pick, SD01F-SR01 Event or Item, PR08, PR14, mill+recover)
  if (
    /in your retirement area,?\s*(?:add (?:it|them) to hand|move it to (?:adventure|story) area)/.test(lower) ||
    /move 1 .+ from your retirement area to your (?:adventure area|hand)/.test(lower)
  ) {
    const millMatch = lower.match(/move the top (\d+) cards of (?:your |the )deck to retirement area/);
    if (millMatch) {
      const millN = parseInt(millMatch[1], 10);
      const milled = player.mainDeck.splice(0, millN);
      player.retirementArea.push(...milled);
      appendLog(state, playerIndex, `${srcName} moved top ${milled.length} card(s) to Retirement Area.`, 'effect');
    }
    const dest = parseRetirementDestination(lower);

    if (lower.includes('choose 1 event and 1 [nightmare night]')) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'RETIREMENT_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { filterText: 'choose 1 event', destination: dest },
      });
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'RETIREMENT_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { filterText: 'choose 1 [nightmare night]', destination: dest },
      });
    } else if (lower.includes('choose 1 event and 1 item')) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'RETIREMENT_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { filterText: 'choose 1 event', destination: dest },
      });
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'RETIREMENT_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { filterText: 'choose 1 item', destination: dest },
      });
    } else {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'RETIREMENT_PICK',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: { filterText: lower, destination: dest },
      });
    }
    maybePushFinishEvent();
    return;
  }

  // 19. Plan inspection / reordering / removal (BP02-C46, BP02-CR12, BP03-GR06, BP03-C46, BP04-C11, BP04-C45, etc.)
  if (lower.includes('look at each plan in your story area')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'LOOK_AND_REORDER_PLANS',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { reorderAllowed: lower.includes('return them in any order') },
    });
    maybePushFinishEvent();
    return;
  }
  if (/choose [12] plans? in (?:your|rival's) story area/.test(lower)) {
    const targetOwner = lower.includes("rival's story area") ? rivalIndex : playerIndex;
    const tPlayer = state.players[targetOwner];
    const count = lower.includes('choose 2') ? 2 : 1;
    if (tPlayer.plans.length > 0) {
      if (lower.includes('remove it') || lower.includes('move it to retirement area')) {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_PLAN_PICK',
          playerIndex,
          sourceCardId: sourceCard?.id,
          sourceCardName: srcName,
          payload: {
            targetOwner,
            op: 'REMOVE',
            remainingPicks: 1,
          },
        });
      } else if (lower.includes('look at')) {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_PLAN_PICK',
          playerIndex,
          sourceCardId: sourceCard?.id,
          sourceCardName: srcName,
          payload: {
            targetOwner,
            op: 'INSPECT',
            remainingPicks: Math.min(count, tPlayer.plans.length),
            pickedPlanUids: [],
          },
        });
      }
    }
    maybePushFinishEvent();
    return;
  }

  // 20. Hand manipulations & multi-clause interactive effects
  if (lower.includes('move 1 hand to the bottom of your deck')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'MOVE_HAND_TO_DECK_BOTTOM',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { drawAfter: 2 },
    });
  } else if (lower.includes('move 1 hand to story area')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'MOVE_HAND_TO_PLAN',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {},
    });
  } else if (lower.includes('draw 2 cards, discard 1 card') || lower.includes('draw 1 card, discard 1 card')) {
    const drawCount = lower.includes('draw 2 cards') ? 2 : 1;
    drawCards(state, playerIndex, drawCount);
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'DISCARD_CHOICE',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { count: 1 },
    });
  } else if (/^discard\s+1\s+card,\s*/i.test(lower)) {
    // Interactive "Discard 1 card, <effect>" (BP01-C09, BP03-U01, BP01-U13, SD01A-U04, BP04-C13, etc.)
    const restText = cleanRaw.replace(/^discard\s+1\s+card,\s*/i, '').trim();
    if (player.hand.length > 0) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'DISCARD_CHOICE',
        playerIndex,
        sourceCardId: sourceCard?.id,
        sourceCardName: srcName,
        payload: {
          count: 1,
          thenEnqueueText: restText,
          selfCharUid: opts.selfChar?.uid,
          preferredTargetSlot: opts.preferredTargetSlot,
          preferredTargetOwner: opts.preferredTargetOwner,
        },
      });
    }
  } else if (lower.includes('discard 1 card, each character in rival')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'DISCARD_CHOICE',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { count: 1, thenText: "All Characters in Rival's Adventure Area get -1 Inspiration until the end of turn." },
    });
  } else if (lower.includes('baking lesson') || (lower.includes('rival can draw 1 card') && lower.includes('draw 1 more card'))) {
    drawCards(state, playerIndex, 1);
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'BAKING_LESSON_RIVAL',
      playerIndex: rivalIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { casterIndex: playerIndex },
    });
  } else if (lower.includes("rival reveals 1 card in rival's hand") || lower.includes('rival reveals 1 card from hand') || sourceCard?.cardNumber === 'BP04-GR11') {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'SOMNAMBULA_GUESS',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: { selfSlot: selfSlot ?? opts.preferredTargetSlot ?? 0 },
    });
  } else if (
    opts.preferredTargetSlot === undefined &&
    (/choose 1\s*([^.,\n]+?)\s+in (your|rival's) adventure area/.test(lower) ||
      /choose 1\s*(?:other\s+)?([^.,\n]+?)\s+in your adventure area to gain/.test(lower) ||
      /choose 1\s*rival's character in the adventure area/.test(lower)) &&
    (lower.includes('retire') ||
      /[+-]\d+\s+inspiration/.test(lower) ||
      lower.includes('tap it') ||
      lower.includes('put 1 <treat>') ||
      /<[^>]+present>/i.test(text) ||
      lower.includes("won't retire in contact"))
  ) {
    // Handle leading Draw before Target pick (e.g. SD01E-SPR02: "Draw 1 card, choose 1 [Rainbow Dash]...")
    if (lower.startsWith('draw 1 card,')) {
      drawCards(state, playerIndex, 1);
    }
    // Handle self +N Inspiration alongside rival target pick (e.g. BP03-CR02 Fluttershy)
    if (selfSlot !== undefined && lower.includes('this character gets +')) {
      const selfM = lower.match(/this character gets\s+\+(\d+)\s+inspiration/);
      if (selfM && opts.selfChar) {
        applyInspirationModifier(state, playerIndex, selfSlot, parseInt(selfM[1], 10), srcName, 'END_OF_TURN', firedIds);
      }
    }

    const rMatch1 = lower.match(/choose 1\s*([^.,\n]+?)\s+in (your|rival's) adventure area/);
    const rMatch2 = lower.match(/choose 1\s*(rival's character) in the adventure area(?:\s+with\s+([^.,\n]+))?/);
    const rMatch3 = lower.match(/choose 1\s*(?:other\s+)?([^.,\n]+?)\s+in your adventure area/);
    const isRival = rMatch1?.[2] === "rival's" || Boolean(rMatch2) || lower.includes("rival's adventure area");
    const targetOwner = isRival ? rivalIndex : playerIndex;
    const rawClause = (rMatch1?.[1] || (rMatch2 ? `character ${rMatch2[2] || ''}` : rMatch3?.[1]) || 'character').trim();
    const excludeSelf = lower.includes('choose 1 other') ? selfSlot : undefined;

    const presMatch = text.match(/<([^>]+Present)>/i);
    const isPreventContactRetire = lower.includes("won't retire in contact");
    const isRetire = lower.includes('to retire') && !isPreventContactRetire;
    const isTap = lower.includes('tap it');
    const isTreat = lower.includes('put 1 <treat>');
    const isPresent = Boolean(presMatch) && lower.includes('put 1 <');
    const deltaMatch = lower.match(/([+-]\d+)\s+inspiration/);
    let computedDelta = isRetire || isTap || isTreat || isPreventContactRetire
      ? 0
      : deltaMatch
        ? parseInt(deltaMatch[1], 10)
        : 0;
    // BP02-SR06 Rarity: "+1 Inspiration for each [Unicorn] in your Adventure Area"
    if (computedDelta !== 0 && lower.includes('for each [unicorn] in your adventure area')) {
      computedDelta *= countCharsWithKeyword(player, 'Unicorn');
    } else if (computedDelta !== 0 && lower.includes('for each character in your adventure area')) {
      computedDelta *= countAdventureChars(player);
    }
    const actionType = isPreventContactRetire
      ? 'PREVENT_CONTACT_RETIRE'
      : isRetire
        ? 'RETIRE'
        : isTap
          ? 'TAP'
          : isTreat
            ? 'PUT_TREAT'
            : isPresent
              ? 'PUT_PRESENT'
              : 'MODIFY';
    const sunbatheDrawMatch = lower.match(/if that character has inspiration (\d+) or more,\s*draw (\d+) cards?/);

    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_CHARACTER_PICK',
      playerIndex,
      sourceCardId: sourceCard?.id,
      sourceCardName: srcName,
      payload: {
        targetOwner,
        clause: rawClause,
        excludeSlot: excludeSelf,
        delta: computedDelta,
        action: actionType,
        presentName: presMatch?.[1],
        sourceSubtype: sourceCard?.subtype,
        moveAfterToEmptySlot: lower.includes('move it to an empty slot'),
        drawIfInspAtLeast: sunbatheDrawMatch
          ? { threshold: parseInt(sunbatheDrawMatch[1], 10), drawCount: parseInt(sunbatheDrawMatch[2], 10) }
          : undefined,
        removeTreatAlso: lower.includes('remove the <treat> on this character'),
        prompt: `${srcName}: Choose 1 ${targetOwner === playerIndex ? 'Ally' : 'Rival'} Character`,
      },
    });
  } else {
    resolveEffectText(
      cleanRaw,
      state,
      playerIndex,
      opts.selfChar,
      opts.preferredTargetSlot,
      opts.preferredTargetOwner,
      firedIds,
      sourceCard?.subtype
    );
  }

  maybePushFinishEvent();
}

/**
 * Advances queued effect steps until queue is empty or a player PendingDecision is raised.
 */
export function processEffectQueue(state: GameState): void {
  let guard = 0;
  while (state.pendingEffects.length > 0 && !state.pendingDecision && state.winnerIndex === null && guard < 40) {
    guard++;
    const step = state.pendingEffects.shift()!;
    const player = state.players[step.playerIndex];
    const rivalIdx: 0 | 1 = step.playerIndex === 0 ? 1 : 0;
    const rival = state.players[rivalIdx];
    const srcName = step.sourceCardName ?? 'Card Effect';

    if (step.type === 'FINISH_EVENT_TO_RETIREMENT') {
      const cid = step.payload.cardId as string;
      player.retirementArea.push(cid);
      emitGameEvent(state, 'ON_EVENT_RESOLVED', { playerIndex: step.playerIndex, cardId: cid });
      continue;
    }

    if (step.type === 'FINISH_PREPLAN_TO_RETIREMENT') {
      const cid = step.payload.cardId as string;
      player.retirementArea.push(cid);
      continue;
    }

    if (step.type === 'PREPLAN_TRIGGER_CHOICE') {
      const planCardId = step.payload.planCardId as string;
      const planCard = cardDB.getCardById(planCardId);
      const costLabel = (step.payload.costLabel as string) || 'Free';
      const effectText = (step.payload.effectText as string) || '';
      if (!planCard) continue;
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'PREPLAN_TRIGGER_CHOICE',
        sourceCardId: planCard.id,
        sourceCardName: planCard.name,
        prompt: `Plan Intervened! Activate ${planCard.name}'s Pre-plan?`,
        revealedCards: [planCard.id],
        options: [
          {
            id: 'preplan-activate',
            label: `Activate Pre-plan${costLabel !== 'Free' ? ` (${costLabel})` : ''}`,
            description: effectText,
            cardId: planCard.id,
          },
          {
            id: 'preplan-decline',
            label: 'Decline — Return to Hand',
            description: `Add ${planCard.name} to your Hand instead of activating Pre-plan.`,
            cardId: planCard.id,
          },
        ],
        context: { planCardId: planCard.id },
      };
      return;
    }

    if (step.type === 'REVEAL_SCENE_DECK_PICK') {
      const count = (step.payload.count as number) ?? 3;
      const revealed = player.sceneDeck.splice(0, count);
      if (revealed.length === 0) {
        appendLog(state, step.playerIndex, `${srcName}: No Scenes left in Scene Deck to reveal.`, 'effect');
        continue;
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'REVEAL_TOP_PICK',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Choose 1 Scene from top ${revealed.length} of Scene Deck to add face-up${step.payload.tapPicked ? ' (Tapped)' : ''}`,
        revealedCards: revealed,
        options: revealed.map((cid, rIdx) => {
          const sc = cardDB.getCardById(cid);
          return {
            id: `rev-scene-${rIdx}`,
            label: sc?.name ?? 'Scene',
            description: sc?.inspireEffect || 'Scene Card',
            cardId: cid,
            revealIndex: rIdx,
          };
        }),
        context: {
          revealed,
          sceneDeckReveal: true,
          tapPicked: Boolean(step.payload.tapPicked),
          faceUp: step.payload.faceUp !== false,
        },
      };
      return;
    }

    if (step.type === 'RESOLVE_RAW_TEXT') {
      const txt = step.payload.text as string;
      const srcSub = step.sourceCardId ? cardDB.getCardById(step.sourceCardId)?.subtype : undefined;
      resolveEffectText(txt, state, step.playerIndex, undefined, step.payload.targetSlot as 0 | 1 | 2 | undefined, undefined, new Set(), srcSub);
      continue;
    }

    if (step.type === 'PREPLAN_SUMMON_TO_ADVENTURE') {
      const cardId = step.payload.cardId as string;
      const summonCard = cardDB.getCardById(cardId);
      const emptySlots = getEmptyLaneIndices(player.adventureSlots);
      if (!summonCard || summonCard.subtype !== 'character') {
        player.retirementArea.push(cardId);
        appendLog(state, step.playerIndex, `Pre-plan (${srcName}): Non-Character card cannot occupy Adventure Area — moved to Retirement Area.`, 'effect');
      } else if (emptySlots.length === 0) {
        player.hand.push(cardId);
        appendLog(state, step.playerIndex, `Pre-plan (${srcName}): Adventure Area full — returned ${summonCard.name} to Hand.`, 'effect');
      } else if (emptySlots.length === 1) {
        const sIdx = emptySlots[0];
        const placed = placeCharacterInAdventureSlot(state, step.playerIndex, sIdx, cardId);
        if (placed) {
          appendLog(state, step.playerIndex, `Pre-plan (${srcName}): Summoned into ${getLaneLabel(sIdx)}!`, 'effect');
          completeCharacterEntry(state, step.playerIndex, placed, sIdx, 'PREPLAN');
        }
      } else {
        state.pendingEffects.unshift({
          id: makeUid('step'),
          type: 'MOVE_CHAR_EMPTY_SLOT',
          playerIndex: step.playerIndex,
          sourceCardId: step.sourceCardId,
          sourceCardName: srcName,
          payload: { fromSlot: -1, charCardId: cardId, entrySource: 'PREPLAN' },
        });
      }
      continue;
    }

    if (step.type === 'MODAL_BRANCH') {
      const branches = (step.payload.branches as string[]) ?? [];
      const revealedCards = step.payload.revealedCards as string[] | undefined;
      if (branches.length === 0) continue;
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_MODAL_OPTION',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: step.payload.inspectOnly
          ? `${srcName}: Inspect Revealed Plan(s)`
          : (step.payload.prompt as string) || `${srcName}: Choose 1 effect`,
        revealedCards,
        options: branches.map((b, i) => ({
          id: `opt-${i}`,
          label: b.includes(':') ? b.split(':')[0].trim() : b,
          description: b,
        })),
        context: {
          branches,
          inspectOnly: Boolean(step.payload.inspectOnly),
          deliverPresentToSlot: step.payload.deliverPresentToSlot,
          presentChoices: step.payload.presentChoices,
          candyBagSlot: step.payload.candyBagSlot,
        },
      };
      return;
    }

    if (step.type === 'LOOK_AND_REORDER_PLANS') {
      if (player.plans.length === 0) continue;
      const sorted = [...player.plans].sort((a, b) => a.stageIndex - b.stageIndex);
      const revealed = sorted.map((p) => p.cardId);
      const options: PendingDecisionOption[] = [
        { id: 'plan-keep', label: 'Keep Current Order', description: 'Return all Plans in their existing order.' },
      ];
      if (step.payload.reorderAllowed && sorted.length > 1) {
        options.push(
          { id: 'plan-rotate-up', label: 'Rotate Top Plan to Bottom Stage', description: 'Shift Stage I Plan to end.' },
          { id: 'plan-reverse', label: 'Reverse Plans Order', description: 'Flip the order across all stages.' }
        );
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_MODAL_OPTION',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Look at each Plan in your Story Area`,
        revealedCards: revealed,
        options,
        context: { planReorder: true },
      };
      return;
    }

    if (step.type === 'LOOK_TOP_DECK_KEEP_OR_BOTTOM') {
      if (player.mainDeck.length === 0) {
        if (step.payload.drawAfter) drawCards(state, step.playerIndex, step.payload.drawAfter as number);
        continue;
      }
      const topId = player.mainDeck[0];
      const topCard = cardDB.getCardById(topId);
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_MODAL_OPTION',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Top Deck card is "${topCard?.name ?? 'Card'}". Keep on Top or put on Bottom?`,
        revealedCards: [topId],
        options: [
          { id: 'topdeck-keep', label: 'Keep on Top of Deck', cardId: topId },
          { id: 'topdeck-bottom', label: 'Put on Bottom of Deck', cardId: topId },
        ],
        context: { topDeckKeepOrBottom: true, drawAfter: (step.payload.drawAfter as number) ?? 0 },
      };
      return;
    }

    if (step.type === 'UNWRAP_PRESENT_CHOICE') {
      const targetSlot = step.payload.slotIndex as 0 | 1 | 2 | undefined;
      const options: PendingDecisionOption[] = [];
      const slotsToScan: Array<0 | 1 | 2> = targetSlot !== undefined ? [targetSlot] : [0, 1, 2];
      for (const sIdx of slotsToScan) {
        const ch = player.adventureSlots[sIdx];
        if (!ch || ch.presents.length === 0) continue;
        const cc = cardDB.getCardById(ch.cardId);
        ch.presents.forEach((pres, pIdx) => {
          options.push({
            id: `unw-${sIdx}-${pIdx}`,
            label: `Unwrap ${pres}`,
            description: `On ${cc?.name ?? 'Character'} · Lane ${sIdx + 1}`,
            cardId: ch.cardId,
            slotIndex: sIdx,
            ownerIndex: step.playerIndex,
          });
        });
      }
      if (options.length === 0) continue;
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_MODAL_OPTION',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Choose 1 Present to Unwrap`,
        options,
        context: { unwrapImmediate: true },
      };
      return;
    }

    if (step.type === 'MOVE_PRESENT_TO_ALLY') {
      const presentName = step.payload.presentName as string;
      const options: PendingDecisionOption[] = [];
      ([0, 1, 2] as const).forEach((sIdx) => {
        const ch = player.adventureSlots[sIdx];
        if (!ch) return;
        const cc = cardDB.getCardById(ch.cardId);
        options.push({
          id: `movepres-${sIdx}`,
          label: `Lane ${sIdx + 1}: ${cc?.name ?? 'Character'}`,
          description: `Move <${presentName}> here`,
          cardId: ch.cardId,
          slotIndex: sIdx,
          ownerIndex: step.playerIndex,
        });
      });
      if (options.length === 0) continue;
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_TARGET_SLOT',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Move <${presentName}> to 1 Ally Character`,
        options,
        context: { action: 'PUT_PRESENT', presentName },
      };
      return;
    }

    if (step.type === 'TARGET_ITEM_PICK') {
      const targetOwner = step.payload.targetOwner as 0 | 1;
      const tPlayer = state.players[targetOwner];
      const options: PendingDecisionOption[] = [];
      tPlayer.adventureSlots.forEach((ch, slotIdx) => {
        if (!ch) return;
        const chCard = cardDB.getCardById(ch.cardId);
        ch.adornedItems.forEach((it) => {
          const itCard = cardDB.getCardById(it.cardId);
          options.push({
            id: `item-${it.uid}`,
            label: `${itCard?.name ?? 'Item'} (on ${chCard?.name ?? 'Char'} · ${getLaneLabel(slotIdx as 0 | 1 | 2, targetOwner !== step.playerIndex)})`,
            description: `Cost ${itCard?.harmonyCost ?? 0} — Move to Retirement Area`,
            cardId: it.cardId,
            itemUid: it.uid,
            slotIndex: slotIdx as 0 | 1 | 2,
            ownerIndex: targetOwner,
          });
        });
      });
      if (options.length === 0) {
        appendLog(state, step.playerIndex, `${srcName} fizzled (no adorning Item in play).`, 'effect');
        continue;
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_ITEM_TARGET',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Choose an adorning Item to move to Retirement`,
        options,
        context: { targetOwner, followup: step.payload.followup },
      };
      return;
    }

    if (step.type === 'REVEAL_TOP_PICK') {
      const count = (step.payload.count as number) ?? 3;
      const revealed = (step.payload.revealed as string[] | undefined) ?? player.mainDeck.splice(0, count);
      const filterText = (step.payload.filterText as string) ?? '';
      const picksRemaining = (step.payload.picksRemaining as number) ?? 1;
      const alreadyPicked = (step.payload.alreadyPicked as string[] | undefined) ?? [];

      if (revealed.length === 0) {
        appendLog(state, step.playerIndex, `${srcName}: No cards left in Deck to reveal.`, 'effect');
        continue;
      }

      const matchingOpts: PendingDecisionOption[] = [];
      const maxCostMatch = filterText.match(/cost of force of (?:harmony )?(\d+)\s+or less/);
      const maxCostLimit = maxCostMatch ? parseInt(maxCostMatch[1], 10) : undefined;
      const pickDest = (step.payload.pickDestination as 'HAND' | 'ADVENTURE' | undefined) ?? 'HAND';
      const hasEmptySlotForAdventure = pickDest !== 'ADVENTURE' || player.adventureSlots.some((s) => s === null);

      revealed.forEach((cid, rIdx) => {
        const c = cardDB.getCardById(cid);
        if (!c) return;
        let matches = true;
        if (pickDest === 'ADVENTURE' && (c.subtype !== 'character' || !hasEmptySlotForAdventure)) {
          matches = false;
        } else if (step.payload.wantItemAndChar) {
          const pickedItem = alreadyPicked.some((p) => cardDB.getCardById(p)?.subtype === 'item');
          const pickedChar = alreadyPicked.some((p) => cardDB.getCardById(p)?.subtype === 'character');
          if (!pickedItem && !pickedChar) matches = c.subtype === 'item' || c.subtype === 'character';
          else if (!pickedItem) matches = c.subtype === 'item';
          else if (!pickedChar) matches = c.subtype === 'character';
          else matches = false;
        } else if (filterText.includes('1 item')) {
          matches = c.subtype === 'item';
        } else if (filterText.includes('1 event') || filterText.includes('events')) {
          matches = c.subtype === 'event';
        } else if (filterText.includes('1 character') || filterText.includes('characters')) {
          matches = c.subtype === 'character';
        } else {
          const kws = extractTraitKeywordsFromClause(filterText);
          if (kws.length > 0) matches = kws.some((kw) => cardMatchesKeyword(c, kw));
        }
        if (matches && maxCostLimit !== undefined && c.harmonyCost > maxCostLimit) {
          matches = false;
        }
        if (matches) {
          matchingOpts.push({
            id: `rev-${rIdx}`,
            label: `${c.name} (${c.subtype})`,
            description: `Cost ${c.harmonyCost}${c.subtype === 'character' ? ` · Insp ${c.inspiration}` : ''}`,
            cardId: cid,
            revealIndex: rIdx,
          });
        }
      });

      if (matchingOpts.length === 0) {
        const dest = step.payload.restDestination as string;
        if (dest === 'BOTTOM') player.mainDeck.push(...revealed);
        else if (dest === 'TOP') player.mainDeck.unshift(...revealed);
        else player.retirementArea.push(...revealed);
        appendLog(state, step.playerIndex, `${srcName}: Revealed ${revealed.length} card(s), none matched.`, 'effect');
        continue;
      }

      if (!step.payload.noDecline) {
        matchingOpts.push({ id: 'rev-decline', label: 'Take Nothing (Send rest as instructed)', description: 'Optional pick decline' });
      }

      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'REVEAL_TOP_PICK',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Pick ${picksRemaining} matching card from top ${revealed.length} revealed`,
        revealedCards: revealed,
        options: matchingOpts,
        context: {
          revealed,
          filterText,
          restDestination: step.payload.restDestination,
          pickDestination: pickDest,
          picksRemaining,
          alreadyPicked,
          wantItemAndChar: Boolean(step.payload.wantItemAndChar),
          noDecline: Boolean(step.payload.noDecline),
        },
      };
      return;
    }

    if (step.type === 'RETIREMENT_PICK') {
      const filterText = (step.payload.filterText as string) ?? '';
      const dest = (step.payload.destination as 'HAND' | 'ADVENTURE' | 'PLAN') ?? 'HAND';
      if (dest === 'ADVENTURE' && !player.adventureSlots.some((s) => s === null)) {
        appendLog(state, step.playerIndex, `${srcName}: Adventure Area full — could not summon from Retirement.`, 'effect');
        continue;
      }
      if (dest === 'PLAN' && player.plans.length >= 4) {
        appendLog(state, step.playerIndex, `${srcName}: Story Area already has 4 Plans.`, 'effect');
        continue;
      }
      const indices = getMatchingRetirementIndices(filterText, player, dest === 'ADVENTURE');
      if (indices.length === 0) {
        appendLog(state, step.playerIndex, `${srcName}: No matching card in Retirement Area.`, 'effect');
        continue;
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_RETIREMENT_CARD',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Choose 1 ${dest === 'ADVENTURE' ? 'Character' : 'card'} from your Retirement Area (${dest === 'ADVENTURE' ? 'move to Adventure Area' : dest === 'PLAN' ? 'place as Plan' : 'add to Hand'})`,
        options: indices.map((rIdx) => {
          const cid = player.retirementArea[rIdx];
          const c = cardDB.getCardById(cid);
          return {
            id: `ret-${rIdx}`,
            label: `${c?.name ?? 'Card'} (${c?.subtype ?? ''})`,
            description: `Cost ${c?.harmonyCost ?? 0}${c?.subtype === 'character' ? ` · Insp ${c.inspiration}` : ''}`,
            cardId: cid,
            retirementIndex: rIdx,
          };
        }),
        context: { destination: dest },
      };
      return;
    }

    if (step.type === 'OPTIONAL_DISCARD_THEN') {
      const filterKws = (step.payload.filterKws as string[]) ?? [];
      const matchingOpts: PendingDecisionOption[] = [];
      player.hand.forEach((cid, hIdx) => {
        const c = cardDB.getCardById(cid);
        if (!c) return;
        if (filterKws.length > 0 && !filterKws.some((kw) => cardMatchesKeyword(c, kw))) return;
        matchingOpts.push({
          id: `optdisc-${hIdx}`,
          label: `Discard ${c.name}`,
          description: `${c.subtype.toUpperCase()} · Cost ${c.harmonyCost}`,
          cardId: cid,
          handIndex: hIdx,
        });
      });
      if (matchingOpts.length === 0) {
        appendLog(state, step.playerIndex, `${srcName}: No eligible card to discard.`, 'effect');
        continue;
      }
      matchingOpts.push({ id: 'optdisc-decline', label: 'Decline (Do not discard)', description: 'Keep cards in Hand' });
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_HAND_CARD',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Optionally discard 1 ${filterKws.length > 0 ? filterKws.map((k) => `[${k}]`).join(' or ') : 'card'} to trigger bonus?`,
        options: matchingOpts,
        context: { optionalDiscardThen: true, rewardText: step.payload.rewardText },
      };
      return;
    }

    if (step.type === 'DISCARD_UP_TO') {
      const maxCount = (step.payload.maxCount as number) ?? 2;
      const discardedSoFar = (step.payload.discardedSoFar as number) ?? 0;
      if (player.hand.length === 0 || discardedSoFar >= maxCount) {
        if (discardedSoFar > 0) drawCards(state, step.playerIndex, discardedSoFar);
        continue;
      }
      const options: PendingDecisionOption[] = player.hand.map((cid, hIdx) => {
        const c = cardDB.getCardById(cid);
        return {
          id: `handup-${hIdx}`,
          label: `Discard ${c?.name ?? 'Card'}`,
          description: `${c?.subtype?.toUpperCase() ?? ''} · Cost ${c?.harmonyCost ?? 0}`,
          cardId: cid,
          handIndex: hIdx,
        };
      });
      options.push({
        id: 'discard-done',
        label: discardedSoFar === 0 ? 'Discard 0 Cards' : `Finish & Draw ${discardedSoFar} Card${discardedSoFar > 1 ? 's' : ''}`,
        description: 'Stop discarding',
      });
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_HAND_CARD',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Discard up to ${maxCount} cards (${discardedSoFar} discarded so far)`,
        options,
        context: { discardUpTo: true, maxCount, discardedSoFar },
      };
      return;
    }

    if (step.type === 'DISCARD_CHOICE' || step.type === 'MOVE_HAND_TO_DECK_BOTTOM' || step.type === 'MOVE_HAND_TO_PLAN') {
      if (player.hand.length === 0) continue;
      const remainingCount = (step.payload.count as number) ?? 1;
      const isHandLimit = Boolean(step.payload.handLimitDiscard);
      const modeLabel =
        step.type === 'MOVE_HAND_TO_DECK_BOTTOM'
          ? 'Move 1 card from Hand to the bottom of your Deck'
          : step.type === 'MOVE_HAND_TO_PLAN'
            ? 'Move 1 card from Hand to Story Area as a Plan'
            : isHandLimit
              ? `End Phase Hand Limit (Max 10): Choose 1 card to Discard (${remainingCount} remaining)`
              : 'Choose 1 card from Hand to Discard';
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_HAND_CARD',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: ${modeLabel}`,
        options: player.hand.map((cid, hIdx) => {
          const c = cardDB.getCardById(cid);
          return {
            id: `hand-${hIdx}`,
            label: `${c?.name ?? 'Card'}`,
            description: `${c?.subtype?.toUpperCase() ?? ''} · Cost ${c?.harmonyCost ?? 0}`,
            cardId: cid,
            handIndex: hIdx,
          };
        }),
        context: { stepType: step.type, ...step.payload, remainingCount },
      };
      return;
    }

    if (step.type === 'TARGET_SCENE_PICK') {
      const targetOwner = step.payload.targetOwner as 0 | 1;
      const tPlayer = state.players[targetOwner];
      const wantFaceUp = Boolean(step.payload.wantFaceUp);
      const wantFaceDown = Boolean(step.payload.wantFaceDown);
      const wantTapped = Boolean(step.payload.wantTapped);
      const excludeEveryday = Boolean(step.payload.excludeEveryday);
      const op = step.payload.op as string;

      const eligible = tPlayer.sceneArea.filter((s) => {
        if (wantFaceUp && !s.faceUp) return false;
        if (wantFaceDown && s.faceUp) return false;
        if (wantTapped && !s.tapped) return false;
        const sc = cardDB.getCardById(s.cardId);
        if (excludeEveryday && sc?.isEveryday) return false;
        if (op === 'BLOCK_BOOST' && (s.inspoBoostBlockedThisTurn || sc?.inspireEffect?.toLowerCase().includes('{explore}'))) return false;
        return true;
      });
      if (eligible.length === 0) continue;
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_SCENE_TARGET',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Choose a Scene`,
        options: eligible.map((sc, i) => {
          const c = cardDB.getCardById(sc.cardId);
          return {
            id: `sc-${sc.uid}`,
            label: sc.faceUp ? `${c?.name ?? 'Scene'} (Face-up)` : `Face-down Scene #${i + 1}`,
            description: sc.tapped ? 'Tapped' : 'Ready',
            cardId: sc.faceUp ? sc.cardId : undefined,
            sceneUid: sc.uid,
            ownerIndex: targetOwner,
          };
        }),
        context: { ...step.payload },
      };
      return;
    }

    if (step.type === 'TARGET_PLAN_PICK') {
      const targetOwner = step.payload.targetOwner as 0 | 1;
      const tPlayer = state.players[targetOwner];
      const op = (step.payload.op as 'REMOVE' | 'INSPECT') ?? 'REMOVE';
      const pickedPlanUids = (step.payload.pickedPlanUids as string[] | undefined) ?? [];
      const remainingPicks = (step.payload.remainingPicks as number) ?? 1;
      const stageRoman = ['I', 'II', 'III', 'IV'];
      const sortedPlans = [...tPlayer.plans]
        .filter((p) => !pickedPlanUids.includes(p.uid))
        .sort((a, b) => a.stageIndex - b.stageIndex);
      if (sortedPlans.length === 0) continue;
      const isRivalPlan = targetOwner !== step.playerIndex;
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_PLAN_TARGET',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt:
          op === 'INSPECT'
            ? `${srcName}: Choose ${remainingPicks > 1 ? `a Plan (${remainingPicks} left) ` : '1 Plan '}in ${isRivalPlan ? "Rival's" : 'your'} Story Area to look at`
            : `${srcName}: Choose 1 Plan in ${isRivalPlan ? "Rival's" : 'your'} Story Area to Remove`,
        options: sortedPlans.map((p) => {
          const revealedCard = !p.faceDown ? cardDB.getCardById(p.cardId) : undefined;
          return {
            id: `plan-${targetOwner}-${p.uid}`,
            label: `${isRivalPlan ? 'Rival ' : 'Your '}Stage ${stageRoman[p.stageIndex] ?? p.stageIndex + 1} Plan${revealedCard ? `: ${revealedCard.name}` : ''}`,
            description: p.faceDown ? 'Face-down Plan' : 'Face-up Plan',
            cardId: !p.faceDown ? p.cardId : undefined,
            planUid: p.uid,
            ownerIndex: targetOwner,
          };
        }),
        context: { ...step.payload },
      };
      return;
    }

    if (step.type === 'TARGET_CHARACTER_PICK' || step.type === 'TARGET_SECOND_CHARACTER_PICK') {
      const targetOwner = step.payload.targetOwner as 0 | 1;
      const clause = (step.payload.clause as string) ?? 'character';
      const excludeSlot = step.payload.excludeSlot as number | undefined;
      const matchInsp = step.payload.matchInsp as number | undefined;
      const tPlayer = state.players[targetOwner];
      const options: PendingDecisionOption[] = [];

      LANE_DISPLAY_ORDER.forEach((sIdx) => {
        if (excludeSlot !== undefined && sIdx === excludeSlot) return;
        const ch = tPlayer.adventureSlots[sIdx];
        if (!ch) return;
        if (matchInsp !== undefined && getEffectiveInspiration(ch, sIdx, state, targetOwner) !== matchInsp) return;
        if (!slotMatchesTargetClause(clause, ch, sIdx, state, targetOwner)) return;
        const c = cardDB.getCardById(ch.cardId);
        options.push({
          id: `slot-${targetOwner}-${sIdx}`,
          label: `${getLaneLabel(sIdx, targetOwner !== step.playerIndex)}: ${c?.name ?? 'Character'}`,
          description: `Insp ${getEffectiveInspiration(ch, sIdx, state, targetOwner)}`,
          cardId: ch.cardId,
          slotIndex: sIdx,
          ownerIndex: targetOwner,
        });
      });

      if (options.length === 0) continue;
      if (step.payload.optional) {
        options.push({ id: 'slot-skip', label: 'Skip / Finish Selection', description: 'Optional target' });
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_TARGET_SLOT',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: (step.payload.prompt as string) || `${srcName}: Choose a Character`,
        options,
        context: { stepType: step.type, ...step.payload },
      };
      return;
    }

    if (step.type === 'MOVE_CHAR_EMPTY_SLOT') {
      const fromSlot = step.payload.fromSlot as number;
      const isNewPlacement = fromSlot < 0;
      const options: PendingDecisionOption[] = [];
      for (const sIdx of getEmptyLaneIndices(player.adventureSlots)) {
        if (!isNewPlacement && sIdx === fromSlot) continue;
        options.push({
          id: `empty-${sIdx}`,
          label: isNewPlacement ? `Place in ${getLaneLabel(sIdx)}` : `Move to ${getLaneLabel(sIdx)}`,
          slotIndex: sIdx,
          ownerIndex: step.playerIndex,
        });
      }
      if (options.length === 0) continue;
      if (step.payload.optional) {
        options.push({ id: 'move-decline', label: 'Stay in Current Lane', description: 'Do not move' });
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_EMPTY_SLOT',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: isNewPlacement
          ? `${srcName}: Choose an empty Lane to place into`
          : `${srcName}: Choose an empty Lane to move into`,
        options,
        context: { fromSlot, charCardId: step.payload.charCardId, entrySource: step.payload.entrySource },
      };
      return;
    }

    if (step.type === 'BAKING_LESSON_RIVAL') {
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_MODAL_OPTION',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Would you like to draw 1 card? (If you do, your rival draws 1 more card.)`,
        options: [
          { id: 'bake-yes', label: 'Draw 1 Card', description: 'You draw 1; rival also draws 1 more.' },
          { id: 'bake-no', label: 'Decline', description: 'Neither player draws extra cards.' },
        ],
        context: { bakingLesson: true, casterIndex: step.payload.casterIndex },
      };
      return;
    }

    if (step.type === 'SCENE_DECK_PEEK') {
      if (player.sceneDeck.length === 0) continue;
      const topSceneId = player.sceneDeck[0];
      const scCard = cardDB.getCardById(topSceneId);
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_MODAL_OPTION',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `${srcName}: Top Scene Deck card is "${scCard?.name ?? 'Scene'}". Keep on top or move to bottom?`,
        revealedCards: [topSceneId],
        options: [
          { id: 'scene-top', label: 'Leave on Top', description: scCard?.inspireEffect || 'Everyday Scene' },
          { id: 'scene-bottom', label: 'Move to Bottom of Scene Deck' },
        ],
        context: { scenePeek: true },
      };
      return;
    }

    if (step.type === 'PREPLAN_ADORN_ITEM') {
      const itemCard = cardDB.getCardById(step.payload.itemCardId as string);
      const options: PendingDecisionOption[] = [];
      LANE_DISPLAY_ORDER.forEach((sIdx) => {
        const ch = player.adventureSlots[sIdx];
        if (ch) {
          const cc = cardDB.getCardById(ch.cardId);
          if (!itemCanAdornCharacter(itemCard, cc)) return;
          options.push({
            id: `pp-adorn-${sIdx}`,
            label: `Adorn ${getLaneLabel(sIdx)}: ${cc?.name ?? 'Character'}`,
            cardId: ch.cardId,
            slotIndex: sIdx,
            ownerIndex: step.playerIndex,
          });
        }
      });
      if (options.length === 0) {
        player.retirementArea.push(step.payload.itemCardId as string);
        appendLog(state, step.playerIndex, `Pre-plan (${srcName}) had no eligible recipient — moved to Retirement Area.`, 'effect');
        continue;
      }
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_TARGET_SLOT',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `Pre-plan (${srcName}): Choose 1 Character to adorn with ${srcName}`,
        options,
        context: { preplanAdornItemCardId: step.payload.itemCardId },
      };
      return;
    }

    if (step.type === 'SOMNAMBULA_GUESS') {
      const selfSlot = step.payload.selfSlot as 0 | 1 | 2;
      if (rival.hand.length === 0) continue;
      const revIdx = secureRandomInt(rival.hand.length);
      const revCid = rival.hand[revIdx];
      const revCard = cardDB.getCardById(revCid);
      const matchingOpts: PendingDecisionOption[] = [];
      player.hand.forEach((cid, hIdx) => {
        const c = cardDB.getCardById(cid);
        if (c && revCard && c.subtype === revCard.subtype) {
          matchingOpts.push({
            id: `som-${hIdx}`,
            label: `Discard ${c.name} (${c.subtype})`,
            description: '+4 Inspiration until end of turn',
            cardId: cid,
            handIndex: hIdx,
          });
        }
      });
      matchingOpts.push({ id: 'som-decline', label: 'Keep Hand (Do not discard)' });
      state.pendingDecision = {
        id: makeUid('dec'),
        playerIndex: step.playerIndex,
        kind: 'CHOOSE_HAND_CARD',
        sourceCardId: step.sourceCardId,
        sourceCardName: srcName,
        prompt: `Rival revealed "${revCard?.name ?? 'Card'}" (${revCard?.subtype ?? ''}). Discard matching ${revCard?.subtype ?? ''} for +4 Inspiration?`,
        revealedCards: [revCid],
        options: matchingOpts,
        context: { somnambula: true, selfSlot },
      };
      return;
    }
  }
}

export function resolvePendingDecision(
  state: GameState,
  playerIndex: 0 | 1,
  decisionId: string,
  optionId: string
): boolean {
  const dec = state.pendingDecision;
  if (!dec || dec.id !== decisionId || dec.playerIndex !== playerIndex) return false;
  const opt = dec.options.find((o) => o.id === optionId);
  if (!opt) return false;

  const player = state.players[playerIndex];
  const ctx = dec.context ?? {};
  state.pendingDecision = null;

  if (dec.kind === 'CHOOSE_MODAL_OPTION') {
    if (ctx.inspectOnly) {
      appendLog(state, playerIndex, `${player.name} finished inspecting Plans.`, 'effect');
    } else if (ctx.planReorder) {
      player.plans.sort((a, b) => a.stageIndex - b.stageIndex);
      if (opt.id === 'plan-rotate-up' && player.plans.length > 1) {
        const stages = player.plans.map((p) => p.stageIndex);
        const cardsOrder = [...player.plans.slice(1), player.plans[0]];
        cardsOrder.forEach((p, idx) => {
          p.stageIndex = stages[idx];
        });
        player.plans = cardsOrder;
        appendLog(state, playerIndex, `${player.name} rotated Story Plans order.`, 'effect');
      } else if (opt.id === 'plan-reverse' && player.plans.length > 1) {
        const stages = player.plans.map((p) => p.stageIndex);
        const reversed = [...player.plans].reverse();
        reversed.forEach((p, idx) => {
          p.stageIndex = stages[idx];
        });
        player.plans = reversed;
        appendLog(state, playerIndex, `${player.name} reversed Story Plans order.`, 'effect');
      } else {
        appendLog(state, playerIndex, `${player.name} kept original Story Plans order.`, 'effect');
      }
    } else if (ctx.topDeckKeepOrBottom) {
      if (opt.id === 'topdeck-bottom' && player.mainDeck.length > 1) {
        const top = player.mainDeck.shift()!;
        player.mainDeck.push(top);
        appendLog(state, playerIndex, `${player.name} put the top Deck card on the bottom.`, 'effect');
      } else {
        appendLog(state, playerIndex, `${player.name} kept the top Deck card on top.`, 'effect');
      }
      const drawAfter = (ctx.drawAfter as number) ?? 0;
      if (drawAfter > 0) drawCards(state, playerIndex, drawAfter);
    } else if (ctx.unwrapImmediate && opt.slotIndex !== undefined) {
      const ch = player.adventureSlots[opt.slotIndex];
      const parts = opt.id.split('-');
      const presentIdx = parseInt(parts[2] ?? '0', 10);
      if (ch && ch.presents[presentIdx] !== undefined) {
        const [presName] = ch.presents.splice(presentIdx, 1);
        resolvePresentUnwrap(state, playerIndex, opt.slotIndex, presName);
      }
    } else if (ctx.deliverPresentToSlot !== undefined) {
      const targetSlot = ctx.deliverPresentToSlot as 0 | 1 | 2;
      const presentChoices = (ctx.presentChoices as string[]) ?? [];
      const optIdx = dec.options.findIndex((o) => o.id === opt.id);
      const chosenPres = presentChoices[optIdx] ?? opt.label;
      const targetChar = player.adventureSlots[targetSlot];
      if (targetChar && chosenPres) {
        targetChar.presents.push(chosenPres);
        appendLog(state, playerIndex, `${dec.sourceCardName}: Put <${chosenPres}> on ${cardDB.getCardById(targetChar.cardId)?.name}.`, 'effect');
      }
    } else if (ctx.candyBagSlot !== undefined) {
      const slotIdx = ctx.candyBagSlot as 0 | 1 | 2;
      if (opt.id === 'opt-0') {
        applyInspirationModifier(state, playerIndex, slotIdx, 2, dec.sourceCardName ?? 'Candy Bag');
      } else {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'TARGET_CHARACTER_PICK',
          playerIndex,
          sourceCardId: dec.sourceCardId,
          sourceCardName: dec.sourceCardName,
          payload: {
            targetOwner: playerIndex,
            clause: '[Nightmare Night]',
            action: 'PUT_TREAT',
            prompt: `${dec.sourceCardName}: Choose 1 [Nightmare Night] to give <Treat>`,
          },
        });
      }
    } else if (ctx.bakingLesson) {
      if (opt.id === 'bake-yes') {
        drawCards(state, playerIndex, 1);
        const casterIdx = ctx.casterIndex as 0 | 1;
        drawCards(state, casterIdx, 1);
        appendLog(state, playerIndex, `${player.name} drew 1 card -> ${state.players[casterIdx].name} drew 1 more!`, 'effect');
      } else {
        appendLog(state, playerIndex, `${player.name} declined to draw from Baking Lesson.`, 'effect');
      }
    } else if (ctx.scenePeek) {
      if (opt.id === 'scene-bottom' && player.sceneDeck.length > 1) {
        const top = player.sceneDeck.shift()!;
        player.sceneDeck.push(top);
        appendLog(state, playerIndex, `${player.name} moved top Scene Deck card to the bottom.`, 'effect');
      } else {
        appendLog(state, playerIndex, `${player.name} left top Scene Deck card on top.`, 'effect');
      }
    } else {
      const branches = (ctx.branches as string[]) ?? [];
      const chosenBranch = branches[dec.options.findIndex((o) => o.id === opt.id)] ?? opt.description ?? '';
      const branchText = chosenBranch.includes(':') ? chosenBranch.slice(chosenBranch.indexOf(':') + 1).trim() : chosenBranch;
      appendLog(state, playerIndex, `${dec.sourceCardName}: Chose ${opt.label}.`, 'effect');
      const trailingFinish = state.pendingEffects.filter((s) => s.type === 'FINISH_EVENT_TO_RETIREMENT');
      state.pendingEffects = state.pendingEffects.filter((s) => s.type !== 'FINISH_EVENT_TO_RETIREMENT');
      enqueueTextInstructions(branchText, state, playerIndex, {
        sourceCard: dec.sourceCardId ? cardDB.getCardById(dec.sourceCardId) : undefined,
      });
      state.pendingEffects.push(...trailingFinish);
    }
  } else if (dec.kind === 'CHOOSE_ITEM_TARGET' && opt.itemUid && opt.slotIndex !== undefined && opt.ownerIndex !== undefined) {
    const tPlayer = state.players[opt.ownerIndex];
    const ch = tPlayer.adventureSlots[opt.slotIndex];
    if (ch) {
      const idx = ch.adornedItems.findIndex((it) => it.uid === opt.itemUid);
      if (idx >= 0) {
        const [removedItem] = ch.adornedItems.splice(idx, 1);
        const itCard = cardDB.getCardById(removedItem.cardId);
        tPlayer.retirementArea.push(removedItem.cardId);
        appendLog(state, playerIndex, `Moved ${itCard?.name ?? 'Item'} to Retirement Area.`, 'effect');
        emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex: opt.ownerIndex, itemCardId: removedItem.cardId });

        if (ctx.followup === 'DRAW_BY_ITEM_COST' && itCard) {
          drawCards(state, playerIndex, itCard.harmonyCost);
        } else if (ctx.followup === 'BUFF_ALL_PLUS_2') {
          for (const sIdx of [0, 1, 2] as const) {
            applyInspirationModifier(state, playerIndex, sIdx, 2, dec.sourceCardName ?? 'Effect');
          }
        }
      }
    }
  } else if (dec.kind === 'PREPLAN_TRIGGER_CHOICE') {
    const planCardId = ctx.planCardId as string;
    const planCard = cardDB.getCardById(planCardId);
    if (opt.id === 'preplan-activate' && planCard) {
      executePreplanResolution(state, playerIndex, planCard);
    } else if (planCardId) {
      player.hand.push(planCardId);
      appendLog(state, playerIndex, `${player.name} declined Pre-plan — returned ${planCard?.name ?? 'Plan'} to Hand.`, 'effect');
    }
  } else if (dec.kind === 'REVEAL_TOP_PICK') {
    if (ctx.sceneDeckReveal) {
      const revealed = [...((ctx.revealed as string[]) ?? [])];
      if (opt.revealIndex !== undefined && revealed[opt.revealIndex]) {
        const [pickedSceneId] = revealed.splice(opt.revealIndex, 1);
        player.sceneArea.push({
          uid: makeUid('scene'),
          cardId: pickedSceneId,
          tapped: Boolean(ctx.tapPicked),
          faceUp: ctx.faceUp !== false,
          inspoBoostBlockedThisTurn: false,
        });
        appendLog(
          state,
          playerIndex,
          `${dec.sourceCardName}: Added Scene "${cardDB.getCardById(pickedSceneId)?.name ?? 'Scene'}" face-up${ctx.tapPicked ? ' (Tapped)' : ''}.`,
          'effect'
        );
      }
      player.sceneDeck.push(...revealed);
      processEffectQueue(state);
      return true;
    }
    const revealed = [...((ctx.revealed as string[]) ?? [])];
    const alreadyPicked = [...((ctx.alreadyPicked as string[]) ?? [])];
    let picksRemaining = (ctx.picksRemaining as number) ?? 1;
    const restDest = (ctx.restDestination as string) ?? 'RETIREMENT';
    const pickDest = (ctx.pickDestination as 'HAND' | 'ADVENTURE' | undefined) ?? 'HAND';

    if (opt.id !== 'rev-decline' && opt.revealIndex !== undefined && revealed[opt.revealIndex]) {
      const [pickedCid] = revealed.splice(opt.revealIndex, 1);
      alreadyPicked.push(pickedCid);
      picksRemaining -= 1;

      if (pickDest === 'ADVENTURE') {
        const pickedCard = cardDB.getCardById(pickedCid);
        const emptySlots = ([0, 1, 2] as const).filter((s) => player.adventureSlots[s] === null);
        if (pickedCard?.subtype !== 'character') {
          player.hand.push(pickedCid);
          appendLog(state, playerIndex, `${dec.sourceCardName}: Only Character cards can enter Adventure Area — added ${pickedCard?.name ?? 'card'} to Hand.`, 'effect');
        } else if (emptySlots.length === 1) {
          const placed = placeCharacterInAdventureSlot(state, playerIndex, emptySlots[0], pickedCid);
          if (placed) {
            appendLog(state, playerIndex, `${dec.sourceCardName}: Moved ${pickedCard.name} into Lane ${emptySlots[0] + 1}.`, 'effect');
            completeCharacterEntry(state, playerIndex, placed, emptySlots[0], 'REVEAL_DECK');
          }
        } else if (emptySlots.length > 1) {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'MOVE_CHAR_EMPTY_SLOT',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: { fromSlot: -1, charCardId: pickedCid, entrySource: 'REVEAL_DECK' },
          });
        } else {
          player.hand.push(pickedCid);
        }
      } else {
        player.hand.push(pickedCid);
        appendLog(state, playerIndex, `${dec.sourceCardName}: Added ${cardDB.getCardById(pickedCid)?.name ?? 'card'} to Hand.`, 'effect');
      }

      if (picksRemaining > 0 && revealed.length > 0) {
        state.pendingEffects.unshift({
          id: makeUid('step'),
          type: 'REVEAL_TOP_PICK',
          playerIndex,
          sourceCardId: dec.sourceCardId,
          sourceCardName: dec.sourceCardName,
          payload: {
            revealed,
            filterText: ctx.filterText,
            restDestination: restDest,
            pickDestination: pickDest,
            picksRemaining,
            alreadyPicked,
            wantItemAndChar: Boolean(ctx.wantItemAndChar),
            noDecline: Boolean(ctx.noDecline),
          },
        });
        processEffectQueue(state);
        return true;
      }
    }

    if (restDest === 'BOTTOM') player.mainDeck.push(...revealed);
    else if (restDest === 'TOP') player.mainDeck.unshift(...revealed);
    else player.retirementArea.push(...revealed);
  } else if (dec.kind === 'CHOOSE_RETIREMENT_CARD' && opt.retirementIndex !== undefined) {
    const dest = (ctx.destination as 'HAND' | 'ADVENTURE' | 'PLAN') ?? 'HAND';
    const [cid] = player.retirementArea.splice(opt.retirementIndex, 1);
    const chosenCard = cardDB.getCardById(cid);
    if (dest === 'PLAN') {
      if (player.plans.length >= 4) {
        player.retirementArea.push(cid);
        appendLog(state, playerIndex, `Story Area already has 4 Plans — ${chosenCard?.name ?? 'card'} remained in Retirement Area.`, 'effect');
      } else {
        const nextStageIdx = (([0, 1, 2, 3] as const).find((idx) => !player.plans.some((p) => p.stageIndex === idx)) ??
          Math.min(3, player.plans.length)) as 0 | 1 | 2 | 3;
        player.plans.push({ uid: makeUid('plan'), cardId: cid, stageIndex: nextStageIdx, faceDown: true });
        appendLog(state, playerIndex, `Placed ${chosenCard?.name ?? 'card'} into Story Area as a face-down Plan.`, 'effect');
      }
    } else if (dest === 'ADVENTURE') {
      const emptySlots = ([0, 1, 2] as const).filter((s) => player.adventureSlots[s] === null);
      if (chosenCard?.subtype !== 'character') {
        player.retirementArea.push(cid);
        appendLog(state, playerIndex, `Blocked illegal placement: ${chosenCard?.name ?? 'card'} is not a Character and remained in Retirement Area.`, 'effect');
      } else if (emptySlots.length === 1) {
        const placed = placeCharacterInAdventureSlot(state, playerIndex, emptySlots[0], cid);
        if (placed) {
          appendLog(state, playerIndex, `Moved ${chosenCard.name} from Retirement Area into Lane ${emptySlots[0] + 1}.`, 'effect');
          completeCharacterEntry(state, playerIndex, placed, emptySlots[0], 'RETIREMENT');
        }
      } else if (emptySlots.length > 1) {
        state.pendingEffects.unshift({
          id: makeUid('step'),
          type: 'MOVE_CHAR_EMPTY_SLOT',
          playerIndex,
          sourceCardId: dec.sourceCardId,
          sourceCardName: dec.sourceCardName,
          payload: { fromSlot: -1, charCardId: cid, entrySource: 'RETIREMENT' },
        });
      } else {
        player.retirementArea.push(cid);
        appendLog(state, playerIndex, `Adventure Area full — ${chosenCard.name} remained in Retirement Area.`, 'effect');
      }
    } else {
      player.hand.push(cid);
      appendLog(state, playerIndex, `Returned ${chosenCard?.name ?? 'card'} from Retirement Area to Hand.`, 'effect');
      if (chosenCard?.subtype === 'event') {
        emitGameEvent(state, 'ON_EVENT_TO_HAND_FROM_RETIREMENT', { playerIndex, cardId: cid });
      }
    }
  } else if (dec.kind === 'CHOOSE_HAND_CARD') {
    if (ctx.optionalDiscardThen) {
      if (opt.id !== 'optdisc-decline' && opt.handIndex !== undefined) {
        discardCardAtIndex(state, playerIndex, opt.handIndex);
        const rewardText = (ctx.rewardText as string) || '';
        if (rewardText) {
          enqueueTextInstructions(rewardText, state, playerIndex, {
            sourceCard: dec.sourceCardId ? cardDB.getCardById(dec.sourceCardId) : undefined,
          });
        }
      } else {
        appendLog(state, playerIndex, `${dec.sourceCardName}: Declined optional discard.`, 'effect');
      }
    } else if (ctx.discardUpTo) {
      const discardedSoFar = (ctx.discardedSoFar as number) ?? 0;
      const maxCount = (ctx.maxCount as number) ?? 2;
      if (opt.id === 'discard-done') {
        if (discardedSoFar > 0) drawCards(state, playerIndex, discardedSoFar);
      } else if (opt.handIndex !== undefined) {
        discardCardAtIndex(state, playerIndex, opt.handIndex);
        const nextDisc = discardedSoFar + 1;
        if (nextDisc >= maxCount || player.hand.length === 0) {
          drawCards(state, playerIndex, nextDisc);
        } else {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'DISCARD_UP_TO',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: { maxCount, discardedSoFar: nextDisc },
          });
        }
      }
    } else if (ctx.somnambula) {
      if (opt.id !== 'som-decline' && opt.handIndex !== undefined) {
        discardCardAtIndex(state, playerIndex, opt.handIndex);
        applyInspirationModifier(state, playerIndex, ctx.selfSlot as 0 | 1 | 2, 4, dec.sourceCardName ?? 'Somnambula');
      }
    } else if (opt.handIndex !== undefined) {
      const stepType = ctx.stepType as string;
      if (stepType === 'MOVE_HAND_TO_DECK_BOTTOM') {
        const [cid] = player.hand.splice(opt.handIndex, 1);
        player.mainDeck.push(cid);
        appendLog(state, playerIndex, `Moved 1 card from Hand to bottom of Deck.`, 'effect');
        drawCards(state, playerIndex, (ctx.drawAfter as number) ?? 2);
      } else if (stepType === 'MOVE_HAND_TO_PLAN') {
        const [cid] = player.hand.splice(opt.handIndex, 1);
        const nextStageIdx = (([0, 1, 2, 3] as const).find((idx) => !player.plans.some((p) => p.stageIndex === idx)) ??
          Math.min(3, player.plans.length)) as 0 | 1 | 2 | 3;
        player.plans.push({
          uid: makeUid('plan'),
          cardId: cid,
          stageIndex: nextStageIdx,
          faceDown: true,
        });
        appendLog(state, playerIndex, `Placed 1 card from Hand into Story Area as a Plan.`, 'effect');
      } else {
        const isHandLimit = Boolean(ctx.handLimitDiscard);
        const discardedCid = discardCardAtIndex(state, playerIndex, opt.handIndex, undefined, !isHandLimit);
        const condSelf = ctx.conditionalSelfBuff as { keywords?: string[]; delta?: number; selfUid?: string } | undefined;
        if (condSelf && discardedCid && condSelf.selfUid) {
          const dCard = cardDB.getCardById(discardedCid);
          if ((condSelf.keywords ?? []).some((kw) => cardMatchesKeyword(dCard, kw))) {
            const sIdx = player.adventureSlots.findIndex((s) => s?.uid === condSelf.selfUid);
            if (sIdx >= 0) {
              applyInspirationModifier(state, playerIndex, sIdx as 0 | 1 | 2, condSelf.delta ?? 4, dec.sourceCardName ?? 'Effect');
            }
          }
        }
        const remaining = (ctx.remainingCount as number) ?? 1;
        if (remaining > 1 && player.hand.length > (isHandLimit ? 10 : 0)) {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'DISCARD_CHOICE',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: {
              count: remaining - 1,
              handLimitDiscard: isHandLimit,
              thenText: ctx.thenText,
              thenEnqueueText: ctx.thenEnqueueText,
              selfCharUid: ctx.selfCharUid,
              preferredTargetSlot: ctx.preferredTargetSlot,
              preferredTargetOwner: ctx.preferredTargetOwner,
              preplanRetireCardId: ctx.preplanRetireCardId,
              preplanAdornItemCardId: ctx.preplanAdornItemCardId,
            },
          });
        } else if (ctx.thenText) {
          const srcSub = dec.sourceCardId ? cardDB.getCardById(dec.sourceCardId)?.subtype : undefined;
          resolveEffectText(ctx.thenText as string, state, playerIndex, undefined, undefined, undefined, new Set(), srcSub);
        } else if (ctx.preplanAdornItemCardId) {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'PREPLAN_ADORN_ITEM',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: { itemCardId: ctx.preplanAdornItemCardId },
          });
        } else if (ctx.thenEnqueueText) {
          const selfCh = ctx.selfCharUid
            ? player.adventureSlots.find((s) => s?.uid === ctx.selfCharUid) ?? undefined
            : undefined;
          enqueueTextInstructions(ctx.thenEnqueueText as string, state, playerIndex, {
            sourceCard: dec.sourceCardId ? cardDB.getCardById(dec.sourceCardId) : undefined,
            selfChar: selfCh,
            preferredTargetSlot: ctx.preferredTargetSlot as 0 | 1 | 2 | undefined,
            preferredTargetOwner: ctx.preferredTargetOwner as 0 | 1 | undefined,
          });
          if (ctx.preplanRetireCardId) {
            enqueueEffectStep(state, {
              id: makeUid('step'),
              type: 'FINISH_PREPLAN_TO_RETIREMENT',
              playerIndex,
              sourceCardId: dec.sourceCardId,
              sourceCardName: dec.sourceCardName,
              payload: { cardId: ctx.preplanRetireCardId },
            });
          }
        }
      }
    }
  } else if (dec.kind === 'CHOOSE_PLAN_TARGET' && opt.planUid && opt.ownerIndex !== undefined) {
    const tPlayer = state.players[opt.ownerIndex];
    const op = (ctx.op as 'REMOVE' | 'INSPECT') ?? 'REMOVE';
    const planIdx = tPlayer.plans.findIndex((p) => p.uid === opt.planUid);
    if (planIdx >= 0) {
      if (op === 'REMOVE') {
        const [rem] = tPlayer.plans.splice(planIdx, 1);
        tPlayer.retirementArea.push(rem.cardId);
        emitGameEvent(state, 'ON_PLAN_REMOVED', { ownerIndex: opt.ownerIndex, planUid: rem.uid, cardId: rem.cardId });
        appendLog(state, playerIndex, `${dec.sourceCardName ?? 'Effect'} Removed ${tPlayer.name}'s Stage ${rem.stageIndex + 1} Plan to Retirement Area.`, 'effect');
        if (ctx.thenEnqueueText) {
          const selfCh = ctx.selfCharUid
            ? player.adventureSlots.find((s) => s?.uid === ctx.selfCharUid) ?? undefined
            : undefined;
          enqueueTextInstructions(ctx.thenEnqueueText as string, state, playerIndex, {
            sourceCard: dec.sourceCardId ? cardDB.getCardById(dec.sourceCardId) : undefined,
            selfChar: selfCh,
            preferredTargetSlot: ctx.preferredTargetSlot as 0 | 1 | 2 | undefined,
            preferredTargetOwner: ctx.preferredTargetOwner as 0 | 1 | undefined,
          });
        }
      } else if (op === 'INSPECT') {
        const pickedUids = [...((ctx.pickedPlanUids as string[] | undefined) ?? []), opt.planUid];
        const remaining = ((ctx.remainingPicks as number) ?? 1) - 1;
        if (remaining > 0 && tPlayer.plans.some((p) => !pickedUids.includes(p.uid))) {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'TARGET_PLAN_PICK',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: {
              targetOwner: opt.ownerIndex,
              op: 'INSPECT',
              remainingPicks: remaining,
              pickedPlanUids: pickedUids,
            },
          });
        } else {
          const revealedIds = pickedUids
            .map((uid) => tPlayer.plans.find((p) => p.uid === uid)?.cardId)
            .filter((cid): cid is string => Boolean(cid));
          if (revealedIds.length > 0) {
            state.pendingEffects.unshift({
              id: makeUid('step'),
              type: 'MODAL_BRANCH',
              playerIndex,
              sourceCardId: dec.sourceCardId,
              sourceCardName: dec.sourceCardName,
              payload: {
                inspectOnly: true,
                revealedCards: revealedIds,
                branches: [`Finish Inspecting (${revealedIds.length} Plan${revealedIds.length > 1 ? 's' : ''})`],
              },
            });
          }
        }
      }
    }
  } else if (dec.kind === 'CHOOSE_SCENE_TARGET' && opt.sceneUid && opt.ownerIndex !== undefined) {
    const tPlayer = state.players[opt.ownerIndex];
    const scIdx = tPlayer.sceneArea.findIndex((s) => s.uid === opt.sceneUid);
    const sc = scIdx >= 0 ? tPlayer.sceneArea[scIdx] : undefined;
    if (sc) {
      const op = ctx.op as string;
      if (op === 'BOUNCE_TO_DECK_AND_ADD') {
        tPlayer.sceneArea.splice(scIdx, 1);
        tPlayer.sceneDeck.push(sc.cardId);
        appendLog(state, playerIndex, `${dec.sourceCardName} returned Rival's Scene to bottom of Scene Deck.`, 'effect');
        if (tPlayer.sceneDeck.length > 0) {
          const addedId = tPlayer.sceneDeck.shift()!;
          tPlayer.sceneArea.push({
            uid: makeUid('scene'),
            cardId: addedId,
            tapped: false,
            faceUp: true,
            inspoBoostBlockedThisTurn: false,
          });
          appendLog(state, opt.ownerIndex, `${tPlayer.name} added 1 face-up Scene from Scene Deck.`, 'effect');
        }
      } else if (op === 'BLOCK_BOOST') {
        sc.inspoBoostBlockedThisTurn = true;
        appendLog(state, playerIndex, `Blocked Rival Scene's {Inspo Boost} until end of turn.`, 'effect');
      } else if (op === 'TURN_UP') {
        sc.faceUp = true;
        tPlayer.sceneTurnedUpThisTurn = true;
        if (ctx.untapAlso) {
          sc.tapped = false;
          emitGameEvent(state, 'ON_SCENE_UNTAPPED', { ownerIndex: opt.ownerIndex });
        }
        appendLog(state, playerIndex, `Turned Scene "${cardDB.getCardById(sc.cardId)?.name ?? 'Scene'}" face-up.`, 'effect');
      } else if (op === 'TURN_DOWN') {
        sc.faceUp = false;
        if (ctx.tapAlso) sc.tapped = true;
        appendLog(state, playerIndex, `Turned a Scene face-down.`, 'effect');
      } else {
        sc.tapped = false;
        emitGameEvent(state, 'ON_SCENE_UNTAPPED', { ownerIndex: opt.ownerIndex });
        appendLog(state, playerIndex, `Untapped Scene "${cardDB.getCardById(sc.cardId)?.name ?? 'Scene'}".`, 'effect');
      }
    }
  } else if (dec.kind === 'CHOOSE_TARGET_SLOT') {
    if (opt.id === 'slot-skip') {
      appendLog(state, playerIndex, `${dec.sourceCardName}: Finished target selection.`, 'effect');
    } else if (opt.slotIndex !== undefined && opt.ownerIndex !== undefined) {
      const applySlotOp = (ownerIdx: 0 | 1, slotIdx: 0 | 1 | 2, actionOp: string | undefined, deltaVal: number, presName?: string) => {
        const targetChar = state.players[ownerIdx].adventureSlots[slotIdx];
        if (!targetChar) return;
        if (actionOp === 'RETIRE') {
          const srcSubtype =
            (ctx.sourceSubtype as KayouCard['subtype'] | undefined) ??
            (dec.sourceCardId ? cardDB.getCardById(dec.sourceCardId)?.subtype : undefined);
          retireCharacterAtSlot(state, ownerIdx, slotIdx, 'effect', new Set(), srcSubtype);
        } else if (actionOp === 'PREVENT_CONTACT_RETIRE') {
          targetChar.modifiers.push({
            id: makeUid('mod'),
            inspirationDelta: 0,
            cannotRetireInContact: true,
            expiresAt: 'END_OF_TURN',
            sourceCardName: dec.sourceCardName ?? 'Protection',
          });
          appendLog(state, playerIndex, `${cardDB.getCardById(targetChar.cardId)?.name ?? 'Character'} won't Retire in Contact until end of turn.`, 'effect');
        } else if (actionOp === 'TAP') {
          targetChar.tapped = true;
          appendLog(state, playerIndex, `Tapped ${cardDB.getCardById(targetChar.cardId)?.name ?? 'Character'}.`, 'effect');
        } else if (actionOp === 'PUT_TREAT') {
          const prev = targetChar.treats;
          targetChar.treats = 1;
          if (prev === 0) emitGameEvent(state, 'ON_TREAT_PLACED', { ownerIndex: ownerIdx, char: targetChar });
          appendLog(state, playerIndex, `Put 1 <Treat> on ${cardDB.getCardById(targetChar.cardId)?.name ?? 'Character'}.`, 'effect');
        } else if (actionOp === 'PUT_PRESENT' && presName) {
          targetChar.presents.push(presName);
          appendLog(state, playerIndex, `Put 1 <${presName}> on ${cardDB.getCardById(targetChar.cardId)?.name ?? 'Character'}.`, 'effect');
          if (deltaVal !== 0) {
            applyInspirationModifier(state, ownerIdx, slotIdx, deltaVal, dec.sourceCardName ?? 'Effect');
          }
        } else if (deltaVal !== 0) {
          applyInspirationModifier(state, ownerIdx, slotIdx, deltaVal, dec.sourceCardName ?? 'Effect');
        }
        const drawCheck = ctx.drawIfInspAtLeast as { threshold: number; drawCount: number } | undefined;
        if (drawCheck && state.players[ownerIdx].adventureSlots[slotIdx]) {
          const curInsp = getEffectiveInspiration(state.players[ownerIdx].adventureSlots[slotIdx]!, slotIdx, state, ownerIdx);
          if (curInsp >= drawCheck.threshold) {
            drawCards(state, playerIndex, drawCheck.drawCount);
          }
        }
        if (ctx.removeTreatAlso && targetChar.treats > 0) {
          targetChar.treats = 0;
          emitGameEvent(state, 'ON_TREAT_REMOVED', { ownerIndex: ownerIdx, char: targetChar });
        }
      };

      if (ctx.preplanAdornItemCardId) {
        const ch = state.players[opt.ownerIndex].adventureSlots[opt.slotIndex];
        const itemCardId = ctx.preplanAdornItemCardId as string;
        if (ch && adornCharacterWithItem(state, opt.ownerIndex, opt.slotIndex, itemCardId)) {
          appendLog(state, opt.ownerIndex, `Pre-plan adorned ${cardDB.getCardById(ch.cardId)?.name} with ${dec.sourceCardName}.`, 'effect');
        } else {
          state.players[opt.ownerIndex].retirementArea.push(itemCardId);
        }
      } else if (ctx.action === 'SWITCH_WITH_SELF') {
        const sSlot = ctx.selfSlot as 0 | 1 | 2;
        if (isValidLaneIndex(sSlot) && isValidLaneIndex(opt.slotIndex) && sSlot !== opt.slotIndex) {
          const p = state.players[playerIndex];
          const a = p.adventureSlots[sSlot];
          const b = p.adventureSlots[opt.slotIndex];
          p.adventureSlots[sSlot] = b;
          p.adventureSlots[opt.slotIndex] = a;
          if (a) {
            a.movedThisTurn = true;
            emitGameEvent(state, 'ON_CHARACTER_MOVED', { ownerIndex: playerIndex, char: a });
          }
          if (b) {
            b.movedThisTurn = true;
            emitGameEvent(state, 'ON_CHARACTER_MOVED', { ownerIndex: playerIndex, char: b });
          }
          const bonusDelta = (ctx.delta as number) ?? 0;
          if (bonusDelta !== 0) {
            if (a) applyInspirationModifier(state, playerIndex, opt.slotIndex, bonusDelta, dec.sourceCardName ?? 'Effect');
            if (b) applyInspirationModifier(state, playerIndex, sSlot, bonusDelta, dec.sourceCardName ?? 'Effect');
          }
          appendLog(state, playerIndex, `Switched positions between ${getLaneLabel(sSlot)} and ${getLaneLabel(opt.slotIndex)}.`, 'effect');
        }
      } else if (ctx.action === 'MOVE_TO_EMPTY') {
        enqueueEffectStep(state, {
          id: makeUid('step'),
          type: 'MOVE_CHAR_EMPTY_SLOT',
          playerIndex,
          sourceCardId: dec.sourceCardId,
          sourceCardName: dec.sourceCardName,
          payload: { fromSlot: opt.slotIndex },
        });
      } else if (ctx.action === 'EXPLORE_DELIVER_PRESENT') {
        const delta = (ctx.delta as number) ?? 1;
        applyInspirationModifier(state, opt.ownerIndex, opt.slotIndex, delta, dec.sourceCardName ?? 'Explore');
        const presentChoices = (ctx.presentChoices as string[]) ?? [];
        if (presentChoices.length >= 2) {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'MODAL_BRANCH',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: {
              branches: presentChoices,
              deliverPresentToSlot: opt.slotIndex,
              presentChoices,
              prompt: `${dec.sourceCardName}: Choose which Present to put on ${cardDB.getCardById(state.players[opt.ownerIndex].adventureSlots[opt.slotIndex]?.cardId || '')?.name ?? 'Character'}`,
            },
          });
        } else if (presentChoices[0]) {
          const ch = state.players[opt.ownerIndex].adventureSlots[opt.slotIndex];
          if (ch) ch.presents.push(presentChoices[0]);
        }
      } else if (ctx.action === 'BUFF_AND_UNWRAP') {
        const delta = (ctx.delta as number) ?? 0;
        if (delta !== 0) {
          applyInspirationModifier(state, opt.ownerIndex, opt.slotIndex, delta, dec.sourceCardName ?? 'Effect');
        }
        const ch = state.players[opt.ownerIndex].adventureSlots[opt.slotIndex];
        if (ch && ch.presents.length > 0) {
          state.pendingEffects.unshift({
            id: makeUid('step'),
            type: 'UNWRAP_PRESENT_CHOICE',
            playerIndex,
            sourceCardId: dec.sourceCardId,
            sourceCardName: dec.sourceCardName,
            payload: { slotIndex: opt.slotIndex },
          });
        }
      } else if (ctx.stepType === 'TARGET_SECOND_CHARACTER_PICK') {
        const firstSlot = ctx.firstSlot as 0 | 1 | 2;
        const firstOwner = ctx.firstOwner as 0 | 1;
        if (ctx.isSwitch) {
          if (isValidLaneIndex(firstSlot) && isValidLaneIndex(opt.slotIndex) && firstSlot !== opt.slotIndex) {
            const p = state.players[opt.ownerIndex];
            const a = p.adventureSlots[firstSlot];
            const b = p.adventureSlots[opt.slotIndex];
            p.adventureSlots[firstSlot] = b;
            p.adventureSlots[opt.slotIndex] = a;
            if (a) {
              a.movedThisTurn = true;
              emitGameEvent(state, 'ON_CHARACTER_MOVED', { ownerIndex: opt.ownerIndex, char: a });
            }
            if (b) {
              b.movedThisTurn = true;
              emitGameEvent(state, 'ON_CHARACTER_MOVED', { ownerIndex: opt.ownerIndex, char: b });
            }
            const isRivalSwitch = opt.ownerIndex !== playerIndex;
            appendLog(
              state,
              playerIndex,
              `Switched positions between ${getLaneLabel(firstSlot, isRivalSwitch)} and ${getLaneLabel(opt.slotIndex, isRivalSwitch)}.`,
              'effect'
            );
          }
        } else {
          const delta = (ctx.delta as number) ?? 0;
          const actionOp = ctx.action as string | undefined;
          const presName = ctx.presentName as string | undefined;
          applySlotOp(firstOwner, firstSlot, actionOp, delta, presName);
          applySlotOp(opt.ownerIndex, opt.slotIndex, actionOp, delta, presName);
        }
      } else {
        const delta = (ctx.delta as number) ?? 0;
        const secondPick = ctx.secondPick as Record<string, unknown> | undefined;
        if (secondPick) {
          const ch = state.players[opt.ownerIndex].adventureSlots[opt.slotIndex];
          const firstInsp = ch ? getEffectiveInspiration(ch, opt.slotIndex, state, opt.ownerIndex) : undefined;
          const secondClause = (secondPick.clause as string) || 'character';
          const secondOwner = secondPick.targetOwner as 0 | 1;
          const remainingOpts = ([0, 1, 2] as const).filter((idx) => {
            if (idx === opt.slotIndex) return false;
            const slot = state.players[secondOwner].adventureSlots[idx];
            if (!slot) return false;
            if (!slotMatchesTargetClause(secondClause, slot, idx, state, secondOwner)) return false;
            if (secondPick.isSameInsp && firstInsp !== undefined) {
              return getEffectiveInspiration(slot, idx, state, secondOwner) === firstInsp;
            }
            return true;
          });
          if (remainingOpts.length > 0) {
            state.pendingEffects.unshift({
              id: makeUid('step'),
              type: 'TARGET_SECOND_CHARACTER_PICK',
              playerIndex,
              sourceCardId: dec.sourceCardId,
              sourceCardName: dec.sourceCardName,
              payload: {
                ...secondPick,
                firstSlot: opt.slotIndex,
                firstOwner: opt.ownerIndex,
                excludeSlot: opt.slotIndex,
                matchInsp: secondPick.isSameInsp ? firstInsp : undefined,
                prompt: `${dec.sourceCardName}: Choose 2nd Character`,
              },
            });
          } else {
            applySlotOp(opt.ownerIndex, opt.slotIndex, ctx.action as string | undefined, delta, ctx.presentName as string | undefined);
          }
        } else {
          applySlotOp(opt.ownerIndex, opt.slotIndex, ctx.action as string | undefined, delta, ctx.presentName as string | undefined);
          if (ctx.moveAfterToEmptySlot && player.adventureSlots.some((s) => s === null)) {
            state.pendingEffects.unshift({
              id: makeUid('step'),
              type: 'MOVE_CHAR_EMPTY_SLOT',
              playerIndex,
              sourceCardId: dec.sourceCardId,
              sourceCardName: dec.sourceCardName,
              payload: { fromSlot: opt.slotIndex },
            });
          }
        }
      }
    }
  } else if (dec.kind === 'CHOOSE_EMPTY_SLOT') {
    if (opt.id === 'move-decline') {
      appendLog(state, playerIndex, `${dec.sourceCardName}: Kept Character in current Lane.`, 'effect');
    } else if (isValidLaneIndex(opt.slotIndex)) {
      const fromSlot = ctx.fromSlot as number;
      const newCardId = ctx.charCardId as string | undefined;
      if (isValidLaneIndex(fromSlot)) {
        const ch = player.adventureSlots[fromSlot];
        if (ch && player.adventureSlots[opt.slotIndex] === null) {
          player.adventureSlots[fromSlot] = null;
          player.adventureSlots[opt.slotIndex] = ch;
          ch.movedThisTurn = true;
          appendLog(state, playerIndex, `${cardDB.getCardById(ch.cardId)?.name ?? 'Character'} moved to ${getLaneLabel(opt.slotIndex)}.`, 'effect');
          emitGameEvent(state, 'ON_CHARACTER_MOVED', { ownerIndex: playerIndex, char: ch });
        }
      } else if (newCardId && player.adventureSlots[opt.slotIndex] === null) {
        const placed = placeCharacterInAdventureSlot(state, playerIndex, opt.slotIndex, newCardId);
        if (placed) {
          const entrySource = (ctx.entrySource as CharacterEntrySource | undefined) ?? 'EFFECT';
          appendLog(state, playerIndex, `Placed ${cardDB.getCardById(newCardId)?.name ?? 'Character'} into ${getLaneLabel(opt.slotIndex)}.`, 'effect');
          completeCharacterEntry(state, playerIndex, placed, opt.slotIndex, entrySource);
        } else {
          player.retirementArea.push(newCardId);
          appendLog(state, playerIndex, `Blocked illegal placement of non-Character card into ${getLaneLabel(opt.slotIndex)} — moved to Retirement Area.`, 'effect');
        }
      }
    }
  } else if (dec.kind === 'UNWRAP_PRESENT_START' && state.upkeepState) {
    if (opt.id === 'upkeep-done') {
      state.upkeepState.step = state.upkeepState.step === 'ACTIVE_CHOOSE' ? 'RIVAL_CHOOSE' : 'RESOLVE';
    } else if (opt.id.startsWith('unwrap-') && opt.slotIndex !== undefined) {
      const ch = player.adventureSlots[opt.slotIndex];
      const parts = opt.id.split('-');
      const presentIdx = parseInt(parts[2] ?? '0', 10);
      if (ch && ch.presents[presentIdx] !== undefined) {
        const [presentName] = ch.presents.splice(presentIdx, 1);
        const bucket =
          state.upkeepState.step === 'ACTIVE_CHOOSE'
            ? state.upkeepState.activePicks
            : state.upkeepState.rivalPicks;
        bucket.push({ charUid: ch.uid, slotIndex: opt.slotIndex, presentName });
        appendLog(state, playerIndex, `${player.name} queued ${presentName} to unwrap in Upkeep.`, 'effect');
      }
    }
  }

  processEffectQueue(state);
  return true;
}

export function getLegalItemActivations(state: GameState, playerIndex: 0 | 1): GameAction[] {
  if (state.phase !== 'MAIN' || state.activePlayer !== playerIndex || state.pendingDecision) return [];
  const player = state.players[playerIndex];
  const out: GameAction[] = [];

  ([0, 1, 2] as const).forEach((slotIndex) => {
    const ch = player.adventureSlots[slotIndex];
    if (!ch) return;
    for (const it of ch.adornedItems) {
      if (it.activatedThisTurn) continue;
      const ic = cardDB.getCardById(it.cardId);
      if (!ic) continue;
      const lower = stripPreplanTail(ic.rawEffectText).replace(/\n/g, ' ').toLowerCase();
      if (!lower.includes('adorned character gains') || !lower.includes('tap')) continue;
      if (ch.tapped) continue;
      if (ic.cardNumber === 'BP02-SPR23' && !player.adventureSlots.some((s) => s === null)) continue;
      if (ic.cardNumber === 'BP03-SPR26' && countAdventureChars(player) < 2) continue;
      if (ic.cardNumber === 'BP03-SPR28' && player.sceneDeck.length === 0) continue;
      out.push({ type: 'ACTIVATE_ITEM', playerIndex, slotIndex, itemUid: it.uid });
    }
  });

  return out;
}

export function activateAdornedItem(
  state: GameState,
  playerIndex: 0 | 1,
  slotIndex: 0 | 1 | 2,
  itemUid: string
): boolean {
  const player = state.players[playerIndex];
  const ch = player.adventureSlots[slotIndex];
  if (!ch || ch.tapped) return false;
  const itemIdx = ch.adornedItems.findIndex((it) => it.uid === itemUid && !it.activatedThisTurn);
  if (itemIdx < 0) return false;

  const item = ch.adornedItems[itemIdx];
  const ic = cardDB.getCardById(item.cardId);
  if (!ic) return false;

  ch.tapped = true;
  item.activatedThisTurn = true;
  appendLog(state, playerIndex, `${cardDB.getCardById(ch.cardId)?.name ?? 'Character'} tapped to activate ${ic.name}.`, 'effect');

  const lower = stripPreplanTail(ic.rawEffectText).replace(/\n/g, ' ').toLowerCase();
  if (ic.cardNumber === 'SD01-SPR08' || lower.includes('draw 1 card, discard 1 card')) {
    if (lower.includes('discard 1 card')) {
      drawCards(state, playerIndex, 1);
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'DISCARD_CHOICE',
        playerIndex,
        sourceCardId: ic.id,
        sourceCardName: ic.name,
        payload: { count: 1 },
      });
    } else {
      drawCards(state, playerIndex, 1);
    }
  } else if (ic.cardNumber === 'BP02-SPR23' || lower.includes('move this character to an empty slot')) {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'MOVE_CHAR_EMPTY_SLOT',
      playerIndex,
      sourceCardId: ic.id,
      sourceCardName: ic.name,
      payload: { fromSlot: slotIndex },
    });
  } else if (ic.cardNumber === 'BP02-SPR26' || lower.includes('move the [fire ruby]')) {
    ch.adornedItems.splice(itemIdx, 1);
    player.retirementArea.push(item.cardId);
    applyInspirationModifier(state, playerIndex, slotIndex, 2, ic.name);
    emitGameEvent(state, 'ON_ITEM_RETIRED', { ownerIndex: playerIndex, itemCardId: item.cardId });
  } else if (ic.cardNumber === 'BP03-SPR22') {
    const hasTreatTargets = ([0, 1, 2] as const).some((idx) => {
      const ally = player.adventureSlots[idx];
      return ally && cardMatchesKeyword(cardDB.getCardById(ally.cardId), 'Nightmare Night');
    });
    if (hasTreatTargets) {
      enqueueEffectStep(state, {
        id: makeUid('step'),
        type: 'MODAL_BRANCH',
        playerIndex,
        sourceCardId: ic.id,
        sourceCardName: ic.name,
        payload: {
          branches: [
            '+2 Inspiration (Self)',
            '{Treat for you!} Put 1 <Treat> on 1 [Nightmare Night]',
          ],
          candyBagSlot: slotIndex,
          prompt: `${ic.name}: Choose 1 ability`,
        },
      });
    } else {
      applyInspirationModifier(state, playerIndex, slotIndex, 2, ic.name);
    }
  } else if (ic.cardNumber === 'BP03-SPR26') {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'TARGET_CHARACTER_PICK',
      playerIndex,
      sourceCardId: ic.id,
      sourceCardName: ic.name,
      payload: {
        targetOwner: playerIndex,
        clause: 'character',
        delta: 1,
        secondPick: { targetOwner: playerIndex, clause: 'character', delta: 1 },
        prompt: `${ic.name}: Choose 1st Character (+1 Inspiration)`,
      },
    });
  } else if (ic.cardNumber === 'BP03-SPR28') {
    enqueueEffectStep(state, {
      id: makeUid('step'),
      type: 'SCENE_DECK_PEEK',
      playerIndex,
      sourceCardId: ic.id,
      sourceCardName: ic.name,
      payload: {},
    });
  }

  processEffectQueue(state);
  return true;
}

export function discardRandomOrBest(state: GameState, playerIndex: 0 | 1, count: number): void {
  const player = state.players[playerIndex];
  for (let i = 0; i < count; i++) {
    if (player.hand.length === 0) break;
    let idx = player.hand.length - 1;
    let maxCost = -1;
    for (let j = 0; j < player.hand.length; j++) {
      const c = cardDB.getCardById(player.hand[j]);
      if (c && c.harmonyCost > maxCost) {
        maxCost = c.harmonyCost;
        idx = j;
      }
    }
    discardCardAtIndex(state, playerIndex, idx);
  }
}

export function resolveEffectText(
  rawText: string,
  state: GameState,
  playerIndex: 0 | 1,
  selfChar?: CharacterInstance,
  preferredTargetSlot?: 0 | 1 | 2,
  preferredTargetOwner?: 0 | 1,
  firedIds: Set<string> = new Set(),
  sourceSubtype?: KayouCard['subtype']
): void {
  const player = state.players[playerIndex];
  const rivalIndex: 0 | 1 = playerIndex === 0 ? 1 : 0;
  const rival = state.players[rivalIndex];
  const text = stripPreplanTail(rawText).replace(/\n/g, ' ');
  const lower = text.toLowerCase();

  if (lower.startsWith('if ') || lower.startsWith('only use when ')) {
    if (!checkConditionText(text, state, playerIndex, selfChar)) {
      return;
    }
  }

  // Random discard from Rival's Hand (BP02-U17, BP03-SR12 Discord)
  if (lower.includes("rival's hand randomly") && lower.includes('move')) {
    const cntMatch = lower.match(/choose\s+(\d+)\s+/);
    const cnt = cntMatch ? parseInt(cntMatch[1], 10) : 1;
    for (let k = 0; k < cnt; k++) {
      if (rival.hand.length === 0) break;
      const rIdx = secureRandomInt(rival.hand.length);
      discardCardAtIndex(state, rivalIndex, rIdx, firedIds, true);
    }
    return;
  }

  // Reveal the top card of Deck -> conditional check (SD01-U01, PR12)
  if (lower.includes('reveal the top card of')) {
    if (player.mainDeck.length === 0) return;
    const topCard = cardDB.getCardById(player.mainDeck[0]);
    appendLog(state, playerIndex, `Revealed top Deck card: ${topCard?.name ?? 'Unknown'} (${topCard?.subtype ?? ''}).`, 'effect');
    if (lower.includes('if it is event, draw 2 cards') && topCard?.subtype === 'event') {
      drawCards(state, playerIndex, 2);
    } else if (
      lower.includes('if it is a rarity character, gain +1 inspiration') &&
      topCard?.subtype === 'character' &&
      cardMatchesKeyword(topCard, 'Rarity') &&
      selfChar
    ) {
      const sIdx = player.adventureSlots.findIndex((s) => s?.uid === selfChar.uid);
      if (sIdx >= 0) {
        applyInspirationModifier(state, playerIndex, sIdx as 0 | 1 | 2, 1, 'Rarity Reveal', 'END_OF_TURN', firedIds);
      }
    }
    return;
  }

  // Move top card of Deck to Story Area as Plan (BP02-CR07, BP02-C13)
  if (lower.includes('move the top card of your deck to story area, it becomes the plan')) {
    if (player.mainDeck.length > 0 && player.plans.length < 4) {
      const cid = player.mainDeck.shift()!;
      const nextStageIdx = (([0, 1, 2, 3] as const).find((idx) => !player.plans.some((p) => p.stageIndex === idx)) ??
        Math.min(3, player.plans.length)) as 0 | 1 | 2 | 3;
      player.plans.push({
        uid: makeUid('plan'),
        cardId: cid,
        stageIndex: nextStageIdx,
        faceDown: true,
      });
      appendLog(state, playerIndex, `${player.name} placed top card of Main Deck into Story Area Stage ${nextStageIdx + 1} as a Plan.`, 'effect');
    }
    return;
  }

  // Draws & Discards
  if (lower.includes('discard 1 card, draw 1 card')) {
    if (player.hand.length > 0) {
      discardRandomOrBest(state, playerIndex, 1);
      drawCards(state, playerIndex, 1);
    }
  } else if (lower.includes('draw all') || lower.includes('discard all cards in your hand, draw 4 cards')) {
    while (player.hand.length > 0) {
      discardCardAtIndex(state, playerIndex, player.hand.length - 1, firedIds);
    }
    drawCards(state, playerIndex, 4);
  } else if (lower.includes('draw cards until you have as many cards in hand as rival')) {
    const diff = rival.hand.length - player.hand.length;
    if (diff > 0) drawCards(state, playerIndex, diff);
  } else if (lower.includes('draw 1 card, draw 1 more card for each [picnic day]')) {
    drawCards(state, playerIndex, 1 + countRetirementMatches(player, 'Picnic Day'));
  } else if (lower.includes('if there is any untapped scene in your scene area, draw 2 cards instead')) {
    drawCards(state, playerIndex, player.sceneArea.some((s) => !s.tapped) ? 2 : 1);
  } else if (lower.includes('draw 1 card for each character in your adventure area')) {
    drawCards(state, playerIndex, countAdventureChars(player));
  } else if (!lower.includes('if that character has inspiration')) {
    const drawMatch = lower.match(/draw\s+(\d+)\s+(?:more\s+)?cards?/);
    if (drawMatch) {
      drawCards(state, playerIndex, parseInt(drawMatch[1], 10));
    }
  }

  // BP04-C13 Spike follow-up: "draw 1 card. Then if there are 3 or more [Twilight Sparkle] in your Retirement Area, draw 1 card."
  if (lower.includes('then if there are 3 or more [twilight sparkle] in your retirement area, draw 1 card')) {
    if (countRetirementMatches(player, 'Twilight Sparkle') >= 3) {
      drawCards(state, playerIndex, 1);
    }
  }

  // Self +N / -N Inspiration
  if (selfChar && (lower.includes('this character gets +') || lower.includes('gain +'))) {
    const m = lower.match(/\+(\d+)\s+inspiration/);
    if (m) {
      let selfDelta = parseInt(m[1], 10);
      if (lower.includes('for each event in your retirement area')) {
        selfDelta *= countRetirementMatches(player, 'event');
      }
      if (selfDelta > 0) {
        selfChar.modifiers.push({
          id: makeUid('mod'),
          inspirationDelta: selfDelta,
          expiresAt: 'END_OF_TURN',
          sourceCardName: cardDB.getCardById(selfChar.cardId)?.name ?? 'Effect',
        });
      }
    }
  }
  if (selfChar && lower.includes('this character gets -')) {
    const m = lower.match(/this character gets\s+-(\d+)\s+inspiration/);
    if (m) {
      selfChar.modifiers.push({
        id: makeUid('mod'),
        inspirationDelta: -parseInt(m[1], 10),
        expiresAt: 'END_OF_TURN',
        sourceCardName: cardDB.getCardById(selfChar.cardId)?.name ?? 'Effect',
      });
    }
  }

  // Batch friendly buffs
  if (lower.includes('other characters in your adventure area get +')) {
    const m = lower.match(/other characters in your adventure area get\s+\+(\d+)\s+inspiration/);
    if (m) {
      const delta = parseInt(m[1], 10);
      for (const i of [0, 1, 2] as const) {
        const ch = player.adventureSlots[i];
        if (ch && ch.uid !== selfChar?.uid) {
          applyInspirationModifier(state, playerIndex, i, delta, 'Aura', 'END_OF_TURN', firedIds);
        }
      }
    }
  } else if (lower.includes('all characters in your adventure area get +') || lower.includes('each character in your adventure area gets +')) {
    const m = lower.match(/\+(\d+)\s+inspiration/);
    if (m) {
      const delta = parseInt(m[1], 10);
      for (const i of [0, 1, 2] as const) {
        applyInspirationModifier(state, playerIndex, i, delta, 'Aura', 'END_OF_TURN', firedIds);
      }
    }
  } else if (lower.includes('each character with cost of force of harmony 3 or less in your adventure area gets +')) {
    const m = lower.match(/\+(\d+)\s+inspiration/);
    if (m) {
      const delta = parseInt(m[1], 10);
      for (const i of [0, 1, 2] as const) {
        const ch = player.adventureSlots[i];
        const cc = ch ? cardDB.getCardById(ch.cardId) : null;
        if (ch && cc && cc.harmonyCost <= 3) applyInspirationModifier(state, playerIndex, i, delta, 'Teatime!', 'END_OF_TURN', firedIds);
      }
    }
  } else if (lower.includes('each [apple bloom] [sweetie belle] and [scootaloo]')) {
    for (const i of [0, 1, 2] as const) {
      const ch = player.adventureSlots[i];
      const cc = ch ? cardDB.getCardById(ch.cardId) : undefined;
      if (ch && (cardMatchesKeyword(cc, 'Apple Bloom') || cardMatchesKeyword(cc, 'Sweetie Belle') || cardMatchesKeyword(cc, 'Scootaloo'))) {
        applyInspirationModifier(state, playerIndex, i, 2, 'Camping Buddies', 'END_OF_TURN', firedIds);
      }
    }
  } else if (lower.includes('all [pet] in your adventure area get +') || lower.includes('each [pet] in your adventure area gets +')) {
    const m = lower.match(/\+(\d+)\s+inspiration/);
    if (m) {
      const delta = parseInt(m[1], 10);
      for (const i of [0, 1, 2] as const) {
        const ch = player.adventureSlots[i];
        if (ch && cardMatchesKeyword(cardDB.getCardById(ch.cardId), 'Pet')) {
          applyInspirationModifier(state, playerIndex, i, delta, 'Pet Buff', 'END_OF_TURN', firedIds);
        }
      }
    }
  } else if (/(?:all|each)\s+\[([^\]]+)\]\s+in your adventure area gets?\s+\+(\d+)\s+inspiration/.test(lower)) {
    const kwBuff = lower.match(/(?:all|each)\s+\[([^\]]+)\]\s+in your adventure area gets?\s+\+(\d+)\s+inspiration/);
    if (kwBuff) {
      const kw = kwBuff[1];
      const delta = parseInt(kwBuff[2], 10);
      for (const i of [0, 1, 2] as const) {
        const ch = player.adventureSlots[i];
        if (ch && cardMatchesKeyword(cardDB.getCardById(ch.cardId), kw)) {
          applyInspirationModifier(state, playerIndex, i, delta, `[${kw}] Buff`, 'END_OF_TURN', firedIds);
        }
      }
    }
  } else if (lower.includes('each [nightmare night] in your adventure area gets +')) {
    const m = lower.match(/\+(\d+)\s+inspiration/);
    if (m) {
      const delta = parseInt(m[1], 10);
      for (const i of [0, 1, 2] as const) {
        const ch = player.adventureSlots[i];
        if (ch && cardMatchesKeyword(cardDB.getCardById(ch.cardId), 'Nightmare Night')) {
          applyInspirationModifier(state, playerIndex, i, delta, 'Nightmare Night Buff', 'END_OF_TURN', firedIds);
        }
      }
    }
  } else if (lower.includes('each character that has a <treat> in your adventure area gets +')) {
    const m = lower.match(/\+(\d+)\s+inspiration/);
    if (m) {
      const delta = parseInt(m[1], 10);
      for (const i of [0, 1, 2] as const) {
        if (player.adventureSlots[i]?.treats) applyInspirationModifier(state, playerIndex, i, delta, 'Treat Buff', 'END_OF_TURN', firedIds);
      }
    }
  } else if (
    lower.includes('choose 1') &&
    lower.includes('in your adventure area') &&
    (lower.includes('gets +') || lower.includes('to gain +') || lower.includes('it gets +'))
  ) {
    const m = lower.match(/(?:gets|to gain)\s+\+(\d+)\s+inspiration/);
    const kwMatch = lower.match(/choose 1\s*(?:other\s+)?\[([^\]]+)\]/);
    const nonKwMatch = lower.match(/choose 1\s*non\s+\[([^\]]+)\]/);
    if (m) {
      let baseDelta = parseInt(m[1], 10);
      const kw = kwMatch?.[1];
      const nonKw = nonKwMatch?.[1];
      let targetSlot = preferredTargetSlot;
      if (
        targetSlot === undefined ||
        !player.adventureSlots[targetSlot] ||
        (kw && !cardMatchesKeyword(cardDB.getCardById(player.adventureSlots[targetSlot]!.cardId), kw)) ||
        (nonKw && cardMatchesKeyword(cardDB.getCardById(player.adventureSlots[targetSlot]!.cardId), nonKw)) ||
        (lower.includes('choose 1 other') && player.adventureSlots[targetSlot]?.uid === selfChar?.uid)
      ) {
        const foundIdx = player.adventureSlots.findIndex((s) => {
          if (!s) return false;
          if (lower.includes('other') && s.uid === selfChar?.uid) return false;
          const sc = cardDB.getCardById(s.cardId);
          if (kw && !cardMatchesKeyword(sc, kw)) return false;
          if (nonKw && cardMatchesKeyword(sc, nonKw)) return false;
          if (lower.includes('that has a <treat>') && s.treats === 0) return false;
          return true;
        });
        targetSlot = foundIdx >= 0 ? (foundIdx as 0 | 1 | 2) : undefined;
      }
      if (targetSlot !== undefined && player.adventureSlots[targetSlot]) {
        const target = player.adventureSlots[targetSlot]!;
        if (lower.includes('if it has moved or switched positions in this turn') && target.movedThisTurn) {
          baseDelta = 3;
        }
        const delta = lower.includes('for each character in your adventure area')
          ? baseDelta * countAdventureChars(player)
          : baseDelta;
        applyInspirationModifier(state, playerIndex, targetSlot, delta, 'Boost', 'END_OF_TURN', firedIds);

        // BP04-SPR13 Sunbathe: "then if that Character has Inspiration 6 or more, draw 2 cards."
        if (lower.includes('inspiration 6 or more, draw 2 cards')) {
          if (getEffectiveInspiration(target, targetSlot, state, playerIndex) >= 6) {
            drawCards(state, playerIndex, 2);
          }
        }
        // BP02-SPR05 Physical Training: "Move it to an empty Slot in your Adventure Area."
        if (lower.includes('move it to an empty slot')) {
          enqueueEffectStep(state, {
            id: makeUid('step'),
            type: 'MOVE_CHAR_EMPTY_SLOT',
            playerIndex,
            sourceCardName: 'Move Effect',
            payload: { fromSlot: targetSlot },
          });
        }
        if (lower.includes('remove the <treat> on this character') && target.treats > 0) {
          target.treats = 0;
          emitGameEvent(state, 'ON_TREAT_REMOVED', { ownerIndex: playerIndex, char: target }, firedIds);
        }
      }
    }
  }

  // Rival debuffs
  if (lower.includes("all characters in rival's adventure area get -") || lower.includes("each character in rival's adventure area gets -")) {
    const m = lower.match(/-(\d+)\s+inspiration/);
    if (m) {
      const delta = -parseInt(m[1], 10);
      for (const sIdx of [0, 1, 2] as const) {
        applyInspirationModifier(state, rivalIndex, sIdx, delta, 'Debuff', 'END_OF_TURN', firedIds);
      }
    }
  } else if (
    (lower.includes("in rival's adventure area") || lower.includes("rival's character in the adventure area")) &&
    (lower.includes('gets -') || lower.includes('to gain -'))
  ) {
    const m = lower.match(/(?:gets|to gain)\s+-(\d+)\s+inspiration/);
    if (m) {
      const delta = -parseInt(m[1], 10);
      const tSlot =
        preferredTargetOwner === rivalIndex && preferredTargetSlot !== undefined && rival.adventureSlots[preferredTargetSlot]
          ? preferredTargetSlot
          : (rival.adventureSlots.findIndex(Boolean) as 0 | 1 | 2 | -1);
      if (tSlot !== undefined && tSlot >= 0) {
        applyInspirationModifier(state, rivalIndex, tSlot as 0 | 1 | 2, delta, 'Debuff', 'END_OF_TURN', firedIds);
      }
    }
  }

  // Rival Retire by Effect
  if (
    lower.includes("in rival's adventure area to retire") ||
    lower.includes('retire all characters') ||
    (lower.includes("rival's character in the adventure area") && lower.includes('to retire'))
  ) {
    const maxInspMatch = lower.match(/inspiration\s+(\d+)\s+or less/);
    const maxCostMatch = lower.match(/cost of force of (?:harmony )?(\d+)\s+or less/);
    const minInspMatch = lower.match(/inspiration\s+(\d+)\s+or more/);

    const slotOrder: Array<0 | 1 | 2> =
      !lower.includes('retire all') && preferredTargetSlot !== undefined
        ? [preferredTargetSlot, ...([0, 1, 2] as const).filter((x) => x !== preferredTargetSlot)]
        : [0, 1, 2];

    for (const i of slotOrder) {
      const target = rival.adventureSlots[i];
      if (!target) continue;
      const c = cardDB.getCardById(target.cardId);
      if (!c) continue;
      const curInsp = getEffectiveInspiration(target, i, state, rivalIndex);
      if (maxInspMatch && curInsp > parseInt(maxInspMatch[1], 10)) continue;
      if (minInspMatch && curInsp < parseInt(minInspMatch[1], 10)) continue;
      if (maxCostMatch && c.harmonyCost > parseInt(maxCostMatch[1], 10)) continue;

      retireCharacterAtSlot(state, rivalIndex, i, 'effect', firedIds, sourceSubtype);
      if (!lower.includes('retire all')) break;
    }
  }

  // Scene manipulation
  if (lower.includes('add 1 scene') || lower.includes('add 1 face-up scene') || lower.includes('add 1 face-down scene')) {
    if (player.sceneDeck.length > 0) {
      const topScene = player.sceneDeck.shift()!;
      const fUp = !lower.includes('face-down');
      player.sceneArea.push({
        uid: makeUid('scene'),
        cardId: topScene,
        tapped: lower.includes('tap it'),
        faceUp: fUp,
        inspoBoostBlockedThisTurn: false,
      });
    }
  }
  if (lower.includes('untap') && !lower.includes('turn it up')) {
    const count = lower.includes('2 scenes') ? 2 : 1;
    let untapped = 0;
    for (const s of player.sceneArea) {
      if (s.tapped && untapped < count) {
        s.tapped = false;
        untapped++;
        emitGameEvent(state, 'ON_SCENE_UNTAPPED', { ownerIndex: playerIndex }, firedIds);
      }
    }
  }
  if (lower.includes('turn it up') || lower.includes('turn them up')) {
    const count = lower.includes('2 ') ? 2 : 1;
    let flipped = 0;
    for (const s of player.sceneArea) {
      if (!s.faceUp && flipped < count) {
        s.faceUp = true;
        player.sceneTurnedUpThisTurn = true;
        if (lower.includes('untap it')) {
          s.tapped = false;
          emitGameEvent(state, 'ON_SCENE_UNTAPPED', { ownerIndex: playerIndex }, firedIds);
        }
        flipped++;
      }
    }
  }

  // Treat counters (supports both your and your Rival's [Nightmare Night] on BP03-C34 & BP03-GR03)
  if (lower.includes('put 1 <treat>')) {
    if (lower.includes('each [nightmare night]')) {
      const targetPlayers: Array<{ pIdx: 0 | 1; pState: PlayerBattleState }> = lower.includes('your and your rival')
        ? [
            { pIdx: playerIndex, pState: player },
            { pIdx: rivalIndex, pState: rival },
          ]
        : [{ pIdx: playerIndex, pState: player }];
      for (const { pIdx, pState } of targetPlayers) {
        for (const s of pState.adventureSlots) {
          if (s && cardMatchesKeyword(cardDB.getCardById(s.cardId), 'Nightmare Night') && s.treats === 0) {
            s.treats = 1;
            emitGameEvent(state, 'ON_TREAT_PLACED', { ownerIndex: pIdx, char: s }, firedIds);
            appendLog(state, pIdx, `Put 1 <Treat> on ${cardDB.getCardById(s.cardId)?.name ?? 'Nightmare Night'}.`, 'effect');
          }
        }
      }
    } else {
      const preferred = preferredTargetSlot !== undefined ? player.adventureSlots[preferredTargetSlot] : null;
      const target =
        (preferred && preferred.treats === 0 ? preferred : null) ??
        player.adventureSlots.find((s) => s && s.treats === 0 && cardMatchesKeyword(cardDB.getCardById(s.cardId), 'Nightmare Night')) ??
        player.adventureSlots.find((s) => s && s.treats === 0);
      if (target) {
        target.treats = 1;
        emitGameEvent(state, 'ON_TREAT_PLACED', { ownerIndex: playerIndex, char: target }, firedIds);
        appendLog(state, playerIndex, `Put 1 <Treat> on ${cardDB.getCardById(target.cardId)?.name ?? 'Character'}.`, 'effect');
      }
    }
  }

  // Present tokens
  if (lower.includes('present>')) {
    const presMatch = text.match(/<([^>]+Present)>/);
    const presentName = presMatch ? presMatch[1] : "Twilight Sparkle's Present";
    if (lower.includes('each character in your and your rival')) {
      for (const pState of [player, rival]) {
        for (const s of pState.adventureSlots) {
          if (s) s.presents.push(presentName);
        }
      }
    } else if (lower.includes('each character in your adventure area')) {
      for (const s of player.adventureSlots) {
        if (s) s.presents.push(presentName);
      }
    } else {
      const preferred = preferredTargetSlot !== undefined ? player.adventureSlots[preferredTargetSlot] : null;
      const target = preferred ?? player.adventureSlots.find(Boolean);
      if (target) target.presents.push(presentName);
    }
  }

  // Turn flags & cost reductions
  if (lower.includes('next item gets -2 cost')) {
    player.nextCardCostReduction.item = (player.nextCardCostReduction.item ?? 0) + 2;
    appendLog(state, playerIndex, `Next Item played from Hand this turn gets -2 Harmony Cost.`, 'effect');
  }
  if (lower.includes('next [pet] gets -2 cost')) {
    player.nextCardCostReduction.pet = (player.nextCardCostReduction.pet ?? 0) + 2;
    appendLog(state, playerIndex, `Next [Pet] played from Hand this turn gets -2 Harmony Cost.`, 'effect');
  }
  if (lower.includes('next [nightmare night]') && lower.includes('-2 cost')) {
    player.nextCardCostReduction.nightmareNight = (player.nextCardCostReduction.nightmareNight ?? 0) + 2;
    appendLog(state, playerIndex, `Next [Nightmare Night] card played from Hand this turn gets -2 Harmony Cost.`, 'effect');
  }
  if (lower.includes('add it to hand instead of triggering pre-plan')) {
    player.returnRemovedPlanToHandInsteadOfPreplan = true;
  }
  if (lower.includes('each time a character in your adventure area retires in contact, draw 1 card')) {
    player.drawOnContactRetireThisTurn = true;
  }
  if (lower.includes("each time rival's character retires in contact, draw 1 card")) {
    player.drawOnRivalContactRetireThisTurn = true;
  }
  if (lower.includes("characters in your and your rival's adventure areas won't retire in contact")) {
    player.preventAllContactRetireThisTurn = true;
  } else if (lower.includes("won't retire in contact until the end of turn")) {
    const chosenChar =
      selfChar ??
      (preferredTargetSlot !== undefined && lower.includes('choose 1')
        ? player.adventureSlots[preferredTargetSlot]
        : null);
    if (chosenChar) {
      chosenChar.modifiers.push({
        id: makeUid('mod'),
        inspirationDelta: 0,
        cannotRetireInContact: true,
        expiresAt: 'END_OF_TURN',
        sourceCardName: 'Protection',
      });
    } else if (!lower.includes('choose 1') && !lower.includes('this character')) {
      player.preventContactRetireThisTurn = true;
    }
  }
}
