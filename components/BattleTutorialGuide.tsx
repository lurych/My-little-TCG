import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  GraduationCap,
  LayoutGrid,
  Lightbulb,
  ListChecks,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  TUTORIAL_LESSONS,
  TUTORIAL_TOUR_ZONES,
  TutorialContextualGuidance,
  TutorialDeckProfile,
  TutorialFocusZone,
  TutorialLessonSpec,
  TutorialTourZoneId,
} from '../engine/tutorialScript';
import type { MatchRewardsSummary } from '../game/progressionManager';
import { GameState } from '../types/game';

export type { TutorialFocusZone };

interface BattleTutorialCoachProps {
  activeLesson: number; // 1..8
  completedLessons: number[];
  lessons?: TutorialLessonSpec[];
  deckProfile?: TutorialDeckProfile | null;
  guidance?: TutorialContextualGuidance | null;
  touredZones?: TutorialTourZoneId[];
  lastTouredZoneId?: TutorialTourZoneId | null;
  showHint?: boolean;
  gameState: GameState;
  mySeatIndex: 0 | 1;
  isMyTurnToAct: boolean;
  illegalNotice: string | null;
  onToggleHint?: () => void;
  onSelectTourZone?: (zoneId: TutorialTourZoneId) => void;
  onAckLesson1: () => void;
  onJumpToLesson: (lessonNumber: number) => void;
  onRestartTutorial: () => void;
  onDismiss: () => void;
  onOpenRules: () => void;
  onClearIllegalNotice: () => void;
}

