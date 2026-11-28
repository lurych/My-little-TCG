import crypto from 'node:crypto';
import type { KayouCard } from '../types/card.ts';
import type {
  CardExternalSearchResult,
  ExternalSourceCandidate,
  RecoveryConfidenceLevel,
} from '../types/cardArtworkRecovery.ts';
import { computeBufferSha256, inspectImageBuffer } from './cardLibraryStorage.ts';

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const HOST_MIN_INTERVAL_MS = 350;
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const WIKI_BOT_BLOCK_CACHE_MS = 5 * 60 * 1000;

export const ALLOWED_RECOVERY_HOSTS = new Set<string>([
  'ponyrec.net',
  'www.ponyrec.net',
  'fls-a2841c3f-fe05-483e-b40d-dfcab0102e85.laravel.cloud',
  'kayoumylittleponycardgame.miraheze.org',
  'static.wikitide.net',
  'static.miraheze.org',
]);

const USER_AGENT =
  'LegendsOfEquestriaCardRecovery/1.0 (Respectful Read-Only Card Verification; +https://ponyrec.net)';

interface CachedResult<T> {
  value: T;
  expiresAt: number;
}

const hostLastRequestAt = new Map<string, number>();
const ponyRecCache = new Map<string, CachedResult<CardExternalSearchResult['ponyRec']>>();
const wikiCache = new Map<string, CachedResult<CardExternalSearchResult['kayouWiki']>>();
let wikiBlockedUntil = 0;
let wikiBlockReason = '';

function isIpOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  // IPv4 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) return true;
  // IPv6 literal
  if (lower.includes(':') || lower.startsWith('[')) return true;
  return false;
}

/**
 * Strictly validates that an outbound URL is HTTPS, non-IP, on the explicit
 * PonyRec / Kayou Wiki allowlist, and respects robots.txt disallows.
 */
export function assertAllowedRecoveryUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid external URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS URLs are permitted for external card recovery.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in external URLs are not permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (isIpOrPrivateHost(host) || !ALLOWED_RECOVERY_HOSTS.has(host)) {
    throw new Error(`External host "${host}" is not on the approved card recovery allowlist.`);
  }
  // Respect PonyRec robots.txt: Disallow: /cards/search
  if ((host === 'ponyrec.net' || host === 'www.ponyrec.net') && parsed.pathname.startsWith('/cards/search')) {
    throw new Error('Request blocked by PonyRec robots.txt policy (/cards/search is disallowed).');
  }
  return parsed;
}

async function waitForHostPacing(host: string): Promise<void> {
  const now = Date.now();
  const prev = hostLastRequestAt.get(host) ?? 0;
  const elapsed = now - prev;
  if (elapsed < HOST_MIN_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, HOST_MIN_INTERVAL_MS - elapsed));
  }
  hostLastRequestAt.set(host, Date.now());
}

