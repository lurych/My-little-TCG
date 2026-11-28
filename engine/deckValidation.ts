import { cardDB } from '../data/cards/cardDatabase.ts';
import type { DeckAnalysis, DeckList, DeckValidationIssue, KayouCard } from '../types/card.ts';

export const KAYOU_DECK_RULES = {
  MAIN_DECK_SIZE: 50,
  SCENE_DECK_SIZE: 15,
  STORY_DECK_SIZE: 4,
  MAX_COPIES_PER_CARD: 4,
  REQUIRED_STAGES: ['I', 'II', 'III', 'IV'] as const,
};

export function validateDeck(deck: DeckList): DeckValidationIssue[] {
  const issues: DeckValidationIssue[] = [];

  // 1. Main Character
  if (!deck.mainCharacterId) {
    issues.push({
      code: 'MISSING_MAIN_CHARACTER',
      message: 'A deck must include exactly 1 Main Character card.',
    });
  } else {
    const mc = cardDB.getCardById(deck.mainCharacterId);
    if (!mc) {
      issues.push({
        code: 'UNKNOWN_CARD',
        message: `Main Character card "${deck.mainCharacterId}" was not found in the database.`,
        cardId: deck.mainCharacterId,
      });
    } else if (mc.subtype !== 'main-character') {
      issues.push({
        code: 'INVALID_MAIN_CHARACTER',
        message: `"${mc.name}" (${mc.cardNumber}) is not a Main Character card.`,
        cardId: mc.id,
      });
    }
  }

  // 2. Main Deck (50 cards: character, event, item)
  if (deck.mainDeckIds.length !== KAYOU_DECK_RULES.MAIN_DECK_SIZE) {
    issues.push({
      code: 'INVALID_MAIN_DECK_SIZE',
      message: `Main Deck must contain exactly ${KAYOU_DECK_RULES.MAIN_DECK_SIZE} cards (currently ${deck.mainDeckIds.length}).`,
    });
  }

  const copyCounts = new Map<string, { count: number; card: KayouCard }>();
  const trackCopy = (card: KayouCard) => {
    if (card.subtype === 'scene' && card.isEveryday) return; // Everyday Scenes have no copy limit
    const entry = copyCounts.get(card.printedNumber);
    if (entry) {
      entry.count += 1;
    } else {
      copyCounts.set(card.printedNumber, { count: 1, card });
    }
  };

  for (const id of deck.mainDeckIds) {
    const c = cardDB.getCardById(id);
    if (!c) {
      issues.push({ code: 'UNKNOWN_CARD', message: `Unknown Main Deck card: ${id}`, cardId: id });
      continue;
    }
    if (c.subtype !== 'character' && c.subtype !== 'event' && c.subtype !== 'item') {
      issues.push({
        code: 'INVALID_MAIN_CARD_TYPE',
        message: `"${c.name}" (${c.cardNumber}) is a ${c.subtype} card and cannot be in the Main Deck.`,
        cardId: c.id,
      });
    }
    trackCopy(c);
  }

  // 3. Scene Deck (15 cards: scene)
  if (deck.sceneDeckIds.length !== KAYOU_DECK_RULES.SCENE_DECK_SIZE) {
    issues.push({
      code: 'INVALID_SCENE_DECK_SIZE',
      message: `Scene Deck must contain exactly ${KAYOU_DECK_RULES.SCENE_DECK_SIZE} cards (currently ${deck.sceneDeckIds.length}).`,
    });
  }

  for (const id of deck.sceneDeckIds) {
    const c = cardDB.getCardById(id);
    if (!c) {
      issues.push({ code: 'UNKNOWN_CARD', message: `Unknown Scene card: ${id}`, cardId: id });
      continue;
    }
    if (c.subtype !== 'scene') {
      issues.push({
        code: 'INVALID_SCENE_CARD_TYPE',
        message: `"${c.name}" (${c.cardNumber}) is not a Scene card.`,
        cardId: c.id,
      });
    }
    trackCopy(c);
  }

  // 4. Story Deck (4 cards: same mainTitle, stages I, II, III, IV)
  if (deck.storyDeckIds.length !== KAYOU_DECK_RULES.STORY_DECK_SIZE) {
    issues.push({
      code: 'INVALID_STORY_DECK_SIZE',
      message: `Story Deck must contain exactly ${KAYOU_DECK_RULES.STORY_DECK_SIZE} cards (Stages I, II, III, and IV; currently ${deck.storyDeckIds.length}).`,
    });
  }

  const storyCards: KayouCard[] = [];
  for (const id of deck.storyDeckIds) {
    const c = cardDB.getCardById(id);
    if (!c) {
      issues.push({ code: 'UNKNOWN_CARD', message: `Unknown Story card: ${id}`, cardId: id });
      continue;
    }
    if (c.subtype !== 'story') {
      issues.push({
        code: 'INVALID_STORY_CARD_TYPE',
        message: `"${c.name}" (${c.cardNumber}) is not a Story card.`,
        cardId: c.id,
      });
    } else {
      storyCards.push(c);
    }
    trackCopy(c);
  }

  if (storyCards.length > 0) {
    const firstTitle = storyCards[0].mainTitle || storyCards[0].name;
    const mismatch = storyCards.find((s) => (s.mainTitle || s.name) !== firstTitle);
    if (mismatch) {
      issues.push({
        code: 'STORY_TITLE_MISMATCH',
        message: `All 4 Story cards must share the same main title ("${firstTitle}" vs "${mismatch.mainTitle || mismatch.name}").`,
        cardId: mismatch.id,
      });
    }

    const stages = storyCards.map((s) => s.storyStage).filter(Boolean);
    const missingStages = KAYOU_DECK_RULES.REQUIRED_STAGES.filter((st) => !stages.includes(st));
    if (missingStages.length > 0 || new Set(stages).size !== storyCards.length) {
      issues.push({
        code: 'STORY_STAGES_INVALID',
        message: `Story Deck must include one each of Stages I, II, III, and IV (missing: ${missingStages.join(', ') || 'duplicate stages'}).`,
      });
    }

    const seenSubtitles = new Set<string>();
    for (const s of storyCards) {
      const sub = (s.subtitle ?? '').trim();
      if (!sub || seenSubtitles.has(sub.toLowerCase())) {
        issues.push({
          code: 'STORY_SUBTITLE_DUPLICATE',
          message: sub
            ? `Story Deck contains duplicate subtitle "${sub}" (${s.cardNumber}). All 4 Story cards must have unique subtitles.`
            : `Story card "${s.name}" (${s.cardNumber}) is missing a required subtitle.`,
          cardId: s.id,
        });
        break;
      }
      seenSubtitles.add(sub.toLowerCase());
    }
  }

  // 5. Copy Limit Check (max 4 per printed card number across variants, except Everyday Scenes)
  for (const [printedNum, info] of copyCounts.entries()) {
    if (info.count > KAYOU_DECK_RULES.MAX_COPIES_PER_CARD) {
      issues.push({
        code: 'COPY_LIMIT_EXCEEDED',
        message: `Too many copies of "${info.card.name}" (${printedNum}): ${info.count}/4 maximum allowed across variants.`,
        cardId: info.card.id,
      });
    }
  }

  return issues;
}

