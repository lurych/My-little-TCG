import { CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign.ts';
import { registerSharedCardArtworkProvider } from '../data/cards/cardArtworkManifest.ts';
import { EQUESTRIA_NPCS } from '../data/characters/npcs.ts';
import { COSMETIC_CATALOG, SKIN_CATALOG, refreshSlotCosmeticArrays } from '../data/cosmetics/cosmeticCatalog.ts';
import { PROFILE_BANNERS, refreshAllProfileCosmetics, type ProfileBannerSpec } from '../data/cosmetics/profileCosmetics.ts';
import { SLEEVE_CATALOG } from '../data/cosmetics/sleeveCatalog.ts';
import { PLAYMAT_CATALOG, type PlaymatSpec } from '../data/cosmetics/playmatCatalog.ts';
import { EQUESTRIA_LOCATIONS, EQUESTRIA_REGIONS } from '../data/locations/equestriaLocations.ts';
import type { CosmeticItemSpec, CustomHairstyleSpec, PonySkinSpec } from '../data/cosmetics/cosmeticTypes.ts';
import type { CardImageOverride } from '../types/card.ts';
import type {
  CmsAssetRecord,
  CmsBannerBackgroundEntry,
  CmsBannerTargetType,
  CmsCardArtworkEntry,
  CmsDraftBundle,
  CmsPlaymatEntry,
  CmsPublishedBundle,
  CmsStoryArcEntry,
  CmsUnlockableEntry,
} from '../types/devCentre.ts';
import type { CampaignChapter, LocationId, NpcCharacter, Quest, RegionId, WorldLocation, WorldRegion } from '../types/rpg.ts';
import { clearAllFailedImageUrls } from '../utils/imageAssetCache.ts';

// Capture immutable baseline snapshots lazily on first CMS overlay rebuild
let BASELINE_COSMETICS: CosmeticItemSpec[] | null = null;
let BASELINE_SKINS: PonySkinSpec[] | null = null;
let BASELINE_SLEEVES: typeof SLEEVE_CATALOG | null = null;
let BASELINE_PLAYMATS: PlaymatSpec[] | null = null;
let BASELINE_BANNERS: ProfileBannerSpec[] | null = null;
let BASELINE_CHAPTERS: CampaignChapter[] | null = null;
let BASELINE_QUESTS: Quest[] | null = null;
let BASELINE_NPCS: NpcCharacter[] | null = null;
let BASELINE_REGIONS: WorldRegion[] | null = null;
let BASELINE_LOCATIONS: WorldLocation[] | null = null;

function ensureBaselinesCaptured(): {
  cosmetics: CosmeticItemSpec[];
  skins: PonySkinSpec[];
  sleeves: typeof SLEEVE_CATALOG;
  playmats: PlaymatSpec[];
  banners: ProfileBannerSpec[];
  chapters: CampaignChapter[];
  quests: Quest[];
  npcs: NpcCharacter[];
  regions: WorldRegion[];
  locations: WorldLocation[];
} {
  if (!BASELINE_COSMETICS) BASELINE_COSMETICS = structuredClone(COSMETIC_CATALOG);
  if (!BASELINE_SKINS) BASELINE_SKINS = structuredClone(SKIN_CATALOG);
  if (!BASELINE_SLEEVES) BASELINE_SLEEVES = structuredClone(SLEEVE_CATALOG);
  if (!BASELINE_PLAYMATS) BASELINE_PLAYMATS = structuredClone(PLAYMAT_CATALOG);
  if (!BASELINE_BANNERS) BASELINE_BANNERS = structuredClone(PROFILE_BANNERS);
  if (!BASELINE_CHAPTERS) BASELINE_CHAPTERS = structuredClone(CAMPAIGN_CHAPTERS);
  if (!BASELINE_QUESTS) BASELINE_QUESTS = structuredClone(QUESTS);
  if (!BASELINE_NPCS) BASELINE_NPCS = structuredClone(EQUESTRIA_NPCS);
  if (!BASELINE_REGIONS) BASELINE_REGIONS = structuredClone(EQUESTRIA_REGIONS);
  if (!BASELINE_LOCATIONS) BASELINE_LOCATIONS = structuredClone(EQUESTRIA_LOCATIONS);
  return {
    cosmetics: BASELINE_COSMETICS,
    skins: BASELINE_SKINS,
    sleeves: BASELINE_SLEEVES,
    playmats: BASELINE_PLAYMATS,
    banners: BASELINE_BANNERS,
    chapters: BASELINE_CHAPTERS,
    quests: BASELINE_QUESTS,
    npcs: BASELINE_NPCS,
    regions: BASELINE_REGIONS,
    locations: BASELINE_LOCATIONS,
  };
}

interface CmsRuntimeState {
  publishedBundle: CmsPublishedBundle | null;
  previewBundle: CmsPublishedBundle | null;
  previewDevToken: string | null;
  activeVersion: number;
  activePublishedAt: number;
  activeCardArtworkCount: number;
  isPreviewMode: boolean;
  cosmeticImageUrls: Record<string, string>;
  bannerVisuals: Record<
    string,
    {
      imageUrl?: string;
      objectFit: 'cover' | 'contain';
      objectPosition: string;
      accentColor?: string;
      archived?: boolean;
    }
  >;
  screenBackgrounds: Record<
    string,
    {
      id: string;
      label: string;
      imageUrl: string;
      objectFit: 'cover' | 'contain';
      objectPosition: string;
      accentColor: string;
    }
  >;
  npcPortraitUrls: Record<string, string>;
  cardArtworkMap: Record<string, CardImageOverride>;
  publishedCardArtworkMap: Record<string, CardImageOverride>;
  storyArcs: CmsStoryArcEntry[];
  unlockables: CmsUnlockableEntry[];
  archivedItemIds: Set<string>;
  unavailableItemIds: Set<string>;
  customHairstyles: CustomHairstyleSpec[];
}

const runtime: CmsRuntimeState = {
  publishedBundle: null,
  previewBundle: null,
  previewDevToken: null,
  activeVersion: 0,
  activePublishedAt: 0,
  activeCardArtworkCount: 0,
  isPreviewMode: false,
  cosmeticImageUrls: {},
  bannerVisuals: {},
  screenBackgrounds: {},
  npcPortraitUrls: {},
  cardArtworkMap: {},
  publishedCardArtworkMap: {},
  storyArcs: [],
  unlockables: [],
  archivedItemIds: new Set<string>(),
  unavailableItemIds: new Set<string>(),
  customHairstyles: [],
};

const listeners = new Set<() => void>();

export function subscribeCmsRuntime(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  }
}

