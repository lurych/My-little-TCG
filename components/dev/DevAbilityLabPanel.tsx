import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { cardDB } from '../../data/cards/cardDatabase';
import {
  analyzeCardEffectCoverage,
  getCompiledCardProfile,
  getNormalizedCharacterEffects,
} from '../../engine/cardEffectCatalog';
import {
  DEFAULT_TRACE_SETUP_FLAGS,
  runBatchAppearAbilityAudit,
  runDetailedAbilityTrace,
  type BatchAppearAuditSummary,
} from '../../dev/abilityTraceRunner';
import type { CardImageOverride } from '../../types/card';
import type { AbilityTraceConfig, AbilityTraceResult } from '../../types/devCentre';
import { KayouCardView } from '../KayouCardView';
import { DevSafetyBanner } from './DevAuthGate';

interface DevAbilityLabPanelProps {
  customImages: Record<string, CardImageOverride>;
  initialCardId?: string;
  onOpenLegacyBatchLab: () => void;
}

const SCENARIO_OPTIONS: Array<{ id: AbilityTraceConfig['scenario']; label: string }> = [
  { id: 'auto_best', label: 'Auto-Detect Best Scenario' },
  { id: 'play_character_appear', label: 'Play Character / Appear (Hand Entry)' },
  { id: 'appear_from_retirement', label: 'Appear via Retirement Entry (Non-Hand)' },
  { id: 'appear_unmet_condition', label: 'Appear Unmet Condition Check' },
  { id: 'preplan_main_phase', label: 'Pre-plan Activation' },
  { id: 'activated_main_phase', label: 'Activated Ability' },
  { id: 'once_per_turn_recheck', label: 'Once-Per-Turn Re-Check' },
  { id: 'farewell_retire', label: 'Farewell / Retire Trigger' },
  { id: 'passive_aura_check', label: 'Passive / Continuous Aura' },
  { id: 'event_cast', label: 'Event Card Cast' },
  { id: 'item_adorn', label: 'Item Card Adornment' },
  { id: 'invalid_empty_board', label: 'Invalid / Empty Board Check' },
];

type AbilityFilterMode =
  | 'ALL'
  | 'appear'
  | 'preplan'
  | 'activated'
  | 'farewell'
  | 'passive'
  | 'event'
  | 'item'
  | 'pet'
  | 'conflicts'
  | 'manual_review';

