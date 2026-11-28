import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ImageOff,
  ImagePlus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { buildCatalogClassificationAudit } from '../../data/cards/cardClassification';
import { cardDB } from '../../data/cards/cardDatabase';
import { resolveCardArtwork } from '../../data/cards/cardArtworkManifest';
import { abilityRegistry } from '../../engine/abilityRegistry';
import { getCompiledCardProfile } from '../../engine/cardEffectCatalog';
import { revertDevCardOverride, saveDevCardOverride } from '../../dev/devApiClient';
import type { CardEffectEntry, CardImageOverride, CardSubtype, EffectType, KayouCard } from '../../types/card';
import type { DevAuthStatus, DevCardOverride } from '../../types/devCentre';
import { KayouCardView } from '../KayouCardView';
import { DevConfirmDialog, DevSafetyBanner } from './DevAuthGate';
import { DevCardArtworkRecoveryPanel } from './DevCardArtworkRecoveryPanel';
import { DevCardLibraryPreservationPanel } from './DevCardLibraryPreservationPanel';
import { DevSharedArtworkSyncPanel } from './DevSharedArtworkSyncPanel';

interface DevCardDatabasePanelProps {
  customImages: Record<string, CardImageOverride>;
  localOnlyImages?: Record<string, CardImageOverride>;
  authStatus: DevAuthStatus | null;
  cardOverrides: Record<string, DevCardOverride>;
  onOverridesUpdated: (overrides: Record<string, DevCardOverride>) => void;
  onOpenArtworkImporter: (initialCardNumber?: string) => void;
  onJumpToAbilityLab: (cardId: string) => void;
  onJumpToPublish?: () => void;
  onArtworkUpdated?: () => Promise<void> | void;
}

type DbSubTab =
  | 'browse'
  | 'artwork-recovery'
  | 'shared-sync'
  | 'card-library-backup'
  | 'classification'
  | 'duplicates'
  | 'missing-art';
type ClassificationAuditFilter =
  | 'all_conflicts'
  | 'false_pets'
  | 'manual_review'
  | 'genuine_pets'
  | 'unbracketed_promos'
  | 'effect_anomalies';
const PAGE_SIZE = 30;
const SUBTYPES: CardSubtype[] = ['character', 'main-character', 'event', 'item', 'scene', 'story', 'token'];
const EFFECT_TYPES: EffectType[] = ['appear', 'farewell', 'passive', 'activated', 'preplan'];