function resolveAssetUrl(
  assets: Record<string, CmsAssetRecord> | undefined,
  assetId: string | undefined,
  isPreviewMode: boolean,
  devToken: string | null
): string | undefined {
  if (!assetId || !assets) return undefined;
  const rec = assets[assetId];
  if (!rec) return undefined;
  if (isPreviewMode && devToken) {
    const sep = rec.draftUrl.includes('?') ? '&' : '?';
    return `${rec.draftUrl}${sep}devToken=${encodeURIComponent(devToken)}`;
  }
  return rec.publicUrl;
}

function buildCardArtworkOverrideMap(
  entries: Record<string, CmsCardArtworkEntry> | undefined,
  assets: Record<string, CmsAssetRecord> | undefined,
  bundleVersion: number,
  isPreview: boolean,
  devToken: string | null
): Record<string, CardImageOverride> {
  const map: Record<string, CardImageOverride> = {};
  if (!entries) return map;
  for (const [cardId, entry] of Object.entries(entries)) {
    if (!entry || entry.archived) continue;
    let resolvedUrl: string | undefined;
    if (isPreview && devToken && entry.draftUrl) {
      const sep = entry.draftUrl.includes('?') ? '&' : '?';
      resolvedUrl = `${entry.draftUrl}${sep}devToken=${encodeURIComponent(devToken)}`;
    } else if (entry.publicUrl) {
      resolvedUrl = entry.publicUrl;
    } else {
      resolvedUrl = resolveAssetUrl(assets, entry.assetId, isPreview, devToken);
    }
    if (!resolvedUrl) continue;
    const isDraftPreviewEntry = isPreview && entry.status !== 'published';
    map[cardId] = {
      cardId: entry.cardId || cardId,
      cardNumber: entry.cardNumber,
      setCode: entry.setCode,
      dataUrl: resolvedUrl,
      thumbDataUrl: resolvedUrl,
      fileName: entry.fileName,
      mimeType: entry.mimeType,
      optimizedByteSize: entry.byteSize,
      byteSize: entry.byteSize,
      width: entry.width,
      height: entry.height,
      orientation: entry.orientation,
      matchMethod: entry.matchMethod,
      matchConfidence: entry.matchConfidence,
      verified: entry.verified,
      updatedAt: entry.updatedAt,
      contentHash: entry.contentHash,
      assetId: entry.assetId,
      publicUrl: entry.publicUrl,
      draftUrl: entry.draftUrl,
      publishedVersion: entry.publishedVersion ?? (isDraftPreviewEntry ? undefined : bundleVersion),
      syncStatus: isDraftPreviewEntry ? 'shared_draft' : 'published_global',
      source: isDraftPreviewEntry ? 'shared_draft' : 'shared_published',
    };
  }
  return map;
}

