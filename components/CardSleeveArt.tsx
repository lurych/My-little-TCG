import React, { useEffect, useState } from 'react';
import { CardSleeveSpec, getSleeveSpec, SleeveMotif } from '../data/cosmetics/sleeveCatalog';
import { getCmsCosmeticImageUrl } from '../game/cmsRuntimeRegistry';

interface CardSleeveArtProps {
  sleeveId?: string | null;
  className?: string;
  count?: number;
  label?: string;
  locked?: boolean;
  interactiveTilt?: boolean;
  compact?: boolean;
}

function renderMotifSvg(motif: SleeveMotif, p: CardSleeveSpec['palette'], uid: string) {
  switch (motif) {
    case 'velvet_compass':
      return (
        <g>
          <rect x="7" y="7" width="106" height="154" rx="8" fill="none" stroke={p.trim} strokeWidth="1.2" opacity="0.45" />
          <circle cx="15" cy="15" r="2.2" fill={p.accent} />
          <circle cx="105" cy="15" r="2.2" fill={p.accent} />
          <circle cx="15" cy="153" r="2.2" fill={p.accent} />
          <circle cx="105" cy="153" r="2.2" fill={p.accent} />
          <circle cx="60" cy="84" r="36" fill="none" stroke={p.accent} strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />
          <circle cx="60" cy="84" r="24" fill="none" stroke={p.trim} strokeWidth="1.3" opacity="0.65" />
          <polygon
            points="60,36 67,72 102,60 74,84 102,108 67,96 60,132 53,96 18,108 46,84 18,60 53,72"
            fill={p.accent}
            opacity="0.88"
          />
          <circle cx="60" cy="84" r="8" fill={p.base} stroke={p.trim} strokeWidth="1.8" />
        </g>
      );

    case 'library_arch':
      return (
        <g>
          {/* Gothic library bookshelves & castle arch */}
          <path d="M16 154 V58 Q60 12 104 58 V154 Z" fill="none" stroke={p.trim} strokeWidth="1.8" opacity="0.7" />
          <path d="M24 148 V64 Q60 26 96 64 V148 Z" fill="none" stroke={p.accent} strokeWidth="1" opacity="0.5" />
          <line x1="20" y1="118" x2="100" y2="118" stroke={p.trim} strokeWidth="1" opacity="0.35" />
          <line x1="20" y1="136" x2="100" y2="136" stroke={p.trim} strokeWidth="1" opacity="0.35" />
          {/* Open Tome */}
          <path d="M32 98 Q46 90 60 97 Q74 90 88 98 L85 118 Q72 112 60 118 Q48 112 35 118 Z" fill={p.trim} opacity="0.9" />
          <line x1="60" y1="97" x2="60" y2="118" stroke={p.secondary} strokeWidth="1.5" />
          {/* Six-point Twilight Starburst above tome */}
          <path
            d="M60 40 L64 56 L80 51 L68 62 L78 75 L63 68 L60 84 L57 68 L42 75 L52 62 L40 51 L56 56 Z"
            fill={p.accent}
          />
          <circle cx="36" cy="44" r="2" fill={p.trim} />
          <circle cx="84" cy="44" r="2" fill={p.trim} />
        </g>
      );

    case 'orchard_barn':
      return (
        <g>
          {/* Vertical Barnwood planks */}
          <line x1="30" y1="10" x2="30" y2="158" stroke="#000" strokeOpacity="0.28" strokeWidth="1.5" />
          <line x1="60" y1="10" x2="60" y2="158" stroke="#000" strokeOpacity="0.28" strokeWidth="1.5" />
          <line x1="90" y1="10" x2="90" y2="158" stroke="#000" strokeOpacity="0.28" strokeWidth="1.5" />
          {/* Braided Lasso Oval Frame */}
          <rect x="10" y="10" width="100" height="148" rx="14" fill="none" stroke={p.trim} strokeWidth="2.4" strokeDasharray="6 3" opacity="0.8" />
          {/* Barn Cross-X framing behind apple */}
          <path d="M18 32 L102 136 M102 32 L18 136" stroke={p.trim} strokeWidth="2" opacity="0.2" />
          {/* Orchard Apple Crest */}
          <path
            d="M60 64 C50 56 34 62 34 84 C34 108 50 118 60 113 C70 118 86 108 86 84 C86 62 70 56 60 64 Z"
            fill="#ef4444"
            stroke={p.trim}
            strokeWidth="2"
          />
          <path d="M60 63 Q62 50 69 44" fill="none" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
          <path d="M62 54 Q76 47 78 58 Q69 62 62 54 Z" fill="#4ade80" />
          <circle cx="48" cy="76" r="4" fill="#fca5a5" opacity="0.65" />
        </g>
      );

    case 'frosting_confetti':
      return (
        <g>
          {/* Scalloped bakery frosting top awning */}
          <path
            d="M6 28 Q16 40 26 28 Q36 40 46 28 Q56 40 66 28 Q76 40 86 28 Q96 40 106 28 Q112 34 114 28 V6 H6 Z"
            fill={p.trim}
            opacity="0.88"
          />
          {/* Spiraling Confetti Streamers */}
          <path d="M18 52 Q35 64 22 82 T32 114" fill="none" stroke={p.accent} strokeWidth="2.5" strokeLinecap="round" />
          <path d="M100 50 Q84 68 98 88 T88 122" fill="none" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
          {/* Three Balloons (Pinkie Cutie Mark inspiration) */}
          <ellipse cx="44" cy="76" rx="11" ry="14" fill="#38bdf8" stroke="#fff" strokeWidth="1.4" />
          <ellipse cx="76" cy="76" rx="11" ry="14" fill="#fde047" stroke="#fff" strokeWidth="1.4" />
          <ellipse cx="60" cy="64" rx="12" ry="15" fill="#f472b6" stroke="#fff" strokeWidth="1.6" />
          <path d="M44 90 Q46 112 58 130 M76 90 Q74 112 62 130 M60 79 Q58 106 60 132" fill="none" stroke="#fff" strokeWidth="1.3" opacity="0.85" />
          <circle cx="28" cy="140" r="3" fill="#fde047" />
          <circle cx="92" cy="142" r="3" fill={p.accent} />
        </g>
      );

    case 'willow_trellis':
      return (
        <g>
          {/* Curved Botanical Trellis */}
          <path d="M12 18 Q60 6 108 18 V150 Q60 162 12 150 Z" fill="none" stroke={p.trim} strokeWidth="1.8" opacity="0.65" />
          <path d="M14 48 Q45 78 14 116 M106 48 Q75 78 106 116" fill="none" stroke={p.trim} strokeWidth="1.5" opacity="0.55" />
          {/* Leaves */}
          <path d="M22 36 Q34 26 38 40 Q26 44 22 36 Z" fill={p.trim} opacity="0.7" />
          <path d="M98 36 Q86 26 82 40 Q94 44 98 36 Z" fill={p.trim} opacity="0.7" />
          <path d="M22 132 Q34 122 38 136 Q26 140 22 132 Z" fill={p.trim} opacity="0.7" />
          <path d="M98 132 Q86 122 82 136 Q94 140 98 132 Z" fill={p.trim} opacity="0.7" />
          {/* Trio of Meadow Butterflies */}
          <g transform="translate(60 76)">
            <path d="M0 0 C-18 -20 -26 -2 -10 8 C-22 16 -8 24 0 8 Z" fill="#f9a8d4" stroke={p.accent} strokeWidth="1.2" />
            <path d="M0 0 C18 -20 26 -2 10 8 C22 16 8 24 0 8 Z" fill="#f9a8d4" stroke={p.accent} strokeWidth="1.2" />
            <line x1="0" y1="-8" x2="0" y2="12" stroke={p.accent} strokeWidth="2" />
          </g>
          <g transform="translate(38 112) scale(0.55)">
            <path d="M0 0 C-18 -20 -26 -2 -10 8 C-22 16 -8 24 0 8 Z" fill={p.accent} />
            <path d="M0 0 C18 -20 26 -2 10 8 C22 16 8 24 0 8 Z" fill={p.accent} />
          </g>
          <g transform="translate(82 112) scale(0.55)">
            <path d="M0 0 C-18 -20 -26 -2 -10 8 C-22 16 -8 24 0 8 Z" fill={p.accent} />
            <path d="M0 0 C18 -20 26 -2 10 8 C22 16 8 24 0 8 Z" fill={p.accent} />
          </g>
        </g>
      );

    case 'quilted_couture':
      return (
        <g>
          {/* Quilted diamond pattern */}
          <path
            d="M0 40 L40 0 M0 84 L84 0 M0 128 L120 8 M16 168 L120 64 M60 168 L120 108 M120 40 L80 0 M120 84 L36 0 M120 128 L0 8 M104 168 L0 64 M60 168 L0 108"
            stroke="#fff"
            strokeOpacity="0.13"
            strokeWidth="1"
          />
          <rect x="9" y="9" width="102" height="150" rx="10" fill="none" stroke={p.trim} strokeWidth="1.5" strokeDasharray="2 4" opacity="0.85" />
          {/* Three Faceted Sapphires */}
          {[
            { x: 60, y: 54 },
            { x: 42, y: 92 },
            { x: 78, y: 92 },
          ].map((g, i) => (
            <g key={i} transform={`translate(${g.x} ${g.y})`}>
              <polygon points="0,-16 13,0 0,16 -13,0" fill={p.accent} stroke="#ffffff" strokeWidth="1.5" />
              <polygon points="0,-10 7,0 0,10 -7,0" fill="#bae6fd" opacity="0.65" />
            </g>
          ))}
        </g>
      );

    case 'wonderbolt_chevron':
      return (
        <g>
          {/* Diagonal racing speed stripes */}
          <polygon points="0,34 120,10 120,24 0,48" fill={p.accent} opacity="0.75" />
          <polygon points="0,126 120,102 120,116 0,140" fill={p.trim} opacity="0.35" />
          <polygon points="0,144 120,120 120,132 0,156" fill={p.accent} opacity="0.6" />
          {/* Winged Bolt Crest */}
          <path d="M18 82 Q36 58 54 74 L48 86 Q34 80 18 82 Z" fill="#fff" opacity="0.9" />
          <path d="M102 82 Q84 58 66 74 L72 86 Q86 80 102 82 Z" fill="#fff" opacity="0.9" />
          <polygon points="65,42 46,82 58,82 51,120 75,76 62,76" fill={p.accent} stroke="#ffffff" strokeWidth="1.6" />
        </g>
      );

    case 'stained_sunburst':
      return (
        <g>
          {/* Stained-glass solar rays */}
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <line
              key={deg}
              x1="60"
              y1="82"
              x2={60 + Math.cos((deg * Math.PI) / 180) * 85}
              y2={82 + Math.sin((deg * Math.PI) / 180) * 85}
              stroke={p.accent}
              strokeWidth="1.2"
              opacity="0.35"
            />
          ))}
          <path d="M12 156 V50 Q60 12 108 50 V156 Z" fill="none" stroke={p.trim} strokeWidth="2.2" opacity="0.75" />
          {/* Celestia Sun Medallion */}
          <circle cx="60" cy="82" r="22" fill={p.accent} stroke="#fff7ed" strokeWidth="2" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x1 = 60 + Math.cos(rad) * 23;
            const y1 = 82 + Math.sin(rad) * 23;
            const x2 = 60 + Math.cos(rad) * 37;
            const y2 = 82 + Math.sin(rad) * 37;
            return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.accent} strokeWidth="3.2" strokeLinecap="round" />;
          })}
          <circle cx="60" cy="82" r="11" fill="#f97316" opacity="0.85" />
        </g>
      );

    case 'lunar_phases':
      return (
        <g>
          {/* Starfield dots */}
          <circle cx="24" cy="30" r="1.5" fill="#fff" opacity="0.8" />
          <circle cx="94" cy="36" r="1.8" fill="#fff" opacity="0.7" />
          <circle cx="28" cy="134" r="1.5" fill="#fff" opacity="0.75" />
          <circle cx="92" cy="128" r="2" fill={p.trim} opacity="0.85" />
          <circle cx="60" cy="84" r="42" fill="none" stroke={p.accent} strokeWidth="1" opacity="0.55" />
          {/* Moon phase orbit markers */}
          <circle cx="60" cy="30" r="5" fill={p.accent} />
          <circle cx="60" cy="138" r="5" fill="none" stroke={p.accent} strokeWidth="1.5" />
          {/* Central Crescent Moon */}
          <mask id={`cres-${uid}`}>
            <rect width="120" height="168" fill="white" />
            <circle cx="71" cy="78" r="22" fill="black" />
          </mask>
          <circle cx="58" cy="84" r="26" fill={p.accent} mask={`url(#cres-${uid})`} />
          <polygon points="78,70 81,77 88,78 82,83 84,90 78,86 72,90 74,83 68,78 75,77" fill={p.trim} />
        </g>
      );

    case 'arcane_totem':
      return (
        <g>
          {/* Concentric tribal totem rings */}
          <circle cx="60" cy="84" r="46" fill="none" stroke={p.accent} strokeWidth="2" strokeDasharray="8 4" opacity="0.6" />
          <circle cx="60" cy="84" r="34" fill="none" stroke={p.trim} strokeWidth="1.4" opacity="0.7" />
          {/* Twisted brambles border */}
          <path d="M12 18 Q24 52 12 84 T12 150 M108 18 Q96 52 108 84 T108 150" fill="none" stroke={p.trim} strokeWidth="1.8" opacity="0.6" />
          {/* Glowing Potion Cauldron / Vial */}
          <path d="M51 54 H69 L66 68 L80 94 Q82 110 60 110 Q38 110 40 94 L54 68 Z" fill={p.accent} opacity="0.9" stroke="#ecfdf5" strokeWidth="1.8" />
          <circle cx="56" cy="46" r="3" fill={p.trim} />
          <circle cx="65" cy="39" r="4" fill={p.trim} opacity="0.8" />
        </g>
      );

    case 'chaos_warp':
      return (
        <g>
          {/* Warped diagonal checker */}
          <polygon points="0,0 60,24 60,64 0,40" fill="#000" opacity="0.35" />
          <polygon points="60,24 120,0 120,40 60,64" fill={p.trim} opacity="0.22" />
          <polygon points="0,128 60,104 60,144 0,168" fill={p.trim} opacity="0.22" />
          <polygon points="60,104 120,128 120,168 60,144" fill="#000" opacity="0.35" />
          {/* Tilted Chaos Diamond & Upside-down Parasol */}
          <rect x="33" y="57" width="54" height="54" transform="rotate(19 60 84)" fill="none" stroke={p.trim} strokeWidth="2.2" />
          <path d="M36 92 Q60 118 84 92 Z" fill={p.accent} stroke="#fff" strokeWidth="1.5" />
          <path d="M60 92 V56 Q60 48 68 50" fill="none" stroke={p.trim} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="32" cy="54" r="4" fill="#38bdf8" />
          <circle cx="89" cy="116" r="4" fill={p.trim} />
        </g>
      );

    case 'crusader_shield':
      return (
        <g>
          {/* Woodgrain Clubhouse Plank lines */}
          <line x1="12" y1="36" x2="108" y2="36" stroke="#000" strokeOpacity="0.28" strokeWidth="1.5" />
          <line x1="12" y1="132" x2="108" y2="132" stroke="#000" strokeOpacity="0.28" strokeWidth="1.5" />
          {/* Heraldic Tripartite Shield */}
          <path d="M24 42 H96 V86 Q96 120 60 136 Q24 120 24 86 Z" fill={p.secondary} stroke={p.accent} strokeWidth="2.6" />
          <line x1="60" y1="42" x2="60" y2="86" stroke={p.accent} strokeWidth="1.5" />
          <line x1="25" y1="86" x2="95" y2="86" stroke={p.accent} strokeWidth="1.5" />
          {/* Top-left Heart/Apple, Top-right Wing, Bottom Star */}
          <circle cx="42" cy="64" r="7" fill="#ef4444" />
          <path d="M70 68 Q78 52 88 64 Q80 72 70 68 Z" fill="#a855f7" />
          <polygon points="60,94 64,104 74,104 66,110 69,120 60,114 51,120 54,110 46,104 56,104" fill={p.accent} />
        </g>
      );

    case 'crystal_mosaic':
      return (
        <g>
          {/* Crystal geometric bevel facets */}
          <polygon points="60,8 110,48 60,84" fill="#fff" opacity="0.1" />
          <polygon points="60,8 10,48 60,84" fill="#000" opacity="0.16" />
          <polygon points="10,120 60,160 60,84" fill="#fff" opacity="0.08" />
          <polygon points="110,120 60,160 60,84" fill="#000" opacity="0.2" />
          <rect x="8" y="8" width="104" height="152" rx="10" fill="none" stroke={p.trim} strokeWidth="1.8" opacity="0.8" />
          {/* Faceted Crystal Heart Centerpiece */}
          <path
            d="M60 64 C52 50 30 56 34 78 C38 96 60 112 60 112 C60 112 82 96 86 78 C90 56 68 50 60 64 Z"
            fill={p.accent}
            stroke="#ffffff"
            strokeWidth="2"
          />
          <polygon points="60,64 72,78 60,104 48,78" fill="#ffffff" opacity="0.35" />
          <polygon points="60,28 65,42 60,50 55,42" fill={p.trim} />
          <polygon points="60,122 65,134 60,144 55,134" fill={p.trim} />
        </g>
      );

    case 'astrolabe_map':
      return (
        <g>
          {/* Rhumb lines */}
          <line x1="12" y1="22" x2="108" y2="146" stroke={p.accent} strokeWidth="0.9" opacity="0.32" />
          <line x1="108" y1="22" x2="12" y2="146" stroke={p.accent} strokeWidth="0.9" opacity="0.32" />
          <line x1="60" y1="12" x2="60" y2="156" stroke={p.trim} strokeWidth="1" opacity="0.4" />
          <line x1="12" y1="84" x2="108" y2="84" stroke={p.trim} strokeWidth="1" opacity="0.4" />
          {/* Brass Astrolabe Rings */}
          <circle cx="60" cy="84" r="40" fill="none" stroke={p.trim} strokeWidth="2.2" />
          <circle cx="60" cy="84" r="28" fill="none" stroke={p.accent} strokeWidth="1.4" strokeDasharray="5 3" />
          <circle cx="60" cy="84" r="14" fill="none" stroke={p.trim} strokeWidth="1.5" />
          <polygon points="60,54 64,80 90,84 64,88 60,114 56,88 30,84 56,80" fill={p.trim} />
          <circle cx="96" cy="54" r="3" fill={p.accent} />
          <circle cx="24" cy="114" r="3" fill={p.accent} />
        </g>
      );

    case 'tournament_laurel':
      return (
        <g>
          <rect x="7" y="7" width="106" height="154" rx="9" fill="none" stroke={p.accent} strokeWidth="2.2" />
          <rect x="13" y="13" width="94" height="142" rx="6" fill="none" stroke={p.trim} strokeWidth="1" opacity="0.55" />
          {/* Crossed Tournament Banners */}
          <polygon points="28,36 40,32 88,128 76,132" fill={p.trim} opacity="0.28" />
          <polygon points="92,36 80,32 32,128 44,132" fill={p.trim} opacity="0.28" />
          {/* Championship Laurel Wreath */}
          <path d="M38 112 C22 92 26 58 46 46" fill="none" stroke={p.accent} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M82 112 C98 92 94 58 74 46" fill="none" stroke={p.accent} strokeWidth="3.2" strokeLinecap="round" />
          {/* Championship Chalice / Diamond */}
          <path d="M44 64 H76 L68 90 H52 Z" fill={p.accent} stroke="#fff" strokeWidth="1.5" />
          <rect x="57" y="90" width="6" height="14" fill={p.accent} />
          <rect x="46" y="104" width="28" height="6" rx="2" fill={p.accent} />
        </g>
      );

    case 'alicorn_sovereign':
      return (
        <g>
          <rect x="7" y="7" width="106" height="154" rx="9" fill="none" stroke={p.trim} strokeWidth="2.4" />
          <path d="M15 24 L26 15 M105 24 L94 15 M15 144 L26 153 M105 144 L94 153" stroke={p.accent} strokeWidth="2" />
          {/* Double Alicorn Spread Wings */}
          <path d="M60 92 Q34 52 16 64 Q24 84 44 96 Q24 98 20 112 Q42 114 60 100 Z" fill={p.trim} opacity="0.92" />
          <path d="M60 92 Q86 52 104 64 Q96 84 76 96 Q96 98 100 112 Q78 114 60 100 Z" fill={p.trim} opacity="0.92" />
          {/* Royal Crown Medallion */}
          <polygon points="42,58 49,34 60,48 71,34 78,58" fill={p.accent} stroke="#fff7ed" strokeWidth="1.6" />
          <circle cx="60" cy="86" r="14" fill="#7c2d12" stroke={p.accent} strokeWidth="2.4" />
          <polygon points="60,74 64,86 60,98 56,86" fill={p.accent} />
        </g>
      );

    case 'char_victory_twilight':
    case 'char_victory_rainbow':
    case 'char_victory_applejack':
    case 'char_victory_fluttershy':
    case 'char_victory_pinkie':
    case 'char_victory_rarity':
    case 'char_victory_spike':
      return (
        <g>
          <rect x="7" y="7" width="106" height="154" rx="10" fill="none" stroke={p.trim} strokeWidth="2.2" opacity="0.88" />
          <rect x="13" y="13" width="94" height="142" rx="7" fill="none" stroke={p.accent} strokeWidth="1.2" opacity="0.55" />
          <circle cx="60" cy="84" r="34" fill="none" stroke={p.trim} strokeWidth="1.8" opacity="0.7" />
          <polygon
            points="60,44 68,72 96,64 76,84 96,104 68,96 60,124 52,96 24,104 44,84 24,64 52,72"
            fill={p.accent}
            opacity="0.9"
          />
          <circle cx="60" cy="84" r="10" fill={p.base} stroke={p.trim} strokeWidth="2" />
        </g>
      );
  }
}

