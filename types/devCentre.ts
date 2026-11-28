import type {
  AuthoritativeCardType,
  CardArtworkMatchMethod,
  CardClassificationConflict,
  CardEffectEntry,
  CardSubtype,
} from './card.ts';
import type { TriggerExecutionRecord } from './game.ts';

export type DevSectionId =
  | 'cms-assets'
  | 'cosmetics'
  | 'character-sleeves'
  | 'cms-playmats'
  | 'cms-banners'
  | 'cms-world-map'
  | 'cms-storyline'
  | 'story-quests'
  | 'cms-npcs'
  | 'cms-unlockables'
  | 'card-database'
  | 'card-artwork-recovery'
  | 'cms-publishing'
  | 'cms-versions'
  | 'project-preservation'
  | 'validation-scanner'
  | 'story-diagnostics'
  | 'ability-lab'
  | 'match-simulator'
  | 'multiplayer-test'
  | 'multiplayer-admin'
  | 'economy-balance'
  | 'diagnostics'
  | 'backups'
  | 'import-history'
  | 'settings-security';

export type DevActionSafetyLevel = 'read-only' | 'isolated-test' | 'live-change' | 'destructive';

export interface DevCardOverride {
  cardId: string;
  /** Printed/display overrides — original printed values are ALWAYS preserved separately in cardDB */
  name?: string;
  rarity?: string;
  subtype?: CardSubtype;
  harmonyCost?: number;
  inspiration?: number;
  keywords?: string[];
  /** Explicit printed text override (for fixing typos in scraped source catalog) */
  printedTextOverride?: string;
  /** Structured ability / engine-rule override entries */
  structuredEffectsOverride?: CardEffectEntry[];
  storyEffect?: string;
  inspireEffect?: string;
  isEveryday?: boolean;
  /** Developer notes explaining why the override exists */
  devNotes?: string;
  updatedAt: number;
  updatedBy: string;
}

export interface DevCosmeticOverride {
  id: string;
  unlockHint?: string;
  bitsCost?: number;
  starterFree?: boolean;
  devNotes?: string;
  updatedAt: number;
}

export interface DevQuestOverride {
  questId: string;
  summary?: string;
  rewardBits?: number;
  rewardXp?: number;
  rewardPacks?: number;
  devNotes?: string;
  updatedAt: number;
}

export interface DevContentOverrides {
  cosmetics: Record<string, DevCosmeticOverride>;
  quests: Record<string, DevQuestOverride>;
  updatedAt: number;
}

export type DevBackupScope =
  | 'card_overrides'
  | 'content_overrides'
  | 'import_history'
  | 'full_dev_config'
  | 'accounts_snapshot';

export interface DevBackupRecord {
  id: string;
  scope: DevBackupScope;
  description: string;
  createdAt: number;
  createdBy: string;
  automatic: boolean;
  fileName: string;
  byteSize: number;
  sha256: string;
  itemCounts: {
    cardOverrides?: number;
    cosmeticOverrides?: number;
    questOverrides?: number;
    importEntries?: number;
    accounts?: number;
  };
}

export interface DevRestorePreview {
  backup: DevBackupRecord;
  integrityValid: boolean;
  willAffectPlayerSaves: boolean;
  summaryLines: string[];
  warnings: string[];
}

export interface DevAuditLogEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  category: 'auth' | 'cards' | 'content' | 'backup' | 'import' | 'multiplayer' | 'settings';
  safetyLevel: DevActionSafetyLevel;
  targetId?: string;
  summary: string;
  success: boolean;
}

export interface DevImportHistoryRecord {
  id: string;
  timestamp: number;
  assetType: 'card_artwork_batch' | 'card_artwork_single' | 'cosmetic_asset' | 'other';
  sourceLabel: string;
  actor: string;
  totalFiles: number;
  matchedCount: number;
  importedCount: number;
  replacedCount: number;
  failedCount: number;
  unmatchedCount: number;
  sampleFiles: Array<{
    fileName: string;
    cardId?: string;
    cardNumber?: string;
    status: 'imported' | 'replaced' | 'failed' | 'unmatched';
    reason?: string;
  }>;
  revertedAt?: number;
  notes?: string;
}