async function readStreamWithLimit(resp: Response, maxBytes: number): Promise<Buffer> {
  if (!resp.body) {
    const ab = await resp.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error(`Remote payload exceeded ${maxBytes} byte safety limit.`);
    }
    return Buffer.from(ab);
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Remote payload exceeded ${maxBytes} byte safety limit.`);
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

export interface SafeFetchResponse {
  status: number;
  ok: boolean;
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
}

export async function safeExternalFetch(
  rawUrl: string,
  options: { accept?: string; maxBytes?: number; timeoutMs?: number } = {}
): Promise<SafeFetchResponse> {
  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  let currentUrl = assertAllowedRecoveryUrl(rawUrl).toString();

  for (let hop = 0; hop <= 3; hop++) {
    const parsed = assertAllowedRecoveryUrl(currentUrl);
    await waitForHostPacing(parsed.hostname.toLowerCase());

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: options.accept || 'text/html,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) {
          throw new Error(`Redirect response (${resp.status}) missing Location header.`);
        }
        const nextResolved = new URL(loc, currentUrl).toString();
        assertAllowedRecoveryUrl(nextResolved);
        currentUrl = nextResolved;
        continue;
      }

      const buffer = await readStreamWithLimit(resp, maxBytes);
      return {
        status: resp.status,
        ok: resp.ok,
        finalUrl: currentUrl,
        contentType: resp.headers.get('content-type') || '',
        buffer,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects from external source.');
}

// ============================================================================
// CANONICAL CARD NUMBER & 5-STEP MATCHING SCORER
// ============================================================================

export function canonicalizeCardCode(raw: string): string {
  const trimmed = String(raw || '').trim();
  const isAlt =
    trimmed.startsWith('※') ||
    /(?:^|[_\-\s])alt(?:$|[_\-\s])/i.test(trimmed) ||
    /(?:^|[_\-\s])parallel(?:$|[_\-\s])/i.test(trimmed);
  const base = trimmed
    .replace(/※/g, '')
    .replace(/\b(alt|parallel)\b/gi, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  // Normalize numeric suffixes so SD01RR001 and SD01RR01 and SD01RR1 compare identically
  const normalizedDigits = base.replace(/(\D+)0*(\d+)$/, (_, prefix: string, digits: string) => {
    return `${prefix}${digits.padStart(3, '0')}`;
  });
  return isAlt ? `ALT:${normalizedDigits}` : normalizedDigits;
}

export function normalizeCardName(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’"`.,:;!?()[\]{}/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSetCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizeRarity(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9+]/g, '');
}

