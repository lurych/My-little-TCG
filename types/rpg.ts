import type { AIDifficulty, AIPersonality, MatchResult } from './game.ts';
import type { CardImageOverride, DeckList } from './card.ts';

export type PonyType = 'Earth Pony' | 'Pegasus' | 'Unicorn' | 'Alicorn';

export type ManeStyle = 'classic' | 'flowing' | 'spiky' | 'curled' | 'braided' | 'royal';
export type TailStyle = 'classic' | 'fluffy' | 'lightning' | 'curled' | 'ribbon';
export type CutieMarkId = 'harmony_star' | 'sunburst' | 'quill_scroll' | 'apple_crest' | 'lightning_cloud' | 'crystal_gem' | 'butterfly_heart' | 'moon_crescent';
export type CosmeticSlot = 'accessory' | 'outfit' | 'cape' | 'neckwear' | 'ornament' | 'mane' | 'tail' | 'skin';

export type ManeCosmeticId =
  | 'none'
  | 'mane_twilight_sparkle'
  | 'mane_fluttershy'
  | 'mane_pinkie_pie'
  | 'mane_applejack'
  | 'mane_rainbow_dash'
  | 'mane_rarity';

export type TailCosmeticId =
  | 'none'
  | 'tail_twilight_sparkle'
  | 'tail_fluttershy'
  | 'tail_pinkie_pie'
  | 'tail_applejack'
  | 'tail_rainbow_dash'
  | 'tail_rarity';

export type AccessoryId =
  | 'none'
  | 'glasses'
  | 'clover_beret'
  | 'bow_ribbon'
  | 'sun_straw_hat'
  | 'crystalline_circlet'
  | 'monocle_feather'
  | 'goggles'
  | 'explorer_hat'
  | 'wizard_hat'
  | 'crown_tiara'
  // Expanded Hats, Tiaras & Headwear
  | 'velvet_fascinator'
  | 'debutante_sunhat'
  | 'amore_heart_crown'
  | 'wonderbolt_helmet'
  | 'snowflake_earmuffs'
  | 'cider_baker_cap'
  | 'daisy_meadow_crown'
  | 'nightmare_moon_mask'
  | 'antler_leaf_wreath'
  | 'harmony_six_crown';

export type OutfitId =
  | 'none'
  | 'saddlebag'
  | 'adventure_cape'
  | 'floral_mantle'
  | 'gala_cape'
  | 'wonderbolt_vest'
  | 'starlight_cloak'
  | 'royal_regalia'
  | 'champion_cape'
  // Expanded Dresses, Gowns, Casual, Royal, Athletic & Seasonal Outfits
  | 'gingham_sundress'
  | 'maypole_ribbon_gown'
  | 'sapphire_bustle_gown'
  | 'carousel_diamond_gown'
  | 'celestia_solar_gown'
  | 'noble_gala_tailcoat'
  | 'gala_sovereign_gown'
  | 'crystal_prism_dress'
  | 'crystal_empress_gown'
  | 'wonderbolt_flightsuit'
  | 'spitfire_dress_uniform'
  | 'winter_fur_coat'
  | 'autumn_plaid_poncho'
  | 'spring_blossom_dress'
  | 'summer_beach_sarong'
  | 'solstice_equinox_gown'
  | 'sugarcube_confetti_dress'
  | 'equestria_parade_regalia'
  | 'zecora_botanist_tunic'
  | 'archmage_starlight_robes'
  | 'apple_denim_overalls'
  | 'golden_delicious_gown'
  | 'harmony_sixgem_gown'
  | 'cosmic_alicorn_gown';

export type CapeId =
  | 'none'
  | 'courier_satchel_drape'
  | 'couture_silk_stole'
  | 'royal_velvet_train'
  | 'aurora_ice_veil'
  | 'hearth_fur_mantle'
  | 'nightmare_bat_cape'
  | 'moonlit_potion_cloak'
  | 'cider_apron_cape'
  | 'prism_rainbow_shawl';

export type NeckwearId =
  | 'none'
  | 'picnic_checkered_scarf'
  | 'diamond_drop_necklace'
  | 'gilded_filigree_collar'
  | 'arctic_crystal_choker'
  | 'supersonic_flight_scarf'
  | 'hearth_knitted_scarf'
  | 'hearth_bell_collar'
  | 'country_plaid_bandana'
  | 'harmony_medallion_chain';

