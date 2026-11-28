/**
 * Unified Cosmetic Metadata Catalog & Automated Cosmetic Validation Tool.
 *
 * Audits every cosmetic across Wardrobe (5 wearable slots), Pony Skins,
 * Custom Hairstyles, Card Sleeves, Battle Playmats, and Profile Cosmetics
 * (Banners, Frames, Patterns, Effects, Titles).
 *
 * SAFETY POLICY:
 * - Never auto-deletes any cosmetic.
 * - Never guesses or force-reassigns ambiguous categories from filenames;
 *   ambiguous or mismatched entries are explicitly flagged for manual developer review.
 */

import { QUESTS, ACHIEVEMENTS } from '../campaign/storyCampaign.ts';
import { EQUESTRIA_NPCS } from '../characters/npcs.ts';
import { EQUESTRIA_LOCATIONS, EQUESTRIA_REGIONS } from '../locations/equestriaLocations.ts';
import {
  COSMETIC_CATALOG,
  COSMETIC_COLLECTIONS,
  SKIN_CATALOG,
  getCosmeticById,
  getSkinSpec,
} from './cosmeticCatalog.ts';
import { PLAYMAT_CATALOG, findPlaymatSpec } from './playmatCatalog.ts';
import {
  PROFILE_BANNERS,
  PROFILE_EFFECTS,
  PROFILE_FRAMES,
  PROFILE_PATTERNS,
  PROFILE_TITLES,
  getProfileCosmeticById,
  isProfileCosmeticUnlocked,
} from './profileCosmetics.ts';
import { SLEEVE_CATALOG, isSleeveOwned } from './sleeveCatalog.ts';
import {
  getCmsBannerVisual,
  getCmsCosmeticImageUrl,
  getCmsCustomHairstyles,
  isCmsItemArchived,
} from '../../game/cmsRuntimeRegistry.ts';
import type { CmsAssetRecord, CmsDraftBundle } from '../../types/devCentre.ts';
import type { PlayerSaveState } from '../../types/rpg.ts';

export type UnifiedCosmeticCategory =
  | 'outfit'
  | 'accessory'
  | 'cape'
  | 'neckwear'
  | 'ornament'
  | 'mane'
  | 'tail'
  | 'skin'
  | 'hairstyle'
  | 'playmat'
  | 'sleeve'
  | 'profile_banner'
  | 'profile_frame'
  | 'profile_pattern'
  | 'profile_effect'
  | 'profile_title';

export type CosmeticPreviewType =
  | 'character_model'
  | 'playmat'
  | 'card_sleeve'
  | 'profile_banner'
  | 'profile_frame'
  | 'profile_pattern'
  | 'profile_effect'
  | 'profile_title';

export interface UnifiedCosmeticRecord {
  id: string;
  name: string;
  description: string;
  category: UnifiedCosmeticCategory;
  categoryLabel: string;
  subCategory?: string;
  rarity: string;
  equipmentSlot: string;
  previewType: CosmeticPreviewType;
  usesCharacterModelPreview: boolean;
  assetUrl: string | null;
  hasVectorRenderer: boolean;
  unlockSource: string;
  unlockHint: string;
  starterFree: boolean;
  available: boolean;
  archived: boolean;
  isDefaultSentinel: boolean;
  sourceCatalog: 'wardrobe' | 'skin' | 'hairstyle' | 'sleeve' | 'playmat' | 'profile';
}

export type CosmeticAuditSeverity = 'error' | 'warning' | 'info';

export type CosmeticAuditCheckCode =
  | 'missing_category'
  | 'category_slot_mismatch'
  | 'missing_artwork'
  | 'broken_image_reference'
  | 'duplicate_id'
  | 'duplicate_entry'
  | 'missing_unlock_info'
  | 'broken_unlock_target'
  | 'invalid_equipment_slot'
  | 'owned_missing_from_catalog'
  | 'equipped_undisplayable'
  | 'equipped_unowned'
  | 'archived_owner_preserved'
  | 'archived_item_unowned_hidden';

export interface CosmeticAuditFinding {
  id: string;
  code: CosmeticAuditCheckCode;
  severity: CosmeticAuditSeverity;
  cosmeticId: string;
  cosmeticName: string;
  category: string;
  title: string;
  message: string;
  requiresManualReview: boolean;
  recommendedAction: string;
}

export interface CosmeticCategorySummary {
  category: UnifiedCosmeticCategory;
  label: string;
  previewType: CosmeticPreviewType;
  total: number;
  available: number;
  archived: number;
  withCustomImage: number;
}

