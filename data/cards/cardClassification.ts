import type {
  AuthoritativeCardType,
  CardClassificationAudit,
  CardClassificationConflict,
  CardEffectEntry,
  CardSubtype,
  KayouCard,
  RawKayouCard,
} from '../../types/card.ts';

/**
 * Authoritative species traits printed on Kayou MLP TCG Character cards.
 * Non-Character cards (Events, Items, Stories) NEVER legitimately carry species traits.
 */
export const CHARACTER_SPECIES_TRAITS = new Set<string>([
  'earth pony',
  'unicorn',
  'pegasus',
  'alicorn',
  'dragon',
  'zebra',
  'draconequus',
  'draconequis',
  'changeling',
  'griffon',
  'owl',
  'rabbit',
  'crocodile',
  'dog',
  'turtle',
  'cat',
  'phoenix',
]);

/**
 * Animal species traits that identify genuine Pet Characters in Kayou MLP TCG.
 */
export const PET_ANIMAL_SPECIES = new Set<string>([
  'owl',
  'rabbit',
  'crocodile',
  'dog',
  'turtle',
  'cat',
  'phoenix',
]);

/**
 * Non-Pet sapient / pony species traits. A Character carrying any of these is NEVER a Pet
 * even if its ability text references `[Pet]` (e.g., Fluttershy).
 */
export const NON_PET_SPECIES = new Set<string>([
  'earth pony',
  'unicorn',
  'pegasus',
  'alicorn',
  'dragon',
  'zebra',
  'draconequus',
  'draconequis',
  'changeling',
  'griffon',
]);

/**
 * Canonical printed Pet Character names in the official Kayou MLP TCG 1,022-card database.
 */
export const CANONICAL_PET_CHARACTER_NAMES = new Set<string>([
  'owlowiscious',
  'angel',
  'gummy',
  'winona',
  'tank',
  'opal',
  'philomena',
  'turtle',
]);

/**
 * Set-theme traits that can legitimately appear on theme-affiliated Characters, Scenes,
 * and thematic BP03/BP04 Events/Items.
 */
export const SET_THEME_TRAITS = new Set<string>([
  'nightmare night',
  "hearth's warming eve",
]);

/**
 * Normalize minor catalog spelling variances (e.g. `Draconequis` vs `Draconequus`).
 */
export function normalizeTraitSpelling(trait: string): string {
  const lower = trait.trim().toLowerCase();
  if (lower === 'draconequis') return 'draconequus';
  return lower;
}

export interface ClassificationInput {
  cardNumber: string;
  name: string;
  setCode: string;
  subtype: CardSubtype;
  rawKeywords: string[];
  effects: CardEffectEntry[];
  rawEffectText: string;
  mainTitle?: string;
  subtitle?: string;
  storyEffect?: string;
  inspireEffect?: string;
  flavourText?: string;
  properCharacterNames: Set<string>;
}

export interface ClassificationOutput {
  authoritativeType: AuthoritativeCardType;
  isPet: boolean;
  traits: string[];
  referencedKeywords: string[];
  rulesText: string;
  subtext: string;
  flavourText: string;
  audit: CardClassificationAudit;
}

/**
 * Single authoritative classifier for Kayou MLP TCG cards.
 *
 * Design guarantees:
 * 1. Never infers a card's type or Pet classification from isolated words in rules text, subtext, or flavour text.
 * 2. Strips text-scraped companion character names, false `Pet` tags, and non-character species tags into `referencedKeywords`.
 * 3. Cleanly separates `rulesText`, `subtext` (e.g., Story subtitle), and `flavourText` so non-rules text never affects mechanics.
 * 4. Preserves full audit evidence and flags ambiguous/typo cards for developer review instead of guessing.
 */
