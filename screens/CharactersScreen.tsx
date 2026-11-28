import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  Gift,
  Heart,
  Lock,
  MessageCircle,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getEstimatedServerNowMs, type AuthUser } from '../auth/authClient';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { NpcPortrait } from '../components/NpcPortrait';
import { SocialFriendsPanel } from '../components/SocialFriendsPanel';
import { QUESTS } from '../data/campaign/storyCampaign';
import { cardDB } from '../data/cards/cardDatabase';
import { EQUESTRIA_NPCS } from '../data/characters/npcs';
import { EQUESTRIA_LOCATIONS } from '../data/locations/equestriaLocations';
import {
  getDailyNpcInteractionRewardId,
  getNpcDailyInteractionStatus,
} from '../game/dailyTaskManager';
import {
  DAILY_NPC_REWARD_BITS,
  DAILY_NPC_REWARD_FRIENDSHIP,
  DAILY_NPC_REWARD_XP,
  getContextualNpcDialogue,
  getDialogueChoiceRewardId,
  getFriendshipRankInfo,
  getQuestStatus,
  hasClaimedDialogueChoice,
  isNpcApproachableOnMap,
  isNpcUnlockedAsFriend,
} from '../game/progressionManager';
import { CardImageOverride, KayouCard } from '../types/card';
import type { BlockedChatUser } from '../types/chat';
import { DialogueChoice, LocationId, NpcCharacter, PlayerFriend, PlayerSaveState } from '../types/rpg';
import type {
  FriendEntry,
  FriendRequestEntry,
  MatchInviteRecord,
  PlayerPresenceInfo,
  PublicPlayerProfile,
} from '../types/social';

interface CharactersScreenProps {
  save: PlayerSaveState;
  customImages?: Record<string, CardImageOverride>;
  initialNpcId?: string | null;
  initialSection?: 'equestria' | 'players';
  onClearInitialNpc?: () => void;
  onApplyDialogueChoice: (npcId: string, fromNodeId: string, choice: DialogueChoice, rewardBits?: number) => void;
  onDailyNpcInteract?: (npcId: string, topicId?: string) => void;
  onClaimQuest?: (questId: string) => void;
  isRewardPending?: (rewardKey: string) => boolean;
  onSetCompanion: (npcId: string | null) => void;
  onChallengeNpc: (npcId: string) => void;
  onGoToExploreLocation?: (locationId: LocationId) => void;
  onGoToQuest?: (questId: string) => void;
  onInspectCard?: (card: KayouCard) => void;
  onAddPlayerFriend: (friend: Omit<PlayerFriend, 'id' | 'addedAt'>) => void;
  onRemovePlayerFriend: (friendId: string) => void;
  onInviteFriendToMatch?: (friend: PlayerFriend) => void;
  onOpenOnlineSocial?: () => void;
  currentUser?: AuthUser | null;
  friends?: FriendEntry[];
  incomingRequests?: FriendRequestEntry[];
  outgoingRequests?: FriendRequestEntry[];
  incomingInvites?: MatchInviteRecord[];
  outgoingInvites?: MatchInviteRecord[];
  blockedUsers?: BlockedChatUser[];
  myPresence?: PlayerPresenceInfo;
  hasLegalActiveDeck?: boolean;
  unreadNotificationsCount?: number;
  onSearchPlayers?: (query: string) => Promise<{ ok: boolean; players?: PublicPlayerProfile[]; error?: string }>;
  onViewProfile?: (userId: string, initialProfile?: PublicPlayerProfile) => void;
  onSendFriendRequest?: (userId: string) => Promise<boolean>;
  onRespondFriendRequest?: (requestId: string, action: 'accept' | 'decline' | 'cancel') => Promise<boolean>;
  onRemoveFriend?: (userId: string) => Promise<boolean>;
  onSendMatchInvite?: (userId: string) => Promise<boolean>;
  onRespondMatchInvite?: (inviteId: string, action: 'accept' | 'decline' | 'cancel') => Promise<boolean>;
  onUnblockUser?: (userId: string) => Promise<void>;
  onOpenNotifications?: () => void;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

export const CharactersScreen: React.FC<CharactersScreenProps> = ({
  save,
  customImages = {},
  initialNpcId,
  initialSection,
  onClearInitialNpc,
  onApplyDialogueChoice,
  onDailyNpcInteract,
  onClaimQuest,
  isRewardPending,
  onSetCompanion,
  onChallengeNpc,
  onGoToExploreLocation,
  onGoToQuest,
  onInspectCard,
  onAddPlayerFriend,
  onRemovePlayerFriend,
  onInviteFriendToMatch,
  onOpenOnlineSocial,
  currentUser = null,
  friends = [],
  incomingRequests = [],
  outgoingRequests = [],
  incomingInvites = [],
  outgoingInvites = [],
  blockedUsers = [],
  myPresence = { status: 'offline', activityLabel: 'Offline', updatedAt: 0 },
  hasLegalActiveDeck = true,
  unreadNotificationsCount = 0,
  onSearchPlayers,
  onViewProfile,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onSendMatchInvite,
  onRespondMatchInvite,
  onUnblockUser,
  onOpenNotifications,
  onOpenAuth,
}) => {
  const [sectionTab, setSectionTab] = useState<'equestria' | 'players'>(initialSection ?? 'equestria');
  const [talkingNpcId, setTalkingNpcId] = useState<string | null>(initialNpcId ?? null);
  const [nodeId, setNodeId] = useState<string>('root');
  const [rewardMessage, setRewardMessage] = useState<string>('');
  const [dailyReplyShown, setDailyReplyShown] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => getEstimatedServerNowMs());
  const [filterMode, setFilterMode] = useState<'all' | 'unlocked' | 'locked'>('all');

