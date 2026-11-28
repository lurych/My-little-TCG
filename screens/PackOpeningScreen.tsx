import React, { useState } from 'react';
import { Coins, Info, PackageOpen, Sparkles } from 'lucide-react';
import { EquestriaCornerFiligree, EquestriaScreenBanner } from '../components/EquestriaThemeDecor';
import { KayouCardView } from '../components/KayouCardView';
import { OpenedPackCard, PACK_CATALOG } from '../data/cards/packOpener';
import { CardImageOverride, KayouCard } from '../types/card';
import { PlayerSaveState } from '../types/rpg';

export const MLP_BOOSTER_PACK_ART = '/assets/packs/mlp-booster-pack.jpg';

interface PackOpeningScreenProps {
  save: PlayerSaveState;
  customImages: Record<string, CardImageOverride>;
  onOpenPack: (setCode: string, payWithBits: boolean) => OpenedPackCard[] | null;
  onInspectCard: (card: KayouCard) => void;
}

export const PackOpeningScreen: React.FC<PackOpeningScreenProps> = ({
  save,
  customImages,
  onOpenPack,
  onInspectCard,
}) => {
  const [lastPulls, setLastPulls] = useState<OpenedPackCard[]>([]);
  const [lastSetName, setLastSetName] = useState('');
  const [message, setMessage] = useState('');

  const applejackDiscount = save.activeCompanionId === 'applejack' ? 0.9 : 1;

  const triggerOpen = (setCode: string, name: string, payWithBits: boolean) => {
    const res = onOpenPack(setCode, payWithBits);
    if (!res) {
      setMessage('Not enough Harmony Bits or unopened packs.');
      return;
    }
    setLastPulls(res);
    setLastSetName(name);
    const newCount = res.filter((r) => r.isNew).length;
    const dupBits = res.reduce((s, r) => s + r.duplicateBitsValue, 0);
    setMessage(
      `Opened ${name}! ${newCount} new card(s) added to album${dupBits > 0 ? ` · +${dupBits} duplicate Bits` : ''}.`
    );
  };

  return (
    <div className="space-y-5">
      <EquestriaScreenBanner
        eyebrow="Harmony Booster Pavilion"
        title="Booster Pack Pavilion"
        subtitle="Open packs earned from quests & duels, or spend in-game Harmony Bits (100% gameplay earned — no real-money shop)."
        variant="hero"
        compact
        rightSlot={
          <div className="equestria-inset flex items-center gap-2 rounded-xl border-amber-300/40 px-4 py-2.5 font-mono-num text-sm font-bold text-amber-300">
            <Coins className="h-4 w-4" />
            <span>{save.bits} Bits</span>
          </div>
        }
      />

      {/* Pack Odds Transparency Notice */}
      <div className="equestria-panel flex items-start gap-2.5 rounded-xl border-sky-300/30 p-3 text-xs text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
        <div>
          <strong>Pack Odds Disclosure:</strong> Each 5-card digital booster uses transparent game-designed odds (3 Common/Uncommon · 1 SR/ER · 1 Highlight Slot: ~28% CR/RR, ~44% GR/SPR, ~28% SR/ER) and does not represent physical factory box ratios. Excess copies beyond a 4-card playset automatically convert into Harmony Bits.
        </div>
      </div>

      {/* Pack Reveal Stage */}
      {lastPulls.length > 0 && (
        <section className="equestria-panel-royal relative overflow-hidden rounded-2xl p-4 sm:p-6">
          <EquestriaCornerFiligree />
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-base font-bold text-amber-200">
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span>{lastSetName} Reveal</span>
              </div>
              <span className="text-xs font-medium text-emerald-300">{message}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {lastPulls.map((pull, idx) => (
                <div key={`${pull.card.id}-${idx}`} className="space-y-1">
                  <KayouCardView
                    card={pull.card}
                    customImages={customImages}
                    showPlaceholderLabel={save.settings.showPlaceholdersLabel}
                    onClick={() => onInspectCard(pull.card)}
                    onInspect={() => onInspectCard(pull.card)}
                  />
                  <div className="text-center text-[11px] font-semibold">
                    {pull.isNew ? (
                      <span className="text-amber-300">NEW UNLOCK!</span>
                    ) : pull.duplicateBitsValue > 0 ? (
                      <span className="text-emerald-300">+{pull.duplicateBitsValue} Excess Bits</span>
                    ) : (
                      <span className="text-violet-200/75">Now {pull.previousCount + 1} owned</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Pack Catalog */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PACK_CATALOG.map((pack) => {
          const ownedPackCount = save.unopenedPacks[pack.setCode] ?? 0;
          const finalPrice = Math.round(pack.costBits * applejackDiscount);
          return (
            <div
              key={pack.setCode}
              className="equestria-panel flex flex-col justify-between rounded-2xl p-4"
            >
              <div className="flex items-start gap-4">
                <div className="relative aspect-[3/4] w-28 shrink-0 overflow-hidden rounded-xl border border-amber-300/45 bg-[#120828] shadow-[0_12px_28px_-8px_rgba(0,0,0,0.8)] transition-transform duration-200 hover:scale-[1.03] sm:w-32">
                  <img
                    src={MLP_BOOSTER_PACK_ART}
                    alt={`${pack.name} Booster Pack`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-center"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono-num text-xs font-bold text-amber-300">{pack.setCode}</div>
                  <h2 className="font-display text-lg font-bold text-amber-50">{pack.name}</h2>
                  <div className="text-xs text-violet-100/85">{pack.subtitle}</div>
                  <p className="mt-2 text-[11px] leading-snug text-violet-200/75">{pack.oddsNote}</p>
                  <div className="mt-2 font-mono-num text-xs font-semibold text-emerald-300">
                    Owned Packs: {ownedPackCount}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {ownedPackCount > 0 && (
                  <button
                    type="button"
                    onClick={() => triggerOpen(pack.setCode, pack.name, false)}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-[#140d2b] hover:bg-emerald-300"
                  >
                    <PackageOpen className="h-4 w-4" />
                    <span>Open Earned Pack</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={save.bits < finalPrice}
                  onClick={() => triggerOpen(pack.setCode, pack.name, true)}
                  className="equestria-gold-btn flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Coins className="h-4 w-4" />
                  <span>Buy &amp; Open ({finalPrice} Bits)</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
