import type {
  LocationId,
  PlayerSaveState,
  RegionId,
  UnlabeledMapFeature,
  WorldLocation,
  WorldRegion,
} from '../../types/rpg.ts';

/**
 * Authoritative World Map illustration uploaded for Legends of Equestria.
 * Preserved at its exact natural 16:9 aspect ratio without cropping or distortion.
 */
export const WORLD_MAP_IMAGE_URL = '/assets/aistudio/206097457_1795386204872346_d47c6ac1.jpg';

/**
 * Five authoritative geographical regions derived directly from the uploaded World Map.
 */
export const EQUESTRIA_REGIONS: WorldRegion[] = [
  {
    id: 'heartlands',
    name: 'Heartlands',
    mapPrintedLabel: 'HEARTLANDS',
    tagline: 'Lush river valleys, Ponyville cottages, and sun-lit apple groves',
    description:
      'The welcoming green valley at the center of Equestria. Winding rivers, wooden footbridges, and village footpaths connect Ponyville Square, Twilight’s Castle, Carousel Boutique, Sweet Apple Acres, and Ponyville’s cozy sub-districts.',
    geographicalBoundaries:
      'Bounded to the north by the Canterlot mountain cliff road, to the east by the locked footpath into Wild Everfree, and to the west by the western river bend and locked orchard bridge.',
    unlockChapter: 1,
    unlockRequirementText: 'Unlocked from the start of your journey (Ponyville Square).',
    locationIds: [
      'ponyville',
      'twilights_castle',
      'sugarcube_corner',
      'sweet_apple_acres',
      'carousel_boutique',
      'fluttershys_cottage',
    ],
    primaryStoryChapter: 1,
    accentColor: '#d97706',
    badgeX: 46,
    badgeY: 88,
  },
  {
    id: 'upper_skyways',
    name: 'Upper Skyways',
    mapPrintedLabel: 'UPPER SKYWAYS',
    tagline: 'Floating cloud citadels and prismatic eastern waterfalls',
    description:
      'High above the eastern cliffs floats Cloudsdale, its rainbow cascades pouring directly down into the emerald ledges of Rainbow Falls. Starlight sky-routes and hot air balloons connect the Upper Skyways directly to Canterlot.',
    geographicalBoundaries:
      'Spans the floating cumulus sky-realm northeast of Canterlot and the eastern prismatic waterfall basin bordering Wild Everfree.',
    unlockChapter: 2,
    unlockRequirementText: "Complete Chapter 1 (defeat Fluttershy at Fluttershy's Cottage to open Cloudsdale).",
    locationIds: ['cloudsdale', 'rainbow_falls'],
    primaryStoryChapter: 2,
    accentColor: '#0ea5e9',
    badgeX: 75,
    badgeY: 34,
  },
  {
    id: 'canterlot',
    name: 'Canterlot',
    mapPrintedLabel: null,
    tagline: 'Gilded mountain capital overlooking all of Equestria',
    description:
      'Crowning the central mountain peak above a cascading waterfall, Canterlot’s golden-roofed palace is reached by a winding cliff road and archway gate from the Heartlands—and serves as the skyway nexus to Cloudsdale and the Frozen North.',
    geographicalBoundaries:
      'Central highland peak standing directly north of Ponyville Square and Twilight’s Castle, linked by starlight balloon routes west to the Frozen North and east to the Upper Skyways.',
    unlockChapter: 2,
    unlockRequirementText: 'Defeat Rainbow Dash in Cloudsdale to earn royal clearance to Canterlot.',
    locationIds: ['canterlot'],
    primaryStoryChapter: 2,
    accentColor: '#f59e0b',
    badgeX: 50,
    badgeY: 33,
  },
  {
    id: 'wild_everfree',
    name: 'Wild Everfree',
    mapPrintedLabel: 'WILD EVERFREE',
    tagline: 'Misty untamed woods hiding ancient pillared ruins',
    description:
      'Southeast of the Heartlands lies The Everfree Forest—a shadowed, mist-shrouded canopy where ancient weathered stone pillars stand beside winding woodland trails. Access from Ponyville’s eastern meadow is sealed by a golden lock until royal clearance is granted.',
    geographicalBoundaries:
      'Southeastern wild basin separated from the Heartlands by a locked eastern meadow trail and bordered to the north by the emerald cliffs of Rainbow Falls.',
    unlockChapter: 3,
    unlockRequirementText: 'Pass Princess Celestia’s Royal Trial in Canterlot to unlock the eastern Everfree trail.',
    locationIds: ['everfree_forest'],
    primaryStoryChapter: 3,
    accentColor: '#2dd4bf',
    badgeX: 77,
    badgeY: 92,
  },
  {
    id: 'frozen_north',
    name: 'Frozen North',
    mapPrintedLabel: 'FROZEN NORTH',
    tagline: 'Aurora-lit mountain peaks & the crystalline northern empire',
    description:
      'Far beyond the northern snow-capped range, green and violet auroras crown The Crystal Empire. Starlight balloon routes soar across the mountain clouds from Canterlot directly to its crystal spires.',
    geographicalBoundaries:
      'Northwestern alpine tundra walled off by jagged snow-capped peaks and linked southward across the clouds to Canterlot.',
    unlockChapter: 4,
    unlockRequirementText: 'Best Discord at Rainbow Falls to chart the northern aurora skyway to The Crystal Empire.',
    locationIds: ['crystal_empire'],
    primaryStoryChapter: 4,
    accentColor: '#06b6d4',
    badgeX: 21,
    badgeY: 32,
  },
];