export function analyzeDeck(deck: DeckList): DeckAnalysis {
  const issues = validateDeck(deck);
  const subtypeCounts = { character: 0, event: 0, item: 0 };
  const costCurve: Record<number, number> = {};
  const keywordCounts = new Map<string, number>();

  let totalCost = 0;
  let totalInsp = 0;
  let charCount = 0;

  for (const id of deck.mainDeckIds) {
    const c = cardDB.getCardById(id);
    if (!c) continue;
    if (c.subtype === 'character') {
      subtypeCounts.character += 1;
      totalInsp += c.inspiration;
      charCount += 1;
    } else if (c.subtype === 'event') {
      subtypeCounts.event += 1;
    } else if (c.subtype === 'item') {
      subtypeCounts.item += 1;
    }
    costCurve[c.harmonyCost] = (costCurve[c.harmonyCost] ?? 0) + 1;
    totalCost += c.harmonyCost;

    for (const kw of c.keywords) {
      keywordCounts.set(kw, (keywordCounts.get(kw) ?? 0) + 1);
    }
  }

  let everydaySceneCount = 0;
  for (const id of deck.sceneDeckIds) {
    const c = cardDB.getCardById(id);
    if (c?.isEveryday) everydaySceneCount += 1;
  }

  const mainCount = deck.mainDeckIds.length;
  const avgHarmonyCost = mainCount > 0 ? Number((totalCost / mainCount).toFixed(2)) : 0;
  const avgInspiration = charCount > 0 ? Number((totalInsp / charCount).toFixed(2)) : 0;

  const topKeywords = Array.from(keywordCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([keyword, count]) => ({ keyword, count }));

  const lowCostCount = (costCurve[1] ?? 0) + (costCurve[2] ?? 0) + (costCurve[3] ?? 0);
  const highCostCount = (costCurve[6] ?? 0) + (costCurve[7] ?? 0) + (costCurve[8] ?? 0) + (costCurve[9] ?? 0);

  const weaknesses: string[] = [];
  if (subtypeCounts.character < 26) weaknesses.push('Low Character count (<26) risks empty Adventure slots during Contact.');
  if (lowCostCount < 14) weaknesses.push('Few early plays (Cost 1-3); opening turns may stall before Scenes build up.');
  if (highCostCount > 12) weaknesses.push('Heavy top-end curve (Cost 6+); vulnerable to fast unopposed Story pushes.');
  if (subtypeCounts.event === 0) weaknesses.push('No Events included; lacks mid-turn tactical removal or draw bursts.');
  if (everydaySceneCount < 6) weaknesses.push('Low Everyday Scene count reduces consistent Inspo Boost triggers.');

  let consistencyScore = 70;
  if (issues.length > 0) consistencyScore -= Math.min(35, issues.length * 10);
  if (subtypeCounts.character >= 30 && subtypeCounts.character <= 38) consistencyScore += 12;
  if (lowCostCount >= 16) consistencyScore += 10;
  if (avgHarmonyCost >= 2.6 && avgHarmonyCost <= 4.1) consistencyScore += 8;
  consistencyScore = Math.max(0, Math.min(100, consistencyScore));

  const mc = cardDB.getCardById(deck.mainCharacterId);
  const focusTrait = topKeywords[0]?.keyword || mc?.name || 'Balanced';
  const strategySummary =
    avgHarmonyCost <= 3.1
      ? `Fast-tempo ${focusTrait} list focused on early Adventure presence and rapid Story promotion.`
      : avgHarmonyCost <= 4.0
        ? `Midrange ${focusTrait} strategy balancing steady Scene Harmony growth with efficient Contact trades.`
        : `High-Inspiration ${focusTrait} control deck built to dominate late-game Contact lanes.`;

  return {
    isLegal: issues.length === 0,
    issues,
    mainCount,
    sceneCount: deck.sceneDeckIds.length,
    storyCount: deck.storyDeckIds.length,
    subtypeCounts,
    costCurve,
    avgHarmonyCost,
    avgInspiration,
    topKeywords,
    everydaySceneCount,
    consistencyScore,
    weaknesses,
    strategySummary,
  };
}