export const DevAbilityLabPanel: React.FC<DevAbilityLabPanelProps> = ({
  customImages,
  initialCardId,
  onOpenLegacyBatchLab,
}) => {
  const coverage = useMemo(() => analyzeCardEffectCoverage(), []);
  const allCards = useMemo(() => cardDB.getAllCards(), []);

  const [query, setQuery] = useState('');
  const [abilityFilter, setAbilityFilter] = useState<AbilityFilterMode>('ALL');
  const [selectedCardId, setSelectedCardId] = useState<string>(
    () =>
      initialCardId ||
      allCards.find((c) => getNormalizedCharacterEffects(c).some((e) => e.type === 'appear'))?.id ||
      allCards[0]?.id ||
      ''
  );
  const [scenario, setScenario] = useState<AbilityTraceConfig['scenario']>('auto_best');
  const [setupFlags, setSetupFlags] = useState<AbilityTraceConfig['setupFlags']>(DEFAULT_TRACE_SETUP_FLAGS);
  const [traceResult, setTraceResult] = useState<AbilityTraceResult | null>(() =>
    selectedCardId
      ? runDetailedAbilityTrace({
          cardId: selectedCardId,
          scenario: 'auto_best',
          setupFlags: DEFAULT_TRACE_SETUP_FLAGS,
        })
      : null
  );
  const [batchAppearResult, setBatchAppearResult] = useState<BatchAppearAuditSummary | null>(null);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCards.filter((c) => {
      if (abilityFilter !== 'ALL') {
        if (abilityFilter === 'event' || abilityFilter === 'item') {
          if (c.subtype !== abilityFilter) return false;
        } else if (abilityFilter === 'pet') {
          if (!c.isPet) return false;
        } else if (abilityFilter === 'conflicts') {
          if (!c.classificationAudit?.conflicts.length) return false;
        } else if (abilityFilter === 'manual_review') {
          if (!c.classificationAudit?.requiresManualReview) return false;
        } else {
          const normEffs = getNormalizedCharacterEffects(c);
          if (
            !normEffs.some((e) => e.type === abilityFilter) &&
            !c.rawEffectText.toLowerCase().includes(abilityFilter === 'preplan' ? 'pre-plan' : abilityFilter)
          ) {
            return false;
          }
        }
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.rawEffectText.toLowerCase().includes(q) ||
        c.traits.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allCards, query, abilityFilter]);

  const selectedCard = useMemo(
    () => cardDB.getCardById(selectedCardId) ?? filteredCards[0] ?? allCards[0],
    [selectedCardId, filteredCards, allCards]
  );
  const profile = useMemo(
    () => (selectedCard ? getCompiledCardProfile(selectedCard.id) : null),
    [selectedCard]
  );

  const runTrace = (targetId = selectedCard?.id, targetScenario = scenario, targetFlags = setupFlags) => {
    if (!targetId) return;
    const res = runDetailedAbilityTrace({
      cardId: targetId,
      scenario: targetScenario,
      setupFlags: targetFlags,
    });
    setTraceResult(res);
  };

  const handleRunBatchAppearAudit = () => {
    const summary = runBatchAppearAbilityAudit();
    setBatchAppearResult(summary);
  };

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="isolated-test"
        description="Runs against the REAL Card Effect Engine, authoritative classification rules, and gameEngine in an isolated temporary match state — zero effect on player saves."
      />

      {/* Summary & Batch Audit Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 tabular-nums">
          <span>
            Total Cards <strong className="text-white">{coverage.totalCards}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Verified <strong className="text-emerald-300">{coverage.byStatus.IMPLEMENTED_VERIFIED}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Needs Test <strong className="text-sky-300">{coverage.byStatus.IMPLEMENTED_NEEDS_TEST}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Missing/Unsupported{' '}
            <strong className="text-rose-300">
              {coverage.byStatus.MISSING_IMPLEMENTATION + coverage.byStatus.UNSUPPORTED}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunBatchAppearAudit}
            className="flex min-h-[36px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Verify All Appear Printings</span>
          </button>
          <button
            type="button"
            onClick={onOpenLegacyBatchLab}
            className="flex min-h-[36px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-purple-400/40 bg-purple-500/15 px-3 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Full 1,022-Card Batch Sandbox</span>
          </button>
        </div>
      </div>

      {/* Batch Appear Verification Banner */}
      {batchAppearResult && (
        <div
          className={`rounded-xl border p-3 text-xs space-y-2 ${
            batchAppearResult.failedOrErrored.length === 0
              ? 'border-emerald-400/35 bg-emerald-950/25 text-emerald-100'
              : 'border-amber-400/40 bg-amber-950/25 text-amber-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              {batchAppearResult.failedOrErrored.length === 0 ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-300" />
              )}
              <span>
                Batch Appear Ability Audit ({batchAppearResult.totalAppearPrintings} printings tested across Hand + Retirement entry)
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-300">
              Hand: {batchAppearResult.passedHandEntry}/{batchAppearResult.totalAppearPrintings} · Retirement:{' '}
              {batchAppearResult.passedRetirementEntry}/{batchAppearResult.totalAppearPrintings} · Failures:{' '}
              {batchAppearResult.failedOrErrored.length} · {batchAppearResult.durationMs}ms
            </span>
          </div>
          {batchAppearResult.failedOrErrored.length > 0 && (
            <div className="max-h-32 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10 bg-[#0b0d1f] p-2">
              {batchAppearResult.failedOrErrored.map((f, idx) => (
                <div key={`${f.cardId}-${idx}`} className="flex items-center justify-between gap-2 py-1 text-[11px]">
                  <span className="truncate">
                    <strong className="font-mono text-amber-300">{f.cardNumber}</strong> {f.cardName} — {f.reason}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCardId(f.cardId);
                      setScenario('play_character_appear');
                      runTrace(f.cardId, 'play_character_appear', setupFlags);
                    }}
                    className="shrink-0 font-semibold text-sky-300 hover:underline"
                  >
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Card Picker */}
        <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#121530] overflow-hidden flex flex-col">
          <div className="space-y-2 border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search card, code, trait, or text..."
                className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] py-2 pl-8 pr-3 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <select
              value={abilityFilter}
              onChange={(e) => setAbilityFilter(e.target.value as AbilityFilterMode)}
              className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="ALL">All Cards ({allCards.length})</option>
              <option value="appear">Appear Abilities</option>
              <option value="preplan">Pre-plan Abilities</option>
              <option value="activated">Activated Abilities</option>
              <option value="farewell">Farewell Abilities</option>
              <option value="passive">Passive / Aura Abilities</option>
              <option value="event">Event Cards</option>
              <option value="item">Item Cards</option>
              <option value="pet">Genuine Pet Characters</option>
              <option value="conflicts">Classification Conflicts Audited</option>
              <option value="manual_review">Manual Review Queue</option>
            </select>
          </div>

          <div className="max-h-[560px] flex-1 overflow-y-auto divide-y divide-white/5">
            {filteredCards.slice(0, 150).map((c) => {
              const sel = selectedCard?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCardId(c.id);
                    runTrace(c.id, scenario, setupFlags);
                  }}
                  className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left text-xs transition ${
                    sel ? 'bg-amber-500/15 border-l-2 border-amber-400' : 'hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">{c.cardNumber}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {c.authoritativeType}
                      {c.classificationAudit?.conflicts.length ? ' · AUDITED' : ''}
                    </span>
                  </div>
                  <div className="truncate font-semibold text-white">{c.name}</div>
                  <div className="truncate text-[10px] text-slate-400">
                    {c.rulesText ? c.rulesText.replace(/\n/g, ' ') : '(Vanilla)'}
                  </div>
                </button>
              );
            })}
            {filteredCards.length > 150 && (
              <div className="px-3 py-2 text-center text-[10px] text-slate-400 tabular-nums">
                Showing first 150 of {filteredCards.length} matching cards — refine search to narrow.
              </div>
            )}
          </div>
        </div>

        {/* Right: Ability & Classification Inspector + Scenario Config + Execution Pipeline + 8-Step Trace */}
        <div className="lg:col-span-8 space-y-4">
          {selectedCard && (
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
              <div className="flex flex-wrap gap-3">
                <div className="w-20 shrink-0">
                  <KayouCardView card={selectedCard} customImages={customImages} compact showPlaceholderLabel={false} />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <span className="font-bold text-amber-300">{selectedCard.cardNumber}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-200 uppercase">{selectedCard.authoritativeType}</span>
                    <span className="text-slate-600">·</span>
                    <span className={selectedCard.isPet ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                      Pet: {selectedCard.isPet ? 'YES' : 'NO'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white">{selectedCard.name}</h3>

                  {/* Separated Rules Text, Subtext, and Flavour Text */}
                  <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-2.5 text-xs space-y-1.5">
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        Printed Rules Text
                      </span>
                      <div className="mt-0.5 text-slate-100 whitespace-pre-wrap">
                        {selectedCard.rulesText || '(Vanilla card — no printed ability text)'}
                      </div>
                    </div>
                    {selectedCard.subtext && (
                      <div className="border-t border-white/5 pt-1.5">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          Subtext (Isolated — Never Parsed as Type or Ability)
                        </span>
                        <div className="mt-0.5 text-slate-300 italic">{selectedCard.subtext}</div>
                      </div>
                    )}
                    {selectedCard.flavourText && (
                      <div className="border-t border-white/5 pt-1.5">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          Flavour Text (Isolated — Non-Mechanical)
                        </span>
                        <div className="mt-0.5 text-slate-400 italic">{selectedCard.flavourText}</div>
                      </div>
                    )}
                  </div>

                  {/* Authoritative Traits vs Referenced Keywords */}
                  <div className="grid gap-2 sm:grid-cols-2 text-[11px] text-slate-300">
                    <div className="rounded-lg border border-white/10 bg-[#0b0d1f] px-2.5 py-1.5">
                      <span className="text-slate-400">Authoritative Traits: </span>
                      <strong className="text-white">{selectedCard.traits.join(', ') || 'None'}</strong>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-[#0b0d1f] px-2.5 py-1.5">
                      <span className="text-slate-400">Referenced in Ability Text (Isolated): </span>
                      <strong className="text-sky-300">
                        {selectedCard.referencedKeywords.join(', ') || 'None'}
                      </strong>
                    </div>
                  </div>

                  {selectedCard.classificationAudit && selectedCard.classificationAudit.conflicts.length > 0 && (
                    <div className="rounded-lg border border-amber-400/30 bg-amber-950/20 px-2.5 py-2 text-[11px] text-amber-100 space-y-1">
                      <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                        Classification Audit Findings ({selectedCard.classificationAudit.conflicts.length})
                      </div>
                      {selectedCard.classificationAudit.conflicts.map((cf, idx) => (
                        <div key={idx}>
                          <span className="font-mono text-amber-200">[{cf.code}]</span> {cf.message}
                        </div>
                      ))}
                    </div>
                  )}

                  {profile && (
                    <div className="text-[11px] text-slate-300">
                      Triggers: <strong className="text-white">{profile.triggerTimings.join(', ') || 'None'}</strong> ·
                      Conditions: <strong className="text-white">{profile.conditions.join(', ') || 'None'}</strong> ·
                      Costs: <strong className="text-white">{profile.costs.join(', ') || 'Harmony only'}</strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Scenario & Board Condition Controls */}
              <div className="border-t border-white/10 pt-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-semibold text-slate-300">Scenario:</label>
                    <select
                      value={scenario}
                      onChange={(e) => {
                        const next = e.target.value as AbilityTraceConfig['scenario'];
                        setScenario(next);
                        runTrace(selectedCard.id, next, setupFlags);
                      }}
                      className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white"
                    >
                      {SCENARIO_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => runTrace(selectedCard.id, scenario, setupFlags)}
                    className="flex min-h-[38px] whitespace-nowrap items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Run Execution Trace</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px] text-slate-300">
                  {([
                    ['hasHandCards', 'Hand Cards (4+)'],
                    ['hasRetirementCards', 'Retirement Targets'],
                    ['hasRivalCharacters', 'Rival Characters'],
                    ['hasTreats', 'Nightmare Treats'],
                    ['hasPresents', 'Presents Attached'],
                    ['hasFaceUpScenes', 'Untapped Scenes'],
                    ['fillAllOwnLanes', 'Fill All 3 Lanes'],
                    ['markAlreadyActivatedThisTurn', 'Already Activated'],
                  ] as const).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#0b0d1f] px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={setupFlags[key]}
                        onChange={(e) => {
                          const next = { ...setupFlags, [key]: e.target.checked };
                          setSetupFlags(next);
                          runTrace(selectedCard.id, scenario, next);
                        }}
                      />
                      <span className="truncate">{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Readable 9-Stage Execution Pipeline + 8-Step Trace Output */}
          {traceResult && (
            <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  {traceResult.overallStatus === 'succeeded' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : traceResult.overallStatus === 'blocked_by_rule' ? (
                    <ShieldAlert className="h-4 w-4 text-amber-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                  )}
                  <span className="text-sm font-bold text-white">
                    Execution Trace · {traceResult.cardNumber} ({traceResult.scenario})
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  Status: {traceResult.overallStatus.toUpperCase()} · {traceResult.durationMs}ms
                </span>
              </div>

              {/* 9-Stage Readable Pipeline */}
              {traceResult.executionPipeline && traceResult.executionPipeline.length > 0 && (
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-2">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Readable Execution Pipeline
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-3">
                    {traceResult.executionPipeline.map((stage, idx) => {
                      const dotColor =
                        stage.status === 'passed'
                          ? 'text-emerald-400'
                          : stage.status === 'blocked'
                            ? 'text-amber-300'
                            : 'text-slate-400';
                      return (
                        <div key={idx} className="rounded border border-white/10 bg-[#121530] px-2.5 py-1.5 text-[11px]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-white">
                              {idx + 1}. {stage.label}
                            </span>
                            <span className={`font-mono text-[9px] font-bold uppercase ${dotColor}`}>
                              {stage.status}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-300 break-words">{stage.detail}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Trigger History Records */}
              {traceResult.triggerHistory && traceResult.triggerHistory.length > 0 && (
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1.5 text-xs">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Trigger History ({traceResult.triggerHistory.length})
                  </div>
                  <div className="divide-y divide-white/5">
                    {traceResult.triggerHistory.map((tr) => (
                      <div key={tr.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-[11px]">
                        <span className="text-slate-200">
                          <strong className="font-mono text-amber-300">{tr.cardNumber}</strong> ·{' '}
                          <span className="font-mono text-sky-300">[{tr.triggerType.toUpperCase()}]</span> via{' '}
                          <span className="font-mono text-slate-300">{tr.entrySource}</span>
                        </span>
                        <span className={tr.activated ? 'text-emerald-300 font-semibold' : 'text-amber-300'}>
                          {tr.activated ? 'ACTIVATED' : 'SKIPPED'} — {tr.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="divide-y divide-white/5 rounded-lg border border-white/10 bg-[#0b0d1f]">
                {traceResult.steps.map((st) => {
                  const statusColor =
                    st.status === 'passed'
                      ? 'text-emerald-400'
                      : st.status === 'blocked'
                        ? 'text-amber-300'
                        : st.status === 'failed'
                          ? 'text-rose-400'
                          : 'text-slate-400';
                  return (
                    <div key={st.stepNumber} className="grid gap-1 px-3 py-2 text-xs sm:grid-cols-12 sm:items-start">
                      <div className="sm:col-span-4 font-semibold text-slate-200">{st.stage}</div>
                      <div className={`sm:col-span-2 font-mono text-[10px] font-bold uppercase ${statusColor}`}>
                        {st.status}
                      </div>
                      <div className="sm:col-span-6 text-slate-300 break-words">{st.detail}</div>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                  <div className="font-mono text-[10px] font-bold uppercase text-sky-300">Board State Diff</div>
                  {traceResult.boardDiff.length === 0 ? (
                    <div className="mt-1 text-slate-400">No board zone changes recorded.</div>
                  ) : (
                    <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-emerald-200">
                      {traceResult.boardDiff.map((d, i) => (
                        <li key={i}>• {d}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                  <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-sky-300">
                    <Sparkles className="h-3 w-3" />
                    <span>Engine Resolution Log ({traceResult.engineLogs.length})</span>
                  </div>
                  {traceResult.engineLogs.length === 0 ? (
                    <div className="mt-1 text-slate-400">No engine log entries emitted.</div>
                  ) : (
                    <ul className="mt-1.5 max-h-36 overflow-y-auto space-y-1 text-[11px] text-slate-200">
                      {traceResult.engineLogs.map((l, i) => (
                        <li key={i}>• {l}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