/**
 * Unlabeled visual landmarks spotted on the uploaded World Map image.
 * Explicitly documented without inventing official names, flagged for developer review.
 */
export const UNLABELED_MAP_FEATURES: UnlabeledMapFeature[] = [
  {
    id: 'unlabeled-western-orchard-bridge',
    provisionalLabel: 'Unlabeled Western Orchard & Bridge',
    regionId: 'heartlands',
    mapX: 11.5,
    mapY: 47,
    lockIconX: 20.5,
    lockIconY: 51,
    visualDescription:
      'A red barn surrounded by apple groves and evergreens west of the wooden river footbridge, guarded on the approach path by a golden padlock and red apple marker. No banner name is printed on the map.',
    reviewStatus: 'flagged_for_review',
    notes:
      'Preserved as an unconfirmed / locked western Heartlands landmark for future expansion or manual naming in Developer Mode -> World Map & Regions.',
  },
];

export const EQUESTRIA_LOCATIONS: WorldLocation[] = [
  {
    id: 'ponyville',
    name: 'Ponyville Square',
    regionId: 'heartlands',
    region: 'Heartlands',
    mapPrintedName: 'PONYVILLE SQUARE',
    mapPlacement: 'primary_banner',
    tagline: 'Bustling Heartlands town square where every friendship begins',
    description:
      'Cobblestone paths wind past thatched Heartlands cottages, flower stalls, and the central village plaza. Card duelists gather near the fountain before setting off up toward Twilight’s Castle, west to Carousel Boutique, south to Sweet Apple Acres, or north up the Canterlot cliff road.',
    mapX: 41,
    mapY: 57,
    connectedLocationIds: [
      'twilights_castle',
      'sugarcube_corner',
      'carousel_boutique',
      'sweet_apple_acres',
      'fluttershys_cottage',
      'canterlot',
    ],
    routeLabels: {
      twilights_castle: 'Northern Crystal Road',
      sugarcube_corner: 'Eastern Bakery Lane',
      carousel_boutique: 'Western River Path',
      sweet_apple_acres: 'Southern Orchard Trail',
      fluttershys_cottage: 'Eastern Meadow Footpath',
      canterlot: 'Canterlot Cliff Ascent',
    },
    geographicalFeatures: ['Central village square', 'Thatched cottages', 'Heartlands river crossing', 'Crossroads footpaths'],
    palette: { primary: '#d97706', secondary: '#0ea5e9', skyTop: '#1e295b', skyBottom: '#433878' },
    unlockChapter: 1,
    storyOrder: 1,
    unlockHint: 'Starting Location — Heartlands (Ponyville Square)',
    unlockCriteria: { requiredChapter: 1 },
    npcIds: ['spike', 'mayor_mare', 'trixie', 'scootaloo'],
    duelOpponentId: 'spike',
    ambientChord: [261.63, 329.63, 392.0, 493.88],
    pois: [
      {
        id: 'poi-ponyville-fountain',
        name: 'Harmony Town Fountain',
        description: 'Inspect the engraved plaque in Ponyville Square and gather stray Harmony Bits.',
        loreEntry:
          'Built where the Heartlands’ four main footpaths converge, the Harmony Town Fountain marks Mile Zero on every Ponyville travel chart.',
        rewardBits: 45,
        rewardXp: 30,
        discoverFlag: 'poi-ponyville-fountain',
      },
      {
        id: 'poi-ponyville-noticeboard',
        name: 'Town Notice Board',
        description: 'Read announcements for upcoming Ponyville card gatherings and find a tucked-away card.',
        loreEntry:
          'Pinned with civic bulletins from Mayor Mare, balloon departure notices for Canterlot, and duel challenges posted by visiting travelers.',
        rewardBits: 25,
        rewardXp: 25,
        rewardCardId: 'SD01-C01',
        discoverFlag: 'poi-ponyville-noticeboard',
      },
    ],
  },
  {
    id: 'twilights_castle',
    name: "Twilight's Castle",
    regionId: 'heartlands',
    region: 'Heartlands',
    mapPrintedName: "TWILIGHT'S CASTLE",
    mapPlacement: 'primary_banner',
    tagline: 'Crystalline Heartlands spire & the Map of Friendship',
    description:
      'Crowned with a golden star just north of Ponyville Square, Twilight’s crystalline spires house the Cutie Map and thousands of archived Harmony Chronicles.',
    mapX: 35,
    mapY: 41,
    connectedLocationIds: ['ponyville', 'canterlot'],
    routeLabels: {
      ponyville: 'Southern Square Walk',
      canterlot: 'Highland Mountain Approach',
    },
    geographicalFeatures: ['Crystalline spire fortress', 'Golden roof star', 'Northern Heartlands ridge'],
    palette: { primary: '#8b5cf6', secondary: '#ec4899', skyTop: '#19143d', skyBottom: '#3b246e' },
    unlockChapter: 1,
    storyOrder: 2,
    unlockHint: 'Defeat Spike in Ponyville Square',
    unlockCriteria: { requiredChapter: 1, requiredDefeatedNpcId: 'spike', requiredLocationId: 'ponyville' },
    npcIds: ['twilight_sparkle', 'starlight_glimmer', 'spike'],
    duelOpponentId: 'twilight_sparkle',
    ambientChord: [293.66, 369.99, 440.0, 554.37],
    pois: [
      {
        id: 'poi-castle-cutiemap',
        name: 'The Cutie Map Table',
        description: 'Study shimmering ley lines pulsing across all five regions of Equestria from the central crystal table.',
        loreEntry:
          'The Cutie Map mirrors every landmark from the Heartlands to the Frozen North, chiming softly whenever Card Echoes stir.',
        rewardBits: 50,
        rewardXp: 40,
        discoverFlag: 'poi-castle-cutiemap',
      },
      {
        id: 'poi-castle-archive',
        name: 'Golden Oak Memorial Shelf',
        description: 'Browse Twilight’s meticulous decklists and recover a rare reference card.',
        loreEntry:
          'Carved from the roots of the old Golden Oak Library, this shelf preserves the earliest Friendship Card folios recorded in Ponyville.',
        rewardBits: 30,
        rewardXp: 35,
        rewardCardId: 'SD01-ER01',
        discoverFlag: 'poi-castle-archive',
      },
    ],
  },
  {
    id: 'sugarcube_corner',
    name: 'Sugarcube Corner',
    regionId: 'heartlands',
    region: 'Heartlands',
    mapPrintedName: null,
    mapPlacement: 'sublocation',
    parentLocationId: 'ponyville',
    flaggedForReview: true,
    reviewNote:
      'Not printed as a standalone banner on the uploaded World Map; integrated as an eastern Ponyville Square bakery sub-location within the Heartlands to preserve Pinkie Pie, Mrs. Cake, quests, and player saves.',
    tagline: 'Ponyville Square bakery district & party planning headquarters',
    description:
      'Tucked along the eastern edge of Ponyville Square, warm cinnamon scents drift from striped awnings. Inside, Pinkie Pie keeps a secret filing cabinet of celebratory card tricks while Mrs. Cake frosts trays for Heartlands travelers.',
    mapX: 49.5,
    mapY: 59,
    connectedLocationIds: ['ponyville', 'sweet_apple_acres', 'fluttershys_cottage'],
    routeLabels: {
      ponyville: 'Ponyville Square Plaza',
      sweet_apple_acres: 'South Bakery Lane',
      fluttershys_cottage: 'Eastern Meadow Path',
    },
    geographicalFeatures: ['Ponyville Square eastern cottage district', 'Heartlands village lane'],
    palette: { primary: '#ec4899', secondary: '#fbbf24', skyTop: '#2c173d', skyBottom: '#5a245d' },
    unlockChapter: 1,
    storyOrder: 3,
    unlockHint: "Defeat Twilight Sparkle at Twilight's Castle",
    unlockCriteria: { requiredChapter: 1, requiredDefeatedNpcId: 'twilight_sparkle', requiredLocationId: 'twilights_castle' },
    npcIds: ['pinkie_pie', 'mrs_cake'],
    duelOpponentId: 'pinkie_pie',
    ambientChord: [329.63, 415.3, 493.88, 622.25],
    pois: [
      {
        id: 'poi-sugarcube-counter',
        name: 'Frosting Counter',
        description: 'Sample a batch of star-glazed cupcakes and find a hidden Party Cart card.',
        loreEntry:
          'Every Heartlands festival begins at the Frosting Counter, where recipe cards double as surprise duel reminders.',
        rewardBits: 40,
        rewardXp: 30,
        rewardCardId: 'SD01-ER03',
        discoverFlag: 'poi-sugarcube-counter',
      },
      {
        id: 'poi-sugarcube-loft',
        name: 'Party Cannon Loft',
        description: 'Inspect Pinkie’s emergency confetti stash and earn bonus Bits.',
        loreEntry:
          'Stocked with balloons, streamers, and colour-coded celebration charts for every resident of Ponyville Square.',
        rewardBits: 55,
        rewardXp: 25,
        discoverFlag: 'poi-sugarcube-loft',
      },
    ],
  },
  {
    id: 'carousel_boutique',
    name: 'Carousel Boutique',
    regionId: 'heartlands',
    region: 'Heartlands',
    mapPrintedName: 'CAROUSEL BOUTIQUE',
    mapPlacement: 'primary_banner',
    tagline: 'Haute couture pavilion inside the western Heartlands river bend',
    description:
      'Standing gracefully inside the southwest river curve near the wooden footbridge, Rarity’s striped pavilion brims with velvet drapes, sorted sapphires, and gem-trimmed card sleeves.',
    mapX: 25,
    mapY: 66,
    connectedLocationIds: ['ponyville', 'sweet_apple_acres'],
    routeLabels: {
      ponyville: 'Square Promenade',
      sweet_apple_acres: 'Riverside Meadow Path',
    },
    geographicalFeatures: ['Striped circular pavilion', 'Western Heartlands river bend', 'Wooden footbridge overlooking western orchards'],
    palette: { primary: '#6366f1', secondary: '#e879f9', skyTop: '#1a153a', skyBottom: '#392869' },
    unlockChapter: 1,
    storyOrder: 5,
    unlockHint: 'Defeat Applejack at Sweet Apple Acres',
    unlockCriteria: { requiredChapter: 1, requiredDefeatedNpcId: 'applejack', requiredLocationId: 'sweet_apple_acres' },
    npcIds: ['rarity', 'sweetie_belle'],
    duelOpponentId: 'rarity',
    ambientChord: [246.94, 311.13, 369.99, 466.16],
    pois: [
      {
        id: 'poi-boutique-gems',
        name: 'Sapphire Gem Chest',
        description: 'Admire Rarity’s sorted gemstones and collect an Everyday Carousel Boutique Scene.',
        loreEntry:
          'Each gem drawer is labelled by luster and harmony resonance—inspiring the filigree trim on Carousel card sleeves.',
        rewardBits: 45,
        rewardXp: 30,
        rewardCardId: 'SD01-ER06',
        discoverFlag: 'poi-boutique-gems',
      },
      {
        id: 'poi-boutique-footbridge',
        name: 'Western River Footbridge',
        description: 'Peer across the wooden bridge toward the locked orchard groves beyond the Heartlands river.',
        loreEntry:
          'Travelers pausing on this weathered timber footbridge can spot a distant red barn across the water, its orchard gate sealed by an old golden padlock.',
        isHiddenDiscovery: true,
        rewardBits: 50,
        rewardXp: 35,
        discoverFlag: 'poi-boutique-footbridge',
      },
    ],
  },
  {
    id: 'sweet_apple_acres',
    name: 'Sweet Apple Acres',
    regionId: 'heartlands',
    region: 'Heartlands',
    mapPrintedName: 'SWEET APPLE ACRES',
    mapPlacement: 'primary_banner',
    tagline: 'Sun-drenched Heartlands apple groves & twin red barns',
    description:
      'Twin red barns and rows of crisp apple trees stretch across the southern Heartlands river bank where the Apple Family trains honest, steadfast deck strategies.',
    mapX: 49,
    mapY: 72,
    connectedLocationIds: ['ponyville', 'carousel_boutique', 'sugarcube_corner', 'fluttershys_cottage'],
    routeLabels: {
      ponyville: 'Orchard Road North',
      carousel_boutique: 'Riverside Meadow Path',
      sugarcube_corner: 'Cider Delivery Lane',
      fluttershys_cottage: 'Eastern Creek Trail',
    },
    geographicalFeatures: ['Twin red barns', 'Southern apple orchards', 'Heartlands river fork'],
    palette: { primary: '#dc2626', secondary: '#f59e0b', skyTop: '#261a14', skyBottom: '#57361f' },
    unlockChapter: 1,
    storyOrder: 4,
    unlockHint: 'Defeat Pinkie Pie at Sugarcube Corner',
    unlockCriteria: { requiredChapter: 1, requiredDefeatedNpcId: 'pinkie_pie', requiredLocationId: 'sugarcube_corner' },
    npcIds: ['applejack', 'apple_bloom', 'big_mcintosh', 'granny_smith'],
    duelOpponentId: 'applejack',
    ambientChord: [220.0, 277.18, 329.63, 415.3],
    pois: [
      {
        id: 'poi-acres-barn',
        name: 'Red Harvest Barn',
        description: 'Help haul cider barrels between the twin barns and discover a Sweet Apple Acres Scene card.',
        loreEntry:
          'Raised by the Apple Family generations ago, the twin red barns shelter harvest presses, zap-apple jam jars, and friendly twilight card duels.',
        rewardBits: 50,
        rewardXp: 35,
        rewardCardId: 'SD01-ER04',
        discoverFlag: 'poi-acres-barn',
      },
      {
        id: 'poi-acres-riverbend',
        name: 'Heartlands Riverbend Orchard',
        description: 'Follow the sparkling southern stream where ripe apples glint beneath shady boughs.',
        loreEntry:
          'Fed by mountain snowmelt from Canterlot, this clear river nourishes Sweet Apple Acres before winding past the western edge of Wild Everfree.',
        isHiddenDiscovery: true,
        rewardBits: 45,
        rewardXp: 35,
        discoverFlag: 'poi-acres-riverbend',
      },
    ],
  },
  {
    id: 'fluttershys_cottage',
    name: "Fluttershy's Cottage",
    regionId: 'heartlands',
    region: 'Heartlands',
    mapPrintedName: null,
    mapPlacement: 'sublocation',
    parentLocationId: 'ponyville',
    flaggedForReview: true,
    reviewNote:
      'Not printed as a standalone banner on the uploaded World Map; positioned along the eastern Heartlands meadow path right beside the golden padlock bordering Wild Everfree to preserve Fluttershy, quests, and player saves.',
    tagline: 'Mossy meadow sanctuary bordering Wild Everfree',
    description:
      'Nestled along the quiet eastern meadow between Ponyville Square and the locked trail into The Everfree Forest, birdhouses sway from willow branches where woodland critters gather.',
    mapX: 59,
    mapY: 65,
    connectedLocationIds: ['ponyville', 'sweet_apple_acres', 'sugarcube_corner', 'everfree_forest', 'rainbow_falls'],
    routeLabels: {
      ponyville: 'Ponyville Meadow Path',
      sweet_apple_acres: 'South Orchard Creek',
      sugarcube_corner: 'Bakery Lane',
      everfree_forest: 'Locked Everfree Gate Trail',
      rainbow_falls: 'Eastern Foothill Sparkle Trail',
    },
    geographicalFeatures: ['Eastern Heartlands meadow', 'Border trail to Wild Everfree padlock', 'Woodland stream'],
    palette: { primary: '#10b981', secondary: '#facc15', skyTop: '#132a24', skyBottom: '#1f4e41' },
    unlockChapter: 1,
    storyOrder: 6,
    unlockHint: 'Defeat Rarity at Carousel Boutique',
    unlockCriteria: { requiredChapter: 1, requiredDefeatedNpcId: 'rarity', requiredLocationId: 'carousel_boutique' },
    npcIds: ['fluttershy'],
    duelOpponentId: 'fluttershy',
    ambientChord: [196.0, 246.94, 293.66, 369.99],
    pois: [
      {
        id: 'poi-cottage-meadow',
        name: 'Critter Tea Table',
        description: 'Share chamomile tea with Angel Bunny beside the eastern meadow and pick up a Cottage Scene card.',
        loreEntry:
          'Even the shyest woodland creatures feel safe here—though they always keep one ear turned toward the whispering canopy of Wild Everfree just past the meadow lock.',
        rewardBits: 45,
        rewardXp: 30,
        rewardCardId: 'SD01-ER02',
        discoverFlag: 'poi-cottage-meadow',
      },
    ],
  },
  {
    id: 'cloudsdale',
    name: 'Cloudsdale',
    regionId: 'upper_skyways',
    region: 'Upper Skyways',
    mapPrintedName: 'CLOUDSDALE',
    mapPlacement: 'primary_banner',
    tagline: 'Floating cloud city & Wonderbolt flight lanes of the Upper Skyways',
    description:
      'Classical towers rise from sculpted thunderclouds high in the Upper Skyways. Pegasi soar between bright rainbows that cascade straight down toward Rainbow Falls, while starlight balloon routes link westward to Canterlot.',
    mapX: 75.5,
    mapY: 18,
    connectedLocationIds: ['canterlot', 'rainbow_falls'],
    routeLabels: {
      canterlot: 'Eastern Starlight Balloon Skyway',
      rainbow_falls: 'Rainbow Cascade Descent',
    },
    geographicalFeatures: ['Floating cumulus citadel', 'Twin rainbow cascades', 'Pegasus flight lanes', 'Purple balloon mooring'],
    palette: { primary: '#0ea5e9', secondary: '#38bdf8', skyTop: '#0d2342', skyBottom: '#1c4b82' },
    unlockChapter: 2,
    storyOrder: 7,
    unlockHint: "Defeat Fluttershy at Fluttershy's Cottage",
    unlockCriteria: { requiredChapter: 2, requiredDefeatedNpcId: 'fluttershy', requiredLocationId: 'fluttershys_cottage' },
    npcIds: ['rainbow_dash', 'spitfire'],
    duelOpponentId: 'rainbow_dash',
    ambientChord: [293.66, 369.99, 440.0, 587.33],
    pois: [
      {
        id: 'poi-cloudsdale-colosseum',
        name: 'Sky Racing Colosseum',
        description: 'Inspect the Wonderbolt trophy pedestal and collect a Cloudominium Scene card.',
        loreEntry:
          'Anchored upon Cloudsdale’s tallest cumulus terrace, the Sky Racing Colosseum hosts high-tempo Pegasus card exhibitions between aerial drills.',
        rewardBits: 65,
        rewardXp: 50,
        rewardCardId: 'SD01-ER05',
        discoverFlag: 'poi-cloudsdale-colosseum',
      },
      {
        id: 'poi-cloudsdale-rainbow-head',
        name: 'Rainbow Cascade Overlook',
        description: 'Watch liquid spectrums spill over the southern cloud rim straight toward Rainbow Falls below.',
        loreEntry:
          'Weather-team pegasi tune the chromatic flow here each sunrise, feeding the radiant waterfalls that tumble down the eastern cliffs.',
        isHiddenDiscovery: true,
        rewardBits: 70,
        rewardXp: 55,
        discoverFlag: 'poi-cloudsdale-rainbow-head',
      },
    ],
  },
  {
    id: 'canterlot',
    name: 'Canterlot',
    regionId: 'canterlot',
    region: 'Canterlot',
    mapPrintedName: 'CANTERLOT',
    mapPlacement: 'primary_banner',
    tagline: 'Gilded mountain capital of Princess Celestia & Princess Luna',
    description:
      'Perched atop Equestria’s central peak above a silver waterfall, Canterlot’s golden-roofed citadel is reached via a winding cliff road and archway gate—and anchors the luminous starlight balloon routes to Cloudsdale and The Crystal Empire.',
    mapX: 52,
    mapY: 24,
    connectedLocationIds: ['ponyville', 'twilights_castle', 'cloudsdale', 'rainbow_falls', 'crystal_empire'],
    routeLabels: {
      ponyville: 'Winding Cliff Road',
      twilights_castle: 'Crystal Ridge Path',
      cloudsdale: 'Upper Skyways Balloon Route',
      rainbow_falls: 'Eastern Sparkle Sky-Path',
      crystal_empire: 'Northern Aurora Balloon Skyway',
    },
    geographicalFeatures: ['Central mountain peak palace', 'Silver cliff waterfall', 'Golden archway gate', 'Starlight balloon skyways'],
    palette: { primary: '#f59e0b', secondary: '#a855f7', skyTop: '#1f163b', skyBottom: '#4c2c69' },
    unlockChapter: 2,
    storyOrder: 8,
    unlockHint: 'Defeat Rainbow Dash in Cloudsdale',
    unlockCriteria: { requiredChapter: 2, requiredDefeatedNpcId: 'rainbow_dash', requiredLocationId: 'cloudsdale' },
    npcIds: ['princess_celestia', 'princess_luna'],
    duelOpponentId: 'princess_celestia',
    ambientChord: [261.63, 329.63, 392.0, 523.25],
    pois: [
      {
        id: 'poi-canterlot-archives',
        name: 'Royal Star Swirl Wing',
        description: 'Examine Star Swirl’s annotated scrolls and gain archival Harmony Bits.',
        loreEntry:
          'Vaulted beneath Canterlot’s golden spires, the Star Swirl Wing preserves centuries of royal decrees and original Harmony Archive seals.',
        rewardBits: 80,
        rewardXp: 60,
        rewardCardId: 'SD01-ER07',
        discoverFlag: 'poi-canterlot-archives',
      },
      {
        id: 'poi-canterlot-gardens',
        name: 'Royal Sculpture Gardens',
        description: 'Walk beneath marble hedges overlooking the Heartlands waterfall and uncover an ancient Harmony plaque.',
        loreEntry:
          'From the garden parapet, travelers can trace the entire Heartlands valley below—from Twilight’s Castle to the far edge of Wild Everfree.',
        rewardBits: 75,
        rewardXp: 55,
        discoverFlag: 'poi-canterlot-gardens',
      },
      {
        id: 'poi-canterlot-cliffgate',
        name: 'Golden Archway Cliff Gate',
        description: 'Inspect the ornate golden archway guarding Canterlot’s switchback mountain ascent.',
        loreEntry:
          'Carved where the winding cliff road crosses the waterfall mist, the Golden Archway welcomes every envoy climbing from Ponyville Square.',
        isHiddenDiscovery: true,
        rewardBits: 85,
        rewardXp: 60,
        discoverFlag: 'poi-canterlot-cliffgate',
      },
    ],
  },
  {
    id: 'everfree_forest',
    name: 'The Everfree Forest',
    regionId: 'wild_everfree',
    region: 'Wild Everfree',
    mapPrintedName: 'THE EVERFREE FOREST',
    mapPlacement: 'primary_banner',
    tagline: 'Misty untamed woods & ancient pillared ruins of Wild Everfree',
    description:
      'Beyond the golden padlock east of Ponyville’s meadow lies The Everfree Forest—a misty teal canopy sheltering Zecora’s lantern hut and two weathered pillared stone ruins.',
    mapX: 78,
    mapY: 75,
    connectedLocationIds: ['fluttershys_cottage', 'rainbow_falls'],
    routeLabels: {
      fluttershys_cottage: 'Eastern Meadow Gate Trail',
      rainbow_falls: 'Northern Emerald Ridge Path',
    },
    geographicalFeatures: ['Dense misty teal forest', 'Ancient weathered pillared stone ruins', 'Locked eastern Heartlands trail'],
    palette: { primary: '#4f46e5', secondary: '#2dd4bf', skyTop: '#0d1821', skyBottom: '#1b333a' },
    unlockChapter: 3,
    storyOrder: 9,
    unlockHint: 'Defeat Princess Celestia in Canterlot',
    unlockCriteria: { requiredChapter: 3, requiredDefeatedNpcId: 'princess_celestia', requiredLocationId: 'canterlot' },
    npcIds: ['zecora', 'discord'],
    duelOpponentId: 'zecora',
    ambientChord: [220.0, 261.63, 329.63, 392.0],
    pois: [
      {
        id: 'poi-everfree-hut',
        name: "Zecora's Herbal Cauldron",
        description: 'Study bottled moonlight remedies and uncover a Nightmare Night Square Scene.',
        loreEntry:
          'Hanging glass vials glow softly through the Everfree mist, warding off wild magic along the southern woodland footpaths.',
        rewardBits: 90,
        rewardXp: 70,
        rewardCardId: 'BP03-ER01',
        discoverFlag: 'poi-everfree-hut',
      },
      {
        id: 'poi-everfree-ruins',
        name: 'Ancient Pillared Ruins',
        description: 'Explore the weathered stone arches rising through the mist deep inside Wild Everfree.',
        loreEntry:
          'Two moss-draped colonnades stand silent beneath the canopy—remnants of an ancient castle where the earliest Elements of Harmony once rested.',
        isHiddenDiscovery: true,
        rewardBits: 110,
        rewardXp: 85,
        discoverFlag: 'poi-everfree-ruins',
      },
    ],
  },
  {
    id: 'rainbow_falls',
    name: 'Rainbow Falls',
    regionId: 'upper_skyways',
    region: 'Upper Skyways',
    mapPrintedName: 'RAINBOW FALLS',
    mapPlacement: 'primary_banner',
    tagline: 'Prismatic eastern cascades & Grand Harmony Qualifier bazaar',
    description:
      'Fed directly by rainbow streams pouring from Cloudsdale above, shimmering cascades tumble down emerald cliffs into open-air trading tables overlooking Wild Everfree.',
    mapX: 88,
    mapY: 39,
    connectedLocationIds: ['cloudsdale', 'canterlot', 'everfree_forest', 'fluttershys_cottage'],
    routeLabels: {
      cloudsdale: 'Rainbow Cascade Ascent',
      canterlot: 'Highland Skyway Trail',
      everfree_forest: 'Southern Canopy Descent',
      fluttershys_cottage: 'Western Foothill Sparkle Trail',
    },
    geographicalFeatures: ['Prismatic rainbow waterfall', 'Emerald terraced cliffs', 'Cloudsdale rainbow inflow'],
    palette: { primary: '#14b8a6', secondary: '#f97316', skyTop: '#13273b', skyBottom: '#235370' },
    unlockChapter: 3,
    storyOrder: 10,
    unlockHint: 'Defeat Zecora in The Everfree Forest',
    unlockCriteria: { requiredChapter: 3, requiredDefeatedNpcId: 'zecora', requiredLocationId: 'everfree_forest' },
    npcIds: ['discord', 'daring_do', 'rainbow_dash'],
    duelOpponentId: 'discord',
    ambientChord: [293.66, 369.99, 440.0, 554.37],
    pois: [
      {
        id: 'poi-falls-bazaar',
        name: 'Collectors Trading Pavilion',
        description: 'Swap stories with traveling collectors beside the mist and claim rare trading Bits.',
        loreEntry:
          'Merchants from Cloudsdale, Canterlot, and Ponyville meet beneath rainbow-tinted canopies here every season to trade rare Kayou folios.',
        rewardBits: 100,
        rewardXp: 75,
        discoverFlag: 'poi-falls-bazaar',
      },
      {
        id: 'poi-falls-cascade-pool',
        name: 'Prismatic Cascade Pool',
        description: 'Gather refracted dew beneath the rainbow falls where Cloudsdale’s streams meet the cliffs.',
        loreEntry:
          'Standing at the foot of the emerald cliffs, visitors can trace the rainbow ribbons all the way up to Cloudsdale’s floating towers.',
        isHiddenDiscovery: true,
        rewardBits: 95,
        rewardXp: 75,
        discoverFlag: 'poi-falls-cascade-pool',
      },
    ],
  },
  {
    id: 'crystal_empire',
    name: 'The Crystal Empire',
    regionId: 'frozen_north',
    region: 'Frozen North',
    mapPrintedName: 'THE CRYSTAL EMPIRE',
    mapPlacement: 'primary_banner',
    tagline: 'Aurora-crowned crystalline spires of the Frozen North',
    description:
      'Beyond jagged snow-capped peaks beneath shimmering green and violet auroras stands The Crystal Empire. Starlight balloon routes soar across the northern clouds from Canterlot straight to the Crystal Heart.',
    mapX: 21,
    mapY: 22,
    connectedLocationIds: ['canterlot'],
    routeLabels: {
      canterlot: 'Northern Aurora Balloon Skyway',
    },
    geographicalFeatures: ['Snow-capped alpine peaks', 'Green-violet aurora borealis', 'Crystalline palace spires', 'Northern balloon skyway'],
    palette: { primary: '#06b6d4', secondary: '#f472b6', skyTop: '#0c233a', skyBottom: '#1c4d70' },
    unlockChapter: 4,
    storyOrder: 11,
    unlockHint: 'Defeat Discord at Rainbow Falls',
    unlockCriteria: { requiredChapter: 4, requiredDefeatedNpcId: 'discord', requiredLocationId: 'rainbow_falls' },
    npcIds: ['princess_luna', 'princess_cadance', 'shining_armor', 'starlight_glimmer'],
    duelOpponentId: 'princess_luna',
    ambientChord: [349.23, 440.0, 523.25, 659.25],
    pois: [
      {
        id: 'poi-crystal-heart',
        name: 'Crystal Heart Plaza',
        description: 'Attune your deck to the Crystal Heart and claim a Hearth’s Warming Stage Scene.',
        loreEntry:
          'Radiating warmth across the Frozen North, the Crystal Heart shields the empire’s avenues from northern blizzards.',
        rewardBits: 110,
        rewardXp: 85,
        rewardCardId: 'BP04-ER01',
        discoverFlag: 'poi-crystal-heart',
      },
      {
        id: 'poi-crystal-spire',
        name: 'Aurora Observatory Balcony',
        description: 'Chart the green-violet northern auroras high above the Crystal Spire for bonus Archivist XP.',
        loreEntry:
          'From this crystalline balcony, Royal Astronomers track both the northern aurora ribbons and incoming starlight balloons from Canterlot.',
        rewardBits: 95,
        rewardXp: 80,
        discoverFlag: 'poi-crystal-spire',
      },
    ],
  },
];

