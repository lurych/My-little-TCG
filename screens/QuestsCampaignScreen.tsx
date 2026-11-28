import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Gift,
  Heart,
  Lock,
  MapPin,
  PackageOpen,
  ScrollText,
  Sparkles,
  Swords,
} from 'lucide-react';
import {
  getEstimatedServerNowMs,
  isUsingAuthoritativeServerClock,
} from '../auth/authClient';
import { EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { KayouCardView } from '../components/KayouCardView';
import { NpcPortrait } from '../components/NpcPortrait';
import { ACHIEVEMENTS, QUESTS } from '../data/campaign/storyCampaign';
import { cardDB } from '../data/cards/cardDatabase';
import { getNpcById } from '../data/characters/npcs';
import { getProfileCosmeticById } from '../data/cosmetics/profileCosmetics';
import { EQUESTRIA_LOCATIONS } from '../data/locations/equestriaLocations';
import {
  UNIFIED_UNLOCKABLES_CATALOG,
  type UnlockableCategory,
} from '../data/progression/unlockablesRegistry';
import {
  formatDailyCountdown,
  getActiveDailyTasks,
  getDailyRewardId,
} from '../game/dailyTaskManager';
import {
  getAllChapterProgressSummaries,
  getFriendshipRankInfo,
  getPreviewCardPoolForQuest,
  getQuestCategoryNormalized,
  getQuestStatus,
  getQuestTargetLocation,
  getQuestUnlockReasons,
  isQuestReadyToClaim,
  QuestStatus,
  resolveQuestNavigationPlan,
} from '../game/progressionManager';
import { CardImageOverride, KayouCard } from '../types/card';
import { LocationId, PlayerSaveState, Quest, RegionId } from '../types/rpg';
import { RegionCompletionCard } from '../components/RegionCompletionCard';
import { evaluateAllRegionCompletions } from '../data/progression/storyProgressionGates';

export type ProgressionHubView = 'story' | 'quests' | 'daily' | 'unlockables' | 'achievements';

export type QuestCategoryTab =
  | 'available'
  | 'active'
  | 'main'
  | 'side'
  | 'character'
  | 'completed'
  | 'locked';

interface QuestsCampaignScreenProps {
  save: PlayerSaveState;
  customImages?: Record<string, CardImageOverride>;
  initialQuestId?: string | null;
  onClearInitialQuest?: () => void;
  onChangeDifficulty: (diff: PlayerSaveState['campaignDifficulty']) => void;
  onChallengeBoss: (npcId: string) => void;
  onTrackQuest: (questId: string) => void;
  onGoToQuest: (quest: Quest) => void;
  onClaimQuest: (questId: string) => void;
  onClaimDaily?: (missionId: string) => void;
  onSyncDailyTasks?: () => void;
  isRewardPending?: (rewardKey: string) => boolean;
  onTravelToLocation: (locationId: LocationId) => void;
  onInspectCard?: (card: KayouCard) => void;
  onClaimRegionCompletion?: (regionId: RegionId) => void;
}

const DIFFICULTIES: PlayerSaveState['campaignDifficulty'][] = ['Story', 'Normal', 'Hard', 'Expert'];

const STATUS_LABEL: Record<QuestStatus, { text: string; className: string }> = {
  ready_to_claim: { text: 'Ready to Claim', className: 'text-emerald-300 font-bold' },
  active: { text: 'Active', className: 'text-amber-300 font-semibold' },
  available: { text: 'Available', className: 'text-sky-300 font-semibold' },
  completed: { text: 'Completed · Claimed', className: 'text-emerald-400 font-semibold' },
  locked: { text: 'Locked', className: 'text-slate-400 font-medium' },
};

const CATEGORY_LABEL: Record<ReturnType<typeof getQuestCategoryNormalized>, string> = {
  main: 'Main Story',
  side: 'Side Quest',
  exploration: 'Exploration',
  character: 'Character Friendship',
};

const DAILY_CATEGORY_LABEL: Record<string, string> = {
  combat: 'Duel',
  collection: 'Collection',
  social: 'Friendship',
  exploration: 'Exploration',
  progression: 'Story',
};

const UNLOCKABLE_CATEGORY_TABS: Array<{ id: 'all' | UnlockableCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'cosmetic', label: 'Wardrobe' },
  { id: 'skin', label: 'Skins' },
  { id: 'sleeve', label: 'Sleeves' },
  { id: 'banner', label: 'Banners' },
  { id: 'frame', label: 'Frames' },
  { id: 'title', label: 'Titles' },
  { id: 'effect_pattern', label: 'Effects' },
  { id: 'location', label: 'Locations' },
  { id: 'friend', label: 'Friends' },
];

const UNLOCKABLE_SOURCE_LABEL: Record<string, string> = {
  starter: 'Starter',
  main_story: 'Main Story',
  side_quest: 'Side Quest',
  exploration: 'Exploration',
  friendship: 'Friendship',
  collection: 'Collection',
  battle: 'Battle & Level',
  achievement: 'Achievement',
  boutique: 'Bits Boutique',
};

