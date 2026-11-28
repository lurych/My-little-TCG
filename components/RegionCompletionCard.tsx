import React from 'react';
import { Award, CheckCircle2, Compass, Lock, Sparkles } from 'lucide-react';
import type { RegionCompletionReport, RegionId } from '../types/rpg';

interface RegionCompletionCardProps {
  report: RegionCompletionReport;
  compact?: boolean;
  onClaimReward?: (regionId: RegionId) => void;
}

export const RegionCompletionCard: React.FC<RegionCompletionCardProps> = ({
  report,
  compact = false,
  onClaimReward,
}) => {
  const canClaim = report.isComplete && !report.rewardClaimed && Boolean(onClaimReward);

  return (
    <div
      className={`rounded-xl border transition-colors ${
        report.isComplete
          ? 'border-amber-400/40 bg-amber-950/20'
          : report.isRegionUnlocked
            ? 'border-white/10 bg-[#121024]/90'
            : 'border-white/10 bg-[#0d0c1a]/75 opacity-85'
      } ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {report.isComplete ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : report.isRegionUnlocked ? (
              <Compass className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <h4 className="text-sm font-bold text-white truncate">{report.name}</h4>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Chapter {report.chapterNumber} · {report.isRegionUnlocked ? `${report.completionPercent}% Complete` : 'Locked Region'}
          </p>
        </div>

        <span
          className={`text-xs font-bold tabular-nums shrink-0 ${
            report.isComplete
              ? 'text-emerald-300'
              : report.isRegionUnlocked
                ? 'text-amber-300'
                : 'text-slate-500'
          }`}
        >
          {report.completionPercent}%
        </span>
      </div>

      {/* Progress Bar */}
      <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            report.isComplete
              ? 'bg-gradient-to-r from-emerald-400 to-amber-300'
              : 'bg-gradient-to-r from-amber-400 to-fuchsia-400'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, report.completionPercent))}%` }}
        />
      </div>

      {/* Compact Stats Row (zero pills — clean typography with tabular nums) */}
      <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1 text-[11px] text-slate-300">
        <div>
          <span className="text-slate-500">Quests </span>
          <span className="font-semibold tabular-nums text-white">
            {report.mainQuestsDone}/{report.mainQuestsTotal}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Battles </span>
          <span className="font-semibold tabular-nums text-white">
            {report.battlesDone}/{report.battlesTotal}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Landmarks </span>
          <span className="font-semibold tabular-nums text-white">
            {report.discoveriesDone}/{report.discoveriesTotal}
          </span>
        </div>
        <div>
          <span className="text-slate-500">NPCs </span>
          <span className="font-semibold tabular-nums text-white">
            {report.npcsDone}/{report.npcsTotal}
          </span>
        </div>
      </div>

      {report.secretPathsTotal > 0 && (
        <div className="mt-1.5 text-[11px] text-fuchsia-200/80 flex items-center gap-1.5">
          <Sparkles className="w-3 h-3 text-fuchsia-300 shrink-0" />
          <span>
            Optional Secrets: {report.secretPathsFound}/{report.secretPathsTotal} Paths · {report.secretBattlesWon}/{report.secretBattlesTotal} Battles
          </span>
        </div>
      )}

      {/* Remaining Requirements */}
      {!report.isComplete && report.remainingRequirements.length > 0 && (
        <div className="mt-2.5 pt-2 border-t border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
            {report.isRegionUnlocked ? 'Remaining Goals' : 'Unlock Requirement'}
          </div>
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-300">
            {report.remainingRequirements.slice(0, compact ? 2 : 4).map((req) => (
              <li key={req} className="truncate">
                • {req}
              </li>
            ))}
            {report.remainingRequirements.length > (compact ? 2 : 4) && (
              <li className="text-slate-400">
                +{report.remainingRequirements.length - (compact ? 2 : 4)} more objectives
              </li>
            )}
          </ul>
          <div className="mt-1.5 text-[11px] text-amber-200/80">
            Next Unlock: <span className="font-semibold text-amber-200">{report.nextUnlockLabel}</span>
          </div>
        </div>
      )}

      {/* Mastery Reward / Claim */}
      <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-slate-300">
          <span className="text-slate-400">Region Reward: </span>
          <span className="font-semibold text-amber-200">
            +{report.completionReward.bits} Bits · +{report.completionReward.packs} {report.completionReward.packSetCode} Packs
          </span>
        </div>

        {canClaim ? (
          <button
            type="button"
            onClick={() => onClaimReward?.(report.regionId)}
            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-fuchsia-500 text-slate-950 font-bold text-xs hover:brightness-110 transition-all cursor-pointer inline-flex items-center gap-1.5"
          >
            <Award className="w-3.5 h-3.5" />
            Claim Mastery
          </button>
        ) : report.rewardClaimed ? (
          <span className="text-[11px] font-semibold text-emerald-300 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mastery Claimed
          </span>
        ) : null}
      </div>
    </div>
  );
};
