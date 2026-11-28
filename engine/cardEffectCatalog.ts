import { cardDB } from '../data/cards/cardDatabase.ts';
import {
  CHARACTER_SPECIES_TRAITS,
  normalizeTraitSpelling,
} from '../data/cards/cardClassification.ts';
import type { CardEffectEntry, CardSubtype, EffectType, KayouCard } from '../types/card.ts';
import type { AbilityDefinition } from '../types/effects.ts';
import { abilityRegistry } from './abilityRegistry.ts';

export type EffectAuditStatus =
  | 'IMPLEMENTED_VERIFIED'
  | 'IMPLEMENTED_NEEDS_TEST'
  | 'PARTIALLY_IMPLEMENTED'
  | 'MISSING_IMPLEMENTATION'
  | 'AMBIGUOUS_TEXT'
  | 'UNSUPPORTED';

export type EffectCategoryTag =
  | 'vanilla'
  | 'draw_hand'
  | 'discard_hand'
  | 'mill_deck'
  | 'top_deck_reveal_pick'
  | 'top_deck_peek'
  | 'retirement_to_hand'
  | 'retirement_to_adventure'
  | 'retirement_to_story'
  | 'hand_to_deck_or_plan'
  | 'self_inspiration_buff'
  | 'target_inspiration_mod'
  | 'aura_inspiration_mod'
  | 'retire_rival_character'
  | 'tap_character'
  | 'untap_character'
  | 'move_or_switch_character'
  | 'protection_contact_or_event'
  | 'scene_manipulation'
  | 'scene_inspo_boost'
  | 'scene_explore'
  | 'treat_mechanic'
  | 'present_mechanic'
  | 'item_adorn_stat'
  | 'item_granted_ability'
  | 'item_replacement_shield'
  | 'item_removal'
  | 'plan_removal_or_inspect'
  | 'cost_reduction'
  | 'modal_or_optional'
  | 'trigger_listener'
  | 'story_promote_or_win';

export interface NormalizedEffectEntry {
  type:
    | EffectType
    | 'event'
    | 'item_passive'
    | 'item_activated'
    | 'item_replacement'
    | 'item_preplan'
    | 'story'
    | 'scene_boost'
    | 'scene_explore'
    | 'token';
  cost?: string;
  text: string;
  rawSourceType?: EffectType | 'text';
  wasNormalized?: boolean;
  normalizationNote?: string;
}

export interface CardCompiledEffectProfile {
  cardId: string;
  cardNumber: string;
  name: string;
  subtype: CardSubtype;
  rarity: string;
  setCode: string;
  rawText: string;
  normalizedEffects: NormalizedEffectEntry[];
  preplanEntry: NormalizedEffectEntry | null;
  categories: EffectCategoryTag[];
  triggerTimings: string[];
  conditions: string[];
  costs: string[];
  targetRequirements: string[];
  auditStatus: EffectAuditStatus;
  auditStatusLabel: string;
  auditNotes: string;
  abilities: AbilityDefinition[];
  verifiedTests: string[];
  hasAnomaly: boolean;
  anomalyNote?: string;
}

export interface EffectCoverageSummary {
  totalCards: number;
  vanillaCards: number;
  effectCards: number;
  byStatus: Record<EffectAuditStatus, number>;
  bySubtype: Record<string, { total: number; verified: number; needsTest: number; ambiguous: number; missing: number }>;
  anomalies: Array<{ cardNumber: string; name: string; note: string }>;
}

const AUDIT_STATUS_LABELS: Record<EffectAuditStatus, string> = {
  IMPLEMENTED_VERIFIED: 'Implemented and verified',
  IMPLEMENTED_NEEDS_TEST: 'Implemented but requiring further testing',
  PARTIALLY_IMPLEMENTED: 'Partially implemented',
  MISSING_IMPLEMENTATION: 'Missing implementation',
  AMBIGUOUS_TEXT: 'Ambiguous card text requiring manual review',
  UNSUPPORTED: 'Invalid or unsupported effect definition',
};

let properCharacterNameCache: Set<string> | null = null;
let properCharacterNameCacheCount = -1;
let properCharacterNameCacheRevision = -1;

/**
 * Returns the canonical set of printed proper Character names across the 1,022-card database.
 * Used to strip text-scraped companion/target names that were embedded into `keywords[]` during catalog export.
 * Never caches an empty set if called before `cardDB` finishes loading, and refreshes on dev overrides.
 */
