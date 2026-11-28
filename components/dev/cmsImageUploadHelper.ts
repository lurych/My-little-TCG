import type { CmsAssetCategory } from '../../types/devCentre';

export const CMS_ASSET_CATEGORY_OPTIONS: Array<{ value: CmsAssetCategory; label: string }> = [
  { value: 'character_cosmetic', label: 'Character Cosmetics' },
  { value: 'dress_outfit', label: 'Dresses & Outfits' },
  { value: 'accessory', label: 'Accessories' },
  { value: 'hairstyle', label: 'Hairstyles' },
  { value: 'character_portrait', label: 'Character Portraits' },
  { value: 'npc_portrait', label: 'NPC Portraits' },
  { value: 'player_profile_image', label: 'Player Profile Images' },
  { value: 'player_banner', label: 'Player Banners' },
  { value: 'banner_background', label: 'Banner Backgrounds' },
  { value: 'menu_background', label: 'Menu Backgrounds' },
  { value: 'loading_screen', label: 'Loading Screen Artwork' },
  { value: 'location_background', label: 'Location Backgrounds' },
  { value: 'quest_artwork', label: 'Quest Artwork' },
  { value: 'story_illustration', label: 'Story Illustrations' },
  { value: 'ui_icon', label: 'Icons & UI Artwork' },
  { value: 'playmat_artwork', label: 'Playmat Backgrounds' },
  { value: 'card_artwork', label: 'Card Artwork Scans' },
  { value: 'other', label: 'Other' },
];

export const ALLOWED_UPLOAD_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface PreparedImageFile {
  fileName: string;
  baseName: string;
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
}

export async function prepareImageFileForUpload(file: File): Promise<PreparedImageFile> {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
    throw new Error(`Unsupported file type "${file.type || file.name}". Use PNG, JPG, WebP, or GIF.`);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(2)} MB. Max size is 5 MB.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image file.'));
    };
    reader.onerror = () => reject(new Error('File read failed.'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ width: number; height: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });

  const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || file.name;
  return {
    fileName: file.name,
    baseName,
    dataUrl,
    width: dims.width,
    height: dims.height,
    byteSize: file.size,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
