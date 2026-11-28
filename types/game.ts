export type TurnPhase = 'MULLIGAN' | 'START' | 'MAIN' | 'CONTACT' | 'END' | 'GAME_OVER';

export type AIDifficulty = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
export type AIPersonality = 'Aggressive' | 'Defensive' | 'Control' | 'Synergy' | 'Balanced';

export interface ActiveCardModifier {
  id: string;
  inspirationDelta: number;
  costDelta?: number;
  cannotRetireInContact?: boolean;
  expiresAt: 'END_OF_TURN' | 'END_OF_CONTACT' | 'PERMANENT';
  sourceCardName: string;
}

export interface ItemInstance {
  uid: string;
  cardId: string;
  ownerIndex: 0 | 1;
  activatedThisTurn?: boolean;
}

export interface GrantedActivatedAbility {
  id: string;
  sourceName: string;
  requiresTap: boolean;
  effectText: string;
  expiresAt: 'END_OF_TURN' | 'PERMANENT';
  used?: boolean;
}

export interface CharacterInstance {
  uid: string;
  cardId: string;
  ownerIndex: 0 | 1;
  tapped: boolean;
  treats: number; // BP03 <Treat> counter (max 1 per card rules)
  presents: string[]; // BP04 <Present> token names
  adornedItems: ItemInstance[];
  modifiers: ActiveCardModifier[];
  grantedActivatedAbilities?: GrantedActivatedAbility[];
  movedThisTurn: boolean;
  activatedThisTurn: boolean;
  summonedTurn: number;
}

export interface SceneInstance {
  uid: string;
  cardId: string;
  tapped: boolean;
  faceUp: boolean;
  inspoBoostBlockedThisTurn: boolean;
}

export interface PlanInstance {
  uid: string;
  cardId: string;
  stageIndex: 0 | 1 | 2 | 3; // Stages I..IV
  faceDown: boolean;
}

export interface MulliganPlayerState {
  completed: boolean;
  usedMulligan: boolean;
}

export interface PlayerBattleState {
  playerId: string;
  name: string;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  aiPersonality?: AIPersonality;
  sleeveId?: string;
  playmatId?: string;
  mainCharacterId: string;
  storyDeckIds: string[]; // [I, II, III, IV]
  storyStage: 0 | 1 | 2 | 3 | 4; // 0 = before Stage I, 4 = Stage IV (Victory!)
  plans: PlanInstance[];
  hand: string[]; // cardIds
  mainDeck: string[]; // cardIds (top = index 0)
  sceneDeck: string[]; // cardIds (top = index 0)
  adventureSlots: [CharacterInstance | null, CharacterInstance | null, CharacterInstance | null];
  sceneArea: SceneInstance[];
  retirementArea: string[]; // cardIds
  nextCardCostReduction: {
    all?: number;
    item?: number;
    pet?: number;
    nightmareNight?: number;
  };
  drawOnContactRetireThisTurn: boolean;
  drawOnRivalContactRetireThisTurn?: boolean;
  preventContactRetireThisTurn: boolean;
  preventAllContactRetireThisTurn?: boolean;
  returnRemovedPlanToHandInsteadOfPreplan: boolean;
  sceneTurnedUpThisTurn?: boolean;
  turnTemporaryBuffs: Array<{ targetUid: string; delta: number }>;
}

export interface ContactState {
  currentColumn: 0 | 1 | 2;
  resolvedColumns: [boolean, boolean, boolean];
  awaitingUnopposedChoice: boolean;
  awaitingInspoBoostDecision: boolean;
  inspoBoostActivePlayer: 0 | 1;
  inspoBoostPassed: [boolean, boolean];
  columnBonus: [number, number]; // Temporary bonus for current Contact only
}

export type PendingDecisionKind =
  | 'CHOOSE_MODAL_OPTION'
  | 'CHOOSE_TARGET_SLOT'
  | 'CHOOSE_ITEM_TARGET'
  | 'CHOOSE_SCENE_TARGET'
  | 'CHOOSE_PLAN_TARGET'
  | 'CHOOSE_RETIREMENT_CARD'
  | 'CHOOSE_HAND_CARD'
  | 'REVEAL_TOP_PICK'
  | 'CHOOSE_EMPTY_SLOT'
  | 'CHOOSE_UNOPPOSED_ACTION'
  | 'INSPO_BOOST_OR_PASS'
  | 'UNWRAP_PRESENT_START'
  | 'PREPLAN_TRIGGER_CHOICE';