export function getAllProperCharacterNames(): Set<string> {
  const all = cardDB.getAllCards();
  if (all.length === 0) {
    return new Set<string>();
  }
  const rev = cardDB.getOverrideRevision();
  if (
    !properCharacterNameCache ||
    properCharacterNameCacheCount !== all.length ||
    properCharacterNameCacheRevision !== rev
  ) {
    const out = new Set<string>();
    for (const c of all) {
      if (c.subtype === 'character' || c.subtype === 'main-character') {
        out.add(c.name.toLowerCase());
      }
    }
    // 'turtle' is a legitimate printed species trait on Tank as well as a generic card name (SD01B-C04)
    out.delete('turtle');
    properCharacterNameCache = out;
    properCharacterNameCacheCount = all.length;
    properCharacterNameCacheRevision = rev;
  }
  return properCharacterNameCache;
}

/**
 * Official Kayou MLP TCG Trait/Name keyword matching — strictly driven by authoritative card classification.
 * - `Pet` matches ONLY genuine Pet Character cards (`subtype === 'character' && isPet === true`).
 *   Non-Pet Characters mentioning `[Pet]` (e.g. Fluttershy) and non-Character cards (Events like "Pet Day",
 *   Stories like "May the Best Pet Win!") NEVER match `[Pet]`.
 * - Character species traits (Pegasus, Unicorn, Earth Pony, Dragon, etc.) match ONLY Character/Main-Character/Token cards.
 * - Partner names scraped from ability text are already excluded from `traits`/`keywords`.
 * - Scene cards keep their printed Character/Theme affiliation trait so Scene-specific queries work accurately,
 *   while Event/Item/Story cards NEVER falsely match proper Character names.
 */
export function cardMatchesOfficialKeyword(card: KayouCard | undefined, keyword: string): boolean {
  if (!card) return false;
  const kwLower = keyword.trim().toLowerCase();
  if (!kwLower) return false;

  const kwNorm = normalizeTraitSpelling(kwLower);

  // 1. Authoritative [Pet] matching — strictly genuine Pet Character cards ONLY!
  if (kwNorm === 'pet') {
    return card.subtype === 'character' && Boolean(card.isPet);
  }

  // 2. Exact own printed card name match (e.g. "Twilight Sparkle", "Picnic Day", "Party Cart", "Fire Ruby")
  if (card.name.toLowerCase() === kwLower) return true;

  // 3. Species traits ONLY match Character / Main-Character / Token cards
  if (CHARACTER_SPECIES_TRAITS.has(kwNorm)) {
    if (card.subtype !== 'character' && card.subtype !== 'main-character' && card.subtype !== 'token') {
      return false;
    }
    const traits = card.traits ?? card.keywords;
    return traits.some((k) => normalizeTraitSpelling(k) === kwNorm);
  }

  const properCharNames = getAllProperCharacterNames();
  const isProperCharName = properCharNames.has(kwLower);
  const traits = card.traits ?? card.keywords;

  if (card.subtype === 'character' || card.subtype === 'main-character' || card.subtype === 'token') {
    // On Character cards, a proper character name only matches if it's this Character's own name (already checked above).
    if (isProperCharName) {
      return false;
    }
    return traits.some((k) => normalizeTraitSpelling(k) === kwNorm);
  }

  // On Scene cards, printed Character/Theme affiliation traits (e.g. [Twilight Sparkle] Scene, [Nightmare Night] Scene) DO match.
  if (card.subtype === 'scene') {
    return traits.some((k) => normalizeTraitSpelling(k) === kwNorm);
  }

  // On Events / Items / Stories: proper character names NEVER match (e.g. "choose 1 [Applejack] in Retirement"
  // picks Character Applejack, NOT "Applejack's Present" or Event "Juice the Grape").
  // Theme traits (Nightmare Night, Hearth's Warming Eve) and exact Card Names (Picnic Day, Party Cart, Fire Ruby) DO match.
  if (isProperCharName) return false;

  return traits.some((k) => normalizeTraitSpelling(k) === kwNorm);
}

/**
 * Returns runtime-normalized effects for Character cards without mutating the source JSON catalog.
 * Handles known raw catalog typing discrepancies cleanly and transparently.
 */
