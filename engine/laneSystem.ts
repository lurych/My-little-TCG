import type { CharacterInstance, GameState } from '../types/game.ts';

/**
 * Authoritative Adventure Area Lane System for Legends of Equestria (Kayou MLP TCG Ruleset).
 *
 * Single source of truth used by:
 * - Game engine (card placement, Contact Phase resolution, Unopposed choices, targeting)
 * - Effect resolver (Appear/Farewell/Pre-plan summons, movement, position-switching, targeting)
 * - AI opponent & Tutorial coach
 * - Authoritative multiplayer server (WebSocket validation & state sync)
 * - Battlefield UI & Developer Match Simulator
 *
 * Authoritative Player Left-to-Right Order:
 * - Lane 1 (index 0): LEFT
 * - Lane 2 (index 1): MIDDLE
 * - Lane 3 (index 2): RIGHT
 *
 * Mirrored NPC / Adventure Mode Alignment (player perspective):
 * - Left column:   Player Lane 1 (index 0) <-> NPC Lane 3 (index 2)
 * - Middle column: Player Lane 2 (index 1) <-> NPC Lane 2 (index 1)
 * - Right column:  Player Lane 3 (index 2) <-> NPC Lane 1 (index 0)
 */

export type LaneIndex = 0 | 1 | 2;
export type LaneNumber = 1 | 2 | 3;
export type LanePosition = 'left' | 'middle' | 'right';

export interface AuthoritativeLaneMeta {
  readonly index: LaneIndex;
  readonly number: LaneNumber;
  readonly position: LanePosition;
  readonly shortLabel: `L${LaneNumber}`;
  readonly playerLabel: `Lane ${LaneNumber}`;
  readonly rivalLabel: `Rival Lane ${LaneNumber}`;
}

export const AUTHORITATIVE_LANES: readonly [
  AuthoritativeLaneMeta,
  AuthoritativeLaneMeta,
  AuthoritativeLaneMeta,
] = Object.freeze([
  Object.freeze({
    index: 0,
    number: 1,
    position: 'left',
    shortLabel: 'L1',
    playerLabel: 'Lane 1',
    rivalLabel: 'Rival Lane 1',
  }),
  Object.freeze({
    index: 1,
    number: 2,
    position: 'middle',
    shortLabel: 'L2',
    playerLabel: 'Lane 2',
    rivalLabel: 'Rival Lane 2',
  }),
  Object.freeze({
    index: 2,
    number: 3,
    position: 'right',
    shortLabel: 'L3',
    playerLabel: 'Lane 3',
    rivalLabel: 'Rival Lane 3',
  }),
] as const);

/** Authoritative left-to-right player display & Contact resolution order: [0, 1, 2] (Lane 1 -> Lane 2 -> Lane 3). */
export const LANE_DISPLAY_ORDER: readonly [0, 1, 2] = Object.freeze([0, 1, 2] as const);

/** Horizontally mirrored opponent left-to-right display order for NPC battles: [2, 1, 0] (NPC Lane 3 -> Lane 2 -> Lane 1). */
export const MIRRORED_OPPONENT_LANE_ORDER: readonly [2, 1, 0] = Object.freeze([2, 1, 0] as const);

/** Authoritative Contact Phase resolution order (Lane 1 -> Lane 2 -> Lane 3). */
export const CONTACT_LANE_ORDER: readonly [0, 1, 2] = LANE_DISPLAY_ORDER;

/**
 * Returns true when a match uses horizontally mirrored NPC opposing lanes
 * (Player Lane 1 opposite NPC Lane 3, Player Lane 2 opposite NPC Lane 2, Player Lane 3 opposite NPC Lane 1).
 * Online PvP (`online_pvp`) remains strictly untouched.
 */
export function isMirroredNpcBattle(
  state?: Pick<GameState, 'mode' | 'players'> | null
): boolean {
  if (!state) return false;
  if (state.mode === 'online_pvp') return false;
  if (state.mode === 'campaign' || state.mode === 'tournament' || state.mode === 'tutorial') {
    return true;
  }
  return Boolean(state.players[0]?.isAI || state.players[1]?.isAI);
}