export const BattleTutorialCoach: React.FC<BattleTutorialCoachProps> = ({
  activeLesson,
  completedLessons,
  lessons = TUTORIAL_LESSONS,
  deckProfile = null,
  guidance = null,
  touredZones = [],
  lastTouredZoneId = null,
  showHint = false,
  gameState,
  mySeatIndex,
  isMyTurnToAct,
  illegalNotice,
  onToggleHint,
  onSelectTourZone,
  onAckLesson1,
  onJumpToLesson,
  onRestartTutorial,
  onDismiss,
  onOpenRules,
  onClearIllegalNotice,
}) => {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [layoutDiagramOpen, setLayoutDiagramOpen] = useState(false);

  const lesson = lessons.find((l) => l.lessonNumber === activeLesson) ?? lessons[0];
  const me = gameState.players[mySeatIndex];
  const allTourZonesVisited = TUTORIAL_TOUR_ZONES.every((z) => touredZones.includes(z.id));
  const lastTourZoneInfo = lastTouredZoneId
    ? TUTORIAL_TOUR_ZONES.find((z) => z.id === lastTouredZoneId) ?? null
    : null;

  let liveCue = guidance?.liveCue ?? lesson.taskPrompt;
  if (!guidance) {
    if (gameState.phase === 'GAME_OVER') {
      liveCue = 'Tutorial Match Complete! You have mastered all 8 Kayou TCG Lessons.';
    } else if (activeLesson === 2 && gameState.phase === 'MULLIGAN') {
      liveCue = gameState.mulliganState[mySeatIndex].usedMulligan
        ? 'Review your 5 replacement cards, then click Confirm Final Hand to begin Turn 1.'
        : 'Inspect any card in your opening 5, then click Keep Opening Hand (or test 1 Mulligan).';
    } else if (activeLesson === 3 && gameState.phase === 'MAIN') {
      if (me.adventureSlots.some(Boolean)) {
        liveCue = 'Great! Your Character is in play and tapped your Scene(s). Click End Turn 1 to let Spike play.';
      } else {
        liveCue = 'Select or drag a highlighted playable Character onto Adventure Lane 1.';
      }
    } else if (!isMyTurnToAct && gameState.phase !== 'MULLIGAN') {
      liveCue = 'Watch Spike execute his controlled turn so you see how your opponent responds.';
    }
  }

  return (
    <section
      aria-label="Interactive Beginner Tutorial Coach"
      className="relative z-20 border-b border-amber-300/35 bg-[#12193b]/98 px-3 py-2.5 sm:px-5 space-y-2"
    >
      {/* Top Row: Step Title + Deck Identity + Utility Buttons */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <GraduationCap className="h-4 w-4 shrink-0" />
              <span>{lesson.title}</span>
            </span>
            {deckProfile && (
              <>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="text-[11px] font-semibold text-sky-200">
                  {deckProfile.deckName}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-[11px] text-slate-300">{deckProfile.archetypeLabel}</span>
              </>
            )}
          </div>

          <p className="text-xs leading-relaxed text-slate-200">{lesson.explanation}</p>

          {/* Interactive Step 1 Battlefield Tour Checklist */}
          {activeLesson === 1 && gameState.phase === 'MULLIGAN' && (
            <div className="pt-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {TUTORIAL_TOUR_ZONES.map((zone, idx) => {
                  const visited = touredZones.includes(zone.id);
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => onSelectTourZone?.(zone.id)}
                      className={`flex min-h-[34px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                        visited
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : 'border-amber-300/60 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
                      }`}
                    >
                      {visited ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <Compass className="h-3.5 w-3.5 text-amber-300" />
                      )}
                      <span>
                        {idx + 1}. {zone.shortLabel}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setLayoutDiagramOpen((v) => !v)}
                  className={`flex min-h-[34px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                    layoutDiagramOpen
                      ? 'border-sky-300 bg-sky-500/25 text-white'
                      : 'border-sky-400/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>{layoutDiagramOpen ? 'Hide Table Diagram' : 'Official Table Diagram'}</span>
                </button>

                <button
                  type="button"
                  onClick={onAckLesson1}
                  className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-bold transition ${
                    allTourZonesVisited
                      ? 'bg-amber-500 text-slate-950 shadow-md hover:bg-amber-400'
                      : 'border border-white/20 bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  <span>
                    {allTourZonesVisited
                      ? 'Continue to Step 2: Inspect Hand'
                      : 'Skip Tour → Step 2'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {layoutDiagramOpen && (
                <div className="rounded-xl border border-sky-400/35 bg-slate-950/90 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-sky-200">
                      Official Kayou MLP TCG Table Layout
                    </span>
                    <button
                      type="button"
                      onClick={() => setLayoutDiagramOpen(false)}
                      className="rounded px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      Close
                    </button>
                  </div>
                  <img
                    src="/assets/aistudio/Table_layout_ce7b91f8.png"
                    alt="Official Kayou MLP TCG Table Layout showing Adventure Area, Main Character, Story Area, Retirement Area, Scene Deck Area, Scene Area, Main Deck Area, and Hand"
                    className="mx-auto max-h-64 w-auto rounded-lg border border-white/10 object-contain"
                  />
                </div>
              )}

              {lastTourZoneInfo && (
                <div className="rounded-lg border border-sky-400/35 bg-sky-950/55 px-3 py-1.5 text-[11px] leading-relaxed text-sky-100">
                  <span className="font-bold text-sky-200">{lastTourZoneInfo.label}: </span>
                  {lastTourZoneInfo.explanation}
                </div>
              )}
            </div>
          )}

          {/* Live Action Cue */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
            <span className="font-bold text-emerald-300">Next Move:</span>
            <span className="text-emerald-100">{liveCue}</span>
          </div>
        </div>

        {/* Action Controls: Hint, Review Steps, Restart, Rules, Collapse */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onToggleHint && (
            <button
              type="button"
              onClick={onToggleHint}
              className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 text-xs font-semibold transition ${
                showHint
                  ? 'border-amber-300 bg-amber-500 text-slate-950'
                  : 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>Hint</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setReviewOpen((v) => !v)}
            className={`flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 text-xs font-semibold transition ${
              reviewOpen
                ? 'border-sky-300 bg-sky-500/25 text-white'
                : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>Steps ({Math.min(8, completedLessons.length)}/8)</span>
            {reviewOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onRestartTutorial}
            title="Restart tutorial from Step 1"
            className="flex min-h-[36px] items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            className="flex min-h-[36px] items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Rules</span>
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Hide tutorial panel"
            title="Hide Tutorial Panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inline Tactical Hint Drawer (when requested) */}
      {showHint && guidance && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-300/45 bg-amber-950/50 px-3 py-2 text-xs text-amber-100">
          <div className="flex items-start gap-2">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <span className="font-bold text-amber-200">Hint: </span>
              <span>{guidance.hintText}</span>
            </div>
          </div>
          {onToggleHint && (
            <button
              type="button"
              onClick={onToggleHint}
              className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-amber-200 hover:bg-white/10"
            >
              Hide
            </button>
          )}
        </div>
      )}

      {/* Review Previous Steps & Jump Panel */}
      {reviewOpen && (
        <div className="rounded-xl border border-white/15 bg-slate-950/85 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white">
              Review Previous Steps &amp; Replay Checkpoints
            </span>
            <span className="text-[11px] text-slate-400">
              Click any step to review or jump straight to that practice checkpoint with your deck.
            </span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {lessons.map((l) => {
              const isCurrent = l.lessonNumber === activeLesson;
              const isDone = completedLessons.includes(l.lessonNumber);
              return (
                <button
                  key={l.lessonNumber}
                  type="button"
                  onClick={() => {
                    setReviewOpen(false);
                    onJumpToLesson(l.lessonNumber);
                  }}
                  className={`flex flex-col gap-0.5 rounded-lg border p-2 text-left transition ${
                    isCurrent
                      ? 'border-amber-400 bg-amber-500/20 text-white'
                      : isDone
                        ? 'border-emerald-400/40 bg-emerald-950/40 text-emerald-100 hover:bg-emerald-900/45'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                    <span className="truncate">{l.title.replace(/^Lesson |^Step /, 'Step ')}</span>
                    {isDone && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                  </div>
                  <div className="line-clamp-2 text-[10px] leading-snug text-slate-300">
                    {l.taskPrompt}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Friendly Mistake / Guardrail Feedback Banner */}
      {illegalNotice && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-400/50 bg-rose-950/75 px-3 py-2 text-xs text-rose-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{illegalNotice}</span>
          </div>
          <button
            type="button"
            onClick={onClearIllegalNotice}
            className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-rose-200 hover:bg-white/10"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
};

interface TutorialCompletionModalProps {
  won: boolean;
  deckProfile: TutorialDeckProfile | null;
  turns: number;
  playerStoryStageLabel: string;
  rivalStoryStageLabel: string;
  winReason: string;
  matchRewards?: MatchRewardsSummary | null;
  onEnterNormalGameplay: () => void;
  onStartNormalDuel?: () => void;
  onReplayTutorial: () => void;
}

export const TutorialCompletionModal: React.FC<TutorialCompletionModalProps> = ({
  won,
  deckProfile,
  turns,
  playerStoryStageLabel,
  rivalStoryStageLabel,
  winReason,
  matchRewards,
  onEnterNormalGameplay,
  onStartNormalDuel,
  onReplayTutorial,
}) => {
  const learnedItems = [
    'Reading Story Stages (I → IV), 4 Defense Plans, and Harmony Scenes',
    `Inspecting and opening with your deck “${deckProfile?.deckName ?? 'Starter Deck'}”`,
    'Paying Harmony costs to deploy Characters into Adventure Lanes',
    `Playing ${deckProfile?.archetypeLabel ?? 'deck synergy'}, Events, Items, and blocking Lanes`,
    'Resolving Contact clashes with Inspo Boost and Promoting Story to Stage IV',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div
        className={`animate-modal-pop relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border-2 p-6 text-center shadow-2xl ${
          won
            ? 'border-amber-300/75 bg-gradient-to-b from-[#23194d] via-[#171436] to-[#0d0d24] shadow-[0_24px_72px_rgba(251,191,36,0.28)]'
            : 'border-sky-400/45 bg-gradient-to-b from-[#171838] via-[#12122b] to-[#0a0b1a]'
        }`}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/45 bg-amber-500/15">
          {won ? (
            <Trophy className="h-8 w-8 text-amber-300" />
          ) : (
            <GraduationCap className="h-8 w-8 text-sky-300" />
          )}
        </div>

        <div className="mt-3 text-xs font-bold uppercase tracking-wider text-amber-300">
          {won ? 'Beginner Tutorial Complete' : 'Practice Match Ended'}
        </div>

        <h2 className="mt-1 font-display text-3xl font-bold text-white">
          {won ? 'Congratulations!' : 'Nice Effort — Try Again!'}
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-slate-200">
          {won
            ? `You defeated Spike with your “${deckProfile?.deckName ?? 'account'}” deck (${deckProfile?.mainCharacterName ?? 'your Main Character'}) and are ready for full battles across Equestria.`
            : `${winReason} Every duel teaches new timing — jump back in to finish your tutorial victory with “${deckProfile?.deckName ?? 'your deck'}”.`}
        </p>

        {/* Match Stats Strip */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-3 font-mono-num text-xs">
          <div>
            <div className="text-base font-bold text-white">{turns}</div>
            <div className="text-slate-400">Turns</div>
          </div>
          <div>
            <div className="text-base font-bold text-emerald-300">{playerStoryStageLabel}/IV</div>
            <div className="text-slate-400">Your Story</div>
          </div>
          <div>
            <div className="text-base font-bold text-rose-300">{rivalStoryStageLabel}/IV</div>
            <div className="text-slate-400">Spike Story</div>
          </div>
        </div>

        {/* Summary of Learned Skills */}
        {won && (
          <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-950/35 p-3.5 text-left space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>What You Mastered</span>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-200">
              {learnedItems.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Earned Rewards (if any) */}
        {won && matchRewards && (matchRewards.bitsGain > 0 || matchRewards.xpGain > 0) && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-300/30 bg-amber-500/10 px-3.5 py-2.5 font-mono-num text-xs font-bold text-amber-200">
            <span>Tutorial Completion Rewards</span>
            <span>+{matchRewards.bitsGain} Bits · +{matchRewards.xpGain} XP</span>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2.5">
          {won ? (
            <>
              <button
                type="button"
                onClick={onEnterNormalGameplay}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
              >
                <Sparkles className="h-4 w-4" />
                <span>Enter Normal Gameplay</span>
              </button>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {onStartNormalDuel && (
                  <button
                    type="button"
                    onClick={onStartNormalDuel}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    <Swords className="h-4 w-4" />
                    <span>Start Normal Duel</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onReplayTutorial}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/20 bg-white/5 px-4 text-xs font-semibold text-slate-100 hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Replay Tutorial</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onReplayTutorial}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retry Tutorial</span>
              </button>
              <button
                type="button"
                onClick={onEnterNormalGameplay}
                className="min-h-[44px] w-full whitespace-nowrap rounded-xl border border-white/20 bg-white/5 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Return to Equestria
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface RulesQuickReferenceModalProps {
  onClose: () => void;
}

export const RulesQuickReferenceModal: React.FC<RulesQuickReferenceModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
    <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-amber-300/35 bg-[#141736] p-5 text-slate-100 shadow-2xl space-y-4">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-amber-300" />
          <h2 className="font-display text-xl font-bold text-white">Kayou MLP TCG — Official Rules Reference</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-white/15 text-slate-300 hover:bg-white/10 hover:text-white"
          aria-label="Close rules"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 text-xs">
        <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3.5 space-y-1.5">
          <div className="font-bold text-amber-300">7-Step Setup &amp; Sequential Mulligan</div>
          <p className="leading-relaxed text-slate-300">
            Roll off for First Player, then draw 5 opening cards.{' '}
            <span className="font-semibold text-white">First Player decides Mulligan first</span>, then Second Player (at most{' '}
            <span className="font-semibold text-white">1 Mulligan</span>: put 5 on bottom in any order, draw 5). Afterward, each player places 4 face-down Plans from top of Main Deck and 1 starting Scene (First Player face-down; Second Player face-up).
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3.5 space-y-1.5">
          <div className="font-bold text-sky-300">Turn Order &amp; First Two Turns</div>
          <ol className="list-decimal list-inside space-y-1 text-slate-300">
            <li><span className="font-semibold text-white">Start:</span> Untap, Draw 1 (Turn 1 skips Draw), Add 1 face-up Scene, Upkeep (Present unwraps).</li>
            <li><span className="font-semibold text-white">Main:</span> Play Characters, Items, and Events using Ready Scenes as Harmony.</li>
            <li><span className="font-semibold text-white">Contact:</span> Skipped on Turns 1 &amp; 2 of the match! Otherwise Lanes 1–3 clash left-to-right.</li>
            <li><span className="font-semibold text-white">End:</span> Erase temporary buffs and discard down to max 10 cards in hand.</li>
          </ol>
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3.5 space-y-1.5">
          <div className="font-bold text-emerald-300">Card Zones &amp; Items</div>
          <ul className="space-y-1 text-slate-300">
            <li><span className="font-semibold text-white">Adventure Lanes (1–3):</span> Where Characters battle &amp; interact.</li>
            <li><span className="font-semibold text-white">Items (Max 1):</span> Adorn an eligible Character (&ldquo;Only adorn [...]&rdquo;). Attaching a second Item retires the previous one.</li>
            <li><span className="font-semibold text-white">Events:</span> Validate requirements, resolve step-by-step, then move to Retirement Area.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-950/65 p-3.5 space-y-1.5">
          <div className="font-bold text-rose-300">Contact &amp; Winning</div>
          <ul className="space-y-1 text-slate-300">
            <li><span className="font-semibold text-white">Higher Inspiration Wins:</span> Loser retires. Ties retire both!</li>
            <li><span className="font-semibold text-white">Unopposed Winner:</span> Choose <span className="text-emerald-300 font-semibold">Promote Story</span> (Stage IV wins!) or <span className="text-rose-300 font-semibold">Intervene</span> Rival Plan. Also win if Rival must draw from an empty Main Deck!</li>
          </ul>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-amber-300">Official Tabletop Playmat Layout</span>
          <span className="text-[11px] text-slate-400">
            Adventure Area · Story Area (4 Stages + Plans) · Scene Area · Decks &amp; Hand
          </span>
        </div>
        <img
          src="/assets/aistudio/Table_layout_ce7b91f8.png"
          alt="Official Kayou MLP TCG Table Layout Diagram"
          className="mx-auto max-h-72 w-auto rounded-lg border border-white/10 object-contain"
        />
      </div>

      <button
        type="button"
        onClick={onClose}
        className="min-h-[44px] w-full rounded-xl bg-amber-500 text-xs font-bold text-slate-950 hover:bg-amber-400"
      >
        Back to Duel
      </button>
    </div>
  </div>
);
