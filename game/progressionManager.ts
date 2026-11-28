import { ACHIEVEMENTS, CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import { buildLegalStarterDeck } from '../data/cards/starterDecks.ts';
import {
  COSMETIC_CATALOG,
  COSMETIC_COLLECTIONS,
  getCollectionItems,
  getCosmeticById,
  getCosmeticSpec,
  getSkinSpec,
  SKIN_CATALOG,
  STARTER_MANE_TAIL_IDS,
} from '../data/cosmetics/cosmeticCatalog.ts';
import {
  ALL_PROFILE_COSMETICS,
  evaluateSingleProfileCosmeticRule,
  getProfileCosmeticById,
} from '../data/cosmetics/profileCosmetics.ts';
import {
  CHARACTER_VICTORY_SLEEVES,
  getSleeveSpec,
  STARTER_SLEEVE_ID,
} from '../data/cosmetics/sleeveCatalog.ts';
import {
  findPlaymatSpec,
  PLAYMAT_CATALOG,
} from '../data/cosmetics/playmatCatalog.ts';
import { CORE_EXPLORER_NPC_IDS, EQUESTRIA_NPCS, getFriendshipLevel, getNpcById } from '../data/characters/npcs.ts';
import { EQUESTRIA_LOCATIONS, getUnlockedRegions } from '../data/locations/equestriaLocations.ts';
import { getMapEasterEggById, type MapEasterEgg } from '../data/locations/mapEasterEggs.ts';
import {
  getAuthoritativeNowMs,
  getDailyRewardId,
  getNpcDailyInteractionStatus,
  NPC_DAILY_REFRESH_INTERVAL_MS,
  recordDailyTaskProgressInSave,
  syncDailyTaskCycle,
  type NpcDailyInteractionStatus,
} from './dailyTaskManager.ts';
import { syncMysteryDiscoveriesInSave } from './mysteryAdventureManager.ts';
import type { KayouCard } from '../types/card.ts';
import type { MatchResult } from '../types/game.ts';
import type {
  AccessoryId,
  CapeId,
  DialogueChoice,
  GuaranteedRarity,
  LocationId,
  ManeCosmeticId,
  NeckwearId,
  NpcCharacter,
  NpcDailyTopic,
  OrnamentId,
  OutfitId,
  PlayerSaveState,
  PointOfInterest,
  PonyAvatar,
  PonySkinId,
  Quest,
  QuestCategory,
  QuestRewardRecord,
  RewardTier,
  SavedOutfit,
  SavedOutfitSlots,
  TailCosmeticId,
  SleeveUnlockRecord,
} from '../types/rpg.ts';

export interface CharacterSleeveUnlockReward {
  sleeveId: string;
  sleeveName: string;
  characterId: string;
  characterName: string;
  imageUrl: string;
  unlockedAt: number;
}

export interface MatchRewardsSummary {
  won: boolean;
  bitsGain: number;
  xpGain: number;
  leveledUp: boolean;
  unlockedFriendName: string | null;
  unlockedCardIds: string[];
  unlockedCardNames: string[];
  unlockedCosmetics: string[];
  unlockedLocations: LocationId[];
  advancedChapterTo: number | null;
  explorerCompletedNow: boolean;
  newlyUnlockedSleeves?: string[];
  newlyUnlockedCharacterSleeves?: CharacterSleeveUnlockReward[];
}

const NPC_COSMETIC_REWARDS: Record<string, string[]> = {
  spike: ['adventure_cape'],
  starlight_glimmer: ['monocle_feather'],
  twilight_sparkle: ['crystalline_circlet'],
  pinkie_pie: ['bow_ribbon'],
  applejack: ['sun_straw_hat'],
  rarity: ['gala_cape'],
  fluttershy: ['floral_mantle', 'meadow_blossom'],
  rainbow_dash: ['goggles', 'wonderbolt_vest', 'sonic_prism'],
  zecora: ['explorer_hat', 'everfree_nebula'],
  discord: ['wizard_hat', 'everfree_nebula', 'nightmare_bat_cape'],
  princess_luna: ['starlight_cloak', 'crystal_heart'],
  princess_celestia: ['royal_regalia'],
  // Expanded Cast & Crusaders Cosmetic Drops
  mayor_mare: ['gingham_sundress'],
  trixie: ['nightmare_moon_mask'],
  mrs_cake: ['cider_baker_cap'],
  scootaloo: ['wonderbolt_flightsuit'],
  apple_bloom: ['apple_denim_overalls'],
  big_mcintosh: ['autumn_plaid_poncho'],
  granny_smith: ['cider_apron_cape'],
  sweetie_belle: ['sapphire_bustle_gown'],
  spitfire: ['wonderbolt_helmet', 'wonderbolt_supersonic'],
  daring_do: ['moonlit_potion_cloak', 'antler_leaf_wreath'],
  princess_cadance: ['amore_heart_crown'],
  shining_armor: ['crystal_prism_dress', 'gilded_filigree_collar'],
};

export interface ExplorerStoryStep {
  step: number;
  npcId: string;
  locationId: LocationId;
  chapter: number;
  unlocksLocation?: LocationId;
  advancesChapterTo?: number;
  completesExplorer?: boolean;
  label: string;
}

export const EXPLORER_STORY_PATH: ExplorerStoryStep[] = [
  {
    step: 1,
    npcId: 'spike',
    locationId: 'ponyville',
    chapter: 1,
    unlocksLocation: 'twilights_castle',
    label: "Defeat Spike in Ponyville Square to unlock Twilight's Castle",
  },
  {
    step: 2,
    npcId: 'twilight_sparkle',
    locationId: 'twilights_castle',
    chapter: 1,
    unlocksLocation: 'sugarcube_corner',
    label: "Defeat Twilight Sparkle at Twilight's Castle to unlock Sugarcube Corner",
  },
  {
    step: 3,
    npcId: 'pinkie_pie',
    locationId: 'sugarcube_corner',
    chapter: 1,
    unlocksLocation: 'sweet_apple_acres',
    label: 'Defeat Pinkie Pie at Sugarcube Corner to unlock Sweet Apple Acres',
  },
  {
    step: 4,
    npcId: 'applejack',
    locationId: 'sweet_apple_acres',
    chapter: 1,
    unlocksLocation: 'carousel_boutique',
    label: 'Defeat Applejack at Sweet Apple Acres to unlock Carousel Boutique',
  },
  {
    step: 5,
    npcId: 'rarity',
    locationId: 'carousel_boutique',
    chapter: 1,
    unlocksLocation: 'fluttershys_cottage',
    label: "Defeat Rarity at Carousel Boutique to unlock Fluttershy's Cottage",
  },
  {
    step: 6,
    npcId: 'fluttershy',
    locationId: 'fluttershys_cottage',
    chapter: 1,
    unlocksLocation: 'cloudsdale',
    advancesChapterTo: 2,
    label: "Defeat Fluttershy at Fluttershy's Cottage to begin Chapter 2 & unlock Cloudsdale",
  },
  {
    step: 7,
    npcId: 'rainbow_dash',
    locationId: 'cloudsdale',
    chapter: 2,
    unlocksLocation: 'canterlot',
    label: 'Defeat Rainbow Dash in Cloudsdale to unlock Canterlot',
  },
  {
    step: 8,
    npcId: 'princess_celestia',
    locationId: 'canterlot',
    chapter: 2,
    unlocksLocation: 'everfree_forest',
    advancesChapterTo: 3,
    label: 'Pass Princess Celestia’s Royal Trial in Canterlot to enter Chapter 3 & unlock The Everfree Forest',
  },
  {
    step: 9,
    npcId: 'zecora',
    locationId: 'everfree_forest',
    chapter: 3,
    unlocksLocation: 'rainbow_falls',
    label: 'Defeat Zecora in The Everfree Forest to unlock Rainbow Falls',
  },
  {
    step: 10,
    npcId: 'discord',
    locationId: 'rainbow_falls',
    chapter: 3,
    unlocksLocation: 'crystal_empire',
    advancesChapterTo: 4,
    label: 'Defeat Discord at Rainbow Falls to enter Chapter 4 & unlock The Crystal Empire',
  },
  {
    step: 11,
    npcId: 'princess_luna',
    locationId: 'crystal_empire',
    chapter: 4,
    advancesChapterTo: 5,
    label: 'Defeat Princess Luna in The Crystal Empire to unlock the Chapter 5 Grand Harmony Summit',
  },
  {
    step: 12,
    npcId: 'princess_celestia',
    locationId: 'canterlot',
    chapter: 5,
    completesExplorer: true,
    label: 'Return to Canterlot and defeat Princess Celestia to beat Explorer Mode',
  },
];

const FRIENDSHIP_STATUS_LABELS: string[] = [
  'New Acquaintance',
  'Friendly Face',
  'Trusted Ally',
  'Valued Partner',
  'Close Confidant',
  'Kindred Spirit',
  'True Friend',
  'Bonded Companion',
  'Keeper of Harmony',
  'Element of Harmony',
];

export interface FriendshipRankInfo {
  points: number;
  level: number;
  statusLabel: string;
  pointsInLevel: number;
  pointsForNextLevel: number;
  progressPercent: number;
  isMaxLevel: boolean;
}

export function getFriendshipRankInfo(points: number): FriendshipRankInfo {
  const safePts = Math.max(0, Math.min(900, points));
  const level = getFriendshipLevel(safePts);
  const isMaxLevel = level >= 10;
  const pointsInLevel = isMaxLevel ? 100 : safePts % 100;
  return {
    points: safePts,
    level,
    statusLabel: FRIENDSHIP_STATUS_LABELS[level - 1] ?? 'True Friend',
    pointsInLevel,
    pointsForNextLevel: 100,
    progressPercent: isMaxLevel ? 100 : Math.min(100, pointsInLevel),
    isMaxLevel,
  };
}

export function isNpcUnlockedAsFriend(npc: NpcCharacter, save: PlayerSaveState): boolean {
  if (save.defeatedNpcIds?.includes(npc.id)) return true;
  if ((save.friendship?.[npc.id] ?? 0) > 0) return true;
  if (save.metNpcIds?.includes(npc.id)) return true;
  return false;
}

export function isNpcApproachableOnMap(npc: NpcCharacter, save: PlayerSaveState): boolean {
  if (isNpcUnlockedAsFriend(npc, save)) return true;
  return npc.unlockCondition === 'location' && save.unlockedLocations.includes(npc.homeLocation);
}

export function getRarityRank(rarity: string): number {
  const clean = rarity.replace(/^※/, '');
  const isSpecialFoil = rarity.startsWith('※');
  const map: Record<string, number> = {
    C: 1,
    U: 2,
    ER: 2,
    RR: 3,
    SR: 4,
    SPR: 4,
    PR: 5,
    GR: 6,
    CR: 8,
  };
  return (map[clean] ?? 1) + (isSpecialFoil ? 1 : 0);
}

export function getGuaranteedRarityMinRank(rarity?: GuaranteedRarity, tier?: RewardTier): number {
  if (rarity === 'CR') return 8;
  if (rarity === 'GR') return 6;
  if (rarity === 'SR') return 4;
  if (rarity === 'U') return 2;
  if (rarity === 'C') return 1;
  if (tier === 'Grand') return 6;
  if (tier === 'Heroic') return 5;
  if (tier === 'Adventure') return 4;
  return 2;
}

export function getQuestCategoryNormalized(quest: Quest): QuestCategory {
  if (quest.category) return quest.category;
  if (quest.type === 'character') return 'character';
  if (quest.type === 'main') return 'main';
  return 'side';
}

export function getQuestUnlockReasons(quest: Quest, save: PlayerSaveState): string[] {
  const reasons: string[] = [];
  const req = quest.unlockRequirements;

  const minChap = req?.minChapter ?? quest.chapter;
  if (save.campaignChapter < minChap && !req?.requiredLocations?.every((l) => save.unlockedLocations.includes(l))) {
    reasons.push(`Reach Story Chapter ${minChap}`);
  } else if (req?.minChapter && save.campaignChapter < req.minChapter) {
    reasons.push(`Reach Story Chapter ${req.minChapter}`);
  }

  if (req?.requiredLocations) {
    for (const locId of req.requiredLocations) {
      if (!save.unlockedLocations.includes(locId)) {
        const loc = EQUESTRIA_LOCATIONS.find((l) => l.id === locId);
        reasons.push(`Unlock ${loc?.name ?? locId}`);
      }
    }
  }

  if (req?.requiredQuestIds) {
    for (const qid of req.requiredQuestIds) {
      if (!save.completedQuests.includes(qid)) {
        const prereq = QUESTS.find((q) => q.id === qid);
        reasons.push(`Complete “${prereq?.title ?? qid}”`);
      }
    }
  }

  if (req?.requiredPoiIds) {
    for (const pid of req.requiredPoiIds) {
      if (!save.discoveredPois.includes(pid)) {
        reasons.push(`Discover Landmark (${pid})`);
      }
    }
  }

  if (req?.requiredNpcId && req?.minFriendshipLevel) {
    const curLvl = getFriendshipLevel(save.friendship[req.requiredNpcId] ?? 0);
    if (curLvl < req.minFriendshipLevel) {
      const npc = getNpcById(req.requiredNpcId);
      reasons.push(`Reach Friendship Lv.${req.minFriendshipLevel} with ${npc?.name ?? req.requiredNpcId}`);
    }
  }

  return reasons;
}

export function isQuestUnlocked(quest: Quest, save: PlayerSaveState): boolean {
  if (save.completedQuests.includes(quest.id)) return true;
  if (save.acceptedQuests?.includes(quest.id)) return true;
  if (Object.keys(save.questProgress[quest.id] ?? {}).length > 0) return true;
  return getQuestUnlockReasons(quest, save).length === 0;
}

export function areQuestObjectivesComplete(quest: Quest, save: PlayerSaveState): boolean {
  return quest.objectives.every((obj) => (save.questProgress[quest.id]?.[obj.id] ?? 0) >= obj.requiredCount);
}

export function isQuestClaimed(questId: string, save: PlayerSaveState): boolean {
  if (save.claimedQuestRewards?.includes(questId)) return true;
  if (save.claimedRewardIds?.includes(`quest:${questId}`)) return true;
  // Backwards-compat for saves created prior to claimedQuestRewards that already completed the quest
  if (save.completedQuests.includes(questId) && !save.claimedQuestRewards) return true;
  return false;
}

export function isQuestReadyToClaim(quest: Quest, save: PlayerSaveState): boolean {
  if (isQuestClaimed(quest.id, save)) return false;
  if (!isQuestUnlocked(quest, save)) return false;
  return areQuestObjectivesComplete(quest, save);
}

export type QuestStatus = 'completed' | 'ready_to_claim' | 'active' | 'available' | 'locked';

export function getQuestStatus(quest: Quest, save: PlayerSaveState): QuestStatus {
  if (isQuestClaimed(quest.id, save) || save.completedQuests.includes(quest.id)) {
    return isQuestReadyToClaim(quest, save) ? 'ready_to_claim' : 'completed';
  }
  if (isQuestReadyToClaim(quest, save)) return 'ready_to_claim';
  if (!isQuestUnlocked(quest, save)) return 'locked';

  const hasProgress = quest.objectives.some((o) => (save.questProgress[quest.id]?.[o.id] ?? 0) > 0);
  if (
    save.trackedQuestId === quest.id ||
    save.acceptedQuests?.includes(quest.id) ||
    hasProgress ||
    getQuestCategoryNormalized(quest) === 'main'
  ) {
    return 'active';
  }
  return 'available';
}

export function resolveNpcQuestLocation(npc: NpcCharacter, quest?: Quest): LocationId {
  if (quest?.locationId) {
    const qLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === quest.locationId);
    if (
      qLoc &&
      (qLoc.duelOpponentId === npc.id ||
        qLoc.npcIds.includes(npc.id) ||
        npc.travelLocations?.includes(qLoc.id))
    ) {
      return qLoc.id;
    }
  }
  return npc.homeLocation;
}

export function getQuestTargetLocation(quest: Quest, save?: PlayerSaveState): LocationId {
  if (save) {
    const nextObj = quest.objectives.find(
      (obj) => (save.questProgress[quest.id]?.[obj.id] ?? 0) < obj.requiredCount
    );
    if (nextObj) {
      if (nextObj.kind === 'visit_location') {
        const matchLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === nextObj.targetId);
        if (matchLoc) return matchLoc.id;
      }
      if (nextObj.kind === 'win_duel' || nextObj.kind === 'talk_npc') {
        const npc = getNpcById(nextObj.targetId);
        if (npc) return resolveNpcQuestLocation(npc, quest);
      }
      if (nextObj.kind === 'discover_poi' && nextObj.targetId !== 'any') {
        const poiLoc = EQUESTRIA_LOCATIONS.find((l) => l.pois.some((p) => p.id === nextObj.targetId));
        if (poiLoc) return poiLoc.id;
      }
    }
  }
  if (quest.locationId) return quest.locationId;
  const giver = getNpcById(quest.giverNpcId);
  return giver?.homeLocation ?? 'ponyville';
}

export function getNextIncompleteObjective(quest: Quest, save: PlayerSaveState) {
  return quest.objectives.find(
    (obj) => (save.questProgress[quest.id]?.[obj.id] ?? 0) < obj.requiredCount
  );
}