export function evaluateCardMatchPriority(
  target: KayouCard,
  candidate: {
    cardId?: string | null;
    cardNumber?: string | null;
    printedNumber?: string | null;
    cardName?: string | null;
    setCode?: string | null;
    rarity?: string | null;
    variant?: string | null;
  }
): {
  confidence: RecoveryConfidenceLevel;
  matchPriority: 1 | 2 | 3 | 4 | 5;
  matchReason: string;
  score: number;
} {
  const targetIdCanon = canonicalizeCardCode(target.id);
  const targetNumCanon = canonicalizeCardCode(target.cardNumber);
  const targetSet = normalizeSetCode(target.setCode);
  const targetName = normalizeCardName(target.name);
  const targetRarity = normalizeRarity(target.rarity);
  const targetIsAlt = target.cardNumber.startsWith('※') || target.id.toLowerCase().includes('_alt');

  const candIdCanon = candidate.cardId ? canonicalizeCardCode(candidate.cardId) : '';
  const candNumCanon = candidate.cardNumber ? canonicalizeCardCode(candidate.cardNumber) : '';
  const candPrintedCanon = candidate.printedNumber ? canonicalizeCardCode(candidate.printedNumber) : '';
  const candSet = candidate.setCode ? normalizeSetCode(candidate.setCode) : '';
  const candName = candidate.cardName ? normalizeCardName(candidate.cardName) : '';
  const candRarity = candidate.rarity ? normalizeRarity(candidate.rarity) : '';
  const candVariant = String(candidate.variant || '').toLowerCase();
  const candIsAlt =
    candNumCanon.startsWith('ALT:') ||
    candPrintedCanon.startsWith('ALT:') ||
    candVariant.includes('alt') ||
    candVariant.includes('parallel') ||
    candVariant.includes('secret');

  const nameMatchesExact = Boolean(candName && targetName && candName === targetName);
  const nameContains =
    Boolean(candName && targetName) &&
    (candName.includes(targetName) || targetName.includes(candName));
  const setMatches = Boolean(candSet && targetSet && candSet === targetSet);
  const rarityMatches = Boolean(candRarity && targetRarity && candRarity === targetRarity);
  const altConflict = targetIsAlt !== candIsAlt;

  // Step 1: Exact card ID match
  if (candIdCanon && (candIdCanon === targetIdCanon || candIdCanon === targetNumCanon)) {
    if (altConflict) {
      return {
        confidence: 'possible_match',
        matchPriority: 4,
        matchReason: 'Card code matches base number, but alt/parallel variant differs — manual check required.',
        score: 70,
      };
    }
    return {
      confidence: 'exact_match',
      matchPriority: 1,
      matchReason: `Priority 1: Exact card ID match (${target.id}).`,
      score: 100,
    };
  }

  // Step 2: Exact set code & card number match
  const exactNumMatch =
    (candNumCanon && (candNumCanon === targetNumCanon || candNumCanon === targetIdCanon)) ||
    (candPrintedCanon && (candPrintedCanon === targetNumCanon || candPrintedCanon === targetIdCanon));

  if (exactNumMatch) {
    if (altConflict) {
      return {
        confidence: 'possible_match',
        matchPriority: 4,
        matchReason: 'Card number matches, but variant/alt-art status differs — manual verification required.',
        score: 72,
      };
    }
    if (!candSet || setMatches) {
      if (!candName || nameMatchesExact || nameContains) {
        return {
          confidence: 'exact_match',
          matchPriority: 2,
          matchReason: `Priority 2: Exact set (${target.setCode}) & card number (${target.cardNumber}) match.`,
          score: 98,
        };
      }
      return {
        confidence: 'high_confidence',
        matchPriority: 2,
        matchReason: `Card number (${target.cardNumber}) matches, but name differs ("${candidate.cardName}" vs "${target.name}") — confirm visually.`,
        score: 84,
      };
    }
  }

  // Also check un-prefixed alt vs base number match (e.g., SD01-RR-001 vs ※SD01-RR-001)
  const targetBaseNum = targetNumCanon.replace(/^ALT:/, '');
  const candBaseNum = (candNumCanon || candPrintedCanon).replace(/^ALT:/, '');
  if (targetBaseNum && candBaseNum && targetBaseNum === candBaseNum) {
    return {
      confidence: 'possible_match',
      matchPriority: 4,
      matchReason: `Base card number matches (${candidate.cardNumber}), but variant/set metadata needs manual confirmation.`,
      score: 68,
    };
  }

  // Step 3: Exact card name & set match
  if (nameMatchesExact && setMatches) {
    if (rarityMatches && !altConflict) {
      return {
        confidence: 'high_confidence',
        matchPriority: 3,
        matchReason: `Priority 3: Exact card name ("${target.name}"), set (${target.setCode}), and rarity (${target.rarity}) match — manual confirmation required before import.`,
        score: 86,
      };
    }
    return {
      confidence: 'possible_match',
      matchPriority: 3,
      matchReason: `Priority 3: Card name & set match (${target.setCode}), but card number/rarity differs — verify manually.`,
      score: 74,
    };
  }

  // Step 4: Matching rarity & variant / partial name + set
  if (nameContains && (setMatches || rarityMatches)) {
    return {
      confidence: 'possible_match',
      matchPriority: 4,
      matchReason: `Priority 4: Partial name + ${setMatches ? 'set' : 'rarity'} match — requires visual verification.`,
      score: 58,
    };
  }

  // Step 5: Weak/unverified candidate requiring visual comparison
  return {
    confidence: 'unverified_match',
    matchPriority: 5,
    matchReason: 'Priority 5: Weak metadata overlap — visual comparison and manual confirmation required.',
    score: nameContains ? 40 : 20,
  };
}

// ============================================================================
// PONYREC LIVE ADAPTER (RESPECTS ROBOTS.TXT: /cards?q=... ONLY)
// ============================================================================

