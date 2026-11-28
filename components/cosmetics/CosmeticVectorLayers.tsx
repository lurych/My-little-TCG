import React, { useEffect, useState } from 'react';
import { getCosmeticById, getSkinSpec } from '../../data/cosmetics/cosmeticCatalog';
import { getCmsCosmeticImageUrl } from '../../game/cmsRuntimeRegistry';
import type {
  AccessoryId,
  CapeId,
  ManeCosmeticId,
  NeckwearId,
  OrnamentId,
  OutfitId,
  TailCosmeticId,
} from '../../types/rpg';
import { ManeCosmeticThumbnail, TailCosmeticThumbnail } from './ManeSixHairLayers';

function getCustomCmsSpec(id: string | undefined, expectedSlot: string) {
  if (!id || id === 'none') return undefined;
  const spec = getCosmeticById(id);
  if (!spec || spec.slot !== expectedSlot) return undefined;
  return spec.silhouetteKey?.startsWith('cms-') ? spec : undefined;
}

interface SlotRenderProps {
  cape?: CapeId;
  outfit?: OutfitId;
  neckwear?: NeckwearId;
  ornament?: OrnamentId;
  accessory?: AccessoryId;
  hasWings?: boolean;
  hasHorn?: boolean;
}

/**
 * Layer 1 (Back-of-body): Long flowing capes & gown trains behind torso/tail/legs
 */
export const BackCapeLayer: React.FC<SlotRenderProps> = ({ cape = 'none', outfit = 'none' }) => {
  return (
    <g>
      {/* Back train accents for floor-length ballgowns */}
      {outfit === 'carousel_diamond_gown' && (
        <path d="M52 104 C36 108 26 128 32 146 L74 148 L72 114 Z" fill="#f8fafc" stroke="#8b5cf6" strokeWidth="1.6" />
      )}
      {outfit === 'gala_sovereign_gown' && (
        <path d="M50 104 C34 112 24 134 30 148 L72 148 L70 116 Z" fill="#4c1d95" stroke="#fcd34d" strokeWidth="1.6" />
      )}
      {outfit === 'crystal_empress_gown' && (
        <path d="M50 105 C35 110 26 130 32 146 L72 146 L70 116 Z" fill="#fbcfe8" stroke="#38bdf8" strokeWidth="1.5" />
      )}
      {outfit === 'cosmic_alicorn_gown' && (
        <g>
          <path d="M48 102 C30 110 20 132 28 150 L76 148 L70 112 Z" fill="#1e1b4b" stroke="#f472b6" strokeWidth="1.8" />
          <circle cx="42" cy="136" r="1.4" fill="#fde047" />
          <circle cx="54" cy="126" r="1.1" fill="#38bdf8" />
        </g>
      )}

      {/* Back portion of dedicated Cape slot */}
      {cape === 'royal_velvet_train' && (
        <g>
          <path d="M96 95 C70 92 38 102 22 144 L64 148 C76 132 88 118 98 106 Z" fill="#581c87" stroke="#fbbf24" strokeWidth="1.8" />
          <path d="M26 141 L62 145" stroke="#fef08a" strokeWidth="2.2" strokeDasharray="3 2" />
        </g>
      )}
      {cape === 'nightmare_bat_cape' && (
        <path
          d="M96 96 C66 90 36 98 20 124 L34 132 L44 122 L56 136 L68 122 L84 130 Z"
          fill="#3b0764"
          stroke="#fb923c"
          strokeWidth="1.6"
        />
      )}
      {cape === 'aurora_ice_veil' && (
        <path
          d="M96 96 C66 92 38 104 26 138 L66 136 C78 122 88 112 96 105 Z"
          fill="#7dd3fc"
          fillOpacity="0.48"
          stroke="#e0f2fe"
          strokeWidth="1.4"
        />
      )}
      {cape === 'prism_rainbow_shawl' && (
        <g opacity="0.92">
          <path d="M94 97 Q60 94 26 122 L30 127 Q62 102 96 103 Z" fill="#ec4899" />
          <path d="M94 101 Q60 99 28 127 L32 132 Q64 107 96 107 Z" fill="#facc15" />
          <path d="M94 105 Q62 104 31 132 L36 137 Q66 112 96 111 Z" fill="#38bdf8" />
        </g>
      )}
      {cape === 'moonlit_potion_cloak' && (
        <path d="M98 94 C72 86 44 96 30 132 L68 134 C82 120 92 110 98 104 Z" fill="#0f766e" stroke="#a7f3d0" strokeWidth="1.5" />
      )}
      {(() => {
        const customCape = getCustomCmsSpec(cape, 'cape');
        if (!customCape) return null;
        return (
          <path
            d="M98 94 C72 86 44 98 30 134 L70 136 C82 120 92 110 98 104 Z"
            fill={customCape.previewColor}
            stroke={customCape.secondaryColor}
            strokeWidth="1.8"
          />
        );
      })()}
    </g>
  );
};

/**
 * Layer 2 (Hooves / Lower Legs): Drawn over legs, under gowns
 */
export const LegwearOrnamentLayer: React.FC<SlotRenderProps> = ({ ornament = 'none' }) => {
  if (ornament === 'friendship_charm_cuff') {
    return (
      <g>
        <rect x="63" y="143" width="14" height="4.5" rx="2" fill="#ec4899" stroke="#ffffff" strokeWidth="0.9" />
        <circle cx="70" cy="149" r="2.2" fill="#fde047" stroke="#92400e" strokeWidth="0.8" />
        <rect x="103" y="143" width="14" height="4.5" rx="2" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.9" />
        <circle cx="110" cy="149" r="2.2" fill="#f472b6" stroke="#9d174d" strokeWidth="0.8" />
      </g>
    );
  }
  if (ornament === 'pearl_hoof_cuffs') {
    return (
      <g>
        {[64, 104].map((x) => (
          <g key={x}>
            <rect x={x - 1} y="143" width="14" height="5" rx="2.5" fill="#e2e8f0" stroke="#7c3aed" strokeWidth="0.9" />
            <circle cx={x + 3} cy="145.5" r="1.4" fill="#ffffff" />
            <circle cx={x + 6} cy="145.5" r="1.4" fill="#ffffff" />
            <circle cx={x + 9} cy="145.5" r="1.4" fill="#ffffff" />
          </g>
        ))}
      </g>
    );
  }
  if (ornament === 'aero_wing_guards') {
    return (
      <g>
        <rect x="63" y="140" width="14" height="8" rx="2" fill="#0284c7" stroke="#facc15" strokeWidth="1.1" />
        <rect x="103" y="140" width="14" height="8" rx="2" fill="#0284c7" stroke="#facc15" strokeWidth="1.1" />
      </g>
    );
  }
  if (ornament === 'zap_apple_tail_tie') {
    return (
      <g>
        <path d="M64 146 L76 146" stroke="#ef4444" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M104 146 L116 146" stroke="#fde047" strokeWidth="3.2" strokeLinecap="round" />
      </g>
    );
  }
  return null;
};

