import React, { useEffect, useState } from 'react';
import {
  DEFAULT_PLAYMAT_ID,
  getPlaymatSpec,
  type PlaymatSpec,
} from '../data/cosmetics/playmatCatalog';
import { subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';

interface MlpPlaymatSurfaceProps {
  isMyTurn: boolean;
  playerPlaymatId?: string | null;
  opponentPlaymatId?: string | null;
}

const ClassicDefaultHalfSurface: React.FC<{ side: 'opponent' | 'player' }> = ({ side }) => (
  <div className="absolute inset-0">
    {/* Woven lavender-orchid neoprene playmat gradient */}
    <div
      className="absolute inset-0"
      style={{
        background:
          side === 'opponent'
            ? 'linear-gradient(180deg, #5d3b75 0%, #714b8b 42%, #8f63a8 78%, #ad7cc2 100%)'
            : 'linear-gradient(180deg, #b989cb 0%, #cf9fd8 28%, #d9b2e0 64%, #cea0d6 100%)',
      }}
    />

    {/* Subtle physical woven neoprene / soft felt micro-grain texture */}
    <svg className="absolute inset-0 h-full w-full opacity-[0.22] mix-blend-overlay" preserveAspectRatio="none">
      <defs>
        <pattern id={`mlp-mat-weave-${side}`} width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 4 H8 M4 0 V8" stroke="#ffffff" strokeWidth="0.55" strokeOpacity="0.45" />
          <path d="M0 0 L8 8 M8 0 L0 8" stroke="#4a1d5c" strokeWidth="0.4" strokeOpacity="0.28" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#mlp-mat-weave-${side})`} />
    </svg>

    {/* Soft mottled watercolor sheen matching physical MLP playmat fabric */}
    <div
      className="absolute inset-0"
      style={{
        background:
          side === 'opponent'
            ? 'radial-gradient(ellipse 68% 58% at 50% 24%, rgba(58, 24, 82, 0.28) 0%, transparent 70%), radial-gradient(ellipse 62% 48% at 22% 84%, rgba(255, 240, 255, 0.16) 0%, transparent 66%)'
            : 'radial-gradient(ellipse 68% 56% at 18% 58%, rgba(255, 245, 255, 0.34) 0%, transparent 65%), radial-gradient(ellipse 62% 58% at 84% 66%, rgba(255, 238, 252, 0.32) 0%, transparent 64%)',
      }}
    />

    {/* Decorative Equestria ribbon flourishes & Harmony stars */}
    <svg
      viewBox="0 0 1200 440"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 h-full w-full opacity-[0.26]"
      fill="none"
    >
      {side === 'opponent' ? (
        <>
          <path d="M -40 280 C 130 350, 240 160, 430 90" stroke="#f8e8ff" strokeWidth="9" strokeLinecap="round" strokeOpacity="0.28" />
          <path d="M 1240 280 C 1070 350, 960 160, 770 90" stroke="#f8e8ff" strokeWidth="9" strokeLinecap="round" strokeOpacity="0.28" />
          <g fill="#ffffff" fillOpacity="0.24">
            <path d="M 96 290 L 101 302 L 113 307 L 101 312 L 96 324 L 91 312 L 79 307 L 91 302 Z" />
            <path d="M 1104 290 L 1109 302 L 1121 307 L 1109 312 L 1104 324 L 1099 312 L 1087 307 L 1099 302 Z" />
          </g>
        </>
      ) : (
        <>
          <path d="M -40 245 C 120 155, 220 345, 420 405" stroke="#ffffff" strokeWidth="12" strokeLinecap="round" strokeOpacity="0.45" />
          <path d="M -20 290 C 140 205, 250 375, 460 430" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeOpacity="0.5" />
          <path d="M 1240 245 C 1080 155, 980 345, 780 405" stroke="#ffffff" strokeWidth="12" strokeLinecap="round" strokeOpacity="0.45" />
          <path d="M 1220 290 C 1060 205, 950 375, 740 430" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeOpacity="0.5" />
          <g fill="#ffffff" fillOpacity="0.22">
            <path d="M 132 54 L 142 86 L 174 78 L 150 100 L 174 122 L 142 114 L 132 146 L 122 114 L 90 122 L 114 100 L 90 78 L 122 86 Z" />
            <path d="M 1068 54 L 1078 86 L 1110 78 L 1086 100 L 1110 122 L 1078 114 L 1068 146 L 1058 114 L 1026 122 L 1050 100 L 1026 78 L 1058 86 Z" />
          </g>
          <g fill="#ffffff" fillOpacity="0.34">
            <path d="M 188 158 L 192 166 L 200 170 L 192 174 L 188 182 L 184 174 L 176 170 L 184 166 Z" />
            <path d="M 1012 158 L 1016 166 L 1024 170 L 1016 174 L 1012 182 L 1008 174 L 1000 170 L 1008 166 Z" />
          </g>
        </>
      )}
    </svg>
  </div>
);

const ThemedArtworkHalfSurface: React.FC<{ spec: PlaymatSpec; side: 'opponent' | 'player' }> = ({
  spec,
  side,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [spec.artworkUrl]);

  if (!spec.artworkUrl || imgFailed) {
    return (
      <div className="absolute inset-0" style={{ background: spec.fallbackGradient }}>
        <ClassicDefaultHalfSurface side={side} />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: spec.fallbackGradient }}>
      <img
        src={spec.artworkUrl}
        alt=""
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{ objectPosition: spec.objectPosition || '50% 50%' }}
        className={`h-full w-full object-cover select-none ${side === 'opponent' ? 'rotate-180' : ''}`}
      />
      {/* Calibrated contrast scrim so live cards, labels, and controls remain effortless to read over illustrated artwork */}
      <div
        className="absolute inset-0"
        style={{
          background:
            side === 'opponent'
              ? `linear-gradient(180deg, rgba(16, 10, 34, 0.42) 0%, ${spec.surfaceOverlayTint} 55%, rgba(18, 12, 38, 0.34) 100%)`
              : `linear-gradient(180deg, rgba(16, 10, 34, 0.24) 0%, ${spec.surfaceOverlayTint} 50%, rgba(14, 10, 32, 0.36) 100%)`,
        }}
      />
    </div>
  );
};

