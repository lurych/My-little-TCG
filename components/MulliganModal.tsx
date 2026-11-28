import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Eye, RefreshCw, Sparkles } from 'lucide-react';
import { KayouCardView } from './KayouCardView';
import { cardDB } from '../data/cards/cardDatabase';
import { CardImageOverride, KayouCard } from '../types/card';
import { GameAction, GameState } from '../types/game';

interface MulliganModalProps {
  gameState: GameState;
  mySeatIndex: 0 | 1;
  customImages: Record<string, CardImageOverride>;
  isTutorial?: boolean;
  tutorialDeckName?: string;
  tutorialInspectedCard?: boolean;
  onTutorialCardInspected?: (card: KayouCard) => void;
  onInspectCard: (card: KayouCard) => void;
  onDispatchAction: (action: GameAction) => void;
}

export const MulliganModal: React.FC<MulliganModalProps> = ({
  gameState,
  mySeatIndex,
  customImages,
  isTutorial = false,
  tutorialDeckName,
  tutorialInspectedCard = false,
  onTutorialCardInspected,
  onInspectCard,
  onDispatchAction,
}) => {
  const oppSeatIndex: 0 | 1 = mySeatIndex === 0 ? 1 : 0;
  const me = gameState.players[mySeatIndex];
  const opp = gameState.players[oppSeatIndex];
  const myM = gameState.mulliganState[mySeatIndex];
  const oppM = gameState.mulliganState[oppSeatIndex];
  const isStarter = gameState.startingPlayer === mySeatIndex;

  const currentDecider: 0 | 1 | null = !gameState.mulliganState[gameState.startingPlayer].completed
    ? gameState.startingPlayer
    : !gameState.mulliganState[gameState.startingPlayer === 0 ? 1 : 0].completed
      ? (gameState.startingPlayer === 0 ? 1 : 0)
      : null;
  const isMyTurnToDecide = currentDecider === mySeatIndex && !myM.completed;

  const [bottomOrder, setBottomOrder] = useState<number[]>(() => me.hand.map((_, idx) => idx));
  useEffect(() => {
    setBottomOrder(me.hand.map((_, idx) => idx));
  }, [me.hand]);

  const swapOrder = (posA: number, posB: number) => {
    setBottomOrder((prev) => {
      if (posA < 0 || posB < 0 || posA >= prev.length || posB >= prev.length) return prev;
      const next = [...prev];
      [next[posA], next[posB]] = [next[posB], next[posA]];
      return next;
    });
  };

  const handleCardInspect = (card: KayouCard) => {
    onTutorialCardInspected?.(card);
    onInspectCard(card);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Opening Hand Mulligan"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border-2 border-amber-300/45 bg-[#121636] p-4 shadow-2xl sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>
                {isTutorial
                  ? `Step 2 — Opening Hand (${tutorialDeckName ?? 'Your Deck'})`
                  : 'Opening Hand & Sequential Mulligan'}
              </span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
              {myM.completed
                ? 'Hand Confirmed — Waiting on Rival'
                : !isMyTurnToDecide
                  ? `Waiting on First Player (${opp.name})`
                  : myM.usedMulligan
                    ? 'Inspect Replacement Opening Hand'
                    : 'Inspect Your 5 Opening Cards'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {isTutorial ? (
                <>
                  These 5 cards come directly from your account deck. Amber shows{' '}
                  <span className="font-semibold text-amber-200">Harmony Cost</span>; blue shows{' '}
                  <span className="font-semibold text-sky-200">Inspiration Power</span>. You may Keep this hand or take{' '}
                  <span className="font-semibold text-white">1 Mulligan</span> (put all 5 on bottom and draw 5 replacements).
                </>
              ) : (
                <>
                  Kayou v1.3.0 Rules: First Player decides first, then Second Player. Put all 5 opening cards on the bottom of Main Deck (in chosen order) and draw 5 replacements (max{' '}
                  <span className="font-semibold text-white">1 Mulligan</span>).{' '}
                  <span className="font-semibold text-sky-300">
                    {isStarter ? 'You go first (Turn 1 skips Draw; Turns 1–2 skip Contact).' : `${opp.name} goes first.`}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Rival Status</div>
            <div className="mt-0.5 font-semibold text-slate-100">
              {opp.name}:{' '}
              {oppM.completed ? (
                <span className="text-emerald-300">
                  {oppM.usedMulligan ? 'Mulliganed & Confirmed' : 'Kept Opening Hand'}
                </span>
              ) : currentDecider === oppSeatIndex ? (
                <span className="text-amber-300">Deciding Mulligan...</span>
              ) : (
                <span className="text-slate-400">Waiting after First Player</span>
              )}
            </div>
          </div>
        </div>

        {/* Tutorial Step 2 Interactive Inspection Prompt */}
        {isTutorial && isMyTurnToDecide && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              tutorialInspectedCard
                ? 'border-emerald-400/45 bg-emerald-950/45 text-emerald-100'
                : 'border-amber-400/55 bg-amber-950/40 text-amber-100'
            }`}
          >
            <div className="flex items-center gap-2">
              {tutorialInspectedCard ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
              ) : (
                <Eye className="h-4 w-4 shrink-0 text-amber-300" />
              )}
              <span>
                {tutorialInspectedCard
                  ? 'Card inspected! You can inspect more cards, test 1 Mulligan, or click Keep Hand & Begin Match.'
                  : 'Step 2 Checklist: Click any glowing card below to zoom in and read its Cost, Inspiration, and ability text.'}
              </span>
            </div>
          </div>
        )}

        {/* 5 Opening Cards Grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
          {bottomOrder.map((origIdx, orderPos) => {
            const cid = me.hand[origIdx];
            const card = cid ? cardDB.getCardById(cid) : undefined;
            if (!card) return null;
            const highlightForInspect = isTutorial && isMyTurnToDecide && !tutorialInspectedCard && orderPos === 0;
            return (
              <div
                key={`${cid}-${origIdx}`}
                className={`flex flex-col gap-1 rounded-xl transition ${
                  highlightForInspect ? 'p-1 ring-2 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.35)]' : ''
                }`}
              >
                {highlightForInspect && (
                  <div className="text-center text-[10px] font-bold uppercase tracking-wide text-amber-300">
                    Tap to Inspect
                  </div>
                )}
                <KayouCardView
                  card={card}
                  customImages={customImages}
                  highlightValid={highlightForInspect}
                  showPlaceholderLabel={false}
                  onClick={() => handleCardInspect(card)}
                  onInspect={() => handleCardInspect(card)}
                />
                {isMyTurnToDecide && !myM.usedMulligan && me.hand.length > 1 && (
                  <div className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-slate-300">
                    <button
                      type="button"
                      disabled={orderPos === 0}
                      onClick={() => swapOrder(orderPos, orderPos - 1)}
                      className="rounded p-0.5 hover:bg-white/10 disabled:opacity-30"
                      title="Move earlier in bottom-of-deck order"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    <span className="font-mono-num text-[9px] text-slate-400">Bottom #{orderPos + 1}</span>
                    <button
                      type="button"
                      disabled={orderPos === bottomOrder.length - 1}
                      onClick={() => swapOrder(orderPos, orderPos + 1)}
                      className="rounded p-0.5 hover:bg-white/10 disabled:opacity-30"
                      title="Move later in bottom-of-deck order"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Actions */}
        {myM.completed ? (
          <div className="flex items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-200">
            Final hand locked in ({me.hand.length} cards). Waiting for {opp.name} to confirm...
          </div>
        ) : !isMyTurnToDecide ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-950/35 px-4 py-3 text-xs font-semibold text-amber-200">
            <Clock className="h-4 w-4 shrink-0" />
            <span>First Player ({opp.name}) decides Mulligan first. Your buttons unlock right after they keep their hand.</span>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-300">
              Tap any card to zoom &amp; read its full ability.{' '}
              {!myM.usedMulligan && 'Use Bottom # arrows if you want to set bottom-of-deck order on Mulligan.'}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {!myM.usedMulligan && (
                <button
                  type="button"
                  onClick={() =>
                    onDispatchAction({
                      type: 'MULLIGAN_DECISION',
                      playerIndex: mySeatIndex,
                      keep: false,
                      bottomOrder,
                    })
                  }
                  className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-sky-400/50 bg-sky-500/15 px-4 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Mulligan (Bottom 5 &amp; Draw 5)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onDispatchAction({ type: 'MULLIGAN_DECISION', playerIndex: mySeatIndex, keep: true })}
                className={`flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-amber-500 px-6 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-amber-400 ${
                  isTutorial && tutorialInspectedCard ? 'ring-2 ring-amber-200 ring-offset-2 ring-offset-[#121636]' : ''
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{myM.usedMulligan ? 'Confirm Final Hand & Begin Match' : 'Keep Hand & Begin Match'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