function rebuildLiveRegistries(): void {
  const active = runtime.isPreviewMode && runtime.previewBundle ? runtime.previewBundle : runtime.publishedBundle;
  const isPreview = Boolean(runtime.isPreviewMode && runtime.previewBundle);
  const devToken = runtime.previewDevToken;

  runtime.cosmeticImageUrls = {};
  runtime.bannerVisuals = {};
  runtime.screenBackgrounds = {};
  runtime.npcPortraitUrls = {};
  runtime.publishedCardArtworkMap = runtime.publishedBundle
    ? buildCardArtworkOverrideMap(
        runtime.publishedBundle.cardArtworks,
        runtime.publishedBundle.assets,
        runtime.publishedBundle.version,
        false,
        null
      )
    : {};
  runtime.cardArtworkMap = active
    ? buildCardArtworkOverrideMap(
        active.cardArtworks,
        active.assets,
        active.version,
        isPreview,
        devToken
      )
    : {};
  runtime.archivedItemIds = new Set<string>();
  runtime.storyArcs = [];
  runtime.unlockables = [];
  runtime.unavailableItemIds = new Set();
  runtime.customHairstyles = [];

  // 1. Rebuild Cosmetics, Skins, Sleeves, and Custom Hairstyles from baseline + CMS overlay
  const base = ensureBaselinesCaptured();
  const nextCosmetics = structuredClone(base.cosmetics);
  const nextSkins = structuredClone(base.skins);
  const nextSleeves = structuredClone(base.sleeves);

  if (active) {
    for (const c of Object.values(active.cosmetics ?? {})) {
      if (c.archived) {
        runtime.archivedItemIds.add(c.id);
      }
      if (c.available === false) {
        runtime.unavailableItemIds.add(c.id);
      }
      const imgUrl = resolveAssetUrl(active.assets, c.imageAssetId, isPreview, devToken);
      if (imgUrl) {
        runtime.cosmeticImageUrls[c.id] = imgUrl;
      }

      if (c.slot === 'hairstyle') {
        // Keep hairstyles in their own appearance registry — NEVER coerce them onto the accessory (hats/eyewear) slot
        runtime.customHairstyles.push({
          id: c.id,
          label: c.label || c.id,
          description: c.description || 'Custom published hairstyle.',
          rarity: c.rarity,
          previewColor: c.previewColor || '#a855f7',
          secondaryColor: c.secondaryColor || '#f59e0b',
          unlockHint: c.unlockHint || (c.starterFree ? 'Available from the start' : `Boutique Unlock (${c.bitsCost} Bits)`),
          bitsCost: c.bitsCost ?? 0,
          starterFree: Boolean(c.starterFree),
          available: c.available !== false,
          archived: Boolean(c.archived),
          imageUrl: imgUrl ?? null,
        });
        continue;
      }

      if (c.slot === 'skin') {
        const idx = nextSkins.findIndex((s) => s.id === c.id);
        const mappedRarity: PonySkinSpec['rarity'] =
          c.rarity === 'Legendary' || c.rarity === 'Epic'
            ? 'Legendary'
            : c.rarity === 'Rare' || c.rarity === 'Uncommon'
              ? 'Rare'
              : 'Standard';
        if (idx >= 0) {
          nextSkins[idx] = {
            ...nextSkins[idx],
            label: c.label || nextSkins[idx].label,
            description: c.description || nextSkins[idx].description,
            rarity: mappedRarity,
            unlockHint: c.unlockHint || nextSkins[idx].unlockHint,
            starterFree: c.starterFree,
            previewColor: c.previewColor || nextSkins[idx].previewColor,
            accentColor: c.secondaryColor || nextSkins[idx].accentColor,
            available: c.available !== false,
            archived: Boolean(c.archived),
            imageUrl: imgUrl ?? nextSkins[idx].imageUrl ?? null,
            unlockRule: {
              ...nextSkins[idx].unlockRule,
              bitsCost: c.bitsCost,
            },
          };
        } else {
          nextSkins.push({
            id: c.id as PonySkinSpec['id'],
            slot: 'skin',
            rarity: mappedRarity,
            collectionId: 'col_festivals',
            label: c.label,
            description: c.description || 'Custom published skin.',
            visualSignature: `cms-skin-${c.id}`,
            unlockHint: c.unlockHint || (c.bitsCost > 0 ? `Boutique Unlock (${c.bitsCost} Bits)` : 'Special Unlock'),
            unlockRule: {
              source: c.starterFree ? 'starter' : c.bitsCost > 0 ? 'boutique_bits' : 'quest',
              bitsCost: c.bitsCost > 0 ? c.bitsCost : undefined,
            },
            starterFree: c.starterFree,
            previewColor: c.previewColor || '#a855f7',
            accentColor: c.secondaryColor || '#f59e0b',
            available: c.available !== false,
            archived: Boolean(c.archived),
            imageUrl: imgUrl ?? null,
          });
        }
        continue;
      }

      if (c.slot === 'sleeve') {
        const mappedSleeveRarity: (typeof SLEEVE_CATALOG)[number]['rarity'] =
          c.rarity === 'Legendary'
            ? 'Legendary'
            : c.rarity === 'Epic'
              ? 'Epic'
              : c.rarity === 'Rare'
                ? 'Rare'
                : 'Starter';
        const idx = nextSleeves.findIndex((s) => s.id === c.id);
        if (idx >= 0) {
          nextSleeves[idx] = {
            ...nextSleeves[idx],
            name: c.label || nextSleeves[idx].name,
            theme: c.category || nextSleeves[idx].theme,
            description: c.description || nextSleeves[idx].description,
            unlockHint: c.unlockHint || nextSleeves[idx].unlockHint,
            starterFree: c.starterFree,
            rarity: mappedSleeveRarity,
            available: c.available !== false,
            archived: Boolean(c.archived),
            imageUrl: imgUrl ?? nextSleeves[idx].imageUrl ?? null,
          };
        } else {
          const baseColor = c.previewColor || '#6d28d9';
          const accentColor = c.secondaryColor || '#fbbf24';
          nextSleeves.push({
            id: c.id,
            name: c.label,
            theme: c.category || 'Custom',
            rarity: mappedSleeveRarity,
            motif: 'velvet_compass',
            frameStyle: 'corner_studs',
            emblemType: 'six_point_harmony_star',
            designSignature: `cms-sleeve-${c.id}`,
            description: c.description || 'Custom published card sleeve.',
            unlockHint: c.unlockHint || 'Special Unlock',
            starterFree: c.starterFree,
            available: c.available !== false,
            archived: Boolean(c.archived),
            imageUrl: imgUrl ?? null,
            palette: {
              base: baseColor,
              secondary: '#110c2e',
              accent: accentColor,
              trim: accentColor,
              glow: baseColor,
            },
          });
        }
        continue;
      }

      // Wardrobe slot (strictly one of the 7 wearable character slots)
      const wardrobeSlot: CosmeticItemSpec['slot'] =
        c.slot === 'outfit' ||
        c.slot === 'accessory' ||
        c.slot === 'cape' ||
        c.slot === 'neckwear' ||
        c.slot === 'ornament' ||
        c.slot === 'mane' ||
        c.slot === 'tail'
          ? c.slot
          : 'accessory';

      const idx = nextCosmetics.findIndex((item) => item.id === c.id);
      if (idx >= 0) {
        nextCosmetics[idx] = {
          ...nextCosmetics[idx],
          slot: wardrobeSlot,
          category: (c.category || nextCosmetics[idx].category) as CosmeticItemSpec['category'],
          label: c.label || nextCosmetics[idx].label,
          description: c.description || nextCosmetics[idx].description,
          rarity: c.rarity,
          previewColor: c.previewColor || nextCosmetics[idx].previewColor,
          secondaryColor: c.secondaryColor || nextCosmetics[idx].secondaryColor,
          unlockHint: c.unlockHint || nextCosmetics[idx].unlockHint,
          starterFree: c.starterFree,
          available: c.available !== false,
          archived: Boolean(c.archived),
          imageUrl: imgUrl ?? nextCosmetics[idx].imageUrl ?? null,
          unlockRule: {
            ...nextCosmetics[idx].unlockRule,
            bitsCost: c.bitsCost,
          },
        };
      } else {
        // Keep archived custom items in catalog so existing owners can still equip/view them;
        // availability filtering hides unowned archived items in shop UIs.
        nextCosmetics.push({
          id: c.id as CosmeticItemSpec['id'],
          slot: wardrobeSlot,
          category: (c.category || 'Outfit') as CosmeticItemSpec['category'],
          collectionId: 'col_festivals',
          theme: c.category || 'Custom CMS',
          rarity: c.rarity,
          label: c.label,
          description: c.description || 'Custom published cosmetic item.',
          visualSignature: `cms-cosmetic-${c.id}`,
          silhouetteKey: `cms-${wardrobeSlot}-${c.id}`,
          previewColor: c.previewColor || '#a855f7',
          secondaryColor: c.secondaryColor || '#f59e0b',
          unlockHint: c.unlockHint || (c.starterFree ? 'Available from the start' : `Boutique Unlock (${c.bitsCost} Bits)`),
          unlockRule: {
            source: c.starterFree ? 'starter' : c.bitsCost > 0 ? 'boutique_bits' : 'quest',
            bitsCost: c.bitsCost > 0 ? c.bitsCost : undefined,
          },
          starterFree: c.starterFree,
          available: c.available !== false,
          archived: Boolean(c.archived),
          imageUrl: imgUrl ?? null,
        });
      }
    }
  }

  COSMETIC_CATALOG.splice(0, COSMETIC_CATALOG.length, ...nextCosmetics);
  refreshSlotCosmeticArrays();
  SKIN_CATALOG.splice(0, SKIN_CATALOG.length, ...nextSkins);
  SLEEVE_CATALOG.splice(0, SLEEVE_SLEEVES_LENGTH_SAFE(nextSleeves), ...nextSleeves);

  // 1b. Rebuild Battle Playmats from baseline + CMS overlay
  const nextPlaymats = structuredClone(base.playmats);
  if (active) {
    for (const pm of Object.values(active.playmats ?? {})) {
      if (pm.archived) runtime.archivedItemIds.add(pm.id);
      const uploadedUrl = resolveAssetUrl(active.assets, pm.imageAssetId, isPreview, devToken);
      const objectPosition = `${Math.max(0, Math.min(100, pm.objectPositionX ?? 50))}% ${Math.max(0, Math.min(100, pm.objectPositionY ?? 50))}%`;
      const idx = nextPlaymats.findIndex((existing) => existing.id === pm.id);
      if (idx >= 0) {
        const prev = nextPlaymats[idx];
        const resolvedUrl =
          uploadedUrl !== undefined
            ? uploadedUrl
            : pm.artworkUrl !== undefined
              ? pm.artworkUrl
              : prev.artworkUrl;
        nextPlaymats[idx] = {
          ...prev,
          name: pm.name || prev.name,
          theme: pm.theme || prev.theme,
          description: pm.description || prev.description,
          rarity: pm.rarity || prev.rarity,
          artworkUrl: resolvedUrl,
          thumbnailUrl: resolvedUrl,
          objectPosition,
          accentColor: pm.accentColor || prev.accentColor,
          surfaceOverlayTint: pm.surfaceOverlayTint || prev.surfaceOverlayTint,
          unlockRuleType: pm.unlockRuleType || prev.unlockRuleType,
          unlockHint: pm.unlockHint || prev.unlockHint,
          requiredChapter: pm.requiredChapter,
          requiredQuestId: pm.requiredQuestId || undefined,
          requiredAchievementId: pm.requiredAchievementId || undefined,
          requiredLevel: pm.requiredLevel,
          requiredWins: pm.requiredWins,
          eventTag: pm.eventTag || undefined,
          bitsCost: pm.bitsCost,
          starterFree: prev.isDefault ? true : Boolean(pm.starterFree),
          available: prev.isDefault ? true : Boolean(pm.available),
          archived: prev.isDefault ? false : Boolean(pm.archived),
        };
      } else {
        const resolvedUrl = uploadedUrl ?? pm.artworkUrl ?? null;
        nextPlaymats.push({
          id: pm.id,
          name: pm.name,
          theme: pm.theme || 'Custom Equestria Theme',
          rarity: pm.rarity || 'Rare',
          description: pm.description || 'Custom battle playmat published via Developer Studio.',
          artworkUrl: resolvedUrl,
          thumbnailUrl: resolvedUrl,
          starterFree: Boolean(pm.starterFree),
          available: Boolean(pm.available),
          archived: Boolean(pm.archived),
          unlockRuleType: pm.unlockRuleType || 'developer_grant',
          unlockHint:
            pm.unlockHint ||
            (pm.starterFree ? 'Unlocked for all players' : 'Unlock through Equestria progression'),
          requiredChapter: pm.requiredChapter,
          requiredQuestId: pm.requiredQuestId || undefined,
          requiredAchievementId: pm.requiredAchievementId || undefined,
          requiredLevel: pm.requiredLevel,
          requiredWins: pm.requiredWins,
          eventTag: pm.eventTag || undefined,
          bitsCost: pm.bitsCost,
          objectPosition,
          surfaceOverlayTint: pm.surfaceOverlayTint || 'rgba(20, 14, 46, 0.24)',
          accentColor: pm.accentColor || '#c084fc',
          fallbackGradient: 'linear-gradient(135deg, #27164d 0%, #5b2c86 55%, #38bdf8 100%)',
          isCustom: true,
        });
      }
    }
  }
  PLAYMAT_CATALOG.splice(0, PLAYMAT_CATALOG.length, ...nextPlaymats);

  // 2. Rebuild Banners & Screen Backgrounds
  const nextBanners = structuredClone(base.banners);
  if (active) {
    for (const b of Object.values(active.banners ?? {})) {
      if (b.archived) runtime.archivedItemIds.add(b.id);
      const imageUrl = resolveAssetUrl(active.assets, b.imageAssetId, isPreview, devToken);
      const objectPosition = `${Math.max(0, Math.min(100, b.objectPositionX ?? 50))}% ${Math.max(0, Math.min(100, b.objectPositionY ?? 50))}%`;

      if (b.targetType === 'player_banner' || b.targetType === 'banner_background') {
        runtime.bannerVisuals[b.id] = {
          imageUrl,
          objectFit: b.objectFit || 'cover',
          objectPosition,
          accentColor: b.accentColor,
          archived: b.archived,
        };
        const idx = nextBanners.findIndex((spec) => spec.id === b.id);
        if (idx >= 0) {
          nextBanners[idx] = {
            ...nextBanners[idx],
            label: b.label || nextBanners[idx].label,
            description: b.description || nextBanners[idx].description,
            rarity: b.rarity,
            unlockHint: b.unlockHint || nextBanners[idx].unlockHint,
            starterFree: b.starterFree,
            available: b.active !== false,
            archived: Boolean(b.archived),
            imageUrl: imageUrl ?? nextBanners[idx].imageUrl ?? null,
            accentColor: b.accentColor || nextBanners[idx].accentColor,
            gradientClass: b.gradientClass || nextBanners[idx].gradientClass,
          };
        } else {
          nextBanners.push({
            id: b.id,
            kind: 'banner',
            label: b.label,
            rarity: b.rarity,
            description: b.description || 'Custom published profile banner.',
            unlockHint: b.unlockHint || (b.starterFree ? 'Available from the start' : `Boutique Unlock (${b.bitsCost} Bits)`),
            unlockRule: {
              source: b.starterFree ? 'starter' : 'boutique_bits',
              bitsCost: b.bitsCost > 0 ? b.bitsCost : undefined,
            },
            starterFree: b.starterFree,
            available: b.active !== false,
            archived: Boolean(b.archived),
            imageUrl: imageUrl ?? null,
            gradientClass: b.gradientClass || 'from-[#1e1b52] via-[#151842] to-[#0b102d]',
            accentColor: b.accentColor || '#f59e0b',
            borderColor: 'border-amber-300/40',
            glowColor: 'rgba(245, 158, 11, 0.22)',
          });
        }
      } else if (b.active && !b.archived && imageUrl) {
        const key =
          b.targetType === 'location_background' && b.locationId
            ? `location_background:${b.locationId}`
            : b.targetType;
        runtime.screenBackgrounds[key] = {
          id: b.id,
          label: b.label,
          imageUrl,
          objectFit: b.objectFit || 'cover',
          objectPosition,
          accentColor: b.accentColor || '#f59e0b',
        };
      }
    }
  }
  PROFILE_BANNERS.splice(0, PROFILE_BANNERS.length, ...nextBanners);
  refreshAllProfileCosmetics();

  // 3. Rebuild Story Chapters & Arcs
  const nextChapters = structuredClone(base.chapters);
  if (active) {
    runtime.storyArcs = Object.values(active.storyArcs ?? {})
      .filter((a) => !a.archived)
      .sort((a, b) => a.order - b.order);

    for (const ch of Object.values(active.storyChapters ?? {})) {
      if (ch.archived) {
        runtime.archivedItemIds.add(`chapter:${ch.number}`);
        continue;
      }
      const idx = nextChapters.findIndex((c) => c.number === ch.number);
      const mapped: CampaignChapter = {
        number: ch.number,
        title: ch.title,
        subtitle: ch.subtitle,
        synopsis: ch.synopsis,
        purpose: ch.purpose,
        unlockRequirementText: ch.unlockRequirementText,
        nextChapterUnlockSummary: ch.nextChapterUnlockSummary,
        questIds: [...(ch.questIds ?? [])],
        sideQuestIds: [...(ch.sideQuestIds ?? [])],
        bossNpcId: ch.bossNpcId || 'twilight_sparkle',
        bossDeckName: ch.bossDeckName || 'Elements of Magic',
        completionRewardPacks: Math.max(0, Number(ch.completionRewardPacks) || 0),
        completionRewardSleeve: ch.completionRewardSleeve || 'Twilight Starlight Sleeve',
      };
      if (idx >= 0) {
        nextChapters[idx] = mapped;
      } else {
        nextChapters.push(mapped);
      }
    }
    nextChapters.sort((a, b) => a.number - b.number);
  }
  CAMPAIGN_CHAPTERS.splice(0, CAMPAIGN_CHAPTERS.length, ...nextChapters);

  // 4. Rebuild Quests (preserving existing completed quest definitions even if archived)
  const nextQuests = structuredClone(base.quests);
  if (active) {
    for (const q of Object.values(active.quests ?? {})) {
      if (q.archived) runtime.archivedItemIds.add(q.id);
      const mappedType: Quest['type'] =
        q.questGroup === 'main'
          ? 'main'
          : q.questGroup === 'daily'
            ? 'daily'
            : q.questGroup === 'npc'
              ? 'character'
              : 'side';
      const mappedCategory: Quest['category'] =
        q.questGroup === 'main' ? 'main' : q.questGroup === 'npc' ? 'character' : 'side';

      const mapped: Quest = {
        id: q.id,
        title: q.title,
        chapter: Math.max(1, Number(q.chapter) || 1),
        type: mappedType,
        category: mappedCategory,
        giverNpcId: q.giverNpcId || 'twilight_sparkle',
        locationId: (q.locationId || undefined) as LocationId | undefined,
        summary: q.summary,
        storyBackground: q.storyBackground || q.dialogueIntro,
        unlockRequirements: q.prerequisites
          ? {
              minChapter: q.prerequisites.minChapter,
              requiredQuestIds: q.prerequisites.requiredQuestIds,
              requiredLocations: q.prerequisites.requiredLocations as LocationId[] | undefined,
              requiredNpcId: q.prerequisites.requiredNpcId,
              minFriendshipLevel: q.prerequisites.minFriendshipLevel,
            }
          : undefined,
        unlocksQuestIds: q.unlocksQuestIds?.length ? [...q.unlocksQuestIds] : undefined,
        unlocksNpcIds: q.unlocksNpcIds?.length ? [...q.unlocksNpcIds] : undefined,
        objectives: (q.objectives ?? []).map((o) => ({
          id: o.id,
          description: o.description,
          kind: o.kind,
          targetId: o.targetId || 'any',
          requiredCount: Math.max(1, Number(o.requiredCount) || 1),
        })),
        rewards: {
          xp: Math.max(0, Number(q.rewards?.xp) || 0),
          bits: Math.max(0, Number(q.rewards?.bits) || 0),
          packs: q.rewards?.packs ? Math.max(0, Number(q.rewards.packs)) : undefined,
          packSetCode: q.rewards?.packSetCode,
          friendshipPoints: q.rewards?.friendshipPoints,
          unlockCosmetic: q.rewards?.unlockCosmetic || undefined,
          unlockLocation: (q.rewards?.unlockLocation || undefined) as LocationId | undefined,
        },
      };

      const idx = nextQuests.findIndex((existing) => existing.id === q.id);
      if (idx >= 0) {
        nextQuests[idx] = { ...nextQuests[idx], ...mapped };
      } else {
        nextQuests.push(mapped);
      }
    }
  }
  QUESTS.splice(0, QUESTS.length, ...nextQuests);

  // 5. Rebuild NPCs (preserving existing NPC IDs & updating dialogue, greetings, portraits, quests)
  const nextNpcs = structuredClone(base.npcs);
  if (active) {
    for (const npc of Object.values(active.npcs ?? {})) {
      if (npc.archived) runtime.archivedItemIds.add(npc.id);
      const portraitUrl = resolveAssetUrl(active.assets, npc.portraitAssetId, isPreview, devToken);
      if (portraitUrl) {
        runtime.npcPortraitUrls[npc.id] = portraitUrl;
      }

      const idx = nextNpcs.findIndex((n) => n.id === npc.id);
      if (idx >= 0) {
        nextNpcs[idx] = {
          ...nextNpcs[idx],
          name: npc.name || nextNpcs[idx].name,
          title: npc.title || nextNpcs[idx].title,
          bio: npc.bio || nextNpcs[idx].bio,
          personality: npc.personality || nextNpcs[idx].personality,
          homeLocation: (npc.homeLocation || nextNpcs[idx].homeLocation) as LocationId,
          coatColor: npc.coatColor || nextNpcs[idx].coatColor,
          maneColor: npc.maneColor || nextNpcs[idx].maneColor,
          accentColor: npc.accentColor || nextNpcs[idx].accentColor,
          portraitCardId: npc.portraitCardId || nextNpcs[idx].portraitCardId,
          portraitImageUrl: npc.portraitImageUrl || nextNpcs[idx].portraitImageUrl,
          portraitFocalX: typeof npc.portraitFocalX === 'number' ? npc.portraitFocalX : nextNpcs[idx].portraitFocalX,
          portraitFocalY: typeof npc.portraitFocalY === 'number' ? npc.portraitFocalY : nextNpcs[idx].portraitFocalY,
          portraitScale: typeof npc.portraitScale === 'number' ? npc.portraitScale : nextNpcs[idx].portraitScale,
          companionBonus: npc.companionBonus || nextNpcs[idx].companionBonus,
          questIds: npc.assignedQuestIds?.length ? [...npc.assignedQuestIds] : nextNpcs[idx].questIds,
          greetings: {
            ...nextNpcs[idx].greetings,
            default: npc.greetings?.default || nextNpcs[idx].greetings.default,
            highFriendship: npc.greetings?.highFriendship || nextNpcs[idx].greetings.highFriendship,
            chapter2: npc.greetings?.chapter2 || nextNpcs[idx].greetings.chapter2,
          },
          dialogueTree:
            npc.dialogueTree && Object.keys(npc.dialogueTree).length > 0
              ? structuredClone(npc.dialogueTree)
              : nextNpcs[idx].dialogueTree,
        };
      } else if (!npc.archived) {
        nextNpcs.push({
          id: npc.id,
          name: npc.name,
          title: npc.title || 'Resident of Equestria',
          homeLocation: (npc.homeLocation || 'ponyville') as LocationId,
          ponyType: npc.ponyType || 'Unicorn',
          coatColor: npc.coatColor || '#c084fc',
          maneColor: npc.maneColor || '#311b6b',
          accentColor: npc.accentColor || '#f59e0b',
          personality: npc.personality || 'Friendly duelist.',
          bio: npc.bio || '',
          portraitCardId: npc.portraitCardId,
          portraitImageUrl: npc.portraitImageUrl,
          portraitFocalX: typeof npc.portraitFocalX === 'number' ? npc.portraitFocalX : undefined,
          portraitFocalY: typeof npc.portraitFocalY === 'number' ? npc.portraitFocalY : undefined,
          portraitScale: typeof npc.portraitScale === 'number' ? npc.portraitScale : undefined,
          isCoreExplorerGuardian: false,
          isOriginalCharacter: true,
          unlockCondition: 'location',
          deckName: npc.deckName || 'Elements of Magic',
          deckId: npc.deckId || 'starter-twilight',
          aiDifficulty: npc.aiDifficulty || 'Intermediate',
          aiPersonality: npc.aiPersonality || 'Balanced',
          companionBonus: npc.companionBonus || '+10 Bits per duel.',
          companionUnlockLevel: 2,
          cardRewardAtLevel3: 'BP01-SR01',
          cardRewardAtLevel5: 'BP01-CR01',
          questIds: [...(npc.assignedQuestIds ?? [])],
          greetings: {
            default: npc.greetings?.default || `Hello! I'm ${npc.name}.`,
            highFriendship: npc.greetings?.highFriendship || 'Always wonderful to see a true friend!',
            chapter2: npc.greetings?.chapter2,
          },
          dialogueTree: structuredClone(npc.dialogueTree ?? {}),
        });
      }
    }
  }
  EQUESTRIA_NPCS.splice(0, EQUESTRIA_NPCS.length, ...nextNpcs);

  // 6. Rebuild World Regions & World Locations (preserving existing IDs & supporting custom additions)
  const nextRegions = structuredClone(base.regions);
  if (active) {
    for (const r of Object.values(active.worldRegions ?? {})) {
      if (r.archived) {
        runtime.archivedItemIds.add(`region:${r.id}`);
        continue;
      }
      const idx = nextRegions.findIndex((existing) => existing.id === r.id);
      if (idx >= 0) {
        nextRegions[idx] = {
          ...nextRegions[idx],
          name: r.name || nextRegions[idx].name,
          mapPrintedLabel: r.mapPrintedLabel !== undefined ? r.mapPrintedLabel : nextRegions[idx].mapPrintedLabel,
          tagline: r.tagline || nextRegions[idx].tagline,
          description: r.description || nextRegions[idx].description,
          geographicalBoundaries: r.geographicalBoundaries || nextRegions[idx].geographicalBoundaries,
          unlockChapter: Math.max(1, Number(r.unlockChapter) || nextRegions[idx].unlockChapter),
          unlockRequirementText: r.unlockRequirementText || nextRegions[idx].unlockRequirementText,
          locationIds: (r.locationIds?.length ? r.locationIds : nextRegions[idx].locationIds) as LocationId[],
          primaryStoryChapter: Math.max(1, Number(r.primaryStoryChapter) || nextRegions[idx].primaryStoryChapter),
          accentColor: r.accentColor || nextRegions[idx].accentColor,
          badgeX: Number.isFinite(r.badgeX) ? r.badgeX : nextRegions[idx].badgeX,
          badgeY: Number.isFinite(r.badgeY) ? r.badgeY : nextRegions[idx].badgeY,
        };
      } else {
        nextRegions.push({
          id: r.id as RegionId,
          name: r.name,
          mapPrintedLabel: r.mapPrintedLabel ?? null,
          tagline: r.tagline || 'Custom Equestria Region',
          description: r.description || '',
          geographicalBoundaries: r.geographicalBoundaries || '',
          unlockChapter: Math.max(1, Number(r.unlockChapter) || 1),
          unlockRequirementText: r.unlockRequirementText || 'Available via progression.',
          locationIds: (r.locationIds ?? []) as LocationId[],
          primaryStoryChapter: Math.max(1, Number(r.primaryStoryChapter) || 1),
          accentColor: r.accentColor || '#f59e0b',
          badgeX: Number.isFinite(r.badgeX) ? r.badgeX : 50,
          badgeY: Number.isFinite(r.badgeY) ? r.badgeY : 50,
        });
      }
    }
  }
  EQUESTRIA_REGIONS.splice(0, EQUESTRIA_REGIONS.length, ...nextRegions);

  const nextLocations = structuredClone(base.locations);
  if (active) {
    for (const loc of Object.values(active.worldLocations ?? {})) {
      if (loc.archived) {
        runtime.archivedItemIds.add(`location:${loc.id}`);
        continue;
      }
      const idx = nextLocations.findIndex((existing) => existing.id === loc.id);
      const mappedPois = (loc.pois ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        loreEntry: p.loreEntry,
        isHiddenDiscovery: p.isHiddenDiscovery,
        rewardBits: p.rewardBits,
        rewardXp: p.rewardXp,
        rewardCardId: p.rewardCardId,
        discoverFlag: p.id,
      }));
      if (idx >= 0) {
        nextLocations[idx] = {
          ...nextLocations[idx],
          name: loc.name || nextLocations[idx].name,
          regionId: (loc.regionId || nextLocations[idx].regionId) as RegionId,
          region: loc.region || nextRegions.find((r) => r.id === loc.regionId)?.name || nextLocations[idx].region,
          mapPrintedName: loc.mapPrintedName !== undefined ? loc.mapPrintedName : nextLocations[idx].mapPrintedName,
          mapPlacement: loc.mapPlacement || nextLocations[idx].mapPlacement,
          parentLocationId: (loc.parentLocationId || nextLocations[idx].parentLocationId) as LocationId | undefined,
          tagline: loc.tagline || nextLocations[idx].tagline,
          description: loc.description || nextLocations[idx].description,
          mapX: Number.isFinite(loc.mapX) ? loc.mapX : nextLocations[idx].mapX,
          mapY: Number.isFinite(loc.mapY) ? loc.mapY : nextLocations[idx].mapY,
          connectedLocationIds: (loc.connectedLocationIds?.length
            ? loc.connectedLocationIds
            : nextLocations[idx].connectedLocationIds) as LocationId[],
          geographicalFeatures: loc.geographicalFeatures?.length
            ? [...loc.geographicalFeatures]
            : nextLocations[idx].geographicalFeatures,
          unlockChapter: Math.max(1, Number(loc.unlockChapter) || nextLocations[idx].unlockChapter),
          storyOrder: loc.storyOrder ?? nextLocations[idx].storyOrder,
          unlockHint: loc.unlockHint ?? nextLocations[idx].unlockHint,
          npcIds: loc.npcIds?.length ? [...loc.npcIds] : nextLocations[idx].npcIds,
          pois: mappedPois.length > 0 ? mappedPois : nextLocations[idx].pois,
          duelOpponentId: loc.duelOpponentId ?? nextLocations[idx].duelOpponentId,
        };
      } else {
        nextLocations.push({
          id: loc.id as LocationId,
          name: loc.name,
          regionId: (loc.regionId || 'heartlands') as RegionId,
          region: loc.region || nextRegions.find((r) => r.id === loc.regionId)?.name || 'Heartlands',
          mapPrintedName: loc.mapPrintedName ?? null,
          mapPlacement: loc.mapPlacement || 'sublocation',
          parentLocationId: loc.parentLocationId as LocationId | undefined,
          tagline: loc.tagline || 'Newly charted Equestria destination',
          description: loc.description || '',
          mapX: Number.isFinite(loc.mapX) ? loc.mapX : 50,
          mapY: Number.isFinite(loc.mapY) ? loc.mapY : 50,
          connectedLocationIds: (loc.connectedLocationIds ?? ['ponyville']) as LocationId[],
          geographicalFeatures: loc.geographicalFeatures ?? [],
          palette: { primary: '#8b5cf6', secondary: '#38bdf8', skyTop: '#19143d', skyBottom: '#312362' },
          unlockChapter: Math.max(1, Number(loc.unlockChapter) || 1),
          storyOrder: loc.storyOrder ?? nextLocations.length + 1,
          unlockHint: loc.unlockHint || 'Unlocked via progression',
          npcIds: loc.npcIds ?? [],
          pois: mappedPois,
          duelOpponentId: loc.duelOpponentId,
          ambientChord: [261.63, 329.63, 392.0, 493.88],
        });
      }
    }
  }
  EQUESTRIA_LOCATIONS.splice(0, EQUESTRIA_LOCATIONS.length, ...nextLocations);

  if (active) {
    runtime.unlockables = Object.values(active.unlockables ?? {});
  }

  notifyListeners();
}

