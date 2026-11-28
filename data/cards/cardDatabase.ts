import type { KayouCard, RawKayouCatalog, RawKayouCard, RawKayouSet } from '../../types/card.ts';
import type { DevCardOverride } from '../../types/devCentre.ts';
import { fetchWithTimeout } from '../../utils/networkClient.ts';
import { stabilityMonitor } from '../../utils/stabilityMonitor.ts';
import { getOfficialCardArtworkEntry } from './cardArtworkManifest.ts';

import {
  buildProperCharacterNameSet,
  classifyKayouCardRecord,
} from './cardClassification.ts';

export interface SetSummary {
  id: string;
  setCode: string;
  name: string;
  seriesNumber: number;
  totalCardsInCatalog: number;
  declaredTotal: number;
}

function normalizeLookupCardCode(val: string): string {
  const cs = val.trim().toUpperCase().replace(/※/g, '');
  const promoMatch = cs.match(/^(PR|TK)-?0*(\d+)([A-Z]*)$/);
  if (promoMatch) {
    return `${promoMatch[1]}${promoMatch[2].padStart(2, '0')}${promoMatch[3]}`;
  }
  return cs.replace(/-([A-Z]+)0*(\d+)([A-Z]*)$/, (_, p, n, s) => `-${p}${n.padStart(2, '0')}${s}`);
}

class CardDatabase {
  private cardsById = new Map<string, KayouCard>();
  private originalCardsById = new Map<string, KayouCard>();
  private properCharacterNames = new Set<string>();
  private appliedOverrides: Record<string, DevCardOverride> = {};
  private cardsByNumber = new Map<string, KayouCard[]>();
  private cardsByNormalizedCode = new Map<string, KayouCard>();
  private cardsByPrintedNumber = new Map<string, KayouCard[]>();
  private allCards: KayouCard[] = [];
  private sets: SetSummary[] = [];
  private initialized = false;
  private overrideRevision = 0;

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getOverrideRevision(): number {
    return this.overrideRevision;
  }

  public getOriginalCardById(id: string): KayouCard | undefined {
    return this.originalCardsById.get(id);
  }

  public getAppliedOverrides(): Record<string, DevCardOverride> {
    return { ...this.appliedOverrides };
  }

  private rebuildIndexes(): void {
    this.cardsByNumber.clear();
    this.cardsByNormalizedCode.clear();
    this.cardsByPrintedNumber.clear();
    this.allCards = [];

    for (const card of this.cardsById.values()) {
      this.allCards.push(card);

      const existingByNum = this.cardsByNumber.get(card.cardNumber) ?? [];
      existingByNum.push(card);
      this.cardsByNumber.set(card.cardNumber, existingByNum);

      const normCode = normalizeLookupCardCode(card.cardNumber);
      if (!this.cardsByNormalizedCode.has(normCode)) {
        this.cardsByNormalizedCode.set(normCode, card);
      }

      const existingByPrinted = this.cardsByPrintedNumber.get(card.printedNumber) ?? [];
      existingByPrinted.push(card);
      this.cardsByPrintedNumber.set(card.printedNumber, existingByPrinted);
    }
  }