export type OrnamentId =
  | 'none'
  | 'friendship_charm_cuff'
  | 'pearl_hoof_cuffs'
  | 'royal_crest_drops'
  | 'diamond_wing_filigree'
  | 'aero_wing_guards'
  | 'rose_petal_corsage'
  | 'firefly_wing_clips'
  | 'zap_apple_tail_tie'
  | 'rainbow_wing_sparkles';

export type PonySkinId =
  | 'classic'
  | 'meadow_blossom'
  | 'sonic_prism'
  | 'everfree_nebula'
  | 'crystal_heart'
  | 'eclipse_astral'
  | 'solar_sovereign'
  | 'harmony_ascendant'
  | 'carousel_silk'
  | 'frost_aurora'
  | 'wonderbolt_supersonic';

export interface PonyAvatar {
  name: string;
  ponyType: PonyType;
  coatColor: string;
  maneColor: string;
  maneAccentColor: string;
  maneStyle: ManeStyle;
  tailStyle: TailStyle;
  eyeColor: string;
  freckles: boolean;
  blush: boolean;
  marking: 'none' | 'dappled' | 'star_blaze' | 'hoof_socks';
  cutieMark: CutieMarkId;
  accessory: AccessoryId;
  outfit: OutfitId;
  cape?: CapeId;
  neckwear?: NeckwearId;
  ornament?: OrnamentId;
  mane?: ManeCosmeticId;
  tail?: TailCosmeticId;
  skin?: PonySkinId;
  personality: 'Curious Scholar' | 'Bold Adventurer' | 'Warm Caregiver' | 'Joyful Spark' | 'Clever Strategist';
  backstory: string;
}

export interface SavedOutfitSlots {
  accessory: AccessoryId;
  outfit: OutfitId;
  cape: CapeId;
  neckwear: NeckwearId;
  ornament: OrnamentId;
  mane?: ManeCosmeticId;
  tail?: TailCosmeticId;
  skin: PonySkinId;
}

export interface SavedOutfit {
  id: string;
  name: string;
  slots: SavedOutfitSlots;
  createdAt: number;
  updatedAt: number;
}

export type RegionId =
  | 'heartlands'
  | 'canterlot'
  | 'upper_skyways'
  | 'wild_everfree'
  | 'frozen_north';

export type LocationId =
  | 'ponyville'
  | 'twilights_castle'
  | 'sugarcube_corner'
  | 'carousel_boutique'
  | 'sweet_apple_acres'
  | 'fluttershys_cottage'
  | 'canterlot'
  | 'cloudsdale'
  | 'everfree_forest'
  | 'crystal_empire'
  | 'rainbow_falls';

export interface WorldRegion {
  id: RegionId;
  name: string;
  /** Exact subtitle printed on the authoritative World Map (null if no separate italic subtitle is printed) */
  mapPrintedLabel: string | null;
  tagline: string;
  description: string;
  geographicalBoundaries: string;
  unlockChapter: number;
  unlockRequirementText: string;
  locationIds: LocationId[];
  primaryStoryChapter: number;
  accentColor: string;
  badgeX: number; // Percentage 0..100
  badgeY: number; // Percentage 0..100
}

export interface UnlabeledMapFeature {
  id: string;
  provisionalLabel: string;
  regionId: RegionId;
  mapX: number;
  mapY: number;
  lockIconX?: number;
  lockIconY?: number;
  visualDescription: string;
  reviewStatus: 'flagged_for_review';
  notes: string;
}

export interface PointOfInterest {
  id: string;
  name: string;
  description: string;
  loreEntry?: string;
  isHiddenDiscovery?: boolean;
  rewardBits?: number;
  rewardXp?: number;
  rewardCardId?: string;
  discoverFlag: string;
}

