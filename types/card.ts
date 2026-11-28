export type CardSubtype =
  | 'character'
  | 'main-character'
  | 'story'
  | 'event'
  | 'item'
  | 'scene'
  | 'token';

export type EffectType =
  | 'appear'
  | 'farewell'
  | 'passive'
  | 'activated'
  | 'preplan';

export interface CardEffectEntry {
  type: EffectType;
  zone?: string;
  cost?: string;
  text: string;
}

export interface CardVariantInfo {
  kind: string;
  printedNumber: string;
  label: string;
}

export interface RawKayouCard {
  cardNumber: string;
  name: string;
  rarity: string;
  variant?: CardVariantInfo;
  tcgData: {
    cardSubtype: CardSubtype;
    harmonyCost?: number;
    inspiration?: number;
    keywords?: string[];
    effects?: CardEffectEntry[];
    effect?: string;
    mainTitle?: string;
    subtitle?: string;
    storyStage?: 'I' | 'II' | 'III' | 'IV';
    storyEffect?: string;
    inspireEffect?: string;
    isEveryday?: boolean;
  };
}

export interface RawKayouSet {
  id: string;
  product: string;
  cardGameType: string;
  seriesName: string;
  seriesNumber: number;
  setCode: string;
  region: string;
  metadata?: {
    officialName?: string;
    totalCards?: number;
  };
  cards: RawKayouCard[];
}

export interface RawKayouCatalog {
  exportedAt: string;
  sets: RawKayouSet[];
}

export type AuthoritativeCardType =
  | 'character'
  | 'pet-character'
  | 'main-character'
  | 'story'
  | 'event'
  | 'item'
  | 'scene'
  | 'token';

export type ClassificationConflictCode =
  | 'FALSE_PET_CHARACTER'
  | 'FALSE_PET_NON_CHARACTER'
  | 'COMPANION_NAME_SCRAPED'
  | 'NON_CHAR_SCRAPED_KEYWORD'
  | 'SPELLING_VARIANT'
  | 'EFFECT_TYPE_NORMALIZED'
  | 'UNBRACKETED_KEYWORD_TEXT'
  | 'TEXT_TYPO_NORMALIZED'
  | 'MANUAL_REVIEW_RECOMMENDED';

export interface CardClassificationConflict {
  code: ClassificationConflictCode;
  severity: 'error' | 'warning' | 'info';
  message: string;
  evidence: string;
  rawValue?: string;
  authoritativeValue?: string;
  autoResolved: boolean;
}

export interface CardClassificationAudit {
  confidence: 'verified' | 'normalized' | 'needs_review';
  requiresManualReview: boolean;
  reviewReason?: string;
  conflicts: CardClassificationConflict[];
}

export interface KayouCard {
  id: string; // Unique internal ID: `${setCode}::${cardNumber}`
  cardNumber: string;
  printedNumber: string; // Normalized base number for 4-copy deck legality across foil/alt variants
  name: string;
  rarity: string;
  isSpecialFoil: boolean;
  setId: string;
  setCode: string;
  setName: string;
  seriesNumber: number;
  variant?: CardVariantInfo;
  subtype: CardSubtype;
  /** Single authoritative classification type (distinguishes Pet Characters without breaking Character zone/deck rules) */
  authoritativeType: AuthoritativeCardType;
  /** True ONLY for genuine Pet Character cards — never inferred from text mentioning "Pet" */
  isPet: boolean;
  harmonyCost: number;
  inspiration: number;
  /** Clean authoritative printed traits/keywords (stripped of text-scraped companion/target keywords) */
  keywords: string[];
  /** Alias for clean authoritative printed traits */
  traits: string[];
  /** Keywords referenced only in ability/rules text (separated from card identity so they never pollute classification or targeting) */
  referencedKeywords: string[];
  /** Immutable raw keywords from source catalog before authoritative normalization */
  rawCatalogKeywords: string[];
  effects: CardEffectEntry[];
  rawEffectText: string;
  /** Separated authoritative gameplay rules text (excludes subtext and flavour text) */
  rulesText: string;
  /** Separated subtext / subtitle / secondary caption (never parsed as rules or type) */
  subtext: string;
  /** Separated flavour text (never creates abilities, alters type, or changes targeting) */
  flavourText: string;
  classificationAudit: CardClassificationAudit;
  mainTitle?: string;
  subtitle?: string;
  storyStage?: 'I' | 'II' | 'III' | 'IV';
  storyEffect?: string;
  inspireEffect?: string;
  isEveryday: boolean;
  primaryCharacter: string;
  imageUrl?: string;
  artworkFileName?: string;
  artworkOrientation?: 'portrait' | 'landscape';
  isAltArt?: boolean;
}

