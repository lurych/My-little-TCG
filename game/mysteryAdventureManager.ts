import { isRegionUnlocked } from '../data/locations/equestriaLocations.ts';
import {
  MYSTERY_CHAPTERS,
  MYSTERY_CLUES,
  SECRET_CHALLENGES,
  SECRET_PATHS,
  getMysteryChapterById,
  getMysteryClueById,
  getSecretChallengeById,
  getSecretPathById,
} from '../data/progression/mysteryAdventureData.ts';
import {
  evaluateRegionCompletion,
  getRegionGateById,
} from '../data/progression/storyProgressionGates.ts';
import type {
  MysteryAdventureState,
  MysteryChapter,
  MysteryChapterObjective,
  PlayerSaveState,
  RegionId,
  SecretBattleChallenge,
  SecretBattleOutcomeSummary,
  SecretBattleRecord,
  SecretPath,
} from '../types/rpg.ts';

function xpForLevel(level: number): number {
  return 100 + (level - 1) * 75;
}

function addXpLocal(save: PlayerSaveState, amount: number): PlayerSaveState {
  if (amount <= 0) return save;
  let xp = save.xp + amount;
  let level = save.level;
  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
  }
  return { ...save, xp, level };
}

export function createDefaultMysteryAdventureState(): MysteryAdventureState {
  return {
    hubVisited: false,
    discoveredClueIds: [],
    discoveredPathIds: [],
    completedMysteryChapterIds: [],
    claimedMysteryChapterIds: [],
    claimedRegionCompletionIds: [],
    activeSecretBattle: null,
    settledSecretAttemptIds: [],
    secretBattleRecords: {},
    secretTransactions: [],
    journalEntries: [],
  };
}

export function normalizeMysteryAdventureState(
  raw?: Partial<MysteryAdventureState> | null
): MysteryAdventureState {
  const base = createDefaultMysteryAdventureState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    hubVisited: Boolean(raw.hubVisited),
    hubVisitedAt: typeof raw.hubVisitedAt === 'number' ? raw.hubVisitedAt : undefined,
    discoveredClueIds: Array.isArray(raw.discoveredClueIds)
      ? Array.from(new Set(raw.discoveredClueIds.filter((x): x is string => typeof x === 'string')))
      : [],
    discoveredPathIds: Array.isArray(raw.discoveredPathIds)
      ? Array.from(new Set(raw.discoveredPathIds.filter((x): x is string => typeof x === 'string')))
      : [],
    completedMysteryChapterIds: Array.isArray(raw.completedMysteryChapterIds)
      ? Array.from(new Set(raw.completedMysteryChapterIds.filter((x): x is string => typeof x === 'string')))
      : [],
    claimedMysteryChapterIds: Array.isArray(raw.claimedMysteryChapterIds)
      ? Array.from(new Set(raw.claimedMysteryChapterIds.filter((x): x is string => typeof x === 'string')))
      : [],
    claimedRegionCompletionIds: Array.isArray(raw.claimedRegionCompletionIds)
      ? Array.from(new Set(raw.claimedRegionCompletionIds.filter((x): x is RegionId => typeof x === 'string')))
      : [],
    activeSecretBattle:
      raw.activeSecretBattle &&
      typeof raw.activeSecretBattle.attemptId === 'string' &&
      typeof raw.activeSecretBattle.challengeId === 'string'
        ? {
            attemptId: raw.activeSecretBattle.attemptId,
            challengeId: raw.activeSecretBattle.challengeId,
            stakeBits: Math.max(0, Math.floor(Number(raw.activeSecretBattle.stakeBits) || 0)),
            packSetCode: String(raw.activeSecretBattle.packSetCode || 'BP01'),
            startedAt: Number(raw.activeSecretBattle.startedAt) || Date.now(),
            isFirstClearEligible: Boolean(raw.activeSecretBattle.isFirstClearEligible),
          }
        : null,
    settledSecretAttemptIds: Array.isArray(raw.settledSecretAttemptIds)
      ? Array.from(new Set(raw.settledSecretAttemptIds.filter((x): x is string => typeof x === 'string'))).slice(-120)
      : [],
    secretBattleRecords:
      raw.secretBattleRecords && typeof raw.secretBattleRecords === 'object'
        ? { ...raw.secretBattleRecords }
        : {},
    secretTransactions: Array.isArray(raw.secretTransactions)
      ? raw.secretTransactions.slice(-60)
      : [],
    journalEntries: Array.isArray(raw.journalEntries)
      ? Array.from(new Set(raw.journalEntries.filter((x): x is string => typeof x === 'string')))
      : [],
  };
}

export function getMysteryState(save: PlayerSaveState): MysteryAdventureState {
  return normalizeMysteryAdventureState(save.mysteryAdventure);
}

// ============================================================================
// CLUE, PATH, CHAPTER & CHALLENGE REQUIREMENT EVALUATORS
// ============================================================================

