import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bug,
  Clock,
  Compass,
  Crown,
  Gift,
  GraduationCap,
  Heart,
  Layers,
  Megaphone,
  MessageSquareHeart,
  PackageOpen,
  Palette,
  ScrollText,
  Share2,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  type AuthUser,
  getEstimatedServerNowMs,
  isUsingAuthoritativeServerClock,
} from '../auth/authClient';
import {
  EquestriaCornerFiligree,
  HarmonyStarDivider,
  HarmonyStarIcon,
} from '../components/EquestriaThemeDecor';
import { NpcPortrait } from '../components/NpcPortrait';
import { PlayerBannerCard } from '../components/PlayerBannerCard';
import type { PlaytestModalTab } from '../components/PlaytestModal';
import { MLP_BINDER_COVER_ART } from './CardBinderScreen';
import { CAMPAIGN_CHAPTERS, QUESTS } from '../data/campaign/storyCampaign';
import { PLAYTEST_ANNOUNCEMENTS, PLAYTEST_VERSION } from '../data/playtestConfig';
import { getNpcById, getFriendshipLevel } from '../data/characters/npcs';
import { COSMETIC_CATALOG, SKIN_CATALOG } from '../data/cosmetics/cosmeticCatalog';
import { SLEEVE_CATALOG } from '../data/cosmetics/sleeveCatalog';
import { EQUESTRIA_LOCATIONS } from '../data/locations/equestriaLocations';
import {
  formatDailyCountdown,
  getActiveDailyTasks,
  getDailyRewardId,
} from '../game/dailyTaskManager';
import {
  getChapterProgressSummary,
  getQuestStatus,
  isQuestReadyToClaim,
  resolveQuestNavigationPlan,
  xpForNextLevel,
} from '../game/progressionManager';
import { PlayerSaveState, Quest } from '../types/rpg';
import type { PlayerPresenceInfo } from '../types/social';

interface HomeScreenProps {
  save: PlayerSaveState;
  authUser?: AuthUser | null;
  myPresence?: PlayerPresenceInfo;
  unreadNotificationsCount?: number;
  onNavigate: (tab: 'explore' | 'binder' | 'collection' | 'decks' | 'sleeves' | 'battle' | 'packs' | 'quests' | 'characters' | 'tournaments' | 'profile') => void;
  onQuickStartBattle: (npcId?: string) => void;
  onStartTutorial: () => void;
  onClaimDaily: (missionId: string) => void;
  onSyncDailyTasks?: () => void;
  onClaimQuest?: (questId: string) => void;
  onGoToQuest?: (quest: Quest) => void;
  onOpenWardrobe?: () => void;
  onOpenSelfProfile?: (tab?: 'overview' | 'customize' | 'privacy') => void;
  onOpenNotifications?: () => void;
  onOpenPlaytest?: (tab?: PlaytestModalTab) => void;
  onOpenShareModal?: (tab?: 'game' | 'room') => void;
  isRewardPending?: (rewardKey: string) => boolean;
}