export interface PendingDecisionOption {
  id: string;
  label: string;
  description?: string;
  cardId?: string;
  slotIndex?: 0 | 1 | 2;
  ownerIndex?: 0 | 1;
  itemUid?: string;
  sceneUid?: string;
  planUid?: string;
  handIndex?: number;
  retirementIndex?: number;
  revealIndex?: number;
}

export interface PendingDecision {
  id: string;
  playerIndex: 0 | 1;
  kind: PendingDecisionKind;
  sourceCardId?: string;
  sourceCardName?: string;
  prompt: string;
  options: PendingDecisionOption[];
  revealedCards?: string[];
  context?: Record<string, unknown>;
}

export type PendingEffectStepType =
  | 'RESOLVE_RAW_TEXT'
  | 'FINISH_EVENT_TO_RETIREMENT'
  | 'FINISH_PREPLAN_TO_RETIREMENT'
  | 'PREPLAN_TRIGGER_CHOICE'
  | 'DISCARD_CHOICE'
  | 'DISCARD_UP_TO'
  | 'OPTIONAL_DISCARD_THEN'
  | 'MOVE_HAND_TO_DECK_BOTTOM'
  | 'MOVE_HAND_TO_PLAN'
  | 'RETIREMENT_PICK'
  | 'REVEAL_TOP_PICK'
  | 'REVEAL_SCENE_DECK_PICK'
  | 'MODAL_BRANCH'
  | 'TARGET_CHARACTER_PICK'
  | 'TARGET_SECOND_CHARACTER_PICK'
  | 'TARGET_ITEM_PICK'
  | 'TARGET_SCENE_PICK'
  | 'TARGET_PLAN_PICK'
  | 'MOVE_CHAR_EMPTY_SLOT'
  | 'SWITCH_CHAR_POSITIONS'
  | 'UNWRAP_PRESENT_CHOICE'
  | 'MOVE_PRESENT_TO_ALLY'
  | 'LOOK_AND_REORDER_PLANS'
  | 'LOOK_TOP_DECK_KEEP_OR_BOTTOM'
  | 'BAKING_LESSON_RIVAL'
  | 'SCENE_DECK_PEEK'
  | 'PREPLAN_ADORN_ITEM'
  | 'PREPLAN_SUMMON_TO_ADVENTURE'
  | 'SOMNAMBULA_GUESS';

export interface CharacterAbilityAvailability {
  hasActivatedAbility: boolean;
  canActivate: boolean;
  costLabel: string;
  actionSummary: string;
  effectText: string;
  blockedReason: string | null;
  requiresHiddenDiscardInText: boolean;
}

export interface PreplanAvailability {
  hasPreplan: boolean;
  canActivate: boolean;
  costLabel: string;
  effectText: string;
  blockedReason: string | null;
  isSelfSummon: boolean;
  isSelfAdorn: boolean;
  isUnconditionalEvent: boolean;
}

export interface PendingEffectStep {
  id: string;
  type: PendingEffectStepType;
  playerIndex: 0 | 1;
  sourceCardId?: string;
  sourceCardName?: string;
  payload: Record<string, unknown>;
}

export interface GameLogEntry {
  id: string;
  turn: number;
  phase: TurnPhase;
  actorIndex: 0 | 1;
  text: string;
  kind: 'phase' | 'play' | 'effect' | 'contact' | 'story' | 'victory';
}

export interface DiceRollResult {
  p0Rolls: number[];
  p1Rolls: number[];
  winner: 0 | 1;
}

export type CharacterEntrySource = 'HAND' | 'PREPLAN' | 'REVEAL_DECK' | 'RETIREMENT' | 'EFFECT';

export interface TriggerExecutionRecord {
  id: string;
  turn: number;
  actionCount: number;
  triggerType: 'appear' | 'farewell' | 'preplan' | 'on_enter';
  cardId: string;
  cardNumber: string;
  cardName: string;
  charUid: string;
  ownerIndex: 0 | 1;
  slotIndex?: 0 | 1 | 2;
  entrySource?: CharacterEntrySource;
  activated: boolean;
  reason: string;
}

