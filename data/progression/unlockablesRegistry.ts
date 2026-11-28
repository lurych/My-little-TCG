import { ACHIEVEMENTS, CAMPAIGN_CHAPTERS, QUESTS } from '../campaign/storyCampaign.ts';
import { EQUESTRIA_NPCS, getFriendshipLevel } from '../characters/npcs.ts';
import { COSMETIC_CATALOG, SKIN_CATALOG } from '../cosmetics/cosmeticCatalog.ts';
import {
  PROFILE_BANNERS,
  PROFILE_EFFECTS,
  PROFILE_FRAMES,
  PROFILE_PATTERNS,
  PROFILE_TITLES,
  isProfileCosmeticUnlocked,
  type AnyProfileCosmeticSpec,
} from '../cosmetics/profileCosmetics.ts';
import { SLEEVE_CATALOG } from '../cosmetics/sleeveCatalog.ts';
import { PLAYMAT_CATALOG, isPlaymatUnlocked } from '../cosmetics/playmatCatalog.ts';
import { EQUESTRIA_LOCATIONS } from '../locations/equestriaLocations.ts';
import { DAILY_TASK_POOL } from '../../game/dailyTaskManager.ts';
import type { PlayerSaveState } from '../../types/rpg.ts';

export type UnlockableCategory =
  | 'cosmetic'
  | 'skin'
  | 'sleeve'
  | 'playmat'
  | 'banner'
  | 'frame'
  | 'title'
  | 'effect_pattern'
  | 'location'
  | 'friend';

export type UnlockableSourceType =
  | 'starter'
  | 'main_story'
  | 'side_quest'
  | 'exploration'
  | 'friendship'
  | 'collection'
  | 'battle'
  | 'achievement'
  | 'boutique';

export interface UnifiedUnlockableEntry {
  registryKey: string;
  id: string;
  name: string;
  category: UnlockableCategory;
  rarity: string;
  sourceType: UnlockableSourceType;
  requirementText: string;
  description: string;
  isUnlocked: (save: PlayerSaveState) => boolean;
  progress: (save: PlayerSaveState) => { current: number; target: number; label: string };
}

function inferProfileSourceType(spec: AnyProfileCosmeticSpec): UnlockableSourceType {
  if (spec.starterFree || spec.unlockRule.source === 'starter') return 'starter';
  switch (spec.unlockRule.source) {
    case 'explorer':
    case 'location':
    case 'npc_defeat':
      return 'main_story';
    case 'poi':
      return 'exploration';
    case 'friendship':
      return 'friendship';
    case 'collection':
    case 'packs':
      return 'collection';
    case 'achievement':
      return 'achievement';
    case 'wins':
    case 'level':
    default:
      return 'battle';
  }
}

function getProfileCosmeticProgress(spec: AnyProfileCosmeticSpec, save: PlayerSaveState): { current: number; target: number; label: string } {
  if (isProfileCosmeticUnlocked(spec.id, save)) {
    return { current: 1, target: 1, label: 'Unlocked' };
  }
  const rule = spec.unlockRule;
  const req = rule.requiredCount ?? 1;
  switch (rule.source) {
    case 'level':
      return { current: Math.min(req, save.level), target: req, label: `Lv.${save.level}/${req}` };
    case 'wins':
      return { current: Math.min(req, save.stats.matchesWon), target: req, label: `${save.stats.matchesWon}/${req} Wins` };
    case 'packs':
      return { current: Math.min(req, save.stats.packsOpened), target: req, label: `${save.stats.packsOpened}/${req} Packs` };
    case 'poi':
      return { current: Math.min(req, save.discoveredPois.length), target: req, label: `${save.discoveredPois.length}/${req} Landmarks` };
    case 'collection': {
      const count = Object.keys(save.collection).length;
      return { current: Math.min(req, count), target: req, label: `${count}/${req} Cards` };
    }
    case 'friendship': {
      const lvl = rule.targetId ? getFriendshipLevel(save.friendship[rule.targetId] ?? 0) : 1;
      return { current: Math.min(req, lvl), target: req, label: `Friendship Lv.${lvl}/${req}` };
    }
    default:
      return { current: 0, target: 1, label: 'Locked' };
  }
}