const DAILY_CATEGORY_LABEL: Record<string, string> = {
  combat: 'Duel',
  collection: 'Collection',
  social: 'Friendship',
  exploration: 'Explore',
  progression: 'Story',
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  save,
  authUser,
  myPresence,
  unreadNotificationsCount = 0,
  onNavigate,
  onQuickStartBattle,
  onStartTutorial,
  onClaimDaily,
  onSyncDailyTasks,
  onClaimQuest,
  onGoToQuest,
  onOpenWardrobe,
  onOpenSelfProfile,
  onOpenNotifications,
  onOpenPlaytest,
  onOpenShareModal,
  isRewardPending,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => getEstimatedServerNowMs());
  const lastTriggeredCycleRef = useRef<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(getEstimatedServerNowMs());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeDailyTasks = getActiveDailyTasks(save);
  const dailyCycleId = save.dailyTaskState?.cycleId ?? save.dailyMissionsDate;
  const dailyCountdown = formatDailyCountdown(save.dailyTaskState?.nextRefreshAt, nowMs);

  useEffect(() => {
    if (!dailyCountdown.isDue || !onSyncDailyTasks) return;
    if (lastTriggeredCycleRef.current === dailyCycleId) return;
    lastTriggeredCycleRef.current = dailyCycleId;
    onSyncDailyTasks();
  }, [dailyCountdown.isDue, dailyCycleId, onSyncDailyTasks]);

  const currentLocation = EQUESTRIA_LOCATIONS.find((l) => l.id === save.currentLocation) ?? EQUESTRIA_LOCATIONS[0];
  const currentChapter = CAMPAIGN_CHAPTERS.find((c) => c.number === save.campaignChapter) ?? CAMPAIGN_CHAPTERS[0];
  const chapterSummary = getChapterProgressSummary(currentChapter.number, save);
  const companion = save.activeCompanionId ? getNpcById(save.activeCompanionId) : null;
  const activeDeck = save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0];
  const totalPacks = Object.values(save.unopenedPacks).reduce((sum, n) => sum + n, 0);
  const xpNeeded = xpForNextLevel(save.level);
  const totalUnlockableCosmetics =
    COSMETIC_CATALOG.filter((c) => !c.starterFree).length + SKIN_CATALOG.filter((s) => !s.starterFree).length;
  const earnedCosmeticsCount =
    COSMETIC_CATALOG.filter((c) => !c.starterFree && save.unlockedCosmetics.includes(c.id)).length +
    SKIN_CATALOG.filter((s) => !s.starterFree && save.unlockedCosmetics.includes(s.id)).length;

  const readyQuestCount = QUESTS.filter((q) => isQuestReadyToClaim(q, save)).length;
  const activeQuestCount = QUESTS.filter((q) => {
    const s = getQuestStatus(q, save);
    return s === 'active' || s === 'available' || s === 'ready_to_claim';
  }).length;

  const activeQuest =
    QUESTS.find((q) => isQuestReadyToClaim(q, save)) ??
    QUESTS.find((q) => q.id === save.trackedQuestId && getQuestStatus(q, save) !== 'completed') ??
    chapterSummary?.activeMainQuest ??
    QUESTS.find((q) => {
      const s = getQuestStatus(q, save);
      return s === 'active' || s === 'available';
    });

  const publicTag = authUser
    ? authUser.identifier && !authUser.identifier.includes('@')
      ? `@${authUser.identifier}`
      : `#${authUser.id.slice(-8).toUpperCase()}`
    : undefined;

  // Six Elements of Harmony Quick Travel Tiles
  const harmonyTiles: Array<{
    key: string;
    tab: 'explore' | 'quests' | 'packs' | 'decks' | 'sleeves' | 'tournaments';
    title: string;
    subtitle: string;
    subtitleClass: string;
    elementName: string;
    icon: React.ComponentType<{ className?: string }>;
    iconWrapClass: string;
    accentLineClass: string;
    highlightClass?: string;
  }> = [
    {
      key: 'explore',
      tab: 'explore',
      title: 'Explore Map',
      subtitle: `${save.unlockedLocations.length}/11 Locations`,
      subtitleClass: 'text-sky-200/90',
      elementName: 'Loyalty',
      icon: Compass,
      iconWrapClass: 'border-sky-300/40 bg-sky-400/15 text-sky-300',
      accentLineClass: 'from-sky-400/75 via-cyan-300/45 to-transparent',
    },
    {
      key: 'quests',
      tab: 'quests',
      title: 'Quests',
      subtitle: readyQuestCount > 0 ? `${readyQuestCount} Ready to Claim` : `${activeQuestCount} Active & Open`,
      subtitleClass: readyQuestCount > 0 ? 'font-bold text-emerald-300' : 'text-amber-200/90',
      elementName: 'Honesty',
      icon: ScrollText,
      iconWrapClass:
        readyQuestCount > 0
          ? 'border-emerald-300/55 bg-emerald-400/20 text-emerald-300'
          : 'border-amber-300/45 bg-amber-400/15 text-amber-300',
      accentLineClass:
        readyQuestCount > 0
          ? 'from-emerald-400/80 via-amber-300/45 to-transparent'
          : 'from-amber-400/75 via-yellow-200/45 to-transparent',
      highlightClass: readyQuestCount > 0 ? '!border-emerald-300/55' : undefined,
    },
    {
      key: 'packs',
      tab: 'packs',
      title: 'Booster Packs',
      subtitle: `${totalPacks} Ready to Open`,
      subtitleClass: 'text-rose-200/90',
      elementName: 'Laughter',
      icon: PackageOpen,
      iconWrapClass: 'border-rose-300/40 bg-rose-400/15 text-rose-300',
      accentLineClass: 'from-rose-400/75 via-pink-300/45 to-transparent',
    },
    {
      key: 'decks',
      tab: 'decks',
      title: 'Deck Builder',
      subtitle: `${save.decks.length} Saved Decks`,
      subtitleClass: 'text-violet-200/90',
      elementName: 'Magic',
      icon: Layers,
      iconWrapClass: 'border-purple-300/45 bg-purple-400/18 text-purple-300',
      accentLineClass: 'from-purple-400/80 via-fuchsia-300/45 to-transparent',
    },
    {
      key: 'sleeves',
      tab: 'sleeves',
      title: 'Card Sleeves',
      subtitle: `${save.unlockedSleeves.length}/${SLEEVE_CATALOG.length} Collected`,
      subtitleClass: 'text-fuchsia-200/90',
      elementName: 'Generosity',
      icon: Palette,
      iconWrapClass: 'border-fuchsia-300/45 bg-fuchsia-400/15 text-fuchsia-300',
      accentLineClass: 'from-fuchsia-400/75 via-purple-300/45 to-transparent',
    },
    {
      key: 'tournaments',
      tab: 'tournaments',
      title: 'Arena & Online',
      subtitle: 'Tournaments & PvP',
      subtitleClass: 'text-emerald-200/90',
      elementName: 'Kindness',
      icon: Trophy,
      iconWrapClass: 'border-emerald-300/40 bg-emerald-400/15 text-emerald-300',
      accentLineClass: 'from-emerald-400/75 via-teal-300/45 to-transparent',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Interactive Player Identity Hero Banner */}
      <PlayerBannerCard
        displayName={save.avatar.name}
        publicTag={publicTag}
        avatar={save.avatar}
        level={save.level}
        ponyTypeLabel={save.avatar.ponyType}
        bits={save.bits}
        xp={save.xp}
        xpNeeded={xpNeeded}
        locationLabel={`${currentLocation.name} · ${currentLocation.region}`}
        presence={authUser ? myPresence : undefined}
        customization={save.profileCustomization}
        isSelf
        unreadNotificationsCount={unreadNotificationsCount}
        reducedMotion={save.settings.reducedMotion}
        onOpenProfile={onOpenSelfProfile ? () => onOpenSelfProfile('overview') : undefined}
        onCustomize={onOpenSelfProfile ? () => onOpenSelfProfile('customize') : undefined}
        onOpenNotifications={onOpenNotifications}
        rightActions={
          <>
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              {save.tutorialCompleted ? (
                <>
                  <button
                    type="button"
                    onClick={onStartTutorial}
                    className="flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-amber-300/40 bg-[#181038]/80 px-4 py-2 text-xs font-bold text-amber-100 transition hover:border-amber-300/70 hover:bg-amber-400/15"
                  >
                    <GraduationCap className="h-4 w-4 text-amber-300" />
                    <span>Replay Tutorial</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickStartBattle(currentLocation.duelOpponentId)}
                    className="equestria-gold-btn flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2 text-sm font-bold"
                  >
                    <Swords className="h-4 w-4" />
                    <span>Duel in {currentLocation.name}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onStartTutorial}
                  className="equestria-gold-btn flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2 text-sm font-bold"
                >
                  <GraduationCap className="h-4 w-4" />
                  <span>Start Beginner Tutorial</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-violet-100/90 lg:justify-end">
              <span>
                Active Deck: <span className="font-semibold text-amber-50">{activeDeck?.name}</span>
              </span>
              {onOpenWardrobe && (
                <button
                  type="button"
                  onClick={onOpenWardrobe}
                  className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 hover:underline"
                >
                  <Crown className="h-3.5 w-3.5" />
                  <span>Wardrobe ({earnedCosmeticsCount}/{totalUnlockableCosmetics})</span>
                </button>
              )}
              {onOpenShareModal && (
                <button
                  type="button"
                  onClick={() => onOpenShareModal('game')}
                  className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:text-sky-200 hover:underline"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Invite a Friend</span>
                </button>
              )}
            </div>
          </>
        }
      />

      {/* Elements of Harmony Quick Travel Tiles */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {harmonyTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.key}
              type="button"
              onClick={() => onNavigate(tile.tab)}
              className={`equestria-tile group relative flex min-h-[100px] flex-col justify-between overflow-hidden rounded-2xl p-3.5 text-left ${
                tile.highlightClass ?? ''
              }`}
            >
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${tile.accentLineClass}`}
              />
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-transform group-hover:scale-105 ${tile.iconWrapClass}`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-violet-300/65">
                  {tile.elementName}
                </span>
              </div>
              <div className="mt-2.5">
                <div className="font-display text-sm font-bold text-amber-50">{tile.title}</div>
                <div className={`font-mono-num text-[11px] ${tile.subtitleClass}`}>
                  {tile.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      <HarmonyStarDivider className="px-2" />

      {/* Campaign Chronicle + Companion + Daily Harmony Tasks */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Current Chapter & Active Quest */}
        <div className="equestria-panel-royal relative overflow-hidden rounded-2xl p-4 sm:p-5">
          <EquestriaCornerFiligree />
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                <HarmonyStarIcon className="h-3.5 w-3.5 text-amber-300" />
                <span>Campaign Chronicle</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('quests')}
                className="text-xs font-semibold text-sky-300 hover:text-sky-200 hover:underline"
              >
                Open Quests Page
              </button>
            </div>

            <h2 className="mt-2 font-display text-xl font-bold text-amber-50">{currentChapter.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-violet-100/85">{currentChapter.synopsis}</p>

            {chapterSummary && (
              <div className="mt-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-violet-200/90">
                  <span>Chapter {chapterSummary.chapterNumber} Story Progress</span>
                  <span className="font-mono-num font-semibold text-amber-300">
                    {chapterSummary.mainQuestsCompleted}/{chapterSummary.mainQuestsTotal} Main Quests
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full border border-amber-200/20 bg-[#120b2c]/85">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-300 via-fuchsia-300 to-emerald-300 transition-all"
                    style={{
                      width: `${Math.round(
                        (chapterSummary.mainQuestsCompleted / Math.max(1, chapterSummary.mainQuestsTotal)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {activeQuest ? (
              <div className="equestria-inset mt-4 rounded-xl border-amber-300/25 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-200">
                    {isQuestReadyToClaim(activeQuest, save)
                      ? `Quest Ready: ${activeQuest.title}`
                      : save.trackedQuestId === activeQuest.id
                        ? `Tracked Quest: ${activeQuest.title}`
                        : `Active Quest: ${activeQuest.title}`}
                  </div>
                  {isQuestReadyToClaim(activeQuest, save) && onClaimQuest ? (
                    <button
                      type="button"
                      disabled={isRewardPending?.(`quest:${activeQuest.id}`)}
                      onClick={() => onClaimQuest(activeQuest.id)}
                      className="min-h-[34px] whitespace-nowrap rounded-lg bg-emerald-400 px-3 text-[11px] font-bold text-[#140d2b] hover:bg-emerald-300 disabled:opacity-50"
                    >
                      {isRewardPending?.(`quest:${activeQuest.id}`) ? 'Claiming...' : 'Claim Reward'}
                    </button>
                  ) : onGoToQuest && (() => {
                    const plan = resolveQuestNavigationPlan(activeQuest, save);
                    if (plan.kind === 'none' || plan.kind === 'locked') return null;
                    const canGo = !('unlocked' in plan) || plan.unlocked;
                    return (
                      <button
                        type="button"
                        disabled={!canGo}
                        title={canGo ? plan.destinationLabel : ('reason' in plan ? plan.reason : undefined) ?? 'Locked'}
                        onClick={() => onGoToQuest(activeQuest)}
                        className={`flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg px-3 text-[11px] font-bold transition ${
                          canGo
                            ? 'bg-sky-400 text-[#140d2b] hover:bg-sky-300'
                            : 'cursor-not-allowed border border-white/10 bg-slate-900 text-slate-500'
                        }`}
                      >
                        <ArrowRight className="h-3 w-3" />
                        <span>Go to Quest</span>
                      </button>
                    );
                  })()}
                </div>
                <p className="mt-1 text-xs text-violet-100/80">{activeQuest.summary}</p>
                <div className="mt-2.5 space-y-1.5">
                  {activeQuest.objectives.map((obj) => {
                    const prog = save.questProgress[activeQuest.id]?.[obj.id] ?? 0;
                    return (
                      <div key={obj.id} className="flex items-center justify-between text-xs">
                        <span className="text-violet-100/85">{obj.description}</span>
                        <span className="font-mono-num text-amber-300">
                          {Math.min(prog, obj.requiredCount)}/{obj.requiredCount}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-3 text-xs text-emerald-200">
                All currently unlocked quests completed! Explore Equestria or challenge Tournaments.
              </div>
            )}

            {/* Companion */}
            <div className="equestria-inset mt-4 flex items-center justify-between gap-3 rounded-xl p-3">
              <div className="flex items-center gap-3 min-w-0">
                {companion ? (
                  <NpcPortrait npc={companion} size="sm" />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-300/35 bg-rose-400/15 text-rose-300">
                    <Heart className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-amber-50">
                    {companion ? `Companion: ${companion.name}` : 'No Active Companion Equipped'}
                  </div>
                  <div className="text-[11px] text-violet-200/80">
                    {companion
                      ? `${companion.companionBonus} (Lv.${getFriendshipLevel(save.friendship[companion.id] ?? 0)})`
                      : 'Defeat characters in Explore Mode to unlock Friends & Companions.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('characters')}
                className="min-h-[38px] shrink-0 rounded-lg border border-amber-300/30 bg-white/5 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:border-amber-300/60 hover:bg-amber-400/15"
              >
                Friends
              </button>
            </div>
          </div>
        </div>

        {/* Daily Missions & Collection Snapshot */}
        <div className="space-y-4">
          <div className="equestria-panel relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                <Gift className="h-4 w-4" />
                <span>Daily Harmony Tasks</span>
              </div>
              <div
                className="flex items-center gap-1.5 font-mono-num text-[11px] text-sky-300"
                title={
                  isUsingAuthoritativeServerClock()
                    ? 'Synced to authoritative server clock — refreshes every exact 24 hours per player.'
                    : 'Refreshes every exact 24 hours from your last cycle refresh.'
                }
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span>
                  {dailyCountdown.isDue ? 'Refreshing...' : `Refreshes in ${dailyCountdown.formatted}`}
                </span>
              </div>
            </div>

            <div className="mt-3 space-y-2.5">
              {activeDailyTasks.map((task) => {
                const prog = Math.min(task.target, Math.max(task.progress, save.dailyMissionProgress[task.id] ?? 0));
                const claimed = task.claimed || save.dailyMissionsClaimed.includes(task.id);
                const ready = prog >= task.target && !claimed;
                const rewardKey = getDailyRewardId(save, task.id);
                const pct = Math.round((prog / Math.max(1, task.target)) * 100);
                return (
                  <div
                    key={task.id}
                    className={`rounded-xl border p-3 transition ${
                      ready
                        ? 'border-emerald-300/50 bg-emerald-500/12'
                        : 'equestria-inset'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-amber-50">{task.title}</span>
                          <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-violet-300/75">
                            {DAILY_CATEGORY_LABEL[task.category] ?? task.category}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono-num text-[11px] text-violet-200/75">
                          {prog}/{task.target} · +{task.rewardBits} Bits · +{task.rewardXp} XP
                        </div>
                      </div>
                      {claimed ? (
                        <span className="shrink-0 text-xs font-semibold text-emerald-300">Claimed</span>
                      ) : ready ? (
                        <button
                          type="button"
                          disabled={isRewardPending?.(rewardKey)}
                          onClick={() => onClaimDaily(task.id)}
                          className="equestria-gold-btn min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-bold disabled:opacity-50"
                        >
                          {isRewardPending?.(rewardKey) ? 'Claiming...' : 'Claim'}
                        </button>
                      ) : (
                        <span className="shrink-0 font-mono-num text-xs text-violet-300/75">In Progress</span>
                      )}
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#120b2c]">
                      <div
                        className={`h-full rounded-full transition-all ${
                          claimed
                            ? 'bg-emerald-400'
                            : ready
                              ? 'bg-gradient-to-r from-amber-300 to-emerald-300'
                              : 'bg-gradient-to-r from-violet-400 to-sky-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="equestria-panel relative overflow-hidden rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-sky-300">
                <Sparkles className="h-4 w-4" />
                <span>Collection &amp; Record</span>
              </div>
              <div className="flex items-center gap-3">
                {onOpenWardrobe && (
                  <button
                    type="button"
                    onClick={onOpenWardrobe}
                    className="text-xs font-semibold text-amber-300 hover:underline"
                  >
                    Wardrobe ({earnedCosmeticsCount}/{totalUnlockableCosmetics})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('collection')}
                  className="text-xs font-semibold text-sky-300 hover:underline"
                >
                  Open Album
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2.5 text-center">
              <div className="equestria-inset rounded-xl p-3">
                <div className="font-mono-num text-xl font-bold text-amber-50">{Object.keys(save.collection).length}</div>
                <div className="mt-0.5 text-[11px] text-violet-200/75">Unique Cards</div>
              </div>
              <div className="equestria-inset rounded-xl p-3">
                <div className="font-mono-num text-xl font-bold text-emerald-300">
                  {save.stats.matchesWon}/{save.stats.matchesPlayed}
                </div>
                <div className="mt-0.5 text-[11px] text-violet-200/75">Wins / Played</div>
              </div>
              <div className="equestria-inset rounded-xl p-3">
                <div className="font-mono-num text-xl font-bold text-amber-300">{save.unlockedAchievements.length}</div>
                <div className="mt-0.5 text-[11px] text-violet-200/75">Achievements</div>
              </div>
            </div>

            {/* Quick-Open Collector Card Binder Strip */}
            <button
              type="button"
              onClick={() => onNavigate('binder')}
              className="equestria-inset group mt-3 flex w-full items-center justify-between gap-3 rounded-xl border-amber-300/30 p-2.5 text-left transition hover:border-amber-300/65 hover:bg-[#1e1248]/90"
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={MLP_BINDER_COVER_ART}
                  alt="My Little Pony Collector Card Binder"
                  referrerPolicy="no-referrer"
                  className="h-14 w-11 shrink-0 rounded-md border border-amber-300/50 object-cover shadow-md transition group-hover:scale-105"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-display text-sm font-bold text-amber-50">
                    <BookOpen className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">Open My Little Pony Card Binder</span>
                  </div>
                  <div className="text-[11px] text-violet-200/80">
                    Flip through your {Object.keys(save.collection).length} collected cards in 9-pocket &amp; 4-pocket sheets
                  </div>
                </div>
              </div>
              <span className="equestria-gold-btn flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-bold">
                <span>Flip</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Playtest Announcements & Feedback Strip */}
      {onOpenPlaytest && (
        <section className="equestria-panel rounded-2xl p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-300">
                <Megaphone className="h-4 w-4 shrink-0" />
                <span>{PLAYTEST_VERSION} · Royal Courier Dispatch</span>
              </div>
              <p className="text-xs leading-relaxed text-violet-100/85">
                <strong className="text-amber-50">{PLAYTEST_ANNOUNCEMENTS[0].title}:</strong>{' '}
                {PLAYTEST_ANNOUNCEMENTS[0].body}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenPlaytest('updates')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300/25 bg-white/5 px-3 text-xs font-semibold text-amber-50 transition hover:bg-white/10"
              >
                <Megaphone className="h-3.5 w-3.5 text-amber-300" />
                <span>Updates</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPlaytest('bug')}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-300/25 bg-white/5 px-3 text-xs font-semibold text-amber-50 transition hover:bg-white/10"
              >
                <Bug className="h-3.5 w-3.5 text-rose-300" />
                <span>Report Bug</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPlaytest('feedback')}
                className="equestria-gold-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
              >
                <MessageSquareHeart className="h-3.5 w-3.5" />
                <span>Feedback</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