export interface CosmeticValidationReport {
  generatedAt: number;
  totalCosmetics: number;
  totalByCategory: CosmeticCategorySummary[];
  findings: CosmeticAuditFinding[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  manualReviewCount: number;
  passed: boolean;
  checksRun: string[];
}

export const COSMETIC_CATEGORY_LABELS: Record<UnifiedCosmeticCategory, string> = {
  outfit: 'Outfits & Clothing',
  accessory: 'Hats, Tiaras & Facial Accessories',
  cape: 'Capes, Cloaks & Wings',
  neckwear: 'Neckwear, Scarves & Jewelry',
  ornament: 'Mane, Tail & Aura Ornaments',
  mane: 'Signature Pony Manes',
  tail: 'Signature Pony Tails',
  skin: 'Character Appearance / Skins',
  hairstyle: 'Hairstyles',
  playmat: 'Battle Playmats',
  sleeve: 'Card Sleeves',
  profile_banner: 'Profile Banners',
  profile_frame: 'Profile Avatar Frames',
  profile_pattern: 'Profile Banner Patterns',
  profile_effect: 'Profile Banner Effects',
  profile_title: 'Player Titles',
};

/**
 * Expected sub-categories per wearable slot — mismatches are flagged for manual
 * review rather than auto-reassigned.
 */
const EXPECTED_SUBCATEGORIES_BY_SLOT: Record<string, Set<string>> = {
  outfit: new Set(['Dress', 'Gown', 'Casual', 'Royal', 'Athletic', 'Seasonal', 'Festival', 'Fantasy', 'Outfit']),
  accessory: new Set(['Hat', 'Tiara', 'Eyewear', 'Accessory', 'Festival', 'Royal', 'Seasonal', 'Fantasy', 'Casual', 'Athletic']),
  cape: new Set(['Cape', 'Royal', 'Fantasy', 'Festival', 'Seasonal', 'Athletic', 'Casual', 'Wing Ornament']),
  neckwear: new Set(['Scarf', 'Jewelry', 'Accessory', 'Royal', 'Festival', 'Seasonal', 'Casual', 'Fantasy']),
  ornament: new Set(['Wing Ornament', 'Mane Ornament', 'Hoofwear', 'Jewelry', 'Fantasy', 'Royal', 'Festival', 'Seasonal', 'Accessory']),
  mane: new Set(['Mane', 'Hairstyle', 'Royal', 'Festival', 'Fantasy', 'Casual']),
  tail: new Set(['Tail', 'Royal', 'Festival', 'Fantasy', 'Casual']),
};

const VALID_EQUIPMENT_SLOTS = new Set([
  'outfit',
  'accessory',
  'cape',
  'neckwear',
  'ornament',
  'mane',
  'tail',
  'skin',
  'hairstyle',
  'playmat',
  'sleeve',
  'profile_banner',
  'profile_frame',
  'profile_pattern',
  'profile_effect',
  'profile_title',
]);

/**
 * Build the complete unified inventory of every cosmetic currently registered across all catalogs.
 */
export function buildUnifiedCosmeticInventory(): UnifiedCosmeticRecord[] {
  const records: UnifiedCosmeticRecord[] = [];

  // 1. Wearable Character Cosmetics (exclude 'none' unequip sentinels)
  for (const item of COSMETIC_CATALOG) {
    if (item.id === 'none') continue;
    const imgUrl = item.imageUrl ?? getCmsCosmeticImageUrl(item.id) ?? null;
    records.push({
      id: item.id,
      name: item.label,
      description: item.description,
      category: item.slot,
      categoryLabel: COSMETIC_CATEGORY_LABELS[item.slot],
      subCategory: item.category,
      rarity: item.rarity,
      equipmentSlot: item.slot,
      previewType: 'character_model',
      usesCharacterModelPreview: true,
      assetUrl: imgUrl,
      hasVectorRenderer: true,
      unlockSource: item.unlockRule?.source ?? 'unknown',
      unlockHint: item.unlockHint ?? '',
      starterFree: Boolean(item.starterFree),
      available: item.available !== false,
      archived: Boolean(item.archived || isCmsItemArchived(item.id)),
      isDefaultSentinel: false,
      sourceCatalog: 'wardrobe',
    });
  }

  // 2. Pony Skins
  for (const skin of SKIN_CATALOG) {
    const imgUrl = skin.imageUrl ?? getCmsCosmeticImageUrl(skin.id) ?? null;
    records.push({
      id: skin.id,
      name: skin.label,
      description: skin.description,
      category: 'skin',
      categoryLabel: COSMETIC_CATEGORY_LABELS.skin,
      subCategory: 'Pony Skin',
      rarity: skin.rarity,
      equipmentSlot: 'skin',
      previewType: 'character_model',
      usesCharacterModelPreview: true,
      assetUrl: imgUrl,
      hasVectorRenderer: true,
      unlockSource: skin.unlockRule?.source ?? (skin.id === 'classic' ? 'starter' : 'unknown'),
      unlockHint: skin.unlockHint ?? '',
      starterFree: Boolean(skin.starterFree || skin.id === 'classic'),
      available: skin.available !== false,
      archived: Boolean(skin.archived || isCmsItemArchived(skin.id)),
      isDefaultSentinel: skin.id === 'classic',
      sourceCatalog: 'skin',
    });
  }

  // 3. Custom CMS Hairstyles (kept distinct from accessory slot)
  for (const hair of getCmsCustomHairstyles()) {
    records.push({
      id: hair.id,
      name: hair.label,
      description: hair.description,
      category: 'hairstyle',
      categoryLabel: COSMETIC_CATEGORY_LABELS.hairstyle,
      subCategory: 'Hairstyle',
      rarity: hair.rarity,
      equipmentSlot: 'hairstyle',
      previewType: 'character_model',
      usesCharacterModelPreview: true,
      assetUrl: hair.imageUrl ?? getCmsCosmeticImageUrl(hair.id) ?? null,
      hasVectorRenderer: true,
      unlockSource: hair.starterFree ? 'starter' : hair.bitsCost > 0 ? 'boutique_bits' : 'cms_custom',
      unlockHint: hair.unlockHint ?? '',
      starterFree: Boolean(hair.starterFree),
      available: hair.available !== false,
      archived: Boolean(hair.archived),
      isDefaultSentinel: false,
      sourceCatalog: 'hairstyle',
    });
  }

  // 4. Card Sleeves (standalone card sleeve preview — NEVER character model)
  for (const sleeve of SLEEVE_CATALOG) {
    const imgUrl = sleeve.imageUrl ?? getCmsCosmeticImageUrl(sleeve.id) ?? null;
    records.push({
      id: sleeve.id,
      name: sleeve.name,
      description: sleeve.description,
      category: 'sleeve',
      categoryLabel: COSMETIC_CATEGORY_LABELS.sleeve,
      subCategory: sleeve.category === 'character_victory' ? 'Character Victory Sleeve' : sleeve.theme,
      rarity: sleeve.rarity,
      equipmentSlot: 'sleeve',
      previewType: 'card_sleeve',
      usesCharacterModelPreview: false,
      assetUrl: imgUrl,
      hasVectorRenderer: Boolean(sleeve.motif),
      unlockSource:
        sleeve.category === 'character_victory'
          ? 'npc_defeat'
          : sleeve.starterFree
            ? 'starter'
            : 'progression',
      unlockHint: sleeve.unlockHint ?? '',
      starterFree: Boolean(sleeve.starterFree),
      available: sleeve.available !== false,
      archived: Boolean(sleeve.archived || isCmsItemArchived(sleeve.id)),
      isDefaultSentinel: Boolean(sleeve.starterFree),
      sourceCatalog: 'sleeve',
    });
  }

  // 5. Battle Playmats (dedicated category — standalone playmat preview)
  for (const pm of PLAYMAT_CATALOG) {
    records.push({
      id: pm.id,
      name: pm.name,
      description: pm.description,
      category: 'playmat',
      categoryLabel: COSMETIC_CATEGORY_LABELS.playmat,
      subCategory: pm.theme,
      rarity: pm.rarity,
      equipmentSlot: 'playmat',
      previewType: 'playmat',
      usesCharacterModelPreview: false,
      assetUrl: pm.artworkUrl ?? pm.thumbnailUrl ?? null,
      hasVectorRenderer: Boolean(pm.isDefault || pm.fallbackGradient),
      unlockSource: pm.unlockRuleType,
      unlockHint: pm.unlockHint ?? '',
      starterFree: Boolean(pm.starterFree || pm.isDefault),
      available: pm.available !== false,
      archived: Boolean(pm.archived || isCmsItemArchived(pm.id)),
      isDefaultSentinel: Boolean(pm.isDefault),
      sourceCatalog: 'playmat',
    });
  }

  // 6. Profile Cosmetics (Banners, Frames, Patterns, Effects, Titles — standalone profile preview)
  for (const b of PROFILE_BANNERS) {
    const cmsVis = getCmsBannerVisual(b.id);
    records.push({
      id: b.id,
      name: b.label,
      description: b.description,
      category: 'profile_banner',
      categoryLabel: COSMETIC_CATEGORY_LABELS.profile_banner,
      subCategory: 'Banner',
      rarity: b.rarity,
      equipmentSlot: 'profile_banner',
      previewType: 'profile_banner',
      usesCharacterModelPreview: false,
      assetUrl: b.imageUrl ?? cmsVis?.imageUrl ?? null,
      hasVectorRenderer: Boolean(b.gradientClass),
      unlockSource: b.unlockRule?.source ?? 'unknown',
      unlockHint: b.unlockHint ?? '',
      starterFree: Boolean(b.starterFree),
      available: b.available !== false,
      archived: Boolean(b.archived || cmsVis?.archived || isCmsItemArchived(b.id)),
      isDefaultSentinel: b.id === 'banner_royal_twilight',
      sourceCatalog: 'profile',
    });
  }

  for (const f of PROFILE_FRAMES) {
    records.push({
      id: f.id,
      name: f.label,
      description: f.description,
      category: 'profile_frame',
      categoryLabel: COSMETIC_CATEGORY_LABELS.profile_frame,
      subCategory: 'Avatar Frame',
      rarity: f.rarity,
      equipmentSlot: 'profile_frame',
      previewType: 'profile_frame',
      usesCharacterModelPreview: false,
      assetUrl: null,
      hasVectorRenderer: Boolean(f.ringClass),
      unlockSource: f.unlockRule?.source ?? 'unknown',
      unlockHint: f.unlockHint ?? '',
      starterFree: Boolean(f.starterFree),
      available: f.available !== false,
      archived: Boolean(f.archived),
      isDefaultSentinel: f.id === 'frame_royal_brass',
      sourceCatalog: 'profile',
    });
  }

  for (const p of PROFILE_PATTERNS) {
    records.push({
      id: p.id,
      name: p.label,
      description: p.description,
      category: 'profile_pattern',
      categoryLabel: COSMETIC_CATEGORY_LABELS.profile_pattern,
      subCategory: 'Banner Pattern',
      rarity: p.rarity,
      equipmentSlot: 'profile_pattern',
      previewType: 'profile_pattern',
      usesCharacterModelPreview: false,
      assetUrl: null,
      hasVectorRenderer: true,
      unlockSource: p.unlockRule?.source ?? 'unknown',
      unlockHint: p.unlockHint ?? '',
      starterFree: Boolean(p.starterFree),
      available: p.available !== false,
      archived: Boolean(p.archived),
      isDefaultSentinel: p.id === 'none' || p.id === 'starfield',
      sourceCatalog: 'profile',
    });
  }

  for (const e of PROFILE_EFFECTS) {
    records.push({
      id: e.id,
      name: e.label,
      description: e.description,
      category: 'profile_effect',
      categoryLabel: COSMETIC_CATEGORY_LABELS.profile_effect,
      subCategory: 'Banner Effect',
      rarity: e.rarity,
      equipmentSlot: 'profile_effect',
      previewType: 'profile_effect',
      usesCharacterModelPreview: false,
      assetUrl: null,
      hasVectorRenderer: true,
      unlockSource: e.unlockRule?.source ?? 'unknown',
      unlockHint: e.unlockHint ?? '',
      starterFree: Boolean(e.starterFree),
      available: e.available !== false,
      archived: Boolean(e.archived),
      isDefaultSentinel: e.id === 'none' || e.id === 'shimmer',
      sourceCatalog: 'profile',
    });
  }

  for (const t of PROFILE_TITLES) {
    records.push({
      id: t.id,
      name: t.label,
      description: t.description,
      category: 'profile_title',
      categoryLabel: COSMETIC_CATEGORY_LABELS.profile_title,
      subCategory: 'Player Title',
      rarity: t.rarity,
      equipmentSlot: 'profile_title',
      previewType: 'profile_title',
      usesCharacterModelPreview: false,
      assetUrl: null,
      hasVectorRenderer: true,
      unlockSource: t.unlockRule?.source ?? 'unknown',
      unlockHint: t.unlockHint ?? '',
      starterFree: Boolean(t.starterFree),
      available: t.available !== false,
      archived: Boolean(t.archived),
      isDefaultSentinel: t.id === 'title_new_archivist',
      sourceCatalog: 'profile',
    });
  }

  return records;
}

function isValidImageReference(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:')
  );
}

