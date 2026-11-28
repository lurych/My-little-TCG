import React, { useEffect, useState } from 'react';
import { resolveDirectCardArtwork, resolveStaticCardArtworkFallback } from '../data/cards/cardArtworkManifest';
import { getCardElementalTheme, getRarityPresentation } from '../game/cardTheme';
import type { CardImageOverride, KayouCard } from '../types/card';
import {
  isImageUrlKnownFailed,
  markImageUrlFailed,
  markImageUrlLoaded,
} from '../utils/imageAssetCache';

interface CardThumbnailProps {
  card: KayouCard;
  customImages?: Record<string, CardImageOverride>;
  size?: 'xs' | 'sm' | 'md';
  onClick?: () => void;
  className?: string;
}

/**
 * Compact uncropped card thumbnail used in Deck Builder rows, Match History,
 * Story/Scene mat slots, and Selected Card preview bars.
 */
const CardThumbnailInner: React.FC<CardThumbnailProps> = ({
  card,
  customImages,
  size = 'sm',
  onClick,
  className = '',
}) => {
  const art = resolveDirectCardArtwork(card, customImages);
  const staticFallbackArt = resolveStaticCardArtworkFallback(card);
  const primaryImgUrl = art ? art.thumbUrl ?? art.url : null;
  const fallbackImgUrl =
    staticFallbackArt && staticFallbackArt.url !== primaryImgUrl ? staticFallbackArt.url : null;

  const [primaryFailed, setPrimaryFailed] = useState<boolean>(() =>
    primaryImgUrl ? isImageUrlKnownFailed(primaryImgUrl) : false
  );
  const [fallbackFailed, setFallbackFailed] = useState<boolean>(() =>
    fallbackImgUrl ? isImageUrlKnownFailed(fallbackImgUrl) : false
  );

  useEffect(() => {
    setPrimaryFailed(primaryImgUrl ? isImageUrlKnownFailed(primaryImgUrl) : false);
    setFallbackFailed(fallbackImgUrl ? isImageUrlKnownFailed(fallbackImgUrl) : false);
  }, [primaryImgUrl, fallbackImgUrl]);

  const activeImgUrl =
    primaryImgUrl && !primaryFailed
      ? primaryImgUrl
      : fallbackImgUrl && !fallbackFailed
        ? fallbackImgUrl
        : null;
  const usingFallback = Boolean(activeImgUrl && activeImgUrl === fallbackImgUrl);

  const isLandscape = (art?.orientation ?? card.artworkOrientation) === 'landscape';
  const theme = getCardElementalTheme(card);
  const rarity = getRarityPresentation(card);

  const dimClass = isLandscape
    ? size === 'xs'
      ? 'h-8 w-11'
      : size === 'md'
        ? 'h-16 w-[88px]'
        : 'h-10 w-14'
    : size === 'xs'
      ? 'h-10 w-7'
      : size === 'md'
        ? 'h-20 w-14'
        : 'h-12 w-[34px]';

  const content =
    activeImgUrl ? (
      <img
        src={activeImgUrl}
        alt={`${card.name} (${card.cardNumber})`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => markImageUrlLoaded(activeImgUrl)}
        onError={() => {
          markImageUrlFailed(activeImgUrl, card.id, card.cardNumber);
          if (usingFallback) {
            setFallbackFailed(true);
          } else {
            setPrimaryFailed(true);
          }
        }}
        className="h-full w-full rounded-[4px] bg-black/40 object-contain"
      />
    ) : (
      <div
        className={`flex h-full w-full flex-col items-center justify-between rounded-[4px] border bg-gradient-to-br p-0.5 text-center ${rarity.borderClass} ${theme.artBg}`}
      >
        <span className="line-clamp-1 text-[7px] font-bold leading-none text-white">{card.setCode}</span>
        <span className="line-clamp-2 text-[7px] font-semibold leading-tight text-slate-100">{card.name}</span>
        <span className="font-mono-num text-[6.5px] font-bold text-amber-200">{card.rarity}</span>
      </div>
    );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`Inspect ${card.name} (${card.cardNumber})`}
        className={`relative shrink-0 overflow-hidden rounded transition-transform hover:scale-105 ${dimClass} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`relative shrink-0 overflow-hidden rounded ${dimClass} ${className}`}>
      {content}
    </div>
  );
};

export const CardThumbnail = React.memo(CardThumbnailInner);