export function exportDeckToText(deck: DeckList): string {
  const lines: string[] = [`# ${deck.name}`];
  const mc = cardDB.getCardById(deck.mainCharacterId);
  lines.push(`MAIN_CHARACTER: ${mc?.cardNumber ?? deck.mainCharacterId}`);

  const summarize = (ids: string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) {
      const c = cardDB.getCardById(id);
      const key = c ? c.cardNumber : id;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([num, qty]) => {
      const c = cardDB.findFirstByCardNumber(num);
      return `${qty}x ${num} // ${c?.name ?? 'Unknown'}`;
    });
  };

  lines.push('MAIN_DECK:');
  lines.push(...summarize(deck.mainDeckIds));
  lines.push('SCENE_DECK:');
  lines.push(...summarize(deck.sceneDeckIds));
  lines.push('STORY_DECK:');
  lines.push(...summarize(deck.storyDeckIds));
  return lines.join('\n');
}

export function exportDeckToPonyRecText(deck: DeckList, includeCardNames = true): string {
  const summarize = (ids: string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) {
      const c = cardDB.getCardById(id);
      const key = c ? c.cardNumber : id;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([num, qty]) => {
      if (!includeCardNames) return `${qty} ${num}`;
      const c = cardDB.findFirstByCardNumber(num);
      const label = c?.subtitle ? `${c.mainTitle ?? c.name} - ${c.subtitle}` : c?.name ?? 'Unknown';
      return `${qty} ${num} // ${label}`;
    });
  };

  const mc = cardDB.getCardById(deck.mainCharacterId);
  const mcLine = mc
    ? includeCardNames
      ? `1 ${mc.cardNumber} // ${mc.name}`
      : `1 ${mc.cardNumber}`
    : '';

  const lines: string[] = [
    `// Deck: ${deck.name}`,
    '// Main Character',
    ...(mcLine ? [mcLine] : []),
    '',
    `// Main Deck (${deck.mainDeckIds.length})`,
    ...summarize(deck.mainDeckIds),
    '',
    `// Scene Deck (${deck.sceneDeckIds.length})`,
    ...summarize(deck.sceneDeckIds),
    '',
    `// Story Deck (${deck.storyDeckIds.length})`,
    ...summarize(deck.storyDeckIds),
  ];
  return lines.join('\n');
}

