import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  GitBranch,
  Plus,
  Save,
} from 'lucide-react';
import { CAMPAIGN_CHAPTERS, QUESTS } from '../../data/campaign/storyCampaign';
import { EQUESTRIA_NPCS } from '../../data/characters/npcs';
import { SLEEVE_CATALOG } from '../../data/cosmetics/sleeveCatalog';
import { saveDevCmsDraft } from '../../dev/devApiClient';
import type {
  CmsDeveloperStateResponse,
  CmsStoryArcEntry,
  CmsStoryChapterEntry,
  DevAuthStatus,
} from '../../types/devCentre';

interface DevStorylineEditorPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
}

export const DevStorylineEditorPanel: React.FC<DevStorylineEditorPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
}) => {
  const [selectedChapterNum, setSelectedChapterNum] = useState<number>(1);
  const [form, setForm] = useState<CmsStoryChapterEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const draftChapters = useMemo(() => cmsState?.draft.storyChapters ?? {}, [cmsState]);
  const draftArcs = useMemo(() => cmsState?.draft.storyArcs ?? {}, [cmsState]);
  const draftQuests = useMemo(() => cmsState?.draft.quests ?? {}, [cmsState]);
  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);

  const allQuests = useMemo(() => {
    const map = new Map<string, { id: string; title: string; type: string; chapter: number }>();
    for (const q of QUESTS) {
      map.set(q.id, { id: q.id, title: q.title, type: q.type, chapter: q.chapter });
    }
    for (const q of Object.values(draftQuests)) {
      map.set(q.id, { id: q.id, title: q.title, type: q.questGroup, chapter: q.chapter });
    }
    return Array.from(map.values());
  }, [draftQuests]);

  const allChapters = useMemo(() => {
    const map = new Map<number, CmsStoryChapterEntry>();
    for (const ch of CAMPAIGN_CHAPTERS) {
      map.set(ch.number, {
        number: ch.number,
        arcId: 'arc_harmony_archive',
        isCustom: false,
        title: ch.title,
        subtitle: ch.subtitle,
        synopsis: ch.synopsis,
        purpose: ch.purpose ?? '',
        unlockRequirementText: ch.unlockRequirementText ?? '',
        nextChapterUnlockSummary: ch.nextChapterUnlockSummary ?? '',
        questIds: [...ch.questIds],
        sideQuestIds: [...(ch.sideQuestIds ?? [])],
        bossNpcId: ch.bossNpcId,
        bossDeckName: ch.bossDeckName,
        completionRewardPacks: ch.completionRewardPacks,
        completionRewardSleeve: ch.completionRewardSleeve,
        order: ch.number,
        archived: false,
        updatedAt: 0,
      });
    }
    for (const ch of Object.values(draftChapters)) {
      map.set(ch.number, ch);
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order || a.number - b.number);
  }, [draftChapters]);

  const allArcs = useMemo(() => {
    const defaultArc: CmsStoryArcEntry = {
      id: 'arc_harmony_archive',
      title: 'The Harmony Archive Saga',
      description: 'Core Equestria campaign chapters spanning Ponyville, Cloudsdale, Canterlot, Everfree, and the Crystal Empire.',
      order: 1,
      chapterNumbers: allChapters.filter((c) => c.arcId === 'arc_harmony_archive').map((c) => c.number),
      archived: false,
      updatedAt: 0,
    };
    const map = new Map<string, CmsStoryArcEntry>([[defaultArc.id, defaultArc]]);
    for (const a of Object.values(draftArcs)) {
      map.set(a.id, a);
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order);
  }, [allChapters, draftArcs]);

  const currentChapter = useMemo(
    () => allChapters.find((c) => c.number === selectedChapterNum) ?? allChapters[0] ?? null,
    [allChapters, selectedChapterNum]
  );
  const activeForm =
    form && currentChapter && form.number === currentChapter.number ? form : currentChapter;

  // Storyline integrity diagnostics
  const storylineWarnings = useMemo(() => {
    const warnings: string[] = [];
    const questIds = new Set(allQuests.map((q) => q.id));
    const npcIds = new Set([
      ...EQUESTRIA_NPCS.map((n) => n.id),
      ...Object.keys(cmsState?.draft.npcs ?? {}),
    ]);
    for (const ch of allChapters) {
      if (ch.archived) continue;
      if (!ch.questIds.length) {
        warnings.push(`Chapter ${ch.number} ("${ch.title}") has no main story missions linked.`);
      }
      for (const qid of ch.questIds) {
        if (!questIds.has(qid)) {
          warnings.push(`Chapter ${ch.number} references missing quest "${qid}".`);
        }
      }
      if (ch.bossNpcId && !npcIds.has(ch.bossNpcId)) {
        warnings.push(`Chapter ${ch.number} references missing boss NPC "${ch.bossNpcId}".`);
      }
    }
    return warnings;
  }, [allChapters, allQuests, cmsState]);

  const handleCreateChapter = () => {
    const nextNum = Math.max(0, ...allChapters.map((c) => c.number)) + 1;
    const fresh: CmsStoryChapterEntry = {
      number: nextNum,
      arcId: allArcs[0]?.id ?? 'arc_harmony_archive',
      isCustom: true,
      title: `Chapter ${nextNum}: New Equestria Adventure`,
      subtitle: 'Expansion Story Arc',
      synopsis: 'Describe the main story events and conflict for this new chapter.',
      purpose: 'Continue the Equestria storyline with new challenges.',
      unlockRequirementText: `Complete Chapter ${Math.max(1, nextNum - 1)}.`,
      nextChapterUnlockSummary: 'Unlocks exclusive expansion rewards upon completion.',
      questIds: [],
      sideQuestIds: [],
      bossNpcId: 'twilight_sparkle',
      bossDeckName: 'Elements of Magic',
      completionRewardPacks: 3,
      completionRewardSleeve: SLEEVE_CATALOG[0]?.id ?? 'Twilight Starlight Sleeve',
      order: nextNum,
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedChapterNum(nextNum);
    setForm(fresh);
    setFeedback(`Created Chapter ${nextNum} draft — edit details and click Save Chapter Draft.`);
  };

  const handleSaveChapter = async () => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextChapter: CmsStoryChapterEntry = {
        ...activeForm,
        updatedAt: Date.now(),
      };
      const nextMap = {
        ...draftChapters,
        [String(nextChapter.number)]: nextChapter,
      };
      const res = await saveDevCmsDraft({
        storyChapters: nextMap,
        reason: `Saved Chapter ${nextChapter.number} ("${nextChapter.title}") draft`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(nextChapter);
        setFeedback(`Saved Chapter ${nextChapter.number} to draft. Existing player progress is preserved.`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMoveChapterOrder = async (ch: CmsStoryChapterEntry, dir: -1 | 1) => {
    if (!authStatus?.authenticated) return;
    const nextOrder = Math.max(1, ch.order + dir);
    const updated: CmsStoryChapterEntry = { ...ch, order: nextOrder, updatedAt: Date.now() };
    const res = await saveDevCmsDraft({
      storyChapters: { ...draftChapters, [String(ch.number)]: updated },
      reason: `Reordered Chapter ${ch.number} to position ${nextOrder}`,
    });
    if (res.ok) {
      onCmsStateUpdated(res.data.state);
    }
  };

  const toggleMissionInChapter = (questId: string, field: 'questIds' | 'sideQuestIds') => {
    if (!activeForm) return;
    const list = activeForm[field];
    const nextList = list.includes(questId) ? list.filter((id) => id !== questId) : [...list, questId];
    setForm({ ...activeForm, [field]: nextList });
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-300 tabular-nums">
          <span>Story Arcs <strong className="text-white">{allArcs.length}</strong></span>
          <span>·</span>
          <span>Chapters <strong className="text-white">{allChapters.length}</strong></span>
          <span>·</span>
          <span>
            Path Integrity{' '}
            <strong className={storylineWarnings.length === 0 ? 'text-emerald-300' : 'text-amber-300'}>
              {storylineWarnings.length === 0 ? 'Clean' : `${storylineWarnings.length} Warning(s)`}
            </strong>
          </span>
        </div>
        <button
          type="button"
          onClick={handleCreateChapter}
          className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          <Plus className="h-4 w-4" />
          <span>New Story Chapter</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {storylineWarnings.length > 0 && (
        <div className="rounded-lg border border-amber-400/35 bg-amber-950/25 p-3 space-y-1 text-xs text-amber-200">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4" />
            <span>Storyline Progression Checks</span>
          </div>
          {storylineWarnings.map((w, i) => (
            <div key={i} className="text-[11px] text-amber-100/90">• {w}</div>
          ))}
        </div>
      )}

      {/* Visual Progression Graph */}
      <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
        <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
          <GitBranch className="h-3.5 w-3.5" />
          <span>Visual Storyline Flow</span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {allChapters.map((ch, idx) => (
            <React.Fragment key={ch.number}>
              <button
                type="button"
                onClick={() => {
                  setSelectedChapterNum(ch.number);
                  setForm({ ...ch });
                  setFeedback(null);
                }}
                className={`min-w-[165px] shrink-0 rounded-lg border p-2.5 text-left transition ${
                  activeForm?.number === ch.number
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-white/10 bg-[#0b0d1f] hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] text-amber-300">
                  <span>CH. {ch.number}</span>
                  <span>{ch.questIds.length} Main · {ch.sideQuestIds.length} Side</span>
                </div>
                <div className="mt-0.5 truncate text-xs font-bold text-white">{ch.title}</div>
                <div className="truncate text-[10px] text-slate-400">Boss: {ch.bossNpcId}</div>
              </button>
              {idx < allChapters.length - 1 && (
                <span className="shrink-0 font-mono text-xs text-slate-500">→</span>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Chapter Ordering List */}
        <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
          <div className="border-b border-white/10 px-3 py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Chapters Sequence
          </div>
          <div className="divide-y divide-white/5">
            {allChapters.map((ch) => (
              <div
                key={ch.number}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                  activeForm?.number === ch.number ? 'bg-amber-500/15' : 'hover:bg-white/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChapterNum(ch.number);
                    setForm({ ...ch });
                    setFeedback(null);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate font-semibold text-white">{ch.title}</div>
                  <div className="truncate font-mono text-[10px] text-slate-400">
                    Order #{ch.order} · {ch.completionRewardPacks} Packs
                  </div>
                </button>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label={`Move Chapter ${ch.number} up`}
                    disabled={!authStatus?.authenticated}
                    onClick={() => void handleMoveChapterOrder(ch, -1)}
                    className="flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-[#0b0d1f] text-slate-300 hover:bg-white/10 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move Chapter ${ch.number} down`}
                    disabled={!authStatus?.authenticated}
                    onClick={() => void handleMoveChapterOrder(ch, 1)}
                    className="flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-[#0b0d1f] text-slate-300 hover:bg-white/10 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Chapter Editor */}
        <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
          {activeForm && (
            <>
              <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                <BookOpen className="h-4 w-4 text-amber-300" />
                <span className="font-bold text-white">
                  Editing Chapter {activeForm.number} {activeForm.isCustom ? '(Custom Chapter)' : ''}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-300">Chapter Title</label>
                  <input
                    type="text"
                    value={activeForm.title}
                    onChange={(e) => setForm({ ...activeForm, title: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Subtitle</label>
                  <input
                    type="text"
                    value={activeForm.subtitle}
                    onChange={(e) => setForm({ ...activeForm, subtitle: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-300">Story Synopsis</label>
                <textarea
                  rows={3}
                  value={activeForm.synopsis}
                  onChange={(e) => setForm({ ...activeForm, synopsis: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-slate-300">Unlock Requirement Description</label>
                  <input
                    type="text"
                    value={activeForm.unlockRequirementText}
                    onChange={(e) => setForm({ ...activeForm, unlockRequirementText: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Chapter Boss NPC</label>
                  <select
                    value={activeForm.bossNpcId}
                    onChange={(e) => setForm({ ...activeForm, bossNpcId: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  >
                    {EQUESTRIA_NPCS.map((npc) => (
                      <option key={npc.id} value={npc.id}>
                        {npc.name} ({npc.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] text-slate-300">Completion Packs Reward</label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    value={activeForm.completionRewardPacks}
                    onChange={(e) =>
                      setForm({ ...activeForm, completionRewardPacks: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 font-mono text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Completion Sleeve Reward</label>
                  <select
                    value={activeForm.completionRewardSleeve}
                    onChange={(e) => setForm({ ...activeForm, completionRewardSleeve: e.target.value })}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-xs text-white"
                  >
                    {SLEEVE_CATALOG.map((sl) => (
                      <option key={sl.id} value={sl.id}>
                        {sl.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Story Illustration Asset</label>
                  <select
                    value={activeForm.illustrationAssetId ?? ''}
                    onChange={(e) =>
                      setForm({ ...activeForm, illustrationAssetId: e.target.value || undefined })
                    }
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-xs text-white"
                  >
                    <option value="">None</option>
                    {assets
                      .filter((a) => a.status !== 'archived')
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Linked Main Story Missions */}
              <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-400">
                  Assigned Main Story Missions ({activeForm.questIds.length})
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {allQuests.map((q) => {
                    const checked = activeForm.questIds.includes(q.id);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => toggleMissionInChapter(q.id, 'questIds')}
                        className={`rounded-md border px-2 py-1 text-[11px] transition ${
                          checked
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {q.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || saving}
                  onClick={() => void handleSaveChapter()}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Chapter Draft'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
