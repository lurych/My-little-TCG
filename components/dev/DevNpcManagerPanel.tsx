import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { QUESTS } from '../../data/campaign/storyCampaign';
import { EQUESTRIA_NPCS } from '../../data/characters/npcs';
import { EQUESTRIA_LOCATIONS } from '../../data/locations/equestriaLocations';
import {
  getCmsAssetPreviewUrl,
  saveDevCmsDraft,
  uploadDevCmsAsset,
} from '../../dev/devApiClient';
import type {
  CmsDeveloperStateResponse,
  CmsNpcDialogueNode,
  CmsNpcEntry,
  DevAuthStatus,
} from '../../types/devCentre';
import type { NpcCharacter } from '../../types/rpg';
import { NpcPortrait } from '../NpcPortrait';
import { prepareImageFileForUpload } from './cmsImageUploadHelper';

interface DevNpcManagerPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
}

export const DevNpcManagerPanel: React.FC<DevNpcManagerPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [selectedNpcId, setSelectedNpcId] = useState<string>(EQUESTRIA_NPCS[0]?.id ?? 'twilight_sparkle');
  const [form, setForm] = useState<CmsNpcEntry | null>(null);
  const [previewNodeId, setPreviewNodeId] = useState<string>('root');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const draftNpcs = useMemo(() => cmsState?.draft.npcs ?? {}, [cmsState]);
  const draftQuests = useMemo(() => cmsState?.draft.quests ?? {}, [cmsState]);
  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);

  const allQuests = useMemo(() => {
    const map = new Map<string, { id: string; title: string }>();
    for (const q of QUESTS) map.set(q.id, { id: q.id, title: q.title });
    for (const q of Object.values(draftQuests)) map.set(q.id, { id: q.id, title: q.title });
    return Array.from(map.values());
  }, [draftQuests]);

  const allNpcs = useMemo(() => {
    const map = new Map<string, CmsNpcEntry>();
    for (const n of EQUESTRIA_NPCS) {
      map.set(n.id, {
        id: n.id,
        isCustom: false,
        name: n.name,
        title: n.title,
        bio: n.bio ?? '',
        personality: n.personality,
        homeLocation: n.homeLocation,
        ponyType: n.ponyType,
        coatColor: n.coatColor,
        maneColor: n.maneColor,
        accentColor: n.accentColor,
        portraitCardId: n.portraitCardId,
        portraitImageUrl: n.portraitImageUrl,
        portraitFocalX: n.portraitFocalX,
        portraitFocalY: n.portraitFocalY,
        portraitScale: n.portraitScale,
        deckName: n.deckName,
        deckId: n.deckId,
        aiDifficulty: n.aiDifficulty,
        aiPersonality: n.aiPersonality,
        companionBonus: n.companionBonus,
        questGiverBehavior: 'always',
        assignedQuestIds: [...(n.questIds ?? [])],
        greetings: {
          default: n.greetings.default,
          highFriendship: n.greetings.highFriendship,
          chapter2: n.greetings.chapter2,
        },
        dialogueTree: structuredClone(n.dialogueTree ?? {}),
        archived: false,
        updatedAt: 0,
      });
    }
    for (const entry of Object.values(draftNpcs)) {
      const baseEntry = map.get(entry.id);
      map.set(entry.id, {
        ...entry,
        portraitImageUrl: entry.portraitImageUrl || baseEntry?.portraitImageUrl,
      });
    }
    return Array.from(map.values());
  }, [draftNpcs]);

  const filteredNpcs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allNpcs.filter((n) =>
      !q
        ? true
        : n.name.toLowerCase().includes(q) ||
          n.title.toLowerCase().includes(q) ||
          n.homeLocation.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q)
    );
  }, [allNpcs, search]);

  const currentNpc = useMemo(
    () => allNpcs.find((n) => n.id === selectedNpcId) ?? filteredNpcs[0] ?? allNpcs[0] ?? null,
    [allNpcs, filteredNpcs, selectedNpcId]
  );

  const activeForm = form && currentNpc && form.id === currentNpc.id ? form : currentNpc;

  const selectNpc = (npc: CmsNpcEntry) => {
    setSelectedNpcId(npc.id);
    setForm(structuredClone(npc));
    setPreviewNodeId('root');
    setFeedback(null);
  };

  const handleCreateNpc = () => {
    const id = `npc_custom_${Date.now().toString(36)}`;
    const fresh: CmsNpcEntry = {
      id,
      isCustom: true,
      name: 'New Equestria Guide',
      title: 'Traveling Archivist',
      bio: 'A friendly traveler bringing side quests and stories to Ponyville.',
      personality: 'Warm, curious storyteller.',
      homeLocation: 'ponyville',
      ponyType: 'Unicorn',
      coatColor: '#c084fc',
      maneColor: '#312e81',
      accentColor: '#f59e0b',
      deckName: 'Elements of Magic',
      deckId: 'starter-twilight',
      aiDifficulty: 'Intermediate',
      aiPersonality: 'Balanced',
      companionBonus: '+10 Bits on Story matches.',
      questGiverBehavior: 'always',
      assignedQuestIds: [],
      greetings: {
        default: 'Hello traveler! Ready for a new quest in Equestria?',
        highFriendship: 'Always wonderful to share a match with my closest friend!',
      },
      dialogueTree: {
        root: {
          id: 'root',
          speaker: 'New Equestria Guide',
          mood: 'warm',
          text: 'Welcome! I have a story to share about the Harmony Archive.',
          choices: [{ text: 'Tell me more!', nextNodeId: 'story', friendshipDelta: 20 }],
        },
        story: {
          id: 'story',
          speaker: 'New Equestria Guide',
          mood: 'excited',
          text: 'Ancient cards still shimmer across Ponyville and Canterlot—let us uncover them together!',
          rewardBits: 20,
        },
      },
      archived: false,
      updatedAt: Date.now(),
    };
    setSelectedNpcId(id);
    setForm(fresh);
    setPreviewNodeId('root');
    setFeedback('Created unsaved NPC draft — upload a portrait and click Save NPC Draft.');
  };

  const handleUploadPortrait = async (file: File) => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const prepared = await prepareImageFileForUpload(file);
      const res = await uploadDevCmsAsset({
        name: `${activeForm.name} Portrait`,
        category: 'npc_portrait',
        fileName: prepared.fileName,
        dataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        assignedTargetType: 'npc',
        assignedTargetId: activeForm.id,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm({ ...activeForm, portraitAssetId: res.data.asset.id });
        setFeedback(`Uploaded portrait "${res.data.asset.name}". Click Save NPC Draft to keep.`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } catch (err) {
      setFeedback(`Error: ${err instanceof Error ? err.message : 'Upload failed.'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNpc = async () => {
    if (!activeForm || !authStatus?.authenticated) return;
    setSaving(true);
    setFeedback(null);
    try {
      const nextNpc: CmsNpcEntry = {
        ...activeForm,
        updatedAt: Date.now(),
      };
      const res = await saveDevCmsDraft({
        npcs: { ...draftNpcs, [nextNpc.id]: nextNpc },
        reason: `Saved NPC "${nextNpc.name}" (${nextNpc.id}) draft`,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setForm(nextNpc);
        setFeedback(`Saved NPC "${nextNpc.name}" to draft (existing NPC ID and quest links preserved).`);
      } else {
        setFeedback(`Error: ${res.error}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const updateDialogueNode = (nodeId: string, patch: Partial<CmsNpcDialogueNode>) => {
    if (!activeForm) return;
    const existing = activeForm.dialogueTree[nodeId];
    if (!existing) return;
    setForm({
      ...activeForm,
      dialogueTree: {
        ...activeForm.dialogueTree,
        [nodeId]: { ...existing, ...patch },
      },
    });
  };

  const addDialogueNode = () => {
    if (!activeForm) return;
    const newId = `node_${Object.keys(activeForm.dialogueTree).length + 1}`;
    setForm({
      ...activeForm,
      dialogueTree: {
        ...activeForm.dialogueTree,
        [newId]: {
          id: newId,
          speaker: activeForm.name,
          mood: 'warm',
          text: 'Enter NPC dialogue line here...',
          choices: [],
        },
      },
    });
  };

  const removeDialogueNode = (nodeId: string) => {
    if (!activeForm || nodeId === 'root') return;
    const nextTree = { ...activeForm.dialogueTree };
    delete nextTree[nodeId];
    setForm({ ...activeForm, dialogueTree: nextTree });
    if (previewNodeId === nodeId) setPreviewNodeId('root');
  };

  const linkedPortraitAsset = useMemo(
    () => (activeForm?.portraitAssetId ? assets.find((a) => a.id === activeForm.portraitAssetId) ?? null : null),
    [activeForm, assets]
  );

  const previewNpcObj: NpcCharacter | null = activeForm
    ? {
        id: activeForm.id,
        name: activeForm.name,
        title: activeForm.title,
        homeLocation: activeForm.homeLocation as NpcCharacter['homeLocation'],
        ponyType: activeForm.ponyType,
        coatColor: activeForm.coatColor,
        maneColor: activeForm.maneColor,
        accentColor: activeForm.accentColor,
        personality: activeForm.personality,
        bio: activeForm.bio,
        portraitCardId: activeForm.portraitCardId,
        portraitImageUrl: activeForm.portraitImageUrl,
        portraitFocalX: activeForm.portraitFocalX,
        portraitFocalY: activeForm.portraitFocalY,
        portraitScale: activeForm.portraitScale,
        deckName: activeForm.deckName,
        deckId: activeForm.deckId,
        aiDifficulty: activeForm.aiDifficulty,
        aiPersonality: activeForm.aiPersonality,
        companionBonus: activeForm.companionBonus,
        companionUnlockLevel: 2,
        cardRewardAtLevel3: 'BP01-SR01',
        cardRewardAtLevel5: 'BP01-CR01',
        greetings: activeForm.greetings,
        dialogueTree: activeForm.dialogueTree,
      }
    : null;

  const assignedPortraitFileName = linkedPortraitAsset
    ? linkedPortraitAsset.originalFileName || linkedPortraitAsset.name
    : activeForm?.portraitImageUrl
      ? activeForm.portraitImageUrl.split('/').pop() ?? activeForm.portraitImageUrl
      : 'No direct portrait assigned';

  const currentPreviewNode =
    activeForm?.dialogueTree[previewNodeId] ??
    activeForm?.dialogueTree.root ??
    Object.values(activeForm?.dialogueTree ?? {})[0] ??
    null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 text-xs">
        <div className="text-slate-300 tabular-nums">
          Total NPCs <strong className="text-white">{allNpcs.length}</strong> · Draft Edits{' '}
          <strong className="text-amber-300">{Object.keys(draftNpcs).length}</strong>
        </div>
        <button
          type="button"
          onClick={handleCreateNpc}
          className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          <UserPlus className="h-4 w-4" />
          <span>Create NPC</span>
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left NPC List */}
        <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden flex flex-col">
          <div className="border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search NPCs by name, location..."
                className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] pl-8 pr-3 text-xs text-white"
              />
            </div>
          </div>
          <div className="max-h-[580px] flex-1 divide-y divide-white/5 overflow-y-auto">
            {filteredNpcs.map((npc) => {
              const isSel = activeForm?.id === npc.id;
              const asset = npc.portraitAssetId ? assets.find((a) => a.id === npc.portraitAssetId) : null;
              return (
                <button
                  key={npc.id}
                  type="button"
                  onClick={() => selectNpc(npc)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs ${
                    isSel ? 'bg-amber-500/15 text-white' : 'hover:bg-white/5 text-slate-200'
                  }`}
                >
                  <NpcPortrait
                    npc={{
                      ...npc,
                      homeLocation: npc.homeLocation as NpcCharacter['homeLocation'],
                      companionUnlockLevel: 2,
                      cardRewardAtLevel3: '',
                      cardRewardAtLevel5: '',
                    }}
                    overrideImageUrl={asset ? getCmsAssetPreviewUrl(asset) : undefined}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-white">{npc.name}</div>
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {npc.homeLocation} · {npc.assignedQuestIds.length} Quest(s)
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Editor + Interactive Dialogue Preview */}
        <div className="lg:col-span-8 space-y-4">
          {activeForm && previewNpcObj && (
            <>
              {/* Identity + Portrait Upload */}
              <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="flex items-center gap-3">
                    <NpcPortrait
                      npc={previewNpcObj}
                      overrideImageUrl={linkedPortraitAsset ? getCmsAssetPreviewUrl(linkedPortraitAsset) : undefined}
                      focalX={activeForm.portraitFocalX}
                      focalY={activeForm.portraitFocalY}
                      zoomScale={activeForm.portraitScale}
                      size="lg"
                    />
                    <div>
                      <div className="font-mono text-[10px] text-amber-300">NPC ID: {activeForm.id}</div>
                      <div className="text-base font-bold text-white">{activeForm.name}</div>
                      <div className="text-slate-400">{activeForm.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-300">
                        <span className="rounded border border-white/10 bg-[#0b0d1f] px-1.5 py-0.5">
                          File: {assignedPortraitFileName}
                        </span>
                        <span className="rounded border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-200">
                          {linkedPortraitAsset ? 'CMS Override' : activeForm.portraitImageUrl ? 'Shared NPC Asset' : 'Fallback'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadPortrait(file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={!authStatus?.authenticated || saving}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload / Replace Portrait</span>
                    </button>
                  </div>
                </div>

                {/* Responsive Portrait Focal Framing & Zoom Controls */}
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
                      Portrait Framing &amp; Focal Position
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...activeForm,
                          portraitFocalX: 50,
                          portraitFocalY: 50,
                          portraitScale: 1,
                        })
                      }
                      className="text-[10px] text-amber-300 hover:text-amber-200 underline"
                    >
                      Reset Center (50% / 50% / 1.0x)
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block text-[11px] text-slate-300">
                      Horizontal Focal ({Math.round(activeForm.portraitFocalX ?? 50)}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={activeForm.portraitFocalX ?? 50}
                        onChange={(e) =>
                          setForm({ ...activeForm, portraitFocalX: Number(e.target.value) })
                        }
                        className="mt-1 w-full accent-amber-400"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      Vertical Focal ({Math.round(activeForm.portraitFocalY ?? 50)}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={activeForm.portraitFocalY ?? 50}
                        onChange={(e) =>
                          setForm({ ...activeForm, portraitFocalY: Number(e.target.value) })
                        }
                        className="mt-1 w-full accent-amber-400"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      Zoom Scale ({(activeForm.portraitScale ?? 1).toFixed(2)}x)
                      <input
                        type="range"
                        min={1}
                        max={1.6}
                        step={0.05}
                        value={activeForm.portraitScale ?? 1}
                        onChange={(e) =>
                          setForm({ ...activeForm, portraitScale: Number(e.target.value) })
                        }
                        className="mt-1 w-full accent-amber-400"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-300">NPC Name</label>
                    <input
                      type="text"
                      value={activeForm.name}
                      onChange={(e) => setForm({ ...activeForm, name: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Title / Role</label>
                    <input
                      type="text"
                      value={activeForm.title}
                      onChange={(e) => setForm({ ...activeForm, title: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Assigned Location</label>
                    <select
                      value={activeForm.homeLocation}
                      onChange={(e) => setForm({ ...activeForm, homeLocation: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      {EQUESTRIA_LOCATIONS.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Quest-Giving Behavior</label>
                    <select
                      value={activeForm.questGiverBehavior}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          questGiverBehavior: e.target.value as CmsNpcEntry['questGiverBehavior'],
                        })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    >
                      <option value="always">Always Offers Available Quests</option>
                      <option value="story_gated">Story Chapter Gated</option>
                      <option value="friendship_gated">Friendship Level Gated</option>
                      <option value="disabled">Dialogue Only (No Quests)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-300">Character Bio / Description</label>
                  <textarea
                    rows={2}
                    value={activeForm.bio}
                    onChange={(e) => setForm({ ...activeForm, bio: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-300">Default Greeting</label>
                    <input
                      type="text"
                      value={activeForm.greetings.default}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          greetings: { ...activeForm.greetings, default: e.target.value },
                        })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">High-Friendship Greeting</label>
                    <input
                      type="text"
                      value={activeForm.greetings.highFriendship}
                      onChange={(e) =>
                        setForm({
                          ...activeForm,
                          greetings: { ...activeForm.greetings, highFriendship: e.target.value },
                        })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                    />
                  </div>
                </div>

                {/* Assigned Quests */}
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-slate-400">
                    Assigned Quests ({activeForm.assignedQuestIds.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {allQuests.map((q) => {
                      const assigned = activeForm.assignedQuestIds.includes(q.id);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() =>
                            setForm({
                              ...activeForm,
                              assignedQuestIds: assigned
                                ? activeForm.assignedQuestIds.filter((id) => id !== q.id)
                                : [...activeForm.assignedQuestIds, q.id],
                            })
                          }
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            assigned
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                              : 'border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          {assigned ? '✓ ' : '+ '}
                          {q.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Dialogue Tree Editor + Live Interaction Preview */}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">Dialogue Tree Nodes</span>
                    <button
                      type="button"
                      onClick={addDialogueNode}
                      className="flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Node</span>
                    </button>
                  </div>

                  <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                    {Object.values(activeForm.dialogueTree).map((node) => (
                      <div key={node.id} className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold text-amber-300">
                            Node: {node.id}
                          </span>
                          <div className="flex items-center gap-2">
                            <select
                              value={node.mood}
                              onChange={(e) =>
                                updateDialogueNode(node.id, {
                                  mood: e.target.value as CmsNpcDialogueNode['mood'],
                                })
                              }
                              className="rounded border border-white/15 bg-[#121530] px-1.5 py-0.5 text-[10px] text-slate-200"
                            >
                              <option value="warm">Warm</option>
                              <option value="excited">Excited</option>
                              <option value="thoughtful">Thoughtful</option>
                              <option value="serious">Serious</option>
                            </select>
                            {node.id !== 'root' && (
                              <button
                                type="button"
                                onClick={() => removeDialogueNode(node.id)}
                                className="text-rose-400 hover:text-rose-300"
                                aria-label={`Delete node ${node.id}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={node.text}
                          onChange={(e) => updateDialogueNode(node.id, { text: e.target.value })}
                          className="w-full rounded border border-white/15 bg-[#121530] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Interactive Dialogue Preview */}
                <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] p-4 flex flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-amber-300">
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Live NPC Interaction Preview</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewNodeId('root')}
                        className="text-[10px] text-slate-400 hover:text-white underline"
                      >
                        Restart
                      </button>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <NpcPortrait
                          npc={previewNpcObj}
                          overrideImageUrl={
                            linkedPortraitAsset ? getCmsAssetPreviewUrl(linkedPortraitAsset) : undefined
                          }
                          size="sm"
                        />
                        <div>
                          <div className="font-bold text-white">{activeForm.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            Mood: {currentPreviewNode?.mood ?? 'warm'}
                          </div>
                        </div>
                      </div>
                      <p className="text-slate-200 leading-relaxed">
                        "{currentPreviewNode?.text ?? activeForm.greetings.default}"
                      </p>
                      {(currentPreviewNode?.choices ?? []).length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {currentPreviewNode!.choices!.map((ch, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setPreviewNodeId(ch.nextNodeId)}
                              className="w-full rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-left text-[11px] font-medium text-amber-100 hover:bg-amber-500/20"
                            >
                              ▸ {ch.text}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!authStatus?.authenticated || saving}
                    onClick={() => void handleSaveNpc()}
                    className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Saving...' : 'Save NPC Draft'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
