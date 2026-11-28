import React from 'react';
import { motion } from 'motion/react';
import { Coins, Gift, RotateCcw, Sparkles, Trophy, XCircle } from 'lucide-react';
import type { SecretBattleOutcomeSummary } from '../types/rpg';

interface SecretVictoryModalProps {
  outcome: SecretBattleOutcomeSummary;
  onOpenPacks: () => void;
  onRetry: () => void;
  onReturnToMap: () => void;
}

export const SecretVictoryModal: React.FC<SecretVictoryModalProps> = ({
  outcome,
  onOpenPacks,
  onRetry,
  onReturnToMap,
}) => {
  const wonFivePacks = outcome.won && outcome.packsAwarded > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.32, ease: 'easeOut' }}
        className={`w-full max-w-md rounded-2xl border p-6 text-center shadow-2xl ${
          outcome.won
            ? 'border-amber-400/50 bg-gradient-to-b from-[#231942] via-[#171330] to-[#110e24]'
            : 'border-rose-400/40 bg-gradient-to-b from-[#291426] via-[#181124] to-[#110d1d]'
        }`}
      >
        <div className="flex justify-center">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
              outcome.won
                ? 'bg-amber-400/20 border-amber-300/50 text-amber-300'
                : 'bg-rose-500/20 border-rose-400/40 text-rose-300'
            }`}
          >
            {outcome.won ? <Trophy className="w-7 h-7" /> : <XCircle className="w-7 h-7" />}
          </div>
        </div>

        <h2 className="mt-3 text-xl font-extrabold text-white">
          {outcome.won ? 'Secret Challenge Victory!' : 'Secret Challenge Defeat'}
        </h2>
        <p className="text-xs text-slate-300 mt-1">
          {outcome.won
            ? `You bested ${outcome.opponentName} under full Kayou rules.`
            : `${outcome.opponentName} held the secret trail this time.`}
        </p>

        {/* Celebratory 5-Pack Fan Animation */}
        {wonFivePacks && (
          <div className="mt-5 py-4 px-3 rounded-xl border border-amber-300/35 bg-amber-950/25">
            <div className="flex items-center justify-center gap-1.5 h-16">
              {[0, 1, 2, 3, 4].map((idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 18, rotate: (idx - 2) * 14, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, rotate: (idx - 2) * 8, scale: 1 }}
                  transition={{ delay: 0.08 * idx, type: 'spring', stiffness: 260, damping: 18 }}
                  className="w-10 h-14 rounded-lg border border-amber-300/70 bg-gradient-to-br from-fuchsia-600 via-indigo-700 to-amber-500 shadow-lg flex flex-col items-center justify-center"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                  <span className="text-[8px] font-extrabold text-white mt-0.5">{outcome.packSetCode}</span>
                </motion.div>
              ))}
            </div>
            <div className="mt-3 text-base font-extrabold text-amber-300">
              +{outcome.packsAwarded} {outcome.packSetCode} Card Packs Added!
            </div>
            <div className="text-[11px] text-amber-100/80 mt-0.5">
              You now hold <span className="font-bold text-white tabular-nums">{outcome.totalPacksInSetNow}</span> unopened {outcome.packSetCode} packs ready to open.
            </div>
          </div>
        )}

        {/* Financial / Reward Breakdown */}
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-xs space-y-1.5 text-left">
          {outcome.won ? (
            <>
              {outcome.bitsRefunded > 0 && (
                <div className="flex items-center justify-between text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5" /> Stake Returned
                  </span>
                  <span className="font-bold tabular-nums">+{outcome.bitsRefunded} Bits</span>
                </div>
              )}
              <div className="flex items-center justify-between text-amber-200">
                <span className="inline-flex items-center gap-1.5">
                  <Gift className="w-3.5 h-3.5" /> Packs Awarded
                </span>
                <span className="font-bold tabular-nums">
                  {outcome.packsAwarded > 0 ? `+${outcome.packsAwarded} ${outcome.packSetCode}` : '0 (Already Claimed)'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-200">
                <span>Archivist XP</span>
                <span className="font-bold tabular-nums">+{outcome.xpAwarded} XP</span>
              </div>
              {outcome.journalEntry && (
                <p className="pt-2 mt-1 border-t border-white/10 text-[11px] text-fuchsia-200">
                  Journal Updated: {outcome.journalEntry}
                </p>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between text-rose-300">
                <span className="inline-flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5" /> Harmony Bits Lost
                </span>
                <span className="font-bold tabular-nums">-{outcome.bitsLost} Bits</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Victory Packs</span>
                <span className="font-semibold">0 Packs</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Battle Experience</span>
                <span className="font-semibold tabular-nums">+{outcome.xpAwarded} XP</span>
              </div>
            </>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-col sm:flex-row gap-2.5 justify-center">
          {wonFivePacks ? (
            <button
              type="button"
              onClick={onOpenPacks}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-fuchsia-400 text-slate-950 font-extrabold text-xs hover:brightness-110 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <Gift className="w-4 h-4" />
              Open Your 5 Packs
            </button>
          ) : !outcome.won ? (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-fuchsia-400 text-slate-950 font-extrabold text-xs hover:brightness-110 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Retry Secret Challenge
            </button>
          ) : null}

          <button
            type="button"
            onClick={onReturnToMap}
            className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-white font-bold text-xs cursor-pointer"
          >
            Return to World Map
          </button>
        </div>
      </motion.div>
    </div>
  );
};
