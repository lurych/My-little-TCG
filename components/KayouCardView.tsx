import React, { useEffect, useRef, useState } from 'react';
import { Gem, Heart, Leaf, Sparkles, Sun, Wand2, Zap } from 'lucide-react';
import { resolveDirectCardArtwork, resolveStaticCardArtworkFallback } from '../data/cards/cardArtworkManifest';
import {
  ElementalThemeId,
  getCardElementalTheme,
  getRarityPresentation,
} from '../game/cardTheme';
import { CardImageOverride, KayouCard } from '../types/card';
import {
  isImageUrlKnownFailed,
  markImageUrlFailed,
  markImageUrlLoaded,
} from '../utils/imageAssetCache';

export type CardClashAnim = 'lunge-up' | 'lunge-down' | 'recoil' | null;

interface KayouCardViewProps {
  card: KayouCard;
  customImage?: CardImageOverride;
  customImages?: Record<string, CardImageOverride>;
  ownedCount?: number;
  compact?: boolean;
  tapped?: boolean;
  faceDown?: boolean;
  selected?: boolean;
  highlightValid?: boolean;
  dimmed?: boolean;
  isNewlyEntered?: boolean;
  clashAnim?: CardClashAnim;
  interactiveFoil?: boolean;
  draggable?: boolean;
  showPlaceholderLabel?: boolean;
  effectiveInspiration?: number;
  effectiveCost?: number;
  treats?: number;
  presents?: string[];
  adornedCount?: number;
  onClick?: () => void;
  onInspect?: () => void;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (e: React.DragEvent<HTMLDivElement>) => void;
  eagerImage?: boolean;
}

const ThemeCrestIcon: React.FC<{ theme: ElementalThemeId; className?: string }> = ({
  theme,
  className = 'h-3 w-3',
}) => {
  switch (theme) {
    case 'starlight':
      return <Wand2 className={className} />;
    case 'lightning':
      return <Zap className={className} />;
    case 'laughter':
      return <Heart className={className} />;
    case 'nature':
      return <Leaf className={className} />;
    case 'crystal':
      return <Gem className={className} />;
    case 'celestial':
      return <Sun className={className} />;
    default:
      return <Sparkles className={className} />;
  }
};