function SLEEVE_SLEEVES_LENGTH_SAFE(_next: unknown[]): number {
  return SLEEVE_CATALOG.length;
}

export function applyPublishedCmsBundle(bundle: CmsPublishedBundle): void {
  const artworkCount = Object.keys(bundle.cardArtworks ?? {}).length;
  const changed =
    bundle.version !== runtime.activeVersion ||
    (bundle.publishedAt ?? 0) !== runtime.activePublishedAt ||
    artworkCount !== runtime.activeCardArtworkCount;
  runtime.publishedBundle = bundle;
  runtime.activeVersion = bundle.version;
  runtime.activePublishedAt = bundle.publishedAt ?? 0;
  runtime.activeCardArtworkCount = artworkCount;
  // Clear cached failed URLs whenever a new global bundle arrives so newly published/fixed artwork loads immediately
  if (changed || artworkCount > 0) {
    clearAllFailedImageUrls();
  }
  if (!runtime.isPreviewMode) {
    rebuildLiveRegistries();
  } else {
    runtime.publishedCardArtworkMap = buildCardArtworkOverrideMap(
      bundle.cardArtworks,
      bundle.assets,
      bundle.version,
      false,
      null
    );
    notifyListeners();
  }
}

/**
 * Safely updates ONLY published card artwork maps (e.g., while a player is mid-match)
 * so newly published or freshly loaded custom card artwork renders immediately without
 * mutating active match rules, story state, or quest definitions mid-game.
 */
