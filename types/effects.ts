export type AbilityAuditStatus =
  | 'IMPLEMENTED_VERIFIED'
  | 'IMPLEMENTED_NEEDS_TEST'
  | 'PARTIALLY_IMPLEMENTED'
  | 'MISSING_IMPLEMENTATION'
  | 'AMBIGUOUS_TEXT'
  | 'UNSUPPORTED';

export type AbilityKind =
  | 'appear'
  | 'farewell'
  | 'activated'
  | 'continuous'
  | 'triggered'
  | 'preplan'
  | 'event'
  | 'item_passive'
  | 'item_activated'
  | 'item_replacement'
  | 'item_farewell'
  | 'item_preplan'
  | 'item_granted_passive'
  | 'scene_boost'
  | 'scene_explore'
  | 'story'
  | 'token'
  | 'vanilla';

export type TriggerEventType =
  | 'ON_ENTER_ADVENTURE'
  | 'ON_RETIRE'
  | 'ON_PREPLAN_ACTIVATED'
  | 'ON_STORY_PROMOTE'
  | 'ON_INSPO_BOOST'
  | 'ON_SCENE_EXPLORE'
  | 'ON_SCENE_TURN_UP'
  | 'ON_SCENE_TURN_DOWN'
  | 'ON_EVENT_CAST'
  | 'ON_ITEM_ADORNED'
  | 'ON_ITEM_RETIRED'
  | 'ON_CARD_DISCARDED'
  | 'ON_RIVAL_CARD_DISCARDED'
  | 'ON_CHARACTER_MOVED'
  | 'ON_PLAN_REMOVED'
  | 'ON_PRESENT_PLACED'
  | 'ON_PRESENT_UNWRAPPED'
  | 'ON_TREAT_PLACED'
  | 'ON_TREAT_REMOVED'
  | 'ON_TURN_START'
  | 'ON_TURN_END'
  | 'ON_RIVAL_TURN_START'
  | 'ON_UPKEEP';

export type EffectDuration =
  | 'INSTANT'
  | 'UNTIL_END_OF_TURN'
  | 'UNTIL_END_OF_CONTACT'
  | 'WHILE_ON_FIELD'
  | 'THIS_TURN'
  | 'PERMANENT';

export type ConditionNode =
  | { type: 'NONE' }
  | { type: 'ALL'; children: ConditionNode[] }
  | { type: 'ANY_KEYWORD_IN_AREA'; owner: 'self' | 'rival' | 'either'; area: 'adventure' | 'retirement'; keywords: string[]; excludeSelf?: boolean; minCount?: number }
  | { type: 'NO_KEYWORD_IN_AREA'; owner: 'self' | 'rival'; area: 'adventure'; keyword: string }
  | { type: 'ANY_CARD_TYPE_IN_RETIREMENT'; owner: 'self'; cardType: 'event' | 'item' | 'character'; minCount: number }
  | { type: 'PLAN_COMPARE'; op: 'rival_gt_self' | 'self_gte'; count?: number }
  | { type: 'SCENE_COUNT'; owner: 'self'; filter: 'all' | 'face_up' | 'face_down' | 'untapped' | 'tapped' | 'face_down_tapped'; minCount: number }
  | { type: 'FACE_DOWN_LEQ_FACE_UP' }
  | { type: 'SCENE_TURNED_UP_THIS_TURN' }
  | { type: 'CHAR_COUNT'; owner: 'self' | 'rival' | 'either'; minCount?: number; exactCount?: number; minInspo?: number; hasPresent?: boolean; hasTreat?: boolean; adorned?: boolean; minOtherChars?: number }
  | { type: 'NO_CHAR_IN_AREA'; owner: 'self' }
  | { type: 'HAND_SIZE'; owner: 'self' | 'rival'; minCount: number }
  | { type: 'TARGET_EXISTS'; selector: TargetSelector }
  | { type: 'SELF_HAS_TREAT'; minCount?: number }
  | { type: 'SELF_ADORNED' }
  | { type: 'IS_YOUR_TURN' }
  | { type: 'IS_RIVAL_TURN' }
  | { type: 'LEGACY_TEXT'; expression: string };