function getSleeveProgress(sleeveId: string, save: PlayerSaveState): { current: number; target: number; label: string } {
  if (save.unlockedSleeves.includes(sleeveId)) {
    return { current: 1, target: 1, label: 'Unlocked' };
  }
  const uniqueCards = Object.keys(save.collection).length;
  switch (sleeveId) {
    case 'Constellation Mapkeeper Sleeve':
      return { current: Math.min(15, save.discoveredPois.length), target: 15, label: `${save.discoveredPois.length}/15 Landmarks` };
    case 'Everfree Lantern Sleeve':
      return { current: Math.min(4, save.discoveredPois.length), target: 4, label: `${save.discoveredPois.length}/4 Landmarks` };
    case 'Cutie Mark Mosaic Sleeve':
      return { current: Math.min(8, save.completedQuests.length), target: 8, label: `${save.completedQuests.length}/8 Quests` };
    case 'Grand Collector Gold Sleeve':
      return { current: Math.min(200, uniqueCards), target: 200, label: `${uniqueCards}/200 Cards` };
    case 'Harmony Rainbow Foil Sleeve':
      return { current: Math.min(100, uniqueCards), target: 100, label: `${uniqueCards}/100 Cards` };
    case 'Sugarcube Confetti Sleeve':
      return { current: Math.min(5, save.stats.packsOpened), target: 5, label: `${save.stats.packsOpened}/5 Packs` };
    case 'Hearth’s Warming Frost Sleeve':
      return { current: Math.min(20, save.stats.packsOpened), target: 20, label: `${save.stats.packsOpened}/20 Packs` };
    case 'Sweet Apple Cider Sleeve':
      return { current: Math.min(3, save.stats.matchesWon), target: 3, label: `${save.stats.matchesWon}/3 Wins` };
    case 'Carousel Diamond Sleeve':
      return { current: Math.min(5, save.stats.matchesWon), target: 5, label: `${save.stats.matchesWon}/5 Wins` };
    case 'Sonic Rainboom Sleeve':
      return { current: Math.min(10, save.stats.matchesWon), target: 10, label: `${save.stats.matchesWon}/10 Wins` };
    case 'Harmony Cup Trophy Sleeve':
      return { current: Math.min(15, save.stats.matchesWon), target: 15, label: `${save.stats.matchesWon}/15 Wins` };
    default:
      return { current: 0, target: 1, label: 'Locked' };
  }
}

function inferSleeveSourceType(category: string): UnlockableSourceType {
  switch (category) {
    case 'Starter':
      return 'starter';
    case 'Story':
    case 'Royal':
      return 'main_story';
    case 'Exploration':
      return 'exploration';
    case 'Friendship':
      return 'friendship';
    case 'Collection':
      return 'collection';
    case 'Mastery':
    default:
      return 'battle';
  }
}