interface PonyRecCardRow {
  id: number | string;
  card_number?: string | null;
  printed_number?: string | null;
  name?: string | null;
  rarity?: string | null;
  subtype?: string | null;
  variant_kind?: string | null;
  variant_label?: string | null;
  image_url?: string | null;
  thumb_url?: string | null;
  wiki_url?: string | null;
  set?: {
    id?: number | string;
    set_code?: string | null;
    series_name?: string | null;
  } | null;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractPonyRecInertiaCards(html: string): PonyRecCardRow[] {
  const match = html.match(/data-page="([^"]+)"/);
  if (!match || !match[1]) return [];
  try {
    const decoded = decodeHtmlEntities(match[1]);
    const page = JSON.parse(decoded) as {
      props?: {
        cards?: {
          data?: PonyRecCardRow[];
        };
      };
    };
    return Array.isArray(page?.props?.cards?.data) ? page.props.cards.data : [];
  } catch {
    return [];
  }
}

function buildPonyRecSearchQueries(card: KayouCard): string[] {
  const queries: string[] = [];
  const rawNum = String(card.cardNumber || '').trim();
  const cleanNum = rawNum.replace(/^※/, '').trim();
  if (cleanNum) queries.push(cleanNum);

  // Convert formats like SD01-RR-001 -> SD01-RR01 or S1-SR-001 -> S1-SR01
  const compactNum = cleanNum.replace(/-0*(\d+)$/, (_, d: string) => d.padStart(2, '0'));
  if (compactNum && compactNum !== cleanNum) {
    queries.push(compactNum);
  }
  const expandedNum = cleanNum.replace(/([A-Z]+)0*(\d+)$/, (_, prefix: string, d: string) => {
    return `${prefix}-${d.padStart(3, '0')}`;
  });
  if (expandedNum && expandedNum !== cleanNum && expandedNum !== compactNum) {
    queries.push(expandedNum);
  }

  const nameQuery = `${card.name}`.trim();
  if (nameQuery) queries.push(nameQuery);

  return Array.from(new Set(queries)).slice(0, 3);
}