  // Player Friends form state
  const [friendNameInput, setFriendNameInput] = useState('');
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [friendNoteInput, setFriendNoteInput] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(getEstimatedServerNowMs()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (initialNpcId) {
      setSectionTab('equestria');
      setTalkingNpcId(initialNpcId);
      setNodeId('root');
      setRewardMessage('');
      setDailyReplyShown(null);
    }
  }, [initialNpcId]);

  useEffect(() => {
    if (initialSection) {
      setSectionTab(initialSection);
    }
  }, [initialSection]);

  const playerAttentionCount = incomingRequests.length + incomingInvites.length + unreadNotificationsCount;

  const talkingNpc: NpcCharacter | undefined = talkingNpcId
    ? EQUESTRIA_NPCS.find((n) => n.id === talkingNpcId && isNpcApproachableOnMap(n, save))
    : undefined;

  const openDialogue = (npcId: string) => {
    const npc = EQUESTRIA_NPCS.find((n) => n.id === npcId);
    if (!npc || !isNpcApproachableOnMap(npc, save)) return;
    setTalkingNpcId(npcId);
    setNodeId('root');
    setRewardMessage('');
    setDailyReplyShown(null);
  };

  const closeDialogue = () => {
    setTalkingNpcId(null);
    setDailyReplyShown(null);
    onClearInitialNpc?.();
  };

  const currentNode = talkingNpc ? talkingNpc.dialogueTree[nodeId] ?? talkingNpc.dialogueTree.root : null;
  const contextualDialogue = useMemo(
    () => (talkingNpc ? getContextualNpcDialogue(talkingNpc, save, nowMs) : null),
    [talkingNpc, save, nowMs]
  );

  const hasPendingTalkQuestForTalkingNpc = useMemo(() => {
    if (!talkingNpc) return false;
    return QUESTS.some((q) => {
      const st = getQuestStatus(q, save);
      if (st !== 'active' && st !== 'available') return false;
      return q.objectives.some(
        (obj) =>
          obj.kind === 'talk_npc' &&
          (obj.targetId === talkingNpc.id || obj.targetId === 'any') &&
          (save.questProgress[q.id]?.[obj.id] ?? 0) < obj.requiredCount
      );
    });
  }, [talkingNpc, save]);

  const handleDailyChatClick = () => {
    if (!talkingNpc || !contextualDialogue || !onDailyNpcInteract) return;
    if (!contextualDialogue.dailyStatus.available) return;
    const rewardKey = getDailyNpcInteractionRewardId(
      talkingNpc.id,
      contextualDialogue.dailyStatus.nextAvailableAt || 0
    );
    if (isRewardPending?.(rewardKey)) return;
    onDailyNpcInteract(talkingNpc.id, contextualDialogue.dailyTopic.id);
    setDailyReplyShown(contextualDialogue.dailyTopic.reply);
    setRewardMessage(
      `Daily Check-In complete! +${DAILY_NPC_REWARD_FRIENDSHIP} Friendship · +${DAILY_NPC_REWARD_BITS} Bits · +${DAILY_NPC_REWARD_XP} XP`
    );
  };

  const handleChoice = (choice: DialogueChoice) => {
    if (!talkingNpc) return;
    const rewardKey = getDialogueChoiceRewardId(talkingNpc.id, nodeId, choice.nextNodeId);
    if (isRewardPending?.(rewardKey)) return;

    const nextNode = talkingNpc.dialogueTree[choice.nextNodeId];
    const alreadyClaimed = hasClaimedDialogueChoice(save, talkingNpc.id, nodeId, choice.nextNodeId);
    if (!alreadyClaimed || hasPendingTalkQuestForTalkingNpc) {
      onApplyDialogueChoice(talkingNpc.id, nodeId, choice, nextNode?.rewardBits);
    }
    setNodeId(choice.nextNodeId);
    setDailyReplyShown(null);

    if (alreadyClaimed) {
      if (hasPendingTalkQuestForTalkingNpc) {
        setRewardMessage('Quest conversation updated! (One-time Friendship & Bits rewards were already claimed.)');
      } else if (choice.friendshipDelta || nextNode?.rewardBits || choice.advanceQuestId) {
        setRewardMessage('Story topic already completed — Friendship & Bits rewards were already claimed once.');
      } else {
        setRewardMessage('');
      }
    } else if (choice.friendshipDelta || nextNode?.rewardBits) {
      setRewardMessage(
        `+${choice.friendshipDelta ?? 0} Friendship${nextNode?.rewardBits ? ` · +${nextNode.rewardBits} Bits` : ''}`
      );
    } else {
      setRewardMessage('');
    }
  };

  const befriendedCount = useMemo(
    () => EQUESTRIA_NPCS.filter((n) => isNpcUnlockedAsFriend(n, save)).length,
    [save]
  );
  const lockedCount = EQUESTRIA_NPCS.length - befriendedCount;

  const visibleNpcs = useMemo(() => {
    return [...EQUESTRIA_NPCS]
      .sort((a, b) => {
        const score = (n: NpcCharacter) =>
          isNpcUnlockedAsFriend(n, save) ? 2 : isNpcApproachableOnMap(n, save) ? 1 : 0;
        const diff = score(b) - score(a);
        return diff !== 0 ? diff : (save.friendship[b.id] ?? 0) - (save.friendship[a.id] ?? 0);
      })
      .filter((npc) => {
        const isFriend = isNpcUnlockedAsFriend(npc, save);
        const approachable = isNpcApproachableOnMap(npc, save);
        if (filterMode === 'unlocked') return isFriend || approachable;
        if (filterMode === 'locked') return !isFriend && !approachable;
        return true;
      });
  }, [save, filterMode]);

  const playerFriends = save.playerFriends ?? [];

  const recentOnlineOpponents = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ name: string; timestamp: number }> = [];
    for (const m of save.matchHistory) {
      if (m.mode !== 'online_pvp') continue;
      const clean = m.opponentName.trim();
      if (!clean || seen.has(clean.toLowerCase())) continue;
      if (playerFriends.some((pf) => pf.displayName.toLowerCase() === clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      out.push({ name: clean, timestamp: m.timestamp });
    }
    return out.slice(0, 6);
  }, [save.matchHistory, playerFriends]);

  const handleManualAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = friendNameInput.trim();
    if (!trimmed) return;
    onAddPlayerFriend({
      displayName: trimmed,
      friendCode: friendCodeInput.trim() || undefined,
      note: friendNoteInput.trim() || undefined,
      source: 'manual',
    });
    setFriendNameInput('');
    setFriendCodeInput('');
    setFriendNoteInput('');
  };

  return (
    <div className="space-y-5">
      {/* Top Header + Clear Section Switcher */}
      <EquestriaScreenBanner
        eyebrow="Magic of Friendship"
        title="Friends Roster"
        subtitle="Track your RPG bonds with Equestria’s characters separately from your online Player Friends list."
        variant="sky"
        compact
        rightSlot={
          <div className="equestria-inset flex items-center gap-1 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => setSectionTab('equestria')}
              className={`flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
                sectionTab === 'equestria'
                  ? 'equestria-gold-btn'
                  : 'text-violet-100/80 hover:text-amber-50'
              }`}
            >
              <Heart className="h-3.5 w-3.5" />
              <span>Equestria Friends (NPCs · {befriendedCount}/{EQUESTRIA_NPCS.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('players')}
              className={`flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
                sectionTab === 'players'
                  ? 'bg-sky-400 text-[#140d2b] shadow'
                  : 'text-violet-100/80 hover:text-amber-50'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Player Friends ({currentUser ? friends.length : playerFriends.length})</span>
              {playerAttentionCount > 0 && (
                <span
                  className={`flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono-num text-[10px] font-bold ${
                    sectionTab === 'players' ? 'bg-[#140d2b] text-sky-300' : 'bg-rose-500 text-white'
                  }`}
                >
                  {playerAttentionCount}
                </span>
              )}
            </button>
          </div>
        }
      />

      {/* =================================================================== */}
      {/* SECTION 1: EQUESTRIA FRIENDS (RPG NPCs)                             */}
      {/* =================================================================== */}
      {sectionTab === 'equestria' && (
        <div className="space-y-4">
          <div className="equestria-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
            <div className="text-violet-100/85">
              Talk with unlocked characters, complete their quests, and rematch them to build Friendship Rank (Lv.1–10) and unlock Companion Perks &amp; exclusive cards.
            </div>
            <div className="flex items-center gap-1 rounded-xl bg-slate-950/70 p-1">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                  filterMode === 'all' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                All ({EQUESTRIA_NPCS.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unlocked')}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                  filterMode === 'unlocked' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Available ({EQUESTRIA_NPCS.filter((n) => isNpcApproachableOnMap(n, save)).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('locked')}
                className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                  filterMode === 'locked' ? 'bg-slate-700 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Locked ({lockedCount})
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleNpcs.map((npc) => {
              const approachable = isNpcApproachableOnMap(npc, save);
              const isDefeated = save.defeatedNpcIds.includes(npc.id);
              const isFriend = isNpcUnlockedAsFriend(npc, save);
              const homeLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === npc.homeLocation);
              const locationAccessible = homeLoc ? save.unlockedLocations.includes(homeLoc.id) : false;

              if (!approachable) {
                return (
                  <div
                    key={npc.id}
                    className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121029] p-4 opacity-90"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <NpcPortrait npc={npc} customImages={customImages} size="md" locked />
                          <div>
                            <h2 className="font-display text-base font-bold text-slate-200">{npc.name}</h2>
                            <div className="text-xs text-slate-400">{npc.title}</div>
                            <div className="text-[11px] text-slate-500">
                              {npc.ponyType} · {npc.aiDifficulty} AI
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-400">Locked</span>
                      </div>

                      <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/75 p-3 text-xs text-slate-300 space-y-1">
                        <div className="font-semibold text-amber-300">
                          {npc.isCoreExplorerGuardian
                            ? 'Defeat Guardian in Explore to Unlock Friend'
                            : `Explore ${homeLoc?.name ?? npc.homeLocation} to Meet`}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Located at <span className="font-semibold text-slate-200">{homeLoc?.name ?? npc.homeLocation}</span>{' '}
                          (Area {homeLoc?.storyOrder ?? 1} · Ch.{homeLoc?.unlockChapter ?? 1}).{' '}
                          {npc.isCoreExplorerGuardian
                            ? `Defeating ${npc.name} unlocks them as a Friend and awards cards from their ${npc.deckName} deck.`
                            : `Unlocking ${homeLoc?.name ?? 'their area'} lets you meet and quest alongside ${npc.name}.`}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex gap-2">
                      {locationAccessible ? (
                        <button
                          type="button"
                          onClick={() => onChallengeNpc(npc.id)}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          <Swords className="h-3.5 w-3.5" />
                          <span>Challenge Guardian</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onGoToExploreLocation?.(npc.homeLocation)}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                        >
                          <Compass className="h-3.5 w-3.5" />
                          <span>Unlock in Ch.{homeLoc?.unlockChapter ?? 2} Explore</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              const rank = getFriendshipRankInfo(save.friendship[npc.id] ?? 0);
              const isCompanion = save.activeCompanionId === npc.id;
              const canEquipCompanion = rank.level >= npc.companionUnlockLevel;
              const linkedQuests = QUESTS.filter((q) => q.giverNpcId === npc.id || npc.questIds?.includes(q.id));
              const hasReadyQuest = linkedQuests.some((q) => getQuestStatus(q, save) === 'ready_to_claim');
              const dailyStatus = getNpcDailyInteractionStatus(save, npc.id, nowMs);
              const rewardCard3 = cardDB.findFirstByCardNumber(npc.cardRewardAtLevel3);
              const rewardCard5 = cardDB.findFirstByCardNumber(npc.cardRewardAtLevel5);

              return (
                <div
                  key={npc.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                    isCompanion ? 'border-amber-400 bg-[#1e1945]' : 'border-white/15 bg-[#171436]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <NpcPortrait npc={npc} customImages={customImages} size="md" />
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-base font-bold text-white">{npc.name}</h2>
                          <div className="truncate text-xs text-amber-300">{npc.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {npc.ponyType} · {homeLoc?.name ?? npc.homeLocation}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] font-semibold">
                            {hasReadyQuest && (
                              <span className="inline-flex items-center gap-1 text-emerald-300">
                                <Gift className="h-3 w-3 shrink-0" />
                                <span>Quest Reward Ready</span>
                              </span>
                            )}
                            {hasReadyQuest && dailyStatus.available && (
                              <span className="text-slate-500" aria-hidden="true">·</span>
                            )}
                            {dailyStatus.available ? (
                              <span className="inline-flex items-center gap-1 text-sky-300">
                                <Sun className="h-3 w-3 shrink-0" />
                                <span>Daily Chat Ready</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono-num text-slate-400">
                                <Clock className="h-3 w-3 shrink-0" />
                                <span>Daily in {dailyStatus.formattedCountdown}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="flex items-center justify-end gap-1 font-mono-num text-xs font-bold text-rose-300">
                          <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                          <span>Lv.{rank.level}</span>
                        </div>
                        <div className="text-[10px] font-medium text-emerald-300">{rank.statusLabel}</div>
                        <div className="font-mono-num text-[10px] text-slate-400">{rank.points} pts</div>
                      </div>
                    </div>

                    {/* Friendship Progress Meter */}
                    <div className="mt-3 space-y-1">
                      <div className="flex justify-between font-mono-num text-[10px] text-slate-400">
                        <span>{isFriend ? 'Befriended' : 'Met on Map · Talk to Befriend'}</span>
                        <span>{rank.isMaxLevel ? 'MAX' : `${rank.pointsInLevel}/100 to Lv.${rank.level + 1}`}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-rose-400 to-amber-400"
                          style={{ width: `${Math.max(8, rank.progressPercent)}%` }}
                        />
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-slate-300">
                      {npc.bio ?? npc.personality}
                    </p>

                    {/* Companion Perk & Card Milestones */}
                    <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/60 p-2.5 text-[11px] text-slate-300 space-y-1.5">
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>Companion Perk (Lv.{npc.companionUnlockLevel})</span>
                      </div>
                      <div>{npc.companionBonus}</div>
                      <div className="flex flex-wrap items-center gap-2 font-mono-num text-[10px] text-amber-200/90">
                        <span>Card Gifts:</span>
                        {rewardCard3 ? (
                          <button
                            type="button"
                            onClick={() => onInspectCard?.(rewardCard3)}
                            className="underline decoration-dotted hover:text-white"
                          >
                            Lv.3 {rewardCard3.cardNumber}
                          </button>
                        ) : (
                          <span>Lv.3 {npc.cardRewardAtLevel3}</span>
                        )}
                        <span aria-hidden="true">·</span>
                        {rewardCard5 ? (
                          <button
                            type="button"
                            onClick={() => onInspectCard?.(rewardCard5)}
                            className="underline decoration-dotted hover:text-white"
                          >
                            Lv.5 {rewardCard5.cardNumber}
                          </button>
                        ) : (
                          <span>Lv.5 {npc.cardRewardAtLevel5}</span>
                        )}
                      </div>
                    </div>

                    {/* Linked Character Quests */}
                    {linkedQuests.length > 0 && (
                      <div className="mt-2.5 space-y-1">
                        {linkedQuests.slice(0, 2).map((q) => {
                          const st = getQuestStatus(q, save);
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => onGoToQuest?.(q.id)}
                              className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/50 px-2.5 py-1.5 text-left text-[11px] hover:border-amber-300/40"
                            >
                              <span className="flex items-center gap-1.5 truncate text-slate-200">
                                <ScrollText className="h-3 w-3 shrink-0 text-amber-300" />
                                <span className="truncate">{q.title}</span>
                              </span>
                              <span
                                className={`shrink-0 font-mono-num text-[10px] font-semibold ${
                                  st === 'completed'
                                    ? 'text-emerald-400'
                                    : st === 'ready_to_claim'
                                      ? 'text-emerald-300'
                                      : st === 'locked'
                                        ? 'text-slate-500'
                                        : 'text-amber-300'
                                }`}
                              >
                                {st === 'ready_to_claim' ? 'Claim' : st === 'completed' ? 'Done' : st}
                              </span>
                            </button>
                          );
                        })}
                        {linkedQuests.every((q) => save.completedQuests.includes(q.id)) && (
                          <div className="text-[10px] text-emerald-300/90">
                            Story missions completed · Friendly rematches always open
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openDialogue(npc.id)}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Talk</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChallengeNpc(npc.id)}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>{isDefeated ? 'Rematch' : 'Duel'}</span>
                    </button>
                    {canEquipCompanion && (
                      <button
                        type="button"
                        onClick={() => onSetCompanion(isCompanion ? null : npc.id)}
                        className={`flex min-h-[40px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border text-xs font-semibold ${
                          isCompanion
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>{isCompanion ? 'Active Companion (Unequip)' : 'Set Active Companion'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 2: PLAYER FRIENDS (REAL MULTIPLAYER FRIENDS + RIVAL NOTES)  */}
      {/* =================================================================== */}
      {sectionTab === 'players' && (
        <div className="space-y-5">
          {onSearchPlayers && onViewProfile && onSendFriendRequest && onRespondFriendRequest && onSendMatchInvite && onRespondMatchInvite && onUnblockUser && onOpenAuth && (
            <SocialFriendsPanel
              currentUser={currentUser}
              friends={friends}
              incomingRequests={incomingRequests}
              outgoingRequests={outgoingRequests}
              incomingInvites={incomingInvites}
              outgoingInvites={outgoingInvites}
              blockedUsers={blockedUsers}
              myPresence={myPresence}
              hasLegalActiveDeck={hasLegalActiveDeck}
              unreadNotificationsCount={unreadNotificationsCount}
              onSearchPlayers={onSearchPlayers}
              onViewProfile={onViewProfile}
              onSendFriendRequest={onSendFriendRequest}
              onRespondFriendRequest={onRespondFriendRequest}
              onRemoveFriend={onRemoveFriend}
              onSendMatchInvite={onSendMatchInvite}
              onRespondMatchInvite={onRespondMatchInvite}
              onUnblockUser={onUnblockUser}
              onOpenNotifications={onOpenNotifications}
              onOpenAuth={onOpenAuth}
            />
          )}

          <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-start">
            {/* Saved Rival Notes List */}
            <section className="rounded-2xl border border-sky-400/25 bg-[#171436] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Saved Rival Notes ({playerFriends.length})
                  </h2>
                  <p className="text-xs text-slate-300">
                    Offline personal deck notes &amp; memorable room codes saved in your journal.
                  </p>
                </div>
                {onOpenOnlineSocial && (
                  <button
                    type="button"
                    onClick={onOpenOnlineSocial}
                    className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    Open Arena Hub
                  </button>
                )}
              </div>

            {playerFriends.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-slate-950/60 p-6 text-center text-xs text-slate-300">
                No Player Friends added yet. Add a friend by display name/code on the right, or quick-add recent online PvP opponents!
              </div>
            ) : (
              <div className="space-y-2.5">
                {playerFriends.map((pf) => (
                  <div
                    key={pf.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/75 p-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/20 font-display text-base font-bold text-sky-200">
                        {pf.displayName[0]?.toUpperCase() ?? 'P'}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-white">{pf.displayName}</div>
                        <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[11px] text-slate-400">
                          <span>{pf.friendCode ? `Code: ${pf.friendCode}` : 'Online Rival'}</span>
                          <span aria-hidden="true">·</span>
                          <span>Added {new Date(pf.addedAt).toLocaleDateString()}</span>
                        </div>
                        {pf.note && <div className="mt-0.5 text-xs text-slate-300">{pf.note}</div>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {onInviteFriendToMatch && (
                        <button
                          type="button"
                          onClick={() => onInviteFriendToMatch(pf)}
                          className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Swords className="h-3.5 w-3.5" />
                          <span>Invite Match</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemovePlayerFriend(pf.id)}
                        aria-label={`Remove ${pf.displayName}`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Add Player Friend + Recent Online Opponents */}
          <div className="space-y-4">
            <form
              onSubmit={handleManualAddFriend}
              className="rounded-2xl border border-white/10 bg-[#171436] p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <UserPlus className="h-4 w-4 text-sky-300" />
                <span>Add Player Friend</span>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label htmlFor="pf-name" className="block text-[11px] font-medium text-slate-300">
                    Player Name or Username
                  </label>
                  <input
                    id="pf-name"
                    type="text"
                    required
                    maxLength={32}
                    value={friendNameInput}
                    onChange={(e) => setFriendNameInput(e.target.value)}
                    placeholder="e.g. StarChaser"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="pf-code" className="block text-[11px] font-medium text-slate-300">
                    Friend Code or Last Room Code (Optional)
                  </label>
                  <input
                    id="pf-code"
                    type="text"
                    maxLength={24}
                    value={friendCodeInput}
                    onChange={(e) => setFriendCodeInput(e.target.value)}
                    placeholder="e.g. EQ-8421"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 font-mono-num text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="pf-note" className="block text-[11px] font-medium text-slate-300">
                    Favorite Deck / Note (Optional)
                  </label>
                  <input
                    id="pf-note"
                    type="text"
                    maxLength={60}
                    value={friendNoteInput}
                    onChange={(e) => setFriendNoteInput(e.target.value)}
                    placeholder="e.g. Twilight Control main"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                <UserPlus className="h-4 w-4" />
                <span>Add to Player Friends</span>
              </button>
            </form>

            <section className="rounded-2xl border border-white/10 bg-[#171436] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-white">Recent Online PvP Opponents</h3>
              {recentOnlineOpponents.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Play an Online Casual or Ranked match in Arena &amp; Online to quickly add opponents here.
                </p>
              ) : (
                <div className="space-y-2">
                  {recentOnlineOpponents.map((opp) => (
                    <div
                      key={opp.name}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">{opp.name}</div>
                        <div className="font-mono-num text-[10px] text-slate-400">
                          Matched {new Date(opp.timestamp).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAddPlayerFriend({
                            displayName: opp.name,
                            lastPlayedAt: opp.timestamp,
                            source: 'recent_match',
                          })
                        }
                        className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                      >
                        Add Friend
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* INTERACTIVE CONTEXTUAL & DAILY DIALOGUE MODAL                       */}
      {/* =================================================================== */}
      {talkingNpc && currentNode && contextualDialogue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-amber-300/30 bg-[#171436] p-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <NpcPortrait npc={talkingNpc} customImages={customImages} size="md" />
                <div>
                  <h3 className="font-display text-lg font-bold text-white">{currentNode.speaker}</h3>
                  {(() => {
                    const r = getFriendshipRankInfo(save.friendship[talkingNpc.id] ?? 0);
                    return (
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-amber-300">
                        <span>Friendship Lv.{r.level} · {r.statusLabel}</span>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span className="text-sky-300">{contextualDialogue.stateLabel}</span>
                      </div>
                    );
                  })()}
                </div>
              </div>
              <button
                type="button"
                onClick={closeDialogue}
                aria-label="Close dialogue"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {contextualDialogue.storyMemoryNote && nodeId === 'root' && (
              <div className="mt-3 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-200">
                {contextualDialogue.storyMemoryNote}
                {contextualDialogue.nextObjectiveHint && (
                  <div className="mt-1 text-[11px] font-semibold text-amber-200">
                    Next step: {contextualDialogue.nextObjectiveHint}
                  </div>
                )}
              </div>
            )}

            <p className="mt-3 rounded-xl border border-white/10 bg-slate-950/75 p-4 text-sm leading-relaxed text-slate-100">
              “{dailyReplyShown ?? (nodeId === 'root' ? contextualDialogue.greeting : currentNode.text)}”
            </p>

            {/* Direct Contextual Quest Action (Ready to Claim or Active Quest Redirect) */}
            {nodeId === 'root' && (contextualDialogue.readyQuests.length > 0 || contextualDialogue.activeQuests.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {contextualDialogue.readyQuests[0] && onClaimQuest && (
                  <button
                    type="button"
                    disabled={Boolean(isRewardPending?.(`quest:${contextualDialogue.readyQuests[0].id}`))}
                    onClick={() => {
                      const qId = contextualDialogue.readyQuests[0].id;
                      closeDialogue();
                      onClaimQuest(qId);
                    }}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Gift className="h-3.5 w-3.5 shrink-0" />
                    <span>Claim: {contextualDialogue.readyQuests[0].title}</span>
                  </button>
                )}
                {contextualDialogue.readyQuests.length === 0 && contextualDialogue.activeQuests[0] && onGoToQuest && (
                  <button
                    type="button"
                    onClick={() => {
                      const qId = contextualDialogue.activeQuests[0].id;
                      closeDialogue();
                      onGoToQuest(qId);
                    }}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    <span>View Quest: {contextualDialogue.activeQuests[0].title}</span>
                  </button>
                )}
              </div>
            )}

            {rewardMessage && (
              <div className="mt-3 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200">
                {rewardMessage}
              </div>
            )}

            {/* Rolling 24-Hour Daily Conversation Section */}
            {nodeId === 'root' && onDailyNpcInteract && (
              <div className="mt-4 rounded-xl border border-sky-400/30 bg-slate-950/65 p-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="flex items-center gap-1.5 text-sky-300">
                    <Sun className="h-3.5 w-3.5 shrink-0" />
                    <span>Daily Conversation (24h Refresh)</span>
                  </span>
                  {contextualDialogue.dailyStatus.available ? (
                    <span className="font-mono-num text-emerald-300">
                      +{DAILY_NPC_REWARD_FRIENDSHIP} Heart · +{DAILY_NPC_REWARD_BITS} Bits · +{DAILY_NPC_REWARD_XP} XP
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 font-mono-num text-slate-400">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>Refreshes in {contextualDialogue.dailyStatus.formattedCountdown}</span>
                    </span>
                  )}
                </div>

                {contextualDialogue.dailyStatus.available ? (
                  <button
                    type="button"
                    onClick={handleDailyChatClick}
                    className="mt-2 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-sky-400/50 bg-sky-500/20 px-3.5 py-2 text-left text-xs font-semibold text-white transition hover:border-sky-300 hover:bg-sky-500/30"
                  >
                    <span>“{contextualDialogue.dailyTopic.prompt}”</span>
                    <span className="shrink-0 font-mono-num text-[11px] font-bold text-amber-300">Chat Today</span>
                  </button>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                      <span>Today&apos;s daily check-in with {talkingNpc.name} is complete.</span>
                    </span>
                    <span className="shrink-0 font-mono-num text-[10px] text-slate-300">
                      Total: {contextualDialogue.dailyStatus.totalDailyInteractions}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* One-Time Story Conversations */}
            <div className="mt-4 space-y-2">
              {nodeId === 'root' && (
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Story Conversations (One-Time Rewards)
                </div>
              )}
              {currentNode.choices && currentNode.choices.length > 0 ? (
                currentNode.choices.map((ch, idx) => {
                  const rewardKey = getDialogueChoiceRewardId(talkingNpc.id, nodeId, ch.nextNodeId);
                  const alreadyClaimed = hasClaimedDialogueChoice(save, talkingNpc.id, nodeId, ch.nextNodeId);
                  const pending = Boolean(isRewardPending?.(rewardKey));
                  const isCompletedQuestAction =
                    alreadyClaimed && Boolean(ch.advanceQuestId) && !hasPendingTalkQuestForTalkingNpc;

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={pending || isCompletedQuestAction}
                      onClick={() => handleChoice(ch)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-left text-xs font-medium transition ${
                        isCompletedQuestAction
                          ? 'cursor-not-allowed border-emerald-400/30 bg-emerald-500/10 text-emerald-200/80 opacity-85'
                          : alreadyClaimed
                            ? 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:bg-white/10 disabled:opacity-50'
                            : 'border-white/15 bg-white/5 text-white hover:border-amber-400 hover:bg-amber-500/15 disabled:opacity-50'
                      }`}
                    >
                      <span>{ch.text}</span>
                      {alreadyClaimed ? (
                        <span className="flex shrink-0 items-center gap-1 font-mono-num text-[11px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {hasPendingTalkQuestForTalkingNpc
                              ? 'Advance Quest'
                              : ch.advanceQuestId
                                ? 'Completed · Claimed'
                                : 'Claimed · Re-read'}
                          </span>
                        </span>
                      ) : ch.friendshipDelta ? (
                        <span className="shrink-0 font-mono-num text-[11px] text-rose-300">+{ch.friendshipDelta} Heart</span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNodeId('root');
                      setDailyReplyShown(null);
                    }}
                    className="min-h-[44px] flex-1 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
                  >
                    Back to Topics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = talkingNpc.id;
                      closeDialogue();
                      onChallengeNpc(id);
                    }}
                    className="min-h-[44px] flex-1 whitespace-nowrap rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    Duel {talkingNpc.name}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