  public applyDevOverrides(overrides: Record<string, DevCardOverride>): void {
    this.appliedOverrides = { ...(overrides ?? {}) };
    if (this.originalCardsById.size === 0) return;

    this.cardsById.clear();
    for (const [id, orig] of this.originalCardsById.entries()) {
      const ov = this.appliedOverrides[id];
      if (!ov) {
        this.cardsById.set(id, orig);
      } else {
        const nextName = ov.name !== undefined ? ov.name : orig.name;
        const nextSubtype = ov.subtype !== undefined ? ov.subtype : orig.subtype;
        const nextEffects =
          ov.structuredEffectsOverride !== undefined
            ? ov.structuredEffectsOverride.map((e) => ({ ...e }))
            : orig.effects;
        const nextRawEffectText =
          ov.printedTextOverride !== undefined ? ov.printedTextOverride : orig.rawEffectText;
        const nextStoryEffect = ov.storyEffect !== undefined ? ov.storyEffect : orig.storyEffect;
        const nextInspireEffect = ov.inspireEffect !== undefined ? ov.inspireEffect : orig.inspireEffect;

        // If developer explicitly edited subtype or keywords, honor explicit developer traits while keeping authoritative structure
        const explicitKeywords = ov.keywords !== undefined ? [...ov.keywords] : null;
        const classified = classifyKayouCardRecord({
          cardNumber: orig.cardNumber,
          name: nextName,
          setCode: orig.setCode,
          subtype: nextSubtype,
          rawKeywords: explicitKeywords ?? orig.rawCatalogKeywords,
          effects: nextEffects,
          rawEffectText: nextRawEffectText,
          mainTitle: orig.mainTitle,
          subtitle: orig.subtitle,
          storyEffect: nextStoryEffect,
          inspireEffect: nextInspireEffect,
          flavourText: orig.flavourText,
          properCharacterNames: this.properCharacterNames,
        });
        const finalTraits = explicitKeywords !== null ? explicitKeywords : classified.traits;
        const finalIsPet =
          explicitKeywords !== null
            ? nextSubtype === 'character' && finalTraits.some((k) => k.toLowerCase() === 'pet')
            : classified.isPet;

        const merged: KayouCard = {
          ...orig,
          name: nextName,
          rarity: ov.rarity !== undefined ? ov.rarity : orig.rarity,
          subtype: nextSubtype,
          authoritativeType: finalIsPet ? 'pet-character' : nextSubtype,
          isPet: finalIsPet,
          harmonyCost: ov.harmonyCost !== undefined ? ov.harmonyCost : orig.harmonyCost,
          inspiration: ov.inspiration !== undefined ? ov.inspiration : orig.inspiration,
          keywords: finalTraits,
          traits: finalTraits,
          referencedKeywords: classified.referencedKeywords,
          effects: nextEffects,
          rawEffectText: nextRawEffectText,
          rulesText: classified.rulesText,
          subtext: classified.subtext,
          flavourText: classified.flavourText,
          classificationAudit: classified.audit,
          storyEffect: nextStoryEffect,
          inspireEffect: nextInspireEffect,
          isEveryday: ov.isEveryday !== undefined ? ov.isEveryday : orig.isEveryday,
          primaryCharacter: this.inferPrimaryCharacter(nextName, finalTraits, classified.referencedKeywords),
        };
        this.cardsById.set(id, merged);
      }
    }
    this.rebuildIndexes();
    this.overrideRevision += 1;
  }

  public loadFromCatalog(catalog: RawKayouCatalog): void {
    this.cardsById.clear();
    this.originalCardsById.clear();
    this.cardsByNumber.clear();
    this.cardsByNormalizedCode.clear();
    this.cardsByPrintedNumber.clear();
    this.allCards = [];
    this.sets = [];

    const allRawCards: RawKayouCard[] = [];
    for (const rawSet of catalog.sets) {
      allRawCards.push(...rawSet.cards);
    }
    this.properCharacterNames = buildProperCharacterNameSet(allRawCards);

    for (const rawSet of catalog.sets) {
      this.sets.push({
        id: rawSet.id,
        setCode: rawSet.setCode,
        name: rawSet.metadata?.officialName || rawSet.seriesName,
        seriesNumber: rawSet.seriesNumber,
        totalCardsInCatalog: rawSet.cards.length,
        declaredTotal: rawSet.metadata?.totalCards ?? rawSet.cards.length,
      });

      for (const rawCard of rawSet.cards) {
        const normalized = this.normalizeCard(rawSet, rawCard, this.properCharacterNames);
        this.originalCardsById.set(normalized.id, normalized);
        this.cardsById.set(normalized.id, normalized);
      }
    }

    if (Object.keys(this.appliedOverrides).length > 0) {
      this.applyDevOverrides(this.appliedOverrides);
    } else {
      this.rebuildIndexes();
    }

    this.initialized = true;
  }