export interface DevAuthStatus {
  authenticated: boolean;
  authMode: 'env_passcode' | 'claimed_passcode' | 'unclaimed_first_run';
  requiresFirstRunSetup: boolean;
  actorLabel: string | null;
  expiresAt: number | null;
  liveStats: {
    activeRooms: number;
    activeSandboxRooms: number;
    cardOverridesCount: number;
    backupCount: number;
    auditEntriesCount: number;
  };
}

export type ValidationSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type ValidationCategory =
  | 'card_database'
  | 'card_mechanics'
  | 'story_progression'
  | 'cosmetics_unlockables'
  | 'game_systems';

export interface ValidationFinding {
  id: string;
  category: ValidationCategory;
  severity: ValidationSeverity;
  affectedSystem: string;
  itemId: string;
  itemLabel: string;
  title: string;
  explanation: string;
  suggestedFix: string;
}

export interface ValidationScanReport {
  scannedAt: number;
  durationMs: number;
  categoriesRun: ValidationCategory[];
  countsBySeverity: Record<ValidationSeverity, number>;
  findings: ValidationFinding[];
  metrics: {
    totalCardsScanned: number;
    cardsWithArtwork: number;
    cardsMissingArtwork: number;
    characterAbilitiesAudited: number;
    questsScanned: number;
    cosmeticsScanned: number;
    unlockablesScanned: number;
    runtimeErrorsLogged: number;
  };
}

export interface AbilityTraceStep {
  stepNumber: number;
  stage:
    | '1. Ability Detection'
    | '2. Trigger Detection'
    | '3. Timing Validation'
    | '4. Cost & Condition Check'
    | '5. Target Identification'
    | '6. Effect Execution'
    | '7. Board State Changes'
    | '8. Final Resolution Status';
  status: 'passed' | 'blocked' | 'skipped' | 'failed' | 'info';
  detail: string;
  data?: Record<string, string | number | boolean>;
}

export interface ExecutionPipelineStage {
  label: string;
  status: 'passed' | 'blocked' | 'skipped' | 'info';
  detail: string;
}

export interface AbilityTraceConfig {
  cardId: string;
  scenario:
    | 'auto_best'
    | 'play_character_appear'
    | 'appear_from_retirement'
    | 'appear_unmet_condition'
    | 'preplan_main_phase'
    | 'activated_main_phase'
    | 'farewell_retire'
    | 'passive_aura_check'
    | 'once_per_turn_recheck'
    | 'invalid_empty_board'
    | 'event_cast'
    | 'item_adorn';
  setupFlags: {
    hasHandCards: boolean;
    hasRetirementCards: boolean;
    hasRivalCharacters: boolean;
    hasTreats: boolean;
    hasPresents: boolean;
    hasFaceUpScenes: boolean;
    fillAllOwnLanes: boolean;
    markAlreadyActivatedThisTurn: boolean;
  };
}

export interface AbilityTraceResult {
  cardId: string;
  cardNumber: string;
  cardName: string;
  subtype: CardSubtype;
  authoritativeType?: AuthoritativeCardType;
  isPet?: boolean;
  traits?: string[];
  referencedKeywords?: string[];
  rawCatalogKeywords?: string[];
  rulesText?: string;
  subtext?: string;
  flavourText?: string;
  classificationConflicts?: CardClassificationConflict[];
  scenario: AbilityTraceConfig['scenario'];
  overallStatus: 'succeeded' | 'blocked_by_rule' | 'no_effect' | 'error';
  failureReason: string | null;
  steps: AbilityTraceStep[];
  executionPipeline?: ExecutionPipelineStage[];
  triggerHistory?: TriggerExecutionRecord[];
  boardDiff: string[];
  engineLogs: string[];
  durationMs: number;
}

