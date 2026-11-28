import React from 'react';
import { Check, Crown, Eye, Layers, Sparkles, Swords } from 'lucide-react';
import { resolveCardArtwork } from '../data/cards/cardArtworkManifest';
import { cardDB } from '../data/cards/cardDatabase';
import { STARTER_SLEEVE_ID } from '../data/cosmetics/sleeveCatalog';
import { getCardElementalTheme } from '../game/cardTheme';
import { CardImageOverride, KayouCard } from '../types/card';
import { GameAction, PendingDecisionOption, PlanInstance, SceneInstance } from '../types/game';
import { CardSleeveArt } from './CardSleeveArt';
import { PlaymatSlotFiligree } from './PlaymatBackdropArt';
import { getLaneMeta, type LaneIndex } from '../engine/laneSystem';
import { isImageUrlKnownFailed, markImageUrlFailed, markImageUrlLoaded } from '../utils/imageAssetCache';

const STAGE_ROMAN = ['0', 'I', 'II', 'III', 'IV'] as const;

interface CardBackMiniProps {
  label?: string;
  count?: number;
  sleeveId?: string | null;
  className?: string;
}

export const CardBackMini: React.FC<CardBackMiniProps> = ({
  label,
  count,
  sleeveId = STARTER_SLEEVE_ID,
  className = '',
}) => (
  <CardSleeveArt
    sleeveId={sleeveId}
    count={count}
    label={label}
    compact
    className={`border-white/75 shadow-md ${className}`}
  />
);

interface MainCharacterMatSlotProps {
  card?: KayouCard;
  customImage?: CardImageOverride;
  customImages?: Record<string, CardImageOverride>;
  sideLabel: string;
  isOpponent?: boolean;
  isActiveTurn?: boolean;
  compact?: boolean;
  onInspect?: (card: KayouCard) => void;
}

export const MainCharacterMatSlot: React.FC<MainCharacterMatSlotProps> = ({
  card,
  customImage,
  customImages,
  sideLabel,
  isOpponent = false,
  isActiveTurn = false,
  compact = false,
  onInspect,
}) => {
  const theme = getCardElementalTheme(card);
  const resolvedArt = card ? resolveCardArtwork(card, customImages, customImage) : null;
  const [imgFailedUrl, setImgFailedUrl] = React.useState<string | null>(null);
  const effectiveArtUrl =
    resolvedArt?.url && resolvedArt.url !== imgFailedUrl && !isImageUrlKnownFailed(resolvedArt.url)
      ? resolvedArt.url
      : null;
  const cardSizeClass = compact
    ? 'w-[46px] sm:w-[52px] aspect-[5/7]'
    : isOpponent
      ? 'w-[48px] sm:w-[56px] lg:w-[60px] aspect-[5/7]'
      : 'w-[50px] sm:w-[60px] lg:w-[66px] aspect-[5/7]';

  return (
    <div className="flex h-full flex-col items-center justify-center gap-0.5">
      <div
        className={`flex items-center gap-1 whitespace-nowrap text-[8px] font-extrabold tracking-wide uppercase sm:text-[9px] ${
          isOpponent ? 'text-fuchsia-100/95' : 'mlp-playmat-label'
        }`}
      >
        <Crown className={`h-2.5 w-2.5 shrink-0 ${isActiveTurn ? 'text-amber-300' : ''}`} />
        <span className="hidden sm:inline">Main Character</span>
        <span className="sm:hidden">Main</span>
      </div>

      <div
        className={`relative flex items-center justify-center rounded-lg p-1 transition ${
          isOpponent
            ? isActiveTurn
              ? 'playmat-printed-slot-rival ring-2 ring-amber-300/85'
              : 'playmat-printed-slot-rival'
            : isActiveTurn
              ? 'playmat-printed-slot ring-2 ring-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
              : 'playmat-printed-slot'
        }`}
      >
        {card ? (
          <button
            type="button"
            onClick={() => onInspect?.(card)}
            title={`Inspect ${card.name} (${card.cardNumber})`}
            className={`group relative flex ${cardSizeClass} flex-col overflow-hidden rounded-[6px] border border-white/80 bg-[#1a0f26] text-left shadow-md transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.98] ${
              card.isSpecialFoil && !effectiveArtUrl ? 'foil-sweep' : ''
            }`}
          >
            {effectiveArtUrl ? (
              <img
                src={effectiveArtUrl}
                alt={`${card.name} (${card.cardNumber})`}
                referrerPolicy="no-referrer"
                onLoad={() => markImageUrlLoaded(effectiveArtUrl)}
                onError={() => {
                  markImageUrlFailed(effectiveArtUrl, card.id, card.cardNumber);
                  setImgFailedUrl(effectiveArtUrl);
                }}
                className="h-full w-full bg-[#180c24] object-contain"
              />
            ) : (
              <div className={`flex h-full flex-col justify-between bg-gradient-to-b p-1 ${theme.artBg}`}>
                <span className="line-clamp-2 text-[8px] font-bold leading-tight text-white drop-shadow-sm">
                  {card.name}
                </span>
                <span className="font-mono-num text-[7px] font-semibold text-amber-200">{card.cardNumber}</span>
              </div>
            )}
          </button>
        ) : (
          <div
            className={`flex ${cardSizeClass} items-center justify-center rounded-[6px] border border-dashed border-white/40 text-[9px] font-semibold text-white/80`}
          >
            {sideLabel}
          </div>
        )}
      </div>
    </div>
  );
};

