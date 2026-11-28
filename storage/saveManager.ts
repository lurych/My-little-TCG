import { EQUESTRIA_NPCS } from '../data/characters/npcs.ts';
import { buildLegalStarterDeck } from '../data/cards/starterDecks.ts';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  DEFAULT_SOCIAL_PRIVACY,
  normalizeProfileCustomization,
  normalizeSocialPrivacySettings,
} from '../data/cosmetics/profileCosmetics.ts';
import {
  CHARACTER_VICTORY_SLEEVES,
  isSleeveOwned,
  SLEEVE_CATALOG,
  STARTER_SLEEVE_ID,
} from '../data/cosmetics/sleeveCatalog.ts';
import {
  DEFAULT_PLAYMAT_ID,
  getStarterPlaymatIds,
  resolveEffectivePlaymatId,
} from '../data/cosmetics/playmatCatalog.ts';
import { STARTER_MANE_TAIL_IDS } from '../data/cosmetics/cosmeticCatalog.ts';
import { CAMPAIGN_CHAPTERS } from '../data/campaign/storyCampaign.ts';
import { EQUESTRIA_LOCATIONS, getUnlockedRegions } from '../data/locations/equestriaLocations.ts';
import {
  createInitialDailyTaskState,
  DAILY_REFRESH_INTERVAL_MS,
  getAuthoritativeNowMs,
  sanitizeNpcDailyInteractions,
  syncDailyTaskCycle,
} from '../game/dailyTaskManager.ts';
import { reconcileQuestProgressWithSave } from '../game/progressionManager.ts';
import {
  createDefaultMysteryAdventureState,
  normalizeMysteryAdventureState,
} from '../game/mysteryAdventureManager.ts';
import type { CardImageOverride } from '../types/card.ts';
import type { PlayerSaveState, PonyAvatar, SleeveUnlockRecord } from '../types/rpg.ts';
import { CUSTOM_IMAGES_STORAGE_KEY, syncCustomArtworkState } from './cardArtworkStorage.ts';

export const SAVE_STORAGE_KEY = 'legends_of_equestria_save_v1';
export { CUSTOM_IMAGES_STORAGE_KEY };
export const CURRENT_SAVE_VERSION = 5;

