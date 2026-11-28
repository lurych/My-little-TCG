import { EQUESTRIA_LOCATIONS, getLocationById, isRegionUnlocked } from '../locations/equestriaLocations.ts';
import { QUESTS } from '../campaign/storyCampaign.ts';
import { SECRET_CHALLENGES, SECRET_PATHS } from './mysteryAdventureData.ts';
import type {
  LocationGateEvaluation,
  LocationId,
  PlayerSaveState,
  RegionCompletionReport,
  RegionId,
  RegionProgressionGate,
} from '../../types/rpg.ts';

/**
 * Authoritative progression gate registry for all five Equestria regions.
 * Defines exact main quest, battle, landmark discovery, and NPC interaction
 * requirements without breaking or resetting existing player saves.
 */
export const REGION_PROGRESSION_GATES: RegionProgressionGate[] = [
  {
    regionId: 'heartlands',
    order: 1,
    name: 'Heartlands',
    chapterNumber: 1,
    requiredEntryLocationId: 'ponyville',
    unlockSummary: 'Starting region of your Equestria adventure (Ponyville Square).',
    requiredMainQuestIds: [
      'q-ch1-ponyville',
      'q-ch1-castle',
      'q-ch1-bakery-orchard',
      'q-ch1-boutique-meadow',
    ],
    requiredBossNpcIds: [
      'spike',
      'twilight_sparkle',
      'pinkie_pie',
      'applejack',
      'rarity',
      'fluttershy',
    ],
    requiredPoiIds: [
      'poi-ponyville-fountain',
      'poi-castle-cutiemap',
      'poi-sugarcube-counter',
      'poi-acres-barn',
      'poi-boutique-gems',
      'poi-cottage-meadow',
    ],
    requiredNpcTalkIds: ['spike', 'twilight_sparkle', 'pinkie_pie', 'applejack', 'rarity', 'fluttershy'],
    nextRegionUnlockName: 'Upper Skyways (Cloudsdale)',
    completionReward: {
      bits: 250,
      xp: 220,
      packs: 2,
      packSetCode: 'BP01',
      title: 'Heartlands Pathfinder',
    },
  },
  {
    regionId: 'upper_skyways',
    order: 2,
    name: 'Upper Skyways',
    chapterNumber: 2,
    requiredPrevRegionId: 'heartlands',
    requiredEntryLocationId: 'cloudsdale',
    unlockSummary: "Defeat Fluttershy at Fluttershy's Cottage to ascend to Cloudsdale.",
    requiredMainQuestIds: ['q-ch2-cloudsdale', 'q-ch3-falls-discord'],
    requiredBossNpcIds: ['rainbow_dash', 'discord'],
    requiredPoiIds: ['poi-cloudsdale-colosseum', 'poi-falls-bazaar'],
    requiredNpcTalkIds: ['rainbow_dash', 'spitfire', 'daring_do'],
    nextRegionUnlockName: 'Canterlot & The Crystal Empire',
    completionReward: {
      bits: 320,
      xp: 280,
      packs: 2,
      packSetCode: 'BP02',
      title: 'Skyway Navigator',
    },
  },
  {
    regionId: 'canterlot',
    order: 3,
    name: 'Canterlot',
    chapterNumber: 2,
    requiredPrevRegionId: 'upper_skyways',
    requiredEntryLocationId: 'canterlot',
    unlockSummary: 'Defeat Rainbow Dash in Cloudsdale to earn royal clearance to Canterlot.',
    requiredMainQuestIds: ['q-ch2-canterlot', 'q-ch5-celestia'],
    requiredBossNpcIds: ['princess_celestia'],
    requiredPoiIds: ['poi-canterlot-archives', 'poi-canterlot-gardens', 'poi-canterlot-cliffgate'],
    requiredNpcTalkIds: ['princess_celestia', 'princess_luna'],
    nextRegionUnlockName: 'Wild Everfree & Grand Harmony Summit',
    completionReward: {
      bits: 400,
      xp: 350,
      packs: 3,
      packSetCode: 'BP02',
      title: 'Royal Canterlot Envoy',
    },
  },
  {
    regionId: 'wild_everfree',
    order: 4,
    name: 'Wild Everfree',
    chapterNumber: 3,
    requiredPrevRegionId: 'canterlot',
    requiredEntryLocationId: 'everfree_forest',
    unlockSummary: "Pass Princess Celestia's Royal Trial in Canterlot to unlock the eastern Everfree gate.",
    requiredMainQuestIds: ['q-ch3-everfree'],
    requiredBossNpcIds: ['zecora'],
    requiredPoiIds: ['poi-everfree-hut', 'poi-everfree-ruins'],
    requiredNpcTalkIds: ['zecora'],
    nextRegionUnlockName: 'Rainbow Falls Confrontation',
    completionReward: {
      bits: 350,
      xp: 300,
      packs: 2,
      packSetCode: 'BP03',
      title: 'Everfree Lantern Keeper',
    },
  },
  {
    regionId: 'frozen_north',
    order: 5,
    name: 'Frozen North',
    chapterNumber: 4,
    requiredPrevRegionId: 'wild_everfree',
    requiredEntryLocationId: 'crystal_empire',
    unlockSummary: 'Defeat Discord at Rainbow Falls to chart the northern aurora skyway.',
    requiredMainQuestIds: ['q-ch4-crystal'],
    requiredBossNpcIds: ['princess_luna'],
    requiredPoiIds: ['poi-crystal-heart', 'poi-crystal-spire'],
    requiredNpcTalkIds: ['princess_luna', 'princess_cadance', 'shining_armor'],
    nextRegionUnlockName: 'Chapter 5: Grand Harmony Summit',
    completionReward: {
      bits: 420,
      xp: 360,
      packs: 3,
      packSetCode: 'BP04',
      title: 'Aurora Crystal Guardian',
    },
  },
];