  private normalizeCard(
    rawSet: RawKayouSet,
    rawCard: RawKayouCard,
    properCharacterNames?: Set<string>
  ): KayouCard {
    const cleanNum = rawCard.cardNumber.replace(/^※/, '');
    const printedNumber = rawCard.variant?.printedNumber
      ? rawCard.variant.printedNumber.replace(/^※/, '')
      : cleanNum.replace(/(JP|P2|P|D|N)$/i, (m) => {
          // Strip variant art suffixes only when variant metadata exists, or day/night on ※ER
          if (rawCard.variant) return '';
          return m;
        });

    const effects = rawCard.tcgData.effects ?? [];
    const rawEffectText =
      rawCard.tcgData.effect ??
      rawCard.tcgData.storyEffect ??
      rawCard.tcgData.inspireEffect ??
      effects.map((e) => `[${e.type.toUpperCase()}${e.cost ? ` · ${e.cost}` : ''}] ${e.text}`).join('\n');

    const rawCatalogKeywords = [...(rawCard.tcgData.keywords ?? [])];
    const classified = classifyKayouCardRecord({
      cardNumber: rawCard.cardNumber,
      name: rawCard.name,
      setCode: rawSet.setCode,
      subtype: rawCard.tcgData.cardSubtype,
      rawKeywords: rawCatalogKeywords,
      effects,
      rawEffectText: rawEffectText || '',
      mainTitle: rawCard.tcgData.mainTitle,
      subtitle: rawCard.tcgData.subtitle,
      storyEffect: rawCard.tcgData.storyEffect,
      inspireEffect: rawCard.tcgData.inspireEffect,
      properCharacterNames: properCharacterNames ?? new Set<string>(),
    });

    const primaryCharacter = this.inferPrimaryCharacter(
      rawCard.name,
      classified.traits,
      classified.referencedKeywords
    );
    const id = `${rawSet.setCode}::${rawCard.cardNumber}`;
    const artwork = getOfficialCardArtworkEntry(id);
    const isAltArt =
      Boolean(rawCard.variant) ||
      rawCard.cardNumber.startsWith('※') ||
      /(JP|P2|P)$/i.test(rawCard.cardNumber);

    return {
      id,
      cardNumber: rawCard.cardNumber,
      printedNumber,
      name: rawCard.name,
      rarity: rawCard.rarity,
      isSpecialFoil: rawCard.rarity.startsWith('※') || ['CR', 'GR', 'SPR', 'PR', 'RR'].includes(rawCard.rarity.replace(/^※/, '')),
      setId: rawSet.id,
      setCode: rawSet.setCode,
      setName: rawSet.metadata?.officialName || rawSet.seriesName,
      seriesNumber: rawSet.seriesNumber,
      variant: rawCard.variant,
      subtype: rawCard.tcgData.cardSubtype,
      authoritativeType: classified.authoritativeType,
      isPet: classified.isPet,
      harmonyCost: rawCard.tcgData.harmonyCost ?? 0,
      inspiration: rawCard.tcgData.inspiration ?? 0,
      keywords: classified.traits,
      traits: classified.traits,
      referencedKeywords: classified.referencedKeywords,
      rawCatalogKeywords,
      effects,
      rawEffectText: rawEffectText || '',
      rulesText: classified.rulesText,
      subtext: classified.subtext,
      flavourText: classified.flavourText,
      classificationAudit: classified.audit,
      mainTitle: rawCard.tcgData.mainTitle,
      subtitle: rawCard.tcgData.subtitle,
      storyStage: rawCard.tcgData.storyStage,
      storyEffect: rawCard.tcgData.storyEffect,
      inspireEffect: rawCard.tcgData.inspireEffect,
      isEveryday: Boolean(rawCard.tcgData.isEveryday),
      primaryCharacter,
      imageUrl: artwork?.imageUrl,
      artworkFileName: artwork?.fileName,
      artworkOrientation:
        artwork?.orientation ?? (rawCard.tcgData.cardSubtype === 'story' ? 'landscape' : 'portrait'),
      isAltArt,
    };
  }

  private inferPrimaryCharacter(name: string, traits: string[], referencedKeywords: string[] = []): string {
    const maneSix = ['Twilight Sparkle', 'Fluttershy', 'Pinkie Pie', 'Applejack', 'Rainbow Dash', 'Rarity'];
    const others = ['Spike', 'Discord', 'Zecora', 'Princess Luna', 'Nightmare Moon', 'Queen Chrysalis', 'King Sombra', 'Shining Armor', 'Princess Cadance', 'Star Swirl the Bearded', 'Trixie', 'Apple Bloom', 'Sweetie Belle', 'Scootaloo'];
    // Always prioritize the card's own printed Name before checking traits or theme references
    for (const pony of maneSix) {
      if (name.includes(pony)) return pony;
    }
    for (const c of others) {
      if (name.includes(c)) return c;
    }
    for (const pony of maneSix) {
      if (traits.includes(pony)) return pony;
    }
    for (const c of others) {
      if (traits.includes(c)) return c;
    }
    for (const pony of maneSix) {
      if (referencedKeywords.includes(pony)) return pony;
    }
    for (const c of others) {
      if (referencedKeywords.includes(c)) return c;
    }
    return traits[0] || referencedKeywords[0] || name;
  }

  public getAllCards(): KayouCard[] {
    return this.allCards;
  }

  public getSets(): SetSummary[] {
    return this.sets;
  }

