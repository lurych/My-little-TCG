import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Pause, Play, RotateCcw, Sparkles, StepForward } from 'lucide-react';
import { cardDB } from '../../data/cards/cardDatabase';
import { buildLegalStarterDeck, STARTER_DECK_SPECS } from '../../data/cards/starterDecks';
import { getEffectiveInspiration } from '../../engine/effectResolver';
import { getLaneMeta, LANE_DISPLAY_ORDER } from '../../engine/laneSystem';
import {
  createIsolatedDevMatch,
  generateDeveloperTestDeck,
  stepFullSimulatorTurn,
  stepSingleSimulatorAction,
} from '../../dev/devMatchSimulator';
import type { DeckList } from '../../types/card';
import type { AIDifficulty, AIPersonality, GameState } from '../../types/game';
import { DevSafetyBanner } from './DevAuthGate';

export const DevMatchSimulatorPanel: React.FC = () => {
  const sets = useMemo(() => ['ALL', ...cardDB.getSets().map((s) => s.setCode)], []);
  const topChars = useMemo(() => ['ALL', ...cardDB.getUniqueCharacters().slice(0, 18)], []);

  const [deck0Choice, setDeck0Choice] = useState<string>(STARTER_DECK_SPECS[0]?.id ?? 'mane6');
  const [deck1Choice, setDeck1Choice] = useState<string>(STARTER_DECK_SPECS[1]?.id ?? STARTER_DECK_SPECS[0]?.id ?? 'mane6');
  const [customDeck0, setCustomDeck0] = useState<DeckList | null>(null);
  const [customDeck1, setCustomDeck1] = useState<DeckList | null>(null);

  const [p0Diff, setP0Diff] = useState<AIDifficulty>('Advanced');
  const [p0Pers, setP0Pers] = useState<AIPersonality>('Balanced');
  const [p1Diff, setP1Diff] = useState<AIDifficulty>('Intermediate');
  const [p1Pers, setP1Pers] = useState<AIPersonality>('Aggressive');

  // Test Deck Generator state
  const [genTargetSeat, setGenTargetSeat] = useState<0 | 1>(0);
  const [genSet, setGenSet] = useState('ALL');
  const [genChar, setGenChar] = useState('ALL');
  const [genAbility, setGenAbility] = useState('ALL');
  const [genNotice, setGenNotice] = useState<string | null>(null);

  const buildActiveDecks = () => ({
    d0: customDeck0 ?? buildLegalStarterDeck(deck0Choice),
    d1: customDeck1 ?? buildLegalStarterDeck(deck1Choice),
  });

  const [simState, setSimState] = useState<GameState>(() => {
    const { d0, d1 } = buildActiveDecks();
    return createIsolatedDevMatch({ deck0: d0, deck1: d1 });
  });
  const [autoRunning, setAutoRunning] = useState(false);
  const [actionCount, setActionCount] = useState(0);
  const [lastActionLabel, setLastActionLabel] = useState<string>('Ready — press Step Action, Step Turn, or Auto-Run.');
  const timerRef = useRef<number | null>(null);

  const aiConfig = useMemo(
    () => ({
      p0Difficulty: p0Diff,
      p0Personality: p0Pers,
      p1Difficulty: p1Diff,
      p1Personality: p1Pers,
    }),
    [p0Diff, p0Pers, p1Diff, p1Pers]
  );

  const handleReset = (overrideD0?: DeckList | null, overrideD1?: DeckList | null) => {
    setAutoRunning(false);
    const d0 = overrideD0 !== undefined ? (overrideD0 ?? buildLegalStarterDeck(deck0Choice)) : buildActiveDecks().d0;
    const d1 = overrideD1 !== undefined ? (overrideD1 ?? buildLegalStarterDeck(deck1Choice)) : buildActiveDecks().d1;
    setSimState(createIsolatedDevMatch({ deck0: d0, deck1: d1 }));
    setActionCount(0);
    setLastActionLabel('Match reset cleanly using real gameEngine + Card Effect Engine.');
  };

  const handleStepAction = () => {
    setSimState((prev) => {
      const res = stepSingleSimulatorAction(prev, aiConfig);
      if (res.actionApplied) {
        setActionCount((c) => c + 1);
        setLastActionLabel(`P${(res.actorIndex ?? 0) + 1} executed ${res.actionApplied.type}`);
      } else {
        setAutoRunning(false);
        setLastActionLabel(prev.phase === 'GAME_OVER' ? 'Match finished.' : 'No legal actions available.');
      }
      return res.nextState;
    });
  };

  const handleStepTurn = () => {
    setSimState((prev) => {
      const res = stepFullSimulatorTurn(prev, aiConfig);
      if (res.stepsExecuted > 0) {
        setActionCount((c) => c + res.stepsExecuted);
        setLastActionLabel(`Stepped ${res.stepsExecuted} action(s) -> Turn ${res.nextState.turnNumber} (${res.nextState.phase})`);
      }
      if (res.nextState.phase === 'GAME_OVER') setAutoRunning(false);
      return res.nextState;
    });
  };

  useEffect(() => {
    if (!autoRunning) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      return;
    }
    timerRef.current = window.setInterval(() => {
      setSimState((prev) => {
        if (prev.phase === 'GAME_OVER') {
          setAutoRunning(false);
          return prev;
        }
        const res = stepSingleSimulatorAction(prev, aiConfig);
        if (!res.actionApplied) {
          setAutoRunning(false);
          return prev;
        }
        setActionCount((c) => c + 1);
        setLastActionLabel(`P${(res.actorIndex ?? 0) + 1}: ${res.actionApplied.type}`);
        return res.nextState;
      });
    }, 260);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [autoRunning, aiConfig]);

  const handleGenerateDeck = () => {
    const res = generateDeveloperTestDeck({
      name: `Test ${genSet}/${genChar}/${genAbility}`,
      setCode: genSet,
      characterName: genChar,
      abilityKeyword: genAbility,
    });
    if (genTargetSeat === 0) {
      setCustomDeck0(res.deck);
      handleReset(res.deck, customDeck1);
    } else {
      setCustomDeck1(res.deck);
      handleReset(customDeck0, res.deck);
    }
    setGenNotice(
      `Generated legal ${res.deck.mainDeckIds.length}+${res.deck.sceneDeckIds.length}+${res.deck.storyDeckIds.length} test deck for Seat ${genTargetSeat + 1} (${res.matchedCount} filter-matched cards, ${res.validationIssues.length} legality issues).`
    );
  };

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="isolated-test"
        description="Runs full matches through the REAL gameEngine, effectResolver, and aiOpponent with zero impact on player saves, rankings, or live multiplayer rooms."
      />

      {/* Deck & AI Configuration */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-300">Match Setup & AI Profiles</div>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="space-y-2 rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
              <div className="font-semibold text-amber-300">
                Seat 1 {customDeck0 ? `(Custom: ${customDeck0.name})` : ''}
              </div>
              <select
                value={deck0Choice}
                onChange={(e) => {
                  setDeck0Choice(e.target.value);
                  setCustomDeck0(null);
                }}
                className="w-full rounded border border-white/15 bg-[#121530] px-2.5 py-1.5 text-xs text-white"
              >
                {STARTER_DECK_SPECS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={p0Diff}
                  onChange={(e) => setP0Diff(e.target.value as AIDifficulty)}
                  className="rounded border border-white/15 bg-[#121530] px-2 py-1 text-xs text-white"
                >
                  <option value="Beginner">Beginner AI</option>
                  <option value="Intermediate">Intermediate AI</option>
                  <option value="Advanced">Advanced AI</option>
                  <option value="Expert">Expert AI</option>
                </select>
                <select
                  value={p0Pers}
                  onChange={(e) => setP0Pers(e.target.value as AIPersonality)}
                  className="rounded border border-white/15 bg-[#121530] px-2 py-1 text-xs text-white"
                >
                  <option value="Balanced">Balanced</option>
                  <option value="Aggressive">Aggressive</option>
                  <option value="Defensive">Defensive</option>
                  <option value="Control">Control</option>
                  <option value="Synergy">Synergy</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
              <div className="font-semibold text-sky-300">
                Seat 2 {customDeck1 ? `(Custom: ${customDeck1.name})` : ''}
              </div>
              <select
                value={deck1Choice}
                onChange={(e) => {
                  setDeck1Choice(e.target.value);
                  setCustomDeck1(null);
                }}
                className="w-full rounded border border-white/15 bg-[#121530] px-2.5 py-1.5 text-xs text-white"
              >
                {STARTER_DECK_SPECS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={p1Diff}
                  onChange={(e) => setP1Diff(e.target.value as AIDifficulty)}
                  className="rounded border border-white/15 bg-[#121530] px-2 py-1 text-xs text-white"
                >
                  <option value="Beginner">Beginner AI</option>
                  <option value="Intermediate">Intermediate AI</option>
                  <option value="Advanced">Advanced AI</option>
                  <option value="Expert">Expert AI</option>
                </select>
                <select
                  value={p1Pers}
                  onChange={(e) => setP1Pers(e.target.value as AIPersonality)}
                  className="rounded border border-white/15 bg-[#121530] px-2 py-1 text-xs text-white"
                >
                  <option value="Balanced">Balanced</option>
                  <option value="Aggressive">Aggressive</option>
                  <option value="Defensive">Defensive</option>
                  <option value="Control">Control</option>
                  <option value="Synergy">Synergy</option>
                </select>
              </div>
            </div>
          </div>

          {/* Playback Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleStepAction}
              disabled={simState.phase === 'GAME_OVER'}
              className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-40"
            >
              <StepForward className="h-3.5 w-3.5 text-amber-300" />
              <span>Step Action</span>
            </button>
            <button
              type="button"
              onClick={handleStepTurn}
              disabled={simState.phase === 'GAME_OVER'}
              className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-40"
            >
              <FastForward className="h-3.5 w-3.5 text-sky-300" />
              <span>Step Full Turn</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoRunning((v) => !v)}
              disabled={simState.phase === 'GAME_OVER'}
              className={`flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold disabled:opacity-40 ${
                autoRunning
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {autoRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{autoRunning ? 'Pause Auto-Run' : 'Auto-Run Match'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleReset()}
              className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-300 hover:bg-white/5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Match</span>
            </button>
          </div>
        </div>

        {/* Test Deck Generator */}
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Test Deck Generator</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={genTargetSeat}
              onChange={(e) => setGenTargetSeat(Number(e.target.value) as 0 | 1)}
              className="rounded border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-white"
            >
              <option value={0}>Assign to Seat 1</option>
              <option value={1}>Assign to Seat 2</option>
            </select>
            <select
              value={genSet}
              onChange={(e) => setGenSet(e.target.value)}
              className="rounded border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-white"
            >
              {sets.map((s) => (
                <option key={s} value={s}>
                  Set: {s}
                </option>
              ))}
            </select>
            <select
              value={genChar}
              onChange={(e) => setGenChar(e.target.value)}
              className="rounded border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-white"
            >
              {topChars.map((ch) => (
                <option key={ch} value={ch}>
                  Char: {ch}
                </option>
              ))}
            </select>
            <select
              value={genAbility}
              onChange={(e) => setGenAbility(e.target.value)}
              className="rounded border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-white"
            >
              <option value="ALL">Ability: Any</option>
              <option value="preplan">Pre-plan</option>
              <option value="activated">Activated</option>
              <option value="appear">Appear</option>
              <option value="farewell">Farewell</option>
              <option value="event">Events</option>
              <option value="item">Items</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleGenerateDeck}
            className="w-full min-h-[38px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            Generate Legal Test Deck & Apply
          </button>
          {genNotice && <div className="text-[11px] text-emerald-300">{genNotice}</div>}
        </div>
      </div>

      {/* Live Battlefield & Resource Telemetry */}
      <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2 text-xs tabular-nums">
          <div>
            Turn <strong className="font-mono text-white">{simState.turnNumber}</strong> · Phase{' '}
            <strong className="font-mono text-amber-300">{simState.phase}</strong> · Active{' '}
            <strong className="text-white">Seat {simState.activePlayer + 1}</strong> · Actions{' '}
            <strong className="font-mono text-white">{actionCount}</strong>
            {simState.winnerIndex !== null && (
              <span className="ml-2 font-bold text-emerald-300">
                WINNER: Seat {simState.winnerIndex + 1} ({simState.players[simState.winnerIndex].name})
              </span>
            )}
          </div>
          <span className="font-mono text-[11px] text-slate-400">{lastActionLabel}</span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {([0, 1] as const).map((idx) => {
            const p = simState.players[idx];
            const untappedScenes = p.sceneArea.filter((s) => !s.tapped).length;
            return (
              <div key={idx} className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className={`font-bold ${idx === 0 ? 'text-amber-300' : 'text-sky-300'}`}>
                    Seat {idx + 1}: {p.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                    Story Stage {p.storyStage}/4
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>Hand {p.hand.length}</span>
                  <span>Deck {p.mainDeck.length}</span>
                  <span>Scenes {untappedScenes}/{p.sceneArea.length}</span>
                  <span>Plans {p.plans.length}</span>
                  <span>Retired {p.retirementArea.length}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {LANE_DISPLAY_ORDER.map((col) => {
                    const laneMeta = getLaneMeta(col);
                    const slot = p.adventureSlots[col];
                    const c = slot ? cardDB.getCardById(slot.cardId) : null;
                    const effInsp = slot ? getEffectiveInspiration(slot, col, simState, idx) : 0;
                    return (
                      <div
                        key={col}
                        data-lane-index={laneMeta.index}
                        data-lane-number={laneMeta.number}
                        data-lane-position={laneMeta.position}
                        className="rounded border border-white/10 bg-[#141736] p-2 text-[11px] min-h-[68px]"
                      >
                        <div className="font-mono text-[10px] text-slate-500">
                          {laneMeta.playerLabel} ({laneMeta.position})
                        </div>
                        {slot && c ? (
                          <>
                            <div className="truncate font-semibold text-white">{c.name}</div>
                            <div className="font-mono text-[10px] text-amber-300 tabular-nums">
                              Insp {effInsp} {slot.tapped ? '· TAP' : '· RDY'}
                              {slot.treats > 0 ? ` · T:${slot.treats}` : ''}
                              {slot.presents.length > 0 ? ` · P:${slot.presents.length}` : ''}
                            </div>
                          </>
                        ) : (
                          <div className="text-slate-500">Empty</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Action & Effect Resolution History */}
        <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
          <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Real Engine Resolution Log (Latest {Math.min(25, simState.log.length)} entries)
          </div>
          <div className="max-h-44 overflow-y-auto space-y-1 font-mono text-[11px] text-slate-300">
            {simState.log
              .slice(-25)
              .reverse()
              .map((entry) => (
                <div key={entry.id}>
                  <span className="text-slate-500">
                    [T{entry.turn} {entry.phase}]
                  </span>{' '}
                  <span className={entry.actorIndex === 0 ? 'text-amber-200' : 'text-sky-200'}>
                    P{entry.actorIndex + 1}:
                  </span>{' '}
                  {entry.text}
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
