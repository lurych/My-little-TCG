import { CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import { EQUESTRIA_NPCS, getNpcById } from '../data/characters/npcs.ts';
import { EQUESTRIA_LOCATIONS, getLocationById } from '../data/locations/equestriaLocations.ts';
import { EQUESTRIA_MAP_EASTER_EGGS } from '../data/locations/mapEasterEggs.ts';
import {
  DAILY_REFRESH_INTERVAL_MS,
  getAuthoritativeNowMs,
  getNpcDailyInteractionStatus,
  NPC_DAILY_REFRESH_INTERVAL_MS,
} from './dailyTaskManager.ts';
import {
  applyMatchOutcomeToSave,
  claimQuestReward,
  discoverPoiInSave,
  getContextualNpcDialogue,
  getNpcDailyTopics,
  getQuestStatus,
  getQuestTargetLocation,
  normalizeFullCardId,
  reconcileQuestProgressWithSave,
  resolveQuestNavigationPlan,
  visitWorldLocation,
} from './progressionManager.ts';
import { createInitialSaveState } from '../storage/saveManager.ts';
import type { LocationId, PlayerSaveState, Quest } from '../types/rpg.ts';

export type StorylineDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface StorylineDiagnosticFinding {
  id: string;
  code: string;
  severity: StorylineDiagnosticSeverity;
  domain:
    | 'story_chain'
    | 'quests'
    | 'npcs'
    | 'dialogue'
    | 'locations'
    | 'redirects'
    | 'rewards'
    | 'daily_refresh'
    | 'active_save';
  itemId: string;
  itemLabel: string;
  message: string;
  recommendation: string;
}

export interface StorylineProgressionNode {
  chapter: number;
  chapterTitle: string;
  questId: string;
  questTitle: string;
  category: 'main' | 'side' | 'character' | 'exploration';
  giverNpcName: string;
  targetLocationId: LocationId;
  targetLocationName: string;
  prerequisites: string[];
  redirectKind: string;
  redirectLabel: string;
  activeSaveStatus?: string;
}

export interface NpcAuditSummaryRow {
  npcId: string;
  name: string;
  homeLocation: LocationId;
  travelLocations: LocationId[];
  questCount: number;
  dialogueNodeCount: number;
  dailyTopicCount: number;
  dailyStatusLabel?: string;
  dialogueStateLabel?: string;
}

export interface StorylineIntegrityReport {
  scannedAt: number;
  durationMs: number;
  healthScore: number;
  counts: {
    error: number;
    warning: number;
    info: number;
  };
  metrics: {
    chaptersCount: number;
    questsCount: number;
    mainQuestsCount: number;
    sideQuestsCount: number;
    npcsCount: number;
    locationsCount: number;
    poisCount: number;
    easterEggsCount: number;
    mainStorySimulationPassed: boolean;
    activeSaveNeedsRepair: boolean;
  };
  progressionMap: StorylineProgressionNode[];
  npcSummaries: NpcAuditSummaryRow[];
  findings: StorylineDiagnosticFinding[];
}

function buildSimulatedUnlockedSave(base: PlayerSaveState): PlayerSaveState {
  return {
    ...base,
    tutorialCompleted: true,
    campaignChapter: 5,
    unlockedLocations: EQUESTRIA_LOCATIONS.map((l) => l.id),
    defeatedNpcIds: EQUESTRIA_NPCS.map((n) => n.id),
    metNpcIds: EQUESTRIA_NPCS.map((n) => n.id),
  };
}

function detectPrerequisiteCycle(questId: string, questMap: Map<string, Quest>): string[] | null {
  const visited = new Set<string>();
  const stack = new Set<string>();
  const path: string[] = [];

  const dfs = (id: string): boolean => {
    if (stack.has(id)) {
      path.push(id);
      return true;
    }
    if (visited.has(id)) return false;
    visited.add(id);
    stack.add(id);
    path.push(id);
    const q = questMap.get(id);
    for (const prereq of q?.unlockRequirements?.requiredQuestIds ?? []) {
      if (dfs(prereq)) return true;
    }
    stack.delete(id);
    path.pop();
    return false;
  };

  return dfs(questId) ? path : null;
}

/**
 * Safely reconciles an active player save without resetting or deleting any completed quests,
 * friendships, cards, packs, unlocked locations, or claims.
 */
export function repairPlayerSaveStoryState(save: PlayerSaveState): {
  save: PlayerSaveState;
  repairsApplied: string[];
} {
  const repairsApplied: string[] = [];
  let working: PlayerSaveState = {
    ...save,
    collection: { ...save.collection },
  };

  // 1. Migrate legacy phantom Canterlot Archives card ID to canonical BP01::SD01-ER07
  if (typeof working.collection['SD01::SD01-ER07'] === 'number' && working.collection['SD01::SD01-ER07'] > 0) {
    const qty = working.collection['SD01::SD01-ER07'];
    working.collection['BP01::SD01-ER07'] = (working.collection['BP01::SD01-ER07'] ?? 0) + qty;
    delete working.collection['SD01::SD01-ER07'];
    repairsApplied.push(`Migrated ${qty}x legacy SD01::SD01-ER07 to catalog card BP01::SD01-ER07.`);
  }

  // 2. Retroactively reconcile unlocked quest objectives (POIs, visits, friendship, unique cards) & stale trackedQuestId
  const beforeTracked = working.trackedQuestId;
  const beforeProgJson = JSON.stringify(working.questProgress);
  const reconciled = reconcileQuestProgressWithSave(working).save;
  if (JSON.stringify(reconciled.questProgress) !== beforeProgJson) {
    repairsApplied.push('Reconciled retroactive quest objectives (landmarks, visits, friendship ranks, or victories).');
  }
  if (reconciled.trackedQuestId !== beforeTracked) {
    repairsApplied.push(
      `Updated stale tracked quest pointer (${beforeTracked ?? 'none'} → ${reconciled.trackedQuestId ?? 'none'}).`
    );
  }
  working = reconciled;

  return {
    save: {
      ...working,
      stats: {
        ...working.stats,
        cardsCollectedUnique: Object.keys(working.collection).length,
      },
    },
    repairsApplied,
  };
}

export function runStorylineIntegrityScan(options: {
  save?: PlayerSaveState | null;
  nowMs?: number;
} = {}): StorylineIntegrityReport {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const nowMs = options.nowMs ?? getAuthoritativeNowMs();
  const findings: StorylineDiagnosticFinding[] = [];
  const push = (f: Omit<StorylineDiagnosticFinding, 'id'>) => {
    findings.push({
      ...f,
      id: `${f.domain}:${f.code}:${f.itemId}:${findings.length + 1}`,
    });
  };

  const questMap = new Map<string, Quest>();
  const locMap = new Map(EQUESTRIA_LOCATIONS.map((l) => [l.id, l]));
  const npcMap = new Map(EQUESTRIA_NPCS.map((n) => [n.id, n]));
  const allPois = EQUESTRIA_LOCATIONS.flatMap((l) => l.pois.map((p) => ({ loc: l, poi: p })));
  const poiMap = new Map(allPois.map((entry) => [entry.poi.id, entry]));
  const catalogReady = cardDB.isInitialized() && cardDB.getAllCards().length > 0;

  // 1. Duplicate quest IDs
  for (const q of QUESTS) {
    if (questMap.has(q.id)) {
      push({
        code: 'DUPLICATE_QUEST_ID',
        severity: 'error',
        domain: 'quests',
        itemId: q.id,
        itemLabel: q.title,
        message: `Duplicate quest ID "${q.id}" detected in QUESTS.`,
        recommendation: 'Assign a unique quest ID to every quest definition.',
      });
    }
    questMap.set(q.id, q);
  }

  // 2. Chapter indexing & chapter-number consistency
  const indexedQuestIds = new Set<string>();
  for (const ch of CAMPAIGN_CHAPTERS) {
    for (const qid of ch.questIds) {
      indexedQuestIds.add(qid);
      const q = questMap.get(qid);
      if (!q) {
        push({
          code: 'MISSING_CHAPTER_MAIN_QUEST',
          severity: 'error',
          domain: 'story_chain',
          itemId: `ch-${ch.number}:${qid}`,
          itemLabel: ch.title,
          message: `Chapter ${ch.number} references missing main quest "${qid}".`,
          recommendation: 'Fix quest ID in CAMPAIGN_CHAPTERS or add the missing quest.',
        });
      } else if (q.chapter !== ch.number) {
        push({
          code: 'CHAPTER_MAIN_QUEST_MISMATCH',
          severity: 'warning',
          domain: 'story_chain',
          itemId: q.id,
          itemLabel: q.title,
          message: `Main quest "${q.title}" is listed in Chapter ${ch.number} but has chapter=${q.chapter}.`,
          recommendation: 'Align quest.chapter with CAMPAIGN_CHAPTERS.',
        });
      }
    }
    for (const sid of ch.sideQuestIds ?? []) {
      indexedQuestIds.add(sid);
      const q = questMap.get(sid);
      if (!q) {
        push({
          code: 'MISSING_CHAPTER_SIDE_QUEST',
          severity: 'error',
          domain: 'story_chain',
          itemId: `ch-${ch.number}:${sid}`,
          itemLabel: ch.title,
          message: `Chapter ${ch.number} references missing side quest "${sid}".`,
          recommendation: 'Fix sideQuestIds in CAMPAIGN_CHAPTERS.',
        });
      } else if (q.chapter !== ch.number) {
        push({
          code: 'CHAPTER_SIDE_QUEST_MISMATCH',
          severity: 'warning',
          domain: 'story_chain',
          itemId: q.id,
          itemLabel: q.title,
          message: `Side quest "${q.title}" is listed under Chapter ${ch.number} but has chapter=${q.chapter}.`,
          recommendation: 'Move the side quest ID into its matching chapter sideQuestIds list.',
        });
      }
    }
  }

  for (const q of QUESTS) {
    if (!indexedQuestIds.has(q.id)) {
      push({
        code: 'ORPHANED_QUEST',
        severity: 'warning',
        domain: 'story_chain',
        itemId: q.id,
        itemLabel: q.title,
        message: `Quest "${q.title}" (${q.id}) is not listed in any CAMPAIGN_CHAPTERS entry.`,
        recommendation: 'Add the quest ID to its corresponding chapter in storyCampaign.ts.',
      });
    }
  }

  // 3-10. Quest references, prerequisites, objectives, rewards, and navigation redirects
  const baseSimSave = createInitialSaveState('starter-twilight');
  const fullUnlockedSim = buildSimulatedUnlockedSave(baseSimSave);
  const progressionMap: StorylineProgressionNode[] = [];
  const validPackSets = new Set(['SD01', 'BP01', 'BP02', 'BP03', 'BP04']);

  for (const q of QUESTS) {
    const giver = npcMap.get(q.giverNpcId);
    if (!giver) {
      push({
        code: 'BROKEN_QUEST_GIVER',
        severity: 'error',
        domain: 'quests',
        itemId: q.id,
        itemLabel: q.title,
        message: `Quest "${q.title}" references missing giverNpcId "${q.giverNpcId}".`,
        recommendation: 'Assign an existing NPC ID from EQUESTRIA_NPCS.',
      });
    }

    if (q.locationId && !locMap.has(q.locationId)) {
      push({
        code: 'BROKEN_QUEST_LOCATION',
        severity: 'error',
        domain: 'locations',
        itemId: q.id,
        itemLabel: q.title,
        message: `Quest "${q.title}" references unknown locationId "${q.locationId}".`,
        recommendation: 'Assign a valid LocationId from EQUESTRIA_LOCATIONS.',
      });
    }

    for (const routeLoc of q.routeLocationIds ?? []) {
      if (!locMap.has(routeLoc)) {
        push({
          code: 'BROKEN_ROUTE_LOCATION',
          severity: 'error',
          domain: 'locations',
          itemId: q.id,
          itemLabel: q.title,
          message: `Quest "${q.title}" route includes unknown location "${routeLoc}".`,
          recommendation: 'Remove or fix the invalid routeLocationIds entry.',
        });
      }
    }

    for (const prereqId of q.unlockRequirements?.requiredQuestIds ?? []) {
      if (!questMap.has(prereqId)) {
        push({
          code: 'BROKEN_PREREQUISITE',
          severity: 'error',
          domain: 'story_chain',
          itemId: q.id,
          itemLabel: q.title,
          message: `Quest "${q.title}" requires non-existent prerequisite "${prereqId}".`,
          recommendation: 'Fix or remove the invalid requiredQuestIds entry.',
        });
      }
    }

    const cycle = detectPrerequisiteCycle(q.id, questMap);
    if (cycle) {
      push({
        code: 'CIRCULAR_PREREQUISITE',
        severity: 'error',
        domain: 'story_chain',
        itemId: q.id,
        itemLabel: q.title,
        message: `Circular quest prerequisite chain detected: ${cycle.join(' -> ')}.`,
        recommendation: 'Break the prerequisite cycle so the quest can unlock.',
      });
    }

    if (!q.objectives || q.objectives.length === 0) {
      push({
        code: 'EMPTY_OBJECTIVES',
        severity: 'error',
        domain: 'quests',
        itemId: q.id,
        itemLabel: q.title,
        message: `Quest "${q.title}" has no objectives.`,
        recommendation: 'Add at least one valid objective.',
      });
    }

    const seenObjIds = new Set<string>();
    for (const obj of q.objectives) {
      if (seenObjIds.has(obj.id)) {
        push({
          code: 'DUPLICATE_OBJECTIVE_ID',
          severity: 'error',
          domain: 'quests',
          itemId: `${q.id}:${obj.id}`,
          itemLabel: q.title,
          message: `Quest "${q.title}" has duplicate objective ID "${obj.id}".`,
          recommendation: 'Ensure every objective within a quest has a unique ID.',
        });
      }
      seenObjIds.add(obj.id);

      if (obj.requiredCount < 1) {
        push({
          code: 'INVALID_OBJECTIVE_COUNT',
          severity: 'error',
          domain: 'quests',
          itemId: `${q.id}:${obj.id}`,
          itemLabel: q.title,
          message: `Objective "${obj.description}" has invalid requiredCount=${obj.requiredCount}.`,
          recommendation: 'Set requiredCount to a positive integer.',
        });
      }

      if ((obj.kind === 'win_duel' || obj.kind === 'talk_npc' || obj.kind === 'friendship_level') && obj.targetId !== 'any') {
        if (!npcMap.has(obj.targetId)) {
          push({
            code: 'BROKEN_OBJECTIVE_NPC',
            severity: 'error',
            domain: 'npcs',
            itemId: `${q.id}:${obj.id}`,
            itemLabel: q.title,
            message: `Objective "${obj.description}" targets unknown NPC "${obj.targetId}".`,
            recommendation: 'Point objective targetId to an existing NPC in EQUESTRIA_NPCS.',
          });
        }
      } else if (obj.kind === 'visit_location' && obj.targetId !== 'any') {
        if (!locMap.has(obj.targetId as LocationId)) {
          push({
            code: 'BROKEN_OBJECTIVE_LOCATION',
            severity: 'error',
            domain: 'locations',
            itemId: `${q.id}:${obj.id}`,
            itemLabel: q.title,
            message: `Objective "${obj.description}" targets unknown location "${obj.targetId}".`,
            recommendation: 'Point objective targetId to an existing LocationId.',
          });
        }
      } else if (obj.kind === 'discover_poi' && obj.targetId !== 'any') {
        if (!poiMap.has(obj.targetId)) {
          push({
            code: 'BROKEN_OBJECTIVE_POI',
            severity: 'error',
            domain: 'locations',
            itemId: `${q.id}:${obj.id}`,
            itemLabel: q.title,
            message: `Objective "${obj.description}" targets unknown POI "${obj.targetId}".`,
            recommendation: 'Point objective targetId to an existing landmark POI ID.',
          });
        }
      }
    }

    // Rewards validation
    if (q.rewards.xp < 0 || q.rewards.bits < 0 || (q.rewards.packs ?? 0) < 0) {
      push({
        code: 'NEGATIVE_QUEST_REWARD',
        severity: 'error',
        domain: 'rewards',
        itemId: q.id,
        itemLabel: q.title,
        message: `Quest "${q.title}" defines negative reward values.`,
        recommendation: 'Set all quest XP, Bits, and pack counts to non-negative integers.',
      });
    }
    if (q.rewards.packSetCode && !validPackSets.has(q.rewards.packSetCode)) {
      push({
        code: 'INVALID_PACK_SET_CODE',
        severity: 'error',
        domain: 'rewards',
        itemId: q.id,
        itemLabel: q.title,
        message: `Quest "${q.title}" specifies invalid packSetCode "${q.rewards.packSetCode}".`,
        recommendation: 'Use one of SD01, BP01, BP02, BP03, BP04.',
      });
    }
    if (catalogReady && q.rewards.cardIds && q.rewards.cardIds.length > 0) {
      for (const rawCardId of q.rewards.cardIds) {
        const normalized = normalizeFullCardId(rawCardId);
        if (!normalized || !cardDB.getCardById(normalized)) {
          push({
            code: 'BROKEN_QUEST_REWARD_CARD',
            severity: 'error',
            domain: 'rewards',
            itemId: `${q.id}:${rawCardId}`,
            itemLabel: q.title,
            message: `Quest "${q.title}" reward card "${rawCardId}" does not resolve in the card catalog.`,
            recommendation: 'Update rewards.cardIds to valid card numbers or full catalog IDs.',
          });
        }
      }
    }

    // Redirect verification in an unlocked simulation context
    const simQuestSave: PlayerSaveState = {
      ...fullUnlockedSim,
      completedQuests: [...(q.unlockRequirements?.requiredQuestIds ?? [])],
      acceptedQuests: [q.id],
      questProgress: {},
    };
    const targetLocId = getQuestTargetLocation(q, simQuestSave);
    const targetLoc = locMap.get(targetLocId);
    const navPlan = resolveQuestNavigationPlan(q, simQuestSave);

    if (!targetLoc) {
      push({
        code: 'INVALID_REDIRECT_LOCATION',
        severity: 'error',
        domain: 'redirects',
        itemId: q.id,
        itemLabel: q.title,
        message: `getQuestTargetLocation returned unknown location "${targetLocId}" for "${q.title}".`,
        recommendation: 'Fix quest.locationId or NPC homeLocation/travelLocations.',
      });
    }
    if (navPlan.kind === 'none' || navPlan.kind === 'locked') {
      push({
        code: 'DEAD_END_REDIRECT',
        severity: 'error',
        domain: 'redirects',
        itemId: q.id,
        itemLabel: q.title,
        message: `Unlocked quest "${q.title}" resolved to dead-end redirect plan (${navPlan.kind}).`,
        recommendation: 'Ensure resolveQuestNavigationPlan returns an actionable route for every quest objective.',
      });
    }

    const chSpec = CAMPAIGN_CHAPTERS.find((c) => c.number === q.chapter);
    progressionMap.push({
      chapter: q.chapter,
      chapterTitle: chSpec?.title ?? `Chapter ${q.chapter}`,
      questId: q.id,
      questTitle: q.title,
      category: q.category ?? (q.type === 'main' ? 'main' : 'side'),
      giverNpcName: giver?.name ?? q.giverNpcId,
      targetLocationId: targetLocId,
      targetLocationName: targetLoc?.name ?? targetLocId,
      prerequisites: q.unlockRequirements?.requiredQuestIds ?? [],
      redirectKind: navPlan.kind,
      redirectLabel: navPlan.kind === 'none' ? 'Completed' : navPlan.destinationLabel,
      activeSaveStatus: options.save ? getQuestStatus(q, options.save) : undefined,
    });
  }

  // 11-13. NPC dialogue trees, card rewards, locations, and daily refresh configuration
  if (NPC_DAILY_REFRESH_INTERVAL_MS !== DAILY_REFRESH_INTERVAL_MS || DAILY_REFRESH_INTERVAL_MS !== 86_400_000) {
    push({
      code: 'DAILY_INTERVAL_MISMATCH',
      severity: 'error',
      domain: 'daily_refresh',
      itemId: 'daily-interval',
      itemLabel: 'Daily Refresh Interval',
      message: `NPC daily refresh interval (${NPC_DAILY_REFRESH_INTERVAL_MS}ms) does not match exact 24h (${DAILY_REFRESH_INTERVAL_MS}ms).`,
      recommendation: 'Standardize all daily timers on 86_400_000 ms (exact 24 hours).',
    });
  }

  const npcSummaries: NpcAuditSummaryRow[] = [];
  for (const npc of EQUESTRIA_NPCS) {
    if (!locMap.has(npc.homeLocation)) {
      push({
        code: 'BROKEN_NPC_HOME_LOCATION',
        severity: 'error',
        domain: 'npcs',
        itemId: npc.id,
        itemLabel: npc.name,
        message: `NPC "${npc.name}" has unknown homeLocation "${npc.homeLocation}".`,
        recommendation: 'Assign a valid LocationId to homeLocation.',
      });
    }
    for (const tLoc of npc.travelLocations ?? []) {
      if (!locMap.has(tLoc)) {
        push({
          code: 'BROKEN_NPC_TRAVEL_LOCATION',
          severity: 'error',
          domain: 'npcs',
          itemId: npc.id,
          itemLabel: npc.name,
          message: `NPC "${npc.name}" references unknown travelLocation "${tLoc}".`,
          recommendation: 'Remove or repair invalid travelLocations entries.',
        });
      }
    }

    for (const linkedQid of npc.questIds ?? []) {
      if (!questMap.has(linkedQid)) {
        push({
          code: 'BROKEN_NPC_QUEST_LINK',
          severity: 'error',
          domain: 'npcs',
          itemId: `${npc.id}:${linkedQid}`,
          itemLabel: npc.name,
          message: `NPC "${npc.name}" lists missing questId "${linkedQid}".`,
          recommendation: 'Remove or repair the quest ID in npc.questIds.',
        });
      }
    }

    if (catalogReady) {
      if (!normalizeFullCardId(npc.cardRewardAtLevel3)) {
        push({
          code: 'BROKEN_NPC_LV3_CARD',
          severity: 'error',
          domain: 'rewards',
          itemId: `${npc.id}:lv3`,
          itemLabel: npc.name,
          message: `NPC "${npc.name}" Lv.3 reward card "${npc.cardRewardAtLevel3}" does not resolve in cardDB.`,
          recommendation: 'Update cardRewardAtLevel3 to a valid catalog card number.',
        });
      }
      if (!normalizeFullCardId(npc.cardRewardAtLevel5)) {
        push({
          code: 'BROKEN_NPC_LV5_CARD',
          severity: 'error',
          domain: 'rewards',
          itemId: `${npc.id}:lv5`,
          itemLabel: npc.name,
          message: `NPC "${npc.name}" Lv.5 reward card "${npc.cardRewardAtLevel5}" does not resolve in cardDB.`,
          recommendation: 'Update cardRewardAtLevel5 to a valid catalog card number.',
        });
      }
    }

    // Dialogue tree integrity
    const rootNode = npc.dialogueTree?.root;
    if (!rootNode) {
      push({
        code: 'MISSING_DIALOGUE_ROOT',
        severity: 'error',
        domain: 'dialogue',
        itemId: npc.id,
        itemLabel: npc.name,
        message: `NPC "${npc.name}" is missing a "root" dialogue node.`,
        recommendation: 'Add a root node to npc.dialogueTree.',
      });
    } else {
      for (const [nodeKey, node] of Object.entries(npc.dialogueTree)) {
        if (!node.text || !node.text.trim()) {
          push({
            code: 'EMPTY_DIALOGUE_TEXT',
            severity: 'warning',
            domain: 'dialogue',
            itemId: `${npc.id}:${nodeKey}`,
            itemLabel: npc.name,
            message: `Dialogue node "${nodeKey}" for ${npc.name} has empty text.`,
            recommendation: 'Populate dialogue text for this node.',
          });
        }
        for (const ch of node.choices ?? []) {
          if (!npc.dialogueTree[ch.nextNodeId]) {
            push({
              code: 'BROKEN_DIALOGUE_BRANCH',
              severity: 'error',
              domain: 'dialogue',
              itemId: `${npc.id}:${nodeKey}->${ch.nextNodeId}`,
              itemLabel: npc.name,
              message: `Choice "${ch.text}" in ${npc.name}'s "${nodeKey}" points to missing node "${ch.nextNodeId}".`,
              recommendation: 'Fix choice.nextNodeId or add the missing dialogue node.',
            });
          }
          if (ch.advanceQuestId && !questMap.has(ch.advanceQuestId)) {
            push({
              code: 'BROKEN_DIALOGUE_QUEST_ADVANCE',
              severity: 'error',
              domain: 'dialogue',
              itemId: `${npc.id}:${ch.advanceQuestId}`,
              itemLabel: npc.name,
              message: `Dialogue choice in ${npc.name} references missing advanceQuestId "${ch.advanceQuestId}".`,
              recommendation: 'Fix advanceQuestId to match an existing quest ID.',
            });
          }
        }
      }
    }

    // Daily topics & contextual dialogue continuity check
    const dailyTopics = getNpcDailyTopics(npc);
    if (dailyTopics.length === 0) {
      push({
        code: 'MISSING_DAILY_TOPICS',
        severity: 'error',
        domain: 'daily_refresh',
        itemId: npc.id,
        itemLabel: npc.name,
        message: `NPC "${npc.name}" resolved 0 daily conversation topics.`,
        recommendation: 'Ensure getNpcDailyTopics returns at least 1 topic for every NPC.',
      });
    }

    const ctxSim = getContextualNpcDialogue(npc, fullUnlockedSim, nowMs);
    if (!ctxSim.greeting || !ctxSim.greeting.trim()) {
      push({
        code: 'EMPTY_CONTEXTUAL_GREETING',
        severity: 'error',
        domain: 'dialogue',
        itemId: npc.id,
        itemLabel: npc.name,
        message: `Contextual dialogue engine produced an empty greeting for ${npc.name}.`,
        recommendation: 'Verify npc.greetings and getContextualNpcDialogue fallbacks.',
      });
    }

    const activeCtx = options.save ? getContextualNpcDialogue(npc, options.save, nowMs) : null;
    const activeDaily = options.save ? getNpcDailyInteractionStatus(options.save, npc.id, nowMs) : null;

    npcSummaries.push({
      npcId: npc.id,
      name: npc.name,
      homeLocation: npc.homeLocation,
      travelLocations: npc.travelLocations ?? [],
      questCount: QUESTS.filter((q) => q.giverNpcId === npc.id || npc.questIds?.includes(q.id)).length,
      dialogueNodeCount: Object.keys(npc.dialogueTree ?? {}).length,
      dailyTopicCount: dailyTopics.length,
      dailyStatusLabel: activeDaily
        ? activeDaily.available
          ? 'Ready'
          : `Cooldown (${Math.ceil(activeDaily.remainingMs / 3600000)}h left)`
        : undefined,
      dialogueStateLabel: activeCtx?.stateLabel,
    });
  }

  // 14. POI & Easter Egg card reward catalog verification
  if (catalogReady) {
    for (const { loc, poi } of allPois) {
      if (poi.rewardCardId) {
        const normalized = normalizeFullCardId(poi.rewardCardId);
        if (!normalized || !cardDB.getCardById(normalized)) {
          push({
            code: 'BROKEN_POI_REWARD_CARD',
            severity: 'error',
            domain: 'rewards',
            itemId: poi.id,
            itemLabel: `${loc.name} · ${poi.name}`,
            message: `Landmark "${poi.name}" rewardCardId "${poi.rewardCardId}" does not resolve in cardDB.`,
            recommendation: 'Use a valid card number or full catalog ID.',
          });
        }
      }
    }
    for (const egg of EQUESTRIA_MAP_EASTER_EGGS) {
      const normalized = normalizeFullCardId(egg.rewardCardId);
      if (!normalized || !cardDB.getCardById(normalized)) {
        push({
          code: 'BROKEN_EASTER_EGG_CARD',
          severity: 'error',
          domain: 'rewards',
          itemId: egg.id,
          itemLabel: egg.title,
          message: `Map Easter Egg "${egg.title}" rewardCardId "${egg.rewardCardId}" does not resolve in cardDB.`,
          recommendation: 'Update Easter Egg rewardCardId to a valid catalog card.',
        });
      }
    }
  }

  // 15. Main Story Ch.1 → Ch.5 End-to-End Progression Simulation (non-destructive, in-memory)
  let mainStorySimulationPassed = true;
  try {
    let sim = createInitialSaveState('starter-twilight');
    sim.tutorialCompleted = true;
    const visitStep = (locId: LocationId) => {
      sim = visitWorldLocation(sim, locId).save;
    };
    const winStep = (npcId: string, stepIndex: number) => {
      const npc = getNpcById(npcId);
      const res = applyMatchOutcomeToSave(
        sim,
        {
          matchId: `sim-story-${stepIndex}-${npcId}`,
          timestamp: nowMs + stepIndex * 1000,
          mode: 'campaign',
          opponentName: npc?.name ?? npcId,
          won: true,
          turns: 6,
          playerStoryStage: 4,
          opponentStoryStage: 1,
          winReason: 'Completed Story Stage IV',
        },
        npcId
      );
      sim = res.save;
    };
    const claimStep = (questId: string) => {
      const quest = questMap.get(questId)!;
      const st = getQuestStatus(quest, sim);
      if (quest.autoClaimOnComplete && st === 'completed') {
        return;
      }
      if (st !== 'ready_to_claim') {
        mainStorySimulationPassed = false;
        push({
          code: 'MAIN_STORY_CHAIN_BLOCKED',
          severity: 'error',
          domain: 'story_chain',
          itemId: questId,
          itemLabel: quest?.title ?? questId,
          message: `Main story simulation expected "${questId}" to be ready_to_claim, got "${st}".`,
          recommendation: 'Verify objective progression and prerequisites for this main story quest.',
        });
        return;
      }
      const res = claimQuestReward(sim, questId);
      if (!res.record) {
        mainStorySimulationPassed = false;
        push({
          code: 'MAIN_STORY_CLAIM_FAILED',
          severity: 'error',
          domain: 'story_chain',
          itemId: questId,
          itemLabel: questMap.get(questId)?.title ?? questId,
          message: `Main story simulation failed to claim reward for "${questId}".`,
          recommendation: 'Inspect claimQuestReward validation and reward grants.',
        });
        return;
      }
      sim = res.save;
    };

    // Ch.1
    sim = discoverPoiInSave(sim, 'poi-ponyville-fountain').save;
    winStep('spike', 1);
    claimStep('q-ch1-ponyville');
    visitStep('twilights_castle');
    winStep('twilight_sparkle', 2);
    claimStep('q-ch1-castle');
    winStep('pinkie_pie', 3);
    winStep('applejack', 4);
    claimStep('q-ch1-bakery-orchard');
    winStep('rarity', 5);
    winStep('fluttershy', 6);
    claimStep('q-ch1-boutique-meadow');

    // Ch.2
    visitStep('cloudsdale');
    winStep('rainbow_dash', 7);
    claimStep('q-ch2-cloudsdale');
    visitStep('canterlot');
    winStep('princess_celestia', 8);
    claimStep('q-ch2-canterlot');

    // Ch.3
    visitStep('everfree_forest');
    winStep('zecora', 9);
    claimStep('q-ch3-everfree');
    visitStep('rainbow_falls');
    winStep('discord', 10);
    claimStep('q-ch3-falls-discord');

    // Ch.4
    visitStep('crystal_empire');
    winStep('princess_luna', 11);
    claimStep('q-ch4-crystal');

    // Ch.5
    winStep('princess_celestia', 12);
    claimStep('q-ch5-celestia');

    if (!sim.explorerCompleted || sim.unlockedLocations.length < EQUESTRIA_LOCATIONS.length) {
      mainStorySimulationPassed = false;
      push({
        code: 'MAIN_STORY_INCOMPLETE_FINAL_STATE',
        severity: 'error',
        domain: 'story_chain',
        itemId: 'explorer-finale',
        itemLabel: 'Ch.5 Grand Finale',
        message: `Main story simulation ended with explorerCompleted=${String(sim.explorerCompleted)} and ${sim.unlockedLocations.length}/${EQUESTRIA_LOCATIONS.length} locations unlocked.`,
        recommendation: 'Verify location unlock triggers and Ch.5 completion flag in applyMatchOutcomeToSave.',
      });
    }
  } catch (err) {
    mainStorySimulationPassed = false;
    push({
      code: 'MAIN_STORY_SIMULATION_THROW',
      severity: 'error',
      domain: 'story_chain',
      itemId: 'main-story-sim',
      itemLabel: 'Story Simulation',
      message: `Main story simulation threw an exception: ${err instanceof Error ? err.message : String(err)}`,
      recommendation: 'Inspect progressionManager.ts for runtime errors during story transitions.',
    });
  }

  // 16. Active Save Diagnostics (optional, strictly read-only)
  let activeSaveNeedsRepair = false;
  if (options.save) {
    const active = options.save;
    if (typeof active.collection['SD01::SD01-ER07'] === 'number' && active.collection['SD01::SD01-ER07'] > 0) {
      activeSaveNeedsRepair = true;
      push({
        code: 'ACTIVE_SAVE_PHANTOM_CARD',
        severity: 'warning',
        domain: 'active_save',
        itemId: 'SD01::SD01-ER07',
        itemLabel: 'Canterlot Archives Legacy Card',
        message: 'Active save contains legacy phantom card key "SD01::SD01-ER07".',
        recommendation: 'Click "Reconcile Active Save" to migrate it safely to BP01::SD01-ER07.',
      });
    }

    const repairPreview = repairPlayerSaveStoryState(active);
    if (repairPreview.repairsApplied.length > 0) {
      activeSaveNeedsRepair = true;
      for (const note of repairPreview.repairsApplied) {
        push({
          code: 'ACTIVE_SAVE_RECONCILE_AVAILABLE',
          severity: 'info',
          domain: 'active_save',
          itemId: 'active-save-reconcile',
          itemLabel: 'Active Player Save',
          message: note,
          recommendation: 'Run non-destructive "Reconcile Active Save" to synchronize quest tracking and retroactive objectives.',
        });
      }
    }
  }

  const counts = {
    error: findings.filter((f) => f.severity === 'error').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  const healthScore = Math.max(0, Math.min(100, 100 - counts.error * 20 - counts.warning * 5));
  const durationMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
  );

  return {
    scannedAt: nowMs,
    durationMs,
    healthScore,
    counts,
    metrics: {
      chaptersCount: CAMPAIGN_CHAPTERS.length,
      questsCount: QUESTS.length,
      mainQuestsCount: QUESTS.filter((q) => q.category === 'main' || q.type === 'main').length,
      sideQuestsCount: QUESTS.filter((q) => q.category !== 'main' && q.type !== 'main').length,
      npcsCount: EQUESTRIA_NPCS.length,
      locationsCount: EQUESTRIA_LOCATIONS.length,
      poisCount: allPois.length,
      easterEggsCount: EQUESTRIA_MAP_EASTER_EGGS.length,
      mainStorySimulationPassed,
      activeSaveNeedsRepair,
    },
    progressionMap,
    npcSummaries,
    findings,
  };
}