export function applyPublishedCardArtworkOnly(bundle: CmsPublishedBundle): void {
  const nextArtworkMap = buildCardArtworkOverrideMap(
    bundle.cardArtworks,
    bundle.assets,
    bundle.version,
    false,
    null
  );
  runtime.publishedCardArtworkMap = nextArtworkMap;
  if (!runtime.isPreviewMode) {
    runtime.cardArtworkMap = nextArtworkMap;
  }
  clearAllFailedImageUrls();
  notifyListeners();
}

export function enableCmsDraftPreview(
  draft: CmsDraftBundle,
  assets: CmsAssetRecord[],
  devToken: string | null
): void {
  const assetsMap: Record<string, CmsAssetRecord> = {};
  for (const a of assets) {
    assetsMap[a.id] = a;
  }
  runtime.previewBundle = {
    version: draft.basePublishedVersion,
    publishedAt: draft.updatedAt,
    publishedBy: draft.updatedBy,
    releaseNotes: 'Developer Draft Preview',
    assets: assetsMap,
    cardArtworks: structuredClone(draft.cardArtworks ?? {}),
    cosmetics: structuredClone(draft.cosmetics),
    playmats: structuredClone(draft.playmats ?? {}),
    banners: structuredClone(draft.banners),
    worldRegions: structuredClone(draft.worldRegions ?? {}),
    worldLocations: structuredClone(draft.worldLocations ?? {}),
    storyArcs: structuredClone(draft.storyArcs),
    storyChapters: structuredClone(draft.storyChapters),
    quests: structuredClone(draft.quests),
    npcs: structuredClone(draft.npcs),
    unlockables: structuredClone(draft.unlockables),
  };
  runtime.previewDevToken = devToken;
  runtime.isPreviewMode = true;
  clearAllFailedImageUrls();
  rebuildLiveRegistries();
}

