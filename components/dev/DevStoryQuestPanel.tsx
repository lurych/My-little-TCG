import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FastForward,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CAMPAIGN_CHAPTERS, QUESTS } from '../../data/campaign/storyCampaign';
import { EQUESTRIA_NPCS } from '../../data/characters/npcs';
import { EQUESTRIA_LOCATIONS } from '../../data/locations/equestriaLocations';
import { saveDevCmsDraft } from '../../dev/devApiClient';
import {
  DAILY_REFRESH_INTERVAL_MS,
  DAILY_TASK_POOL,
  getActiveDailyTasks,
  recordDailyTaskProgressInSave,
  syncDailyTaskCycle,
} from '../../game/dailyTaskManager';
import {
  advanceQuestsByEvent,
  claimDailyMissionInSave,
  claimQuestReward,
  isQuestReadyToClaim,
  isQuestUnlocked,
} from '../../game/progressionManager';
import { createInitialSaveState } from '../../storage/saveManager';
import type {
  CmsDeveloperStateResponse,
  CmsQuestEntry,
  CmsQuestGroup,
  CmsQuestObjectiveEntry,
  DevAuthStatus,
} from '../../types/devCentre';
import type { PlayerSaveState } from '../../types/rpg';

interface DevStoryQuestPanelProps {
  authStatus?: DevAuthStatus | null;
  cmsState?: CmsDeveloperStateResponse | null;
  onCmsStateUpdated?: (state: CmsDeveloperStateResponse) => void;
  onJumpToPublish?: () => void;
}

const QUEST_GROUP_TABS: Array<{ id: 'ALL' | CmsQuestGroup; label: string }> = [
  { id: 'ALL', label: 'All Quests' },
  { id: 'main', label: 'Main Quests' },
  { id: 'side', label: 'Side Quests' },
  { id: 'npc', label: 'NPC Quests' },
  { id: 'daily', label: 'Daily Tasks' },
  { id: 'repeatable', label: 'Repeatable' },
  { id: 'event', label: 'Special Event' },
];

const OBJECTIVE_KINDS: Array<{ value: CmsQuestObjectiveEntry['kind']; label: string }> = [
  { value: 'talk_npc', label: 'Talk to NPC' },
  { value: 'win_duel', label: 'Win Duel' },
  { value: 'visit_location', label: 'Visit Location' },
  { value: 'discover_poi', label: 'Discover Landmark' },
  { value: 'open_pack', label: 'Open Booster Pack' },
  { value: 'build_deck', label: 'Build Legal Deck' },
  { value: 'collect_cards', label: 'Collect Cards' },
  { value: 'friendship_level', label: 'Reach Friendship Level' },
];

function createFreshTestSave(): PlayerSaveState {
  const base = createInitialSaveState('starter-twilight');
  return {
    ...base,
    avatar: { ...base.avatar, name: 'DevQuestTester' },
  };
}