export async function searchPonyRecForCard(
  card: KayouCard,
  options: { bypassCache?: boolean } = {}
): Promise<CardExternalSearchResult['ponyRec']> {
  const cacheKey = `${card.id}::${card.cardNumber}`;
  const now = Date.now();
  if (!options.bypassCache) {
    const cached = ponyRecCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
  }

  const queries = buildPonyRecSearchQueries(card);
  const primarySearchUrl = `https://ponyrec.net/cards?q=${encodeURIComponent(queries[0] || card.name)}`;
  const collectedRows = new Map<string, PonyRecCardRow>();
  let lastErrorStatus: ExternalSourceCandidate['accessStatus'] = 'not_found';
  let lastAccessNote = 'No matching card found on PonyRec for this query.';

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    const url = `https://ponyrec.net/cards?q=${encodeURIComponent(q)}`;
    try {
      const resp = await safeExternalFetch(url, { accept: 'text/html', maxBytes: MAX_HTML_BYTES });
      if (resp.status === 429) {
        lastErrorStatus = 'rate_limited';
        lastAccessNote = 'PonyRec returned HTTP 429 (rate limited). Wait briefly and retry.';
        break;
      }
      if (resp.status === 403) {
        lastErrorStatus = 'bot_protection_403';
        lastAccessNote = 'PonyRec returned HTTP 403 access restriction. Open the source page manually instead.';
        break;
      }
      if (!resp.ok) {
        lastErrorStatus = 'network_error';
        lastAccessNote = `PonyRec returned HTTP ${resp.status}.`;
        continue;
      }
      const html = resp.buffer.toString('utf8');
      const rows = extractPonyRecInertiaCards(html);
      for (const row of rows) {
        const key = String(row.id ?? row.card_number ?? Math.random());
        if (!collectedRows.has(key)) {
          collectedRows.set(key, row);
        }
      }
      // If first exact number query found an exact match, no need to issue extra queries
      const hasExact = Array.from(collectedRows.values()).some((r) => {
        const ev = evaluateCardMatchPriority(card, {
          cardNumber: r.card_number,
          printedNumber: r.printed_number,
          cardName: r.name,
          setCode: r.set?.set_code,
          rarity: r.rarity,
          variant: r.variant_label || r.variant_kind,
        });
        return ev.confidence === 'exact_match';
      });
      if (hasExact) break;
      // Stop after 2 queries if we already have candidates
      if (collectedRows.size >= 4 && i >= 1) break;
    } catch (err) {
      lastErrorStatus = 'network_error';
      lastAccessNote = err instanceof Error ? err.message : 'Unable to reach PonyRec.';
    }
  }

  const scoredCandidates: Array<{ score: number; candidate: ExternalSourceCandidate }> = [];
  for (const row of collectedRows.values()) {
    const evalRes = evaluateCardMatchPriority(card, {
      cardNumber: row.card_number,
      printedNumber: row.printed_number,
      cardName: row.name,
      setCode: row.set?.set_code,
      rarity: row.rarity,
      variant: row.variant_label || row.variant_kind,
    });
    const sourcePageUrl = `https://ponyrec.net/cards/${encodeURIComponent(String(row.id))}`;
    let validImageUrl: string | null = null;
    let validThumbUrl: string | null = null;
    if (row.image_url) {
      try {
        validImageUrl = assertAllowedRecoveryUrl(row.image_url).toString();
      } catch {
        validImageUrl = null;
      }
    }
    if (row.thumb_url) {
      try {
        validThumbUrl = assertAllowedRecoveryUrl(row.thumb_url).toString();
      } catch {
        validThumbUrl = validImageUrl;
      }
    }
    const previewTarget = validThumbUrl || validImageUrl;
    const candidateId = `ponyrec_${crypto
      .createHash('sha1')
      .update(`${row.id}:${row.card_number || ''}:${validImageUrl || ''}`)
      .digest('hex')
      .slice(0, 14)}`;

    scoredCandidates.push({
      score: evalRes.score,
      candidate: {
        candidateId,
        source: 'ponyrec',
        sourceWebsite: 'PonyRec (ponyrec.net)',
        sourcePageUrl,
        imageUrl: validImageUrl,
        thumbUrl: validThumbUrl,
        previewProxyUrl: previewTarget
          ? `/api/dev/card-recovery/external-image-proxy?url=${encodeURIComponent(previewTarget)}`
          : null,
        externalCardId: String(row.id),
        externalCardNumber: row.card_number || row.printed_number || null,
        externalCardName: String(row.name || 'Unknown PonyRec Card'),
        externalSetCode: row.set?.set_code || null,
        externalRarity: row.rarity || null,
        externalVariant: row.variant_label || row.variant_kind || null,
        width: null,
        height: null,
        confidence: evalRes.confidence,
        matchPriority: evalRes.matchPriority,
        matchReason: evalRes.matchReason,
        downloadPermitted: Boolean(validImageUrl),
        accessStatus: validImageUrl ? 'available' : 'manual_only',
        accessNote: validImageUrl
          ? 'Live PonyRec card image available (robots.txt compliant /cards?q= lookup).'
          : 'PonyRec card record found, but no downloadable image URL was returned.',
        attributionNote: `Recovered from PonyRec (${sourcePageUrl})`,
        retrievedAt: Date.now(),
        wikiPageUrl: row.wiki_url || null,
      },
    });
  }

  scoredCandidates.sort((a, b) => b.score - a.score);
  const topCandidates = scoredCandidates.slice(0, 8).map((item) => item.candidate);

  const result: CardExternalSearchResult['ponyRec'] = {
    accessStatus: topCandidates.length > 0 ? 'available' : lastErrorStatus,
    accessNote:
      topCandidates.length > 0
        ? `Found ${topCandidates.length} PonyRec candidate${topCandidates.length === 1 ? '' : 's'} via robots.txt-compliant /cards lookup.`
        : lastAccessNote,
    searchPageUrl: primarySearchUrl,
    candidates: topCandidates,
  };

  ponyRecCache.set(cacheKey, { value: result, expiresAt: now + SEARCH_CACHE_TTL_MS });
  return result;
}