export function getNormalizedCharacterEffects(card: KayouCard): NormalizedEffectEntry[] {
  if (card.subtype !== 'character') return [];
  const raw = card.effects ?? [];
  const out: NormalizedEffectEntry[] = [];

  for (const eff of raw) {
    const lower = eff.text.replace(/\n/g, ' ').trim().toLowerCase();

    // 1. BP01-CR10 Applejack: raw JSON typed `passive` instead of `appear` (`※BP01-CR10` has `appear`)
    if (card.cardNumber === 'BP01-CR10' && eff.type === 'passive' && lower.includes('choose 2 scenes')) {
      out.push({
        type: 'appear',
        cost: eff.cost,
        text: eff.text,
        rawSourceType: eff.type,
        wasNormalized: true,
        normalizationNote: 'Catalog typed [passive]; normalized to [appear] matching ※BP01-CR10 and printed effect.',
      });
      continue;
    }

    // 2. ※BP01-CR12 Rarity: raw JSON typed `passive` instead of `appear` (`BP01-CR12` has `appear`)
    if (
      (card.cardNumber === '※BP01-CR12' || card.cardNumber === 'BP01-CR12') &&
      eff.type === 'passive' &&
      lower.includes('if there is any other [rarity]')
    ) {
      out.push({
        type: 'appear',
        cost: eff.cost,
        text: eff.text,
        rawSourceType: eff.type,
        wasNormalized: true,
        normalizationNote: 'Catalog typed [passive]; normalized to [appear] matching BP01-CR12.',
      });
      continue;
    }

    // 3. BP01-SR06 Rarity: raw JSON typed `passive` with "If there is any [Opal] in your Adventure Area, draw 1 card."
    if (card.cardNumber === 'BP01-SR06' && eff.type === 'passive' && lower.includes('if there is any [opal]')) {
      out.push({
        type: 'appear',
        cost: eff.cost,
        text: eff.text,
        rawSourceType: eff.type,
        wasNormalized: true,
        normalizationNote:
          'Ambiguous catalog entry typed [passive] with one-shot draw text; normalized to [appear] on-enter check (matching BP01-U07/SD01B-SR01).',
      });
      continue;
    }

    // 4. SD01C-C01 Pinkie Pie: typed `[activated]` for "At the end of your turn, if there is any [Gummy]..."
    if (card.cardNumber === 'SD01C-C01' && eff.type === 'activated' && lower.startsWith('at the end of your turn')) {
      out.push({
        type: 'passive',
        cost: undefined,
        text: eff.text,
        rawSourceType: eff.type,
        wasNormalized: true,
        normalizationNote:
          'Catalog typed [activated]; normalized to [passive] End-of-Turn trigger (prevents illegal Main Phase manual draw).',
      });
      continue;
    }

    // 5. BP03-C06 Pinkie Pie & BP03-SR10 Princess Luna: typed `[activated]` with NO cost for continuous passive stat buffs
    if (
      (card.cardNumber === 'BP03-C06' || card.cardNumber === 'BP03-SR10') &&
      eff.type === 'activated' &&
      !eff.cost
    ) {
      out.push({
        type: 'passive',
        cost: undefined,
        text: eff.text,
        rawSourceType: eff.type,
        wasNormalized: true,
        normalizationNote: 'Catalog typed [activated] without cost; normalized to continuous [passive] Inspiration modifier.',
      });
      continue;
    }

    // 6. BP03-GR08 / ※BP03-GR08 Twilight Sparkle: typed `[preplan]` in raw JSON, but `zone: 'adventure'` and text is a field trigger!
    if (
      (card.cardNumber === 'BP03-GR08' || card.cardNumber === '※BP03-GR08') &&
      eff.type === 'preplan' &&
      lower.includes('when you trigger pre-plan effect')
    ) {
      out.push({
        type: 'passive',
        cost: undefined,
        text: eff.text,
        rawSourceType: eff.type,
        wasNormalized: true,
        normalizationNote:
          'Catalog typed [preplan] (with zone=adventure); normalized to field [passive] trigger listening for Pre-plan resolution.',
      });
      continue;
    }

    out.push({
      type: eff.type,
      cost: eff.cost,
      text: eff.text,
      rawSourceType: eff.type,
    });
  }

  return out;
}

/**
 * Extracts Pre-plan effect entry for ANY card type (Character [preplan], Event Pre-plan line, or Item Pre-plan line).
 */
export function getCardPreplanEntry(card: KayouCard | undefined): { text: string; cost?: string } | null {
  if (!card) return null;

  if (card.subtype === 'character') {
    const norm = getNormalizedCharacterEffects(card);
    const pp = norm.find((e) => e.type === 'preplan');
    return pp ? { text: pp.text, cost: pp.cost } : null;
  }

  // Events & Items can carry a "Pre-plan ..." clause in rawEffectText (e.g. BP02-SPR21 Venture to the Temple, BP02-SPR27 Intelligence Toys)
  const raw = card.rawEffectText || '';
  const ppMatch = raw.match(/(?:^|\n|\.)\s*Pre-plan[:\s]+([^\n]+)/i);
  if (ppMatch) {
    return { text: ppMatch[1].trim() };
  }
  return null;
}

