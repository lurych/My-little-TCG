import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bot,
  Check,
  Clock,
  Copy,
  Eye,
  Globe2,
  GraduationCap,
  History,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Play,
  RefreshCw,
  Send,
  Share2,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type { AuthUser } from '../auth/authClient';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { ChatToggleButton, MultiplayerChatBox } from '../components/MultiplayerChatBox';
import { NpcPortrait } from '../components/NpcPortrait';
import { getPresenceDotClass } from '../components/PlayerBannerCard';
import { SocialFriendsPanel } from '../components/SocialFriendsPanel';
import { ConnectionDiagnosticsPanel } from '../components/multiplayer/ConnectionDiagnosticsPanel';
import { CustomRoomPanel } from '../components/multiplayer/CustomRoomPanel';
import { MatchHistoryPanel } from '../components/multiplayer/MatchHistoryPanel';
import { RankingsSeasonPanel } from '../components/multiplayer/RankingsSeasonPanel';
import { TournamentsHubPanel } from '../components/multiplayer/TournamentsHubPanel';
import { EQUESTRIA_NPCS } from '../data/characters/npcs';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../data/cards/starterDecks';
import { runMatchSimulation, SimulationSummary } from '../engine/aiOpponent';
import { validateDeck } from '../engine/deckValidation';
import {
  fetchMultiplayerHubOverview,
  validateRoomInvite,
  type MultiplayerHubOverview,
} from '../multiplayer/multiplayerApiClient';
import { MultiplayerStatus } from '../multiplayer/wsClient';
import type { BlockedChatUser, ChatMessage } from '../types/chat';
import { AIDifficulty } from '../types/game';
import type {
  ConnectionDiagnosticsSnapshot,
  CustomRoomFormat,
  CustomRoomSummary,
  CustomRoomVisibility,
  InviteValidationResult,
  MultiplayerHubTab,
} from '../types/multiplayerHub';
import { PlayerSaveState } from '../types/rpg';
import type {
  FriendEntry,
  FriendRequestEntry,
  MatchInviteRecord,
  PlayerPresenceInfo,
  PublicPlayerProfile,
} from '../types/social';
import { buildRoomInviteUrl, resolveShareOrigin } from '../utils/shareLinks';

const TOURNAMENT_ROUNDS: Array<{
  id: string;
  round: 1 | 2 | 3;
  opponentName: string;
  opponentNpcId: string;
  difficulty: AIDifficulty;
}> = [
  { id: 't-r1', round: 1, opponentName: 'Spike', opponentNpcId: 'spike', difficulty: 'Beginner' },
  { id: 't-r2', round: 2, opponentName: 'Rainbow Dash', opponentNpcId: 'rainbow_dash', difficulty: 'Intermediate' },
  { id: 't-r3', round: 3, opponentName: 'Princess Celestia', opponentNpcId: 'princess_celestia', difficulty: 'Expert' },
];

const AI_DIFFICULTIES: AIDifficulty[] = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

interface TournamentsMultiplayerScreenProps {
  save: PlayerSaveState;
  mpStatus: MultiplayerStatus;
  mpDetail: string;
  mpRoomCode: string | null;
  mpError: string | null;
  mpPlayerId?: string;
  activeCustomRoom?: CustomRoomSummary | null;
  mpDiagnostics?: ConnectionDiagnosticsSnapshot;
  pendingInviteCode?: string | null;
  pendingInviteToken?: string | null;
  pendingInviteFrom?: string | null;
  initialTab?: MultiplayerHubTab;
  onClearPendingInvite?: () => void;
  onJoinQueue: (mode: 'casual' | 'ranked') => void;
  onLeaveQueue?: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomCode: string, inviteToken?: string | null) => void;
  onCreateCustomRoom?: (params: {
    roomName: string;
    visibility: CustomRoomVisibility;
    password?: string;
    format: CustomRoomFormat;
    allowSpectators: boolean;
  }) => void;
  onJoinCustomRoom?: (roomCode: string, password?: string, inviteToken?: string | null) => void;
  onUpdateRoomSettings?: (params: {
    roomName?: string;
    visibility?: CustomRoomVisibility;
    password?: string;
    format?: CustomRoomFormat;
    allowSpectators?: boolean;
  }) => void;
  onSetRoomReady?: (ready: boolean) => void;
  onStartRoomMatch?: () => void;
  onKickRoomPlayer?: () => void;
  onSpectateMatch?: (roomCode: string) => void;
  onRetryReconnect?: () => void;
  onDisconnectMp: () => void;
  onSelectActiveDeck?: (deckId: string) => void;
  onStartAIDuel: (npcId: string, difficulty: AIDifficulty, mode: 'tutorial' | 'casual_ai' | 'tournament') => void;
  onClaimTournamentPrize: (matchIds: string[]) => void;
  isClaimingTournament?: boolean;
  currentUser: AuthUser | null;
  lobbyMessages: ChatMessage[];
  blockedUsers: BlockedChatUser[];
  lobbyChatOpen: boolean;
  lobbyUnreadCount: number;
  chatError: string | null;
  onToggleLobbyChat: () => void;
  onCloseLobbyChat: () => void;
  onSendLobbyChat: (text: string) => Promise<boolean>;
  onBlockChatUser: (userId: string, displayName: string) => Promise<void>;
  onUnblockChatUser: (userId: string) => Promise<void>;
  onReportChatMessage: (msg: ChatMessage, reason: string) => Promise<boolean>;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onClearChatError: () => void;
  // Persistent social system props
  friends: FriendEntry[];
  incomingRequests: FriendRequestEntry[];
  outgoingRequests: FriendRequestEntry[];
  incomingInvites: MatchInviteRecord[];
  outgoingInvites: MatchInviteRecord[];
  myPresence: PlayerPresenceInfo;
  onSearchPlayers: (query: string) => Promise<{ ok: boolean; players?: PublicPlayerProfile[]; error?: string }>;
  onViewProfile: (userId: string, initialProfile?: PublicPlayerProfile) => void;
  onSendFriendRequest: (userId: string) => Promise<boolean>;
  onRespondFriendRequest: (requestId: string, action: 'accept' | 'decline' | 'cancel') => Promise<boolean>;
  onRemoveFriend?: (userId: string) => Promise<boolean>;
  onToggleFavoriteFriend?: (userId: string) => Promise<boolean>;
  onSendMatchInvite: (userId: string, roomCode?: string) => Promise<boolean>;
  onRespondMatchInvite: (inviteId: string, action: 'accept' | 'decline' | 'cancel') => Promise<boolean>;
  onReportConnectionIssue?: () => void;
  onOpenShareModal?: (initialTab?: 'game' | 'room' | 'spectate') => void;
}

