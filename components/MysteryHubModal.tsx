import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Gift,
  HelpCircle,
  Lock,
  MapPin,
  Search,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  MYSTERY_CHAPTERS,
  MYSTERY_CLUES,
  MYSTERY_HUB_INFO,
  SECRET_CHALLENGES,
  SECRET_PATHS,
} from '../data/progression/mysteryAdventureData';
import { evaluateAllRegionCompletions } from '../data/progression/storyProgressionGates';
import {
  canDiscoverSecretPath,
  evaluateSecretChallengeAccess,
  getMysteryState,
  isMysteryChapterComplete,
  isMysteryChapterUnlocked,
  isObjectiveComplete,
} from '../game/mysteryAdventureManager';
import { isRegionUnlocked } from '../data/locations/equestriaLocations';
import type { PlayerSaveState, RegionId } from '../types/rpg';
import { RegionCompletionCard } from './RegionCompletionCard';

type MysteryTab = 'story' | 'clues' | 'secrets' | 'regions';

interface MysteryHubModalProps {
  save: PlayerSaveState;
  onClose: () => void;
  onDiscoverClue: (clueId: string) => void;
  onDiscoverPath: (pathId: string) => void;
  onClaimChapter: (chapterId: string) => void;
  onClaimRegion: (regionId: RegionId) => void;
  onOpenSecretChallenge: (challengeId: string) => void;
  onLocatePathOnMap: (pathId: string) => void;
}