export function isValidLaneIndex(value: unknown): value is LaneIndex {
  return value === 0 || value === 1 || value === 2;
}

export function getLaneMeta(index: LaneIndex): AuthoritativeLaneMeta {
  return AUTHORITATIVE_LANES[index];
}

export function getLaneNumber(index: LaneIndex): LaneNumber {
  return AUTHORITATIVE_LANES[index].number;
}

export function getLanePosition(index: LaneIndex): LanePosition {
  return AUTHORITATIVE_LANES[index].position;
}

export function getLaneLabel(index: LaneIndex, isRival = false): string {
  const meta = AUTHORITATIVE_LANES[index];
  return isRival ? meta.rivalLabel : meta.playerLabel;
}

/**
 * Returns the opposing Adventure Area lane index directly across from `index`.
 * - In mirrored NPC / Adventure battles: Lane 1 (0) <-> NPC Lane 3 (2), Lane 2 (1) <-> NPC Lane 2 (1), Lane 3 (2) <-> NPC Lane 1 (0).
 * - In non-mirrored / Online PvP mode (or when omitted): index <-> index.
 */
export function getOpposingLaneIndex(
  index: LaneIndex,
  mirroredOrState?: boolean | Pick<GameState, 'mode' | 'players'> | null
): LaneIndex {
  const mirrored =
    typeof mirroredOrState === 'boolean' ? mirroredOrState : isMirroredNpcBattle(mirroredOrState);
  return mirrored ? ((2 - index) as LaneIndex) : index;
}

/**
 * Resolves which Adventure Area slot index belongs to `playerIndex` during a Contact clash
 * initiated in `activeColumn` by `state.activePlayer`.
 * - For the active attacking player: `activeColumn`.
 * - For the defending rival player: `getOpposingLaneIndex(activeColumn, state)`.
 */
export function getContactSlotForPlayer(
  state: Pick<GameState, 'mode' | 'players' | 'activePlayer'>,
  playerIndex: 0 | 1,
  activeColumn: LaneIndex
): LaneIndex {
  return playerIndex === state.activePlayer
    ? activeColumn
    : getOpposingLaneIndex(activeColumn, state);
}

/**
 * Returns the left-to-right visual rendering order of the viewer's own Adventure Area lanes.
 * Always [0, 1, 2] (Lane 1 Left, Lane 2 Middle, Lane 3 Right).
 */
export function getLaneDisplayOrderForPerspective(_viewerSeatIndex: 0 | 1): readonly [0, 1, 2] {
  return LANE_DISPLAY_ORDER;
}

/**
 * Returns the left-to-right visual rendering order of the opponent's Adventure Area lanes.
 * - Mirrored NPC battles: [2, 1, 0] (NPC Lane 3 Left, NPC Lane 2 Middle, NPC Lane 1 Right).
 * - Online PvP / non-mirrored: [0, 1, 2].
 */
export function getOpponentLaneDisplayOrder(
  state?: Pick<GameState, 'mode' | 'players'> | null
): readonly [LaneIndex, LaneIndex, LaneIndex] {
  return isMirroredNpcBattle(state) ? MIRRORED_OPPONENT_LANE_ORDER : LANE_DISPLAY_ORDER;
}

/**
 * Returns all empty lane indices in authoritative left-to-right order (Lane 1 -> Lane 2 -> Lane 3).
 */
export function getEmptyLaneIndices(
  slots: readonly [CharacterInstance | null, CharacterInstance | null, CharacterInstance | null]
): LaneIndex[] {
  return LANE_DISPLAY_ORDER.filter((idx) => slots[idx] === null);
}

/**
 * Returns all occupied lane indices in authoritative left-to-right order (Lane 1 -> Lane 2 -> Lane 3).
 */
export function getOccupiedLaneIndices(
  slots: readonly [CharacterInstance | null, CharacterInstance | null, CharacterInstance | null]
): LaneIndex[] {
  return LANE_DISPLAY_ORDER.filter((idx) => slots[idx] !== null);
}
