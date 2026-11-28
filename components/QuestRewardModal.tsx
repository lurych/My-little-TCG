import React from 'react';
import { ArrowRight, Award, CheckCircle2, Heart, PackageOpen, Sparkles, X } from 'lucide-react';
import { QUESTS } from '../data/campaign/storyCampaign';
import { cardDB } from '../data/cards/cardDatabase';
import { getNpcById } from '../data/characters/npcs';
import { CardImageOverride, KayouCard } from '../types/card';
import { Quest, QuestRewardRecord } from '../types/rpg';
import { KayouCardView } from './KayouCardView';
import { NpcPortrait } from './NpcPortrait';

interface QuestRewardModalProps {
  record: QuestRewardRecord;
  collection: Record<string, number>;
  customImages: Record<string, CardImageOverride>;
  showPlaceholderLabel: boolean;
  nextQuest?: Quest | null;
  onGoToQuest?: (quest: Quest) => void;
  onInspectCard: (card: KayouCard) => void;
  onClose: () => void;
}

export const QuestRewardModal: React.FC<QuestRewardModalProps> = ({
  record,
  collection,
  customImages,
  showPlaceholderLabel,
  nextQuest,
  onGoToQuest,
  onInspectCard,
  onClose,
}) => {
  const giverNpc = record.giverNpcId ? getNpcById(record.giverNpcId) : undefined;
  const awardedCards = record.awardedCardIds
    .map((id) => cardDB.getCardById(id))
    .filter((c): c is KayouCard => Boolean(c));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-amber-300/40 bg-[#171436] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            {giverNpc ? (
              <NpcPortrait npc={giverNpc} customImages={customImages} size="md" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                <Award className="h-6 w-6" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Quest Completed · {record.rewardTier} Tier</span>
              </div>
              <h2 className="mt-0.5 font-display text-xl font-bold text-white sm:text-2xl">
                {record.questTitle}
              </h2>
              {giverNpc && (
                <div className="text-xs text-slate-300">Presented by {giverNpc.name}</div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close quest reward summary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Numeric & Progression Rewards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-amber-400/25 bg-slate-950/70 p-3 text-center">
            <div className="font-mono-num text-lg font-bold text-amber-300">+{record.bits}</div>
            <div className="text-[11px] text-slate-400">Harmony Bits</div>
          </div>
          <div className="rounded-xl border border-sky-400/25 bg-slate-950/70 p-3 text-center">
            <div className="font-mono-num text-lg font-bold text-sky-300">+{record.xp}</div>
            <div className="text-[11px] text-slate-400">Experience XP</div>
          </div>
          <div className="rounded-xl border border-rose-400/25 bg-slate-950/70 p-3 text-center">
            <div className="flex items-center justify-center gap-1 font-mono-num text-lg font-bold text-rose-300">
              <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
              <span>+{record.friendshipPoints}</span>
            </div>
            <div className="text-[11px] text-slate-400">Friendship</div>
          </div>
          <div className="rounded-xl border border-emerald-400/25 bg-slate-950/70 p-3 text-center">
            <div className="flex items-center justify-center gap-1 font-mono-num text-lg font-bold text-emerald-300">
              <PackageOpen className="h-4 w-4" />
              <span>+{record.packs}</span>
            </div>
            <div className="text-[11px] text-slate-400">
              {record.packSetCode ? `${record.packSetCode} Packs` : 'Booster Packs'}
            </div>
          </div>
        </div>

        {/* Earned Card Reward Showcase */}
        {awardedCards.length > 0 && (
          <div className="mt-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles className="h-4 w-4" />
                <span>Card Reward Added to Collection</span>
              </div>
              <span className="text-[11px] text-slate-400">Click card to inspect details</span>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {awardedCards.map((card) => (
                  <div
                    key={card.id}
                    className="flex flex-col gap-2 rounded-xl border border-amber-300/30 bg-slate-950/80 p-3"
                  >
                    <KayouCardView
                      card={card}
                      customImages={customImages}
                      ownedCount={collection[card.id] ?? 1}
                      showPlaceholderLabel={showPlaceholderLabel}
                      onClick={() => onInspectCard(card)}
                      onInspect={() => onInspectCard(card)}
                    />
                    <div className="text-xs text-slate-300">
                      <span className="font-semibold text-white">{card.name}</span> ·{' '}
                      <span className="font-mono-num text-amber-300">{card.rarity}</span> ·{' '}
                      <span className="font-mono-num text-slate-400">{card.cardNumber}</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Unlocked Quests / Friends Notice */}
        {(record.unlockedQuestIds.length > 0 || record.unlockedNpcIds.length > 0) && (
          <div className="mt-4 space-y-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-100">
            {record.unlockedNpcIds.length > 0 && (
              <div>
                <span className="font-semibold text-emerald-300">Friends Unlocked: </span>
                {record.unlockedNpcIds
                  .map((nid) => getNpcById(nid)?.name ?? nid)
                  .join(', ')}
              </div>
            )}
            {record.unlockedQuestIds.length > 0 && (
              <div>
                <span className="font-semibold text-amber-300">New Quests Available: </span>
                {record.unlockedQuestIds
                  .map((qid) => QUESTS.find((q) => q.id === qid)?.title ?? qid)
                  .join(' · ')}
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          {nextQuest && onGoToQuest && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToQuest(nextQuest);
              }}
              className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-400/45 bg-sky-500/20 px-5 text-xs font-bold text-sky-100 hover:bg-sky-500/30"
            >
              <span>Next: {nextQuest.title}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] whitespace-nowrap rounded-xl bg-amber-500 px-6 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            Continue Adventure
          </button>
        </div>
      </div>
    </div>
  );
};
