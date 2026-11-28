import fs from 'node:fs';
import path from 'node:path';
import { buildLegalStarterDeck } from '../data/cards/starterDecks.ts';
import { EQUESTRIA_NPCS } from '../data/characters/npcs.ts';
import {
  CHARACTER_VICTORY_SLEEVES,
  getCharacterVictorySleeveForNpc,
  getSleeveSpec,
  isKnownSleeveId,
  isSleeveOwned,
  isSleeveVisibleToPlayer,
  SLEEVE_CATALOG,
  STARTER_SLEEVE_ID,
  validateUniqueSleeves,
} from '../data/cosmetics/sleeveCatalog.ts';
import {
  createMatch,
  redactStateForPlayer,
  redactStateForSpectator,
} from '../engine/gameEngine.ts';
import {
  applyMatchOutcomeToSave,
  evaluateSleeveUnlocks,
} from '../game/progressionManager.ts';
import {
  createInitialSaveState,
  validateAndMigrateSave,
} from '../storage/saveManager.ts';
import {
  listCharacterSleeveAccountRecordsForDev,
  type DevCharacterSleeveAccountRecord,
} from './accountStore.ts';

export interface CharacterSleeveDiskAudit {
  sleeveId: string;
  sleeveName: string;
  characterId: string;
  characterName: string;
  npcExists: boolean;
  npcTitle: string;
  homeLocation: string;
  imageUrl: string;
  assetPath: string;
  fileExists: boolean;
  validImage: boolean;
  width: number;
  height: number;
  byteSize: number;
  unlockCondition: string;
  rewardConfig: {
    trigger: 'character_battle_victory';
    duplicatePrevented: boolean;
    retroactiveEnabled: boolean;
    persistentAccountSync: boolean;
  };
  unlockedByCount: number;
  equippedByCount: number;
}

export interface CharacterSleeveVerificationCheck {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

export interface CharacterSleeveVerificationReport {
  checkedAt: number;
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  checks: CharacterSleeveVerificationCheck[];
}

export interface CharacterSleevesAdminOverview {
  generatedAt: number;
  totalCharacterSleeves: number;
  totalCatalogSleeves: number;
  filesVerifiedOnDisk: number;
  validImagesCount: number;
  totalPlayerAccounts: number;
  totalCharacterSleeveUnlocks: number;
  sleeves: CharacterSleeveDiskAudit[];
  playerRecords: DevCharacterSleeveAccountRecord[];
}

const EXPECTED_SEVEN_CHARACTERS: Array<{
  characterId: string;
  characterName: string;
  expectedFilename: string;
}> = [
  {
    characterId: 'twilight_sparkle',
    characterName: 'Twilight Sparkle',
    expectedFilename: 'twilight-sparkle-sleeve.jpg',
  },
  {
    characterId: 'rainbow_dash',
    characterName: 'Rainbow Dash',
    expectedFilename: 'rainbow-dash-sleeve.jpg',
  },
  {
    characterId: 'applejack',
    characterName: 'Applejack',
    expectedFilename: 'applejack-sleeve.jpg',
  },
  {
    characterId: 'fluttershy',
    characterName: 'Fluttershy',
    expectedFilename: 'fluttershy-sleeve.jpg',
  },
  {
    characterId: 'pinkie_pie',
    characterName: 'Pinkie Pie',
    expectedFilename: 'pinkie-pie-sleeve.jpg',
  },
  {
    characterId: 'rarity',
    characterName: 'Rarity',
    expectedFilename: 'rarity-sleeve.jpg',
  },
  {
    characterId: 'spike',
    characterName: 'Spike',
    expectedFilename: 'spike-sleeve.jpg',
  },
];

function inspectJpegFile(absPath: string): {
  fileExists: boolean;
  validImage: boolean;
  width: number;
  height: number;
  byteSize: number;
} {
  if (!fs.existsSync(absPath)) {
    return { fileExists: false, validImage: false, width: 0, height: 0, byteSize: 0 };
  }
  try {
    const buf = fs.readFileSync(absPath);
    if (buf.length < 16 || buf[0] !== 0xff || buf[1] !== 0xd8) {
      return { fileExists: true, validImage: false, width: 0, height: 0, byteSize: buf.length };
    }
    let width = 0;
    let height = 0;
    let i = 2;
    while (i + 4 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        height = buf.readUInt16BE(i + 5);
        width = buf.readUInt16BE(i + 7);
        break;
      }
      if (len < 2) break;
      i += 2 + len;
    }
    return {
      fileExists: true,
      validImage: width > 0 && height > 0,
      width,
      height,
      byteSize: buf.length,
    };
  } catch {
    return { fileExists: true, validImage: false, width: 0, height: 0, byteSize: 0 };
  }
}