export interface WorldLocation {
  id: LocationId;
  name: string;
  regionId: RegionId;
  region: string;
  /** Exact printed banner label on the World Map artwork, or null when represented as a sub-location district */
  mapPrintedName: string | null;
  mapPlacement: 'primary_banner' | 'sublocation';
  parentLocationId?: LocationId;
  flaggedForReview?: boolean;
  reviewNote?: string;
  tagline: string;
  description: string;
  mapX: number; // Percentage 0..100 aligned to authoritative World Map image
  mapY: number; // Percentage 0..100 aligned to authoritative World Map image
  connectedLocationIds: LocationId[];
  routeLabels?: Partial<Record<LocationId, string>>;
  geographicalFeatures: string[];
  palette: {
    primary: string;
    secondary: string;
    skyTop: string;
    skyBottom: string;
  };
  unlockChapter: number;
  storyOrder?: number;
  unlockHint?: string;
  unlockCriteria?: {
    requiredChapter?: number;
    requiredDefeatedNpcId?: string;
    requiredLocationId?: LocationId;
  };
  npcIds: string[];
  pois: PointOfInterest[];
  duelOpponentId?: string;
  ambientChord: number[];
}

export interface DialogueChoice {
  text: string;
  nextNodeId: string;
  friendshipDelta?: number;
  storyFlag?: string;
  advanceQuestId?: string;
  unlockQuestId?: string;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  mood: 'warm' | 'excited' | 'thoughtful' | 'serious';
  text: string;
  minFriendship?: number;
  requiredQuestId?: string;
  choices?: DialogueChoice[];
  rewardBits?: number;
  rewardPacks?: number;
}

export interface NpcDailyTopic {
  id: string;
  prompt: string;
  reply: string;
  flavorNote?: string;
}

export interface NpcDailyInteractionRecord {
  npcId: string;
  lastInteractionAt: number;
  nextAvailableAt: number;
  totalDailyInteractions: number;
  lastTopicId?: string;
  lastKnownAuthorityAt?: number;
}

export interface NpcCharacter {
  id: string;
  name: string;
  title: string;
  homeLocation: LocationId;
  travelLocations?: LocationId[];
  ponyType: PonyType | 'Dragon' | 'Zebra' | 'Draconequus';
  coatColor: string;
  maneColor: string;
  accentColor: string;
  personality: string;
  bio?: string;
  portraitCardId?: string;
  portraitImageUrl?: string;
  portraitFocalX?: number;
  portraitFocalY?: number;
  portraitScale?: number;
  isCoreExplorerGuardian?: boolean;
  isOriginalCharacter?: boolean;
  unlockCondition?: 'defeat' | 'location' | 'quest';
  deckName: string;
  deckId: string;
  aiDifficulty: AIDifficulty;
  aiPersonality: AIPersonality;
  companionBonus: string;
  companionUnlockLevel: number;
  cardRewardAtLevel3: string;
  cardRewardAtLevel5: string;
  cardRewardPool?: string[];
  questIds?: string[];
  greetings: {
    default: string;
    highFriendship: string;
    chapter2?: string;
    chapter3?: string;
    chapter4?: string;
    postVictory?: string;
    postDefeat?: string;
  };
  dailyTopics?: NpcDailyTopic[];
  dialogueTree: Record<string, DialogueNode>;
}

export type QuestCategory = 'main' | 'side' | 'character' | 'exploration';
export type RewardTier = 'Standard' | 'Adventure' | 'Heroic' | 'Grand';
export type GuaranteedRarity = 'C' | 'U' | 'SR' | 'GR' | 'CR';

export interface QuestObjective {
  id: string;
  description: string;
  kind: 'visit_location' | 'talk_npc' | 'win_duel' | 'open_pack' | 'build_deck' | 'collect_cards' | 'discover_poi' | 'friendship_level';
  targetId: string;
  requiredCount: number;
}

export interface QuestUnlockRequirements {
  minChapter?: number;
  requiredQuestIds?: string[];
  requiredLocations?: LocationId[];
  requiredNpcId?: string;
  minFriendshipLevel?: number;
  requiredPoiIds?: string[];
}

