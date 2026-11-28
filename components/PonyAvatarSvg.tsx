import React, { useId } from 'react';
import { getSkinSpec } from '../data/cosmetics/cosmeticCatalog';
import { PonyAvatar, PonySkinId } from '../types/rpg';
import {
  BackCapeLayer,
  FrontCapeLayer,
  HeadwearAccessoryLayer,
  LegwearOrnamentLayer,
  NeckwearLayer,
  OutfitLayer,
  WingAndManeOrnamentLayer,
} from './cosmetics/CosmeticVectorLayers';
import {
  ManeBackCosmeticLayer,
  ManeFrontCosmeticLayer,
  TailCosmeticLayer,
} from './cosmetics/ManeSixHairLayers';

const BUILTIN_SKIN_GRADIENT_IDS = new Set([
  'classic',
  'meadow_blossom',
  'sonic_prism',
  'everfree_nebula',
  'crystal_heart',
  'carousel_silk',
  'frost_aurora',
  'wonderbolt_supersonic',
  'eclipse_astral',
  'solar_sovereign',
  'harmony_ascendant',
]);

interface PonyAvatarSvgProps {
  avatar: Pick<
    PonyAvatar,
    | 'ponyType'
    | 'coatColor'
    | 'maneColor'
    | 'maneAccentColor'
    | 'maneStyle'
    | 'tailStyle'
    | 'eyeColor'
    | 'freckles'
    | 'blush'
    | 'marking'
    | 'cutieMark'
    | 'accessory'
    | 'outfit'
    | 'cape'
    | 'neckwear'
    | 'ornament'
    | 'mane'
    | 'tail'
    | 'skin'
  >;
  size?: number;
  className?: string;
}