/**
 * Pure presentation layer rendering each player's individually selected playmat on their own
 * side of the existing battlefield (top half = opponent's playmat, bottom half = player's playmat).
 * Preserves the exact woven lavender-orchid classic surface as the universal default fallback.
 * Contains zero gameplay or layout logic.
 */
export const MlpPlaymatSurface: React.FC<MlpPlaymatSurfaceProps> = ({
  isMyTurn,
  playerPlaymatId,
  opponentPlaymatId,
}) => {
  const [cmsTick, setCmsTick] = useState(0);
  useEffect(() => subscribeCmsRuntime(() => setCmsTick((t) => t + 1)), []);
  void cmsTick;
  const mySpec = getPlaymatSpec(playerPlaymatId ?? DEFAULT_PLAYMAT_ID);
  const oppSpec = getPlaymatSpec(opponentPlaymatId ?? DEFAULT_PLAYMAT_ID);
  const isMyClassic = !mySpec.artworkUrl;
  const isOppClassic = !oppSpec.artworkUrl;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[20px]"
      aria-hidden="true"
      data-player-playmat-id={mySpec.id}
      data-opponent-playmat-id={oppSpec.id}
    >
      {/* Top Half — Opponent's Individual Playmat Surface */}
      <div
        className="absolute inset-x-0 top-0 h-[43%] overflow-hidden"
        data-playmat-zone="opponent"
        data-playmat-id={oppSpec.id}
      >
        {isOppClassic ? (
          <ClassicDefaultHalfSurface side="opponent" />
        ) : (
          <ThemedArtworkHalfSurface spec={oppSpec} side="opponent" />
        )}
      </div>

      {/* Bottom Half — Local Player's Individual Playmat Surface */}
      <div
        className="absolute inset-x-0 bottom-0 top-[43%] overflow-hidden"
        data-playmat-zone="player"
        data-playmat-id={mySpec.id}
      >
        {isMyClassic ? (
          <ClassicDefaultHalfSurface side="player" />
        ) : (
          <ThemedArtworkHalfSurface spec={mySpec} side="player" />
        )}
      </div>

      {/* Subtle dual-playmat tabletop horizon seam between Rival's mat and Player's mat */}
      <div
        className="absolute inset-x-0 top-[43%] -translate-y-1/2 h-[3px]"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.48) 22%, rgba(254,240,138,0.52) 50%, rgba(255,255,255,0.48) 78%, rgba(255,255,255,0.12) 100%)',
          boxShadow: '0 0 10px rgba(15, 8, 30, 0.55)',
        }}
      />

      {/* Active-turn gentle edge luminescence on the player's own playmat edge */}
      {isMyTurn && (
        <div
          className="absolute inset-x-0 bottom-0 h-[57%]"
          style={{
            background:
              'radial-gradient(ellipse 85% 42% at 50% 100%, rgba(254, 240, 138, 0.22) 0%, transparent 72%)',
          }}
        />
      )}

      {/* Physical playmat stitched double trim & delicate corner brackets */}
      <div className="absolute inset-1.5 rounded-[16px] border border-white/45 shadow-[inset_0_0_24px_rgba(32,12,56,0.28)]" />
      <div className="absolute inset-2.5 rounded-[13px] border border-dashed border-white/25" />

      {/* Ornamental playmat corner flourishes */}
      <svg className="absolute left-3 top-3 h-5 w-5 text-white/75" viewBox="0 0 24 24" fill="none">
        <path d="M2 18V5a3 3 0 0 1 3-3h13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="7" cy="7" r="1.6" fill="currentColor" />
      </svg>
      <svg className="absolute right-3 top-3 h-5 w-5 text-white/75" viewBox="0 0 24 24" fill="none">
        <path d="M22 18V5a3 3 0 0 0-3-3H6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="17" cy="7" r="1.6" fill="currentColor" />
      </svg>
      <svg className="absolute bottom-3 left-3 h-5 w-5 text-white/80" viewBox="0 0 24 24" fill="none">
        <path d="M2 6v13a3 3 0 0 0 3 3h13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="7" cy="17" r="1.6" fill="currentColor" />
      </svg>
      <svg className="absolute bottom-3 right-3 h-5 w-5 text-white/80" viewBox="0 0 24 24" fill="none">
        <path d="M22 6v13a3 3 0 0 1-3 3H6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="17" cy="17" r="1.6" fill="currentColor" />
      </svg>
    </div>
  );
};