export function disableCmsDraftPreview(): void {
  runtime.isPreviewMode = false;
  runtime.previewBundle = null;
  runtime.previewDevToken = null;
  clearAllFailedImageUrls();
  rebuildLiveRegistries();
}

export function getCmsPublishedVersion(): number {
  return runtime.activeVersion;
}

export function hasPublishedCmsChanged(versionInfo: {
  version: number;
  publishedAt?: number;
  publishedCardArtworkCount?: number;
}): boolean {
  if (versionInfo.version !== runtime.activeVersion) return true;
  if (typeof versionInfo.publishedAt === 'number' && versionInfo.publishedAt !== runtime.activePublishedAt) {
    return true;
  }
  if (
    typeof versionInfo.publishedCardArtworkCount === 'number' &&
    versionInfo.publishedCardArtworkCount !== runtime.activeCardArtworkCount
  ) {
    return true;
  }
  return false;
}

export function isCmsDraftPreviewActive(): boolean {
  return runtime.isPreviewMode;
}

export function isCmsItemArchived(id: string): boolean {
  return runtime.archivedItemIds.has(id);
}

export function isCmsItemUnavailable(id: string): boolean {
  return runtime.unavailableItemIds.has(id);
}

export function getCmsCustomHairstyles(): CustomHairstyleSpec[] {
  return runtime.customHairstyles;
}