export function getRegionGateById(regionId: RegionId): RegionProgressionGate | undefined {
  return REGION_PROGRESSION_GATES.find((g) => g.regionId === regionId);
}

const NPC_DISPLAY_NAMES: Record<string, string> = {
  spike: 'Spike',
  twilight_sparkle: 'Twilight Sparkle',
  pinkie_pie: 'Pinkie Pie',
  applejack: 'Applejack',
  rarity: 'Rarity',
  fluttershy: 'Fluttershy',
  rainbow_dash: 'Rainbow Dash',
  spitfire: 'Spitfire',
  princess_celestia: 'Princess Celestia',
  princess_luna: 'Princess Luna',
  zecora: 'Zecora',
  discord: 'Discord',
  daring_do: 'Daring Do',
  princess_cadance: 'Princess Cadance',
  shining_armor: 'Shining Armor',
};

function labelForNpc(npcId: string): string {
  return NPC_DISPLAY_NAMES[npcId] ?? npcId.replace(/_/g, ' ');
}

function labelForQuest(questId: string): string {
  return QUESTS.find((q) => q.id === questId)?.title ?? questId;
}

function labelForPoi(poiId: string): string {
  for (const loc of EQUESTRIA_LOCATIONS) {
    const found = loc.pois.find((p) => p.id === poiId);
    if (found) return found.name;
  }
  return poiId;
}

/**
 * Evaluates whether a specific map location is unlocked or what exact
 * prerequisites remain. Preserves already-unlocked locations in existing saves.
 */
export function evaluateLocationGate(
  locationId: LocationId,
  save: PlayerSaveState
): LocationGateEvaluation {
  const loc = getLocationById(locationId);
  if (!loc) {
    return {
      locationId,
      isUnlocked: false,
      canUnlockNow: false,
      reasons: ['Unknown map destination.'],
      nextStepHint: 'Select a valid Equestria location.',
    };
  }

  const alreadyUnlocked = save.unlockedLocations.includes(locationId);
  const reasons: string[] = [];

  if (loc.unlockCriteria) {
    const { requiredChapter, requiredLocationId, requiredDefeatedNpcId } = loc.unlockCriteria;
    if (requiredLocationId && !save.unlockedLocations.includes(requiredLocationId)) {
      const reqLocName = getLocationById(requiredLocationId)?.name ?? requiredLocationId;
      reasons.push(`Unlock ${reqLocName} first`);
    }
    if (requiredDefeatedNpcId && !save.defeatedNpcIds.includes(requiredDefeatedNpcId)) {
      reasons.push(`Defeat ${labelForNpc(requiredDefeatedNpcId)} in a story duel`);
    }
    if (requiredChapter && save.campaignChapter < requiredChapter && !alreadyUnlocked && reasons.length === 0) {
      reasons.push(`Reach Story Chapter ${requiredChapter}`);
    }
  }

  // Additional structured chapter gates when crossing major regions
  if (locationId === 'cloudsdale' && !alreadyUnlocked) {
    if (!save.discoveredPois.includes('poi-ponyville-fountain') && save.discoveredPois.length < 2) {
      reasons.push('Explore at least 2 Heartlands landmarks before ascending to the Upper Skyways');
    }
  }

  if (alreadyUnlocked) {
    return {
      locationId,
      isUnlocked: true,
      canUnlockNow: true,
      reasons: [],
      nextStepHint: `Unlocked — ready to travel to ${loc.name}.`,
    };
  }

  return {
    locationId,
    isUnlocked: false,
    canUnlockNow: reasons.length === 0,
    reasons: reasons.length > 0 ? reasons : [loc.unlockHint ?? 'Complete prior story goals'],
    nextStepHint: reasons[0] ?? loc.unlockHint ?? 'Complete prior story goals',
  };
}

/**
 * Prevents bypassing story progression by directly challenging a story opponent
 * whose home location is still locked. Preserves access to any already-unlocked location
 * or already-defeated NPC.
 */