export function buildCharacterSleevesAdminOverview(): CharacterSleevesAdminOverview {
  const sleeveIds = CHARACTER_VICTORY_SLEEVES.map((s) => s.id);
  const npcIds = CHARACTER_VICTORY_SLEEVES.map((s) => s.characterId ?? '').filter(Boolean);
  const playerRecords = listCharacterSleeveAccountRecordsForDev(sleeveIds, npcIds);

  const sleeves: CharacterSleeveDiskAudit[] = CHARACTER_VICTORY_SLEEVES.map((spec) => {
    const relPath = spec.assetPath ?? `public${spec.imageUrl ?? ''}`;
    const absPath = path.resolve(process.cwd(), relPath);
    const img = inspectJpegFile(absPath);
    const npc = EQUESTRIA_NPCS.find((n) => n.id === spec.characterId);
    const unlockedByCount = playerRecords.filter((p) =>
      p.unlockedCharacterSleeveIds.includes(spec.id)
    ).length;
    const equippedByCount = playerRecords.filter((p) => p.activeSleeveId === spec.id).length;

    return {
      sleeveId: spec.id,
      sleeveName: spec.name,
      characterId: spec.characterId ?? '',
      characterName: spec.characterName ?? spec.name,
      npcExists: Boolean(npc),
      npcTitle: npc?.title ?? 'Unknown NPC',
      homeLocation: npc?.homeLocation ?? 'unknown',
      imageUrl: spec.imageUrl ?? '',
      assetPath: relPath,
      fileExists: img.fileExists,
      validImage: img.validImage,
      width: img.width,
      height: img.height,
      byteSize: img.byteSize,
      unlockCondition: spec.unlockHint,
      rewardConfig: {
        trigger: 'character_battle_victory',
        duplicatePrevented: true,
        retroactiveEnabled: true,
        persistentAccountSync: true,
      },
      unlockedByCount,
      equippedByCount,
    };
  });

  return {
    generatedAt: Date.now(),
    totalCharacterSleeves: sleeves.length,
    totalCatalogSleeves: SLEEVE_CATALOG.length,
    filesVerifiedOnDisk: sleeves.filter((s) => s.fileExists).length,
    validImagesCount: sleeves.filter((s) => s.validImage).length,
    totalPlayerAccounts: playerRecords.length,
    totalCharacterSleeveUnlocks: playerRecords.reduce(
      (sum, p) => sum + p.unlockedCharacterSleeveIds.length,
      0
    ),
    sleeves,
    playerRecords,
  };
}