export const MysteryHubModal: React.FC<MysteryHubModalProps> = ({
  save,
  onClose,
  onDiscoverClue,
  onDiscoverPath,
  onClaimChapter,
  onClaimRegion,
  onOpenSecretChallenge,
  onLocatePathOnMap,
}) => {
  const [activeTab, setActiveTab] = useState<MysteryTab>('story');
  const mystery = useMemo(() => getMysteryState(save), [save]);
  const regionReports = useMemo(() => evaluateAllRegionCompletions(save), [save]);

  const activeChapter = useMemo(() => {
    const firstUnclaimed = MYSTERY_CHAPTERS.find(
      (ch) => !mystery.claimedMysteryChapterIds.includes(ch.id)
    );
    return firstUnclaimed ?? MYSTERY_CHAPTERS[MYSTERY_CHAPTERS.length - 1];
  }, [mystery.claimedMysteryChapterIds]);

  const totalSecretWins = useMemo(
    () => Object.values(mystery.secretBattleRecords).filter((r) => r.wins > 0).length,
    [mystery.secretBattleRecords]
  );

  const completedChaptersCount = mystery.completedMysteryChapterIds.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-amber-400/35 bg-[#121024] text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-white/10 bg-gradient-to-r from-[#1d1738] via-[#22193d] to-[#17162e] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold uppercase tracking-wider">
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>{MYSTERY_HUB_INFO.locationLabel}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5 truncate">
              {MYSTERY_HUB_INFO.title}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {completedChaptersCount}/{MYSTERY_CHAPTERS.length} Chapters · {mystery.discoveredClueIds.length}/{MYSTERY_CLUES.length} Clues · {mystery.discoveredPathIds.length}/{SECRET_PATHS.length} Secret Paths · {totalSecretWins}/{SECRET_CHALLENGES.length} Secret Battles
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mystery Hub"
            className="w-10 h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-white/10 flex gap-1.5 overflow-x-auto bg-[#0f0d1f]">
          {(
            [
              { id: 'story', label: 'Story & Chapters', icon: BookOpen },
              { id: 'clues', label: `Clues (${mystery.discoveredClueIds.length}/${MYSTERY_CLUES.length})`, icon: Search },
              { id: 'secrets', label: `Secret Battles (${totalSecretWins}/${SECRET_CHALLENGES.length})`, icon: Swords },
              { id: 'regions', label: 'Region Progress', icon: Compass },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  selected
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {activeTab === 'story' && (
            <>
              {/* Storyline Intro + Archivist Dialogue */}
              <div className="rounded-xl border border-amber-400/25 bg-amber-950/20 p-4">
                <p className="text-xs text-slate-200 leading-relaxed">{MYSTERY_HUB_INFO.intro}</p>
                <div className="mt-3 pt-3 border-t border-white/10">
                  <div className="text-[11px] font-bold text-amber-300">
                    {activeChapter.dialogueSpeaker} — {activeChapter.title}
                  </div>
                  <p className="text-xs text-amber-100/90 italic mt-1 leading-relaxed">
                    “{activeChapter.dialogueText}”
                  </p>
                </div>
              </div>

              {/* Chapters List */}
              <div className="space-y-3">
                {MYSTERY_CHAPTERS.map((chapter) => {
                  const unlocked = isMysteryChapterUnlocked(chapter, save);
                  const complete = unlocked && isMysteryChapterComplete(chapter, save);
                  const claimed = mystery.claimedMysteryChapterIds.includes(chapter.id);
                  const doneObj = chapter.objectives.filter((o) => isObjectiveComplete(o, save)).length;
                  const pct = Math.round((doneObj / chapter.objectives.length) * 100);

                  return (
                    <div
                      key={chapter.id}
                      className={`rounded-xl border p-4 ${
                        claimed
                          ? 'border-emerald-400/35 bg-emerald-950/15'
                          : complete
                            ? 'border-amber-400/50 bg-amber-950/20'
                            : unlocked
                              ? 'border-white/15 bg-white/[0.03]'
                              : 'border-white/10 bg-white/[0.015] opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            {claimed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : unlocked ? (
                              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                            ) : (
                              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                            )}
                            <h3 className="text-sm font-bold text-white">{chapter.title}</h3>
                          </div>
                          <p className="text-xs text-slate-300 mt-1">{chapter.summary}</p>
                        </div>
                        <span className="text-xs font-bold tabular-nums text-amber-200">
                          {doneObj}/{chapter.objectives.length} ({pct}%)
                        </span>
                      </div>

                      {!unlocked ? (
                        <p className="mt-2.5 text-xs text-slate-400">
                          Locked: {chapter.unlockRequirementText}
                        </p>
                      ) : (
                        <ul className="mt-3 space-y-1.5">
                          {chapter.objectives.map((obj) => {
                            const ok = isObjectiveComplete(obj, save);
                            return (
                              <li
                                key={obj.id}
                                className={`text-xs flex items-center gap-2 ${
                                  ok ? 'text-emerald-300' : 'text-slate-200'
                                }`}
                              >
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    ok ? 'text-emerald-400' : 'text-slate-600'
                                  }`}
                                />
                                <span>{obj.label}</span>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-300">
                          Reward:{' '}
                          <span className="font-semibold text-amber-200">
                            +{chapter.rewards.bits} Bits · +{chapter.rewards.packs} {chapter.rewards.packSetCode} Pack{chapter.rewards.packs > 1 ? 's' : ''} · +{chapter.rewards.xp} XP
                          </span>
                        </div>
                        {complete && !claimed ? (
                          <button
                            type="button"
                            onClick={() => onClaimChapter(chapter.id)}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-fuchsia-400 text-slate-950 font-bold text-xs hover:brightness-110 transition-all cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Gift className="w-3.5 h-3.5" />
                            Claim Chapter Reward
                          </button>
                        ) : claimed ? (
                          <span className="text-xs font-semibold text-emerald-300">Completed & Claimed</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {activeTab === 'clues' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-300">
                Clues are recorded automatically as you inspect landmarks, talk to friends, and investigate hidden spots across Equestria. Completing each pair reveals a Hidden Secret Path on your World Map.
              </div>
              {MYSTERY_CLUES.map((clue) => {
                const found = mystery.discoveredClueIds.includes(clue.id);
                const regionReady =
                  !clue.requiredRegionId || isRegionUnlocked(clue.requiredRegionId, save.unlockedLocations);
                const prevReady =
                  !clue.requiredClueId || mystery.discoveredClueIds.includes(clue.requiredClueId);
                const canInspectHere =
                  !found &&
                  regionReady &&
                  prevReady &&
                  (clue.sourceType === 'mystery_hub' || clue.sourceType === 'map_spot');

                return (
                  <div
                    key={clue.id}
                    className={`rounded-xl border p-3.5 ${
                      found
                        ? 'border-emerald-400/30 bg-emerald-950/15'
                        : regionReady && prevReady
                          ? 'border-amber-400/25 bg-white/[0.03]'
                          : 'border-white/10 bg-white/[0.015] opacity-70'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          {found ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : regionReady && prevReady ? (
                            <Search className="w-4 h-4 text-amber-300 shrink-0" />
                          ) : (
                            <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <h4 className="text-sm font-bold text-white">{clue.title}</h4>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">
                          {found ? clue.discoveryText : clue.hint}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-semibold text-amber-200">
                          +{clue.rewardBits} Bits · +{clue.rewardXp} XP
                        </div>
                        {canInspectHere && (
                          <button
                            type="button"
                            onClick={() => onDiscoverClue(clue.id)}
                            className="mt-2 min-h-[36px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs hover:brightness-110 cursor-pointer"
                          >
                            Investigate Clue
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'secrets' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-fuchsia-400/25 bg-fuchsia-950/20 p-3.5 text-xs text-fuchsia-100">
                Secret Battles are optional high-stakes card matches using gameplay-only Harmony Bits. Stake Bits before dueling—win to reclaim your stake and earn <strong className="text-amber-300">5 Booster Packs</strong>!
              </div>

              {SECRET_PATHS.map((path) => {
                const challenge = SECRET_CHALLENGES.find((c) => c.id === path.challengeId)!;
                const pathFound = mystery.discoveredPathIds.includes(path.id);
                const pathCheck = canDiscoverSecretPath(path, save);
                const access = evaluateSecretChallengeAccess(challenge, save);
                const rec = mystery.secretBattleRecords[challenge.id];

                return (
                  <div
                    key={path.id}
                    className={`rounded-xl border p-4 ${
                      rec?.fivePackBountyClaimed
                        ? 'border-emerald-400/35 bg-emerald-950/15'
                        : pathFound
                          ? 'border-fuchsia-400/35 bg-white/[0.04]'
                          : 'border-white/10 bg-white/[0.015] opacity-80'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold text-fuchsia-300">
                          Tier {challenge.tier} · {challenge.difficulty} · {path.terrainTag}
                        </div>
                        <h4 className="text-sm font-bold text-white mt-0.5">
                          {pathFound ? `${path.name} — ${challenge.opponentName}` : `Undiscovered Secret Trail (${path.regionId.replace('_', ' ')})`}
                        </h4>
                        <p className="text-xs text-slate-300 mt-1">
                          {pathFound ? path.loreSummary : path.discoveryHint}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-amber-300">
                          {rec?.fivePackBountyClaimed
                            ? '5-Pack Bounty Claimed'
                            : `Stake ${challenge.stakeBits} Bits → 5 ${challenge.rewardPackSetCode} Packs`}
                        </div>
                        {rec && rec.attempts > 0 && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Record: {rec.wins}W – {rec.losses}L
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      {!pathFound ? (
                        pathCheck.eligible ? (
                          <button
                            type="button"
                            onClick={() => onDiscoverPath(path.id)}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs hover:brightness-110 cursor-pointer"
                          >
                            Chart Secret Path on Map
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Requires: {pathCheck.missingReasons[0]}
                          </span>
                        )
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onLocatePathOnMap(path.id);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5 text-amber-300" />
                            Show on Map
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenSecretChallenge(challenge.id)}
                            disabled={!access.unlocked}
                            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                              access.unlocked
                                ? 'bg-gradient-to-r from-amber-400 to-fuchsia-400 text-slate-950 hover:brightness-110 cursor-pointer'
                                : 'bg-white/10 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <Swords className="w-3.5 h-3.5" />
                            {access.unlocked
                              ? rec?.fivePackBountyClaimed
                                ? 'Rematch Guardian'
                                : 'Inspect Secret Challenge'
                              : access.missingReasons[0] ?? 'Locked'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'regions' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Track your main story progression, required battles, landmarks, and regional mastery rewards across all five regions of Equestria.
              </p>
              <div className="grid grid-cols-1 gap-3">
                {regionReports.map((report) => (
                  <RegionCompletionCard
                    key={report.regionId}
                    report={report}
                    onClaimReward={onClaimRegion}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