export function canChallengeStoryNpc(
  npcId: string,
  save: PlayerSaveState
): { allowed: boolean; reason?: string; requiredLocationId?: LocationId } {
  if (save.defeatedNpcIds.includes(npcId)) {
    return { allowed: true };
  }

  const homeLocations = EQUESTRIA_LOCATIONS.filter((l) => l.npcIds.includes(npcId));
  if (homeLocations.length === 0) {
    return { allowed: true };
  }

  const hasUnlockedHome = homeLocations.some((l) => save.unlockedLocations.includes(l.id));
  if (hasUnlockedHome) {
    return { allowed: true };
  }

  const earliestLoc = [...homeLocations].sort((a, b) => (a.storyOrder ?? 99) - (b.storyOrder ?? 99))[0];
  const gate = evaluateLocationGate(earliestLoc.id, save);
  return {
    allowed: false,
    requiredLocationId: earliestLoc.id,
    reason: `${labelForNpc(npcId)} is in ${earliestLoc.name} (locked). ${gate.nextStepHint}.`,
  };
}

/**
 * Computes a compact, accurate Region Completion Report for any of the 5 regions.
 */
export function evaluateRegionCompletion(
  regionId: RegionId,
  save: PlayerSaveState
): RegionCompletionReport {
  const gate = getRegionGateById(regionId) ?? REGION_PROGRESSION_GATES[0];
  const unlocked = isRegionUnlocked(regionId, save.unlockedLocations);
  const metSet = new Set<string>([
    ...(save.metNpcIds ?? []),
    ...Object.keys(save.friendship ?? {}).filter((id) => (save.friendship[id] ?? 0) > 0),
    ...save.defeatedNpcIds,
  ]);

  const mainQuestsDone = gate.requiredMainQuestIds.filter((qid) =>
    save.completedQuests.includes(qid)
  ).length;
  const battlesDone = gate.requiredBossNpcIds.filter((nid) =>
    save.defeatedNpcIds.includes(nid)
  ).length;
  const discoveriesDone = gate.requiredPoiIds.filter((pid) =>
    save.discoveredPois.includes(pid)
  ).length;
  const npcsDone = gate.requiredNpcTalkIds.filter((nid) => metSet.has(nid)).length;

  const regionPaths = SECRET_PATHS.filter((p) => p.regionId === regionId);
  const regionChallenges = SECRET_CHALLENGES.filter((c) => c.regionId === regionId);
  const discoveredPathIds = save.mysteryAdventure?.discoveredPathIds ?? [];
  const secretRecords = save.mysteryAdventure?.secretBattleRecords ?? {};
  const secretPathsFound = regionPaths.filter((p) => discoveredPathIds.includes(p.id)).length;
  const secretBattlesWon = regionChallenges.filter((c) => (secretRecords[c.id]?.wins ?? 0) > 0).length;

  const totalReq =
    gate.requiredMainQuestIds.length +
    gate.requiredBossNpcIds.length +
    gate.requiredPoiIds.length +
    gate.requiredNpcTalkIds.length;
  const doneReq = mainQuestsDone + battlesDone + discoveriesDone + npcsDone;
  const completionPercent = totalReq > 0 ? Math.round((doneReq / totalReq) * 100) : 100;

  const remainingRequirements: string[] = [];
  if (!unlocked) {
    remainingRequirements.push(gate.unlockSummary);
  } else {
    for (const qid of gate.requiredMainQuestIds) {
      if (!save.completedQuests.includes(qid)) {
        remainingRequirements.push(`Main Quest: ${labelForQuest(qid)}`);
      }
    }
    for (const nid of gate.requiredBossNpcIds) {
      if (!save.defeatedNpcIds.includes(nid)) {
        remainingRequirements.push(`Story Battle: Defeat ${labelForNpc(nid)}`);
      }
    }
    for (const pid of gate.requiredPoiIds) {
      if (!save.discoveredPois.includes(pid)) {
        remainingRequirements.push(`Discovery: ${labelForPoi(pid)}`);
      }
    }
    for (const nid of gate.requiredNpcTalkIds) {
      if (!metSet.has(nid)) {
        remainingRequirements.push(`Meet: ${labelForNpc(nid)}`);
      }
    }
  }

  const isComplete = unlocked && doneReq >= totalReq;
  const rewardClaimed = (save.mysteryAdventure?.claimedRegionCompletionIds ?? []).includes(regionId);

  return {
    regionId,
    name: gate.name,
    chapterNumber: gate.chapterNumber,
    isRegionUnlocked: unlocked,
    mainQuestsDone,
    mainQuestsTotal: gate.requiredMainQuestIds.length,
    battlesDone,
    battlesTotal: gate.requiredBossNpcIds.length,
    discoveriesDone,
    discoveriesTotal: gate.requiredPoiIds.length,
    npcsDone,
    npcsTotal: gate.requiredNpcTalkIds.length,
    secretPathsFound,
    secretPathsTotal: regionPaths.length,
    secretBattlesWon,
    secretBattlesTotal: regionChallenges.length,
    completionPercent,
    isComplete,
    rewardClaimed,
    remainingRequirements,
    nextUnlockLabel: gate.nextRegionUnlockName,
    completionReward: gate.completionReward,
  };
}

export function evaluateAllRegionCompletions(save: PlayerSaveState): RegionCompletionReport[] {
  return REGION_PROGRESSION_GATES.map((gate) => evaluateRegionCompletion(gate.regionId, save));
}