export type QuestNavigationPlan =
  | { kind: 'claim'; label: string; destinationLabel: string; questId: string }
  | {
      kind: 'travel_explore';
      label: string;
      destinationLabel: string;
      locationId: LocationId;
      poiId?: string;
      unlocked: boolean;
      reason?: string;
    }
  | {
      kind: 'talk_npc';
      label: string;
      destinationLabel: string;
      npcId: string;
      locationId: LocationId;
      unlocked: boolean;
      reason?: string;
    }
  | {
      kind: 'duel_npc';
      label: string;
      destinationLabel: string;
      npcId: string;
      locationId: LocationId;
      unlocked: boolean;
      reason?: string;
    }
  | { kind: 'open_packs'; label: string; destinationLabel: string }
  | { kind: 'build_deck'; label: string; destinationLabel: string }
  | { kind: 'friends_hub'; label: string; destinationLabel: string; npcId?: string }
  | { kind: 'locked'; label: string; destinationLabel: string; reason: string }
  | { kind: 'none' };

export function resolveQuestNavigationPlan(quest: Quest, save: PlayerSaveState): QuestNavigationPlan {
  const status = getQuestStatus(quest, save);
  if (status === 'completed') return { kind: 'none' };
  if (status === 'ready_to_claim') {
    return {
      kind: 'claim',
      label: 'Claim Reward',
      destinationLabel: 'All objectives complete',
      questId: quest.id,
    };
  }
  if (status === 'locked') {
    const reasons = getQuestUnlockReasons(quest, save);
    return {
      kind: 'locked',
      label: 'Locked',
      destinationLabel: reasons[0] ?? 'Unlock requirements pending',
      reason: reasons.join(' · ') || 'Complete earlier chapters or unlock this region first.',
    };
  }

  const nextObj = getNextIncompleteObjective(quest, save);
  const fallbackLocId = getQuestTargetLocation(quest, save);
  const fallbackLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === fallbackLocId);

  if (!nextObj) {
    const locUnlocked = save.unlockedLocations.includes(fallbackLocId);
    return {
      kind: 'travel_explore',
      label: locUnlocked ? `Travel to ${fallbackLoc?.name ?? fallbackLocId}` : `${fallbackLoc?.name ?? fallbackLocId} Locked`,
      destinationLabel: fallbackLoc?.name ?? 'Equestria',
      locationId: fallbackLocId,
      unlocked: locUnlocked,
      reason: fallbackLoc?.unlockHint,
    };
  }

  if (nextObj.kind === 'visit_location') {
    const targetLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === nextObj.targetId) ?? fallbackLoc;
    const locId = targetLoc?.id ?? fallbackLocId;
    const unlocked = save.unlockedLocations.includes(locId);
    return {
      kind: 'travel_explore',
      label: unlocked ? `Explore ${targetLoc?.name ?? locId}` : `${targetLoc?.name ?? locId} Locked`,
      destinationLabel: targetLoc?.name ?? locId,
      locationId: locId,
      unlocked,
      reason: targetLoc?.unlockHint,
    };
  }

  if (nextObj.kind === 'discover_poi') {
    const poiLoc =
      (nextObj.targetId !== 'any'
        ? EQUESTRIA_LOCATIONS.find((l) => l.pois.some((p) => p.id === nextObj.targetId))
        : undefined) ??
      fallbackLoc ??
      EQUESTRIA_LOCATIONS[0];
    const targetPoi =
      nextObj.targetId === 'any'
        ? poiLoc.pois.find((p) => !save.discoveredPois.includes(p.id)) ?? poiLoc.pois[0]
        : poiLoc.pois.find((p) => p.id === nextObj.targetId);
    const unlocked = save.unlockedLocations.includes(poiLoc.id);
    return {
      kind: 'travel_explore',
      label: unlocked ? `Inspect at ${poiLoc.name}` : `${poiLoc.name} Locked`,
      destinationLabel: targetPoi ? `${targetPoi.name} (${poiLoc.name})` : poiLoc.name,
      locationId: poiLoc.id,
      poiId: targetPoi?.id,
      unlocked,
      reason: poiLoc.unlockHint,
    };
  }

  if (nextObj.kind === 'win_duel') {
    const npc = getNpcById(nextObj.targetId);
    if (npc) {
      const targetLocId = resolveNpcQuestLocation(npc, quest);
      const npcLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === targetLocId);
      const locUnlocked = save.unlockedLocations.includes(targetLocId);
      return {
        kind: 'duel_npc',
        label: locUnlocked ? `Duel ${npc.name}` : `${npcLoc?.name ?? targetLocId} Locked`,
        destinationLabel: `Duel ${npc.name} · ${npcLoc?.name ?? targetLocId}`,
        npcId: npc.id,
        locationId: targetLocId,
        unlocked: locUnlocked,
        reason: npcLoc?.unlockHint,
      };
    }
  }

  if (nextObj.kind === 'talk_npc') {
    const npc = getNpcById(nextObj.targetId);
    if (npc) {
      const targetLocId = resolveNpcQuestLocation(npc, quest);
      const npcLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === targetLocId);
      const approachable = isNpcApproachableOnMap(npc, save);
      const locUnlocked = save.unlockedLocations.includes(targetLocId);
      if (!approachable && locUnlocked) {
        return {
          kind: 'duel_npc',
          label: `Defeat ${npc.name} to Unlock Talk`,
          destinationLabel: `Duel ${npc.name} · ${npcLoc?.name ?? targetLocId}`,
          npcId: npc.id,
          locationId: targetLocId,
          unlocked: true,
          reason: `Defeat ${npc.name} in ${npcLoc?.name ?? 'this area'} first to unlock conversation.`,
        };
      }
      return {
        kind: 'talk_npc',
        label: approachable ? `Talk to ${npc.name}` : `${npcLoc?.name ?? targetLocId} Locked`,
        destinationLabel: `Friends · ${npc.name} (${npcLoc?.name ?? targetLocId})`,
        npcId: npc.id,
        locationId: targetLocId,
        unlocked: approachable,
        reason: approachable ? undefined : npcLoc?.unlockHint,
      };
    }
  }

  if (nextObj.kind === 'open_pack' || nextObj.kind === 'collect_cards') {
    return {
      kind: 'open_packs',
      label: 'Open Booster Packs',
      destinationLabel: 'Booster Packs Shop',
    };
  }

  if (nextObj.kind === 'build_deck') {
    return {
      kind: 'build_deck',
      label: 'Open Deck Builder',
      destinationLabel: 'Deck Builder',
    };
  }

  if (nextObj.kind === 'friendship_level') {
    const specificNpc = nextObj.targetId !== 'any' ? getNpcById(nextObj.targetId) : undefined;
    if (specificNpc && !isNpcApproachableOnMap(specificNpc, save)) {
      const targetLocId = resolveNpcQuestLocation(specificNpc, quest);
      const npcLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === targetLocId);
      const locUnlocked = save.unlockedLocations.includes(targetLocId);
      return {
        kind: 'duel_npc',
        label: locUnlocked ? `Duel ${specificNpc.name} to Befriend` : `${npcLoc?.name ?? targetLocId} Locked`,
        destinationLabel: `${specificNpc.name} · ${npcLoc?.name ?? targetLocId}`,
        npcId: specificNpc.id,
        locationId: targetLocId,
        unlocked: locUnlocked,
        reason: locUnlocked
          ? `Defeat ${specificNpc.name} first to unlock Friendship growth.`
          : npcLoc?.unlockHint,
      };
    }
    const displayNpc = specificNpc ?? (quest.giverNpcId ? getNpcById(quest.giverNpcId) : undefined);
    const approachedDisplay = displayNpc && isNpcApproachableOnMap(displayNpc, save) ? displayNpc : undefined;
    return {
      kind: 'friends_hub',
      label: approachedDisplay ? `Visit ${approachedDisplay.name}` : 'Visit Friends',
      destinationLabel: approachedDisplay ? `Friends · ${approachedDisplay.name}` : 'Friends & Companions',
      npcId: approachedDisplay?.id,
    };
  }

  return { kind: 'none' };
}

export function normalizeFullCardId(cid: string): string {
  if (cid.includes('::')) return cid;
  if (/^(PR\d+)/i.test(cid)) return `PR::${cid}`;
  const setPrefix = cid.split('-')[0].replace(/^※/, '').replace(/[A-F]$/i, '');
  const resolved = cardDB.findFirstByCardNumber(cid);
  return resolved?.id ?? `${setPrefix}::${cid}`;
}

export function getPreviewCardPoolForQuest(quest: Quest): KayouCard[] {
  const npcId = quest.rewards.cardPoolNpcId ?? quest.giverNpcId;
  const npc = getNpcById(npcId);
  const candidateIds = Array.from(
    new Set([
      ...(quest.rewards.cardIds ?? []).map(normalizeFullCardId),
      ...(npc?.cardRewardPool ?? []).map(normalizeFullCardId),
    ])
  );
  const minRank = getGuaranteedRarityMinRank(quest.guaranteedRarity, quest.rewardTier);
  const cards = candidateIds
    .map((id) => cardDB.getCardById(id))
    .filter((c): c is KayouCard => Boolean(c));

  const qualifying = cards.filter((c) => getRarityRank(c.rarity) >= minRank);
  if (qualifying.length > 0) {
    return qualifying.sort((a, b) => getRarityRank(b.rarity) - getRarityRank(a.rarity));
  }
  return cards;
}

export function selectScaledCardRewardFromPool(
  quest: Quest,
  collection: Record<string, number>
): string[] {
  const npcId = quest.rewards.cardPoolNpcId ?? quest.giverNpcId;
  const npc = getNpcById(npcId);
  const explicitIds = (quest.rewards.cardIds ?? []).map(normalizeFullCardId);
  const npcPoolIds = (npc?.cardRewardPool ?? []).map(normalizeFullCardId);
  const combinedIds = Array.from(new Set([...explicitIds, ...npcPoolIds]));
  const minRank = getGuaranteedRarityMinRank(quest.guaranteedRarity, quest.rewardTier);

  const validCards = combinedIds
    .map((id) => cardDB.getCardById(id))
    .filter((c): c is KayouCard => Boolean(c));

  let qualifying = validCards.filter((c) => getRarityRank(c.rarity) >= minRank);

  // If pool had no cards meeting guaranteed minRank, supplement cleanly from verified catalog matching character/all
  if (qualifying.length === 0 && cardDB.getAllCards().length > 0) {
    const charName = npc?.name.split(' ')[0].toLowerCase() ?? '';
    const catMatches = cardDB
      .getAllCards()
      .filter((c) => getRarityRank(c.rarity) >= minRank && (!charName || c.name.toLowerCase().includes(charName)));
    qualifying =
      catMatches.length > 0
        ? catMatches
        : cardDB.getAllCards().filter((c) => getRarityRank(c.rarity) >= minRank);
  }

  const targetCount = quest.rewardTier === 'Grand' && explicitIds.length >= 2 ? 2 : 1;
  const chosen: string[] = [];

  // Priority 1: Unowned cards meeting guaranteed tier
  const unownedQualifying = qualifying.filter((c) => (collection[c.id] ?? 0) === 0);
  // Priority 2: Under 4-copy deck limit cards meeting guaranteed tier
  const under4Qualifying = qualifying.filter((c) => {
    const owned = collection[c.id] ?? 0;
    return owned > 0 && owned < 4;
  });

  // Sort within buckets so higher tier explicit/thematic cards sit neatly, avoiding duplicate excess
  const ordered = [
    ...unownedQualifying,
    ...under4Qualifying,
    ...qualifying,
    ...validCards.filter((c) => (collection[c.id] ?? 0) === 0),
    ...validCards,
  ];

  for (const card of ordered) {
    if (chosen.length >= targetCount) break;
    if (!chosen.includes(card.id)) {
      chosen.push(card.id);
    }
  }

  return chosen;
}

export function getNextStoryMilestone(save: PlayerSaveState): ExplorerStoryStep | null {
  if (save.explorerCompleted) return null;
  const defeated = save.defeatedNpcIds ?? [];
  for (const step of EXPLORER_STORY_PATH) {
    if (step.completesExplorer) {
      if (save.campaignChapter >= 5 && !save.explorerCompleted) return step;
      continue;
    }
    if (step.npcId === 'princess_celestia' && step.chapter === 2) {
      if (!save.unlockedLocations.includes('everfree_forest') && save.campaignChapter < 3) {
        return step;
      }
      continue;
    }
    if (!defeated.includes(step.npcId)) {
      return step;
    }
  }
  return EXPLORER_STORY_PATH[EXPLORER_STORY_PATH.length - 1];
}

export function xpForNextLevel(level: number): number {
  return 100 + (level - 1) * 65;
}

export function grantXpAndLevelUp(save: PlayerSaveState, xpAmount: number): { save: PlayerSaveState; leveledUp: boolean } {
  let xp = save.xp + xpAmount;
  let level = save.level;
  let leveledUp = false;
  let bitsBonus = 0;

  while (xp >= xpForNextLevel(level)) {
    xp -= xpForNextLevel(level);
    level += 1;
    leveledUp = true;
    bitsBonus += 50;
  }

  return {
    save: { ...save, xp, level, bits: save.bits + bitsBonus },
    leveledUp,
  };
}

export function addCardToCollection(save: PlayerSaveState, cardId: string, qty = 1): PlayerSaveState {
  const nextCol = { ...save.collection, [cardId]: (save.collection[cardId] ?? 0) + qty };
  return {
    ...save,
    collection: nextCol,
    stats: {
      ...save.stats,
      cardsCollectedUnique: Object.keys(nextCol).length,
    },
  };
}

export function evaluateAchievements(save: PlayerSaveState): { save: PlayerSaveState; newlyUnlocked: string[]; unlockedCosmetics: string[] } {
  let next: PlayerSaveState = {
    ...save,
    achievementUnlockedAt: { ...(save.achievementUnlockedAt ?? {}) },
    claimedRewardIds: [...(save.claimedRewardIds ?? [])],
  };
  const newlyUnlocked: string[] = [];
  const unlockedCosmetics: string[] = [];

  for (const ach of ACHIEVEMENTS) {
    const rewardId = `achievement:${ach.id}`;
    if (next.unlockedAchievements.includes(ach.id) || next.claimedRewardIds?.includes(rewardId)) {
      if (!next.unlockedAchievements.includes(ach.id)) {
        next.unlockedAchievements = [...next.unlockedAchievements, ach.id];
      }
      if (!next.achievementUnlockedAt![ach.id]) {
        next.achievementUnlockedAt![ach.id] = next.updatedAt || Date.now();
      }
      continue;
    }
    if (ach.check(next)) {
      newlyUnlocked.push(ach.title);
      next.unlockedAchievements = [...next.unlockedAchievements, ach.id];
      next.claimedRewardIds = Array.from(new Set([...(next.claimedRewardIds ?? []), rewardId]));
      next.achievementUnlockedAt![ach.id] = Date.now();
      next.bits += ach.rewardBits;
      next.unopenedPacks = {
        ...next.unopenedPacks,
        BP01: (next.unopenedPacks.BP01 ?? 0) + ach.rewardPacks,
      };
      if (ach.rewardCosmetic && !next.unlockedCosmetics.includes(ach.rewardCosmetic)) {
        next.unlockedCosmetics = [...next.unlockedCosmetics, ach.rewardCosmetic];
        unlockedCosmetics.push(ach.rewardCosmetic);
      }
    }
  }
  return { save: next, newlyUnlocked, unlockedCosmetics };
}