/**
 * Layer 3 (Body Torso): All Dresses, Gowns, Casual Outfits, Flightsuits & Legacy Outfits
 */
export const OutfitLayer: React.FC<SlotRenderProps> = ({ outfit = 'none' }) => {
  switch (outfit) {
    case 'none':
      return null;
    case 'saddlebag':
      return <rect x="74" y="102" width="18" height="16" rx="4" fill="#92400e" stroke="#f59e0b" strokeWidth="1.5" />;
    case 'wonderbolt_vest':
      return <path d="M88 97 L112 104 L106 124 L86 118 Z" fill="#0284c7" stroke="#facc15" strokeWidth="1.8" />;
    case 'gala_cape':
      return <path d="M54 102 C68 95 96 95 106 105 L96 128 L50 124 Z" fill="#7c3aed" stroke="#fde047" strokeWidth="1.5" />;
    case 'royal_regalia':
      return <path d="M90 98 L114 106 L104 122 L88 114 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.5" />;
    case 'floral_mantle':
      return (
        <g>
          <path d="M88 94 Q109 92 115 107 L99 116 Q88 106 88 94 Z" fill="#10b981" stroke="#a7f3d0" strokeWidth="1.4" />
          <circle cx="99" cy="101" r="2.6" fill="#f472b6" />
          <circle cx="107" cy="105" r="2.3" fill="#fde047" />
          <circle cx="94" cy="107" r="2.2" fill="#fbcfe8" />
        </g>
      );
    case 'adventure_cape':
      return (
        <g>
          <path d="M52 103 C66 94 98 94 108 103 L100 132 L44 126 Z" fill="#059669" stroke="#fde68a" strokeWidth="1.6" />
          <circle cx="102" cy="102" r="3" fill="#fbbf24" />
        </g>
      );
    case 'starlight_cloak':
      return (
        <g>
          <path d="M48 102 C65 92 98 94 109 103 L98 135 L39 128 Z" fill="#1e1b4b" stroke="#a5b4fc" strokeWidth="1.6" />
          <circle cx="70" cy="112" r="1.4" fill="#fde047" />
          <circle cx="82" cy="118" r="1.2" fill="#e0e7ff" />
          <circle cx="58" cy="120" r="1.5" fill="#fde047" />
        </g>
      );
    case 'champion_cape':
      return (
        <g>
          <path d="M44 100 C66 90 100 92 111 103 L100 137 L36 129 Z" fill="#b91c1c" stroke="#fbbf24" strokeWidth="2.2" />
          <path d="M50 124 L98 130" stroke="#fde047" strokeWidth="1.6" strokeDasharray="3 2" />
          <circle cx="104" cy="101" r="3.6" fill="#fbbf24" stroke="#78350f" strokeWidth="1" />
        </g>
      );

    // --- Dresses & Casual Wear ---
    case 'gingham_sundress':
      return (
        <g>
          <path d="M52 114 C64 98 96 96 112 106 L108 128 C88 134 62 134 46 130 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.6" />
          <path d="M62 108 L58 131 M74 104 L70 132 M86 104 L83 131 M98 106 L96 128" stroke="#e0f2fe" strokeWidth="1.4" opacity="0.65" />
          <path d="M86 102 L94 126" stroke="#fef08a" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="92" cy="114" r="3" fill="#facc15" stroke="#854d0e" strokeWidth="0.9" />
        </g>
      );
    case 'maypole_ribbon_gown':
      return (
        <g>
          <path d="M48 112 C62 96 98 96 113 106 L111 134 C86 142 56 142 44 134 Z" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.6" />
          <path d="M52 126 Q72 136 96 126" fill="none" stroke="#f472b6" strokeWidth="2.6" />
          <path d="M50 132 Q74 142 102 131" fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <path d="M90 100 L108 118 L94 128 Z" fill="#f472b6" stroke="#ffffff" strokeWidth="1" />
        </g>
      );
    case 'sapphire_bustle_gown':
      return (
        <g>
          <path d="M48 112 C62 96 98 96 113 106 L110 134 C86 142 58 142 45 133 Z" fill="#2563eb" stroke="#bae6fd" strokeWidth="1.7" />
          <path d="M49 124 Q60 116 70 128 Q82 118 95 129 Q104 120 110 128" fill="none" stroke="#e0f2fe" strokeWidth="2" />
          <polygon points="100,108 104,113 100,118 96,113" fill="#38bdf8" stroke="#ffffff" strokeWidth="1" />
        </g>
      );
    case 'carousel_diamond_gown':
      return (
        <g>
          <path d="M46 110 C60 95 99 95 114 106 L110 137 C84 145 55 144 43 135 Z" fill="#f8fafc" stroke="#8b5cf6" strokeWidth="1.8" />
          <path d="M46 130 Q74 142 108 132" fill="none" stroke="#a855f7" strokeWidth="2.2" />
          <polygon points="68,120 73,125 68,130 63,125" fill="#38bdf8" stroke="#1e40af" strokeWidth="0.9" />
          <polygon points="88,118 92,123 88,128 84,123" fill="#a855f7" stroke="#ffffff" strokeWidth="0.9" />
          <polygon points="103,108 107,112 103,116 99,112" fill="#38bdf8" />
        </g>
      );
    case 'celestia_solar_gown':
      return (
        <g>
          <path d="M48 110 C62 95 99 95 114 106 L110 136 C86 144 56 142 44 134 Z" fill="#fef08a" stroke="#d97706" strokeWidth="1.8" />
          <path d="M84 99 L112 108 L104 124 L84 114 Z" fill="#f59e0b" stroke="#92400e" strokeWidth="1.2" />
          <path d="M46 128 Q76 139 107 129" fill="none" stroke="#ec4899" strokeWidth="2.5" />
          <circle cx="96" cy="110" r="2.8" fill="#fef9c3" stroke="#b45309" strokeWidth="1" />
        </g>
      );
    case 'noble_gala_tailcoat':
      return (
        <g>
          <path d="M54 104 C68 96 98 96 112 106 L106 128 L52 124 Z" fill="#881337" stroke="#fbbf24" strokeWidth="1.7" />
          <path d="M90 100 L110 110 L102 124 Z" fill="#f8fafc" stroke="#9f1239" strokeWidth="1" />
          <circle cx="96" cy="112" r="1.5" fill="#fbbf24" />
          <circle cx="94" cy="118" r="1.5" fill="#fbbf24" />
        </g>
      );
    case 'gala_sovereign_gown':
      return (
        <g>
          <path d="M46 109 C62 94 100 95 114 106 L111 138 C85 147 54 146 42 135 Z" fill="#581c87" stroke="#fcd34d" strokeWidth="1.9" />
          <path d="M45 129 Q76 142 108 131" fill="none" stroke="#fbbf24" strokeWidth="2.4" />
          <path d="M84 99 L106 125" stroke="#fcd34d" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="66" cy="122" r="1.6" fill="#fef08a" />
          <circle cx="80" cy="129" r="1.4" fill="#fef08a" />
        </g>
      );
    case 'crystal_prism_dress':
      return (
        <g>
          <path d="M52 110 C64 96 98 96 112 106 L107 132 L47 129 Z" fill="#06b6d4" stroke="#e0f2fe" strokeWidth="1.6" />
          <polygon points="56,128 66,112 76,130" fill="#a5f3fc" opacity="0.6" />
          <polygon points="78,130 88,110 99,129" fill="#f5d0fe" opacity="0.6" />
        </g>
      );
    case 'crystal_empress_gown':
      return (
        <g>
          <path d="M46 108 C61 94 100 95 114 106 L110 137 C85 146 54 144 42 134 Z" fill="#f472b6" stroke="#e0f2fe" strokeWidth="1.8" />
          <polygon points="62,118 72,107 82,122 70,134" fill="#e0f2fe" opacity="0.45" />
          <polygon points="94,104 104,112 96,122 88,114" fill="#38bdf8" stroke="#ffffff" strokeWidth="1" />
        </g>
      );
    case 'wonderbolt_flightsuit':
      return (
        <g>
          <path d="M50 102 C65 94 98 94 113 105 L108 128 C90 134 64 134 50 126 Z" fill="#1e3a8a" stroke="#fde047" strokeWidth="1.8" />
          <path d="M58 115 L78 111 L70 121 L92 117" fill="none" stroke="#facc15" strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="101" cy="108" r="3" fill="#facc15" />
        </g>
      );
    case 'spitfire_dress_uniform':
      return (
        <g>
          <path d="M50 102 C65 94 98 94 114 106 L109 130 C88 136 62 135 49 127 Z" fill="#f8fafc" stroke="#f97316" strokeWidth="1.8" />
          <path d="M84 98 L108 124" stroke="#f97316" strokeWidth="3.8" strokeLinecap="round" />
          <rect x="87" y="96" width="12" height="5" rx="2" fill="#facc15" stroke="#92400e" strokeWidth="1" />
          <circle cx="99" cy="113" r="2.6" fill="#fde047" stroke="#b45309" strokeWidth="0.9" />
        </g>
      );
    case 'winter_fur_coat':
      return (
        <g>
          <path d="M52 104 C66 95 98 95 113 106 L108 131 C88 136 64 135 49 128 Z" fill="#be123c" stroke="#f8fafc" strokeWidth="2.2" />
          <path d="M86 96 Q102 94 114 106" fill="none" stroke="#f8fafc" strokeWidth="5.5" strokeLinecap="round" />
          <circle cx="96" cy="111" r="1.8" fill="#fde047" />
          <circle cx="94" cy="119" r="1.8" fill="#fde047" />
        </g>
      );
    case 'autumn_plaid_poncho':
      return (
        <g>
          <path d="M50 104 C66 94 98 95 114 106 L108 129 L46 125 Z" fill="#ea580c" stroke="#7c2d12" strokeWidth="1.7" />
          <path d="M62 100 L58 125 M78 98 L75 127 M94 100 L92 127" stroke="#fbbf24" strokeWidth="1.5" opacity="0.65" />
          <path d="M52 114 L106 117" stroke="#7c2d12" strokeWidth="1.6" opacity="0.7" />
        </g>
      );
    case 'spring_blossom_dress':
      return (
        <g>
          <path d="M50 112 C64 96 98 96 112 106 L108 132 C88 138 62 138 46 131 Z" fill="#6ee7b7" stroke="#059669" strokeWidth="1.5" />
          <path d="M47 128 Q57 137 68 128 Q79 138 90 128 Q100 137 109 128" fill="#f9a8d4" stroke="#db2777" strokeWidth="1" />
          <circle cx="94" cy="110" r="2.8" fill="#f472b6" />
        </g>
      );
    case 'summer_beach_sarong':
      return (
        <g>
          <path d="M52 110 C64 103 88 103 98 112 L94 134 L49 128 Z" fill="#fb7185" stroke="#14b8a6" strokeWidth="1.7" />
          <circle cx="66" cy="121" r="4" fill="#fef08a" opacity="0.75" />
          <circle cx="80" cy="118" r="3" fill="#2dd4bf" opacity="0.8" />
        </g>
      );
    case 'solstice_equinox_gown':
      return (
        <g>
          <path d="M46 109 C62 94 99 95 114 106 L110 138 C86 146 54 144 43 134 Z" fill="#10b981" stroke="#fde047" strokeWidth="1.8" />
          <path d="M46 124 Q74 136 109 124 L107 135 Q74 145 44 134 Z" fill="#38bdf8" opacity="0.75" />
          <circle cx="72" cy="116" r="2.5" fill="#f472b6" />
          <circle cx="92" cy="114" r="2.5" fill="#fde047" />
        </g>
      );
    case 'sugarcube_confetti_dress':
      return (
        <g>
          <path d="M49 112 C62 96 98 96 112 106 L109 134 C86 140 58 140 45 132 Z" fill="#f472b6" stroke="#ffffff" strokeWidth="1.8" />
          <path d="M48 124 Q78 134 109 124" fill="none" stroke="#fef08a" strokeWidth="2.5" />
          <circle cx="62" cy="119" r="1.8" fill="#22d3ee" />
          <circle cx="74" cy="125" r="1.8" fill="#fde047" />
          <circle cx="86" cy="117" r="1.8" fill="#a855f7" />
          <circle cx="98" cy="122" r="1.8" fill="#34d399" />
        </g>
      );
    case 'equestria_parade_regalia':
      return (
        <g>
          <path d="M48 106 C62 94 98 95 114 106 L110 135 C86 141 58 140 45 132 Z" fill="#e11d48" stroke="#fde047" strokeWidth="1.9" />
          <path d="M88 103 L106 110 M86 110 L104 117 M84 117 L102 124" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="62" cy="124" r="3" fill="#38bdf8" stroke="#ffffff" strokeWidth="1" />
        </g>
      );
    case 'zecora_botanist_tunic':
      return (
        <g>
          <path d="M54 104 C68 96 98 96 112 106 L106 128 L52 124 Z" fill="#047857" stroke="#a7f3d0" strokeWidth="1.6" />
          <path d="M88 99 L104 124" stroke="#78350f" strokeWidth="3.2" />
          <circle cx="93" cy="108" r="2.6" fill="#c084fc" stroke="#ffffff" strokeWidth="0.9" />
          <circle cx="99" cy="116" r="2.6" fill="#2dd4bf" stroke="#ffffff" strokeWidth="0.9" />
        </g>
      );
    case 'archmage_starlight_robes':
      return (
        <g>
          <path d="M46 105 C62 92 98 94 114 106 L110 137 C86 144 55 143 43 133 Z" fill="#312e81" stroke="#fde047" strokeWidth="1.9" />
          <polygon points="74,113 76,118 81,118 77,121 78,126 74,123 70,126 71,121 67,118 72,118" fill="#fde047" />
          <path d="M46 128 Q76 138 107 129" fill="none" stroke="#c084fc" strokeWidth="2.2" />
        </g>
      );
    case 'apple_denim_overalls':
      return (
        <g>
          <path d="M55 106 C68 100 94 100 107 108 L104 128 L54 124 Z" fill="#1d4ed8" stroke="#93c5fd" strokeWidth="1.5" />
          <path d="M90 101 L104 112" stroke="#1e40af" strokeWidth="3.5" />
          <rect x="68" y="109" width="12" height="10" rx="2" fill="#1e3a8a" stroke="#fbbf24" strokeWidth="1" />
          <circle cx="74" cy="114" r="2.6" fill="#ef4444" />
        </g>
      );
    case 'golden_delicious_gown':
      return (
        <g>
          <path d="M46 110 C62 95 98 95 114 106 L110 137 C86 145 55 144 43 134 Z" fill="#d97706" stroke="#fef08a" strokeWidth="1.8" />
          <path d="M58 118 Q74 134 96 120 L92 135 Q74 142 56 134 Z" fill="#fef3c7" stroke="#b91c1c" strokeWidth="1.2" />
          <circle cx="74" cy="126" r="3" fill="#dc2626" />
        </g>
      );
    case 'harmony_sixgem_gown':
      return (
        <g>
          <path d="M46 109 C62 94 99 95 114 106 L110 137 C86 145 55 144 43 134 Z" fill="#9333ea" stroke="#fde047" strokeWidth="1.8" />
          <circle cx="56" cy="127" r="2.2" fill="#ec4899" stroke="#ffffff" strokeWidth="0.7" />
          <circle cx="65" cy="130" r="2.2" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.7" />
          <circle cx="74" cy="131" r="2.2" fill="#facc15" stroke="#ffffff" strokeWidth="0.7" />
          <circle cx="83" cy="130" r="2.2" fill="#22c55e" stroke="#ffffff" strokeWidth="0.7" />
          <circle cx="92" cy="128" r="2.2" fill="#f97316" stroke="#ffffff" strokeWidth="0.7" />
          <circle cx="101" cy="125" r="2.2" fill="#a855f7" stroke="#ffffff" strokeWidth="0.7" />
        </g>
      );
    case 'cosmic_alicorn_gown':
      return (
        <g>
          <path d="M46 107 C62 93 100 94 114 106 L110 138 C84 147 54 145 42 134 Z" fill="#312e81" stroke="#f472b6" strokeWidth="2" />
          <path d="M46 126 Q76 139 108 128" fill="none" stroke="#22d3ee" strokeWidth="2.3" />
          <polygon points="88,104 94,112 88,120 82,112" fill="#fde047" stroke="#ffffff" strokeWidth="1" />
          <circle cx="64" cy="122" r="1.8" fill="#f472b6" />
          <circle cx="76" cy="128" r="1.6" fill="#e0e7ff" />
        </g>
      );
    default: {
      const customOutfit = getCustomCmsSpec(outfit, 'outfit');
      if (!customOutfit) return null;
      return (
        <g>
          <path
            d="M52 108 C66 96 98 96 112 108 L108 136 C84 144 58 142 46 132 Z"
            fill={customOutfit.previewColor}
            stroke={customOutfit.secondaryColor}
            strokeWidth="1.8"
          />
          <path d="M54 123 Q80 133 106 123" fill="none" stroke={customOutfit.secondaryColor} strokeWidth="2" />
          <polygon points="84,106 89,112 84,118 79,112" fill={customOutfit.secondaryColor} />
        </g>
      );
    }
  }
};