export function classifyKayouCardRecord(input: ClassificationInput): ClassificationOutput {
  const conflicts: CardClassificationConflict[] = [];
  const ownNameLower = input.name.trim().toLowerCase();
  const subtype = input.subtype;
  const rawKeywords = Array.from(
    new Set((input.rawKeywords ?? []).map((k) => k.trim()).filter(Boolean))
  );

  const combinedRulesText =
    input.rawEffectText?.trim() ||
    input.storyEffect?.trim() ||
    input.inspireEffect?.trim() ||
    input.effects
      .map((e) => `[${e.type.toUpperCase()}${e.cost ? ` · ${e.cost}` : ''}] ${e.text}`)
      .join('\n');

  const rulesText = combinedRulesText;
  const subtext = (input.subtitle ?? '').trim();
  const flavourText = (input.flavourText ?? '').trim();
  const rulesLower = rulesText.toLowerCase();

  const rawLowerSet = new Set(rawKeywords.map((k) => k.toLowerCase()));
  const hasNonPetSpecies = rawKeywords.some((k) => NON_PET_SPECIES.has(k.toLowerCase()));
  const hasAnimalPetSpecies = rawKeywords.some((k) => PET_ANIMAL_SPECIES.has(k.toLowerCase()));
  const isCanonicalPetName = CANONICAL_PET_CHARACTER_NAMES.has(ownNameLower);

  // Authoritative Pet determination:
  // ONLY Character cards with genuine Pet identity (canonical Pet Character name or animal-pet species without pony/sapient species).
  const isPet =
    subtype === 'character' &&
    !hasNonPetSpecies &&
    (isCanonicalPetName || (hasAnimalPetSpecies && rawLowerSet.has('pet')));

  const authoritativeType: AuthoritativeCardType = isPet ? 'pet-character' : subtype;

  const traits: string[] = [];
  const referencedKeywords: string[] = [];

  for (const kw of rawKeywords) {
    const kl = kw.toLowerCase();

    // Flag catalog spelling variance on Discord's species without breaking matching
    if (kl === 'draconequis') {
      conflicts.push({
        code: 'SPELLING_VARIANT',
        severity: 'info',
        message: `Catalog keyword "${kw}" is a spelling variant of "Draconequus".`,
        evidence: `${input.cardNumber} (${input.name}) carries raw keyword "${kw}"; engine normalizes both spellings identically.`,
        rawValue: kw,
        authoritativeValue: 'Draconequus',
        autoResolved: true,
      });
    }

    if (subtype === 'character' || subtype === 'main-character' || subtype === 'token') {
      // 1. Own printed character name is always an authoritative identity trait
      if (kl === ownNameLower) {
        traits.push(kw);
        continue;
      }

      // 2. Strip false `Pet` scraped from ability text on non-Pet Characters (e.g. 31 Fluttershy printings)
      if (kl === 'pet' && !isPet) {
        referencedKeywords.push(kw);
        conflicts.push({
          code: 'FALSE_PET_CHARACTER',
          severity: 'error',
          message: `Non-Pet Character "${input.name}" was falsely tagged as [Pet] from ability text.`,
          evidence: `Card subtype is "${subtype}" with species [${rawKeywords.filter((k) => NON_PET_SPECIES.has(k.toLowerCase())).join(', ') || 'non-Pet'}]; "[Pet]" appears only as an ability reference.`,
          rawValue: 'Pet',
          authoritativeValue: 'Removed from traits (moved to referencedKeywords)',
          autoResolved: true,
        });
        continue;
      }

      // 3. Strip companion/target proper Character names scraped from ability text (e.g. "Princess Cadance" on Shining Armor)
      if (input.properCharacterNames.has(kl)) {
        referencedKeywords.push(kw);
        conflicts.push({
          code: 'COMPANION_NAME_SCRAPED',
          severity: 'warning',
          message: `Companion/target Character name "${kw}" was scraped into "${input.name}" keywords[].`,
          evidence: `Proper Character name "${kw}" does not match card's printed name "${input.name}" and was moved to referencedKeywords.`,
          rawValue: kw,
          authoritativeValue: 'Moved to referencedKeywords',
          autoResolved: true,
        });
        continue;
      }

      traits.push(kw);
    } else if (subtype === 'scene') {
      // Scene cards genuinely carry printed Character/Theme affiliation icons (e.g. [Twilight Sparkle] Scene, [Nightmare Night] Scene).
      if (kl === 'pet') {
        referencedKeywords.push(kw);
        conflicts.push({
          code: 'FALSE_PET_NON_CHARACTER',
          severity: 'error',
          message: `Scene card "${input.name}" cannot have [Pet] classification.`,
          evidence: `Subtype is "scene"; moved "Pet" to referencedKeywords.`,
          rawValue: 'Pet',
          authoritativeValue: 'scene (non-Pet)',
          autoResolved: true,
        });
      } else {
        traits.push(kw);
      }
    } else if (subtype === 'event' || subtype === 'item') {
      // Events & Items:
      // - Never carry [Pet], Character species, or proper Character names as their own identity!
      // - Retain exact self-name keywords (e.g. "Picnic Day", "Party Cart", "Fire Ruby") and set theme traits (BP03 Nightmare Night, BP04 Hearth's Warming Eve).
      if (kl === ownNameLower) {
        traits.push(kw);
        continue;
      }
      if (kl === 'pet') {
        referencedKeywords.push(kw);
        conflicts.push({
          code: 'FALSE_PET_NON_CHARACTER',
          severity: 'error',
          message: `${subtype.toUpperCase()} card "${input.name}" was falsely tagged as [Pet] in raw catalog.`,
          evidence: `Card is an ${subtype} whose title/effect references Pets; moved "Pet" out of traits into referencedKeywords.`,
          rawValue: 'Pet',
          authoritativeValue: `${subtype} (non-Pet)`,
          autoResolved: true,
        });
        continue;
      }
      if (SET_THEME_TRAITS.has(kl)) {
        // Keep BP03 Nightmare Night / BP04 Hearth's Warming Eve theme tags on thematic Events/Items
        traits.push(kw);
        continue;
      }
      // Any other character name or species keyword on an Event/Item was scraped from its targeting text
      referencedKeywords.push(kw);
      conflicts.push({
        code: 'NON_CHAR_SCRAPED_KEYWORD',
        severity: 'warning',
        message: `${subtype.toUpperCase()} card "${input.name}" had target reference "${kw}" in raw keywords[].`,
        evidence: `"${kw}" is referenced in effect text rather than being a printed ${subtype} classification; moved to referencedKeywords.`,
        rawValue: kw,
        authoritativeValue: 'Moved to referencedKeywords',
        autoResolved: true,
      });
    } else {
      // Story cards: Story cards are Story stages only and never enter Main Deck / Adventure Area / Retirement Area.
      referencedKeywords.push(kw);
      if (kl === 'pet') {
        conflicts.push({
          code: 'FALSE_PET_NON_CHARACTER',
          severity: 'error',
          message: `Story card "${input.name}" was falsely tagged as [Pet] in raw catalog.`,
          evidence: `Card subtype is "story" (Stage caption: "${subtext || 'N/A'}"); moved "Pet" to referencedKeywords.`,
          rawValue: 'Pet',
          authoritativeValue: 'story (non-Pet)',
          autoResolved: true,
        });
      } else {
        conflicts.push({
          code: 'NON_CHAR_SCRAPED_KEYWORD',
          severity: 'info',
          message: `Story card "${input.name}" theme/reference keyword "${kw}" separated into referencedKeywords.`,
          evidence: `Story cards never occupy Adventure or Retirement zones; reference keyword preserved separately for filtering.`,
          rawValue: kw,
          authoritativeValue: 'Moved to referencedKeywords',
          autoResolved: true,
        });
      }
    }
  }

  // Flag known raw catalog effect-type anomalies (normalized at runtime by cardEffectCatalog.ts)
  if (
    (input.cardNumber === 'BP01-CR10' && input.effects.some((e) => e.type === 'passive' && e.text.toLowerCase().includes('choose 2 scenes'))) ||
    ((input.cardNumber === '※BP01-CR12' || input.cardNumber === 'BP01-CR12') &&
      input.effects.some((e) => e.type === 'passive' && e.text.toLowerCase().includes('if there is any other [rarity]'))) ||
    (input.cardNumber === 'BP01-SR06' && input.effects.some((e) => e.type === 'passive' && e.text.toLowerCase().includes('if there is any [opal]')))
  ) {
    conflicts.push({
      code: 'EFFECT_TYPE_NORMALIZED',
      severity: 'warning',
      message: `Raw catalog typed an Appear ability as "passive" on ${input.cardNumber}.`,
      evidence: 'Normalized to [appear] in cardEffectCatalog.ts to match printed card rules and foil counterparts.',
      rawValue: 'passive',
      authoritativeValue: 'appear',
      autoResolved: true,
    });
  }

  // Flag promo cards using unbracketed trait wording (handled cleanly by engine, flagged for developer visibility)
  let requiresManualReview = false;
  let reviewReason: string | undefined;
  const unbracketedText = rulesLower.replace(/\[[^\]]+\]/g, ' ');
  if (
    input.setCode === 'PR' &&
    (/\bmove 1 pet\b/.test(unbracketedText) ||
      /\bother pegasus\b/.test(unbracketedText) ||
      /\b1 earth pony\b/.test(unbracketedText) ||
      /\bevery unicorn\b/.test(unbracketedText) ||
      /\brarity character\b/.test(unbracketedText))
  ) {
    conflicts.push({
      code: 'UNBRACKETED_KEYWORD_TEXT',
      severity: 'info',
      message: `Promo card ${input.cardNumber} uses unbracketed trait text instead of [Bracketed] notation.`,
      evidence: `Printed text: "${rulesText.slice(0, 110)}" — supported by authoritative unbracketed trait matcher.`,
      autoResolved: true,
    });
  }

  // Flag minor printed-text typos in source catalog for optional developer review (engine handles them cleanly)
  if (
    (input.cardNumber === 'BP01-GR01' && rulesText.includes('Adventure Area It gets')) ||
    ((input.cardNumber === 'SD01-CR05' || input.cardNumber === '※SD01-CR05JP') &&
      rulesLower.includes('cost of force of 1 or less'))
  ) {
    conflicts.push({
      code: 'TEXT_TYPO_NORMALIZED',
      severity: 'info',
      message: `Minor source-catalog transcription typo detected on ${input.cardNumber}.`,
      evidence: `Engine parses "${rulesText}" cleanly; original printed catalog text kept immutable.`,
      autoResolved: true,
    });
  }

  // Detect any ambiguous/conflicting record that should be reviewed manually rather than silently overwritten
  if (subtype === 'character' && rawLowerSet.has('pet') && !isPet && !hasNonPetSpecies) {
    requiresManualReview = true;
    reviewReason = `Character "${input.name}" has raw keyword "Pet" without a recognized species trait — requires manual review.`;
    conflicts.push({
      code: 'MANUAL_REVIEW_RECOMMENDED',
      severity: 'warning',
      message: reviewReason,
      evidence: `Raw keywords: [${rawKeywords.join(', ')}]`,
      autoResolved: false,
    });
  }

  // Flag BP03/BP04 thematic Events & Items carrying set-theme keywords for developer visibility
  if ((subtype === 'event' || subtype === 'item') && traits.some((t) => SET_THEME_TRAITS.has(t.toLowerCase()))) {
    const themeList = traits.filter((t) => SET_THEME_TRAITS.has(t.toLowerCase()));
    if (themeList.every((tk) => new RegExp(`\\[${tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'i').test(rulesText))) {
      requiresManualReview = true;
      reviewReason = `${subtype.toUpperCase()} "${input.name}" carries set-theme trait [${themeList.join(', ')}] that also appears in its effect text; preserved for deck/retirement synergy pending manual printed-card verification.`;
      conflicts.push({
        code: 'MANUAL_REVIEW_RECOMMENDED',
        severity: 'info',
        message: reviewReason,
        evidence: `Preserved [${themeList.join(', ')}] without auto-stripping; developer may review against physical card scan.`,
        rawValue: themeList.join(', '),
        authoritativeValue: themeList.join(', '),
        autoResolved: false,
      });
    }
  }

  const confidence: CardClassificationAudit['confidence'] = requiresManualReview
    ? 'needs_review'
    : conflicts.length > 0
      ? 'normalized'
      : 'verified';

  return {
    authoritativeType,
    isPet,
    traits,
    referencedKeywords,
    rulesText,
    subtext,
    flavourText,
    audit: {
      confidence,
      requiresManualReview,
      reviewReason,
      conflicts,
    },
  };
}

export interface CatalogClassificationAuditReport {
  totalCardsInspected: number;
  bySubtype: Record<CardSubtype, number>;
  byAuthoritativeType: Record<AuthoritativeCardType, number>;
  genuinePetCards: KayouCard[];
  falsePetCharactersFixed: KayouCard[];
  falsePetNonCharactersFixed: KayouCard[];
  companionNameContaminationsFixed: KayouCard[];
  nonCharScrapedKeywordsFixed: KayouCard[];
  effectTypeAnomaliesNormalized: KayouCard[];
  unbracketedPromoCards: KayouCard[];
  manualReviewCards: KayouCard[];
  cardsWithAnyConflict: KayouCard[];
}

export function buildCatalogClassificationAudit(cards: KayouCard[]): CatalogClassificationAuditReport {
  const bySubtype: Record<CardSubtype, number> = {
    character: 0,
    'main-character': 0,
    story: 0,
    event: 0,
    item: 0,
    scene: 0,
    token: 0,
  };
  const byAuthoritativeType: Record<AuthoritativeCardType, number> = {
    character: 0,
    'pet-character': 0,
    'main-character': 0,
    story: 0,
    event: 0,
    item: 0,
    scene: 0,
    token: 0,
  };

  const genuinePetCards: KayouCard[] = [];
  const falsePetCharactersFixed: KayouCard[] = [];
  const falsePetNonCharactersFixed: KayouCard[] = [];
  const companionNameContaminationsFixed: KayouCard[] = [];
  const nonCharScrapedKeywordsFixed: KayouCard[] = [];
  const effectTypeAnomaliesNormalized: KayouCard[] = [];
  const unbracketedPromoCards: KayouCard[] = [];
  const manualReviewCards: KayouCard[] = [];
  const cardsWithAnyConflict: KayouCard[] = [];

  for (const c of cards) {
    bySubtype[c.subtype] = (bySubtype[c.subtype] ?? 0) + 1;
    byAuthoritativeType[c.authoritativeType] = (byAuthoritativeType[c.authoritativeType] ?? 0) + 1;
    if (c.isPet) genuinePetCards.push(c);

    const conflicts = c.classificationAudit?.conflicts ?? [];
    if (conflicts.length > 0) cardsWithAnyConflict.push(c);
    if (conflicts.some((x) => x.code === 'FALSE_PET_CHARACTER')) falsePetCharactersFixed.push(c);
    if (conflicts.some((x) => x.code === 'FALSE_PET_NON_CHARACTER')) falsePetNonCharactersFixed.push(c);
    if (conflicts.some((x) => x.code === 'COMPANION_NAME_SCRAPED')) companionNameContaminationsFixed.push(c);
    if (conflicts.some((x) => x.code === 'NON_CHAR_SCRAPED_KEYWORD')) nonCharScrapedKeywordsFixed.push(c);
    if (conflicts.some((x) => x.code === 'EFFECT_TYPE_NORMALIZED')) effectTypeAnomaliesNormalized.push(c);
    if (conflicts.some((x) => x.code === 'UNBRACKETED_KEYWORD_TEXT')) unbracketedPromoCards.push(c);
    if (c.classificationAudit?.requiresManualReview) manualReviewCards.push(c);
  }

  return {
    totalCardsInspected: cards.length,
    bySubtype,
    byAuthoritativeType,
    genuinePetCards,
    falsePetCharactersFixed,
    falsePetNonCharactersFixed,
    companionNameContaminationsFixed,
    nonCharScrapedKeywordsFixed,
    effectTypeAnomaliesNormalized,
    unbracketedPromoCards,
    manualReviewCards,
    cardsWithAnyConflict,
  };
}

/**
 * Helper for raw catalog loading: extract the canonical proper Character name set once per catalog load.
 */
export function buildProperCharacterNameSet(rawCards: RawKayouCard[]): Set<string> {
  const properCharacterNames = new Set<string>();
  for (const rawCard of rawCards) {
    if (rawCard.tcgData.cardSubtype === 'character' || rawCard.tcgData.cardSubtype === 'main-character') {
      const nm = rawCard.name.trim().toLowerCase();
      if (nm) properCharacterNames.add(nm);
    }
  }
  // 'turtle' is a legitimate printed species trait on Tank as well as a generic Pet card name (SD01B-C04)
  properCharacterNames.delete('turtle');
  return properCharacterNames;
}