export function isObjectiveComplete(
  obj: MysteryChapterObjective,
  save: PlayerSaveState
): boolean {
  const m = getMysteryState(save);
  switch (obj.kind) {
    case 'visit_hub':
      return m.hubVisited;
    case 'discover_clue':
      if (obj.targetId) return m.discoveredClueIds.includes(obj.targetId);
      return m.discoveredClueIds.length >= (obj.requiredCount ?? 1);
    case 'discover_path':
      if (obj.targetId) return m.discoveredPathIds.includes(obj.targetId);
      return m.discoveredPathIds.length >= (obj.requiredCount ?? 1);
    case 'win_secret_battle':
      if (obj.targetId) return (m.secretBattleRecords[obj.targetId]?.wins ?? 0) > 0;
      return (
        Object.values(m.secretBattleRecords).filter((r) => r.wins > 0).length >=
        (obj.requiredCount ?? 1)
      );
    case 'unlock_region':
      return obj.targetId ? isRegionUnlocked(obj.targetId as RegionId, save.unlockedLocations) : false;
    case 'complete_quest':
      return obj.targetId ? save.completedQuests.includes(obj.targetId) : false;
    default:
      return false;
  }
}

export function isMysteryChapterUnlocked(chapter: MysteryChapter, save: PlayerSaveState): boolean {
  const m = getMysteryState(save);
  if (chapter.requiredPrevChapterId && !m.completedMysteryChapterIds.includes(chapter.requiredPrevChapterId)) {
    return false;
  }
  if (chapter.requiredRegionId && !isRegionUnlocked(chapter.requiredRegionId, save.unlockedLocations)) {
    return false;
  }
  return true;
}

export function isMysteryChapterComplete(chapter: MysteryChapter, save: PlayerSaveState): boolean {
  return chapter.objectives.every((obj) => isObjectiveComplete(obj, save));
}

export function canDiscoverSecretPath(
  path: SecretPath,
  save: PlayerSaveState
): { eligible: boolean; missingReasons: string[] } {
  const m = getMysteryState(save);
  const missingReasons: string[] = [];

  if (!isRegionUnlocked(path.requiredRegionId, save.unlockedLocations)) {
    missingReasons.push(`Unlock the ${path.requiredRegionId.replace('_', ' ')} region`);
  }
  if (path.requiredLocationId && !save.unlockedLocations.includes(path.requiredLocationId)) {
    missingReasons.push(`Unlock ${path.requiredLocationId.replace(/_/g, ' ')}`);
  }
  if (path.requiredQuestId && !save.completedQuests.includes(path.requiredQuestId)) {
    missingReasons.push(`Complete required story quest`);
  }
  if (path.requiredPrevChallengeId && (m.secretBattleRecords[path.requiredPrevChallengeId]?.wins ?? 0) === 0) {
    const prev = getSecretChallengeById(path.requiredPrevChallengeId);
    missingReasons.push(`Defeat ${prev?.opponentName ?? 'earlier Secret Guardian'} first`);
  }
  for (const clueId of path.requiredClueIds) {
    if (!m.discoveredClueIds.includes(clueId)) {
      const clue = getMysteryClueById(clueId);
      missingReasons.push(`Discover clue: ${clue?.title ?? clueId}`);
    }
  }

  return { eligible: missingReasons.length === 0, missingReasons };
}

export function evaluateSecretChallengeAccess(
  challenge: SecretBattleChallenge,
  save: PlayerSaveState
): {
  unlocked: boolean;
  canAffordStake: boolean;
  bountyAlreadyClaimed: boolean;
  effectiveStakeBits: number;
  missingReasons: string[];
} {
  const m = getMysteryState(save);
  const missingReasons: string[] = [];

  if (!m.discoveredPathIds.includes(challenge.requiredPathId)) {
    const p = getSecretPathById(challenge.requiredPathId);
    missingReasons.push(`Discover hidden path: ${p?.name ?? challenge.requiredPathId}`);
  }
  if (!isRegionUnlocked(challenge.requiredRegionId, save.unlockedLocations)) {
    missingReasons.push(`Unlock ${challenge.requiredRegionId.replace('_', ' ')} region`);
  }
  if (challenge.requiredQuestId && !save.completedQuests.includes(challenge.requiredQuestId)) {
    missingReasons.push('Complete required main story quest');
  }
  if (
    challenge.requiredPrevChallengeId &&
    (m.secretBattleRecords[challenge.requiredPrevChallengeId]?.wins ?? 0) === 0
  ) {
    const prev = getSecretChallengeById(challenge.requiredPrevChallengeId);
    missingReasons.push(`Defeat ${prev?.opponentName ?? 'previous Secret Guardian'} first`);
  }
  if (challenge.requiredStoryComplete && !save.explorerCompleted && !save.completedQuests.includes('q-ch5-celestia')) {
    missingReasons.push('Complete the main story campaign');
  }

  const record = m.secretBattleRecords[challenge.id];
  const bountyAlreadyClaimed = Boolean(record?.fivePackBountyClaimed);
  // Once the 5-Pack Grand Bounty has been claimed, players can still rematch cleanly without re-farming 5 packs
  const effectiveStakeBits = bountyAlreadyClaimed ? 0 : challenge.stakeBits;
  const canAffordStake = save.bits >= effectiveStakeBits;

  return {
    unlocked: missingReasons.length === 0,
    canAffordStake,
    bountyAlreadyClaimed,
    effectiveStakeBits,
    missingReasons,
  };
}