/**
 * Layer 4 (Shoulder / Clasp Front): Front drape & brooch of Cape slot
 */
export const FrontCapeLayer: React.FC<SlotRenderProps> = ({ cape = 'none' }) => {
  switch (cape) {
    case 'none':
    case 'royal_velvet_train':
    case 'aurora_ice_veil':
    case 'nightmare_bat_cape':
    case 'prism_rainbow_shawl':
    case 'moonlit_potion_cloak':
      if (cape === 'none') return null;
      return (
        <g>
          <path
            d="M89 96 Q103 94 113 105 L102 112 Q92 105 89 96 Z"
            fill={
              cape === 'royal_velvet_train'
                ? '#7e22ce'
                : cape === 'aurora_ice_veil'
                  ? '#bae6fd'
                  : cape === 'nightmare_bat_cape'
                    ? '#4c1d95'
                    : cape === 'prism_rainbow_shawl'
                      ? '#ec4899'
                      : '#0f766e'
            }
            stroke={cape === 'royal_velvet_train' ? '#fbbf24' : '#ffffff'}
            strokeWidth="1.3"
          />
          <circle
            cx="104"
            cy="103"
            r="3"
            fill={cape === 'aurora_ice_veil' ? '#38bdf8' : cape === 'nightmare_bat_cape' ? '#fb923c' : '#fde047'}
            stroke="#1e1b4b"
            strokeWidth="0.9"
          />
        </g>
      );
    case 'courier_satchel_drape':
      return (
        <g>
          <path d="M58 100 C72 93 96 94 110 103 L100 117 L56 113 Z" fill="#d97706" stroke="#fef3c7" strokeWidth="1.5" />
          <circle cx="101" cy="103" r="2.6" fill="#fef3c7" />
        </g>
      );
    case 'couture_silk_stole':
      return (
        <g>
          <path d="M56 101 C72 93 98 94 112 104 L103 119 L54 115 Z" fill="#f8fafc" stroke="#a855f7" strokeWidth="1.6" />
          <polygon points="103,100 107,104 103,108 99,104" fill="#a855f7" stroke="#ffffff" strokeWidth="0.8" />
        </g>
      );
    case 'hearth_fur_mantle':
      return (
        <g>
          <path d="M53 102 C69 93 98 94 112 105 L101 122 L50 116 Z" fill="#15803d" stroke="#f8fafc" strokeWidth="2.4" />
          <circle cx="103" cy="104" r="3" fill="#ef4444" stroke="#fde047" strokeWidth="1" />
        </g>
      );
    case 'cider_apron_cape':
      return (
        <g>
          <path d="M60 113 L92 115 L88 132 L58 128 Z" fill="#fef3c7" stroke="#dc2626" strokeWidth="1.4" />
          <path d="M84 103 L96 115" stroke="#fef3c7" strokeWidth="2.2" />
          <circle cx="74" cy="122" r="2.8" fill="#dc2626" />
        </g>
      );
  }
};