export interface Quest {
  id: string;
  title: string;
  chapter: number;
  type: 'main' | 'side' | 'character' | 'daily';
  category?: QuestCategory;
  giverNpcId: string;
  locationId?: LocationId;
  /** Optional ordered multi-location stops for cross-region quests */
  routeLocationIds?: LocationId[];
  summary: string;
  storyBackground?: string;
  rewardTier?: RewardTier;
  guaranteedRarity?: GuaranteedRarity;
  autoClaimOnComplete?: boolean;
  unlockRequirements?: QuestUnlockRequirements;
  unlocksQuestIds?: string[];
  unlocksNpcIds?: string[];
  objectives: QuestObjective[];
  rewards: {
    xp: number;
    bits: number;
    packs?: number;
    packSetCode?: 'SD01' | 'BP01' | 'BP02' | 'BP03' | 'BP04';
    friendshipPoints?: number;
    cardIds?: string[];
    cardPoolNpcId?: string;
    cardPoolRarities?: string[];
    unlockCosmetic?: string;
    unlockLocation?: LocationId;
  };
}

export interface QuestRewardRecord {
  questId: string;
  questTitle: string;
  giverNpcId?: string;
  rewardTier: RewardTier;
  xp: number;
  bits: number;
  packs: number;
  packSetCode?: string;
  friendshipPoints: number;
  friendshipNpcId?: string;
  awardedCardIds: string[];
  unlockedQuestIds: string[];
  unlockedNpcIds: string[];
  cosmeticId?: string;
  claimedAt: number;
}

export interface PlayerFriend {
  id: string;
  displayName: string;
  friendCode?: string;
  favoriteDeckName?: string;
  note?: string;
  addedAt: number;
  lastPlayedAt?: number;
  source: 'manual' | 'recent_match' | 'invite';
}

export interface CampaignChapter {
  number: number;
  title: string;
  subtitle: string;
  synopsis: string;
  regionIds?: RegionId[];
  purpose?: string;
  unlockRequirementText?: string;
  nextChapterUnlockSummary?: string;
  questIds: string[]; // Main story quests required to complete this chapter
  sideQuestIds?: string[]; // Optional regional/character quests unlocked during this chapter
  bossNpcId: string;
  bossDeckName: string;
  completionRewardPacks: number;
  completionRewardSleeve: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  rewardBits: number;
  rewardPacks: number;
  rewardCosmetic?: string;
  linkedTitleId?: string;
  check: (save: PlayerSaveState) => boolean;
  progress?: (save: PlayerSaveState) => { current: number; target: number };
}

export type DailyTaskKind =
  | 'win_match'
  | 'play_match'
  | 'open_pack'
  | 'talk_npc'
  | 'visit_location'
  | 'discover_poi'
  | 'build_deck'
  | 'complete_quest'
  | 'friendship_gain';

export type DailyTaskCategory = 'combat' | 'exploration' | 'social' | 'collection' | 'progression';

export interface ActiveDailyTask {
  id: string;
  title: string;
  description: string;
  kind: DailyTaskKind;
  category: DailyTaskCategory;
  target: number;
  progress: number;
  rewardBits: number;
  rewardXp: number;
  claimed: boolean;
  claimedAt?: number;
  targetLocationId?: LocationId;
  targetNpcId?: string;
}

export interface DailyTaskCycleState {
  cycleId: string;
  lastRefreshAt: number; // Authoritative epoch ms when this 24h cycle began
  nextRefreshAt: number; // Exact lastRefreshAt + 86_400_000 ms
  activeTasks: ActiveDailyTask[];
  previousTaskIds: string[];
  totalDailyCompleted: number;
  lastKnownAuthorityAt?: number; // Monotonic guard preventing offline/client clock rollback resets
}

export interface TournamentBracketMatch {
  id: string;
  round: number;
  opponentName: string;
  opponentNpcId: string;
  difficulty: AIDifficulty;
  completed: boolean;
  won: boolean | null;
}

export interface ProfileCustomization {
  bannerId: string;
  frameId: string;
  titleId: string;
  bannerEffect: 'none' | 'shimmer' | 'sparkles' | 'aurora' | 'petals';
  bannerPattern: 'none' | 'starfield' | 'filigree' | 'diamonds' | 'waves';
  titlePlacement: 'below_name' | 'above_name' | 'badge';
  avatarPosition: 'left' | 'center' | 'right';
  featuredAchievementIds: string[];
  featuredCardIds: string[];
  featuredDeckId: string | null;
  bio?: string;
}