// ============================================================================
// AUTOMATIC CLUE & PATH SYNCHRONIZATION (called after POI/NPC/Quest/Hub events)
// ============================================================================

/**
 * Non-destructively syncs discovered clues, auto-revealed secret paths, and
 * completed Mystery Chapters whenever the player explores Equestria, inspects POIs,
 * meets NPCs, completes quests, or visits the Mystery Hub.
 */
export function syncMysteryDiscoveriesInSave(save: PlayerSaveState): {
  save: PlayerSaveState;
  newlyDiscoveredClueIds: string[];
  newlyDiscoveredPathIds: string[];
  newlyCompletedChapterIds: string[];
} {
  const m = getMysteryState(save);
  const clueSet = new Set(m.discoveredClueIds);
  const pathSet = new Set(m.discoveredPathIds);
  const completedChSet = new Set(m.completedMysteryChapterIds);
  const journalSet = new Set(m.journalEntries);
  const newlyDiscoveredClueIds: string[] = [];
  const newlyDiscoveredPathIds: string[] = [];
  const newlyCompletedChapterIds: string[] = [];

  const metSet = new Set<string>([
    ...(save.metNpcIds ?? []),
    ...Object.keys(save.friendship ?? {}).filter((id) => (save.friendship[id] ?? 0) > 0),
    ...save.defeatedNpcIds,
  ]);
  const totalSecretWins = Object.values(m.secretBattleRecords).filter((r) => r.wins > 0).length;

  // Multi-pass so chained clues unlock cleanly in order
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;

    for (const clue of MYSTERY_CLUES) {
      if (clueSet.has(clue.id)) continue;
      if (clue.requiredRegionId && !isRegionUnlocked(clue.requiredRegionId, save.unlockedLocations)) {
        continue;
      }
      if (clue.requiredClueId && !clueSet.has(clue.requiredClueId)) {
        continue;
      }

      let triggered = false;
      if (clue.sourceType === 'mystery_hub' && m.hubVisited) {
        triggered = true;
      } else if (clue.sourceType === 'poi' && clue.sourceRefId && save.discoveredPois.includes(clue.sourceRefId)) {
        triggered = true;
      } else if (
        clue.sourceType === 'easter_egg' &&
        clue.sourceRefId &&
        (save.discoveredEasterEggs ?? []).includes(clue.sourceRefId)
      ) {
        triggered = true;
      } else if (clue.sourceType === 'npc_talk' && clue.sourceRefId && metSet.has(clue.sourceRefId)) {
        triggered = true;
      } else if (clue.sourceType === 'quest_complete') {
        if (
          (clue.sourceRefId && save.completedQuests.includes(clue.sourceRefId)) ||
          (clue.id === 'clue-sixth-folio-fragment' && totalSecretWins >= 3)
        ) {
          triggered = true;
        }
      }

      if (triggered) {
        clueSet.add(clue.id);
        journalSet.add(`Clue: ${clue.title} — ${clue.discoveryText}`);
        newlyDiscoveredClueIds.push(clue.id);
        changed = true;
      }
    }

    const tempSave: PlayerSaveState = {
      ...save,
      mysteryAdventure: {
        ...m,
        discoveredClueIds: Array.from(clueSet),
        discoveredPathIds: Array.from(pathSet),
        completedMysteryChapterIds: Array.from(completedChSet),
        journalEntries: Array.from(journalSet),
      },
    };

    for (const path of SECRET_PATHS) {
      if (pathSet.has(path.id)) continue;
      const check = canDiscoverSecretPath(path, tempSave);
      if (check.eligible) {
        pathSet.add(path.id);
        journalSet.add(`Secret Path Revealed: ${path.name} (${path.subtitle})`);
        newlyDiscoveredPathIds.push(path.id);
        changed = true;
      }
    }

    if (!changed) break;
  }

  const intermediateSave: PlayerSaveState = {
    ...save,
    mysteryAdventure: {
      ...m,
      discoveredClueIds: Array.from(clueSet),
      discoveredPathIds: Array.from(pathSet),
      completedMysteryChapterIds: Array.from(completedChSet),
      journalEntries: Array.from(journalSet),
    },
  };

  for (const ch of MYSTERY_CHAPTERS) {
    if (completedChSet.has(ch.id)) continue;
    if (isMysteryChapterUnlocked(ch, intermediateSave) && isMysteryChapterComplete(ch, intermediateSave)) {
      completedChSet.add(ch.id);
      newlyCompletedChapterIds.push(ch.id);
    }
  }

  let updatedSave: PlayerSaveState = {
    ...save,
    mysteryAdventure: {
      ...m,
      discoveredClueIds: Array.from(clueSet),
      discoveredPathIds: Array.from(pathSet),
      completedMysteryChapterIds: Array.from(completedChSet),
      journalEntries: Array.from(journalSet),
    },
  };

  // Grant one-time clue discovery rewards safely
  let bonusBits = 0;
  let bonusXp = 0;
  const claimedSet = new Set(updatedSave.claimedRewardIds ?? []);
  for (const clueId of newlyDiscoveredClueIds) {
    const key = `mystery_clue:${clueId}`;
    if (!claimedSet.has(key)) {
      const clue = getMysteryClueById(clueId);
      if (clue) {
        bonusBits += clue.rewardBits;
        bonusXp += clue.rewardXp;
        claimedSet.add(key);
      }
    }
  }
  if (bonusBits > 0 || bonusXp > 0) {
    updatedSave = addXpLocal(
      {
        ...updatedSave,
        bits: updatedSave.bits + bonusBits,
        claimedRewardIds: Array.from(claimedSet),
      },
      bonusXp
    );
  }

  return {
    save: updatedSave,
    newlyDiscoveredClueIds,
    newlyDiscoveredPathIds,
    newlyCompletedChapterIds,
  };
}