/**
 * Layer 5 (Wings & Mane Ornaments): Wing jewelry/guards + ear/mane clips
 */
export const WingAndManeOrnamentLayer: React.FC<SlotRenderProps> = ({ ornament = 'none', hasWings = false }) => {
  if (ornament === 'diamond_wing_filigree') {
    return hasWings ? (
      <g>
        <path d="M48 99 Q60 88 76 101" fill="none" stroke="#e0f2fe" strokeWidth="2.4" strokeLinecap="round" />
        <polygon points="56,92 60,97 56,102 52,97" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.9" />
      </g>
    ) : (
      <polygon points="94,100 99,105 94,110 89,105" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.2" />
    );
  }
  if (ornament === 'aero_wing_guards') {
    return hasWings ? (
      <g>
        <path d="M52 101 L74 103 L71 108 L50 105 Z" fill="#0284c7" stroke="#facc15" strokeWidth="1.3" />
      </g>
    ) : null;
  }
  if (ornament === 'rainbow_wing_sparkles') {
    return (
      <g>
        {hasWings && (
          <g>
            <path d="M46 97 Q56 89 72 99" fill="none" stroke="#ec4899" strokeWidth="2" />
            <path d="M48 101 Q58 94 74 103" fill="none" stroke="#22d3ee" strokeWidth="2" />
          </g>
        )}
        <circle cx="88" cy="70" r="2.2" fill="#fde047" />
        <circle cx="84" cy="82" r="2.2" fill="#ec4899" />
        <circle cx="92" cy="91" r="2" fill="#22d3ee" />
      </g>
    );
  }
  const customOrn = getCustomCmsSpec(ornament, 'ornament');
  if (customOrn) {
    return (
      <g>
        <circle cx="88" cy="74" r="3" fill={customOrn.previewColor} stroke={customOrn.secondaryColor} strokeWidth="1.1" />
        <polygon points="94,84 97,90 94,96 91,90" fill={customOrn.secondaryColor} />
      </g>
    );
  }
  return null;
};