export const CardSleeveArt: React.FC<CardSleeveArtProps> = ({
  sleeveId,
  className = '',
  count,
  label,
  locked = false,
  interactiveTilt = false,
  compact = false,
}) => {
  const spec = getSleeveSpec(sleeveId);
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const [tilt, setTilt] = useState<{ rx: number; ry: number; glareX: number; glareY: number } | null>(null);
  const customImageUrl = spec.imageUrl ?? getCmsCosmeticImageUrl(spec.id) ?? null;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customImageUrl]);

  const transformStyle: React.CSSProperties | undefined =
    interactiveTilt && tilt
      ? {
          transform: `perspective(680px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.02)`,
          transition: 'transform 80ms ease-out',
        }
      : interactiveTilt
        ? { transition: 'transform 260ms ease-out' }
        : undefined;

  return (
    <div
      onMouseMove={
        interactiveTilt
          ? (e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const px = (e.clientX - rect.left) / rect.width;
              const py = (e.clientY - rect.top) / rect.height;
              setTilt({
                rx: (0.5 - py) * 16,
                ry: (px - 0.5) * 18,
                glareX: px * 100,
                glareY: py * 100,
              });
            }
          : undefined
      }
      onMouseLeave={interactiveTilt ? () => setTilt(null) : undefined}
      style={{
        background: `linear-gradient(145deg, ${spec.palette.base}, ${spec.palette.secondary})`,
        boxShadow: interactiveTilt ? `0 18px 40px ${spec.palette.glow}` : undefined,
        ...transformStyle,
      }}
      className={`relative flex flex-col items-center justify-center overflow-hidden rounded-lg border select-none ${
        locked ? 'opacity-55 grayscale-[35%]' : ''
      } ${className}`}
    >
      {customImageUrl && !imgFailed ? (
        <img
          src={customImageUrl}
          alt={spec.name}
          onError={() => setImgFailed(true)}
          style={
            spec.imageCropScale && spec.imageCropScale !== 1
              ? { transform: `scale(${spec.imageCropScale})` }
              : undefined
          }
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
          draggable={false}
        />
      ) : (
        <svg
          viewBox="0 0 120 168"
          className="pointer-events-none absolute inset-0 h-full w-full"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={`sg-${uid}`} cx="50%" cy="42%" r="65%">
              <stop offset="0%" stopColor={spec.palette.accent} stopOpacity="0.24" />
              <stop offset="100%" stopColor={spec.palette.secondary} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="120" height="168" fill={`url(#sg-${uid})`} />
          {renderMotifSvg(spec.motif, spec.palette, uid)}
        </svg>
      )}

      {interactiveTilt && tilt && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(255,255,255,0.28), transparent 58%)`,
          }}
        />
      )}

      {(count !== undefined || label) && (
        <div className="relative z-10 flex flex-col items-center rounded-md bg-black/55 px-1.5 py-0.5 backdrop-blur-[1px]">
          {count !== undefined && (
            <span
              className={`font-mono-num font-bold tabular-nums text-white ${
                compact ? 'text-[11px]' : 'text-xs'
              }`}
            >
              {count}
            </span>
          )}
          {label && (
            <span className="text-[8px] font-semibold tracking-wider text-amber-100/90 uppercase">
              {label}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
