import { OFFICIAL_CARD_ARTWORK_MANIFEST, resolveCardArtwork } from '../data/cards/cardArtworkManifest.ts';
import { cardDB } from '../data/cards/cardDatabase.ts';
import type { CardArtworkMatchMethod, CardImageOverride, KayouCard } from '../types/card.ts';

export type BatchImportResultStatus =
  | 'Successfully imported'
  | 'Already imported'
  | 'Needs manual verification'
  | 'No matching card found'
  | 'Duplicate image'
  | 'Import failed';

export interface ParsedFilenameTokens {
  rawFileName: string;
  baseName: string;
  normalizedUpper: string;
  extractedCardNumbers: string[];
  detectedSetCodes: string[];
  hasAltArtMarker: boolean;
  hasSanitizedLeadingUnderscore: boolean;
  nameCandidate: string;
}

export interface CardMatchCandidate {
  card: KayouCard;
  priority: 1 | 2 | 3 | 4;
  method: CardArtworkMatchMethod;
  confidence: 'exact' | 'verified' | 'manual';
  reason: string;
}

export interface CardMatchEvaluation {
  tokens: ParsedFilenameTokens;
  status: 'matched' | 'uncertain' | 'unmatched';
  matchedCard: KayouCard | null;
  candidates: CardMatchCandidate[];
  reason: string;
}

export interface BatchImportItemReport {
  id: string;
  fileName: string;
  byteSize: number;
  contentHash?: string;
  width?: number;
  height?: number;
  orientation?: 'portrait' | 'landscape';
  matchedCard: KayouCard | null;
  matchedCardId: string | null;
  matchedCardNumber: string | null;
  matchedCardName: string | null;
  result: BatchImportResultStatus;
  reason: string;
  priority?: 1 | 2 | 3 | 4;
  method?: CardArtworkMatchMethod;
  confidence?: 'exact' | 'verified' | 'manual';
  candidates: CardMatchCandidate[];
  conflictExistingUrl?: string;
  conflictExistingFileName?: string;
  previewObjectUrl?: string;
}

export interface BatchImportSummaryReport {
  batchId: string;
  createdAt: number;
  filesReceived: number;
  successfullyMatched: number;
  successfullyImported: number;
  alreadyImportedOrConflicts: number;
  unmatchedCount: number;
  uncertainCount: number;
  duplicateCount: number;
  failedCount: number;
  totalDatabaseCards: number;
  cardsWithArtworkAfter: number;
  cardsStillMissingArtwork: number;
  items: BatchImportItemReport[];
}

const KNOWN_SETS = ['SD01', 'BP01', 'BP02', 'BP03', 'BP04', 'PR', 'TK'];

/**
 * Extract structured card number, set identifier, variant flags, and human name tokens
 * from an arbitrary filename such as:
 * - `SD01-ER06_Carousel_Boutique_8da43a6f.jpg`
 * - `SD01F-C06_A_Dog_and_Pony_Show_9917eb95.jpg`
 * - `※BP01-CR01JP.png` or `_BP01-GR06_Rarity_679ae455.jpg` (sanitized leading `※`)
 * - `PR07_Twilight.webp`
 */
