import type {
  AccessoryId,
  CapeId,
  CosmeticSlot,
  ManeCosmeticId,
  NeckwearId,
  OrnamentId,
  OutfitId,
  PonySkinId,
  PonyType,
  TailCosmeticId,
} from '../../types/rpg.ts';

export type CosmeticCategory =
  | 'Dress'
  | 'Gown'
  | 'Casual'
  | 'Royal'
  | 'Athletic'
  | 'Seasonal'
  | 'Festival'
  | 'Fantasy'
  | 'Cape'
  | 'Outfit'
  | 'Hat'
  | 'Tiara'
  | 'Eyewear'
  | 'Accessory'
  | 'Scarf'
  | 'Jewelry'
  | 'Wing Ornament'
  | 'Mane Ornament'
  | 'Hoofwear'
  | 'Mane'
  | 'Tail';

export type CosmeticRarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';

export type CosmeticCollectionId =
  | 'col_ponyville_casual'
  | 'col_rarity_couture'
  | 'col_canterlot_royal'
  | 'col_crystal_empire'
  | 'col_wonderbolts'
  | 'col_four_seasons'
  | 'col_festivals'
  | 'col_everfree_arcane'
  | 'col_apple_family'
  | 'col_elements_harmony';

export type CosmeticUnlockSource =
  | 'starter'
  | 'npc_defeat'
  | 'quest'
  | 'friendship'
  | 'poi'
  | 'achievement'
  | 'chapter'
  | 'difficulty'
  | 'tournament'
  | 'packs'
  | 'boutique_bits'
  | 'collection_complete';

export interface CosmeticUnlockRule {
  source: CosmeticUnlockSource;
  targetId?: string;
  requiredCount?: number;
  bitsCost?: number;
  eventTag?: string;
}

export interface CosmeticItemSpec {
  id: AccessoryId | OutfitId | CapeId | NeckwearId | OrnamentId | ManeCosmeticId | TailCosmeticId;
  slot: Exclude<CosmeticSlot, 'skin'>;
  category: CosmeticCategory;
  collectionId: CosmeticCollectionId;
  theme: string;
  rarity: CosmeticRarity;
  label: string;
  description: string;
  visualSignature: string;
  silhouetteKey: string;
  previewColor: string;
  secondaryColor: string;
  unlockHint: string;
  unlockRule: CosmeticUnlockRule;
  starterFree?: boolean;
  isCollectionReward?: boolean;
  compatiblePonyTypes?: PonyType[];
  compatibilityNote?: string;
  available?: boolean;
  archived?: boolean;
  imageUrl?: string | null;
}

export interface PonySkinSpec {
  id: PonySkinId;
  slot?: 'skin';
  rarity: 'Standard' | 'Rare' | 'Legendary';
  collectionId: CosmeticCollectionId;
  label: string;
  description: string;
  visualSignature: string;
  unlockHint: string;
  unlockRule: CosmeticUnlockRule;
  starterFree?: boolean;
  previewColor: string;
  accentColor: string;
  available?: boolean;
  archived?: boolean;
  imageUrl?: string | null;
}

export interface CustomHairstyleSpec {
  id: string;
  label: string;
  description: string;
  rarity: CosmeticRarity;
  previewColor: string;
  secondaryColor: string;
  unlockHint: string;
  bitsCost: number;
  starterFree?: boolean;
  available: boolean;
  archived: boolean;
  imageUrl?: string | null;
}

export interface CosmeticCollectionSpec {
  id: CosmeticCollectionId;
  name: string;
  subtitle: string;
  themeColor: string;
  description: string;
  completionRewardId: string;
  completionBonusSummary: string;
}

export interface RegistryValidationResult {
  valid: boolean;
  errors: string[];
  totalEquippableItems: number;
  totalSkins: number;
  totalCollections: number;
}