export interface SocialPrivacySettings {
  showOnlineStatus: boolean;
  profileVisibility: 'public' | 'friends' | 'private';
  allowFriendRequests: 'everyone' | 'none';
}

export interface SleeveUnlockRecord {
  sleeveId: string;
  characterId?: string;
  characterName?: string;
  unlockedAt: number;
  source: 'character_victory' | 'retroactive_victory' | 'progression' | 'starter' | 'admin';
  matchId?: string;
}

export interface PlayerSaveState {
  version: number;
  profileId: string;
  createdAt: number;
  updatedAt: number;
  tutorialCompleted: boolean;
  tutorialLessonsCompleted?: number[];
  avatarCreated: boolean;
  avatar: PonyAvatar;
  level: number;
  xp: number;
  bits: number; // In-game Harmony Bits earned strictly from gameplay
  unopenedPacks: Record<string, number>; // setCode -> count
  collection: Record<string, number>; // cardId -> owned count
  decks: DeckList[];
  activeDeckId: string;
  unlockedLocations: LocationId[];
  currentLocation: LocationId;
  discoveredRegions?: RegionId[];
  discoveredPois: string[];
  discoveredEasterEggs?: string[];
  unlockedLoreIds?: string[];
  friendship: Record<string, number>; // npcId -> points (0..1000, 100 per level)
  activeCompanionId: string | null;
  unlockedCosmetics: string[];
  savedOutfits?: SavedOutfit[];
  activeSavedOutfitId?: string | null;
  unlockedSleeves: string[];
  activeSleeveId: string;
  sleeveUnlockRecords?: Record<string, SleeveUnlockRecord>;
  activePlaymatId?: string;
  defeatedNpcIds: string[];
  metNpcIds?: string[];
  explorerCompleted: boolean;
  completedQuests: string[];
  acceptedQuests?: string[];
  claimedQuestRewards?: string[];
  claimedDialogueChoices?: string[];
  claimedRewardIds?: string[];
  processedMatchIds?: string[];
  lastTournamentClaimAt?: number;
  trackedQuestId?: string | null;
  questRewardHistory?: QuestRewardRecord[];
  questProgress: Record<string, Record<string, number>>; // questId -> objectiveId -> progress
  campaignChapter: number;
  campaignDifficulty: 'Story' | 'Normal' | 'Hard' | 'Expert';
  storyChoices: Record<string, string>;
  unlockedAchievements: string[];
  achievementUnlockedAt?: Record<string, number>;
  profileCustomization?: ProfileCustomization;
  privacy?: SocialPrivacySettings;
  dailyMissionsDate: string;
  dailyMissionProgress: Record<string, number>;
  dailyMissionsClaimed: string[];
  dailyTaskState?: DailyTaskCycleState;
  dailyNpcInteractions?: Record<string, NpcDailyInteractionRecord>;
  matchHistory: MatchResult[];
  playerFriends?: PlayerFriend[];
  settings: {
    masterVolume: number;
    sfxEnabled: boolean;
    musicEnabled: boolean;
    reducedMotion: boolean;
    showPlaceholdersLabel: boolean;
  };
  stats: {
    matchesPlayed: number;
    matchesWon: number;
    packsOpened: number;
    cardsCollectedUnique: number;
    hardChallengeWins?: number;
    onlineWins?: number;
    tournamentsWon?: number;
  };
  customCardImagesSyncedAt?: number;
  /**
   * Unified persistent state for the Mysteries of Equestria hub, hidden clues,
   * secret paths, optional high-stakes secret battles, and regional completion claims.
   * Nested under one optional top-level key to preserve backward compatibility and Firestore limits.
   */
  mysteryAdventure?: MysteryAdventureState;
}

// ============================================================================
// MYSTERY HUB, HIDDEN PATHS, SECRET BATTLES & REGION PROGRESSION GATES
// ============================================================================

export type SecretBattleDifficulty = 'Intermediate' | 'Advanced' | 'Expert';
export type SecretBattleTier = 1 | 2 | 3 | 4 | 5;