export type CostNode =
  | { type: 'NONE' }
  | { type: 'COMPOSITE'; costs: CostNode[] }
  | { type: 'TAP_SELF' }
  | { type: 'DISCARD'; count: number }
  | { type: 'REMOVE_TREAT'; count: number }
  | { type: 'TAP_SCENE'; count: number }
  | { type: 'MOVE_SELF_TO_STORY_PLAN' }
  | { type: 'RETIRE_ADORNED_ITEM' };

export type TargetSelector =
  | { kind: 'SELF' }
  | { kind: 'ALLY_CHAR'; filter?: string; excludeSelf?: boolean; count?: number; tappedOnly?: boolean; hasPresent?: boolean; noPresent?: boolean; hasTreat?: boolean; adornedOnly?: boolean; sameInspoPair?: boolean }
  | { kind: 'RIVAL_CHAR'; filter?: string; count?: number; maxInspo?: number; maxCost?: number; minCost?: number; noPresent?: boolean; tappedOnly?: boolean; untappedOnly?: boolean; distinctSlots?: boolean }
  | { kind: 'ANY_CHAR'; filter?: string; count?: number }
  | { kind: 'SELF_SCENE'; filter: 'any' | 'tapped' | 'untapped' | 'face_down' | 'face_up' | 'face_down_tapped'; count?: number }
  | { kind: 'RIVAL_SCENE'; filter: 'any' | 'tapped' | 'untapped' | 'face_down' | 'face_up'; count?: number }
  | { kind: 'RETIREMENT_CARD'; filter: string; maxCost?: number; count?: number }
  | { kind: 'RIVAL_ADORNED_ITEM'; count?: number }
  | { kind: 'SELF_PRESENT'; count?: number }
  | { kind: 'RIVAL_PLAN'; count?: number };

export type EffectInstruction =
  | { op: 'DRAW'; owner: 'self' | 'rival'; count: number }
  | { op: 'DISCARD'; owner: 'self' | 'rival'; count: number; random?: boolean; upTo?: boolean }
  | { op: 'OPTIONAL_DISCARD_THEN'; count: number; requiredKeywordOr?: string[]; thenInstructions: EffectInstruction[]; rawThenText?: string }
  | { op: 'MILL_TOP_TO_RETIREMENT'; count: number }
  | { op: 'REVEAL_TOP_PICK_TO_HAND'; revealCount: number; pickCount: number; filter: string; restTo: 'retirement' | 'bottom' }
  | { op: 'LOOK_TOP_REORDER_KEEP_OR_BOTTOM'; count: number; keepToHand?: number }
  | { op: 'BUFF_SELF'; delta: number; duration: EffectDuration }
  | { op: 'BUFF_TARGET_CHAR'; owner: 'self' | 'rival'; selector: TargetSelector; delta: number; duration: EffectDuration }
  | { op: 'BUFF_ALL_CHARS'; owner: 'self' | 'rival'; filter?: string; excludeSelf?: boolean; delta: number; duration: EffectDuration }
  | { op: 'RETIRE_TARGET_CHAR'; selector: TargetSelector }
  | { op: 'TAP_TARGET_CHAR'; selector: TargetSelector }
  | { op: 'UNTAP_SELF_CHAR' }
  | { op: 'MOVE_TO_EMPTY_SLOT'; selector: TargetSelector; buffDelta?: number; optional?: boolean }
  | { op: 'SWITCH_POSITIONS'; owner: 'self' | 'rival'; withSelf?: boolean; selector?: TargetSelector }
  | { op: 'PUT_TREAT'; scope: 'self_target' | 'self_all' | 'both_all' | 'self_selected_count'; filter?: string; count?: number }
  | { op: 'REMOVE_TREAT_FROM_SELF'; count: number }
  | { op: 'PUT_PRESENT'; presentOwnerName: string; scope: 'target_self_char' | 'all_self_chars' | 'all_both_chars' | 'target_count'; count?: number }
  | { op: 'UNWRAP_PRESENT'; count: number; freeUnwrap?: boolean }
  | { op: 'MOVE_PRESENT_BETWEEN_CHARS' }
  | { op: 'RETIREMENT_TO_HAND'; filter: string; maxCost?: number; count?: number }
  | { op: 'RETIREMENT_TO_ADVENTURE'; filter: string; maxCost?: number }
  | { op: 'RETIREMENT_TO_PLAN'; filter: string }
  | { op: 'HAND_TO_BOTTOM_DECK'; count: number }
  | { op: 'HAND_TO_PLAN'; count: number }
  | { op: 'SCENE_FLIP'; owner: 'self' | 'rival' | 'both'; toFaceUp: boolean; count: number; tappedOnly?: boolean; alsoUntap?: boolean; alsoTap?: boolean }
  | { op: 'SCENE_UNTAP'; owner: 'self'; count: number }
  | { op: 'SCENE_ADD_TOP'; owner: 'self' }
  | { op: 'SCENE_PEEK_TOP'; count: number }
  | { op: 'SCENE_BOUNCE_TO_DECK'; owner: 'rival'; filter: 'tapped' | 'any' }
  | { op: 'RETIRE_RIVAL_ITEM'; count: number }
  | { op: 'RETIRE_SELF_ADORNED_ITEM'; buffDelta?: number }
  | { op: 'COST_REDUCTION'; targetFilter: string; amount: number; scope: 'next_card_this_turn' | 'while_on_field' }
  | { op: 'PREVENT_CONTACT_RETIRE'; scope: 'self' | 'target_self_char' | 'all_self_chars' | 'all_both_chars' }
  | { op: 'INTERCEPT_PREPLAN_TO_HAND' }
  | { op: 'INSPECT_RIVAL_PLANS'; count: number }
  | { op: 'REORDER_SELF_PLANS' }
  | { op: 'REMOVE_RIVAL_PLAN' }
  | { op: 'MODAL_CHOICE'; prompt: string; rawBranchTexts: string[]; compiledBranches?: EffectInstruction[][] }
  | { op: 'WIN_GAME'; reason: string }
  | { op: 'BAKING_LESSON' }
  | { op: 'SOMNAMBULA_GUESS' }
  | { op: 'PREPLAN_ADORN_ITEM' }
  | { op: 'STORY_REWARD_TEXT'; text: string };