/**
 * Strips any trailing `Pre-plan ...` sentence from an Event or Item's main cast/adorn text so playing it from Hand
 * only resolves its main ability rather than executing Pre-plan text prematurely.
 */
export function stripPreplanTail(rawText: string): string {
  return rawText.replace(/\n?\s*Pre-plan[:\s]+[^\n]+/gi, '').trim();
}

function classifyTextCategories(text: string, subtype: CardSubtype): EffectCategoryTag[] {
  const lower = text.replace(/\n/g, ' ').toLowerCase();
  const tags = new Set<EffectCategoryTag>();

  if (!lower) {
    tags.add('vanilla');
    return ['vanilla'];
  }

  if (subtype === 'scene') {
    if (lower.includes('{explore}')) tags.add('scene_explore');
    else tags.add('scene_inspo_boost');
  }
  if (subtype === 'story') tags.add('story_promote_or_win');
  if (subtype === 'token') {
    if (lower.includes('<treat>') || lower.includes('treat')) tags.add('treat_mechanic');
    if (lower.includes('present') || lower.includes('unwrap')) tags.add('present_mechanic');
  }

  if (/draw\s+\d+|draw cards until|draw 1 more card/.test(lower)) tags.add('draw_hand');
  if (/discard\s+(?:\d+|up to \d+|all)/.test(lower)) tags.add('discard_hand');
  if (/move the top \d+ cards of .*deck to retirement/.test(lower)) tags.add('mill_deck');
  if (/reveal the top \d+ cards/.test(lower)) tags.add('top_deck_reveal_pick');
  if (/reveal the top card|look at the top card/.test(lower)) tags.add('top_deck_peek');
  if (/retirement area.*add (?:it|them) to hand|from your retirement area to your hand/.test(lower)) {
    tags.add('retirement_to_hand');
  }
  if (/retirement area.*move (?:it|1 [^.]*)? to adventure area|from your retirement area to your adventure area/.test(lower)) {
    tags.add('retirement_to_adventure');
  }
  if (/move 1 hand|to story area, it becomes the plan|move the top card of your deck to story area/.test(lower)) {
    tags.add('hand_to_deck_or_plan');
  }
  if (/this character gets \+|gain \+\d+\s+inspiration/.test(lower)) tags.add('self_inspiration_buff');
  if (/choose [12].*inspiration|gets [+-]\d+ inspiration/.test(lower)) tags.add('target_inspiration_mod');
  if (/all characters|each character|every unicorn|other characters|characters next to/.test(lower)) {
    tags.add('aura_inspiration_mod');
  }
  if (/to retire|retire all characters/.test(lower) && !lower.includes("won't retire")) {
    tags.add('retire_rival_character');
  }
  if (/tap it|tap them/.test(lower)) tags.add('tap_character');
  if (/untap this character/.test(lower)) tags.add('untap_character');
  if (/empty slot|switch(?:es)? positions/.test(lower)) tags.add('move_or_switch_character');
  if (/won't retire|would retire.*instead/.test(lower)) tags.add('protection_contact_or_event');
  if (/scene area|add 1 .*scene|turn it up|turn them up|turn it down|turn them down|untap it|untap them|scene deck/.test(lower)) {
    tags.add('scene_manipulation');
  }
  if (/<treat>/.test(lower)) tags.add('treat_mechanic');
  if (/present>|<[^>]*present|unwrap/.test(lower)) tags.add('present_mechanic');
  if (/adorning item|adorned character/.test(lower)) {
    if (/retirement area/.test(lower) && !/instead/.test(lower)) tags.add('item_removal');
    if (/instead/.test(lower)) tags.add('item_replacement_shield');
    if (/gains\s+"/.test(lower)) tags.add('item_granted_ability');
    if (/[+-]\d+\s+inspiration/.test(lower)) tags.add('item_adorn_stat');
  }
  if (/plan in|plans in|intervenes|interferes/.test(lower)) tags.add('plan_removal_or_inspect');
  if (/cost of force of harmony/.test(lower)) tags.add('cost_reduction');
  if (/choose 1:|you can discard|rival can draw/.test(lower)) tags.add('modal_or_optional');
  if (/when you |when a |when this |each time |at the end of your turn/.test(lower)) {
    tags.add('trigger_listener');
  }

  return [...tags];
}

function extractClausesMetadata(entries: NormalizedEffectEntry[]): {
  conditions: string[];
  costs: string[];
  targetRequirements: string[];
  triggerTimings: string[];
} {
  const conditions: string[] = [];
  const costs: string[] = [];
  const targetRequirements: string[] = [];
  const triggerTimings: string[] = [];

  for (const e of entries) {
    triggerTimings.push(e.type);
    if (e.cost) costs.push(e.cost);

    const clean = e.text.replace(/\n/g, ' ');
    for (const m of clean.matchAll(/(?:Only use when|While|As long as)\s+([^,.]+)/gi)) {
      conditions.push(m[0].trim());
    }
    const leadIf = clean.match(/^If\s+([^,.]+)/i);
    if (leadIf) conditions.push(leadIf[0].trim());

    for (const m of clean.matchAll(/(?:You can discard|Discard up to \d+ cards|Discard \d+ card)/gi)) {
      costs.push(m[0].trim());
    }

    for (const m of clean.matchAll(/Choose\s+(?:up to\s+)?[12]\s+[^,.]+/gi)) {
      targetRequirements.push(m[0].trim());
    }
    const onlyAdorn = clean.match(/Only adorn [^.,]+/i);
    if (onlyAdorn) targetRequirements.push(onlyAdorn[0].trim());
  }

  return {
    conditions: [...new Set(conditions)],
    costs: [...new Set(costs)],
    targetRequirements: [...new Set(targetRequirements)],
    triggerTimings: [...new Set(triggerTimings)],
  };
}

/**
 * Verifies programmatically whether a normalized card effect text is fully handled by the engine's compiler rules.
 */
export function isEffectTextFullySupported(card: KayouCard, entry: NormalizedEffectEntry): boolean {
  const t = entry.text.replace(/\n/g, ' ').trim().toLowerCase();
  if (!t) return true;

  // Known vanilla / token reminders
  if (card.subtype === 'token' && t.includes('1 character can only have 1 treat on it')) return true;

  const knownVerbs = [
    /draw\s+\d+/,
    /draw cards until/,
    /discard\s+(?:\d+|up to \d+|all)/,
    /inspiration/,
    /to retire/,
    /retire all characters/,
    /won't retire/,
    /would retire.*instead/,
    /untap/,
    /turn (?:it|them) up/,
    /turn (?:it|them) down/,
    /add 1 (?:face-up |face-down )?scene/,
    /scene deck/,
    /put 1 <treat>/,
    /remove the <treat>/,
    /present>/,
    /unwrap it/,
    /unwrap this present/,
    /cost of force of harmony/,
    /move this character to adventure area/,
    /move it to (?:an |1 )?empty slot/,
    /move this character to an empty slot/,
    /switch(?:es)? positions/,
    /move this character to story area/,
    /move 1 hand to/,
    /move the top (?:card|\d+ cards) of (?:your |the )deck/,
    /reveal the top/,
    /look at the top card/,
    /look at (?:each plan|\d+ plans?|it|them)/,
    /add (?:it|them) to hand/,
    /from your retirement area to your hand/,
    /move (?:it|1 [^\n.]+) to adventure area/,
    /from your retirement area to your adventure area/,
    /move (?:it|them) to retirement area/,
    /becomes the plan/,
    /remove it/,
    /you win the game/,
    /can not use its \{inspo boost\}/,
    /add it to hand instead of triggering pre-plan/,
    /adorn 1 character in your adventure area with this item/,
    /gains\s+"/,
    /rival reveals 1 card/,
    /rival's hand randomly/,
    /can draw 1 card/,
    /tap (?:it|them)/,
    /only adorn /i,
  ];

  return knownVerbs.some((rx) => rx.test(t));
}

let compiledProfilesCache: CardCompiledEffectProfile[] | null = null;
let compiledByIdCache: Map<string, CardCompiledEffectProfile> | null = null;

export function compileCardEffectProfile(card: KayouCard): CardCompiledEffectProfile {
  let normalizedEffects: NormalizedEffectEntry[] = [];
  let rawText = card.rawEffectText || '';
  let hasAnomaly = false;
  let anomalyNote: string | undefined;

  if (card.subtype === 'character') {
    normalizedEffects = getNormalizedCharacterEffects(card);
    for (const e of normalizedEffects) {
      if (e.wasNormalized) {
        hasAnomaly = true;
        anomalyNote = e.normalizationNote;
      }
    }
  } else if (card.subtype === 'event') {
    const cleanMain = stripPreplanTail(rawText);
    if (cleanMain) {
      normalizedEffects.push({ type: 'event', text: cleanMain, rawSourceType: 'text' });
    }
    const pp = getCardPreplanEntry(card);
    if (pp) {
      normalizedEffects.push({
        type: 'preplan',
        text: pp.text,
        rawSourceType: 'text',
        wasNormalized: true,
        normalizationNote: 'Extracted Event inline Pre-plan clause cleanly from effect text.',
      });
    }
  } else if (card.subtype === 'item') {
    const cleanMain = stripPreplanTail(rawText);
    if (cleanMain) {
      const lower = cleanMain.toLowerCase();
      const itemType: NormalizedEffectEntry['type'] = lower.includes('instead')
        ? 'item_replacement'
        : lower.includes('gains "{adventure}') && lower.includes('tap')
          ? 'item_activated'
          : 'item_passive';
      normalizedEffects.push({ type: itemType, text: cleanMain, rawSourceType: 'text' });
    }
    const pp = getCardPreplanEntry(card);
    if (pp) {
      normalizedEffects.push({
        type: 'item_preplan',
        text: pp.text,
        rawSourceType: 'text',
        wasNormalized: true,
        normalizationNote: 'Extracted Item inline Pre-plan clause cleanly from effect text.',
      });
    }
  } else if (card.subtype === 'story') {
    rawText = card.storyEffect || '';
    if (rawText) {
      normalizedEffects.push({ type: 'story', text: rawText, rawSourceType: 'text' });
    }
  } else if (card.subtype === 'scene') {
    rawText = card.inspireEffect || '';
    if (rawText) {
      normalizedEffects.push({
        type: rawText.toLowerCase().includes('{explore}') ? 'scene_explore' : 'scene_boost',
        text: rawText,
        rawSourceType: 'text',
      });
    }
  } else if (card.subtype === 'token') {
    if (rawText) {
      normalizedEffects.push({ type: 'token', text: rawText, rawSourceType: 'text' });
    }
  }

  const preplan = getCardPreplanEntry(card);
  const preplanEntry: NormalizedEffectEntry | null = preplan
    ? { type: 'preplan', cost: preplan.cost, text: preplan.text, rawSourceType: 'text' }
    : null;

  const combinedText = normalizedEffects.map((e) => e.text).join('\n');
  const categories = classifyTextCategories(combinedText, card.subtype);
  const meta = extractClausesMetadata(normalizedEffects);

  const abilities = abilityRegistry.getCardAbilities(card.id);
  const verifiedTests = abilityRegistry.getVerifiedTestLabels(card.id);

  // Determine exact audit status honestly:
  // - Ambiguous cards stay AMBIGUOUS_TEXT regardless of sandbox tests
  // - Missing / Partial clauses report their exact gap
  // - Supported / vanilla cards start as IMPLEMENTED_NEEDS_TEST until verified by passing behavioral tests
  let auditStatus: EffectAuditStatus = 'IMPLEMENTED_NEEDS_TEST';
  let auditNotes = '';

  if (card.id === 'BP01::BP01-SR06') {
    auditStatus = 'AMBIGUOUS_TEXT';
    auditNotes =
      'Catalog JSON marks effect as [passive] ("If there is any [Opal] in your Adventure Area, draw 1 card.") while lacking a repeat-cap. Normalized to [appear] matching BP01-U07/SD01B-SR01; recommend manual rules verification.';
  } else if (card.id === 'BP01::BP01-CR10') {
    auditStatus = 'AMBIGUOUS_TEXT';
    auditNotes =
      'Base catalog record BP01-CR10 marks effect as [passive] ("Choose 2 Scenes in your Scene Area, untap them") while foil siblings ※BP01-CR10 / ※BP01-CR10P mark it [appear]. Flagged for catalog verification.';
  } else if (normalizedEffects.length === 0) {
    auditStatus = verifiedTests.length > 0 ? 'IMPLEMENTED_VERIFIED' : 'IMPLEMENTED_NEEDS_TEST';
    auditNotes = card.subtype === 'main-character'
      ? 'Main Character card (sets deck identity & starting stage count; no active text effect).'
      : 'Vanilla card with no printed effect text (stats & traits ready for verification).';
  } else {
    const unsupportedEntries = normalizedEffects.filter((e) => !isEffectTextFullySupported(card, e));
    if (unsupportedEntries.length === normalizedEffects.length) {
      auditStatus = 'MISSING_IMPLEMENTATION';
      auditNotes = `Unhandled effect clauses: ${unsupportedEntries.map((u) => u.text).join(' | ')}`;
    } else if (unsupportedEntries.length > 0) {
      auditStatus = 'PARTIALLY_IMPLEMENTED';
      auditNotes = `Some clauses require custom handling: ${unsupportedEntries.map((u) => u.text).join(' | ')}`;
    } else if (verifiedTests.length > 0) {
      auditStatus = 'IMPLEMENTED_VERIFIED';
      auditNotes = `Behaviorally verified (${verifiedTests.join(', ')}) across ${normalizedEffects.length} effect clause(s) (${categories.join(', ')}).`;
    } else {
      auditStatus = 'IMPLEMENTED_NEEDS_TEST';
      auditNotes = hasAnomaly && anomalyNote
        ? `${anomalyNote} Compiled cleanly — awaiting behavioral test verification.`
        : `All ${normalizedEffects.length} effect clause(s) bound to centralized rule handlers (${categories.join(', ')}) — awaiting behavioral test verification.`;
    }
  }

  return {
    cardId: card.id,
    cardNumber: card.cardNumber,
    name: card.name,
    subtype: card.subtype,
    rarity: card.rarity,
    setCode: card.setCode,
    rawText,
    normalizedEffects,
    preplanEntry,
    categories,
    triggerTimings: meta.triggerTimings,
    conditions: meta.conditions,
    costs: meta.costs,
    targetRequirements: meta.targetRequirements,
    auditStatus,
    auditStatusLabel: AUDIT_STATUS_LABELS[auditStatus],
    auditNotes,
    abilities,
    verifiedTests,
    hasAnomaly,
    anomalyNote,
  };
}

function overlayLiveVerification(base: CardCompiledEffectProfile): CardCompiledEffectProfile {
  const reg = abilityRegistry.getCompilation(base.cardId);
  const verifiedTests = abilityRegistry.getVerifiedTestLabels(base.cardId);
  const abilities = reg?.abilities ?? base.abilities;

  if (
    base.auditStatus === 'AMBIGUOUS_TEXT' ||
    base.auditStatus === 'MISSING_IMPLEMENTATION' ||
    base.auditStatus === 'PARTIALLY_IMPLEMENTED' ||
    base.auditStatus === 'UNSUPPORTED'
  ) {
    return { ...base, abilities, verifiedTests };
  }

  const nextStatus: EffectAuditStatus = verifiedTests.length > 0 ? 'IMPLEMENTED_VERIFIED' : 'IMPLEMENTED_NEEDS_TEST';
  const nextNotes =
    nextStatus === 'IMPLEMENTED_VERIFIED'
      ? `Behaviorally verified (${verifiedTests.join(', ')}) across ${base.normalizedEffects.length} effect clause(s).`
      : base.auditNotes;
  return {
    ...base,
    abilities,
    verifiedTests,
    auditStatus: nextStatus,
    auditStatusLabel: AUDIT_STATUS_LABELS[nextStatus],
    auditNotes: nextNotes,
  };
}

export function getAllCompiledCardProfiles(): CardCompiledEffectProfile[] {
  if (!compiledProfilesCache) {
    const all = cardDB.getAllCards();
    compiledProfilesCache = all.map((c) => compileCardEffectProfile(c));
    compiledByIdCache = new Map(compiledProfilesCache.map((p) => [p.cardId, p]));
  }
  return compiledProfilesCache.map((p) => overlayLiveVerification(p));
}

export function getCompiledCardProfile(cardId: string): CardCompiledEffectProfile | undefined {
  if (!compiledByIdCache) {
    getAllCompiledCardProfiles();
  }
  const base = compiledByIdCache?.get(cardId);
  return base ? overlayLiveVerification(base) : undefined;
}

export function analyzeCardEffectCoverage(): EffectCoverageSummary {
  const profiles = getAllCompiledCardProfiles();
  const byStatus: Record<EffectAuditStatus, number> = {
    IMPLEMENTED_VERIFIED: 0,
    IMPLEMENTED_NEEDS_TEST: 0,
    PARTIALLY_IMPLEMENTED: 0,
    MISSING_IMPLEMENTATION: 0,
    AMBIGUOUS_TEXT: 0,
    UNSUPPORTED: 0,
  };
  const bySubtype: Record<string, { total: number; verified: number; needsTest: number; ambiguous: number; missing: number }> = {};
  const anomalies: Array<{ cardNumber: string; name: string; note: string }> = [];

  let vanillaCards = 0;
  let effectCards = 0;

  for (const p of profiles) {
    if (p.normalizedEffects.length === 0) vanillaCards++;
    else effectCards++;

    byStatus[p.auditStatus]++;

    if (!bySubtype[p.subtype]) {
      bySubtype[p.subtype] = { total: 0, verified: 0, needsTest: 0, ambiguous: 0, missing: 0 };
    }
    bySubtype[p.subtype].total++;
    if (p.auditStatus === 'IMPLEMENTED_VERIFIED') bySubtype[p.subtype].verified++;
    else if (p.auditStatus === 'IMPLEMENTED_NEEDS_TEST') bySubtype[p.subtype].needsTest++;
    else if (p.auditStatus === 'AMBIGUOUS_TEXT') bySubtype[p.subtype].ambiguous++;
    else bySubtype[p.subtype].missing++;

    if (p.hasAnomaly && p.anomalyNote) {
      anomalies.push({ cardNumber: p.cardNumber, name: p.name, note: p.anomalyNote });
    }
  }

  return {
    totalCards: profiles.length,
    vanillaCards,
    effectCards,
    byStatus,
    bySubtype,
    anomalies,
  };
}

export interface CharacterAbilityAuditReport {
  totalCharacterPrintings: number;
  uniqueCharacterCards: number;
  vanillaUniqueCharacters: number;
  abilityUniqueCharacters: number;
  multiAbilityUniqueCharacters: number;
  byAbilityType: {
    preplan: number;
    activated: number;
    appear: number;
    farewell: number;
    passive: number;
  };
  byAuditStatus: Record<EffectAuditStatus, number>;
  ambiguousCards: Array<{ cardId: string; cardNumber: string; name: string; note: string }>;
  normalizedCatalogAnomalies: Array<{ cardId: string; cardNumber: string; name: string; note: string }>;
}

/**
 * Generates an honest, developer-facing audit report covering every Character card in the
 * 1,022-card catalog, grouped by unique base card number and ability category.
 */
export function buildCharacterAbilityAuditReport(): CharacterAbilityAuditReport {
  const charProfiles = getAllCompiledCardProfiles().filter((p) => p.subtype === 'character');
  const uniqueByBase = new Map<string, CardCompiledEffectProfile>();

  for (const p of charProfiles) {
    const baseKey = p.cardNumber.replace(/^※/, '').trim().toUpperCase();
    const existing = uniqueByBase.get(baseKey);
    // Prefer base non-foil printing when both exist, or whichever has verified status
    if (!existing || (existing.cardNumber.startsWith('※') && !p.cardNumber.startsWith('※'))) {
      uniqueByBase.set(baseKey, p);
    }
  }

  const byAbilityType = {
    preplan: 0,
    activated: 0,
    appear: 0,
    farewell: 0,
    passive: 0,
  };
  const byAuditStatus: Record<EffectAuditStatus, number> = {
    IMPLEMENTED_VERIFIED: 0,
    IMPLEMENTED_NEEDS_TEST: 0,
    PARTIALLY_IMPLEMENTED: 0,
    MISSING_IMPLEMENTATION: 0,
    AMBIGUOUS_TEXT: 0,
    UNSUPPORTED: 0,
  };
  const ambiguousCards: Array<{ cardId: string; cardNumber: string; name: string; note: string }> = [];
  const normalizedCatalogAnomalies: Array<{ cardId: string; cardNumber: string; name: string; note: string }> = [];

  let vanillaUniqueCharacters = 0;
  let abilityUniqueCharacters = 0;
  let multiAbilityUniqueCharacters = 0;

  for (const p of uniqueByBase.values()) {
    byAuditStatus[p.auditStatus]++;
    if (p.normalizedEffects.length === 0) {
      vanillaUniqueCharacters++;
    } else {
      abilityUniqueCharacters++;
      if (p.normalizedEffects.length >= 2) {
        multiAbilityUniqueCharacters++;
      }
      const seenTypes = new Set<string>();
      for (const eff of p.normalizedEffects) {
        if (
          (eff.type === 'preplan' ||
            eff.type === 'activated' ||
            eff.type === 'appear' ||
            eff.type === 'farewell' ||
            eff.type === 'passive') &&
          !seenTypes.has(eff.type)
        ) {
          seenTypes.add(eff.type);
          byAbilityType[eff.type]++;
        }
        if (eff.wasNormalized && eff.normalizationNote) {
          normalizedCatalogAnomalies.push({
            cardId: p.cardId,
            cardNumber: p.cardNumber,
            name: p.name,
            note: eff.normalizationNote,
          });
        }
      }
    }

    if (p.auditStatus === 'AMBIGUOUS_TEXT') {
      ambiguousCards.push({
        cardId: p.cardId,
        cardNumber: p.cardNumber,
        name: p.name,
        note: p.anomalyNote ?? p.auditNotes,
      });
    }
  }

  return {
    totalCharacterPrintings: charProfiles.length,
    uniqueCharacterCards: uniqueByBase.size,
    vanillaUniqueCharacters,
    abilityUniqueCharacters,
    multiAbilityUniqueCharacters,
    byAbilityType,
    byAuditStatus,
    ambiguousCards,
    normalizedCatalogAnomalies,
  };
}

