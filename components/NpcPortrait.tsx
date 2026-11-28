import React from 'react';
import { Lock } from 'lucide-react';
import { resolveDirectCardArtwork } from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import { getCmsNpcPortraitFit, getCmsNpcPortraitUrl } from '../game/cmsRuntimeRegistry';
import { CardImageOverride } from '../types/card';
import { NpcCharacter } from '../types/rpg';

interface NpcPortraitProps {
  npc: NpcCharacter;
  customImages?: Record<string, CardImageOverride>;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  locked?: boolean;
  overrideImageUrl?: string;
  focalX?: number;
  focalY?: number;
  zoomScale?: number;
  className?: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const NpcPortrait: React.FC<NpcPortraitProps> = ({
  npc,
  customImages,
  size = 'md',
  locked = false,
  overrideImageUrl,
  focalX,
  focalY,
  zoomScale,
  className = '',
}) => {
  const [portraitFailed, setPortraitFailed] = React.useState(false);
  const directPortraitUrl = overrideImageUrl || getCmsNpcPortraitUrl(npc.id) || npc.portraitImageUrl;
  const cmsFit = getCmsNpcPortraitFit(npc.id);

  React.useEffect(() => {
    setPortraitFailed(false);
  }, [directPortraitUrl]);

  const card = npc.portraitCardId ? cardDB.getCardById(npc.portraitCardId) : undefined;
  const usingDirectPortrait = Boolean(directPortraitUrl && !portraitFailed);
  const resolvedArt = usingDirectPortrait && directPortraitUrl
    ? { url: directPortraitUrl }
    : card
      ? resolveDirectCardArtwork(card, customImages)
      : npc.portraitCardId && customImages?.[npc.portraitCardId]
        ? { url: customImages[npc.portraitCardId].dataUrl }
        : null;

  const sizeClass =
    size === 'xs'
      ? 'h-8 w-8 rounded-lg text-xs'
      : size === 'sm'
        ? 'h-9 w-9 rounded-lg text-sm'
        : size === 'lg'
          ? 'h-16 w-16 rounded-2xl text-2xl'
          : size === 'xl'
            ? 'h-20 w-20 rounded-2xl text-3xl'
            : 'h-12 w-12 rounded-xl text-lg';

  const resolvedFocalX = clamp(
    typeof focalX === 'number' ? focalX : (cmsFit?.focalX ?? npc.portraitFocalX ?? 50),
    0,
    100
  );
  const resolvedFocalY = clamp(
    typeof focalY === 'number' ? focalY : (cmsFit?.focalY ?? npc.portraitFocalY ?? 50),
    0,
    100
  );
  const resolvedScale = clamp(
    typeof zoomScale === 'number' ? zoomScale : (cmsFit?.scale ?? npc.portraitScale ?? 1),
    1,
    1.8
  );

  if (locked) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center border border-white/15 bg-slate-900/90 text-slate-400 shadow-inner ${sizeClass} ${className}`.trim()}
        aria-label={`${npc.name} (Locked)`}
        data-npc-portrait-id={npc.id}
      >
        <Lock className={size === 'xs' || size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5'} />
      </div>
    );
  }

  if (resolvedArt?.url) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden border-2 bg-[#071022] shadow-md ${sizeClass} ${className}`.trim()}
        style={{ borderColor: npc.accentColor }}
        data-npc-portrait-id={npc.id}
        data-npc-portrait-src={resolvedArt.url}
      >
        <img
          src={resolvedArt.url}
          alt={npc.name}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => {
            if (usingDirectPortrait) setPortraitFailed(true);
          }}
          className={`h-full w-full select-none ${usingDirectPortrait ? 'object-cover' : 'object-contain'}`}
          style={
            usingDirectPortrait
              ? {
                  objectPosition: `${resolvedFocalX}% ${resolvedFocalY}%`,
                  transform: resolvedScale > 1.001 ? `scale(${resolvedScale})` : undefined,
                  transformOrigin: `${resolvedFocalX}% ${resolvedFocalY}%`,
                }
              : undefined
          }
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border-2 font-display font-bold text-slate-950 shadow-md ${sizeClass} ${className}`.trim()}
      style={{
        background: `linear-gradient(135deg, ${npc.coatColor} 0%, ${npc.accentColor} 100%)`,
        borderColor: npc.maneColor,
      }}
      aria-label={npc.name}
      data-npc-portrait-id={npc.id}
    >
      <div
        className="absolute inset-x-0 top-0 h-2.5 opacity-85"
        style={{ backgroundColor: npc.maneColor }}
      />
      <span className="relative z-10 mt-1 drop-shadow-sm">{npc.name[0]}</span>
    </div>
  );
};
