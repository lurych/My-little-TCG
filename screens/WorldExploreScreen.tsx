import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type AnimationPlaybackControls,
} from 'motion/react';
import {
  Apple,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CakeSlice,
  Castle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Crosshair,
  Crown,
  Flame,
  Gem,
  Gift,
  Heart,
  HelpCircle,
  Lock,
  MapPin,
  Maximize2,
  MessageCircle,
  Navigation,
  Rainbow,
  ScrollText,
  Sparkles,
  Star,
  Sun,
  Swords,
  Trees,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { KayouCardView } from '../components/KayouCardView';
import { NpcPortrait } from '../components/NpcPortrait';
import { PonyAvatarSvg } from '../components/PonyAvatarSvg';
import { CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign';
import { cardDB } from '../data/cards/cardDatabase';
import { EQUESTRIA_NPCS, getNpcById } from '../data/characters/npcs';
import {
  EQUESTRIA_LOCATIONS,
  EQUESTRIA_REGIONS,
  getLocationById,
  getLocationExplorationProgress,
  getRegionById,
  getRegionExplorationProgress,
  isRegionUnlocked,
  UNLABELED_MAP_FEATURES,
  WORLD_MAP_IMAGE_URL,
} from '../data/locations/equestriaLocations';
import { EQUESTRIA_MAP_EASTER_EGGS, type MapEasterEgg } from '../data/locations/mapEasterEggs';
import { getEstimatedServerNowMs } from '../auth/authClient';
import { subscribeCmsRuntime } from '../game/cmsRuntimeRegistry';
import { getNpcDailyInteractionStatus } from '../game/dailyTaskManager';
import {
  getFriendshipRankInfo,
  getNextStoryMilestone,
  getQuestCategoryNormalized,
  getQuestStatus,
  getQuestTargetLocation,
  getQuestUnlockReasons,
  isNpcApproachableOnMap,
  isNpcUnlockedAsFriend,
  isQuestReadyToClaim,
  QuestStatus,
  resolveQuestNavigationPlan,
} from '../game/progressionManager';
import {
  buildAvatarJourneyPath,
  buildJourneySvgPathD,
  computeJourneyDurationMs,
  getNextUnlockedDestinationSuggestion,
  getPoiMapCoords,
  getPoiMapCoordsById,
  sampleJourneyAtProgress,
  type AvatarJourneyPath,
  type MapPoint,
  type PendingMapJourney,
} from '../game/worldMapTravel';
import { CardImageOverride, KayouCard } from '../types/card';
import {
  LocationId,
  PlayerSaveState,
  PointOfInterest,
  Quest,
  RegionId,
  UnlabeledMapFeature,
  WorldLocation,
} from '../types/rpg';
import { MysteryHubModal } from '../components/MysteryHubModal';
import { RegionCompletionCard } from '../components/RegionCompletionCard';
import { SecretChallengeModal } from '../components/SecretChallengeModal';
import {
  MYSTERY_CHAPTERS,
  MYSTERY_HUB_INFO,
  SECRET_CHALLENGES,
  SECRET_PATHS,
} from '../data/progression/mysteryAdventureData';
import { evaluateRegionCompletion } from '../data/progression/storyProgressionGates';
import {
  getMysteryState,
  isMysteryChapterComplete,
  isMysteryChapterUnlocked,
} from '../game/mysteryAdventureManager';

interface WorldExploreScreenProps {
  save: PlayerSaveState;
  customImages?: Record<string, CardImageOverride>;
  focusedPoiId?: string | null;
  onClearFocusedPoi?: () => void;
  pendingJourney?: PendingMapJourney | null;
  onClearPendingJourney?: () => void;
  onTravel: (locationId: LocationId) => void;
  onDiscoverPoi: (poi: PointOfInterest) => void;
  onDiscoverEasterEgg?: (egg: MapEasterEgg) => void;
  onInspectCard?: (card: KayouCard) => void;
  onTalkNpc: (npcId: string) => void;
  onChallengeNpc: (npcId: string) => void;
  onTrackQuest: (questId: string) => void;
  onGoToQuest: (quest: Quest) => void;
  onClaimQuest: (questId: string) => void;
  isRewardPending?: (rewardKey: string) => boolean;
  onOpenQuestInHub?: (questId: string) => void;
  onNavigate?: (tab: 'packs' | 'decks' | 'characters' | 'quests') => void;
  onVisitMysteryHub?: () => void;
  onDiscoverMysteryClue?: (clueId: string) => void;
  onDiscoverSecretPath?: (pathId: string) => void;
  onClaimMysteryChapter?: (chapterId: string) => void;
  onClaimRegionCompletion?: (regionId: RegionId) => void;
  onStartSecretBattle?: (challengeId: string) => void;
  startingSecretBattle?: boolean;
}

type MapLabelAnchor = 'top' | 'top-right' | 'bottom' | 'left' | 'right';

interface MapThemeStyle {
  icon: React.ComponentType<{ className?: string }>;
  shortLabel: string;
  labelPos: MapLabelAnchor;
  crestClass: string;
  accentTextClass: string;
}

interface MapCameraState {
  zoom: number;
  x: number; // translate3d X percentage (unscaled stage coords)
  y: number; // translate3d Y percentage (unscaled stage coords)
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 2.6;
const AREA_ZOOM = 2.15;
const DEFAULT_CAMERA: MapCameraState = { zoom: 1, x: 0, y: 0 };

function clampCameraPan(tx: number, ty: number, zoom: number): { x: number; y: number } {
  const minPan = Math.min(0, 100 - 100 * zoom);
  return {
    x: Math.max(minPan, Math.min(0, tx)),
    y: Math.max(minPan, Math.min(0, ty)),
  };
}

function computeCameraForPoint(mapX: number, mapY: number, zoom: number): MapCameraState {
  const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  if (clampedZoom <= 1.001) return DEFAULT_CAMERA;
  const clamped = clampCameraPan(50 - mapX * clampedZoom, 50 - mapY * clampedZoom, clampedZoom);
  return { zoom: clampedZoom, x: clamped.x, y: clamped.y };
}

function isQuestAssociatedWithLocation(quest: Quest, loc: WorldLocation, save: PlayerSaveState): boolean {
  if (getQuestTargetLocation(quest, save) === loc.id) return true;
  if (quest.locationId === loc.id) return true;
  if (quest.routeLocationIds?.includes(loc.id)) return true;
  for (const obj of quest.objectives) {
    if (obj.kind === 'visit_location' && obj.targetId === loc.id) return true;
    if (obj.kind === 'discover_poi' && obj.targetId !== 'any' && loc.pois.some((p) => p.id === obj.targetId)) {
      return true;
    }
    if (obj.kind === 'win_duel' || obj.kind === 'talk_npc') {
      const npc = getNpcById(obj.targetId);
      if (npc?.homeLocation === loc.id) return true;
    }
  }
  return false;
}

const LOCATION_MAP_STYLES: Record<LocationId, MapThemeStyle> = {
  crystal_empire: {
    icon: Gem,
    shortLabel: 'Crystal Empire',
    labelPos: 'top',
    crestClass: 'border-cyan-300/80 bg-[#0b2540]/86 text-cyan-200',
    accentTextClass: 'text-cyan-100',
  },
  canterlot: {
    icon: Crown,
    shortLabel: 'Canterlot',
    labelPos: 'bottom',
    crestClass: 'border-amber-300/85 bg-[#251447]/88 text-amber-200',
    accentTextClass: 'text-amber-100',
  },
  cloudsdale: {
    icon: Cloud,
    shortLabel: 'Cloudsdale',
    labelPos: 'bottom',
    crestClass: 'border-sky-300/85 bg-[#0f2d56]/86 text-sky-200',
    accentTextClass: 'text-sky-100',
  },
  rainbow_falls: {
    icon: Rainbow,
    shortLabel: 'Rainbow Falls',
    labelPos: 'left',
    crestClass: 'border-teal-300/85 bg-[#102d40]/86 text-teal-200',
    accentTextClass: 'text-teal-50',
  },
  twilights_castle: {
    icon: Star,
    shortLabel: "Twilight's Castle",
    labelPos: 'left',
    crestClass: 'border-violet-300/85 bg-[#23144d]/88 text-violet-200',
    accentTextClass: 'text-violet-100',
  },
  ponyville: {
    icon: Castle,
    shortLabel: 'Ponyville',
    labelPos: 'left',
    crestClass: 'border-amber-300/85 bg-[#261c42]/88 text-amber-200',
    accentTextClass: 'text-amber-50',
  },
  sugarcube_corner: {
    icon: CakeSlice,
    shortLabel: 'Sugarcube',
    labelPos: 'top-right',
    crestClass: 'border-pink-300/80 bg-[#3a1638]/86 text-pink-200',
    accentTextClass: 'text-pink-100',
  },
  carousel_boutique: {
    icon: Sparkles,
    shortLabel: 'Carousel',
    labelPos: 'bottom',
    crestClass: 'border-fuchsia-300/80 bg-[#271447]/86 text-fuchsia-200',
    accentTextClass: 'text-fuchsia-100',
  },
  sweet_apple_acres: {
    icon: Apple,
    shortLabel: 'Apple Acres',
    labelPos: 'bottom',
    crestClass: 'border-amber-300/80 bg-[#3b1c14]/86 text-amber-200',
    accentTextClass: 'text-amber-100',
  },
  fluttershys_cottage: {
    icon: Trees,
    shortLabel: "Fluttershy's",
    labelPos: 'right',
    crestClass: 'border-emerald-300/80 bg-[#123026]/86 text-emerald-200',
    accentTextClass: 'text-emerald-100',
  },
  everfree_forest: {
    icon: Flame,
    shortLabel: 'Everfree Forest',
    labelPos: 'bottom',
    crestClass: 'border-teal-300/80 bg-[#0d2124]/88 text-teal-200',
    accentTextClass: 'text-teal-100',
  },
};

type MarkerPriorityState = 'ready_to_claim' | 'tracked' | 'active' | 'available' | 'completed' | 'locked';

function computeMarkerState(quests: Quest[], save: PlayerSaveState): MarkerPriorityState | null {
  if (quests.length === 0) return null;
  if (quests.some((q) => getQuestStatus(q, save) === 'ready_to_claim')) return 'ready_to_claim';
  if (
    quests.some(
      (q) =>
        q.id === save.trackedQuestId &&
        getQuestStatus(q, save) !== 'completed' &&
        getQuestStatus(q, save) !== 'locked'
    )
  ) {
    return 'tracked';
  }
  if (quests.some((q) => getQuestStatus(q, save) === 'active')) return 'active';
  if (quests.some((q) => getQuestStatus(q, save) === 'available')) return 'available';
  if (quests.every((q) => getQuestStatus(q, save) === 'completed')) return 'completed';
  return 'locked';
}

function formatQuestStatusLabel(status: QuestStatus, isTracked: boolean): string {
  if (status === 'ready_to_claim') return 'Ready to Claim';
  if (status === 'completed') return 'Completed';
  if (status === 'locked') return 'Locked';
  if (isTracked) return 'Tracked';
  if (status === 'active') return 'In Progress';
  return 'Available';
}

function formatQuestCategoryLabel(quest: Quest): string {
  const cat = getQuestCategoryNormalized(quest);
  if (cat === 'main') return 'Main Story';
  if (cat === 'character') return 'Character';
  if (cat === 'exploration') return 'Exploration';
  return 'Side Quest';
}

export const WorldExploreScreen: React.FC<WorldExploreScreenProps> = ({
  save,
  customImages = {},
  focusedPoiId,
  onClearFocusedPoi,
  pendingJourney,
  onClearPendingJourney,
  onTravel,
  onDiscoverPoi,
  onDiscoverEasterEgg,
  onInspectCard,
  onTalkNpc,
  onChallengeNpc,
  onTrackQuest,
  onGoToQuest,
  onClaimQuest,
  isRewardPending,
  onOpenQuestInHub,
  onNavigate,
  onVisitMysteryHub,
  onDiscoverMysteryClue,
  onDiscoverSecretPath,
  onClaimMysteryChapter,
  onClaimRegionCompletion,
  onStartSecretBattle,
  startingSecretBattle = false,
}) => {
  const initialAvatarLoc =
    EQUESTRIA_LOCATIONS.find((l) => l.id === (pendingJourney?.fromLocationId ?? save.currentLocation)) ??
    EQUESTRIA_LOCATIONS[0];

  const [cmsTick, setCmsTick] = useState(0);
  const [journalTab, setJournalTab] = useState<'active' | 'available' | 'here' | 'completed'>('active');
  const [areaQuestFilter, setAreaQuestFilter] = useState<'all' | 'open' | 'done'>('all');
  const [mobileJournalOpen, setMobileJournalOpen] = useState(true);
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<RegionId | 'all'>('all');
  const [focusedLocationId, setFocusedLocationId] = useState<LocationId | null>(null);
  const [inspectedUnlabeled, setInspectedUnlabeled] = useState<UnlabeledMapFeature | null>(null);
  const [mysteryHubOpen, setMysteryHubOpen] = useState(false);
  const [selectedSecretChallengeId, setSelectedSecretChallengeId] = useState<string | null>(null);
  const [camera, setCamera] = useState<MapCameraState>(DEFAULT_CAMERA);
  const [isDragging, setIsDragging] = useState(false);
  const [revealedEggModal, setRevealedEggModal] = useState<{
    egg: MapEasterEgg;
    newlyFound: boolean;
    wasNewCard: boolean;
  } | null>(null);
  const [sparkleBurst, setSparkleBurst] = useState<{ id: number; x: number; y: number } | null>(null);
  const [showSecretsAlmanac, setShowSecretsAlmanac] = useState(false);

  const mysteryState = useMemo(() => getMysteryState(save), [save]);
  const discoveredSecretPaths = useMemo(
    () => SECRET_PATHS.filter((p) => mysteryState.discoveredPathIds.includes(p.id)),
    [mysteryState.discoveredPathIds]
  );
  const hasMysteryClaimable = useMemo(
    () =>
      MYSTERY_CHAPTERS.some(
        (ch) =>
          !mysteryState.claimedMysteryChapterIds.includes(ch.id) &&
          isMysteryChapterUnlocked(ch, save) &&
          isMysteryChapterComplete(ch, save)
      ),
    [mysteryState.claimedMysteryChapterIds, save]
  );

  // Interactive Pony Avatar state & Framer Motion values on the World Map
  const avatarX = useMotionValue(initialAvatarLoc.mapX);
  const avatarY = useMotionValue(initialAvatarLoc.mapY);
  const avatarLeft = useTransform(avatarX, (v) => `${v}%`);
  const avatarTop = useTransform(avatarY, (v) => `${v}%`);
  const journeyProgress = useMotionValue(0);
  const rawAvatarTilt = useMotionValue(0);
  const avatarTilt = useSpring(rawAvatarTilt, { stiffness: 260, damping: 22, mass: 0.7 });

  const [avatarFacing, setAvatarFacing] = useState<'left' | 'right'>('right');
  const [avatarLocationId, setAvatarLocationId] = useState<LocationId>(initialAvatarLoc.id);
  const [avatarPoiId, setAvatarPoiId] = useState<string | null>(null);
  const [activeJourney, setActiveJourney] = useState<{
    id: number;
    path: AvatarJourneyPath;
    svgPathD: string;
    reason: string;
    newlyUnlocked?: boolean;
  } | null>(null);
  const [trailSparkles, setTrailSparkles] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const [journeyNotice, setJourneyNotice] = useState<{
    text: string;
    newlyUnlocked?: boolean;
    destId: LocationId;
  } | null>(null);
  const [newlyUnlockedHighlightId, setNewlyUnlockedHighlightId] = useState<LocationId | null>(null);

  const mapStageRef = useRef<HTMLDivElement | null>(null);
  const lastDragMovedRef = useRef(false);
  const sparkleTimerRef = useRef<number | null>(null);
  const modalDelayTimerRef = useRef<number | null>(null);
  const journeyAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const journeySeqRef = useRef(0);
  const journeyNoticeTimerRef = useRef<number | null>(null);
  const unlockHighlightTimerRef = useRef<number | null>(null);
  const trailSparkleIdRef = useRef(1);
  const lastSparkleDropAtRef = useRef(0);
  const avatarPosRef = useRef<MapPoint>({ x: initialAvatarLoc.mapX, y: initialAvatarLoc.mapY });
  const avatarFacingRef = useRef<'left' | 'right'>('right');
  const avatarLocationRef = useRef<LocationId>(initialAvatarLoc.id);
  const isJourneyActiveRef = useRef(false);
  const prevUnlockedRef = useRef<LocationId[]>(save.unlockedLocations);
  const prevCompletedQuestsRef = useRef<string[]>(save.completedQuests);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => subscribeCmsRuntime(() => setCmsTick((t) => t + 1)), []);

  useEffect(() => {
    return () => {
      if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
      if (modalDelayTimerRef.current) window.clearTimeout(modalDelayTimerRef.current);
      if (journeyNoticeTimerRef.current) window.clearTimeout(journeyNoticeTimerRef.current);
      if (unlockHighlightTimerRef.current) window.clearTimeout(unlockHighlightTimerRef.current);
      if (journeyAnimRef.current) journeyAnimRef.current.stop();
    };
  }, []);

  const discoveredEasterEggSet = useMemo(
    () => new Set(save.discoveredEasterEggs ?? []),
    [save.discoveredEasterEggs]
  );
  const discoveredEasterEggsCount = useMemo(
    () => EQUESTRIA_MAP_EASTER_EGGS.filter((egg) => discoveredEasterEggSet.has(egg.id)).length,
    [discoveredEasterEggSet]
  );

  const orderedLocations = useMemo(
    () => [...EQUESTRIA_LOCATIONS].sort((a, b) => (a.storyOrder ?? 99) - (b.storyOrder ?? 99)),
    [cmsTick]
  );

  const activeLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === save.currentLocation) ?? EQUESTRIA_LOCATIONS[0];
  const activeRegion = getRegionById(activeLoc.regionId);
  const activeLocExplore = getLocationExplorationProgress(activeLoc, save.discoveredPois);
  const duelOpponent = activeLoc.duelOpponentId ? getNpcById(activeLoc.duelOpponentId) : null;
  const defeatedIds = save.defeatedNpcIds ?? [];
  const unlockedRegionsCount = useMemo(
    () => EQUESTRIA_REGIONS.filter((r) => isRegionUnlocked(r.id, save.unlockedLocations)).length,
    [save.unlockedLocations, cmsTick]
  );
  const totalPoisCount = useMemo(
    () => EQUESTRIA_LOCATIONS.reduce((sum, l) => sum + l.pois.length, 0),
    [cmsTick]
  );

  const currentChapterSpec =
    CAMPAIGN_CHAPTERS.find((c) => c.number === save.campaignChapter) ??
    CAMPAIGN_CHAPTERS[CAMPAIGN_CHAPTERS.length - 1];
  const nextMilestone = useMemo(() => getNextStoryMilestone(save), [save, cmsTick]);
  const nextMilestoneNpc = nextMilestone ? getNpcById(nextMilestone.npcId) : null;
  const nextMilestoneLoc = nextMilestone
    ? EQUESTRIA_LOCATIONS.find((l) => l.id === nextMilestone.locationId)
    : undefined;
  const befriendedCount = EQUESTRIA_NPCS.filter((n) => isNpcUnlockedAsFriend(n, save)).length;

  const questEntries = useMemo(
    () =>
      QUESTS.map((quest) => ({
        quest,
        status: getQuestStatus(quest, save),
        targetLocation: getQuestTargetLocation(quest, save),
      })),
    [save, cmsTick]
  );

  const trackedQuest = useMemo(
    () => QUESTS.find((q) => q.id === save.trackedQuestId && getQuestStatus(q, save) !== 'completed') ?? null,
    [save, cmsTick]
  );
  const trackedTargetLocId = useMemo(
    () => (trackedQuest ? getQuestTargetLocation(trackedQuest, save) : null),
    [trackedQuest, save]
  );
  const trackedTargetLoc = useMemo(
    () => EQUESTRIA_LOCATIONS.find((l) => l.id === trackedTargetLocId),
    [trackedTargetLocId, cmsTick]
  );

  const rankQuest = useCallback(
    (q: Quest): number => {
      const s = getQuestStatus(q, save);
      if (s === 'ready_to_claim') return 0;
      if (q.id === save.trackedQuestId && s !== 'completed' && s !== 'locked') return 1;
      if (s === 'active') return 2;
      if (s === 'available') return 3;
      if (s === 'locked') return 4;
      return 5;
    },
    [save]
  );

  // Complete list of all quests associated with each location (target, home, route, or objectives)
  const allQuestsByLocation = useMemo(() => {
    const map = new Map<LocationId, Quest[]>();
    for (const loc of EQUESTRIA_LOCATIONS) {
      const associated = QUESTS.filter((q) => isQuestAssociatedWithLocation(q, loc, save)).sort((a, b) => {
        const ra = rankQuest(a);
        const rb = rankQuest(b);
        if (ra !== rb) return ra - rb;
        const primaryA = getQuestTargetLocation(a, save) === loc.id ? 0 : 1;
        const primaryB = getQuestTargetLocation(b, save) === loc.id ? 0 : 1;
        if (primaryA !== primaryB) return primaryA - primaryB;
        return a.chapter - b.chapter;
      });
      map.set(loc.id, associated);
    }
    return map;
  }, [save, cmsTick, rankQuest]);

  // Primary-target quests for map badge priority markers
  const primaryQuestsByLocation = useMemo(() => {
    const map = new Map<LocationId, Quest[]>();
    for (const loc of EQUESTRIA_LOCATIONS) {
      map.set(loc.id, []);
    }
    for (const entry of questEntries) {
      const bucket = map.get(entry.targetLocation);
      if (bucket) bucket.push(entry.quest);
    }
    return map;
  }, [questEntries, cmsTick]);

  const activeQuests = useMemo(
    () =>
      questEntries
        .filter((e) => e.status === 'active' || e.status === 'ready_to_claim')
        .sort((a, b) => Number(b.quest.id === save.trackedQuestId) - Number(a.quest.id === save.trackedQuestId))
        .map((e) => e.quest),
    [questEntries, save.trackedQuestId]
  );

  const availableQuests = useMemo(
    () => questEntries.filter((e) => e.status === 'available' || e.status === 'ready_to_claim').map((e) => e.quest),
    [questEntries]
  );

  const completedQuests = useMemo(
    () => questEntries.filter((e) => e.status === 'completed').map((e) => e.quest),
    [questEntries]
  );

  const questsAtCurrentLocation = useMemo(
    () =>
      (allQuestsByLocation.get(activeLoc.id) ?? []).filter((q) => {
        const st = getQuestStatus(q, save);
        return st !== 'completed' && st !== 'locked';
      }),
    [allQuestsByLocation, activeLoc.id, save]
  );

  const displayedJournalQuests =
    journalTab === 'completed'
      ? completedQuests
      : journalTab === 'available'
        ? availableQuests
        : journalTab === 'here'
          ? questsAtCurrentLocation
          : activeQuests;

  const focusedLoc = focusedLocationId ? getLocationById(focusedLocationId) ?? null : null;
  const focusedLocUnlocked = focusedLoc ? save.unlockedLocations.includes(focusedLoc.id) : false;
  const focusedLocQuests = useMemo(
    () => (focusedLocationId ? allQuestsByLocation.get(focusedLocationId) ?? [] : []),
    [focusedLocationId, allQuestsByLocation]
  );
  const focusedOpenQuests = useMemo(
    () =>
      focusedLocQuests.filter((q) => {
        const st = getQuestStatus(q, save);
        return st !== 'completed';
      }),
    [focusedLocQuests, save]
  );
  const focusedDoneQuests = useMemo(
    () => focusedLocQuests.filter((q) => getQuestStatus(q, save) === 'completed'),
    [focusedLocQuests, save]
  );
  const displayedFocusedQuests =
    areaQuestFilter === 'open'
      ? focusedOpenQuests
      : areaQuestFilter === 'done'
        ? focusedDoneQuests
        : focusedLocQuests;

  const filteredStripLocations = useMemo(
    () =>
      selectedRegionFilter === 'all'
        ? orderedLocations
        : orderedLocations.filter((l) => l.regionId === selectedRegionFilter),
    [orderedLocations, selectedRegionFilter]
  );

  const nextDestSuggestion = useMemo(
    () => getNextUnlockedDestinationSuggestion(save),
    [save, cmsTick]
  );

  const triggerSparkleBurst = useCallback(
    (x: number, y: number) => {
      if (save.settings.reducedMotion) return;
      if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
      setSparkleBurst({ id: Date.now(), x, y });
      sparkleTimerRef.current = window.setTimeout(() => {
        setSparkleBurst(null);
      }, 900);
    },
    [save.settings.reducedMotion]
  );

  const showTimedJourneyNotice = useCallback((text: string, destId: LocationId, newlyUnlocked?: boolean) => {
    if (journeyNoticeTimerRef.current) window.clearTimeout(journeyNoticeTimerRef.current);
    setJourneyNotice({ text, destId, newlyUnlocked });
    journeyNoticeTimerRef.current = window.setTimeout(() => {
      setJourneyNotice(null);
    }, newlyUnlocked ? 4200 : 2800);
  }, []);

  const flashUnlockedHighlight = useCallback((locId: LocationId) => {
    if (unlockHighlightTimerRef.current) window.clearTimeout(unlockHighlightTimerRef.current);
    setNewlyUnlockedHighlightId(locId);
    unlockHighlightTimerRef.current = window.setTimeout(() => {
      setNewlyUnlockedHighlightId((cur) => (cur === locId ? null : cur));
    }, 6500);
  }, []);

  const startAvatarJourney = useCallback(
    (opts: {
      toLocationId: LocationId;
      targetPoiId?: string | null;
      reason?: string;
      newlyUnlocked?: boolean;
      fromLocationIdOverride?: LocationId;
      zoom?: number;
      onArrived?: () => void;
    }) => {
      const targetLoc = getLocationById(opts.toLocationId);
      if (!targetLoc) return;
      if (!save.unlockedLocations.includes(opts.toLocationId)) return;

      if (journeyAnimRef.current) {
        journeyAnimRef.current.stop();
        journeyAnimRef.current = null;
      }
      const seq = ++journeySeqRef.current;

      const fromLocId = opts.fromLocationIdOverride ?? avatarLocationRef.current ?? save.currentLocation;
      const fromLoc = getLocationById(fromLocId) ?? activeLoc;
      const startPoint: MapPoint =
        opts.fromLocationIdOverride && opts.fromLocationIdOverride !== avatarLocationRef.current
          ? { x: fromLoc.mapX, y: fromLoc.mapY }
          : avatarPosRef.current;

      const path = buildAvatarJourneyPath({
        startPoint,
        fromLocationId: fromLocId,
        toLocationId: opts.toLocationId,
        unlockedLocations: save.unlockedLocations,
        targetPoiId: opts.targetPoiId ?? null,
      });

      const destPoint = path.samples[path.samples.length - 1] ?? { x: targetLoc.mapX, y: targetLoc.mapY };
      const finalZoom = opts.zoom ?? (opts.targetPoiId ? 2.25 : AREA_ZOOM);
      const arrivalText =
        opts.reason ??
        (opts.newlyUnlocked ? `New Area Unlocked — Arrived at ${targetLoc.name}` : `Arrived at ${targetLoc.name}`);

      setInspectedUnlabeled(null);
      setAreaQuestFilter('all');
      setMobileJournalOpen(true);

      if (opts.newlyUnlocked) {
        flashUnlockedHighlight(opts.toLocationId);
      }

      // Reduced motion or already at the exact target coordinate -> crisp instant snap
      if (save.settings.reducedMotion || path.totalLength < 0.6) {
        isJourneyActiveRef.current = false;
        setActiveJourney(null);
        setTrailSparkles([]);
        avatarPosRef.current = destPoint;
        avatarLocationRef.current = opts.toLocationId;
        avatarX.set(destPoint.x);
        avatarY.set(destPoint.y);
        rawAvatarTilt.set(0);
        journeyProgress.set(1);
        setAvatarLocationId(opts.toLocationId);
        setAvatarPoiId(opts.targetPoiId ?? null);
        setFocusedLocationId(opts.toLocationId);
        setCamera(computeCameraForPoint(destPoint.x, destPoint.y, finalZoom));
        if (save.currentLocation !== opts.toLocationId) {
          onTravel(opts.toLocationId);
        }
        if (opts.newlyUnlocked) {
          soundEngine.playStoryPromote();
        } else {
          soundEngine.playCardSelect();
        }
        if (opts.reason || opts.newlyUnlocked) {
          showTimedJourneyNotice(arrivalText, opts.toLocationId, opts.newlyUnlocked);
        }
        opts.onArrived?.();
        return;
      }

      // Smooth Framer Motion pony journey along curved Equestria routes
      if (opts.newlyUnlocked) {
        soundEngine.playStoryPromote();
      } else {
        soundEngine.playCardSelect();
      }

      // Frame camera so player watches their pony travel along the path
      if (path.totalLength > 26) {
        const midX = (startPoint.x + destPoint.x) / 2;
        const midY = (startPoint.y + destPoint.y) / 2;
        const overviewZoom = path.totalLength > 52 ? 1.0 : 1.35;
        setCamera(overviewZoom <= 1.02 ? DEFAULT_CAMERA : computeCameraForPoint(midX, midY, overviewZoom));
      } else {
        setCamera(computeCameraForPoint(destPoint.x, destPoint.y, finalZoom));
      }

      isJourneyActiveRef.current = true;
      setTrailSparkles([]);
      lastSparkleDropAtRef.current = 0;

      const travelLabel = opts.newlyUnlocked
        ? `New Area Unlocked! Moving to ${targetLoc.name}...`
        : opts.targetPoiId
          ? opts.reason ?? `Trotting to landmark in ${targetLoc.name}...`
          : `Traveling to ${targetLoc.name}...`;

      const svgPathD = buildJourneySvgPathD(path.samples);
      avatarX.set(startPoint.x);
      avatarY.set(startPoint.y);
      rawAvatarTilt.set(0);
      journeyProgress.set(0);

      setActiveJourney({
        id: seq,
        path,
        svgPathD,
        reason: travelLabel,
        newlyUnlocked: opts.newlyUnlocked,
      });

      const durationSec = computeJourneyDurationMs(path.totalLength) / 1000;

      journeyAnimRef.current = animate(journeyProgress, 1, {
        duration: durationSec,
        ease: [0.42, 0, 0.22, 1],
        onUpdate: (latest) => {
          if (seq !== journeySeqRef.current) return;
          const sample = sampleJourneyAtProgress(path, latest, false);

          avatarPosRef.current = { x: sample.x, y: sample.y };
          avatarX.set(sample.x);
          avatarY.set(sample.y);

          // Gentle spring-smoothed banking tilt along climbing/descending curved paths
          const slopeTilt = Math.max(-10, Math.min(10, sample.dy * 10));
          rawAvatarTilt.set(latest > 0.92 ? 0 : slopeTilt);

          if (Math.abs(sample.dx) > 0.04) {
            const nextFacing: 'left' | 'right' = sample.dx < 0 ? 'left' : 'right';
            if (nextFacing !== avatarFacingRef.current) {
              avatarFacingRef.current = nextFacing;
              setAvatarFacing(nextFacing);
            }
          }

          // Drop lightweight starlight/hoofprint sparkles along the path
          const now = performance.now();
          if (latest < 0.95 && now - lastSparkleDropAtRef.current >= 90) {
            lastSparkleDropAtRef.current = now;
            const sid = trailSparkleIdRef.current++;
            setTrailSparkles((prev) => [...prev.slice(-8), { id: sid, x: sample.x, y: sample.y }]);
          }
        },
        onComplete: () => {
          if (seq !== journeySeqRef.current) return;

          // Journey complete — land cleanly with sparkle burst & focus destination
          journeyAnimRef.current = null;
          isJourneyActiveRef.current = false;
          avatarPosRef.current = destPoint;
          avatarLocationRef.current = opts.toLocationId;
          avatarX.set(destPoint.x);
          avatarY.set(destPoint.y);
          rawAvatarTilt.set(0);
          journeyProgress.set(1);

          setAvatarLocationId(opts.toLocationId);
          setAvatarPoiId(opts.targetPoiId ?? null);
          setActiveJourney(null);
          setFocusedLocationId(opts.toLocationId);
          setCamera(computeCameraForPoint(destPoint.x, destPoint.y, finalZoom));
          triggerSparkleBurst(destPoint.x, destPoint.y);

          if (save.currentLocation !== opts.toLocationId) {
            onTravel(opts.toLocationId);
          }

          showTimedJourneyNotice(arrivalText, opts.toLocationId, opts.newlyUnlocked);
          opts.onArrived?.();

          window.setTimeout(() => {
            if (seq === journeySeqRef.current) {
              setTrailSparkles([]);
            }
          }, 680);
        },
      });
    },
    [
      activeLoc,
      avatarX,
      avatarY,
      flashUnlockedHighlight,
      journeyProgress,
      onTravel,
      rawAvatarTilt,
      save.currentLocation,
      save.settings.reducedMotion,
      save.unlockedLocations,
      showTimedJourneyNotice,
      triggerSparkleBurst,
    ]
  );

  const handleResetView = useCallback(() => {
    soundEngine.playClick();
    setCamera(DEFAULT_CAMERA);
    setFocusedLocationId(null);
    setInspectedUnlabeled(null);
    setSelectedRegionFilter('all');
  }, []);

  const handleFocusLocation = useCallback(
    (locId: LocationId, options?: { skipTravel?: boolean; zoom?: number }) => {
      const target = getLocationById(locId);
      if (!target) return;
      const isUnlocked = save.unlockedLocations.includes(locId);

      if (!options?.skipTravel && isUnlocked) {
        startAvatarJourney({
          toLocationId: locId,
          targetPoiId: null,
          zoom: options?.zoom,
          reason: `Arrived at ${target.name}`,
        });
        return;
      }

      soundEngine.playCardSelect();
      setInspectedUnlabeled(null);
      setFocusedLocationId(locId);
      setAreaQuestFilter('all');
      setMobileJournalOpen(true);
      setCamera(computeCameraForPoint(target.mapX, target.mapY, options?.zoom ?? AREA_ZOOM));
    },
    [save.unlockedLocations, startAvatarJourney]
  );

  const handleMoveToPoi = useCallback(
    (loc: WorldLocation, poi: PointOfInterest) => {
      if (!save.unlockedLocations.includes(loc.id)) return;
      const alreadyDiscovered = save.discoveredPois.includes(poi.id);
      startAvatarJourney({
        toLocationId: loc.id,
        targetPoiId: poi.id,
        reason: alreadyDiscovered ? `Visiting ${poi.name}` : `Discovered ${poi.name}!`,
        onArrived: () => {
          if (!alreadyDiscovered && !isRewardPending?.(`poi:${poi.id}`)) {
            onDiscoverPoi(poi);
          }
        },
      });
    },
    [isRewardPending, onDiscoverPoi, save.discoveredPois, save.unlockedLocations, startAvatarJourney]
  );

  const handleCenterOnAvatar = useCallback(() => {
    soundEngine.playClick();
    setInspectedUnlabeled(null);
    setFocusedLocationId(avatarLocationRef.current);
    setCamera(computeCameraForPoint(avatarPosRef.current.x, avatarPosRef.current.y, AREA_ZOOM));
  }, []);

  const handleSelectRegion = useCallback(
    (regionId: RegionId | 'all') => {
      soundEngine.playClick();
      setSelectedRegionFilter(regionId);
      setInspectedUnlabeled(null);
      if (regionId === 'all') {
        setFocusedLocationId(null);
        setCamera(DEFAULT_CAMERA);
        return;
      }
      const regionLocs = EQUESTRIA_LOCATIONS.filter((l) => l.regionId === regionId);
      if (regionLocs.length === 1) {
        const only = regionLocs[0];
        setFocusedLocationId(only.id);
        setAreaQuestFilter('all');
        setMobileJournalOpen(true);
        setCamera(computeCameraForPoint(only.mapX, only.mapY, 2.05));
        return;
      }
      if (regionLocs.length > 1) {
        const avgX = regionLocs.reduce((s, l) => s + l.mapX, 0) / regionLocs.length;
        const avgY = regionLocs.reduce((s, l) => s + l.mapY, 0) / regionLocs.length;
        setFocusedLocationId(null);
        setCamera(computeCameraForPoint(avgX, avgY, regionId === 'heartlands' ? 1.65 : 1.85));
      }
    },
    []
  );

  const handleAdjustZoom = useCallback((delta: number) => {
    soundEngine.playClick();
    setCamera((prev) => {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev.zoom + delta).toFixed(2))));
      if (nextZoom <= 1.02) {
        setFocusedLocationId(null);
        return DEFAULT_CAMERA;
      }
      const centerX = (50 - prev.x) / prev.zoom;
      const centerY = (50 - prev.y) / prev.zoom;
      return computeCameraForPoint(centerX, centerY, nextZoom);
    });
  }, []);

  const handleEasterEggClick = useCallback(
    (egg: MapEasterEgg, e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (lastDragMovedRef.current) {
        lastDragMovedRef.current = false;
        return;
      }
      const alreadyFound = discoveredEasterEggSet.has(egg.id);
      const wasNewCard = (save.collection[egg.rewardCardId] ?? 0) <= 0;

      triggerSparkleBurst(egg.mapX, egg.mapY);

      if (!alreadyFound) {
        onDiscoverEasterEgg?.(egg);
      } else {
        soundEngine.playCardSelect();
      }

      if (modalDelayTimerRef.current) window.clearTimeout(modalDelayTimerRef.current);
      const delayMs = !alreadyFound && !save.settings.reducedMotion ? 260 : 0;
      if (delayMs > 0) {
        modalDelayTimerRef.current = window.setTimeout(() => {
          setRevealedEggModal({ egg, newlyFound: !alreadyFound, wasNewCard });
        }, delayMs);
      } else {
        setRevealedEggModal({ egg, newlyFound: !alreadyFound, wasNewCard });
      }
    },
    [discoveredEasterEggSet, onDiscoverEasterEgg, save.collection, save.settings.reducedMotion, triggerSparkleBurst]
  );

  // Keyboard Escape closes secret popups first, then smoothly zooms back out to full Equestria overview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (revealedEggModal) {
        setRevealedEggModal(null);
        return;
      }
      if (showSecretsAlmanac) {
        setShowSecretsAlmanac(false);
        return;
      }
      if (focusedLocationId || camera.zoom > 1.02 || inspectedUnlabeled) {
        handleResetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [camera.zoom, focusedLocationId, inspectedUnlabeled, handleResetView, revealedEggModal, showSecretsAlmanac]);

  // Execute incoming cross-screen pony journey (e.g., post-battle area unlock, quest claim unlock, "Go" to quest)
  useEffect(() => {
    if (!pendingJourney) return;
    if (!save.unlockedLocations.includes(pendingJourney.toLocationId)) {
      onClearPendingJourney?.();
      return;
    }
    const timer = window.setTimeout(() => {
      startAvatarJourney({
        fromLocationIdOverride: pendingJourney.fromLocationId,
        toLocationId: pendingJourney.toLocationId,
        targetPoiId: pendingJourney.targetPoiId ?? null,
        reason: pendingJourney.reason,
        newlyUnlocked: pendingJourney.newlyUnlocked,
      });
      onClearPendingJourney?.();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [onClearPendingJourney, pendingJourney, save.unlockedLocations, startAvatarJourney]);

  // Automatically guide the pony when a new area unlocks or a quest is completed on the map
  useEffect(() => {
    const prevUnlocked = prevUnlockedRef.current;
    const prevCompleted = prevCompletedQuestsRef.current;
    const newlyUnlocked = save.unlockedLocations.filter((id) => !prevUnlocked.includes(id));
    const newlyCompleted = save.completedQuests.filter((id) => !prevCompleted.includes(id));

    prevUnlockedRef.current = save.unlockedLocations;
    prevCompletedQuestsRef.current = save.completedQuests;

    if (newlyUnlocked.length > 0) {
      const targetId = newlyUnlocked[0];
      const targetLoc = getLocationById(targetId);
      if (targetLoc && !pendingJourney) {
        startAvatarJourney({
          toLocationId: targetId,
          newlyUnlocked: true,
          reason: `New Area Unlocked — Moving to ${targetLoc.name}!`,
        });
      }
      return;
    }

    if (newlyCompleted.length > 0 && !pendingJourney && !isJourneyActiveRef.current) {
      const suggestion = getNextUnlockedDestinationSuggestion(save);
      if (suggestion && suggestion.location.id !== avatarLocationRef.current) {
        startAvatarJourney({
          toLocationId: suggestion.location.id,
          reason: `Quest Complete — Moving to ${suggestion.location.name}`,
        });
      }
    }
  }, [pendingJourney, save, startAvatarJourney]);

  // Keep avatar smoothly synced if save.currentLocation changes externally while mounted
  useEffect(() => {
    if (pendingJourney || isJourneyActiveRef.current) return;
    if (avatarLocationRef.current !== save.currentLocation && save.unlockedLocations.includes(save.currentLocation)) {
      startAvatarJourney({
        toLocationId: save.currentLocation,
      });
    }
  }, [pendingJourney, save.currentLocation, save.unlockedLocations, startAvatarJourney]);

  // If navigated here targeting a specific POI, walk/fly the pony over to that POI and scroll smoothly
  useEffect(() => {
    if (!focusedPoiId) return;
    const match = getPoiMapCoordsById(focusedPoiId);
    if (match && !pendingJourney && save.unlockedLocations.includes(match.loc.id)) {
      startAvatarJourney({
        toLocationId: match.loc.id,
        targetPoiId: focusedPoiId,
        reason: `Heading to ${match.loc.pois[match.poiIndex]?.name ?? match.loc.name}`,
      });
    } else if (match) {
      setFocusedLocationId(match.loc.id);
      setCamera(computeCameraForPoint(match.point.x, match.point.y, AREA_ZOOM));
    }
    const timer = window.setTimeout(() => onClearFocusedPoi?.(), 4200);
    return () => window.clearTimeout(timer);
  }, [focusedPoiId, onClearFocusedPoi, pendingJourney, save.unlockedLocations, startAvatarJourney]);

  // Pointer drag panning when zoomed in (defer pointer capture until drag threshold so clicks on hidden map secrets pass through cleanly)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    lastDragMovedRef.current = false;
    if (camera.zoom <= 1.02) return;
    if ((e.target as HTMLElement).closest('button:not([data-easter-egg])')) return;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: camera.x,
      startPanY: camera.y,
      moved: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active || drag.pointerId !== e.pointerId) return;
    const stage = mapStageRef.current;
    if (!stage) return;
    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;
    if (!drag.moved) {
      if (Math.hypot(dxPx, dyPx) <= 5) return;
      drag.moved = true;
      setIsDragging(true);
      try {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if pointer capture is unavailable on synthetic events
      }
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxPct = (dxPx / rect.width) * 100;
    const dyPct = (dyPx / rect.height) * 100;
    setCamera((prev) => {
      const clamped = clampCameraPan(drag.startPanX + dxPct, drag.startPanY + dyPct, prev.zoom);
      return { ...prev, x: clamped.x, y: clamped.y };
    });
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    lastDragMovedRef.current = drag.moved;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);
    if (drag.moved) {
      window.setTimeout(() => {
        lastDragMovedRef.current = false;
      }, 120);
    }
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (camera.zoom > 1.05) {
      handleResetView();
    } else {
      const stage = mapStageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const pctX = ((e.clientX - rect.left) / rect.width) * 100;
      const pctY = ((e.clientY - rect.top) / rect.height) * 100;
      soundEngine.playClick();
      setCamera(computeCameraForPoint(pctX, pctY, 1.8));
    }
  };

  const isZoomedIn = camera.zoom > 1.02;
  const pinCounterScale = 1 / Math.pow(camera.zoom, 0.72);
  const toSvgX = (pctX: number) => pctX * 10;
  const toSvgY = (pctY: number) => pctY * 5.625;

  const renderQuestCard = (quest: Quest, contextLocId?: LocationId | null) => {
    const status = getQuestStatus(quest, save);
    const isDone = status === 'completed';
    const isLocked = status === 'locked';
    const isTracked = save.trackedQuestId === quest.id;
    const giver = getNpcById(quest.giverNpcId);
    const targetLoc = getLocationById(getQuestTargetLocation(quest, save));
    const unlockReasons = isLocked ? getQuestUnlockReasons(quest, save) : [];
    const statusLabel = formatQuestStatusLabel(status, isTracked);
    const plan = resolveQuestNavigationPlan(quest, save);
    const canGo =
      !isDone &&
      !isLocked &&
      plan.kind !== 'none' &&
      plan.kind !== 'locked' &&
      (!('unlocked' in plan) || plan.unlocked);

    return (
      <div
        key={quest.id}
        className={`min-w-0 rounded-xl border p-3 text-xs transition-colors ${
          status === 'ready_to_claim'
            ? 'border-emerald-400/50 bg-emerald-500/10'
            : isTracked && !isDone
              ? 'border-sky-400/50 bg-[#1a224d]'
              : isDone
                ? 'border-emerald-400/25 bg-emerald-500/5'
                : isLocked
                  ? 'border-white/10 bg-slate-950/55 opacity-85'
                  : 'border-white/10 bg-slate-950/75'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {giver && (
            <NpcPortrait npc={giver} customImages={customImages} size="sm" locked={isLocked} />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 break-words font-bold text-white">{quest.title}</div>
              {isDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : isLocked ? (
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300/80" />
              ) : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-300">
              <span className="text-amber-300/95">{giver?.name ?? 'Equestria'}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>{formatQuestCategoryLabel(quest)}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span
                className={
                  status === 'ready_to_claim'
                    ? 'font-semibold text-emerald-300'
                    : isTracked && !isDone
                      ? 'font-semibold text-sky-300'
                      : isLocked
                        ? 'text-amber-200/80'
                        : isDone
                          ? 'text-emerald-300/90'
                          : 'text-amber-200'
                }
              >
                {statusLabel}
              </span>
            </div>
            {targetLoc && targetLoc.id !== contextLocId && (
              <div className="mt-0.5 text-[11px] text-sky-300">
                Next stop: {targetLoc.name} ({targetLoc.region})
              </div>
            )}
          </div>
        </div>

        <p className="mt-2 break-words text-[11px] leading-snug text-slate-200/90">{quest.summary}</p>

        {quest.routeLocationIds && quest.routeLocationIds.length > 1 && (
          <div className="mt-1.5 text-[11px] text-sky-300/90">
            Route:{' '}
            {quest.routeLocationIds.map((id) => getLocationById(id)?.name ?? id).join(' → ')}
          </div>
        )}

        {isLocked && unlockReasons.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-300/25 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
            Requires: {unlockReasons.join(' · ')}
          </div>
        )}

        <div className="mt-2 space-y-1.5">
          {quest.objectives.map((obj) => {
            const rawProg = isDone ? obj.requiredCount : save.questProgress[quest.id]?.[obj.id] ?? 0;
            const clamped = Math.min(rawProg, obj.requiredCount);
            const pct = Math.round((clamped / obj.requiredCount) * 100);
            return (
              <div key={obj.id} className="space-y-0.5">
                <div className="flex items-start justify-between gap-2 text-[11px]">
                  <span
                    className={`min-w-0 flex-1 break-words ${
                      clamped >= obj.requiredCount ? 'text-emerald-300 line-through' : 'text-slate-200'
                    }`}
                  >
                    {obj.description}
                  </span>
                  <span className="shrink-0 font-mono-num tabular-nums text-amber-300">
                    {clamped}/{obj.requiredCount}
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full ${
                      clamped >= obj.requiredCount ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
          <span className="min-w-0 break-words font-mono-num tabular-nums text-[10px] text-emerald-300">
            +{quest.rewards.xp} XP · +{quest.rewards.bits} Bits
            {quest.rewards.packs ? ` · +${quest.rewards.packs} Packs` : ''}
            {quest.guaranteedRarity ? ` · ${quest.guaranteedRarity}+ Card` : ''}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {!contextLocId && targetLoc && (
              <button
                type="button"
                onClick={() => handleFocusLocation(targetLoc.id, { skipTravel: true })}
                title={`Zoom map to ${targetLoc.name}`}
                className="flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:border-sky-300 hover:text-white"
              >
                <Crosshair className="h-3 w-3 shrink-0" />
                <span>Locate</span>
              </button>
            )}

            {status === 'ready_to_claim' ? (
              <button
                type="button"
                disabled={Boolean(isRewardPending?.(`quest:${quest.id}`))}
                onClick={() => onClaimQuest(quest.id)}
                className="flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Gift className="h-3 w-3 shrink-0" />
                <span>{isRewardPending?.(`quest:${quest.id}`) ? 'Claiming...' : 'Claim Reward'}</span>
              </button>
            ) : !isDone && !isLocked ? (
              <>
                <button
                  type="button"
                  onClick={() => onTrackQuest(quest.id)}
                  className={`flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                    isTracked
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-white/15 bg-white/5 text-slate-200 hover:border-amber-300'
                  }`}
                >
                  <Compass className="h-3 w-3 shrink-0" />
                  <span>{isTracked ? 'Tracked' : 'Track'}</span>
                </button>
                {plan.kind !== 'none' && plan.kind !== 'locked' && (
                  <button
                    type="button"
                    disabled={!canGo}
                    title={canGo ? plan.destinationLabel : ('reason' in plan ? plan.reason : undefined) ?? 'Locked'}
                    onClick={() => onGoToQuest(quest)}
                    className={`flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition ${
                      canGo
                        ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                        : 'cursor-not-allowed border border-white/10 bg-slate-900 text-slate-500'
                    }`}
                  >
                    <ArrowRight className="h-3 w-3 shrink-0" />
                    <span>Go</span>
                  </button>
                )}
              </>
            ) : null}

            {onOpenQuestInHub && (
              <button
                type="button"
                onClick={() => onOpenQuestInHub(quest.id)}
                className="min-h-[34px] whitespace-nowrap rounded-lg border border-amber-400/35 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
              >
                Details
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-w-0 space-y-3 sm:space-y-4">
      <EquestriaScreenBanner
        eyebrow="Royal Cartographer's Atlas"
        title="Explore Equestria"
        subtitle="Click any location on the map to zoom in, travel there, and view all quests in that area."
        variant="sky"
        compact
        rightSlot={
          <div className="equestria-inset flex max-w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-1.5 text-xs sm:px-3.5 sm:py-2">
            <div>
              <span className="text-violet-300/80">Story: </span>
              <span className="font-bold text-amber-300">
                {save.explorerCompleted ? 'Explorer Complete' : `Ch.${save.campaignChapter}/5`}
              </span>
            </div>
            <span className="text-violet-400/40" aria-hidden="true">·</span>
            <div className="font-mono-num tabular-nums">
              <span className="text-violet-300/80">Regions: </span>
              <span className="font-bold text-amber-200">{unlockedRegionsCount}/{EQUESTRIA_REGIONS.length}</span>
            </div>
            <span className="text-violet-400/40" aria-hidden="true">·</span>
            <div className="font-mono-num tabular-nums">
              <span className="text-violet-300/80">Locations: </span>
              <span className="font-bold text-sky-300">{save.unlockedLocations.length}/{EQUESTRIA_LOCATIONS.length}</span>
            </div>
            <span className="text-violet-400/40" aria-hidden="true">·</span>
            <div className="font-mono-num tabular-nums">
              <span className="text-violet-300/80">Landmarks: </span>
              <span className="font-bold text-emerald-300">{save.discoveredPois.length}/{totalPoisCount}</span>
            </div>
            <span className="hidden text-violet-400/40 sm:inline" aria-hidden="true">·</span>
            <div className="hidden font-mono-num tabular-nums sm:block">
              <span className="text-violet-300/80">Friends: </span>
              <span className="font-bold text-emerald-300">{befriendedCount}/{EQUESTRIA_NPCS.length}</span>
            </div>
            <span className="text-violet-400/40" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setShowSecretsAlmanac(true);
              }}
              className="group inline-flex items-center gap-1 font-mono-num tabular-nums text-left transition hover:text-amber-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-300/80"
              title="Open Whispered Secrets Almanac"
            >
              <span className="text-violet-300/80 group-hover:text-amber-200/90">Secrets:</span>
              <span className="font-bold text-amber-300">
                {discoveredEasterEggsCount}/{EQUESTRIA_MAP_EASTER_EGGS.length}
              </span>
            </button>
          </div>
        }
      />

      {/* Tracked Quest & Story Milestone Banner */}
      <div className="equestria-panel flex flex-col gap-3 rounded-2xl px-3.5 py-2.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-display text-sm font-bold text-amber-50">
            <span className="break-words">
              {trackedQuest
                ? `Tracked Quest: ${trackedQuest.title}`
                : save.explorerCompleted
                  ? 'Grand Explorer Champion Crowned'
                  : currentChapterSpec.title}
            </span>
            {trackedTargetLoc && (
              <button
                type="button"
                onClick={() => handleFocusLocation(trackedTargetLoc.id, { skipTravel: true })}
                className="font-mono-num text-[11px] font-semibold text-sky-300 hover:text-sky-200 hover:underline"
              >
                · {trackedTargetLoc.name} ({trackedTargetLoc.region})
              </button>
            )}
            {!trackedQuest && nextMilestone && (
              <span className="font-mono-num tabular-nums text-[11px] font-semibold text-amber-300">
                · Step {nextMilestone.step}/12
              </span>
            )}
          </div>
          <div className="mt-0.5 break-words text-violet-100/80">
            {trackedQuest
              ? trackedQuest.summary
              : save.explorerCompleted
                ? 'All 5 regions and 11 locations conquered! Explore hidden landmarks and side stories anytime.'
                : nextMilestone
                  ? nextMilestone.label
                  : currentChapterSpec.subtitle}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {trackedQuest && isQuestReadyToClaim(trackedQuest, save) && (
            <button
              type="button"
              disabled={isRewardPending?.(`quest:${trackedQuest.id}`)}
              onClick={() => onClaimQuest(trackedQuest.id)}
              className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-400 px-3.5 text-center text-xs font-bold text-[#140d2b] hover:bg-emerald-300 disabled:opacity-50"
            >
              <Gift className="h-3.5 w-3.5 shrink-0" />
              <span>{isRewardPending?.(`quest:${trackedQuest.id}`) ? 'Claiming...' : 'Claim Tracked Reward'}</span>
            </button>
          )}

          {!save.explorerCompleted && nextMilestoneNpc && nextMilestoneLoc && (
            <button
              type="button"
              onClick={() => {
                handleFocusLocation(nextMilestoneLoc.id);
                onChallengeNpc(nextMilestoneNpc.id);
              }}
              className="equestria-gold-btn flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-center text-xs font-bold"
            >
              <Swords className="h-3.5 w-3.5 shrink-0" />
              <span>
                {save.currentLocation === nextMilestoneLoc.id
                  ? `Challenge ${nextMilestoneNpc.name}`
                  : `Go & Challenge ${nextMilestoneNpc.name}`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Region Filter & Camera Framing Bar */}
      <div
        className="flex max-w-full gap-1.5 overflow-x-auto pb-0.5"
        role="tablist"
        aria-label="Filter and Zoom World Map by Region"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedRegionFilter === 'all' && !focusedLocationId}
          onClick={() => handleSelectRegion('all')}
          className={`flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition ${
            selectedRegionFilter === 'all' && !focusedLocationId
              ? 'equestria-gold-btn font-bold'
              : 'border-amber-300/20 bg-[#201447]/85 text-violet-100 hover:border-amber-300/55'
          }`}
        >
          <span>All Regions</span>
          <span
            className={`font-mono-num tabular-nums text-[11px] ${
              selectedRegionFilter === 'all' && !focusedLocationId ? 'text-[#2b174f]' : 'text-violet-300/75'
            }`}
          >
            {save.unlockedLocations.length}/{EQUESTRIA_LOCATIONS.length}
          </span>
        </button>

        {EQUESTRIA_REGIONS.map((region) => {
          const unlocked = isRegionUnlocked(region.id, save.unlockedLocations);
          const prog = getRegionExplorationProgress(region.id, save);
          const active = selectedRegionFilter === region.id;
          return (
            <button
              key={region.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectRegion(region.id)}
              className={`flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition ${
                active
                  ? 'equestria-gold-btn font-bold'
                  : unlocked
                    ? 'border-amber-300/20 bg-[#201447]/85 text-violet-100 hover:border-amber-300/55'
                    : 'border-violet-300/15 bg-[#120b2c]/75 text-violet-300/65 hover:border-violet-300/35'
              }`}
            >
              {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
              <span>{region.name}</span>
              <span
                className={`font-mono-num tabular-nums text-[11px] ${
                  active ? 'text-[#2b174f]' : 'text-violet-300/75'
                }`}
              >
                {prog.unlockedCount}/{prog.totalLocations}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive Zoomable World Map + Connected Area Quests / Journal */}
      <div className="explore-split-grid">
        <div className="min-w-0 space-y-3">
          <div className="equestria-map-frame relative overflow-hidden rounded-2xl bg-[#130d31] p-1.5 sm:p-2">
            <div
              ref={mapStageRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              onDoubleClick={handleStageDoubleClick}
              className={`explore-map-stage relative mx-auto overflow-hidden rounded-xl bg-[#161b33] select-none ${
                isZoomedIn ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
              }`}
              style={{ touchAction: isZoomedIn ? 'none' : 'manipulation' }}
            >
              {/* Smooth Zoom & Pan Camera Layer */}
              <div
                className="absolute inset-0 h-full w-full will-change-transform"
                style={{
                  transformOrigin: '0% 0%',
                  transform: `translate3d(${camera.x}%, ${camera.y}%, 0) scale(${camera.zoom})`,
                  transition:
                    isDragging || save.settings.reducedMotion
                      ? 'none'
                      : 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                {/* Authoritative Uploaded World Map Image — Preserved at Natural 16:9 Ratio */}
                <img
                  src={WORLD_MAP_IMAGE_URL}
                  alt="Interactive World Map of Equestria showing The Crystal Empire (Frozen North), Canterlot, Cloudsdale (Upper Skyways), Rainbow Falls, Twilight's Castle, Ponyville Square, Carousel Boutique, Sweet Apple Acres (Heartlands), and The Everfree Forest (Wild Everfree)"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="pointer-events-none h-full w-full select-none object-contain"
                />

                {/* Refined Cartographic Routes, Active Avatar Path & Subtle Beacons SVG Overlay (16:9 coordinate space) */}
                <svg
                  viewBox="0 0 1000 562.5"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  {/* Delicate connected routes radiating from focused location (or player's current location) */}
                  {(focusedLoc ?? activeLoc).connectedLocationIds.map((neighborId) => {
                    const origin = focusedLoc ?? activeLoc;
                    const neighbor = getLocationById(neighborId);
                    if (!neighbor) return null;
                    const neighborUnlocked = save.unlockedLocations.includes(neighbor.id);
                    const x1 = toSvgX(origin.mapX);
                    const y1 = toSvgY(origin.mapY);
                    const x2 = toSvgX(neighbor.mapX);
                    const y2 = toSvgY(neighbor.mapY);
                    const mx = (x1 + x2) / 2;
                    const my = (y1 + y2) / 2 - 14;
                    return (
                      <path
                        key={`route-${origin.id}-${neighbor.id}`}
                        d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                        fill="none"
                        stroke={neighborUnlocked ? '#fde68a' : '#cbd5e1'}
                        strokeWidth={neighborUnlocked ? 1.9 / Math.sqrt(camera.zoom) : 1.2 / Math.sqrt(camera.zoom)}
                        strokeDasharray={neighborUnlocked ? '6 6' : '3 6'}
                        strokeOpacity={neighborUnlocked ? 0.72 : 0.32}
                        strokeLinecap="round"
                      />
                    );
                  })}

                  {/* Delicate spokes connecting the active/focused unlocked location to its POI jewels */}
                  {(() => {
                    const poiHost = focusedLoc && focusedLocUnlocked ? focusedLoc : activeLoc;
                    return poiHost.pois.map((poi, idx) => {
                      const pt = getPoiMapCoords(poiHost, idx);
                      const discovered = save.discoveredPois.includes(poi.id);
                      return (
                        <line
                          key={`poi-spoke-${poi.id}`}
                          x1={toSvgX(poiHost.mapX)}
                          y1={toSvgY(poiHost.mapY)}
                          x2={toSvgX(pt.x)}
                          y2={toSvgY(pt.y)}
                          stroke={discovered ? '#6ee7b7' : '#7dd3fc'}
                          strokeWidth={1.1 / Math.sqrt(camera.zoom)}
                          strokeDasharray="3 4"
                          strokeOpacity={discovered ? 0.45 : 0.65}
                          strokeLinecap="round"
                        />
                      );
                    });
                  })()}

                  {/* Active Pony Journey Glowing Curved Trail (Framer Motion pathLength synced) */}
                  <AnimatePresence>
                    {activeJourney && activeJourney.svgPathD && (
                      <motion.g
                        key={`journey-trail-${activeJourney.id}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.28 }}
                      >
                        {/* Ambient preview of full upcoming curved route */}
                        <motion.path
                          d={activeJourney.svgPathD}
                          fill="none"
                          stroke={activeJourney.newlyUnlocked ? '#fbbf24' : '#38bdf8'}
                          strokeWidth={5.2 / Math.sqrt(camera.zoom)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={{ pathLength: 0, opacity: 0 }}
                          animate={{ pathLength: 1, opacity: 0.26 }}
                          transition={{ duration: 0.42, ease: 'easeOut' }}
                        />
                        {/* Luminous traced trail synced live to the pony's progress */}
                        <motion.path
                          d={activeJourney.svgPathD}
                          fill="none"
                          stroke={activeJourney.newlyUnlocked ? '#fef08a' : '#e0f2fe'}
                          strokeWidth={2.5 / Math.sqrt(camera.zoom)}
                          strokeOpacity={0.95}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ pathLength: journeyProgress }}
                        />
                        {/* Subtle dashed shimmer along the upcoming path */}
                        <motion.path
                          d={activeJourney.svgPathD}
                          fill="none"
                          stroke={activeJourney.newlyUnlocked ? '#fde68a' : '#bae6fd'}
                          strokeWidth={1.6 / Math.sqrt(camera.zoom)}
                          strokeDasharray="6 7"
                          strokeOpacity={0.55}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="map-route-flow"
                        />
                        {activeJourney.path.stops.slice(1, -1).map((stopId, idx) => {
                          const stopLoc = getLocationById(stopId);
                          if (!stopLoc) return null;
                          return (
                            <motion.circle
                              key={`journey-stop-${stopId}`}
                              cx={toSvgX(stopLoc.mapX)}
                              cy={toSvgY(stopLoc.mapY)}
                              r={3.8 / Math.sqrt(camera.zoom)}
                              fill="#fef08a"
                              stroke="#1e1b4b"
                              strokeWidth={1.4 / Math.sqrt(camera.zoom)}
                              initial={{ scale: 0, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ type: 'spring', stiffness: 420, damping: 24, delay: idx * 0.06 }}
                            />
                          );
                        })}
                      </motion.g>
                    )}
                  </AnimatePresence>

                  {/* Subtle multi-stop tracked quest route highlight */}
                  {trackedQuest?.routeLocationIds && trackedQuest.routeLocationIds.length > 1 && (
                    <polyline
                      points={trackedQuest.routeLocationIds
                        .map((id) => getLocationById(id))
                        .filter((l): l is NonNullable<typeof l> => Boolean(l))
                        .map((l) => `${toSvgX(l.mapX)},${toSvgY(l.mapY)}`)
                        .join(' ')}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth={2.2 / Math.sqrt(camera.zoom)}
                      strokeDasharray="7 6"
                      strokeOpacity="0.65"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* Subtle Newly Unlocked or Next Cleared-Area Destination Beacon */}
                  {(() => {
                    const beaconLoc = newlyUnlockedHighlightId
                      ? getLocationById(newlyUnlockedHighlightId)
                      : nextDestSuggestion?.currentAreaCleared
                        ? nextDestSuggestion.location
                        : null;
                    if (!beaconLoc) return null;
                    return (
                      <g transform={`translate(${toSvgX(beaconLoc.mapX)}, ${toSvgY(beaconLoc.mapY)})`}>
                        <circle
                          cx="0"
                          cy="0"
                          r="22"
                          fill="rgba(251, 191, 36, 0.1)"
                          stroke="#fbbf24"
                          strokeWidth="2"
                          className="map-unlock-beacon"
                        />
                      </g>
                    );
                  })()}

                  {/* Subtle Focused Area Cartographic Halo */}
                  {focusedLoc && (
                    <g transform={`translate(${toSvgX(focusedLoc.mapX)}, ${toSvgY(focusedLoc.mapY)})`}>
                      <circle
                        cx="0"
                        cy="0"
                        r="24"
                        fill="rgba(251, 191, 36, 0.09)"
                        stroke="#fbbf24"
                        strokeWidth="1.6"
                        strokeDasharray="4 4"
                      />
                    </g>
                  )}

                  {/* Subtle Discovered Secret Trails (invisible until discovered — zero clutter) */}
                  {discoveredSecretPaths.map((sp) => {
                    const origin = getLocationById(sp.fromLocationId);
                    if (!origin) return null;
                    const show = selectedRegionFilter === 'all' || selectedRegionFilter === sp.regionId;
                    if (!show) return null;
                    const pts =
                      sp.viaX !== undefined && sp.viaY !== undefined
                        ? `${toSvgX(origin.mapX)},${toSvgY(origin.mapY)} ${toSvgX(sp.viaX)},${toSvgY(sp.viaY)} ${toSvgX(sp.mapX)},${toSvgY(sp.mapY)}`
                        : `${toSvgX(origin.mapX)},${toSvgY(origin.mapY)} ${toSvgX(sp.mapX)},${toSvgY(sp.mapY)}`;
                    return (
                      <polyline
                        key={`secret-trail-${sp.id}`}
                        points={pts}
                        fill="none"
                        stroke={sp.themeColor}
                        strokeWidth={2.0 / Math.sqrt(camera.zoom)}
                        strokeDasharray="4 6"
                        strokeOpacity="0.82"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    );
                  })}

                  {/* Subtle Tracked Quest Destination Ring */}
                  {trackedTargetLoc && trackedTargetLoc.id !== focusedLoc?.id && (
                    <g transform={`translate(${toSvgX(trackedTargetLoc.mapX)}, ${toSvgY(trackedTargetLoc.mapY)})`}>
                      <circle
                        cx="0"
                        cy="0"
                        r="19"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="1.8"
                        strokeDasharray="5 4"
                        opacity="0.82"
                      />
                    </g>
                  )}
                </svg>

                {/* Clean, Compact RPG Waypoint Markers with Integrated Quest Pips & Non-Overlapping Captions */}
                {orderedLocations.map((loc) => {
                  const unlocked = save.unlockedLocations.includes(loc.id);
                  const active = loc.id === save.currentLocation;
                  const isFocused = loc.id === focusedLocationId;
                  const matchesRegionFilter = selectedRegionFilter === 'all' || loc.regionId === selectedRegionFilter;
                  const style = LOCATION_MAP_STYLES[loc.id];
                  const PlaceIcon = style.icon;
                  const guardianDefeated = loc.duelOpponentId ? defeatedIds.includes(loc.duelOpponentId) : false;
                  const isNewlyUnlockedLoc = newlyUnlockedHighlightId === loc.id;
                  const isNextStory = !save.explorerCompleted && nextMilestoneLoc?.id === loc.id;
                  const isTrackedDest = trackedTargetLocId === loc.id;
                  const isConnectedToOrigin = (focusedLoc ?? activeLoc).connectedLocationIds.includes(loc.id);

                  const primaryQuests = primaryQuestsByLocation.get(loc.id) ?? [];
                  const allLocQuests = allQuestsByLocation.get(loc.id) ?? [];
                  const markerState =
                    computeMarkerState(primaryQuests, save) ?? computeMarkerState(allLocQuests, save);
                  const actionableCount = allLocQuests.filter((q) => {
                    const st = getQuestStatus(q, save);
                    return st === 'ready_to_claim' || st === 'active' || st === 'available';
                  }).length;

                  const hasQuestPip =
                    unlocked &&
                    (markerState === 'ready_to_claim' ||
                      markerState === 'tracked' ||
                      markerState === 'active' ||
                      markerState === 'available');
                  const hasNewContent =
                    unlocked &&
                    !active &&
                    (isNewlyUnlockedLoc ||
                      isNextStory ||
                      (!guardianDefeated && loc.pois.some((p) => !save.discoveredPois.includes(p.id))));

                  const dimmedByFocus = Boolean(focusedLocationId && !isFocused && !isConnectedToOrigin);

                  // Directional caption positioning keeps Heartlands towns cleanly separated and edge towns inside bounds
                  const isAvatarParkedHere = !activeJourney && !avatarPoiId && avatarLocationId === loc.id;
                  const effectiveLabelPos: MapLabelAnchor =
                    isAvatarParkedHere && (style.labelPos === 'top' || style.labelPos === 'top-right')
                      ? 'bottom'
                      : style.labelPos;
                  const captionPosClass =
                    effectiveLabelPos === 'top'
                      ? 'bottom-full left-1/2 mb-1 -translate-x-1/2'
                      : effectiveLabelPos === 'top-right'
                        ? 'bottom-full left-0 mb-1'
                        : effectiveLabelPos === 'left'
                          ? 'right-full top-1/2 mr-1.5 -translate-y-1/2'
                          : effectiveLabelPos === 'right'
                            ? 'left-full top-1/2 ml-1.5 -translate-y-1/2'
                            : 'top-full left-1/2 mt-1 -translate-x-1/2';

                  const statusWord = !unlocked
                    ? `Locked (Ch.${loc.unlockChapter})`
                    : active
                      ? 'Current Location'
                      : guardianDefeated
                        ? 'Completed'
                        : isNewlyUnlockedLoc || isNextStory
                          ? 'New Adventure'
                          : 'Unlocked';

                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handleFocusLocation(loc.id)}
                      title={`${loc.name} (${loc.region}) · ${statusWord}${
                        actionableCount > 0 ? ` · ${actionableCount} open ${actionableCount === 1 ? 'quest' : 'quests'}` : ''
                      }`}
                      aria-label={`${loc.name}, ${statusWord}${
                        actionableCount > 0 ? `, ${actionableCount} open quests` : ''
                      }`}
                      style={{
                        left: `${loc.mapX}%`,
                        top: `${loc.mapY}%`,
                        transform: `translate(-50%, -50%) scale(${isFocused ? pinCounterScale * 1.1 : pinCounterScale})`,
                      }}
                      className={`after:absolute after:-inset-2.5 after:content-[''] group absolute flex items-center justify-center border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 transition-opacity duration-200 ${
                        !matchesRegionFilter
                          ? 'opacity-20 hover:opacity-85 '
                          : dimmedByFocus
                            ? 'opacity-55 hover:opacity-100 '
                            : ''
                      }${
                        isFocused
                          ? 'z-30'
                          : active
                            ? 'z-[24]'
                            : unlocked
                              ? 'z-20 hover:z-30'
                              : 'z-[14] hover:z-[25]'
                      }`}
                    >
                      {/* Compact Circular Waypoint Crest */}
                      <span
                        className={`relative flex items-center justify-center rounded-full border shadow-[0_2px_8px_rgba(0,0,0,0.55)] backdrop-blur-[2px] transition-[transform,border-color,background-color] duration-150 group-hover:scale-110 ${
                          isFocused
                            ? 'h-7 w-7 border-white bg-amber-400 text-[#1b1036] ring-2 ring-sky-300/90 sm:h-8 sm:w-8'
                            : active
                              ? 'h-7 w-7 border-white bg-amber-400 text-[#1b1036] ring-2 ring-amber-200/70 sm:h-7.5 sm:w-7.5'
                              : !unlocked
                                ? 'h-5 w-5 border-slate-300/40 bg-[#101426]/72 text-slate-300/85 hover:border-amber-200/60 sm:h-5.5 sm:w-5.5'
                                : guardianDefeated
                                  ? 'h-6 w-6 border-emerald-300/85 bg-[#0e2c26]/88 text-emerald-200 hover:border-emerald-200 sm:h-7 sm:w-7'
                                  : `h-6 w-6 sm:h-7 sm:w-7 ${style.crestClass} hover:border-amber-200 ${
                                      isTrackedDest
                                        ? 'ring-2 ring-sky-300/90'
                                        : isNewlyUnlockedLoc || isNextStory
                                          ? 'ring-2 ring-amber-300/85'
                                          : ''
                                    }`
                        }`}
                      >
                        {unlocked ? (
                          <PlaceIcon
                            className={`shrink-0 ${
                              active || isFocused
                                ? 'h-3.5 w-3.5 text-[#1b1036] sm:h-4 sm:w-4'
                                : 'h-3 w-3 sm:h-3.5 sm:w-3.5'
                            }`}
                          />
                        ) : (
                          <Lock className="h-2.5 w-2.5 shrink-0 text-slate-300/90 sm:h-3 sm:w-3" />
                        )}

                        {/* Integrated Compact Quest Indicator Pip (top-right rim — zero overlap!) */}
                        {hasQuestPip && matchesRegionFilter && (
                          <span
                            aria-hidden="true"
                            className={`absolute -right-1.5 -top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#0f0b24] text-[9px] font-black leading-none shadow-sm sm:h-4 sm:w-4 ${
                              markerState === 'ready_to_claim'
                                ? 'bg-emerald-400 text-[#08241d]'
                                : markerState === 'tracked'
                                  ? 'bg-sky-400 text-[#091c2e]'
                                  : markerState === 'active'
                                    ? 'bg-amber-300 text-[#1b1036]'
                                    : 'bg-amber-400 text-[#1b1036]'
                            }`}
                          >
                            {markerState === 'ready_to_claim' ? (
                              <Gift className="h-2 w-2 sm:h-2.5 sm:w-2.5" />
                            ) : markerState === 'tracked' ? (
                              <Compass className="h-2 w-2 sm:h-2.5 sm:w-2.5" />
                            ) : (
                              '!'
                            )}
                          </span>
                        )}

                        {/* Subtle Completed Emblem (bottom-right rim) */}
                        {unlocked && guardianDefeated && (
                          <span
                            aria-hidden="true"
                            className="absolute -bottom-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full border border-[#0b1f1a] bg-emerald-400 text-[#072119] shadow-sm"
                          >
                            <CheckCircle2 className="h-2.5 w-2.5" />
                          </span>
                        )}

                        {/* Subtle New Content Sparkle Pip (top-left rim when newly unlocked or next story) */}
                        {hasNewContent && (isNewlyUnlockedLoc || isNextStory) && !hasQuestPip && (
                          <span
                            aria-hidden="true"
                            className="absolute -left-1 -top-1 flex h-3 w-3 items-center justify-center rounded-full border border-[#140d2e] bg-amber-300 text-[#1d113b] shadow-sm"
                          >
                            <Star className="h-2 w-2 fill-current" />
                          </span>
                        )}
                      </span>

                      {/* Sleek Cartographic Caption (collision-free anchor, hides non-focused locked captions on narrow mobile overview) */}
                      <span
                        className={`map-pin-caption pointer-events-none absolute whitespace-nowrap rounded border px-1.5 py-[1px] font-display font-semibold backdrop-blur-[2px] transition-colors ${captionPosClass} ${
                          !unlocked && !isFocused && !isZoomedIn ? 'map-pin-locked-caption ' : ''
                        }${
                          isFocused || active
                            ? 'border-amber-200/80 bg-[#1a1038]/92 text-amber-200 shadow-md'
                            : unlocked
                              ? `border-amber-200/25 bg-[#0d0a20]/76 ${style.accentTextClass} group-hover:border-amber-300/65 group-hover:bg-[#161036]/90`
                              : 'border-white/15 bg-[#0b0f1f]/68 text-slate-300/85 group-hover:text-slate-100'
                        }`}
                      >
                        {style.shortLabel}
                      </span>
                    </button>
                  );
                })}

                {/* Compact Mysteries of Equestria Hub Marker (?) — opens clean Mystery Hub panel */}
                {UNLABELED_MAP_FEATURES.map((feat) => {
                  const show = selectedRegionFilter === 'all' || selectedRegionFilter === feat.regionId;
                  if (!show) return null;
                  return (
                    <button
                      key={feat.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setFocusedLocationId(null);
                        setInspectedUnlabeled(null);
                        onVisitMysteryHub?.();
                        setMysteryHubOpen(true);
                      }}
                      style={{
                        left: `${feat.mapX}%`,
                        top: `${feat.mapY}%`,
                        transform: `translate(-50%, -50%) scale(${pinCounterScale})`,
                      }}
                      title={`${MYSTERY_HUB_INFO.title} — Click to open Mystery & Adventure Hub`}
                      aria-label={`Open ${MYSTERY_HUB_INFO.title} Hub`}
                      className={`after:absolute after:-inset-2.5 after:content-[''] absolute z-[16] flex h-6 w-6 items-center justify-center rounded-full border bg-[#161032]/90 text-amber-200 shadow-lg backdrop-blur-[2px] transition hover:scale-110 hover:border-amber-200 cursor-pointer ${
                        hasMysteryClaimable || !mysteryState.hubVisited
                          ? 'border-amber-300 ring-2 ring-amber-300/60'
                          : 'border-amber-300/65'
                      }`}
                    >
                      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  );
                })}

                {/* Compact Discovered Secret Path Markers (revealed subtly on the map only after discovery) */}
                {discoveredSecretPaths.map((sp) => {
                  const show = selectedRegionFilter === 'all' || selectedRegionFilter === sp.regionId;
                  if (!show) return null;
                  const challenge = SECRET_CHALLENGES.find((c) => c.id === sp.challengeId);
                  const cleared = Boolean(mysteryState.secretBattleRecords[sp.challengeId]?.fivePackBountyClaimed);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setSelectedSecretChallengeId(sp.challengeId);
                      }}
                      style={{
                        left: `${sp.mapX}%`,
                        top: `${sp.mapY}%`,
                        transform: `translate(-50%, -50%) scale(${pinCounterScale})`,
                        borderColor: cleared ? '#34d399' : sp.themeColor,
                      }}
                      title={`Secret Path: ${sp.name}${challenge ? ` — ${challenge.opponentName} (5-Pack Challenge)` : ''}`}
                      aria-label={`Open Secret Path: ${sp.name}`}
                      className="after:absolute after:-inset-2.5 after:content-[''] absolute z-[17] flex h-5 w-5 rotate-45 items-center justify-center rounded-sm border bg-[#140d28]/90 text-fuchsia-200 shadow-md transition hover:scale-115 cursor-pointer"
                    >
                      <Swords className={`h-2.5 w-2.5 -rotate-45 ${cleared ? 'text-emerald-300' : 'text-amber-300'}`} />
                    </button>
                  );
                })}

                {/* Seamless Hidden Equestria Map Easter Eggs (completely invisible before discovery) */}
                {EQUESTRIA_MAP_EASTER_EGGS.map((egg) => {
                  const found = discoveredEasterEggSet.has(egg.id);
                  return (
                    <button
                      key={egg.id}
                      type="button"
                      data-easter-egg="true"
                      tabIndex={found ? 0 : -1}
                      aria-label={found ? `${egg.title} — Secret Discovered` : 'Inspect map detail'}
                      title={found ? `${egg.title} · Secret Discovered` : undefined}
                      onClick={(e) => handleEasterEggClick(egg, e)}
                      style={{
                        left: `${egg.mapX}%`,
                        top: `${egg.mapY}%`,
                        width: `${egg.hitWidth}%`,
                        height: `${egg.hitHeight}%`,
                        transform: 'translate(-50%, -50%)',
                        cursor: found ? 'pointer' : 'inherit',
                      }}
                      className="group absolute z-[8] flex items-center justify-center border-0 bg-transparent p-0 focus:outline-none"
                    >
                      {found && (
                        <span
                          aria-hidden="true"
                          style={{ transform: `scale(${pinCounterScale})` }}
                          className="pointer-events-none flex h-3 w-3 items-center justify-center rounded-full opacity-55 transition-opacity duration-200 group-hover:opacity-100"
                        >
                          <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-100 drop-shadow-[0_0_5px_rgba(251,191,36,0.95)]" />
                        </span>
                      )}
                    </button>
                  );
                })}

                {/* Compact Jewel Point-of-Interest Markers around Active / Focused Unlocked Area */}
                {(() => {
                  const poiHost = focusedLoc && focusedLocUnlocked ? focusedLoc : activeLoc;
                  const showPoiMicroLabel = camera.zoom >= 1.35;
                  return poiHost.pois.map((poi, idx) => {
                    const pt = getPoiMapCoords(poiHost, idx);
                    const discovered = save.discoveredPois.includes(poi.id);
                    const isAvatarHere = avatarPoiId === poi.id;
                    const isFocusedPoi = focusedPoiId === poi.id;
                    const pending = Boolean(isRewardPending?.(`poi:${poi.id}`));
                    return (
                      <button
                        key={`map-poi-${poi.id}`}
                        type="button"
                        disabled={pending}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveToPoi(poiHost, poi);
                        }}
                        style={{
                          left: `${pt.x}%`,
                          top: `${pt.y}%`,
                          transform: `translate(-50%, -50%) scale(${pinCounterScale})`,
                        }}
                        title={
                          discovered
                            ? `${poi.name} (Explored · Click to visit)`
                            : `${poi.name} · Click to walk here & discover (+${poi.rewardBits ?? 0} Bits, +${poi.rewardXp ?? 0} XP)`
                        }
                        aria-label={`${poi.name} landmark in ${poiHost.name}${discovered ? ' (explored)' : ' (click to explore)'}`}
                        className="after:absolute after:-inset-2.5 after:content-[''] group absolute z-[26] flex items-center border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full border shadow-md backdrop-blur-[2px] transition-transform duration-150 group-hover:scale-125 sm:h-4.5 sm:w-4.5 ${
                            isFocusedPoi || isAvatarHere
                              ? 'border-amber-200 bg-[#1e164a]/95 text-amber-200 ring-2 ring-sky-300/85'
                              : discovered
                                ? 'border-emerald-300/75 bg-[#0c2923]/88 text-emerald-300'
                                : 'border-sky-300/90 bg-[#10254a]/90 text-amber-200'
                          }`}
                        >
                          {discovered ? (
                            <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />
                          ) : (
                            <Sparkles className="h-2.5 w-2.5 shrink-0" />
                          )}
                        </span>
                        {showPoiMicroLabel && (
                          <span className="pointer-events-none ml-1 max-w-[88px] truncate rounded border border-white/15 bg-[#0c1026]/82 px-1 py-px text-[8.5px] font-medium leading-tight text-slate-100 shadow-sm backdrop-blur-[2px] sm:max-w-[104px] sm:text-[9px]">
                            {poi.name}
                          </span>
                        )}
                      </button>
                    );
                  });
                })()}

                {/* Starlight Hoofprint Trail Sparkles During Pony Movement (Framer Motion) */}
                <AnimatePresence>
                  {!save.settings.reducedMotion &&
                    trailSparkles.map((sp) => (
                      <motion.span
                        key={sp.id}
                        aria-hidden="true"
                        initial={{ opacity: 0.95, scale: 0.45, x: '-50%', y: '-50%' }}
                        animate={{ opacity: 0, scale: 1.3, x: '-50%', y: '-115%' }}
                        exit={{ opacity: 0, scale: 0.2 }}
                        transition={{ duration: 0.65, ease: 'easeOut' }}
                        style={{
                          left: `${sp.x}%`,
                          top: `${sp.y}%`,
                        }}
                        className="pointer-events-none absolute z-[32] h-2 w-2 rounded-full bg-amber-200 shadow-[0_0_8px_rgba(253,224,71,0.9)]"
                      />
                    ))}
                </AnimatePresence>

                {/* Compact, Polished Player Pony Character Marker on the World Map (Framer Motion) */}
                <motion.button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCenterOnAvatar();
                  }}
                  style={{
                    left: avatarLeft,
                    top: avatarTop,
                  }}
                  animate={{
                    x: '-50%',
                    // Perch cleanly just above the waypoint crest when parked at a town center, lift onto path while traveling
                    y: !activeJourney && !avatarPoiId ? '-126%' : '-66%',
                    scale: pinCounterScale,
                  }}
                  transition={
                    save.settings.reducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 320, damping: 26, mass: 0.75 }
                  }
                  whileHover={save.settings.reducedMotion ? undefined : { scale: pinCounterScale * 1.1 }}
                  whileTap={save.settings.reducedMotion ? undefined : { scale: pinCounterScale * 0.95 }}
                  title={`${save.avatar.name} · At ${
                    getLocationById(avatarLocationId)?.name ?? activeLoc.name
                  } (Click to center on your pony)`}
                  aria-label={`Your pony avatar ${save.avatar.name} at ${
                    getLocationById(avatarLocationId)?.name ?? activeLoc.name
                  }`}
                  className="after:absolute after:-inset-2 after:content-[''] group absolute z-[35] flex flex-col items-center border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <motion.div
                    style={{ rotate: save.settings.reducedMotion ? 0 : avatarTilt }}
                    animate={
                      save.settings.reducedMotion
                        ? { y: 0, scale: 1, scaleY: 1 }
                        : activeJourney
                          ? save.avatar.ponyType === 'Pegasus' || save.avatar.ponyType === 'Alicorn'
                            ? { y: [0, -5, -1.5, -6, 0], scale: [1.04, 1.09, 1.05, 1.08, 1.04] }
                            : { y: [0, -4, 0], scaleY: [1, 1.05, 0.95, 1] }
                          : { y: [0, -2.5, 0], scale: 1, scaleY: 1 }
                    }
                    transition={
                      save.settings.reducedMotion
                        ? { duration: 0 }
                        : activeJourney
                          ? {
                              duration:
                                save.avatar.ponyType === 'Pegasus' || save.avatar.ponyType === 'Alicorn' ? 0.68 : 0.34,
                              repeat: Infinity,
                              ease: 'easeInOut',
                            }
                          : {
                              duration: 2.6,
                              repeat: Infinity,
                              ease: 'easeInOut',
                            }
                    }
                  >
                    <div
                      className={`relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border-[1.5px] shadow-[0_3px_10px_rgba(0,0,0,0.62)] transition-colors duration-200 sm:h-8 sm:w-8 ${
                        activeJourney
                          ? 'border-sky-200 bg-[#181242]/92 ring-2 ring-amber-300/75'
                          : 'border-amber-300 bg-[#171036]/92 ring-2 ring-amber-200/40 group-hover:border-white'
                      }`}
                    >
                      <motion.div
                        animate={{ scaleX: avatarFacing === 'left' ? -1 : 1 }}
                        transition={
                          save.settings.reducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 420, damping: 28 }
                        }
                        className="flex h-full w-full items-center justify-center"
                      >
                        <PonyAvatarSvg avatar={save.avatar} size={28} />
                      </motion.div>
                    </div>
                  </motion.div>
                  {/* Subtle ground contact shadow that softens as the pony trots or soars */}
                  <motion.span
                    aria-hidden="true"
                    animate={{
                      scaleX: activeJourney ? 0.78 : 1,
                      opacity: activeJourney ? 0.3 : 0.48,
                    }}
                    transition={{ duration: 0.25 }}
                    className="mt-0.5 h-1 w-4.5 rounded-full bg-black/45 blur-[0.5px]"
                  />
                </motion.button>

                {/* Localized Starlight Sparkle Burst on Arrival or Hidden Secret Click */}
                <AnimatePresence>
                  {sparkleBurst && !save.settings.reducedMotion && (
                    <div
                      key={sparkleBurst.id}
                      aria-hidden="true"
                      style={{
                        left: `${sparkleBurst.x}%`,
                        top: `${sparkleBurst.y}%`,
                      }}
                      className="pointer-events-none absolute z-40 h-0 w-0"
                    >
                      <motion.span
                        initial={{ x: '-50%', y: '-50%', scale: 0.25, opacity: 0.95 }}
                        animate={{ x: '-50%', y: '-50%', scale: 1.35, opacity: 0 }}
                        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute left-0 top-0 h-12 w-12 rounded-full border-2 border-amber-200/90 shadow-[0_0_18px_rgba(251,191,36,0.85)]"
                      />
                      {[
                        { tx: -28, ty: -22, color: 'bg-amber-200', delay: 0 },
                        { tx: 30, ty: -20, color: 'bg-fuchsia-200', delay: 0.025 },
                        { tx: -24, ty: 24, color: 'bg-sky-200', delay: 0.045 },
                        { tx: 26, ty: 22, color: 'bg-amber-300', delay: 0.03 },
                        { tx: 0, ty: -32, color: 'bg-white', delay: 0.015 },
                        { tx: 0, ty: 30, color: 'bg-violet-200', delay: 0.05 },
                      ].map((sp, idx) => (
                        <motion.span
                          key={idx}
                          initial={{ x: 0, y: 0, scale: 0.6, opacity: 1 }}
                          animate={{ x: sp.tx, y: sp.ty, scale: 0.1, opacity: 0 }}
                          transition={{ duration: 0.72, delay: sp.delay, ease: [0.16, 1, 0.3, 1] }}
                          className={`absolute left-0 top-0 h-1.5 w-1.5 rounded-full shadow-[0_0_8px_rgba(253,224,71,0.9)] ${sp.color}`}
                        />
                      ))}
                    </div>
                  )}
                </AnimatePresence>
              </div>

              {/* Active Pony Travel / Arrival Status Ribbon inside Map Stage */}
              <AnimatePresence>
                {(activeJourney || journeyNotice) && (
                  <motion.div
                    key={activeJourney ? `travel-${activeJourney.id}` : `notice-${journeyNotice?.destId}`}
                    role="status"
                    aria-live="polite"
                    initial={save.settings.reducedMotion ? { opacity: 1, x: '-50%', y: 0 } : { opacity: 0, x: '-50%', y: 10 }}
                    animate={{ opacity: 1, x: '-50%', y: 0 }}
                    exit={save.settings.reducedMotion ? { opacity: 0 } : { opacity: 0, x: '-50%', y: 8 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                    className={`pointer-events-none absolute bottom-2 left-1/2 z-40 flex max-w-[90%] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-lg backdrop-blur-md ${
                      (activeJourney?.newlyUnlocked ?? journeyNotice?.newlyUnlocked)
                        ? 'border-amber-300/70 bg-[#211347]/92 text-amber-100'
                        : 'border-sky-300/45 bg-[#0b132d]/88 text-sky-100'
                    }`}
                  >
                    <Navigation className="h-3 w-3 shrink-0 text-amber-300" />
                    <span className="truncate">{activeJourney ? activeJourney.reason : journeyNotice?.text}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Compact Tap-to-Inspect Location Quick HUD (top-left when a location is tapped) */}
              {focusedLoc && (
                <div className="pointer-events-auto absolute left-2 top-2 z-40 flex max-w-[58%] items-center gap-1.5 rounded-xl border border-amber-300/40 bg-[#0b1026]/86 px-2 py-1 text-xs shadow-lg backdrop-blur-md sm:max-w-[64%] sm:gap-2 sm:px-2.5">
                  <button
                    type="button"
                    onClick={handleResetView}
                    aria-label="Return to full Equestria map"
                    className="flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white/10 px-2 text-[11px] font-semibold text-white hover:bg-white/20"
                  >
                    <ArrowLeft className="h-3 w-3 shrink-0" />
                    <span className="hidden sm:inline">Map</span>
                  </button>
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-display text-[11px] font-bold text-amber-200 sm:text-xs">
                      {focusedLoc.name}
                    </span>
                    <span className="ml-1.5 hidden text-[11px] text-slate-300 sm:inline">
                      · {focusedLocUnlocked ? (focusedOpenQuests.length > 0 ? `${focusedOpenQuests.length} open` : 'All quests done') : `Ch.${focusedLoc.unlockChapter} Locked`}
                    </span>
                  </div>
                  {focusedLocUnlocked && focusedLoc.duelOpponentId && (() => {
                    const guardian = getNpcById(focusedLoc.duelOpponentId);
                    if (!guardian) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => onChallengeNpc(guardian.id)}
                        className="hidden min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-amber-400 px-2 text-[11px] font-bold text-[#191034] hover:bg-amber-300 md:flex"
                      >
                        <Swords className="h-3 w-3 shrink-0" />
                        <span>Duel</span>
                      </button>
                    );
                  })()}
                </div>
              )}

              {/* Slim Top-Right Camera Zoom Controls */}
              <div className="pointer-events-auto absolute right-2 top-2 z-40 flex items-center gap-0.5 rounded-xl border border-white/15 bg-[#0b1026]/84 p-0.5 shadow-lg backdrop-blur-md sm:gap-1 sm:p-1">
                <button
                  type="button"
                  onClick={handleCenterOnAvatar}
                  aria-label="Center map on your pony"
                  title="Center on My Pony"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-amber-300 hover:bg-white/15 hover:text-amber-200 sm:h-8 sm:w-8"
                >
                  <Crosshair className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustZoom(-0.4)}
                  disabled={camera.zoom <= MIN_ZOOM + 0.01}
                  aria-label="Zoom out map"
                  title="Zoom Out"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 sm:h-8 sm:w-8"
                >
                  <ZoomOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
                <span className="min-w-[30px] text-center font-mono-num tabular-nums text-[10px] font-semibold text-amber-200 sm:min-w-[34px] sm:text-[11px]">
                  {camera.zoom.toFixed(1)}×
                </span>
                <button
                  type="button"
                  onClick={() => handleAdjustZoom(0.4)}
                  disabled={camera.zoom >= MAX_ZOOM - 0.01}
                  aria-label="Zoom in map"
                  title="Zoom In"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 sm:h-8 sm:w-8"
                >
                  <ZoomIn className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
                {isZoomedIn && (
                  <button
                    type="button"
                    onClick={handleResetView}
                    aria-label="Reset map zoom to full Equestria"
                    title="Reset to Full Map (Esc)"
                    className="flex h-7 items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-500/15 px-1.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 sm:h-8 sm:px-2 sm:text-[11px]"
                  >
                    <Maximize2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                )}
              </div>

              {/* Subtle Bottom-Left Interaction Hint When Zoomed */}
              {isZoomedIn && !activeJourney && !journeyNotice && (
                <div className="pointer-events-none absolute bottom-2 left-2 z-40 hidden rounded-lg bg-[#0b1026]/76 px-2 py-0.5 text-[10px] text-slate-300 backdrop-blur-sm sm:block">
                  Drag to pan · Tap landmarks to explore · Esc to zoom out
                </div>
              )}
            </div>

            {/* Area Complete / Move On to Next Unlocked Area Action Bar */}
            {nextDestSuggestion &&
              !activeJourney &&
              (nextDestSuggestion.currentAreaCleared || Boolean(newlyUnlockedHighlightId)) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/40 bg-gradient-to-r from-[#1f164a] via-[#17214d] to-[#1a1848] px-3 py-2 text-xs shadow-lg">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
                    <span className="min-w-0 break-words font-medium text-amber-50">
                      {nextDestSuggestion.reason}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      startAvatarJourney({
                        toLocationId: nextDestSuggestion.location.id,
                        reason: `Arrived at ${nextDestSuggestion.location.name}`,
                        newlyUnlocked: newlyUnlockedHighlightId === nextDestSuggestion.location.id,
                      })
                    }
                    className="equestria-gold-btn flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-bold"
                  >
                    <Navigation className="h-3.5 w-3.5 shrink-0" />
                    <span>Move to {nextDestSuggestion.location.name}</span>
                  </button>
                </div>
              )}

            {/* Clean Unboxed Cartographic Map Key */}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-[11px] text-slate-300">
              <span className="font-semibold text-amber-100">Legend</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-amber-200">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[9px] font-black text-[#1b1036]">!</span>
                Quest
              </span>
              <span className="inline-flex items-center gap-1 text-sky-300">
                <Compass className="h-3 w-3" /> Tracked
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Gift className="h-3 w-3" /> Claim
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-200">
                <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Cleared
              </span>
              <span className="inline-flex items-center gap-1 text-sky-200">
                <Sparkles className="h-3 w-3 text-amber-300" /> Landmark
              </span>
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Lock className="h-3 w-3" /> Locked
              </span>
            </div>
          </div>

          {/* Unlabeled Map Landmark Inspection Panel */}
          {inspectedUnlabeled && (
            <section className="min-w-0 space-y-2 rounded-2xl border border-amber-300/35 bg-[#171638] p-4 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>
                      Uncharted Landmark · {getRegionById(inspectedUnlabeled.regionId)?.name ?? 'Heartlands'}
                    </span>
                  </div>
                  <h2 className="mt-0.5 font-display text-base font-bold text-white">
                    {inspectedUnlabeled.provisionalLabel}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUnlabeled(null);
                    setCamera(DEFAULT_CAMERA);
                  }}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="Close uncharted landmark info"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-200">{inspectedUnlabeled.visualDescription}</p>
              <p className="text-[11px] text-amber-200/80">{inspectedUnlabeled.notes}</p>
            </section>
          )}

          {/* Location Selector Strip (clicking also smoothly zooms the map & shows location quests) */}
          <div className="flex max-w-full gap-2 overflow-x-auto pb-1">
            {filteredStripLocations.map((loc) => {
              const unlocked = save.unlockedLocations.includes(loc.id);
              const isFocused = loc.id === focusedLocationId;
              const active = loc.id === save.currentLocation;
              const guardianDefeated = loc.duelOpponentId ? defeatedIds.includes(loc.duelOpponentId) : false;
              const locQuestCount = (allQuestsByLocation.get(loc.id) ?? []).filter((q) => {
                const st = getQuestStatus(q, save);
                return st === 'ready_to_claim' || st === 'active' || st === 'available';
              }).length;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => handleFocusLocation(loc.id)}
                  title={unlocked ? `Zoom into ${loc.name} (${loc.region})` : `Zoom & inspect locked: ${loc.unlockHint}`}
                  className={`flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    isFocused
                      ? 'border-sky-300 bg-amber-500 text-slate-950 font-bold shadow'
                      : active
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : unlocked
                          ? 'border-white/10 bg-[#171436] text-slate-200 hover:border-amber-300/60 hover:bg-white/10'
                          : 'border-white/10 bg-slate-950/60 text-slate-400 hover:border-amber-300/40'
                  }`}
                >
                  {guardianDefeated ? (
                    <CheckCircle2
                      className={`h-3.5 w-3.5 ${isFocused ? 'text-slate-900' : 'text-emerald-400'}`}
                    />
                  ) : !unlocked ? (
                    <Lock className={`h-3 w-3 ${isFocused ? 'text-slate-900' : 'text-amber-300/70'}`} />
                  ) : null}
                  <span
                    className={`font-mono-num tabular-nums text-[10px] ${
                      isFocused ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {loc.storyOrder}.
                  </span>
                  <span>{loc.name}</span>
                  {locQuestCount > 0 && (
                    <span
                      className={`font-mono-num tabular-nums text-[10px] font-bold ${
                        isFocused ? 'text-slate-900' : 'text-amber-300'
                      }`}
                    >
                      · {locQuestCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Connected Right-Hand Panel: Switches to ALL Quests for Clicked Area When Zoomed In */}
        <aside className="equestria-panel-royal explore-journal-panel flex min-h-0 min-w-0 flex-col space-y-2.5 rounded-2xl p-3.5 sm:p-4">
          {focusedLoc ? (
            <>
              {/* Focused Area Header */}
              <div className="shrink-0 space-y-2 border-b border-white/10 pb-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-semibold text-sky-300">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span>{focusedLoc.region}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className={focusedLocUnlocked ? 'text-emerald-300' : 'text-amber-300'}>
                        {focusedLocUnlocked
                          ? save.currentLocation === focusedLoc.id
                            ? 'You Are Here'
                            : 'Unlocked'
                          : `Locked (Ch.${focusedLoc.unlockChapter})`}
                      </span>
                    </div>
                    <h2 className="mt-0.5 truncate font-display text-lg font-bold text-white">
                      {focusedLoc.name}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={handleResetView}
                    className="flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:border-amber-300 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                    <span>All Quests</span>
                  </button>
                </div>

                {!focusedLocUnlocked ? (
                  <div className="rounded-xl border border-amber-300/30 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
                    <span className="font-bold">Unlock Requirement: </span>
                    {focusedLoc.unlockHint ?? `Reach Chapter ${focusedLoc.unlockChapter} in Explorer Mode.`}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {focusedLoc.duelOpponentId && (() => {
                      const areaGuardian = getNpcById(focusedLoc.duelOpponentId);
                      if (!areaGuardian) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => onChallengeNpc(areaGuardian.id)}
                          className="flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                        >
                          <Swords className="h-3.5 w-3.5 shrink-0" />
                          <span>Duel {areaGuardian.name}</span>
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        const panel = document.getElementById('explore-location-panel');
                        panel?.scrollIntoView({
                          behavior: save.settings.reducedMotion ? 'auto' : 'smooth',
                          block: 'start',
                        });
                      }}
                      className="flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200 hover:border-sky-300 hover:text-white"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>
                        Landmarks ({getLocationExplorationProgress(focusedLoc, save.discoveredPois).discovered}/
                        {focusedLoc.pois.length})
                      </span>
                    </button>
                  </div>
                )}

                {/* Quick-hop connected neighboring locations */}
                {focusedLoc.connectedLocationIds.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pt-0.5 text-[11px]">
                    <span className="shrink-0 text-slate-400">Nearby:</span>
                    {focusedLoc.connectedLocationIds.map((nid) => {
                      const nLoc = getLocationById(nid);
                      if (!nLoc) return null;
                      const nUnlocked = save.unlockedLocations.includes(nid);
                      return (
                        <button
                          key={nid}
                          type="button"
                          onClick={() => handleFocusLocation(nid)}
                          className="flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-white/10 bg-slate-950/70 px-2 text-[11px] text-slate-200 hover:border-amber-300/60 hover:text-white"
                        >
                          {!nUnlocked && <Lock className="h-2.5 w-2.5 text-amber-300/75" />}
                          <span>{nLoc.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Filter Tabs for All Quests in This Focused Area */}
              <div className="grid shrink-0 grid-cols-3 gap-1 rounded-xl bg-slate-950/80 p-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAreaQuestFilter('all')}
                  className={`flex min-h-[34px] items-center justify-center truncate rounded-lg px-2 font-semibold transition ${
                    areaQuestFilter === 'all' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  All ({focusedLocQuests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAreaQuestFilter('open')}
                  className={`flex min-h-[34px] items-center justify-center truncate rounded-lg px-2 font-semibold transition ${
                    areaQuestFilter === 'open' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Open ({focusedOpenQuests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAreaQuestFilter('done')}
                  className={`flex min-h-[34px] items-center justify-center truncate rounded-lg px-2 font-semibold transition ${
                    areaQuestFilter === 'done' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Done ({focusedDoneQuests.length})
                </button>
              </div>

              <div className="explore-journal-list space-y-2.5 pr-1">
                {displayedFocusedQuests.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-slate-950/60 p-4 text-center text-xs text-slate-300">
                    {focusedLocQuests.length === 0
                      ? `No quests are currently assigned to ${focusedLoc.name}. Explore landmarks or hop to a nearby area!`
                      : areaQuestFilter === 'done'
                        ? `No completed quests recorded in ${focusedLoc.name} yet.`
                        : `All quests in ${focusedLoc.name} are complete!`}
                  </div>
                ) : (
                  displayedFocusedQuests.map((q) => renderQuestCard(q, focusedLoc.id))
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <ScrollText className="h-4 w-4 shrink-0 text-amber-300" />
                  <h2 className="font-display text-lg font-bold text-white">Quest Journal</h2>
                </div>
                <div className="flex items-center gap-2">
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('quests')}
                      className="flex min-h-[32px] items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-sky-300 hover:underline"
                    >
                      <BookOpen className="h-3.5 w-3.5 shrink-0" />
                      <span>All Categories</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileJournalOpen((open) => !open)}
                    aria-expanded={mobileJournalOpen}
                    aria-label={mobileJournalOpen ? 'Collapse Quest Journal' : 'Expand Quest Journal'}
                    className="explore-journal-toggle flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 text-[11px] font-semibold text-slate-200 lg:hidden"
                  >
                    {mobileJournalOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    <span>{mobileJournalOpen ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
              </div>

              <div
                className={`explore-journal-body ${
                  mobileJournalOpen ? 'flex' : 'hidden lg:flex'
                } min-h-0 flex-1 flex-col space-y-2.5`}
              >
                <div className="grid shrink-0 grid-cols-4 gap-1 rounded-xl bg-slate-950/80 p-1 text-[10px] sm:text-[11px]">
                  <button
                    type="button"
                    onClick={() => setJournalTab('active')}
                    className={`flex min-h-[34px] min-w-0 items-center justify-center truncate rounded-lg px-1 font-semibold transition ${
                      journalTab === 'active' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Active ({activeQuests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalTab('available')}
                    className={`flex min-h-[34px] min-w-0 items-center justify-center truncate rounded-lg px-1 font-semibold transition ${
                      journalTab === 'available' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Open ({availableQuests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalTab('here')}
                    className={`flex min-h-[34px] min-w-0 items-center justify-center truncate rounded-lg px-1 font-semibold transition ${
                      journalTab === 'here' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Here ({questsAtCurrentLocation.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalTab('completed')}
                    className={`flex min-h-[34px] min-w-0 items-center justify-center truncate rounded-lg px-1 font-semibold transition ${
                      journalTab === 'completed' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Done ({completedQuests.length})
                  </button>
                </div>

                <div className="explore-journal-list space-y-2.5 pr-1">
                  {displayedJournalQuests.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-slate-950/60 p-4 text-center text-xs text-slate-300">
                      {journalTab === 'here'
                        ? `No pending quests targeting ${activeLoc.name}. Click any area on the map to zoom in and view its quests.`
                        : journalTab === 'completed'
                          ? 'Complete quest objectives to record them here.'
                          : 'No quests matching this filter.'}
                    </div>
                  ) : (
                    displayedJournalQuests.map((quest) => renderQuestCard(quest, null))
                  )}
                </div>
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Current Location Detail Panel */}
      <section
        id="explore-location-panel"
        className="rounded-2xl border border-white/15 p-4 shadow-xl sm:p-6"
        style={{
          background: `linear-gradient(135deg, ${activeLoc.palette.skyTop}, ${activeLoc.palette.skyBottom})`,
        }}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-amber-300">
              <Compass className="h-4 w-4 shrink-0" />
              <span>
                Region: {activeRegion?.name ?? activeLoc.region} · Area {activeLoc.storyOrder ?? 1}
              </span>
              {activeLoc.mapPlacement === 'sublocation' && (
                <>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-sky-200">Ponyville District</span>
                </>
              )}
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums text-emerald-300">
                Explored {activeLocExplore.discovered}/{activeLocExplore.total}
              </span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">{activeLoc.name}</h2>
            <p className="text-xs font-medium text-amber-200/90">{activeLoc.tagline}</p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-100/90">{activeLoc.description}</p>
            {activeLoc.geographicalFeatures.length > 0 && (
              <p className="mt-1.5 text-xs text-slate-300">
                <span className="font-semibold text-amber-200">Geography: </span>
                {activeLoc.geographicalFeatures.join(' · ')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleFocusLocation(activeLoc.id, { skipTravel: true })}
              className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/20 bg-black/30 px-4 py-2 text-xs font-semibold text-white hover:border-amber-300 hover:bg-black/45"
            >
              <Crosshair className="h-4 w-4 shrink-0 text-sky-300" />
              <span>Zoom on Map</span>
            </button>

            {duelOpponent && (
              <button
                type="button"
                onClick={() => onChallengeNpc(duelOpponent.id)}
                className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-500 px-5 py-2.5 text-center text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
              >
                <Swords className="h-4 w-4 shrink-0" />
                <span>Challenge {duelOpponent.name}</span>
              </button>
            )}
          </div>
        </div>

        {/* Connected Map Routes */}
        {activeLoc.connectedLocationIds.length > 0 && (
          <div className="mt-4 rounded-xl border border-white/15 bg-black/25 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <Navigation className="h-3.5 w-3.5 shrink-0" />
              <span>Connected Routes from {activeLoc.name}</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {activeLoc.connectedLocationIds.map((neighborId) => {
                const neighbor = getLocationById(neighborId);
                if (!neighbor) return null;
                const unlocked = save.unlockedLocations.includes(neighbor.id);
                const routeName = activeLoc.routeLabels?.[neighbor.id];
                return (
                  <button
                    key={neighbor.id}
                    type="button"
                    onClick={() => handleFocusLocation(neighbor.id)}
                    className={`flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                      unlocked
                        ? 'border-sky-300/35 bg-slate-950/65 text-white hover:border-amber-300 hover:bg-slate-900'
                        : 'border-white/10 bg-slate-950/45 text-slate-400 hover:border-amber-300/40'
                    }`}
                  >
                    {unlocked ? (
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300/80" />
                    )}
                    <span>
                      <strong className="font-semibold">{neighbor.name}</strong>
                      {routeName ? <span className="text-slate-300"> · {routeName}</span> : null}
                      {!unlocked ? <span className="text-amber-300/90"> (Locked)</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {/* Points of Interest & Lore Discoveries */}
          <div className="min-w-0 rounded-xl border border-white/15 bg-black/30 p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-300">
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>Landmarks &amp; Exploration Lore</span>
              </span>
              <span className="font-mono-num tabular-nums text-[11px] text-emerald-300">
                {activeLocExplore.discovered}/{activeLocExplore.total}
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {activeLoc.pois.map((poi) => {
                const discovered = save.discoveredPois.includes(poi.id);
                const isFocused = focusedPoiId === poi.id;
                return (
                  <div
                    key={poi.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-slate-950/60 p-3 transition sm:flex-nowrap ${
                      isFocused ? 'border-sky-400 ring-2 ring-sky-400/60' : 'border-white/10'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-white">
                        <span className="break-words">{poi.name}</span>
                        {poi.isHiddenDiscovery && (
                          <span className="text-[10px] font-semibold text-sky-300">· Hidden Discovery</span>
                        )}
                      </div>
                      <p className="mt-0.5 break-words text-[11px] text-slate-300">{poi.description}</p>
                      {discovered && poi.loreEntry && (
                        <p className="mt-1.5 border-t border-white/10 pt-1.5 text-[11px] italic leading-snug text-amber-100/90">
                          Archive Lore: {poi.loreEntry}
                        </p>
                      )}
                      <div className="mt-1 font-mono-num tabular-nums text-[11px] text-amber-300">
                        {poi.rewardBits ? `+${poi.rewardBits} Bits` : ''}{' '}
                        {poi.rewardXp ? `· +${poi.rewardXp} XP` : ''}{' '}
                        {poi.rewardCardId ? `· Card ${poi.rewardCardId}` : ''}
                      </div>
                    </div>
                    {discovered ? (
                      <button
                        type="button"
                        onClick={() => handleMoveToPoi(activeLoc, poi)}
                        title={`Send ${save.avatar.name} to visit ${poi.name} on the map`}
                        className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 hover:border-emerald-300 hover:bg-emerald-500/20"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Explored</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isRewardPending?.(`poi:${poi.id}`)}
                        onClick={() => handleMoveToPoi(activeLoc, poi)}
                        className="min-h-[40px] shrink-0 whitespace-nowrap rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        {isRewardPending?.(`poi:${poi.id}`) ? 'Inspecting...' : 'Inspect'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Local Characters */}
          <div className="min-w-0 rounded-xl border border-white/15 bg-black/30 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Characters Here ({activeLoc.npcIds.length})</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {activeLoc.npcIds.map((nid) => {
                const npc = getNpcById(nid);
                if (!npc) return null;
                const isDefeated = defeatedIds.includes(npc.id);
                const isFriend = isNpcUnlockedAsFriend(npc, save);
                const canTalk = isNpcApproachableOnMap(npc, save);
                const dailyStatus = canTalk ? getNpcDailyInteractionStatus(save, npc.id, getEstimatedServerNowMs()) : null;
                const rank = getFriendshipRankInfo(save.friendship[npc.id] ?? 0);

                return (
                  <div
                    key={npc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/60 p-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <NpcPortrait
                        npc={npc}
                        customImages={customImages}
                        size="sm"
                        locked={!canTalk}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-white">
                          <span>{npc.name}</span>
                          {isFriend ? (
                            <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-300">
                              <Heart className="h-3 w-3 fill-rose-400 text-rose-400" />
                              Lv.{rank.level} · {rank.statusLabel}
                            </span>
                          ) : canTalk ? (
                            <span className="text-[10px] font-medium text-sky-300">· Ready to Meet</span>
                          ) : (
                            <span className="text-[10px] font-medium text-amber-300">· Beat Guardian to Unlock</span>
                          )}
                          {dailyStatus?.available && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300">
                              <Sun className="h-3 w-3 shrink-0" />
                              <span>Daily Chat</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-300">{npc.title}</div>
                        <div className="mt-0.5 text-[11px] text-amber-200">
                          Deck: {npc.deckName} ({npc.aiDifficulty}){isDefeated ? ' · Defeated' : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!canTalk}
                        onClick={() => onTalkNpc(npc.id)}
                        title={canTalk ? `Talk to ${npc.name}` : `Defeat ${npc.name} first to unlock Talk`}
                        className={`flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          canTalk
                            ? 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                            : 'cursor-not-allowed border-white/10 bg-slate-900 text-slate-500'
                        }`}
                      >
                        {!canTalk && <Lock className="h-3 w-3" />}
                        <span>Talk</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChallengeNpc(npc.id)}
                        className="min-h-[40px] whitespace-nowrap rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        Duel
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Compact Regional Completion Tracker (inside Location Detail Panel — zero map clutter) */}
        <div className="mt-4">
          <RegionCompletionCard
            report={evaluateRegionCompletion(activeLoc.regionId, save)}
            compact
            onClaimReward={onClaimRegionCompletion}
          />
        </div>
      </section>

      {/* Mysteries of Equestria Hub Modal */}
      {mysteryHubOpen && (
        <MysteryHubModal
          save={save}
          onClose={() => setMysteryHubOpen(false)}
          onDiscoverClue={(clueId) => onDiscoverMysteryClue?.(clueId)}
          onDiscoverPath={(pathId) => onDiscoverSecretPath?.(pathId)}
          onClaimChapter={(chapterId) => onClaimMysteryChapter?.(chapterId)}
          onClaimRegion={(regionId) => onClaimRegionCompletion?.(regionId)}
          onOpenSecretChallenge={(challengeId) => {
            setMysteryHubOpen(false);
            setSelectedSecretChallengeId(challengeId);
          }}
          onLocatePathOnMap={(pathId) => {
            const sp = SECRET_PATHS.find((p) => p.id === pathId);
            if (sp) {
              setSelectedRegionFilter('all');
              setCamera(computeCameraForPoint(sp.mapX, sp.mapY, AREA_ZOOM));
            }
          }}
        />
      )}

      {/* Secret Challenge Stake & Battle Confirmation Modal */}
      {selectedSecretChallengeId && (
        <SecretChallengeModal
          challengeId={selectedSecretChallengeId}
          save={save}
          starting={startingSecretBattle}
          onClose={() => setSelectedSecretChallengeId(null)}
          onConfirmStartBattle={(challengeId) => {
            setSelectedSecretChallengeId(null);
            onStartSecretBattle?.(challengeId);
          }}
        />
      )}

      {/* Secret Map Easter Egg Discovery Popup */}
      {revealedEggModal && (() => {
        const { egg, newlyFound, wasNewCard } = revealedEggModal;
        const rewardCard = cardDB.getCardById(egg.rewardCardId) ?? null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="easter-egg-modal-title"
            onClick={() => setRevealedEggModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#090518]/80 p-3 backdrop-blur-md sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="equestria-panel-royal relative w-full max-w-2xl overflow-hidden rounded-3xl border border-amber-300/45 shadow-[0_28px_80px_rgba(6,3,18,0.88)]"
            >
              {/* Soft royal top crest sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-amber-300/14 via-fuchsia-400/8 to-transparent"
              />

              {/* Header */}
              <div className="relative flex items-start justify-between gap-3 border-b border-amber-200/15 px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>{newlyFound ? 'Hidden Equestria Secret Unlocked' : 'Discovered Map Secret'}</span>
                    <span className="text-violet-400/50" aria-hidden="true">·</span>
                    <span className="font-mono-num tabular-nums text-violet-200/90">
                      #{egg.order} of {EQUESTRIA_MAP_EASTER_EGGS.length}
                    </span>
                  </div>
                  <h2
                    id="easter-egg-modal-title"
                    className="mt-1 font-display text-xl font-bold text-amber-50 sm:text-2xl"
                  >
                    {egg.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-violet-200/80">{egg.regionLabel}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setRevealedEggModal(null)}
                  aria-label="Close secret discovery"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-violet-200 transition hover:border-amber-300/50 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="relative grid gap-5 p-5 sm:grid-cols-[210px_1fr] sm:items-center sm:p-6">
                {/* Reward Card Showcase */}
                <div className="flex flex-col items-center">
                  {rewardCard ? (
                    <div className="w-[184px] sm:w-[200px]">
                      <KayouCardView
                        card={rewardCard}
                        customImages={customImages}
                        ownedCount={save.collection[rewardCard.id] ?? 1}
                        interactiveFoil
                        eagerImage
                        onClick={() => onInspectCard?.(rewardCard)}
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-[63/88] w-[184px] items-center justify-center rounded-2xl border border-amber-300/30 bg-[#1a1138] text-xs text-amber-200">
                      Card {egg.rewardCardId}
                    </div>
                  )}
                  {rewardCard && (
                    <div className="mt-2.5 text-center">
                      <div className="font-display text-xs font-bold text-amber-100">{rewardCard.name}</div>
                      <div className="font-mono-num text-[11px] text-violet-200/75">
                        {rewardCard.rarity} · {rewardCard.cardNumber}
                      </div>
                    </div>
                  )}
                </div>

                {/* Lore & Rewards */}
                <div className="flex min-w-0 flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <p className="text-sm leading-relaxed text-violet-50/95">{egg.lore}</p>

                    <div className="equestria-inset space-y-1.5 rounded-2xl px-4 py-3 text-xs">
                      <div className="font-semibold text-amber-200">
                        {newlyFound
                          ? wasNewCard
                            ? 'New Collectible Card Added to Your Binder'
                            : 'Collectible Card Copy Added to Your Binder'
                          : 'Secret Reward Already Claimed'}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num tabular-nums text-violet-100/90">
                        <span>{rewardCard ? `${rewardCard.name} (${rewardCard.rarity})` : egg.rewardCardId}</span>
                        {newlyFound && (
                          <>
                            <span className="text-violet-400/50" aria-hidden="true">·</span>
                            <span className="font-bold text-amber-300">+{egg.rewardBits} Bits</span>
                            <span className="text-violet-400/50" aria-hidden="true">·</span>
                            <span className="font-bold text-sky-300">+{egg.rewardXp} XP</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRevealedEggModal(null)}
                        className="equestria-gold-btn flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-bold"
                      >
                        <Compass className="h-3.5 w-3.5 shrink-0" />
                        <span>Keep Exploring</span>
                      </button>
                      {rewardCard && onInspectCard && (
                        <button
                          type="button"
                          onClick={() => onInspectCard(rewardCard)}
                          className="flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/35 bg-[#201447]/90 px-4 text-xs font-semibold text-amber-100 transition hover:border-amber-300 hover:bg-[#2a1a5c]"
                        >
                          <Star className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          <span>Inspect Card</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-violet-200/75">
                      <span className="font-mono-num tabular-nums">
                        {discoveredEasterEggsCount} of {EQUESTRIA_MAP_EASTER_EGGS.length} hidden map secrets found
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRevealedEggModal(null);
                          setShowSecretsAlmanac(true);
                        }}
                        className="font-semibold text-amber-300 hover:text-amber-200 hover:underline"
                      >
                        Secret Almanac
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Whispered Secrets Almanac Modal (cryptic riddles only — no spoilers) */}
      {showSecretsAlmanac && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="secrets-almanac-title"
          onClick={() => setShowSecretsAlmanac(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090518]/80 p-3 backdrop-blur-md sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="equestria-panel-royal flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-300/40 shadow-[0_28px_80px_rgba(6,3,18,0.88)]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-amber-200/15 px-5 py-4 sm:px-6">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>Royal Cartographer&apos;s Secret Ledger</span>
                </div>
                <h2
                  id="secrets-almanac-title"
                  className="mt-1 font-display text-xl font-bold text-amber-50"
                >
                  Hidden Map Secrets ({discoveredEasterEggsCount}/{EQUESTRIA_MAP_EASTER_EGGS.length})
                </h2>
                <p className="mt-0.5 text-xs text-violet-200/80">
                  Inspect tiny illustrations directly on the World Map—apples, trees, drifting balloons, distant ponies, and royal seals—to uncover secret collector cards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSecretsAlmanac(false)}
                aria-label="Close Secret Almanac"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-violet-200 transition hover:border-amber-300/50 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {EQUESTRIA_MAP_EASTER_EGGS.map((egg) => {
                const found = discoveredEasterEggSet.has(egg.id);
                const rewardCard = found ? cardDB.getCardById(egg.rewardCardId) : null;
                return (
                  <div
                    key={egg.id}
                    className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 ${
                      found
                        ? 'border-amber-300/35 bg-[#201447]/80'
                        : 'border-white/10 bg-[#120b2c]/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono-num tabular-nums text-[11px] font-semibold text-amber-300/90">
                          #{egg.order}
                        </span>
                        <span className="font-display font-bold text-amber-50">
                          {found ? egg.title : 'Unclaimed Secret'}
                        </span>
                        {found && (
                          <>
                            <span className="text-violet-400/50" aria-hidden="true">·</span>
                            <span className="text-[11px] text-emerald-300">{egg.regionLabel}</span>
                          </>
                        )}
                      </div>

                      {found ? (
                        <p className="mt-1 text-[11px] leading-relaxed text-violet-100/85">
                          Rewarded:{' '}
                          <span className="font-semibold text-amber-200">
                            {rewardCard ? `${rewardCard.name} (${rewardCard.rarity})` : egg.rewardCardId}
                          </span>
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] italic leading-relaxed text-violet-200/75">
                          “{egg.riddle}”
                        </p>
                      )}
                    </div>

                    {found ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setShowSecretsAlmanac(false);
                          setRevealedEggModal({ egg, newlyFound: false, wasNewCard: false });
                        }}
                        className="flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-300/35 bg-amber-400/10 px-3 text-[11px] font-semibold text-amber-200 transition hover:border-amber-300 hover:bg-amber-400/20"
                      >
                        <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                        <span>View</span>
                      </button>
                    ) : (
                      <span className="mt-0.5 flex shrink-0 items-center gap-1 text-[11px] font-medium text-violet-300/55">
                        <Lock className="h-3 w-3" />
                        <span>Hidden</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