export const DevStoryQuestPanel: React.FC<DevStoryQuestPanelProps> = ({
  authStatus = null,
  cmsState = null,
  onCmsStateUpdated,
  onJumpToPublish,
}) => {
  const [subTab, setSubTab] = useState<'editor' | 'quest-sim' | 'daily-sim'>('editor');
  const [groupFilter, setGroupFilter] = useState<'ALL' | CmsQuestGroup>('ALL');
  const [search, setSearch] = useState('');
  const [selectedQuestId, setSelectedQuestId] = useState<string>(QUESTS[0]?.id ?? '');
  const [form, setForm] = useState<CmsQuestEntry | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Isolated Quest Progression Simulator state (preserved intact)
  const [testSave, setTestSave] = useState<PlayerSaveState>(() => createFreshTestSave());
  const [simLogs, setSimLogs] = useState<string[]>([
    'Initialized isolated synthetic player save for quest testing.',
  ]);

  // Isolated Daily Task Simulator state (preserved intact)
  const [virtualNowMs, setVirtualNowMs] = useState<number>(() => Date.now());
  const [dailyTestSave, setDailyTestSave] = useState<PlayerSaveState>(() => {
    const base = createFreshTestSave();
    return syncDailyTaskCycle(base, Date.now()).save;
  });
  const [dailyLogs, setDailyLogs] = useState<string[]>([
    'Initialized isolated 24-hour Daily Task simulator.',
  ]);

  const draftQuests = useMemo(() => cmsState?.draft.quests ?? {}, [cmsState]);

  const allQuests = useMemo(() => {
    const map = new Map<string, CmsQuestEntry>();
    QUESTS.forEach((q, idx) => {
      const group: CmsQuestGroup =
        q.type === 'main'
          ? 'main'
          : q.type === 'daily'
            ? 'daily'
            : q.type === 'character'
              ? 'npc'
              : 'side';
      map.set(q.id, {
        id: q.id,
        isCustom: false,
        title: q.title,
        summary: q.summary,
        storyBackground: q.storyBackground ?? '',
        chapter: q.chapter,
        questGroup: group,
        giverNpcId: q.giverNpcId,
        locationId: q.locationId,
        objectives: q.objectives.map((o) => ({ ...o })),
        prerequisites: {
          minChapter: q.unlockRequirements?.minChapter,
          requiredQuestIds: [...(q.unlockRequirements?.requiredQuestIds ?? [])],
          requiredLocations: [...(q.unlockRequirements?.requiredLocations ?? [])],
          requiredNpcId: q.unlockRequirements?.requiredNpcId,
          minFriendshipLevel: q.unlockRequirements?.minFriendshipLevel,
        },
        unlocksQuestIds: [...(q.unlocksQuestIds ?? [])],
        unlocksNpcIds: [...(q.unlocksNpcIds ?? [])],
        rewards: {
          xp: q.rewards.xp,
          bits: q.rewards.bits,
          packs: q.rewards.packs,
          packSetCode: q.rewards.packSetCode,
          friendshipPoints: q.rewards.friendshipPoints,
          unlockCosmetic: q.rewards.unlockCosmetic,
          unlockLocation: q.rewards.unlockLocation,
        },
        order: idx + 1,
        available: true,
        archived: false,
        updatedAt: 0,
      });
    });

    for (const dq of Object.values(draftQuests)) {
      map.set(dq.id, dq);
    }

    return Array.from(map.values()).sort((a, b) => a.chapter - b.chapter || a.order - b.order);
  }, [draftQuests]);

  const filteredQuests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allQuests.filter((item) => {
      if (groupFilter !== 'ALL' && item.questGroup !== groupFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.giverNpcId.toLowerCase().includes(q)
      );
    });
  }, [allQuests, groupFilter, search]);

  const currentQuest = useMemo(
    () => allQuests.find((q) => q.id === selectedQuestId) ?? filteredQuests[0] ?? allQuests[0] ?? null,
    [allQuests, filteredQuests, selectedQuestId]
  );

  const activeForm = form && currentQuest && form.id === currentQuest.id ? form : currentQuest;

  const selectQuest = (q: CmsQuestEntry) => {
    setSelectedQuestId(q.id);
    setForm(structuredClone(q));
    setFeedback(null);
  };

  const handleCreateQuest = (group: CmsQuestGroup = groupFilter === 'ALL' ? 'side' : groupFilter) => {
    const id = `q_${group}_${Date.now().toString(36)}`;
    const fresh: CmsQuestEntry = {
      id,
      isCustom: true,
      title: group === 'side' ? 'New Ponyville Side Quest' : `New ${group.toUpperCase()} Quest`,
      summary: 'Help an Equestria friend complete this objective.',
      storyBackground: 'Enter story dialogue or quest introduction text here.',
      chapter: 1,
      questGroup: group,
      giverNpcId: 'twilight_sparkle',
      locationId: 'ponyville',
      objectives: [
        {
          id: `obj_${Date.now().toString(36)}`,
          description: 'Talk to Twilight Sparkle in Ponyville',
          kind: 'talk_npc',
          targetId: 'twilight_sparkle',
          requiredCount: 1,
        },
      ],
      prerequisites: {},
      unlocksQuestIds: [],
      unlocksNpcIds: [],
      rewards: {
        xp: 120,
        bits: 150,
        packs: 1,
        packSetCode: 'BP01',
      },
      order: allQuests.length + 1,
      available: true,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedQuestId(id);
    setForm(fresh);
    setFeedback(`Created unsaved ${group} quest draft — configure objectives & rewards, then Save Draft.`);
  };

  const handleDuplicateQuest = () => {
    if (!activeForm) return;
    const copyId = `${activeForm.id}_copy_${Date.now().toString(36).slice(-4)}`;
    const dup: CmsQuestEntry = {
      ...structuredClone(activeForm),
      id: copyId,
      isCustom: true,
      title: `${activeForm.title} (Copy)`,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedQuestId(copyId);
    setForm(dup);
    setFeedback(`Duplicated "${activeForm.title}" as draft "${dup.title}". Click Save Draft to persist.`);
  };

  const handleSaveQuest = async (archiveOverride?: boolean) => {
    if (!activeForm || !authStatus?.authenticated || !onCmsStateUpdated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextEntry: CmsQuestEntry = {
        ...activeForm,
        archived: archiveOverride !== undefined ? archiveOverride : activeForm.archived,
        updatedAt: Date.now(),
      };
      const res = await saveDevCmsDraft({
        quests: { ...draftQuests, [nextEntry.id]: nextEntry },
        reason: archiveOverride
          ? `Archived quest "${nextEntry.title}" (completed player records preserved)`
          : `Saved quest draft "${nextEntry.title}"`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(nextEntry);
        setFeedback(`Saved "${nextEntry.title}" to draft. Press IMPORT TO GAME to publish to all players.`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const addObjective = () => {
    if (!activeForm) return;
    const nextObj: CmsQuestObjectiveEntry = {
      id: `obj_${Date.now().toString(36)}`,
      description: 'New quest objective',
      kind: 'win_duel',
      targetId: 'spike',
      requiredCount: 1,
    };
    setForm({ ...activeForm, objectives: [...activeForm.objectives, nextObj] });
  };

  const updateObjective = (idx: number, patch: Partial<CmsQuestObjectiveEntry>) => {
    if (!activeForm) return;
    const next = activeForm.objectives.map((o, i) => (i === idx ? { ...o, ...patch } : o));
    setForm({ ...activeForm, objectives: next });
  };

  const moveObjective = (idx: number, dir: -1 | 1) => {
    if (!activeForm) return;
    const target = idx + dir;
    if (target < 0 || target >= activeForm.objectives.length) return;
    const next = [...activeForm.objectives];
    [next[idx], next[target]] = [next[target], next[idx]];
    setForm({ ...activeForm, objectives: next });
  };

  const removeObjective = (idx: number) => {
    if (!activeForm) return;
    setForm({
      ...activeForm,
      objectives: activeForm.objectives.filter((_, i) => i !== idx),
    });
  };

  // Simulator helpers (preserved)
  const simQuest = useMemo(
    () => QUESTS.find((q) => q.id === selectedQuestId) ?? QUESTS[0],
    [selectedQuestId]
  );
  const pushSimLog = (msg: string) => setSimLogs((prev) => [msg, ...prev].slice(0, 40));
  const pushDailyLog = (msg: string) => setDailyLogs((prev) => [msg, ...prev].slice(0, 40));

  const simulateCompleteSelectedQuestObjectives = () => {
    if (!simQuest) return;
    let next = { ...testSave };
    for (const obj of simQuest.objectives) {
      const evKind =
        obj.kind === 'discover_poi'
          ? 'discover_poi'
          : obj.kind === 'win_duel'
            ? 'win_duel'
            : obj.kind === 'talk_npc'
              ? 'talk_npc'
              : obj.kind === 'open_pack'
                ? 'open_pack'
                : obj.kind === 'build_deck'
                  ? 'build_deck'
                  : 'visit_location';
      for (let i = 0; i < obj.requiredCount; i++) {
        const res = advanceQuestsByEvent(
          next,
          evKind,
          obj.targetId === 'any' ? 'ponyville_fountain' : obj.targetId
        );
        next = res.save;
      }
    }
    setTestSave(next);
    const ready = isQuestReadyToClaim(simQuest, next);
    pushSimLog(
      `Simulated objectives for "${simQuest.title}" -> Ready: ${ready ? 'YES' : 'NO'} (Unlocked: ${isQuestUnlocked(simQuest, next) ? 'YES' : 'NO'}).`
    );
  };

  const simulateClaimSelectedQuest = () => {
    if (!simQuest) return;
    const res = claimQuestReward(testSave, simQuest.id);
    setTestSave(res.save);
    if (res.record) {
      pushSimLog(
        `Claimed "${simQuest.title}": +${res.record.bits} Bits, +${res.record.xp} XP, +${res.record.packs} Pack(s).`
      );
    } else {
      pushSimLog(`Claim blocked for "${simQuest.title}" (not unlocked, incomplete, or already claimed).`);
    }
  };

  const simulateAdvanceDailyClock = (hours: number) => {
    const nextNow = virtualNowMs + hours * 60 * 60 * 1000;
    const synced = syncDailyTaskCycle(dailyTestSave, nextNow);
    setVirtualNowMs(nextNow);
    setDailyTestSave(synced.save);
    const active = getActiveDailyTasks(synced.save);
    pushDailyLog(
      `Advanced virtual clock +${hours}h -> Refreshed: ${synced.refreshed ? 'YES' : 'NO'}. Active: ${active.map((t) => t.title).join(', ')}.`
    );
  };

  const simulateDailyProgress = (kind: 'win_match' | 'open_pack' | 'talk_npc' | 'discover_poi') => {
    const res = recordDailyTaskProgressInSave(dailyTestSave, { kind, amount: 1 }, virtualNowMs);
    setDailyTestSave(res.save);
    pushDailyLog(`Simulated daily event "${kind}" (+1) on isolated test profile.`);
  };

  const simulateClaimDaily = (taskId: string) => {
    const res = claimDailyMissionInSave(dailyTestSave, taskId, virtualNowMs);
    setDailyTestSave(res.save);
    pushDailyLog(
      res.applied
        ? `Claimed daily task ${taskId}: ${res.notifications.join(' · ') || 'Reward granted.'}`
        : `Claim blocked for ${taskId} (${res.alreadyClaimed ? 'already claimed' : 'incomplete'}).`
    );
  };

  const activeDailyTasks = getActiveDailyTasks(dailyTestSave);
  const nextRefreshMs = dailyTestSave.dailyTaskState?.nextRefreshAt ?? virtualNowMs + DAILY_REFRESH_INTERVAL_MS;
  const remainingHrs = Math.max(0, (nextRefreshMs - virtualNowMs) / (60 * 60 * 1000)).toFixed(1);

  return (
    <div className="space-y-4">
      {/* Top Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="text-xs text-slate-300 tabular-nums">
          Quests <strong className="text-white">{allQuests.length}</strong> · Chapters{' '}
          <strong className="text-white">{CAMPAIGN_CHAPTERS.length}</strong> · Daily Pool{' '}
          <strong className="text-white">{DAILY_TASK_POOL.length}</strong> · Draft Edits{' '}
          <strong className="text-amber-300">{Object.keys(draftQuests).length}</strong>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            { id: 'editor', label: 'Quest & Side Quest Editor' },
            { id: 'quest-sim', label: 'Quest Simulator' },
            { id: 'daily-sim', label: 'Daily 24h Simulator' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold ${
                subTab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-white/10 bg-[#121530] text-slate-300 hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {subTab === 'editor' && (
        <>
          {/* Category Filter + Create Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {QUEST_GROUP_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGroupFilter(tab.id)}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold ${
                    groupFilter === tab.id
                      ? 'bg-amber-500/20 border border-amber-400/45 text-amber-200'
                      : 'border border-white/10 bg-[#121530] text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleCreateQuest('side')}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-4 w-4" />
                <span>Create Quest</span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left Quest List */}
            <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden flex flex-col">
              <div className="border-b border-white/10 p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search quests, NPCs, summaries..."
                    className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] pl-8 pr-3 text-xs text-white"
                  />
                </div>
              </div>
              <div className="max-h-[580px] flex-1 divide-y divide-white/5 overflow-y-auto">
                {filteredQuests.map((q) => {
                  const sel = activeForm?.id === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => selectQuest(q)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs ${
                        sel ? 'bg-amber-500/15 text-white' : 'hover:bg-white/5 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">
                          {q.title} {q.isCustom ? '(Custom)' : ''}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          Ch.{q.chapter} · {q.questGroup.toUpperCase()} · {q.objectives.length} obj · {q.rewards.bits} Bits
                          {q.archived ? ' · ARCHIVED' : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Quest Visual Editor */}
            <div className="lg:col-span-8 space-y-4">
              {activeForm && (
                <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
                  {/* Editor Action Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] text-amber-300">
                        {activeForm.id} · {activeForm.questGroup.toUpperCase()}
                      </div>
                      <h3 className="truncate text-base font-bold text-white">{activeForm.title}</h3>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={handleDuplicateQuest}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPreview((v) => !v)}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{showPreview ? 'Hide Preview' : 'Preview'}</span>
                      </button>
                      {onJumpToPublish && (
                        <button
                          type="button"
                          onClick={onJumpToPublish}
                          className="flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <span>Publish Hub</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {showPreview && (
                    <div className="rounded-lg border border-amber-400/35 bg-[#0b0d1f] p-3 space-y-2">
                      <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                        In-Game Quest Card Preview
                      </div>
                      <div className="text-sm font-bold text-white">{activeForm.title}</div>
                      <p className="text-slate-300">{activeForm.summary}</p>
                      <div className="space-y-1 pt-1">
                        {activeForm.objectives.map((o) => (
                          <div key={o.id} className="text-[11px] text-slate-200">
                            ☐ {o.description} (0/{o.requiredCount})
                          </div>
                        ))}
                      </div>
                      <div className="font-mono text-[11px] text-amber-200 pt-1">
                        Rewards: +{activeForm.rewards.bits} Bits · +{activeForm.rewards.xp} XP
                        {activeForm.rewards.packs ? ` · +${activeForm.rewards.packs} Pack(s)` : ''}
                      </div>
                    </div>
                  )}

                  {/* Basic Info */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-slate-300">Quest Name</label>
                      <input
                        type="text"
                        value={activeForm.title}
                        onChange={(e) => setForm({ ...activeForm, title: e.target.value })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-300">Category</label>
                        <select
                          value={activeForm.questGroup}
                          onChange={(e) =>
                            setForm({ ...activeForm, questGroup: e.target.value as CmsQuestGroup })
                          }
                          className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2 text-xs text-white"
                        >
                          <option value="main">Main Quest</option>
                          <option value="side">Side Quest</option>
                          <option value="npc">NPC Quest</option>
                          <option value="daily">Daily Task</option>
                          <option value="repeatable">Repeatable</option>
                          <option value="event">Special Event</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300">Chapter #</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={activeForm.chapter}
                          onChange={(e) =>
                            setForm({ ...activeForm, chapter: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 font-mono text-xs text-white tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-300">Quest Description / Summary</label>
                    <textarea
                      rows={2}
                      value={activeForm.summary}
                      onChange={(e) => setForm({ ...activeForm, summary: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-slate-300">Quest Giver NPC</label>
                      <select
                        value={activeForm.giverNpcId}
                        onChange={(e) => setForm({ ...activeForm, giverNpcId: e.target.value })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                      >
                        {EQUESTRIA_NPCS.map((npc) => (
                          <option key={npc.id} value={npc.id}>
                            {npc.name} ({npc.id})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-300">Location Requirement</label>
                      <select
                        value={activeForm.locationId ?? ''}
                        onChange={(e) =>
                          setForm({ ...activeForm, locationId: e.target.value || undefined })
                        }
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                      >
                        <option value="">Any Location</option>
                        {EQUESTRIA_LOCATIONS.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Objectives Builder (Add / Remove / Reorder) */}
                  <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                        Objectives ({activeForm.objectives.length})
                      </span>
                      <button
                        type="button"
                        onClick={addObjective}
                        className="flex min-h-[30px] items-center gap-1 rounded border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Objective</span>
                      </button>
                    </div>

                    {activeForm.objectives.map((obj, idx) => (
                      <div key={obj.id} className="grid gap-2 sm:grid-cols-12 items-center border-t border-white/5 pt-2">
                        <input
                          type="text"
                          value={obj.description}
                          onChange={(e) => updateObjective(idx, { description: e.target.value })}
                          placeholder="Objective label"
                          className="sm:col-span-5 min-h-[34px] rounded border border-white/15 bg-[#121530] px-2.5 text-xs text-white"
                        />
                        <select
                          value={obj.kind}
                          onChange={(e) =>
                            updateObjective(idx, { kind: e.target.value as CmsQuestObjectiveEntry['kind'] })
                          }
                          className="sm:col-span-3 min-h-[34px] rounded border border-white/15 bg-[#121530] px-2 text-xs text-white"
                        >
                          {OBJECTIVE_KINDS.map((k) => (
                            <option key={k.value} value={k.value}>
                              {k.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={obj.targetId}
                          onChange={(e) => updateObjective(idx, { targetId: e.target.value })}
                          placeholder="targetId / any"
                          className="sm:col-span-2 min-h-[34px] rounded border border-white/15 bg-[#121530] px-2 font-mono text-[11px] text-white"
                        />
                        <div className="sm:col-span-2 flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={obj.requiredCount}
                            onChange={(e) =>
                              updateObjective(idx, { requiredCount: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="w-12 min-h-[34px] rounded border border-white/15 bg-[#121530] px-1.5 text-center font-mono text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => moveObjective(idx, -1)}
                            className="p-1 text-slate-400 hover:text-white"
                            aria-label="Move objective up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveObjective(idx, 1)}
                            className="p-1 text-slate-400 hover:text-white"
                            aria-label="Move objective down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeObjective(idx)}
                            className="p-1 text-rose-400 hover:text-rose-300"
                            aria-label="Remove objective"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Rewards Editor */}
                  <div className="grid gap-3 sm:grid-cols-4 border-t border-white/10 pt-3">
                    <div>
                      <label className="block text-[11px] text-slate-300">Reward Bits</label>
                      <input
                        type="number"
                        min={0}
                        value={activeForm.rewards.bits}
                        onChange={(e) =>
                          setForm({
                            ...activeForm,
                            rewards: { ...activeForm.rewards, bits: Math.max(0, Number(e.target.value) || 0) },
                          })
                        }
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 font-mono text-xs text-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-300">Reward XP</label>
                      <input
                        type="number"
                        min={0}
                        value={activeForm.rewards.xp}
                        onChange={(e) =>
                          setForm({
                            ...activeForm,
                            rewards: { ...activeForm.rewards, xp: Math.max(0, Number(e.target.value) || 0) },
                          })
                        }
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 font-mono text-xs text-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-300">Reward Packs</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={activeForm.rewards.packs ?? 0}
                        onChange={(e) =>
                          setForm({
                            ...activeForm,
                            rewards: { ...activeForm.rewards, packs: Math.max(0, Number(e.target.value) || 0) },
                          })
                        }
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 font-mono text-xs text-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-300">Unlock Cosmetic ID</label>
                      <input
                        type="text"
                        value={activeForm.rewards.unlockCosmetic ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...activeForm,
                            rewards: { ...activeForm.rewards, unlockCosmetic: e.target.value || undefined },
                          })
                        }
                        placeholder="Optional ID"
                        className="mt-1 min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-xs text-white"
                      />
                    </div>
                  </div>

                  {/* Bottom Save / Archive Bar */}
                  <div className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      disabled={!authStatus?.authenticated || saving}
                      onClick={() => void handleSaveQuest(!activeForm.archived)}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-40"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{activeForm.archived ? 'Restore Quest' : 'Archive Quest'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!authStatus?.authenticated || saving}
                      onClick={() => void handleSaveQuest()}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Draft'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {subTab === 'quest-sim' && (
        <div className="grid gap-4 lg:grid-cols-12 text-xs">
          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">Isolated Quest Chain Simulator</span>
              <button
                type="button"
                onClick={() => {
                  setTestSave(createFreshTestSave());
                  setSimLogs(['Reset synthetic quest test profile to fresh Level 1 state.']);
                }}
                className="flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-white/5"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Test Save</span>
              </button>
            </div>
            <div className="font-mono text-[11px] text-slate-300 tabular-nums">
              Test Save: Lv.{testSave.level} · {testSave.bits} Bits · {testSave.completedQuests.length}/{QUESTS.length}{' '}
              Quests Done
            </div>
            <select
              value={selectedQuestId}
              onChange={(e) => setSelectedQuestId(e.target.value)}
              className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
            >
              {QUESTS.map((q) => (
                <option key={q.id} value={q.id}>
                  Ch.{q.chapter} [{q.type}] {q.title} {testSave.completedQuests.includes(q.id) ? '(CLAIMED)' : ''}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={simulateCompleteSelectedQuestObjectives}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Simulate Objectives</span>
              </button>
              <button
                type="button"
                onClick={simulateClaimSelectedQuest}
                className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Test Reward Claim</span>
              </button>
            </div>
          </div>
          <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
            <div className="font-mono text-[10px] font-bold uppercase text-slate-400">Simulation Trace</div>
            <div className="max-h-64 overflow-y-auto space-y-1 font-mono text-[11px] text-slate-200">
              {simLogs.map((l, i) => (
                <div key={i}>• {l}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'daily-sim' && (
        <div className="grid gap-4 lg:grid-cols-12 text-xs">
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Clock className="h-4 w-4 text-amber-300" />
                <span>Virtual Clock: {new Date(virtualNowMs).toLocaleString()}</span>
              </div>
              <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                Next 24h Refresh in {remainingHrs}h
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => simulateAdvanceDailyClock(6)}
                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 font-semibold text-white hover:bg-white/10"
              >
                <FastForward className="h-3.5 w-3.5 text-sky-300" />
                <span>+6 Hours</span>
              </button>
              <button
                type="button"
                onClick={() => simulateAdvanceDailyClock(24)}
                className="flex min-h-[36px] items-center gap-1 rounded-lg bg-amber-500 px-3 font-bold text-slate-950 hover:bg-amber-400"
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>+24h Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => simulateAdvanceDailyClock(72)}
                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 font-semibold text-white hover:bg-white/10"
              >
                <FastForward className="h-3.5 w-3.5 text-purple-300" />
                <span>+72h Offline</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
              {(['win_match', 'open_pack', 'talk_npc', 'discover_poi'] as const).map((ev) => (
                <button
                  key={ev}
                  type="button"
                  onClick={() => simulateDailyProgress(ev)}
                  className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                >
                  +1 {ev}
                </button>
              ))}
            </div>

            <div className="space-y-2 pt-1">
              {activeDailyTasks.map((dt) => (
                <div
                  key={dt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0b0d1f] p-3"
                >
                  <div>
                    <div className="font-semibold text-white">{dt.title}</div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                      Progress {dt.progress}/{dt.target} · +{dt.rewardBits} Bits · +{dt.rewardXp} XP
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => simulateClaimDaily(dt.id)}
                    className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    Test Claim
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Daily Cycle Event Log</span>
            </div>
            <div className="max-h-80 overflow-y-auto space-y-1 font-mono text-[11px] text-slate-300">
              {dailyLogs.map((l, i) => (
                <div key={i}>• {l}</div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