export interface DeckList {
  id: string;
  name: string;
  description?: string;
  mainCharacterId: string; // 1 card
  mainDeckIds: string[]; // 50 cards (Character, Event, Item)
  sceneDeckIds: string[]; // 15 cards (Scene)
  storyDeckIds: string[]; // 4 cards (Story I, II, III, IV sharing mainTitle)
  createdAt: number;
  updatedAt: number;
  sleeveId?: string;
}

export interface DeckValidationIssue {
  code:
    | 'MISSING_MAIN_CHARACTER'
    | 'INVALID_MAIN_CHARACTER'
    | 'INVALID_MAIN_DECK_SIZE'
    | 'INVALID_MAIN_CARD_TYPE'
    | 'INVALID_SCENE_DECK_SIZE'
    | 'INVALID_SCENE_CARD_TYPE'
    | 'INVALID_STORY_DECK_SIZE'
    | 'INVALID_STORY_CARD_TYPE'
    | 'STORY_TITLE_MISMATCH'
    | 'STORY_STAGES_INVALID'
    | 'STORY_SUBTITLE_DUPLICATE'
    | 'COPY_LIMIT_EXCEEDED'
    | 'UNKNOWN_CARD';
  message: string;
  cardId?: string;
}

export interface DeckAnalysis {
  isLegal: boolean;
  issues: DeckValidationIssue[];
  mainCount: number;
  sceneCount: number;
  storyCount: number;
  subtypeCounts: {
    character: number;
    event: number;
    item: number;
  };
  costCurve: Record<number, number>;
  avgHarmonyCost: number;
  avgInspiration: number;
  topKeywords: Array<{ keyword: string; count: number }>;
  everydaySceneCount: number;
  consistencyScore: number; // 0-100 calculated from curve, character density, everyday ratio
  weaknesses: string[];
  strategySummary: string;
}

export type CardArtworkMatchMethod =
  | 'OFFICIAL_CATALOG_ASSET'
  | 'EXACT_SET_AND_NUMBER'
  | 'EXACT_NUMBER_VERIFIED'
  | 'EXACT_NAME_AND_SET'
  | 'MANUAL_ASSIGNMENT'
  | 'LEGACY_NUMBER_OVERRIDE';

export type CardArtworkSyncStatus =
  | 'published_global'
  | 'shared_draft'
  | 'builtin_official'
  | 'local_only'
  | 'failed';

export interface CardImageOverride {
  cardId?: string;
  cardNumber: string;
  setCode?: string;
  dataUrl: string;
  thumbDataUrl?: string;
  fileName: string;
  verified: boolean;
  updatedAt: number;
  contentHash?: string;
  byteSize?: number;
  optimizedByteSize?: number;
  originalByteSize?: number;
  mimeType?: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  orientation?: 'portrait' | 'landscape';
  hasOriginalStored?: boolean;
  matchMethod?: CardArtworkMatchMethod;
  matchConfidence?: 'exact' | 'verified' | 'manual';
  /** Permanent CMS asset ID on shared server storage */
  assetId?: string;
  /** Public global URL once published via IMPORT TO GAME */
  publicUrl?: string;
  /** Authenticated developer preview URL while in draft */
  draftUrl?: string;
  /** Global CMS version where this artwork was published */
  publishedVersion?: number;
  /** Explicit sync status for Developer Mode transparency */
  syncStatus?: CardArtworkSyncStatus;
  source?: 'builtin_asset' | 'shared_published' | 'shared_draft' | 'indexeddb_blob' | 'local_override';
}