export interface CosmeticAuditOptions {
  save?: PlayerSaveState | null;
  cmsDraft?: CmsDraftBundle | null;
  cmsAssets?: Record<string, CmsAssetRecord> | null;
  /** Optional filesystem or network verifier for asset paths (used in server/CLI audits). */
  verifyAssetExists?: (assetUrl: string) => boolean;
}

/**
 * Automated Cosmetic Validation Tool — executes all 11 integrity checks without
 * auto-deleting or force-reclassifying any ambiguous item.
 */
export function runCosmeticValidationAudit(options: CosmeticAuditOptions = {}): CosmeticValidationReport {
  const { save, cmsDraft, cmsAssets, verifyAssetExists } = options;
  const inventory = buildUnifiedCosmeticInventory();
  const findings: CosmeticAuditFinding[] = [];

  const npcIds = new Set(EQUESTRIA_NPCS.map((n) => n.id));
  const questIds = new Set(QUESTS.map((q) => q.id));
  const achievementIds = new Set(ACHIEVEMENTS.map((a) => a.id));
  const poiIds = new Set([
    ...EQUESTRIA_LOCATIONS.map((l) => l.id),
    ...EQUESTRIA_LOCATIONS.flatMap((l) =>
      (l.pois ?? []).flatMap((p) => [p.id, ...(p.discoverFlag ? [p.discoverFlag] : [])])
    ),
    ...EQUESTRIA_REGIONS.map((r) => r.id),
  ]);
  const collectionIds = new Set<string>(COSMETIC_COLLECTIONS.map((c) => c.id));

  const checksRun = [
    'Category & Slot Presence',
    'Category vs Equipment Slot Compatibility',
    'Artwork & Vector Renderer Coverage',
    'Image URL & CMS Asset Reference Integrity',
    'Duplicate ID Detection Across All Catalogs',
    'Duplicate Entry / Label Detection Within Categories',
    'Unlock Info & Target Reference Integrity',
    'Equipment Slot Validity',
    'Player Owned Cosmetics Catalog Membership',
    'Player Equipped Cosmetics Displayability & Ownership',
    'Archived Cosmetics Owner Preservation',
  ];

  // Track IDs and labels for duplicate checks
  const idMap = new Map<string, UnifiedCosmeticRecord[]>();
  const labelMap = new Map<string, UnifiedCosmeticRecord[]>();

  for (const rec of inventory) {
    // 1. Missing category
    if (!rec.category || !COSMETIC_CATEGORY_LABELS[rec.category]) {
      findings.push({
        id: `missing-cat-${rec.id}`,
        code: 'missing_category',
        severity: 'error',
        cosmeticId: rec.id,
        cosmeticName: rec.name || rec.id,
        category: rec.category || 'unknown',
        title: 'Missing cosmetic category',
        message: `"${rec.name || rec.id}" has no valid cosmetic category assigned.`,
        requiresManualReview: true,
        recommendedAction: 'Assign a verified category in Developer Mode -> Cosmetics Manager.',
      });
    }

    // 2. Invalid equipment slot
    if (!rec.equipmentSlot || !VALID_EQUIPMENT_SLOTS.has(rec.equipmentSlot)) {
      findings.push({
        id: `invalid-slot-${rec.id}`,
        code: 'invalid_equipment_slot',
        severity: 'error',
        cosmeticId: rec.id,
        cosmeticName: rec.name || rec.id,
        category: rec.category,
        title: 'Invalid equipment slot',
        message: `"${rec.name}" references unsupported equipment slot "${rec.equipmentSlot}".`,
        requiresManualReview: true,
        recommendedAction: 'Correct the equipment slot in Developer Mode -> Cosmetics Manager.',
      });
    }

    // 3. Category vs slot alignment check (wearables)
    if (rec.sourceCatalog === 'wardrobe' && rec.subCategory) {
      const allowed = EXPECTED_SUBCATEGORIES_BY_SLOT[rec.equipmentSlot];
      if (allowed && !allowed.has(rec.subCategory)) {
        findings.push({
          id: `mismatch-cat-${rec.id}`,
          code: 'category_slot_mismatch',
          severity: 'warning',
          cosmeticId: rec.id,
          cosmeticName: rec.name,
          category: rec.category,
          title: 'Category / Slot mismatch (Manual Review)',
          message: `"${rec.name}" has sub-category "${rec.subCategory}" inside slot "${rec.equipmentSlot}". Flagged for manual verification rather than auto-reassigned.`,
          requiresManualReview: true,
          recommendedAction: 'Confirm whether this item belongs in a different slot or update its sub-category label.',
        });
      }
    }

    // 4. Missing artwork or renderer
    if (!rec.assetUrl && !rec.hasVectorRenderer) {
      findings.push({
        id: `missing-art-${rec.id}`,
        code: 'missing_artwork',
        severity: 'error',
        cosmeticId: rec.id,
        cosmeticName: rec.name,
        category: rec.category,
        title: 'Missing artwork and vector renderer',
        message: `"${rec.name}" has neither an image asset URL nor a procedural/vector renderer.`,
        requiresManualReview: true,
        recommendedAction: 'Upload artwork in Developer Mode or bind a vector renderer.',
      });
    }

    // Non-default playmats should always have artwork
    if (rec.category === 'playmat' && !rec.isDefaultSentinel && !rec.assetUrl) {
      findings.push({
        id: `playmat-noart-${rec.id}`,
        code: 'missing_artwork',
        severity: 'warning',
        cosmeticId: rec.id,
        cosmeticName: rec.name,
        category: rec.category,
        title: 'Playmat missing background artwork',
        message: `Battle Playmat "${rec.name}" has no image URL and will render its fallback gradient.`,
        requiresManualReview: true,
        recommendedAction: 'Upload a playmat background image in Playmat Manager.',
      });
    }

    // 5. Broken image references
    if (rec.assetUrl) {
      if (!isValidImageReference(rec.assetUrl)) {
        findings.push({
          id: `broken-url-${rec.id}`,
          code: 'broken_image_reference',
          severity: 'error',
          cosmeticId: rec.id,
          cosmeticName: rec.name,
          category: rec.category,
          title: 'Malformed image reference',
          message: `"${rec.name}" points to an invalid image reference "${rec.assetUrl}".`,
          requiresManualReview: true,
          recommendedAction: 'Re-upload or select a valid asset in Developer Mode.',
        });
      } else if (verifyAssetExists && !verifyAssetExists(rec.assetUrl)) {
        findings.push({
          id: `missing-file-${rec.id}`,
          code: 'broken_image_reference',
          severity: 'error',
          cosmeticId: rec.id,
          cosmeticName: rec.name,
          category: rec.category,
          title: 'Missing image file on disk',
          message: `"${rec.name}" references "${rec.assetUrl}", which was not found in shared asset storage.`,
          requiresManualReview: true,
          recommendedAction: 'Re-upload the missing image or restore the asset file.',
        });
      }
    }

    // 6. Missing unlock info
    if (!rec.unlockHint.trim() || !rec.unlockSource || rec.unlockSource === 'unknown') {
      findings.push({
        id: `missing-unlock-${rec.id}`,
        code: 'missing_unlock_info',
        severity: 'warning',
        cosmeticId: rec.id,
        cosmeticName: rec.name,
        category: rec.category,
        title: 'Missing unlock source or hint',
        message: `"${rec.name}" is missing a clear player-facing unlock hint or unlock source.`,
        requiresManualReview: true,
        recommendedAction: 'Configure the unlock source and unlock hint in Developer Mode.',
      });
    }

    // Duplicate ID tracking (profile pattern/effect 'none' sentinels are distinct sub-categories)
    const idKey = rec.id === 'none' ? `${rec.category}::none` : rec.id;
    idMap.set(idKey, [...(idMap.get(idKey) ?? []), rec]);

    // Duplicate label within same category
    const labelKey = `${rec.category}::${rec.name.toLowerCase().trim()}`;
    labelMap.set(labelKey, [...(labelMap.get(labelKey) ?? []), rec]);
  }

  // 7. Duplicate IDs
  for (const [idKey, recs] of idMap.entries()) {
    if (recs.length > 1) {
      findings.push({
        id: `dup-id-${idKey}`,
        code: 'duplicate_id',
        severity: 'error',
        cosmeticId: recs[0].id,
        cosmeticName: recs[0].name,
        category: recs.map((r) => r.category).join(', '),
        title: 'Duplicate cosmetic ID',
        message: `Cosmetic ID "${recs[0].id}" appears ${recs.length} times (${recs.map((r) => r.categoryLabel).join(' & ')}).`,
        requiresManualReview: true,
        recommendedAction: 'Assign unique IDs to prevent cross-category ownership collisions.',
      });
    }
  }

  // 8. Duplicate entries (same display name within the same category)
  for (const [labelKey, recs] of labelMap.entries()) {
    if (recs.length > 1) {
      findings.push({
        id: `dup-label-${labelKey}`,
        code: 'duplicate_entry',
        severity: 'warning',
        cosmeticId: recs.map((r) => r.id).join(', '),
        cosmeticName: recs[0].name,
        category: recs[0].category,
        title: 'Duplicate cosmetic display name in category',
        message: `"${recs[0].name}" appears ${recs.length} times in ${recs[0].categoryLabel} (${recs.map((r) => r.id).join(', ')}).`,
        requiresManualReview: true,
        recommendedAction: 'Review whether one entry is an unintended duplicate or rename to distinguish them.',
      });
    }
  }

  // 9. Validate unlock rule target references (quests, NPCs, achievements, POIs, collections)
  const checkUnlockRuleTarget = (
    id: string,
    name: string,
    category: string,
    rule: { source?: string; targetId?: string } | undefined
  ) => {
    if (!rule?.targetId) return;
    const t = rule.targetId;
    if (rule.source === 'npc_defeat' && !npcIds.has(t)) {
      findings.push({
        id: `bad-npc-${id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: id,
        cosmeticName: name,
        category,
        title: 'Unlock references unknown NPC',
        message: `"${name}" requires defeating unknown NPC "${t}".`,
        requiresManualReview: true,
        recommendedAction: 'Update the NPC unlock target to an existing character.',
      });
    } else if (rule.source === 'quest' && !questIds.has(t)) {
      findings.push({
        id: `bad-quest-${id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: id,
        cosmeticName: name,
        category,
        title: 'Unlock references unknown Quest',
        message: `"${name}" requires completing unknown quest "${t}".`,
        requiresManualReview: true,
        recommendedAction: 'Update the quest unlock target to an existing quest.',
      });
    } else if (rule.source === 'achievement' && !achievementIds.has(t)) {
      findings.push({
        id: `bad-ach-${id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: id,
        cosmeticName: name,
        category,
        title: 'Unlock references unknown Achievement',
        message: `"${name}" requires unknown achievement "${t}".`,
        requiresManualReview: true,
        recommendedAction: 'Update the achievement unlock target.',
      });
    } else if ((rule.source === 'poi' || rule.source === 'location') && !poiIds.has(t)) {
      findings.push({
        id: `bad-poi-${id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: id,
        cosmeticName: name,
        category,
        title: 'Unlock references unknown Location/POI',
        message: `"${name}" requires discovering unknown location "${t}".`,
        requiresManualReview: true,
        recommendedAction: 'Update the location unlock target.',
      });
    } else if (rule.source === 'collection_complete' && !collectionIds.has(t)) {
      findings.push({
        id: `bad-col-${id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: id,
        cosmeticName: name,
        category,
        title: 'Unlock references unknown Collection',
        message: `"${name}" requires completing unknown collection "${t}".`,
        requiresManualReview: true,
        recommendedAction: 'Update the collection ID target.',
      });
    }
  };

  for (const item of COSMETIC_CATALOG) {
    if (item.id !== 'none') checkUnlockRuleTarget(item.id, item.label, item.slot, item.unlockRule);
  }
  for (const skin of SKIN_CATALOG) {
    checkUnlockRuleTarget(skin.id, skin.label, 'skin', skin.unlockRule);
  }
  for (const p of [
    ...PROFILE_BANNERS,
    ...PROFILE_FRAMES,
    ...PROFILE_PATTERNS,
    ...PROFILE_EFFECTS,
    ...PROFILE_TITLES,
  ]) {
    checkUnlockRuleTarget(p.id, p.label, `profile_${p.kind}`, p.unlockRule);
  }
  for (const pm of PLAYMAT_CATALOG) {
    if (pm.requiredQuestId && !questIds.has(pm.requiredQuestId)) {
      findings.push({
        id: `bad-pm-quest-${pm.id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: pm.id,
        cosmeticName: pm.name,
        category: 'playmat',
        title: 'Playmat references unknown Quest',
        message: `Playmat "${pm.name}" requires unknown quest "${pm.requiredQuestId}".`,
        requiresManualReview: true,
        recommendedAction: 'Select an existing quest in Playmat Manager.',
      });
    }
    if (pm.requiredAchievementId && !achievementIds.has(pm.requiredAchievementId)) {
      findings.push({
        id: `bad-pm-ach-${pm.id}`,
        code: 'broken_unlock_target',
        severity: 'error',
        cosmeticId: pm.id,
        cosmeticName: pm.name,
        category: 'playmat',
        title: 'Playmat references unknown Achievement',
        message: `Playmat "${pm.name}" requires unknown achievement "${pm.requiredAchievementId}".`,
        requiresManualReview: true,
        recommendedAction: 'Select an existing achievement in Playmat Manager.',
      });
    }
  }

  // 10. Validate CMS Draft asset references if provided
  if (cmsDraft) {
    const assetsMap = cmsAssets ?? null;
    for (const c of Object.values(cmsDraft.cosmetics ?? {})) {
      if (assetsMap && c.imageAssetId && !assetsMap[c.imageAssetId]) {
        findings.push({
          id: `cms-draft-broken-asset-${c.id}`,
          code: 'broken_image_reference',
          severity: 'error',
          cosmeticId: c.id,
          cosmeticName: c.label || c.id,
          category: c.slot,
          title: 'CMS draft cosmetic references missing asset',
          message: `Draft cosmetic "${c.label || c.id}" references asset ID "${c.imageAssetId}", which is missing from Asset Manager.`,
          requiresManualReview: true,
          recommendedAction: 'Re-upload or clear the image asset reference in Cosmetics Manager.',
        });
      }
      if (!c.slot || !VALID_EQUIPMENT_SLOTS.has(c.slot)) {
        findings.push({
          id: `cms-draft-slot-${c.id}`,
          code: 'invalid_equipment_slot',
          severity: 'error',
          cosmeticId: c.id,
          cosmeticName: c.label || c.id,
          category: c.slot || 'unknown',
          title: 'CMS draft cosmetic has invalid slot',
          message: `Draft cosmetic "${c.label || c.id}" has unrecognized slot "${c.slot}".`,
          requiresManualReview: true,
          recommendedAction: 'Assign a valid slot before publishing.',
        });
      }
    }
    for (const pm of Object.values(cmsDraft.playmats ?? {})) {
      if (assetsMap && pm.imageAssetId && !assetsMap[pm.imageAssetId]) {
        findings.push({
          id: `cms-draft-pm-asset-${pm.id}`,
          code: 'broken_image_reference',
          severity: 'error',
          cosmeticId: pm.id,
          cosmeticName: pm.name || pm.id,
          category: 'playmat',
          title: 'CMS draft playmat references missing asset',
          message: `Draft playmat "${pm.name || pm.id}" references missing asset ID "${pm.imageAssetId}".`,
          requiresManualReview: true,
          recommendedAction: 'Re-upload playmat artwork in Playmat Manager.',
        });
      }
    }
  }

  // 11. Audit current player save: owned cosmetics, equipped cosmetics, and archived owner preservation
  if (save) {
    const knownAllIds = new Set(inventory.map((r) => r.id));
    knownAllIds.add('none');
    knownAllIds.add('classic');

    // Owned cosmetics missing from catalogs
    for (const ownedId of save.unlockedCosmetics ?? []) {
      if (!knownAllIds.has(ownedId)) {
        findings.push({
          id: `owned-missing-${ownedId}`,
          code: 'owned_missing_from_catalog',
          severity: 'warning',
          cosmeticId: ownedId,
          cosmeticName: ownedId,
          category: 'unknown',
          title: 'Owned cosmetic missing from active catalog',
          message: `Player save owns "${ownedId}", which does not match any active catalog entry. Ownership record is preserved safely.`,
          requiresManualReview: true,
          recommendedAction: 'Restore or archive the missing cosmetic definition rather than removing player ownership.',
        });
      }
    }

    for (const ownedSleeve of save.unlockedSleeves ?? []) {
      if (!SLEEVE_CATALOG.some((s) => s.id === ownedSleeve)) {
        findings.push({
          id: `owned-sleeve-missing-${ownedSleeve}`,
          code: 'owned_missing_from_catalog',
          severity: 'warning',
          cosmeticId: ownedSleeve,
          cosmeticName: ownedSleeve,
          category: 'sleeve',
          title: 'Owned sleeve missing from catalog',
          message: `Player save owns sleeve "${ownedSleeve}", which is not in SLEEVE_CATALOG.`,
          requiresManualReview: true,
          recommendedAction: 'Restore the sleeve definition so the player can equip it.',
        });
      }
    }

    // Equipped avatar wearable slots
    const wearableChecks: Array<{
      slot: 'accessory' | 'outfit' | 'cape' | 'neckwear' | 'ornament' | 'mane' | 'tail';
      id?: string;
    }> = [
      { slot: 'accessory', id: save.avatar?.accessory },
      { slot: 'outfit', id: save.avatar?.outfit },
      { slot: 'cape', id: save.avatar?.cape },
      { slot: 'neckwear', id: save.avatar?.neckwear },
      { slot: 'ornament', id: save.avatar?.ornament },
      { slot: 'mane', id: save.avatar?.mane },
      { slot: 'tail', id: save.avatar?.tail },
    ];
    for (const eq of wearableChecks) {
      if (!eq.id || eq.id === 'none') continue;
      const spec = getCosmeticById(eq.id);
      if (!spec) {
        findings.push({
          id: `eq-missing-${eq.slot}-${eq.id}`,
          code: 'equipped_undisplayable',
          severity: 'error',
          cosmeticId: eq.id,
          cosmeticName: eq.id,
          category: eq.slot,
          title: 'Equipped wearable not found in catalog',
          message: `Equipped ${eq.slot} "${eq.id}" is missing from COSMETIC_CATALOG and cannot be displayed.`,
          requiresManualReview: true,
          recommendedAction: 'Restore the cosmetic definition or allow the player to unequip to default.',
        });
      } else if (spec.slot !== eq.slot) {
        findings.push({
          id: `eq-wrong-slot-${eq.slot}-${eq.id}`,
          code: 'equipped_undisplayable',
          severity: 'error',
          cosmeticId: eq.id,
          cosmeticName: spec.label,
          category: eq.slot,
          title: 'Equipped item belongs to a different slot',
          message: `"${spec.label}" is equipped in slot "${eq.slot}" but its catalog slot is "${spec.slot}".`,
          requiresManualReview: true,
          recommendedAction: 'Verify the item slot assignment.',
        });
      }
    }

    // Equipped skin
    if (save.avatar?.skin && save.avatar.skin !== 'classic') {
      const skin = getSkinSpec(save.avatar.skin);
      if (!skin) {
        findings.push({
          id: `eq-skin-missing-${save.avatar.skin}`,
          code: 'equipped_undisplayable',
          severity: 'error',
          cosmeticId: save.avatar.skin,
          cosmeticName: save.avatar.skin,
          category: 'skin',
          title: 'Equipped skin missing from catalog',
          message: `Equipped skin "${save.avatar.skin}" is not registered in SKIN_CATALOG.`,
          requiresManualReview: true,
          recommendedAction: 'Restore skin definition or switch to Classic Coat.',
        });
      }
    }

    // Equipped sleeve
    if (save.activeSleeveId) {
      const sleeveExists = SLEEVE_CATALOG.some((s) => s.id === save.activeSleeveId);
      if (!sleeveExists) {
        findings.push({
          id: `eq-sleeve-missing-${save.activeSleeveId}`,
          code: 'equipped_undisplayable',
          severity: 'error',
          cosmeticId: save.activeSleeveId,
          cosmeticName: save.activeSleeveId,
          category: 'sleeve',
          title: 'Equipped card sleeve missing from catalog',
          message: `Equipped card sleeve "${save.activeSleeveId}" is not in SLEEVE_CATALOG.`,
          requiresManualReview: true,
          recommendedAction: 'Restore sleeve entry or reset to starter sleeve.',
        });
      } else if (!isSleeveOwned(save.activeSleeveId, save.unlockedSleeves)) {
        findings.push({
          id: `eq-sleeve-unowned-${save.activeSleeveId}`,
          code: 'equipped_unowned',
          severity: 'warning',
          cosmeticId: save.activeSleeveId,
          cosmeticName: save.activeSleeveId,
          category: 'sleeve',
          title: 'Equipped sleeve not in unlockedSleeves',
          message: `Active sleeve "${save.activeSleeveId}" is not recorded in player's unlockedSleeves.`,
          requiresManualReview: true,
          recommendedAction: 'Verify unlock status or reset to default sleeve.',
        });
      }
    }

    // Equipped playmat
    if (save.activePlaymatId && !findPlaymatSpec(save.activePlaymatId)) {
      findings.push({
        id: `eq-playmat-missing-${save.activePlaymatId}`,
        code: 'equipped_undisplayable',
        severity: 'error',
        cosmeticId: save.activePlaymatId,
        cosmeticName: save.activePlaymatId,
        category: 'playmat',
        title: 'Equipped playmat missing from catalog',
        message: `Equipped playmat "${save.activePlaymatId}" is not registered in PLAYMAT_CATALOG.`,
        requiresManualReview: true,
        recommendedAction: 'Restore playmat entry or reset to Classic Equestria playmat.',
      });
    }

    // Equipped profile customization
    const pc = save.profileCustomization;
    if (pc) {
      const profChecks: Array<{ label: string; id?: string }> = [
        { label: 'Profile Banner', id: pc.bannerId },
        { label: 'Profile Frame', id: pc.frameId },
        { label: 'Player Title', id: pc.titleId },
        { label: 'Banner Pattern', id: pc.bannerPattern },
        { label: 'Banner Effect', id: pc.bannerEffect },
      ];
      for (const chk of profChecks) {
        if (!chk.id) continue;
        const spec = getProfileCosmeticById(chk.id);
        if (!spec) {
          findings.push({
            id: `eq-prof-missing-${chk.label}-${chk.id}`,
            code: 'equipped_undisplayable',
            severity: 'error',
            cosmeticId: chk.id,
            cosmeticName: chk.id,
            category: 'profile',
            title: `Equipped ${chk.label} missing from catalog`,
            message: `${chk.label} "${chk.id}" does not exist in profile cosmetics catalog.`,
            requiresManualReview: true,
            recommendedAction: 'Restore the profile cosmetic or reset to default.',
          });
        } else if (!isProfileCosmeticUnlocked(chk.id, save)) {
          findings.push({
            id: `eq-prof-unowned-${chk.label}-${chk.id}`,
            code: 'equipped_unowned',
            severity: 'warning',
            cosmeticId: chk.id,
            cosmeticName: spec.label,
            category: `profile_${spec.kind}`,
            title: `Equipped ${chk.label} is currently locked`,
            message: `${chk.label} "${spec.label}" is equipped on the save but fails unlock validation.`,
            requiresManualReview: true,
            recommendedAction: 'Grant ownership or normalize profile customization.',
          });
        }
      }
    }

    // Archived cosmetics preservation check
    for (const rec of inventory) {
      if (!rec.archived) continue;
      const isOwnedByPlayer =
        rec.category === 'sleeve'
          ? (save.unlockedSleeves ?? []).includes(rec.id)
          : (save.unlockedCosmetics ?? []).includes(rec.id);
      if (isOwnedByPlayer) {
        findings.push({
          id: `archived-owned-${rec.id}`,
          code: 'archived_owner_preserved',
          severity: 'info',
          cosmeticId: rec.id,
          cosmeticName: rec.name,
          category: rec.category,
          title: 'Archived cosmetic preserved for existing owner',
          message: `"${rec.name}" is archived, remains visible and equippable for this owner, and is hidden from non-owners.`,
          requiresManualReview: false,
          recommendedAction: 'No action needed — existing owner access is safely preserved.',
        });
      }
    }
  } else {
    // Still report any archived items so developers know they stay preserved for owners
    for (const rec of inventory) {
      if (rec.archived) {
        findings.push({
          id: `archived-info-${rec.id}`,
          code: 'archived_item_unowned_hidden',
          severity: 'info',
          cosmeticId: rec.id,
          cosmeticName: rec.name,
          category: rec.category,
          title: 'Archived cosmetic (owner-only visibility)',
          message: `"${rec.name}" is archived — hidden from new players while staying visible and equippable for existing owners.`,
          requiresManualReview: false,
          recommendedAction: 'Unarchive in Cosmetics Manager if you want new players to unlock it again.',
        });
      }
    }
  }

  // Category summaries
  const categoryOrder: UnifiedCosmeticCategory[] = [
    'outfit',
    'accessory',
    'cape',
    'neckwear',
    'ornament',
    'mane',
    'tail',
    'skin',
    'hairstyle',
    'playmat',
    'sleeve',
    'profile_banner',
    'profile_frame',
    'profile_pattern',
    'profile_effect',
    'profile_title',
  ];

  const totalByCategory: CosmeticCategorySummary[] = categoryOrder.map((cat) => {
    const items = inventory.filter((r) => r.category === cat);
    const previewType: CosmeticPreviewType =
      cat === 'playmat'
        ? 'playmat'
        : cat === 'sleeve'
          ? 'card_sleeve'
          : cat === 'profile_banner'
            ? 'profile_banner'
            : cat === 'profile_frame'
              ? 'profile_frame'
              : cat === 'profile_pattern'
                ? 'profile_pattern'
                : cat === 'profile_effect'
                  ? 'profile_effect'
                  : cat === 'profile_title'
                    ? 'profile_title'
                    : 'character_model';
    return {
      category: cat,
      label: COSMETIC_CATEGORY_LABELS[cat],
      previewType,
      total: items.length,
      available: items.filter((r) => r.available && !r.archived).length,
      archived: items.filter((r) => r.archived).length,
      withCustomImage: items.filter((r) => Boolean(r.assetUrl)).length,
    };
  });

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const infoCount = findings.filter((f) => f.severity === 'info').length;
  const manualReviewCount = findings.filter((f) => f.requiresManualReview).length;

  return {
    generatedAt: Date.now(),
    totalCosmetics: inventory.length,
    totalByCategory,
    findings,
    errorCount,
    warningCount,
    infoCount,
    manualReviewCount,
    passed: errorCount === 0,
    checksRun,
  };
}