export interface ContinuousModifierSpec {
  target: 'self' | 'all_self' | 'other_self' | 'all_rival' | 'adorned_char' | 'hand_cost_self' | 'hand_cost_all';
  filter?: string;
  inspoDelta?: number;
  scaling?: {
    perCountOf:
      | 'events_in_retirement'
      | 'treats_both_areas'
      | 'chars_both_areas'
      | 'chars_self_area'
      | 'pets_self_area'
      | 'presents_self_area'
      | 'presents_both_areas'
      | 'party_cart_in_retirement'
      | 'items_adorned_self'
      | 'rarity_in_self_area';
    multiplier: number;
    base?: number;
  };
  costDelta?: number;
  turnRestriction?: 'self_turn' | 'rival_turn' | 'always';
  replacementShield?: 'contact_retire' | 'event_retire' | 'contact_return_other_to_hand' | 'item_absorb_contact' | 'item_absorb_any_debuff_rival' | 'item_absorb_any_buff_ally' | 'item_contact_retire_buff_ally';
}

export interface AbilityDefinition {
  id: string;
  sourceCardId: string;
  sourceCardNumber: string;
  sourcePrintedNumber: string;
  sourceName: string;
  subtype: string;
  kind: AbilityKind;
  rawText: string;
  triggerEvent?: TriggerEventType;
  condition: ConditionNode;
  cost: CostNode;
  targetSpec?: TargetSelector;
  instructions: EffectInstruction[];
  continuous?: ContinuousModifierSpec;
  duration: EffectDuration;
  oncePerTurn?: boolean;
  optional?: boolean;
  auditStatus: AbilityAuditStatus;
  auditNotes?: string;
}

export interface CardAbilityCompilation {
  cardId: string;
  cardNumber: string;
  printedNumber: string;
  name: string;
  subtype: string;
  abilities: AbilityDefinition[];
  overallStatus: AbilityAuditStatus;
  statusReason: string;
  isVanilla: boolean;
}
