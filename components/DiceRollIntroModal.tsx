import React, { useEffect, useState } from 'react';
import { Dices, Play, Sparkles } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { DiceRollResult } from '../types/game';

interface DiceRollIntroModalProps {
  diceRoll: DiceRollResult;
  mySeatIndex: 0 | 1;
  myName: string;
  oppName: string;
  reducedMotion?: boolean;
  onConfirmStart: () => void;
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

const DieFaceSvg: React.FC<{ value: number; isRolling: boolean; accent: 'amber' | 'sky' | 'emerald' }> = ({
  value,
  isRolling,
  accent,
}) => {
  const pips = PIP_LAYOUTS[Math.max(1, Math.min(6, value))] ?? PIP_LAYOUTS[1];
  const borderCls =
    accent === 'emerald'
      ? 'border-emerald-400 shadow-lg shadow-emerald-500/25'
      : accent === 'amber'
        ? 'border-amber-400 shadow-lg shadow-amber-500/25'
        : 'border-sky-400/60 shadow-lg shadow-sky-500/15';

  return (
    <div
      className={`flex h-20 w-20 items-center justify-center rounded-2xl border-2 bg-slate-950 transition-transform duration-150 ${borderCls} ${
        isRolling ? 'scale-105 rotate-6' : 'scale-100 rotate-0'
      }`}
    >
      <svg viewBox="0 0 100 100" className="h-16 w-16" aria-label={`Die showing ${value}`}>
        <rect x="6" y="6" width="88" height="88" rx="18" fill="#1e1b4b" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="3" />
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="8.5"
            fill={accent === 'emerald' ? '#34d399' : accent === 'amber' ? '#fbbf24' : '#38bdf8'}
          />
        ))}
      </svg>
    </div>
  );
};

export const DiceRollIntroModal: React.FC<DiceRollIntroModalProps> = ({
  diceRoll,
  mySeatIndex,
  myName,
  oppName,
  reducedMotion,
  onConfirmStart,
}) => {
  const myRolls = mySeatIndex === 0 ? diceRoll.p0Rolls : diceRoll.p1Rolls;
  const oppRolls = mySeatIndex === 0 ? diceRoll.p1Rolls : diceRoll.p0Rolls;
  const iWonRoll = diceRoll.winner === mySeatIndex;

  const [step, setStep] = useState<'ready' | 'rolling' | 'tie_pause' | 'settled'>('ready');
  const [roundIdx, setRoundIdx] = useState(0);
  const [displayMy, setDisplayMy] = useState(1);
  const [displayOpp, setDisplayOpp] = useState(1);

  const finalIdx = myRolls.length - 1;
  const finalMy = myRolls[finalIdx];
  const finalOpp = oppRolls[finalIdx];

  useEffect(() => {
    if (step !== 'rolling') return;

    if (reducedMotion) {
      setRoundIdx(finalIdx);
      setDisplayMy(finalMy);
      setDisplayOpp(finalOpp);
      setStep('settled');
      return;
    }

    const flickerTimer = window.setInterval(() => {
      setDisplayMy(Math.floor(Math.random() * 6) + 1);
      setDisplayOpp(Math.floor(Math.random() * 6) + 1);
    }, 85);

    const settleTimer = window.setTimeout(() => {
      window.clearInterval(flickerTimer);
      setDisplayMy(myRolls[roundIdx]);
      setDisplayOpp(oppRolls[roundIdx]);

      if (roundIdx < finalIdx) {
        setStep('tie_pause');
      } else {
        setStep('settled');
      }
    }, 680);

    return () => {
      window.clearInterval(flickerTimer);
      window.clearTimeout(settleTimer);
    };
  }, [step, roundIdx, finalIdx, finalMy, finalOpp, myRolls, oppRolls, reducedMotion]);

  useEffect(() => {
    if (step !== 'tie_pause') return;
    const nextTimer = window.setTimeout(() => {
      soundEngine.playDiceRoll();
      setRoundIdx((r) => r + 1);
      setStep('rolling');
    }, 850);
    return () => window.clearTimeout(nextTimer);
  }, [step]);

  const handleRollClick = () => {
    soundEngine.playDiceRoll();
    setRoundIdx(0);
    setStep('rolling');
  };

  const isSettled = step === 'settled';
  const myAccent = isSettled ? (iWonRoll ? 'emerald' : 'sky') : 'amber';
  const oppAccent = isSettled ? (!iWonRoll ? 'emerald' : 'sky') : 'sky';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-300/35 bg-[#151233] p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
          <Dices className="h-6 w-6" />
        </div>
        <h2 className="mt-3 font-display text-2xl font-bold text-white">First-Turn Dice Roll</h2>
        <p className="mt-1 text-xs text-slate-300">
          Both players roll a 6-sided die before the match begins. Highest roll takes Turn 1!
        </p>

        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/75 p-4">
          <div className="flex flex-col items-center gap-2">
            <DieFaceSvg value={displayMy} isRolling={step === 'rolling'} accent={myAccent} />
            <div className="w-full truncate text-xs font-bold text-white">{myName}</div>
            <div className="font-mono-num text-[11px] text-amber-300">
              {step === 'ready' ? 'Ready' : `Rolled ${displayMy}`}
            </div>
          </div>

          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">vs</div>

          <div className="flex flex-col items-center gap-2">
            <DieFaceSvg value={displayOpp} isRolling={step === 'rolling'} accent={oppAccent} />
            <div className="w-full truncate text-xs font-bold text-white">{oppName}</div>
            <div className="font-mono-num text-[11px] text-sky-300">
              {step === 'ready' ? 'Ready' : `Rolled ${displayOpp}`}
            </div>
          </div>
        </div>

        <div className="mt-4 min-h-[44px] flex items-center justify-center">
          {step === 'ready' && (
            <div className="text-xs text-slate-300">Tap below to roll the dice and determine turn order.</div>
          )}
          {step === 'rolling' && (
            <div className="text-xs font-semibold text-amber-200">Rolling dice...</div>
          )}
          {step === 'tie_pause' && (
            <div className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200">
              Tied at {displayMy}! Re-rolling automatically...
            </div>
          )}
          {step === 'settled' && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                iWonRoll
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                  : 'border-sky-400/45 bg-sky-500/15 text-sky-200'
              }`}
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>
                {iWonRoll
                  ? `You rolled highest (${finalMy} vs ${finalOpp}) — You go first!`
                  : `${oppName} rolled highest (${finalOpp} vs ${finalMy}) — Rival goes first!`}
              </span>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {step === 'ready' && (
            <button
              type="button"
              onClick={handleRollClick}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 shadow-lg hover:bg-amber-400"
            >
              <Dices className="h-4 w-4" />
              <span>Roll Dice for First Turn</span>
            </button>
          )}
          {step === 'settled' && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onConfirmStart();
              }}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 shadow-lg hover:bg-emerald-400"
            >
              <Play className="h-4 w-4" />
              <span>Begin Match</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
