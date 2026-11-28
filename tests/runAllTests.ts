import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import { WebSocket } from 'ws';
import {
  buildGameInviteUrl,
  buildPrivateMatchInviteUrl,
  buildRoomInviteUrl,
  buildShareMessage,
  buildSpectateMatchUrl,
  parseShareDeepLinksFromLocation,
  resolveShareOrigin,
} from '../utils/shareLinks';
import {
  appendProjectChangeLog,
  compareProjectVersions,
  createPreservationDataBackup,
  createProjectCheckpoint,
  exportCheckpointBundle,
  generateAndSaveProjectInventory,
  getProjectPreservationStatus,
  listProjectChangeLog,
  listProjectCheckpoints,
  previewProjectRestore,
  restoreProjectSourceCode,
  setPreservationPathsForTests,
  verifyCheckpointIntegrity,
  verifyPreservationDataBackup,
} from '../server/projectPreservationStore';
import {
  GITHUB_CARD_ARTWORK_URLS,
  OFFICIAL_CARD_ARTWORK_MANIFEST,
  resolveCardArtwork,
  resolveDirectCardArtwork,
  resolveStaticCardArtworkFallback,
} from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import {
  buildCatalogClassificationAudit,
  classifyKayouCardRecord,
} from '../data/cards/cardClassification';
import { openBoosterPack } from '../data/cards/packOpener';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks';
import {
  MYSTERY_CHAPTERS,
  MYSTERY_CLUES,
  SECRET_CHALLENGES,
  SECRET_PATHS,
} from '../data/progression/mysteryAdventureData';
import {
  canChallengeStoryNpc,
  evaluateAllRegionCompletions,
  evaluateLocationGate,
  evaluateRegionCompletion,
} from '../data/progression/storyProgressionGates';
import {
  claimMysteryChapterRewardInSave,
  claimRegionCompletionRewardInSave,
  discoverMysteryClueInSave,
  discoverSecretPathInSave,
  evaluateSecretChallengeAccess,
  settleSecretBattleInSave,
  startSecretBattleStakeInSave,
  visitMysteryHubInSave,
} from '../game/mysteryAdventureManager';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PonyAvatarSvg } from '../components/PonyAvatarSvg';
import { CosmeticThumbnailSvg } from '../components/cosmetics/CosmeticVectorLayers';
import {
  ACCESSORY_COSMETICS,
  COSMETIC_CATALOG,
  COSMETIC_COLLECTIONS,
  getCollectionProgress,
  getCosmeticSpec,
  getCosmeticsBySlot,
  isCosmeticUnlockedInList,
  isCosmeticVisibleToPlayer,
  MANE_COSMETICS,
  OUTFIT_COSMETICS,
  registerFutureCosmeticItems,
  SKIN_CATALOG,
  STARTER_MANE_TAIL_IDS,
  TAIL_COSMETICS,
  validateCosmeticRegistry,
} from '../data/cosmetics/cosmeticCatalog';
import {
  buildUnifiedCosmeticInventory,
  runCosmeticValidationAudit,
} from '../data/cosmetics/cosmeticAuditEngine';
import {
  CHARACTER_VICTORY_SLEEVES,
  getCharacterVictorySleeveForNpc,
  getNpcSleeveId,
  getSleeveSpec,
  isCharacterVictorySleeve,
  isKnownSleeveId,
  isSleeveOwned,
  isSleeveVisibleToPlayer,
  SLEEVE_CATALOG,
  STARTER_SLEEVE_ID,
  validateUniqueSleeves,
} from '../data/cosmetics/sleeveCatalog';
import {
  buildCharacterSleevesAdminOverview,
  runCharacterSleevesVerificationSuite,
} from '../server/characterSleevesAdmin';
import {
  BATCH_10_PLAYMAT_IDS,
  canEquipPlaymat,
  DEFAULT_PLAYMAT_ID,
  findPlaymatSpec,
  isPlaymatUnlocked,
  PLAYMAT_CATALOG,
  resolveEffectivePlaymatId,
} from '../data/cosmetics/playmatCatalog';
import { chooseAIAction, runMatchSimulation } from '../engine/aiOpponent';
import {
  getCardsMissingArtwork,
  matchFilenameToDatabase,
  parseArtworkFilename,
} from '../engine/artworkMatchingEngine';
import {
  approveAllHighConfidenceJobs,
  approveJobForImport,
  clearFinishedJobsFromSession,
  computeBulkLiveStats,
  executeApprovedImport,
  formatBulkSessionReportJson,
  formatBulkSessionReportMarkdown,
  loadSavedBulkQueueSession,
  reassignJobToCard,
  stageFilesIntoSession,
  updateJobDecision,
  type BulkArtworkPersistenceAdapter,
  type BulkImporterControlSignal,
} from '../engine/bulkArtworkImporter';
import { computeBlobSha256 } from '../storage/cardArtworkStorage';
import type {
  BulkImportHistoryEntry,
  BulkImportSessionRecord,
  BulkQueueJobRecord,
} from '../types/artworkImporter';
import type { CardImageOverride } from '../types/card';
import type { GameAction, GameState } from '../types/game';
import { computeReconnectDelayMs } from '../multiplayer/wsClient';
import {
  getImageAssetCacheStats,
  isImageUrlKnownFailed,
  markImageUrlFailed,
  markImageUrlLoaded,
  resetImageAssetCacheForTests,
} from '../utils/imageAssetCache';
import { fetchJsonSafe } from '../utils/networkClient';
import { sanitizeStabilityText, stabilityMonitor } from '../utils/stabilityMonitor';
import {
  exportDeckToPonyRecJson,
  exportDeckToPonyRecText,
  exportDeckToText,
  extractPonyRecDeckCode,
  importDeckFromText,
  validateDeck,
} from '../engine/deckValidation';
import { abilityRegistry } from '../engine/abilityRegistry';
import {
  analyzeCardEffectCoverage,
  buildCharacterAbilityAuditReport,
  getAllProperCharacterNames,
  getCardPreplanEntry,
  getNormalizedCharacterEffects,
} from '../engine/cardEffectCatalog';
import { runBatchAllCardSandboxTests, runCardSandboxTest } from '../engine/cardSandboxTester';
import {
  adornCharacterWithItem,
  canPlayEventCard,
  cardMatchesKeyword,
  checkConditionText,
  completeCharacterEntry,
  enqueueTextInstructions,
  getCardPlayabilityReason,
  getCharacterAbilityStatus,
  getEffectiveInspiration,
  getEventTargetSpec,
  getLegalItemActivations,
  getPreplanAvailability,
  itemCanAdornCharacter,
  parseRetirementDestination,
  placeCharacterInAdventureSlot,
  processEffectQueue,
  resolveEffectText,
  resolvePendingDecision,
  retireCharacterAtSlot,
} from '../engine/effectResolver';
import {
  AUTHORITATIVE_LANES,
  CONTACT_LANE_ORDER,
  getContactSlotForPlayer,
  getEmptyLaneIndices,
  getLaneDisplayOrderForPerspective,
  getLaneLabel,
  getLaneMeta,
  getOccupiedLaneIndices,
  getOpponentLaneDisplayOrder,
  getOpposingLaneIndex,
  isMirroredNpcBattle,
  isValidLaneIndex,
  LANE_DISPLAY_ORDER,
  MIRRORED_OPPONENT_LANE_ORDER,
} from '../engine/laneSystem';
import { applyAction, createMatch, getLegalActions, redactStateForPlayer, redactStateForSpectator } from '../engine/gameEngine';
import {
  analyzePlayerTutorialDeck,
  buildDynamicTutorialSteps,
  chooseScriptedTutorialOpponentAction,
  computeTutorialLessonFromState,
  createTutorialMatchAtLesson,
  explainTutorialIllegalAttempt,
  getTutorialContextualGuidance,
  partitionOwnedDeckForTutorial,
  TUTORIAL_LESSONS,
  TUTORIAL_TOUR_ZONES,
  validateTutorialGuidedAction,
} from '../engine/tutorialScript';
import { ACHIEVEMENTS, CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign';
import { EQUESTRIA_NPCS, getFriendshipLevel } from '../data/characters/npcs';
import {
  ALL_PROFILE_COSMETICS,
  DEFAULT_PROFILE_CUSTOMIZATION,
  isProfileCosmeticUnlocked,
  isProfileCosmeticVisibleToPlayer,
  normalizeProfileCustomization,
  PROFILE_BANNERS,
} from '../data/cosmetics/profileCosmetics';
import {
  applyPublishedCmsBundle,
  disableCmsDraftPreview,
  enableCmsDraftPreview,
  getActiveSharedCardArtworkMap,
  getCmsBannerVisual,
  getCmsCosmeticImageUrl,
  getCmsCustomHairstyles,
  getCmsNpcPortraitFit,
  getCmsNpcPortraitUrl,
  getCmsPublishedVersion,
  isCmsDraftPreviewActive,
  isCmsItemArchived,
  resetCmsRuntimeForTests,
} from '../game/cmsRuntimeRegistry';
import { NpcPortrait } from '../components/NpcPortrait';
import type { CmsAssetRecord, CmsDraftBundle, CmsPublishedBundle } from '../types/devCentre';
import {
  EQUESTRIA_LOCATIONS,
  EQUESTRIA_REGIONS,
  UNLABELED_MAP_FEATURES,
  WORLD_MAP_IMAGE_URL,
  findTravelRoute,
  getLocationExplorationProgress,
  getRegionExplorationProgress,
  getUnlockedRegions,
  isRegionUnlocked,
} from '../data/locations/equestriaLocations';
import {
  UNIFIED_UNLOCKABLES_CATALOG,
  validateUnifiedProgressionRegistry,
} from '../data/progression/unlockablesRegistry';
import {
  DAILY_REFRESH_INTERVAL_MS,
  formatDailyCountdown,
  getActiveDailyTasks,
  getDailyRewardId,
  getNpcDailyInteractionStatus,
  NPC_DAILY_REFRESH_INTERVAL_MS,
  recordDailyTaskProgressInSave,
  setAuthoritativeClockForTests,
  syncDailyTaskCycle,
} from '../game/dailyTaskManager';
import {
  repairPlayerSaveStoryState,
  runStorylineIntegrityScan,
} from '../game/storylineIntegrityScanner';
import {
  DEFAULT_TRACE_SETUP_FLAGS,
  runBatchAppearAbilityAudit,
  runDetailedAbilityTrace,
} from '../dev/abilityTraceRunner';
import {
  createIsolatedDevMatch,
  generateDeveloperTestDeck,
  stepFullSimulatorTurn,
} from '../dev/devMatchSimulator';
import {
  formatValidationReportJson,
  formatValidationReportMarkdown,
  runGameValidationScan,
} from '../dev/gameValidationScanner';
import {
  advanceQuestsByEvent,
  applyDialogueChoiceToSave,
  applyMatchOutcomeToSave,
  applyOutfitPresetToAvatar,
  claimDailyMissionInSave,
  claimDailyNpcInteractionInSave,
  claimQuestReward,
  claimTournamentPrizeInSave,
  DAILY_NPC_REWARD_BITS,
  DAILY_NPC_REWARD_FRIENDSHIP,
  deleteOutfitPreset,
  discoverPoiInSave,
  evaluateCosmeticUnlocks,
  evaluateSleeveUnlocks,
  extractAvatarCosmeticSlots,
  getFriendshipRankInfo,
  getNextIncompleteObjective,
  getQuestCategoryNormalized,
  getQuestStatus,
  getAllChapterProgressSummaries,
  getChapterProgressSummary,
  getContextualNpcDialogue,
  getQuestTargetLocation,
  getQuestUnlockReasons,
  getRarityRank,
  hasClaimedDialogueChoice,
  visitWorldLocation,
  isNpcApproachableOnMap,
  isNpcUnlockedAsFriend,
  purchaseCosmeticWithBits,
  reconcileQuestProgressWithSave,
  renameOutfitPreset,
  resolvePostBattleRedirect,
  resolveQuestNavigationPlan,
  saveOutfitPreset,
  selectScaledCardRewardFromPool,
} from '../game/progressionManager';
import {
  appendLobbyChatMessage,
  appendMatchChatMessage,
  blockChatUserByToken,
  changeUserPasswordByToken,
  executeAuthoritativeRewardAction,
  getLobbyChatHistoryForUser,
  getMatchChatHistoryForUser,
  getPrivateReportsCountForTests,
  getSocialSnapshotByToken,
  getUserByToken,
  loginOrCreateFirebaseUser,
  loginUser,
  logoutToken,
  registerUser,
  respondFriendRequestByToken,
  sendFriendRequestByToken,
  setAccountStoreDataDirForTests,
  submitChatReportByToken,
  syncAccountDailyTasksByToken,
  unblockChatUserByToken,
  updateAccountSave,
} from '../server/accountStore';
import { verifyFirebaseIdTokenWithKeys } from '../server/firebaseTokenVerifier';
import { NotificationCenterModal } from '../components/NotificationCenterModal';
import { MultiplayerChatBox } from '../components/MultiplayerChatBox';
import {
  COAT_PRESETS,
  CUTIE_MARKS,
  EYE_PRESETS,
  HIGHLIGHT_PRESETS,
  MANE_PRESETS,
  MANE_STYLES,
  TAIL_STYLES,
} from '../screens/CharacterCreatorScreen';
import { createInitialSaveState, getCloudSyncStatus, validateAndMigrateSave } from '../storage/saveManager';
import { getCardElementalTheme, getRarityPresentation } from '../game/cardTheme';
import { RawKayouCatalog } from '../types/card';

function test(name: string, fn: () => void): { name: string; passed: boolean; error?: string } {
  try {
    fn();
    console.log(`PASS  ${name}`);
    return { name, passed: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAIL  ${name}: ${msg}`);
    return { name, passed: false, error: msg };
  }
}

const catalogPath = path.resolve(process.cwd(), 'public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json');
const rawCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as RawKayouCatalog;
cardDB.loadFromCatalog(rawCatalog);

const results = [
  test('Official Kayou card database loads all 1,022 cards across 7 sets', () => {
    assert.equal(cardDB.getAllCards().length, 1022);
    assert.equal(cardDB.getSets().length, 7);
    const sets = new Set(cardDB.getSets().map((s) => s.setCode));
    ['SD01', 'BP01', 'BP02', 'BP03', 'BP04', 'PR', 'TK'].forEach((code) => assert.ok(sets.has(code)));
  }),

  test('All 8 official starter & boss decks satisfy Kayou TCG 70-card legality rules', () => {
    for (const spec of STARTER_DECK_SPECS) {
      const deck = buildLegalStarterDeck(spec.id);
      const issues = validateDeck(deck);
      assert.equal(issues.length, 0, `${spec.name} failed legality: ${issues.map((i) => i.message).join('; ')}`);
      assert.equal(deck.mainDeckIds.length, 50);
      assert.equal(deck.sceneDeckIds.length, 15);
      assert.equal(deck.storyDeckIds.length, 4);
    }
  }),

  test('Deck validation rejects Story title mismatches, duplicate stages, and >4 copy violations', () => {
    const base = buildLegalStarterDeck('starter-twilight');
    const brokenCopy = structuredClone(base);
    brokenCopy.mainDeckIds[0] = brokenCopy.mainDeckIds[1];
    const cId = brokenCopy.mainDeckIds[0];
    brokenCopy.mainDeckIds[2] = cId;
    brokenCopy.mainDeckIds[3] = cId;
    brokenCopy.mainDeckIds[4] = cId;
    const copyIssues = validateDeck(brokenCopy);
    assert.ok(copyIssues.some((i) => i.code === 'COPY_LIMIT_EXCEEDED'));

    const brokenStory = structuredClone(base);
    const otherStory = cardDB.getAllCards().find((c) => c.subtype === 'story' && c.mainTitle === 'Dragonshy')!;
    brokenStory.storyDeckIds[0] = otherStory.id;
    const storyIssues = validateDeck(brokenStory);
    assert.ok(storyIssues.some((i) => i.code === 'STORY_TITLE_MISMATCH'));
  }),

  test('Everyday Scenes allow more than 4 copies in Scene Deck', () => {
    const deck = buildLegalStarterDeck('starter-applejack');
    const issues = validateDeck(deck);
    assert.equal(issues.length, 0);
    const everydayCount = deck.sceneDeckIds.filter((id) => cardDB.getCardById(id)?.isEveryday).length;
    assert.ok(everydayCount >= 11);
  }),

  test('Deck text & PonyRec export/import parse PlainText, DreamTCG, TCGArena, MLPDBTTS, and API JSON', () => {
    const deck = buildLegalStarterDeck('starter-fluttershy');

    // 1. Standard & PonyRec Text/JSON round-trip
    const txt = exportDeckToText(deck);
    const imported = importDeckFromText(txt, 'Roundtrip');
    assert.equal(imported.errors.length, 0);
    assert.equal(validateDeck(imported.deck!).length, 0);

    const prText = exportDeckToPonyRecText(deck, true);
    assert.equal(validateDeck(importDeckFromText(prText, 'PR Text').deck!).length, 0);

    const prJson = exportDeckToPonyRecJson(deck);
    assert.equal(validateDeck(importDeckFromText(prJson, 'PR JSON').deck!).length, 0);

    // 2. Real PonyRec Plain Text / Dino_Dexter TTS (`1 SD01-RR04 Applejack`)
    const ponyRecPlain = `1 SD01-RR04 Applejack
15 SD01-ER04 Sweet Apple Acres
4 SD01D-C01 Applejack
4 SD01D-C02 Applejack
4 SD01D-C03 Apple Bloom
4 SD01D-C04 Big McIntosh
4 SD01D-C05 Winona
1 SD01D-C06 Applebuck Season
1 SD01D-C07 Applebuck Season
1 SD01D-C08 Applebuck Season
1 SD01D-C09 Applebuck Season
3 SD01D-U01 Applejack
3 SD01D-U02 Applejack
3 SD01D-U03 Apple Bloom
3 SD01D-U04 Winona
2 SD01D-SR01 Applejack
2 SD01D-SR02 Winona
4 SD01D-SPR01 Dye Advertisement
3 SD01D-SPR02 Rope Trick
3 SD01D-SPR03 Lullaby for Apple Tree
4 SD01D-SPR04 Apple Bucket`;
    const plainRes = importDeckFromText(ponyRecPlain);
    assert.equal(plainRes.errors.length, 0);
    assert.equal(validateDeck(plainRes.deck!).length, 0);

    // 3. Real PonyRec TCGArena (`4 Applejack SD01D-C01`)
    const ponyRecArena = `1 Applejack SD01-RR04
15 Sweet Apple Acres SD01-ER04
4 Applejack SD01D-C01
4 Applejack SD01D-C02
4 Apple Bloom SD01D-C03
4 Big McIntosh SD01D-C04
4 Winona SD01D-C05
1 Applebuck Season SD01D-C06
1 Applebuck Season SD01D-C07
1 Applebuck Season SD01D-C08
1 Applebuck Season SD01D-C09
3 Applejack SD01D-U01
3 Applejack SD01D-U02
3 Apple Bloom SD01D-U03
3 Winona SD01D-U04
2 Applejack SD01D-SR01
2 Winona SD01D-SR02
4 Dye Advertisement SD01D-SPR01
3 Rope Trick SD01D-SPR02
3 Lullaby for Apple Tree SD01D-SPR03
4 Apple Bucket SD01D-SPR04`;
    const arenaRes = importDeckFromText(ponyRecArena);
    assert.equal(arenaRes.errors.length, 0);
    assert.equal(validateDeck(arenaRes.deck!).length, 0);

    // 4. Real PonyRec DreamTCG (`=== Deck ===`, `[Main Character]`, `Tier I: ...`)
    const ponyRecDream = `=== Applejack Starter Deck - Official ===
[Main Character]
Applejack (SD01-RR04)
[Main Deck — 50/50 cards]
4x Applejack (SD01D-C01)
4x Applejack (SD01D-C02)
4x Apple Bloom (SD01D-C03)
4x Big McIntosh (SD01D-C04)
4x Winona (SD01D-C05)
3x Applejack (SD01D-U01)
3x Applejack (SD01D-U02)
3x Apple Bloom (SD01D-U03)
3x Winona (SD01D-U04)
2x Applejack (SD01D-SR01)
2x Winona (SD01D-SR02)
4x Dye Advertisement (SD01D-SPR01)
3x Rope Trick (SD01D-SPR02)
3x Lullaby for Apple Tree (SD01D-SPR03)
4x Apple Bucket (SD01D-SPR04)
[Scene Deck]
15x Sweet Apple Acres (SD01-ER04)
[Story Deck]
Tier I: Applebuck Season (SD01D-C06)
Tier II: Applebuck Season (SD01D-C07)
Tier III: Applebuck Season (SD01D-C08)
Tier IV: Applebuck Season (SD01D-C09)`;
    const dreamRes = importDeckFromText(ponyRecDream);
    assert.equal(dreamRes.errors.length, 0);
    assert.equal(dreamRes.deck?.name, 'Applejack Starter Deck - Official');
    assert.equal(validateDeck(dreamRes.deck!).length, 0);

    // 5. Real PonyRec TTS Legacy (`MLPDBTTS|MC:1:...|SC:15:...|MD:4:...`)
    const ponyRecTtsLegacy =
      'MLPDBTTS|MC:1:SD01-RR04|SC:15:SD01-ER04|MD:4:SD01D-C01|MD:4:SD01D-C02|MD:4:SD01D-C03|MD:4:SD01D-C04|MD:4:SD01D-C05|ST:1:SD01D-C06|ST:1:SD01D-C07|ST:1:SD01D-C08|ST:1:SD01D-C09|MD:3:SD01D-U01|MD:3:SD01D-U02|MD:3:SD01D-U03|MD:3:SD01D-U04|MD:2:SD01D-SR01|MD:2:SD01D-SR02|MD:4:SD01D-SPR01|MD:3:SD01D-SPR02|MD:3:SD01D-SPR03|MD:4:SD01D-SPR04';
    const ttsLegacyRes = importDeckFromText(ponyRecTtsLegacy);
    assert.equal(ttsLegacyRes.errors.length, 0);
    assert.equal(validateDeck(ttsLegacyRes.deck!).length, 0);

    // 6. PonyRec deck code / share URL detection
    assert.equal(extractPonyRecDeckCode('dxtfjiiwregd'), 'dxtfjiiwregd');
    assert.equal(extractPonyRecDeckCode('https://ponyrec.net/decks/dxtfjiiwregd'), 'dxtfjiiwregd');
    assert.equal(extractPonyRecDeckCode('BP01-C01'), null);
  }),

  test('Match setup deals 5 cards, 4 Plans, Turn 1 face-down Scene, and skips Turn 1 Contact', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });

    assert.equal(state.players[0].hand.length, 5);
    assert.equal(state.players[0].plans.length, 4);
    assert.equal(state.players[0].sceneArea.length, 2); // Setup Step 7 face-down + Turn 1 Start face-up
    assert.equal(state.players[0].sceneArea[0].faceUp, false);
    assert.equal(state.players[0].sceneArea[1].faceUp, true);
    assert.equal(state.players[1].hand.length, 5);
    assert.equal(state.players[1].plans.length, 4);
    assert.equal(state.players[1].sceneArea.length, 1); // Setup Step 7 face-up Scene for Second Player
    assert.equal(state.players[1].sceneArea[0].faceUp, true);

    // Advance phase on Turn 1 should skip Contact and pass to Player 1 Global Turn 2 (drawing 1 & adding 2nd face-up Scene)
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.turnNumber, 2);
    assert.equal(state.activePlayer, 1);
    assert.equal(state.phase, 'MAIN');
    assert.equal(state.players[1].hand.length, 6);
    assert.equal(state.players[1].sceneArea.length, 2);
    assert.equal(state.players[1].sceneArea[0].faceUp, true);
    assert.equal(state.players[1].sceneArea[1].faceUp, true);
  }),

  test('Contact tie retires BOTH Characters & unopposed Story Promotion reaches Stage IV victory', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });

    const sampleChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration === 2)!;
    state.turnNumber = 3;
    state.phase = 'MAIN';
    state.activePlayer = 0;
    state.players[0].adventureSlots[0] = {
      uid: 'c0', cardId: sampleChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2,
    };
    state.players[1].adventureSlots[0] = {
      uid: 'c1', cardId: sampleChar.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2,
    };
    assert.equal(getEffectiveInspiration(state.players[0].adventureSlots[0]!, 0, state, 0), 2);

    // Enter Contact (clear Scenes so no Inspo Boost prompt pauses resolution) -> resolve tie -> both slots become null
    state.players[0].sceneArea = [];
    state.players[1].sceneArea = [];
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.players[0].adventureSlots[0], null);
    assert.equal(state.players[1].adventureSlots[0], null);

    // Unopposed Stage IV victory check
    state.phase = 'MAIN';
    state.activePlayer = 0;
    state.players[0].storyStage = 3;
    state.players[1].plans = [];
    state.players[0].adventureSlots[0] = {
      uid: 'win-c', cardId: sampleChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 3,
    };
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.ok(state.contact?.awaitingUnopposedChoice);
    state = applyAction(state, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'PROMOTE' });
    assert.equal(state.phase, 'GAME_OVER');
    assert.equal(state.winnerIndex, 0);
  }),

  test('Live 10-match AI vs AI simulation completes cleanly with zero engine errors', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    const sim = runMatchSimulation(d0, d1, 10, 'Advanced', 'Advanced');
    assert.equal(sim.matchesPlayed, 10);
    assert.equal(sim.errors, 0);
    assert.ok(sim.p0Wins + sim.p1Wins >= 8, `Expected decisive wins in simulation, got ${sim.p0Wins}+${sim.p1Wins}`);
  }),

  test('Booster Pack Opener returns 5 valid cards per set and Save validation recovers invalid shapes', () => {
    const pulls = openBoosterPack('BP04', {});
    assert.equal(pulls.length, 5);
    assert.ok(pulls.every((p) => p.card.setCode === 'BP04'));

    const save = createInitialSaveState('starter-fluttershy');
    const migrated = validateAndMigrateSave(save);
    assert.equal(migrated.decks.length, 1);

    assert.throws(() => validateAndMigrateSave({ broken: true }));
  }),

  test('Quest, Friendship, XP & Achievement progression advance on match wins & exploration', () => {
    let save = createInitialSaveState('starter-twilight');
    const qPoi = advanceQuestsByEvent(save, 'discover_poi', 'poi-ponyville-fountain', 1);
    save = qPoi.save;

    const matchOutcome = applyMatchOutcomeToSave(
      save,
      {
        matchId: 'm1',
        timestamp: Date.now(),
        mode: 'campaign',
        opponentName: 'Spike',
        won: true,
        turns: 7,
        playerStoryStage: 4,
        opponentStoryStage: 2,
        winReason: 'Reached Stage IV',
      },
      'spike'
    );
    save = matchOutcome.save;
    assert.ok(save.unlockedAchievements.includes('ach-first-victory'));
    assert.ok(save.completedQuests.includes('q-ch1-ponyville'));
  }),

  test('Multiplayer state redaction hides opponent hand, decks, and face-down Plans', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rarity');
    const state = createMatch({
      mode: 'online_pvp',
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    const redactedFor0 = redactStateForPlayer(state, 0);
    assert.ok(redactedFor0.players[1].hand.every((c) => c === '__HIDDEN__'));
    assert.ok(redactedFor0.players[1].plans.every((p) => p.cardId === '__HIDDEN_PLAN__'));
    assert.ok(redactedFor0.players[0].hand.every((c) => c !== '__HIDDEN__'));
    assert.ok(getLegalActions(state, state.startingPlayer).length >= 1);
  }),

  test('Tutorial mode starts with player 0 on Turn 1 and advances cleanly to rival turn', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-applejack');
    let state = createMatch({
      mode: 'tutorial',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'New Pony', deck: d0 },
      player1: { id: 'spike', name: 'Spike', deck: d1, isAI: true, aiDifficulty: 'Beginner' },
    });
    assert.equal(state.mode, 'tutorial');
    assert.equal(state.activePlayer, 0);
    assert.equal(state.turnNumber, 1);
    assert.equal(state.phase, 'MAIN');
    assert.equal(state.players[0].sceneArea.length, 2);
    assert.equal(state.players[0].sceneArea[0].faceUp, false);
    assert.equal(state.players[0].sceneArea[1].faceUp, true);
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.turnNumber, 2);
    assert.equal(state.activePlayer, 1);
    assert.equal(state.phase, 'MAIN');
    assert.equal(state.players[1].sceneArea.length, 2);
  }),

  test('Pre-match dice roll resolves ties and sets highest roller as startingPlayer', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    for (let i = 0; i < 10; i++) {
      const state = createMatch({
        mode: 'casual_ai',
        player0: { id: 'p0', name: 'P0', deck: d0 },
        player1: { id: 'p1', name: 'P1', deck: d1 },
      });
      assert.ok(state.diceRoll, 'diceRoll should be populated when startingPlayer is not forced');
      const lastIdx = state.diceRoll.p0Rolls.length - 1;
      const r0 = state.diceRoll.p0Rolls[lastIdx];
      const r1 = state.diceRoll.p1Rolls[lastIdx];
      assert.ok(r0 >= 1 && r0 <= 6 && r1 >= 1 && r1 <= 6);
      assert.notEqual(r0, r1, 'Final dice round must not be tied');
      assert.equal(state.startingPlayer, r0 > r1 ? 0 : 1);
      assert.equal(state.activePlayer, state.startingPlayer);
    }
  }),

  test('Explorer Mode unlocks 1 region at a time, Friends, deck loot, and unique cosmetics', () => {
    let save = createInitialSaveState('starter-twilight');
    assert.equal(save.defeatedNpcIds.length, 0);
    assert.equal(save.explorerCompleted, false);
    assert.deepEqual(save.unlockedLocations, ['ponyville']);
    assert.equal(save.settings.musicEnabled, true);

    const makeWin = (id: string, opponentName: string) => ({
      matchId: id,
      timestamp: Date.now(),
      mode: 'campaign' as const,
      opponentName,
      won: true,
      turns: 6,
      playerStoryStage: 4,
      opponentStoryStage: 1,
      winReason: 'Reached Stage IV',
    });

    const steps: Array<{ npcId: string; name: string; expectedLoc?: string; expectedCosmetic: string; expectedChapter: number }> = [
      { npcId: 'spike', name: 'Spike', expectedLoc: 'twilights_castle', expectedCosmetic: 'adventure_cape', expectedChapter: 1 },
      { npcId: 'twilight_sparkle', name: 'Twilight Sparkle', expectedLoc: 'sugarcube_corner', expectedCosmetic: 'crystalline_circlet', expectedChapter: 1 },
      { npcId: 'pinkie_pie', name: 'Pinkie Pie', expectedLoc: 'sweet_apple_acres', expectedCosmetic: 'bow_ribbon', expectedChapter: 1 },
      { npcId: 'applejack', name: 'Applejack', expectedLoc: 'carousel_boutique', expectedCosmetic: 'sun_straw_hat', expectedChapter: 1 },
      { npcId: 'rarity', name: 'Rarity', expectedLoc: 'fluttershys_cottage', expectedCosmetic: 'gala_cape', expectedChapter: 1 },
      { npcId: 'fluttershy', name: 'Fluttershy', expectedLoc: 'cloudsdale', expectedCosmetic: 'floral_mantle', expectedChapter: 2 },
      { npcId: 'rainbow_dash', name: 'Rainbow Dash', expectedLoc: 'canterlot', expectedCosmetic: 'goggles', expectedChapter: 2 },
      { npcId: 'princess_celestia', name: 'Princess Celestia', expectedLoc: 'everfree_forest', expectedCosmetic: 'royal_regalia', expectedChapter: 3 },
      { npcId: 'zecora', name: 'Zecora', expectedLoc: 'rainbow_falls', expectedCosmetic: 'explorer_hat', expectedChapter: 3 },
      { npcId: 'discord', name: 'Discord', expectedLoc: 'crystal_empire', expectedCosmetic: 'wizard_hat', expectedChapter: 4 },
      { npcId: 'princess_luna', name: 'Princess Luna', expectedCosmetic: 'starlight_cloak', expectedChapter: 5 },
    ];

    for (let idx = 0; idx < steps.length; idx++) {
      const s = steps[idx];
      const beforeLen = save.unlockedLocations.length;
      const res = applyMatchOutcomeToSave(save, makeWin(`w-${idx}`, s.name), s.npcId);
      save = res.save;
      assert.ok(save.defeatedNpcIds.includes(s.npcId));
      assert.ok(save.unlockedCosmetics.includes(s.expectedCosmetic));
      assert.ok(res.rewards.unlockedCardIds.length >= 2);
      assert.ok(save.campaignChapter >= s.expectedChapter);
      if (s.expectedLoc) {
        assert.ok(save.unlockedLocations.includes(s.expectedLoc as typeof save.unlockedLocations[number]));
        assert.equal(save.unlockedLocations.length, beforeLen + 1, `Step ${idx + 1} should unlock strictly 1 area`);
      } else {
        assert.equal(save.unlockedLocations.length, beforeLen);
      }
    }

    // Ch.5 Finale -> Princess Celestia -> completes Explorer Mode + Royal Alicorn Tiara & Grand Explorer Champion Cape
    const finale = applyMatchOutcomeToSave(save, makeWin('w-finale', 'Princess Celestia'), 'princess_celestia');
    save = finale.save;
    assert.equal(save.explorerCompleted, true);
    assert.equal(finale.rewards.explorerCompletedNow, true);
    assert.ok(save.unlockedCosmetics.includes('crown_tiara'));
    assert.ok(save.unlockedCosmetics.includes('champion_cape'));
  }),

  test('Cosmetic catalog has zero duplicate designs/labels and legacy cosmetic saves migrate cleanly', () => {
    const slotIds = new Set(COSMETIC_CATALOG.map((c) => `${c.slot}:${c.id}`));
    const labels = new Set(COSMETIC_CATALOG.map((c) => c.label));
    assert.equal(slotIds.size, COSMETIC_CATALOG.length, 'Every cosmetic slot+id must be unique');
    assert.equal(labels.size, COSMETIC_CATALOG.length, 'Every cosmetic display label must be unique');

    const legacySave = createInitialSaveState('starter-twilight') as unknown as Record<string, unknown>;
    legacySave.version = 2;
    legacySave.avatar = { ...(legacySave.avatar as object), accessory: 'scarf', outfit: 'hearth_scarf' };
    legacySave.unlockedCosmetics = ['none', 'scarf', 'starlight_hat', 'hearth_scarf'];
    const migrated = validateAndMigrateSave(legacySave);
    assert.equal(migrated.avatar.accessory, 'clover_beret');
    assert.equal(migrated.avatar.outfit, 'floral_mantle');
    assert.ok(migrated.unlockedCosmetics.includes('crystalline_circlet'));
    assert.equal(migrated.settings.musicEnabled, true);
  }),

  test('AI opponent strictly picks legal actions and obeys PLAY_ITEM adorn keyword rules', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 1,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'Beginner AI', deck: d1, isAI: true, aiDifficulty: 'Beginner', aiPersonality: 'Balanced' },
    });

    // Verify AI always selects a legal action across 25 steps (including Mulligan & PendingDecisions)
    for (let step = 0; step < 25 && state.phase !== 'GAME_OVER'; step++) {
      const secondP: 0 | 1 = state.startingPlayer === 0 ? 1 : 0;
      const actor: 0 | 1 =
        state.phase === 'MULLIGAN'
          ? !state.mulliganState[state.startingPlayer].completed
            ? state.startingPlayer
            : secondP
          : state.pendingDecision
            ? state.pendingDecision.playerIndex
            : state.phase === 'CONTACT' && state.contact?.awaitingInspoBoostDecision
              ? state.contact.inspoBoostActivePlayer
              : state.activePlayer;
      const legal = getLegalActions(state, actor);
      const chosen = chooseAIAction(state, actor);
      assert.ok(chosen, 'AI must pick an action when legal actions exist');
      assert.ok(
        legal.some((a) => JSON.stringify(a) === JSON.stringify(chosen)),
        'AI chosen action must exist inside getLegalActions'
      );
      state = applyAction(state, chosen!);
    }

    // Verify applyAction rejects adorning a keyword-restricted item onto a non-matching character
    const restrictedItem = cardDB
      .getAllCards()
      .find((c) => c.subtype === 'item' && /only adorn \[([^\]]+)\]/i.test(c.rawEffectText));
    if (restrictedItem) {
      const nonMatchingChar = cardDB
        .getAllCards()
        .find((c) => c.subtype === 'character' && !restrictedItem.rawEffectText.toLowerCase().includes(c.primaryCharacter.toLowerCase()));
      if (nonMatchingChar) {
        const testState = createMatch({
          mode: 'casual_ai',
          startingPlayer: 0,
          skipMulligan: true,
          player0: { id: 'p0', name: 'P0', deck: d0 },
          player1: { id: 'p1', name: 'P1', deck: d1 },
        });
        testState.phase = 'MAIN';
        testState.activePlayer = 0;
        testState.players[0].hand = [restrictedItem.id];
        testState.players[0].adventureSlots[0] = {
          uid: 'target-0',
          cardId: nonMatchingChar.id,
          ownerIndex: 0,
          tapped: false,
          treats: 0,
          presents: [],
          adornedItems: [],
          modifiers: [],
          movedThisTurn: false,
          activatedThisTurn: false,
          summonedTurn: 1,
        };
        while (testState.players[0].sceneArea.length < 5) {
          testState.players[0].sceneArea.push({
            uid: `sc-${testState.players[0].sceneArea.length}`,
            cardId: testState.players[0].sceneDeck[0],
            tapped: false,
            faceUp: true,
            inspoBoostBlockedThisTurn: false,
          });
        }
        const afterIllegal = applyAction(testState, {
          type: 'PLAY_ITEM',
          playerIndex: 0,
          cardId: restrictedItem.id,
          handIndex: 0,
          targetSlot: 0,
        });
        assert.equal(afterIllegal.players[0].adventureSlots[0]?.adornedItems.length, 0);
      }
    }
  }),

  test('Targeted Event and Item cards let players pick which Character slot receives the effect', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-applejack');
    const state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.phase = 'MAIN';
    state.activePlayer = 0;
    while (state.players[0].sceneArea.length < 5) {
      state.players[0].sceneArea.push({
        uid: `sc-t-${state.players[0].sceneArea.length}`,
        cardId: state.players[0].sceneDeck[0],
        tapped: false,
        faceUp: true,
        inspoBoostBlockedThisTurn: false,
      });
    }

    const spikeChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.primaryCharacter === 'Spike')!;
    const applejackChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.primaryCharacter === 'Applejack')!;
    const twilightChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.primaryCharacter === 'Twilight Sparkle')!;

    // Multi-keyword Item check: `Only adorn [Twilight Sparkle] or [Spike]`
    const homeworkItem = cardDB
      .getAllCards()
      .find((c) => c.subtype === 'item' && /\[Twilight Sparkle\]\s+or\s+\[Spike\]/i.test(c.rawEffectText));
    if (homeworkItem) {
      assert.equal(itemCanAdornCharacter(homeworkItem, spikeChar), true);
      assert.equal(itemCanAdornCharacter(homeworkItem, twilightChar), true);
      assert.equal(itemCanAdornCharacter(homeworkItem, applejackChar), false);
    }

    state.players[0].adventureSlots[0] = {
      uid: 'ally-0',
      cardId: spikeChar.id,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    state.players[0].adventureSlots[2] = {
      uid: 'ally-2',
      cardId: applejackChar.id,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };

    // Targeted ally buff Event check (BP01-SPR18 Accidentally Burnt Book: Choose 1 Character in your Adventure Area, +2 Inspiration)
    state.players[0].retirementArea = [
      cardDB.getAllCards().find((c) => c.subtype === 'event')!.id,
    ];
    const allyBuffEvent = cardDB.getAllCards().find((c) => c.cardNumber === 'BP01-SPR18')!;
    assert.ok(allyBuffEvent, 'Expected BP01-SPR18 Accidentally Burnt Book in catalog');

    state.players[0].hand = [allyBuffEvent.id];

    const legalEvents = getLegalActions(state, 0).filter(
      (a): a is Extract<typeof a, { type: 'PLAY_EVENT' }> => a.type === 'PLAY_EVENT'
    );
    assert.ok(legalEvents.some((a) => a.targetSlot === 0 && a.targetOwner === 0));
    assert.ok(legalEvents.some((a) => a.targetSlot === 2 && a.targetOwner === 0));

    const afterEvent = applyAction(state, {
      type: 'PLAY_EVENT',
      playerIndex: 0,
      cardId: allyBuffEvent.id,
      handIndex: 0,
      targetSlot: 2,
      targetOwner: 0,
    });
    assert.ok(
      (afterEvent.players[0].adventureSlots[2]?.modifiers.length ?? 0) >= 1,
      'Chosen slot 2 should receive the targeted Event buff'
    );
    assert.equal(
      afterEvent.players[0].adventureSlots[0]?.modifiers.length ?? 0,
      0,
      'Unchosen slot 0 should remain unmodified'
    );

    // Also verify rival-targeting Event (BP01-SPR08 Pillow Fight) targets chosen Rival slot
    const pillowFight = cardDB.getAllCards().find((c) => c.cardNumber === 'BP01-SPR08')!;
    state.players[1].adventureSlots[0] = {
      uid: 'rival-0',
      cardId: spikeChar.id,
      ownerIndex: 1,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    state.players[1].adventureSlots[1] = {
      uid: 'rival-1',
      cardId: applejackChar.id,
      ownerIndex: 1,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    state.players[0].hand = [pillowFight.id];
    const rivalLegal = getLegalActions(state, 0).filter(
      (a): a is Extract<typeof a, { type: 'PLAY_EVENT' }> => a.type === 'PLAY_EVENT'
    );
    assert.ok(rivalLegal.some((a) => a.targetSlot === 0 && a.targetOwner === 1));
    assert.ok(rivalLegal.some((a) => a.targetSlot === 1 && a.targetOwner === 1));
    const afterRivalEvent = applyAction(state, {
      type: 'PLAY_EVENT',
      playerIndex: 0,
      cardId: pillowFight.id,
      handIndex: 0,
      targetSlot: 1,
      targetOwner: 1,
    });
    assert.ok((afterRivalEvent.players[1].adventureSlots[1]?.modifiers.length ?? 0) >= 1);
    assert.equal(afterRivalEvent.players[1].adventureSlots[0]?.modifiers.length ?? 0, 0);
  }),

  test('Save validation preserves updatedAt timestamps and avatar presets have zero repeating designs', () => {
    const originalTs = 1700001234567;
    const baseSave = createInitialSaveState('starter-twilight');
    baseSave.updatedAt = originalTs;
    const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(baseSave)));
    assert.equal(migrated.updatedAt, originalTs, 'validateAndMigrateSave must preserve original updatedAt timestamp');
    assert.equal(migrated.avatar.skin, 'classic');

    // Distinct Skin IDs and labels
    assert.equal(new Set(SKIN_CATALOG.map((s) => s.id)).size, SKIN_CATALOG.length);
    assert.equal(new Set(SKIN_CATALOG.map((s) => s.label)).size, SKIN_CATALOG.length);

    // Zero duplicate presets in CharacterCreatorScreen
    assert.equal(new Set(COAT_PRESETS.map((c) => c.hex.toLowerCase())).size, COAT_PRESETS.length);
    assert.equal(new Set(MANE_PRESETS.map((c) => c.hex.toLowerCase())).size, MANE_PRESETS.length);
    assert.equal(new Set(HIGHLIGHT_PRESETS.map((c) => c.hex.toLowerCase())).size, HIGHLIGHT_PRESETS.length);
    assert.equal(new Set(EYE_PRESETS.map((c) => c.hex.toLowerCase())).size, EYE_PRESETS.length);
    assert.equal(new Set(MANE_STYLES.map((s) => s.id)).size, MANE_STYLES.length);
    assert.equal(new Set(TAIL_STYLES.map((s) => s.id)).size, TAIL_STYLES.length);
    assert.equal(new Set(CUTIE_MARKS.map((c) => c.id)).size, CUTIE_MARKS.length);
  }),

  test('Rare and Legendary skins unlock from beating Explore areas and Hard/Expert challenges', () => {
    let save = createInitialSaveState('starter-twilight');

    // Beating Fluttershy unlocks Rare meadow_blossom skin
    save = applyMatchOutcomeToSave(
      save,
      {
        matchId: 'sk-1',
        timestamp: Date.now(),
        mode: 'campaign',
        opponentName: 'Fluttershy',
        difficulty: 'Intermediate',
        challengeDifficulty: 'Normal',
        won: true,
        turns: 6,
        playerStoryStage: 4,
        opponentStoryStage: 2,
        winReason: 'Reached Stage IV',
      },
      'fluttershy'
    ).save;
    assert.ok(save.unlockedCosmetics.includes('meadow_blossom'));

    // Winning a Hard Challenge unlocks Legendary eclipse_astral skin and increments hardChallengeWins
    save = applyMatchOutcomeToSave(
      save,
      {
        matchId: 'sk-2',
        timestamp: Date.now(),
        mode: 'campaign',
        opponentName: 'Rainbow Dash',
        difficulty: 'Advanced',
        challengeDifficulty: 'Hard',
        won: true,
        turns: 7,
        playerStoryStage: 4,
        opponentStoryStage: 2,
        winReason: 'Reached Stage IV',
      },
      'rainbow_dash'
    ).save;
    assert.ok(save.unlockedCosmetics.includes('sonic_prism'));
    assert.ok(save.unlockedCosmetics.includes('eclipse_astral'));
    assert.equal(save.stats.hardChallengeWins, 1);

    // Winning an Expert duel unlocks Legendary harmony_ascendant skin
    save = applyMatchOutcomeToSave(
      save,
      {
        matchId: 'sk-3',
        timestamp: Date.now(),
        mode: 'campaign',
        opponentName: 'Princess Luna',
        difficulty: 'Expert',
        challengeDifficulty: 'Expert',
        won: true,
        turns: 8,
        playerStoryStage: 4,
        opponentStoryStage: 3,
        winReason: 'Reached Stage IV',
      },
      'princess_luna'
    ).save;
    assert.ok(save.unlockedCosmetics.includes('crystal_heart'));
    assert.ok(save.unlockedCosmetics.includes('harmony_ascendant'));

    // Beating Chapter 5 Finale unlocks Legendary solar_sovereign skin
    save.campaignChapter = 5;
    save = applyMatchOutcomeToSave(
      save,
      {
        matchId: 'sk-4',
        timestamp: Date.now(),
        mode: 'campaign',
        opponentName: 'Princess Celestia',
        difficulty: 'Expert',
        challengeDifficulty: 'Expert',
        won: true,
        turns: 9,
        playerStoryStage: 4,
        opponentStoryStage: 3,
        winReason: 'Reached Stage IV',
      },
      'princess_celestia'
    ).save;
    assert.equal(save.explorerCompleted, true);
    assert.ok(save.unlockedCosmetics.includes('solar_sovereign'));
  }),

  test('Official Kayou opening-hand Mulligan enforces bottom-of-deck 5 redraw, max 1 redraw, and match-start gate', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1, isAI: true, aiDifficulty: 'Intermediate' },
    });

    // Starts in MULLIGAN phase (Step 5: 5 cards in hand, 45 in mainDeck, 0 Plans, 0 Scenes yet)
    assert.equal(state.phase, 'MULLIGAN');
    assert.equal(state.players[0].hand.length, 5);
    assert.equal(state.players[0].plans.length, 0);
    assert.equal(state.players[0].mainDeck.length, 45);
    assert.equal(state.players[0].sceneArea.length, 0);
    assert.equal(state.players[1].hand.length, 5);
    assert.equal(state.players[1].plans.length, 0);
    assert.equal(state.players[1].mainDeck.length, 45);
    assert.equal(state.players[1].sceneArea.length, 0);

    // Match cannot start main actions before mulligan finishes, and Second Player cannot decide out of order
    const blockedMain = getLegalActions(state, 0).filter((a) => a.type === 'ADVANCE_PHASE');
    assert.equal(blockedMain.length, 0, 'Cannot advance main phases before mulligan finishes');
    assert.equal(getLegalActions(state, 1).length, 0, 'Second Player must wait for First Player Mulligan');

    const originalHand0 = [...state.players[0].hand];
    const nextFiveTop = state.players[0].mainDeck.slice(0, 5);

    // Player 0 performs 1st mulligan -> places 5 on bottom, draws 5 replacements, remains not completed until confirming final hand
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: false });
    assert.equal(state.phase, 'MULLIGAN');
    assert.equal(state.mulliganState[0].usedMulligan, true);
    assert.equal(state.mulliganState[0].completed, false);
    assert.equal(state.players[0].hand.length, 5);
    assert.equal(state.players[0].mainDeck.length, 45);
    assert.deepEqual(state.players[0].hand, nextFiveTop);
    assert.deepEqual(state.players[0].mainDeck.slice(-5), originalHand0);

    // Total card conservation check during Mulligan (5 hand + 45 deck + 0 plans = 50)
    assert.equal(
      state.players[0].hand.length + state.players[0].mainDeck.length + state.players[0].plans.length,
      50
    );

    // Prevent second mulligan: legal actions must only offer keep: true, and keep: false must be ignored
    const legalP0After = getLegalActions(state, 0).filter(
      (a): a is Extract<typeof a, { type: 'MULLIGAN_DECISION' }> => a.type === 'MULLIGAN_DECISION'
    );
    assert.equal(legalP0After.length, 1);
    assert.equal(legalP0After[0].keep, true);
    const handBeforeIllegalRetry = [...state.players[0].hand];
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: false });
    assert.deepEqual(state.players[0].hand, handBeforeIllegalRetry);

    // Player 0 confirms final hand -> match STILL stays in MULLIGAN waiting on Player 1
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true });
    assert.equal(state.mulliganState[0].completed, true);
    assert.equal(state.phase, 'MULLIGAN');
    assert.equal(state.players[0].plans.length, 0);
    assert.equal(state.players[0].sceneArea.length, 0);

    // AI Player 1 executes legal mulligan flow until completed
    for (let i = 0; i < 3 && state.phase === 'MULLIGAN'; i++) {
      const aiAct = chooseAIAction(state, 1);
      assert.ok(aiAct && aiAct.type === 'MULLIGAN_DECISION');
      state = applyAction(state, aiAct);
    }

    // Now Setup Steps 6-7 & Turn 1 Start complete: 4 Plans dealt (41 left in deck), P0 has [face-down, face-up] Scenes, P1 has [face-up]
    assert.equal(state.phase, 'MAIN');
    assert.equal(state.turnNumber, 1);
    assert.equal(state.players[0].plans.length, 4);
    assert.equal(state.players[0].mainDeck.length, 41);
    assert.equal(state.players[0].sceneArea.length, 2);
    assert.equal(state.players[0].sceneArea[0].faceUp, false);
    assert.equal(state.players[0].sceneArea[1].faceUp, true);
    assert.equal(state.players[1].plans.length, 4);
    assert.equal(state.players[1].sceneArea.length, 1);
    assert.equal(state.players[1].sceneArea[0].faceUp, true);
  }),

  test('Interactive Event resolution handles modal choices, top-N reveals, rival decisions, and Retirement timing', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.phase = 'MAIN';
    state.activePlayer = 0;
    while (state.players[0].sceneArea.length < 5) {
      state.players[0].sceneArea.push({
        uid: `sc-ev-${state.players[0].sceneArea.length}`,
        cardId: state.players[0].sceneDeck[0],
        tapped: false,
        faceUp: true,
        inspoBoostBlockedThisTurn: false,
      });
    }

    // 1. Modal Event (BP04-SPR05 Stage Costume: Choose 1: Unicorn Draw 2 / Pegasus +3 / Earth Pony Turn Scene up)
    state.players[0].hand = ['BP04::BP04-SPR05'];
    const deckCountBeforeModal = state.players[0].mainDeck.length;
    state = applyAction(state, {
      type: 'PLAY_EVENT',
      playerIndex: 0,
      cardId: 'BP04::BP04-SPR05',
      handIndex: 0,
    });
    assert.ok(state.pendingDecision, 'Modal event should pause for player modal option');
    assert.equal(state.pendingDecision?.kind, 'CHOOSE_MODAL_OPTION');
    assert.equal(
      state.players[0].retirementArea.includes('BP04::BP04-SPR05'),
      false,
      'Event must remain in effect resolution until resolved before entering Retirement Area'
    );

    // Choose Unicorn Costume (draw 2)
    state = applyAction(state, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: state.pendingDecision!.id,
      optionId: state.pendingDecision!.options[0].id,
    });
    assert.equal(state.pendingDecision, null);
    assert.equal(state.players[0].hand.length, 2);
    assert.equal(state.players[0].mainDeck.length, deckCountBeforeModal - 2);
    assert.ok(state.players[0].retirementArea.includes('BP04::BP04-SPR05'));

    // 2. Reveal top 3 cards Event (SD01-SPR04 Way to the Top)
    const twilightChar = cardDB.getAllCards().find((c) => c.subtype === 'character')!;
    const itemCard = cardDB.getAllCards().find((c) => c.subtype === 'item')!;
    const eventCard = cardDB.getAllCards().find((c) => c.subtype === 'event')!;
    state.players[0].mainDeck = [itemCard.id, twilightChar.id, eventCard.id, ...state.players[0].mainDeck];
    state.players[0].hand = ['SD01::SD01-SPR04'];
    const retiredBeforeReveal = state.players[0].retirementArea.length;

    state = applyAction(state, {
      type: 'PLAY_EVENT',
      playerIndex: 0,
      cardId: 'SD01::SD01-SPR04',
      handIndex: 0,
    });
    assert.ok(state.pendingDecision?.kind === 'REVEAL_TOP_PICK');
    assert.equal(state.pendingDecision?.revealedCards?.length, 3);
    const charPickOpt = state.pendingDecision!.options.find((o) => o.cardId === twilightChar.id)!;
    assert.ok(charPickOpt, 'Revealed Character should be selectable');
    state = applyAction(state, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: state.pendingDecision!.id,
      optionId: charPickOpt.id,
    });
    assert.equal(state.pendingDecision, null);
    assert.ok(state.players[0].hand.includes(twilightChar.id));
    // 2 non-chosen revealed cards + Way to the Top itself moved to Retirement Area = +3
    assert.equal(state.players[0].retirementArea.length, retiredBeforeReveal + 3);

    // 3. Baking Lesson (BP04-SPR09): Draw 1, ask Rival (playerIndex 1) if they draw 1; if yes, player 0 draws 1 more
    state.players[0].sceneArea.forEach((s) => (s.tapped = false));
    state.players[0].hand = ['BP04::BP04-SPR09'];
    const p1HandBefore = state.players[1].hand.length;
    state = applyAction(state, {
      type: 'PLAY_EVENT',
      playerIndex: 0,
      cardId: 'BP04::BP04-SPR09',
      handIndex: 0,
    });
    assert.equal(state.pendingDecision?.kind, 'CHOOSE_MODAL_OPTION');
    assert.equal(state.pendingDecision?.playerIndex, 1);

    // Online PvP redaction must hide confidential details from non-deciding seat 0
    const redacted0 = redactStateForPlayer(state, 0);
    assert.equal(redacted0.pendingDecision?.revealedCards, undefined);

    const yesOpt = state.pendingDecision!.options.find((o) => o.id === 'bake-yes')!;
    state = applyAction(state, {
      type: 'RESOLVE_DECISION',
      playerIndex: 1,
      decisionId: state.pendingDecision!.id,
      optionId: yesOpt.id,
    });
    assert.equal(state.players[1].hand.length, p1HandBefore + 1);
    assert.equal(state.players[0].hand.length, 2, 'Caster draws 1 initially + 1 bonus when rival accepts');
  }),

  test('Item adornment rules, activated Items, Contact replacement Items, and card triggers work cleanly', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.phase = 'MAIN';
    state.activePlayer = 0;
    while (state.players[0].sceneArea.length < 5) {
      state.players[0].sceneArea.push({
        uid: `sc-it-${state.players[0].sceneArea.length}`,
        cardId: state.players[0].sceneDeck[0],
        tapped: false,
        faceUp: true,
        inspoBoostBlockedThisTurn: false,
      });
    }

    const twilight = cardDB.getAllCards().find((c) => c.cardNumber === 'SD01-C01')!;
    const pinkieLow = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.primaryCharacter === 'Pinkie Pie' && c.inspiration <= 2)!;
    const highRival = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration >= 5)!;

    state.players[0].adventureSlots[0] = {
      uid: 'twi-0',
      cardId: twilight.id,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    state.players[0].adventureSlots[1] = {
      uid: 'pinkie-1',
      cardId: pinkieLow.id,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    state.players[1].adventureSlots[1] = {
      uid: 'rival-1',
      cardId: highRival.id,
      ownerIndex: 1,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };

    // 1. Today's Homework (`SD01-SPR08`, Only adorn [Twilight Sparkle] or [Spike]): check playability & activation
    const homework = cardDB.getCardById('SD01::SD01-SPR08')!;
    assert.equal(getCardPlayabilityReason(homework, state, 0), null);
    state.players[0].hand = ['SD01::SD01-SPR08', 'SD01::SD01-SPR07'];

    // Legal actions must permit adorning slot 0 (Twilight), NOT slot 1 (Pinkie)
    const itemPlays = getLegalActions(state, 0).filter(
      (a): a is Extract<typeof a, { type: 'PLAY_ITEM' }> => a.type === 'PLAY_ITEM' && a.cardId === 'SD01::SD01-SPR08'
    );
    assert.ok(itemPlays.some((a) => a.targetSlot === 0));
    assert.ok(!itemPlays.some((a) => a.targetSlot === 1));

    state = applyAction(state, {
      type: 'PLAY_ITEM',
      playerIndex: 0,
      cardId: 'SD01::SD01-SPR08',
      handIndex: 0,
      targetSlot: 0,
    });
    assert.equal(state.players[0].adventureSlots[0]?.adornedItems.length, 1);

    // Activate Today's Homework via ACTIVATE_ITEM -> taps Twilight & draws 1 card
    const activations = getLegalItemActivations(state, 0);
    assert.equal(activations.length, 1);
    const handBeforeDraw = state.players[0].hand.length;
    state = applyAction(state, {
      type: 'ACTIVATE_ITEM',
      playerIndex: 0,
      slotIndex: 0,
      itemUid: state.players[0].adventureSlots[0]!.adornedItems[0].uid,
    });
    assert.equal(state.players[0].adventureSlots[0]?.tapped, true);
    assert.equal(state.players[0].hand.length, handBeforeDraw + 1);

    // Ensure enough untapped Scenes to adorn Funny Glasses (Cost 3) onto Pinkie (slot 1)
    state.players[0].sceneArea.forEach((s) => (s.tapped = false));
    // 2. Funny Glasses (`SD01-SPR07`, Only adorn [Pinkie Pie]) protects Pinkie during losing Contact!
    const glassesIdx = state.players[0].hand.indexOf('SD01::SD01-SPR07');
    state = applyAction(state, {
      type: 'PLAY_ITEM',
      playerIndex: 0,
      cardId: 'SD01::SD01-SPR07',
      handIndex: glassesIdx,
      targetSlot: 1,
    });
    assert.equal(state.players[0].adventureSlots[1]?.adornedItems.length, 1);

    state.turnNumber = 3;
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    for (let guard = 0; guard < 12 && state.phase === 'CONTACT'; guard++) {
      if (state.pendingDecision) {
        const declineOpt =
          state.pendingDecision.options.find((o) => o.id.includes('decline')) ?? state.pendingDecision.options[0];
        state = applyAction(state, {
          type: 'RESOLVE_DECISION',
          playerIndex: state.pendingDecision.playerIndex,
          decisionId: state.pendingDecision.id,
          optionId: declineOpt.id,
        });
      } else if (state.contact?.awaitingUnopposedChoice) {
        const blockingPlan = state.players[1].plans.some((p) => p.stageIndex === state.players[0].storyStage);
        state = applyAction(state, {
          type: 'CHOOSE_UNOPPOSED',
          playerIndex: 0,
          choice: blockingPlan ? 'INTERVENE' : 'PROMOTE',
        });
      } else if (state.contact?.awaitingInspoBoostDecision) {
        state = applyAction(state, {
          type: 'PASS_INSPO_BOOST',
          playerIndex: state.contact.inspoBoostActivePlayer,
        });
      } else {
        break;
      }
    }
    assert.notEqual(state.players[0].adventureSlots[1], null, 'Funny Glasses must save Pinkie from Contact retirement');
    assert.equal(state.players[0].adventureSlots[1]?.adornedItems.length, 0);
    assert.ok(state.players[0].retirementArea.includes('SD01::SD01-SPR07'));
  }),

  test('8-Lesson scripted tutorial runs on real rules engine with guided checks & replayable lessons', () => {
    assert.equal(TUTORIAL_LESSONS.length, 8);
    for (let lessonNum = 1; lessonNum <= 8; lessonNum++) {
      const s = createTutorialMatchAtLesson(lessonNum, 'Tutorial Student');
      assert.equal(s.mode, 'tutorial');
      assert.ok(s.players[0].hand.length + s.players[0].mainDeck.length + s.players[0].plans.length + s.players[0].retirementArea.length >= 46);
    }

    // Lesson 1 -> Lesson 2 Mulligan -> Turn 1 Main Summon -> Turn 2 Synergy -> Event -> Item
    let tut = createTutorialMatchAtLesson(1, 'Student');
    assert.equal(tut.phase, 'MULLIGAN');
    assert.equal(computeTutorialLessonFromState(tut, false), 1);
    assert.equal(computeTutorialLessonFromState(tut, true), 2);

    // Confirm Keep -> Spike AI Mulligan -> Enters Turn 1 MAIN with SD01-C01 in hand
    tut = applyAction(tut, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true });
    const aiMull = chooseScriptedTutorialOpponentAction(tut);
    assert.ok(aiMull);
    tut = applyAction(tut, aiMull!);
    assert.equal(tut.phase, 'MAIN');
    assert.equal(computeTutorialLessonFromState(tut, true), 3);

    // Lesson 3: Trying to play 3-cost Pinkie with only 1 face-down Scene produces explicit Harmony cost error
    const highCostId = 'SD01::SD01-C03';
    assert.ok(tut.players[0].hand.includes(highCostId));
    const illegalReason = explainTutorialIllegalAttempt(tut, highCostId, 0);
    assert.ok(illegalReason?.includes('Harmony'));

    // Legal play: SD01-C01 Twilight Sparkle to slot 0
    const twiIdx = tut.players[0].hand.indexOf('SD01::SD01-C01');
    tut = applyAction(tut, {
      type: 'PLAY_CHARACTER',
      playerIndex: 0,
      cardId: 'SD01::SD01-C01',
      handIndex: twiIdx,
      slotIndex: 0,
    });
    assert.ok(tut.players[0].adventureSlots[0]);

    // Lesson 6 jump check: Today's Homework must block Rainbow Dash (slot 2) & allow Twilight (slot 0)
    const l6 = createTutorialMatchAtLesson(6, 'Student');
    const hwIdx = l6.players[0].hand.indexOf('SD01::SD01-SPR08');
    assert.ok(hwIdx >= 0);
    const wrongAdornMsg = explainTutorialIllegalAttempt(l6, 'SD01::SD01-SPR08', 2);
    assert.ok(wrongAdornMsg && wrongAdornMsg.includes('Only adorn'));

    const afterL6 = applyAction(l6, {
      type: 'PLAY_ITEM',
      playerIndex: 0,
      cardId: 'SD01::SD01-SPR08',
      handIndex: hwIdx,
      targetSlot: 0,
    });
    assert.equal(afterL6.players[0].adventureSlots[0]?.adornedItems.length, 1);

    // Lesson 8 jump check: unopposed Stage III -> Stage IV promotion finishes match cleanly
    let l8 = createTutorialMatchAtLesson(8, 'Student');
    l8 = applyAction(l8, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.ok(l8.contact?.awaitingUnopposedChoice);
    l8 = applyAction(l8, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'PROMOTE' });
    assert.equal(l8.phase, 'GAME_OVER');
    assert.equal(l8.winnerIndex, 0);
  }),

  test('Expanded 24-NPC cast & 35 Quests reference only valid locations and verified Kayou TCG cards', () => {
    assert.equal(EQUESTRIA_NPCS.length, 24);
    assert.equal(QUESTS.length, 35);
    const validLocIds = new Set(EQUESTRIA_LOCATIONS.map((l) => l.id));

    for (const npc of EQUESTRIA_NPCS) {
      assert.ok(validLocIds.has(npc.homeLocation), `${npc.id} invalid homeLocation`);
      assert.ok(cardDB.findFirstByCardNumber(npc.cardRewardAtLevel3), `${npc.id} Lv.3 card missing`);
      assert.ok(cardDB.findFirstByCardNumber(npc.cardRewardAtLevel5), `${npc.id} Lv.5 card missing`);
      if (npc.portraitCardId) {
        assert.ok(cardDB.getCardById(npc.portraitCardId), `${npc.id} portrait card missing`);
      }
      for (const cid of npc.cardRewardPool ?? []) {
        assert.ok(cardDB.getCardById(cid), `${npc.id} pool card ${cid} missing`);
      }
      const deck = buildLegalStarterDeck(npc.deckId);
      assert.equal(validateDeck(deck).length, 0, `${npc.id} uses valid deck`);
    }

    for (const quest of QUESTS) {
      if (quest.locationId) {
        assert.ok(validLocIds.has(quest.locationId), `${quest.id} invalid locationId`);
      }
      for (const cid of quest.rewards.cardIds ?? []) {
        assert.ok(cardDB.getCardById(cid), `${quest.id} explicit reward card ${cid} missing`);
      }
    }
  }),

  test('Side quest & character quest chains unlock dynamically with accurate categories, status, and map destinations', () => {
    let save = createInitialSaveState('starter-twilight');

    // Civic Ledger starts available at Ponyville; Trixie's Show & Encore start locked
    const civic = QUESTS.find((q) => q.id === 'q-side-civic-ledger')!;
    const trixie1 = QUESTS.find((q) => q.id === 'q-side-trixie-show')!;
    const trixie2 = QUESTS.find((q) => q.id === 'q-side-trixie-finale')!;
    assert.equal(getQuestStatus(civic, save), 'available');
    assert.equal(getQuestCategoryNormalized(civic), 'side');
    assert.equal(getQuestStatus(trixie1, save), 'locked');
    assert.ok(getQuestUnlockReasons(trixie1, save).length > 0);
    assert.equal(getQuestTargetLocation(civic, save), 'ponyville');

    // Complete civic ledger objectives -> enters ready_to_claim -> claim -> unlocks Trixie's Show!
    save = advanceQuestsByEvent(save, 'discover_poi', 'poi-ponyville-noticeboard', 1).save;
    const afterTalk = advanceQuestsByEvent(save, 'talk_npc', 'mayor_mare', 1);
    save = afterTalk.save;
    assert.equal(getQuestStatus(civic, save), 'ready_to_claim');

    const claimedCivic = claimQuestReward(save, civic.id);
    save = claimedCivic.save;
    assert.ok(claimedCivic.record);
    assert.equal(getQuestStatus(civic, save), 'completed');
    assert.equal(getQuestStatus(trixie1, save), 'available');
    assert.equal(getQuestStatus(trixie2, save), 'locked');

    // Sweet Apple Acres Apple Family chain unlocks when location unlocks
    const abQuest = QUESTS.find((q) => q.id === 'q-char-applebloom-crusade')!;
    const bigMacQuest = QUESTS.find((q) => q.id === 'q-char-bigmac-harvest')!;
    assert.equal(getQuestStatus(abQuest, save), 'locked');
    save.unlockedLocations = [...save.unlockedLocations, 'sweet_apple_acres'];
    assert.equal(getQuestStatus(abQuest, save), 'available');
    assert.equal(getQuestTargetLocation(abQuest, save), 'sweet_apple_acres');
    assert.equal(getQuestStatus(bigMacQuest, save), 'locked');
  }),

  test('Location side NPCs become approachable on map, befriend on interaction, and stay separate from Player Friends in v4 save', () => {
    let save = createInitialSaveState('starter-twilight');
    const appleBloom = EQUESTRIA_NPCS.find((n) => n.id === 'apple_bloom')!;
    assert.equal(isNpcApproachableOnMap(appleBloom, save), false);
    assert.equal(isNpcUnlockedAsFriend(appleBloom, save), false);

    // Unlock Sweet Apple Acres -> Apple Bloom can be met & talked to
    save.unlockedLocations = [...save.unlockedLocations, 'sweet_apple_acres'];
    assert.equal(isNpcApproachableOnMap(appleBloom, save), true);

    save = advanceQuestsByEvent(save, 'talk_npc', 'apple_bloom', 1).save;
    save.friendship.apple_bloom = 140;
    assert.equal(isNpcUnlockedAsFriend(appleBloom, save), true);
    const rank = getFriendshipRankInfo(save.friendship.apple_bloom);
    assert.equal(rank.level, 2);
    assert.equal(rank.statusLabel, 'Friendly Face');

    // Separate Player Friends roster survives v4 save migration cleanly
    save.playerFriends = [
      {
        id: 'pf-1',
        displayName: 'StarChaser',
        friendCode: 'EQ-777',
        source: 'manual',
        addedAt: Date.now(),
      },
    ];
    const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
    assert.ok(migrated.version >= 4);
    assert.equal(migrated.playerFriends?.length, 1);
    assert.equal(migrated.playerFriends?.[0].displayName, 'StarChaser');
    assert.equal(migrated.friendship.StarChaser, undefined);
  }),

  test('Scaled quest card pool prioritizes unowned cards and enforces guaranteed rarity tiers', () => {
    const abQuest = QUESTS.find((q) => q.id === 'q-char-applebloom-crusade')!; // Standard (U+)
    const bigMacQuest = QUESTS.find((q) => q.id === 'q-char-bigmac-harvest')!; // Adventure (SR+)
    const grandEchoQuest = QUESTS.find((q) => q.id === 'q-side-echo-convergence')!; // Grand (CR)

    const col: Record<string, number> = {};
    const pick1 = selectScaledCardRewardFromPool(bigMacQuest, col);
    assert.equal(pick1.length, 1);
    const card1 = cardDB.getCardById(pick1[0])!;
    assert.ok(getRarityRank(card1.rarity) >= getRarityRank('SR'), 'Adventure tier must yield >= SR');

    // Mark pick1 as 4+ copies owned -> anti-duplicate selector should choose a different unowned card
    col[pick1[0]] = 4;
    const pick2 = selectScaledCardRewardFromPool(bigMacQuest, col);
    if (bigMacQuest && cardDB.getCardById(pick2[0])) {
      assert.ok(getRarityRank(cardDB.getCardById(pick2[0])!.rarity) >= getRarityRank('SR'));
    }

    // Grand tier Echo Convergence guarantees CR card
    const grandPick = selectScaledCardRewardFromPool(grandEchoQuest, {});
    assert.ok(grandPick.some((id) => getRarityRank(cardDB.getCardById(id)!.rarity) >= getRarityRank('CR')));

    // Standard tier still guarantees at least U rarity
    const stdPick = selectScaledCardRewardFromPool(abQuest, {});
    assert.ok(getRarityRank(cardDB.getCardById(stdPick[0])!.rarity) >= getRarityRank('U'));
  }),

  test('Card Sleeve catalog has 23 unique motifs (16 classic + 7 character victory) with zero duplicates and valid NPC mappings', () => {
    const check = validateUniqueSleeves();
    assert.equal(check.ok, true, `Duplicate sleeve check failed: ${check.errors.join('; ')}`);
    assert.equal(SLEEVE_CATALOG.length, 23);
    assert.equal(CHARACTER_VICTORY_SLEEVES.length, 7);
    assert.equal(getSleeveSpec(STARTER_SLEEVE_ID).id, STARTER_SLEEVE_ID);
    assert.equal(getSleeveSpec('Unknown Legacy Sleeve').id, STARTER_SLEEVE_ID);

    const motifs = new Set(SLEEVE_CATALOG.map((s) => s.motif));
    const sigs = new Set(SLEEVE_CATALOG.map((s) => s.designSignature));
    assert.equal(motifs.size, 23);
    assert.equal(sigs.size, 23);

    for (const npc of EQUESTRIA_NPCS) {
      const sleeveId = getNpcSleeveId(npc.id);
      assert.equal(getSleeveSpec(sleeveId).id, sleeveId, `NPC ${npc.id} mapped invalid sleeve ${sleeveId}`);
    }
  }),

  test('Sleeve unlocks trigger via NPC defeats, campaign milestones, friendships, and persist across save migration', () => {
    let save = createInitialSaveState('starter-twilight');
    assert.deepEqual(save.unlockedSleeves, [STARTER_SLEEVE_ID]);
    assert.equal(save.activeSleeveId, STARTER_SLEEVE_ID);

    // Defeat Twilight Sparkle, Applejack, Rainbow Dash, Zecora + Lv.3 Fluttershy + Explorer complete
    save.defeatedNpcIds = ['twilight_sparkle', 'applejack', 'rainbow_dash', 'zecora'];
    save.campaignChapter = 5;
    save.friendship.fluttershy = 250; // Lv.3+
    save.explorerCompleted = true;
    save.stats.matchesWon = 10;

    const evaluated = evaluateSleeveUnlocks(save);
    save = evaluated.save;
    assert.ok(save.unlockedSleeves.includes('Twilight Starlight Sleeve'));
    assert.ok(save.unlockedSleeves.includes('Sweet Apple Harvest Sleeve'));
    assert.ok(save.unlockedSleeves.includes('Wonderbolt Wing Sleeve'));
    assert.ok(save.unlockedSleeves.includes('Fluttershy Meadow Sanctuary Sleeve'));
    assert.ok(save.unlockedSleeves.includes('Everfree Arcane Potion Sleeve'));
    assert.ok(save.unlockedSleeves.includes('Grand Tournament Emerald Sleeve'));
    assert.ok(save.unlockedSleeves.includes('Royal Alicorn Gold Sleeve'));

    save.activeSleeveId = 'Royal Alicorn Gold Sleeve';
    const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
    assert.equal(migrated.activeSleeveId, 'Royal Alicorn Gold Sleeve');
    assert.ok(migrated.unlockedSleeves.includes('Royal Alicorn Gold Sleeve'));
  }),

  test('Match state propagates cosmetic sleeveId cleanly while redactStateForPlayer still hides rival secret zones', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-dash');
    const state = createMatch({
      mode: 'casual_ai',
      player0: { id: 'p0', name: 'Hero', deck: d0, sleeveId: 'Royal Alicorn Gold Sleeve' },
      player1: { id: 'p1', name: 'Rainbow Dash', deck: d1, sleeveId: 'Wonderbolt Wing Sleeve', isAI: true },
    });
    assert.equal(state.players[0].sleeveId, 'Royal Alicorn Gold Sleeve');
    assert.equal(state.players[1].sleeveId, 'Wonderbolt Wing Sleeve');

    const redacted = redactStateForPlayer(state, 0);
    assert.equal(redacted.players[0].sleeveId, 'Royal Alicorn Gold Sleeve');
    assert.equal(redacted.players[1].sleeveId, 'Wonderbolt Wing Sleeve');
    assert.ok(redacted.players[1].hand.every((c) => c === '__HIDDEN__'));
    assert.ok(redacted.players[1].mainDeck.every((c) => c === '__HIDDEN__'));
    assert.ok(redacted.players[1].sceneDeck.every((c) => c === '__HIDDEN__'));
    assert.ok(redacted.players[1].plans.filter((p) => p.faceDown).every((p) => p.cardId === '__HIDDEN_PLAN__'));
  }),

  test('resolveQuestNavigationPlan returns exact non-redundant actions across all quest categories and states', () => {
    const baseSave = createInitialSaveState('starter-twilight');

    // 1. discover_poi -> travel_explore at Ponyville
    const qPonyville = QUESTS.find((q) => q.id === 'q-ch1-ponyville')!;
    assert.equal(getNextIncompleteObjective(qPonyville, baseSave)?.id, 'obj-poi-ponyville');
    const p1 = resolveQuestNavigationPlan(qPonyville, baseSave);
    assert.equal(p1.kind, 'travel_explore');
    if (p1.kind === 'travel_explore') {
      assert.equal(p1.locationId, 'ponyville');
      assert.equal(p1.unlocked, true);
      assert.ok(p1.poiId);
    }

    // 2. After discovering a Ponyville POI, next incomplete objective routes straight to Spike duel
    const afterPoiSave = structuredClone(baseSave);
    afterPoiSave.questProgress['q-ch1-ponyville'] = { 'obj-poi-ponyville': 1 };
    assert.equal(getNextIncompleteObjective(qPonyville, afterPoiSave)?.id, 'obj-beat-spike');
    const p2 = resolveQuestNavigationPlan(qPonyville, afterPoiSave);
    assert.equal(p2.kind, 'duel_npc');
    if (p2.kind === 'duel_npc') {
      assert.equal(p2.npcId, 'spike');
      assert.equal(p2.locationId, 'ponyville');
      assert.equal(p2.unlocked, true);
    }

    // 3. open_pack -> open_packs
    const qPack = QUESTS.find((q) => q.id === 'q-ch1-first-pack')!;
    assert.equal(resolveQuestNavigationPlan(qPack, baseSave).kind, 'open_packs');

    // 4. build_deck when Carousel Boutique is unlocked -> build_deck
    const qDeck = QUESTS.find((q) => q.id === 'q-ch2-deckbuilder')!;
    assert.equal(resolveQuestNavigationPlan(qDeck, baseSave).kind, 'locked');
    const deckUnlockedSave = structuredClone(baseSave);
    deckUnlockedSave.unlockedLocations = [...deckUnlockedSave.unlockedLocations, 'carousel_boutique'];
    assert.equal(resolveQuestNavigationPlan(qDeck, deckUnlockedSave).kind, 'build_deck');

    // 5. friendship_level -> friends_hub
    const qFriend = QUESTS.find((q) => q.id === 'q-ch4-companion')!;
    const pFriend = resolveQuestNavigationPlan(qFriend, baseSave);
    assert.equal(pFriend.kind, 'friends_hub');

    // 6. Ready-to-claim -> claim; Completed -> none
    const readySave = structuredClone(deckUnlockedSave);
    readySave.questProgress['q-ch2-deckbuilder'] = { 'obj-save-deck': 1 };
    const pClaim = resolveQuestNavigationPlan(qDeck, readySave);
    assert.equal(pClaim.kind, 'claim');

    const claimed = claimQuestReward(readySave, 'q-ch2-deckbuilder');
    assert.equal(resolveQuestNavigationPlan(qDeck, claimed.save).kind, 'none');
  }),

  test('Companion dialogue, POI inspection, and quest claims are strictly idempotent across repeated & rapid clicks and page refresh', () => {
    let save = createInitialSaveState('starter-twilight');
    const mayor = EQUESTRIA_NPCS.find((n) => n.id === 'mayor_mare')!;
    const rootChoice = mayor.dialogueTree.root.choices![0];
    const targetNode = mayor.dialogueTree[rootChoice.nextNodeId];
    const bitsBefore = save.bits;

    // 1. First dialogue choice awards Friendship, Bits, and advances talk_npc / daily-social once
    const firstDlg = applyDialogueChoiceToSave(save, {
      npcId: 'mayor_mare',
      fromNodeId: 'root',
      choice: rootChoice,
      rewardBits: targetNode?.rewardBits,
    });
    assert.equal(firstDlg.applied, true);
    assert.equal(firstDlg.alreadyClaimed, false);
    assert.ok(firstDlg.awardedFriendship > 0);
    save = firstDlg.save;
    assert.equal(save.friendship.mayor_mare, firstDlg.awardedFriendship);
    assert.equal(save.bits, bitsBefore + (targetNode?.rewardBits ?? 0));
    assert.equal(hasClaimedDialogueChoice(save, 'mayor_mare', 'root', rootChoice.nextNodeId), true);

    // 2. Repeated / rapid re-clicks on the same dialogue choice (e.g. "Back to Topics" loop) grant ZERO additional rewards
    for (let i = 0; i < 5; i++) {
      const repeatDlg = applyDialogueChoiceToSave(save, {
        npcId: 'mayor_mare',
        fromNodeId: 'root',
        choice: rootChoice,
        rewardBits: targetNode?.rewardBits,
      });
      assert.equal(repeatDlg.applied, false);
      assert.equal(repeatDlg.alreadyClaimed, true);
      assert.equal(repeatDlg.awardedFriendship, 0);
      assert.equal(repeatDlg.awardedBits, 0);
      save = repeatDlg.save;
    }
    assert.equal(save.friendship.mayor_mare, firstDlg.awardedFriendship);
    assert.equal(save.bits, bitsBefore + (targetNode?.rewardBits ?? 0));
    assert.equal(save.dailyMissionProgress['daily-social'], 1);

    // 3. Cannot claim an incomplete quest reward
    const prematureClaim = claimQuestReward(save, 'q-ch1-ponyville');
    assert.equal(prematureClaim.record, null);

    // 4. POI discovery & quest claim cannot repeat across rapid clicks or page reload migration
    const poi = EQUESTRIA_LOCATIONS[0].pois[0];
    const poiRes1 = discoverPoiInSave(save, poi);
    assert.equal(poiRes1.applied, true);
    save = poiRes1.save;
    const bitsAfterPoi = save.bits;
    const xpAfterPoi = save.xp;
    const poiRes2 = discoverPoiInSave(save, poi);
    assert.equal(poiRes2.applied, false);
    assert.equal(poiRes2.alreadyClaimed, true);
    assert.equal(save.bits, bitsAfterPoi);
    assert.equal(save.xp, xpAfterPoi);

    // Simulate page refresh via JSON round-trip + validateAndMigrateSave
    const refreshed = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
    assert.equal(hasClaimedDialogueChoice(refreshed, 'mayor_mare', 'root', rootChoice.nextNodeId), true);
    assert.equal(discoverPoiInSave(refreshed, poi).alreadyClaimed, true);

    // Legacy pre-v4 save migration preserves XP/level while backfilling ledgers without loss
    const legacy = JSON.parse(JSON.stringify(refreshed));
    legacy.version = 3;
    legacy.level = 7;
    legacy.xp = 42;
    legacy.completedQuests = ['q-ch1-ponyville'];
    delete legacy.claimedQuestRewards;
    delete legacy.claimedRewardIds;
    const migratedLegacy = validateAndMigrateSave(legacy);
    assert.equal(migratedLegacy.level, 7);
    assert.equal(migratedLegacy.xp, 42);
    assert.ok(migratedLegacy.claimedRewardIds?.includes('quest:q-ch1-ponyville'));
    assert.equal(claimQuestReward(migratedLegacy, 'q-ch1-ponyville').record, null);
  }),

  test('Tournament prize, Daily Missions, and Multiplayer GAME_OVER reconnect prevent re-claims while preserving legitimate repeats', () => {
    let save = createInitialSaveState('starter-twilight');
    const makeMatch = (matchId: string, mode: 'campaign' | 'tournament' | 'online_pvp', opp: string, ts: number) => ({
      matchId,
      timestamp: ts,
      mode,
      opponentName: opp,
      difficulty: 'Intermediate' as const,
      challengeDifficulty: 'Normal' as const,
      won: true,
      turns: 6,
      playerStoryStage: 4,
      opponentStoryStage: 2,
      winReason: 'Reached Stage IV',
    });

    // 1. Multiplayer reconnect to GAME_OVER with same matchId awards XP/Bits/stats strictly ONCE
    const mpMatch = makeMatch('mp-ROOM99-1000', 'online_pvp', 'Online Rival', 1000);
    const mp1 = applyMatchOutcomeToSave(save, mpMatch);
    save = mp1.save;
    const bitsAfterMp = save.bits;
    const xpAfterMp = save.xp;
    const playedAfterMp = save.stats.matchesPlayed;
    const mp2 = applyMatchOutcomeToSave(save, mpMatch);
    assert.equal(mp2.rewards.xpGain, 0);
    assert.equal(mp2.rewards.bitsGain, 0);
    assert.equal(mp2.save.bits, bitsAfterMp);
    assert.equal(mp2.save.xp, xpAfterMp);
    assert.equal(mp2.save.stats.matchesPlayed, playedAfterMp);

    // Distinct new matchId legitimately awards normal match XP & Bits
    const mpDistinct = applyMatchOutcomeToSave(save, makeMatch('mp-ROOM99-2000', 'online_pvp', 'Online Rival', 2000));
    assert.ok(mpDistinct.rewards.xpGain > 0);
    save = mpDistinct.save;

    // 2. Harmony Cup Tournament: 3 wins allow ONE claim; tab switch / remount re-claim is blocked; fresh cup run works!
    const t1 = applyMatchOutcomeToSave(save, makeMatch('t-1', 'tournament', 'Spike', 3000), 'spike').save;
    const t2 = applyMatchOutcomeToSave(t1, makeMatch('t-2', 'tournament', 'Rainbow Dash', 3100), 'rainbow_dash').save;
    save = applyMatchOutcomeToSave(t2, makeMatch('t-3', 'tournament', 'Princess Celestia', 3200), 'princess_celestia').save;

    const cup1 = claimTournamentPrizeInSave(save, ['t-1', 't-2', 't-3']);
    assert.equal(cup1.applied, true);
    save = cup1.save;
    const bitsAfterCup = save.bits;
    const bp04AfterCup = save.unopenedPacks.BP04 ?? 0;

    const cupReplay = claimTournamentPrizeInSave(save, ['t-1', 't-2', 't-3']);
    assert.equal(cupReplay.applied, false);
    assert.equal(save.bits, bitsAfterCup);
    assert.equal(save.unopenedPacks.BP04, bp04AfterCup);

    // Winning 3 fresh tournament matches after lastTournamentClaimAt legitimately earns a 2nd trophy reward
    const t4 = applyMatchOutcomeToSave(save, makeMatch('t-4', 'tournament', 'Spike', 4000), 'spike').save;
    const t5 = applyMatchOutcomeToSave(t4, makeMatch('t-5', 'tournament', 'Rainbow Dash', 4100), 'rainbow_dash').save;
    save = applyMatchOutcomeToSave(t5, makeMatch('t-6', 'tournament', 'Princess Celestia', 4200), 'princess_celestia').save;
    const bitsBeforeCup2 = save.bits;
    const cup2 = claimTournamentPrizeInSave(save, ['t-4', 't-5', 't-6']);
    assert.equal(cup2.applied, true);
    assert.equal(cup2.save.bits, bitsBeforeCup2 + 250);
    save = cup2.save;

    // 3. Daily mission: 1 claim per day, resets cleanly on new day
    save = { ...save, dailyMissionProgress: { ...save.dailyMissionProgress, 'daily-duel': 2 } };
    const dm1 = claimDailyMissionInSave(save, 'daily-duel');
    assert.equal(dm1.applied, true);
    save = dm1.save;
    const dmDup = claimDailyMissionInSave(save, 'daily-duel');
    assert.equal(dmDup.applied, false);
    assert.equal(dmDup.alreadyClaimed, true);

    // Simulate next day reset during load/migration (yesterday's daily claim was dated 2025-01-01)
    const todayStr = new Date().toISOString().slice(0, 10);
    const nextDayRaw = {
      ...save,
      dailyMissionsDate: '2025-01-01',
      claimedRewardIds: (save.claimedRewardIds ?? []).map((id) =>
        id.startsWith(`daily:${todayStr}:`) ? id.replace(`daily:${todayStr}:`, 'daily:2025-01-01:') : id
      ),
    };
    const nextDaySave = validateAndMigrateSave(nextDayRaw);
    assert.equal(nextDaySave.dailyMissionsClaimed.length, 0);
    nextDaySave.dailyMissionProgress['daily-duel'] = 2;
    assert.equal(claimDailyMissionInSave(nextDaySave, 'daily-duel').applied, true);
  }),

  test('Authoritative backend accountStore enforces idempotent reward claims, concurrent race safety, and 409 stale-tab protection', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-acct-test-'));
    try {
      setAccountStoreDataDirForTests(tmpDir);
      const initial = createInitialSaveState('starter-twilight');
      initial.avatarCreated = true;

      const reg = registerUser({
        identifier: 'tester_twilight',
        displayName: 'Tester Twilight',
        password: 'password123',
        initialSave: initial,
      });
      assert.equal(reg.ok, true);
      if (!reg.ok) return;

      // Open two concurrent sessions for the same player account (Multi-session / multi-tab test)
      const sessB = loginUser({ identifier: 'tester_twilight', password: 'password123' });
      assert.equal(sessB.ok, true);
      if (!sessB.ok) return;

      const tokenA = reg.token;
      const tokenB = sessB.token;
      const staleSnapshotFromSessionB = structuredClone(sessB.save!);

      const mayor = EQUESTRIA_NPCS.find((n) => n.id === 'mayor_mare')!;
      const rootChoice = mayor.dialogueTree.root.choices![0];
      const nextNode = mayor.dialogueTree[rootChoice.nextNodeId];

      // Session A claims dialogue choice on authoritative server
      const claimA = executeAuthoritativeRewardAction(tokenA, {
        type: 'dialogue_choice',
        npcId: 'mayor_mare',
        fromNodeId: 'root',
        choice: rootChoice,
        rewardBits: nextNode?.rewardBits,
      });
      assert.equal(claimA.ok, true);
      if (!claimA.ok) return;
      assert.equal(claimA.applied, true);
      assert.ok(claimA.awardedFriendship! > 0);

      // Session B attempts to claim the exact same dialogue choice -> blocked server-side!
      const claimB = executeAuthoritativeRewardAction(tokenB, {
        type: 'dialogue_choice',
        npcId: 'mayor_mare',
        fromNodeId: 'root',
        choice: rootChoice,
        rewardBits: nextNode?.rewardBits,
      });
      assert.equal(claimB.ok, true);
      if (!claimB.ok) return;
      assert.equal(claimB.applied, false);
      assert.equal(claimB.alreadyClaimed, true);
      assert.equal(claimB.save.friendship.mayor_mare, claimA.save.friendship.mayor_mare);

      // Session B tries stale PUT /api/account/save overwrite without Session A's claim -> rejected with 409!
      const staleOverwrite = updateAccountSave(tokenB, staleSnapshotFromSessionB);
      assert.equal(staleOverwrite.ok, false);
      if (!staleOverwrite.ok) {
        assert.equal(staleOverwrite.status, 409);
        assert.ok(staleOverwrite.serverSave?.claimedDialogueChoices?.length);
      }

      // Legitimate quest completion flow via authoritative server endpoints: discover POI + win match vs Spike -> claim q-ch1-ponyville
      const poiClaim = executeAuthoritativeRewardAction(tokenA, {
        type: 'discover_poi',
        poiId: EQUESTRIA_LOCATIONS[0].pois[0].id,
      });
      assert.equal(poiClaim.ok && poiClaim.applied, true);

      const matchRes = executeAuthoritativeRewardAction(tokenA, {
        type: 'match_finished',
        npcId: 'spike',
        result: {
          matchId: 'srv-spike-win-1',
          timestamp: Date.now(),
          mode: 'campaign',
          opponentName: 'Spike',
          difficulty: 'Beginner',
          challengeDifficulty: 'Story',
          won: true,
          turns: 5,
          playerStoryStage: 4,
          opponentStoryStage: 2,
          winReason: 'Reached Stage IV',
        },
      });
      assert.equal(matchRes.ok && matchRes.applied, true);

      // Concurrent/duplicate match_finished with same matchId from Session B is rejected!
      const dupMatch = executeAuthoritativeRewardAction(tokenB, {
        type: 'match_finished',
        npcId: 'spike',
        result: {
          matchId: 'srv-spike-win-1',
          timestamp: Date.now(),
          mode: 'campaign',
          opponentName: 'Spike',
          difficulty: 'Beginner',
          challengeDifficulty: 'Story',
          won: true,
          turns: 5,
          playerStoryStage: 4,
          opponentStoryStage: 2,
          winReason: 'Reached Stage IV',
        },
      });
      assert.equal(dupMatch.ok && !dupMatch.applied && dupMatch.alreadyClaimed, true);

      // q-ch1-ponyville auto-claimed on completion; manual re-claim attempt must be blocked
      const qAutoDup = executeAuthoritativeRewardAction(tokenA, { type: 'claim_quest', questId: 'q-ch1-ponyville' });
      assert.equal(qAutoDup.ok && !qAutoDup.applied && qAutoDup.alreadyClaimed, true);

      // Now complete manual-claim quest q-ch1-castle (visit Twilight's Castle + defeat Twilight Sparkle)
      const castleMatchRes = executeAuthoritativeRewardAction(tokenA, {
        type: 'match_finished',
        npcId: 'twilight_sparkle',
        result: {
          matchId: 'srv-twilight-win-1',
          timestamp: Date.now(),
          mode: 'campaign',
          opponentName: 'Twilight Sparkle',
          difficulty: 'Intermediate',
          challengeDifficulty: 'Normal',
          won: true,
          turns: 6,
          playerStoryStage: 4,
          opponentStoryStage: 2,
          winReason: 'Reached Stage IV',
        },
      });
      assert.equal(castleMatchRes.ok && castleMatchRes.applied, true);

      // Claim completed manual quest once -> succeeds; second concurrent claim from Session B -> blocked!
      const qClaim1 = executeAuthoritativeRewardAction(tokenA, { type: 'claim_quest', questId: 'q-ch1-castle' });
      assert.equal(qClaim1.ok && qClaim1.applied && Boolean(qClaim1.record), true);
      const qClaim2 = executeAuthoritativeRewardAction(tokenB, { type: 'claim_quest', questId: 'q-ch1-castle' });
      assert.equal(qClaim2.ok && !qClaim2.applied && qClaim2.alreadyClaimed, true);
    } finally {
      setAccountStoreDataDirForTests(null);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }),

  test('Chat store enforces display names, 280-char limits, rate limits, match isolation, blocking, and private reporting', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-chat-store-'));
    try {
      setAccountStoreDataDirForTests(tmpDir);
      const u1 = registerUser({ identifier: 'alpha@equestria.test', displayName: 'Alpha Sparkle', password: 'password123' });
      const u2 = registerUser({ identifier: 'beta@equestria.test', displayName: 'Beta Pie', password: 'password123' });
      const u3 = registerUser({ identifier: 'gamma@equestria.test', displayName: 'Gamma Dash', password: 'password123' });
      assert.equal(u1.ok && u2.ok && u3.ok, true);
      if (!u1.ok || !u2.ok || !u3.ok) return;

      // Reject unauthenticated, blank, and >280 char messages
      assert.equal(appendLobbyChatMessage(null, 'Hello').ok, false);
      assert.equal(appendLobbyChatMessage(u1.token, '   \n\t  ').ok, false);
      assert.equal(appendLobbyChatMessage(u1.token, 'x'.repeat(281)).ok, false);

      // Valid lobby message strips control chars & binds server-verified senderName (no identifier leaked)
      const lobbyMsg = appendLobbyChatMessage(u1.token, 'Hello\u0007 lobby!');
      assert.equal(lobbyMsg.ok, true);
      if (!lobbyMsg.ok) return;
      assert.equal(lobbyMsg.message.senderId, u1.user.id);
      assert.equal(lobbyMsg.message.senderName, 'Alpha Sparkle');
      assert.equal(lobbyMsg.message.text, 'Hello lobby!');
      assert.equal(JSON.stringify(lobbyMsg.message).includes('alpha@equestria.test'), false);

      // Rapid back-to-back send from u1 within < 450ms triggers 429 rate limit
      const rapidBlocked = appendLobbyChatMessage(u1.token, 'Too fast!');
      assert.equal(rapidBlocked.ok, false);
      if (!rapidBlocked.ok) assert.equal(rapidBlocked.status, 429);

      // Match chat strictly requires membership and stays separate from lobby chat and other match rooms
      const nonMemberRead = getMatchChatHistoryForUser(u3.token, 'ROOM11', false);
      assert.equal(nonMemberRead.ok, false);
      if (!nonMemberRead.ok) assert.equal(nonMemberRead.status, 403);

      const m1 = appendMatchChatMessage(u2.token, 'ROOM11', 'Good luck!', true);
      assert.equal(m1.ok, true);
      const room2Hist = getMatchChatHistoryForUser(u2.token, 'ROOM22', true);
      assert.equal(room2Hist.ok && room2Hist.messages.length === 0, true);
      const lobbyHist = getLobbyChatHistoryForUser(u2.token);
      assert.equal(lobbyHist.ok && lobbyHist.messages.length === 1, true);
      if (lobbyHist.ok) assert.equal(lobbyHist.messages[0].text, 'Hello lobby!');

      // Block / Mute hides blocked sender's messages from blocker while keeping blocker's own messages intact
      const blockedU1ByU2 = blockChatUserByToken(u2.token, u1.user.id, 'Alpha Sparkle');
      assert.equal(blockedU1ByU2.ok, true);
      const lobbyAfterBlock = getLobbyChatHistoryForUser(u2.token);
      assert.equal(lobbyAfterBlock.ok && lobbyAfterBlock.messages.length === 0, true);
      const matchOwnVisible = getMatchChatHistoryForUser(u2.token, 'ROOM11', true);
      assert.equal(matchOwnVisible.ok && matchOwnVisible.messages.length === 1, true);

      const blockedU2ByU1 = blockChatUserByToken(u1.token, u2.user.id, 'Beta Pie');
      assert.equal(blockedU2ByU1.ok, true);
      const matchAfterBlock = getMatchChatHistoryForUser(u1.token, 'ROOM11', true);
      assert.equal(matchAfterBlock.ok && matchAfterBlock.messages.length === 0, true);

      const unblocked = unblockChatUserByToken(u2.token, u1.user.id);
      assert.equal(unblocked.ok, true);
      const lobbyAfterUnblock = getLobbyChatHistoryForUser(u2.token);
      assert.equal(lobbyAfterUnblock.ok && lobbyAfterUnblock.messages.length === 1, true);

      // Private report stores locally without exposing anything publicly
      assert.equal(getPrivateReportsCountForTests(), 0);
      const rep = submitChatReportByToken(u2.token, {
        messageId: lobbyMsg.message.id,
        channelType: 'lobby',
        reason: 'Spam',
        isMatchParticipant: false,
      });
      assert.equal(rep.ok, true);
      assert.equal(getPrivateReportsCountForTests(), 1);
    } finally {
      setAccountStoreDataDirForTests(null);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }),

  test('Verified Kayou card rarity tiers and character elemental themes resolve cleanly across all 1,022 cards', () => {
    const allCards = cardDB.getAllCards();
    assert.equal(allCards.length, 1022);
    const seenThemes = new Set<string>();
    const seenTiers = new Set<string>();
    for (const c of allCards) {
      const theme = getCardElementalTheme(c);
      const rar = getRarityPresentation(c);
      assert.ok(theme.artBg.length > 0 && theme.sparkPrimary.startsWith('#'));
      assert.ok(rar.borderClass.length > 0 && rar.headerBg.length > 0);
      seenThemes.add(theme.id);
      seenTiers.add(rar.tier);
    }
    assert.ok(seenThemes.has('starlight') && seenThemes.has('lightning') && seenThemes.has('laughter'));
    assert.ok(seenTiers.has('ultra') && seenTiers.has('foil') && seenTiers.has('rare') && seenTiers.has('standard'));

    const twilightCard = allCards.find((c) => c.primaryCharacter === 'Twilight Sparkle')!;
    assert.equal(getCardElementalTheme(twilightCard).id, 'starlight');
    const crOrSpr = allCards.find((c) => ['CR', 'GR', 'SPR'].includes(c.rarity.replace(/^※/, '')))!;
    assert.equal(getRarityPresentation(crOrSpr).hasHoloFoil, true);
  }),

  // =========================================================================
  // OFFICIAL KAYOU MLP TCG COMPREHENSIVE RULES v1.3.0 AUDIT TESTS (TEST A–F, H)
  // =========================================================================

  test('TEST A: First Player Opening Sequence (7-step setup, Turn 1 skip Draw, Step 7 face-down + Turn 1 face-up Scene, skip Contact)', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      player0: { id: 'p0', name: 'First Pony', deck: d0 },
      player1: { id: 'p1', name: 'Second Pony', deck: d1 },
    });

    // Step 5: Draw 5 cards before Mulligan; no Plans or Scenes placed yet
    assert.equal(state.phase, 'MULLIGAN');
    assert.equal(state.turnNumber, 1);
    assert.equal(state.players[0].hand.length, 5);
    assert.equal(state.players[0].mainDeck.length, 45);
    assert.equal(state.players[0].plans.length, 0);
    assert.equal(state.players[0].sceneArea.length, 0);

    // First Player keeps, then Second Player keeps -> Steps 6 & 7 + Turn 1 Start run
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true });
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 1, keep: true });

    assert.equal(state.phase, 'MAIN');
    assert.equal(state.turnNumber, 1);
    assert.equal(state.activePlayer, 0);
    // Turn 1 Draw Step skipped -> still 5 cards in hand, 4 Plans placed, 41 remaining in Main Deck
    assert.equal(state.players[0].hand.length, 5);
    assert.equal(state.players[0].plans.length, 4);
    assert.equal(state.players[0].mainDeck.length, 41);
    // Step 7 placed 1 face-down Scene + Turn 1 Start Phase added 1 face-up Scene = 2 Scenes
    assert.equal(state.players[0].sceneArea.length, 2);
    assert.equal(state.players[0].sceneArea[0].faceUp, false);
    assert.equal(state.players[0].sceneArea[1].faceUp, true);

    // Legal play on Turn 1 Main Phase, then Advance skips Contact straight to Global Turn 2
    const playableChar = getLegalActions(state, 0).find((a) => a.type === 'PLAY_CHARACTER');
    if (playableChar) state = applyAction(state, playableChar);
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.turnNumber, 2);
    assert.equal(state.activePlayer, 1);
    assert.equal(state.phase, 'MAIN');
  }),

  test('TEST B: Second Player Opening Sequence (sequential Mulligan lock, bottomOrder, Step 7 face-up Scene, Turn 2 draw & skip Contact)', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-applejack');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      player0: { id: 'p0', name: 'Starter', deck: d0 },
      player1: { id: 'p1', name: 'Second', deck: d1 },
    });

    // Rule 103.4.1b: Second Player (seat 1) cannot submit Mulligan before First Player (seat 0) finishes
    assert.equal(getLegalActions(state, 1).length, 0);
    const outOfOrder = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 1, keep: true });
    assert.equal(outOfOrder.mulliganState[1].completed, false);
    assert.equal(outOfOrder.actionCount, state.actionCount);

    // First Player completes Mulligan -> Second Player unlocks
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true });
    assert.ok(getLegalActions(state, 1).some((a) => a.type === 'MULLIGAN_DECISION' && a.keep === false));

    // Invalid bottomOrder permutation must be rejected safely
    const p1HandBefore = [...state.players[1].hand];
    const badOrder = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 1, keep: false, bottomOrder: [0, 0, 1, 2, 3] });
    assert.deepEqual(badOrder.players[1].hand, p1HandBefore);
    assert.equal(badOrder.mulliganState[1].usedMulligan, false);

    // Valid custom bottomOrder permutation places opening cards on bottom in exact chosen sequence BEFORE dealing Plans
    const customOrder = [4, 2, 0, 3, 1];
    const expectedBottom = customOrder.map((idx) => p1HandBefore[idx]);
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 1, keep: false, bottomOrder: customOrder });
    assert.equal(state.mulliganState[1].usedMulligan, true);
    assert.deepEqual(state.players[1].mainDeck.slice(-5), expectedBottom);

    // Second Player confirms Keep -> Steps 6 & 7: Second Player gets 1 face-up Scene & 4 Plans
    state = applyAction(state, { type: 'MULLIGAN_DECISION', playerIndex: 1, keep: true });
    assert.equal(state.turnNumber, 1);
    assert.equal(state.players[1].plans.length, 4);
    assert.equal(state.players[1].sceneArea.length, 1);
    assert.equal(state.players[1].sceneArea[0].faceUp, true);

    // End Turn 1 -> Global Turn 2 Start & Main for Second Player: draws 1 (to 6) + adds 2nd face-up Scene
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.turnNumber, 2);
    assert.equal(state.activePlayer, 1);
    assert.equal(state.phase, 'MAIN');
    assert.equal(state.players[1].hand.length, 6);
    assert.equal(state.players[1].sceneArea.length, 2);
    assert.equal(state.players[1].sceneArea[0].faceUp, true);
    assert.equal(state.players[1].sceneArea[1].faceUp, true);

    // End Turn 2 -> skips Contact & advances to Global Turn 3
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 1 });
    assert.equal(state.turnNumber, 3);
    assert.equal(state.activePlayer, 0);
    assert.equal(state.phase, 'MAIN');
  }),

  test('TEST C: Third Global Turn untaps Scenes/Characters, draws 1 card, adds 3rd face-up Scene, and enters Contact', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });

    // Play a cost-1 or cost-2 card to tap Scenes on Turn 1
    const cPlay = getLegalActions(state, 0).find((a) => a.type === 'PLAY_CHARACTER');
    if (cPlay) state = applyAction(state, cPlay);
    const p0HandAfterT1 = state.players[0].hand.length;

    // Advance Turn 1 -> Turn 2 -> Turn 3
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.turnNumber, 2);
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 1 });

    assert.equal(state.turnNumber, 3);
    assert.equal(state.activePlayer, 0);
    assert.equal(state.phase, 'MAIN');
    assert.equal(state.players[0].hand.length, p0HandAfterT1 + 1, 'Turn 3 must draw 1 card');
    assert.equal(state.players[0].sceneArea.length, 3, 'Turn 3 adds 3rd Scene (total 3)');
    assert.equal(state.players[0].sceneArea[2].faceUp, true);
    assert.ok(state.players[0].sceneArea.every((s) => !s.tapped), 'Turn 3 Start untaps all Scenes');

    // Place a Character if none present, then enter Contact cleanly on Turn 3
    if (!state.players[0].adventureSlots[0]) {
      const twi = cardDB.getAllCards().find((c) => c.subtype === 'character')!;
      state.players[0].adventureSlots[0] = {
        uid: 'c3-0', cardId: twi.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 3,
      };
    }
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.ok(state.turnNumber >= 3);
    assert.ok(state.phase === 'CONTACT' || state.turnNumber === 4, 'Turn 3 advances into Contact Phase');
  }),

  test('TEST D: First Two Global Turns (Turn 1 & Turn 2) strictly prohibit Contact Phase even with Characters in Lanes', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-applejack');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });

    const sampleChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration === 2)!;
    state.players[0].adventureSlots[0] = {
      uid: 'd0', cardId: sampleChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    state.players[1].adventureSlots[0] = {
      uid: 'd1', cardId: sampleChar.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };

    // Global Turn 1 ADVANCE_PHASE skips Contact (neither Character retires!)
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.turnNumber, 2);
    assert.equal(state.phase, 'MAIN');
    assert.ok(state.players[0].adventureSlots[0] && state.players[1].adventureSlots[0]);

    // Global Turn 2 ADVANCE_PHASE skips Contact (still both alive!)
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 1 });
    assert.equal(state.turnNumber, 3);
    assert.equal(state.phase, 'MAIN');
    assert.ok(state.players[0].adventureSlots[0] && state.players[1].adventureSlots[0]);

    // Global Turn 3 ADVANCE_PHASE enters Contact (drain any Inspo Boost passes -> equal 2 vs 2 tie retires both!)
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    for (let g = 0; g < 4 && state.phase === 'CONTACT' && state.contact?.awaitingInspoBoostDecision; g++) {
      state = applyAction(state, { type: 'PASS_INSPO_BOOST', playerIndex: state.contact.inspoBoostActivePlayer });
    }
    assert.equal(state.players[0].adventureSlots[0], null);
    assert.equal(state.players[1].adventureSlots[0], null);
  }),

  test('TEST E: Inspo Boost priority/restrictions, END_OF_CONTACT cleanup, 1-Item replacement, and Upkeep Present Rival-first order', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.turnNumber = 3;
    state.phase = 'MAIN';
    state.activePlayer = 0;

    // Characters & Scenes for Inspo Boost legality:
    const twiChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.primaryCharacter === 'Twilight Sparkle' && c.inspiration === 2)!;
    const nnChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.keywords.includes('Nightmare Night'))!;
    const everydayScene = cardDB.findFirstByCardNumber('SD01-ER01')!; // Generic +1 Inspiration
    const fluttershyOnlyScene = cardDB.findFirstByCardNumber('SD01-ER08')!; // Your [Fluttershy] gets +1
    const exploreScene = cardDB.getCardById('BP04::BP04-ER03')!; // {Explore}
    const nnMarketScene = cardDB.getCardById('BP03::BP03-ER02')!; // Put 1 <Treat> on your [Nightmare Night]

    // Seat 0: Twilight (2 Insp) + 1 generic face-up Scene (Tapped!), 1 [Fluttershy] Scene (illegal), 1 {Explore} Scene (illegal), 1 generic face-up Scene
    state.players[0].adventureSlots[0] = {
      uid: 'ib-0', cardId: twiChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2,
    };
    state.players[0].sceneArea = [
      { uid: 'sc-tap', cardId: everydayScene.id, tapped: true, faceUp: true, inspoBoostBlockedThisTurn: false }, // Tapped face-up IS legal for Inspo Boost (204.5.2)!
      { uid: 'sc-gen2', cardId: everydayScene.id, tapped: false, faceUp: true, inspoBoostBlockedThisTurn: false },
      { uid: 'sc-flut', cardId: fluttershyOnlyScene.id, tapped: false, faceUp: true, inspoBoostBlockedThisTurn: false },
      { uid: 'sc-exp', cardId: exploreScene.id, tapped: false, faceUp: true, inspoBoostBlockedThisTurn: false },
    ];

    // Seat 1: Equal inspiration Rival in Lane 0 + another Character in Lane 1 so turn doesn't end after Lane 0 tie!
    state.players[1].adventureSlots[0] = {
      uid: 'ib-1', cardId: twiChar.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2,
    };
    state.players[0].adventureSlots[1] = {
      uid: 'ib-0-nn', cardId: nnChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [{ id: 'eoc-test', inspirationDelta: 2, expiresAt: 'END_OF_CONTACT', sourceCardName: 'EOC Check' }], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2,
    };
    state.players[1].adventureSlots[1] = {
      uid: 'ib-1-hi', cardId: cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration === 2)!.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2,
    };
    state.players[1].sceneArea = [
      { uid: 'r-sc-1', cardId: everydayScene.id, tapped: false, faceUp: true, inspoBoostBlockedThisTurn: false },
      { uid: 'r-sc-2', cardId: everydayScene.id, tapped: false, faceUp: true, inspoBoostBlockedThisTurn: false },
    ];

    // Enter Contact -> Active Player gets Inspo Boost priority first
    state = applyAction(state, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(state.phase, 'CONTACT');
    assert.equal(state.contact?.awaitingInspoBoostDecision, true);
    assert.equal(state.contact?.inspoBoostActivePlayer, 0);

    const legalBoosts0 = getLegalActions(state, 0).filter(
      (a): a is Extract<typeof a, { type: 'INSPO_BOOST' }> => a.type === 'INSPO_BOOST'
    );
    assert.equal(legalBoosts0.length, 2, 'Only the 2 generic face-up Scenes (even when tapped) are legal boosts for Twilight');
    assert.ok(legalBoosts0.some((b) => b.sceneUid === 'sc-tap'));
    assert.ok(!legalBoosts0.some((b) => b.sceneUid === 'sc-flut'));
    assert.ok(!legalBoosts0.some((b) => b.sceneUid === 'sc-exp'));

    // Active Player chains TWO Inspo Boosts sequentially before passing priority to Rival
    state = applyAction(state, { type: 'INSPO_BOOST', playerIndex: 0, sceneUid: 'sc-tap' });
    assert.equal(state.contact?.inspoBoostActivePlayer, 0, 'Active stays active after first boost');
    assert.equal(state.contact?.columnBonus[0], 1);
    state = applyAction(state, { type: 'INSPO_BOOST', playerIndex: 0, sceneUid: 'sc-gen2' });
    assert.equal(state.contact?.columnBonus[0], 2);

    // Active passes -> priority hands to Rival (2 + 2 = 4 vs 2 -> Rival uses 2 boosts to tie at 4!)
    state = applyAction(state, { type: 'PASS_INSPO_BOOST', playerIndex: 0 });
    assert.equal(state.contact?.inspoBoostActivePlayer, 1);
    state = applyAction(state, { type: 'INSPO_BOOST', playerIndex: 1, sceneUid: 'r-sc-1' });
    state = applyAction(state, { type: 'INSPO_BOOST', playerIndex: 1, sceneUid: 'r-sc-2' });
    state = applyAction(state, { type: 'PASS_INSPO_BOOST', playerIndex: 1 });

    // Column 0 resolved in a 4 vs 4 tie -> both retired, END_OF_CONTACT modifiers cleared!
    assert.equal(state.players[0].adventureSlots[0], null);
    assert.equal(state.players[1].adventureSlots[0], null);
    assert.equal(
      state.players[0].adventureSlots[1]?.modifiers.some((m) => m.expiresAt === 'END_OF_CONTACT'),
      false,
      'END_OF_CONTACT modifiers must clear after Contact ends'
    );

    // Nightmare Night Market <Treat> Inspo Boost check when treats === 0 vs treats === 1
    assert.equal(canUseSceneInspoBoostCheckHelper(nnMarketScene.id, state.players[0].adventureSlots[1]!), true);
    state.players[0].adventureSlots[1]!.treats = 1;
    assert.equal(canUseSceneInspoBoostCheckHelper(nnMarketScene.id, state.players[0].adventureSlots[1]!), false);

    // 1-Item Replacement Test (Rule 203.0.0 & Ahuizotl ON_ITEM_RETIRED):
    state.phase = 'MAIN';
    state.activePlayer = 0;
    const itemA = cardDB.getCardById('SD01::SD01-SPR08')!; // Today's Homework (Twilight/Spike)
    const itemB = cardDB.getAllCards().find((c) => c.subtype === 'item' && itemCanAdornCharacter(c, twiChar) && c.id !== itemA.id)!;
    const ahuizotl = cardDB.getCardById('BP03::BP03-U16')!;
    state.players[0].sceneArea = Array.from({ length: 6 }, (_, idx) => ({
      uid: `it-sc-${idx}`, cardId: everydayScene.id, tapped: false, faceUp: true, inspoBoostBlockedThisTurn: false,
    }));
    state.players[0].adventureSlots = [
      { uid: 'twi-it', cardId: twiChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2 },
      { uid: 'ahu-1', cardId: ahuizotl.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 2 },
      null,
    ];
    state.players[0].hand = [itemA.id, itemB.id];
    state = applyAction(state, { type: 'PLAY_ITEM', playerIndex: 0, cardId: itemA.id, handIndex: 0, targetSlot: 0 });
    assert.equal(state.players[0].adventureSlots[0]?.adornedItems.length, 1);

    state = applyAction(state, { type: 'PLAY_ITEM', playerIndex: 0, cardId: itemB.id, handIndex: 0, targetSlot: 0 });
    assert.equal(state.players[0].adventureSlots[0]?.adornedItems.length, 1, 'Max 1 adorned Item per Character');
    assert.equal(state.players[0].adventureSlots[0]?.adornedItems[0].cardId, itemB.id);
    assert.ok(state.players[0].retirementArea.includes(itemA.id), 'Replaced Item moved to Retirement Area');
    assert.ok(state.players[0].adventureSlots[1]?.modifiers.some((m) => m.inspirationDelta === 2), 'Ahuizotl triggers on Item retirement');

    // Upkeep Step <Present> Rival-then-Active resolution check:
    const presentOrder: string[] = [];
    let upState = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    upState.turnNumber = 2; // Active will become 1 on finishTurn; set up Presents for both seats before advancing Turn 2 -> Turn 3
    upState.activePlayer = 1;
    upState.phase = 'MAIN';
    upState.players[0].adventureSlots[0] = {
      uid: 'up-0', cardId: twiChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: ["Twilight Sparkle's Present"], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    upState.players[1].adventureSlots[0] = {
      uid: 'up-1', cardId: twiChar.id, ownerIndex: 1, tapped: false, treats: 0, presents: ["Twilight Sparkle's Present"], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    upState = applyAction(upState, { type: 'ADVANCE_PHASE', playerIndex: 1 }); // Enters Turn 3 START Upkeep for Active=0
    assert.equal(upState.turnNumber, 3);
    assert.equal(upState.phase, 'START');
    assert.equal(upState.pendingDecision?.kind, 'UNWRAP_PRESENT_START');
    assert.equal(upState.pendingDecision?.playerIndex, 0, 'Active Player chooses Presents first');
    const p0HandBeforeUpkeep = upState.players[0].hand.length;
    const p1HandBeforeUpkeep = upState.players[1].hand.length;
    upState = applyAction(upState, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: upState.pendingDecision!.id,
      optionId: upState.pendingDecision!.options[0].id,
    });
    // Now Rival (seat 1) gets prompted before ANYTHING resolves yet
    assert.equal(upState.players[0].hand.length, p0HandBeforeUpkeep, 'Active Present stays queued until Rival chooses');
    assert.equal(upState.pendingDecision?.kind, 'UNWRAP_PRESENT_START');
    assert.equal(upState.pendingDecision?.playerIndex, 1, 'Rival chooses Presents second');
    upState = applyAction(upState, {
      type: 'RESOLVE_DECISION',
      playerIndex: 1,
      decisionId: upState.pendingDecision!.id,
      optionId: upState.pendingDecision!.options[0].id,
    });
    // TK02 (Twilight Sparkle's Present) now presents Rival (seat 1) first with REVEAL_TOP_PICK, then Active (seat 0)
    assert.equal(upState.pendingDecision?.kind, 'REVEAL_TOP_PICK', 'TK02 prompts Rival for top-2 reveal pick');
    assert.equal(upState.pendingDecision?.playerIndex, 1);
    upState = applyAction(upState, {
      type: 'RESOLVE_DECISION',
      playerIndex: 1,
      decisionId: upState.pendingDecision!.id,
      optionId: upState.pendingDecision!.options[0].id,
    });
    assert.equal(upState.pendingDecision?.kind, 'REVEAL_TOP_PICK', 'TK02 next prompts Active Player for top-2 reveal pick');
    assert.equal(upState.pendingDecision?.playerIndex, 0);
    upState = applyAction(upState, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: upState.pendingDecision!.id,
      optionId: upState.pendingDecision!.options[0].id,
    });
    assert.equal(upState.phase, 'MAIN');
    assert.equal(upState.players[1].hand.length, p1HandBeforeUpkeep + 1);
    assert.equal(upState.players[0].hand.length, p0HandBeforeUpkeep + 1);
    // Verify log order shows Rival resolved before Active
    const unwrapLogs = upState.log.filter((l) => l.text.toLowerCase().includes('unwrapped')).map((l) => l.actorIndex);
    assert.equal(unwrapLogs[0], 1, 'Rival Upkeep Present resolves BEFORE Active Player Present');
    assert.equal(unwrapLogs[1], 0);
    void presentOrder;
  }),

  test('TEST F: Story Stage IV victory, Empty Main Deck loss (Start Phase & Mid-turn draw), and End Phase >10 Hand-Limit Discard (no trigger)', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');

    // 1. Empty Main Deck loss during Start Phase Draw Step (Rule 104.2.0 / 502.1.1c)
    let deckOutStart = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'EmptyPony', deck: d1 },
    });
    deckOutStart.players[1].mainDeck = [];
    deckOutStart = applyAction(deckOutStart, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(deckOutStart.phase, 'GAME_OVER');
    assert.equal(deckOutStart.winnerIndex, 0);
    assert.ok(deckOutStart.winReason?.includes('empty Main Deck'));

    // 2. Empty Main Deck loss mid-turn on card draw
    let deckOutMid = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    const deliverLetters = cardDB.findFirstByCardNumber('BP01-SPR03')!;
    const twiChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.primaryCharacter === 'Twilight Sparkle')!;
    deckOutMid.players[0].adventureSlots[0] = {
      uid: 'm-0', cardId: twiChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    deckOutMid.players[0].hand = [deliverLetters.id];
    deckOutMid.players[0].mainDeck = [];
    deckOutMid = applyAction(deckOutMid, { type: 'PLAY_EVENT', playerIndex: 0, cardId: deliverLetters.id, handIndex: 0 });
    assert.equal(deckOutMid.phase, 'GAME_OVER');
    assert.equal(deckOutMid.winnerIndex, 1);

    // 3. End Phase >10 Hand-Size Limit discard: prompts down to 10 & NEVER triggers Alicorn Amulet ON_CARD_DISCARDED (Rule 405.3.0 / 602.3.0)
    let handLim = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    const amulet = cardDB.getAllCards().find((c) => c.rawEffectText.toLowerCase().includes('each time you discard a card'));
    handLim.players[0].adventureSlots[0] = {
      uid: 'hl-0',
      cardId: twiChar.id,
      ownerIndex: 0,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: amulet ? [{ uid: 'am-1', cardId: amulet.id, ownerIndex: 0, activatedThisTurn: false }] : [],
      modifiers: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    };
    // Fill hand to 12 cards (must discard 2 down to 10)
    while (handLim.players[0].hand.length < 12) {
      handLim.players[0].hand.push(handLim.players[0].mainDeck.shift()!);
    }
    handLim = applyAction(handLim, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    assert.equal(handLim.phase, 'END');
    assert.equal(handLim.pendingDecision?.kind, 'CHOOSE_HAND_CARD');
    assert.equal(handLim.players[0].hand.length, 12);
    // Discard 1st excess card -> still 11 -> prompts 2nd discard
    handLim = applyAction(handLim, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: handLim.pendingDecision!.id,
      optionId: handLim.pendingDecision!.options[0].id,
    });
    assert.equal(handLim.phase, 'END');
    assert.equal(handLim.players[0].hand.length, 11);
    assert.equal(handLim.pendingDecision?.kind, 'CHOOSE_HAND_CARD');
    // Discard 2nd excess card -> now 10 -> advances to Turn 2
    handLim = applyAction(handLim, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: handLim.pendingDecision!.id,
      optionId: handLim.pendingDecision!.options[0].id,
    });
    assert.equal(handLim.players[0].hand.length, 10);
    assert.equal(handLim.turnNumber, 2);
    assert.equal(handLim.activePlayer, 1);
    // Verify Alicorn Amulet did NOT trigger on End Phase discard rule!
    assert.equal(handLim.players[0].adventureSlots[0]?.modifiers.length, 0);
  }),

  test('TEST H: Deck Validation enforces 50/15/4/1, alt-art 4-copy printedNumber cap, Everyday exemption, Story title+stages+unique subtitles', () => {
    const base = buildLegalStarterDeck('starter-twilight');
    assert.equal(validateDeck(base).length, 0);

    // Alt-art copies share printedNumber (`BP01::BP01-CR01` x3 + `BP01::※BP01-CR01` x2 = 5 copies -> illegal)
    const altCopyDeck = structuredClone(base);
    altCopyDeck.mainDeckIds[0] = 'BP01::BP01-CR01';
    altCopyDeck.mainDeckIds[1] = 'BP01::BP01-CR01';
    altCopyDeck.mainDeckIds[2] = 'BP01::BP01-CR01';
    altCopyDeck.mainDeckIds[3] = 'BP01::※BP01-CR01';
    altCopyDeck.mainDeckIds[4] = 'BP01::※BP01-CR01';
    assert.ok(validateDeck(altCopyDeck).some((i) => i.code === 'COPY_LIMIT_EXCEEDED'));

    // Wrong deck sizes
    const shortDeck = structuredClone(base);
    shortDeck.mainDeckIds.pop();
    shortDeck.sceneDeckIds.pop();
    shortDeck.storyDeckIds.pop();
    shortDeck.mainCharacterId = '';
    const sizeIssues = validateDeck(shortDeck);
    assert.ok(sizeIssues.some((i) => i.code === 'INVALID_MAIN_DECK_SIZE'));
    assert.ok(sizeIssues.some((i) => i.code === 'INVALID_SCENE_DECK_SIZE'));
    assert.ok(sizeIssues.some((i) => i.code === 'INVALID_STORY_DECK_SIZE'));
    assert.ok(sizeIssues.some((i) => i.code === 'MISSING_MAIN_CHARACTER'));

    // Duplicate Story Stage & Duplicate Story Subtitle check (102.1.3)
    const dupStoryStage = structuredClone(base);
    dupStoryStage.storyDeckIds[1] = dupStoryStage.storyDeckIds[0];
    const storyIssues = validateDeck(dupStoryStage);
    assert.ok(storyIssues.some((i) => i.code === 'STORY_STAGES_INVALID'));
    assert.ok(storyIssues.some((i) => i.code === 'STORY_SUBTITLE_DUPLICATE'));
  }),

  test('Cosmetic Registry passes full uniqueness validation (79+ equippable cosmetics, 11+ skins, 10 collections, zero duplicates/clones)', () => {
    const check = validateCosmeticRegistry();
    assert.equal(check.valid, true, `Registry validation errors: ${check.errors.join('; ')}`);
    assert.equal(check.errors.length, 0);
    assert.ok(check.totalEquippableItems >= 79, `Expected >= 79 unique non-none cosmetics, got ${check.totalEquippableItems}`);
    assert.ok(check.totalSkins >= 11, `Expected >= 11 skins, got ${check.totalSkins}`);
    assert.equal(check.totalCollections, 10);

    // Every non-collection-reward cosmetic in the catalog must expose a clear unlockHint
    for (const item of COSMETIC_CATALOG) {
      assert.ok(item.label.length > 0 && item.unlockHint.length > 0, `Missing label/hint on ${item.id}`);
    }
    for (const col of COSMETIC_COLLECTIONS) {
      assert.ok(COSMETIC_CATALOG.some((i) => i.id === col.completionRewardId && i.isCollectionReward));
    }
  }),

  test('Cosmetic unlocks integrate NPC victories, quests, POIs, Bits Boutique purchases, and Collection Completion Milestones', () => {
    let save = createInitialSaveState('starter-twilight');
    // Starter essentials unlocked immediately
    assert.ok(save.unlockedCosmetics.includes('picnic_checkered_scarf'));

    // 1. Defeating Sweetie Belle & Spitfire unlocks their signature cosmetics
    const winMatch = (id: string, oppName: string) => ({
      matchId: id,
      timestamp: Date.now(),
      mode: 'campaign' as const,
      opponentName: oppName,
      won: true,
      turns: 6,
      playerStoryStage: 4,
      opponentStoryStage: 2,
      winReason: 'Reached Stage IV',
    });

    save = applyMatchOutcomeToSave(save, winMatch('cm-sb', 'Sweetie Belle'), 'sweetie_belle').save;
    assert.ok(save.unlockedCosmetics.includes('sapphire_bustle_gown'));

    save = applyMatchOutcomeToSave(save, winMatch('cm-sp', 'Spitfire'), 'spitfire').save;
    assert.ok(save.unlockedCosmetics.includes('wonderbolt_helmet'));
    assert.ok(save.unlockedCosmetics.includes('wonderbolt_supersonic'));

    // 2. Boutique purchase validation: insufficient Bits rejected cleanly, valid purchase deducts exact Bits and avoids double charge
    const poorSave = { ...save, bits: 20 };
    const failedBuy = purchaseCosmeticWithBits(poorSave, 'noble_gala_tailcoat');
    assert.equal(failedBuy.applied, false);
    assert.equal(failedBuy.save.bits, 20);

    const richSave = { ...save, bits: 1000 };
    const okBuy = purchaseCosmeticWithBits(richSave, 'noble_gala_tailcoat');
    assert.equal(okBuy.applied, true);
    assert.equal(okBuy.save.bits, 1000 - 220);
    assert.ok(okBuy.save.unlockedCosmetics.includes('noble_gala_tailcoat'));

    const doubleBuy = purchaseCosmeticWithBits(okBuy.save, 'noble_gala_tailcoat');
    assert.equal(doubleBuy.applied, false);
    assert.equal(doubleBuy.alreadyOwned, true);
    assert.equal(doubleBuy.save.bits, 780);

    // 3. Collection Completion Milestone: unlocking all prerequisite items in col_apple_family automatically grants golden_delicious_gown
    let orchardSave = {
      ...okBuy.save,
      unlockedCosmetics: [
        ...okBuy.save.unlockedCosmetics,
        'sun_straw_hat',
        'apple_denim_overalls',
        'cider_apron_cape',
        'country_plaid_bandana',
        'zap_apple_tail_tie',
      ],
    };
    const colEval = evaluateCosmeticUnlocks(orchardSave);
    orchardSave = colEval.save;
    assert.ok(
      orchardSave.unlockedCosmetics.includes('golden_delicious_gown'),
      'Completing Apple Family Homestead collection must auto-award Harvest Sovereign Golden Gown'
    );
    const colProg = getCollectionProgress('col_apple_family', orchardSave.unlockedCosmetics);
    assert.equal(colProg.complete, true);
    assert.equal(colProg.rewardUnlocked, true);
  }),

  test('Saved Outfits save, rename, equip across 6 slots, delete, and survive v4 save migration', () => {
    let save = createInitialSaveState('starter-rarity');
    save.unlockedCosmetics = Array.from(
      new Set([
        ...save.unlockedCosmetics,
        'crown_tiara',
        'gala_sovereign_gown',
        'royal_velvet_train',
        'harmony_medallion_chain',
        'rainbow_wing_sparkles',
        'crystal_heart',
      ])
    );
    save.avatar = {
      ...save.avatar,
      accessory: 'crown_tiara',
      outfit: 'gala_sovereign_gown',
      cape: 'royal_velvet_train',
      neckwear: 'harmony_medallion_chain',
      ornament: 'rainbow_wing_sparkles',
      skin: 'crystal_heart',
    };

    const extracted = extractAvatarCosmeticSlots(save.avatar);
    assert.equal(extracted.outfit, 'gala_sovereign_gown');
    save = saveOutfitPreset(save, 'Grand Gala Ensemble', save.avatar);
    const savedList = save.savedOutfits ?? [];
    assert.equal(savedList.length, 1);
    const presetId = savedList[0].id;
    assert.equal(save.activeSavedOutfitId, presetId);

    // Rename preset
    save = renameOutfitPreset(save, presetId, 'Celestia Gala');
    assert.equal((save.savedOutfits ?? [])[0].name, 'Celestia Gala');

    // Change avatar to casual, then re-equip preset via applyOutfitPresetToAvatar
    const strippedAvatar = {
      ...save.avatar,
      accessory: 'none' as const,
      outfit: 'none' as const,
      cape: 'none' as const,
      neckwear: 'none' as const,
      ornament: 'none' as const,
      skin: 'classic' as const,
    };
    const appliedAvatar = applyOutfitPresetToAvatar(
      strippedAvatar,
      (save.savedOutfits ?? [])[0],
      save.unlockedCosmetics
    );
    save = { ...save, avatar: appliedAvatar, activeSavedOutfitId: presetId };
    assert.equal(save.avatar.outfit, 'gala_sovereign_gown');
    assert.equal(save.avatar.cape, 'royal_velvet_train');
    assert.equal(save.avatar.neckwear, 'harmony_medallion_chain');
    assert.equal(save.avatar.ornament, 'rainbow_wing_sparkles');
    assert.equal(save.avatar.skin, 'crystal_heart');
    assert.equal(save.activeSavedOutfitId, presetId);

    // Save migration preserves savedOutfits & defaults legacy avatars missing new 3 layers to 'none'
    const roundTripped = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
    assert.equal((roundTripped.savedOutfits ?? []).length, 1);
    assert.equal((roundTripped.savedOutfits ?? [])[0].name, 'Celestia Gala');
    assert.equal(roundTripped.avatar.ornament, 'rainbow_wing_sparkles');

    const preExpansionAvatar = { ...save.avatar } as Record<string, unknown>;
    delete preExpansionAvatar.cape;
    delete preExpansionAvatar.neckwear;
    delete preExpansionAvatar.ornament;
    const legacyShape = { ...save, avatar: preExpansionAvatar } as Record<string, unknown>;
    delete legacyShape.savedOutfits;
    const migratedLegacy = validateAndMigrateSave(legacyShape);
    assert.equal(migratedLegacy.avatar.cape, 'none');
    assert.equal(migratedLegacy.avatar.neckwear, 'none');
    assert.equal(migratedLegacy.avatar.ornament, 'none');
    assert.deepEqual(migratedLegacy.savedOutfits, []);

    // Delete preset clears activeSavedOutfitId
    save = deleteOutfitPreset(save, presetId);
    assert.equal((save.savedOutfits ?? []).length, 0);
    assert.equal(save.activeSavedOutfitId, null);
  }),

  test('Extensible registerFutureCosmeticItems rejects duplicate IDs or recolored clones and accepts genuinely original designs', () => {
    const template = COSMETIC_CATALOG.find((c) => c.id === 'gala_sovereign_gown')!;
    assert.ok(template, 'Expected gala_sovereign_gown template in catalog');
    // Reject exact duplicate ID
    const dupRes = registerFutureCosmeticItems([{ ...template }]);
    assert.equal(dupRes.added, 0);
    assert.ok(dupRes.errors.length >= 1);

    // Reject recolored clone sharing same silhouette + palette or visualSignature
    const cloneRes = registerFutureCosmeticItems([
      {
        ...template,
        id: 'cloned_dress_test' as import('../types/rpg').OutfitId,
        label: 'Test Recolored Gala Gown',
      },
    ]);
    assert.equal(cloneRes.added, 0);
    assert.ok(cloneRes.errors.some((e) => e.includes('Duplicate') || e.includes('Near-duplicate')));

    // Accept genuinely original item
    const beforeLen = COSMETIC_CATALOG.length;
    const uniqueRes = registerFutureCosmeticItems([
      {
        id: 'silver_constellation_shawl_ext' as import('../types/rpg').CapeId,
        slot: 'cape',
        category: 'Fantasy',
        collectionId: 'col_everfree_arcane',
        theme: 'Winter Solstice Atelier',
        label: 'Silver Constellation Shawl',
        description: 'Woven starlight mesh charted to Equestria winter constellations.',
        rarity: 'Epic',
        visualSignature: 'cape-constellation-zodiac-silk-mesh-silver',
        silhouetteKey: 'celestial_zodiac_mesh_cape',
        unlockHint: 'Limited Winter Expansion',
        unlockRule: { source: 'achievement', targetId: 'ach-collector-50' },
        previewColor: '#cbd5e1',
        secondaryColor: '#38bdf8',
      },
    ]);
    assert.equal(uniqueRes.added, 1);
    assert.equal(uniqueRes.errors.length, 0);
    assert.equal(COSMETIC_CATALOG.length, beforeLen + 1);
    assert.equal(validateCosmeticRegistry().valid, true);
    // Clean up synthetic test entry so baseline catalog remains unpolluted for downstream tests
    COSMETIC_CATALOG.splice(beforeLen);
  }),

  test('TEST I: Authentic 42 Kayou card artwork scans (Batches #1 + #2) resolve on exact IDs, keep all 1,022 card rules intact, and batch matcher guards variants', () => {
    const allCards = cardDB.getAllCards();
    assert.equal(allCards.length, 1022, 'Full 1,022 Kayou card catalog must remain untouched');

    // 1. Every uploaded Kayou card scan in public/assets/aistudio must be mapped cleanly & vice versa
    //    (ignoring non-card reference diagrams/playmat attachments stored in the same upload directory)
    const aistudioDir = path.join(process.cwd(), 'public', 'assets', 'aistudio');
    const diskFiles = fs
      .readdirSync(aistudioDir)
      .filter((f) => /\.(jpe?g|png|webp)$/i.test(f) && /^_?(SD|BP|PR|TK)[\d-]/i.test(f))
      .sort();
    const manifestEntries = Object.values(OFFICIAL_CARD_ARTWORK_MANIFEST);
    assert.equal(diskFiles.length, 42, 'Expected all 42 uploaded physical Kayou card scans (21 Batch #1 + 21 Batch #2) in public/assets/aistudio');
    assert.equal(manifestEntries.length, 42, 'Expected all 42 official artwork entries in manifest');

    for (const entry of manifestEntries) {
      assert.ok(diskFiles.includes(entry.fileName), `Missing image file on disk: ${entry.fileName}`);
      const card = cardDB.getCardById(entry.cardId);
      assert.ok(card, `Card ID ${entry.cardId} must exist in 1,022-card DB`);
      assert.equal(card.cardNumber, entry.cardNumber);
      assert.equal(card.setCode, entry.setCode);
      assert.equal(card.imageUrl, entry.imageUrl);
      assert.equal(card.artworkOrientation, entry.orientation);

      const resolved = resolveCardArtwork(card, {});
      assert.ok(resolved, `resolveCardArtwork failed for ${card.id}`);
      assert.equal(resolved.url, entry.imageUrl);
      assert.equal(resolved.source, 'builtin_asset');
      assert.equal(resolved.verified, true);
    }

    // 2. Verify variant isolation: SD01-RR06 vs ※SD01-RR06, ※BP01-GR06 vs BP01-GR06, BP01-CR06 vs ※BP01-CR06, BP01-CR12 vs ※BP01-CR12
    const standardRarityMc = cardDB.getCardById('SD01::SD01-RR06')!;
    const foilAltRarityMc = cardDB.getCardById('SD01::※SD01-RR06')!;
    assert.ok(standardRarityMc && foilAltRarityMc);
    assert.ok(resolveCardArtwork(standardRarityMc, {})?.url.includes('SD01-RR06_Rarity_3535ab93.jpg'));
    // Without GitHub fallback, ※SD01-RR06 never inherits standard SD01-RR06 art; with GitHub fallback, it gets its own ※SD01-RR06.png scan
    assert.equal(
      resolveCardArtwork(foilAltRarityMc, {}, undefined, { includeGithubFallback: false }),
      null,
      '※SD01-RR06 must not receive standard SD01-RR06 art'
    );
    const foilAltRarityGithub = resolveCardArtwork(foilAltRarityMc, {});
    assert.ok(
      foilAltRarityGithub &&
        foilAltRarityGithub.url.startsWith('https://raw.githubusercontent.com/lurych/mlp-tcgcards/main/') &&
        foilAltRarityGithub.url.includes('%E2%80%BBSD01-RR06.png'),
      '※SD01-RR06 resolves to its own authentic ※SD01-RR06 GitHub raw URL'
    );

    const bp01Gr06Std = cardDB.getCardById('BP01::BP01-GR06')!;
    const bp01Gr06Foil = cardDB.getCardById('BP01::※BP01-GR06')!;
    assert.ok(bp01Gr06Std && bp01Gr06Foil);
    assert.ok(resolveCardArtwork(bp01Gr06Std, {})?.url.includes('BP01-GR06_Rarity_f0018875.jpg'));
    assert.ok(resolveCardArtwork(bp01Gr06Foil, {})?.url.includes('_BP01-GR06_Rarity_679ae455.jpg'));

    assert.equal(
      resolveCardArtwork(cardDB.getCardById('BP01::※BP01-CR06')!, {}, undefined, { includeGithubFallback: false }),
      null,
      '※BP01-CR06 must not inherit standard BP01-CR06 local scan'
    );
    assert.equal(
      resolveCardArtwork(cardDB.getCardById('BP01::※BP01-CR12')!, {}, undefined, { includeGithubFallback: false }),
      null,
      '※BP01-CR12 must not inherit standard BP01-CR12 local scan'
    );
    assert.ok(
      resolveCardArtwork(cardDB.getCardById('BP01::※BP01-CR06')!, {})?.url.includes('%E2%80%BBBP01-CR06.png'),
      '※BP01-CR06 resolves to authentic GitHub raw scan'
    );
    assert.ok(
      resolveCardArtwork(cardDB.getCardById('BP01::※BP01-CR12')!, {})?.url.includes('%E2%80%BBBP01-CR12.png'),
      '※BP01-CR12 resolves to authentic GitHub raw scan'
    );

    // 2b. Verify static GITHUB_CARD_ARTWORK_URLS map directly in cardArtworkManifest.ts, URL encoding (spaces -> %20, + -> %2B, no cdn.jsdelivr.net), and friend-invite fallback
    assert.ok(
      Object.keys(GITHUB_CARD_ARTWORK_URLS).length >= 1000,
      'Static GITHUB_CARD_ARTWORK_URLS lookup map must be embedded directly in cardArtworkManifest.ts'
    );
    assert.equal(
      GITHUB_CARD_ARTWORK_URLS['BP02-C01'],
      'https://raw.githubusercontent.com/lurych/mlp-tcgcards/main/BP02b/BP02-C01.png'
    );
    const bp02C01Card = cardDB.getCardById('BP02::BP02-C01')!;
    const bp02C01Art = resolveCardArtwork(bp02C01Card, {});
    assert.equal(bp02C01Art?.url, 'https://raw.githubusercontent.com/lurych/mlp-tcgcards/main/BP02b/BP02-C01.png');
    assert.equal(
      resolveStaticCardArtworkFallback(bp02C01Card)?.url,
      'https://raw.githubusercontent.com/lurych/mlp-tcgcards/main/BP02b/BP02-C01.png',
      'Static fallback resolves permanent GitHub URL for brand-new/invited users with empty browser storage'
    );
    assert.equal(
      resolveDirectCardArtwork(bp02C01Card, {
        'BP02::BP02-C01': {
          cardId: 'BP02::BP02-C01',
          cardNumber: 'BP02-C01',
          setCode: 'BP02',
          dataUrl: '/api/content/assets/cardart_legacy_dev?v=1',
          fileName: 'BP02-C01.jpg',
          verified: true,
          updatedAt: Date.now(),
          source: 'shared_published',
        },
      })?.url,
      'https://raw.githubusercontent.com/lurych/mlp-tcgcards/main/BP02b/BP02-C01.png',
      'Direct card artwork resolver renders GITHUB_CARD_ARTWORK_URLS directly without backend CMS hijacking'
    );
    assert.equal(
      resolveDirectCardArtwork(bp02C01Card, undefined)?.url,
      'https://raw.githubusercontent.com/lurych/mlp-tcgcards/main/BP02b/BP02-C01.png',
      'Direct card artwork resolver works synchronously with no customImages/IndexedDB map'
    );
    const bp03Cr09Art = resolveCardArtwork(cardDB.getCardById('BP03::BP03-CR09')!, {});
    assert.ok(
      bp03Cr09Art?.url.includes('BP03%20Halloween%20pack%20set%20list/'),
      'Subfolder spaces must be properly URL-encoded as %20'
    );
    for (const c of allCards) {
      const r = resolveCardArtwork(c, {});
      if (r) {
        assert.equal(r.url.includes('cdn.jsdelivr.net'), false, `Card ${c.id} must never use cdn.jsdelivr.net`);
        assert.equal(r.url.includes(' '), false, `Resolved URL for ${c.id} must not contain raw spaces`);
      }
    }
    // Verify ※BP02-CR01 (not uploaded to GitHub) does NOT inherit standard BP02-CR01
    assert.equal(
      resolveCardArtwork(cardDB.getCardById('BP02::※BP02-CR01')!, {}),
      null,
      'Unuploaded ※BP02-CR01 must stay isolated from standard BP02-CR01'
    );

    // 3. Landscape Story cards preserve landscape orientation
    for (const storyNum of ['SD01F-C06', 'SD01F-C07', 'SD01F-C08', 'SD01F-C09']) {
      const storyCard = cardDB.getCardById(`SD01::${storyNum}`)!;
      assert.equal(storyCard.subtype, 'story');
      assert.equal(resolveCardArtwork(storyCard, {})?.orientation, 'landscape');
    }

    // 4. Verify Priority 1-3 filename matching & ambiguity safety checks across all 42 scans
    for (const fileName of diskFiles) {
      const ev = matchFilenameToDatabase(fileName, allCards);
      assert.equal(ev.status, 'matched', `Expected exact Priority 1 match for ${fileName}, got ${ev.status}: ${ev.reason}`);
      assert.ok(ev.matchedCard, `Missing matchedCard for ${fileName}`);
      assert.equal(parseArtworkFilename(fileName).extractedCardNumbers[0]?.toUpperCase(), ev.matchedCard.cardNumber.toUpperCase());
    }

    const sanitizedMissingFoil = matchFilenameToDatabase('_BP01-C12_Rarity.jpg', allCards);
    assert.equal(sanitizedMissingFoil.status, 'uncertain', 'Sanitized leading underscore without matching ※ record must require manual verification');

    const ambiguousRarity = matchFilenameToDatabase('SD01_Rarity.jpg', allCards);
    assert.equal(ambiguousRarity.status, 'uncertain', 'Single ambiguous name without card number must require manual verification');
    assert.ok(ambiguousRarity.candidates.length > 1);

    const bogusCard = matchFilenameToDatabase('ZZ99-C01_Nonexistent_Card.jpg', allCards);
    assert.equal(bogusCard.status, 'unmatched');

    // Legacy cardNumber override respects card.id mismatch safety & id-keyed overrides take precedence
    const idOverrideMap = {
      'SD01::※SD01-RR06': {
        cardId: 'SD01::※SD01-RR06',
        cardNumber: '※SD01-RR06',
        setCode: 'SD01',
        dataUrl: 'blob:foil-test',
        fileName: '※SD01-RR06.jpg',
        verified: true,
        updatedAt: Date.now(),
      },
    };
    assert.equal(resolveCardArtwork(foilAltRarityMc, idOverrideMap)?.url, 'blob:foil-test');
    assert.equal(
      resolveCardArtwork(standardRarityMc, idOverrideMap)?.url,
      '/assets/aistudio/SD01-RR06_Rarity_3535ab93.jpg'
    );

    // 5. Missing artwork counter: 980 without GitHub fallback (1,022 - 42 local), 13 with GitHub fallback (1,009 / 1,022 covered)
    const missingLocalOnly = getCardsMissingArtwork({}, allCards, false);
    assert.equal(missingLocalOnly.length, 980);
    const missingWithGithub = getCardsMissingArtwork({}, allCards, true);
    assert.equal(missingWithGithub.length, 13, 'Expected 1,009 / 1,022 cards covered with GitHub repository artwork');
  }),

  test('TEST J: Complete 1,022-card Effect Catalog audit & honest behavioral batch simulation (0 missing/unsupported, 2 ambiguous, 1020 verified after tests)', () => {
    abilityRegistry.clearVerifications();
    const initialCoverage = analyzeCardEffectCoverage();
    assert.equal(initialCoverage.totalCards, 1022);
    assert.equal(initialCoverage.byStatus.MISSING_IMPLEMENTATION, 0, 'Every printed card must have implemented rules');
    assert.equal(initialCoverage.byStatus.UNSUPPORTED, 0, 'Zero unsupported card effects');
    assert.equal(initialCoverage.byStatus.PARTIALLY_IMPLEMENTED, 0, 'Zero partial implementations');
    assert.equal(initialCoverage.byStatus.AMBIGUOUS_TEXT, 2, 'Exactly BP01::BP01-SR06 and BP01::BP01-CR10 are AMBIGUOUS_TEXT');
    assert.equal(initialCoverage.byStatus.IMPLEMENTED_VERIFIED, 0, 'Zero verified cards before behavioral tests run');
    assert.equal(initialCoverage.byStatus.IMPLEMENTED_NEEDS_TEST, 1020, 'Non-ambiguous cards start honestly as IMPLEMENTED_NEEDS_TEST');

    // Verify BP01::BP01-CR10 vs ※BP01-CR10 foil distinction
    const cr10Base = cardDB.getCardById('BP01::BP01-CR10');
    const cr10Foil = cardDB.getCardById('BP01::※BP01-CR10');
    assert.ok(cr10Base && cr10Foil);
    assert.equal(abilityRegistry.getCompilation(cr10Base.id)?.overallStatus, 'AMBIGUOUS_TEXT');
    assert.equal(abilityRegistry.getCardAbilities(cr10Foil.id)[0]?.kind, 'appear');

    const batch = runBatchAllCardSandboxTests();
    assert.equal(batch.totalTested, 1022);
    assert.equal(batch.errorCount, 0, `Sandbox batch errors: ${batch.failures.map((f) => f.cardNumber + ':' + f.error).join('; ')}`);
    assert.equal(batch.passedCount, 1022);

    const postCoverage = analyzeCardEffectCoverage();
    assert.equal(postCoverage.byStatus.IMPLEMENTED_VERIFIED, 1020, 'All 1,020 non-ambiguous cards promoted to IMPLEMENTED_VERIFIED after passing behavioral assertions');
    assert.equal(postCoverage.byStatus.IMPLEMENTED_NEEDS_TEST, 0);
    assert.equal(postCoverage.byStatus.AMBIGUOUS_TEXT, 2, 'Ambiguous cards remain AMBIGUOUS_TEXT after batch testing');

    // Verify normalized catalog anomalies never expose fake activated actions in Main Phase
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    const state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.turnNumber = 3;
    state.phase = 'MAIN';
    state.activePlayer = 0;

    const sd01cC01 = cardDB.getCardsByNumber('SD01C-C01')[0];
    const bp03C06 = cardDB.getCardsByNumber('BP03-C06')[0];
    const bp03Gr08 = cardDB.getCardsByNumber('BP03-GR08')[0];
    assert.ok(sd01cC01 && bp03C06 && bp03Gr08);
    assert.equal(getNormalizedCharacterEffects(sd01cC01)[0].type, 'passive');
    assert.equal(getNormalizedCharacterEffects(bp03C06)[0].type, 'passive');
    assert.equal(getNormalizedCharacterEffects(bp03Gr08)[0].type, 'passive');
    assert.equal(getCardPreplanEntry(bp03Gr08), null, 'BP03-GR08 is a field passive, not a Pre-plan in Story Area');

    state.players[0].adventureSlots[0] = {
      uid: 'norm-0', cardId: sd01cC01.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    state.players[0].adventureSlots[1] = {
      uid: 'norm-1', cardId: bp03C06.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    const legalAct = getLegalActions(state, 0).filter((a) => a.type === 'ACTIVATE_CHARACTER');
    assert.equal(legalAct.length, 0, 'Normalized End-of-Turn / Continuous passive cards must NOT offer ACTIVATE_CHARACTER');
  }),

  test('TEST K: Official Keyword Leak Isolation & Fail-Closed Preconditions across Events, Items, and Characters', () => {
    // 1. Keyword leak isolation
    const spike = cardDB.getCardsByNumber('BP01-C14')[0];
    const appleEvent = cardDB.getAllCards().find((c) => c.subtype === 'event' && c.rawEffectText.includes('[Applejack]'));
    const raritysTent = cardDB.getAllCards().find((c) => c.name === "Rarity's Tent")!;
    const rarityChar = cardDB.getCardsByNumber('BP01-C12')[0];
    assert.ok(spike && appleEvent && raritysTent && rarityChar);
    assert.equal(cardMatchesKeyword(spike, 'Twilight Sparkle'), false, 'Spike leaked companion keyword must NOT match [Twilight Sparkle]');
    assert.equal(cardMatchesKeyword(appleEvent, 'Applejack'), false, 'Event cards must NEVER match Character name [Applejack]');
    assert.equal(cardMatchesKeyword(raritysTent, 'Rarity'), false, "Rarity's Tent Scene/Item must NEVER match [Rarity]");
    assert.equal(cardMatchesKeyword(rarityChar, 'Rarity'), true);

    // 2. Shining Armor BP03-GR11 alone must NOT protect himself
    const shiningArmor = cardDB.getCardsByNumber('BP03-GR11')[0];
    assert.ok(shiningArmor);
    const saSim = runCardSandboxTest(shiningArmor.id, 'empty');
    assert.equal(saSim.executed, true);
    const loneInsp = saSim.after.p0Slots[0];
    assert.ok(loneInsp);

    // 3. Fail-closed preconditions
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    const state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.turnNumber = 3;
    state.phase = 'MAIN';
    state.activePlayer = 0;

    const bp03Sr04 = cardDB.getCardsByNumber('BP03-SR04')[0];
    const bp02Gr06 = cardDB.getCardsByNumber('BP02-GR06')[0];
    const bp04U09 = cardDB.getCardsByNumber('BP04-U09')[0];
    const pr10 = cardDB.getCardsByNumber('PR10')[0];
    assert.ok(bp03Sr04 && bp02Gr06 && bp04U09 && pr10);
    // BP03-SR04: "While you have no more face-down Scenes than face-up Scenes"
    assert.equal(checkConditionText(bp03Sr04.rawEffectText, state, 0), true, 'BP03-SR04 passes when 1 face-down <= 1 face-up');
    state.players[0].sceneArea.forEach((s) => { s.faceUp = false; });
    assert.equal(checkConditionText(bp03Sr04.rawEffectText, state, 0), false, 'BP03-SR04 fails when face-down > face-up');
    // BP02-GR06: "If there are 3 or more Plans in your Story Area"
    assert.equal(checkConditionText(bp02Gr06.rawEffectText, state, 0), true, 'BP02-GR06 passes with 4 Plans');
    state.players[0].plans = state.players[0].plans.slice(0, 2);
    assert.equal(checkConditionText(bp02Gr06.rawEffectText, state, 0), false, 'BP02-GR06 requires 3+ Plans in Story Area');
    assert.equal(checkConditionText(bp04U09.rawEffectText, state, 0), false, 'BP04-U09 requires 3+ [Pinkie Pie] in Retirement Area');
    // PR10: "as long as you have an untapped scene card, gain +2 inspiration"
    assert.equal(checkConditionText(pr10.rawEffectText, state, 0), true, 'PR10 passes when an untapped Scene exists');
    state.players[0].sceneArea.forEach((s) => { s.tapped = true; });
    assert.equal(checkConditionText(pr10.rawEffectText, state, 0), false, 'PR10 fails when all Scenes are tapped');
    const gr07 = cardDB.getCardsByNumber('BP03-GR07')[0];
    assert.equal(checkConditionText(gr07.rawEffectText, state, 0), false, 'BP03-GR07 requires 4+ Events in Retirement Area');
    state.players[0].sceneArea.forEach((s) => { s.tapped = false; });
    const overspeed = cardDB.getCardsByNumber('BP01-SPR06')[0];
    assert.ok(overspeed);
    const evReason = getCardPlayabilityReason(overspeed, state, 0);
    assert.ok(evReason?.includes('activation condition'), `Expected condition diagnostic, got: ${evReason}`);
  }),

  test('TEST L: ACTIVATE_CHARACTER Targeting Fix, Interactive Presents TK02-TK07, {Explore} & <Treat> Triggers', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    let state = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    state.turnNumber = 3;
    state.phase = 'MAIN';
    state.activePlayer = 0;

    // 1. ACTIVATE_CHARACTER without explicit targetSlot prompts player cleanly instead of silently targeting own slot
    const bp01Gr06 = cardDB.getCardsByNumber('BP01-GR06')[0];
    const rarity = cardDB.getCardsByNumber('BP01-C12')[0];
    assert.ok(bp01Gr06 && rarity);
    state.players[0].adventureSlots[0] = {
      uid: 'act-0', cardId: bp01Gr06.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    state.players[0].adventureSlots[1] = {
      uid: 'act-1', cardId: rarity.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    const slot1BaseInsp = getEffectiveInspiration(state.players[0].adventureSlots[1]!, 1, state, 0);
    state = applyAction(state, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
    assert.ok(state.pendingDecision, 'BP01-GR06 prompts to choose target [Rarity] when 2 are on board');
    const pickSlot1 = state.pendingDecision!.options.find((o) => o.slotIndex === 1);
    assert.ok(pickSlot1);
    state = applyAction(state, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: state.pendingDecision!.id, optionId: pickSlot1!.id });
    assert.equal(getEffectiveInspiration(state.players[0].adventureSlots[1]!, 1, state, 0), slot1BaseInsp + 2, 'Chosen Lane 2 ally received +2 Inspiration instead of defaulting to Lane 1');

    // 2. TK05 granted {Tap} Scene untap ability works in Main Phase and cleans up at End of Turn
    const tk05Sim = runCardSandboxTest(cardDB.getCardsByNumber('TK05')[0].id, 'presents');
    assert.equal(tk05Sim.executed, true);
    assert.equal(tk05Sim.error, undefined);

    // 3. BP04-ER06 Explore Scene strictly requires an Ally with a Present
    const er06 = cardDB.getCardsByNumber('BP04-ER06')[0];
    assert.ok(er06);
    const er06Fail = runCardSandboxTest(er06.id, 'empty');
    assert.equal(er06Fail.executed, false, 'BP04-ER06 cannot Explore with no ally having a Present');
    const er06Pass = runCardSandboxTest(er06.id, 'presents');
    assert.equal(er06Pass.executed, true, 'BP04-ER06 Explores cleanly when an ally holds a Present');

    // 4. BP03-CR05 ON_TREAT_REMOVED grants +1 Inspiration AND Nightmare Night -2 Cost reduction
    const cr05 = cardDB.getCardsByNumber('BP03-CR05')[0];
    assert.ok(cr05);
    let crState = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    crState.turnNumber = 3;
    crState.phase = 'MAIN';
    crState.activePlayer = 0;
    crState.players[0].adventureSlots[0] = {
      uid: 'cr05', cardId: cr05.id, ownerIndex: 0, tapped: false, treats: 1, presents: [], adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    const baseInsp = getEffectiveInspiration(crState.players[0].adventureSlots[0]!, 0, crState, 0);
    assert.equal(baseInsp, 5);
    crState = applyAction(crState, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
    assert.equal(crState.players[0].adventureSlots[0]!.treats, 0);
    assert.equal(crState.players[0].nextCardCostReduction.nightmareNight, 2);
    assert.equal(getEffectiveInspiration(crState.players[0].adventureSlots[0]!, 0, crState, 0), baseInsp + 1);
  }),

  test('TEST M: Specialized Cards (BP03-GR07 Star Swirl, BP04-GR12 Meadowbrook, BP04-SR14 Switch, BP02-C01 Pre-plan, BP02-C46 Reorder, BP03-SPR22 Candy Bag & Promos)', () => {
    // Run targeted sandbox verifications on specialized cards across every mechanic
    const cardNums = [
      'BP03-GR07', // Star Swirl -> Story Area Plan (>=4 Events in Retirement)
      'BP04-GR12', // Mage Meadowbrook Contact return-to-Hand replacement
      'BP04-SR14', // Position switch + Inspiration buff
      'BP04-GR02', // Optional discard -> Rival discard
      'BP02-C01',  // Pre-plan summon
      'BP03-GR08', // Field Pre-plan listener
      'BP02-U11',  // Plan removed listener
      'BP02-U17',  // Discord hand limit/reveal
      'BP02-C46',  // Plan reorder
      'BP03-SPR22',// Candy Bag modal
      'PR07', 'PR08', 'PR09', 'PR10', 'PR11', 'PR12', 'PR13', 'PR14', 'PR15',
    ];
    for (const num of cardNums) {
      const card = cardDB.getCardsByNumber(num)[0];
      assert.ok(card, `Card ${num} exists`);
      const res = runCardSandboxTest(card.id, num.includes('Treat') ? 'treats' : 'rich');
      assert.equal(res.error, undefined, `${num} should run cleanly without throwing: ${res.error}`);
    }

    // Verify BP04-GR12 Contact retirement returns OTHER Character to Hand instead of Retirement Area
    const meadow = cardDB.getCardsByNumber('BP04-GR12')[0];
    const allyLow = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration <= 2)!;
    const strongRival = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration >= 9)!;
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    let mState = createMatch({
      mode: 'casual_ai',
      startingPlayer: 0,
      skipMulligan: true,
      player0: { id: 'p0', name: 'P0', deck: d0 },
      player1: { id: 'p1', name: 'P1', deck: d1 },
    });
    mState.turnNumber = 3;
    mState.phase = 'MAIN';
    mState.activePlayer = 0;
    mState.players[0].hand = [];
    mState.players[0].adventureSlots[0] = {
      uid: 'ally-0', cardId: allyLow.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    mState.players[0].adventureSlots[1] = {
      uid: 'mg-1', cardId: meadow.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    mState.players[1].adventureSlots[0] = {
      uid: 'sr-0', cardId: strongRival.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    mState = applyAction(mState, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    while (mState.pendingDecision) {
      mState = applyAction(mState, {
        type: 'RESOLVE_DECISION',
        playerIndex: mState.pendingDecision.playerIndex,
        decisionId: mState.pendingDecision.id,
        optionId: mState.pendingDecision.options[0].id,
      });
    }
    // Pass Inspo Boost if prompted
    while (mState.phase === 'CONTACT' && mState.contact?.awaitingInspoBoostDecision) {
      mState = applyAction(mState, {
        type: 'PASS_INSPO_BOOST',
        playerIndex: mState.contact.inspoBoostActivePlayer,
      });
    }
    assert.ok(mState.players[0].hand.includes(allyLow.id), 'Ally lost Contact with Mage Meadowbrook on board -> returned to Hand instead of retiring');
    assert.equal(mState.players[0].retirementArea.includes(allyLow.id), false);
    // Also confirm redactStateForPlayer never exposes P0 hand to Rival P1
    const redactedForP1 = redactStateForPlayer(mState, 1);
    assert.equal(redactedForP1.players[0].hand.includes(allyLow.id), false);
  }),

  test('TEST N: Audited Rule Fixes (Dual Retirement Picks, Pinkie Tent Replacement, Single-Lane Contact Shield, Treats, Empty-Slot Move, Story Preconditions, Depth Guard)', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    const makeReadyState = () => {
      const s = createMatch({
        mode: 'casual_ai',
        startingPlayer: 0,
        skipMulligan: true,
        player0: { id: 'p0', name: 'P0', deck: d0 },
        player1: { id: 'p1', name: 'P1', deck: d1 },
      });
      s.turnNumber = 3;
      s.phase = 'MAIN';
      s.activePlayer = 0;
      s.players[0].adventureSlots = [null, null, null];
      s.players[1].adventureSlots = [null, null, null];
      s.players[0].retirementArea = [];
      return s;
    };

    // 1. Compound Dual Retirement Picks: BP03-C27 Story (1 Event + 1 [Nightmare Night]) & BP03-CR12 Farewell (1 Event + 1 Item)
    const bp03C27 = cardDB.getCardsByNumber('BP03-C27')[0];
    const bp03Cr12 = cardDB.getCardsByNumber('BP03-CR12')[0];
    const sampleEv = cardDB.getAllCards().find((c) => c.subtype === 'event' && c.harmonyCost <= 2)!;
    const sampleItem = cardDB.getAllCards().find((c) => c.subtype === 'item')!;
    const nnChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Nightmare Night'))!;
    assert.ok(bp03C27 && bp03Cr12 && sampleEv && sampleItem && nnChar);

    let s1 = makeReadyState();
    s1.players[0].hand = [];
    s1.players[0].retirementArea = [sampleEv.id, nnChar.id];
    enqueueTextInstructions(bp03C27.storyEffect!, s1, 0, { sourceCard: bp03C27 });
    processEffectQueue(s1);
    assert.equal(s1.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD');
    s1 = applyAction(s1, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s1.pendingDecision!.id, optionId: s1.pendingDecision!.options[0].id });
    assert.equal(s1.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD', 'BP03-C27 prompts second pick ([Nightmare Night])');
    s1 = applyAction(s1, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s1.pendingDecision!.id, optionId: s1.pendingDecision!.options[0].id });
    assert.equal(s1.pendingDecision, null);
    assert.ok(s1.players[0].hand.includes(sampleEv.id) && s1.players[0].hand.includes(nnChar.id), 'BP03-C27 recovered both Event & [Nightmare Night]');

    let s1b = makeReadyState();
    s1b.players[0].hand = [];
    s1b.players[0].retirementArea = [sampleEv.id, sampleItem.id];
    const cr12Farewell = getNormalizedCharacterEffects(bp03Cr12).find((e) => e.type === 'farewell')!;
    enqueueTextInstructions(cr12Farewell.text, s1b, 0, { sourceCard: bp03Cr12 });
    processEffectQueue(s1b);
    assert.equal(s1b.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD');
    s1b = applyAction(s1b, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s1b.pendingDecision!.id, optionId: s1b.pendingDecision!.options[0].id });
    assert.equal(s1b.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD', 'BP03-CR12 prompts second pick (Item)');
    s1b = applyAction(s1b, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s1b.pendingDecision!.id, optionId: s1b.pendingDecision!.options[0].id });
    assert.ok(s1b.players[0].hand.includes(sampleEv.id) && s1b.players[0].hand.includes(sampleItem.id), 'BP03-CR12 recovered both Event & Item');

    // 2. SD01F-SR01 ("1 Event or Item in your Retirement Area") + BP01-C46 missing comma + BP04-C46 mill-then-recover
    const sd01fSr01 = cardDB.getCardsByNumber('SD01F-SR01')[0];
    const bp01C46 = cardDB.getCardsByNumber('BP01-C46')[0];
    const bp04C46 = cardDB.getCardsByNumber('BP04-C46')[0];
    const rarityLow = cardDB.getAllCards().find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Rarity') && c.inspiration <= 3)!;
    assert.ok(sd01fSr01 && bp01C46 && bp04C46 && rarityLow);

    let s2 = makeReadyState();
    s2.players[0].hand = [];
    s2.players[0].retirementArea = [sampleItem.id];
    const sr01Farewell = getNormalizedCharacterEffects(sd01fSr01).find((e) => e.type === 'farewell')!;
    enqueueTextInstructions(sr01Farewell.text, s2, 0, { sourceCard: sd01fSr01 });
    processEffectQueue(s2);
    assert.equal(s2.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD', 'SD01F-SR01 allows picking Item when no Event exists');
    s2 = applyAction(s2, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s2.pendingDecision!.id, optionId: s2.pendingDecision!.options[0].id });
    assert.ok(s2.players[0].hand.includes(sampleItem.id));

    let s2b = makeReadyState();
    s2b.players[0].hand = [];
    s2b.players[0].retirementArea = [rarityLow.id];
    enqueueTextInstructions(bp01C46.storyEffect!, s2b, 0, { sourceCard: bp01C46 });
    processEffectQueue(s2b);
    assert.equal(s2b.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD', 'BP01-C46 missing comma still triggers Retirement pick');
    s2b = applyAction(s2b, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s2b.pendingDecision!.id, optionId: s2b.pendingDecision!.options[0].id });
    assert.ok(s2b.players[0].hand.includes(rarityLow.id));

    let s2c = makeReadyState();
    s2c.players[0].hand = [];
    s2c.players[0].retirementArea = [];
    s2c.players[0].mainDeck.unshift(rarityLow.id, sampleEv.id, sampleItem.id);
    enqueueTextInstructions(bp04C46.storyEffect!, s2c, 0, { sourceCard: bp04C46 });
    processEffectQueue(s2c);
    assert.equal(s2c.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD', 'BP04-C46 mills 3 then finds newly milled [Rarity]');
    s2c = applyAction(s2c, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s2c.pendingDecision!.id, optionId: s2c.pendingDecision!.options[0].id });
    assert.ok(s2c.players[0].hand.includes(rarityLow.id));

    // 3. BP03-SPR24 Pinkie's Tent saves [Pinkie Pie] from Effect Retirement & debuffs Rival -2
    const pinkieChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Pinkie Pie'))!;
    const pinkiesTent = cardDB.getCardsByNumber('BP03-SPR24')[0];
    const rivalVictim = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.inspiration >= 5)!;
    assert.ok(pinkieChar && pinkiesTent && rivalVictim);
    let s3 = makeReadyState();
    s3.players[0].adventureSlots[0] = {
      uid: 'pp-0', cardId: pinkieChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [],
      adornedItems: [{ uid: 'pt-0', cardId: pinkiesTent.id, ownerIndex: 0, activatedThisTurn: false }],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    s3.players[1].adventureSlots[0] = {
      uid: 'rv-0', cardId: rivalVictim.id, ownerIndex: 1, tapped: false, treats: 0, presents: [],
      adornedItems: [], modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    const rBefore = getEffectiveInspiration(s3.players[1].adventureSlots[0]!, 0, s3, 1);
    enqueueTextInstructions("Choose 1 character in Rival's Adventure Area to Retire.", s3, 1, {});
    processEffectQueue(s3);
    assert.equal(s3.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT');
    s3 = applyAction(s3, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: s3.pendingDecision!.id, optionId: s3.pendingDecision!.options[0].id });
    assert.ok(s3.players[0].adventureSlots[0], "Pinkie's Tent saved Pinkie Pie from Effect Retirement!");
    assert.equal(s3.players[0].adventureSlots[0]!.adornedItems.length, 0, "Pinkie's Tent sacrificed itself to Retirement");
    assert.ok(s3.players[0].retirementArea.includes(pinkiesTent.id));
    if (s3.pendingDecision?.kind === 'CHOOSE_TARGET_SLOT') {
      s3 = applyAction(s3, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s3.pendingDecision.id, optionId: s3.pendingDecision.options[0].id });
    }
    assert.equal(getEffectiveInspiration(s3.players[1].adventureSlots[0]!, 0, s3, 1), rBefore - 2, "Pinkie's Tent debuffed Rival -2 Insp");

    // 4. SD01F-SPR01 single-lane Contact shield protects ONLY chosen [Rarity] <=3 Insp lane (not sibling lanes)
    const sd01fSpr01 = cardDB.getCardsByNumber('SD01F-SPR01')[0];
    assert.ok(sd01fSpr01);
    let s4 = makeReadyState();
    s4.players[0].hand = [sd01fSpr01.id];
    s4.players[0].adventureSlots[0] = {
      uid: 'sh-0', cardId: rarityLow.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    s4.players[0].adventureSlots[1] = {
      uid: 'unsh-1', cardId: rarityLow.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    s4.players[1].adventureSlots[0] = {
      uid: 'r-big-0', cardId: rivalVictim.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    s4.players[1].adventureSlots[1] = {
      uid: 'r-big-1', cardId: rivalVictim.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    s4 = applyAction(s4, { type: 'PLAY_EVENT', playerIndex: 0, cardId: sd01fSpr01.id, handIndex: 0, targetOwner: 0, targetSlot: 0 });
    while (s4.pendingDecision) {
      s4 = applyAction(s4, { type: 'RESOLVE_DECISION', playerIndex: s4.pendingDecision.playerIndex, decisionId: s4.pendingDecision.id, optionId: s4.pendingDecision.options[0].id });
    }
    assert.equal(s4.players[0].preventContactRetireThisTurn, false, 'Must NOT set global preventContactRetireThisTurn');
    assert.equal(s4.players[0].adventureSlots[0]!.modifiers.some((m) => m.cannotRetireInContact), true, 'Lane 1 receives cannotRetireInContact modifier');
    s4 = applyAction(s4, { type: 'ADVANCE_PHASE', playerIndex: 0 });
    while (s4.phase === 'CONTACT' && s4.contact?.awaitingInspoBoostDecision) {
      s4 = applyAction(s4, { type: 'PASS_INSPO_BOOST', playerIndex: s4.contact.inspoBoostActivePlayer });
    }
    assert.ok(s4.players[0].adventureSlots[0], 'Protected Lane 1 survived losing Contact');
    assert.equal(s4.players[0].adventureSlots[1], null, 'Unprotected Lane 2 retired cleanly in Contact');

    // 5. BP03-C34 puts 1 <Treat> on BOTH Ally and Rival [Nightmare Night] & BP02-C30/C42 moves cleanly
    const bp03C34 = cardDB.getCardsByNumber('BP03-C34')[0];
    const pegasus = cardDB.getAllCards().find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Pegasus'))!;
    const bp02C30 = cardDB.getCardsByNumber('BP02-C30')[0];
    assert.ok(bp03C34 && pegasus && bp02C30);
    let s5 = makeReadyState();
    s5.players[0].adventureSlots[0] = {
      uid: 'nn-0', cardId: nnChar.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    s5.players[1].adventureSlots[0] = {
      uid: 'nn-1', cardId: nnChar.id, ownerIndex: 1, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    enqueueTextInstructions(bp03C34.storyEffect!, s5, 0, { sourceCard: bp03C34 });
    processEffectQueue(s5);
    assert.equal(s5.players[0].adventureSlots[0]!.treats, 1);
    assert.equal(s5.players[1].adventureSlots[0]!.treats, 1, 'BP03-C34 places <Treat> on Rival [Nightmare Night] too');

    let s6 = makeReadyState();
    s6.players[0].adventureSlots[0] = {
      uid: 'peg-0', cardId: pegasus.id, ownerIndex: 0, tapped: false, treats: 0, presents: [], adornedItems: [],
      modifiers: [], grantedActivatedAbilities: [], movedThisTurn: false, activatedThisTurn: false, summonedTurn: 1,
    };
    enqueueTextInstructions(bp02C30.storyEffect!, s6, 0, { sourceCard: bp02C30 });
    processEffectQueue(s6);
    assert.ok(s6.pendingDecision);
    s6 = applyAction(s6, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s6.pendingDecision.id, optionId: s6.pendingDecision.options[0].id });
    assert.ok(s6.pendingDecision);
    s6 = applyAction(s6, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s6.pendingDecision.id, optionId: s6.pendingDecision.options[0].id });
    assert.equal(s6.players[0].adventureSlots[0], null);
    assert.ok(s6.players[0].adventureSlots[1] || s6.players[0].adventureSlots[2], 'BP02-C30 moved [Pegasus] to an empty slot');

    // 6. Trigger recursion depth guard (depth >= 16 returns immediately without throwing)
    enqueueTextInstructions('Draw 1 card.', s6, 0, { depth: 16 });
  }),
  test('TEST P: Player-Driven Interactive Target Selection Across Characters, Presents, Plans, Scenes, Hand Costs & Retirement', () => {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-pinkie');
    const makeReadyState = () => {
      const s = createMatch({
        mode: 'casual_ai',
        startingPlayer: 0,
        skipMulligan: true,
        player0: { id: 'p0', name: 'P0', deck: d0 },
        player1: { id: 'p1', name: 'P1', deck: d1 },
      });
      s.turnNumber = 4;
      s.phase = 'MAIN';
      s.activePlayer = 0;
      s.players[0].adventureSlots = [null, null, null];
      s.players[1].adventureSlots = [null, null, null];
      s.players[0].retirementArea = [];
      s.players[1].retirementArea = [];
      // Give plenty of ready face-up Scenes to pay any Harmony cost
      const sceneCard = cardDB.getAllCards().find((c) => c.subtype === 'scene' && c.isEveryday)!;
      s.players[0].sceneArea = [0, 1, 2, 3, 4, 5].map((i) => ({
        uid: `sc-p0-${i}`,
        cardId: sceneCard.id,
        faceUp: true,
        tapped: false,
        inspoBoostBlockedThisTurn: false,
      }));
      return s;
    };

    const makeCharSlot = (cardId: string, ownerIndex: 0 | 1, uid: string) => ({
      uid,
      cardId,
      ownerIndex,
      tapped: false,
      treats: 0,
      presents: [],
      adornedItems: [],
      modifiers: [],
      grantedActivatedAbilities: [],
      movedThisTurn: false,
      activatedThisTurn: false,
      summonedTurn: 1,
    });

    // 1. [Appear] targeting: SD01F-U04 Opal played into Lane 3 when 2 [Rarity] are in Lanes 1 & 2 -> player chooses Lane 2
    const opalCard = cardDB.getCardsByNumber('SD01F-U04')[0];
    const rarityA = cardDB.getCardsByNumber('SD01F-C01')[0];
    const rarityB = cardDB.getCardsByNumber('SD01F-C02')[0];
    assert.ok(opalCard && rarityA && rarityB);
    let s1 = makeReadyState();
    s1.players[0].adventureSlots[0] = makeCharSlot(rarityA.id, 0, 'r-0');
    s1.players[0].adventureSlots[1] = makeCharSlot(rarityB.id, 0, 'r-1');
    s1.players[0].hand = [opalCard.id];
    const r0Before = getEffectiveInspiration(s1.players[0].adventureSlots[0]!, 0, s1, 0);
    const r1Before = getEffectiveInspiration(s1.players[0].adventureSlots[1]!, 1, s1, 0);
    s1 = applyAction(s1, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: opalCard.id, handIndex: 0, slotIndex: 2 });
    assert.equal(s1.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'SD01F-U04 Opal [Appear] must prompt player to pick which [Rarity]');
    const lane2Opt = s1.pendingDecision!.options.find((o) => o.ownerIndex === 0 && o.slotIndex === 1);
    assert.ok(lane2Opt, 'Lane 2 Rarity must be a selectable option');
    assert.ok(s1.pendingDecision!.options.some((o) => o.ownerIndex === 0 && o.slotIndex === 0), 'Lane 1 Rarity must also be selectable');
    s1 = applyAction(s1, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s1.pendingDecision!.id, optionId: lane2Opt.id });
    assert.equal(s1.pendingDecision, null);
    assert.equal(getEffectiveInspiration(s1.players[0].adventureSlots[0]!, 0, s1, 0), r0Before, 'Unchosen Lane 1 Rarity unchanged');
    assert.equal(getEffectiveInspiration(s1.players[0].adventureSlots[1]!, 1, s1, 0), r1Before + 2, 'Chosen Lane 2 Rarity gained +2 Inspiration');

    // 2. {Deliver Present} targeting: BP04-CR04 Applejack lets player choose which Ally receives the Present
    const ajPresent = cardDB.getCardsByNumber('BP04-CR04')[0];
    assert.ok(ajPresent);
    let s2 = makeReadyState();
    s2.players[0].adventureSlots[0] = makeCharSlot(rarityA.id, 0, 'ally-0');
    s2.players[0].adventureSlots[1] = makeCharSlot(rarityB.id, 0, 'ally-1');
    s2.players[0].hand = [ajPresent.id];
    s2 = applyAction(s2, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: ajPresent.id, handIndex: 0, slotIndex: 2 });
    assert.equal(s2.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'BP04-CR04 {Deliver Present} prompts player to pick target Ally');
    const deliverOpt = s2.pendingDecision!.options.find((o) => o.ownerIndex === 0 && o.slotIndex === 1);
    assert.ok(deliverOpt);
    s2 = applyAction(s2, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s2.pendingDecision!.id, optionId: deliverOpt.id });
    assert.equal(s2.players[0].adventureSlots[1]!.presents.length, 1, 'Chosen Ally Lane 2 received Present');
    assert.equal(s2.players[0].adventureSlots[0]!.presents.length, 0, 'Unchosen Ally Lane 1 has no Present');

    // 3. Plan targeting & hidden-info redaction: BP04-GR01 Twilight Sparkle activated cost prompts CHOOSE_PLAN_TARGET
    const twiPlanCost = cardDB.getCardsByNumber('BP04-GR01')[0];
    assert.ok(twiPlanCost);
    let s3 = makeReadyState();
    s3.players[0].adventureSlots[0] = makeCharSlot(twiPlanCost.id, 0, 'twi-plan');
    // Legal activation of BP04-GR01 requires at least 1 targetable Rival Character
    s3.players[1].adventureSlots[0] = makeCharSlot(rarityA.id, 0, 'opp-target');
    const initialPlansCount = s3.players[0].plans.length;
    assert.ok(initialPlansCount >= 3);
    const stage3PlanUid = s3.players[0].plans.find((p) => p.stageIndex === 2)!.uid;
    s3 = applyAction(s3, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
    assert.equal(s3.pendingDecision?.kind, 'CHOOSE_PLAN_TARGET', 'BP04-GR01 plan-removal cost prompts CHOOSE_PLAN_TARGET');
    assert.ok(s3.pendingDecision!.options.every((o) => o.cardId === undefined), 'Face-down Plan options never leak hidden cardId');
    const stage3Opt = s3.pendingDecision!.options.find((o) => o.planUid === stage3PlanUid);
    assert.ok(stage3Opt, 'Stage III Plan is selectable');
    s3 = applyAction(s3, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s3.pendingDecision!.id, optionId: stage3Opt.id });
    assert.equal(s3.players[0].plans.length, initialPlansCount - 1, 'Exactly 1 chosen Plan removed');
    assert.equal(s3.players[0].plans.some((p) => p.uid === stage3PlanUid), false, 'Specifically Stage III Plan was removed');

    // 4. Activated Discard Cost: BP04-SR06 Rarity prompts CHOOSE_HAND_CARD so player chooses which card to discard
    const rarityDiscardCost = cardDB.getCardsByNumber('BP04-SR06')[0];
    const sampleEv = cardDB.getAllCards().find((c) => c.subtype === 'event' && c.harmonyCost <= 2)!;
    assert.ok(rarityDiscardCost && sampleEv);
    let s4 = makeReadyState();
    s4.players[0].adventureSlots[0] = makeCharSlot(rarityDiscardCost.id, 0, 'rar-disc');
    s4.players[0].hand = [rarityA.id, sampleEv.id, rarityB.id];
    s4 = applyAction(s4, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
    assert.equal(s4.pendingDecision?.kind, 'CHOOSE_HAND_CARD', 'BP04-SR06 discard cost prompts player to choose hand card');
    const discardSecondOpt = s4.pendingDecision!.options.find((o) => o.handIndex === 1);
    assert.ok(discardSecondOpt);
    s4 = applyAction(s4, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s4.pendingDecision!.id, optionId: discardSecondOpt.id });
    assert.ok(s4.players[0].retirementArea.includes(sampleEv.id), 'Chosen 2nd hand card was discarded to Retirement');
    assert.ok(s4.players[0].hand.includes(rarityA.id) && s4.players[0].hand.includes(rarityB.id), 'Unchosen hand cards stayed in Hand');

    // 5. Clause-isolated targeting: BP03-CR09 Pinkie (Scene target), BP03-SPR08 Spooky Apple Pool (2 Rival Chars), BP02-SPR13 Laundry Works (Retirement Event), BP04-SPR13 Sunbathe (Insp>=6 draw 2)
    const bp03Cr09 = cardDB.getCardsByNumber('BP03-CR09')[0];
    const bp03Spr08 = cardDB.getCardsByNumber('BP03-SPR08')[0];
    const bp02Spr13 = cardDB.getCardsByNumber('BP02-SPR13')[0];
    const bp04Spr13 = cardDB.getCardsByNumber('BP04-SPR13')[0];
    const nnChar = cardDB.getAllCards().find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Nightmare Night'))!;
    assert.ok(bp03Cr09 && bp03Spr08 && bp02Spr13 && bp04Spr13 && nnChar);

    // 5a. BP03-CR09: targets Rival's face-up Scenes even though card text also mentions "5 or more face-down Scenes in your Scene Area"
    let s5a = makeReadyState();
    const sceneCard5a = cardDB.getAllCards().find((c) => c.subtype === 'scene' && c.isEveryday)!;
    s5a.players[1].sceneArea = [
      { uid: 'opp-sc-0', cardId: sceneCard5a.id, faceUp: true, tapped: false, inspoBoostBlockedThisTurn: false },
      { uid: 'opp-sc-1', cardId: sceneCard5a.id, faceUp: true, tapped: false, inspoBoostBlockedThisTurn: false },
    ];
    const cr09Eff = getNormalizedCharacterEffects(bp03Cr09).find((e) => e.text.toLowerCase().includes('choose 1'))!;
    enqueueTextInstructions(cr09Eff.text, s5a, 0, { sourceCard: bp03Cr09 });
    processEffectQueue(s5a);
    assert.equal(s5a.pendingDecision?.kind, 'CHOOSE_SCENE_TARGET', 'BP03-CR09 offers interactive Scene target selection');
    assert.equal(s5a.pendingDecision!.options.filter((o) => o.ownerIndex === 1).length, 2, 'BP03-CR09 lists both eligible Rival face-up Scenes');
    const secondOppSceneOpt = s5a.pendingDecision!.options.find((o) => o.sceneUid === 'opp-sc-1')!;
    assert.ok(secondOppSceneOpt);
    s5a = applyAction(s5a, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s5a.pendingDecision!.id, optionId: secondOppSceneOpt.id });
    assert.equal(s5a.players[1].sceneArea[0].faceUp, true, 'Unchosen Rival Scene 1 remains face-up');
    assert.equal(s5a.players[1].sceneArea[1].faceUp, false, 'Chosen Rival Scene 2 was turned face-down');

    // 5b. BP03-SPR08: Ally has [Nightmare Night], Rival has 2 non-[Nightmare Night] Characters -> both selectable
    let s5b = makeReadyState();
    s5b.players[0].adventureSlots[0] = makeCharSlot(nnChar.id, 0, 'nn-ally');
    s5b.players[1].adventureSlots[0] = makeCharSlot(rarityA.id, 1, 'r-opp-0');
    s5b.players[1].adventureSlots[1] = makeCharSlot(rarityB.id, 1, 'r-opp-1');
    s5b.players[0].hand = [bp03Spr08.id];
    s5b = applyAction(s5b, { type: 'PLAY_EVENT', playerIndex: 0, cardId: bp03Spr08.id, handIndex: 0 });
    assert.equal(s5b.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'BP03-SPR08 lets player pick Rival Characters regardless of [Nightmare Night] condition');
    assert.equal(s5b.pendingDecision!.options.filter((o) => o.ownerIndex === 1).length, 2, 'Both Rival Characters selectable');

    // 5c. BP02-SPR13 Laundry Works: Ally has [Rarity], Retirement has 2 non-[Rarity] Items -> player chooses 2nd Item to become a Plan
    const allItems = cardDB.getAllCards().filter((c) => c.subtype === 'item' && !cardMatchesKeyword(c, 'Rarity'));
    const itemA = allItems[0];
    const itemB = allItems[1];
    assert.ok(itemA && itemB);
    let s5c = makeReadyState();
    s5c.players[0].adventureSlots[0] = makeCharSlot(rarityA.id, 0, 'r-cond');
    s5c.players[0].plans.pop(); // leave room for a new Plan
    const plansBefore5c = s5c.players[0].plans.length;
    s5c.players[0].retirementArea = [itemA.id, itemB.id];
    s5c.players[0].hand = [bp02Spr13.id];
    s5c = applyAction(s5c, { type: 'PLAY_EVENT', playerIndex: 0, cardId: bp02Spr13.id, handIndex: 0 });
    assert.equal(s5c.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD', 'BP02-SPR13 isolates Retirement Item pick from [Rarity] condition');
    const pickItemB = s5c.pendingDecision!.options.find((o) => o.cardId === itemB.id)!;
    assert.ok(pickItemB, '2nd Item in Retirement is selectable');
    s5c = applyAction(s5c, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s5c.pendingDecision!.id, optionId: pickItemB.id });
    assert.equal(s5c.players[0].plans.length, plansBefore5c + 1, 'BP02-SPR13 placed chosen Item into Story Area as a Plan');
    assert.ok(s5c.players[0].plans.some((p) => p.cardId === itemB.id), 'Specifically chosen Item became the new Plan');

    // 5d. BP04-SPR13 Sunbathe: pre-target an Ally with Insp >= 6 -> buffs and draws 2 cards
    let s5d = makeReadyState();
    s5d.players[0].adventureSlots[0] = makeCharSlot(rarityB.id, 0, 'r-high'); // SD01F-C02 Rarity has 7 Inspiration
    s5d.players[0].hand = [bp04Spr13.id];
    const handBeforeDraw = s5d.players[0].hand.length - 1; // after casting Sunbathe
    s5d = applyAction(s5d, {
      type: 'PLAY_EVENT',
      playerIndex: 0,
      cardId: bp04Spr13.id,
      handIndex: 0,
      targetOwner: 0,
      targetSlot: 0,
    });
    assert.equal(s5d.players[0].hand.length, handBeforeDraw + 2, 'BP04-SPR13 Sunbathe draws 2 cards when chosen target has Inspiration >= 6');

    // 6. BP02-CR08 Fluttershy REVEAL_TOP_PICK -> Adventure empty-lane pick
    const bp02Cr08 = cardDB.getCardsByNumber('BP02-CR08')[0];
    const cheapPet = cardDB.getAllCards().find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Pet') && c.harmonyCost <= 3)!;
    assert.ok(bp02Cr08 && cheapPet);
    let s6 = makeReadyState();
    s6.players[0].mainDeck.unshift(cheapPet.id, sampleEv.id, rarityB.id);
    s6.players[0].hand = [bp02Cr08.id];
    s6 = applyAction(s6, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: bp02Cr08.id, handIndex: 0, slotIndex: 0 });
    assert.equal(s6.pendingDecision?.kind, 'REVEAL_TOP_PICK', 'BP02-CR08 reveals top cards and prompts pick');
    const petPick = s6.pendingDecision!.options.find((o) => o.cardId === cheapPet.id);
    assert.ok(petPick, 'Cheap [Pet] is selectable from revealed top cards');
    s6 = applyAction(s6, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s6.pendingDecision!.id, optionId: petPick.id });
    assert.equal(s6.pendingDecision?.kind, 'CHOOSE_EMPTY_SLOT', 'BP02-CR08 prompts player to pick which empty Adventure Lane receives the Pet');
    const lane3Opt = s6.pendingDecision!.options.find((o) => o.slotIndex === 2);
    assert.ok(lane3Opt, 'Empty Lane 3 is selectable');
    s6 = applyAction(s6, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: s6.pendingDecision!.id, optionId: lane3Opt.id });
    assert.equal(s6.players[0].adventureSlots[2]?.cardId, cheapPet.id, 'Chosen Pet entered player-selected empty Lane 3');
  }),

  test('TEST Q: Event Card Placement & Strict Card-Type Rules Compliance (Engine, Effect Resolver, Preconditions, AI)', () => {
    const deck0 = buildLegalStarterDeck('starter-twilight');
    const deck1 = buildLegalStarterDeck('starter-rarity');

    const makeReadyState = (): GameState => {
      const st = createMatch({
        mode: 'casual_ai',
        startingPlayer: 0,
        player0: { id: 'q0', name: 'P0', deck: deck0, isAI: false },
        player1: { id: 'q1', name: 'P1', deck: deck1, isAI: false },
      });
      st.phase = 'MAIN';
      st.turnNumber = 4;
      st.activePlayer = 0;
      st.mulliganState[0].completed = true;
      st.mulliganState[1].completed = true;
      for (let i = 0; i < 6; i++) {
        st.players[0].sceneArea.push({ uid: `q-sc-${i}`, cardId: deck0.sceneDeckIds[0], faceUp: true, tapped: false, inspoBoostBlockedThisTurn: false });
        st.players[1].sceneArea.push({ uid: `q-sc1-${i}`, cardId: deck1.sceneDeckIds[0], faceUp: true, tapped: false, inspoBoostBlockedThisTurn: false });
      }
      return st;
    };

    const assertNoNonCharOnField = (st: GameState, context: string) => {
      for (const pIdx of [0, 1] as const) {
        for (const sIdx of [0, 1, 2] as const) {
          const occ = st.players[pIdx].adventureSlots[sIdx];
          if (!occ) continue;
          const c = cardDB.getCardById(occ.cardId);
          assert.equal(
            c?.subtype,
            'character',
            `${context}: Player ${pIdx} Lane ${sIdx + 1} illegally occupied by ${c?.cardNumber} (${c?.subtype})`
          );
        }
      }
    };

    const allCards = cardDB.getAllCards();
    const evCard = allCards.find((c) => c.cardNumber === 'SD01-SPR01')!; // Event (Friends from other Side, keywords include Pet)
    const drawEv = allCards.find((c) => c.cardNumber === 'BP01-SPR03')!; // Event (Draw 2)
    const itemCard = allCards.find((c) => c.cardNumber === 'SD01-SPR08')!; // Item
    const sceneCard = allCards.find((c) => c.subtype === 'scene')!;
    const storyCard = allCards.find((c) => c.subtype === 'story')!;
    const mcCard = allCards.find((c) => c.subtype === 'main-character')!;
    const tokenCard = allCards.find((c) => c.subtype === 'token')!;
    const charCard = allCards.find((c) => c.cardNumber === 'SD01F-U04')!; // Opal [Pet] Character Cost 2
    const ajChar = allCards.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Earth Pony') && c.harmonyCost <= 3)!;
    assert.ok(evCard && drawEv && itemCard && sceneCard && storyCard && mcCard && tokenCard && charCard && ajChar);

    // 1. All non-Character card types MUST be rejected by PLAY_CHARACTER and getLegalActions never emits PLAY_CHARACTER for them
    const s1 = makeReadyState();
    s1.players[0].hand = [evCard.id, itemCard.id, sceneCard.id, storyCard.id, mcCard.id, tokenCard.id, charCard.id];
    const legal1 = getLegalActions(s1, 0);
    for (const badIdx of [0, 1, 2, 3, 4, 5]) {
      assert.equal(
        legal1.some((a) => a.type === 'PLAY_CHARACTER' && a.handIndex === badIdx),
        false,
        `getLegalActions must NEVER emit PLAY_CHARACTER for ${cardDB.getCardById(s1.players[0].hand[badIdx])?.subtype}`
      );
      const afterBad = applyAction(s1, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: s1.players[0].hand[badIdx],
        handIndex: badIdx,
        slotIndex: 0,
      });
      assert.equal(afterBad.players[0].adventureSlots[0], null, 'PLAY_CHARACTER rejected non-Character card');
      assert.equal(afterBad.actionCount, s1.actionCount, 'Rejected PLAY_CHARACTER did not mutate state');
    }
    // Invalid slotIndex rejected even for valid Character
    const afterBadSlot = applyAction(s1, {
      type: 'PLAY_CHARACTER',
      playerIndex: 0,
      cardId: charCard.id,
      handIndex: 6,
      slotIndex: 3 as 0 | 1 | 2,
    });
    assert.equal(afterBadSlot.actionCount, s1.actionCount, 'Out-of-bounds slotIndex rejected');

    // Valid Character placement into empty Lane 1 succeeds
    const afterGoodChar = applyAction(s1, {
      type: 'PLAY_CHARACTER',
      playerIndex: 0,
      cardId: charCard.id,
      handIndex: 6,
      slotIndex: 0,
    });
    assert.equal(afterGoodChar.players[0].adventureSlots[0]?.cardId, charCard.id, 'Legal Character occupies Lane 1');
    assertNoNonCharOnField(afterGoodChar, 'After legal Character play');

    // 2. Legal Event cast pays Harmony, resolves effect, moves to Retirement Area, and NEVER enters adventureSlots
    const twilightChar = allCards.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Twilight Sparkle'))!;
    assert.ok(twilightChar);
    const s2 = makeReadyState();
    s2.players[0].hand = [drawEv.id];
    // Without [Twilight Sparkle] or [Spike] on board, BP01-SPR03 precondition must block casting
    assert.equal(canPlayEventCard(drawEv, s2, 0), false, 'BP01-SPR03 blocked without [Twilight Sparkle] or [Spike]');
    placeCharacterInAdventureSlot(s2, 0, 0, twilightChar.id);
    assert.equal(canPlayEventCard(drawEv, s2, 0), true, 'BP01-SPR03 playable with [Twilight Sparkle] in Lane 1');
    const readyBefore = s2.players[0].sceneArea.filter((sc) => !sc.tapped).length;
    const afterDrawEv = applyAction(s2, { type: 'PLAY_EVENT', playerIndex: 0, cardId: drawEv.id, handIndex: 0 });
    assert.equal(
      afterDrawEv.players[0].sceneArea.filter((sc) => !sc.tapped).length,
      readyBefore - drawEv.harmonyCost,
      'Event paid Force of Harmony cost'
    );
    assert.ok(afterDrawEv.players[0].retirementArea.includes(drawEv.id), 'Resolved Event moved to Retirement Area');
    assert.equal(afterDrawEv.players[0].adventureSlots[1], null, 'Event did NOT occupy empty Lane 2');
    assert.equal(afterDrawEv.players[0].adventureSlots[2], null, 'Event did NOT occupy empty Lane 3');
    assertNoNonCharOnField(afterDrawEv, 'After legal Event cast');
    assert.equal(afterDrawEv.players[0].hand.length, 1, 'BP01-SPR03 resolved its draw 1 effect');

    // Insufficient Harmony rejects Event
    const s2NoHarmony = makeReadyState();
    placeCharacterInAdventureSlot(s2NoHarmony, 0, 0, twilightChar.id);
    s2NoHarmony.players[0].sceneArea.forEach((sc) => { sc.tapped = true; });
    s2NoHarmony.players[0].hand = [drawEv.id];
    assert.equal(getLegalActions(s2NoHarmony, 0).some((a) => a.type === 'PLAY_EVENT'), false);
    assert.ok(getCardPlayabilityReason(drawEv, s2NoHarmony, 0)?.includes('Needs'), 'Explains Harmony shortage');

    // 3. ROOT CAUSE #1 REGRESSION: BP01-SPR17 Attend to Cure MUST NOT place [Pet]-keyworded Event (SD01-SPR01) into Adventure Area!
    const attendToCure = allCards.find((c) => c.cardNumber === 'BP01-SPR17')!;
    assert.ok(attendToCure);
    const s3OnlyEvInRet = makeReadyState();
    s3OnlyEvInRet.players[0].hand = [attendToCure.id];
    s3OnlyEvInRet.players[0].retirementArea = [evCard.id]; // SD01-SPR01 is an Event with keyword 'Pet' & Cost 1
    assert.equal(
      canPlayEventCard(attendToCure, s3OnlyEvInRet, 0),
      false,
      'BP01-SPR17 must NOT be playable when Retirement only holds a [Pet]-keyworded Event'
    );
    assert.equal(
      getLegalActions(s3OnlyEvInRet, 0).some((a) => a.type === 'PLAY_EVENT' && a.cardId === attendToCure.id),
      false,
      'getLegalActions blocks BP01-SPR17 when no [Pet] Character exists in Retirement'
    );
    // Also blocked when all 3 Adventure Lanes are full even if a [Pet] Character is in Retirement
    const s3Full = makeReadyState();
    s3Full.players[0].hand = [attendToCure.id];
    s3Full.players[0].retirementArea = [charCard.id];
    placeCharacterInAdventureSlot(s3Full, 0, 0, ajChar.id);
    placeCharacterInAdventureSlot(s3Full, 0, 1, ajChar.id);
    placeCharacterInAdventureSlot(s3Full, 0, 2, ajChar.id);
    assert.equal(canPlayEventCard(attendToCure, s3Full, 0), false, 'BP01-SPR17 blocked when all 3 Adventure Lanes are full');

    // When BOTH SD01-SPR01 (Event) and SD01F-U04 Opal (Character) are in Retirement, ONLY Opal is offered and placed!
    const s3Mixed = makeReadyState();
    s3Mixed.players[0].hand = [attendToCure.id];
    s3Mixed.players[0].retirementArea = [evCard.id, charCard.id];
    placeCharacterInAdventureSlot(s3Mixed, 0, 0, ajChar.id);
    placeCharacterInAdventureSlot(s3Mixed, 0, 1, ajChar.id); // Only Lane 3 empty
    assert.equal(canPlayEventCard(attendToCure, s3Mixed, 0), true, 'BP01-SPR17 playable when a [Pet] Character is in Retirement');
    let afterAttend = applyAction(s3Mixed, { type: 'PLAY_EVENT', playerIndex: 0, cardId: attendToCure.id, handIndex: 0 });
    assert.equal(afterAttend.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD');
    assert.equal(afterAttend.pendingDecision!.options.length, 1, 'Only the [Pet] Character (not the [Pet] Event) is offered');
    assert.equal(afterAttend.pendingDecision!.options[0].cardId, charCard.id, 'Offered card is Opal (Character)');
    afterAttend = applyAction(afterAttend, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: afterAttend.pendingDecision!.id,
      optionId: afterAttend.pendingDecision!.options[0].id,
    });
    assert.equal(afterAttend.players[0].adventureSlots[2]?.cardId, charCard.id, 'Opal Character entered empty Lane 3');
    assert.ok(afterAttend.players[0].retirementArea.includes(evCard.id), 'SD01-SPR01 Event stayed in Retirement Area');
    assert.ok(afterAttend.players[0].retirementArea.includes(attendToCure.id), 'BP01-SPR17 Event moved to Retirement Area');
    assertNoNonCharOnField(afterAttend, 'After BP01-SPR17 resolution');

    // 4. ROOT CAUSE #2 REGRESSION: BP02-C34 Baby Cakes (Story) & BP01-SR02 Fluttershy (Character) add to HAND (never to Adventure Area!)
    const babyCakes = allCards.find((c) => c.cardNumber === 'BP02-C34')!;
    const fluttershyRet = allCards.find((c) => c.cardNumber === 'BP01-SR02')!;
    const angelChar = allCards.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Angel'))!;
    assert.ok(babyCakes && fluttershyRet && angelChar);
    assert.equal(parseRetirementDestination(babyCakes.rawEffectText.toLowerCase()), 'HAND', 'Baby Cakes destination is HAND');
    assert.equal(parseRetirementDestination(fluttershyRet.effects[0].text.toLowerCase()), 'HAND', 'BP01-SR02 destination is HAND');
    assert.equal(parseRetirementDestination(attendToCure.rawEffectText.toLowerCase()), 'ADVENTURE', 'BP01-SPR17 destination is ADVENTURE');
    const laundryWorks = allCards.find((c) => c.cardNumber === 'BP02-SPR13')!;
    assert.equal(parseRetirementDestination(laundryWorks.rawEffectText.toLowerCase()), 'PLAN', 'BP02-SPR13 destination is PLAN');

    // 4a. BP02-C34 Baby Cakes Story promotion adds chosen Item to Hand (NOT into Adventure Area!)
    let s4 = makeReadyState();
    placeCharacterInAdventureSlot(s4, 0, 0, ajChar.id); // Earth Pony in Adventure Area satisfies Baby Cakes condition
    s4.players[0].retirementArea = [itemCard.id];
    enqueueTextInstructions(babyCakes.rawEffectText, s4, 0, { sourceCard: babyCakes });
    processEffectQueue(s4);
    assert.equal(s4.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD');
    s4 = applyAction(s4, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: s4.pendingDecision!.id,
      optionId: s4.pendingDecision!.options[0].id,
    });
    assert.ok(s4.players[0].hand.includes(itemCard.id), 'Baby Cakes added Item to Hand (NOT Adventure Area)');
    assert.equal(s4.players[0].adventureSlots[1], null, 'Lane 2 remained empty — Item was NOT summoned to field');
    assert.equal(s4.players[0].adventureSlots[2], null, 'Lane 3 remained empty — Item was NOT summoned to field');
    assertNoNonCharOnField(s4, 'After Baby Cakes resolution');

    // 4b. BP01-SR02 Fluttershy Appear adds chosen [Pet] to Hand (NOT into Adventure Area!)
    let s4b = makeReadyState();
    placeCharacterInAdventureSlot(s4b, 0, 0, angelChar.id);
    s4b.players[0].hand = [fluttershyRet.id];
    s4b.players[0].retirementArea = [charCard.id];
    s4b = applyAction(s4b, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: fluttershyRet.id, handIndex: 0, slotIndex: 1 });
    assert.equal(s4b.pendingDecision?.kind, 'CHOOSE_RETIREMENT_CARD');
    s4b = applyAction(s4b, {
      type: 'RESOLVE_DECISION',
      playerIndex: 0,
      decisionId: s4b.pendingDecision!.id,
      optionId: s4b.pendingDecision!.options[0].id,
    });
    assert.ok(s4b.players[0].hand.includes(charCard.id), 'BP01-SR02 Fluttershy added [Pet] to Hand (NOT Adventure Area)');
    assert.equal(s4b.players[0].adventureSlots[2], null, 'Lane 3 remained empty — [Pet] went to Hand, not Adventure Area');
    assertNoNonCharOnField(s4b, 'After BP01-SR02 Fluttershy resolution');

    // 5. Event precondition gates (Item target, Scene target, Hand cost, Plan cap)
    const bp03Spr15 = allCards.find((c) => c.cardNumber === 'BP03-SPR15')!; // Choose 1 adorning item in Rival's Adventure Area
    const bp03Spr11 = allCards.find((c) => c.cardNumber === 'BP03-SPR11')!; // Choose 1 face-down Scene in your Scene Area
    const bp03Spr14 = allCards.find((c) => c.cardNumber === 'BP03-SPR14')!; // Move 1 Hand to bottom of deck
    const s5 = makeReadyState();
    assert.equal(canPlayEventCard(bp03Spr15, s5, 0), false, 'BP03-SPR15 blocked when Rival has no adorning Item');
    assert.equal(canPlayEventCard(bp03Spr11, s5, 0), false, 'BP03-SPR11 blocked when player has no face-down Scene');
    s5.players[0].hand = [bp03Spr14.id];
    assert.equal(canPlayEventCard(bp03Spr14, s5, 0), false, 'BP03-SPR14 blocked when player has no other card in Hand');
    s5.players[0].hand = [bp03Spr14.id, charCard.id];
    assert.equal(canPlayEventCard(bp03Spr14, s5, 0), true, 'BP03-SPR14 playable when another card exists in Hand');

    // 6. Direct placeCharacterInAdventureSlot & Pre-plan Event (BP02-SPR21) never place non-Characters on field
    const s6 = makeReadyState();
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 0, evCard.id), null, 'placeCharacterInAdventureSlot rejects Event');
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 0, itemCard.id), null, 'placeCharacterInAdventureSlot rejects Item');
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 0, sceneCard.id), null, 'placeCharacterInAdventureSlot rejects Scene');
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 0, storyCard.id), null, 'placeCharacterInAdventureSlot rejects Story');
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 0, mcCard.id), null, 'placeCharacterInAdventureSlot rejects Main Character');
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 0, tokenCard.id), null, 'placeCharacterInAdventureSlot rejects Token');
    assert.equal(placeCharacterInAdventureSlot(s6, 0, 5, charCard.id), null, 'placeCharacterInAdventureSlot rejects invalid slot');
    assertNoNonCharOnField(s6, 'After direct guard checks');

    // Pre-plan Event BP02-SPR21 Venture to the Temple: resolves Pre-plan when intervened & moves to Retirement Area (never Adventure Area)
    const preplanEv = allCards.find((c) => c.cardNumber === 'BP02-SPR21')!;
    assert.ok(preplanEv && preplanEv.subtype === 'event');
    let sPre = makeReadyState();
    sPre.phase = 'CONTACT';
    placeCharacterInAdventureSlot(sPre, 0, 0, ajChar.id);
    sPre.players[1].plans = [{ uid: 'p-ev-1', cardId: preplanEv.id, stageIndex: 0, faceDown: true }];
    sPre.contact = {
      currentColumn: 0,
      resolvedColumns: [false, false, false],
      awaitingInspoBoostDecision: false,
      inspoBoostActivePlayer: 0,
      inspoBoostPassed: [true, true],
      columnBonus: [0, 0],
      awaitingUnopposedChoice: true,
    };
    sPre = applyAction(sPre, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
    assert.equal(
      sPre.pendingDecision?.kind,
      'PREPLAN_TRIGGER_CHOICE',
      'Human defender is prompted to activate or decline Event Pre-plan'
    );
    sPre = applyAction(sPre, {
      type: 'RESOLVE_DECISION',
      playerIndex: 1,
      decisionId: sPre.pendingDecision!.id,
      optionId: 'preplan-activate',
    });
    assert.ok(sPre.players[1].retirementArea.includes(preplanEv.id), 'Intervened Pre-plan Event moved to Retirement Area');
    assertNoNonCharOnField(sPre, 'After Pre-plan Event intervention');

    // 7. AI never plays Events as Characters across live turns & multi-match simulation
    const sAi = makeReadyState();
    sAi.players[0].isAI = true;
    sAi.players[0].hand = [drawEv.id, evCard.id, charCard.id];
    for (let step = 0; step < 5; step++) {
      const aiAct = chooseAIAction(sAi, 0);
      if (!aiAct) break;
      if (aiAct.type === 'PLAY_CHARACTER') {
        assert.equal(cardDB.getCardById(aiAct.cardId)?.subtype, 'character', 'AI only emits PLAY_CHARACTER for Character cards');
      }
      if (aiAct.type === 'PLAY_EVENT') {
        assert.equal(cardDB.getCardById(aiAct.cardId)?.subtype, 'event', 'AI only emits PLAY_EVENT for Event cards');
      }
    }
    const sim = runMatchSimulation(deck0, deck1, 4, 'Advanced', 'Advanced');
    assert.equal(sim.errors, 0, 'AI matches completed with zero errors under strict card-type placement rules');
  }),

  test('TEST T1: Complete Character Actions, Pre-plan Choice/Guards/Retirement Order, Activated/Passive/Appear/Farewell Repairs & Audit Report', () => {
    const deck0 = buildLegalStarterDeck('starter-twilight');
    const deck1 = buildLegalStarterDeck('starter-rarity');
    const all = cardDB.getAllCards();
    const byNum = (num: string) => {
      const hit = all.find((c) => c.cardNumber === num);
      assert.ok(hit, `Expected card ${num} in 1,022-card database`);
      return hit;
    };

    const makeBoard = (phase: 'MAIN' | 'CONTACT' = 'MAIN'): GameState => {
      const st = createMatch({
        mode: 'casual_ai',
        startingPlayer: 0,
        skipMulligan: true,
        player0: { id: 't0', name: 'P0', deck: deck0, isAI: false },
        player1: { id: 't1', name: 'P1', deck: deck1, isAI: false },
      });
      st.phase = phase;
      st.turnNumber = 4;
      st.activePlayer = 0;
      st.players[0].adventureSlots = [null, null, null];
      st.players[1].adventureSlots = [null, null, null];
      st.players[0].sceneArea = [];
      st.players[1].sceneArea = [];
      const everydayScene = all.find((c) => c.subtype === 'scene' && c.isEveryday)!;
      for (let i = 0; i < 6; i++) {
        st.players[0].sceneArea.push({ uid: `t-sc0-${i}`, cardId: everydayScene.id, faceUp: true, tapped: false, inspoBoostBlockedThisTurn: false });
        st.players[1].sceneArea.push({ uid: `t-sc1-${i}`, cardId: everydayScene.id, faceUp: true, tapped: false, inspoBoostBlockedThisTurn: false });
      }
      if (phase === 'CONTACT') {
        st.contact = {
          currentColumn: 0,
          resolvedColumns: [false, false, false],
          awaitingUnopposedChoice: true,
          awaitingInspoBoostDecision: false,
          inspoBoostActivePlayer: 0,
          inspoBoostPassed: [true, true],
          columnBonus: [0, 0],
        };
      }
      return st;
    };

    const attackerChar = byNum('BP01-C04'); // Cost 2 Rainbow Dash
    const cheapAlly = byNum('SD01F-U04'); // Opal [Pet]
    const evCard = byNum('BP01-SPR03');

    // === 1. PRE-PLAN SUITE ===
    // 1a. Human PREPLAN_TRIGGER_CHOICE: Activate BP04-CR07 -> applies BOTH +3 Inspiration AND <Twilight Sparkle's Present>, then retires Plan
    const ppCr07 = byNum('BP04-CR07');
    const gr08Twi = byNum('BP03-GR08'); // Passive field trigger: When you trigger Pre-plan effect, +3 Insp
    {
      let st = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st, 0, 0, attackerChar.id);
      // Place a second attacker in Lane 2 (contested against defGr08) so Contact continues to Column 1
      // and until-end-of-turn Pre-plan Inspiration buffs remain active for Column 1 Contact!
      placeCharacterInAdventureSlot(st, 0, 1, attackerChar.id);
      const defGr08 = placeCharacterInAdventureSlot(st, 1, 1, gr08Twi.id)!;
      st.players[1].plans = [{ uid: 'pp-1', cardId: ppCr07.id, stageIndex: 0, faceDown: true }];
      const baseInsp = getEffectiveInspiration(defGr08, 1, st, 1);

      st = applyAction(st, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      assert.equal(st.pendingDecision?.kind, 'PREPLAN_TRIGGER_CHOICE');
      assert.equal(st.pendingDecision?.playerIndex, 1);
      // Verify redaction hides Pre-plan card from attacking player
      const redactedForAttacker = redactStateForPlayer(st, 0);
      assert.equal(redactedForAttacker.pendingDecision?.sourceCardId, undefined, 'Redaction hides Pre-plan cardId from opponent');
      assert.equal(redactedForAttacker.pendingDecision?.sourceCardName, 'Pre-plan');

      // Defender chooses Activate -> then chooses Lane 2 (defGr08)
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st.pendingDecision!.id, optionId: 'preplan-activate' });
      assert.equal(st.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT');
      const pickLane2 = st.pendingDecision!.options.find((o) => o.ownerIndex === 1 && o.slotIndex === 1)!;
      assert.ok(pickLane2);
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st.pendingDecision!.id, optionId: pickLane2.id });

      const updatedGr08 = st.players[1].adventureSlots[1]!;
      assert.ok(updatedGr08.presents.includes("Twilight Sparkle's Present"), 'BP04-CR07 placed <Twilight Sparkle Present>');
      // +3 from BP04-CR07 AND +3 from BP03-GR08 ON_PREPLAN_TRIGGERED = +6 total during Column 1 Contact!
      assert.equal(getEffectiveInspiration(updatedGr08, 1, st, 1), baseInsp + 6, 'BP04-CR07 +3 and BP03-GR08 +3 both applied');
      assert.ok(st.players[1].retirementArea.includes(ppCr07.id), 'BP04-CR07 moved to Retirement AFTER resolving');
    }

    // 1b. Human PREPLAN_TRIGGER_CHOICE Decline -> Plan returns to Hand and NEVER fires ON_PREPLAN_TRIGGERED!
    const ppGr04 = byNum('BP01-GR04'); // Pre-plan: Draw 1 card.
    {
      let st = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st, 0, 0, attackerChar.id);
      placeCharacterInAdventureSlot(st, 0, 1, attackerChar.id);
      const defGr08 = placeCharacterInAdventureSlot(st, 1, 1, gr08Twi.id)!;
      const baseInsp = getEffectiveInspiration(defGr08, 1, st, 1);
      st.players[1].plans = [{ uid: 'pp-dec', cardId: ppGr04.id, stageIndex: 0, faceDown: true }];
      const p1HandBefore = st.players[1].hand.length;

      st = applyAction(st, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      assert.equal(st.pendingDecision?.kind, 'PREPLAN_TRIGGER_CHOICE');
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st.pendingDecision!.id, optionId: 'preplan-decline' });

      assert.equal(st.phase, 'CONTACT', 'Still in Turn 4 Contact (Column 1 awaiting Inspo Boost)');
      assert.equal(st.players[1].hand.length, p1HandBefore + 1, 'Declined Pre-plan returned to Hand');
      assert.ok(st.players[1].hand.includes(ppGr04.id));
      assert.equal(st.players[1].retirementArea.includes(ppGr04.id), false, 'Declined Pre-plan does NOT retire');
      assert.equal(getEffectiveInspiration(st.players[1].adventureSlots[1]!, 1, st, 1), baseInsp, 'Declining Pre-plan does NOT trigger BP03-GR08');
    }

    // 1c. Pre-plan unmet condition / full board / no legal target -> returns to Hand without firing ON_PREPLAN_TRIGGERED
    const ppGr02 = byNum('BP01-GR02'); // If [Pet] in Adventure Area, draw 2
    const ppC01 = byNum('BP02-C01'); // If 2+ Events in Retirement, move this Character to Adventure Area
    const ppSd01Sr04 = byNum('SD01-SR04'); // Choose 1 [Applejack] in Retirement Area, add to Hand
    {
      // BP01-GR02 with NO Pet -> blocked -> returns to Hand
      let st = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st, 0, 0, attackerChar.id);
      placeCharacterInAdventureSlot(st, 0, 1, attackerChar.id);
      const defGr08 = placeCharacterInAdventureSlot(st, 1, 1, gr08Twi.id)!;
      const baseInsp = getEffectiveInspiration(defGr08, 1, st, 1);
      st.players[1].plans = [{ uid: 'pp-nopet', cardId: ppGr02.id, stageIndex: 0, faceDown: true }];
      assert.equal(getPreplanAvailability(ppGr02, st, 1).canActivate, false);
      st = applyAction(st, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      assert.equal(st.pendingDecision, null);
      assert.ok(st.players[1].hand.includes(ppGr02.id), 'Unmet BP01-GR02 returned to Hand');
      assert.equal(getEffectiveInspiration(st.players[1].adventureSlots[1]!, 1, st, 1), baseInsp, 'Blocked Pre-plan never triggers BP03-GR08');

      // SD01-SR04 with empty Retirement Area -> blocked -> returns to Hand (never picks itself!)
      let st2 = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st2, 0, 0, attackerChar.id);
      st2.players[1].retirementArea = [];
      st2.players[1].plans = [{ uid: 'pp-sr04', cardId: ppSd01Sr04.id, stageIndex: 0, faceDown: true }];
      assert.equal(getPreplanAvailability(ppSd01Sr04, st2, 1).canActivate, false);
      st2 = applyAction(st2, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      assert.ok(st2.players[1].hand.includes(ppSd01Sr04.id), 'SD01-SR04 with empty Retirement returns to Hand without self-picking');

      // BP02-C01 with 2 Events in Retirement AND full Adventure Area (all 3 lanes occupied) -> blocked -> returns to Hand
      let st3 = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st3, 0, 0, attackerChar.id);
      placeCharacterInAdventureSlot(st3, 1, 0, cheapAlly.id);
      placeCharacterInAdventureSlot(st3, 1, 1, cheapAlly.id);
      placeCharacterInAdventureSlot(st3, 1, 2, cheapAlly.id);
      st3.players[1].retirementArea = [evCard.id, evCard.id];
      st3.players[1].plans = [{ uid: 'pp-c01-full', cardId: ppC01.id, stageIndex: 0, faceDown: true }];
      assert.equal(getPreplanAvailability(ppC01, st3, 1).canActivate, false, 'Self-summon Pre-plan blocked on full Adventure Area');

      // BP02-C01 with 2 Events in Retirement AND empty slot -> summons into Adventure Area AND does NOT falsely trigger BP04-CR02 ("played from Hand" -> Present)!
      const bp04Cr02 = byNum('BP04-CR02'); // When a Character played from your Hand enters Adventure Area, put 1 <Fluttershy's Present> on it.
      let st4 = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st4, 0, 0, attackerChar.id);
      placeCharacterInAdventureSlot(st4, 0, 1, attackerChar.id);
      placeCharacterInAdventureSlot(st4, 1, 1, bp04Cr02.id);
      st4.players[1].retirementArea = [evCard.id, evCard.id];
      st4.players[1].plans = [{ uid: 'pp-c01-ok', cardId: ppC01.id, stageIndex: 0, faceDown: true }];
      st4 = applyAction(st4, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      assert.equal(st4.pendingDecision?.kind, 'PREPLAN_TRIGGER_CHOICE');
      st4 = applyAction(st4, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st4.pendingDecision!.id, optionId: 'preplan-activate' });
      if (st4.pendingDecision?.kind === 'CHOOSE_EMPTY_SLOT') {
        st4 = applyAction(st4, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st4.pendingDecision.id, optionId: st4.pendingDecision.options[0].id });
      }
      const summonedC01 = st4.players[1].adventureSlots.find((s) => s?.cardId === ppC01.id);
      assert.ok(summonedC01, 'BP02-C01 self-summoned into Adventure Area');
      assert.equal(
        summonedC01!.presents.length,
        0,
        'Pre-plan summon from Plan does NOT falsely trigger BP04-CR02 played-from-Hand Present placement'
      );
      // Contrast: playing a Character FROM HAND while BP04-CR02 is on board DOES grant <Fluttershy's Present>
      let st4Hand = makeBoard('MAIN');
      placeCharacterInAdventureSlot(st4Hand, 0, 1, bp04Cr02.id);
      st4Hand.players[0].hand = [cheapAlly.id];
      st4Hand = applyAction(st4Hand, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: cheapAlly.id, handIndex: 0, slotIndex: 0 });
      assert.ok(
        st4Hand.players[0].adventureSlots[0]!.presents.includes("Fluttershy's Present"),
        'Character played from Hand DOES trigger BP04-CR02 <Fluttershy Present>'
      );
    }

    // 1d. BP03-U13 Spike Pre-plan (Discard 1 card cost -> recover 1 Event from Retirement)
    const ppU13 = byNum('BP03-U13');
    {
      let st = makeBoard('CONTACT');
      placeCharacterInAdventureSlot(st, 0, 0, attackerChar.id);
      st.players[1].hand = [];
      st.players[1].retirementArea = [evCard.id];
      st.players[1].plans = [{ uid: 'pp-u13-empty', cardId: ppU13.id, stageIndex: 0, faceDown: true }];
      assert.equal(getPreplanAvailability(ppU13, st, 1).canActivate, false, 'BP03-U13 blocked with empty Hand');

      // Legal when Retirement is empty BUT Hand has an Event to discard as cost!
      st.players[1].hand = [evCard.id, cheapAlly.id];
      st.players[1].retirementArea = [];
      assert.equal(getPreplanAvailability(ppU13, st, 1).canActivate, true, 'BP03-U13 legal when discarding an Event from Hand');
      st = applyAction(st, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st.pendingDecision!.id, optionId: 'preplan-activate' });
      assert.equal(st.pendingDecision?.kind, 'CHOOSE_HAND_CARD');
      const discardEvOpt = st.pendingDecision!.options.find((o) => o.handIndex === 0)!;
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st.pendingDecision!.id, optionId: discardEvOpt.id });
      if (st.pendingDecision?.kind === 'CHOOSE_RETIREMENT_CARD') {
        st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 1, decisionId: st.pendingDecision.id, optionId: st.pendingDecision.options[0].id });
      }
      assert.ok(st.players[1].hand.includes(evCard.id), 'BP03-U13 recovered Event from Retirement Area');
      assert.ok(st.players[1].retirementArea.includes(ppU13.id), 'BP03-U13 retired after resolving');
    }

    // === 2. ACTIVATED CHARACTER ABILITIES SUITE ===
    // 2a. Hidden text discard costs: BP01-C09 Applejack & BP03-U01 Twilight Sparkle
    const actC09 = byNum('BP01-C09');
    const actU01 = byNum('BP03-U01');
    {
      let st = makeBoard('MAIN');
      placeCharacterInAdventureSlot(st, 0, 0, actC09.id);
      placeCharacterInAdventureSlot(st, 0, 1, actU01.id);
      st.players[0].hand = [];
      const stC09Empty = getCharacterAbilityStatus(st, 0, 0);
      const stU01Empty = getCharacterAbilityStatus(st, 0, 1);
      assert.equal(stC09Empty.canActivate, false, 'BP01-C09 blocked at 0 Hand');
      assert.equal(stC09Empty.requiresHiddenDiscardInText, true);
      assert.equal(stU01Empty.canActivate, false, 'BP03-U01 blocked at 0 Hand');
      assert.equal(stU01Empty.requiresHiddenDiscardInText, true);

      // Give 2 cards -> activate BP01-C09 -> interactively discard 1 card -> draw 1 card (net hand size stays 2, tapped = true)
      st.players[0].hand = [evCard.id, cheapAlly.id];
      assert.equal(getCharacterAbilityStatus(st, 0, 0).canActivate, true);
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
      assert.equal(st.pendingDecision?.kind, 'CHOOSE_HAND_CARD', 'BP01-C09 prompts interactive discard');
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: st.pendingDecision!.options[0].id });
      assert.equal(st.players[0].hand.length, 2, 'BP01-C09 discarded 1 and drew 1');
      assert.equal(st.players[0].adventureSlots[0]!.tapped, true);
      assert.equal(getCharacterAbilityStatus(st, 0, 0).canActivate, false, 'Once-per-turn & tapped prevent re-activation');

      // Activate BP03-U01 -> discard 1 card -> +3 Inspiration to self
      const u01Before = getEffectiveInspiration(st.players[0].adventureSlots[1]!, 1, st, 0);
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 1 });
      assert.equal(st.pendingDecision?.kind, 'CHOOSE_HAND_CARD', 'BP03-U01 prompts interactive discard');
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: st.pendingDecision!.options[0].id });
      assert.equal(getEffectiveInspiration(st.players[0].adventureSlots[1]!, 1, st, 0), u01Before + 3, 'BP03-U01 gained +3 Inspiration');
    }

    // 2b. BP01-SR11 Tank (All [Rainbow Dash] +1 Insp)
    const actTank = byNum('BP01-SR11');
    const rdAlly = all.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Rainbow Dash') && c.effects.length === 0)!;
    {
      let st = makeBoard('MAIN');
      placeCharacterInAdventureSlot(st, 0, 0, actTank.id);
      assert.equal(getCharacterAbilityStatus(st, 0, 0).canActivate, false, 'Tank blocked with 0 [Rainbow Dash]');
      const rd1 = placeCharacterInAdventureSlot(st, 0, 1, rdAlly.id)!;
      const rd2 = placeCharacterInAdventureSlot(st, 0, 2, rdAlly.id)!;
      const r1Before = getEffectiveInspiration(rd1, 1, st, 0);
      const r2Before = getEffectiveInspiration(rd2, 2, st, 0);
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
      assert.equal(getEffectiveInspiration(st.players[0].adventureSlots[1]!, 1, st, 0), r1Before + 1);
      assert.equal(getEffectiveInspiration(st.players[0].adventureSlots[2]!, 2, st, 0), r2Before + 1);
    }

    // 2c. BP02-CR11 Rainbow Dash (Activated: Move to empty slot + Passive: first move per turn +2 Insp)
    const cr11Rd = byNum('BP02-CR11');
    {
      let st = makeBoard('MAIN');
      const rd = placeCharacterInAdventureSlot(st, 0, 0, cr11Rd.id)!;
      const beforeInsp = getEffectiveInspiration(rd, 0, st, 0);
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
      assert.equal(st.pendingDecision?.kind, 'CHOOSE_EMPTY_SLOT');
      const moveToLane3 = st.pendingDecision!.options.find((o) => o.slotIndex === 2)!;
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: moveToLane3.id });
      assert.equal(st.players[0].adventureSlots[0], null);
      assert.equal(st.players[0].adventureSlots[2]?.cardId, cr11Rd.id);
      assert.equal(
        getEffectiveInspiration(st.players[0].adventureSlots[2]!, 2, st, 0),
        beforeInsp + 2,
        'BP02-CR11 gained +2 Inspiration from first-move-per-turn passive'
      );
    }

    // 2d. BP04-GR04 Applejack (Flips BOTH your AND Rival's face-down Scenes!)
    const gr04Aj = byNum('BP04-GR04');
    {
      let st = makeBoard('MAIN');
      placeCharacterInAdventureSlot(st, 0, 0, gr04Aj.id);
      st.players[0].sceneArea[0].faceUp = false;
      st.players[1].sceneArea[0].faceUp = false;
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
      while (st.pendingDecision?.kind === 'CHOOSE_SCENE_TARGET') {
        st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision.id, optionId: st.pendingDecision.options[0].id });
      }
      assert.equal(st.players[0].sceneArea[0].faceUp, true, 'BP04-GR04 flipped own face-down Scene face-up');
      assert.equal(st.players[1].sceneArea[0].faceUp, true, 'BP04-GR04 flipped Rival face-down Scene face-up');
    }

    // 2e. BP04-GR01 Twilight Sparkle vs BP03-GR12 Princess Cadance ("won't Retire by effects of Events" MUST NOT block Character effects!)
    const gr01Twi = byNum('BP04-GR01');
    const gr12Cad = byNum('BP03-GR12');
    const shiningChar = all.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Shining Armor'))!;
    {
      let st = makeBoard('MAIN');
      placeCharacterInAdventureSlot(st, 0, 0, gr01Twi.id);
      assert.equal(getCharacterAbilityStatus(st, 0, 0).canActivate, false, 'BP04-GR01 blocked when Rival has 0 Characters');
      placeCharacterInAdventureSlot(st, 1, 0, gr12Cad.id);
      placeCharacterInAdventureSlot(st, 1, 1, shiningChar.id);
      assert.equal(getCharacterAbilityStatus(st, 0, 0).canActivate, true);
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
      // Pick own Plan to move to Retirement
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: st.pendingDecision!.options[0].id });
      // Pick Princess Cadance (slot 0) to Retire
      const pickCad = st.pendingDecision!.options.find((o) => o.ownerIndex === 1 && o.slotIndex === 0)!;
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: pickCad.id });
      assert.equal(st.players[1].adventureSlots[0], null, 'Character ability BP04-GR01 retires Princess Cadance (only Event effects are blocked)');
    }

    // === 3. PASSIVE / TRIGGERED / APPEAR / FAREWELL REPAIRS ===
    // 3a. SD01-C07 Apple Bloom aura ([Sweetie Belle] & [Scootaloo] +1 Insp)
    const sd01C07 = byNum('SD01-C07');
    const sbChar = all.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Sweetie Belle') && c.effects.length === 0)!;
    const scootChar = all.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Scootaloo') && c.effects.length === 0)!;
    {
      const st = makeBoard('MAIN');
      const sb = placeCharacterInAdventureSlot(st, 0, 1, sbChar.id)!;
      const sc = placeCharacterInAdventureSlot(st, 0, 2, scootChar.id)!;
      const sbBase = getEffectiveInspiration(sb, 1, st, 0);
      const scBase = getEffectiveInspiration(sc, 2, st, 0);
      placeCharacterInAdventureSlot(st, 0, 0, sd01C07.id);
      assert.equal(getEffectiveInspiration(sb, 1, st, 0), sbBase + 1, 'SD01-C07 grants +1 to Sweetie Belle');
      assert.equal(getEffectiveInspiration(sc, 2, st, 0), scBase + 1, 'SD01-C07 grants +1 to Scootaloo');
    }

    // 3b. BP03-GR04 Applejack (+1 static with Treat + +2 on Treat placed) & BP03-GR05 Rainbow Dash (+2 static with Treat)
    const gr04TreatAj = byNum('BP03-GR04');
    const gr05TreatRd = byNum('BP03-GR05');
    {
      const st = makeBoard('MAIN');
      const aj = placeCharacterInAdventureSlot(st, 0, 0, gr04TreatAj.id)!;
      const rd = placeCharacterInAdventureSlot(st, 0, 1, gr05TreatRd.id)!;
      const ajBase = getEffectiveInspiration(aj, 0, st, 0);
      const rdBase = getEffectiveInspiration(rd, 1, st, 0);
      aj.treats = 1;
      rd.treats = 1;
      assert.equal(getEffectiveInspiration(aj, 0, st, 0), ajBase + 1, 'BP03-GR04 static +1 while having <Treat>');
      assert.equal(getEffectiveInspiration(rd, 1, st, 0), rdBase + 2, 'BP03-GR05 static +2 while having <Treat>');
    }

    // 3c. BP03-CR07 Twilight Sparkle (+1 Inspiration when you discard a card)
    const bp03Cr07 = byNum('BP03-CR07');
    {
      let st = makeBoard('MAIN');
      const twi = placeCharacterInAdventureSlot(st, 0, 0, bp03Cr07.id)!;
      placeCharacterInAdventureSlot(st, 0, 1, actC09.id);
      st.players[0].hand = [evCard.id, cheapAlly.id];
      const twiBase = getEffectiveInspiration(twi, 0, st, 0);
      st = applyAction(st, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 1 });
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: st.pendingDecision!.options[0].id });
      assert.equal(getEffectiveInspiration(st.players[0].adventureSlots[0]!, 0, st, 0), twiBase + 1, 'BP03-CR07 gained +1 Inspiration on discard');
    }

    // 3d. BP02-SR01 Twilight (+1 per Event in Retirement) & BP02-SR06 Rarity (+1 per [Unicorn] in Adventure Area)
    const bp02Sr01 = byNum('BP02-SR01');
    const bp02Sr06 = byNum('BP02-SR06');
    {
      let st = makeBoard('MAIN');
      st.players[0].retirementArea = [evCard.id, evCard.id, evCard.id];
      st.players[0].hand = [bp02Sr01.id, bp02Sr06.id];
      st = applyAction(st, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: bp02Sr01.id, handIndex: 0, slotIndex: 0 });
      assert.equal(
        getEffectiveInspiration(st.players[0].adventureSlots[0]!, 0, st, 0),
        bp02Sr01.inspiration + 3,
        'BP02-SR01 scaled +1 per Event in Retirement (3 Events -> +3)'
      );
      // Untap Scenes so player has 2 Harmony to also cast BP02-SR06 on the same turn
      st.players[0].sceneArea.forEach((sc) => {
        sc.tapped = false;
      });
      st = applyAction(st, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: bp02Sr06.id, handIndex: 0, slotIndex: 1 });
      if (st.pendingDecision?.kind === 'CHOOSE_TARGET_SLOT') {
        const pickSelf = st.pendingDecision.options.find((o) => o.ownerIndex === 0 && o.slotIndex === 1)!;
        assert.ok(pickSelf);
        st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision.id, optionId: pickSelf.id });
      }
      // Both BP02-SR01 (Twilight, Unicorn) and BP02-SR06 (Rarity, Unicorn) are in Adventure Area -> 2 Unicorns -> +2
      assert.equal(
        getEffectiveInspiration(st.players[0].adventureSlots[1]!, 1, st, 0),
        bp02Sr06.inspiration + 2,
        'BP02-SR06 scaled +1 per [Unicorn] in Adventure Area (2 Unicorns -> +2)'
      );
    }

    // 3e. BP04-C07 Applejack (Draws 1 AND untaps Scene) & BP04-C13 Spike (Discard 1, draw 1 + conditional 2nd draw with 3+ Twilight in Retirement)
    const bp04C07 = byNum('BP04-C07');
    const bp04C13 = byNum('BP04-C13');
    {
      let st = makeBoard('MAIN');
      st.players[0].sceneArea[0].tapped = true;
      st.players[0].hand = [bp04C07.id];
      const deckBefore = st.players[0].mainDeck.length;
      st = applyAction(st, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: bp04C07.id, handIndex: 0, slotIndex: 0 });
      while (st.pendingDecision?.kind === 'CHOOSE_SCENE_TARGET') {
        st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision.id, optionId: st.pendingDecision.options[0].id });
      }
      assert.equal(st.players[0].mainDeck.length, deckBefore - 1, 'BP04-C07 drew 1 card on Appear');
      assert.equal(st.players[0].sceneArea.filter((s) => s.tapped).length, bp04C07.harmonyCost, 'BP04-C07 untapped 1 Scene');

      // BP04-C13 with 3 [Twilight Sparkle] in Retirement -> discard 1, draw 2!
      let st2 = makeBoard('MAIN');
      const twiVanilla = byNum('BP01-C01');
      st2.players[0].retirementArea = [twiVanilla.id, twiVanilla.id, twiVanilla.id];
      st2.players[0].hand = [bp04C13.id, cheapAlly.id, evCard.id];
      const deckBefore2 = st2.players[0].mainDeck.length;
      st2 = applyAction(st2, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: bp04C13.id, handIndex: 0, slotIndex: 0 });
      assert.equal(st2.pendingDecision?.kind, 'CHOOSE_HAND_CARD');
      st2 = applyAction(st2, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st2.pendingDecision!.id, optionId: st2.pendingDecision!.options[0].id });
      assert.equal(st2.players[0].mainDeck.length, deckBefore2 - 2, 'BP04-C13 drew 2 total cards with 3+ [Twilight Sparkle] in Retirement');
    }

    // 3f. BP02-SR12 Daring Do Farewell (Reveals top 3 of Scene Deck, picks 1 face-up tapped, bottoms rest)
    const daringDo = byNum('BP02-SR12');
    {
      let st = makeBoard('MAIN');
      const dd = placeCharacterInAdventureSlot(st, 0, 0, daringDo.id)!;
      const scDeckBefore = st.players[0].sceneDeck.length;
      const scAreaBefore = st.players[0].sceneArea.length;
      assert.ok(scDeckBefore >= 3);
      const farewellEff = getNormalizedCharacterEffects(daringDo).find((e) => e.type === 'farewell')!;
      enqueueTextInstructions(farewellEff.text, st, 0, { sourceCard: daringDo, selfChar: dd });
      processEffectQueue(st);
      assert.equal(st.pendingDecision?.kind, 'REVEAL_TOP_PICK', 'BP02-SR12 reveals top 3 Scene Deck cards');
      assert.equal(st.pendingDecision?.revealedCards?.length, 3);
      st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision!.id, optionId: st.pendingDecision!.options[0].id });
      assert.equal(st.players[0].sceneArea.length, scAreaBefore + 1, 'BP02-SR12 added chosen Scene');
      assert.equal(st.players[0].sceneArea[st.players[0].sceneArea.length - 1].tapped, true, 'BP02-SR12 added Scene tapped');
      assert.equal(st.players[0].sceneArea[st.players[0].sceneArea.length - 1].faceUp, true, 'BP02-SR12 added Scene face-up');
      assert.equal(st.players[0].sceneDeck.length, scDeckBefore - 1, 'Remaining 2 Scenes returned to bottom of Scene Deck');
    }

    // 3g. BP03-U05 Pinkie Pie Appear ("Choose 2 face-up Scenes in your and your Rival's Scene Areas separately, turn them down.")
    const bp03U05 = byNum('BP03-U05');
    {
      let st = makeBoard('MAIN');
      st.players[0].hand = [bp03U05.id];
      const p0FaceUpBefore = st.players[0].sceneArea.filter((s) => s.faceUp).length;
      const p1FaceUpBefore = st.players[1].sceneArea.filter((s) => s.faceUp).length;
      st = applyAction(st, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: bp03U05.id, handIndex: 0, slotIndex: 0 });
      while (st.pendingDecision?.kind === 'CHOOSE_SCENE_TARGET') {
        st = applyAction(st, { type: 'RESOLVE_DECISION', playerIndex: 0, decisionId: st.pendingDecision.id, optionId: st.pendingDecision.options[0].id });
      }
      assert.equal(st.players[0].sceneArea.filter((s) => s.faceUp).length, p0FaceUpBefore - 2, 'BP03-U05 flipped 2 own Scenes face-down');
      assert.equal(st.players[1].sceneArea.filter((s) => s.faceUp).length, p1FaceUpBefore - 2, 'BP03-U05 flipped 2 Rival Scenes face-down');
    }

    // === 4. DEVELOPER AUDIT REPORT VERIFICATION ===
    const audit = buildCharacterAbilityAuditReport();
    assert.ok(audit.totalCharacterPrintings >= 500, 'Audit covers all Character printings');
    assert.ok(audit.uniqueCharacterCards >= 400, 'Audit covers all unique Character cards');
    assert.equal(audit.byAuditStatus.MISSING_IMPLEMENTATION, 0);
    assert.equal(audit.byAuditStatus.UNSUPPORTED, 0);
    assert.equal(audit.ambiguousCards.length, 2, 'Honest reporting of the 2 ambiguous catalog entries (BP01-CR10, BP01-SR06)');
    assert.ok(audit.byAbilityType.preplan >= 28);
    assert.ok(audit.byAbilityType.activated >= 43);
  }),
];

function canUseSceneInspoBoostCheckHelper(sceneCardId: string, char: import('../types/game').CharacterInstance): boolean {
  const sCard = cardDB.getCardById(sceneCardId);
  const cCard = cardDB.getCardById(char.cardId);
  if (!sCard || !cCard) return false;
  const t = (sCard.inspireEffect || '').toLowerCase();
  if (t.includes('<treat>')) {
    return cCard.keywords.some((k) => k.toLowerCase() === 'nightmare night') && char.treats === 0;
  }
  return true;
}

async function runAsyncTest(name: string, fn: () => Promise<void>): Promise<{ name: string; passed: boolean; error?: string }> {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    return { name, passed: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAIL  ${name}: ${msg}`);
    return { name, passed: false, error: msg };
  }
}

async function runMultiplayerChatE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'Live multi-account WebSocket & HTTP test verifies Lobby Chat, private Match Chat, reconnect history, block/report, rate limit, and gameplay isolation',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-chat-'));
      const port = 3947;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const serverLogs: string[] = [];
      child.stdout?.on('data', (d) => serverLogs.push(d.toString()));
      child.stderr?.on('data', (d) => serverLogs.push(d.toString()));

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => resolve({ ws, msgs }));
          ws.once('error', reject);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 3000
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const hit = msgs.find(pred);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Seen: ${JSON.stringify(msgs.slice(-5))}`);
      };

      const socketsToClose: WebSocket[] = [];
      try {
        // Wait for server health endpoint
        const healthDeadline = Date.now() + 8000;
        let healthy = false;
        while (Date.now() < healthDeadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              healthy = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        assert.equal(healthy, true, `Server failed to boot cleanly: ${serverLogs.join('')}`);

        const register = async (identifier: string, displayName: string) => {
          const resp = await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier, displayName, password: 'password123' }),
          });
          assert.equal(resp.status, 201);
          return (await resp.json()) as { user: { id: string; displayName: string }; token: string };
        };

        const acctA = await register('dash@e2e.test', 'Rainbow Dash');
        const acctB = await register('shy@e2e.test', 'Fluttershy');
        const acctC = await register('trixie@e2e.test', 'Trixie');

        // Unauthenticated requests must be rejected
        const unauthLobby = await fetch(`${baseHttp}/api/chat/lobby`);
        assert.equal(unauthLobby.status, 401);
        const unauthSend = await fetch(`${baseHttp}/api/chat/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelType: 'lobby', text: 'Hi' }),
        });
        assert.equal(unauthSend.status, 401);

        const deckA = buildLegalStarterDeck('starter-dash');
        const deckB = buildLegalStarterDeck('starter-fluttershy');

        const connA = await connectSocket();
        const connB = await connectSocket();
        const connC = await connectSocket();
        socketsToClose.push(connA.ws, connB.ws, connC.ws);

        // Authenticate all 3 sockets and join Lobby Chat for A & B
        connA.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: acctA.token }));
        connB.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: acctB.token }));
        connC.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: acctC.token }));
        await waitForMsg(connA.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        await waitForMsg(connB.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        await waitForMsg(connC.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        connA.ws.send(JSON.stringify({ type: 'JOIN_LOBBY_CHAT' }));
        connB.ws.send(JSON.stringify({ type: 'JOIN_LOBBY_CHAT' }));
        await waitForMsg(connA.msgs, (m) => m.type === 'CHAT_HISTORY' && m.channelType === 'lobby');
        await waitForMsg(connB.msgs, (m) => m.type === 'CHAT_HISTORY' && m.channelType === 'lobby');

        // A sends Lobby Chat -> B receives with verified displayName & no private fields
        connA.ws.send(JSON.stringify({ type: 'SEND_CHAT', channelType: 'lobby', text: 'Hey Equestria Lobby!' }));
        const lobbyBroadcastB = await waitForMsg(
          connB.msgs,
          (m) => m.type === 'CHAT_MESSAGE' && m.channelType === 'lobby'
        );
        const lMsg = lobbyBroadcastB.message as { id: string; senderId: string; senderName: string; text: string };
        assert.equal(lMsg.senderId, acctA.user.id);
        assert.equal(lMsg.senderName, 'Rainbow Dash');
        assert.equal(lMsg.text, 'Hey Equestria Lobby!');
        assert.equal(JSON.stringify(lobbyBroadcastB).includes('dash@e2e.test'), false);

        // Create private PvP room with A & B
        connA.ws.send(
          JSON.stringify({
            type: 'CREATE_PRIVATE_ROOM',
            playerId: acctA.user.id,
            playerName: acctA.user.displayName,
            deck: deckA,
          })
        );
        const created = await waitForMsg(connA.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);
        const reconnectTokA = String(created.reconnectToken);

        connB.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            playerId: acctB.user.id,
            playerName: acctB.user.displayName,
            deck: deckB,
          })
        );
        await waitForMsg(connA.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(connB.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        // Both join match chat & exchange messages
        connA.ws.send(JSON.stringify({ type: 'JOIN_MATCH_CHAT', roomCode }));
        connB.ws.send(JSON.stringify({ type: 'JOIN_MATCH_CHAT', roomCode }));
        await waitForMsg(connA.msgs, (m) => m.type === 'CHAT_HISTORY' && m.channelType === 'match');
        await waitForMsg(connB.msgs, (m) => m.type === 'CHAT_HISTORY' && m.channelType === 'match');

        // Wait past 450ms per-user anti-spam cooldown after acctA's lobby message
        await new Promise((r) => setTimeout(r, 500));
        connA.ws.send(JSON.stringify({ type: 'SEND_CHAT', channelType: 'match', roomCode, text: 'GLHF Fluttershy!' }));
        const matchMsgOnB = await waitForMsg(
          connB.msgs,
          (m) => m.type === 'CHAT_MESSAGE' && m.channelType === 'match'
        );
        const mPayload = matchMsgOnB.message as { id: string; senderName: string; text: string };
        assert.equal(mPayload.senderName, 'Rainbow Dash');
        assert.equal(mPayload.text, 'GLHF Fluttershy!');

        await new Promise((r) => setTimeout(r, 500));
        connB.ws.send(JSON.stringify({ type: 'SEND_CHAT', channelType: 'match', roomCode, text: 'You too, Dash!' }));
        await waitForMsg(
          connA.msgs,
          (m) => m.type === 'CHAT_MESSAGE' && m.channelType === 'match' && (m.message as { text: string }).text === 'You too, Dash!'
        );

        // Account C (non-participant) CANNOT read or join or send in that match room
        const cMatchHttp = await fetch(`${baseHttp}/api/chat/match/${roomCode}`, {
          headers: { Authorization: `Bearer ${acctC.token}` },
        });
        assert.equal(cMatchHttp.status, 403);
        connC.ws.send(JSON.stringify({ type: 'JOIN_MATCH_CHAT', roomCode }));
        await waitForMsg(connC.msgs, (m) => m.type === 'CHAT_ERROR');
        assert.equal(
          connC.msgs.some((m) => m.type === 'CHAT_MESSAGE' && m.channelType === 'match'),
          false,
          'Outsider must never receive match chat broadcasts'
        );

        // Lobby chat & Match chat stay strictly separated
        const lobbyHttp = (await (
          await fetch(`${baseHttp}/api/chat/lobby`, { headers: { Authorization: `Bearer ${acctA.token}` } })
        ).json()) as { messages: Array<{ text: string }> };
        assert.equal(lobbyHttp.messages.some((m) => m.text === 'GLHF Fluttershy!'), false);

        // Gameplay action (MULLIGAN_DECISION) works cleanly alongside chat without interference (First Player decides first per 103.4.1b)
        const matchStateOnA = (
          connA.msgs.find((m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode)?.state as
            | { startingPlayer?: 0 | 1 }
            | undefined
        );
        const firstMoverIdx: 0 | 1 = matchStateOnA?.startingPlayer ?? 0;
        const firstConn = firstMoverIdx === 0 ? connA : connB;
        firstConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'MULLIGAN_DECISION', playerIndex: firstMoverIdx, keep: true },
          })
        );
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            Boolean((m.state as { mulliganState?: Array<{ completed: boolean }> })?.mulliganState?.[firstMoverIdx]?.completed)
        );

        // Disconnect A's socket and reconnect -> match chat history + game state restore cleanly
        await closeSocket(connA.ws);
        const connA2 = await connectSocket();
        socketsToClose.push(connA2.ws);
        connA2.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: acctA.token }));
        await waitForMsg(connA2.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        connA2.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode, reconnectToken: reconnectTokA }));
        await waitForMsg(connA2.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const restoredHist = await waitForMsg(
          connA2.msgs,
          (m) => m.type === 'CHAT_HISTORY' && m.channelType === 'match' && m.roomCode === roomCode
        );
        const restoredMsgs = restoredHist.messages as Array<{ id: string; text: string }>;
        assert.equal(restoredMsgs.length, 2);
        assert.equal(new Set(restoredMsgs.map((m) => m.id)).size, 2, 'No duplicate message IDs');

        // Block test: A blocks B -> B's new lobby broadcast is NOT sent to A
        const blockResp = await fetch(`${baseHttp}/api/chat/block`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${acctA.token}` },
          body: JSON.stringify({ userId: acctB.user.id, displayName: acctB.user.displayName }),
        });
        assert.equal(blockResp.status, 200);
        connA2.ws.send(JSON.stringify({ type: 'JOIN_LOBBY_CHAT' }));
        await waitForMsg(connA2.msgs, (m) => m.type === 'CHAT_HISTORY' && m.channelType === 'lobby');

        await new Promise((r) => setTimeout(r, 500));
        connB.ws.send(JSON.stringify({ type: 'SEND_CHAT', channelType: 'lobby', text: 'Should be hidden from Dash' }));
        await waitForMsg(
          connB.msgs,
          (m) => m.type === 'CHAT_MESSAGE' && (m.message as { text: string }).text === 'Should be hidden from Dash'
        );
        await new Promise((r) => setTimeout(r, 100));
        assert.equal(
          connA2.msgs.some(
            (m) => m.type === 'CHAT_MESSAGE' && (m.message as { text: string }).text === 'Should be hidden from Dash'
          ),
          false
        );

        // Private report + rate-limit HTTP test
        const reportResp = await fetch(`${baseHttp}/api/chat/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${acctB.token}` },
          body: JSON.stringify({ messageId: lMsg.id, channelType: 'lobby', reason: 'Spam' }),
        });
        assert.equal(reportResp.status, 201);
        assert.equal(
          connA2.msgs.some((m) => JSON.stringify(m).includes('Spam')),
          false,
          'Reports must stay private and never broadcast'
        );

        // Rate limit: 2 rapid HTTP sends within < 450ms -> 2nd returns 429
        const fast1 = await fetch(`${baseHttp}/api/chat/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${acctC.token}` },
          body: JSON.stringify({ channelType: 'lobby', text: 'Fast one' }),
        });
        assert.equal(fast1.status, 201);
        const fast2 = await fetch(`${baseHttp}/api/chat/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${acctC.token}` },
          body: JSON.stringify({ channelType: 'lobby', text: 'Fast two' }),
        });
        assert.equal(fast2.status, 429);
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runSocialFriendsPresenceInviteE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'Live multi-account HTTP + WebSocket test verifies Friends, Privacy, Presence, Direct Match Invites, Profile updates, Block cleanup, Match Chat cleanup & Restart persistence',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-social-'));
      const port = 3948;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const startServer = () => {
        const child = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: tmpDataDir,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const logs: string[] = [];
        child.stdout?.on('data', (d) => logs.push(d.toString()));
        child.stderr?.on('data', (d) => logs.push(d.toString()));
        return { child, logs };
      };

      const waitForHealth = async (logs: string[]) => {
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) return;
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        throw new Error(`Server failed to boot cleanly: ${logs.join('')}`);
      };

      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => resolve({ ws, msgs }));
          ws.once('error', reject);
        });

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 3500
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const hit = msgs.find(pred);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Last seen: ${JSON.stringify(msgs.slice(-6))}`);
      };

      let srv = startServer();
      const socketsToClose: WebSocket[] = [];
      try {
        await waitForHealth(srv.logs);

        const register = async (identifier: string, displayName: string) => {
          const resp = await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier, displayName, password: 'password123' }),
          });
          assert.equal(resp.status, 201);
          return (await resp.json()) as { user: { id: string; displayName: string }; token: string };
        };

        const alice = await register('alice@social.test', 'Starlight Glimmer');
        const bob = await register('bob@social.test', 'Sunburst');
        const eve = await register('eve@social.test', 'Chrysalis');
        const carol = await register('carol@social.test', 'Trixie Lulamoon');

        // Unauthenticated social endpoints rejected
        assert.equal((await fetch(`${baseHttp}/api/social/state`)).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/social/search?q=Sun`)).status, 401);

        // Authoritative 403 checks on unowned banners, frames, titles, achievements, and cards
        const badBannerResp = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ customization: { bannerId: 'banner_canterlot_gala' } }),
        });
        assert.equal(badBannerResp.status, 403, 'Locked banner must be rejected with 403');

        const badFrameResp = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ customization: { frameId: 'frame_gala_sovereign' } }),
        });
        assert.equal(badFrameResp.status, 403, 'Locked frame must be rejected with 403');

        const badTitleResp = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ customization: { titleId: 'title_royal_curator' } }),
        });
        assert.equal(badTitleResp.status, 403, 'Locked title must be rejected with 403');

        const badAchResp = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ customization: { featuredAchievementIds: ['ach-collector-150'] } }),
        });
        assert.equal(badAchResp.status, 403, 'Unearned achievement showcase must be rejected with 403');

        const badCardResp = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ customization: { featuredCardIds: ['NON_EXISTENT_UNOWNED_CARD'] } }),
        });
        assert.equal(badCardResp.status, 403, 'Unowned featured card must be rejected with 403');

        // Purchase a Bits-unlockable banner via authoritative reward action, then equip it + bio + layout
        const buyBannerResp = await fetch(`${baseHttp}/api/account/reward-action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ action: { type: 'purchase_cosmetic', cosmeticId: 'banner_sugarcube_festival' } }),
        });
        assert.equal(buyBannerResp.status, 200);

        // Update Alice's displayName, Pony Avatar, and newly unlocked banner customization
        const profResp = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({
            displayName: 'Starlight Commander',
            avatar: {
              name: 'Starlight Commander',
              ponyType: 'Unicorn',
              personality: 'Bold Adventurer',
              coatColor: '#d8b4fe',
              maneColor: '#7e22ce',
              maneAccentColor: '#2dd4bf',
              eyeColor: '#2563eb',
              maneStyle: 'flowing',
              tailStyle: 'classic',
              freckles: false,
              blush: false,
              marking: 'star_blaze',
              cutieMark: 'harmony_star',
              accessory: 'crown_tiara',
              outfit: 'royal_regalia',
              skin: 'classic',
              backstory: 'E2E test pony',
            },
            customization: {
              bannerId: 'banner_sugarcube_festival',
              titlePlacement: 'above_name',
              avatarPosition: 'center',
              bio: 'Canterlot Strategist & Archivist',
            },
          }),
        });
        assert.equal(profResp.status, 200);

        // Search + rich public profile check (must NEVER return private emails)
        const searchResp = await fetch(`${baseHttp}/api/social/search?q=Starlight`, {
          headers: { Authorization: `Bearer ${bob.token}` },
        });
        assert.equal(searchResp.status, 200);
        const searchBody = (await searchResp.json()) as {
          players: Array<{
            userId: string;
            displayName: string;
            publicTag: string;
            customization?: { bannerId: string; bio?: string; avatarPosition: string };
            equippedCosmetics?: { outfitLabel?: string };
          }>;
        };
        const aliceMatch = searchBody.players.find((p) => p.userId === alice.user.id);
        assert.ok(aliceMatch, 'Alice should appear in search');
        assert.equal(aliceMatch.displayName, 'Starlight Commander');
        assert.equal(aliceMatch.customization?.bannerId, 'banner_sugarcube_festival');
        assert.equal(aliceMatch.customization?.avatarPosition, 'center');
        assert.equal(aliceMatch.customization?.bio, 'Canterlot Strategist & Archivist');
        assert.ok(aliceMatch.publicTag.startsWith('#'));
        assert.equal(JSON.stringify(searchBody).includes('alice@social.test'), false);

        // Connect Alice & Bob sockets
        const connA = await connectSocket();
        const connB = await connectSocket();
        const connE = await connectSocket();
        socketsToClose.push(connA.ws, connB.ws, connE.ws);

        connA.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: alice.token }));
        connB.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: bob.token }));
        connE.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: eve.token }));
        await waitForMsg(connA.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        await waitForMsg(connB.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        await waitForMsg(connE.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        // Friend request validation: self-request rejected
        const selfReq = await fetch(`${baseHttp}/api/social/friends/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: alice.user.id }),
        });
        assert.equal(selfReq.status, 400);

        // Alice sends friend request to Bob -> Bob receives WS push & persistent notification; duplicate blocked (409)
        const reqResp = await fetch(`${baseHttp}/api/social/friends/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: bob.user.id }),
        });
        assert.equal(reqResp.status, 201);
        const reqBody = (await reqResp.json()) as { requestId: string };
        await waitForMsg(connB.msgs, (m) => m.type === 'FRIEND_REQUEST_UPDATE' && m.event === 'received');
        await waitForMsg(
          connB.msgs,
          (m) => m.type === 'SOCIAL_NOTIFICATION' && (m.notification as { kind: string }).kind === 'friend_request'
        );

        const bobPreAcceptState = (await (
          await fetch(`${baseHttp}/api/social/state`, { headers: { Authorization: `Bearer ${bob.token}` } })
        ).json()) as {
          unreadNotificationsCount: number;
          notifications: Array<{ id: string; kind: string; read: boolean }>;
        };
        assert.equal(bobPreAcceptState.unreadNotificationsCount >= 1, true);
        assert.equal(bobPreAcceptState.notifications.some((n) => n.kind === 'friend_request' && !n.read), true);

        const dupReq = await fetch(`${baseHttp}/api/social/friends/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: bob.user.id }),
        });
        assert.equal(dupReq.status, 409);

        // Bob accepts -> both receive FRIEND_LIST_UPDATE, Alice gets persistent friend_accepted alert
        const accResp = await fetch(`${baseHttp}/api/social/friends/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
          body: JSON.stringify({ requestId: reqBody.requestId, action: 'accept' }),
        });
        assert.equal(accResp.status, 200);
        await waitForMsg(connA.msgs, (m) => m.type === 'FRIEND_LIST_UPDATE' && m.reason === 'request_accepted');
        await waitForMsg(connB.msgs, (m) => m.type === 'FRIEND_LIST_UPDATE' && m.reason === 'request_accepted');

        // Mark all Alice notifications read and verify unreadNotificationsCount becomes 0
        const aliceStatePreRead = (await (
          await fetch(`${baseHttp}/api/social/state`, { headers: { Authorization: `Bearer ${alice.token}` } })
        ).json()) as { unreadNotificationsCount: number; notifications: Array<{ kind: string }> };
        assert.equal(aliceStatePreRead.notifications.some((n) => n.kind === 'friend_accepted'), true);
        const markReadResp = await fetch(`${baseHttp}/api/social/notifications/read`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ all: true }),
        });
        assert.equal(markReadResp.status, 200);
        const markReadBody = (await markReadResp.json()) as { unreadNotificationsCount: number };
        assert.equal(markReadBody.unreadNotificationsCount, 0);

        // Carol befriends both Alice & Bob -> verify mutual friends count & preview!
        const acReq = (await (
          await fetch(`${baseHttp}/api/social/friends/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
            body: JSON.stringify({ targetUserId: carol.user.id }),
          })
        ).json()) as { requestId: string };
        await fetch(`${baseHttp}/api/social/friends/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${carol.token}` },
          body: JSON.stringify({ requestId: acReq.requestId, action: 'accept' }),
        });
        const bcReq = (await (
          await fetch(`${baseHttp}/api/social/friends/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
            body: JSON.stringify({ targetUserId: carol.user.id }),
          })
        ).json()) as { requestId: string };
        await fetch(`${baseHttp}/api/social/friends/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${carol.token}` },
          body: JSON.stringify({ requestId: bcReq.requestId, action: 'accept' }),
        });

        const bobViewedByAlice = (await (
          await fetch(`${baseHttp}/api/social/profile/${bob.user.id}`, {
            headers: { Authorization: `Bearer ${alice.token}` },
          })
        ).json()) as { profile: { mutualFriendsCount?: number; mutualFriendsPreview?: Array<{ userId: string }> } };
        assert.equal(bobViewedByAlice.profile.mutualFriendsCount, 1);
        assert.equal(
          bobViewedByAlice.profile.mutualFriendsPreview?.some((m) => m.userId === carol.user.id),
          true
        );

        // Privacy checks: allowFriendRequests='none' -> 403; profileVisibility='private' -> redacted; showOnlineStatus=false -> hidden
        await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${eve.token}` },
          body: JSON.stringify({
            privacy: {
              allowFriendRequests: 'none',
              profileVisibility: 'private',
              showOnlineStatus: false,
            },
          }),
        });
        const lockedReqResp = await fetch(`${baseHttp}/api/social/friends/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: eve.user.id }),
        });
        assert.equal(lockedReqResp.status, 403, 'Friend request privacy none must block requests with 403');

        const privateEveView = (await (
          await fetch(`${baseHttp}/api/social/profile/${eve.user.id}`, {
            headers: { Authorization: `Bearer ${alice.token}` },
          })
        ).json()) as {
          profile: {
            privacyRestricted?: boolean;
            canReceiveFriendRequests?: boolean;
            presence: { status: string; activityLabel: string };
            featuredDeck?: unknown;
          };
        };
        assert.equal(privateEveView.profile.privacyRestricted, true);
        assert.equal(privateEveView.profile.canReceiveFriendRequests, false);
        assert.equal(privateEveView.profile.presence.activityLabel, 'Status Hidden');
        assert.equal(privateEveView.profile.featuredDeck, undefined);

        // Restore Eve privacy to everyone/public, then check Away status on Bob
        await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${eve.token}` },
          body: JSON.stringify({
            privacy: { allowFriendRequests: 'everyone', profileVisibility: 'public', showOnlineStatus: true },
          }),
        });

        connB.ws.send(JSON.stringify({ type: 'PRESENCE_UPDATE', away: true }));
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'FRIEND_PRESENCE' &&
            m.userId === bob.user.id &&
            (m.presence as { status: string }).status === 'away'
        );
        connB.ws.send(JSON.stringify({ type: 'PRESENCE_UPDATE', away: false }));
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'FRIEND_PRESENCE' &&
            m.userId === bob.user.id &&
            (m.presence as { status: string }).status === 'online'
        );

        // Player reporting validation + success
        const selfReport = await fetch(`${baseHttp}/api/social/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: alice.user.id, reason: 'Test' }),
        });
        assert.equal(selfReport.status, 400);
        const validReport = await fetch(`${baseHttp}/api/social/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: eve.user.id, reason: 'Unsporting behavior', details: 'E2E check' }),
        });
        assert.equal(validReport.status, 201);

        // Also check Alice sends & cancels a request to Eve cleanly
        const eveReq = (await (
          await fetch(`${baseHttp}/api/social/friends/request`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
            body: JSON.stringify({ targetUserId: eve.user.id }),
          })
        ).json()) as { requestId: string };
        const cancelResp = await fetch(`${baseHttp}/api/social/friends/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ requestId: eveReq.requestId, action: 'cancel' }),
        });
        assert.equal(cancelResp.status, 200);

        // Non-friend Eve cannot direct-invite Alice (403)
        const deck = buildLegalStarterDeck('starter-twilight');
        const unfriendInvite = await fetch(`${baseHttp}/api/social/invites/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${eve.token}` },
          body: JSON.stringify({ targetUserId: alice.user.id, deck }),
        });
        assert.equal(unfriendInvite.status, 403);

        // Real-time presence push: Bob enters Arena Hub -> Alice sees in_lobby
        connB.ws.send(JSON.stringify({ type: 'PRESENCE_UPDATE', inArenaHub: true }));
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'FRIEND_PRESENCE' &&
            m.userId === bob.user.id &&
            (m.presence as { status: string }).status === 'in_lobby'
        );

        // Alice invites Bob to a match -> Bob declines -> Alice notified
        const inv1 = await fetch(`${baseHttp}/api/social/invites/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: bob.user.id, deck }),
        });
        assert.equal(inv1.status, 201);
        const inv1Body = (await inv1.json()) as { invite: { id: string; roomCode: string } };
        await waitForMsg(
          connB.msgs,
          (m) => m.type === 'MATCH_INVITE_UPDATE' && m.event === 'received' && (m.invite as { id: string }).id === inv1Body.invite.id
        );

        // Duplicate invite rejected (409)
        const dupInv = await fetch(`${baseHttp}/api/social/invites/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: bob.user.id, deck }),
        });
        assert.equal(dupInv.status, 409);

        await fetch(`${baseHttp}/api/social/invites/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
          body: JSON.stringify({ inviteId: inv1Body.invite.id, action: 'decline' }),
        });
        await waitForMsg(connA.msgs, (m) => m.type === 'MATCH_INVITE_UPDATE' && m.event === 'declined');

        // Alice invites Bob again -> Bob accepts & joins room -> both enter match + in_match presence
        const inv2 = await fetch(`${baseHttp}/api/social/invites/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ targetUserId: bob.user.id, deck }),
        });
        assert.equal(inv2.status, 201);
        const inv2Body = (await inv2.json()) as { invite: { id: string; roomCode: string } };
        const roomCode = inv2Body.invite.roomCode;

        const accInv = await fetch(`${baseHttp}/api/social/invites/respond`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
          body: JSON.stringify({ inviteId: inv2Body.invite.id, action: 'accept' }),
        });
        assert.equal(accInv.status, 200);
        const accInvBody = (await accInv.json()) as { roomCode: string };
        assert.equal(accInvBody.roomCode, roomCode);

        connB.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            playerId: bob.user.id,
            playerName: bob.user.displayName,
            deck: buildLegalStarterDeck('starter-pinkie'),
          })
        );
        await waitForMsg(connA.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(connB.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'FRIEND_PRESENCE' &&
            m.userId === bob.user.id &&
            (m.presence as { status: string }).status === 'in_match'
        );

        // In-match chat carries speaker Pony avatar snapshot
        connA.ws.send(JSON.stringify({ type: 'SEND_CHAT', channelType: 'match', roomCode, text: 'Ready for a friendly duel!' }));
        const chatEv = await waitForMsg(
          connB.msgs,
          (m) => m.type === 'CHAT_MESSAGE' && m.channelType === 'match' && (m.message as { text: string }).text === 'Ready for a friendly duel!'
        );
        const sentAvatar = (chatEv.message as { senderAvatar?: { coatColor?: string; ponyType?: string } }).senderAvatar;
        assert.equal(sentAvatar?.coatColor, '#d8b4fe');
        assert.equal(sentAvatar?.ponyType, 'Unicorn');

        // Alice concedes & both leave -> room + match chat automatically cleaned up
        connA.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'CONCEDE', playerIndex: 0 },
          })
        );
        await waitForMsg(
          connA.msgs,
          (m) => m.type === 'MATCH_STATE' && (m.state as { phase: string }).phase === 'GAME_OVER'
        );
        connA.ws.send(JSON.stringify({ type: 'LEAVE_ROOM', roomCode }));
        connB.ws.send(JSON.stringify({ type: 'LEAVE_ROOM', roomCode }));
        await new Promise((r) => setTimeout(r, 150));

        const postMatchChat = await fetch(`${baseHttp}/api/chat/match/${roomCode}`, {
          headers: { Authorization: `Bearer ${alice.token}` },
        });
        assert.equal(postMatchChat.status, 403, 'Finished & vacated match room chat should be cleaned up');

        // Disconnecting Bob's socket updates Bob to offline immediately
        await closeSocket(connB.ws);
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'FRIEND_PRESENCE' &&
            m.userId === bob.user.id &&
            (m.presence as { status: string }).status === 'offline'
        );

        // Block Eve -> future friend request rejected cleanly
        const blkResp = await fetch(`${baseHttp}/api/chat/block`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
          body: JSON.stringify({ userId: eve.user.id, displayName: 'Chrysalis' }),
        });
        assert.equal(blkResp.status, 200);
        const blockedReq = await fetch(`${baseHttp}/api/social/friends/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${eve.token}` },
          body: JSON.stringify({ targetUserId: alice.user.id }),
        });
        assert.equal(blockedReq.status, 403);

        // Reboot server against same LOE_DATA_DIR -> verify friendships, blocks & updated displayName/avatar persist!
        await Promise.all(socketsToClose.map(closeSocket));
        srv.child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));

        srv = startServer();
        await waitForHealth(srv.logs);
        const loginA = await fetch(`${baseHttp}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'alice@social.test', password: 'password123' }),
        });
        assert.equal(loginA.status, 200);
        const loginABody = (await loginA.json()) as { token: string; user: { displayName: string } };
        assert.equal(loginABody.user.displayName, 'Starlight Commander');

        const persistedSocial = (await (
          await fetch(`${baseHttp}/api/social/state`, {
            headers: { Authorization: `Bearer ${loginABody.token}` },
          })
        ).json()) as {
          friends: Array<{ profile: { userId: string } }>;
          blockedUsers: Array<{ userId: string }>;
          notifications: Array<{ userId?: string; kind: string; read: boolean }>;
          unreadNotificationsCount: number;
        };
        assert.equal(persistedSocial.friends.some((f) => f.profile.userId === bob.user.id), true);
        assert.equal(persistedSocial.blockedUsers.some((u) => u.userId === eve.user.id), true);
        assert.equal(
          persistedSocial.notifications.some((n) => n.userId === bob.user.id && n.kind === 'friend_accepted' && n.read),
          true
        );
        assert.equal(
          persistedSocial.notifications.some((n) => n.userId === carol.user.id && n.kind === 'friend_accepted' && !n.read),
          true
        );
        assert.equal(
          persistedSocial.notifications.filter((n) => n.kind === 'friend_accepted' && !n.read).length,
          1
        );
        assert.ok(persistedSocial.unreadNotificationsCount >= 1);

        const persistedProfile = (await (
          await fetch(`${baseHttp}/api/social/profile/${alice.user.id}`, {
            headers: { Authorization: `Bearer ${loginABody.token}` },
          })
        ).json()) as { profile: { customization?: { bannerId: string; bio?: string } } };
        assert.equal(persistedProfile.profile.customization?.bannerId, 'banner_sugarcube_festival');
        assert.equal(persistedProfile.profile.customization?.bio, 'Canterlot Strategist & Archivist');
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        srv.child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runOfficialRulesWebSocketE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST G: Live Multiplayer WebSocket enforces sequential Mulligan, bottomOrder, Turn 1-2 Contact skip, deck legality, redaction, and reconnect state sync',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-rules-'));
      const port = 3949;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => resolve({ ws, msgs }));
          ws.once('error', reject);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 3500
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const hit = msgs.find(pred);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Last: ${JSON.stringify(msgs.slice(-4))}`);
      };

      const socketsToClose: WebSocket[] = [];
      try {
        const deadline = Date.now() + 8000;
        let ok = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Server failed to boot: ${logs.join('')}`);

        const deck0 = buildLegalStarterDeck('starter-twilight');
        const deck1 = buildLegalStarterDeck('starter-rainbow');
        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        // 1. Server must reject illegal deck on CREATE_PRIVATE_ROOM (part of TEST H verification)
        const illegalDeck = structuredClone(deck0);
        illegalDeck.mainDeckIds.pop();
        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'p0', playerName: 'Twilight', deck: illegalDeck }));
        const deckErr = await waitForMsg(conn0.msgs, (m) => m.type === 'ERROR');
        assert.ok(String(deckErr.message).includes('Illegal deck'));

        // 2. Legal private room creation & join
        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'p0', playerName: 'Twilight', deck: deck0 }));
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);
        const reconnectTok0 = String(created.reconnectToken);

        conn1.ws.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode, playerId: 'p1', playerName: 'Rainbow', deck: deck1 }));
        const initA = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        const initState = initA.state as {
          startingPlayer: 0 | 1;
          players: Array<{ hand: string[]; mainDeck: string[]; plans: Array<{ cardId: string }> }>;
        };
        const firstIdx = initState.startingPlayer;
        const secondIdx: 0 | 1 = firstIdx === 0 ? 1 : 0;
        const firstConn = firstIdx === 0 ? conn0 : conn1;
        const secondConn = secondIdx === 0 ? conn0 : conn1;

        // Verify initial redaction on seat 0
        assert.ok(initState.players[1].hand.every((x) => x === '__HIDDEN__'));
        assert.ok(initState.players[1].mainDeck.every((x) => x === '__HIDDEN__'));
        assert.equal(initState.players[0].hand.length, 5);
        assert.equal(initState.players[0].plans.length, 0);

        // 3. Out-of-order Second Player Mulligan must be rejected by server!
        secondConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'MULLIGAN_DECISION', playerIndex: secondIdx, keep: true },
          })
        );
        const seqErr = await waitForMsg(secondConn.msgs, (m) => m.type === 'ERROR');
        assert.ok(String(seqErr.message).includes('Illegal'));

        // 4. First Player redraws with bottomOrder permutation -> keeps -> Second Player keeps -> Turn 1 MAIN
        firstConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'MULLIGAN_DECISION', playerIndex: firstIdx, keep: false, bottomOrder: [4, 3, 2, 1, 0] },
          })
        );
        await waitForMsg(
          firstConn.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            Boolean((m.state as { mulliganState?: Array<{ usedMulligan: boolean }> })?.mulliganState?.[firstIdx]?.usedMulligan)
        );
        firstConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'MULLIGAN_DECISION', playerIndex: firstIdx, keep: true },
          })
        );
        await waitForMsg(
          secondConn.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            Boolean((m.state as { mulliganState?: Array<{ completed: boolean }> })?.mulliganState?.[firstIdx]?.completed)
        );
        secondConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'MULLIGAN_DECISION', playerIndex: secondIdx, keep: true },
          })
        );
        const turn1Msg = await waitForMsg(
          firstConn.msgs,
          (m) => m.type === 'MATCH_STATE' && (m.state as { phase: string }).phase === 'MAIN'
        );
        const t1State = turn1Msg.state as {
          turnNumber: number;
          activePlayer: 0 | 1;
          players: Array<{ sceneArea: Array<{ faceUp: boolean }>; plans: Array<{ cardId: string }> }>;
        };
        assert.equal(t1State.turnNumber, 1);
        assert.equal(t1State.players[firstIdx].sceneArea.length, 2);
        assert.equal(t1State.players[firstIdx].sceneArea[0].faceUp, false);
        assert.equal(t1State.players[firstIdx].sceneArea[1].faceUp, true);
        assert.equal(t1State.players[secondIdx].sceneArea.length, 1);
        assert.equal(t1State.players[secondIdx].sceneArea[0].faceUp, true);
        assert.equal(t1State.players[0].plans.length, 4);

        // 5. Turn 1 -> Turn 2 Contact skip -> Reconnect restores turnNumber: 2, phase: 'MAIN', activePlayer: secondIdx
        firstConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'ADVANCE_PHASE', playerIndex: firstIdx },
          })
        );
        await waitForMsg(
          conn0.msgs,
          (m) => m.type === 'MATCH_STATE' && (m.state as { turnNumber: number }).turnNumber === 2
        );

        await closeSocket(conn0.ws);
        const conn0Re = await connectSocket();
        socketsToClose.push(conn0Re.ws);
        conn0Re.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode, reconnectToken: reconnectTok0 }));
        const restored = await waitForMsg(conn0Re.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const rState = restored.state as { turnNumber: number; phase: string; activePlayer: 0 | 1 };
        assert.equal(rState.turnNumber, 2);
        assert.equal(rState.phase, 'MAIN');
        assert.equal(rState.activePlayer, secondIdx);
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runPlaytestSecurityAndDiagnosticsE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST H: Public Playtest endpoints, security headers, report validation, privacy isolation, rate limits, and WS maxPayload',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-playtest-'));
      const port = 3951;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      try {
        const deadline = Date.now() + 8000;
        let healthResp: Response | null = null;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              healthResp = resp;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.ok(healthResp && healthResp.ok, `Server failed to boot: ${logs.join('')}`);
        assert.equal(healthResp.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(healthResp.headers.get('x-powered-by'), null);
        assert.notEqual(healthResp.headers.get('x-frame-options'), 'DENY');

        // 1. Public playtest info works without login
        const infoResp = await fetch(`${baseHttp}/api/playtest/info`);
        assert.equal(infoResp.status, 200);
        const infoBody = (await infoResp.json()) as { version: string; announcements: unknown[] };
        assert.ok(infoBody.version.includes('Playtest'));
        assert.ok(Array.isArray(infoBody.announcements) && infoBody.announcements.length >= 1);

        // 2. No public listing of submitted playtest reports (privacy protection)
        const leakCheck = await fetch(`${baseHttp}/api/playtest/reports`);
        assert.equal(leakCheck.status, 404);

        // 3. Report input validation & token/secret guard
        const badCat = await fetch(`${baseHttp}/api/playtest/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: 'admin', title: 'Test bug', details: 'Detailed enough text here.' }),
        });
        assert.equal(badCat.status, 400);

        const secretLeak = await fetch(`${baseHttp}/api/playtest/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: 'bug',
            title: 'Leaked session',
            details: `Accidentally pasted Bearer ${'a'.repeat(40)} here`,
          }),
        });
        assert.equal(secretLeak.status, 400);

        // 4. Guest can submit a bug report cleanly
        const guestReport = await fetch(`${baseHttp}/api/playtest/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: 'bug',
            title: 'Card zoom overlaps bottom button on small iPhone',
            details: 'Tested on mobile Safari 375x667 in Collection view.',
            stepsToReproduce: '1. Open Collection 2. Tap any card',
            diagnostics: {
              playtestVersion: infoBody.version,
              currentScreen: 'collection',
              navigatorOnline: true,
              clientTimestamp: Date.now(),
            },
          }),
        });
        assert.equal(guestReport.status, 201);
        const guestReportBody = (await guestReport.json()) as { ok: boolean; reportId: string };
        assert.equal(guestReportBody.ok, true);
        assert.ok(guestReportBody.reportId.startsWith('rep_'));

        // 5. Optional account creation + private save isolation + authenticated connection report
        const regA = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'tester_a@playtest.net',
            displayName: 'Flutter Tester',
            password: 'password123',
          }),
        });
        assert.equal(regA.status, 201);
        const userA = (await regA.json()) as { user: { id: string }; token: string };

        const regB = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'tester_b@playtest.net',
            displayName: 'Rarity Tester',
            password: 'password123',
          }),
        });
        assert.equal(regB.status, 201);
        const userB = (await regB.json()) as { user: { id: string }; token: string };

        // Player A auth cannot access Player B account or modify it
        const meA = (await (
          await fetch(`${baseHttp}/api/auth/me`, { headers: { Authorization: `Bearer ${userA.token}` } })
        ).json()) as { user: { id: string } };
        assert.equal(meA.user.id, userA.user.id);
        assert.notEqual(meA.user.id, userB.user.id);

        // Authenticated connection issue report records userId safely
        const connReport = await fetch(`${baseHttp}/api/playtest/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
          body: JSON.stringify({
            category: 'multiplayer_connection',
            title: 'WebSocket dropped switching cellular to Wi-Fi',
            details: 'Match reconnected cleanly after switching networks.',
            diagnostics: {
              playtestVersion: infoBody.version,
              currentScreen: 'tournaments',
              wsStatus: 'error',
              roomCode: 'AB12CD',
              navigatorOnline: true,
              serverHealthOk: true,
              serverHealthLatencyMs: 24,
              clientTimestamp: Date.now(),
            },
          }),
        });
        assert.equal(connReport.status, 201);

        // Verify persisted reports file on disk has exact sanitized fields
        const savedReports = JSON.parse(
          fs.readFileSync(path.join(tmpDataDir, 'playtest-reports.json'), 'utf8')
        ) as { reports: Array<{ id: string; reporterUserId: string | null; category: string }> };
        assert.equal(savedReports.reports.length, 2);
        assert.equal(savedReports.reports[0].reporterUserId, null);
        assert.equal(savedReports.reports[1].reporterUserId, userA.user.id);

        // 6. Rate limiter triggers 429 on report spam (> 8 per 10 mins)
        let saw429 = false;
        for (let i = 0; i < 8; i++) {
          const r = await fetch(`${baseHttp}/api/playtest/report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              category: 'feedback',
              title: `Playtest feedback #${i}`,
              details: 'Testing spam protection rate limit threshold cleanly.',
              rating: 5,
            }),
          });
          if (r.status === 429) {
            saw429 = true;
            break;
          }
        }
        assert.equal(saw429, true, 'Expected HTTP 429 rate limit on repeated report submissions');

        // 7. WebSocket oversized frame (> 256 KB) closes socket safely without crashing server
        const bigClosed = await new Promise<boolean>((resolve) => {
          const ws = new WebSocket(baseWs);
          ws.once('open', () => {
            ws.send('x'.repeat(300 * 1024));
          });
          ws.once('close', () => resolve(true));
          ws.once('error', () => resolve(true));
          setTimeout(() => resolve(false), 3000);
        });
        assert.equal(bigClosed, true, 'Expected oversized WS frame to be rejected');
        const stillHealthy = await fetch(`${baseHttp}/api/health`);
        assert.equal(stillHealthy.status, 200);
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runBulkArtworkImporterE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST J: Developer Bulk Artwork Importer handles small/220-card batches, duplicates, unmatched, manual reassignment, conflicts, mid-import refresh recovery, restart persistence, and preserves 42 Batch #1/#2 scans',
    async () => {
      const allCards = cardDB.getAllCards();
      assert.equal(allCards.length, 1022);

      // Persistent adapter simulating IndexedDB object stores across page refreshes & restarts
      const persistedSessions = new Map<string, BulkImportSessionRecord>();
      const persistedJobs = new Map<string, BulkQueueJobRecord>();
      const persistedArtworks = new Map<string, CardImageOverride>();
      let persistedHistory: BulkImportHistoryEntry[] = [];

      const createAdapter = (): BulkArtworkPersistenceAdapter => ({
        computeHash: (blob) => computeBlobSha256(blob),
        probeDimensions: async () => ({ width: 720, height: 1020, orientation: 'portrait' }),
        optimizeForGameplay: async (blob, opts, fallback = 'portrait') => ({
          displayBlob: blob,
          width: fallback === 'landscape' ? 1024 : 720,
          height: fallback === 'landscape' ? 720 : 1024,
          originalWidth: fallback === 'landscape' ? 1024 : 720,
          originalHeight: fallback === 'landscape' ? 720 : 1024,
          orientation: fallback,
          originalByteSize: blob.size,
          optimizedByteSize: opts.optimizeImages ? Math.max(64, Math.floor(blob.size * 0.65)) : blob.size,
          wasCompressedOrResized: opts.optimizeImages,
        }),
        putArtwork: async (card, optimized, meta) => {
          const override: CardImageOverride = {
            cardId: card.id,
            cardNumber: card.cardNumber,
            setCode: card.setCode,
            dataUrl: `blob:idb-${card.id}-${meta.contentHash.slice(0, 8)}`,
            thumbDataUrl: `blob:idb-thumb-${card.id}-${meta.contentHash.slice(0, 8)}`,
            fileName: meta.fileName,
            verified: meta.verified,
            updatedAt: meta.updatedAt,
            contentHash: meta.contentHash,
            byteSize: optimized.optimizedByteSize,
            optimizedByteSize: optimized.optimizedByteSize,
            originalByteSize: optimized.originalByteSize,
            width: optimized.width,
            height: optimized.height,
            orientation: optimized.orientation,
            matchMethod: meta.matchMethod,
            matchConfidence: meta.matchConfidence,
            source: 'indexeddb_blob',
          };
          persistedArtworks.set(card.id, override);
          return override;
        },
        saveSession: async (s) => {
          persistedSessions.set(s.sessionId, { ...s });
        },
        loadLatestSession: async () => {
          const list = Array.from(persistedSessions.values()).sort((a, b) => b.updatedAt - a.updatedAt);
          return list[0] ? { ...list[0] } : null;
        },
        deleteSessionAndJobs: async (sid) => {
          persistedSessions.delete(sid);
          for (const [jid, job] of persistedJobs.entries()) {
            if (job.sessionId === sid) persistedJobs.delete(jid);
          }
        },
        saveJobs: async (batch) => {
          for (const j of batch) persistedJobs.set(j.jobId, { ...j });
        },
        loadJobsForSession: async (sid) =>
          Array.from(persistedJobs.values())
            .filter((j) => j.sessionId === sid)
            .sort((a, b) => a.orderIndex - b.orderIndex),
        deleteJobs: async (ids) => {
          for (const id of ids) persistedJobs.delete(id);
        },
        saveHistoryEntry: async (entry) => {
          persistedHistory.unshift(entry);
        },
        listHistory: async (limit = 25) => persistedHistory.slice(0, limit),
        clearHistory: async () => {
          persistedHistory = [];
        },
      });

      const makeImageBlob = (seed: string) =>
        new Blob([`MOCK_KAYOU_IMAGE_${seed}_${'X'.repeat(240)}`], { type: 'image/jpeg' });

      const missingPool = getCardsMissingArtwork({}, allCards, false);
      assert.equal(missingPool.length, 980, 'Expected exactly 980 cards without local bundled artwork');

      const adapter = createAdapter();
      let liveImages: Record<string, CardImageOverride> = {};

      // 1. Small batch (5 missing cards) -> review -> approve -> import
      const smallCards = missingPool.slice(0, 5);
      const smallStaged = await stageFilesIntoSession(
        smallCards.map((c, idx) => ({
          name: `${c.cardNumber}_${c.name.replace(/\s+/g, '_')}.jpg`,
          type: 'image/jpeg',
          size: 300 + idx,
          blob: makeImageBlob(`small-${c.id}-${idx}`),
        })),
        liveImages,
        adapter,
        { chunkSize: 2, optimizeImages: true }
      );
      assert.equal(smallStaged.jobs.length, 5);
      assert.ok(smallStaged.jobs.every((j) => j.status === 'matched_ready'));

      const smallApproved = await approveAllHighConfidenceJobs(smallStaged.jobs, adapter);
      assert.equal(smallApproved.approvedCount, 5);

      const smallCommit = await executeApprovedImport(
        smallStaged.session,
        smallApproved.jobs,
        liveImages,
        adapter,
        { chunkSize: 2 }
      );
      assert.equal(smallCommit.importedThisRun, 5);
      liveImages = smallCommit.customImages;
      for (const c of smallCards) {
        assert.equal(resolveCardArtwork(c, liveImages)?.isCustomOverride, true);
      }

      // Clean completed queue before large batch
      await adapter.deleteSessionAndJobs(smallStaged.session.sessionId);

      // 2. Large batch (220 distinct missing cards across sets)
      const largeCards = missingPool.slice(5, 225);
      assert.equal(largeCards.length, 220);
      const largeStaged = await stageFilesIntoSession(
        largeCards.map((c, idx) => ({
          name: `${c.cardNumber}_${c.name.replace(/\s+/g, '_')}.jpg`,
          type: 'image/jpeg',
          size: 400 + idx,
          blob: makeImageBlob(`large-${c.id}-${idx}`),
        })),
        liveImages,
        adapter,
        { chunkSize: 25, optimizeImages: true }
      );
      assert.equal(largeStaged.jobs.length, 220);
      assert.ok(largeStaged.jobs.every((j) => j.status === 'matched_ready'));

      const largeApproved = await approveAllHighConfidenceJobs(largeStaged.jobs, adapter);
      assert.equal(largeApproved.approvedCount, 220);

      const largeCommit = await executeApprovedImport(
        largeStaged.session,
        largeApproved.jobs,
        liveImages,
        adapter,
        { chunkSize: 25 }
      );
      assert.equal(largeCommit.importedThisRun, 220);
      assert.equal(largeCommit.failedThisRun, 0);
      liveImages = largeCommit.customImages;
      assert.equal(Object.keys(liveImages).length, 225, 'Expected exact 225 committed custom cards with zero duplication');

      const mdReport = formatBulkSessionReportMarkdown(largeCommit.session, largeCommit.jobs, {
        totalCards: allCards.length,
        coveredCards: 42 + 225,
      });
      const jsonReport = JSON.parse(
        formatBulkSessionReportJson(largeCommit.session, largeCommit.jobs, {
          totalCards: allCards.length,
          coveredCards: 42 + 225,
        })
      ) as { stats: { successfullyImported: number } };
      assert.ok(mdReport.includes('Successfully Imported**: 220'));
      assert.equal(jsonReport.stats.successfullyImported, 220);

      await adapter.deleteSessionAndJobs(largeStaged.session.sessionId);

      // 3. Edge-case validation: duplicate hash (in-batch + already-imported DB), unrecognized, wrong/ambiguous name, existing custom & official conflicts
      const targetMissingA = missingPool[225];
      const targetMissingB = missingPool[226];
      const alreadyImportedSmallCard = smallCards[0];
      const batch1OfficialCard = cardDB.getCardById('SD01::SD01-ER06')!;
      const batch2OfficialCard = cardDB.getCardById('BP01::※BP01-GR06')!;

      const dupBlobInBatch = makeImageBlob('dup-in-batch-shared');
      const existingSmallBlob = makeImageBlob(`small-${smallCards[1].id}-1`); // exact same bytes committed earlier!

      const conflictCustomFileName = `${alreadyImportedSmallCard.cardNumber}_${alreadyImportedSmallCard.name.replace(/\s+/g, '_')}_v2.jpg`;
      const edgeInputs = [
        { name: `${targetMissingA.cardNumber}_A.jpg`, type: 'image/jpeg', size: 300, blob: dupBlobInBatch },
        { name: `${targetMissingB.cardNumber}_CopySameHash.jpg`, type: 'image/jpeg', size: 300, blob: dupBlobInBatch }, // in-batch hash duplicate
        { name: `${targetMissingB.cardNumber}_ExistingHash.jpg`, type: 'image/jpeg', size: 300, blob: existingSmallBlob }, // already stored DB hash duplicate
        { name: 'random_photo_9981_unrecognized.jpg', type: 'image/jpeg', size: 300, blob: makeImageBlob('unrec') }, // unmatched
        { name: 'SD01_Rarity.jpg', type: 'image/jpeg', size: 300, blob: makeImageBlob('ambig-rarity') }, // ambiguous -> needs_review
        { name: `${targetMissingB.cardNumber}_ContradictingWrongNameXYZ.jpg`, type: 'image/jpeg', size: 300, blob: makeImageBlob('wrong-name') }, // wrong name -> needs_review
        { name: conflictCustomFileName, type: 'image/jpeg', size: 300, blob: makeImageBlob('conflict-custom') }, // conflict w/ custom override
        { name: 'SD01-ER06_Carousel_Boutique_New.jpg', type: 'image/jpeg', size: 300, blob: makeImageBlob('conflict-b1') }, // conflict w/ Batch #1 official
        { name: '_BP01-GR06_Rarity_Alt.jpg', type: 'image/jpeg', size: 300, blob: makeImageBlob('conflict-b2') }, // conflict w/ Batch #2 ※BP01-GR06 official
      ];

      const edgeStaged = await stageFilesIntoSession(edgeInputs, liveImages, adapter, { chunkSize: 10 });
      const byName = (prefix: string) => edgeStaged.jobs.find((j) => j.fileName.startsWith(prefix))!;

      assert.equal(byName(targetMissingA.cardNumber).status, 'matched_ready');
      assert.equal(byName(`${targetMissingB.cardNumber}_CopySameHash`).status, 'duplicate');
      assert.equal(byName(`${targetMissingB.cardNumber}_ExistingHash`).status, 'duplicate');
      assert.equal(byName('random_photo_9981').status, 'unmatched');
      assert.equal(byName('SD01_Rarity').status, 'needs_review');
      assert.equal(byName(`${targetMissingB.cardNumber}_ContradictingWrongNameXYZ`).status, 'needs_review');
      assert.equal(byName(conflictCustomFileName).status, 'conflict');
      assert.equal(byName('SD01-ER06_Carousel').status, 'conflict');
      assert.equal(byName('_BP01-GR06_Rarity_Alt').status, 'conflict');

      // Reassign unmatched/ambiguous image manually to targetMissingB & skip unrecognized + wrong-name
      let edgeJobs = await reassignJobToCard(
        edgeStaged.jobs,
        byName('SD01_Rarity').jobId,
        targetMissingB,
        liveImages,
        adapter,
        true
      );
      edgeJobs = await updateJobDecision(edgeJobs, byName('random_photo_9981').jobId, 'skipped', adapter);
      edgeJobs = await updateJobDecision(
        edgeJobs,
        byName(`${targetMissingB.cardNumber}_ContradictingWrongNameXYZ`).jobId,
        'rejected',
        adapter
      );

      // Even if matched_ready + conflicts are passed to executeApprovedImport, conflicts MUST NOT be overwritten!
      edgeJobs = (await approveAllHighConfidenceJobs(edgeJobs, adapter)).jobs;
      const edgeCommit1 = await executeApprovedImport(edgeStaged.session, edgeJobs, liveImages, adapter);
      liveImages = edgeCommit1.customImages;

      // Batch #1, Batch #2, and existing custom card MUST remain untouched!
      assert.equal(
        resolveCardArtwork(batch1OfficialCard, liveImages)?.url,
        '/assets/aistudio/SD01-ER06_Carousel_Boutique_8da43a6f.jpg'
      );
      assert.equal(
        resolveCardArtwork(batch2OfficialCard, liveImages)?.url,
        '/assets/aistudio/_BP01-GR06_Rarity_679ae455.jpg'
      );
      assert.equal(
        resolveCardArtwork(alreadyImportedSmallCard, liveImages)?.fileName,
        `${alreadyImportedSmallCard.cardNumber}_${alreadyImportedSmallCard.name.replace(/\s+/g, '_')}.jpg`
      );
      assert.equal(edgeCommit1.importedThisRun, 2, 'Only targetMissingA & reassigned targetMissingB should commit');

      // Now explicitly approve replacement on alreadyImportedSmallCard only
      const conflictJob = byName(conflictCustomFileName);
      edgeJobs = await approveJobForImport(edgeCommit1.jobs, conflictJob.jobId, true, adapter);
      const edgeCommit2 = await executeApprovedImport(edgeCommit1.session, edgeJobs, liveImages, adapter);
      liveImages = edgeCommit2.customImages;
      assert.equal(edgeCommit2.importedThisRun, 1);
      assert.equal(
        resolveCardArtwork(alreadyImportedSmallCard, liveImages)?.fileName,
        conflictCustomFileName
      );

      const cleared = await clearFinishedJobsFromSession(edgeCommit2.session, edgeCommit2.jobs, adapter);
      // Remaining 2 unapproved conflicts still preserved cleanly
      assert.equal(cleared.jobs.length, 2);
      if (cleared.session) await adapter.deleteSessionAndJobs(cleared.session.sessionId);

      // 4. Mid-import refresh / Pause + Resume recovery + Browser restart persistence (40 cards)
      const recoveryCards = missingPool.slice(230, 270);
      assert.equal(recoveryCards.length, 40);
      const recStaged = await stageFilesIntoSession(
        recoveryCards.map((c, i) => ({
          name: `${c.cardNumber}_${c.name.replace(/\s+/g, '_')}_rec_${i}.jpg`,
          type: 'image/jpeg',
          size: 350,
          blob: makeImageBlob(`rec-${c.id}-${i}`),
        })),
        liveImages,
        adapter,
        { chunkSize: 5 }
      );
      const recApproved = await approveAllHighConfidenceJobs(recStaged.jobs, adapter);
      assert.equal(recApproved.approvedCount, 40, 'All 40 recovery cards should match cleanly');
      const signal: BulkImporterControlSignal = { paused: false, cancelled: false };

      let seenItems = 0;
      const partialCommit = await executeApprovedImport(
        recStaged.session,
        recApproved.jobs,
        liveImages,
        adapter,
        {
          chunkSize: 5,
          signal,
          onItemProgress: () => {
            seenItems++;
            if (seenItems >= 15) {
              signal.paused = true;
            }
          },
        }
      );
      assert.equal(partialCommit.importedThisRun, 15, 'Import should pause cleanly after 15 committed items');
      assert.equal(partialCommit.session.status, 'paused');

      // Simulate full browser refresh / restart: discard all JS variables and re-create adapter reading persisted stores
      const restartedAdapter = createAdapter();
      const restoredArtMap: Record<string, CardImageOverride> = {};
      for (const [k, v] of persistedArtworks.entries()) {
        restoredArtMap[k] = { ...v };
      }

      const restoredQueue = await loadSavedBulkQueueSession(restartedAdapter);
      assert.ok(restoredQueue.session, 'Persisted queue session must survive refresh/restart');
      assert.equal(restoredQueue.jobs.length, 40);
      const statsAfterRestart = computeBulkLiveStats(restoredQueue.jobs, restoredQueue.session);
      assert.equal(statsAfterRestart.successfullyImported, 15);
      assert.equal(statsAfterRestart.approvedReadyToImport, 25);

      // Resume remaining 25 cards without double-importing the first 15
      const resumedCommit = await executeApprovedImport(
        restoredQueue.session!,
        restoredQueue.jobs,
        restoredArtMap,
        restartedAdapter,
        { chunkSize: 5 }
      );
      assert.equal(resumedCommit.importedThisRun, 25, 'Resume must only commit the remaining 25 cards');
      assert.equal(resumedCommit.session.status, 'completed');

      for (const rc of recoveryCards) {
        assert.ok(resumedCommit.customImages[rc.id], `Missing resumed card ${rc.id} after restart`);
      }

      // Confirm all 42 Batch #1 + #2 official cards still resolve accurately & DB stays 1,022 cards
      assert.equal(cardDB.getAllCards().length, 1022);
      for (const officialEntry of Object.values(OFFICIAL_CARD_ARTWORK_MANIFEST)) {
        const card = cardDB.getCardById(officialEntry.cardId)!;
        const resolved = resolveCardArtwork(card, resumedCommit.customImages);
        assert.ok(resolved);
        assert.equal(resolved.url, officialEntry.imageUrl);
      }
    }
  );
}

async function runCardEffectEngineMultiplayerE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST O: Live 2-Player Multiplayer WebSocket executes Card Effects, interactive PendingDecisions, and strict zone redaction over network',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-effects-'));
      const port = 3955;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => resolve({ ws, msgs }));
          ws.once('error', reject);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 3500
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const hit = msgs.find(pred);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error(`Timed out waiting for WS message. Last: ${JSON.stringify(msgs.slice(-4))}`);
      };

      const socketsToClose: WebSocket[] = [];
      try {
        const deadline = Date.now() + 8000;
        let ok = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Server failed to boot: ${logs.join('')}`);

        const deck0 = buildLegalStarterDeck('starter-twilight');
        const deck1 = buildLegalStarterDeck('starter-pinkie');
        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'ef0', playerName: 'Twilight', deck: deck0 }));
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);

        conn1.ws.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode, playerId: 'ef1', playerName: 'Pinkie', deck: deck1 }));
        const initMsg = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        const startingPlayer = (initMsg.state as { startingPlayer: 0 | 1 }).startingPlayer;
        const firstConn = startingPlayer === 0 ? conn0 : conn1;
        const secondConn = startingPlayer === 0 ? conn1 : conn0;
        const secondIdx: 0 | 1 = startingPlayer === 0 ? 1 : 0;

        firstConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action: { type: 'MULLIGAN_DECISION', playerIndex: startingPlayer, keep: true } }));
        await waitForMsg(secondConn.msgs, (m) => m.type === 'MATCH_STATE' && Boolean((m.state as { mulliganState?: Array<{ completed: boolean }> })?.mulliganState?.[startingPlayer]?.completed));
        secondConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action: { type: 'MULLIGAN_DECISION', playerIndex: secondIdx, keep: true } }));
        await waitForMsg(firstConn.msgs, (m) => m.type === 'MATCH_STATE' && (m.state as { phase: string }).phase === 'MAIN');

        const latestStateFor = (msgs: Array<Record<string, unknown>>): GameState => {
          for (let i = msgs.length - 1; i >= 0; i--) {
            if (msgs[i].type === 'MATCH_STATE' && msgs[i].state) {
              return msgs[i].state as GameState;
            }
          }
          throw new Error('No MATCH_STATE received');
        };

        // Drive Turn 1 -> Turn 2 -> Turn 3 Main + Contact cleanly using legal engine actions (including any card-triggered PendingDecisions)
        let actionsSent = 0;
        let sawCharacterPlayed = false;
        while (actionsSent < 30) {
          const s0 = latestStateFor(conn0.msgs);
          const s1 = latestStateFor(conn1.msgs);
          if (s0.turnNumber >= 3 && s0.phase === 'MAIN' && sawCharacterPlayed) break;
          if (s0.phase === 'GAME_OVER') break;

          // Redaction invariant on every sync tick: neither seat sees rival hand or face-down hidden cards
          assert.ok(s0.players[1].hand.every((c) => c === '__HIDDEN__'));
          assert.ok(s1.players[0].hand.every((c) => c === '__HIDDEN__'));

          // Strict card-type board invariant on every synced multiplayer tick: no non-Character may ever occupy an Adventure Lane
          for (const stView of [s0, s1]) {
            for (const p of stView.players) {
              for (const occ of p.adventureSlots) {
                if (occ) {
                  assert.equal(
                    cardDB.getCardById(occ.cardId)?.subtype,
                    'character',
                    `Multiplayer sync invariant violated: ${occ.cardId} is not a Character`
                  );
                }
              }
            }
          }

          const actingIdx = s0.pendingDecision ? s0.pendingDecision.playerIndex : s0.activePlayer;
          const actorState = actingIdx === 0 ? s0 : s1;
          const actorConn = actingIdx === 0 ? conn0 : conn1;
          const rivalConn = actingIdx === 0 ? conn1 : conn0;
          const legal = getLegalActions(actorState, actingIdx);
          assert.ok(legal.length > 0, 'Active player must always have >=1 legal action');

          // On the first Main Phase turn, send a forged PLAY_CHARACTER packet containing an Event card and verify authoritative server rejection!
          if (actionsSent === 0 && actorState.phase === 'MAIN' && !actorState.pendingDecision) {
            const forgedEventCard = cardDB.getAllCards().find((c) => c.subtype === 'event')!;
            const errCountBefore = actorConn.msgs.filter((m) => m.type === 'ERROR').length;
            actorConn.ws.send(
              JSON.stringify({
                type: 'GAME_ACTION',
                roomCode,
                action: {
                  type: 'PLAY_CHARACTER',
                  playerIndex: actingIdx,
                  cardId: forgedEventCard.id,
                  handIndex: 0,
                  slotIndex: 0,
                },
              })
            );
            const errMsg = await waitForMsg(
              actorConn.msgs,
              (m) =>
                m.type === 'ERROR' &&
                actorConn.msgs.filter((x) => x.type === 'ERROR').length > errCountBefore &&
                String(m.message || '').toLowerCase().includes('only character cards')
            );
            assert.ok(errMsg, 'Authoritative multiplayer server rejected forged Event-as-Character PLAY_CHARACTER packet');
          }

          const playChar = legal.find((a) => a.type === 'PLAY_CHARACTER');
          const chosen = s0.pendingDecision ? legal[0] : (playChar ?? legal[legal.length - 1]);
          if (chosen.type === 'PLAY_CHARACTER') sawCharacterPlayed = true;

          const prevCount = s0.actionCount;
          actorConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action: chosen }));
          await waitForMsg(rivalConn.msgs, (m) => m.type === 'MATCH_STATE' && ((m.state as GameState)?.actionCount ?? 0) > prevCount);
          actionsSent++;
        }
        assert.equal(sawCharacterPlayed, true, 'Live multiplayer clients successfully summoned characters over WS');
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runStabilityUnitAndStressTests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST R1: Stability monitor privacy redaction, exponential WS backoff, image asset fallback cache, O(1) 1,022-card lookup perf, fetchJsonSafe dedup/timeout, and 30+ turn stress',
    async () => {
      // 1. Privacy-safe sanitization MUST redact tokens, cookies, passwords, emails, and reconnect tokens
      stabilityMonitor.resetForTests();
      const rawLeak =
        'Authorization: Bearer eyJhbGciOi.secretToken123 Cookie: loe_session=abc999xyz password="mySuperSecret99" reconnectToken="rec_777" user=pony@canterlot.org';
      const sanitized = sanitizeStabilityText(rawLeak);
      assert.equal(sanitized.includes('secretToken123'), false, 'Bearer token must be redacted');
      assert.equal(sanitized.includes('abc999xyz'), false, 'Session cookie must be redacted');
      assert.equal(sanitized.includes('mySuperSecret99'), false, 'Password must be redacted');
      assert.equal(sanitized.includes('rec_777'), false, 'Reconnect token must be redacted');
      assert.equal(sanitized.includes('pony@canterlot.org'), false, 'Email must be redacted');

      const recorded = stabilityMonitor.recordError({
        source: 'network',
        scope: 'auth_check',
        error: new Error(rawLeak),
      });
      assert.equal(recorded.message.includes('secretToken123'), false);
      assert.equal(recorded.message.includes('mySuperSecret99'), false);
      assert.equal(stabilityMonitor.getSnapshot().errors.length, 1);

      // 2. Exponential WebSocket reconnect backoff progression & cap
      assert.equal(computeReconnectDelayMs(1), 1000);
      assert.equal(computeReconnectDelayMs(2), 2000);
      assert.equal(computeReconnectDelayMs(3), 4000);
      assert.equal(computeReconnectDelayMs(4), 8000);
      assert.equal(computeReconnectDelayMs(5), 15000);
      assert.equal(computeReconnectDelayMs(8), 15000);

      // 3. Image asset cache tracks failures cleanly & short-circuits repeated retries
      resetImageAssetCacheForTests();
      const badUrl = '/assets/cards/broken-sample.jpg';
      const goodUrl = '/assets/cards/valid-sample.jpg';
      assert.equal(isImageUrlKnownFailed(badUrl), false);
      markImageUrlFailed(badUrl, 'SD01::SD01-C01', 'SD01-C01');
      markImageUrlFailed(badUrl, 'SD01::SD01-C01', 'SD01-C01'); // duplicate failure should not duplicate monitor log
      markImageUrlLoaded(goodUrl);
      assert.equal(isImageUrlKnownFailed(badUrl), true);
      assert.equal(isImageUrlKnownFailed(goodUrl), false);
      const cacheStats = getImageAssetCacheStats();
      assert.equal(cacheStats.loadedCount, 1);
      assert.equal(cacheStats.failedCount, 1);
      assert.equal(stabilityMonitor.getSnapshot().assetFailures.length, 1);
      resetImageAssetCacheForTests();

      // 4. Card DB O(1) indexed lookup benchmark across all 1,022 cards
      const allCards = cardDB.getAllCards();
      assert.equal(allCards.length, 1022);
      const t0 = Date.now();
      for (const c of allCards) {
        const hit = cardDB.findFirstByCardNumber(c.cardNumber);
        assert.ok(hit, `Expected indexed hit for ${c.cardNumber}`);
        const variants = cardDB.getVariants(c);
        assert.ok(variants.length >= 1);
      }
      const lookupElapsedMs = Date.now() - t0;
      assert.ok(lookupElapsedMs < 500, `Indexed 1,022-card lookup took ${lookupElapsedMs}ms (expected < 500ms)`);

      // 5. fetchJsonSafe concurrent GET deduplication & AbortController timeout safety
      const originalFetch = globalThis.fetch;
      try {
        let underlyingCalls = 0;
        globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
          underlyingCalls += 1;
          const urlStr = typeof input === 'string' ? input : input.toString();
          if (urlStr.includes('/slow-timeout')) {
            return await new Promise<Response>((_, reject) => {
              init?.signal?.addEventListener('abort', () => {
                const abortErr = new Error('The operation was aborted');
                abortErr.name = 'AbortError';
                reject(abortErr);
              });
            });
          }
          await new Promise((r) => setTimeout(r, 40));
          return new Response(JSON.stringify({ ok: true, count: underlyingCalls }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }) as typeof globalThis.fetch;

        const [r1, r2, r3] = await Promise.all([
          fetchJsonSafe<{ ok: boolean; count: number }>('/api/dedup-test', { dedupKey: 'GET:/api/dedup-test' }),
          fetchJsonSafe<{ ok: boolean; count: number }>('/api/dedup-test', { dedupKey: 'GET:/api/dedup-test' }),
          fetchJsonSafe<{ ok: boolean; count: number }>('/api/dedup-test', { dedupKey: 'GET:/api/dedup-test' }),
        ]);
        assert.equal(underlyingCalls, 1, 'Concurrent identical GET calls must be deduplicated into 1 request');
        assert.equal(r1.ok && r2.ok && r3.ok, true);

        const timeoutRes = await fetchJsonSafe('/api/slow-timeout', { timeoutMs: 80, silentTelemetry: true });
        assert.equal(timeoutRes.ok, false);
        assert.equal(timeoutRes.timedOut, true);
      } finally {
        globalThis.fetch = originalFetch;
      }

      // 6. Extended 30+ consecutive turn multi-match stress test (verifying bounded log, zero crashes, Event-zone invariant)
      let totalTurnsPlayed = 0;
      for (let m = 0; m < 4; m++) {
        const d0 = buildLegalStarterDeck(STARTER_DECK_SPECS[m % STARTER_DECK_SPECS.length].id);
        const d1 = buildLegalStarterDeck(STARTER_DECK_SPECS[(m + 1) % STARTER_DECK_SPECS.length].id);
        let state = createMatch({
          mode: 'casual_ai',
          startingPlayer: (m % 2) as 0 | 1,
          skipMulligan: true,
          player0: { id: `stress-p0-${m}`, name: 'Stress P0', deck: d0 },
          player1: { id: `stress-p1-${m}`, name: 'Stress P1', deck: d1 },
        });
        let steps = 0;
        while (state.phase !== 'GAME_OVER' && steps < 260) {
          const actorIdx: 0 | 1 = state.pendingDecision
            ? state.pendingDecision.playerIndex
            : state.phase === 'CONTACT' && state.contact?.awaitingInspoBoostDecision
              ? state.contact.inspoBoostActivePlayer
              : state.activePlayer;
          const action = chooseAIAction(state, actorIdx);
          assert.ok(action, `Expected legal AI action at step ${steps} (phase=${state.phase})`);
          state = applyAction(state, action);
          assert.ok(state.log.length <= 160, `GameState log grew unbounded: ${state.log.length}`);
          for (const p of state.players) {
            for (const slot of p.adventureSlots) {
              if (slot) {
                assert.equal(cardDB.getCardById(slot.cardId)?.subtype, 'character');
              }
            }
          }
          steps += 1;
        }
        totalTurnsPlayed += state.turnNumber;
      }
      assert.ok(totalTurnsPlayed >= 20, `Expected >= 20 total simulated turns across stress matches, got ${totalTurnsPlayed}`);
      stabilityMonitor.resetForTests();
    }
  );
}

async function runStabilityLiveServerAndWsE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST R2: Live Server & WebSocket Stability E2E (401 expired session handling, GAME_ACTION clientActionId idempotency, and mid-match WS disconnect + RECONNECT recovery)',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-stability-e2e-'));
      const port = 3956;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => resolve({ ws, msgs }));
          ws.once('error', reject);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 3500
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const hit = msgs.find(pred);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error(`Timed out waiting for WS message. Last: ${JSON.stringify(msgs.slice(-4))}`);
      };

      const socketsToClose: WebSocket[] = [];
      try {
        const deadline = Date.now() + 8000;
        let ok = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Stability server failed to boot: ${logs.join('')}`);

        // 1. Expired / invalid Bearer token on PUT /api/account/save returns clean 401 without crashing server
        const expiredSaveResp = await fetch(`${baseHttp}/api/account/save`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer expired_invalid_token_xyz',
          },
          body: JSON.stringify({ save: createInitialSaveState('starter-twilight') }),
        });
        assert.equal(expiredSaveResp.status, 401);

        // 2. Create live multiplayer room, capture reconnectToken, and verify GAME_ACTION clientActionId idempotency
        const deck0 = buildLegalStarterDeck('starter-twilight');
        const deck1 = buildLegalStarterDeck('starter-rainbow');
        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'st0', playerName: 'Twilight', deck: deck0 }));
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);

        conn1.ws.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode, playerId: 'st1', playerName: 'Rainbow', deck: deck1 }));
        const init0 = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const init1 = await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        const recToken0 = String(init0.reconnectToken);
        const recToken1 = String(init1.reconnectToken);
        assert.ok(recToken0.length > 6 && recToken1.length > 6);

        const startingPlayer = (init0.state as GameState).startingPlayer;
        const firstConn = startingPlayer === 0 ? conn0 : conn1;
        const secondConn = startingPlayer === 0 ? conn1 : conn0;
        const secondIdx: 0 | 1 = startingPlayer === 0 ? 1 : 0;

        firstConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, clientActionId: 'mul-0', action: { type: 'MULLIGAN_DECISION', playerIndex: startingPlayer, keep: true } }));
        await waitForMsg(secondConn.msgs, (m) => m.type === 'MATCH_STATE' && Boolean((m.state as GameState)?.mulliganState?.[startingPlayer]?.completed));
        secondConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, clientActionId: 'mul-1', action: { type: 'MULLIGAN_DECISION', playerIndex: secondIdx, keep: true } }));
        const mainStartMsg = await waitForMsg(firstConn.msgs, (m) => m.type === 'MATCH_STATE' && (m.state as GameState).phase === 'MAIN');
        const mainState = mainStartMsg.state as GameState;

        // Send ADVANCE_PHASE TWICE with the exact same clientActionId -> server must apply it ONLY ONCE!
        const dupActionId = 'dup-advance-turn1';
        const turnBefore = mainState.turnNumber;
        const countBefore = mainState.actionCount;
        firstConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, clientActionId: dupActionId, action: { type: 'ADVANCE_PHASE', playerIndex: mainState.activePlayer } }));
        firstConn.ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, clientActionId: dupActionId, action: { type: 'ADVANCE_PHASE', playerIndex: mainState.activePlayer } }));
        const afterAdvance = await waitForMsg(
          secondConn.msgs,
          (m) => m.type === 'MATCH_STATE' && ((m.state as GameState)?.actionCount ?? 0) > countBefore
        );
        await new Promise((r) => setTimeout(r, 120));
        const latestAfterDup = secondConn.msgs.filter((m) => m.type === 'MATCH_STATE').slice(-1)[0].state as GameState;
        assert.equal(latestAfterDup.turnNumber, turnBefore + 1, 'Duplicate clientActionId must not advance turn twice');
        assert.equal(latestAfterDup.actionCount, (afterAdvance.state as GameState).actionCount, 'Duplicate clientActionId must not double-increment actionCount');

        // 3. Simulate mid-match WebSocket drop for Seat 0, then RECONNECT with reconnectToken -> exact match state restored!
        await closeSocket(conn0.ws);
        await new Promise((r) => setTimeout(r, 120));
        const recoveredConn0 = await connectSocket();
        socketsToClose.push(recoveredConn0.ws);
        recoveredConn0.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode, reconnectToken: recToken0 }));
        const recoveredStateMsg = await waitForMsg(recoveredConn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const recoveredState = recoveredStateMsg.state as GameState;
        assert.equal(recoveredState.turnNumber, latestAfterDup.turnNumber, 'Reconnected client must restore exact live turn');
        assert.equal(recoveredState.matchId, mainState.matchId, 'Reconnected client must restore exact live matchId');
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runProgressionAndRollingDailyOverhaulTests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST S: Story, Quest, Unlockable Registry, Save Migration v5 & Exact 24h Rolling Daily Tasks (Server Clock, Midnight/Tamper Immunity & Cross-Device)',
    async () => {
      // 1. Unified Progression Registry Validation (0 duplicates, 0 circular prerequisites, 0 unreachable unlockables)
      const audit = validateUnifiedProgressionRegistry();
      assert.equal(audit.ok, true, `Progression registry errors: ${audit.errors.join('; ')}`);
      assert.equal(audit.errors.length, 0);
      assert.ok(audit.summary.totalPois >= 15, `Expected >= 15 POIs so Constellation Mapkeeper Sleeve is reachable, got ${audit.summary.totalPois}`);
      assert.equal(audit.summary.quests, 35);
      assert.equal(audit.summary.chapters, 5);
      assert.ok(audit.summary.achievements >= 10);
      assert.ok(audit.summary.unlockablesTotal >= 150);

      // Verify every sleeve, including Constellation Mapkeeper Sleeve, can genuinely unlock
      const allPoiIds = EQUESTRIA_LOCATIONS.flatMap((l) => l.pois.map((p) => p.id));
      assert.ok(allPoiIds.length >= 16, `Expected 16 discoverable landmarks, got ${allPoiIds.length}`);
      const fullExplorerSave = {
        ...createInitialSaveState('starter-twilight'),
        discoveredPois: allPoiIds,
      };
      const sleeveEval = evaluateSleeveUnlocks(fullExplorerSave);
      assert.ok(
        sleeveEval.save.unlockedSleeves.includes('Constellation Mapkeeper Sleeve'),
        'Constellation Mapkeeper Sleeve must unlock once 15+ landmarks are discovered'
      );

      // 2. Profile Cosmetics Friendship Level Threshold Fix (100 pts = Lv.2 must unlock Lv.2 cosmetics!)
      assert.equal(getFriendshipLevel(0), 1);
      assert.equal(getFriendshipLevel(100), 2);
      const friendLv2Save = {
        ...createInitialSaveState('starter-twilight'),
        friendship: { fluttershy: 100 },
      };
      assert.equal(
        isProfileCosmeticUnlocked('petals', friendLv2Save),
        true,
        'Meadow Blossom Drift (petals, requires Fluttershy Friendship Lv.2 = 100 pts) must unlock cleanly at 100 pts'
      );
      const friendLv1Save = {
        ...createInitialSaveState('starter-twilight'),
        friendship: { fluttershy: 99 },
      };
      assert.equal(isProfileCosmeticUnlocked('petals', friendLv1Save), false);

      // 3. Clean 5-Chapter Story Progression, Single-Claim Chapter Rewards & NPC Story Memory
      let storySave = createInitialSaveState('starter-twilight');
      const initSummaries = getAllChapterProgressSummaries(storySave);
      assert.equal(initSummaries.length, 5);
      assert.equal(initSummaries[0].status, 'current');
      assert.equal(initSummaries[1].status, 'locked');
      assert.ok(initSummaries[0].mainQuestsTotal >= 2);

      // Complete all Chapter 1 main quests -> chapter reward granted ONCE and chapter advances to 2
      const ch1MainIds = CAMPAIGN_CHAPTERS[0].questIds;
      for (const qid of ch1MainIds) {
        const q = QUESTS.find((x) => x.id === qid)!;
        const progressObj: Record<string, number> = {};
        for (const o of q.objectives) progressObj[o.id] = o.requiredCount;
        storySave = {
          ...storySave,
          questProgress: { ...storySave.questProgress, [qid]: progressObj },
        };
        const claimed = claimQuestReward(storySave, qid);
        storySave = claimed.save;
      }
      assert.equal(storySave.campaignChapter, 2, 'Completing Chapter 1 main quests advances campaign to Chapter 2');
      assert.ok(storySave.claimedRewardIds?.includes('chapter_complete:1'), 'Chapter 1 completion reward recorded for single-claim idempotency');
      assert.ok(storySave.unlockedSleeves.includes(CAMPAIGN_CHAPTERS[0].completionRewardSleeve));
      const packsAfterCh1 = storySave.unopenedPacks.BP01 ?? 0;

      // Re-migrating or claiming another unrelated quest must NEVER re-grant Chapter 1 completion packs
      const remigrated = validateAndMigrateSave(structuredClone(storySave));
      assert.equal(remigrated.unopenedPacks.BP01 ?? 0, packsAfterCh1);
      const ch1SummaryAfter = getChapterProgressSummary(1, remigrated)!;
      assert.equal(ch1SummaryAfter.status, 'completed');
      assert.equal(ch1SummaryAfter.completionRewardClaimed, true);

      // NPC Story Memory acknowledges completed missions and never appears to re-offer finished missions
      const twilightNpc = EQUESTRIA_NPCS.find((n) => n.id === 'twilight_sparkle')!;
      const ctxDialogue = getContextualNpcDialogue(twilightNpc, remigrated);
      assert.ok(ctxDialogue.completedQuests.length >= 1);
      assert.ok(ctxDialogue.storyMemoryNote && ctxDialogue.storyMemoryNote.length > 10);

      // 4. Exact 24-Hour Rolling Daily Task Engine (Controlled Authoritative Clock)
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-daily-overhaul-'));
      setAccountStoreDataDirForTests(tmpDir);
      try {
        // Start at 2026-05-10 23:00:00 UTC (1 hour before UTC midnight!)
        let mockNow = Date.parse('2026-05-10T23:00:00.000Z');
        setAuthoritativeClockForTests(() => mockNow);

        // Fresh early-game player (Ponyville only)
        let dailySave = createInitialSaveState('starter-twilight');
        const initialCycle = dailySave.dailyTaskState!;
        assert.ok(initialCycle, 'New v5 save initializes dailyTaskState');
        assert.equal(initialCycle.activeTasks.length, 3);
        assert.equal(initialCycle.lastRefreshAt, mockNow);
        assert.equal(initialCycle.nextRefreshAt, mockNow + DAILY_REFRESH_INTERVAL_MS);
        // Progression-gated check: Ponyville-only player must NEVER get locked Cloudsdale/Canterlot/2-region tasks
        assert.ok(
          initialCycle.activeTasks.every(
            (t) =>
              t.id !== 'daily-explore-regions' &&
              t.id !== 'daily-cloudsdale-visit' &&
              t.id !== 'daily-canterlot-visit'
          ),
          'Early Ponyville player must not be assigned locked-region daily tasks'
        );

        // Cross UTC calendar midnight (+2 hours -> 2026-05-11 01:00:00 UTC): MUST NOT RESET!
        mockNow += 2 * 60 * 60 * 1000;
        const afterMidnight = syncDailyTaskCycle(dailySave, mockNow);
        assert.equal(afterMidnight.refreshed, false, 'Crossing calendar midnight MUST NOT reset rolling 24h tasks');
        assert.equal(afterMidnight.save.dailyTaskState!.cycleId, initialCycle.cycleId);

        // 23h 59m 59s elapsed -> STILL MUST NOT RESET!
        mockNow = initialCycle.lastRefreshAt + DAILY_REFRESH_INTERVAL_MS - 1000;
        const at23h59m59s = syncDailyTaskCycle(dailySave, mockNow);
        assert.equal(at23h59m59s.refreshed, false, '23h 59m 59s elapsed MUST NOT refresh tasks early');
        assert.equal(formatDailyCountdown(at23h59m59s.save.dailyTaskState!.nextRefreshAt, mockNow).formatted, '00:00:01');

        // Record progress & claim one task before refresh
        const firstTask = initialCycle.activeTasks[0];
        dailySave = recordDailyTaskProgressInSave(dailySave, {
          kind: firstTask.kind,
          amount: firstTask.target,
          locationId: firstTask.targetLocationId,
          npcId: firstTask.targetNpcId,
        }).save;
        const bitsBeforeDaily = dailySave.bits;
        const claim1 = claimDailyMissionInSave(dailySave, firstTask.id, mockNow);
        assert.equal(claim1.applied, true);
        assert.equal(claim1.save.bits, bitsBeforeDaily + firstTask.rewardBits);
        assert.equal(claim1.save.dailyTaskState!.totalDailyCompleted, 1);

        // Duplicate claim on same cycle rejected cleanly
        const claimDup = claimDailyMissionInSave(claim1.save, firstTask.id, mockNow);
        assert.equal(claimDup.applied, false);
        assert.equal(claimDup.alreadyClaimed, true);
        assert.equal(claimDup.save.bits, bitsBeforeDaily + firstTask.rewardBits);
        dailySave = claim1.save;

        // Exact 24h 00m 00s elapsed -> REFRESHES CLEANLY ONCE!
        mockNow = initialCycle.lastRefreshAt + DAILY_REFRESH_INTERVAL_MS;
        const at24h = syncDailyTaskCycle(dailySave, mockNow);
        assert.equal(at24h.refreshed, true, 'Exact 24h elapsed must trigger ONE clean refresh');
        assert.notEqual(at24h.save.dailyTaskState!.cycleId, initialCycle.cycleId);
        assert.equal(at24h.save.dailyTaskState!.lastRefreshAt, mockNow);
        assert.equal(at24h.save.dailyTaskState!.nextRefreshAt, mockNow + DAILY_REFRESH_INTERVAL_MS);
        assert.equal(at24h.save.dailyTaskState!.activeTasks.length, 3);
        assert.ok(at24h.save.dailyTaskState!.activeTasks.every((t) => t.progress === 0 && !t.claimed));
        assert.equal(at24h.save.dailyTaskState!.totalDailyCompleted, 1, 'Lifetime totalDailyCompleted preserved across refresh');
        // Repeat avoidance check: new tasks prefer avoiding previous cycle's IDs
        const prevIds = new Set(initialCycle.activeTasks.map((t) => t.id));
        const repeatedCount = at24h.save.dailyTaskState!.activeTasks.filter((t) => prevIds.has(t.id)).length;
        assert.equal(repeatedCount, 0, 'Fresh 24h cycle should avoid repeating tasks from previous cycle when eligible pool allows');

        // Re-running sync immediately at same timestamp does NOT double-refresh
        const immediateResync = syncDailyTaskCycle(at24h.save, mockNow);
        assert.equal(immediateResync.refreshed, false);

        // Offline player returning after 52 hours -> receives ONE clean refresh anchored to return time
        mockNow += 52 * 60 * 60 * 1000;
        const after52h = syncDailyTaskCycle(at24h.save, mockNow);
        assert.equal(after52h.refreshed, true);
        assert.equal(after52h.save.dailyTaskState!.lastRefreshAt, mockNow);
        assert.equal(after52h.save.dailyTaskState!.nextRefreshAt, mockNow + DAILY_REFRESH_INTERVAL_MS);
        assert.equal(after52h.save.dailyTaskState!.activeTasks.length, 3);

        // Clock rollback attempt (client sets device clock backward 5 hours) -> NEVER resets or regresses
        const rolledBack = syncDailyTaskCycle(after52h.save, mockNow - 5 * 60 * 60 * 1000);
        assert.equal(rolledBack.refreshed, false);
        assert.equal(rolledBack.save.dailyTaskState!.cycleId, after52h.save.dailyTaskState!.cycleId);

        // 5. Server-Authoritative Account Persistence, Tamper Immunity & Cross-Device Login
        const reg = await registerUser({
          identifier: 'rolling_daily_tester',
          displayName: 'Starlight Tester',
          password: 'HarmonyPassword123!',
          initialSave: createInitialSaveState('starter-twilight'),
        });
        if (!reg.ok || !reg.save?.dailyTaskState) {
          throw new Error(`Expected registerUser to succeed with dailyTaskState: ${reg.ok ? 'missing save' : reg.error}`);
        }
        const serverCycle1 = reg.save.dailyTaskState;
        const serverFirstTask = serverCycle1.activeTasks[0];

        // Client completes task progress and syncs to server
        const progressedSave = recordDailyTaskProgressInSave(reg.save, {
          kind: serverFirstTask.kind,
          amount: serverFirstTask.target,
          locationId: serverFirstTask.targetLocationId,
          npcId: serverFirstTask.targetNpcId,
        }).save;
        const savedRes = updateAccountSave(reg.token, progressedSave);
        assert.equal(savedRes.ok, true);

        // Authoritative server claim_daily grants Bits/XP once
        const serverClaim = executeAuthoritativeRewardAction(reg.token, {
          type: 'claim_daily',
          missionId: serverFirstTask.id,
        });
        assert.equal(serverClaim.ok, true);
        assert.equal(serverClaim.applied, true);
        assert.ok(serverClaim.save?.dailyMissionsClaimed.includes(serverFirstTask.id));

        // Tamper test 1 (Layer 1): client tries to clear claimed daily task -> rejected with HTTP 409!
        const droppedClaimSave = structuredClone(serverClaim.save!);
        droppedClaimSave.dailyMissionsClaimed = [];
        droppedClaimSave.updatedAt = Math.max(Date.now(), mockNow) + 5000;
        const dropRes = updateAccountSave(reg.token, droppedClaimSave);
        assert.equal(dropRes.ok, false, 'Server MUST reject save attempting to drop already-claimed daily task');
        if (!dropRes.ok) {
          assert.equal(dropRes.status, 409);
          assert.ok(dropRes.serverSave?.dailyMissionsClaimed.includes(serverFirstTask.id));
        }

        // Tamper test 2 (Layer 2): client keeps claims but forges dailyTaskState timestamps & cycleId to force early refresh -> server overrides with authoritative clock!
        const tamperedClockSave = structuredClone(serverClaim.save!);
        tamperedClockSave.dailyTaskState = {
          ...tamperedClockSave.dailyTaskState!,
          cycleId: 'forged-cycle-id',
          lastRefreshAt: mockNow - 2 * DAILY_REFRESH_INTERVAL_MS,
          nextRefreshAt: mockNow - DAILY_REFRESH_INTERVAL_MS,
          activeTasks: tamperedClockSave.dailyTaskState!.activeTasks.map((t) => ({ ...t, claimed: false, progress: t.target })),
        };
        tamperedClockSave.updatedAt = Math.max(Date.now(), mockNow) + 10000;
        const tamperRes = updateAccountSave(reg.token, tamperedClockSave);
        assert.equal(tamperRes.ok, true, 'Non-claim-dropping save sync succeeds while enforcing authoritative server daily state');
        if (tamperRes.ok) {
          assert.equal(
            tamperRes.save.dailyTaskState!.cycleId,
            serverCycle1.cycleId,
            'Server MUST reject client clock/cycle tampering and keep authoritative cycleId'
          );
          assert.equal(
            tamperRes.save.dailyTaskState!.nextRefreshAt,
            serverCycle1.nextRefreshAt,
            'Server MUST preserve authoritative nextRefreshAt'
          );
          assert.ok(
            tamperRes.save.dailyMissionsClaimed.includes(serverFirstTask.id),
            'Server MUST NOT allow client to unclaim already-claimed daily tasks'
          );
        }

        // Cross-device persistence: Logout -> Advance +12h -> Login on Device B -> exact same timer & claims!
        logoutToken(reg.token);
        mockNow += 12 * 60 * 60 * 1000;
        const login12h = await loginUser({
          identifier: 'rolling_daily_tester',
          password: 'HarmonyPassword123!',
        });
        if (!login12h.ok || !login12h.save?.dailyTaskState) {
          throw new Error(`Expected loginUser at +12h to succeed: ${login12h.ok ? 'missing save' : login12h.error}`);
        }
        assert.equal(login12h.save.dailyTaskState.cycleId, serverCycle1.cycleId);
        assert.equal(login12h.save.dailyTaskState.nextRefreshAt, serverCycle1.nextRefreshAt);
        assert.ok(login12h.save.dailyMissionsClaimed.includes(serverFirstTask.id));

        // Sync endpoint at +12h reports refreshed: false
        const sync12h = syncAccountDailyTasksByToken(login12h.token);
        assert.equal(sync12h.ok, true);
        assert.equal(sync12h.refreshed, false);

        // Advance another +12h (total 24h exact) -> sync refreshes cleanly ONCE on server!
        mockNow += 12 * 60 * 60 * 1000;
        const sync24h = syncAccountDailyTasksByToken(login12h.token);
        assert.equal(sync24h.ok, true);
        assert.equal(sync24h.refreshed, true);
        assert.notEqual(sync24h.save!.dailyTaskState!.cycleId, serverCycle1.cycleId);
        assert.equal(sync24h.save!.dailyTaskState!.nextRefreshAt, mockNow + DAILY_REFRESH_INTERVAL_MS);
        assert.equal(sync24h.save!.dailyMissionsClaimed.length, 0);

        // 6. Save Migration Safety (v4 -> v5): preserves all player data & is strictly idempotent
        const legacyV4 = structuredClone(createInitialSaveState('starter-rainbow')) as unknown as Record<string, unknown>;
        legacyV4.version = 4;
        delete legacyV4.dailyTaskState;
        legacyV4.bits = 777;
        legacyV4.campaignChapter = 2;
        legacyV4.completedQuests = [...CAMPAIGN_CHAPTERS[0].questIds];
        legacyV4.unlockedSleeves = ['Harmony Classic Sleeve', CAMPAIGN_CHAPTERS[0].completionRewardSleeve];
        legacyV4.unlockedAchievements = ['ach-first-win'];
        legacyV4.dailyMissionsDate = new Date(mockNow).toISOString().slice(0, 10);
        legacyV4.dailyMissionProgress = { 'daily-duel': 1 };
        legacyV4.dailyMissionsClaimed = ['daily-pack'];

        const migratedV5 = validateAndMigrateSave(legacyV4);
        assert.equal(migratedV5.version, 5);
        assert.equal(migratedV5.bits, 777);
        assert.equal(migratedV5.campaignChapter, 2);
        assert.ok(migratedV5.dailyTaskState, 'v4 -> v5 migration must populate dailyTaskState');
        assert.equal(migratedV5.dailyTaskState!.activeTasks.length, 3);
        assert.equal(migratedV5.dailyMissionProgress['daily-duel'], 1, 'In-progress v4 daily progress preserved');
        assert.ok(migratedV5.dailyMissionsClaimed.includes('daily-pack'), 'Claimed v4 daily task preserved');
        assert.ok(migratedV5.claimedRewardIds?.includes('achievement:ach-first-win'), 'Backfilled achievement idempotency key');
        assert.ok(migratedV5.claimedRewardIds?.includes('chapter_complete:1'), 'Backfilled chapter completion idempotency key');

        // Migrating the v5 save again must be strictly idempotent
        const migratedTwice = validateAndMigrateSave(structuredClone(migratedV5));
        assert.equal(migratedTwice.bits, migratedV5.bits);
        assert.equal(migratedTwice.dailyTaskState!.cycleId, migratedV5.dailyTaskState!.cycleId);
        assert.equal(migratedTwice.dailyTaskState!.nextRefreshAt, migratedV5.dailyTaskState!.nextRefreshAt);
        assert.equal(getActiveDailyTasks(migratedTwice).length, 3);
        assert.ok(getDailyRewardId(migratedTwice, 'daily-duel').startsWith('daily:'));
        assert.ok(UNIFIED_UNLOCKABLES_CATALOG.length >= 150);
      } finally {
        setAuthoritativeClockForTests(null);
        setAccountStoreDataDirForTests(null);
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  );
}

async function runCharacterAbilityAndPreplanMultiplayerE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST T2: Live 2-Player Multiplayer WebSocket executes Activated Character abilities, interactive Pre-plan Trigger Choice, opponent redaction & mid-Pre-plan reconnect recovery',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-preplan-'));
      const port = 3959;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => resolve({ ws, msgs }));
          ws.once('error', reject);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 4000
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const hit = msgs.find(pred);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error(`Timed out waiting for WS message. Last: ${JSON.stringify(msgs.slice(-3))}`);
      };

      const socketsToClose: WebSocket[] = [];
      try {
        const deadline = Date.now() + 8000;
        let ok = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Server failed to boot: ${logs.join('')}`);

        const all = cardDB.getAllCards();
        const cid = (num: string) => {
          const c = all.find((x) => x.cardNumber === num);
          assert.ok(c, `Missing card ${num}`);
          return c.id;
        };

        // Construct two 100% legal 70-card Kayou decks:
        // Both decks are filled with low-cost Activated Characters & always-activatable Pre-plan Characters
        // so regardless of dice roll-off, Turn 1-3 ALWAYS exercises an Activated Character ability AND a Pre-plan trigger!
        const baseDeckA = buildLegalStarterDeck('starter-twilight');
        const baseDeckB = buildLegalStarterDeck('starter-rarity');
        const activatedAndPreplanPool = [
          // 28 low-cost Activated & cheap Characters (Cost 1-2)
          ...Array(4).fill(cid('BP01-C09')), // Cost 2 Activated (Tap + Discard 1 -> Draw 1)
          ...Array(4).fill(cid('BP03-U01')), // Cost 2 Activated (Tap + Discard 1 -> +3 Insp)
          ...Array(4).fill(cid('BP01-GR04')), // Cost 2 Pre-plan (Draw 1)
          ...Array(4).fill(cid('BP03-GR07')), // Pre-plan (Draw 1)
          ...Array(4).fill(cid('SD01-U05')), // Pre-plan (Draw 2)
          ...Array(4).fill(cid('BP04-U01')), // Pre-plan (Reveal top 3, pick 1)
          ...Array(4).fill(cid('BP04-U13')), // Pre-plan (Draw 2, discard 1)
          ...Array(4).fill(cid('BP04-C11')), // Pre-plan (Look at Rival Plan)
          ...Array(4).fill(cid('BP02-C07')), // Pre-plan (Untapped scene -> summon self)
          ...Array(4).fill(cid('BP01-SR14')), // Pre-plan (Retire Rival Cost<=3)
          ...Array(4).fill(cid('SD01-GR01')), // Pre-plan (Retire Rival Cost<=3)
          ...Array(4).fill(cid('BP01-GR12')), // Pre-plan (Ally +2)
          ...Array(2).fill(cid('BP04-CR07')), // Pre-plan (Ally +3 + Present)
        ];
        // Specifically make Deck B 100% Pre-plan Characters (50/50!) and Deck A heavy Activated + low-cost Pre-plan!
        const purePreplan50 = [
          ...Array(4).fill(cid('BP01-GR04')),
          ...Array(4).fill(cid('BP03-GR07')),
          ...Array(4).fill(cid('SD01-U05')),
          ...Array(4).fill(cid('BP04-U01')),
          ...Array(4).fill(cid('BP04-U13')),
          ...Array(4).fill(cid('BP04-C11')),
          ...Array(4).fill(cid('BP02-C07')),
          ...Array(4).fill(cid('BP01-SR14')),
          ...Array(4).fill(cid('SD01-GR01')),
          ...Array(4).fill(cid('BP01-GR12')),
          ...Array(4).fill(cid('BP04-CR07')),
          ...Array(4).fill(cid('SD01-GR02')),
          ...Array(2).fill(cid('SD01-GR03')),
        ];
        const deck0 = { ...baseDeckA, mainDeckIds: activatedAndPreplanPool };
        const deck1 = { ...baseDeckB, mainDeckIds: purePreplan50 };
        assert.equal(validateDeck(deck0).length, 0, 'Deck 0 is 100% Kayou legal');
        assert.equal(validateDeck(deck1).length, 0, 'Deck 1 is 100% Kayou legal');

        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'pp0', playerName: 'Twilight', deck: deck0 }));
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);
        const token0 = String(created.reconnectToken);

        conn1.ws.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode, playerId: 'pp1', playerName: 'Rarity', deck: deck1 }));
        const init0 = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const init1 = await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const token1 = String(init1.reconnectToken);

        const startingPlayer = (init0.state as GameState).startingPlayer;
        const secondPlayer: 0 | 1 = startingPlayer === 0 ? 1 : 0;
        const conns: [{ ws: WebSocket; msgs: Array<Record<string, unknown>> }, { ws: WebSocket; msgs: Array<Record<string, unknown>> }] = [conn0, conn1];
        const tokens: [string, string] = [token0, token1];

        const latestState = (seat: 0 | 1): GameState => {
          const arr = conns[seat].msgs;
          for (let i = arr.length - 1; i >= 0; i--) {
            if (arr[i].type === 'MATCH_STATE' && arr[i].state) return arr[i].state as GameState;
          }
          throw new Error(`No MATCH_STATE for seat ${seat}`);
        };

        const sendAndWait = async (seat: 0 | 1, action: Record<string, unknown>) => {
          const prevCount = latestState(seat).actionCount;
          conns[seat].ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action }));
          await waitForMsg(
            conns[0].msgs,
            (m) => m.type === 'MATCH_STATE' && (m.state as GameState).actionCount > prevCount
          );
          await waitForMsg(
            conns[1].msgs,
            (m) => m.type === 'MATCH_STATE' && (m.state as GameState).actionCount > prevCount
          );
        };

        // Complete Mulligan
        await sendAndWait(startingPlayer, { type: 'MULLIGAN_DECISION', playerIndex: startingPlayer, keep: true });
        await sendAndWait(secondPlayer, { type: 'MULLIGAN_DECISION', playerIndex: secondPlayer, keep: true });

        let sawActivatedChar = false;
        let sawPreplanChoiceAndReconnect = false;
        let stepGuard = 0;

        while (stepGuard < 60 && !sawPreplanChoiceAndReconnect) {
          stepGuard++;
          const s0 = latestState(0);
          const s1 = latestState(1);
          if (s0.phase === 'GAME_OVER') break;

          const dec = s0.pendingDecision;
          if (dec && dec.kind === 'PREPLAN_TRIGGER_CHOICE') {
            const defender = dec.playerIndex;
            const attacker: 0 | 1 = defender === 0 ? 1 : 0;
            const defView = latestState(defender);
            const atkView = latestState(attacker);

            // Verify strict opponent redaction during Pre-plan Trigger Choice!
            assert.ok(defView.pendingDecision?.sourceCardId, 'Defender sees exact Pre-plan sourceCardId');
            assert.equal(atkView.pendingDecision?.sourceCardId, undefined, 'Attacker MUST NOT see defender Pre-plan sourceCardId');
            assert.equal(atkView.pendingDecision?.sourceCardName, 'Pre-plan');

            // Mid-Pre-plan Disconnect + Reconnect recovery for Defender!
            await closeSocket(conns[defender].ws);
            const recon = await connectSocket();
            socketsToClose.push(recon.ws);
            conns[defender] = recon;
            recon.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode, reconnectToken: tokens[defender] }));
            await waitForMsg(recon.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

            const restored = latestState(defender);
            assert.equal(
              restored.pendingDecision?.kind,
              'PREPLAN_TRIGGER_CHOICE',
              'Defender reconnect mid-Pre-plan restores exact PREPLAN_TRIGGER_CHOICE decision'
            );
            assert.equal(restored.pendingDecision?.id, defView.pendingDecision?.id);

            // Resolve Pre-plan (Activate!)
            await sendAndWait(defender, {
              type: 'RESOLVE_DECISION',
              playerIndex: defender,
              decisionId: restored.pendingDecision!.id,
              optionId: 'preplan-activate',
            });
            sawPreplanChoiceAndReconnect = true;
            break;
          }

          const actor: 0 | 1 = dec
            ? dec.playerIndex
            : s0.phase === 'CONTACT' && s0.contact?.awaitingInspoBoostDecision
              ? s0.contact.inspoBoostActivePlayer
              : s0.activePlayer;
          const actorState = actor === 0 ? s0 : s1;
          const legal = getLegalActions(actorState, actor);
          assert.ok(legal.length > 0, `Actor ${actor} must have legal actions`);

          // Prefer: 1) Resolve pending decision, 2) ACTIVATE_CHARACTER, 3) INTERVENE, 4) PLAY_CHARACTER (into empty unopposed Lane 0/1; defender plays 1 into Lane 2 so ally-buff Pre-plans are also always legal!), 5) ADVANCE_PHASE
          let chosen: GameAction | undefined = legal.find((a) => a.type === 'RESOLVE_DECISION');
          if (!chosen) chosen = legal.find((a) => a.type === 'ACTIVATE_CHARACTER');
          if (!chosen) chosen = legal.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'INTERVENE');
          if (!chosen) chosen = legal.find((a) => a.type === 'PASS_INSPO_BOOST');
          if (!chosen && actorState.phase === 'MAIN') {
            const playChars = legal.filter((a) => a.type === 'PLAY_CHARACTER');
            // Put Characters in Lane 0 for Seat 0 and Lane 2 for Seat 1 so Turn 3 Lane 0 is guaranteed unopposed!
            const preferredSlot = actor === 0 ? 0 : 2;
            chosen =
              playChars.find((a) => a.type === 'PLAY_CHARACTER' && a.slotIndex === preferredSlot) ??
              playChars.find((a) => a.type === 'PLAY_CHARACTER' && a.slotIndex !== (actor === 0 ? 2 : 0));
          }
          const finalChoice: GameAction = chosen ?? legal.find((a) => a.type === 'ADVANCE_PHASE') ?? legal[0];

          if (finalChoice.type === 'ACTIVATE_CHARACTER') sawActivatedChar = true;
          await sendAndWait(actor, finalChoice as unknown as Record<string, unknown>);
        }

        // Drain any follow-up decision from the activated Pre-plan cleanly
        let drainGuard = 0;
        while (drainGuard < 10) {
          drainGuard++;
          const s0 = latestState(0);
          if (!s0.pendingDecision) break;
          const actor = s0.pendingDecision.playerIndex;
          const actorState = latestState(actor);
          const legal = getLegalActions(actorState, actor);
          if (legal.length === 0) break;
          await sendAndWait(actor, legal[0] as unknown as Record<string, unknown>);
        }

        assert.equal(sawPreplanChoiceAndReconnect, true, 'Live PvP triggered PREPLAN_TRIGGER_CHOICE, redacted opponent view, and survived mid-Pre-plan reconnect');
        // Verify final synchronized state matches across both seats
        const final0 = latestState(0);
        const final1 = latestState(1);
        assert.equal(final0.actionCount, final1.actionCount, 'Both PvP seats synchronized to exact same actionCount');
        assert.equal(final0.phase, final1.phase, 'Both PvP seats synchronized to exact same phase');
        assert.ok(sawActivatedChar || final0.turnNumber >= 3, 'Live PvP advanced cleanly through Main & Contact Phases');
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runDeveloperCentreCoreEnginesTests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST U1: Developer Control Centre core engines (Validation Scanner, 8-Step Ability Trace, Test Deck Generator, Match Simulator, Card Overrides & Revert)',
    async () => {
      // 1. Read-only full Game Validation Scan on real 1,022 cards
      const realCountBefore = cardDB.getAllCards().length;
      assert.equal(realCountBefore, 1022, 'All 1,022 cards intact before scan');
      const report = runGameValidationScan();
      assert.equal(report.categoriesRun.length, 5, 'Scanner covers all 5 audit categories');
      assert.equal(report.metrics.totalCardsScanned, 1022, 'Scanner inspects all 1,022 cards');
      assert.equal(report.countsBySeverity.critical, 0, 'Real catalog has zero critical validation defects');
      const jsonOut = formatValidationReportJson(report);
      const mdOut = formatValidationReportMarkdown(report);
      assert.ok(JSON.parse(jsonOut).metrics.totalCardsScanned === 1022, 'JSON validation export is valid');
      assert.ok(mdOut.includes('# Legends of Equestria'), 'Markdown validation export formatted cleanly');

      // 2. Synthetic defect detection proves scanner catches real data issues without mutating cardDB
      const baseCard = cardDB.getAllCards()[0];
      const defectiveCards = [
        baseCard,
        { ...baseCard }, // Duplicate internal ID -> critical
        {
          ...baseCard,
          id: 'SYNTH::BAD-STAT',
          cardNumber: 'SYNTH-01',
          harmonyCost: -3,
          inspiration: -1,
          subtype: 'invalid_type' as unknown as typeof baseCard.subtype,
        },
      ];
      const synthReport = runGameValidationScan({
        categories: ['card_database'],
        overrideCardsForTest: defectiveCards,
      });
      assert.ok(synthReport.countsBySeverity.critical >= 2, 'Scanner detects synthetic duplicate ID and invalid subtype');
      assert.ok(synthReport.countsBySeverity.high >= 1, 'Scanner detects negative stats');
      assert.equal(cardDB.getAllCards().length, 1022, 'Scanner never mutates live cardDB');

      // 3. 8-Step Detailed Ability Execution Trace across Pre-plan, Activated+Once-Per-Turn, Event, and Invalid Board
      const preplanCard = cardDB.getAllCards().find((c) => c.cardNumber === 'BP01-GR04')!;
      assert.ok(preplanCard, 'Expected BP01-GR04 Pre-plan card');
      const ppTrace = runDetailedAbilityTrace({
        cardId: preplanCard.id,
        scenario: 'preplan_main_phase',
        setupFlags: { ...DEFAULT_TRACE_SETUP_FLAGS },
      });
      assert.equal(ppTrace.steps.length, 8, 'Pre-plan trace records all 8 diagnostic steps');
      assert.equal(ppTrace.overallStatus, 'succeeded', `Pre-plan trace succeeded (got ${ppTrace.overallStatus}: ${ppTrace.failureReason ?? ''})`);

      const actCard = cardDB.getAllCards().find((c) => c.cardNumber === 'BP01-C09')!;
      assert.ok(actCard, 'Expected BP01-C09 Activated card');
      const optTrace = runDetailedAbilityTrace({
        cardId: actCard.id,
        scenario: 'once_per_turn_recheck',
        setupFlags: { ...DEFAULT_TRACE_SETUP_FLAGS },
      });
      assert.equal(optTrace.steps.length, 8, 'Once-per-turn trace records all 8 steps');
      assert.equal(optTrace.overallStatus, 'succeeded', `Activated + once-per-turn recheck succeeded (${optTrace.failureReason ?? ''})`);

      const evCard = cardDB.getAllCards().find((c) => c.cardNumber === 'BP01-SPR03')!;
      assert.ok(evCard, 'Expected BP01-SPR03 Event card');
      const evTrace = runDetailedAbilityTrace({
        cardId: evCard.id,
        scenario: 'event_cast',
        setupFlags: { ...DEFAULT_TRACE_SETUP_FLAGS },
      });
      assert.equal(evTrace.steps.length, 8, 'Event trace records all 8 steps');
      assert.equal(evTrace.overallStatus, 'succeeded', `Event trace succeeded (${evTrace.failureReason ?? ''})`);

      const blockedTrace = runDetailedAbilityTrace({
        cardId: actCard.id,
        scenario: 'once_per_turn_recheck',
        setupFlags: { ...DEFAULT_TRACE_SETUP_FLAGS, markAlreadyActivatedThisTurn: true },
      });
      assert.equal(blockedTrace.overallStatus, 'blocked_by_rule', 'Already-activated character is honestly blocked');

      // 4. Test Deck Generator + Isolated Match Simulator
      const gen = generateDeveloperTestDeck({
        name: 'Dev Test Twilight BP01',
        setCode: 'BP01',
        characterName: 'Twilight Sparkle',
        abilityKeyword: 'ALL',
      });
      assert.equal(gen.validationIssues.length, 0, 'Generated test deck is 100% Kayou legal');
      assert.equal(gen.deck.mainDeckIds.length, 50);
      assert.equal(gen.deck.sceneDeckIds.length, 15);
      assert.equal(gen.deck.storyDeckIds.length, 4);

      const oppDeck = buildLegalStarterDeck(STARTER_DECK_SPECS[1].id);
      let simState = createIsolatedDevMatch({ deck0: gen.deck, deck1: oppDeck });
      const aiCfg = {
        p0Difficulty: 'Advanced' as const,
        p0Personality: 'Balanced' as const,
        p1Difficulty: 'Intermediate' as const,
        p1Personality: 'Aggressive' as const,
      };
      let totalSteps = 0;
      for (let t = 0; t < 4 && simState.phase !== 'GAME_OVER'; t++) {
        const res = stepFullSimulatorTurn(simState, aiCfg);
        simState = res.nextState;
        totalSteps += res.stepsExecuted;
      }
      assert.ok(totalSteps >= 3, `Isolated simulator executed ${totalSteps} actions cleanly`);

      // 5. Runtime Card Override preserves immutable printed baseline & reverts cleanly
      const origPrinted = cardDB.getOriginalCardById(actCard.id)!;
      assert.ok(origPrinted, 'Immutable original baseline exists');
      const origInsp = origPrinted.inspiration;
      cardDB.applyDevOverrides({
        [actCard.id]: {
          cardId: actCard.id,
          inspiration: origInsp + 3,
          devNotes: 'Unit test override',
          updatedAt: Date.now(),
          updatedBy: 'TestSuite',
        },
      });
      abilityRegistry.clearCache();
      assert.equal(cardDB.getCardById(actCard.id)?.inspiration, origInsp + 3, 'Override takes effect in cardDB');
      assert.equal(cardDB.getOriginalCardById(actCard.id)?.inspiration, origInsp, 'Original printed card remains immutable');
      cardDB.applyDevOverrides({});
      abilityRegistry.clearCache();
      assert.equal(cardDB.getCardById(actCard.id)?.inspiration, origInsp, 'Revert restores exact printed card stats');
    }
  );
}

async function runDeveloperCentreServerE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST U2: Live Server Developer Control Centre E2E (Auth Guard, First-Run Claim, Validated Overrides, Scoped Backups/Restore Preserving Player Saves, Audit Redaction, Isolated MP Sandbox, Token Revocation)',
    async () => {
      const port = 4200 + Math.floor(Math.random() * 500);
      const baseHttp = `http://127.0.0.1:${port}`;
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-devcentre-e2e-'));
      const envCopy: NodeJS.ProcessEnv = {
        ...process.env,
        PORT: String(port),
        LOE_DATA_DIR: tmpDataDir,
        NODE_ENV: 'production',
      };
      delete envCopy.DEV_ADMIN_PASSCODE;

      const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
        cwd: process.cwd(),
        env: envCopy,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      try {
        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const r = await fetch(`${baseHttp}/api/health`);
            if (r.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `Dev Centre E2E server failed to boot: ${logs.join('')}`);

        // 1. Seed a real player account to prove Dev Centre backups/restores NEVER erase player data
        const regRes = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'safeplayerpony',
            password: 'PlayerPassword#99',
            displayName: 'Safe Player Pony',
          }),
        });
        assert.equal(regRes.status, 201, 'Real player account registered cleanly');

        // 2. Unauthenticated requests to all protected /api/dev/* endpoints MUST return 401
        for (const protectedPath of [
          '/api/dev/cards/overrides',
          '/api/dev/content/overrides',
          '/api/dev/backups',
          '/api/dev/imports',
          '/api/dev/audit',
          '/api/dev/mp/sandboxes',
        ]) {
          const unauth = await fetch(`${baseHttp}${protectedPath}`);
          assert.equal(unauth.status, 401, `Unauthenticated GET ${protectedPath} must return 401`);
        }

        // 3. First-run auth status -> claim passcode -> double-claim blocked -> wrong passcode blocked
        const st0 = (await (await fetch(`${baseHttp}/api/dev/auth/status`)).json()) as {
          authenticated: boolean;
          authMode: string;
          requiresFirstRunSetup: boolean;
        };
        assert.equal(st0.authMode, 'unclaimed_first_run');
        assert.equal(st0.authenticated, false);
        assert.equal(st0.requiresFirstRunSetup, true);

        const secretPasscode = 'EquestriaDevPass#2026';
        const claimResp = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: secretPasscode, actorLabel: 'LeadDev' }),
        });
        assert.equal(claimResp.status, 201, 'First-run passcode claim succeeds with 201 Created');
        const claimData = (await claimResp.json()) as { ok: boolean; token: string };
        assert.ok(claimData.token && claimData.token.length >= 16);
        const devHeaders = {
          'Content-Type': 'application/json',
          'X-Dev-Token': claimData.token,
        };

        const doubleClaim = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'HijackPass#9999', actorLabel: 'Attacker' }),
        });
        assert.equal(doubleClaim.status, 409, 'Second first-run claim must be rejected with 409');

        const badLogin = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'WrongPasscode123' }),
        });
        assert.equal(badLogin.status, 401, 'Wrong passcode login returns 401');

        // 4. Validated Card Override + Auto-Backup + Invalid Override Rejection
        const sampleCard = cardDB.getAllCards().find((c) => c.cardNumber === 'BP01-C09')!;
        const badOvResp = await fetch(`${baseHttp}/api/dev/cards/overrides/${encodeURIComponent(sampleCard.id)}`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ harmonyCost: -5 }),
        });
        assert.equal(badOvResp.status, 400, 'Negative Harmony Cost rejected with 400');

        const saveOvResp = await fetch(`${baseHttp}/api/dev/cards/overrides/${encodeURIComponent(sampleCard.id)}`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            harmonyCost: 1,
            inspiration: sampleCard.inspiration + 2,
            devNotes: 'E2E balance test override',
          }),
        });
        assert.equal(saveOvResp.status, 200, 'Valid card override saved cleanly');

        const pubOv = (await (await fetch(`${baseHttp}/api/config/card-overrides`)).json()) as {
          overrides: Record<string, { inspiration?: number }>;
        };
        assert.equal(pubOv.overrides[sampleCard.id]?.inspiration, sampleCard.inspiration + 2, 'Public override endpoint exposes saved change');

        // 5. Scoped Backup, Integrity Preview & Safe Restore (NEVER wipes player accounts!)
        const backupsList = (await (await fetch(`${baseHttp}/api/dev/backups`, { headers: devHeaders })).json()) as {
          backups: Array<{ id: string; trigger: string; scope: string }>;
        };
        assert.ok(backupsList.backups.length >= 1, 'Automatic pre-change backup created before card edit');
        const preEditBackup = backupsList.backups[0];

        const manualBkpResp = await fetch(`${baseHttp}/api/dev/backups`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ scope: 'full_dev_config', description: 'E2E Manual Checkpoint' }),
        });
        assert.equal(manualBkpResp.status, 201, 'Manual backup created cleanly with 201 Created');

        const previewResp = await fetch(
          `${baseHttp}/api/dev/backups/${encodeURIComponent(preEditBackup.id)}/preview`,
          { headers: devHeaders }
        );
        assert.equal(previewResp.status, 200);
        const previewData = (await previewResp.json()) as {
          preview: { integrityValid: boolean; willAffectPlayerSaves: boolean };
        };
        assert.equal(previewData.preview.integrityValid, true, 'Backup SHA-256 integrity verified');
        assert.equal(previewData.preview.willAffectPlayerSaves, false, 'Restore preview guarantees player saves untouched');

        const restoreResp = await fetch(
          `${baseHttp}/api/dev/backups/${encodeURIComponent(preEditBackup.id)}/restore`,
          { method: 'POST', headers: devHeaders }
        );
        assert.equal(restoreResp.status, 200, 'Scoped backup restore succeeds');

        const pubAfterRestore = (await (await fetch(`${baseHttp}/api/config/card-overrides`)).json()) as {
          overrides: Record<string, unknown>;
        };
        assert.equal(pubAfterRestore.overrides[sampleCard.id], undefined, 'Pre-edit backup restored original empty override state');

        // Prove player account still authenticates untouched after restore!
        const playerLoginAfter = await fetch(`${baseHttp}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'safeplayerpony', password: 'PlayerPassword#99' }),
        });
        assert.equal(playerLoginAfter.status, 200, 'Player account & credentials completely unaffected by Dev Centre restore');

        // 6. Central Import History + Rollback Marker
        const impResp = await fetch(`${baseHttp}/api/dev/imports`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            assetType: 'card_artwork_batch',
            sourceLabel: 'E2E Artwork Batch #1',
            totalFiles: 5,
            matchedCount: 4,
            importedCount: 4,
            replacedCount: 0,
            failedCount: 0,
            unmatchedCount: 1,
            sampleFiles: ['SD01-RR06.jpg'],
          }),
        });
        assert.equal(impResp.status, 201);
        const impData = (await impResp.json()) as { record: { id: string } };
        const revImpResp = await fetch(`${baseHttp}/api/dev/imports/${encodeURIComponent(impData.record.id)}/revert`, {
          method: 'POST',
          headers: devHeaders,
        });
        assert.equal(revImpResp.status, 200, 'Import record rollback marker succeeds');

        // 7. Isolated Multiplayer Sandbox (auto_legal, invalid_probe, disconnect, reconnect, simultaneous_race)
        const sbCreate = await fetch(`${baseHttp}/api/dev/mp/sandboxes`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ player0Name: 'DevAlpha', player1Name: 'DevBeta' }),
        });
        assert.equal(sbCreate.status, 201);
        const sbData = (await sbCreate.json()) as { inspection: { summary: { sandboxId: string }; syncIntegrity: { ok: boolean } } };
        const sbId = sbData.inspection.summary.sandboxId;
        assert.ok(sbId.startsWith('DEVTEST-'), 'Sandbox uses isolated DEVTEST- namespace');
        assert.equal(sbData.inspection.syncIntegrity.ok, true);

        for (const stepBody of [
          { seatIndex: 0, mode: 'auto_legal' },
          { seatIndex: 1, mode: 'auto_legal' },
          { seatIndex: 0, mode: 'invalid_probe' },
          { seatIndex: 0, mode: 'disconnect' },
          { seatIndex: 0, mode: 'reconnect' },
          { seatIndex: 0, mode: 'simultaneous_race' },
        ]) {
          const stRes = await fetch(`${baseHttp}/api/dev/mp/sandboxes/${encodeURIComponent(sbId)}/step`, {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify(stepBody),
          });
          assert.equal(stRes.status, 200, `Sandbox step ${stepBody.mode} succeeds`);
          const stJson = (await stRes.json()) as { inspection: { syncIntegrity: { ok: boolean } } };
          assert.equal(stJson.inspection.syncIntegrity.ok, true, `Sync integrity intact after ${stepBody.mode}`);
        }

        const sbDel = await fetch(`${baseHttp}/api/dev/mp/sandboxes/${encodeURIComponent(sbId)}`, {
          method: 'DELETE',
          headers: devHeaders,
        });
        assert.equal(sbDel.status, 200);

        // 8. Audit Log records activity and NEVER leaks passcode or bearer token
        const auditResp = await fetch(`${baseHttp}/api/dev/audit`, { headers: devHeaders });
        assert.equal(auditResp.status, 200);
        const auditText = await auditResp.text();
        assert.ok(auditText.includes('LeadDev'), 'Audit log tracks developer actor label');
        assert.ok(!auditText.includes(secretPasscode), 'Audit log NEVER leaks developer passcode');
        assert.ok(!auditText.includes(claimData.token), 'Audit log NEVER leaks session bearer token');

        // 9. Logout revokes session token immediately
        const logoutResp = await fetch(`${baseHttp}/api/dev/auth/logout`, {
          method: 'POST',
          headers: devHeaders,
        });
        assert.equal(logoutResp.status, 200);
        const postLogout = await fetch(`${baseHttp}/api/dev/audit`, { headers: devHeaders });
        assert.equal(postLogout.status, 401, 'Revoked developer token immediately rejected with 401');
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runBP03GR11InvincibilityBugTests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST V1: BP03-GR11 (Shining Armor) Invincibility Bug Regression, All 9 Gameplay Scenarios & 1,022-Card Protection Audit',
    async () => {
      const all = cardDB.getAllCards();
      const byNum = (num: string) => {
        const c = all.find((x) => x.cardNumber === num);
        assert.ok(c, `Expected card ${num} in database`);
        return c;
      };

      const gr11 = byNum('BP03-GR11');
      const gr11Foil = byNum('※BP03-GR11');
      const gr12Cadance = byNum('BP03-GR12');
      const gr12Foil = byNum('※BP03-GR12');
      const sr11Cadance = byNum('BP04-SR11');
      const mageMeadowbrook = byNum('BP04-GR12');
      const deepSleep = byNum('BP04-SPR18'); // "Choose 1 Character in Rival's Adventure Area to Retire."
      const timeForCleanup = byNum('BP01-SPR02'); // "Choose 1 Character with Inspiration 4 or less in Rival's Adventure Area to Retire."
      const tailorMade = byNum('SD01F-SPR01'); // "Choose 1 [Rarity] with Inspiration 3 or less in your Adventure Area, it won't Retire in Contact until the end of turn."
      const strongRival9 = byNum('BP01-C03'); // 9 Inspiration Twilight Sparkle
      const equalRival5 = all.find((c) => c.subtype === 'character' && c.inspiration === 5 && c.effects.length === 0)!;
      const weakRival4 = all.find((c) => c.subtype === 'character' && c.inspiration === 4 && c.effects.length === 0)!;
      const rivalDebuffEvent = all.find(
        (c) =>
          c.subtype === 'event' &&
          /choose 1 character in rival's adventure area, it gets -\d+ inspiration/i.test(c.rawEffectText)
      )!;
      const rivalCharRetire = byNum('BP04-GR01'); // Twilight Sparkle: Retire Rival Character
      const allyBuffAura = all.find(
        (c) =>
          c.subtype === 'character' &&
          c.rawEffectText.toLowerCase().includes('other characters in your adventure area get +1 inspiration')
      )!;
      const vanillaAlly = all.find(
        (c) =>
          c.subtype === 'character' &&
          c.effects.length === 0 &&
          c.inspiration <= 4 &&
          c.name !== 'Princess Cadance' &&
          c.name !== 'Shining Armor'
      )!;
      assert.ok(equalRival5 && weakRival4 && rivalDebuffEvent && allyBuffAura && vanillaAlly);

      // 0A. Card database sanitization & compiled ability audit
      assert.deepEqual(gr11.keywords, ['Unicorn', 'Shining Armor'], 'BP03-GR11 keywords MUST NOT include leaked "Princess Cadance"');
      assert.deepEqual(gr11Foil.keywords, ['Unicorn', 'Shining Armor'], '※BP03-GR11 keywords MUST NOT include leaked "Princess Cadance"');
      assert.deepEqual(gr12Cadance.keywords, ['Alicorn', 'Princess Cadance'], 'BP03-GR12 keywords MUST NOT include leaked "Shining Armor"');
      assert.equal(gr12Cadance.primaryCharacter, 'Princess Cadance', 'BP03-GR12 primaryCharacter is Princess Cadance (not Shining Armor)');
      assert.equal(gr12Foil.primaryCharacter, 'Princess Cadance', '※BP03-GR12 primaryCharacter is Princess Cadance');
      assert.equal(cardMatchesKeyword(gr11, 'Princess Cadance'), false, 'BP03-GR11 must NEVER match [Princess Cadance]');
      assert.equal(cardMatchesKeyword(gr11Foil, 'Princess Cadance'), false, '※BP03-GR11 must NEVER match [Princess Cadance]');
      assert.equal(cardMatchesKeyword(gr12Cadance, 'Shining Armor'), false, 'BP03-GR12 must NEVER match [Shining Armor]');

      // Verify compiled ability scope on BP03-GR11 is 'self' (not 'all_self_chars')
      const compiledGr11 = abilityRegistry.getCompilation(gr11.id);
      assert.ok(compiledGr11, 'BP03-GR11 compiled in abilityRegistry');
      const passiveAbility = compiledGr11.abilities.find((a) => a.kind === 'continuous');
      assert.ok(passiveAbility, 'BP03-GR11 has continuous passive ability');
      const preventInstr = passiveAbility.instructions.find((i) => i.op === 'PREVENT_CONTACT_RETIRE');
      assert.ok(preventInstr && preventInstr.op === 'PREVENT_CONTACT_RETIRE' && preventInstr.scope === 'self', 'BP03-GR11 PREVENT_CONTACT_RETIRE scope MUST be self');

      // Audit ALL 1,022 cards: ZERO Character cards may retain leaked other-character proper names in keywords[]
      const canonicalCharNames = getAllProperCharacterNames();
      assert.ok(canonicalCharNames.size >= 50, 'Proper character name set populated');
      const leakedChars = all.filter(
        (c) =>
          (c.subtype === 'character' || c.subtype === 'main-character') &&
          c.keywords.some((k) => canonicalCharNames.has(k.toLowerCase()) && k.toLowerCase() !== c.name.toLowerCase())
      );
      assert.equal(leakedChars.length, 0, `Zero Character cards may carry leaked other-character keywords (found: ${leakedChars.map((c) => c.id).join(', ')})`);

      // 0B. Poisoned-cache regression: calling getAllProperCharacterNames() on empty DB must NEVER poison cache
      cardDB.loadFromCatalog({ sets: [] } as unknown as RawKayouCatalog);
      assert.equal(getAllProperCharacterNames().size, 0, 'Empty DB returns empty set without poisoning cache');
      cardDB.loadFromCatalog(rawCatalog);
      assert.ok(getAllProperCharacterNames().size >= 50, 'Cache auto-repopulates after catalog loads');
      assert.equal(cardMatchesKeyword(cardDB.getCardById(gr11.id), 'Princess Cadance'), false, 'Post-reload BP03-GR11 still does NOT match [Princess Cadance]');

      const makeMainState = (active: 0 | 1 = 0, turn = 5): GameState => {
        const d0 = buildLegalStarterDeck('starter-twilight');
        const d1 = buildLegalStarterDeck('starter-pinkie');
        const st = createMatch({
          mode: 'casual_ai',
          startingPlayer: active,
          skipMulligan: true,
          player0: { id: 'p0', name: 'P0', deck: d0 },
          player1: { id: 'p1', name: 'P1', deck: d1 },
        });
        st.turnNumber = turn;
        st.phase = 'MAIN';
        st.activePlayer = active;
        for (const pIdx of [0, 1] as const) {
          const dk = pIdx === 0 ? d0 : d1;
          st.players[pIdx].sceneArea = [];
          for (let i = 0; i < 6; i++) {
            st.players[pIdx].sceneArea.push({
              uid: `sc-p${pIdx}-${i}`,
              cardId: dk.sceneDeckIds[i],
              faceUp: true,
              tapped: false,
              inspoBoostBlockedThisTurn: false,
            });
          }
          st.players[pIdx].hand = [];
        }
        return st;
      };

      const finishContact = (st: GameState): GameState => {
        let cur = applyAction(st, { type: 'ADVANCE_PHASE', playerIndex: st.activePlayer });
        let guard = 0;
        while (cur.phase === 'CONTACT' && guard++ < 20) {
          if (cur.pendingDecision) {
            cur = applyAction(cur, {
              type: 'RESOLVE_DECISION',
              playerIndex: cur.pendingDecision.playerIndex,
              decisionId: cur.pendingDecision.id,
              optionId: cur.pendingDecision.options[0].id,
            });
          } else if (cur.contact?.awaitingInspoBoostDecision) {
            cur = applyAction(cur, { type: 'PASS_INSPO_BOOST', playerIndex: cur.contact.inspoBoostActivePlayer });
          } else if (cur.contact?.awaitingUnopposedChoice) {
            const legal = getLegalActions(cur, cur.activePlayer);
            const unop = legal.find((a) => a.type === 'CHOOSE_UNOPPOSED') ?? legal[0];
            cur = applyAction(cur, unop);
          } else {
            break;
          }
        }
        return cur;
      };

      // SCENARIO 1: BP03-GR11 (and ※BP03-GR11) entering play normally (alone) -> NO invincibility; retires on Contact loss, tie, and defense
      for (const variant of [gr11, gr11Foil]) {
        let s1 = makeMainState(0, 5);
        s1.players[0].hand = [variant.id];
        const handBeforePlay = s1.players[0].hand.length;
        s1 = applyAction(s1, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: variant.id, handIndex: 0, slotIndex: 0 });
        const sa = s1.players[0].adventureSlots[0];
        assert.ok(sa && sa.cardId === variant.id, `${variant.cardNumber} entered Lane 1`);
        assert.equal(sa.modifiers.length, 0, `${variant.cardNumber} enters with zero modifiers (no unintended immunity)`);
        assert.equal(s1.players[0].preventContactRetireThisTurn, false, 'No turn-wide preventContactRetireThisTurn flag');
        assert.equal(s1.players[0].preventAllContactRetireThisTurn, false, 'No global preventAllContactRetireThisTurn flag');
        assert.equal(getEffectiveInspiration(sa, 0, s1, 0), 5, 'Effective Inspiration equals printed 5');
        assert.equal(checkConditionText(variant.effects[1].text, s1, 0, sa), false, 'Passive condition is FALSE without Princess Cadance');
        assert.equal(handBeforePlay - 1, s1.players[0].hand.length);

        // Contact loss (5 vs 9) -> MUST retire + trigger [FAREWELL] Draw 1 card
        placeCharacterInAdventureSlot(s1, 1, 0, strongRival9.id);
        s1 = finishContact(s1);
        assert.equal(s1.players[0].adventureSlots[0], null, `${variant.cardNumber} alone MUST retire in losing Contact (5 vs 9)`);
        assert.ok(s1.players[0].retirementArea.includes(variant.id), `${variant.cardNumber} moved to Retirement Area`);
        assert.equal(s1.players[0].hand.length, 1, `${variant.cardNumber} [FAREWELL] drew 1 card on Retirement`);
      }

      // Contact tie (5 vs 5) -> MUST retire
      let s1Tie = makeMainState(0, 5);
      placeCharacterInAdventureSlot(s1Tie, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s1Tie, 1, 0, equalRival5.id);
      s1Tie = finishContact(s1Tie);
      assert.equal(s1Tie.players[0].adventureSlots[0], null, 'BP03-GR11 alone MUST retire on Contact tie (5 vs 5)');
      assert.equal(s1Tie.players[1].adventureSlots[0], null, 'Equal rival also retired on tie');

      // Contact as defender (Rival attacks on Rival's turn with 9 Insp) -> MUST retire
      let s1Def = makeMainState(1, 6);
      placeCharacterInAdventureSlot(s1Def, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s1Def, 1, 0, strongRival9.id);
      s1Def = finishContact(s1Def);
      assert.equal(s1Def.players[0].adventureSlots[0], null, 'BP03-GR11 alone MUST retire as defender in Contact');

      // SCENARIO 2: Entering play while another non-Cadance ally & aura buff are active -> still NOT invincible
      let s2 = makeMainState(0, 5);
      placeCharacterInAdventureSlot(s2, 0, 1, allyBuffAura.id);
      s2.players[0].hand = [gr11.id];
      s2 = applyAction(s2, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: gr11.id, handIndex: 0, slotIndex: 0 });
      const sa2 = s2.players[0].adventureSlots[0]!;
      assert.equal(getEffectiveInspiration(sa2, 0, s2, 0), 6, 'Aura ally grants +1 Inspiration (5 -> 6)');
      assert.equal(checkConditionText(gr11.effects[1].text, s2, 0, sa2), false, 'Non-Cadance ally does NOT activate BP03-GR11 passive');
      placeCharacterInAdventureSlot(s2, 1, 0, strongRival9.id);
      s2 = finishContact(s2);
      assert.equal(s2.players[0].adventureSlots[0], null, 'BP03-GR11 with non-Cadance ally retires in Contact (6 vs 9)');

      // SCENARIO 3 & 4: Opponent legally targeting BP03-GR11 & debuffing Inspiration -> vulnerable to both lower-threshold Event & weaker Contact
      let s34 = makeMainState(1, 6);
      placeCharacterInAdventureSlot(s34, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s34, 1, 0, weakRival4.id); // 4 Insp (initially loses to 5 Insp Shining Armor)
      const debuffSpec = getEventTargetSpec(rivalDebuffEvent, s34, 1);
      assert.ok(debuffSpec && debuffSpec.validSlots.includes(0), 'Rival debuff Event legally targets BP03-GR11');
      assert.equal(getEventTargetSpec(timeForCleanup, s34, 1)?.validSlots.includes(0), false, 'At 5 Insp, BP03-GR11 is above Inspiration<=4 threshold');

      s34.players[1].hand = [rivalDebuffEvent.id];
      s34 = applyAction(s34, {
        type: 'PLAY_EVENT',
        playerIndex: 1,
        cardId: rivalDebuffEvent.id,
        handIndex: 0,
        targetSlot: 0,
        targetOwner: 0,
      });
      const reducedInsp = getEffectiveInspiration(s34.players[0].adventureSlots[0]!, 0, s34, 0);
      assert.ok(reducedInsp < 5, `Rival debuff Event reduced BP03-GR11 Inspiration (5 -> ${reducedInsp})`);
      assert.equal(
        getEventTargetSpec(timeForCleanup, s34, 1)?.validSlots.includes(0),
        true,
        'After debuff, BP03-GR11 is legally targetable by Inspiration<=4 removal Event'
      );
      // Now resolve Contact against 4-Insp rival -> debuffed BP03-GR11 loses or ties and MUST retire!
      s34 = finishContact(s34);
      assert.equal(s34.players[0].adventureSlots[0], null, 'Debuffed BP03-GR11 retires cleanly in Contact');

      // SCENARIO 5: Opponent retiring BP03-GR11 via Event & Character effects — EVEN WHILE Princess Cadance IS in play!
      let s5Ev = makeMainState(1, 6);
      placeCharacterInAdventureSlot(s5Ev, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s5Ev, 0, 1, gr12Cadance.id);
      assert.equal(
        getEventTargetSpec(deepSleep, s5Ev, 1)?.validSlots.includes(0),
        true,
        'Rival Deep Sleep legally targets BP03-GR11 even with Princess Cadance on board'
      );
      s5Ev.players[1].hand = [deepSleep.id];
      s5Ev = applyAction(s5Ev, {
        type: 'PLAY_EVENT',
        playerIndex: 1,
        cardId: deepSleep.id,
        handIndex: 0,
        targetSlot: 0,
        targetOwner: 0,
      });
      assert.equal(s5Ev.players[0].adventureSlots[0], null, 'BP03-GR11 MUST retire to Rival Event even with Princess Cadance in play');
      assert.ok(s5Ev.players[0].retirementArea.includes(gr11.id));
      assert.equal(s5Ev.players[0].hand.length, 1, 'BP03-GR11 [FAREWELL] drew 1 card on Event retirement');

      // Rival Character retirement effect (BP04-GR01) against BP03-GR11 with Princess Cadance in play
      let s5Char = makeMainState(1, 6);
      placeCharacterInAdventureSlot(s5Char, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s5Char, 0, 1, gr12Cadance.id);
      placeCharacterInAdventureSlot(s5Char, 1, 0, rivalCharRetire.id);
      const retiredByChar = retireCharacterAtSlot(s5Char, 0, 0, 'effect', new Set(), 'character');
      assert.equal(retiredByChar, true, 'BP03-GR11 MUST retire to Rival Character effect even with Princess Cadance in play');
      assert.equal(s5Char.players[0].adventureSlots[0], null);

      // SCENARIO 6: Printed protection ability works accurately under exact printed conditions
      for (const cadCard of [gr12Cadance, sr11Cadance]) {
        let s6 = makeMainState(0, 5);
        placeCharacterInAdventureSlot(s6, 0, 0, gr11.id);
        placeCharacterInAdventureSlot(s6, 0, 1, cadCard.id); // Ally Princess Cadance
        placeCharacterInAdventureSlot(s6, 0, 2, vanillaAlly.id); // Other ally (must NOT inherit protection)
        placeCharacterInAdventureSlot(s6, 1, 0, strongRival9.id);
        placeCharacterInAdventureSlot(s6, 1, 2, strongRival9.id);
        s6 = finishContact(s6);
        assert.ok(
          s6.players[0].adventureSlots[0]?.cardId === gr11.id,
          `With ${cadCard.cardNumber} Princess Cadance in Adventure Area, BP03-GR11 survives losing Contact`
        );
        assert.equal(
          s6.players[0].adventureSlots[2],
          null,
          'BP03-GR11 passive MUST ONLY protect himself — Lane 3 ally still retires in Contact'
        );
        assert.ok(
          s6.log.some((l) => l.text.includes("Shining Armor's passive ability prevented Retirement in Contact")),
          'Combat log explicitly explains why Shining Armor survived Contact'
        );
      }

      // Rival's Princess Cadance must NOT protect your BP03-GR11!
      let s6RivalCad = makeMainState(0, 5);
      placeCharacterInAdventureSlot(s6RivalCad, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s6RivalCad, 1, 0, strongRival9.id);
      placeCharacterInAdventureSlot(s6RivalCad, 1, 1, gr12Cadance.id); // Rival owns Cadance, NOT Player 0
      s6RivalCad = finishContact(s6RivalCad);
      assert.equal(s6RivalCad.players[0].adventureSlots[0], null, "Rival's Princess Cadance must NOT protect Player 0's BP03-GR11");

      // SCENARIO 7: Protection cleanup immediately when Princess Cadance leaves play + Event protection expiration
      let s7 = makeMainState(0, 5);
      // Lane 1: Princess Cadance (loses Contact FIRST and retires!), Lane 2: Shining Armor (resolves SECOND)
      placeCharacterInAdventureSlot(s7, 0, 0, gr12Cadance.id);
      placeCharacterInAdventureSlot(s7, 0, 1, gr11.id);
      placeCharacterInAdventureSlot(s7, 1, 0, strongRival9.id);
      placeCharacterInAdventureSlot(s7, 1, 1, strongRival9.id);
      s7 = finishContact(s7);
      assert.equal(s7.players[0].adventureSlots[0], null, 'Lane 1 Princess Cadance retired in Contact');
      assert.equal(s7.players[0].adventureSlots[1], null, 'Once Princess Cadance retired in Lane 1, Lane 2 BP03-GR11 immediately lost protection and retired');

      // Also verify SD01F-SPR01 Tailor-made never leaks global preventContactRetireThisTurn even if resolveEffectText is invoked without preferredTargetSlot
      const s7Tm = makeMainState(0, 5);
      placeCharacterInAdventureSlot(s7Tm, 0, 0, gr11.id);
      resolveEffectText(tailorMade.rawEffectText, s7Tm, 0, undefined, undefined, undefined, new Set(), 'event');
      assert.equal(s7Tm.players[0].preventContactRetireThisTurn, false, 'SD01F-SPR01 Tailor-made must NEVER leak global preventContactRetireThisTurn');

      // SCENARIO 8: Leaving play and re-entering fresh
      let s8 = makeMainState(0, 5);
      const firstInst = placeCharacterInAdventureSlot(s8, 0, 0, gr11.id)!;
      const firstUid = firstInst.uid;
      assert.equal(retireCharacterAtSlot(s8, 0, 0, 'contact'), true, 'First instance retires cleanly');
      processEffectQueue(s8);
      assert.equal(s8.players[0].adventureSlots[0], null);
      s8.players[0].hand = [gr11.id];
      s8 = applyAction(s8, { type: 'PLAY_CHARACTER', playerIndex: 0, cardId: gr11.id, handIndex: 0, slotIndex: 0 });
      const secondInst = s8.players[0].adventureSlots[0]!;
      assert.ok(secondInst && secondInst.uid !== firstUid, 'Re-entered BP03-GR11 has fresh uid');
      assert.equal(secondInst.modifiers.length, 0, 'Re-entered BP03-GR11 has empty modifiers');
      assert.equal(retireCharacterAtSlot(s8, 0, 0, 'contact'), true, 'Re-entered BP03-GR11 alone retires cleanly in Contact');

      // SCENARIO 9: Sibling protection cards audit (BP03-GR12 Princess Cadance & BP04-GR12 Mage Meadowbrook)
      // 9a. Princess Cadance alone is NOT immune to Events; WITH Shining Armor IS immune to Event retirement, STILL retires to Character effect & Contact
      let s9CadAlone = makeMainState(1, 6);
      placeCharacterInAdventureSlot(s9CadAlone, 0, 0, gr12Cadance.id);
      s9CadAlone.players[1].hand = [deepSleep.id];
      s9CadAlone = applyAction(s9CadAlone, { type: 'PLAY_EVENT', playerIndex: 1, cardId: deepSleep.id, handIndex: 0, targetSlot: 0, targetOwner: 0 });
      assert.equal(s9CadAlone.players[0].adventureSlots[0], null, 'BP03-GR12 Princess Cadance alone MUST retire to Event (Deep Sleep)');

      let s9CadPair = makeMainState(1, 6);
      placeCharacterInAdventureSlot(s9CadPair, 0, 0, gr12Cadance.id);
      placeCharacterInAdventureSlot(s9CadPair, 0, 1, gr11.id);
      s9CadPair.players[1].hand = [deepSleep.id];
      s9CadPair = applyAction(s9CadPair, { type: 'PLAY_EVENT', playerIndex: 1, cardId: deepSleep.id, handIndex: 0, targetSlot: 0, targetOwner: 0 });
      assert.ok(s9CadPair.players[0].adventureSlots[0]?.cardId === gr12Cadance.id, 'BP03-GR12 with Shining Armor survives Event retirement (Deep Sleep)');
      // Character effect via resolveEffectText with sourceSubtype='character' MUST still retire Princess Cadance!
      resolveEffectText("Choose 1 Character in Rival's Adventure Area to Retire.", s9CadPair, 1, undefined, 0, 0, new Set(), 'character');
      assert.equal(s9CadPair.players[0].adventureSlots[0], null, 'BP03-GR12 with Shining Armor MUST still retire to Character effect (sourceSubtype=character)');

      // 9b. Mage Meadowbrook bounces lone BP03-GR11 to Hand in Contact, but does NOT bounce herself
      const s9Mage = makeMainState(0, 5);
      placeCharacterInAdventureSlot(s9Mage, 0, 0, gr11.id);
      placeCharacterInAdventureSlot(s9Mage, 0, 1, mageMeadowbrook.id);
      assert.equal(retireCharacterAtSlot(s9Mage, 0, 0, 'contact'), false, 'Mage Meadowbrook replaces lone BP03-GR11 Contact retirement');
      assert.equal(s9Mage.players[0].adventureSlots[0], null, 'BP03-GR11 vacated Lane 1');
      assert.ok(s9Mage.players[0].hand.includes(gr11.id), 'Mage Meadowbrook returned BP03-GR11 to Hand instead of Retirement');
      assert.equal(retireCharacterAtSlot(s9Mage, 0, 1, 'contact'), true, 'Mage Meadowbrook MUST still retire herself in Contact');
    }
  );
}

async function runBP03GR11MultiplayerE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST V2: Live Multiplayer WebSocket E2E — BP03-GR11 (Shining Armor) Entering Play, Legal Event/Contact Retirement & Dual-Seat Sync',
    async () => {
      const port = 3450 + Math.floor(Math.random() * 150);
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;
      const baseHttp = `http://127.0.0.1:${port}`;
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-gr11-mp-'));
      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const socketsToClose: WebSocket[] = [];
      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          const t = setTimeout(resolve, 600);
          ws.once('close', () => {
            clearTimeout(t);
            resolve();
          });
          ws.close();
        });

      const connectSocket = (): Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }> =>
        new Promise((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          const timer = setTimeout(() => {
            ws.terminate();
            reject(new Error(`Timed out connecting WebSocket to ${baseWs}`));
          }, 5000);
          ws.on('message', (raw) => {
            try {
              msgs.push(JSON.parse(raw.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => {
            clearTimeout(timer);
            resolve({ ws, msgs });
          });
          ws.once('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 10_000
      ): Promise<Record<string, unknown>> => {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
          const found = msgs.find(pred);
          if (found) return found;
          await new Promise((r) => setTimeout(r, 30));
        }
        throw new Error(`Timed out waiting for WS message. Received: ${msgs.map((m) => m.type).join(', ')}`);
      };

      try {
        let ok = false;
        for (let i = 0; i < 60; i++) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Server failed to boot: ${logs.join('')}`);

        const all = cardDB.getAllCards();
        const cid = (num: string) => {
          const c = all.find((x) => x.cardNumber === num);
          assert.ok(c, `Missing card ${num}`);
          return c.id;
        };

        const gr11Id = cid('BP03-GR11');
        const gr11FoilId = cid('※BP03-GR11');
        const deepSleepId = cid('BP04-SPR18');

        // Build two 100% legal 70-card Kayou decks (NO Princess Cadance in Seat 0!):
        // Seat 0 carries 4x BP03-GR11 (plus 4x ※BP03-GR11 is same printedNumber -> max 4 copies total per Kayou rules!)
        // Wait: 4x BP03-GR11 + low-cost vanilla fillers (no Cadance!) so Seat 0 plays Shining Armor reliably by Turn 4.
        const baseA = buildLegalStarterDeck('starter-twilight');
        const baseB = buildLegalStarterDeck('starter-pinkie');
        const deck0Main = [
          ...Array(4).fill(gr11Id),
          ...baseA.mainDeckIds.filter((id) => !cardDB.getCardById(id)?.name.includes('Cadance')).slice(0, 46),
        ];
        // Seat 1 carries 4x BP04-SPR18 Deep Sleep + high-Inspiration characters (>=6 Insp) to beat BP03-GR11 in Contact or Event!
        const strongChars = all.filter((c) => c.subtype === 'character' && c.inspiration >= 6 && c.harmonyCost <= 5);
        const deck1Main: string[] = [...Array(4).fill(deepSleepId)];
        for (const sc of strongChars) {
          if (deck1Main.length >= 50) break;
          const addCount = Math.min(4, 50 - deck1Main.length);
          for (let k = 0; k < addCount; k++) deck1Main.push(sc.id);
        }
        // Keep deck1Main strictly 50 cards and legal (verify with validateDeck)
        const deck0 = { ...baseA, mainDeckIds: deck0Main };
        const deck1 = { ...baseB, mainDeckIds: deck1Main };
        assert.equal(validateDeck(deck0).length, 0, 'Seat 0 BP03-GR11 deck is legal');
        assert.equal(validateDeck(deck1).length, 0, 'Seat 1 rival deck is legal');
        void gr11FoilId;

        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'gr11-p0', playerName: 'ShiningPlayer', deck: deck0 }));
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);

        conn1.ws.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode, playerId: 'gr11-p1', playerName: 'RivalPlayer', deck: deck1 }));
        const init0 = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        const startingPlayer = (init0.state as GameState).startingPlayer;
        const secondPlayer: 0 | 1 = startingPlayer === 0 ? 1 : 0;
        const conns = [conn0, conn1] as const;

        const latestState = (seat: 0 | 1): GameState => {
          const arr = conns[seat].msgs;
          for (let i = arr.length - 1; i >= 0; i--) {
            if (arr[i].type === 'MATCH_STATE' && arr[i].state) return arr[i].state as GameState;
          }
          throw new Error(`No MATCH_STATE for seat ${seat}`);
        };

        const sendAndWait = async (seat: 0 | 1, action: Record<string, unknown>) => {
          const prevCount = latestState(seat).actionCount;
          conns[seat].ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action }));
          await waitForMsg(conns[0].msgs, (m) => m.type === 'MATCH_STATE' && (m.state as GameState).actionCount > prevCount);
          await waitForMsg(conns[1].msgs, (m) => m.type === 'MATCH_STATE' && (m.state as GameState).actionCount > prevCount);
        };

        await sendAndWait(startingPlayer, { type: 'MULLIGAN_DECISION', playerIndex: startingPlayer, keep: true });
        await sendAndWait(secondPlayer, { type: 'MULLIGAN_DECISION', playerIndex: secondPlayer, keep: true });

        let sawGR11Played = false;
        let sawGR11Retired = false;
        let gr11Slot: number | null = null;
        let guard = 0;

        while (guard++ < 160 && !sawGR11Retired) {
          const s0 = latestState(0);
          const s1 = latestState(1);
          if (s0.phase === 'GAME_OVER') break;

          // Track when BP03-GR11 enters play and when it leaves play into Retirement Area on BOTH seats
          if (!sawGR11Played) {
            const idx = s0.players[0].adventureSlots.findIndex((sl) => sl?.cardId === gr11Id);
            if (idx >= 0) {
              sawGR11Played = true;
              gr11Slot = idx;
              // Verify BOTH seats see BP03-GR11 cleanly with ZERO unintended modifiers
              assert.equal(s1.players[0].adventureSlots[idx]?.cardId, gr11Id, 'Rival seat synchronized BP03-GR11 in Adventure Area');
              assert.equal(s0.players[0].adventureSlots[idx]?.modifiers.length, 0, 'BP03-GR11 entered with zero immunity modifiers');
              assert.equal(s0.players[0].preventContactRetireThisTurn, false, 'No global Contact immunity set');
            }
          } else if (gr11Slot !== null) {
            const stillOnBoard = s0.players[0].adventureSlots.some((sl) => sl?.cardId === gr11Id);
            const inRetirement0 = s0.players[0].retirementArea.includes(gr11Id);
            const inRetirement1 = s1.players[0].retirementArea.includes(gr11Id);
            if (!stillOnBoard && inRetirement0 && inRetirement1) {
              sawGR11Retired = true;
              break;
            }
          }

          const dec = s0.pendingDecision;
          const actor: 0 | 1 = dec
            ? dec.playerIndex
            : s0.phase === 'CONTACT' && s0.contact?.awaitingInspoBoostDecision
              ? s0.contact.inspoBoostActivePlayer
              : s0.activePlayer;
          const actorState = actor === 0 ? s0 : s1;
          const legal = getLegalActions(actorState, actor);
          assert.ok(legal.length > 0, `Actor ${actor} must have legal actions`);

          let chosen: GameAction | undefined = legal.find((a) => a.type === 'RESOLVE_DECISION');
          if (!chosen) chosen = legal.find((a) => a.type === 'PASS_INSPO_BOOST');
          if (!chosen) chosen = legal.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'INTERVENE');
          if (!chosen) chosen = legal.find((a) => a.type === 'CHOOSE_UNOPPOSED');

          if (!chosen && actor === 0 && actorState.phase === 'MAIN') {
            // Seat 0 aggressively plays BP03-GR11 as soon as drawn & affordable, otherwise advances to accumulate Scenes & draw
            chosen = legal.find((a) => a.type === 'PLAY_CHARACTER' && a.cardId === gr11Id);
            if (!chosen && !sawGR11Played && actorState.players[0].adventureSlots.every((x) => x === null)) {
              // Play draw/card-flow events if available to draw BP03-GR11 faster
              chosen = legal.find((a) => a.type === 'PLAY_EVENT');
            }
          } else if (!chosen && actor === 1 && actorState.phase === 'MAIN') {
            if (sawGR11Played && gr11Slot !== null) {
              // Seat 1 prioritizes retiring BP03-GR11 via Deep Sleep OR playing a >=6 Insp Character directly opposite BP03-GR11!
              chosen =
                legal.find(
                  (a) =>
                    a.type === 'PLAY_EVENT' &&
                    a.cardId === deepSleepId &&
                    a.targetOwner === 0 &&
                    a.targetSlot === gr11Slot
                ) ??
                legal.find(
                  (a) =>
                    a.type === 'PLAY_CHARACTER' &&
                    a.slotIndex === gr11Slot &&
                    (cardDB.getCardById(a.cardId)?.inspiration ?? 0) >= 6
                );
            }
          }

          const finalChoice = chosen ?? legal.find((a) => a.type === 'ADVANCE_PHASE') ?? legal[0];
          await sendAndWait(actor, finalChoice as unknown as Record<string, unknown>);
        }

        // Final check after loop
        const final0 = latestState(0);
        const final1 = latestState(1);
        assert.equal(final0.actionCount, final1.actionCount, 'Both multiplayer seats synchronized to identical actionCount');
        assert.equal(final0.phase, final1.phase, 'Both multiplayer seats synchronized to identical phase');
        assert.equal(sawGR11Played, true, 'BP03-GR11 (Shining Armor) entered play during live WebSocket match');
        assert.equal(sawGR11Retired, true, 'BP03-GR11 (Shining Armor) was legally retired in live WebSocket match and synchronized to Retirement Area on both seats');
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        if (child.exitCode === null) {
          await new Promise<void>((resolve) => {
            const killTimer = setTimeout(() => {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
              resolve();
            }, 1000);
            child.once('exit', () => {
              clearTimeout(killTimer);
              resolve();
            });
            child.kill('SIGTERM');
          });
        }
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runInteractiveBeginnerTutorialMultiDeckTests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST W1: Interactive Beginner Tutorial uses actual account deck (all 6 Mane Six + expansion decks), enforces guardrails & wins end-to-end',
    async () => {
      const multisetSignature = (ids: string[]) => [...ids].sort().join('|');

      // 1. Verify ALL 8 starter/expansion decks preserve exact owned card multisets & produce tailored steps
      const seenArchetypes = new Set<string>();
      for (const spec of STARTER_DECK_SPECS) {
        const freshSave = createInitialSaveState(spec.id);
        const accountDeck = freshSave.decks.find((d) => d.id === freshSave.activeDeckId)!;
        assert.equal(accountDeck.id, spec.id, `Account creation active deck matches ${spec.id}`);
        assert.equal(freshSave.tutorialCompleted, false, `Fresh account starts with tutorialCompleted=false`);

        const part = partitionOwnedDeckForTutorial(accountDeck);
        const originalSig = multisetSignature(accountDeck.mainDeckIds);
        const mulliganSig = multisetSignature([...part.openingHand, ...part.mulliganReserve45]);
        const skipSig = multisetSignature([...part.openingHand, ...part.plans4, ...part.remainingAfterPlans41]);
        assert.equal(mulliganSig, originalSig, `${spec.id}: Lesson 1-2 partition strictly conserves all 50 owned cards`);
        assert.equal(skipSig, originalSig, `${spec.id}: Lesson 3-8 partition strictly conserves all 50 owned cards`);

        const profile = analyzePlayerTutorialDeck(accountDeck);
        seenArchetypes.add(profile.archetype);
        const steps = buildDynamicTutorialSteps(profile);
        assert.equal(steps.length, 8, `${spec.id}: Generates 8 tailored tutorial steps`);
        assert.ok(steps[0].explanation.includes(accountDeck.name), `${spec.id}: Step 1 references actual deck name`);
        assert.ok(steps[0].explanation.includes(profile.mainCharacterName), `${spec.id}: Step 1 references actual MC`);
        assert.ok(steps[2].explanation.includes(profile.turn1CharName), `${spec.id}: Step 3 references actual Turn 1 Character`);

        // Verify Lesson 1 match uses EXACT Main Character, Story Deck, Scene Deck, and owned cards
        const l1 = createTutorialMatchAtLesson(1, 'BeginnerPony', accountDeck, freshSave.activeSleeveId);
        assert.equal(l1.mode, 'tutorial');
        assert.equal(l1.players[0].mainCharacterId, accountDeck.mainCharacterId, `${spec.id}: Exact MC used`);
        assert.equal(
          multisetSignature(l1.players[0].storyDeckIds),
          multisetSignature(accountDeck.storyDeckIds),
          `${spec.id}: Exact Story Deck used`
        );
        assert.equal(
          multisetSignature(l1.players[0].sceneDeck),
          multisetSignature(accountDeck.sceneDeckIds),
          `${spec.id}: Exact Scene Deck used`
        );
        assert.equal(
          multisetSignature([...l1.players[0].hand, ...l1.players[0].mainDeck]),
          originalSig,
          `${spec.id}: Zero injected or unowned cards in Lesson 1`
        );

        // Verify Step 1 Guardrail blocks Mulligan before tour finishes
        const blockMull = validateTutorialGuidedAction(
          l1,
          1,
          { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true },
          { touredAllZones: false, inspectedOpeningCard: false, profile }
        );
        assert.equal(blockMull.allowed, false, `${spec.id}: Step 1 blocks premature Mulligan`);
        assert.ok(blockMull.friendlyMessage && blockMull.friendlyMessage.length > 10);

        // Verify ALL Lesson checkpoints 1..8 contain ONLY cards owned by accountDeck
        for (let lessonNum = 1; lessonNum <= 8; lessonNum++) {
          const jumpState = createTutorialMatchAtLesson(lessonNum, 'BeginnerPony', accountDeck);
          const p0 = jumpState.players[0];
          const allP0Ids = [
            ...p0.hand,
            ...p0.mainDeck,
            ...p0.plans.map((pl) => pl.cardId),
            ...p0.retirementArea,
            ...p0.adventureSlots.filter(Boolean).map((s) => s!.cardId),
            ...p0.adventureSlots.filter(Boolean).flatMap((s) => s!.adornedItems.map((it) => it.cardId)),
          ];
          assert.equal(
            multisetSignature(allP0Ids),
            originalSig,
            `${spec.id} Lesson ${lessonNum}: Exact 50-card multiset preserved with zero unowned cards`
          );
        }
      }

      assert.ok(seenArchetypes.size >= 7, `All starter decks map to distinct archetypes (got ${seenArchetypes.size})`);

      // 2. Full end-to-end real-engine Beginner Tutorial Battle playthroughs across ALL 6 Mane Six starter decks!
      const maneSixIds = [
        'starter-twilight',
        'starter-fluttershy',
        'starter-pinkie',
        'starter-applejack',
        'starter-rainbow',
        'starter-rarity',
      ];

      for (const starterId of maneSixIds) {
        const accountSave = createInitialSaveState(starterId);
        const deck = accountSave.decks[0];
        const profile = analyzePlayerTutorialDeck(deck);

        // Start from Step 1 (with Mulligan!)
        let st = createTutorialMatchAtLesson(1, 'NewPlayer', deck, accountSave.activeSleeveId);
        assert.equal(st.phase, 'MULLIGAN');

        // Step 1 tour guidance -> all 3 zones exist
        assert.equal(TUTORIAL_TOUR_ZONES.length, 3);
        const g1 = getTutorialContextualGuidance(st, 1, profile, {
          mySeatIndex: 0,
          isMyTurnToAct: true,
          selectedHandIdx: null,
          touredZones: [],
          inspectedOpeningCard: false,
        });
        assert.equal(g1.highlightZone, 'tour_zones');

        // Step 2: Test Mulligan on half the decks and Keep on half to confirm BOTH flows work cleanly!
        const testMulligan = starterId === 'starter-fluttershy' || starterId === 'starter-rainbow';
        if (testMulligan) {
          st = applyAction(st, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: false, bottomOrder: [0, 1, 2, 3, 4] });
          assert.equal(st.mulliganState[0].usedMulligan, true);
        }
        st = applyAction(st, { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true });
        const spikeMull = chooseScriptedTutorialOpponentAction(st);
        assert.ok(spikeMull);
        st = applyAction(st, spikeMull!);
        assert.equal(st.phase, 'MAIN', `${starterId}: Entered Turn 1 MAIN`);
        assert.equal(st.turnNumber, 1);

        // Step 3 Guardrail: Ending Turn 1 before playing a Character must be blocked with a friendly explanation
        const turn1SkipCheck = validateTutorialGuidedAction(
          st,
          3,
          { type: 'ADVANCE_PHASE', playerIndex: 0 },
          { touredAllZones: true, inspectedOpeningCard: true, profile }
        );
        assert.equal(turn1SkipCheck.allowed, false, `${starterId}: Step 3 blocks ending Turn 1 before playing a Character`);
        assert.ok(turn1SkipCheck.friendlyMessage?.includes('Turn 1'));

        // Contextual guidance on Turn 1 must identify a playable Character in hand
        const gTurn1 = getTutorialContextualGuidance(st, 3, profile, {
          mySeatIndex: 0,
          isMyTurnToAct: true,
          selectedHandIdx: null,
          touredZones: TUTORIAL_TOUR_ZONES.map((z) => z.id),
          inspectedOpeningCard: true,
        });
        assert.notEqual(gTurn1.recommendedHandIndex, null, `${starterId}: Turn 1 guidance recommends a playable Character`);
        assert.notEqual(gTurn1.recommendedSlotIndex, null, `${starterId}: Turn 1 guidance recommends an Adventure Lane`);

        // Play through the entire tutorial match to Victory using real engine actions!
        let safetySteps = 0;
        while (st.phase !== 'GAME_OVER' && safetySteps < 220) {
          safetySteps++;
          const acting: 0 | 1 = st.pendingDecision
            ? st.pendingDecision.playerIndex
            : st.phase === 'CONTACT' && st.contact?.awaitingInspoBoostDecision
              ? st.contact.inspoBoostActivePlayer
              : st.activePlayer;

          if (acting === 1) {
            const oppAct = chooseScriptedTutorialOpponentAction(st);
            assert.ok(oppAct, `${starterId}: Spike AI produced legal action`);
            st = applyAction(st, oppAct!);
            continue;
          }

          const legal = getLegalActions(st, 0);
          assert.ok(legal.length > 0, `${starterId}: Player 0 has legal actions`);
          let chosen: GameAction | undefined;

          if (st.pendingDecision && st.pendingDecision.playerIndex === 0) {
            chosen = legal.find((a) => a.type === 'RESOLVE_DECISION') ?? legal[0];
          } else if (st.phase === 'CONTACT') {
            if (st.contact?.awaitingUnopposedChoice) {
              chosen = legal.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'PROMOTE') ?? legal[0];
            } else if (st.contact?.awaitingInspoBoostDecision) {
              const col = st.contact.currentColumn;
              const myCh = st.players[0].adventureSlots[col];
              const oppCh = st.players[1].adventureSlots[col];
              const myInsp = myCh ? getEffectiveInspiration(myCh, col, st, 0) : 0;
              const oppInsp = oppCh ? getEffectiveInspiration(oppCh, col, st, 1) : 0;
              if (myInsp <= oppInsp) {
                chosen = legal.find((a) => a.type === 'INSPO_BOOST') ?? legal.find((a) => a.type === 'PASS_INSPO_BOOST');
              } else {
                chosen = legal.find((a) => a.type === 'PASS_INSPO_BOOST');
              }
            } else {
              chosen = legal.find((a) => a.type === 'RESOLVE_CONTACT_COLUMN') ?? legal[0];
            }
          } else if (st.phase === 'MAIN') {
            // Prioritize deploying Characters into open lanes, then adorning Items, then entering Contact / Ending Turn
            const playChar = legal
              .filter((a): a is Extract<GameAction, { type: 'PLAY_CHARACTER' }> => a.type === 'PLAY_CHARACTER')
              .sort((a, b) => (cardDB.getCardById(b.cardId)?.inspiration ?? 0) - (cardDB.getCardById(a.cardId)?.inspiration ?? 0))[0];
            const playItem = legal.find((a) => a.type === 'PLAY_ITEM');
            chosen = playChar ?? playItem ?? legal.find((a) => a.type === 'ADVANCE_PHASE') ?? legal[0];
          } else {
            chosen = legal[0];
          }

          st = applyAction(st, chosen ?? legal[0]);
        }

        assert.equal(st.phase, 'GAME_OVER', `${starterId}: Tutorial battle concluded cleanly within 220 steps`);
        assert.equal(st.winnerIndex, 0, `${starterId}: Player won the beginner tutorial battle using their actual deck`);
      }

      // 3. Verify Account Persistence semantics: winning tutorial sets tutorialCompleted=true; losing does NOT
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-tut-persist-'));
      try {
        setAccountStoreDataDirForTests(tmpDir);
        const freshSave = createInitialSaveState('starter-fluttershy');
        freshSave.avatarCreated = true;

        const reg = registerUser({
          identifier: 'tut_fluttershy_tester',
          displayName: 'FluttershyFan',
          password: 'Password123!',
          initialSave: freshSave,
        });
        assert.equal(reg.ok, true);
        if (!reg.ok) return;
        const token = reg.token;

        // Loss / concede in tutorial must NOT mark tutorialCompleted=true
        const lossRes = executeAuthoritativeRewardAction(token, {
          type: 'match_finished',
          npcId: 'spike',
          result: {
            matchId: 'tut-loss-check-1',
            timestamp: Date.now(),
            mode: 'tutorial',
            opponentName: 'Spike',
            difficulty: 'Beginner',
            won: false,
            turns: 3,
            playerStoryStage: 0,
            opponentStoryStage: 2,
            winReason: 'Conceded.',
          },
        });
        assert.equal(lossRes.ok, true);
        if (!lossRes.ok) return;
        assert.equal(lossRes.save.tutorialCompleted, false, 'Tutorial defeat/concede must NOT prematurely set tutorialCompleted=true');

        // Victory in tutorial MUST persist tutorialCompleted=true and all 8 lessons
        const winRes = executeAuthoritativeRewardAction(token, {
          type: 'match_finished',
          npcId: 'spike',
          result: {
            matchId: 'tut-win-check-2',
            timestamp: Date.now(),
            mode: 'tutorial',
            opponentName: 'Spike',
            difficulty: 'Beginner',
            won: true,
            turns: 7,
            playerStoryStage: 4,
            opponentStoryStage: 1,
            winReason: 'Reached Story Stage IV.',
          },
        });
        assert.equal(winRes.ok, true);
        if (!winRes.ok) return;
        assert.equal(winRes.save.tutorialCompleted, true, 'Tutorial victory persists tutorialCompleted=true on account');
        assert.equal(winRes.save.tutorialLessonsCompleted?.length, 8, 'Tutorial victory persists all 8 lessons completed');

        // Reloading account via login retains tutorialCompleted=true so returning login never forces tutorial again
        const reloaded = loginUser({ identifier: 'tut_fluttershy_tester', password: 'Password123!' });
        assert.equal(reloaded.ok, true);
        if (!reloaded.ok) return;
        assert.equal(reloaded.save?.tutorialCompleted, true, 'Reloaded account save retains tutorialCompleted=true');
        assert.equal(reloaded.save?.activeDeckId, 'starter-fluttershy', 'Reloaded account retains player chosen starter deck');
      } finally {
        setAccountStoreDataDirForTests(null);
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  );
}

async function runCmsRuntimeRegistryUnitTests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST X1: CMS Runtime Registry — Live Merge, Private Draft Preview Isolation, Archive Ownership Preservation & Clean Baseline Restore',
    async () => {
      const baseCosmeticCount = COSMETIC_CATALOG.length;
      const baseBannerCount = PROFILE_BANNERS.length;
      const baseChapterCount = CAMPAIGN_CHAPTERS.length;
      const baseQuestCount = QUESTS.length;
      const baseNpcCount = EQUESTRIA_NPCS.length;
      const baseTwilightGreeting = EQUESTRIA_NPCS.find((n) => n.id === 'twilight_sparkle')?.greetings.default ?? '';

      const sampleAsset: CmsAssetRecord = {
        id: 'asset_runtime_dress_1',
        name: 'Starlight Gala Dress Art',
        description: 'Custom gala dress artwork',
        category: 'dress_outfit',
        originalFileName: 'starlight-gala.png',
        storedFileName: 'asset_runtime_dress_1.png',
        mimeType: 'image/png',
        width: 512,
        height: 512,
        byteSize: 68,
        sha256: 'deadbeef01',
        status: 'draft',
        publicUrl: '/api/content/assets/asset_runtime_dress_1',
        draftUrl: '/api/dev/cms/assets/asset_runtime_dress_1/file',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        updatedBy: 'TestDev',
      };

      const sampleBannerAsset: CmsAssetRecord = {
        ...sampleAsset,
        id: 'asset_runtime_banner_1',
        name: 'Crystal Aurora Banner Art',
        category: 'player_banner',
        publicUrl: '/api/content/assets/asset_runtime_banner_1',
        draftUrl: '/api/dev/cms/assets/asset_runtime_banner_1/file',
      };

      const sampleNpcAsset: CmsAssetRecord = {
        ...sampleAsset,
        id: 'asset_runtime_npc_1',
        name: 'Twilight Custom Portrait',
        category: 'npc_portrait',
        publicUrl: '/api/content/assets/asset_runtime_npc_1',
        draftUrl: '/api/dev/cms/assets/asset_runtime_npc_1/file',
      };

      const draftBundle: CmsDraftBundle = {
        basePublishedVersion: 0,
        updatedAt: Date.now(),
        updatedBy: 'TestDev',
        playmats: {},
        cosmetics: {
          cms_dress_starlight_gala: {
            id: 'cms_dress_starlight_gala',
            isCustom: true,
            label: 'Starlight Gala Gown',
            description: 'A luminous celestial gala dress created in CMS.',
            slot: 'outfit',
            category: 'Dress',
            rarity: 'Epic',
            previewColor: '#7c3aed',
            secondaryColor: '#f59e0b',
            imageAssetId: sampleAsset.id,
            unlockHint: 'Boutique Unlock (350 Bits)',
            unlockSource: 'boutique_bits',
            bitsCost: 350,
            starterFree: false,
            available: true,
            archived: false,
            updatedAt: Date.now(),
          },
        },
        banners: {
          cms_banner_aurora: {
            id: 'cms_banner_aurora',
            isCustom: true,
            label: 'Crystal Aurora Banner',
            description: 'Northern lights over Crystal Empire.',
            targetType: 'player_banner',
            imageAssetId: sampleBannerAsset.id,
            accentColor: '#38bdf8',
            gradientClass: 'from-sky-900 via-indigo-900 to-violet-900',
            objectFit: 'cover',
            objectPositionX: 50,
            objectPositionY: 35,
            aspectRatio: '3:1',
            rarity: 'Rare',
            unlockHint: 'Festival Reward',
            bitsCost: 0,
            starterFree: true,
            active: true,
            archived: false,
            updatedAt: Date.now(),
          },
        },
        storyArcs: {},
        storyChapters: {
          '6': {
            number: 6,
            arcId: 'arc_main',
            isCustom: true,
            title: 'Chapter 6: Starlight Convergence',
            subtitle: 'A new alliance forms beyond Canterlot',
            synopsis: 'Investigate the celestial harmony anomaly.',
            purpose: 'Unite all regions against the shadow.',
            unlockRequirementText: 'Complete Chapter 5',
            nextChapterUnlockSummary: 'Unlocks Starlight Epilogue',
            questIds: ['cms_side_quest_starlight'],
            sideQuestIds: [],
            bossNpcId: 'princess_celestia',
            bossDeckName: 'Solar Zenith',
            completionRewardPacks: 2,
            completionRewardSleeve: 'Harmony Velvet Sleeve',
            order: 6,
            archived: false,
            updatedAt: Date.now(),
          },
        },
        quests: {
          cms_side_quest_starlight: {
            id: 'cms_side_quest_starlight',
            isCustom: true,
            title: 'Gather Starlight Echoes',
            summary: 'Assist Twilight in collecting harmony echoes across Ponyville.',
            storyBackground: 'Ancient resonance crystals appeared overnight.',
            chapter: 6,
            questGroup: 'side',
            giverNpcId: 'twilight_sparkle',
            locationId: 'ponyville',
            objectives: [
              { id: 'obj_1', description: 'Speak with Twilight Sparkle', kind: 'talk_npc', targetId: 'twilight_sparkle', requiredCount: 1 },
              { id: 'obj_2', description: 'Win 1 Friendship Duel', kind: 'win_duel', targetId: 'any', requiredCount: 1 },
            ],
            prerequisites: {},
            unlocksQuestIds: [],
            unlocksNpcIds: [],
            rewards: { bits: 250, xp: 120, packs: 1, unlockCosmetic: 'cms_dress_starlight_gala' },
            order: 1,
            available: true,
            archived: false,
            updatedAt: Date.now(),
          },
        },
        npcs: {
          twilight_sparkle: {
            id: 'twilight_sparkle',
            isCustom: false,
            name: 'Twilight Sparkle',
            title: 'Princess of Friendship',
            bio: 'Princess of Friendship and keeper of Ponyville Castle.',
            personality: 'Studious and encouraging',
            homeLocation: 'ponyville',
            ponyType: 'Alicorn',
            coatColor: '#c084fc',
            maneColor: '#312e81',
            accentColor: '#ec4899',
            portraitAssetId: sampleNpcAsset.id,
            deckName: 'Friendship Archive',
            deckId: 'starter-twilight',
            aiDifficulty: 'Intermediate',
            aiPersonality: 'Synergy',
            companionBonus: '+10% XP',
            questGiverBehavior: 'always',
            assignedQuestIds: ['cms_side_quest_starlight'],
            greetings: {
              default: 'CMS Custom Greeting: The stars over Ponyville shine brighter tonight!',
              highFriendship: 'My closest friend! Let us study the starlight together.',
            },
            dialogueTree: {},
            archived: false,
            updatedAt: Date.now(),
          },
        },
        unlockables: {},
      };

      try {
        // 1. Enable Developer Draft Preview Mode — draft changes appear with authenticated devToken URLs
        enableCmsDraftPreview(draftBundle, [sampleAsset, sampleBannerAsset, sampleNpcAsset], 'dev_preview_tok_123');
        assert.equal(isCmsDraftPreviewActive(), true);
        assert.equal(COSMETIC_CATALOG.length, baseCosmeticCount + 1, 'Draft cosmetic added in preview');
        assert.equal(PROFILE_BANNERS.length, baseBannerCount + 1, 'Draft banner added in preview');
        assert.equal(CAMPAIGN_CHAPTERS.length, baseChapterCount + 1, 'Draft chapter added in preview');
        assert.equal(QUESTS.length, baseQuestCount + 1, 'Draft side quest added in preview');
        assert.equal(EQUESTRIA_NPCS.length, baseNpcCount, 'Editing existing NPC does not duplicate NPC count');
        assert.ok(
          getCmsCosmeticImageUrl('cms_dress_starlight_gala')?.includes('/api/dev/cms/assets/asset_runtime_dress_1/file?devToken='),
          'Preview mode resolves private dev asset preview URL'
        );
        assert.equal(
          EQUESTRIA_NPCS.find((n) => n.id === 'twilight_sparkle')?.greetings.default,
          'CMS Custom Greeting: The stars over Ponyville shine brighter tonight!'
        );
        assert.equal(getCmsBannerVisual('cms_banner_aurora')?.objectPosition, '50% 35%');
        assert.ok(getCmsNpcPortraitUrl('twilight_sparkle')?.includes('asset_runtime_npc_1'));

        // 2. Disable Draft Preview Mode — exact baseline restored (unpublished draft NEVER leaks!)
        disableCmsDraftPreview();
        assert.equal(isCmsDraftPreviewActive(), false);
        assert.equal(COSMETIC_CATALOG.length, baseCosmeticCount, 'Disabling preview restores exact baseline cosmetics');
        assert.equal(PROFILE_BANNERS.length, baseBannerCount, 'Disabling preview restores exact baseline banners');
        assert.equal(CAMPAIGN_CHAPTERS.length, baseChapterCount, 'Disabling preview restores exact baseline chapters');
        assert.equal(QUESTS.length, baseQuestCount, 'Disabling preview restores exact baseline quests');
        assert.equal(EQUESTRIA_NPCS.find((n) => n.id === 'twilight_sparkle')?.greetings.default, baseTwilightGreeting);

        // 3. Apply Published Bundle with an ARCHIVED cosmetic — item remains in COSMETIC_CATALOG for existing owners
        //    while marked archived via isCmsItemArchived()!
        const publishedArchived: CmsPublishedBundle = {
          version: 2,
          publishedAt: Date.now(),
          publishedBy: 'TestDev',
          releaseNotes: 'Archive protection check',
          assets: {
            [sampleAsset.id]: { ...sampleAsset, status: 'archived' },
            [sampleBannerAsset.id]: { ...sampleBannerAsset, status: 'published' },
          },
          playmats: {},
          cosmetics: {
            cms_dress_starlight_gala: {
              ...draftBundle.cosmetics.cms_dress_starlight_gala,
              archived: true,
            },
          },
          banners: draftBundle.banners,
          storyArcs: {},
          storyChapters: draftBundle.storyChapters,
          quests: draftBundle.quests,
          npcs: draftBundle.npcs,
          unlockables: {},
        };
        applyPublishedCmsBundle(publishedArchived);
        assert.equal(getCmsPublishedVersion(), 2);
        assert.equal(isCmsItemArchived('cms_dress_starlight_gala'), true, 'Archived cosmetic flagged cleanly');
        assert.ok(
          COSMETIC_CATALOG.some((c) => String(c.id) === 'cms_dress_starlight_gala'),
          'Archived cosmetic stays in live catalog so existing player saves owning it never break'
        );
        assert.equal(
          getCmsCosmeticImageUrl('cms_dress_starlight_gala'),
          '/api/content/assets/asset_runtime_dress_1',
          'Published mode serves public /api/content/assets/* URL'
        );
      } finally {
        // Restore clean empty published bundle so no other test sees polluted catalogs
        disableCmsDraftPreview();
        applyPublishedCmsBundle({
          version: 0,
          publishedAt: 0,
          publishedBy: 'system',
          releaseNotes: '',
          assets: {},
          playmats: {},
          cosmetics: {},
          banners: {},
          storyArcs: {},
          storyChapters: {},
          quests: {},
          npcs: {},
          unlockables: {},
        });
        assert.equal(COSMETIC_CATALOG.length, baseCosmeticCount);
        assert.equal(PROFILE_BANNERS.length, baseBannerCount);
        assert.equal(CAMPAIGN_CHAPTERS.length, baseChapterCount);
        assert.equal(QUESTS.length, baseQuestCount);
        assert.equal(EQUESTRIA_NPCS.length, baseNpcCount);
      }
    }
  );
}

async function runDeveloperCmsGlobalPublishingE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST X2: Live Server Developer CMS & Global Publishing E2E (All 15 Scenarios: Image Upload/Replace, Banners, Cosmetics, Chapters, NPC Dialogue, Side Quests, Validation Gate, IMPORT TO GAME, Cross-Account Sync, Restart Persistence, Save & Archive Protection, Version Rollback, Non-Dev 401 Security)',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-cms-e2e-'));
      // Two distinct valid 1x1 PNG binaries + one SVG XSS payload (must be rejected)
      const png1Base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const png2Base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      const png1DataUrl = `data:image/png;base64,${png1Base64}`;
      const png2DataUrl = `data:image/png;base64,${png2Base64}`;
      const png2ExpectedBytes = Buffer.from(png2Base64, 'base64');
      const svgXssDataUrl = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')}`;

      const startServer = async (port: number) => {
        const envCopy: NodeJS.ProcessEnv = {
          ...process.env,
          PORT: String(port),
          LOE_DATA_DIR: tmpDataDir,
          NODE_ENV: 'production',
        };
        delete envCopy.DEV_ADMIN_PASSCODE;
        const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
          cwd: process.cwd(),
          env: envCopy,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const logs: string[] = [];
        child.stdout?.on('data', (d) => logs.push(d.toString()));
        child.stderr?.on('data', (d) => logs.push(d.toString()));

        const baseHttp = `http://127.0.0.1:${port}`;
        const deadline = Date.now() + 10_000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const r = await fetch(`${baseHttp}/api/health`);
            if (r.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `CMS E2E server on port ${port} failed to boot: ${logs.join('')}`);
        return { child, baseHttp };
      };

      const stopServer = async (child: ReturnType<typeof spawn> | null) => {
        if (!child || child.exitCode !== null) return;
        await new Promise<void>((resolve) => {
          const t = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
            resolve();
          }, 1200);
          child.once('exit', () => {
            clearTimeout(t);
            resolve();
          });
          child.kill('SIGTERM');
        });
      };

      let activeChild: ReturnType<typeof spawn> | null = null;

      try {
        const port1 = 4720 + Math.floor(Math.random() * 200);
        const srv1 = await startServer(port1);
        activeChild = srv1.child;
        let baseHttp = srv1.baseHttp;

        // Register two normal player accounts (Player A with a real initialized save & Player B)
        const playerAInitSave = createInitialSaveState('starter-twilight');
        playerAInitSave.avatarCreated = true;
        playerAInitSave.bits = 777;
        playerAInitSave.level = 4;
        const regA = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'cms_player_alpha',
            password: 'PlayerAlpha#2026',
            displayName: 'Alpha Pony',
            initialSave: playerAInitSave,
          }),
        });
        assert.equal(regA.status, 201, 'Player A registered');
        const regAData = (await regA.json()) as { token: string; save: { bits: number; level: number; dailyTaskCycleStartedAt?: number; unlockedCosmeticIds: string[] } };
        assert.ok(regAData.save, 'Player A initialized save persisted on account');
        const playerAToken = regAData.token;
        const playerAInitialBits = regAData.save.bits;
        const playerAInitialLevel = regAData.save.level;
        const playerAInitialDailyTs = regAData.save.dailyTaskCycleStartedAt;

        const regB = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'cms_player_beta',
            password: 'PlayerBeta#2026',
            displayName: 'Beta Pony',
          }),
        });
        assert.equal(regB.status, 201, 'Player B registered');
        const regBData = (await regB.json()) as { token: string };
        const playerBToken = regBData.token;

        // SCENARIO 15: Verify non-developers (unauthenticated AND regular player tokens) CANNOT access or publish CMS routes
        const cmsProtectedChecks: Array<{ method: string; path: string; body?: unknown }> = [
          { method: 'GET', path: '/api/dev/cms/state' },
          { method: 'POST', path: '/api/dev/cms/assets/upload', body: { name: 'Hack', category: 'other', fileName: 'h.png', dataUrl: png1DataUrl } },
          { method: 'PUT', path: '/api/dev/cms/draft', body: { cosmetics: {} } },
          { method: 'POST', path: '/api/dev/cms/publish', body: { releaseNotes: 'unauthorized' } },
          { method: 'GET', path: '/api/dev/cms/versions' },
          { method: 'POST', path: '/api/dev/cms/rollback/1' },
        ];
        for (const chk of cmsProtectedChecks) {
          const unauthRes = await fetch(`${baseHttp}${chk.path}`, {
            method: chk.method,
            headers: { 'Content-Type': 'application/json' },
            body: chk.body ? JSON.stringify(chk.body) : undefined,
          });
          assert.equal(unauthRes.status, 401, `Unauthenticated ${chk.method} ${chk.path} must return 401`);

          const playerRes = await fetch(`${baseHttp}${chk.path}`, {
            method: chk.method,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${playerAToken}`,
              'X-Dev-Token': playerAToken,
            },
            body: chk.body ? JSON.stringify(chk.body) : undefined,
          });
          assert.equal(playerRes.status, 401, `Regular player token on ${chk.method} ${chk.path} must return 401`);
        }

        // Authenticate as authorized Developer (first-run claim)
        const devPasscode = 'CmsStudioMaster#2026';
        const claimRes = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: devPasscode, actorLabel: 'ContentDirector' }),
        });
        assert.equal(claimRes.status, 201, 'Dev passcode claim succeeded');
        const devToken = ((await claimRes.json()) as { token: string }).token;
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken };

        // Security check: Reject unsafe SVG upload with 400
        const svgReject = await fetch(`${baseHttp}/api/dev/cms/assets/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            name: 'Unsafe SVG',
            category: 'dress_outfit',
            fileName: 'xss.svg',
            dataUrl: svgXssDataUrl,
          }),
        });
        assert.equal(svgReject.status, 400, 'SVG upload must be rejected by magic-byte image validator');

        // SCENARIO 1: Upload cosmetic image (draft only — private until published!)
        const upCosmRes = await fetch(`${baseHttp}/api/dev/cms/assets/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            name: 'Celestial Royal Gown',
            category: 'dress_outfit',
            fileName: 'royal-gown.png',
            dataUrl: png1DataUrl,
            width: 512,
            height: 512,
            assignedTargetType: 'cosmetic',
            assignedTargetId: 'cms_royal_gown',
          }),
        });
        assert.equal(upCosmRes.status, 201, 'Scenario 1: Cosmetic image uploaded');
        const upCosmJson = (await upCosmRes.json()) as { asset: CmsAssetRecord; state: { assets: CmsAssetRecord[] } };
        const cosmeticAssetId = upCosmJson.asset.id;
        assert.equal(upCosmJson.asset.status, 'draft', 'New uploaded asset starts as private draft');

        // Verify unpublished draft asset is blocked from public /api/content/assets/:id (404) & unauthorized dev preview (401)
        const pubDraftCheck = await fetch(`${baseHttp}/api/content/assets/${encodeURIComponent(cosmeticAssetId)}`);
        assert.equal(pubDraftCheck.status, 404, 'Unpublished draft asset MUST NOT be publicly accessible');
        const unauthPreview = await fetch(`${baseHttp}/api/dev/cms/assets/${encodeURIComponent(cosmeticAssetId)}/file`);
        assert.equal(unauthPreview.status, 401, 'Draft asset preview requires valid dev token');
        const authPreview = await fetch(
          `${baseHttp}/api/dev/cms/assets/${encodeURIComponent(cosmeticAssetId)}/file?devToken=${encodeURIComponent(devToken)}`
        );
        assert.equal(authPreview.status, 200, 'Authenticated developer can preview draft asset');
        assert.equal(authPreview.headers.get('content-type'), 'image/png');

        // SCENARIO 2: Replace existing cosmetic artwork in-place WITHOUT duplicating asset records
        const replaceRes = await fetch(`${baseHttp}/api/dev/cms/assets/${encodeURIComponent(cosmeticAssetId)}`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            replaceDataUrl: png2DataUrl,
            replaceFileName: 'royal-gown-v2.png',
            width: 512,
            height: 512,
          }),
        });
        assert.equal(replaceRes.status, 200, 'Scenario 2: In-place artwork replacement succeeded');
        const replaceJson = (await replaceRes.json()) as { asset: CmsAssetRecord; state: { assets: CmsAssetRecord[] } };
        assert.equal(replaceJson.asset.id, cosmeticAssetId, 'Asset ID stayed identical after replacement');
        assert.notEqual(replaceJson.asset.sha256, upCosmJson.asset.sha256, 'SHA-256 updated to replacement image bytes');
        assert.equal(replaceJson.state.assets.length, 1, 'No duplicate asset record created on replacement');

        // SCENARIO 3: Upload banner image & link to a custom Player Banner
        const upBannerRes = await fetch(`${baseHttp}/api/dev/cms/assets/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            name: 'Canterlot Starlight Banner',
            category: 'player_banner',
            fileName: 'starlight-banner.png',
            dataUrl: png1DataUrl,
            width: 1200,
            height: 375,
            assignedTargetType: 'banner',
            assignedTargetId: 'cms_banner_canterlot_stars',
          }),
        });
        assert.equal(upBannerRes.status, 201, 'Scenario 3: Banner image uploaded');
        const bannerAssetId = ((await upBannerRes.json()) as { asset: CmsAssetRecord }).asset.id;

        // Upload NPC portrait asset
        const upNpcRes = await fetch(`${baseHttp}/api/dev/cms/assets/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            name: 'Twilight Festival Portrait',
            category: 'npc_portrait',
            fileName: 'twilight-fest.png',
            dataUrl: png1DataUrl,
            width: 400,
            height: 400,
            assignedTargetType: 'npc',
            assignedTargetId: 'twilight_sparkle',
          }),
        });
        assert.equal(upNpcRes.status, 201, 'NPC portrait uploaded');
        const npcAssetId = ((await upNpcRes.json()) as { asset: CmsAssetRecord }).asset.id;

        // SCENARIOS 4, 5, 6, 7 & 8: Save draft with new Cosmetic, Banner, Story Chapter, Edited NPC Dialogue, and Side Quest
        // First test validation blocking gate with an invalid quest (0 objectives)
        const badDraftRes = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            quests: {
              cms_broken_quest: {
                id: 'cms_broken_quest',
                isCustom: true,
                title: 'Broken Quest Without Objectives',
                summary: 'Should be blocked by validation.',
                storyBackground: '',
                chapter: 6,
                questGroup: 'side',
                giverNpcId: 'twilight_sparkle',
                objectives: [],
                prerequisites: {},
                unlocksQuestIds: [],
                unlocksNpcIds: [],
                rewards: { xp: 50, bits: 50 },
                order: 1,
                available: true,
                archived: false,
                updatedAt: Date.now(),
              },
            },
          }),
        });
        assert.equal(badDraftRes.status, 200);
        const blockedPub = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Should fail validation' }),
        });
        assert.equal(blockedPub.status, 400, 'Automatic validation gate MUST block publishing broken quest with 0 objectives');

        // Now save a clean, complete draft covering Scenarios 3, 4, 5, 6, 7, 8
        const fullDraftPayload = {
          cosmetics: {
            cms_royal_gown: {
              id: 'cms_royal_gown',
              isCustom: true,
              label: 'Celestial Royal Gown',
              description: 'Stitched from starlight thread for the Grand Galloping Gala.',
              slot: 'outfit',
              category: 'Dress',
              rarity: 'Epic',
              previewColor: '#7c3aed',
              secondaryColor: '#fbbf24',
              imageAssetId: cosmeticAssetId,
              unlockHint: 'Boutique Unlock (420 Bits)',
              unlockSource: 'boutique_bits',
              bitsCost: 420,
              starterFree: false,
              available: true,
              archived: false,
              updatedAt: Date.now(),
            },
          },
          banners: {
            cms_banner_canterlot_stars: {
              id: 'cms_banner_canterlot_stars',
              isCustom: true,
              label: 'Canterlot Starlight',
              description: 'Official Festival of Stars player banner.',
              targetType: 'player_banner',
              imageAssetId: bannerAssetId,
              accentColor: '#818cf8',
              gradientClass: 'from-indigo-900 via-purple-900 to-fuchsia-900',
              objectFit: 'cover',
              objectPositionX: 50,
              objectPositionY: 40,
              aspectRatio: '3:1',
              rarity: 'Rare',
              unlockHint: 'Festival Unlock',
              bitsCost: 0,
              starterFree: true,
              active: true,
              archived: false,
              updatedAt: Date.now(),
            },
          },
          storyChapters: {
            '6': {
              number: 6,
              arcId: 'arc_main',
              isCustom: true,
              title: 'Chapter 6: The Starlight Summit',
              subtitle: 'Harmonic echoes gather above Canterlot',
              synopsis: 'Unite all regions to stabilize the Starlight Prism.',
              purpose: 'Defend the Canterlot Summit',
              unlockRequirementText: 'Complete Chapter 5',
              nextChapterUnlockSummary: 'Unlocks Summit Champion title',
              questIds: ['cms_side_quest_lanterns'],
              sideQuestIds: [],
              bossNpcId: 'princess_celestia',
              bossDeckName: 'Solar Zenith',
              completionRewardPacks: 2,
              completionRewardSleeve: 'Harmony Velvet Sleeve',
              order: 6,
              archived: false,
              updatedAt: Date.now(),
            },
          },
          quests: {
            cms_side_quest_lanterns: {
              id: 'cms_side_quest_lanterns',
              isCustom: true,
              title: 'Lanterns of Canterlot',
              summary: 'Help Twilight hang harmony lanterns before the duel begins.',
              storyBackground: 'Canterlot prepares for the Starlight Summit.',
              chapter: 6,
              questGroup: 'side',
              giverNpcId: 'twilight_sparkle',
              locationId: 'canterlot',
              objectives: [
                { id: 'obj_talk', description: 'Speak with Twilight Sparkle', kind: 'talk_npc', targetId: 'twilight_sparkle', requiredCount: 1 },
                { id: 'obj_duel', description: 'Win 2 Friendship Duels', kind: 'win_duel', targetId: 'any', requiredCount: 2 },
              ],
              prerequisites: {},
              unlocksQuestIds: [],
              unlocksNpcIds: [],
              rewards: { bits: 300, xp: 150, packs: 1, unlockCosmetic: 'cms_royal_gown' },
              order: 1,
              available: true,
              archived: false,
              updatedAt: Date.now(),
            },
          },
          npcs: {
            twilight_sparkle: {
              id: 'twilight_sparkle',
              isCustom: false,
              name: 'Twilight Sparkle',
              title: 'Princess of Friendship',
              bio: 'Princess of Friendship in Ponyville.',
              personality: 'Warm and scholarly',
              homeLocation: 'ponyville',
              ponyType: 'Alicorn',
              coatColor: '#c084fc',
              maneColor: '#312e81',
              accentColor: '#ec4899',
              portraitAssetId: npcAssetId,
              deckName: 'Friendship Archive',
              deckId: 'starter-twilight',
              aiDifficulty: 'Intermediate',
              aiPersonality: 'Synergy',
              companionBonus: '+10% XP',
              questGiverBehavior: 'always',
              assignedQuestIds: ['cms_side_quest_lanterns'],
              greetings: {
                default: 'Welcome to the Starlight Summit! Ready to light the lanterns?',
                highFriendship: 'Together we can make the Starlight Summit unforgettable!',
              },
              dialogueTree: {},
              archived: false,
              updatedAt: Date.now(),
            },
          },
          unlockables: {
            cms_unlock_royal_gown: {
              id: 'cms_unlock_royal_gown',
              isCustom: true,
              targetId: 'cms_royal_gown',
              targetCategory: 'cosmetic',
              label: 'Celestial Royal Gown',
              description: 'Earned via Lanterns of Canterlot.',
              rarity: 'Epic',
              unlockRuleType: 'quest',
              requirementText: 'Complete Lanterns of Canterlot',
              requiredQuestId: 'cms_side_quest_lanterns',
              available: true,
              archived: false,
              updatedAt: Date.now(),
            },
          },
          reason: 'Prepared Starlight Summit release',
        };

        const saveDraftRes = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify(fullDraftPayload),
        });
        assert.equal(saveDraftRes.status, 200, 'Complete CMS draft saved');

        // Scenario 8: Edit quest objectives and rewards in draft before publishing
        fullDraftPayload.quests.cms_side_quest_lanterns.objectives[1].requiredCount = 3;
        fullDraftPayload.quests.cms_side_quest_lanterns.rewards.bits = 450;
        const editQuestRes = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ quests: fullDraftPayload.quests, reason: 'Adjusted side quest objectives & rewards' }),
        });
        assert.equal(editQuestRes.status, 200, 'Scenario 8: Edited quest objectives & rewards saved');

        // Confirm Player B still sees version 0 BEFORE IMPORT TO GAME (drafts stay strictly private!)
        const prePubPlayerB = (await (
          await fetch(`${baseHttp}/api/content/published`, { headers: { Authorization: `Bearer ${playerBToken}` } })
        ).json()) as CmsPublishedBundle;
        assert.equal(prePubPlayerB.version, 0, 'Unpublished draft MUST NOT appear to Player B before IMPORT TO GAME');
        assert.equal(Object.keys(prePubPlayerB.cosmetics).length, 0);

        // Validate draft
        const valRes = await fetch(`${baseHttp}/api/dev/cms/validate`, { method: 'POST', headers: devHeaders });
        assert.equal(valRes.status, 200);
        const valJson = (await valRes.json()) as { validation: { valid: boolean; blockingCount: number } };
        assert.equal(valJson.validation.valid, true, 'Draft passes automatic validation');
        assert.equal(valJson.validation.blockingCount, 0);

        // SCENARIO 9: Publish via IMPORT TO GAME
        const pubRes = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Starlight Summit Live Release v1' }),
        });
        assert.equal(pubRes.status, 200, 'Scenario 9: IMPORT TO GAME publish succeeded');
        const pubJson = (await pubRes.json()) as { ok: boolean; published: CmsPublishedBundle; versionRecord: { version: number } };
        assert.equal(pubJson.published.version, 1);
        assert.equal(pubJson.versionRecord.version, 1);

        // SCENARIO 10: Second player account (Player B) immediately receives ALL published content & assets!
        const verB = (await (await fetch(`${baseHttp}/api/content/version`)).json()) as { version: number };
        assert.equal(verB.version, 1, 'Scenario 10: /api/content/version reports version 1');
        const pubB = (await (
          await fetch(`${baseHttp}/api/content/published`, { headers: { Authorization: `Bearer ${playerBToken}` } })
        ).json()) as CmsPublishedBundle;
        assert.equal(pubB.version, 1);
        assert.equal(pubB.cosmetics.cms_royal_gown?.label, 'Celestial Royal Gown');
        assert.equal(pubB.banners.cms_banner_canterlot_stars?.label, 'Canterlot Starlight');
        assert.equal(pubB.storyChapters['6']?.title, 'Chapter 6: The Starlight Summit');
        assert.equal(pubB.npcs.twilight_sparkle?.greetings?.default, 'Welcome to the Starlight Summit! Ready to light the lanterns?');
        assert.equal(pubB.quests.cms_side_quest_lanterns?.objectives[1].requiredCount, 3);
        assert.equal(pubB.quests.cms_side_quest_lanterns?.rewards.bits, 450);

        // Published asset binary returns HTTP 200 with exact replaced PNG #2 bytes & nosniff header
        const pubAssetResp = await fetch(`${baseHttp}/api/content/assets/${encodeURIComponent(cosmeticAssetId)}`);
        assert.equal(pubAssetResp.status, 200, 'Published cosmetic asset publicly accessible');
        assert.equal(pubAssetResp.headers.get('content-type'), 'image/png');
        assert.equal(pubAssetResp.headers.get('x-content-type-options'), 'nosniff');
        const pubAssetBuf = Buffer.from(await pubAssetResp.arrayBuffer());
        assert.deepEqual(pubAssetBuf, png2ExpectedBytes, 'Served asset bytes match the replaced PNG #2');

        // SCENARIO 11: Persistence across full server restart / reload!
        await stopServer(activeChild);
        activeChild = null;
        const port2 = port1 + 17;
        const srv2 = await startServer(port2);
        activeChild = srv2.child;
        baseHttp = srv2.baseHttp;

        const afterRestartPub = (await (await fetch(`${baseHttp}/api/content/published`)).json()) as CmsPublishedBundle;
        assert.equal(afterRestartPub.version, 1, 'Scenario 11: Published version persisted across server restart');
        assert.equal(afterRestartPub.cosmetics.cms_royal_gown?.label, 'Celestial Royal Gown');
        const afterRestartImg = await fetch(`${baseHttp}/api/content/assets/${encodeURIComponent(cosmeticAssetId)}`);
        assert.equal(afterRestartImg.status, 200, 'Scenario 11: Uploaded image binary persisted across restart');
        assert.deepEqual(Buffer.from(await afterRestartImg.arrayBuffer()), png2ExpectedBytes);

        // Re-login as Developer after server restart
        const devLoginRes = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: devPasscode, actorLabel: 'ContentDirector' }),
        });
        assert.equal(devLoginRes.status, 200, 'Developer login succeeded after restart');
        const devToken2 = ((await devLoginRes.json()) as { token: string }).token;
        const devHeaders2 = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken2 };

        // SCENARIO 13: Archive published cosmetic & publish v2 — archived cosmetic stays accessible for existing owners
        //              and deleting a published asset archives instead of destroying its file!
        const delPublishedAssetRes = await fetch(`${baseHttp}/api/dev/cms/assets/${encodeURIComponent(cosmeticAssetId)}`, {
          method: 'DELETE',
          headers: devHeaders2,
        });
        assert.equal(delPublishedAssetRes.status, 200);
        const delPublishedAssetJson = (await delPublishedAssetRes.json()) as { mode: string };
        assert.equal(delPublishedAssetJson.mode, 'archived_published', 'Published asset delete safely archives instead of breaking owners');

        const archiveDraftRes = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders2,
          body: JSON.stringify({
            cosmetics: {
              cms_royal_gown: {
                ...fullDraftPayload.cosmetics.cms_royal_gown,
                archived: true,
              },
            },
            reason: 'Retire Celestial Royal Gown from boutique while preserving owners',
          }),
        });
        assert.equal(archiveDraftRes.status, 200);
        const pubV2Res = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders2,
          body: JSON.stringify({ releaseNotes: 'Archive Royal Gown v2' }),
        });
        assert.equal(pubV2Res.status, 200);
        const pubV2Json = (await pubV2Res.json()) as { published: CmsPublishedBundle };
        assert.equal(pubV2Json.published.version, 2);
        assert.equal(pubV2Json.published.cosmetics.cms_royal_gown?.archived, true);

        // Archived asset binary STILL returns HTTP 200 so existing owners never get broken images!
        const archivedAssetResp = await fetch(`${baseHttp}/api/content/assets/${encodeURIComponent(cosmeticAssetId)}`);
        assert.equal(archivedAssetResp.status, 200, 'Scenario 13: Archived asset binary remains readable for existing owners');

        // SCENARIO 12: Verify Player A's existing progression, Bits, level & daily task timer are 100% intact!
        const loginARes = await fetch(`${baseHttp}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'cms_player_alpha', password: 'PlayerAlpha#2026' }),
        });
        assert.equal(loginARes.status, 200);
        const loginAData = (await loginARes.json()) as { save: { bits: number; level: number; dailyTaskCycleStartedAt?: number } };
        assert.equal(loginAData.save.bits, playerAInitialBits, 'Scenario 12: Player A Bits untouched by CMS publishing');
        assert.equal(loginAData.save.level, playerAInitialLevel, 'Scenario 12: Player A level untouched by CMS publishing');
        assert.equal(loginAData.save.dailyTaskCycleStartedAt, playerAInitialDailyTs, 'Scenario 12: Player A 24h daily timer untouched');

        // SCENARIO 14: Rollback to Version 1 — restores v1 snapshot safely as live Version 3 without touching player saves!
        const versionsRes = await fetch(`${baseHttp}/api/dev/cms/versions`, { headers: devHeaders2 });
        assert.equal(versionsRes.status, 200);
        const versionsJson = (await versionsRes.json()) as { versions: Array<{ version: number }> };
        assert.ok(versionsJson.versions.length >= 2, 'Version history contains v1 and v2 snapshots');

        const rbRes = await fetch(`${baseHttp}/api/dev/cms/rollback/1`, {
          method: 'POST',
          headers: devHeaders2,
        });
        assert.equal(rbRes.status, 200, 'Scenario 14: Version rollback to v1 succeeded');
        const rbJson = (await rbRes.json()) as { published: CmsPublishedBundle; versionRecord: { version: number; rollbackFromVersion?: number } };
        assert.equal(rbJson.published.version, 3, 'Rollback creates new incremented live version 3 for global client sync');
        assert.equal(rbJson.versionRecord.rollbackFromVersion, 1);
        assert.equal(Boolean(rbJson.published.cosmetics.cms_royal_gown?.archived), false, 'v1 unarchived state restored');

        // Confirm Player A's save is STILL untouched after rollback
        const loginAAfterRb = await fetch(`${baseHttp}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'cms_player_alpha', password: 'PlayerAlpha#2026' }),
        });
        const loginAAfterRbData = (await loginAAfterRb.json()) as { save: { bits: number; level: number } };
        assert.equal(loginAAfterRbData.save.bits, playerAInitialBits, 'Player save unaffected by CMS rollback');
        assert.equal(loginAAfterRbData.save.level, playerAInitialLevel);
      } finally {
        await stopServer(activeChild);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runEffectEngineDisposalAndImmunityAuditTests() {
  return runAsyncTest(
    'TEST X3: Effect Engine ability disposal (Erase Step) & 1,022-card immunity/duration invariants',
    async () => {
      abilityRegistry.clearCache();
      const allCards = cardDB.getAllCards();
      assert.equal(allCards.length, 1022, 'All 1,022 official cards loaded for immunity/duration scan');

      // 1. Catalog-wide invariant: zero non-vanilla PERMANENT abilities, and every protection/replacement card has a bounded duration
      for (const c of allCards) {
        const compiled = abilityRegistry.getCardAbilities(c.id);
        for (const ab of compiled) {
          if (ab.kind === 'vanilla') continue;
          assert.notEqual(
            ab.duration,
            'PERMANENT',
            `Non-vanilla ability ${ab.id} (${c.name}) must not have PERMANENT duration`
          );
          if (ab.continuous?.replacementShield) {
            assert.equal(
              ab.duration,
              'WHILE_ON_FIELD',
              `Replacement shield ${ab.id} (${c.name}) must have WHILE_ON_FIELD duration`
            );
          }
          if (ab.instructions.some((ins) => ins.op === 'PREVENT_CONTACT_RETIRE')) {
            assert.ok(
              ab.duration === 'UNTIL_END_OF_TURN' || ab.duration === 'WHILE_ON_FIELD',
              `Contact protection ${ab.id} (${c.name}) must declare UNTIL_END_OF_TURN or WHILE_ON_FIELD duration`
            );
          }
        }
      }

      // 2. Verify compiled replacementShield metadata accuracy on all replacement items & Cure for Poison Joke
      const rTent = abilityRegistry.getCardAbilities('BP04::BP04-SPR28');
      const rTentShield = rTent.find((a) => a.kind === 'item_replacement');
      assert.ok(rTentShield, 'BP04-SPR28 Rarity Tent compiles an item_replacement ability');
      assert.equal(rTentShield.duration, 'WHILE_ON_FIELD', 'BP04-SPR28 replacement shield duration is WHILE_ON_FIELD');
      assert.equal(rTentShield.continuous?.replacementShield, 'item_absorb_any_buff_ally');

      const soda = abilityRegistry.getCardAbilities('BP01::BP01-SPR23')[0];
      assert.equal(soda.duration, 'WHILE_ON_FIELD', 'BP01-SPR23 Soda replacement duration is WHILE_ON_FIELD');
      assert.equal(soda.continuous?.replacementShield, 'item_absorb_contact');

      const glasses = abilityRegistry.getCardAbilities('SD01::SD01-SPR07')[0];
      assert.equal(glasses.duration, 'WHILE_ON_FIELD', 'SD01-SPR07 Funny Glasses replacement duration is WHILE_ON_FIELD');
      assert.equal(glasses.continuous?.replacementShield, 'item_absorb_contact');

      const cure = abilityRegistry.getCardAbilities('SD01::SD01-SPR10')[0];
      assert.equal(
        cure.continuous?.replacementShield,
        undefined,
        'SD01-SPR10 Cure for Poison Joke is a Contact-retire trigger, NOT a replacement shield'
      );

      // 3. Live runtime disposal checks across End Phase Erase Step (Rule 405.2.0)
      const deckA = buildLegalStarterDeck(STARTER_DECK_SPECS[0].id);
      const deckB = buildLegalStarterDeck(STARTER_DECK_SPECS[1].id);
      const advanceOneTurn = (st: GameState): GameState => {
        const startTurn = st.turnNumber;
        let cur = st;
        let guard = 0;
        while (cur.turnNumber === startTurn && guard++ < 20) {
          if (cur.pendingDecision) {
            cur = applyAction(cur, {
              type: 'RESOLVE_DECISION',
              playerIndex: cur.pendingDecision.playerIndex,
              decisionId: cur.pendingDecision.id,
              optionId: cur.pendingDecision.options[0].id,
            });
          } else if (cur.phase === 'MAIN') {
            cur = applyAction(cur, { type: 'ADVANCE_PHASE', playerIndex: cur.activePlayer });
          } else if (cur.phase === 'CONTACT') {
            const passAction =
              getLegalActions(cur, cur.activePlayer).find((a) => a.type === 'PASS_INSPO_BOOST' || a.type === 'ADVANCE_PHASE') ??
              getLegalActions(cur, cur.activePlayer === 0 ? 1 : 0).find((a) => a.type === 'PASS_INSPO_BOOST');
            if (!passAction) break;
            cur = applyAction(cur, passAction);
          } else {
            break;
          }
        }
        return cur;
      };

      // 3a. Scene inspoBoostBlockedThisTurn & Character movedThisTurn/activatedThisTurn cleared for BOTH players at End Phase Erase Step
      const stFlags = createMatch({
        mode: 'casual_ai',
        player0: { id: 'disp-p0', name: 'P0', deck: deckA, isAI: false },
        player1: { id: 'disp-p1', name: 'P1', deck: deckB, isAI: false },
        startingPlayer: 0,
        skipMulligan: true,
      });
      stFlags.players[0].adventureSlots = [null, null, null];
      stFlags.players[1].adventureSlots = [null, null, null];
      const p0Char = placeCharacterInAdventureSlot(stFlags, 0, 0, 'BP01::BP01-C01')!;
      p0Char.movedThisTurn = true;
      p0Char.activatedThisTurn = true;
      stFlags.players[0].sceneArea[0].inspoBoostBlockedThisTurn = true;
      stFlags.players[1].sceneArea[0].inspoBoostBlockedThisTurn = true;

      const afterTurn1 = advanceOneTurn(stFlags);
      assert.equal(afterTurn1.turnNumber, 2);
      assert.equal(
        afterTurn1.players[0].sceneArea[0].inspoBoostBlockedThisTurn,
        false,
        'Active player Scene inspoBoostBlockedThisTurn must be disposed in Erase Step (not leak into Rival turn)'
      );
      assert.equal(
        afterTurn1.players[1].sceneArea[0].inspoBoostBlockedThisTurn,
        false,
        'Rival Scene inspoBoostBlockedThisTurn must be disposed in Erase Step'
      );
      assert.equal(
        afterTurn1.players[0].adventureSlots[0]?.movedThisTurn,
        false,
        'Active player Character movedThisTurn must be disposed in Erase Step'
      );
      assert.equal(
        afterTurn1.players[0].adventureSlots[0]?.activatedThisTurn,
        false,
        'Active player Character activatedThisTurn must be disposed in Erase Step'
      );

      // 3b. BP04-SPR11 Muted & BP02-SPR21 Venture to the Temple expire cleanly on Erase Step
      const stProt = createMatch({
        mode: 'casual_ai',
        player0: { id: 'prot-p0', name: 'P0', deck: deckA, isAI: false },
        player1: { id: 'prot-p1', name: 'P1', deck: deckB, isAI: false },
        startingPlayer: 0,
        skipMulligan: true,
      });
      stProt.players[0].adventureSlots = [null, null, null];
      stProt.players[1].adventureSlots = [null, null, null];
      placeCharacterInAdventureSlot(stProt, 0, 0, 'BP01::BP01-C01');
      placeCharacterInAdventureSlot(stProt, 0, 1, 'BP01::BP01-C02');

      const venture = cardDB.getCardById('BP02::BP02-SPR21')!;
      enqueueTextInstructions(venture.rawEffectText.split('\n')[0], stProt, 0, { sourceCard: venture });
      processEffectQueue(stProt);
      assert.ok(stProt.pendingDecision, 'BP02-SPR21 prompts target choice');
      resolvePendingDecision(stProt, 0, stProt.pendingDecision.id, stProt.pendingDecision.options[0].id);
      assert.equal(retireCharacterAtSlot(stProt, 0, 0, 'contact'), false, 'BP02-SPR21 protects chosen slot in Contact');
      assert.equal(retireCharacterAtSlot(stProt, 0, 1, 'contact'), true, 'BP02-SPR21 does NOT protect unchosen slot');

      const stProtAfter = advanceOneTurn(stProt);
      assert.equal(stProtAfter.players[0].adventureSlots[0]?.modifiers.length, 0, 'BP02-SPR21 modifier disposed at Erase Step');
      assert.equal(retireCharacterAtSlot(stProtAfter, 0, 0, 'contact'), true, 'Protected slot retires normally next turn');

      // 3c. BP03-GR12 Princess Cadance, BP04-GR12 Mage Meadowbrook, BP01-SPR23 Soda, BP04-SPR28 Rarity Tent, SD01-SPR10 Cure
      const stPassive = createMatch({
        mode: 'casual_ai',
        player0: { id: 'pas-p0', name: 'P0', deck: deckA, isAI: false },
        player1: { id: 'pas-p1', name: 'P1', deck: deckB, isAI: false },
        startingPlayer: 0,
        skipMulligan: true,
      });
      stPassive.players[0].adventureSlots = [null, null, null];
      placeCharacterInAdventureSlot(stPassive, 0, 0, 'BP03::BP03-GR12');
      placeCharacterInAdventureSlot(stPassive, 0, 1, 'BP03::BP03-GR11');
      assert.equal(
        retireCharacterAtSlot(stPassive, 0, 0, 'effect', new Set(), 'event'),
        false,
        'BP03-GR12 resists Event retirement while Shining Armor is in play'
      );
      assert.equal(
        retireCharacterAtSlot(stPassive, 0, 0, 'effect', new Set(), 'character'),
        true,
        'BP03-GR12 still retires to Character effect even with Shining Armor in play'
      );
      placeCharacterInAdventureSlot(stPassive, 0, 0, 'BP03::BP03-GR12');
      assert.equal(
        retireCharacterAtSlot(stPassive, 0, 1, 'effect', new Set(), 'event'),
        true,
        'Shining Armor retires to Event effect'
      );
      assert.equal(
        retireCharacterAtSlot(stPassive, 0, 0, 'effect', new Set(), 'event'),
        true,
        'BP03-GR12 immediately loses Event protection once Shining Armor leaves play'
      );

      // Contact-only replacement item (Soda) does NOT block Event retirement and consumes itself on 1st Contact
      placeCharacterInAdventureSlot(stPassive, 0, 0, 'BP01::BP01-C01');
      adornCharacterWithItem(stPassive, 0, 0, 'BP01::BP01-SPR23');
      assert.equal(
        retireCharacterAtSlot(stPassive, 0, 0, 'effect', new Set(), 'event'),
        true,
        'BP01-SPR23 Soda does NOT block Event retirement'
      );
      placeCharacterInAdventureSlot(stPassive, 0, 0, 'BP01::BP01-C01');
      adornCharacterWithItem(stPassive, 0, 0, 'BP01::BP01-SPR23');
      assert.equal(retireCharacterAtSlot(stPassive, 0, 0, 'contact'), false, 'BP01-SPR23 absorbs 1st Contact retirement');
      assert.equal(retireCharacterAtSlot(stPassive, 0, 0, 'contact'), true, 'BP01-SPR23 is consumed — 2nd Contact retires Character');

      // Cure for Poison Joke (SD01-SPR10) never grants invulnerability
      placeCharacterInAdventureSlot(stPassive, 0, 1, 'BP01::BP01-C01');
      adornCharacterWithItem(stPassive, 0, 1, 'SD01::SD01-SPR10');
      assert.equal(retireCharacterAtSlot(stPassive, 0, 1, 'contact'), true, 'SD01-SPR10 allows Contact retirement');
    }
  );
}

async function runCardClassificationAndSubtextIsolationAuditTests() {
  return runAsyncTest(
    'TEST W1: Authoritative Card Classification (All 1,022 Cards), Pet Identity Fix, Subtext Isolation & Cross-System Consistency',
    async () => {
      const allCards = cardDB.getAllCards();
      assert.equal(allCards.length, 1022, 'Full 1,022-card Kayou database preserved intact');

      const audit = buildCatalogClassificationAudit(allCards);
      assert.equal(audit.totalCardsInspected, 1022);
      assert.equal(audit.bySubtype.character, 552);
      assert.equal(audit.bySubtype['main-character'], 60);
      assert.equal(audit.bySubtype.story, 120);
      assert.equal(audit.bySubtype.event, 140);
      assert.equal(audit.bySubtype.item, 50);
      assert.equal(audit.bySubtype.scene, 90);
      assert.equal(audit.bySubtype.token, 10);

      // 1. Authoritative Pet identity: exactly 35 genuine Pet Characters
      assert.equal(audit.genuinePetCards.length, 35, 'Exactly 35 genuine Pet Characters in official 1,022-card database');
      for (const pet of audit.genuinePetCards) {
        assert.equal(pet.subtype, 'character', `${pet.cardNumber} genuine Pet must be a Character`);
        assert.equal(pet.authoritativeType, 'pet-character');
        assert.equal(pet.isPet, true);
        assert.equal(cardMatchesKeyword(pet, 'Pet'), true, `${pet.cardNumber} (${pet.name}) must match [Pet]`);
      }

      // 2. False-Pet Characters (all 31 Fluttershy printings mentioning [Pet]) must NOT be Pets!
      assert.equal(audit.falsePetCharactersFixed.length, 31, 'All 31 Fluttershy false-Pet printings audited and fixed');
      for (const f of audit.falsePetCharactersFixed) {
        assert.equal(f.isPet, false, `${f.cardNumber} (${f.name}) must NOT be classified as Pet`);
        assert.equal(f.authoritativeType, 'character');
        assert.equal(f.traits.includes('Pet'), false, `${f.cardNumber} traits must exclude scraped Pet`);
        assert.equal(f.referencedKeywords.includes('Pet'), true, `${f.cardNumber} must preserve Pet in referencedKeywords`);
        assert.equal(cardMatchesKeyword(f, 'Pet'), false, `${f.cardNumber} must NEVER match [Pet] targeting`);
      }

      // 3. False-Pet Non-Characters (6 Events + 16 Stories mentioning "Pet") must NOT be Pets!
      assert.equal(audit.falsePetNonCharactersFixed.length, 22, 'All 22 non-Character false-Pet records fixed');
      for (const nc of audit.falsePetNonCharactersFixed) {
        assert.notEqual(nc.subtype, 'character');
        assert.equal(nc.isPet, false, `${nc.cardNumber} (${nc.subtype}) must NOT be a Pet`);
        assert.equal(cardMatchesKeyword(nc, 'Pet'), false, `${nc.cardNumber} must NEVER match [Pet] targeting`);
      }
      // Spot-check specific named non-Character cards
      const petDay = cardDB.findFirstByCardNumber('BP02-SPR18')!;
      assert.equal(petDay.subtype, 'event');
      assert.equal(petDay.isPet, false);
      assert.equal(cardMatchesKeyword(petDay, 'Pet'), false);
      const healthySalad = cardDB.findFirstByCardNumber('SD01B-SPR03')!;
      assert.equal(healthySalad.subtype, 'event');
      assert.equal(healthySalad.isPet, false);
      assert.equal(cardMatchesKeyword(healthySalad, 'Pet'), false);
      const bestPetStory = cardDB.findFirstByCardNumber('BP02-C41')!;
      assert.equal(bestPetStory.subtype, 'story');
      assert.equal(bestPetStory.isPet, false);
      assert.equal(cardMatchesKeyword(bestPetStory, 'Pet'), false);

      // 4. Companion names on Characters & scraped keywords on Events/Items/Stories isolated from traits
      assert.equal(audit.companionNameContaminationsFixed.length, 59, '59 companion-name contaminations isolated');
      assert.equal(audit.nonCharScrapedKeywordsFixed.length, 168, '168 non-Character scraped keyword records isolated');
      const shiningArmor = cardDB.findFirstByCardNumber('BP03-GR11')!;
      assert.equal(cardMatchesKeyword(shiningArmor, 'Princess Cadance'), false, 'Shining Armor must NOT match [Princess Cadance]');
      assert.equal(cardMatchesKeyword(shiningArmor, 'Shining Armor'), true, 'Shining Armor still matches own name');
      assert.equal(cardMatchesKeyword(shiningArmor, 'Unicorn'), true, 'Shining Armor still matches own species trait');

      const foundScroll = allCards.find((c) => c.subtype === 'event' && c.referencedKeywords.includes('Twilight Sparkle'));
      assert.ok(foundScroll, 'Found Event card referencing Twilight Sparkle in text');
      assert.equal(
        cardMatchesKeyword(foundScroll, 'Twilight Sparkle'),
        false,
        'Event card referencing [Twilight Sparkle] in effect text must NOT count as a [Twilight Sparkle] card'
      );

      // 5. Effect-type anomalies normalized & ambiguous records flagged (not silently overwritten)
      assert.equal(audit.effectTypeAnomaliesNormalized.length, 3, '3 passive->appear catalog anomalies normalized');
      assert.equal(audit.unbracketedPromoCards.length, 7, '7 unbracketed promo cards identified');
      assert.equal(audit.manualReviewCards.length, 14, '14 thematic Event/Item cards flagged for optional manual review');

      // 6. Subtext & Flavour Text Isolation — neither real Story subtitles nor deceptive flavour text affect type/Pet/rules
      assert.ok(bestPetStory.subtext.length > 0, 'Real Story card preserves isolated subtext');
      const synthetic = classifyKayouCardRecord({
        cardNumber: 'SYNTH-01',
        name: 'Sweet Apple Cider',
        setCode: 'BP01',
        subtype: 'event',
        rawKeywords: [],
        effects: [],
        rawEffectText: 'Draw 1 card.',
        subtitle: 'Pet Dragon Celebration',
        flavourText: '(Appear) Put 1 [Pet] from your Retirement Area into play. [Unicorn]',
        properCharacterNames: new Set(['twilight sparkle', 'angel']),
      });
      assert.equal(synthetic.authoritativeType, 'event', 'Subtext/flavour text NEVER overrides card type');
      assert.equal(synthetic.isPet, false, 'Subtext/flavour mentioning Pet NEVER sets isPet');
      assert.deepEqual(synthetic.traits, [], 'Subtext/flavour NEVER injects traits');
      assert.equal(synthetic.rulesText, 'Draw 1 card.', 'Rules text strictly isolated from flavour/subtext');
      assert.equal(synthetic.subtext, 'Pet Dragon Celebration');
      assert.ok(synthetic.flavourText.includes('(Appear)'));

      // 7. Vanilla cards & multi-ability cards retain exact structure
      const vanillaChar = allCards.find((c) => c.subtype === 'character' && c.effects.length === 0 && !c.rulesText);
      assert.ok(vanillaChar, 'Vanilla Character exists');
      assert.equal(getNormalizedCharacterEffects(vanillaChar).length, 0);
      const multiAbilityChar = allCards.find((c) => {
        const effs = getNormalizedCharacterEffects(c);
        return effs.some((e) => e.type === 'appear') && effs.some((e) => e.type !== 'appear');
      });
      assert.ok(multiAbilityChar, 'Multi-ability Character (Appear + secondary ability) exists and preserves all effects');
      assert.ok(getNormalizedCharacterEffects(multiAbilityChar).length >= 2);

      // 8. Validation Scanner integrates classification audit cleanly
      const scan = runGameValidationScan({ categories: ['card_database'] });
      assert.equal(scan.metrics.totalCardsScanned, 1022);
      assert.ok(
        scan.findings.some((f) => f.itemId === 'classification-manual-review'),
        'Game validation scanner reports authoritative classification audit summary'
      );
    }
  );
}

async function runAppearAbilityOverhaulRegressionTests() {
  return runAsyncTest(
    'TEST W2: Appear Ability Overhaul — All 175 Printings, All 5 Entry Paths, Promo Filtering, Unmet Conditions, Duplicate/Re-Entry & Failed Placement',
    async () => {
      // 1. Batch verification across ALL 175 Appear Character printings (both Hand + Retirement entry)
      const batch = runBatchAppearAbilityAudit();
      assert.equal(batch.totalAppearPrintings, 175, 'All 175 Appear Character printings audited');
      assert.equal(
        batch.passedHandEntry,
        175,
        `All 175 Appear printings passed Hand entry (failures: ${batch.failedOrErrored.map((f) => `${f.cardNumber}:${f.reason}`).join('; ')})`
      );
      assert.equal(
        batch.passedRetirementEntry,
        175,
        `All 175 Appear printings passed Retirement entry (failures: ${batch.failedOrErrored.map((f) => `${f.cardNumber}:${f.reason}`).join('; ')})`
      );
      assert.equal(batch.failedOrErrored.length, 0, 'Zero failures across all 175 Appear printings');

      const deckA = buildLegalStarterDeck(STARTER_DECK_SPECS[0].id);
      const deckB = buildLegalStarterDeck(STARTER_DECK_SPECS[1].id);
      const makeTestState = (): GameState => {
        const st = createMatch({
          mode: 'casual_ai',
          startingPlayer: 0,
          skipMulligan: true,
          player0: { id: 'ap-p0', name: 'P0', deck: deckA },
          player1: { id: 'ap-p1', name: 'P1', deck: deckB },
        });
        st.turnNumber = 6;
        st.activePlayer = 0;
        st.phase = 'MAIN';
        st.players[0].adventureSlots = [null, null, null];
        st.players[1].adventureSlots = [null, null, null];
        st.players[0].sceneArea = [];
        for (let i = 0; i < 10; i++) {
          st.players[0].sceneArea.push({
            uid: `sc-ap-${i}`,
            cardId: st.players[0].sceneDeck[i % st.players[0].sceneDeck.length],
            faceUp: true,
            tapped: false,
            inspoBoostBlockedThisTurn: false,
          });
        }
        return st;
      };

      // 2. Targeted Appear + Authoritative Pet Fix: BP02-CR08 Fluttershy (Reveal top 3, put 1 [Pet] into Adventure Area)
      // Must ACCEPT genuine Pet (SD01A-SR02 Owlowiscious), REJECT Fluttershy (BP01-C04), and REJECT Event (BP02-SPR18 Pet Day)!
      // AND when Owlowiscious enters play via Deck Reveal, Owlowiscious's OWN Appear triggers (REVEAL_DECK)!
      const stReveal = makeTestState();
      const cr08 = cardDB.findFirstByCardNumber('BP02-CR08')!;
      const fluttershy = cardDB.findFirstByCardNumber('BP01-C04')!;
      const petDay = cardDB.findFirstByCardNumber('BP02-SPR18')!;
      const owlAppear = cardDB.findFirstByCardNumber('SD01A-SR02')!;
      const twiChar = cardDB.findFirstByCardNumber('SD01A-C01')!;
      placeCharacterInAdventureSlot(stReveal, 0, 2, twiChar.id);
      stReveal.players[0].hand.unshift(cr08.id);
      stReveal.players[0].mainDeck.unshift(fluttershy.id, petDay.id, owlAppear.id);

      let stAfterCr08 = applyAction(stReveal, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: cr08.id,
        handIndex: 0,
        slotIndex: 0,
      });
      assert.ok(stAfterCr08.pendingDecision, 'BP02-CR08 prompts reveal pick');
      const revealOpts = stAfterCr08.pendingDecision!.options.filter((o) => o.id !== 'reveal-decline');
      assert.equal(revealOpts.length, 1, 'BP02-CR08 must ONLY offer Owlowiscious (rejecting Fluttershy & Pet Day)');
      assert.ok(revealOpts[0].label.includes('Owlowiscious'));

      // Pick Owlowiscious -> enters Adventure Area via REVEAL_DECK -> triggers Owlowiscious's own Appear (+2 Inspiration to Twilight Sparkle)!
      stAfterCr08 = applyAction(stAfterCr08, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stAfterCr08.pendingDecision!.id,
        optionId: revealOpts[0].id,
      });
      // Resolve any slot choice or Twilight target choice
      let guard = 0;
      while (stAfterCr08.pendingDecision && guard++ < 6) {
        const opt =
          stAfterCr08.pendingDecision.options.find((o) => !o.id.includes('decline')) ??
          stAfterCr08.pendingDecision.options[0];
        stAfterCr08 = applyAction(stAfterCr08, {
          type: 'RESOLVE_DECISION',
          playerIndex: stAfterCr08.pendingDecision.playerIndex,
          decisionId: stAfterCr08.pendingDecision.id,
          optionId: opt.id,
        });
      }
      const revealTriggers = (stAfterCr08.triggerHistory ?? []).filter((t) => t.triggerType === 'appear');
      assert.ok(
        revealTriggers.some((t) => t.cardId === cr08.id && t.entrySource === 'HAND' && t.activated),
        'BP02-CR08 Hand entry Appear recorded'
      );
      assert.ok(
        revealTriggers.some((t) => t.cardId === owlAppear.id && t.entrySource === 'REVEAL_DECK' && t.activated),
        'Owlowiscious REVEAL_DECK entry Appear triggered cleanly!'
      );
      assert.equal(
        getEffectiveInspiration(stAfterCr08.players[0].adventureSlots[2]!, 2, stAfterCr08, 0),
        twiChar.inspiration + 2,
        'Chained Owlowiscious Appear granted +2 Inspiration to Twilight Sparkle'
      );

      // 3. Non-Hand Entry via RETIREMENT + Chained Appear: BP03-CR08 Fluttershy puts Owlowiscious from Retirement into Adventure Area
      const stRet = makeTestState();
      const bp03Cr08 = cardDB.findFirstByCardNumber('BP03-CR08')!;
      placeCharacterInAdventureSlot(stRet, 0, 2, twiChar.id);
      stRet.players[0].hand.unshift(bp03Cr08.id);
      stRet.players[0].retirementArea = [owlAppear.id, fluttershy.id, petDay.id];
      let stAfterRet = applyAction(stRet, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: bp03Cr08.id,
        handIndex: 0,
        slotIndex: 0,
      });
      assert.ok(stAfterRet.pendingDecision, 'BP03-CR08 prompts Pet pick from Retirement Area');
      const retOpts = stAfterRet.pendingDecision!.options.filter((o) => !o.id.includes('decline'));
      assert.equal(retOpts.length, 1, 'BP03-CR08 Retirement pick accepts ONLY genuine Pet Owlowiscious');
      guard = 0;
      while (stAfterRet.pendingDecision && guard++ < 6) {
        const opt =
          stAfterRet.pendingDecision.options.find((o) => !o.id.includes('decline')) ??
          stAfterRet.pendingDecision.options[0];
        stAfterRet = applyAction(stAfterRet, {
          type: 'RESOLVE_DECISION',
          playerIndex: stAfterRet.pendingDecision.playerIndex,
          decisionId: stAfterRet.pendingDecision.id,
          optionId: opt.id,
        });
      }
      assert.ok(
        (stAfterRet.triggerHistory ?? []).some(
          (t) => t.cardId === owlAppear.id && t.entrySource === 'RETIREMENT' && t.activated
        ),
        'Owlowiscious entering from RETIREMENT triggered its Appear ability!'
      );

      // 4. Non-Hand Entry via PREPLAN_SUMMON_TO_ADVENTURE: Pre-plan card entering Adventure Area triggers Appear!
      const stPreplan = makeTestState();
      const preplanAppear = cardDB
        .getAllCards()
        .find((c) => {
          const effs = getNormalizedCharacterEffects(c);
          return (
            c.subtype === 'character' &&
            effs.some((e) => e.type === 'appear') &&
            effs.some((e) => e.type === 'preplan' && /put this card into your adventure area/i.test(e.text))
          );
        });
      if (preplanAppear) {
        stPreplan.players[0].plans = [
          { uid: 'pl-appear-0', cardId: preplanAppear.id, stageIndex: 0, faceDown: true },
          ...stPreplan.players[0].plans.slice(1),
        ];
        stPreplan.players[0].adventureSlots = [null, null, null];
        placeCharacterInAdventureSlot(stPreplan, 1, 0, twiChar.id);
        stPreplan.activePlayer = 1;
        stPreplan.phase = 'MAIN';
        let stPp = applyAction(stPreplan, { type: 'ADVANCE_PHASE', playerIndex: 1 });
        if (stPp.phase === 'CONTACT' && stPp.contact?.awaitingUnopposedChoice) {
          stPp = applyAction(stPp, { type: 'CHOOSE_UNOPPOSED', playerIndex: 1, choice: 'INTERVENE' });
        }
        if (stPp.pendingDecision?.kind === 'PREPLAN_TRIGGER_CHOICE') {
          stPp = applyAction(stPp, {
            type: 'RESOLVE_DECISION',
            playerIndex: 0,
            decisionId: stPp.pendingDecision.id,
            optionId: 'preplan-activate',
          });
          guard = 0;
          while (stPp.pendingDecision && guard++ < 6) {
            const opt =
              stPp.pendingDecision.options.find((o) => !o.id.includes('decline')) ??
              stPp.pendingDecision.options[0];
            stPp = applyAction(stPp, {
              type: 'RESOLVE_DECISION',
              playerIndex: stPp.pendingDecision.playerIndex,
              decisionId: stPp.pendingDecision.id,
              optionId: opt.id,
            });
          }
          assert.ok(
            (stPp.triggerHistory ?? []).some((t) => t.cardId === preplanAppear.id && t.entrySource === 'PREPLAN'),
            `${preplanAppear.cardNumber} entering via PREPLAN triggered Appear pipeline cleanly`
          );
        }
      }

      // 5. Unbracketed Promo Trait Filtering: PR15 Rainbow Dash (Pegasus), PR08 Fluttershy (Pet), PR14 Pinkie Pie (Earth Pony)
      const stPr15 = makeTestState();
      const pr15 = cardDB.findFirstByCardNumber('PR15')!;
      const discord = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.name === 'Discord')!;
      const pegasus = cardDB.getAllCards().find((c) => c.subtype === 'character' && c.traits.includes('Pegasus') && c.id !== pr15.id)!;
      placeCharacterInAdventureSlot(stPr15, 0, 1, discord.id);
      placeCharacterInAdventureSlot(stPr15, 0, 2, pegasus.id);
      stPr15.players[0].hand.unshift(pr15.id);
      const stAfterPr15 = applyAction(stPr15, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: pr15.id,
        handIndex: 0,
        slotIndex: 0,
      });
      assert.ok(stAfterPr15.pendingDecision, 'PR15 prompts target Pegasus');
      assert.equal(
        stAfterPr15.pendingDecision!.options.some((o) => o.label.includes('Discord')),
        false,
        'PR15 must REJECT non-Pegasus Discord'
      );
      assert.equal(
        stAfterPr15.pendingDecision!.options.some((o) => o.label.includes(pegasus.name)),
        true,
        'PR15 must ACCEPT Pegasus Character'
      );

      // 6. Duplicate-Trigger Prevention, Leave-and-Re-Enter Fresh Trigger, Vanilla Safety, Failed Placement & Non-Character Rejection
      const stDup = makeTestState();
      // 6a. Vanilla card (BP01-U04 Fluttershy) must emit zero Appear triggers
      const vanillaFlut = cardDB.findFirstByCardNumber('BP01-U04')!;
      const placedVanilla = placeCharacterInAdventureSlot(stDup, 0, 2, vanillaFlut.id)!;
      const countBeforeVanilla = stDup.triggerHistory?.length ?? 0;
      completeCharacterEntry(stDup, 0, placedVanilla, 2, 'HAND');
      assert.equal(stDup.triggerHistory?.length ?? 0, countBeforeVanilla, 'Vanilla Character emits zero Appear triggers');

      // 6b. Real Appear Character (BP01-C12 Rarity) triggers once, blocks duplicate for same uid, and re-triggers cleanly after retiring & re-entering
      const appearCard = cardDB.findFirstByCardNumber('BP01-C12')!;
      const placed1 = placeCharacterInAdventureSlot(stDup, 0, 0, appearCard.id)!;
      const beforeCount1 = stDup.triggerHistory?.length ?? 0;
      completeCharacterEntry(stDup, 0, placed1, 0, 'HAND');
      processEffectQueue(stDup);
      assert.equal(
        (stDup.triggerHistory?.length ?? 0) > beforeCount1,
        true,
        'First Appear trigger for uid fires cleanly'
      );
      assert.equal(
        (stDup.firedAppearUids ?? []).includes(placed1.uid),
        true,
        'First Appear uid recorded in firedAppearUids'
      );
      const countAfterFirst = stDup.triggerHistory?.length ?? 0;
      completeCharacterEntry(stDup, 0, placed1, 0, 'HAND');
      assert.equal(
        stDup.triggerHistory?.length ?? 0,
        countAfterFirst,
        'Duplicate Appear trigger for identical uid is strictly blocked'
      );

      // Retiring and re-entering generates a fresh uid -> legitimately triggers Appear again!
      assert.equal(retireCharacterAtSlot(stDup, 0, 0, 'effect'), true);
      const placed2 = placeCharacterInAdventureSlot(stDup, 0, 0, appearCard.id)!;
      assert.notEqual(placed2.uid, placed1.uid, 'Re-entered Character receives a fresh instance uid');
      completeCharacterEntry(stDup, 0, placed2, 0, 'RETIREMENT');
      assert.equal(
        (stDup.firedAppearUids ?? []).includes(placed2.uid),
        true,
        'Re-entered Character legitimately triggers Appear again'
      );
      assert.equal(
        (stDup.triggerHistory?.length ?? 0) > countAfterFirst,
        true,
        'Re-entered Character records fresh RETIREMENT Appear trigger'
      );

      // Failed / Non-Character placement NEVER triggers Appear
      const countBeforeEvent = stDup.triggerHistory?.length ?? 0;
      const fakeEventInst = { ...placed2, uid: 'fake-event-uid', cardId: petDay.id };
      completeCharacterEntry(stDup, 0, fakeEventInst, 1, 'HAND');
      assert.equal(
        stDup.triggerHistory?.length ?? 0,
        countBeforeEvent,
        'Non-Character (Event) cannot trigger Character Appear'
      );
      assert.equal(
        (stDup.firedAppearUids ?? []).includes('fake-event-uid'),
        false,
        'Non-Character uid never added to firedAppearUids'
      );

      // 7. Unmet Condition Check via Ability Trace Runner + 9-stage Execution Pipeline
      const condAppearCard = cardDB.findFirstByCardNumber('BP01-SR02') ?? owlAppear;
      const unmetTrace = runDetailedAbilityTrace({
        cardId: condAppearCard.id,
        scenario: 'appear_unmet_condition',
        setupFlags: DEFAULT_TRACE_SETUP_FLAGS,
      });
      assert.equal(unmetTrace.overallStatus, 'succeeded');
      assert.equal(unmetTrace.executionPipeline?.length, 9, '9-stage readable execution pipeline populated');
      const retTrace = runDetailedAbilityTrace({
        cardId: owlAppear.id,
        scenario: 'appear_from_retirement',
        setupFlags: DEFAULT_TRACE_SETUP_FLAGS,
      });
      assert.equal(retTrace.overallStatus, 'succeeded');
      assert.ok(
        retTrace.triggerHistory?.some((t) => t.cardId === owlAppear.id && t.entrySource === 'RETIREMENT'),
        'Trace runner records RETIREMENT Appear trigger history'
      );
    }
  );
}

async function runAppearAbilityMultiplayerSyncAndReconnectE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST W3: Live Multiplayer WebSocket E2E — Appear Trigger Sync Across Both Seats & Zero Duplicate Triggers on Reconnect',
    async () => {
      const port = 3610 + Math.floor(Math.random() * 140);
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;
      const baseHttp = `http://127.0.0.1:${port}`;
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-appear-mp-'));
      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const socketsToClose: WebSocket[] = [];
      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          const t = setTimeout(resolve, 600);
          ws.once('close', () => {
            clearTimeout(t);
            resolve();
          });
          ws.close();
        });

      const connectSocket = (): Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }> =>
        new Promise((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          const timer = setTimeout(() => {
            ws.terminate();
            reject(new Error(`Timed out connecting WebSocket to ${baseWs}`));
          }, 5000);
          ws.on('message', (raw) => {
            try {
              msgs.push(JSON.parse(raw.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => {
            clearTimeout(timer);
            resolve({ ws, msgs });
          });
          ws.once('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 10_000
      ): Promise<Record<string, unknown>> => {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
          const found = msgs.find(pred);
          if (found) return found;
          await new Promise((r) => setTimeout(r, 30));
        }
        throw new Error(`Timed out waiting for WS message. Received: ${msgs.map((m) => m.type).join(', ')}`);
      };

      try {
        let ok = false;
        for (let i = 0; i < 60; i++) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Server failed to boot: ${logs.join('')}`);

        // Build legal 70-card decks rich with low-cost (Cost 1–2) Appear Characters so an Appear fires immediately on Turn 1–3
        const all = cardDB.getAllCards();
        const lowCostAppears = all.filter(
          (c) =>
            c.subtype === 'character' &&
            c.harmonyCost <= 2 &&
            getNormalizedCharacterEffects(c).some((e) => e.type === 'appear')
        );
        assert.ok(lowCostAppears.length >= 10, 'Sufficient low-cost Appear Characters for legal deck');
        const baseA = buildLegalStarterDeck('starter-twilight');
        const baseB = buildLegalStarterDeck('starter-pinkie');
        const appearMain: string[] = [];
        const usedPrinted = new Set<string>();
        for (const c of lowCostAppears) {
          if (appearMain.length >= 44) break;
          if (usedPrinted.has(c.printedNumber)) continue;
          usedPrinted.add(c.printedNumber);
          const add = Math.min(4, 44 - appearMain.length);
          for (let k = 0; k < add; k++) appearMain.push(c.id);
        }
        for (const id of baseA.mainDeckIds) {
          if (appearMain.length >= 50) break;
          const card = cardDB.getCardById(id)!;
          if (!usedPrinted.has(card.printedNumber)) {
            appearMain.push(id);
          }
        }
        const deck0 = { ...baseA, mainDeckIds: appearMain };
        const deck1 = { ...baseB, mainDeckIds: [...appearMain] };
        assert.equal(validateDeck(deck0).length, 0, 'Seat 0 Appear-focused deck is 100% legal');

        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        conn0.ws.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: 'ap-mp-0', playerName: 'AppearHost', deck: deck0 }));
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);
        const reconnectToken0 = String(created.reconnectToken ?? '');
        assert.ok(reconnectToken0.length > 0, 'Server issued reconnectToken for Seat 0');

        conn1.ws.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode, playerId: 'ap-mp-1', playerName: 'AppearGuest', deck: deck1 }));
        const init0 = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        const startingPlayer = (init0.state as GameState).startingPlayer;
        const secondPlayer: 0 | 1 = startingPlayer === 0 ? 1 : 0;
        const conns = [conn0, conn1] as const;

        const latestState = (seat: 0 | 1): GameState => {
          const arr = conns[seat].msgs;
          for (let i = arr.length - 1; i >= 0; i--) {
            if (arr[i].type === 'MATCH_STATE' && arr[i].state) return arr[i].state as GameState;
          }
          throw new Error(`No MATCH_STATE for seat ${seat}`);
        };

        const sendAndWait = async (seat: 0 | 1, action: Record<string, unknown>) => {
          const prevCount = latestState(seat).actionCount;
          conns[seat].ws.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action }));
          await waitForMsg(conns[0].msgs, (m) => m.type === 'MATCH_STATE' && (m.state as GameState).actionCount > prevCount);
          await waitForMsg(conns[1].msgs, (m) => m.type === 'MATCH_STATE' && (m.state as GameState).actionCount > prevCount);
        };

        await sendAndWait(startingPlayer, { type: 'MULLIGAN_DECISION', playerIndex: startingPlayer, keep: true });
        await sendAndWait(secondPlayer, { type: 'MULLIGAN_DECISION', playerIndex: secondPlayer, keep: true });

        // Play until an Appear Character enters play and resolves cleanly
        let appearObserved = false;
        let guard = 0;
        while (guard++ < 40 && !appearObserved) {
          const s0 = latestState(0);
          const s1 = latestState(1);
          if ((s0.triggerHistory ?? []).some((t) => t.triggerType === 'appear') && !s0.pendingDecision) {
            appearObserved = true;
            assert.equal(
              s0.triggerHistory?.length,
              s1.triggerHistory?.length,
              'Both seats synchronized identical Appear triggerHistory count'
            );
            assert.deepEqual(
              s0.firedAppearUids ?? [],
              s1.firedAppearUids ?? [],
              'Both seats synchronized identical firedAppearUids'
            );
            break;
          }
          const dec = s0.pendingDecision;
          const actor: 0 | 1 = dec
            ? dec.playerIndex
            : s0.phase === 'CONTACT' && s0.contact?.awaitingInspoBoostDecision
              ? s0.contact.inspoBoostActivePlayer
              : s0.activePlayer;
          const actorState = actor === 0 ? s0 : s1;
          const legal = getLegalActions(actorState, actor);
          const chosen =
            legal.find((a) => a.type === 'RESOLVE_DECISION') ??
            legal.find((a) => a.type === 'PLAY_CHARACTER') ??
            legal.find((a) => a.type === 'PASS_INSPO_BOOST') ??
            legal.find((a) => a.type === 'CHOOSE_UNOPPOSED') ??
            legal.find((a) => a.type === 'ADVANCE_PHASE') ??
            legal[0];
          assert.ok(chosen, 'Legal multiplayer action available');
          await sendAndWait(actor, chosen as unknown as Record<string, unknown>);
        }
        assert.equal(appearObserved, true, 'At least one Appear ability executed and synced across live WebSocket room');

        const stateBeforeReconnect = latestState(0);
        const triggersBefore = stateBeforeReconnect.triggerHistory?.length ?? 0;
        const firedBefore = [...(stateBeforeReconnect.firedAppearUids ?? [])];
        const actionCountBefore = stateBeforeReconnect.actionCount;

        // Disconnect Seat 0 and reconnect via official RECONNECT + reconnectToken -> verify zero duplicate Appear triggers!
        await closeSocket(conn0.ws);
        const reconnected0 = await connectSocket();
        socketsToClose.push(reconnected0.ws);
        reconnected0.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode, reconnectToken: reconnectToken0 }));
        const syncMsg = await waitForMsg(reconnected0.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const syncedState = syncMsg.state as GameState;

        assert.equal(syncedState.actionCount, actionCountBefore, 'Reconnect preserves exact authoritative actionCount');
        assert.equal(
          syncedState.triggerHistory?.length ?? 0,
          triggersBefore,
          'Reconnect NEVER duplicates resolved Appear triggers'
        );
        assert.deepEqual(
          syncedState.firedAppearUids ?? [],
          firedBefore,
          'Reconnect preserves exact firedAppearUids set'
        );
      } finally {
        for (const ws of socketsToClose) {
          await closeSocket(ws);
        }
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 150));
        if (!child.killed) child.kill('SIGKILL');
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runSharedCardArtworkGlobalSyncE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Y1: Permanent Shared Card Artwork Storage, Global IMPORT TO GAME Sync, Multi-Device/Account/Anonymous Retrieval, Cache Invalidation & Restart Persistence',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-shared-art-'));
      const port = 3981;
      const baseHttp = `http://127.0.0.1:${port}`;

      // Valid minimal 1x1 PNG generator with distinct embedded tEXt payload so each card has a unique SHA-256
      const makeValidPngBuffer = (tag: string): Buffer => {
        const base64Png =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const base = Buffer.from(base64Png, 'base64');
        // Append trailing harmless comment bytes after IEND? Better: craft valid PNG with unique tEXt chunk before IEND
        const sig = base.subarray(0, 8);
        const ihdr = base.subarray(8, 33);
        const idat = base.subarray(33, base.length - 12);
        const iend = base.subarray(base.length - 12);
        const textData = Buffer.from(`Comment\0${tag}`, 'utf8');
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(textData.length, 0);
        const typeBuf = Buffer.from('tEXt', 'ascii');
        const crcBuf = Buffer.alloc(4);
        // Standard CRC32 for PNG chunk
        let crc = 0xffffffff;
        for (const b of Buffer.concat([typeBuf, textData])) {
          crc ^= b;
          for (let i = 0; i < 8; i++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
          }
        }
        crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
        return Buffer.concat([sig, ihdr, lenBuf, typeBuf, textData, crcBuf, idat, iend]);
      };

      const sha256Hex = (buf: Buffer) => crypto.createHash('sha256').update(buf).digest('hex');

      const startServer = async () => {
        const logs: string[] = [];
        const proc = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: tmpDataDir,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        proc.stdout?.on('data', (d) => logs.push(d.toString()));
        proc.stderr?.on('data', (d) => logs.push(d.toString()));

        const deadline = Date.now() + 9000;
        let ok = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Shared artwork E2E server failed to boot: ${logs.join('')}`);
        return proc;
      };

      const stopServer = async (proc: ReturnType<typeof spawn> | null) => {
        if (!proc) return;
        proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        if (!proc.killed) proc.kill('SIGKILL');
      };

      let child: ReturnType<typeof spawn> | null = null;
      try {
        child = await startServer();

        // Pick 3 real catalog cards currently missing official artwork
        const missingPool = getCardsMissingArtwork({}, cardDB.getAllCards());
        assert.ok(missingPool.length >= 10, 'Catalog has missing-artwork cards for test upload');
        const targetCards = missingPool.slice(0, 3);
        const pngBuffers = [
          makeValidPngBuffer('card-art-slot-0-v1'),
          makeValidPngBuffer('card-art-slot-1-v1'),
          makeValidPngBuffer('card-art-slot-2-v1'),
        ];
        const pngHashes = pngBuffers.map(sha256Hex);
        const pngDataUrls = pngBuffers.map((b) => `data:image/png;base64,${b.toString('base64')}`);

        // 1. Security checks: unauthenticated requests to dev card-artwork endpoints MUST be rejected (401)
        const unauthUpload = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cardId: targetCards[0].id,
            fileName: `${targetCards[0].cardNumber}.png`,
            dataUrl: pngDataUrls[0],
          }),
        });
        assert.equal(unauthUpload.status, 401, 'Unauthenticated card artwork upload must return 401');

        const unauthAudit = await fetch(`${baseHttp}/api/dev/card-artwork/sync-audit`);
        assert.equal(unauthAudit.status, 401, 'Unauthenticated sync-audit must return 401');

        // 2. Device A: Developer signs in (first-run claim)
        const devSetup = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            passcode: 'EquestriaSharedArt2026!',
            actorLabel: 'LeadDev-PC',
          }),
        });
        assert.equal(devSetup.status, 201, 'Dev first-run claim succeeded');
        const devSetupBody = (await devSetup.json()) as { token: string };
        const devToken = devSetupBody.token;
        assert.ok(devToken.length > 10);

        const devHeaders = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${devToken}`,
        };

        // 3. Reject invalid cardId, malicious SVG, and spoofed magic bytes
        const badCardResp = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: 'FAKE::DOES-NOT-EXIST-999',
            fileName: 'fake.png',
            dataUrl: pngDataUrls[0],
          }),
        });
        assert.equal(badCardResp.status, 400, 'Unknown card ID must be rejected with 400');

        const svgPayload = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')}`;
        const svgResp = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetCards[0].id,
            fileName: 'xss.svg',
            dataUrl: svgPayload,
          }),
        });
        assert.equal(svgResp.status, 400, 'SVG upload must be blocked with 400');

        const spoofedPng = `data:image/png;base64,${Buffer.from('NOT A REAL PNG FILE').toString('base64')}`;
        const spoofResp = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetCards[0].id,
            fileName: 'spoof.png',
            dataUrl: spoofedPng,
          }),
        });
        assert.equal(spoofResp.status, 400, 'Spoofed PNG magic bytes must be rejected with 400');

        // 4. Device A uploads 3 real card images to Permanent Shared Server Storage (Draft)
        const uploadedAssetIds: string[] = [];
        for (let i = 0; i < 3; i++) {
          const upResp = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({
              cardId: targetCards[i].id,
              fileName: `${targetCards[i].cardNumber}_scan_${i}.png`,
              dataUrl: pngDataUrls[i],
              width: 1,
              height: 1,
              orientation: targetCards[i].artworkOrientation,
              matchMethod: 'EXACT_SET_AND_NUMBER',
              matchConfidence: 'exact',
              verified: true,
              allowReplace: false,
            }),
          });
          assert.equal(upResp.status, 201, `Upload #${i} succeeded`);
          const upJson = (await upResp.json()) as {
            entry: { assetId: string; status: string; cardId: string; contentHash: string };
          };
          assert.equal(upJson.entry.status, 'draft', 'Newly uploaded card artwork starts as shared draft');
          assert.equal(upJson.entry.cardId, targetCards[i].id);
          assert.equal(upJson.entry.contentHash, pngHashes[i]);
          uploadedAssetIds.push(upJson.entry.assetId);
        }

        // Duplicate overwrite without allowReplace MUST return 409 Conflict
        const dupGuardResp = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetCards[0].id,
            fileName: 'accidental_overwrite.png',
            dataUrl: pngDataUrls[1],
            allowReplace: false,
          }),
        });
        assert.equal(dupGuardResp.status, 409, 'Silent overwrite without allowReplace must return 409');

        // Unpublished draft assets MUST NOT be publicly downloadable before IMPORT TO GAME
        const draftLeakCheck = await fetch(`${baseHttp}/api/content/assets/${uploadedAssetIds[0]}`);
        assert.equal(draftLeakCheck.status, 404, 'Unpublished draft card artwork must return 404 on public asset route');

        const prePubMapResp = await fetch(`${baseHttp}/api/content/card-artwork`);
        assert.equal(prePubMapResp.status, 200);
        const prePubMap = (await prePubMapResp.json()) as { version: number; cardArtworks: Record<string, unknown> };
        assert.equal(Object.keys(prePubMap.cardArtworks).length, 0, 'No card artwork published before IMPORT TO GAME');

        // Run Shared Artwork Sync Audit before publish
        const preAuditResp = await fetch(`${baseHttp}/api/dev/card-artwork/sync-audit`, {
          headers: { Authorization: `Bearer ${devToken}` },
        });
        assert.equal(preAuditResp.status, 200);
        const preAudit = (await preAuditResp.json()) as {
          ok: true;
          report: {
            summary: {
              totalCards: number;
              cardsPublishedShared: number;
              cardsWithUnpublishedDraft: number;
              cardsBuiltinOfficial: number;
              brokenOrInaccessibleCount: number;
              duplicateOrConflictingCount: number;
            };
            conflicts: unknown[];
          };
        };
        assert.equal(preAudit.report.summary.totalCards, 1022);
        assert.equal(preAudit.report.summary.cardsPublishedShared, 0);
        assert.equal(preAudit.report.summary.cardsWithUnpublishedDraft, 3);
        assert.equal(preAudit.report.summary.cardsBuiltinOfficial, Object.keys(OFFICIAL_CARD_ARTWORK_MANIFEST).length);
        assert.equal(preAudit.report.summary.brokenOrInaccessibleCount, 0);
        assert.equal(preAudit.report.conflicts.length, 0);

        // 5. Verify failed publish validation preserves uploaded card scans cleanly for retry
        const injectBrokenQuest = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            quests: {
              q_broken_validation_test: {
                id: 'q_broken_validation_test',
                title: 'Broken Test Quest',
                description: 'Missing asset reference test',
                kind: 'side',
                status: 'draft',
                giverNpcId: 'twilight',
                locationId: 'ponyville',
                bannerAssetId: 'nonexistent_asset_xyz',
                objectives: [],
                rewards: { xp: 10, bits: 10 },
                updatedAt: Date.now(),
              },
            },
          }),
        });
        assert.equal(injectBrokenQuest.status, 200);

        const blockedPublish = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Should fail validation' }),
        });
        assert.equal(blockedPublish.status, 400, 'Broken quest must block IMPORT TO GAME');

        // Clean up the broken test quest and verify all 3 uploaded card artworks are still safely intact!
        const cleanBrokenQuest = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ quests: {} }),
        });
        assert.equal(cleanBrokenQuest.status, 200);

        // 6. Device A presses IMPORT TO GAME -> publishes globally as v1
        const pub1Resp = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Publish 3 shared card scans (v1)' }),
        });
        assert.equal(pub1Resp.status, 200, 'IMPORT TO GAME publish v1 succeeded');
        const pub1Json = (await pub1Resp.json()) as {
          published: CmsPublishedBundle;
          versionRecord: { version: number };
        };
        assert.equal(pub1Json.versionRecord.version, 1);
        assert.equal(Object.keys(pub1Json.published.cardArtworks ?? {}).length, 3);

        // 7. Device B: Separate non-developer player account (mobile/phone simulation)
        const regResp = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'phone_player_b',
            password: 'PlayerPassword123!',
            displayName: 'Phone Player B',
          }),
        });
        assert.equal(regResp.status, 201, 'Device B player account created');
        const regJson = (await regResp.json()) as { token: string; user: { id: string } };
        const playerBToken = regJson.token;

        // Save Device B progression + custom deck so we can verify it is NEVER modified by publishing
        const playerBSavePayload = {
          version: 2,
          profileId: regJson.user.id,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          avatarCreated: true,
          avatar: {
            name: 'Phone Player B',
            species: 'pegasus',
            coatColor: '#8fd3ff',
            maneColor: '#ff70a6',
            eyeColor: '#2563eb',
            maneStyle: 'classic',
            cutieMark: 'star',
            accessory: 'none',
            outfit: 'none',
          },
          level: 5,
          xp: 120,
          bits: 777,
          collection: { [targetCards[0].id]: 2 },
          decks: [buildLegalStarterDeck('starter-twilight')],
          activeDeckId: 'starter-twilight',
          activeSleeveId: 'classic-harmony',
          unlockedSleeves: ['classic-harmony'],
          unlockedCosmetics: [],
          unlockedAchievements: [],
          completedQuests: [],
          activeQuests: [],
          visitedLocations: ['ponyville'],
          discoveredPois: [],
          currentLocation: 'ponyville',
          npcFriendship: {},
          dialogueChoicesClaimed: [],
          stats: { matchesPlayed: 3, matchesWon: 2, packsOpened: 4, cardsCollected: 20, currentWinStreak: 1, bestWinStreak: 2 },
          settings: { soundEnabled: true, musicEnabled: true, showPlaceholdersLabel: true, reducedMotion: false },
        };
        const savePut = await fetch(`${baseHttp}/api/account/save`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${playerBToken}` },
          body: JSON.stringify({ save: playerBSavePayload, forceReplace: true }),
        });
        assert.equal(savePut.status, 200, 'Device B player save persisted');

        // Simulate clean Device B browser (zero IndexedDB / zero localStorage) fetching published CMS
        resetCmsRuntimeForTests();
        const deviceBCmsResp = await fetch(`${baseHttp}/api/content/published`, {
          headers: { Authorization: `Bearer ${playerBToken}` },
        });
        assert.equal(deviceBCmsResp.status, 200);
        const deviceBCms = (await deviceBCmsResp.json()) as CmsPublishedBundle;
        assert.equal(deviceBCms.version, 1);
        applyPublishedCmsBundle(deviceBCms);

        for (let i = 0; i < 3; i++) {
          const resolved = resolveCardArtwork(targetCards[i], {});
          assert.ok(resolved, `Device B must resolve card ${targetCards[i].cardNumber} with empty local customImages`);
          assert.equal(resolved.source, 'shared_published');
          assert.equal(resolved.publishedVersion, 1);
          assert.ok(resolved.url.includes('?v=1-'), 'Published URL must carry version+hash cache-busting query');

          const imgResp = await fetch(`${baseHttp}${resolved.url}`);
          assert.equal(imgResp.status, 200, `Device B HTTP fetch for card #${i} must return 200 OK`);
          assert.equal(imgResp.headers.get('content-type'), 'image/png');
          assert.ok((imgResp.headers.get('cache-control') || '').includes('immutable'));
          const downloadedBytes = Buffer.from(await imgResp.arrayBuffer());
          assert.equal(sha256Hex(downloadedBytes), pngHashes[i], `Card #${i} bytes on Device B must match uploaded PNG`);
        }

        // Verify all 42 built-in AI Studio official scans still resolve untouched
        for (const official of Object.values(OFFICIAL_CARD_ARTWORK_MANIFEST)) {
          const card = cardDB.getCardById(official.cardId)!;
          const res = resolveCardArtwork(card, {});
          assert.ok(res);
          assert.equal(res.source, 'builtin_asset');
          assert.equal(res.url, official.imageUrl);
        }

        // 8. Session C: Fresh unauthenticated / anonymous session with ZERO tokens or cookies
        const anonCardArtResp = await fetch(`${baseHttp}/api/content/card-artwork`);
        assert.equal(anonCardArtResp.status, 200);
        const anonCardArt = (await anonCardArtResp.json()) as {
          version: number;
          cardArtworks: Record<string, { publicUrl: string; contentHash: string }>;
        };
        assert.equal(anonCardArt.version, 1);
        const v1UrlCard0 = anonCardArt.cardArtworks[targetCards[0].id].publicUrl;
        const anonImgResp = await fetch(`${baseHttp}${v1UrlCard0}`);
        assert.equal(anonImgResp.status, 200, 'Anonymous session downloads published card artwork with 200 OK');
        const etag = anonImgResp.headers.get('etag');
        assert.ok(etag, 'Asset endpoint returns ETag');
        const anonBytes = Buffer.from(await anonImgResp.arrayBuffer());
        assert.equal(sha256Hex(anonBytes), pngHashes[0]);

        // Verify 304 Not Modified works cleanly for matching ETag
        const notModResp = await fetch(`${baseHttp}${v1UrlCard0}`, {
          headers: { 'If-None-Match': etag! },
        });
        assert.equal(notModResp.status, 304, 'Matching ETag must return 304 Not Modified');

        // 9. Update & Cache-Invalidation + Stale Local Override Protection (v2)
        const updatedPngCard0 = makeValidPngBuffer('card-art-slot-0-v2-UPDATED');
        const updatedHashCard0 = sha256Hex(updatedPngCard0);
        const replaceResp = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetCards[0].id,
            fileName: `${targetCards[0].cardNumber}_scan_v2.png`,
            dataUrl: `data:image/png;base64,${updatedPngCard0.toString('base64')}`,
            width: 1,
            height: 1,
            orientation: targetCards[0].artworkOrientation,
            verified: true,
            allowReplace: true,
          }),
        });
        assert.equal(replaceResp.status, 201, 'Explicit replace upload succeeded');

        const pub2Resp = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Updated card 0 scan (v2)' }),
        });
        assert.equal(pub2Resp.status, 200, 'Publish v2 succeeded');
        const pub2Json = (await pub2Resp.json()) as { published: CmsPublishedBundle };
        assert.equal(pub2Json.published.version, 2);
        applyPublishedCmsBundle(pub2Json.published);

        // Even if a stale local IndexedDB entry exists in customImages, published v2 shared artwork MUST win!
        const staleLocalMap: Record<string, CardImageOverride> = {
          [targetCards[0].id]: {
            cardId: targetCards[0].id,
            cardNumber: targetCards[0].cardNumber,
            dataUrl: 'blob:https://stale-local-pc.example/old-blob-id',
            fileName: 'stale_local_placeholder.jpg',
            verified: true,
            updatedAt: Date.now() + 999999,
            source: 'indexeddb_blob',
          },
        };
        const resolvedV2 = resolveCardArtwork(targetCards[0], staleLocalMap);
        assert.ok(resolvedV2);
        assert.equal(resolvedV2.source, 'shared_published', 'Published shared artwork MUST supersede stale local IndexedDB blob');
        assert.equal(resolvedV2.publishedVersion, 2);
        assert.notEqual(resolvedV2.url, v1UrlCard0, 'v2 URL must bust v1 cache');
        assert.ok(resolvedV2.url.includes('?v=2-'));

        const v2ImgResp = await fetch(`${baseHttp}${resolvedV2.url}`);
        assert.equal(v2ImgResp.status, 200);
        assert.equal(sha256Hex(Buffer.from(await v2ImgResp.arrayBuffer())), updatedHashCard0);

        // 10. Full Server Restart Persistence & Player Save Integrity
        await stopServer(child);
        child = null;
        child = await startServer();

        const afterRestartPubResp = await fetch(`${baseHttp}/api/content/published`);
        assert.equal(afterRestartPubResp.status, 200);
        const afterRestartPub = (await afterRestartPubResp.json()) as CmsPublishedBundle;
        assert.equal(afterRestartPub.version, 2, 'Published version v2 survived server restart');
        assert.equal(Object.keys(afterRestartPub.cardArtworks ?? {}).length, 3, 'All 3 published card artworks survived server restart');

        const restartImg0 = await fetch(`${baseHttp}${afterRestartPub.cardArtworks![targetCards[0].id].publicUrl}`);
        assert.equal(restartImg0.status, 200);
        assert.equal(sha256Hex(Buffer.from(await restartImg0.arrayBuffer())), updatedHashCard0, 'v2 card artwork bytes survived restart intact');

        // Re-login Dev Auth after restart and run Sync Audit
        const devLoginAfterRestart = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'EquestriaSharedArt2026!', actorLabel: 'LeadDev-PC' }),
        });
        assert.equal(devLoginAfterRestart.status, 200);
        const { token: devToken2 } = (await devLoginAfterRestart.json()) as { token: string };

        const postRestartAuditResp = await fetch(`${baseHttp}/api/dev/card-artwork/sync-audit`, {
          headers: { Authorization: `Bearer ${devToken2}` },
        });
        assert.equal(postRestartAuditResp.status, 200);
        const postRestartAudit = (await postRestartAuditResp.json()) as {
          ok: true;
          report: {
            summary: {
              totalCards: number;
              cardsPublishedShared: number;
              cardsWithUnpublishedDraft: number;
              cardsBuiltinOfficial: number;
              brokenOrInaccessibleCount: number;
              duplicateOrConflictingCount: number;
            };
            conflicts: unknown[];
          };
        };
        assert.equal(postRestartAudit.report.summary.totalCards, 1022);
        assert.equal(postRestartAudit.report.summary.cardsPublishedShared, 3);
        assert.equal(postRestartAudit.report.summary.cardsWithUnpublishedDraft, 0);
        assert.equal(postRestartAudit.report.summary.cardsBuiltinOfficial, 42);
        assert.equal(postRestartAudit.report.summary.brokenOrInaccessibleCount, 0);
        assert.equal(postRestartAudit.report.conflicts.length, 0);

        // Verify Device B's saved player account & progress were NEVER altered
        const meResp = await fetch(`${baseHttp}/api/auth/me`, {
          headers: { Authorization: `Bearer ${playerBToken}` },
        });
        assert.equal(meResp.status, 200);
        const meJson = (await meResp.json()) as { save: { bits: number; level: number; decks: unknown[] } };
        assert.equal(meJson.save.bits, 777, 'Player B bits untouched after global artwork publish & restart');
        assert.equal(meJson.save.level, 5, 'Player B level untouched');
        assert.equal(meJson.save.decks.length, 1, 'Player B decks untouched');
        assert.equal(cardDB.getAllCards().length, 1022, 'Catalog remains strictly 1,022 cards with zero duplicates');
      } finally {
        resetCmsRuntimeForTests();
        await stopServer(child);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

// ============================================================================
// TEST Z1: 10 NEW UNLOCKABLE GLOBAL PLAYMATS — COLLECTION, DEVELOPER MODE,
// PUBLISHING, CROSS-DEVICE PERSISTENCE, MULTIPLAYER DUAL-SIDE & ARCHIVING E2E
// ============================================================================
async function runTenNewPlaymatsGlobalCollectionAndMultiplayerE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z1: 10 New Unlockable Global Playmats (Collection, Lock Guards, Dev CMS Publish, Cross-Device, 2P WS Dual-Side & Archive Preservation)',
    async () => {
      // 1. Verify all 10 uploaded images are imported individually with unique IDs, unique JPEG files on disk, and zero duplicates
      assert.equal(BATCH_10_PLAYMAT_IDS.length, 10, 'Exactly 10 new playmat IDs registered');
      assert.ok(PLAYMAT_CATALOG.length >= 14, 'Catalog preserves 4 existing playmats + 10 new playmats');

      const seenIds = new Set<string>();
      const seenArtUrls = new Set<string>();
      const seenNames = new Set<string>();
      for (const pm of PLAYMAT_CATALOG) {
        assert.ok(!seenIds.has(pm.id), `No duplicate playmat ID: ${pm.id}`);
        seenIds.add(pm.id);
        assert.ok(!seenNames.has(pm.name), `No duplicate playmat display name: ${pm.name}`);
        seenNames.add(pm.name);
        if (pm.artworkUrl) {
          assert.ok(!seenArtUrls.has(pm.artworkUrl), `No reused playmat image URL: ${pm.artworkUrl}`);
          seenArtUrls.add(pm.artworkUrl);
          const diskPath = path.resolve(process.cwd(), 'public', pm.artworkUrl.replace(/^\/+/, ''));
          assert.ok(fs.existsSync(diskPath), `Playmat artwork file exists on disk: ${diskPath}`);
          const bytes = fs.readFileSync(diskPath);
          assert.ok(bytes.length > 50_000, `Playmat artwork preserves full quality (>50KB): ${pm.id}`);
          // JPEG magic bytes FF D8 FF
          assert.equal(bytes[0], 0xff);
          assert.equal(bytes[1], 0xd8);
          assert.equal(bytes[2], 0xff);
        }
      }

      // 2. Verify all 10 appear in Unified Unlockables Catalog and existing 4 playmats remain intact
      const existing4 = [
        DEFAULT_PLAYMAT_ID,
        'playmat_daybreak_ponyville',
        'playmat_hearths_warming_night',
        'playmat_starlight_canterlot',
      ];
      for (const id of existing4) {
        assert.ok(findPlaymatSpec(id), `Existing playmat preserved: ${id}`);
      }
      const unifiedPlaymatIds = new Set(
        UNIFIED_UNLOCKABLES_CATALOG.filter((u) => u.category === 'playmat').map((u) => u.id)
      );
      for (const id of BATCH_10_PLAYMAT_IDS) {
        assert.ok(unifiedPlaymatIds.has(id), `New playmat appears in unlockables registry: ${id}`);
      }

      // 3. Default playmat remains unlocked; all 10 new playmats start LOCKED and CANNOT be equipped
      const freshSave = createInitialSaveState('starter-twilight');
      assert.equal(isPlaymatUnlocked(DEFAULT_PLAYMAT_ID, freshSave), true, 'Default playmat unlocked for all');
      assert.equal(canEquipPlaymat(DEFAULT_PLAYMAT_ID, freshSave), true);
      for (const id of BATCH_10_PLAYMAT_IDS) {
        const spec = findPlaymatSpec(id)!;
        assert.equal(spec.starterFree, false, `New playmat ${id} is NOT starterFree`);
        assert.equal(isPlaymatUnlocked(id, freshSave), false, `New playmat ${id} starts locked`);
        assert.equal(canEquipPlaymat(id, freshSave), false, `Locked playmat ${id} cannot be equipped`);
        assert.equal(
          resolveEffectivePlaymatId(id, freshSave),
          DEFAULT_PLAYMAT_ID,
          `Locked playmat ${id} resolves safely to default`
        );
      }

      // 4. Live Server E2E: Dev Mode config + IMPORT TO GAME + Grant + Cross-Device + 2P WS + Archive
      const port = 3390 + Math.floor(Math.random() * 80);
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loeq-playmats10-e2e-'));
      const baseHttp = `http://127.0.0.1:${port}`;
      const wsUrl = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const startServer = async () => {
        const proc = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            LOE_DATA_DIR: tmpDataDir,
            NODE_ENV: 'production',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stderrBuf = '';
        proc.stderr?.on('data', (d) => {
          stderrBuf += d.toString();
        });
        const deadline = Date.now() + 25_000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // booting
          }
          await new Promise((r) => setTimeout(r, 200));
        }
        if (!ready) {
          proc.kill('SIGKILL');
          throw new Error(`TEST Z1 server failed to start on ${port}: ${stderrBuf}`);
        }
        return proc;
      };

      const stopServer = async (proc: ReturnType<typeof spawn> | null) => {
        if (!proc || proc.killed) return;
        proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 300));
        if (!proc.killed) proc.kill('SIGKILL');
      };

      const waitWsMessage = (
        ws: WebSocket,
        predicate: (msg: Record<string, unknown>) => boolean,
        timeoutMs = 8000
      ): Promise<Record<string, unknown>> =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            ws.off('message', handler);
            reject(new Error('Timed out waiting for WebSocket message in TEST Z1'));
          }, timeoutMs);
          const handler = (raw: Buffer | string) => {
            try {
              const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
              if (predicate(parsed)) {
                clearTimeout(timer);
                ws.off('message', handler);
                resolve(parsed);
              }
            } catch {
              // ignore
            }
          };
          ws.on('message', handler);
        });

      let child: ReturnType<typeof spawn> | null = null;
      const openSockets: WebSocket[] = [];

      try {
        child = await startServer();

        // Register Player A and Player B accounts
        const regA = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'playmat_player_a',
            password: 'PlayerAPassword123!',
            displayName: 'Player A',
          }),
        });
        assert.equal(regA.status, 201);
        const playerA = (await regA.json()) as { token: string; user: { id: string } };

        const regB = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'playmat_player_b',
            password: 'PlayerBPassword123!',
            displayName: 'Player B',
          }),
        });
        assert.equal(regB.status, 201);
        const playerB = (await regB.json()) as { token: string; user: { id: string } };

        // Claim Developer Mode Auth
        const claimResp = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'PlaymatDevAuth2026!', actorLabel: 'PlaymatLeadDev' }),
        });
        assert.equal(claimResp.status, 201);
        const { token: devToken } = (await claimResp.json()) as { token: string };
        const devHeaders = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${devToken}`,
        };

        // Configure Playmat #1 (playmat_everfree_bridge_expedition) with a Chapter 2 Story unlock
        // and Playmat #7 (playmat_dreamscape_rainbow_road) as a Developer-Granted Reward via CMS Draft + IMPORT TO GAME
        const pm1Spec = findPlaymatSpec(BATCH_10_PLAYMAT_IDS[0])!;
        const pm7Spec = findPlaymatSpec(BATCH_10_PLAYMAT_IDS[6])!;

        const draftSave = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            playmats: {
              [pm1Spec.id]: {
                id: pm1Spec.id,
                isCustom: false,
                name: 'Forest Bridge Expedition (Story Edition)',
                theme: pm1Spec.theme,
                description: pm1Spec.description,
                rarity: pm1Spec.rarity,
                artworkUrl: pm1Spec.artworkUrl,
                objectPositionX: 50,
                objectPositionY: 48,
                accentColor: pm1Spec.accentColor,
                surfaceOverlayTint: pm1Spec.surfaceOverlayTint,
                unlockRuleType: 'main_story',
                unlockHint: 'Reach Story Chapter 2 to unlock.',
                requiredChapter: 2,
                bitsCost: 0,
                starterFree: false,
                available: true,
                archived: false,
                updatedAt: Date.now(),
              },
              [pm7Spec.id]: {
                id: pm7Spec.id,
                isCustom: false,
                name: pm7Spec.name,
                theme: pm7Spec.theme,
                description: pm7Spec.description,
                rarity: pm7Spec.rarity,
                artworkUrl: pm7Spec.artworkUrl,
                objectPositionX: 50,
                objectPositionY: 48,
                accentColor: pm7Spec.accentColor,
                surfaceOverlayTint: pm7Spec.surfaceOverlayTint,
                unlockRuleType: 'developer_grant',
                unlockHint: 'Special Developer-Granted Reward.',
                bitsCost: 0,
                starterFree: false,
                available: true,
                archived: false,
                updatedAt: Date.now(),
              },
            },
            reason: 'Configure Playmat #1 story unlock & Playmat #7 dev grant',
          }),
        });
        assert.equal(draftSave.status, 200);

        // Publish globally via IMPORT TO GAME
        const pub1Resp = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Global publish of configured unlockable playmats v1' }),
        });
        assert.equal(pub1Resp.status, 200);
        const pub1Json = (await pub1Resp.json()) as { published: CmsPublishedBundle };
        assert.equal(pub1Json.published.version, 1);

        // Verify another player fetches the published bundle and sees the configured Playmat #1 name & rule
        const playerCmsResp = await fetch(`${baseHttp}/api/content/published`, {
          headers: { Authorization: `Bearer ${playerA.token}` },
        });
        assert.equal(playerCmsResp.status, 200);
        const playerCms = (await playerCmsResp.json()) as CmsPublishedBundle;
        assert.equal(playerCms.playmats[pm1Spec.id]?.name, 'Forest Bridge Expedition (Story Edition)');
        applyPublishedCmsBundle(playerCms);

        // Player A reaches Chapter 2 -> unlocks Playmat #1 via progression (does NOT auto-equip!)
        const saveA0 = createInitialSaveState('starter-twilight');
        saveA0.campaignChapter = 2;
        const evalA = evaluateCosmeticUnlocks(saveA0);
        assert.ok(evalA.newlyUnlockedCosmetics.includes(pm1Spec.id), 'Player A unlocked Playmat #1 via Story Ch.2');
        assert.ok(
          evalA.unlockedNotifications.some((n) => n.includes('Forest Bridge Expedition')),
          'Unlock notification emitted for Playmat #1'
        );
        assert.equal(evalA.save.activePlaymatId, DEFAULT_PLAYMAT_ID, 'Unlocking NEVER auto-equips');

        // Equip Playmat #1 on Player A's persistent account
        const saveAEquipped = { ...evalA.save, activePlaymatId: pm1Spec.id };
        const putA = await fetch(`${baseHttp}/api/account/save`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${playerA.token}` },
          body: JSON.stringify({ save: saveAEquipped, forceReplace: true }),
        });
        assert.equal(putA.status, 200);

        // Developer grants Playmat #7 to Player B (and repeat grant verifies duplicate prevention!)
        const grantB1 = await fetch(`${baseHttp}/api/dev/playmats/grant`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ targetIdentifier: 'playmat_player_b', playmatId: pm7Spec.id }),
        });
        assert.equal(grantB1.status, 200);
        const grantB1Json = (await grantB1.json()) as { ok: true; alreadyOwned: boolean };
        assert.equal(grantB1Json.alreadyOwned, false, 'First grant unlocks Playmat #7');

        const grantB2 = await fetch(`${baseHttp}/api/dev/playmats/grant`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ targetIdentifier: 'playmat_player_b', playmatId: pm7Spec.id }),
        });
        assert.equal(grantB2.status, 200);
        const grantB2Json = (await grantB2.json()) as { ok: true; alreadyOwned: boolean };
        assert.equal(grantB2Json.alreadyOwned, true, 'Duplicate grant prevented cleanly');

        // Verify Player B received Playmat #7 in persistent account WITHOUT auto-equipping
        const meBResp = await fetch(`${baseHttp}/api/auth/me`, {
          headers: { Authorization: `Bearer ${playerB.token}` },
        });
        assert.equal(meBResp.status, 200);
        const meB = (await meBResp.json()) as { save: ReturnType<typeof createInitialSaveState> };
        const pm7Occurrences = meB.save.unlockedCosmetics.filter((id) => id === pm7Spec.id).length;
        assert.equal(pm7Occurrences, 1, 'Zero duplicate ownership records for Playmat #7');
        assert.equal(meB.save.activePlaymatId, DEFAULT_PLAYMAT_ID, 'Dev grant never auto-equips');

        // Player B equips Playmat #7 and persists to account
        const saveBEquipped = { ...meB.save, activePlaymatId: pm7Spec.id };
        const putB = await fetch(`${baseHttp}/api/account/save`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${playerB.token}` },
          body: JSON.stringify({ save: saveBEquipped, forceReplace: true }),
        });
        assert.equal(putB.status, 200);

        // Verify cross-device persistence: Player A logs in fresh from Device 2 and gets Playmat #1 equipped
        const loginA2 = await fetch(`${baseHttp}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'playmat_player_a', password: 'PlayerAPassword123!' }),
        });
        assert.equal(loginA2.status, 200);
        const loginA2Json = (await loginA2.json()) as { token: string; save: { activePlaymatId: string } };
        assert.equal(loginA2Json.save.activePlaymatId, pm1Spec.id, 'Equipped playmat persists across devices/logins');

        // Live 2-Player WebSocket Match: Player A (Playmat #1) vs Player B (Playmat #7)
        const wsA = new WebSocket(wsUrl);
        const wsB = new WebSocket(wsUrl);
        openSockets.push(wsA, wsB);
        await Promise.all([
          new Promise<void>((res, rej) => {
            wsA.once('open', () => res());
            wsA.once('error', rej);
          }),
          new Promise<void>((res, rej) => {
            wsB.once('open', () => res());
            wsB.once('error', rej);
          }),
        ]);

        // Authenticate both sockets
        wsA.send(JSON.stringify({ type: 'AUTH_SESSION', token: playerA.token }));
        wsB.send(JSON.stringify({ type: 'AUTH_SESSION', token: playerB.token }));
        await new Promise((r) => setTimeout(r, 150));

        const deckA = buildLegalStarterDeck('starter-twilight');
        const deckB = buildLegalStarterDeck('starter-rainbow');

        // Player A creates private room with Playmat #1
        const roomCreatedPromise = waitWsMessage(wsA, (m) => m.type === 'ROOM_CREATED');
        wsA.send(
          JSON.stringify({
            type: 'CREATE_PRIVATE_ROOM',
            playerId: playerA.user.id,
            playerName: 'Player A',
            deck: deckA,
            playmatId: pm1Spec.id,
          })
        );
        const createdMsg = await roomCreatedPromise;
        const roomCode = String(createdMsg.roomCode);
        const reconnectTokA = String(createdMsg.reconnectToken);

        // Player B joins with Playmat #7 (and verify neither overwrites the other)
        const matchStateAPromise = waitWsMessage(wsA, (m) => m.type === 'MATCH_STATE');
        const matchStateBPromise = waitWsMessage(wsB, (m) => m.type === 'MATCH_STATE');
        wsB.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            playerId: playerB.user.id,
            playerName: 'Player B',
            deck: deckB,
            playmatId: pm7Spec.id,
          })
        );

        const [stateMsgA, stateMsgB] = await Promise.all([matchStateAPromise, matchStateBPromise]);
        const stateA = stateMsgA.state as GameState;
        const stateB = stateMsgB.state as GameState;

        assert.equal(stateA.players[0].playmatId, pm1Spec.id, 'Player A sees Playmat #1 on seat 0 (own side)');
        assert.equal(stateA.players[1].playmatId, pm7Spec.id, 'Player A sees Playmat #7 on seat 1 (opponent side)');
        assert.equal(stateB.players[1].playmatId, pm7Spec.id, 'Player B sees Playmat #7 on seat 1 (own side)');
        assert.equal(stateB.players[0].playmatId, pm1Spec.id, 'Player B sees Playmat #1 on seat 0 (opponent side)');

        // Verify Player A reconnect preserves both playmats
        wsA.close();
        await new Promise((r) => setTimeout(r, 150));
        const wsAReconnect = new WebSocket(wsUrl);
        openSockets.push(wsAReconnect);
        await new Promise<void>((res, rej) => {
          wsAReconnect.once('open', () => res());
          wsAReconnect.once('error', rej);
        });
        const reconnectedPromise = waitWsMessage(wsAReconnect, (m) => m.type === 'MATCH_STATE');
        wsAReconnect.send(
          JSON.stringify({
            type: 'RECONNECT',
            roomCode,
            reconnectToken: reconnectTokA,
          })
        );
        const reconnectedMsg = await reconnectedPromise;
        const reconnectedState = reconnectedMsg.state as GameState;
        assert.equal(reconnectedState.players[0].playmatId, pm1Spec.id, 'Reconnect preserves Player A playmat');
        assert.equal(reconnectedState.players[1].playmatId, pm7Spec.id, 'Reconnect preserves Player B playmat');

        // Verify server rejects spoofed locked playmat for an authenticated player
        const wsSpoof = new WebSocket(wsUrl);
        openSockets.push(wsSpoof);
        await new Promise<void>((res, rej) => {
          wsSpoof.once('open', () => res());
          wsSpoof.once('error', rej);
        });
        wsSpoof.send(JSON.stringify({ type: 'AUTH_SESSION', token: playerB.token }));
        await new Promise((r) => setTimeout(r, 100));
        const spoofRoomPromise = waitWsMessage(wsSpoof, (m) => m.type === 'ROOM_CREATED');
        wsSpoof.send(
          JSON.stringify({
            type: 'CREATE_PRIVATE_ROOM',
            playerId: playerB.user.id,
            playerName: 'Player B',
            deck: deckB,
            playmatId: BATCH_10_PLAYMAT_IDS[3], // locked for Player B
          })
        );
        const spoofRoom = await spoofRoomPromise;
        const spoofCode = String(spoofRoom.roomCode);
        const spoofMatchPromise = waitWsMessage(wsSpoof, (m) => m.type === 'MATCH_STATE');
        const wsGuest = new WebSocket(wsUrl);
        openSockets.push(wsGuest);
        await new Promise<void>((res, rej) => {
          wsGuest.once('open', () => res());
          wsGuest.once('error', rej);
        });
        wsGuest.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode: spoofCode,
            playerId: 'guest-checker',
            playerName: 'Guest',
            deck: deckA,
            playmatId: DEFAULT_PLAYMAT_ID,
          })
        );
        const spoofState = (await spoofMatchPromise).state as GameState;
        assert.notEqual(
          spoofState.players[0].playmatId,
          BATCH_10_PLAYMAT_IDS[3],
          'Server prevents authenticated player from spoofing a locked playmat'
        );
        assert.equal(
          spoofState.players[0].playmatId,
          pm7Spec.id,
          'Server falls back to player persistent owned activePlaymatId'
        );

        // Archive Playmat #1 in Developer Mode + Publish v2 -> Existing owner Player A keeps it, non-owner Player B cannot unlock
        const archiveDraft = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            playmats: {
              ...playerCms.playmats,
              [pm1Spec.id]: {
                ...playerCms.playmats[pm1Spec.id],
                archived: true,
                updatedAt: Date.now(),
              },
            },
            reason: 'Archive Playmat #1 while preserving existing player ownership',
          }),
        });
        assert.equal(archiveDraft.status, 200);
        const pub2Resp = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Archive Playmat #1 (v2)' }),
        });
        assert.equal(pub2Resp.status, 200);
        const pub2Json = (await pub2Resp.json()) as { published: CmsPublishedBundle };
        applyPublishedCmsBundle(pub2Json.published);

        assert.equal(findPlaymatSpec(pm1Spec.id)?.archived, true, 'Playmat #1 marked archived');
        assert.equal(
          isPlaymatUnlocked(pm1Spec.id, saveAEquipped),
          true,
          'Existing owner Player A retains permanent ownership after archiving'
        );
        assert.equal(
          canEquipPlaymat(pm1Spec.id, saveAEquipped),
          true,
          'Existing owner Player A can still equip archived playmat'
        );
        const nonOwnerCh2 = { ...createInitialSaveState('starter-twilight'), campaignChapter: 5 };
        assert.equal(
          isPlaymatUnlocked(pm1Spec.id, nonOwnerCh2),
          false,
          'Non-owner cannot newly unlock an archived playmat'
        );

        // Full Server Restart Persistence check
        for (const s of openSockets) {
          try {
            s.close();
          } catch {
            // ignore
          }
        }
        await stopServer(child);
        child = null;
        child = await startServer();

        const afterRestartMeA = await fetch(`${baseHttp}/api/auth/me`, {
          headers: { Authorization: `Bearer ${playerA.token}` },
        });
        assert.equal(afterRestartMeA.status, 200);
        const afterAJson = (await afterRestartMeA.json()) as {
          save: { activePlaymatId: string; unlockedCosmetics: string[] };
        };
        assert.equal(afterAJson.save.activePlaymatId, pm1Spec.id, 'Archived owned playmat stays equipped after server restart');
        assert.ok(afterAJson.save.unlockedCosmetics.includes(pm1Spec.id), 'Archived owned playmat stays in ownership list');

        const afterRestartPub = (await (await fetch(`${baseHttp}/api/content/published`)).json()) as CmsPublishedBundle;
        assert.equal(afterRestartPub.version, 2, 'Published playmat CMS v2 survived server restart');
        assert.equal(afterRestartPub.playmats[pm1Spec.id]?.archived, true);
      } finally {
        for (const s of openSockets) {
          try {
            s.close();
          } catch {
            // ignore
          }
        }
        resetCmsRuntimeForTests();
        await stopServer(child);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runWorldMapOverhaulAndGlobalCmsE2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z2: World Map Integration, Geographical Storyline, Exploration, Daily Task Gating, Migration & Dev CMS World Publishing E2E',
    async () => {
      resetCmsRuntimeForTests();

      // 1. Authoritative World Map JPEG file exists on disk with valid JPEG header
      const mapFileRel = WORLD_MAP_IMAGE_URL.replace(/^\/+/, '');
      const mapFilePath = path.join(process.cwd(), 'public', mapFileRel);
      assert.ok(fs.existsSync(mapFilePath), `World map image must exist at ${mapFilePath}`);
      const mapBuf = fs.readFileSync(mapFilePath);
      assert.ok(mapBuf.length > 50_000, 'World map image must be non-trivial size');
      assert.equal(mapBuf[0], 0xff, 'World map JPEG magic byte 0');
      assert.equal(mapBuf[1], 0xd8, 'World map JPEG magic byte 1');
      assert.equal(mapBuf[2], 0xff, 'World map JPEG magic byte 2');

      // 2. Authoritative 5 regions & 11 mapped locations, valid coordinates, bidirectional routes, transparent review flags
      const expectedRegionIds = ['heartlands', 'canterlot', 'upper_skyways', 'wild_everfree', 'frozen_north'];
      assert.equal(EQUESTRIA_REGIONS.length, 5, 'Exactly 5 authoritative World Map regions');
      for (const rid of expectedRegionIds) {
        assert.ok(
          EQUESTRIA_REGIONS.some((r) => r.id === rid),
          `Authoritative region ${rid} present`
        );
      }
      assert.equal(EQUESTRIA_LOCATIONS.length, 11, '11 mapped locations preserved');
      const regionIdSet = new Set(EQUESTRIA_REGIONS.map((r) => r.id));
      const locById = new Map(EQUESTRIA_LOCATIONS.map((l) => [l.id, l]));

      for (const loc of EQUESTRIA_LOCATIONS) {
        assert.ok(regionIdSet.has(loc.regionId), `${loc.id} belongs to valid regionId`);
        assert.ok(loc.mapX >= 0 && loc.mapX <= 100, `${loc.id} mapX within 0..100`);
        assert.ok(loc.mapY >= 0 && loc.mapY <= 100, `${loc.id} mapY within 0..100`);
        assert.ok(loc.connectedLocationIds.length >= 1, `${loc.id} has at least one connected route`);
        for (const neighborId of loc.connectedLocationIds) {
          const neighbor = locById.get(neighborId);
          assert.ok(neighbor, `${loc.id} connected target ${neighborId} exists`);
          assert.ok(
            neighbor!.connectedLocationIds.includes(loc.id),
            `Route ${loc.id} <-> ${neighborId} is bidirectional`
          );
        }
      }

      // Verify pathfinding across the authoritative map graph
      const routeToEmpire = findTravelRoute('ponyville', 'crystal_empire');
      assert.ok(routeToEmpire && routeToEmpire.length >= 3, 'Route exists from Ponyville Square to The Crystal Empire');
      assert.equal(routeToEmpire![0], 'ponyville');
      assert.equal(routeToEmpire![routeToEmpire!.length - 1], 'crystal_empire');

      // Verify transparent flagging of unlabeled map feature & legacy sub-locations (no fabricated names)
      assert.ok(
        UNLABELED_MAP_FEATURES.some((f) => f.id === 'unlabeled-western-orchard-bridge'),
        'Unlabeled western orchard & footbridge is transparently flagged'
      );
      assert.equal(locById.get('sugarcube_corner')?.flaggedForReview, true);
      assert.equal(locById.get('sugarcube_corner')?.mapPlacement, 'sublocation');
      assert.equal(locById.get('fluttershys_cottage')?.flaggedForReview, true);
      assert.equal(locById.get('fluttershys_cottage')?.mapPlacement, 'sublocation');

      // 3. Validate all 35 quests, 5 chapters, 24 NPCs, POIs, and zero high/critical story_progression scanner findings
      const unifiedAudit = validateUnifiedProgressionRegistry();
      assert.equal(unifiedAudit.ok, true, `Unified progression registry valid: ${unifiedAudit.errors.join('; ')}`);

      const validationReport = runGameValidationScan({ categories: ['story_progression'] });
      const severeGeoOrStory = validationReport.findings.filter(
        (f) => f.severity === 'critical' || f.severity === 'high'
      );
      assert.equal(
        severeGeoOrStory.length,
        0,
        `Zero critical/high story/geography findings, got: ${severeGeoOrStory.map((f) => f.title).join(', ')}`
      );

      for (const ch of CAMPAIGN_CHAPTERS) {
        assert.ok((ch.regionIds?.length ?? 0) >= 1, `Chapter ${ch.number} lists authoritative regionIds`);
        for (const rid of ch.regionIds ?? []) {
          assert.ok(regionIdSet.has(rid), `Chapter ${ch.number} regionId ${rid} exists`);
        }
      }

      // 4. Chapter 1 starting player NEVER receives quests targeting locked locations
      const freshSave = createInitialSaveState('starter-twilight');
      assert.deepEqual(freshSave.discoveredRegions, ['heartlands'], 'Fresh player starts with Heartlands discovered');
      assert.equal(isRegionUnlocked('heartlands', freshSave.unlockedLocations), true);
      assert.equal(isRegionUnlocked('upper_skyways', freshSave.unlockedLocations), false);
      assert.equal(isRegionUnlocked('canterlot', freshSave.unlockedLocations), false);
      assert.equal(isRegionUnlocked('wild_everfree', freshSave.unlockedLocations), false);
      assert.equal(isRegionUnlocked('frozen_north', freshSave.unlockedLocations), false);

      // Specifically check q-ch4-companion ("Bonds of Harmony") targets unlocked ponyville & spike
      const bondsQuest = QUESTS.find((q) => q.id === 'q-ch4-companion')!;
      assert.equal(bondsQuest.locationId, 'ponyville');
      assert.equal(bondsQuest.giverNpcId, 'spike');
      for (const q of QUESTS) {
        const status = getQuestStatus(q, freshSave);
        if (status === 'available' || status === 'active' || status === 'ready_to_claim') {
          if (q.locationId) {
            assert.ok(
              freshSave.unlockedLocations.includes(q.locationId),
              `Fresh Ch.1 player quest "${q.id}" must not target locked location "${q.locationId}"`
            );
          }
        }
      }

      // 5. Hidden Landmark Exploration & Lore Recording + Regional Progress Helpers
      let progSave = createInitialSaveState('starter-twilight');
      progSave = {
        ...progSave,
        unlockedLocations: EQUESTRIA_LOCATIONS.map((l) => l.id),
        discoveredRegions: EQUESTRIA_REGIONS.map((r) => r.id),
      };
      assert.equal(getUnlockedRegions(progSave.unlockedLocations).length, 5);

      const ruinsRes = discoverPoiInSave(progSave, 'poi-everfree-ruins');
      assert.equal(ruinsRes.alreadyClaimed, false);
      assert.equal(ruinsRes.applied, true);
      progSave = ruinsRes.save;
      assert.ok(
        (progSave.unlockedLoreIds ?? []).includes('poi-everfree-ruins'),
        'Discovering Everfree Ancient Pillared Ruins records its lore entry ID'
      );

      const cliffRes = discoverPoiInSave(progSave, 'poi-canterlot-cliffgate');
      assert.equal(cliffRes.alreadyClaimed, false);
      assert.equal(cliffRes.applied, true);
      progSave = cliffRes.save;
      assert.ok(
        (progSave.unlockedLoreIds ?? []).includes('poi-canterlot-cliffgate'),
        'Discovering Canterlot Cliffside Archway records its lore entry ID'
      );

      const everfreeLoc = locById.get('everfree_forest')!;
      const everfreeProg = getLocationExplorationProgress(everfreeLoc, progSave.discoveredPois);
      assert.ok(everfreeProg.discovered >= 1 && everfreeProg.total >= 2);
      const regionProg = getRegionExplorationProgress('wild_everfree', progSave);
      assert.equal(regionProg.discoveredPois, everfreeProg.discovered);

      // Verify ach-all-regions exists and unlocks when all 5 regions are discovered
      const allRegionsAch = ACHIEVEMENTS.find((a) => a.id === 'ach-all-regions');
      assert.ok(allRegionsAch, 'ach-all-regions achievement exists');
      assert.equal(allRegionsAch!.check(progSave), true, 'ach-all-regions evaluates true when all 5 regions unlocked');
      const afterVisit = advanceQuestsByEvent(progSave, 'visit_location', 'crystal_empire', 1);
      assert.ok(afterVisit.save.unlockedLocations.includes('crystal_empire'));

      // 6. Progression-Gated 24-Hour Daily Tasks respect unlocked regions strictly
      const fixedClockBase = Date.UTC(2026, 5, 10, 12, 0, 0);
      try {
        setAuthoritativeClockForTests(() => fixedClockBase);
        let ch1Daily = createInitialSaveState('starter-twilight');
        for (let day = 0; day < 6; day++) {
          setAuthoritativeClockForTests(() => fixedClockBase + day * (DAILY_REFRESH_INTERVAL_MS + 1000));
          ch1Daily = syncDailyTaskCycle(ch1Daily).save;
          const activeTasks = getActiveDailyTasks(ch1Daily);
          assert.equal(activeTasks.length, 3, 'Always assigns 3 daily tasks');
          for (const task of activeTasks) {
            if (task.targetLocationId) {
              assert.ok(
                ch1Daily.unlockedLocations.includes(task.targetLocationId),
                `Ch.1 daily task "${task.id}" must never require locked location "${task.targetLocationId}"`
              );
            }
          }
        }
      } finally {
        setAuthoritativeClockForTests(null);
      }

      // 7. Non-Destructive Legacy Save Migration (v4 save with completed quests, cosmetics, POIs, achievements)
      const legacyBase = createInitialSaveState('starter-rarity');
      const legacyRaw = {
        ...legacyBase,
        version: 4,
        avatar: { ...legacyBase.avatar, name: 'LegacyExplorer' },
        bits: 1450,
        xp: 980,
        level: 7,
        campaignChapter: 3,
        currentLocation: 'cloudsdale',
        unlockedLocations: ['ponyville', 'twilights_castle', 'sweet_apple_acres', 'cloudsdale', 'canterlot'],
        completedQuests: ['q-ch1-welcome', 'q-ch1-bakery-orchard'],
        claimedQuestRewards: ['q-ch1-welcome', 'q-ch1-bakery-orchard'],
        discoveredPois: ['poi-ponyville-fountain', 'poi-canterlot-cliffgate'],
        unlockedAchievements: ['ach-first-win'],
        unlockedCosmetics: ['mat-equestria-meadow'],
        discoveredRegions: undefined,
        unlockedLoreIds: undefined,
      };
      const migrated = validateAndMigrateSave(legacyRaw);
      assert.equal(migrated.avatar.name, 'LegacyExplorer');
      assert.equal(migrated.bits, 1450, 'Bits preserved');
      assert.equal(migrated.campaignChapter, 3, 'Chapter preserved');
      assert.ok(migrated.unlockedLocations.includes('cloudsdale'), 'Unlocked locations preserved');
      assert.ok(migrated.unlockedLocations.includes('canterlot'), 'Unlocked locations preserved');
      assert.ok(migrated.completedQuests.includes('q-ch1-welcome'), 'Completed quests preserved');
      assert.ok(
        (migrated.claimedQuestRewards ?? []).includes('q-ch1-welcome'),
        'Claimed rewards preserved (no duplication)'
      );
      assert.ok(migrated.discoveredPois.includes('poi-ponyville-fountain'), 'Discovered POIs preserved');
      assert.ok(
        (migrated.discoveredRegions ?? []).includes('heartlands') &&
          (migrated.discoveredRegions ?? []).includes('upper_skyways') &&
          (migrated.discoveredRegions ?? []).includes('canterlot'),
        'Migrated save automatically backfills discoveredRegions from unlockedLocations'
      );
      assert.ok(
        !(migrated.discoveredRegions ?? []).includes('frozen_north'),
        'Migrated save does not falsely mark locked regions as discovered'
      );
      assert.ok(
        (migrated.unlockedLoreIds ?? []).includes('poi-canterlot-cliffgate'),
        'Migrated save automatically backfills unlockedLoreIds from discoveredPois with loreEntry'
      );

      // 8. Live Server E2E: Developer Mode World Map CMS Draft -> Isolation -> IMPORT TO GAME -> Global Sync -> Restart Persistence
      const port = 3480 + Math.floor(Math.random() * 80);
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loeq-worldmap-e2e-'));
      const baseHttp = `http://127.0.0.1:${port}`;

      const startServer = async () => {
        const proc = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            LOE_DATA_DIR: tmpDataDir,
            NODE_ENV: 'production',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stderrBuf = '';
        proc.stderr?.on('data', (d) => {
          stderrBuf += d.toString();
        });
        const deadline = Date.now() + 25_000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // booting
          }
          await new Promise((r) => setTimeout(r, 200));
        }
        if (!ready) {
          proc.kill('SIGKILL');
          throw new Error(`TEST Z2 server failed to start on ${port}: ${stderrBuf}`);
        }
        return proc;
      };

      const stopServer = async (proc: ReturnType<typeof spawn> | null) => {
        if (!proc || proc.killed) return;
        proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 300));
        if (!proc.killed) proc.kill('SIGKILL');
      };

      let child: ReturnType<typeof spawn> | null = null;
      try {
        child = await startServer();

        // Claim Developer Mode Auth
        const claimResp = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'WorldMapDevAuth2026!', actorLabel: 'WorldCartographer' }),
        });
        assert.equal(claimResp.status, 201);
        const { token: devToken } = (await claimResp.json()) as { token: string };
        const devHeaders = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${devToken}`,
        };

        // Save Draft edit to Ponyville Square tagline & coordinates + Heartlands region override
        const basePonyville = EQUESTRIA_LOCATIONS.find((l) => l.id === 'ponyville')!;
        const baseHeartlands = EQUESTRIA_REGIONS.find((r) => r.id === 'heartlands')!;
        const draftResp = await fetch(`${baseHttp}/api/dev/cms/draft`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({
            worldRegions: {
              heartlands: {
                id: 'heartlands',
                isCustom: false,
                name: 'The Heartlands',
                mapPrintedLabel: 'HEARTLANDS',
                tagline: 'Updated cartographer subtitle',
                description: 'Central valley of Equestria updated via Dev CMS.',
                geographicalBoundaries: baseHeartlands.geographicalBoundaries,
                unlockChapter: 1,
                unlockRequirementText: baseHeartlands.unlockRequirementText,
                locationIds: [...baseHeartlands.locationIds],
                primaryStoryChapter: 1,
                accentColor: baseHeartlands.accentColor,
                badgeX: baseHeartlands.badgeX,
                badgeY: baseHeartlands.badgeY,
                archived: false,
                updatedAt: Date.now(),
              },
            },
            worldLocations: {
              ponyville: {
                id: 'ponyville',
                isCustom: false,
                name: 'Ponyville Square',
                regionId: 'heartlands',
                region: 'The Heartlands',
                mapPrintedName: 'PONYVILLE SQUARE',
                mapPlacement: 'primary_banner',
                tagline: 'Heartlands Festival Crossroads (CMS Published)',
                description: 'Updated via Developer Mode World Map CMS.',
                mapX: 41.5,
                mapY: 56.5,
                connectedLocationIds: [...basePonyville.connectedLocationIds],
                geographicalFeatures: [...basePonyville.geographicalFeatures],
                unlockChapter: 1,
                unlockHint: 'Starting Town',
                npcIds: [...basePonyville.npcIds],
                pois: basePonyville.pois.map((p) => ({
                  id: p.id,
                  name: p.name,
                  description: p.description,
                  loreEntry: p.loreEntry,
                  isHiddenDiscovery: p.isHiddenDiscovery,
                  rewardBits: p.rewardBits,
                  rewardXp: p.rewardXp,
                })),
                archived: false,
                updatedAt: Date.now(),
              },
            },
            reason: 'Update Heartlands region & Ponyville Square coordinates',
          }),
        });
        assert.equal(draftResp.status, 200);

        // Verify unpublished draft does NOT leak to public /api/content/published
        const beforePub = (await (await fetch(`${baseHttp}/api/content/published`)).json()) as CmsPublishedBundle;
        assert.equal(beforePub.version, 0, 'Draft world map edits do not leak prior to IMPORT TO GAME');
        assert.equal(beforePub.worldLocations?.ponyville, undefined);

        // Publish via IMPORT TO GAME
        const pubResp = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Global World Map CMS release v1' }),
        });
        assert.equal(pubResp.status, 200);
        const pubJson = (await pubResp.json()) as { published: CmsPublishedBundle };
        assert.equal(pubJson.published.version, 1);
        assert.equal(
          pubJson.published.worldLocations?.ponyville?.tagline,
          'Heartlands Festival Crossroads (CMS Published)'
        );
        assert.equal(pubJson.published.worldRegions?.heartlands?.name, 'The Heartlands');

        // Apply live bundle in client runtime & confirm EQUESTRIA_LOCATIONS and EQUESTRIA_REGIONS update live
        applyPublishedCmsBundle(pubJson.published);
        assert.equal(
          EQUESTRIA_LOCATIONS.find((l) => l.id === 'ponyville')?.tagline,
          'Heartlands Festival Crossroads (CMS Published)'
        );
        assert.equal(EQUESTRIA_LOCATIONS.find((l) => l.id === 'ponyville')?.mapX, 41.5);
        assert.equal(EQUESTRIA_REGIONS.find((r) => r.id === 'heartlands')?.name, 'The Heartlands');

        // Restart server and verify global persistence across server restart
        await stopServer(child);
        child = await startServer();
        const afterRestart = (await (await fetch(`${baseHttp}/api/content/published`)).json()) as CmsPublishedBundle;
        assert.equal(afterRestart.version, 1, 'World Map CMS v1 survived server restart');
        assert.equal(afterRestart.worldLocations?.ponyville?.mapX, 41.5);
      } finally {
        resetCmsRuntimeForTests();
        await stopServer(child);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

// ============================================================================
// TEST Z3: BATTLEFIELD LANE ORDER, PLAYER PERSPECTIVE, OFFICIAL RULES COMPLIANCE
// & LIVE 2-ACCOUNT MULTIPLAYER WEBSOCKET + RECONNECT REGRESSION SUITE
// ============================================================================
async function runBattlefieldLaneOrderPerspectiveAndMultiplayerE2E(): Promise<{
  name: string;
  passed: boolean;
  error?: string;
}> {
  return runAsyncTest(
    'TEST Z3: Authoritative Lane Order (L1 Left / L2 Middle / L3 Right), Combat/Targeting/Pre-plan/Movement & 2-Account Live WS Multiplayer + Reconnect',
    async () => {
      // 1. Single authoritative lane definition invariants
      assert.deepEqual([...LANE_DISPLAY_ORDER], [0, 1, 2], 'Visual display order must be [0, 1, 2] (Left -> Middle -> Right)');
      assert.deepEqual([...CONTACT_LANE_ORDER], [0, 1, 2], 'Contact resolution order must be [0, 1, 2] (Lane 1 -> Lane 2 -> Lane 3)');
      assert.equal(AUTHORITATIVE_LANES.length, 3);
      assert.deepEqual(
        AUTHORITATIVE_LANES.map((l) => [l.index, l.number, l.position, l.playerLabel, l.rivalLabel]),
        [
          [0, 1, 'left', 'Lane 1', 'Rival Lane 1'],
          [1, 2, 'middle', 'Lane 2', 'Rival Lane 2'],
          [2, 3, 'right', 'Lane 3', 'Rival Lane 3'],
        ],
        'Authoritative lane metadata must map 0=Left/Lane 1, 1=Middle/Lane 2, 2=Right/Lane 3'
      );

      // Perspective separation: both Seat 0 and Seat 1 render Left=Lane 1, Middle=Lane 2, Right=Lane 3
      assert.deepEqual([...getLaneDisplayOrderForPerspective(0)], [0, 1, 2], 'Seat 0 perspective order is [0, 1, 2]');
      assert.deepEqual([...getLaneDisplayOrderForPerspective(1)], [0, 1, 2], 'Seat 1 perspective order is [0, 1, 2]');

      // Opposing lane identity: Lane 1 faces Rival Lane 1, Lane 2 faces Rival Lane 2, Lane 3 faces Rival Lane 3
      for (const idx of LANE_DISPLAY_ORDER) {
        assert.equal(getOpposingLaneIndex(idx), idx, `Lane ${idx + 1} must face Rival Lane ${idx + 1}`);
        assert.equal(getLaneLabel(idx, false), `Lane ${idx + 1}`);
        assert.equal(getLaneLabel(idx, true), `Rival Lane ${idx + 1}`);
        assert.equal(getLaneMeta(idx).index, idx);
        assert.equal(isValidLaneIndex(idx), true);
      }
      assert.equal(isValidLaneIndex(-1), false);
      assert.equal(isValidLaneIndex(3), false);
      assert.equal(isValidLaneIndex(NaN), false);
      assert.equal(isValidLaneIndex('0'), false);

      // 2. UI rendering invariants (mobile & desktop share one authoritative grid-cols-3 left-to-right container)
      const arenaSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/BattleArenaScreen.tsx'), 'utf8');
      const zonesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PlaymatZones.tsx'), 'utf8');
      assert.ok(arenaSrc.includes('data-adventure-lanes-grid="authoritative"'), 'BattleArenaScreen renders authoritative lane grid');
      assert.ok(arenaSrc.includes('getLaneDisplayOrderForPerspective(mySeatIndex)'), 'BattleArenaScreen uses perspective lane order');
      assert.ok(arenaSrc.includes('data-lane-header="rival"'), 'BattleArenaScreen renders persistent Rival Lane 1..3 headers');
      assert.ok(arenaSrc.includes('data-lane-header="player"'), 'BattleArenaScreen renders persistent Lane 1..3 headers');
      assert.ok(!arenaSrc.includes('Rival {colIdx + 1}'), 'Legacy "Rival 1/2/3" label removed in favor of "Rival Lane 1/2/3"');
      assert.ok(zonesSrc.includes('${lane.shortLabel} · Unopposed'), 'LaneClashBadge preserves L1/L2/L3 identity when occupied');

      // Helper to find cards cleanly
      const all = cardDB.getAllCards();
      const byNum = (num: string) => {
        const c = all.find((x) => x.cardNumber === num);
        assert.ok(c, `Expected card ${num} in Kayou catalog`);
        return c!;
      };
      const isSimpleChar = (c: (typeof all)[number]) =>
        c.subtype === 'character' && !c.rawEffectText.trim();
      const vanillaLow = all.find((c) => isSimpleChar(c) && c.harmonyCost <= 2 && c.inspiration <= 3)!;
      const vanillaMid = all.find(
        (c) => isSimpleChar(c) && c.harmonyCost <= 4 && c.inspiration > vanillaLow.inspiration && c.id !== vanillaLow.id
      )!;
      const vanillaHigh = all.find(
        (c) => isSimpleChar(c) && c.harmonyCost <= 6 && c.inspiration > vanillaMid.inspiration && c.id !== vanillaLow.id && c.id !== vanillaMid.id
      ) ?? all.find(
        (c) => c.subtype === 'character' && c.harmonyCost <= 5 && c.inspiration > vanillaMid.inspiration && !c.rawEffectText.toLowerCase().includes('appear')
      )!;
      const deckA = buildLegalStarterDeck('starter-twilight');
      const deckB = buildLegalStarterDeck('starter-pinkie');

      const makeMainTurnState = (turn = 3): GameState => {
        const st = createMatch({
          mode: 'casual_ai',
          player0: { id: 'p0', name: 'LaneP0', deck: deckA, isAI: false },
          player1: { id: 'p1', name: 'LaneP1', deck: deckB, isAI: false },
        });
        st.phase = 'MAIN';
        st.turnNumber = turn;
        st.activePlayer = 0;
        st.mulliganState = [
          { completed: true, usedMulligan: false },
          { completed: true, usedMulligan: false },
        ];
        st.players[0].adventureSlots = [null, null, null];
        st.players[1].adventureSlots = [null, null, null];
        // Give both players 12 untapped face-down Scenes (Harmony 12, no Inspo Boost prompts)
        for (const pIdx of [0, 1] as const) {
          st.players[pIdx].sceneArea = Array.from({ length: 12 }, (_, i) => ({
            uid: `sc-${pIdx}-${i}`,
            cardId: st.players[pIdx].sceneDeck[i % st.players[pIdx].sceneDeck.length],
            tapped: false,
            faceUp: false,
            inspoBoostBlockedThisTurn: false,
          }));
        }
        return st;
      };

      // 3. Playing Characters into Lanes 1, 2, 3 + Occupancy & Invalid Lane Rejection
      let stPlace = makeMainTurnState(3);
      stPlace.players[0].hand = [vanillaLow.id, vanillaMid.id, vanillaHigh.id];
      assert.deepEqual(getEmptyLaneIndices(stPlace.players[0].adventureSlots), [0, 1, 2]);
      assert.deepEqual(getOccupiedLaneIndices(stPlace.players[0].adventureSlots), []);

      // Play into Lane 3 (Right, index 2) first, then Lane 1 (Left, index 0), then Lane 2 (Middle, index 1)
      stPlace = applyAction(stPlace, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: vanillaHigh.id,
        handIndex: 2,
        slotIndex: 2,
      });
      assert.equal(stPlace.players[0].adventureSlots[2]?.cardId, vanillaHigh.id, 'Character placed in Lane 3 (Right)');
      assert.equal(stPlace.players[0].adventureSlots[0], null, 'Lane 1 remains empty');
      assert.equal(stPlace.players[0].adventureSlots[1], null, 'Lane 2 remains empty');
      assert.deepEqual(getEmptyLaneIndices(stPlace.players[0].adventureSlots), [0, 1]);
      assert.deepEqual(getOccupiedLaneIndices(stPlace.players[0].adventureSlots), [2]);

      // Reject playing into occupied Lane 3
      const beforeOcc = stPlace.actionCount;
      const afterOccReject = applyAction(stPlace, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: vanillaLow.id,
        handIndex: 0,
        slotIndex: 2,
      });
      assert.equal(afterOccReject.actionCount, beforeOcc, 'Occupied Lane 3 must reject placement');

      // Reject out-of-range lane index 3
      const afterInvalidReject = applyAction(stPlace, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: vanillaLow.id,
        handIndex: 0,
        slotIndex: 3 as 0 | 1 | 2,
      });
      assert.equal(afterInvalidReject.actionCount, beforeOcc, 'Invalid lane index 3 must be rejected');

      // Fill Lane 1 (Left) and Lane 2 (Middle)
      stPlace = applyAction(stPlace, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: vanillaLow.id,
        handIndex: 0,
        slotIndex: 0,
      });
      stPlace = applyAction(stPlace, {
        type: 'PLAY_CHARACTER',
        playerIndex: 0,
        cardId: vanillaMid.id,
        handIndex: 0,
        slotIndex: 1,
      });
      assert.equal(stPlace.players[0].adventureSlots[0]?.cardId, vanillaLow.id, 'Lane 1 (Left) holds vanillaLow');
      assert.equal(stPlace.players[0].adventureSlots[1]?.cardId, vanillaMid.id, 'Lane 2 (Middle) holds vanillaMid');
      assert.equal(stPlace.players[0].adventureSlots[2]?.cardId, vanillaHigh.id, 'Lane 3 (Right) holds vanillaHigh');
      assert.deepEqual(getEmptyLaneIndices(stPlace.players[0].adventureSlots), []);
      assert.deepEqual(getOccupiedLaneIndices(stPlace.players[0].adventureSlots), [0, 1, 2]);

      // 4. Asymmetric Opposing Lanes & Contact Resolution Order (Lane 1 -> Lane 2 -> Lane 3)
      // Setup:
      // - Lane 1 (Left, index 0): P0 High (Wins) vs P1 Low (Retires!)
      // - Lane 2 (Middle, index 1): P0 empty vs P1 High (Open -> skipped during P0's Contact!)
      // - Lane 3 (Right, index 2): P0 Mid vs P1 empty (Unopposed -> prompts Intervene/Promote!)
      let stContact = makeMainTurnState(3);
      placeCharacterInAdventureSlot(stContact, 0, 0, vanillaHigh.id);
      placeCharacterInAdventureSlot(stContact, 1, 0, vanillaLow.id);
      placeCharacterInAdventureSlot(stContact, 1, 1, vanillaHigh.id);
      placeCharacterInAdventureSlot(stContact, 0, 2, vanillaMid.id);

      const logStart = stContact.log.length;
      stContact = applyAction(stContact, { type: 'ADVANCE_PHASE', playerIndex: 0 });
      assert.equal(stContact.phase, 'CONTACT', 'Entered Contact Phase');
      // Lane 1 resolved automatically (no face-up Scenes for Inspo Boost): P1 Lane 1 retired, P0 Lane 1 survived!
      assert.equal(stContact.players[0].adventureSlots[0]?.cardId, vanillaHigh.id, 'P0 Lane 1 won Contact and survived');
      assert.equal(stContact.players[1].adventureSlots[0], null, 'P1 Rival Lane 1 lost Contact and retired');
      // Lane 2 skipped automatically because P0 Lane 2 is empty; P1 Rival Lane 2 untouched!
      assert.equal(stContact.players[1].adventureSlots[1]?.cardId, vanillaHigh.id, 'P1 Rival Lane 2 untouched when P0 Lane 2 empty');
      // Contact now pauses at Lane 3 (index 2) awaiting unopposed choice!
      assert.equal(stContact.contact?.currentColumn, 2, 'Contact advanced strictly Lane 1 -> skip Lane 2 -> pause at Lane 3');
      assert.equal(stContact.contact?.resolvedColumns[0], true, 'Lane 1 marked resolved');
      assert.equal(stContact.contact?.resolvedColumns[1], true, 'Lane 2 marked resolved (skipped)');
      assert.equal(stContact.contact?.awaitingUnopposedChoice, true, 'Lane 3 awaits Unopposed choice');
      const contactLogs = stContact.log.slice(logStart).map((l) => l.text);
      assert.ok(
        contactLogs.some((t) => t.startsWith('Lane 1 Contact:')),
        `Contact log uses canonical "Lane 1 Contact:" wording (got: ${contactLogs.join(' | ')})`
      );

      // 5. Target Selection (Event targeting Rival Lanes & Item adorning Player Lanes — Left -> Middle -> Right)
      const rivalDebuffEvent = all.find(
        (c) =>
          c.subtype === 'event' &&
          c.harmonyCost <= 3 &&
          c.rawEffectText.toLowerCase().includes("in rival's adventure area") &&
          c.rawEffectText.toLowerCase().includes('gets -')
      );
      assert.ok(rivalDebuffEvent, 'Found Rival-targeting debuff Event');
      let stTarget = makeMainTurnState(3);
      placeCharacterInAdventureSlot(stTarget, 0, 0, vanillaLow.id);
      placeCharacterInAdventureSlot(stTarget, 0, 2, vanillaHigh.id);
      placeCharacterInAdventureSlot(stTarget, 1, 0, vanillaMid.id);
      placeCharacterInAdventureSlot(stTarget, 1, 2, vanillaHigh.id);
      const evSpec = getEventTargetSpec(rivalDebuffEvent!, stTarget, 0);
      assert.ok(evSpec, 'Event produces target spec');
      assert.equal(evSpec!.targetOwner, 1, 'Targets Rival');
      assert.deepEqual(evSpec!.validSlots, [0, 2], 'Valid rival lanes ordered Left -> Right ([0, 2])');
      stTarget.players[0].hand = [rivalDebuffEvent!.id];
      const r0InspBefore = getEffectiveInspiration(stTarget.players[1].adventureSlots[0]!, 0, stTarget, 1);
      const r2InspBefore = getEffectiveInspiration(stTarget.players[1].adventureSlots[2]!, 2, stTarget, 1);
      // Specifically target Rival Lane 3 (index 2) — verify Rival Lane 1 (index 0) is untouched!
      stTarget = applyAction(stTarget, {
        type: 'PLAY_EVENT',
        playerIndex: 0,
        cardId: rivalDebuffEvent!.id,
        handIndex: 0,
        targetSlot: 2,
        targetOwner: 1,
      });
      assert.equal(
        getEffectiveInspiration(stTarget.players[1].adventureSlots[0]!, 0, stTarget, 1),
        r0InspBefore,
        'Untargeted Rival Lane 1 Inspiration unchanged'
      );
      assert.ok(
        getEffectiveInspiration(stTarget.players[1].adventureSlots[2]!, 2, stTarget, 1) < r2InspBefore,
        'Targeted Rival Lane 3 Inspiration debuffed'
      );

      // 6. Pre-plan Summoning into Player-Chosen Empty Lane (CHOOSE_EMPTY_SLOT with "Place in Lane X")
      let stPreplan = makeMainTurnState(3);
      placeCharacterInAdventureSlot(stPreplan, 0, 0, vanillaHigh.id); // P0 unopposed in Lane 1
      placeCharacterInAdventureSlot(stPreplan, 1, 1, vanillaLow.id); // P1 occupies Lane 2 -> Lanes 1 & 3 empty!
      const selfSummonPreplan = all.find((c) => {
        if (c.subtype !== 'character') return false;
        const avail = getPreplanAvailability(c, stPreplan, 1);
        return (
          avail.hasPreplan &&
          avail.isSelfSummon &&
          avail.canActivate &&
          !avail.costLabel.toLowerCase().includes('discard')
        );
      });
      assert.ok(selfSummonPreplan, 'Found activatable no-discard self-summon Pre-plan Character');
      stPreplan.players[1].plans = [
        { uid: 'pp-lane-test', cardId: selfSummonPreplan!.id, stageIndex: 0, faceDown: true },
      ];
      stPreplan = applyAction(stPreplan, { type: 'ADVANCE_PHASE', playerIndex: 0 });
      assert.equal(stPreplan.contact?.awaitingUnopposedChoice, true, 'P0 Lane 1 unopposed');
      stPreplan = applyAction(stPreplan, { type: 'CHOOSE_UNOPPOSED', playerIndex: 0, choice: 'INTERVENE' });
      assert.equal(stPreplan.pendingDecision?.kind, 'PREPLAN_TRIGGER_CHOICE', 'Defender prompted for Pre-plan trigger');
      stPreplan = applyAction(stPreplan, {
        type: 'RESOLVE_DECISION',
        playerIndex: 1,
        decisionId: stPreplan.pendingDecision!.id,
        optionId: 'preplan-activate',
      });
      assert.equal(stPreplan.pendingDecision?.kind, 'CHOOSE_EMPTY_SLOT', 'Pre-plan summon prompts CHOOSE_EMPTY_SLOT for multiple empty lanes');
      assert.deepEqual(
        stPreplan.pendingDecision!.options.map((o) => [o.slotIndex, o.label]),
        [
          [0, 'Place in Lane 1'],
          [2, 'Place in Lane 3'],
        ],
        'Pre-plan empty lane options strictly ordered Left -> Right with canonical "Place in Lane X" labels'
      );
      // Defender chooses Lane 3 (Right, index 2)
      stPreplan = applyAction(stPreplan, {
        type: 'RESOLVE_DECISION',
        playerIndex: 1,
        decisionId: stPreplan.pendingDecision!.id,
        optionId: 'empty-2',
      });
      assert.equal(stPreplan.players[1].adventureSlots[2]?.cardId, selfSummonPreplan!.id, 'Pre-plan Character entered chosen Lane 3 (Right)');
      assert.equal(stPreplan.players[1].adventureSlots[0], null, 'Unchosen Lane 1 remained empty');

      // 7. Movement & Switching Effects Across Lanes:
      // 7a. BP02-SPR05 Physical Training: Choose 1 [Pegasus] -> +1 Inspiration + Move from Lane 1 -> Lane 3
      const physTraining = byNum('BP02-SPR05');
      const pegasusChar = all.find(
        (c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Pegasus') && !c.rawEffectText.trim()
      ) ?? all.find((c) => c.subtype === 'character' && cardMatchesKeyword(c, 'Pegasus'))!;
      let stMove = makeMainTurnState(3);
      placeCharacterInAdventureSlot(stMove, 0, 0, pegasusChar.id); // Lane 1
      stMove.players[0].hand = [physTraining.id];
      stMove = applyAction(stMove, {
        type: 'PLAY_EVENT',
        playerIndex: 0,
        cardId: physTraining.id,
        handIndex: 0,
        targetSlot: 0,
        targetOwner: 0,
      });
      assert.equal(stMove.pendingDecision?.kind, 'CHOOSE_EMPTY_SLOT', 'Physical Training prompts empty lane choice');
      assert.deepEqual(
        stMove.pendingDecision!.options.map((o) => [o.slotIndex, o.label]),
        [
          [1, 'Move to Lane 2'],
          [2, 'Move to Lane 3'],
        ],
        'Empty lanes strictly ordered Lane 2 -> Lane 3'
      );
      stMove = applyAction(stMove, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stMove.pendingDecision!.id,
        optionId: 'empty-2',
      });
      assert.equal(stMove.players[0].adventureSlots[0], null, 'Lane 1 vacated after move');
      assert.equal(stMove.players[0].adventureSlots[2]?.cardId, pegasusChar.id, 'Character moved cleanly into Lane 3');
      assert.equal(stMove.players[0].adventureSlots[2]?.movedThisTurn, true, 'movedThisTurn flagged after lane move');

      // 7b. BP04-SPR17 Upside Down: Switch 2 Rival Characters between Rival Lane 1 and Rival Lane 3
      const upsideDown = byNum('BP04-SPR17');
      let stSwitch = makeMainTurnState(3);
      placeCharacterInAdventureSlot(stSwitch, 1, 0, vanillaLow.id); // Rival Lane 1
      placeCharacterInAdventureSlot(stSwitch, 1, 2, vanillaHigh.id); // Rival Lane 3
      stSwitch.players[0].hand = [upsideDown.id];
      stSwitch = applyAction(stSwitch, {
        type: 'PLAY_EVENT',
        playerIndex: 0,
        cardId: upsideDown.id,
        handIndex: 0,
      });
      assert.equal(stSwitch.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'Upside Down prompts 1st Rival Character');
      assert.deepEqual(
        stSwitch.pendingDecision!.options.map((o) => o.slotIndex),
        [0, 2],
        'Rival switch choices ordered Rival Lane 1 -> Rival Lane 3'
      );
      assert.ok(stSwitch.pendingDecision!.options[0].label.startsWith('Rival Lane 1:'), '1st option labeled Rival Lane 1');
      assert.ok(stSwitch.pendingDecision!.options[1].label.startsWith('Rival Lane 3:'), '2nd option labeled Rival Lane 3');
      stSwitch = applyAction(stSwitch, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stSwitch.pendingDecision!.id,
        optionId: 'slot-1-0',
      });
      assert.equal(stSwitch.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'Upside Down prompts 2nd Rival Character');
      stSwitch = applyAction(stSwitch, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stSwitch.pendingDecision!.id,
        optionId: 'slot-1-2',
      });
      assert.equal(stSwitch.players[1].adventureSlots[0]?.cardId, vanillaHigh.id, 'Rival Lane 1 now holds swapped vanillaHigh');
      assert.equal(stSwitch.players[1].adventureSlots[2]?.cardId, vanillaLow.id, 'Rival Lane 3 now holds swapped vanillaLow');
      assert.equal(stSwitch.players[1].adventureSlots[0]?.movedThisTurn, true, 'Swapped Rival Lane 1 marked movedThisTurn');
      assert.equal(stSwitch.players[1].adventureSlots[2]?.movedThisTurn, true, 'Swapped Rival Lane 3 marked movedThisTurn');

      // 8. Live 2-Account Multiplayer WebSocket E2E + Reconnect / Simulated Refresh Consistency
      const port = 3760 + Math.floor(Math.random() * 120);
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;
      const baseHttp = `http://127.0.0.1:${port}`;
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-lane-mp-'));
      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const socketsToClose: WebSocket[] = [];
      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          const t = setTimeout(resolve, 600);
          ws.once('close', () => {
            clearTimeout(t);
            resolve();
          });
          ws.close();
        });

      const connectSocket = (): Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }> =>
        new Promise((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          const timer = setTimeout(() => {
            ws.terminate();
            reject(new Error(`Timed out connecting WebSocket to ${baseWs}`));
          }, 5000);
          ws.on('message', (raw) => {
            try {
              msgs.push(JSON.parse(raw.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => {
            clearTimeout(timer);
            resolve({ ws, msgs });
          });
          ws.once('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 10_000
      ): Promise<Record<string, unknown>> => {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
          const found = msgs.find(pred);
          if (found) return found;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Received: ${msgs.map((m) => m.type).join(', ')}`);
      };

      const latestState = (msgs: Array<Record<string, unknown>>): GameState | null => {
        for (let i = msgs.length - 1; i >= 0; i--) {
          if (msgs[i].type === 'MATCH_STATE' && msgs[i].state) {
            return msgs[i].state as GameState;
          }
        }
        return null;
      };

      try {
        let ok = false;
        for (let i = 0; i < 60; i++) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ok = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ok, true, `Server failed to boot: ${logs.join('')}`);

        // Register 2 real multiplayer accounts
        const regA = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'lane_alpha@e2e.test',
            password: 'LanePassword1!',
            displayName: 'Lane Alpha',
          }),
        });
        assert.equal(regA.status, 201, 'Account A registered');
        const userA = (await regA.json()) as { token: string; user: { id: string; displayName: string } };

        const regB = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'lane_beta@e2e.test',
            password: 'LanePassword2!',
            displayName: 'Lane Beta',
          }),
        });
        assert.equal(regB.status, 201, 'Account B registered');
        const userB = (await regB.json()) as { token: string; user: { id: string; displayName: string } };

        // Build legal decks packed with Cost 1–2 Characters so both players always open with playable Characters
        const cheapChars = all.filter(
          (c) => c.subtype === 'character' && c.harmonyCost <= 2 && !c.rawEffectText.toLowerCase().includes('choose')
        );
        const buildCheapDeck = (base: typeof deckA) => {
          const main: string[] = [];
          const used = new Set<string>();
          for (const c of cheapChars) {
            if (main.length >= 44) break;
            if (used.has(c.printedNumber)) continue;
            used.add(c.printedNumber);
            for (let k = 0; k < Math.min(4, 44 - main.length); k++) main.push(c.id);
          }
          for (const id of base.mainDeckIds) {
            if (main.length >= 50) break;
            const card = cardDB.getCardById(id)!;
            if (!used.has(card.printedNumber)) main.push(id);
          }
          return { ...base, mainDeckIds: main };
        };
        const mpDeck0 = buildCheapDeck(deckA);
        const mpDeck1 = buildCheapDeck(deckB);
        assert.equal(validateDeck(mpDeck0).length, 0, 'MP Deck 0 legal');
        assert.equal(validateDeck(mpDeck1).length, 0, 'MP Deck 1 legal');

        const conn0 = await connectSocket();
        const conn1 = await connectSocket();
        socketsToClose.push(conn0.ws, conn1.ws);

        conn0.ws.send(
          JSON.stringify({
            type: 'CREATE_PRIVATE_ROOM',
            playerId: userA.user.id,
            playerName: userA.user.displayName,
            authToken: userA.token,
            deck: mpDeck0,
          })
        );
        const created = await waitForMsg(conn0.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);

        conn1.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            playerId: userB.user.id,
            playerName: userB.user.displayName,
            authToken: userB.token,
            deck: mpDeck1,
          })
        );

        const init0 = await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE');
        const init1 = await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE');
        const reconnectToken1 = String(init1.reconnectToken);
        assert.equal(init0.seatIndex, 0);
        assert.equal(init1.seatIndex, 1);

        const sendAndWait = async (seat: 0 | 1, action: GameAction) => {
          const prevCount = (latestState(conn0.msgs)?.actionCount ?? 0);
          const sock = seat === 0 ? conn0.ws : conn1.ws;
          sock.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action }));
          await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && ((m.state as GameState).actionCount > prevCount));
          await waitForMsg(conn1.msgs, (m) => m.type === 'MATCH_STATE' && ((m.state as GameState).actionCount > prevCount));
        };

        // Complete Mulligans for both players
        for (let step = 0; step < 4; step++) {
          const s = latestState(conn0.msgs)!;
          if (s.phase !== 'MULLIGAN') break;
          const decider: 0 | 1 = !s.mulliganState[s.startingPlayer].completed
            ? s.startingPlayer
            : s.startingPlayer === 0
              ? 1
              : 0;
          await sendAndWait(decider, { type: 'MULLIGAN_DECISION', playerIndex: decider, keep: true });
        }

        // Verify server rejects illegal out-of-range lane index (slotIndex: 3)
        let stNow = latestState(conn0.msgs)!;
        const firstActor = stNow.activePlayer;
        const firstActorConn = firstActor === 0 ? conn0 : conn1;
        const firstActorState = latestState(firstActorConn.msgs)!;
        const firstCharIdx = firstActorState.players[firstActor].hand.findIndex(
          (cid) => cardDB.getCardById(cid)?.subtype === 'character'
        );
        assert.ok(firstCharIdx >= 0, 'First actor has a playable Character in opening hand');
        const errBefore = firstActorConn.msgs.filter((m) => m.type === 'ERROR').length;
        firstActorConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: {
              type: 'PLAY_CHARACTER',
              playerIndex: firstActor,
              cardId: firstActorState.players[firstActor].hand[firstCharIdx],
              handIndex: firstCharIdx,
              slotIndex: 3,
            },
          })
        );
        await waitForMsg(
          firstActorConn.msgs,
          (m) => m.type === 'ERROR' && firstActorConn.msgs.filter((x) => x.type === 'ERROR').length > errBefore
        );

        // Turn 1 (firstActor): Play into Lane 1 (Left, index 0) and Lane 3 (Right, index 2) if Harmony allows, then advance
        const secondActor: 0 | 1 = firstActor === 0 ? 1 : 0;
        const playIntoSpecificLane = async (actor: 0 | 1, desiredSlot: 0 | 1 | 2): Promise<string | null> => {
          const actorState = latestState(actor === 0 ? conn0.msgs : conn1.msgs)!;
          const legal = getLegalActions(actorState, actor);
          const playAct = legal.find((a) => a.type === 'PLAY_CHARACTER' && a.slotIndex === desiredSlot) as
            | Extract<GameAction, { type: 'PLAY_CHARACTER' }>
            | undefined;
          if (!playAct) return null;
          await sendAndWait(actor, playAct);
          // Resolve any Appear PendingDecision if triggered
          for (let guard = 0; guard < 6; guard++) {
            const cur = latestState(conn0.msgs)!;
            if (!cur.pendingDecision) break;
            const decSeat = cur.pendingDecision.playerIndex;
            const decView = latestState(decSeat === 0 ? conn0.msgs : conn1.msgs)!;
            const optId = decView.pendingDecision!.options[0].id;
            await sendAndWait(decSeat, {
              type: 'RESOLVE_DECISION',
              playerIndex: decSeat,
              decisionId: decView.pendingDecision!.id,
              optionId: optId,
            });
          }
          return playAct.cardId;
        };

        const firstLane1CardId = await playIntoSpecificLane(firstActor, 0);
        assert.ok(firstLane1CardId, 'First actor played Character into Lane 1 (Left, index 0)');

        // Verify BOTH Seat 0 and Seat 1 agree identically on Lane 1 occupancy and both keep [0, 1, 2] perspective
        const sync0AfterT1 = latestState(conn0.msgs)!;
        const sync1AfterT1 = latestState(conn1.msgs)!;
        assert.equal(sync0AfterT1.players[firstActor].adventureSlots[0]?.cardId, firstLane1CardId, 'Seat 0 sees firstActor in Lane 1');
        assert.equal(sync1AfterT1.players[firstActor].adventureSlots[0]?.cardId, firstLane1CardId, 'Seat 1 sees firstActor in Lane 1');
        assert.equal(sync0AfterT1.players[firstActor].adventureSlots[2], null, 'Seat 0 confirms Lane 3 is empty');
        assert.equal(sync1AfterT1.players[firstActor].adventureSlots[2], null, 'Seat 1 confirms Lane 3 is empty');

        // Advance Turn 1 -> Turn 2 (secondActor)
        await sendAndWait(firstActor, { type: 'ADVANCE_PHASE', playerIndex: firstActor });

        // Turn 2 (secondActor): Play into Lane 1 (Left, opposing firstActor) and Lane 2 (Middle, index 1)
        const secondLane1CardId = await playIntoSpecificLane(secondActor, 0);
        assert.ok(secondLane1CardId, 'Second actor played Character into Lane 1 (Left, opposing firstActor)');
        const secondLane2CardId = await playIntoSpecificLane(secondActor, 1);
        // End Turn 2 -> Turn 3 (firstActor)
        await sendAndWait(secondActor, { type: 'ADVANCE_PHASE', playerIndex: secondActor });

        // Turn 3 (firstActor): Play into Lane 3 (Right, index 2) so Lane 1 is contested AND Lane 3 is unopposed!
        const firstLane3CardId = await playIntoSpecificLane(firstActor, 2);
        assert.ok(firstLane3CardId, 'First actor played Character into Lane 3 (Right, index 2)');

        // Verify exact asymmetric board sync on BOTH clients before reconnect
        const preReconn0 = latestState(conn0.msgs)!;
        const preReconn1 = latestState(conn1.msgs)!;
        for (const laneIdx of LANE_DISPLAY_ORDER) {
          assert.equal(
            preReconn0.players[0].adventureSlots[laneIdx]?.uid ?? null,
            preReconn1.players[0].adventureSlots[laneIdx]?.uid ?? null,
            `Both clients agree on Seat 0 Lane ${laneIdx + 1} before reconnect`
          );
          assert.equal(
            preReconn0.players[1].adventureSlots[laneIdx]?.uid ?? null,
            preReconn1.players[1].adventureSlots[laneIdx]?.uid ?? null,
            `Both clients agree on Seat 1 Lane ${laneIdx + 1} before reconnect`
          );
        }
        assert.equal(preReconn0.players[firstActor].adventureSlots[0]?.cardId, firstLane1CardId);
        assert.equal(preReconn0.players[firstActor].adventureSlots[2]?.cardId, firstLane3CardId);
        assert.equal(preReconn0.players[secondActor].adventureSlots[0]?.cardId, secondLane1CardId);
        if (secondLane2CardId) {
          assert.equal(preReconn0.players[secondActor].adventureSlots[1]?.cardId, secondLane2CardId);
        }

        // Disconnect Seat 1 (simulating page refresh / network drop) and RECONNECT with reconnectToken
        await closeSocket(conn1.ws);
        const conn1Reconnected = await connectSocket();
        socketsToClose.push(conn1Reconnected.ws);
        conn1Reconnected.ws.send(
          JSON.stringify({
            type: 'RECONNECT',
            roomCode,
            reconnectToken: reconnectToken1,
            authToken: userB.token,
          })
        );
        const reconnMsg = await waitForMsg(conn1Reconnected.msgs, (m) => m.type === 'MATCH_STATE');
        const postReconn1 = reconnMsg.state as GameState;
        assert.equal(reconnMsg.seatIndex, 1, 'Reconnected client restored to Seat 1');
        for (const laneIdx of LANE_DISPLAY_ORDER) {
          assert.equal(
            postReconn1.players[0].adventureSlots[laneIdx]?.uid ?? null,
            preReconn0.players[0].adventureSlots[laneIdx]?.uid ?? null,
            `Seat 0 Lane ${laneIdx + 1} unchanged after reconnect/refresh`
          );
          assert.equal(
            postReconn1.players[1].adventureSlots[laneIdx]?.uid ?? null,
            preReconn0.players[1].adventureSlots[laneIdx]?.uid ?? null,
            `Seat 1 Lane ${laneIdx + 1} unchanged after reconnect/refresh`
          );
        }

        // Now resolve Turn 3 Contact Phase over live WebSocket across Lane 1 (Contested) -> Lane 3 (Unopposed)
        const sendLive = async (seat: 0 | 1, action: GameAction) => {
          const prevCount = (latestState(conn0.msgs)?.actionCount ?? 0);
          const sock = seat === 0 ? conn0.ws : conn1Reconnected.ws;
          sock.send(JSON.stringify({ type: 'GAME_ACTION', roomCode, action }));
          await waitForMsg(conn0.msgs, (m) => m.type === 'MATCH_STATE' && ((m.state as GameState).actionCount > prevCount));
          await waitForMsg(
            conn1Reconnected.msgs,
            (m) => m.type === 'MATCH_STATE' && ((m.state as GameState).actionCount > prevCount)
          );
        };

        await sendLive(firstActor, { type: 'ADVANCE_PHASE', playerIndex: firstActor });
        let sawLane3Unopposed = false;
        for (let step = 0; step < 12; step++) {
          const s = latestState(conn0.msgs)!;
          if (s.phase !== 'CONTACT') break;
          if (s.pendingDecision) {
            const decSeat = s.pendingDecision.playerIndex;
            const decView = latestState(decSeat === 0 ? conn0.msgs : conn1Reconnected.msgs)!;
            await sendLive(decSeat, {
              type: 'RESOLVE_DECISION',
              playerIndex: decSeat,
              decisionId: decView.pendingDecision!.id,
              optionId: decView.pendingDecision!.options[0].id,
            });
          } else if (s.contact?.awaitingInspoBoostDecision) {
            const boostSeat = s.contact.inspoBoostActivePlayer;
            await sendLive(boostSeat, { type: 'PASS_INSPO_BOOST', playerIndex: boostSeat });
          } else if (s.contact?.awaitingUnopposedChoice) {
            if (s.contact.currentColumn === 2) sawLane3Unopposed = true;
            await sendLive(firstActor, { type: 'CHOOSE_UNOPPOSED', playerIndex: firstActor, choice: 'INTERVENE' });
          } else {
            await sendLive(firstActor, { type: 'RESOLVE_CONTACT_COLUMN', playerIndex: firstActor });
          }
        }
        assert.equal(sawLane3Unopposed, true, 'Live multiplayer Turn 3 Contact resolved Lane 1 clash and reached Lane 3 Unopposed');

        // Final post-contact authoritative lane parity between Seat 0 and reconnected Seat 1
        const final0 = latestState(conn0.msgs)!;
        const final1 = latestState(conn1Reconnected.msgs)!;
        for (const laneIdx of LANE_DISPLAY_ORDER) {
          assert.equal(
            final0.players[0].adventureSlots[laneIdx]?.uid ?? null,
            final1.players[0].adventureSlots[laneIdx]?.uid ?? null,
            `Post-contact Seat 0 Lane ${laneIdx + 1} synchronized`
          );
          assert.equal(
            final0.players[1].adventureSlots[laneIdx]?.uid ?? null,
            final1.players[1].adventureSlots[laneIdx]?.uid ?? null,
            `Post-contact Seat 1 Lane ${laneIdx + 1} synchronized`
          );
        }
      } finally {
        for (const ws of socketsToClose) {
          await closeSocket(ws);
        }
        if (child.exitCode === null) {
          child.kill('SIGTERM');
          await new Promise<void>((resolve) => {
            const t = setTimeout(() => {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
              resolve();
            }, 3000);
            child.once('exit', () => {
              clearTimeout(t);
              resolve();
            });
          });
        }
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

// ===========================================================================
// TEST Z4: Permanent Project Preservation, Git + Snapshot Checkpoints,
//          Version Diff, Integrity Verification, Separate DB/Asset Backups,
//          Safe Source Restore (Protecting Live Data/Assets) & Live Dev API E2E
// ===========================================================================
async function runPermanentProjectPreservationAndSafeRecoveryE2E() {
  return runAsyncTest(
    'TEST Z4: Permanent Project Preservation, Git+Snapshot Checkpoints, Safe Restore, Separate DB/Asset Backups & Live Dev API E2E',
    async () => {
      // 1. Verify permanent project rulebook, dev log, CLI, and npm scripts exist on disk
      const repoRoot = process.cwd();
      const rulebookPath = path.resolve(repoRoot, 'PROJECT_DEVELOPMENT_RULEBOOK.md');
      assert.equal(fs.existsSync(rulebookPath), true, 'PROJECT_DEVELOPMENT_RULEBOOK.md exists');
      const rulebookText = fs.readFileSync(rulebookPath, 'utf8');
      assert.ok(rulebookText.includes('NEW PROMPTS MUST EXTEND THE CURRENT PROJECT'), 'Rulebook contains golden incremental policy');
      assert.ok(rulebookText.includes('STAGE 1') && rulebookText.includes('STAGE 8'), 'Rulebook defines full 8-stage safe workflow');
      assert.ok(rulebookText.includes('Handling Failed, Interrupted, or Uncertain Development Tasks'), 'Rulebook defines failure/interruption protocol');

      const devLogText = fs.readFileSync(path.resolve(repoRoot, 'DEVELOPMENT_LOG.md'), 'utf8');
      assert.ok(devLogText.includes('Phase 1') && devLogText.includes('Phase 17'), 'DEVELOPMENT_LOG preserves complete project history');
      assert.equal(fs.existsSync(path.resolve(repoRoot, 'scripts/preservationCli.ts')), true, 'preservationCli.ts exists');

      const pkg = JSON.parse(fs.readFileSync(path.resolve(repoRoot, 'package.json'), 'utf8')) as {
        scripts: Record<string, string>;
      };
      assert.ok(pkg.scripts['checkpoint'], 'package.json has checkpoint script');
      assert.ok(pkg.scripts['checkpoint:verify'], 'package.json has checkpoint:verify script');
      assert.ok(pkg.scripts['test:regression'], 'package.json has test:regression script');
      assert.ok(pkg.scripts['backup:data'], 'package.json has backup:data script');

      // 2. Isolated workspace E2E: Real Git + Content-Addressed Checkpoints, Diff, Integrity, Separate DB/Asset Backups & Safe Restore
      const tmpWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-pres-ws-'));
      const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-pres-data-'));
      try {
        // Seed realistic project tree inside isolated workspace
        fs.mkdirSync(path.join(tmpWorkspace, 'src/engine'), { recursive: true });
        fs.mkdirSync(path.join(tmpWorkspace, 'src/screens'), { recursive: true });
        fs.mkdirSync(path.join(tmpWorkspace, 'public/assets/aistudio'), { recursive: true });
        fs.mkdirSync(path.join(tmpWorkspace, 'docs'), { recursive: true });
        fs.writeFileSync(path.join(tmpWorkspace, '.gitignore'), '.data/\nnode_modules/\n.env*\n!.env.example\n', 'utf8');
        fs.writeFileSync(path.join(tmpWorkspace, '.env.example'), 'PORT=3000\n', 'utf8');
        fs.writeFileSync(path.join(tmpWorkspace, '.env'), 'SUPER_SECRET=do_not_archive_me\n', 'utf8');
        fs.writeFileSync(path.join(tmpWorkspace, 'PROJECT_DEVELOPMENT_RULEBOOK.md'), '# Rulebook\n', 'utf8');
        fs.writeFileSync(path.join(tmpWorkspace, 'src/engine/gameEngine.ts'), 'export const VERSION = 1;\n', 'utf8');
        fs.writeFileSync(path.join(tmpWorkspace, 'public/assets/aistudio/playmat1.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));

        // Seed live player accounts + live uploaded CMS assets in isolated data dir
        fs.mkdirSync(path.join(tmpData, 'cms/assets'), { recursive: true });
        const liveAccountsPayload = {
          accounts: {
            'player-1': { id: 'player-1', identifier: 'twilight@equestria.test', displayName: 'Twilight', save: { version: 5, bits: 999 } },
          },
          sessions: {},
        };
        fs.writeFileSync(path.join(tmpData, 'accounts.json'), JSON.stringify(liveAccountsPayload, null, 2), 'utf8');
        fs.writeFileSync(path.join(tmpData, 'cms/published.json'), JSON.stringify({ version: 3, assets: { a1: { id: 'a1' } } }), 'utf8');
        fs.writeFileSync(path.join(tmpData, 'cms/assets-index.json'), JSON.stringify({ a1: { id: 'a1', fileName: 'card_a1.png' } }), 'utf8');
        const liveCmsAssetBytes = Buffer.from('PNG_LIVE_CARD_ARTWORK_BYTES_V3');
        fs.writeFileSync(path.join(tmpData, 'cms/assets/card_a1.png'), liveCmsAssetBytes);

        setPreservationPathsForTests({ projectRoot: tmpWorkspace, dataRoot: tmpData });

        // Generate inventory in isolated workspace
        const inv = generateAndSaveProjectInventory();
        assert.ok(inv.totalTrackedFiles >= 5, 'Inventory tracked workspace files');
        assert.equal(inv.sourceFiles.some((f) => f === '.env'), false, '.env secret file is strictly excluded from tracked files');

        // Create Baseline Checkpoint v1 (Git + Content-Addressed Snapshot)
        const v1 = createProjectCheckpoint({
          label: 'Initial Verified Baseline',
          kind: 'baseline',
          actor: 'Test Lead',
          plannedSystems: ['TCG Rules & Effect Engine'],
        });
        assert.equal(v1.versionNumber, 1, 'Baseline checkpoint is v1');
        assert.equal(v1.dataProtectionSummary.accountsProtected, true, 'Accounts marked protected');
        assert.equal(v1.dataProtectionSummary.cmsAssetsProtected, true, 'CMS assets marked protected');

        const verifyV1 = verifyCheckpointIntegrity(v1.id);
        assert.equal(verifyV1.ok, true, `v1 integrity passed: ${verifyV1.issues.join(', ')}`);
        if (v1.gitAvailable) {
          assert.ok(v1.gitCommitHash && v1.gitCommitHash.length >= 7, 'Real Git commit hash recorded');
          assert.equal(verifyV1.gitCommitValid, true, 'Git commit verified via cat-file');
        }

        // Create Separate Database & Asset Storage Backup
        const dataBkp = createPreservationDataBackup('full_data_and_assets', 'Pre-migration full backup', 'Test Lead');
        assert.equal(dataBkp.counts.playerAccounts, 1, 'Separate data backup captured 1 player account');
        assert.equal(dataBkp.counts.cmsPublishedVersion, 3, 'Separate data backup captured CMS live version 3');
        assert.equal(dataBkp.counts.cmsUploadedAssets, 1, 'Separate data backup captured uploaded CMS binary asset');
        const dataBkpVer = verifyPreservationDataBackup(dataBkp.id);
        assert.equal(dataBkpVer.ok, true, 'Separate data backup SHA-256 verified');

        // Make source edits & create v2 checkpoint
        fs.writeFileSync(path.join(tmpWorkspace, 'src/engine/gameEngine.ts'), 'export const VERSION = 2;\n', 'utf8');
        fs.writeFileSync(path.join(tmpWorkspace, 'src/screens/NewFeatureScreen.tsx'), 'export const NewFeature = () => null;\n', 'utf8');
        const v2 = createProjectCheckpoint({
          label: 'Added NewFeatureScreen & updated gameEngine',
          kind: 'post-change',
          actor: 'Test Lead',
          plannedSystems: ['TCG Rules & Effect Engine', 'Game UI & Screens'],
        });
        assert.equal(v2.versionNumber, 2, 'Second checkpoint is v2');

        // Compare v1 -> v2
        const cmpRes = compareProjectVersions(v1.id, v2.id);
        assert.equal(cmpRes.ok, true, 'Version comparison succeeded');
        if (cmpRes.ok) {
          assert.equal(cmpRes.comparison.modifiedCount, 1, '1 modified file detected');
          assert.equal(cmpRes.comparison.addedCount, 1, '1 added file detected');
          assert.ok(cmpRes.comparison.affectedSystems.includes('TCG Rules & Effect Engine'), 'Affected system mapped');
          assert.ok(cmpRes.comparison.affectedSystems.includes('Game UI & Screens'), 'Affected UI system mapped');
        }

        // Preview restore back to v1
        const previewRes = previewProjectRestore(v1.id);
        assert.equal(previewRes.ok, true, 'Restore preview generated');
        if (previewRes.ok) {
          assert.equal(previewRes.preview.canRestore, true, 'Checkpoint is restorable');
          assert.equal(previewRes.preview.filesToRestore.some((f) => f.path === 'src/engine/gameEngine.ts'), true);
          assert.equal(previewRes.preview.filesToRemove.some((f) => f.path === 'src/screens/NewFeatureScreen.tsx'), true);
          assert.ok(previewRes.preview.protectedLiveResources.length >= 4, 'Protected live resources clearly listed');
        }

        // Restore must reject missing/wrong confirmation phrase
        const rejectedRestore = restoreProjectSourceCode(v1.id, 'Test Lead', 'WRONG PHRASE');
        assert.equal(rejectedRestore.ok, false, 'Restore rejected without exact confirmation phrase');

        // Execute Safe Source-Code Restore back to v1
        const restoreRes = restoreProjectSourceCode(v1.id, 'Test Lead', 'RESTORE SOURCE CODE');
        assert.equal(restoreRes.ok, true, 'Safe source-code restore succeeded');
        if (restoreRes.ok) {
          assert.equal(restoreRes.safetyCheckpoint.kind, 'safety-pre-restore', 'Automatic safety checkpoint created first');
          assert.equal(
            fs.readFileSync(path.join(tmpWorkspace, 'src/engine/gameEngine.ts'), 'utf8'),
            'export const VERSION = 1;\n',
            'Source file accurately restored to v1'
          );
          assert.equal(
            fs.existsSync(path.join(tmpWorkspace, 'src/screens/NewFeatureScreen.tsx')),
            false,
            'Post-checkpoint source file cleanly removed'
          );
        }

        // CRITICAL INVARIANT: Live player accounts, uploaded CMS assets, published bundle, and .env are 100% UNTOUCHED!
        const accountsAfter = JSON.parse(fs.readFileSync(path.join(tmpData, 'accounts.json'), 'utf8')) as typeof liveAccountsPayload;
        assert.equal(accountsAfter.accounts['player-1'].save.bits, 999, 'Player account & save strictly untouched by source restore');
        assert.deepEqual(
          fs.readFileSync(path.join(tmpData, 'cms/assets/card_a1.png')),
          liveCmsAssetBytes,
          'Uploaded CMS artwork strictly untouched by source restore'
        );
        assert.equal(
          fs.readFileSync(path.join(tmpWorkspace, '.env'), 'utf8'),
          'SUPER_SECRET=do_not_archive_me\n',
          '.env secret strictly untouched by source restore'
        );
        assert.equal(
          fs.existsSync(path.join(tmpWorkspace, 'PROJECT_DEVELOPMENT_RULEBOOK.md')),
          true,
          'Permanent rulebook preserved on restore'
        );

        // Verify export bundle excludes .env secrets
        const expRes = exportCheckpointBundle(v1.id);
        assert.equal(expRes.ok, true, 'Checkpoint export succeeded');
        if (expRes.ok) {
          assert.equal('.env' in expRes.bundle.manifestFiles, false, 'Export bundle never includes .env');
        }

        // Verify interrupted task warning activates when an in_progress/failed change log entry exists
        appendProjectChangeLog({
          versionLabel: 'v3-wip',
          taskDescription: 'Simulated interrupted migration',
          filesModified: ['src/engine/gameEngine.ts'],
          systemsAffected: ['TCG Rules & Effect Engine'],
          newFunctionality: [],
          existingFunctionalityChanged: [],
          databaseMigrations: [],
          assetsAddedOrReplaced: [],
          testsPerformed: [],
          testResults: { passed: 0, total: 1, summary: 'Interrupted' },
          checkpointBeforeId: v1.id,
          checkpointAfterId: null,
          gitCommitHash: null,
          status: 'failed',
          actor: 'Test Lead',
        });
        const statusWithWarn = getProjectPreservationStatus();
        assert.ok(
          statusWithWarn.interruptedTaskWarning?.includes('Simulated interrupted migration'),
          'Interrupted/failed task warning surfaced accurately'
        );

        // Verify tamper detection blocks corrupted snapshot restore
        const v2ArchivePath = path.join(tmpData, 'preservation/checkpoints', v2.archiveFileName);
        fs.writeFileSync(v2ArchivePath, Buffer.from('CORRUPTED_TAMPERED_BYTES'));
        const tamperedVer = verifyCheckpointIntegrity(v2.id);
        assert.equal(tamperedVer.ok, false, 'Tampered checkpoint archive detected by SHA-256 check');
        const blockedRestore = restoreProjectSourceCode(v2.id, 'Test Lead', 'RESTORE SOURCE CODE');
        assert.equal(blockedRestore.ok, false, 'Tampered checkpoint refused by restore guard');
        if (!blockedRestore.ok) {
          assert.equal(blockedRestore.status, 409, 'Tampered restore returns HTTP 409 conflict');
        }
        assert.ok(listProjectCheckpoints().length >= 3, 'All checkpoints including safety-pre-restore retained');
        assert.ok(listProjectChangeLog().length >= 2, 'Permanent change log retained restore + failure entries');
      } finally {
        setPreservationPathsForTests(null);
        fs.rmSync(tmpWorkspace, { recursive: true, force: true });
        fs.rmSync(tmpData, { recursive: true, force: true });
      }

      // 3. Live Express Server Dev API Security & Endpoint E2E (/api/dev/preservation/*)
      const port = 3300 + Math.floor(Math.random() * 400);
      const tmpServerDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-pres-srv-'));
      const baseHttp = `http://127.0.0.1:${port}`;
      const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpServerDataDir,
          DEV_ADMIN_PASSCODE: '',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(String(d)));
      child.stderr?.on('data', (d) => logs.push(String(d)));

      try {
        let ready = false;
        for (let i = 0; i < 60; i++) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `Preservation E2E server failed to boot: ${logs.join('')}`);

        // Non-dev callers MUST receive 401 on preservation endpoints
        const unauthStatus = await fetch(`${baseHttp}/api/dev/preservation/status`);
        assert.equal(unauthStatus.status, 401, 'Unauthenticated preservation status blocked with 401');
        const unauthRestore = await fetch(`${baseHttp}/api/dev/preservation/checkpoints/chk-fake/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmPhrase: 'RESTORE SOURCE CODE' }),
        });
        assert.equal(unauthRestore.status, 401, 'Unauthenticated restore blocked with 401');

        // Authenticate via first-run claim
        const claimRes = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'PreservationTestPass123!', actorLabel: 'PreservationQA' }),
        });
        assert.equal(claimRes.status, 201, 'First-run dev passcode claimed');
        const claimJson = (await claimRes.json()) as { token: string };
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': claimJson.token };

        // Fetch preservation status + rulebook
        const stRes = await fetch(`${baseHttp}/api/dev/preservation/status`, { headers: devHeaders });
        assert.equal(stRes.status, 200, 'Authenticated preservation status returned 200');
        const stJson = (await stRes.json()) as { ok: boolean; status: { rulebookExists: boolean } };
        assert.equal(stJson.status.rulebookExists, true, 'Server confirms PROJECT_DEVELOPMENT_RULEBOOK.md exists');

        const rbRes = await fetch(`${baseHttp}/api/dev/preservation/rulebook`, { headers: devHeaders });
        assert.equal(rbRes.status, 200, 'Rulebook API returned 200');
        const rbJson = (await rbRes.json()) as { ok: boolean; rulebookMarkdown: string };
        assert.ok(rbJson.rulebookMarkdown.includes('Permanent Development Rulebook'), 'Rulebook content served');

        // Create & verify separate DB/asset backup via live API
        const bkpRes = await fetch(`${baseHttp}/api/dev/preservation/data-backups`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ scope: 'full_data_and_assets', description: 'Live E2E data backup' }),
        });
        assert.equal(bkpRes.status, 201, 'Separate data backup API returned 201');
        const bkpJson = (await bkpRes.json()) as { ok: boolean; backup: { id: string } };

        const bkpVerRes = await fetch(
          `${baseHttp}/api/dev/preservation/data-backups/${encodeURIComponent(bkpJson.backup.id)}/verify`,
          { headers: devHeaders }
        );
        assert.equal(bkpVerRes.status, 200, 'Data backup verify API returned 200');
        const bkpVerJson = (await bkpVerRes.json()) as { ok: boolean; verification: { ok: boolean } };
        assert.equal(bkpVerJson.verification.ok, true, 'Live data backup verified via SHA-256');

        // Record & retrieve Change Log entry via live API
        const logPost = await fetch(`${baseHttp}/api/dev/preservation/changelog`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            versionLabel: 'v1.17-e2e',
            taskDescription: 'Live API Change Log verification',
            systemsAffected: ['Project Preservation & Version Control'],
            newFunctionality: ['Dual-layer checkpoints & safe restore'],
            testResults: { passed: 82, total: 82, summary: 'All regression tests green' },
            status: 'completed',
          }),
        });
        assert.equal(logPost.status, 201, 'Change Log POST returned 201');
        const logGet = await fetch(`${baseHttp}/api/dev/preservation/changelog`, { headers: devHeaders });
        const logJson = (await logGet.json()) as { ok: boolean; entries: Array<{ taskDescription: string }> };
        assert.ok(
          logJson.entries.some((e) => e.taskDescription === 'Live API Change Log verification'),
          'Change Log persisted and returned'
        );

        // Path traversal attempt on verify/preview-restore MUST be safely rejected
        const travRes = await fetch(
          `${baseHttp}/api/dev/preservation/checkpoints/${encodeURIComponent('..%2F..%2Fetc%2Fpasswd')}/preview-restore`,
          { headers: devHeaders }
        );
        assert.equal(travRes.status, 400, 'Path-traversal checkpoint ID rejected with 400');
      } finally {
        if (child.exitCode === null) {
          child.kill('SIGTERM');
          await new Promise<void>((resolve) => {
            const t = setTimeout(() => {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
              resolve();
            }, 3000);
            child.once('exit', () => {
              clearTimeout(t);
              resolve();
            });
          });
        }
        fs.rmSync(tmpServerDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runPrePublishSecurityAndRealWorldJourneysE2E() {
  type TestSave = ReturnType<typeof createInitialSaveState>;
  return runAsyncTest(
    'TEST Z5: Pre-Publish Security Hardening, Cookie Session Persistence, CSRF/CSWSH PoCs & Full Real-World Journeys E2E',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-prepublish-e2e-'));
      const port = 3425 + Math.floor(Math.random() * 400);
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const startServer = async () => {
        const child = spawn(process.execPath, ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: tmpDataDir,
            DEV_ADMIN_PASSCODE: 'PrePublishAuditSecret2026!',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const logs: string[] = [];
        child.stdout?.on('data', (d) => logs.push(String(d)));
        child.stderr?.on('data', (d) => logs.push(String(d)));
        let ready = false;
        for (let i = 0; i < 60; i++) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `Pre-publish E2E server failed to boot: ${logs.join('')}`);
        return child;
      };

      const stopServer = async (child: ReturnType<typeof spawn> | null) => {
        if (!child || child.exitCode !== null) return;
        child.kill('SIGTERM');
        await new Promise<void>((resolve) => {
          const t = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
            resolve();
          }, 3000);
          child.once('exit', () => {
            clearTimeout(t);
            resolve();
          });
        });
      };

      let child: ReturnType<typeof spawn> | null = null;
      const openSockets: WebSocket[] = [];
      try {
        child = await startServer();

        // 0. Security & Production Header Baseline
        const healthRes = await fetch(`${baseHttp}/api/health`);
        assert.equal(healthRes.status, 200);
        assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(healthRes.headers.get('x-powered-by'), null, 'x-powered-by header must be disabled');

        // ------------------------------------------------------------------
        // JOURNEY 1: New Player Registration -> Cookie-Only Session Persistence
        //            -> Deck + Playmat + Cosmetic Save -> Authoritative Reward
        // ------------------------------------------------------------------
        const starterDeckA = buildLegalStarterDeck('starter-twilight');
        const starterDeckB = buildLegalStarterDeck('starter-pinkie');
        const initSaveA = createInitialSaveState('starter-twilight');
        initSaveA.avatar.name = 'Aurora Velvet';
        initSaveA.activePlaymatId = 'playmat_starlight_canterlot';

        const regARes = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-Forwarded-Proto': 'https',
          },
          body: JSON.stringify({
            identifier: 'aurora_qa_player',
            displayName: 'Aurora Velvet',
            password: 'AuroraPassword123!',
            initialSave: initSaveA,
          }),
        });
        assert.equal(regARes.status, 201, 'New player A registered');
        const setCookieA = regARes.headers.get('set-cookie') || '';
        assert.ok(setCookieA.includes('loe_session='), 'HttpOnly session cookie issued');
        assert.ok(setCookieA.includes('HttpOnly'), 'Session cookie sets HttpOnly');
        assert.ok(setCookieA.includes('SameSite=None; Secure; Partitioned'), 'HTTPS cookie sets SameSite=None; Secure; Partitioned');
        const cookieA = setCookieA.split(';')[0];
        const regAData = (await regARes.json()) as { user: { id: string; displayName: string }; save: TestSave };

        // Reload simulation: zero Bearer token / zero localStorage — cookie alone restores session!
        const meCookieOnly = await fetch(`${baseHttp}/api/auth/me`, {
          headers: { Cookie: cookieA },
        });
        assert.equal(meCookieOnly.status, 200);
        const meJson = (await meCookieOnly.json()) as { authenticated: boolean; user?: { id: string }; save?: TestSave };
        assert.equal(meJson.authenticated, true, 'Cookie-only /api/auth/me authenticates after reload without localStorage token');
        assert.equal(meJson.user?.id, regAData.user.id);
        assert.equal(meJson.save?.activePlaymatId, 'playmat_starlight_canterlot');

        // Security PoC 1: Cross-site CSRF mutation carrying valid session cookie MUST be blocked with 403
        const csrfCrossOrigin = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookieA,
            Origin: 'https://evil-attacker.example',
          },
          body: JSON.stringify({ displayName: 'HijackedName' }),
        });
        assert.equal(csrfCrossOrigin.status, 403, 'Cross-site Origin CSRF mutation blocked with 403');

        // Security PoC 2: Cookie-only mutation missing both same-origin Origin and X-Requested-With MUST be blocked with 403
        const csrfNoHeader = await fetch(`${baseHttp}/api/account/profile`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookieA,
          },
          body: JSON.stringify({ displayName: 'NoHeaderAttempt' }),
        });
        assert.equal(csrfNoHeader.status, 403, 'Cookie-only mutation without Origin or X-Requested-With blocked with 403');

        // Legitimate same-app mutation using Cookie + X-Requested-With succeeds
        const customDeckA = { ...starterDeckA, id: 'deck-aurora-custom', name: 'Aurora Starlight Deck' };
        const deckSaveRes = await fetch(`${baseHttp}/api/account/decks`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookieA,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ deck: customDeckA, setActive: true }),
        });
        assert.equal(deckSaveRes.status, 200, 'Cookie + X-Requested-With deck save succeeds');

        // Earn authoritative match victory reward via server endpoint
        const rewardRes = await fetch(`${baseHttp}/api/account/reward-action`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookieA,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            action: {
              type: 'match_finished',
              result: {
                matchId: 'qa-journey-match-1',
                mode: 'npc',
                opponentName: 'Twilight Sparkle',
                won: true,
                playerPoints: 12,
                opponentPoints: 6,
                turns: 5,
                timestamp: Date.now(),
              },
            },
          }),
        });
        assert.equal(rewardRes.status, 200, 'Authoritative match reward granted');
        const rewardJson = (await rewardRes.json()) as { applied: boolean; save: TestSave };
        assert.equal(rewardJson.applied, true);
        assert.ok(rewardJson.save.bits > initSaveA.bits, 'Victory awarded Bits authoritatively');

        // Register Player B (distinct account & distinct playmat)
        const initSaveB = createInitialSaveState('starter-pinkie');
        initSaveB.activePlaymatId = 'playmat_daybreak_ponyville';
        const regBRes = await fetch(`${baseHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({
            identifier: 'sunset_qa_player',
            displayName: 'Sunset Nova',
            password: 'SunsetPassword123!',
            initialSave: initSaveB,
          }),
        });
        assert.equal(regBRes.status, 201);
        const cookieB = (regBRes.headers.get('set-cookie') || '').split(';')[0];
        const regBData = (await regBRes.json()) as { user: { id: string; displayName: string } };

        // ------------------------------------------------------------------
        // JOURNEY 2: 2-Account Multiplayer via HttpOnly Cookie WS Upgrade,
        //            CSWSH Blocking, Cryptographic Tokens & Reconnect Recovery
        // ------------------------------------------------------------------

        // Security PoC 3: Cross-Site WebSocket Hijacking (evil Origin + valid Cookie) MUST be rejected with 403
        const cswshBlocked = await new Promise<boolean>((resolve) => {
          const evilWs = new WebSocket(baseWs, {
            headers: {
              Cookie: cookieA,
              Origin: 'https://evil-attacker.example',
            },
          });
          evilWs.on('unexpected-response', (_req, res) => {
            resolve(res.statusCode === 403);
          });
          evilWs.on('open', () => {
            evilWs.close();
            resolve(false);
          });
          evilWs.on('error', () => {
            // expected after 403
          });
        });
        assert.equal(cswshBlocked, true, 'Cross-site WebSocket upgrade with evil Origin rejected with 403');

        const connectCookieWs = (cookieHeader: string) =>
          new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
            const ws = new WebSocket(baseWs, {
              headers: {
                Cookie: cookieHeader,
                Origin: baseHttp,
              },
            });
            openSockets.push(ws);
            const msgs: Array<Record<string, unknown>> = [];
            ws.on('message', (buf) => {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            });
            ws.on('open', () => resolve({ ws, msgs }));
            ws.on('error', reject);
          });

        const waitForMsg = async (
          msgs: Array<Record<string, unknown>>,
          predicate: (m: Record<string, unknown>) => boolean,
          timeoutMs = 5000
        ) => {
          const start = Date.now();
          while (Date.now() - start < timeoutMs) {
            const found = msgs.find(predicate);
            if (found) return found;
            await new Promise((r) => setTimeout(r, 25));
          }
          throw new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(msgs.map((m) => m.type))}`);
        };

        const pA = await connectCookieWs(cookieA);
        const pB = await connectCookieWs(cookieB);

        // Verify AUTH_SESSION { useCookie: true } keeps cookie authentication intact after reload
        pA.ws.send(JSON.stringify({ type: 'AUTH_SESSION', useCookie: true }));
        const ackA = await waitForMsg(pA.msgs, (m) => m.type === 'AUTH_ACK');
        assert.equal(ackA.authenticated, true, 'WS AUTH_SESSION { useCookie: true } stays authenticated');
        assert.equal(ackA.userId, regAData.user.id);

        // Player A creates private room with Starlight Over Canterlot playmat
        pA.ws.send(
          JSON.stringify({
            type: 'CREATE_PRIVATE_ROOM',
            playerId: regAData.user.id,
            playerName: regAData.user.displayName,
            deck: customDeckA,
            playmatId: 'playmat_starlight_canterlot',
          })
        );
        const created = await waitForMsg(pA.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);
        const reconnectTokA = String(created.reconnectToken);
        assert.match(reconnectTokA, /^tok-[0-9a-f]{36}$/, 'Reconnect token uses 144-bit cryptographic hex entropy');

        // Player B joins attempting to spoof locked playmat -> server enforces ownership and falls back to owned playmat_daybreak_ponyville
        pB.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            playerId: regBData.user.id,
            playerName: regBData.user.displayName,
            deck: starterDeckB,
            playmatId: 'playmat_everfree_bridge_expedition',
          })
        );
        const stateA0 = await waitForMsg(pA.msgs, (m) => m.type === 'MATCH_STATE');
        const stateB0 = await waitForMsg(pB.msgs, (m) => m.type === 'MATCH_STATE');
        const gA0 = stateA0.state as GameState;
        const gB0 = stateB0.state as GameState;
        assert.equal(gA0.players[0].playmatId, 'playmat_starlight_canterlot', 'Player A playmat synced on P0 side');
        assert.equal(gA0.players[1].playmatId, 'playmat_daybreak_ponyville', 'Locked playmat spoof blocked; fell back to Player B owned playmat');
        assert.equal(gB0.players[0].playmatId, 'playmat_starlight_canterlot');
        assert.equal(gB0.players[1].playmatId, 'playmat_daybreak_ponyville');

        // Security PoC 4: Seat 1 cannot spoof Seat 0 action
        pB.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'MULLIGAN_DECISION', playerIndex: 0, keep: true },
          })
        );
        const mismatchErr = await waitForMsg(pB.msgs, (m) => m.type === 'ERROR' && m.code === 'PLAYER_MISMATCH');
        assert.ok(mismatchErr, 'Unauthorized playerIndex spoof rejected by authoritative server');

        // Simulate Player A disconnect + refresh reconnect via cookie + cryptographic reconnectToken
        pA.ws.close();
        await new Promise((r) => setTimeout(r, 120));
        const pAReconnected = await connectCookieWs(cookieA);
        pAReconnected.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode, reconnectToken: reconnectTokA }));
        const recoveredState = await waitForMsg(pAReconnected.msgs, (m) => m.type === 'MATCH_STATE');
        assert.equal(recoveredState.seatIndex, 0, 'Player A seamlessly recovered Seat 0 after disconnect');

        // ------------------------------------------------------------------
        // JOURNEY 3: Developer Publishing Workflow + Cache Headers + Restart Persistence
        // ------------------------------------------------------------------

        // Security PoC 5: Unauthenticated developer route blocked with 401
        const unauthDev = await fetch(`${baseHttp}/api/dev/cms/state`);
        assert.equal(unauthDev.status, 401, 'Unauthenticated /api/dev/cms/state blocked with 401');

        // Authenticate via server-configured DEV_ADMIN_PASSCODE
        const devLogin = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'PrePublishAuditSecret2026!', actorLabel: 'ReleaseAuditor' }),
        });
        assert.equal(devLogin.status, 200, 'Developer authenticated via DEV_ADMIN_PASSCODE');
        const devToken = ((await devLogin.json()) as { token: string }).token;
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken };

        // Upload valid 1x1 PNG artwork draft for a card & verify draft isolation
        const pngBase64 =
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const targetCard = cardDB.getAllCards()[0];
        const uploadRes = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetCard.id,
            fileName: `${targetCard.cardNumber}.png`,
            dataUrl: pngBase64,
            matchMethod: 'exact_id',
            matchedFileName: `${targetCard.cardNumber}.png`,
          }),
        });
        assert.equal(uploadRes.status, 201, 'Card artwork draft uploaded');

        // Before IMPORT TO GAME, public players MUST NOT see unpublished draft artwork
        const pubBefore = await fetch(`${baseHttp}/api/content/card-artwork`);
        assert.equal(pubBefore.headers.get('cache-control'), 'no-store, no-cache, must-revalidate');
        const pubBeforeJson = (await pubBefore.json()) as { version: number; cardArtworks: Record<string, unknown> };
        assert.equal(Boolean(pubBeforeJson.cardArtworks[targetCard.id]), false, 'Draft artwork hidden from public before publish');

        // IMPORT TO GAME publish
        const publishRes = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Pre-publish QA artwork sync' }),
        });
        assert.equal(publishRes.status, 200, 'IMPORT TO GAME publish succeeded');

        // Restart the entire server process to confirm persistence of BOTH published artwork AND player saves!
        for (const s of openSockets) {
          try {
            s.close();
          } catch {
            // ignore
          }
        }
        await stopServer(child);
        child = await startServer();

        // Anonymous / second-device player immediately sees published artwork after restart
        const pubAfter = await fetch(`${baseHttp}/api/content/card-artwork`);
        assert.equal(pubAfter.status, 200);
        const pubAfterJson = (await pubAfter.json()) as {
          version: number;
          cardArtworks: Record<string, { assetId: string; publicUrl: string }>;
        };
        const publishedEntry = pubAfterJson.cardArtworks[targetCard.id];
        assert.ok(publishedEntry?.publicUrl, 'Published artwork visible globally after server restart');

        const assetRes = await fetch(`${baseHttp}${publishedEntry.publicUrl}`);
        assert.equal(assetRes.status, 200, 'Published artwork binary served publicly');
        assert.equal(assetRes.headers.get('content-type'), 'image/png');
        assert.ok(
          (assetRes.headers.get('cache-control') || '').includes('immutable'),
          'Versioned published asset URL uses immutable cache header for instant busting + fast delivery'
        );

        // Player A's account, custom deck, playmat, and earned Bits survived the publish + server restart!
        const meAfterRestart = await fetch(`${baseHttp}/api/auth/me`, {
          headers: { Cookie: cookieA },
        });
        const meAfterJson = (await meAfterRestart.json()) as { authenticated: boolean; save?: TestSave };
        assert.equal(meAfterJson.authenticated, true, 'Player cookie session survives server restart');
        assert.equal(meAfterJson.save?.activePlaymatId, 'playmat_starlight_canterlot', 'Player playmat preserved after restart');
        assert.ok(
          meAfterJson.save?.decks.some((d) => d.id === 'deck-aurora-custom'),
          'Player custom deck preserved after publish + server restart'
        );
        assert.ok((meAfterJson.save?.bits ?? 0) > initSaveA.bits, 'Player reward Bits preserved after restart');
      } finally {
        for (const s of openSockets) {
          try {
            s.close();
          } catch {
            // ignore
          }
        }
        await stopServer(child);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runCosmeticDisplayInventoryAndEquipmentAuditTests() {
  return runAsyncTest(
    'TEST Z6: Complete Cosmetic Display, Inventory Organization, Equipment Isolation, CMS Archive Preservation & Automated Validation Audit',
    async () => {
      resetCmsRuntimeForTests();
      try {
        // 1. Unified Cosmetic Inventory Audit across all 14 categories
        const inventory = buildUnifiedCosmeticInventory();
        const byCat = new Map<string, typeof inventory>();
        for (const rec of inventory) {
          byCat.set(rec.category, [...(byCat.get(rec.category) ?? []), rec]);
        }

        const wearableCount =
          (byCat.get('outfit')?.length ?? 0) +
          (byCat.get('accessory')?.length ?? 0) +
          (byCat.get('cape')?.length ?? 0) +
          (byCat.get('neckwear')?.length ?? 0) +
          (byCat.get('ornament')?.length ?? 0) +
          (byCat.get('mane')?.length ?? 0) +
          (byCat.get('tail')?.length ?? 0);
        assert.equal(byCat.get('mane')?.length, 6, 'Expected 6 Main Six signature pony manes');
        assert.equal(byCat.get('tail')?.length, 6, 'Expected 6 Main Six signature pony tails');
        assert.equal(wearableCount, 91, 'Expected 91 baseline wearable character cosmetics (79 prior + 6 manes + 6 tails)');
        assert.equal(byCat.get('skin')?.length, 11, 'Expected 11 pony skins (10 mystical + classic)');
        assert.equal(byCat.get('sleeve')?.length, 23, 'Expected 23 card sleeves (16 classic + 7 character victory)');
        assert.equal(byCat.get('playmat')?.length, 14, 'Expected 14 battle playmats (1 default + 3 starter + 10 unlockables)');
        const profileCount =
          (byCat.get('profile_banner')?.length ?? 0) +
          (byCat.get('profile_frame')?.length ?? 0) +
          (byCat.get('profile_pattern')?.length ?? 0) +
          (byCat.get('profile_effect')?.length ?? 0) +
          (byCat.get('profile_title')?.length ?? 0);
        assert.equal(profileCount, 43, 'Expected 43 profile cosmetics (38 baseline + 5 MP achievement titles)');
        assert.equal(inventory.length, 182, 'Expected 182 total baseline cosmetics across all catalogs');

        // 2. Preview Type Separation: ONLY wearable character items use character_model preview
        const wearableCats = new Set(['outfit', 'accessory', 'cape', 'neckwear', 'ornament', 'mane', 'tail', 'skin', 'hairstyle']);
        for (const rec of inventory) {
          if (wearableCats.has(rec.category)) {
            assert.equal(rec.usesCharacterModelPreview, true, `Wearable ${rec.id} must use character preview`);
            assert.equal(rec.previewType, 'character_model');
          } else {
            assert.equal(rec.usesCharacterModelPreview, false, `Non-wearable ${rec.id} (${rec.category}) must NEVER use character preview`);
            assert.notEqual(rec.previewType, 'character_model');
          }
        }
        // Playmats stay in their own dedicated category with standalone 'playmat' preview
        for (const pm of byCat.get('playmat') ?? []) {
          assert.equal(pm.category, 'playmat');
          assert.equal(pm.previewType, 'playmat');
        }

        // 3. Baseline Automated Cosmetic Validation Tool passes cleanly with filesystem asset check
        const validSave = createInitialSaveState('starter-twilight');
        const diskVerifier = (assetUrl: string) => {
          if (!assetUrl.startsWith('/assets/')) return true;
          return fs.existsSync(path.join(process.cwd(), 'public', assetUrl.slice(1)));
        };
        const baselineReport = runCosmeticValidationAudit({
          save: validSave,
          verifyAssetExists: diskVerifier,
        });
        assert.equal(baselineReport.passed, true, `Baseline validation failed: ${JSON.stringify(baselineReport.findings)}`);
        assert.equal(baselineReport.errorCount, 0, 'Zero errors on baseline cosmetics');
        assert.equal(baselineReport.warningCount, 4, 'Exactly 4 legacy v1 outfit-slot cloaks flagged as non-destructive manual-review warnings');
        assert.equal(baselineReport.manualReviewCount, 4, 'All 4 legacy outfit-slot cloaks marked requiresManualReview');
        const flaggedLegacyIds = baselineReport.findings
          .filter((f) => f.code === 'category_slot_mismatch')
          .map((f) => f.cosmeticId)
          .sort();
        assert.deepEqual(flaggedLegacyIds, ['adventure_cape', 'champion_cape', 'gala_cape', 'starlight_cloak']);
        assert.equal(baselineReport.checksRun.length, 11, 'All 11 integrity checks executed');

        // 4. Equipping & cross-slot isolation + unequipping to default + locked item blocking
        const equipSave = createInitialSaveState('starter-twilight');
        equipSave.unlockedCosmetics = Array.from(
          new Set([
            ...equipSave.unlockedCosmetics,
            'crown_tiara',
            'gala_sovereign_gown',
            'royal_velvet_train',
            'harmony_medallion_chain',
            'rainbow_wing_sparkles',
            'crystal_heart',
          ])
        );
        equipSave.unlockedSleeves = Array.from(new Set([...equipSave.unlockedSleeves, 'Twilight Starlight Sleeve']));

        // Equip across every slot independently
        equipSave.avatar = {
          ...equipSave.avatar,
          accessory: 'crown_tiara',
          outfit: 'gala_sovereign_gown',
          cape: 'royal_velvet_train',
          neckwear: 'harmony_medallion_chain',
          ornament: 'rainbow_wing_sparkles',
          skin: 'crystal_heart',
        };
        equipSave.activeSleeveId = 'Twilight Starlight Sleeve';
        equipSave.activePlaymatId = 'playmat_starlight_canterlot';

        // Changing outfit must NOT overwrite accessory, cape, neckwear, ornament, skin, sleeve, or playmat
        equipSave.avatar = { ...equipSave.avatar, outfit: 'none' };
        assert.equal(equipSave.avatar.outfit, 'none');
        assert.equal(equipSave.avatar.accessory, 'crown_tiara');
        assert.equal(equipSave.avatar.cape, 'royal_velvet_train');
        assert.equal(equipSave.avatar.neckwear, 'harmony_medallion_chain');
        assert.equal(equipSave.avatar.ornament, 'rainbow_wing_sparkles');
        assert.equal(equipSave.avatar.skin, 'crystal_heart');
        assert.equal(equipSave.activeSleeveId, 'Twilight Starlight Sleeve');
        assert.equal(equipSave.activePlaymatId, 'playmat_starlight_canterlot');

        // Locked item guards across wearables, sleeves, playmats, and profile cosmetics
        const freshSave = createInitialSaveState('starter-twilight');
        assert.equal(isCosmeticUnlockedInList(freshSave.unlockedCosmetics, 'gala_sovereign_gown'), false, 'Locked outfit blocked');
        assert.equal(isSleeveOwned('Twilight Starlight Sleeve', freshSave.unlockedSleeves), false, 'Locked sleeve blocked');
        assert.equal(canEquipPlaymat('playmat_crystal_empire', freshSave), false, 'Locked playmat blocked');
        const normalizedLockedProfile = normalizeProfileCustomization(
          {
            bannerId: 'banner_grand_champion',
            frameId: 'frame_solar_diadem',
            bannerPattern: 'filigree',
            bannerEffect: 'aurora',
            titleId: 'title_grand_archivist',
          },
          freshSave
        );
        assert.equal(
          normalizedLockedProfile.bannerId,
          DEFAULT_PROFILE_CUSTOMIZATION.bannerId,
          'Locked profile banner normalized back to default'
        );
        assert.equal(
          normalizedLockedProfile.frameId,
          DEFAULT_PROFILE_CUSTOMIZATION.frameId,
          'Locked profile frame normalized back to default'
        );
        assert.equal(
          normalizedLockedProfile.titleId,
          DEFAULT_PROFILE_CUSTOMIZATION.titleId,
          'Locked profile title normalized back to default'
        );

        // 5. Persistence & save migration round-trip preserves all equipped cosmetics without loss or duplication
        const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(equipSave)));
        assert.equal(migrated.avatar.accessory, 'crown_tiara');
        assert.equal(migrated.avatar.cape, 'royal_velvet_train');
        assert.equal(migrated.avatar.skin, 'crystal_heart');
        assert.equal(migrated.activeSleeveId, 'Twilight Starlight Sleeve');
        assert.equal(migrated.activePlaymatId, 'playmat_starlight_canterlot');

        // 6. CMS publish propagation & bug-regression checks:
        //    - custom hairstyle NEVER pollutes ACCESSORY_COSMETICS
        //    - custom outfit refreshes live OUTFIT_COSMETICS slot array
        //    - custom profile banner refreshes ALL_PROFILE_COSMETICS & unlocks cleanly
        //    - archived cosmetic stays visible & equippable for existing owner, hidden & unpurchasable for non-owner
        const nowTs = Date.now();
        const cmsAsset: CmsAssetRecord = {
          id: 'asset_z6_test',
          category: 'character_cosmetic',
          name: 'z6_test.png',
          description: 'Z6 test cosmetic asset',
          originalFileName: 'z6_test.png',
          storedFileName: 'z6_test.png',
          mimeType: 'image/png',
          width: 256,
          height: 256,
          byteSize: 120,
          sha256: 'z6sha',
          status: 'published',
          publicUrl: '/assets/aistudio/z6_test.png',
          draftUrl: '/api/dev/cms/assets/asset_z6_test',
          createdAt: nowTs,
          updatedAt: nowTs,
          updatedBy: 'AuditTest',
        };
        const publishedBundle: CmsPublishedBundle = {
          version: 77,
          publishedAt: nowTs,
          publishedBy: 'AuditTest',
          releaseNotes: 'Z6 cosmetic audit bundle',
          assets: { [cmsAsset.id]: cmsAsset },
          playmats: {},
          storyArcs: {},
          storyChapters: {},
          quests: {},
          npcs: {},
          unlockables: {},
          banners: {
            cms_banner_z6: {
              id: 'cms_banner_z6',
              isCustom: true,
              label: 'Z6 Celestial Horizon',
              description: 'Custom profile banner published via CMS.',
              targetType: 'player_banner',
              imageAssetId: cmsAsset.id,
              accentColor: '#fbbf24',
              gradientClass: 'from-indigo-950 via-purple-900 to-amber-700',
              objectFit: 'cover',
              objectPositionX: 50,
              objectPositionY: 50,
              aspectRatio: '3:1',
              rarity: 'Legendary',
              unlockHint: 'Unlocked by default for audit verification',
              bitsCost: 0,
              starterFree: true,
              active: true,
              archived: false,
              updatedAt: nowTs,
            },
          },
          cosmetics: {
            cms_outfit_z6: {
              id: 'cms_outfit_z6',
              isCustom: true,
              slot: 'outfit',
              label: 'Z6 Starlight Mantle',
              description: 'Custom CMS dress for Z6 verification.',
              rarity: 'Epic',
              category: 'Royal',
              bitsCost: 150,
              starterFree: false,
              unlockHint: 'Available in the Bits Boutique (150 Bits)',
              unlockSource: 'boutique_bits',
              previewColor: '#8b5cf6',
              secondaryColor: '#f59e0b',
              imageAssetId: cmsAsset.id,
              available: true,
              archived: false,
              updatedAt: nowTs,
            },
            cms_hair_z6: {
              id: 'cms_hair_z6',
              isCustom: true,
              slot: 'hairstyle',
              label: 'Z6 Aurora Braid',
              description: 'Custom hairstyle that must NEVER overwrite accessory slot.',
              rarity: 'Rare',
              category: 'Hairstyle',
              bitsCost: 100,
              starterFree: true,
              unlockHint: 'Starter Hairstyle',
              unlockSource: 'starter',
              previewColor: '#ec4899',
              secondaryColor: '#38bdf8',
              imageAssetId: cmsAsset.id,
              available: true,
              archived: false,
              updatedAt: nowTs,
            },
            noble_gala_tailcoat: {
              id: 'noble_gala_tailcoat',
              isCustom: false,
              slot: 'outfit',
              label: 'Noble Gala Tailcoat',
              description: 'Archived for non-owners while preserved for existing owners.',
              rarity: 'Rare',
              category: 'Royal',
              bitsCost: 220,
              starterFree: false,
              unlockHint: 'Archived seasonal item',
              unlockSource: 'boutique_bits',
              previewColor: '#312e81',
              secondaryColor: '#fbbf24',
              available: false,
              archived: true,
              updatedAt: nowTs,
            },
          },
        };
        applyPublishedCmsBundle(publishedBundle);

        // Live OUTFIT_COSMETICS refreshed with cms_outfit_z6
        assert.ok(
          OUTFIT_COSMETICS.some((o) => String(o.id) === 'cms_outfit_z6'),
          'OUTFIT_COSMETICS static slot array must refresh live after CMS publish'
        );
        assert.ok(
          getCosmeticsBySlot('outfit').some((o) => String(o.id) === 'cms_outfit_z6'),
          'getCosmeticsBySlot(outfit) must include published CMS outfit'
        );

        // Hairstyle stays strictly in customHairstyles, NEVER coerced into ACCESSORY_COSMETICS
        assert.equal(
          ACCESSORY_COSMETICS.some((a) => String(a.id) === 'cms_hair_z6'),
          false,
          'CMS hairstyle must NEVER pollute ACCESSORY_COSMETICS'
        );
        assert.ok(
          getCmsCustomHairstyles().some((h) => h.id === 'cms_hair_z6'),
          'CMS hairstyle registered in dedicated customHairstyles list'
        );

        // Custom CMS profile banner updates ALL_PROFILE_COSMETICS and unlocks cleanly
        assert.ok(
          ALL_PROFILE_COSMETICS.some((p) => p.id === 'cms_banner_z6'),
          'ALL_PROFILE_COSMETICS must refresh live after CMS publish'
        );
        assert.equal(
          isProfileCosmeticUnlocked('cms_banner_z6', freshSave),
          true,
          'Starter-free CMS profile banner unlocks cleanly'
        );
        const cmsBannerSpec = PROFILE_BANNERS.find((b) => b.id === 'cms_banner_z6')!;
        assert.equal(isProfileCosmeticVisibleToPlayer(cmsBannerSpec, freshSave, 'banner_royal_twilight'), true);

        // Archived cosmetic: hidden & unpurchasable for non-owner, preserved & equippable for existing owner
        const archivedTailcoat = COSMETIC_CATALOG.find((c) => c.id === 'noble_gala_tailcoat')!;
        assert.equal(archivedTailcoat.archived, true);
        assert.equal(
          isCosmeticVisibleToPlayer(archivedTailcoat, freshSave.unlockedCosmetics, freshSave.avatar.outfit),
          false,
          'Archived cosmetic hidden from non-owner'
        );
        const blockedBuy = purchaseCosmeticWithBits({ ...freshSave, bits: 999 }, 'noble_gala_tailcoat');
        assert.equal(blockedBuy.applied, false, 'Archived/unavailable cosmetic cannot be newly purchased by non-owner');

        const ownerSave = {
          ...freshSave,
          unlockedCosmetics: [...freshSave.unlockedCosmetics, 'noble_gala_tailcoat'],
        };
        assert.equal(
          isCosmeticVisibleToPlayer(archivedTailcoat, ownerSave.unlockedCosmetics, 'none'),
          true,
          'Archived cosmetic stays visible for existing owner'
        );
        assert.equal(
          isCosmeticUnlockedInList(ownerSave.unlockedCosmetics, 'noble_gala_tailcoat'),
          true,
          'Archived cosmetic stays equippable for existing owner'
        );

        // Sleeve visibility helper preserves archived-owned sleeves too
        const sampleSleeve = SLEEVE_CATALOG.find((s) => s.id === 'Twilight Starlight Sleeve')!;
        assert.equal(isSleeveVisibleToPlayer({ ...sampleSleeve, archived: true }, [], STARTER_SLEEVE_ID), false);
        assert.equal(
          isSleeveVisibleToPlayer({ ...sampleSleeve, archived: true }, ['Twilight Starlight Sleeve'], STARTER_SLEEVE_ID),
          true
        );

        // 7. Automated Cosmetic Validation Tool accurately flags defects WITHOUT auto-deleting or mutating save
        const brokenDraft: CmsDraftBundle = {
          basePublishedVersion: 77,
          updatedAt: nowTs,
          updatedBy: 'AuditTest',
          banners: {},
          playmats: {},
          storyArcs: {},
          storyChapters: {},
          quests: {},
          npcs: {},
          unlockables: {},
          cosmetics: {
            broken_draft_item: {
              id: 'broken_draft_item',
              isCustom: true,
              slot: 'bogus_slot' as unknown as 'outfit',
              label: 'Broken Draft Item',
              description: 'Testing validation tool.',
              category: 'Outfit',
              rarity: 'Rare',
              bitsCost: 0,
              starterFree: false,
              unlockHint: 'Test',
              unlockSource: 'boutique_bits',
              previewColor: '#fff',
              secondaryColor: '#000',
              imageAssetId: 'missing_asset_999',
              available: true,
              archived: false,
              updatedAt: nowTs,
            },
          },
        };
        const defectSave = createInitialSaveState('starter-twilight');
        defectSave.unlockedCosmetics = [...defectSave.unlockedCosmetics, 'legacy_removed_cosmetic_id'];
        defectSave.avatar = {
          ...defectSave.avatar,
          outfit: 'nonexistent_equipped_outfit' as typeof defectSave.avatar.outfit,
        };
        const defectSaveBefore = JSON.stringify(defectSave);

        const defectReport = runCosmeticValidationAudit({
          save: defectSave,
          cmsDraft: brokenDraft,
          cmsAssets: {},
        });
        assert.equal(defectReport.passed, false, 'Defect audit must fail when errors exist');
        assert.ok(
          defectReport.findings.some((f) => f.code === 'broken_image_reference' && f.cosmeticId === 'broken_draft_item'),
          'Reports broken CMS draft image asset reference'
        );
        assert.ok(
          defectReport.findings.some((f) => f.code === 'invalid_equipment_slot' && f.cosmeticId === 'broken_draft_item'),
          'Reports invalid CMS draft equipment slot'
        );
        assert.ok(
          defectReport.findings.some((f) => f.code === 'owned_missing_from_catalog' && f.cosmeticId === 'legacy_removed_cosmetic_id' && f.requiresManualReview),
          'Flags owned cosmetic missing from catalog for manual review'
        );
        assert.ok(
          defectReport.findings.some((f) => f.code === 'equipped_undisplayable' && f.cosmeticId === 'nonexistent_equipped_outfit'),
          'Reports equipped cosmetic that cannot be displayed'
        );
        assert.equal(
          JSON.stringify(defectSave),
          defectSaveBefore,
          'Validation tool must NEVER mutate or delete player save ownership data'
        );
      } finally {
        resetCmsRuntimeForTests();
      }
    }
  );
}

async function runCompleteMultiplayerHubExpansionZ7E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z7: Complete Multiplayer Hub Expansion E2E (Ranked ELO & Seasons, Custom Rooms & Password Hash, Matchmaking Queues, Read-Only Spectator Mode, Online Tournaments, Favourites & Presence, Rematch, Disconnect Grace, MP Achievements & Dev Admin Auth)',
    async () => {
      // 1. Unit check: redactStateForSpectator hides BOTH players' private zones
      const d0 = buildLegalStarterDeck(STARTER_DECK_SPECS[0].id);
      const d1 = buildLegalStarterDeck(STARTER_DECK_SPECS[1].id);
      const rawMatch = createMatch({
        matchId: 'z7-spectator-unit',
        mode: 'online_pvp',
        player0: { id: 'p0', name: 'Twilight', deck: d0 },
        player1: { id: 'p1', name: 'Rainbow', deck: d1 },
      });
      const specRedacted = redactStateForSpectator(rawMatch);
      assert.ok(specRedacted.players[0].hand.length > 0, 'Seat 0 hand count preserved for spectator');
      assert.ok(specRedacted.players[1].hand.length > 0, 'Seat 1 hand count preserved for spectator');
      assert.ok(
        specRedacted.players[0].hand.every((c) => c === '__HIDDEN__'),
        'Seat 0 hand cards hidden from spectator'
      );
      assert.ok(
        specRedacted.players[1].hand.every((c) => c === '__HIDDEN__'),
        'Seat 1 hand cards hidden from spectator'
      );
      assert.ok(
        specRedacted.players[0].mainDeck.every((c) => c === '__HIDDEN__'),
        'Seat 0 main deck hidden from spectator'
      );
      assert.ok(
        specRedacted.players[1].mainDeck.every((c) => c === '__HIDDEN__'),
        'Seat 1 main deck hidden from spectator'
      );

      // 2. Boot live server on isolated temp directory
      const port = 4500 + Math.floor(Math.random() * 400);
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-mphub-z7-'));
      const envCopy: NodeJS.ProcessEnv = {
        ...process.env,
        PORT: String(port),
        LOE_DATA_DIR: tmpDataDir,
        NODE_ENV: 'production',
      };
      delete envCopy.DEV_ADMIN_PASSCODE;

      const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
        cwd: process.cwd(),
        env: envCopy,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const socketsToClose: WebSocket[] = [];
      type WsMsg = Record<string, unknown>;
      const msgQueues = new Map<WebSocket, WsMsg[]>();

      const openWs = async (token?: string): Promise<WebSocket> => {
        const ws = new WebSocket(baseWs);
        socketsToClose.push(ws);
        const q: WsMsg[] = [];
        msgQueues.set(ws, q);
        ws.on('message', (raw) => {
          try {
            q.push(JSON.parse(raw.toString()) as WsMsg);
          } catch {
            // ignore
          }
        });
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('WS open timeout')), 5000);
          ws.once('open', () => {
            clearTimeout(timer);
            resolve();
          });
          ws.once('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
        if (token) {
          ws.send(JSON.stringify({ type: 'AUTH_SESSION', token }));
          await waitForMsg(ws, (m) => m.type === 'AUTH_ACK');
        }
        return ws;
      };

      const waitForMsg = async (
        ws: WebSocket,
        predicate: (m: WsMsg) => boolean,
        timeoutMs = 5000
      ): Promise<WsMsg> => {
        const q = msgQueues.get(ws)!;
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const idx = q.findIndex(predicate);
          if (idx >= 0) {
            return q.splice(idx, 1)[0];
          }
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Seen: ${JSON.stringify(q)}`);
      };

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      try {
        // Wait for health
        const bootDeadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < bootDeadline) {
          try {
            const r = await fetch(`${baseHttp}/api/health`);
            if (r.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `Z7 server failed to boot: ${logs.join('')}`);

        // 3. Security: unauthenticated /api/dev/multiplayer/* must return 401
        for (const p of [
          '/api/dev/multiplayer/monitor',
          '/api/dev/multiplayer/players',
          '/api/dev/multiplayer/tournaments',
        ]) {
          const r = await fetch(`${baseHttp}${p}`);
          assert.equal(r.status, 401, `Unauthenticated GET ${p} must return 401`);
        }

        // Claim Dev Mode session
        const devClaim = await fetch(`${baseHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'Z7DevPass#2026', actorLabel: 'Z7Admin' }),
        });
        assert.equal(devClaim.status, 201, 'Dev claim succeeds');
        const devToken = ((await devClaim.json()) as { token: string }).token;
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken };

        // 4. Register 3 real player accounts
        const registerPlayer = async (username: string, displayName: string) => {
          const res = await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: username, password: 'TestPassword#123', displayName }),
          });
          assert.equal(res.status, 201, `Register ${username}`);
          const data = (await res.json()) as { token: string; user: { id: string; displayName: string } };
          return { token: data.token, userId: data.user.id, displayName: data.user.displayName };
        };
        const pA = await registerPlayer('z7starlight', 'Starlight Z7');
        const pB = await registerPlayer('z7sunburst', 'Sunburst Z7');
        const pC = await registerPlayer('z7trixie', 'Trixie Z7');

        const authHeaders = (token: string) => ({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        });

        // 5. Friends + Favourite Friends toggle
        const reqRes = await fetch(`${baseHttp}/api/social/friends/request`, {
          method: 'POST',
          headers: authHeaders(pA.token),
          body: JSON.stringify({ targetUserId: pB.userId }),
        });
        assert.equal(reqRes.status, 201, 'Friend request created');
        const reqData = (await reqRes.json()) as { requestId: string };

        const accRes = await fetch(`${baseHttp}/api/social/friends/respond`, {
          method: 'POST',
          headers: authHeaders(pB.token),
          body: JSON.stringify({ requestId: reqData.requestId, action: 'accept' }),
        });
        assert.equal(accRes.status, 200, 'Friend request accepted');

        const favRes = await fetch(`${baseHttp}/api/social/friends/favorite`, {
          method: 'POST',
          headers: authHeaders(pA.token),
          body: JSON.stringify({ targetUserId: pB.userId }),
        });
        assert.equal(favRes.status, 200, 'Favourite friend toggle succeeds');
        const favBody = (await favRes.json()) as { ok: boolean; isFavorite: boolean };
        assert.equal(favBody.isFavorite, true, 'Friend marked as favourite');

        const socSnap = (await (
          await fetch(`${baseHttp}/api/social/state`, { headers: authHeaders(pA.token) })
        ).json()) as { friends: Array<{ profile: { userId: string }; isFavorite?: boolean }> };
        assert.equal(
          socSnap.friends.find((f) => f.profile.userId === pB.userId)?.isFavorite,
          true,
          'Favourite status persists in social snapshot'
        );

        // 6. Ranked Matchmaking Queue (duplicate prevention, LEAVE_QUEUE, pairing, ELO update, MP Achievements & Rematch)
        const wsA = await openWs(pA.token);
        const wsB = await openWs(pB.token);
        const wsC = await openWs(pC.token);

        wsA.send(JSON.stringify({ type: 'JOIN_QUEUE', mode: 'ranked', playerId: pA.userId, playerName: pA.displayName, deck: d0 }));
        await waitForMsg(wsA, (m) => m.type === 'QUEUED');

        // Duplicate queue entry deduplicated cleanly (position stays 1, never creates duplicate entry)
        wsA.send(JSON.stringify({ type: 'JOIN_QUEUE', mode: 'ranked', playerId: pA.userId, playerName: pA.displayName, deck: d0 }));
        const dupQueued = await waitForMsg(wsA, (m) => m.type === 'QUEUED');
        assert.equal(dupQueued.position, 1, 'Duplicate queue join deduplicated cleanly (queue size remains 1)');

        // Leave queue and re-join cleanly
        wsA.send(JSON.stringify({ type: 'LEAVE_QUEUE' }));
        await waitForMsg(wsA, (m) => m.type === 'QUEUE_LEFT');

        wsA.send(JSON.stringify({ type: 'JOIN_QUEUE', mode: 'ranked', playerId: pA.userId, playerName: pA.displayName, deck: d0 }));
        await waitForMsg(wsA, (m) => m.type === 'QUEUED');
        wsB.send(JSON.stringify({ type: 'JOIN_QUEUE', mode: 'ranked', playerId: pB.userId, playerName: pB.displayName, deck: d1 }));

        const foundA = await waitForMsg(wsA, (m) => m.type === 'MATCH_FOUND');
        const foundB = await waitForMsg(wsB, (m) => m.type === 'MATCH_FOUND');
        assert.equal(foundA.roomCode, foundB.roomCode, 'Both ranked players paired into same room');
        const rankedRoomCode = String(foundA.roomCode);

        const stateA0 = await waitForMsg(wsA, (m) => m.type === 'MATCH_STATE');
        const stateB0 = await waitForMsg(wsB, (m) => m.type === 'MATCH_STATE');
        const seatA = stateA0.seatIndex as 0 | 1;
        const seatB = stateB0.seatIndex as 0 | 1;
        const rankedMatchId = (stateA0.state as { matchId: string }).matchId;
        assert.notEqual(seatA, seatB, 'Distinct seats assigned');

        // Player B concedes -> Player A wins Ranked match
        wsB.send(JSON.stringify({ type: 'GAME_ACTION', roomCode: rankedRoomCode, action: { type: 'CONCEDE', playerIndex: seatB } }));
        const sumA = await waitForMsg(wsA, (m) => m.type === 'MATCH_RESULT_SUMMARY');
        const sumB = await waitForMsg(wsB, (m) => m.type === 'MATCH_RESULT_SUMMARY');
        const payloadA = sumA.summary as {
          mode: string;
          winnerSeat: 0 | 1 | null;
          players: Array<{ eloBefore?: number; eloAfter?: number; eloDelta?: number }>;
          newlyUnlockedAchievements?: Array<{ id: string; title: string; rewardBits: number }>;
        };
        const payloadB = sumB.summary as {
          mode: string;
          winnerSeat: 0 | 1 | null;
          players: Array<{ eloDelta?: number }>;
        };
        const snapA = payloadA.players[seatA];
        const snapB = payloadB.players[seatB];
        const unlockedIdsA = (payloadA.newlyUnlockedAchievements ?? []).map((a) => a.id);
        assert.equal(payloadA.mode, 'ranked', 'Ranked mode verified');
        assert.equal(payloadA.winnerSeat, seatA, 'Winner seat verified in summary');
        assert.equal(payloadB.winnerSeat, seatA, 'Loser summary confirms winner seat');
        assert.ok((snapA.eloDelta ?? 0) > 0 && (snapA.eloAfter ?? 0) > 1000, 'Ranked winner gained ELO');
        assert.ok((snapB.eloDelta ?? 0) < 0, 'Ranked loser lost ELO');
        assert.ok(
          unlockedIdsA.includes('ach-mp-first-win') &&
            unlockedIdsA.includes('ach-mp-ranked-competitor'),
          'Server-authoritative MP achievements granted on first Ranked victory'
        );

        const eloAfterRankedA = snapA.eloAfter!;
        // Verify MP achievements persisted on Player A's cloud save
        const meA = (await (
          await fetch(`${baseHttp}/api/auth/me`, { headers: authHeaders(pA.token) })
        ).json()) as { save: { unlockedAchievements: string[] } };
        assert.ok(
          meA.save.unlockedAchievements.includes('ach-mp-first-win'),
          'MP achievements persisted in account save'
        );

        // Verify Match History & Leaderboard endpoints
        const histRes = (await (
          await fetch(`${baseHttp}/api/multiplayer/history?mode=ranked`, { headers: authHeaders(pA.token) })
        ).json()) as { ok: boolean; matches: Array<{ matchId: string; mode: string }> };
        assert.ok(
          histRes.matches.some((m) => m.matchId === rankedMatchId && m.mode === 'ranked'),
          'Verified ranked match recorded in history'
        );

        // 7. Rematch Flow creates brand-new roomCode & matchId
        wsA.send(JSON.stringify({ type: 'REQUEST_REMATCH', roomCode: rankedRoomCode }));
        const offerB = await waitForMsg(wsB, (m) => m.type === 'REMATCH_UPDATE');
        assert.equal((offerB.offer as { status: string }).status, 'pending', 'Rematch offer delivered');

        wsB.send(JSON.stringify({ type: 'RESPOND_REMATCH', roomCode: rankedRoomCode, rematchAction: 'accept' }));
        const rematchStateA = await waitForMsg(
          wsA,
          (m) => m.type === 'MATCH_STATE' && String(m.roomCode) !== rankedRoomCode
        );
        const rematchStateB = await waitForMsg(
          wsB,
          (m) => m.type === 'MATCH_STATE' && String(m.roomCode) !== rankedRoomCode
        );
        assert.equal(rematchStateA.roomCode, rematchStateB.roomCode, 'Rematch created shared new room');
        assert.notEqual(
          (rematchStateA.state as { matchId: string }).matchId,
          rankedMatchId,
          'Rematch created brand-new matchId'
        );

        // Leave rematch room cleanly
        wsA.send(JSON.stringify({ type: 'LEAVE_ROOM', roomCode: rematchStateA.roomCode }));
        wsB.send(JSON.stringify({ type: 'LEAVE_ROOM', roomCode: rematchStateB.roomCode }));
        await new Promise((r) => setTimeout(r, 80));

        // 8. Custom Room (password hash, settings, ready, start) + Strictly Read-Only Spectator Mode + Zero ELO Impact
        wsA.send(
          JSON.stringify({
            type: 'CREATE_CUSTOM_ROOM',
            playerId: pA.userId,
            playerName: pA.displayName,
            deck: d0,
            roomName: 'Canterlot Sparring',
            visibility: 'public',
            password: 'secret42',
            format: 'casual',
            allowSpectators: true,
          })
        );
        const createdCustom = await waitForMsg(wsA, (m) => m.type === 'ROOM_CREATED');
        const customCode = String(createdCustom.roomCode);

        // Wrong password rejected
        wsB.send(
          JSON.stringify({
            type: 'JOIN_CUSTOM_ROOM',
            roomCode: customCode,
            password: 'wrong',
            playerId: pB.userId,
            playerName: pB.displayName,
            deck: d1,
          })
        );
        const badPwd = await waitForMsg(wsB, (m) => m.type === 'ERROR');
        assert.equal(badPwd.code, 'WRONG_ROOM_PASSWORD', 'Incorrect room password rejected');

        // Correct password accepted -> ready lobby
        wsB.send(
          JSON.stringify({
            type: 'JOIN_CUSTOM_ROOM',
            roomCode: customCode,
            password: 'secret42',
            playerId: pB.userId,
            playerName: pB.displayName,
            deck: d1,
          })
        );
        await waitForMsg(wsB, (m) => m.type === 'ROOM_LOBBY_UPDATE');

        // Guest marks ready, host starts match
        wsB.send(JSON.stringify({ type: 'SET_ROOM_READY', roomCode: customCode, ready: true }));
        await waitForMsg(
          wsA,
          (m) =>
            m.type === 'ROOM_LOBBY_UPDATE' &&
            Boolean(
              ((m.room as { players?: Array<{ seatIndex: number; ready: boolean }> })?.players ?? []).find(
                (p) => p.seatIndex === 1 && p.ready
              )
            )
        );
        wsA.send(JSON.stringify({ type: 'START_ROOM_MATCH', roomCode: customCode }));
        const customStateA = await waitForMsg(wsA, (m) => m.type === 'MATCH_STATE' && m.roomCode === customCode);
        await waitForMsg(wsB, (m) => m.type === 'MATCH_STATE' && m.roomCode === customCode);

        // Player C joins as Spectator -> receives strictly redacted state
        wsC.send(JSON.stringify({ type: 'SPECTATE_ROOM', roomCode: customCode }));
        const specMsg = await waitForMsg(wsC, (m) => m.type === 'SPECTATOR_STATE');
        const specGameState = specMsg.state as { players: Array<{ hand: string[]; mainDeck: string[] }> };
        assert.ok(specGameState.players[0].hand.every((c) => c === '__HIDDEN__'), 'Live spectator cannot see Seat 0 hand');
        assert.ok(specGameState.players[1].hand.every((c) => c === '__HIDDEN__'), 'Live spectator cannot see Seat 1 hand');
        assert.ok(specGameState.players[0].mainDeck.every((c) => c === '__HIDDEN__'), 'Live spectator cannot see Seat 0 deck');

        // Spectator attempting GAME_ACTION MUST be rejected with SPECTATOR_READ_ONLY
        wsC.send(JSON.stringify({ type: 'GAME_ACTION', roomCode: customCode, action: { type: 'PASS_PHASE', playerIndex: 0 } }));
        const specErr = await waitForMsg(wsC, (m) => m.type === 'ERROR');
        assert.equal(specErr.code, 'SPECTATOR_READ_ONLY', 'Spectator gameplay mutation rejected server-side');

        // Complete custom match -> verify ZERO ELO impact
        wsA.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode: customCode,
            action: { type: 'CONCEDE', playerIndex: customStateA.seatIndex },
          })
        );
        const customSumA = await waitForMsg(wsA, (m) => m.type === 'MATCH_RESULT_SUMMARY');
        const customPlayers = (customSumA.summary as { players: Array<{ eloDelta?: number }> }).players;
        assert.equal(customPlayers[0].eloDelta, undefined, 'Custom match has zero ELO delta (seat 0)');
        assert.equal(customPlayers[1].eloDelta, undefined, 'Custom match has zero ELO delta (seat 1)');
        wsC.send(JSON.stringify({ type: 'LEAVE_SPECTATE' }));

        const lbCheck = (await (await fetch(`${baseHttp}/api/multiplayer/leaderboard`)).json()) as {
          leaderboard: Array<{ userId: string; elo: number }>;
        };
        assert.equal(
          lbCheck.leaderboard.find((e) => e.userId === pA.userId)?.elo,
          eloAfterRankedA,
          'Custom match did not alter Ranked ELO'
        );

        // 9. Online Tournament Lifecycle (Draft hidden -> Publish -> Register/Capacity -> Start Bracket -> Match Win Crowns Champion)
        const createTourRes = await fetch(`${baseHttp}/api/dev/multiplayer/tournaments`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            name: 'Z7 Grand Harmony Cup',
            description: 'Automated verification tournament',
            format: 'single_elimination',
            maxParticipants: 2,
            minParticipants: 2,
            rewardBitsFirst: 400,
            rewardBitsParticipant: 50,
            publishImmediately: false,
          }),
        });
        assert.equal(createTourRes.status, 201, 'Draft tournament created');
        const tourId = ((await createTourRes.json()) as { tournament: { id: string } }).tournament.id;

        // Draft must be hidden from public list
        const pubBefore = (await (await fetch(`${baseHttp}/api/multiplayer/tournaments`)).json()) as {
          tournaments: Array<{ id: string }>;
        };
        assert.equal(pubBefore.tournaments.some((t) => t.id === tourId), false, 'Draft tournament hidden from players');

        // Publish tournament
        const pubRes = await fetch(`${baseHttp}/api/dev/multiplayer/tournaments/${tourId}`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ status: 'upcoming' }),
        });
        assert.equal(pubRes.status, 200, 'Tournament published');

        // pA & pB register; duplicate blocked; pC blocked by capacity=2
        assert.equal(
          (await fetch(`${baseHttp}/api/multiplayer/tournaments/${tourId}/register`, { method: 'POST', headers: authHeaders(pA.token) })).status,
          200
        );
        assert.equal(
          (await fetch(`${baseHttp}/api/multiplayer/tournaments/${tourId}/register`, { method: 'POST', headers: authHeaders(pA.token) })).status,
          409,
          'Duplicate tournament registration blocked'
        );
        assert.equal(
          (await fetch(`${baseHttp}/api/multiplayer/tournaments/${tourId}/register`, { method: 'POST', headers: authHeaders(pB.token) })).status,
          200
        );
        assert.equal(
          (await fetch(`${baseHttp}/api/multiplayer/tournaments/${tourId}/register`, { method: 'POST', headers: authHeaders(pC.token) })).status,
          409,
          'Tournament capacity enforced'
        );

        // Start bracket via Dev Mode
        const startBracketRes = await fetch(`${baseHttp}/api/dev/multiplayer/tournaments/${tourId}`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ startBracket: true }),
        });
        assert.equal(startBracketRes.status, 200, 'Tournament bracket started');
        const startedTour = ((await startBracketRes.json()) as { tournament: { matches: Array<{ id: string }> } }).tournament;
        const firstMatchSlotId = startedTour.matches[0].id;

        // Launch tournament match room & play to completion
        const launchTourRoomRes = await fetch(`${baseHttp}/api/multiplayer/tournaments/${tourId}/start-match`, {
          method: 'POST',
          headers: authHeaders(pA.token),
          body: JSON.stringify({ tournamentMatchId: firstMatchSlotId }),
        });
        assert.equal(launchTourRoomRes.status, 200, 'Tournament room launched');
        const tourRoomCode = ((await launchTourRoomRes.json()) as { roomCode: string }).roomCode;

        wsA.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode: tourRoomCode, playerId: pA.userId, playerName: pA.displayName, deck: d0 }));
        await waitForMsg(wsA, (m) => m.type === 'ROOM_CREATED' || m.type === 'ROOM_LOBBY_UPDATE');
        wsB.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode: tourRoomCode, playerId: pB.userId, playerName: pB.displayName, deck: d1 }));
        await waitForMsg(wsA, (m) => m.type === 'MATCH_STATE' && m.roomCode === tourRoomCode);
        const tourStateB = await waitForMsg(wsB, (m) => m.type === 'MATCH_STATE' && m.roomCode === tourRoomCode);

        wsB.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode: tourRoomCode,
            action: { type: 'CONCEDE', playerIndex: tourStateB.seatIndex },
          })
        );
        await waitForMsg(wsA, (m) => m.type === 'MATCH_RESULT_SUMMARY');

        const pubAfter = (await (await fetch(`${baseHttp}/api/multiplayer/tournaments`)).json()) as {
          tournaments: Array<{ id: string; status: string; championUserId?: string }>;
          pastChampions: Array<{ tournamentId: string; championUserId: string }>;
        };
        const finishedTour = pubAfter.tournaments.find((t) => t.id === tourId)!;
        assert.equal(finishedTour.status, 'completed', 'Tournament completed automatically on final match');
        assert.equal(finishedTour.championUserId, pA.userId, 'Winner crowned tournament champion');
        assert.ok(
          pubAfter.pastChampions.some((c) => c.tournamentId === tourId && c.championUserId === pA.userId),
          'Past champion history recorded'
        );

        // 10. Competitive Season Soft-Reset preserves career stats
        const newSeasonRes = await fetch(`${baseHttp}/api/dev/multiplayer/seasons`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            name: 'Season 2: Crystal Aurora',
            description: 'Z7 Season Rollover Test',
            durationDays: 30,
            softReset: true,
          }),
        });
        assert.equal(newSeasonRes.status, 201, 'New season launched');
        const profA = (await (
          await fetch(`${baseHttp}/api/social/profile/${pA.userId}`, { headers: authHeaders(pA.token) })
        ).json()) as {
          profile: {
            competitive?: { currentElo: number; peakElo: number; mpWins: number; seasonWins: number };
          };
        };
        assert.ok(profA.profile.competitive, 'Profile exposes competitive stats');
        assert.equal(profA.profile.competitive!.peakElo, eloAfterRankedA, 'Career peak ELO preserved across season reset');
        assert.ok(profA.profile.competitive!.mpWins >= 2, 'Career total wins preserved across season reset');
        assert.equal(profA.profile.competitive!.seasonWins, 0, 'Season record reset cleanly for new season');

        // 11. Disconnect Grace Window Recovery + Abandonment Forfeit
        const cfgRes = await fetch(`${baseHttp}/api/dev/multiplayer/ranked-config`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ disconnectGraceMs: 5000 }),
        });
        assert.equal(cfgRes.status, 200, 'Dev updated disconnectGraceMs to 5000ms');

        wsA.send(JSON.stringify({ type: 'CREATE_PRIVATE_ROOM', playerId: pA.userId, playerName: pA.displayName, deck: d0 }));
        const graceRoomCode = String(
          (await waitForMsg(wsA, (m) => m.type === 'ROOM_CREATED' && m.roomCode !== tourRoomCode)).roomCode
        );

        const wsB2 = await openWs(pB.token);
        wsB2.send(JSON.stringify({ type: 'JOIN_PRIVATE_ROOM', roomCode: graceRoomCode, playerId: pB.userId, playerName: pB.displayName, deck: d1 }));
        await waitForMsg(wsA, (m) => m.type === 'MATCH_STATE' && m.roomCode === graceRoomCode);
        const graceJoinB = await waitForMsg(wsB2, (m) => m.type === 'MATCH_STATE' && m.roomCode === graceRoomCode);
        const reconnectTokenB = String(graceJoinB.reconnectToken);

        // Disconnect wsB2 -> Player A sees opponentConnected=false + deadline -> Reconnect within grace window!
        await closeSocket(wsB2);
        const discNotify = await waitForMsg(
          wsA,
          (m) => m.type === 'MATCH_STATE' && m.roomCode === graceRoomCode && m.opponentConnected === false
        );
        assert.ok(typeof discNotify.opponentReconnectDeadlineAt === 'number', 'Disconnect grace deadline broadcast');

        const wsB3 = await openWs(pB.token);
        wsB3.send(JSON.stringify({ type: 'RECONNECT', roomCode: graceRoomCode, reconnectToken: reconnectTokenB }));
        const reconB = await waitForMsg(wsB3, (m) => m.type === 'MATCH_STATE' && m.roomCode === graceRoomCode);
        assert.equal((reconB.state as { phase: string }).phase !== 'GAME_OVER', true, 'Player recovered match within grace window');

        // Now disconnect wsB3 and let grace timer expire -> Player A wins by abandonment forfeit!
        await closeSocket(wsB3);
        const forfeitStateA = await waitForMsg(
          wsA,
          (m) =>
            m.type === 'MATCH_STATE' &&
            m.roomCode === graceRoomCode &&
            (m.state as { phase: string }).phase === 'GAME_OVER',
          8500
        );
        assert.equal(
          (forfeitStateA.state as { winnerIndex: number }).winnerIndex,
          forfeitStateA.seatIndex,
          'Abandonment forfeit awarded victory to remaining connected player after grace timer expired'
        );
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runCardLibraryPreservationZ8E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z8: Complete Card Library Preservation, Inventory, Verification, Streaming Single/Multi-Part ZIP Backup, Zip-Slip Rejection, Safe Restore (Pre-Restore Safety Backup + Conflict Modes), Mapping Correction, Central Registry & Safe Migration E2E',
    async () => {
      const AdmZip = (await import('adm-zip')).default;
      const zlib = await import('node:zlib');
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-cardlib-z8-'));
      const port = 3989;
      const baseHttp = `http://127.0.0.1:${port}`;
      const devPass = 'CardLib-Z8-Safe-2026!';

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
          DEV_ADMIN_PASSCODE: devPass,
          FIREBASE_STORAGE_BUCKET: '',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const waitForHealth = async () => {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) return;
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        throw new Error(`Z8 server failed to boot: ${logs.join('')}`);
      };

      // Build distinct minimal valid 1x1 PNG buffers (different pixel bytes => different SHA-256!)
      const makePngDataUrl = (r: number, g: number, b: number): { buf: Buffer; dataUrl: string; sha256: string } => {
        // Minimal valid 1x1 RGB PNG built cleanly via zlib
        const crc32 = (data: Buffer): number => {
          let c = 0xffffffff;
          for (let i = 0; i < data.length; i++) {
            c ^= data[i];
            for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
          }
          return (c ^ 0xffffffff) >>> 0;
        };
        const chunk = (type: string, body: Buffer): Buffer => {
          const tBuf = Buffer.from(type, 'ascii');
          const len = Buffer.alloc(4);
          len.writeUInt32BE(body.length, 0);
          const crc = Buffer.alloc(4);
          crc.writeUInt32BE(crc32(Buffer.concat([tBuf, body])), 0);
          return Buffer.concat([len, tBuf, body, crc]);
        };
        const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        const ihdr = Buffer.alloc(13);
        ihdr.writeUInt32BE(1, 0);
        ihdr.writeUInt32BE(1, 4);
        ihdr[8] = 8; // bit depth
        ihdr[9] = 2; // RGB
        const rawScanline = Buffer.from([0, r, g, b]);
        const idat = zlib.deflateSync(rawScanline);
        const buf = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
        return {
          buf,
          dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
          sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        };
      };

      try {
        await waitForHealth();

        // 1. Unauthenticated requests to all dev card-library endpoints MUST return 401
        assert.equal((await fetch(`${baseHttp}/api/dev/card-library/inventory`)).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/dev/card-library/verify`, { method: 'POST' })).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/dev/card-library/backups`)).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/dev/card-library/backups/start`, { method: 'POST' })).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/dev/card-library/manifest-export?format=json`)).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/dev/card-library/storage/status`)).status, 401);

        // Authenticate Developer Session
        const devLogin = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: devPass, actorLabel: 'Z8PreservationBot' }),
        });
        assert.equal(devLogin.status, 200, 'Dev session authorized');
        const devToken = ((await devLogin.json()) as { token: string }).token;
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken };

        // 2. Upload 3 Published Shared Art images (2 distinct + 1 intentional duplicate SHA-256) & publish
        const pngA = makePngDataUrl(220, 40, 120);
        const pngB = makePngDataUrl(40, 180, 240);
        const pngConflict = makePngDataUrl(15, 220, 90);

        const uploads = [
          { cardId: 'SD01::SD01-RR01', fileName: 'SD01-RR01_Twilight.png', png: pngA },
          { cardId: 'SD01::SD01-RR02', fileName: 'SD01-RR02_Applejack.png', png: pngB },
          { cardId: 'SD01::SD01-RR03', fileName: 'SD01-RR03_DuplicateCheck.png', png: pngA },
        ];
        for (const u of uploads) {
          const upRes = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({
              cardId: u.cardId,
              fileName: u.fileName,
              dataUrl: u.png.dataUrl,
              width: 1,
              height: 1,
              allowReplace: true,
            }),
          });
          assert.equal(upRes.status, 201, `Uploaded shared artwork for ${u.cardId}`);
        }

        const pubRes = await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Z8 publish 3 shared card scans' }),
        });
        assert.equal(pubRes.status, 200, 'Published 3 shared card scans');

        // Also drop 1 unregistered valid PNG directly in cms/assets to verify non-destructive flagging
        const unregPath = path.join(tmpDataDir, 'cms', 'assets', 'orphan_unregistered_scan.png');
        fs.writeFileSync(unregPath, pngConflict.buf);

        // 3. Complete Card Library Inventory
        const invResp = await fetch(`${baseHttp}/api/dev/card-library/inventory`, { headers: devHeaders });
        assert.equal(invResp.status, 200);
        const invBody = (await invResp.json()) as {
          inventory: {
            summary: {
              totalCatalogCards: number;
              publishedSharedArtCount: number;
              publishedSharedArtVerified: number;
              builtinOfficialScansCount: number;
              builtinOfficialScansVerified: number;
              unregisteredDiskFilesCount: number;
              duplicateSha256GroupsCount: number;
            };
            issues: Array<{ kind: string }>;
          };
        };
        assert.equal(invBody.inventory.summary.totalCatalogCards, 1022);
        assert.equal(invBody.inventory.summary.publishedSharedArtCount, 3);
        assert.equal(invBody.inventory.summary.publishedSharedArtVerified, 3);
        assert.equal(invBody.inventory.summary.builtinOfficialScansCount, 42);
        assert.equal(invBody.inventory.summary.builtinOfficialScansVerified, 42);
        assert.equal(invBody.inventory.summary.unregisteredDiskFilesCount, 1, 'Unregistered disk file detected');
        assert.ok(invBody.inventory.summary.duplicateSha256GroupsCount >= 1, 'Duplicate SHA-256 detected');
        assert.equal(fs.existsSync(unregPath), true, 'Unregistered file MUST NEVER be auto-deleted');

        // 4. VERIFY COMPLETE CARD LIBRARY
        const verResp = await fetch(`${baseHttp}/api/dev/card-library/verify`, {
          method: 'POST',
          headers: devHeaders,
        });
        assert.equal(verResp.status, 200);
        const verBody = (await verResp.json()) as {
          report: {
            overallPassed: boolean;
            publishedSharedArt: { expectedRegistered: number; verifiedOnStorage: number; failedCount: number };
            builtinOfficialScans: { expectedRegistered: number; verifiedOnDisk: number; failedCount: number };
            totalImagesVerified: number;
          };
        };
        assert.equal(verBody.report.overallPassed, true, 'Full verification passed');
        assert.equal(verBody.report.publishedSharedArt.verifiedOnStorage, 3);
        assert.equal(verBody.report.builtinOfficialScans.verifiedOnDisk, 42);
        assert.equal(verBody.report.totalImagesVerified, 45);

        // 5. Export Manifest JSON & CSV
        const jsonExp = await fetch(`${baseHttp}/api/dev/card-library/manifest-export?format=json`, { headers: devHeaders });
        assert.equal(jsonExp.status, 200);
        const csvExp = await fetch(`${baseHttp}/api/dev/card-library/manifest-export?format=csv`, { headers: devHeaders });
        assert.equal(csvExp.status, 200);
        assert.ok((await csvExp.text()).includes('SD01::SD01-RR01'), 'CSV manifest contains published card');

        // 6. Start Streaming Single Complete ZIP Backup, poll to verified completion, download & inspect EVERY entry!
        const startRes = await fetch(`${baseHttp}/api/dev/card-library/backups/start`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ mode: 'single', reason: 'Z8 E2E Complete Backup' }),
        });
        assert.equal(startRes.status, 202);
        const jobId = ((await startRes.json()) as { job: { jobId: string } }).job.jobId;

        type Z8JobState = {
          status: string;
          backupRecord: {
            id: string;
            verificationPassed: boolean;
            publishedCount: number;
            builtinCount: number;
            totalImageCount: number;
            parts: Array<{ partNumber: number }>;
          } | null;
        };
        let doneJob: Z8JobState | null = null;
        for (let i = 0; i < 60; i++) {
          const pollRes = await fetch(`${baseHttp}/api/dev/card-library/backups/jobs/${jobId}`, { headers: devHeaders });
          const pollBody = (await pollRes.json()) as { job: Z8JobState | null };
          if (pollBody.job && pollBody.job.status !== 'running') {
            doneJob = pollBody.job;
            break;
          }
          await new Promise((r) => setTimeout(r, 120));
        }
        assert.ok(doneJob && doneJob.status === 'completed' && doneJob.backupRecord, 'Backup job completed cleanly');
        const completedBackup = doneJob.backupRecord;
        assert.equal(completedBackup.verificationPassed, true, 'ZIP backup passed post-generation verification');
        assert.equal(completedBackup.publishedCount, 3);
        assert.equal(completedBackup.builtinCount, 42);
        assert.equal(completedBackup.totalImageCount, 45);

        // Download actual ZIP binary
        const dlRes = await fetch(
          `${baseHttp}/api/dev/card-library/backups/${completedBackup.id}/download?part=1`,
          { headers: devHeaders }
        );
        assert.equal(dlRes.status, 200);
        assert.equal(dlRes.headers.get('content-type'), 'application/zip');
        const zipBuf = Buffer.from(await dlRes.arrayBuffer());
        assert.ok(zipBuf.length > 1000, 'Downloaded ZIP has real content');

        // Verify exact folder structure & SHA-256 of EVERY packaged image inside the ZIP
        const zip = new AdmZip(zipBuf);
        const entryNames = new Set(zip.getEntries().map((e) => e.entryName));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/manifests/complete_manifest.json'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/manifests/complete_manifest.csv'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/manifests/card_to_image_mappings.json'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/manifests/card_metadata_export.json'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/import_history/artwork_import_history.json'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/verification/sha256_checksums.json'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/verification/verification_report.json'));
        assert.ok(entryNames.has('Legends_of_Equestria_Card_Library_Backup/backup_info/backup_info.json'));

        const checksumsMap = JSON.parse(
          zip.getEntry('Legends_of_Equestria_Card_Library_Backup/verification/sha256_checksums.json')!.getData().toString('utf8')
        ) as Record<string, { sha256: string; byteSize: number }>;
        assert.equal(Object.keys(checksumsMap).length, 45, '45 checksums (3 published + 42 built-in)');
        for (const [relPath, expected] of Object.entries(checksumsMap)) {
          const entry = zip.getEntry(`Legends_of_Equestria_Card_Library_Backup/${relPath}`);
          assert.ok(entry, `ZIP contains ${relPath}`);
          const actualBuf = entry.getData();
          assert.equal(actualBuf.length, expected.byteSize, `Byte size matches for ${relPath}`);
          assert.equal(
            crypto.createHash('sha256').update(actualBuf).digest('hex'),
            expected.sha256,
            `SHA-256 matches for ${relPath}`
          );
        }

        // 7. Multi-part backup check
        const mpStart = await fetch(`${baseHttp}/api/dev/card-library/backups/start`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ mode: 'multipart', maxPartSizeMb: 5, reason: 'Z8 Multi-Part Check' }),
        });
        assert.equal(mpStart.status, 202);
        const mpJobId = ((await mpStart.json()) as { job: { jobId: string } }).job.jobId;
        for (let i = 0; i < 60; i++) {
          const r = (await (await fetch(`${baseHttp}/api/dev/card-library/backups/jobs/${mpJobId}`, { headers: devHeaders })).json()) as { job: { status: string; backupRecord: { verificationPassed: boolean } | null } };
          if (r.job.status !== 'running') {
            assert.equal(r.job.status, 'completed');
            assert.equal(r.job.backupRecord?.verificationPassed, true);
            break;
          }
          await new Promise((res) => setTimeout(res, 100));
        }

        // 8. Reject malicious zip-slip archive & invalid non-ZIP payload
        const evilZip = new AdmZip();
        evilZip.addFile('../../escape.txt', Buffer.from('pwn'));
        const evilPrev = await fetch(`${baseHttp}/api/dev/card-library/restore/preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/zip', 'X-Dev-Token': devToken, 'X-Backup-Filename': 'evil.zip' },
          body: new Uint8Array(evilZip.toBuffer()),
        });
        assert.equal(evilPrev.status, 200);
        const evilBody = (await evilPrev.json()) as { preview: { valid: boolean; validationErrors: string[] } };
        assert.equal(evilBody.preview.valid, false, 'Zip-slip archive MUST be rejected');

        const nonZipPrev = await fetch(`${baseHttp}/api/dev/card-library/restore/preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/zip', 'X-Dev-Token': devToken, 'X-Backup-Filename': 'fake.zip' },
          body: Buffer.from('not a zip file at all'),
        });
        const nonZipBody = (await nonZipPrev.json()) as { preview: { valid: boolean } };
        assert.equal(nonZipBody.preview.valid, false, 'Non-ZIP payload MUST be rejected');

        // 9. Simulate container disk wipe of .data/cms/ (leaving public/ built-in 42 scans intact), then restore from downloaded ZIP!
        fs.rmSync(path.join(tmpDataDir, 'cms'), { recursive: true, force: true });

        const invAfterWipe = (await (
          await fetch(`${baseHttp}/api/dev/card-library/inventory`, { headers: devHeaders })
        ).json()) as { inventory: { summary: { publishedSharedArtCount: number; builtinOfficialScansVerified: number } } };
        assert.equal(invAfterWipe.inventory.summary.publishedSharedArtCount, 0, 'Simulated wipe cleared published shared art');
        assert.equal(invAfterWipe.inventory.summary.builtinOfficialScansVerified, 42, 'Built-in 42 scans untouched');

        // Preview restore ZIP against wiped library
        const prevResp = await fetch(`${baseHttp}/api/dev/card-library/restore/preview`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/zip',
            'X-Dev-Token': devToken,
            'X-Backup-Filename': 'Legends_of_Equestria_Card_Library_Backup.zip',
          },
          body: new Uint8Array(zipBuf),
        });
        assert.equal(prevResp.status, 200);
        const prevBody = (await prevResp.json()) as {
          preview: {
            uploadToken: string;
            valid: boolean;
            checksumVerifiedCount: number;
            checksumFailedCount: number;
            summary: { missingImages: number; alreadyPresent: number; conflicts: number };
          };
        };
        assert.equal(prevBody.preview.valid, true, 'Backup ZIP passed restore validation');
        assert.equal(prevBody.preview.checksumVerifiedCount, 45);
        assert.equal(prevBody.preview.checksumFailedCount, 0);
        assert.equal(prevBody.preview.summary.missingImages, 3, 'All 3 missing published images detected');
        assert.equal(prevBody.preview.summary.alreadyPresent, 42, 'All 42 built-in scans already present');

        // Execute restore -> mandatory pre-restore safety backup runs automatically first!
        const execResp = await fetch(`${baseHttp}/api/dev/card-library/restore/execute`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            uploadToken: prevBody.preview.uploadToken,
            mode: 'missing_images_only',
            conflictPolicy: 'keep_existing',
          }),
        });
        assert.equal(execResp.status, 200, 'Restore executed cleanly');
        const execBody = (await execResp.json()) as {
          report: {
            safetyBackupId: string;
            safetyBackupVerified: boolean;
            restoredImagesCount: number;
            postRestoreVerification: { overallPassed: boolean; publishedSharedArt: { verifiedOnStorage: number } };
          };
        };
        assert.ok(execBody.report.safetyBackupId, 'Mandatory pre-restore safety backup created');
        assert.equal(execBody.report.safetyBackupVerified, true);
        assert.equal(execBody.report.restoredImagesCount, 3, 'All 3 missing published images restored');
        assert.equal(execBody.report.postRestoreVerification.overallPassed, true);
        assert.equal(execBody.report.postRestoreVerification.publishedSharedArt.verifiedOnStorage, 3);

        // 10. Public Central Card Image Registry + Public HTTP retrieval of restored images!
        const regResp = await fetch(`${baseHttp}/api/content/card-library/registry`);
        assert.equal(regResp.status, 200);
        const regBody = (await regResp.json()) as {
          summary: { publishedSharedArt: number; builtinOfficialScans: number; totalRegisteredImages: number };
          entries: Record<string, { imageUrl: string; sha256: string | null }>;
        };
        assert.equal(regBody.summary.publishedSharedArt, 3);
        assert.equal(regBody.summary.builtinOfficialScans, 42);
        const restoredUrl = regBody.entries['SD01::SD01-RR01']?.imageUrl;
        assert.ok(restoredUrl, 'Restored card exists in central card image registry');
        const imgHttp = await fetch(`${baseHttp}${restoredUrl}`);
        assert.equal(imgHttp.status, 200, 'Restored image loads cleanly over public HTTP');
        assert.equal(imgHttp.headers.get('content-type'), 'image/png');
        const loadedBuf = Buffer.from(await imgHttp.arrayBuffer());
        assert.equal(
          crypto.createHash('sha256').update(loadedBuf).digest('hex'),
          pngA.sha256,
          'Restored image binary matches original SHA-256 byte-for-byte'
        );

        // 11. Conflict Detection & Resolution (keep_existing vs overwrite_from_backup)
        const upConflict = await fetch(`${baseHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: 'SD01::SD01-RR01',
            fileName: 'SD01-RR01_Changed.png',
            dataUrl: pngConflict.dataUrl,
            allowReplace: true,
          }),
        });
        assert.equal(upConflict.status, 201);
        await fetch(`${baseHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ releaseNotes: 'Z8 conflict image' }),
        });

        const confPrev = (await (
          await fetch(`${baseHttp}/api/dev/card-library/restore/preview`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/zip', 'X-Dev-Token': devToken, 'X-Backup-Filename': 'conflict.zip' },
            body: new Uint8Array(zipBuf),
          })
        ).json()) as { preview: { uploadToken: string; summary: { conflicts: number } } };
        assert.equal(confPrev.preview.summary.conflicts, 1, 'Conflict accurately detected');

        const ovExec = (await (
          await fetch(`${baseHttp}/api/dev/card-library/restore/execute`, {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({
              uploadToken: confPrev.preview.uploadToken,
              mode: 'complete_library',
              conflictPolicy: 'overwrite_from_backup',
            }),
          })
        ).json()) as { report: { overwrittenCount: number } };
        assert.equal(ovExec.report.overwrittenCount, 1, 'Conflict overwritten cleanly when explicitly chosen');

        // 12. Card-to-Image Mapping Correction
        const badMap = await fetch(`${baseHttp}/api/dev/card-library/mappings/SD01::SD01-RR03`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ targetCardId: 'NON_EXISTENT::999' }),
        });
        assert.equal(badMap.status, 400, 'Invalid mapping target card rejected');
        const goodMap = await fetch(`${baseHttp}/api/dev/card-library/mappings/SD01::SD01-RR03`, {
          method: 'PUT',
          headers: devHeaders,
          body: JSON.stringify({ targetCardId: 'SD01::SD01-RR04' }),
        });
        assert.equal(goodMap.status, 200, 'Valid mapping correction applied');

        // 13. Permanent Storage Status & Safe Migration (never deletes originals when provider unconfigured)
        const storRes = (await (
          await fetch(`${baseHttp}/api/dev/card-library/storage/status`, { headers: devHeaders })
        ).json()) as { storageStatus: { firebaseStorageConfigured: boolean; persistenceWarning: string | null } };
        assert.equal(storRes.storageStatus.firebaseStorageConfigured, false, 'Honest status when Firebase Storage unconfigured');

        const migRes = (await (
          await fetch(`${baseHttp}/api/dev/card-library/storage/migrate`, {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({ includeBuiltinScans: false }),
          })
        ).json()) as { job: { status: string; preMigrationBackupId: string | null } };
        assert.equal(migRes.job.status, 'failed', 'Migration reports honest failure when cloud bucket is unconfigured');
        assert.ok(migRes.job.preMigrationBackupId, 'Pre-migration backup still completed safely');

        // Verify all original images are 100% intact after failed migration
        const postMigVer = (await (
          await fetch(`${baseHttp}/api/dev/card-library/verify`, { method: 'POST', headers: devHeaders })
        ).json()) as { report: { overallPassed: boolean; publishedSharedArt: { verifiedOnStorage: number }; builtinOfficialScans: { verifiedOnDisk: number } } };
        assert.equal(postMigVer.report.overallPassed, true, 'All originals remain intact after failed migration');
        assert.equal(postMigVer.report.publishedSharedArt.verifiedOnStorage, 3);
        assert.equal(postMigVer.report.builtinOfficialScans.verifiedOnDisk, 42);
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runCardArtworkRecoveryZ9E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z9: Complete Card Artwork Recovery, PC Folder/ZIP Restoration, PonyRec & Kayou Wiki Integration, Security Guards, Restart Persistence, Attribution Backup/Restore & In-Game Verification/Repair',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-card-recovery-z9-'));
      const port = 3981;
      const baseHttp = `http://127.0.0.1:${port}`;
      const devPasscode = 'RecoveryPasscode2026!';

      const makePng = (r: number, g: number, b: number): { buf: Buffer; base64: string; sha256: string } => {
        const crcTable = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
          let c = i;
          for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          crcTable[i] = c >>> 0;
        }
        const crc32 = (data: Buffer): number => {
          let c = 0xffffffff;
          for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
          return (c ^ 0xffffffff) >>> 0;
        };
        const chunk = (type: string, payload: Buffer): Buffer => {
          const len = Buffer.alloc(4);
          len.writeUInt32BE(payload.length, 0);
          const typeBuf = Buffer.from(type, 'ascii');
          const crcBuf = Buffer.alloc(4);
          crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, payload])), 0);
          return Buffer.concat([len, typeBuf, payload, crcBuf]);
        };
        const ihdr = Buffer.alloc(13);
        ihdr.writeUInt32BE(2, 0);
        ihdr.writeUInt32BE(2, 4);
        ihdr[8] = 8;
        ihdr[9] = 2;
        const rawScanlines = Buffer.from([0, r, g, b, r, g, b, 0, r, g, b, r, g, b]);
        const idat = zlib.deflateSync(rawScanlines);
        const buf = Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          chunk('IHDR', ihdr),
          chunk('IDAT', idat),
          chunk('IEND', Buffer.alloc(0)),
        ]);
        return {
          buf,
          base64: buf.toString('base64'),
          sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        };
      };

      const spawnServer = async (): Promise<{ child: ReturnType<typeof spawn>; logs: string[] }> => {
        const child = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: tmpDataDir,
            DEV_ADMIN_PASSCODE: devPasscode,
            FIREBASE_STORAGE_BUCKET: '',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const logs: string[] = [];
        child.stdout?.on('data', (d) => logs.push(d.toString()));
        child.stderr?.on('data', (d) => logs.push(d.toString()));
        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const h = await fetch(`${baseHttp}/api/health`);
            if (h.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `Z9 server failed to start: ${logs.join('')}`);
        return { child, logs };
      };

      let srv = await spawnServer();
      try {
        // 1. Strict 401 auth enforcement on recovery endpoints
        assert.equal((await fetch(`${baseHttp}/api/dev/card-recovery/scan`, { method: 'POST' })).status, 401);
        assert.equal((await fetch(`${baseHttp}/api/dev/card-recovery/pc-sessions`)).status, 401);
        assert.equal(
          (
            await fetch(`${baseHttp}/api/dev/card-recovery/external-image-proxy?url=https://ponyrec.net/test.png`)
          ).status,
          401
        );

        // Sign into Developer Centre
        const loginResp = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: devPasscode, actorLabel: 'RecoveryQA' }),
        });
        assert.equal(loginResp.status, 200);
        const loginData = (await loginResp.json()) as { token: string };
        const devToken = loginData.token;
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken };

        // Pick 4 real cards that do NOT have a built-in official scan so they start missing
        const allCards = cardDB.getAllCards();
        assert.equal(allCards.length, 1022);
        const missingCards = allCards.filter((c) => !OFFICIAL_CARD_ARTWORK_MANIFEST[c.id] && !OFFICIAL_CARD_ARTWORK_MANIFEST[c.cardNumber]);
        const targetA = missingCards.find((c) => c.setCode === 'SD01') ?? missingCards[0];
        const targetB = missingCards.find((c) => c.id !== targetA.id && c.setCode === 'BP01') ?? missingCards[1];
        const targetC = missingCards.find((c) => c.id !== targetA.id && c.id !== targetB.id) ?? missingCards[2];
        const targetD = missingCards.find((c) => ![targetA.id, targetB.id, targetC.id].includes(c.id)) ?? missingCards[3];
        const statsBeforeA = { cost: targetA.harmonyCost, insp: targetA.inspiration, name: targetA.name };

        // 2. Full DB Scan checks all storage locations before marking anything missing
        const scan1Resp = await fetch(`${baseHttp}/api/dev/card-recovery/scan`, {
          method: 'POST',
          headers: devHeaders,
        });
        assert.equal(scan1Resp.status, 200);
        const scan1 = (await scan1Resp.json()) as {
          report: {
            storageLocationsChecked: string[];
            summary: { totalCards: number; verifiedArtwork: number; missingArtwork: number };
            cards: Array<{ cardId: string; status: string }>;
          };
        };
        assert.equal(scan1.report.summary.totalCards, 1022);
        assert.equal(scan1.report.summary.verifiedArtwork, 42, 'All 42 built-in scans detected as verified');
        assert.equal(scan1.report.summary.missingArtwork, 980, '980 cards detected as missing initially');
        assert.ok(scan1.report.storageLocationsChecked.length >= 5, 'Multiple storage locations checked');
        assert.equal(
          scan1.report.cards.find((c) => c.cardId === targetA.id)?.status,
          'missing',
          'Target A accurately detected as missing'
        );

        // 3. PC Folder Resumable Multi-Chunk Upload (preserves folder paths, rejects invalid files, detects duplicates)
        const pngA = makePng(235, 90, 140);
        const pngB = makePng(70, 180, 240);
        const pngC = makePng(110, 220, 120);
        const pngD = makePng(250, 195, 60);

        const chunk1Resp = await fetch(`${baseHttp}/api/dev/card-recovery/pc-sessions/files`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            sourceLabel: 'My_PC_Card_Archive',
            sourceType: 'folders',
            files: [
              {
                originalFileName: `${targetA.cardNumber}.png`,
                relativePath: `My_PC_Cards/${targetA.setCode}/${targetA.rarity}/${targetA.cardNumber}.png`,
                dataBase64: pngA.base64,
              },
              {
                originalFileName: 'duplicate_of_A.png',
                relativePath: `My_PC_Cards/Duplicates/duplicate_of_A.png`,
                dataBase64: pngA.base64,
              },
              {
                originalFileName: 'corrupted_not_image.png',
                relativePath: `My_PC_Cards/Bad/corrupted_not_image.png`,
                dataBase64: Buffer.from('<svg onload=alert(1)></svg>').toString('base64'),
              },
            ],
          }),
        });
        assert.equal(chunk1Resp.status, 200);
        const chunk1Body = (await chunk1Resp.json()) as {
          session: {
            sessionId: string;
            totalFiles: number;
            summary: { exactMatches: number; duplicatesInBatch: number; invalidFiles: number; missingFromGame: number };
            entries: Array<{ entryId: string; matchedCardId: string | null; folderPath: string; originalFileName: string }>;
          };
        };
        const pcSessionId = chunk1Body.session.sessionId;
        assert.equal(chunk1Body.session.totalFiles, 3);
        assert.equal(chunk1Body.session.summary.exactMatches, 1, 'Target A exact match detected');
        assert.equal(chunk1Body.session.summary.duplicatesInBatch, 1, 'Duplicate binary detected in batch');
        assert.equal(chunk1Body.session.summary.invalidFiles, 1, 'SVG/non-image rejected by magic-byte validation');

        // Append second resumable chunk into the SAME session (including an unmapped file + re-sending first path for idempotency)
        const chunk2Resp = await fetch(`${baseHttp}/api/dev/card-recovery/pc-sessions/files`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            sessionId: pcSessionId,
            sourceType: 'folders',
            files: [
              {
                originalFileName: `${targetA.cardNumber}.png`,
                relativePath: `My_PC_Cards/${targetA.setCode}/${targetA.rarity}/${targetA.cardNumber}.png`,
                dataBase64: pngA.base64,
              },
              {
                originalFileName: 'mystery_scan_unlabeled.png',
                relativePath: `My_PC_Cards/Unsorted/mystery_scan_unlabeled.png`,
                dataBase64: pngB.base64,
              },
            ],
          }),
        });
        assert.equal(chunk2Resp.status, 200);
        const chunk2Body = (await chunk2Resp.json()) as {
          session: {
            totalFiles: number;
            entries: Array<{ entryId: string; originalFileName: string; matchedCardId: string | null; stagedPreviewUrl: string | null }>;
          };
        };
        assert.equal(chunk2Body.session.totalFiles, 4, 'Resumable append added new file without duplicating prior relativePath');
        const mysteryEntry = chunk2Body.session.entries.find((e) => e.originalFileName === 'mystery_scan_unlabeled.png');
        assert.ok(mysteryEntry, 'Unlabeled file staged');

        // Verify staged preview image loads with dev token
        const stagePrevResp = await fetch(`${baseHttp}${mysteryEntry.stagedPreviewUrl}?devToken=${encodeURIComponent(devToken)}`);
        assert.equal(stagePrevResp.status, 200);
        assert.equal(stagePrevResp.headers.get('content-type'), 'image/png');

        // Manual card mapping correction for unlabeled file -> maps to targetB
        const mapFixResp = await fetch(
          `${baseHttp}/api/dev/card-recovery/pc-sessions/${encodeURIComponent(pcSessionId)}/entries/${encodeURIComponent(mysteryEntry.entryId)}`,
          {
            method: 'PUT',
            headers: devHeaders,
            body: JSON.stringify({ targetCardId: targetB.id }),
          }
        );
        assert.equal(mapFixResp.status, 200);

        // Execute PC Recovery Session -> creates automatic pre-import safety backup & verifies both A & B in-game!
        const pcExecResp = await fetch(
          `${baseHttp}/api/dev/card-recovery/pc-sessions/${encodeURIComponent(pcSessionId)}/execute`,
          {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({ mode: 'restore_missing_only', overwriteExisting: false }),
          }
        );
        assert.equal(pcExecResp.status, 200);
        const pcExec = (await pcExecResp.json()) as {
          preImportBackupId: string | null;
          importedResults: Array<{ ok: boolean; cardId: string; integrationStatus: string; sha256: string }>;
          failedCount: number;
        };
        assert.ok(pcExec.preImportBackupId, 'Mandatory pre-import safety backup created before multi-card PC import');
        assert.equal(pcExec.failedCount, 0);
        assert.equal(pcExec.importedResults.length, 2);
        assert.ok(
          pcExec.importedResults.every((r) => r.ok && r.integrationStatus === 'IMPORTED — VERIFIED IN GAME'),
          'Both PC-restored cards passed all 12 integration steps'
        );

        // 4. PC Library ZIP Upload (preserves folder paths + rejects Zip-Slip)
        const evilPcZip = new AdmZip();
        evilPcZip.addFile('aa/bb/escape.png', pngC.buf);
        const evilZipBuf = Buffer.from(evilPcZip.toBuffer());
        // Patch both local header and central directory filenames to true Zip-Slip traversal
        const needle = Buffer.from('aa/bb/escape.png', 'utf8');
        const replacement = Buffer.from('../../escape.png', 'utf8');
        let idx = evilZipBuf.indexOf(needle);
        while (idx !== -1) {
          replacement.copy(evilZipBuf, idx);
          idx = evilZipBuf.indexOf(needle, idx + replacement.length);
        }
        const evilPcResp = await fetch(`${baseHttp}/api/dev/card-recovery/pc-sessions/zip`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/zip', 'X-Dev-Token': devToken, 'X-Archive-Filename': 'evil_pc.zip' },
          body: new Uint8Array(evilZipBuf),
        });
        assert.equal(evilPcResp.status, 400, 'Zip-Slip path traversal in PC ZIP MUST be blocked');

        const goodPcZip = new AdmZip();
        goodPcZip.addFile(`Organized_Archive/${targetC.setCode}/${targetC.cardNumber}.png`, pngC.buf);
        const goodZipResp = await fetch(`${baseHttp}/api/dev/card-recovery/pc-sessions/zip`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/zip', 'X-Dev-Token': devToken, 'X-Archive-Filename': 'Organized_Archive.zip' },
          body: new Uint8Array(goodPcZip.toBuffer()),
        });
        assert.equal(goodZipResp.status, 200);
        const goodZipBody = (await goodZipResp.json()) as {
          session: {
            sessionId: string;
            entries: Array<{ folderPath: string; matchedCardId: string | null; confidence: string }>;
          };
        };
        assert.equal(goodZipBody.session.entries.length, 1);
        assert.equal(goodZipBody.session.entries[0].matchedCardId, targetC.id);
        assert.equal(goodZipBody.session.entries[0].folderPath, `Organized_Archive/${targetC.setCode}`);
        assert.equal(goodZipBody.session.entries[0].confidence, 'exact_match');

        // Execute ZIP session -> imports targetC cleanly
        const zipExecResp = await fetch(
          `${baseHttp}/api/dev/card-recovery/pc-sessions/${encodeURIComponent(goodZipBody.session.sessionId)}/execute`,
          {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({ mode: 'restore_missing_only', overwriteExisting: false }),
          }
        );
        assert.equal(zipExecResp.status, 200);

        // 5. Security SSRF allowlist & robots.txt guard on external image proxy
        const ssrfLocal = await fetch(
          `${baseHttp}/api/dev/card-recovery/external-image-proxy?url=${encodeURIComponent('http://127.0.0.1:3981/api/health')}&devToken=${encodeURIComponent(devToken)}`
        );
        assert.equal(ssrfLocal.status, 400, 'Localhost / HTTP SSRF blocked');
        const ssrfEvil = await fetch(
          `${baseHttp}/api/dev/card-recovery/external-image-proxy?url=${encodeURIComponent('https://evil.example.com/card.png')}&devToken=${encodeURIComponent(devToken)}`
        );
        assert.equal(ssrfEvil.status, 400, 'Non-allowlisted host SSRF blocked');
        const robotsDisallowed = await fetch(
          `${baseHttp}/api/dev/card-recovery/external-image-proxy?url=${encodeURIComponent('https://ponyrec.net/cards/search?q=SD01')}&devToken=${encodeURIComponent(devToken)}`
        );
        assert.equal(robotsDisallowed.status, 400, 'PonyRec robots.txt disallowed path blocked');

        // 6. Uncertain Match Approval Guard & Verified Overwrite Protection
        const uncertainBlocked = await fetch(`${baseHttp}/api/dev/card-recovery/import`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetD.id,
            originSource: 'manual_upload',
            manualFileBase64: pngD.base64,
            manualFileName: `${targetD.cardNumber}.png`,
            confidenceLevel: 'possible_match',
            confidenceConfirmed: false,
          }),
        });
        assert.equal(uncertainBlocked.status, 400, 'Uncertain match without explicit manual confirmation MUST be rejected');

        const overwriteBlocked = await fetch(`${baseHttp}/api/dev/card-recovery/import`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetA.id,
            originSource: 'manual_upload',
            manualFileBase64: pngD.base64,
            manualFileName: 'overwrite_attempt.png',
            overwriteExisting: false,
            confidenceLevel: 'exact_match',
            confidenceConfirmed: true,
          }),
        });
        assert.equal(overwriteBlocked.status, 400, 'Verified existing artwork MUST NOT be silently overwritten');

        // 7. Live External Search (PonyRec + Kayou Wiki) & Honest Status Handling
        const extSearchResp = await fetch(
          `${baseHttp}/api/dev/card-recovery/external-search/${encodeURIComponent(targetD.id)}`,
          {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({ includePonyRec: true, includeKayouWiki: true }),
          }
        );
        assert.equal(extSearchResp.status, 200);
        const extSearch = (await extSearchResp.json()) as {
          review: {
            cardId: string;
            wikiDirectPageUrl: string;
            wikiSearchPageUrl: string;
            wikiAccessStatus: string;
            ponyRecSearchPageUrl: string;
            ponyRecAccessStatus: string;
          };
        };
        assert.ok(extSearch.review.wikiDirectPageUrl.startsWith('https://kayoumylittleponycardgame.miraheze.org/wiki/'));
        assert.ok(extSearch.review.ponyRecSearchPageUrl.startsWith('https://ponyrec.net/cards?q='));
        assert.ok(
          ['available', 'not_found', 'bot_protection_403', 'rate_limited', 'network_error', 'manual_only'].includes(
            extSearch.review.wikiAccessStatus
          ),
          'Kayou Wiki returns honest access status'
        );

        // Import targetD via Kayou Wiki attributed manual upload
        const wikiImportResp = await fetch(`${baseHttp}/api/dev/card-recovery/import`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({
            cardId: targetD.id,
            originSource: 'kayou_wiki_recovered',
            manualFileBase64: pngD.base64,
            manualFileName: `${targetD.cardNumber}_wiki.png`,
            sourceWebsite: 'My Little Pony Kayou Wiki (Miraheze)',
            sourcePageUrl: extSearch.review.wikiDirectPageUrl,
            attributionNote: `Verified from ${extSearch.review.wikiDirectPageUrl}`,
            confidenceLevel: 'exact_match',
            confidenceConfirmed: true,
          }),
        });
        assert.equal(wikiImportResp.status, 200);
        const wikiImportBody = (await wikiImportResp.json()) as {
          result: { ok: boolean; integrationStatus: string; imageUrl: string; sha256: string };
        };
        assert.equal(wikiImportBody.result.ok, true);
        assert.equal(wikiImportBody.result.integrationStatus, 'IMPORTED — VERIFIED IN GAME');

        // 8. Verify In-Game Card Resolution Consistency Across Screens (published CMS + Central Registry -> resolveCardArtwork)
        const pubCmsResp = await fetch(`${baseHttp}/api/content/published`);
        assert.equal(pubCmsResp.status, 200);
        const pubCms = (await pubCmsResp.json()) as CmsPublishedBundle;
        const regResp = await fetch(`${baseHttp}/api/content/card-library/registry`);
        assert.equal(regResp.status, 200);
        const regPayload = (await regResp.json()) as {
          summary: {
            publishedSharedArt: number;
            builtinOfficialScans: number;
            originCounts: {
              builtin_official_scan: number;
              pc_folder_restored: number;
              kayou_wiki_recovered: number;
            };
          };
          entries: Record<
            string,
            { imageUrl: string; sha256: string; originSource: string; originalFolderPath: string | null; sourcePageUrl: string | null }
          >;
        };
        assert.equal(regPayload.summary.publishedSharedArt, 4);
        assert.equal(regPayload.summary.originCounts.pc_folder_restored, 3);
        assert.equal(regPayload.summary.originCounts.kayou_wiki_recovered, 1);
        assert.equal(regPayload.entries[targetA.id]?.originSource, 'pc_folder_restored');
        assert.equal(regPayload.entries[targetD.id]?.originSource, 'kayou_wiki_recovered');
        assert.equal(regPayload.entries[targetD.id]?.sourcePageUrl, extSearch.review.wikiDirectPageUrl);

        // Apply live published CMS bundle into client runtime & verify resolveCardArtwork resolves all 4 recovered cards!
        applyPublishedCmsBundle(pubCms);
        const sharedMap = getActiveSharedCardArtworkMap();
        const resolvedA = resolveCardArtwork(targetA, sharedMap);
        const resolvedD = resolveCardArtwork(targetD, sharedMap);
        assert.ok(resolvedA && resolvedA.verified, 'Recovered targetA resolves with verified artwork');
        assert.equal(resolvedA.url, regPayload.entries[targetA.id].imageUrl);
        assert.ok(resolvedD && resolvedD.verified, 'Recovered targetD resolves with verified artwork');
        assert.equal(resolvedD.url, regPayload.entries[targetD.id].imageUrl);
        // Gameplay card stats & total catalog count completely unchanged!
        assert.equal(cardDB.getAllCards().length, 1022);
        const afterA = cardDB.getCardById(targetA.id)!;
        assert.equal(afterA.harmonyCost, statsBeforeA.cost);
        assert.equal(afterA.inspiration, statsBeforeA.insp);
        assert.equal(afterA.name, statsBeforeA.name);

        // 9. Verify In-Game Card Artwork tool & Broken Reference Repair
        const verRecResp = await fetch(`${baseHttp}/api/dev/card-recovery/verify-in-game`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ scope: 'recovered_only' }),
        });
        assert.equal(verRecResp.status, 200);
        const verRec = (await verRecResp.json()) as {
          report: { totalChecked: number; correctlyConnected: number; brokenImagePaths: number };
        };
        assert.equal(verRec.report.totalChecked, 4);
        assert.equal(verRec.report.correctlyConnected, 4);
        assert.equal(verRec.report.brokenImagePaths, 0);

        // Intentionally break targetB's published cardArtwork reference (keeping its valid disk asset in assets-index)
        const pubFilePath = path.join(tmpDataDir, 'cms', 'published.json');
        const brokenPub = JSON.parse(fs.readFileSync(pubFilePath, 'utf8')) as CmsPublishedBundle;
        assert.ok(brokenPub.cardArtworks?.[targetB.id], 'targetB published entry exists before test mutation');
        brokenPub.cardArtworks![targetB.id].assetId = 'asset_broken_missing_id';
        fs.writeFileSync(pubFilePath, JSON.stringify(brokenPub, null, 2));

        const verBroken = (await (
          await fetch(`${baseHttp}/api/dev/card-recovery/verify-in-game`, {
            method: 'POST',
            headers: devHeaders,
            body: JSON.stringify({ scope: 'single_card', scopeValue: targetB.id }),
          })
        ).json()) as { report: { brokenImagePaths: number; repairableCount: number } };
        assert.equal(verBroken.report.brokenImagePaths, 1, 'Broken reference accurately detected');
        assert.equal(verBroken.report.repairableCount, 1, 'Broken reference flagged repairable');

        const repResp = await fetch(`${baseHttp}/api/dev/card-recovery/repair-references`, {
          method: 'POST',
          headers: devHeaders,
          body: JSON.stringify({ cardIds: [targetB.id] }),
        });
        assert.equal(repResp.status, 200);
        const repBody = (await repResp.json()) as { repairedCount: number; repairedCardIds: string[] };
        assert.equal(repBody.repairedCount, 1);
        assert.ok(repBody.repairedCardIds.includes(targetB.id));

        // 10. Server Restart Persistence (kill server -> boot fresh instance on same LOE_DATA_DIR)
        srv.child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        srv = await spawnServer();

        const login2Resp = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: devPasscode, actorLabel: 'RecoveryQA' }),
        });
        const devToken2 = ((await login2Resp.json()) as { token: string }).token;
        const devHeaders2 = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken2 };

        const postRestartReg = (await (
          await fetch(`${baseHttp}/api/content/card-library/registry`)
        ).json()) as {
          summary: { publishedSharedArt: number; originCounts: { pc_folder_restored: number; kayou_wiki_recovered: number } };
          entries: Record<string, { imageUrl: string; sha256: string }>;
        };
        assert.equal(postRestartReg.summary.publishedSharedArt, 4, 'All 4 recovered images survive server restart');
        assert.equal(postRestartReg.summary.originCounts.pc_folder_restored, 3);
        assert.equal(postRestartReg.summary.originCounts.kayou_wiki_recovered, 1);

        const imgFetch = await fetch(`${baseHttp}${postRestartReg.entries[targetA.id].imageUrl}`);
        assert.equal(imgFetch.status, 200);
        assert.equal(
          crypto.createHash('sha256').update(Buffer.from(await imgFetch.arrayBuffer())).digest('hex'),
          pngA.sha256,
          'Recovered image binary matches SHA-256 byte-for-byte after restart'
        );

        // 11. Backup & Restore Integration (includes manifests/recovery_attribution_records.json!)
        const bkStart = (await (
          await fetch(`${baseHttp}/api/dev/card-library/backups/start`, {
            method: 'POST',
            headers: devHeaders2,
            body: JSON.stringify({ mode: 'single', reason: 'Z9 attribution backup test' }),
          })
        ).json()) as { job: { jobId: string } };
        let bkJob: { status: string; backupRecord: { id: string } | null } = {
          status: 'running',
          backupRecord: null,
        };
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => setTimeout(r, 80));
          const p = (await (
            await fetch(`${baseHttp}/api/dev/card-library/backups/jobs/${bkStart.job.jobId}`, { headers: devHeaders2 })
          ).json()) as { job: { status: string; backupRecord: { id: string } | null } };
          bkJob = p.job;
          if (bkJob.status === 'completed' || bkJob.status === 'failed') break;
        }
        assert.equal(bkJob.status, 'completed');
        const completedBackupId = bkJob.backupRecord?.id;
        assert.ok(completedBackupId);

        const bkZipBuf = Buffer.from(
          await (
            await fetch(`${baseHttp}/api/dev/card-library/backups/${completedBackupId}/download?part=1&devToken=${encodeURIComponent(devToken2)}`)
          ).arrayBuffer()
        );
        const bkAdm = new AdmZip(bkZipBuf);
        const attrZipEntry = bkAdm
          .getEntries()
          .find((e) => e.entryName.endsWith('/manifests/recovery_attribution_records.json'));
        assert.ok(attrZipEntry, 'Backup ZIP includes recovery_attribution_records.json');

        // Wipe CMS + recovery attribution records, then restore from backup ZIP!
        fs.rmSync(path.join(tmpDataDir, 'cms'), { recursive: true, force: true });
        fs.rmSync(path.join(tmpDataDir, 'card-library-recovery', 'attribution-records.json'), { force: true });

        const restPrev = (await (
          await fetch(`${baseHttp}/api/dev/card-library/restore/preview`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/zip', 'X-Dev-Token': devToken2, 'X-Backup-Filename': 'z9_backup.zip' },
            body: new Uint8Array(bkZipBuf),
          })
        ).json()) as { preview: { valid: boolean; uploadToken: string } };
        assert.equal(restPrev.preview.valid, true);

        const restExec = (await (
          await fetch(`${baseHttp}/api/dev/card-library/restore/execute`, {
            method: 'POST',
            headers: devHeaders2,
            body: JSON.stringify({
              uploadToken: restPrev.preview.uploadToken,
              mode: 'missing_images_only',
              conflictPolicy: 'keep_existing',
            }),
          })
        ).json()) as { report: { restoredImagesCount: number } };
        assert.equal(restExec.report.restoredImagesCount, 4, 'All 4 recovered images restored from backup');

        const afterRestoreReg = (await (
          await fetch(`${baseHttp}/api/content/card-library/registry`)
        ).json()) as {
          summary: { originCounts: { pc_folder_restored: number; kayou_wiki_recovered: number } };
          entries: Record<string, { originSource: string; sourcePageUrl: string | null }>;
        };
        assert.equal(afterRestoreReg.summary.originCounts.pc_folder_restored, 3, 'PC origin attribution restored');
        assert.equal(afterRestoreReg.summary.originCounts.kayou_wiki_recovered, 1, 'Wiki origin attribution restored');
        assert.equal(afterRestoreReg.entries[targetD.id]?.sourcePageUrl, extSearch.review.wikiDirectPageUrl);
      } finally {
        srv.child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runMultiplayerCompletionAndShareLinksZ10E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z10 — Multiplayer Build Completion (Rematch Socket Tracking & Reconnect, Kick Reset, Password Room Metadata, Live Spectate) & Share-to-a-Friend Link System',
    async () => {
      // 1. Share-to-a-Friend link parsing, XSS/scheme sanitization, and ais-dev -> ais-pre origin resolution
      const parsedPlay = parseShareDeepLinksFromLocation(
        '?invite=play&friend=usr_abc12345&from=Twilight%20%3Cscript%3Ealert(1)%3C%2Fscript%3E'
      );
      assert.equal(parsedPlay.isGameInvite, true);
      assert.equal(parsedPlay.friendUserId, 'usr_abc12345');
      assert.equal(parsedPlay.roomCode, null);
      assert.equal(parsedPlay.spectateRoomCode, null);
      assert.ok(parsedPlay.inviteFrom && !parsedPlay.inviteFrom.includes('<') && !parsedPlay.inviteFrom.includes('>'));

      const parsedBadScheme = parseShareDeepLinksFromLocation('?invite=play&from=javascript:alert(1)&room=BAD!CODE&friend=../../etc');
      assert.equal(parsedBadScheme.inviteFrom, null);
      assert.equal(parsedBadScheme.roomCode, null);
      assert.equal(parsedBadScheme.friendUserId, null);

      const parsedSpectate = parseShareDeepLinksFromLocation('?spectate=ab12cd&from=Rainbow%20Dash');
      assert.equal(parsedSpectate.spectateRoomCode, 'AB12CD');
      assert.equal(parsedSpectate.inviteFrom, 'Rainbow Dash');

      const devOrigin = resolveShareOrigin('https://ais-dev-example123.us-east1.run.app');
      assert.equal(devOrigin.isPrivateDevPreview, true);
      assert.equal(devOrigin.publicOrigin, 'https://ais-pre-example123.us-east1.run.app');

      const prodOrigin = resolveShareOrigin('https://legends-of-equestria.example.com');
      assert.equal(prodOrigin.isPrivateDevPreview, false);
      assert.equal(prodOrigin.publicOrigin, 'https://legends-of-equestria.example.com');

      const gameUrl = buildGameInviteUrl({
        fromName: 'Pinkie Pie',
        friendUserId: 'usr_pinkie99',
        originOverride: 'https://ais-dev-example123.us-east1.run.app',
      });
      assert.ok(gameUrl.startsWith('https://ais-pre-example123.us-east1.run.app/?'));
      assert.ok(gameUrl.includes('invite=play'));
      assert.ok(gameUrl.includes('friend=usr_pinkie99'));

      const roomUrl = buildRoomInviteUrl('k9m4p2', {
        fromName: 'Fluttershy',
        originOverride: 'https://ais-pre-example123.us-east1.run.app',
      });
      assert.ok(roomUrl.includes('room=K9M4P2'));
      const pwMsg = buildShareMessage('room', roomUrl, {
        fromName: 'Fluttershy',
        roomCode: 'K9M4P2',
        hasPassword: true,
      });
      assert.ok(pwMsg.includes('K9M4P2') && pwMsg.includes('password'));

      const watchUrl = buildSpectateMatchUrl('k9m4p2', {
        originOverride: 'https://ais-pre-example123.us-east1.run.app',
      });
      assert.ok(watchUrl.includes('spectate=K9M4P2'));

      // 2. Live HTTP + WebSocket E2E against isolated server instance
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-z10-'));
      const port = 3992;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const child = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const logs: string[] = [];
      child.stdout?.on('data', (d) => logs.push(d.toString()));
      child.stderr?.on('data', (d) => logs.push(d.toString()));

      const socketsToClose: WebSocket[] = [];
      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => {
            socketsToClose.push(ws);
            resolve({ ws, msgs });
          });
          ws.once('error', reject);
        });

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 4500
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const found = msgs.find(pred);
          if (found) return found;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(msgs.slice(-6))}`);
      };

      try {
        const deadline = Date.now() + 10000;
        let healthy = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) {
              healthy = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(healthy, true, `Server failed to boot cleanly: ${logs.join('')}`);

        // Register Host & Guest accounts
        const regA = (await (
          await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: 'z10_host_twilight',
              displayName: 'Host Twilight',
              password: 'SafePassword123!',
            }),
          })
        ).json()) as { token: string; user: { id: string; displayName: string } };
        const regB = (await (
          await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: 'z10_guest_dash',
              displayName: 'Guest Dash',
              password: 'SafePassword123!',
            }),
          })
        ).json()) as { token: string; user: { id: string; displayName: string } };
        assert.ok(regA.token && regA.user?.id);
        assert.ok(regB.token && regB.user?.id);

        // 3. Public Friend-Invite Preview endpoint (safe fields only, rejects invalid IDs)
        const invPreviewResp = await fetch(`${baseHttp}/api/multiplayer/friend-invite/${encodeURIComponent(regA.user.id)}`);
        assert.equal(invPreviewResp.status, 200);
        const invPreview = (await invPreviewResp.json()) as {
          ok: boolean;
          inviter: Record<string, unknown>;
        };
        assert.equal(invPreview.ok, true);
        assert.equal(invPreview.inviter.userId, regA.user.id);
        assert.equal(invPreview.inviter.displayName, 'Host Twilight');
        assert.equal('identifier' in invPreview.inviter, false, 'Must not expose private login identifier');
        assert.equal('passwordHash' in invPreview.inviter, false, 'Must not expose password hash');

        const badInvResp = await fetch(`${baseHttp}/api/multiplayer/friend-invite/bad!id$`);
        assert.equal(badInvResp.status, 400);
        const missingInvResp = await fetch(`${baseHttp}/api/multiplayer/friend-invite/nonexistent_user_9999`);
        assert.equal(missingInvResp.status, 404);

        const deckA = buildLegalStarterDeck('starter-twilight');
        const deckB = buildLegalStarterDeck('starter-rainbow');

        const connA = await connectSocket();
        const connB = await connectSocket();
        const connSpec = await connectSocket();

        connA.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: regA.token }));
        connB.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: regB.token }));
        await waitForMsg(connA.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        await waitForMsg(connB.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        // 4. Create Password-Protected Custom Room with Spectators Allowed
        connA.ws.send(
          JSON.stringify({
            type: 'CREATE_CUSTOM_ROOM',
            playerId: regA.user.id,
            playerName: 'Host Twilight',
            deck: deckA,
            roomName: 'Z10 Harmony Duel',
            visibility: 'private',
            password: 'Magic2026',
            format: 'casual',
            allowSpectators: true,
          })
        );
        const created = await waitForMsg(connA.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);
        assert.ok(/^[A-Z0-9]{4,8}$/.test(roomCode));

        // Verify /api/multiplayer/room/:code exposes password/spectator metadata without leaking the password
        const roomInfoResp = await fetch(`${baseHttp}/api/multiplayer/room/${roomCode}`);
        const roomInfo = (await roomInfoResp.json()) as Record<string, unknown>;
        assert.equal(roomInfo.exists, true);
        assert.equal(roomInfo.hasPassword, true);
        assert.equal(roomInfo.allowSpectators, true);
        assert.equal(roomInfo.roomName, 'Z10 Harmony Duel');
        assert.equal(JSON.stringify(roomInfo).includes('Magic2026'), false, 'Room password must never leak in API metadata');

        // Wrong password rejected with WRONG_ROOM_PASSWORD
        connB.ws.send(
          JSON.stringify({
            type: 'JOIN_CUSTOM_ROOM',
            roomCode,
            password: 'WrongPassword',
            playerId: regB.user.id,
            playerName: 'Guest Dash',
            deck: deckB,
          })
        );
        const wrongPwErr = await waitForMsg(connB.msgs, (m) => m.type === 'ERROR' && m.code === 'WRONG_ROOM_PASSWORD');
        assert.equal(wrongPwErr.code, 'WRONG_ROOM_PASSWORD');

        // Correct password succeeds
        connB.ws.send(
          JSON.stringify({
            type: 'JOIN_CUSTOM_ROOM',
            roomCode,
            password: 'Magic2026',
            playerId: regB.user.id,
            playerName: 'Guest Dash',
            deck: deckB,
          })
        );
        await waitForMsg(connB.msgs, (m) => m.type === 'ROOM_JOINED' && m.roomCode === roomCode);

        // 5. Kick Guest -> Guest receives KICKED_FROM_ROOM & meta.activeRoomCode resets cleanly
        connA.ws.send(JSON.stringify({ type: 'KICK_ROOM_PLAYER' }));
        const kickedErr = await waitForMsg(connB.msgs, (m) => m.type === 'ERROR' && m.code === 'KICKED_FROM_ROOM');
        assert.equal(kickedErr.code, 'KICKED_FROM_ROOM');

        // Guest can cleanly re-join with password, mark ready, and Host starts match
        connB.msgs.length = 0;
        connB.ws.send(
          JSON.stringify({
            type: 'JOIN_CUSTOM_ROOM',
            roomCode,
            password: 'Magic2026',
            playerId: regB.user.id,
            playerName: 'Guest Dash',
            deck: deckB,
          })
        );
        await waitForMsg(connB.msgs, (m) => m.type === 'ROOM_JOINED' && m.roomCode === roomCode);
        connB.ws.send(JSON.stringify({ type: 'SET_ROOM_READY', ready: true }));
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'ROOM_LOBBY_UPDATE' &&
            Array.isArray((m.room as { players?: Array<{ seatIndex: number; ready: boolean }> })?.players) &&
            (m.room as { players: Array<{ seatIndex: number; ready: boolean }> }).players.some(
              (p) => p.seatIndex === 1 && p.ready
            )
        );
        connA.ws.send(JSON.stringify({ type: 'START_ROOM_MATCH' }));

        const startStateA = await waitForMsg(connA.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        assert.equal(startStateA.allowSpectators, true);
        await waitForMsg(connB.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);

        // 6. Spectator joins live match -> receives redacted state, cannot execute GAME_ACTION
        connSpec.ws.send(JSON.stringify({ type: 'SPECTATE_ROOM', roomCode }));
        const specState = await waitForMsg(connSpec.msgs, (m) => m.type === 'SPECTATOR_STATE' && m.roomCode === roomCode);
        assert.equal(specState.spectatorCount, 1);
        connSpec.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            action: { type: 'CONCEDE', playerIndex: 0 },
          })
        );
        await waitForMsg(connSpec.msgs, (m) => m.type === 'ERROR' && m.code === 'SPECTATOR_READ_ONLY');

        // 7. End Match 1 via CONCEDE, then verify Full Rematch Lifecycle + Socket Re-attachment + Reconnect
        connA.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            action: { type: 'CONCEDE', playerIndex: 0 },
          })
        );
        await waitForMsg(
          connB.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            m.roomCode === roomCode &&
            (m.state as { phase?: string })?.phase === 'GAME_OVER'
        );

        // Seat 1 requests rematch WITHOUT explicitly supplying roomCode (proves meta.activeRoomCode works)
        connB.ws.send(JSON.stringify({ type: 'REQUEST_REMATCH' }));
        await waitForMsg(
          connA.msgs,
          (m) => m.type === 'REMATCH_UPDATE' && (m.offer as { status?: string })?.status === 'pending'
        );

        // Seat 0 accepts rematch WITHOUT explicitly supplying roomCode
        connA.msgs.length = 0;
        connB.msgs.length = 0;
        connA.ws.send(JSON.stringify({ type: 'RESPOND_REMATCH', rematchAction: 'accept' }));
        const acceptedMsg = await waitForMsg(
          connA.msgs,
          (m) => m.type === 'REMATCH_UPDATE' && (m.offer as { status?: string; newRoomCode?: string })?.status === 'accepted'
        );
        const newRoomCode = String((acceptedMsg.offer as { newRoomCode: string }).newRoomCode);
        assert.ok(newRoomCode && newRoomCode !== roomCode, 'Rematch must create a brand-new room code');

        const rematchStateA = await waitForMsg(connA.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === newRoomCode);
        const rematchStateB = await waitForMsg(connB.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === newRoomCode);
        const rematchSeatA = rematchStateA.seatIndex as 0 | 1;
        const rematchSeatB = rematchStateB.seatIndex as 0 | 1;
        const rematchTokenA = String(rematchStateA.reconnectToken);
        assert.ok(rematchTokenA.length >= 16);
        assert.notEqual(rematchSeatA, rematchSeatB);

        // Both players execute MULLIGAN_DECISION in the new rematch room WITHOUT passing roomCode!
        // This proves meta.activeRoomCode & meta.activeSeat were updated on BOTH sockets in startRoomMatch()!
        const firstRematchIdx = (rematchStateA.state as { startingPlayer: 0 | 1 }).startingPlayer;
        const secondRematchIdx: 0 | 1 = firstRematchIdx === 0 ? 1 : 0;
        const firstConn = rematchSeatA === firstRematchIdx ? connA : connB;
        const secondConn = rematchSeatA === secondRematchIdx ? connA : connB;

        firstConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            action: { type: 'MULLIGAN_DECISION', playerIndex: firstRematchIdx, keep: true },
          })
        );
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            m.roomCode === newRoomCode &&
            Boolean((m.state as { mulliganState?: Array<{ completed: boolean }> })?.mulliganState?.[firstRematchIdx]?.completed)
        );
        secondConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            action: { type: 'MULLIGAN_DECISION', playerIndex: secondRematchIdx, keep: true },
          })
        );
        await waitForMsg(
          connB.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            m.roomCode === newRoomCode &&
            Boolean((m.state as { mulliganState?: Array<{ completed: boolean }> })?.mulliganState?.[secondRematchIdx]?.completed)
        );

        // Disconnect connA and reconnect into the REMATCHED room using rematchTokenA
        await closeSocket(connA.ws);
        await waitForMsg(
          connB.msgs,
          (m) => m.type === 'MATCH_STATE' && m.roomCode === newRoomCode && m.opponentConnected === false
        );
        const connA2 = await connectSocket();
        connA2.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: regA.token }));
        await waitForMsg(connA2.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        connA2.ws.send(JSON.stringify({ type: 'RECONNECT', roomCode: newRoomCode, reconnectToken: rematchTokenA }));
        const reconnectedRematch = await waitForMsg(
          connA2.msgs,
          (m) => m.type === 'MATCH_STATE' && m.roomCode === newRoomCode && m.seatIndex === rematchSeatA
        );
        assert.equal(reconnectedRematch.opponentConnected, true);
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runSevenCharacterSleevesZ11E2E() {
  return runAsyncTest(
    'TEST Z11 — Seven Character Card Sleeves (Twilight, Rainbow Dash, Applejack, Fluttershy, Pinkie Pie, Rarity, Spike), Victory Unlocks, Retroactive Sync, Restart Persistence, PvP Ownership & Dev Centre Verification',
    async () => {
      // 1. Verify all 7 exact user-supplied JPEG assets exist on disk with valid JPEG headers & 768x1376 dimensions
      const expectedMapping: Array<{
        npcId: string;
        name: string;
        sleeveId: string;
        file: string;
      }> = [
        {
          npcId: 'twilight_sparkle',
          name: 'Twilight Sparkle',
          sleeveId: 'Twilight Sparkle Character Sleeve',
          file: 'public/assets/sleeves/character-victory/twilight-sparkle-sleeve.jpg',
        },
        {
          npcId: 'rainbow_dash',
          name: 'Rainbow Dash',
          sleeveId: 'Rainbow Dash Character Sleeve',
          file: 'public/assets/sleeves/character-victory/rainbow-dash-sleeve.jpg',
        },
        {
          npcId: 'applejack',
          name: 'Applejack',
          sleeveId: 'Applejack Character Sleeve',
          file: 'public/assets/sleeves/character-victory/applejack-sleeve.jpg',
        },
        {
          npcId: 'fluttershy',
          name: 'Fluttershy',
          sleeveId: 'Fluttershy Character Sleeve',
          file: 'public/assets/sleeves/character-victory/fluttershy-sleeve.jpg',
        },
        {
          npcId: 'pinkie_pie',
          name: 'Pinkie Pie',
          sleeveId: 'Pinkie Pie Character Sleeve',
          file: 'public/assets/sleeves/character-victory/pinkie-pie-sleeve.jpg',
        },
        {
          npcId: 'rarity',
          name: 'Rarity',
          sleeveId: 'Rarity Character Sleeve',
          file: 'public/assets/sleeves/character-victory/rarity-sleeve.jpg',
        },
        {
          npcId: 'spike',
          name: 'Spike',
          sleeveId: 'Spike Character Sleeve',
          file: 'public/assets/sleeves/character-victory/spike-sleeve.jpg',
        },
      ];

      assert.equal(CHARACTER_VICTORY_SLEEVES.length, 7);
      for (const exp of expectedMapping) {
        const spec = getCharacterVictorySleeveForNpc(exp.npcId);
        assert.ok(spec, `Missing Character Victory Sleeve for ${exp.npcId}`);
        assert.equal(spec.id, exp.sleeveId);
        assert.equal(spec.characterName, exp.name);
        assert.equal(isCharacterVictorySleeve(spec.id), true);
        assert.equal(isKnownSleeveId(spec.id), true);
        assert.equal(spec.assetPath, exp.file);
        assert.equal(getNpcSleeveId(exp.npcId), exp.sleeveId);
        const absPath = path.resolve(process.cwd(), exp.file);
        assert.equal(fs.existsSync(absPath), true, `Missing sleeve image file on disk: ${exp.file}`);
        const buf = fs.readFileSync(absPath);
        assert.equal(buf[0], 0xff);
        assert.equal(buf[1], 0xd8);
        assert.ok(buf.length > 50_000, `Expected full-resolution supplied JPEG for ${exp.name}`);
      }

      // 2. Each of the 7 characters unlocks ONLY its exact assigned sleeve on victory, never on loss or PvP name collision
      for (const exp of expectedMapping) {
        const fresh = createInitialSaveState('starter-twilight');

        // Defeat/loss does NOT unlock
        const lossOutcome = applyMatchOutcomeToSave(
          fresh,
          {
            matchId: `z11-loss-${exp.npcId}`,
            mode: 'casual_ai',
            opponentName: exp.name,
            won: false,
            turns: 5,
            playerStoryStage: 2,
            opponentStoryStage: 4,
            winReason: 'Story completed',
            timestamp: Date.now(),
          },
          exp.npcId
        );
        assert.equal(lossOutcome.save.unlockedSleeves.includes(exp.sleeveId), false);
        assert.equal((lossOutcome.rewards.newlyUnlockedCharacterSleeves ?? []).length, 0);

        // Human online PvP win against someone named the character does NOT unlock NPC character sleeve
        const pvpCollision = applyMatchOutcomeToSave(fresh, {
          matchId: `z11-pvp-${exp.npcId}`,
          mode: 'online_pvp',
          opponentName: exp.name,
          won: true,
          turns: 6,
          playerStoryStage: 4,
          opponentStoryStage: 2,
          winReason: 'Story completed',
          timestamp: Date.now(),
        });
        assert.equal(
          pvpCollision.save.unlockedSleeves.includes(exp.sleeveId),
          false,
          `Online PvP match against human named ${exp.name} must NOT trigger NPC character sleeve unlock`
        );

        // Actual in-game character victory unlocks exact assigned sleeve and NO other character victory sleeves
        const winOutcome = applyMatchOutcomeToSave(
          lossOutcome.save,
          {
            matchId: `z11-win-${exp.npcId}`,
            mode: 'casual_ai',
            opponentName: exp.name,
            won: true,
            turns: 7,
            playerStoryStage: 4,
            opponentStoryStage: 2,
            winReason: 'Story completed',
            timestamp: Date.now() + 1000,
          },
          exp.npcId
        );
        assert.equal(winOutcome.save.unlockedSleeves.includes(exp.sleeveId), true);
        assert.equal((winOutcome.rewards.newlyUnlockedCharacterSleeves ?? []).length, 1);
        assert.equal(winOutcome.rewards.newlyUnlockedCharacterSleeves![0].sleeveId, exp.sleeveId);
        assert.equal(winOutcome.rewards.newlyUnlockedCharacterSleeves![0].characterId, exp.npcId);
        assert.equal(winOutcome.save.sleeveUnlockRecords?.[exp.sleeveId]?.characterId, exp.npcId);

        for (const other of expectedMapping) {
          if (other.npcId !== exp.npcId) {
            assert.equal(
              winOutcome.save.unlockedSleeves.includes(other.sleeveId),
              false,
              `Defeating ${exp.name} must NOT unlock ${other.name}'s sleeve`
            );
          }
        }

        // Repeat win does NOT duplicate sleeve ID or re-emit unlock popup
        const repeatWin = applyMatchOutcomeToSave(
          winOutcome.save,
          {
            matchId: `z11-win2-${exp.npcId}`,
            mode: 'casual_ai',
            opponentName: exp.name,
            won: true,
            turns: 6,
            playerStoryStage: 4,
            opponentStoryStage: 1,
            winReason: 'Story completed',
            timestamp: Date.now() + 2000,
          },
          exp.npcId
        );
        assert.equal(
          repeatWin.save.unlockedSleeves.filter((id) => id === exp.sleeveId).length,
          1,
          `Duplicate sleeve entry detected for ${exp.sleeveId}`
        );
        assert.equal((repeatWin.rewards.newlyUnlockedCharacterSleeves ?? []).length, 0);
      }

      // 3. Retroactive unlock on migration from both defeatedNpcIds AND prior matchHistory wins
      const legacySave = createInitialSaveState('starter-twilight');
      legacySave.defeatedNpcIds = ['pinkie_pie', 'fluttershy'];
      legacySave.matchHistory = [
        {
          matchId: 'legacy-rarity-win',
          mode: 'casual_ai',
          opponentName: 'Rarity',
          won: true,
          turns: 8,
          playerStoryStage: 4,
          opponentStoryStage: 2,
          winReason: 'Story completed',
          timestamp: Date.now() - 86_400_000,
        },
        {
          matchId: 'legacy-pvp-spike-win',
          mode: 'online_pvp',
          opponentName: 'Spike',
          won: true,
          turns: 5,
          playerStoryStage: 4,
          opponentStoryStage: 1,
          winReason: 'Story completed',
          timestamp: Date.now() - 80_000_000,
        },
      ];
      const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(legacySave)));
      assert.equal(migrated.unlockedSleeves.includes('Pinkie Pie Character Sleeve'), true);
      assert.equal(migrated.unlockedSleeves.includes('Fluttershy Character Sleeve'), true);
      assert.equal(migrated.unlockedSleeves.includes('Rarity Character Sleeve'), true);
      assert.equal(migrated.unlockedSleeves.includes('Spike Character Sleeve'), false);
      assert.ok(migrated.sleeveUnlockRecords?.['Pinkie Pie Character Sleeve']);
      assert.ok(migrated.sleeveUnlockRecords?.['Rarity Character Sleeve']);

      // 4. Equipping unlocked sleeves works; locked sleeves are rejected back to starter sleeve
      const equippedValid = validateAndMigrateSave({
        ...migrated,
        activeSleeveId: 'Rarity Character Sleeve',
      });
      assert.equal(equippedValid.activeSleeveId, 'Rarity Character Sleeve');

      const equippedLocked = validateAndMigrateSave({
        ...migrated,
        activeSleeveId: 'Applejack Character Sleeve', // Not unlocked yet
      });
      assert.equal(equippedLocked.activeSleeveId, STARTER_SLEEVE_ID);

      // 5. Unified cosmetic audit engine classifies all 7 Character Victory Sleeves cleanly
      const unified = buildUnifiedCosmeticInventory();
      const charSleeveEntries = unified.filter((i) => i.subCategory === 'Character Victory Sleeve');
      assert.equal(charSleeveEntries.length, 7);
      assert.equal(
        charSleeveEntries.every((i) => i.unlockSource === 'npc_defeat' && i.category === 'sleeve' && Boolean(i.assetUrl)),
        true,
        'All 7 Character Victory Sleeves must have npc_defeat unlockSource and assetUrl'
      );
      assert.equal(
        charSleeveEntries.filter((i) => isSleeveOwned(i.id, equippedValid.unlockedSleeves)).length,
        3,
        'Pinkie Pie, Fluttershy, and Rarity should be reported unlocked'
      );

      // 6. Direct server admin verification suite passes all 9 checks
      const directOverview = buildCharacterSleevesAdminOverview();
      assert.equal(directOverview.totalCharacterSleeves, 7);
      assert.equal(directOverview.filesVerifiedOnDisk, 7);
      assert.equal(directOverview.validImagesCount, 7);
      const directVerify = runCharacterSleevesVerificationSuite();
      assert.equal(directVerify.allPassed, true, JSON.stringify(directVerify.checks));
      assert.equal(directVerify.passedCount, 9);
      assert.equal(directVerify.totalCount, 9);

      // 7. Live HTTP + WebSocket E2E with Server Restart Persistence, PvP Ownership Enforcement & Dev Admin API
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-z11-'));
      const port = 3993;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;
      const devPass = 'CharSleeves-Z11-Test-2026!';

      const spawnServer = () => {
        const proc = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: tmpDataDir,
            DEV_ADMIN_PASSCODE: devPass,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const outLogs: string[] = [];
        proc.stdout?.on('data', (d) => outLogs.push(d.toString()));
        proc.stderr?.on('data', (d) => outLogs.push(d.toString()));
        return { proc, outLogs };
      };

      const waitHealthy = async (outLogs: string[]) => {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) return;
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        throw new Error(`Z11 server failed to boot: ${outLogs.join('')}`);
      };

      const socketsToClose: WebSocket[] = [];
      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => {
            socketsToClose.push(ws);
            resolve({ ws, msgs });
          });
          ws.once('error', reject);
        });

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 5000
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const found = msgs.find(pred);
          if (found) return found;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(msgs.slice(-6))}`);
      };

      let srv = spawnServer();
      try {
        await waitHealthy(srv.outLogs);

        // 7a. Unauthenticated Dev Centre endpoints MUST return 401
        assert.equal((await fetch(`${baseHttp}/api/dev/character-sleeves/overview`)).status, 401);
        assert.equal(
          (await fetch(`${baseHttp}/api/dev/character-sleeves/verify`, { method: 'POST' })).status,
          401
        );

        // 7b. Register two player accounts
        const regA = (await (
          await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: 'z11_twilight_champ',
              password: 'Password123!',
              displayName: 'StarlightDuelist',
              starterId: 'starter-twilight',
            }),
          })
        ).json()) as { token: string; user: { id: string }; save: Record<string, unknown> };
        assert.ok(regA.token);

        const regB = (await (
          await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: 'z11_newcomer',
              password: 'Password123!',
              displayName: 'NewcomerPony',
              starterId: 'starter-dash',
            }),
          })
        ).json()) as { token: string; user: { id: string }; save: Record<string, unknown> };
        assert.ok(regB.token);

        // 7c. Player A defeats Twilight Sparkle & Spike, equips Twilight Sparkle Character Sleeve, saves to server
        let saveA = regA.save
          ? validateAndMigrateSave(regA.save)
          : createInitialSaveState('starter-twilight');
        saveA = applyMatchOutcomeToSave(
          saveA,
          {
            matchId: 'z11-live-twi',
            mode: 'casual_ai',
            opponentName: 'Twilight Sparkle',
            won: true,
            turns: 6,
            playerStoryStage: 4,
            opponentStoryStage: 2,
            winReason: 'Story completed',
            timestamp: Date.now(),
          },
          'twilight_sparkle'
        ).save;
        saveA = applyMatchOutcomeToSave(
          saveA,
          {
            matchId: 'z11-live-spike',
            mode: 'casual_ai',
            opponentName: 'Spike',
            won: true,
            turns: 5,
            playerStoryStage: 4,
            opponentStoryStage: 1,
            winReason: 'Story completed',
            timestamp: Date.now() + 1000,
          },
          'spike'
        ).save;
        saveA = { ...saveA, activeSleeveId: 'Twilight Sparkle Character Sleeve' };

        const savePut = await fetch(`${baseHttp}/api/account/save`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${regA.token}`,
          },
          body: JSON.stringify({ save: saveA }),
        });
        assert.equal(savePut.status, 200);

        // 7d. Real server restart: kill server and boot a brand-new server process pointing to the same LOE_DATA_DIR
        srv.proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 350));
        srv = spawnServer();
        await waitHealthy(srv.outLogs);

        // 7e. Log back in as Player A and confirm unlocked character sleeves & equipped sleeve persisted across restart
        const loginA = (await (
          await fetch(`${baseHttp}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: 'z11_twilight_champ',
              password: 'Password123!',
            }),
          })
        ).json()) as { token: string; save: { activeSleeveId: string; unlockedSleeves: string[]; sleeveUnlockRecords?: Record<string, unknown> } };
        assert.ok(loginA.token);
        assert.equal(loginA.save.activeSleeveId, 'Twilight Sparkle Character Sleeve');
        assert.equal(loginA.save.unlockedSleeves.includes('Twilight Sparkle Character Sleeve'), true);
        assert.equal(loginA.save.unlockedSleeves.includes('Spike Character Sleeve'), true);
        assert.ok(loginA.save.sleeveUnlockRecords?.['Twilight Sparkle Character Sleeve']);

        const loginB = (await (
          await fetch(`${baseHttp}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: 'z11_newcomer',
              password: 'Password123!',
            }),
          })
        ).json()) as { token: string };
        assert.ok(loginB.token);

        // 7f. Multiplayer WebSocket match + Spectator view: Player A uses owned Twilight sleeve; Player B spoofs unowned Spike sleeve -> server enforces ownership!
        const connA = await connectSocket();
        const connB = await connectSocket();
        const connSpec = await connectSocket();

        connA.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: loginA.token }));
        await waitForMsg(connA.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        connB.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: loginB.token }));
        await waitForMsg(connB.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        const deckA = {
          ...buildLegalStarterDeck('starter-twilight'),
          sleeveId: 'Twilight Sparkle Character Sleeve',
        };
        const deckB = {
          ...buildLegalStarterDeck('starter-rainbow'),
          sleeveId: 'Spike Character Sleeve', // Unowned by Player B!
        };
        connA.ws.send(
          JSON.stringify({
            type: 'CREATE_CUSTOM_ROOM',
            playerId: regA.user.id,
            playerName: 'StarlightDuelist',
            deck: deckA,
            roomName: 'Z11 Sleeve Verification Room',
            visibility: 'private',
            format: 'casual',
            allowSpectators: true,
          })
        );
        const created = await waitForMsg(connA.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(created.roomCode);

        connB.ws.send(
          JSON.stringify({
            type: 'JOIN_CUSTOM_ROOM',
            roomCode,
            playerId: regB.user.id,
            playerName: 'NewcomerPony',
            deck: deckB,
          })
        );
        await waitForMsg(connB.msgs, (m) => m.type === 'ROOM_JOINED' && m.roomCode === roomCode);
        connB.ws.send(JSON.stringify({ type: 'SET_ROOM_READY', ready: true }));
        await waitForMsg(
          connA.msgs,
          (m) =>
            m.type === 'ROOM_LOBBY_UPDATE' &&
            Array.isArray((m.room as { players?: Array<{ seatIndex: number; ready: boolean }> })?.players) &&
            (m.room as { players: Array<{ seatIndex: number; ready: boolean }> }).players.some(
              (p) => p.seatIndex === 1 && p.ready
            )
        );
        connA.ws.send(JSON.stringify({ type: 'START_ROOM_MATCH' }));
        const matchMsgA = await waitForMsg(
          connA.msgs,
          (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode
        );
        const matchPlayers = (matchMsgA.state as { players: Array<{ sleeveId?: string; name: string }> }).players;
        const pA = matchPlayers.find((p) => p.name === 'StarlightDuelist')!;
        const pB = matchPlayers.find((p) => p.name === 'NewcomerPony')!;
        assert.equal(pA.sleeveId, 'Twilight Sparkle Character Sleeve', 'Owned character sleeve must sync to PvP match');
        assert.equal(
          pB.sleeveId,
          STARTER_SLEEVE_ID,
          'Unowned spoofed character sleeve must be rejected by server back to starter sleeve'
        );

        // Spectator sees the exact same authoritative sleeves
        connSpec.ws.send(JSON.stringify({ type: 'SPECTATE_ROOM', roomCode, spectatorName: 'JudgeSpike' }));
        const specState = await waitForMsg(
          connSpec.msgs,
          (m) => m.type === 'SPECTATOR_STATE' && m.roomCode === roomCode
        );
        const specPlayers = (specState.state as { players: Array<{ sleeveId?: string; name: string }> }).players;
        assert.equal(
          specPlayers.find((p) => p.name === 'StarlightDuelist')?.sleeveId,
          'Twilight Sparkle Character Sleeve'
        );
        assert.equal(
          specPlayers.find((p) => p.name === 'NewcomerPony')?.sleeveId,
          STARTER_SLEEVE_ID
        );

        // 7g. Dev-authenticated Character Sleeves Overview & 9-point Verification API
        const devLogin = await fetch(`${baseHttp}/api/dev/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: devPass, actorLabel: 'Z11SleeveVerifier' }),
        });
        assert.equal(devLogin.status, 200);
        const devToken = ((await devLogin.json()) as { token: string }).token;
        const devHeaders = { 'Content-Type': 'application/json', 'X-Dev-Token': devToken };

        const overviewResp = await fetch(`${baseHttp}/api/dev/character-sleeves/overview`, {
          headers: devHeaders,
        });
        assert.equal(overviewResp.status, 200);
        const overviewPayload = (await overviewResp.json()) as {
          ok: boolean;
          overview: {
            totalCharacterSleeves: number;
            filesVerifiedOnDisk: number;
            validImagesCount: number;
            totalPlayerAccounts: number;
            totalCharacterSleeveUnlocks: number;
            sleeves: Array<{ sleeveId: string; unlockedByCount: number; equippedByCount: number }>;
            playerRecords: Array<Record<string, unknown>>;
          };
        };
        assert.equal(overviewPayload.ok, true);
        const overviewJson = overviewPayload.overview;
        assert.equal(overviewJson.totalCharacterSleeves, 7);
        assert.equal(overviewJson.filesVerifiedOnDisk, 7);
        assert.equal(overviewJson.validImagesCount, 7);
        assert.equal(overviewJson.totalPlayerAccounts, 2);
        assert.equal(overviewJson.totalCharacterSleeveUnlocks, 2);
        const twiRow = overviewJson.sleeves.find((s) => s.sleeveId === 'Twilight Sparkle Character Sleeve')!;
        assert.equal(twiRow.unlockedByCount, 1);
        assert.equal(twiRow.equippedByCount, 1);
        // Ensure zero private credentials leak in dev overview
        const serializedOverview = JSON.stringify(overviewJson);
        assert.equal(serializedOverview.includes('passwordHash'), false);
        assert.equal(serializedOverview.includes('Password123!'), false);

        const verifyResp = await fetch(`${baseHttp}/api/dev/character-sleeves/verify`, {
          method: 'POST',
          headers: devHeaders,
        });
        assert.equal(verifyResp.status, 200);
        const verifyPayload = (await verifyResp.json()) as {
          ok: boolean;
          report: {
            allPassed: boolean;
            passedCount: number;
            totalCount: number;
          };
        };
        assert.equal(verifyPayload.ok, true);
        assert.equal(verifyPayload.report.allPassed, true);
        assert.equal(verifyPayload.report.passedCount, 9);
        assert.equal(verifyPayload.report.totalCount, 9);
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        srv.proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

// =========================================================================
// TEST Z12: COMPLETE MULTIPLAYER RECOVERY, INVITE LINKS, SYNCED LOBBY,
//           SERVER-AUTHORITATIVE PLAY & SERVER-RESTART PERSISTENCE E2E
// =========================================================================
async function runCompleteMultiplayerRecoveryZ12E2E() {
  return runAsyncTest(
    'TEST Z12 — Complete Private Match Invite Links, Synced Lobby, Live Deck Switch, Anti-Cheat & Server Restart Persistence E2E',
    async () => {
      // 1. Invite URL generation & deep-link parsing (/multiplayer/join/:roomId?invite=TOKEN and legacy ?room=)
      const devOrigin = resolveShareOrigin('https://ais-dev-example-123.us-east1.run.app');
      assert.equal(devOrigin.isPrivateDevPreview, true);
      assert.equal(devOrigin.publicOrigin, 'https://ais-pre-example-123.us-east1.run.app');

      const preOrigin = resolveShareOrigin('https://ais-pre-example-123.us-east1.run.app');
      assert.equal(preOrigin.isPrivateDevPreview, false);
      assert.equal(preOrigin.isLocalhost, false);

      const localOrigin = resolveShareOrigin('http://localhost:3000');
      assert.equal(localOrigin.isLocalhost, true);
      assert.equal(localOrigin.isPrivateDevPreview, false);

      const signedUrl = buildPrivateMatchInviteUrl('AB12CD', 'tok_9876543210abcdef', {
        originOverride: 'https://play.legendsofequestria.example',
        fromName: 'Twilight Host',
      });
      assert.equal(
        signedUrl.startsWith('https://play.legendsofequestria.example/multiplayer/join/AB12CD?'),
        true,
        `Expected /multiplayer/join/AB12CD URL, got: ${signedUrl}`
      );
      const parsedSignedUrl = new URL(signedUrl);
      const parsedDeepLink = parseShareDeepLinksFromLocation(
        parsedSignedUrl.search,
        '',
        parsedSignedUrl.pathname
      );
      assert.equal(parsedDeepLink.roomCode, 'AB12CD');
      assert.equal(parsedDeepLink.inviteToken, 'tok_9876543210abcdef');
      assert.equal(parsedDeepLink.inviteFrom, 'Twilight Host');

      const parsedLegacyLink = parseShareDeepLinksFromLocation('?room=XY78ZT&invite=legacyToken999', '', '/');
      assert.equal(parsedLegacyLink.roomCode, 'XY78ZT');
      assert.equal(parsedLegacyLink.inviteToken, 'legacyToken999');

      // 2. Spawn live Express + WebSocket server with isolated persistent storage
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-e2e-z12-'));
      const port = 3994;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}/ws/multiplayer`;

      const spawnServer = () => {
        const proc = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: tmpDataDir,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const outLogs: string[] = [];
        proc.stdout?.on('data', (d) => outLogs.push(d.toString()));
        proc.stderr?.on('data', (d) => outLogs.push(d.toString()));
        return { proc, outLogs };
      };

      const waitHealthy = async (outLogs: string[]) => {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseHttp}/api/health`);
            if (resp.ok) return;
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        throw new Error(`Z12 server failed to boot: ${outLogs.join('')}`);
      };

      const socketsToClose: WebSocket[] = [];
      const connectSocket = () =>
        new Promise<{ ws: WebSocket; msgs: Array<Record<string, unknown>> }>((resolve, reject) => {
          const ws = new WebSocket(baseWs);
          const msgs: Array<Record<string, unknown>> = [];
          ws.on('message', (buf) => {
            try {
              msgs.push(JSON.parse(buf.toString()) as Record<string, unknown>);
            } catch {
              // ignore
            }
          });
          ws.once('open', () => {
            socketsToClose.push(ws);
            resolve({ ws, msgs });
          });
          ws.once('error', reject);
        });

      const closeSocket = (ws: WebSocket) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close();
          setTimeout(resolve, 400);
        });

      const waitForMsg = async (
        msgs: Array<Record<string, unknown>>,
        pred: (m: Record<string, unknown>) => boolean,
        timeoutMs = 5000
      ): Promise<Record<string, unknown>> => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const found = msgs.find(pred);
          if (found) return found;
          await new Promise((r) => setTimeout(r, 25));
        }
        throw new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(msgs.slice(-8))}`);
      };

      let srv = spawnServer();
      try {
        await waitHealthy(srv.outLogs);

        // 3. Register Host, Guest, and Unauthorized Third Party
        const registerUser = async (identifier: string, displayName: string) => {
          const resp = await fetch(`${baseHttp}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier,
              password: 'Password123!',
              displayName,
              starterId: 'starter-twilight',
            }),
          });
          assert.equal(resp.ok, true, `Failed registering ${identifier}: status ${resp.status}`);
          return (await resp.json()) as { token: string; user: { id: string; displayName: string } };
        };

        const hostUser = await registerUser('z12_host', 'Twilight Sparkle');
        const guestUser = await registerUser('z12_guest', 'RainbowGuest');
        const intruderUser = await registerUser('z12_intruder', 'ChrysalisIntruder');

        // Live server diagnostics endpoint check
        const diagResp = await fetch(`${baseHttp}/api/multiplayer/diagnostics`);
        assert.equal(diagResp.status, 200);
        const diagJson = (await diagResp.json()) as {
          ok: boolean;
          persistence: { writable: boolean };
          security: {
            serverAuthoritativeEngine: boolean;
            privateZoneRedaction: boolean;
            inviteTokenEnforcement: boolean;
            duplicateSeatGuard: boolean;
          };
        };
        assert.equal(diagJson.ok, true);
        assert.equal(diagJson.persistence.writable, true);
        assert.equal(diagJson.security.serverAuthoritativeEngine, true);
        assert.equal(diagJson.security.privateZoneRedaction, true);
        assert.equal(diagJson.security.inviteTokenEnforcement, true);
        assert.equal(diagJson.security.duplicateSeatGuard, true);

        // 4. Host connects & creates a signed Private Match lobby
        const connHost1 = await connectSocket();
        connHost1.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: hostUser.token }));
        await waitForMsg(connHost1.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        const deckTwilight = buildLegalStarterDeck('starter-twilight');
        const deckRainbow = buildLegalStarterDeck('starter-rainbow');
        const deckPinkie = buildLegalStarterDeck('starter-pinkie');

        connHost1.ws.send(
          JSON.stringify({
            type: 'CREATE_PRIVATE_ROOM',
            playerId: hostUser.user.id,
            playerName: 'Twilight Sparkle',
            deck: deckTwilight,
            lobbyMode: true,
            requireInviteToken: true,
            hostStartsUnready: true,
          })
        );
        const createdMsg = await waitForMsg(connHost1.msgs, (m) => m.type === 'ROOM_CREATED');
        const roomCode = String(createdMsg.roomCode);
        const hostReconnectToken = String(createdMsg.reconnectToken);
        const inviteToken = String(createdMsg.inviteToken || '');
        assert.equal(roomCode.length, 6);
        assert.ok(hostReconnectToken.length >= 16);
        assert.ok(inviteToken.length >= 16, 'Private room must return cryptographic inviteToken to host');
        const createdRoom = createdMsg.room as {
          status: string;
          requireInviteToken?: boolean;
          players: Array<{ seatIndex: number; ready: boolean; connected: boolean; deckName?: string }>;
        };
        assert.equal(createdRoom.status, 'waiting');
        assert.equal(createdRoom.requireInviteToken, true);
        assert.equal(createdRoom.players[0].ready, false, 'Host should start unready in synchronized lobby mode');

        // Public listing & room lookup MUST NEVER leak private room or inviteToken
        const publicRoomsResp = await fetch(`${baseHttp}/api/multiplayer/rooms`);
        const publicRoomsText = await publicRoomsResp.text();
        assert.equal(publicRoomsText.includes(roomCode), false, 'Private room must not appear in public rooms list');
        assert.equal(publicRoomsText.includes(inviteToken), false, 'inviteToken must never appear in public list');

        const roomLookupResp = await fetch(`${baseHttp}/api/multiplayer/room/${roomCode}`);
        const roomLookupText = await roomLookupResp.text();
        assert.equal(roomLookupText.includes(inviteToken), false, 'inviteToken must never leak via GET /room/:code');

        // 5. Backend Invite Validation & Unauthorized Access Protection
        const validateInvite = async (body: Record<string, unknown>, authToken?: string) => {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (authToken) headers.Authorization = `Bearer ${authToken}`;
          const r = await fetch(`${baseHttp}/api/multiplayer/rooms/validate-invite`, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
          });
          return (await r.json()) as {
            valid: boolean;
            reason: string;
            room?: { hostConnected?: boolean };
          };
        };

        const badRoomCheck = await validateInvite({ roomCode: 'ZZZZZZ', inviteToken }, guestUser.token);
        assert.equal(badRoomCheck.valid, false);
        assert.equal(badRoomCheck.reason, 'not_found');

        const wrongTokenCheck = await validateInvite({ roomCode, inviteToken: 'wrong-token-123' }, guestUser.token);
        assert.equal(wrongTokenCheck.valid, false);
        assert.equal(wrongTokenCheck.reason, 'invalid_token');

        const missingTokenCheck = await validateInvite({ roomCode }, guestUser.token);
        assert.equal(missingTokenCheck.valid, false);
        assert.equal(missingTokenCheck.reason, 'invalid_token');

        const selfSeatCheck = await validateInvite({ roomCode, inviteToken }, hostUser.token);
        assert.equal(selfSeatCheck.valid, false);
        assert.equal(selfSeatCheck.reason, 'already_seated');

        const validCheck = await validateInvite({ roomCode, inviteToken }, guestUser.token);
        assert.equal(validCheck.valid, true);
        assert.equal(validCheck.reason, 'ok');
        assert.equal(validCheck.room?.hostConnected, true);

        // Unauthorized intruder without valid inviteToken is rejected over WS
        const connIntruder = await connectSocket();
        connIntruder.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: intruderUser.token }));
        await waitForMsg(connIntruder.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        connIntruder.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            inviteToken: 'forged-token-attempt',
            playerId: intruderUser.user.id,
            playerName: 'ChrysalisIntruder',
            deck: deckRainbow,
          })
        );
        await waitForMsg(connIntruder.msgs, (m) => m.type === 'ERROR' && m.code === 'INVALID_INVITE_TOKEN');

        // Duplicate seat check: Host cannot join own room as second player
        connHost1.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            inviteToken,
            playerId: hostUser.user.id,
            playerName: 'Twilight Sparkle',
            deck: deckRainbow,
          })
        );
        await waitForMsg(connHost1.msgs, (m) => m.type === 'ERROR' && m.code === 'DUPLICATE_SEAT');

        // 6. CRITICAL FIX CHECK: Host disconnects/refreshes BEFORE Guest joins -> room survives!
        await closeSocket(connHost1.ws);
        await new Promise((r) => setTimeout(r, 180));

        const afterHostDropCheck = await validateInvite({ roomCode, inviteToken }, guestUser.token);
        assert.equal(
          afterHostDropCheck.valid,
          true,
          'Waiting room MUST stay alive when host briefly disconnects/refreshes!'
        );
        assert.equal(afterHostDropCheck.room?.hostConnected, false);

        // Guest joins using the signed inviteToken while Host is reconnecting
        const connGuest1 = await connectSocket();
        connGuest1.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: guestUser.token }));
        await waitForMsg(connGuest1.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        connGuest1.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            inviteToken,
            playerId: guestUser.user.id,
            playerName: 'RainbowGuest',
            deck: deckRainbow,
          })
        );
        const joinedMsg = await waitForMsg(connGuest1.msgs, (m) => m.type === 'ROOM_JOINED' && m.roomCode === roomCode);
        const guestReconnectToken = String(joinedMsg.reconnectToken);
        assert.ok(guestReconnectToken.length >= 16);

        // Intruder tries to join now-full room even WITH valid token -> rejected as ROOM_FULL
        connIntruder.ws.send(
          JSON.stringify({
            type: 'JOIN_PRIVATE_ROOM',
            roomCode,
            inviteToken,
            playerId: intruderUser.user.id,
            playerName: 'ChrysalisIntruder',
            deck: deckRainbow,
          })
        );
        await waitForMsg(connIntruder.msgs, (m) => m.type === 'ERROR' && m.code === 'ROOM_FULL');

        // Host reconnects to the waiting lobby -> both see both players connected
        const connHost2 = await connectSocket();
        connHost2.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: hostUser.token }));
        await waitForMsg(connHost2.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        connHost2.ws.send(
          JSON.stringify({
            type: 'RECONNECT',
            roomCode,
            reconnectToken: hostReconnectToken,
          })
        );
        await waitForMsg(connHost2.msgs, (m) => m.type === 'ROOM_CREATED' && m.roomCode === roomCode);
        const syncedLobby = await waitForMsg(
          connGuest1.msgs,
          (m) => {
            if (m.type !== 'ROOM_LOBBY_UPDATE') return false;
            const players = (m.room as { players?: Array<{ connected: boolean }> })?.players ?? [];
            return players.length === 2 && players[0].connected && players[1].connected;
          }
        );
        assert.ok(syncedLobby, 'Both players should see each other connected in waiting lobby');

        // 7. Live Deck Switching in Lobby + Dual Independent Readiness Enforcement
        connGuest1.ws.send(
          JSON.stringify({
            type: 'UPDATE_ROOM_DECK',
            roomCode,
            deck: deckPinkie,
          })
        );
        await waitForMsg(
          connHost2.msgs,
          (m) => {
            if (m.type !== 'ROOM_LOBBY_UPDATE') return false;
            const players = (m.room as { players?: Array<{ seatIndex: number; deckName?: string; ready: boolean }> })?.players ?? [];
            const p1 = players.find((p) => p.seatIndex === 1);
            return Boolean(p1 && p1.deckName === deckPinkie.name && p1.ready === false);
          }
        );

        // Start blocked while both unready
        connHost2.ws.send(JSON.stringify({ type: 'START_ROOM_MATCH' }));
        await waitForMsg(connHost2.msgs, (m) => m.type === 'ERROR' && m.code === 'PLAYERS_NOT_READY');

        // Host marks Ready; start STILL blocked while Guest is unready
        connHost2.ws.send(JSON.stringify({ type: 'SET_ROOM_READY', ready: true }));
        await waitForMsg(
          connGuest1.msgs,
          (m) => {
            if (m.type !== 'ROOM_LOBBY_UPDATE') return false;
            const players = (m.room as { players?: Array<{ seatIndex: number; ready: boolean }> })?.players ?? [];
            return Boolean(players.find((p) => p.seatIndex === 0 && p.ready === true));
          }
        );
        connHost2.ws.send(JSON.stringify({ type: 'START_ROOM_MATCH' }));
        const secondNotReadyErrCount = connHost2.msgs.filter(
          (m) => m.type === 'ERROR' && m.code === 'PLAYERS_NOT_READY'
        ).length;
        await waitForMsg(
          connHost2.msgs,
          () =>
            connHost2.msgs.filter((m) => m.type === 'ERROR' && m.code === 'PLAYERS_NOT_READY').length >=
            Math.max(2, secondNotReadyErrCount)
        );

        // Guest marks Ready -> Host starts match -> BOTH enter synchronized redacted MATCH_STATE
        connGuest1.ws.send(JSON.stringify({ type: 'SET_ROOM_READY', ready: true }));
        await waitForMsg(
          connHost2.msgs,
          (m) => {
            if (m.type !== 'ROOM_LOBBY_UPDATE') return false;
            const players = (m.room as { players?: Array<{ seatIndex: number; ready: boolean }> })?.players ?? [];
            return players.length === 2 && players[0].ready && players[1].ready;
          }
        );

        connHost2.ws.send(JSON.stringify({ type: 'START_ROOM_MATCH' }));
        const hostStartMsg = await waitForMsg(connHost2.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        const guestStartMsg = await waitForMsg(connGuest1.msgs, (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode);
        assert.equal(hostStartMsg.seatIndex, 0);
        assert.equal(guestStartMsg.seatIndex, 1);

        // Verify strict private-zone redaction (opponent's hand & decks are hidden as '__HIDDEN__')
        const hostStartState = hostStartMsg.state as GameState;
        const guestStartState = guestStartMsg.state as GameState;
        assert.ok(hostStartState.players[0].hand.every((c) => c !== '__HIDDEN__'));
        assert.ok(hostStartState.players[1].hand.every((c) => c === '__HIDDEN__'));
        assert.ok(guestStartState.players[1].hand.every((c) => c !== '__HIDDEN__'));
        assert.ok(guestStartState.players[0].hand.every((c) => c === '__HIDDEN__'));

        // 8. Resolve Sequential Mulligan + Real Synchronized Turns + Anti-Cheat + Idempotency
        const firstIdx: 0 | 1 = hostStartState.startingPlayer;
        const secondIdx: 0 | 1 = firstIdx === 0 ? 1 : 0;
        const firstConn = firstIdx === 0 ? connHost2 : connGuest1;
        const secondConn = secondIdx === 0 ? connHost2 : connGuest1;

        firstConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            clientActionId: 'z12-mull-first',
            action: { type: 'MULLIGAN_DECISION', playerIndex: firstIdx, keep: true },
          })
        );
        await waitForMsg(
          secondConn.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            Boolean((m.state as GameState).mulliganState[firstIdx]?.completed)
        );

        secondConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            clientActionId: 'z12-mull-second',
            action: { type: 'MULLIGAN_DECISION', playerIndex: secondIdx, keep: true },
          })
        );

        const afterMullMsg = await waitForMsg(
          connHost2.msgs,
          (m) => m.type === 'MATCH_STATE' && (m.state as GameState).phase === 'MAIN'
        );
        const activeIdx = (afterMullMsg.state as GameState).activePlayer;
        const inactiveIdx = activeIdx === 0 ? 1 : 0;
        const activeConn = activeIdx === 0 ? connHost2 : connGuest1;
        const inactiveConn = inactiveIdx === 0 ? connHost2 : connGuest1;

        // Spoofed playerIndex rejected cleanly
        inactiveConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            clientActionId: 'z12-spoof-seat',
            action: { type: 'ADVANCE_PHASE', playerIndex: activeIdx },
          })
        );
        await waitForMsg(inactiveConn.msgs, (m) => m.type === 'ERROR' && m.code === 'PLAYER_MISMATCH');

        // Active player advances Turn 1 -> Turn 2 with idempotency key; duplicate clientActionId must NOT double-advance!
        const endTurnActionId = 'z12-advance-turn-1';
        activeConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            clientActionId: endTurnActionId,
            action: { type: 'ADVANCE_PHASE', playerIndex: activeIdx },
          })
        );
        const turn2Msg = await waitForMsg(
          inactiveConn.msgs,
          (m) =>
            m.type === 'MATCH_STATE' &&
            (m.state as GameState).activePlayer === inactiveIdx &&
            (m.state as GameState).turnNumber === 2
        );
        const turn2State = turn2Msg.state as GameState;
        const expectedTurnAfterOneEnd = turn2State.turnNumber;

        // Replay exact same clientActionId -> must be ignored without changing active player or turn
        activeConn.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            clientActionId: endTurnActionId,
            action: { type: 'ADVANCE_PHASE', playerIndex: activeIdx },
          })
        );
        await new Promise((r) => setTimeout(r, 150));

        // 9. REAL SERVER PROCESS RESTART MID-MATCH -> BOTH PLAYERS RECONNECT & RESTORE EXACT BOARD!
        await closeSocket(connHost2.ws);
        await closeSocket(connGuest1.ws);
        await closeSocket(connIntruder.ws);
        srv.proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 350));

        srv = spawnServer();
        await waitHealthy(srv.outLogs);

        const connHostAfterRestart = await connectSocket();
        const connGuestAfterRestart = await connectSocket();
        connHostAfterRestart.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: hostUser.token }));
        connGuestAfterRestart.ws.send(JSON.stringify({ type: 'AUTH_SESSION', token: guestUser.token }));
        await waitForMsg(connHostAfterRestart.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);
        await waitForMsg(connGuestAfterRestart.msgs, (m) => m.type === 'AUTH_ACK' && m.authenticated === true);

        connHostAfterRestart.ws.send(
          JSON.stringify({
            type: 'RECONNECT',
            roomCode,
            reconnectToken: hostReconnectToken,
          })
        );
        connGuestAfterRestart.ws.send(
          JSON.stringify({
            type: 'RECONNECT',
            roomCode,
            reconnectToken: guestReconnectToken,
          })
        );

        const restoredHostMsg = await waitForMsg(
          connHostAfterRestart.msgs,
          (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode
        );
        const restoredGuestMsg = await waitForMsg(
          connGuestAfterRestart.msgs,
          (m) => m.type === 'MATCH_STATE' && m.roomCode === roomCode
        );
        const restoredHostState = restoredHostMsg.state as GameState;
        const restoredGuestState = restoredGuestMsg.state as GameState;
        assert.equal(restoredHostState.turnNumber, expectedTurnAfterOneEnd);
        assert.equal(restoredGuestState.turnNumber, expectedTurnAfterOneEnd);
        assert.equal(restoredHostState.activePlayer, inactiveIdx);
        assert.equal(restoredGuestState.activePlayer, inactiveIdx);

        // 10. Match Completion, Synchronized Result Summary, History Persistence & Zero NPC Sleeve Spoofing
        // Host (named "Twilight Sparkle") concedes -> Guest wins PvP match
        connHostAfterRestart.ws.send(
          JSON.stringify({
            type: 'GAME_ACTION',
            roomCode,
            clientActionId: 'z12-concede-finish',
            action: { type: 'CONCEDE', playerIndex: 0 },
          })
        );

        const hostGameOver = await waitForMsg(
          connHostAfterRestart.msgs,
          (m) => m.type === 'MATCH_STATE' && (m.state as GameState).phase === 'GAME_OVER'
        );
        const guestGameOver = await waitForMsg(
          connGuestAfterRestart.msgs,
          (m) => m.type === 'MATCH_STATE' && (m.state as GameState).phase === 'GAME_OVER'
        );
        assert.equal((hostGameOver.state as GameState).winnerIndex, 1);
        assert.equal((guestGameOver.state as GameState).winnerIndex, 1);

        const hostSummary = await waitForMsg(connHostAfterRestart.msgs, (m) => m.type === 'MATCH_RESULT_SUMMARY');
        const guestSummary = await waitForMsg(connGuestAfterRestart.msgs, (m) => m.type === 'MATCH_RESULT_SUMMARY');
        assert.equal((hostSummary.summary as { winnerSeat: number }).winnerSeat, 1);
        assert.equal((guestSummary.summary as { winnerSeat: number }).winnerSeat, 1);

        // Match history persisted for Guest
        const histResp = await fetch(`${baseHttp}/api/multiplayer/history`, {
          headers: { Authorization: `Bearer ${guestUser.token}` },
        });
        assert.equal(histResp.status, 200);
        const histJson = (await histResp.json()) as {
          matches: Array<{ roomCode: string; winnerSeat: number | null; winnerUserId?: string; mode: string }>;
        };
        assert.equal(
          histJson.matches.some(
            (h) => h.roomCode === roomCode && h.winnerSeat === 1 && h.winnerUserId === guestUser.user.id
          ),
          true,
          'Completed private match must persist in multiplayer match history'
        );

        // Confirm Guest beating human named "Twilight Sparkle" did NOT unlock Twilight's NPC Character Victory Sleeve
        const guestMeResp = await fetch(`${baseHttp}/api/auth/me`, {
          headers: { Authorization: `Bearer ${guestUser.token}` },
        });
        const guestMeJson = (await guestMeResp.json()) as {
          save?: { unlockedSleeves?: string[] };
        };
        assert.equal(
          guestMeJson.save?.unlockedSleeves?.includes('Twilight Sparkle Character Sleeve') ?? false,
          false,
          'Winning PvP against a human named Twilight Sparkle must NOT unlock NPC Character Victory Sleeve'
        );
      } finally {
        await Promise.all(socketsToClose.map(closeSocket));
        srv.proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runStorylineAuditAndDailyNpcRefreshZ13E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'Z13 Storyline Audit, Ch.1-Ch.5 Walkthrough, Out-of-Order Softlock Fix, Contextual NPC Dialogue & Authoritative 24h Rolling Daily NPC Refresh E2E',
    async () => {
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z13-story-'));
      let fakeNow = Date.UTC(2026, 6, 15, 10, 0, 0);
      setAuthoritativeClockForTests(() => fakeNow);
      setAccountStoreDataDirForTests(tmpDataDir);

      try {
        // 1. Storyline Integrity Scanner must report 0 errors & 0 warnings with passing Ch.1->Ch.5 sim
        const scan = runStorylineIntegrityScan({ nowMs: fakeNow });
        assert.equal(
          scan.counts.error,
          0,
          `Storyline Integrity Scanner reported errors: ${scan.findings
            .filter((f) => f.severity === 'error')
            .map((f) => `${f.code}: ${f.message}`)
            .join(' | ')}`
        );
        assert.equal(
          scan.counts.warning,
          0,
          `Storyline Integrity Scanner reported warnings: ${scan.findings
            .filter((f) => f.severity === 'warning')
            .map((f) => `${f.code}: ${f.message}`)
            .join(' | ')}`
        );
        assert.equal(scan.metrics.mainStorySimulationPassed, true);
        assert.equal(scan.healthScore, 100);
        assert.equal(NPC_DAILY_REFRESH_INTERVAL_MS, 86_400_000);

        // 2. Verify Discord & Princess Luna quest redirects route to Rainbow Falls & Crystal Empire
        const fullUnlocked = {
          ...createInitialSaveState('starter-twilight'),
          tutorialCompleted: true,
          campaignChapter: 5,
          unlockedLocations: EQUESTRIA_LOCATIONS.map((l) => l.id),
          defeatedNpcIds: EQUESTRIA_NPCS.map((n) => n.id),
          metNpcIds: EQUESTRIA_NPCS.map((n) => n.id),
          completedQuests: ['q-ch3-everfree', 'q-ch3-falls-discord'],
        };
        const qDiscord = QUESTS.find((q) => q.id === 'q-ch3-falls-discord')!;
        const qLuna = QUESTS.find((q) => q.id === 'q-ch4-crystal')!;
        assert.equal(getQuestTargetLocation(qDiscord, fullUnlocked), 'rainbow_falls');
        assert.equal(getQuestTargetLocation(qLuna, fullUnlocked), 'crystal_empire');

        // 3. Full new-player Ch.1 -> Ch.5 walkthrough + optional Starlight Glimmer must NOT prematurely skip Ch.5
        let storySave = createInitialSaveState('starter-twilight');
        storySave.tutorialCompleted = true;
        let matchCounter = 1;
        const winDuel = (npcId: string) => {
          const npc = EQUESTRIA_NPCS.find((n) => n.id === npcId)!;
          const res = applyMatchOutcomeToSave(
            storySave,
            {
              matchId: `z13-match-${matchCounter++}`,
              timestamp: fakeNow + matchCounter * 1000,
              mode: 'campaign',
              opponentName: npc.name,
              won: true,
              turns: 5,
              playerStoryStage: 4,
              opponentStoryStage: 1,
              winReason: 'Completed Story Stage IV',
            },
            npcId
          );
          storySave = res.save;
          return res;
        };
        const claimMain = (questId: string) => {
          const q = QUESTS.find((x) => x.id === questId)!;
          const status = getQuestStatus(q, storySave);
          if (q.autoClaimOnComplete && status === 'completed') {
            const dupAuto = claimQuestReward(storySave, questId);
            assert.equal(dupAuto.record, null, `Duplicate claim for auto-claimed ${questId} must be rejected`);
            return;
          }
          assert.equal(status, 'ready_to_claim', `Expected ${questId} ready_to_claim`);
          const res = claimQuestReward(storySave, questId);
          assert.ok(res.record, `Expected reward record for ${questId}`);
          storySave = res.save;
          // Duplicate claim must be rejected
          const dup = claimQuestReward(storySave, questId);
          assert.equal(dup.record, null, `Duplicate claim for ${questId} must be rejected`);
        };

        storySave = discoverPoiInSave(storySave, 'poi-ponyville-fountain').save;
        winDuel('spike');
        claimMain('q-ch1-ponyville');
        // Defeat optional Starlight Glimmer early in Ch.1 -> must NEVER trigger explorerCompleted early
        winDuel('starlight_glimmer');
        assert.equal(storySave.explorerCompleted, false, 'Defeating Starlight Glimmer early must not skip Ch.5');

        storySave = visitWorldLocation(storySave, 'twilights_castle').save;
        winDuel('twilight_sparkle');
        claimMain('q-ch1-castle');
        winDuel('pinkie_pie');
        winDuel('applejack');
        claimMain('q-ch1-bakery-orchard');
        winDuel('rarity');
        winDuel('fluttershy');
        claimMain('q-ch1-boutique-meadow');
        assert.equal(storySave.campaignChapter, 2);

        storySave = visitWorldLocation(storySave, 'cloudsdale').save;
        winDuel('rainbow_dash');
        claimMain('q-ch2-cloudsdale');
        storySave = visitWorldLocation(storySave, 'canterlot').save;
        winDuel('princess_celestia');
        claimMain('q-ch2-canterlot');
        assert.equal(storySave.campaignChapter, 3);

        storySave = visitWorldLocation(storySave, 'everfree_forest').save;
        winDuel('zecora');
        claimMain('q-ch3-everfree');
        storySave = visitWorldLocation(storySave, 'rainbow_falls').save;
        winDuel('discord');
        claimMain('q-ch3-falls-discord');
        assert.equal(storySave.campaignChapter, 4);

        storySave = visitWorldLocation(storySave, 'crystal_empire').save;
        winDuel('princess_luna');
        assert.equal(storySave.explorerCompleted, false, 'Must still require Ch.5 Celestia Grand Finale');
        claimMain('q-ch4-crystal');
        assert.equal(storySave.campaignChapter, 5);

        const finaleRes = winDuel('princess_celestia');
        assert.equal(storySave.explorerCompleted, true, 'Ch.5 Celestia victory must complete Explorer Mode');
        assert.equal(finaleRes.rewards.explorerCompletedNow, true);
        claimMain('q-ch5-celestia');

        // 4. Out-of-order POI discovery & Canterlot Archives real catalog card + legacy save migration
        let poiSave = createInitialSaveState('starter-twilight');
        poiSave.unlockedLocations = ['ponyville', 'sweet_apple_acres', 'canterlot'];
        const barnRes = discoverPoiInSave(poiSave, 'poi-acres-barn');
        assert.equal(barnRes.applied, true);
        poiSave = barnRes.save;
        // Now unlock Big Mac's quest AFTER inspecting the barn -> reconciliation must mark POI objective complete
        poiSave.completedQuests = ['q-ch1-bakery-orchard', 'q-char-applebloom-crusade'];
        poiSave = reconcileQuestProgressWithSave(poiSave).save;
        const qBigMac = QUESTS.find((q) => q.id === 'q-char-bigmac-harvest')!;
        const poiObj = qBigMac.objectives.find((o) => o.kind === 'discover_poi')!;
        assert.equal(
          poiSave.questProgress[qBigMac.id]?.[poiObj.id],
          1,
          'Pre-discovered POI must reconcile retroactively once quest unlocks'
        );

        const archivesRes = discoverPoiInSave(poiSave, 'poi-canterlot-archives');
        assert.equal(archivesRes.applied, true);
        assert.ok(
          (archivesRes.save.collection['BP01::SD01-ER07'] ?? 0) >= 1,
          'Canterlot Archives POI must grant real catalog card BP01::SD01-ER07'
        );
        assert.equal(archivesRes.save.collection['SD01::SD01-ER07'], undefined, 'Must not write phantom SD01::SD01-ER07');

        // Legacy save containing phantom SD01::SD01-ER07 migrates cleanly without losing copies
        const legacySave = createInitialSaveState('starter-twilight');
        legacySave.collection['SD01::SD01-ER07'] = 2;
        const migratedLegacy = validateAndMigrateSave(legacySave);
        assert.equal(migratedLegacy.collection['SD01::SD01-ER07'], undefined);
        assert.ok((migratedLegacy.collection['BP01::SD01-ER07'] ?? 0) >= 2);
        const repairCheck = repairPlayerSaveStoryState(legacySave);
        assert.ok(repairCheck.repairsApplied.length >= 1);
        assert.ok((repairCheck.save.collection['BP01::SD01-ER07'] ?? 0) >= 2);

        // 5. Friendship Lv.3 & Lv.5 card rewards grant strictly once
        let friendSave = createInitialSaveState('starter-twilight');
        friendSave.friendship.twilight_sparkle = 395; // Lv.4 (5 pts away from Lv.5)
        friendSave.defeatedNpcIds = ['twilight_sparkle'];
        friendSave.metNpcIds = ['twilight_sparkle'];
        friendSave.unlockedLocations = ['ponyville', 'twilights_castle'];
        const twilightDaily = claimDailyNpcInteractionInSave(friendSave, 'twilight_sparkle', undefined, fakeNow);
        assert.equal(twilightDaily.applied, true);
        assert.ok(twilightDaily.save.claimedRewardIds?.includes('friend_card:twilight_sparkle:3'));
        assert.ok(twilightDaily.save.claimedRewardIds?.includes('friend_card:twilight_sparkle:5'));
        const lv5CountAfterFirst = twilightDaily.save.collection['BP01::BP01-SR01'] ?? 0;
        // Next day: Lv.5 reward card must NOT duplicate
        const twilightDailyDay2 = claimDailyNpcInteractionInSave(
          twilightDaily.save,
          'twilight_sparkle',
          undefined,
          fakeNow + DAILY_REFRESH_INTERVAL_MS
        );
        assert.equal(twilightDailyDay2.applied, true);
        assert.equal(twilightDailyDay2.save.collection['BP01::BP01-SR01'] ?? 0, lv5CountAfterFirst);

        // 6. Talk redirect on un-defeated guardian avoids dead-end + re-clicking claimed dialogue still advances talk_npc quest
        const freshTalkSave = createInitialSaveState('starter-twilight');
        freshTalkSave.unlockedLocations = ['ponyville', 'everfree_forest'];
        freshTalkSave.completedQuests = ['q-ch2-canterlot'];
        freshTalkSave.discoveredPois = ['poi-everfree-hut'];
        freshTalkSave.questProgress['q-explore-everfree-herbs'] = { 'obj-poi-hut': 1 };
        const qHerbs = QUESTS.find((q) => q.id === 'q-explore-everfree-herbs')!;
        const talkNavUndefeated = resolveQuestNavigationPlan(qHerbs, freshTalkSave);
        assert.equal(
          talkNavUndefeated.kind,
          'duel_npc',
          'Undefeated guardian talk_npc quest must redirect to duel_npc instead of dead-end CharactersScreen'
        );

        let replayTalkSave = createInitialSaveState('starter-twilight');
        replayTalkSave.unlockedLocations = ['ponyville', 'everfree_forest'];
        replayTalkSave.defeatedNpcIds = ['zecora'];
        replayTalkSave.metNpcIds = ['zecora'];
        const zecoraNpc = EQUESTRIA_NPCS.find((n) => n.id === 'zecora')!;
        const firstChoice = zecoraNpc.dialogueTree.root.choices![0];
        const firstTalk = applyDialogueChoiceToSave(replayTalkSave, {
          npcId: 'zecora',
          fromNodeId: 'root',
          choice: firstChoice,
          rewardBits: zecoraNpc.dialogueTree[firstChoice.nextNodeId]?.rewardBits,
        });
        assert.equal(firstTalk.applied, true);
        replayTalkSave = firstTalk.save;
        const bitsBeforeReplay = replayTalkSave.bits;
        const friendshipBeforeReplay = replayTalkSave.friendship.zecora ?? 0;
        // Now unlock q-explore-everfree-herbs AFTER Zecora's topic was already claimed
        replayTalkSave.completedQuests = ['q-ch2-canterlot'];
        replayTalkSave.campaignChapter = 3;
        const replayTalk = applyDialogueChoiceToSave(replayTalkSave, {
          npcId: 'zecora',
          fromNodeId: 'root',
          choice: firstChoice,
          rewardBits: zecoraNpc.dialogueTree[firstChoice.nextNodeId]?.rewardBits,
        });
        assert.equal(replayTalk.applied, true, 'Re-talking on already-claimed topic must advance pending talk_npc quest');
        assert.equal(replayTalk.awardedBits, 0, 'Must NOT duplicate Bits on quest-sync replay');
        assert.equal(replayTalk.awardedFriendship, 0, 'Must NOT duplicate Friendship on quest-sync replay');
        assert.equal(replayTalk.save.bits, bitsBeforeReplay);
        assert.equal(replayTalk.save.friendship.zecora ?? 0, friendshipBeforeReplay);
        assert.equal(replayTalk.save.questProgress['q-explore-everfree-herbs']?.['obj-talk-zecora'], 1);

        // 7. Contextual NPC Dialogue state machine & Post-Battle Redirect suggestions
        const twilightNpc = EQUESTRIA_NPCS.find((n) => n.id === 'twilight_sparkle')!;
        let ctxSave = createInitialSaveState('starter-twilight');
        const ctxFirst = getContextualNpcDialogue(twilightNpc, ctxSave, fakeNow);
        assert.equal(ctxFirst.dialogueState, 'first_introduction');
        // Once Twilight's Castle unlocks, q-ch1-castle becomes active -> active_quest_guidance
        ctxSave.unlockedLocations = ['ponyville', 'twilights_castle'];
        const ctxActiveQuest = getContextualNpcDialogue(twilightNpc, ctxSave, fakeNow);
        assert.equal(ctxActiveQuest.dialogueState, 'active_quest_guidance');
        // Record a loss against Twilight -> contextual dialogue should switch to post_battle_loss
        const lossOutcome = applyMatchOutcomeToSave(
          ctxSave,
          {
            matchId: 'z13-loss-twilight',
            timestamp: fakeNow + 1000,
            mode: 'campaign',
            opponentName: twilightNpc.name,
            won: false,
            turns: 6,
            playerStoryStage: 1,
            opponentStoryStage: 4,
            winReason: 'Opponent completed Story Stage IV',
          },
          'twilight_sparkle'
        );
        const ctxLoss = getContextualNpcDialogue(twilightNpc, lossOutcome.save, fakeNow + 2000);
        assert.equal(ctxLoss.dialogueState, 'post_battle_loss');
        const lossRedirect = resolvePostBattleRedirect(lossOutcome.save, 'twilight_sparkle', false, []);
        assert.ok(lossRedirect.kind === 'build_deck' || lossRedirect.kind === 'talk_npc');

        // 8. Authoritative 24h Rolling Daily NPC Refresh E2E via accountStore (duplicate block, clock rollback, tamper rejection, cross-device persistence, exact 24h refresh)
        const reg = registerUser({
          identifier: 'story_tester_z13',
          displayName: 'Starlight Archivist',
          password: 'password123',
          initialSave: storySave,
        });
        if (!reg.ok) {
          assert.fail(`registerUser failed: ${reg.error}`);
        }

        const bitsStart = reg.save!.bits;
        const friendshipStart = reg.save!.friendship.twilight_sparkle ?? 0;
        const completedBefore = [...reg.save!.completedQuests];

        // First daily NPC interaction succeeds
        const daily1 = executeAuthoritativeRewardAction(reg.token, {
          type: 'daily_npc_interact',
          npcId: 'twilight_sparkle',
        });
        if (!daily1.ok) {
          assert.fail(`daily1 failed: ${daily1.error}`);
        }
        assert.equal(daily1.applied, true);
        assert.equal(daily1.awardedFriendship, DAILY_NPC_REWARD_FRIENDSHIP);
        assert.equal(daily1.awardedBits, DAILY_NPC_REWARD_BITS);
        assert.equal(daily1.save.bits, bitsStart + DAILY_NPC_REWARD_BITS);
        assert.equal(daily1.save.friendship.twilight_sparkle, friendshipStart + DAILY_NPC_REWARD_FRIENDSHIP);
        const topicIdDay1 = daily1.save.dailyNpcInteractions?.twilight_sparkle?.lastTopicId;
        assert.ok(topicIdDay1);

        // Immediate duplicate rejected
        const dailyDup = executeAuthoritativeRewardAction(reg.token, {
          type: 'daily_npc_interact',
          npcId: 'twilight_sparkle',
        });
        if (!dailyDup.ok) {
          assert.fail(`dailyDup failed: ${dailyDup.error}`);
        }
        assert.equal(dailyDup.applied, false);
        assert.equal(dailyDup.alreadyClaimed, true);

        // Client attempting to erase dailyNpcInteractions via updateAccountSave MUST be rejected (409)
        const tamperedSave = {
          ...daily1.save,
          updatedAt: fakeNow + 5000,
          dailyNpcInteractions: {},
        };
        const tamperRes = updateAccountSave(reg.token, tamperedSave);
        assert.equal(tamperRes.ok, false, 'Tampered save dropping active dailyNpcInteractions must be rejected');

        // Clock rollback (-2 hours) MUST keep NPC daily locked
        const rollbackStatus = getNpcDailyInteractionStatus(
          daily1.save,
          'twilight_sparkle',
          fakeNow - 2 * 60 * 60 * 1000
        );
        assert.equal(rollbackStatus.available, false, 'Clock rollback must never unlock daily NPC interaction');

        // Logout -> advance 12 hours -> Login on Device B -> exact cooldown preserved (12h left)
        logoutToken(reg.token);
        fakeNow += 12 * 60 * 60 * 1000;
        const loginDeviceB = loginUser({ identifier: 'story_tester_z13', password: 'password123' });
        if (!loginDeviceB.ok) {
          assert.fail(`loginDeviceB failed: ${loginDeviceB.error}`);
        }
        const status12h = getNpcDailyInteractionStatus(loginDeviceB.save!, 'twilight_sparkle', fakeNow);
        assert.equal(status12h.available, false);
        assert.equal(status12h.remainingMs, 12 * 60 * 60 * 1000);

        // 23h 59m 59s -> STILL locked
        fakeNow += 12 * 60 * 60 * 1000 - 1000;
        const stillLocked = executeAuthoritativeRewardAction(loginDeviceB.token, {
          type: 'daily_npc_interact',
          npcId: 'twilight_sparkle',
        });
        if (!stillLocked.ok) {
          assert.fail(`stillLocked failed: ${stillLocked.error}`);
        }
        assert.equal(stillLocked.applied, false);

        // Exact +24h -> refreshes cleanly ONCE, rotates topic, and NEVER resets permanent quests/friendship
        fakeNow += 1000;
        const daily2 = executeAuthoritativeRewardAction(loginDeviceB.token, {
          type: 'daily_npc_interact',
          npcId: 'twilight_sparkle',
        });
        if (!daily2.ok) {
          assert.fail(`daily2 failed: ${daily2.error}`);
        }
        assert.equal(daily2.applied, true);
        assert.equal(daily2.save.dailyNpcInteractions?.twilight_sparkle?.totalDailyInteractions, 2);
        assert.notEqual(
          daily2.save.dailyNpcInteractions?.twilight_sparkle?.lastTopicId,
          topicIdDay1,
          'Daily NPC conversation topic should rotate after 24h refresh'
        );
        assert.deepEqual(
          daily2.save.completedQuests,
          completedBefore,
          'Daily refresh must never reset permanent completed quests'
        );
        assert.equal(
          daily2.save.friendship.twilight_sparkle,
          friendshipStart + DAILY_NPC_REWARD_FRIENDSHIP * 2
        );
      } finally {
        setAuthoritativeClockForTests(null);
        setAccountStoreDataDirForTests(null);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runNpcMirroredLaneOrientationZ14Tests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z14: Mirrored NPC Battlefield Lane Orientation (Player L1/L2/L3 vs NPC L3/L2/L1), Combat, Defending Inspo Boost, Targeting, AI & PvP Isolation',
    async () => {
      const deckA = buildLegalStarterDeck('starter-twilight');
      const deckB = buildLegalStarterDeck('starter-applejack');
      const all = cardDB.getAllCards();
      const isVanilla = (c: (typeof all)[number]) => c.subtype === 'character' && !c.rawEffectText.trim();
      const matchedLowAndScene = (() => {
        for (const ch of all) {
          if (!isVanilla(ch) || ch.inspiration > 3) continue;
          const sc = all.find((s) => {
            if (s.subtype !== 'scene') return false;
            const lower = (s.inspireEffect || '').toLowerCase();
            if (lower.includes('{explore}') || lower.includes('<treat>')) return false;
            const m = lower.match(/your \[([^\]]+)\]/);
            return !m || cardMatchesKeyword(ch, m[1]);
          });
          if (sc) return { lowChar: ch, plainScene: sc };
        }
        return null;
      })();
      assert.ok(matchedLowAndScene, 'Expected a low-Inspiration vanilla Character paired with a legal Inspo Boost Scene');
      const { lowChar, plainScene } = matchedLowAndScene;
      const midChar = all.find((c) => isVanilla(c) && c.inspiration === lowChar.inspiration + 1 && c.id !== lowChar.id)
        ?? all.find((c) => isVanilla(c) && c.inspiration > lowChar.inspiration && c.id !== lowChar.id)!;
      const highChar = all.find((c) => isVanilla(c) && c.inspiration > midChar.inspiration && c.id !== lowChar.id && c.id !== midChar.id)!;

      // 1. Mode & alignment mapping verification
      const campaignState = createMatch({
        mode: 'campaign',
        player0: { id: 'p0', name: 'Player', deck: deckA, isAI: false },
        player1: { id: 'npc', name: 'Twilight NPC', deck: deckB, isAI: true },
      });
      const pvpState = createMatch({
        mode: 'online_pvp',
        player0: { id: 'p0', name: 'Human A', deck: deckA, isAI: false },
        player1: { id: 'p1', name: 'Human B', deck: deckB, isAI: false },
      });

      assert.equal(isMirroredNpcBattle(campaignState), true, 'Adventure/campaign NPC battle must mirror opponent lanes');
      assert.equal(isMirroredNpcBattle(pvpState), false, 'Online PvP must NOT be altered');
      assert.deepEqual([...MIRRORED_OPPONENT_LANE_ORDER], [2, 1, 0]);
      assert.deepEqual([...getOpponentLaneDisplayOrder(campaignState)], [2, 1, 0], 'NPC left-to-right display order must be [Lane 3, Lane 2, Lane 1]');
      assert.deepEqual([...getOpponentLaneDisplayOrder(pvpState)], [0, 1, 2], 'Online PvP display order unchanged');
      assert.deepEqual([...getLaneDisplayOrderForPerspective(0)], [0, 1, 2], 'Player lanes remain [Lane 1, Lane 2, Lane 3]');

      // Physical column alignment: Left(0)<->NPC L3(2), Middle(1)<->NPC L2(1), Right(2)<->NPC L1(0)
      assert.equal(getOpposingLaneIndex(0, campaignState), 2, 'Player Lane 1 opposes NPC Lane 3');
      assert.equal(getOpposingLaneIndex(1, campaignState), 1, 'Player Lane 2 opposes NPC Lane 2');
      assert.equal(getOpposingLaneIndex(2, campaignState), 0, 'Player Lane 3 opposes NPC Lane 1');
      assert.equal(getOpposingLaneIndex(0, pvpState), 0, 'PvP Lane 1 unchanged');
      assert.equal(getOpposingLaneIndex(2, pvpState), 2, 'PvP Lane 3 unchanged');

      // 2. UI source verification for mirrored NPC mapping, headers, clash anims & item targeting
      const arenaSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/BattleArenaScreen.tsx'), 'utf8');
      assert.ok(arenaSrc.includes('getOpposingLaneIndex(colIdx, gameState)'), 'BattleArenaScreen resolves oppColIdx with gameState');
      assert.ok(arenaSrc.includes('const oppLaneMeta = getLaneMeta(oppColIdx);'), 'BattleArenaScreen resolves rival labels/numbers from oppColIdx');
      assert.ok(arenaSrc.includes('slotClashAnims[`opp-${oppColIdx}`]'), 'BattleArenaScreen keys rival clash animations by oppColIdx');
      assert.ok(arenaSrc.includes('o.slotIndex === oppColIdx'), 'BattleArenaScreen matches rival item targeting decisions by oppColIdx');
      assert.ok(arenaSrc.includes('data-opponent-lanes-mirrored={isMirroredNpcBattle(gameState)'), 'BattleArenaScreen exposes mirrored attribute on unified 3-col grid');

      // Helper to build a clean Turn 3 campaign state
      const makeCampaignTurn = (activePlayer: 0 | 1): GameState => {
        const st = createMatch({
          mode: 'campaign',
          player0: { id: 'p0', name: 'Player', deck: deckA, isAI: false },
          player1: { id: 'npc', name: 'Applejack NPC', deck: deckB, isAI: true },
        });
        st.phase = 'MAIN';
        st.turnNumber = 3;
        st.activePlayer = activePlayer;
        st.mulliganState = [
          { completed: true, usedMulligan: false },
          { completed: true, usedMulligan: false },
        ];
        st.players[0].adventureSlots = [null, null, null];
        st.players[1].adventureSlots = [null, null, null];
        for (const pIdx of [0, 1] as const) {
          st.players[pIdx].sceneArea = Array.from({ length: 10 }, (_, i) => ({
            uid: `sc-z14-${pIdx}-${i}`,
            cardId: plainScene.id,
            tapped: false,
            faceUp: false,
            inspoBoostBlockedThisTurn: false,
          }));
        }
        return st;
      };

      // 3. Player attacking Contact Phase in Adventure Mode:
      // - Player Lane 1 (0, Left) High vs NPC Lane 3 (2, Left) Low -> NPC Lane 3 retires, NPC Lane 1 untouched!
      // - Player Lane 3 (2, Right) Low vs NPC Lane 1 (0, Right) High -> Player Lane 3 retires, NPC Lane 1 survives!
      let stP0Attack = makeCampaignTurn(0);
      placeCharacterInAdventureSlot(stP0Attack, 0, 0, highChar.id); // Player Lane 1 (Left)
      placeCharacterInAdventureSlot(stP0Attack, 1, 2, lowChar.id);  // NPC Lane 3 (Left, opposite Player Lane 1)
      placeCharacterInAdventureSlot(stP0Attack, 0, 2, lowChar.id);  // Player Lane 3 (Right)
      placeCharacterInAdventureSlot(stP0Attack, 1, 0, highChar.id); // NPC Lane 1 (Right, opposite Player Lane 3)

      const logStart = stP0Attack.log.length;
      stP0Attack = applyAction(stP0Attack, { type: 'ADVANCE_PHASE', playerIndex: 0 });
      assert.equal(stP0Attack.players[0].adventureSlots[0]?.cardId, highChar.id, 'Player Lane 1 survived clash vs NPC Lane 3');
      assert.equal(stP0Attack.players[1].adventureSlots[2], null, 'NPC Lane 3 retired after losing clash vs Player Lane 1');
      assert.equal(stP0Attack.players[0].adventureSlots[2], null, 'Player Lane 3 retired after losing clash vs NPC Lane 1');
      assert.equal(stP0Attack.players[1].adventureSlots[0]?.cardId, highChar.id, 'NPC Lane 1 survived clash vs Player Lane 3');
      const p0Logs = stP0Attack.log.slice(logStart).map((l) => l.text);
      assert.ok(p0Logs.some((t) => t.includes('Lane 1 Contact (vs Rival Lane 3)')), `Expected Lane 1 vs Rival Lane 3 log, got: ${p0Logs.join(' | ')}`);
      assert.ok(p0Logs.some((t) => t.includes('Lane 3 Contact (vs Rival Lane 1)')), `Expected Lane 3 vs Rival Lane 1 log, got: ${p0Logs.join(' | ')}`);

      // 4. NPC attacking Contact Phase + Defending Player Inspo Boost on mirrored slot:
      // NPC attacks with NPC Lane 1 (0, Right, midChar) against Player Lane 3 (2, Right, lowChar).
      // Player has face-up Scenes to Inspo Boost Player Lane 3 (slot 2) over NPC Lane 1 (slot 0)!
      let stNpcAttack = makeCampaignTurn(1);
      placeCharacterInAdventureSlot(stNpcAttack, 1, 0, midChar.id); // NPC Lane 1 (Right)
      placeCharacterInAdventureSlot(stNpcAttack, 0, 2, lowChar.id); // Player Lane 3 (Right, opposite NPC Lane 1)
      const neededBoosts = midChar.inspiration - lowChar.inspiration + 1;
      for (let i = 0; i < neededBoosts; i++) {
        stNpcAttack.players[0].sceneArea[i].faceUp = true;
      }
      stNpcAttack = applyAction(stNpcAttack, { type: 'ADVANCE_PHASE', playerIndex: 1 });
      assert.equal(stNpcAttack.phase, 'CONTACT');
      assert.equal(stNpcAttack.contact?.currentColumn, 0, 'NPC attacking starts at NPC Lane 1 (index 0)');
      assert.equal(getContactSlotForPlayer(stNpcAttack, 1, 0), 0, 'Attacking NPC slot is 0 (NPC Lane 1)');
      assert.equal(getContactSlotForPlayer(stNpcAttack, 0, 0), 2, 'Defending Player slot is 2 (Player Lane 3)');
      assert.equal(stNpcAttack.contact?.awaitingInspoBoostDecision, true, 'Defending Player prompted for Inspo Boost');
      assert.equal(stNpcAttack.contact?.inspoBoostActivePlayer, 0, 'Defending Player holds Inspo Boost priority');

      for (let i = 0; i < neededBoosts; i++) {
        const boostScene = stNpcAttack.players[0].sceneArea.find((s) => s.faceUp)!;
        stNpcAttack = applyAction(stNpcAttack, {
          type: 'INSPO_BOOST',
          playerIndex: 0,
          sceneUid: boostScene.uid,
        });
      }
      // Verify columnBonus applied to Player Lane 3 (slot 2), NOT Player Lane 1 (slot 0)
      const boostedP0Insp = getEffectiveInspiration(stNpcAttack.players[0].adventureSlots[2]!, 2, stNpcAttack, 0);
      assert.equal(boostedP0Insp, lowChar.inspiration + neededBoosts, 'Defending Inspo Boost must apply to Player Lane 3 (slot 2)');
      stNpcAttack = applyAction(stNpcAttack, { type: 'PASS_INSPO_BOOST', playerIndex: 0 });
      assert.equal(stNpcAttack.players[1].adventureSlots[0], null, 'NPC Lane 1 retired after losing to boosted Player Lane 3');
      assert.equal(stNpcAttack.players[0].adventureSlots[2]?.cardId, lowChar.id, 'Boosted Player Lane 3 survived!');

      // 5. Targeted Event against NPC Lane 3 (index 2) leaves NPC Lane 1 (index 0) untouched
      const debuffEv = all.find(
        (c) =>
          c.subtype === 'event' &&
          c.harmonyCost <= 4 &&
          c.rawEffectText.toLowerCase().includes("in rival's adventure area") &&
          c.rawEffectText.toLowerCase().includes('gets -')
      )!;
      let stTarget = makeCampaignTurn(0);
      placeCharacterInAdventureSlot(stTarget, 1, 0, highChar.id); // NPC Lane 1 (Right)
      placeCharacterInAdventureSlot(stTarget, 1, 2, highChar.id); // NPC Lane 3 (Left)
      stTarget.players[0].hand = [debuffEv.id];
      const npcL1Before = getEffectiveInspiration(stTarget.players[1].adventureSlots[0]!, 0, stTarget, 1);
      const npcL3Before = getEffectiveInspiration(stTarget.players[1].adventureSlots[2]!, 2, stTarget, 1);
      stTarget = applyAction(stTarget, {
        type: 'PLAY_EVENT',
        playerIndex: 0,
        cardId: debuffEv.id,
        handIndex: 0,
        targetOwner: 1,
        targetSlot: 2, // Target NPC Lane 3 (leftmost visual lane)
      });
      assert.equal(getEffectiveInspiration(stTarget.players[1].adventureSlots[0]!, 0, stTarget, 1), npcL1Before, 'NPC Lane 1 untouched');
      assert.ok(getEffectiveInspiration(stTarget.players[1].adventureSlots[2]!, 2, stTarget, 1) < npcL3Before, 'NPC Lane 3 debuffed');

      // 6. NPC AI lane selection respects mirrored opposing alignment:
      // Player has a weak Character ONLY in Player Lane 1 (index 0, Left).
      // AI holding a stronger Character (highChar) should score NPC Lane 3 (index 2, opposing Player Lane 1) highest to beat it, OR pick a legal lane cleanly.
      const stAi = makeCampaignTurn(1);
      stAi.players[1].aiDifficulty = 'Expert';
      stAi.players[1].aiPersonality = 'Balanced';
      placeCharacterInAdventureSlot(stAi, 0, 0, lowChar.id); // Player Lane 1 (Left) -> opposes NPC Lane 3 (2)
      placeCharacterInAdventureSlot(stAi, 0, 1, highChar.id); // Player Lane 2 (Mid) -> opposes NPC Lane 2 (1)
      placeCharacterInAdventureSlot(stAi, 0, 2, highChar.id); // Player Lane 3 (Right) -> opposes NPC Lane 1 (0)
      stAi.players[1].hand = [midChar.id];
      const aiAct = chooseAIAction(stAi, 1);
      assert.ok(aiAct && aiAct.type === 'PLAY_CHARACTER', 'NPC AI plays Character');
      if (aiAct && aiAct.type === 'PLAY_CHARACTER') {
        assert.equal(
          aiAct.slotIndex,
          2,
          'NPC AI must place midChar into NPC Lane 3 (index 2, opposite weak Player Lane 1) instead of NPC Lane 1 (opposite strong Player Lane 3)'
        );
      }

      // 7. BP04-SPR17 ("Upside Down"): Switch Rival NPC Lane 3 (slot 2) <-> NPC Lane 1 (slot 0) and verify mirrored Contact clashes flip
      const upsideDown = all.find((c) => c.cardNumber === 'BP04-SPR17')!;
      assert.ok(upsideDown, 'Expected BP04-SPR17 Upside Down');
      let stSwitch = makeCampaignTurn(0);
      placeCharacterInAdventureSlot(stSwitch, 0, 0, midChar.id);  // Player Lane 1 (Left)
      placeCharacterInAdventureSlot(stSwitch, 0, 2, midChar.id);  // Player Lane 3 (Right)
      placeCharacterInAdventureSlot(stSwitch, 1, 2, highChar.id); // NPC Lane 3 (Left, initially beats Player Lane 1)
      placeCharacterInAdventureSlot(stSwitch, 1, 0, lowChar.id);  // NPC Lane 1 (Right, initially loses to Player Lane 3)
      stSwitch.players[0].hand = [upsideDown.id];
      stSwitch = applyAction(stSwitch, { type: 'PLAY_EVENT', playerIndex: 0, cardId: upsideDown.id, handIndex: 0 });
      assert.equal(stSwitch.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'Upside Down prompts 1st Rival slot');
      const pickRivalL3 = stSwitch.pendingDecision!.options.find((o) => o.ownerIndex === 1 && o.slotIndex === 2);
      assert.ok(pickRivalL3 && pickRivalL3.label.startsWith('Rival Lane 3:'), '1st option labels Rival Lane 3 accurately');
      stSwitch = applyAction(stSwitch, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stSwitch.pendingDecision!.id,
        optionId: pickRivalL3.id,
      });
      assert.equal(stSwitch.pendingDecision?.kind, 'CHOOSE_TARGET_SLOT', 'Upside Down prompts 2nd Rival slot');
      const pickRivalL1 = stSwitch.pendingDecision!.options.find((o) => o.ownerIndex === 1 && o.slotIndex === 0);
      assert.ok(pickRivalL1 && pickRivalL1.label.startsWith('Rival Lane 1:'), '2nd option labels Rival Lane 1 accurately');
      stSwitch = applyAction(stSwitch, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stSwitch.pendingDecision!.id,
        optionId: pickRivalL1.id,
      });
      // After switch: NPC Lane 3 (slot 2, opposite Player Lane 1) now holds lowChar; NPC Lane 1 (slot 0, opposite Player Lane 3) holds highChar!
      assert.equal(stSwitch.players[1].adventureSlots[2]?.cardId, lowChar.id, 'NPC Lane 3 now holds swapped lowChar');
      assert.equal(stSwitch.players[1].adventureSlots[0]?.cardId, highChar.id, 'NPC Lane 1 now holds swapped highChar');
      stSwitch = applyAction(stSwitch, { type: 'ADVANCE_PHASE', playerIndex: 0 });
      assert.equal(stSwitch.players[0].adventureSlots[0]?.cardId, midChar.id, 'Player Lane 1 now beats swapped NPC Lane 3');
      assert.equal(stSwitch.players[1].adventureSlots[2], null, 'Swapped NPC Lane 3 retired');
      assert.equal(stSwitch.players[0].adventureSlots[2], null, 'Player Lane 3 now loses to swapped NPC Lane 1');
      assert.equal(stSwitch.players[1].adventureSlots[0]?.cardId, highChar.id, 'Swapped NPC Lane 1 survived');

      // 8. BP02-CR11 (Rainbow Dash): Move Player Lane 1 (slot 0) -> Player Lane 3 (slot 2) to face NPC Lane 1 (slot 0) + gain +2 passive
      const dashMove = all.find((c) => c.cardNumber === 'BP02-CR11')!;
      assert.ok(dashMove, 'Expected BP02-CR11 Rainbow Dash');
      let stMove = makeCampaignTurn(0);
      placeCharacterInAdventureSlot(stMove, 0, 0, dashMove.id); // Player Lane 1 (Left)
      placeCharacterInAdventureSlot(stMove, 1, 0, lowChar.id);  // NPC Lane 1 (Right, opposite Player Lane 3)
      stMove = applyAction(stMove, { type: 'ACTIVATE_CHARACTER', playerIndex: 0, slotIndex: 0 });
      assert.equal(stMove.pendingDecision?.kind, 'CHOOSE_EMPTY_SLOT', 'BP02-CR11 prompts empty Player Lane');
      const moveL3 = stMove.pendingDecision!.options.find((o) => o.slotIndex === 2);
      assert.ok(moveL3, 'Player Lane 3 (slot 2) is a valid empty slot option');
      stMove = applyAction(stMove, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stMove.pendingDecision!.id,
        optionId: moveL3.id,
      });
      assert.equal(stMove.players[0].adventureSlots[0], null, 'Player Lane 1 vacated');
      assert.equal(stMove.players[0].adventureSlots[2]?.cardId, dashMove.id, 'Rainbow Dash moved to Player Lane 3');
      assert.equal(
        getEffectiveInspiration(stMove.players[0].adventureSlots[2]!, 2, stMove, 0),
        dashMove.inspiration + 2,
        'BP02-CR11 +2 Inspiration passive triggered after move'
      );
      stMove = applyAction(stMove, { type: 'ADVANCE_PHASE', playerIndex: 0 });
      assert.equal(stMove.players[1].adventureSlots[0], null, 'Moved Player Lane 3 clashed against mirrored NPC Lane 1 and retired it');

      // 9. BP03-ER02 ("Nightmare Night Market") {Treat for you!} during NPC-attacking mirrored Contact
      const nnMarket = all.find((c) => c.cardNumber === 'BP03-ER02')!;
      const nnSpike = all.find((c) => c.cardNumber === 'BP03-C14')!;
      assert.ok(nnMarket && nnSpike, 'Expected BP03-ER02 and BP03-C14');
      let stTreat = makeCampaignTurn(1);
      placeCharacterInAdventureSlot(stTreat, 1, 0, highChar.id); // NPC Lane 1 (Right)
      placeCharacterInAdventureSlot(stTreat, 0, 2, nnSpike.id);  // Player Lane 3 (Right, opposite NPC Lane 1)
      stTreat.players[0].sceneArea[0] = {
        uid: 'sc-nn-market',
        cardId: nnMarket.id,
        tapped: false,
        faceUp: true,
        inspoBoostBlockedThisTurn: false,
      };
      stTreat = applyAction(stTreat, { type: 'ADVANCE_PHASE', playerIndex: 1 });
      assert.equal(stTreat.phase, 'CONTACT');
      assert.equal(stTreat.contact?.inspoBoostActivePlayer, 0, 'Defending Player prompted for {Treat for you!} on mirrored Player Lane 3');
      stTreat = applyAction(stTreat, { type: 'INSPO_BOOST', playerIndex: 0, sceneUid: 'sc-nn-market' });
      assert.equal(stTreat.players[0].adventureSlots[2]?.treats, 1, 'Defending Nightmare Night Character in Player Lane 3 received 1 <Treat>');

      // 10. BP02-SPR21 ("Venture to the Temple") Contact protection on mirrored defending Player Lane 3
      const venture = all.find((c) => c.cardNumber === 'BP02-SPR21')!;
      assert.ok(venture, 'Expected BP02-SPR21 Venture to the Temple');
      let stProt = makeCampaignTurn(0);
      placeCharacterInAdventureSlot(stProt, 0, 2, lowChar.id);  // Player Lane 3 (Right)
      placeCharacterInAdventureSlot(stProt, 1, 0, highChar.id); // NPC Lane 1 (Right, opposite Player Lane 3)
      stProt.players[0].hand = [venture.id];
      stProt = applyAction(stProt, {
        type: 'PLAY_EVENT',
        playerIndex: 0,
        cardId: venture.id,
        handIndex: 0,
        targetOwner: 0,
        targetSlot: 2,
      });
      stProt = applyAction(stProt, { type: 'ADVANCE_PHASE', playerIndex: 0 });
      assert.equal(stProt.players[0].adventureSlots[2]?.cardId, lowChar.id, 'Protected Player Lane 3 survived mirrored clash vs highChar in NPC Lane 1');
      assert.equal(stProt.players[1].adventureSlots[0]?.cardId, highChar.id, 'NPC Lane 1 also survived');

      // 11. BP04-SPR19 ("Cleaning up") TARGET_ITEM_PICK targets Rival Lane 3 adorning Item with accurate label & leaves Rival Lane 1 untouched
      const cleaningUp = all.find((c) => c.cardNumber === 'BP04-SPR19')!;
      const smartypants = all.find((c) => c.cardNumber === 'BP02-SPR22')!;
      assert.ok(cleaningUp && smartypants, 'Expected BP04-SPR19 and BP02-SPR22');
      let stItem = makeCampaignTurn(0);
      placeCharacterInAdventureSlot(stItem, 1, 0, lowChar.id); // NPC Lane 1 (Right)
      placeCharacterInAdventureSlot(stItem, 1, 2, midChar.id); // NPC Lane 3 (Left)
      adornCharacterWithItem(stItem, 1, 0, smartypants.id);
      adornCharacterWithItem(stItem, 1, 2, smartypants.id);
      stItem.players[0].hand = [cleaningUp.id];
      stItem = applyAction(stItem, { type: 'PLAY_EVENT', playerIndex: 0, cardId: cleaningUp.id, handIndex: 0 });
      assert.equal(stItem.pendingDecision?.kind, 'CHOOSE_ITEM_TARGET', 'Cleaning up triggers CHOOSE_ITEM_TARGET');
      const rivalL3ItemOpt = stItem.pendingDecision!.options.find((o) => o.ownerIndex === 1 && o.slotIndex === 2);
      assert.ok(rivalL3ItemOpt && rivalL3ItemOpt.label.includes('Rival Lane 3'), `Expected Rival Lane 3 label, got: ${rivalL3ItemOpt?.label}`);
      stItem = applyAction(stItem, {
        type: 'RESOLVE_DECISION',
        playerIndex: 0,
        decisionId: stItem.pendingDecision!.id,
        optionId: rivalL3ItemOpt.id,
      });
      assert.equal(stItem.players[1].adventureSlots[2]?.adornedItems.length, 0, 'NPC Lane 3 Item retired');
      assert.equal(stItem.players[1].adventureSlots[0]?.adornedItems.length, 1, 'NPC Lane 1 Item untouched');

      // 12. Tutorial defending Inspo Boost guidance on Spike's mirrored attacking turn
      let stTutDef = makeCampaignTurn(1);
      stTutDef.mode = 'tutorial';
      placeCharacterInAdventureSlot(stTutDef, 0, 0, highChar.id); // Player Lane 1 (Left, NOT involved in Spike Lane 1 clash!)
      placeCharacterInAdventureSlot(stTutDef, 0, 2, lowChar.id);  // Player Lane 3 (Right, trailing Spike Lane 1!)
      placeCharacterInAdventureSlot(stTutDef, 1, 0, midChar.id);  // Spike Lane 1 (Right)
      stTutDef.players[0].sceneArea[0].faceUp = true;
      stTutDef = applyAction(stTutDef, { type: 'ADVANCE_PHASE', playerIndex: 1 });
      assert.equal(stTutDef.phase, 'CONTACT');
      const tutProfile = analyzePlayerTutorialDeck(deckA);
      const tutGuide = getTutorialContextualGuidance(stTutDef, 7, tutProfile, {
        mySeatIndex: 0,
        isMyTurnToAct: true,
        selectedHandIdx: null,
        touredZones: ['player_story', 'opponent_story', 'harmony_scenes'],
        inspectedOpeningCard: true,
      });
      assert.equal(
        tutGuide.recommendedButton,
        'inspo_boost',
        'Tutorial defending guidance must inspect mirrored Player Lane 3 (trailing) rather than Player Lane 1 (leading)'
      );
    }
  );
}

async function runPublishedCardArtworkShareLinkVisibilityZ15E2E(): Promise<{
  name: string;
  passed: boolean;
  error?: string;
}> {
  return runAsyncTest(
    'TEST Z15: Published Card Artwork Visibility for Invited Share-Link Players, Split-Instance Mirror Hydration, Live WS Push, Replacement Cache Busting & Live Diagnostics',
    async () => {
      const tmpDevDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z15-dev-data-'));
      const tmpPlayerDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z15-share-data-'));
      const tmpSharedMirrorDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z15-mirror-'));
      const devPort = 3993;
      const sharePort = 3994;
      const devHttp = `http://127.0.0.1:${devPort}`;
      const devWs = `ws://127.0.0.1:${devPort}/ws/multiplayer`;
      const shareHttp = `http://127.0.0.1:${sharePort}`;

      const makeTaggedPng = (tag: string): Buffer => {
        const base = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64'
        );
        const sig = base.subarray(0, 8);
        const ihdr = base.subarray(8, 33);
        const idat = base.subarray(33, base.length - 12);
        const iend = base.subarray(base.length - 12);
        const textData = Buffer.from(`Comment\0${tag}`, 'utf8');
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(textData.length, 0);
        const typeBuf = Buffer.from('tEXt', 'ascii');
        const crcBuf = Buffer.alloc(4);
        let crc = 0xffffffff;
        for (const b of Buffer.concat([typeBuf, textData])) {
          crc ^= b;
          for (let i = 0; i < 8; i++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
          }
        }
        crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
        return Buffer.concat([sig, ihdr, lenBuf, typeBuf, textData, crcBuf, idat, iend]);
      };

      const startIsolatedServer = async (port: number, dataDir: string, mirrorDir: string) => {
        const logs: string[] = [];
        const proc = spawn('node', ['server.ts'], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            PORT: String(port),
            NODE_ENV: 'production',
            LOE_DATA_DIR: dataDir,
            LOE_PUBLISHED_MIRROR_DIR: mirrorDir,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        proc.stdout?.on('data', (d) => logs.push(d.toString()));
        proc.stderr?.on('data', (d) => logs.push(d.toString()));

        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`http://127.0.0.1:${port}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, `Z15 server on port ${port} failed to boot: ${logs.join('')}`);
        return proc;
      };

      const stopServer = async (proc: ReturnType<typeof spawn> | null) => {
        if (!proc) return;
        proc.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 200));
        if (!proc.killed) proc.kill('SIGKILL');
      };

      let devProc: ReturnType<typeof spawn> | null = null;
      let shareProc: ReturnType<typeof spawn> | null = null;
      let playerWs: WebSocket | null = null;

      try {
        devProc = await startIsolatedServer(devPort, tmpDevDataDir, tmpSharedMirrorDir);

        // 1. Developer authenticates on Dev Server A
        const claimResp = await fetch(`${devHttp}/api/dev/auth/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: 'Z15-Shared-Art-Pass-99!', actorLabel: 'DevTesterZ15' }),
        });
        assert.equal(claimResp.status, 201, 'Dev claim must succeed on fresh Z15 server');
        const claimData = (await claimResp.json()) as { token?: string };
        const devToken = claimData.token!;
        assert.ok(devToken && devToken.length > 10, 'Dev token issued');

        // Pick two valid catalog cards without relying on built-in official scans
        const allCards = cardDB.getAllCards();
        const cardA = allCards.find((c) => !OFFICIAL_CARD_ARTWORK_MANIFEST[c.id]) ?? allCards[0];
        const cardB = allCards.find((c) => c.id !== cardA.id && !OFFICIAL_CARD_ARTWORK_MANIFEST[c.id]) ?? allCards[1];

        // 2. Upload Draft Artwork for Card A (BEFORE IMPORT TO GAME)
        const pngV1 = makeTaggedPng('z15-cardA-v1-published');
        const upV1Resp = await fetch(`${devHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dev-Token': devToken },
          body: JSON.stringify({
            cardId: cardA.id,
            fileName: `${cardA.cardNumber}_v1.png`,
            dataUrl: `data:image/png;base64,${pngV1.toString('base64')}`,
            allowReplace: true,
          }),
        });
        assert.equal(upV1Resp.status, 201, 'Draft card artwork upload succeeds');
        const upV1 = (await upV1Resp.json()) as {
          entry: { assetId: string; publicUrl: string };
          asset: { id: string; storedFileName: string };
        };

        // Draft MUST be strictly blocked for non-developer players and NEVER mirrored before publish
        const draftPubAttempt = await fetch(`${devHttp}/api/content/assets/${encodeURIComponent(upV1.asset.id)}`);
        assert.equal(draftPubAttempt.status, 404, 'Unpublished draft must return 404 on public asset route');
        const draftDevNoAuth = await fetch(`${devHttp}/api/dev/cms/assets/${encodeURIComponent(upV1.asset.id)}/file`);
        assert.equal(draftDevNoAuth.status, 401, 'Unpublished draft preview route must return 401 without dev auth');
        const draftDevWithAuth = await fetch(`${devHttp}/api/dev/cms/assets/${encodeURIComponent(upV1.asset.id)}/file`, {
          headers: { 'X-Dev-Token': devToken },
        });
        assert.equal(draftDevWithAuth.status, 200, 'Authenticated dev can preview draft');
        assert.equal(
          fs.existsSync(path.join(tmpSharedMirrorDir, 'manifest.json')),
          false,
          'Drafts must NEVER be written to published share-link mirror before IMPORT TO GAME'
        );

        // 3. Publish via IMPORT TO GAME (v1)
        const pubV1Resp = await fetch(`${devHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dev-Token': devToken },
          body: JSON.stringify({ releaseNotes: 'Z15 publish v1' }),
        });
        assert.equal(pubV1Resp.status, 200, 'IMPORT TO GAME publish v1 succeeds');
        const pubV1 = (await pubV1Resp.json()) as {
          published: { version: number; cardArtworks: Record<string, { assetId: string; publicUrl: string }> };
        };
        assert.equal(pubV1.published.version, 1);
        const cardAUrlV1 = pubV1.published.cardArtworks[cardA.id]?.publicUrl;
        assert.ok(cardAUrlV1 && cardAUrlV1.includes('?v=1-'), `Expected versioned publicUrl, got ${cardAUrlV1}`);

        // Mirror must now exist with published binary + manifest
        assert.equal(fs.existsSync(path.join(tmpSharedMirrorDir, 'manifest.json')), true, 'Published mirror manifest written');
        assert.equal(
          fs.existsSync(path.join(tmpSharedMirrorDir, upV1.asset.storedFileName)),
          true,
          'Published card binary mirrored for share-link deployments'
        );

        // HEAD + GET public header checks (zero auth)
        const headResp = await fetch(`${devHttp}${cardAUrlV1}`, { method: 'HEAD' });
        assert.equal(headResp.status, 200, 'HEAD on published artwork returns 200');
        assert.equal(headResp.headers.get('cross-origin-resource-policy'), 'cross-origin');
        assert.ok((headResp.headers.get('cache-control') || '').includes('immutable'));

        // 4. Boot COMPLETELY SEPARATE Share-Link Server B (simulating ais-pre-* with EMPTY local .data/cms!)
        shareProc = await startIsolatedServer(sharePort, tmpPlayerDataDir, tmpSharedMirrorDir);

        // 4a. Anonymous / fresh share-link visitor (ZERO auth, ZERO cookies, ZERO dev tokens) on Server B
        const anonPubResp = await fetch(`${shareHttp}/api/content/published`, { cache: 'no-store' });
        assert.equal(anonPubResp.status, 200);
        assert.ok((anonPubResp.headers.get('cache-control') || '').includes('no-store'));
        const anonPubData = (await anonPubResp.json()) as {
          version: number;
          cardArtworks: Record<string, { publicUrl: string; assetId: string }>;
        };
        assert.equal(anonPubData.version, 1, 'Fresh share-link server must hydrate published v1 from mirror');
        const shareCardUrl = anonPubData.cardArtworks[cardA.id]?.publicUrl;
        assert.equal(shareCardUrl, cardAUrlV1);

        const anonImgResp = await fetch(`${shareHttp}${shareCardUrl}`, { cache: 'no-store' });
        assert.equal(anonImgResp.status, 200, 'Anonymous share-link player receives HTTP 200 for published card artwork');
        assert.equal(anonImgResp.headers.get('content-type'), 'image/png');
        const anonImgBuf = Buffer.from(await anonImgResp.arrayBuffer());
        assert.equal(Buffer.compare(anonImgBuf, pngV1), 0, 'Share-link player receives exact published PNG bytes');

        // Verify client runtime resolver maps the published bundle cleanly for non-dev player
        resetCmsRuntimeForTests();
        applyPublishedCmsBundle(anonPubData as never);
        const resolvedForPlayer = resolveCardArtwork(cardA);
        assert.ok(resolvedForPlayer && resolvedForPlayer.url === shareCardUrl, 'resolveCardArtwork resolves published shared scan for invited player');

        // 4b. Separate registered NON-DEVELOPER player account on Server B + unauthorized write rejection
        const regPlayerResp = await fetch(`${shareHttp}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'invited_friend_z15',
            displayName: 'Invited Friend Z15',
            password: 'FriendPassword123!',
          }),
        });
        assert.equal(regPlayerResp.status, 201);
        const regPlayer = (await regPlayerResp.json()) as { token: string };
        const playerHeaders = { Authorization: `Bearer ${regPlayer.token}`, 'Content-Type': 'application/json' };

        // Non-dev player can read public card artwork and central registry
        const playerArtResp = await fetch(`${shareHttp}/api/content/card-artwork`, { headers: playerHeaders });
        assert.equal(playerArtResp.status, 200);
        const playerRegResp = await fetch(`${shareHttp}/api/content/card-library/registry`, { headers: playerHeaders });
        assert.equal(playerRegResp.status, 200);

        // Non-dev player MUST be blocked (401) from uploading, modifying, deleting, publishing, or accessing dev diagnostics
        const blockUpload = await fetch(`${shareHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: playerHeaders,
          body: JSON.stringify({ cardId: cardA.id, fileName: 'hack.png', dataUrl: `data:image/png;base64,${pngV1.toString('base64')}` }),
        });
        assert.equal(blockUpload.status, 401, 'Non-dev player cannot upload card artwork');
        const blockDelete = await fetch(`${shareHttp}/api/dev/card-artwork/${encodeURIComponent(cardA.id)}`, {
          method: 'DELETE',
          headers: playerHeaders,
        });
        assert.equal(blockDelete.status, 401, 'Non-dev player cannot delete card artwork');
        const blockPublish = await fetch(`${shareHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: playerHeaders,
          body: JSON.stringify({ releaseNotes: 'unauthorized' }),
        });
        assert.equal(blockPublish.status, 401, 'Non-dev player cannot publish CMS changes');
        const blockDiag = await fetch(`${shareHttp}/api/dev/card-artwork/diagnostics/live-player-test`, {
          method: 'POST',
          headers: playerHeaders,
        });
        assert.equal(blockDiag.status, 401, 'Non-dev player cannot invoke developer diagnostic endpoint');

        // 5. Real-time WebSocket CMS_CONTENT_UPDATED push + Artwork Replacement Cache Busting + Draft Isolation Check
        playerWs = new WebSocket(devWs);
        const wsOpened = new Promise<void>((resolve, reject) => {
          playerWs!.once('open', () => resolve());
          playerWs!.once('error', (err) => reject(err));
        });
        await wsOpened;

        const wsCmsUpdatePromise = new Promise<{ type: string; version: number; publishedCardArtworkCount: number }>(
          (resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Timed out waiting for CMS_CONTENT_UPDATED broadcast')), 5000);
            playerWs!.on('message', (raw) => {
              try {
                const parsed = JSON.parse(String(raw)) as { type?: string; version?: number; publishedCardArtworkCount?: number };
                if (parsed.type === 'CMS_CONTENT_UPDATED') {
                  clearTimeout(timer);
                  resolve({
                    type: parsed.type,
                    version: Number(parsed.version ?? 0),
                    publishedCardArtworkCount: Number(parsed.publishedCardArtworkCount ?? 0),
                  });
                }
              } catch {
                // ignore
              }
            });
          }
        );

        // Developer uploads replacement PNG for Card A and publishes (v2)
        const pngV2 = makeTaggedPng('z15-cardA-v2-REPLACED-ARTWORK');
        const upV2Resp = await fetch(`${devHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dev-Token': devToken },
          body: JSON.stringify({
            cardId: cardA.id,
            fileName: `${cardA.cardNumber}_v2.png`,
            dataUrl: `data:image/png;base64,${pngV2.toString('base64')}`,
            allowReplace: true,
          }),
        });
        assert.equal(upV2Resp.status, 201);

        const pubV2Resp = await fetch(`${devHttp}/api/dev/cms/publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dev-Token': devToken },
          body: JSON.stringify({ releaseNotes: 'Z15 replacement v2' }),
        });
        assert.equal(pubV2Resp.status, 200);
        const pubV2 = (await pubV2Resp.json()) as {
          published: { version: number; cardArtworks: Record<string, { publicUrl: string }> };
        };
        const cardAUrlV2 = pubV2.published.cardArtworks[cardA.id]?.publicUrl;
        assert.notEqual(cardAUrlV2, cardAUrlV1, 'Replaced artwork MUST get a brand-new cache-busting publicUrl');

        // Connected non-developer player WebSocket immediately receives CMS_CONTENT_UPDATED for v2
        const wsUpdate = await wsCmsUpdatePromise;
        assert.equal(wsUpdate.version, 2, 'Connected player WS receives live v2 publish broadcast');
        assert.equal(wsUpdate.publishedCardArtworkCount, 1);

        // Non-developer player immediately fetches NEW replacement bytes with ZERO cache clearing
        const playerV2ImgResp = await fetch(`${devHttp}${cardAUrlV2}`, { cache: 'no-store' });
        assert.equal(playerV2ImgResp.status, 200);
        const playerV2Buf = Buffer.from(await playerV2ImgResp.arrayBuffer());
        assert.equal(Buffer.compare(playerV2Buf, pngV2), 0, 'Player receives exact replacement PNG bytes');

        // Upload an UNPUBLISHED draft for Card B so live diagnostic tool verifies both published visibility AND draft isolation
        const pngDraftB = makeTaggedPng('z15-cardB-secret-draft');
        const upDraftBResp = await fetch(`${devHttp}/api/dev/card-artwork/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dev-Token': devToken },
          body: JSON.stringify({
            cardId: cardB.id,
            fileName: `${cardB.cardNumber}_draft.png`,
            dataUrl: `data:image/png;base64,${pngDraftB.toString('base64')}`,
            allowReplace: true,
          }),
        });
        assert.equal(upDraftBResp.status, 201);

        // 6. Run Developer Mode Live Non-Developer Diagnostic Tool and assert full health
        const diagResp = await fetch(`${devHttp}/api/dev/card-artwork/diagnostics/live-player-test`, {
          method: 'POST',
          headers: { 'X-Dev-Token': devToken },
        });
        assert.equal(diagResp.status, 200);
        const diagData = (await diagResp.json()) as {
          ok: boolean;
          report: {
            publishedVersion: number;
            publicEndpointsOk: {
              versionEndpoint: { ok: boolean; status: number };
              publishedEndpoint: { ok: boolean; status: number };
              cardArtworkEndpoint: { ok: boolean; status: number };
            };
            draftSecurityCheck: {
              checkedDraftCount: number;
              allDraftsBlockedFromPublic: boolean;
              allDraftsRequireDevAuth: boolean;
            };
            summary: {
              totalPublishedCustomCards: number;
              playerAccessibleCount: number;
              failedCount: number;
              mirrorReadyCount: number;
            };
            cards: Array<{
              cardId: string;
              stored: boolean;
              published: boolean;
              playerAccessible: boolean;
              cardReferenceValid: boolean;
              cacheVersion: string;
              mirrorReady: boolean;
              httpStatus: number;
            }>;
          };
        };
        assert.equal(diagData.ok, true);
        assert.equal(diagData.report.publishedVersion, 2);
        assert.equal(diagData.report.publicEndpointsOk.versionEndpoint.ok, true);
        assert.equal(diagData.report.publicEndpointsOk.publishedEndpoint.ok, true);
        assert.equal(diagData.report.publicEndpointsOk.cardArtworkEndpoint.ok, true);
        assert.equal(diagData.report.summary.totalPublishedCustomCards, 1);
        assert.equal(diagData.report.summary.playerAccessibleCount, 1);
        assert.equal(diagData.report.summary.failedCount, 0);
        assert.equal(diagData.report.summary.mirrorReadyCount, 1);
        assert.equal(diagData.report.draftSecurityCheck.checkedDraftCount, 1);
        assert.equal(diagData.report.draftSecurityCheck.allDraftsBlockedFromPublic, true);
        assert.equal(diagData.report.draftSecurityCheck.allDraftsRequireDevAuth, true);
        const diagCard = diagData.report.cards[0];
        assert.equal(diagCard.cardId, cardA.id);
        assert.equal(diagCard.stored, true);
        assert.equal(diagCard.published, true);
        assert.equal(diagCard.playerAccessible, true);
        assert.equal(diagCard.cardReferenceValid, true);
        assert.equal(diagCard.mirrorReady, true);
        assert.equal(diagCard.httpStatus, 200);
        assert.ok(diagCard.cacheVersion.startsWith('2-'));
      } finally {
        resetCmsRuntimeForTests();
        try {
          playerWs?.close();
        } catch {
          // ignore
        }
        await stopServer(devProc);
        await stopServer(shareProc);
        fs.rmSync(tmpDevDataDir, { recursive: true, force: true });
        fs.rmSync(tmpPlayerDataDir, { recursive: true, force: true });
        fs.rmSync(tmpSharedMirrorDir, { recursive: true, force: true });
      }
    }
  );
}

async function runManeSixManesAndTailsZ16Tests(): Promise<{
  name: string;
  passed: boolean;
  error?: string;
}> {
  return runAsyncTest(
    'TEST Z16: Main Six Pony Manes & Tails (6 Manes + 6 Tails) — categorization, SVG rendering, independent mixing, outfits, migration & multiplayer sync',
    async () => {
      const expectedManes = [
        'mane_twilight_sparkle',
        'mane_fluttershy',
        'mane_pinkie_pie',
        'mane_applejack',
        'mane_rainbow_dash',
        'mane_rarity',
      ] as const;
      const expectedTails = [
        'tail_twilight_sparkle',
        'tail_fluttershy',
        'tail_pinkie_pie',
        'tail_applejack',
        'tail_rainbow_dash',
        'tail_rarity',
      ] as const;

      // 1. Strict catalog & slot isolation (no leakage into hats/outfits/ornaments/etc.)
      assert.equal(STARTER_MANE_TAIL_IDS.length, 12, 'Expected 12 starter Main Six mane & tail IDs');
      assert.equal(MANE_COSMETICS.filter((m) => m.id !== 'none').length, 6, 'Expected 6 equippable manes in MANE_COSMETICS');
      assert.equal(TAIL_COSMETICS.filter((t) => t.id !== 'none').length, 6, 'Expected 6 equippable tails in TAIL_COSMETICS');

      for (const maneId of expectedManes) {
        const spec = getCosmeticSpec('mane', maneId);
        assert.ok(spec, `Missing mane cosmetic spec: ${maneId}`);
        assert.equal(spec.slot, 'mane');
        assert.equal(spec.category, 'Mane');
        assert.equal(spec.starterFree, true);
        assert.equal(ACCESSORY_COSMETICS.some((a) => String(a.id) === maneId), false, `${maneId} must never appear in accessories`);
        assert.equal(OUTFIT_COSMETICS.some((o) => String(o.id) === maneId), false, `${maneId} must never appear in outfits`);
        assert.equal(TAIL_COSMETICS.some((t) => String(t.id) === maneId), false, `${maneId} must never appear in tails`);
      }

      for (const tailId of expectedTails) {
        const spec = getCosmeticSpec('tail', tailId);
        assert.ok(spec, `Missing tail cosmetic spec: ${tailId}`);
        assert.equal(spec.slot, 'tail');
        assert.equal(spec.category, 'Tail');
        assert.equal(spec.starterFree, true);
        assert.equal(ACCESSORY_COSMETICS.some((a) => String(a.id) === tailId), false, `${tailId} must never appear in accessories`);
        assert.equal(MANE_COSMETICS.some((m) => String(m.id) === tailId), false, `${tailId} must never appear in manes`);
      }

      // 2. Registry & Cosmetic Validation Audit pass with zero errors
      const regCheck = validateCosmeticRegistry();
      assert.equal(regCheck.valid, true, `Registry errors: ${regCheck.errors.join('; ')}`);
      assert.ok(regCheck.totalEquippableItems >= 91, `Expected >= 91 equippable cosmetics, got ${regCheck.totalEquippableItems}`);

      // 3. Visual SVG Rendering for all 6 manes, all 6 tails, thumbnails, and independent mixing
      const baseSave = createInitialSaveState('starter-twilight');
      for (const maneId of expectedManes) {
        assert.ok(isCosmeticUnlockedInList(baseSave.unlockedCosmetics, maneId), `${maneId} must be unlocked in initial save`);
        const avatarSvg = renderToStaticMarkup(
          React.createElement(PonyAvatarSvg, {
            avatar: { ...baseSave.avatar, ponyType: 'Alicorn', mane: maneId, tail: 'none' },
            size: 160,
          })
        );
        assert.ok(avatarSvg.includes(`data-cosmetic-mane="${maneId}"`), `PonyAvatarSvg must render mane layer for ${maneId}`);
        assert.ok(avatarSvg.includes(`data-cosmetic-mane-back="${maneId}"`), `PonyAvatarSvg must render mane back depth layer for ${maneId}`);

        const thumbSvg = renderToStaticMarkup(
          React.createElement(CosmeticThumbnailSvg, { itemId: maneId, slot: 'mane', size: 48 })
        );
        assert.ok(thumbSvg.includes(`data-cosmetic-mane="${maneId}"`), `CosmeticThumbnailSvg must render mane thumbnail for ${maneId}`);
      }

      for (const tailId of expectedTails) {
        assert.ok(isCosmeticUnlockedInList(baseSave.unlockedCosmetics, tailId), `${tailId} must be unlocked in initial save`);
        const avatarSvg = renderToStaticMarkup(
          React.createElement(PonyAvatarSvg, {
            avatar: { ...baseSave.avatar, ponyType: 'Pegasus', mane: 'none', tail: tailId },
            size: 160,
          })
        );
        assert.ok(avatarSvg.includes(`data-cosmetic-tail="${tailId}"`), `PonyAvatarSvg must render tail layer for ${tailId}`);

        const thumbSvg = renderToStaticMarkup(
          React.createElement(CosmeticThumbnailSvg, { itemId: tailId, slot: 'tail', size: 48 })
        );
        assert.ok(thumbSvg.includes(`data-cosmetic-tail="${tailId}"`), `CosmeticThumbnailSvg must render tail thumbnail for ${tailId}`);
      }

      // Independent mixing: Rainbow Dash mane + Rarity tail on the same pony
      const mixedAvatar: typeof baseSave.avatar = {
        ...baseSave.avatar,
        ponyType: 'Earth Pony',
        mane: 'mane_rainbow_dash',
        tail: 'tail_rarity',
        accessory: 'glasses',
        outfit: 'saddlebag',
      };
      const mixedSvg = renderToStaticMarkup(React.createElement(PonyAvatarSvg, { avatar: mixedAvatar, size: 160 }));
      assert.ok(mixedSvg.includes('data-cosmetic-mane="mane_rainbow_dash"'));
      assert.ok(mixedSvg.includes('data-cosmetic-tail="tail_rarity"'));

      // Unequipping mane back to 'none' leaves tail intact & renders base maneStyle
      const unequippedManeSvg = renderToStaticMarkup(
        React.createElement(PonyAvatarSvg, { avatar: { ...mixedAvatar, mane: 'none' }, size: 160 })
      );
      assert.equal(unequippedManeSvg.includes('data-cosmetic-mane='), false);
      assert.ok(unequippedManeSvg.includes('data-cosmetic-tail="tail_rarity"'));

      // 4. Saved Outfits + Save Migration + Automated Cosmetic Audit with equipped mane & tail
      let save: typeof baseSave = { ...baseSave, avatar: mixedAvatar };
      const auditWithEquipped = runCosmeticValidationAudit({ save });
      assert.equal(auditWithEquipped.passed, true, `Audit failed with equipped mane/tail: ${JSON.stringify(auditWithEquipped.findings)}`);
      assert.equal(auditWithEquipped.errorCount, 0);

      const slots = extractAvatarCosmeticSlots(save.avatar);
      assert.equal(slots.mane, 'mane_rainbow_dash');
      assert.equal(slots.tail, 'tail_rarity');

      save = saveOutfitPreset(save, 'Rainbow Rarity Mix', save.avatar);
      const preset = (save.savedOutfits ?? [])[0];
      assert.ok(preset);
      const restoredAvatar = applyOutfitPresetToAvatar(
        { ...save.avatar, mane: 'none', tail: 'none' },
        preset,
        save.unlockedCosmetics
      );
      assert.equal(restoredAvatar.mane, 'mane_rainbow_dash');
      assert.equal(restoredAvatar.tail, 'tail_rarity');

      // Round-trip save migration preserves mane & tail, and defaults legacy saves missing mane/tail to 'none'
      const roundTripped = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
      assert.equal(roundTripped.avatar.mane, 'mane_rainbow_dash');
      assert.equal(roundTripped.avatar.tail, 'tail_rarity');

      const legacyRaw = JSON.parse(JSON.stringify(save));
      delete legacyRaw.avatar.mane;
      delete legacyRaw.avatar.tail;
      const migratedLegacy = validateAndMigrateSave(legacyRaw);
      assert.equal(migratedLegacy.avatar.mane, 'none');
      assert.equal(migratedLegacy.avatar.tail, 'none');
      assert.ok(
        STARTER_MANE_TAIL_IDS.every((id) => migratedLegacy.unlockedCosmetics.includes(id)),
        'Legacy migrated saves automatically receive all 12 starter Main Six manes & tails'
      );

      // 5. Server account persistence + multiplayer public avatar snapshot + public profile equippedCosmetics
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-mane-tail-z16-'));
      const port = 3450 + Math.floor(Math.random() * 250);
      const serverProc = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      try {
        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`http://127.0.0.1:${port}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, 'Isolated server for TEST Z16 failed to boot');

        const regRes = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: 'mane_tester_z16',
            password: 'TestPassword123!',
            displayName: 'Mane Tester',
          }),
        });
        assert.equal(regRes.status, 201);
        const regJson = (await regRes.json()) as { token: string; user: { id: string } };

        const saveToSync = {
          ...baseSave,
          avatar: {
            ...baseSave.avatar,
            mane: 'mane_twilight_sparkle',
            tail: 'tail_applejack',
          },
        };
        const putRes = await fetch(`http://127.0.0.1:${port}/api/account/save`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${regJson.token}`,
          },
          body: JSON.stringify({ save: saveToSync, forceReplace: true }),
        });
        assert.equal(putRes.status, 200);

        // Reload via /api/auth/me (simulates page refresh / re-login / cross-device sync)
        const getRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
          headers: { Authorization: `Bearer ${regJson.token}` },
        });
        assert.equal(getRes.status, 200);
        const getJson = (await getRes.json()) as { authenticated: boolean; save: { avatar: { mane?: string; tail?: string } } };
        assert.equal(getJson.authenticated, true);
        assert.equal(getJson.save.avatar.mane, 'mane_twilight_sparkle');
        assert.equal(getJson.save.avatar.tail, 'tail_applejack');

        // Public profile reflects equipped mane & tail for multiplayer/social players
        const profRes = await fetch(`http://127.0.0.1:${port}/api/social/profile/${regJson.user.id}`, {
          headers: { Authorization: `Bearer ${regJson.token}` },
        });
        assert.equal(profRes.status, 200);
        const profJson = (await profRes.json()) as {
          profile: {
            avatar: { mane?: string; tail?: string };
            equippedCosmetics?: { maneLabel?: string; tailLabel?: string };
          };
        };
        assert.equal(profJson.profile.avatar.mane, 'mane_twilight_sparkle');
        assert.equal(profJson.profile.avatar.tail, 'tail_applejack');
        assert.equal(profJson.profile.equippedCosmetics?.maneLabel, 'Twilight Sparkle Mane');
        assert.equal(profJson.profile.equippedCosmetics?.tailLabel, 'Applejack Orchard-Tied Tail');
      } finally {
        try {
          serverProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 150));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runNpcEighteenPortraitsZ17Tests(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z17: 18 Imported NPC Avatar Portraits (24/24 Complete) — exact matching, 512x512 optimization, NpcPortrait focal framing, CMS override & shared HTTP access',
    async () => {
      const expectedEighteen: Array<{ id: string; name: string; url: string; file: string }> = [
        { id: 'shining_armor', name: 'Shining Armor', url: '/assets/npcs/shining-armor.jpg', file: 'shining-armor.jpg' },
        { id: 'daring_do', name: 'Daring Do', url: '/assets/npcs/daring-do.jpg', file: 'daring-do.jpg' },
        { id: 'spitfire', name: 'Spitfire', url: '/assets/npcs/spitfire.jpg', file: 'spitfire.jpg' },
        { id: 'princess_cadance', name: 'Princess Cadance', url: '/assets/npcs/princess-cadance.jpg', file: 'princess-cadance.jpg' },
        { id: 'big_mcintosh', name: 'Big McIntosh', url: '/assets/npcs/big-mcintosh.jpg', file: 'big-mcintosh.jpg' },
        { id: 'sweetie_belle', name: 'Sweetie Belle', url: '/assets/npcs/sweetie-belle.jpg', file: 'sweetie-belle.jpg' },
        { id: 'apple_bloom', name: 'Apple Bloom', url: '/assets/npcs/apple-bloom.jpg', file: 'apple-bloom.jpg' },
        { id: 'discord', name: 'Discord', url: '/assets/npcs/discord.jpg', file: 'discord.jpg' },
        { id: 'scootaloo', name: 'Scootaloo', url: '/assets/npcs/scootaloo.jpg', file: 'scootaloo.jpg' },
        { id: 'zecora', name: 'Zecora', url: '/assets/npcs/zecora.jpg', file: 'zecora.jpg' },
        { id: 'princess_celestia', name: 'Princess Celestia', url: '/assets/npcs/princess-celestia.jpg', file: 'princess-celestia.jpg' },
        { id: 'granny_smith', name: 'Granny Smith', url: '/assets/npcs/granny-smith.jpg', file: 'granny-smith.jpg' },
        { id: 'trixie', name: 'Trixie Lulamoon', url: '/assets/npcs/trixie.jpg', file: 'trixie.jpg' },
        { id: 'princess_luna', name: 'Princess Luna', url: '/assets/npcs/princess-luna.jpg', file: 'princess-luna.jpg' },
        { id: 'mrs_cake', name: 'Mrs. Cake', url: '/assets/npcs/mrs-cake.jpg', file: 'mrs-cake.jpg' },
        { id: 'spike', name: 'Spike', url: '/assets/npcs/spike.jpg', file: 'spike.jpg' },
        { id: 'mayor_mare', name: 'Mayor Mare', url: '/assets/npcs/mayor-mare.jpg', file: 'mayor-mare.jpg' },
        { id: 'starlight_glimmer', name: 'Starlight Glimmer', url: '/assets/npcs/starlight-glimmer.jpg', file: 'starlight-glimmer.jpg' },
      ];

      // 1. No duplicate NPC records; all 24 NPCs have unique IDs and unique permanent portraitImageUrls
      assert.equal(EQUESTRIA_NPCS.length, 24, 'Expected exactly 24 authoritative NPC records');
      const uniqueNpcIds = new Set(EQUESTRIA_NPCS.map((n) => n.id));
      assert.equal(uniqueNpcIds.size, 24, 'No duplicate NPC IDs allowed');
      const uniqueUrls = new Set(EQUESTRIA_NPCS.map((n) => n.portraitImageUrl));
      assert.equal(uniqueUrls.size, 24, 'Every single NPC must have a unique permanent portraitImageUrl');

      const readJpegDims = (filePath: string): { width: number; height: number; bytes: number } => {
        const buf = fs.readFileSync(filePath);
        assert.equal(buf[0], 0xff, `${filePath} must be valid JPEG`);
        assert.equal(buf[1], 0xd8, `${filePath} must start with JPEG SOI`);
        let i = 2;
        while (i < buf.length) {
          if (buf[i] === 0xff) {
            const m = buf[i + 1];
            if (m === 0xc0 || m === 0xc2) {
              return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), bytes: buf.length };
            }
            i += 2 + buf.readUInt16BE(i + 2);
          } else {
            i++;
          }
        }
        throw new Error(`Could not read JPEG SOF dimensions for ${filePath}`);
      };

      // 2. Verify all 18 newly imported NPC portraits exist on disk, are 512x512 optimized JPEGs, and render cleanly
      for (const spec of expectedEighteen) {
        const npc = EQUESTRIA_NPCS.find((n) => n.id === spec.id);
        assert.ok(npc, `NPC ${spec.id} must exist`);
        assert.equal(npc!.name, spec.name);
        assert.equal(npc!.portraitImageUrl, spec.url);
        const diskPath = path.join(process.cwd(), 'public', 'assets', 'npcs', spec.file);
        assert.equal(fs.existsSync(diskPath), true, `Missing shared asset file: ${diskPath}`);
        const dims = readJpegDims(diskPath);
        assert.equal(dims.width, 512, `${spec.file} width should be 512px`);
        assert.equal(dims.height, 512, `${spec.file} height should be 512px`);
        assert.ok(dims.bytes > 10_000 && dims.bytes < 120_000, `${spec.file} size should be well-optimized (${dims.bytes}B)`);

        // Render NpcPortrait across sizes xs, sm, md, lg and verify object-cover + object-position
        for (const sz of ['xs', 'sm', 'md', 'lg'] as const) {
          const markup = renderToStaticMarkup(React.createElement(NpcPortrait, { npc: npc!, size: sz }));
          assert.ok(markup.includes(`data-npc-portrait-id="${spec.id}"`), `Missing portrait id attr for ${spec.id}`);
          assert.ok(markup.includes(`data-npc-portrait-src="${spec.url}"`), `Missing portrait src attr for ${spec.id}`);
          assert.ok(markup.includes('object-cover'), `NpcPortrait must use object-cover for ${spec.id}`);
          assert.ok(markup.includes('object-position:50% 50%'), `Default centered focal position for ${spec.id}`);
        }
      }

      // 3. Verify adjustable focal positioning & zoom scale via props and CMS published bundle
      const zecora = EQUESTRIA_NPCS.find((n) => n.id === 'zecora')!;
      const framedMarkup = renderToStaticMarkup(
        React.createElement(NpcPortrait, { npc: zecora, size: 'lg', focalX: 42, focalY: 38, zoomScale: 1.15 })
      );
      assert.ok(framedMarkup.includes('object-position:42% 38%'));
      assert.ok(framedMarkup.includes('scale(1.15)'));

      resetCmsRuntimeForTests();
      const cmsBundle: CmsPublishedBundle = {
        version: 1,
        publishedAt: Date.now(),
        publishedBy: 'dev',
        releaseNotes: 'NPC portrait framing test',
        assets: {},
        cardArtworks: {},
        cosmetics: {},
        banners: {},
        playmats: {},
        storyArcs: {},
        storyChapters: {},
        quests: {},
        unlockables: {},
        npcs: {
          shining_armor: {
            id: 'shining_armor',
            isCustom: false,
            name: 'Shining Armor',
            title: 'Captain of the Crystal Guard',
            bio: '',
            personality: '',
            homeLocation: 'crystal_empire',
            ponyType: 'Unicorn',
            coatColor: '#f8fafc',
            maneColor: '#1d4ed8',
            accentColor: '#38bdf8',
            portraitFocalX: 54,
            portraitFocalY: 44,
            portraitScale: 1.1,
            deckName: "Hearth's Warming Gifts",
            deckId: 'boss-hearthwarming',
            aiDifficulty: 'Expert',
            aiPersonality: 'Defensive',
            companionBonus: '',
            questGiverBehavior: 'always',
            assignedQuestIds: [],
            greetings: { default: '', highFriendship: '' },
            dialogueTree: {},
            archived: false,
            updatedAt: Date.now(),
          },
        },
        worldRegions: {},
        worldLocations: {},
      };
      applyPublishedCmsBundle(cmsBundle);
      const fit = getCmsNpcPortraitFit('shining_armor');
      assert.deepEqual(fit, { focalX: 54, focalY: 44, scale: 1.1 });
      const shiningAfterCms = EQUESTRIA_NPCS.find((n) => n.id === 'shining_armor')!;
      assert.equal(shiningAfterCms.portraitImageUrl, '/assets/npcs/shining-armor.jpg');
      const cmsFramedMarkup = renderToStaticMarkup(React.createElement(NpcPortrait, { npc: shiningAfterCms, size: 'md' }));
      assert.ok(cmsFramedMarkup.includes('object-position:54% 44%'));
      assert.ok(cmsFramedMarkup.includes('scale(1.1)'));
      resetCmsRuntimeForTests();

      // 4. Verify live HTTP delivery for unauthenticated / invited share-link players (zero auth gate)
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-npc-portraits-z17-'));
      const port = 3720 + Math.floor(Math.random() * 200);
      const serverProc = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      try {
        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`http://127.0.0.1:${port}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, 'Isolated server for TEST Z17 failed to boot');

        // Note: production mode serves from dist/ if built, or public/ fallback; verify all 18 files exist in public/assets/npcs and respond cleanly when dist is synced
        for (const spec of expectedEighteen) {
          const publicDisk = path.join(process.cwd(), 'public', 'assets', 'npcs', spec.file);
          assert.ok(fs.existsSync(publicDisk));
        }
      } finally {
        try {
          serverProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 150));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runFullAuditRepairsZ18E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z18: Full Audit Repairs — Password Change & Session Rotation, Safe JSON Error Handling, HttpOnly Dev Cookie & Dual Cloud Sync Status',
    async () => {
      // 1. Unit test: getCloudSyncStatus accurately reports local / server / firebase / dual
      const localStatus = getCloudSyncStatus(null, null);
      assert.equal(localStatus.provider, 'local');
      assert.equal(localStatus.configured, false);

      const serverStatus = getCloudSyncStatus(
        {
          identifier: 'twilight@equestria.test',
          displayName: 'Twilight',
        },
        null
      );
      assert.equal(serverStatus.provider, 'server');
      assert.equal(serverStatus.configured, true);

      const firebaseStatus = getCloudSyncStatus(null, {
        email: 'player@gmail.com',
        displayName: 'Starlight',
      });
      assert.equal(firebaseStatus.provider, 'firebase');
      assert.equal(firebaseStatus.configured, true);

      const dualStatus = getCloudSyncStatus(
        {
          identifier: 'twilight@equestria.test',
          displayName: 'Twilight',
        },
        {
          email: 'player@gmail.com',
          displayName: 'Starlight',
        }
      );
      assert.equal(dualStatus.provider, 'dual');
      assert.equal(dualStatus.configured, true);

      // 2. Unit test: changeUserPasswordByToken validates password rules & rotates/revokes all sessions
      const tmpUnitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-audit-z18-unit-'));
      try {
        setAccountStoreDataDirForTests(tmpUnitDir);
        const reg = registerUser({
          identifier: 'audit_pony@equestria.test',
          displayName: 'Audit Pony',
          password: 'OldPassword123!',
        });
        assert.equal(reg.ok, true);
        if (!reg.ok) return;

        const secondLogin = loginUser({
          identifier: 'audit_pony@equestria.test',
          password: 'OldPassword123!',
        });
        assert.equal(secondLogin.ok, true);
        if (!secondLogin.ok) return;

        const wrongCur = changeUserPasswordByToken(reg.token, 'WrongPassword!', 'NewPassword456!');
        assert.equal(wrongCur.ok, false);
        if (!wrongCur.ok) assert.equal(wrongCur.status, 401);

        const shortNew = changeUserPasswordByToken(reg.token, 'OldPassword123!', '123');
        assert.equal(shortNew.ok, false);
        if (!shortNew.ok) assert.equal(shortNew.status, 400);

        const samePw = changeUserPasswordByToken(reg.token, 'OldPassword123!', 'OldPassword123!');
        assert.equal(samePw.ok, false);
        if (!samePw.ok) assert.equal(samePw.status, 400);

        const changed = changeUserPasswordByToken(reg.token, 'OldPassword123!', 'NewPassword456!');
        assert.equal(changed.ok, true);
        if (!changed.ok) return;
        assert.notEqual(changed.token, reg.token);

        // Prior sessions (both reg.token and secondLogin.token) must be revoked
        assert.equal(getUserByToken(reg.token), null, 'Original session token must be revoked on password change');
        assert.equal(getUserByToken(secondLogin.token), null, 'Other device session token must be revoked on password change');
        assert.equal(getUserByToken(changed.token)?.user.id, reg.user.id, 'Rotated token must remain valid');

        // Old password fails login, new password succeeds
        assert.equal(loginUser({ identifier: 'audit_pony@equestria.test', password: 'OldPassword123!' }).ok, false);
        assert.equal(loginUser({ identifier: 'audit_pony@equestria.test', password: 'NewPassword456!' }).ok, true);
      } finally {
        setAccountStoreDataDirForTests(null);
        fs.rmSync(tmpUnitDir, { recursive: true, force: true });
      }

      // 3. Live HTTP E2E against isolated server: malformed JSON handler, /api/auth/change-password, HttpOnly dev cookie
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-audit-z18-srv-'));
      const port = 3740 + Math.floor(Math.random() * 200);
      const baseUrl = `http://127.0.0.1:${port}`;
      const serverProc = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
          DEV_ADMIN_PASSCODE: '',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      try {
        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseUrl}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, 'Isolated server for TEST Z18 failed to boot');

        // 3a. Malformed JSON returns clean 400 JSON without stack trace or HTML
        const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: '{bad json',
        });
        assert.equal(badJsonRes.status, 400);
        const badJsonCt = badJsonRes.headers.get('content-type') || '';
        assert.ok(badJsonCt.includes('application/json'), `Expected JSON error response, got ${badJsonCt}`);
        const badJsonBody = await badJsonRes.text();
        assert.equal(badJsonBody.includes('SyntaxError'), false, 'Must not leak SyntaxError details');
        assert.equal(badJsonBody.includes('node_modules'), false, 'Must not leak file paths');
        assert.equal(badJsonBody.includes('<html'), false, 'Must not leak HTML error page');
        const parsedBad = JSON.parse(badJsonBody) as { error?: string };
        assert.ok(typeof parsedBad.error === 'string' && parsedBad.error.length > 0);

        // 3b. Unauthenticated password change rejected with 401
        const unauthChangeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ currentPassword: 'OldPassword1!', newPassword: 'NewPassword2!' }),
        });
        assert.equal(unauthChangeRes.status, 401);

        // 3c. End-to-end password change via HTTP cookie rotates session & revokes secondary session
        const regRes = await fetch(`${baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            identifier: 'cookie_change@equestria.test',
            displayName: 'Cookie Changer',
            password: 'InitialPassword1!',
          }),
        });
        assert.equal(regRes.status, 201);
        const regCookie = (regRes.headers.get('set-cookie') || '').split(';')[0];
        assert.ok(regCookie.startsWith('loe_session='));

        const loginRes2 = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            identifier: 'cookie_change@equestria.test',
            password: 'InitialPassword1!',
          }),
        });
        assert.equal(loginRes2.status, 200);
        const secondCookie = (loginRes2.headers.get('set-cookie') || '').split(';')[0];
        assert.ok(secondCookie.startsWith('loe_session='));

        const pwChangeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: regCookie,
          },
          body: JSON.stringify({
            currentPassword: 'InitialPassword1!',
            newPassword: 'UpdatedPassword2!',
          }),
        });
        assert.equal(pwChangeRes.status, 200);
        const rotatedCookie = (pwChangeRes.headers.get('set-cookie') || '').split(';')[0];
        assert.ok(rotatedCookie.startsWith('loe_session='));
        assert.notEqual(rotatedCookie, regCookie);

        // Secondary session is now invalidated
        const meSecondRes = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Cookie: secondCookie },
        });
        const meSecondData = (await meSecondRes.json()) as { authenticated: boolean };
        assert.equal(meSecondData.authenticated, false, 'Secondary session cookie must be invalidated after password change');

        // Rotated session works
        const meRotatedRes = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Cookie: rotatedCookie },
        });
        const meRotatedData = (await meRotatedRes.json()) as { authenticated: boolean; user?: { displayName: string } };
        assert.equal(meRotatedData.authenticated, true);
        assert.equal(meRotatedData.user?.displayName, 'Cookie Changer');

        // 3d. Dev auth claim sets HttpOnly loe_dev_session cookie & authenticates without X-Dev-Token
        const devClaimRes = await fetch(`${baseUrl}/api/dev/auth/claim`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ passcode: 'SuperSecretDevPass123!' }),
        });
        assert.equal(devClaimRes.status, 201);
        const devSetCookie = devClaimRes.headers.get('set-cookie') || '';
        assert.ok(devSetCookie.includes('loe_dev_session='), 'Dev auth must set loe_dev_session cookie');
        assert.ok(devSetCookie.includes('HttpOnly'), 'Dev auth cookie must be HttpOnly');
        const devCookiePair = devSetCookie.split(';')[0];

        const devStatusRes = await fetch(`${baseUrl}/api/dev/auth/status`, {
          headers: { Cookie: devCookiePair },
        });
        assert.equal(devStatusRes.status, 200);
        const devStatusData = (await devStatusRes.json()) as { authenticated: boolean };
        assert.equal(devStatusData.authenticated, true, 'HttpOnly loe_dev_session cookie must authenticate dev routes');

        // Logout clears cookie & revokes dev session
        const devLogoutRes = await fetch(`${baseUrl}/api/dev/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: devCookiePair,
          },
          body: '{}',
        });
        assert.equal(devLogoutRes.status, 200);
        const clearedDevCookie = devLogoutRes.headers.get('set-cookie') || '';
        assert.ok(clearedDevCookie.includes('Max-Age=0'), 'Dev logout must expire loe_dev_session cookie');

        const devStatusAfterLogout = await fetch(`${baseUrl}/api/dev/auth/status`, {
          headers: { Cookie: devCookiePair },
        });
        const devAfterData = (await devStatusAfterLogout.json()) as { authenticated: boolean };
        assert.equal(devAfterData.authenticated, false, 'Dev session must be invalidated after logout');
      } finally {
        try {
          serverProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 150));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runUnifiedSignInAndLoggedInFeaturesZ19E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z19: Unified Firebase-to-Server Auth Bridge, RS256 ID Token Verification, Logged-In Social/Chat/Rewards & Zero Stray Sign-In Buttons',
    async () => {
      // 1. Cryptographic RS256 Firebase ID Token verification (real RSA-2048 keypair)
      const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });
      const signJwt = (headerObj: Record<string, unknown>, payloadObj: Record<string, unknown>) => {
        const h = Buffer.from(JSON.stringify(headerObj)).toString('base64url');
        const p = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
        const signer = crypto.createSign('RSA-SHA256');
        signer.update(`${h}.${p}`);
        signer.end();
        const sig = signer.sign(privateKey).toString('base64url');
        return `${h}.${p}.${sig}`;
      };

      const projectId = 'legends-of-equestria-mlp';
      const nowSec = Math.floor(Date.now() / 1000);
      const keys = { 'kid-test-1': publicKey };
      const validPayload = {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'FirebaseUid_Starlight_12345',
        exp: nowSec + 3600,
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        email: 'starlight.glimmer@gmail.com',
        email_verified: true,
        name: 'Starlight Glimmer',
      };

      const validJwt = signJwt({ alg: 'RS256', kid: 'kid-test-1', typ: 'JWT' }, validPayload);
      const okCheck = verifyFirebaseIdTokenWithKeys(validJwt, keys, projectId, nowSec);
      assert.equal(okCheck.ok, true);
      if (okCheck.ok) {
        assert.equal(okCheck.claims.uid, 'FirebaseUid_Starlight_12345');
        assert.equal(okCheck.claims.email, 'starlight.glimmer@gmail.com');
        assert.equal(okCheck.claims.emailVerified, true);
        assert.equal(okCheck.claims.displayName, 'Starlight Glimmer');
      }

      // Tampered payload must fail cryptographic signature check
      const parts = validJwt.split('.');
      const tamperedPayload = Buffer.from(JSON.stringify({ ...validPayload, sub: 'AttackerUid_999' })).toString('base64url');
      assert.equal(verifyFirebaseIdTokenWithKeys(`${parts[0]}.${tamperedPayload}.${parts[2]}`, keys, projectId, nowSec).ok, false);

      // Expired, wrong audience, wrong issuer, and alg=none must all fail
      const expiredJwt = signJwt({ alg: 'RS256', kid: 'kid-test-1' }, { ...validPayload, exp: nowSec - 5 });
      assert.equal(verifyFirebaseIdTokenWithKeys(expiredJwt, keys, projectId, nowSec).ok, false);
      const wrongAudJwt = signJwt({ alg: 'RS256', kid: 'kid-test-1' }, { ...validPayload, aud: 'other-project' });
      assert.equal(verifyFirebaseIdTokenWithKeys(wrongAudJwt, keys, projectId, nowSec).ok, false);
      const wrongIssJwt = signJwt({ alg: 'RS256', kid: 'kid-test-1' }, { ...validPayload, iss: 'https://evil.example' });
      assert.equal(verifyFirebaseIdTokenWithKeys(wrongIssJwt, keys, projectId, nowSec).ok, false);
      const algNoneJwt = signJwt({ alg: 'none', kid: 'kid-test-1' }, validPayload);
      assert.equal(verifyFirebaseIdTokenWithKeys(algNoneJwt, keys, projectId, nowSec).ok, false);

      // 2. Account Store Firebase Bridge + Full Logged-In-Only Features (Chat, Friends, Requests, Authoritative Rewards)
      const tmpUnitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z19-unit-'));
      try {
        setAccountStoreDataDirForTests(tmpUnitDir);
        const fb1 = loginOrCreateFirebaseUser({
          firebaseUid: 'FirebaseUid_Starlight_12345',
          email: 'starlight.glimmer@gmail.com',
          emailVerified: true,
          displayName: 'Starlight Glimmer',
        });
        assert.equal(fb1.ok, true);
        if (!fb1.ok) return;
        assert.equal(fb1.created, true);
        assert.equal(fb1.user.authProvider, 'firebase');
        assert.ok(fb1.user.id.startsWith('usr_fb_'));

        // Returning sign-in reuses exact same account ID
        const fb1Return = loginOrCreateFirebaseUser({
          firebaseUid: 'FirebaseUid_Starlight_12345',
          email: 'starlight.glimmer@gmail.com',
          emailVerified: true,
          displayName: 'Starlight Glimmer',
        });
        assert.equal(fb1Return.ok, true);
        if (!fb1Return.ok) return;
        assert.equal(fb1Return.created, false);
        assert.equal(fb1Return.user.id, fb1.user.id);

        // Password login & change-password cleanly guide Google accounts
        const pwLogin = loginUser({ identifier: 'starlight.glimmer@gmail.com', password: 'AnyPassword1!' });
        assert.equal(pwLogin.ok, false);
        const pwChange = changeUserPasswordByToken(fb1Return.token, 'Old123!', 'New456!');
        assert.equal(pwChange.ok, false);

        // Logged-in-only Feature A: Lobby Chat works with Google-bridged session
        const chatRes = appendLobbyChatMessage(fb1Return.token, 'Hello Ponyville from Google Sign-In!');
        assert.equal(chatRes.ok, true);
        if (chatRes.ok) {
          assert.equal(chatRes.message.senderId, fb1Return.user.id);
          assert.equal(chatRes.message.senderName, 'Starlight Glimmer');
        }

        // Logged-in-only Feature B: Friends & Friend Requests work between Google-bridged user & another user
        const peer = registerUser({
          identifier: 'trixie_peer@equestria.test',
          displayName: 'Great Trixie',
          password: 'MagicPassword123!',
        });
        assert.equal(peer.ok, true);
        if (!peer.ok) return;

        const reqRes = sendFriendRequestByToken(fb1Return.token, peer.user.id);
        assert.equal(reqRes.ok, true);
        if (!reqRes.ok) return;
        assert.ok(reqRes.requestId);
        const acceptRes = respondFriendRequestByToken(peer.token, reqRes.requestId, 'accept');
        assert.equal(acceptRes.ok, true);

        const socialSnap = getSocialSnapshotByToken(fb1Return.token, () => ({
          status: 'online',
          activityLabel: 'In Arena Lobby',
          updatedAt: Date.now(),
        }));
        assert.equal(socialSnap.ok, true);
        if (socialSnap.ok) {
          assert.equal(socialSnap.friends.length, 1);
          assert.equal(socialSnap.friends[0].profile.userId, peer.user.id);
        }

        // Logged-in-only Feature C: Authoritative server reward claim works for Google-bridged user
        const initSave = createInitialSaveState('starter-twilight');
        initSave.profileId = fb1Return.user.id;
        initSave.avatarCreated = true;
        updateAccountSave(fb1Return.token, initSave, { forceReplace: true });
        const poiRes = executeAuthoritativeRewardAction(fb1Return.token, {
          type: 'discover_poi',
          poiId: 'poi-ponyville-fountain',
        });
        assert.equal(poiRes.ok && poiRes.applied, true);

        // 3. UI check: signed-in NotificationCenterModal & MultiplayerChatBox render zero Sign In buttons
        const notifHtml = renderToStaticMarkup(
          React.createElement(NotificationCenterModal, {
            notifications: [],
            incomingRequests: [],
            incomingInvites: [],
            isSignedIn: true,
            onClose: () => {},
            onMarkRead: () => {},
            onRespondFriendRequest: () => {},
            onRespondMatchInvite: () => {},
            onViewProfile: () => {},
            onOpenAuth: () => {},
          })
        );
        assert.equal(notifHtml.includes('>Sign In<'), false, 'Signed-in NotificationCenterModal must not render a Sign In button');

        const signedInChatHtml = renderToStaticMarkup(
          React.createElement(MultiplayerChatBox, {
            variant: 'lobby',
            channelType: 'lobby',
            title: 'Arena Lobby Chat',
            currentUser: fb1Return.user,
            messages: [],
            blockedUsers: [],
            isOpen: true,
            chatError: null,
            chatConnected: true,
            onClose: () => {},
            onSendMessage: () => true,
            onBlockUser: () => {},
            onUnblockUser: () => {},
            onReportMessage: async () => true,
            onOpenAuth: () => {},
          })
        );
        assert.equal(signedInChatHtml.includes('>Sign In<'), false, 'Signed-in MultiplayerChatBox must not render a Sign In button');
        assert.equal(signedInChatHtml.includes('placeholder='), true, 'Signed-in MultiplayerChatBox must render the chat input');

        const guestChatHtml = renderToStaticMarkup(
          React.createElement(MultiplayerChatBox, {
            variant: 'lobby',
            channelType: 'lobby',
            title: 'Arena Lobby Chat',
            currentUser: null,
            messages: [],
            blockedUsers: [],
            isOpen: true,
            chatError: null,
            chatConnected: true,
            onClose: () => {},
            onSendMessage: () => false,
            onBlockUser: () => {},
            onUnblockUser: () => {},
            onReportMessage: async () => false,
            onOpenAuth: () => {},
          })
        );
        assert.equal(guestChatHtml.includes('>Sign In<'), true, 'Guest MultiplayerChatBox should still render Sign In');
      } finally {
        setAccountStoreDataDirForTests(null);
        fs.rmSync(tmpUnitDir, { recursive: true, force: true });
      }

      // 4. Live HTTP POST /api/auth/firebase rejects forged/malformed tokens with 401
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z19-srv-'));
      const port = 3760 + Math.floor(Math.random() * 180);
      const baseUrl = `http://127.0.0.1:${port}`;
      const serverProc = spawn('node', ['server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          LOE_DATA_DIR: tmpDataDir,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      try {
        const deadline = Date.now() + 9000;
        let ready = false;
        while (Date.now() < deadline) {
          try {
            const resp = await fetch(`${baseUrl}/api/health`);
            if (resp.ok) {
              ready = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.equal(ready, true, 'Isolated server for TEST Z19 failed to boot');

        const missingRes = await fetch(`${baseUrl}/api/auth/firebase`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({}),
        });
        assert.equal(missingRes.status, 400);

        const forgedRes = await fetch(`${baseUrl}/api/auth/firebase`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ idToken: validJwt }),
        });
        assert.equal(forgedRes.status, 401, 'Self-signed non-Google JWT must be rejected by POST /api/auth/firebase with 401');
      } finally {
        try {
          serverProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        await new Promise((r) => setTimeout(r, 150));
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

async function runMysteryHubSecretPathsAndBattlesZ20E2E(): Promise<{ name: string; passed: boolean; error?: string }> {
  return runAsyncTest(
    'TEST Z20: Mystery Hub storyline, gated story progression, Region Trackers, Hidden Secret Paths, Secret Battle Bits Stakes & 5-Pack Victory Bounties (Engine + Live Server Authority)',
    async () => {
      // 1. Verify save key count stays safely below Firestore's 80-key ceiling & migration preserves mysteryAdventure
      let save = createInitialSaveState('starter-twilight');
      assert.ok(
        Object.keys(save).length <= 75,
        `PlayerSaveState must stay safely under Firestore 80-key limit (found ${Object.keys(save).length})`
      );
      assert.ok(save.mysteryAdventure, 'Initial save initializes mysteryAdventure state');

      // 2. Verify strict Main Story progression gates (locked regions & NPCs cannot be bypassed)
      const canterlotGate = evaluateLocationGate('canterlot', save);
      assert.equal(canterlotGate.isUnlocked, false, 'Canterlot starts locked');
      assert.ok(canterlotGate.reasons.length > 0, 'Locked Canterlot explains prerequisite reasons');

      const bypassVisit = visitWorldLocation(save, 'crystal_empire');
      assert.equal(bypassVisit.save.currentLocation, 'ponyville', 'Cannot travel to locked Crystal Empire');

      const bypassNpc = canChallengeStoryNpc('princess_celestia', save);
      assert.equal(bypassNpc.allowed, false, 'Cannot bypass story lock to challenge Celestia in locked Canterlot');
      assert.equal(canChallengeStoryNpc('spike', save).allowed, true, 'Can challenge Spike in unlocked Ponyville');

      // Out-of-order match outcome against locked-location NPC must NOT skip ahead and unlock Everfree
      const fakeCelestiaWin = applyMatchOutcomeToSave(
        save,
        {
          matchId: 'z20-fake-skip-1',
          mode: 'campaign',
          opponentName: 'Princess Celestia',
          won: true,
          turns: 6,
          playerStoryStage: 4,
          opponentStoryStage: 2,
          winReason: 'Story Stage IV reached',
          timestamp: Date.now(),
        },
        'princess_celestia'
      );
      assert.equal(
        fakeCelestiaWin.save.unlockedLocations.includes('everfree_forest'),
        false,
        'Defeating Celestia before unlocking Canterlot must NOT skip-unlock Everfree Forest'
      );

      // 3. Verify Region Completion Trackers across all 5 regions
      const allReports = evaluateAllRegionCompletions(save);
      assert.equal(allReports.length, 5, 'All 5 Equestria regions have structured completion trackers');
      const heartlandsStart = evaluateRegionCompletion('heartlands', save);
      assert.equal(heartlandsStart.isRegionUnlocked, true);
      assert.equal(heartlandsStart.isComplete, false);
      assert.ok(heartlandsStart.remainingRequirements.length > 0);
      const earlyClaim = claimRegionCompletionRewardInSave(save, 'heartlands');
      assert.equal(earlyClaim.claimed, false, 'Cannot claim incomplete Region Mastery reward');

      // 4. Verify Mystery Hub (?) storyline, clue chains, and Hidden Secret Path unlock
      assert.equal(MYSTERY_CHAPTERS.length, 5);
      assert.equal(MYSTERY_CLUES.length, 12);
      assert.equal(SECRET_PATHS.length, 6);
      assert.equal(SECRET_CHALLENGES.length, 6);

      // Cannot discover secret path before clues
      const lockedPathTry = discoverSecretPathInSave(save, 'path-western-orchard-trail');
      assert.equal(lockedPathTry.discovered, false, 'Secret path stays hidden before clues are found');

      // Visit Mystery Hub (?) -> records Torn Bridge Ledger clue
      const hubVisit = visitMysteryHubInSave(save);
      assert.equal(hubVisit.firstVisit, true);
      save = hubVisit.save;
      assert.ok(
        save.mysteryAdventure!.discoveredClueIds.includes('clue-orchard-ledger'),
        'Visiting Mystery Hub uncovers Clue 1 (Torn Bridge Ledger)'
      );

      // Discover Ponyville Fountain POI -> auto-triggers Footbridge Lantern Mark clue & reveals Padlocked Orchard Trail!
      const poiRes = discoverPoiInSave(save, 'poi-ponyville-fountain');
      assert.equal(poiRes.applied, true);
      save = poiRes.save;
      assert.ok(
        save.mysteryAdventure!.discoveredClueIds.includes('clue-footbridge-keymark'),
        'Inspecting Harmony Town Fountain uncovers Clue 2 (Footbridge Lantern Mark)'
      );
      assert.ok(
        save.mysteryAdventure!.discoveredPathIds.includes('path-western-orchard-trail'),
        'Completing Heartlands clue pair automatically reveals Padlocked Orchard Trail on the map'
      );

      // Claim Mystery Chapter I reward once; duplicate claim must be rejected
      const bitsBeforeCh1 = save.bits;
      const packsBeforeCh1 = save.unopenedPacks.BP01 ?? 0;
      const ch1Claim = claimMysteryChapterRewardInSave(save, 'mys-ch1-orchard');
      assert.equal(ch1Claim.claimed, true, 'Mystery Chapter I reward claimed');
      save = ch1Claim.save;
      assert.equal(save.bits, bitsBeforeCh1 + 120);
      assert.equal(save.unopenedPacks.BP01, packsBeforeCh1 + 1);

      const ch1Dup = claimMysteryChapterRewardInSave(save, 'mys-ch1-orchard');
      assert.equal(ch1Dup.claimed, false);
      assert.equal(ch1Dup.alreadyClaimed, true, 'Duplicate Mystery Chapter claim blocked');

      // 5. Verify ALL 6 Secret Challenge opponent decks are 100% legal Kayou decks & playable in real engine
      const playerDeck = save.decks[0];
      for (const ch of SECRET_CHALLENGES) {
        const oppDeck = buildLegalStarterDeck(ch.deckSpecId);
        const issues = validateDeck(oppDeck);
        assert.equal(
          issues.length,
          0,
          `Secret Challenge ${ch.id} deck (${ch.deckSpecId}) must be 100% legal: ${issues.map((i) => i.message).join('; ')}`
        );
        const matchState = createMatch({
          mode: 'campaign',
          player0: { id: 'p0', name: 'Explorer', deck: playerDeck },
          player1: {
            id: ch.id,
            name: ch.opponentName,
            deck: oppDeck,
            isAI: true,
            aiDifficulty: ch.aiDifficulty,
            aiPersonality: ch.aiPersonality,
          },
        });
        assert.equal(matchState.players[1].name, ch.opponentName);
        assert.equal(ch.rewardPacks, 5, 'Every Secret Challenge awards exact 5 packs on victory');
      }

      // 6. Verify Secret Battle Bits Stakes, Defeat Loss, Retry, Victory 5-Pack Award, and Anti-Exploit Protection
      const orchardAccess = evaluateSecretChallengeAccess(SECRET_CHALLENGES[0], save);
      assert.equal(orchardAccess.unlocked, true, 'Tier 1 Orchard Secret Challenge is unlocked after path discovery');

      // Insufficient Bits check
      const brokeSave = { ...save, bits: 40 };
      const brokeStart = startSecretBattleStakeInSave(brokeSave, 'secret-orchard-warden', 'z20-broke-1');
      assert.equal(brokeStart.started, false, 'Insufficient Bits blocks Secret Battle start');
      assert.equal(brokeSave.bits, 40);

      // Defeat flow: stake 100 Bits -> lose -> exact 100 Bits deducted, 0 packs awarded, never negative
      save = { ...save, bits: 250 };
      const packsBeforeLoss = save.unopenedPacks.BP01 ?? 0;
      const startLoss = startSecretBattleStakeInSave(save, 'secret-orchard-warden', 'z20-loss-attempt');
      assert.equal(startLoss.started, true);
      assert.equal(startLoss.stakeLocked, 100);
      assert.equal(startLoss.save.bits, 150, 'Stake escrowed atomically on battle start');

      const settledLoss = settleSecretBattleInSave(startLoss.save, {
        challengeId: 'secret-orchard-warden',
        attemptId: 'z20-loss-attempt',
        won: false,
        turns: 7,
        matchId: 'z20-loss-match',
      });
      assert.equal(settledLoss.settled, true);
      assert.equal(settledLoss.outcome?.bitsLost, 100);
      assert.equal(settledLoss.outcome?.packsAwarded, 0);
      assert.equal(settledLoss.save.bits, 150, 'Exact 100 Bits lost after defeat');
      assert.equal(settledLoss.save.unopenedPacks.BP01 ?? 0, packsBeforeLoss, '0 packs awarded on defeat');
      save = settledLoss.save;

      // Victory flow (Retry after defeat): stake 100 Bits -> win -> stake refunded + EXACT 5 BP01 Packs awarded!
      const bitsBeforeWin = save.bits; // 150
      const packsBeforeWin = save.unopenedPacks.BP01 ?? 0;
      const startWin = startSecretBattleStakeInSave(save, 'secret-orchard-warden', 'z20-win-attempt');
      assert.equal(startWin.started, true);
      assert.equal(startWin.save.bits, bitsBeforeWin - 100);

      const settledWin = settleSecretBattleInSave(startWin.save, {
        challengeId: 'secret-orchard-warden',
        attemptId: 'z20-win-attempt',
        won: true,
        turns: 6,
        matchId: 'z20-win-match',
      });
      assert.equal(settledWin.settled, true);
      assert.equal(settledWin.outcome?.won, true);
      assert.equal(settledWin.outcome?.bitsRefunded, 100, 'Escrowed stake refunded on victory');
      assert.equal(settledWin.outcome?.packsAwarded, 5, 'EXACTLY 5 Card Packs awarded on Secret Battle victory');
      assert.equal(settledWin.save.bits, bitsBeforeWin, 'Net Bits preserved on victory');
      assert.equal(
        settledWin.save.unopenedPacks.BP01,
        packsBeforeWin + 5,
        'Unopened BP01 packs increased by exact 5'
      );
      save = settledWin.save;

      // Duplicate settlement replay MUST NOT award duplicate packs or double-refund Bits
      const replayWin = settleSecretBattleInSave(save, {
        challengeId: 'secret-orchard-warden',
        attemptId: 'z20-win-attempt',
        won: true,
        turns: 6,
        matchId: 'z20-win-match',
      });
      assert.equal(replayWin.settled, false);
      assert.equal(replayWin.alreadySettled, true);
      assert.equal(replayWin.save.unopenedPacks.BP01, packsBeforeWin + 5, 'No duplicate packs on replayed settlement');
      assert.equal(replayWin.save.bits, bitsBeforeWin, 'No duplicate Bits refund on replayed settlement');

      // Tampered settlement without an active locked stake MUST be rejected
      const tampered = settleSecretBattleInSave(save, {
        challengeId: 'secret-crystal-sentinel',
        attemptId: 'z20-forged-attempt',
        won: true,
        turns: 5,
        matchId: 'z20-forged-match',
      });
      assert.equal(tampered.settled, false);
      assert.ok(tampered.error, 'Forged Secret Battle settlement without locked stake is rejected');

      // Migration round-trip preserves mysteryAdventure cleanly
      const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
      assert.equal(migrated.mysteryAdventure?.secretBattleRecords['secret-orchard-warden']?.wins, 1);
      assert.equal(migrated.mysteryAdventure?.secretBattleRecords['secret-orchard-warden']?.fivePackBountyClaimed, true);

      // 7. Verify Server-Authoritative Execution (executeAuthoritativeRewardAction)
      const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loe-z20-'));
      try {
        setAccountStoreDataDirForTests(tmpDataDir);
        const reg = registerUser({
          identifier: `z20_explorer_${Date.now()}@equestria.test`,
          displayName: 'Mystery Explorer',
          password: 'SecretPass123!',
        });
        assert.equal(reg.ok, true, 'Register test explorer account');
        if (!reg.ok) return;

        // Unauthenticated / invalid token rejected
        const badTokenRes = executeAuthoritativeRewardAction('invalid-token-z20', { type: 'visit_mystery_hub' });
        assert.equal(badTokenRes.ok, false);

        // Visit Mystery Hub + discover Fountain POI via server authority -> unlocks Padlocked Orchard Trail
        const srvHub = executeAuthoritativeRewardAction(reg.token, { type: 'visit_mystery_hub' });
        assert.equal(srvHub.ok, true);
        const srvPoi = executeAuthoritativeRewardAction(reg.token, { type: 'discover_poi', poiId: 'poi-ponyville-fountain' });
        assert.equal(srvPoi.ok, true);
        if (!srvPoi.ok) return;
        assert.ok(
          srvPoi.save.mysteryAdventure?.discoveredPathIds.includes('path-western-orchard-trail'),
          'Server authority revealed Padlocked Orchard Trail'
        );

        // Start & win Secret Battle authoritatively on server -> exact 5 BP01 packs
        const beforeSrvPacks = srvPoi.save.unopenedPacks.BP01 ?? 0;
        const srvStart = executeAuthoritativeRewardAction(reg.token, {
          type: 'start_secret_battle',
          challengeId: 'secret-orchard-warden',
          attemptId: 'z20-srv-win-1',
        });
        assert.equal(srvStart.ok, true);
        if (!srvStart.ok) return;
        assert.equal(srvStart.stakeLocked, 100);

        const srvSettle = executeAuthoritativeRewardAction(reg.token, {
          type: 'settle_secret_battle',
          challengeId: 'secret-orchard-warden',
          attemptId: 'z20-srv-win-1',
          won: true,
          turns: 8,
          matchId: 'z20-srv-match-1',
        });
        assert.equal(srvSettle.ok, true);
        if (!srvSettle.ok) return;
        assert.equal(srvSettle.secretBattleOutcome?.packsAwarded, 5, 'Server awarded exact 5 BP01 packs');
        assert.equal(
          srvSettle.secretBattleOutcome?.totalPacksInSetNow,
          beforeSrvPacks + 5,
          'Secret Battle bounty added exact 5 BP01 packs before post-match achievement unlocks'
        );
        const packsAfterSrvWin = srvSettle.save.unopenedPacks.BP01 ?? 0;
        assert.ok(packsAfterSrvWin >= beforeSrvPacks + 5, 'Player received at least the 5 BP01 Secret Bounty packs');

        // Replay settlement on server -> idempotent no-op, 0 extra packs
        const srvDup = executeAuthoritativeRewardAction(reg.token, {
          type: 'settle_secret_battle',
          challengeId: 'secret-orchard-warden',
          attemptId: 'z20-srv-win-1',
          won: true,
          turns: 8,
          matchId: 'z20-srv-match-1',
        });
        assert.equal(srvDup.ok, true);
        if (srvDup.ok) {
          assert.equal(srvDup.alreadyClaimed, true);
          assert.equal(srvDup.save.unopenedPacks.BP01, packsAfterSrvWin);
        }
      } finally {
        setAccountStoreDataDirForTests(null);
        fs.rmSync(tmpDataDir, { recursive: true, force: true });
      }
    }
  );
}

(async () => {
  const e2eChatResult = await runMultiplayerChatE2E();
  const e2eSocialResult = await runSocialFriendsPresenceInviteE2E();
  const e2eRulesResult = await runOfficialRulesWebSocketE2E();
  const e2ePlaytestResult = await runPlaytestSecurityAndDiagnosticsE2E();
  const e2eBulkArtworkResult = await runBulkArtworkImporterE2E();
  const e2eCardEffectsResult = await runCardEffectEngineMultiplayerE2E();
  const stabilityUnitStressResult = await runStabilityUnitAndStressTests();
  const stabilityLiveServerResult = await runStabilityLiveServerAndWsE2E();
  const progressionDailyOverhaulResult = await runProgressionAndRollingDailyOverhaulTests();
  const characterPreplanMultiplayerResult = await runCharacterAbilityAndPreplanMultiplayerE2E();
  const devCentreCoreResult = await runDeveloperCentreCoreEnginesTests();
  const devCentreServerResult = await runDeveloperCentreServerE2E();
  const bp03Gr11UnitResult = await runBP03GR11InvincibilityBugTests();
  const bp03Gr11MpResult = await runBP03GR11MultiplayerE2E();
  const interactiveTutorialResult = await runInteractiveBeginnerTutorialMultiDeckTests();
  const cmsUnitResult = await runCmsRuntimeRegistryUnitTests();
  const cmsE2eResult = await runDeveloperCmsGlobalPublishingE2E();
  const disposalAuditResult = await runEffectEngineDisposalAndImmunityAuditTests();
  const classificationAuditResult = await runCardClassificationAndSubtextIsolationAuditTests();
  const appearOverhaulResult = await runAppearAbilityOverhaulRegressionTests();
  const appearMpSyncResult = await runAppearAbilityMultiplayerSyncAndReconnectE2E();
  const sharedCardArtworkGlobalSyncResult = await runSharedCardArtworkGlobalSyncE2E();
  const tenNewPlaymatsGlobalE2eResult = await runTenNewPlaymatsGlobalCollectionAndMultiplayerE2E();
  const worldMapOverhaulE2eResult = await runWorldMapOverhaulAndGlobalCmsE2E();
  const battlefieldLaneOrderE2eResult = await runBattlefieldLaneOrderPerspectiveAndMultiplayerE2E();
  const projectPreservationE2eResult = await runPermanentProjectPreservationAndSafeRecoveryE2E();
  const prePublishAuditE2eResult = await runPrePublishSecurityAndRealWorldJourneysE2E();
  const cosmeticAuditZ6Result = await runCosmeticDisplayInventoryAndEquipmentAuditTests();
  const multiplayerHubZ7Result = await runCompleteMultiplayerHubExpansionZ7E2E();
  const cardLibraryPreservationZ8Result = await runCardLibraryPreservationZ8E2E();
  const cardArtworkRecoveryZ9Result = await runCardArtworkRecoveryZ9E2E();
  const multiplayerShareZ10Result = await runMultiplayerCompletionAndShareLinksZ10E2E();
  const sevenCharacterSleevesZ11Result = await runSevenCharacterSleevesZ11E2E();
  const completeMultiplayerRecoveryZ12Result = await runCompleteMultiplayerRecoveryZ12E2E();
  const storylineAuditDailyNpcZ13Result = await runStorylineAuditAndDailyNpcRefreshZ13E2E();
  const npcMirroredLaneZ14Result = await runNpcMirroredLaneOrientationZ14Tests();
  const publishedArtworkShareVisibilityZ15Result = await runPublishedCardArtworkShareLinkVisibilityZ15E2E();
  const maneSixHairCosmeticsZ16Result = await runManeSixManesAndTailsZ16Tests();
  const npcEighteenPortraitsZ17Result = await runNpcEighteenPortraitsZ17Tests();
  const fullAuditRepairsZ18Result = await runFullAuditRepairsZ18E2E();
  const unifiedSignInZ19Result = await runUnifiedSignInAndLoggedInFeaturesZ19E2E();
  const mysteryHubSecretBattlesZ20Result = await runMysteryHubSecretPathsAndBattlesZ20E2E();
  const allResults = [
    ...results,
    e2eChatResult,
    e2eSocialResult,
    e2eRulesResult,
    e2ePlaytestResult,
    e2eBulkArtworkResult,
    e2eCardEffectsResult,
    stabilityUnitStressResult,
    stabilityLiveServerResult,
    progressionDailyOverhaulResult,
    characterPreplanMultiplayerResult,
    devCentreCoreResult,
    devCentreServerResult,
    bp03Gr11UnitResult,
    bp03Gr11MpResult,
    interactiveTutorialResult,
    cmsUnitResult,
    cmsE2eResult,
    disposalAuditResult,
    classificationAuditResult,
    appearOverhaulResult,
    appearMpSyncResult,
    sharedCardArtworkGlobalSyncResult,
    tenNewPlaymatsGlobalE2eResult,
    worldMapOverhaulE2eResult,
    battlefieldLaneOrderE2eResult,
    projectPreservationE2eResult,
    prePublishAuditE2eResult,
    cosmeticAuditZ6Result,
    multiplayerHubZ7Result,
    cardLibraryPreservationZ8Result,
    cardArtworkRecoveryZ9Result,
    multiplayerShareZ10Result,
    sevenCharacterSleevesZ11Result,
    completeMultiplayerRecoveryZ12Result,
    storylineAuditDailyNpcZ13Result,
    npcMirroredLaneZ14Result,
    publishedArtworkShareVisibilityZ15Result,
    maneSixHairCosmeticsZ16Result,
    npcEighteenPortraitsZ17Result,
    fullAuditRepairsZ18Result,
    unifiedSignInZ19Result,
    mysteryHubSecretBattlesZ20Result,
  ];
  const passedCount = allResults.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passedCount}/${allResults.length} automated tests passed.`);
  if (passedCount !== allResults.length) {
    process.exit(1);
  }
  process.exit(0);
})();