/**
 * Layer 6 (Neck Base): Scarves, Necklaces, Chokers & Collars
 */
export const NeckwearLayer: React.FC<SlotRenderProps> = ({ neckwear = 'none' }) => {
  switch (neckwear) {
    case 'none':
      return null;
    case 'picnic_checkered_scarf':
      return (
        <g>
          <path d="M93 96 Q106 103 115 98 L113 106 Q104 111 91 104 Z" fill="#fb7185" stroke="#fef9c3" strokeWidth="1.3" />
          <path d="M107 104 L117 118 L110 120 L104 106 Z" fill="#fb7185" stroke="#fef9c3" strokeWidth="1.1" />
        </g>
      );
    case 'diamond_drop_necklace':
      return (
        <g>
          <path d="M95 97 Q105 106 114 99" fill="none" stroke="#e2e8f0" strokeWidth="1.8" />
          <polygon points="105,103 108,109 105,114 102,109" fill="#0ea5e9" stroke="#ffffff" strokeWidth="0.9" />
          <circle cx="99" cy="105" r="1.6" fill="#38bdf8" />
          <circle cx="111" cy="105" r="1.6" fill="#38bdf8" />
        </g>
      );
    case 'gilded_filigree_collar':
      return (
        <g>
          <path d="M92 96 Q105 106 115 98 L112 108 Q103 114 90 105 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.3" />
          <circle cx="106" cy="106" r="2.8" fill="#e11d48" stroke="#fef08a" strokeWidth="0.9" />
        </g>
      );
    case 'arctic_crystal_choker':
      return (
        <g>
          <path d="M95 91 Q106 96 115 91 L114 96 Q105 101 94 96 Z" fill="#bae6fd" stroke="#0284c7" strokeWidth="1.1" />
          <path d="M106 97 L109 100 L106 104 L103 100 Z" fill="#f472b6" stroke="#ffffff" strokeWidth="0.8" />
        </g>
      );
    case 'supersonic_flight_scarf':
      return (
        <g>
          <path d="M93 95 Q106 102 115 97 L112 105 Q104 109 91 102 Z" fill="#0284c7" stroke="#facc15" strokeWidth="1.3" />
          <path d="M93 98 Q74 96 58 106 L64 111 Q78 102 93 103 Z" fill="#facc15" stroke="#0284c7" strokeWidth="1.2" />
        </g>
      );
    case 'hearth_knitted_scarf':
      return (
        <g>
          <path d="M92 94 Q105 103 116 97 L113 107 Q103 113 90 104 Z" fill="#dc2626" stroke="#34d399" strokeWidth="1.6" />
          <path d="M106 105 L114 122 L106 123 L101 107 Z" fill="#dc2626" stroke="#34d399" strokeWidth="1.3" />
        </g>
      );
    case 'hearth_bell_collar':
      return (
        <g>
          <path d="M93 96 Q105 104 115 98 L113 104 Q103 110 92 103 Z" fill="#e11d48" stroke="#ffffff" strokeWidth="1" />
          <circle cx="97" cy="105" r="2.2" fill="#fde047" stroke="#92400e" strokeWidth="0.8" />
          <circle cx="105" cy="108" r="2.5" fill="#fde047" stroke="#92400e" strokeWidth="0.8" />
          <circle cx="112" cy="105" r="2.2" fill="#fde047" stroke="#92400e" strokeWidth="0.8" />
        </g>
      );
    case 'country_plaid_bandana':
      return (
        <g>
          <path d="M93 96 L115 99 L106 115 Z" fill="#b91c1c" stroke="#fef2f2" strokeWidth="1.2" />
          <circle cx="105" cy="105" r="1.4" fill="#fef2f2" />
        </g>
      );
    case 'harmony_medallion_chain':
      return (
        <g>
          <path d="M95 96 Q105 108 114 98" fill="none" stroke="#f59e0b" strokeWidth="2" />
          <polygon points="105,103 107,108 112,108 108,111 109,116 105,113 101,116 102,111 98,108 103,108" fill="#a855f7" stroke="#fde047" strokeWidth="1" />
        </g>
      );
    default: {
      const customNeck = getCustomCmsSpec(neckwear, 'neckwear');
      if (!customNeck) return null;
      return (
        <g>
          <path d="M93 96 Q105 107 115 98" fill="none" stroke={customNeck.previewColor} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="105" cy="105" r="3.4" fill={customNeck.secondaryColor} stroke="#ffffff" strokeWidth="0.9" />
        </g>
      );
    }
  }
};