interface StoryPlansMatZoneProps {
  storyDeckIds: string[];
  storyStage: 0 | 1 | 2 | 3 | 4;
  plans: PlanInstance[];
  sleeveId?: string | null;
  customImages?: Record<string, CardImageOverride>;
  isOpponent?: boolean;
  compact?: boolean;
  zoneRef?: React.Ref<HTMLDivElement>;
  pulseEffect?: boolean;
  planDecisionOptions?: PendingDecisionOption[];
  onSelectDecisionOption?: (optionId: string) => void;
  onInspect?: (card: KayouCard) => void;
}

/**
 * Official Kayou MLP TCG Story Area:
 * Crisp white double-bordered rectangular Story Frame holding 4 horizontal Story Stage
 * cards side-by-side (Stages I -> IV), each with its face-down (or revealed) Plan card
 * layered over the upper ~64% so the bottom promotion text & Roman numeral peek beneath.
 */
export const StoryPlansMatZone: React.FC<StoryPlansMatZoneProps> = ({
  storyDeckIds,
  storyStage,
  plans,
  sleeveId = STARTER_SLEEVE_ID,
  customImages,
  isOpponent = false,
  compact = false,
  zoneRef,
  pulseEffect = false,
  planDecisionOptions = [],
  onSelectDecisionOption,
  onInspect,
}) => {
  const stageSlotHeight = compact
    ? 'h-[60px] sm:h-[68px]'
    : isOpponent
      ? 'h-[62px] sm:h-[70px]'
      : 'h-[68px] sm:h-[82px] lg:h-[90px]';

  return (
    <div
      ref={zoneRef}
      className={`flex h-full w-full flex-col justify-between rounded-xl px-1.5 py-1 transition sm:px-2 sm:py-1.5 ${
        pulseEffect ? 'animate-effect-flash' : ''
      } ${isOpponent ? 'playmat-zone-opponent' : 'playmat-zone-player'}`}
    >
      <div className="mb-1 flex items-center justify-between gap-2 px-0.5 text-[8.5px] font-extrabold tracking-wide uppercase sm:text-[9.5px]">
        <span className="mlp-playmat-label truncate">
          {isOpponent ? 'Rival Story Area' : 'Story Area'} · Stage {STAGE_ROMAN[storyStage]}/IV
        </span>
        <span className="shrink-0 font-mono-num tabular-nums mlp-playmat-label">
          {plans.length}/4 Plans
        </span>
      </div>

      {/* 4 Horizontal Story Stages I..IV Always Side-by-Side (No Extra Rows on Mobile) */}
      <div className="grid grid-cols-4 gap-1 sm:gap-1.5">
        {([0, 1, 2, 3] as const).map((idx) => {
          const stageNum = idx + 1;
          const roman = STAGE_ROMAN[stageNum];
          const storyId = storyDeckIds[idx];
          const storyCard = storyId ? cardDB.getCardById(storyId) : undefined;
          const storyArt = storyCard ? resolveCardArtwork(storyCard, customImages) : null;
          const planObj = plans.find((p) => p.stageIndex === idx);
          const isPromoted = storyStage >= stageNum;
          const isNextStage = storyStage + 1 === stageNum;
          const planTargetOpt = planObj
            ? planDecisionOptions.find((opt) => opt.planUid === planObj.uid)
            : undefined;
          const revealedPlanCard =
            planObj && !planObj.faceDown && planObj.cardId !== '__HIDDEN_PLAN__'
              ? cardDB.getCardById(planObj.cardId)
              : undefined;
          const revealedPlanArt = revealedPlanCard ? resolveCardArtwork(revealedPlanCard, customImages) : null;

          return (
            <div
              key={idx}
              className={`relative flex ${stageSlotHeight} flex-col justify-end overflow-hidden rounded-[7px] border transition ${
                planTargetOpt
                  ? 'border-amber-300 ring-2 ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
                  : isPromoted
                    ? isOpponent
                      ? 'border-rose-300/90 bg-rose-950/60 shadow-[0_0_10px_rgba(244,63,94,0.3)]'
                      : 'border-emerald-300/95 bg-emerald-950/50 shadow-[0_0_10px_rgba(52,211,153,0.3)]'
                    : isNextStage
                      ? 'border-white/85 bg-[#311748]/70'
                      : 'border-white/55 bg-[#29133b]/65'
              }`}
            >
              {/* Underlying Horizontal Story Stage Card */}
              <button
                type="button"
                onClick={() => storyCard && onInspect?.(storyCard)}
                title={
                  storyCard
                    ? `Stage ${roman}: ${storyCard.subtitle || storyCard.name} — ${storyCard.rawEffectText}`
                    : `Story Stage ${roman}`
                }
                className="group relative flex h-full w-full flex-col justify-end text-left focus:outline-none"
              >
                {storyArt ? (
                  <img
                    src={storyArt.url}
                    alt={storyCard?.name ?? `Story Stage ${roman}`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full bg-[#1b0e28] object-cover opacity-95"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#4d2670] via-[#2b1442] to-[#1a0c29]" />
                )}

                {/* Bottom Peeking Story Strip matching the physical Kayou Playmat */}
                <div className="relative z-[1] flex items-end justify-between gap-0.5 bg-gradient-to-t from-black/95 via-black/78 to-transparent px-1 pb-0.5 pt-2.5 sm:px-1.5 sm:pb-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[7px] font-bold leading-tight text-white sm:text-[8px]">
                      {storyCard?.subtitle || storyCard?.name || `Stage ${roman}`}
                    </div>
                    {!isOpponent && !compact && storyCard?.rawEffectText && (
                      <div className="hidden truncate text-[7px] leading-tight text-amber-100/90 md:block">
                        {storyCard.rawEffectText}
                      </div>
                    )}
                  </div>
                  <span
                    className={`flex h-3.5 min-w-[15px] shrink-0 items-center justify-center rounded-full border px-0.5 font-mono-num text-[7.5px] font-extrabold sm:h-4 sm:min-w-[17px] sm:text-[8px] ${
                      isPromoted
                        ? isOpponent
                          ? 'border-rose-200 bg-rose-500 text-white'
                          : 'border-emerald-200 bg-emerald-400 text-slate-950'
                        : 'border-white/75 bg-[#2a103d]/90 text-white'
                    }`}
                  >
                    {isPromoted ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : roman}
                  </span>
                </div>
              </button>

              {/* Layered Plan Card Covering Upper ~64% of Story Stage */}
              {planObj && (
                planTargetOpt && onSelectDecisionOption ? (
                  <button
                    type="button"
                    onClick={() => onSelectDecisionOption(planTargetOpt.id)}
                    title={`${planTargetOpt.label} — Click to select Plan`}
                    className="absolute inset-x-0.5 top-0.5 z-10 h-[64%] cursor-pointer overflow-hidden rounded-[5px] border-2 border-amber-300 bg-slate-950 shadow-md transition hover:-translate-y-0.5"
                  >
                    {revealedPlanArt ? (
                      <img
                        src={revealedPlanArt.url}
                        alt={revealedPlanCard?.name ?? 'Plan'}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <CardSleeveArt sleeveId={sleeveId} compact className="h-full w-full border-0" />
                    )}
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-amber-400/95 py-0.2 text-center text-[7.5px] font-extrabold tracking-wide text-slate-950 uppercase">
                      Select
                    </span>
                  </button>
                ) : revealedPlanCard ? (
                  <button
                    type="button"
                    onClick={() => onInspect?.(revealedPlanCard)}
                    title={`Revealed Plan (Stage ${roman}): ${revealedPlanCard.name}`}
                    className="absolute inset-x-0.5 top-0.5 z-10 h-[64%] overflow-hidden rounded-[5px] border border-amber-300/90 bg-slate-900 shadow-md transition hover:-translate-y-0.5"
                  >
                    {revealedPlanArt ? (
                      <img
                        src={revealedPlanArt.url}
                        alt={revealedPlanCard.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center px-1 text-center text-[7.5px] font-bold text-amber-200">
                        {revealedPlanCard.name}
                      </div>
                    )}
                  </button>
                ) : (
                  <div
                    title={`Stage ${roman} Defense Plan (Face-down) — Click bottom strip to inspect Story Stage ${roman}`}
                    className="pointer-events-none absolute inset-x-0.5 top-0.5 z-10 h-[63%] overflow-hidden rounded-[5px] shadow-md"
                  >
                    <CardSleeveArt
                      sleeveId={sleeveId}
                      compact
                      className="h-full w-full border border-white/80"
                    />
                    <span className="absolute right-0.5 top-0.5 rounded bg-[#2c113d]/80 px-1 font-mono-num text-[6.5px] font-bold text-amber-100">
                      P{roman}
                    </span>
                  </div>
                )
              )}

              {/* Cleared / Promoted Status Indicator when Plan is Removed */}
              {!planObj && (
                <div
                  className={`pointer-events-none absolute left-0.5 top-0.5 z-10 rounded px-1 py-0.2 font-mono-num text-[6.5px] font-extrabold uppercase sm:text-[7px] ${
                    isPromoted
                      ? isOpponent
                        ? 'bg-rose-500/95 text-white'
                        : 'bg-emerald-400/95 text-slate-950'
                      : 'bg-[#2a103d]/85 text-fuchsia-100'
                  }`}
                >
                  {isPromoted ? `Stage ${roman}` : 'Open'}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface RetirementPileSlotProps {
  retirementIds: string[];
  customImages?: Record<string, CardImageOverride>;
  isOpponent?: boolean;
  compact?: boolean;
  retirementRef?: React.Ref<HTMLButtonElement>;
  onInspectCard?: (card: KayouCard) => void;
  onOpenRetirementPile?: () => void;
}

export const RetirementPileSlot: React.FC<RetirementPileSlotProps> = ({
  retirementIds,
  customImages,
  isOpponent = false,
  compact = false,
  retirementRef,
  onInspectCard,
  onOpenRetirementPile,
}) => {
  const topRetiredId = retirementIds[retirementIds.length - 1];
  const topRetired = topRetiredId ? cardDB.getCardById(topRetiredId) : undefined;
  const topRetiredArt = topRetired ? resolveCardArtwork(topRetired, customImages) : null;
  const cardSizeClass = compact
    ? 'w-[46px] sm:w-[52px] aspect-[5/7]'
    : isOpponent
      ? 'w-[48px] sm:w-[56px] lg:w-[60px] aspect-[5/7]'
      : 'w-[50px] sm:w-[60px] lg:w-[66px] aspect-[5/7]';

  return (
    <div className="flex h-full flex-col items-center justify-center gap-0.5">
      <span
        className={`whitespace-nowrap text-[8px] font-extrabold tracking-wide uppercase sm:text-[9px] ${
          isOpponent ? 'text-fuchsia-100/95' : 'mlp-playmat-label'
        }`}
      >
        <span className="hidden sm:inline">Retirement</span>
        <span className="sm:hidden">Retire</span>
      </span>
      <div
        className={`relative flex items-center justify-center rounded-lg p-1 ${
          isOpponent ? 'playmat-printed-slot-rival' : 'playmat-printed-slot'
        }`}
      >
        {!topRetired && <PlaymatSlotFiligree isOpponent={isOpponent} />}
        {topRetired ? (
          <button
            ref={retirementRef}
            type="button"
            onClick={() => {
              if (onOpenRetirementPile) onOpenRetirementPile();
              else onInspectCard?.(topRetired);
            }}
            title={`Retirement Area (${retirementIds.length}) — Click to browse all retired cards`}
            className={`group relative flex ${cardSizeClass} flex-col justify-between overflow-hidden rounded-[6px] border border-white/80 bg-[#1a0f26] text-left shadow-md transition hover:-translate-y-0.5`}
          >
            {topRetiredArt ? (
              <>
                <img
                  src={topRetiredArt.url}
                  alt={topRetired.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full bg-[#180c24] object-contain"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-[#220d30]/90 px-1 py-0.5">
                  <span className="font-mono-num text-[8.5px] font-extrabold tabular-nums text-amber-300">
                    ×{retirementIds.length}
                  </span>
                  <Eye className="h-2.5 w-2.5 text-white group-hover:text-amber-300" />
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col justify-between p-1">
                <span className="line-clamp-2 text-[8px] font-semibold leading-tight text-white">
                  {topRetired.name}
                </span>
                <div className="flex items-center justify-between border-t border-white/15 pt-0.5">
                  <span className="font-mono-num text-[9px] font-bold tabular-nums text-amber-300">
                    ×{retirementIds.length}
                  </span>
                  <Eye className="h-2.5 w-2.5 text-fuchsia-100" />
                </div>
              </div>
            )}
          </button>
        ) : (
          <button
            ref={retirementRef}
            type="button"
            onClick={() => onOpenRetirementPile?.()}
            className={`relative z-[1] flex ${cardSizeClass} flex-col items-center justify-center rounded-[6px] text-center font-mono-num text-[9px] font-bold transition ${
              isOpponent
                ? 'text-fuchsia-100/85 hover:bg-white/10'
                : 'mlp-playmat-label hover:bg-white/20'
            }`}
            title="Retirement Area (0 cards)"
          >
            <Layers className="mb-0.5 h-3 w-3 opacity-85" />
            <span className="tabular-nums">0</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface SceneDeckPileSlotProps {
  sceneDeckCount: number;
  sleeveId?: string | null;
  isOpponent?: boolean;
  compact?: boolean;
  onOpenDeckZoneInfo?: (zone: 'main' | 'scene') => void;
}

export const SceneDeckPileSlot: React.FC<SceneDeckPileSlotProps> = ({
  sceneDeckCount,
  sleeveId = STARTER_SLEEVE_ID,
  isOpponent = false,
  compact = false,
  onOpenDeckZoneInfo,
}) => {
  const cardSizeClass = compact
    ? 'w-[44px] sm:w-[50px] aspect-[5/7]'
    : isOpponent
      ? 'w-[46px] sm:w-[54px] lg:w-[58px] aspect-[5/7]'
      : 'w-[48px] sm:w-[56px] lg:w-[62px] aspect-[5/7]';

  return (
    <div className="flex h-full flex-col items-center justify-center gap-0.5">
      <span
        className={`whitespace-nowrap text-[8px] font-extrabold tracking-wide uppercase sm:text-[9px] ${
          isOpponent ? 'text-fuchsia-100/95' : 'mlp-playmat-label'
        }`}
      >
        <span className="hidden sm:inline">Scene Deck</span>
        <span className="sm:hidden">Scenes</span>
      </span>
      <div
        className={`relative flex items-center justify-center rounded-lg p-1 ${
          isOpponent ? 'playmat-printed-slot-rival' : 'playmat-printed-slot'
        }`}
      >
        <button
          type="button"
          onClick={() => onOpenDeckZoneInfo?.('scene')}
          title={`Scene Deck Area: ${sceneDeckCount} Scene cards remaining`}
          className={`group relative ${cardSizeClass} focus:outline-none`}
        >
          {sceneDeckCount === 0 ? (
            <div className="flex h-full w-full items-center justify-center rounded-[6px] border border-dashed border-white/40 font-mono-num text-[10px] font-bold text-white/75">
              0
            </div>
          ) : (
            <>
              {sceneDeckCount > 6 && (
                <div className="absolute -bottom-1 -right-1 h-full w-full rounded-[6px] border border-white/50 bg-[#52296b]" />
              )}
              {sceneDeckCount > 2 && (
                <div className="absolute -bottom-0.5 -right-0.5 h-full w-full rounded-[6px] border border-white/65 bg-[#6c398a]" />
              )}
              <CardSleeveArt
                sleeveId={sleeveId}
                count={sceneDeckCount}
                compact
                className="relative h-full w-full border border-white/85 shadow-md transition-transform duration-150 group-hover:-translate-y-0.5"
              />
            </>
          )}
        </button>
      </div>
    </div>
  );
};

interface MainDeckPileSlotProps {
  mainDeckCount: number;
  sleeveId?: string | null;
  isOpponent?: boolean;
  compact?: boolean;
  deckRef?: React.Ref<HTMLButtonElement>;
  onOpenDeckZoneInfo?: (zone: 'main' | 'scene') => void;
}

export const MainDeckPileSlot: React.FC<MainDeckPileSlotProps> = ({
  mainDeckCount,
  sleeveId = STARTER_SLEEVE_ID,
  isOpponent = false,
  compact = false,
  deckRef,
  onOpenDeckZoneInfo,
}) => {
  const cardSizeClass = compact
    ? 'w-[44px] sm:w-[50px] aspect-[5/7]'
    : isOpponent
      ? 'w-[46px] sm:w-[54px] lg:w-[58px] aspect-[5/7]'
      : 'w-[48px] sm:w-[56px] lg:w-[62px] aspect-[5/7]';

  return (
    <div className="flex h-full flex-col items-center justify-center gap-0.5">
      <span
        className={`whitespace-nowrap text-[8px] font-extrabold tracking-wide uppercase sm:text-[9px] ${
          isOpponent ? 'text-fuchsia-100/95' : 'mlp-playmat-label'
        }`}
      >
        <span className="hidden sm:inline">Main Deck</span>
        <span className="sm:hidden">Deck</span>
      </span>
      <div
        className={`relative flex items-center justify-center rounded-lg p-1 ${
          isOpponent ? 'playmat-printed-slot-rival' : 'playmat-printed-slot'
        }`}
      >
        <button
          ref={deckRef}
          type="button"
          onClick={() => onOpenDeckZoneInfo?.('main')}
          title={
            isOpponent
              ? `Rival Main Deck Area: ${mainDeckCount} face-down cards remaining`
              : `Your Main Deck Area: ${mainDeckCount} face-down cards remaining`
          }
          className={`group relative ${cardSizeClass} text-left focus:outline-none`}
        >
          {mainDeckCount === 0 ? (
            <div className="flex h-full w-full flex-col items-center justify-center rounded-[6px] border border-dashed border-rose-300/75 bg-rose-950/40 font-mono-num text-[10px] font-bold text-rose-100">
              0
            </div>
          ) : (
            <>
              {mainDeckCount > 30 && (
                <div className="absolute -bottom-1.5 -right-1.5 h-full w-full rounded-[6px] border border-white/45 bg-[#46205c] shadow" />
              )}
              {mainDeckCount > 15 && (
                <div className="absolute -bottom-1 -right-1 h-full w-full rounded-[6px] border border-white/60 bg-[#5d2e78] shadow" />
              )}
              {mainDeckCount > 3 && (
                <div className="absolute -bottom-0.5 -right-0.5 h-full w-full rounded-[6px] border border-white/75 bg-[#763e94] shadow" />
              )}
              <CardSleeveArt
                sleeveId={sleeveId}
                count={mainDeckCount}
                compact
                className="relative h-full w-full border border-white/90 shadow-md transition-transform duration-150 group-hover:-translate-y-0.5"
              />
            </>
          )}
        </button>
      </div>
    </div>
  );
};

interface DeckAndRetirementPilesProps {
  mainDeckCount: number;
  sceneDeckCount: number;
  retirementIds: string[];
  sleeveId?: string | null;
  customImages?: Record<string, CardImageOverride>;
  isOpponent?: boolean;
  deckRef?: React.Ref<HTMLButtonElement>;
  retirementRef?: React.Ref<HTMLButtonElement>;
  onInspectCard?: (card: KayouCard) => void;
  onOpenRetirementPile?: () => void;
  onOpenDeckZoneInfo?: (zone: 'main' | 'scene') => void;
}

export const DeckAndRetirementPiles: React.FC<DeckAndRetirementPilesProps> = ({
  mainDeckCount,
  sceneDeckCount,
  retirementIds,
  sleeveId = STARTER_SLEEVE_ID,
  customImages,
  isOpponent = false,
  deckRef,
  retirementRef,
  onInspectCard,
  onOpenRetirementPile,
  onOpenDeckZoneInfo,
}) => (
  <div className="flex items-stretch gap-2">
    <MainDeckPileSlot
      mainDeckCount={mainDeckCount}
      sleeveId={sleeveId}
      isOpponent={isOpponent}
      deckRef={deckRef}
      onOpenDeckZoneInfo={onOpenDeckZoneInfo}
    />
    <SceneDeckPileSlot
      sceneDeckCount={sceneDeckCount}
      sleeveId={sleeveId}
      isOpponent={isOpponent}
      onOpenDeckZoneInfo={onOpenDeckZoneInfo}
    />
    <RetirementPileSlot
      retirementIds={retirementIds}
      customImages={customImages}
      isOpponent={isOpponent}
      retirementRef={retirementRef}
      onInspectCard={onInspectCard}
      onOpenRetirementPile={onOpenRetirementPile}
    />
  </div>
);

interface SceneMatRowProps {
  scenes: SceneInstance[];
  isPlayer: boolean;
  compact?: boolean;
  sleeveId?: string | null;
  customImages?: Record<string, CardImageOverride>;
  legalActions?: GameAction[];
  sceneDecisionOptions?: PendingDecisionOption[];
  sceneRowRef?: React.Ref<HTMLDivElement>;
  onSelectDecisionOption?: (optionId: string) => void;
  onDispatchAction?: (action: GameAction) => void;
  onInspectCard?: (card: KayouCard) => void;
}

export const SceneMatRow: React.FC<SceneMatRowProps> = ({
  scenes,
  isPlayer,
  compact = false,
  sleeveId = STARTER_SLEEVE_ID,
  customImages,
  legalActions = [],
  sceneDecisionOptions = [],
  sceneRowRef,
  onSelectDecisionOption,
  onDispatchAction,
  onInspectCard,
}) => {
  const readyCount = scenes.filter((s) => !s.tapped).length;
  const cardHeightClass = compact
    ? 'h-[60px] sm:h-[66px]'
    : isPlayer
      ? 'h-[66px] sm:h-[76px] lg:h-[82px]'
      : 'h-[60px] sm:h-[68px]';
  const cardWidthClass = compact
    ? 'w-[43px] sm:w-[47px]'
    : isPlayer
      ? 'w-[47px] sm:w-[54px] lg:w-[58px]'
      : 'w-[43px] sm:w-[48px]';

  return (
    <div
      ref={sceneRowRef}
      className={`flex h-full w-full flex-col justify-between rounded-xl px-2 py-1 sm:px-2.5 sm:py-1.5 ${
        isPlayer ? 'playmat-zone-player' : 'playmat-zone-opponent'
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2 text-[8.5px] font-extrabold tracking-wide uppercase sm:text-[9.5px]">
        <span className="mlp-playmat-label truncate">
          {isPlayer ? 'Scene Area (Harmony)' : 'Rival Scenes'}
        </span>
        <span className="shrink-0 font-mono-num tabular-nums mlp-playmat-label">
          {readyCount}/{scenes.length} Ready
        </span>
      </div>

      {scenes.length === 0 ? (
        <div
          className={`flex ${cardHeightClass} items-center justify-center rounded-lg border border-dashed border-white/45 bg-white/10 text-[10px] font-semibold mlp-playmat-label`}
        >
          No Scenes in play
        </div>
      ) : (
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          {scenes.map((sc) => {
            const sCard = cardDB.getCardById(sc.cardId);
            const sArt = sCard ? resolveCardArtwork(sCard, customImages) : null;
            const sceneTargetOpt = sceneDecisionOptions.find((opt) => opt.sceneUid === sc.uid);
            const boostAction = isPlayer
              ? legalActions.find((a) => a.type === 'INSPO_BOOST' && a.sceneUid === sc.uid)
              : undefined;
            const exploreAction = isPlayer
              ? legalActions.find((a) => a.type === 'EXPLORE_SCENE' && a.sceneUid === sc.uid)
              : undefined;
            const clickableAction = boostAction ?? exploreAction;

            if (!sc.faceUp) {
              if (sceneTargetOpt && onSelectDecisionOption) {
                return (
                  <button
                    key={sc.uid}
                    type="button"
                    onClick={() => onSelectDecisionOption(sceneTargetOpt.id)}
                    title={`${sceneTargetOpt.label} — Click to select`}
                    className={`relative ${cardHeightClass} ${cardWidthClass} shrink-0 cursor-pointer rounded-[6px] ring-2 ring-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.55)] transition-transform duration-200 hover:-translate-y-0.5 ${
                      sc.tapped ? 'rotate-[6deg]' : ''
                    }`}
                  >
                    <CardSleeveArt
                      sleeveId={sleeveId}
                      compact
                      className="h-full w-full border-2 border-amber-300 shadow-md"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-[5px] bg-amber-300/95 px-0.5 py-0.2 text-center">
                      <span className="text-[7.5px] font-extrabold tracking-wide text-slate-950 uppercase">
                        Select
                      </span>
                    </div>
                  </button>
                );
              }
              return (
                <div
                  key={sc.uid}
                  title={`Face-down Scene — provides 1 Force of Harmony (${sc.tapped ? 'Tapped' : 'Ready'})`}
                  className={`relative ${cardHeightClass} ${cardWidthClass} shrink-0 transition-transform duration-200 ${
                    sc.tapped ? 'rotate-[7deg] opacity-60 saturate-50' : ''
                  }`}
                >
                  <CardSleeveArt
                    sleeveId={sleeveId}
                    compact
                    className="h-full w-full border border-white/80 shadow-md"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0.5 text-center">
                    <span className="rounded bg-[#260e38]/85 px-1 py-0.2 font-mono-num text-[7px] font-bold text-amber-100">
                      {sc.tapped ? 'Tap' : '1H'}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <button
                key={sc.uid}
                type="button"
                onClick={() => {
                  if (sceneTargetOpt && onSelectDecisionOption) {
                    onSelectDecisionOption(sceneTargetOpt.id);
                  } else if (clickableAction && onDispatchAction) {
                    onDispatchAction(clickableAction);
                  } else if (sc.faceUp && sCard && onInspectCard) {
                    onInspectCard(sCard);
                  }
                }}
                title={
                  sceneTargetOpt
                    ? `${sceneTargetOpt.label} — Click to select`
                    : boostAction
                      ? 'Flip face-down for +1 Inspiration'
                      : exploreAction
                        ? 'Tap to Explore Scene'
                        : sCard?.inspireEffect || sCard?.name
                }
                className={`relative flex shrink-0 flex-col justify-between overflow-hidden rounded-[6px] border text-left shadow-md transition-all duration-200 ${
                  sArt ? `${cardHeightClass} ${cardWidthClass} bg-[#180c24]` : `${cardHeightClass} w-[76px] p-1`
                } ${
                  sceneTargetOpt
                    ? 'border-amber-300 ring-2 ring-amber-400 hover:-translate-y-0.5 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
                    : clickableAction
                      ? 'border-emerald-300 ring-2 ring-emerald-400 hover:-translate-y-0.5 shadow-[0_0_14px_rgba(52,211,153,0.4)]'
                      : sc.tapped
                        ? 'rotate-[6deg] border-white/30 opacity-60 saturate-50'
                        : sArt
                          ? 'border-white/85 hover:border-amber-200'
                          : 'border-white/80 bg-gradient-to-br from-[#522a70] via-[#34184a] to-[#1d0d2c] hover:border-amber-200'
                }`}
              >
                {sArt ? (
                  <>
                    <img
                      src={sArt.url}
                      alt={sCard?.name ?? 'Scene'}
                      referrerPolicy="no-referrer"
                      className="h-full w-full bg-[#180c24] object-contain"
                    />
                    {(sceneTargetOpt || clickableAction || sc.tapped) && (
                      <div
                        className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center px-0.5 py-0.2 text-[7.5px] font-extrabold ${
                          sceneTargetOpt ? 'bg-amber-300 text-slate-950' : 'bg-[#220d30]/90'
                        }`}
                      >
                        {sceneTargetOpt ? (
                          <span className="uppercase">Select</span>
                        ) : boostAction ? (
                          <span className="text-emerald-300">+1 Inspo</span>
                        ) : exploreAction ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-300">
                            <Sparkles className="h-2 w-2" />
                            <span>Explore</span>
                          </span>
                        ) : (
                          <span className="text-fuchsia-200/80">Tapped</span>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <span className="line-clamp-2 text-[8.5px] font-bold leading-tight text-white">
                      {sCard?.name ?? 'Scene'}
                    </span>
                    <div className="flex items-center justify-between text-[7.5px]">
                      <span className={`font-mono-num font-bold ${sc.tapped ? 'text-fuchsia-200/60' : 'text-amber-200'}`}>
                        {sc.tapped ? 'Tap' : 'Ready'}
                      </span>
                      {sceneTargetOpt ? (
                        <span className="rounded bg-amber-300 px-1 font-extrabold text-slate-950 uppercase">
                          Pick
                        </span>
                      ) : boostAction ? (
                        <span className="font-bold text-emerald-300">+1</span>
                      ) : exploreAction ? (
                        <span className="font-bold text-emerald-300">Explore</span>
                      ) : null}
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface LaneClashBadgeProps {
  colIdx: LaneIndex;
  oppInsp: number | null;
  myInsp: number | null;
  isContested: boolean;
  isResolved: boolean;
}

export const LaneClashBadge: React.FC<LaneClashBadgeProps> = ({
  colIdx,
  oppInsp,
  myInsp,
  isContested,
  isResolved,
}) => {
  const lane = getLaneMeta(colIdx);
  let clashNote: string = lane.playerLabel;
  if (oppInsp !== null || myInsp !== null) {
    const o = oppInsp ?? 0;
    const m = myInsp ?? 0;
    if (oppInsp === null && myInsp !== null) clashNote = `${lane.shortLabel} · Unopposed`;
    else if (myInsp === null && oppInsp !== null) clashNote = `${lane.shortLabel} · Open`;
    else if (m > o) clashNote = `${lane.shortLabel} · +${m - o} Lead`;
    else if (o > m) clashNote = `${lane.shortLabel} · -${o - m} Trail`;
    else clashNote = `${lane.shortLabel} · Tied`;
  }

  return (
    <div
      data-lane-index={lane.index}
      data-lane-number={lane.number}
      data-lane-position={lane.position}
      className={`flex w-full items-center justify-between rounded-md border px-1.5 py-0.5 font-mono-num text-[9.5px] tabular-nums shadow-sm transition-all duration-200 sm:px-2 sm:py-1 ${
        isContested
          ? 'animate-clash-bump border-amber-300 bg-amber-300 text-[#2b1038] ring-2 ring-white/80 shadow-[0_0_14px_rgba(251,191,36,0.5)]'
          : isResolved
            ? 'border-emerald-300/80 bg-[#143d32]/90 text-emerald-100'
            : 'border-white/65 bg-[#461f5e]/85 text-white'
      }`}
    >
      <span
        className={
          oppInsp !== null
            ? isContested
              ? 'font-black text-rose-700'
              : 'font-extrabold text-rose-200'
            : 'opacity-50'
        }
      >
        {oppInsp !== null ? oppInsp : '—'}
      </span>
      <span className="flex items-center gap-0.5 truncate text-[8.5px] font-extrabold tracking-wide uppercase">
        <Swords
          className={`h-2.5 w-2.5 shrink-0 ${
            isContested ? 'text-[#5b1d70]' : 'text-amber-200'
          }`}
        />
        <span className="truncate">{clashNote}</span>
      </span>
      <span
        className={
          myInsp !== null
            ? isContested
              ? 'font-black text-indigo-800'
              : 'font-extrabold text-sky-200'
            : 'opacity-50'
        }
      >
        {myInsp !== null ? myInsp : '—'}
      </span>
    </div>
  );
};
