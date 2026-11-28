import React, { useMemo, useState } from 'react';
import { BarChart3, Coins, Scale, Sliders } from 'lucide-react';
import { ACHIEVEMENTS, QUESTS } from '../../data/campaign/storyCampaign';
import { cardDB } from '../../data/cards/cardDatabase';
import { COSMETIC_CATALOG } from '../../data/cosmetics/cosmeticCatalog';
import { DAILY_TASK_POOL } from '../../game/dailyTaskManager';
import { DevSafetyBanner } from './DevAuthGate';

const PACK_PRICES: Array<{ setCode: string; label: string; bits: number }> = [
  { setCode: 'SD01', label: 'Starter Deck 01 Pack', bits: 100 },
  { setCode: 'BP01', label: 'Booster Series 01', bits: 120 },
  { setCode: 'BP02', label: 'Booster Series 02', bits: 130 },
  { setCode: 'BP03', label: 'Booster Series 03', bits: 140 },
  { setCode: 'BP04', label: 'Booster Series 04', bits: 150 },
];

export const DevEconomyBalancePanel: React.FC = () => {
  const [simDays, setSimDays] = useState(14);
  const [simWinsPerDay, setSimWinsPerDay] = useState(3);
  const [simDailiesPerDay, setSimDailiesPerDay] = useState(2);

  const economyStats = useMemo(() => {
    const totalQuestBits = QUESTS.reduce((s, q) => s + (q.rewards.bits ?? 0), 0);
    const totalQuestXp = QUESTS.reduce((s, q) => s + (q.rewards.xp ?? 0), 0);
    const totalQuestPacks = QUESTS.reduce((s, q) => s + (q.rewards.packs ?? 0), 0);
    const avgDailyBits = Math.round(
      DAILY_TASK_POOL.reduce((s, d) => s + d.rewardBits, 0) / Math.max(1, DAILY_TASK_POOL.length)
    );
    const boutiqueItems = COSMETIC_CATALOG.filter((c) => (c.unlockRule?.bitsCost ?? 0) > 0);
    const totalBoutiqueCost = boutiqueItems.reduce((s, c) => s + (c.unlockRule?.bitsCost ?? 0), 0);
    const achBits = ACHIEVEMENTS.reduce((s, a) => s + (a.rewardBits ?? 0), 0);
    return {
      totalQuestBits,
      totalQuestXp,
      totalQuestPacks,
      avgDailyBits,
      boutiqueCount: boutiqueItems.length,
      totalBoutiqueCost,
      achBits,
    };
  }, []);

  const cardBalance = useMemo(() => {
    const chars = cardDB.getAllCards().filter((c) => c.subtype === 'character');
    const byCost = new Map<number, { count: number; totalInsp: number; maxInsp: number; withAbility: number }>();
    const outliers: Array<{ cardId: string; cardNumber: string; name: string; cost: number; insp: number; ratio: number }> = [];

    for (const c of chars) {
      const rec = byCost.get(c.harmonyCost) ?? { count: 0, totalInsp: 0, maxInsp: 0, withAbility: 0 };
      rec.count += 1;
      rec.totalInsp += c.inspiration;
      rec.maxInsp = Math.max(rec.maxInsp, c.inspiration);
      if (c.effects.length > 0 || c.rawEffectText.trim().length > 0) rec.withAbility += 1;
      byCost.set(c.harmonyCost, rec);

      const effRatio = c.inspiration / Math.max(1, c.harmonyCost);
      if ((c.harmonyCost <= 2 && c.inspiration >= 5) || (c.harmonyCost >= 4 && effRatio >= 2.2)) {
        outliers.push({
          cardId: c.id,
          cardNumber: c.cardNumber,
          name: c.name,
          cost: c.harmonyCost,
          insp: c.inspiration,
          ratio: Number(effRatio.toFixed(2)),
        });
      }
    }

    const curve = Array.from(byCost.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([cost, d]) => ({
        cost,
        count: d.count,
        avgInsp: (d.totalInsp / Math.max(1, d.count)).toFixed(2),
        maxInsp: d.maxInsp,
        abilityPct: Math.round((d.withAbility / Math.max(1, d.count)) * 100),
      }));

    outliers.sort((a, b) => b.ratio - a.ratio);
    return { totalChars: chars.length, curve, outliers: outliers.slice(0, 20) };
  }, []);

  // Isolated multi-session economy simulator (pure computation)
  const simProjection = useMemo(() => {
    const bitsPerWin = 55;
    const matchBits = simDays * simWinsPerDay * bitsPerWin;
    const dailyBits = simDays * simDailiesPerDay * economyStats.avgDailyBits;
    const storyShare = Math.round(economyStats.totalQuestBits * Math.min(1, simDays / 21));
    const totalBits = matchBits + dailyBits + storyShare;
    const packsAffordable = Math.floor(totalBits / 135);
    const boutiqueCoveragePct = Math.min(100, Math.round((totalBits / Math.max(1, economyStats.totalBoutiqueCost)) * 100));
    return { matchBits, dailyBits, storyShare, totalBits, packsAffordable, boutiqueCoveragePct };
  }, [simDays, simWinsPerDay, simDailiesPerDay, economyStats]);

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level="read-only"
        description="Economy & card balance review tools — inspects real reward tables, shop prices, and all 1,022 card stats without auto-modifying live economy or card values."
      />

      {/* Economy KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 text-xs">
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Quest Reward Pool</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-300 tabular-nums">
            {economyStats.totalQuestBits.toLocaleString()} Bits
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            {economyStats.totalQuestXp.toLocaleString()} XP · {economyStats.totalQuestPacks} Packs
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Avg Daily Task Reward</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-300 tabular-nums">
            {economyStats.avgDailyBits} Bits / task
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">3 active tasks per 24h cycle</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Boutique Sink Total</div>
          <div className="mt-1 font-mono text-lg font-bold text-sky-300 tabular-nums">
            {economyStats.totalBoutiqueCost.toLocaleString()} Bits
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">{economyStats.boutiqueCount} purchasable cosmetics</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#121530] p-3.5">
          <div className="font-mono text-[10px] uppercase text-slate-400">Achievement Rewards</div>
          <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
            {economyStats.achBits.toLocaleString()} Bits
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">{ACHIEVEMENTS.length} tracked milestones</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Isolated Multi-Session Economy Simulator */}
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-white">
            <Sliders className="h-4 w-4 text-amber-300" />
            <span>Isolated Multi-Session Progression Simulator</span>
          </div>
          <div className="space-y-2.5">
            <label className="block">
              <div className="flex justify-between text-slate-300 tabular-nums">
                <span>Active Play Days</span>
                <strong className="font-mono text-white">{simDays} days</strong>
              </div>
              <input
                type="range"
                min={1}
                max={60}
                value={simDays}
                onChange={(e) => setSimDays(Number(e.target.value))}
                className="mt-1 w-full accent-amber-400"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-slate-300 tabular-nums">
                <span>Match Wins / Day</span>
                <strong className="font-mono text-white">{simWinsPerDay} wins</strong>
              </div>
              <input
                type="range"
                min={0}
                max={15}
                value={simWinsPerDay}
                onChange={(e) => setSimWinsPerDay(Number(e.target.value))}
                className="mt-1 w-full accent-amber-400"
              />
            </label>
            <label className="block">
              <div className="flex justify-between text-slate-300 tabular-nums">
                <span>Daily Tasks Completed / Day</span>
                <strong className="font-mono text-white">{simDailiesPerDay}/3</strong>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                value={simDailiesPerDay}
                onChange={(e) => setSimDailiesPerDay(Number(e.target.value))}
                className="mt-1 w-full accent-amber-400"
              />
            </label>
          </div>

          <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-400">Match Earnings</span>
              <span className="font-mono text-white">{simProjection.matchBits.toLocaleString()} Bits</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Daily Task Earnings</span>
              <span className="font-mono text-white">{simProjection.dailyBits.toLocaleString()} Bits</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Estimated Story Quest Earnings</span>
              <span className="font-mono text-white">{simProjection.storyShare.toLocaleString()} Bits</span>
            </div>
            <div className="flex justify-between border-t border-white/10 pt-1.5 font-bold">
              <span className="text-amber-300">Projected Total Bits</span>
              <span className="font-mono text-amber-300">{simProjection.totalBits.toLocaleString()} Bits</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Affords ~<strong className="text-white">{simProjection.packsAffordable}</strong> booster packs OR covers{' '}
              <strong className="text-emerald-300">{simProjection.boutiqueCoveragePct}%</strong> of total Boutique inventory.
            </div>
          </div>

          {/* Booster Pack Pricing Table */}
          <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-slate-400">
              <Coins className="h-3.5 w-3.5 text-amber-300" />
              <span>Booster Pack Shop Pricing (Applejack -10% Discount)</span>
            </div>
            {PACK_PRICES.map((p) => (
              <div key={p.setCode} className="flex justify-between font-mono text-[11px] tabular-nums">
                <span className="text-slate-200">{p.setCode} · {p.label}</span>
                <span className="text-amber-300">{p.bits} Bits ({Math.round(p.bits * 0.9)} w/ AJ)</span>
              </div>
            ))}
          </div>
        </div>

        {/* Card Stat Curve & Balance Outlier Analyzer */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-white">
              <BarChart3 className="h-4 w-4 text-sky-300" />
              <span>Character Harmony Cost vs Inspiration Curve ({cardBalance.totalChars} Printings)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-3">Cost</th>
                    <th className="py-1.5 pr-3 text-right">Cards</th>
                    <th className="py-1.5 pr-3 text-right">Avg Insp</th>
                    <th className="py-1.5 pr-3 text-right">Max Insp</th>
                    <th className="py-1.5 text-right">Has Ability %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  {cardBalance.curve.map((row) => (
                    <tr key={row.cost}>
                      <td className="py-1.5 pr-3 font-bold text-amber-300">{row.cost}</td>
                      <td className="py-1.5 pr-3 text-right">{row.count}</td>
                      <td className="py-1.5 pr-3 text-right text-sky-200">{row.avgInsp}</td>
                      <td className="py-1.5 pr-3 text-right">{row.maxInsp}</td>
                      <td className="py-1.5 text-right text-emerald-300">{row.abilityPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-white">
              <Scale className="h-4 w-4 text-amber-300" />
              <span>High Inspiration-to-Cost Ratio Review List ({cardBalance.outliers.length})</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Review-only reference for spotting high-efficiency Characters across sets (no automatic stat changes).
            </p>
            <div className="max-h-56 overflow-y-auto divide-y divide-white/5 font-mono text-[11px] tabular-nums">
              {cardBalance.outliers.map((o) => (
                <div key={o.cardId} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="truncate text-slate-200">
                    <strong className="text-amber-300">{o.cardNumber}</strong> {o.name}
                  </span>
                  <span className="shrink-0 text-sky-300">
                    Cost {o.cost} · Insp {o.insp} ({o.ratio}x)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