export function evaluateSleeveUnlocks(
  save: PlayerSaveState,
  options?: {
    source?: 'character_victory' | 'retroactive_victory' | 'progression';
    matchId?: string;
    nowMs?: number;
  }
): {
  save: PlayerSaveState;
  newlyUnlockedSleeves: string[];
  newlyUnlockedCharacterSleeves: CharacterSleeveUnlockReward[];
} {
  const nowMs = options?.nowMs ?? getAuthoritativeNowMs();
  const existing = new Set(save.unlockedSleeves ?? [STARTER_SLEEVE_ID]);
  existing.add(STARTER_SLEEVE_ID);
  const existingRecords: Record<string, SleeveUnlockRecord> = {
    ...(save.sleeveUnlockRecords ?? {}),
  };
  let recordsMutated = false;

  if (!existingRecords[STARTER_SLEEVE_ID]) {
    existingRecords[STARTER_SLEEVE_ID] = {
      sleeveId: STARTER_SLEEVE_ID,
      unlockedAt: save.createdAt || nowMs,
      source: 'starter',
    };
    recordsMutated = true;
  }

  const newlyUnlockedSleeves: string[] = [];
  const newlyUnlockedCharacterSleeves: CharacterSleeveUnlockReward[] = [];

  const grant = (
    sleeveId: string,
    meta?: {
      characterId?: string;
      characterName?: string;
      source?: SleeveUnlockRecord['source'];
      matchId?: string;
    }
  ) => {
    const isNew = !existing.has(sleeveId);
    if (isNew) {
      existing.add(sleeveId);
      newlyUnlockedSleeves.push(sleeveId);
    }
    if (!existingRecords[sleeveId]) {
      existingRecords[sleeveId] = {
        sleeveId,
        characterId: meta?.characterId,
        characterName: meta?.characterName,
        unlockedAt: nowMs,
        source: meta?.source ?? options?.source ?? 'progression',
        matchId: meta?.matchId ?? options?.matchId,
      };
      recordsMutated = true;
    }
    return isNew;
  };

  const defeatedSet = new Set<string>(save.defeatedNpcIds ?? []);
  // Also recognize verified past non-PvP victory records from matchHistory (retroactive unlock support)
  for (const mh of save.matchHistory ?? []) {
    if (mh?.won && mh.mode !== 'online_pvp' && mh.opponentName) {
      const oppLower = mh.opponentName.trim().toLowerCase();
      const matchedNpc = EQUESTRIA_NPCS.find((n) => n.name.toLowerCase() === oppLower);
      if (matchedNpc) defeatedSet.add(matchedNpc.id);
    }
  }
  const defeated = Array.from(defeatedSet);
  const met = save.metNpcIds ?? [];
  const completedQ = save.completedQuests ?? [];
  const friendship = save.friendship ?? {};
  const pois = save.discoveredPois ?? [];
  const customDecksCount = save.decks.filter((d) => !d.id.startsWith('starter-')).length;

  // 1. Twilight Starlight Sleeve: Ch.1 complete or defeat Twilight
  if (defeated.includes('twilight_sparkle') || save.campaignChapter >= 2) {
    grant('Twilight Starlight Sleeve');
  }
  // 2. Sweet Apple Harvest Sleeve: defeat Applejack or Friendship Lv.3
  if (defeated.includes('applejack') || getFriendshipLevel(friendship.applejack ?? 0) >= 3) {
    grant('Sweet Apple Harvest Sleeve');
  }
  // 3. Sugarcube Party Confetti Sleeve: defeat Pinkie Pie or open 8 packs
  if (defeated.includes('pinkie_pie') || (save.stats?.packsOpened ?? 0) >= 8) {
    grant('Sugarcube Party Confetti Sleeve');
  }
  // 4. Fluttershy Meadow Sanctuary Sleeve: defeat Fluttershy or Friendship Lv.3
  if (defeated.includes('fluttershy') || getFriendshipLevel(friendship.fluttershy ?? 0) >= 3) {
    grant('Fluttershy Meadow Sanctuary Sleeve');
  }
  // 5. Carousel Couture Sapphire Sleeve: defeat Rarity or save 2 custom decks
  if (defeated.includes('rarity') || customDecksCount >= 2 || save.decks.length >= 3) {
    grant('Carousel Couture Sapphire Sleeve');
  }
  // 6. Wonderbolt Wing Sleeve: Ch.2 complete or defeat Rainbow Dash
  if (defeated.includes('rainbow_dash') || save.campaignChapter >= 3) {
    grant('Wonderbolt Wing Sleeve');
  }
  // 7. Canterlot Solar Crest Sleeve: Ch.2 Celestia trial or Canterlot scrolls quest
  if (
    save.unlockedLocations.includes('everfree_forest') ||
    save.campaignChapter >= 3 ||
    completedQ.includes('q-explore-canterlot-scrolls')
  ) {
    grant('Canterlot Solar Crest Sleeve');
  }
  // 8. Lunar Eclipse Sleeve: Ch.3 complete or defeat Princess Luna
  if (defeated.includes('princess_luna') || save.campaignChapter >= 4) {
    grant('Lunar Eclipse Sleeve');
  }
  // 9. Everfree Arcane Potion Sleeve: defeat Zecora or complete Everfree herbs quest
  if (defeated.includes('zecora') || completedQ.includes('q-explore-everfree-herbs')) {
    grant('Everfree Arcane Potion Sleeve');
  }
  // 10. Chaos Draconequus Grid Sleeve: defeat Discord
  if (defeated.includes('discord')) {
    grant('Chaos Draconequus Grid Sleeve');
  }
  // 11. Cutie Mark Crusaders Shield Sleeve: befriend all 3 Crusaders or complete Grand Clubhouse quest
  if (
    completedQ.includes('q-side-cmc-grand-clubhouse') ||
    (['apple_bloom', 'sweetie_belle', 'scootaloo'] as const).every(
      (id) => defeated.includes(id) || met.includes(id) || (friendship[id] ?? 0) > 0
    )
  ) {
    grant('Cutie Mark Crusaders Shield Sleeve');
  }
  // 12. Crystal Heart Prism Sleeve: Ch.4 complete or Cadance Friendship Lv.3
  if (
    save.campaignChapter >= 5 ||
    getFriendshipLevel(friendship.princess_cadance ?? 0) >= 3 ||
    defeated.includes('princess_cadance')
  ) {
    grant('Crystal Heart Prism Sleeve');
  }
  // 13. Constellation Mapkeeper Sleeve: discover 15+ landmarks
  if (pois.length >= 15) {
    grant('Constellation Mapkeeper Sleeve');
  }
  // 14. Grand Tournament Emerald Sleeve: win 10+ total matches or win a Hard/Expert duel
  if ((save.stats?.matchesWon ?? 0) >= 10 || (save.stats?.hardChallengeWins ?? 0) >= 1) {
    grant('Grand Tournament Emerald Sleeve');
  }
  // 15. Royal Alicorn Gold Sleeve: beat Explorer Mode
  if (save.explorerCompleted) {
    grant('Royal Alicorn Gold Sleeve');
  }

  // 16-22. Seven Character Victory Sleeves (strictly awarded on actual victory against that character)
  for (const charSleeve of CHARACTER_VICTORY_SLEEVES) {
    if (!charSleeve.characterId) continue;
    if (defeatedSet.has(charSleeve.characterId)) {
      const unlockSource: SleeveUnlockRecord['source'] =
        options?.source === 'character_victory' ? 'character_victory' : 'retroactive_victory';
      const isNew = grant(charSleeve.id, {
        characterId: charSleeve.characterId,
        characterName: charSleeve.characterName,
        source: unlockSource,
        matchId: options?.matchId,
      });
      if (isNew) {
        newlyUnlockedCharacterSleeves.push({
          sleeveId: charSleeve.id,
          sleeveName: charSleeve.name,
          characterId: charSleeve.characterId,
          characterName: charSleeve.characterName ?? charSleeve.name,
          imageUrl: charSleeve.imageUrl ?? '',
          unlockedAt: nowMs,
        });
      }
    }
  }

  if (
    newlyUnlockedSleeves.length === 0 &&
    !recordsMutated &&
    (save.unlockedSleeves ?? []).includes(STARTER_SLEEVE_ID)
  ) {
    return { save, newlyUnlockedSleeves, newlyUnlockedCharacterSleeves };
  }

  return {
    save: {
      ...save,
      unlockedSleeves: Array.from(existing),
      sleeveUnlockRecords: existingRecords,
    },
    newlyUnlockedSleeves,
    newlyUnlockedCharacterSleeves,
  };
}

function isRuleConditionSatisfied(id: string, save: PlayerSaveState): boolean {
  const defeated = save.defeatedNpcIds ?? [];
  const completedQ = save.completedQuests ?? [];
  const friendship = save.friendship ?? {};
  const pois = save.discoveredPois ?? [];
  const ach = save.unlockedAchievements ?? [];
  const uniqueCards = Object.keys(save.collection ?? {}).length;
  const hardWins = save.stats?.hardChallengeWins ?? 0;
  const matchesWon = save.stats?.matchesWon ?? 0;
  const packsOpened = save.stats?.packsOpened ?? 0;

  // Check secondary hints so every unlockHint statement is honored accurately
  switch (id) {
    case 'none':
    case 'classic':
    case 'glasses':
    case 'clover_beret':
    case 'saddlebag':
    case 'picnic_checkered_scarf':
      return true;
    case 'velvet_fascinator':
      return completedQ.includes('q-ch2-deckbuilder');
    case 'debutante_sunhat':
      return pois.includes('poi-canterlot-archives') || getFriendshipLevel(friendship.princess_celestia ?? 0) >= 3;
    case 'amore_heart_crown':
      return defeated.includes('princess_cadance') || completedQ.includes('q-char-cadance-aurora');
    case 'snowflake_earmuffs':
      return pois.length >= 6;
    case 'cider_baker_cap':
      return defeated.includes('mrs_cake') || defeated.includes('granny_smith') || completedQ.includes('q-side-sugarcube-baking');
    case 'daisy_meadow_crown':
      return getFriendshipLevel(friendship.fluttershy ?? 0) >= 2;
    case 'nightmare_moon_mask':
      return defeated.includes('trixie') || pois.includes('poi-everfree-hut');
    case 'antler_leaf_wreath':
      return completedQ.includes('q-explore-everfree-herbs') || defeated.includes('daring_do');
    case 'harmony_six_crown':
      return ach.includes('ach-collector-150') || uniqueCards >= 60 || (save.lastTournamentClaimAt ?? 0) > 0;
    case 'gingham_sundress':
      return defeated.includes('mayor_mare');
    case 'sapphire_bustle_gown':
      return defeated.includes('sweetie_belle');
    case 'celestia_solar_gown':
      return completedQ.includes('q-explore-canterlot-scrolls') || save.campaignChapter >= 5;
    case 'noble_gala_tailcoat':
      return matchesWon >= 5;
    case 'crystal_prism_dress':
      return defeated.includes('shining_armor') || getFriendshipLevel(friendship.princess_cadance ?? 0) >= 3;
    case 'wonderbolt_flightsuit':
      return defeated.includes('scootaloo') || completedQ.includes('q-side-cmc-scooter');
    case 'winter_fur_coat':
      return pois.includes('poi-crystal-heart');
    case 'autumn_plaid_poncho':
      return defeated.includes('big_mcintosh');
    case 'spring_blossom_dress':
      return completedQ.includes('q-char-fluttershy-critters') || getFriendshipLevel(friendship.fluttershy ?? 0) >= 3;
    case 'summer_beach_sarong':
      return pois.length >= 4;
    case 'sugarcube_confetti_dress':
      return packsOpened >= 5 || completedQ.includes('q-side-sugarcube-baking');
    case 'zecora_botanist_tunic':
      return getFriendshipLevel(friendship.zecora ?? 0) >= 3 || save.unlockedLocations.includes('everfree_forest');
    case 'apple_denim_overalls':
      return defeated.includes('apple_bloom');
    case 'harmony_sixgem_gown':
      return (save.lastTournamentClaimAt ?? 0) > 0 || uniqueCards >= 50;
    case 'courier_satchel_drape':
      return pois.length >= 2;
    case 'couture_silk_stole':
      return getFriendshipLevel(friendship.rarity ?? 0) >= 3;
    case 'royal_velvet_train':
      return ach.includes('ach-pack-10') || matchesWon >= 10;
    case 'aurora_ice_veil':
      return completedQ.includes('q-ch4-crystal');
    case 'hearth_fur_mantle':
      return ach.includes('ach-explorer-5') || pois.length >= 5;
    case 'nightmare_bat_cape':
      return completedQ.includes('q-side-trixie-finale') || defeated.includes('discord');
    case 'moonlit_potion_cloak':
      return defeated.includes('daring_do');
    case 'cider_apron_cape':
      return defeated.includes('granny_smith');
    case 'prism_rainbow_shawl':
      return hardWins >= 1;
    case 'diamond_drop_necklace':
      return pois.includes('poi-boutique-gems');
    case 'gilded_filigree_collar':
      return ach.includes('ach-first-victory') || matchesWon >= 1 || defeated.includes('shining_armor');
    case 'arctic_crystal_choker':
      return getFriendshipLevel(friendship.princess_cadance ?? 0) >= 2;
    case 'supersonic_flight_scarf':
      return completedQ.includes('q-char-spitfire-flight') || getFriendshipLevel(friendship.rainbow_dash ?? 0) >= 3;
    case 'hearth_knitted_scarf':
      return packsOpened >= 3;
    case 'hearth_bell_collar':
      return getFriendshipLevel(friendship.pinkie_pie ?? 0) >= 2;
    case 'country_plaid_bandana':
      return completedQ.includes('q-char-applebloom-crusade') || getFriendshipLevel(friendship.applejack ?? 0) >= 2;
    case 'harmony_medallion_chain':
      return completedQ.includes('q-side-echo-convergence') || uniqueCards >= 100;
    case 'friendship_charm_cuff':
      return completedQ.includes('q-ch4-companion') || Object.values(friendship).some((pts) => getFriendshipLevel(pts) >= 2);
    case 'pearl_hoof_cuffs':
      return completedQ.includes('q-side-cmc-boutique') || completedQ.includes('q-ch1-boutique-meadow');
    case 'royal_crest_drops':
      return save.level >= 5;
    case 'diamond_wing_filigree':
      return getFriendshipLevel(friendship.princess_luna ?? 0) >= 3 || pois.length >= 10;
    case 'aero_wing_guards':
      return pois.includes('poi-cloudsdale-colosseum') || getFriendshipLevel(friendship.rainbow_dash ?? 0) >= 2;
    case 'rose_petal_corsage':
      return completedQ.includes('q-side-cmc-grand-clubhouse');
    case 'firefly_wing_clips':
      return pois.length >= 8 || completedQ.includes('q-ch1-castle');
    case 'zap_apple_tail_tie':
      return completedQ.includes('q-char-bigmac-harvest') || completedQ.includes('q-char-granny-zapapples');
    case 'rainbow_wing_sparkles':
      return ach.includes('ach-friendship-max') || Object.values(friendship).some((pts) => getFriendshipLevel(pts) >= 5);
    case 'carousel_silk':
      return completedQ.includes('q-side-daring-relic');
    case 'frost_aurora':
      return pois.length >= 10 || save.unlockedLocations.length >= 11 || save.level >= 6;
    case 'wonderbolt_supersonic':
      return defeated.includes('spitfire') || matchesWon >= 3;
    case 'everfree_nebula':
      return defeated.includes('zecora') || defeated.includes('discord');
    case 'eclipse_astral':
      return hardWins >= 1;
    case 'harmony_ascendant':
      return hardWins >= 3;
    case 'crown_tiara':
    case 'champion_cape':
    case 'solar_sovereign':
      return Boolean(save.explorerCompleted);
    default:
      return false;
  }
}

export function evaluateCosmeticUnlocks(save: PlayerSaveState): {
  save: PlayerSaveState;
  newlyUnlockedCosmetics: string[];
  unlockedNotifications: string[];
} {
  const existing = new Set(save.unlockedCosmetics ?? ['none', 'classic']);
  ['none', 'glasses', 'clover_beret', 'saddlebag', 'picnic_checkered_scarf', 'classic', ...STARTER_MANE_TAIL_IDS].forEach((id) =>
    existing.add(id)
  );

  const newlyUnlockedCosmetics: string[] = [];
  const unlockedNotifications: string[] = [];

  const grant = (id: string, customNote?: string) => {
    if (!existing.has(id)) {
      existing.add(id);
      newlyUnlockedCosmetics.push(id);
      if (customNote) {
        unlockedNotifications.push(customNote);
      } else {
        const skin = getSkinSpec(id);
        if (skin) {
          unlockedNotifications.push(`${skin.rarity} Skin Unlocked: ${skin.label}!`);
        } else {
          const item = getCosmeticById(id);
          unlockedNotifications.push(`Cosmetic Unlocked: ${item?.label ?? id}!`);
        }
      }
    }
  };

  // Evaluate generic rule sources + explicit secondary rules
  const checkCollectible = (id: string, rule: { source: string; targetId?: string; requiredCount?: number }, starterFree?: boolean) => {
    if (starterFree || rule.source === 'starter') {
      grant(id);
      return;
    }
    if (isRuleConditionSatisfied(id, save)) {
      grant(id);
      return;
    }
    const { source, targetId, requiredCount = 1 } = rule;
    if (source === 'npc_defeat' && targetId && save.defeatedNpcIds.includes(targetId)) {
      grant(id);
    } else if (source === 'quest' && targetId && save.completedQuests.includes(targetId)) {
      grant(id);
    } else if (source === 'friendship' && targetId && getFriendshipLevel(save.friendship[targetId] ?? 0) >= requiredCount) {
      grant(id);
    } else if (source === 'poi') {
      if (targetId ? save.discoveredPois.includes(targetId) : save.discoveredPois.length >= requiredCount) {
        grant(id);
      }
    } else if (source === 'achievement' && targetId && save.unlockedAchievements.includes(targetId)) {
      grant(id);
    } else if (source === 'chapter' && (save.campaignChapter >= requiredCount || (requiredCount >= 6 && save.explorerCompleted))) {
      grant(id);
    } else if (source === 'difficulty' && (save.stats.hardChallengeWins ?? 0) >= requiredCount) {
      grant(id);
    } else if (source === 'packs' && (save.stats.packsOpened ?? 0) >= requiredCount) {
      grant(id);
    } else if (source === 'tournament' && ((save.lastTournamentClaimAt ?? 0) > 0 || Object.keys(save.collection).length >= 50)) {
      grant(id);
    }
  };

  for (const item of COSMETIC_CATALOG) {
    if (item.isCollectionReward || item.unlockRule.source === 'collection_complete') continue;
    if ((item.archived || item.available === false) && !existing.has(item.id)) continue;
    checkCollectible(item.id, item.unlockRule, item.starterFree);
  }
  for (const skin of SKIN_CATALOG) {
    if ((skin.archived || skin.available === false) && !existing.has(skin.id)) continue;
    checkCollectible(skin.id, skin.unlockRule, skin.starterFree);
  }

  // Evaluate unlocked profile banners, frames, patterns, effects, and titles
  for (const pSpec of ALL_PROFILE_COSMETICS) {
    if (pSpec.id === 'none' || pSpec.id === 'shimmer' || pSpec.id === 'starfield' || pSpec.id === 'filigree') {
      continue;
    }
    if ((pSpec.archived || pSpec.available === false) && !existing.has(pSpec.id)) continue;
    if (!existing.has(pSpec.id) && evaluateSingleProfileCosmeticRule(pSpec, save)) {
      const kindLabel =
        pSpec.kind === 'banner'
          ? 'Profile Banner'
          : pSpec.kind === 'frame'
            ? 'Profile Frame'
            : pSpec.kind === 'title'
              ? 'Player Title'
              : pSpec.kind === 'effect'
                ? 'Banner Effect'
                : 'Banner Pattern';
      grant(pSpec.id, `${kindLabel} Unlocked: ${pSpec.label}!`);
    }
  }

  // Evaluate unlockable Battle Playmats (never auto-equips activePlaymatId)
  for (const pm of PLAYMAT_CATALOG) {
    if (existing.has(pm.id)) continue;
    if (pm.archived || !pm.available) continue;
    if (pm.isDefault || pm.starterFree || pm.unlockRuleType === 'starter') {
      existing.add(pm.id);
      continue;
    }
    let earned = false;
    if (
      pm.unlockRuleType === 'main_story' &&
      typeof pm.requiredChapter === 'number' &&
      pm.requiredChapter > 0 &&
      (save.campaignChapter ?? 1) >= pm.requiredChapter
    ) {
      earned = true;
    } else if (pm.requiredQuestId && save.completedQuests.includes(pm.requiredQuestId)) {
      earned = true;
    } else if (pm.requiredAchievementId && save.unlockedAchievements.includes(pm.requiredAchievementId)) {
      earned = true;
    } else if (pm.unlockRuleType === 'milestone') {
      const hasCriteria = Boolean(pm.requiredLevel || pm.requiredWins);
      const levelOk = !pm.requiredLevel || (save.level ?? 1) >= pm.requiredLevel;
      const winsOk = !pm.requiredWins || (save.stats?.matchesWon ?? 0) >= pm.requiredWins;
      if (hasCriteria && levelOk && winsOk) {
        earned = true;
      }
    }
    if (earned) {
      grant(pm.id, `Battle Playmat Unlocked: ${pm.name}!`);
    }
  }

  // Evaluate all 10 Collection Completion Milestones after base unlocks
  for (const col of COSMETIC_COLLECTIONS) {
    const { prerequisites, completionReward } = getCollectionItems(col.id);
    if (completionReward && prerequisites.length > 0 && prerequisites.every((p) => existing.has(p.id))) {
      grant(
        completionReward.id,
        `Collection Complete (${col.name})! Unlocked ${completionReward.label}!`
      );
    }
  }

  if (newlyUnlockedCosmetics.length === 0 && (save.unlockedCosmetics ?? []).includes('picnic_checkered_scarf')) {
    return { save, newlyUnlockedCosmetics, unlockedNotifications };
  }

  return {
    save: {
      ...save,
      unlockedCosmetics: Array.from(existing),
    },
    newlyUnlockedCosmetics,
    unlockedNotifications,
  };
}

