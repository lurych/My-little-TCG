import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Heart,
  Home,
  Layers,
  Library,
  LogIn,
  LogOut,
  Music,
  PackageOpen,
  Palette,
  ScrollText,
  Settings,
  Share2,
  Swords,
  Trophy,
  UserPlus,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import {
  type AuthSessionResponse,
  AuthUser,
  changeAccountPassword,
  claimRewardActionOnServer,
  fetchCurrentUser,
  getEstimatedServerNowMs,
  getStoredAuthToken,
  hasAuthenticatedSession,
  loginWithFirebaseToken,
  logoutAccount,
  saveDeckToServer,
  syncDailyTasksOnServer,
  syncSaveToServer,
  updateAccountProfileOnServer,
} from './auth/authClient';
import {
  blockChatUser,
  fetchBlockedUsers,
  fetchLobbyChat,
  fetchMatchChat,
  reportChatMessage,
  sendChatViaHttp,
  unblockChatUser,
} from './chat/chatClient';
import { AuthModal } from './components/AuthModal';
import { useFirebase } from './firebase/FirebaseContext';
import { CardImageImporterModal } from './components/CardImageImporterModal';
import { CardZoomModal } from './components/CardZoomModal';
import { DeveloperCardEffectLabModal } from './components/DeveloperCardEffectLabModal';
import { DeveloperStabilityDashboardModal } from './components/DeveloperStabilityDashboardModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EQUESTRIA_THEME_ART, HarmonyCrestMark } from './components/EquestriaThemeDecor';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallBanner';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { PlaytestModal, type PlaytestModalTab } from './components/PlaytestModal';
import { PlayerProfileModal, type ProfileModalTab } from './components/PlayerProfileModal';
import { PonyAvatarSvg } from './components/PonyAvatarSvg';
import { QuestRewardModal } from './components/QuestRewardModal';
import { SecretVictoryModal } from './components/SecretVictoryModal';
import { ShareGameModal, type ShareModalTab } from './components/ShareGameModal';
import { getSecretChallengeById } from './data/progression/mysteryAdventureData';
import { canChallengeStoryNpc } from './data/progression/storyProgressionGates';
import {
  claimMysteryChapterRewardInSave,
  claimRegionCompletionRewardInSave,
  discoverMysteryClueInSave,
  discoverSecretPathInSave,
  settleSecretBattleInSave,
  startSecretBattleStakeInSave,
  visitMysteryHubInSave,
} from './game/mysteryAdventureManager';
import { PLAYTEST_VERSION } from './data/playtestConfig';
import {
  clearPendingRoomInvite,
  loadPendingRoomInvite,
  parseShareDeepLinksFromLocation,
  savePendingRoomInvite,
} from './utils/shareLinks';
import {
  fetchPublicPlayerProfile,
  fetchSocialState,
  markSocialNotificationsRead,
  removeFriend,
  reportPlayerProfile,
  respondFriendRequest,
  respondMatchInviteViaHttp,
  searchSocialPlayers,
  sendFriendRequest,
  sendMatchInviteViaHttp,
  toggleFavoriteFriend,
} from './social/socialClient';
import type {
  CustomRoomFormat,
  CustomRoomSummary,
  CustomRoomVisibility,
  MatchResultSummaryPayload,
  MultiplayerHubTab,
  RematchOfferPayload,
} from './types/multiplayerHub';
import { ACHIEVEMENTS, QUESTS } from './data/campaign/storyCampaign';
import { loadBrowserCardDatabase, cardDB } from './data/cards/cardDatabase';
import { openBoosterPack } from './data/cards/packOpener';
import { buildLegalStarterDeck } from './data/cards/starterDecks';
import { getNpcById } from './data/characters/npcs';
import { getCosmeticSpec, getSkinSpec } from './data/cosmetics/cosmeticCatalog';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  DEFAULT_SOCIAL_PRIVACY,
  getProfileTitleSpec,
  normalizeProfileCustomization,
} from './data/cosmetics/profileCosmetics';
import { getNpcSleeveId, getSleeveSpec, isSleeveOwned } from './data/cosmetics/sleeveCatalog';
import {
  canEquipPlaymat,
  DEFAULT_PLAYMAT_ID,
  getNpcPlaymatId,
  getPlaymatSpec,
  resolveEffectivePlaymatId,
} from './data/cosmetics/playmatCatalog';
import { EQUESTRIA_LOCATIONS } from './data/locations/equestriaLocations';
import type { MapEasterEgg } from './data/locations/mapEasterEggs';
import {
  fetchCentralCardImageRegistry,
  fetchPublicCardOverrides,
  fetchPublicPublishedCms,
  fetchPublicPublishedCmsWithFallback,
  fetchPublicPublishedVersion,
  logoutDevSession,
} from './dev/devApiClient';
import { setCentralCardImageRegistrySnapshot } from './data/cards/cardArtworkManifest';
import {
  applyPublishedCardArtworkOnly,
  applyPublishedCmsBundle,
  disableCmsDraftPreview,
  getActiveSharedCardArtworkMap,
  hasPublishedCmsChanged,
  isCmsDraftPreviewActive,
  subscribeCmsRuntime,
} from './game/cmsRuntimeRegistry';
import type { PendingMapJourney } from './game/worldMapTravel';
import type { CmsPublishedBundle } from './types/devCentre';
import { abilityRegistry } from './engine/abilityRegistry';
import { validateDeck } from './engine/deckValidation';
import { createMatch } from './engine/gameEngine';
import { createTutorialMatchAtLesson } from './engine/tutorialScript';
import {
  addCardToCollection,
  advanceQuestsByEvent,
  applyDialogueChoiceToSave,
  applyMatchOutcomeToSave,
  applyOutfitPresetToAvatar,
  CharacterSleeveUnlockReward,
  claimDailyMissionInSave,
  claimDailyNpcInteractionInSave,
  claimMapEasterEggInSave,
  claimQuestReward,
  claimTournamentPrizeInSave,
  deleteOutfitPreset,
  discoverPoiInSave,
  evaluateCosmeticUnlocks,
  evaluateSleeveUnlocks,
  getDialogueChoiceRewardId,
  getQuestStatus,
  hasClaimedDialogueChoice,
  isNpcApproachableOnMap,
  isQuestReadyToClaim,
  MatchRewardsSummary,
  purchaseCosmeticWithBits,
  renameOutfitPreset,
  resolvePostBattleRedirect,
  resolveQuestNavigationPlan,
  saveOutfitPreset,
  visitWorldLocation,
  xpForNextLevel,
  type PostBattleRedirectSuggestion,
} from './game/progressionManager';
import { repairPlayerSaveStoryState } from './game/storylineIntegrityScanner';
import { CharacterSleeveUnlockModal } from './components/CharacterSleeveUnlockModal';
import {
  getDailyNpcInteractionRewardId,
  getDailyRewardId,
  getNpcDailyInteractionStatus,
  syncDailyTaskCycle,
} from './game/dailyTaskManager';
import {
  clearActiveMatchRecovery,
  loadActiveMatchRecovery,
  MultiplayerClient,
  MultiplayerStatus,
} from './multiplayer/wsClient';
import { BattleArenaScreen } from './screens/BattleArenaScreen';
import { CardBinderScreen } from './screens/CardBinderScreen';
import { CharacterCreatorScreen } from './screens/CharacterCreatorScreen';
import { CharactersScreen } from './screens/CharactersScreen';
import { CollectionScreen } from './screens/CollectionScreen';
import { DeckBuilderScreen } from './screens/DeckBuilderScreen';
import { DeveloperCentreScreen } from './screens/DeveloperCentreScreen';
import { HomeScreen } from './screens/HomeScreen';
import { PackOpeningScreen } from './screens/PackOpeningScreen';
import { ProfileSettingsScreen } from './screens/ProfileSettingsScreen';
import { QuestsCampaignScreen } from './screens/QuestsCampaignScreen';
import { SleevesScreen } from './screens/SleevesScreen';
import { TitleScreen } from './screens/TitleScreen';
import { TournamentsMultiplayerScreen } from './screens/TournamentsMultiplayerScreen';
import { WorldExploreScreen } from './screens/WorldExploreScreen';
import { loadPersistentCardArtwork } from './storage/cardArtworkStorage';
import { clearAllFailedImageUrls } from './utils/imageAssetCache';
import {
  createInitialSaveState,
  loadAccountCachedSave,
  loadCustomCardImages,
  loadLocalSave,
  persistAccountCachedSave,
  persistLocalSave,
  SAVE_STORAGE_KEY,
  saveCustomCardImages,
  validateAndMigrateSave,
} from './storage/saveManager';
import { CardImageOverride, DeckList, KayouCard } from './types/card';
import type { BlockedChatUser, ChatChannelType, ChatMessage } from './types/chat';
import { AIDifficulty, GameState, MatchResult } from './types/game';
import {
  AuthoritativeRewardAction,
  DialogueChoice,
  LocationId,
  PlayerFriend,
  PlayerSaveState,
  PointOfInterest,
  PonyAvatar,
  ProfileCustomization,
  Quest,
  QuestRewardRecord,
  RegionId,
  SavedOutfit,
  SecretBattleOutcomeSummary,
  SocialPrivacySettings,
} from './types/rpg';
import type {
  FriendEntry,
  MatchInviteRecord,
  PublicPlayerProfile,
  SocialNotification,
  SocialStateSnapshot,
} from './types/social';
import {
  checkInitialDeveloperToolsState,
  isDeveloperArtworkRouteRequested,
  isDeveloperCentreRouteRequested,
  isDeveloperEffectLabRouteRequested,
  isDeveloperStabilityRouteRequested,
  setDeveloperToolsEnabled,
} from './utils/developerAccess';
import { stabilityMonitor } from './utils/stabilityMonitor';

type AppTab =
  | 'home'
  | 'explore'
  | 'binder'
  | 'collection'
  | 'decks'
  | 'sleeves'
  | 'packs'
  | 'battle'
  | 'quests'
  | 'characters'
  | 'tournaments'
  | 'profile';

interface ActiveMatchSession {
  state: GameState;
  mySeatIndex: 0 | 1;
  isOnlinePvp: boolean;
  roomCode?: string;
  opponentNpcId?: string;
  challengeDifficulty?: PlayerSaveState['campaignDifficulty'];
  secretChallenge?: {
    challengeId: string;
    attemptId: string;
    stakeBits: number;
    packSetCode: string;
    opponentName: string;
  };
}

function mergeDedupChatMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[],
  blockedIds: Set<string>,
  limit: number
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of existing) {
    if (!blockedIds.has(m.senderId)) byId.set(m.id, m);
  }
  for (const m of incoming) {
    if (!blockedIds.has(m.senderId)) byId.set(m.id, m);
  }
  return Array.from(byId.values())
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-limit);
}

const EMPTY_SOCIAL_STATE: SocialStateSnapshot = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  incomingInvites: [],
  outgoingInvites: [],
  blockedUsers: [],
  notifications: [],
  unreadNotificationsCount: 0,
  myPresence: {
    status: 'offline',
    activityLabel: 'Offline',
    updatedAt: 0,
  },
  privacy: DEFAULT_SOCIAL_PRIVACY,
};