export function getTodayDateString(nowMs = getAuthoritativeNowMs()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function createDefaultAvatar(): PonyAvatar {
  return {
    name: 'Starlight Breeze',
    ponyType: 'Unicorn',
    coatColor: '#ddd6fe',
    maneColor: '#4f46e5',
    maneAccentColor: '#f472b6',
    maneStyle: 'flowing',
    tailStyle: 'classic',
    eyeColor: '#0ea5e9',
    freckles: false,
    blush: true,
    marking: 'star_blaze',
    cutieMark: 'harmony_star',
    accessory: 'none',
    outfit: 'saddlebag',
    cape: 'none',
    neckwear: 'none',
    ornament: 'none',
    mane: 'none',
    tail: 'none',
    skin: 'classic',
    personality: 'Curious Scholar',
    backstory: 'A young Ponyville archivist invited by Twilight Sparkle to help restore the scattered Harmony Archive.',
  };
}

export function createInitialSaveState(starterSpecId = 'starter-twilight'): PlayerSaveState {
  const starterDeck = buildLegalStarterDeck(starterSpecId);
  const collection: Record<string, number> = {};

  // Grant full ownership of the chosen starter deck so it is 100% legal & editable immediately
  const addCard = (id: string) => {
    collection[id] = (collection[id] ?? 0) + 1;
  };
  addCard(starterDeck.mainCharacterId);
  starterDeck.mainDeckIds.forEach(addCard);
  starterDeck.sceneDeckIds.forEach(addCard);
  starterDeck.storyDeckIds.forEach(addCard);

  const nowMs = getAuthoritativeNowMs();
  const profileId = `pony-${Math.random().toString(36).slice(2, 10)}`;
  const initialDailyState = createInitialDailyTaskState(
    {
      profileId,
      unlockedLocations: ['ponyville'],
      discoveredPois: [],
      completedQuests: [],
      dailyMissionProgress: {},
      dailyMissionsClaimed: [],
    },
    nowMs,
    true
  );

  return {
    version: CURRENT_SAVE_VERSION,
    profileId,
    createdAt: nowMs,
    updatedAt: nowMs,
    tutorialCompleted: false,
    tutorialLessonsCompleted: [],
    avatarCreated: false,
    avatar: createDefaultAvatar(),
    level: 1,
    xp: 0,
    bits: 250,
    unopenedPacks: {
      SD01: 2,
      BP01: 1,
      BP02: 0,
      BP03: 0,
      BP04: 0,
    },
    collection,
    decks: [starterDeck],
    activeDeckId: starterDeck.id,
    unlockedLocations: ['ponyville'],
    currentLocation: 'ponyville',
    discoveredRegions: ['heartlands'],
    discoveredPois: [],
    discoveredEasterEggs: [],
    unlockedLoreIds: [],
    friendship: {},
    activeCompanionId: null,
    unlockedCosmetics: Array.from(
      new Set([
        'none',
        'glasses',
        'clover_beret',
        'saddlebag',
        'picnic_checkered_scarf',
        'classic',
        ...STARTER_MANE_TAIL_IDS,
        ...getStarterPlaymatIds(),
      ])
    ),
    savedOutfits: [],
    activeSavedOutfitId: null,
    unlockedSleeves: [STARTER_SLEEVE_ID],
    activeSleeveId: STARTER_SLEEVE_ID,
    sleeveUnlockRecords: {
      [STARTER_SLEEVE_ID]: {
        sleeveId: STARTER_SLEEVE_ID,
        unlockedAt: nowMs,
        source: 'starter',
      },
    },
    activePlaymatId: DEFAULT_PLAYMAT_ID,
    defeatedNpcIds: [],
    metNpcIds: [],
    explorerCompleted: false,
    completedQuests: [],
    acceptedQuests: ['q-ch1-ponyville'],
    claimedQuestRewards: [],
    claimedDialogueChoices: [],
    claimedRewardIds: [],
    processedMatchIds: [],
    lastTournamentClaimAt: 0,
    trackedQuestId: 'q-ch1-ponyville',
    questRewardHistory: [],
    questProgress: {},
    campaignChapter: 1,
    campaignDifficulty: 'Normal',
    storyChoices: {},
    unlockedAchievements: [],
    achievementUnlockedAt: {},
    profileCustomization: {
      ...DEFAULT_PROFILE_CUSTOMIZATION,
      featuredDeckId: starterDeck.id,
    },
    privacy: { ...DEFAULT_SOCIAL_PRIVACY },
    dailyMissionsDate: getTodayDateString(nowMs),
    dailyMissionProgress: {},
    dailyMissionsClaimed: [],
    dailyTaskState: initialDailyState,
    dailyNpcInteractions: {},
    matchHistory: [],
    playerFriends: [],
    settings: {
      masterVolume: 0.55,
      sfxEnabled: true,
      musicEnabled: true,
      reducedMotion: false,
      showPlaceholdersLabel: true,
    },
    stats: {
      matchesPlayed: 0,
      matchesWon: 0,
      packsOpened: 0,
      cardsCollectedUnique: Object.keys(collection).length,
      hardChallengeWins: 0,
    },
    mysteryAdventure: createDefaultMysteryAdventureState(),
  };
}

const LEGACY_COSMETIC_MAP: Record<string, string> = {
  scarf: 'clover_beret',
  starlight_hat: 'crystalline_circlet',
  hearth_scarf: 'floral_mantle',
};

function mapCosmeticId(id: string): string {
  return LEGACY_COSMETIC_MAP[id] ?? id;
}

export function validateAndMigrateSave(raw: unknown): PlayerSaveState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Save data is corrupted or not an object.');
  }
  const obj = raw as Partial<PlayerSaveState>;
  if (!obj.avatar || !obj.collection || !Array.isArray(obj.decks) || obj.decks.length === 0) {
    throw new Error('Save data is missing required fields.');
  }

  const base = createInitialSaveState();
  const prevVersion = typeof obj.version === 'number' ? obj.version : 1;
  const existingDefeated = Array.isArray(obj.defeatedNpcIds) ? [...obj.defeatedNpcIds] : [];
  if (Array.isArray(obj.matchHistory)) {
    for (const m of obj.matchHistory) {
      if (m?.won && m.mode !== 'online_pvp' && m.opponentName) {
        const oppLower = m.opponentName.trim().toLowerCase();
        const matched = EQUESTRIA_NPCS.find((n) => n.name.toLowerCase() === oppLower);
        if (matched && !existingDefeated.includes(matched.id)) {
          existingDefeated.push(matched.id);
        }
      }
    }
  }

  const migratedCosmetics = Array.from(
    new Set([
      ...base.unlockedCosmetics,
      ...(Array.isArray(obj.unlockedCosmetics) ? obj.unlockedCosmetics.map(mapCosmeticId) : []),
    ])
  );

  const migratedAvatar: PonyAvatar = {
    ...base.avatar,
    ...obj.avatar,
    accessory: mapCosmeticId(obj.avatar.accessory ?? 'none') as PonyAvatar['accessory'],
    outfit: mapCosmeticId(obj.avatar.outfit ?? 'none') as PonyAvatar['outfit'],
    cape: (obj.avatar.cape ?? 'none') as NonNullable<PonyAvatar['cape']>,
    neckwear: (obj.avatar.neckwear ?? 'none') as NonNullable<PonyAvatar['neckwear']>,
    ornament: (obj.avatar.ornament ?? 'none') as NonNullable<PonyAvatar['ornament']>,
    mane: (obj.avatar.mane ?? 'none') as NonNullable<PonyAvatar['mane']>,
    tail: (obj.avatar.tail ?? 'none') as NonNullable<PonyAvatar['tail']>,
    skin: obj.avatar.skin ?? 'classic',
  };

  let unlockedLocations: PlayerSaveState['unlockedLocations'] = Array.isArray(obj.unlockedLocations)
    ? [...obj.unlockedLocations]
    : ['ponyville'];
  let currentLocation: PlayerSaveState['currentLocation'] = obj.currentLocation ?? 'ponyville';
  if (prevVersion < 3) {
    const earned = new Set<PlayerSaveState['currentLocation']>(['ponyville']);
    if (existingDefeated.includes('spike')) earned.add('twilights_castle');
    if (existingDefeated.includes('twilight_sparkle')) earned.add('sugarcube_corner');
    if (existingDefeated.includes('pinkie_pie')) earned.add('sweet_apple_acres');
    if (existingDefeated.includes('applejack')) earned.add('carousel_boutique');
    if (existingDefeated.includes('rarity')) earned.add('fluttershys_cottage');
    if (existingDefeated.includes('fluttershy')) earned.add('cloudsdale');
    if (existingDefeated.includes('rainbow_dash')) earned.add('canterlot');
    if (existingDefeated.includes('princess_celestia') && (obj.campaignChapter ?? 1) >= 2) earned.add('everfree_forest');
    if (existingDefeated.includes('zecora')) earned.add('rainbow_falls');
    if (existingDefeated.includes('discord')) earned.add('crystal_empire');
    unlockedLocations = Array.from(earned);
    if (!unlockedLocations.includes(currentLocation)) {
      currentLocation = 'ponyville';
    }
  }

  const preservedUpdatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
      ? obj.updatedAt
      : Date.now();

  const existingCompletedQuests = Array.isArray(obj.completedQuests) ? [...obj.completedQuests] : [];
  const migratedClaimedRewards = Array.isArray(obj.claimedQuestRewards)
    ? Array.from(new Set(obj.claimedQuestRewards))
    : prevVersion < 4
      ? [...existingCompletedQuests]
      : [];
  const existingFriendship = obj.friendship ?? {};
  const migratedMetNpcIds = Array.from(
    new Set([
      ...(Array.isArray(obj.metNpcIds) ? obj.metNpcIds : []),
      ...existingDefeated,
      ...Object.entries(existingFriendship)
        .filter(([, pts]) => typeof pts === 'number' && pts > 0)
        .map(([nid]) => nid),
    ])
  );
  const migratedDialogueChoices = Array.isArray(obj.claimedDialogueChoices)
    ? Array.from(new Set(obj.claimedDialogueChoices.filter((x): x is string => typeof x === 'string')))
    : [];
  const migratedProcessedMatches = Array.from(
    new Set([
      ...(Array.isArray(obj.processedMatchIds)
        ? obj.processedMatchIds.filter((x): x is string => typeof x === 'string')
        : []),
      ...(Array.isArray(obj.matchHistory)
        ? obj.matchHistory.map((m) => m?.matchId).filter((x): x is string => typeof x === 'string' && x.length > 0)
        : []),
    ])
  ).slice(-250);
  const nowMs = getAuthoritativeNowMs();
  const todayStr = getTodayDateString(nowMs);
  const objDailyDate = typeof obj.dailyMissionsDate === 'string' ? obj.dailyMissionsDate : todayStr;
  const existingDailyClaimed =
    objDailyDate === todayStr && Array.isArray(obj.dailyMissionsClaimed) ? obj.dailyMissionsClaimed : [];
  const existingAchievements = Array.isArray(obj.unlockedAchievements)
    ? Array.from(new Set(obj.unlockedAchievements.filter((x): x is string => typeof x === 'string')))
    : [];
  const existingSleevesSet = new Set(Array.isArray(obj.unlockedSleeves) ? obj.unlockedSleeves : []);
  const backfilledChapterClaims = CAMPAIGN_CHAPTERS.filter(
    (ch) =>
      ch.questIds.every((qid) => existingCompletedQuests.includes(qid)) &&
      existingSleevesSet.has(ch.completionRewardSleeve)
  ).map((ch) => `chapter_complete:${ch.number}`);

  const migratedEasterEggs = Array.isArray(obj.discoveredEasterEggs)
    ? Array.from(new Set(obj.discoveredEasterEggs.filter((x): x is string => typeof x === 'string')))
    : [];

  const migratedClaimedRewardIds = Array.from(
    new Set([
      ...(Array.isArray(obj.claimedRewardIds)
        ? obj.claimedRewardIds.filter((x): x is string => typeof x === 'string')
        : []),
      ...migratedClaimedRewards.map((qid) => `quest:${qid}`),
      ...migratedDialogueChoices,
      ...(Array.isArray(obj.discoveredPois) ? obj.discoveredPois.map((pid) => `poi:${pid}`) : []),
      ...migratedEasterEggs.map((eid) => `easter_egg:${eid}`),
      ...existingAchievements.map((aid) => `achievement:${aid}`),
      ...backfilledChapterClaims,
      ...existingDailyClaimed.map((mid) => `daily:${todayStr}:${mid}`),
    ])
  );

  // Safely migrate legacy phantom Canterlot Archives POI card ID to real catalog ID without losing copies
  const migratedCollection: Record<string, number> = { ...obj.collection };
  if (typeof migratedCollection['SD01::SD01-ER07'] === 'number' && migratedCollection['SD01::SD01-ER07'] > 0) {
    migratedCollection['BP01::SD01-ER07'] =
      (migratedCollection['BP01::SD01-ER07'] ?? 0) + migratedCollection['SD01::SD01-ER07'];
    delete migratedCollection['SD01::SD01-ER07'];
  }

  const merged: PlayerSaveState = {
    ...base,
    ...obj,
    collection: migratedCollection,
    avatar: migratedAvatar,
    version: CURRENT_SAVE_VERSION,
    updatedAt: preservedUpdatedAt,
    tutorialLessonsCompleted: Array.isArray(obj.tutorialLessonsCompleted)
      ? Array.from(new Set(obj.tutorialLessonsCompleted.filter((n) => typeof n === 'number' && n >= 1 && n <= 8)))
      : obj.tutorialCompleted
        ? [1, 2, 3, 4, 5, 6, 7, 8]
        : [],
    defeatedNpcIds: existingDefeated,
    metNpcIds: migratedMetNpcIds,
    unlockedLocations,
    currentLocation,
    discoveredRegions: Array.from(
      new Set([
        ...(Array.isArray(obj.discoveredRegions) ? obj.discoveredRegions : []),
        ...getUnlockedRegions(unlockedLocations),
      ])
    ),
    discoveredEasterEggs: migratedEasterEggs,
    unlockedLoreIds: Array.from(
      new Set([
        ...(Array.isArray(obj.unlockedLoreIds) ? obj.unlockedLoreIds : []),
        ...(Array.isArray(obj.discoveredPois)
          ? obj.discoveredPois.filter((pid) =>
              EQUESTRIA_LOCATIONS.some((l) => l.pois.some((p) => p.id === pid && Boolean(p.loreEntry)))
            )
          : []),
      ])
    ),
    explorerCompleted:
      Boolean(obj.explorerCompleted) ||
      existingCompletedQuests.includes('q-ch5-celestia'),
    completedQuests: existingCompletedQuests,
    acceptedQuests: Array.isArray(obj.acceptedQuests) ? [...obj.acceptedQuests] : ['q-ch1-ponyville'],
    claimedQuestRewards: migratedClaimedRewards,
    claimedDialogueChoices: migratedDialogueChoices,
    claimedRewardIds: migratedClaimedRewardIds,
    processedMatchIds: migratedProcessedMatches,
    lastTournamentClaimAt:
      typeof obj.lastTournamentClaimAt === 'number' && Number.isFinite(obj.lastTournamentClaimAt)
        ? obj.lastTournamentClaimAt
        : 0,
    trackedQuestId: obj.trackedQuestId !== undefined ? obj.trackedQuestId : 'q-ch1-ponyville',
    questRewardHistory: Array.isArray(obj.questRewardHistory) ? obj.questRewardHistory : [],
    playerFriends: Array.isArray(obj.playerFriends) ? obj.playerFriends : [],
    unlockedCosmetics: migratedCosmetics,
    savedOutfits: Array.isArray(obj.savedOutfits)
      ? obj.savedOutfits.filter(
          (so) => Boolean(so && typeof so.id === 'string' && typeof so.name === 'string' && so.slots && typeof so.slots === 'object')
        )
      : [],
    activeSavedOutfitId:
      typeof obj.activeSavedOutfitId === 'string' || obj.activeSavedOutfitId === null
        ? obj.activeSavedOutfitId
        : null,
    unlockedSleeves: (() => {
      const set = new Set<string>([
        STARTER_SLEEVE_ID,
        ...(Array.isArray(obj.unlockedSleeves) ? obj.unlockedSleeves : []),
      ]);
      // Retroactively award Character Victory Sleeves for any already-recorded victories
      for (const spec of CHARACTER_VICTORY_SLEEVES) {
        if (spec.characterId && existingDefeated.includes(spec.characterId)) {
          set.add(spec.id);
        }
      }
      return Array.from(set);
    })(),
    activeSleeveId: (() => {
      const mergedSleeves = new Set<string>([
        STARTER_SLEEVE_ID,
        ...(Array.isArray(obj.unlockedSleeves) ? obj.unlockedSleeves : []),
      ]);
      for (const spec of CHARACTER_VICTORY_SLEEVES) {
        if (spec.characterId && existingDefeated.includes(spec.characterId)) {
          mergedSleeves.add(spec.id);
        }
      }
      if (
        obj.activeSleeveId &&
        SLEEVE_CATALOG.some((s) => s.id === obj.activeSleeveId) &&
        isSleeveOwned(obj.activeSleeveId, Array.from(mergedSleeves))
      ) {
        return obj.activeSleeveId;
      }
      return STARTER_SLEEVE_ID;
    })(),
    sleeveUnlockRecords: (() => {
      const rawRecs =
        obj.sleeveUnlockRecords && typeof obj.sleeveUnlockRecords === 'object'
          ? (obj.sleeveUnlockRecords as Record<string, Partial<SleeveUnlockRecord>>)
          : {};
      const nextRecs: Record<string, SleeveUnlockRecord> = {};
      for (const [sid, rec] of Object.entries(rawRecs)) {
        if (!rec || typeof sid !== 'string') continue;
        nextRecs[sid] = {
          sleeveId: sid,
          characterId: typeof rec.characterId === 'string' ? rec.characterId : undefined,
          characterName: typeof rec.characterName === 'string' ? rec.characterName : undefined,
          unlockedAt:
            typeof rec.unlockedAt === 'number' && Number.isFinite(rec.unlockedAt) && rec.unlockedAt > 0
              ? rec.unlockedAt
              : preservedUpdatedAt,
          source:
            rec.source === 'character_victory' ||
            rec.source === 'retroactive_victory' ||
            rec.source === 'progression' ||
            rec.source === 'starter' ||
            rec.source === 'admin'
              ? rec.source
              : 'progression',
          matchId: typeof rec.matchId === 'string' ? rec.matchId : undefined,
        };
      }
      if (!nextRecs[STARTER_SLEEVE_ID]) {
        nextRecs[STARTER_SLEEVE_ID] = {
          sleeveId: STARTER_SLEEVE_ID,
          unlockedAt: preservedUpdatedAt,
          source: 'starter',
        };
      }
      // Retroactively record character victory unlock metadata for already-defeated characters
      for (const spec of CHARACTER_VICTORY_SLEEVES) {
        if (spec.characterId && existingDefeated.includes(spec.characterId) && !nextRecs[spec.id]) {
          nextRecs[spec.id] = {
            sleeveId: spec.id,
            characterId: spec.characterId,
            characterName: spec.characterName,
            unlockedAt: preservedUpdatedAt,
            source: 'retroactive_victory',
          };
        }
      }
      return nextRecs;
    })(),
    activePlaymatId: resolveEffectivePlaymatId(obj.activePlaymatId, {
      ...base,
      ...obj,
      unlockedCosmetics: migratedCosmetics,
      completedQuests: existingCompletedQuests,
      unlockedAchievements: existingAchievements,
    } as PlayerSaveState),
    dailyNpcInteractions: sanitizeNpcDailyInteractions(obj.dailyNpcInteractions),
    settings: {
      ...base.settings,
      ...(obj.settings ?? {}),
      musicEnabled: prevVersion < 3 ? true : (obj.settings?.musicEnabled ?? true),
    },
    stats: {
      ...base.stats,
      ...(obj.stats ?? {}),
      cardsCollectedUnique: Object.keys(migratedCollection).length,
      hardChallengeWins: obj.stats?.hardChallengeWins ?? 0,
    },
    mysteryAdventure: normalizeMysteryAdventureState(obj.mysteryAdventure),
  };

  // Preserve & backfill earned achievement timestamps and sanitize profile customization / privacy
  const rawAchDates =
    obj.achievementUnlockedAt && typeof obj.achievementUnlockedAt === 'object' ? obj.achievementUnlockedAt : {};
  const nextAchDates: Record<string, number> = {};
  for (const achId of merged.unlockedAchievements) {
    const rawTs = rawAchDates[achId];
    nextAchDates[achId] = typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 0 ? rawTs : preservedUpdatedAt;
  }
  merged.achievementUnlockedAt = nextAchDates;
  merged.privacy = normalizeSocialPrivacySettings(obj.privacy);
  merged.profileCustomization = normalizeProfileCustomization(obj.profileCustomization, merged);

  // Exact 24-hour rolling daily task synchronization & safe v1-v4 legacy migration
  const rawDailyState = obj.dailyTaskState;
  const parsedLegacyDateMs =
    typeof obj.dailyMissionsDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dailyMissionsDate)
      ? Date.parse(`${obj.dailyMissionsDate}T00:00:00Z`)
      : Number.NaN;
  const explicitlyBackdatedLegacyDate =
    Boolean(
      rawDailyState &&
        typeof rawDailyState.lastRefreshAt === 'number' &&
        Number.isFinite(parsedLegacyDateMs) &&
        rawDailyState.lastRefreshAt - parsedLegacyDateMs > 2 * DAILY_REFRESH_INTERVAL_MS
    );

  if (!rawDailyState || !Array.isArray(rawDailyState.activeTasks) || rawDailyState.activeTasks.length === 0) {
    // Migrating pre-v5 save: preserve today's active progress/claims; reset cleanly if from a past day
    if (objDailyDate !== todayStr) {
      merged.dailyMissionsDate = todayStr;
      merged.dailyMissionProgress = {};
      merged.dailyMissionsClaimed = [];
    }
    const migratedCycle = createInitialDailyTaskState(merged, nowMs, true);
    merged.dailyTaskState = migratedCycle;
    merged.dailyMissionsDate = getTodayDateString(migratedCycle.lastRefreshAt);
    return reconcileQuestProgressWithSave(merged).save;
  }

  if (explicitlyBackdatedLegacyDate) {
    // Explicit backdated legacy date migration (preserves backwards compatibility with legacy date-reset saves)
    merged.dailyMissionsDate = todayStr;
    merged.dailyMissionProgress = {};
    merged.dailyMissionsClaimed = [];
    merged.dailyTaskState = createInitialDailyTaskState(merged, nowMs, true);
    return reconcileQuestProgressWithSave(merged).save;
  }

  // Standard v5 save: STRICT exact 24-hour rolling cycle (immune to calendar midnight / timezone switches)
  return reconcileQuestProgressWithSave(syncDailyTaskCycle(merged, nowMs).save).save;
}

function getSafeLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadLocalSave(): { save: PlayerSaveState; recoveredFromError: string | null; isNewPlayer: boolean } {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return { save: createInitialSaveState(), recoveredFromError: null, isNewPlayer: true };
  }
  let rawStr: string | null = null;
  try {
    rawStr = storage.getItem(SAVE_STORAGE_KEY);
  } catch {
    return { save: createInitialSaveState(), recoveredFromError: null, isNewPlayer: true };
  }
  if (!rawStr) {
    return { save: createInitialSaveState(), recoveredFromError: null, isNewPlayer: true };
  }
  try {
    const parsed = JSON.parse(rawStr);
    return { save: validateAndMigrateSave(parsed), recoveredFromError: null, isNewPlayer: false };
  } catch (err) {
    try {
      const backupKey = `${SAVE_STORAGE_KEY}_corrupt_${Date.now()}`;
      storage.setItem(backupKey, rawStr);
    } catch {
      // Ignore backup write failures in restricted storage contexts
    }
    return {
      save: createInitialSaveState(),
      recoveredFromError: err instanceof Error ? err.message : 'Recovered from unreadable save data.',
      isNewPlayer: true,
    };
  }
}

export function persistLocalSave(save: PlayerSaveState): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  try {
    const updated: PlayerSaveState = {
      ...save,
      updatedAt: save.updatedAt || Date.now(),
      stats: {
        ...save.stats,
        cardsCollectedUnique: Object.keys(save.collection).length,
      },
    };
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(updated));
    return true;
  } catch {
    return false;
  }
}