// ============================================================================
// MY LITTLE PONY KAYOU WIKI ADAPTER (HONEST BOT-PROTECTION HANDLING)
// ============================================================================

export function buildKayouWikiUrls(card: KayouCard, knownWikiUrl?: string | null): {
  directPageUrl: string;
  searchPageUrl: string;
} {
  const cleanNum = String(card.cardNumber || '').replace(/^※/, '').trim();
  const slug = `${cleanNum}_${card.name.trim().replace(/\s+/g, '_')}`;
  let directPageUrl = `https://kayoumylittleponycardgame.miraheze.org/wiki/${encodeURIComponent(slug)}`;
  if (knownWikiUrl) {
    try {
      const parsed = assertAllowedRecoveryUrl(knownWikiUrl);
      if (parsed.hostname.toLowerCase() === 'kayoumylittleponycardgame.miraheze.org') {
        directPageUrl = parsed.toString();
      }
    } catch {
      // fall back to computed slug
    }
  }
  const searchPageUrl = `https://kayoumylittleponycardgame.miraheze.org/wiki/Special:Search?search=${encodeURIComponent(
    `${cleanNum} ${card.name}`
  )}`;
  return { directPageUrl, searchPageUrl };
}

export async function searchKayouWikiForCard(
  card: KayouCard,
  options: { bypassCache?: boolean; knownWikiUrl?: string | null } = {}
): Promise<CardExternalSearchResult['kayouWiki']> {
  const { directPageUrl, searchPageUrl } = buildKayouWikiUrls(card, options.knownWikiUrl);
  const cacheKey = `${card.id}::${directPageUrl}`;
  const now = Date.now();

  if (!options.bypassCache) {
    const cached = wikiCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    if (wikiBlockedUntil > now) {
      return {
        accessStatus: 'bot_protection_403',
        accessNote:
          wikiBlockReason ||
          'My Little Pony Kayou Wiki (Miraheze) currently restricts automated server API requests (HTTP 403 anti-bot challenge). Open the direct Wiki page below in your browser and use Manual Upload Replacement to import with Wiki attribution.',
        directPageUrl,
        searchPageUrl,
        candidates: [],
      };
    }
  }

  const cleanNum = String(card.cardNumber || '').replace(/^※/, '').trim();
  const apiUrl =
    `https://kayoumylittleponycardgame.miraheze.org/w/api.php` +
    `?action=query&generator=search&gsrsearch=${encodeURIComponent(`${cleanNum} ${card.name}`)}` +
    `&gsrlimit=5&prop=pageimages|info&inprop=url&piprop=original|thumbnail&pithumbsize=420&format=json`;

  try {
    const resp = await safeExternalFetch(apiUrl, {
      accept: 'application/json',
      maxBytes: MAX_HTML_BYTES,
    });

    const text = resp.buffer.toString('utf8');
    const looksLikeBotCheck =
      resp.status === 403 ||
      /unusual activity|security check|miraheze.*blocked|cf-chl|captcha/i.test(text);

    if (looksLikeBotCheck) {
      const reason =
        'My Little Pony Kayou Wiki (Miraheze) returned HTTP 403 anti-bot verification for server requests. Automated scraping is never bypassed; open the direct Wiki page in your browser and use Manual Upload Replacement to save the image with full Wiki attribution.';
      wikiBlockedUntil = Date.now() + WIKI_BOT_BLOCK_CACHE_MS;
      wikiBlockReason = reason;
      const result: CardExternalSearchResult['kayouWiki'] = {
        accessStatus: 'bot_protection_403',
        accessNote: reason,
        directPageUrl,
        searchPageUrl,
        candidates: [],
      };
      wikiCache.set(cacheKey, { value: result, expiresAt: now + WIKI_BOT_BLOCK_CACHE_MS });
      return result;
    }

    if (resp.status === 429) {
      return {
        accessStatus: 'rate_limited',
        accessNote: 'Kayou Wiki returned HTTP 429 (rate limited). Open the Wiki page manually or retry later.',
        directPageUrl,
        searchPageUrl,
        candidates: [],
      };
    }

    if (!resp.ok || !resp.contentType.includes('json')) {
      return {
        accessStatus: 'manual_only',
        accessNote: `Kayou Wiki API returned HTTP ${resp.status} (${resp.contentType || 'non-JSON'}). Use the direct Wiki page link for manual verification.`,
        directPageUrl,
        searchPageUrl,
        candidates: [],
      };
    }

    const parsed = JSON.parse(text) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid?: number;
            title?: string;
            fullurl?: string;
            original?: { source?: string; width?: number; height?: number };
            thumbnail?: { source?: string; width?: number; height?: number };
          }
        >;
      };
    };

    const pages = Object.values(parsed?.query?.pages || {});
    const scored: Array<{ score: number; candidate: ExternalSourceCandidate }> = [];

    for (const p of pages) {
      const title = String(p.title || '').trim();
      const pageUrl = p.fullurl || directPageUrl;
      const rawImg = p.original?.source || p.thumbnail?.source || null;
      let validImg: string | null = null;
      if (rawImg) {
        try {
          validImg = assertAllowedRecoveryUrl(rawImg).toString();
        } catch {
          validImg = null;
        }
      }
      const codeMatch = title.match(/\b([A-Z]{1,4}\d{0,2}-[A-Z0-9]{1,5}-?\d{1,4})\b/i);
      const evalRes = evaluateCardMatchPriority(card, {
        cardNumber: codeMatch ? codeMatch[1] : null,
        cardName: title.replace(codeMatch ? codeMatch[1] : '', '').trim(),
      });
      const candidateId = `wiki_${crypto
        .createHash('sha1')
        .update(`${p.pageid || title}:${validImg || ''}`)
        .digest('hex')
        .slice(0, 14)}`;

      scored.push({
        score: evalRes.score,
        candidate: {
          candidateId,
          source: 'kayou_wiki',
          sourceWebsite: 'My Little Pony Kayou Wiki (Miraheze)',
          sourcePageUrl: pageUrl,
          imageUrl: validImg,
          thumbUrl: p.thumbnail?.source || validImg,
          previewProxyUrl: validImg
            ? `/api/dev/card-recovery/external-image-proxy?url=${encodeURIComponent(validImg)}`
            : null,
          externalCardId: p.pageid ? String(p.pageid) : null,
          externalCardNumber: codeMatch ? codeMatch[1] : null,
          externalCardName: title || card.name,
          externalSetCode: null,
          externalRarity: null,
          externalVariant: null,
          width: p.original?.width ?? p.thumbnail?.width ?? null,
          height: p.original?.height ?? p.thumbnail?.height ?? null,
          confidence: evalRes.confidence,
          matchPriority: evalRes.matchPriority,
          matchReason: evalRes.matchReason,
          downloadPermitted: Boolean(validImg),
          accessStatus: validImg ? 'available' : 'manual_only',
          accessNote: validImg
            ? 'Retrieved via read-only MediaWiki API.'
            : 'Wiki page found, but no direct image attachment was returned by the API.',
          attributionNote: `Recovered from My Little Pony Kayou Wiki (${pageUrl})`,
          retrievedAt: Date.now(),
        },
      });
    }

    scored.sort((a, b) => b.score - a.score);
    const candidates = scored.slice(0, 6).map((x) => x.candidate);
    const result: CardExternalSearchResult['kayouWiki'] = {
      accessStatus: candidates.length > 0 ? 'available' : 'not_found',
      accessNote:
        candidates.length > 0
          ? `Found ${candidates.length} Kayou Wiki candidate${candidates.length === 1 ? '' : 's'} via read-only MediaWiki API.`
          : 'No matching page returned from Kayou Wiki MediaWiki API. Try opening the direct Wiki page or search link.',
      directPageUrl,
      searchPageUrl,
      candidates,
    };
    wikiCache.set(cacheKey, { value: result, expiresAt: now + SEARCH_CACHE_TTL_MS });
    return result;
  } catch (err) {
    return {
      accessStatus: 'network_error',
      accessNote: `Kayou Wiki request could not complete: ${err instanceof Error ? err.message : 'Network error'}. Open the direct Wiki page manually instead.`,
      directPageUrl,
      searchPageUrl,
      candidates: [],
    };
  }
}