// ============================================================================
// WORLD GEOGRAPHY & NAVIGATION HELPERS
// ============================================================================

export function getRegionById(regionId: RegionId | string): WorldRegion | undefined {
  return EQUESTRIA_REGIONS.find((r) => r.id === regionId);
}

export function getLocationById(locationId: LocationId | string): WorldLocation | undefined {
  return EQUESTRIA_LOCATIONS.find((l) => l.id === locationId);
}

export function getRegionForLocation(locationId: LocationId | string): WorldRegion | undefined {
  const loc = getLocationById(locationId);
  return loc ? getRegionById(loc.regionId) : undefined;
}

export function getLocationsInRegion(regionId: RegionId): WorldLocation[] {
  return EQUESTRIA_LOCATIONS.filter((l) => l.regionId === regionId);
}

export function isRegionUnlocked(regionId: RegionId, unlockedLocations: readonly LocationId[]): boolean {
  const region = getRegionById(regionId);
  if (!region) return false;
  return region.locationIds.some((id) => unlockedLocations.includes(id));
}

export function getUnlockedRegions(unlockedLocations: readonly LocationId[]): RegionId[] {
  return EQUESTRIA_REGIONS.filter((r) => isRegionUnlocked(r.id, unlockedLocations)).map((r) => r.id);
}