  public getCardById(id: string): KayouCard | undefined {
    return this.cardsById.get(id);
  }

  public getCardsByNumber(cardNumber: string): KayouCard[] {
    return this.cardsByNumber.get(cardNumber) ?? [];
  }

  public findFirstByCardNumber(cardNumber: string): KayouCard | undefined {
    const raw = cardNumber.trim();
    if (!raw) return undefined;
    const exact = this.cardsByNumber.get(raw)?.[0];
    if (exact) return exact;

    const normalizedNum = normalizeLookupCardCode(raw);
    const indexed = this.cardsByNormalizedCode.get(normalizedNum);
    if (indexed) return indexed;

    const upper = raw.toUpperCase();
    const stripped = upper.replace(/※/g, '');
    return this.allCards.find((c) => {
      const cu = c.cardNumber.toUpperCase();
      const cs = cu.replace(/※/g, '');
      return cu === upper || cs === stripped;
    });
  }

  public findCardByExternalRef(
    ref: string,
    preferredZone?: 'main-character' | 'main' | 'scene' | 'story'
  ): KayouCard | undefined {
    const trimmed = ref.trim().replace(/^[\[(]+|[\])]+$/g, '');
    if (!trimmed) return undefined;

    // 1. Direct internal ID (`BP01::BP01-C01`)
    const byId = this.cardsById.get(trimmed);
    if (byId) return byId;

    // 2. Direct card number / PonyRec code (`BP01-C01`, `※BP01-CR01`, `bp01-c1`, etc.)
    const byNum = this.findFirstByCardNumber(trimmed);
    if (byNum) return byNum;

    // 3. Name fallback (respect preferred zone if provided)
    const lower = trimmed.toLowerCase();
    const matchesZone = (c: KayouCard): boolean => {
      if (!preferredZone) return true;
      if (preferredZone === 'main-character') return c.subtype === 'main-character';
      if (preferredZone === 'scene') return c.subtype === 'scene';
      if (preferredZone === 'story') return c.subtype === 'story';
      return c.subtype === 'character' || c.subtype === 'event' || c.subtype === 'item';
    };

    const nameMatches = this.allCards.filter((c) => {
      const fullStory = c.mainTitle && c.subtitle ? `${c.mainTitle} - ${c.subtitle}`.toLowerCase() : '';
      return (
        c.name.toLowerCase() === lower ||
        (c.subtitle && c.subtitle.toLowerCase() === lower) ||
        fullStory === lower
      );
    });
    if (nameMatches.length > 0) {
      return nameMatches.find(matchesZone) ?? nameMatches[0];
    }

    return undefined;
  }

  public getVariants(card: KayouCard): KayouCard[] {
    return this.cardsByPrintedNumber.get(card.printedNumber) ?? [];
  }

  public getUniqueRarities(): string[] {
    return Array.from(new Set(this.allCards.map((c) => c.rarity)));
  }

  public getUniqueCharacters(): string[] {
    const counts = new Map<string, number>();
    for (const c of this.allCards) {
      counts.set(c.primaryCharacter, (counts.get(c.primaryCharacter) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
  }

  public getStoryTitles(): string[] {
    const titles = new Set<string>();
    for (const c of this.allCards) {
      if (c.subtype === 'story' && c.mainTitle) titles.add(c.mainTitle);
    }
    return Array.from(titles).sort();
  }
}

export const cardDB = new CardDatabase();

let catalogLoadInFlight: Promise<void> | null = null;

export async function loadBrowserCardDatabase(): Promise<void> {
  if (cardDB.isInitialized()) return;
  if (catalogLoadInFlight) return catalogLoadInFlight;

  catalogLoadInFlight = (async () => {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    try {
      const response = await fetchWithTimeout('/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json', {
        timeoutMs: 15_000,
      });
      if (!response.ok) {
        throw new Error(`Failed to load official Kayou card catalog (${response.status})`);
      }
      const json = (await response.json()) as RawKayouCatalog;
      cardDB.loadFromCatalog(json);
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
      stabilityMonitor.recordInit(
        'card_db_ready',
        `Loaded ${cardDB.getAllCards().length} official Kayou cards`,
        elapsed
      );
    } catch (err) {
      stabilityMonitor.recordInit(
        'loading_failure',
        err instanceof Error ? err.message : 'Card catalog load failed'
      );
      throw err;
    } finally {
      catalogLoadInFlight = null;
    }
  })();

  return catalogLoadInFlight;
}