export const PonyAvatarSvg: React.FC<PonyAvatarSvgProps> = ({ avatar, size = 140, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const bgGlowId = `ponyBgGlow-${uid}`;
  const skinCoatId = `ponySkinCoat-${uid}`;
  const skinHaloId = `ponySkinHalo-${uid}`;

  const skin: PonySkinId = avatar.skin ?? 'classic';
  const customSkinSpec = skin !== 'classic' && !BUILTIN_SKIN_GRADIENT_IDS.has(skin) ? getSkinSpec(skin) : undefined;
  const isCustomSkin = skin !== 'classic' && !BUILTIN_SKIN_GRADIENT_IDS.has(skin);
  const cape = avatar.cape ?? 'none';
  const neckwear = avatar.neckwear ?? 'none';
  const ornament = avatar.ornament ?? 'none';
  const equippedMane = avatar.mane ?? 'none';
  const equippedTail = avatar.tail ?? 'none';
  const hasHorn = avatar.ponyType === 'Unicorn' || avatar.ponyType === 'Alicorn';
  const hasWings = avatar.ponyType === 'Pegasus' || avatar.ponyType === 'Alicorn';

  const getCoatFill = () => {
    if (skin === 'classic') return avatar.coatColor;
    return `url(#${skinCoatId})`;
  };

  const coatOutline =
    skin === 'solar_sovereign'
      ? '#92400e'
      : skin === 'eclipse_astral'
        ? '#818cf8'
        : skin === 'crystal_heart'
          ? '#0284c7'
          : skin === 'harmony_ascendant'
            ? '#a21caf'
            : skin === 'carousel_silk'
              ? '#7e22ce'
              : skin === 'frost_aurora'
                ? '#0369a1'
                : skin === 'wonderbolt_supersonic'
                  ? '#1e3a8a'
                  : '#1e1b4b';

  const coatFill = getCoatFill();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 180 180"
      className={className}
      aria-label="Pony Character Portrait"
    >
      <defs>
        <radialGradient id={bgGlowId} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor={avatar.maneAccentColor} stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
        </radialGradient>

        {skin === 'meadow_blossom' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={avatar.coatColor} />
              <stop offset="55%" stopColor="#bbf7d0" />
              <stop offset="100%" stopColor="#fbcfe8" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.34" />
              <stop offset="65%" stopColor="#f472b6" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'sonic_prism' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="50%" stopColor={avatar.coatColor} />
              <stop offset="100%" stopColor="#fef08a" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
              <stop offset="70%" stopColor="#facc15" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'everfree_nebula' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="50%" stopColor={avatar.coatColor} />
              <stop offset="100%" stopColor="#c084fc" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
              <stop offset="65%" stopColor="#7c3aed" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'crystal_heart' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="50%" stopColor={avatar.coatColor} />
              <stop offset="100%" stopColor="#f5d0fe" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.4" />
              <stop offset="70%" stopColor="#f0abfc" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'carousel_silk' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="50%" stopColor="#f5d0fe" />
              <stop offset="100%" stopColor="#ddd6fe" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f5d0fe" stopOpacity="0.44" />
              <stop offset="65%" stopColor="#a855f7" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'frost_aurora' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="55%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#a7f3d0" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.38" />
              <stop offset="65%" stopColor="#34d399" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'wonderbolt_supersonic' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1d4ed8" />
              <stop offset="55%" stopColor={avatar.coatColor} />
              <stop offset="100%" stopColor="#facc15" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.4" />
              <stop offset="70%" stopColor="#facc15" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'eclipse_astral' && (
          <>
            <linearGradient id={skinCoatId} x1="15%" y1="0%" x2="85%" y2="100%">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="52%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#e0e7ff" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="48%" r="52%">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.46" />
              <stop offset="65%" stopColor="#1e1b4b" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'solar_sovereign' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="52%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="48%" r="52%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.48" />
              <stop offset="65%" stopColor="#f59e0b" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {skin === 'harmony_ascendant' && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fbcfe8" />
              <stop offset="35%" stopColor="#fef08a" />
              <stop offset="70%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#ddd6fe" />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#ec4899" stopOpacity="0.4" />
              <stop offset="55%" stopColor="#22d3ee" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}

        {/* Fallback coat & halo gradient for custom CMS-published skins */}
        {isCustomSkin && (
          <>
            <linearGradient id={skinCoatId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={customSkinSpec?.previewColor ?? avatar.coatColor} />
              <stop offset="52%" stopColor={avatar.coatColor} />
              <stop offset="100%" stopColor={customSkinSpec?.accentColor ?? avatar.maneAccentColor} />
            </linearGradient>
            <radialGradient id={skinHaloId} cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor={customSkinSpec?.previewColor ?? '#a855f7'} stopOpacity="0.38" />
              <stop offset="65%" stopColor={customSkinSpec?.accentColor ?? '#f59e0b'} stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0f0d22" stopOpacity="0" />
            </radialGradient>
          </>
        )}
      </defs>

      {/* Base Ambient Glow + Skin Aura */}
      <circle cx="90" cy="90" r="84" fill={skin === 'classic' ? `url(#${bgGlowId})` : `url(#${skinHaloId})`} />

      {/* Back-layer Skin Auras */}
      {skin === 'sonic_prism' && (
        <g opacity="0.72" fill="none" strokeLinecap="round">
          <path d="M18 134 Q68 88 158 34" stroke="#ef4444" strokeWidth="3.5" />
          <path d="M22 141 Q72 95 162 41" stroke="#facc15" strokeWidth="3.5" />
          <path d="M26 148 Q76 102 166 48" stroke="#38bdf8" strokeWidth="3.5" />
        </g>
      )}

      {skin === 'wonderbolt_supersonic' && (
        <g opacity="0.76" fill="none" strokeLinecap="round">
          <path d="M16 122 L70 96 L56 106 L150 62" stroke="#facc15" strokeWidth="2.8" />
          <path d="M24 134 L82 108 L156 76" stroke="#38bdf8" strokeWidth="2.2" />
        </g>
      )}

      {skin === 'frost_aurora' && (
        <g opacity="0.7">
          <path d="M22 50 Q70 16 146 42" fill="none" stroke="#67e8f9" strokeWidth="4" strokeLinecap="round" />
          <path d="M26 60 Q74 28 150 52" fill="none" stroke="#a7f3d0" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      )}

      {skin === 'solar_sovereign' && (
        <g opacity="0.8">
          <circle cx="90" cy="84" r="68" fill="none" stroke="#fde047" strokeWidth="2" strokeDasharray="6 4" />
          <circle cx="90" cy="84" r="58" fill="none" stroke="#f59e0b" strokeWidth="1.2" />
          <polygon points="90,8 94,20 86,20" fill="#fde047" />
          <polygon points="154,32 146,42 140,35" fill="#fde047" />
          <polygon points="26,32 40,35 34,42" fill="#fde047" />
          <polygon points="164,84 152,88 152,80" fill="#fde047" />
          <polygon points="16,84 28,80 28,88" fill="#fde047" />
        </g>
      )}

      {skin === 'eclipse_astral' && (
        <g opacity="0.88">
          <circle cx="90" cy="86" r="69" fill="none" stroke="#a5b4fc" strokeWidth="1.6" strokeDasharray="3 5" />
          <path d="M36 32 A14 14 0 1 0 50 48 A10.5 10.5 0 1 1 36 32 Z" fill="#e0e7ff" />
          <circle cx="145" cy="40" r="2.2" fill="#fde047" />
          <circle cx="155" cy="60" r="1.5" fill="#e0e7ff" />
          <circle cx="28" cy="70" r="1.8" fill="#fde047" />
        </g>
      )}

      {skin === 'harmony_ascendant' && (
        <g opacity="0.9">
          <circle cx="90" cy="88" r="71" fill="none" stroke="#f472b6" strokeWidth="1.8" strokeDasharray="10 6" />
          <circle cx="90" cy="88" r="62" fill="none" stroke="#22d3ee" strokeWidth="1.3" strokeDasharray="5 5" />
        </g>
      )}

      {/* Back Layer Capes & Ballgown Trains */}
      <BackCapeLayer cape={cape} outfit={avatar.outfit} />

      {/* Tail — Signature Tail Cosmetic (when equipped) or 5 Base Silhouettes */}
      {equippedTail !== 'none' ? (
        <TailCosmeticLayer tail={equippedTail} />
      ) : avatar.tailStyle === 'lightning' ? (
        <g>
          <path
            d="M49 110 L18 98 L30 115 L14 128 L46 124 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M44 114 L26 108 L34 118 L24 124" fill="none" stroke={avatar.maneAccentColor} strokeWidth="1.6" />
        </g>
      ) : avatar.tailStyle === 'fluffy' ? (
        <g>
          <path
            d="M50 108 C32 94 14 108 20 124 C12 136 26 150 38 144 C44 150 56 142 52 126 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2.4"
          />
          <circle cx="30" cy="126" r="5" fill={avatar.maneAccentColor} opacity="0.55" />
        </g>
      ) : avatar.tailStyle === 'curled' ? (
        <g>
          <path
            d="M50 108 C32 100 22 114 32 124 C18 130 22 148 38 146 C48 145 50 132 42 128 C50 124 52 116 50 108 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2.3"
          />
          <path d="M31 136 Q38 141 41 134" fill="none" stroke={avatar.maneAccentColor} strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : avatar.tailStyle === 'ribbon' ? (
        <g>
          <path
            d="M50 111 C32 112 22 132 18 148 C28 142 36 134 40 127 C37 137 33 147 36 154 C44 146 50 134 52 122 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2.2"
          />
          <polygon points="48,113 40,107 42,117" fill={avatar.maneAccentColor} />
          <polygon points="48,113 55,107 53,117" fill={avatar.maneAccentColor} />
          <circle cx="48" cy="113" r="2.2" fill="#ffffff" />
        </g>
      ) : (
        <g>
          <path
            d="M50 110 C28 106 20 128 32 146 C38 134 46 128 52 124 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2.4"
          />
          <path d="M44 117 Q32 124 33 139" fill="none" stroke={avatar.maneAccentColor} strokeWidth="1.8" strokeLinecap="round" />
        </g>
      )}

      {/* Back legs */}
      <rect x="54" y="122" width="12" height="34" rx="5" fill={coatFill} stroke={coatOutline} strokeWidth="2" />
      <rect x="96" y="122" width="12" height="34" rx="5" fill={coatFill} stroke={coatOutline} strokeWidth="2" />

      {/* Body */}
      <ellipse cx="82" cy="116" rx="34" ry="22" fill={coatFill} stroke={coatOutline} strokeWidth="2.2" />

      {/* Crystal Heart Facets Overlay */}
      {skin === 'crystal_heart' && (
        <g fill="#ffffff" opacity="0.28">
          <polygon points="72,96 88,104 78,120" />
          <polygon points="94,102 108,114 90,126" />
          <polygon points="104,54 120,62 110,74" />
        </g>
      )}

      {/* Dappled marking */}
      {avatar.marking === 'dappled' && (
        <g fill={avatar.maneAccentColor} opacity="0.4">
          <circle cx="72" cy="109" r="3" />
          <circle cx="80" cy="105" r="2.2" />
          <circle cx="65" cy="115" r="2.5" />
        </g>
      )}

      {/* Cutie Mark — 8 Bespoke Symbols */}
      <g transform="translate(64, 114)">
        {avatar.cutieMark === 'apple_crest' ? (
          <g>
            <circle cx="0" cy="1" r="5.5" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.2" />
            <path d="M0 -4 Q2 -8 5 -7 Q3 -4 0 -4 Z" fill="#22c55e" />
            <line x1="0" y1="-3" x2="0" y2="-7" stroke="#78350f" strokeWidth="1.3" />
          </g>
        ) : avatar.cutieMark === 'lightning_cloud' ? (
          <g>
            <path d="M-6 -2 A3.5 3.5 0 0 1 -1 -5 A3.5 3.5 0 0 1 5 -2 Z" fill="#f8fafc" stroke="#64748b" strokeWidth="0.9" />
            <path d="M-1 -2 L3 -2 L0 2 L3 2 L-2 8 L0 3 L-3 3 Z" fill="#facc15" stroke="#854d0e" strokeWidth="0.8" />
          </g>
        ) : avatar.cutieMark === 'crystal_gem' ? (
          <g>
            <polygon points="0,-7.5 6,0 0,7.5 -6,0" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.1" />
            <polygon points="0,-7.5 3,0 0,0 -3,0" fill="#bae6fd" opacity="0.7" />
          </g>
        ) : avatar.cutieMark === 'moon_crescent' ? (
          <g>
            <path d="M2 -6 A6 6 0 1 0 2 6 A4.5 4.5 0 1 1 2 -6 Z" fill="#fde047" stroke="#854d0e" strokeWidth="0.7" />
            <circle cx="4.5" cy="-3" r="1.2" fill="#e0e7ff" />
            <circle cx="5.5" cy="2" r="1" fill="#e0e7ff" />
          </g>
        ) : avatar.cutieMark === 'sunburst' ? (
          <g>
            <circle cx="0" cy="0" r="4.2" fill="#f59e0b" stroke="#92400e" strokeWidth="1" />
            <circle cx="0" cy="0" r="2.2" fill="#fef08a" />
            <path
              d="M0,-8 L1.2,-5 L-1.2,-5 Z M0,8 L1.2,5 L-1.2,5 Z M-8,0 L-5,1.2 L-5,-1.2 Z M8,0 L5,1.2 L5,-1.2 Z M-5.5,-5.5 L-3,-4 L-4,-3 Z M5.5,5.5 L3,4 L4,3 Z M5.5,-5.5 L4,-3 L3,-4 Z M-5.5,5.5 L-4,3 L-3,4 Z"
              fill="#fbbf24"
            />
          </g>
        ) : avatar.cutieMark === 'quill_scroll' ? (
          <g>
            <rect x="-5" y="-4" width="7" height="9" rx="1.5" fill="#fef3c7" stroke="#92400e" strokeWidth="1" />
            <line x1="-3.5" y1="-1" x2="0.5" y2="-1" stroke="#b45309" strokeWidth="0.9" />
            <line x1="-3.5" y1="1.5" x2="0.5" y2="1.5" stroke="#b45309" strokeWidth="0.9" />
            <path d="M0 4 L6 -6 Q8 -3 5 1 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="0.8" />
          </g>
        ) : avatar.cutieMark === 'butterfly_heart' ? (
          <g>
            <path d="M0 -1 C-3 -7 -8 -3 -5 2 C-3 5 0 6 0 6 C0 6 3 5 5 2 C8 -3 3 -7 0 -1 Z" fill="#f472b6" stroke="#be185d" strokeWidth="1" />
            <ellipse cx="0" cy="1.5" rx="1" ry="3.2" fill="#fde047" />
          </g>
        ) : (
          <g>
            <polygon
              points="0,-7.5 2,-2 7.5,-2 3,1.2 4.5,6.5 0,3.2 -4.5,6.5 -3,1.2 -7.5,-2 -2,-2"
              fill={avatar.maneAccentColor}
              stroke="#ffffff"
              strokeWidth="0.9"
            />
            <circle cx="0" cy="0" r="1.8" fill="#ffffff" />
            <circle cx="-6" cy="-5.5" r="1" fill="#fde047" />
            <circle cx="6" cy="-5.5" r="1" fill="#fde047" />
          </g>
        )}
      </g>

      {/* Front legs */}
      <rect x="64" y="126" width="12" height="32" rx="5" fill={coatFill} stroke={coatOutline} strokeWidth="2" />
      <rect x="104" y="126" width="12" height="32" rx="5" fill={coatFill} stroke={coatOutline} strokeWidth="2" />

      {avatar.marking === 'hoof_socks' && (
        <g fill={avatar.maneAccentColor} opacity="0.85">
          <rect x="54" y="146" width="12" height="10" rx="3" />
          <rect x="64" y="148" width="12" height="10" rx="3" />
          <rect x="96" y="146" width="12" height="10" rx="3" />
          <rect x="104" y="148" width="12" height="10" rx="3" />
        </g>
      )}

      {/* Hoofwear Ornaments */}
      <LegwearOrnamentLayer ornament={ornament} />

      {/* Dresses, Gowns, Casual Outfits & Armor Layer */}
      <OutfitLayer outfit={avatar.outfit} />

      {/* Shoulder Mantle & Front Cape Clasps Layer */}
      <FrontCapeLayer cape={cape} />

      {/* Wings (Pegasus / Alicorn) */}
      {hasWings && (
        <path
          d="M78 102 C62 78 38 82 44 102 C54 108 68 110 80 108 Z"
          fill={coatFill}
          stroke={coatOutline}
          strokeWidth="2"
        />
      )}

      {/* Wing Ornaments & Plumes */}
      <WingAndManeOrnamentLayer ornament={ornament} hasWings={hasWings} />

      {/* Neck & Head */}
      <path d="M98 76 L116 78 L112 110 L92 108 Z" fill={coatFill} stroke={coatOutline} strokeWidth="2" />

      {/* Neckwear Layer (Scarves, Gem Necklaces, Chokers & Collars) */}
      <NeckwearLayer neckwear={neckwear} />

      {/* Far-side / behind-head Mane Cosmetic depth layer */}
      {equippedMane !== 'none' && <ManeBackCosmeticLayer mane={equippedMane} />}

      <ellipse cx="114" cy="70" rx="25" ry="23" fill={coatFill} stroke={coatOutline} strokeWidth="2.2" />
      {/* Muzzle */}
      <ellipse cx="135" cy="75" rx="9" ry="7.5" fill={coatFill} stroke={coatOutline} strokeWidth="2" />
      <circle cx="138" cy="73" r="1.3" fill={coatOutline} />
      <path d="M132 79 Q136 82 140 79" fill="none" stroke={coatOutline} strokeWidth="1.5" strokeLinecap="round" />

      {/* Ear */}
      <path d="M95 53 L90 36 L106 47 Z" fill={coatFill} stroke={coatOutline} strokeWidth="2" />

      {/* Horn (Unicorn / Alicorn — drawn here for base styles, or emerging cleanly above bangs for signature manes) */}
      {hasHorn && equippedMane === 'none' && (
        <path d="M114 48 L124 22 L125 50 Z" fill={coatFill} stroke={coatOutline} strokeWidth="2" />
      )}

      {/* Face features */}
      <ellipse cx="119" cy="68" rx="6.5" ry="8" fill="#ffffff" stroke={coatOutline} strokeWidth="1.6" />
      <ellipse cx="120.5" cy="69" rx="4" ry="5.5" fill={avatar.eyeColor} />
      <circle cx="121" cy="69" r="2.2" fill="#0f172a" />
      <circle cx="122.5" cy="66.5" r="1.4" fill="#ffffff" />

      {avatar.blush && <ellipse cx="115" cy="79" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.45" />}
      {avatar.freckles && (
        <g fill="#92400e" opacity="0.6">
          <circle cx="123" cy="77" r="0.9" />
          <circle cx="126" cy="78.5" r="0.9" />
          <circle cx="125" cy="76" r="0.9" />
        </g>
      )}
      {avatar.marking === 'star_blaze' && (
        <polygon points="128,58 130,62 134,62 131,64 132,68 128,65 124,68 125,64 122,62 126,62" fill="#ffffff" opacity="0.85" />
      )}

      {/* Mane — Signature Mane Cosmetic (when equipped) or 6 Base Silhouettes */}
      {equippedMane !== 'none' ? (
        <g>
          <ManeFrontCosmeticLayer mane={equippedMane} />
          {/* Re-layer Unicorn/Alicorn horn cleanly emerging through the bangs */}
          {hasHorn && (
            <path d="M116 44 L124 22 L125 46 Z" fill={coatFill} stroke={coatOutline} strokeWidth="2" strokeLinejoin="round" />
          )}
        </g>
      ) : avatar.maneStyle === 'spiky' ? (
        <path
          d="M90 54 L80 42 L95 45 L103 33 L113 44 L132 42 L122 56 L104 60 L98 92 L85 84 Z"
          fill={avatar.maneColor}
          stroke={avatar.maneAccentColor}
          strokeWidth="2"
        />
      ) : avatar.maneStyle === 'curled' ? (
        <g>
          <path
            d="M92 52 C86 38 110 34 122 46 C134 46 136 58 126 60 C114 55 104 56 102 68 C100 84 96 96 86 94 C82 82 84 64 92 52 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2"
          />
          <circle cx="94" cy="86" r="5" fill={avatar.maneColor} stroke={avatar.maneAccentColor} strokeWidth="1.6" />
        </g>
      ) : avatar.maneStyle === 'royal' ? (
        <g>
          <path
            d="M84 56 C78 32 114 30 128 48 C134 54 126 62 114 57 C104 54 102 72 98 98 C86 104 74 90 84 56 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2.4"
          />
          <path d="M90 50 Q106 42 120 50" fill="none" stroke={avatar.maneAccentColor} strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ) : avatar.maneStyle === 'flowing' ? (
        <g>
          <path
            d="M90 52 C88 36 116 34 130 49 C134 56 122 60 112 56 C104 58 101 86 92 108 C80 105 74 94 78 76 C82 64 85 58 90 52 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2"
          />
          <path d="M96 58 Q88 80 86 101" fill="none" stroke={avatar.maneAccentColor} strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ) : avatar.maneStyle === 'braided' ? (
        <g>
          <path
            d="M92 52 C92 38 116 38 126 50 C122 56 110 56 104 54 L100 94 L89 92 L92 52 Z"
            fill={avatar.maneColor}
            stroke={avatar.maneAccentColor}
            strokeWidth="2"
          />
          <path
            d="M93 60 L100 66 M100 60 L93 66 M92 71 L99 77 M99 71 L92 77 M91 82 L98 88"
            stroke={avatar.maneAccentColor}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect x="88" y="89" width="12" height="4" rx="2" fill={avatar.maneAccentColor} />
        </g>
      ) : (
        <path
          d="M92 54 C92 40 114 39 124 51 C119 56 111 56 104 55 C100 63 100 76 96 86 C88 82 88 68 92 54 Z"
          fill={avatar.maneColor}
          stroke={avatar.maneAccentColor}
          strokeWidth="2"
        />
      )}

      {/* Accessories, Hats, Tiaras & Mane Ornaments */}
      <HeadwearAccessoryLayer accessory={avatar.accessory} ornament={ornament} hasHorn={hasHorn} />

      {/* Foreground Skin Motes / Gems */}
      {skin === 'meadow_blossom' && (
        <g>
          <ellipse cx="32" cy="54" rx="4" ry="2.2" transform="rotate(-25 32 54)" fill="#f472b6" />
          <ellipse cx="148" cy="116" rx="3.5" ry="2" transform="rotate(30 148 116)" fill="#fbcfe8" />
          <circle cx="146" cy="44" r="2.5" fill="#34d399" />
        </g>
      )}

      {skin === 'everfree_nebula' && (
        <g>
          <circle cx="34" cy="46" r="2.4" fill="#34d399" />
          <circle cx="148" cy="112" r="2.6" fill="#c084fc" />
          <circle cx="28" cy="96" r="1.8" fill="#a7f3d0" />
          <circle cx="152" cy="46" r="2" fill="#34d399" />
        </g>
      )}

      {skin === 'crystal_heart' && (
        <g>
          <polygon points="34,46 38,52 34,58 30,52" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1" />
          <polygon points="148,108 152,114 148,120 144,114" fill="#f5d0fe" stroke="#a855f7" strokeWidth="1" />
        </g>
      )}

      {skin === 'carousel_silk' && (
        <g>
          <polygon points="32,48 36,52 32,56 28,52" fill="#ffffff" stroke="#a855f7" strokeWidth="1" />
          <polygon points="148,46 151,50 148,54 145,50" fill="#f5d0fe" stroke="#7e22ce" strokeWidth="0.9" />
          <circle cx="146" cy="122" r="2" fill="#e9d5ff" />
        </g>
      )}

      {skin === 'frost_aurora' && (
        <g stroke="#e0f2fe" strokeWidth="1.2">
          <path d="M32 42 L32 52 M27 47 L37 47" />
          <path d="M148 106 L148 116 M143 111 L153 111" />
        </g>
      )}

      {skin === 'harmony_ascendant' && (
        <g>
          <circle cx="34" cy="48" r="3" fill="#ec4899" stroke="#ffffff" strokeWidth="1" />
          <circle cx="148" cy="48" r="3" fill="#38bdf8" stroke="#ffffff" strokeWidth="1" />
          <circle cx="24" cy="92" r="3" fill="#a855f7" stroke="#ffffff" strokeWidth="1" />
          <circle cx="156" cy="92" r="3" fill="#facc15" stroke="#ffffff" strokeWidth="1" />
          <circle cx="42" cy="144" r="3" fill="#22c55e" stroke="#ffffff" strokeWidth="1" />
          <circle cx="138" cy="144" r="3" fill="#f97316" stroke="#ffffff" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
};