export interface MysteryClue {
  id: string;
  chainId: string;
  orderInChain: number;
  title: string;
  regionId: RegionId;
  /** How the player uncovers this clue */
  sourceType: 'mystery_hub' | 'poi' | 'easter_egg' | 'npc_talk' | 'quest_complete' | 'map_spot';
  /** Linked existing game ID (poiId, easterEggId, npcId, questId) if auto-triggered */
  sourceRefId?: string;
  /** Optional subtle map coordinates when discoverable directly on the map */
  mapX?: number;
  mapY?: number;
  /** Prerequisite clue or region before this clue becomes discoverable */
  requiredRegionId?: RegionId;
  requiredClueId?: string;
  hint: string;
  discoveryText: string;
  /** Secret path revealed once this clue's chain is completed */
  unlocksPathId?: string;
  rewardBits: number;
  rewardXp: number;
}

export interface SecretPath {
  id: string;
  name: string;
  subtitle: string;
  regionId: RegionId;
  /** Anchor coordinates on the 16:9 World Map artwork */
  mapX: number;
  mapY: number;
  /** Connected map location so a subtle secret trail can connect from it */
  fromLocationId: LocationId;
  /** Optional intermediate bend coordinates for the delicate dotted trail */
  viaX?: number;
  viaY?: number;
  themeColor: string;
  terrainTag: string;
  loreSummary: string;
  discoveryHint: string;
  /** Requirements to discover/reveal this hidden path */
  requiredRegionId: RegionId;
  requiredClueIds: string[];
  requiredLocationId?: LocationId;
  requiredQuestId?: string;
  requiredPrevChallengeId?: string;
  /** Secret battle hosted along this hidden path */
  challengeId: string;
}

export interface SecretBattleChallenge {
  id: string;
  pathId: string;
  regionId: RegionId;
  tier: SecretBattleTier;
  name: string;
  opponentName: string;
  opponentTitle: string;
  opponentArchetype: string;
  avatarBadge: string;
  portraitUrl?: string;
  difficulty: SecretBattleDifficulty;
  aiDifficulty: AIDifficulty;
  aiPersonality: 'Balanced' | 'Aggressive' | 'Defensive' | 'Control' | 'Synergy';
  /** Verified legal starter/boss Kayou deck spec ID */
  deckSpecId: string;
  deckName: string;
  /** Gameplay-only Harmony Bits staked on this battle (lost on defeat, returned on victory) */
  stakeBits: number;
  /** Exact number of Card Packs awarded upon first-time victory (always 5) */
  rewardPacks: 5;
  rewardPackSetCode: 'BP01' | 'BP02' | 'BP03' | 'BP04';
  rewardXp: number;
  firstClearCosmeticId?: string;
  firstClearTitleId?: string;
  firstClearJournalEntry: string;
  introQuote: string;
  victoryQuote: string;
  defeatQuote: string;
  battleLore: string;
  /** Prerequisites beyond discovering the path */
  requiredPathId: string;
  requiredRegionId: RegionId;
  requiredQuestId?: string;
  requiredPrevChallengeId?: string;
  requiredStoryComplete?: boolean;
}

export interface MysteryChapterObjective {
  id: string;
  label: string;
  kind: 'visit_hub' | 'discover_clue' | 'discover_path' | 'win_secret_battle' | 'unlock_region' | 'complete_quest';
  targetId?: string;
  requiredCount?: number;
}

export interface MysteryChapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  regionFocus: RegionId;
  summary: string;
  dialogueSpeaker: string;
  dialogueText: string;
  unlockRequirementText: string;
  requiredPrevChapterId?: string;
  requiredRegionId?: RegionId;
  objectives: MysteryChapterObjective[];
  rewards: {
    bits: number;
    xp: number;
    packs: number;
    packSetCode: 'BP01' | 'BP02' | 'BP03' | 'BP04';
    cosmeticId?: string;
    journalTitle: string;
  };
}

export interface ActiveSecretBattleStake {
  attemptId: string;
  challengeId: string;
  stakeBits: number;
  packSetCode: string;
  startedAt: number;
  isFirstClearEligible: boolean;
}

export interface SecretBattleRecord {
  challengeId: string;
  attempts: number;
  wins: number;
  losses: number;
  firstClearedAt?: number;
  fivePackBountyClaimed: boolean;
  totalBitsLost: number;
  bestTurnCount?: number;
}