export interface DevSandboxRoomSummary {
  sandboxId: string;
  createdAt: number;
  player0Name: string;
  player1Name: string;
  player0Connected: boolean;
  player1Connected: boolean;
  turnNumber: number;
  phase: string;
  activePlayerIndex: 0 | 1;
  winnerIndex: number | null;
  actionCount: number;
  lastSyncAt: number;
}

export interface DevSandboxInspection {
  summary: DevSandboxRoomSummary;
  authoritativeState: unknown;
  seat0View: unknown;
  seat1View: unknown;
  seat0LegalCount: number;
  seat1LegalCount: number;
  seat0SampleLegalActions: unknown[];
  seat1SampleLegalActions: unknown[];
  syncIntegrity: {
    ok: boolean;
    checks: Array<{ label: string; passed: boolean; detail: string }>;
  };
  eventLog: Array<{
    id: string;
    timestamp: number;
    kind: 'lifecycle' | 'action' | 'rejected' | 'network' | 'sync';
    seat: 0 | 1 | 'server';
    message: string;
  }>;
}

// ============================================================================
// GLOBAL CONTENT MANAGEMENT SYSTEM (CMS) — DRAFT, VALIDATE & IMPORT TO GAME
// ============================================================================

export type CmsAssetCategory =
  | 'card_artwork'
  | 'character_cosmetic'
  | 'dress_outfit'
  | 'accessory'
  | 'hairstyle'
  | 'character_portrait'
  | 'npc_portrait'
  | 'player_profile_image'
  | 'player_banner'
  | 'banner_background'
  | 'menu_background'
  | 'loading_screen'
  | 'location_background'
  | 'quest_artwork'
  | 'story_illustration'
  | 'playmat_artwork'
  | 'ui_icon'
  | 'other';

export type CmsAssetStatus = 'draft' | 'published' | 'archived';

export interface CmsAssetRecord {
  id: string;
  name: string;
  description: string;
  category: CmsAssetCategory;
  originalFileName: string;
  storedFileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  width: number;
  height: number;
  byteSize: number;
  sha256: string;
  status: CmsAssetStatus;
  assignedTargetType?: 'card' | 'cosmetic' | 'playmat' | 'banner' | 'npc' | 'quest' | 'chapter' | 'location' | 'unlockable' | 'screen';
  assignedTargetId?: string;
  /** Publicly accessible URL ONLY once published (or archived after prior publish) */
  publicUrl: string;
  /** Authenticated developer preview URL (works for both draft and published assets) */
  draftUrl: string;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
}

export interface CmsCardArtworkEntry {
  cardId: string;
  cardNumber: string;
  setCode: string;
  assetId: string;
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  byteSize: number;
  contentHash: string;
  width?: number;
  height?: number;
  orientation: 'portrait' | 'landscape';
  matchMethod: CardArtworkMatchMethod;
  matchConfidence: 'exact' | 'verified' | 'manual';
  verified: boolean;
  /** Public global URL (version/hash cache-busted) served to all players after IMPORT TO GAME */
  publicUrl: string;
  /** Authenticated developer draft preview URL before publish */
  draftUrl: string;
  status: 'draft' | 'published';
  publishedVersion?: number;
  archived?: boolean;
  updatedAt: number;
  updatedBy: string;
}

export type CmsCosmeticSlot =
  | 'outfit'
  | 'accessory'
  | 'cape'
  | 'neckwear'
  | 'ornament'
  | 'mane'
  | 'tail'
  | 'skin'
  | 'sleeve'
  | 'hairstyle';

export interface CmsCosmeticEntry {
  id: string;
  isCustom: boolean;
  label: string;
  description: string;
  slot: CmsCosmeticSlot;
  category: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  previewColor: string;
  secondaryColor: string;
  imageAssetId?: string;
  unlockHint: string;
  unlockSource: string;
  bitsCost: number;
  starterFree: boolean;
  available: boolean;
  archived: boolean;
  updatedAt: number;
}