export function getCmsCosmeticImageUrl(cosmeticId: string): string | undefined {
  return runtime.cosmeticImageUrls[cosmeticId];
}

export function getCmsBannerVisual(bannerId: string): CmsRuntimeState['bannerVisuals'][string] | undefined {
  return runtime.bannerVisuals[bannerId];
}

export function getCmsScreenBackground(
  targetType: Exclude<CmsBannerTargetType, 'player_banner' | 'banner_background'>,
  locationId?: string
): CmsRuntimeState['screenBackgrounds'][string] | undefined {
  if (targetType === 'location_background' && locationId) {
    return runtime.screenBackgrounds[`location_background:${locationId}`];
  }
  return runtime.screenBackgrounds[targetType];
}

export function getCmsNpcPortraitUrl(npcId: string): string | undefined {
  return runtime.npcPortraitUrls[npcId];
}

export function getCmsNpcPortraitFit(npcId: string): {
  focalX?: number;
  focalY?: number;
  scale?: number;
} | undefined {
  const active = runtime.isPreviewMode && runtime.previewBundle ? runtime.previewBundle : runtime.publishedBundle;
  const entry = active?.npcs?.[npcId];
  if (!entry) return undefined;
  if (
    typeof entry.portraitFocalX !== 'number' &&
    typeof entry.portraitFocalY !== 'number' &&
    typeof entry.portraitScale !== 'number'
  ) {
    return undefined;
  }
  return {
    focalX: entry.portraitFocalX,
    focalY: entry.portraitFocalY,
    scale: entry.portraitScale,
  };
}