export function buildUnifiedUnlockablesCatalog(): UnifiedUnlockableEntry[] {
  const entries: UnifiedUnlockableEntry[] = [];

  // 1. Wardrobe Cosmetics
  for (const item of COSMETIC_CATALOG) {
    if (item.id === 'none') continue;
    const bitsCost = item.unlockRule?.bitsCost ?? 0;
    const sourceType: UnlockableSourceType = item.starterFree
      ? 'starter'
      : bitsCost > 0
        ? 'boutique'
        : item.unlockRule?.source === 'poi'
          ? 'exploration'
          : item.unlockRule?.source === 'friendship'
            ? 'friendship'
            : item.unlockRule?.source === 'achievement'
              ? 'achievement'
              : item.unlockRule?.source === 'collection_complete' || item.unlockRule?.source === 'packs'
                ? 'collection'
                : 'main_story';
    entries.push({
      registryKey: `cosmetic:${item.slot}:${item.id}`,
      id: item.id,
      name: item.label,
      category: 'cosmetic',
      rarity: item.rarity,
      sourceType,
      requirementText: item.starterFree ? 'Starter wardrobe item' : item.unlockHint,
      description: `${item.slot.charAt(0).toUpperCase() + item.slot.slice(1)} cosmetic for your Pony avatar.`,
      isUnlocked: (save) => Boolean(item.starterFree || save.unlockedCosmetics.includes(item.id)),
      progress: (save) => {
        const owned = Boolean(item.starterFree || save.unlockedCosmetics.includes(item.id));
        if (owned) return { current: 1, target: 1, label: 'Unlocked' };
        if (bitsCost > 0) {
          return { current: Math.min(bitsCost, save.bits), target: bitsCost, label: `${save.bits}/${bitsCost} Bits` };
        }
        return { current: 0, target: 1, label: 'Locked' };
      },
    });
  }

  // 2. Pony Skins
  for (const skin of SKIN_CATALOG) {
    entries.push({
      registryKey: `skin:${skin.id}`,
      id: skin.id,
      name: skin.label,
      category: 'skin',
      rarity: skin.rarity,
      sourceType: skin.starterFree ? 'starter' : 'main_story',
      requirementText: skin.starterFree ? 'Starter skin' : skin.unlockHint,
      description: skin.description,
      isUnlocked: (save) => Boolean(skin.starterFree || save.unlockedCosmetics.includes(skin.id)),
      progress: (save) => {
        const owned = Boolean(skin.starterFree || save.unlockedCosmetics.includes(skin.id));
        return owned ? { current: 1, target: 1, label: 'Unlocked' } : { current: 0, target: 1, label: 'Locked' };
      },
    });
  }

  // 3. Card Sleeves
  for (const sleeve of SLEEVE_CATALOG) {
    entries.push({
      registryKey: `sleeve:${sleeve.id}`,
      id: sleeve.id,
      name: sleeve.name,
      category: 'sleeve',
      rarity: sleeve.rarity,
      sourceType: sleeve.starterFree ? 'starter' : inferSleeveSourceType(sleeve.unlockHint),
      requirementText: sleeve.unlockHint,
      description: sleeve.description,
      isUnlocked: (save) => save.unlockedSleeves.includes(sleeve.id),
      progress: (save) => getSleeveProgress(sleeve.id, save),
    });
  }

  // 3b. Battle Playmats
  for (const playmat of PLAYMAT_CATALOG) {
    const sourceType: UnlockableSourceType =
      playmat.isDefault || playmat.starterFree || playmat.unlockRuleType === 'starter'
        ? 'starter'
        : playmat.unlockRuleType === 'side_quest'
          ? 'side_quest'
          : playmat.unlockRuleType === 'achievement'
            ? 'achievement'
            : playmat.unlockRuleType === 'bits'
              ? 'boutique'
              : playmat.unlockRuleType === 'milestone'
                ? 'battle'
                : 'main_story';
    entries.push({
      registryKey: `playmat:${playmat.id}`,
      id: playmat.id,
      name: playmat.name,
      category: 'playmat',
      rarity: playmat.rarity,
      sourceType,
      requirementText: playmat.unlockHint,
      description: playmat.description,
      isUnlocked: (save) => isPlaymatUnlocked(playmat.id, save),
      progress: (save) => {
        if (isPlaymatUnlocked(playmat.id, save)) {
          return { current: 1, target: 1, label: 'Unlocked' };
        }
        if (playmat.requiredChapter && playmat.requiredChapter > 0) {
          const curCh = save.campaignChapter ?? 1;
          return {
            current: Math.min(playmat.requiredChapter, curCh),
            target: playmat.requiredChapter,
            label: `Chapter ${curCh}/${playmat.requiredChapter}`,
          };
        }
        if (playmat.bitsCost && playmat.bitsCost > 0) {
          return {
            current: Math.min(playmat.bitsCost, save.bits),
            target: playmat.bitsCost,
            label: `${save.bits}/${playmat.bitsCost} Bits`,
          };
        }
        if (playmat.requiredWins && playmat.requiredWins > 0) {
          return {
            current: Math.min(playmat.requiredWins, save.stats.matchesWon),
            target: playmat.requiredWins,
            label: `${save.stats.matchesWon}/${playmat.requiredWins} Wins`,
          };
        }
        if (playmat.requiredLevel && playmat.requiredLevel > 0) {
          return {
            current: Math.min(playmat.requiredLevel, save.level),
            target: playmat.requiredLevel,
            label: `Lv.${save.level}/${playmat.requiredLevel}`,
          };
        }
        return { current: 0, target: 1, label: 'Locked' };
      },
    });
  }

  // 4. Profile Cosmetics (Banners, Frames, Titles, Patterns, Effects)
  const addProfileGroup = (list: AnyProfileCosmeticSpec[], cat: UnlockableCategory, prefix: string) => {
    for (const spec of list) {
      if (spec.id === 'none') continue;
      entries.push({
        registryKey: `profile:${prefix}:${spec.id}`,
        id: spec.id,
        name: spec.label,
        category: cat,
        rarity: spec.rarity,
        sourceType: inferProfileSourceType(spec),
        requirementText: spec.unlockHint,
        description: spec.description,
        isUnlocked: (save) => isProfileCosmeticUnlocked(spec.id, save),
        progress: (save) => getProfileCosmeticProgress(spec, save),
      });
    }
  };
  addProfileGroup(PROFILE_BANNERS, 'banner', 'banner');
  addProfileGroup(PROFILE_FRAMES, 'frame', 'frame');
  addProfileGroup(PROFILE_TITLES, 'title', 'title');
  addProfileGroup(PROFILE_PATTERNS, 'effect_pattern', 'pattern');
  addProfileGroup(PROFILE_EFFECTS, 'effect_pattern', 'effect');

  // 5. Equestria World Locations
  for (const loc of EQUESTRIA_LOCATIONS) {
    entries.push({
      registryKey: `location:${loc.id}`,
      id: loc.id,
      name: loc.name,
      category: 'location',
      rarity: loc.unlockChapter >= 4 ? 'Epic' : loc.unlockChapter >= 2 ? 'Rare' : 'Common',
      sourceType: loc.id === 'ponyville' ? 'starter' : 'main_story',
      requirementText: loc.unlockHint ?? `Chapter ${loc.unlockChapter} Story Region`,
      description: `${loc.region} — ${loc.tagline}`,
      isUnlocked: (save) => save.unlockedLocations.includes(loc.id),
      progress: (save) =>
        save.unlockedLocations.includes(loc.id)
          ? { current: 1, target: 1, label: 'Unlocked' }
          : { current: 0, target: 1, label: `Chapter ${loc.unlockChapter}` },
    });
  }

  // 6. Equestria Friends & Companions
  for (const npc of EQUESTRIA_NPCS) {
    const home = EQUESTRIA_LOCATIONS.find((l) => l.id === npc.homeLocation);
    const reqText =
      npc.unlockCondition === 'defeat'
        ? `Defeat ${npc.name} at ${home?.name ?? npc.homeLocation} to befriend`
        : `Unlock ${home?.name ?? npc.homeLocation} and meet ${npc.name}`;
    entries.push({
      registryKey: `friend:${npc.id}`,
      id: npc.id,
      name: npc.name,
      category: 'friend',
      rarity: npc.isCoreExplorerGuardian ? 'Epic' : 'Rare',
      sourceType: npc.unlockCondition === 'defeat' ? 'main_story' : 'side_quest',
      requirementText: reqText,
      description: `${npc.title} · Companion perk: ${npc.companionBonus}`,
      isUnlocked: (save) =>
        npc.unlockCondition === 'defeat'
          ? save.defeatedNpcIds.includes(npc.id)
          : save.unlockedLocations.includes(npc.homeLocation) && (save.metNpcIds?.includes(npc.id) || (save.friendship[npc.id] ?? 0) > 0),
      progress: (save) => {
        const unlocked =
          npc.unlockCondition === 'defeat'
            ? save.defeatedNpcIds.includes(npc.id)
            : save.unlockedLocations.includes(npc.homeLocation) && (save.metNpcIds?.includes(npc.id) || (save.friendship[npc.id] ?? 0) > 0);
        const lvl = getFriendshipLevel(save.friendship[npc.id] ?? 0);
        return unlocked
          ? { current: lvl, target: 10, label: `Befriended (Lv.${lvl})` }
          : { current: 0, target: 1, label: 'Locked' };
      },
    });
  }

  return entries;
}