export function getLocationExplorationProgress(
  loc: WorldLocation,
  discoveredPois: readonly string[]
): { discovered: number; total: number; percent: number } {
  const total = loc.pois.length;
  if (total === 0) return { discovered: 0, total: 0, percent: 100 };
  const discovered = loc.pois.filter((p) => discoveredPois.includes(p.id)).length;
  return { discovered, total, percent: Math.round((discovered / total) * 100) };
}

export function getRegionExplorationProgress(
  regionId: RegionId,
  save: Pick<PlayerSaveState, 'unlockedLocations' | 'discoveredPois'>
): {
  unlockedCount: number;
  totalLocations: number;
  discoveredPois: number;
  totalPois: number;
  percent: number;
} {
  const locs = getLocationsInRegion(regionId);
  const unlockedCount = locs.filter((l) => save.unlockedLocations.includes(l.id)).length;
  const allPois = locs.flatMap((l) => l.pois);
  const discoveredPois = allPois.filter((p) => save.discoveredPois.includes(p.id)).length;
  const totalPois = allPois.length;
  const percent = totalPois > 0 ? Math.round((discoveredPois / totalPois) * 100) : 0;
  return { unlockedCount, totalLocations: locs.length, discoveredPois, totalPois, percent };
}

/**
 * Shortest valid geographical path between two map locations using only connected map routes.
 * Optionally restricts traversal to unlocked locations.
 */
export function findTravelRoute(
  fromId: LocationId,
  toId: LocationId,
  unlockedOnly?: readonly LocationId[]
): LocationId[] | null {
  if (fromId === toId) return [fromId];
  const allowed = unlockedOnly ? new Set(unlockedOnly) : null;
  const queue: LocationId[][] = [[fromId]];
  const visited = new Set<LocationId>([fromId]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const current = path[path.length - 1];
    const loc = getLocationById(current);
    if (!loc) continue;

    for (const next of loc.connectedLocationIds) {
      if (visited.has(next)) continue;
      if (allowed && next !== toId && !allowed.has(next)) continue;
      const nextPath = [...path, next];
      if (next === toId) return nextPath;
      visited.add(next);
      queue.push(nextPath);
    }
  }
  return null;
}