export type CmsBannerTargetType =
  | 'player_banner'
  | 'banner_background'
  | 'main_menu_background'
  | 'interface_background'
  | 'loading_screen'
  | 'location_background';

export interface CmsBannerBackgroundEntry {
  id: string;
  isCustom: boolean;
  label: string;
  description: string;
  targetType: CmsBannerTargetType;
  locationId?: string;
  imageAssetId?: string;
  accentColor: string;
  gradientClass: string;
  objectFit: 'cover' | 'contain';
  objectPositionX: number;
  objectPositionY: number;
  aspectRatio: '16:9' | '3:1' | '4:3' | '1:1';
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  unlockHint: string;
  bitsCost: number;
  starterFree: boolean;
  active: boolean;
  archived: boolean;
  updatedAt: number;
}

export interface CmsPlaymatEntry {
  id: string;
  isCustom: boolean;
  name: string;
  theme: string;
  description: string;
  rarity: 'Starter' | 'Rare' | 'Epic' | 'Legendary';
  imageAssetId?: string;
  /** Optional direct bundled path for built-in playmats (e.g. /assets/aistudio/...) */
  artworkUrl?: string | null;
  objectPositionX: number;
  objectPositionY: number;
  accentColor: string;
  surfaceOverlayTint: string;
  unlockRuleType:
    | 'starter'
    | 'main_story'
    | 'side_quest'
    | 'event'
    | 'limited_event'
    | 'achievement'
    | 'milestone'
    | 'developer_grant'
    | 'bits';
  unlockHint: string;
  requiredChapter?: number;
  requiredQuestId?: string;
  requiredAchievementId?: string;
  requiredLevel?: number;
  requiredWins?: number;
  eventTag?: string;
  bitsCost: number;
  starterFree: boolean;
  available: boolean;
  archived: boolean;
  updatedAt: number;
}

export interface CmsStoryArcEntry {
  id: string;
  title: string;
  description: string;
  order: number;
  chapterNumbers: number[];
  archived: boolean;
  updatedAt: number;
}

export interface CmsStoryChapterEntry {
  number: number;
  arcId: string;
  isCustom: boolean;
  title: string;
  subtitle: string;
  synopsis: string;
  purpose: string;
  unlockRequirementText: string;
  nextChapterUnlockSummary: string;
  questIds: string[];
  sideQuestIds: string[];
  bossNpcId: string;
  bossDeckName: string;
  completionRewardPacks: number;
  completionRewardSleeve: string;
  illustrationAssetId?: string;
  order: number;
  archived: boolean;
  updatedAt: number;
}

export type CmsQuestGroup = 'main' | 'side' | 'daily' | 'npc' | 'repeatable' | 'event';

export interface CmsQuestObjectiveEntry {
  id: string;
  description: string;
  kind:
    | 'visit_location'
    | 'talk_npc'
    | 'win_duel'
    | 'open_pack'
    | 'build_deck'
    | 'collect_cards'
    | 'discover_poi'
    | 'friendship_level';
  targetId: string;
  requiredCount: number;
}

export interface CmsQuestEntry {
  id: string;
  isCustom: boolean;
  title: string;
  summary: string;
  storyBackground: string;
  chapter: number;
  questGroup: CmsQuestGroup;
  giverNpcId: string;
  locationId?: string;
  dialogueIntro?: string;
  dialogueComplete?: string;
  objectives: CmsQuestObjectiveEntry[];
  prerequisites: {
    minChapter?: number;
    requiredQuestIds?: string[];
    requiredLocations?: string[];
    requiredNpcId?: string;
    minFriendshipLevel?: number;
  };
  unlocksQuestIds: string[];
  unlocksNpcIds: string[];
  rewards: {
    xp: number;
    bits: number;
    packs?: number;
    packSetCode?: 'SD01' | 'BP01' | 'BP02' | 'BP03' | 'BP04';
    friendshipPoints?: number;
    unlockCosmetic?: string;
    unlockLocation?: string;
  };
  artworkAssetId?: string;
  order: number;
  available: boolean;
  archived: boolean;
  updatedAt: number;
}

