import React, { useEffect, useState } from 'react';
import { Check, Sparkles, Trophy, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { getSleeveSpec } from '../data/cosmetics/sleeveCatalog';
import type { CharacterSleeveUnlockReward } from '../game/progressionManager';
import { CardSleeveArt } from './CardSleeveArt';

interface CharacterSleeveUnlockModalProps {
  unlocks: CharacterSleeveUnlockReward[];
  activeSleeveId: string;
  reducedMotion?: boolean;
  onEquipSleeve: (sleeveId: string) => void;
  onClose: () => void;
}

export const CharacterSleeveUnlockModal: React.FC<CharacterSleeveUnlockModalProps> = ({
  unlocks,
  activeSleeveId,
  reducedMotion = false,
  onEquipSleeve,
  onClose,
}) => {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(reducedMotion);
  const [justEquipped, setJustEquipped] = useState(false);

  const current = unlocks[index] ?? null;

  useEffect(() => {
    setJustEquipped(false);
    if (reducedMotion) {
      setRevealed(true);
      return;
    }
    setRevealed(false);
    const t = window.setTimeout(() => setRevealed(true), 60);
    return () => window.clearTimeout(t);
  }, [index, current?.sleeveId, reducedMotion]);

  if (!current) return null;

  const spec = getSleeveSpec(current.sleeveId);
  const isAlreadyEquipped = activeSleeveId === current.sleeveId || justEquipped;
  const hasMore = index < unlocks.length - 1;

  const handleAdvanceOrClose = () => {
    soundEngine.playClick();
    if (hasMore) {
      setIndex((i) => i + 1);
    } else {
      onClose();
    }
  };

  const handleEquipNow = () => {
    soundEngine.playStoryPromote();
    onEquipSleeve(current.sleeveId);
    setJustEquipped(true);
    window.setTimeout(() => {
      if (hasMore) {
        setIndex((i) => i + 1);
      } else {
        onClose();
      }
    }, 320);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="char-sleeve-unlock-title"
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div
        className={`relative w-full max-w-md overflow-hidden rounded-2xl border border-amber-300/45 bg-gradient-to-b from-[#1e1848] via-[#141033] to-[#0c0a21] p-6 shadow-2xl transition-all duration-300 ${
          revealed ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
        style={{
          boxShadow: `0 24px 64px rgba(0, 0, 0, 0.72), 0 0 42px ${spec.palette.glow}`,
        }}
      >
        <button
          type="button"
          onClick={handleAdvanceOrClose}
          aria-label="Close reward celebration"
          className="absolute right-3.5 top-3.5 flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-slate-950/60 text-slate-300 transition hover:border-amber-300/50 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Top Victory Banner */}
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
            <Trophy className="h-4 w-4 text-amber-300" />
            <span>VICTORY!</span>
            <Trophy className="h-4 w-4 text-amber-300" />
          </div>

          <h2
            id="char-sleeve-unlock-title"
            className="mt-1.5 font-display text-2xl font-extrabold text-white sm:text-[26px]"
          >
            You defeated {current.characterName}!
          </h2>

          <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            <Sparkles className="h-3.5 w-3.5" />
            <span>NEW CARD SLEEVE UNLOCKED</span>
          </div>
        </div>

        {/* Centerpiece Supplied Sleeve Artwork */}
        <div className="relative my-5 flex flex-col items-center justify-center">
          <div
            className="pointer-events-none absolute h-56 w-56 rounded-full blur-3xl opacity-45"
            style={{ background: spec.palette.accent }}
          />
          <div
            className={`relative transition-transform duration-500 ${
              revealed ? 'translate-y-0 scale-100' : 'translate-y-3 scale-90'
            }`}
          >
            <CardSleeveArt
              sleeveId={current.sleeveId}
              interactiveTilt={!reducedMotion}
              className="h-[268px] w-[192px] border-2 border-amber-300/80 shadow-2xl"
            />
          </div>
          <div className="mt-3.5 text-center">
            <div className="font-display text-lg font-bold text-white">{spec.name}</div>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-300">
              Added permanently to your Card Sleeve Collection and ready for all decks and online battles.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={handleEquipNow}
            disabled={isAlreadyEquipped}
            className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-bold transition ${
              isAlreadyEquipped
                ? 'border border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                : 'bg-amber-400 text-slate-950 shadow-lg hover:bg-amber-300'
            }`}
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{isAlreadyEquipped ? 'Sleeve Equipped!' : 'Equip Sleeve Now'}</span>
          </button>

          <button
            type="button"
            onClick={handleAdvanceOrClose}
            className="flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
          >
            {hasMore ? `Next Reward (${index + 1}/${unlocks.length})` : 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );
};
