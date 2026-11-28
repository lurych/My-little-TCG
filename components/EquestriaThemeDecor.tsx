import React, { useState } from 'react';
import canterlotSkyBg from '../assets/images/equestria_canterlot_sky_bg_1795648593005.jpg';
import homeHeroBanner from '../assets/images/equestria_home_hero_banner_1795648594383.jpg';
import deckArchiveBanner from '../assets/images/equestria_deck_archive_banner_1795648596010.jpg';
import harmonyCrestEmblem from '../assets/images/equestria_crest_emblem_1795648596680.jpg';

export const EQUESTRIA_THEME_ART = {
  canterlotSkyBg,
  homeHeroBanner,
  deckArchiveBanner,
  harmonyCrestEmblem,
} as const;

export const HarmonyStarIcon: React.FC<{ className?: string }> = ({ className = 'h-3.5 w-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 1.5l2.35 6.4 6.65-1.15-4.3 5.25 4.3 5.25-6.65-1.15L12 22.5l-2.35-6.4L3 17.25 7.3 12 3 6.75l6.65 1.15L12 1.5z" />
  </svg>
);

export const HarmonyCrestMark: React.FC<{
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ size = 'md', className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const dim =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full border border-amber-300/70 bg-gradient-to-br from-[#2d1a63] via-[#1c1042] to-[#120b2e] shadow-[0_0_18px_rgba(245,196,81,0.28)] ${dim} ${className}`}
    >
      {!imgFailed ? (
        <img
          src={EQUESTRIA_THEME_ART.harmonyCrestEmblem}
          alt="Legends of Equestria Harmony Crest"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full scale-[1.12] object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-amber-300">
          <HarmonyStarIcon className="h-5 w-5" />
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-amber-200/40"
      />
    </div>
  );
};

export const HarmonyStarDivider: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex items-center gap-3 ${className}`} aria-hidden="true">
    <div className="h-px flex-1 bg-gradient-to-r from-transparent via-amber-300/40 to-amber-200/60" />
    <HarmonyStarIcon className="h-3 w-3 text-amber-300/80" />
    <div className="h-px flex-1 bg-gradient-to-l from-transparent via-amber-300/40 to-amber-200/60" />
  </div>
);

export const EquestriaCornerFiligree: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`} aria-hidden="true">
    <svg className="absolute left-1.5 top-1.5 h-5 w-5 text-amber-300/45" viewBox="0 0 24 24" fill="none">
      <path d="M2 16V4a2 2 0 0 1 2-2h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="5.5" cy="5.5" r="1.3" fill="currentColor" />
    </svg>
    <svg className="absolute right-1.5 top-1.5 h-5 w-5 text-amber-300/45" viewBox="0 0 24 24" fill="none">
      <path d="M22 16V4a2 2 0 0 0-2-2H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="18.5" cy="5.5" r="1.3" fill="currentColor" />
    </svg>
    <svg className="absolute bottom-1.5 left-1.5 h-5 w-5 text-amber-300/35" viewBox="0 0 24 24" fill="none">
      <path d="M2 8v12a2 2 0 0 0 2 2h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="5.5" cy="18.5" r="1.3" fill="currentColor" />
    </svg>
    <svg className="absolute bottom-1.5 right-1.5 h-5 w-5 text-amber-300/35" viewBox="0 0 24 24" fill="none">
      <path d="M22 8v12a2 2 0 0 1-2 2H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="18.5" cy="18.5" r="1.3" fill="currentColor" />
    </svg>
  </div>
);

export type BannerArtVariant = 'hero' | 'archive' | 'sky';

const BANNER_VARIANT_META: Record<
  BannerArtVariant,
  { src: string; objectPosition: string; accentGlow: string }
> = {
  hero: {
    src: EQUESTRIA_THEME_ART.homeHeroBanner,
    objectPosition: '50% 42%',
    accentGlow: 'from-amber-400/20 via-fuchsia-400/12 to-sky-400/15',
  },
  archive: {
    src: EQUESTRIA_THEME_ART.deckArchiveBanner,
    objectPosition: '50% 45%',
    accentGlow: 'from-violet-400/20 via-amber-400/12 to-fuchsia-400/15',
  },
  sky: {
    src: EQUESTRIA_THEME_ART.canterlotSkyBg,
    objectPosition: '50% 35%',
    accentGlow: 'from-sky-400/20 via-violet-400/12 to-amber-400/15',
  },
};

export interface EquestriaScreenBannerProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  variant?: BannerArtVariant;
  rightSlot?: React.ReactNode;
  children?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export const EquestriaScreenBanner: React.FC<EquestriaScreenBannerProps> = ({
  title,
  subtitle,
  eyebrow,
  variant = 'hero',
  rightSlot,
  children,
  compact = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const art = BANNER_VARIANT_META[variant];

  return (
    <section
      className={`equestria-banner-frame relative overflow-hidden rounded-2xl border border-amber-300/30 bg-[#1a113b] shadow-[0_18px_40px_-20px_rgba(9,4,26,0.92)] ${
        compact ? 'px-4 py-3.5 sm:px-5 sm:py-4' : 'px-4 py-4 sm:px-6 sm:py-5'
      } ${className}`}
    >
      {!imgFailed && (
        <img
          src={art.src}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
          style={{ objectPosition: art.objectPosition }}
        />
      )}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${art.accentGlow}`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#120b2c]/92 via-[#19103d]/78 to-[#120b2c]/88"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-300/75 to-transparent"
      />
      <EquestriaCornerFiligree />

      <div className="relative z-10 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-200/90">
              <HarmonyStarIcon className="h-3 w-3 shrink-0 text-amber-300" />
              <span>{eyebrow}</span>
            </div>
          )}
          <h1 className="font-display text-2xl font-bold tracking-tight text-amber-50 sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-violet-100/85 sm:text-sm">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && <div className="flex shrink-0 flex-wrap items-center gap-2">{rightSlot}</div>}
      </div>

      {children && <div className="relative z-10 mt-3.5">{children}</div>}
    </section>
  );
};