export const TournamentsMultiplayerScreen: React.FC<TournamentsMultiplayerScreenProps> = ({
  save,
  mpStatus,
  mpDetail,
  mpRoomCode,
  mpError,
  mpPlayerId = '',
  activeCustomRoom = null,
  mpDiagnostics,
  pendingInviteCode,
  pendingInviteToken,
  pendingInviteFrom,
  initialTab,
  onClearPendingInvite,
  onJoinQueue,
  onLeaveQueue,
  onCreateRoom,
  onJoinRoom,
  onCreateCustomRoom,
  onJoinCustomRoom,
  onUpdateRoomSettings,
  onSetRoomReady,
  onStartRoomMatch,
  onKickRoomPlayer,
  onSpectateMatch,
  onRetryReconnect,
  onDisconnectMp,
  onSelectActiveDeck,
  onStartAIDuel,
  onClaimTournamentPrize,
  isClaimingTournament = false,
  currentUser,
  lobbyMessages = [],
  blockedUsers = [],
  lobbyChatOpen,
  lobbyUnreadCount,
  chatError,
  onToggleLobbyChat,
  onCloseLobbyChat,
  onSendLobbyChat,
  onBlockChatUser,
  onUnblockChatUser,
  onReportChatMessage,
  onOpenAuth,
  onClearChatError,
  friends = [],
  incomingRequests = [],
  outgoingRequests = [],
  incomingInvites = [],
  outgoingInvites = [],
  myPresence,
  onSearchPlayers,
  onViewProfile,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onToggleFavoriteFriend,
  onSendMatchInvite,
  onRespondMatchInvite,
  onReportConnectionIssue,
  onOpenShareModal,
}) => {
  const activeDeck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
  const deckIssues = validateDeck(activeDeck);

  const [activeTab, setActiveTab] = useState<MultiplayerHubTab>(initialTab ?? 'arena');
  const [hubSnapshot, setHubSnapshot] = useState<MultiplayerHubOverview | null>(null);
  const [hubRefreshing, setHubRefreshing] = useState(false);

  // Queue timer for matchmaking feedback
  const [queueStartedAt, setQueueStartedAt] = useState<number | null>(null);
  const [queueElapsedSec, setQueueElapsedSec] = useState(0);

  // AI Practice difficulty override ('npc_default' uses NPC's built-in difficulty)
  const [aiDifficultyOverride, setAiDifficultyOverride] = useState<'npc_default' | AIDifficulty>('npc_default');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (mpStatus === 'queued') {
      setQueueStartedAt((prev) => prev ?? Date.now());
    } else {
      setQueueStartedAt(null);
      setQueueElapsedSec(0);
    }
  }, [mpStatus]);

  useEffect(() => {
    if (!queueStartedAt) return;
    const id = window.setInterval(() => {
      setQueueElapsedSec(Math.max(0, Math.floor((Date.now() - queueStartedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [queueStartedAt]);

  const socialAttentionCount = incomingRequests.length + incomingInvites.length;
  const invitableOnlineFriends = useMemo(
    () =>
      friends.filter(
        (f) => f.profile.presence.status === 'online' || f.profile.presence.status === 'in_lobby'
      ),
    [friends]
  );

  // Persist local 3-round Harmony Cup bracket strictly via save.matchHistory + save.lastTournamentClaimAt
  const lastClaimAt = save.lastTournamentClaimAt ?? 0;
  const bracket = useMemo(() => {
    const unclaimedWins = save.matchHistory.filter(
      (mh) => mh.mode === 'tournament' && mh.won && mh.timestamp > lastClaimAt
    );
    return TOURNAMENT_ROUNDS.map((roundSpec) => {
      const winMatch = unclaimedWins.find((mh) => mh.opponentName === roundSpec.opponentName);
      return {
        ...roundSpec,
        completed: Boolean(winMatch),
        won: winMatch ? true : null,
        matchId: winMatch?.matchId ?? null,
      };
    });
  }, [save.matchHistory, lastClaimAt]);

  // AI Match Simulator state (preserved)
  const [simDeckA, setSimDeckA] = useState(STARTER_DECK_SPECS[0].id);
  const [simDeckB, setSimDeckB] = useState(STARTER_DECK_SPECS[4].id);
  const [simMatches, setSimMatches] = useState(10);
  const [simResult, setSimResult] = useState<SimulationSummary | null>(null);

  // Multiplayer room code input + invite state
  const [joinCode, setJoinCode] = useState(pendingInviteCode ?? '');
  const [invitePassword, setInvitePassword] = useState('');
  const [copiedFeedback, setCopiedFeedback] = useState<'link' | 'code' | 'shared' | null>(null);
  const [inviteValidation, setInviteValidation] = useState<InviteValidationResult | null>(null);
  const [inviteRoomInfo, setInviteRoomInfo] = useState<{
    exists: boolean;
    roomName?: string;
    full: boolean;
    inProgress: boolean;
    hostName?: string;
    hostConnected?: boolean;
    hasPassword?: boolean;
    allowSpectators?: boolean;
    spectatorCount?: number;
    format?: string;
  } | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const originInfo = resolveShareOrigin();
  const isAiStudioDevPreview = originInfo.isPrivateDevPreview;
  const sharedAppOrigin = isAiStudioDevPreview ? originInfo.publicOrigin : '';
  const inviteUrl =
    mpRoomCode && typeof window !== 'undefined'
      ? buildRoomInviteUrl(mpRoomCode, {
          fromName: save.avatar.name,
          inviteToken: activeCustomRoom?.inviteToken,
          usePublicOrigin: !originInfo.isPrivateDevPreview,
        })
      : '';

  const copyText = async (text: string, which: 'link' | 'code' | 'shared') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedFeedback(which);
      window.setTimeout(() => setCopiedFeedback((cur) => (cur === which ? null : cur)), 2400);
    } catch {
      // Clipboard denied — read-only input remains selectable for manual copy
    }
  };

  const shareInviteLink = async (url: string, roomCode: string) => {
    if (!canNativeShare) {
      await copyText(url, 'link');
      return;
    }
    try {
      await navigator.share({
        title: 'Legends of Equestria — Friend Match Invite',
        text: `Duel me in Legends of Equestria (Kayou MLP TCG)! Room Code: ${roomCode}`,
        url,
      });
    } catch {
      // User dismissed share sheet or share unavailable; keep waiting room ready
    }
  };

  const refreshHub = useCallback(async () => {
    setHubRefreshing(true);
    const res = await fetchMultiplayerHubOverview();
    setHubRefreshing(false);
    if (res.ok) {
      setHubSnapshot(res.data);
    }
  }, []);

  const checkInviteRoom = useCallback(
    async (code: string, tokenOverride?: string | null) => {
      setCheckingInvite(true);
      try {
        const valRes = await validateRoomInvite({
          roomCode: code,
          inviteToken: tokenOverride ?? pendingInviteToken ?? undefined,
          playerId: mpPlayerId || undefined,
        });
        if (valRes.ok) {
          setInviteValidation(valRes.data);
          if (valRes.data.room) {
            setInviteRoomInfo({
              exists: true,
              roomName: valRes.data.room.roomName,
              full: valRes.data.room.playersCount >= 2,
              inProgress: valRes.data.room.status === 'in_match',
              hostName: valRes.data.room.hostName,
              hostConnected: valRes.data.room.hostConnected,
              hasPassword: valRes.data.room.hasPassword,
              allowSpectators: valRes.data.room.allowSpectators,
              format: valRes.data.room.format,
            });
          } else {
            setInviteRoomInfo({ exists: false, full: false, inProgress: false });
          }
        } else {
          setInviteValidation(null);
          const res = await fetch(`/api/multiplayer/room/${encodeURIComponent(code)}`);
          if (res.ok) {
            setInviteRoomInfo(await res.json());
          } else {
            setInviteRoomInfo(null);
          }
        }
      } catch {
        setInviteValidation(null);
        setInviteRoomInfo(null);
      } finally {
        setCheckingInvite(false);
      }
    },
    [pendingInviteToken, mpPlayerId]
  );

  useEffect(() => {
    void refreshHub();
    const id = window.setInterval(() => {
      void refreshHub();
    }, 15000);
    return () => window.clearInterval(id);
  }, [refreshHub]);

  useEffect(() => {
    if (!pendingInviteCode) {
      setInviteValidation(null);
      setInviteRoomInfo(null);
      setInvitePassword('');
      return;
    }
    setJoinCode(pendingInviteCode);
    setInvitePassword('');
    setActiveTab('arena');
    void checkInviteRoom(pendingInviteCode, pendingInviteToken);
  }, [pendingInviteCode, pendingInviteToken, checkInviteRoom]);

  const allRoundsWon = bracket.every((b) => b.won);
  const winningMatchIds = bracket
    .map((b) => b.matchId)
    .filter((id): id is string => Boolean(id));

  const runSim = () => {
    const d0 = buildLegalStarterDeck(simDeckA);
    const d1 = buildLegalStarterDeck(simDeckB);
    const summary = runMatchSimulation(d0, d1, simMatches, 'Advanced', 'Advanced');
    setSimResult(summary);
  };

  const effectiveDiagnostics: ConnectionDiagnosticsSnapshot = mpDiagnostics ?? {
    wsState:
      mpStatus === 'disconnected'
        ? 'disconnected'
        : mpStatus === 'connecting'
          ? 'connecting'
          : mpStatus === 'reconnecting'
            ? 'reconnecting'
            : mpStatus === 'server_unavailable' || mpStatus === 'error'
              ? 'server_unavailable'
              : 'connected',
    serverAvailable: hubSnapshot !== null,
    websocketReady:
      mpStatus === 'connected' ||
      mpStatus === 'queued' ||
      mpStatus === 'waiting_room' ||
      mpStatus === 'in_match' ||
      mpStatus === 'spectating',
    latencyMs: null,
    lastHeartbeatAt: null,
    reconnectAttempts: 0,
    activeRoomCode: mpRoomCode,
    queuedMode: mpStatus === 'queued' ? 'casual' : null,
    isSpectating: mpStatus === 'spectating',
    syncStatus: 'idle',
    lastSyncAt: null,
    detail: mpError ?? mpDetail ?? '',
  };

  const myCompetitive = hubSnapshot?.myCompetitive ?? null;
  const activeSeason = hubSnapshot?.activeSeason ?? null;

  const hubTabs: Array<{
    id: MultiplayerHubTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'arena', label: 'Arena & Rooms', icon: Globe2 },
    { id: 'friends', label: 'Friends', icon: Users, badge: socialAttentionCount || undefined },
    { id: 'rankings', label: 'Rankings & Season', icon: Shield },
    {
      id: 'tournaments',
      label: 'Tournaments',
      icon: Trophy,
      badge: hubSnapshot?.upcomingTournamentsCount || undefined,
    },
    { id: 'ai_practice', label: 'AI Practice', icon: Bot },
    { id: 'history', label: 'Match History', icon: History },
  ];

  const handleQuickMatch = () => {
    // Quick Match prefers the queue with waiting players, falling back to casual
    const rankedWaiting = hubSnapshot?.queueStats.queuedRanked ?? 0;
    const casualWaiting = hubSnapshot?.queueStats.queuedCasual ?? 0;
    if (rankedWaiting > 0 && casualWaiting === 0 && currentUser) {
      onJoinQueue('ranked');
    } else {
      onJoinQueue('casual');
    }
  };

  return (
    <div className="space-y-4">
      {/* Hub Header + Competitive Summary Strip */}
      <EquestriaScreenBanner
        eyebrow="Canterlot Grand Arena · Harmony Cup"
        title="Online Multiplayer Arena & Hub"
        subtitle="Compete in Casual or Ranked ELO matchmaking, host Custom Rooms, spectate live duels, enter Harmony Cup tournaments, or practice vs AI."
        variant="hero"
        compact
        rightSlot={
          <>
            {onOpenShareModal && (
              <button
                type="button"
                onClick={() => onOpenShareModal(mpRoomCode ? 'room' : 'game')}
                className="flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/45 bg-amber-400/18 px-3.5 text-xs font-bold text-amber-100 transition hover:bg-amber-400/28"
              >
                <Share2 className="h-3.5 w-3.5 text-amber-300" />
                <span>Share with a Friend</span>
              </button>
            )}
            {myCompetitive && (
              <button
                type="button"
                onClick={() => setActiveTab('rankings')}
                className="equestria-inset flex items-center gap-2 rounded-xl border-amber-300/35 px-3 py-1.5 text-xs hover:bg-white/10"
              >
                <Award className="h-4 w-4 text-amber-300" />
                <span className="font-bold text-amber-200">{myCompetitive.rankTier.name}</span>
                <span className="font-mono-num text-amber-50">{myCompetitive.currentElo} ELO</span>
                {activeSeason && (
                  <span className="hidden text-[10px] text-violet-300/75 sm:inline">
                    · {activeSeason.name}
                  </span>
                )}
              </button>
            )}
            {currentUser && (
              <div className="equestria-inset flex items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] text-violet-100">
                <span className={`h-2 w-2 rounded-full ${getPresenceDotClass(myPresence.status)}`} />
                <span>{myPresence.activityLabel}</span>
              </div>
            )}
          </>
        }
      />

      {/* Live Connection Status & Multiplayer Diagnostics Bar */}
      <ConnectionDiagnosticsPanel
        diagnostics={effectiveDiagnostics}
        activeRoom={activeCustomRoom}
        currentUserDisplayName={currentUser?.displayName ?? null}
        onRetryReconnect={() => {
          if (onRetryReconnect) {
            onRetryReconnect();
          } else {
            void refreshHub();
          }
        }}
      />

      {/* Primary 6-Tab Navigation + Active Deck Selector */}
      <div className="equestria-panel flex flex-col gap-3 rounded-2xl p-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Multiplayer Hub Sections">
          {hubTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  active
                    ? 'equestria-gold-btn'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tab.badge && tab.badge > 0 ? (
                  <span
                    className={`ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded px-1 font-mono-num text-[10px] font-bold ${
                      active ? 'bg-slate-950/25 text-slate-950' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Active Deck Switcher */}
        <div className="flex items-center gap-2 border-t border-white/10 pt-2 sm:border-t-0 sm:pt-0">
          <Layers className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <label htmlFor="hub-active-deck" className="text-[11px] font-semibold text-slate-400">
            Deck:
          </label>
          {onSelectActiveDeck && save.decks.length > 1 ? (
            <select
              id="hub-active-deck"
              value={activeDeck.id}
              onChange={(e) => onSelectActiveDeck(e.target.value)}
              className="min-h-[34px] max-w-[180px] rounded-lg border border-white/15 bg-slate-950 px-2.5 text-xs font-semibold text-white"
            >
              {save.decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-xs font-bold text-white max-w-[160px]">{activeDeck.name}</span>
          )}
        </div>
      </div>

      {deckIssues.length > 0 && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          Your active deck “{activeDeck.name}” has legality errors ({deckIssues[0].message}). Fix it in the Deck Builder before entering Online PvP or Tournaments.
        </div>
      )}

      {/* TAB 1: ARENA, MATCHMAKING, CUSTOM ROOMS & SPECTATOR BROWSER */}
      {activeTab === 'arena' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
          <div className="min-w-0 space-y-5">
            {/* Authoritative Matchmaking & Quick Link Section */}
            <section className="rounded-2xl border border-sky-400/25 bg-[#171436] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Globe2 className="h-5 w-5 text-sky-400" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Matchmaking &amp; Friend Arena
                    </h2>
                    <div className="text-xs text-slate-300 font-mono-num">
                      Status: <span className="font-semibold text-amber-300">{mpStatus}</span>
                      {mpDetail ? ` · ${mpDetail}` : ''}
                      {hubSnapshot
                        ? ` · Online: ${hubSnapshot.queueStats.onlinePlayers} · Rooms: ${hubSnapshot.queueStats.activePublicRooms} · Live Matches: ${hubSnapshot.queueStats.activeMatches}`
                        : ''}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ChatToggleButton
                    label="Lobby Chat"
                    isOpen={lobbyChatOpen}
                    unreadCount={lobbyUnreadCount}
                    onClick={onToggleLobbyChat}
                  />
                  <button
                    type="button"
                    onClick={() => void refreshHub()}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs text-slate-200 hover:bg-white/10"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${hubRefreshing ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  {onReportConnectionIssue && (
                    <button
                      type="button"
                      onClick={onReportConnectionIssue}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs text-slate-200 hover:bg-white/10"
                    >
                      <Wifi className="h-3.5 w-3.5 text-sky-300" />
                      <span className="hidden sm:inline">Report Issue</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                className={
                  lobbyChatOpen ? 'grid gap-4 xl:grid-cols-[1fr_20rem] xl:items-start' : 'space-y-4'
                }
              >
                <div className="space-y-4 min-w-0">
                  {mpError && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      <span>{mpError}</span>
                      {onReportConnectionIssue && (
                        <button
                          type="button"
                          onClick={onReportConnectionIssue}
                          className="shrink-0 font-semibold text-amber-200 underline hover:text-white"
                        >
                          Report Connection Issue
                        </button>
                      )}
                    </div>
                  )}

                  {/* Active Queue Status Banner */}
                  {mpStatus === 'queued' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/45 bg-sky-950/35 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                          <Clock className="h-4 w-4 animate-pulse" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">
                            Searching for Opponent…{' '}
                            <span className="font-mono-num text-sky-300">
                              {Math.floor(queueElapsedSec / 60)}:
                              {String(queueElapsedSec % 60).padStart(2, '0')}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300">
                            {mpDetail || 'Matching using server-authoritative queue…'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => (onLeaveQueue ? onLeaveQueue() : onDisconnectMp())}
                        className="min-h-[38px] rounded-xl border border-rose-400/45 bg-rose-500/15 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        Cancel Search
                      </button>
                    </div>
                  )}

                  {/* Pending URL Room Invite Banner (/multiplayer/join/ROOM_ID?invite=TOKEN or ?room=CODE) */}
                  {pendingInviteCode && mpRoomCode !== pendingInviteCode && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        inviteValidation && !inviteValidation.valid
                          ? 'border-rose-400/45 bg-rose-950/35'
                          : 'border-emerald-400/45 bg-emerald-950/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <Link2
                            className={`h-5 w-5 shrink-0 ${
                              inviteValidation && !inviteValidation.valid ? 'text-rose-300' : 'text-emerald-300'
                            }`}
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
                              <span>
                                {inviteRoomInfo?.roomName
                                  ? inviteRoomInfo.roomName
                                  : pendingInviteFrom
                                    ? `${pendingInviteFrom}'s Match Invite`
                                    : 'Private Match Invite'}{' '}
                                · Room{' '}
                                <span className="font-mono-num text-emerald-300">{pendingInviteCode}</span>
                              </span>
                              {inviteRoomInfo?.hasPassword && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                                  <Lock className="h-3 w-3" /> Password Protected
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-200 mt-0.5">
                              {checkingInvite
                                ? 'Validating invitation link with server...'
                                : inviteValidation && !inviteValidation.valid
                                  ? inviteValidation.message
                                  : inviteRoomInfo?.inProgress && inviteRoomInfo?.allowSpectators
                                    ? `Match already underway (${inviteRoomInfo.spectatorCount ?? 0} watching). You can watch live in Spectator Mode!`
                                    : inviteRoomInfo?.exists
                                      ? `Hosted by ${inviteRoomInfo.hostName ?? pendingInviteFrom ?? 'your friend'}${
                                          inviteRoomInfo.hostConnected === false
                                            ? ' (Host temporarily away — room is active and ready to join)'
                                            : ''
                                        } · Active deck: “${activeDeck.name}”.`
                                      : `Ready to join Room ${pendingInviteCode} with your active deck (“${activeDeck.name}”).`}
                            </div>
                          </div>
                        </div>
                        {onClearPendingInvite && (
                          <button
                            type="button"
                            onClick={onClearPendingInvite}
                            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                            aria-label="Dismiss invite"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      {inviteRoomInfo?.hasPassword &&
                        (!inviteValidation || inviteValidation.valid) &&
                        !inviteRoomInfo.full &&
                        inviteRoomInfo.exists && (
                          <div className="max-w-sm">
                            <input
                              type="password"
                              maxLength={40}
                              value={invitePassword}
                              onChange={(e) => setInvitePassword(e.target.value)}
                              placeholder="Enter room password from your friend..."
                              aria-label="Room password"
                              className="min-h-[42px] w-full rounded-xl border border-amber-400/40 bg-slate-950/90 px-3 text-xs text-white placeholder:text-slate-400"
                            />
                          </div>
                        )}

                      <div className="flex flex-wrap items-center gap-2">
                        {inviteRoomInfo?.inProgress && inviteRoomInfo?.allowSpectators && onSpectateMatch ? (
                          <button
                            type="button"
                            onClick={() => onSpectateMatch(pendingInviteCode)}
                            className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950 hover:bg-sky-400"
                          >
                            <Eye className="h-4 w-4" />
                            <span>Watch Live Match (Spectate)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              checkingInvite ||
                              deckIssues.length > 0 ||
                              Boolean(inviteValidation && !inviteValidation.valid) ||
                              Boolean(inviteRoomInfo && (!inviteRoomInfo.exists || inviteRoomInfo.full)) ||
                              Boolean(inviteRoomInfo?.hasPassword && !invitePassword.trim())
                            }
                            onClick={() => {
                              if (inviteRoomInfo?.hasPassword && onJoinCustomRoom) {
                                onJoinCustomRoom(pendingInviteCode, invitePassword.trim(), pendingInviteToken);
                              } else {
                                onJoinRoom(pendingInviteCode, pendingInviteToken);
                              }
                            }}
                            className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                          >
                            <Users className="h-4 w-4" />
                            <span>
                              {inviteRoomInfo?.hostName
                                ? `Join ${inviteRoomInfo.hostName}'s Match`
                                : `Join Friend's Match (${pendingInviteCode})`}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void checkInviteRoom(pendingInviteCode, pendingInviteToken)}
                          className="flex min-h-[46px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-white/15 bg-slate-950/60 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${checkingInvite ? 'animate-spin' : ''}`} />
                          <span>Verify Invite</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Preserved Direct Friend Link Waiting Room Banner (for legacy quick Friend Link rooms) */}
                  {mpRoomCode && mpStatus === 'waiting_room' && !activeCustomRoom && (
                    <div className="rounded-xl border border-amber-400/45 bg-amber-950/30 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-amber-200">
                            Private Room Created — Waiting for Friend
                          </div>
                          <div className="mt-0.5 text-xs text-slate-300">
                            Send this invite link to a friend. Opening the link brings them straight into this match.
                          </div>
                        </div>
                        <div className="rounded-lg border border-amber-400/40 bg-slate-950/80 px-3 py-1.5 text-right">
                          <div className="text-[10px] uppercase tracking-wider text-amber-300">Room Code</div>
                          <div className="font-mono-num text-base font-bold tracking-widest text-white">
                            {mpRoomCode}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          readOnly
                          value={inviteUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          onClick={(e) => e.currentTarget.select()}
                          aria-label="Shareable friend invite link"
                          className="min-h-[44px] w-full flex-1 rounded-xl border border-white/15 bg-slate-950/90 px-3 font-mono-num text-xs text-amber-100 select-all"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void copyText(inviteUrl, 'link')}
                            className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-4 text-xs font-bold transition ${
                              copiedFeedback === 'link'
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            }`}
                          >
                            {copiedFeedback === 'link' ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                            <span>{copiedFeedback === 'link' ? 'Link Copied!' : 'Copy Invite Link'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void copyText(mpRoomCode, 'code')}
                            className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition ${
                              copiedFeedback === 'code'
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                : 'border-white/20 bg-white/5 text-white hover:bg-white/10'
                            }`}
                          >
                            {copiedFeedback === 'code' ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedFeedback === 'code' ? 'Code Copied' : 'Copy Code'}</span>
                          </button>

                          {canNativeShare && (
                            <button
                              type="button"
                              onClick={() => void shareInviteLink(inviteUrl, mpRoomCode)}
                              className="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-sky-400/40 bg-sky-500/20 px-3.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                              <span>Share</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isAiStudioDevPreview && sharedAppOrigin && (
                        <div className="rounded-xl border border-rose-400/45 bg-rose-950/45 p-3 text-xs text-rose-100 space-y-2">
                          <div className="font-bold text-rose-200">
                            Private Developer Preview (`ais-dev-`) Detected
                          </div>
                          <p className="text-rose-100/90 leading-relaxed">
                            Google AI Studio `ais-dev-` links require your Google developer login, so friends opening that URL will be blocked from loading in. Click <span className="font-semibold text-white">Share</span> in AI Studio to publish the app, open the public <span className="font-semibold text-white">Shared App URL</span> below in your browser, and create your friend invite link there so both of you connect to the same live server.
                          </p>
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <input
                              type="text"
                              readOnly
                              value={sharedAppOrigin}
                              onFocus={(e) => e.currentTarget.select()}
                              onClick={(e) => e.currentTarget.select()}
                              aria-label="Shared App URL"
                              className="min-h-[40px] w-full flex-1 rounded-lg border border-rose-300/30 bg-slate-950/90 px-3 font-mono-num text-[11px] text-rose-100 select-all"
                            />
                            <button
                              type="button"
                              onClick={() => void copyText(sharedAppOrigin, 'shared')}
                              className="flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-rose-300/40 bg-rose-500/20 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
                            >
                              {copiedFeedback === 'shared' ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {copiedFeedback === 'shared' ? 'Shared URL Copied' : 'Copy Shared URL'}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                      {currentUser && invitableOnlineFriends.length > 0 && (
                        <div className="rounded-xl border border-white/10 bg-slate-950/75 p-2.5 space-y-2">
                          <div className="text-[11px] font-semibold text-amber-200">
                            Invite an Online Friend Directly Into Room {mpRoomCode}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {invitableOnlineFriends.slice(0, 6).map((f) => {
                              const alreadyInvited = outgoingInvites.some(
                                (inv) => inv.toUserId === f.profile.userId && inv.status === 'pending'
                              );
                              return (
                                <button
                                  key={f.profile.userId}
                                  type="button"
                                  disabled={alreadyInvited || deckIssues.length > 0}
                                  onClick={() => void onSendMatchInvite(f.profile.userId, mpRoomCode)}
                                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-50"
                                >
                                  <Send className="h-3 w-3" />
                                  <span>
                                    {alreadyInvited
                                      ? `Invited ${f.profile.displayName}`
                                      : f.profile.displayName}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Queue & Quick Action Buttons */}
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <button
                      type="button"
                      disabled={deckIssues.length > 0 || mpStatus === 'queued' || mpStatus === 'connecting'}
                      onClick={handleQuickMatch}
                      className="flex min-h-[54px] flex-col items-center justify-center rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-3 py-2 text-slate-950 hover:brightness-110 disabled:opacity-40"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <Zap className="h-4 w-4 shrink-0" />
                        <span>Quick Match</span>
                      </span>
                      <span className="text-[10px] font-semibold opacity-80">Fastest Open Queue</span>
                    </button>

                    <button
                      type="button"
                      disabled={deckIssues.length > 0 || mpStatus === 'queued' || mpStatus === 'connecting'}
                      onClick={() => onJoinQueue('casual')}
                      className="flex min-h-[54px] flex-col items-center justify-center rounded-xl bg-sky-500 px-3 py-2 text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <Users className="h-4 w-4 shrink-0" />
                        <span>Casual Queue</span>
                      </span>
                      <span className="font-mono-num text-[10px] font-semibold opacity-80">
                        {hubSnapshot?.queueStats.queuedCasual ?? 0} searching · Unranked
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={deckIssues.length > 0 || mpStatus === 'queued' || mpStatus === 'connecting'}
                      onClick={() => onJoinQueue('ranked')}
                      className="flex min-h-[54px] flex-col items-center justify-center rounded-xl bg-amber-500 px-3 py-2 text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <Shield className="h-4 w-4 shrink-0" />
                        <span>Ranked ELO Queue</span>
                      </span>
                      <span className="font-mono-num text-[10px] font-semibold opacity-80">
                        {hubSnapshot?.queueStats.queuedRanked ?? 0} searching ·{' '}
                        {currentUser ? 'Affects ELO' : 'Sign in for ELO'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={deckIssues.length > 0 || mpStatus === 'connecting' || mpStatus === 'waiting_room'}
                      onClick={onCreateRoom}
                      className="flex min-h-[54px] flex-col items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-white hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                        <KeyRound className="h-4 w-4 shrink-0 text-amber-300" />
                        <span>{mpStatus === 'connecting' ? 'Creating...' : 'Create Private Match'}</span>
                      </span>
                      <span className="text-[10px] text-slate-200">Generate Invite Link &amp; Lobby</span>
                    </button>
                  </div>

                  {/* Direct Code Join + Leave Action */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-1 min-w-[220px] gap-2">
                      <input
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="Enter 6-character Room Code…"
                        maxLength={8}
                        className="min-h-[42px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 font-mono-num text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={deckIssues.length > 0 || mpStatus === 'connecting' || !joinCode.trim()}
                        onClick={() => onJoinRoom(joinCode.trim())}
                        className="min-h-[42px] shrink-0 whitespace-nowrap rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                      >
                        Join Room
                      </button>
                    </div>
                    {(mpStatus === 'connecting' ||
                      mpStatus === 'queued' ||
                      mpStatus === 'waiting_room') && (
                      <button
                        type="button"
                        onClick={onDisconnectMp}
                        className="min-h-[42px] rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                      >
                        Leave Queue / Close Room
                      </button>
                    )}
                  </div>
                </div>

                {lobbyChatOpen && (
                  <MultiplayerChatBox
                    variant="lobby"
                    channelType="lobby"
                    title="Lobby Chat"
                    subtitle="Online multiplayer waiting hub"
                    currentUser={currentUser}
                    myAvatar={save.avatar}
                    messages={lobbyMessages}
                    blockedUsers={blockedUsers}
                    isOpen={lobbyChatOpen}
                    chatError={chatError}
                    chatConnected={
                      mpStatus !== 'disconnected' &&
                      mpStatus !== 'error' &&
                      mpStatus !== 'server_unavailable'
                    }
                    onClose={onCloseLobbyChat}
                    onSendMessage={onSendLobbyChat}
                    onBlockUser={onBlockChatUser}
                    onUnblockUser={onUnblockChatUser}
                    onReportMessage={onReportChatMessage}
                    onOpenAuth={onOpenAuth}
                    onClearError={onClearChatError}
                    onViewProfile={(userId) => onViewProfile(userId)}
                  />
                )}
              </div>
            </section>

            {/* Custom Rooms Lobby, Public/Invited Room Browser & Live Spectate Browser */}
            <CustomRoomPanel
              activeRoom={activeCustomRoom}
              myPlayerId={mpPlayerId}
              myUserId={currentUser?.id}
              hasLegalDeck={deckIssues.length === 0}
              decks={save.decks}
              activeDeckId={activeDeck.id}
              onSelectActiveDeck={onSelectActiveDeck}
              publicRooms={hubSnapshot?.publicRooms ?? []}
              invitedRooms={hubSnapshot?.invitedRooms ?? []}
              liveMatches={hubSnapshot?.liveMatches ?? []}
              friends={friends}
              onCreateCustomRoom={(params) => {
                if (onCreateCustomRoom) {
                  onCreateCustomRoom(params);
                } else {
                  onCreateRoom();
                }
              }}
              onJoinCustomRoom={(roomCode, password) => {
                if (onJoinCustomRoom) {
                  onJoinCustomRoom(roomCode, password);
                } else {
                  onJoinRoom(roomCode);
                }
              }}
              onUpdateRoomSettings={(params) => onUpdateRoomSettings?.(params)}
              onSetReady={(ready) => onSetRoomReady?.(ready)}
              onStartRoomMatch={() => onStartRoomMatch?.()}
              onKickGuest={() => onKickRoomPlayer?.()}
              onLeaveRoom={onDisconnectMp}
              onInviteFriendToRoom={(friendUserId, roomCode) =>
                onSendMatchInvite(friendUserId, roomCode)
              }
              onSpectateMatch={(roomCode) => onSpectateMatch?.(roomCode)}
              onRefresh={() => void refreshHub()}
            />
          </div>

          {/* Persistent Desktop Friends & Invitations Sidebar on Arena Tab */}
          <aside className="hidden lg:block lg:sticky lg:top-4">
            <SocialFriendsPanel
              currentUser={currentUser}
              friends={friends}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              incomingInvites={incomingInvites}
              outgoingInvites={outgoingInvites}
              blockedUsers={blockedUsers}
              myPresence={myPresence}
              hasLegalActiveDeck={deckIssues.length === 0}
              onSearchPlayers={onSearchPlayers}
              onViewProfile={onViewProfile}
              onSendFriendRequest={onSendFriendRequest}
              onRespondFriendRequest={onRespondFriendRequest}
              onRemoveFriend={onRemoveFriend}
              onToggleFavoriteFriend={onToggleFavoriteFriend}
              onSendMatchInvite={(uid) => onSendMatchInvite(uid, mpRoomCode ?? undefined)}
              onRespondMatchInvite={onRespondMatchInvite}
              onUnblockUser={onUnblockChatUser}
              onOpenAuth={onOpenAuth}
            />
          </aside>
        </div>
      )}

      {/* TAB 2: DEDICATED FRIENDS & SOCIAL HUB */}
      {activeTab === 'friends' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <SocialFriendsPanel
            currentUser={currentUser}
            friends={friends}
            incomingRequests={incomingRequests}
            outgoingRequests={outgoingRequests}
            incomingInvites={incomingInvites}
            outgoingInvites={outgoingInvites}
            blockedUsers={blockedUsers}
            myPresence={myPresence}
            hasLegalActiveDeck={deckIssues.length === 0}
            onSearchPlayers={onSearchPlayers}
            onViewProfile={onViewProfile}
            onSendFriendRequest={onSendFriendRequest}
            onRespondFriendRequest={onRespondFriendRequest}
            onRemoveFriend={onRemoveFriend}
            onToggleFavoriteFriend={onToggleFavoriteFriend}
            onSendMatchInvite={(uid) => onSendMatchInvite(uid, mpRoomCode ?? undefined)}
            onRespondMatchInvite={onRespondMatchInvite}
            onUnblockUser={onUnblockChatUser}
            onOpenAuth={onOpenAuth}
          />
          <MultiplayerChatBox
            variant="lobby"
            channelType="lobby"
            title="Lobby Chat"
            subtitle="Live community chat"
            currentUser={currentUser}
            myAvatar={save.avatar}
            messages={lobbyMessages}
            blockedUsers={blockedUsers}
            isOpen={true}
            chatError={chatError}
            chatConnected={
              mpStatus !== 'disconnected' &&
              mpStatus !== 'error' &&
              mpStatus !== 'server_unavailable'
            }
            onClose={() => setActiveTab('arena')}
            onSendMessage={onSendLobbyChat}
            onBlockUser={onBlockChatUser}
            onUnblockUser={onUnblockChatUser}
            onReportMessage={onReportChatMessage}
            onOpenAuth={onOpenAuth}
            onClearError={onClearChatError}
            onViewProfile={(userId) => onViewProfile(userId)}
          />
        </div>
      )}

      {/* TAB 3: RANKED ELO & COMPETITIVE SEASONS */}
      {activeTab === 'rankings' && (
        <RankingsSeasonPanel
          currentUserId={currentUser?.id}
          myCompetitive={myCompetitive}
          onViewProfile={(userId) => onViewProfile(userId)}
        />
      )}

      {/* TAB 4: LOCAL HARMONY CUP & ONLINE TOURNAMENTS */}
      {activeTab === 'tournaments' && (
        <TournamentsHubPanel
          currentUserId={currentUser?.id}
          isSignedIn={Boolean(currentUser)}
          hasLegalDeck={deckIssues.length === 0}
          localCupBracket={bracket}
          canClaimLocalCupPrize={allRoundsWon}
          isClaimingLocalCupPrize={isClaimingTournament}
          onStartLocalCupRound={(npcId, difficulty) =>
            onStartAIDuel(npcId, difficulty as AIDifficulty, 'tournament')
          }
          onClaimLocalCupPrize={() => onClaimTournamentPrize(winningMatchIds)}
          onJoinTournamentRoom={(roomCode) => {
            setActiveTab('arena');
            onJoinRoom(roomCode);
          }}
          onOpenAuth={onOpenAuth}
          onViewProfile={(userId) => onViewProfile(userId)}
        />
      )}

      {/* TAB 5: AI PRACTICE BATTLES, TUTORIAL & MATCH SIMULATOR */}
      {activeTab === 'ai_practice' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-base font-bold text-white">
                  <Bot className="h-5 w-5 text-sky-400" />
                  <span>AI Practice Battles</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-300">
                  Sharpen your Kayou TCG strategy against any Equestrian duelist at your chosen difficulty. Zero Ranked ELO impact.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">AI Difficulty:</span>
                <button
                  type="button"
                  onClick={() => setAiDifficultyOverride('npc_default')}
                  className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                    aiDifficultyOverride === 'npc_default'
                      ? 'bg-sky-500 text-slate-950'
                      : 'border border-white/10 bg-white/5 text-slate-300 hover:text-white'
                  }`}
                >
                  NPC Default
                </button>
                {AI_DIFFICULTIES.map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setAiDifficultyOverride(diff)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                      aiDifficultyOverride === diff
                        ? 'bg-amber-500 text-slate-950'
                        : 'border border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>

            {/* Preserved Beginner Tutorial Mode */}
            <button
              type="button"
              disabled={deckIssues.length > 0}
              onClick={() => onStartAIDuel('spike', 'Beginner', 'tutorial')}
              className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-left transition hover:bg-amber-500/25 disabled:opacity-40"
            >
              <div className="flex min-w-0 items-center gap-3">
                <GraduationCap className="h-5 w-5 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-amber-200">
                    Beginner Tutorial Mode (vs Spike)
                  </div>
                  <div className="truncate text-[11px] text-slate-300">
                    Guided playmat tour, Harmony, Contact clashes &amp; Rules reference
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950">
                <Play className="h-3.5 w-3.5" /> Start
              </span>
            </button>

            {/* All 24 NPC Sparring Partners */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {EQUESTRIA_NPCS.map((npc) => {
                const chosenDiff: AIDifficulty =
                  aiDifficultyOverride === 'npc_default' ? npc.aiDifficulty : aiDifficultyOverride;
                return (
                  <button
                    key={npc.id}
                    type="button"
                    disabled={deckIssues.length > 0}
                    onClick={() => onStartAIDuel(npc.id, chosenDiff, 'casual_ai')}
                    className="flex min-h-[60px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-3.5 py-2.5 text-left transition hover:border-amber-400 disabled:opacity-40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <NpcPortrait npc={npc} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{npc.name}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {chosenDiff} · {npc.aiPersonality}
                        </div>
                      </div>
                    </div>
                    <Swords className="h-4 w-4 shrink-0 text-amber-300" />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Preserved Live Automated Match Simulator */}
          <section className="rounded-2xl border border-white/10 bg-[#171436] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>Live Kayou TCG AI Match Simulator</span>
            </div>
            <p className="text-xs text-slate-300">
              Executes real full-rules headless matches between two legal 70-card Kayou decks right now to validate balance, win rates, and average turn counts.
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <select
                value={simDeckA}
                onChange={(e) => setSimDeckA(e.target.value)}
                className="min-h-[42px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
              >
                {STARTER_DECK_SPECS.map((s) => (
                  <option key={s.id} value={s.id}>
                    Deck A: {s.name}
                  </option>
                ))}
              </select>
              <select
                value={simDeckB}
                onChange={(e) => setSimDeckB(e.target.value)}
                className="min-h-[42px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
              >
                {STARTER_DECK_SPECS.map((s) => (
                  <option key={s.id} value={s.id}>
                    Deck B: {s.name}
                  </option>
                ))}
              </select>
              <select
                value={simMatches}
                onChange={(e) => setSimMatches(Number(e.target.value))}
                className="min-h-[42px] rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white"
              >
                <option value={6}>Run 6 Live Matches</option>
                <option value={10}>Run 10 Live Matches</option>
                <option value={20}>Run 20 Live Matches</option>
              </select>
              <button
                type="button"
                onClick={runSim}
                className="min-h-[42px] rounded-xl bg-amber-500 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                Run Simulation
              </button>
            </div>

            {simResult && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-emerald-400/25 bg-slate-950/75 p-3 text-center font-mono-num text-xs sm:grid-cols-5">
                <div>
                  <div className="text-base font-bold text-white">{simResult.matchesPlayed}</div>
                  <div className="text-[10px] text-slate-400">Matches Executed</div>
                </div>
                <div>
                  <div className="text-base font-bold text-amber-300">{simResult.p0Wins}</div>
                  <div className="text-[10px] text-slate-400">Deck A Wins</div>
                </div>
                <div>
                  <div className="text-base font-bold text-sky-300">{simResult.p1Wins}</div>
                  <div className="text-[10px] text-slate-400">Deck B Wins</div>
                </div>
                <div>
                  <div className="text-base font-bold text-white">{simResult.avgTurns}</div>
                  <div className="text-[10px] text-slate-400">Avg Turns</div>
                </div>
                <div>
                  <div className="text-base font-bold text-emerald-300">{simResult.errors}</div>
                  <div className="text-[10px] text-slate-400">Engine Errors</div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 6: VERIFIED MATCH HISTORY */}
      {activeTab === 'history' && (
        <MatchHistoryPanel
          currentUserId={currentUser?.id}
          onViewProfile={(userId) => onViewProfile(userId)}
          onInviteRematch={
            currentUser
              ? (opponentUserId) => onSendMatchInvite(opponentUserId, mpRoomCode ?? undefined)
              : undefined
          }
        />
      )}
    </div>
  );
};