export interface SecretBattleTransaction {
  id: string;
  attemptId: string;
  challengeId: string;
  kind: 'stake_locked' | 'victory_settled' | 'defeat_settled';
  bitsDelta: number;
  packsAwarded: number;
  packSetCode?: string;
  timestamp: number;
}

export interface SecretBattleOutcomeSummary {
  attemptId: string;
  challengeId: string;
  opponentName: string;
  won: boolean;
  stakeBits: number;
  bitsLost: number;
  bitsRefunded: number;
  packsAwarded: number;
  packSetCode: string;
  totalPacksInSetNow: number;
  firstClearBonus: boolean;
  xpAwarded: number;
  alreadySettled?: boolean;
  journalEntry?: string;
  unlockedCosmeticId?: string;
}

export interface MysteryAdventureState {
  hubVisited: boolean;
  hubVisitedAt?: number;
  discoveredClueIds: string[];
  discoveredPathIds: string[];
  completedMysteryChapterIds: string[];
  claimedMysteryChapterIds: string[];
  claimedRegionCompletionIds: RegionId[];
  activeSecretBattle: ActiveSecretBattleStake | null;
  settledSecretAttemptIds: string[];
  secretBattleRecords: Record<string, SecretBattleRecord>;
  secretTransactions: SecretBattleTransaction[];
  journalEntries: string[];
}

export interface RegionProgressionGate {
  regionId: RegionId;
  order: number;
  name: string;
  chapterNumber: number;
  requiredPrevRegionId?: RegionId;
  requiredEntryLocationId: LocationId;
  unlockSummary: string;
  requiredMainQuestIds: string[];
  requiredBossNpcIds: string[];
  requiredPoiIds: string[];
  requiredNpcTalkIds: string[];
  nextRegionUnlockName: string;
  completionReward: {
    bits: number;
    xp: number;
    packs: number;
    packSetCode: 'BP01' | 'BP02' | 'BP03' | 'BP04';
    title: string;
  };
}

export interface RegionCompletionReport {
  regionId: RegionId;
  name: string;
  chapterNumber: number;
  isRegionUnlocked: boolean;
  mainQuestsDone: number;
  mainQuestsTotal: number;
  battlesDone: number;
  battlesTotal: number;
  discoveriesDone: number;
  discoveriesTotal: number;
  npcsDone: number;
  npcsTotal: number;
  secretPathsFound: number;
  secretPathsTotal: number;
  secretBattlesWon: number;
  secretBattlesTotal: number;
  completionPercent: number;
  isComplete: boolean;
  rewardClaimed: boolean;
  remainingRequirements: string[];
  nextUnlockLabel: string;
  completionReward: RegionProgressionGate['completionReward'];
}

export interface LocationGateEvaluation {
  locationId: LocationId;
  isUnlocked: boolean;
  canUnlockNow: boolean;
  reasons: string[];
  nextStepHint: string;
}

export interface CustomImageStore {
  overrides: Record<string, CardImageOverride>;
}

export type AuthoritativeRewardAction =
  | { type: 'claim_quest'; questId: string }
  | { type: 'dialogue_choice'; npcId: string; fromNodeId?: string; choice: DialogueChoice; rewardBits?: number }
  | { type: 'daily_npc_interact'; npcId: string; topicId?: string }
  | { type: 'discover_poi'; poiId: string }
  | { type: 'claim_easter_egg'; easterEggId: string }
  | { type: 'claim_daily'; missionId: string }
  | { type: 'claim_tournament'; matchIds?: string[] }
  | { type: 'match_finished'; result: MatchResult; npcId?: string }
  | { type: 'purchase_cosmetic'; cosmeticId: string }
  | { type: 'visit_mystery_hub' }
  | { type: 'discover_mystery_clue'; clueId: string }
  | { type: 'discover_secret_path'; pathId: string }
  | { type: 'claim_mystery_chapter'; chapterId: string }
  | { type: 'claim_region_completion'; regionId: RegionId }
  | { type: 'start_secret_battle'; challengeId: string; attemptId: string }
  | {
      type: 'settle_secret_battle';
      challengeId: string;
      attemptId: string;
      won: boolean;
      turns: number;
      matchId: string;
    };


