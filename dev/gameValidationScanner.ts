import { ACHIEVEMENTS, CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign.ts';
import { buildCatalogClassificationAudit } from '../data/cards/cardClassification.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import { resolveCardArtwork } from '../data/cards/cardArtworkManifest.ts';
import { COSMETIC_CATALOG, SKIN_CATALOG, validateCosmeticRegistry } from '../data/cosmetics/cosmeticCatalog.ts';
import { SLEEVE_CATALOG, validateUniqueSleeves } from '../data/cosmetics/sleeveCatalog.ts';
import { EQUESTRIA_LOCATIONS, EQUESTRIA_REGIONS } from '../data/locations/equestriaLocations.ts';
import {
  UNIFIED_UNLOCKABLES_CATALOG,
  validateUnifiedProgressionRegistry,
} from '../data/progression/unlockablesRegistry.ts';
import { analyzeCardEffectCoverage, buildCharacterAbilityAuditReport } from '../engine/cardEffectCatalog.ts';
import { runStorylineIntegrityScan } from '../game/storylineIntegrityScanner.ts';
import { createInitialSaveState, validateAndMigrateSave } from '../storage/saveManager.ts';
import type { CardImageOverride, CardSubtype, KayouCard } from '../types/card.ts';
import type {
  ValidationCategory,
  ValidationFinding,
  ValidationScanReport,
  ValidationSeverity,
} from '../types/devCentre.ts';
import { stabilityMonitor } from '../utils/stabilityMonitor.ts';

export const ALL_VALIDATION_CATEGORIES: ValidationCategory[] = [
  'card_database',
  'card_mechanics',
  'story_progression',
  'cosmetics_unlockables',
  'game_systems',
];

const VALID_SUBTYPES = new Set<CardSubtype>([
  'character',
  'main-character',
  'story',
  'event',
  'item',
  'scene',
  'token',
]);

export interface ValidationScanOptions {
  categories?: ValidationCategory[];
  customImages?: Record<string, CardImageOverride>;
  /** Optional synthetic card override list used by automated tests to prove scanner defect detection */
  overrideCardsForTest?: KayouCard[];
}

export function runGameValidationScan(options: ValidationScanOptions = {}): ValidationScanReport {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const categoriesRun = options.categories && options.categories.length > 0 ? options.categories : ALL_VALIDATION_CATEGORIES;
  const customImages = options.customImages ?? {};
  const findings: ValidationFinding[] = [];

  const cards = options.overrideCardsForTest ?? cardDB.getAllCards();
  let cardsWithArtwork = 0;
  let cardsMissingArtwork = 0;
  let characterAbilitiesAudited = 0;

  const pushFinding = (f: Omit<ValidationFinding, 'id'>) => {
    findings.push({
      ...f,
      id: `${f.category}:${f.severity}:${f.itemId}:${findings.length + 1}`,
    });
  };

  // -------------------------------------------------------------------------
  // 1. Card Database Audit
  // -------------------------------------------------------------------------
  if (categoriesRun.includes('card_database')) {
    const seenIds = new Set<string>();
    const byNumber = new Map<string, KayouCard[]>();

    for (const card of cards) {
      if (seenIds.has(card.id)) {
        pushFinding({
          category: 'card_database',
          severity: 'critical',
          affectedSystem: 'Card Database',
          itemId: card.id,
          itemLabel: `${card.cardNumber} · ${card.name}`,
          title: 'Duplicate internal card ID detected',
          explanation: `Multiple catalog entries share internal ID "${card.id}".`,
          suggestedFix: 'Deduplicate the source catalog or assign a distinct setCode::cardNumber key.',
        });
      }
      seenIds.add(card.id);

      const list = byNumber.get(card.cardNumber) ?? [];
      list.push(card);
      byNumber.set(card.cardNumber, list);

      if (!card.name || !card.cardNumber || !card.setCode || !card.rarity) {
        pushFinding({
          category: 'card_database',
          severity: 'high',
          affectedSystem: 'Card Database',
          itemId: card.id,
          itemLabel: card.cardNumber || card.id,
          title: 'Missing required card metadata field',
          explanation: `Card "${card.id}" is missing one or more required fields (name, cardNumber, setCode, rarity).`,
          suggestedFix: 'Inspect and populate the missing field in the Card Editor.',
        });
      }

      if (!VALID_SUBTYPES.has(card.subtype)) {
        pushFinding({
          category: 'card_database',
          severity: 'critical',
          affectedSystem: 'Card Database',
          itemId: card.id,
          itemLabel: `${card.cardNumber} · ${card.name}`,
          title: `Invalid card subtype "${String(card.subtype)}"`,
          explanation: 'Unknown card subtypes break placement validation and deck legality.',
          suggestedFix: 'Correct card subtype to character, main-character, event, item, scene, story, or token.',
        });
      }

      if (card.harmonyCost < 0 || card.inspiration < 0) {
        pushFinding({
          category: 'card_database',
          severity: 'high',
          affectedSystem: 'Card Database',
          itemId: card.id,
          itemLabel: `${card.cardNumber} · ${card.name}`,
          title: 'Negative card stat detected',
          explanation: `Card has Harmony Cost=${card.harmonyCost}, Inspiration=${card.inspiration}.`,
          suggestedFix: 'Fix stats to non-negative integers via Card Editor.',
        });
      }

      const art = resolveCardArtwork(card, customImages);
      if (art) {
        cardsWithArtwork++;
      } else {
        cardsMissingArtwork++;
      }
    }

    for (const [num, matches] of byNumber.entries()) {
      if (matches.length > 1) {
        pushFinding({
          category: 'card_database',
          severity: 'medium',
          affectedSystem: 'Card Database',
          itemId: num,
          itemLabel: num,
          title: `Card number shared across ${matches.length} records`,
          explanation: `Card number "${num}" appears in sets: ${matches.map((m) => m.setCode).join(', ')}.`,
          suggestedFix: 'Verify whether this is an intentional reprint across sets or an accidental duplicate.',
        });
      }
    }

    if (cardsMissingArtwork > 0) {
      pushFinding({
        category: 'card_database',
        severity: 'info',
        affectedSystem: 'Card Artwork Manifest',
        itemId: 'artwork-coverage',
        itemLabel: `${cardsWithArtwork}/${cards.length} Cards with Artwork`,
        title: `${cardsMissingArtwork} cards currently use procedural card artwork fallback`,
        explanation: `${cardsWithArtwork} cards have official/imported artwork; ${cardsMissingArtwork} cards do not yet have uploaded artwork files.`,
        suggestedFix: 'Use the Bulk Card Artwork Importer (Card Database tab) or add files to public/assets/aistudio/ to increase artwork coverage.',
      });
    }

    const classAudit = buildCatalogClassificationAudit(cards);
    if (classAudit.manualReviewCards.length > 0) {
      pushFinding({
        category: 'card_database',
        severity: 'info',
        affectedSystem: 'Card Classification Audit',
        itemId: 'classification-manual-review',
        itemLabel: `${classAudit.manualReviewCards.length} Cards Flagged for Review`,
        title: `${classAudit.manualReviewCards.length} card(s) flagged for optional manual classification review`,
        explanation: `Authoritative classifier normalized ${classAudit.falsePetCharactersFixed.length} false-Pet Character(s), ${classAudit.falsePetNonCharactersFixed.length} false-Pet non-Character(s), and preserved ${classAudit.manualReviewCards.length} thematic Event/Item tag(s) pending physical card verification.`,
        suggestedFix: 'Open Card Database -> Classification Audit & Corrections tab to inspect evidence and save explicit developer overrides if needed.',
      });
    }
  } else {
    for (const card of cards) {
      if (resolveCardArtwork(card, customImages)) cardsWithArtwork++;
      else cardsMissingArtwork++;
    }
  }

  // -------------------------------------------------------------------------
  // 2. Card Mechanics & Effect Engine Audit
  // -------------------------------------------------------------------------
  if (categoriesRun.includes('card_mechanics')) {
    const coverage = analyzeCardEffectCoverage();
    const charReport = buildCharacterAbilityAuditReport();
    characterAbilitiesAudited = charReport.abilityUniqueCharacters;

    const missingCount = coverage.byStatus.MISSING_IMPLEMENTATION + coverage.byStatus.UNSUPPORTED;
    if (missingCount > 0) {
      pushFinding({
        category: 'card_mechanics',
        severity: 'high',
        affectedSystem: 'Card Effect Engine',
        itemId: 'missing-effects',
        itemLabel: `${missingCount} Cards`,
        title: `${missingCount} card(s) have missing or unsupported effect implementations`,
        explanation: 'Some cards in the catalog did not compile into executable engine instructions.',
        suggestedFix: 'Inspect these cards in the Card Ability Testing Laboratory and add handler rules.',
      });
    }

    if (coverage.byStatus.PARTIALLY_IMPLEMENTED > 0) {
      pushFinding({
        category: 'card_mechanics',
        severity: 'medium',
        affectedSystem: 'Card Effect Engine',
        itemId: 'partial-effects',
        itemLabel: `${coverage.byStatus.PARTIALLY_IMPLEMENTED} Cards`,
        title: `${coverage.byStatus.PARTIALLY_IMPLEMENTED} card(s) flagged as partially implemented`,
        explanation: 'One or more clauses on these cards need verification or refinement.',
        suggestedFix: 'Run controlled 8-step traces in the Card Ability Testing Laboratory.',
      });
    }

    for (const amb of charReport.ambiguousCards) {
      pushFinding({
        category: 'card_mechanics',
        severity: 'low',
        affectedSystem: 'Character Ability Parser',
        itemId: amb.cardId,
        itemLabel: `${amb.cardNumber} · ${amb.name}`,
        title: 'Ambiguous printed card text requires review',
        explanation: amb.note,
        suggestedFix: 'Verify printed text vs structured effect override in Card Database Management.',
      });
    }

    for (const anom of charReport.normalizedCatalogAnomalies.slice(0, 12)) {
      pushFinding({
        category: 'card_mechanics',
        severity: 'info',
        affectedSystem: 'Catalog Normalization',
        itemId: anom.cardId,
        itemLabel: `${anom.cardNumber} · ${anom.name}`,
        title: 'Catalog effect text auto-normalized by engine',
        explanation: anom.note,
        suggestedFix: 'No urgent fix needed — engine handles this normalization automatically; optionally record a clean override.',
      });
    }

    // Verify Event vs Character classification sanity
    const mislabeledEvents = cards.filter(
      (c) => c.subtype === 'event' && c.inspiration > 0
    );
    for (const ev of mislabeledEvents) {
      pushFinding({
        category: 'card_mechanics',
        severity: 'medium',
        affectedSystem: 'Event Card Rules',
        itemId: ev.id,
        itemLabel: `${ev.cardNumber} · ${ev.name}`,
        title: 'Event card has non-zero Inspiration value',
        explanation: `Event card "${ev.name}" has inspiration=${ev.inspiration}. Events do not occupy Adventure Lanes.`,
        suggestedFix: 'Verify printed card type; set inspiration=0 if this is truly an Event card.',
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. Story, Quests & Progression Audit
  // -------------------------------------------------------------------------
  if (categoriesRun.includes('story_progression')) {
    const progAudit = validateUnifiedProgressionRegistry();
    for (const err of progAudit.errors) {
      pushFinding({
        category: 'story_progression',
        severity: 'high',
        affectedSystem: 'Unified Progression Registry',
        itemId: 'progression-integrity',
        itemLabel: 'Campaign & Quest Graph',
        title: 'Progression graph integrity issue',
        explanation: err,
        suggestedFix: 'Repair the referenced quest, NPC, location, or chapter link in Story & Quest Management.',
      });
    }

    const storyScan = runStorylineIntegrityScan();
    for (const sf of storyScan.findings) {
      if (sf.severity === 'info') continue;
      pushFinding({
        category: 'story_progression',
        severity: sf.severity === 'error' ? 'high' : 'medium',
        affectedSystem: `Storyline Audit (${sf.domain})`,
        itemId: sf.itemId,
        itemLabel: sf.itemLabel,
        title: sf.code.replace(/_/g, ' '),
        explanation: sf.message,
        suggestedFix: sf.recommendation,
      });
    }

    // Detect duplicate objective descriptions within the same quest or quests with zero objectives
    for (const q of QUESTS) {
      if (!q.objectives || q.objectives.length === 0) {
        pushFinding({
          category: 'story_progression',
          severity: 'high',
          affectedSystem: 'Quest System',
          itemId: q.id,
          itemLabel: q.title,
          title: 'Quest has zero objectives',
          explanation: `Quest "${q.title}" (${q.id}) defines no objectives and cannot progress meaningfully.`,
          suggestedFix: 'Add at least one valid objective to the quest definition.',
        });
      }
      const seenObjDesc = new Set<string>();
      for (const obj of q.objectives) {
        const key = `${obj.kind}:${obj.targetId ?? 'any'}:${obj.description.toLowerCase()}`;
        if (seenObjDesc.has(key)) {
          pushFinding({
            category: 'story_progression',
            severity: 'medium',
            affectedSystem: 'Quest System',
            itemId: `${q.id}:${obj.id}`,
            itemLabel: q.title,
            title: 'Duplicate objective detected within quest',
            explanation: `Objective "${obj.description}" appears more than once in "${q.title}".`,
            suggestedFix: 'Consolidate duplicate objectives into a single objective with an incremented requiredCount.',
          });
        }
        seenObjDesc.add(key);
      }
    }

    // Verify all chapters map cleanly to main quests
    const chapterQuestIds = new Set(CAMPAIGN_CHAPTERS.flatMap((c) => [...c.questIds, ...(c.sideQuestIds ?? [])]));
    const orphanedQuests = QUESTS.filter((q) => !chapterQuestIds.has(q.id));
    for (const oq of orphanedQuests) {
      pushFinding({
        category: 'story_progression',
        severity: 'low',
        affectedSystem: 'Campaign Chapters',
        itemId: oq.id,
        itemLabel: oq.title,
        title: 'Quest is not indexed in any CAMPAIGN_CHAPTERS list',
        explanation: `Quest "${oq.title}" (${oq.id}) exists in QUESTS but is not listed under Chapter ${oq.chapter}'s questIds or sideQuestIds.`,
        suggestedFix: 'Attach the quest ID to its corresponding chapter in storyCampaign.ts for clear chapter tracking.',
      });
    }

    // Audit World Map Regions, Locations, Coordinates & Connected Routes
    const regionIds = new Set(EQUESTRIA_REGIONS.map((r) => r.id));
    const locMap = new Map(EQUESTRIA_LOCATIONS.map((l) => [l.id, l]));
    for (const loc of EQUESTRIA_LOCATIONS) {
      if (!regionIds.has(loc.regionId)) {
        pushFinding({
          category: 'story_progression',
          severity: 'high',
          affectedSystem: 'World Map Geography',
          itemId: loc.id,
          itemLabel: loc.name,
          title: 'Location references missing World Region',
          explanation: `Location "${loc.name}" points to unknown regionId "${loc.regionId}".`,
          suggestedFix: 'Assign a valid World Map region in World Map & Regions.',
        });
      }
      if (loc.mapX < 0 || loc.mapX > 100 || loc.mapY < 0 || loc.mapY > 100) {
        pushFinding({
          category: 'story_progression',
          severity: 'high',
          affectedSystem: 'World Map Geography',
          itemId: loc.id,
          itemLabel: loc.name,
          title: 'Location marker coordinates out of bounds',
          explanation: `Location "${loc.name}" has coordinates (${loc.mapX}%, ${loc.mapY}%) outside 0..100%.`,
          suggestedFix: 'Reposition the marker on the World Map canvas.',
        });
      }
      for (const neighborId of loc.connectedLocationIds) {
        const neighbor = locMap.get(neighborId);
        if (!neighbor) {
          pushFinding({
            category: 'story_progression',
            severity: 'high',
            affectedSystem: 'World Map Geography',
            itemId: `${loc.id}->${neighborId}`,
            itemLabel: loc.name,
            title: 'Broken connected route target',
            explanation: `Location "${loc.name}" lists connected route to missing location "${neighborId}".`,
            suggestedFix: 'Remove or repair the connected location ID.',
          });
        } else if (!neighbor.connectedLocationIds.includes(loc.id)) {
          pushFinding({
            category: 'story_progression',
            severity: 'low',
            affectedSystem: 'World Map Geography',
            itemId: `${loc.id}->${neighborId}`,
            itemLabel: `${loc.name} -> ${neighbor.name}`,
            title: 'One-way map route detected',
            explanation: `"${loc.name}" connects to "${neighbor.name}", but the reverse link is missing.`,
            suggestedFix: 'Verify whether the route should be bidirectional on the World Map.',
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Cosmetics & Unlockables Audit
  // -------------------------------------------------------------------------
  if (categoriesRun.includes('cosmetics_unlockables')) {
    const cosAudit = validateCosmeticRegistry(COSMETIC_CATALOG, SKIN_CATALOG);
    for (const err of cosAudit.errors) {
      pushFinding({
        category: 'cosmetics_unlockables',
        severity: 'high',
        affectedSystem: 'Cosmetic Catalog',
        itemId: 'cosmetic-registry',
        itemLabel: 'Wardrobe & Skins',
        title: 'Cosmetic catalog duplicate or broken reference',
        explanation: err,
        suggestedFix: 'Ensure every cosmetic item has a unique ID, label, visualSignature, and valid collectionId.',
      });
    }

    const sleeveAudit = validateUniqueSleeves();
    for (const err of sleeveAudit.errors) {
      pushFinding({
        category: 'cosmetics_unlockables',
        severity: 'high',
        affectedSystem: 'Card Sleeve Catalog',
        itemId: 'sleeve-registry',
        itemLabel: 'Card Sleeves',
        title: 'Card sleeve uniqueness violation',
        explanation: err,
        suggestedFix: 'Ensure every sleeve has a unique id, name, motif, and designSignature.',
      });
    }

    // Check for non-starter cosmetics with neither a bitsCost nor an unlock source
    for (const item of COSMETIC_CATALOG) {
      if (item.id === 'none' || item.starterFree) continue;
      if (!item.unlockRule || (!item.unlockRule.source && !item.unlockRule.bitsCost)) {
        pushFinding({
          category: 'cosmetics_unlockables',
          severity: 'medium',
          affectedSystem: 'Cosmetic Unlock Rules',
          itemId: item.id,
          itemLabel: item.label,
          title: 'Cosmetic missing unlock rule',
          explanation: `Cosmetic "${item.label}" is not starter-free and has no unlock rule or boutique price.`,
          suggestedFix: 'Assign an unlock source or Boutique Bits price in Cosmetics Manager.',
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. Game Systems & Runtime Health Audit
  // -------------------------------------------------------------------------
  if (categoriesRun.includes('game_systems')) {
    const snap = stabilityMonitor.getSnapshot();
    if (!cardDB.isInitialized()) {
      pushFinding({
        category: 'game_systems',
        severity: 'critical',
        affectedSystem: 'Card Database Loader',
        itemId: 'carddb-init',
        itemLabel: 'CardDatabase',
        title: 'Card database is not initialized',
        explanation: 'cardDB.isInitialized() returned false.',
        suggestedFix: 'Verify public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json is reachable.',
      });
    }

    if (snap.errors.length > 0) {
      pushFinding({
        category: 'game_systems',
        severity: snap.errors.length >= 5 ? 'high' : 'medium',
        affectedSystem: 'Runtime Stability Monitor',
        itemId: 'runtime-errors',
        itemLabel: `${snap.errors.length} Logged Session Error(s)`,
        title: `Session recorded ${snap.errors.length} runtime error(s)`,
        explanation: `Latest error: [${snap.errors[0].source}] ${snap.errors[0].message}`,
        suggestedFix: 'Inspect full categorized stack traces inside Diagnostics & Performance Monitoring.',
      });
    }

    if (snap.loadingFailures > 0) {
      pushFinding({
        category: 'game_systems',
        severity: 'high',
        affectedSystem: 'Startup & Asset Loading',
        itemId: 'loading-failures',
        itemLabel: `${snap.loadingFailures} Loading Failure(s)`,
        title: `${snap.loadingFailures} initialization loading failure(s) occurred`,
        explanation: 'Startup encountered a network or database loading error.',
        suggestedFix: 'Review Init & Lifecycle logs in Diagnostics & Performance Monitoring.',
      });
    }

    if (snap.assetFailures.length > 0) {
      pushFinding({
        category: 'game_systems',
        severity: 'low',
        affectedSystem: 'Image Asset Loader',
        itemId: 'broken-artwork-urls',
        itemLabel: `${snap.assetFailures.length} Failed Asset URL(s)`,
        title: `${snap.assetFailures.length} card artwork URL(s) failed to load`,
        explanation: `Example failed URL: ${snap.assetFailures[0].url}`,
        suggestedFix: 'Re-import or verify the missing artwork asset in Card Database Management.',
      });
    }

    // Non-destructive save migration self-test (in-memory only!)
    try {
      const synthetic = createInitialSaveState('starter-twilight');
      const migrated = validateAndMigrateSave(synthetic);
      if (!migrated || !migrated.activeDeckId || migrated.decks.length === 0) {
        pushFinding({
          category: 'game_systems',
          severity: 'high',
          affectedSystem: 'Save Migration Pipeline',
          itemId: 'save-migration-check',
          itemLabel: 'validateAndMigrateSave',
          title: 'Synthetic save migration failed to produce an active starter deck',
          explanation: 'New player initialization did not produce a valid starter deck.',
          suggestedFix: 'Check starterDecks.ts and saveManager.ts migration defaults.',
        });
      }
    } catch (err) {
      pushFinding({
        category: 'game_systems',
        severity: 'critical',
        affectedSystem: 'Save Migration Pipeline',
        itemId: 'save-migration-throw',
        itemLabel: 'validateAndMigrateSave',
        title: 'Save migration self-test threw an exception',
        explanation: err instanceof Error ? err.message : 'Unknown error',
        suggestedFix: 'Inspect saveManager.ts validateAndMigrateSave.',
      });
    }

    if (EQUESTRIA_LOCATIONS.length === 0 || ACHIEVEMENTS.length === 0) {
      pushFinding({
        category: 'game_systems',
        severity: 'critical',
        affectedSystem: 'World & Campaign Data',
        itemId: 'empty-world-data',
        itemLabel: 'World Data',
        title: 'World locations or achievements list is empty',
        explanation: 'Core RPG world definitions failed to load.',
        suggestedFix: 'Verify equestriaLocations.ts and storyCampaign.ts exports.',
      });
    }
  }

  const countsBySeverity: Record<ValidationSeverity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const f of findings) {
    countsBySeverity[f.severity]++;
  }

  const severityRank: Record<ValidationSeverity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  findings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const elapsed = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
  );

  return {
    scannedAt: Date.now(),
    durationMs: elapsed,
    categoriesRun,
    countsBySeverity,
    findings,
    metrics: {
      totalCardsScanned: cards.length,
      cardsWithArtwork,
      cardsMissingArtwork,
      characterAbilitiesAudited,
      questsScanned: QUESTS.length,
      cosmeticsScanned: COSMETIC_CATALOG.filter((c) => c.id !== 'none').length + SKIN_CATALOG.length + SLEEVE_CATALOG.length,
      unlockablesScanned: UNIFIED_UNLOCKABLES_CATALOG.length,
      runtimeErrorsLogged: stabilityMonitor.getSnapshot().errors.length,
    },
  };
}

export function formatValidationReportJson(report: ValidationScanReport): string {
  return JSON.stringify(report, null, 2);
}

export function formatValidationReportMarkdown(report: ValidationScanReport): string {
  const lines: string[] = [
    '# Legends of Equestria — Game Validation Scan Report',
    '',
    `- **Scanned At**: ${new Date(report.scannedAt).toISOString()}`,
    `- **Scan Duration**: ${report.durationMs} ms`,
    `- **Categories**: ${report.categoriesRun.join(', ')}`,
    `- **Cards Scanned**: ${report.metrics.totalCardsScanned} (${report.metrics.cardsWithArtwork} with artwork, ${report.metrics.cardsMissingArtwork} fallback)`,
    `- **Quests / Cosmetics / Unlockables**: ${report.metrics.questsScanned} quests · ${report.metrics.cosmeticsScanned} cosmetics · ${report.metrics.unlockablesScanned} unlockables`,
    '',
    '## Severity Summary',
    `- Critical: ${report.countsBySeverity.critical}`,
    `- High: ${report.countsBySeverity.high}`,
    `- Medium: ${report.countsBySeverity.medium}`,
    `- Low: ${report.countsBySeverity.low}`,
    `- Informational: ${report.countsBySeverity.info}`,
    '',
    '## Findings',
  ];

  if (report.findings.length === 0) {
    lines.push('No issues detected across scanned categories.');
  } else {
    for (const f of report.findings) {
      lines.push(`### [${f.severity.toUpperCase()}] ${f.title}`);
      lines.push(`- **System**: ${f.affectedSystem} (\`${f.category}\`)`);
      lines.push(`- **Affected Item**: ${f.itemLabel} (\`${f.itemId}\`)`);
      lines.push(`- **Explanation**: ${f.explanation}`);
      lines.push(`- **Suggested Fix**: ${f.suggestedFix}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}