export const UNIFIED_UNLOCKABLES_CATALOG: UnifiedUnlockableEntry[] = buildUnifiedUnlockablesCatalog();

export interface ProgressionAuditReport {
  ok: boolean;
  errors: string[];
  summary: {
    chapters: number;
    quests: number;
    achievements: number;
    dailyPoolTasks: number;
    locations: number;
    totalPois: number;
    npcs: number;
    unlockablesTotal: number;
  };
}

/**
 * Programmatically audits the entire story, quest, unlockable, location, NPC, achievement,
 * and daily task graph for duplicates, dangling references, circular prerequisites, or
 * mathematically unreachable unlock conditions.
 */
export function validateUnifiedProgressionRegistry(): ProgressionAuditReport {
  const errors: string[] = [];

  const checkUniqueIds = (label: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) errors.push(`Duplicate ${label} ID: ${id}`);
      seen.add(id);
    }
  };

  checkUniqueIds('chapter', CAMPAIGN_CHAPTERS.map((c) => String(c.number)));
  checkUniqueIds('quest', QUESTS.map((q) => q.id));
  checkUniqueIds('achievement', ACHIEVEMENTS.map((a) => a.id));
  checkUniqueIds('dailyTask', DAILY_TASK_POOL.map((d) => d.id));
  checkUniqueIds('location', EQUESTRIA_LOCATIONS.map((l) => l.id));
  checkUniqueIds('npc', EQUESTRIA_NPCS.map((n) => n.id));
  checkUniqueIds('cosmetic', COSMETIC_CATALOG.filter((c) => c.id !== 'none').map((c) => c.id));
  checkUniqueIds('skin', SKIN_CATALOG.map((s) => s.id));
  checkUniqueIds('sleeve', SLEEVE_CATALOG.map((s) => s.id));
  checkUniqueIds('playmat', PLAYMAT_CATALOG.map((p) => p.id));
  checkUniqueIds('unlockableRegistryKey', UNIFIED_UNLOCKABLES_CATALOG.map((u) => u.registryKey));

  const allPois = EQUESTRIA_LOCATIONS.flatMap((l) => l.pois);
  checkUniqueIds('poi', allPois.map((p) => p.id));

  const questMap = new Map(QUESTS.map((q) => [q.id, q]));
  const npcIds = new Set(EQUESTRIA_NPCS.map((n) => n.id));
  const locationIds = new Set(EQUESTRIA_LOCATIONS.map((l) => l.id));
  const sleeveIds = new Set(SLEEVE_CATALOG.map((s) => s.id));

  // Validate chapters reference valid quests, bosses, and sleeves
  for (const ch of CAMPAIGN_CHAPTERS) {
    if (!npcIds.has(ch.bossNpcId)) errors.push(`Chapter ${ch.number} references missing bossNpcId: ${ch.bossNpcId}`);
    if (!sleeveIds.has(ch.completionRewardSleeve)) {
      errors.push(`Chapter ${ch.number} references missing completionRewardSleeve: ${ch.completionRewardSleeve}`);
    }
    for (const qid of ch.questIds) {
      const q = questMap.get(qid);
      if (!q) errors.push(`Chapter ${ch.number} references missing main questId: ${qid}`);
      else if (q.type !== 'main') errors.push(`Chapter ${ch.number} main questIds includes non-main quest: ${qid}`);
    }
    for (const sqid of ch.sideQuestIds ?? []) {
      if (!questMap.has(sqid)) errors.push(`Chapter ${ch.number} references missing sideQuestId: ${sqid}`);
    }
  }

  // Validate quest references & detect circular requiredQuestIds
  for (const q of QUESTS) {
    if (q.giverNpcId && !npcIds.has(q.giverNpcId)) {
      errors.push(`Quest ${q.id} references missing giverNpcId: ${q.giverNpcId}`);
    }
    if (q.locationId && !locationIds.has(q.locationId)) {
      errors.push(`Quest ${q.id} references missing locationId: ${q.locationId}`);
    }
    for (const reqQ of q.unlockRequirements?.requiredQuestIds ?? []) {
      if (!questMap.has(reqQ)) errors.push(`Quest ${q.id} requires missing questId: ${reqQ}`);
    }
    for (const reqLoc of q.unlockRequirements?.requiredLocations ?? []) {
      if (!locationIds.has(reqLoc)) errors.push(`Quest ${q.id} requires missing locationId: ${reqLoc}`);
    }
    for (const nextQ of q.unlocksQuestIds ?? []) {
      if (!questMap.has(nextQ)) errors.push(`Quest ${q.id} unlocks missing questId: ${nextQ}`);
    }
    for (const nextNpc of q.unlocksNpcIds ?? []) {
      if (!npcIds.has(nextNpc)) errors.push(`Quest ${q.id} unlocks missing npcId: ${nextNpc}`);
    }
  }

  // Cycle detection on requiredQuestIds DAG
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const detectCycle = (qid: string) => {
    if (visited.has(qid)) return;
    if (visiting.has(qid)) {
      errors.push(`Circular quest prerequisite detected involving: ${qid}`);
      return;
    }
    visiting.add(qid);
    const q = questMap.get(qid);
    for (const dep of q?.unlockRequirements?.requiredQuestIds ?? []) {
      detectCycle(dep);
    }
    visiting.delete(qid);
    visited.add(qid);
  };
  for (const q of QUESTS) detectCycle(q.id);

  // Reachability verification for landmark-gated unlockables (e.g. Constellation Mapkeeper Sleeve requires 15 POIs)
  if (allPois.length < 15) {
    errors.push(`Constellation Mapkeeper Sleeve requires 15 POIs, but only ${allPois.length} exist in EQUESTRIA_LOCATIONS.`);
  }

  // Verify every daily task location target is a valid location
  for (const dt of DAILY_TASK_POOL) {
    if (dt.targetLocationId && !locationIds.has(dt.targetLocationId)) {
      errors.push(`Daily task ${dt.id} targets invalid location: ${dt.targetLocationId}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      chapters: CAMPAIGN_CHAPTERS.length,
      quests: QUESTS.length,
      achievements: ACHIEVEMENTS.length,
      dailyPoolTasks: DAILY_TASK_POOL.length,
      locations: EQUESTRIA_LOCATIONS.length,
      totalPois: allPois.length,
      npcs: EQUESTRIA_NPCS.length,
      unlockablesTotal: UNIFIED_UNLOCKABLES_CATALOG.length,
    },
  };
}