/**
 * Layer 7 (Foreground Mane/Ear Clips & Headwear): Drawn over Mane
 */
export const HeadwearAccessoryLayer: React.FC<SlotRenderProps> = ({
  accessory = 'none',
  ornament = 'none',
}) => {
  return (
    <g>
      {/* Head / Ear Ornaments rendered neatly on Mane/Ear */}
      {ornament === 'royal_crest_drops' && (
        <g>
          <circle cx="96" cy="51" r="2.3" fill="#fbbf24" stroke="#78350f" strokeWidth="0.9" />
          <polygon points="96,53 98,58 96,62 94,58" fill="#2563eb" stroke="#e0f2fe" strokeWidth="0.8" />
        </g>
      )}
      {ornament === 'rose_petal_corsage' && (
        <g>
          <circle cx="95" cy="49" r="4" fill="#e11d48" stroke="#fecdd3" strokeWidth="1" />
          <circle cx="95" cy="49" r="1.8" fill="#fb7185" />
          <path d="M92 52 L87 58 M97 53 L95 60" stroke="#22c55e" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
      {ornament === 'firefly_wing_clips' && (
        <g>
          <circle cx="91" cy="60" r="2.4" fill="#2dd4bf" stroke="#fde047" strokeWidth="1" />
          <circle cx="87" cy="74" r="2.1" fill="#fde047" stroke="#ffffff" strokeWidth="0.8" />
          <circle cx="95" cy="84" r="2" fill="#2dd4bf" />
        </g>
      )}
      {ornament === 'zap_apple_tail_tie' && (
        <path d="M91 56 L85 52 L87 60 Z M91 56 L96 52 L94 60 Z" fill="#ef4444" stroke="#fde047" strokeWidth="0.9" />
      )}

      {/* Accessory / Headwear Slot */}
      {accessory === 'clover_beret' && (
        <g>
          <path d="M91 49 C88 36 118 31 128 45 C120 49 100 51 91 49 Z" fill="#0f766e" stroke="#99f6e4" strokeWidth="1.6" />
          <line x1="109" y1="36" x2="111" y2="32" stroke="#99f6e4" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="100" cy="43" r="2.1" fill="#fde047" />
        </g>
      )}
      {accessory === 'glasses' && (
        <g stroke="#f59e0b" strokeWidth="2" fill="none">
          <circle cx="120" cy="68" r="7.5" />
          <line x1="106" y1="67" x2="112.5" y2="68" />
        </g>
      )}
      {accessory === 'goggles' && (
        <rect x="108" y="45" width="20" height="10" rx="4" fill="#38bdf8" fillOpacity="0.65" stroke="#fbbf24" strokeWidth="2" />
      )}
      {accessory === 'crown_tiara' && (
        <g>
          <polygon points="103,47 107,34 112,43 117,32 122,47" fill="#fbbf24" stroke="#92400e" strokeWidth="1.5" />
          <circle cx="117" cy="39" r="2" fill="#ec4899" />
        </g>
      )}
      {accessory === 'wizard_hat' && (
        <g>
          <polygon points="94,48 112,14 128,48" fill="#312e81" stroke="#fbbf24" strokeWidth="2" />
          <ellipse cx="111" cy="48" rx="22" ry="4.5" fill="#312e81" stroke="#fbbf24" strokeWidth="1.8" />
          <circle cx="111" cy="31" r="2.2" fill="#fde047" />
        </g>
      )}
      {accessory === 'bow_ribbon' && (
        <path d="M96 48 L86 42 L88 53 Z M96 48 L106 42 L104 53 Z" fill="#ec4899" stroke="#ffffff" strokeWidth="1.2" />
      )}
      {accessory === 'sun_straw_hat' && (
        <g>
          <ellipse cx="111" cy="47" rx="26" ry="5.5" fill="#f59e0b" stroke="#78350f" strokeWidth="1.8" />
          <path d="M98 46 L102 32 L120 32 L124 46 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.8" />
          <path d="M100 41 L122 41" stroke="#dc2626" strokeWidth="2.5" />
        </g>
      )}
      {accessory === 'explorer_hat' && (
        <g>
          <ellipse cx="111" cy="47" rx="23" ry="4.8" fill="#065f46" stroke="#a7f3d0" strokeWidth="1.6" />
          <path d="M98 46 Q104 30 111 33 Q118 30 124 46 Z" fill="#047857" stroke="#a7f3d0" strokeWidth="1.6" />
          <circle cx="111" cy="39" r="2.5" fill="#fbbf24" />
        </g>
      )}
      {accessory === 'crystalline_circlet' && (
        <g>
          <path d="M96 49 Q111 43 128 50" fill="none" stroke="#e2e8f0" strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="114,44 117,34 120,44 117,48" fill="#a855f7" stroke="#f5d0fe" strokeWidth="1.2" />
          <circle cx="104" cy="46" r="1.6" fill="#38bdf8" />
        </g>
      )}
      {accessory === 'monocle_feather' && (
        <g>
          <path d="M94 49 Q83 31 92 24 Q98 34 97 48 Z" fill="#2dd4bf" stroke="#fde047" strokeWidth="1.4" />
          <circle cx="120" cy="68" r="7.5" fill="#38bdf8" fillOpacity="0.16" stroke="#fbbf24" strokeWidth="1.8" />
          <path d="M113 72 Q107 82 104 92" fill="none" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="2 2" />
        </g>
      )}

      {/* --- New Hats, Tiaras, Masks, Wreaths & Helmets --- */}
      {accessory === 'velvet_fascinator' && (
        <g>
          <ellipse cx="104" cy="45" rx="9" ry="4.5" transform="rotate(-12 104 45)" fill="#6d28d9" stroke="#ddd6fe" strokeWidth="1.4" />
          <path d="M97 47 Q108 55 117 48" fill="none" stroke="#c4b5fd" strokeWidth="1.3" strokeDasharray="2 2" />
          <circle cx="100" cy="42" r="2.2" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.8" />
        </g>
      )}
      {accessory === 'debutante_sunhat' && (
        <g>
          <ellipse cx="111" cy="46" rx="28" ry="6" fill="#fdf2f8" stroke="#f43f5e" strokeWidth="1.6" />
          <path d="M99 45 Q111 29 123 45 Z" fill="#fff1f2" stroke="#f43f5e" strokeWidth="1.4" />
          <circle cx="101" cy="41" r="3" fill="#f43f5e" />
          <circle cx="105" cy="42" r="2" fill="#fb7185" />
        </g>
      )}
      {accessory === 'amore_heart_crown' && (
        <g>
          <path d="M100 47 Q111 36 124 47" fill="none" stroke="#f59e0b" strokeWidth="2.4" />
          <path d="M112 35 C110 31 106 34 109 39 L112 43 L115 39 C118 34 114 31 112 35 Z" fill="#f472b6" stroke="#bae6fd" strokeWidth="1.2" />
        </g>
      )}
      {accessory === 'wonderbolt_helmet' && (
        <g>
          <path d="M90 54 C92 35 124 34 134 52 L116 54 Z" fill="#1d4ed8" stroke="#facc15" strokeWidth="1.7" />
          <rect x="111" y="49" width="17" height="8" rx="3" fill="#fde047" fillOpacity="0.72" stroke="#1e3a8a" strokeWidth="1.2" />
          <path d="M96 44 L106 41 L101 48" fill="none" stroke="#facc15" strokeWidth="1.8" />
        </g>
      )}
      {accessory === 'snowflake_earmuffs' && (
        <g>
          <path d="M94 50 Q108 32 124 47" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="95" cy="52" r="5.5" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.4" />
          <circle cx="95" cy="52" r="2" fill="#bae6fd" />
        </g>
      )}
      {accessory === 'cider_baker_cap' && (
        <g>
          <path d="M91 49 C92 35 122 34 128 48 Z" fill="#b45309" stroke="#f59e0b" strokeWidth="1.5" />
          <path d="M114 48 L133 51 L118 52 Z" fill="#92400e" stroke="#f59e0b" strokeWidth="1.2" />
          <circle cx="102" cy="43" r="1.9" fill="#facc15" />
        </g>
      )}
      {accessory === 'daisy_meadow_crown' && (
        <g>
          <path d="M94 49 Q111 43 127 50" fill="none" stroke="#22c55e" strokeWidth="2.4" />
          <circle cx="98" cy="47" r="2.7" fill="#fef08a" stroke="#ffffff" strokeWidth="1" />
          <circle cx="108" cy="44" r="3" fill="#ffffff" stroke="#fde047" strokeWidth="1" />
          <circle cx="118" cy="46" r="2.7" fill="#fef08a" stroke="#ffffff" strokeWidth="1" />
        </g>
      )}
      {accessory === 'nightmare_moon_mask' && (
        <g>
          <path d="M107 62 C113 57 126 57 131 64 C126 67 115 68 109 65 Z" fill="#312e81" stroke="#c084fc" strokeWidth="1.5" />
          <path d="M98 48 L92 30 L103 44 M114 45 L116 28 L121 44" fill="#312e81" stroke="#c084fc" strokeWidth="1.2" />
        </g>
      )}
      {accessory === 'antler_leaf_wreath' && (
        <g>
          <path d="M98 46 L90 28 M94 37 L86 35 M96 33 L100 26" stroke="#78350f" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M112 45 L108 26 M110 35 L116 32" stroke="#78350f" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="90" cy="28" r="2.2" fill="#5eead4" />
          <circle cx="108" cy="26" r="2.2" fill="#34d399" />
          <circle cx="86" cy="35" r="1.8" fill="#a7f3d0" />
        </g>
      )}
      {accessory === 'harmony_six_crown' && (
        <g>
          <polygon points="100,47 104,33 109,42 114,29 119,42 124,35 127,47" fill="#fde047" stroke="#92400e" strokeWidth="1.4" />
          <circle cx="104" cy="41" r="1.6" fill="#38bdf8" />
          <circle cx="109" cy="44" r="1.6" fill="#22c55e" />
          <circle cx="114" cy="37" r="2.1" fill="#ec4899" />
          <circle cx="119" cy="44" r="1.6" fill="#f97316" />
          <circle cx="123" cy="41" r="1.6" fill="#a855f7" />
        </g>
      )}
      {(() => {
        const customAcc = getCustomCmsSpec(accessory, 'accessory');
        if (!customAcc) return null;
        return (
          <g>
            <polygon
              points="100,47 105,34 114,41 122,34 127,47"
              fill={customAcc.previewColor}
              stroke={customAcc.secondaryColor}
              strokeWidth="1.5"
            />
            <circle cx="114" cy="41" r="2.2" fill={customAcc.secondaryColor} />
          </g>
        );
      })()}
    </g>
  );
};

/**
 * Clean standalone thumbnail showing the actual cosmetic item (uploaded CMS artwork if present,
 * falling back cleanly to the vector silhouette or skin swatch) for Wardrobe Cards.
 */
export const CosmeticThumbnailSvg: React.FC<{ itemId: string; slot: string; size?: number }> = ({
  itemId,
  slot,
  size = 54,
}) => {
  const skinSpec = slot === 'skin' ? getSkinSpec(itemId) : undefined;
  const itemSpec = slot !== 'skin' ? getCosmeticById(itemId) : undefined;
  const customImageUrl =
    itemId && itemId !== 'none' && itemId !== 'classic'
      ? (itemSpec?.imageUrl ?? skinSpec?.imageUrl ?? getCmsCosmeticImageUrl(itemId) ?? null)
      : null;

  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customImageUrl]);

  if (customImageUrl && !imgFailed) {
    return (
      <div
        style={{ width: size, height: size }}
        className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-slate-950/70"
      >
        <img
          src={customImageUrl}
          alt={itemSpec?.label ?? skinSpec?.label ?? itemId}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain p-0.5"
          draggable={false}
        />
      </div>
    );
  }

  if (slot === 'skin') {
    const skin = skinSpec;
    const c1 = skin?.previewColor ?? '#94a3b8';
    const c2 = skin?.accentColor ?? '#e2e8f0';
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id={`skinThumb-${itemId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="24" fill={`url(#skinThumb-${itemId})`} stroke="#ffffff" strokeOpacity="0.45" strokeWidth="2" />
        <polygon points="32,14 35,27 48,30 35,33 32,46 29,33 16,30 29,27" fill="#ffffff" fillOpacity="0.65" />
      </svg>
    );
  }

  const item = itemSpec;
  const c1 = item?.previewColor ?? '#64748b';
  const c2 = item?.secondaryColor ?? '#94a3b8';

  if (!item || itemId === 'none') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="#475569" strokeWidth="2" strokeDasharray="4 4" />
        <line x1="20" y1="44" x2="44" y2="20" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (slot === 'mane') {
    return <ManeCosmeticThumbnail maneId={itemId as ManeCosmeticId} size={size} />;
  }

  if (slot === 'tail') {
    return <TailCosmeticThumbnail tailId={itemId as TailCosmeticId} size={size} />;
  }

  // Render zoomed crop of the actual vector asset onto a subtle dark mannequin silhouette
  const viewBoxBySlot: Record<string, string> = {
    accessory: '80 12 64 64',
    outfit: '38 86 84 64',
    cape: '20 82 96 72',
    neckwear: '66 80 62 52',
    ornament: '46 40 80 116',
  };
  const vb = viewBoxBySlot[slot] ?? '32 32 116 116';

  return (
    <svg width={size} height={size} viewBox={vb} aria-hidden="true">
      {slot === 'cape' && (
        <BackCapeLayer cape={itemId as CapeId} />
      )}
      {slot === 'outfit' && (
        <>
          <BackCapeLayer outfit={itemId as OutfitId} />
          <OutfitLayer outfit={itemId as OutfitId} />
        </>
      )}
      {slot === 'cape' && <FrontCapeLayer cape={itemId as CapeId} />}
      {slot === 'neckwear' && <NeckwearLayer neckwear={itemId as NeckwearId} />}
      {slot === 'ornament' && (
        <>
          <WingAndManeOrnamentLayer ornament={itemId as OrnamentId} hasWings />
          <LegwearOrnamentLayer ornament={itemId as OrnamentId} />
          <HeadwearAccessoryLayer ornament={itemId as OrnamentId} />
        </>
      )}
      {slot === 'accessory' && <HeadwearAccessoryLayer accessory={itemId as AccessoryId} />}
      {/* Subtle accent shimmer dot */}
      <circle cx="102" cy="40" r="0" fill={c1} stroke={c2} />
    </svg>
  );
};
