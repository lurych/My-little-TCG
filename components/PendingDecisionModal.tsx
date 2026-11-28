import React from 'react';
import { Crosshair, Eye, Sparkles } from 'lucide-react';
import { CardThumbnail } from './CardThumbnail';
import { KayouCardView } from './KayouCardView';
import { cardDB } from '../data/cards/cardDatabase';
import { getOpponentLaneDisplayOrder } from '../engine/laneSystem';
import { CardImageOverride, KayouCard } from '../types/card';
import { GameAction, GameState, PendingDecision, PendingDecisionKind } from '../types/game';

const BOARD_TARGETING_KINDS = new Set<PendingDecisionKind>([
  'CHOOSE_TARGET_SLOT',
  'CHOOSE_EMPTY_SLOT',
  'CHOOSE_SCENE_TARGET',
  'CHOOSE_ITEM_TARGET',
  'CHOOSE_PLAN_TARGET',
]);

export function isBoardTargetingDecision(
  decision: PendingDecision | null | undefined,
  mySeatIndex: 0 | 1
): boolean {
  if (!decision || decision.playerIndex !== mySeatIndex) return false;
  if (!BOARD_TARGETING_KINDS.has(decision.kind)) return false;
  const hasVisibleRevealed = (decision.revealedCards ?? []).some(
    (cid) => Boolean(cid) && cid !== '__HIDDEN__' && Boolean(cardDB.getCardById(cid))
  );
  return !hasVisibleRevealed;
}

interface PendingDecisionModalProps {
  decision: PendingDecision;
  gameState: GameState;
  mySeatIndex: 0 | 1;
  customImages: Record<string, CardImageOverride>;
  onInspectCard: (card: KayouCard) => void;
  onDispatchAction: (action: GameAction) => void;
}

function isDeclineOptionId(id: string): boolean {
  return (
    id.includes('decline') ||
    id === 'bake-no' ||
    id === 'slot-skip' ||
    id === 'discard-done' ||
    id === 'upkeep-done' ||
    id === 'plan-skip'
  );
}