export interface CmsNpcDialogueChoice {
  text: string;
  nextNodeId: string;
  friendshipDelta?: number;
  unlockQuestId?: string;
}

export interface CmsNpcDialogueNode {
  id: string;
  speaker: string;
  mood: 'warm' | 'excited' | 'thoughtful' | 'serious';
  text: string;
  rewardBits?: number;
  rewardPacks?: number;
  choices?: CmsNpcDialogueChoice[];
}

export interface CmsNpcEntry {
  id: string;
  isCustom: boolean;
  name: string;
  title: string;
  bio: string;
  personality: string;
  homeLocation: string;
  ponyType: 'Earth Pony' | 'Pegasus' | 'Unicorn' | 'Alicorn' | 'Dragon' | 'Zebra' | 'Draconequus';
  coatColor: string;
  maneColor: string;
  accentColor: string;
  portraitAssetId?: string;
  portraitCardId?: string;
  portraitImageUrl?: string;
  portraitFocalX?: number;
  portraitFocalY?: number;
  portraitScale?: number;
  deckName: string;
  deckId: string;
  aiDifficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  aiPersonality: 'Balanced' | 'Aggressive' | 'Defensive' | 'Control' | 'Synergy';
  companionBonus: string;
  questGiverBehavior: 'always' | 'story_gated' | 'friendship_gated' | 'disabled';
  assignedQuestIds: string[];
  greetings: {
    default: string;
    highFriendship: string;
    chapter2?: string;
  };
  dialogueTree: Record<string, CmsNpcDialogueNode>;
  archived: boolean;
  updatedAt: number;
}

export interface CmsUnlockableEntry {
  id: string;
  isCustom: boolean;
  targetId: string;
  targetCategory: 'cosmetic' | 'playmat' | 'banner' | 'title' | 'character' | 'location' | 'sleeve' | 'feature';
  label: string;
  description: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  unlockRuleType: 'starter' | 'quest' | 'level' | 'bits' | 'npc_defeat' | 'location' | 'achievement' | 'event';
  requirementText: string;
  bitsCost?: number;
  requiredLevel?: number;
  requiredQuestId?: string;
  previewAssetId?: string;
  available: boolean;
  archived: boolean;
  updatedAt: number;
}

export interface CmsWorldRegionEntry {
  id: string;
  isCustom: boolean;
  name: string;
  mapPrintedLabel?: string | null;
  tagline: string;
  description: string;
  geographicalBoundaries: string;
  unlockChapter: number;
  unlockRequirementText: string;
  locationIds: string[];
  primaryStoryChapter: number;
  accentColor: string;
  badgeX: number;
  badgeY: number;
  archived: boolean;
  updatedAt: number;
}

export interface CmsWorldLocationPoiEntry {
  id: string;
  name: string;
  description: string;
  loreEntry?: string;
  isHiddenDiscovery?: boolean;
  rewardBits?: number;
  rewardXp?: number;
  rewardCardId?: string;
}

export interface CmsWorldLocationEntry {
  id: string;
  isCustom: boolean;
  name: string;
  regionId: string;
  region: string;
  mapPrintedName?: string | null;
  mapPlacement: 'primary_banner' | 'sublocation';
  parentLocationId?: string;
  tagline: string;
  description: string;
  mapX: number;
  mapY: number;
  connectedLocationIds: string[];
  geographicalFeatures: string[];
  unlockChapter: number;
  storyOrder?: number;
  unlockHint?: string;
  npcIds: string[];
  pois: CmsWorldLocationPoiEntry[];
  duelOpponentId?: string;
  archived: boolean;
  updatedAt: number;
}