export const QuestsCampaignScreen: React.FC<QuestsCampaignScreenProps> = ({
  save,
  customImages = {},
  initialQuestId,
  onClearInitialQuest,
  onChangeDifficulty,
  onChallengeBoss,
  onTrackQuest,
  onGoToQuest,
  onClaimQuest,
  onClaimDaily,
  onSyncDailyTasks,
  isRewardPending,
  onTravelToLocation,
  onInspectCard,
  onClaimRegionCompletion,
}) => {
  const [hubView, setHubView] = useState<ProgressionHubView>('quests');
  const [categoryTab, setCategoryTab] = useState<QuestCategoryTab>('active');
  const [selectedQuestId, setSelectedQuestId] = useState<string>(
    initialQuestId ?? save.trackedQuestId ?? QUESTS[0].id
  );
  const [unlockableCat, setUnlockableCat] = useState<'all' | UnlockableCategory>('all');
  const [unlockableStatusFilter, setUnlockableStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const [nowMs, setNowMs] = useState<number>(() => getEstimatedServerNowMs());
  const lastTriggeredCycleRef = useRef<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(getEstimatedServerNowMs());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeDailyTasks = useMemo(() => getActiveDailyTasks(save), [save]);
  const dailyCycleId = save.dailyTaskState?.cycleId ?? save.dailyMissionsDate;
  const dailyCountdown = formatDailyCountdown(save.dailyTaskState?.nextRefreshAt, nowMs);

  useEffect(() => {
    if (!dailyCountdown.isDue || !onSyncDailyTasks) return;
    if (lastTriggeredCycleRef.current === dailyCycleId) return;
    lastTriggeredCycleRef.current = dailyCycleId;
    onSyncDailyTasks();
  }, [dailyCountdown.isDue, dailyCycleId, onSyncDailyTasks]);

  useEffect(() => {
    if (!initialQuestId) return;
    const found = QUESTS.find((q) => q.id === initialQuestId);
    if (found) {
      setHubView('quests');
      setSelectedQuestId(found.id);
      const st = getQuestStatus(found, save);
      if (st === 'completed') setCategoryTab('completed');
      else if (st === 'locked') setCategoryTab('locked');
      else if (st === 'available') setCategoryTab('available');
      else setCategoryTab('active');
    }
    onClearInitialQuest?.();
  }, [initialQuestId, onClearInitialQuest, save]);

  const chapterSummaries = useMemo(() => getAllChapterProgressSummaries(save), [save]);

  const categorized = useMemo(() => {
    const byStatus = new Map<string, QuestStatus>();
    for (const q of QUESTS) {
      byStatus.set(q.id, getQuestStatus(q, save));
    }
    return {
      available: QUESTS.filter((q) => {
        const s = byStatus.get(q.id);
        return s === 'available' || s === 'ready_to_claim';
      }),
      active: QUESTS.filter((q) => {
        const s = byStatus.get(q.id);
        return s === 'active' || s === 'ready_to_claim';
      }),
      main: QUESTS.filter((q) => getQuestCategoryNormalized(q) === 'main'),
      side: QUESTS.filter((q) => {
        const c = getQuestCategoryNormalized(q);
        return c === 'side' || c === 'exploration';
      }),
      character: QUESTS.filter((q) => getQuestCategoryNormalized(q) === 'character'),
      completed: QUESTS.filter((q) => byStatus.get(q.id) === 'completed'),
      locked: QUESTS.filter((q) => byStatus.get(q.id) === 'locked'),
      byStatus,
    };
  }, [save]);

  const readyQuestCount = useMemo(
    () => QUESTS.filter((q) => isQuestReadyToClaim(q, save)).length,
    [save]
  );

  const readyDailyCount = useMemo(
    () =>
      activeDailyTasks.filter((t) => {
        const prog = Math.max(t.progress, save.dailyMissionProgress[t.id] ?? 0);
        const claimed = t.claimed || save.dailyMissionsClaimed.includes(t.id);
        return prog >= t.target && !claimed;
      }).length,
    [activeDailyTasks, save.dailyMissionProgress, save.dailyMissionsClaimed]
  );

  const unlockablesOverview = useMemo(() => {
    let unlockedTotal = 0;
    const items = UNIFIED_UNLOCKABLES_CATALOG.map((entry) => {
      const unlocked = entry.isUnlocked(save);
      if (unlocked) unlockedTotal += 1;
      return {
        entry,
        unlocked,
        progress: entry.progress(save),
      };
    });
    const filtered = items.filter((item) => {
      if (unlockableCat !== 'all' && item.entry.category !== unlockableCat) return false;
      if (unlockableStatusFilter === 'unlocked' && !item.unlocked) return false;
      if (unlockableStatusFilter === 'locked' && item.unlocked) return false;
      return true;
    });
    return {
      total: items.length,
      unlockedTotal,
      filtered,
    };
  }, [save, unlockableCat, unlockableStatusFilter]);

  const listQuests = useMemo(() => {
    const raw = categorized[categoryTab];
    const prio = (s?: QuestStatus, id?: string) => {
      if (s === 'ready_to_claim') return 0;
      if (id && id === save.trackedQuestId) return 1;
      if (s === 'active') return 2;
      if (s === 'available') return 3;
      if (s === 'locked') return 4;
      return 5;
    };
    return [...raw].sort((a, b) => {
      const diff = prio(categorized.byStatus.get(a.id), a.id) - prio(categorized.byStatus.get(b.id), b.id);
      return diff !== 0 ? diff : a.chapter - b.chapter;
    });
  }, [categorized, categoryTab, save.trackedQuestId]);

  const selectedQuest = useMemo(() => {
    const direct = QUESTS.find((q) => q.id === selectedQuestId);
    if (direct) return direct;
    return listQuests[0] ?? QUESTS[0];
  }, [selectedQuestId, listQuests]);

  const selectedStatus = getQuestStatus(selectedQuest, save);
  const selectedNpc = getNpcById(selectedQuest.giverNpcId);
  const selectedTargetLocId = getQuestTargetLocation(selectedQuest, save);
  const selectedLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === selectedTargetLocId);
  const selectedLocUnlocked = selectedLoc ? save.unlockedLocations.includes(selectedLoc.id) : false;
  const selectedUnlockReasons = useMemo(
    () => getQuestUnlockReasons(selectedQuest, save),
    [selectedQuest, save]
  );
  const selectedNavPlan = useMemo(
    () => resolveQuestNavigationPlan(selectedQuest, save),
    [selectedQuest, save]
  );
  const previewPoolCards = useMemo(
    () => getPreviewCardPoolForQuest(selectedQuest),
    [selectedQuest]
  );
  const recordedClaim = useMemo(
    () => save.questRewardHistory?.find((r) => r.questId === selectedQuest.id),
    [save.questRewardHistory, selectedQuest.id]
  );
  const claimedCards = useMemo(() => {
    if (!recordedClaim) return [];
    return recordedClaim.awardedCardIds
      .map((id) => cardDB.getCardById(id))
      .filter((c): c is KayouCard => Boolean(c));
  }, [recordedClaim]);

  const CATEGORY_TABS: Array<{ id: QuestCategoryTab; label: string; count: number }> = [
    { id: 'available', label: 'Available Quests', count: categorized.available.length },
    { id: 'active', label: 'Active Quests', count: categorized.active.length },
    { id: 'main', label: 'Main Story', count: categorized.main.length },
    { id: 'side', label: 'Side Quests', count: categorized.side.length },
    { id: 'character', label: 'Character Friendship', count: categorized.character.length },
    { id: 'completed', label: 'Completed', count: categorized.completed.length },
    { id: 'locked', label: 'Locked', count: categorized.locked.length },
  ];

  const HUB_TABS: Array<{
    id: ProgressionHubView;
    label: string;
    detail: string;
    highlight?: boolean;
    icon: React.ReactNode;
  }> = [
    {
      id: 'story',
      label: 'Main Story',
      detail: `Ch.${save.campaignChapter}/5`,
      icon: <BookOpen className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'quests',
      label: 'Quests',
      detail: readyQuestCount > 0 ? `${readyQuestCount} Ready` : `${categorized.completed.length}/${QUESTS.length}`,
      highlight: readyQuestCount > 0,
      icon: <ScrollText className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'daily',
      label: 'Daily Tasks',
      detail: readyDailyCount > 0 ? `${readyDailyCount} Ready` : dailyCountdown.formatted,
      highlight: readyDailyCount > 0,
      icon: <Gift className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'unlockables',
      label: 'Unlockables',
      detail: `${unlockablesOverview.unlockedTotal}/${unlockablesOverview.total}`,
      icon: <Crown className="h-4 w-4 shrink-0" />,
    },
    {
      id: 'achievements',
      label: 'Achievements',
      detail: `${save.unlockedAchievements.length}/${ACHIEVEMENTS.length}`,
      icon: <Award className="h-4 w-4 shrink-0" />,
    },
  ];

  const openQuestDetails = (quest: Quest) => {
    setSelectedQuestId(quest.id);
    const st = getQuestStatus(quest, save);
    if (st === 'completed') setCategoryTab('completed');
    else if (st === 'locked') setCategoryTab('locked');
    else if (st === 'available') setCategoryTab('available');
    else setCategoryTab('active');
    setHubView('quests');
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <EquestriaScreenBanner
        eyebrow="Canterlot Royal Chronicle"
        title="Harmony Chronicle & Progression"
        subtitle="Follow the 5-chapter Main Story, complete regional side quests & 24-hour Daily Tasks, and track every Equestria unlockable."
        variant="hero"
        compact
        rightSlot={
          <div className="flex flex-wrap items-center gap-3">
            <div className="equestria-inset rounded-xl px-3 py-2 font-mono-num text-xs text-violet-100/90">
              Quests <span className="font-bold text-emerald-300">{categorized.completed.length}</span>/{QUESTS.length}
              <span className="mx-2 text-violet-400/40" aria-hidden="true">·</span>
              Chapter <span className="font-bold text-amber-300">{save.campaignChapter}/5</span>
              <span className="mx-2 text-violet-400/40" aria-hidden="true">·</span>
              Unlockables <span className="font-bold text-sky-300">{unlockablesOverview.unlockedTotal}</span>/{unlockablesOverview.total}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="campaign-difficulty-select" className="text-xs text-violet-100/85">
                Difficulty:
              </label>
              <select
                id="campaign-difficulty-select"
                value={save.campaignDifficulty}
                onChange={(e) => onChangeDifficulty(e.target.value as PlayerSaveState['campaignDifficulty'])}
                className="min-h-[42px] rounded-xl border border-amber-300/30 bg-[#120b2c]/90 px-3 text-xs font-semibold text-amber-200"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
        }
      />

      {/* Primary Progression Hub Navigation */}
      <div className="equestria-panel flex gap-1.5 overflow-x-auto rounded-2xl p-1.5">
        {HUB_TABS.map((tab) => {
          const active = hubView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setHubView(tab.id)}
              className={`flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
                active
                  ? 'equestria-gold-btn'
                  : tab.highlight
                    ? 'border border-emerald-400/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22'
                    : 'text-violet-100/80 hover:bg-white/8 hover:text-amber-50'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className={`font-mono-num text-[11px] ${
                  active ? 'text-[#2b174f]' : tab.highlight ? 'text-emerald-300' : 'text-violet-300/75'
                }`}
              >
                {tab.detail}
              </span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* VIEW 1: MAIN STORY & 5-CHAPTER ROADMAP                                */}
      {/* ===================================================================== */}
      {hubView === 'story' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-amber-300/25 bg-[#171436] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Harmony Archive Main Storyline
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  {save.explorerCompleted
                    ? 'Harmony Archive Restored — Grand Champion of Equestria'
                    : `Currently in Chapter ${save.campaignChapter} of 5`}
                </h2>
              </div>
              <div className="font-mono-num text-xs text-slate-300">
                Main Chapters Complete:{' '}
                <span className="font-bold text-emerald-300">
                  {chapterSummaries.filter((c) => c.status === 'completed').length}/5
                </span>
              </div>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Each chapter builds directly on the previous region, unlocking new locations, Equestria Friends, booster sets, and card sleeves without repeating finished story beats.
            </p>
          </div>

          <div className="space-y-3">
            {/* Regional Completion Trackers across all 5 Equestria Regions */}
            <div className="rounded-2xl border border-white/10 bg-[#121024]/85 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">Region Completion Trackers</h3>
                  <p className="text-xs text-slate-400">
                    Complete regional story goals, required battles, and landmarks to claim Region Mastery rewards.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {evaluateAllRegionCompletions(save).map((report) => (
                  <RegionCompletionCard
                    key={report.regionId}
                    report={report}
                    compact
                    onClaimReward={onClaimRegionCompletion}
                  />
                ))}
              </div>
            </div>

            {chapterSummaries.map((chap) => {
              const boss = getNpcById(chap.bossNpcId);
              const mainPct = Math.round((chap.mainQuestsCompleted / Math.max(1, chap.mainQuestsTotal)) * 100);
              const activeMain = chap.activeMainQuest;
              const activeMainReady = activeMain ? isQuestReadyToClaim(activeMain, save) : false;

              return (
                <div
                  key={chap.chapterNumber}
                  className={`rounded-2xl border p-5 transition ${
                    chap.status === 'current'
                      ? 'border-amber-400/50 bg-[#1c1742] shadow-lg'
                      : chap.status === 'completed'
                        ? 'border-emerald-400/35 bg-[#142530]'
                        : 'border-white/10 bg-slate-950/60 opacity-85'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {chap.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Completed</span>
                          </span>
                        ) : chap.status === 'current' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                            <ScrollText className="h-4 w-4" />
                            <span>Current Chapter</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-400">
                            <Lock className="h-4 w-4" />
                            <span>Locked</span>
                          </span>
                        )}
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono-num text-slate-300">
                          Main Quests {chap.mainQuestsCompleted}/{chap.mainQuestsTotal}
                        </span>
                        {chap.sideQuestsTotal > 0 && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="font-mono-num text-slate-400">
                              Optional Side Quests {chap.sideQuestsCompleted}/{chap.sideQuestsTotal}
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="font-display text-lg font-bold text-white">{chap.title}</h3>
                      <p className="text-xs leading-relaxed text-slate-200">{chap.synopsis}</p>
                      <p className="text-[11px] text-slate-400">
                        <strong className="text-slate-200">Chapter Arc:</strong> {chap.purpose}
                      </p>
                    </div>

                    <div className="shrink-0 space-y-2 text-right">
                      <div className="font-mono-num text-[11px] text-emerald-300">
                        +{chap.completionRewardPacks} Packs · {chap.completionRewardSleeve}
                      </div>
                      <div className="text-[11px] font-semibold">
                        {chap.completionRewardClaimed ? (
                          <span className="text-emerald-400">Chapter Reward Claimed</span>
                        ) : (
                          <span className="text-slate-400">One-Time Completion Reward</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Main Story Progress Bar */}
                  <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-slate-900">
                    <div
                      className={`h-full rounded-full transition-all ${
                        chap.status === 'completed' ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                      style={{ width: `${mainPct}%` }}
                    />
                  </div>

                  {/* Active Main Quest or Locked Requirement Footer */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 text-xs">
                    {chap.status === 'locked' ? (
                      <div className="text-slate-300">
                        <span className="font-semibold text-amber-300">How to Unlock: </span>
                        {chap.unlockRequirementText}
                      </div>
                    ) : chap.status === 'completed' ? (
                      <div className="text-emerald-200">
                        <span className="font-semibold">Next Milestone: </span>
                        {chap.nextChapterUnlockSummary}
                      </div>
                    ) : activeMain ? (
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-amber-200">
                          Next Main Objective: <span className="text-white">{activeMain.title}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-300">{activeMain.summary}</div>
                      </div>
                    ) : (
                      <div className="text-slate-300">{chap.nextChapterUnlockSummary}</div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {activeMain && chap.status === 'current' && (
                        <>
                          {activeMainReady ? (
                            <button
                              type="button"
                              disabled={isRewardPending?.(`quest:${activeMain.id}`)}
                              onClick={() => onClaimQuest(activeMain.id)}
                              className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <Gift className="h-4 w-4" />
                              <span>Claim Main Quest</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onGoToQuest(activeMain)}
                              className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
                            >
                              <ArrowRight className="h-4 w-4" />
                              <span>Go to Objective</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openQuestDetails(activeMain)}
                            className="min-h-[44px] whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-white hover:bg-white/10"
                          >
                            Details
                          </button>
                        </>
                      )}

                      {chap.status !== 'locked' && boss && (
                        <button
                          type="button"
                          onClick={() => onChallengeBoss(boss.id)}
                          className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          <Swords className="h-4 w-4" />
                          <span>Challenge {boss.name}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: UNIFIED QUESTS BROWSER (7 SEPARATED CATEGORIES)               */}
      {/* ===================================================================== */}
      {hubView === 'quests' && (
        <div className="space-y-5">
          {/* 7 Separated Quest Category Tabs */}
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#171436] p-1.5">
            {CATEGORY_TABS.map((tab) => {
              const isCurrent = categoryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCategoryTab(tab.id);
                    const firstInTab = categorized[tab.id][0];
                    if (firstInTab && !categorized[tab.id].some((q) => q.id === selectedQuestId)) {
                      setSelectedQuestId(firstInTab.id);
                    }
                  }}
                  className={`flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition ${
                    isCurrent
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`font-mono-num text-[11px] ${isCurrent ? 'text-slate-900' : 'text-slate-400'}`}>
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Main Two-Pane Quest Browser */}
          <div className="grid gap-5 lg:grid-cols-[1fr_1.25fr] lg:items-start">
            {/* Left: Filtered Quest List */}
            <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
              {listQuests.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#171436] p-6 text-center text-xs text-slate-300">
                  No quests currently in this category. Explore new locations or speak with Equestria residents to uncover additional adventures.
                </div>
              ) : (
                listQuests.map((quest) => {
                  const status = categorized.byStatus.get(quest.id) ?? 'available';
                  const statusMeta = STATUS_LABEL[status];
                  const npc = getNpcById(quest.giverNpcId);
                  const targetLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === getQuestTargetLocation(quest, save));
                  const isSelected = selectedQuest.id === quest.id;
                  const isTracked = save.trackedQuestId === quest.id;
                  const totalReq = quest.objectives.reduce((s, o) => s + o.requiredCount, 0);
                  const totalCur =
                    status === 'completed'
                      ? totalReq
                      : quest.objectives.reduce(
                          (s, o) => s + Math.min(save.questProgress[quest.id]?.[o.id] ?? 0, o.requiredCount),
                          0
                        );

                  return (
                    <button
                      key={quest.id}
                      type="button"
                      onClick={() => setSelectedQuestId(quest.id)}
                      className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                        isSelected
                          ? 'border-amber-400 bg-[#1f1a48] shadow-lg'
                          : status === 'ready_to_claim'
                            ? 'border-emerald-400/45 bg-[#132933] hover:border-emerald-300'
                            : 'border-white/10 bg-[#171436] hover:border-white/25'
                      }`}
                    >
                      {npc ? (
                        <NpcPortrait
                          npc={npc}
                          customImages={customImages}
                          size="sm"
                          locked={status === 'locked'}
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-amber-300">
                          <ScrollText className="h-4 w-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-display text-sm font-bold text-white leading-snug">
                            {quest.title}
                          </div>
                          <span className={`shrink-0 text-[11px] ${statusMeta.className}`}>
                            {status === 'ready_to_claim'
                              ? 'Claim Ready'
                              : isTracked && status !== 'completed'
                                ? 'Tracked'
                                : status === 'completed'
                                  ? 'Completed'
                                  : statusMeta.text}
                          </span>
                        </div>

                        <div className="mt-0.5 text-[11px] text-slate-300">
                          {npc?.name ?? 'Equestria'} · {CATEGORY_LABEL[getQuestCategoryNormalized(quest)]} · {targetLoc ? `${targetLoc.name} (${targetLoc.region})` : 'Equestria'}
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-num text-[11px] text-slate-400">
                          <span>
                            Tier: <span className="text-amber-200">{quest.rewardTier ?? 'Standard'}</span>
                            {quest.guaranteedRarity ? ` (${quest.guaranteedRarity}+)` : ''}
                          </span>
                          <span>
                            {totalCur}/{totalReq} Steps
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right: Detailed Selected Quest View */}
            <section className="rounded-2xl border border-amber-300/25 bg-[#171436] p-5 shadow-xl space-y-5">
              {/* Quest Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  {selectedNpc && (
                    <NpcPortrait
                      npc={selectedNpc}
                      customImages={customImages}
                      size="lg"
                      locked={selectedStatus === 'locked'}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-amber-300">
                      <span>Chapter {selectedQuest.chapter}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABEL[getQuestCategoryNormalized(selectedQuest)]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={STATUS_LABEL[selectedStatus].className}>{STATUS_LABEL[selectedStatus].text}</span>
                    </div>
                    <h2 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
                      {selectedQuest.title}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                      {selectedNpc && (
                        <span>
                          NPC: <strong className="text-white">{selectedNpc.name}</strong> ({selectedNpc.title})
                        </span>
                      )}
                      {selectedLoc && (
                        selectedLocUnlocked ? (
                          <button
                            type="button"
                            onClick={() => onTravelToLocation(selectedLoc.id)}
                            className="inline-flex items-center gap-1 font-medium text-sky-300 hover:underline"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            <span>{selectedLoc.name} · {selectedLoc.region}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Lock className="h-3.5 w-3.5" />
                            <span>{selectedLoc.name} · {selectedLoc.region} (Locked)</span>
                          </span>
                        )
                      )}
                    </div>
                    {selectedQuest.routeLocationIds && selectedQuest.routeLocationIds.length > 1 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
                        <span className="font-semibold text-amber-300">Quest Route:</span>
                        {selectedQuest.routeLocationIds.map((stopId, idx) => {
                          const stopLoc = EQUESTRIA_LOCATIONS.find((l) => l.id === stopId);
                          if (!stopLoc) return null;
                          const stopUnlocked = save.unlockedLocations.includes(stopLoc.id);
                          return (
                            <React.Fragment key={stopId}>
                              {idx > 0 && <span className="text-slate-500" aria-hidden="true">→</span>}
                              {stopUnlocked ? (
                                <button
                                  type="button"
                                  onClick={() => onTravelToLocation(stopLoc.id)}
                                  className="font-medium text-sky-300 hover:underline"
                                >
                                  {stopLoc.name}
                                </button>
                              ) : (
                                <span className="text-slate-400">{stopLoc.name} (Locked)</span>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {selectedStatus === 'ready_to_claim' ? (
                  <button
                    type="button"
                    disabled={isRewardPending?.(`quest:${selectedQuest.id}`)}
                    onClick={() => onClaimQuest(selectedQuest.id)}
                    className="flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 text-xs font-bold text-slate-950 shadow-lg hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Gift className="h-4 w-4" />
                    <span>{isRewardPending?.(`quest:${selectedQuest.id}`) ? 'Claiming...' : 'Claim Reward'}</span>
                  </button>
                ) : selectedStatus !== 'completed' && selectedStatus !== 'locked' ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTrackQuest(selectedQuest.id)}
                      className={`flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition ${
                        save.trackedQuestId === selectedQuest.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-white/15 bg-white/5 text-white hover:border-amber-300'
                      }`}
                    >
                      <Compass className="h-4 w-4" />
                      <span>{save.trackedQuestId === selectedQuest.id ? 'Tracked' : 'Track Quest'}</span>
                    </button>

                    {selectedNavPlan.kind !== 'none' && selectedNavPlan.kind !== 'locked' && (() => {
                      const canGo = !('unlocked' in selectedNavPlan) || selectedNavPlan.unlocked;
                      const disabledReason = 'reason' in selectedNavPlan ? selectedNavPlan.reason : undefined;
                      return (
                        <button
                          type="button"
                          disabled={!canGo}
                          title={canGo ? selectedNavPlan.destinationLabel : disabledReason ?? 'Unlock prerequisite first'}
                          onClick={() => onGoToQuest(selectedQuest)}
                          className={`flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
                            canGo
                              ? 'bg-sky-500 text-slate-950 shadow-lg hover:bg-sky-400'
                              : 'cursor-not-allowed border border-white/10 bg-slate-900 text-slate-500'
                          }`}
                        >
                          <ArrowRight className="h-4 w-4" />
                          <span>Go to Quest</span>
                        </button>
                      );
                    })()}
                  </div>
                ) : null}
              </div>

              {/* Story Background & Summary */}
              <div className="space-y-2 text-xs leading-relaxed">
                <p className="text-sm font-medium text-slate-100">{selectedQuest.summary}</p>
                {selectedQuest.storyBackground && (
                  <p className="text-slate-300">{selectedQuest.storyBackground}</p>
                )}
              </div>

              {/* Unlock Requirements (if Locked) */}
              {selectedStatus === 'locked' && selectedUnlockReasons.length > 0 && (
                <div className="space-y-1.5 border-t border-amber-400/25 pt-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <Lock className="h-4 w-4" />
                    <span>Requirements to Unlock</span>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-slate-200 space-y-1">
                    {selectedUnlockReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Objectives List */}
              <div className="space-y-2.5 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Objectives
                  </div>
                  {selectedStatus !== 'completed' &&
                    selectedStatus !== 'locked' &&
                    'destinationLabel' in selectedNavPlan && (
                      <div className="text-[11px] text-sky-300">
                        Next Step: <span className="font-medium text-slate-200">{selectedNavPlan.destinationLabel}</span>
                      </div>
                    )}
                </div>
                <div className="divide-y divide-white/10 rounded-xl bg-slate-950/55 px-3.5">
                  {selectedQuest.objectives.map((obj) => {
                    const rawProg =
                      selectedStatus === 'completed'
                        ? obj.requiredCount
                        : save.questProgress[selectedQuest.id]?.[obj.id] ?? 0;
                    const clamped = Math.min(rawProg, obj.requiredCount);
                    const pct = Math.round((clamped / obj.requiredCount) * 100);
                    const done = clamped >= obj.requiredCount;

                    return (
                      <div key={obj.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={done ? 'font-semibold text-emerald-300' : 'text-slate-100'}>
                            {obj.description}
                          </span>
                          <span className="font-mono-num shrink-0 font-bold text-amber-300">
                            {clamped}/{obj.requiredCount}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${done ? 'bg-emerald-400' : 'bg-amber-400'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Rewards & Card Reward Pool / Claimed Cards */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    <Sparkles className="h-4 w-4" />
                    <span>
                      One-Time Rewards · {selectedQuest.rewardTier ?? 'Standard'} Tier
                      {selectedQuest.guaranteedRarity ? ` (Guaranteed ${selectedQuest.guaranteedRarity}+)` : ''}
                    </span>
                  </div>
                  {selectedNpc && selectedQuest.rewards.friendshipPoints && (
                    <div className="flex items-center gap-1 font-mono-num text-xs text-rose-300">
                      <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                      <span>
                        +{selectedQuest.rewards.friendshipPoints} Friendship ({selectedNpc.name} Lv.
                        {getFriendshipRankInfo(save.friendship[selectedNpc.id] ?? 0).level})
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num text-xs text-slate-200">
                  <span>+{selectedQuest.rewards.xp} XP</span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-amber-300">+{selectedQuest.rewards.bits} Bits</span>
                  {selectedQuest.rewards.packs && (
                    <>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className="flex items-center gap-1 text-emerald-300">
                        <PackageOpen className="h-3.5 w-3.5" />
                        +{selectedQuest.rewards.packs} {selectedQuest.rewards.packSetCode ?? 'BP'} Pack
                        {selectedQuest.rewards.packs > 1 ? 's' : ''}
                      </span>
                    </>
                  )}
                </div>

                {selectedStatus === 'completed' && claimedCards.length > 0 ? (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-emerald-300">
                      Claimed Card Reward{claimedCards.length > 1 ? 's' : ''}:
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {claimedCards.map((card) => (
                        <KayouCardView
                          key={card.id}
                          card={card}
                          compact
                          customImages={customImages}
                          ownedCount={save.collection[card.id] ?? 1}
                          showPlaceholderLabel={save.settings.showPlaceholdersLabel}
                          onClick={() => onInspectCard?.(card)}
                          onInspect={() => onInspectCard?.(card)}
                        />
                      ))}
                    </div>
                  </div>
                ) : previewPoolCards.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>
                        Eligible {selectedNpc?.name ?? 'Reward'} Card Pool (unowned prioritized on claim):
                      </span>
                      <span className="text-slate-400">Click to inspect</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {previewPoolCards.slice(0, 3).map((card) => (
                        <KayouCardView
                          key={card.id}
                          card={card}
                          compact
                          customImages={customImages}
                          ownedCount={save.collection[card.id] ?? 0}
                          showPlaceholderLabel={save.settings.showPlaceholdersLabel}
                          onClick={() => onInspectCard?.(card)}
                          onInspect={() => onInspectCard?.(card)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {(selectedQuest.unlocksQuestIds?.length || selectedQuest.unlocksNpcIds?.length) && (
                  <div className="text-xs text-slate-300">
                    {selectedQuest.unlocksNpcIds && selectedQuest.unlocksNpcIds.length > 0 && (
                      <div>
                        <span className="font-semibold text-sky-300">Befriends: </span>
                        {selectedQuest.unlocksNpcIds.map((nid) => getNpcById(nid)?.name ?? nid).join(', ')}
                      </div>
                    )}
                    {selectedQuest.unlocksQuestIds && selectedQuest.unlocksQuestIds.length > 0 && (
                      <div className="mt-0.5">
                        <span className="font-semibold text-amber-300">Unlocks Next: </span>
                        {selectedQuest.unlocksQuestIds
                          .map((qid) => QUESTS.find((q) => q.id === qid)?.title ?? qid)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: EXACT ROLLING 24-HOUR DAILY TASKS                             */}
      {/* ===================================================================== */}
      {hubView === 'daily' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-amber-300/25 bg-[#171436] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                  <Gift className="h-4 w-4" />
                  <span>Rolling 24-Hour Daily Tasks</span>
                </div>
                <h2 className="font-display text-xl font-bold text-white">
                  Personal 24-Hour Cycle · {save.dailyTaskState?.totalDailyCompleted ?? 0} Total Completed
                </h2>
                <p className="text-xs text-slate-300">
                  Your 3 daily tasks automatically refresh exactly 24 hours after your last refresh — tailored to your unlocked Equestria regions and independent of local midnight or timezone changes.
                </p>
              </div>

              <div className="rounded-xl border border-sky-400/30 bg-slate-950/75 px-4 py-3 text-right">
                <div className="flex items-center justify-end gap-1.5 text-[11px] font-semibold text-sky-300">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Next Automatic Refresh</span>
                </div>
                <div className="mt-0.5 font-mono-num text-xl font-bold text-white">
                  {dailyCountdown.isDue ? 'Refreshing...' : dailyCountdown.formatted}
                </div>
                <div className="text-[10px] text-slate-400">
                  {isUsingAuthoritativeServerClock() ? 'Synced with server clock' : 'Rolling 24h cycle'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {activeDailyTasks.map((task) => {
              const prog = Math.min(task.target, Math.max(task.progress, save.dailyMissionProgress[task.id] ?? 0));
              const claimed = task.claimed || save.dailyMissionsClaimed.includes(task.id);
              const ready = prog >= task.target && !claimed;
              const rewardKey = getDailyRewardId(save, task.id);
              const pct = Math.round((prog / Math.max(1, task.target)) * 100);

              return (
                <div
                  key={task.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 ${
                    ready
                      ? 'border-emerald-400/50 bg-[#132933] shadow-lg'
                      : claimed
                        ? 'border-emerald-400/25 bg-[#152033]'
                        : 'border-white/10 bg-[#171436]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold uppercase tracking-wider text-amber-300">
                        {DAILY_CATEGORY_LABEL[task.category] ?? task.category}
                      </span>
                      <span
                        className={`font-semibold ${
                          claimed
                            ? 'text-emerald-400'
                            : ready
                              ? 'text-emerald-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {claimed ? 'Claimed' : ready ? 'Ready to Claim' : 'In Progress'}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-white">{task.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-300">{task.description}</p>
                  </div>

                  <div className="mt-4 space-y-3 border-t border-white/10 pt-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between font-mono-num text-xs">
                        <span className="text-slate-300">Progress</span>
                        <span className="font-bold text-amber-300">
                          {prog}/{task.target}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                        <div
                          className={`h-full rounded-full transition-all ${
                            claimed ? 'bg-emerald-400' : ready ? 'bg-amber-400' : 'bg-sky-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono-num text-xs text-emerald-300">
                        +{task.rewardBits} Bits · +{task.rewardXp} XP
                      </div>
                      {claimed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Claimed</span>
                        </span>
                      ) : ready && onClaimDaily ? (
                        <button
                          type="button"
                          disabled={isRewardPending?.(rewardKey)}
                          onClick={() => onClaimDaily(task.id)}
                          className="min-h-[44px] whitespace-nowrap rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                        >
                          {isRewardPending?.(rewardKey) ? 'Claiming...' : 'Claim Reward'}
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">Complete to Claim</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* VIEW 4: UNIFIED UNLOCKABLES GUIDE                                     */}
      {/* ===================================================================== */}
      {hubView === 'unlockables' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#171436] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Equestria Unlockables Registry ({unlockablesOverview.unlockedTotal}/{unlockablesOverview.total})
                </h2>
                <p className="text-xs text-slate-300">
                  Every wearable cosmetic, rare skin, card sleeve, profile banner, frame, title, region, and Equestria Friend in one verified guide.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-slate-950/70 p-1">
                {(['all', 'unlocked', 'locked'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setUnlockableStatusFilter(st)}
                    className={`min-h-[38px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                      unlockableStatusFilter === st
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {st === 'all' ? 'All' : st === 'unlocked' ? 'Unlocked' : 'Locked'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {UNLOCKABLE_CATEGORY_TABS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setUnlockableCat(cat.id)}
                  className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition ${
                    unlockableCat === cat.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'border border-white/10 bg-slate-950/60 text-slate-300 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unlockablesOverview.filtered.map(({ entry, unlocked, progress }) => {
              const pct = Math.round((progress.current / Math.max(1, progress.target)) * 100);
              return (
                <div
                  key={entry.registryKey}
                  className={`flex flex-col justify-between rounded-2xl border p-4 ${
                    unlocked
                      ? 'border-emerald-400/35 bg-[#142530]'
                      : 'border-white/10 bg-[#171436]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-amber-300">
                          {UNLOCKABLE_SOURCE_LABEL[entry.sourceType] ?? entry.sourceType} · {entry.rarity}
                        </div>
                        <h3 className="mt-0.5 truncate font-display text-sm font-bold text-white">
                          {entry.name}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-semibold ${
                          unlocked ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {unlocked ? 'Unlocked' : 'Locked'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{entry.description}</p>
                  </div>

                  <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-slate-300">{entry.requirementText}</span>
                      <span className="font-mono-num shrink-0 font-semibold text-amber-300">
                        {progress.label}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className={`h-full rounded-full ${unlocked ? 'bg-emerald-400' : 'bg-sky-400'}`}
                        style={{ width: `${unlocked ? 100 : pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* VIEW 5: ACHIEVEMENTS & MILESTONES                                     */}
      {/* ===================================================================== */}
      {hubView === 'achievements' && (
        <section className="rounded-2xl border border-white/10 bg-[#171436] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <Award className="h-4 w-4" />
              <span>Achievements &amp; Progression Milestones ({save.unlockedAchievements.length}/{ACHIEVEMENTS.length})</span>
            </div>
            <div className="text-xs text-slate-400">
              Rewards are granted automatically once when each milestone is reached.
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {ACHIEVEMENTS.map((ach) => {
              const unlocked = save.unlockedAchievements.includes(ach.id);
              const prog = ach.progress
                ? ach.progress(save)
                : { current: unlocked ? 1 : 0, target: 1 };
              const progLabel = unlocked ? 'Complete' : `${Math.min(prog.current, prog.target)}/${prog.target}`;
              const pct = Math.round((prog.current / Math.max(1, prog.target)) * 100);
              const linkedTitle = ach.linkedTitleId ? getProfileCosmeticById(ach.linkedTitleId)?.label : null;

              return (
                <div
                  key={ach.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 ${
                    unlocked ? 'border-amber-400/45 bg-amber-500/10' : 'border-white/10 bg-slate-950/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">{ach.title}</span>
                      <span className={`shrink-0 text-[11px] font-semibold ${unlocked ? 'text-amber-300' : 'text-slate-400'}`}>
                        {unlocked ? 'Completed' : 'In Progress'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">{ach.description}</p>
                  </div>

                  <div className="mt-3 space-y-2 border-t border-white/10 pt-2.5">
                    <div className="flex items-center justify-between font-mono-num text-[11px]">
                      <span className="text-slate-400">Progress</span>
                      <span className={unlocked ? 'font-bold text-emerald-300' : 'text-amber-300'}>
                        {progLabel}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                      <div
                        className={`h-full rounded-full ${unlocked ? 'bg-emerald-400' : 'bg-amber-400'}`}
                        style={{ width: `${unlocked ? 100 : pct}%` }}
                      />
                    </div>
                    <div className="font-mono-num text-[11px] text-emerald-300">
                      +{ach.rewardBits} Bits
                      {ach.rewardPacks > 0 ? ` · +${ach.rewardPacks} Pack${ach.rewardPacks > 1 ? 's' : ''}` : ''}
                      {linkedTitle ? ` · Title: "${linkedTitle}"` : ''}
                      {ach.rewardCosmetic ? ` · Cosmetic: ${ach.rewardCosmetic}` : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
