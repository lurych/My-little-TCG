import React, { useEffect, useRef } from 'react';
import { Eye, Layers, ShieldAlert, X } from 'lucide-react';
import { cardDB } from '../data/cards/cardDatabase';
import { getSleeveSpec } from '../data/cosmetics/sleeveCatalog';
import { CardImageOverride, KayouCard } from '../types/card';
import { CardSleeveArt } from './CardSleeveArt';
import { KayouCardView } from './KayouCardView';

export interface FlyingCardAnimation {
  id: string;
  kind: 'draw' | 'opp_draw' | 'play' | 'attach' | 'retire' | 'event';
  cardId?: string;
  sleeveId?: string | null;
  from: { left: number; top: number; width: number; height: number };
  to: { left: number; top: number; width: number; height: number };
}

const FlyingCardItem: React.FC<{
  anim: FlyingCardAnimation;
  customImages: Record<string, CardImageOverride>;
}> = ({ anim, customImages }) => {
  const elRef = useRef<HTMLDivElement | null>(null);
  const card = anim.cardId ? cardDB.getCardById(anim.cardId) : undefined;

  useEffect(() => {
    const el = elRef.current;
    if (!el || typeof el.animate !== 'function') return;

    const dx = anim.to.left - anim.from.left;
    const dy = anim.to.top - anim.from.top;
    const isRetire = anim.kind === 'retire';
    const isDraw = anim.kind === 'draw' || anim.kind === 'opp_draw';
    const isEvent = anim.kind === 'event';
    const arcLift = isDraw ? -40 : isRetire ? -24 : isEvent ? -48 : -28;
    const duration = isDraw || anim.kind === 'play' ? 430 : isRetire ? 390 : 350;

    const animation = el.animate(
      [
        {
          transform: isRetire
            ? 'translate3d(0px, 0px, 0) scale(0.95) rotate(0deg)'
            : 'translate3d(0px, 0px, 0) scale(0.76) rotate(-4deg)',
          opacity: isRetire ? 0.92 : 0.98,
        },
        {
          transform: `translate3d(${dx * 0.48}px, ${dy * 0.48 + arcLift}px, 0) scale(${
            isRetire ? 0.88 : isEvent ? 1.12 : 1.07
          }) rotate(${isRetire ? 4 : 2.5}deg)`,
          opacity: isRetire ? 0.85 : 1,
          offset: 0.52,
        },
        {
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${isRetire ? 0.62 : 1}) rotate(0deg)`,
          opacity: isRetire ? 0.1 : 0.18,
        },
      ],
      {
        duration,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      }
    );

    return () => {
      animation.cancel();
    };
  }, [anim]);

  return (
    <div
      ref={elRef}
      style={{
        position: 'fixed',
        left: anim.from.left,
        top: anim.from.top,
        width: Math.max(76, Math.min(126, anim.from.width || 96)),
        zIndex: 52,
      }}
      className="pointer-events-none origin-center drop-shadow-[0_20px_32px_rgba(0,0,0,0.72)]"
    >
      {anim.kind === 'opp_draw' || !card ? (
        <CardSleeveArt sleeveId={anim.sleeveId} compact className="h-[116px] w-[82px] border-2 border-amber-200/75" />
      ) : (
        <KayouCardView
          card={card}
          customImages={customImages}
          compact
          interactiveFoil={false}
          showPlaceholderLabel={false}
        />
      )}
    </div>
  );
};

export const FlyingCardOverlay: React.FC<{
  animations: FlyingCardAnimation[];
  customImages: Record<string, CardImageOverride>;
  reducedMotion: boolean;
}> = ({ animations, customImages, reducedMotion }) => {
  if (reducedMotion || animations.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      {animations.map((anim) => (
        <FlyingCardItem key={anim.id} anim={anim} customImages={customImages} />
      ))}
    </div>
  );
};

interface RetirementPileModalProps {
  ownerName: string;
  isOpponent: boolean;
  cardIds: string[];
  customImages: Record<string, CardImageOverride>;
  onInspectCard: (card: KayouCard) => void;
  onClose: () => void;
}

export const RetirementPileModal: React.FC<RetirementPileModalProps> = ({
  ownerName,
  isOpponent,
  cardIds,
  customImages,
  onInspectCard,
  onClose,
}) => {
  const reversedCards = cardIds
    .map((id, originalIndex) => ({ card: cardDB.getCardById(id), originalIndex }))
    .filter((entry): entry is { card: KayouCard; originalIndex: number } => Boolean(entry.card))
    .reverse();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${ownerName} Retirement Area`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-amber-300/40 bg-[#121636] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <Layers className={`h-5 w-5 ${isOpponent ? 'text-rose-300' : 'text-amber-300'}`} />
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                {ownerName}’s Retirement Area ({cardIds.length})
              </h2>
              <p className="text-[11px] text-slate-300">
                Public Discard Zone — Top-most retired cards appear first. Click any card to inspect full rules text.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close Retirement Area"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {reversedCards.length === 0 ? (
            <div className="flex min-h-[160px] flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-black/25 p-6 text-center text-xs text-slate-400">
              <Layers className="mb-2 h-7 w-7 opacity-40" />
              <p>No cards have been retired from play yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {reversedCards.map(({ card, originalIndex }, displayIdx) => (
                <div key={`${card.id}-${originalIndex}`} className="relative space-y-1">
                  <div className="flex items-center justify-between px-0.5 text-[10px] font-mono-num text-slate-400">
                    <span>#{originalIndex + 1}</span>
                    {displayIdx === 0 && <span className="font-bold text-amber-300">Top Card</span>}
                  </div>
                  <KayouCardView
                    card={card}
                    customImages={customImages}
                    compact
                    showPlaceholderLabel={false}
                    onClick={() => onInspectCard(card)}
                    onInspect={() => onInspectCard(card)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface DeckZoneSummaryModalProps {
  ownerName: string;
  isOpponent: boolean;
  zone: 'main' | 'scene';
  remainingCount: number;
  sleeveId?: string | null;
  onClose: () => void;
}

export const DeckZoneSummaryModal: React.FC<DeckZoneSummaryModalProps> = ({
  ownerName,
  isOpponent,
  zone,
  remainingCount,
  sleeveId,
  onClose,
}) => {
  const sleeve = getSleeveSpec(sleeveId);
  const title = zone === 'main' ? `${ownerName}’s Main Deck` : `${ownerName}’s Scene Deck`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-amber-300/40 bg-[#141736] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Zone Status</div>
            <h2 className="font-display text-lg font-bold text-white">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close Zone Summary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-slate-950/75 p-3.5">
          <CardSleeveArt sleeveId={sleeve.id} count={remainingCount} className="h-24 w-[68px] shrink-0 border-amber-200/50" />
          <div className="space-y-1 text-xs">
            <div className="font-mono-num text-base font-bold text-white">
              {remainingCount} {remainingCount === 1 ? 'Card' : 'Cards'} Remaining
            </div>
            <div className="text-[11px] text-slate-300">
              Sleeve: <span className="font-semibold text-amber-200">{sleeve.name}</span>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-sky-400/25 bg-sky-950/40 p-3 text-xs text-sky-100">
          {isOpponent ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" /> : <Eye className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />}
          <p className="leading-relaxed text-[11px] text-slate-200">
            By Kayou TCG rules, the order and contents of un-drawn {zone === 'main' ? 'Main' : 'Scene'} Deck cards remain face-down and hidden unless a verified card effect explicitly permits searching or peeking at the top cards.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] w-full rounded-xl bg-amber-500 text-xs font-bold text-slate-950 hover:bg-amber-400"
        >
          Back to Playmat
        </button>
      </div>
    </div>
  );
};