export interface GameState {
  matchId: string;
  mode: 'tutorial' | 'casual_ai' | 'campaign' | 'tournament' | 'online_pvp';
  turnNumber: number;
  activePlayer: 0 | 1;
  startingPlayer: 0 | 1;
  diceRoll?: DiceRollResult;
  phase: TurnPhase;
  mulliganState: [MulliganPlayerState, MulliganPlayerState];
  players: [PlayerBattleState, PlayerBattleState];
  contact: ContactState | null;
  pendingDecision: PendingDecision | null;
  pendingEffects: PendingEffectStep[];
  winnerIndex: 0 | 1 | null;
  winReason: string | null;
  log: GameLogEntry[];
  actionCount: number;
  /** Per-CharacterInstance UIDs whose Appear trigger has already resolved (prevents duplicate fires & reconnect replays) */
  firedAppearUids?: string[];
  /** Bounded trigger execution history for audit, debugging, and duplicate-trigger verification */
  triggerHistory?: TriggerExecutionRecord[];
  endStepStage?: { turn: number; stage: 'EOT_TRIGGERED' | 'ERASED' };
  upkeepState?: {
    step: 'ACTIVE_CHOOSE' | 'RIVAL_CHOOSE' | 'RESOLVE';
    activePicks: Array<{ charUid: string; slotIndex: 0 | 1 | 2; presentName: string }>;
    rivalPicks: Array<{ charUid: string; slotIndex: 0 | 1 | 2; presentName: string }>;
  };
}

export type GameAction =
  | { type: 'MULLIGAN_DECISION'; playerIndex: 0 | 1; keep: boolean; bottomOrder?: number[] }
  | { type: 'RESOLVE_DECISION'; playerIndex: 0 | 1; decisionId: string; optionId: string }
  | { type: 'ADVANCE_PHASE'; playerIndex: 0 | 1 }
  | { type: 'PLAY_CHARACTER'; playerIndex: 0 | 1; cardId: string; handIndex: number; slotIndex: 0 | 1 | 2 }
  | { type: 'PLAY_EVENT'; playerIndex: 0 | 1; cardId: string; handIndex: number; targetSlot?: 0 | 1 | 2; targetOwner?: 0 | 1 }
  | { type: 'PLAY_ITEM'; playerIndex: 0 | 1; cardId: string; handIndex: number; targetSlot: 0 | 1 | 2 }
  | { type: 'ACTIVATE_CHARACTER'; playerIndex: 0 | 1; slotIndex: 0 | 1 | 2; targetSlot?: 0 | 1 | 2; targetOwner?: 0 | 1; grantedAbilityId?: string }
  | { type: 'ACTIVATE_ITEM'; playerIndex: 0 | 1; slotIndex: 0 | 1 | 2; itemUid: string; targetSlot?: 0 | 1 | 2 }
  | { type: 'EXPLORE_SCENE'; playerIndex: 0 | 1; sceneUid: string; targetSlot?: 0 | 1 | 2 }
  | { type: 'INSPO_BOOST'; playerIndex: 0 | 1; sceneUid: string }
  | { type: 'PASS_INSPO_BOOST'; playerIndex: 0 | 1 }
  | { type: 'RESOLVE_CONTACT_COLUMN'; playerIndex: 0 | 1 }
  | { type: 'CHOOSE_UNOPPOSED'; playerIndex: 0 | 1; choice: 'PROMOTE' | 'INTERVENE' }
  | { type: 'UNWRAP_PRESENT'; playerIndex: 0 | 1; slotIndex: 0 | 1 | 2; presentIndex: number }
  | { type: 'SKIP_UNWRAPS'; playerIndex: 0 | 1 }
  | { type: 'CONCEDE'; playerIndex: 0 | 1 };

export interface MatchResult {
  matchId: string;
  timestamp: number;
  mode: GameState['mode'];
  opponentName: string;
  difficulty?: AIDifficulty;
  challengeDifficulty?: 'Story' | 'Normal' | 'Hard' | 'Expert';
  won: boolean;
  turns: number;
  playerStoryStage: number;
  opponentStoryStage: number;
  winReason: string;
  playerMainCharacterId?: string;
  opponentMainCharacterId?: string;
}
