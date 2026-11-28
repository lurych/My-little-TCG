import type { RegionId } from '../../types/rpg.ts';

export interface MapEasterEgg {
  id: string;
  order: number;
  title: string;
  regionId: RegionId;
  regionLabel: string;
  /** Exact percentage coordinates on the authoritative 16:9 World Map illustration */
  mapX: number;
  mapY: number;
  /** Precision invisible hitbox dimensions in map percentage units */
  hitWidth: number;
  hitHeight: number;
  /** Cryptic, non-spoilery poetic clue shown in the Secret Almanac before discovery */
  riddle: string;
  /** Storybook lore revealed when the secret is found */
  lore: string;
  /** Authoritative card ID from cardDB (`${setCode}::${cardNumber}`) */
  rewardCardId: string;
  rewardBits: number;
  rewardXp: number;
}

/**
 * Ten seamless, hard-to-find My Little Pony Easter Eggs hidden directly over
 * real hand-drawn details on the World Map of Equestria.
 */
export const EQUESTRIA_MAP_EASTER_EGGS: MapEasterEgg[] = [
  {
    id: 'egg-sweet-apple-meadow',
    order: 1,
    title: 'The First Zap Apple',
    regionId: 'heartlands',
    regionLabel: 'Sweet Apple Acres',
    mapX: 46.8,
    mapY: 82.6,
    hitWidth: 2.6,
    hitHeight: 3.8,
    riddle: 'A lone crimson fruit rests in the sunlit meadow grass just beneath the orchard banner.',
    lore: 'Granny Smith always says the first fallen apple of the season carries a flicker of lightning magic—and tucked beneath its leaf was a gleaming collector card!',
    rewardCardId: 'BP02::BP02-SPR09',
    rewardBits: 60,
    rewardXp: 35,
  },
  {
    id: 'egg-western-orchard-tree',
    order: 2,
    title: 'Whispering Orchard Tree',
    regionId: 'heartlands',
    regionLabel: 'Western Heartlands Grove',
    mapX: 11.2,
    mapY: 58.2,
    hitWidth: 3.2,
    hitHeight: 4.6,
    riddle: 'Across the wooden footbridge west of town, one fruit-heavy bough hums a gentle harvest lullaby.',
    lore: 'You brushed past the quiet apple boughs by the western bend and uncovered a neatly sleeved keepsake wedged inside a hollow knot.',
    rewardCardId: 'SD01::SD01D-SPR03',
    rewardBits: 60,
    rewardXp: 35,
  },
  {
    id: 'egg-eastern-purple-balloon',
    order: 3,
    title: 'Drifting Party Balloon',
    regionId: 'upper_skyways',
    regionLabel: 'Eastern Skyways',
    mapX: 71.7,
    mapY: 45.7,
    hitWidth: 2.8,
    hitHeight: 4.6,
    riddle: 'Between the mountain capital and the rainbow cliffs, a violet-striped craft floats quietly on the breeze.',
    lore: 'A faint trail of pink confetti drifted down from the passing gondola—along with a ribbon-tied card fluttering straight into your saddlebag!',
    rewardCardId: 'SD01::SD01C-SPR04',
    rewardBits: 65,
    rewardXp: 40,
  },
  {
    id: 'egg-northern-sky-balloon',
    order: 4,
    title: 'Starlight Horizon Gondola',
    regionId: 'canterlot',
    regionLabel: 'Northern Cloud Route',
    mapX: 39.2,
    mapY: 21.2,
    hitWidth: 2.6,
    hitHeight: 4.4,
    riddle: 'High along the pink starlight path west of Canterlot, a tiny traveler sails above the peaks.',
    lore: 'Princess Twilight’s royal airship courier dropped a sealed friendship dispatch—inside rests a shimmering rare card stamped with the Star of Magic.',
    rewardCardId: 'BP01::BP01-CR01',
    rewardBits: 75,
    rewardXp: 45,
  },
  {
    id: 'egg-everfree-ruin-pillars',
    order: 5,
    title: 'Pillars of the Two Sisters',
    regionId: 'wild_everfree',
    regionLabel: 'The Everfree Forest',
    mapX: 85.9,
    mapY: 77.9,
    hitWidth: 3.2,
    hitHeight: 4.8,
    riddle: 'Deep inside the misty southeastern woods, weathered stone columns guard a quiet rhyming secret.',
    lore: 'Amid the swirling Everfree fog, Zecora left a carved talisman beside the ancient castle columns, sheltering a rare woodland card from the damp air.',
    rewardCardId: 'BP01::BP01-SR13',
    rewardBits: 65,
    rewardXp: 40,
  },
  {
    id: 'egg-cloudsdale-pegasus',
    order: 6,
    title: 'Wingbeat Above the Skyways',
    regionId: 'upper_skyways',
    regionLabel: 'Upper Skyways',
    mapX: 88.8,
    mapY: 19.1,
    hitWidth: 3.0,
    hitHeight: 4.2,
    riddle: 'Far to the northeast of Cloudsdale’s rainbows, a swift lone flier banks above the eastern clouds.',
    lore: 'Only the sharpest eyes catch a Wonderbolt scout on high-altitude patrol—they dipped a wing and left a gleaming skyway card riding the updraft!',
    rewardCardId: 'BP02::BP02-ER05',
    rewardBits: 65,
    rewardXp: 40,
  },
  {
    id: 'egg-riverside-unicorn',
    order: 7,
    title: 'Muse by the Riverbend',
    regionId: 'heartlands',
    regionLabel: 'Carousel Riverbank',
    mapX: 17.6,
    mapY: 66.7,
    hitWidth: 3.0,
    hitHeight: 4.2,
    riddle: 'Beside the curving river west of the carousel spire, a poised unicorn pauses to admire the water.',
    lore: 'Rarity glanced up from her sketchbook by the riverbank, delighted by your eye for detail, and gifted you a dazzling crystal-foil card from her personal collection.',
    rewardCardId: 'BP01::BP01-CR06',
    rewardBits: 75,
    rewardXp: 45,
  },
  {
    id: 'egg-crystal-aurora-spire',
    order: 8,
    title: 'Spire of the Crystal Heart',
    regionId: 'frozen_north',
    regionLabel: 'The Crystal Empire',
    mapX: 23.6,
    mapY: 13.4,
    hitWidth: 2.8,
    hitHeight: 5.2,
    riddle: 'Where green and violet northern lights touch the tallest icy needle, crystal light refracts a hidden gift.',
    lore: 'The aurora shimmered across the Crystal Palace pinnacle, crystallizing into a radiant royal card blessed by the Empire’s Light of Love.',
    rewardCardId: 'BP03::BP03-GR12',
    rewardBits: 75,
    rewardXp: 45,
  },
  {
    id: 'egg-meadow-buttercup-pony',
    order: 9,
    title: 'Shy Friend in the Meadow',
    regionId: 'heartlands',
    regionLabel: 'Southern Meadow',
    mapX: 35.6,
    mapY: 85.3,
    hitWidth: 2.8,
    hitHeight: 4.2,
    riddle: 'In the quiet southern pasture where small ponies gather below the boutique, a gentle yellow friend waits.',
    lore: 'A soft chime rang across the clover field as Fluttershy’s woodland critters nudged a treasured keepsake card out from beneath a dandelion.',
    rewardCardId: 'BP01::BP01-SPR27',
    rewardBits: 60,
    rewardXp: 35,
  },
  {
    id: 'egg-cartographer-moon-seal',
    order: 10,
    title: 'Luna’s Cartographer Seal',
    regionId: 'frozen_north',
    regionLabel: 'Royal Atlas Border',
    mapX: 4.5,
    mapY: 7.3,
    hitWidth: 3.6,
    hitHeight: 5.4,
    riddle: 'Not every secret lies upon the land—look to the silver crescent woven into the atlas frame itself.',
    lore: 'Few explorers ever inspect the Royal Cartographer’s gilded frame! Pressing the nocturnal crescent unlocked Princess Luna’s hidden vault card.',
    rewardCardId: 'BP03::BP03-GR09',
    rewardBits: 80,
    rewardXp: 50,
  },
];

export function getMapEasterEggById(id: string): MapEasterEgg | undefined {
  return EQUESTRIA_MAP_EASTER_EGGS.find((egg) => egg.id === id);
}