// ============================================================================
// AUTHORITATIVE MYSTERY & SECRET BATTLE STATE TRANSITIONS
// ============================================================================

export function visitMysteryHubInSave(save: PlayerSaveState): {
  save: PlayerSaveState;
  firstVisit: boolean;
  newlyDiscoveredClueIds: string[];
  newlyDiscoveredPathIds: string[];
} {
  const m = getMysteryState(save);
  const firstVisit = !m.hubVisited;
  const nextBase: PlayerSaveState = {
    ...save,
    mysteryAdventure: {
      ...m,
      hubVisited: true,
      hubVisitedAt: m.hubVisitedAt ?? Date.now(),
    },
  };
  const synced = syncMysteryDiscoveriesInSave(nextBase);
  return {
    save: synced.save,
    firstVisit,
    newlyDiscoveredClueIds: synced.newlyDiscoveredClueIds,
    newlyDiscoveredPathIds: synced.newlyDiscoveredPathIds,
  };
}

export function discoverMysteryClueInSave(
  save: PlayerSaveState,
  clueId: string
): {
  save: PlayerSaveState;
  discovered: boolean;
  alreadyDiscovered: boolean;
  error?: string;
  newlyDiscoveredPathIds: string[];
} {
  const clue = getMysteryClueById(clueId);
  if (!clue) {
    return { save, discovered: false, alreadyDiscovered: false, error: 'Unknown mystery clue.', newlyDiscoveredPathIds: [] };
  }
  const m = getMysteryState(save);
  if (m.discoveredClueIds.includes(clueId)) {
    return { save, discovered: false, alreadyDiscovered: true, newlyDiscoveredPathIds: [] };
  }
  if (clue.requiredRegionId && !isRegionUnlocked(clue.requiredRegionId, save.unlockedLocations)) {
    return { save, discovered: false, alreadyDiscovered: false, error: 'Unlock this region first before investigating this clue.', newlyDiscoveredPathIds: [] };
  }
  if (clue.requiredClueId && !m.discoveredClueIds.includes(clue.requiredClueId)) {
    const req = getMysteryClueById(clue.requiredClueId);
    return {
      save,
      discovered: false,
      alreadyDiscovered: false,
      error: `Discover "${req?.title ?? clue.requiredClueId}" first.`,
      newlyDiscoveredPathIds: [],
    };
  }

  const claimedSet = new Set(save.claimedRewardIds ?? []);
  const claimKey = `mystery_clue:${clueId}`;
  const grantReward = !claimedSet.has(claimKey);
  if (grantReward) claimedSet.add(claimKey);

  let nextSave: PlayerSaveState = {
    ...save,
    bits: save.bits + (grantReward ? clue.rewardBits : 0),
    claimedRewardIds: Array.from(claimedSet),
    mysteryAdventure: {
      ...m,
      discoveredClueIds: [...m.discoveredClueIds, clueId],
      journalEntries: Array.from(new Set([...m.journalEntries, `Clue: ${clue.title} — ${clue.discoveryText}`])),
    },
  };
  if (grantReward) {
    nextSave = addXpLocal(nextSave, clue.rewardXp);
  }
  const synced = syncMysteryDiscoveriesInSave(nextSave);
  return {
    save: synced.save,
    discovered: true,
    alreadyDiscovered: false,
    newlyDiscoveredPathIds: synced.newlyDiscoveredPathIds,
  };
}