export function parseArtworkFilename(fileName: string): ParsedFilenameTokens {
  const baseName = fileName.replace(/\.[^/.]+$/, '').trim();
  const normalizedUpper = baseName.toUpperCase();

  // Some OS/upload pipelines sanitize leading `※` into `_` (e.g. `※BP01-GR06 Rarity.jpg` -> `_BP01-GR06_Rarity_...jpg`).
  const sanitizedLeadingMatch = normalizedUpper.match(
    /^_((?:SD\d{2}[A-F]?|BP\d{2})-[A-Z]{1,4}\d{1,3}(?:JP|P2|P|D|N)?|(?:PR|TK)-?\d{1,3}(?:JP|P2|P)?)(?=$|[^A-Z0-9])/i
  );
  const hasSanitizedLeadingUnderscore = Boolean(sanitizedLeadingMatch);

  // Match official Kayou code patterns:
  //  - Set-prefixed: (※)?(SD01[A-F]?|BP0[1-4])-(RR|CR|GR|SPR|SR|ER|UR|U|C|R|P)\d+(JP|P2|P|D|N)?
  //  - Promo / Token: (※)?(PR|TK)-?\d+(JP|P2|P)?
  const codeRegex =
    /(?:^|[^A-Z0-9])(※?(?:SD\d{2}[A-F]?|BP\d{2})-[A-Z]{1,4}\d{1,3}(?:JP|P2|P|D|N)?|※?(?:PR|TK)-?\d{1,3}(?:JP|P2|P)?)(?=$|[^A-Z0-9])/gi;

  const extractedCardNumbers: string[] = [];
  if (sanitizedLeadingMatch) {
    const normalized = `※${sanitizedLeadingMatch[1].replace(/^(PR|TK)-(\d+)/i, '$1$2')}`;
    extractedCardNumbers.push(normalized);
  }
  let match: RegExpExecArray | null;
  while ((match = codeRegex.exec(normalizedUpper)) !== null) {
    const code = match[1].replace(/^(PR|TK)-(\d+)/i, '$1$2');
    // Do not duplicate bare code if leading `_` already marked it as sanitized `※`
    if (
      sanitizedLeadingMatch &&
      code === sanitizedLeadingMatch[1].replace(/^(PR|TK)-(\d+)/i, '$1$2')
    ) {
      continue;
    }
    if (!extractedCardNumbers.includes(code)) {
      extractedCardNumbers.push(code);
    }
  }

  const detectedSetCodes: string[] = [];
  for (const s of KNOWN_SETS) {
    if (
      normalizedUpper.includes(s) ||
      extractedCardNumbers.some((cn) => cn.replace(/^※/, '').startsWith(s))
    ) {
      if (!detectedSetCodes.includes(s)) detectedSetCodes.push(s);
    }
  }

  const hasAltArtMarker =
    normalizedUpper.includes('※') ||
    hasSanitizedLeadingUnderscore ||
    /(?:^|[_\-\s])(ALT|ALTART|JP|SP|DAY|NIGHT|FOIL)(?=$|[_\-\s])/i.test(baseName) ||
    extractedCardNumbers.some((cn) => /(JP|P2|P|D|N)$/i.test(cn));

  // Strip hash suffixes (`_8da43a6f`), extracted card codes, standalone set tokens, and separators to isolate card name phrase
  let cleaned = baseName.replace(/_[0-9a-f]{6,10}$/i, '');
  for (const code of extractedCardNumbers) {
    const bare = code.replace(/^※/, '');
    cleaned = cleaned.replace(new RegExp(code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
    cleaned = cleaned.replace(new RegExp(bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
  }
  for (const s of KNOWN_SETS) {
    cleaned = cleaned.replace(new RegExp(`(?:^|[_\\-\\s])${s}[A-F]?(?=$|[_\\-\\s])`, 'gi'), ' ');
  }
  const nameCandidate = cleaned.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

  return {
    rawFileName: fileName,
    baseName,
    normalizedUpper,
    extractedCardNumbers,
    detectedSetCodes,
    hasAltArtMarker,
    hasSanitizedLeadingUnderscore,
    nameCandidate,
  };
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Strictly match parsed filename tokens against the 1,022-card database following exact priority:
 *  1. Exact set identifier + exact card number (distinguishing `※` vs non-`※` and `JP`/`D`/`N` variants)
 *  2. Exact card number + verified set
 *  3. Exact official card name + verified set (ONLY if 1 single unambiguous card exists!)
 *  4. Otherwise classify as uncertain (with candidate list) or unmatched (`null`)
 */
export function matchFilenameToDatabase(
  fileName: string,
  allCards: KayouCard[] = cardDB.getAllCards()
): CardMatchEvaluation {
  const tokens = parseArtworkFilename(fileName);

  // PRIORITY 1: Exact cardNumber + verified set (strictly respecting `※` foil prefix & suffixes)
  if (tokens.extractedCardNumbers.length > 0) {
    const exactCandidates: CardMatchCandidate[] = [];

    for (const rawNum of tokens.extractedCardNumbers) {
      const upperNum = rawNum.toUpperCase();
      const exactMatches = allCards.filter((c) => c.cardNumber.toUpperCase() === upperNum);

      // Determine any set tokens appearing outside the extracted card code itself
      const strippedCodeText = tokens.normalizedUpper.replace(
        new RegExp(rawNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/^※/, '[※_]?'), 'gi'),
        ' '
      );
      const externalSetCodes = KNOWN_SETS.filter((s) =>
        new RegExp(`(?:^|[^A-Z0-9])${s}(?=$|[^A-Z0-9])`, 'i').test(strippedCodeText)
      );

      for (const card of exactMatches) {
        const setVerified =
          tokens.detectedSetCodes.length === 0 ||
          tokens.detectedSetCodes.includes(card.setCode) ||
          (exactMatches.length === 1 && externalSetCodes.length === 0);
        if (setVerified) {
          // Cross-check if filename has an explicit different name that clearly contradicts matched card
          const cleanCandidate = normalizeText(tokens.nameCandidate);
          const cleanCardName = normalizeText(card.name);
          const cleanSubtitle = normalizeText(card.subtitle || '');
          const nameContradicts =
            cleanCandidate.length >= 4 &&
            !cleanCardName.includes(cleanCandidate) &&
            !cleanCandidate.includes(cleanCardName) &&
            !(cleanSubtitle && (cleanSubtitle.includes(cleanCandidate) || cleanCandidate.includes(cleanSubtitle)));

          if (nameContradicts) {
            exactCandidates.push({
              card,
              priority: 1,
              method: 'EXACT_SET_AND_NUMBER',
              confidence: 'manual',
              reason: `Card code ${card.cardNumber} matched set ${card.setCode}, but filename text "${tokens.nameCandidate}" differs from card name "${card.name}".`,
            });
          } else {
            exactCandidates.push({
              card,
              priority: 1,
              method: 'EXACT_SET_AND_NUMBER',
              confidence: 'exact',
              reason: `Exact set (${card.setCode}) and card number (${card.cardNumber}) match.`,
            });
          }
        }
      }

      // Priority 2: Leading zero / hyphen normalization (`SD01F-C1` -> `SD01F-C01`) WITHOUT silently dropping `※`!
      if (exactMatches.length === 0) {
        const hasMark = upperNum.startsWith('※');
        const normalizePadded = (val: string) =>
          val
            .toUpperCase()
            .replace(/^(PR|TK)-?0*(\d+)([A-Z]*)$/, (_, p, n, s) => `${p}${n.padStart(2, '0')}${s}`)
            .replace(/-([A-Z]+)0*(\d+)([A-Z]*)$/, (_, p, n, s) => `-${p}${n.padStart(2, '0')}${s}`);

        const targetNorm = normalizePadded(upperNum);
        const paddedMatches = allCards.filter((c) => {
          if (c.cardNumber.startsWith('※') !== hasMark) return false;
          return normalizePadded(c.cardNumber) === targetNorm;
        });

        for (const card of paddedMatches) {
          exactCandidates.push({
            card,
            priority: 2,
            method: 'EXACT_NUMBER_VERIFIED',
            confidence: 'verified',
            reason: `Normalized card number match (${card.cardNumber}) in set ${card.setCode}.`,
          });
        }

        // If a leading underscore was interpreted as sanitized `※` but no `※` card exists in DB,
        // flag standard card code as uncertain for manual confirmation instead of silently dropping `※`.
        if (paddedMatches.length === 0 && hasMark && tokens.hasSanitizedLeadingUnderscore) {
          const bareUpper = upperNum.replace(/^※/, '');
          const bareMatches = allCards.filter((c) => c.cardNumber.toUpperCase() === bareUpper);
          for (const card of bareMatches) {
            exactCandidates.push({
              card,
              priority: 2,
              method: 'EXACT_NUMBER_VERIFIED',
              confidence: 'manual',
              reason: `Filename had leading "_" prefix, but no ※${bareUpper} record exists; confirm standard ${card.cardNumber} manually.`,
            });
          }
        }
      }
    }

    if (exactCandidates.length === 1) {
      const only = exactCandidates[0];
      if (only.confidence === 'manual') {
        return {
          tokens,
          status: 'uncertain',
          matchedCard: null,
          candidates: exactCandidates,
          reason: only.reason,
        };
      }
      return {
        tokens,
        status: 'matched',
        matchedCard: only.card,
        candidates: exactCandidates,
        reason: only.reason,
      };
    }

    if (exactCandidates.length > 1) {
      return {
        tokens,
        status: 'uncertain',
        matchedCard: null,
        candidates: exactCandidates,
        reason: `Multiple candidate cards matched extracted code(s): ${tokens.extractedCardNumbers.join(', ')}.`,
      };
    }
  }

  // PRIORITY 3: Exact official card name + verified set identifier (strictly unambiguous single match)
  const cleanName = normalizeText(tokens.nameCandidate);
  if (cleanName.length >= 2) {
    const scopedCards =
      tokens.detectedSetCodes.length > 0
        ? allCards.filter((c) => tokens.detectedSetCodes.includes(c.setCode))
        : allCards;

    const exactNameMatches = scopedCards.filter((c) => {
      const nName = normalizeText(c.name);
      const nSub = normalizeText(c.subtitle || '');
      const nFull = c.mainTitle && c.subtitle ? normalizeText(`${c.mainTitle} ${c.subtitle}`) : '';
      return nName === cleanName || (nSub && nSub === cleanName) || (nFull && nFull === cleanName);
    });

    if (exactNameMatches.length === 1 && tokens.detectedSetCodes.length > 0) {
      const onlyCard = exactNameMatches[0];
      return {
        tokens,
        status: 'matched',
        matchedCard: onlyCard,
        candidates: [
          {
            card: onlyCard,
            priority: 3,
            method: 'EXACT_NAME_AND_SET',
            confidence: 'verified',
            reason: `Unique exact card name ("${onlyCard.name}") in verified set ${onlyCard.setCode}.`,
          },
        ],
        reason: `Unique exact card name ("${onlyCard.name}") in verified set ${onlyCard.setCode}.`,
      };
    }

    if (exactNameMatches.length >= 1) {
      const candidates: CardMatchCandidate[] = exactNameMatches.slice(0, 12).map((card) => ({
        card,
        priority: 3,
        method: 'EXACT_NAME_AND_SET',
        confidence: 'manual',
        reason:
          tokens.detectedSetCodes.length === 0
            ? `Name matched "${card.name}" (${card.cardNumber}), but filename lacked set/card number.`
            : `Multiple cards named "${card.name}" exist in set ${tokens.detectedSetCodes.join('/')}; manual selection required.`,
      }));
      return {
        tokens,
        status: 'uncertain',
        matchedCard: null,
        candidates,
        reason:
          exactNameMatches.length === 1
            ? `Name matched "${exactNameMatches[0].name}", but set identifier is missing — verify manually.`
            : `${exactNameMatches.length} cards share the name "${tokens.nameCandidate}" — select the exact card number manually.`,
      };
    }
  }

  return {
    tokens,
    status: 'unmatched',
    matchedCard: null,
    candidates: [],
    reason: 'No matching Kayou card found from filename card number, set, or official name.',
  };
}

export function getCardsMissingArtwork(
  customImages: Record<string, CardImageOverride>,
  allCards: KayouCard[] = cardDB.getAllCards(),
  includeGithubFallback = true
): KayouCard[] {
  return allCards.filter(
    (card) => resolveCardArtwork(card, customImages, undefined, { includeGithubFallback }) === null
  );
}

export function formatBatchImportReportMarkdown(report: BatchImportSummaryReport): string {
  const lines: string[] = [
    '# Kayou Card Artwork Batch Import Report',
    '',
    `- **Batch ID**: \`${report.batchId}\``,
    `- **Timestamp**: ${new Date(report.createdAt).toISOString()}`,
    `- **Files Received**: ${report.filesReceived}`,
    `- **Successfully Matched Cards**: ${report.successfullyMatched}`,
    `- **Successfully Imported Images**: ${report.successfullyImported}`,
    `- **Existing Artwork Conflicts / Already Imported**: ${report.alreadyImportedOrConflicts}`,
    `- **Needs Manual Verification**: ${report.uncertainCount}`,
    `- **Unmatched Images**: ${report.unmatchedCount}`,
    `- **Duplicate Images**: ${report.duplicateCount}`,
    `- **Failed Imports**: ${report.failedCount}`,
    `- **Database Artwork Coverage**: ${report.cardsWithArtworkAfter} / ${report.totalDatabaseCards} cards (${report.cardsStillMissingArtwork} remaining)`,
    '',
    '| Filename | Matched card | Card ID | Result |',
    '|---|---|---|---|',
  ];

  for (const item of report.items) {
    const cardLabel = item.matchedCard
      ? `${item.matchedCard.name}${item.matchedCard.subtitle ? ` (${item.matchedCard.subtitle})` : ''} [${item.matchedCard.cardNumber}]`
      : '—';
    const cardId = item.matchedCardId ?? '—';
    lines.push(`| ${item.fileName} | ${cardLabel} | ${cardId} | ${item.result} |`);
  }

  const verifiedAssets = Object.values(OFFICIAL_CARD_ARTWORK_MANIFEST).length;
  lines.push('', `_Built-in verified official card scans bundled: ${verifiedAssets}_`);

  return lines.join('\n');
}