export function purchaseCosmeticWithBits(
  save: PlayerSaveState,
  cosmeticId: string
): {
  save: PlayerSaveState;
  applied: boolean;
  alreadyOwned: boolean;
  error?: string;
  notifications: string[];
} {
  const item = getCosmeticById(cosmeticId);
  const skin = !item ? getSkinSpec(cosmeticId) : undefined;
  const profileSpec = !item && !skin ? getProfileCosmeticById(cosmeticId) : undefined;
  const spec = item ?? skin ?? profileSpec;
  if (!spec) {
    return { save, applied: false, alreadyOwned: false, error: 'Cosmetic item not found.', notifications: [] };
  }
  if (save.unlockedCosmetics.includes(cosmeticId)) {
    return { save, applied: false, alreadyOwned: true, error: 'Already unlocked in your wardrobe.', notifications: [] };
  }
  if (spec.archived || spec.available === false) {
    return {
      save,
      applied: false,
      alreadyOwned: false,
      error: 'This cosmetic is currently archived or unavailable for purchase.',
      notifications: [],
    };
  }
  const bitsCost = spec.unlockRule.bitsCost;
  if (typeof bitsCost !== 'number' || bitsCost <= 0) {
    return {
      save,
      applied: false,
      alreadyOwned: false,
      error: `Unlock via gameplay: ${spec.unlockHint}`,
      notifications: [],
    };
  }
  if (save.bits < bitsCost) {
    return {
      save,
      applied: false,
      alreadyOwned: false,
      error: `Need ${bitsCost} Bits (${bitsCost - save.bits} more Bits needed).`,
      notifications: [],
    };
  }

  let next: PlayerSaveState = {
    ...save,
    bits: save.bits - bitsCost,
    unlockedCosmetics: Array.from(new Set([...save.unlockedCosmetics, cosmeticId])),
  };
  const notifications = [`Boutique Unlocked: ${spec.label} (-${bitsCost} Bits)`];
  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;
  notifications.push(...cosRes.unlockedNotifications);

  return {
    save: next,
    applied: true,
    alreadyOwned: false,
    notifications: Array.from(new Set(notifications)),
  };
}

export function extractAvatarCosmeticSlots(avatar: PonyAvatar): SavedOutfitSlots {
  return {
    accessory: (avatar.accessory ?? 'none') as AccessoryId,
    outfit: (avatar.outfit ?? 'none') as OutfitId,
    cape: (avatar.cape ?? 'none') as CapeId,
    neckwear: (avatar.neckwear ?? 'none') as NeckwearId,
    ornament: (avatar.ornament ?? 'none') as OrnamentId,
    mane: (avatar.mane ?? 'none') as ManeCosmeticId,
    tail: (avatar.tail ?? 'none') as TailCosmeticId,
    skin: (avatar.skin ?? 'classic') as PonySkinId,
  };
}