export async function searchAllExternalSourcesForCard(
  card: KayouCard,
  options: { includePonyRec?: boolean; includeKayouWiki?: boolean; bypassCache?: boolean } = {}
): Promise<CardExternalSearchResult> {
  const includePonyRec = options.includePonyRec !== false;
  const includeKayouWiki = options.includeKayouWiki !== false;

  const ponyRec = includePonyRec
    ? await searchPonyRecForCard(card, { bypassCache: options.bypassCache })
    : {
        accessStatus: 'manual_only' as const,
        accessNote: 'PonyRec search skipped for this run.',
        searchPageUrl: `https://ponyrec.net/cards?q=${encodeURIComponent(card.cardNumber || card.name)}`,
        candidates: [],
      };

  const knownWikiUrl =
    ponyRec.candidates.find((c) => c.confidence === 'exact_match' && c.wikiPageUrl)?.wikiPageUrl ??
    ponyRec.candidates.find((c) => c.wikiPageUrl)?.wikiPageUrl ??
    null;

  const kayouWiki = includeKayouWiki
    ? await searchKayouWikiForCard(card, { bypassCache: options.bypassCache, knownWikiUrl })
    : (() => {
        const urls = buildKayouWikiUrls(card, knownWikiUrl);
        return {
          accessStatus: 'manual_only' as const,
          accessNote: 'Kayou Wiki search skipped for this run.',
          directPageUrl: urls.directPageUrl,
          searchPageUrl: urls.searchPageUrl,
          candidates: [],
        };
      })();

  return {
    cardId: card.id,
    cardNumber: card.cardNumber,
    cardName: card.name,
    setCode: card.setCode,
    rarity: card.rarity,
    searchedAt: Date.now(),
    ponyRec,
    kayouWiki,
  };
}

