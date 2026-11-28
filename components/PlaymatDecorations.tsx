import React from 'react';
import mlpPlaymatImg from '../assets/images/mlp_equestria_playmat_surface_1795289529085.jpg';

interface PlaymatBackdropLayerProps {
  isMyTurnToAct: boolean;
  isContactPhase: boolean;
}

/**
 * Physical neoprene MLP-inspired trading card game playmat backdrop.
 * Pure visual presentation — sits cleanly behind interactive zones without blocking pointer events.
 */
export const PlaymatBackdropLayer: React.FC<PlaymatBackdropLayerProps> = React.memo(
  ({ isMyTurnToAct, isContactPhase }) => {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {/* Base CSS fallback gradient (Zero-Broken-Image Policy) */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% 50%, #2a1d54 0%, #19133a 58%, #0e0b24 100%)',
          }}
        />

        {/* Custom Printed MLP Neoprene Playmat Surface Artwork */}
        <img
          src={mlpPlaymatImg}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-80"
        />

        {/* Subtle Velvet Readability Vignette & Opposing Half Tints */}
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            background:
              'linear-gradient(180deg, rgba(44, 15, 58, 0.34) 0%, rgba(16, 13, 42, 0.24) 44%, rgba(251, 191, 36, 0.06) 50%, rgba(16, 15, 48, 0.24) 56%, rgba(18, 22, 62, 0.34) 100%)',
          }}
        />

        {/* Active-Player Half Soft Illumination */}
        <div
          className={`absolute inset-x-0 top-0 h-1/2 transition-opacity duration-300 ${
            !isMyTurnToAct ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(ellipse at 50% 20%, rgba(244, 114, 182, 0.16) 0%, transparent 68%)',
          }}
        />
        <div
          className={`absolute inset-x-0 bottom-0 h-1/2 transition-opacity duration-300 ${
            isMyTurnToAct ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(ellipse at 50% 82%, rgba(251, 191, 36, 0.14) 0%, rgba(56, 189, 248, 0.08) 38%, transparent 70%)',
          }}
        />

        {/* Contact Phase Center Clash Subtle Warmth */}
        {isContactPhase && (
          <div
            className="absolute inset-x-0 top-1/2 h-40 -translate-y-1/2"
            style={{
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(251, 191, 36, 0.16) 0%, transparent 72%)',
            }}
          />
        )}

        {/* Silkscreened Neoprene Stitched Rim & Printed Gold Perimeter Hairline */}
        <div className="absolute inset-1.5 rounded-[18px] border border-dashed border-amber-200/30" />
        <div className="absolute inset-3 rounded-[14px] border border-amber-200/18" />

        {/* Subtle Equestrian 4-Corner Filigree Notches */}
        <svg
          className="absolute left-3.5 top-3.5 h-7 w-7 text-amber-200/55"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path d="M2 22V6C2 3.8 3.8 2 6 2H22" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M6 15V8C6 6.9 6.9 6 8 6H15" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
          <path d="M10 10L12.5 7.5L15 10L12.5 12.5Z" fill="currentColor" fillOpacity="0.7" />
        </svg>
        <svg
          className="absolute right-3.5 top-3.5 h-7 w-7 -scale-x-100 text-amber-200/55"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path d="M2 22V6C2 3.8 3.8 2 6 2H22" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M6 15V8C6 6.9 6.9 6 8 6H15" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
          <path d="M10 10L12.5 7.5L15 10L12.5 12.5Z" fill="currentColor" fillOpacity="0.7" />
        </svg>
        <svg
          className="absolute bottom-3.5 left-3.5 h-7 w-7 -scale-y-100 text-amber-200/55"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path d="M2 22V6C2 3.8 3.8 2 6 2H22" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M6 15V8C6 6.9 6.9 6 8 6H15" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
          <path d="M10 10L12.5 7.5L15 10L12.5 12.5Z" fill="currentColor" fillOpacity="0.7" />
        </svg>
        <svg
          className="absolute bottom-3.5 right-3.5 h-7 w-7 scale-x-[-1] scale-y-[-1] text-amber-200/55"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path d="M2 22V6C2 3.8 3.8 2 6 2H22" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M6 15V8C6 6.9 6.9 6 8 6H15" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
          <path d="M10 10L12.5 7.5L15 10L12.5 12.5Z" fill="currentColor" fillOpacity="0.7" />
        </svg>
      </div>
    );
  }
);

PlaymatBackdropLayer.displayName = 'PlaymatBackdropLayer';

interface PrintedSlotEmblemProps {
  tone?: 'player' | 'opponent' | 'gold';
  size?: 'sm' | 'md';
}

/**
 * Minimal silkscreened Equestrian 6-point harmony star printed inside empty card slots on the physical playmat.
 */
export const PrintedSlotEmblem: React.FC<PrintedSlotEmblemProps> = ({
  tone = 'player',
  size = 'md',
}) => {
  const colorClass =
    tone === 'opponent'
      ? 'text-rose-200/30'
      : tone === 'gold'
        ? 'text-amber-200/40'
        : 'text-sky-200/32';
  const dim = size === 'sm' ? 'h-5 w-5' : 'h-7 w-7';

  return (
    <svg
      className={`${dim} ${colorClass} pointer-events-none shrink-0`}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="14" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
      <path
        d="M18 5L20.8 14.2L30 18L20.8 21.8L18 31L15.2 21.8L6 18L15.2 14.2L18 5Z"
        stroke="currentColor"
        strokeWidth="1.25"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle cx="18" cy="18" r="2.2" fill="currentColor" />
    </svg>
  );
};

interface PlaymatHorizonDividerProps {
  isContactPhase: boolean;
}

/**
 * Printed horizontal Harmony Horizon line visually separating Opponent's half from Player's half.
 */
export const PlaymatHorizonDivider: React.FC<PlaymatHorizonDividerProps> = ({ isContactPhase }) => (
  <div className="pointer-events-none relative flex items-center justify-center py-0.5" aria-hidden="true">
    <div
      className={`h-px flex-1 ${
        isContactPhase
          ? 'bg-gradient-to-r from-transparent via-amber-300/75 to-amber-200/90'
          : 'bg-gradient-to-r from-transparent via-rose-300/35 to-amber-200/55'
      }`}
    />
    <svg
      className={`mx-2 h-4 w-4 shrink-0 ${isContactPhase ? 'text-amber-300' : 'text-amber-200/70'}`}
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
        fill="currentColor"
        fillOpacity="0.85"
      />
    </svg>
    <div
      className={`h-px flex-1 ${
        isContactPhase
          ? 'bg-gradient-to-l from-transparent via-amber-300/75 to-amber-200/90'
          : 'bg-gradient-to-l from-transparent via-sky-300/35 to-amber-200/55'
      }`}
    />
  </div>
);