export function exportDeckToPonyRecJson(deck: DeckList): string {
  const toEntries = (ids: string[]) => {
    const counts = new Map<string, { cardNumber: string; name: string; setCode: string; rarity: string; quantity: number }>();
    for (const id of ids) {
      const c = cardDB.getCardById(id);
      const cardNumber = c?.cardNumber ?? id;
      const existing = counts.get(cardNumber);
      if (existing) {
        existing.quantity += 1;
      } else {
        counts.set(cardNumber, {
          cardNumber,
          name: c?.name ?? cardNumber,
          setCode: c?.setCode ?? '',
          rarity: c?.rarity ?? '',
          quantity: 1,
        });
      }
    }
    return Array.from(counts.values());
  };

  const mc = cardDB.getCardById(deck.mainCharacterId);
  return JSON.stringify(
    {
      format: 'ponyrec-mlp-tcg',
      version: 1,
      name: deck.name,
      mainCharacter: mc
        ? {
            cardNumber: mc.cardNumber,
            name: mc.name,
            setCode: mc.setCode,
            rarity: mc.rarity,
          }
        : null,
      mainDeck: toEntries(deck.mainDeckIds),
      sceneDeck: toEntries(deck.sceneDeckIds),
      storyDeck: toEntries(deck.storyDeckIds),
    },
    null,
    2
  );
}

const CARD_NUMBER_TOKEN_RE =
  /(?:※?(?=[A-Z0-9※-]*\d)[A-Z]{2,5}\d{0,2}[A-Z]{0,2}-[A-Z0-9※]*\d[A-Z0-9]*|※?(?:PR|TK)-?\d{1,3}[A-Z]?)/i;