export function discoverSecretPathInSave(
  save: PlayerSaveState,
  pathId: string
): { save: PlayerSaveState; discovered: boolean; alreadyDiscovered: boolean; error?: string } {
  const path = getSecretPathById(pathId);
  if (!path) {
    return { save, discovered: false, alreadyDiscovered: false, error: 'Unknown secret path.' };
  }
  const m = getMysteryState(save);
  if (m.discoveredPathIds.includes(pathId)) {
    return { save, discovered: false, alreadyDiscovered: true };
  }
  const check = canDiscoverSecretPath(path, save);
  if (!check.eligible) {
    return {
      save,
      discovered: false,
      alreadyDiscovered: false,
      error: check.missingReasons[0] ?? 'Prerequisites not met to reveal this path.',
    };
  }

  const nextSave: PlayerSaveState = {
    ...save,
    mysteryAdventure: {
      ...m,
      discoveredPathIds: [...m.discoveredPathIds, pathId],
      journalEntries: Array.from(new Set([...m.journalEntries, `Secret Path Revealed: ${path.name} (${path.subtitle})`])),
    },
  };
  const synced = syncMysteryDiscoveriesInSave(nextSave);
  return { save: synced.save, discovered: true, alreadyDiscovered: false };
}

export function claimMysteryChapterRewardInSave(
  save: PlayerSaveState,
  chapterId: string
): { save: PlayerSaveState; claimed: boolean; alreadyClaimed: boolean; error?: string } {
  const chapter = getMysteryChapterById(chapterId);
  if (!chapter) {
    return { save, claimed: false, alreadyClaimed: false, error: 'Unknown mystery chapter.' };
  }
  const syncedBefore = syncMysteryDiscoveriesInSave(save).save;
  const m = getMysteryState(syncedBefore);
  const claimKey = `mystery_chapter:${chapterId}`;

  if (
    m.claimedMysteryChapterIds.includes(chapterId) ||
    (syncedBefore.claimedRewardIds ?? []).includes(claimKey)
  ) {
    return { save: syncedBefore, claimed: false, alreadyClaimed: true };
  }
  if (!isMysteryChapterUnlocked(chapter, syncedBefore) || !isMysteryChapterComplete(chapter, syncedBefore)) {
    return {
      save: syncedBefore,
      claimed: false,
      alreadyClaimed: false,
      error: 'Complete all objectives in this Mystery Chapter before claiming its reward.',
    };
  }

  const packs = { ...syncedBefore.unopenedPacks };
  packs[chapter.rewards.packSetCode] = (packs[chapter.rewards.packSetCode] ?? 0) + chapter.rewards.packs;
  const cosmetics = chapter.rewards.cosmeticId
    ? Array.from(new Set([...syncedBefore.unlockedCosmetics, chapter.rewards.cosmeticId]))
    : syncedBefore.unlockedCosmetics;

  let nextSave: PlayerSaveState = {
    ...syncedBefore,
    bits: syncedBefore.bits + chapter.rewards.bits,
    unopenedPacks: packs,
    unlockedCosmetics: cosmetics,
    claimedRewardIds: Array.from(new Set([...(syncedBefore.claimedRewardIds ?? []), claimKey])),
    mysteryAdventure: {
      ...m,
      completedMysteryChapterIds: Array.from(new Set([...m.completedMysteryChapterIds, chapterId])),
      claimedMysteryChapterIds: Array.from(new Set([...m.claimedMysteryChapterIds, chapterId])),
      journalEntries: Array.from(new Set([...m.journalEntries, chapter.rewards.journalTitle])),
    },
  };
  nextSave = addXpLocal(nextSave, chapter.rewards.xp);
  const finalSynced = syncMysteryDiscoveriesInSave(nextSave).save;
  return { save: finalSynced, claimed: true, alreadyClaimed: false };
}