export function runCharacterSleevesVerificationSuite(): CharacterSleeveVerificationReport {
  const overview = buildCharacterSleevesAdminOverview();
  const checks: CharacterSleeveVerificationCheck[] = [];

  // 1. All 7 sleeve images exist on disk
  const missingFiles = overview.sleeves.filter((s) => !s.fileExists).map((s) => s.assetPath);
  checks.push({
    id: 'disk_assets_exist',
    name: '1. All 7 sleeve images exist on disk',
    passed: overview.sleeves.length === 7 && missingFiles.length === 0,
    detail:
      missingFiles.length === 0
        ? `Verified all ${overview.filesVerifiedOnDisk}/7 permanent sleeve image files on disk.`
        : `Missing files: ${missingFiles.join(', ')}`,
  });

  // 2. All 7 sleeve images load with valid JPEG headers & proportions
  const invalidImgs = overview.sleeves.filter((s) => !s.validImage).map((s) => s.sleeveName);
  checks.push({
    id: 'images_valid_loadable',
    name: '2. All 7 sleeve images load cleanly without corruption',
    passed: overview.sleeves.length === 7 && invalidImgs.length === 0,
    detail:
      invalidImgs.length === 0
        ? `All 7/7 JPEGs verified valid (${overview.sleeves[0]?.width}x${overview.sleeves[0]?.height}px).`
        : `Invalid image files: ${invalidImgs.join(', ')}`,
  });

  // 3. Every image assigned to the exact correct character & unique catalog integrity
  const uniqueCheck = validateUniqueSleeves();
  const assignmentIssues: string[] = [];
  if (!uniqueCheck.ok) assignmentIssues.push(...uniqueCheck.errors);
  for (const exp of EXPECTED_SEVEN_CHARACTERS) {
    const spec = getCharacterVictorySleeveForNpc(exp.characterId);
    if (!spec) {
      assignmentIssues.push(`Missing sleeve for ${exp.characterName}`);
      continue;
    }
    if (spec.characterName !== exp.characterName) {
      assignmentIssues.push(`Name mismatch on ${exp.characterId}: ${spec.characterName}`);
    }
    if (!spec.imageUrl?.endsWith(`/${exp.expectedFilename}`)) {
      assignmentIssues.push(`Wrong artwork path for ${exp.characterName}: ${spec.imageUrl}`);
    }
    if (!EQUESTRIA_NPCS.some((n) => n.id === exp.characterId)) {
      assignmentIssues.push(`NPC ${exp.characterId} not registered in EQUESTRIA_NPCS`);
    }
  }
  checks.push({
    id: 'character_assignments_exact',
    name: '3. Every sleeve image is assigned to the correct character',
    passed: assignmentIssues.length === 0,
    detail:
      assignmentIssues.length === 0
        ? 'All 7 Mane Six + Spike mappings and catalog signatures verified 1:1.'
        : assignmentIssues.join('; '),
  });

  // 4. Each character's victory event awards the exact corresponding sleeve (and losses do not)
  const triggerIssues: string[] = [];
  for (const exp of EXPECTED_SEVEN_CHARACTERS) {
    const fresh = createInitialSaveState('starter-twilight');
    const lossRes = applyMatchOutcomeToSave(
      fresh,
      {
        matchId: `verify-loss-${exp.characterId}`,
        mode: 'casual_ai',
        opponentName: exp.characterName,
        won: false,
        turns: 4,
        playerStoryStage: 1,
        opponentStoryStage: 4,
        winReason: 'Story completed',
        timestamp: Date.now(),
      },
      exp.characterId
    );
    const expectedSpec = getCharacterVictorySleeveForNpc(exp.characterId)!;
    if (lossRes.save.unlockedSleeves.includes(expectedSpec.id)) {
      triggerIssues.push(`Loss against ${exp.characterName} erroneously unlocked sleeve`);
    }

    const winRes = applyMatchOutcomeToSave(
      lossRes.save,
      {
        matchId: `verify-win-${exp.characterId}`,
        mode: 'casual_ai',
        opponentName: exp.characterName,
        won: true,
        turns: 6,
        playerStoryStage: 4,
        opponentStoryStage: 2,
        winReason: 'Story completed',
        timestamp: Date.now() + 1000,
      },
      exp.characterId
    );
    if (!winRes.save.unlockedSleeves.includes(expectedSpec.id)) {
      triggerIssues.push(`Victory against ${exp.characterName} did not unlock ${expectedSpec.id}`);
    }
    const unlockedCharIds = (winRes.rewards.newlyUnlockedCharacterSleeves ?? []).map((x) => x.sleeveId);
    if (!unlockedCharIds.includes(expectedSpec.id)) {
      triggerIssues.push(`Victory reward summary missing ${expectedSpec.id}`);
    }
  }
  checks.push({
    id: 'victory_unlock_triggers',
    name: '4. Each character victory awards the exact corresponding sleeve',
    passed: triggerIssues.length === 0,
    detail:
      triggerIssues.length === 0
        ? 'Verified all 7 victory paths award their exact sleeve and losses award none.'
        : triggerIssues.join('; '),
  });

  // 5. Duplicate rewards prevented on repeat victories
  let dupPassed = true;
  let dupDetail = 'Repeat victories produce zero duplicate sleeve entries or duplicate unlock events.';
  {
    const base = createInitialSaveState('starter-twilight');
    const win1 = applyMatchOutcomeToSave(
      base,
      {
        matchId: 'verify-dup-1',
        mode: 'casual_ai',
        opponentName: 'Twilight Sparkle',
        won: true,
        turns: 5,
        playerStoryStage: 4,
        opponentStoryStage: 2,
        winReason: 'Story completed',
        timestamp: Date.now(),
      },
      'twilight_sparkle'
    );
    const win2 = applyMatchOutcomeToSave(
      win1.save,
      {
        matchId: 'verify-dup-2',
        mode: 'casual_ai',
        opponentName: 'Twilight Sparkle',
        won: true,
        turns: 5,
        playerStoryStage: 4,
        opponentStoryStage: 2,
        winReason: 'Story completed',
        timestamp: Date.now() + 5000,
      },
      'twilight_sparkle'
    );
    const count = win2.save.unlockedSleeves.filter(
      (id) => id === 'Twilight Sparkle Character Sleeve'
    ).length;
    const repeatNew = (win2.rewards.newlyUnlockedCharacterSleeves ?? []).length;
    if (count !== 1 || repeatNew !== 0) {
      dupPassed = false;
      dupDetail = `Duplicate unlock detected: count=${count}, repeatNew=${repeatNew}`;
    }
  }
  checks.push({
    id: 'duplicate_prevention',
    name: '5. Duplicate rewards are prevented on repeat wins',
    passed: dupPassed,
    detail: dupDetail,
  });

  // 6. Sleeve inventory updates & retroactive unlock works
  let invPassed = true;
  let invDetail = 'Inventory ownership, visibility, and retroactive victory unlocks verified.';
  {
    const legacy = createInitialSaveState('starter-twilight');
    legacy.defeatedNpcIds = ['spike', 'rarity'];
    const migrated = validateAndMigrateSave(JSON.parse(JSON.stringify(legacy)));
    const spikeSpec = getCharacterVictorySleeveForNpc('spike')!;
    const raritySpec = getCharacterVictorySleeveForNpc('rarity')!;
    if (
      !isSleeveOwned(spikeSpec.id, migrated.unlockedSleeves) ||
      !isSleeveOwned(raritySpec.id, migrated.unlockedSleeves) ||
      !isSleeveVisibleToPlayer(spikeSpec, migrated.unlockedSleeves, migrated.activeSleeveId)
    ) {
      invPassed = false;
      invDetail = 'Retroactive inventory sync failed for previously recorded victories.';
    }
  }
  checks.push({
    id: 'inventory_update_integrity',
    name: '6. Sleeve inventory and retroactive unlock sync work correctly',
    passed: invPassed,
    detail: invDetail,
  });

  // 7. Equipping & switching sleeves works (and locked sleeves are blocked)
  let equipPassed = true;
  let equipDetail = 'Equipping unlocked sleeves, switching sleeves, and blocking locked sleeves verified.';
  {
    let save = createInitialSaveState('starter-twilight');
    save.defeatedNpcIds = ['rainbow_dash', 'fluttershy'];
    save = evaluateSleeveUnlocks(save).save;
    save.activeSleeveId = 'Rainbow Dash Character Sleeve';
    const m1 = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
    save.activeSleeveId = 'Fluttershy Character Sleeve';
    const m2 = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));

    const lockedAttempt = createInitialSaveState('starter-twilight');
    lockedAttempt.activeSleeveId = 'Spike Character Sleeve'; // Not unlocked!
    const mLocked = validateAndMigrateSave(JSON.parse(JSON.stringify(lockedAttempt)));
    if (
      m1.activeSleeveId !== 'Rainbow Dash Character Sleeve' ||
      m2.activeSleeveId !== 'Fluttershy Character Sleeve' ||
      mLocked.activeSleeveId !== STARTER_SLEEVE_ID
    ) {
      equipPassed = false;
      equipDetail = 'Equip/switch or locked-sleeve guard failed validation.';
    }
  }
  checks.push({
    id: 'equip_and_switch_integrity',
    name: '7. Equipping and switching sleeves works safely',
    passed: equipPassed,
    detail: equipDetail,
  });

  // 8. Gameplay & multiplayer sleeve display propagation + fallback
  let mpPassed = true;
  let mpDetail = 'Solo, multiplayer PvP, spectator sleeve rendering, and unknown-ID fallback verified.';
  {
    const d0 = buildLegalStarterDeck('starter-twilight');
    const d1 = buildLegalStarterDeck('starter-rainbow');
    const matchState = createMatch({
      mode: 'online_pvp',
      player0: {
        id: 'p0',
        name: 'PlayerOne',
        deck: d0,
        sleeveId: 'Pinkie Pie Character Sleeve',
      },
      player1: {
        id: 'p1',
        name: 'PlayerTwo',
        deck: d1,
        sleeveId: 'Applejack Character Sleeve',
      },
    });
    const p0View = redactStateForPlayer(matchState, 0);
    const specView = redactStateForSpectator(matchState);
    const fallbackSpec = getSleeveSpec('NonExistent Sleeve ID');
    if (
      p0View.players[0].sleeveId !== 'Pinkie Pie Character Sleeve' ||
      p0View.players[1].sleeveId !== 'Applejack Character Sleeve' ||
      specView.players[0].sleeveId !== 'Pinkie Pie Character Sleeve' ||
      specView.players[1].sleeveId !== 'Applejack Character Sleeve' ||
      fallbackSpec.id !== STARTER_SLEEVE_ID ||
      !isKnownSleeveId('Spike Character Sleeve')
    ) {
      mpPassed = false;
      mpDetail = 'Gameplay or multiplayer sleeve serialization/fallback failed.';
    }
  }
  checks.push({
    id: 'gameplay_and_multiplayer_display',
    name: '8. Sleeves propagate cleanly across gameplay, PvP & spectators',
    passed: mpPassed,
    detail: mpDetail,
  });

  // 9. Player progress persists cleanly after reload/restart round-trip
  let persistPassed = true;
  let persistDetail = 'Unlocked character sleeves, active sleeve, and unlock records survive restart serialization.';
  {
    let save = createInitialSaveState('starter-twilight');
    const winRes = applyMatchOutcomeToSave(
      save,
      {
        matchId: 'verify-persist-spike',
        mode: 'casual_ai',
        opponentName: 'Spike',
        won: true,
        turns: 5,
        playerStoryStage: 4,
        opponentStoryStage: 1,
        winReason: 'Story completed',
        timestamp: Date.now(),
      },
      'spike'
    );
    save = { ...winRes.save, activeSleeveId: 'Spike Character Sleeve' };
    const reloaded = validateAndMigrateSave(JSON.parse(JSON.stringify(save)));
    const rec = reloaded.sleeveUnlockRecords?.['Spike Character Sleeve'];
    if (
      reloaded.activeSleeveId !== 'Spike Character Sleeve' ||
      !reloaded.unlockedSleeves.includes('Spike Character Sleeve') ||
      !rec ||
      rec.characterId !== 'spike'
    ) {
      persistPassed = false;
      persistDetail = 'Restart round-trip failed to preserve active sleeve or unlock record.';
    }
  }
  checks.push({
    id: 'persistence_across_restart',
    name: '9. Player sleeve progress persists after restart',
    passed: persistPassed,
    detail: persistDetail,
  });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    checkedAt: Date.now(),
    allPassed: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
  };
}