export function extractPonyRecDeckCode(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.includes('\n')) return null;

  // PonyRec share URL: https://ponyrec.net/decks/<code...>
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (url.hostname.toLowerCase().includes('ponyrec.')) {
        const m = url.pathname.match(/^\/decks\/([A-Za-z0-9_-]{4,64})/);
        if (m && !['build', 'browse', 'formats'].includes(m[1].toLowerCase())) {
          return m[1];
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  // Bare PonyRec deck code from "Copy code" button (e.g. "dxtfjiiwregd")
  if (
    /^[A-Za-z0-9_-]{6,32}$/.test(trimmed) &&
    !CARD_NUMBER_TOKEN_RE.test(trimmed) &&
    !trimmed.startsWith('MLPDBTTS')
  ) {
    return trimmed;
  }

  return null;
}

function pushResolvedCard(
  card: KayouCard,
  qty: number,
  target: {
    mainCharacterId: string;
    mainDeckIds: string[];
    sceneDeckIds: string[];
    storyDeckIds: string[];
  }
) {
  if (card.subtype === 'main-character') {
    target.mainCharacterId = card.id;
    return;
  }
  const safeQty = Math.min(15, Math.max(1, qty));
  for (let i = 0; i < safeQty; i++) {
    if (card.subtype === 'scene') target.sceneDeckIds.push(card.id);
    else if (card.subtype === 'story') target.storyDeckIds.push(card.id);
    else target.mainDeckIds.push(card.id);
  }
}

export function importDeckFromText(
  rawText: string,
  deckName = 'Imported Deck'
): { deck: DeckList | null; errors: string[]; formatDetected?: string } {
  let trimmed = rawText.trim();
  if (!trimmed) return { deck: null, errors: ['Deck import text is empty.'] };

  // 0. PonyRec TTS Legacy single-line pipe format:
  // `MLPDBTTS|MC:1:SD01-RR04|SC:15:SD01-ER04|MD:4:SD01D-C01|ST:1:SD01D-C06|...`
  if (trimmed.startsWith('MLPDBTTS|')) {
    const errors: string[] = [];
    const collected = {
      mainCharacterId: '',
      mainDeckIds: [] as string[],
      sceneDeckIds: [] as string[],
      storyDeckIds: [] as string[],
    };
    let resolvedCount = 0;
    const tokens = trimmed.split('|').slice(1);
    for (const tok of tokens) {
      const seg = tok.trim();
      if (!seg) continue;
      const parts = seg.split(':');
      if (parts.length < 3) {
        errors.push(`Unrecognized TTS Legacy token: "${seg}"`);
        continue;
      }
      const zoneTag = parts[0].trim().toUpperCase();
      const qty = Math.min(15, Math.max(1, parseInt(parts[1], 10) || 1));
      const code = parts.slice(2).join(':').trim();
      const preferredZone =
        zoneTag === 'MC'
          ? 'main-character'
          : zoneTag === 'SC'
            ? 'scene'
            : zoneTag === 'ST'
              ? 'story'
              : 'main';
      const card = cardDB.findCardByExternalRef(code, preferredZone);
      if (!card) {
        errors.push(`Card "${code}" not found in local catalog.`);
        continue;
      }
      pushResolvedCard(card, qty, collected);
      resolvedCount++;
    }
    if (resolvedCount === 0) {
      return { deck: null, errors: errors.length > 0 ? errors : ['No recognizable cards in PonyRec TTS Legacy string.'] };
    }
    return {
      deck: {
        id: `deck-${Date.now()}`,
        name: deckName,
        ...collected,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      errors,
      formatDetected: 'PonyRec TTS Legacy',
    };
  }

  // Handle pasted URLs that carry base64/JSON deck parameters
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const encoded =
        url.searchParams.get('deck') ||
        url.searchParams.get('code') ||
        url.searchParams.get('d') ||
        (url.hash.length > 1 ? url.hash.slice(1) : '');
      if (encoded) {
        const decoded = decodeURIComponent(encoded);
        if (decoded.trim().startsWith('{') || decoded.trim().startsWith('[')) {
          trimmed = decoded.trim();
        } else if (typeof atob === 'function') {
          try {
            const b64 = atob(decoded.replace(/-/g, '+').replace(/_/g, '/'));
            if (b64.trim().startsWith('{') || b64.trim().startsWith('[')) {
              trimmed = b64.trim();
            }
          } catch {
            // Fall through if hash/param isn't base64
          }
        }
      }
      if (/^https?:\/\//i.test(trimmed)) {
        return {
          deck: null,
          errors: [
            'Remote deck URL could not be resolved. In PonyRec, make the deck Public/Unlisted, or use Export -> Plain Text / DreamTCG / TCGArena / TTS.',
          ],
        };
      }
    } catch {
      return { deck: null, errors: ['Invalid deck URL.'] };
    }
  }

  // Support JSON deck formats (Native, PonyRec API JSON, PonyRec Structured JSON, TTS JSON, flat card arrays)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown> | unknown[];
      const errors: string[] = [];
      const collected = {
        mainCharacterId: '',
        mainDeckIds: [] as string[],
        sceneDeckIds: [] as string[],
        storyDeckIds: [] as string[],
      };

      // 1) Native DeckList JSON
      if (!Array.isArray(parsed) && parsed.mainCharacterId && Array.isArray(parsed.mainDeckIds) && Array.isArray(parsed.sceneDeckIds) && Array.isArray(parsed.storyDeckIds)) {
        return {
          deck: {
            id: `deck-${Date.now()}`,
            name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : deckName,
            mainCharacterId: String(parsed.mainCharacterId),
            mainDeckIds: (parsed.mainDeckIds as unknown[]).map(String),
            sceneDeckIds: (parsed.sceneDeckIds as unknown[]).map(String),
            storyDeckIds: (parsed.storyDeckIds as unknown[]).map(String),
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
          errors: [],
          formatDetected: 'Legends of Equestria JSON',
        };
      }

      const normalizeZone = (z: unknown): 'main-character' | 'main' | 'scene' | 'story' | undefined => {
        if (typeof z !== 'string') return undefined;
        const lower = z.toLowerCase();
        if (lower.includes('main-character') || lower === 'mc' || lower === 'leader') return 'main-character';
        if (lower.includes('scene')) return 'scene';
        if (lower.includes('story')) return 'story';
        if (lower.includes('main')) return 'main';
        return undefined;
      };

      const resolveEntry = (entry: unknown, preferredZone?: 'main-character' | 'main' | 'scene' | 'story') => {
        if (!entry) return;
        if (typeof entry === 'string') {
          const m = entry.match(/^(\d+)\s*x?\s+(.+)$/i);
          const qty = m ? parseInt(m[1], 10) : 1;
          const ref = (m ? m[2] : entry).trim();
          const codeMatch = ref.match(CARD_NUMBER_TOKEN_RE);
          const card = cardDB.findCardByExternalRef(codeMatch ? codeMatch[0] : ref, preferredZone);
          if (card) pushResolvedCard(card, qty, collected);
          else errors.push(`Card "${ref}" not found in local catalog.`);
          return;
        }
        if (typeof entry === 'object') {
          const outer = entry as Record<string, unknown>;
          const inner =
            outer.card && typeof outer.card === 'object'
              ? (outer.card as Record<string, unknown>)
              : outer;
          const zone = preferredZone ?? normalizeZone(outer.zone ?? inner.subtype);
          const qty = Number(outer.quantity ?? outer.qty ?? outer.count ?? outer.amount ?? inner.quantity ?? 1) || 1;
          const rawCode =
            inner.cardNumber ??
            inner.card_number ??
            inner.copy_key ??
            inner.code ??
            inner.number ??
            inner.cardCode ??
            inner.id ??
            inner.cardId ??
            outer.cardNumber ??
            outer.card_number ??
            '';
          const rawName = inner.name ?? inner.cardName ?? inner.Nickname ?? outer.name ?? '';
          const rawDesc = inner.Description ?? outer.Description ?? '';
          let card: KayouCard | undefined;
          if (rawCode) card = cardDB.findCardByExternalRef(String(rawCode), zone);
          if (!card && rawDesc) {
            const descCode = String(rawDesc).match(CARD_NUMBER_TOKEN_RE);
            if (descCode) card = cardDB.findCardByExternalRef(descCode[0], zone);
          }
          if (!card && rawName) {
            const nameCode = String(rawName).match(CARD_NUMBER_TOKEN_RE);
            card = cardDB.findCardByExternalRef(nameCode ? nameCode[0] : String(rawName), zone);
          }
          if (card) pushResolvedCard(card, qty, collected);
          else errors.push(`Card "${String(rawCode || rawName || 'Unknown')}" not found in local catalog.`);
        }
      };

      // 2) TTS Saved Object JSON (`ObjectStates[].ContainedObjects`)
      if (!Array.isArray(parsed) && Array.isArray(parsed.ObjectStates)) {
        for (const objState of parsed.ObjectStates as Array<Record<string, unknown>>) {
          if (Array.isArray(objState.ContainedObjects)) {
            for (const item of objState.ContainedObjects) resolveEntry(item);
          } else {
            resolveEntry(objState);
          }
        }
        return {
          deck: {
            id: `deck-${Date.now()}`,
            name: String((parsed.SaveName as string) || deckName),
            ...collected,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
          errors,
          formatDetected: 'PonyRec / Tabletop Simulator JSON',
        };
      }

      // 3) PonyRec API / Structured JSON (`{ name, mainCharacter/main_character, mainDeck, sceneDeck, storyDeck, cards }`)
      const root = (!Array.isArray(parsed) && parsed.deck && typeof parsed.deck === 'object'
        ? parsed.deck
        : parsed) as Record<string, unknown> | unknown[];

      if (Array.isArray(root)) {
        for (const item of root) resolveEntry(item);
      } else {
        const importedName =
          (typeof root.name === 'string' && root.name.trim()) ||
          (typeof root.title === 'string' && root.title.trim()) ||
          (typeof root.deckName === 'string' && root.deckName.trim()) ||
          deckName;

        const mcField = root.mainCharacter ?? root.main_character ?? root.leader ?? root.mc;
        if (mcField) resolveEntry(mcField, 'main-character');

        const mainList = root.mainDeck ?? root.main_deck ?? root.main;
        if (Array.isArray(mainList)) mainList.forEach((item) => resolveEntry(item, 'main'));

        const sceneList = root.sceneDeck ?? root.scene_deck ?? root.scenes ?? root.scene;
        if (Array.isArray(sceneList)) sceneList.forEach((item) => resolveEntry(item, 'scene'));

        const storyList = root.storyDeck ?? root.story_deck ?? root.stories ?? root.story;
        if (Array.isArray(storyList)) storyList.forEach((item) => resolveEntry(item, 'story'));

        const flatCards = root.cards ?? root.list ?? root.entries;
        if (Array.isArray(flatCards)) flatCards.forEach((item) => resolveEntry(item));

        return {
          deck: {
            id: `deck-${Date.now()}`,
            name: importedName,
            ...collected,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
          errors,
          formatDetected: 'PonyRec JSON',
        };
      }

      return {
        deck: {
          id: `deck-${Date.now()}`,
          name: deckName,
          ...collected,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        errors,
        formatDetected: 'JSON Card List',
      };
    } catch {
      return { deck: null, errors: ['Invalid JSON deck format.'] };
    }
  }

  // Universal Plain Text parser (PonyRec Plain Text, Dino_Dexter TTS, TCGArena, DreamTCG, Legends of Equestria, community lists)
  const errors: string[] = [];
  let name = deckName;
  const collected = {
    mainCharacterId: '',
    mainDeckIds: [] as string[],
    sceneDeckIds: [] as string[],
    storyDeckIds: [] as string[],
  };
  let section: 'MC' | 'MAIN' | 'SCENE' | 'STORY' = 'MAIN';
  let resolvedLines = 0;

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    // DreamTCG title banner: `=== Applejack Starter Deck - Official ===`
    const dreamTitleMatch = line.match(/^={2,}\s*(.+?)\s*={2,}$/);
    if (dreamTitleMatch) {
      name = dreamTitleMatch[1].trim() || name;
      continue;
    }

    // Header / Deck Name comments (`# Deck: ...` or `// Deck: ...`)
    const deckNameMatch = line.match(/^(?:#|\/\/)\s*(?:Deck(?:\s*Name)?|Name)\s*:\s*(.+)$/i);
    if (deckNameMatch) {
      name = deckNameMatch[1].trim() || name;
      continue;
    }

    // Section Headers:
    // Supports `MAIN_DECK:`, `// Main Deck (50)`, `# Scene Deck`,
    // AND DreamTCG headers: `[Main Character]`, `[Main Deck — 50/50 cards]`, `[Scene Deck]`, `[Story Deck]`
    const normalizedHeader = line
      .replace(/^(?:#+|\/\/+)\s*/, '')
      .replace(/^\[(.*)\]$/, '$1')
      .replace(/[—–-]\s*\d+\s*\/\s*\d+\s*cards?/gi, '')
      .replace(/\(\s*\d+(?:\s*\/\s*\d+)?\s*(?:cards?)?\s*\)/gi, '')
      .replace(/:$/, '')
      .trim()
      .toUpperCase();

    if (/^(MAIN[_\s-]*CHARACTER|MC|LEADER)$/.test(normalizedHeader)) {
      section = 'MC';
      continue;
    }
    if (/^(MAIN[_\s-]*DECK|MAIN)$/.test(normalizedHeader)) {
      section = 'MAIN';
      continue;
    }
    if (/^(SCENE[_\s-]*DECK|SCENES?)$/.test(normalizedHeader)) {
      section = 'SCENE';
      continue;
    }
    if (/^(STORY[_\s-]*DECK|STORIES|STORY)$/.test(normalizedHeader)) {
      section = 'STORY';
      continue;
    }

    // Legacy single-line `MAIN_CHARACTER: BP01-RR01 // Name`
    if (/^MAIN[_\s-]*CHARACTER\s*:/i.test(line)) {
      const rest = line.replace(/^MAIN[_\s-]*CHARACTER\s*:/i, '').split('//')[0].trim();
      const card = cardDB.findCardByExternalRef(rest, 'main-character');
      if (card) {
        collected.mainCharacterId = card.id;
        resolvedLines++;
      } else {
        errors.push(`Main Character "${rest}" not found.`);
      }
      continue;
    }

    // Skip pure comments that aren't card entries
    if (line.startsWith('//') || line.startsWith('#')) {
      if (line.startsWith('#') && !line.includes('-') && name === deckName) {
        name = line.slice(1).trim() || name;
      }
      continue;
    }

    // Parse card line across ALL PonyRec formats:
    // - Plain Text / TTS: "4 SD01D-C01 Applejack", "15 SD01-ER04 Sweet Apple Acres"
    // - TCGArena:         "4 Applejack SD01D-C01", "15 Sweet Apple Acres SD01-ER04"
    // - DreamTCG:         "Applejack (SD01-RR04)", "4x Applejack (SD01D-C01)", "Tier I: Applebuck Season (SD01D-C06)"
    // - Bracket/Comment:  "4x BP01-C01 // Twilight Sparkle", "4x [BP01-C01] Twilight Sparkle"
    // - Suffix qty/CSV:   "BP01-C01 x4", "4,BP01-C01"
    const preferredZone =
      section === 'MC'
        ? 'main-character'
        : section === 'SCENE'
          ? 'scene'
          : section === 'STORY'
            ? 'story'
            : 'main';

    let qty = 1;
    let body = line.replace(/^(?:Tier|Stage)\s+(?:I|II|III|IV|1|2|3|4)\s*:\s*/i, '').trim();

    const prefixQty = body.match(/^(\d+)\s*[x×]?\s+(.+)$/i) ?? body.match(/^(\d+)\s*,\s*(.+)$/);
    const suffixQty = !prefixQty ? body.match(/^(.+?)\s*(?:[x×]|,|\t)\s*(\d+)$/i) : null;
    if (prefixQty) {
      qty = Math.min(15, Math.max(1, parseInt(prefixQty[1], 10)));
      body = prefixQty[2].trim();
    } else if (suffixQty) {
      qty = Math.min(15, Math.max(1, parseInt(suffixQty[2], 10)));
      body = suffixQty[1].trim();
    }

    // Look for explicit Kayou card code anywhere in the line
    const codeMatch = body.match(CARD_NUMBER_TOKEN_RE);
    let card: KayouCard | undefined;
    if (codeMatch) {
      card = cardDB.findCardByExternalRef(codeMatch[0], preferredZone);
    }
    if (!card) {
      const cleanedName = body.split('//')[0].replace(/\[[^\]]+\]|\([^)]+\)/g, '').replace(/\s+-\s+.+$/, '').trim();
      card = cardDB.findCardByExternalRef(cleanedName, preferredZone);
    }

    if (!card) {
      errors.push(`Unrecognized or unavailable card: "${line}"`);
      continue;
    }

    pushResolvedCard(card, qty, collected);
    resolvedLines++;
  }

  if (resolvedLines === 0) {
    return {
      deck: null,
      errors: errors.length > 0 ? errors : ['No recognizable Kayou / PonyRec cards found in pasted text.'],
    };
  }

  return {
    deck: {
      id: `deck-${Date.now()}`,
      name,
      ...collected,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    errors,
    formatDetected: 'PonyRec / Kayou Text List',
  };
}