/**
 * Authentic Kayou MLP Playmat top & bottom symmetrical scrollwork filigree
 * printed inside the Adventure Area slots and Retirement Area slot.
 */
export const PlaymatSlotFiligree: React.FC<{ isOpponent?: boolean }> = ({ isOpponent = false }) => (
  <>
    <svg
      aria-hidden="true"
      viewBox="0 0 120 14"
      className={`pointer-events-none absolute inset-x-1.5 top-0.5 h-2.5 w-[calc(100%-0.75rem)] ${
        isOpponent ? 'text-fuchsia-100/80' : 'text-white/90'
      }`}
      fill="none"
    >
      <path
        d="M12 7 C 28 7, 36 2, 48 6 C 53 8, 56 5, 60 3 C 64 5, 67 8, 72 6 C 84 2, 92 7, 108 7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="7.5" r="1.8" fill="currentColor" />
      <circle cx="36" cy="7.5" r="1.1" fill="currentColor" opacity="0.75" />
      <circle cx="84" cy="7.5" r="1.1" fill="currentColor" opacity="0.75" />
    </svg>
    <svg
      aria-hidden="true"
      viewBox="0 0 120 14"
      className={`pointer-events-none absolute inset-x-1.5 bottom-0.5 h-2.5 w-[calc(100%-0.75rem)] rotate-180 ${
        isOpponent ? 'text-fuchsia-100/80' : 'text-white/90'
      }`}
      fill="none"
    >
      <path
        d="M12 7 C 28 7, 36 2, 48 6 C 53 8, 56 5, 60 3 C 64 5, 67 8, 72 6 C 84 2, 92 7, 108 7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="7.5" r="1.8" fill="currentColor" />
    </svg>
  </>
);

interface PlaymatPhaseChevronTrackProps {
  currentPhase: string;
}

const PHYSICAL_MAT_PHASES = [
  { key: 'START', num: '1', label: 'Starting Phase', hint: 'Untap · Draw 1 · Scene' },
  { key: 'MAIN', num: '2', label: 'Main Phase', hint: 'Play Cards · Abilities' },
  { key: 'CONTACT', num: '3', label: 'Contact Phase', hint: 'Clash · Promote/Intervene' },
  { key: 'END', num: '4', label: 'End Phase', hint: 'Discard to 10' },
] as const;

/**
 * Signature 4-step interlocking lavender-plum chevron phase strip modeled directly
 * after the bottom margin of the physical My Little Pony TCG playmat.
 */
export const PlaymatPhaseChevronTrack: React.FC<PlaymatPhaseChevronTrackProps> = ({ currentPhase }) => (
  <div
    className="grid grid-cols-4 gap-1 sm:gap-0.5"
    role="list"
    aria-label="Turn Phases"
  >
    {PHYSICAL_MAT_PHASES.map((step, idx) => {
      const isActive = currentPhase === step.key;
      const isMulligan = currentPhase === 'MULLIGAN';
      return (
        <div
          key={step.key}
          role="listitem"
          aria-current={isActive ? 'step' : undefined}
          className={`mlp-chevron-step relative flex min-h-[32px] items-center gap-1.5 px-2 py-1 transition-colors duration-200 sm:pl-3.5 sm:pr-3 ${
            idx === 0 ? 'mlp-chevron-first sm:pl-2.5' : ''
          } ${
            isActive
              ? 'bg-amber-300 text-[#2c1138] shadow-[0_2px_10px_rgba(251,191,36,0.45)]'
              : isMulligan
                ? 'bg-[#582d6b]/85 text-fuchsia-100/80'
                : 'bg-[#6c3c82]/88 text-white/90'
          }`}
        >
          <span
            className={`font-mono-num text-xs font-black leading-none sm:text-sm ${
              isActive ? 'text-[#4c1d5e]' : 'text-fuchsia-200/75'
            }`}
          >
            {step.num}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[10px] font-extrabold tracking-tight sm:text-[11px]">
              {step.label}
            </div>
            <div
              className={`hidden truncate text-[8.5px] font-medium xl:block ${
                isActive ? 'text-[#4a1e5c]/90' : 'text-fuchsia-100/75'
              }`}
            >
              {step.hint}
            </div>
          </div>
        </div>
      );
    })}
  </div>
);