const KayouCardViewInner: React.FC<KayouCardViewProps> = ({
  card,
  customImage,
  customImages,
  ownedCount,
  compact = false,
  tapped = false,
  faceDown = false,
  selected = false,
  highlightValid = false,
  dimmed = false,
  isNewlyEntered = false,
  clashAnim = null,
  interactiveFoil = true,
  draggable = false,
  showPlaceholderLabel = true,
  effectiveInspiration,
  effectiveCost,
  treats = 0,
  presents = [],
  adornedCount = 0,
  onClick,
  onInspect,
  onDragStart,
  onDragEnd,
  eagerImage = false,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const rarity = getRarityPresentation(card);
  const theme = getCardElementalTheme(card);
  const resolvedArt = resolveDirectCardArtwork(card, customImages, customImage);
  const staticFallbackArt = resolveStaticCardArtworkFallback(card);
  const primaryArtUrl = resolvedArt?.url ?? null;
  const fallbackArtUrl =
    staticFallbackArt && staticFallbackArt.url !== primaryArtUrl ? staticFallbackArt.url : null;

  const [primaryFailed, setPrimaryFailed] = useState<boolean>(() =>
    primaryArtUrl ? isImageUrlKnownFailed(primaryArtUrl) : false
  );
  const [fallbackFailed, setFallbackFailed] = useState<boolean>(() =>
    fallbackArtUrl ? isImageUrlKnownFailed(fallbackArtUrl) : false
  );

  useEffect(() => {
    setPrimaryFailed(primaryArtUrl ? isImageUrlKnownFailed(primaryArtUrl) : false);
    setFallbackFailed(fallbackArtUrl ? isImageUrlKnownFailed(fallbackArtUrl) : false);
  }, [primaryArtUrl, fallbackArtUrl]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const usableArt =
    resolvedArt && !primaryFailed
      ? resolvedArt
      : staticFallbackArt && fallbackArtUrl && !fallbackFailed
        ? staticFallbackArt
        : null;
  const usingFallback = Boolean(usableArt && usableArt.url === fallbackArtUrl);
  const enableHolo = !usableArt && rarity.hasHoloFoil && !faceDown && !dimmed;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactiveFoil || !enableHolo || e.pointerType !== 'mouse') return;
    const el = cardRef.current;
    if (!el) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      el.style.setProperty('--foil-x', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--foil-y', `${(py * 100).toFixed(1)}%`);
      const maxTilt = compact ? 3.5 : 5.5;
      el.style.setProperty('--tilt-x', `${((0.5 - py) * maxTilt).toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${((px - 0.5) * maxTilt).toFixed(2)}deg`);
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--foil-x', '50%');
    el.style.setProperty('--foil-y', '50%');
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
  };

  if (faceDown) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`relative rounded-xl border-2 border-amber-300/60 bg-gradient-to-br from-[#23194e] via-[#130f33] to-[#08061a] p-2 text-left transition-transform duration-150 ${
          tapped ? 'rotate-6 opacity-75' : ''
        } ${compact ? 'h-24 w-18' : 'h-48 w-34'} flex flex-col items-center justify-center shadow-[0_10px_22px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-amber-200/25`}
        aria-label="Face-down card"
      >
        <div className="pointer-events-none absolute inset-1.5 rounded-lg border border-amber-200/25" />
        <svg viewBox="0 0 64 64" className="h-9 w-9 text-amber-300/85 drop-shadow" fill="currentColor">
          <path d="M32 4 L37 23 L56 18 L42 32 L56 46 L37 41 L32 60 L27 41 L8 46 L22 32 L8 18 L27 23 Z" />
        </svg>
        <span className="mt-1 text-[10px] font-semibold tracking-wide text-amber-200/80">Equestria</span>
      </button>
    );
  }

  const displayCost = effectiveCost ?? card.harmonyCost;
  const displayInsp = effectiveInspiration ?? card.inspiration;

  const clashClass =
    clashAnim === 'lunge-up'
      ? 'animate-clash-lunge-up'
      : clashAnim === 'lunge-down'
        ? 'animate-clash-lunge-down'
        : clashAnim === 'recoil'
          ? 'animate-clash-recoil'
          : '';

  // Authentic physical Kayou scan rendering: preserves full card borders, text, rarity, and aspect ratio without cropping
  if (usableArt) {
    const isLandscape = usableArt.orientation === 'landscape';
    const costModified = effectiveCost !== undefined && effectiveCost !== card.harmonyCost;
    const inspModified =
      card.subtype === 'character' &&
      effectiveInspiration !== undefined &&
      effectiveInspiration !== card.inspiration;

    return (
      <div
        ref={cardRef}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onClick={onClick}
        onKeyDown={(e) => {
          if (onClick && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick();
          }
        }}
        className={`group relative flex flex-col overflow-hidden rounded-xl border bg-[#070916] text-left transition-[transform,box-shadow,opacity,filter] duration-150 ease-out select-none ${
          isNewlyEntered ? 'animate-card-enter' : ''
        } ${clashClass} ${
          tapped ? 'rotate-[4deg] opacity-80 saturate-75 ring-1 ring-slate-400/50' : ''
        } ${
          selected
            ? 'z-20 -translate-y-2.5 scale-[1.03] border-amber-300 ring-2 ring-amber-300 shadow-[0_14px_30px_rgba(251,191,36,0.35)]'
            : highlightValid
              ? 'border-emerald-400 ring-2 ring-emerald-400/95 shadow-[0_10px_24px_rgba(16,185,129,0.28)] hover:-translate-y-1.5'
              : 'border-white/15 shadow-lg hover:border-amber-300/60'
        } ${dimmed && !selected ? 'opacity-60 saturate-75 hover:opacity-90' : ''} w-full ${
          draggable ? 'cursor-grab active:cursor-grabbing' : onClick ? 'cursor-pointer active:scale-[0.98]' : ''
        }`}
      >
        <div
          className={`relative flex w-full items-center justify-center overflow-hidden bg-slate-950/60 ${
            isLandscape ? 'aspect-[7/5]' : 'aspect-[5/7]'
          }`}
        >
          <img
            src={usableArt.url}
            alt={`${card.name} (${card.cardNumber})`}
            loading={eagerImage ? 'eager' : 'lazy'}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => markImageUrlLoaded(usableArt.url)}
            onError={() => {
              markImageUrlFailed(usableArt.url, card.id, card.cardNumber);
              if (usingFallback) {
                setFallbackFailed(true);
              } else {
                setPrimaryFailed(true);
              }
            }}
            className="h-full w-full object-contain"
          />

          {/* Compact Battle Buff / Counters (only rendered when gameplay modifiers are active) */}
          {(treats > 0 || presents.length > 0 || adornedCount > 0 || tapped || costModified || inspModified) && (
            <div className="pointer-events-none absolute bottom-1 left-1 right-1 z-[3] flex flex-wrap gap-1 text-[9.5px] font-bold">
              {inspModified && (
                <span className="rounded border border-sky-300/60 bg-slate-950/90 px-1.5 py-0.5 font-mono-num text-sky-200 shadow">
                  Insp {displayInsp}
                </span>
              )}
              {costModified && (
                <span className="rounded border border-amber-300/60 bg-slate-950/90 px-1.5 py-0.5 font-mono-num text-amber-200 shadow">
                  Cost {displayCost}
                </span>
              )}
              {tapped && (
                <span className="rounded border border-amber-300/35 bg-slate-950/90 px-1.5 py-0.5 text-amber-200 shadow">
                  Tapped
                </span>
              )}
              {treats > 0 && (
                <span className="rounded border border-purple-300/35 bg-purple-950/90 px-1.5 py-0.5 text-purple-200 shadow">
                  Treat
                </span>
              )}
              {presents.length > 0 && (
                <span className="rounded border border-emerald-300/35 bg-emerald-950/90 px-1.5 py-0.5 text-emerald-200 shadow">
                  Present ×{presents.length}
                </span>
              )}
              {adornedCount > 0 && (
                <span className="rounded border border-sky-300/35 bg-sky-950/90 px-1.5 py-0.5 text-sky-200 shadow">
                  Item ×{adornedCount}
                </span>
              )}
            </div>
          )}

          {onInspect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInspect();
              }}
              className="absolute right-1 top-1 z-[4] rounded border border-white/25 bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100 opacity-90 shadow transition hover:border-amber-300/60 hover:bg-black hover:text-amber-200 sm:opacity-0 sm:group-hover:opacity-100"
              title="Inspect Card"
            >
              Zoom
            </button>
          )}
        </div>

        {ownedCount !== undefined && (
          <div className="flex items-center justify-between border-t border-white/10 bg-[#0d1024] px-2 py-1 text-[10px] text-slate-300">
            <span className="truncate font-mono-num">{card.cardNumber}</span>
            <span className={`font-mono-num font-semibold ${ownedCount > 0 ? 'text-emerald-300' : 'text-slate-500'}`}>
              Owned: {ownedCount}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`group relative flex flex-col overflow-hidden rounded-xl border-2 bg-[#090d1f] text-left transition-[transform,box-shadow,opacity,filter] duration-150 ease-out select-none ${
        rarity.borderClass
      } ${rarity.innerFrameClass} ${rarity.glowShadowClass} ${
        enableHolo ? 'foil-sweep card-holo-surface' : ''
      } ${isNewlyEntered ? 'animate-card-enter' : ''} ${clashClass} ${
        tapped ? 'rotate-[4deg] opacity-80 saturate-75 ring-1 ring-slate-400/50' : ''
      } ${
        selected
          ? 'z-20 -translate-y-2.5 scale-[1.03] ring-2 ring-amber-300 shadow-[0_14px_30px_rgba(251,191,36,0.35)]'
          : ''
      } ${
        highlightValid && !selected
          ? 'ring-2 ring-emerald-400/95 shadow-[0_10px_24px_rgba(16,185,129,0.28)] hover:-translate-y-1.5'
          : ''
      } ${dimmed && !selected ? 'opacity-60 saturate-75 hover:opacity-90' : ''} ${
        compact ? 'w-full min-h-[126px] p-1.5' : 'w-full min-h-[224px] p-2'
      } ${draggable ? 'cursor-grab active:cursor-grabbing' : onClick ? 'cursor-pointer active:scale-[0.98]' : ''}`}
    >
      {/* Interactive Rainbow Holo Foil Prism Layer */}
      {enableHolo && (
        <div
          aria-hidden="true"
          className="card-holo-prism pointer-events-none absolute inset-0 z-10 rounded-[10px] opacity-75 transition-opacity duration-200 group-hover:opacity-100"
        />
      )}

      {/* Collector Corner Filigree Gems on High-Rarity Cards */}
      {rarity.hasCornerGems && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1 top-1 z-20 h-1.5 w-1.5 rotate-45 bg-amber-200/80 shadow-[0_0_6px_rgba(253,230,138,0.8)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-1 top-1 z-20 h-1.5 w-1.5 rotate-45 bg-amber-200/80 shadow-[0_0_6px_rgba(253,230,138,0.8)]"
          />
        </>
      )}

      {/* Collectible Header Bar */}
      <div
        className={`relative z-[2] flex items-start justify-between gap-1 rounded-lg border border-white/10 bg-gradient-to-r ${rarity.headerBg} px-2 py-1 shadow-inner`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <ThemeCrestIcon theme={theme.id} className={`h-2.5 w-2.5 shrink-0 ${theme.crestColor}`} />
            <div className="truncate text-xs font-bold tracking-tight text-white drop-shadow-sm">
              {card.name}
            </div>
          </div>
          <div className="mt-0.5 flex items-center gap-1 truncate font-mono-num text-[9.5px] text-slate-300/85">
            <span>{card.cardNumber}</span>
            <span className="text-slate-500">·</span>
            <span className={`font-semibold ${rarity.accentClass}`}>{card.rarity}</span>
          </div>
        </div>

        {(card.subtype === 'character' || card.subtype === 'event' || card.subtype === 'item') && (
          <div className="flex shrink-0 items-center gap-1">
            <span
              title="Force of Harmony Cost"
              className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-amber-300/45 bg-gradient-to-b from-amber-500/35 to-amber-900/50 px-1 font-mono-num text-[11px] font-bold text-amber-100 shadow-sm"
            >
              {displayCost}
            </span>
            {card.subtype === 'character' && (
              <span
                title="Inspiration"
                className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-sky-300/45 bg-gradient-to-b from-sky-500/35 to-sky-900/50 px-1 font-mono-num text-[11px] font-bold text-sky-100 shadow-sm"
              >
                {displayInsp}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Inner Beveled Artwork Frame (Labelled Placeholder when authentic artwork not yet imported) */}
      <div
        className={`relative z-[2] mt-1.5 overflow-hidden rounded-lg border border-white/15 bg-gradient-to-br ${theme.artBg} ${
          compact ? 'h-16' : 'h-24'
        } shadow-inner`}
      >
        {/* Subtle top rim reflection */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${theme.haloBg}`}
        />

        <div className="relative z-[1] flex h-full w-full flex-col items-center justify-center px-2 text-center">
          <ThemeCrestIcon
            theme={theme.id}
            className={`pointer-events-none mb-0.5 h-4 w-4 opacity-75 ${theme.crestColor}`}
          />
          <div className={`text-[10.5px] font-bold tracking-tight ${rarity.accentClass} drop-shadow-sm`}>
            {card.subtype === 'story' ? `Stage ${card.storyStage} · ${card.subtitle}` : card.subtype.toUpperCase()}
          </div>
          {showPlaceholderLabel && (
            <div className="mt-0.5 text-[9px] leading-tight text-slate-200/75">
              Artwork Placeholder · {card.setCode}
            </div>
          )}
        </div>

        {/* Counters & Status Chips on Field */}
        {(treats > 0 || presents.length > 0 || adornedCount > 0 || tapped) && (
          <div className="absolute bottom-1 left-1 right-1 z-[3] flex flex-wrap gap-1 text-[9.5px] font-bold">
            {tapped && (
              <span className="rounded border border-amber-300/35 bg-slate-950/90 px-1.5 py-0.5 text-amber-200 shadow">
                Tapped
              </span>
            )}
            {treats > 0 && (
              <span className="rounded border border-purple-300/35 bg-purple-950/90 px-1.5 py-0.5 text-purple-200 shadow">
                Treat
              </span>
            )}
            {presents.length > 0 && (
              <span className="rounded border border-emerald-300/35 bg-emerald-950/90 px-1.5 py-0.5 text-emerald-200 shadow">
                Present ×{presents.length}
              </span>
            )}
            {adornedCount > 0 && (
              <span className="rounded border border-sky-300/35 bg-sky-950/90 px-1.5 py-0.5 text-sky-200 shadow">
                Item ×{adornedCount}
              </span>
            )}
          </div>
        )}

        {onInspect && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspect();
            }}
            className="absolute right-1 top-1 z-[4] rounded border border-white/20 bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100 shadow transition hover:border-amber-300/60 hover:bg-black hover:text-amber-200"
            title="Inspect Card"
          >
            Zoom
          </button>
        )}
      </div>

      {/* Compact field traits OR full readable effect box */}
      {compact ? (
        <div className="relative z-[2] mt-1 flex items-center justify-between gap-1 px-0.5 text-[10px] leading-tight text-slate-200/90">
          <span className="truncate font-medium">
            {card.keywords.length > 0 ? card.keywords.slice(0, 2).join(' · ') : card.setCode}
          </span>
          {card.isSpecialFoil && (
            <span className="shrink-0 font-mono-num text-[9px] font-bold text-amber-300">FOIL</span>
          )}
        </div>
      ) : (
        <div className="relative z-[2] mt-1.5 flex flex-1 flex-col justify-between gap-1 px-0.5">
          <div className="truncate text-[10px] font-medium text-slate-300/85">
            {card.keywords.length > 0 ? card.keywords.join(' · ') : card.setName}
          </div>
          <p className="line-clamp-3 rounded border border-white/5 bg-black/35 px-1.5 py-1 text-[10.5px] leading-snug text-slate-100">
            {card.rawEffectText ||
              (card.subtype === 'main-character'
                ? 'Main Character — Advance through Story Stages I–IV to win.'
                : 'No additional card text.')}
          </p>
        </div>
      )}

      {ownedCount !== undefined && (
        <div className="relative z-[2] mt-1 flex items-center justify-between border-t border-white/10 pt-1 text-[10px] text-slate-400">
          <span>{card.setCode}</span>
          <span className={`font-mono-num font-semibold ${ownedCount > 0 ? 'text-emerald-300' : 'text-slate-500'}`}>
            Owned: {ownedCount}
          </span>
        </div>
      )}
    </div>
  );
};

export const KayouCardView = React.memo(KayouCardViewInner);