export function saveOutfitPreset(save: PlayerSaveState, name: string, avatarOverride?: PonyAvatar): PlayerSaveState {
  const cleanName = name.trim().slice(0, 32) || `Outfit ${(save.savedOutfits?.length ?? 0) + 1}`;
  const slots = extractAvatarCosmeticSlots(avatarOverride ?? save.avatar);
  const now = Date.now();
  const entry: SavedOutfit = {
    id: `outfit-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    slots,
    createdAt: now,
    updatedAt: now,
  };
  return {
    ...save,
    savedOutfits: [entry, ...(save.savedOutfits ?? [])].slice(0, 24),
    activeSavedOutfitId: entry.id,
  };
}

export function renameOutfitPreset(save: PlayerSaveState, outfitId: string, nextName: string): PlayerSaveState {
  const clean = nextName.trim().slice(0, 32);
  if (!clean) return save;
  return {
    ...save,
    savedOutfits: (save.savedOutfits ?? []).map((o) =>
      o.id === outfitId ? { ...o, name: clean, updatedAt: Date.now() } : o
    ),
  };
}

export function deleteOutfitPreset(save: PlayerSaveState, outfitId: string): PlayerSaveState {
  return {
    ...save,
    savedOutfits: (save.savedOutfits ?? []).filter((o) => o.id !== outfitId),
    activeSavedOutfitId: save.activeSavedOutfitId === outfitId ? null : save.activeSavedOutfitId,
  };
}

export function applyOutfitPresetToAvatar(
  avatar: PonyAvatar,
  preset: SavedOutfit,
  unlockedCosmetics: string[]
): PonyAvatar {
  const allow = <T extends string>(id: T, fallback: T): T =>
    id === 'none' || id === 'classic' || unlockedCosmetics.includes(id) ? id : fallback;
  return {
    ...avatar,
    accessory: allow(preset.slots.accessory, 'none'),
    outfit: allow(preset.slots.outfit, 'none'),
    cape: allow(preset.slots.cape, 'none'),
    neckwear: allow(preset.slots.neckwear, 'none'),
    ornament: allow(preset.slots.ornament, 'none'),
    mane: allow((preset.slots.mane ?? 'none') as ManeCosmeticId, 'none'),
    tail: allow((preset.slots.tail ?? 'none') as TailCosmeticId, 'none'),
    skin: allow(preset.slots.skin, 'classic'),
  };
}

function pickOpponentDeckCards(deckId: string, collection: Record<string, number>, isFirstDefeat: boolean): string[] {
  const deck = buildLegalStarterDeck(deckId);
  const uniqueMain = Array.from(new Set(deck.mainDeckIds));
  const uniqueScenes = Array.from(new Set(deck.sceneDeckIds)).filter((id) => !cardDB.getCardById(id)?.isEveryday);

  const chosen: string[] = [];
  const tryPick = (id: string) => {
    if (!id || chosen.includes(id)) return;
    chosen.push(id);
  };

  if (isFirstDefeat && deck.mainCharacterId && (collection[deck.mainCharacterId] ?? 0) < 1) {
    tryPick(deck.mainCharacterId);
  }

  const unownedMain = uniqueMain.filter((id) => (collection[id] ?? 0) === 0);
  const under4Main = uniqueMain.filter((id) => (collection[id] ?? 0) > 0 && (collection[id] ?? 0) < 4);
  const pool = [...unownedMain, ...under4Main, ...uniqueMain];

  for (const cid of pool) {
    if (chosen.length >= (isFirstDefeat ? 2 : 1)) break;
    tryPick(cid);
  }

  const scenePool = [...uniqueScenes.filter((id) => (collection[id] ?? 0) === 0), ...uniqueScenes, ...pool];
  for (const cid of scenePool) {
    if (chosen.length >= (isFirstDefeat ? 3 : 2)) break;
    tryPick(cid);
  }

  return chosen;
}

export function claimQuestReward(
  save: PlayerSaveState,
  questId: string
): { save: PlayerSaveState; record: QuestRewardRecord | null; notifications: string[] } {
  const quest = QUESTS.find((q) => q.id === questId);
  if (!quest) return { save, record: null, notifications: [] };
  if (isQuestClaimed(questId, save)) return { save, record: null, notifications: [] };
  if (!isQuestUnlocked(quest, save)) return { save, record: null, notifications: [] };
  if (!areQuestObjectivesComplete(quest, save)) return { save, record: null, notifications: [] };

  const notifications: string[] = [];
  let next: PlayerSaveState = {
    ...save,
    completedQuests: save.completedQuests.includes(questId)
      ? [...save.completedQuests]
      : [...save.completedQuests, questId],
    claimedQuestRewards: Array.from(new Set([...(save.claimedQuestRewards ?? []), questId])),
    claimedRewardIds: Array.from(new Set([...(save.claimedRewardIds ?? []), `quest:${questId}`])),
    metNpcIds: [...(save.metNpcIds ?? [])],
    unlockedCosmetics: [...save.unlockedCosmetics],
    questRewardHistory: [...(save.questRewardHistory ?? [])],
  };

  const companionBonusMult = next.activeCompanionId === 'mayor_mare' && getQuestCategoryNormalized(quest) !== 'main' ? 1.1 : 1;
  const bitsAwarded = Math.round(quest.rewards.bits * companionBonusMult);
  next.bits += bitsAwarded;

  let packSetCode: string | undefined;
  const packCount = quest.rewards.packs ?? 0;
  if (packCount > 0) {
    packSetCode =
      quest.rewards.packSetCode ??
      (quest.chapter >= 4 ? 'BP04' : quest.chapter === 3 ? 'BP03' : quest.chapter === 2 ? 'BP02' : 'BP01');
    next.unopenedPacks = {
      ...next.unopenedPacks,
      [packSetCode]: (next.unopenedPacks[packSetCode] ?? 0) + packCount,
    };
  }

  // Scaled NPC / tier-guaranteed card reward
  const shouldSelectCard =
    Boolean(quest.rewards.cardPoolNpcId) ||
    Boolean(quest.rewards.cardIds && quest.rewards.cardIds.length > 0);
  const awardedCardIds = shouldSelectCard ? selectScaledCardRewardFromPool(quest, next.collection) : [];
  for (const cid of awardedCardIds) {
    next = addCardToCollection(next, cid, 1);
  }

  // Friendship growth with quest giver (including Lv.3 & Lv.5 one-time milestone card checks)
  const friendshipPts = quest.rewards.friendshipPoints ?? 0;
  if (friendshipPts > 0 && quest.giverNpcId) {
    const bonusMult = next.activeCompanionId === 'princess_cadance' ? 1.15 : 1;
    const delta = Math.round(friendshipPts * bonusMult);
    const prevPts = next.friendship[quest.giverNpcId] ?? 0;
    const newPts = Math.min(900, prevPts + delta);
    next.friendship = { ...next.friendship, [quest.giverNpcId]: newPts };
    if (!next.metNpcIds?.includes(quest.giverNpcId)) {
      next.metNpcIds = [...(next.metNpcIds ?? []), quest.giverNpcId];
    }
    const npc = getNpcById(quest.giverNpcId);
    const newLvl = getFriendshipLevel(newPts);
    if (npc && newLvl > getFriendshipLevel(prevPts)) {
      notifications.push(`${npc.name} reached Friendship Level ${newLvl}!`);
      const ms = grantFriendshipMilestoneRewards(next, npc, newLvl);
      next = ms.save;
      notifications.push(...ms.notifications);
    }
  }

  // Unlock introduced NPCs
  const unlockedNpcs: string[] = [];
  for (const nid of quest.unlocksNpcIds ?? []) {
    if (!next.metNpcIds?.includes(nid)) {
      next.metNpcIds = [...(next.metNpcIds ?? []), nid];
      unlockedNpcs.push(nid);
      const npc = getNpcById(nid);
      if (npc) notifications.push(`Friend Befriended: ${npc.name}!`);
    }
  }

  if (quest.rewards.unlockCosmetic && !next.unlockedCosmetics.includes(quest.rewards.unlockCosmetic)) {
    next.unlockedCosmetics = [...next.unlockedCosmetics, quest.rewards.unlockCosmetic];
    const unlockedPlaymat = findPlaymatSpec(quest.rewards.unlockCosmetic);
    if (unlockedPlaymat) {
      notifications.push(`Battle Playmat Unlocked: ${unlockedPlaymat.name}!`);
    }
  }

  if (quest.rewards.unlockLocation && !next.unlockedLocations.includes(quest.rewards.unlockLocation)) {
    next.unlockedLocations = [...next.unlockedLocations, quest.rewards.unlockLocation];
    next.discoveredRegions = Array.from(
      new Set([...(next.discoveredRegions ?? []), ...getUnlockedRegions(next.unlockedLocations)])
    );
  }

  const xpRes = grantXpAndLevelUp(next, quest.rewards.xp);
  next = xpRes.save;
  if (xpRes.leveledUp) notifications.push(`Level Up! Reached Level ${next.level}!`);

  // Award chapter completion sleeve/packs strictly once per chapter when all main quests in a chapter are completed
  for (const chap of CAMPAIGN_CHAPTERS) {
    const chapterRewardKey = `chapter_complete:${chap.number}`;
    const allMainDone = chap.questIds.every((qid) => next.completedQuests.includes(qid));
    if (!allMainDone) continue;
    if (!next.claimedRewardIds?.includes(chapterRewardKey)) {
      next.claimedRewardIds = Array.from(new Set([...(next.claimedRewardIds ?? []), chapterRewardKey]));
      next.unopenedPacks = {
        ...next.unopenedPacks,
        BP01: (next.unopenedPacks.BP01 ?? 0) + chap.completionRewardPacks,
      };
      if (!next.unlockedSleeves.includes(chap.completionRewardSleeve)) {
        next.unlockedSleeves = [...next.unlockedSleeves, chap.completionRewardSleeve];
      }
      notifications.push(
        `Chapter ${chap.number} Complete! Earned +${chap.completionRewardPacks} Packs & ${chap.completionRewardSleeve}`
      );
    }
    if (chap.number >= next.campaignChapter && chap.number < CAMPAIGN_CHAPTERS.length) {
      next.campaignChapter = chap.number + 1;
    }
  }

  // Advance daily task tracking for completing a quest
  const dailyQuestRes = recordDailyTaskProgressInSave(next, { kind: 'complete_quest', amount: 1 });
  next = dailyQuestRes.save;

  // Record history entry
  const unlockedQuests = (quest.unlocksQuestIds ?? []).filter((qid) => {
    const q = QUESTS.find((x) => x.id === qid);
    return q && isQuestUnlocked(q, next) && !next.completedQuests.includes(qid);
  });

  // Auto-advance tracked quest if current tracked quest just got claimed
  if (next.trackedQuestId === questId) {
    const nextSuggested =
      QUESTS.find((q) => unlockedQuests.includes(q.id)) ??
      QUESTS.find((q) => !next.completedQuests.includes(q.id) && isQuestUnlocked(q, next) && getQuestCategoryNormalized(q) === 'main') ??
      QUESTS.find((q) => !next.completedQuests.includes(q.id) && isQuestUnlocked(q, next)) ??
      null;
    next.trackedQuestId = nextSuggested?.id ?? null;
  }

  const record: QuestRewardRecord = {
    questId: quest.id,
    questTitle: quest.title,
    giverNpcId: quest.giverNpcId,
    rewardTier: quest.rewardTier ?? 'Standard',
    xp: quest.rewards.xp,
    bits: bitsAwarded,
    packs: packCount,
    packSetCode,
    friendshipPoints: friendshipPts,
    friendshipNpcId: quest.giverNpcId,
    awardedCardIds,
    unlockedQuestIds: unlockedQuests,
    unlockedNpcIds: unlockedNpcs,
    cosmeticId: quest.rewards.unlockCosmetic,
    claimedAt: Date.now(),
  };
  next.questRewardHistory = [record, ...(next.questRewardHistory ?? [])].slice(0, 60);

  notifications.unshift(`Quest Claimed: ${quest.title}!`);

  const achResult = evaluateAchievements(next);
  next = achResult.save;
  const sleeveRes = evaluateSleeveUnlocks(next);
  next = sleeveRes.save;
  sleeveRes.newlyUnlockedSleeves.forEach((sid) => {
    notifications.push(`Card Sleeve Unlocked: ${getSleeveSpec(sid).name}!`);
  });
  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;
  notifications.push(...cosRes.unlockedNotifications);

  // Reconcile any newly unlocked follow-up quests with already-discovered POIs/locations/friendships
  next = reconcileQuestProgressWithSave(next).save;
  return { save: next, record, notifications: Array.from(new Set(notifications)) };
}

const REPEAT_BOSS_DUEL_QUEST_IDS = new Set<string>([
  'q-ch5-celestia',
  'q-side-trixie-finale',
  'q-side-cmc-grand-clubhouse',
  'q-side-echo-convergence',
]);

/**
 * Grants strictly one-time Friendship Level 3 and Level 5 milestone cards for an NPC.
 */
export function grantFriendshipMilestoneRewards(
  save: PlayerSaveState,
  npc: NpcCharacter,
  friendshipLevel: number
): {
  save: PlayerSaveState;
  unlockedCardIds: string[];
  unlockedCardNames: string[];
  notifications: string[];
} {
  let next = save;
  const unlockedCardIds: string[] = [];
  const unlockedCardNames: string[] = [];
  const notifications: string[] = [];

  const milestones: Array<{ level: number; cardNum?: string }> = [
    { level: 3, cardNum: npc.cardRewardAtLevel3 },
    { level: 5, cardNum: npc.cardRewardAtLevel5 },
  ];

  for (const ms of milestones) {
    if (friendshipLevel < ms.level || !ms.cardNum) continue;
    const rewardKey = `friend_card:${npc.id}:${ms.level}`;
    if (next.claimedRewardIds?.includes(rewardKey)) continue;
    const fullId = normalizeFullCardId(ms.cardNum);
    next = {
      ...addCardToCollection(next, fullId, 1),
      claimedRewardIds: Array.from(new Set([...(next.claimedRewardIds ?? []), rewardKey])),
    };
    const card = cardDB.getCardById(fullId);
    unlockedCardIds.push(fullId);
    unlockedCardNames.push(card ? `${card.name} (${card.cardNumber})` : ms.cardNum);
    notifications.push(
      `Friendship Lv.${ms.level} Card Reward: ${card?.name ?? ms.cardNum}!`
    );
  }

  return { save: next, unlockedCardIds, unlockedCardNames, notifications };
}

/**
 * Safely and non-destructively reconciles unlocked incomplete quests against already-achieved
 * world state (out-of-order POI discoveries, location visits, friendship ranks, unique cards)
 * so players can never be softlocked by completing a one-time world action before unlocking a quest.
 * Never resets completed quests, rewards, or progress.
 */
export function reconcileQuestProgressWithSave(
  save: PlayerSaveState
): { save: PlayerSaveState; reconciledQuestIds: string[]; repairedTrackedQuest: boolean } {
  let changed = false;
  const nextQuestProgress: Record<string, Record<string, number>> = { ...save.questProgress };
  const reconciledQuestIds: string[] = [];

  const maxFriendshipLevel = EQUESTRIA_NPCS.reduce(
    (max, n) => Math.max(max, getFriendshipLevel(save.friendship[n.id] ?? 0)),
    1
  );
  const uniqueCardCount = Object.keys(save.collection).length;

  for (const quest of QUESTS) {
    if (save.completedQuests.includes(quest.id)) continue;
    if (!isQuestUnlocked(quest, save)) continue;

    const existingProg = nextQuestProgress[quest.id] ?? {};
    let qProg: Record<string, number> | null = null;

    for (const obj of quest.objectives) {
      const cur = existingProg[obj.id] ?? 0;
      if (cur >= obj.requiredCount) continue;

      let candidate = cur;
      if (obj.kind === 'discover_poi') {
        if (obj.targetId === 'any') {
          candidate = Math.min(obj.requiredCount, save.discoveredPois.length);
        } else if (save.discoveredPois.includes(obj.targetId)) {
          candidate = obj.requiredCount;
        }
      } else if (obj.kind === 'visit_location') {
        const targetLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === obj.targetId);
        const visitedViaCurrent = save.currentLocation === obj.targetId;
        const visitedViaPoi = Boolean(targetLoc?.pois.some((p) => save.discoveredPois.includes(p.id)));
        const visitedViaGuardian = Boolean(
          targetLoc?.duelOpponentId && save.defeatedNpcIds.includes(targetLoc.duelOpponentId)
        );
        if (visitedViaCurrent || visitedViaPoi || visitedViaGuardian) {
          candidate = obj.requiredCount;
        }
      } else if (obj.kind === 'friendship_level') {
        const achievedLvl =
          obj.targetId === 'any'
            ? maxFriendshipLevel
            : getFriendshipLevel(save.friendship[obj.targetId] ?? 0);
        if (achievedLvl >= obj.requiredCount) {
          candidate = Math.max(cur, achievedLvl);
        }
      } else if (obj.kind === 'collect_cards') {
        candidate = Math.min(obj.requiredCount, Math.max(cur, uniqueCardCount));
      } else if (
        obj.kind === 'win_duel' &&
        obj.targetId !== 'any' &&
        !REPEAT_BOSS_DUEL_QUEST_IDS.has(quest.id) &&
        quest.objectives.length > 1
      ) {
        // Only retroactively credit single-win progression objectives if the player already defeated that unique NPC
        // while this quest's location is unlocked (never auto-complete encore/showcase boss quests)
        if (save.defeatedNpcIds.includes(obj.targetId)) {
          candidate = Math.min(obj.requiredCount, Math.max(cur, 1));
        }
      }

      if (candidate > cur) {
        if (!qProg) qProg = { ...existingProg };
        qProg[obj.id] = candidate;
      }
    }

    if (qProg) {
      nextQuestProgress[quest.id] = qProg;
      reconciledQuestIds.push(quest.id);
      changed = true;
    }
  }

  // Repair stale or completed trackedQuestId cleanly
  let nextTrackedQuestId = save.trackedQuestId ?? null;
  let repairedTrackedQuest = false;
  const trackedObj = nextTrackedQuestId ? QUESTS.find((q) => q.id === nextTrackedQuestId) : undefined;
  const trackedInvalid =
    !trackedObj ||
    save.completedQuests.includes(trackedObj.id) ||
    !isQuestUnlocked(trackedObj, save);

  if (trackedInvalid) {
    const candidateSave = changed ? { ...save, questProgress: nextQuestProgress } : save;
    const nextMain =
      QUESTS.find(
        (q) =>
          !candidateSave.completedQuests.includes(q.id) &&
          isQuestUnlocked(q, candidateSave) &&
          getQuestCategoryNormalized(q) === 'main'
      ) ??
      QUESTS.find(
        (q) =>
          !candidateSave.completedQuests.includes(q.id) &&
          isQuestUnlocked(q, candidateSave) &&
          isQuestReadyToClaim(q, candidateSave)
      ) ??
      QUESTS.find((q) => !candidateSave.completedQuests.includes(q.id) && isQuestUnlocked(q, candidateSave)) ??
      null;
    const resolvedId = nextMain?.id ?? null;
    if (resolvedId !== nextTrackedQuestId) {
      nextTrackedQuestId = resolvedId;
      repairedTrackedQuest = true;
      changed = true;
    }
  }

  if (!changed) {
    return { save, reconciledQuestIds: [], repairedTrackedQuest: false };
  }

  return {
    save: {
      ...save,
      questProgress: nextQuestProgress,
      trackedQuestId: nextTrackedQuestId,
    },
    reconciledQuestIds,
    repairedTrackedQuest,
  };
}

export function advanceQuestsByEvent(
  save: PlayerSaveState,
  eventKind:
    | 'visit_location'
    | 'talk_npc'
    | 'win_duel'
    | 'open_pack'
    | 'build_deck'
    | 'collect_cards'
    | 'discover_poi'
    | 'friendship_level',
  targetId: string,
  amount = 1
): { save: PlayerSaveState; completedTitles: string[]; readyToClaimIds: string[] } {
  let next: PlayerSaveState = {
    ...save,
    questProgress: { ...save.questProgress },
    metNpcIds: [...(save.metNpcIds ?? [])],
  };
  const completedTitles: string[] = [];
  const readyToClaimIds: string[] = [];

  if (eventKind === 'talk_npc' && targetId !== 'any' && !next.metNpcIds?.includes(targetId)) {
    next.metNpcIds = [...(next.metNpcIds ?? []), targetId];
  }

  for (const quest of QUESTS) {
    if (next.completedQuests.includes(quest.id)) continue;
    if (!isQuestUnlocked(quest, next)) continue;

    const qProg = { ...(next.questProgress[quest.id] ?? {}) };
    let changed = false;

    for (const obj of quest.objectives) {
      if (obj.kind !== eventKind) continue;
      if (obj.targetId !== 'any' && obj.targetId !== targetId) continue;

      const cur = qProg[obj.id] ?? 0;
      const updated =
        eventKind === 'friendship_level' || eventKind === 'collect_cards'
          ? Math.max(cur, amount)
          : Math.min(obj.requiredCount, cur + amount);
      if (updated !== cur) {
        qProg[obj.id] = updated;
        changed = true;
      }
    }

    if (changed) {
      next.questProgress[quest.id] = qProg;
      const allDone = quest.objectives.every((o) => (qProg[o.id] ?? 0) >= o.requiredCount);
      if (allDone) {
        if (quest.autoClaimOnComplete) {
          const claimed = claimQuestReward(next, quest.id);
          next = claimed.save;
          completedTitles.push(quest.title);
        } else {
          readyToClaimIds.push(quest.id);
        }
      }
    }
  }

  // Update Rolling 24-Hour Daily Tasks cleanly without resetting timers
  const dailyKindMap = {
    win_duel: 'win_match',
    open_pack: 'open_pack',
    talk_npc: 'talk_npc',
    visit_location: 'visit_location',
    discover_poi: 'discover_poi',
    build_deck: 'build_deck',
  } as const;
  const mappedDailyKind =
    eventKind in dailyKindMap ? dailyKindMap[eventKind as keyof typeof dailyKindMap] : null;
  if (mappedDailyKind) {
    const dailyUpdate = recordDailyTaskProgressInSave(next, {
      kind: mappedDailyKind,
      amount,
      locationId: eventKind === 'visit_location' ? (targetId as LocationId) : undefined,
      npcId: eventKind === 'talk_npc' ? targetId : undefined,
    });
    next = dailyUpdate.save;
  }

  const achResult = evaluateAchievements(next);
  const sleeveRes = evaluateSleeveUnlocks(achResult.save);
  const cosRes = evaluateCosmeticUnlocks(sleeveRes.save);
  return { save: cosRes.save, completedTitles, readyToClaimIds };
}

export function applyMatchOutcomeToSave(
  save: PlayerSaveState,
  result: MatchResult,
  npcId?: string
): { save: PlayerSaveState; notifications: string[]; rewards: MatchRewardsSummary } {
  if (
    result.matchId &&
    (save.processedMatchIds?.includes(result.matchId) ||
      save.matchHistory.some((m) => m.matchId === result.matchId))
  ) {
    return {
      save,
      notifications: [],
      rewards: {
        won: result.won,
        bitsGain: 0,
        xpGain: 0,
        leveledUp: false,
        unlockedFriendName: null,
        unlockedCardIds: [],
        unlockedCardNames: [],
        unlockedCosmetics: [],
        unlockedLocations: [],
        advancedChapterTo: null,
        explorerCompletedNow: false,
      },
    };
  }

  const notifications: string[] = [];
  let next: PlayerSaveState = {
    ...save,
    defeatedNpcIds: Array.isArray(save.defeatedNpcIds) ? [...save.defeatedNpcIds] : [],
    metNpcIds: Array.isArray(save.metNpcIds) ? [...save.metNpcIds] : [],
    unlockedCosmetics: [...save.unlockedCosmetics],
    unlockedLocations: [...save.unlockedLocations],
    processedMatchIds: result.matchId
      ? Array.from(new Set([...(save.processedMatchIds ?? []), result.matchId])).slice(-250)
      : [...(save.processedMatchIds ?? [])],
    matchHistory: [result, ...save.matchHistory].slice(0, 40),
    stats: {
      ...save.stats,
      matchesPlayed: save.stats.matchesPlayed + 1,
      matchesWon: save.stats.matchesWon + (result.won ? 1 : 0),
    },
  };

  let xpGain = result.won ? 75 : 25;
  let bitsGain = result.won ? 90 : 25;
  if (next.activeCompanionId === 'twilight_sparkle' && result.won) {
    xpGain = Math.round(xpGain * 1.15);
    bitsGain += 10;
  } else if (next.activeCompanionId === 'rainbow_dash' && result.won && result.turns <= 8) {
    bitsGain += 15;
  } else if (next.activeCompanionId === 'spike') {
    xpGain = Math.round(xpGain * 1.1);
  } else if (next.activeCompanionId === 'spitfire' && result.won && (result.challengeDifficulty === 'Hard' || result.challengeDifficulty === 'Expert')) {
    xpGain = Math.round(xpGain * 1.15);
  }

  next.bits += bitsGain;
  const lvlRes = grantXpAndLevelUp(next, xpGain);
  next = lvlRes.save;
  if (lvlRes.leveledUp) notifications.push(`Level Up! Reached Level ${next.level}!`);

  let unlockedFriendName: string | null = null;
  const unlockedCardIds: string[] = [];
  const unlockedCardNames: string[] = [];
  const unlockedCosmetics: string[] = [];
  const unlockedLocations: LocationId[] = [];
  let advancedChapterTo: number | null = null;
  let explorerCompletedNow = false;

  const grantLocation = (locId: LocationId) => {
    if (!next.unlockedLocations.includes(locId)) {
      next.unlockedLocations = [...next.unlockedLocations, locId];
      next.discoveredRegions = Array.from(
        new Set([...(next.discoveredRegions ?? []), ...getUnlockedRegions(next.unlockedLocations)])
      );
      unlockedLocations.push(locId);
    }
  };

  const sleevesBeforeMatch = new Set(save.unlockedSleeves ?? [STARTER_SLEEVE_ID]);
  const newlyUnlockedCharacterSleevesMap = new Map<string, CharacterSleeveUnlockReward>();

  const grantCosmetic = (cosId: string) => {
    if (!next.unlockedCosmetics.includes(cosId)) {
      next.unlockedCosmetics = [...next.unlockedCosmetics, cosId];
      unlockedCosmetics.push(cosId);
    }
  };

  if (result.won) {
    notifications.push(`Victory! Earned ${bitsGain} Bits & ${xpGain} XP.`);

    const resolvedNpcId =
      npcId ||
      (result.mode !== 'online_pvp' && result.opponentName
        ? EQUESTRIA_NPCS.find(
            (n) => n.name.toLowerCase() === result.opponentName.trim().toLowerCase()
          )?.id
        : undefined);

    if (resolvedNpcId) {
      const npc = getNpcById(resolvedNpcId);
      const isFirstDefeat = !next.defeatedNpcIds.includes(resolvedNpcId);
      if (isFirstDefeat) {
        next.defeatedNpcIds = [...next.defeatedNpcIds, resolvedNpcId];
        if (!next.metNpcIds?.includes(resolvedNpcId)) {
          next.metNpcIds = [...(next.metNpcIds ?? []), resolvedNpcId];
        }
        if (npc) {
          unlockedFriendName = npc.name;
          notifications.push(`Friend Unlocked: ${npc.name} can now be befriended in Friends!`);
        }
      }

      // Evaluate Character Victory Sleeve immediately with exact character_victory source & matchId
      // before advanceQuestsByEvent() invokes evaluateSleeveUnlocks internally.
      const immediateSleeveRes = evaluateSleeveUnlocks(next, {
        source: 'character_victory',
        matchId: result.matchId,
      });
      next = immediateSleeveRes.save;
      for (const cs of immediateSleeveRes.newlyUnlockedCharacterSleeves) {
        if (!sleevesBeforeMatch.has(cs.sleeveId)) {
          newlyUnlockedCharacterSleevesMap.set(cs.sleeveId, cs);
        }
      }

      if (npc) {
        // Award cards directly from opponent's deck
        const pickedCards = pickOpponentDeckCards(npc.deckId, next.collection, isFirstDefeat);
        for (const cid of pickedCards) {
          next = addCardToCollection(next, cid, 1);
          unlockedCardIds.push(cid);
          const cardObj = cardDB.getCardById(cid);
          unlockedCardNames.push(cardObj ? `${cardObj.name} (${cardObj.cardNumber})` : cid);
        }
        if (unlockedCardNames.length > 0) {
          notifications.push(`Deck Loot from ${npc.name}: ${unlockedCardNames.join(', ')}`);
        }

        // Character Cosmetic & Area Rare Skin Unlocks
        const cosRewards = NPC_COSMETIC_REWARDS[resolvedNpcId] ?? [];
        for (const cosId of cosRewards) {
          if (!next.unlockedCosmetics.includes(cosId)) {
            grantCosmetic(cosId);
            const skinSpec = getSkinSpec(cosId);
            if (skinSpec) {
              notifications.push(`${skinSpec.rarity} Skin Unlocked: ${skinSpec.label}!`);
            } else {
              const spec = getCosmeticById(cosId) ?? getCosmeticSpec('accessory', cosId) ?? getCosmeticSpec('outfit', cosId);
              notifications.push(`Cosmetic Unlocked: ${spec?.label ?? cosId}!`);
            }
          }
        }
      }

      // Friendship XP & Level rewards (strictly one-time Lv.3 and Lv.5 milestone cards)
      const prevPts = next.friendship[resolvedNpcId] ?? 0;
      const baseFriendDelta = isFirstDefeat ? 60 : 35;
      const friendDelta = next.activeCompanionId === 'princess_cadance' ? Math.round(baseFriendDelta * 1.15) : baseFriendDelta;
      const newPts = Math.min(900, prevPts + friendDelta);
      next.friendship = { ...next.friendship, [resolvedNpcId]: newPts };
      const newLvl = getFriendshipLevel(newPts);
      if (npc && newLvl > getFriendshipLevel(prevPts)) {
        notifications.push(`${npc.name} reached Friendship Level ${newLvl}!`);
        const ms = grantFriendshipMilestoneRewards(next, npc, newLvl);
        next = ms.save;
        unlockedCardIds.push(...ms.unlockedCardIds);
        unlockedCardNames.push(...ms.unlockedCardNames);
        notifications.push(...ms.notifications);
      }

      // Structured 1-area-at-a-time Explore Story Unlocks (strictly gated by prior location)
      const prevChapter = next.campaignChapter;
      if (resolvedNpcId === 'spike' && next.unlockedLocations.includes('ponyville')) {
        grantLocation('twilights_castle');
      } else if (resolvedNpcId === 'twilight_sparkle' && next.unlockedLocations.includes('twilights_castle')) {
        grantLocation('sugarcube_corner');
      } else if (resolvedNpcId === 'pinkie_pie' && next.unlockedLocations.includes('sugarcube_corner')) {
        grantLocation('sweet_apple_acres');
      } else if (resolvedNpcId === 'applejack' && next.unlockedLocations.includes('sweet_apple_acres')) {
        grantLocation('carousel_boutique');
      } else if (resolvedNpcId === 'rarity' && next.unlockedLocations.includes('carousel_boutique')) {
        grantLocation('fluttershys_cottage');
      } else if (resolvedNpcId === 'fluttershy' && next.unlockedLocations.includes('fluttershys_cottage')) {
        grantLocation('cloudsdale');
        if (next.campaignChapter < 2) next.campaignChapter = 2;
      } else if (resolvedNpcId === 'rainbow_dash' && next.unlockedLocations.includes('cloudsdale')) {
        grantLocation('canterlot');
        if (next.campaignChapter < 2) next.campaignChapter = 2;
      } else if (resolvedNpcId === 'princess_celestia' && next.unlockedLocations.includes('canterlot')) {
        if (prevChapter < 5) {
          grantLocation('everfree_forest');
          if (next.campaignChapter < 3) next.campaignChapter = 3;
        }
      } else if (resolvedNpcId === 'zecora' && next.unlockedLocations.includes('everfree_forest')) {
        grantLocation('rainbow_falls');
        if (next.campaignChapter < 3) next.campaignChapter = 3;
      } else if (resolvedNpcId === 'discord' && next.unlockedLocations.includes('rainbow_falls')) {
        grantLocation('crystal_empire');
        if (next.campaignChapter < 4) next.campaignChapter = 4;
      } else if (resolvedNpcId === 'princess_luna' && next.unlockedLocations.includes('crystal_empire')) {
        if (next.campaignChapter < 5) next.campaignChapter = 5;
      }

      if (next.campaignChapter > prevChapter) {
        advancedChapterTo = next.campaignChapter;
        const chSpec = CAMPAIGN_CHAPTERS.find((c) => c.number === next.campaignChapter);
        notifications.push(`Story Advanced! ${chSpec?.title ?? `Chapter ${next.campaignChapter}`}`);
      }
      for (const lid of unlockedLocations) {
        const locObj = EQUESTRIA_LOCATIONS.find((l) => l.id === lid);
        if (locObj) notifications.push(`New Region Unlocked: ${locObj.name}!`);
      }

      // Explorer Mode Finale / Completion Check:
      // Trigger strictly on the Chapter 5 Grand Harmony Summit victory (so defeating optional
      // Starlight Glimmer early in Ch.1 never prematurely skips Chapter 5!).
      const beatGrandFinale = resolvedNpcId === 'princess_celestia' && prevChapter >= 5;
      if (!next.explorerCompleted && beatGrandFinale) {
        next.explorerCompleted = true;
        explorerCompletedNow = true;
        grantCosmetic('crown_tiara');
        grantCosmetic('champion_cape');
        grantCosmetic('solar_sovereign');
        if (!next.unlockedSleeves.includes('Royal Alicorn Gold Sleeve')) {
          next.unlockedSleeves = [...next.unlockedSleeves, 'Royal Alicorn Gold Sleeve'];
        }
        next.bits += 300;
        next.unopenedPacks = {
          ...next.unopenedPacks,
          BP04: (next.unopenedPacks.BP04 ?? 0) + 2,
        };
        notifications.push(
          'Explorer Mode Completed! Unlocked Royal Alicorn Tiara, Grand Explorer Champion Cape & Legendary Solar Sovereign Skin!'
        );
      }

      if (npc) {
        // Credit visit_location for NPC home AND any guardian arena where this NPC duels (e.g. Rainbow Falls for Discord, Crystal Empire for Luna)
        const visitLocs = new Set<LocationId>([npc.homeLocation]);
        for (const loc of EQUESTRIA_LOCATIONS) {
          if (loc.duelOpponentId === npc.id && next.unlockedLocations.includes(loc.id)) {
            visitLocs.add(loc.id);
          }
        }
        for (const vLoc of visitLocs) {
          const qLoc = advanceQuestsByEvent(next, 'visit_location', vLoc, 1);
          next = qLoc.save;
          qLoc.completedTitles.forEach((t) => notifications.push(`Quest Completed: ${t}`));
          qLoc.readyToClaimIds.forEach((qid) => {
            const q = QUESTS.find((x) => x.id === qid);
            if (q) notifications.push(`Quest Ready to Claim: ${q.title}`);
          });
        }
      }

      const qFriend = advanceQuestsByEvent(next, 'friendship_level', resolvedNpcId, newLvl);
      next = qFriend.save;
      qFriend.completedTitles.forEach((t) => notifications.push(`Quest Completed: ${t}`));
      qFriend.readyToClaimIds.forEach((qid) => {
        const q = QUESTS.find((x) => x.id === qid);
        if (q) notifications.push(`Quest Ready to Claim: ${q.title}`);
      });
    }

    // Hard & Expert Challenge Legendary Skin Rewards
    const isHardChallenge =
      result.challengeDifficulty === 'Hard' ||
      result.challengeDifficulty === 'Expert' ||
      result.difficulty === 'Advanced' ||
      result.difficulty === 'Expert';
    const isExpertChallenge = result.challengeDifficulty === 'Expert' || result.difficulty === 'Expert';

    if (isHardChallenge) {
      const hardWins = (next.stats.hardChallengeWins ?? 0) + 1;
      next.stats = { ...next.stats, hardChallengeWins: hardWins };
      if (!next.unlockedCosmetics.includes('eclipse_astral')) {
        grantCosmetic('eclipse_astral');
        const spec = getSkinSpec('eclipse_astral');
        notifications.push(`Legendary Skin Unlocked: ${spec?.label ?? 'Astral Eclipse Regalia'}!`);
      }
      if ((isExpertChallenge || hardWins >= 3) && !next.unlockedCosmetics.includes('harmony_ascendant')) {
        grantCosmetic('harmony_ascendant');
        const spec = getSkinSpec('harmony_ascendant');
        notifications.push(`Legendary Skin Unlocked: ${spec?.label ?? 'Harmony Ascendant Prism'}!`);
      }
    }

    const qRes = advanceQuestsByEvent(next, 'win_duel', resolvedNpcId ?? 'any', 1);
    next = qRes.save;
    qRes.completedTitles.forEach((t) => notifications.push(`Quest Completed: ${t}`));
    qRes.readyToClaimIds.forEach((qid) => {
      const q = QUESTS.find((x) => x.id === qid);
      if (q) notifications.push(`Quest Ready to Claim: ${q.title}`);
    });
    if (resolvedNpcId) {
      next = recordDailyTaskProgressInSave(next, { kind: 'friendship_gain', amount: 1, npcId: resolvedNpcId }).save;
    }
  } else {
    notifications.push(`Match complete (+${bitsGain} Bits, +${xpGain} XP).`);
  }

  // Every completed match counts toward "Play Matches" daily tasks
  next = recordDailyTaskProgressInSave(next, { kind: 'play_match', amount: 1 }).save;

  const achRes = evaluateAchievements(next);
  next = achRes.save;
  achRes.newlyUnlocked.forEach((a) => notifications.push(`Achievement Unlocked: ${a}!`));
  achRes.unlockedCosmetics.forEach((cid) => {
    if (!unlockedCosmetics.includes(cid)) unlockedCosmetics.push(cid);
  });

  const sleeveRes = evaluateSleeveUnlocks(next, {
    source: result.won ? 'character_victory' : 'progression',
    matchId: result.matchId,
  });
  next = sleeveRes.save;
  for (const cs of sleeveRes.newlyUnlockedCharacterSleeves) {
    if (!sleevesBeforeMatch.has(cs.sleeveId)) {
      newlyUnlockedCharacterSleevesMap.set(cs.sleeveId, cs);
    }
  }
  const allNewlyUnlockedSleeves = (next.unlockedSleeves ?? []).filter(
    (sid) => !sleevesBeforeMatch.has(sid)
  );
  allNewlyUnlockedSleeves.forEach((sid) => {
    notifications.push(`Card Sleeve Unlocked: ${getSleeveSpec(sid).name}!`);
  });
  const allNewlyUnlockedCharacterSleeves = Array.from(newlyUnlockedCharacterSleevesMap.values());

  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;
  for (const cid of cosRes.newlyUnlockedCosmetics) {
    if (!unlockedCosmetics.includes(cid)) unlockedCosmetics.push(cid);
  }
  notifications.push(...cosRes.unlockedNotifications);

  // Sync newly unlocked quests with existing world state (out-of-order POIs/friendships/locations)
  next = reconcileQuestProgressWithSave(next).save;
  const mysterySync = syncMysteryDiscoveriesInSave(next);
  next = mysterySync.save;
  if (mysterySync.newlyDiscoveredPathIds.length > 0) {
    notifications.push('Hidden Secret Path revealed on the World Map!');
  }

  return {
    save: next,
    notifications: Array.from(new Set(notifications)),
    rewards: {
      won: result.won,
      bitsGain,
      xpGain,
      leveledUp: lvlRes.leveledUp,
      unlockedFriendName,
      unlockedCardIds,
      unlockedCardNames,
      unlockedCosmetics,
      unlockedLocations,
      advancedChapterTo,
      explorerCompletedNow,
      newlyUnlockedSleeves: allNewlyUnlockedSleeves,
      newlyUnlockedCharacterSleeves: allNewlyUnlockedCharacterSleeves,
    },
  };
}

export function visitWorldLocation(
  save: PlayerSaveState,
  locationId: LocationId
): { save: PlayerSaveState; notifications: string[]; readyToClaimIds: string[] } {
  if (!save.unlockedLocations.includes(locationId)) {
    return { save, notifications: [], readyToClaimIds: [] };
  }
  let next = { ...save, currentLocation: locationId };
  const qRes = advanceQuestsByEvent(next, 'visit_location', locationId, 1);
  next = qRes.save;
  const notes = [
    ...qRes.completedTitles.map((t) => `Quest Completed: ${t}`),
    ...qRes.readyToClaimIds
      .map((qid) => {
        const q = QUESTS.find((x) => x.id === qid);
        return q ? `Quest Ready to Claim: ${q.title}` : '';
      })
      .filter(Boolean),
  ];
  return {
    save: next,
    notifications: notes,
    readyToClaimIds: qRes.readyToClaimIds,
  };
}

export function getDialogueChoiceRewardId(npcId: string, fromNodeId: string, nextNodeId: string): string {
  return `dialogue:${npcId}:${fromNodeId}:${nextNodeId}`;
}

export function hasClaimedDialogueChoice(
  save: PlayerSaveState,
  npcId: string,
  fromNodeId: string,
  nextNodeId: string
): boolean {
  const rewardId = getDialogueChoiceRewardId(npcId, fromNodeId, nextNodeId);
  return Boolean(
    save.claimedDialogueChoices?.includes(rewardId) || save.claimedRewardIds?.includes(rewardId)
  );
}

export function applyDialogueChoiceToSave(
  save: PlayerSaveState,
  params: {
    npcId: string;
    fromNodeId?: string;
    choice: DialogueChoice;
    rewardBits?: number;
  }
): {
  save: PlayerSaveState;
  applied: boolean;
  alreadyClaimed: boolean;
  awardedFriendship: number;
  awardedBits: number;
  completedTitles: string[];
  readyToClaimIds: string[];
  notifications: string[];
} {
  const { npcId, fromNodeId = 'root', choice } = params;
  const npc = getNpcById(npcId);
  if (!npc || !isNpcApproachableOnMap(npc, save)) {
    return {
      save,
      applied: false,
      alreadyClaimed: false,
      awardedFriendship: 0,
      awardedBits: 0,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  const canonicalNode = npc.dialogueTree[fromNodeId];
  const canonicalChoice =
    canonicalNode?.choices?.find((c) => c.nextNodeId === choice.nextNodeId) ?? choice;
  const targetNode = npc.dialogueTree[canonicalChoice.nextNodeId];
  if (!targetNode && !canonicalNode) {
    return {
      save,
      applied: false,
      alreadyClaimed: false,
      awardedFriendship: 0,
      awardedBits: 0,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  const rewardId = getDialogueChoiceRewardId(npcId, fromNodeId, canonicalChoice.nextNodeId);
  if (hasClaimedDialogueChoice(save, npcId, fromNodeId, canonicalChoice.nextNodeId)) {
    // Even if this one-time topic was already claimed earlier, still allow pending talk_npc
    // quest objectives for this NPC to advance WITHOUT granting duplicate one-time Bits/Friendship!
    const hasPendingTalkQuest = QUESTS.some(
      (q) =>
        !save.completedQuests.includes(q.id) &&
        isQuestUnlocked(q, save) &&
        q.objectives.some(
          (o) =>
            o.kind === 'talk_npc' &&
            (o.targetId === npcId || o.targetId === 'any') &&
            (save.questProgress[q.id]?.[o.id] ?? 0) < o.requiredCount
        )
    );
    if (hasPendingTalkQuest) {
      const qTalkOnly = advanceQuestsByEvent(save, 'talk_npc', npcId, 1);
      return {
        save: reconcileQuestProgressWithSave(qTalkOnly.save).save,
        applied: true,
        alreadyClaimed: true,
        awardedFriendship: 0,
        awardedBits: 0,
        completedTitles: qTalkOnly.completedTitles,
        readyToClaimIds: qTalkOnly.readyToClaimIds,
        notifications: [],
      };
    }
    return {
      save,
      applied: false,
      alreadyClaimed: true,
      awardedFriendship: 0,
      awardedBits: 0,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  const prevPts = save.friendship[npcId] ?? 0;
  const baseDelta = canonicalChoice.friendshipDelta ?? 15;
  const bonusDelta = save.activeCompanionId === 'princess_cadance' ? Math.round(baseDelta * 1.15) : baseDelta;
  const newPts = Math.min(900, prevPts + bonusDelta);
  const canonicalRewardBits = targetNode ? (targetNode.rewardBits ?? 0) : (params.rewardBits ?? 0);
  const nextMet = save.metNpcIds?.includes(npcId) ? [...(save.metNpcIds ?? [])] : [...(save.metNpcIds ?? []), npcId];

  let next: PlayerSaveState = {
    ...save,
    metNpcIds: nextMet,
    friendship: { ...save.friendship, [npcId]: newPts },
    bits: save.bits + canonicalRewardBits,
    claimedDialogueChoices: Array.from(new Set([...(save.claimedDialogueChoices ?? []), rewardId])),
    claimedRewardIds: Array.from(new Set([...(save.claimedRewardIds ?? []), rewardId])),
    acceptedQuests: canonicalChoice.unlockQuestId
      ? Array.from(new Set([...(save.acceptedQuests ?? []), canonicalChoice.unlockQuestId]))
      : save.acceptedQuests,
  };

  const notifications: string[] = [];
  const prevLvl = getFriendshipLevel(prevPts);
  const newLvl = getFriendshipLevel(newPts);
  if (newLvl > prevLvl) {
    notifications.push(`${npc.name} reached Friendship Level ${newLvl}!`);
    const ms = grantFriendshipMilestoneRewards(next, npc, newLvl);
    next = ms.save;
    notifications.push(...ms.notifications);
  }

  const qTalk = advanceQuestsByEvent(next, 'talk_npc', npcId, 1);
  next = qTalk.save;
  const qFr = advanceQuestsByEvent(next, 'friendship_level', npcId, newLvl);
  next = qFr.save;
  if (bonusDelta > 0) {
    next = recordDailyTaskProgressInSave(next, { kind: 'friendship_gain', amount: 1, npcId }).save;
  }

  next = reconcileQuestProgressWithSave(next).save;
  const completedTitles = Array.from(new Set([...qTalk.completedTitles, ...qFr.completedTitles]));
  const readyToClaimIds = Array.from(new Set([...qTalk.readyToClaimIds, ...qFr.readyToClaimIds]));

  return {
    save: next,
    applied: true,
    alreadyClaimed: false,
    awardedFriendship: bonusDelta,
    awardedBits: canonicalRewardBits,
    completedTitles,
    readyToClaimIds,
    notifications,
  };
}

export function discoverPoiInSave(
  save: PlayerSaveState,
  poiOrId: PointOfInterest | string
): {
  save: PlayerSaveState;
  applied: boolean;
  alreadyClaimed: boolean;
  poi: PointOfInterest | null;
  completedTitles: string[];
  readyToClaimIds: string[];
  notifications: string[];
} {
  const poiId = typeof poiOrId === 'string' ? poiOrId : poiOrId.id;
  const loc = EQUESTRIA_LOCATIONS.find((l) => l.pois.some((p) => p.id === poiId));
  const canonicalPoi = loc?.pois.find((p) => p.id === poiId) ?? null;

  if (!loc || !canonicalPoi || !save.unlockedLocations.includes(loc.id)) {
    return {
      save,
      applied: false,
      alreadyClaimed: false,
      poi: canonicalPoi,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  const rewardId = `poi:${canonicalPoi.id}`;
  if (save.discoveredPois.includes(canonicalPoi.id) || save.claimedRewardIds?.includes(rewardId)) {
    return {
      save,
      applied: false,
      alreadyClaimed: true,
      poi: canonicalPoi,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  let next: PlayerSaveState = {
    ...save,
    discoveredPois: [...save.discoveredPois, canonicalPoi.id],
    unlockedLoreIds: canonicalPoi.loreEntry
      ? Array.from(new Set([...(save.unlockedLoreIds ?? []), canonicalPoi.id]))
      : save.unlockedLoreIds ?? [],
    claimedRewardIds: Array.from(new Set([...(save.claimedRewardIds ?? []), rewardId])),
    bits: save.bits + (canonicalPoi.rewardBits ?? 0),
  };

  if (canonicalPoi.rewardCardId) {
    const fullId = normalizeFullCardId(canonicalPoi.rewardCardId);
    next = addCardToCollection(next, fullId, 1);
  }
  const notifications = [`Discovered ${canonicalPoi.name}!`];
  if (canonicalPoi.rewardXp) {
    const xpRes = grantXpAndLevelUp(next, canonicalPoi.rewardXp);
    next = xpRes.save;
    if (xpRes.leveledUp) notifications.push(`Level Up! Reached Level ${next.level}!`);
  }

  const qPoi = advanceQuestsByEvent(next, 'discover_poi', canonicalPoi.id, 1);
  next = qPoi.save;
  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;
  notifications.push(...cosRes.unlockedNotifications);
  next = reconcileQuestProgressWithSave(next).save;
  const mysterySync = syncMysteryDiscoveriesInSave(next);
  next = mysterySync.save;
  if (mysterySync.newlyDiscoveredClueIds.length > 0) {
    notifications.push('Mystery Clue recorded in your Explorer’s Journal!');
  }
  if (mysterySync.newlyDiscoveredPathIds.length > 0) {
    notifications.push('Hidden Secret Path revealed on the World Map!');
  }

  return {
    save: next,
    applied: true,
    alreadyClaimed: false,
    poi: canonicalPoi,
    completedTitles: qPoi.completedTitles,
    readyToClaimIds: qPoi.readyToClaimIds,
    notifications: Array.from(new Set(notifications)),
  };
}

export function claimMapEasterEggInSave(
  save: PlayerSaveState,
  easterEggId: string
): {
  save: PlayerSaveState;
  applied: boolean;
  alreadyClaimed: boolean;
  egg: MapEasterEgg | null;
  awardedCardId: string | null;
  isNewCard: boolean;
  notifications: string[];
} {
  const egg = getMapEasterEggById(easterEggId) ?? null;
  if (!egg) {
    return {
      save,
      applied: false,
      alreadyClaimed: false,
      egg: null,
      awardedCardId: null,
      isNewCard: false,
      notifications: [],
    };
  }

  const rewardId = `easter_egg:${egg.id}`;
  const alreadyFound =
    (save.discoveredEasterEggs ?? []).includes(egg.id) ||
    (save.claimedRewardIds ?? []).includes(rewardId);

  if (alreadyFound) {
    return {
      save,
      applied: false,
      alreadyClaimed: true,
      egg,
      awardedCardId: egg.rewardCardId,
      isNewCard: false,
      notifications: [],
    };
  }

  const isNewCard = (save.collection[egg.rewardCardId] ?? 0) <= 0;

  let next: PlayerSaveState = {
    ...save,
    discoveredEasterEggs: Array.from(new Set([...(save.discoveredEasterEggs ?? []), egg.id])),
    claimedRewardIds: Array.from(new Set([...(save.claimedRewardIds ?? []), rewardId])),
    bits: save.bits + egg.rewardBits,
  };

  next = addCardToCollection(next, egg.rewardCardId, 1);

  const rewardCard = cardDB.getCardById(egg.rewardCardId);
  const notifications: string[] = [
    rewardCard
      ? `Secret Discovered: ${egg.title} — Added ${rewardCard.name} (${rewardCard.rarity}) to your Binder!`
      : `Secret Discovered: ${egg.title}!`,
  ];

  if (egg.rewardXp > 0) {
    const xpRes = grantXpAndLevelUp(next, egg.rewardXp);
    next = xpRes.save;
    if (xpRes.leveledUp) {
      notifications.push(`Level Up! Reached Level ${next.level}!`);
    }
  }

  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;
  notifications.push(...cosRes.unlockedNotifications);
  const mysterySync = syncMysteryDiscoveriesInSave(next);
  next = mysterySync.save;
  if (mysterySync.newlyDiscoveredPathIds.length > 0) {
    notifications.push('Hidden Secret Path revealed on the World Map!');
  }

  return {
    save: next,
    applied: true,
    alreadyClaimed: false,
    egg,
    awardedCardId: egg.rewardCardId,
    isNewCard,
    notifications: Array.from(new Set(notifications)),
  };
}

export function claimDailyMissionInSave(
  save: PlayerSaveState,
  missionId: string,
  nowMs: number = getAuthoritativeNowMs()
): { save: PlayerSaveState; applied: boolean; alreadyClaimed: boolean; notifications: string[] } {
  const synced = syncDailyTaskCycle(save, nowMs).save;
  const cycle = synced.dailyTaskState;
  if (!cycle) {
    return { save: synced, applied: false, alreadyClaimed: false, notifications: [] };
  }

  const task = cycle.activeTasks.find((t) => t.id === missionId);
  if (!task) {
    return { save: synced, applied: false, alreadyClaimed: false, notifications: [] };
  }

  const rewardId = getDailyRewardId(synced, missionId);
  const legacyRewardId = `daily:${synced.dailyMissionsDate}:${missionId}`;
  if (
    task.claimed ||
    synced.dailyMissionsClaimed.includes(missionId) ||
    synced.claimedRewardIds?.includes(rewardId) ||
    synced.claimedRewardIds?.includes(legacyRewardId)
  ) {
    return { save: synced, applied: false, alreadyClaimed: true, notifications: [] };
  }

  const effectiveProgress = Math.max(task.progress, synced.dailyMissionProgress?.[missionId] ?? 0);
  if (effectiveProgress < task.target) {
    return { save: synced, applied: false, alreadyClaimed: false, notifications: [] };
  }

  const updatedTasks = cycle.activeTasks.map((t) =>
    t.id === missionId ? { ...t, progress: t.target, claimed: true, claimedAt: nowMs } : t
  );
  const nextCycle = {
    ...cycle,
    activeTasks: updatedTasks,
    totalDailyCompleted: (cycle.totalDailyCompleted ?? 0) + 1,
    lastKnownAuthorityAt: Math.max(cycle.lastKnownAuthorityAt ?? 0, nowMs),
  };

  let next: PlayerSaveState = {
    ...synced,
    bits: synced.bits + task.rewardBits,
    dailyMissionsClaimed: Array.from(new Set([...synced.dailyMissionsClaimed, missionId])),
    claimedRewardIds: Array.from(new Set([...(synced.claimedRewardIds ?? []), rewardId])),
    dailyTaskState: nextCycle,
  };
  const xpRes = grantXpAndLevelUp(next, task.rewardXp);
  next = xpRes.save;
  const achRes = evaluateAchievements(next);
  next = achRes.save;
  const sleeveRes = evaluateSleeveUnlocks(next);
  next = sleeveRes.save;
  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;

  const notifications = [`Daily Task Claimed: ${task.title} (+${task.rewardBits} Bits, +${task.rewardXp} XP)!`];
  if (xpRes.leveledUp) notifications.push(`Level Up! Reached Level ${next.level}!`);
  achRes.newlyUnlocked.forEach((a) => notifications.push(`Achievement Unlocked: ${a}!`));
  notifications.push(...cosRes.unlockedNotifications);
  return { save: next, applied: true, alreadyClaimed: false, notifications: Array.from(new Set(notifications)) };
}

const TOURNAMENT_OPPONENTS = ['Spike', 'Rainbow Dash', 'Princess Celestia'] as const;

export function claimTournamentPrizeInSave(
  save: PlayerSaveState,
  matchIds?: string[]
): { save: PlayerSaveState; applied: boolean; alreadyClaimed: boolean; notifications: string[] } {
  const lastClaimAt = save.lastTournamentClaimAt ?? 0;
  const unclaimedWins = save.matchHistory.filter(
    (mh) => mh.mode === 'tournament' && mh.won && mh.timestamp > lastClaimAt
  );

  const selectedWins = TOURNAMENT_OPPONENTS.map((oppName) => {
    if (matchIds && matchIds.length > 0) {
      const explicit = unclaimedWins.find((m) => m.opponentName === oppName && matchIds.includes(m.matchId));
      if (explicit) return explicit;
    }
    return unclaimedWins.find((m) => m.opponentName === oppName);
  }).filter((m): m is NonNullable<typeof m> => Boolean(m));

  if (selectedWins.length < TOURNAMENT_OPPONENTS.length) {
    return { save, applied: false, alreadyClaimed: false, notifications: [] };
  }

  const sortedIds = selectedWins.map((m) => m.matchId).sort();
  const rewardId = `tournament:${sortedIds.join('+')}`;
  const existingRewards = save.claimedRewardIds ?? [];
  const alreadyClaimed =
    existingRewards.includes(rewardId) ||
    sortedIds.some((mid) =>
      existingRewards.some(
        (rid) => rid.startsWith('tournament:') && rid.slice('tournament:'.length).split('+').includes(mid)
      )
    );

  if (alreadyClaimed) {
    return { save, applied: false, alreadyClaimed: true, notifications: [] };
  }

  const maxWinTs = Math.max(...selectedWins.map((m) => m.timestamp));
  let next: PlayerSaveState = {
    ...save,
    bits: save.bits + 250,
    unopenedPacks: {
      ...save.unopenedPacks,
      BP04: (save.unopenedPacks.BP04 ?? 0) + 2,
    },
    lastTournamentClaimAt: Math.max(lastClaimAt, maxWinTs),
    claimedRewardIds: Array.from(new Set([...existingRewards, rewardId])),
  };
  next = evaluateAchievements(next).save;
  next = evaluateSleeveUnlocks(next).save;
  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;

  return {
    save: next,
    applied: true,
    alreadyClaimed: false,
    notifications: Array.from(
      new Set(['Harmony Cup Champion! +250 Bits & +2 BP04 Booster Packs!', ...cosRes.unlockedNotifications])
    ),
  };
}

// ============================================================================
// STORY CHAPTER SUMMARIES & CONTEXTUAL NPC STORY MEMORY
// ============================================================================

export interface ChapterProgressSummary {
  chapterNumber: number;
  title: string;
  subtitle: string;
  synopsis: string;
  purpose: string;
  status: 'completed' | 'current' | 'locked';
  mainQuestsTotal: number;
  mainQuestsCompleted: number;
  sideQuestsTotal: number;
  sideQuestsCompleted: number;
  activeMainQuest: Quest | null;
  unlockRequirementText: string;
  nextChapterUnlockSummary: string;
  completionRewardClaimed: boolean;
  completionRewardPacks: number;
  completionRewardSleeve: string;
  bossNpcId: string;
}

export function getChapterProgressSummary(chapterNumber: number, save: PlayerSaveState): ChapterProgressSummary | null {
  const chap = CAMPAIGN_CHAPTERS.find((c) => c.number === chapterNumber);
  if (!chap) return null;

  const mainQuests = chap.questIds
    .map((id) => QUESTS.find((q) => q.id === id))
    .filter((q): q is Quest => Boolean(q));
  const sideQuests = (chap.sideQuestIds ?? [])
    .map((id) => QUESTS.find((q) => q.id === id))
    .filter((q): q is Quest => Boolean(q));

  const mainCompletedCount = mainQuests.filter((q) => save.completedQuests.includes(q.id)).length;
  const sideCompletedCount = sideQuests.filter((q) => save.completedQuests.includes(q.id)).length;
  const allMainDone = mainQuests.length > 0 && mainCompletedCount === mainQuests.length;
  const unlocked = chap.number <= save.campaignChapter;

  let status: 'completed' | 'current' | 'locked' = 'locked';
  if (allMainDone || (chap.number === 5 && save.explorerCompleted)) {
    status = 'completed';
  } else if (unlocked) {
    status = 'current';
  }

  const activeMainQuest =
    mainQuests.find((q) => !save.completedQuests.includes(q.id) && isQuestUnlocked(q, save)) ??
    mainQuests.find((q) => !save.completedQuests.includes(q.id)) ??
    null;

  const completionRewardClaimed = Boolean(
    save.claimedRewardIds?.includes(`chapter_complete:${chap.number}`) ||
      (allMainDone && save.unlockedSleeves.includes(chap.completionRewardSleeve))
  );

  return {
    chapterNumber: chap.number,
    title: chap.title,
    subtitle: chap.subtitle,
    synopsis: chap.synopsis,
    purpose: chap.purpose ?? chap.subtitle,
    status,
    mainQuestsTotal: mainQuests.length,
    mainQuestsCompleted: mainCompletedCount,
    sideQuestsTotal: sideQuests.length,
    sideQuestsCompleted: sideCompletedCount,
    activeMainQuest,
    unlockRequirementText: chap.unlockRequirementText ?? `Unlock Chapter ${chap.number}`,
    nextChapterUnlockSummary: chap.nextChapterUnlockSummary ?? '',
    completionRewardClaimed,
    completionRewardPacks: chap.completionRewardPacks,
    completionRewardSleeve: chap.completionRewardSleeve,
    bossNpcId: chap.bossNpcId,
  };
}

export function getAllChapterProgressSummaries(save: PlayerSaveState): ChapterProgressSummary[] {
  return CAMPAIGN_CHAPTERS.map((c) => getChapterProgressSummary(c.number, save)).filter(
    (s): s is ChapterProgressSummary => Boolean(s)
  );
}

export const DAILY_NPC_REWARD_FRIENDSHIP = 20;
export const DAILY_NPC_REWARD_BITS = 25;
export const DAILY_NPC_REWARD_XP = 20;

export function getNpcDailyTopics(npc: NpcCharacter): NpcDailyTopic[] {
  if (npc.dailyTopics && npc.dailyTopics.length > 0) {
    return npc.dailyTopics;
  }
  const homeLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === npc.homeLocation)?.name ?? 'Equestria';
  return [
    {
      id: `${npc.id}-daily-checkin`,
      prompt: `Check in on ${homeLoc} with ${npc.name}`,
      reply: `Always wonderful seeing you back at ${homeLoc}! Sharing notes with a fellow duelist keeps everypony’s spirits high.`,
    },
    {
      id: `${npc.id}-daily-deck`,
      prompt: `Discuss ${npc.deckName} card strategy`,
      reply: `Running ${npc.deckName} taught me to respect every lane and Scene timing. Keep refining your favorite combos!`,
    },
    {
      id: `${npc.id}-daily-harmony`,
      prompt: `Trade Harmony Archive stories`,
      reply: `Every card you recover brings another piece of Equestria’s history back together. Stop by again tomorrow!`,
    },
  ];
}

export function getActiveDailyTopicForNpc(
  npc: NpcCharacter,
  save: PlayerSaveState
): NpcDailyTopic {
  const topics = getNpcDailyTopics(npc);
  const rec = save.dailyNpcInteractions?.[npc.id];
  const count = rec?.totalDailyInteractions ?? 0;
  return topics[count % topics.length] ?? topics[0];
}

/**
 * Repeatable rolling 24-hour Daily NPC Conversation / Check-In.
 * Strictly enforces a 24h cooldown per NPC (immune to refresh/logout/clock rollback),
 * grants daily Friendship + Bits + XP + Daily Task progress, advances any pending talk_npc /
 * friendship_level quest objectives, and NEVER resets permanent quests or one-time rewards.
 */
export function claimDailyNpcInteractionInSave(
  save: PlayerSaveState,
  npcId: string,
  topicId?: string,
  nowMs: number = getAuthoritativeNowMs()
): {
  save: PlayerSaveState;
  applied: boolean;
  alreadyClaimed: boolean;
  awardedFriendship: number;
  awardedBits: number;
  awardedXp: number;
  nextAvailableAt: number | null;
  topic: NpcDailyTopic | null;
  completedTitles: string[];
  readyToClaimIds: string[];
  notifications: string[];
} {
  const npc = getNpcById(npcId);
  if (!npc || !isNpcApproachableOnMap(npc, save)) {
    return {
      save,
      applied: false,
      alreadyClaimed: false,
      awardedFriendship: 0,
      awardedBits: 0,
      awardedXp: 0,
      nextAvailableAt: null,
      topic: null,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  const status = getNpcDailyInteractionStatus(save, npcId, nowMs);
  const topics = getNpcDailyTopics(npc);
  const chosenTopic =
    (topicId ? topics.find((t) => t.id === topicId) : undefined) ??
    getActiveDailyTopicForNpc(npc, save);

  if (!status.available) {
    return {
      save,
      applied: false,
      alreadyClaimed: true,
      awardedFriendship: 0,
      awardedBits: 0,
      awardedXp: 0,
      nextAvailableAt: status.nextAvailableAt,
      topic: chosenTopic,
      completedTitles: [],
      readyToClaimIds: [],
      notifications: [],
    };
  }

  const prevPts = save.friendship[npcId] ?? 0;
  const friendDelta =
    save.activeCompanionId === 'princess_cadance'
      ? Math.round(DAILY_NPC_REWARD_FRIENDSHIP * 1.15)
      : DAILY_NPC_REWARD_FRIENDSHIP;
  const newPts = Math.min(900, prevPts + friendDelta);
  const nextAvailableAt = nowMs + NPC_DAILY_REFRESH_INTERVAL_MS;
  const prevCount = save.dailyNpcInteractions?.[npcId]?.totalDailyInteractions ?? 0;

  let next: PlayerSaveState = {
    ...save,
    metNpcIds: Array.from(new Set([...(save.metNpcIds ?? []), npcId])),
    friendship: { ...save.friendship, [npcId]: newPts },
    bits: save.bits + DAILY_NPC_REWARD_BITS,
    dailyNpcInteractions: {
      ...(save.dailyNpcInteractions ?? {}),
      [npcId]: {
        npcId,
        lastInteractionAt: nowMs,
        nextAvailableAt,
        totalDailyInteractions: prevCount + 1,
        lastTopicId: chosenTopic.id,
        lastKnownAuthorityAt: nowMs,
      },
    },
  };

  const notifications: string[] = [
    `Daily Chat with ${npc.name}: +${friendDelta} Friendship, +${DAILY_NPC_REWARD_BITS} Bits, +${DAILY_NPC_REWARD_XP} XP!`,
  ];

  const xpRes = grantXpAndLevelUp(next, DAILY_NPC_REWARD_XP);
  next = xpRes.save;
  if (xpRes.leveledUp) {
    notifications.push(`Level Up! Reached Level ${next.level}!`);
  }

  const prevLvl = getFriendshipLevel(prevPts);
  const newLvl = getFriendshipLevel(newPts);
  if (newLvl > prevLvl) {
    notifications.push(`${npc.name} reached Friendship Level ${newLvl}!`);
    const ms = grantFriendshipMilestoneRewards(next, npc, newLvl);
    next = ms.save;
    notifications.push(...ms.notifications);
  }

  const qTalk = advanceQuestsByEvent(next, 'talk_npc', npcId, 1);
  next = qTalk.save;
  const qFr = advanceQuestsByEvent(next, 'friendship_level', npcId, newLvl);
  next = qFr.save;
  next = recordDailyTaskProgressInSave(next, { kind: 'friendship_gain', amount: 1, npcId }).save;
  next = reconcileQuestProgressWithSave(next).save;

  const achRes = evaluateAchievements(next);
  next = achRes.save;
  achRes.newlyUnlocked.forEach((a) => notifications.push(`Achievement Unlocked: ${a}!`));
  const cosRes = evaluateCosmeticUnlocks(next);
  next = cosRes.save;
  notifications.push(...cosRes.unlockedNotifications);

  const completedTitles = Array.from(new Set([...qTalk.completedTitles, ...qFr.completedTitles]));
  const readyToClaimIds = Array.from(new Set([...qTalk.readyToClaimIds, ...qFr.readyToClaimIds]));

  return {
    save: next,
    applied: true,
    alreadyClaimed: false,
    awardedFriendship: friendDelta,
    awardedBits: DAILY_NPC_REWARD_BITS,
    awardedXp: DAILY_NPC_REWARD_XP,
    nextAvailableAt,
    topic: chosenTopic,
    completedTitles,
    readyToClaimIds,
    notifications: Array.from(new Set(notifications)),
  };
}

export type NpcDialogueStateKey =
  | 'ready_to_claim_quest'
  | 'active_quest_guidance'
  | 'post_battle_loss'
  | 'post_battle_victory'
  | 'daily_available'
  | 'new_chapter'
  | 'all_quests_done'
  | 'first_introduction'
  | 'high_friendship'
  | 'daily_completed'
  | 'fallback';

export interface ContextualNpcDialogue {
  dialogueState: NpcDialogueStateKey;
  stateLabel: string;
  greeting: string;
  storyMemoryNote: string | null;
  nextObjectiveHint: string | null;
  lastBattleOutcome: 'won' | 'lost' | null;
  dailyStatus: NpcDailyInteractionStatus;
  dailyTopic: NpcDailyTopic;
  activeQuests: Quest[];
  readyQuests: Quest[];
  completedQuests: Quest[];
}

function getLatestBattleOutcomeWithNpc(npc: NpcCharacter, save: PlayerSaveState): 'won' | 'lost' | null {
  const npcNameLower = npc.name.trim().toLowerCase();
  const match = (save.matchHistory ?? []).find(
    (m) => m.mode !== 'online_pvp' && m.opponentName?.trim().toLowerCase() === npcNameLower
  );
  if (!match) return null;
  return match.won ? 'won' : 'lost';
}

/**
 * Computes an NPC's full progression-aware dialogue state so NPCs react naturally to:
 * first meeting, ready-to-claim quests, active objectives, recent battle victory/loss,
 * chapter milestones, completed side quests, friendship rank, and rolling 24h daily chat availability.
 * Guaranteed to never contradict progression or reference locked locations/unmet characters.
 */
export function getContextualNpcDialogue(
  npc: NpcCharacter,
  save: PlayerSaveState,
  nowMs: number = getAuthoritativeNowMs()
): ContextualNpcDialogue {
  const npcQuests = QUESTS.filter((q) => q.giverNpcId === npc.id || (npc.questIds ?? []).includes(q.id));
  const completedQuests = npcQuests.filter((q) => save.completedQuests.includes(q.id));
  const readyQuests = npcQuests.filter((q) => isQuestReadyToClaim(q, save));
  const activeQuests = npcQuests.filter((q) => {
    const st = getQuestStatus(q, save);
    return st === 'active' || st === 'available';
  });

  const friendshipLevel = getFriendshipLevel(save.friendship[npc.id] ?? 0);
  const defeated = save.defeatedNpcIds.includes(npc.id);
  const hasSpokenBefore = Boolean(
    save.metNpcIds?.includes(npc.id) ||
      (save.claimedDialogueChoices ?? []).some((id) => id.startsWith(`dlg:${npc.id}:`)) ||
      Boolean(save.dailyNpcInteractions?.[npc.id])
  );
  const lastBattleOutcome = getLatestBattleOutcomeWithNpc(npc, save);
  const dailyStatus = getNpcDailyInteractionStatus(save, npc.id, nowMs);
  const dailyTopic = getActiveDailyTopicForNpc(npc, save);

  const primaryActive = activeQuests[0] ?? null;
  const nextObj = primaryActive ? getNextIncompleteObjective(primaryActive, save) : undefined;
  const nextObjectiveHint = nextObj ? `${primaryActive!.title}: ${nextObj.description}` : null;

  // Choose non-contradictory base greeting respecting chapter, battle outcome, and friendship
  let baseGreeting = npc.greetings.default;
  if (save.explorerCompleted) {
    baseGreeting = npc.greetings.highFriendship || npc.greetings.default;
  } else if (lastBattleOutcome === 'lost' && npc.greetings.postDefeat) {
    baseGreeting = npc.greetings.postDefeat;
  } else if (lastBattleOutcome === 'won' && npc.greetings.postVictory && friendshipLevel < 4) {
    baseGreeting = npc.greetings.postVictory;
  } else if (friendshipLevel >= 3 && npc.greetings.highFriendship) {
    baseGreeting = npc.greetings.highFriendship;
  } else if (save.campaignChapter >= 4 && npc.greetings.chapter4) {
    baseGreeting = npc.greetings.chapter4;
  } else if (save.campaignChapter >= 3 && npc.greetings.chapter3) {
    baseGreeting = npc.greetings.chapter3;
  } else if (save.campaignChapter >= 2 && npc.greetings.chapter2) {
    baseGreeting = npc.greetings.chapter2;
  }

  let dialogueState: NpcDialogueStateKey = 'fallback';
  let stateLabel = 'Friendly Chat';
  let greeting = baseGreeting;
  let storyMemoryNote: string | null = null;

  if (readyQuests.length > 0) {
    dialogueState = 'ready_to_claim_quest';
    stateLabel = 'Reward Ready';
    greeting = `You finished "${readyQuests[0].title}"! Claim your reward whenever you’re ready—you earned every Bit of it.`;
    storyMemoryNote = `${npc.name} has a completed mission reward ready for you: "${readyQuests[0].title}".`;
  } else if (lastBattleOutcome === 'lost' && !defeated) {
    dialogueState = 'post_battle_loss';
    stateLabel = 'Rematch Encouragement';
    greeting =
      npc.greetings.postDefeat ||
      `That was a tough match—don’t give up! Adjust your Scene curve or try a new Strategy and challenge me again.`;
    storyMemoryNote = nextObjectiveHint
      ? `${npc.name} remembers your close match and cheers for your rematch! (${nextObjectiveHint})`
      : `${npc.name} remembers your recent close match and is cheering for your rematch!`;
  } else if (primaryActive) {
    dialogueState = 'active_quest_guidance';
    stateLabel = 'Active Quest';
    greeting =
      hasSpokenBefore || defeated
        ? `${baseGreeting} Next step on "${primaryActive.title}": ${nextObj?.description ?? primaryActive.summary}.`
        : baseGreeting;
    storyMemoryNote = nextObjectiveHint
      ? `Current objective with ${npc.name} — ${nextObjectiveHint}`
      : `${npc.name} has "${primaryActive.title}" open for your next step.`;
  } else if (!hasSpokenBefore && !defeated) {
    dialogueState = 'first_introduction';
    stateLabel = 'First Meeting';
    greeting = npc.greetings.default;
    storyMemoryNote = `First time speaking with ${npc.name} — share a Story Conversation or Daily Check-In to start building Friendship.`;
  } else if (save.explorerCompleted) {
    dialogueState = dailyStatus.available ? 'daily_available' : 'all_quests_done';
    stateLabel = dailyStatus.available ? 'Daily Chat Ready' : 'Archive Restored';
    storyMemoryNote = `${npc.name} celebrates your victory at the Grand Harmony Summit — the Archive is restored!`;
  } else if (dailyStatus.available && (hasSpokenBefore || defeated)) {
    dialogueState = 'daily_available';
    stateLabel = 'Daily Chat Ready';
    storyMemoryNote =
      dailyStatus.totalDailyInteractions > 0
        ? `${npc.name} has a fresh Daily Check-In ready for you today (${dailyStatus.totalDailyInteractions} completed so far).`
        : `${npc.name} is ready for a Daily Check-In (+${DAILY_NPC_REWARD_FRIENDSHIP} Friendship, +${DAILY_NPC_REWARD_BITS} Bits, +${DAILY_NPC_REWARD_XP} XP).`;
  } else if (completedQuests.length > 0 && activeQuests.length === 0) {
    dialogueState = 'all_quests_done';
    stateLabel = dailyStatus.completedToday ? 'Daily Completed' : 'Quests Complete';
    storyMemoryNote = `${npc.name} remembers completing "${completedQuests[completedQuests.length - 1].title}" with you and won't re-offer finished missions.`;
  } else if (lastBattleOutcome === 'won' && defeated) {
    dialogueState = 'post_battle_victory';
    stateLabel = 'Post-Battle';
    storyMemoryNote = `${npc.name} remembers your victory together and welcomes friendly rematches anytime.`;
  } else if (friendshipLevel >= 3) {
    dialogueState = 'high_friendship';
    stateLabel = `Best Friend Lv.${friendshipLevel}`;
    storyMemoryNote = `${npc.name} cherishes your strong bond (Friendship Level ${friendshipLevel}).`;
  } else if (dailyStatus.completedToday) {
    dialogueState = 'daily_completed';
    stateLabel = 'Daily Completed';
    storyMemoryNote = `You already caught up with ${npc.name} today — next Daily Check-In refreshes in ${dailyStatus.formattedCountdown}.`;
  } else if (save.campaignChapter >= 2) {
    dialogueState = 'new_chapter';
    stateLabel = `Chapter ${save.campaignChapter}`;
    storyMemoryNote = `${npc.name} is following your progress through Chapter ${save.campaignChapter}.`;
  }

  return {
    dialogueState,
    stateLabel,
    greeting: greeting || npc.greetings.default || `Hello! Glad to see you in Equestria.`,
    storyMemoryNote,
    nextObjectiveHint,
    lastBattleOutcome,
    dailyStatus,
    dailyTopic,
    activeQuests,
    readyQuests,
    completedQuests,
  };
}