function sortFriendsOnlineFirst(list: FriendEntry[]): FriendEntry[] {
  const rank = (s: FriendEntry['profile']['presence']['status']) =>
    s === 'online' ? 0 : s === 'in_lobby' ? 1 : s === 'in_match' ? 2 : s === 'away' ? 3 : 4;
  return [...list].sort((a, b) => {
    const diff = rank(a.profile.presence.status) - rank(b.profile.presence.status);
    if (diff !== 0) return diff;
    return a.profile.displayName.localeCompare(b.profile.displayName);
  });
}

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [startupStage, setStartupStage] = useState<'database' | 'session' | 'ready' | 'error'>('database');
  const [initRetryNonce, setInitRetryNonce] = useState(0);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [showTitle, setShowTitle] = useState(true);
  const [isNewPlayer, setIsNewPlayer] = useState(true);
  const [save, setSave] = useState<PlayerSaveState | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const {
    firebaseUser,
    initialCloudHydrationDone,
    cloudSyncStatus,
    cloudError,
    latestCloudSave,
    syncSaveToFirestore,
    signOutFirebase,
  } = useFirebase();
  const googleAccount = useMemo(
    () =>
      firebaseUser
        ? {
            uid: firebaseUser.uid,
            displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Google Player',
            email: firebaseUser.email || '',
            emailVerified: Boolean(firebaseUser.emailVerified),
          }
        : null,
    [firebaseUser]
  );
  const forceFirestoreSyncRef = useRef(false);
  const [accountSyncState, setAccountSyncState] = useState<'idle' | 'saving' | 'synced' | 'error'>('idle');
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
  const [localCustomImages, setLocalCustomImages] = useState<Record<string, CardImageOverride>>({});
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [creatorTab, setCreatorTab] = useState<'appearance' | 'wardrobe' | 'outfits'>('appearance');
  const [sleevesWorkshopMode, setSleevesWorkshopMode] = useState<'playmats' | 'sleeves'>('playmats');

  const [inspectedCard, setInspectedCard] = useState<KayouCard | null>(null);
  const [inspectedContext, setInspectedContext] = useState<{
    cards: KayouCard[];
    index: number;
    returnLabel?: string;
  } | null>(null);
  const [developerMode, setDeveloperMode] = useState<boolean>(() => checkInitialDeveloperToolsState());
  const [showDevCentre, setShowDevCentre] = useState<boolean>(() =>
    checkInitialDeveloperToolsState() && isDeveloperCentreRouteRequested()
  );
  const [cmsRevision, setCmsRevision] = useState(0);
  const customImages = useMemo(() => {
    void cmsRevision;
    const shared = getActiveSharedCardArtworkMap();
    return { ...localCustomImages, ...shared };
  }, [localCustomImages, cmsRevision]);
  const pendingCmsBundleRef = useRef<CmsPublishedBundle | null>(null);
  const activeMatchStateRef = useRef<boolean>(false);
  const [showImageImporter, setShowImageImporter] = useState<boolean>(() =>
    checkInitialDeveloperToolsState() && isDeveloperArtworkRouteRequested()
  );
  const [showEffectLab, setShowEffectLab] = useState<boolean>(() =>
    checkInitialDeveloperToolsState() && isDeveloperEffectLabRouteRequested()
  );
  const [showStabilityDashboard, setShowStabilityDashboard] = useState<boolean>(() =>
    checkInitialDeveloperToolsState() && isDeveloperStabilityRouteRequested()
  );
  const [importerInitialCardNum, setImporterInitialCardNum] = useState<string | undefined>(undefined);
  const [talkingNpcInitial, setTalkingNpcInitial] = useState<string | null>(null);
  const [selectedQuestInitial, setSelectedQuestInitial] = useState<string | null>(null);
  const [focusedExplorePoiId, setFocusedExplorePoiId] = useState<string | null>(null);
  const [pendingMapJourney, setPendingMapJourney] = useState<PendingMapJourney | null>(null);
  const [claimedRewardModal, setClaimedRewardModal] = useState<QuestRewardRecord | null>(null);
  const [toastMessages, setToastMessages] = useState<Array<{ id: string; text: string }>>([]);

  // Active Match & Online Multiplayer state
  const [activeMatch, setActiveMatch] = useState<ActiveMatchSession | null>(null);
  const activeMatchRef = useRef<ActiveMatchSession | null>(null);
  activeMatchRef.current = activeMatch;
  const [lastMatchRewards, setLastMatchRewards] = useState<MatchRewardsSummary | null>(null);
  const [lastSecretBattleOutcome, setLastSecretBattleOutcome] =
    useState<SecretBattleOutcomeSummary | null>(null);
  const [startingSecretBattle, setStartingSecretBattle] = useState(false);
  const [pendingCharacterSleeveUnlocks, setPendingCharacterSleeveUnlocks] = useState<
    CharacterSleeveUnlockReward[]
  >([]);
  const [mpStatus, setMpStatus] = useState<MultiplayerStatus>('disconnected');
  const [mpDetail, setMpDetail] = useState('');
  const [mpRoomCode, setMpRoomCode] = useState<string | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [activeCustomRoom, setActiveCustomRoom] = useState<CustomRoomSummary | null>(null);
  const [spectatingMatch, setSpectatingMatch] = useState<{
    roomCode: string;
    state: GameState;
    spectatorCount: number;
  } | null>(null);
  const [matchSpectatorCount, setMatchSpectatorCount] = useState(0);
  const [matchAllowSpectators, setMatchAllowSpectators] = useState(true);
  const [opponentReconnectDeadlineAt, setOpponentReconnectDeadlineAt] = useState<number | null>(null);
  const [matchResultSummary, setMatchResultSummary] = useState<MatchResultSummaryPayload | null>(null);
  const [rematchOffer, setRematchOffer] = useState<RematchOfferPayload | null>(null);
  const [hubInitialTab, setHubInitialTab] = useState<MultiplayerHubTab | undefined>(undefined);
  const [shareModalState, setShareModalState] = useState<{ open: boolean; tab: ShareModalTab }>({
    open: false,
    tab: 'game',
  });
  const [, setMpDiagTick] = useState(0);

  // Multiplayer Lobby & Match Chat state
  const [lobbyMessages, setLobbyMessages] = useState<ChatMessage[]>([]);
  const [lobbyUnreadCount, setLobbyUnreadCount] = useState(0);
  const [lobbyChatOpen, setLobbyChatOpen] = useState(false);
  const [matchMessagesByRoom, setMatchMessagesByRoom] = useState<Record<string, ChatMessage[]>>({});
  const [matchUnreadCount, setMatchUnreadCount] = useState(0);
  const [matchChatOpen, setMatchChatOpen] = useState(false);
  const [blockedChatUsers, setBlockedChatUsers] = useState<BlockedChatUser[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatConnected, setChatConnected] = useState(false);
  const [opponentConnected, setOpponentConnected] = useState(true);

  // Persistent Social Friends, Requests, Live Invites & Profile Modal state
  const [socialState, setSocialState] = useState<SocialStateSnapshot>(EMPTY_SOCIAL_STATE);
  const [viewedProfile, setViewedProfile] = useState<PublicPlayerProfile | null>(null);
  const [selfProfileModalTab, setSelfProfileModalTab] = useState<ProfileModalTab | null>(null);
  const [notificationsModalOpen, setNotificationsModalOpen] = useState(false);
  const [isManualAway, setIsManualAway] = useState(false);
  const [profileActionBusy, setProfileActionBusy] = useState(false);
  const [playtestModalTab, setPlaytestModalTab] = useState<PlaytestModalTab | null>(null);

  const authUserRef = useRef<AuthUser | null>(null);
  const lobbyChatOpenRef = useRef(false);
  const matchChatOpenRef = useRef(false);
  const activeMatchRoomRef = useRef<string | null>(null);
  const blockedChatUserIdsRef = useRef<Set<string>>(new Set());
  const seenChatMsgIdsRef = useRef<Set<string>>(new Set());

  const initialShareDeepLink = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        roomCode: null,
        inviteToken: null,
        spectateRoomCode: null,
        inviteFrom: null,
        friendUserId: null,
        isGameInvite: false,
      };
    }
    const parsed = parseShareDeepLinksFromLocation(
      window.location.search,
      window.location.hash,
      window.location.pathname
    );
    if (parsed.roomCode) {
      savePendingRoomInvite({
        roomCode: parsed.roomCode,
        inviteToken: parsed.inviteToken,
        inviteFrom: parsed.inviteFrom,
      });
      return parsed;
    }
    const persisted = loadPendingRoomInvite();
    if (persisted) {
      return {
        ...parsed,
        roomCode: persisted.roomCode,
        inviteToken: persisted.inviteToken,
        inviteFrom: persisted.inviteFrom ?? parsed.inviteFrom,
      };
    }
    return parsed;
  }, []);

  const [pendingRoomInvite, setPendingRoomInvite] = useState<string | null>(() => initialShareDeepLink.roomCode);
  const [pendingRoomInviteToken, setPendingRoomInviteToken] = useState<string | null>(
    () => initialShareDeepLink.inviteToken
  );
  const [pendingRoomInviteFrom, setPendingRoomInviteFrom] = useState<string | null>(
    () => initialShareDeepLink.inviteFrom
  );
  const [pendingSpectateRoom, setPendingSpectateRoom] = useState<string | null>(
    () => initialShareDeepLink.spectateRoomCode
  );
  const [incomingFriendInvite, setIncomingFriendInvite] = useState<{
    inviterName: string;
    friendUserId?: string;
    inviterLevel?: number;
    inviterOnline?: boolean;
    isVerifiedAccount?: boolean;
    dismissed?: boolean;
    requestSent?: boolean;
  } | null>(() => {
    if (!initialShareDeepLink.isGameInvite && !initialShareDeepLink.inviteFrom) return null;
    if (initialShareDeepLink.roomCode || initialShareDeepLink.spectateRoomCode) return null;
    return {
      inviterName: initialShareDeepLink.inviteFrom ?? 'A friend',
      friendUserId: initialShareDeepLink.friendUserId ?? undefined,
    };
  });
  const handledInitialInviteRef = useRef(false);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const mutableSaveRef = useRef<PlayerSaveState | null>(null);
  const forceReplaceNextSyncRef = useRef(false);
  const skipNextAutoSyncRef = useRef(false);
  const hasPendingClientSyncRef = useRef(false);
  const inFlightRewardsRef = useRef<Set<string>>(new Set());
  const [pendingRewardKeys, setPendingRewardKeys] = useState<string[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const initCompletedRef = useRef(false);
  const saveSyncInFlightRef = useRef(false);
  const pendingSaveSyncRef = useRef<{ save: PlayerSaveState; userId: string; forceReplace: boolean } | null>(null);
  const dailySyncInFlightRef = useRef(false);

  const isRewardPending = useCallback(
    (rewardKey: string) => pendingRewardKeys.includes(rewardKey),
    [pendingRewardKeys]
  );

  // Clean up any active toast timers on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const t of timers.values()) {
        window.clearTimeout(t);
      }
      timers.clear();
    };
  }, []);

  const pushToast = useCallback((msgs: string[]) => {
    if (msgs.length === 0) return;
    const created = msgs.map((text, idx) => ({
      id: `toast-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      text,
    }));
    setToastMessages((prev) => [...prev, ...created].slice(-4));
    for (const item of created) {
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(item.id);
        setToastMessages((prev) => prev.filter((t) => t.id !== item.id));
      }, 4500);
      toastTimersRef.current.set(item.id, timerId);
    }
  }, []);

  const refreshSocialState = useCallback(async () => {
    if (!hasAuthenticatedSession()) {
      setSocialState(EMPTY_SOCIAL_STATE);
      return;
    }
    const res = await fetchSocialState();
    if (res.ok && res.state) {
      setSocialState({
        ...res.state,
        friends: sortFriendsOnlineFirst(res.state.friends),
      });
      setBlockedChatUsers(res.state.blockedUsers);
    }
  }, []);

  // Load Official Kayou Database, active Account session, and Save once on startup (guarded against duplicate re-init)
  useEffect(() => {
    if (initCompletedRef.current) return;
    let mounted = true;
    const bootStart = Date.now();
    setDbError(null);
    setStartupStage('database');
    stabilityMonitor.recordInit('startup_begin', 'Loading official card database and session');

    const runInit = async () => {
      try {
        await loadBrowserCardDatabase();
        if (!mounted) return;
        // Apply any persisted developer card overrides & global published CMS content without blocking boot
        void fetchPublicCardOverrides().then((pub) => {
          if (!mounted || !pub || !pub.overrides) return;
          if (Object.keys(pub.overrides).length > 0) {
            cardDB.applyDevOverrides(pub.overrides);
            abilityRegistry.clearCache();
          }
        });
        void fetchPublicPublishedCmsWithFallback(2).then((cmsRes) => {
          if (!mounted || !cmsRes.ok) return;
          applyPublishedCmsBundle(cmsRes.data);
        });
        void fetchCentralCardImageRegistry().then((regRes) => {
          if (!mounted || !regRes.ok) return;
          setCentralCardImageRegistrySnapshot(regRes.data);
        });
        setStartupStage('session');
        stabilityMonitor.recordInit(
          'database_ready',
          `Loaded ${cardDB.getAllCards().length} official Kayou cards`,
          Date.now() - bootStart
        );

        const session: AuthSessionResponse = await fetchCurrentUser().catch(
          (): AuthSessionResponse => ({
            authenticated: false,
            networkError: true,
            sessionExpired: false,
          })
        );
        if (!mounted) return;

        setLocalCustomImages(loadCustomCardImages());
        void loadPersistentCardArtwork().then(({ images, migratedLegacyCount }) => {
          if (!mounted) return;
          if (Object.keys(images).length > 0) {
            setLocalCustomImages(images);
          }
          if (migratedLegacyCount > 0) {
            pushToast([`Upgraded ${migratedLegacyCount} card scan(s) to permanent IndexedDB storage.`]);
          }
        });

        if (session.authenticated && session.user) {
          setSessionExpiredNotice(false);
          setAuthUser(session.user);
          mpClientRef.current?.setAuthSession(true, getStoredAuthToken());
          mpClientRef.current?.connectSocialSession();
          void fetchBlockedUsers().then((bRes) => {
            if (mounted && bRes.ok) {
              setBlockedChatUsers(bRes.blockedUsers);
            }
          });
          void refreshSocialState();
          let serverSave: PlayerSaveState | null = null;
          if (session.save) {
            try {
              serverSave = validateAndMigrateSave(session.save);
            } catch {
              serverSave = null;
            }
          }
          const cachedSave = loadAccountCachedSave(session.user.id);
          let accountSave: PlayerSaveState | null = null;
          if (cachedSave && (!serverSave || cachedSave.updatedAt > serverSave.updatedAt)) {
            accountSave = cachedSave;
            void syncSaveToServer(cachedSave).then((res) => {
              if (!mounted) return;
              if (res.sessionExpired) setSessionExpiredNotice(true);
              setAccountSyncState(res.ok ? 'synced' : 'error');
            });
          } else if (serverSave) {
            accountSave = serverSave;
            persistAccountCachedSave(session.user.id, serverSave);
            setAccountSyncState('synced');
          } else {
            const fresh = createInitialSaveState('starter-twilight');
            fresh.profileId = session.user.id;
            fresh.avatar.name = session.user.displayName;
            accountSave = fresh;
            void syncSaveToServer(fresh).then((res) => {
              if (!mounted) return;
              if (res.sessionExpired) setSessionExpiredNotice(true);
              setAccountSyncState(res.ok ? 'synced' : 'error');
            });
          }
          accountSave = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(accountSave).save).save;
          mutableSaveRef.current = accountSave;
          skipNextAutoSyncRef.current = true;
          initCompletedRef.current = true;
          setSave(accountSave);
          setIsNewPlayer(!accountSave.avatarCreated);
          setStartupStage('ready');
          setDbReady(true);
          stabilityMonitor.recordInit('startup_complete', 'Authenticated session initialized', Date.now() - bootStart);
        } else {
          if (session.sessionExpired) {
            setSessionExpiredNotice(true);
            stabilityMonitor.recordInit('session_expired', 'Previous account session expired; loaded local save cleanly');
          } else if (session.networkError) {
            stabilityMonitor.recordInit('session_offline_fallback', 'Server unreachable on boot; loaded local save cleanly');
          }
          const loaded = loadLocalSave();
          const unlockedLocal = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(loaded.save).save).save;
          mutableSaveRef.current = unlockedLocal;
          initCompletedRef.current = true;
          setSave(unlockedLocal);
          setIsNewPlayer(loaded.isNewPlayer);
          setStartupStage('ready');
          setDbReady(true);
          stabilityMonitor.recordInit('startup_complete', 'Guest/local profile initialized', Date.now() - bootStart);
          if (loaded.recoveredFromError) {
            pushToast([`Save notice: ${loaded.recoveredFromError}`]);
          }
        }

        // Attempt automatic Online PvP match recovery if the player had an active match session
        const activeRecovery = loadActiveMatchRecovery();
        if (activeRecovery && mpClientRef.current) {
          stabilityMonitor.recordInit('match_recovery_attempt', `Restoring Room ${activeRecovery.roomCode}`);
          mpClientRef.current.restoreMatchSession(activeRecovery.roomCode, activeRecovery.reconnectToken);
          pushToast([`Reconnecting to active online match (${activeRecovery.roomCode})...`]);
        }
      } catch (err) {
        if (!mounted) return;
        const msg = err instanceof Error ? err.message : 'Failed to initialize card database.';
        setStartupStage('error');
        setDbError(msg);
        stabilityMonitor.recordInit('startup_error', msg, Date.now() - bootStart);
        stabilityMonitor.recordError({
          source: 'engine',
          scope: 'startup',
          error: err,
        });
      }
    };

    void runInit();
    return () => {
      mounted = false;
    };
  }, [initRetryNonce, pushToast, refreshSocialState]);

  const latestSaveRef = useRef<{ authUser: AuthUser | null; save: PlayerSaveState | null }>({
    authUser: null,
    save: null,
  });

  // Serialized single-flight account save queue: prevents concurrent PUT races & 409 storms
  const flushAccountSaveQueue = useCallback(async () => {
    if (saveSyncInFlightRef.current) return;
    while (pendingSaveSyncRef.current) {
      const job = pendingSaveSyncRef.current;
      pendingSaveSyncRef.current = null;

      // Guard: never silently overwrite an existing cloud save with an uncreated blank profile unless explicitly forced
      const collectionSize = Object.keys(job.save.collection ?? {}).length;
      if (!job.forceReplace && !job.save.avatarCreated && collectionSize <= 15 && job.save.stats.matchesPlayed === 0) {
        hasPendingClientSyncRef.current = false;
        continue;
      }

      saveSyncInFlightRef.current = true;
      try {
        const res = await syncSaveToServer(job.save, false, job.forceReplace);
        if (res.sessionExpired) {
          hasPendingClientSyncRef.current = false;
          pendingSaveSyncRef.current = null;
          setSessionExpiredNotice(true);
          setAccountSyncState('error');
          stabilityMonitor.recordError({
            source: 'network',
            scope: 'account_save_sync',
            error: 'Account session expired while syncing save (local progress preserved).',
          });
          break;
        }
        if (res.status === 409 && res.conflictSave) {
          try {
            const reconciled = evaluateCosmeticUnlocks(
              evaluateSleeveUnlocks(validateAndMigrateSave(res.conflictSave)).save
            ).save;
            skipNextAutoSyncRef.current = true;
            mutableSaveRef.current = reconciled;
            persistAccountCachedSave(job.userId, reconciled);
            setSave(reconciled);
            setAccountSyncState('synced');
            hasPendingClientSyncRef.current = false;
            pushToast(['Synced newer progress from another open session.']);
            continue;
          } catch {
            // Fall through to error status
          }
        }
        if (res.ok && res.save) {
          const cur = mutableSaveRef.current;
          const serverCycleId = res.save.dailyTaskState?.cycleId;
          const localCycleId = cur?.dailyTaskState?.cycleId;
          if (cur && serverCycleId && serverCycleId !== localCycleId && !pendingSaveSyncRef.current) {
            const refreshedSave: PlayerSaveState = {
              ...cur,
              dailyTaskState: res.save.dailyTaskState,
              dailyMissionsDate: res.save.dailyMissionsDate,
              dailyMissionProgress: res.save.dailyMissionProgress,
              dailyMissionsClaimed: res.save.dailyMissionsClaimed,
              updatedAt: Math.max(cur.updatedAt, res.save.updatedAt),
            };
            skipNextAutoSyncRef.current = true;
            mutableSaveRef.current = refreshedSave;
            persistAccountCachedSave(job.userId, refreshedSave);
            setSave(refreshedSave);
          }
        }
        if (!pendingSaveSyncRef.current) {
          hasPendingClientSyncRef.current = false;
          setAccountSyncState(res.ok ? 'synced' : 'error');
        }
      } finally {
        saveSyncInFlightRef.current = false;
      }
    }
  }, [pushToast]);

  // Persist save automatically (account-scoped + serialized server sync when signed in, guest local save otherwise)
  useEffect(() => {
    latestSaveRef.current = { authUser, save };
    mutableSaveRef.current = save;
    if (!save) return;
    soundEngine.configure(save.settings);
    const loc = EQUESTRIA_LOCATIONS.find((l) => l.id === save.currentLocation);
    if (loc) soundEngine.setLocationChord(loc.ambientChord);

    if (authUser) {
      persistAccountCachedSave(authUser.id, save);
      if (skipNextAutoSyncRef.current) {
        skipNextAutoSyncRef.current = false;
        hasPendingClientSyncRef.current = false;
        setAccountSyncState('synced');
        return;
      }
      const forceReplace = forceReplaceNextSyncRef.current;
      forceReplaceNextSyncRef.current = false;
      hasPendingClientSyncRef.current = true;
      setAccountSyncState('saving');
      const timer = window.setTimeout(() => {
        pendingSaveSyncRef.current = {
          save,
          userId: authUser.id,
          forceReplace: Boolean(forceReplace || pendingSaveSyncRef.current?.forceReplace),
        };
        void flushAccountSaveQueue();
      }, 250);
      return () => window.clearTimeout(timer);
    }

    if (firebaseUser) {
      persistAccountCachedSave(`fb_${firebaseUser.uid}`, save);
      return;
    }

    setAccountSyncState('idle');
    persistLocalSave(save);
  }, [save, authUser, firebaseUser, flushAccountSaveQueue]);

  // Keep multiple open browser tabs synchronized in real time via localStorage events
  useEffect(() => {
    const targetKey = authUser
      ? `${SAVE_STORAGE_KEY}_acct_${authUser.id}`
      : firebaseUser
        ? `${SAVE_STORAGE_KEY}_acct_fb_${firebaseUser.uid}`
        : SAVE_STORAGE_KEY;
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== targetKey || !ev.newValue) return;
      try {
        const parsed = evaluateCosmeticUnlocks(
          evaluateSleeveUnlocks(validateAndMigrateSave(JSON.parse(ev.newValue))).save
        ).save;
        const cur = mutableSaveRef.current;
        if (cur && parsed.createdAt === cur.createdAt && parsed.updatedAt > cur.updatedAt) {
          skipNextAutoSyncRef.current = true;
          mutableSaveRef.current = parsed;
          setSave(parsed);
        }
      } catch {
        // Ignore invalid cross-tab JSON
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [authUser, firebaseUser]);

  // Switch background music mood smoothly across screens
  useEffect(() => {
    if (showTitle) {
      soundEngine.setMusicTrack('menu');
      return;
    }
    if (activeTab === 'battle' && activeMatch) {
      soundEngine.setMusicTrack('battle');
    } else if (activeTab === 'explore' || activeTab === 'characters' || activeTab === 'quests') {
      soundEngine.setMusicTrack('explore');
    } else {
      soundEngine.setMusicTrack('menu');
    }
  }, [showTitle, activeTab, activeMatch]);

  // Flush signed-in account save cleanly if user closes tab or reloads quickly
  useEffect(() => {
    const flush = () => {
      const cur = latestSaveRef.current;
      if (cur.authUser && cur.save) {
        persistAccountCachedSave(cur.authUser.id, cur.save);
        void syncSaveToServer(cur.save, true);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  // Enrich personalized friend invite (?friend=USERID) from public server preview endpoint
  useEffect(() => {
    const uid = incomingFriendInvite?.friendUserId;
    if (!uid || incomingFriendInvite?.isVerifiedAccount) return;
    let active = true;
    void fetch(`/api/multiplayer/friend-invite/${encodeURIComponent(uid)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.ok || !data?.inviter) return;
        setIncomingFriendInvite((prev) =>
          prev
            ? {
                ...prev,
                inviterName: String(data.inviter.displayName || prev.inviterName).slice(0, 32),
                inviterLevel: typeof data.inviter.level === 'number' ? data.inviter.level : prev.inviterLevel,
                inviterOnline: Boolean(data.inviter.online),
                isVerifiedAccount: true,
              }
            : prev
        );
      })
      .catch(() => {
        // Best-effort enrichment only
      });
    return () => {
      active = false;
    };
  }, [incomingFriendInvite?.friendUserId, incomingFriendInvite?.isVerifiedAccount]);

  // Handle incoming /multiplayer/join/:roomId?invite=TOKEN, ?room=CODE, ?spectate=CODE, and ?invite=play links on first ready load
  useEffect(() => {
    if (!dbReady || !save || handledInitialInviteRef.current) return;
    if (!pendingRoomInvite && !pendingSpectateRoom && !incomingFriendInvite) return;
    handledInitialInviteRef.current = true;
    if (pendingRoomInvite) {
      setShowTitle(false);
      setActiveTab('tournaments');
    } else if (pendingSpectateRoom) {
      setShowTitle(false);
      setActiveTab('tournaments');
      if (save.avatarCreated) {
        mpClientRef.current?.spectateRoom(pendingSpectateRoom);
        setPendingSpectateRoom(null);
      }
    }
    if (typeof window !== 'undefined') {
      const hasJoinPath = /^\/multiplayer\/join\//i.test(window.location.pathname);
      const hasShareQuery = /[?&](room|spectate|invite|friend|from)=/i.test(window.location.search);
      if (hasJoinPath || hasShareQuery) {
        window.history.replaceState({}, '', hasJoinPath ? '/' : window.location.pathname);
      }
    }
  }, [dbReady, save, pendingRoomInvite, pendingSpectateRoom, incomingFriendInvite]);

  // Track current screen context for developer stability diagnostics
  useEffect(() => {
    const currentScreen = !dbReady
      ? `loading:${startupStage}`
      : showTitle
        ? 'title'
        : !save?.avatarCreated || editingAvatar
          ? 'character_creator'
          : activeTab;
    stabilityMonitor.setContext({ screen: currentScreen });
  }, [dbReady, startupStage, showTitle, save?.avatarCreated, editingAvatar, activeTab]);

  // Desktop keyboard shortcut (Ctrl+Shift+D) to toggle Developer Tools without affecting normal players
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        setDeveloperMode((prev) => {
          const next = setDeveloperToolsEnabled(!prev);
          if (!next) {
            setShowDevCentre(false);
            setShowImageImporter(false);
            setShowEffectLab(false);
            setShowStabilityDashboard(false);
            void logoutDevSession();
          }
          pushToast([next ? 'Developer Tools unlocked (Internal tools enabled).' : 'Developer Tools hidden.']);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pushToast]);

  // Keep chat refs synchronized for WebSocket callbacks
  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  useEffect(() => {
    lobbyChatOpenRef.current = lobbyChatOpen;
  }, [lobbyChatOpen]);

  useEffect(() => {
    matchChatOpenRef.current = matchChatOpen;
  }, [matchChatOpen]);

  useEffect(() => {
    activeMatchRoomRef.current = activeMatch?.isOnlinePvp ? activeMatch.roomCode ?? null : null;
  }, [activeMatch]);

  useEffect(() => {
    blockedChatUserIdsRef.current = new Set(blockedChatUsers.map((u) => u.userId));
  }, [blockedChatUsers]);

  // Maintain real-time WebSocket social presence when signed in
  useEffect(() => {
    if (!dbReady || showTitle || !save?.avatarCreated) return;
    if (!authUser) {
      mpClientRef.current?.updateArenaPresence(false);
      return;
    }
    mpClientRef.current?.connectSocialSession();
    mpClientRef.current?.updateArenaPresence(activeTab === 'tournaments');
  }, [dbReady, showTitle, save?.avatarCreated, authUser, activeTab]);

  // Subscribe to Lobby Chat when viewing the Multiplayer Arena hub
  useEffect(() => {
    if (!dbReady || showTitle || !save?.avatarCreated) return;
    if (activeTab !== 'tournaments') {
      mpClientRef.current?.unsubscribeLobbyChat();
      return;
    }
    mpClientRef.current?.subscribeLobbyChat();
    if (authUser) {
      void fetchLobbyChat().then((res) => {
        if (res.ok) {
          const blockedIds = blockedChatUserIdsRef.current;
          setBlockedChatUsers(res.blockedUsers);
          for (const m of res.messages) seenChatMsgIdsRef.current.add(m.id);
          setLobbyMessages((prev) => mergeDedupChatMessages(prev, res.messages, blockedIds, 100));
        }
      });
      void refreshSocialState();
    }
  }, [dbReady, showTitle, save?.avatarCreated, activeTab, authUser, refreshSocialState]);

  // Initialize MultiplayerClient
  useEffect(() => {
    const client = new MultiplayerClient({
      onStatusChange: (status, detail) => {
        setMpStatus(status);
        setMpDetail(detail ?? '');
        setMpDiagTick((t) => t + 1);
      },
      onSessionExpired: () => {
        setSessionExpiredNotice(true);
      },
      onCmsContentUpdated: () => {
        void syncPublishedCmsRef.current?.(true);
      },
      onChatConnectionChange: (connected) => {
        setChatConnected(connected);
        setMpDiagTick((t) => t + 1);
      },
      onRoomCreated: (code, room) => {
        setMpRoomCode(code);
        setMpError(null);
        setShowTitle(false);
        setActiveTab('tournaments');
        setPendingRoomInvite(null);
        setPendingRoomInviteToken(null);
        setPendingRoomInviteFrom(null);
        clearPendingRoomInvite();
        if (room) {
          setActiveCustomRoom(room);
        }
      },
      onRoomLobbyUpdate: (room) => {
        setActiveCustomRoom(room);
        setMpRoomCode(room.roomCode);
        setMpError(null);
        setShowTitle(false);
        setPendingRoomInvite(null);
        setPendingRoomInviteToken(null);
        setPendingRoomInviteFrom(null);
        clearPendingRoomInvite();
        void syncPublishedCmsRef.current?.(false);
      },
      onMatchFound: (payload) => {
        setActiveCustomRoom(null);
        setMpError(null);
        pushToast([`Match found vs ${payload.opponentName} (${payload.mode})!`]);
        void syncPublishedCmsRef.current?.(false);
      },
      onQueueTimeout: (msg) => {
        setMpError(msg);
        pushToast([msg]);
      },
      onMatchState: (state, seatIndex, roomCode, oppConnected, meta) => {
        const isEnteringNewRoom = activeMatchRoomRef.current !== roomCode;
        setMpRoomCode(roomCode);
        setMpError(null);
        setActiveCustomRoom(null);
        setSpectatingMatch(null);
        setShowTitle(false);
        setPendingRoomInvite(null);
        setPendingRoomInviteToken(null);
        setPendingRoomInviteFrom(null);
        clearPendingRoomInvite();
        setOpponentConnected(oppConnected);
        setMatchSpectatorCount(meta?.spectatorCount ?? 0);
        setMatchAllowSpectators(meta?.allowSpectators !== false);
        setOpponentReconnectDeadlineAt(meta?.opponentReconnectDeadlineAt ?? null);
        if (isEnteringNewRoom) {
          setMatchUnreadCount(0);
          setChatError(null);
          setMatchResultSummary(null);
          setRematchOffer(null);
          if (authUserRef.current) {
            void fetchMatchChat(roomCode).then((res) => {
              if (res.ok) {
                const blockedIds = blockedChatUserIdsRef.current;
                setBlockedChatUsers(res.blockedUsers);
                for (const m of res.messages) seenChatMsgIdsRef.current.add(m.id);
                setMatchMessagesByRoom((prev) => ({
                  ...prev,
                  [roomCode]: mergeDedupChatMessages(prev[roomCode] ?? [], res.messages, blockedIds, 120),
                }));
              }
            });
          }
        }
        setActiveMatch({
          state,
          mySeatIndex: seatIndex,
          isOnlinePvp: true,
          roomCode,
        });
        setActiveTab('battle');
      },
      onSpectatorState: (payload) => {
        setActiveCustomRoom(null);
        setActiveMatch(null);
        setShowTitle(false);
        setPendingSpectateRoom(null);
        setPendingRoomInvite(null);
        setPendingRoomInviteToken(null);
        setPendingRoomInviteFrom(null);
        clearPendingRoomInvite();
        setMpError(null);
        setSpectatingMatch({
          roomCode: payload.roomCode,
          state: payload.state,
          spectatorCount: payload.spectatorCount,
        });
        setActiveTab('battle');
      },
      onSpectatorEnded: (reason) => {
        setSpectatingMatch(null);
        pushToast([reason]);
        setActiveTab('tournaments');
      },
      onMatchResultSummary: (summary) => {
        setMatchResultSummary(summary);
        if (
          authUserRef.current &&
          ((summary.newlyUnlockedAchievements?.length ?? 0) > 0 ||
            (summary.newlyUnlockedCosmetics?.length ?? 0) > 0)
        ) {
          void fetchCurrentUser().then((session) => {
            if (session.authenticated && session.save) {
              skipNextAutoSyncRef.current = true;
              mutableSaveRef.current = session.save;
              setSave(session.save);
            }
          });
        }
      },
      onRematchOffer: (offer) => {
        setRematchOffer(offer);
        if (offer.status === 'accepted') {
          pushToast(['Rematch accepted! Starting fresh match…']);
        }
      },
      onError: (msg, code) => {
        if (
          code === 'KICKED_FROM_ROOM' ||
          code === 'HOST_CLOSED_ROOM' ||
          code === 'ROOM_CLOSED_BY_ADMIN'
        ) {
          setActiveCustomRoom(null);
          setMpRoomCode(null);
        } else if (code === 'SPECTATE_UNAVAILABLE' || code === 'SPECTATE_FORBIDDEN') {
          setPendingSpectateRoom(null);
        }
        setMpError(msg);
        pushToast([msg]);
      },
      onChatHistory: (payload) => {
        if (payload.blockedUsers) {
          setBlockedChatUsers(payload.blockedUsers);
        }
        if (payload.requiresAuth) {
          if (payload.channelType === 'lobby') setLobbyMessages([]);
          return;
        }
        const blockedIds = payload.blockedUsers
          ? new Set(payload.blockedUsers.map((u) => u.userId))
          : blockedChatUserIdsRef.current;
        for (const m of payload.messages) {
          seenChatMsgIdsRef.current.add(m.id);
        }
        if (payload.channelType === 'lobby') {
          setLobbyMessages((prev) => mergeDedupChatMessages(prev, payload.messages, blockedIds, 100));
        } else if (payload.channelType === 'match' && payload.roomCode) {
          const code = payload.roomCode;
          setMatchMessagesByRoom((prev) => ({
            ...prev,
            [code]: mergeDedupChatMessages(prev[code] ?? [], payload.messages, blockedIds, 120),
          }));
        }
      },
      onChatMessage: (message) => {
        if (blockedChatUserIdsRef.current.has(message.senderId)) return;
        const alreadySeen = seenChatMsgIdsRef.current.has(message.id);
        seenChatMsgIdsRef.current.add(message.id);
        const isOwn = message.senderId === authUserRef.current?.id;

        if (message.channelType === 'lobby') {
          setLobbyMessages((prev) =>
            mergeDedupChatMessages(prev, [message], blockedChatUserIdsRef.current, 100)
          );
          if (!alreadySeen && !isOwn && !lobbyChatOpenRef.current) {
            setLobbyUnreadCount((c) => c + 1);
          }
        } else if (message.channelType === 'match' && message.roomCode) {
          const code = message.roomCode;
          setMatchMessagesByRoom((prev) => ({
            ...prev,
            [code]: mergeDedupChatMessages(prev[code] ?? [], [message], blockedChatUserIdsRef.current, 120),
          }));
          if (!alreadySeen && !isOwn && !matchChatOpenRef.current) {
            setMatchUnreadCount((c) => c + 1);
          }
        }
      },
      onChatError: (errMsg) => {
        setChatError(errMsg);
      },
      onFriendPresence: (payload) => {
        if (payload.userId === authUserRef.current?.id) {
          setSocialState((prev) => ({ ...prev, myPresence: payload.presence }));
          return;
        }
        setSocialState((prev) => {
          const existing = prev.friends.find((f) => f.profile.userId === payload.userId);
          if (!existing) return prev;
          const updatedFriend: FriendEntry = {
            ...existing,
            profile: {
              ...existing.profile,
              ...(payload.profile ?? {}),
              presence: payload.presence,
            },
          };
          return {
            ...prev,
            friends: sortFriendsOnlineFirst(
              prev.friends.map((f) => (f.profile.userId === payload.userId ? updatedFriend : f))
            ),
          };
        });
        setViewedProfile((prev) =>
          prev && prev.userId === payload.userId
            ? {
                ...prev,
                ...(payload.profile ?? {}),
                presence: payload.presence,
              }
            : prev
        );
        if (payload.previousStatus === 'offline' && payload.presence.status !== 'offline') {
          const name = payload.profile?.displayName;
          if (name) pushToast([`${name} is now online!`]);
        }
      },
      onFriendRequestUpdate: (payload) => {
        void refreshSocialState();
        if (payload.event === 'received') {
          pushToast([`New friend request from ${payload.fromDisplayName ?? 'a player'}!`]);
        }
      },
      onFriendListUpdate: (payload) => {
        void refreshSocialState();
        if (payload.reason === 'request_accepted' && payload.displayName) {
          pushToast([`${payload.displayName} is now your friend!`]);
        }
      },
      onMatchInviteUpdate: (payload) => {
        const inv = payload.invite;
        const meId = authUserRef.current?.id;
        setSocialState((prev) => {
          const mergeInviteList = (list: MatchInviteRecord[], addIfPending: boolean) => {
            const without = list.filter((x) => x.id !== inv.id);
            return addIfPending && inv.status === 'pending' ? [inv, ...without] : without;
          };
          return {
            ...prev,
            incomingInvites:
              inv.toUserId === meId
                ? mergeInviteList(prev.incomingInvites, payload.event === 'received')
                : prev.incomingInvites,
            outgoingInvites:
              inv.fromUserId === meId
                ? mergeInviteList(prev.outgoingInvites, payload.event === 'sent')
                : prev.outgoingInvites,
          };
        });
        if (payload.event === 'received') {
          pushToast([
            `${inv.fromProfile?.displayName ?? 'A friend'} invited you to a match (Room ${inv.roomCode})!`,
          ]);
        } else if (payload.event === 'declined' && inv.fromUserId === meId) {
          pushToast([`${payload.actorDisplayName ?? 'Your friend'} declined the match invite.`]);
        } else if (payload.event === 'expired') {
          pushToast([`Match invite (${inv.roomCode}) expired.`]);
        }
      },
      onInviteJoinRoom: (roomCode) => {
        const curSave = mutableSaveRef.current;
        if (!curSave) return;
        const deck = curSave.decks.find((d) => d.id === curSave.activeDeckId) ?? curSave.decks[0];
        if (!deck || validateDeck(deck).length > 0) {
          pushToast(['Fix your active deck legality before joining the invited match!']);
          setActiveTab('decks');
          return;
        }
        client.joinPrivateRoom(
          roomCode,
          curSave.profileId,
          curSave.avatar.name,
          {
            ...deck,
            sleeveId: curSave.activeSleeveId,
          },
          resolveEffectivePlaymatId(curSave.activePlaymatId, curSave)
        );
      },
      onSocialError: (errMsg) => {
        pushToast([errMsg]);
      },
      onSocialNotification: (notification) => {
        setSocialState((prev) => {
          const existing = prev.notifications ?? [];
          const filtered = existing.filter(
            (n) => n.id !== notification.id && !(notification.dedupKey && n.dedupKey === notification.dedupKey)
          );
          const next = [notification, ...filtered].slice(0, 50);
          return {
            ...prev,
            notifications: next,
            unreadNotificationsCount: next.filter((n) => !n.read).length,
          };
        });
        if (notification.kind === 'friend_online') {
          pushToast([notification.message]);
        }
      },
      onSocialNotificationsUpdated: (payload) => {
        if (Array.isArray(payload.notifications)) {
          const list = payload.notifications;
          setSocialState((prev) => ({
            ...prev,
            notifications: list,
            unreadNotificationsCount:
              typeof payload.unreadNotificationsCount === 'number'
                ? payload.unreadNotificationsCount
                : list.filter((n) => !n.read).length,
          }));
        } else {
          void refreshSocialState();
        }
      },
    });
    mpClientRef.current = client;
    return () => client.destroy();
  }, [pushToast, refreshSocialState]);

  const updateSave = useCallback((updater: (prev: PlayerSaveState) => PlayerSaveState) => {
    setSave((prev) => {
      if (!prev) return prev;
      const updated = updater(prev);
      if (updated === prev) return prev;
      const stamped = { ...updated, updatedAt: Date.now() };
      mutableSaveRef.current = stamped;
      hasPendingClientSyncRef.current = true;
      return stamped;
    });
  }, []);

  const handleTutorialLessonCompleted = useCallback(
    (lessonNum: number) => {
      updateSave((prev) => {
        const existing = prev.tutorialLessonsCompleted ?? [];
        const alreadyDone = existing.includes(lessonNum);
        const shouldCompleteAll = prev.tutorialCompleted || lessonNum === 8 || existing.includes(8);
        if (alreadyDone && prev.tutorialCompleted === shouldCompleteAll) {
          return prev;
        }
        const list = alreadyDone ? existing : [...existing, lessonNum].sort((a, b) => a - b);
        return {
          ...prev,
          tutorialLessonsCompleted: list,
          tutorialCompleted: shouldCompleteAll,
        };
      });
    },
    [updateSave]
  );

  const toggleMusic = useCallback(() => {
    updateSave((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        musicEnabled: !prev.settings.musicEnabled,
      },
    }));
  }, [updateSave]);

  const handleAuthSuccess = (result: { user: AuthUser; save: PlayerSaveState | null; keepGuestProgress: boolean }) => {
    soundEngine.playClick();
    setAuthModalMode(null);
    setSessionExpiredNotice(false);
    setAuthUser(result.user);
    mpClientRef.current?.setAuthSession(true, getStoredAuthToken());
    mpClientRef.current?.connectSocialSession();
    setChatError(null);
    void fetchBlockedUsers().then((res) => {
      if (res.ok) setBlockedChatUsers(res.blockedUsers);
    });
    void refreshSocialState();

    let serverSave: PlayerSaveState | null = null;
    if (result.save) {
      try {
        serverSave = validateAndMigrateSave(result.save);
      } catch {
        serverSave = null;
      }
    }
    const cachedSave = loadAccountCachedSave(result.user.id);

    let nextSave: PlayerSaveState;
    if (result.keepGuestProgress && save && !serverSave) {
      nextSave = { ...save, profileId: result.user.id, updatedAt: Date.now() };
    } else if (serverSave && cachedSave && cachedSave.updatedAt > serverSave.updatedAt) {
      nextSave = cachedSave;
    } else if (serverSave) {
      nextSave = serverSave;
    } else if (cachedSave && !result.keepGuestProgress) {
      nextSave = cachedSave;
    } else if (result.keepGuestProgress && save) {
      nextSave = { ...save, profileId: result.user.id, updatedAt: Date.now() };
    } else {
      const fresh = createInitialSaveState('starter-twilight');
      fresh.profileId = result.user.id;
      fresh.avatar = { ...fresh.avatar, name: result.user.displayName };
      nextSave = fresh;
    }

    nextSave = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(nextSave).save).save;
    mutableSaveRef.current = nextSave;
    setSave(nextSave);
    setIsNewPlayer(!nextSave.avatarCreated);
    if (showTitle) setShowTitle(false);
    persistAccountCachedSave(result.user.id, nextSave);
    setAccountSyncState('saving');
    void syncSaveToServer(nextSave).then((res) => setAccountSyncState(res.ok ? 'synced' : 'error'));
    pushToast([`Signed in as ${result.user.displayName} (${result.user.identifier})`]);
  };

  const firebaseBridgeAttemptedUidRef = useRef<string | null>(null);
  const firebaseBridgeInFlightRef = useRef<boolean>(false);

  const bridgeFirebaseToServerSession = useCallback(
    async (forceRetry = false): Promise<boolean> => {
      if (!firebaseUser) return false;
      if (authUserRef.current && !forceRetry) return true;
      if (firebaseBridgeInFlightRef.current) return false;
      if (!forceRetry && firebaseBridgeAttemptedUidRef.current === firebaseUser.uid) {
        return false;
      }

      firebaseBridgeInFlightRef.current = true;
      firebaseBridgeAttemptedUidRef.current = firebaseUser.uid;
      try {
        const idToken = await firebaseUser.getIdToken(forceRetry);
        const curSave = mutableSaveRef.current;
        const isUntouchedStarter =
          !curSave ||
          (!curSave.avatarCreated &&
            curSave.stats.matchesPlayed === 0 &&
            Object.keys(curSave.collection ?? {}).length <= 15);
        const bridged = await loginWithFirebaseToken({
          idToken,
          initialSave: isUntouchedStarter ? null : curSave,
        });

        setAuthUser(bridged.user);
        setSessionExpiredNotice(false);
        setAuthModalMode(null);
        mpClientRef.current?.setAuthSession(true, getStoredAuthToken());
        mpClientRef.current?.connectSocialSession();
        setChatError(null);
        void fetchBlockedUsers().then((res) => {
          if (res.ok) setBlockedChatUsers(res.blockedUsers);
        });
        void refreshSocialState();

        // Reconcile server save with current/Firestore save without overwriting newer progress
        if (bridged.save) {
          try {
            const validatedServer = evaluateCosmeticUnlocks(
              evaluateSleeveUnlocks(validateAndMigrateSave(bridged.save)).save
            ).save;
            const latestLocal = mutableSaveRef.current;
            const localUntouched =
              !latestLocal ||
              (!latestLocal.avatarCreated &&
                latestLocal.stats.matchesPlayed === 0 &&
                Object.keys(latestLocal.collection ?? {}).length <= 15);
            if (localUntouched || validatedServer.updatedAt > (latestLocal?.updatedAt ?? 0)) {
              mutableSaveRef.current = validatedServer;
              setSave(validatedServer);
              setIsNewPlayer(!validatedServer.avatarCreated);
              persistAccountCachedSave(bridged.user.id, validatedServer);
              persistAccountCachedSave(`fb_${firebaseUser.uid}`, validatedServer);
            } else if (latestLocal) {
              const aligned: PlayerSaveState = { ...latestLocal, profileId: bridged.user.id };
              mutableSaveRef.current = aligned;
              setSave(aligned);
              persistAccountCachedSave(bridged.user.id, aligned);
              void syncSaveToServer(aligned);
            }
          } catch {
            // Keep existing hydrated save if server payload fails validation
          }
        } else if (curSave && !isUntouchedStarter) {
          const aligned: PlayerSaveState = { ...curSave, profileId: bridged.user.id };
          mutableSaveRef.current = aligned;
          setSave(aligned);
          persistAccountCachedSave(bridged.user.id, aligned);
          void syncSaveToServer(aligned);
        }

        setAccountSyncState('synced');
        return true;
      } catch {
        return false;
      } finally {
        firebaseBridgeInFlightRef.current = false;
      }
    },
    [firebaseUser, refreshSocialState]
  );

  // Automatically bridge returning Google / Firebase sessions into a full Express server session on reload
  useEffect(() => {
    if (!dbReady || !initialCloudHydrationDone) return;
    if (!firebaseUser) {
      firebaseBridgeAttemptedUidRef.current = null;
      return;
    }
    if (authUser) {
      firebaseBridgeAttemptedUidRef.current = firebaseUser.uid;
      return;
    }
    void bridgeFirebaseToServerSession(false);
  }, [dbReady, initialCloudHydrationDone, firebaseUser, authUser, bridgeFirebaseToServerSession]);

  const handleGoogleAuthSuccess = (result: {
    uid: string;
    displayName: string;
    email: string;
    cloudSave: PlayerSaveState | null;
    serverUser?: AuthUser | null;
    serverSave?: PlayerSaveState | null;
    keepGuestProgress: boolean;
  }) => {
    soundEngine.playClick();
    setAuthModalMode(null);
    setSessionExpiredNotice(false);

    if (result.serverUser) {
      firebaseBridgeAttemptedUidRef.current = result.uid;
      setAuthUser(result.serverUser);
      mpClientRef.current?.setAuthSession(true, getStoredAuthToken());
      mpClientRef.current?.connectSocialSession();
      setChatError(null);
      void fetchBlockedUsers().then((res) => {
        if (res.ok) setBlockedChatUsers(res.blockedUsers);
      });
      void refreshSocialState();
    }

    let validatedServerSave: PlayerSaveState | null = null;
    if (result.serverSave) {
      try {
        validatedServerSave = validateAndMigrateSave(result.serverSave);
      } catch {
        validatedServerSave = null;
      }
    }

    // Pick the newest authoritative remote save across Cloud Firestore and Express Server
    let bestRemoteSave: PlayerSaveState | null = result.cloudSave;
    if (validatedServerSave && (!bestRemoteSave || validatedServerSave.updatedAt > bestRemoteSave.updatedAt)) {
      bestRemoteSave = validatedServerSave;
    }

    const isUntouchedGuest =
      !save ||
      (!save.avatarCreated &&
        save.stats.matchesPlayed === 0 &&
        Object.keys(save.collection ?? {}).length <= 15);
    const cachedGoogleSave =
      (result.serverUser ? loadAccountCachedSave(result.serverUser.id) : null) ??
      loadAccountCachedSave(`fb_${result.uid}`);
    const targetProfileId = result.serverUser?.id ?? result.uid;

    let nextSave: PlayerSaveState;
    let shouldWriteToCloud = false;
    if (bestRemoteSave && (!result.keepGuestProgress || isUntouchedGuest || bestRemoteSave.updatedAt >= (save?.updatedAt ?? 0))) {
      nextSave =
        cachedGoogleSave && cachedGoogleSave.updatedAt > bestRemoteSave.updatedAt
          ? cachedGoogleSave
          : bestRemoteSave;
      shouldWriteToCloud = nextSave !== result.cloudSave;
    } else if (save && result.keepGuestProgress && !isUntouchedGuest) {
      nextSave = { ...save, profileId: targetProfileId, updatedAt: Date.now() };
      shouldWriteToCloud = true;
    } else if (bestRemoteSave) {
      nextSave = bestRemoteSave;
      shouldWriteToCloud = bestRemoteSave !== result.cloudSave;
    } else if (cachedGoogleSave) {
      nextSave = cachedGoogleSave;
      shouldWriteToCloud = true;
    } else if (save && result.keepGuestProgress) {
      nextSave = { ...save, profileId: targetProfileId, updatedAt: Date.now() };
      shouldWriteToCloud = true;
    } else {
      const fresh = createInitialSaveState('starter-twilight');
      fresh.profileId = targetProfileId;
      fresh.avatar = { ...fresh.avatar, name: result.displayName };
      nextSave = fresh;
      shouldWriteToCloud = true;
    }

    nextSave = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(nextSave).save).save;
    if (nextSave.profileId !== targetProfileId) {
      nextSave = { ...nextSave, profileId: targetProfileId };
    }
    mutableSaveRef.current = nextSave;
    setSave(nextSave);
    setIsNewPlayer(!nextSave.avatarCreated);
    if (showTitle) setShowTitle(false);
    persistAccountCachedSave(`fb_${result.uid}`, nextSave);
    if (result.serverUser) {
      persistAccountCachedSave(result.serverUser.id, nextSave);
    }

    if (shouldWriteToCloud || result.serverUser) {
      setAccountSyncState('saving');
      void Promise.all([
        shouldWriteToCloud ? syncSaveToFirestore(nextSave, { force: true }) : Promise.resolve(true),
        result.serverUser ? syncSaveToServer(nextSave).then((r) => r.ok) : Promise.resolve(true),
      ]).then(([fbOk, srvOk]) => setAccountSyncState(fbOk && srvOk ? 'synced' : 'error'));
    } else {
      setAccountSyncState('synced');
    }
    pushToast([`Signed in as ${result.displayName} — Cloud Save & Online Features active!`]);
  };

  // Hydrate Firestore cloud save snapshots automatically when signed in via Firebase
  useEffect(() => {
    if (!firebaseUser || !latestCloudSave || !save) return;
    if (latestCloudSave.uid !== firebaseUser.uid) return;
    const isUntouchedStarter =
      !save.avatarCreated &&
      save.stats.matchesPlayed === 0 &&
      Object.keys(save.collection ?? {}).length <= 15;
    const isDifferentProfile =
      save.profileId !== firebaseUser.uid &&
      save.profileId !== authUser?.id &&
      isUntouchedStarter;
    if (!isDifferentProfile && latestCloudSave.clientUpdatedAt <= save.updatedAt) return;
    const merged = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(latestCloudSave.save).save).save;
    if (authUser && merged.profileId !== authUser.id) {
      merged.profileId = authUser.id;
    }
    mutableSaveRef.current = merged;
    setSave(merged);
    setIsNewPlayer(!merged.avatarCreated);
    persistAccountCachedSave(`fb_${firebaseUser.uid}`, merged);
    if (authUser) {
      persistAccountCachedSave(authUser.id, merged);
    } else {
      setAccountSyncState('synced');
    }
  }, [firebaseUser, latestCloudSave, save, authUser]);

  // Debounced auto-sync of player save changes to Firestore ONLY after initial cloud hydration finishes
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !initialCloudHydrationDone || !save || !dbReady) return;
    const force = forceFirestoreSyncRef.current;
    const isUntouchedStarter =
      !save.avatarCreated &&
      save.stats.matchesPlayed === 0 &&
      Object.keys(save.collection ?? {}).length <= 15;
    if (!force && isUntouchedStarter) return;
    const timer = window.setTimeout(() => {
      const shouldForce = forceFirestoreSyncRef.current;
      forceFirestoreSyncRef.current = false;
      if (!authUser) setAccountSyncState('saving');
      void syncSaveToFirestore(save, { force: shouldForce }).then((ok) => {
        if (!authUser) {
          setAccountSyncState(ok ? 'synced' : 'error');
        }
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [firebaseUser, initialCloudHydrationDone, save, dbReady, authUser, syncSaveToFirestore]);

  const handleLogout = async () => {
    soundEngine.playClick();
    firebaseBridgeAttemptedUidRef.current = null;
    if (authUser && save) {
      persistAccountCachedSave(authUser.id, save);
      await syncSaveToServer(save);
    }
    if (firebaseUser && save) {
      persistAccountCachedSave(`fb_${firebaseUser.uid}`, save);
      await syncSaveToFirestore(save);
      await signOutFirebase();
    }
    await logoutAccount();
    clearActiveMatchRecovery();
    setSessionExpiredNotice(false);
    mpClientRef.current?.updateArenaPresence(false);
    mpClientRef.current?.setAuthSession(false, null);
    mpClientRef.current?.leaveMatch();
    setAuthUser(null);
    setAccountSyncState('idle');
    setActiveMatch(null);
    setLobbyMessages([]);
    setMatchMessagesByRoom({});
    setBlockedChatUsers([]);
    setSocialState(EMPTY_SOCIAL_STATE);
    setViewedProfile(null);
    setSelfProfileModalTab(null);
    setNotificationsModalOpen(false);
    setIsManualAway(false);
    setLobbyUnreadCount(0);
    setMatchUnreadCount(0);
    setChatError(null);
    const guest = loadLocalSave();
    mutableSaveRef.current = guest.save;
    setSave(guest.save);
    setIsNewPlayer(guest.isNewPlayer);
    setActiveTab('home');
    pushToast(['Logged out. Switched to Guest profile.']);
  };

  const handleCompleteCharacterCreator = (avatar: PonyAvatar, chosenStarterId?: string) => {
    soundEngine.playClick();
    if (chosenStarterId) {
      let fresh = createInitialSaveState(chosenStarterId);
      fresh.avatar = avatar;
      fresh.avatarCreated = true;
      fresh.updatedAt = Date.now();
      if (authUser) {
        fresh.profileId = authUser.id;
        forceReplaceNextSyncRef.current = true;
      }
      fresh = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(fresh).save).save;
      mutableSaveRef.current = fresh;
      setSave(fresh);
      setIsNewPlayer(false);

      if (authUser) {
        void updateAccountProfileOnServer({ avatar }).then((res) => {
          if (res.ok && res.user) setAuthUser(res.user);
        });
      }
      setEditingAvatar(false);
      setCreatorTab('appearance');

      // Launch new player seamlessly into the Interactive Beginner Tutorial using their chosen starter deck
      if (!pendingRoomInvite && !fresh.tutorialCompleted) {
        const chosenDeck = fresh.decks.find((d) => d.id === fresh.activeDeckId) ?? fresh.decks[0];
        const tutState = createTutorialMatchAtLesson(
          1,
          fresh.avatar.name,
          chosenDeck,
          fresh.activeSleeveId
        );
        setLastMatchRewards(null);
        setActiveMatch({
          state: tutState,
          mySeatIndex: 0,
          isOnlinePvp: false,
          opponentNpcId: 'spike',
          challengeDifficulty: 'Story',
        });
        setActiveTab('battle');
        return;
      }
      setActiveTab(pendingRoomInvite ? 'tournaments' : 'home');
      return;
    }

    updateSave((prev) =>
      evaluateCosmeticUnlocks(evaluateSleeveUnlocks({ ...prev, avatar, avatarCreated: true }).save).save
    );
    if (authUser) {
      void updateAccountProfileOnServer({ avatar }).then((res) => {
        if (res.ok && res.user) setAuthUser(res.user);
      });
    }
    setEditingAvatar(false);
    setCreatorTab('appearance');
    setActiveTab(pendingRoomInvite ? 'tournaments' : 'home');
  };

  const handleStartMatchWithNpc = (
    npcId = 'twilight_sparkle',
    overrideDifficulty?: AIDifficulty,
    mode: 'tutorial' | 'casual_ai' | 'campaign' | 'tournament' = 'casual_ai',
    forceMode = false
  ) => {
    if (!save) return;
    const effectiveMode = !save.tutorialCompleted && mode === 'casual_ai' && !forceMode ? 'tutorial' : mode;
    const activeDeck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];

    if (effectiveMode === 'tutorial') {
      const state = createTutorialMatchAtLesson(
        1,
        save.avatar.name,
        activeDeck,
        save.activeSleeveId
      );
      setLastMatchRewards(null);
      setActiveMatch({
        state,
        mySeatIndex: 0,
        isOnlinePvp: false,
        opponentNpcId: 'spike',
        challengeDifficulty: 'Story',
      });
      setActiveTab('battle');
      return;
    }
    const issues = validateDeck(activeDeck);
    if (issues.length > 0) {
      pushToast([`Fix deck legality before battle: ${issues[0].message}`]);
      setActiveTab('decks');
      return;
    }

    if (effectiveMode === 'campaign') {
      const gateCheck = canChallengeStoryNpc(npcId, save);
      if (!gateCheck.allowed) {
        pushToast([gateCheck.reason || 'Unlock this story region before challenging this opponent.']);
        return;
      }
    }

    const npc = getNpcById(npcId) ?? getNpcById('twilight_sparkle')!;
    const npcDeck = buildLegalStarterDeck(npc.deckId);
    const diff: AIDifficulty =
      overrideDifficulty ??
      (save.campaignDifficulty === 'Story'
        ? 'Beginner'
        : save.campaignDifficulty === 'Hard'
          ? npc.aiDifficulty === 'Expert'
            ? 'Expert'
            : 'Advanced'
          : save.campaignDifficulty === 'Expert'
            ? 'Expert'
            : npc.aiDifficulty);

    const challengeDifficulty: PlayerSaveState['campaignDifficulty'] =
      diff === 'Expert'
        ? 'Expert'
        : diff === 'Advanced'
          ? 'Hard'
          : save.campaignDifficulty === 'Hard' || save.campaignDifficulty === 'Expert'
            ? save.campaignDifficulty
            : diff === 'Beginner'
              ? 'Story'
              : 'Normal';

    const state = createMatch({
      mode: effectiveMode,
      player0: {
        id: save.profileId,
        name: save.avatar.name,
        deck: activeDeck,
        sleeveId: save.activeSleeveId,
        playmatId: resolveEffectivePlaymatId(save.activePlaymatId, save),
      },
      player1: {
        id: npc.id,
        name: npc.name,
        deck: npcDeck,
        sleeveId: getNpcSleeveId(npc.id),
        playmatId: getNpcPlaymatId(npc.id),
        isAI: true,
        aiDifficulty: diff,
        aiPersonality: npc.aiPersonality,
      },
    });

    setLastMatchRewards(null);
    setActiveMatch({
      state,
      mySeatIndex: 0,
      isOnlinePvp: false,
      opponentNpcId: npc.id,
      challengeDifficulty,
    });
    setActiveTab('battle');
  };

  const pushQuestEventToasts = useCallback(
    (completedTitles: string[], readyToClaimIds: string[], prefixNotes: string[] = []) => {
      const readyTitles = Array.from(new Set(readyToClaimIds))
        .map((qid) => QUESTS.find((q) => q.id === qid)?.title)
        .filter((t): t is string => Boolean(t));
      pushToast([
        ...prefixNotes,
        ...completedTitles.map((t) => `Quest Completed: ${t}`),
        ...readyTitles.map((t) => `Quest Ready to Claim: ${t}`),
      ]);
    },
    [pushToast]
  );

  const commitAuthoritativeSave = useCallback(
    (incomingSave: PlayerSaveState, activeUser: AuthUser | null) => {
      const migrated = evaluateCosmeticUnlocks(evaluateSleeveUnlocks(validateAndMigrateSave(incomingSave)).save).save;
      mutableSaveRef.current = migrated;
      hasPendingClientSyncRef.current = false;
      if (activeUser) {
        skipNextAutoSyncRef.current = true;
        persistAccountCachedSave(activeUser.id, migrated);
        setAccountSyncState('synced');
      } else {
        persistLocalSave(migrated);
      }
      setSave(migrated);
      return migrated;
    },
    []
  );

  const executeRewardAction = useCallback(
    async <TExtra,>(
      rewardKey: string,
      action: AuthoritativeRewardAction,
      runLocal: (cur: PlayerSaveState) => {
        applied: boolean;
        alreadyClaimed: boolean;
        nextSave: PlayerSaveState;
        extra?: TExtra;
      },
      onApplied: (res: {
        fromServer: boolean;
        applied: boolean;
        alreadyClaimed: boolean;
        notifications: string[];
        record?: QuestRewardRecord | null;
        rewards?: MatchRewardsSummary | null;
        completedTitles?: string[];
        readyToClaimIds?: string[];
        secretBattleOutcome?: SecretBattleOutcomeSummary;
        stakeLocked?: number;
        isFirstClearEligible?: boolean;
        extra?: TExtra;
      }) => void
    ) => {
      if (!mutableSaveRef.current) return;
      if (inFlightRewardsRef.current.has(rewardKey)) return;

      inFlightRewardsRef.current.add(rewardKey);
      setPendingRewardKeys((prev) => (prev.includes(rewardKey) ? prev : [...prev, rewardKey]));

      try {
        if (authUser) {
          // Flush any pending client progress (e.g., opened packs, saved deck, location travel) before server reward validation
          if (hasPendingClientSyncRef.current && mutableSaveRef.current) {
            const forceReplace = forceReplaceNextSyncRef.current;
            forceReplaceNextSyncRef.current = false;
            const syncRes = await syncSaveToServer(mutableSaveRef.current, false, forceReplace);
            hasPendingClientSyncRef.current = false;
            if (syncRes.status === 409 && syncRes.conflictSave) {
              commitAuthoritativeSave(syncRes.conflictSave, authUser);
            }
          }

          const serverRes = await claimRewardActionOnServer(action);
          if (serverRes.ok && serverRes.save) {
            commitAuthoritativeSave(serverRes.save, authUser);
            onApplied({
              fromServer: true,
              applied: Boolean(serverRes.applied),
              alreadyClaimed: Boolean(serverRes.alreadyClaimed),
              notifications: serverRes.notifications ?? [],
              record: serverRes.record ?? null,
              rewards: serverRes.rewards ?? null,
              completedTitles: serverRes.completedTitles ?? [],
              readyToClaimIds: serverRes.readyToClaimIds ?? [],
              secretBattleOutcome: serverRes.secretBattleOutcome,
              stakeLocked: serverRes.stakeLocked,
              isFirstClearEligible: serverRes.isFirstClearEligible,
            });
            return;
          }

          if (!serverRes.networkError) {
            pushToast([serverRes.error || 'Could not claim reward on server.']);
            return;
          }
        }

        // Guest / Offline mode: reconcile with latest localStorage across tabs before mutating
        let cur = mutableSaveRef.current!;
        if (!authUser) {
          const disk = loadLocalSave();
          if (disk.save.createdAt === cur.createdAt && disk.save.updatedAt > cur.updatedAt) {
            cur = disk.save;
          }
        }

        const localRes = runLocal(cur);
        if (localRes.applied) {
          const stamped: PlayerSaveState = { ...localRes.nextSave, updatedAt: Date.now() };
          commitAuthoritativeSave(stamped, authUser);
        } else if (cur !== mutableSaveRef.current) {
          commitAuthoritativeSave(cur, authUser);
        }

        onApplied({
          fromServer: false,
          applied: localRes.applied,
          alreadyClaimed: localRes.alreadyClaimed,
          notifications: [],
          extra: localRes.extra,
        });
      } finally {
        inFlightRewardsRef.current.delete(rewardKey);
        setPendingRewardKeys((prev) => prev.filter((k) => k !== rewardKey));
      }
    },
    [authUser, commitAuthoritativeSave, pushToast]
  );

  const handleMatchFinished = useCallback(
    (result: MatchResult, npcId?: string) => {
      const secretMeta = activeMatchRef.current?.secretChallenge;
      if (secretMeta) {
        const settleKey = `secret_settle:${secretMeta.attemptId}`;
        void executeRewardAction<{ outcome?: SecretBattleOutcomeSummary; notifications: string[] }>(
          settleKey,
          {
            type: 'settle_secret_battle',
            challengeId: secretMeta.challengeId,
            attemptId: secretMeta.attemptId,
            won: result.won,
            turns: result.turns,
            matchId: result.matchId || `secret-${secretMeta.attemptId}`,
          },
          (cur) => {
            const settled = settleSecretBattleInSave(cur, {
              challengeId: secretMeta.challengeId,
              attemptId: secretMeta.attemptId,
              won: result.won,
              turns: result.turns,
              matchId: result.matchId || `secret-${secretMeta.attemptId}`,
            });
            const notes: string[] = [];
            if (settled.outcome?.won && settled.outcome.packsAwarded > 0) {
              notes.push(
                `Secret Victory! Awarded ${settled.outcome.packsAwarded} ${settled.outcome.packSetCode} Card Packs!`
              );
            } else if (settled.outcome && !settled.outcome.won && settled.outcome.bitsLost > 0) {
              notes.push(`Secret Challenge Defeat — Lost ${settled.outcome.bitsLost} Harmony Bits.`);
            }
            return {
              applied: settled.settled,
              alreadyClaimed: settled.alreadySettled,
              nextSave: settled.save,
              extra: { outcome: settled.outcome, notifications: notes },
            };
          },
          (res) => {
            const outcome = res.fromServer ? res.secretBattleOutcome : res.extra?.outcome;
            const notifications = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
            if (outcome) {
              setLastSecretBattleOutcome(outcome);
            }
            if (notifications.length > 0) pushToast(notifications);
          }
        );
        return;
      }

      const rewardKey = result.matchId ? `match:${result.matchId}` : `match:${Date.now()}`;
      void executeRewardAction<{ rewards: MatchRewardsSummary; notifications: string[] }>(
        rewardKey,
        { type: 'match_finished', result, npcId },
        (cur) => {
          const already = Boolean(
            result.matchId &&
              (cur.processedMatchIds?.includes(result.matchId) ||
                cur.matchHistory.some((m) => m.matchId === result.matchId))
          );
          if (already) {
            const noop = applyMatchOutcomeToSave(cur, result, npcId);
            return { applied: false, alreadyClaimed: true, nextSave: cur, extra: { rewards: noop.rewards, notifications: [] } };
          }
          const applied = applyMatchOutcomeToSave(cur, result, npcId);
          let next = applied.save;
          if (!next.tutorialCompleted && (result.mode !== 'tutorial' || result.won)) {
            next = {
              ...next,
              tutorialCompleted: true,
              tutorialLessonsCompleted:
                result.mode === 'tutorial' && result.won
                  ? [1, 2, 3, 4, 5, 6, 7, 8]
                  : next.tutorialLessonsCompleted,
            };
          }
          return {
            applied: true,
            alreadyClaimed: false,
            nextSave: next,
            extra: { rewards: applied.rewards, notifications: applied.notifications },
          };
        },
        (res) => {
          if (!res.applied) return;
          const rewards = res.fromServer ? res.rewards ?? null : res.extra?.rewards ?? null;
          const notifications = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (rewards) {
            setLastMatchRewards(rewards);
            if (
              rewards.won &&
              Array.isArray(rewards.newlyUnlockedCharacterSleeves) &&
              rewards.newlyUnlockedCharacterSleeves.length > 0
            ) {
              setPendingCharacterSleeveUnlocks((prev) => {
                const seen = new Set(prev.map((x) => x.sleeveId));
                const fresh = rewards.newlyUnlockedCharacterSleeves!.filter(
                  (item) => !seen.has(item.sleeveId)
                );
                return fresh.length > 0 ? [...prev, ...fresh] : prev;
              });
            }
          }
          if (notifications.length > 0) pushToast(notifications);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleVisitMysteryHub = useCallback(() => {
    void executeRewardAction<{ notifications: string[] }>(
      'mystery_hub_visit',
      { type: 'visit_mystery_hub' },
      (cur) => {
        const res = visitMysteryHubInSave(cur);
        const notes: string[] = [];
        if (res.firstVisit) notes.push('Discovered the Mysteries of Equestria Hub!');
        if (res.newlyDiscoveredClueIds.length > 0) notes.push('New Mystery Clue recorded in your Journal!');
        if (res.newlyDiscoveredPathIds.length > 0) notes.push('Hidden Secret Path revealed on the World Map!');
        return {
          applied: res.firstVisit || res.newlyDiscoveredClueIds.length > 0 || res.newlyDiscoveredPathIds.length > 0,
          alreadyClaimed: !res.firstVisit && res.newlyDiscoveredClueIds.length === 0,
          nextSave: res.save,
          extra: { notifications: notes },
        };
      },
      (res) => {
        const notes = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
        if (notes.length > 0) pushToast(notes);
      }
    );
  }, [executeRewardAction, pushToast]);

  const handleDiscoverMysteryClue = useCallback(
    (clueId: string) => {
      soundEngine.playStoryPromote();
      void executeRewardAction<{ notifications: string[]; error?: string }>(
        `mystery_clue:${clueId}`,
        { type: 'discover_mystery_clue', clueId },
        (cur) => {
          const res = discoverMysteryClueInSave(cur, clueId);
          const notes = res.discovered ? ['Mystery Clue recorded in your Journal!'] : [];
          if (res.newlyDiscoveredPathIds.length > 0) notes.push('Hidden Secret Path revealed on the World Map!');
          return {
            applied: res.discovered,
            alreadyClaimed: res.alreadyDiscovered,
            nextSave: res.save,
            extra: { notifications: notes, error: res.error },
          };
        },
        (res) => {
          if (!res.fromServer && res.extra?.error) {
            pushToast([res.extra.error]);
            return;
          }
          const notes = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (notes.length > 0) pushToast(notes);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleDiscoverSecretPath = useCallback(
    (pathId: string) => {
      soundEngine.playStoryPromote();
      void executeRewardAction<{ notifications: string[]; error?: string }>(
        `secret_path:${pathId}`,
        { type: 'discover_secret_path', pathId },
        (cur) => {
          const res = discoverSecretPathInSave(cur, pathId);
          return {
            applied: res.discovered,
            alreadyClaimed: res.alreadyDiscovered,
            nextSave: res.save,
            extra: {
              notifications: res.discovered ? ['Hidden Secret Path revealed on the World Map!'] : [],
              error: res.error,
            },
          };
        },
        (res) => {
          if (!res.fromServer && res.extra?.error) {
            pushToast([res.extra.error]);
            return;
          }
          const notes = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (notes.length > 0) pushToast(notes);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleClaimMysteryChapter = useCallback(
    (chapterId: string) => {
      soundEngine.playVictory();
      void executeRewardAction<{ notifications: string[]; error?: string }>(
        `mystery_chapter:${chapterId}`,
        { type: 'claim_mystery_chapter', chapterId },
        (cur) => {
          const res = claimMysteryChapterRewardInSave(cur, chapterId);
          return {
            applied: res.claimed,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: {
              notifications: res.claimed ? ['Mystery Chapter reward claimed!'] : [],
              error: res.error,
            },
          };
        },
        (res) => {
          if (!res.fromServer && res.extra?.error) {
            pushToast([res.extra.error]);
            return;
          }
          const notes = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (notes.length > 0) pushToast(notes);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleClaimRegionCompletion = useCallback(
    (regionId: RegionId) => {
      soundEngine.playVictory();
      void executeRewardAction<{ notifications: string[]; error?: string }>(
        `region_complete:${regionId}`,
        { type: 'claim_region_completion', regionId },
        (cur) => {
          const res = claimRegionCompletionRewardInSave(cur, regionId);
          return {
            applied: res.claimed,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: {
              notifications: res.claimed ? ['Region Completion Mastery reward claimed!'] : [],
              error: res.error,
            },
          };
        },
        (res) => {
          if (!res.fromServer && res.extra?.error) {
            pushToast([res.extra.error]);
            return;
          }
          const notes = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (notes.length > 0) pushToast(notes);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleStartSecretBattle = useCallback(
    (challengeId: string) => {
      const curSave = mutableSaveRef.current;
      if (!curSave) return;
      const challenge = getSecretChallengeById(challengeId);
      if (!challenge) return;
      const activeDeck = curSave.decks.find((d) => d.id === curSave.activeDeckId) ?? curSave.decks[0];
      const issues = validateDeck(activeDeck);
      if (issues.length > 0) {
        pushToast([`Fix deck legality before entering a Secret Battle: ${issues[0].message}`]);
        setActiveTab('decks');
        return;
      }

      const attemptId = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setStartingSecretBattle(true);
      void executeRewardAction<{ stakeLocked: number; error?: string }>(
        `secret_start:${attemptId}`,
        { type: 'start_secret_battle', challengeId, attemptId },
        (latest) => {
          const res = startSecretBattleStakeInSave(latest, challengeId, attemptId);
          return {
            applied: res.started,
            alreadyClaimed: false,
            nextSave: res.save,
            extra: { stakeLocked: res.stakeLocked, error: res.error },
          };
        },
        (res) => {
          setStartingSecretBattle(false);
          if (!res.applied) {
            if (!res.fromServer && res.extra?.error) pushToast([res.extra.error]);
            return;
          }
          const latest = mutableSaveRef.current;
          if (!latest) return;
          const stakeLocked = res.fromServer ? res.stakeLocked ?? 0 : res.extra?.stakeLocked ?? 0;
          const opponentDeck = buildLegalStarterDeck(challenge.deckSpecId);
          const state = createMatch({
            mode: 'campaign',
            player0: {
              id: latest.profileId,
              name: latest.avatar.name,
              deck: activeDeck,
              sleeveId: latest.activeSleeveId,
              playmatId: resolveEffectivePlaymatId(latest.activePlaymatId, latest),
            },
            player1: {
              id: challenge.id,
              name: challenge.opponentName,
              deck: opponentDeck,
              sleeveId: 'Royal Alicorn Gold Sleeve',
              playmatId: DEFAULT_PLAYMAT_ID,
              isAI: true,
              aiDifficulty: challenge.aiDifficulty,
              aiPersonality: challenge.aiPersonality,
            },
          });

          setLastMatchRewards(null);
          setLastSecretBattleOutcome(null);
          setActiveMatch({
            state,
            mySeatIndex: 0,
            isOnlinePvp: false,
            challengeDifficulty: challenge.difficulty === 'Expert' ? 'Expert' : challenge.difficulty === 'Advanced' ? 'Hard' : 'Normal',
            secretChallenge: {
              challengeId: challenge.id,
              attemptId,
              stakeBits: stakeLocked,
              packSetCode: challenge.rewardPackSetCode,
              opponentName: challenge.opponentName,
            },
          });
          if (stakeLocked > 0) {
            pushToast([`Secret Challenge begun! ${stakeLocked} Bits staked — win for 5 ${challenge.rewardPackSetCode} Packs!`]);
          }
          setActiveTab('battle');
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleTravel = useCallback(
    (locationId: LocationId) => {
      soundEngine.playClick();
      const cur = mutableSaveRef.current;
      if (!cur) return;
      const res = visitWorldLocation(cur, locationId);
      if (res.save !== cur) {
        updateSave(() => res.save);
      }
      if (res.notifications.length > 0) {
        pushToast(res.notifications);
      }
    },
    [updateSave, pushToast]
  );

  const handleDiscoverPoi = useCallback(
    (poi: PointOfInterest) => {
      soundEngine.playStoryPromote();
      const rewardKey = `poi:${poi.id}`;
      void executeRewardAction<{ completedTitles: string[]; readyToClaimIds: string[]; poiName: string }>(
        rewardKey,
        { type: 'discover_poi', poiId: poi.id },
        (cur) => {
          const res = discoverPoiInSave(cur, poi);
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: {
              completedTitles: res.completedTitles,
              readyToClaimIds: res.readyToClaimIds,
              poiName: res.poi?.name ?? poi.name,
            },
          };
        },
        (res) => {
          if (!res.applied) return;
          const completedTitles = res.fromServer ? res.completedTitles ?? [] : res.extra?.completedTitles ?? [];
          const readyToClaimIds = res.fromServer ? res.readyToClaimIds ?? [] : res.extra?.readyToClaimIds ?? [];
          pushQuestEventToasts(completedTitles, readyToClaimIds, [`Discovered ${poi.name}!`]);
        }
      );
    },
    [executeRewardAction, pushQuestEventToasts]
  );

  const handleDiscoverEasterEgg = useCallback(
    (egg: MapEasterEgg) => {
      soundEngine.playStoryPromote();
      const rewardKey = `easter_egg:${egg.id}`;
      void executeRewardAction<{ notifications: string[] }>(
        rewardKey,
        { type: 'claim_easter_egg', easterEggId: egg.id },
        (cur) => {
          const res = claimMapEasterEggInSave(cur, egg.id);
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: { notifications: res.notifications },
          };
        },
        (res) => {
          if (!res.applied) return;
          const notes = res.fromServer ? res.notifications ?? [] : res.extra?.notifications ?? [];
          if (notes.length > 0) {
            pushToast(notes);
          }
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleDialogueChoice = useCallback(
    (npcId: string, fromNodeId: string, choice: DialogueChoice, rewardBits?: number) => {
      soundEngine.playClick();
      const curSave = mutableSaveRef.current;
      const alreadyClaimed = Boolean(curSave && hasClaimedDialogueChoice(curSave, npcId, fromNodeId, choice.nextNodeId));
      const hasPendingTalkQuest = Boolean(
        curSave &&
          QUESTS.some((q) => {
            const st = getQuestStatus(q, curSave);
            if (st !== 'active' && st !== 'available') return false;
            return q.objectives.some(
              (obj) =>
                obj.kind === 'talk_npc' &&
                (obj.targetId === npcId || obj.targetId === 'any') &&
                (curSave.questProgress[q.id]?.[obj.id] ?? 0) < obj.requiredCount
            );
          })
      );
      if (alreadyClaimed && !hasPendingTalkQuest) {
        return;
      }
      const rewardKey = alreadyClaimed
        ? `${getDialogueChoiceRewardId(npcId, fromNodeId, choice.nextNodeId)}:quest_sync`
        : getDialogueChoiceRewardId(npcId, fromNodeId, choice.nextNodeId);
      void executeRewardAction<{ completedTitles: string[]; readyToClaimIds: string[] }>(
        rewardKey,
        { type: 'dialogue_choice', npcId, fromNodeId, choice, rewardBits },
        (cur) => {
          const res = applyDialogueChoiceToSave(cur, { npcId, fromNodeId, choice, rewardBits });
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: { completedTitles: res.completedTitles, readyToClaimIds: res.readyToClaimIds },
          };
        },
        (res) => {
          if (!res.applied) return;
          const completedTitles = res.fromServer ? res.completedTitles ?? [] : res.extra?.completedTitles ?? [];
          const readyToClaimIds = res.fromServer ? res.readyToClaimIds ?? [] : res.extra?.readyToClaimIds ?? [];
          pushQuestEventToasts(completedTitles, readyToClaimIds);
        }
      );
    },
    [executeRewardAction, pushQuestEventToasts]
  );

  const handleDailyNpcInteract = useCallback(
    (npcId: string, topicId?: string) => {
      const cur = mutableSaveRef.current;
      if (!cur) return;
      const nowEst = getEstimatedServerNowMs();
      const status = getNpcDailyInteractionStatus(cur, npcId, nowEst);
      if (!status.available) return;
      soundEngine.playStoryPromote();
      const rewardKey = getDailyNpcInteractionRewardId(npcId, status.nextAvailableAt || 0);
      void executeRewardAction<{
        notifications: string[];
        completedTitles: string[];
        readyToClaimIds: string[];
      }>(
        rewardKey,
        { type: 'daily_npc_interact', npcId, topicId },
        (latest) => {
          const res = claimDailyNpcInteractionInSave(latest, npcId, topicId, getEstimatedServerNowMs());
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: {
              notifications: res.notifications,
              completedTitles: res.completedTitles,
              readyToClaimIds: res.readyToClaimIds,
            },
          };
        },
        (res) => {
          if (!res.applied) return;
          const notes = res.fromServer ? res.notifications ?? [] : res.extra?.notifications ?? [];
          const completedTitles = res.fromServer ? res.completedTitles ?? [] : res.extra?.completedTitles ?? [];
          const readyToClaimIds = res.fromServer ? res.readyToClaimIds ?? [] : res.extra?.readyToClaimIds ?? [];
          pushQuestEventToasts(completedTitles, readyToClaimIds, notes);
        }
      );
    },
    [executeRewardAction, pushQuestEventToasts]
  );

  const handleReconcileSave = useCallback(() => {
    let appliedCount = 0;
    updateSave((prev) => {
      const res = repairPlayerSaveStoryState(prev);
      appliedCount = res.repairsApplied.length;
      return res.save;
    });
    pushToast([
      appliedCount > 0
        ? `Reconciled active save (${appliedCount} non-destructive sync fix${appliedCount === 1 ? '' : 'es'} applied).`
        : 'Active save is already fully synchronized.',
    ]);
  }, [updateSave, pushToast]);

  const handleTrackQuest = useCallback(
    (questId: string) => {
      soundEngine.playClick();
      const q = QUESTS.find((x) => x.id === questId);
      updateSave((prev) => ({
        ...prev,
        trackedQuestId: questId,
        acceptedQuests: Array.from(new Set([...(prev.acceptedQuests ?? []), questId])),
      }));
      if (q) pushToast([`Tracking Quest: ${q.title}`]);
    },
    [updateSave, pushToast]
  );

  const handleClaimQuest = useCallback(
    (questId: string) => {
      soundEngine.playStoryPromote();
      const rewardKey = `quest:${questId}`;
      const beforeUnlocked = new Set(mutableSaveRef.current?.unlockedLocations ?? []);
      const beforeLocation = mutableSaveRef.current?.currentLocation ?? 'ponyville';
      void executeRewardAction<{ record: QuestRewardRecord | null; notifications: string[] }>(
        rewardKey,
        { type: 'claim_quest', questId },
        (cur) => {
          const claimed = claimQuestReward(cur, questId);
          return {
            applied: Boolean(claimed.record),
            alreadyClaimed: Boolean(cur.claimedRewardIds?.includes(rewardKey) || cur.completedQuests.includes(questId)),
            nextSave: claimed.save,
            extra: { record: claimed.record, notifications: claimed.notifications },
          };
        },
        (res) => {
          if (!res.applied) return;
          const record = res.fromServer ? res.record ?? null : res.extra?.record ?? null;
          const notifications = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          const afterUnlocked = mutableSaveRef.current?.unlockedLocations ?? [];
          const newlyUnlockedLocId = afterUnlocked.find((locId) => !beforeUnlocked.has(locId));
          if (newlyUnlockedLocId) {
            const destLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === newlyUnlockedLocId);
            setPendingMapJourney({
              fromLocationId: beforeLocation,
              toLocationId: newlyUnlockedLocId,
              reason: destLoc ? `New Area Unlocked — Moving to ${destLoc.name}` : 'New Area Unlocked!',
              newlyUnlocked: true,
            });
          }
          if (record) setClaimedRewardModal(record);
          if (notifications.length > 0) pushToast(notifications);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleGoToQuest = useCallback(
    (quest: Quest) => {
      if (!save) return;
      const plan = resolveQuestNavigationPlan(quest, save);
      if (plan.kind === 'none') return;
      if (plan.kind === 'locked') {
        pushToast([plan.reason]);
        return;
      }
      if (plan.kind === 'claim') {
        handleClaimQuest(plan.questId);
        return;
      }
      if ('unlocked' in plan && !plan.unlocked) {
        pushToast([plan.reason ?? 'Unlock prerequisite area first.']);
        return;
      }

      soundEngine.playClick();
      updateSave((prev) => ({
        ...prev,
        trackedQuestId: quest.id,
        acceptedQuests: Array.from(new Set([...(prev.acceptedQuests ?? []), quest.id])),
      }));

      if (plan.kind === 'travel_explore') {
        if (save.unlockedLocations.includes(plan.locationId)) {
          setPendingMapJourney({
            fromLocationId: save.currentLocation,
            toLocationId: plan.locationId,
            targetPoiId: plan.poiId ?? null,
            reason: `Quest: ${quest.title}`,
          });
        }
        setFocusedExplorePoiId(plan.poiId ?? null);
        setActiveTab('explore');
        return;
      }

      if (plan.kind === 'duel_npc') {
        if (save.unlockedLocations.includes(plan.locationId) && save.currentLocation !== plan.locationId) {
          handleTravel(plan.locationId);
        }
        handleStartMatchWithNpc(plan.npcId, undefined, 'campaign');
        return;
      }

      if (plan.kind === 'talk_npc') {
        const npc = getNpcById(plan.npcId);
        if (npc && isNpcApproachableOnMap(npc, save)) {
          setTalkingNpcInitial(plan.npcId);
          setActiveTab('characters');
        } else if (save.unlockedLocations.includes(plan.locationId)) {
          setPendingMapJourney({
            fromLocationId: save.currentLocation,
            toLocationId: plan.locationId,
            reason: `Quest: ${quest.title}`,
          });
          setActiveTab('explore');
          if (plan.reason) pushToast([plan.reason]);
        }
        return;
      }

      if (plan.kind === 'friends_hub') {
        if (plan.npcId) setTalkingNpcInitial(plan.npcId);
        setActiveTab('characters');
        return;
      }

      if (plan.kind === 'open_packs') {
        setActiveTab('packs');
        return;
      }

      if (plan.kind === 'build_deck') {
        setActiveTab('decks');
      }
    },
    [save, pushToast, handleClaimQuest, updateSave, handleTravel]
  );

  const handleAddPlayerFriend = useCallback(
    (friend: Omit<PlayerFriend, 'id' | 'addedAt'>) => {
      soundEngine.playClick();
      updateSave((prev) => {
        const existing = prev.playerFriends ?? [];
        if (existing.some((pf) => pf.displayName.toLowerCase() === friend.displayName.toLowerCase())) {
          pushToast([`${friend.displayName} is already in your Player Friends list.`]);
          return prev;
        }
        const entry: PlayerFriend = {
          ...friend,
          id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          addedAt: Date.now(),
        };
        pushToast([`Added ${entry.displayName} to Player Friends!`]);
        return {
          ...prev,
          playerFriends: [entry, ...existing],
        };
      });
    },
    [updateSave, pushToast]
  );

  const handleRemovePlayerFriend = useCallback(
    (friendId: string) => {
      soundEngine.playClick();
      updateSave((prev) => ({
        ...prev,
        playerFriends: (prev.playerFriends ?? []).filter((pf) => pf.id !== friendId),
      }));
    },
    [updateSave]
  );

  const handleInviteFriendToMatch = useCallback(
    (friend: PlayerFriend) => {
      if (!save) return;
      const deck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
      soundEngine.playClick();
      setActiveTab('tournaments');
      if (validateDeck(deck).length === 0) {
        mpClientRef.current?.createPrivateRoom(
          save.profileId,
          save.avatar.name,
          {
            ...deck,
            sleeveId: save.activeSleeveId,
          },
          resolveEffectivePlaymatId(save.activePlaymatId, save)
        );
        pushToast([`Opening Private Match Room to invite ${friend.displayName}!`]);
      } else {
        pushToast(['Fix your active deck before sending a match invite.']);
      }
    },
    [save, pushToast]
  );

  const handleOpenPack = (setCode: string, payWithBits: boolean) => {
    if (!save) return null;
    const discount = save.activeCompanionId === 'applejack' ? 0.9 : 1;
    const costMap: Record<string, number> = { SD01: 100, BP01: 120, BP02: 130, BP03: 140, BP04: 150 };
    const price = Math.round((costMap[setCode] ?? 120) * discount);

    if (payWithBits) {
      if (save.bits < price) return null;
    } else if ((save.unopenedPacks[setCode] ?? 0) <= 0) {
      return null;
    }

    const pulls = openBoosterPack(setCode, save.collection);
    const hasFoil = pulls.some((p) => p.card.isSpecialFoil);
    soundEngine.playPackOpen(hasFoil);

    updateSave((prev) => {
      let next = { ...prev };
      if (payWithBits) {
        next.bits -= price;
      } else {
        next.unopenedPacks = {
          ...next.unopenedPacks,
          [setCode]: Math.max(0, (next.unopenedPacks[setCode] ?? 0) - 1),
        };
      }

      let extraBits = 0;
      for (const pull of pulls) {
        next = addCardToCollection(next, pull.card.id, 1);
        extraBits += pull.duplicateBitsValue;
      }
      if (next.activeCompanionId === 'pinkie_pie') extraBits += 10;
      next.bits += extraBits;
      next.stats = { ...next.stats, packsOpened: next.stats.packsOpened + 1 };

      const qPack = advanceQuestsByEvent(next, 'open_pack', setCode, 1);
      next = qPack.save;
      const cosRes = evaluateCosmeticUnlocks(next);
      next = cosRes.save;
      pushQuestEventToasts(qPack.completedTitles, qPack.readyToClaimIds, cosRes.unlockedNotifications);
      return next;
    });

    return pulls;
  };

  const handleSaveDeck = (deck: DeckList, setActive = false) => {
    soundEngine.playClick();
    updateSave((prev) => {
      const exists = prev.decks.some((d) => d.id === deck.id);
      let next: PlayerSaveState = {
        ...prev,
        decks: exists ? prev.decks.map((d) => (d.id === deck.id ? deck : d)) : [...prev.decks, deck],
        activeDeckId: setActive ? deck.id : prev.activeDeckId,
      };
      if (validateDeck(deck).length === 0) {
        const qDeck = advanceQuestsByEvent(next, 'build_deck', deck.id, 1);
        next = qDeck.save;
        const cosRes = evaluateCosmeticUnlocks(next);
        next = cosRes.save;
        pushQuestEventToasts(qDeck.completedTitles, qDeck.readyToClaimIds, cosRes.unlockedNotifications);
      }
      return next;
    });
    if (authUser) {
      void saveDeckToServer(deck, setActive);
    }
  };

  const handlePurchaseCosmetic = useCallback(
    async (cosmeticId: string): Promise<boolean> => {
      let ok = false;
      const rewardKey = `buy_cosmetic:${cosmeticId}`;
      await executeRewardAction<{ notifications: string[]; error?: string }>(
        rewardKey,
        { type: 'purchase_cosmetic', cosmeticId },
        (latest) => {
          const res = purchaseCosmeticWithBits(latest, cosmeticId);
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyOwned,
            nextSave: res.save,
            extra: { notifications: res.notifications, error: res.error },
          };
        },
        (res) => {
          if (res.applied) {
            ok = true;
            soundEngine.playStoryPromote();
            const notes = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
            if (notes.length > 0) pushToast(notes);
          } else if (res.extra?.error) {
            pushToast([res.extra.error]);
          }
        }
      );
      return ok;
    },
    [executeRewardAction, pushToast]
  );

  const handleSaveOutfitPreset = useCallback(
    (name: string, currentAvatar: PonyAvatar) => {
      soundEngine.playClick();
      updateSave((prev) => saveOutfitPreset(prev, name, currentAvatar));
      pushToast([`Saved outfit preset "${name.trim() || 'Custom Outfit'}".`]);
    },
    [pushToast, updateSave]
  );

  const handleRenameOutfitPreset = useCallback(
    (outfitId: string, nextName: string) => {
      updateSave((prev) => renameOutfitPreset(prev, outfitId, nextName));
    },
    [updateSave]
  );

  const handleDeleteOutfitPreset = useCallback(
    (outfitId: string) => {
      soundEngine.playClick();
      updateSave((prev) => deleteOutfitPreset(prev, outfitId));
    },
    [updateSave]
  );

  const handleApplyOutfitPreset = useCallback(
    (preset: SavedOutfit) => {
      soundEngine.playClick();
      const updatedAvatar: PonyAvatar | null = mutableSaveRef.current
        ? applyOutfitPresetToAvatar(
            mutableSaveRef.current.avatar,
            preset,
            mutableSaveRef.current.unlockedCosmetics
          )
        : null;
      updateSave((prev) => ({
        ...prev,
        avatar: applyOutfitPresetToAvatar(prev.avatar, preset, prev.unlockedCosmetics),
        activeSavedOutfitId: preset.id,
      }));
      if (authUser && updatedAvatar) {
        void updateAccountProfileOnServer({ avatar: updatedAvatar }).then((res) => {
          if (res.ok && res.user) setAuthUser(res.user);
        });
      }
      pushToast([`Equipped outfit "${preset.name}".`]);
    },
    [authUser, pushToast, updateSave]
  );

  const handleSyncDailyTasks = useCallback(async () => {
    if (dailySyncInFlightRef.current) return;
    const cur = mutableSaveRef.current;
    if (!cur) return;

    dailySyncInFlightRef.current = true;
    try {
      const signedInUser = authUserRef.current;
      if (signedInUser) {
        const res = await syncDailyTasksOnServer();
        if (res.sessionExpired) {
          setSessionExpiredNotice(true);
          return;
        }
        if (res.ok && res.save) {
          const reconciled = evaluateCosmeticUnlocks(
            evaluateSleeveUnlocks(validateAndMigrateSave(res.save)).save
          ).save;
          skipNextAutoSyncRef.current = true;
          mutableSaveRef.current = reconciled;
          persistAccountCachedSave(signedInUser.id, reconciled);
          setSave(reconciled);
          if (res.refreshed) {
            pushToast(['Daily Tasks refreshed! 3 new tasks are ready for the next 24 hours.']);
          }
        }
        return;
      }

      // Guest / offline mode: exact rolling 24h cycle using monotonic clock check
      const synced = syncDailyTaskCycle(cur, getEstimatedServerNowMs());
      if (synced.refreshed) {
        const stamped = { ...synced.save, updatedAt: Date.now() };
        mutableSaveRef.current = stamped;
        setSave(stamped);
        pushToast(['Daily Tasks refreshed! 3 new tasks are ready for the next 24 hours.']);
      }
    } finally {
      dailySyncInFlightRef.current = false;
    }
  }, [pushToast]);

  // Check for due rolling 24h daily refresh cleanly when player returns to tab
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const cur = mutableSaveRef.current;
      const nextRefreshAt = cur?.dailyTaskState?.nextRefreshAt;
      if (nextRefreshAt && getEstimatedServerNowMs() >= nextRefreshAt) {
        void handleSyncDailyTasks();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [handleSyncDailyTasks]);

  const handleClaimDaily = useCallback(
    (missionId: string) => {
      const cur = mutableSaveRef.current;
      if (!cur) return;
      soundEngine.playStoryPromote();
      const rewardKey = getDailyRewardId(cur, missionId);
      void executeRewardAction<{ notifications: string[] }>(
        rewardKey,
        { type: 'claim_daily', missionId },
        (latest) => {
          const res = claimDailyMissionInSave(latest, missionId, getEstimatedServerNowMs());
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: { notifications: res.notifications },
          };
        },
        (res) => {
          if (!res.applied) return;
          const notifications = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (notifications.length > 0) pushToast(notifications);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleClaimTournamentPrize = useCallback(
    (matchIds: string[]) => {
      soundEngine.playVictory();
      const rewardKey = `tournament:${[...matchIds].sort().join('+')}`;
      void executeRewardAction<{ notifications: string[] }>(
        rewardKey,
        { type: 'claim_tournament', matchIds },
        (latest) => {
          const res = claimTournamentPrizeInSave(latest, matchIds);
          return {
            applied: res.applied,
            alreadyClaimed: res.alreadyClaimed,
            nextSave: res.save,
            extra: { notifications: res.notifications },
          };
        },
        (res) => {
          if (!res.applied) return;
          const notifications = res.fromServer ? res.notifications : res.extra?.notifications ?? [];
          if (notifications.length > 0) pushToast(notifications);
        }
      );
    },
    [executeRewardAction, pushToast]
  );

  const handleSaveCustomImages = (updated: Record<string, CardImageOverride>) => {
    // Only persist non-server local entries to IndexedDB; shared server artwork lives permanently on the backend
    const localOnly: Record<string, CardImageOverride> = {};
    for (const [k, v] of Object.entries(updated)) {
      if (v.source !== 'shared_published' && v.source !== 'shared_draft') {
        localOnly[k] = v;
      }
    }
    setLocalCustomImages(localOnly);
    saveCustomCardImages(localOnly);
  };

  const handleSendChat = useCallback(
    async (channelType: ChatChannelType, text: string, roomCode?: string): Promise<boolean> => {
      if (!authUser) {
        setChatError('Please sign in to chat.');
        return false;
      }
      setChatError(null);
      if (mpClientRef.current?.isConnected()) {
        const sent = mpClientRef.current.sendChat(channelType, text, roomCode);
        if (sent) return true;
      }
      const res = await sendChatViaHttp({ channelType, roomCode, text });
      if (!res.ok || !res.message) {
        setChatError(res.error || 'Could not send message.');
        return false;
      }
      const msg = res.message;
      seenChatMsgIdsRef.current.add(msg.id);
      if (msg.channelType === 'lobby') {
        setLobbyMessages((prev) => mergeDedupChatMessages(prev, [msg], blockedChatUserIdsRef.current, 100));
      } else if (msg.channelType === 'match' && msg.roomCode) {
        const code = msg.roomCode;
        setMatchMessagesByRoom((prev) => ({
          ...prev,
          [code]: mergeDedupChatMessages(prev[code] ?? [], [msg], blockedChatUserIdsRef.current, 120),
        }));
      }
      return true;
    },
    [authUser]
  );

  const handleBlockChatUser = useCallback(
    async (userId: string, displayName: string) => {
      const res = await blockChatUser(userId, displayName);
      if (!res.ok) {
        pushToast([res.error || 'Could not mute player.']);
        return;
      }
      if (res.blockedUsers) {
        setBlockedChatUsers(res.blockedUsers);
      }
      setLobbyMessages((prev) => prev.filter((m) => m.senderId !== userId));
      setMatchMessagesByRoom((prev) => {
        const next: Record<string, ChatMessage[]> = {};
        for (const [k, list] of Object.entries(prev)) {
          next[k] = list.filter((m) => m.senderId !== userId);
        }
        return next;
      });
      pushToast([`Muted ${displayName}.`]);
    },
    [pushToast]
  );

  const handleUnblockChatUser = useCallback(
    async (userId: string) => {
      const res = await unblockChatUser(userId);
      if (!res.ok) {
        pushToast([res.error || 'Could not unmute player.']);
        return;
      }
      if (res.blockedUsers) {
        setBlockedChatUsers(res.blockedUsers);
      }
      const nextBlocked = new Set((res.blockedUsers ?? []).map((u) => u.userId));
      const lobbyHistory = await fetchLobbyChat();
      if (lobbyHistory.ok) {
        setLobbyMessages(mergeDedupChatMessages([], lobbyHistory.messages, nextBlocked, 100));
      }
      const roomCode = activeMatchRoomRef.current;
      if (roomCode) {
        const matchHistory = await fetchMatchChat(roomCode);
        if (matchHistory.ok) {
          setMatchMessagesByRoom((prev) => ({
            ...prev,
            [roomCode]: mergeDedupChatMessages([], matchHistory.messages, nextBlocked, 120),
          }));
        }
      }
      pushToast(['Player unmuted.']);
    },
    [pushToast]
  );

  const handleReportChatMessage = useCallback(
    async (msg: ChatMessage, reason: string): Promise<boolean> => {
      const res = await reportChatMessage({
        messageId: msg.id,
        channelType: msg.channelType,
        roomCode: msg.roomCode,
        reason,
      });
      if (!res.ok) {
        setChatError(res.error || 'Could not submit report.');
        return false;
      }
      return true;
    },
    []
  );

  const handleSearchPlayers = useCallback(async (query: string) => {
    return await searchSocialPlayers(query);
  }, []);

  const handleViewProfile = useCallback(
    async (userId: string, initialProfile?: PublicPlayerProfile) => {
      if (initialProfile) setViewedProfile(initialProfile);
      const res = await fetchPublicPlayerProfile(userId);
      if (res.ok) {
        setViewedProfile(res.profile);
      } else if (!initialProfile) {
        pushToast([res.error ?? 'Could not load player profile.']);
      }
    },
    [pushToast]
  );

  const handleSendFriendRequest = useCallback(
    async (targetUserId: string): Promise<boolean> => {
      setProfileActionBusy(true);
      const res = await sendFriendRequest(targetUserId);
      setProfileActionBusy(false);
      if (!res.ok) {
        pushToast([res.error ?? 'Could not send friend request.']);
        return false;
      }
      await refreshSocialState();
      if (viewedProfile?.userId === targetUserId) {
        void handleViewProfile(targetUserId);
      }
      pushToast([res.autoAccepted ? 'Friend request accepted!' : 'Friend request sent!']);
      return true;
    },
    [pushToast, refreshSocialState, viewedProfile?.userId, handleViewProfile]
  );

  const handleRespondFriendRequest = useCallback(
    async (requestId: string, action: 'accept' | 'decline' | 'cancel'): Promise<boolean> => {
      setProfileActionBusy(true);
      const res = await respondFriendRequest(requestId, action);
      setProfileActionBusy(false);
      if (!res.ok) {
        pushToast([res.error ?? 'Could not update friend request.']);
        return false;
      }
      await refreshSocialState();
      if (viewedProfile) {
        void handleViewProfile(viewedProfile.userId);
      }
      pushToast([
        action === 'accept'
          ? 'Friend request accepted!'
          : action === 'decline'
            ? 'Friend request declined.'
            : 'Friend request cancelled.',
      ]);
      return true;
    },
    [pushToast, refreshSocialState, viewedProfile, handleViewProfile]
  );

  const handleRemoveFriend = useCallback(
    async (targetUserId: string): Promise<boolean> => {
      setProfileActionBusy(true);
      const res = await removeFriend(targetUserId);
      setProfileActionBusy(false);
      if (!res.ok) {
        pushToast([res.error ?? 'Could not remove friend.']);
        return false;
      }
      await refreshSocialState();
      if (viewedProfile?.userId === targetUserId) {
        void handleViewProfile(targetUserId);
      }
      pushToast(['Friend removed.']);
      return true;
    },
    [pushToast, refreshSocialState, viewedProfile?.userId, handleViewProfile]
  );

  const handleToggleFavoriteFriend = useCallback(
    async (targetUserId: string): Promise<boolean> => {
      const res = await toggleFavoriteFriend(targetUserId);
      if (!res.ok) {
        pushToast([res.error ?? 'Could not update favourite friend.']);
        return false;
      }
      await refreshSocialState();
      return true;
    },
    [pushToast, refreshSocialState]
  );

  const handleSendMatchInvite = useCallback(
    async (targetUserId: string, preferredRoomCode?: string): Promise<boolean> => {
      if (!save) return false;
      const deck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
      if (!deck || validateDeck(deck).length > 0) {
        pushToast(['Fix your active deck legality before sending a match invite.']);
        setActiveTab('decks');
        return false;
      }
      mpClientRef.current?.connectSocialSession();
      const res = await sendMatchInviteViaHttp({
        targetUserId,
        deck: { ...deck, sleeveId: save.activeSleeveId },
        roomCode: preferredRoomCode ?? mpRoomCode ?? undefined,
        playmatId: resolveEffectivePlaymatId(save.activePlaymatId, save),
      });
      if (!res.ok || !res.invite) {
        pushToast([res.error ?? 'Could not send match invitation.']);
        return false;
      }
      setMpRoomCode(res.invite.roomCode);
      setSocialState((prev) => ({
        ...prev,
        outgoingInvites: [res.invite!, ...prev.outgoingInvites.filter((i) => i.id !== res.invite!.id)],
      }));
      pushToast([`Match invite sent (Room ${res.invite.roomCode})!`]);
      return true;
    },
    [save, mpRoomCode, pushToast]
  );

  const handleRespondMatchInvite = useCallback(
    async (inviteId: string, action: 'accept' | 'decline' | 'cancel'): Promise<boolean> => {
      if (!save) return false;
      const deck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
      if (action === 'accept' && (!deck || validateDeck(deck).length > 0)) {
        pushToast(['Fix your active deck legality before accepting this match invite.']);
        setActiveTab('decks');
        return false;
      }
      const res = await respondMatchInviteViaHttp(inviteId, action);
      if (!res.ok) {
        pushToast([res.error ?? 'Could not respond to match invitation.']);
        await refreshSocialState();
        return false;
      }
      setSocialState((prev) => ({
        ...prev,
        incomingInvites: prev.incomingInvites.filter((i) => i.id !== inviteId),
        outgoingInvites: prev.outgoingInvites.filter((i) => i.id !== inviteId),
      }));
      if (action === 'accept' && res.roomCode) {
        mpClientRef.current?.joinPrivateRoom(
          res.roomCode,
          save.profileId,
          save.avatar.name,
          {
            ...deck,
            sleeveId: save.activeSleeveId,
          },
          resolveEffectivePlaymatId(save.activePlaymatId, save)
        );
      }
      return true;
    },
    [save, pushToast, refreshSocialState]
  );

  const handleUpdateAccountProfile = useCallback(
    async (displayName: string, avatar: PonyAvatar): Promise<{ ok: boolean; error?: string }> => {
      const res = await updateAccountProfileOnServer({ displayName, avatar });
      if (!res.ok || !res.user) {
        return { ok: false, error: res.error ?? 'Failed to update profile.' };
      }
      setAuthUser(res.user);
      await refreshSocialState();
      return { ok: true };
    },
    [refreshSocialState]
  );

  const handleOpenSelfProfile = useCallback(
    (tab: ProfileModalTab = 'overview') => {
      soundEngine.playClick();
      setViewedProfile(null);
      setSelfProfileModalTab(tab);
      if (authUser) {
        void fetchPublicPlayerProfile(authUser.id).then((res) => {
          if (res.ok && res.profile) {
            setViewedProfile(res.profile);
          }
        });
      }
    },
    [authUser]
  );

  const handleSaveProfileCustomization = useCallback(
    async (params: {
      displayName: string;
      customization: ProfileCustomization;
    }): Promise<{ ok: boolean; error?: string }> => {
      const cleanName = params.displayName.trim();
      if (cleanName.length < 2 || cleanName.length > 24) {
        return { ok: false, error: 'Display name must be 2–24 characters.' };
      }
      const prevSave = mutableSaveRef.current;
      if (!prevSave) return { ok: false, error: 'Save state not ready.' };

      const safeCustomization = normalizeProfileCustomization(params.customization, prevSave);
      const nextAvatar: PonyAvatar = { ...prevSave.avatar, name: cleanName };
      if (authUser) {
        const res = await updateAccountProfileOnServer({
          displayName: cleanName,
          avatar: nextAvatar,
          customization: safeCustomization,
        });
        if (!res.ok || !res.user) {
          return { ok: false, error: res.error ?? 'Could not save profile customization.' };
        }
        setAuthUser(res.user);
        updateSave((prev) => ({
          ...prev,
          avatar: { ...prev.avatar, name: cleanName },
          profileCustomization: safeCustomization,
        }));
        await refreshSocialState();
        pushToast(['Profile banner & customization saved!']);
        return { ok: true };
      }

      updateSave((prev) => ({
        ...prev,
        avatar: { ...prev.avatar, name: cleanName },
        profileCustomization: safeCustomization,
      }));
      pushToast(['Profile customization saved locally!']);
      return { ok: true };
    },
    [authUser, pushToast, refreshSocialState, updateSave]
  );

  const handleSavePrivacy = useCallback(
    async (privacy: SocialPrivacySettings): Promise<{ ok: boolean; error?: string }> => {
      if (authUser) {
        const res = await updateAccountProfileOnServer({ privacy });
        if (!res.ok || !res.user) {
          return { ok: false, error: res.error ?? 'Could not save privacy settings.' };
        }
        setAuthUser(res.user);
        updateSave((prev) => ({ ...prev, privacy }));
        setSocialState((prev) => ({ ...prev, privacy }));
        await refreshSocialState();
        pushToast(['Privacy & safety settings updated.']);
        return { ok: true };
      }
      updateSave((prev) => ({ ...prev, privacy }));
      pushToast(['Privacy preferences saved locally.']);
      return { ok: true };
    },
    [authUser, pushToast, refreshSocialState, updateSave]
  );

  const handleMarkNotificationsRead = useCallback(
    async (options: { notificationId?: string; all?: boolean }) => {
      if (!authUser) return;
      const res = await markSocialNotificationsRead(options);
      if (res.ok) {
        setSocialState((prev) => {
          const next = res.notifications ?? prev.notifications ?? [];
          return {
            ...prev,
            notifications: next,
            unreadNotificationsCount:
              typeof res.unreadNotificationsCount === 'number'
                ? res.unreadNotificationsCount
                : next.filter((n) => !n.read).length,
          };
        });
      }
    },
    [authUser]
  );

  const handleReportPlayer = useCallback(
    async (
      targetUserId: string,
      reason: string,
      details?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await reportPlayerProfile({ targetUserId, reason, details });
      if (res.ok) {
        pushToast(['Player report submitted. Thank you for helping keep Equestria safe.']);
      }
      return res;
    },
    [pushToast]
  );

  const handleToggleManualAway = useCallback((away: boolean) => {
    setIsManualAway(away);
    mpClientRef.current?.setManualAway(away);
  }, []);

  // Subscribe to CMS runtime updates and defer background sync while an active match is running
  useEffect(() => {
    return subscribeCmsRuntime(() => {
      setCmsRevision((n) => n + 1);
    });
  }, []);

  useEffect(() => {
    activeMatchStateRef.current = Boolean(activeMatch);
    if (!activeMatch && pendingCmsBundleRef.current) {
      const queued = pendingCmsBundleRef.current;
      pendingCmsBundleRef.current = null;
      applyPublishedCmsBundle(queued);
    }
  }, [activeMatch]);

  const syncPublishedCmsRef = useRef<((forceFetch?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const checkPublishedVersion = async (forceFetch = false) => {
      if (inFlight) return;
      inFlight = true;
      try {
        let shouldFetchBundle = forceFetch;
        if (!shouldFetchBundle) {
          const verRes = await fetchPublicPublishedVersion();
          if (!active || !verRes.ok) return;
          shouldFetchBundle = hasPublishedCmsChanged(verRes.data);
        }
        if (!shouldFetchBundle) return;

        const [cmsRes, regRes] = await Promise.all([
          fetchPublicPublishedCmsWithFallback(1),
          fetchCentralCardImageRegistry(),
        ]);
        if (!active) return;
        if (regRes.ok) {
          setCentralCardImageRegistrySnapshot(regRes.data);
        }
        if (!cmsRes.ok) return;

        if (activeMatchStateRef.current) {
          // Immediately refresh card artwork even mid-match (especially for invited share-link players),
          // while deferring non-artwork story/quest bundle updates until the match finishes.
          applyPublishedCardArtworkOnly(cmsRes.data);
          pendingCmsBundleRef.current = cmsRes.data;
        } else {
          applyPublishedCmsBundle(cmsRes.data);
          // Re-evaluate unlockables (including newly published playmat conditions) without auto-equipping
          const curSave = mutableSaveRef.current;
          if (curSave) {
            const cosEval = evaluateCosmeticUnlocks(curSave);
            if (cosEval.newlyUnlockedCosmetics.length > 0) {
              updateSave((prev) => evaluateCosmeticUnlocks(prev).save);
              if (cosEval.unlockedNotifications.length > 0) {
                pushToast(cosEval.unlockedNotifications);
              }
            }
          }
        }
      } finally {
        inFlight = false;
      }
    };
    syncPublishedCmsRef.current = checkPublishedVersion;
    const onFocus = () => {
      void checkPublishedVersion(false);
    };
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void checkPublishedVersion(false);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(() => {
      void checkPublishedVersion(false);
    }, 45_000);
    return () => {
      active = false;
      syncPublishedCmsRef.current = null;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, []);

  if (dbError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0f0d22] p-6 text-center text-white">
        <div className="max-w-md rounded-2xl border border-rose-400/30 bg-[#171436] p-6 space-y-4">
          <h1 className="font-display text-2xl font-bold text-rose-300">Database Initialization Error</h1>
          <p className="text-sm text-slate-300">{dbError}</p>
          <p className="text-xs text-slate-400">
            Your saved progress is safe in local storage. Retry loading without losing your session.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                initCompletedRef.current = false;
                setDbError(null);
                setStartupStage('database');
                setInitRetryNonce((n) => n + 1);
              }}
              className="min-h-[42px] rounded-xl bg-amber-500 px-5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              Retry Initialization
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!dbReady || !save) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0f0d22] p-6 text-center text-white">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
        <p className="mt-4 font-display text-lg text-amber-200">
          {startupStage === 'session'
            ? 'Restoring Player Session & Collection...'
            : 'Loading Official Kayou Equestria Archive...'}
        </p>
      </div>
    );
  }

  const authModalNode =
    authModalMode && !authUser && !googleAccount ? (
      <AuthModal
        initialMode={authModalMode}
        currentGuestSave={save}
        onSuccess={handleAuthSuccess}
        onGoogleSuccess={handleGoogleAuthSuccess}
        onClose={() => setAuthModalMode(null)}
      />
    ) : null;

  const playtestModalNode = playtestModalTab ? (
    <PlaytestModal
      initialTab={playtestModalTab}
      currentScreen={showTitle ? 'title' : !save.avatarCreated || editingAvatar ? 'character_creator' : activeTab}
      mpStatus={mpStatus}
      mpDetail={mpDetail}
      mpRoomCode={mpRoomCode}
      mpError={mpError}
      onClose={() => setPlaytestModalTab(null)}
    />
  ) : null;

  const lockAllDeveloperTools = () => {
    disableCmsDraftPreview();
    setDeveloperToolsEnabled(false);
    setDeveloperMode(false);
    setShowDevCentre(false);
    setShowImageImporter(false);
    setShowEffectLab(false);
    setShowStabilityDashboard(false);
    void logoutDevSession();
    pushToast(['Developer Tools locked and hidden from player UI.']);
  };

  const draftPreviewBannerNode =
    developerMode && isCmsDraftPreviewActive() && !showDevCentre ? (
      <div className="fixed bottom-4 right-4 z-[60] flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/50 bg-[#0d1026]/95 px-3.5 py-2.5 text-xs text-amber-100 shadow-2xl backdrop-blur">
        <span className="font-bold text-amber-300">Draft Preview Active</span>
        <span className="hidden sm:inline text-slate-300">Private preview until IMPORT TO GAME</span>
        <button
          type="button"
          onClick={() => setShowDevCentre(true)}
          className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
        >
          Return to Editor
        </button>
        <button
          type="button"
          onClick={() => disableCmsDraftPreview()}
          className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
        >
          Exit Preview
        </button>
      </div>
    ) : null;

  const devCentreModalNode =
    developerMode && showDevCentre ? (
      <DeveloperCentreScreen
        save={save ?? undefined}
        customImages={customImages}
        localOnlyImages={localCustomImages}
        onReconcileSave={handleReconcileSave}
        onOpenArtworkImporter={(cardNumber) => {
          setImporterInitialCardNum(cardNumber);
          setShowImageImporter(true);
        }}
        onOpenLegacyEffectLab={() => setShowEffectLab(true)}
        onOpenLegacyStabilityModal={() => setShowStabilityDashboard(true)}
        onRefreshPublishedCms={async () => {
          clearAllFailedImageUrls();
          const [cmsRes, regRes] = await Promise.all([
            fetchPublicPublishedCms(),
            fetchCentralCardImageRegistry(),
          ]);
          if (regRes.ok) {
            setCentralCardImageRegistrySnapshot(regRes.data);
          }
          if (cmsRes.ok) {
            applyPublishedCmsBundle(cmsRes.data);
          }
          setCmsRevision((v) => v + 1);
        }}
        onLockDeveloperMode={lockAllDeveloperTools}
        onClose={() => setShowDevCentre(false)}
      />
    ) : null;

  const imageImporterModalNode =
    developerMode && showImageImporter ? (
      <CardImageImporterModal
        customImages={customImages}
        localOnlyImages={localCustomImages}
        initialCardNumber={importerInitialCardNum}
        onSaveImages={handleSaveCustomImages}
        onGlobalPublished={(published) => {
          applyPublishedCmsBundle(published);
          pushToast([
            `Published card artwork globally (v${published.version}). All devices & players will receive it automatically.`,
          ]);
        }}
        onLockDeveloperMode={lockAllDeveloperTools}
        onClose={() => setShowImageImporter(false)}
      />
    ) : null;

  const effectLabModalNode =
    developerMode && showEffectLab ? (
      <DeveloperCardEffectLabModal
        customImages={customImages}
        onLockDeveloperMode={lockAllDeveloperTools}
        onClose={() => setShowEffectLab(false)}
      />
    ) : null;

  const stabilityDashboardModalNode =
    developerMode && showStabilityDashboard ? (
      <DeveloperStabilityDashboardModal
        onLockDeveloperMode={lockAllDeveloperTools}
        onClose={() => setShowStabilityDashboard(false)}
      />
    ) : null;

  const currentShareDeck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
  const canHostInstantRoom = Boolean(
    save.avatarCreated && currentShareDeck && validateDeck(currentShareDeck).length === 0
  );
  const liveSpectatableRoomCode =
    spectatingMatch?.roomCode ??
    (activeMatch?.isOnlinePvp && matchAllowSpectators && activeMatch.state.phase !== 'GAME_OVER'
      ? activeMatch.roomCode ?? mpRoomCode
      : null);

  const shareModalNode = (
    <ShareGameModal
      isOpen={shareModalState.open}
      initialTab={shareModalState.tab}
      playerName={authUser?.displayName || save.avatar.name || 'Pony Duelist'}
      authUserId={authUser?.id ?? null}
      activeRoomCode={activeCustomRoom?.roomCode ?? (mpStatus === 'waiting_room' ? mpRoomCode : null)}
      activeRoomInviteToken={activeCustomRoom?.inviteToken ?? null}
      activeRoomHasPassword={Boolean(activeCustomRoom?.hasPassword)}
      spectateRoomCode={liveSpectatableRoomCode}
      canCreateInstantRoom={canHostInstantRoom}
      creatingRoom={mpStatus === 'connecting'}
      onCreateInstantRoom={() => {
        if (!canHostInstantRoom || !currentShareDeck) return;
        setShowTitle(false);
        setActiveTab('tournaments');
        mpClientRef.current?.createPrivateRoom(
          save.profileId,
          save.avatar.name,
          {
            ...currentShareDeck,
            sleeveId: save.activeSleeveId,
          },
          resolveEffectivePlaymatId(save.activePlaymatId, save)
        );
      }}
      onClose={() => setShareModalState((prev) => ({ ...prev, open: false }))}
    />
  );

  if (showTitle) {
    return (
      <ErrorBoundary scopeName="Title Screen">
        <TitleScreen
          hasExistingSave={!isNewPlayer || save.avatarCreated}
          playerName={save.avatar.name}
          playerLevel={save.level}
          cardCountLoaded={cardDB.getAllCards().length}
          authUser={authUser}
          googleAccount={googleAccount}
          incomingFriendInvite={
            incomingFriendInvite && !incomingFriendInvite.dismissed
              ? {
                  inviterName: incomingFriendInvite.inviterName,
                  inviterLevel: incomingFriendInvite.inviterLevel,
                  inviterOnline: incomingFriendInvite.inviterOnline,
                  isVerifiedAccount: incomingFriendInvite.isVerifiedAccount,
                }
              : null
          }
          onStartOrContinue={() => {
            soundEngine.playClick();
            setShowTitle(false);
          }}
          onNewJourney={() => {
            soundEngine.playClick();
            const fresh = createInitialSaveState('starter-twilight');
            if (authUser) {
              fresh.profileId = authUser.id;
              forceReplaceNextSyncRef.current = true;
            } else if (firebaseUser) {
              fresh.profileId = firebaseUser.uid;
            }
            if (firebaseUser) {
              forceFirestoreSyncRef.current = true;
            }
            mutableSaveRef.current = fresh;
            setSave(fresh);
            setIsNewPlayer(true);
            setShowTitle(false);
          }}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onLogout={() => void handleLogout()}
          onOpenPlaytest={(tab = 'updates') => setPlaytestModalTab(tab)}
          onOpenShareModal={() => setShareModalState({ open: true, tab: 'game' })}
        />
        {shareModalNode}
        {authModalNode}
        {playtestModalNode}
        {devCentreModalNode}
        {imageImporterModalNode}
        {effectLabModalNode}
        {stabilityDashboardModalNode}
      </ErrorBoundary>
    );
  }

  // First-time character creator before entering main hub
  if (!save.avatarCreated || editingAvatar) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#0f0d22] px-4 py-6 text-slate-100">
          {pendingSpectateRoom && !save.avatarCreated && (
            <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/45 bg-sky-950/50 px-4 py-3 text-xs">
              <div>
                <div className="font-bold text-sky-200">
                  Watch Live Match · Room <span className="font-mono-num text-white">{pendingSpectateRoom}</span>
                </div>
                <div className="text-slate-300">
                  Jump straight into read-only Spectator Mode now, or customize your pony first.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  const code = pendingSpectateRoom;
                  updateSave((prev) => ({ ...prev, avatarCreated: true }));
                  setIsNewPlayer(false);
                  setActiveTab('tournaments');
                  setPendingSpectateRoom(null);
                  mpClientRef.current?.spectateRoom(code);
                }}
                className="min-h-[44px] whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                Skip &amp; Watch Room {pendingSpectateRoom}
              </button>
            </div>
          )}
          {pendingRoomInvite && !save.avatarCreated && (
            <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/45 bg-emerald-950/50 px-4 py-3 text-xs">
              <div>
                <div className="font-bold text-emerald-200">
                  Invited to Friend Match Room <span className="font-mono-num text-white">{pendingRoomInvite}</span>
                </div>
                <div className="text-slate-300">
                  Create your pony below to take your profile into the match, or jump straight in with the Twilight Sparkle starter deck.
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  soundEngine.playClick();
                  const inviteCode = pendingRoomInvite;
                  const starterDeck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
                  updateSave((prev) => ({ ...prev, avatarCreated: true }));
                  setIsNewPlayer(false);
                  setActiveTab('tournaments');
                  if (!inviteCode) return;
                  try {
                    const res = await fetch(`/api/multiplayer/room/${encodeURIComponent(inviteCode)}`);
                    const info = res.ok ? await res.json() : null;
                    if (info?.inProgress && info?.allowSpectators) {
                      mpClientRef.current?.spectateRoom(inviteCode);
                      return;
                    }
                    if (info?.hasPassword) {
                      // Let the Arena invite banner prompt for the room password cleanly
                      return;
                    }
                  } catch {
                    // Fall through to direct join attempt
                  }
                  if (validateDeck(starterDeck).length === 0) {
                    mpClientRef.current?.joinPrivateRoom(
                      inviteCode,
                      save.profileId,
                      save.avatar.name,
                      {
                        ...starterDeck,
                        sleeveId: save.activeSleeveId,
                      },
                      resolveEffectivePlaymatId(save.activePlaymatId, save),
                      { inviteToken: pendingRoomInviteToken ?? undefined }
                    );
                  }
                }}
                className="min-h-[44px] whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Skip &amp; Join Room {pendingRoomInvite}
              </button>
            </div>
          )}
          {incomingFriendInvite && !incomingFriendInvite.dismissed && !pendingRoomInvite && !pendingSpectateRoom && !save.avatarCreated && (
            <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/45 bg-amber-950/40 px-4 py-3 text-xs">
              <div>
                <div className="font-bold text-amber-200">
                  Welcome! {incomingFriendInvite.inviterName} invited you to Legends of Equestria
                </div>
                <div className="text-slate-300">
                  Customize your pony below, or jump straight into the game with the starter deck.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  updateSave((prev) => ({ ...prev, avatarCreated: true }));
                  setIsNewPlayer(false);
                  setActiveTab('home');
                }}
                className="min-h-[44px] whitespace-nowrap shrink-0 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                Jump In &amp; Play Now
              </button>
            </div>
          )}
          <CharacterCreatorScreen
            initialAvatar={save.avatar}
            isFirstRun={!save.avatarCreated}
            unlockedCosmetics={save.unlockedCosmetics}
            bits={save.bits}
            savedOutfits={save.savedOutfits}
            activeSavedOutfitId={save.activeSavedOutfitId}
            initialTab={creatorTab}
            onPurchaseCosmetic={handlePurchaseCosmetic}
            onSaveOutfitPreset={handleSaveOutfitPreset}
            onRenameOutfitPreset={handleRenameOutfitPreset}
            onDeleteOutfitPreset={handleDeleteOutfitPreset}
            onApplyOutfitPreset={handleApplyOutfitPreset}
            onComplete={handleCompleteCharacterCreator}
            onCancel={
              save.avatarCreated
                ? () => {
                    setEditingAvatar(false);
                    setCreatorTab('appearance');
                  }
                : undefined
            }
          />
        </div>
        {shareModalNode}
        {authModalNode}
        {playtestModalNode}
        {devCentreModalNode}
        {imageImporterModalNode}
        {effectLabModalNode}
        {stabilityDashboardModalNode}
      </ErrorBoundary>
    );
  }

  const NAV_ITEMS: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconTint: string;
  }> = [
    { id: 'home', label: 'Home', icon: Home, iconTint: 'text-amber-300' },
    { id: 'explore', label: 'Explore', icon: Compass, iconTint: 'text-sky-300' },
    { id: 'binder', label: 'Card Binder', icon: BookOpen, iconTint: 'text-fuchsia-300' },
    { id: 'collection', label: 'Cards', icon: Library, iconTint: 'text-violet-300' },
    { id: 'decks', label: 'Decks', icon: Layers, iconTint: 'text-purple-300' },
    { id: 'sleeves', label: 'Sleeves', icon: Palette, iconTint: 'text-fuchsia-300' },
    { id: 'packs', label: 'Packs', icon: PackageOpen, iconTint: 'text-rose-300' },
    { id: 'battle', label: 'Battle', icon: Swords, iconTint: 'text-amber-200' },
    { id: 'quests', label: 'Quests', icon: ScrollText, iconTint: 'text-amber-300' },
    { id: 'characters', label: 'Friends', icon: Heart, iconTint: 'text-pink-300' },
    { id: 'tournaments', label: 'Arena', icon: Trophy, iconTint: 'text-emerald-300' },
    { id: 'profile', label: 'Profile', icon: Settings, iconTint: 'text-violet-200' },
  ];

  const activeDeck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
  const socialAttentionCount =
    socialState.incomingRequests.length +
    socialState.incomingInvites.length +
    (socialState.unreadNotificationsCount ?? 0);
  const isInActiveBattle = activeTab === 'battle' && Boolean(activeMatch || spectatingMatch);

  return (
    <ErrorBoundary>
      <div
        className={`relative flex min-h-[100dvh] flex-col text-violet-50 md:flex-row ${
          isInActiveBattle ? 'bg-[#0f0d22]' : 'equestria-shell-bg'
        }`}
      >
        {/* Ambient Illustrated Canterlot Twilight Sky Backdrop (Non-Battle Screens Only) */}
        {!isInActiveBattle && (
          <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
            <img
              src={EQUESTRIA_THEME_ART.canterlotSkyBg}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-top opacity-[0.22]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#130a2e]/70 via-[#160e36]/82 to-[#0e0922]/94" />
          </div>
        )}

        {/* Desktop Navigation Rail */}
        <aside className="equestria-sidebar relative z-20 hidden md:sticky md:top-0 md:flex md:h-[100dvh] md:w-60 lg:w-64 md:shrink-0 md:flex-col md:justify-between md:overflow-y-auto md:border-r md:p-4">
          <div className="space-y-4">
            {/* Royal Equestria Crest & Wordmark */}
            <div className="space-y-2.5 px-1">
              <div className="flex items-center gap-2.5">
                <HarmonyCrestMark size="sm" />
                <div className="min-w-0">
                  <div className="truncate font-display text-[15px] font-bold tracking-tight text-amber-100">
                    Legends of Equestria
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-300/80">
                    Harmony Card RPG
                  </div>
                </div>
              </div>
              <div className="equestria-harmony-ribbon h-[2px] w-full rounded-full opacity-75" aria-hidden="true" />
            </div>

            <button
              type="button"
              onClick={() => handleOpenSelfProfile('overview')}
              className="equestria-inset flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition hover:border-amber-300/50 hover:bg-[#1e1345]/80"
              title="View & Customize Your Player Profile"
            >
              <PonyAvatarSvg avatar={save.avatar} size={44} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-sm font-bold text-amber-50">{save.avatar.name}</div>
                <div className="font-mono-num text-[11px] text-amber-300">
                  Lv.{save.level} · {save.bits} Bits
                </div>
                <div className="text-[10px] text-violet-300/80">View Player Card</div>
              </div>
            </button>

            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const badgeCount = item.id === 'characters' ? socialAttentionCount : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setActiveTab(item.id);
                    }}
                    className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 text-xs font-semibold transition ${
                      active
                        ? 'equestria-gold-btn font-bold'
                        : 'text-violet-100/85 hover:bg-violet-400/12 hover:text-amber-50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#241242]' : item.iconTint}`} />
                      <span>{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className={`flex h-5 min-w-[20px] items-center justify-center rounded-md px-1 font-mono-num text-[10px] font-bold ${
                          active ? 'bg-[#241242] text-amber-300' : 'bg-rose-500 text-white'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2.5 pt-4">
            <div className="equestria-inset space-y-2 rounded-xl p-2.5">
              {authUser ? (
                <>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-emerald-300">{authUser.displayName}</div>
                    <div className="truncate text-[10px] text-violet-300/75">{authUser.identifier}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300/20 bg-white/5 text-[11px] font-semibold text-violet-100 hover:bg-white/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Log Out</span>
                  </button>
                </>
              ) : googleAccount ? (
                <>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-emerald-300">{googleAccount.displayName}</div>
                    <div className="truncate text-[10px] text-violet-300/75">
                      {googleAccount.email || 'Google Cloud Save'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300/20 bg-white/5 text-[11px] font-semibold text-violet-100 hover:bg-white/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="text-[11px] font-medium text-violet-200/90">Guest Profile</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAuthModalMode('login')}
                      className="equestria-gold-btn flex min-h-[36px] items-center justify-center gap-1 rounded-lg text-[11px] font-bold"
                    >
                      <LogIn className="h-3 w-3" />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthModalMode('register')}
                      className="flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-amber-300/25 bg-white/5 text-[11px] font-semibold text-amber-50 hover:bg-white/10"
                    >
                      <UserPlus className="h-3 w-3" />
                      <span>Sign Up</span>
                    </button>
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShareModalState({ open: true, tab: mpRoomCode ? 'room' : 'game' })}
              className="flex min-h-[38px] w-full items-center justify-between rounded-xl border border-amber-300/35 bg-gradient-to-r from-amber-500/18 via-fuchsia-500/12 to-sky-500/15 px-3 text-xs font-bold text-amber-100 transition hover:border-amber-300/60 hover:brightness-110"
            >
              <span className="flex items-center gap-2">
                <Share2 className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>Share with a Friend</span>
              </span>
            </button>
            <button
              type="button"
              onClick={toggleMusic}
              className={`flex min-h-[38px] w-full items-center justify-between rounded-xl border px-3 text-xs font-semibold transition ${
                save.settings.musicEnabled
                  ? 'border-sky-300/35 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25'
                  : 'border-violet-300/15 bg-[#120b2c]/70 text-violet-300/70 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2">
                {save.settings.musicEnabled ? <Music className="h-3.5 w-3.5 text-sky-300" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>Background Music</span>
              </span>
              <span className="text-[11px]">{save.settings.musicEnabled ? 'On' : 'Off'}</span>
            </button>
            <PWAInstallButton compact />
            <div className="font-mono-num text-[10px] text-violet-300/75">
              {cardDB.getAllCards().length} Kayou Cards ·{' '}
              {authUser
                ? accountSyncState === 'saving'
                  ? 'Syncing...'
                  : accountSyncState === 'error'
                    ? 'Sync Error'
                    : 'Account Synced'
                : googleAccount
                  ? cloudSyncStatus === 'syncing' || accountSyncState === 'saving'
                    ? 'Cloud Syncing...'
                    : cloudSyncStatus === 'error' || accountSyncState === 'error'
                      ? 'Cloud Sync Error'
                      : 'Google Cloud Synced'
                  : 'Local Save'}
            </div>
            <button
              type="button"
              onClick={() => setPlaytestModalTab('updates')}
              className="flex min-h-[34px] w-full items-center justify-between rounded-lg border border-amber-300/20 bg-white/5 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-white/10"
            >
              <span>{PLAYTEST_VERSION}</span>
              <span className="text-violet-200 underline">Feedback</span>
            </button>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="equestria-topbar sticky top-0 z-30 flex items-center justify-between gap-2 border-b py-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-md md:hidden">
          <button
            type="button"
            onClick={() => handleOpenSelfProfile('overview')}
            className="flex items-center gap-2 rounded-lg text-left"
          >
            <PonyAvatarSvg avatar={save.avatar} size={36} />
            <div>
              <div className="font-display text-sm font-bold text-white">{save.avatar.name}</div>
              <div className="font-mono-num text-[10px] text-amber-300">
                Lv.{save.level} · {save.bits} Bits
              </div>
            </div>
          </button>
          <div className="flex items-center gap-2">
            {authUser || googleAccount ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalMode('login')}
                className="flex min-h-[38px] items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareModalState({ open: true, tab: mpRoomCode ? 'room' : 'game' })}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-200"
              aria-label="Share with a Friend"
              title="Share with a Friend"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={toggleMusic}
              className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border ${
                save.settings.musicEnabled
                  ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                  : 'border-white/15 bg-white/5 text-slate-300'
              }`}
              aria-label={save.settings.musicEnabled ? 'Mute Background Music' : 'Play Background Music'}
            >
              {save.settings.musicEnabled ? <Music className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200"
              aria-label="Profile & Settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Screen Content */}
        <main
          className={
            activeTab === 'battle' && activeMatch
              ? 'relative z-10 min-w-0 flex-1 px-2 pb-[calc(4.75rem+env(safe-area-inset-bottom))] pt-2 sm:px-3 md:px-4 md:pb-4 md:pt-2.5'
              : 'relative z-10 min-w-0 flex-1 px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 md:px-6 md:pb-8 md:pt-5'
          }
        >
          <div className={`mx-auto min-w-0 ${activeTab === 'battle' && activeMatch ? 'max-w-[1380px]' : 'max-w-6xl'}`}>
            {/* Non-destructive Session Expiry Notice (never reloads or wipes local progress) */}
            {sessionExpiredNotice && !authUser && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/45 bg-amber-950/50 px-4 py-3 text-xs shadow-lg">
                <div className="text-amber-100">
                  <strong className="text-amber-300">
                    {googleAccount ? 'Online Session Reconnect Needed:' : 'Account Session Expired:'}
                  </strong>{' '}
                  Your local progress is safely preserved.{' '}
                  {googleAccount
                    ? 'Reconnect your online session to resume multiplayer, chat, and friends.'
                    : 'Sign in again to resume cloud sync and online social features.'}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {googleAccount ? (
                    <button
                      type="button"
                      onClick={() => void bridgeFirebaseToServerSession(true)}
                      className="min-h-[36px] whitespace-nowrap rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Reconnect Online Session
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAuthModalMode('login')}
                      className="min-h-[36px] whitespace-nowrap rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      Sign In Again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSessionExpiredNotice(false)}
                    className="min-h-[36px] whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Personalized Incoming Friend Invite Banner (1-click Add Friend) */}
            {activeTab !== 'battle' &&
              incomingFriendInvite &&
              !incomingFriendInvite.dismissed &&
              incomingFriendInvite.friendUserId &&
              (!authUser || authUser.id !== incomingFriendInvite.friendUserId) &&
              !socialState.friends.some((f) => f.profile.userId === incomingFriendInvite.friendUserId) && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/45 bg-sky-950/50 px-4 py-3 text-xs shadow-lg">
                  <div className="text-sky-100">
                    <strong className="text-sky-200">{incomingFriendInvite.inviterName}</strong> invited you to play Legends of Equestria!
                    {authUser || googleAccount
                      ? ' Send a friend request to duel together anytime.'
                      : ' Sign in or create a free account to add them as a friend.'}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {authUser ? (
                      <button
                        type="button"
                        disabled={incomingFriendInvite.requestSent}
                        onClick={async () => {
                          if (!incomingFriendInvite.friendUserId) return;
                          const ok = await handleSendFriendRequest(incomingFriendInvite.friendUserId);
                          if (ok) {
                            setIncomingFriendInvite((prev) => (prev ? { ...prev, requestSent: true } : prev));
                          }
                        }}
                        className="min-h-[36px] whitespace-nowrap rounded-lg bg-sky-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-55"
                      >
                        {incomingFriendInvite.requestSent
                          ? 'Friend Request Sent!'
                          : `Add ${incomingFriendInvite.inviterName} as Friend`}
                      </button>
                    ) : googleAccount ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await bridgeFirebaseToServerSession(true);
                          if (ok && incomingFriendInvite.friendUserId) {
                            const sent = await handleSendFriendRequest(incomingFriendInvite.friendUserId);
                            if (sent) {
                              setIncomingFriendInvite((prev) => (prev ? { ...prev, requestSent: true } : prev));
                            }
                          }
                        }}
                        className="min-h-[36px] whitespace-nowrap rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        Connect &amp; Add Friend
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('register')}
                        className="min-h-[36px] whitespace-nowrap rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        Sign Up to Add Friend
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setIncomingFriendInvite((prev) => (prev ? { ...prev, dismissed: true } : prev))
                      }
                      className="min-h-[36px] whitespace-nowrap rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

            {/* Global Live Friend Match Invite Banner (works from any non-match screen) */}
            {activeTab !== 'battle' && socialState.incomingInvites.length > 0 && (() => {
              const latestInvite = socialState.incomingInvites[0];
              return (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/50 bg-[#1e1945] px-4 py-3 text-xs shadow-lg">
                  <div className="flex items-center gap-3 min-w-0">
                    {latestInvite.fromProfile?.avatar ? (
                      <PonyAvatarSvg avatar={latestInvite.fromProfile.avatar} size={38} />
                    ) : null}
                    <div className="min-w-0">
                      <div className="font-bold text-amber-200">
                        Match Invitation from {latestInvite.fromProfile?.displayName ?? 'Friend'}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Private Room <span className="font-mono-num font-semibold text-white">{latestInvite.roomCode}</span> · Ready to duel with “{activeDeck.name}”
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleRespondMatchInvite(latestInvite.id, 'accept')}
                      className="min-h-[40px] whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Accept Duel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRespondMatchInvite(latestInvite.id, 'decline')}
                      className="min-h-[40px] whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Global Quest Ready-to-Claim Banner (outside Battle Arena) */}
            {activeTab !== 'battle' && (() => {
              const firstReady = QUESTS.find((q) => isQuestReadyToClaim(q, save));
              if (!firstReady) return null;
              const pending = isRewardPending(`quest:${firstReady.id}`);
              return (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/45 bg-emerald-950/50 px-4 py-2.5 text-xs">
                  <div className="text-emerald-100">
                    <strong className="text-emerald-300">Quest Complete:</strong> {firstReady.title} is ready to claim your rewards!
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleClaimQuest(firstReady.id)}
                    className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {pending ? 'Claiming...' : 'Claim Reward'}
                  </button>
                </div>
              );
            })()}

            {activeTab === 'home' && (
              <ErrorBoundary scopeName="Home" onReturnHome={() => setActiveTab('home')}>
                <HomeScreen
                  save={save}
                  authUser={authUser}
                  myPresence={socialState.myPresence}
                  unreadNotificationsCount={socialAttentionCount}
                  onNavigate={setActiveTab}
                  onQuickStartBattle={(npcId) => handleStartMatchWithNpc(npcId)}
                  onStartTutorial={() => handleStartMatchWithNpc('spike', 'Beginner', 'tutorial')}
                  onClaimDaily={handleClaimDaily}
                  onSyncDailyTasks={handleSyncDailyTasks}
                  onClaimQuest={handleClaimQuest}
                  onGoToQuest={handleGoToQuest}
                  onOpenWardrobe={() => {
                    setCreatorTab('wardrobe');
                    setEditingAvatar(true);
                  }}
                  onOpenSelfProfile={handleOpenSelfProfile}
                  onOpenNotifications={() => setNotificationsModalOpen(true)}
                  onOpenPlaytest={(tab = 'updates') => setPlaytestModalTab(tab)}
                  onOpenShareModal={(tab = 'game') => setShareModalState({ open: true, tab })}
                  isRewardPending={isRewardPending}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'explore' && (
              <ErrorBoundary scopeName="World Explorer" onReturnHome={() => setActiveTab('home')}>
                <WorldExploreScreen
                  save={save}
                  customImages={customImages}
                  focusedPoiId={focusedExplorePoiId}
                  onClearFocusedPoi={() => setFocusedExplorePoiId(null)}
                  pendingJourney={pendingMapJourney}
                  onClearPendingJourney={() => setPendingMapJourney(null)}
                  onTravel={handleTravel}
                  onDiscoverPoi={handleDiscoverPoi}
                  onDiscoverEasterEgg={handleDiscoverEasterEgg}
                  onInspectCard={(card) => {
                    setInspectedCard(card);
                    setInspectedContext(null);
                  }}
                  onTalkNpc={(npcId) => {
                    setTalkingNpcInitial(npcId);
                    setActiveTab('characters');
                  }}
                  onChallengeNpc={(npcId) => handleStartMatchWithNpc(npcId, undefined, 'campaign')}
                  onTrackQuest={handleTrackQuest}
                  onGoToQuest={handleGoToQuest}
                  onClaimQuest={handleClaimQuest}
                  isRewardPending={isRewardPending}
                  onOpenQuestInHub={(questId) => {
                    setSelectedQuestInitial(questId);
                    setActiveTab('quests');
                  }}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onVisitMysteryHub={handleVisitMysteryHub}
                  onDiscoverMysteryClue={handleDiscoverMysteryClue}
                  onDiscoverSecretPath={handleDiscoverSecretPath}
                  onClaimMysteryChapter={handleClaimMysteryChapter}
                  onClaimRegionCompletion={handleClaimRegionCompletion}
                  onStartSecretBattle={handleStartSecretBattle}
                  startingSecretBattle={startingSecretBattle}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'binder' && (
              <ErrorBoundary scopeName="Card Binder" onReturnHome={() => setActiveTab('home')}>
                <CardBinderScreen
                  save={save}
                  customImages={customImages}
                  isInspectingCard={Boolean(inspectedCard)}
                  onInspectCard={(card, contextCards) => {
                    setInspectedCard(card);
                    if (contextCards && contextCards.length > 0) {
                      const idx = contextCards.findIndex((c) => c.id === card.id);
                      setInspectedContext({
                        cards: contextCards,
                        index: idx >= 0 ? idx : 0,
                        returnLabel: 'Return to Binder',
                      });
                    } else {
                      setInspectedContext(null);
                    }
                  }}
                  onOpenAlbumView={() => setActiveTab('collection')}
                  onNavigateToPacks={() => setActiveTab('packs')}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'collection' && (
              <ErrorBoundary scopeName="Card Collection" onReturnHome={() => setActiveTab('home')}>
                <CollectionScreen
                  save={save}
                  customImages={customImages}
                  developerMode={developerMode}
                  onInspectCard={setInspectedCard}
                  onOpenBinder={() => setActiveTab('binder')}
                  onOpenArtworkImporter={() => {
                    if (!developerMode) return;
                    setImporterInitialCardNum(undefined);
                    setShowImageImporter(true);
                  }}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'decks' && (
              <ErrorBoundary scopeName="Deck Builder" onReturnHome={() => setActiveTab('home')}>
                <DeckBuilderScreen
                  save={save}
                  customImages={customImages}
                  authUser={authUser}
                  isSignedIn={Boolean(authUser || googleAccount)}
                  onSaveDeck={handleSaveDeck}
                  onDeleteDeck={(id) =>
                    updateSave((prev) => {
                      const remaining = prev.decks.filter((d) => d.id !== id);
                      return {
                        ...prev,
                        decks: remaining,
                        activeDeckId: prev.activeDeckId === id ? remaining[0].id : prev.activeDeckId,
                      };
                    })
                  }
                  onSetActiveDeck={(id) => updateSave((prev) => ({ ...prev, activeDeckId: id }))}
                  onSelectSleeve={(sleeveId) => {
                    updateSave((prev) => {
                      if (!isSleeveOwned(sleeveId, prev.unlockedSleeves)) return prev;
                      return { ...prev, activeSleeveId: sleeveId };
                    });
                  }}
                  onOpenSleeves={() => {
                    setSleevesWorkshopMode('sleeves');
                    setActiveTab('sleeves');
                  }}
                  onInspectCard={setInspectedCard}
                  onOpenAuth={(mode) => setAuthModalMode(mode)}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'sleeves' && (
              <ErrorBoundary scopeName="Sleeve Workshop" onReturnHome={() => setActiveTab('home')}>
                <SleevesScreen
                  save={save}
                  initialMode={sleevesWorkshopMode}
                  onSelectSleeve={(sleeveId) => {
                    updateSave((prev) => {
                      if (!isSleeveOwned(sleeveId, prev.unlockedSleeves)) return prev;
                      return { ...prev, activeSleeveId: sleeveId };
                    });
                  }}
                  onSelectPlaymat={(playmatId) => {
                    updateSave((prev) => {
                      if (!canEquipPlaymat(playmatId, prev)) return prev;
                      return { ...prev, activePlaymatId: playmatId };
                    });
                    if (canEquipPlaymat(playmatId, save)) {
                      const spec = getPlaymatSpec(playmatId);
                      pushToast([
                        playmatId === DEFAULT_PLAYMAT_ID
                          ? 'Returned to Default Classic Playmat.'
                          : `Equipped Playmat: ${spec.name}`,
                      ]);
                    }
                  }}
                  onNavigateToBattle={() => setActiveTab('battle')}
                  onChallengeCharacter={(npcId) => {
                    handleStartMatchWithNpc(npcId, undefined, 'casual_ai', true);
                  }}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'packs' && (
              <ErrorBoundary scopeName="Booster Packs" onReturnHome={() => setActiveTab('home')}>
                <PackOpeningScreen
                  save={save}
                  customImages={customImages}
                  onOpenPack={handleOpenPack}
                  onInspectCard={setInspectedCard}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'battle' && (
              <ErrorBoundary scopeName="Battle Arena" onReturnHome={() => setActiveTab('home')}>
              {activeMatch ? (
                <BattleArenaScreen
                  key={activeMatch.state.matchId}
                  save={save}
                  initialState={activeMatch.state}
                  mySeatIndex={activeMatch.mySeatIndex}
                  isOnlinePvp={activeMatch.isOnlinePvp}
                  roomCode={activeMatch.roomCode ?? mpRoomCode}
                  currentUser={authUser}
                  matchChatMessages={
                    activeMatch.isOnlinePvp && (activeMatch.roomCode ?? mpRoomCode)
                      ? matchMessagesByRoom[activeMatch.roomCode ?? mpRoomCode ?? ''] ?? []
                      : []
                  }
                  blockedChatUsers={blockedChatUsers}
                  matchChatOpen={matchChatOpen}
                  matchChatUnreadCount={matchUnreadCount}
                  chatError={chatError}
                  opponentConnected={opponentConnected}
                  chatConnected={chatConnected}
                  onToggleMatchChat={() => {
                    setMatchChatOpen((open) => {
                      const next = !open;
                      if (next) setMatchUnreadCount(0);
                      return next;
                    });
                  }}
                  onCloseMatchChat={() => setMatchChatOpen(false)}
                  onSendMatchChat={(text) =>
                    handleSendChat('match', text, activeMatch.roomCode ?? mpRoomCode ?? undefined)
                  }
                  onBlockChatUser={handleBlockChatUser}
                  onUnblockChatUser={handleUnblockChatUser}
                  onReportChatMessage={handleReportChatMessage}
                  onOpenAuth={(mode) => setAuthModalMode(mode)}
                  onClearChatError={() => setChatError(null)}
                  onViewProfile={(uid) => void handleViewProfile(uid)}
                  opponentNpcId={activeMatch.opponentNpcId}
                  challengeDifficulty={activeMatch.challengeDifficulty}
                  customImages={customImages}
                  matchRewards={lastMatchRewards}
                  onSendOnlineAction={(action) => mpClientRef.current?.sendAction(action)}
                  onInspectCard={setInspectedCard}
                  onMatchFinished={handleMatchFinished}
                  onTutorialLessonCompleted={handleTutorialLessonCompleted}
                  onStartNormalDuelAfterTutorial={() => {
                    updateSave((prev) => ({
                      ...prev,
                      tutorialCompleted: true,
                    }));
                    handleStartMatchWithNpc('twilight_sparkle', 'Intermediate', 'casual_ai', true);
                  }}
                  onToggleMusic={toggleMusic}
                  onReportConnectionIssue={() => setPlaytestModalTab('connection')}
                  mpStatus={mpStatus}
                  mpDetail={mpDetail}
                  onRetryConnection={() => mpClientRef.current?.manualReconnect()}
                  spectatorCount={matchSpectatorCount}
                  allowSpectators={matchAllowSpectators}
                  onOpenShareWatchLink={() => setShareModalState({ open: true, tab: 'spectate' })}
                  opponentReconnectDeadlineAt={opponentReconnectDeadlineAt}
                  matchResultSummary={matchResultSummary}
                  rematchOffer={rematchOffer}
                  opponentUserId={
                    matchResultSummary?.players[activeMatch.mySeatIndex === 0 ? 1 : 0]?.userId
                  }
                  onRequestRematch={() =>
                    mpClientRef.current?.requestRematch(activeMatch.roomCode ?? mpRoomCode ?? undefined)
                  }
                  onRespondRematch={(action) =>
                    mpClientRef.current?.respondRematch(action, activeMatch.roomCode ?? mpRoomCode ?? undefined)
                  }
                  onViewOpponentProfile={(uid) => void handleViewProfile(uid)}
                  onViewMatchHistory={() => {
                    if (activeMatch.isOnlinePvp) {
                      mpClientRef.current?.leaveMatch();
                      setMpRoomCode(null);
                      setMpError(null);
                      setMatchChatOpen(false);
                      setMatchUnreadCount(0);
                    }
                    setActiveMatch(null);
                    setLastMatchRewards(null);
                    setMatchResultSummary(null);
                    setRematchOffer(null);
                    setHubInitialTab('history');
                    setActiveTab('tournaments');
                  }}
                  postBattleSuggestion={
                    !activeMatch.isOnlinePvp && lastMatchRewards
                      ? resolvePostBattleRedirect(
                          save,
                          activeMatch.opponentNpcId,
                          lastMatchRewards.won,
                          lastMatchRewards.unlockedLocations
                        )
                      : null
                  }
                  onExecutePostBattleRedirect={(suggestion: PostBattleRedirectSuggestion) => {
                    const newlyUnlockedIds = lastMatchRewards?.unlockedLocations ?? [];
                    setActiveMatch(null);
                    setLastMatchRewards(null);
                    setMatchResultSummary(null);
                    setRematchOffer(null);
                    setMatchSpectatorCount(0);
                    setOpponentReconnectDeadlineAt(null);
                    if (suggestion.kind === 'claim_quest' && suggestion.questId) {
                      setActiveTab('quests');
                      setSelectedQuestInitial(suggestion.questId);
                      handleClaimQuest(suggestion.questId);
                      return;
                    }
                    if (suggestion.kind === 'go_to_quest' && suggestion.questId) {
                      const targetQuest = QUESTS.find((q) => q.id === suggestion.questId);
                      if (targetQuest) {
                        handleGoToQuest(targetQuest);
                        return;
                      }
                    }
                    if (suggestion.kind === 'explore_location' && suggestion.locationId) {
                      if (save.unlockedLocations.includes(suggestion.locationId)) {
                        const isNewUnlock = newlyUnlockedIds.includes(suggestion.locationId);
                        const destLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === suggestion.locationId);
                        setPendingMapJourney({
                          fromLocationId: save.currentLocation,
                          toLocationId: suggestion.locationId,
                          reason: isNewUnlock
                            ? `New Area Unlocked — Moving to ${destLoc?.name ?? suggestion.locationId}`
                            : suggestion.label,
                          newlyUnlocked: isNewUnlock,
                        });
                      }
                      setActiveTab('explore');
                      return;
                    }
                    if (suggestion.kind === 'talk_npc' && suggestion.npcId) {
                      setTalkingNpcInitial(suggestion.npcId);
                      setActiveTab('characters');
                      return;
                    }
                    if (suggestion.kind === 'build_deck') {
                      setActiveTab('decks');
                      return;
                    }
                    setActiveTab('explore');
                  }}
                  onExitArena={() => {
                    const wasOnline = activeMatch.isOnlinePvp;
                    const newlyUnlockedAfterBattle =
                      !wasOnline && lastMatchRewards?.won && lastMatchRewards.unlockedLocations.length > 0
                        ? lastMatchRewards.unlockedLocations[0]
                        : null;
                    if (wasOnline) {
                      mpClientRef.current?.leaveMatch();
                      setMpRoomCode(null);
                      setMpError(null);
                      setMatchChatOpen(false);
                      setMatchUnreadCount(0);
                    }
                    if (newlyUnlockedAfterBattle) {
                      const destLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === newlyUnlockedAfterBattle);
                      setPendingMapJourney({
                        fromLocationId: save.currentLocation,
                        toLocationId: newlyUnlockedAfterBattle,
                        reason: destLoc ? `New Area Unlocked — Moving to ${destLoc.name}` : 'New Area Unlocked!',
                        newlyUnlocked: true,
                      });
                    }
                    setActiveMatch(null);
                    setLastMatchRewards(null);
                    setMatchResultSummary(null);
                    setRematchOffer(null);
                    setMatchSpectatorCount(0);
                    setOpponentReconnectDeadlineAt(null);
                    setActiveTab(wasOnline ? 'tournaments' : newlyUnlockedAfterBattle ? 'explore' : 'home');
                  }}
                />
              ) : spectatingMatch ? (
                <BattleArenaScreen
                  key={`spec-${spectatingMatch.roomCode}-${spectatingMatch.state.matchId}`}
                  save={save}
                  initialState={spectatingMatch.state}
                  mySeatIndex={0}
                  isOnlinePvp={true}
                  isSpectator={true}
                  spectatorCount={spectatingMatch.spectatorCount}
                  allowSpectators={true}
                  onOpenShareWatchLink={() => setShareModalState({ open: true, tab: 'spectate' })}
                  roomCode={spectatingMatch.roomCode}
                  currentUser={authUser}
                  customImages={customImages}
                  onInspectCard={setInspectedCard}
                  onMatchFinished={() => {
                    // Spectators never record match results or claim rewards
                  }}
                  onToggleMusic={toggleMusic}
                  mpStatus={mpStatus}
                  mpDetail={mpDetail}
                  onLeaveSpectate={() => {
                    mpClientRef.current?.leaveSpectate();
                    setSpectatingMatch(null);
                    setActiveTab('tournaments');
                  }}
                  onExitArena={() => {
                    mpClientRef.current?.leaveSpectate();
                    setSpectatingMatch(null);
                    setActiveTab('tournaments');
                  }}
                />
              ) : (
                <div className="rounded-2xl border border-white/10 bg-[#171436] p-6 text-center space-y-4">
                  <Swords className="mx-auto h-10 w-10 text-amber-400" />
                  <h1 className="font-display text-2xl font-bold text-white">Ready to Duel</h1>
                  <p className="mx-auto max-w-md text-xs text-slate-300">
                    Launch a quick match with your active deck (“{activeDeck.name}”) or visit Arena & Tournaments for Ranked/Casual PvP.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleStartMatchWithNpc('spike', 'Beginner', 'tutorial')}
                      className="min-h-[48px] whitespace-nowrap rounded-xl border border-amber-400/45 bg-amber-500/15 px-5 text-sm font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      Beginner Tutorial (vs Spike)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartMatchWithNpc(save.tutorialCompleted ? 'twilight_sparkle' : 'spike')}
                      className="min-h-[48px] whitespace-nowrap rounded-xl bg-amber-500 px-6 text-sm font-bold text-slate-950 hover:bg-amber-400"
                    >
                      Start Quick Match vs {save.tutorialCompleted ? 'Twilight Sparkle' : 'Spike'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('tournaments')}
                      className="min-h-[48px] whitespace-nowrap rounded-xl border border-white/15 px-5 text-sm font-semibold text-white hover:bg-white/10"
                    >
                      Arena, Tournaments & Online PvP
                    </button>
                  </div>
                </div>
              )}
              </ErrorBoundary>
            )}

            {activeTab === 'quests' && (
              <ErrorBoundary scopeName="Quests & Campaign" onReturnHome={() => setActiveTab('home')}>
                <QuestsCampaignScreen
                  save={save}
                  customImages={customImages}
                  initialQuestId={selectedQuestInitial}
                  onClearInitialQuest={() => setSelectedQuestInitial(null)}
                  onChangeDifficulty={(diff) => updateSave((prev) => ({ ...prev, campaignDifficulty: diff }))}
                  onChallengeBoss={(npcId) => handleStartMatchWithNpc(npcId, undefined, 'campaign')}
                  onTrackQuest={handleTrackQuest}
                  onGoToQuest={handleGoToQuest}
                  onClaimQuest={handleClaimQuest}
                  onClaimDaily={handleClaimDaily}
                  onSyncDailyTasks={handleSyncDailyTasks}
                  isRewardPending={isRewardPending}
                  onTravelToLocation={(locId) => {
                    if (save.unlockedLocations.includes(locId)) {
                      const destLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === locId);
                      setPendingMapJourney({
                        fromLocationId: save.currentLocation,
                        toLocationId: locId,
                        reason: destLoc ? `Arrived at ${destLoc.name}` : 'Traveling...',
                      });
                    }
                    setActiveTab('explore');
                  }}
                  onInspectCard={setInspectedCard}
                  onClaimRegionCompletion={handleClaimRegionCompletion}
                />
              </ErrorBoundary>
            )}

            {activeTab === 'characters' && (
              <ErrorBoundary scopeName="Friends & Characters" onReturnHome={() => setActiveTab('home')}>
              <CharactersScreen
                save={save}
                customImages={customImages}
                initialNpcId={talkingNpcInitial}
                onClearInitialNpc={() => setTalkingNpcInitial(null)}
                onApplyDialogueChoice={handleDialogueChoice}
                onDailyNpcInteract={handleDailyNpcInteract}
                onClaimQuest={handleClaimQuest}
                isRewardPending={isRewardPending}
                onSetCompanion={(npcId) => updateSave((prev) => ({ ...prev, activeCompanionId: npcId }))}
                onChallengeNpc={(npcId) => handleStartMatchWithNpc(npcId, undefined, 'campaign')}
                onGoToExploreLocation={(locId) => {
                  if (save.unlockedLocations.includes(locId)) {
                    const destLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === locId);
                    setPendingMapJourney({
                      fromLocationId: save.currentLocation,
                      toLocationId: locId,
                      reason: destLoc ? `Arrived at ${destLoc.name}` : 'Traveling...',
                    });
                  }
                  setActiveTab('explore');
                }}
                onGoToQuest={(questId) => {
                  setSelectedQuestInitial(questId);
                  setActiveTab('quests');
                }}
                onInspectCard={setInspectedCard}
                onAddPlayerFriend={handleAddPlayerFriend}
                onRemovePlayerFriend={handleRemovePlayerFriend}
                onInviteFriendToMatch={handleInviteFriendToMatch}
                onOpenOnlineSocial={() => setActiveTab('tournaments')}
                currentUser={authUser}
                friends={socialState.friends}
                incomingRequests={socialState.incomingRequests}
                outgoingRequests={socialState.outgoingRequests}
                incomingInvites={socialState.incomingInvites}
                outgoingInvites={socialState.outgoingInvites}
                blockedUsers={blockedChatUsers}
                myPresence={socialState.myPresence}
                hasLegalActiveDeck={validateDeck(activeDeck).length === 0}
                unreadNotificationsCount={socialState.unreadNotificationsCount ?? 0}
                onSearchPlayers={handleSearchPlayers}
                onViewProfile={(uid, initial) => void handleViewProfile(uid, initial)}
                onSendFriendRequest={handleSendFriendRequest}
                onRespondFriendRequest={handleRespondFriendRequest}
                onRemoveFriend={handleRemoveFriend}
                onSendMatchInvite={handleSendMatchInvite}
                onRespondMatchInvite={handleRespondMatchInvite}
                onUnblockUser={handleUnblockChatUser}
                onOpenNotifications={() => setNotificationsModalOpen(true)}
                onOpenAuth={(mode) => setAuthModalMode(mode)}
              />
              </ErrorBoundary>
            )}

            {activeTab === 'tournaments' && (
              <ErrorBoundary scopeName="Arena & Multiplayer" onReturnHome={() => setActiveTab('home')}>
              <TournamentsMultiplayerScreen
                save={save}
                mpStatus={mpStatus}
                mpDetail={mpDetail}
                mpRoomCode={mpRoomCode}
                mpError={mpError}
                mpPlayerId={save.profileId}
                activeCustomRoom={activeCustomRoom}
                mpDiagnostics={mpClientRef.current?.getDiagnosticsSnapshot()}
                pendingInviteCode={pendingRoomInvite}
                pendingInviteToken={pendingRoomInviteToken}
                pendingInviteFrom={pendingRoomInviteFrom}
                initialTab={hubInitialTab}
                onClearPendingInvite={() => {
                  setPendingRoomInvite(null);
                  setPendingRoomInviteToken(null);
                  setPendingRoomInviteFrom(null);
                  clearPendingRoomInvite();
                }}
                onJoinQueue={(mode) =>
                  mpClientRef.current?.joinQueue(
                    mode,
                    save.profileId,
                    save.avatar.name,
                    {
                      ...activeDeck,
                      sleeveId: save.activeSleeveId,
                    },
                    resolveEffectivePlaymatId(save.activePlaymatId, save)
                  )
                }
                onLeaveQueue={() => {
                  mpClientRef.current?.leaveQueue();
                  setMpError(null);
                }}
                onCreateRoom={() =>
                  mpClientRef.current?.createPrivateRoom(
                    save.profileId,
                    save.avatar.name,
                    {
                      ...activeDeck,
                      sleeveId: save.activeSleeveId,
                    },
                    resolveEffectivePlaymatId(save.activePlaymatId, save)
                  )
                }
                onJoinRoom={(code, inviteToken) =>
                  mpClientRef.current?.joinPrivateRoom(
                    code,
                    save.profileId,
                    save.avatar.name,
                    {
                      ...activeDeck,
                      sleeveId: save.activeSleeveId,
                    },
                    resolveEffectivePlaymatId(save.activePlaymatId, save),
                    { inviteToken }
                  )
                }
                onCreateCustomRoom={(params: {
                  roomName: string;
                  visibility: CustomRoomVisibility;
                  password?: string;
                  format: CustomRoomFormat;
                  allowSpectators: boolean;
                }) =>
                  mpClientRef.current?.createCustomRoom({
                    ...params,
                    playerId: save.profileId,
                    playerName: save.avatar.name,
                    deck: {
                      ...activeDeck,
                      sleeveId: save.activeSleeveId,
                    },
                    playmatId: resolveEffectivePlaymatId(save.activePlaymatId, save),
                  })
                }
                onJoinCustomRoom={(roomCode, password, inviteToken) =>
                  mpClientRef.current?.joinCustomRoom({
                    roomCode,
                    password,
                    inviteToken,
                    playerId: save.profileId,
                    playerName: save.avatar.name,
                    deck: {
                      ...activeDeck,
                      sleeveId: save.activeSleeveId,
                    },
                    playmatId: resolveEffectivePlaymatId(save.activePlaymatId, save),
                  })
                }
                onUpdateRoomSettings={(params) => mpClientRef.current?.updateRoomSettings(params)}
                onSetRoomReady={(ready) => mpClientRef.current?.setRoomReady(ready)}
                onStartRoomMatch={() => mpClientRef.current?.startRoomMatch()}
                onKickRoomPlayer={() => mpClientRef.current?.kickRoomPlayer()}
                onSpectateMatch={(roomCode) => mpClientRef.current?.spectateRoom(roomCode)}
                onRetryReconnect={() => mpClientRef.current?.manualReconnect()}
                onDisconnectMp={() => {
                  mpClientRef.current?.leaveMatch();
                  setMpRoomCode(null);
                  setActiveCustomRoom(null);
                  setMpError(null);
                }}
                onSelectActiveDeck={(deckId) => {
                  updateSave((prev) => ({ ...prev, activeDeckId: deckId }));
                  if (activeCustomRoom && activeCustomRoom.status === 'waiting') {
                    const selected = save.decks.find((d) => d.id === deckId);
                    if (selected && validateDeck(selected).length === 0) {
                      mpClientRef.current?.updateRoomDeck(
                        {
                          ...selected,
                          sleeveId: save.activeSleeveId,
                        },
                        resolveEffectivePlaymatId(save.activePlaymatId, save),
                        activeCustomRoom.roomCode
                      );
                    }
                  }
                }}
                onStartAIDuel={(npcId, diff, mode) => handleStartMatchWithNpc(npcId, diff, mode)}
                onClaimTournamentPrize={handleClaimTournamentPrize}
                isClaimingTournament={pendingRewardKeys.some((k) => k.startsWith('tournament:'))}
                currentUser={authUser}
                lobbyMessages={lobbyMessages}
                blockedUsers={blockedChatUsers}
                lobbyChatOpen={lobbyChatOpen}
                lobbyUnreadCount={lobbyUnreadCount}
                chatError={chatError}
                onToggleLobbyChat={() => {
                  setLobbyChatOpen((open) => {
                    const next = !open;
                    if (next) setLobbyUnreadCount(0);
                    return next;
                  });
                }}
                onCloseLobbyChat={() => setLobbyChatOpen(false)}
                onSendLobbyChat={(text) => handleSendChat('lobby', text)}
                onBlockChatUser={handleBlockChatUser}
                onUnblockChatUser={handleUnblockChatUser}
                onReportChatMessage={handleReportChatMessage}
                onOpenAuth={(mode) => setAuthModalMode(mode)}
                onClearChatError={() => setChatError(null)}
                friends={socialState.friends}
                incomingRequests={socialState.incomingRequests}
                outgoingRequests={socialState.outgoingRequests}
                incomingInvites={socialState.incomingInvites}
                outgoingInvites={socialState.outgoingInvites}
                myPresence={socialState.myPresence}
                onSearchPlayers={handleSearchPlayers}
                onViewProfile={(uid, initial) => void handleViewProfile(uid, initial)}
                onSendFriendRequest={handleSendFriendRequest}
                onRespondFriendRequest={handleRespondFriendRequest}
                onRemoveFriend={handleRemoveFriend}
                onToggleFavoriteFriend={handleToggleFavoriteFriend}
                onSendMatchInvite={handleSendMatchInvite}
                onRespondMatchInvite={handleRespondMatchInvite}
                onReportConnectionIssue={() => setPlaytestModalTab('connection')}
                onOpenShareModal={(tab = 'game') => setShareModalState({ open: true, tab })}
              />
              </ErrorBoundary>
            )}

            {activeTab === 'profile' && (
              <ErrorBoundary scopeName="Profile & Settings" onReturnHome={() => setActiveTab('home')}>
              <ProfileSettingsScreen
                save={save}
                customImages={customImages}
                authUser={authUser}
                googleAccount={googleAccount}
                accountSyncState={
                  authUser
                    ? accountSyncState
                    : googleAccount
                      ? cloudSyncStatus === 'syncing'
                        ? 'saving'
                        : cloudSyncStatus === 'error'
                          ? 'error'
                          : accountSyncState === 'idle' && cloudSyncStatus === 'synced'
                            ? 'synced'
                            : accountSyncState
                      : accountSyncState
                }
                cloudError={cloudError}
                onEditCharacter={(tab = 'appearance') => {
                  setCreatorTab(tab);
                  setEditingAvatar(true);
                }}
                onUpdateAvatar={(avatar) => {
                  updateSave((prev) => ({ ...prev, avatar }));
                  if (authUser) {
                    void updateAccountProfileOnServer({ avatar }).then((res) => {
                      if (res.ok && res.user) setAuthUser(res.user);
                    });
                  }
                }}
                onUpdateSettings={(settings) => updateSave((prev) => ({ ...prev, settings }))}
                onSelectSleeve={(sl) =>
                  updateSave((prev) => {
                    if (!isSleeveOwned(sl, prev.unlockedSleeves)) return prev;
                    return { ...prev, activeSleeveId: sl };
                  })
                }
                onOpenSleeveWorkshop={(mode: 'sleeves' | 'playmats' = 'sleeves') => {
                  setSleevesWorkshopMode(mode);
                  setActiveTab('sleeves');
                }}
                onPurchaseCosmetic={handlePurchaseCosmetic}
                onApplyOutfitPreset={handleApplyOutfitPreset}
                onImportSaveJson={(json) => {
                  try {
                    const parsed = JSON.parse(json);
                    const migrated = evaluateCosmeticUnlocks(
                      evaluateSleeveUnlocks(validateAndMigrateSave(parsed)).save
                    ).save;
                    const stamped = { ...migrated, updatedAt: Date.now() };
                    if (authUser) {
                      stamped.profileId = authUser.id;
                      forceReplaceNextSyncRef.current = true;
                    } else if (firebaseUser) {
                      stamped.profileId = firebaseUser.uid;
                    }
                    if (firebaseUser) {
                      forceFirestoreSyncRef.current = true;
                    }
                    mutableSaveRef.current = stamped;
                    setSave(stamped);
                    return null;
                  } catch (err) {
                    return err instanceof Error ? err.message : 'Invalid save JSON.';
                  }
                }}
                onResetSave={() => {
                  const fresh = createInitialSaveState('starter-twilight');
                  if (authUser) {
                    fresh.profileId = authUser.id;
                    forceReplaceNextSyncRef.current = true;
                  } else if (firebaseUser) {
                    fresh.profileId = firebaseUser.uid;
                  }
                  if (firebaseUser) {
                    forceFirestoreSyncRef.current = true;
                  }
                  mutableSaveRef.current = fresh;
                  setSave(fresh);
                  setEditingAvatar(true);
                }}
                onOpenAuth={(mode) => setAuthModalMode(mode)}
                onLogout={() => void handleLogout()}
                onManualSync={async () => {
                  if (!save) return false;
                  setAccountSyncState('saving');
                  let allOk = true;
                  if (authUser) {
                    const res = await syncSaveToServer(save);
                    if (res.status === 409 && res.conflictSave) {
                      commitAuthoritativeSave(res.conflictSave, authUser);
                      pushToast(['Synced newer progress from another session.']);
                    } else if (!res.ok) {
                      allOk = false;
                    }
                  }
                  if (firebaseUser) {
                    const fbOk = await syncSaveToFirestore(save, { force: true });
                    if (!fbOk) allOk = false;
                  }
                  setAccountSyncState(allOk ? 'synced' : 'error');
                  return allOk;
                }}
                onReconnectOnlineSession={() => bridgeFirebaseToServerSession(true)}
                onUpdateAccountProfile={handleUpdateAccountProfile}
                onChangePassword={async (currentPassword, newPassword) => {
                  const res = await changeAccountPassword({ currentPassword, newPassword });
                  if (res.ok) {
                    mpClientRef.current?.setAuthSession(true, getStoredAuthToken());
                    pushToast(['Account password updated. Other sessions were signed out.']);
                  }
                  return { ok: res.ok, error: res.error };
                }}
                onOpenSelfProfile={handleOpenSelfProfile}
                onOpenPlaytest={(tab = 'updates') => setPlaytestModalTab(tab)}
                developerMode={developerMode}
                onOpenDeveloperCentre={() => setShowDevCentre(true)}
                onOpenDeveloperImporter={() => {
                  setImporterInitialCardNum(undefined);
                  setShowImageImporter(true);
                }}
                onOpenDeveloperEffectLab={() => setShowEffectLab(true)}
                onOpenDeveloperStability={() => setShowStabilityDashboard(true)}
                onUnlockDeveloperMode={() => {
                  setDeveloperToolsEnabled(true);
                  setDeveloperMode(true);
                  pushToast(['Developer Tools unlocked in Profile & Settings.']);
                }}
                onLockDeveloperMode={lockAllDeveloperTools}
              />
              </ErrorBoundary>
            )}
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav className="equestria-topbar fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around overflow-x-auto border-t px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md md:hidden">
          {([
            { id: 'home', label: 'Home', icon: Home },
            { id: 'explore', label: 'Explore', icon: Compass },
            { id: 'binder', label: 'Binder', icon: BookOpen },
            { id: 'collection', label: 'Cards', icon: Library },
            { id: 'decks', label: 'Decks', icon: Layers },
            { id: 'battle', label: 'Battle', icon: Swords },
            { id: 'packs', label: 'Packs', icon: PackageOpen },
            { id: 'quests', label: 'Quests', icon: ScrollText },
            { id: 'characters', label: 'Friends', icon: Heart },
            { id: 'tournaments', label: 'Arena', icon: Trophy },
          ] as const).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badgeCount = item.id === 'characters' ? socialAttentionCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTab(item.id);
                }}
                className={`relative flex min-h-[44px] min-w-[40px] flex-col items-center justify-center rounded-lg px-1.5 text-[10px] font-semibold transition ${
                  active ? 'bg-amber-400/15 text-amber-200' : 'text-violet-300/75 hover:text-amber-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {badgeCount > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono-num text-[9px] font-bold text-white">
                    {badgeCount}
                  </span>
                )}
                <span className="mt-0.5">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quest Reward Reveal Modal */}
        {claimedRewardModal && (() => {
          const unlockedCandidates = claimedRewardModal.unlockedQuestIds
            .map((qid) => QUESTS.find((q) => q.id === qid))
            .filter((q): q is Quest => Boolean(q && getQuestStatus(q, save) !== 'completed'));
          const nextQuest =
            unlockedCandidates.find((q) => q.category === 'main' || q.type === 'main') ??
            unlockedCandidates[0] ??
            QUESTS.find(
              (q) =>
                (q.category === 'main' || q.type === 'main') &&
                !save.completedQuests.includes(q.id) &&
                getQuestStatus(q, save) !== 'locked'
            ) ??
            null;
          return (
            <QuestRewardModal
              record={claimedRewardModal}
              collection={save.collection}
              customImages={customImages}
              showPlaceholderLabel={save.settings.showPlaceholdersLabel}
              nextQuest={nextQuest}
              onGoToQuest={handleGoToQuest}
              onInspectCard={setInspectedCard}
              onClose={() => setClaimedRewardModal(null)}
            />
          );
        })()}

        {/* Secret Battle 5-Pack Victory Celebration / Defeat Summary Modal */}
        {lastSecretBattleOutcome && (
          <SecretVictoryModal
            outcome={lastSecretBattleOutcome}
            onOpenPacks={() => {
              setLastSecretBattleOutcome(null);
              setActiveMatch(null);
              setActiveTab('packs');
            }}
            onRetry={() => {
              const cid = lastSecretBattleOutcome.challengeId;
              setLastSecretBattleOutcome(null);
              setActiveMatch(null);
              handleStartSecretBattle(cid);
            }}
            onReturnToMap={() => {
              setLastSecretBattleOutcome(null);
              setActiveMatch(null);
              setActiveTab('explore');
            }}
          />
        )}

        {/* Global Card Zoom Modal */}
        {inspectedCard && (
          <CardZoomModal
            card={inspectedCard}
            customImages={customImages}
            ownedCollection={save.collection}
            showPlaceholderLabel={save.settings.showPlaceholdersLabel}
            developerMode={developerMode}
            onSelectCard={(nextCard) => {
              setInspectedCard(nextCard);
              setInspectedContext((prev) => {
                if (!prev) return null;
                const idx = prev.cards.findIndex((c) => c.id === nextCard.id);
                return idx >= 0 ? { ...prev, index: idx } : prev;
              });
            }}
            onPrevCard={
              inspectedContext && inspectedContext.index > 0
                ? () => {
                    const nextIdx = inspectedContext.index - 1;
                    const nextCard = inspectedContext.cards[nextIdx];
                    if (nextCard) {
                      setInspectedCard(nextCard);
                      setInspectedContext({ ...inspectedContext, index: nextIdx });
                    }
                  }
                : undefined
            }
            onNextCard={
              inspectedContext && inspectedContext.index < inspectedContext.cards.length - 1
                ? () => {
                    const nextIdx = inspectedContext.index + 1;
                    const nextCard = inspectedContext.cards[nextIdx];
                    if (nextCard) {
                      setInspectedCard(nextCard);
                      setInspectedContext({ ...inspectedContext, index: nextIdx });
                    }
                  }
                : undefined
            }
            positionLabel={
              inspectedContext
                ? `Card ${inspectedContext.index + 1} of ${inspectedContext.cards.length}`
                : undefined
            }
            returnLabel={inspectedContext?.returnLabel}
            onOpenArtworkImporter={(num) => {
              if (!developerMode) return;
              setImporterInitialCardNum(num);
              setShowImageImporter(true);
            }}
            onClose={() => {
              setInspectedCard(null);
              setInspectedContext(null);
            }}
          />
        )}

        {/* Developer-Only Control Centre, Custom Card Artwork Importer, Effect Testing Lab & Stability Dashboard */}
        {devCentreModalNode}
        {imageImporterModalNode}
        {effectLabModalNode}
        {stabilityDashboardModalNode}

        {/* Toast Feedback Stack */}
        {toastMessages.length > 0 && (
          <div className="fixed right-3 top-14 z-50 flex max-w-xs flex-col gap-2 md:top-4">
            {toastMessages.map((toast) => (
              <div
                key={toast.id}
                className="rounded-xl border border-emerald-400/40 bg-[#14292b]/95 px-3.5 py-2.5 text-xs font-semibold text-emerald-100 shadow-xl"
              >
                {toast.text}
              </div>
            ))}
          </div>
        )}

        <OfflineIndicator />
        {(viewedProfile || selfProfileModalTab !== null) && (() => {
          const selfCust = save.profileCustomization ?? DEFAULT_PROFILE_CUSTOMIZATION;
          const selfUnlockedAch = ACHIEVEMENTS.filter((a) => save.unlockedAchievements.includes(a.id)).map((a) => ({
            id: a.id,
            title: a.title,
            description: a.description,
            unlockedAt: save.achievementUnlockedAt?.[a.id] ?? save.updatedAt,
          }));
          const selfFeaturedAch = (selfCust.featuredAchievementIds ?? [])
            .map((id) => selfUnlockedAch.find((a) => a.id === id))
            .filter((x): x is NonNullable<typeof x> => Boolean(x));
          const selfFeaturedCards = (selfCust.featuredCardIds ?? [])
            .filter((id) => (save.collection[id] ?? 0) > 0)
            .map((id) => cardDB.getCardById(id))
            .filter((c): c is KayouCard => Boolean(c))
            .map((c) => ({
              id: c.id,
              name: c.name,
              cardNumber: c.cardNumber,
              rarity: c.rarity,
              setCode: c.setCode,
              cardType: c.subtype,
            }));
          const uniqueCardsCount = Object.values(save.collection).filter((n) => n > 0).length;
          const totalCardsCount = Object.values(save.collection).reduce((sum, n) => sum + n, 0);
          const totalCatalog = Math.max(1, cardDB.getAllCards().length);
          const featuredDeckObj =
            (selfCust.featuredDeckId ? save.decks.find((d) => d.id === selfCust.featuredDeckId) : undefined) ??
            activeDeck;

          const syntheticSelfProfile: PublicPlayerProfile = {
            userId: authUser?.id ?? save.profileId,
            displayName: authUser?.displayName ?? save.avatar.name,
            publicTag: `#${(authUser?.id ?? save.profileId).slice(-6).toUpperCase()}`,
            avatar: save.avatar,
            level: save.level,
            xp: save.xp,
            xpNext: xpForNextLevel(save.level),
            titleLabel: getProfileTitleSpec(selfCust.titleId).label,
            customization: selfCust,
            stats: {
              matchesPlayed: save.stats.matchesPlayed,
              matchesWon: save.stats.matchesWon,
              winRate:
                save.stats.matchesPlayed > 0
                  ? Math.round((save.stats.matchesWon / save.stats.matchesPlayed) * 100)
                  : 0,
              elo: 1000,
              activeCompanionId: save.activeCompanionId,
              uniqueCardsCollected: uniqueCardsCount,
              totalCardsCollected: totalCardsCount,
              collectionCompletionPct: Math.min(100, Math.round((uniqueCardsCount / totalCatalog) * 100)),
              completedQuestsCount: save.completedQuests.length,
              unlockedAchievementsCount: save.unlockedAchievements.length,
              unlockedCosmeticsCount: save.unlockedCosmetics.length,
            },
            unlockedAchievements: selfUnlockedAch,
            featuredAchievements: selfFeaturedAch.length > 0 ? selfFeaturedAch : selfUnlockedAch.slice(0, 4),
            featuredCards: selfFeaturedCards,
            featuredDeck: featuredDeckObj
              ? {
                  id: featuredDeckObj.id,
                  name: featuredDeckObj.name,
                  mainCharacterId: featuredDeckObj.mainCharacterId,
                  mainDeckCount: featuredDeckObj.mainDeckIds.length,
                  sleeveId: featuredDeckObj.sleeveId ?? save.activeSleeveId,
                }
              : null,
            equippedCosmetics: {
              accessoryLabel: getCosmeticSpec('accessory', save.avatar.accessory)?.label ?? 'None',
              outfitLabel: getCosmeticSpec('outfit', save.avatar.outfit)?.label ?? 'None',
              capeLabel: getCosmeticSpec('cape', save.avatar.cape ?? 'none')?.label ?? 'None',
              neckwearLabel: getCosmeticSpec('neckwear', save.avatar.neckwear ?? 'none')?.label ?? 'None',
              ornamentLabel: getCosmeticSpec('ornament', save.avatar.ornament ?? 'none')?.label ?? 'None',
              maneLabel:
                save.avatar.mane && save.avatar.mane !== 'none'
                  ? getCosmeticSpec('mane', save.avatar.mane)?.label ?? 'None'
                  : 'None',
              tailLabel:
                save.avatar.tail && save.avatar.tail !== 'none'
                  ? getCosmeticSpec('tail', save.avatar.tail)?.label ?? 'None'
                  : 'None',
              skinLabel: getSkinSpec(save.avatar.skin ?? 'classic')?.label ?? 'Classic Coat',
              sleeveName: getSleeveSpec(save.activeSleeveId).name,
            },
            presence: socialState.myPresence,
            friendshipStatus: 'self',
            createdAt: authUser?.createdAt ?? save.createdAt,
            privacy: socialState.privacy ?? save.privacy ?? DEFAULT_SOCIAL_PRIVACY,
          };

          const modalProfile = viewedProfile ?? syntheticSelfProfile;
          const modalInitialTab: ProfileModalTab =
            modalProfile.friendshipStatus === 'self' ? selfProfileModalTab ?? 'overview' : 'overview';

          return (
            <PlayerProfileModal
              profile={modalProfile}
              save={save}
              customImages={customImages}
              initialTab={modalInitialTab}
              privacy={socialState.privacy ?? save.privacy ?? DEFAULT_SOCIAL_PRIVACY}
              blockedUsers={blockedChatUsers}
              isSignedIn={Boolean(authUser || googleAccount)}
              isManualAway={isManualAway}
              onSetManualAway={handleToggleManualAway}
              onClose={() => {
                setViewedProfile(null);
                setSelfProfileModalTab(null);
              }}
              onSendFriendRequest={async (uid) => {
                await handleSendFriendRequest(uid);
              }}
              onRespondFriendRequest={async (rid, action) => {
                await handleRespondFriendRequest(rid, action);
              }}
              onRemoveFriend={async (uid) => {
                await handleRemoveFriend(uid);
              }}
              onInviteToMatch={async (uid: string) => {
                await handleSendMatchInvite(uid);
              }}
              onBlockUser={async (uid, name) => {
                await handleBlockChatUser(uid, name);
                await refreshSocialState();
                void handleViewProfile(uid);
              }}
              onUnblockUser={async (uid) => {
                await handleUnblockChatUser(uid);
                await refreshSocialState();
                if (viewedProfile?.userId === uid) {
                  void handleViewProfile(uid);
                }
              }}
              onReportPlayer={handleReportPlayer}
              onSaveCustomization={handleSaveProfileCustomization}
              onSavePrivacy={handleSavePrivacy}
              onPurchaseCosmetic={handlePurchaseCosmetic}
              onOpenWardrobe={() => {
                setViewedProfile(null);
                setSelfProfileModalTab(null);
                setCreatorTab('wardrobe');
                setEditingAvatar(true);
              }}
              onInspectCard={(card) => setInspectedCard(card)}
              onViewProfile={(uid) => void handleViewProfile(uid)}
              onOpenAuth={(mode) => {
                setViewedProfile(null);
                setSelfProfileModalTab(null);
                setAuthModalMode(mode);
              }}
            />
          );
        })()}
        {notificationsModalOpen && (
          <NotificationCenterModal
            notifications={socialState.notifications ?? []}
            incomingRequests={socialState.incomingRequests}
            incomingInvites={socialState.incomingInvites}
            isSignedIn={Boolean(authUser || googleAccount)}
            onClose={() => setNotificationsModalOpen(false)}
            onMarkRead={handleMarkNotificationsRead}
            onRespondFriendRequest={handleRespondFriendRequest}
            onRespondMatchInvite={handleRespondMatchInvite}
            onViewProfile={(uid) => {
              setNotificationsModalOpen(false);
              void handleViewProfile(uid);
            }}
            onOpenFriendsPage={() => {
              setNotificationsModalOpen(false);
              setActiveTab('characters');
            }}
            onOpenAuth={(mode) => {
              setNotificationsModalOpen(false);
              setAuthModalMode(mode);
            }}
          />
        )}
        {pendingCharacterSleeveUnlocks.length > 0 && (
          <CharacterSleeveUnlockModal
            unlocks={pendingCharacterSleeveUnlocks}
            activeSleeveId={save.activeSleeveId}
            reducedMotion={save.settings?.reducedMotion}
            onEquipSleeve={(sleeveId) => {
              updateSave((prev) => {
                if (!isSleeveOwned(sleeveId, prev.unlockedSleeves)) return prev;
                return { ...prev, activeSleeveId: sleeveId };
              });
              pushToast([`Equipped ${getSleeveSpec(sleeveId).name}!`]);
            }}
            onClose={() => setPendingCharacterSleeveUnlocks([])}
          />
        )}
        {shareModalNode}
        {authModalNode}
        {playtestModalNode}
        {draftPreviewBannerNode}
      </div>
    </ErrorBoundary>
  );
}