export function claimRegionCompletionRewardInSave(
  save: PlayerSaveState,
  regionId: RegionId
): { save: PlayerSaveState; claimed: boolean; alreadyClaimed: boolean; error?: string } {
  const gate = getRegionGateById(regionId);
  if (!gate) {
    return { save, claimed: false, alreadyClaimed: false, error: 'Unknown Equestria region.' };
  }
  const report = evaluateRegionCompletion(regionId, save);
  const m = getMysteryState(save);
  const claimKey = `region_complete:${regionId}`;

  if (
    report.rewardClaimed ||
    m.claimedRegionCompletionIds.includes(regionId) ||
    (save.claimedRewardIds ?? []).includes(claimKey)
  ) {
    return { save, claimed: false, alreadyClaimed: true };
  }
  if (!report.isComplete) {
    return {
      save,
      claimed: false,
      alreadyClaimed: false,
      error: report.remainingRequirements[0] ?? 'Complete all regional requirements first.',
    };
  }

  const packs = { ...save.unopenedPacks };
  packs[gate.completionReward.packSetCode] =
    (packs[gate.completionReward.packSetCode] ?? 0) + gate.completionReward.packs;

  let nextSave: PlayerSaveState = {
    ...save,
    bits: save.bits + gate.completionReward.bits,
    unopenedPacks: packs,
    claimedRewardIds: Array.from(new Set([...(save.claimedRewardIds ?? []), claimKey])),
    mysteryAdventure: {
      ...m,
      claimedRegionCompletionIds: Array.from(new Set([...m.claimedRegionCompletionIds, regionId])),
      journalEntries: Array.from(
        new Set([...m.journalEntries, `Region Mastered: ${gate.name} — ${gate.completionReward.title}`])
      ),
    },
  };
  nextSave = addXpLocal(nextSave, gate.completionReward.xp);
  return { save: nextSave, claimed: true, alreadyClaimed: false };
}

// ============================================================================
// SECRET BATTLE HIGH-STAKES ESCROW & IDEMPOTENT SETTLEMENT
// ============================================================================

/**
 * Validates access and atomically escrows the configured Bits stake before
 * starting a Secret Battle.
 * - Prevents entering without sufficient Bits.
 * - Prevents losing more Bits than owned (save.bits never drops below 0).
 * - Prevents duplicate stake locks for the same attemptId.
 * - If an earlier attempt was abandoned (refresh/quit mid-match), its escrowed
 *   stake stays forfeited cleanly rather than being refunded.
 */
export function startSecretBattleStakeInSave(
  save: PlayerSaveState,
  challengeId: string,
  attemptId: string
): {
  save: PlayerSaveState;
  started: boolean;
  stakeLocked: number;
  isFirstClearEligible: boolean;
  error?: string;
} {
  const challenge = getSecretChallengeById(challengeId);
  if (!challenge) {
    return { save, started: false, stakeLocked: 0, isFirstClearEligible: false, error: 'Unknown Secret Challenge.' };
  }
  const cleanAttemptId = String(attemptId || '').trim();
  if (!cleanAttemptId || cleanAttemptId.length > 100) {
    return { save, started: false, stakeLocked: 0, isFirstClearEligible: false, error: 'Invalid battle attempt token.' };
  }

  const m = getMysteryState(save);
  if (m.settledSecretAttemptIds.includes(cleanAttemptId)) {
    return { save, started: false, stakeLocked: 0, isFirstClearEligible: false, error: 'This battle attempt was already settled.' };
  }
  if (m.activeSecretBattle?.attemptId === cleanAttemptId) {
    return {
      save,
      started: true,
      stakeLocked: m.activeSecretBattle.stakeBits,
      isFirstClearEligible: m.activeSecretBattle.isFirstClearEligible,
    };
  }

  const access = evaluateSecretChallengeAccess(challenge, save);
  if (!access.unlocked) {
    return {
      save,
      started: false,
      stakeLocked: 0,
      isFirstClearEligible: false,
      error: access.missingReasons[0] ?? 'This Secret Challenge is still locked.',
    };
  }

  const stakeToLock = access.effectiveStakeBits;
  if (save.bits < stakeToLock) {
    return {
      save,
      started: false,
      stakeLocked: 0,
      isFirstClearEligible: !access.bountyAlreadyClaimed,
      error: `Not enough Harmony Bits. You need ${stakeToLock} Bits (you have ${save.bits} Bits).`,
    };
  }

  const now = Date.now();
  const nextBits = Math.max(0, save.bits - stakeToLock);
  const txList = [...m.secretTransactions];

  // If a prior active secret battle was abandoned without settling, log it cleanly as forfeited
  const settledIds = [...m.settledSecretAttemptIds];
  if (m.activeSecretBattle && m.activeSecretBattle.attemptId !== cleanAttemptId) {
    settledIds.push(m.activeSecretBattle.attemptId);
    txList.push({
      id: `tx-abandon-${m.activeSecretBattle.attemptId}`,
      attemptId: m.activeSecretBattle.attemptId,
      challengeId: m.activeSecretBattle.challengeId,
      kind: 'defeat_settled',
      bitsDelta: 0,
      packsAwarded: 0,
      timestamp: now,
    });
  }

  txList.push({
    id: `tx-lock-${cleanAttemptId}`,
    attemptId: cleanAttemptId,
    challengeId,
    kind: 'stake_locked',
    bitsDelta: -stakeToLock,
    packsAwarded: 0,
    packSetCode: challenge.rewardPackSetCode,
    timestamp: now,
  });

  const existingRec: SecretBattleRecord = m.secretBattleRecords[challengeId] ?? {
    challengeId,
    attempts: 0,
    wins: 0,
    losses: 0,
    fivePackBountyClaimed: false,
    totalBitsLost: 0,
  };

  const nextSave: PlayerSaveState = {
    ...save,
    bits: nextBits,
    mysteryAdventure: {
      ...m,
      settledSecretAttemptIds: Array.from(new Set(settledIds)).slice(-120),
      activeSecretBattle: {
        attemptId: cleanAttemptId,
        challengeId,
        stakeBits: stakeToLock,
        packSetCode: challenge.rewardPackSetCode,
        startedAt: now,
        isFirstClearEligible: !access.bountyAlreadyClaimed,
      },
      secretBattleRecords: {
        ...m.secretBattleRecords,
        [challengeId]: {
          ...existingRec,
          attempts: existingRec.attempts + 1,
        },
      },
      secretTransactions: txList.slice(-60),
    },
  };

  return {
    save: nextSave,
    started: true,
    stakeLocked: stakeToLock,
    isFirstClearEligible: !access.bountyAlreadyClaimed,
  };
}