export function loadCustomCardImages(): Record<string, CardImageOverride> {
  const storage = getSafeLocalStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(CUSTOM_IMAGES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<CardImageOverride>>;
    // Only return entries that currently have a directly renderable URL/dataUrl; Blob-backed entries load via IndexedDB in App startup
    const valid: Record<string, CardImageOverride> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.dataUrl === 'string' && v.dataUrl.length > 0) {
        valid[k] = v as CardImageOverride;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

export function saveCustomCardImages(images: Record<string, CardImageOverride>): boolean {
  if (typeof window === 'undefined') return false;
  void syncCustomArtworkState(images);
  return true;
}

export function loadAccountCachedSave(userId: string): PlayerSaveState | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${SAVE_STORAGE_KEY}_acct_${userId}`);
    if (!raw) return null;
    return validateAndMigrateSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function persistAccountCachedSave(userId: string, save: PlayerSaveState): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  try {
    const updated: PlayerSaveState = {
      ...save,
      updatedAt: save.updatedAt || Date.now(),
      stats: {
        ...save.stats,
        cardsCollectedUnique: Object.keys(save.collection).length,
      },
    };
    storage.setItem(`${SAVE_STORAGE_KEY}_acct_${userId}`, JSON.stringify(updated));
    return true;
  } catch {
    return false;
  }
}

export interface CloudSyncStatus {
  provider: 'server' | 'firebase' | 'dual' | 'local';
  configured: boolean;
  label: string;
}

export function getCloudSyncStatus(
  user?: { identifier: string; displayName: string } | null,
  firebaseAccount?: { email?: string | null; displayName?: string | null } | null
): CloudSyncStatus {
  if (user && firebaseAccount) {
    return {
      provider: 'dual',
      configured: true,
      label: `Synced (${user.identifier} + Google Cloud)`,
    };
  }
  if (user) {
    return {
      provider: 'server',
      configured: true,
      label: `Synced to Account (${user.identifier})`,
    };
  }
  if (firebaseAccount) {
    const labelTarget = firebaseAccount.email || firebaseAccount.displayName || 'Google Account';
    return {
      provider: 'firebase',
      configured: true,
      label: `Google Cloud Sync (${labelTarget})`,
    };
  }
  return {
    provider: 'local',
    configured: false,
    label: 'Guest Mode (Browser Save Only)',
  };
}
