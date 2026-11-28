import React from 'react';
import type { ManeCosmeticId, TailCosmeticId } from '../../types/rpg.ts';

/**
 * High-fidelity Mane & Tail cosmetic vector artwork reconstructed from the
 * six iconic pony visual references, aligned to PonyAvatarSvg's 180x180 coordinate space:
 * - Tail anchor: (50, 108) behind body ellipse (cx=82, cy=116, rx=34, ry=22) & back legs
 * - Head ellipse: (cx=114, cy=70, rx=25, ry=23), Muzzle: (cx=135, cy=75, rx=9, ry=7.5)
 * - Ear: M95 53 L90 36 L106 47 Z
 * - Horn (Unicorn/Alicorn): M114 48 L124 22 L125 50 Z
 * - Neck: M98 76 L116 78 L112 110 L92 108 Z
 */

/**
 * Far-side / behind-head mane depth layer rendered BEFORE the head ellipse
 * so far-side curls (like Fluttershy's front chest curl and Pinkie/Rarity back volume)
 * tuck naturally behind the muzzle, ear, and jawline for any pony coat color.
 */
export const ManeBackCosmeticLayer: React.FC<{ mane?: ManeCosmeticId }> = ({ mane }) => {
  if (!mane || mane === 'none') return null;

  switch (mane) {
    case 'mane_twilight_sparkle':
      return (
        <g data-cosmetic-mane-back="mane_twilight_sparkle">
          {/* Subtle back shadow behind ear & neck base */}
          <path
            d="M93 51 C86 62 82 82 88 102 C95 107 103 108 107 102 L104 62 Z"
            fill="#192752"
            stroke="#181336"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'mane_fluttershy':
      return (
        <g data-cosmetic-mane-back="mane_fluttershy">
          {/* Iconic long silky pastel-pink far-side wave curving behind the muzzle into a gentle chest curl */}
          <path
            d="M120 45 C142 44 155 56 151 74 C147 88 139 94 143 101 C147 107 154 102 152 96 C157 102 155 113 145 117 C131 121 119 109 122 95 C124 85 132 79 135 69 C137 61 131 54 120 53 Z"
            fill="#F5A4C8"
            stroke="#483254"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Silky ribbon shading & sheen lines inside far-side curl */}
          <path
            d="M134 52 C145 56 147 68 141 80 C135 92 128 100 133 109 C137 115 147 113 150 106"
            fill="none"
            stroke="#DF80AC"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M138 56 C144 62 143 72 137 83 C131 94 126 101 130 107"
            fill="none"
            stroke="#FFD6E8"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <path
            d="M144 96 C148 99 147 106 141 107 C137 107 136 102 139 99"
            fill="none"
            stroke="#483254"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_pinkie_pie':
      return (
        <g data-cosmetic-mane-back="mane_pinkie_pie">
          {/* Fluffy back crown cushion behind the ear */}
          <path
            d="M90 54 C76 47 76 31 92 27 C99 20 116 20 123 30 C134 26 145 35 143 46 L108 56 Z"
            fill="#D63372"
            stroke="#8C1A4B"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Far-side swooping forehead cotton-candy curl looping past the right cheek */}
          <path
            d="M126 43 C144 37 159 48 156 64 C154 73 149 78 154 81 C146 86 136 81 138 71 C140 62 137 54 126 52 Z"
            fill="#F04E8A"
            stroke="#8C1A4B"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M137 49 C148 51 151 61 146 71 C144 75 146 78 149 78"
            fill="none"
            stroke="#FF85B6"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_rarity':
      return (
        <g data-cosmetic-mane-back="mane_rarity">
          {/* Sculpted far-side coiffed bouffant curl dipping gracefully beside the brow */}
          <path
            d="M122 43 C141 42 153 54 150 70 C148 77 143 80 147 83 C152 84 155 79 154 75 C158 82 153 91 144 91 C135 91 132 82 135 74 C138 66 135 56 123 53 Z"
            fill="#5E348C"
            stroke="#2A1247"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M134 50 C145 55 147 66 142 77 C139 83 143 87 148 85"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_applejack':
      return (
        <g data-cosmetic-mane-back="mane_applejack">
          {/* Warm soft blonde hair root behind ear */}
          <path
            d="M93 52 C85 60 83 78 86 94 L102 92 L102 58 Z"
            fill="#E5CE5E"
            stroke="#5E4624"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'mane_rainbow_dash':
      return (
        <g data-cosmetic-mane-back="mane_rainbow_dash">
          {/* Spiky purple-blue under-crest silhouette behind ear */}
          <path
            d="M92 50 C83 62 81 82 83 102 L94 93 L98 62 Z"
            fill="#6A3FA0"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );

    default:
      return null;
  }
};

/**
 * Primary front-facing mane layer rendered AFTER the head/face features.
 * Carefully shaped so the ear stays crisp and visible, and Unicorn/Alicorn horns
 * emerge cleanly through the crown bangs.
 */
export const ManeFrontCosmeticLayer: React.FC<{ mane?: ManeCosmeticId }> = ({ mane }) => {
  if (!mane || mane === 'none') return null;

  switch (mane) {
    case 'mane_twilight_sparkle':
      return (
        <g data-cosmetic-mane="mane_twilight_sparkle">
          {/* Neck cascade falling behind ear down to chest/shoulder */}
          <path
            d="M92 54 C85 66 83 84 85 99 C91 106 101 111 108 113 C111 106 112 97 112 88 C108 86 102 82 99 74 C96 67 96 59 95 53 Z"
            fill="#23356B"
            stroke="#181336"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Neck cascade purple & hot-pink stripes */}
          <path
            d="M91 65 C93 79 99 95 107 109 L102 111 C94 98 88 83 87 69 Z"
            fill="#7A3DA8"
          />
          <path
            d="M89 72 C92 85 97 98 104 111 L99 110 C92 98 87 86 86 75 Z"
            fill="#EC3B8E"
          />
          {/* Subtle inner strand crease on neck cascade */}
          <path
            d="M95 58 C96 71 101 84 110 95"
            fill="none"
            stroke="#181336"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M87 86 C90 95 95 103 102 109"
            fill="none"
            stroke="#3B539A"
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.7"
          />

          {/* Straight-cut swept forehead bangs (exact Twilight silhouette) */}
          <path
            d="M101 47 C106 39 124 37 136 45 C141 49 144 54 145 60 L127 59 L125 56 L122 59 L105 62 C104 56 103 51 101 47 Z"
            fill="#23356B"
            stroke="#181336"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Diagonal purple + magenta stripes across the bangs */}
          <path
            d="M112 42 C119 45 125 51 129 59 L123 59 C119 52 114 47 108 44 Z"
            fill="#7A3DA8"
          />
          <path
            d="M116 41 C123 44 129 50 133 59 L128 59 C124 51 119 46 112 43 Z"
            fill="#EC3B8E"
          />
          {/* Crisp dark bangs outline & glossy blue highlight */}
          <path
            d="M101 47 C106 39 124 37 136 45 C141 49 144 54 145 60 L127 59 L125 56 L122 59 L105 62 C104 56 103 51 101 47 Z"
            fill="none"
            stroke="#181336"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M128 45 C134 48 138 52 140 56"
            fill="none"
            stroke="#3B539A"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_pinkie_pie':
      return (
        <g data-cosmetic-mane="mane_pinkie_pie">
          {/* Billowy scalloped cotton-candy neck & cheek curls */}
          <path
            d="M92 54 C80 56 76 68 83 76 C75 82 77 95 87 98 C84 108 93 118 103 116 C111 115 113 107 109 102 C115 97 115 86 108 81 C111 73 105 64 98 62 C96 59 95 56 92 54 Z"
            fill="#F04E8A"
            stroke="#8C1A4B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Inner spiral curl detail lines on neck puffs */}
          <path
            d="M84 68 C89 64 98 67 98 74 C98 79 91 81 88 77"
            fill="none"
            stroke="#8C1A4B"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M85 87 C92 82 103 85 103 93 C103 99 95 102 91 97"
            fill="none"
            stroke="#8C1A4B"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M94 106 C99 104 105 106 104 111 C103 114 98 114 96 111"
            fill="none"
            stroke="#8C1A4B"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* Cotton-candy pink highlights on neck lobes */}
          <path
            d="M83 63 C86 60 91 60 93 62 M83 84 C86 81 91 81 94 83"
            fill="none"
            stroke="#FF85B6"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Towering puffy crown bangs sweeping across top of head */}
          <path
            d="M99 47 C96 35 107 26 118 30 C126 24 139 30 140 41 C146 44 145 53 137 55 C130 57 125 51 119 52 C113 53 107 52 103 49 Z"
            fill="#F04E8A"
            stroke="#8C1A4B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Crown spiral swirl & highlight */}
          <path
            d="M111 38 C116 33 125 35 126 42 C126 46 121 48 118 45"
            fill="none"
            stroke="#8C1A4B"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M106 34 C110 30 116 30 120 33 M126 32 C131 32 135 36 136 40"
            fill="none"
            stroke="#FF85B6"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_fluttershy':
      return (
        <g data-cosmetic-mane="mane_fluttershy">
          {/* Long silky pastel-pink crown wave sweeping gracefully over the forehead */}
          <path
            d="M97 46 C103 34 127 32 141 42 C148 47 151 55 149 64 C144 55 135 50 122 50 C112 50 105 52 100 50 Z"
            fill="#F5A4C8"
            stroke="#483254"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M106 42 C118 37 132 39 142 47"
            fill="none"
            stroke="#FFD6E8"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M109 46 C121 43 134 45 144 52"
            fill="none"
            stroke="#DF80AC"
            strokeWidth="1.3"
            strokeLinecap="round"
          />

          {/* Silky long near-side drape cascading down the neck & shoulder into an inward curl */}
          <path
            d="M93 51 C85 60 82 77 88 94 C93 107 95 117 88 121 C82 124 78 118 81 113 C75 119 79 129 90 129 C104 129 113 116 111 101 C109 88 103 77 100 66 C98 59 97 54 95 51 Z"
            fill="#F5A4C8"
            stroke="#483254"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Flowing silky strand lines & gentle curl line */}
          <path
            d="M92 59 C89 72 93 87 99 101 C103 111 100 122 90 124 C84 125 81 120 84 116"
            fill="none"
            stroke="#DF80AC"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M96 63 C95 76 100 90 105 103 C107 110 105 117 100 121"
            fill="none"
            stroke="#FFD6E8"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M87 115 C84 119 87 123 91 122 C94 121 95 118 93 115"
            fill="none"
            stroke="#483254"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_rainbow_dash':
      return (
        <g data-cosmetic-mane="mane_rainbow_dash">
          {/* Spiky rainbow neck mane (green, sky-cyan, purple) behind ear */}
          <path
            d="M92 54 C85 66 84 82 86 98 L91 92 L95 108 L101 94 L106 105 C109 94 108 82 104 72 C100 64 97 58 95 53 Z"
            fill="#26A7DF"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Green front stripe down neck */}
          <path
            d="M95 55 C97 65 101 76 106 89 L102 96 C97 83 93 70 92 58 Z"
            fill="#54B948"
          />
          {/* Purple back spike on neck */}
          <path
            d="M89 67 C88 78 88 89 91 98 L86 95 C85 84 85 75 88 65 Z"
            fill="#6A3FA0"
          />
          <path
            d="M92 54 C85 66 84 82 86 98 L91 92 L95 108 L101 94 L106 105 C109 94 108 82 104 72 C100 64 97 58 95 53 Z"
            fill="none"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Iconic jagged aerodynamic rainbow crest sweeping forward over crown */}
          {/* Base cyan tip silhouette */}
          <path
            d="M99 47 C106 37 126 33 144 41 L136 45 L149 52 L139 54 L148 62 C137 62 126 58 118 53 C112 52 106 51 101 49 Z"
            fill="#26A7DF"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Top crimson-red spike band */}
          <path
            d="M104 44 C114 36 129 35 143 41 L135 45 L145 50 C133 45 120 43 108 45 Z"
            fill="#EE3237"
          />
          {/* Middle fiery orange spike band */}
          <path
            d="M102 46 C113 41 128 42 145 51 L136 53 L144 59 C132 54 121 49 106 49 Z"
            fill="#F78D24"
          />
          {/* Lower sunshine-yellow band along forehead hairline */}
          <path
            d="M101 48 C112 46 123 48 137 56 L128 57 C118 53 110 51 101 50 Z"
            fill="#FCE944"
          />
          {/* Crisp dark outline over crest */}
          <path
            d="M99 47 C106 37 126 33 144 41 L136 45 L149 52 L139 54 L148 62 C137 62 126 58 118 53 C112 52 106 51 101 49 Z"
            fill="none"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'mane_rarity':
      return (
        <g data-cosmetic-mane="mane_rarity">
          {/* Coiffed sculpted royal-violet crown wave */}
          <path
            d="M97 47 C103 33 125 29 140 39 C146 44 150 51 149 59 C143 51 133 47 122 48 C113 48 106 51 101 50 Z"
            fill="#5E348C"
            stroke="#2A1247"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Glossy sculpted wave ridges across crown */}
          <path
            d="M104 42 C115 35 130 35 141 44"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M107 46 C118 41 131 41 143 50"
            fill="none"
            stroke="#431E6B"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Flowing sculpted neck mane rolling into Rarity's signature barrel ringlet */}
          <path
            d="M92 52 C82 62 79 81 86 98 L107 95 C106 83 101 73 98 63 C96 58 95 54 92 52 Z"
            fill="#5E348C"
            stroke="#2A1247"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M89 61 C86 73 88 85 93 95 M94 64 C93 74 96 84 101 93"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* Signature rolled barrel-ringlet cylinder resting neatly along shoulder */}
          <path
            d="M86 94 C93 88 108 91 109 101 L104 120 C99 124 87 123 82 117 Z"
            fill="#5E348C"
            stroke="#2A1247"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Concentric ringlet spiral & glossy horizontal bands */}
          <ellipse cx="97" cy="98" rx="9" ry="5.5" fill="#431E6B" stroke="#2A1247" strokeWidth="1.7" />
          <path
            d="M93 98 C94 95 100 95 101 98 C101 100 97 101 95 99"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M85 106 C92 109 100 109 106 106 M84 113 C91 116 99 116 104 113"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M86 109 C92 112 100 112 105 109"
            fill="none"
            stroke="#2A1247"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </g>
      );

    case 'mane_applejack':
      return (
        <g data-cosmetic-mane="mane_applejack">
          {/* Tousled energetic butter-blonde bangs sweeping forward & flicking up (no hat!) */}
          <path
            d="M97 48 C102 38 119 35 133 42 C138 45 142 49 147 50 C143 56 135 58 128 56 C133 59 138 59 144 58 C138 64 127 64 119 59 C113 55 107 52 100 52 Z"
            fill="#FAF09C"
            stroke="#5E4624"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M107 44 C118 41 129 44 139 51"
            fill="none"
            stroke="#FFFBD6"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M111 49 C120 49 128 53 135 58"
            fill="none"
            stroke="#E5CE5E"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Side-swept blonde fall gathered at shoulder with red hair-tie & fluffy tuft (no bandana!) */}
          <path
            d="M92 54 C85 65 83 84 91 96 C95 100 101 101 105 97 C109 89 107 78 101 68 C98 62 96 57 95 53 Z"
            fill="#FAF09C"
            stroke="#5E4624"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M92 62 C89 74 91 86 96 95 M97 65 C96 76 99 86 102 93"
            fill="none"
            stroke="#E5CE5E"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M90 68 C89 76 90 83 93 90"
            fill="none"
            stroke="#FFFBD6"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Fluffy flared tuft below the red hair-tie */}
          <path
            d="M98 100 C92 104 90 113 96 117 L98 114 C101 119 109 119 112 114 L109 111 C114 111 116 105 111 101 C107 98 102 98 98 100 Z"
            fill="#FAF09C"
            stroke="#5E4624"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M100 104 C99 109 101 113 105 115 M104 103 C106 107 109 109 111 110"
            fill="none"
            stroke="#E5CE5E"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          {/* Iconic Applejack crimson hair-tie band */}
          <ellipse
            cx="101"
            cy="99.5"
            rx="5.5"
            ry="2.8"
            transform="rotate(-18 101 99.5)"
            fill="#E03C31"
            stroke="#8B1E18"
            strokeWidth="1.6"
          />
        </g>
      );

    default:
      return null;
  }
};