export const DevCardDatabasePanel: React.FC<DevCardDatabasePanelProps> = ({
  customImages,
  localOnlyImages,
  authStatus,
  cardOverrides,
  onOverridesUpdated,
  onOpenArtworkImporter,
  onJumpToAbilityLab,
  onJumpToPublish,
  onArtworkUpdated,
}) => {
  const [subTab, setSubTab] = useState<DbSubTab>('browse');
  const [classificationFilter, setClassificationFilter] = useState<ClassificationAuditFilter>('false_pets');
  const [classificationQuery, setClassificationQuery] = useState('');
  const [query, setQuery] = useState('');
  const [setFilter, setSetFilter] = useState('ALL');
  const [subtypeFilter, setSubtypeFilter] = useState<string>('ALL');
  const [onlyOverridden, setOnlyOverridden] = useState(false);
  const [page, setPage] = useState(0);

  const allCards = useMemo(() => {
    void cardOverrides;
    return cardDB.getAllCards();
  }, [cardOverrides]);

  const sets = useMemo(() => ['ALL', ...Array.from(new Set(allCards.map((c) => c.setCode))).sort()], [allCards]);

  const [selectedCardId, setSelectedCardId] = useState<string>(() => allCards[0]?.id ?? '');
  const [editing, setEditing] = useState(false);

  // Editor form state
  const [editName, setEditName] = useState('');
  const [editRarity, setEditRarity] = useState('');
  const [editSubtype, setEditSubtype] = useState<CardSubtype>('character');
  const [editCost, setEditCost] = useState(0);
  const [editInsp, setEditInsp] = useState(0);
  const [editKeywords, setEditKeywords] = useState('');
  const [editPrintedText, setEditPrintedText] = useState('');
  const [editStructuredEffects, setEditStructuredEffects] = useState<CardEffectEntry[]>([]);
  const [editDevNotes, setEditDevNotes] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmMode, setConfirmMode] = useState<'save' | 'revert' | null>(null);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCards.filter((c) => {
      if (setFilter !== 'ALL' && c.setCode !== setFilter) return false;
      if (subtypeFilter !== 'ALL' && c.subtype !== subtypeFilter) return false;
      if (onlyOverridden && !cardOverrides[c.id]) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.rawEffectText.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [allCards, query, setFilter, subtypeFilter, onlyOverridden, cardOverrides]);

  const totalPages = Math.max(1, Math.ceil(filteredCards.length / PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages - 1);
  const pagedCards = filteredCards.slice(clampedPage * PAGE_SIZE, (clampedPage + 1) * PAGE_SIZE);

  const selectedCard: KayouCard | undefined = useMemo(
    () => cardDB.getCardById(selectedCardId) ?? filteredCards[0] ?? allCards[0],
    [selectedCardId, filteredCards, allCards, cardOverrides]
  );
  const originalCard = selectedCard ? cardDB.getOriginalCardById(selectedCard.id) : undefined;
  const activeOverride = selectedCard ? cardOverrides[selectedCard.id] : undefined;
  const compiledProfile = useMemo(
    () => (selectedCard ? getCompiledCardProfile(selectedCard.id) : null),
    [selectedCard, cardOverrides]
  );

  // Duplicate Detector
  const duplicates = useMemo(() => {
    const byNum = new Map<string, KayouCard[]>();
    const byNameSet = new Map<string, KayouCard[]>();
    for (const c of allCards) {
      const list = byNum.get(c.cardNumber) ?? [];
      list.push(c);
      byNum.set(c.cardNumber, list);

      const nk = `${c.setCode}::${c.name.toLowerCase()}::${c.subtype}::${c.harmonyCost}::${c.inspiration}`;
      const nList = byNameSet.get(nk) ?? [];
      nList.push(c);
      byNameSet.set(nk, nList);
    }
    return {
      duplicateNumbers: Array.from(byNum.entries()).filter(([, arr]) => arr.length > 1),
      sameStatNameVariants: Array.from(byNameSet.entries()).filter(([, arr]) => arr.length > 1),
    };
  }, [allCards]);

  // Authoritative Card Classification Audit (all 1,022 cards)
  const classificationAudit = useMemo(() => buildCatalogClassificationAudit(allCards), [allCards]);

  const filteredClassificationCards = useMemo(() => {
    let base: KayouCard[];
    switch (classificationFilter) {
      case 'false_pets':
        base = [
          ...classificationAudit.falsePetCharactersFixed,
          ...classificationAudit.falsePetNonCharactersFixed,
        ];
        break;
      case 'manual_review':
        base = classificationAudit.manualReviewCards;
        break;
      case 'genuine_pets':
        base = classificationAudit.genuinePetCards;
        break;
      case 'unbracketed_promos':
        base = classificationAudit.unbracketedPromoCards;
        break;
      case 'effect_anomalies':
        base = classificationAudit.effectTypeAnomaliesNormalized;
        break;
      default:
        base = classificationAudit.cardsWithAnyConflict;
        break;
    }
    const q = classificationQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.authoritativeType.toLowerCase().includes(q) ||
        (c.classificationAudit?.conflicts ?? []).some((cf) => cf.message.toLowerCase().includes(q))
    );
  }, [classificationAudit, classificationFilter, classificationQuery]);

  // Missing Artwork Detector
  const artworkAudit = useMemo(() => {
    const missing: KayouCard[] = [];
    const withArt: KayouCard[] = [];
    for (const c of allCards) {
      const res = resolveCardArtwork(c, customImages);
      if (res) withArt.push(c);
      else missing.push(c);
    }
    return { missing, withArt };
  }, [allCards, customImages]);

  const beginEdit = (card: KayouCard) => {
    const ov = cardOverrides[card.id];
    setEditName(ov?.name ?? card.name);
    setEditRarity(ov?.rarity ?? card.rarity);
    setEditSubtype(ov?.subtype ?? card.subtype);
    setEditCost(ov?.harmonyCost ?? card.harmonyCost);
    setEditInsp(ov?.inspiration ?? card.inspiration);
    setEditKeywords((ov?.keywords ?? card.keywords).join(', '));
    setEditPrintedText(ov?.printedTextOverride ?? card.rawEffectText);
    setEditStructuredEffects((ov?.structuredEffectsOverride ?? card.effects).map((e) => ({ ...e })));
    setEditDevNotes(ov?.devNotes ?? '');
    setFeedback(null);
    setEditing(true);
  };

  const executeSaveOverride = async () => {
    if (!selectedCard) return;
    setSaveBusy(true);
    setFeedback(null);
    try {
      const patch: Partial<DevCardOverride> = {
        name: editName.trim(),
        rarity: editRarity.trim(),
        subtype: editSubtype,
        harmonyCost: Number(editCost),
        inspiration: Number(editInsp),
        keywords: editKeywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        printedTextOverride: editPrintedText,
        structuredEffectsOverride: editStructuredEffects,
        devNotes: editDevNotes.trim(),
      };
      const res = await saveDevCardOverride(selectedCard.id, patch);
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error });
      } else {
        cardDB.applyDevOverrides(res.data.overrides);
        abilityRegistry.clearCache();
        onOverridesUpdated(res.data.overrides);
        setEditing(false);
        setFeedback({
          kind: 'ok',
          text: `Saved validated override for ${selectedCard.cardNumber} (Auto-backup ${res.data.autoBackup.id} created).`,
        });
      }
    } finally {
      setSaveBusy(false);
      setConfirmMode(null);
    }
  };

  const executeRevertOverride = async () => {
    if (!selectedCard) return;
    setSaveBusy(true);
    setFeedback(null);
    try {
      const res = await revertDevCardOverride(selectedCard.id);
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error });
      } else {
        cardDB.applyDevOverrides(res.data.overrides);
        abilityRegistry.clearCache();
        onOverridesUpdated(res.data.overrides);
        setEditing(false);
        setFeedback({
          kind: 'ok',
          text: `Reverted ${selectedCard.cardNumber} to original printed catalog values (Auto-backup ${res.data.autoBackup.id}).`,
        });
      }
    } finally {
      setSaveBusy(false);
      setConfirmMode(null);
    }
  };

  return (
    <div className="space-y-4">
      <DevSafetyBanner
        level={editing ? 'live-change' : 'read-only'}
        description={
          editing
            ? 'Editing a validated card override — original printed catalog data stays preserved separately and an automatic backup is created before saving.'
            : 'Inspect all 1,022 Kayou cards, check duplicate records, audit artwork coverage, or launch the Bulk Card Artwork Importer.'
        }
      />

      {/* Top Metrics & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 tabular-nums">
          <span>
            Catalog <strong className="text-white">{allCards.length}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            With Artwork <strong className="text-emerald-300">{artworkAudit.withArt.length}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Missing Art <strong className="text-amber-300">{artworkAudit.missing.length}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            Active Overrides <strong className="text-sky-300">{Object.keys(cardOverrides).length}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: 'browse', label: 'Card Browser & Editor' },
            { id: 'artwork-recovery', label: 'Complete Artwork Recovery' },
            { id: 'shared-sync', label: 'Shared Artwork Sync Test' },
            { id: 'card-library-backup', label: 'Card Library Backup & Storage' },
            {
              id: 'classification',
              label: `Classification Audit (${classificationAudit.manualReviewCards.length} Review)`,
            },
            { id: 'duplicates', label: `Duplicate Detector (${duplicates.duplicateNumbers.length})` },
            { id: 'missing-art', label: `Missing Art (${artworkAudit.missing.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3 text-xs font-semibold transition ${
                subTab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-white/10 bg-[#141734] text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onOpenArtworkImporter(selectedCard?.cardNumber)}
            className="flex min-h-[36px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Bulk Artwork Importer</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/35 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-400/40 bg-rose-950/35 text-rose-200'
          }`}
        >
          {feedback.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {subTab === 'browse' && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left: Paginated Searchable Table */}
          <div className="lg:col-span-5 flex flex-col rounded-xl border border-white/10 bg-[#121530] overflow-hidden">
            <div className="space-y-2 border-b border-white/10 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Search name, code (BP04-GR12), trait, or effect..."
                  className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={setFilter}
                  onChange={(e) => {
                    setSetFilter(e.target.value);
                    setPage(0);
                  }}
                  className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
                >
                  {sets.map((s) => (
                    <option key={s} value={s}>
                      Set: {s}
                    </option>
                  ))}
                </select>
                <select
                  value={subtypeFilter}
                  onChange={(e) => {
                    setSubtypeFilter(e.target.value);
                    setPage(0);
                  }}
                  className="rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="ALL">Type: ALL</option>
                  {SUBTYPES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={onlyOverridden}
                    onChange={(e) => {
                      setOnlyOverridden(e.target.checked);
                      setPage(0);
                    }}
                  />
                  <span>Overridden</span>
                </label>
              </div>
            </div>

            <div className="max-h-[480px] flex-1 overflow-y-auto divide-y divide-white/5">
              {pagedCards.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No cards match the current filters.</div>
              ) : (
                pagedCards.map((c) => {
                  const isSel = selectedCard?.id === c.id;
                  const resolved = resolveCardArtwork(c, customImages);
                  const hasOv = Boolean(cardOverrides[c.id]);
                  const artBadge = !resolved
                    ? { label: 'FALLBACK', cls: 'text-slate-500' }
                    : resolved.source === 'shared_published'
                      ? { label: 'GLOBAL', cls: 'text-emerald-400' }
                      : resolved.source === 'shared_draft'
                        ? { label: 'DRAFT', cls: 'text-amber-300' }
                        : resolved.source === 'builtin_asset'
                          ? { label: 'OFFICIAL', cls: 'text-teal-300' }
                          : { label: 'LOCAL ONLY', cls: 'text-orange-300' };
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCardId(c.id);
                        setEditing(false);
                        setFeedback(null);
                      }}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                        isSel ? 'bg-amber-500/15 border-l-2 border-amber-400' : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                            {c.cardNumber}
                          </span>
                          <span className="truncate font-semibold text-white">{c.name}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                          {c.subtype} · Cost {c.harmonyCost} · Insp {c.inspiration} · {c.rarity}
                          {hasOv ? ' · OVERRIDE' : ''}
                        </div>
                      </div>
                      <span className={`shrink-0 font-mono text-[10px] font-bold ${artBadge.cls}`}>
                        {artBadge.label}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Pagination Footer */}
            <div className="flex items-center justify-between border-t border-white/10 bg-[#0f1229] px-3 py-2 text-[11px] text-slate-400 tabular-nums">
              <span>
                {filteredCards.length} matches · Page {clampedPage + 1}/{totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={clampedPage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="flex h-7 w-7 items-center justify-center rounded border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-35"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={clampedPage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="flex h-7 w-7 items-center justify-center rounded border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-35"
                  aria-label="Next page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: Inspector & Validated Editor */}
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-4">
            {selectedCard ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="flex gap-3 min-w-0">
                    <div className="w-24 shrink-0">
                      <KayouCardView
                        card={selectedCard}
                        customImages={customImages}
                        compact
                        showPlaceholderLabel={false}
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                        {selectedCard.id} · {selectedCard.setName}
                      </div>
                      <h3 className="text-base font-bold text-white">{selectedCard.name}</h3>
                      <div className="text-xs text-slate-300 tabular-nums">
                        Type <strong className="text-white">{selectedCard.authoritativeType}</strong> · Pet{' '}
                        <strong className={selectedCard.isPet ? 'text-emerald-300' : 'text-slate-300'}>
                          {selectedCard.isPet ? 'YES' : 'NO'}
                        </strong>{' '}
                        · Rarity <strong className="text-white">{selectedCard.rarity}</strong> · Cost{' '}
                        <strong className="text-white">{selectedCard.harmonyCost}</strong> · Inspiration{' '}
                        <strong className="text-white">{selectedCard.inspiration}</strong>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Traits: <span className="text-slate-200">{selectedCard.traits.join(', ') || 'None'}</span> · Primary:{' '}
                        <span className="text-slate-200">{selectedCard.primaryCharacter}</span>
                      </div>
                      {selectedCard.referencedKeywords.length > 0 && (
                        <div className="text-[11px] text-sky-300">
                          Ability-Referenced Keywords (Isolated): {selectedCard.referencedKeywords.join(', ')}
                        </div>
                      )}
                      {activeOverride && (
                        <div className="text-[11px] font-semibold text-sky-300">
                          Active Dev Override by {activeOverride.updatedBy} ·{' '}
                          {new Date(activeOverride.updatedAt).toLocaleString()}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToAbilityLab(selectedCard.id)}
                      className="min-h-[36px] whitespace-nowrap rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                    >
                      Trace in Ability Lab
                    </button>
                    {!editing ? (
                      <button
                        type="button"
                        onClick={() => beginEdit(selectedCard)}
                        className="flex min-h-[36px] whitespace-nowrap items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit Override</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="min-h-[36px] whitespace-nowrap rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-300 hover:bg-white/5"
                      >
                        Cancel Edit
                      </button>
                    )}
                    {activeOverride && !editing && (
                      <button
                        type="button"
                        disabled={!authStatus?.authenticated}
                        onClick={() => setConfirmMode('revert')}
                        className="flex min-h-[36px] whitespace-nowrap items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Revert to Printed</span>
                      </button>
                    )}
                  </div>
                </div>

                {!editing ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Original Printed Catalog Text (Immutable)
                        </div>
                        <div className="whitespace-pre-wrap text-slate-200">
                          {originalCard?.rawEffectText || '(No printed effect text)'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Active Engine Effect Text & Compiled Status
                        </div>
                        <div className="whitespace-pre-wrap text-slate-100">
                          {selectedCard.rawEffectText || '(Vanilla)'}
                        </div>
                        {compiledProfile && (
                          <div className="pt-1 text-[11px] text-emerald-300">
                            Engine Status: {compiledProfile.auditStatusLabel} · {compiledProfile.abilities.length} IR rule(s)
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1.5">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Structured Effects ({selectedCard.effects.length})
                      </div>
                      {selectedCard.effects.length === 0 ? (
                        <div className="text-slate-400">No structured effect entries on this card record.</div>
                      ) : (
                        selectedCard.effects.map((eff, idx) => (
                          <div key={idx} className="text-slate-200">
                            <span className="font-mono font-bold text-sky-300">[{eff.type.toUpperCase()}]</span>{' '}
                            {eff.cost ? <span className="text-amber-300">({eff.cost}) </span> : null}
                            {eff.text}
                          </div>
                        ))
                      )}
                    </div>

                    {(selectedCard.subtext || selectedCard.flavourText) && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {selectedCard.subtext && (
                          <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1">
                            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Subtext (Isolated from Mechanical Classification)
                            </div>
                            <div className="text-slate-300 italic">{selectedCard.subtext}</div>
                          </div>
                        )}
                        {selectedCard.flavourText && (
                          <div className="rounded-lg border border-white/10 bg-[#0b0d1f] p-3 space-y-1">
                            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Flavour Text (Non-Mechanical)
                            </div>
                            <div className="text-slate-400 italic">{selectedCard.flavourText}</div>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedCard.classificationAudit && selectedCard.classificationAudit.conflicts.length > 0 && (
                      <div className="rounded-lg border border-amber-400/30 bg-amber-950/20 p-3 space-y-1 text-amber-100">
                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Authoritative Classification Audit ({selectedCard.classificationAudit.conflicts.length})
                        </div>
                        {selectedCard.classificationAudit.conflicts.map((cf, idx) => (
                          <div key={idx} className="text-[11px]">
                            <span className="font-mono text-amber-200">[{cf.code}]</span> {cf.message}
                          </div>
                        ))}
                      </div>
                    )}

                    {activeOverride?.devNotes && (
                      <div className="rounded-lg border border-sky-400/25 bg-sky-950/20 p-3 text-sky-100">
                        <span className="font-mono text-[10px] font-bold uppercase text-sky-300">Developer Notes: </span>
                        {activeOverride.devNotes}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    {!authStatus?.authenticated && (
                      <div className="rounded-lg border border-amber-400/35 bg-amber-950/25 px-3 py-2 text-amber-200">
                        You can inspect/draft fields here, but saving requires Server Developer Authorization in the header or Settings tab.
                      </div>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] text-slate-300">Card Name</label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300">Card Subtype</label>
                        <select
                          value={editSubtype}
                          onChange={(e) => setEditSubtype(e.target.value as CardSubtype)}
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                        >
                          {SUBTYPES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-300">Rarity</label>
                          <input
                            type="text"
                            value={editRarity}
                            onChange={(e) => setEditRarity(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-2 font-mono text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-300">Cost (0-20)</label>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={editCost}
                            onChange={(e) => setEditCost(Number(e.target.value))}
                            className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-2 font-mono text-xs text-white tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-300">Insp (0-30)</label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={editInsp}
                            onChange={(e) => setEditInsp(Number(e.target.value))}
                            className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 py-2 font-mono text-xs text-white tabular-nums"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300">Traits / Keywords (comma-separated)</label>
                        <input
                          type="text"
                          value={editKeywords}
                          onChange={(e) => setEditKeywords(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-300">
                        Printed Text Override (Original catalog text remains preserved in cardDB)
                      </label>
                      <textarea
                        rows={3}
                        value={editPrintedText}
                        onChange={(e) => setEditPrintedText(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] p-2.5 text-xs text-white"
                      />
                    </div>

                    <div className="space-y-2 rounded-lg border border-white/10 bg-[#0b0d1f] p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                          Structured Ability Overrides ({editStructuredEffects.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditStructuredEffects((prev) => [
                              ...prev,
                              { type: 'activated', cost: '', text: '' },
                            ])
                          }
                          className="rounded border border-white/15 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/5"
                        >
                          + Add Effect Entry
                        </button>
                      </div>
                      {editStructuredEffects.map((eff, idx) => (
                        <div key={idx} className="grid gap-2 border-t border-white/5 pt-2 sm:grid-cols-12">
                          <select
                            value={eff.type}
                            onChange={(e) =>
                              setEditStructuredEffects((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, type: e.target.value as EffectType } : x))
                              )
                            }
                            className="sm:col-span-3 rounded border border-white/15 bg-[#121530] px-2 py-1.5 text-xs text-white"
                          >
                            {EFFECT_TYPES.map((et) => (
                              <option key={et} value={et}>
                                {et}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={eff.cost ?? ''}
                            onChange={(e) =>
                              setEditStructuredEffects((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, cost: e.target.value } : x))
                              )
                            }
                            placeholder="Optional cost"
                            className="sm:col-span-3 rounded border border-white/15 bg-[#121530] px-2 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={eff.text}
                            onChange={(e) =>
                              setEditStructuredEffects((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x))
                              )
                            }
                            placeholder="Ability text"
                            className="sm:col-span-5 rounded border border-white/15 bg-[#121530] px-2 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEditStructuredEffects((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="sm:col-span-1 rounded border border-rose-400/30 text-rose-300 hover:bg-rose-500/15"
                            aria-label="Remove effect entry"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-300">Developer Change Notes (Audit Trail)</label>
                      <input
                        type="text"
                        value={editDevNotes}
                        onChange={(e) => setEditDevNotes(e.target.value)}
                        placeholder="Why is this override needed? (e.g., typo fix from official card scan)"
                        className="mt-1 w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-2 text-xs text-white"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={!authStatus?.authenticated || saveBusy}
                        onClick={() => setConfirmMode('save')}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                      >
                        <Save className="h-4 w-4" />
                        <span>Validate & Save Live Override</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">Select a card to inspect.</div>
            )}
          </div>
        </div>
      )}

      {subTab === 'shared-sync' && (
        <DevSharedArtworkSyncPanel
          authStatus={authStatus}
          customImages={customImages}
          localOnlyImages={localOnlyImages}
          onOpenArtworkImporter={onOpenArtworkImporter}
          onJumpToPublish={onJumpToPublish}
        />
      )}

      {subTab === 'artwork-recovery' && (
        <DevCardArtworkRecoveryPanel
          authStatus={authStatus}
          customImages={customImages}
          onArtworkUpdated={onArtworkUpdated}
        />
      )}

      {subTab === 'card-library-backup' && (
        <DevCardLibraryPreservationPanel
          authStatus={authStatus}
          onOpenArtworkImporter={onOpenArtworkImporter}
        />
      )}

      {subTab === 'classification' && (
        <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>Authoritative Card Classification Audit & Safe Override Queue</span>
              </div>
              <p className="text-xs text-slate-400">
                Audits all 1,022 Kayou records against official printed types, Pet identity, subtext isolation, and effect-type integrity. Ambiguous records are flagged for review — never silently overwritten.
              </p>
            </div>
          </div>

          {/* Flat Audit Metrics Strip */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-white/10 bg-[#0b0d1f] px-3 py-2 text-xs text-slate-300 tabular-nums">
            <span>
              Inspected <strong className="text-white">{classificationAudit.totalCardsInspected}</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              Genuine Pets <strong className="text-emerald-300">{classificationAudit.genuinePetCards.length}</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              False-Pet Chars Fixed{' '}
              <strong className="text-amber-300">{classificationAudit.falsePetCharactersFixed.length}</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              False-Pet Non-Chars Fixed{' '}
              <strong className="text-amber-300">{classificationAudit.falsePetNonCharactersFixed.length}</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              Companion Names Isolated{' '}
              <strong className="text-sky-300">{classificationAudit.companionNameContaminationsFixed.length}</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              Effect-Type Normalized{' '}
              <strong className="text-sky-300">{classificationAudit.effectTypeAnomaliesNormalized.length}</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              Manual Review Queue{' '}
              <strong className="text-amber-200">{classificationAudit.manualReviewCards.length}</strong>
            </span>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classificationFilter}
              onChange={(e) => setClassificationFilter(e.target.value as ClassificationAuditFilter)}
              className="rounded-lg border border-white/15 bg-[#0b0d1f] px-3 py-1.5 text-xs text-white"
            >
              <option value="false_pets">
                False-Pet Fixes ({classificationAudit.falsePetCharactersFixed.length + classificationAudit.falsePetNonCharactersFixed.length})
              </option>
              <option value="manual_review">
                Manual Review Queue ({classificationAudit.manualReviewCards.length})
              </option>
              <option value="genuine_pets">
                Genuine Pet Characters ({classificationAudit.genuinePetCards.length})
              </option>
              <option value="effect_anomalies">
                Effect-Type Anomalies ({classificationAudit.effectTypeAnomaliesNormalized.length})
              </option>
              <option value="unbracketed_promos">
                Unbracketed Promo Cards ({classificationAudit.unbracketedPromoCards.length})
              </option>
              <option value="all_conflicts">
                All Audited Conflicts ({classificationAudit.cardsWithAnyConflict.length})
              </option>
            </select>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={classificationQuery}
                onChange={(e) => setClassificationQuery(e.target.value)}
                placeholder="Filter by card code, name, or finding..."
                className="w-full rounded-lg border border-white/15 bg-[#0b0d1f] py-1.5 pl-8 pr-3 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {filteredClassificationCards.length} card(s)
            </span>
          </div>

          {/* Audit List */}
          <div className="max-h-[460px] overflow-y-auto divide-y divide-white/5 rounded-lg border border-white/10 bg-[#0b0d1f]">
            {filteredClassificationCards.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No cards match this audit filter.</div>
            ) : (
              filteredClassificationCards.slice(0, 150).map((c) => {
                const conflicts = c.classificationAudit?.conflicts ?? [];
                return (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-3 py-2.5 text-xs hover:bg-white/[0.03]"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-amber-300 tabular-nums">{c.cardNumber}</span>
                        <span className="font-semibold text-white">{c.name}</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {c.authoritativeType} · Pet={c.isPet ? 'YES' : 'NO'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Clean Traits: <strong className="text-white">{c.traits.join(', ') || 'None'}</strong>
                        {c.referencedKeywords.length > 0 && (
                          <>
                            {' · '}
                            Isolated Text Refs:{' '}
                            <strong className="text-sky-300">{c.referencedKeywords.join(', ')}</strong>
                          </>
                        )}
                      </div>
                      {conflicts.length > 0 && (
                        <div className="space-y-0.5 text-[11px] text-amber-200/90">
                          {conflicts.map((cf, idx) => (
                            <div key={idx}>
                              <span className="font-mono text-[10px] text-amber-300">[{cf.code}]</span> {cf.message}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onJumpToAbilityLab(c.id)}
                        className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        Trace in Lab
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCardId(c.id);
                          setSubTab('browse');
                          beginEdit(c);
                        }}
                        className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        Inspect / Override
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === 'duplicates' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Copy className="h-4 w-4 text-amber-300" />
              <span>Shared Card Numbers ({duplicates.duplicateNumbers.length})</span>
            </div>
            {duplicates.duplicateNumbers.length === 0 ? (
              <p className="text-xs text-emerald-300">Zero duplicate card numbers detected across all 1,022 cards.</p>
            ) : (
              <div className="max-h-96 overflow-y-auto divide-y divide-white/5 text-xs">
                {duplicates.duplicateNumbers.map(([num, list]) => (
                  <div key={num} className="py-2">
                    <div className="font-mono font-bold text-amber-300">{num}</div>
                    <div className="text-slate-300">
                      {list.map((c) => `${c.id} (${c.name})`).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-2">
            <div className="text-sm font-bold text-white">
              Same-Set Print Variants / Alt Arts ({duplicates.sameStatNameVariants.length})
            </div>
            <p className="text-[11px] text-slate-400">
              Expected for foil/※ER/JP alt-art printings sharing the same printedNumber for the 4-copy deck rule.
            </p>
            <div className="max-h-96 overflow-y-auto divide-y divide-white/5 text-xs">
              {duplicates.sameStatNameVariants.slice(0, 60).map(([key, list]) => (
                <div key={key} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-white">{list[0].name}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {list.map((c) => `${c.cardNumber} (${c.rarity})`).join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCardId(list[0].id);
                      setSubTab('browse');
                    }}
                    className="shrink-0 text-[11px] font-semibold text-amber-300 hover:underline"
                  >
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'missing-art' && (
        <div className="rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <ImageOff className="h-4 w-4 text-amber-300" />
              <span>Cards Using Fallback Artwork ({artworkAudit.missing.length} of {allCards.length})</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenArtworkImporter()}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Import Artwork Batch</span>
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Both workflows are preserved: upload images in bulk via the Bulk Artwork Importer (saved to permanent shared server storage and published via IMPORT TO GAME) OR drop official card files into <code className="text-slate-200">public/assets/aistudio/</code>.
          </p>
          <div className="max-h-[420px] overflow-y-auto divide-y divide-white/5 text-xs">
            {artworkAudit.missing.slice(0, 120).map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <span className="font-mono font-bold text-amber-300">{c.cardNumber}</span>{' '}
                  <span className="font-semibold text-white">{c.name}</span>{' '}
                  <span className="text-slate-400">· {c.setCode} · {c.subtype}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenArtworkImporter(c.cardNumber)}
                  className="shrink-0 rounded border border-amber-400/35 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
                >
                  Assign Art
                </button>
              </div>
            ))}
            {artworkAudit.missing.length > 120 && (
              <div className="py-3 text-center text-[11px] text-slate-400">
                Showing first 120 missing-artwork cards. Use the Bulk Card Artwork Importer for batch matching across all {artworkAudit.missing.length} cards.
              </div>
            )}
          </div>
        </div>
      )}

      {confirmMode === 'save' && selectedCard && (
        <DevConfirmDialog
          title={`Save Live Card Override (${selectedCard.cardNumber})`}
          safetyLevel="live-change"
          summary={`This will update "${selectedCard.name}" in the live server card database override table and clear the ability compiler cache.`}
          details={[
            'An automatic pre-change backup of card_overrides will be created before saving.',
            'The original printed catalog entry remains immutable and can be restored anytime.',
            'Player accounts, decks, and collections are NOT modified.',
          ]}
          confirmLabel="Save Live Override"
          busy={saveBusy}
          onConfirm={() => void executeSaveOverride()}
          onCancel={() => setConfirmMode(null)}
        />
      )}

      {confirmMode === 'revert' && selectedCard && (
        <DevConfirmDialog
          title={`Revert Override (${selectedCard.cardNumber})`}
          safetyLevel="live-change"
          summary={`Restore "${selectedCard.name}" back to its exact original printed catalog values?`}
          details={[
            'An automatic pre-change backup will be captured before removing this override.',
          ]}
          confirmLabel="Revert to Printed"
          busy={saveBusy}
          onConfirm={() => void executeRevertOverride()}
          onCancel={() => setConfirmMode(null)}
        />
      )}
    </div>
  );
};