export const PendingDecisionModal: React.FC<PendingDecisionModalProps> = ({
  decision,
  gameState,
  mySeatIndex,
  customImages,
  onInspectCard,
  onDispatchAction,
}) => {
  const isMine = decision.playerIndex === mySeatIndex;
  const actorName = gameState.players[decision.playerIndex]?.name ?? 'Player';

  if (!isMine) {
    return (
      <div className="fixed inset-x-0 bottom-4 z-40 mx-auto max-w-md px-4">
        <div className="rounded-xl border border-amber-300/40 bg-[#141736]/95 px-4 py-3 text-center text-xs text-amber-100 shadow-2xl">
          {decision.kind === 'PREPLAN_TRIGGER_CHOICE' ? (
            <>
              Waiting for <span className="font-bold text-white">{actorName}</span> to decide whether to trigger{' '}
              <span className="font-semibold text-amber-300">Pre-plan</span>...
            </>
          ) : (
            <>
              Waiting for <span className="font-bold text-white">{actorName}</span> to resolve{' '}
              <span className="font-semibold text-amber-300">{decision.sourceCardName ?? 'effect'}</span>...
            </>
          )}
        </div>
      </div>
    );
  }

  const visibleRevealed = (decision.revealedCards ?? [])
    .filter((cid) => cid && cid !== '__HIDDEN__')
    .map((cid) => cardDB.getCardById(cid))
    .filter((c): c is KayouCard => Boolean(c));

  const sourceCard = decision.sourceCardId ? cardDB.getCardById(decision.sourceCardId) : undefined;
  const isBoardDock = isBoardTargetingDecision(decision, mySeatIndex);

  const pickOption = (optionId: string) => {
    onDispatchAction({
      type: 'RESOLVE_DECISION',
      playerIndex: mySeatIndex,
      decisionId: decision.id,
      optionId,
    });
  };

  // Non-blocking floating Targeting HUD Dock so the player can click glowing targets directly on the battlefield OR tap quick-pick chips
  if (isBoardDock) {
    const oppDisplayOrder = getOpponentLaneDisplayOrder(gameState);
    const primaryOptions = decision.options
      .filter((opt) => !isDeclineOptionId(opt.id))
      .sort((a, b) => {
        if (
          a.ownerIndex !== undefined &&
          b.ownerIndex !== undefined &&
          a.ownerIndex === b.ownerIndex &&
          a.ownerIndex !== mySeatIndex &&
          a.slotIndex !== undefined &&
          b.slotIndex !== undefined
        ) {
          return (
            oppDisplayOrder.indexOf(a.slotIndex as 0 | 1 | 2) -
            oppDisplayOrder.indexOf(b.slotIndex as 0 | 1 | 2)
          );
        }
        return 0;
      });
    const declineOptions = decision.options.filter((opt) => isDeclineOptionId(opt.id));

    return (
      <div
        role="region"
        aria-label="Board Target Selection"
        className="pointer-events-none fixed inset-x-0 bottom-3 z-40 mx-auto max-w-5xl px-3"
      >
        <div className="pointer-events-auto rounded-2xl border-2 border-amber-300/80 bg-[#111533]/96 p-3 shadow-[0_14px_44px_rgba(0,0,0,0.82)] backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {sourceCard && (
                <CardThumbnail
                  card={sourceCard}
                  customImages={customImages}
                  size="sm"
                  onClick={() => onInspectCard(sourceCard)}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold tracking-wider uppercase">
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{decision.sourceCardName ?? 'Target Selection'}</span>
                  </span>
                  <span className="text-sky-300">Click a glowing target on the mat or pick below</span>
                </div>
                <p className="mt-0.5 text-sm font-bold leading-snug text-white">{decision.prompt}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {sourceCard && (
                <button
                  type="button"
                  onClick={() => onInspectCard(sourceCard)}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Inspect</span>
                </button>
              )}
              {declineOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => pickOption(opt.id)}
                  className="min-h-[34px] rounded-lg border border-white/20 bg-slate-800/90 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {primaryOptions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
              {primaryOptions.map((opt) => {
                const optCard = opt.cardId ? cardDB.getCardById(opt.cardId) : undefined;
                const isRivalOpt = opt.ownerIndex !== undefined && opt.ownerIndex !== mySeatIndex;
                return (
                  <div
                    key={opt.id}
                    className={`flex items-center overflow-hidden rounded-lg border transition ${
                      isRivalOpt
                        ? 'border-rose-400/70 bg-rose-950/65 hover:border-amber-300 hover:bg-rose-900/70'
                        : 'border-amber-300/65 bg-sky-950/75 hover:border-amber-200 hover:bg-sky-900/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => pickOption(opt.id)}
                      className="flex min-h-[38px] items-center gap-2 px-2.5 py-1 text-left"
                    >
                      {optCard && (
                        <CardThumbnail card={optCard} customImages={customImages} size="xs" />
                      )}
                      <div>
                        <div className="text-xs font-bold text-white">{opt.label}</div>
                        {opt.description && (
                          <div className="text-[10px] leading-tight text-slate-300">{opt.description}</div>
                        )}
                      </div>
                    </button>
                    {optCard && (
                      <button
                        type="button"
                        onClick={() => onInspectCard(optCard)}
                        title={`Inspect ${optCard.name}`}
                        className="flex h-full min-h-[38px] items-center justify-center border-l border-white/10 px-2 text-slate-300 hover:bg-white/10 hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const isPreplanModal = decision.kind === 'PREPLAN_TRIGGER_CHOICE';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isPreplanModal ? 'Pre-plan Trigger Decision' : 'Resolve Card Effect Choice'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <div
        className={`max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border-2 bg-[#141736] p-4 shadow-2xl sm:p-6 ${
          isPreplanModal ? 'border-amber-400/75 shadow-[0_0_40px_rgba(251,191,36,0.2)]' : 'border-sky-400/50'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex min-w-0 items-start gap-3">
            {sourceCard && (
              <CardThumbnail
                card={sourceCard}
                customImages={customImages}
                size="sm"
                onClick={() => onInspectCard(sourceCard)}
              />
            )}
            <div className="min-w-0">
              <div
                className={`flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase ${
                  isPreplanModal ? 'text-amber-300' : 'text-sky-300'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  {isPreplanModal
                    ? `Pre-plan Trigger · ${decision.sourceCardName ?? 'Plan Card'}`
                    : decision.sourceCardName ?? 'Card Effect Resolution'}
                </span>
              </div>
              <h2 className="mt-1 font-display text-lg font-bold text-white sm:text-xl">{decision.prompt}</h2>
            </div>
          </div>
          {sourceCard && (
            <button
              type="button"
              onClick={() => onInspectCard(sourceCard)}
              className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Inspect Card</span>
            </button>
          )}
        </div>

        {/* Visual display of Revealed cards (Top N of Deck, Plans, Rival revealed card) */}
        {visibleRevealed.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold tracking-wider text-amber-200 uppercase">
              Revealed Cards ({visibleRevealed.length})
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {visibleRevealed.map((card, idx) => (
                <KayouCardView
                  key={`${card.id}-${idx}`}
                  card={card}
                  customImages={customImages}
                  compact
                  showPlaceholderLabel={false}
                  onClick={() => onInspectCard(card)}
                  onInspect={() => onInspectCard(card)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Decision Options */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
            Select One Option
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {decision.options.map((opt) => {
              const optCard = opt.cardId ? cardDB.getCardById(opt.cardId) : undefined;
              const isDecline = isDeclineOptionId(opt.id);
              return (
                <div
                  key={opt.id}
                  className={`flex items-stretch gap-1.5 rounded-xl border transition ${
                    isDecline
                      ? 'border-white/15 bg-slate-900/70 hover:border-white/30'
                      : 'border-sky-400/40 bg-sky-950/40 hover:border-amber-300/80 hover:bg-sky-900/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => pickOption(opt.id)}
                    className="flex min-h-[56px] flex-1 items-center gap-2.5 px-3 py-2 text-left"
                  >
                    {optCard && (
                      <CardThumbnail card={optCard} customImages={customImages} size="sm" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white">{opt.label}</div>
                      {optCard && (
                        <div className="mt-0.5 font-mono-num text-[10px] text-amber-200/90">
                          {optCard.subtype.toUpperCase()} · Cost {optCard.harmonyCost}
                          {optCard.subtype === 'character' ? ` · Inspo ${optCard.inspiration}` : ''}
                        </div>
                      )}
                      {opt.description && (
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-300">{opt.description}</div>
                      )}
                    </div>
                  </button>
                  {optCard && (
                    <button
                      type="button"
                      onClick={() => onInspectCard(optCard)}
                      title={`Inspect ${optCard.name}`}
                      className="flex min-w-[40px] items-center justify-center border-l border-white/10 px-2 text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

