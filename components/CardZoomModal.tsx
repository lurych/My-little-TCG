import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Layers,
  Lock,
  Maximize2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { resolveDirectCardArtwork, resolveStaticCardArtworkFallback } from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import { getCardElementalTheme, getRarityPresentation } from '../game/cardTheme';
import { CardImageOverride, KayouCard } from '../types/card';
import { KayouCardView } from './KayouCardView';

interface CardZoomModalProps {
  card: KayouCard;
  customImages: Record<string, CardImageOverride>;
  ownedCollection: Record<string, number>;
  showPlaceholderLabel: boolean;
  developerMode?: boolean;
  onOpenArtworkImporter: (cardNumber: string) => void;
  onSelectCard?: (card: KayouCard) => void;
  onPrevCard?: () => void;
  onNextCard?: () => void;
  positionLabel?: string;
  returnLabel?: string;
  onClose: () => void;
}

export const CardZoomModal: React.FC<CardZoomModalProps> = ({
  card,
  customImages,
  ownedCollection,
  showPlaceholderLabel,
  developerMode = false,
  onOpenArtworkImporter,
  onSelectCard,
  onPrevCard,
  onNextCard,
  positionLabel,
  returnLabel,
  onClose,
}) => {
  const [fullSizePreview, setFullSizePreview] = useState(false);
  const [lightboxFallbackActive, setLightboxFallbackActive] = useState(false);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const variants = cardDB.getVariants(card);
  const ownedCount = ownedCollection[card.id] ?? 0;
  const isOwned = ownedCount > 0;
  const resolvedArt = resolveDirectCardArtwork(card, customImages);
  const staticFallbackArt = resolveStaticCardArtworkFallback(card);
  const lightboxUrl =
    lightboxFallbackActive && staticFallbackArt && staticFallbackArt.url !== resolvedArt?.url
      ? staticFallbackArt.url
      : resolvedArt?.url ?? staticFallbackArt?.url ?? null;
  const isLandscape = (resolvedArt?.orientation ?? card.artworkOrientation) === 'landscape';
  const theme = getCardElementalTheme(card);
  const rarity = getRarityPresentation(card);

  useEffect(() => {
    setFullSizePreview(false);
    setLightboxFallbackActive(false);
  }, [card.id]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullSizePreview) setFullSizePreview(false);
        else onClose();
      } else if (!fullSizePreview && e.key === 'ArrowLeft' && onPrevCard) {
        e.preventDefault();
        onPrevCard();
      } else if (!fullSizePreview && e.key === 'ArrowRight' && onNextCard) {
        e.preventDefault();
        onNextCard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, fullSizePreview, onPrevCard, onNextCard]);

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = tiltRef.current;
    if (!el) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      el.style.setProperty('--inspect-rx', `${((0.5 - py) * 9).toFixed(2)}deg`);
      el.style.setProperty('--inspect-ry', `${((px - 0.5) * 10).toFixed(2)}deg`);
      el.style.setProperty('--inspect-gx', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--inspect-gy', `${(py * 100).toFixed(1)}%`);
    });
  };

  const handleCardPointerLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = tiltRef.current;
    if (!el) return;
    el.style.setProperty('--inspect-rx', '0deg');
    el.style.setProperty('--inspect-ry', '0deg');
    el.style.setProperty('--inspect-gx', '50%');
    el.style.setProperty('--inspect-gy', '50%');
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#060312]/88 p-2.5 backdrop-blur-md sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${card.name} card details`}
    >
      <div
        className={`animate-modal-pop relative max-h-[92dvh] w-full ${
          isLandscape ? 'max-w-4xl' : 'max-w-3xl'
        } overflow-y-auto rounded-2xl border bg-gradient-to-b from-[#1d1444] via-[#130d30] to-[#0a071c] p-4 shadow-[0_32px_84px_rgba(0,0,0,0.9)] sm:p-6 ${rarity.borderClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-start justify-between gap-3 border-b border-amber-200/15 pb-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-violet-200/80">
              <span className="font-mono-num font-semibold text-amber-300">
                {card.setCode} · {card.cardNumber}
              </span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span className={`font-mono-num font-bold ${rarity.accentClass}`}>
                {card.rarity}
                {card.isSpecialFoil ? ' Foil' : ''}
              </span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span className="capitalize">{card.subtype.replace('-', ' ')}</span>
              <span aria-hidden="true" className="text-violet-400/50">·</span>
              <span className={isOwned ? 'font-semibold text-emerald-300' : 'text-violet-300/75'}>
                {isOwned ? `Owned ×${ownedCount}` : 'Uncollected'}
              </span>
              {positionLabel && (
                <>
                  <span aria-hidden="true" className="text-violet-400/50">·</span>
                  <span className="font-mono-num text-violet-300/80">{positionLabel}</span>
                </>
              )}
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-amber-50 sm:text-2xl">{card.name}</h2>
            {card.subtitle && <div className="text-xs text-violet-200/80">{card.subtitle}</div>}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {(onPrevCard || onNextCard) && (
              <div className="flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={onPrevCard}
                  disabled={!onPrevCard}
                  aria-label="Previous card"
                  title="Previous card (Left Arrow)"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-amber-300/20 bg-white/[0.04] text-amber-100 transition hover:border-amber-300/55 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onNextCard}
                  disabled={!onNextCard}
                  aria-label="Next card"
                  title="Next card (Right Arrow)"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-amber-300/20 bg-white/[0.04] text-amber-100 transition hover:border-amber-300/55 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300/25 bg-white/[0.05] px-3 text-xs font-semibold text-amber-50 transition hover:border-amber-300/60 hover:bg-white/10"
              aria-label={returnLabel || 'Close card inspection'}
            >
              {returnLabel && <span className="hidden sm:inline whitespace-nowrap">{returnLabel}</span>}
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Collector Tray Split */}
        <div
          className={`mt-5 grid gap-6 ${
            isLandscape ? 'md:grid-cols-[340px_1fr]' : 'md:grid-cols-[276px_1fr]'
          }`}
        >
          {/* Enlarged Collectible Card Showcase (Original Artwork & Aspect Ratio Preserved) */}
          <div className={`relative mx-auto w-full ${isLandscape ? 'max-w-[340px]' : 'max-w-[276px]'}`}>
            <div
              aria-hidden="true"
              style={{
                background: `radial-gradient(circle at 50% 45%, ${theme.sparkPrimary}36, ${theme.sparkSecondary}14 56%, transparent 76%)`,
              }}
              className="pointer-events-none absolute -inset-5 -z-0 blur-2xl"
            />

            <div
              ref={tiltRef}
              onPointerMove={handleCardPointerMove}
              onPointerLeave={handleCardPointerLeave}
              className="card-inspect-tilt relative z-[1] overflow-hidden rounded-xl shadow-[0_22px_48px_-12px_rgba(0,0,0,0.85)]"
            >
              <KayouCardView
                card={card}
                customImages={customImages}
                ownedCount={ownedCount}
                showPlaceholderLabel={showPlaceholderLabel}
                interactiveFoil
                eagerImage
              />
              {/* Subtle translucent specular gloss responding to mouse angle */}
              <div
                aria-hidden="true"
                className="card-inspect-sheen pointer-events-none absolute inset-0 z-10 rounded-xl opacity-80"
              />
              {!isOwned && (
                <div className="pointer-events-none absolute left-2 top-2 z-20 flex items-center gap-1 rounded-md border border-violet-300/35 bg-[#0e0824]/88 px-2 py-0.5 text-[10px] font-semibold text-violet-200 backdrop-blur-xs">
                  <Lock className="h-3 w-3 text-amber-300" />
                  <span>Not Yet Collected</span>
                </div>
              )}
            </div>

            {resolvedArt && (
              <button
                type="button"
                onClick={() => setFullSizePreview(true)}
                className="relative z-[1] mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300/35 bg-[#160f36]/90 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:border-amber-300/70 hover:bg-amber-400/15"
              >
                <Maximize2 className="h-3.5 w-3.5 text-amber-300" />
                <span>View Full Original Scan</span>
              </button>
            )}

            {developerMode && (
              <button
                type="button"
                onClick={() => onOpenArtworkImporter(card.cardNumber)}
                className="relative z-[1] mt-2 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
              >
                <ImagePlus className="h-4 w-4" />
                <span>{resolvedArt ? 'Replace / Manage Artwork (Dev)' : 'Attach Card Scan (Dev)'}</span>
              </button>
            )}

            {resolvedArt && (
              <div className="mt-2 space-y-0.5 text-center">
                <div
                  className={`flex items-center justify-center gap-1 text-[11px] ${
                    resolvedArt.source === 'shared_draft'
                      ? 'text-amber-300'
                      : resolvedArt.source === 'indexeddb_blob' || resolvedArt.source === 'local_override'
                        ? 'text-orange-300'
                        : 'text-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {resolvedArt.source === 'shared_published'
                      ? `Published Globally${resolvedArt.publishedVersion ? ` (v${resolvedArt.publishedVersion})` : ''}`
                      : resolvedArt.source === 'shared_draft'
                        ? 'Shared Storage Draft'
                        : resolvedArt.source === 'builtin_asset'
                          ? 'Official Kayou Card Scan'
                          : 'Local Override'}
                  </span>
                </div>
                <div className="truncate font-mono-num text-[10px] text-violet-300/65" title={resolvedArt.fileName}>
                  {resolvedArt.fileName}
                </div>
              </div>
            )}
          </div>

          {/* Fullscreen High-Res Scan Lightbox */}
          {fullSizePreview && lightboxUrl && (
            <div
              className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/95 p-4"
              onClick={() => setFullSizePreview(false)}
            >
              <button
                type="button"
                onClick={() => setFullSizePreview(false)}
                className="mb-3 self-end rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                Close Full View (Esc)
              </button>
              <img
                src={lightboxUrl}
                alt={`${card.name} (${card.cardNumber})`}
                referrerPolicy="no-referrer"
                onError={() => {
                  if (!lightboxFallbackActive && staticFallbackArt && staticFallbackArt.url !== lightboxUrl) {
                    setLightboxFallbackActive(true);
                  }
                }}
                className="max-h-[85dvh] max-w-[94vw] rounded-xl object-contain shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          )}

          {/* Authoritative Card Details & Rules */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              {/* Structured Specs Grid */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-amber-200/15 bg-[#120c2c]/75 p-4 text-xs">
                <div>
                  <div className="text-[11px] text-violet-300/75">Set Release</div>
                  <div className="mt-0.5 font-semibold text-amber-50">{card.setName}</div>
                </div>
                <div>
                  <div className="text-[11px] text-violet-300/75">Card Type</div>
                  <div className="mt-0.5 font-semibold capitalize text-amber-50">
                    {card.isPet ? 'Pet Character' : card.subtype.replace('-', ' ')}
                  </div>
                </div>
                {card.primaryCharacter && (
                  <div>
                    <div className="text-[11px] text-violet-300/75">Featured Character</div>
                    <div className="mt-0.5 font-semibold text-amber-50">{card.primaryCharacter}</div>
                  </div>
                )}
                <div>
                  <div className="text-[11px] text-violet-300/75">Collection Status</div>
                  <div className={`mt-0.5 font-mono-num font-bold ${isOwned ? 'text-emerald-300' : 'text-violet-300'}`}>
                    {isOwned ? `${ownedCount} ${ownedCount === 1 ? 'copy' : 'copies'} owned` : 'Missing (0 owned)'}
                  </div>
                </div>
                {(card.subtype === 'character' || card.subtype === 'event' || card.subtype === 'item') && (
                  <div>
                    <div className="text-[11px] text-violet-300/75">Force of Harmony Cost</div>
                    <div className="mt-0.5 font-mono-num text-sm font-bold text-amber-300">{card.harmonyCost}</div>
                  </div>
                )}
                {card.subtype === 'character' && (
                  <div>
                    <div className="text-[11px] text-violet-300/75">Base Inspiration</div>
                    <div className="mt-0.5 font-mono-num text-sm font-bold text-sky-300">{card.inspiration}</div>
                  </div>
                )}
                {card.subtype === 'story' && (
                  <>
                    <div>
                      <div className="text-[11px] text-violet-300/75">Story Main Title</div>
                      <div className="mt-0.5 font-semibold text-amber-50">{card.mainTitle}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-violet-300/75">Story Stage</div>
                      <div className="mt-0.5 font-mono-num text-sm font-bold text-amber-300">
                        Stage {card.storyStage}
                      </div>
                    </div>
                  </>
                )}
                <div>
                  <div className="text-[11px] text-violet-300/75">Base Card Number</div>
                  <div className="mt-0.5 font-mono-num font-medium text-violet-100">{card.printedNumber}</div>
                </div>
                <div>
                  <div className="text-[11px] text-violet-300/75">Harmony Theme</div>
                  <div className="mt-0.5 font-medium text-violet-100">{theme.label}</div>
                </div>
              </div>

              {card.keywords.length > 0 && (
                <div className="px-1">
                  <div className="text-[11px] font-semibold text-violet-300/80">Traits &amp; Keywords</div>
                  <div className="mt-1 text-xs font-medium text-amber-200">
                    {card.keywords.join(' · ')}
                  </div>
                </div>
              )}

              {/* Official Card Text */}
              <div className="rounded-xl border border-amber-200/15 bg-[#0c0820]/90 p-4 shadow-inner">
                <div className="text-[11px] font-semibold tracking-wide text-violet-300/80">Official Card Text</div>
                {card.effects.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {card.effects.map((eff, i) => (
                      <div key={i} className="text-xs leading-relaxed text-violet-50">
                        <span className="font-mono-num font-semibold text-amber-300">
                          [{eff.type.toUpperCase()}
                          {eff.cost ? ` · ${eff.cost}` : ''}]
                        </span>{' '}
                        {eff.text}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs leading-relaxed text-violet-50">
                    {card.rawEffectText || 'No additional card text.'}
                  </p>
                )}

                {card.flavourText && (
                  <p className="mt-3 border-t border-white/10 pt-2.5 text-xs italic leading-relaxed text-violet-200/75">
                    “{card.flavourText}”
                  </p>
                )}
              </div>

              {/* Deck Legality Note */}
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-3 text-xs text-violet-100/85">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div>
                  {card.isEveryday
                    ? 'Everyday Scene: Unlimited copies allowed in your 15-card Scene Deck.'
                    : `Deck Legality: Up to 4 copies total across all foil and promo variants sharing printed number ${card.printedNumber}.`}
                </div>
              </div>

              {/* Printings & Variants */}
              {variants.length > 1 && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                    <Layers className="h-3.5 w-3.5 text-amber-300" />
                    <span>Printings &amp; Variants ({variants.length})</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {variants.map((v) => {
                      const active = v.id === card.id;
                      const vOwned = ownedCollection[v.id] ?? 0;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onSelectCard?.(v)}
                          className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                            active
                              ? 'border-amber-300 bg-amber-400/18 text-amber-100'
                              : 'border-white/15 bg-white/[0.04] text-violet-200 hover:border-amber-300/45 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-mono-num font-semibold">
                            <span>{v.cardNumber}</span>
                            <span className={vOwned > 0 ? 'text-emerald-300' : 'text-violet-400/75'}>
                              ×{vOwned}
                            </span>
                          </div>
                          <div className="text-[10px] text-violet-300/75">
                            {v.rarity} {v.variant ? `· ${v.variant.label}` : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