/**
 * Tail cosmetic layer rendered behind the back legs & body, anchored cleanly at (50, 108).
 */
export const TailCosmeticLayer: React.FC<{ tail?: TailCosmeticId }> = ({ tail }) => {
  if (!tail || tail === 'none') return null;

  switch (tail) {
    case 'tail_twilight_sparkle':
      return (
        <g data-cosmetic-tail="tail_twilight_sparkle">
          {/* Full arched cascading midnight-indigo tail with crisp straight-cut flared hem */}
          <path
            d="M54 108 C42 96 22 100 17 118 C13 130 14 139 17 146 L23 144 L25 149 L45 154 C39 141 37 127 42 117 C45 112 50 111 54 113 Z"
            fill="#23356B"
            stroke="#181336"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Wide flowing royal-violet & magenta-pink ribbon stripes */}
          <path
            d="M51 109 C40 101 26 105 22 121 C19 132 23 142 32 150 L39 152 C31 142 29 130 32 119 C35 110 44 108 52 112 Z"
            fill="#7A3DA8"
          />
          <path
            d="M50 110 C40 103 28 107 24 122 C22 133 26 143 35 151 L41 153 C33 143 30 131 33 120 C36 111 44 109 51 112 Z"
            fill="#EC3B8E"
          />
          {/* Clean outer contour & silky blue highlight */}
          <path
            d="M54 108 C42 96 22 100 17 118 C13 130 14 139 17 146 L23 144 L25 149 L45 154 C39 141 37 127 42 117 C45 112 50 111 54 113 Z"
            fill="none"
            stroke="#181336"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M42 104 C31 104 22 112 19 124"
            fill="none"
            stroke="#3B539A"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      );

    case 'tail_pinkie_pie':
      return (
        <g data-cosmetic-tail="tail_pinkie_pie">
          {/* Enormous bouncy scalloped cotton-candy cloud tail */}
          <path
            d="M53 108 C45 93 26 92 22 106 C10 107 7 122 16 130 C9 138 15 153 27 151 C29 160 44 159 46 148 C51 142 49 131 44 126 C46 119 49 114 54 113 Z"
            fill="#F04E8A"
            stroke="#8C1A4B"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Bouncy inner spiral curl strokes */}
          <path
            d="M44 108 C35 103 25 108 26 117 C27 125 37 126 39 119 C40 115 35 113 33 116"
            fill="none"
            stroke="#8C1A4B"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M20 129 C28 125 38 130 37 139 C36 146 27 147 25 141 C24 138 28 136 30 138"
            fill="none"
            stroke="#8C1A4B"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          {/* Soft pink puff highlights */}
          <path
            d="M39 100 C33 98 27 100 25 105 M17 115 C14 119 14 124 17 127 M21 144 C24 148 29 150 34 150"
            fill="none"
            stroke="#FF85B6"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      );

    case 'tail_fluttershy':
      return (
        <g data-cosmetic-tail="tail_fluttershy">
          {/* Long silky S-curved pastel-pink tail pooling low with delicate upturned tip */}
          <path
            d="M54 108 C41 97 22 101 18 119 C15 131 23 139 21 147 C19 152 13 151 11 146 C7 151 11 159 20 159 C33 159 42 150 40 137 C38 128 36 121 41 115 C45 111 50 111 54 114 Z"
            fill="#F5A4C8"
            stroke="#483254"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Silky flowing strand lines */}
          <path
            d="M47 109 C35 104 24 111 24 124 C24 135 30 144 26 152 C23 156 16 156 13 152"
            fill="none"
            stroke="#DF80AC"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M45 106 C34 102 25 108 21 119 C19 127 24 134 25 142"
            fill="none"
            stroke="#FFD6E8"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M34 114 C28 122 33 133 35 143 C36 148 33 153 28 155"
            fill="none"
            stroke="#DF80AC"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </g>
      );

    case 'tail_rainbow_dash':
      return (
        <g data-cosmetic-tail="tail_rainbow_dash">
          {/* Aerodynamic spiky rainbow tail streaming sharply down with jagged tips */}
          {/* Outer sky-cyan & purple silhouette */}
          <path
            d="M54 107 C40 94 20 99 13 114 L20 115 C14 126 12 139 10 151 L19 147 L17 158 C27 154 35 147 41 138 L37 146 L46 141 C45 131 44 121 48 115 C50 112 52 112 54 113 Z"
            fill="#26A7DF"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Band 1 (Outer top): Royal Purple */}
          <path
            d="M50 105 C38 97 23 101 15 113 L21 114 C27 105 39 102 50 108 Z"
            fill="#6A3FA0"
          />
          {/* Band 2: Emerald Green */}
          <path
            d="M52 108 C39 102 25 109 20 125 C17 135 17 144 18 153 L25 151 C24 142 25 132 29 122 C33 113 43 108 53 110 Z"
            fill="#54B948"
          />
          {/* Band 3: Sunshine Yellow */}
          <path
            d="M53 109 C42 105 30 112 26 127 C24 136 24 144 26 151 L33 148 C31 140 31 131 35 122 C39 114 46 110 53 111 Z"
            fill="#FCE944"
          />
          {/* Band 4: Fiery Orange */}
          <path
            d="M53 110 C44 108 35 115 32 128 C30 135 31 142 33 147 L39 143 C37 136 37 128 40 120 C43 114 48 111 53 112 Z"
            fill="#F78D24"
          />
          {/* Band 5 (Inner edge): Crimson Red */}
          <path
            d="M53 111 C46 110 39 117 37 128 C36 134 37 139 39 143 L44 139 C42 133 42 125 45 119 C47 115 50 112 53 113 Z"
            fill="#EE3237"
          />
          {/* Crisp dark outline */}
          <path
            d="M54 107 C40 94 20 99 13 114 L20 115 C14 126 12 139 10 151 L19 147 L17 158 C27 154 35 147 41 138 L37 146 L46 141 C45 131 44 121 48 115 C50 112 52 112 54 113 Z"
            fill="none"
            stroke="#222044"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </g>
      );

    case 'tail_rarity':
      return (
        <g data-cosmetic-tail="tail_rarity">
          {/* Dramatic sculpted royal-violet ribbon-curl tail with rolled spiral tip */}
          <path
            d="M54 107 C44 92 22 93 18 110 C15 123 23 133 32 139 C26 141 21 145 21 151 C21 157 29 160 36 156 C41 153 42 146 39 141 C46 138 48 128 42 121 C38 117 38 111 44 110 C48 110 51 112 54 114 Z"
            fill="#5E348C"
            stroke="#2A1247"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          {/* Lustrous ribbon S-fold shading */}
          <path
            d="M46 105 C35 99 24 104 23 116 C22 126 30 133 38 137"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M43 108 C34 105 28 110 28 118 C28 125 35 130 41 133"
            fill="none"
            stroke="#431E6B"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          {/* Tight rolled bottom spiral curl */}
          <path
            d="M36 143 C39 147 36 154 30 154 C25 154 24 148 28 146 C31 145 33 148 31 150"
            fill="none"
            stroke="#2A1247"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M25 147 C26 144 31 142 35 144"
            fill="none"
            stroke="#925EC9"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );

    case 'tail_applejack':
      return (
        <g data-cosmetic-tail="tail_applejack">
          {/* Thick curving butter-blonde tail gathered near bottom with bright red hair-tie */}
          <path
            d="M54 107 C40 94 18 100 17 120 C16 131 21 138 27 142 L35 140 C37 131 37 122 41 116 C44 111 49 111 54 114 Z"
            fill="#FAF09C"
            stroke="#5E4624"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          {/* Soft golden strand contours & sunlit highlight */}
          <path
            d="M45 104 C33 101 23 108 22 122 C22 130 25 136 29 140"
            fill="none"
            stroke="#FFFBD6"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M44 109 C34 108 28 115 28 126 C28 132 30 137 32 140"
            fill="none"
            stroke="#E5CE5E"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Bouncy fluffy flared blonde tuft below the red hair-tie */}
          <path
            d="M28 142 C20 144 16 151 21 156 L24 153 C25 159 35 160 39 154 L36 151 C41 150 42 144 35 141 Z"
            fill="#FAF09C"
            stroke="#5E4624"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M27 146 C26 150 28 154 32 156 M32 145 C34 148 36 150 38 151"
            fill="none"
            stroke="#E5CE5E"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          {/* Matching crimson orchard hair-tie band */}
          <ellipse
            cx="31.5"
            cy="141.5"
            rx="5.8"
            ry="2.8"
            transform="rotate(-12 31.5 141.5)"
            fill="#E03C31"
            stroke="#8B1E18"
            strokeWidth="1.6"
          />
        </g>
      );

    default:
      return null;
  }
};