/**
 * Idempotently settles an active Secret Battle once it concludes.
 * - Requires a matching active escrowed stake (`activeSecretBattle.attemptId === attemptId`).
 * - Blocks duplicate claims via `settledSecretAttemptIds` and one-time 5-pack bounty flag.
 * - On WIN:
 *     * Refunds the escrowed Bits stake (0 Bits lost on victory).
 *     * Awards EXACTLY 5 Card Packs into `unopenedPacks[rewardPackSetCode]` on first-clear bounty!
 *     * Grants XP, first-clear cosmetic & journal entry.
 * - On LOSS:
 *     * Finalizes the escrowed Bits loss (exact stakeBits deducted, 0 packs awarded, bits >= 0).
 *     * Preserves ability to retry cleanly.
 */
export function settleSecretBattleInSave(
  save: PlayerSaveState,
  payload: {
    challengeId: string;
    attemptId: string;
    won: boolean;
    turns: number;
    matchId: string;
  }
): {
  save: PlayerSaveState;
  settled: boolean;
  alreadySettled: boolean;
  outcome?: SecretBattleOutcomeSummary;
  error?: string;
} {
  const challenge = getSecretChallengeById(payload.challengeId);
  if (!challenge) {
    return { save, settled: false, alreadySettled: false, error: 'Unknown Secret Challenge.' };
  }

  const m = getMysteryState(save);
  const cleanAttemptId = String(payload.attemptId || '').trim();
  if (!cleanAttemptId) {
    return { save, settled: false, alreadySettled: false, error: 'Missing Secret Battle attempt ID.' };
  }

  if (m.settledSecretAttemptIds.includes(cleanAttemptId)) {
    const existingRec = m.secretBattleRecords[challenge.id];
    return {
      save,
      settled: false,
      alreadySettled: true,
      outcome: {
        attemptId: cleanAttemptId,
        challengeId: challenge.id,
        opponentName: challenge.opponentName,
        won: payload.won,
        stakeBits: challenge.stakeBits,
        bitsLost: 0,
        bitsRefunded: 0,
        packsAwarded: 0,
        packSetCode: challenge.rewardPackSetCode,
        totalPacksInSetNow: save.unopenedPacks[challenge.rewardPackSetCode] ?? 0,
        firstClearBonus: false,
        xpAwarded: 0,
        alreadySettled: true,
        journalEntry: existingRec?.firstClearedAt ? challenge.firstClearJournalEntry : undefined,
      },
    };
  }

  const active = m.activeSecretBattle;
  if (!active || active.attemptId !== cleanAttemptId || active.challengeId !== challenge.id) {
    return {
      save,
      settled: false,
      alreadySettled: false,
      error: 'No matching active Secret Battle stake found for this attempt.',
    };
  }

  const now = Date.now();
  const existingRec: SecretBattleRecord = m.secretBattleRecords[challenge.id] ?? {
    challengeId: challenge.id,
    attempts: 1,
    wins: 0,
    losses: 0,
    fivePackBountyClaimed: false,
    totalBitsLost: 0,
  };

  const settledIds = Array.from(new Set([...m.settledSecretAttemptIds, cleanAttemptId])).slice(-120);
  const processedMatchIds = Array.from(
    new Set([...(save.processedMatchIds ?? []), payload.matchId || `secret-${cleanAttemptId}`])
  ).slice(-250);

  let nextBits = save.bits;
  const nextPacks = { ...save.unopenedPacks };
  let nextCosmetics = [...save.unlockedCosmetics];
  const nextJournal = [...m.journalEntries];
  let packsAwarded = 0;
  let bitsRefunded = 0;
  let bitsLost = 0;
  let xpAwarded = 0;
  let firstClearBonus = false;
  let unlockedCosmeticId: string | undefined;

  const updatedRec: SecretBattleRecord = { ...existingRec };

  if (payload.won) {
    // Refund the escrowed stake so winning never loses Bits
    bitsRefunded = active.stakeBits;
    nextBits = save.bits + bitsRefunded;
    updatedRec.wins += 1;
    if (payload.turns > 0 && (!updatedRec.bestTurnCount || payload.turns < updatedRec.bestTurnCount)) {
      updatedRec.bestTurnCount = payload.turns;
    }

    // Award EXACTLY 5 Card Packs once per Secret Challenge bounty (preventing infinite farming exploits)
    if (!updatedRec.fivePackBountyClaimed && active.isFirstClearEligible) {
      packsAwarded = challenge.rewardPacks; // 5
      nextPacks[challenge.rewardPackSetCode] =
        (nextPacks[challenge.rewardPackSetCode] ?? 0) + packsAwarded;
      updatedRec.fivePackBountyClaimed = true;
      updatedRec.firstClearedAt = now;
      firstClearBonus = true;
      xpAwarded = challenge.rewardXp;
      if (challenge.firstClearCosmeticId) {
        nextCosmetics = Array.from(new Set([...nextCosmetics, challenge.firstClearCosmeticId]));
        unlockedCosmeticId = challenge.firstClearCosmeticId;
      }
      if (!nextJournal.includes(challenge.firstClearJournalEntry)) {
        nextJournal.push(challenge.firstClearJournalEntry);
      }
    } else {
      // Mastery rematch win grants modest practice XP without duplicating the 5-pack bounty
      xpAwarded = Math.round(challenge.rewardXp * 0.25);
    }
  } else {
    // Defeat: escrowed Bits remain deducted (exact configured Bits loss, 0 packs awarded)
    bitsLost = active.stakeBits;
    updatedRec.losses += 1;
    updatedRec.totalBitsLost += bitsLost;
    xpAwarded = 25;
  }

  const tx = {
    id: `tx-settle-${cleanAttemptId}`,
    attemptId: cleanAttemptId,
    challengeId: challenge.id,
    kind: payload.won ? ('victory_settled' as const) : ('defeat_settled' as const),
    bitsDelta: payload.won ? bitsRefunded : 0, // loss was already deducted at lock time
    packsAwarded,
    packSetCode: challenge.rewardPackSetCode,
    timestamp: now,
  };

  let nextSave: PlayerSaveState = {
    ...save,
    bits: Math.max(0, nextBits),
    unopenedPacks: nextPacks,
    unlockedCosmetics: nextCosmetics,
    processedMatchIds,
    stats: {
      ...save.stats,
      matchesPlayed: save.stats.matchesPlayed + 1,
      matchesWon: save.stats.matchesWon + (payload.won ? 1 : 0),
    },
    matchHistory: [
      {
        matchId: payload.matchId || `secret-${cleanAttemptId}`,
        mode: 'campaign' as const,
        opponentName: `${challenge.opponentName} (Secret Challenge)`,
        difficulty: challenge.aiDifficulty,
        won: payload.won,
        turns: Math.max(1, Math.floor(payload.turns || 1)),
        playerStoryStage: payload.won ? 4 : 2,
        opponentStoryStage: payload.won ? 2 : 4,
        winReason: payload.won
          ? `Secret Challenge Victory (+${packsAwarded} ${challenge.rewardPackSetCode} Packs)`
          : `Secret Challenge Defeat (-${bitsLost} Bits stake)`,
        timestamp: now,
      },
      ...save.matchHistory,
    ].slice(0, 60),
    mysteryAdventure: {
      ...m,
      activeSecretBattle: null,
      settledSecretAttemptIds: settledIds,
      secretBattleRecords: {
        ...m.secretBattleRecords,
        [challenge.id]: updatedRec,
      },
      secretTransactions: [...m.secretTransactions, tx].slice(-60),
      journalEntries: nextJournal,
    },
  };

  nextSave = addXpLocal(nextSave, xpAwarded);
  nextSave = syncMysteryDiscoveriesInSave(nextSave).save;

  const outcome: SecretBattleOutcomeSummary = {
    attemptId: cleanAttemptId,
    challengeId: challenge.id,
    opponentName: challenge.opponentName,
    won: payload.won,
    stakeBits: active.stakeBits,
    bitsLost,
    bitsRefunded,
    packsAwarded,
    packSetCode: challenge.rewardPackSetCode,
    totalPacksInSetNow: nextSave.unopenedPacks[challenge.rewardPackSetCode] ?? 0,
    firstClearBonus,
    xpAwarded,
    journalEntry: firstClearBonus ? challenge.firstClearJournalEntry : undefined,
    unlockedCosmeticId,
  };

  return {
    save: nextSave,
    settled: true,
    alreadySettled: false,
    outcome,
  };
}