export interface CmsContentMap {
  cardArtworks?: Record<string, CmsCardArtworkEntry>;
  cosmetics: Record<string, CmsCosmeticEntry>;
  playmats: Record<string, CmsPlaymatEntry>;
  banners: Record<string, CmsBannerBackgroundEntry>;
  worldRegions?: Record<string, CmsWorldRegionEntry>;
  worldLocations?: Record<string, CmsWorldLocationEntry>;
  storyArcs: Record<string, CmsStoryArcEntry>;
  storyChapters: Record<string, CmsStoryChapterEntry>;
  quests: Record<string, CmsQuestEntry>;
  npcs: Record<string, CmsNpcEntry>;
  unlockables: Record<string, CmsUnlockableEntry>;
}

export interface CmsDraftBundle extends CmsContentMap {
  basePublishedVersion: number;
  updatedAt: number;
  updatedBy: string;
}

export interface CmsPublishedBundle extends CmsContentMap {
  version: number;
  publishedAt: number;
  publishedBy: string;
  releaseNotes: string;
  assets: Record<string, CmsAssetRecord>;
  rollbackFromVersion?: number;
}

export interface CmsValidationIssue {
  id: string;
  severity: 'blocking' | 'warning';
  section:
    | 'card_artwork'
    | 'assets'
    | 'cosmetics'
    | 'playmats'
    | 'banners'
    | 'world_map'
    | 'storyline'
    | 'quests'
    | 'npcs'
    | 'unlockables';
  itemId: string;
  itemLabel: string;
  title: string;
  message: string;
  fixHint: string;
}

export interface CmsValidationReport {
  valid: boolean;
  blockingCount: number;
  warningCount: number;
  issues: CmsValidationIssue[];
  checkedAt: number;
}

export interface CmsPublishDiffItem {
  section:
    | 'card_artwork'
    | 'assets'
    | 'cosmetics'
    | 'playmats'
    | 'banners'
    | 'world_map'
    | 'storyline'
    | 'quests'
    | 'npcs'
    | 'unlockables';
  changeType: 'added' | 'changed' | 'archived' | 'removed';
  itemId: string;
  label: string;
  detail: string;
}

export interface CmsPublishDiffSummary {
  hasChanges: boolean;
  addedCount: number;
  changedCount: number;
  archivedCount: number;
  removedCount: number;
  items: CmsPublishDiffItem[];
}

export interface CmsPublishVersionRecord {
  version: number;
  publishedAt: number;
  publishedBy: string;
  releaseNotes: string;
  rollbackFromVersion?: number;
  assetCount: number;
  sha256: string;
  diffSummary: {
    addedCount: number;
    changedCount: number;
    archivedCount: number;
    removedCount: number;
  };
}

export interface CmsDeveloperStateResponse {
  draft: CmsDraftBundle;
  publishedMeta: {
    version: number;
    publishedAt: number;
    publishedBy: string;
    releaseNotes: string;
    rollbackFromVersion?: number;
  };
  assets: CmsAssetRecord[];
  validation: CmsValidationReport;
  diff: CmsPublishDiffSummary;
  versions: CmsPublishVersionRecord[];
}

export type SharedArtworkCardSyncState =
  | 'published_global'
  | 'shared_draft_unpublished'
  | 'builtin_official'
  | 'broken_reference'
  | 'placeholder';

export interface SharedArtworkCardSyncRecord {
  cardId: string;
  cardNumber: string;
  cardName: string;
  setCode: string;
  state: SharedArtworkCardSyncState;
  assetId?: string;
  fileName?: string;
  publicUrl?: string;
  draftUrl?: string;
  byteSize?: number;
  contentHash?: string;
  publishedVersion?: number;
  cacheVersionTag?: string;
  cardReferenceValid?: boolean;
  mirrorFileExists?: boolean;
  diskFileExists: boolean;
  diskIntegrityOk: boolean;
  issueDetail?: string;
}