/**
 * Clean, centered, transparent-background thumbnail for individual Mane cosmetics
 * (used in Wardrobe cards, Appearance selectors, and Developer Mode).
 */
export const ManeCosmeticThumbnail: React.FC<{ maneId: ManeCosmeticId; size?: number }> = ({
  maneId,
  size = 54,
}) => {
  if (!maneId || maneId === 'none') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="#475569" strokeWidth="2" strokeDasharray="4 4" />
        <line x1="20" y1="44" x2="44" y2="20" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="68 18 94 116" aria-hidden="true">
      <ManeBackCosmeticLayer mane={maneId} />
      <ManeFrontCosmeticLayer mane={maneId} />
    </svg>
  );
};

/**
 * Clean, centered, transparent-background thumbnail for individual Tail cosmetics
 * (used in Wardrobe cards, Appearance selectors, and Developer Mode).
 */
export const TailCosmeticThumbnail: React.FC<{ tailId: TailCosmeticId; size?: number }> = ({
  tailId,
  size = 54,
}) => {
  if (!tailId || tailId === 'none') {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="#475569" strokeWidth="2" strokeDasharray="4 4" />
        <line x1="20" y1="44" x2="44" y2="20" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="4 88 58 76" aria-hidden="true">
      <TailCosmeticLayer tail={tailId} />
    </svg>
  );
};