// ============================================================================
// SAFE IMAGE DOWNLOADER & PREVIEW PROXY HELPER
// ============================================================================

export type SafeExternalImageDownloadResult =
  | {
      ok: true;
      buffer: Buffer;
      mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
      ext: 'png' | 'jpg' | 'webp' | 'gif';
      width: number | null;
      height: number | null;
      sha256: string;
      byteSize: number;
      finalUrl: string;
    }
  | {
      ok: false;
      error: string;
      statusCode: number;
    };

export async function downloadAllowedExternalImage(
  rawUrl: string
): Promise<SafeExternalImageDownloadResult> {
  try {
    assertAllowedRecoveryUrl(rawUrl);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'External URL is not allowed.',
      statusCode: 400,
    };
  }

  try {
    const resp = await safeExternalFetch(rawUrl, {
      accept: 'image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8',
      maxBytes: MAX_IMAGE_BYTES,
    });
    if (!resp.ok) {
      return {
        ok: false,
        error: `External image source returned HTTP ${resp.status}.`,
        statusCode: resp.status === 403 ? 403 : 502,
      };
    }
    const header = inspectImageBuffer(resp.buffer);
    if (!header) {
      return {
        ok: false,
        error: 'Downloaded payload failed magic-byte image validation (must be PNG, JPEG, WebP, or GIF).',
        statusCode: 415,
      };
    }
    const sha256 = computeBufferSha256(resp.buffer);
    return {
      ok: true,
      buffer: resp.buffer,
      mimeType: header.mimeType,
      ext: header.ext,
      width: header.width,
      height: header.height,
      sha256,
      byteSize: resp.buffer.length,
      finalUrl: resp.finalUrl,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'External image download failed.',
      statusCode: 502,
    };
  }
}