export interface PostBattleRedirectSuggestion {
  kind: 'claim_quest' | 'go_to_quest' | 'explore_location' | 'talk_npc' | 'build_deck' | 'explore';
  label: string;
  description: string;
  questId?: string;
  locationId?: LocationId;
  npcId?: string;
}

/**
 * Resolves the cleanest contextual next step right after an NPC / campaign duel finishes
 * so players never feel stranded or redirected back to completed areas.
 */
export function resolvePostBattleRedirect(
  save: PlayerSaveState,
  npcId: string | undefined,
  won: boolean,
  newlyUnlockedLocations: LocationId[] = []
): PostBattleRedirectSuggestion {
  // 1. If any quest is immediately ready to claim, prioritize claiming it!
  const readyQuest =
    QUESTS.find((q) => isQuestReadyToClaim(q, save) && getQuestCategoryNormalized(q) === 'main') ??
    QUESTS.find((q) => isQuestReadyToClaim(q, save));
  if (readyQuest) {
    return {
      kind: 'claim_quest',
      label: `Claim: ${readyQuest.title}`,
      description: 'All objectives complete — collect your quest rewards and unlock the next step.',
      questId: readyQuest.id,
    };
  }

  // 2. If victory unlocked a brand-new map location, offer direct travel there!
  if (won && newlyUnlockedLocations.length > 0) {
    const newLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === newlyUnlockedLocations[0]);
    if (newLoc) {
      return {
        kind: 'explore_location',
        label: `Travel to ${newLoc.name}`,
        description: `New region unlocked! Head straight to ${newLoc.name} to continue the story.`,
        locationId: newLoc.id,
      };
    }
  }

  // 3. If the player lost, suggest talking to the NPC (if approachable) or tweaking their deck
  if (!won) {
    const npc = npcId ? getNpcById(npcId) : undefined;
    if (npc && isNpcApproachableOnMap(npc, save)) {
      return {
        kind: 'talk_npc',
        label: `Talk to ${npc.name}`,
        description: `Check in with ${npc.name} for strategy tips or adjust your deck before a rematch.`,
        npcId: npc.id,
      };
    }
    return {
      kind: 'build_deck',
      label: 'Tune Deck in Deck Builder',
      description: 'Adjust your Character curve or Scenes and jump back in stronger.',
    };
  }

  // 4. Otherwise guide directly to the next active main story quest or map
  const nextMain = QUESTS.find(
    (q) => !save.completedQuests.includes(q.id) && isQuestUnlocked(q, save) && getQuestCategoryNormalized(q) === 'main'
  );
  if (nextMain) {
    return {
      kind: 'go_to_quest',
      label: `Next: ${nextMain.title}`,
      description: getNextIncompleteObjective(nextMain, save)?.description ?? nextMain.summary,
      questId: nextMain.id,
    };
  }

  return {
    kind: 'explore',
    label: 'Return to Equestria Map',
    description: 'Explore landmarks, side quests, and daily conversations across Equestria.',
  };
}



