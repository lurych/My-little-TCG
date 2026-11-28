import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Gift,
  Lock,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { getSecretChallengeById, getSecretPathById } from '../data/progression/mysteryAdventureData';
import { evaluateSecretChallengeAccess, getMysteryState } from '../game/mysteryAdventureManager';
import { validateDeck } from '../engine/deckValidation';
import type { PlayerSaveState } from '../types/rpg';

interface SecretChallengeModalProps {
  challengeId: string;
  save: PlayerSaveState;
  starting?: boolean;
  onClose: () => void;
  onConfirmStartBattle: (challengeId: string) => void;
}

export const SecretChallengeModal: React.FC<SecretChallengeModalProps> = ({
  challengeId,
  save,
  starting = false,
  onClose,
  onConfirmStartBattle,
}) => {
  const challenge = getSecretChallengeById(challengeId);
  const path = challenge ? getSecretPathById(challenge.pathId) : undefined;
  const mystery = useMemo(() => getMysteryState(save), [save]);
  const activeDeck = useMemo(
    () => save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0],
    [save.decks, save.activeDeckId]
  );
  const deckValidation = useMemo(() => {
    if (!activeDeck) return { valid: false, errors: ['No active deck found.'] };
    const issues = validateDeck(activeDeck);
    return { valid: issues.length === 0, errors: issues.map((i) => i.message) };
  }, [activeDeck]);

  if (!challenge || !path) return null;

  const access = evaluateSecretChallengeAccess(challenge, save);
  const record = mystery.secretBattleRecords[challenge.id];
  const canLaunch = access.unlocked && access.canAffordStake && deckValidation.valid && !starting;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/82 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-fuchsia-400/40 bg-[#131026] text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Banner */}
        <div className="px-5 py-4 border-b border-white/10 bg-gradient-to-r from-[#24163d] via-[#2b1847] to-[#171832] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300">
              Secret Challenge · Tier {challenge.tier} · {challenge.difficulty}
            </div>
            <h2 className="text-lg font-extrabold text-white mt-0.5 truncate">{challenge.name}</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {path.name} · {challenge.opponentName}, {challenge.opponentTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Secret Challenge"
            className="w-10 h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Challenger Intro */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 flex items-start gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-fuchsia-500/30 to-amber-400/20 border border-fuchsia-300/35 flex items-center justify-center text-2xl shrink-0">
              {challenge.avatarBadge}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">{challenge.opponentName}</div>
              <div className="text-[11px] text-amber-200/90">
                Deck: {challenge.deckName} · {challenge.opponentArchetype}
              </div>
              <p className="text-xs text-slate-300 italic mt-1.5 leading-relaxed">
                “{challenge.introQuote}”
              </p>
            </div>
          </div>

          {/* Stakes & 5-Pack Bounty Box */}
          <div className="rounded-xl border border-amber-400/35 bg-amber-950/20 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                {access.bountyAlreadyClaimed
                  ? 'Mastery Rematch Rules (5-Pack Bounty Already Claimed)'
                  : 'High-Stakes Bits Agreement (Gameplay-Only Bits)'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-950/60 border border-white/10 p-3">
                <div className="text-slate-400 text-[11px]">Bits Stake at Risk</div>
                <div className="mt-1 text-base font-extrabold text-rose-300 tabular-nums inline-flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-300" />
                  {access.effectiveStakeBits > 0 ? `${access.effectiveStakeBits} Bits` : '0 Bits (Practice)'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Your Balance: <span className="text-white font-semibold tabular-nums">{save.bits} Bits</span>
                </div>
              </div>

              <div className="rounded-lg bg-slate-950/60 border border-white/10 p-3">
                <div className="text-slate-400 text-[11px]">Victory Prize</div>
                <div className="mt-1 text-base font-extrabold text-emerald-300 inline-flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-amber-300" />
                  {access.bountyAlreadyClaimed ? 'Mastery XP' : `5 ${challenge.rewardPackSetCode} Packs`}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {access.bountyAlreadyClaimed
                    ? 'Bounty already unlocked once'
                    : `Stake returned + ${challenge.rewardXp} XP`}
                </div>
              </div>
            </div>

            <ul className="space-y-1 text-[11px] text-slate-200">
              <li>• Official Kayou TCG rules — both players use legal 50-card decks.</li>
              {!access.bountyAlreadyClaimed ? (
                <>
                  <li>• Victory refunds your {challenge.stakeBits} Bits stake and immediately adds <strong>5 {challenge.rewardPackSetCode} Booster Packs</strong> to your inventory.</li>
                  <li>• Defeat (or forfeiting mid-battle) loses the {challenge.stakeBits} Bits stake and awards 0 packs. You may retry anytime.</li>
                </>
              ) : (
                <li>• You already claimed the one-time 5-Pack Bounty from {challenge.opponentName}. Rematch freely with 0 Bits at risk!</li>
              )}
            </ul>
          </div>

          {/* Battle Record & Deck Readiness */}
          <div className="text-xs text-slate-300 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Active Deck</span>
              <span className={deckValidation.valid ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>
                {activeDeck?.name ?? 'None'} ({deckValidation.valid ? 'Legal' : 'Invalid Deck'})
              </span>
            </div>
            {record && record.attempts > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Your Record vs {challenge.opponentName}</span>
                <span className="text-white font-semibold tabular-nums">
                  {record.wins} Wins · {record.losses} Losses
                </span>
              </div>
            )}
          </div>

          {/* Warnings / Blockers */}
          {!access.unlocked && (
            <div className="rounded-xl border border-rose-400/35 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Challenge Locked</div>
                <p className="mt-0.5">{access.missingReasons.join(' · ')}</p>
              </div>
            </div>
          )}

          {access.unlocked && !access.canAffordStake && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Insufficient Harmony Bits</div>
                <p className="mt-0.5">
                  You need at least {access.effectiveStakeBits} Bits to accept this challenge (you currently have {save.bits} Bits). Earn more Bits from story duels, landmarks, or daily tasks.
                </p>
              </div>
            </div>
          )}

          {!deckValidation.valid && (
            <div className="rounded-xl border border-rose-400/35 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Active Deck Not Legal</div>
                <p className="mt-0.5">{deckValidation.errors[0] ?? 'Switch to a legal 50-card deck in Deck Builder first.'}</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-white/10 bg-[#0e0c1d] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canLaunch}
            onClick={() => onConfirmStartBattle(challenge.id)}
            className={`min-h-[42px] px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 transition-all ${
              canLaunch
                ? 'bg-gradient-to-r from-amber-400 via-fuchsia-400 to-amber-300 text-slate-950 hover:brightness-110 cursor-pointer shadow-lg shadow-fuchsia-500/20'
                : 'bg-white/10 text-slate-400 cursor-not-allowed'
            }`}
          >
            {starting ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin" />
                Locking Stake...
              </>
            ) : access.bountyAlreadyClaimed ? (
              <>
                <Swords className="w-4 h-4" />
                Start Mastery Rematch
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Accept Stake ({access.effectiveStakeBits} Bits) & Battle
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