export interface SharedArtworkConflictRecord {
  kind: 'duplicate_card_target' | 'orphan_unknown_card' | 'missing_asset_record' | 'missing_disk_file' | 'hash_mismatch';
  cardId?: string;
  assetIds: string[];
  detail: string;
}

export interface SharedArtworkMirrorEnvironmentStatus {
  mirrorEnabled: boolean;
  mirrorManifestExists: boolean;
  mirrorVersion: number;
  mirroredAssetCount: number;
  runtimeServiceName: string | null;
  isSplitDevPreviewService: boolean;
  firebaseStorageConfigured: boolean;
}

export interface SharedCardArtworkSyncAuditReport {
  auditedAt: number;
  publishedVersion: number;
  publishedAt?: number;
  storageRoot: string;
  mirrorStatus?: SharedArtworkMirrorEnvironmentStatus;
  summary: {
    totalCards: number;
    cardsWithGlobalArtwork: number;
    cardsPublishedShared: number;
    cardsBuiltinOfficial: number;
    cardsWithUnpublishedDraft: number;
    cardsUsingPlaceholder: number;
    totalSharedStorageAssets: number;
    sharedAssetsVerifiedOnDisk: number;
    matchedToValidCardRecords: number;
    brokenOrInaccessibleCount: number;
    duplicateOrConflictingCount: number;
  };
  conflicts: SharedArtworkConflictRecord[];
  brokenCards: SharedArtworkCardSyncRecord[];
  sharedAndOfficialCards: SharedArtworkCardSyncRecord[];
}

export interface SharedArtworkLivePlayerCardCheck {
  cardId: string;
  cardNumber: string;
  cardName: string;
  assetId: string;
  publicUrl: string;
  stored: boolean;
  published: boolean;
  playerAccessible: boolean;
  cardReferenceValid: boolean;
  cacheVersion: string;
  mirrorReady: boolean;
  httpStatus: number;
  contentType: string;
  byteSize: number;
  cacheControl: string;
  etag: string;
  error?: string;
}

export interface SharedArtworkLivePlayerTestReport {
  testedAt: number;
  publishedVersion: number;
  publishedAt: number;
  publicEndpointsOk: {
    versionEndpoint: { ok: boolean; status: number; version?: number };
    publishedEndpoint: { ok: boolean; status: number; cardArtworkCount?: number };
    cardArtworkEndpoint: { ok: boolean; status: number; cardArtworkCount?: number };
  };
  draftSecurityCheck: {
    checkedDraftCount: number;
    allDraftsBlockedFromPublic: boolean;
    allDraftsRequireDevAuth: boolean;
    details: string[];
  };
  mirrorStatus: SharedArtworkMirrorEnvironmentStatus;
  summary: {
    totalPublishedCustomCards: number;
    playerAccessibleCount: number;
    failedCount: number;
    mirrorReadyCount: number;
  };
  cards: SharedArtworkLivePlayerCardCheck[];
}

// ---------------------------------------------------------------------------
// Permanent Project Preservation, Version Control & Safe Recovery Types
// ---------------------------------------------------------------------------

export type ProjectCheckpointKind =
  | 'baseline'
  | 'pre-change'
  | 'post-change'
  | 'manual'
  | 'safety-pre-restore';

export interface ProjectCheckpointRecord {
  id: string;
  versionNumber: number;
  label: string;
  kind: ProjectCheckpointKind;
  createdAt: number;
  createdBy: string;
  gitAvailable: boolean;
  gitCommitHash: string | null;
  gitTag: string | null;
  gitBranch: string | null;
  plannedSystems: string[];
  plannedFiles: string[];
  fileCount: number;
  totalBytes: number;
  manifestSha256: string;
  archiveSha256: string;
  archiveFileName: string;
  archiveByteSize: number;
  dataProtectionSummary: {
    accountsProtected: boolean;
    cmsAssetsProtected: boolean;
    publishedContentProtected: boolean;
    saveSchemaVersion: number;
  };
}