export function getCmsStoryArcs(): CmsStoryArcEntry[] {
  return runtime.storyArcs;
}

export function getCmsUnlockables(): CmsUnlockableEntry[] {
  return runtime.unlockables;
}

export function getCmsActiveBannerEntries(): CmsBannerBackgroundEntry[] {
  const active = runtime.isPreviewMode && runtime.previewBundle ? runtime.previewBundle : runtime.publishedBundle;
  return active ? Object.values(active.banners ?? {}) : [];
}

export function getCmsActivePlaymatEntries(): CmsPlaymatEntry[] {
  const active = runtime.isPreviewMode && runtime.previewBundle ? runtime.previewBundle : runtime.publishedBundle;
  return active ? Object.values(active.playmats ?? {}) : [];
}

export function getActiveSharedCardArtworkMap(): Record<string, CardImageOverride> {
  return runtime.cardArtworkMap;
}

export function getPublishedCardArtworkMap(): Record<string, CardImageOverride> {
  return runtime.publishedCardArtworkMap;
}

export function resetCmsRuntimeForTests(): void {
  runtime.publishedBundle = null;
  runtime.previewBundle = null;
  runtime.previewDevToken = null;
  runtime.activeVersion = 0;
  runtime.activePublishedAt = 0;
  runtime.activeCardArtworkCount = 0;
  runtime.isPreviewMode = false;
  runtime.cardArtworkMap = {};
  runtime.publishedCardArtworkMap = {};
  rebuildLiveRegistries();
}

// Register global shared artwork provider so every resolveCardArtwork() call automatically sees published shared scans
registerSharedCardArtworkProvider(() => runtime.cardArtworkMap);