export interface ProjectCheckpointVerification {
  checkpointId: string;
  ok: boolean;
  archiveExists: boolean;
  archiveHashMatches: boolean;
  manifestHashMatches: boolean;
  fileCountMatches: boolean;
  gitCommitValid: boolean | null;
  checkedAt: number;
  issues: string[];
}

export interface ProjectFileDiffEntry {
  path: string;
  status: 'added' | 'modified' | 'removed';
  system: string;
  beforeBytes?: number;
  afterBytes?: number;
  beforeSha256?: string;
  afterSha256?: string;
}

export interface ProjectVersionComparison {
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  comparedAt: number;
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  unchangedCount: number;
  affectedSystems: string[];
  files: ProjectFileDiffEntry[];
}

export interface ProjectRestorePreview {
  checkpoint: ProjectCheckpointRecord;
  verification: ProjectCheckpointVerification;
  filesToRestore: ProjectFileDiffEntry[];
  filesToRemove: ProjectFileDiffEntry[];
  affectedSystems: string[];
  protectedLiveResources: string[];
  warnings: string[];
  canRestore: boolean;
}

export interface ProjectChangeLogEntry {
  id: string;
  timestamp: number;
  versionLabel: string;
  taskDescription: string;
  filesModified: string[];
  systemsAffected: string[];
  newFunctionality: string[];
  existingFunctionalityChanged: string[];
  databaseMigrations: string[];
  assetsAddedOrReplaced: string[];
  testsPerformed: string[];
  testResults: {
    passed: number;
    total: number;
    summary: string;
  };
  checkpointBeforeId: string | null;
  checkpointAfterId: string | null;
  gitCommitHash: string | null;
  status: 'completed' | 'in_progress' | 'failed' | 'rolled_back';
  actor: string;
}

export type PreservationDataBackupScope =
  | 'accounts_and_saves'
  | 'published_cms_and_assets'
  | 'full_data_and_assets';

export interface PreservationDataBackupRecord {
  id: string;
  scope: PreservationDataBackupScope;
  description: string;
  createdAt: number;
  createdBy: string;
  fileName: string;
  byteSize: number;
  sha256: string;
  saveSchemaVersion: number;
  counts: {
    playerAccounts: number;
    cmsPublishedVersion: number;
    cmsUploadedAssets: number;
    staticPublicAssets: number;
    cardOverrides: number;
  };
}

export interface ProjectInventorySummary {
  generatedAt: number;
  projectName: string;
  saveSchemaVersion: number;
  totalTrackedFiles: number;
  totalTrackedBytes: number;
  countsBySystem: Record<string, number>;
  sourceFiles: string[];
  publicAssetFiles: string[];
  documentationFiles: string[];
  implementedSystems: Array<{
    name: string;
    keyFiles: string[];
    regressionCoverage: string;
  }>;
  persistentStoragePaths: Array<{
    path: string;
    purpose: string;
    backupScope: string;
  }>;
}

export interface ProjectPreservationStatus {
  gitAvailable: boolean;
  gitInitialized: boolean;
  gitBranch: string | null;
  gitHeadCommit: string | null;
  gitDirtyFileCount: number;
  latestCheckpoint: ProjectCheckpointRecord | null;
  checkpointCount: number;
  changeLogCount: number;
  dataBackupCount: number;
  workingTreeDrift: {
    hasChangesSinceLatestCheckpoint: boolean;
    addedCount: number;
    modifiedCount: number;
    removedCount: number;
    affectedSystems: string[];
  };
  protectedDataStatus: {
    dataRoot: string;
    accountsFileExists: boolean;
    playerAccountCount: number;
    cmsPublishedVersion: number;
    cmsAssetCount: number;
    staticPublicAssetCount: number;
    saveSchemaVersion: number;
  };
  interruptedTaskWarning: string | null;
  rulebookExists: boolean;
  inventoryExists: boolean;
}



